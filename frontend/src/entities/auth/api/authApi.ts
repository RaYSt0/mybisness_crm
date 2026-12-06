import type { AuthCredentials, AuthResponse, AuthUser, RegistrationData } from "../model/types";

export const API_URL = import.meta.env.VITE_API_URL?.trim().replace(/\/$/, "") ?? "";
let accessToken: string | null = null;

export function setAccessToken(value: string | null) {
  accessToken = value;
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = body?.detail;
    throw new Error(typeof detail === "string" ? detail : `Ошибка сервера: ${response.status}`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

async function rawRequest<T>(path: string, init?: RequestInit): Promise<T> {
  if (!API_URL) throw new Error("Адрес FastAPI не настроен. Проверьте frontend/.env.");
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new Error("Не удалось подключиться к FastAPI. Проверьте, что backend запущен на порту 8001.");
  }
  return parseResponse<T>(response);
}

async function refreshAccessToken(): Promise<boolean> {
  try {
    const response = await rawRequest<AuthResponse>("/auth/refresh", { method: "POST" });
    setAccessToken(response.access_token);
    return true;
  } catch {
    setAccessToken(null);
    window.dispatchEvent(new Event("flowbiz:session-expired"));
    return false;
  }
}

export async function authenticatedRequest<T>(path: string, init?: RequestInit): Promise<T> {
  if (!API_URL) throw new Error("Адрес FastAPI не настроен. Проверьте frontend/.env.");
  const send = () => fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...init?.headers,
    },
  });
  let response: Response;
  try {
    response = await send();
  } catch {
    throw new Error("Не удалось подключиться к FastAPI. Проверьте, что backend запущен на порту 8001.");
  }
  if (response.status === 401 && await refreshAccessToken()) {
    response = await send();
  }
  return parseResponse<T>(response);
}

export const authApi = {
  register(data: RegistrationData) {
    return rawRequest<AuthResponse>("/auth/register", { method: "POST", body: JSON.stringify(data) });
  },
  login(data: AuthCredentials) {
    return rawRequest<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify(data) });
  },
  refresh() {
    return rawRequest<AuthResponse>("/auth/refresh", { method: "POST" });
  },
  currentUser() {
    return authenticatedRequest<AuthUser>("/auth/me");
  },
  async logout() {
    try {
      await rawRequest<void>("/auth/logout", { method: "POST" });
    } finally {
      setAccessToken(null);
    }
  },
  accept(response: AuthResponse) {
    setAccessToken(response.access_token);
    return response.user;
  },
};
