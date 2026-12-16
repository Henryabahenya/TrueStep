import { useEffect, useState } from "react";
import heroImage from "./assets/hero.png";
import { api } from "./services/api";

const categories = [
  ["Jobs", "💼", "8,240"],
  ["Scholarships", "🎓", "1,860"],
  ["Internships", "🧑‍💻", "3,420"],
  ["Fellowships", "🌍", "740"],
  ["Grants and funding", "💰", "960"],
  ["Free courses", "📚", "2,310"],
  ["Paid courses", "🎯", "680"],
  ["Apprenticeships", "🛠️", "520"],
  ["Volunteering", "🤝", "1,140"],
  ["Competitions", "🏆", "430"],
  ["Entrepreneurship", "🚀", "390"],
];

export default function TrueStepApp() {
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [category, setCategory] = useState("");
  const [opportunityCount, setOpportunityCount] = useState(1420);

  useEffect(() => {
    void api
      .get("/opportunities", { params: { limit: 1 } })
      .then((r) =>
        setOpportunityCount(
          r.data.pagination?.total ?? r.data.opportunities?.length ?? 1420,
        ),
      )
      .catch(() => undefined);
  }, []);

  function search() {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (location) params.set("country", location);
    if (category) params.set("category", category);
    window.location.href = `/dashboard${params.size ? `?${params}` : ""}`;
  }

  return (
    <main className="min-h-screen bg-[#f8fafc] text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[72px] w-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-10 2xl:max-w-[1600px]">
          <a
            href="/"
            className="flex items-center gap-2 text-xl font-black tracking-tight text-[#0b192c]"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#2563eb] text-sm text-white">
              TS
            </span>
            TrueStep
          </a>
          <nav
            className="hidden items-center gap-7 text-sm font-semibold text-slate-600 md:flex"
            aria-label="Primary navigation"
          >
            <a href="#opportunities" className="hover:text-[#2563eb]">
              Explore
            </a>
            <a href="#categories" className="hover:text-[#2563eb]">
              Categories
            </a>
            <a href="#trust" className="hover:text-[#2563eb]">
              How it works
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <a
              href="/login"
              className="hidden rounded-lg px-4 py-2.5 text-sm font-bold text-slate-700 sm:block"
            >
              Sign in
            </a>
            <a
              href="/register"
              className="rounded-lg bg-[#2563eb] px-3.5 py-2.5 text-sm font-bold text-white shadow-sm shadow-blue-200 sm:px-5"
            >
              Join free
            </a>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden bg-[#0b192c] text-white">
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage: `url(${heroImage})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_30%,rgba(37,99,235,.32),transparent_35%),linear-gradient(90deg,#0b192c_0%,rgba(11,25,44,.96)_55%,rgba(11,25,44,.78)_100%)]" />
        <div className="relative mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-10 lg:py-24 2xl:max-w-[1600px]">
          <div className="max-w-3xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-bold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> 100% free
              to explore
            </div>
            <h1 className="text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
              Find opportunities.
              <br />
              <span className="text-blue-400">Step confidently.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
              Verified jobs, scholarships, courses and career programs — curated
              for your goals and screened for safety.
            </p>
          </div>

          <div className="mt-9 max-w-5xl rounded-2xl border border-white/10 bg-white p-2 shadow-2xl shadow-slate-950/30 sm:p-3">
            <div className="grid gap-2 md:grid-cols-[1fr_.8fr_.9fr_auto]">
              <label className="flex items-center gap-3 rounded-xl px-3 py-2 text-slate-800">
                <span aria-hidden="true">⌕</span>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full outline-none placeholder:text-slate-400"
                  placeholder="Job title or keyword"
                />
              </label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="rounded-xl border-t border-slate-100 px-3 py-3 text-sm outline-none md:border-l md:border-t-0"
              >
                <option value="">All locations</option>
                <option>Kenya</option>
                <option>Uganda</option>
                <option>Tanzania</option>
                <option>Remote</option>
              </select>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-xl border-t border-slate-100 px-3 py-3 text-sm outline-none md:border-l md:border-t-0"
              >
                <option value="">All categories</option>
                {categories.map(([name]) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <button
                onClick={search}
                className="rounded-xl bg-[#2563eb] px-6 py-3 text-sm font-bold text-white hover:bg-blue-700"
              >
                Search
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {[
              "Remote",
              "Scholarships",
              "Paid",
              "Free courses",
              "No application fees",
            ].map((pill) => (
              <button
                key={pill}
                onClick={() => setQuery(pill)}
                className="rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-blue-400 hover:bg-blue-500/20"
              >
                {pill}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section id="trust" className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 divide-y divide-slate-100 px-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-6 lg:px-10 2xl:max-w-[1600px]">
          {[
            [
              "✓",
              `${opportunityCount.toLocaleString()}+`,
              "Vetted opportunities",
            ],
            ["◆", "0%", "Scam guarantee"],
            ["AI", "Active", "AI fraud scanner"],
          ].map(([icon, value, label]) => (
            <div
              key={label}
              className="flex items-center justify-center gap-3 px-4 py-6 text-center"
            >
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-sm font-black text-[#2563eb]">
                {icon}
              </span>
              <div className="text-left">
                <p className="text-lg font-black text-[#0b192c]">{value}</p>
                <p className="text-xs font-semibold text-slate-500">{label}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section
        id="categories"
        className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16 2xl:max-w-[1600px]"
      >
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm font-bold text-[#2563eb]">
              Explore by category
            </p>
            <h2 className="mt-1 text-2xl font-black text-[#0b192c] sm:text-3xl">
              Your next step starts here
            </h2>
          </div>
          <a
            href="#opportunities"
            className="hidden text-sm font-bold text-[#2563eb] sm:block"
          >
            View all →
          </a>
        </div>
        <div
          id="opportunities"
          className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {categories.map(([name, icon, count]) => (
            <button
              key={name}
              onClick={() => {
                setCategory(name);
                document.getElementById("categories")?.scrollIntoView();
              }}
              className="group rounded-xl border border-slate-100 bg-white p-5 text-left shadow-sm hover:-translate-y-1 hover:border-blue-200 hover:shadow-lg"
            >
              <div className="flex items-start justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-slate-50 text-xl group-hover:bg-blue-50">
                  {icon}
                </span>
                <span className="text-xs font-bold text-slate-400">
                  {count}
                </span>
              </div>
              <h3 className="mt-5 font-black text-[#0b192c]">{name}</h3>
              <p className="mt-1 text-xs font-semibold text-slate-500">
                Explore opportunities →
              </p>
            </button>
          ))}
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-7 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10 2xl:max-w-[1600px]">
          <p className="font-bold text-[#0b192c]">
            TrueStep · Access with confidence
          </p>
          <p>Human-reviewed listings · Transparent costs · Inclusive access</p>
        </div>
      </footer>
    </main>
  );
}
