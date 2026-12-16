import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, setStoredToken, TOKEN_KEY } from "../services/api";

export type AuthUser = {
  id: string;
  email: string;
  role: "seeker" | "organization" | "admin";
  status?: string;
  organization_id?: string | null;
};

function normalizeAuthUser(response: unknown): AuthUser {
  const body = response as { user?: unknown } | null;
  const candidate =
    body && typeof body === "object" && "user" in body ? body.user : response;
  if (!candidate || typeof candidate !== "object") {
    throw new Error("Authentication response did not contain a user");
  }
  const value = candidate as Record<string, unknown>;
  const role = value.role === "user" ? "seeker" : value.role;
  if (
    typeof value.id !== "string" ||
    typeof value.email !== "string" ||
    (role !== "seeker" && role !== "organization" && role !== "admin")
  ) {
    throw new Error("Authentication response contained an invalid user");
  }
  return {
    id: value.id,
    email: value.email,
    role,
    ...(typeof value.status === "string" ? { status: value.status } : {}),
    ...(typeof value.organization_id === "string" ||
    value.organization_id === null
      ? { organization_id: value.organization_id }
      : {}),
  };
}

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  authError: string | null;
  refreshUser: () => Promise<AuthUser | null>;
  login: (email: string, password: string) => Promise<AuthUser>;
  acceptToken: (token: string) => Promise<AuthUser>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const authOperationRef = useRef(0);

  const refreshUser = useCallback(async () => {
    const operation = ++authOperationRef.current;
    setLoading(true);
    setAuthError(null);
    const token = localStorage.getItem(TOKEN_KEY)?.trim();
    if (!token) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const { data } = await api.get<unknown>("/auth/me");
      const authenticatedUser = normalizeAuthUser(data);
      if (operation === authOperationRef.current) {
        setAuthError(null);
        setUser(authenticatedUser);
        setLoading(false);
      }
      return operation === authOperationRef.current ? authenticatedUser : null;
    } catch (error: any) {
      if (operation === authOperationRef.current) {
        setUser(null);
        if (error?.response?.status === 401) {
          setStoredToken(null);
          setAuthError(null);
        } else {
          setAuthError(
            "Could not verify your session. Check your connection and retry.",
          );
        }
        setLoading(false);
      }
      return null;
    }
  }, []);

  useEffect(() => {
    const handleExpiredSession = () => {
      setStoredToken(null);
      setUser(null);
      setAuthError(null);
      setLoading(false);
    };
    window.addEventListener("truestep-auth-expired", handleExpiredSession);
    void refreshUser();

    return () => {
      window.removeEventListener("truestep-auth-expired", handleExpiredSession);
    };
  }, [refreshUser]);

  async function login(email: string, password: string) {
    ++authOperationRef.current;
    setLoading(true);
    try {
      const { data } = await api.post<{ token: string; user: AuthUser }>(
        "/auth/login",
        { email, password },
      );
      setStoredToken(data.token);
      const authenticatedUser = normalizeAuthUser(data.user);
      setAuthError(null);
      setUser(authenticatedUser);
      setLoading(false);
      return authenticatedUser;
    } catch (error) {
      setLoading(false);
      throw error;
    }
  }

  const acceptToken = useCallback(async (token: string) => {
    ++authOperationRef.current;
    setLoading(true);
    setStoredToken(token);
    try {
      const { data } = await api.get<unknown>("/auth/me");
      const authenticatedUser = normalizeAuthUser(data);
      setAuthError(null);
      setUser(authenticatedUser);
      setLoading(false);
      return authenticatedUser;
    } catch (error) {
      setStoredToken(null);
      setUser(null);
      setLoading(false);
      throw error;
    }
  }, []);

  function logout() {
    setStoredToken(null);
    setUser(null);
    setAuthError(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authError,
        refreshUser,
        login,
        acceptToken,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
