import Navbar from "../../components/layout/Navbar";
import {
  BriefcaseBusiness,
  CircleDollarSign,
  Target,
  UsersRound,
  GraduationCap,
  Bot,
} from "lucide-react";

export default function About() {
  const pillars = [
    [
      BriefcaseBusiness,
      "Vetted Career Pathways",
      "We connect East African youth to human-vetted jobs, scholarships, internships, apprenticeships, grants and educational courses.",
    ],
    [
      CircleDollarSign,
      "Zero-Fee Enforcement",
      "Opportunity seekers never pay application fees, processing, or hidden fees. Every listing is thoroughly audited to enforce our strict zero-fee policy.",
    ],
    [
      Target,
      "Anti-Fraud AI Discovery",
      "Advanced AI screening analyzes postings for fraud indicators, suspicious claims, and non-official entities before any listing undergoes human verification.",
    ],
    [
      UsersRound,
      "Multi-Tier Human Governance",
      "Every AI-discovered listing is reviewed by human administrators, cross-referenced with official source registries, and logged with mandatory reasons.",
    ],
    [
      GraduationCap,
      "Eligibility & Skill-Gap Guidance",
      "Personalized matching assesses seeker profiles against requirements, highlights missing skills and recommends free or low-cost course paths like React & Node.js.",
    ],
    [
      Bot,
      "AI Opportunity Assistant",
      "An intelligent companion built to help seekers understand eligibility, tailor CVs, draft cover letters/essays and prepare for interviews for human-reviewed listings.",
    ],
  ] as const;

  return (
    <main className="min-h-screen bg-[#f8fafc] text-slate-900">
      <Navbar />
      <section className="bg-white border-b border-slate-200">
        <div className="mx-auto w-full max-w-7xl 2xl:max-w-[1536px] px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
          <p className="text-xs font-bold text-[#2563EB]">ABOUT TRUESTEP</p>
          <h1 className="mt-3 max-w-4xl text-4xl font-black leading-[1.12] tracking-tight text-[#0F172A] sm:text-5xl">
            Empowering East African Youth
            <br className="hidden sm:block" /> through Trusted Next Steps.
          </h1>
          <p className="mt-5 max-w-3xl text-[15px] leading-7 text-[#475569]">
            TrueStep exists to make opportunity discovery safer, clearer, and
            more accessible across East Africa and beyond. By combining advanced
            AI fraud screening with mandatory human governance, we ensure youth
            can connect directly with legitimate, life-changing career and
            educational pathways with 100% transparency and zero application
            fees.
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl 2xl:max-w-[1536px] px-4 py-10 sm:px-6 lg:px-8">
        <h2 className="text-xl font-black text-[#0F172A]">
          Our Core Foundations &amp; Vetting Standards
        </h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {pillars.map(([Icon, title, text]) => (
            <article
              key={title}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-blue-50 text-[#2563EB]">
                  <Icon className="h-4 w-4" />
                </span>
                <h3 className="pt-1 text-[13px] font-bold text-[#0F172A]">
                  {title}
                </h3>
              </div>
              <p className="mt-3 text-[12px] leading-5 text-[#475569]">
                {text}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-7xl 2xl:max-w-[1536px] flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <h2 className="text-sm font-bold text-[#0F172A]">
            Are you an employer, institution, or NGO?
          </h2>
          <a
            href="/register"
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-center text-xs font-bold text-[#2563EB]"
          >
            Register Your Organization
          </a>
        </div>
      </section>
      <footer className="border-t border-slate-100 bg-[#f8fafc]">
        <div className="mx-auto w-full max-w-7xl 2xl:max-w-[1536px] px-4 py-5 text-center text-[11px] text-slate-500 sm:px-6 lg:px-8">
          TrueStep · Vetted pathways · Zero fees · Youth empowerment
        </div>
      </footer>
    </main>
  );
}
