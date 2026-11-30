// These mirror the DTOs of the .NET API (JSON is camelCase).
export type Role = "Admin" | "User";
export type BookingStatus = "Pending" | "Confirmed" | "Completed" | "Cancelled";
/** What the admin can set. New bookings are Confirmed straight away ("Pending" only exists on very old rows). */
export const BOOKING_STATUSES: BookingStatus[] = ["Confirmed", "Completed", "Cancelled"];

export interface User {
  id: string; firstName: string; lastName: string; fullName: string;
  email: string; phoneNumber: string; dob?: string | null; role: Role; emailVerified?: boolean; createdAt: string;
}
export type OtpPurpose = "login" | "register";
export interface OtpSent { email: string; expiresInSeconds: number; resendInSeconds: number }
export interface AuthResponse { token: string; expiresAtUtc: string; user: User }
export interface Pkg { id: number; name: string; description?: string | null; cardCount: number; price: number }
export interface Booking {
  id: number; userId: string; userName: string; userEmail: string; userPhone: string;
  packageId: number; packageName: string; cardCount: number; price: number;
  appointmentDateTime: string; status: BookingStatus; question?: string | null; createdAt: string;
}
export interface Review {
  id: number; userId: string; userName: string; bookingId?: number | null; rating?: number | null;
  message: string; isApproved: boolean; createdAt: string;
}
export interface Paged<T> { items: T[]; page: number; pageSize: number; totalCount: number; totalPages: number }
export interface Dashboard {
  totalUsers: number; totalBookings: number; upcomingBookings: number;
  totalReviews: number; revenue: number;
}
export interface RegisterInput {
  firstName: string; lastName: string; email: string; phoneNumber: string; dob?: string | null;
}

// ---- chat with the reader: "normal" (free) and "private" (needs chat access) ----
export type Channel = "normal" | "private";
export interface ChatMessage {
  id: number; fromReader: boolean; body: string; createdAt: string; isRead: boolean;
  channel: Channel; kind: "text" | "card"; cardKey?: string | null;
}
/** one row of the reader's inbox: one client in one channel */
export interface Conversation {
  userId: string; userName: string; channel: Channel; lastMessage: string; lastFromReader: boolean; lastAt: string; unread: number;
  locked: boolean; lockReason?: string | null; hasAccess: boolean; accessExpiresAt?: string | null;
}
export interface ChatUnread { count: number; normal: number; private: number }
/** what the client sees in the "Buy Chat Access" section */
export interface ChatAccess {
  price: number; accessHours: number; hasAccess: boolean; expiresAt?: string | null; locked: boolean; lockReason?: string | null; testMode: boolean;
}
export interface ChatSettings { price: number; accessHours: number; updatedAt: string }
export interface ChatAccessUser {
  userId: string; userName: string; email: string; locked: boolean; lockReason?: string | null;
  hasAccess: boolean; accessExpiresAt?: string | null; purchases: number; totalPaid: number;
}
export interface ChatSession {
  id: number; userId: string; userName: string; source: "purchase" | "admin"; pricePaid: number;
  startsAt: string; expiresAt: string; endedAt?: string | null; active: boolean;
}
export interface ChatOverview { settings: ChatSettings; users: ChatAccessUser[]; sessions: ChatSession[]; totalCollected: number }

export interface AppNotification {
  id: number; type: string; title: string; body?: string | null;
  /** where a click goes: users | bookings | reviews | chats (admin) or room | bookings-mine (client) */
  target: string; refId?: string | null; createdAt: string; isRead: boolean;
}
export interface NotificationList { items: AppNotification[]; unreadCount: number }
