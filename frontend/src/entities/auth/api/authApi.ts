// Auth transport layer: общается с FastAPI, обрабатывает HTTP-ошибки, access JWT и refresh cookie.
// Здесь нет React-состояния; состояние текущего пользователя находится в auth-context.tsx.
import type { AuthCredentials, AuthResponse, AuthUser, RegistrationData } from "../model/types";

// Базовый URL задаётся через frontend/.env; пустое значение обрабатывается как конфигурационная ошибка.
export const API_URL = import.meta.env.VITE_API_URL?.trim().replace(/\/$/, "") ?? "";
// Access token держится только в памяти JavaScript-модуля и исчезает при перезагрузке вкладки.
let accessToken: string | null = null;
let refreshRequest: Promise<AuthResponse> | null = null;

function requestRefresh(): Promise<AuthResponse> {
  refreshRequest ??= rawRequest<AuthResponse>("/auth/refresh", { method: "POST" }).finally(() => {
    refreshRequest = null;
  });
  return refreshRequest;
}

/** Устанавливает/очищает access token, которым подписываются приватные запросы. */
export function setAccessToken(value: string | null) {
  accessToken = value;
}

/** Преобразует HTTP-ошибку API в понятное исключение, 204 — в пустой результат. */
async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = body?.detail;
    if (typeof detail === "string") throw new Error(detail);
    if (response.status === 422) {
      const field = Array.isArray(detail) ? detail[0]?.loc?.at(-1) : undefined;
      const labels: Record<string, string> = { name: "название или имя", title: "название", date: "дата", time: "время", email: "почта", amount: "сумма", duration: "длительность", members: "число участников", due: "срок", expiresAt: "дата окончания" };
      throw new Error(field && labels[field] ? `Проверьте поле «${labels[field]}».` : "Проверьте заполненные поля.");
    }
    throw new Error(`Ошибка сервера: ${response.status}`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

/** Отправляет публичный auth-запрос и включает cookie для refresh-сессии. */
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

/** Обменивает HttpOnly refresh cookie на новый access token после 401. */
async function refreshAccessToken(): Promise<boolean> {
  try {
    const response = await requestRefresh();
    setAccessToken(response.access_token);
    return true;
  } catch {
    setAccessToken(null);
    window.dispatchEvent(new Event("flowbiz:session-expired"));
    return false;
  }
}

/** Выполняет приватный запрос с Bearer JWT и один раз повторяет его после успешного refresh. */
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
  const originalToken = accessToken;
  let response: Response;
  try {
    response = await send();
  } catch {
    throw new Error("Не удалось подключиться к FastAPI. Проверьте, что backend запущен на порту 8001.");
  }
  if (response.status === 401 && ((accessToken && accessToken !== originalToken) || await refreshAccessToken())) {
    response = await send();
  }
  return parseResponse<T>(response);
}

// Единый frontend API auth: формы и контекст используют эти методы, а не вызывают fetch напрямую.
export const authApi = {
  register(data: RegistrationData) {
    return rawRequest<AuthResponse>("/auth/register", { method: "POST", body: JSON.stringify(data) });
  },
  login(data: AuthCredentials) {
    return rawRequest<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify(data) });
  },
  refresh() {
    return requestRefresh();
  },
  currentUser() {
    return authenticatedRequest<AuthUser>("/auth/me");
  },
  changePassword(current: string, next: string) {
    return authenticatedRequest<AuthResponse>("/auth/password", {
      method: "POST", body: JSON.stringify({ current_password: current, new_password: next }),
    });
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
