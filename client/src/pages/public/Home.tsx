import { useEffect, useState } from "react";
import Navbar from "../../components/layout/Navbar";
import { api } from "../../services/api";
import {
  BriefcaseBusiness,
  GraduationCap,
  LaptopMinimal,
  Hammer,
  Globe2,
  HandCoins,
  BookOpen,
  BadgeDollarSign,
  HeartHandshake,
  Trophy,
  Rocket,
  Search,
  ShieldCheck,
  UsersRound,
  Landmark,
  BadgeCheck,
  Building2,
  CheckCircle2,
} from "lucide-react";

const categories = [
  ["Jobs", BriefcaseBusiness],
  ["Scholarships", GraduationCap],
  ["Internships", LaptopMinimal],
  ["Apprenticeships", Hammer],
  ["Fellowships", Globe2],
  ["Grants & Funding", HandCoins],
  ["Free Courses", BookOpen],
  ["Paid Courses & Training", BadgeDollarSign],
  ["Volunteering", HeartHandshake],
  ["Competitions & Challenges", Trophy],
  ["Entrepreneurship Programs", Rocket],
] as const;

export default function Home() {
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [category, setCategory] = useState("");
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(
    () =>
      setAuthenticated(Boolean(localStorage.getItem("truestep_auth_token"))),
    [],
  );

  function explore(value = query) {
    if (!authenticated) {
      sessionStorage.setItem(
        "truestep_login_message",
        "Sign in to explore and apply for verified opportunities.",
      );
      window.location.href = `/login?next=${encodeURIComponent(value || category || "opportunities")}`;
      return;
    }
    const params = new URLSearchParams();
    if (value) params.set("q", value);
    if (location) params.set("country", location);
    if (category) params.set("category", category);
    window.location.href = `/dashboard${params.size ? `?${params}` : ""}`;
  }

  const previews = [
    [
      "Graduate Management Trainee",
      "Equity Bank",
      "Nairobi",
      "Hybrid",
      "Verified Organization • Fee-Free",
      "bg-blue-50 text-blue-700",
    ],
    [
      "Scholars Program 2026",
      "Mastercard Foundation",
      "East Africa",
      "Fully Funded",
      "Verified Educational Grant",
      "bg-emerald-50 text-emerald-700",
    ],
    [
      "Software Engineering Apprentice",
      "Safaricom PLC",
      "Nairobi",
      "Paid",
      "Apprenticeship • Verified Listing",
      "bg-violet-50 text-violet-700",
    ],
  ] as const;

  return (
    <main className="min-h-screen bg-[#f8fafc] text-slate-900">
      <Navbar />
      <section className="overflow-hidden border-b border-slate-100 bg-white">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.08fr_.92fr] lg:px-10 lg:py-16 2xl:max-w-[1536px]">
          <div>
            <h1 className="max-w-[700px] text-[38px] font-black leading-[1.12] tracking-[-0.035em] text-[#0F172A] sm:text-[46px] lg:text-[52px]">
              Connecting East African Youth to Authentic, Verified
              Opportunities.
            </h1>
            <p className="mt-5 max-w-[650px] text-[15px] leading-6 text-[#475569] sm:text-[16px]">
              Discover human-vetted jobs, scholarships, apprenticeships,
              internships, and educational courses. Zero application fees.
              Advanced AI fraud screening and mandatory human governance ensure
              every opportunity is 100% legitimate.
            </p>

            <div className="mt-8 max-w-[680px] rounded-lg border border-slate-200 bg-white p-2 shadow-sm">
              <div className="grid gap-2 md:grid-cols-[1.35fr_.7fr_.78fr_auto]">
                <label className="flex min-w-0 items-center gap-2 px-2">
                  <span className="text-slate-400" aria-hidden="true">
                    <Search className="h-4 w-4" />
                  </span>
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="min-w-0 w-full py-2 text-[13px] text-[#0F172A] outline-none placeholder:text-slate-400"
                    placeholder="Keywords, skills, or job titles..."
                  />
                </label>
                <select
                  aria-label="Category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="rounded-md border-t border-slate-100 px-2 py-2 text-[12px] text-[#0F172A] outline-none md:border-l md:border-t-0"
                >
                  <option value="">All 11 Streams</option>
                  {categories.map(([name]) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
                <select
                  aria-label="Location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="rounded-md border-t border-slate-100 px-2 py-2 text-[12px] text-[#0F172A] outline-none md:border-l md:border-t-0"
                >
                  <option value="">Kenya, East Africa, Remote</option>
                  <option>Kenya</option>
                  <option>East Africa</option>
                  <option>Remote</option>
                </select>
                <button
                  type="button"
                  onClick={() => explore()}
                  className="rounded-md bg-[#2563EB] px-4 py-2.5 text-[12px] font-bold text-white shadow-sm"
                >
                  Search Opportunities
                </button>
              </div>
            </div>

            <div className="mt-3 flex max-w-[680px] flex-wrap items-center gap-2">
              <span className="mr-1 text-[11px] font-bold text-[#475569]">
                Popular searches:
              </span>
              {[
                "Software Internships",
                "Mastercard Scholarship",
                "NGO Apprenticeships",
                "Free Technical Courses",
              ].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => explore(tag)}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-[#475569] shadow-sm hover:border-[#2563EB] hover:text-[#2563EB]"
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 lg:justify-self-end lg:w-[310px]">
            {previews.map(
              ([title, organization, place, mode, badge], index) => {
                const Icon =
                  index === 0 ? Landmark : index === 1 ? BadgeCheck : Building2;
                const emblem =
                  index === 0
                    ? "bg-red-50 text-red-600"
                    : index === 1
                      ? "bg-orange-50 text-orange-600"
                      : "bg-sky-50 text-sky-600";
                return (
                  <article
                    key={title}
                    className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-[0_2px_8px_rgba(15,23,42,.04)]"
                  >
                    <span
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-md ${emblem}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-[14px] font-bold leading-5 text-[#0F172A]">
                        {title}
                      </h2>
                      <p className="mt-1 text-[12px] text-[#475569]">
                        {organization} <span className="text-slate-300">—</span>{" "}
                        {place} {mode ? `(${mode})` : ""}
                      </p>
                      <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-[#059669]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {badge}
                      </p>
                    </div>
                  </article>
                );
              },
            )}
          </div>
        </div>
      </section>

      <section className="border-b border-slate-100 bg-white">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 divide-y divide-slate-100 px-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-6 lg:px-10 2xl:max-w-[1536px]">
          {[
            [
              "100% Free Guarantee",
              "We prohibit and actively reject any listing requests fees, charges, or payments.",
            ],
            [
              "AI & Human Verified",
              "Every submission undergoes advanced AI fraud screening and mandatory human review before listing publication.",
            ],
            [
              "Official Source Registry",
              "Direct links to official partner portals, verified NGO websites, and institutional pages.",
            ],
          ].map(([title, text], index) => {
            const Icon =
              index === 0 ? ShieldCheck : index === 1 ? UsersRound : Landmark;
            return (
              <article
                key={title}
                className="flex items-center gap-3 px-5 py-6"
              >
                <Icon className="h-5 w-5 shrink-0 text-[#2563EB]" />
                <div>
                  <h3 className="text-[13px] font-bold text-[#0F172A]">
                    {title}
                  </h3>
                  <p className="mt-1 text-[11px] leading-4 text-[#475569]">
                    {text}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section
        id="categories"
        className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8 2xl:max-w-[1536px]"
      >
        <div>
          <p className="text-sm font-black text-[#2563eb]">EXPLORE</p>
          <h2 className="mt-1 text-2xl font-black text-[#0b192c] sm:text-3xl">
            Explore 11 Vetted Opportunity Categories
          </h2>
          <p className="mt-1 text-[13px] text-[#475569]">
            Targeted educational and career paths vetted for youth
          </p>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {categories.map(([name, Icon]) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                setCategory(name);
                explore(name);
              }}
              className="flex min-h-12 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-3 text-left text-[12px] font-bold text-[#0F172A] shadow-sm hover:border-blue-300 hover:bg-blue-50"
            >
              <Icon className="h-4 w-4 shrink-0 text-[#2563EB]" />
              <span>{name}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="bg-white border-t border-slate-200 py-8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10 2xl:max-w-[1536px]">
          <h2 className="text-base font-black text-[#0b192c]">
            Are you an employer, institution, or NGO?
          </h2>
          <a
            href="/register"
            className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-center text-sm font-bold text-[#2563eb] hover:border-[#2563eb]"
          >
            Register Your Organization
          </a>
        </div>
      </section>
    </main>
  );
}
