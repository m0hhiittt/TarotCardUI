/**
 * ALL calls to the .NET API live in this one file.
 * - Base URL comes from VITE_API_URL (.env).
 * - The JWT is kept in localStorage and sent as "Authorization: Bearer <token>".
 * - Any 401 clears the session (expired token) so the UI falls back to the login prompt.
 */
import type {
  AuthResponse, NotificationList, OtpPurpose, OtpSent, Channel, ChatAccess, ChatMessage, ChatOverview, ChatSettings, ChatUnread, Conversation, Dashboard, Paged, ReadingPackage, RegisterInput, Review, Role, SavePackageInput, SimulatedPayment, User,
} from "./types";

const configuredApiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
export const API_URL = (configuredApiUrl || "https://localhost:7194").replace(/\/$/, "");

const TOKEN_KEY = "ss_token";
export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t: string) => { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* ignore */ } },
  clear: () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } userCache.clear(); },
};

/** The last known user is kept next to the token, so a slow or offline server at start-up does not log the person out. */
const USER_KEY = "ss_user";
const userCache = {
  get: (): User | null => { try { const v = localStorage.getItem(USER_KEY); return v ? (JSON.parse(v) as User) : null; } catch { return null; } },
  set: (u: User) => { try { localStorage.setItem(USER_KEY, JSON.stringify(u)); } catch { /* ignore */ } },
  clear: () => { try { localStorage.removeItem(USER_KEY); } catch { /* ignore */ } },
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

/** Turns the API's error JSON (ProblemDetails / validation errors) into one readable sentence. */
function readableError(status: number, body: any, path?: string): string {
  if (body?.errors && typeof body.errors === "object") {
    const first = Object.values(body.errors as Record<string, string[]>)[0];
    if (first?.[0]) return first[0];
  }
  if (status === 404 && path) return `API route not found: ${path}.`;
  if (body?.title && !/validation errors occurred/i.test(body.title)) return body.title;
  if (body?.detail) return body.detail;
  if (status === 0) return "Cannot reach the server. Is the API running?";
  if (status === 401) return "Please log in to continue.";
  if (status === 403) return "You do not have permission to do that.";
  return `Something went wrong (${status}).`;
}

async function request<T>(method: string, path: string, body?: unknown, query?: Record<string, unknown>): Promise<T> {
  const qs = query
    ? "?" + Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&")
    : "";
  const token = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}${qs}`, {
      method,
      headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, readableError(0, null));
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (!res.ok) {
    // A 401 on a request that carried a token = expired/invalid token -> sign out.
    if (res.status === 401 && token) { tokenStore.clear(); onUnauthorized?.(); }
    throw new ApiError(res.status, readableError(res.status, data, `${method} ${path}${qs}`));
  }
  return data as T;
}
const get = <T,>(p: string, q?: Record<string, unknown>) => request<T>("GET", p, undefined, q);
const post = <T,>(p: string, b?: unknown) => request<T>("POST", p, b ?? {});
const put = <T,>(p: string, b?: unknown) => request<T>("PUT", p, b ?? {});
const del = (p: string) => request<void>("DELETE", p);

// ---------- Auth ----------
export const authApi = {
  /** Cached profile used to paint the signed-in UI while the token is checked in the background. */
  cached: () => tokenStore.get() ? userCache.get() : null,
  /** Step 1 of login: the server emails a 6-digit code (only for existing accounts). */
  requestLoginOtp: (email: string) => post<OtpSent>("/api/auth/login/otp", { email }),
  /** Step 1 of sign-up: the server checks the details and emails a code. The account is created only after the code is verified. */
  requestRegisterOtp: (input: RegisterInput) => post<OtpSent>("/api/auth/register/otp", { ...input, dob: input.dob || null }),
  resendOtp: (email: string, purpose: OtpPurpose) => post<OtpSent>("/api/auth/otp/resend", { email, purpose }),
  /** Step 2 (both flows): verify the code. Logs in (or creates the account) and saves the token. */
  async verifyOtp(email: string, code: string, purpose: OtpPurpose): Promise<User> {
    const r = await post<AuthResponse>("/api/auth/otp/verify", { email, code, purpose });
    tokenStore.set(r.token); userCache.set(r.user); return r.user;
  },
  /** Exchanges a Google Identity Services ID token for this application's API JWT. */
  async googleSignIn(credential: string): Promise<User> {
    const r = await post<AuthResponse>("/api/auth/google", { credential });
    tokenStore.set(r.token); userCache.set(r.user); return r.user;
  },
  async logout() {
    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration("/");
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) {
          await notificationApi.pushUnsubscribe(subscription.endpoint);
          await subscription.unsubscribe();
        }
      }
    } catch { /* logout must still complete when the API or push service is unavailable */ }
    tokenStore.clear();
  },
  /**
   * Returns the logged-in user from the saved token, or null.
   * The login is only dropped when the server says the token is invalid or expired (401).
   * A network error or a sleeping server keeps the person logged in (the last known profile is used).
   */
  async current(): Promise<User | null> {
    if (!tokenStore.get()) return null;
    try {
      const u = await get<User>("/api/auth/me");
      // A session that was not created with an emailed code (e.g. an old password session) is not allowed in.
      if (u.emailVerified === false) { tokenStore.clear(); return null; }
      userCache.set(u);
      return u;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 404)) { tokenStore.clear(); return null; }
      return userCache.get();   // server unreachable / 5xx: stay logged in
    }
  },
  updateProfile: (p: { firstName: string; lastName: string; phoneNumber: string; dob?: string | null }) =>
    put<User>("/api/auth/me", { ...p, dob: p.dob || null }).then((u) => { userCache.set(u); return u; }),
};

// ---------- Reviews ----------
export const reviewApi = {
  publicList: () => get<Review[]>("/api/reviews"),
  mine: () => get<Review[]>("/api/reviews/my"),
  create: (message: string) => post<Review>("/api/reviews", { message }),
  /** edit my own review (the reader/admin cannot edit reviews, only delete them) */
  update: (id: number, message: string) => put<Review>(`/api/reviews/${id}`, { message }),
  remove: (id: number) => del(`/api/reviews/${id}`),
};

// ---------- Public reading packages ----------
export const packageApi = {
  list: () => get<ReadingPackage[]>("/api/packages"),
};

// ---------- Notifications (each person only ever gets their own) ----------
export const notificationApi = {
  /** newest first; with afterId only the newer ones (the site polls this every few seconds) */
  list: (afterId?: number) => get<NotificationList>("/api/notifications", { afterId }),
  read: (id: number) => post<void>(`/api/notifications/${id}/read`),
  readAll: () => post<void>("/api/notifications/read-all"),
  pushPublicKey: () => get<{ enabled: boolean; publicKey: string | null }>("/api/push/key"),
  pushSubscribe: (subscription: { endpoint: string; p256dh: string; auth: string }) =>
    post<void>("/api/push/subscribe", { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }),
  pushUnsubscribe: (endpoint: string) => post<void>("/api/push/unsubscribe", { endpoint }),
};

// ---------- Chat with the reader (client side) ----------
export const chatApi = {
  /** my messages in one channel; with afterId only the newer ones (polling) */
  mine: (channel: Channel, afterId?: number) => get<ChatMessage[]>("/api/chat", { channel, afterId }),
  /** send text, or a drawn card (cardKey = the card's name) */
  send: (p: { channel: Channel; body?: string; cardKey?: string }) => post<ChatMessage>("/api/chat", p),
  /** submit one drawn card and its question as a reading request */
  submitReading: (p: { paymentId: number; cardKey: string; question: string }) => post<ChatMessage>("/api/chat/reading", p),
  clear: (channel: Channel) => request<void>("DELETE", "/api/chat", undefined, { channel }),
  unread: () => get<ChatUnread>("/api/chat/unread"),
  /** price (always the admin's current price), my access and my lock state */
  access: () => get<ChatAccess>("/api/chat/access"),
  /** test-mode payment record; no Razorpay checkout is opened */
  pay: () => post<SimulatedPayment>("/api/chat/pay"),
  /** TEST ONLY: starts private-chat access, no money is taken */
  purchase: () => post<ChatAccess>("/api/chat/access/purchase"),
};

// ---------- Admin panel ----------
export const adminApi = {
  dashboard: () => get<Dashboard>("/api/admin/dashboard"),
  users: (q: { search?: string; page?: number; pageSize?: number }) => get<Paged<User>>("/api/admin/users", q),
  changeRole: (id: string, role: Role) => put<User>(`/api/admin/users/${id}/role`, { role }),
  deleteUser: (id: string) => del(`/api/admin/users/${id}`),
  reviews: (q: { isApproved?: boolean; page?: number; pageSize?: number }) => get<Paged<Review>>("/api/admin/reviews", q),
  deleteReview: (id: number) => del(`/api/admin/reviews/${id}`),
  createPackage: (input: SavePackageInput) => post<ReadingPackage>("/api/admin/packages", input),
  updatePackage: (id: number, input: SavePackageInput) => put<ReadingPackage>(`/api/admin/packages/${id}`, input),
  deletePackage: (id: number) => del(`/api/admin/packages/${id}`),
  // the reader's side of the chats
  chatRooms: () => get<Conversation[]>("/api/admin/chat"),
  chatUnread: () => get<{ count: number }>("/api/admin/chat/unread"),
  chatThread: (userId: string, channel: Channel, afterId?: number) => get<ChatMessage[]>(`/api/admin/chat/${userId}`, { channel, afterId }),
  chatReply: (userId: string, channel: Channel, body: string) => post<ChatMessage>(`/api/admin/chat/${userId}`, { channel, body }),
  chatDelete: (userId: string, channel: Channel) => request<void>("DELETE", `/api/admin/chat/${userId}`, undefined, { channel }),
  // access, price and sessions
  chatOverview: () => get<ChatOverview>("/api/admin/chat/overview"),
  chatSetPrice: (price: number, accessHours: number) => put<ChatSettings>("/api/admin/chat/settings", { price, accessHours }),
  chatLock: (userId: string, locked: boolean, reason?: string) => put<void>(`/api/admin/chat/${userId}/lock`, { locked, reason: reason || null }),
  chatGrant: (userId: string, hours: number) => post<void>(`/api/admin/chat/${userId}/access`, { hours }),
  chatEndAccess: (userId: string) => del(`/api/admin/chat/${userId}/access`),
};
