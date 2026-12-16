import { useState } from "react";

void useState;

function App() {
  const categories = [
    "Jobs",
    "Scholarships",
    "Internships",
    "Courses",
    "Volunteering",
    "Grants",
  ];

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <a
          href="/"
          className="text-xl font-bold tracking-tight"
          aria-label="TrueStep home"
        >
          True<span className="text-emerald-400">Step</span>
        </a>
        <nav
          className="flex items-center gap-3 text-sm"
          aria-label="Primary navigation"
        >
          <a href="#opportunities" className="hidden text-slate-300 sm:block">
            Explore
          </a>
          <a
            href="#signin"
            className="rounded-lg border border-white/15 px-4 py-2"
          >
            Sign in
          </a>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[1.15fr_.85fr] lg:items-center lg:py-24">
        <div>
          <p className="mb-5 inline-flex rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-sm font-medium text-emerald-300">
            Trusted opportunities, every step
          </p>
          <h1 className="max-w-3xl text-4xl font-bold leading-tight sm:text-6xl">
            Discover your next opportunity with confidence.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">
            Explore jobs, scholarships, courses, volunteering, and career
            programs through a platform built around trust and inclusive access.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <a
              href="#opportunities"
              className="rounded-xl bg-emerald-400 px-5 py-3 text-center font-semibold text-slate-950 hover:bg-emerald-300"
            >
              Explore opportunities
            </a>
            <a
              href="#organizations"
              className="rounded-xl border border-white/15 px-5 py-3 text-center font-semibold hover:bg-white/5"
            >
              Join as an organization
            </a>
          </div>
        </div>

        <div
          id="opportunities"
          className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:p-7"
        >
          <h2 className="text-lg font-semibold">Opportunity types</h2>
          <div className="mt-5 grid grid-cols-2 gap-3">
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                className="rounded-xl border border-white/10 bg-slate-900 px-3 py-4 text-left text-sm text-slate-200 hover:border-emerald-400/40"
              >
                {category}
              </button>
            ))}
          </div>
          <p className="mt-5 border-t border-white/10 pt-5 text-sm leading-6 text-slate-400">
            Listings are reviewed by administrators before publication.
          </p>
        </div>
      </section>

      <footer className="border-t border-white/10 px-5 py-6 text-center text-sm text-slate-500">
        TrueStep · Inclusive access · Human-reviewed listings
      </footer>
    </main>
  );
}

export default App;
