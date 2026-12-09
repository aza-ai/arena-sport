export type RoleCode =
  | 'guest'
  | 'client'
  | 'trainer'
  | 'reception'
  | 'manager'
  | 'admin'
  | 'super_admin';

export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'cancelled'
  | 'completed'
  | 'expired';

export type MembershipTierCode =
  | 'single'
  | 'basic'
  | 'standard'
  | 'premium'
  | 'vip';

export type MembershipStatus = 'active' | 'frozen' | 'expired' | 'cancelled';

export type PaymentStatus = 'pending' | 'paid' | 'refunded' | 'failed' | 'paid_demo' | 'refunded_demo';

export type PaymentMethod = 'qr_code' | 'stripe_card' | 'cash_reception' | 'membership_quota' | 'demo_card';

export type SkillLevel = 'beginner' | 'intermediate' | 'advanced' | 'pro';

export type AttendanceStatus = 'present' | 'absent' | 'late';

export interface User {
  id: number | string;
  uid?: string;
  fullName: string;
  email: string;
  phone: string;
  role: RoleCode;
  avatarInitials: string;
  isActive: boolean;
  emailVerified?: boolean;
  trainerId?: number;
  inviteCodeHash?: string;
  preferredSportSlug?: string;
  createdAt: string;
}

export interface NewTrainerDraft {
  specialization: string;
  sportSlugs: string[];
  experienceYears: number;
  hourlyPersonalRateKgs: number;
  workingDays: string[];
  bio: string;
}

export interface StaffInvite {
  codeHash: string;
  codePreview: string;
  role: 'trainer' | 'admin';
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  createdByUid: string;
  createdAt: string;
}

