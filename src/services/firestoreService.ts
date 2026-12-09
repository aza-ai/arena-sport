import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  INITIAL_FACILITIES,
  INITIAL_FAQS,
  INITIAL_GALLERY,
  INITIAL_MEMBERSHIPS,
  INITIAL_NEWS,
  INITIAL_PROMOTIONS,
  INITIAL_REVIEWS,
  INITIAL_SECTIONS,
  INITIAL_SETTINGS,
  INITIAL_SPORTS,
  INITIAL_TRAINERS,
  INITIAL_TRAINING_SESSIONS,
  getOffsetDate,
} from '../data/seedData';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import type {
  AttendanceRecord,
  AuditLog,
  Booking,
  BookingStatus,
  ContactMessage,
  Facility,
  MembershipTierCode,
  NewTrainerDraft,
  NewsItem,
  NotificationItem,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Promotion,
  Review,
  RoleCode,
  RoleRequest,
  StaffInvite,
  SystemSettings,
  Trainer,
  TrainingEnrollment,
  TrainingSession,
  User,
  UserMembership,
} from '../types/domain';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'azimnurlanbekov64@gmail.com';

export class BookingConflictError extends Error {
  status = 409;
  alternatives: {
    facilityId: number;
    facilityName: string;
    date: string;
    startTime: string;
    endTime: string;
  }[];
  constructor(
    message: string,
    alternatives: {
      facilityId: number;
      facilityName: string;
      date: string;
      startTime: string;
      endTime: string;
    }[] = []
  ) {
    super(message);
    this.alternatives = alternatives;
  }
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampStr(v: unknown, max: number, fallback = ''): string {
  const s = typeof v === 'string' ? v.trim() : fallback;
  return s.slice(0, max);
}

function isPermissionOrSystemError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('Quota exceeded') ||
    msg.includes('permission-denied')
  );
}

function computeCoveredHours(startTime: string, durationMinutes: number): number[] {
  const startMin = timeToMinutes(startTime);
  const endMin = startMin + durationMinutes;
  const startH = Math.floor(startMin / 60);
  const endH = Math.ceil(endMin / 60);
  const hours: number[] = [];
  for (let h = startH; h < endH; h++) {
    hours.push(h);
  }
  return hours;
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const init = parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
  return (init || 'АС').slice(0, 6);
}

export interface RegistrationRoleOptions {
  fullName?: string;
  phone?: string;
  preferredSportSlug?: string;
  desiredRole?: 'client' | 'trainer' | 'admin';
  inviteCode?: string;
  trainerLinkMode?: 'existing' | 'new';
  existingTrainerId?: number;
  newTrainerDraft?: NewTrainerDraft;
}

