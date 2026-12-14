// AuthProvider — React-слой над auth API. Компоненты подписываются на user/ready/error
// и вызывают register/login/logout, не управляя токенами напрямую.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authApi } from "../api/authApi";
import type { AuthCredentials, AuthUser, RegistrationData } from "./types";

// Контракт контекста: что доступно страницам после вызова useAuth().
interface AuthContextValue {
  user: AuthUser | null;
  ready: boolean;
  error: string;
  register: (data: RegistrationData) => Promise<void>;
  login: (data: AuthCredentials) => Promise<AuthUser>;
  changePassword: (current: string, next: string) => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

// Начальное null помогает обнаружить использование хука вне AuthProvider.
const AuthContext = createContext<AuthContextValue | null>(null);

/** Общий провайдер хранит пользователя, ошибки форм и состояние начальной проверки сессии. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  // При загрузке приложения пробуем восстановить сессию по refresh cookie.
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

  // API-клиент рассылает событие, если refresh отклонён; тогда интерфейс сбрасывает пользователя.
  useEffect(() => {
    const expireSession = () => setUser(null);
    window.addEventListener("flowbiz:session-expired", expireSession);
    return () => window.removeEventListener("flowbiz:session-expired", expireSession);
  }, []);

  // Операции формы принимают ответ API, кладут access token в модуль и обновляют React-состояние.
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
      const authenticated = authApi.accept(await authApi.login(data));
      setUser(authenticated);
      return authenticated;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Не удалось войти в аккаунт.";
      setError(message);
      throw cause;
    }
  };

  // Даже при сетевой ошибке локальное состояние входа очищается.
  const changePassword = async (current: string, next: string) => {
    setUser(authApi.accept(await authApi.changePassword(current, next)));
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  };

  const value = useMemo(() => ({ user, ready, error, register, login, changePassword, logout, clearError: () => setError("") }), [user, ready, error]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Удобный типизированный доступ к auth-контексту из страниц и компонентов. */
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
