import { useState } from "react";

function Logo() {
  return (
    <span className="flex items-center gap-2 text-[18px] font-bold text-[#0F172A]">
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M3 10.5h7.5v3H3v-3Zm4-6h7.5v3H7v-3Zm4.5 12H19v3h-7.5v-3Z"
          fill="#2563EB"
        />
        <path d="m15.5 6 2.2-2.2 2.2 2.2-2.2 2.2-2.2-2.2Z" fill="#2563EB" />
      </svg>
      TrueStep
    </span>
  );
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const links = [
    ["Explore Opportunities", "/#opportunities"],
    ["For Organizations", "/register"],
    ["AI Verification Process", "/about"],
    ["About Us", "/about"],
    ["Contact", "/contact"],
  ];

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white">
      <div className="mx-auto flex h-[74px] w-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-10 2xl:max-w-[1536px]">
        <a href="/" aria-label="TrueStep home">
          <Logo />
        </a>
        <nav
          className="hidden items-center gap-8 text-[13px] font-semibold text-[#0F172A] lg:flex"
          aria-label="Primary navigation"
        >
          {links.map(([label, href]) => (
            <a key={label} href={href} className="hover:text-[#2563EB]">
              {label}
            </a>
          ))}
        </nav>
        <div className="hidden items-center gap-3 sm:flex">
          <a
            href="/login"
            className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-[#0F172A] hover:border-[#2563EB]"
          >
            Sign In
          </a>
          <a
            href="/register"
            className="rounded-md bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-sm"
          >
            Create Account
          </a>
        </div>
        <button
          type="button"
          aria-label="Toggle navigation"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="grid h-10 w-10 place-items-center rounded-md border border-slate-300 text-[#0F172A] sm:hidden"
        >
          ☰
        </button>
      </div>
      {open && (
        <nav className="border-t border-slate-100 bg-white px-4 py-3 sm:hidden">
          {links.map(([label, href]) => (
            <a
              key={label}
              href={href}
              onClick={() => setOpen(false)}
              className="block py-2.5 text-sm font-semibold text-[#0F172A]"
            >
              {label}
            </a>
          ))}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <a
              href="/login"
              className="rounded-md border border-slate-300 px-3 py-2 text-center text-sm font-semibold"
            >
              Sign In
            </a>
            <a
              href="/register"
              className="rounded-md bg-[#2563EB] px-3 py-2 text-center text-sm font-semibold text-white"
            >
              Create Account
            </a>
          </div>
        </nav>
      )}
    </header>
  );
}
