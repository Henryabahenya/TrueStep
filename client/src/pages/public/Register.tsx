import { useState, type FormEvent } from "react";
import GoogleIcon from "../../components/auth/GoogleIcon";
import { api, getGoogleAuthUrl } from "../../services/api";

function registrationErrorMessage(error: unknown, fallback: string) {
  if (typeof error !== "object" || error === null || !("response" in error))
    return fallback;
  const response = (error as { response?: { data?: { error?: unknown } } })
    .response;
  return typeof response?.data?.error === "string"
    ? response.data.error
    : fallback;
}

export default function Register() {
  const [role, setRole] = useState<"seeker" | "organization">("seeker");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [website, setWebsite] = useState("");
  const [domain, setDomain] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [terms, setTerms] = useState(false);
  const [feeTransparency, setFeeTransparency] = useState(false);
  const [message, setMessage] = useState(
    new URLSearchParams(window.location.search).get("error") ?? "",
  );
  const [success, setSuccess] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [accountCreated, setAccountCreated] = useState(false);
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);

  function continueWithGoogle() {
    const redirect = new URLSearchParams(window.location.search).get(
      "redirect",
    );
    window.location.href = getGoogleAuthUrl(role, redirect);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    setSuccess("");
    if (!terms) {
      setMessage("Please agree to the Terms of Use and Privacy Policy.");
      return;
    }
    if (!feeTransparency) {
      setMessage("Cost and fee transparency acknowledgement is required.");
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await api.post("/auth/register", {
        role,
        email,
        password,
        name,
        ...(role === "organization"
          ? {
              organizationName: name,
              website,
              domain,
              registrationNumber,
              contactName,
              contactPhone,
            }
          : {}),
      });
      setAccountCreated(true);
      if (data.success === true || data.verification_required === false) {
        setSuccess(
          data.message ??
            "Account created successfully. Please log in to continue.",
        );
        return;
      }
      setVerificationRequired(true);
      setSuccess(
        data.message ??
          "Account created. A 6-digit verification code was sent to your email.",
      );
    } catch (error: unknown) {
      setMessage(registrationErrorMessage(error, "Registration failed"));
    } finally {
      setSubmitting(false);
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    setVerifying(true);
    try {
      await api.post("/auth/verify-email", { email, code: verificationCode });
      setEmailVerified(true);
      setSuccess(
        "Email verified successfully. Your account is ready to sign in.",
      );
    } catch (error: unknown) {
      setMessage(
        registrationErrorMessage(error, "Could not verify this code."),
      );
    } finally {
      setVerifying(false);
    }
  }

  async function resendCode() {
    setMessage("");
    setSuccess("");
    setResending(true);
    try {
      const { data } = await api.post("/auth/resend-code", { email });
      setSuccess(
        data.message ?? "A fresh verification code has been requested.",
      );
    } catch (error: unknown) {
      setMessage(registrationErrorMessage(error, "Could not resend the code."));
    } finally {
      setResending(false);
    }
  }

  return (
    <main className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-white">
      <aside className="hidden lg:flex lg:flex-col lg:justify-between border-r border-slate-200 bg-slate-50 p-10 xl:p-16">
        <a
          href="/"
          className="flex items-center gap-3 text-xl font-black text-[#0b192c]"
        >
          <svg
            width="28"
            height="28"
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
        </a>
        <div className="py-8">
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#2563eb]">
            East Africa opportunity network
          </p>
          <h1 className="mt-5 max-w-xl text-4xl font-black leading-tight text-[#0b192c] xl:text-5xl">
            Verified Jobs, Scholarships &amp; Training Across East Africa
          </h1>
          <div className="mt-10 space-y-4">
            {[
              "100% Fee-Free Guarantee",
              "AI Fraud Screening + Human Moderation",
              "Personalized Eligibility &amp; Skill-Gap Guidance",
            ].map((text) => (
              <div
                key={text}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700"
              >
                <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                  ✓
                </span>
                {text}
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs font-bold text-slate-400">
          Human-reviewed opportunities · Zero application fees
        </p>
      </aside>
      <section className="flex min-h-screen items-center justify-center bg-white p-6 sm:p-12">
        <div className="w-full max-w-lg">
          <a
            href="/"
            className="mb-6 flex items-center gap-2 text-sm font-black text-[#0b192c] lg:hidden"
          >
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#2563eb] text-xs text-white">
              TS
            </span>
            TrueStep
          </a>
          <div>
            <h1 className="text-3xl font-black text-[#0b192c]">
              Get started with TrueStep
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Create an account to find verified opportunities or post vetted
              listings.
            </p>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2" role="radiogroup">
            {[
              {
                key: "seeker" as const,
                title: "Opportunity Seeker",
                text: "Find verified jobs, scholarships, courses, assess eligibility, and chat with the AI assistant.",
              },
              {
                key: "organization" as const,
                title: "Organization / Employer",
                text: "Post vetted programs, apprenticeships, and jobs. Zero-fee policy required.",
              },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                role="radio"
                aria-checked={role === item.key}
                disabled={accountCreated || submitting}
                onClick={() => setRole(item.key)}
                className={`rounded-xl border p-4 text-left ${
                  role === item.key
                    ? "border-[#2563eb] bg-blue-50 ring-2 ring-blue-100"
                    : "border-slate-200"
                }`}
              >
                <div className="flex items-start justify-between">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-lg">
                    {item.key === "seeker" ? "◉" : "⌂"}
                  </span>
                  {role === item.key && (
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-[#2563eb] text-[10px] text-white">
                      ✓
                    </span>
                  )}
                </div>
                <strong className="mt-3 block text-sm text-[#0b192c]">
                  {item.title}
                </strong>
                <span className="mt-1 block text-xs leading-5 text-slate-500">
                  {item.text}
                </span>
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block text-sm font-bold text-slate-700">
              {role === "seeker" ? "Full Name" : "Organization name"}
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-100"
                placeholder={
                  role === "seeker"
                    ? "Enter your full name"
                    : "Organization name"
                }
              />
            </label>
            <label className="block text-sm font-bold text-slate-700">
              Email Address
              <input
                type="email"
                required
                value={email}
                disabled={accountCreated}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-100"
                placeholder="you@example.com"
              />
            </label>
            {role === "organization" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-bold text-slate-700">
                  Website (optional)
                  <input
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-100"
                    placeholder="https://example.org"
                  />
                </label>
                <label className="block text-sm font-bold text-slate-700">
                  Organization domain (optional)
                  <input
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-100"
                    placeholder="example.org"
                  />
                </label>
                <label className="block text-sm font-bold text-slate-700">
                  Registration number (optional)
                  <input
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-100"
                    placeholder="Government registration ID"
                  />
                </label>
                <label className="block text-sm font-bold text-slate-700">
                  Contact person (optional)
                  <input
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-100"
                    placeholder="Full name"
                  />
                </label>
                <label className="block text-sm font-bold text-slate-700 sm:col-span-2">
                  Contact phone (optional)
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-100"
                    placeholder="+254…"
                  />
                </label>
              </div>
            )}
            <label className="block text-sm font-bold text-slate-700">
              Password
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-100"
                placeholder="Create a password (min. 8 characters)"
              />
            </label>
            <label className="flex items-start gap-3 text-xs leading-5 text-slate-600">
              <input
                type="checkbox"
                checked={terms}
                onChange={(e) => setTerms(e.target.checked)}
                className="mt-1"
              />
              <span>
                I agree to the{" "}
                <a href="/about" className="font-black text-[#2563eb]">
                  Terms of Service
                </a>{" "}
                and Privacy Policy.
              </span>
            </label>
            <label className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold leading-5 text-amber-900">
              <input
                type="checkbox"
                checked={feeTransparency}
                onChange={(e) => setFeeTransparency(e.target.checked)}
                className="mt-1"
              />
              <span>
                I acknowledge that TrueStep never charges fees to apply for any
                opportunity.
              </span>
            </label>
            {message && (
              <p
                role="alert"
                className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm font-bold text-red-600"
              >
                {message}
              </p>
            )}
            <button
              type="submit"
              disabled={submitting || accountCreated}
              className="w-full rounded-xl bg-[#2563eb] px-4 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? "Creating account..."
                : accountCreated
                  ? "Account Created"
                  : "Create Free Account"}
            </button>
          </form>
          {success && (
            <div
              role="status"
              className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800"
            >
              {success}
            </div>
          )}
          {accountCreated && !verificationRequired && !emailVerified && (
            <a
              href="/login"
              className="mt-4 block rounded-xl bg-emerald-700 px-4 py-3 text-center text-sm font-black text-white"
            >
              Continue to Sign In
            </a>
          )}
          {accountCreated && verificationRequired && !emailVerified && (
            <form
              onSubmit={verifyCode}
              className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <label className="block text-sm font-bold text-slate-700">
                6-digit verification code
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={verificationCode}
                  onChange={(event) =>
                    setVerificationCode(
                      event.target.value.replace(/\D/g, "").slice(0, 6),
                    )
                  }
                  className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 tracking-[0.4em] outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-100"
                  placeholder="000000"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={verifying || verificationCode.length !== 6}
                  className="rounded-xl bg-[#2563eb] px-4 py-3 text-sm font-black text-white disabled:opacity-60"
                >
                  {verifying ? "Verifying..." : "Verify Code"}
                </button>
                <button
                  type="button"
                  disabled={resending}
                  onClick={() => void resendCode()}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-black text-slate-700 disabled:opacity-60"
                >
                  {resending ? "Resending..." : "Resend Code"}
                </button>
              </div>
            </form>
          )}
          {emailVerified && (
            <a
              href="/login"
              className="mt-4 block rounded-xl bg-emerald-700 px-4 py-3 text-center text-sm font-black text-white"
            >
              Continue to Sign In
            </a>
          )}
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-bold text-slate-400">OR</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>
          <button
            type="button"
            onClick={continueWithGoogle}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 px-4 py-3 text-sm font-black text-slate-700 transition-colors hover:bg-slate-50"
          >
            <GoogleIcon />
            Continue with Google
          </button>
          <p className="mt-6 text-center text-sm text-slate-500">
            Already have an account?{" "}
            <a href="/login" className="font-black text-[#2563eb]">
              Sign in
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}