export async function hashInviteCode(rawCode: string): Promise<string> {
  const normalized = rawCode.trim().toUpperCase();
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function buildTrainerDocPayload(params: {
  id: number;
  ownerUid: string;
  fullName: string;
  initials: string;
  draft: NewTrainerDraft;
}) {
  const spec = clampStr(params.draft.specialization || 'Тренер ARENA SPORT', 160);
  const sports =
    Array.isArray(params.draft.sportSlugs) && params.draft.sportSlugs.length > 0
      ? params.draft.sportSlugs.slice(0, 8)
      : ['fitness'];
  const days =
    Array.isArray(params.draft.workingDays) && params.draft.workingDays.length > 0
      ? params.draft.workingDays.slice(0, 7)
      : ['Пн', 'Ср', 'Пт'];
  return {
    id: params.id,
    slug: `trainer-${params.id}`,
    ownerUid: params.ownerUid,
    fullName: clampStr(params.fullName, 120),
    specialization: spec.length >= 2 ? spec : 'Тренер ARENA SPORT',
    sportSlugs: sports,
    experienceYears: Math.min(60, Math.max(0, Math.round(Number(params.draft.experienceYears) || 1))),
    rating: 5.0,
    reviewsCount: 0,
    certifications: ['Штатный тренер ARENA SPORT'],
    bio: clampStr(
      params.draft.bio || 'Сертифицированный тренер спортивного комплекса ARENA SPORT.',
      1200
    ),
    achievements: ['Подтверждённый профиль специалиста'],
    photoUrl: null,
    initials: params.initials,
    hourlyPersonalRateKgs: Math.max(300, Math.round(Number(params.draft.hourlyPersonalRateKgs) || 1500)),
    workingDays: days,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

// ---------- USER PROFILE & RBAC ----------

export async function fetchUserProfile(uid: string): Promise<User | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: uid,
      uid,
      fullName: String(d.fullName || 'Пользователь'),
      email: String(d.email || ''),
      phone: String(d.phone || ''),
      role: (d.role as RoleCode) || 'client',
      avatarInitials: String(d.avatarInitials || 'АС'),
      isActive: d.isActive !== false,
      emailVerified: true,
      trainerId: typeof d.trainerId === 'number' ? d.trainerId : undefined,
      inviteCodeHash: typeof d.inviteCodeHash === 'string' ? d.inviteCodeHash : undefined,
      preferredSportSlug: typeof d.preferredSportSlug === 'string' ? d.preferredSportSlug : undefined,
      createdAt: tsToIso(d.createdAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function ensureVerifiedUserProfile(
  fbUser: FirebaseUser,
  extra?: RegistrationRoleOptions
): Promise<{ user: User; onboardingNotice?: string }> {
  const uid = fbUser.uid;
  const existing = await fetchUserProfile(uid);
  if (existing) return { user: existing };

  const isBootAdmin =
    fbUser.emailVerified &&
    (fbUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const fullName = clampStr(
    extra?.fullName || fbUser.displayName || fbUser.email?.split('@')[0] || 'Клиент Arena',
    120,
    'Клиент Arena'
  );
  const safeName = fullName.length >= 2 ? fullName : `${fullName} АС`;
  const email = clampStr(fbUser.email || '', 160);
  const phone = clampStr(extra?.phone || fbUser.phoneNumber || '+996 555 000 000', 40);
  const avatarInitials = makeInitials(safeName);
  const preferredSportSlug = clampStr(extra?.preferredSportSlug || 'boxing', 64);

  const desiredRole = extra?.desiredRole || 'client';
  const rawCode = (extra?.inviteCode || '').trim();
  let role: RoleCode = isBootAdmin ? 'super_admin' : 'client';
  let assignedTrainerId: number | undefined = undefined;
  let onboardingNotice: string | undefined = undefined;

  if (!isBootAdmin && (desiredRole === 'trainer' || desiredRole === 'admin') && rawCode.length >= 4) {
    const codeHash = await hashInviteCode(rawCode);
    try {
      const redeemed = await runTransaction(db, async (tx) => {
        const invRef = doc(db, 'staff_invites', codeHash);
        const invSnap = await tx.get(invRef);
        if (!invSnap.exists()) return { ok: false as const, reason: 'not_found' };
        const inv = invSnap.data();
        if (
          inv.isActive !== true ||
          inv.role !== desiredRole ||
          Number(inv.usedCount || 0) >= Number(inv.maxUses || 0)
        ) {
          return { ok: false as const, reason: 'invalid' };
        }

        let newTrainerId: number | undefined = undefined;
        if (desiredRole === 'trainer') {
          if (extra?.trainerLinkMode === 'new' && extra.newTrainerDraft) {
            newTrainerId = Math.floor(100 + Math.random() * 89000);
            tx.set(
              doc(db, 'trainers', String(newTrainerId)),
              buildTrainerDocPayload({
                id: newTrainerId,
                ownerUid: uid,
                fullName: safeName,
                initials: avatarInitials,
                draft: extra.newTrainerDraft,
              })
            );
          } else {
            newTrainerId = Number(extra?.existingTrainerId) || 1;
          }
        }

        const userPayload: Record<string, unknown> = {
          uid,
          fullName: safeName,
          email,
          phone,
          role: desiredRole,
          avatarInitials,
          isActive: true,
          inviteCodeHash: codeHash,
          preferredSportSlug,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (newTrainerId) {
          userPayload.trainerId = newTrainerId;
        }

        tx.set(doc(db, 'users', uid), userPayload);
        tx.update(invRef, {
          usedCount: Number(inv.usedCount || 0) + 1,
          updatedAt: serverTimestamp(),
        });

        if (desiredRole === 'admin') {
          tx.set(doc(db, 'admins', uid), {
            uid,
            grantedBy: uid,
            createdAt: serverTimestamp(),
          });
        }

        const notifId = makeId('notif');
        tx.set(doc(db, 'notifications', notifId), {
          id: notifId,
          userUid: uid,
          title: `Роль «${desiredRole === 'trainer' ? 'Тренер' : 'Администратор'}» активирована`,
          message: 'Код доступа подтверждён. Профиль и права доступа сохранены в Firestore.',
          type: 'system',
          isRead: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        return { ok: true as const, trainerId: newTrainerId };
      });

      if (redeemed.ok) {
        role = desiredRole;
        assignedTrainerId = redeemed.trainerId;
        return {
          user: {
            id: uid,
            uid,
            fullName: safeName,
            email,
            phone,
            role,
            avatarInitials,
            isActive: true,
            emailVerified: fbUser.emailVerified,
            trainerId: assignedTrainerId,
            inviteCodeHash: codeHash,
            preferredSportSlug,
            createdAt: new Date().toISOString(),
          },
          onboardingNotice:
            desiredRole === 'trainer'
              ? 'Профиль тренера активирован по коду доступа!'
              : 'Права администратора активированы по коду доступа!',
        };
      }
      onboardingNotice =
        'Код доступа не найден или недействителен. Вы вошли как клиент, а заявка на роль отправлена администратору.';
    } catch {
      onboardingNotice =
        'Не удалось активировать код доступа. Вы вошли как клиент, а заявка на роль отправлена администратору.';
    }
  }

  // Standard creation (client or super_admin bootstrap) + optional pending role request
  const userPath = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid), {
      uid,
      fullName: safeName,
      email,
      phone,
      role,
      avatarInitials,
      isActive: true,
      preferredSportSlug,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (isBootAdmin) {
      batch.set(doc(db, 'admins', uid), {
        uid,
        grantedBy: uid,
        createdAt: serverTimestamp(),
      });
    }

    if (!isBootAdmin && (desiredRole === 'trainer' || desiredRole === 'admin')) {
      const reqPayload: Record<string, unknown> = {
        uid,
        fullName: safeName,
        email,
        phone,
        requestedRole: desiredRole,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (desiredRole === 'trainer') {
        const mode = extra?.trainerLinkMode === 'new' ? 'new' : 'existing';
        reqPayload.trainerLinkMode = mode;
        if (mode === 'existing') {
          reqPayload.existingTrainerId = Number(extra?.existingTrainerId) || 1;
        } else if (extra?.newTrainerDraft) {
          reqPayload.newTrainerSpec = clampStr(
            extra.newTrainerDraft.specialization || 'Тренер ARENA SPORT',
            160
          );
          reqPayload.newTrainerSports =
            extra.newTrainerDraft.sportSlugs.length > 0
              ? extra.newTrainerDraft.sportSlugs.slice(0, 8)
              : ['fitness'];
          reqPayload.newTrainerExperience = Math.min(
            60,
            Math.max(0, Math.round(Number(extra.newTrainerDraft.experienceYears) || 1))
          );
          reqPayload.newTrainerRate = Math.max(
            300,
            Math.round(Number(extra.newTrainerDraft.hourlyPersonalRateKgs) || 1500)
          );
          reqPayload.newTrainerDays =
            extra.newTrainerDraft.workingDays.length > 0
              ? extra.newTrainerDraft.workingDays.slice(0, 7)
              : ['Пн', 'Ср', 'Пт'];
          reqPayload.newTrainerBio = clampStr(extra.newTrainerDraft.bio || '', 1200);
        }
      }
      batch.set(doc(db, 'role_requests', uid), reqPayload);

      if (!onboardingNotice) {
        onboardingNotice = `Заявка на роль «${
          desiredRole === 'trainer' ? 'Тренер' : 'Администратор'
        }» отправлена на одобрение администратору.`;
      }
    }

    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userUid: uid,
      title:
        !isBootAdmin && (desiredRole === 'trainer' || desiredRole === 'admin')
          ? 'Заявка на роль отправлена'
          : 'Добро пожаловать в ARENA SPORT',
      message:
        !isBootAdmin && (desiredRole === 'trainer' || desiredRole === 'admin')
          ? `Ваша заявка на роль «${
              desiredRole === 'trainer' ? 'Тренер' : 'Администратор'
            }» ожидает подтверждения администратором (либо введите код доступа в кабинете).`
          : 'Ваш аккаунт подтверждён и сохранён в базе данных комплекса.',
      type: 'system',
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, userPath);
  }

  return {
    user: {
      id: uid,
      uid,
      fullName: safeName,
      email,
      phone,
      role,
      avatarInitials,
      isActive: true,
      emailVerified: fbUser.emailVerified,
      trainerId: assignedTrainerId,
      preferredSportSlug,
      createdAt: new Date().toISOString(),
    },
    onboardingNotice,
  };
}

export async function redeemInviteCodeInFirestore(
  user: User,
  rawCode: string,
  trainerOptions?: {
    trainerLinkMode?: 'existing' | 'new';
    existingTrainerId?: number;
    newTrainerDraft?: NewTrainerDraft;
  }
): Promise<RoleCode> {
  const uid = user.uid || String(user.id);
  const clean = rawCode.trim();
  if (clean.length < 4) {
    throw new Error('Введите корректный код доступа.');
  }
  const codeHash = await hashInviteCode(clean);

  try {
    const newRole = await runTransaction(db, async (tx) => {
      const invRef = doc(db, 'staff_invites', codeHash);
      const reqRef = doc(db, 'role_requests', uid);
      const [invSnap, reqSnap] = await Promise.all([tx.get(invRef), tx.get(reqRef)]);

      if (!invSnap.exists()) {
        throw new Error('Код доступа не найден. Проверьте правильность ввода.');
      }
      const inv = invSnap.data();
      if (inv.isActive !== true) {
        throw new Error('Этот код доступа был отозван администратором.');
      }
      if (Number(inv.usedCount || 0) >= Number(inv.maxUses || 0)) {
        throw new Error('Лимит использований этого кода доступа исчерпан.');
      }

      const targetRole = inv.role as 'trainer' | 'admin';
      let assignedTrainerId = trainerOptions?.existingTrainerId;

      if (targetRole === 'trainer') {
        const mode =
          trainerOptions?.trainerLinkMode ||
          (reqSnap.exists() ? reqSnap.data().trainerLinkMode : 'existing') ||
          'existing';

        if (mode === 'new') {
          const draft: NewTrainerDraft = trainerOptions?.newTrainerDraft || {
            specialization: String(reqSnap.data()?.newTrainerSpec || 'Тренер ARENA SPORT'),
            sportSlugs: Array.isArray(reqSnap.data()?.newTrainerSports)
              ? reqSnap.data()!.newTrainerSports
              : ['fitness'],
            experienceYears: Number(reqSnap.data()?.newTrainerExperience ?? 3),
            hourlyPersonalRateKgs: Number(reqSnap.data()?.newTrainerRate ?? 1500),
            workingDays: Array.isArray(reqSnap.data()?.newTrainerDays)
              ? reqSnap.data()!.newTrainerDays
              : ['Пн', 'Ср', 'Пт'],
            bio: String(reqSnap.data()?.newTrainerBio || ''),
          };
          assignedTrainerId = Math.floor(100 + Math.random() * 89000);
          tx.set(
            doc(db, 'trainers', String(assignedTrainerId)),
            buildTrainerDocPayload({
              id: assignedTrainerId,
              ownerUid: uid,
              fullName: user.fullName,
              initials: user.avatarInitials || makeInitials(user.fullName),
              draft,
            })
          );
        } else {
          assignedTrainerId =
            Number(
              trainerOptions?.existingTrainerId ||
                (reqSnap.exists() ? reqSnap.data().existingTrainerId : undefined)
            ) || 1;
        }
      }

      const userPatch: Record<string, unknown> = {
        role: targetRole,
        inviteCodeHash: codeHash,
        updatedAt: serverTimestamp(),
      };
      if (assignedTrainerId) {
        userPatch.trainerId = assignedTrainerId;
      }
      tx.update(doc(db, 'users', uid), userPatch);
      tx.update(invRef, {
        usedCount: Number(inv.usedCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });

      if (targetRole === 'admin') {
        tx.set(doc(db, 'admins', uid), {
          uid,
          grantedBy: uid,
          createdAt: serverTimestamp(),
        });
      }

      if (reqSnap.exists()) {
        const reqPatch: Record<string, unknown> = {
          status: 'approved',
          updatedAt: serverTimestamp(),
        };
        if (assignedTrainerId) reqPatch.existingTrainerId = assignedTrainerId;
        tx.update(reqRef, reqPatch);
      }

      const notifId = makeId('notif');
      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userUid: uid,
        title: `Роль «${targetRole === 'trainer' ? 'Тренер' : 'Администратор'}» активирована`,
        message: 'Код доступа успешно применён к вашему аккаунту.',
        type: 'system',
        isRead: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return targetRole;
    });

    return newRole;
  } catch (err) {
    if (isPermissionOrSystemError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `staff_invites/${codeHash}`);
    }
    throw err;
  }
}

export async function submitRoleRequestInFirestore(
  user: User,
  payload: {
    requestedRole: 'trainer' | 'admin';
    trainerLinkMode?: 'existing' | 'new';
    existingTrainerId?: number;
    newTrainerDraft?: NewTrainerDraft;
  }
): Promise<void> {
  const uid = user.uid || String(user.id);
  const reqPayload: Record<string, unknown> = {
    uid,
    fullName: clampStr(user.fullName, 120),
    email: clampStr(user.email, 160),
    phone: clampStr(user.phone || '+996', 40),
    requestedRole: payload.requestedRole,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (payload.requestedRole === 'trainer') {
    const mode = payload.trainerLinkMode === 'new' ? 'new' : 'existing';
    reqPayload.trainerLinkMode = mode;
    if (mode === 'existing') {
      reqPayload.existingTrainerId = Number(payload.existingTrainerId) || 1;
    } else if (payload.newTrainerDraft) {
      reqPayload.newTrainerSpec = clampStr(payload.newTrainerDraft.specialization, 160);
      reqPayload.newTrainerSports = payload.newTrainerDraft.sportSlugs.slice(0, 8);
      reqPayload.newTrainerExperience = Math.min(
        60,
        Math.max(0, Math.round(Number(payload.newTrainerDraft.experienceYears) || 1))
      );
      reqPayload.newTrainerRate = Math.max(
        300,
        Math.round(Number(payload.newTrainerDraft.hourlyPersonalRateKgs) || 1500)
      );
      reqPayload.newTrainerDays = payload.newTrainerDraft.workingDays.slice(0, 7);
      reqPayload.newTrainerBio = clampStr(payload.newTrainerDraft.bio || '', 1200);
    }
  }

  try {
    await setDoc(doc(db, 'role_requests', uid), reqPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `role_requests/${uid}`);
  }
}

export async function updateOwnProfile(
  uid: string,
  payload: { fullName: string; phone: string; preferredSportSlug?: string }
): Promise<User> {
  const path = `users/${uid}`;
  const fullName = clampStr(payload.fullName, 120);
  const phone = clampStr(payload.phone, 40);
  const preferredSportSlug = clampStr(payload.preferredSportSlug || 'boxing', 64);
  if (fullName.length < 2) {
    throw new Error('ФИО должно содержать минимум 2 символа.');
  }

  try {
    await updateDoc(doc(db, 'users', uid), {
      fullName,
      phone,
      preferredSportSlug,
      avatarInitials: makeInitials(fullName),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  const updated = await fetchUserProfile(uid);
  if (!updated) throw new Error('Профиль не найден.');
  return updated;
}

// ---------- CATALOG & AVAILABILITY ----------

export async function loadFirestoreCatalog() {
  let settings: SystemSettings = { ...INITIAL_SETTINGS };
  try {
    const sSnap = await getDoc(doc(db, 'settings', 'complex'));
    if (sSnap.exists()) {
      const d = sSnap.data();
      settings = {
        complexName: String(d.complexName || INITIAL_SETTINGS.complexName),
        address: String(d.address || INITIAL_SETTINGS.address),
        phone: String(d.phone || INITIAL_SETTINGS.phone),
        email: String(d.email || INITIAL_SETTINGS.email),
        openTime: String(d.openTime || INITIAL_SETTINGS.openTime),
        closeTime: String(d.closeTime || INITIAL_SETTINGS.closeTime),
        bookingCancelHours: Number(d.bookingCancelHours ?? INITIAL_SETTINGS.bookingCancelHours),
        trainingCancelHours: Number(d.trainingCancelHours ?? INITIAL_SETTINGS.trainingCancelHours),
        maxAdvanceBookingDays: Number(d.maxAdvanceBookingDays ?? INITIAL_SETTINGS.maxAdvanceBookingDays),
        demoPaymentsEnabled: Boolean(d.demoPaymentsEnabled ?? false),
        aiAssistantEnabled: Boolean(d.aiAssistantEnabled ?? true),
      };
    }
  } catch {
    // Use defaults if unseeded
  }

  let facilities: Facility[] = [...INITIAL_FACILITIES];
  try {
    const fSnap = await getDocs(query(collection(db, 'facilities'), limit(50)));
    if (!fSnap.empty) {
      const map = new Map<number, Facility>();
      for (const f of INITIAL_FACILITIES) map.set(f.id, f);
      fSnap.forEach((docSnap) => {
        const d = docSnap.data();
        const seedFac = map.get(Number(d.id));
        const rawImage =
          typeof d.imageUrl === 'string' && d.imageUrl.trim().length > 0
            ? d.imageUrl.trim()
            : null;
        const item: Facility = {
          id: Number(d.id),
          slug: String(d.slug),
          name: String(d.name),
          sportSlugs: Array.isArray(d.sportSlugs) ? d.sportSlugs : ['fitness'],
          zoneLabel: String(d.zoneLabel || 'Сектор'),
          capacity: Number(d.capacity || 16),
          areaSqm: Number(d.areaSqm || 300),
          surfaceType: String(d.surfaceType || 'Покрытие'),
          hourlyRateKgs: Number(d.hourlyRateKgs || 2000),
          openHour: Number(d.openHour ?? 6),
          closeHour: Number(d.closeHour ?? 23),
          imageUrl: rawImage || seedFac?.imageUrl || null,
          visualTheme: d.visualTheme || 'court',
          amenities: Array.isArray(d.amenities) ? d.amenities : [],
          description: String(d.description || ''),
          isActive: d.isActive !== false,
        };
        map.set(item.id, item);
      });
      facilities = Array.from(map.values()).filter((f) => f.isActive).sort((a, b) => a.id - b.id);
    }
  } catch {
    // Keep defaults
  }

  let trainingSessions: TrainingSession[] = [...INITIAL_TRAINING_SESSIONS];
  try {
    const tSnap = await getDocs(query(collection(db, 'training_sessions'), limit(80)));
    if (!tSnap.empty) {
      const map = new Map<number, TrainingSession>();
      for (const t of INITIAL_TRAINING_SESSIONS) map.set(t.id, t);
      tSnap.forEach((docSnap) => {
        const d = docSnap.data();
        const item: TrainingSession = {
          id: Number(d.id),
          title: String(d.title),
          sportSlug: String(d.sportSlug),
          trainerId: Number(d.trainerId),
          facilityId: Number(d.facilityId),
          date: String(d.date),
          startTime: String(d.startTime),
          endTime: String(d.endTime),
          capacity: Number(d.capacity),
          enrolledCount: Number(d.enrolledCount ?? 0),
          skillLevel: d.skillLevel || 'beginner',
          priceKgs: Number(d.priceKgs ?? 0),
          cancelHoursBefore: Number(d.cancelHoursBefore ?? 3),
          description: String(d.description || ''),
          status: d.status || 'scheduled',
        };
        map.set(item.id, item);
      });
      trainingSessions = Array.from(map.values())
        .filter((s) => s.status === 'scheduled')
        .sort((a, b) => a.id - b.id);
    }
  } catch {
    // Keep defaults
  }

  let news: NewsItem[] = [...INITIAL_NEWS];
  try {
    const nSnap = await getDocs(
      query(collection(db, 'news'), where('isPublished', '==', true), limit(40))
    );
    if (!nSnap.empty) {
      const map = new Map<number, NewsItem>();
      for (const n of INITIAL_NEWS) map.set(n.id, n);
      nSnap.forEach((docSnap) => {
        const d = docSnap.data();
        const item: NewsItem = {
          id: Number(d.id),
          slug: String(d.slug),
          title: String(d.title),
          category: d.category || 'event',
          summary: String(d.summary),
          content: String(d.content),
          publishedAt: String(d.publishedAt),
          eventDate: typeof d.eventDate === 'string' ? d.eventDate : undefined,
          isPublished: d.isPublished !== false,
        };
        map.set(item.id, item);
      });
      news = Array.from(map.values()).sort((a, b) => b.id - a.id);
    }
  } catch {
    // Keep defaults
  }

  let promotions: Promotion[] = [...INITIAL_PROMOTIONS];
  try {
    const pSnap = await getDocs(
      query(collection(db, 'promotions'), where('isActive', '==', true), limit(30))
    );
    if (!pSnap.empty) {
      const map = new Map<number, Promotion>();
      for (const p of INITIAL_PROMOTIONS) map.set(p.id, p);
      pSnap.forEach((docSnap) => {
        const d = docSnap.data();
        const item: Promotion = {
          id: Number(d.id),
          code: String(d.code),
          title: String(d.title),
          description: String(d.description || ''),
          discountPercent: Number(d.discountPercent),
          validUntil: String(d.validUntil),
          isActive: d.isActive !== false,
        };
        map.set(item.id, item);
      });
      promotions = Array.from(map.values()).sort((a, b) => b.id - a.id);
    }
  } catch {
    // Keep defaults
  }

  let reviews: Review[] = [...INITIAL_REVIEWS];
  try {
    const rSnap = await getDocs(
      query(collection(db, 'reviews'), where('status', '==', 'published'), limit(50))
    );
    if (!rSnap.empty) {
      const fsReviews: Review[] = rSnap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userUid: String(d.userUid || ''),
          authorName: String(d.authorName || ''),
          targetType: d.targetType || 'complex',
          targetName: String(d.targetName || ''),
          rating: Number(d.rating || 5),
          comment: String(d.comment || ''),
          status: d.status || 'published',
          createdAt: String(d.createdDate || tsToIso(d.createdAt).slice(0, 10)),
        };
      });
      reviews = [...fsReviews, ...INITIAL_REVIEWS];
    }
  } catch {
    // Keep defaults
  }

  let trainers: Trainer[] = [...INITIAL_TRAINERS];
  try {
    const trSnap = await getDocs(query(collection(db, 'trainers'), limit(60)));
    if (!trSnap.empty) {
      const map = new Map<number, Trainer>();
      for (const tr of INITIAL_TRAINERS) map.set(tr.id, tr);
      const LEGACY_NAMES = new Set([
        'Азамат Токтосунов',
        'Айгуль Садыкова',
        'Бектур Мамытов',
        'Нурлан Касымов',
        'Жылдыз Осмонова',
        'Эрлан Джумабеков',
        'Тимур Бекешев',
        'Зарина Исакова',
      ]);
      trSnap.forEach((docSnap) => {
        const d = docSnap.data();
        const defaultTrainer = map.get(Number(d.id));
        const hasOwner = typeof d.ownerUid === 'string' && d.ownerUid.trim().length > 0;
        const isLegacySeedDoc = !hasOwner && defaultTrainer && LEGACY_NAMES.has(String(d.fullName || ''));
        const item: Trainer = {
          id: Number(d.id),
          slug: isLegacySeedDoc ? defaultTrainer.slug : String(d.slug),
          ownerUid: hasOwner ? String(d.ownerUid) : undefined,
          fullName: isLegacySeedDoc ? defaultTrainer.fullName : String(d.fullName),
          specialization: isLegacySeedDoc ? defaultTrainer.specialization : String(d.specialization),
          sportSlugs: Array.isArray(d.sportSlugs) ? d.sportSlugs : ['fitness'],
          experienceYears: isLegacySeedDoc ? defaultTrainer.experienceYears : Number(d.experienceYears ?? 1),
          rating: Number(d.rating ?? 5),
          reviewsCount: Number(d.reviewsCount ?? 0),
          certifications: isLegacySeedDoc
            ? defaultTrainer.certifications
            : Array.isArray(d.certifications)
              ? d.certifications
              : [],
          bio: isLegacySeedDoc ? defaultTrainer.bio : String(d.bio || ''),
          achievements: isLegacySeedDoc
            ? defaultTrainer.achievements
            : Array.isArray(d.achievements)
              ? d.achievements
              : [],
          photoUrl:
            typeof d.photoUrl === 'string' && d.photoUrl.trim()
              ? d.photoUrl
              : (defaultTrainer?.photoUrl ?? null),
          initials: isLegacySeedDoc ? defaultTrainer.initials : String(d.initials || 'ТР'),
          hourlyPersonalRateKgs: Number(d.hourlyPersonalRateKgs ?? 1500),
          workingDays: Array.isArray(d.workingDays) ? d.workingDays : ['Пн', 'Ср', 'Пт'],
          isActive: d.isActive !== false,
        };
        map.set(item.id, item);
      });
      trainers = Array.from(map.values()).filter((t) => t.isActive).sort((a, b) => a.id - b.id);
    }
  } catch {
    // Keep defaults
  }

  return {
    settings,
    sports: INITIAL_SPORTS,
    facilities,
    trainers,
    sections: INITIAL_SECTIONS,
    trainingSessions,
    memberships: INITIAL_MEMBERSHIPS,
    news,
    reviews,
    promotions,
    faqs: INITIAL_FAQS,
    gallery: INITIAL_GALLERY,
  };
}

export async function getFacilityAvailabilityFromFirestore(
  facility: Facility,
  date: string,
  trainingSessions: TrainingSession[]
): Promise<{ startTime: string; endTime: string; available: boolean; reason?: string }[]> {
  const path = 'booking_slots';
  let occupiedHours = new Set<number>();

  try {
    const q = query(
      collection(db, 'booking_slots'),
      where('status', '==', 'active'),
      where('facilityId', '==', facility.id),
      where('date', '==', date),
      limit(30)
    );
    const snap = await getDocs(q);
    occupiedHours = new Set(snap.docs.map((d) => Number(d.data().hour)));
  } catch (err) {
    if (isPermissionOrSystemError(err)) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }

  const activeSessions = trainingSessions.filter(
    (s) => s.facilityId === facility.id && s.date === date && s.status === 'scheduled'
  );

  const slots: { startTime: string; endTime: string; available: boolean; reason?: string }[] = [];
  for (let hour = facility.openHour; hour < facility.closeHour; hour++) {
    const sMin = hour * 60;
    const eMin = (hour + 1) * 60;
    const startTime = minutesToTime(sMin);
    const endTime = minutesToTime(eMin);

    const sessionConflict = activeSessions.find((s) => {
      const ss = timeToMinutes(s.startTime);
      const se = timeToMinutes(s.endTime);
      return sMin < se && eMin > ss;
    });

    if (occupiedHours.has(hour)) {
      slots.push({ startTime, endTime, available: false, reason: 'Забронировано' });
    } else if (sessionConflict) {
      slots.push({
        startTime,
        endTime,
        available: false,
        reason: `Тренировка: ${sessionConflict.title}`,
      });
    } else {
      slots.push({ startTime, endTime, available: true });
    }
  }

  return slots;
}

export async function findAlternativeSlotsFromFirestore(
  facilities: Facility[],
  targetFacility: Facility,
  date: string,
  durationMinutes: number,
  trainingSessions: TrainingSession[]
) {
  const suggestions: {
    facilityId: number;
    facilityName: string;
    date: string;
    startTime: string;
    endTime: string;
  }[] = [];

  const candidates = [
    targetFacility,
    ...facilities.filter(
      (f) =>
        f.id !== targetFacility.id &&
        f.isActive &&
        f.sportSlugs.some((s) => targetFacility.sportSlugs.includes(s))
    ),
  ];

  const stepsNeeded = Math.ceil(durationMinutes / 60);
  for (const fac of candidates) {
    const slots = await getFacilityAvailabilityFromFirestore(fac, date, trainingSessions);
    for (let i = 0; i <= slots.length - stepsNeeded; i++) {
      const windowSlots = slots.slice(i, i + stepsNeeded);
      if (windowSlots.every((sl) => sl.available)) {
        const start = windowSlots[0].startTime;
        const end = minutesToTime(timeToMinutes(start) + durationMinutes);
        suggestions.push({
          facilityId: fac.id,
          facilityName: fac.name,
          date,
          startTime: start,
          endTime: end,
        });
        if (suggestions.length >= 4) return suggestions;
      }
    }
  }

  return suggestions;
}

// ---------- CLIENT ACCOUNT OVERVIEW ----------

export async function loadAccountOverview(uid: string, sessions: TrainingSession[]) {
  try {
    const [bSnap, eSnap, mSnap, pSnap, aSnap, nSnap, reqSnap] = await Promise.all([
      getDocs(query(collection(db, 'bookings'), where('userUid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'training_enrollments'), where('userUid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'user_memberships'), where('userUid', '==', uid), limit(20))),
      getDocs(query(collection(db, 'payments'), where('userUid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'attendance'), where('userUid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'notifications'), where('userUid', '==', uid), limit(40))),
      getDoc(doc(db, 'role_requests', uid)).catch(() => null),
    ]);

    const bookings: Booking[] = bSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          code: String(x.code),
          userUid: String(x.userUid),
          userName: String(x.userName),
          userPhone: String(x.userPhone),
          facilityId: Number(x.facilityId),
          facilityName: String(x.facilityName),
          date: String(x.date),
          startTime: String(x.startTime),
          durationMinutes: Number(x.durationMinutes),
          endTime: String(x.endTime),
          participantsCount: Number(x.participantsCount),
          basePriceKgs: Number(x.basePriceKgs),
          discountKgs: Number(x.discountKgs),
          totalPriceKgs: Number(x.totalPriceKgs),
          status: x.status as BookingStatus,
          paymentMethod: x.paymentMethod as PaymentMethod,
          paymentStatus: x.paymentStatus as PaymentStatus,
          stripeSessionId: typeof x.stripeSessionId === 'string' ? x.stripeSessionId : undefined,
          notes: typeof x.notes === 'string' ? x.notes : undefined,
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const enrollments = eSnap.docs
      .map((d) => {
        const x = d.data();
        const sessionId = Number(x.sessionId);
        return {
          id: d.id,
          sessionId,
          sessionTitle: String(x.sessionTitle || ''),
          userUid: String(x.userUid),
          userName: String(x.userName || ''),
          status: x.status as TrainingEnrollment['status'],
          paymentMode: x.paymentMode as TrainingEnrollment['paymentMode'],
          paymentStatus: x.paymentStatus as PaymentStatus,
          stripeSessionId: typeof x.stripeSessionId === 'string' ? x.stripeSessionId : undefined,
          createdAt: tsToIso(x.createdAt),
          session: sessions.find((s) => s.id === sessionId) || null,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const memberships: UserMembership[] = mSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          userUid: String(x.userUid),
          planCode: x.planCode as MembershipTierCode,
          planName: String(x.planName),
          startDate: String(x.startDate),
          endDate: String(x.endDate),
          remainingSessions: x.isUnlimitedSessions ? ('unlimited' as const) : Number(x.remainingSessions ?? 0),
          status: x.status as UserMembership['status'],
          stripeSessionId: typeof x.stripeSessionId === 'string' ? x.stripeSessionId : undefined,
        };
      })
      .sort((a, b) => b.startDate.localeCompare(a.startDate));

    const payments: Payment[] = pSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          reference: String(x.reference),
          userUid: String(x.userUid),
          userName: String(x.userName),
          kind: x.kind as Payment['kind'],
          relatedRecordId: String(x.relatedRecordId || ''),
          itemTitle: String(x.itemTitle),
          amountKgs: Number(x.amountKgs),
          method: x.method as PaymentMethod,
          status: x.status as PaymentStatus,
          provider: x.provider as Payment['provider'],
          stripeSessionId: typeof x.stripeSessionId === 'string' ? x.stripeSessionId : undefined,
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const attendance: AttendanceRecord[] = aSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          userUid: String(x.userUid),
          userName: String(x.userName),
          sourceType: x.sourceType as AttendanceRecord['sourceType'],
          sourceId: String(x.sourceId),
          title: String(x.title),
          date: String(x.date),
          checkInTime: String(x.checkInTime),
          status: x.status as AttendanceRecord['status'],
          markedBy: String(x.markedBy),
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const notifications: NotificationItem[] = nSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          userUid: String(x.userUid),
          title: String(x.title),
          message: String(x.message),
          type: x.type as NotificationItem['type'],
          isRead: Boolean(x.isRead),
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    let roleRequest: RoleRequest | null = null;
    if (reqSnap && reqSnap.exists()) {
      const rx = reqSnap.data();
      roleRequest = {
        uid: String(rx.uid),
        fullName: String(rx.fullName),
        email: String(rx.email),
        phone: String(rx.phone || ''),
        requestedRole: rx.requestedRole,
        trainerLinkMode: rx.trainerLinkMode,
        existingTrainerId: typeof rx.existingTrainerId === 'number' ? rx.existingTrainerId : undefined,
        newTrainerDraft:
          rx.newTrainerSpec
            ? {
                specialization: String(rx.newTrainerSpec),
                sportSlugs: Array.isArray(rx.newTrainerSports) ? rx.newTrainerSports : ['fitness'],
                experienceYears: Number(rx.newTrainerExperience ?? 1),
                hourlyPersonalRateKgs: Number(rx.newTrainerRate ?? 1500),
                workingDays: Array.isArray(rx.newTrainerDays) ? rx.newTrainerDays : ['Пн', 'Ср', 'Пт'],
                bio: String(rx.newTrainerBio || ''),
              }
            : undefined,
        status: rx.status,
        reviewedByUid: typeof rx.reviewedByUid === 'string' ? rx.reviewedByUid : undefined,
        createdAt: tsToIso(rx.createdAt),
        updatedAt: tsToIso(rx.updatedAt),
      };
    }

    return { bookings, enrollments, memberships, payments, attendance, notifications, roleRequest };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'account_overview');
  }
}

// ---------- BOOKINGS (ATOMIC FIRESTORE TRANSACTION) ----------

export async function createBookingInFirestore(params: {
  user: User;
  facility: Facility;
  facilities: Facility[];
  trainingSessions: TrainingSession[];
  activeMembership: UserMembership | null;
  promotions: Promotion[];
  date: string;
  startTime: string;
  durationMinutes: number;
  participantsCount: number;
  paymentMethod: 'qr_code' | 'stripe_card' | 'cash_reception';
  notes?: string;
  promoCode?: string;
}): Promise<{ booking: Booking; payment: Payment }> {
  const uid = params.user.uid || String(params.user.id);
  const { facility, date, startTime, durationMinutes } = params;

  if (durationMinutes < 60 || durationMinutes > 240 || durationMinutes % 30 !== 0) {
    throw new Error('Длительность должна быть от 60 до 240 минут с шагом 30 мин.');
  }

  const startMin = timeToMinutes(startTime);
  const endMin = startMin + durationMinutes;
  if (startMin < facility.openHour * 60 || endMin > facility.closeHour * 60) {
    throw new Error(
      `Объект работает с ${String(facility.openHour).padStart(2, '0')}:00 до ${String(facility.closeHour).padStart(2, '0')}:00.`
    );
  }

  // Check group training overlap first
  const sessionConflict = params.trainingSessions.find(
    (s) =>
      s.facilityId === facility.id &&
      s.date === date &&
      s.status === 'scheduled' &&
      startMin < timeToMinutes(s.endTime) &&
      endMin > timeToMinutes(s.startTime)
  );
  if (sessionConflict) {
    const alts = await findAlternativeSlotsFromFirestore(
      params.facilities,
      facility,
      date,
      durationMinutes,
      params.trainingSessions
    );
    throw new BookingConflictError(
      `В это время проходит групповая тренировка «${sessionConflict.title}».`,
      alts
    );
  }

  // Compute pricing
  const basePriceKgs = Math.round((facility.hourlyRateKgs * durationMinutes) / 60);
  const plan = params.activeMembership
    ? INITIAL_MEMBERSHIPS.find((m) => m.code === params.activeMembership?.planCode)
    : undefined;
  let discountPercent = plan?.bookingDiscountPercent ?? 0;
  if (params.promoCode?.trim()) {
    const promo = params.promotions.find(
      (p) => p.isActive && p.code.toUpperCase() === params.promoCode!.trim().toUpperCase()
    );
    if (promo && promo.discountPercent > discountPercent) {
      discountPercent = promo.discountPercent;
    }
  }
  const discountKgs = Math.round((basePriceKgs * discountPercent) / 100);
  const totalPriceKgs = Math.max(0, basePriceKgs - discountKgs);

  const coveredHours = computeCoveredHours(startTime, durationMinutes);
  const bookingId = makeId('bk');
  const paymentId = makeId('pay');
  const notifId = makeId('notif');
  const auditId = makeId('aud');
  const code = `AR-${String(Date.now()).slice(-5)}`;
  const endTime = minutesToTime(endMin);
  const participants = Math.min(facility.capacity, Math.max(1, params.participantsCount));
  const safeNotes = clampStr(params.notes, 400);

  try {
    await runTransaction(db, async (tx) => {
      const slotRefs = coveredHours.map((h) => {
        const slotKey = `${facility.id}_${date}_${h}`;
        return { hour: h, slotKey, ref: doc(db, 'booking_slots', slotKey) };
      });

      const slotSnaps = await Promise.all(slotRefs.map((s) => tx.get(s.ref)));
      const busy = slotSnaps.find((snap) => snap.exists() && snap.data().status === 'active');
      if (busy) {
        throw new Error('SLOT_CONFLICT');
      }

      const bookingPayload: Record<string, unknown> = {
        id: bookingId,
        code,
        userUid: uid,
        userName: clampStr(params.user.fullName, 120, 'Клиент'),
        userPhone: clampStr(params.user.phone || '+996', 40),
        facilityId: facility.id,
        facilityName: clampStr(facility.name, 160),
        date,
        startTime,
        durationMinutes,
        endTime,
        participantsCount: participants,
        basePriceKgs,
        discountKgs,
        totalPriceKgs,
        status: 'pending',
        paymentMethod: params.paymentMethod,
        paymentStatus: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safeNotes) bookingPayload.notes = safeNotes;

      tx.set(doc(db, 'bookings', bookingId), bookingPayload);

      slotRefs.forEach((s, idx) => {
        const snap = slotSnaps[idx];
        if (snap.exists()) {
          tx.update(s.ref, {
            bookingId,
            userUid: uid,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(s.ref, {
            slotKey: s.slotKey,
            facilityId: facility.id,
            date,
            hour: s.hour,
            bookingId,
            userUid: uid,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });

      tx.set(doc(db, 'payments', paymentId), {
        id: paymentId,
        reference: `PAY-${code}`,
        userUid: uid,
        userName: clampStr(params.user.fullName, 120),
        kind: 'booking',
        relatedRecordId: bookingId,
        itemTitle: clampStr(`Бронь ${code} · ${facility.name}`, 200),
        amountKgs: totalPriceKgs,
        method: params.paymentMethod,
        status: 'pending',
        provider:
          params.paymentMethod === 'qr_code'
            ? 'qr_code'
            : params.paymentMethod === 'stripe_card'
              ? 'stripe'
              : 'reception',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userUid: uid,
        title: `Заявка ${code} создана`,
        message: clampStr(
          `${facility.name} · ${date} в ${startTime} (${durationMinutes} мин).`,
          500
        ),
        type: 'booking',
        isRead: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'audit_logs', auditId), {
        id: auditId,
        actorUid: uid,
        actorName: clampStr(params.user.fullName, 120),
        actorRole: params.user.role,
        action: 'CREATE_BOOKING',
        entityType: 'booking',
        entityId: code,
        details: clampStr(`Бронь ${facility.name} (${date} ${startTime}–${endTime})`, 500),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'SLOT_CONFLICT') {
      const alts = await findAlternativeSlotsFromFirestore(
        params.facilities,
        facility,
        date,
        durationMinutes,
        params.trainingSessions
      );
      throw new BookingConflictError(
        `Выбранное время пересекается с существующей бронью на ${date}.`,
        alts
      );
    }
    handleFirestoreError(err, OperationType.WRITE, `bookings/${bookingId}`);
  }

  return {
    booking: {
      id: bookingId,
      code,
      userUid: uid,
      userName: params.user.fullName,
      userPhone: params.user.phone,
      facilityId: facility.id,
      facilityName: facility.name,
      date,
      startTime,
      durationMinutes,
      endTime,
      participantsCount: participants,
      basePriceKgs,
      discountKgs,
      totalPriceKgs,
      status: 'pending',
      paymentMethod: params.paymentMethod,
      paymentStatus: 'pending',
      notes: safeNotes || undefined,
      createdAt: new Date().toISOString(),
    },
    payment: {
      id: paymentId,
      reference: `PAY-${code}`,
      userUid: uid,
      userName: params.user.fullName,
      kind: 'booking',
      relatedRecordId: bookingId,
      itemTitle: `Бронь ${code} · ${facility.name}`,
      amountKgs: totalPriceKgs,
      method: params.paymentMethod,
      status: 'pending',
      provider:
        params.paymentMethod === 'qr_code'
          ? 'qr_code'
          : params.paymentMethod === 'stripe_card'
            ? 'stripe'
            : 'reception',
      createdAt: new Date().toISOString(),
    },
  };
}

export async function cancelBookingInFirestore(booking: Booking, actor: User): Promise<void> {
  const bookingId = String(booking.id);
  const coveredHours = computeCoveredHours(booking.startTime, booking.durationMinutes);
  const nextPayStatus: PaymentStatus = booking.paymentStatus === 'paid' ? 'refunded' : 'pending';

  try {
    await runTransaction(db, async (tx) => {
      const bookingRef = doc(db, 'bookings', bookingId);
      const bSnap = await tx.get(bookingRef);
      if (!bSnap.exists()) throw new Error('Бронирование не найдено.');

      const slotRefs = coveredHours.map((h) =>
        doc(db, 'booking_slots', `${booking.facilityId}_${booking.date}_${h}`)
      );
      const slotSnaps = await Promise.all(slotRefs.map((r) => tx.get(r)));

      tx.update(bookingRef, {
        status: 'cancelled',
        paymentStatus: nextPayStatus,
        updatedAt: serverTimestamp(),
      });

      slotSnaps.forEach((snap, idx) => {
        if (
          snap.exists() &&
          snap.data().status === 'active' &&
          snap.data().bookingId === bookingId
        ) {
          tx.update(slotRefs[idx], {
            status: 'released',
            updatedAt: serverTimestamp(),
          });
        }
      });

      const notifId = makeId('notif');
      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userUid: booking.userUid || String(actor.id),
        title: `Бронь ${booking.code} отменена`,
        message: clampStr(`${booking.facilityName} · ${booking.date} в ${booking.startTime}`, 500),
        type: 'booking',
        isRead: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (isPermissionOrSystemError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `bookings/${bookingId}`);
    }
    throw err;
  }
}

// ---------- TRAINING ENROLLMENTS ----------

export async function enrollTrainingInFirestore(params: {
  user: User;
  session: TrainingSession;
  paymentMode: 'membership' | 'qr_code' | 'stripe_card' | 'cash_reception';
  activeMembership: UserMembership | null;
}): Promise<{ enrollmentId: string; paymentId?: string }> {
  const uid = params.user.uid || String(params.user.id);
  const enrollmentId = `${params.session.id}_${uid}`;
  const paymentId = makeId('pay');

  if (params.paymentMode === 'membership') {
    if (!params.activeMembership || params.activeMembership.status !== 'active') {
      throw new Error('У вас нет активного абонемента. Выберите онлайн-оплату или оплату на ресепшн.');
    }
    if (
      typeof params.activeMembership.remainingSessions === 'number' &&
      params.activeMembership.remainingSessions <= 0
    ) {
      throw new Error('Лимит групповых занятий по абонементу исчерпан.');
    }
  }

  try {
    await runTransaction(db, async (tx) => {
      const enrRef = doc(db, 'training_enrollments', enrollmentId);
      const enrSnap = await tx.get(enrRef);
      if (enrSnap.exists() && enrSnap.data().status === 'enrolled') {
        throw new Error('ALREADY_ENROLLED');
      }

      const sessRef = doc(db, 'training_sessions', String(params.session.id));
      const sessSnap = await tx.get(sessRef);
      let memSnap = null;
      const memRef = params.activeMembership
        ? doc(db, 'user_memberships', String(params.activeMembership.id))
        : null;
      if (params.paymentMode === 'membership' && memRef) {
        memSnap = await tx.get(memRef);
      }

      if (sessSnap.exists()) {
        const sData = sessSnap.data();
        if (Number(sData.enrolledCount || 0) >= Number(sData.capacity || 0)) {
          throw new Error('NO_SPOTS');
        }
        tx.update(sessRef, {
          enrolledCount: Number(sData.enrolledCount || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }

      if (
        params.paymentMode === 'membership' &&
        memRef &&
        memSnap?.exists() &&
        !memSnap.data().isUnlimitedSessions
      ) {
        const currentLeft = Number(memSnap.data().remainingSessions || 0);
        if (currentLeft <= 0) throw new Error('NO_QUOTA');
        tx.update(memRef, {
          remainingSessions: currentLeft - 1,
          updatedAt: serverTimestamp(),
        });
      }

      if (enrSnap.exists()) {
        tx.update(enrRef, {
          status: 'enrolled',
          paymentMode: params.paymentMode,
          paymentStatus: params.paymentMode === 'membership' ? 'paid' : 'pending',
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(enrRef, {
          id: enrollmentId,
          sessionId: params.session.id,
          sessionTitle: clampStr(params.session.title, 160),
          userUid: uid,
          userName: clampStr(params.user.fullName, 120),
          status: 'enrolled',
          paymentMode: params.paymentMode,
          paymentStatus: params.paymentMode === 'membership' ? 'paid' : 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (params.paymentMode !== 'membership') {
        tx.set(doc(db, 'payments', paymentId), {
          id: paymentId,
          reference: `TR-${String(Date.now()).slice(-6)}`,
          userUid: uid,
          userName: clampStr(params.user.fullName, 120),
          kind: 'training',
          relatedRecordId: enrollmentId,
          itemTitle: clampStr(`Тренировка: ${params.session.title}`, 200),
          amountKgs: params.session.priceKgs,
          method: params.paymentMode,
          status: 'pending',
          provider:
            params.paymentMode === 'qr_code'
              ? 'qr_code'
              : params.paymentMode === 'stripe_card'
                ? 'stripe'
                : 'reception',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const notifId = makeId('notif');
      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userUid: uid,
        title: 'Запись на тренировку оформлена',
        message: clampStr(`${params.session.title} · ${params.session.date} в ${params.session.startTime}`, 500),
        type: 'training',
        isRead: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'ALREADY_ENROLLED') throw new Error('Вы уже записаны на эту тренировку.');
      if (err.message === 'NO_SPOTS') throw new Error('Свободных мест на эту тренировку не осталось.');
      if (err.message === 'NO_QUOTA') throw new Error('Лимит групповых занятий по абонементу исчерпан.');
    }
    handleFirestoreError(err, OperationType.WRITE, `training_enrollments/${enrollmentId}`);
  }

  return {
    enrollmentId,
    paymentId: params.paymentMode === 'membership' ? undefined : paymentId,
  };
}

export async function cancelTrainingEnrollmentInFirestore(
  user: User,
  sessionId: number,
  activeMembership: UserMembership | null
): Promise<void> {
  const uid = user.uid || String(user.id);
  const enrollmentId = `${sessionId}_${uid}`;
  try {
    await runTransaction(db, async (tx) => {
      const enrRef = doc(db, 'training_enrollments', enrollmentId);
      const enrSnap = await tx.get(enrRef);
      if (!enrSnap.exists() || enrSnap.data().status !== 'enrolled') {
        throw new Error('Активная запись не найдена.');
      }

      const sessRef = doc(db, 'training_sessions', String(sessionId));
      const sessSnap = await tx.get(sessRef);
      const memRef = activeMembership
        ? doc(db, 'user_memberships', String(activeMembership.id))
        : null;
      const memSnap = memRef ? await tx.get(memRef) : null;

      tx.update(enrRef, {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });

      if (sessSnap.exists() && Number(sessSnap.data().enrolledCount || 0) > 0) {
        tx.update(sessRef, {
          enrolledCount: Number(sessSnap.data().enrolledCount) - 1,
          updatedAt: serverTimestamp(),
        });
      }

      if (
        enrSnap.data().paymentMode === 'membership' &&
        memRef &&
        memSnap?.exists() &&
        !memSnap.data().isUnlimitedSessions
      ) {
        tx.update(memRef, {
          remainingSessions: Number(memSnap.data().remainingSessions || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (isPermissionOrSystemError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `training_enrollments/${enrollmentId}`);
    }
    throw err;
  }
}

// ---------- MEMBERSHIPS ----------

export async function createPendingMembershipInFirestore(params: {
  user: User;
  planCode: MembershipTierCode;
  paymentMethod: 'qr_code' | 'stripe_card' | 'cash_reception';
}): Promise<{ membershipId: string; paymentId: string; planName: string; priceKgs: number }> {
  const plan = INITIAL_MEMBERSHIPS.find((p) => p.code === params.planCode);
  if (!plan) throw new Error('Тариф не найден.');

  const uid = params.user.uid || String(params.user.id);
  const membershipId = makeId('mem');
  const paymentId = makeId('pay');
  const isUnlimited = plan.includedGroupSessions === 'unlimited';
  const remaining = isUnlimited ? 0 : Number(plan.includedGroupSessions);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'user_memberships', membershipId), {
      id: membershipId,
      userUid: uid,
      planCode: plan.code,
      planName: plan.name,
      startDate: getOffsetDate(0),
      endDate: getOffsetDate(plan.durationDays),
      remainingSessions: remaining,
      isUnlimitedSessions: isUnlimited,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'payments', paymentId), {
      id: paymentId,
      reference: `MEM-${String(Date.now()).slice(-6)}`,
      userUid: uid,
      userName: clampStr(params.user.fullName, 120),
      kind: 'membership',
      relatedRecordId: membershipId,
      itemTitle: clampStr(`Абонемент ${plan.name} (${plan.durationDays} дн.)`, 200),
      amountKgs: plan.priceKgs,
      method: params.paymentMethod,
      status: 'pending',
      provider:
        params.paymentMethod === 'qr_code'
          ? 'qr_code'
          : params.paymentMethod === 'stripe_card'
            ? 'stripe'
            : 'reception',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userUid: uid,
      title: `Счёт на абонемент ${plan.name}`,
      message:
        params.paymentMethod === 'qr_code'
          ? 'Отсканируйте QR-код ELQR (MBank) для оплаты и подтвердите перевод.'
          : params.paymentMethod === 'stripe_card'
            ? 'Ожидается подтверждение оплаты в Stripe Checkout.'
            : 'Заявка оформлена. Оплатите абонемент на стойке ресепшн для активации.',
      type: 'membership',
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `user_memberships/${membershipId}`);
  }

  return { membershipId, paymentId, planName: plan.name, priceKgs: plan.priceKgs };
}

// ---------- CONFIRM VERIFIED STRIPE PAYMENT IN FIRESTORE ----------

export async function markStripePaymentVerifiedInFirestore(params: {
  uid: string;
  kind: 'booking' | 'membership' | 'training';
  relatedRecordId: string;
  paymentId?: string;
  stripeSessionId: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (params.kind === 'booking') {
      batch.update(doc(db, 'bookings', params.relatedRecordId), {
        status: 'confirmed',
        paymentStatus: 'paid',
        stripeSessionId: params.stripeSessionId,
        updatedAt: serverTimestamp(),
      });
    } else if (params.kind === 'membership') {
      // Expire existing active memberships if any
      const activeSnap = await getDocs(
        query(
          collection(db, 'user_memberships'),
          where('userUid', '==', params.uid),
          where('status', '==', 'active'),
          limit(5)
        )
      );
      activeSnap.forEach((d) => {
        if (d.id !== params.relatedRecordId) {
          batch.update(d.ref, { status: 'expired', updatedAt: serverTimestamp() });
        }
      });
      batch.update(doc(db, 'user_memberships', params.relatedRecordId), {
        status: 'active',
        stripeSessionId: params.stripeSessionId,
        updatedAt: serverTimestamp(),
      });
    } else if (params.kind === 'training') {
      batch.update(doc(db, 'training_enrollments', params.relatedRecordId), {
        paymentStatus: 'paid',
        stripeSessionId: params.stripeSessionId,
        updatedAt: serverTimestamp(),
      });
    }

    if (params.paymentId) {
      batch.update(doc(db, 'payments', params.paymentId), {
        status: 'paid',
        stripeSessionId: params.stripeSessionId,
        updatedAt: serverTimestamp(),
      });
    } else {
      const pSnap = await getDocs(
        query(
          collection(db, 'payments'),
          where('userUid', '==', params.uid),
          where('relatedRecordId', '==', params.relatedRecordId),
          limit(2)
        )
      );
      pSnap.forEach((d) => {
        if (d.data().status === 'pending') {
          batch.update(d.ref, {
            status: 'paid',
            stripeSessionId: params.stripeSessionId,
            updatedAt: serverTimestamp(),
          });
        }
      });
    }

    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userUid: params.uid,
      title: 'Оплата через Stripe подтверждена',
      message: 'Платёж успешно прошёл, статус услуги обновлён.',
      type: params.kind === 'training' ? 'training' : params.kind === 'membership' ? 'membership' : 'booking',
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stripe_confirm/${params.relatedRecordId}`);
  }
}

export async function submitQrPaymentConfirmationInFirestore(params: {
  uid: string;
  kind: 'booking' | 'membership' | 'training';
  title: string;
  amountKgs: number;
  note?: string;
}): Promise<void> {
  const notifId = makeId('notif');
  try {
    const noteSuffix = params.note ? ` Комментарий: ${params.note}.` : '';
    await setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      userUid: params.uid,
      title: 'Оплата по QR-коду отправлена на проверку',
      message: clampStr(
        `${params.title} (${Math.round(params.amountKgs)} сом) — перевод ELQR зафиксирован и ожидает подтверждения администратором.${noteSuffix}`,
        500
      ),
      type: params.kind === 'training' ? 'training' : params.kind === 'membership' ? 'membership' : 'booking',
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${notifId}`);
  }
}

export async function confirmQrPaymentInFirestore(
  payment: Payment,
  actor: User
): Promise<void> {
  const paymentId = String(payment.id);
  const relatedId = String(payment.relatedRecordId || '');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'payments', paymentId), {
      status: 'paid',
      updatedAt: serverTimestamp(),
    });

    if (relatedId) {
      if (payment.kind === 'booking') {
        batch.update(doc(db, 'bookings', relatedId), {
          status: 'confirmed',
          paymentStatus: 'paid',
          updatedAt: serverTimestamp(),
        });
      } else if (payment.kind === 'membership') {
        if (payment.userUid) {
          const activeSnap = await getDocs(
            query(
              collection(db, 'user_memberships'),
              where('userUid', '==', payment.userUid),
              where('status', '==', 'active'),
              limit(5)
            )
          );
          activeSnap.forEach((d) => {
            if (d.id !== relatedId) {
              batch.update(d.ref, { status: 'expired', updatedAt: serverTimestamp() });
            }
          });
        }
        batch.update(doc(db, 'user_memberships', relatedId), {
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      } else if (payment.kind === 'training') {
        batch.update(doc(db, 'training_enrollments', relatedId), {
          paymentStatus: 'paid',
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (payment.userUid) {
      const notifId = makeId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userUid: payment.userUid,
        title: 'Оплата по QR-коду подтверждена',
        message: clampStr(`${payment.itemTitle} — оплата подтверждена администратором.`, 500),
        type:
          payment.kind === 'training'
            ? 'training'
            : payment.kind === 'membership'
              ? 'membership'
              : 'booking',
        isRead: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const audId = makeId('aud');
    batch.set(doc(db, 'audit_logs', audId), {
      id: audId,
      actorUid: actor.uid || String(actor.id),
      actorName: clampStr(actor.fullName, 120),
      actorRole: actor.role,
      action: 'CONFIRM_QR_PAYMENT',
      entityType: 'payment',
      entityId: payment.reference || paymentId,
      details: clampStr(`Подтверждена QR-оплата: ${payment.itemTitle} (${payment.amountKgs} сом)`, 500),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${paymentId}`);
  }
}

// ---------- PUBLIC & COMMUNITY WRITES ----------

export async function createReviewInFirestore(
  user: User,
  payload: { targetType: 'complex' | 'trainer' | 'facility'; targetName: string; rating: number; comment: string }
): Promise<Review> {
  const uid = user.uid || String(user.id);
  const id = makeId('rev');
  const createdDate = new Date().toISOString().slice(0, 10);
  const comment = clampStr(payload.comment, 1000);
  if (comment.length < 8) {
    throw new Error('Отзыв должен содержать минимум 8 символов.');
  }

  try {
    await setDoc(doc(db, 'reviews', id), {
      id,
      userUid: uid,
      authorName: clampStr(user.fullName, 120),
      targetType: payload.targetType,
      targetName: clampStr(payload.targetName, 160),
      rating: Math.min(5, Math.max(1, Math.round(payload.rating))),
      comment,
      status: 'published',
      createdDate,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviews/${id}`);
  }

  return {
    id,
    userUid: uid,
    authorName: user.fullName,
    targetType: payload.targetType,
    targetName: payload.targetName,
    rating: Math.round(payload.rating),
    comment,
    status: 'published',
    createdAt: createdDate,
  };
}

export async function submitContactToFirestore(payload: {
  name: string;
  phone: string;
  email: string;
  topic: string;
  message: string;
}): Promise<ContactMessage> {
  const id = makeId('msg');
  const name = clampStr(payload.name, 120);
  const phone = clampStr(payload.phone, 40);
  const message = clampStr(payload.message, 2000);
  if (name.length < 2 || phone.length < 6 || message.length < 5) {
    throw new Error('Заполните имя, телефон и текст обращения.');
  }

  try {
    await setDoc(doc(db, 'contact_messages', id), {
      id,
      name,
      phone,
      email: clampStr(payload.email, 160),
      topic: clampStr(payload.topic || 'Общий вопрос', 120),
      message,
      status: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `contact_messages/${id}`);
  }

  return {
    id,
    name,
    phone,
    email: payload.email,
    topic: payload.topic,
    message,
    status: 'new',
    createdAt: new Date().toISOString(),
  };
}

export async function markNotificationReadInFirestore(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), {
      isRead: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

// ---------- STAFF & ADMIN WORKSPACE ----------

export async function loadAdminAndStaffData(role: RoleCode) {
  const canViewBookings = ['reception', 'manager', 'admin', 'super_admin'].includes(role);
  const canViewPayments = ['reception', 'manager', 'admin', 'super_admin'].includes(role);
  const canManageUsers = ['admin', 'super_admin'].includes(role);
  const canManageContent = ['manager', 'admin', 'super_admin'].includes(role);
  const canViewAudit = ['admin', 'super_admin'].includes(role);
  const canManageSettings = ['admin', 'super_admin'].includes(role);

  const isAdminRole = ['admin', 'super_admin'].includes(role);
  const [
    usersSnap,
    bookingsSnap,
    paymentsSnap,
    membershipsSnap,
    attendanceSnap,
    enrollmentsSnap,
    reviewsSnap,
    contactsSnap,
    promotionsSnap,
    auditSnap,
    roleRequestsSnap,
    staffInvitesSnap,
  ] = await Promise.all([
    getDocs(query(collection(db, 'users'), limit(200))).catch(() => null),
    canViewBookings ? getDocs(query(collection(db, 'bookings'), limit(100))).catch(() => null) : Promise.resolve(null),
    canViewPayments ? getDocs(query(collection(db, 'payments'), limit(100))).catch(() => null) : Promise.resolve(null),
    canViewPayments ? getDocs(query(collection(db, 'user_memberships'), limit(100))).catch(() => null) : Promise.resolve(null),
    getDocs(query(collection(db, 'attendance'), limit(100))).catch(() => null),
    getDocs(query(collection(db, 'training_enrollments'), limit(100))).catch(() => null),
    canManageContent ? getDocs(query(collection(db, 'reviews'), limit(80))).catch(() => null) : Promise.resolve(null),
    canManageContent ? getDocs(query(collection(db, 'contact_messages'), limit(80))).catch(() => null) : Promise.resolve(null),
    canManageContent ? getDocs(query(collection(db, 'promotions'), limit(50))).catch(() => null) : Promise.resolve(null),
    canViewAudit ? getDocs(query(collection(db, 'audit_logs'), limit(80))).catch(() => null) : Promise.resolve(null),
    isAdminRole ? getDocs(query(collection(db, 'role_requests'), limit(60))).catch(() => null) : Promise.resolve(null),
    isAdminRole ? getDocs(query(collection(db, 'staff_invites'), limit(40))).catch(() => null) : Promise.resolve(null),
  ]);

  const users: User[] = usersSnap
    ? usersSnap.docs.map((d) => {
        const x = d.data();
        return {
          id: d.id,
          uid: d.id,
          fullName: String(x.fullName),
          email: String(x.email),
          phone: String(x.phone || ''),
          role: (x.role as RoleCode) || 'client',
          avatarInitials: String(x.avatarInitials || 'АС'),
          isActive: x.isActive !== false,
          trainerId: typeof x.trainerId === 'number' ? x.trainerId : undefined,
          preferredSportSlug:
            typeof x.preferredSportSlug === 'string' ? x.preferredSportSlug : undefined,
          createdAt: tsToIso(x.createdAt),
        };
      })
    : [];

  const bookings: Booking[] = bookingsSnap
    ? bookingsSnap.docs
        .map((d) => {
          const x = d.data();
          return {
            id: d.id,
            code: String(x.code),
            userUid: String(x.userUid),
            userName: String(x.userName),
            userPhone: String(x.userPhone),
            facilityId: Number(x.facilityId),
            facilityName: String(x.facilityName),
            date: String(x.date),
            startTime: String(x.startTime),
            durationMinutes: Number(x.durationMinutes),
            endTime: String(x.endTime),
            participantsCount: Number(x.participantsCount),
            basePriceKgs: Number(x.basePriceKgs),
            discountKgs: Number(x.discountKgs),
            totalPriceKgs: Number(x.totalPriceKgs),
            status: x.status as BookingStatus,
            paymentMethod: x.paymentMethod as PaymentMethod,
            paymentStatus: x.paymentStatus as PaymentStatus,
            createdAt: tsToIso(x.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  const payments: Payment[] = paymentsSnap
    ? paymentsSnap.docs
        .map((d) => {
          const x = d.data();
          return {
            id: d.id,
            reference: String(x.reference),
            userUid: String(x.userUid),
            userName: String(x.userName),
            kind: x.kind as Payment['kind'],
            relatedRecordId: String(x.relatedRecordId || ''),
            itemTitle: String(x.itemTitle),
            amountKgs: Number(x.amountKgs),
            method: x.method as PaymentMethod,
            status: x.status as PaymentStatus,
            provider: x.provider as Payment['provider'],
            createdAt: tsToIso(x.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  const userMemberships: UserMembership[] = membershipsSnap
    ? membershipsSnap.docs.map((d) => {
        const x = d.data();
        return {
          id: d.id,
          userUid: String(x.userUid),
          planCode: x.planCode as MembershipTierCode,
          planName: String(x.planName),
          startDate: String(x.startDate),
          endDate: String(x.endDate),
          remainingSessions: x.isUnlimitedSessions ? ('unlimited' as const) : Number(x.remainingSessions ?? 0),
          status: x.status as UserMembership['status'],
        };
      })
    : [];

  const attendance: AttendanceRecord[] = attendanceSnap
    ? attendanceSnap.docs
        .map((d) => {
          const x = d.data();
          return {
            id: d.id,
            userUid: String(x.userUid),
            userName: String(x.userName),
            sourceType: x.sourceType as AttendanceRecord['sourceType'],
            sourceId: String(x.sourceId),
            title: String(x.title),
            date: String(x.date),
            checkInTime: String(x.checkInTime),
            status: x.status as AttendanceRecord['status'],
            markedBy: String(x.markedBy),
          };
        })
        .sort((a, b) => b.date.localeCompare(a.date))
    : [];

  const enrollments: TrainingEnrollment[] = enrollmentsSnap
    ? enrollmentsSnap.docs.map((d) => {
        const x = d.data();
        return {
          id: d.id,
          sessionId: Number(x.sessionId),
          sessionTitle: String(x.sessionTitle || ''),
          userUid: String(x.userUid),
          userName: String(x.userName || ''),
          status: x.status as TrainingEnrollment['status'],
          paymentMode: x.paymentMode as TrainingEnrollment['paymentMode'],
          paymentStatus: x.paymentStatus as PaymentStatus,
          createdAt: tsToIso(x.createdAt),
        };
      })
    : [];

  const reviews: Review[] = reviewsSnap
    ? reviewsSnap.docs.map((d) => {
        const x = d.data();
        return {
          id: d.id,
          userUid: String(x.userUid),
          authorName: String(x.authorName),
          targetType: x.targetType,
          targetName: String(x.targetName),
          rating: Number(x.rating),
          comment: String(x.comment),
          status: x.status,
          createdAt: String(x.createdDate || tsToIso(x.createdAt).slice(0, 10)),
        };
      })
    : [];

  const contacts: ContactMessage[] = contactsSnap
    ? contactsSnap.docs.map((d) => {
        const x = d.data();
        return {
          id: d.id,
          name: String(x.name),
          phone: String(x.phone),
          email: String(x.email || ''),
          topic: String(x.topic),
          message: String(x.message),
          status: x.status,
          createdAt: tsToIso(x.createdAt),
        };
      })
    : [];

  const promotions: Promotion[] = promotionsSnap
    ? promotionsSnap.docs.map((d) => {
        const x = d.data();
        return {
          id: Number(x.id),
          code: String(x.code),
          title: String(x.title),
          description: String(x.description),
          discountPercent: Number(x.discountPercent),
          validUntil: String(x.validUntil),
          isActive: Boolean(x.isActive),
        };
      })
    : [];

  const auditLogs: AuditLog[] = auditSnap
    ? auditSnap.docs
        .map((d) => {
          const x = d.data();
          return {
            id: d.id,
            actorUid: String(x.actorUid),
            actorName: String(x.actorName),
            actorRole: x.actorRole as RoleCode,
            action: String(x.action),
            entityType: String(x.entityType),
            entityId: String(x.entityId),
            details: String(x.details),
            createdAt: tsToIso(x.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  const roleRequests: RoleRequest[] = roleRequestsSnap
    ? roleRequestsSnap.docs
        .map((d) => {
          const rx = d.data();
          return {
            uid: String(rx.uid || d.id),
            fullName: String(rx.fullName),
            email: String(rx.email),
            phone: String(rx.phone || ''),
            requestedRole: rx.requestedRole,
            trainerLinkMode: rx.trainerLinkMode,
            existingTrainerId:
              typeof rx.existingTrainerId === 'number' ? rx.existingTrainerId : undefined,
            newTrainerDraft: rx.newTrainerSpec
              ? {
                  specialization: String(rx.newTrainerSpec),
                  sportSlugs: Array.isArray(rx.newTrainerSports)
                    ? rx.newTrainerSports
                    : ['fitness'],
                  experienceYears: Number(rx.newTrainerExperience ?? 1),
                  hourlyPersonalRateKgs: Number(rx.newTrainerRate ?? 1500),
                  workingDays: Array.isArray(rx.newTrainerDays)
                    ? rx.newTrainerDays
                    : ['Пн', 'Ср', 'Пт'],
                  bio: String(rx.newTrainerBio || ''),
                }
              : undefined,
            status: rx.status,
            reviewedByUid: typeof rx.reviewedByUid === 'string' ? rx.reviewedByUid : undefined,
            createdAt: tsToIso(rx.createdAt),
            updatedAt: tsToIso(rx.updatedAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  const staffInvites: StaffInvite[] = staffInvitesSnap
    ? staffInvitesSnap.docs
        .map((d) => {
          const ix = d.data();
          return {
            codeHash: String(ix.codeHash || d.id),
            codePreview: String(ix.codePreview),
            role: ix.role,
            maxUses: Number(ix.maxUses ?? 1),
            usedCount: Number(ix.usedCount ?? 0),
            isActive: Boolean(ix.isActive),
            createdByUid: String(ix.createdByUid),
            createdAt: tsToIso(ix.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  return {
    users,
    bookings,
    payments,
    userMemberships,
    attendance,
    enrollments,
    reviews,
    contacts,
    promotions,
    auditLogs,
    roleRequests,
    staffInvites,
    permissions: {
      canViewPayments,
      canManageUsers,
      canManageSettings,
      canViewAuditLogs: canViewAudit,
      canManageCatalog: ['manager', 'admin', 'super_admin'].includes(role),
      canManageContent,
      canManageBookings: canViewBookings,
      canUseAdminAi: ['manager', 'admin', 'super_admin'].includes(role),
    },
  };
}

export async function updateBookingStatusInFirestore(
  booking: Booking,
  status: BookingStatus,
  actor: User
): Promise<void> {
  const id = String(booking.id);
  try {
    const nextPayStatus: PaymentStatus =
      status === 'confirmed' && booking.paymentStatus === 'pending'
        ? 'paid'
        : booking.paymentStatus;

    await updateDoc(doc(db, 'bookings', id), {
      status,
      paymentStatus: nextPayStatus,
      updatedAt: serverTimestamp(),
    });

    // If cancelled, release slots & update payment if needed
    if (status === 'cancelled') {
      const covered = computeCoveredHours(booking.startTime, booking.durationMinutes);
      await Promise.all(
        covered.map((h) =>
          updateDoc(doc(db, 'booking_slots', `${booking.facilityId}_${booking.date}_${h}`), {
            status: 'released',
            updatedAt: serverTimestamp(),
          }).catch(() => undefined)
        )
      );
    }

    // If reception marks booking paid, mark linked payment paid
    if (status === 'confirmed' && booking.paymentStatus === 'pending') {
      const pSnap = await getDocs(
        query(collection(db, 'payments'), where('relatedRecordId', '==', id), limit(2))
      );
      await Promise.all(
        pSnap.docs.map((d) =>
          updateDoc(d.ref, { status: 'paid', updatedAt: serverTimestamp() }).catch(() => undefined)
        )
      );
    }

    const audId = makeId('aud');
    await setDoc(doc(db, 'audit_logs', audId), {
      id: audId,
      actorUid: actor.uid || String(actor.id),
      actorName: clampStr(actor.fullName, 120),
      actorRole: actor.role,
      action: 'UPDATE_BOOKING_STATUS',
      entityType: 'booking',
      entityId: booking.code,
      details: `Статус изменён на ${status}`,
      createdAt: serverTimestamp(),
    }).catch(() => undefined);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bookings/${id}`);
  }
}

export async function markAttendanceInFirestore(
  actor: User,
  payload: {
    userUid: string;
    userName: string;
    sourceType: 'training' | 'booking' | 'membership_visit';
    sourceId: string | number;
    title: string;
    status: 'present' | 'absent' | 'late';
  }
): Promise<void> {
  const id = makeId('att');
  const now = new Date();
  try {
    await setDoc(doc(db, 'attendance', id), {
      id,
      userUid: payload.userUid,
      userName: clampStr(payload.userName, 120),
      sourceType: payload.sourceType,
      sourceId: String(payload.sourceId),
      title: clampStr(payload.title || 'Визит в комплекс', 160),
      date: now.toISOString().slice(0, 10),
      checkInTime: now.toTimeString().slice(0, 5),
      status: payload.status,
      markedBy: clampStr(actor.fullName, 120),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `attendance/${id}`);
  }
}

export async function createTrainingSessionInFirestore(payload: {
  title: string;
  sportSlug: string;
  trainerId: number;
  facilityId: number;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
  skillLevel: TrainingSession['skillLevel'];
  priceKgs: number;
  description: string;
}): Promise<void> {
  const id = Math.floor(1000 + Math.random() * 89000);
  try {
    await setDoc(doc(db, 'training_sessions', String(id)), {
      id,
      title: clampStr(payload.title, 160),
      sportSlug: clampStr(payload.sportSlug, 64),
      trainerId: payload.trainerId,
      facilityId: payload.facilityId,
      date: payload.date,
      startTime: payload.startTime,
      endTime: payload.endTime,
      capacity: Math.max(2, Math.min(200, payload.capacity)),
      enrolledCount: 0,
      skillLevel: payload.skillLevel,
      priceKgs: Math.max(0, payload.priceKgs),
      cancelHoursBefore: 3,
      description: clampStr(payload.description, 1000),
      status: 'scheduled',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `training_sessions/${id}`);
  }
}

export async function updateUserAccessInFirestore(
  targetUid: string,
  payload: { role?: RoleCode; isActive?: boolean; trainerId?: number },
  actor: User
): Promise<void> {
  try {
    const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (payload.role) patch.role = payload.role;
    if (typeof payload.isActive === 'boolean') patch.isActive = payload.isActive;
    if (typeof payload.trainerId === 'number' && payload.trainerId >= 1) {
      patch.trainerId = payload.trainerId;
    }
    await updateDoc(doc(db, 'users', targetUid), patch);

    if (payload.role === 'admin' || payload.role === 'super_admin') {
      await setDoc(doc(db, 'admins', targetUid), {
        uid: targetUid,
        grantedBy: actor.uid || String(actor.id),
        createdAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function createStaffInviteInFirestore(
  adminUser: User,
  payload: { role: 'trainer' | 'admin'; maxUses: number; customCode?: string }
): Promise<{ plainCode: string; invite: StaffInvite }> {
  const adminUid = adminUser.uid || String(adminUser.id);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let plainCode = (payload.customCode || '').trim().toUpperCase();
  if (plainCode.length < 6) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const suffix = Array.from(bytes)
      .map((b) => alphabet[b % alphabet.length])
      .join('');
    plainCode = `ARENA-${payload.role === 'trainer' ? 'TR' : 'AD'}-${suffix}`;
  }
  const codeHash = await hashInviteCode(plainCode);
  const prefix = plainCode.slice(0, Math.min(9, plainCode.length));
  const codePreview = `${prefix}••••`;
  const maxUses = Math.min(500, Math.max(1, Math.round(Number(payload.maxUses) || 1)));

  try {
    await setDoc(doc(db, 'staff_invites', codeHash), {
      codeHash,
      codePreview,
      role: payload.role,
      maxUses,
      usedCount: 0,
      isActive: true,
      createdByUid: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `staff_invites/${codeHash}`);
  }

  return {
    plainCode,
    invite: {
      codeHash,
      codePreview,
      role: payload.role,
      maxUses,
      usedCount: 0,
      isActive: true,
      createdByUid: adminUid,
      createdAt: new Date().toISOString(),
    },
  };
}

export async function toggleStaffInviteActiveInFirestore(
  codeHash: string,
  isActive: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'staff_invites', codeHash), {
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staff_invites/${codeHash}`);
  }
}

export async function processRoleRequestInFirestore(
  adminUser: User,
  req: RoleRequest,
  decision: 'approved' | 'rejected',
  overrideTrainerId?: number
): Promise<void> {
  const adminUid = adminUser.uid || String(adminUser.id);
  const batch = writeBatch(db);

  try {
    if (decision === 'rejected') {
      batch.update(doc(db, 'role_requests', req.uid), {
        status: 'rejected',
        reviewedByUid: adminUid,
        updatedAt: serverTimestamp(),
      });
      const notifId = makeId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userUid: req.uid,
        title: 'Заявка на роль отклонена',
        message: `Администратор отклонил запрос на роль «${
          req.requestedRole === 'trainer' ? 'Тренер' : 'Администратор'
        }». Обратитесь на ресепшн для уточнения.`,
        type: 'system',
        isRead: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return;
    }

    let linkedTrainerId: number | undefined = overrideTrainerId;
    if (req.requestedRole === 'trainer') {
      if (!linkedTrainerId && req.trainerLinkMode === 'new' && req.newTrainerDraft) {
        linkedTrainerId = Math.floor(100 + Math.random() * 89000);
        batch.set(
          doc(db, 'trainers', String(linkedTrainerId)),
          buildTrainerDocPayload({
            id: linkedTrainerId,
            ownerUid: req.uid,
            fullName: req.fullName,
            initials: makeInitials(req.fullName),
            draft: req.newTrainerDraft,
          })
        );
      } else if (!linkedTrainerId) {
        linkedTrainerId = Number(req.existingTrainerId) || 1;
      }
    }

    const userPatch: Record<string, unknown> = {
      role: req.requestedRole,
      updatedAt: serverTimestamp(),
    };
    if (linkedTrainerId) {
      userPatch.trainerId = linkedTrainerId;
    }
    batch.update(doc(db, 'users', req.uid), userPatch);

    if (req.requestedRole === 'admin') {
      batch.set(doc(db, 'admins', req.uid), {
        uid: req.uid,
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
      });
    }

    const reqPatch: Record<string, unknown> = {
      status: 'approved',
      reviewedByUid: adminUid,
      updatedAt: serverTimestamp(),
    };
    if (linkedTrainerId) {
      reqPatch.existingTrainerId = linkedTrainerId;
    }
    batch.update(doc(db, 'role_requests', req.uid), reqPatch);

    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userUid: req.uid,
      title: `Роль «${req.requestedRole === 'trainer' ? 'Тренер' : 'Администратор'}» одобрена`,
      message: 'Администратор подтвердил вашу заявку. Рабочий кабинет уже доступен.',
      type: 'system',
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const auditId = makeId('aud');
    batch.set(doc(db, 'audit_logs', auditId), {
      id: auditId,
      actorUid: adminUid,
      actorName: clampStr(adminUser.fullName, 120),
      actorRole: adminUser.role,
      action: 'APPROVE_ROLE_REQUEST',
      entityType: 'user',
      entityId: req.uid,
      details: `Одобрена роль ${req.requestedRole} для ${req.fullName}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `role_requests/${req.uid}`);
  }
}

export async function createFacilityInFirestore(payload: {
  name: string;
  zoneLabel: string;
  capacity: number;
  areaSqm: number;
  surfaceType: string;
  hourlyRateKgs: number;
  sportSlugs: string[];
  description: string;
}): Promise<void> {
  const id = Math.floor(100 + Math.random() * 8900);
  try {
    await setDoc(doc(db, 'facilities', String(id)), {
      id,
      slug: `facility-${id}`,
      name: clampStr(payload.name, 160),
      sportSlugs: payload.sportSlugs.length ? payload.sportSlugs.slice(0, 8) : ['fitness'],
      zoneLabel: clampStr(payload.zoneLabel || 'Новый сектор', 100),
      capacity: Math.max(1, payload.capacity),
      areaSqm: Math.max(15, payload.areaSqm),
      surfaceType: clampStr(payload.surfaceType || 'Спортивное покрытие', 160),
      hourlyRateKgs: Math.max(300, payload.hourlyRateKgs),
      openHour: 7,
      closeHour: 23,
      imageUrl: null,
      visualTheme: 'court',
      amenities: ['Раздевалки', 'Душевые', 'Инвентарь'],
      description: clampStr(payload.description, 1500),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `facilities/${id}`);
  }
}

export async function createNewsInFirestore(payload: {
  title: string;
  category: NewsItem['category'];
  summary: string;
  content: string;
}): Promise<void> {
  const id = Math.floor(100 + Math.random() * 8900);
  try {
    await setDoc(doc(db, 'news', String(id)), {
      id,
      slug: `news-${id}`,
      title: clampStr(payload.title, 200),
      category: payload.category,
      summary: clampStr(payload.summary, 400),
      content: clampStr(payload.content || payload.summary, 3000),
      publishedAt: new Date().toISOString().slice(0, 10),
      isPublished: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `news/${id}`);
  }
}

export async function createPromotionInFirestore(payload: {
  code: string;
  title: string;
  description: string;
  discountPercent: number;
  validUntil: string;
}): Promise<void> {
  const id = Math.floor(100 + Math.random() * 8900);
  try {
    await setDoc(doc(db, 'promotions', String(id)), {
      id,
      code: clampStr(payload.code.toUpperCase(), 32),
      title: clampStr(payload.title, 120),
      description: clampStr(payload.description, 400),
      discountPercent: Math.min(70, Math.max(1, Math.round(payload.discountPercent))),
      validUntil: payload.validUntil,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `promotions/${id}`);
  }
}

export async function moderateReviewInFirestore(id: string, status: 'published' | 'hidden'): Promise<void> {
  try {
    await updateDoc(doc(db, 'reviews', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reviews/${id}`);
  }
}

export async function saveSettingsInFirestore(settings: SystemSettings): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'complex'), {
      complexName: clampStr(settings.complexName, 100),
      address: clampStr(settings.address, 240),
      phone: clampStr(settings.phone, 40),
      email: clampStr(settings.email, 160),
      openTime: clampStr(settings.openTime, 10),
      closeTime: clampStr(settings.closeTime, 10),
      bookingCancelHours: Number(settings.bookingCancelHours),
      trainingCancelHours: Number(settings.trainingCancelHours),
      maxAdvanceBookingDays: Number(settings.maxAdvanceBookingDays),
      demoPaymentsEnabled: Boolean(settings.demoPaymentsEnabled),
      aiAssistantEnabled: Boolean(settings.aiAssistantEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/complex');
  }
}

export async function seedInitialCatalogOnce(adminUid: string): Promise<boolean> {
  const markerRef = doc(db, 'meta', 'seed_v1');
  try {
    const existing = await getDoc(markerRef);
    if (existing.exists()) return false;

    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'complex'), {
      ...INITIAL_SETTINGS,
      updatedAt: serverTimestamp(),
    });
    for (const f of INITIAL_FACILITIES) {
      batch.set(doc(db, 'facilities', String(f.id)), {
        ...f,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const s of INITIAL_TRAINING_SESSIONS) {
      batch.set(doc(db, 'training_sessions', String(s.id)), {
        ...s,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const p of INITIAL_PROMOTIONS) {
      batch.set(doc(db, 'promotions', String(p.id)), {
        ...p,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const n of INITIAL_NEWS) {
      batch.set(doc(db, 'news', String(n.id)), {
        ...n,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(markerRef, {
      seededBy: adminUid,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'meta/seed_v1');
  }
}
