import { useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  BriefcaseBusiness,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  Target,
} from "lucide-react";
import DashboardShell from "../../components/layout/DashboardShell";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";

type Opportunity = {
  _id: string;
  title: string;
  organizationName: string;
  category: string;
  deadline?: string;
  description: string;
  location?: { country?: string; isRemote?: boolean };
  financials?: { isPaid?: boolean };
  verificationBadge?: boolean;
  originalUrl?: string;
  applicationUrl?: string;
  sourceUrl?: string;
  eligibility?: { requiredSkills?: string[] };
};

type Application = {
  opportunityId: string;
  status: string;
  opportunity?: Opportunity;
};

type AssistantRequest = {
  id: string;
  opportunityId?: string;
  title: string;
  organizationName?: string;
  requirements?: string[];
  mode: "eligibility" | "cv_tailor" | "cover_letter" | "interview_prep";
  prompt: string;
};

export default function SeekerDashboard() {
  const { user, loading: authLoading } = useAuth();
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [saved, setSaved] = useState<Opportunity[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [dashboard, setDashboard] = useState<any>({});
  const [profile, setProfile] = useState<any>({});
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState("");
  const [applyingId, setApplyingId] = useState("");
  const [assistantRequest, setAssistantRequest] =
    useState<AssistantRequest | null>(null);

  async function load(showLoading = true) {
    if (user?.role !== "seeker") return;
    if (showLoading) setLoading(true);
    try {
      const opportunityCategory =
        category && category !== "Saved" && category !== "Applications"
          ? category
          : "";
      const [opps, dash, savedRes, apps, profileRes] = await Promise.all([
        api.get("/opportunities", {
          params: {
            limit: 30,
            ...(opportunityCategory ? { category: opportunityCategory } : {}),
            ...(search ? { q: search } : {}),
          },
        }),
        api.get("/seeker/dashboard"),
        api.get("/seeker/saved"),
        api.get("/seeker/applications"),
        api.get("/seeker/profile"),
      ]);
      const dashboardData =
        dash.data && typeof dash.data === "object" ? dash.data : {};
      setDashboard({
        ...dashboardData,
        stats:
          dashboardData.stats && typeof dashboardData.stats === "object"
            ? dashboardData.stats
            : {},
        recommended: Array.isArray(dashboardData.recommended)
          ? dashboardData.recommended.filter(
              (item: unknown) => Boolean(item) && typeof item === "object",
            )
          : [],
        upcomingDeadlines: Array.isArray(dashboardData.upcomingDeadlines)
          ? dashboardData.upcomingDeadlines.filter(
              (item: unknown) => Boolean(item) && typeof item === "object",
            )
          : [],
      });
      setOpportunities(
        !opportunityCategory && dashboardData.recommended?.length
          ? dashboardData.recommended.filter(
              (item: unknown): item is Opportunity =>
                Boolean(item) && typeof item === "object",
            )
          : Array.isArray(opps.data?.opportunities)
            ? opps.data.opportunities.filter(
                (item: unknown): item is Opportunity =>
                  Boolean(item) && typeof item === "object",
              )
            : [],
      );
      setSaved(
        Array.isArray(savedRes.data?.saved)
          ? savedRes.data.saved.filter(
              (item: unknown): item is Opportunity =>
                Boolean(item) && typeof item === "object",
            )
          : [],
      );
      setApplications(
        Array.isArray(apps.data?.applications)
          ? apps.data.applications.filter(
              (item: unknown): item is Application =>
                Boolean(item) &&
                typeof item === "object" &&
                typeof (item as Application).opportunityId === "string",
            )
          : [],
      );
      setProfile(
        profileRes.data && typeof profileRes.data === "object"
          ? profileRes.data
          : {},
      );
      setError("");
    } catch (err: any) {
      if (err?.response?.status === 401) return;
      setError(err?.response?.data?.error ?? "Unable to load your dashboard.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }

  useEffect(() => {
    if (user?.role === "seeker") void load();
  }, [category, user?.id, user?.role]);

  const filtered = useMemo(
    () =>
      opportunities.filter(
        (item) =>
          !search ||
          `${item.title} ${item.organizationName} ${item.category}`
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [opportunities, search],
  );
  const isSaved = (id: string) => saved.some((item) => item._id === id);
  const trackedApplication = (id: string) =>
    applications.find((application) => application.opportunityId === id);

  async function toggleSaved(item: Opportunity) {
    try {
      if (isSaved(item._id)) {
        await api.delete(`/seeker/saved/${item._id}`);
        setSaved((current) => current.filter((row) => row._id !== item._id));
      } else {
        await api.post(`/seeker/saved/${item._id}`);
        setSaved((current) => [...current, item]);
      }
    } catch (err: any) {
      if (err?.response?.status === 401) return;
      setError(
        err?.response?.data?.error ?? "Could not update saved opportunities.",
      );
    }
  }

  async function apply(item: Opportunity) {
    if (trackedApplication(item._id)) {
      setCategory("Applications");
      return;
    }
    setApplyingId(item._id);
    try {
      const { data } = await api.post(`/seeker/applications/${item._id}`, {
        status: "in_progress",
      });
      const application = data.application;
      setApplications((current) => [
        { ...application, opportunityId: item._id, opportunity: item },
        ...current.filter((row) => row.opportunityId !== item._id),
      ]);
      setDashboard((current: any) => ({
        ...current,
        stats: {
          ...current?.stats,
          applicationsInProgress:
            Number(current?.stats?.applicationsInProgress ?? 0) + 1,
        },
      }));
    } catch (err: any) {
      if (err?.response?.status === 401) return;
      setError(
        err?.response?.data?.error ?? "Could not track this application.",
      );
    } finally {
      setApplyingId("");
    }
  }

  async function updateApplicationStatus(item: Application, status: string) {
    try {
      const { data } = await api.patch(
        `/seeker/applications/${item.opportunityId}`,
        { status },
      );
      setApplications((current) =>
        current.map((row) =>
          row.opportunityId === item.opportunityId
            ? { ...row, ...data.application }
            : row,
        ),
      );
      setError("");
    } catch (err: any) {
      if (err?.response?.status === 401) return;
      setError(
        err?.response?.data?.error ?? "Could not update application status.",
      );
    }
  }

  async function removeApplication(item: Application) {
    if (
      !window.confirm("Remove this opportunity from your application tracker?")
    )
      return;
    try {
      await api.delete(`/seeker/applications/${item.opportunityId}`);
      setApplications((current) =>
        current.filter((row) => row.opportunityId !== item.opportunityId),
      );
    } catch (err: any) {
      if (err?.response?.status === 401) return;
      setError(
        err?.response?.data?.error ?? "Could not remove this application.",
      );
    }
  }

  async function refreshRecommendations() {
    setRefreshing(true);
    setRefreshMessage("");
    try {
      const { data } = await api.get("/seeker/dashboard");
      const dashboardData = data && typeof data === "object" ? data : {};
      setDashboard({
        ...dashboardData,
        stats:
          dashboardData.stats && typeof dashboardData.stats === "object"
            ? dashboardData.stats
            : {},
        recommended: Array.isArray(dashboardData.recommended)
          ? dashboardData.recommended.filter(
              (item: unknown) => Boolean(item) && typeof item === "object",
            )
          : [],
        upcomingDeadlines: Array.isArray(dashboardData.upcomingDeadlines)
          ? dashboardData.upcomingDeadlines.filter(
              (item: unknown) => Boolean(item) && typeof item === "object",
            )
          : [],
      });
      if (!category || category === "Saved" || category === "Applications") {
        if (!category)
          setOpportunities(
            Array.isArray(dashboardData.recommended)
              ? dashboardData.recommended.filter(
                  (item: unknown): item is Opportunity =>
                    Boolean(item) && typeof item === "object",
                )
              : [],
          );
      } else {
        const { data: result } = await api.get("/opportunities", {
          params: { limit: 30, category },
        });
        setOpportunities(
          Array.isArray(result?.opportunities)
            ? result.opportunities.filter(
                (item: unknown): item is Opportunity =>
                  Boolean(item) && typeof item === "object",
              )
            : [],
        );
      }
      setRefreshMessage("Recommendations refreshed");
      window.setTimeout(() => setRefreshMessage(""), 2800);
    } catch (err: any) {
      if (err?.response?.status !== 401)
        setError(
          err?.response?.data?.error ?? "Could not refresh recommendations.",
        );
    } finally {
      setRefreshing(false);
    }
  }

  function prepareWithAi(
    application: Application,
    mode: AssistantRequest["mode"],
    prompt: string,
  ) {
    const opportunity = application.opportunity;
    setAssistantRequest({
      id: `${application.opportunityId}:${mode}:${Date.now()}`,
      opportunityId: application.opportunityId,
      title: opportunity?.title ?? "Opportunity",
      organizationName: opportunity?.organizationName,
      requirements: opportunity?.eligibility?.requiredSkills ?? [],
      mode,
      prompt,
    });
  }

  const completion =
    profile?.profileCompletion ?? profile?.completionScore ?? 0;
  const stats = dashboard?.stats;
  const name =
    profile?.profile?.fullName || user?.email?.split("@")[0] || "Seeker";

  if (authLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50">
        <p className="text-sm font-bold text-slate-500">
          Checking seeker session…
        </p>
      </main>
    );
  }
  if (!user || user.role !== "seeker") {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50">
        <p className="text-sm font-bold text-slate-500">
          Redirecting to your dashboard…
        </p>
      </main>
    );
  }

  return (
    <DashboardShell
      roleLabel="Opportunity"
      searchPlaceholder="Search opportunities"
      onSearch={setSearch}
      identityName={name}
      identityMeta="Seeker · Opportunity network"
      title={
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-600">
            Seeker dashboard
          </p>
          <h1 className="mt-1 text-2xl font-black text-slate-900">
            Welcome back, {name}
          </h1>
        </div>
      }
      subtitle="Your trusted opportunities and application progress"
      progressLabel="Profile completion"
      progress={completion}
      assistantRequest={assistantRequest}
      onNotificationNavigate={async (notification) => {
        if (notification.action === "applications") {
          setCategory("Applications");
          return;
        }
        const opportunity = opportunities.find(
          (item) => item._id === notification.opportunityId,
        );
        setCategory("");
        if (opportunity) {
          setSearch(opportunity.title);
          return;
        }
        if (notification.opportunityId) {
          try {
            const { data } = await api.get(
              `/opportunities/${notification.opportunityId}`,
            );
            if (data.opportunity) {
              setOpportunities((current) => [
                data.opportunity,
                ...current.filter((item) => item._id !== data.opportunity._id),
              ]);
              setSearch(data.opportunity.title);
            }
          } catch {
            setError("This opportunity is no longer available.");
          }
        }
      }}
      nav={[
        {
          label: "Dashboard",
          icon: <Target className="h-4 w-4" />,
          active: true,
          onClick: () => window.scrollTo({ top: 0, behavior: "smooth" }),
        },
        {
          label: "Discover",
          icon: <BriefcaseBusiness className="h-4 w-4" />,
          onClick: () => setCategory(""),
        },
        {
          label: "Saved",
          icon: <Bookmark className="h-4 w-4" />,
          count: saved.length,
          onClick: () => setCategory("Saved"),
        },
        {
          label: "Applications",
          icon: <Sparkles className="h-4 w-4" />,
          count: applications.length,
          onClick: () => setCategory("Applications"),
        },
        {
          label: "Profile",
          icon: <Target className="h-4 w-4" />,
          onClick: () => (window.location.href = "/onboarding"),
        },
      ]}
    >
      {error && (
        <div className="mb-4 rounded-lg border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-600">
          {error}
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          [
            "Saved",
            saved.length,
            "text-blue-600 bg-blue-50",
            <Bookmark className="h-4 w-4" />,
          ],
          [
            "Applications",
            applications.length,
            "text-violet-600 bg-violet-50",
            <BriefcaseBusiness className="h-4 w-4" />,
          ],
          [
            "AI matches",
            stats?.recommended ?? 0,
            "text-emerald-600 bg-emerald-50",
            <Sparkles className="h-4 w-4" />,
          ],
          [
            "New this week",
            stats?.newOpportunities ?? opportunities.length,
            "text-amber-600 bg-amber-50",
            <Target className="h-4 w-4" />,
          ],
        ].map(([label, value, style, icon]) => (
          <article
            key={String(label)}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-500">{label}</p>
              <span
                className={`grid h-9 w-9 place-items-center rounded-lg ${style}`}
              >
                {icon}
              </span>
            </div>
            <strong className="mt-3 block text-3xl font-black text-slate-900">
              {String(value)}
            </strong>
          </article>
        ))}
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <section className="xl:col-span-2">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs font-black text-blue-600">
                CURATED FOR YOU
              </p>
              <h2 className="mt-1 text-xl font-black">
                Recommended opportunities
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void refreshRecommendations()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 disabled:cursor-wait disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          {refreshMessage && (
            <p
              className="mt-2 text-right text-xs font-bold text-emerald-600"
              role="status"
            >
              {refreshMessage}
            </p>
          )}
          <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
            {[
              "",
              "Jobs",
              "Scholarships",
              "Internships",
              "Free courses",
              "Volunteering",
            ].map((item) => (
              <button
                type="button"
                key={item || "all"}
                onClick={() => setCategory(item)}
                className={`whitespace-nowrap rounded-full px-3 py-2 text-xs font-bold ${category === item ? "bg-blue-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}
              >
                {item || "All"}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Loading opportunities…
            </div>
          ) : category === "Saved" ? (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {saved.map((item) => (
                <OpportunityCard
                  key={item._id}
                  item={item}
                  saved
                  onSave={() => toggleSaved(item)}
                  tracked={Boolean(trackedApplication(item._id))}
                  applying={applyingId === item._id}
                  onApply={() => void apply(item)}
                  onContinue={() => setCategory("Applications")}
                />
              ))}
              {saved.length === 0 && (
                <Empty label="No saved opportunities yet." />
              )}
            </div>
          ) : category === "Applications" ? (
            <div className="mt-4 space-y-3">
              {applications.map((application) => {
                const item = application.opportunity;
                if (!item) return null;
                const externalUrl = safeExternalUrl(
                  item.applicationUrl ?? item.sourceUrl ?? item.originalUrl,
                );
                return (
                  <article
                    key={application.opportunityId}
                    className="rounded-xl border border-slate-200 bg-white p-5"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-black text-blue-700">
                            {item.category}
                          </span>
                          {item.verificationBadge && (
                            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-black text-emerald-700">
                              ✓ Verified
                            </span>
                          )}
                        </div>
                        <h3 className="mt-3 text-lg font-black text-slate-900">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-sm font-bold text-slate-600">
                          {item.organizationName}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {item.location?.isRemote
                            ? "Remote"
                            : item.location?.country || "Location flexible"}
                          {item.deadline
                            ? ` · Due ${new Date(item.deadline).toLocaleDateString()}`
                            : " · No deadline"}
                        </p>
                      </div>
                      <label className="shrink-0 text-xs font-bold text-slate-500">
                        Status
                        <select
                          value={application.status}
                          onChange={(event) =>
                            void updateApplicationStatus(
                              application,
                              event.target.value,
                            )
                          }
                          className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700"
                        >
                          {[
                            ["in_progress", "In Progress"],
                            ["submitted", "Submitted Externally"],
                            ["interview", "Interview"],
                            ["offer", "Offer / Accepted"],
                            ["rejected", "Rejected / Withdrawn"],
                          ].map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="mt-5 flex flex-wrap gap-2">
                      {externalUrl ? (
                        <a
                          href={externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-black text-white"
                        >
                          Apply Externally ↗
                        </a>
                      ) : (
                        <span className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-500">
                          External application link unavailable
                        </span>
                      )}
                      {application.status !== "submitted" && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateApplicationStatus(
                              application,
                              "submitted",
                            )
                          }
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-700"
                        >
                          Mark as Submitted Externally
                        </button>
                      )}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                      <button
                        type="button"
                        onClick={() =>
                          prepareWithAi(
                            application,
                            "cover_letter",
                            `Draft a tailored cover letter for ${item.title} at ${item.organizationName}. Use my profile and these requirements: ${(item.eligibility?.requiredSkills ?? []).join(", ") || "see the opportunity details"}.`,
                          )
                        }
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700"
                      >
                        Draft Cover Letter
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          prepareWithAi(
                            application,
                            "cv_tailor",
                            `Help tailor my CV for ${item.title} at ${item.organizationName}. Highlight experience relevant to: ${(item.eligibility?.requiredSkills ?? []).join(", ") || "the opportunity requirements"}.`,
                          )
                        }
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700"
                      >
                        Tailor CV
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          prepareWithAi(
                            application,
                            "interview_prep",
                            `Prepare me for an interview for ${item.title} at ${item.organizationName}. Include likely questions based on: ${(item.eligibility?.requiredSkills ?? []).join(", ") || "the opportunity details"}.`,
                          )
                        }
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700"
                      >
                        Prep Interview
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeApplication(application)}
                        className="ml-auto rounded-lg px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50"
                      >
                        Remove / Withdraw
                      </button>
                    </div>
                  </article>
                );
              })}
              {applications.length === 0 && (
                <Empty label="No applications tracked yet." />
              )}
            </div>
          ) : (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {filtered.map((item) => (
                <OpportunityCard
                  key={item._id}
                  item={item}
                  saved={isSaved(item._id)}
                  onSave={() => toggleSaved(item)}
                  tracked={Boolean(trackedApplication(item._id))}
                  applying={applyingId === item._id}
                  onApply={() => void apply(item)}
                  onContinue={() => setCategory("Applications")}
                />
              ))}
              {filtered.length === 0 && (
                <Empty label="No opportunities match this view." />
              )}
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-black">Quick actions</h3>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCategory("")}
                className="rounded-lg bg-blue-50 px-3 py-3 text-xs font-bold text-blue-600"
              >
                Discover
              </button>
              <button
                type="button"
                onClick={() => (window.location.href = "/onboarding")}
                className="rounded-lg bg-slate-100 px-3 py-3 text-xs font-bold text-slate-600"
              >
                Improve profile
              </button>
            </div>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-black">Upcoming deadlines</h3>
            <div className="mt-3 space-y-3">
              {(Array.isArray(dashboard?.upcomingDeadlines)
                ? dashboard.upcomingDeadlines
                : []
              )
                .slice(0, 4)
                .map((item: Opportunity) => (
                  <div
                    key={item._id}
                    className="border-b border-slate-100 pb-3 last:border-0"
                  >
                    <p className="text-xs font-bold">{item.title}</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {item.deadline
                        ? new Date(item.deadline).toLocaleDateString()
                        : "No deadline"}
                    </p>
                  </div>
                ))}
              {(!Array.isArray(dashboard?.upcomingDeadlines) ||
                dashboard.upcomingDeadlines.length === 0) && (
                <p className="text-xs text-slate-500">
                  No deadlines scheduled.
                </p>
              )}
            </div>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-black">Skill-gap bridge</h3>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Improve your profile with specific skills to raise your match
              quality.
            </p>
            <button
              type="button"
              onClick={() => (window.location.href = "/onboarding")}
              className="mt-3 w-full rounded-lg border border-slate-200 py-2.5 text-xs font-bold text-blue-600"
            >
              Update skills
            </button>
          </section>
        </aside>
      </div>
    </DashboardShell>
  );
}

function Empty({ label }: { label: string }) {
  return (
    <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
      {label}
    </div>
  );
}

function OpportunityCard({
  item,
  saved,
  onSave,
  tracked,
  applying,
  onApply,
  onContinue,
}: {
  item: Opportunity;
  saved: boolean;
  onSave: () => void;
  tracked: boolean;
  applying: boolean;
  onApply: () => void;
  onContinue: () => void;
}) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-black text-blue-600">
          AI MATCH
        </span>
        <button
          type="button"
          onClick={onSave}
          aria-label={saved ? "Unsave opportunity" : "Save opportunity"}
          className={`grid h-9 w-9 place-items-center rounded-lg ${
            saved ? "bg-blue-50 text-blue-600" : "bg-slate-50 text-slate-500"
          }`}
        >
          <Bookmark
            className="h-4 w-4"
            fill={saved ? "currentColor" : "none"}
          />
        </button>
      </div>
      <h3 className="mt-4 text-base font-black text-slate-900">{item.title}</h3>
      <p className="mt-1 text-xs text-slate-500">
        {item.organizationName} ·{" "}
        {item.location?.country || "Location flexible"}
      </p>
      <p className="mt-3 line-clamp-2 text-xs leading-5 text-slate-600">
        {item.description}
      </p>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-[11px] text-slate-500">
          {item.deadline
            ? `Due ${new Date(item.deadline).toLocaleDateString()}`
            : "No deadline"}
        </span>
        {tracked ? (
          <button
            type="button"
            onClick={onContinue}
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-700"
          >
            Continue Application ✓
          </button>
        ) : (
          <button
            type="button"
            onClick={onApply}
            disabled={applying}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-black text-white disabled:opacity-60"
          >
            {applying && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
            {applying ? "Tracking…" : "Apply now"}
          </button>
        )}
      </div>
    </article>
  );
}

function safeExternalUrl(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}
