import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Bell, Bot, ChevronDown, Menu, Search, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { api } from "../../services/api";

const ReactMarkdown = lazy(() => import("react-markdown"));

type NavItem = {
  label: string;
  icon: ReactNode;
  count?: number;
  active?: boolean;
  onClick: () => void;
};

type Props = {
  roleLabel: string;
  searchPlaceholder: string;
  nav: NavItem[];
  identityName: string;
  identityMeta: string;
  title: ReactNode;
  subtitle: ReactNode;
  progressLabel: string;
  progress: number;
  children: ReactNode;
  onSearch?: (value: string) => void;
  assistantRequest?: {
    id: string;
    opportunityId?: string;
    title: string;
    organizationName?: string;
    requirements?: string[];
    mode: "eligibility" | "cv_tailor" | "cover_letter" | "interview_prep";
    prompt: string;
  } | null;
  onNotificationNavigate?: (notification: NotificationItem) => void;
  notificationsEndpoint?: string;
  assistantEndpoint?: string;
  assistantQuickActions?: string[];
};

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  message: string;
  opportunityId?: string;
  action?: "applications" | "opportunity";
  createdAt: string;
  read: boolean;
};

export default function DashboardShell(props: Props) {
  const { user, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [messages, setMessages] = useState<
    { role: "user" | "assistant"; text: string }[]
  >([]);
  const [prompt, setPrompt] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string>();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationError, setNotificationError] = useState("");

  async function loadNotifications() {
    if (user?.role !== "seeker" && !props.notificationsEndpoint) return;
    try {
      const { data } = await api.get(
        props.notificationsEndpoint ?? "/seeker/notifications",
      );
      const items: NotificationItem[] = Array.isArray(data?.notifications)
        ? data.notifications.filter(
            (item: unknown): item is NotificationItem =>
              Boolean(item) &&
              typeof item === "object" &&
              typeof (item as NotificationItem).id === "string" &&
              typeof (item as NotificationItem).title === "string",
          )
        : [];
      setNotifications(items);
      setUnreadCount(
        Number.isFinite(Number(data?.unreadCount))
          ? Number(data.unreadCount)
          : items.filter((item) => !item.read).length,
      );
      setNotificationError("");
    } catch (error: any) {
      if (error?.response?.status !== 401)
        setNotificationError("Notifications are temporarily unavailable.");
    }
  }

  useEffect(() => {
    if (user?.role === "seeker" || props.notificationsEndpoint)
      void loadNotifications();
  }, [user?.id, user?.role, props.notificationsEndpoint]);

  useEffect(() => {
    if (!props.assistantRequest) return;
    setAiOpen(true);
    setPrompt(props.assistantRequest.prompt);
  }, [props.assistantRequest?.id]);

  async function sendMessage(text = prompt) {
    const message = text.trim();
    if (!message || chatLoading) return;
    setPrompt("");
    setMessages((current) => [...current, { role: "user", text: message }]);
    setChatLoading(true);
    try {
      const { data } = await api.post(
        props.assistantEndpoint ?? "/assistant/chat",
        props.assistantEndpoint
          ? {
              message,
            }
          : {
              message,
              sessionId,
              opportunityId: props.assistantRequest?.opportunityId,
              mode: message.toLowerCase().includes("cover letter")
                ? "cover_letter"
                : message.toLowerCase().includes("tailor cv")
                  ? "cv_tailor"
                  : message.toLowerCase().includes("interview")
                    ? "interview_prep"
                    : message.toLowerCase().includes("fit")
                      ? "eligibility"
                      : message.toLowerCase().includes("skill")
                        ? "eligibility"
                        : (props.assistantRequest?.mode ?? "discover"),
            },
      );
      setSessionId(data.sessionId);
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: data.reply ?? "I’m ready to help.",
        },
      ]);
    } catch (error: any) {
      if (error?.response?.status === 401) {
        setMessages((current) => [
          ...current,
          {
            role: "assistant",
            text: "Your session needs to be renewed. Please sign in again.",
          },
        ]);
        return;
      }
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text:
            error?.response?.data?.error ??
            "The assistant is unavailable right now.",
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  }

  async function markAllNotificationsRead() {
    try {
      await api.patch(
        `${props.notificationsEndpoint ?? "/seeker/notifications"}/read`,
      );
      setNotifications((current) =>
        current.map((item) => ({ ...item, read: true })),
      );
      setUnreadCount(0);
    } catch {
      setNotificationError("Could not mark notifications as read.");
    }
  }

  async function openNotification(notification: NotificationItem) {
    try {
      if (!notification.read) {
        await api.patch(
          `${props.notificationsEndpoint ?? "/seeker/notifications"}/${encodeURIComponent(notification.id)}/read`,
        );
        setNotifications((current) =>
          current.map((item) =>
            item.id === notification.id ? { ...item, read: true } : item,
          ),
        );
        setUnreadCount((count) => Math.max(0, count - 1));
      }
    } catch {
      // Navigation should remain available if read-state persistence fails.
    }
    setNotificationsOpen(false);
    props.onNotificationNavigate?.(notification);
  }

  const Sidebar = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
        <a
          href="/"
          className="flex items-center gap-2 font-black text-slate-900"
        >
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-600 text-xs text-white">
            TS
          </span>
          TrueStep
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-600">
            ✓ Verified
          </span>
        </a>
        <button
          type="button"
          className="lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <nav
        className="flex-1 space-y-1 p-3"
        aria-label={`${props.roleLabel} navigation`}
      >
        {props.nav.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => {
              item.onClick();
              setDrawerOpen(false);
            }}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-bold ${item.active ? "bg-blue-50 text-blue-600" : "text-slate-600 hover:bg-slate-50"}`}
          >
            <span className="grid h-5 w-5 place-items-center">{item.icon}</span>
            <span className="flex-1 text-left">{item.label}</span>
            {typeof item.count === "number" && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                {item.count}
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="border-t border-slate-200 p-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="truncate text-sm font-black text-slate-900">
            {props.identityName}
          </p>
          <p className="mt-1 truncate text-xs text-slate-500">
            {props.identityMeta}
          </p>
        </div>
      </div>
    </div>
  );

  useEffect(() => {
    if (!aiOpen || props.assistantEndpoint) return;
    let active = true;
    void api
      .get("/assistant/sessions")
      .then(async ({ data }) => {
        const sessions = Array.isArray(data?.sessions) ? data.sessions : [];
        const latest = sessions[0];
        if (!active || !latest?._id) return;
        setSessionId(String(latest._id));
        const detail = await api.get(`/assistant/sessions/${latest._id}`);
        if (!active) return;
        const history = Array.isArray(detail.data?.session?.messages)
          ? detail.data.session.messages
          : [];
        setMessages(
          history
            .filter(
              (message: any) =>
                (message?.role === "user" || message?.role === "assistant") &&
                typeof message?.content === "string",
            )
            .map((message: any) => ({
              role: message.role,
              text: message.content,
            })),
        );
      })
      .catch((error: any) => {
        if (active && error?.response?.status !== 401) {
          setMessages((current) =>
            current.length
              ? current
              : [
                  {
                    role: "assistant",
                    text: "Conversation history is temporarily unavailable. You can still send a new message.",
                  },
                ],
          );
        }
      });
    return () => {
      active = false;
    };
  }, [aiOpen, props.assistantEndpoint]);

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-40 flex h-16 items-center border-b border-slate-200 bg-white px-4 lg:px-6">
        <button
          type="button"
          className="mr-3 lg:hidden"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>
        <a
          href="/"
          className="hidden items-center gap-2 font-black text-slate-900 lg:flex lg:w-56"
        >
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-600 text-xs text-white">
            TS
          </span>
          TrueStep
        </a>
        <div className="mx-auto w-full max-w-xl">
          <label className="flex h-10 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                props.onSearch?.(event.target.value);
              }}
              placeholder={props.searchPlaceholder}
              className="w-full bg-transparent text-sm outline-none"
            />
          </label>
        </div>
        <div className="ml-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setNotificationsOpen((open) => !open);
              if (!notificationsOpen) void loadNotifications();
            }}
            className="relative grid h-10 w-10 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600"
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-blue-600 px-1 text-[9px] font-bold text-white">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setAiOpen(true)}
            className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-700"
          >
            <Bot className="h-4 w-4 text-blue-600" />
            <span className="hidden sm:inline">Ask AI</span>
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setProfileOpen((value) => !value)}
              className="flex h-10 items-center gap-2 rounded-lg px-1 text-left"
            >
              <span className="grid h-9 w-9 place-items-center rounded-full bg-blue-50 text-xs font-black text-blue-600">
                {(user?.email ?? "U").slice(0, 2).toUpperCase()}
              </span>
              <span className="hidden md:block">
                <span className="block max-w-32 truncate text-xs font-black">
                  {props.identityName}
                </span>
                <span className="block text-[10px] capitalize text-slate-500">
                  {user?.role}
                </span>
              </span>
              <ChevronDown className="hidden h-4 w-4 text-slate-400 md:block" />
            </button>
            {profileOpen && (
              <div className="absolute right-0 top-12 w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-xs">
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    window.location.href = "/login";
                  }}
                  className="w-full rounded-lg px-3 py-2 text-left text-sm font-bold text-slate-600 hover:bg-slate-50"
                >
                  Log out
                </button>
              </div>
            )}
          </div>
        </div>
        {notificationsOpen && (
          <>
            <button
              type="button"
              aria-label="Close notifications"
              className="fixed inset-0 z-40 cursor-default"
              onClick={() => setNotificationsOpen(false)}
            />
            <section className="absolute right-4 top-[calc(100%-4px)] z-50 w-[min(92vw,380px)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-md lg:right-6">
              <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h2 className="text-sm font-black text-slate-900">
                  Notifications
                </h2>
                <button
                  type="button"
                  disabled={unreadCount === 0}
                  onClick={() => void markAllNotificationsRead()}
                  className="text-xs font-bold text-blue-600 disabled:text-slate-400"
                >
                  Mark all as read
                </button>
              </header>
              {notificationError && (
                <p className="px-4 py-3 text-xs text-rose-600">
                  {notificationError}
                </p>
              )}
              <div className="max-h-[min(60vh,420px)] overflow-y-auto">
                {notifications.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-slate-500">
                    No notifications yet.
                  </p>
                ) : (
                  notifications.map((notification) => (
                    <button
                      type="button"
                      key={notification.id}
                      onClick={() => void openNotification(notification)}
                      className="flex w-full gap-3 border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50"
                    >
                      <span
                        className={`mt-1 h-2 w-2 shrink-0 rounded-full ${notification.read ? "bg-slate-200" : "bg-blue-600"}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-black text-slate-800">
                          {notification.title}
                        </span>
                        <span className="mt-1 block text-xs leading-5 text-slate-600">
                          {notification.message}
                        </span>
                        <span className="mt-1 block text-[10px] text-slate-400">
                          {new Date(notification.createdAt).toLocaleString()}
                        </span>
                      </span>
                    </button>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </header>

      {drawerOpen && (
        <button
          type="button"
          aria-label="Close menu overlay"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-slate-900/20 lg:hidden"
        />
      )}
      <aside
        className={`fixed left-0 top-0 z-50 h-screen w-64 border-r border-slate-200 bg-white transition-transform lg:top-16 lg:z-30 lg:h-[calc(100vh-64px)] ${drawerOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        <Sidebar />
      </aside>

      <section
        className={`transition-[margin] duration-200 lg:ml-64 ${aiOpen ? "xl:mr-96" : "lg:mr-0"}`}
      >
        <div className="mx-auto max-w-[1500px] p-4 sm:p-6 lg:p-8">
          <div className="mb-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                {props.title}
                <div className="mt-2 text-sm text-slate-600">
                  {props.subtitle}
                </div>
              </div>
              <div className="w-full sm:w-72">
                <div className="mb-2 flex justify-between text-xs">
                  <span className="font-bold text-slate-500">
                    {props.progressLabel}
                  </span>
                  <span className="font-black text-slate-900">
                    {props.progress}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-blue-600"
                    style={{ width: `${props.progress}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
          {props.children}
        </div>
      </section>

      {aiOpen && (
        <button
          type="button"
          aria-label="Close AI overlay"
          onClick={() => setAiOpen(false)}
          className="fixed inset-0 z-40 bg-slate-900/10 xl:hidden"
        />
      )}
      <aside
        className={`fixed right-0 top-0 z-50 flex h-screen w-[min(92vw,384px)] flex-col border-l border-slate-200 bg-white transition-transform xl:top-16 xl:h-[calc(100vh-64px)] ${aiOpen ? "translate-x-0" : "translate-x-full"}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
          <div>
            <p className="text-sm font-black">TrueStep AI</p>
            <p className="text-[11px] text-slate-500">
              {props.roleLabel} Assistant
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAiOpen(false)}
            aria-label="Close assistant"
          >
            <X className="h-5 w-5 text-slate-500" />
          </button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.length === 0 && (
            <div className="space-y-2">
              <p className="text-xs text-slate-500">How can I help today?</p>
            </div>
          )}
          {messages.map((message, index) => (
            <div
              key={index}
              className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${message.role === "user" ? "ml-auto bg-blue-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              <Suspense fallback={message.text}>
                <ReactMarkdown
                  components={{
                    p: ({ children }) => (
                      <p className="mb-2 last:mb-0">{children}</p>
                    ),
                    ul: ({ children }) => (
                      <ul className="mb-2 list-disc pl-5">{children}</ul>
                    ),
                    ol: ({ children }) => (
                      <ol className="mb-2 list-decimal pl-5">{children}</ol>
                    ),
                    a: ({ children, href }) => (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                      >
                        {children}
                      </a>
                    ),
                  }}
                >
                  {message.text}
                </ReactMarkdown>
              </Suspense>
            </div>
          ))}
          {chatLoading && (
            <div className="w-fit rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-500">
              Thinking…
            </div>
          )}
        </div>
        <div className="border-t border-slate-200 p-3">
          <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
            {(
              props.assistantQuickActions ?? [
                "Check my fit",
                "Tailor CV",
                "Draft cover letter",
                "Skill-gap advice",
              ]
            ).map((item) => (
              <button
                type="button"
                key={item}
                onClick={() => void sendMessage(item)}
                disabled={chatLoading}
                className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-[10px] font-bold text-slate-600 disabled:opacity-50"
              >
                {item}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Ask TrueStep AI…"
              className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-600"
            />
            <button
              type="button"
              onClick={() => sendMessage()}
              disabled={chatLoading}
              className="h-10 rounded-lg bg-blue-600 px-4 text-xs font-black text-white"
            >
              Send
            </button>
          </div>
        </div>
      </aside>
    </main>
  );
}
