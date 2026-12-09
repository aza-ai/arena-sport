import { auth } from '../lib/firebase';
import type {
  AiChatResponse,
  AiRecommendationResult,
  AttendanceRecord,
  Booking,
  BookingStatus,
  ContactMessage,
  Facility,
  FaqItem,
  GalleryItem,
  MembershipPlan,
  MembershipTierCode,
  NewsItem,
  NotificationItem,
  Payment,
  Promotion,
  Review,
  RoleRequest,
  Section,
  Sport,
  SystemSettings,
  Trainer,
  TrainingEnrollment,
  TrainingSession,
  UserMembership,
} from '../types/domain';

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: unknown;
  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.status = status;
    this.code =
      data && typeof data === 'object' && 'code' in data
        ? String((data as { code?: unknown }).code || '')
        : undefined;
    this.data = data;
  }
}

async function request<T>(
  url: string,
  options: RequestInit = {},
  withAuth = false
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (withAuth && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  const rawText = await res.text();
  let json: Record<string, unknown> = {};
  let parseFailed = false;
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object') {
        json = parsed as Record<string, unknown>;
      } else {
        parseFailed = true;
      }
    } catch {
      parseFailed = true;
    }
  }
  if (!res.ok) {
    const errMsg =
      typeof json.error === 'string' && json.error
        ? json.error
        : `Ошибка сервера (${res.status})`;
    throw new ApiError(res.status, errMsg, json);
  }
  if (parseFailed || !rawText) {
    throw new ApiError(res.status, 'Сервер вернул некорректный ответ вместо JSON.');
  }
  return json as T;
}

export interface CatalogResponse {
  settings: Partial<SystemSettings>;
  sports: Sport[];
  facilities: Facility[];
  trainers: Trainer[];
  sections: Section[];
  trainingSessions: TrainingSession[];
  memberships: MembershipPlan[];
  news: NewsItem[];
  reviews: Review[];
  promotions: Promotion[];
  faqs: FaqItem[];
  gallery: GalleryItem[];
  aiMode: 'gemini' | 'demo';
}

export interface AccountOverviewResponse {
  bookings: Booking[];
  enrollments: (TrainingEnrollment & { session: TrainingSession | null })[];
  memberships: UserMembership[];
  payments: Payment[];
  attendance: AttendanceRecord[];
  notifications: NotificationItem[];
  roleRequest?: RoleRequest | null;
}

export interface AdminOverviewResponse {
  kpis: {
    totalClients: number;
    activeMemberships: number;
    totalBookings: number;
    demoRevenueKgs: number | null;
    avgOccupancyPercent: number;
  };
  charts: {
    attendanceTrend: { label: string; visits: number }[];
    revenueTrend: { label: string; amountKgs: number }[];
    topSports: { slug: string; name: string; sessions: number; enrolled: number }[];
    utilizationByFacility: {
      facilityId: number;
      name: string;
      bookingsCount: number;
      occupancyPercent: number;
    }[];
  };
  permissions: {
    canViewPayments: boolean;
    canManageUsers: boolean;
    canManageSettings: boolean;
    canViewAuditLogs: boolean;
    canManageCatalog: boolean;
    canManageContent: boolean;
    canManageBookings: boolean;
    canUseAdminAi: boolean;
  };
}

export const api = {
  getHealth: () =>
    request<{
      status: string;
      database: string;
      auth: string;
      aiMode: 'gemini' | 'demo';
      stripeConfigured: boolean;
    }>('/api/health'),

  getPaymentConfig: () =>
    request<{ stripeConfigured: boolean; currency: string }>('/api/payments/config'),

  createStripeCheckoutSession: async (payload: {
    kind: 'booking' | 'membership' | 'training';
    relatedRecordId: string;
    paymentId?: string;
    planCode?: MembershipTierCode;
    facilityId?: number;
    durationMinutes?: number;
    sessionId?: number;
    promoCode?: string;
    membershipPlanCode?: MembershipTierCode;
    customTitle?: string;
    customAmountKgs?: number;
  }) => {
    const data = await request<{ sessionId?: string; checkoutUrl?: string; amountKgs?: number }>(
      '/api/payments/create-checkout-session',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
    if (!data.sessionId || !data.checkoutUrl) {
      throw new ApiError(
        502,
        'Платёжный сервер не вернул ссылку на Stripe Checkout. Попробуйте ещё раз.'
      );
    }
    const rawAmount = data.amountKgs ?? payload.customAmountKgs ?? 0;
    const amountKgs = Number.isFinite(Number(rawAmount)) ? Number(rawAmount) : 0;
    return {
      sessionId: data.sessionId,
      checkoutUrl: data.checkoutUrl,
      amountKgs,
    };
  },

  verifyStripeSession: (sessionId: string) =>
    request<{
      paid: boolean;
      paymentStatus: string;
      sessionId: string;
      kind: 'booking' | 'membership' | 'training' | '';
      relatedRecordId: string;
      paymentId: string;
      amountKgs: number;
    }>(`/api/payments/verify-session?sessionId=${encodeURIComponent(sessionId)}`, {}, true),

  // AI endpoints
  aiChat: (message: string, history: { role: 'user' | 'assistant'; text: string }[]) =>
    request<AiChatResponse>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    }),

  aiRecommend: (payload: {
    goal: string;
    experience: string;
    preferredTime: string;
    format: string;
    frequencyPerWeek: number;
  }) =>
    request<AiRecommendationResult>('/api/ai/recommend', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  aiOccupancyInsights: () =>
    request<{ mode: 'gemini' | 'demo'; insights: string[]; recommendation: string }>(
      '/api/ai/occupancy-insights'
    ),

  aiAdminInsights: (stats?: {
    totalClients: number;
    activeMemberships: number;
    totalBookings: number;
    revenueKgs: number;
    avgOccupancyPercent: number;
    topSports?: { slug: string; name: string; sessions: number; enrolled: number }[];
  }) =>
    request<{ mode: 'gemini' | 'demo'; summary: string; actionItems: string[] }>(
      '/api/ai/admin-insights',
      { method: 'POST', body: JSON.stringify(stats || {}) },
      true
    ),
};

export type { BookingStatus, ContactMessage };
