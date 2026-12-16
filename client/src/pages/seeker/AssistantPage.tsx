import { useEffect, useState } from "react";
import { api } from "../../services/api";

type Message = { role: "user" | "assistant"; content: string };

export default function AssistantPage() {
  const params = new URLSearchParams(window.location.search);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sessionId, setSessionId] = useState<string>();
  const [sessions, setSessions] = useState<any[]>([]);
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [opportunityId, setOpportunityId] = useState(
    params.get("opportunityId") ?? "",
  );
  const [mode] = useState<any>(params.get("mode") ?? "discover");
  const [loading, setLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    void api
      .get("/assistant/sessions")
      .then((r) => setSessions(r.data.sessions ?? []))
      .catch(() => {});
    void api
      .get("/opportunities", { params: { limit: 30 } })
      .then((r) => setOpportunities(r.data.opportunities ?? []))
      .catch(() => {});
  }, []);

  async function send(message = input) {
    const text = message.trim();
    if (!text) return;
    setMessages((old) => [...old, { role: "user", content: text }]);
    setInput("");
    setLoading(true);
    try {
      const r = await api.post("/assistant/chat", {
        message: text,
        sessionId,
        opportunityId: opportunityId || undefined,
        mode,
      });
      setSessionId(r.data.sessionId);
      setMessages((old) => [
        ...old,
        { role: "assistant", content: r.data.reply },
      ]);
      const history = await api.get("/assistant/sessions");
      setSessions(history.data.sessions ?? []);
    } catch (error: any) {
      setMessages((old) => [
        ...old,
        {
          role: "assistant",
          content: error?.response?.data?.error ?? "Assistant unavailable.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function openSession(id: string) {
    const r = await api.get(`/assistant/sessions/${id}`);
    setSessionId(id);
    setMessages(
      (r.data.session?.messages ?? []).map((message: any) => ({
        role: message.role,
        content: message.content,
      })),
    );
    setDrawerOpen(false);
  }

  const chips = [
    "What opportunities fit my profile?",
    "How can I qualify for tech roles?",
    "Help me prepare a CV",
  ];

  return (
    <main className="flex h-screen w-full min-w-0 overflow-hidden bg-[#f8fafc]">
      {drawerOpen && (
        <button
          type="button"
          aria-label="Close conversations"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-full w-[280px] shrink-0 flex-col bg-[#0b192c] p-4 text-white transition-transform duration-200 lg:static lg:z-auto lg:w-[260px] lg:translate-x-0 ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <a href="/" className="flex items-center gap-2 px-1 text-lg font-black">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#2563eb] text-xs">
            TS
          </span>
          TrueStep
        </a>
        <div className="mt-7 flex items-center justify-between">
          <h1 className="text-sm font-black">Conversations</h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close conversations"
              className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 text-sm lg:hidden"
            >
              ×
            </button>
            <button
              onClick={() => {
                setMessages([]);
                setSessionId(undefined);
              }}
              className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold hover:bg-white/15"
            >
              + New
            </button>
          </div>
        </div>
        <div className="mt-4 space-y-1 overflow-y-auto">
          {sessions.map((session) => (
            <button
              key={session._id}
              onClick={() => void openSession(session._id)}
              className="w-full truncate rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-slate-300 hover:bg-white/5"
            >
              {session.title}
            </button>
          ))}
        </div>
        <a
          href="/seeker"
          className="mt-auto rounded-lg border border-white/10 px-3 py-2.5 text-center text-xs font-bold text-slate-300"
        >
          ← Seeker dashboard
        </a>
      </aside>

      <section className="flex h-full w-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="shrink-0 border-b border-slate-100 bg-white px-3 py-3 sm:px-5">
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open conversations"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-200 text-lg text-slate-700 lg:hidden"
              >
                ☰
              </button>
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-[#2563eb]">
                  TRUESTEP AI
                </p>
                <h2 className="truncate text-base font-black text-[#0b192c] sm:text-lg">
                  Opportunity Assistant
                </h2>
              </div>
            </div>
            <select
              value={opportunityId}
              onChange={(e) => setOpportunityId(e.target.value)}
              className="max-w-full rounded-lg border border-slate-200 px-3 py-2 text-xs sm:max-w-[280px] md:min-w-[220px]"
            >
              <option value="">General context</option>
              {opportunities.map((opportunity) => (
                <option key={opportunity._id} value={opportunity._id}>
                  {opportunity.title}
                </option>
              ))}
            </select>
          </div>
        </header>

        <div className="flex min-h-0 w-full flex-1 flex-col">
          <div className="w-full flex-1 overflow-y-auto px-3 py-5 sm:px-6">
            {messages.length === 0 && (
              <div className="mx-auto my-auto max-w-lg text-center">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-blue-50 text-2xl text-[#2563eb]">
                  ✦
                </span>
                <h3 className="mt-5 text-xl font-black text-[#0b192c]">
                  How can I help your next step?
                </h3>
                <p className="mt-2 text-sm text-slate-500">
                  Ask about opportunities, eligibility, applications or skill
                  gaps.
                </p>
              </div>
            )}
            <div className="mt-auto space-y-3">
              {messages.map((message, index) => (
                <div
                  key={index}
                  className={`max-w-2xl rounded-2xl px-4 py-3 text-sm leading-6 ${
                    message.role === "user"
                      ? "ml-auto bg-[#2563eb] text-white"
                      : "border border-slate-100 bg-white text-slate-700 shadow-sm"
                  }`}
                >
                  {message.content}
                </div>
              ))}
              {loading && (
                <div className="w-fit rounded-2xl border border-slate-100 bg-white px-4 py-3 text-sm text-slate-500">
                  Thinking…
                </div>
              )}
            </div>
          </div>

          <div className="sticky bottom-0 w-full shrink-0 border-t border-slate-100 bg-white px-3 py-3 sm:px-6">
            <div className="w-full">
              <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
                {chips.map((chip) => (
                  <button
                    key={chip}
                    onClick={() => void send(chip)}
                    className="whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600 hover:border-blue-200"
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <div className="flex min-w-0 items-end gap-2">
                <textarea
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  className="min-h-[48px] min-w-0 flex-1 resize-none rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-[#2563eb]"
                  placeholder="Enter a message… Ask about opportunities"
                />
                <button
                  onClick={() => void send()}
                  disabled={loading}
                  className="h-[48px] shrink-0 rounded-xl bg-[#2563eb] px-4 text-sm font-black text-white sm:px-5"
                >
                  Send
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
