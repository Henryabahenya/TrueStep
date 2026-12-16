import { useState, type FormEvent } from "react";
import { useAuth } from "../../context/AuthContext";
import { api } from "../../services/api";

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState(
    localStorage.getItem("truestep_remember_email") ?? "",
  );
  const [password, setPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [notice, setNotice] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState(
    new URLSearchParams(window.location.search).get("error") ?? "",
  );
  const friendlyMessage =
    sessionStorage.getItem("truestep_login_message") ?? "";

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const user = await login(email, password);
      if (remember) localStorage.setItem("truestep_remember_email", email);
      else localStorage.removeItem("truestep_remember_email");
      sessionStorage.removeItem("truestep_login_message");
      window.location.replace(
        user.role === "admin"
          ? "/admin"
          : user.role === "organization"
            ? "/organization"
            : "/dashboard",
      );
    } catch (err: any) {
      setError(err?.response?.data?.error ?? "Login failed");
      setVerificationRequired(
        err?.response?.status === 403 &&
          err?.response?.data?.code === "EMAIL_NOT_VERIFIED",
      );
    } finally {
      setBusy(false);
    }
  }

  async function verifyEmailCode(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await api.post("/auth/verify-email", { email, code: verificationCode });
      const user = await login(email, password);
      if (remember) localStorage.setItem("truestep_remember_email", email);
      else localStorage.removeItem("truestep_remember_email");
      window.location.replace(
        user.role === "admin"
          ? "/admin"
          : user.role === "organization"
            ? "/organization"
            : "/dashboard",
      );
    } catch (err: any) {
      setError(err?.response?.data?.error ?? "Could not verify this code.");
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    setError("");
    setNotice("");
    setResending(true);
    try {
      const { data } = await api.post("/auth/resend-code", { email });
      setNotice(
        data.message ?? "A fresh verification code has been requested.",
      );
    } catch (err: any) {
      setError(err?.response?.data?.error ?? "Could not resend the code.");
    } finally {
      setResending(false);
    }
  }

  function continueWithGoogle() {
    const params = new URLSearchParams({ role: "seeker" });
    const redirect = new URLSearchParams(window.location.search).get(
      "redirect",
    );
    if (redirect) params.set("redirect", redirect);
    window.location.href = `/api/auth/google?${params.toString()}`;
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
        <div className="py-10">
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
        <div className="w-full max-w-md">
          <a
            href="/"
            className="mb-8 flex items-center gap-2 text-sm font-black text-[#0b192c] lg:hidden"
          >
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#2563eb] text-xs text-white">
              TS
            </span>{" "}
            TrueStep
          </a>
          <div>
            <h1 className="text-3xl font-black text-[#0b192c]">Welcome back</h1>
            <p className="mt-2 text-sm text-slate-500">
              Access your verified opportunities, applications, and AI
              assistant.
            </p>
          </div>
          {friendlyMessage && (
            <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-700">
              {friendlyMessage}
            </div>
          )}
          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <label className="block text-sm font-bold text-slate-700">
              Email address
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-[#2563eb] focus:ring-2 focus:ring-blue-100"
              />
            </label>
            <label className="block text-sm font-bold text-slate-700">
              Password
              <div className="mt-2 flex items-center rounded-xl border border-slate-300 px-4 focus-within:border-[#2563eb] focus-within:ring-2 focus-within:ring-blue-100">
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full py-3 outline-none"
                />
              </div>
            </label>
            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 font-bold text-slate-600">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                Remember me
              </label>
              <a
                href="mailto:abahenyahadre@gmail.com?subject=Password reset"
                className="font-black text-[#2563eb]"
              >
                Forgot password?
              </a>
            </div>
            {error && (
              <p className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm font-bold text-red-600">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#2563eb] px-4 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? "Signing in..." : "Sign In to TrueStep"}
            </button>
          </form>
          {notice && (
            <p
              role="status"
              className="mt-4 rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700"
            >
              {notice}
            </p>
          )}
          {verificationRequired && (
            <form
              onSubmit={verifyEmailCode}
              className="mt-4 space-y-3 rounded-xl border border-blue-100 bg-blue-50 p-4"
            >
              <p className="text-sm font-bold text-blue-900">
                Enter the 6-digit code sent to your email to verify and sign in.
              </p>
              <label className="block text-sm font-bold text-slate-700">
                Verification code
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
                  disabled={busy || verificationCode.length !== 6}
                  className="rounded-xl bg-[#2563eb] px-4 py-3 text-sm font-black text-white disabled:opacity-60"
                >
                  {busy
                    ? "Verifying and signing in..."
                    : "Verify Code & Sign In"}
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
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-bold text-slate-400">OR</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>
          <button
            type="button"
            onClick={continueWithGoogle}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 px-4 py-3 text-sm font-black text-slate-700"
          >
            <span className="grid h-5 w-5 place-items-center rounded-full border text-xs text-[#4285F4]">
              G
            </span>
            Continue with Google
          </button>
          <p className="mt-6 text-center text-sm text-slate-500">
            New to TrueStep?{" "}
            <a href="/register" className="font-black text-[#2563eb]">
              Create an account
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}
