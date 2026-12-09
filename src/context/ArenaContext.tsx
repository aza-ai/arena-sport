import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { auth, testConnection } from '../lib/firebase';
import { api, type AccountOverviewResponse, type CatalogResponse } from '../services/api';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  ensureVerifiedUserProfile,
  loadAccountOverview,
  loadFirestoreCatalog,
  seedInitialCatalogOnce,
} from '../services/firestoreService';
import type { NewTrainerDraft, RoleCode, User, UserMembership } from '../types/domain';

export interface ToastNotice {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface PendingRegProfile {
  fullName: string;
  phone: string;
  preferredSportSlug: string;
  desiredRole?: 'client' | 'trainer' | 'admin';
  inviteCode?: string;
  trainerLinkMode?: 'existing' | 'new';
  existingTrainerId?: number;
  newTrainerDraft?: NewTrainerDraft;
}

interface ArenaContextValue {
  route: string;
  navigate: (to: string) => void;
  catalog: CatalogResponse | null;
  loadingCatalog: boolean;
  catalogError: string | null;
  refreshCatalog: () => Promise<void>;
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  emailVerified: boolean;
  user: User | null;
  activeMembership: UserMembership | null;
  accountData: AccountOverviewResponse | null;
  refreshAccount: () => Promise<void>;
  reloadAuthUser: () => Promise<boolean>;
  setPendingRegProfile: (profile: PendingRegProfile | null) => void;
  logout: () => Promise<void>;
  stripeConfigured: boolean;
  toasts: ToastNotice[];
  pushToast: (type: ToastNotice['type'], text: string) => void;
  dismissToast: (id: number) => void;
  preselectedFacilityId: number | null;
  setPreselectedFacilityId: (id: number | null) => void;
  preselectedSportSlug: string | null;
  setPreselectedSportSlug: (slug: string | null) => void;
}

const ArenaContext = createContext<ArenaContextValue | null>(null);

export const ROLE_LABELS_RU: Record<RoleCode, string> = {
  guest: 'Гость',
  client: 'Клиент',
  trainer: 'Тренер',
  reception: 'Ресепшн',
  manager: 'Менеджер',
  admin: 'Администратор',
  super_admin: 'Суперадмин',
};

export function ArenaProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<string>(
    () => `${window.location.pathname || '/'}${window.location.search || ''}`
  );
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [activeMembership, setActiveMembership] = useState<UserMembership | null>(null);
  const [accountData, setAccountData] = useState<AccountOverviewResponse | null>(null);
  const [stripeConfigured, setStripeConfigured] = useState(false);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const [preselectedFacilityId, setPreselectedFacilityId] = useState<number | null>(null);
  const [preselectedSportSlug, setPreselectedSportSlug] = useState<string | null>(null);
  const pendingRegRef = useRef<PendingRegProfile | null>(null);
  const sessionsRef = useRef(catalog?.trainingSessions || []);

  useEffect(() => {
    sessionsRef.current = catalog?.trainingSessions || [];
  }, [catalog]);

  const setPendingRegProfile = useCallback((profile: PendingRegProfile | null) => {
    pendingRegRef.current = profile;
  }, []);

  const pushToast = useCallback((type: ToastNotice['type'], rawText: string) => {
    let text = rawText;
    if (rawText.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(rawText) as { error?: string };
        const msg = String(parsed.error || '');
        if (msg.includes('Missing or insufficient permissions')) {
          text = 'Недостаточно прав доступа в Firestore для выполнения этой операции.';
        } else if (msg.includes('Quota exceeded')) {
          text = 'Превышена дневная квота Firestore. Попробуйте позже.';
        } else if (msg) {
          text = msg;
        }
      } catch {
        text = rawText;
      }
    }
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4800);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((to: string) => {
    const normalized = to.startsWith('/') ? to : `/${to}`;
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setRoute(normalized);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () =>
      setRoute(`${window.location.pathname || '/'}${window.location.search || ''}`);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const [fsCatalog, health] = await Promise.all([
        loadFirestoreCatalog(),
        api.getHealth().catch(() => ({
          aiMode: 'demo' as const,
          stripeConfigured: false,
        })),
      ]);
      setCatalog({
        ...fsCatalog,
        aiMode: health.aiMode,
      });
      setStripeConfigured(Boolean(health.stripeConfigured));
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Не удалось загрузить каталог');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const refreshAccountForUid = useCallback(async (uid: string) => {
    try {
      const data = await loadAccountOverview(uid, sessionsRef.current);
      setAccountData(data);
      const active = data.memberships.find((m) => m.status === 'active') || null;
      setActiveMembership(active);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('{')) {
        throw err;
      }
    }
  }, []);

  const refreshAccount = useCallback(async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) return;
    await refreshAccountForUid(auth.currentUser.uid);
  }, [refreshAccountForUid]);

  const syncSignedInUser = useCallback(
    async (fbUser: FirebaseUser | null) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setUser(null);
        setActiveMembership(null);
        setAccountData(null);
        setAuthReady(true);
        return;
      }

      if (!fbUser.emailVerified) {
        setUser(null);
        setActiveMembership(null);
        setAccountData(null);
        setAuthReady(true);
        return;
      }

      try {
        const extra = pendingRegRef.current || undefined;
        const { user: profile, onboardingNotice } = await ensureVerifiedUserProfile(fbUser, extra);
        pendingRegRef.current = null;
        setUser(profile);

        if (onboardingNotice) {
          pushToast(profile.role === 'client' ? 'info' : 'success', onboardingNotice);
          if (profile.role === 'trainer') {
            await refreshCatalog();
          }
        }

        if ((fbUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
          await seedInitialCatalogOnce(fbUser.uid)
            .then((seeded) => {
              if (seeded) return refreshCatalog();
              return undefined;
            })
            .catch(() => undefined);
        }

        await refreshAccountForUid(fbUser.uid);
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error && !err.message.startsWith('{')
            ? err.message
            : 'Ошибка синхронизации профиля Firestore'
        );
      } finally {
        setAuthReady(true);
      }
    },
    [pushToast, refreshAccountForUid, refreshCatalog]
  );

  useEffect(() => {
    testConnection().catch(() => undefined);
    refreshCatalog();
  }, [refreshCatalog]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      syncSignedInUser(fbUser);
    });
    return () => unsub();
  }, [syncSignedInUser]);

  const reloadAuthUser = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const refreshed = auth.currentUser;
    await syncSignedInUser(refreshed);
    return Boolean(refreshed?.emailVerified);
  }, [syncSignedInUser]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setFirebaseUser(null);
    setUser(null);
    setActiveMembership(null);
    setAccountData(null);
    pushToast('info', 'Вы вышли из аккаунта');
    navigate('/');
  }, [navigate, pushToast]);

  return (
    <ArenaContext.Provider
      value={{
        route,
        navigate,
        catalog,
        loadingCatalog,
        catalogError,
        refreshCatalog,
        authReady,
        firebaseUser,
        emailVerified: Boolean(firebaseUser?.emailVerified),
        user,
        activeMembership,
        accountData,
        refreshAccount,
        reloadAuthUser,
        setPendingRegProfile,
        logout,
        stripeConfigured,
        toasts,
        pushToast,
        dismissToast,
        preselectedFacilityId,
        setPreselectedFacilityId,
        preselectedSportSlug,
        setPreselectedSportSlug,
      }}
    >
      {children}
    </ArenaContext.Provider>
  );
}

export function useArena(): ArenaContextValue {
  const ctx = useContext(ArenaContext);
  if (!ctx) throw new Error('useArena must be used within ArenaProvider');
  return ctx;
}
