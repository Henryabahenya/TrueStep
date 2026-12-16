import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { VerifyEmailPage } from "./pages/auth/AuthPages";
import AdminDashboard from "./pages/admin/AdminDashboard";
import SeekerDashboard from "./pages/seeker/SeekerDashboard";
import OrganizationPortal from "./pages/organization/OrganizationPortal";
import SeekerOnboarding from "./pages/onboarding/SeekerOnboarding";
import AssistantPage from "./pages/seeker/AssistantPage";
import Home from "./pages/public/Home";
import About from "./pages/public/About";
import Contact from "./pages/public/Contact";
import Login from "./pages/public/Login";
import Register from "./pages/public/Register";
import OAuthCallback from "./pages/auth/OAuthCallback";

function ProtectedRoute({
  role,
  children,
}: {
  role: "seeker" | "organization" | "admin";
  children: ReactNode;
}) {
  const { user, loading, authError, refreshUser } = useAuth();

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50">
        <p className="text-sm font-bold text-slate-500">
          Checking your session…
        </p>
      </main>
    );
  }

  if (authError) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 px-5">
        <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <p className="text-sm font-bold text-slate-700">{authError}</p>
          <button
            type="button"
            onClick={() => void refreshUser()}
            className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white"
          >
            Retry session check
          </button>
        </section>
      </main>
    );
  }

  if (!user) {
    const redirect = `${window.location.pathname}${window.location.search}`;
    window.location.replace(`/login?redirect=${encodeURIComponent(redirect)}`);
    return null;
  }

  if (user.role !== role) {
    window.location.replace(
      user.role === "admin"
        ? "/admin"
        : user.role === "organization"
          ? "/organization"
          : "/dashboard",
    );
    return null;
  }

  return <>{children}</>;
}

function RouteApp() {
  const path = window.location.pathname;
  if (path === "/login") return <Login />;
  if (path === "/register") return <Register />;
  if (path === "/verify-email") return <VerifyEmailPage />;
  if (path === "/oauth/callback") return <OAuthCallback />;
  if (path === "/about") return <About />;
  if (path === "/contact") return <Contact />;
  if (path === "/admin")
    return (
      <ProtectedRoute role="admin">
        <AdminDashboard />
      </ProtectedRoute>
    );
  if (path === "/seeker" || path === "/dashboard")
    return (
      <ProtectedRoute role="seeker">
        <SeekerDashboard />
      </ProtectedRoute>
    );
  if (path === "/organization")
    return (
      <ProtectedRoute role="organization">
        <OrganizationPortal />
      </ProtectedRoute>
    );
  if (path === "/onboarding")
    return (
      <ProtectedRoute role="seeker">
        <SeekerOnboarding
          onDone={() => (window.location.href = "/dashboard")}
        />
      </ProtectedRoute>
    );
  if (path === "/assistant")
    return (
      <ProtectedRoute role="seeker">
        <AssistantPage />
      </ProtectedRoute>
    );
  return <Home />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <RouteApp />
    </AuthProvider>
  </StrictMode>,
);
