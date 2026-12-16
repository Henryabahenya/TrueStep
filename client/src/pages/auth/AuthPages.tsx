import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useAuth } from "../../context/AuthContext";
import { api } from "../../services/api";

const card =
  "mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8";
const input =
  "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-emerald-500";

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:py-16">
      <button
        className="mb-6 text-sm font-semibold text-emerald-700"
        onClick={() => (window.location.href = "/")}
      >
        ← TrueStep
      </button>
      <section className={card}>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        {children}
      </section>
    </main>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const user = await login(email, password);
      window.location.href =
        user.role === "admin"
          ? "/admin"
          : user.role === "organization"
            ? "/organization"
            : "/dashboard";
    } catch (err: any) {
      setError(err?.response?.data?.error ?? "Login failed");
    }
  }

  return (
    <Shell title="Welcome back">
      <form className="mt-6 space-y-4" onSubmit={submit}>
        <label className="block text-sm font-medium">
          Email
          <input
            className={input}
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block text-sm font-medium">
          Password
          <input
            className={input}
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          className="w-full rounded-lg bg-emerald-600 px-4 py-3 font-semibold text-white"
          type="submit"
        >
          Sign in
        </button>
      </form>
      <p className="mt-5 text-center text-sm">
        <a className="font-semibold text-emerald-700" href="/register">
          Create an account
        </a>
      </p>
    </Shell>
  );
}

export function RegisterPage() {
  const [tab, setTab] = useState<"seeker" | "organization">("seeker");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [orgName, setOrgName] = useState("");
  const [message, setMessage] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    try {
      const route =
        tab === "seeker"
          ? "/auth/register-seeker"
          : "/auth/register-organization";
      const { data } = await api.post(route, {
        email,
        password,
        name,
        ...(tab === "organization" ? { organizationName: orgName } : {}),
      });
      window.location.href = `/verify-email?token=${encodeURIComponent(data.verification_token as string)}`;
    } catch (err: any) {
      setMessage(err?.response?.data?.error ?? "Registration failed");
    }
  }

  return (
    <Shell title="Create your account">
      <div className="mt-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1">
        <button
          type="button"
          className={`rounded-md py-2 text-sm font-semibold ${tab === "seeker" ? "bg-white shadow" : ""}`}
          onClick={() => setTab("seeker")}
        >
          Seeker
        </button>
        <button
          type="button"
          className={`rounded-md py-2 text-sm font-semibold ${tab === "organization" ? "bg-white shadow" : ""}`}
          onClick={() => setTab("organization")}
        >
          Organization
        </button>
      </div>
      <form className="mt-5 space-y-4" onSubmit={submit}>
        {tab === "seeker" ? (
          <label className="block text-sm font-medium">
            Name
            <input
              className={input}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        ) : (
          <label className="block text-sm font-medium">
            Organization name
            <input
              className={input}
              required
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
            />
          </label>
        )}
        <label className="block text-sm font-medium">
          Email
          <input
            className={input}
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block text-sm font-medium">
          Password
          <input
            className={input}
            type="password"
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {message && <p className="text-sm text-red-600">{message}</p>}
        <button
          className="w-full rounded-lg bg-emerald-600 px-4 py-3 font-semibold text-white"
          type="submit"
        >
          Register
        </button>
      </form>
    </Shell>
  );
}

export function VerifyEmailPage() {
  const [status, setStatus] = useState("Verifying…");
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) {
      setStatus("Missing verification token.");
      return;
    }
    api
      .get(`/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then(() => setStatus("Email verified. You can now sign in."))
      .catch((err) =>
        setStatus(err?.response?.data?.error ?? "Verification failed."),
      );
  }, []);

  return (
    <Shell title="Verify email">
      <p className="mt-5 text-slate-600">{status}</p>
      <a
        className="mt-6 inline-block rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white"
        href="/login"
      >
        Continue to login
      </a>
    </Shell>
  );
}
