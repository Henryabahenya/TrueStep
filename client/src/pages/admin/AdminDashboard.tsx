import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  BadgeCheck,
  Building2,
  FileCheck2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Users,
} from "lucide-react";
import DashboardShell from "../../components/layout/DashboardShell";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";

type Tab = "organizations" | "opportunities" | "accounts" | "logs";
type OrganizationAction = "approve" | "request_info" | "reject";
type OpportunityAction = "approve" | "flag" | "reject";
type ReviewAction = {
  kind: "organization" | "opportunity";
  id: string;
  action: OrganizationAction | OpportunityAction;
  title: string;
};
const arrayOrEmpty = (value: unknown): any[] =>
  Array.isArray(value) ? value : [];
const statusOf = (item: any) =>
  String(item?.verification_status ?? item?.status ?? "pending").toLowerCase();
const aiActions = [
  "Scan pending listings for fee fraud",
  "Summarize verification queue",
  "Draft organization info request",
];
const opportunityCategories = [
  ["job", "Job"],
  ["scholarship", "Scholarship"],
  ["internship", "Internship"],
  ["course", "Course"],
  ["volunteering", "Volunteering"],
] as const;
type OpportunityDraft = {
  title: string;
  organizationId: string;
  organizationName: string;
  category: (typeof opportunityCategories)[number][0];
  location: string;
  workMode: string;
  description: string;
  skills: string;
  deadline: string;
  applicationUrl: string;
  zeroFeeConfirmed: boolean;
};
const emptyOpportunityDraft: OpportunityDraft = {
  title: "",
  organizationId: "",
  organizationName: "",
  category: "job",
  location: "",
  workMode: "onsite",
  description: "",
  skills: "",
  deadline: "",
  applicationUrl: "",
  zeroFeeConfirmed: false,
};

