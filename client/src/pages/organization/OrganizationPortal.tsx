import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  BriefcaseBusiness,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Users,
  X,
  Pencil,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import DashboardShell from "../../components/layout/DashboardShell";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";

type OpportunityItem = any;
const arrayValue = (value: unknown): any[] =>
  Array.isArray(value) ? value : [];

export default function OrganizationPortal() {
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<"listings" | "applicants">("listings");
  const [selectedOpportunityId, setSelectedOpportunityId] = useState<
    string | null
  >(null);
  const [items, setItems] = useState<OpportunityItem[]>([]);
  const [applicants, setApplicants] = useState<any[]>([]);
  const [profile, setProfile] = useState<any>(null);
  const [status, setStatus] = useState("pending");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [postOpen, setPostOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [editing, setEditing] = useState<OpportunityItem | null>(null);
  const [profileForm, setProfileForm] = useState({
    name: "",
    website: "",
    domain: "",
    registration_number: "",
    contact_name: "",
    contact_phone: "",
    location: "",
    description: "",
  });
  const [form, setForm] = useState({
    title: "",
    category: "Jobs",
    description: "",
    country: "Kenya",
    workMode: "On-site",
    deadline: "",
    isPaid: false,
    amountDisplay: "",
    requiredSkills: "",
    originalUrl: "",
    zeroFeeConfirmed: false,
  });

  const load = useCallback(
    async (refresh = false) => {
      if (!user || user.role !== "organization") return;
      refresh ? setRefreshing(true) : setLoading(true);
      try {
        const profileResult = await api.get("/org/profile").catch(() => null);
        const profileData = profileResult?.data?.profile ?? null;
        setProfile(profileData);
        const nextStatus = String(
          profileData?.verification_status ?? "pending",
        );
        setStatus(nextStatus);
        setProfileForm({
          name: String(profileData?.name ?? ""),
          website: String(profileData?.website ?? ""),
          domain: String(profileData?.domain ?? ""),
          registration_number: String(profileData?.registration_number ?? ""),
          contact_name: String(profileData?.contact_name ?? ""),
          contact_phone: String(profileData?.contact_phone ?? ""),
          location: String(profileData?.location ?? ""),
          description: String(profileData?.description ?? ""),
        });
        if (nextStatus === "verified") {
          const [listingsResult, applicantsResult] = await Promise.all([
            api
              .get("/org/opportunities")
              .catch(() => ({ data: { opportunities: [] } })),
            api
              .get("/org/applicants")
              .catch(() => ({ data: { applicants: [] } })),
          ]);
          setItems(arrayValue(listingsResult.data?.opportunities));
          setApplicants(arrayValue(applicantsResult.data?.applicants));
        } else {
          setItems([]);
          setApplicants([]);
        }
        setError("");
      } catch (err: any) {
        setError(
          err?.response?.data?.error ?? "Unable to load organization data.",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user],
  );

  useEffect(() => {
    if (!authLoading && user?.role === "organization") void load();
  }, [authLoading, user?.id, user?.role, load]);

  async function submitProfile(event: FormEvent) {
    event.preventDefault();
    try {
      const { data } = await api.patch("/org/profile", profileForm);
      setProfile(data.profile);
      setStatus("pending");
      setProfileOpen(false);
      setSuccess("Organization profile updated and resubmitted for review.");
      await load(true);
    } catch (err: any) {
      setError(err?.response?.data?.error ?? "Could not update profile.");
    }
  }

  async function submitOpportunity(event: FormEvent) {
    event.preventDefault();
    if (!form.zeroFeeConfirmed) {
      setError("Zero-fee confirmation is required.");
      return;
    }
    try {
      const payload = {
        title: form.title,
        category: form.category,
        description: form.description,
        country: form.country,
        workMode: form.workMode,
        isRemote: form.workMode === "Remote",
        deadline: form.deadline || undefined,
        isPaid: form.isPaid,
        amountDisplay: form.amountDisplay || undefined,
        requiredSkills: form.requiredSkills
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean),
        originalUrl: form.originalUrl,
        applicationUrl: form.originalUrl,
        zeroFeeConfirmed: true,
      };
      if (editing)
        await api.patch(
          `/org/opportunities/${encodeURIComponent(editing._id)}`,
          payload,
        );
      else await api.post("/org/opportunities", payload);
      setPostOpen(false);
      setEditing(null);
      setSuccess(
        editing
          ? "Opportunity updated successfully."
          : "Opportunity submitted successfully.",
      );
      setForm({
        title: "",
        category: "Jobs",
        description: "",
        country: "Kenya",
        workMode: "On-site",
        deadline: "",
        isPaid: false,
        amountDisplay: "",
        requiredSkills: "",
        originalUrl: "",
        zeroFeeConfirmed: false,
      });
      await load(true);
    } catch (err: any) {
      setError(err?.response?.data?.error ?? "Could not save opportunity.");
    }
  }

  function openEdit(item: any) {
    setEditing(item);
    setForm({
      title: String(item.title ?? ""),
      category: String(item.category ?? "Jobs"),
      description: String(item.description ?? ""),
      country: String(item.location?.country ?? "Kenya"),
      workMode: String(
        item.workMode ?? (item.location?.isRemote ? "Remote" : "On-site"),
      ),
      deadline: item.deadline
        ? new Date(item.deadline).toISOString().slice(0, 10)
        : "",
      isPaid: Boolean(item.financials?.isPaid),
      amountDisplay: String(item.financials?.amountDisplay ?? ""),
      requiredSkills: (item.eligibility?.requiredSkills ?? []).join(", "),
      originalUrl: String(item.originalUrl ?? ""),
      zeroFeeConfirmed: Boolean(item.financials?.hasApplicationFee === false),
    });
    setPostOpen(true);
  }

  async function toggleStatus(item: OpportunityItem) {
    try {
      await api.patch(
        `/org/opportunities/${encodeURIComponent(item._id)}/status`,
        { status: item.status === "published" ? "closed" : "active" },
      );
      setSuccess(
        `Listing is now ${item.status === "published" ? "closed" : "active"}.`,
      );
      await load(true);
    } catch (err: any) {
      setError(
        err?.response?.data?.error ?? "Could not update listing status.",
      );
    }
  }

  async function updateApplicant(applicationId: string, status: string) {
    try {
      await api.patch(
        `/org/applicants/${encodeURIComponent(applicationId)}/status`,
        { status },
      );
      setSuccess("Applicant status updated and seeker notified.");
      await load(true);
    } catch (err: any) {
      setError(err?.response?.data?.error ?? "Could not update applicant.");
    }
  }

  const verified = status === "verified";
  const activeCount = items.filter(
    (item) => item.status === "published",
  ).length;
  const filteredListings = useMemo(
    () =>
      items.filter(
        (item) =>
          !search ||
          `${item.title} ${item.category}`
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [items, search],
  );
  const visibleApplicants = useMemo(
    () =>
      selectedOpportunityId
        ? applicants.filter(
            (applicant) =>
              String(applicant.opportunityId) === selectedOpportunityId,
          )
        : applicants,
    [applicants, selectedOpportunityId],
  );

  if (authLoading || !user)
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50">
        <p className="text-sm font-bold text-slate-500">
          Checking organization session…
        </p>
      </main>
    );
  if (user.role !== "organization")
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50">
        <p className="text-sm font-bold text-slate-500">
          Redirecting to your dashboard…
        </p>
      </main>
    );

  return (
    <DashboardShell
      roleLabel="Talent"
      searchPlaceholder="Search listings or applicants"
      onSearch={setSearch}
      notificationsEndpoint="/org/notifications"
      assistantEndpoint="/org/assistant"
      assistantQuickActions={[
        "Summarize top matched candidates",
        "Draft an opportunity listing",
        "Generate interview questions",
      ]}
      identityName={
        profile?.name || user.email?.split("@")[0] || "Organization"
      }
      identityMeta={
        verified
          ? "Verified organization"
          : `${status.replaceAll("_", " ")} verification`
      }
      title={
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-600">
            Organization portal
          </p>
          <h1 className="mt-1 text-2xl font-black">
            {profile?.name || "Organization dashboard"}
          </h1>
        </div>
      }
      subtitle={
        verified
          ? "Manage listings and review qualified applicants"
          : "Review administrator feedback and complete verification"
      }
      progressLabel={verified ? "Active listings" : "Verification status"}
      progress={
        verified
          ? Math.min(100, activeCount * 25)
          : status === "rejected"
            ? 100
            : 45
      }
      nav={[
        {
          label: "Dashboard",
          icon: <LayoutDashboard className="h-4 w-4" />,
          active: tab === "listings",
          onClick: () => setTab("listings"),
        },
        {
          label: "Manage Opportunities",
          icon: <BriefcaseBusiness className="h-4 w-4" />,
          count: items.length,
          onClick: () => setTab("listings"),
        },
        {
          label: "Review Applications",
          icon: <Users className="h-4 w-4" />,
          count: applicants.length,
          onClick: () => {
            setSelectedOpportunityId(null);
            setTab("applicants");
          },
        },
      ]}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${verified ? "bg-emerald-50 text-emerald-700" : status === "rejected" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}
          >
            {verified ? "Verified" : status.replaceAll("_", " ")}
          </span>
          {profile?.review_note && (
            <span className="max-w-xl text-xs text-slate-600">
              Admin note: {profile.review_note}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
          {verified && (
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setPostOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />+ Post New Opportunity
            </button>
          )}
        </div>
      </div>
      {success && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700"
        >
          <CheckCircle2 className="mr-2 inline h-4 w-4" />
          {success}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700"
        >
          <AlertTriangle className="mr-2 inline h-4 w-4" />
          {error}
        </div>
      )}
      {!verified && (
        <section className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-black text-amber-900">
                Organization verification: {status.replaceAll("_", " ")}
              </h2>
              {profile?.review_note ? (
                <p className="mt-1 text-sm text-amber-800">
                  Admin note: {profile.review_note}
                </p>
              ) : (
                <p className="mt-1 text-sm text-amber-800">
                  Update your profile and resubmit for administrator review.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-amber-900"
            >
              Update Organization Profile
            </button>
          </div>
        </section>
      )}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Active listings", activeCount],
          ["Total applicants", applicants.length],
          [
            "Pending listings",
            items.filter((item) => item.status === "pending").length,
          ],
          ["Verification", status.replaceAll("_", " ")],
        ].map(([label, value]) => (
          <article
            key={String(label)}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <p className="text-xs font-bold text-slate-500">{label}</p>
            <strong className="mt-3 block text-2xl font-black">{value}</strong>
          </article>
        ))}
      </section>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <section className="xl:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-black text-blue-600">
                {tab === "listings"
                  ? "OPPORTUNITY PIPELINE"
                  : "APPLICANT PIPELINE"}
              </p>
              <h2 className="mt-1 text-xl font-black">
                {tab === "listings"
                  ? "Manage Opportunities"
                  : "Review Applications"}
              </h2>
            </div>
            {verified && tab === "listings" && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setPostOpen(true);
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
              >
                + Post New Opportunity
              </button>
            )}
          </div>
          {loading ? (
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Loading organization data…
            </div>
          ) : tab === "listings" ? (
            <div className="mt-4 space-y-3">
              {filteredListings.map((item) => (
                <article
                  key={item._id}
                  className="rounded-xl border border-slate-200 bg-white p-5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h3 className="text-sm font-black">{item.title}</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {item.category} ·{" "}
                        {item.location?.country || "Location flexible"}
                      </p>
                      <span
                        className={`mt-2 inline-block rounded-full px-2 py-1 text-[10px] font-bold ${item.status === "published" ? "bg-emerald-50 text-emerald-700" : item.status === "expired" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700"}`}
                      >
                        {item.status === "published"
                          ? "active"
                          : item.status === "expired"
                            ? "closed"
                            : item.status}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOpportunityId(String(item._id));
                          setTab("applicants");
                        }}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        View Applicants (
                        {
                          applicants.filter(
                            (applicant) =>
                              String(applicant.opportunityId) ===
                              String(item._id),
                          ).length
                        }
                        )
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleStatus(item)}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-blue-700"
                      >
                        {item.status === "published" ? "Close" : "Activate"}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
              {filteredListings.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                  No opportunities yet.
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {selectedOpportunityId && (
                <button
                  type="button"
                  onClick={() => setSelectedOpportunityId(null)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-blue-700"
                >
                  Show all applicants
                </button>
              )}
              {visibleApplicants.map((item) => (
                <article
                  key={String(item._id)}
                  className="rounded-xl border border-slate-200 bg-white p-5"
                >
                  <div className="flex flex-col gap-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="text-sm font-black">
                          {item.name || "TrueStep seeker"}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {item.headline || "Opportunity seeker"} ·{" "}
                          {item.location || "Location not provided"}
                        </p>
                      </div>
                      <strong className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-700">
                        {Number(item.aiMatchScore ?? 0)}% match
                      </strong>
                    </div>
                    <p className="text-xs text-slate-600">
                      {item.opportunityTitle ||
                        `Opportunity ${item.opportunityId}`}
                    </p>
                    <p className="text-xs">
                      <strong>Skills:</strong>{" "}
                      {(item.skills ?? []).join(", ") || "Not provided"}
                    </p>
                    <p className="text-xs">
                      <strong>Matched:</strong>{" "}
                      {(item.matchedSkills ?? []).join(", ") || "None"}
                    </p>
                    <p className="text-xs">
                      <strong>Missing:</strong>{" "}
                      {(item.missingSkills ?? []).join(", ") || "None"}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[
                        ["under_review", "Under Review"],
                        ["shortlisted", "Shortlisted"],
                        ["interview_scheduled", "Interview Scheduled"],
                        ["accepted", "Accepted"],
                        ["rejected", "Rejected"],
                      ].map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() =>
                            void updateApplicant(String(item._id), value)
                          }
                          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold hover:bg-slate-50"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </article>
              ))}
              {visibleApplicants.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                  {selectedOpportunityId
                    ? "No applicants for this opportunity yet."
                    : "No applicant activity yet."}
                </div>
              )}
            </div>
          )}
        </section>
        <aside className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-black">Quick Actions</h3>
            {verified ? (
              <div className="mt-3 grid gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setPostOpen(true);
                  }}
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
                >
                  + Post New Opportunity
                </button>
                <button
                  type="button"
                  onClick={() => setTab("applicants")}
                  className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700"
                >
                  Review Applications
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                className="mt-3 w-full rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-bold"
              >
                Update Organization Profile
              </button>
            )}
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-black">Verification</h3>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Current status: {status.replaceAll("_", " ")}
            </p>
            {profile?.review_note && (
              <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                Admin note: {profile.review_note}
              </p>
            )}
          </section>
        </aside>
      </div>
      {postOpen && (
        <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-slate-900/30 p-4">
          <form
            onSubmit={submitOpportunity}
            className="my-6 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6"
          >
            <div className="flex justify-between">
              <div>
                <p className="text-xs font-black text-blue-600">
                  {editing ? "EDIT OPPORTUNITY" : "NEW OPPORTUNITY"}
                </p>
                <h2 className="mt-1 text-xl font-black">
                  {editing ? "Edit listing" : "Post new opportunity"}
                </h2>
              </div>
              <button type="button" onClick={() => setPostOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-bold">
                Title
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 font-normal"
                />
              </label>
              <label className="text-xs font-bold">
                Category
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value })
                  }
                  className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 font-normal"
                >
                  {[
                    "Jobs",
                    "Scholarships",
                    "Internships",
                    "Fellowships",
                    "Grants and funding",
                    "Free courses",
                    "Paid courses and training",
                    "Apprenticeships",
                    "Volunteering",
                    "Competitions and challenges",
                    "Entrepreneurship programs",
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold">
                Location
                <input
                  value={form.country}
                  onChange={(e) =>
                    setForm({ ...form, country: e.target.value })
                  }
                  className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 font-normal"
                />
              </label>
              <label className="text-xs font-bold">
                Work mode
                <select
                  value={form.workMode}
                  onChange={(e) =>
                    setForm({ ...form, workMode: e.target.value })
                  }
                  className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 font-normal"
                >
                  <option>On-site</option>
                  <option>Remote</option>
                  <option>Hybrid</option>
                  <option>Flexible</option>
                </select>
              </label>
              <label className="text-xs font-bold">
                Deadline
                <input
                  type="date"
                  value={form.deadline}
                  onChange={(e) =>
                    setForm({ ...form, deadline: e.target.value })
                  }
                  className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 font-normal"
                />
              </label>
              <label className="text-xs font-bold">
                Official application URL
                <input
                  type="url"
                  required
                  value={form.originalUrl}
                  onChange={(e) =>
                    setForm({ ...form, originalUrl: e.target.value })
                  }
                  className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 font-normal"
                />
              </label>
            </div>
            <label className="mt-4 block text-xs font-bold">
              Description
              <textarea
                required
                minLength={10}
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                rows={5}
                className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 font-normal"
              />
            </label>
            <label className="mt-4 block text-xs font-bold">
              Required skills (comma separated)
              <input
                value={form.requiredSkills}
                onChange={(e) =>
                  setForm({ ...form, requiredSkills: e.target.value })
                }
                className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 font-normal"
              />
            </label>
            <label className="mt-4 flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <input
                type="checkbox"
                required
                checked={form.zeroFeeConfirmed}
                onChange={(e) =>
                  setForm({ ...form, zeroFeeConfirmed: e.target.checked })
                }
              />{" "}
              <span>
                <strong>Zero-Fee Confirmation</strong>
                <br />
                Applicants will not be charged any application or registration
                fee.
              </span>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPostOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!form.zeroFeeConfirmed}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                {editing ? "Save changes" : "Submit for review"}
              </button>
            </div>
          </form>
        </div>
      )}
      {profileOpen && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-900/30 p-4">
          <form
            onSubmit={submitProfile}
            className="w-full max-w-2xl rounded-2xl bg-white p-6"
          >
            <div className="flex justify-between">
              <h2 className="text-xl font-black">Organization Profile</h2>
              <button type="button" onClick={() => setProfileOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["name", "Name"],
                  ["website", "Website"],
                  ["domain", "Domain"],
                  ["registration_number", "Registration number"],
                  ["contact_name", "Contact name"],
                  ["contact_phone", "Contact phone"],
                  ["location", "Location"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="text-xs font-bold">
                  {label}
                  <input
                    value={String(profileForm[key] ?? "")}
                    onChange={(e) =>
                      setProfileForm({ ...profileForm, [key]: e.target.value })
                    }
                    required={key === "name"}
                    className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3 font-normal"
                  />
                </label>
              ))}
              <label className="text-xs font-bold sm:col-span-2">
                Description
                <textarea
                  value={profileForm.description}
                  onChange={(e) =>
                    setProfileForm({
                      ...profileForm,
                      description: e.target.value,
                    })
                  }
                  rows={4}
                  className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 font-normal"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white"
              >
                Update & resubmit
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
