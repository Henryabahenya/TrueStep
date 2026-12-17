import axios from "axios";

export const TOKEN_KEY = "truestep_auth_token";

export function getGoogleAuthUrl(role = "seeker", redirect?: string | null) {
  const configuredBase =
    (import.meta.env.VITE_API_URL ?? "").trim() || "/api";
  const apiBase = configuredBase
    .replace(/\/+$/, "")
    .replace(/(?:\/api)+$/i, "");
  const params = new URLSearchParams({ role: role || "seeker" });
  if (redirect) params.set("redirect", redirect);
  return `${apiBase}/api/auth/google?${params.toString()}`;
}

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "/api",
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const requestUrl = config.url ?? "";
  const isPublicContactRequest =
    requestUrl === "/contact" ||
    requestUrl.endsWith("/api/contact") ||
    requestUrl.includes("/contact");

  if (isPublicContactRequest) {
    delete config.headers.Authorization;
    return config;
  }

  const token = localStorage.getItem(TOKEN_KEY)?.trim();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  else delete config.headers.Authorization;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const requestUrl = error?.config?.url ?? "";
    const isSessionRequest =
      requestUrl.includes("/auth/me") ||
      requestUrl.includes("/seeker/") ||
      requestUrl.includes("/org/") ||
      requestUrl.includes("/admin/") ||
      requestUrl.includes("/assistant/");
    const authorization = error?.config?.headers?.Authorization;
    const attachedToken =
      typeof authorization === "string" &&
      authorization.startsWith("Bearer ") &&
      authorization.slice(7).trim().length > 0;

    if (status === 401 && attachedToken && isSessionRequest) {
      setStoredToken(null);
      window.dispatchEvent(new CustomEvent("truestep-auth-expired"));
      const path = window.location.pathname;
      const protectedPath =
        path === "/dashboard" ||
        path === "/seeker" ||
        path === "/organization" ||
        path === "/admin" ||
        path === "/onboarding" ||
        path === "/assistant";
      if (protectedPath) {
        const redirect = `${path}${window.location.search}`;
        window.location.replace(
          `/login?redirect=${encodeURIComponent(redirect)}`,
        );
      }
    }
    return Promise.reject(error);
  },
);

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}
