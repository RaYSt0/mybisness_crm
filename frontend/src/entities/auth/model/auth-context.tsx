import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authApi } from "../api/authApi";
import type { AuthCredentials, AuthUser, RegistrationData } from "./types";

interface AuthContextValue {
  user: AuthUser | null;
  ready: boolean;
  error: string;
  register: (data: RegistrationData) => Promise<void>;
  login: (data: AuthCredentials) => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void authApi.refresh()
      .then(response => {
        if (active) setUser(authApi.accept(response));
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const expireSession = () => setUser(null);
    window.addEventListener("flowbiz:session-expired", expireSession);
    return () => window.removeEventListener("flowbiz:session-expired", expireSession);
  }, []);

  const register = async (data: RegistrationData) => {
    setError("");
    try {
      setUser(authApi.accept(await authApi.register(data)));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Не удалось создать аккаунт.";
      setError(message);
      throw cause;
    }
  };

  const login = async (data: AuthCredentials) => {
    setError("");
    try {
      setUser(authApi.accept(await authApi.login(data)));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Не удалось войти в аккаунт.";
      setError(message);
      throw cause;
    }
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  };

  const value = useMemo(() => ({ user, ready, error, register, login, logout, clearError: () => setError("") }), [user, ready, error]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
