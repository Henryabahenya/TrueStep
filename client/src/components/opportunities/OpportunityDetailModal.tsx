import { useEffect, useState } from "react";
import { api } from "../../services/api";

export default function OpportunityDetailModal({
  opportunity,
  onClose,
}: {
  opportunity: any;
  onClose: () => void;
}) {
  const [assessment, setAssessment] = useState<any>(null);
  useEffect(() => {
    if (!opportunity?._id) return;
    void api
      .get(`/opportunities/${opportunity._id}/eligibility`)
      .then((response) => setAssessment(response.data))
      .catch(() => setAssessment(null));
  }, [opportunity]);

  if (!opportunity) return null;
  const criteria = assessment?.eligibility?.criteria ?? {};
  const statusClass: Record<string, string> = {
    met: "bg-emerald-50 text-emerald-700",
    partial: "bg-amber-50 text-amber-700",
    unmet: "bg-red-50 text-red-700",
    not_specified: "bg-slate-100 text-slate-600",
  };
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-end bg-slate-950/50 p-0 sm:place-items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <section className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-emerald-700">
              {opportunity.category}
            </p>
            <h2 className="mt-1 text-2xl font-bold">{opportunity.title}</h2>
            <p className="text-sm text-slate-500">
              {opportunity.organizationName}
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg border px-3 py-2">
            Close
          </button>
        </div>
        <div className="mt-5 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-slate-100 px-3 py-1">
            {opportunity.verificationBadge ? "✓ Verified" : "Not yet verified"}
          </span>
          {opportunity.lastCheckedAt && (
            <span className="rounded-full bg-slate-100 px-3 py-1">
              Last checked{" "}
              {new Date(opportunity.lastCheckedAt).toLocaleDateString()}
            </span>
          )}
        </div>
        <p className="mt-5 whitespace-pre-wrap text-sm leading-7 text-slate-700">
          {opportunity.description}
        </p>
        <h3 className="mt-7 text-lg font-bold">Eligibility Breakdown</h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {Object.entries(criteria).map(([name, status]) => (
            <div
              key={name}
              className={`rounded-lg px-4 py-3 ${statusClass[String(status)] ?? statusClass.not_specified}`}
            >
              <span className="capitalize">
                {name.replace(/([A-Z])/g, " $1")}
              </span>
              <strong className="float-right">
                {String(status).replace("_", " ")}
              </strong>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          {assessment?.eligibility?.disclaimer ??
            "This assessment is based on listed criteria and does not guarantee selection."}
        </p>
        {!!assessment?.skillGapCourses?.length && (
          <>
            <h3 className="mt-6 font-bold">Opportunity Readiness</h3>
            <div className="mt-3 space-y-2">
              {assessment.skillGapCourses.map((course: any) => (
                <a
                  key={course._id}
                  href={course.originalUrl ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-lg border p-3"
                >
                  <strong className="text-sm">{course.title}</strong>
                  <p className="text-xs text-slate-500">
                    {course.category} · {course.organizationName}
                  </p>
                </a>
              ))}
            </div>
          </>
        )}
        <div className="mt-7 flex flex-wrap gap-2">
          <button
            onClick={() =>
              (window.location.href = `/assistant?mode=cv_tailor&opportunityId=${opportunity._id}`)
            }
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Tailor CV for This
          </button>
          <button
            onClick={() =>
              (window.location.href = `/assistant?mode=cover_letter&opportunityId=${opportunity._id}`)
            }
            className="rounded-lg border px-4 py-2 text-sm"
          >
            Draft Cover Letter / Essay
          </button>
          <button
            onClick={() =>
              (window.location.href = `/assistant?mode=interview_prep&opportunityId=${opportunity._id}`)
            }
            className="rounded-lg border px-4 py-2 text-sm"
          >
            Practice Interview
          </button>
          {opportunity.originalUrl && (
            <a
              href={opportunity.originalUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border px-4 py-2 text-sm"
            >
              Apply externally
            </a>
          )}
        </div>
      </section>
    </div>
  );
}