export default function AdminDashboard() {
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<Tab>("organizations");
  const [accounts, setAccounts] = useState<any[]>([]);
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [metrics, setMetrics] = useState({
    publishedOpportunities: 0,
    pendingOrganizations: 0,
    flaggedListings: 0,
    activeSeekers: 0,
  });
  const [search, setSearch] = useState("");
  const [orgFilter, setOrgFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [action, setAction] = useState<ReviewAction | null>(null);
  const [reason, setReason] = useState("");
  const [postOpen, setPostOpen] = useState(false);
  const [posting, setPosting] = useState(false);
  const [partnerMode, setPartnerMode] = useState<"existing" | "external">(
    "existing",
  );
  const [postDraft, setPostDraft] = useState<OpportunityDraft>(
    emptyOpportunityDraft,
  );
  const [successToast, setSuccessToast] = useState("");

  const load = useCallback(
    async (refresh = false) => {
      if (!user || user.role !== "admin") return;
      refresh ? setRefreshing(true) : setLoading(true);
      try {
        const [
          accountResponse,
          opportunityResponse,
          auditResponse,
          metricResponse,
        ] = await Promise.all([
          api.get("/admin/accounts"),
          api.get("/admin/opportunities", {
            params: { status: "admin_dashboard", limit: 100 },
          }),
          api.get("/admin/audit-logs", { params: { limit: 100, search } }),
          api.get("/admin/metrics"),
        ]);
        setAccounts(arrayOrEmpty(accountResponse.data?.accounts));
        setOpportunities(arrayOrEmpty(opportunityResponse.data?.opportunities));
        setLogs(arrayOrEmpty(auditResponse.data?.entries));
        setMetrics({
          publishedOpportunities:
            Number(metricResponse.data?.publishedOpportunities) || 0,
          pendingOrganizations:
            Number(metricResponse.data?.pendingOrganizations) || 0,
          flaggedListings: Number(metricResponse.data?.flaggedListings) || 0,
          activeSeekers: Number(metricResponse.data?.activeSeekers) || 0,
        });
        setError("");
      } catch (e: any) {
        if (e?.response?.status !== 401)
          setError(
            e?.response?.data?.error ?? "Unable to load governance data.",
          );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [search, user],
  );

  useEffect(() => {
    if (authLoading || user?.role !== "admin") return;
    const timer = window.setTimeout(() => void load(), search ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [authLoading, user?.role, load, search]);

  const organizations = useMemo(
    () =>
      accounts.filter(
        (item) =>
          item?.role === "organization" && Boolean(item?.organization_id),
      ),
    [accounts],
  );
  const verifiedOrganizations = useMemo(
    () => organizations.filter((item) => statusOf(item) === "verified"),
    [organizations],
  );
  const filteredOrganizations = useMemo(
    () =>
      organizations
        .filter((item) => {
          if (orgFilter === "all") return true;
          const status = statusOf(item);
          if (orgFilter === "pending")
            return ["pending", "pending_verification"].includes(status);
          return status === orgFilter;
        })
        .filter(
          (item) =>
            !search.trim() ||
            [
              item.organization_name,
              item.name,
              item.email,
              item.website,
              item.domain,
              item.registration_number,
            ].some((value) =>
              String(value ?? "")
                .toLowerCase()
                .includes(search.trim().toLowerCase()),
            ),
        ),
    [organizations, orgFilter, search],
  );
  const filteredOpportunities = useMemo(
    () =>
      opportunities.filter((item) => {
        const query = search.trim().toLowerCase();
        return (
          !query ||
          [item?.title, item?.organizationName, item?.originalUrl].some(
            (value) =>
              String(value ?? "")
                .toLowerCase()
                .includes(query),
          )
        );
      }),
    [opportunities, search],
  );
  const filteredAccounts = accounts.filter(
    (item) =>
      !search.trim() ||
      [item.email, item.name, item.role, item.status].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
      ),
  );
  const activeSeekers = metrics.activeSeekers;
  const pendingOrgs = organizations.filter((item) =>
    ["pending", "pending_verification", "info_requested"].includes(
      statusOf(item),
    ),
  );
  const flagged = opportunities.filter(
    (item) => item.status === "flagged" || Number(item.fraudRiskScore) >= 70,
  );
  const opportunityQueueCount = opportunities.filter((item) =>
    ["pending", "under_review", "flagged"].includes(item.status),
  ).length;

  async function submitReview(
    nextAction?: OrganizationAction | OpportunityAction,
  ) {
    if (!action) return;
    const selected = nextAction ?? action.action;
    const needsReason = selected !== "approve" || action.kind === "opportunity";
    if (needsReason && !reason.trim()) {
      setError("A written reason is required for this decision.");
      return;
    }
    setSubmitting(true);
    try {
      if (action.kind === "organization") {
        await api.post(
          `/admin/organizations/${encodeURIComponent(action.id)}/verify`,
          {
            action: selected,
            reason:
              reason.trim() ||
              "Organization identity and submitted details verified.",
          },
        );
      } else {
        await api.post(
          `/admin/opportunities/${encodeURIComponent(action.id)}/review`,
          {
            action: selected,
            reason: reason.trim(),
          },
        );
      }
      setAction(null);
      setReason("");
      setError("");
      await load(true);
    } catch (e: any) {
      setError(e?.response?.data?.error ?? "The governance action failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitOpportunity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!postDraft.zeroFeeConfirmed) {
      setError(
        "Confirm that this opportunity has no application fee before posting.",
      );
      return;
    }
    setPosting(true);
    setError("");
    try {
      const { data } = await api.post("/admin/opportunities", {
        title: postDraft.title.trim(),
        ...(postDraft.organizationId
          ? { organizationId: postDraft.organizationId }
          : { organizationName: postDraft.organizationName.trim() }),
        category: postDraft.category,
        location: postDraft.location.trim(),
        workMode: postDraft.workMode,
        description: postDraft.description.trim(),
        skills: postDraft.skills
          .split(",")
          .map((skill) => skill.trim())
          .filter(Boolean),
        ...(postDraft.deadline ? { deadline: postDraft.deadline } : {}),
        applicationUrl: postDraft.applicationUrl.trim(),
        zeroFeeConfirmed: true,
      });
      const created = data?.opportunity;
      if (!created)
        throw new Error("The API did not return the published opportunity.");
      setOpportunities((current) => [
        created,
        ...current.filter((item) => String(item._id) !== String(created._id)),
      ]);
      setTab("opportunities");
      setPostOpen(false);
      setPostDraft(emptyOpportunityDraft);
      setSuccessToast(`“${created.title}” is verified and published.`);
      window.setTimeout(() => setSuccessToast(""), 5000);
      await load(true);
    } catch (e: any) {
      setError(
        e?.response?.data?.error ??
          e?.message ??
          "Could not publish opportunity.",
      );
    } finally {
      setPosting(false);
    }
  }

  function openAction(
    item: any,
    kind: ReviewAction["kind"],
    selected: ReviewAction["action"],
  ) {
    setError("");
    setReason("");
    setAction({
      kind,
      id: String(
        kind === "organization"
          ? (item.organization_id ?? item.id)
          : (item._id ?? item.id),
      ),
      action: selected,
      title:
        kind === "organization"
          ? (item.organization_name ?? item.name ?? item.email)
          : item.title,
    });
  }
  function openPostOpportunity() {
    setError("");
    setSuccessToast("");
    setPostOpen(true);
  }

  if (authLoading || !user) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-8">
        <p className="text-sm font-bold text-slate-500">
          Checking administrator session…
        </p>
      </main>
    );
  }
  if (user.role !== "admin") {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-8">
        <section className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="text-xl font-black">Admin access required</h1>
          <a
            href="/login"
            className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white"
          >
            Sign in
          </a>
        </section>
      </main>
    );
  }

  return (
    <DashboardShell
      roleLabel="Governance"
      searchPlaceholder="Search organizations, listings or audit logs"
      onSearch={setSearch}
      notificationsEndpoint="/admin/notifications"
      assistantEndpoint="/admin/assistant"
      assistantQuickActions={aiActions}
      identityName={user.email?.split("@")[0] || "Administrator"}
      identityMeta="Administrator · Platform governance"
      title={
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-600">
            Admin console
          </p>
          <h1 className="mt-1 text-2xl font-black">Governance overview</h1>
        </div>
      }
      subtitle="Verification, fraud review, and platform trust operations"
      progressLabel="Queue health"
      progress={
        pendingOrgs.length + opportunityQueueCount > 0
          ? Math.max(
              12,
              Math.round(
                100 / (pendingOrgs.length + opportunityQueueCount + 1),
              ),
            )
          : 100
      }
      nav={[
        {
          label: "Organization review",
          icon: <Building2 className="h-4 w-4" />,
          active: tab === "organizations",
          count: pendingOrgs.length,
          onClick: () => setTab("organizations"),
        },
        {
          label: "Listing review",
          icon: <ShieldAlert className="h-4 w-4" />,
          active: tab === "opportunities",
          count: opportunityQueueCount,
          onClick: () => setTab("opportunities"),
        },
        {
          label: "Accounts",
          icon: <Users className="h-4 w-4" />,
          active: tab === "accounts",
          onClick: () => setTab("accounts"),
        },
        {
          label: "Audit logs",
          icon: <FileCheck2 className="h-4 w-4" />,
          active: tab === "logs",
          count: logs.length,
          onClick: () => setTab("logs"),
        },
      ]}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          Live governance queues and review history
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={openPostOpportunity}
            className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2 rounded-lg"
          >
            + Post Opportunity
          </button>
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />{" "}
            Refresh
          </button>
        </div>
      </div>
      {successToast && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800"
        >
          {successToast}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-600"
        >
          {error}
        </div>
      )}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          [
            "Published opportunities",
            metrics.publishedOpportunities,
            "text-blue-600",
          ],
          [
            "Organizations awaiting review",
            metrics.pendingOrganizations,
            "text-amber-600",
          ],
          [
            "Flagged / high-risk listings",
            metrics.flaggedListings,
            "text-rose-600",
          ],
          ["Active seekers", activeSeekers, "text-emerald-600"],
        ].map(([label, value, style]) => (
          <article
            key={String(label)}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <p className="text-xs font-bold text-slate-500">{label}</p>
            <strong className={`mt-3 block text-3xl font-black ${style}`}>
              {value}
            </strong>
          </article>
        ))}
      </section>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <section className="xl:col-span-2">
          <p className="text-xs font-black text-blue-600">LIVE QUEUE</p>
          <div className="mt-1 flex items-center justify-between gap-3">
            <h2 className="text-xl font-black">
              {tab === "organizations"
                ? "Organization verification"
                : tab === "opportunities"
                  ? "Opportunity moderation"
                  : tab === "accounts"
                    ? "Platform accounts"
                    : "Governance audit log"}
            </h2>
            {tab === "opportunities" && (
              <button
                type="button"
                onClick={openPostOpportunity}
                className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2 rounded-lg"
              >
                + Post Opportunity
              </button>
            )}
          </div>
          {loading ? (
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Loading governance data…
            </div>
          ) : tab === "organizations" ? (
            <>
              <div
                className="mt-4 flex flex-wrap gap-2"
                role="group"
                aria-label="Organization status filters"
              >
                {[
                  ["all", "All"],
                  ["pending", "Pending"],
                  ["info_requested", "Info requested"],
                  ["verified", "Verified"],
                  ["rejected", "Rejected"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setOrgFilter(value)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-bold ${orgFilter === value ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600"}`}
                  >
                    {label}{" "}
                    <span className="ml-1 text-[10px]">
                      {value === "all"
                        ? organizations.length
                        : organizations.filter((item) =>
                            value === "pending"
                              ? ["pending", "pending_verification"].includes(
                                  statusOf(item),
                                )
                              : statusOf(item) === value,
                          ).length}
                    </span>
                  </button>
                ))}
              </div>
              <div className="mt-4 space-y-3">
                {filteredOrganizations.map((item) => (
                  <article
                    key={item.organization_id ?? item.id}
                    className="rounded-xl border border-slate-200 bg-white p-5"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-black">
                            {item.organization_name ||
                              item.name ||
                              "Organization"}
                          </h3>
                          <StatusPill value={statusOf(item)} />
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Contact:{" "}
                          {item.contact_name || item.name || "Not provided"} ·{" "}
                          {item.email || "No email"}
                          {item.contact_phone ? ` · ${item.contact_phone}` : ""}
                        </p>
                        <p className="mt-2 text-xs text-slate-600">
                          Registered {formatDate(item.created_at)} ·
                          Registration:{" "}
                          {item.registration_number || "Not provided"}
                        </p>
                        {(item.website || item.domain) && (
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                            {item.website && (
                              <a
                                className="text-blue-600 underline"
                                href={safeHttpUrl(item.website)}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Website ↗
                              </a>
                            )}
                            {item.domain && (
                              <a
                                className="text-blue-600 underline"
                                href={safeHttpUrl(
                                  item.domain.includes("://")
                                    ? item.domain
                                    : `https://${item.domain}`,
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {item.domain} ↗
                              </a>
                            )}
                          </div>
                        )}
                        {item.review_note && (
                          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                            <strong>Latest note:</strong> {item.review_note}
                          </p>
                        )}
                      </div>
                      <div className="flex h-fit flex-wrap gap-2">
                        {statusOf(item) !== "verified" && (
                          <button
                            type="button"
                            onClick={() =>
                              openAction(item, "organization", "approve")
                            }
                            className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700"
                          >
                            Approve
                          </button>
                        )}
                        {!["verified", "rejected"].includes(statusOf(item)) && (
                          <button
                            type="button"
                            onClick={() =>
                              openAction(item, "organization", "request_info")
                            }
                            className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-bold text-amber-700"
                          >
                            Request info
                          </button>
                        )}
                        {!["verified", "rejected"].includes(statusOf(item)) && (
                          <button
                            type="button"
                            onClick={() =>
                              openAction(item, "organization", "reject")
                            }
                            className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
                {filteredOrganizations.length === 0 && (
                  <Empty label="No organizations match this status or search." />
                )}
              </div>
            </>
          ) : tab === "opportunities" ? (
            <div className="mt-4 space-y-3">
              {filteredOpportunities.map((item) => (
                <article
                  key={item._id}
                  className="rounded-xl border border-slate-200 bg-white p-5"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-black">
                          {item.title || "Untitled listing"}
                        </h3>
                        <RiskPill score={item.fraudRiskScore} />
                        <StatusPill value={item.status} />
                      </div>
                      <p className="mt-2 text-xs text-slate-600">
                        {item.organizationName || "Organization"} ·{" "}
                        {item.organizationVerified ? (
                          <span className="font-bold text-emerald-700">
                            <BadgeCheck className="mr-1 inline h-3.5 w-3.5" />
                            Verified organization
                          </span>
                        ) : (
                          <span className="font-bold text-amber-700">
                            Organization not verified
                          </span>
                        )}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        Zero-Fee Verification:{" "}
                        <strong
                          className={
                            item.financials?.hasApplicationFee === false
                              ? "text-emerald-700"
                              : item.financials?.hasApplicationFee
                                ? "text-rose-700"
                                : "text-amber-700"
                          }
                        >
                          {item.financials?.hasApplicationFee === false
                            ? "No application fee recorded"
                            : item.financials?.hasApplicationFee
                              ? "Application fee indicated"
                              : "Not confirmed"}
                        </strong>{" "}
                        ·{" "}
                        {item.financials?.isPaid
                          ? "Paid opportunity"
                          : "No payment recorded"}
                      </p>
                      {Array.isArray(item.fraudReasons) &&
                        item.fraudReasons.length > 0 && (
                          <p className="mt-2 text-xs text-rose-700">
                            Risk signals: {item.fraudReasons.join(" · ")}
                          </p>
                        )}
                      {item.originalUrl && (
                        <a
                          href={safeHttpUrl(item.originalUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 block max-w-lg truncate text-xs text-blue-600 underline"
                        >
                          Inspect source / application ↗ {item.originalUrl}
                        </a>
                      )}
                      {!item.originalUrl && (
                        <p className="mt-2 text-xs text-slate-400">
                          No source URL supplied.
                        </p>
                      )}
                    </div>
                    <div className="flex h-fit flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          openAction(item, "opportunity", "approve")
                        }
                        className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700"
                      >
                        Verify &amp; Publish
                      </button>
                      {item.status !== "flagged" && (
                        <button
                          type="button"
                          onClick={() =>
                            openAction(item, "opportunity", "flag")
                          }
                          className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-bold text-amber-700"
                        >
                          Flag
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          openAction(item, "opportunity", "reject")
                        }
                        className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"
                      >
                        Reject / Unpublish
                      </button>
                    </div>
                  </div>
                </article>
              ))}
              {filteredOpportunities.length === 0 && (
                <Empty label="No pending or flagged listings match your search." />
              )}
            </div>
          ) : tab === "accounts" ? (
            <div className="mt-4 space-y-3">
              {filteredAccounts.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-black">{item.email}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {item.role} · {item.status}
                      </p>
                    </div>
                    <StatusPill value={item.status} />
                  </div>
                </article>
              ))}
              {filteredAccounts.length === 0 && (
                <Empty label="No accounts match your search." />
              )}
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full min-w-[720px] text-left">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Admin actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">Written reason</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b border-slate-100 text-xs last:border-0"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                        {formatDate(item.created_at)}
                      </td>
                      <td className="px-4 py-3 font-semibold">
                        {item.admin_email || item.admin_id || "Administrator"}
                      </td>
                      <td className="px-4 py-3 font-bold">
                        {String(item.action_type ?? "").replaceAll("_", " ")}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.target_name || item.target_id}{" "}
                        <span className="text-slate-400">
                          ({item.target_type})
                        </span>
                      </td>
                      <td className="max-w-80 px-4 py-3 text-slate-600">
                        {item.reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {logs.length === 0 && (
                <p className="p-8 text-center text-sm text-slate-500">
                  No audit events recorded.
                </p>
              )}
            </div>
          )}
        </section>
        <aside className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-black">Governance health</h3>
            <div className="mt-3 space-y-3 text-xs text-slate-600">
              <p className="flex justify-between">
                <span>Pending organizations</span>
                <strong>{pendingOrgs.length}</strong>
              </p>
              <p className="flex justify-between">
                <span>Listing queue</span>
                <strong>{opportunityQueueCount}</strong>
              </p>
              <p className="flex justify-between">
                <span>Audit events loaded</span>
                <strong>{logs.length}</strong>
              </p>
            </div>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-black">Trust reminder</h3>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Use clear written reasons for moderation and verification
              decisions. Never treat a risk score alone as proof of fraud.
            </p>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-black">Quick Actions</h3>
            <button
              type="button"
              onClick={openPostOpportunity}
              className="mt-3 w-full bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2 rounded-lg"
            >
              + Post Opportunity
            </button>
          </section>
        </aside>
      </div>
      {postOpen && (
        <div
          className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-slate-900/35 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !posting)
              setPostOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="post-opportunity-title"
            className="my-6 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl"
          >
            <header className="flex items-start justify-between border-b border-slate-200 px-6 py-5">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.14em] text-blue-600">
                  Verified opportunity
                </p>
                <h2
                  id="post-opportunity-title"
                  className="mt-1 text-xl font-black"
                >
                  Post Opportunity
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Admin-curated listings are published directly to Seeker
                  discovery.
                </p>
              </div>
              <button
                type="button"
                disabled={posting}
                onClick={() => setPostOpen(false)}
                aria-label="Close opportunity form"
                className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100"
              >
                ✕
              </button>
            </header>
            <form onSubmit={submitOpportunity} className="space-y-4 p-6">
              <label className="block text-xs font-bold text-slate-700">
                Organization source
                <select
                  value={partnerMode}
                  onChange={(event) => {
                    setPartnerMode(
                      event.target.value as "existing" | "external",
                    );
                    setPostDraft((current) => ({
                      ...current,
                      organizationId: "",
                      organizationName: "",
                    }));
                  }}
                  className="mt-2 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal outline-none focus:border-blue-600"
                >
                  <option value="existing">Link a verified organization</option>
                  <option value="external">External verified partner</option>
                </select>
              </label>
              {partnerMode === "existing" &&
                verifiedOrganizations.length > 0 && (
                  <label className="block text-xs font-bold text-slate-700">
                    Verified organization
                    <select
                      value={postDraft.organizationId}
                      onChange={(event) =>
                        setPostDraft((current) => ({
                          ...current,
                          organizationId: event.target.value,
                          organizationName: "",
                        }))
                      }
                      required
                      className="mt-2 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal outline-none focus:border-blue-600"
                    >
                      <option value="">Select organization…</option>
                      {verifiedOrganizations.map((organization) => (
                        <option
                          key={organization.organization_id}
                          value={organization.organization_id}
                        >
                          {organization.organization_name || organization.name}{" "}
                          · {organization.email}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              {partnerMode === "existing" &&
                verifiedOrganizations.length === 0 && (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    There are no verified organizations to link. Choose External
                    verified partner above.
                  </p>
                )}
              {partnerMode === "external" && (
                <label className="block text-xs font-bold text-slate-700">
                  External verified partner name
                  <input
                    value={postDraft.organizationName}
                    onChange={(event) =>
                      setPostDraft((current) => ({
                        ...current,
                        organizationName: event.target.value,
                        organizationId: "",
                      }))
                    }
                    required={!postDraft.organizationId}
                    maxLength={180}
                    placeholder="Enter partner name"
                    className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-600"
                  />
                  <span className="mt-1 block font-normal text-slate-400">
                    Use this for partners verified outside the organization
                    account workflow.
                  </span>
                </label>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  Title
                  <input
                    required
                    minLength={3}
                    maxLength={180}
                    value={postDraft.title}
                    onChange={(event) =>
                      setPostDraft((current) => ({
                        ...current,
                        title: event.target.value,
                      }))
                    }
                    placeholder="Opportunity title"
                    className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-600"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Category
                  <select
                    value={postDraft.category}
                    onChange={(event) =>
                      setPostDraft((current) => ({
                        ...current,
                        category: event.target
                          .value as OpportunityDraft["category"],
                      }))
                    }
                    className="mt-2 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal outline-none focus:border-blue-600"
                  >
                    {opportunityCategories.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Location
                  <input
                    value={postDraft.location}
                    onChange={(event) =>
                      setPostDraft((current) => ({
                        ...current,
                        location: event.target.value,
                      }))
                    }
                    placeholder="Country, city, or remote"
                    className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-600"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Work mode
                  <select
                    value={postDraft.workMode}
                    onChange={(event) =>
                      setPostDraft((current) => ({
                        ...current,
                        workMode: event.target.value,
                      }))
                    }
                    className="mt-2 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal outline-none focus:border-blue-600"
                  >
                    <option value="onsite">On-site</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="remote">Remote</option>
                    <option value="full-time">Full-time</option>
                    <option value="part-time">Part-time</option>
                  </select>
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Deadline (optional)
                  <input
                    type="date"
                    value={postDraft.deadline}
                    onChange={(event) =>
                      setPostDraft((current) => ({
                        ...current,
                        deadline: event.target.value,
                      }))
                    }
                    className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-600"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Official application URL
                  <input
                    type="url"
                    required
                    value={postDraft.applicationUrl}
                    onChange={(event) =>
                      setPostDraft((current) => ({
                        ...current,
                        applicationUrl: event.target.value,
                      }))
                    }
                    placeholder="https://official.example/apply"
                    className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-600"
                  />
                </label>
              </div>
              <label className="block text-xs font-bold text-slate-700">
                Description
                <textarea
                  required
                  minLength={20}
                  maxLength={12000}
                  value={postDraft.description}
                  onChange={(event) =>
                    setPostDraft((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  rows={5}
                  placeholder="Describe the opportunity and application process…"
                  className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal outline-none focus:border-blue-600"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700">
                Required skills / requirements{" "}
                <span className="font-normal text-slate-400">
                  (comma-separated)
                </span>
                <input
                  value={postDraft.skills}
                  onChange={(event) =>
                    setPostDraft((current) => ({
                      ...current,
                      skills: event.target.value,
                    }))
                  }
                  placeholder="Communication, research, Python"
                  className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-blue-600"
                />
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-5 text-emerald-900">
                <input
                  type="checkbox"
                  required
                  checked={postDraft.zeroFeeConfirmed}
                  onChange={(event) =>
                    setPostDraft((current) => ({
                      ...current,
                      zeroFeeConfirmed: event.target.checked,
                    }))
                  }
                  className="mt-1 accent-blue-600"
                />
                <span>
                  <strong>Zero-Fee Confirmation (required)</strong>
                  <br />I have verified that applicants are not charged an
                  application, registration, processing, or placement fee.
                </span>
              </label>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={posting}
                  onClick={() => setPostOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={posting || !postDraft.zeroFeeConfirmed}
                  className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-black text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {posting ? "Publishing…" : "Publish verified opportunity"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {action && (
        <div
          className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/30 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !submitting)
              setAction(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-title"
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <p className="text-xs font-black uppercase tracking-wider text-blue-600">
              Governance decision
            </p>
            <h2 id="review-title" className="mt-1 text-lg font-black">
              {action.action === "request_info"
                ? "Request organization information"
                : action.action === "approve"
                  ? action.kind === "organization"
                    ? "Approve organization"
                    : "Verify & publish listing"
                  : action.action === "flag"
                    ? "Flag listing for review"
                    : action.kind === "organization"
                      ? "Reject organization"
                      : "Reject / unpublish listing"}
            </h2>
            <p className="mt-2 text-sm text-slate-600">{action.title}</p>
            <label
              htmlFor="review-reason"
              className="mt-5 block text-xs font-bold text-slate-700"
            >
              {action.action === "request_info"
                ? "Message to the organization"
                : "Written reason"}
              {action.kind === "opportunity" || action.action !== "approve"
                ? " (required)"
                : " (optional)"}
            </label>
            <textarea
              id="review-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="mt-2 min-h-32 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-600"
              placeholder={
                action.action === "request_info"
                  ? "Describe the documents or details needed…"
                  : "Explain the governance decision…"
              }
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setAction(null);
                  setReason("");
                }}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  submitting ||
                  ((action.kind === "opportunity" ||
                    action.action !== "approve") &&
                    !reason.trim())
                }
                onClick={() => void submitReview()}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-black text-white disabled:opacity-50"
              >
                {submitting ? "Saving…" : "Confirm decision"}
              </button>
            </div>
          </section>
        </div>
      )}
    </DashboardShell>
  );
}

function safeHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : "#";
  } catch {
    return "#";
  }
}
function formatDate(value: unknown) {
  if (!value) return "—";
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}
function StatusPill({ value }: { value: unknown }) {
  const status = String(value ?? "unknown").replaceAll("_", " ");
  const style =
    status === "verified" || status === "published" || status === "active"
      ? "bg-emerald-50 text-emerald-700"
      : status === "rejected" || status === "suspended"
        ? "bg-rose-50 text-rose-700"
        : status === "flagged" || status === "info requested"
          ? "bg-amber-50 text-amber-700"
          : "bg-slate-100 text-slate-600";
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ${style}`}
    >
      {status}
    </span>
  );
}
function RiskPill({ score }: { score: unknown }) {
  const value = Number(score ?? 0);
  const risk = value >= 70 ? "High" : value >= 35 ? "Medium" : "Low";
  const style =
    risk === "High"
      ? "bg-rose-50 text-rose-700"
      : risk === "Medium"
        ? "bg-amber-50 text-amber-700"
        : "bg-emerald-50 text-emerald-700";
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-[10px] font-black ${style}`}
    >
      {risk} risk · {Number.isFinite(value) ? value : 0}%
    </span>
  );
}
function Empty({ label }: { label: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
      {label}
    </div>
  );
}
