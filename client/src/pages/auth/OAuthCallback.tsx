import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";

function safeRedirect(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//"))
    return "/dashboard";
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return "/dashboard";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/dashboard";
  }
}

export default function OAuthCallback() {
  const { acceptToken } = useAuth();
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (!token) {
      setError("Google sign-in did not return an authentication token.");
      return;
    }

    let active = true;
    void acceptToken(token)
      .then((user) => {
        if (!active) return;
        const destination =
          user.role === "admin"
            ? "/admin"
            : user.role === "organization"
              ? "/organization"
              : safeRedirect(params.get("redirect"));
        window.location.replace(destination);
      })
      .catch(() => {
        if (active)
          setError("Google sign-in could not be completed. Please try again.");
      });

    return () => {
      active = false;
    };
  }, [acceptToken]);

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-5">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-black text-slate-900">
          {error ? "Sign-in failed" : "Signing you in…"}
        </h1>
        <p
          className={`mt-3 text-sm ${error ? "text-red-600" : "text-slate-500"}`}
        >
          {error ||
            "Please wait while we finish setting up your TrueStep account."}
        </p>
        {error && (
          <a
            href="/login"
            className="mt-5 inline-block font-bold text-blue-600"
          >
            Return to login
          </a>
        )}
      </section>
    </main>
  );
}