export interface RoleRequest {
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  requestedRole: 'trainer' | 'admin';
  trainerLinkMode?: 'existing' | 'new';
  existingTrainerId?: number;
  newTrainerDraft?: NewTrainerDraft;
  status: 'pending' | 'approved' | 'rejected';
  reviewedByUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Sport {
  id: number;
  slug: string;
  name: string;
  category: 'team' | 'aquatics' | 'fitness' | 'combat' | 'gymnastics';
  shortDescription: string;
  fullDescription: string;
  ageGroup: string;
  caloriesPerHour: number;
  equipmentIncluded: boolean;
  accentMetric: string;
  isActive: boolean;
}

export interface Facility {
  id: number;
  slug: string;
  name: string;
  sportSlugs: string[];
  zoneLabel: string;
  capacity: number;
  areaSqm: number;
  surfaceType: string;
  hourlyRateKgs: number;
  openHour: number;
  closeHour: number;
  imageUrl: string | null;
  visualTheme: 'arena' | 'football' | 'pool' | 'fitness' | 'combat' | 'court' | 'gymnastics';
  amenities: string[];
  description: string;
  isActive: boolean;
}

export interface Section {
  id: number;
  facilityId: number;
  name: string;
  sportSlug: string;
  ageRange: string;
  weeklyFrequency: string;
  monthlyPriceKgs: number;
  trainerId: number;
  isActive: boolean;
}

export interface Trainer {
  id: number;
  slug: string;
  ownerUid?: string;
  fullName: string;
  specialization: string;
  sportSlugs: string[];
  experienceYears: number;
  rating: number;
  reviewsCount: number;
  certifications: string[];
  bio: string;
  achievements: string[];
  photoUrl: string | null;
  initials: string;
  hourlyPersonalRateKgs: number;
  workingDays: string[];
  isActive: boolean;
}

export interface TrainingSession {
  id: number;
  title: string;
  sportSlug: string;
  trainerId: number;
  facilityId: number;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  capacity: number;
  enrolledCount: number;
  skillLevel: SkillLevel;
  priceKgs: number;
  cancelHoursBefore: number;
  description: string;
  status: 'scheduled' | 'cancelled' | 'completed';
}

export interface TrainingEnrollment {
  id: string | number;
  sessionId: number;
  sessionTitle?: string;
  userId?: number | string;
  userUid?: string;
  userName?: string;
  status: 'enrolled' | 'cancelled' | 'attended' | 'missed';
  paymentMode: 'membership' | 'qr_code' | 'stripe_card' | 'cash_reception' | 'demo_single';
  paymentStatus?: PaymentStatus;
  stripeSessionId?: string;
  createdAt: string;
}

export interface Booking {
  id: string | number;
  code: string;
  userId?: number | string;
  userUid?: string;
  userName: string;
  userPhone: string;
  facilityId: number;
  facilityName: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  durationMinutes: number;
  endTime: string; // HH:mm
  participantsCount: number;
  basePriceKgs: number;
  discountKgs: number;
  totalPriceKgs: number;
  status: BookingStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  stripeSessionId?: string;
  notes?: string;
  createdAt: string;
}

export interface MembershipPlan {
  id: number;
  code: MembershipTierCode;
  name: string;
  targetAudience: string;
  durationDays: number;
  priceKgs: number;
  bookingDiscountPercent: number;
  includedGroupSessions: number | 'unlimited';
  poolAccess: boolean;
  saunaAccess: boolean;
  guestPasses: number;
  freezeDays: number;
  restrictions: string;
  features: string[];
  isPopular?: boolean;
}

export interface UserMembership {
  id: string | number;
  userId?: number | string;
  userUid?: string;
  planCode: MembershipTierCode;
  planName: string;
  startDate: string;
  endDate: string;
  remainingSessions: number | 'unlimited';
  status: MembershipStatus | 'pending';
  autoRenewDemo?: boolean;
  stripeSessionId?: string;
}

export interface Payment {
  id: string | number;
  reference: string;
  userId?: number | string;
  userUid?: string;
  userName: string;
  kind: 'booking' | 'membership' | 'training';
  relatedRecordId?: string;
  itemTitle: string;
  amountKgs: number;
  method: PaymentMethod;
  status: PaymentStatus;
  provider?: 'qr_code' | 'stripe' | 'reception';
  stripeSessionId?: string;
  isDemo?: boolean;
  createdAt: string;
}

export interface AttendanceRecord {
  id: string | number;
  userId?: number | string;
  userUid?: string;
  userName: string;
  sourceType: 'training' | 'booking' | 'membership_visit';
  sourceId: string | number;
  title: string;
  date: string;
  checkInTime: string;
  status: AttendanceStatus;
  markedBy: string;
}

export interface Review {
  id: string | number;
  userId?: number | string;
  userUid?: string;
  authorName: string;
  targetType: 'complex' | 'trainer' | 'facility';
  targetName: string;
  rating: number;
  comment: string;
  status: 'published' | 'pending' | 'hidden';
  createdAt: string;
}

export interface NewsItem {
  id: number;
  slug: string;
  title: string;
  category: 'tournament' | 'event' | 'update' | 'promo';
  summary: string;
  content: string;
  publishedAt: string;
  eventDate?: string;
  isPublished: boolean;
}

export interface Promotion {
  id: number;
  code: string;
  title: string;
  description: string;
  discountPercent: number;
  validUntil: string;
  isActive: boolean;
}

export interface NotificationItem {
  id: string | number;
  userId?: number | string;
  userUid?: string;
  title: string;
  message: string;
  type: 'booking' | 'training' | 'membership' | 'system';
  isRead: boolean;
  createdAt: string;
}

export interface ContactMessage {
  id: string | number;
  name: string;
  phone: string;
  email: string;
  topic: string;
  message: string;
  status: 'new' | 'in_progress' | 'resolved';
  createdAt: string;
}

export interface AuditLog {
  id: string | number;
  actorId?: number | string;
  actorUid?: string;
  actorName: string;
  actorRole: RoleCode;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface SystemSettings {
  complexName: string;
  address: string;
  phone: string;
  email: string;
  openTime: string;
  closeTime: string;
  bookingCancelHours: number;
  trainingCancelHours: number;
  maxAdvanceBookingDays: number;
  demoPaymentsEnabled: boolean;
  aiAssistantEnabled: boolean;
}

export interface FaqItem {
  id: number;
  category: string;
  question: string;
  answer: string;
}

export interface GalleryItem {
  id: number;
  title: string;
  zone: string;
  caption: string;
  imageUrl: string | null;
  visualTheme: Facility['visualTheme'];
}

export interface AiRecommendationResult {
  mode: 'gemini' | 'demo';
  summary: string;
  recommendedSports: { slug: string; name: string; reason: string }[];
  recommendedFacilities: { slug: string; name: string; bestTime: string }[];
  recommendedTrainers: { id: number; fullName: string; focus: string }[];
  recommendedPlan: { code: MembershipTierCode; name: string; reason: string };
  weeklyPlan: string[];
  disclaimer: string;
}

export interface AiChatResponse {
  mode: 'gemini' | 'demo';
  reply: string;
  suggestedActions?: { label: string; route: string }[];
}
