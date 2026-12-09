import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  Calendar,
  Check,
  Copy,
  CreditCard,
  Database,
  FileText,
  KeyRound,
  LogOut,
  Settings,
  Shield,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { AdminAnalyticsCharts } from '../components/AdminAnalyticsCharts';
import {
  BOOKING_STATUS_META,
  PAYMENT_STATUS_META,
  formatKgs,
} from '../components/VisualMedia';
import { ROLE_LABELS_RU, useArena } from '../context/ArenaContext';
import { api, type AdminOverviewResponse } from '../services/api';
import {
  confirmQrPaymentInFirestore,
  createFacilityInFirestore,
  createNewsInFirestore,
  createPromotionInFirestore,
  createStaffInviteInFirestore,
  loadAdminAndStaffData,
  moderateReviewInFirestore,
  processRoleRequestInFirestore,
  saveSettingsInFirestore,
  seedInitialCatalogOnce,
  toggleStaffInviteActiveInFirestore,
  updateBookingStatusInFirestore,
  updateUserAccessInFirestore,
} from '../services/firestoreService';
import type {
  AttendanceRecord,
  AuditLog,
  Booking,
  BookingStatus,
  ContactMessage,
  Payment,
  Promotion,
  Review,
  RoleCode,
  RoleRequest,
  StaffInvite,
  SystemSettings,
  TrainingEnrollment,
  User,
} from '../types/domain';

type AdminTab =
  | 'overview'
  | 'bookings'
  | 'users'
  | 'catalog'
  | 'payments'
  | 'attendance'
  | 'content'
  | 'audit'
  | 'settings';

export function AdminDashboardPage() {
  const { user, catalog, refreshCatalog, logout, pushToast, navigate } = useArena();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [enrollments, setEnrollments] = useState<TrainingEnrollment[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [contacts, setContacts] = useState<ContactMessage[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [roleRequests, setRoleRequests] = useState<RoleRequest[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [settingsForm, setSettingsForm] = useState<SystemSettings | null>(null);

  const [inviteRole, setInviteRole] = useState<'trainer' | 'admin'>('trainer');
  const [inviteMaxUses, setInviteMaxUses] = useState(5);
  const [inviteCustomCode, setInviteCustomCode] = useState('');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [createdPlainCode, setCreatedPlainCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [processingReqUid, setProcessingReqUid] = useState<string | null>(null);

  const [aiInsights, setAiInsights] = useState<{
    mode: 'gemini' | 'demo';
    summary: string;
    actionItems: string[];
  } | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'client' | 'staff'>('all');
  const [userSportFilter, setUserSportFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 6;

  const [facName, setFacName] = useState('');
  const [facRate, setFacRate] = useState(3000);
  const [facCap, setFacCap] = useState(16);
  const [newsTitle, setNewsTitle] = useState('');
  const [newsSummary, setNewsSummary] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoPercent, setPromoPercent] = useState(10);

  const loadAll = useCallback(async () => {
    if (!user || !catalog) return;
    try {
      const data = await loadAdminAndStaffData(user.role);
      setUsersList(data.users);
      setBookings(data.bookings);
      setEnrollments(data.enrollments);
      setPayments(data.payments);
      setAttendance(data.attendance);
      setReviews(data.reviews);
      setContacts(data.contacts);
      setPromotions(data.promotions.length ? data.promotions : catalog.promotions);
      setAuditLogs(data.auditLogs);
      setRoleRequests(data.roleRequests);
      setStaffInvites(data.staffInvites);

      if (catalog.settings) {
        setSettingsForm({
          complexName: catalog.settings.complexName || 'ARENA SPORT',
          address: catalog.settings.address || '',
          phone: catalog.settings.phone || '',
          email: catalog.settings.email || '',
          openTime: catalog.settings.openTime || '06:00',
          closeTime: catalog.settings.closeTime || '23:30',
          bookingCancelHours: catalog.settings.bookingCancelHours ?? 4,
          trainingCancelHours: catalog.settings.trainingCancelHours ?? 3,
          maxAdvanceBookingDays: catalog.settings.maxAdvanceBookingDays ?? 30,
          demoPaymentsEnabled: Boolean(catalog.settings.demoPaymentsEnabled),
          aiAssistantEnabled: catalog.settings.aiAssistantEnabled ?? true,
        });
      }

      const paidTotal = data.payments
        .filter((p) => p.status === 'paid' || p.status === 'paid_demo')
        .reduce((acc, p) => acc + p.amountKgs, 0);

      const topSports = catalog.sports.slice(0, 5).map((sp) => {
        const sportSessions = catalog.trainingSessions.filter((s) => s.sportSlug === sp.slug);
        const enrolled = sportSessions.reduce((sum, s) => sum + s.enrolledCount, 0);
        return { slug: sp.slug, name: sp.name, sessions: sportSessions.length, enrolled };
      });

      const utilizationByFacility = catalog.facilities.slice(0, 6).map((fac) => {
        const facBookings = data.bookings.filter(
          (b) => b.facilityId === fac.id && b.status !== 'cancelled' && b.status !== 'expired'
        );
        const bookedHours = facBookings.reduce((sum, b) => sum + b.durationMinutes / 60, 0);
        const sessionHours =
          catalog.trainingSessions.filter((s) => s.facilityId === fac.id).length * 1.5;
        const weeklyOpenHours = Math.max(1, (fac.closeHour - fac.openHour) * 7);
        const pct = Math.min(100, Math.round(((bookedHours + sessionHours) / weeklyOpenHours) * 100));
        return {
          facilityId: fac.id,
          name: fac.name,
          bookingsCount: facBookings.length,
          occupancyPercent: pct,
        };
      });

      const avgOcc = utilizationByFacility.length
        ? Math.round(
            utilizationByFacility.reduce((a, b) => a + b.occupancyPercent, 0) /
              utilizationByFacility.length
          )
        : 0;

      const weekdayNames = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
      const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
      const countDate = (dateStr: string) => {
        const clean = (dateStr || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return;
        const [y, m, d] = clean.split('-').map(Number);
        const dt = new Date(y, m - 1, d, 12, 0, 0);
        if (!Number.isNaN(dt.getTime())) {
          weekdayCounts[(dt.getDay() + 6) % 7] += 1;
        }
      };
      data.attendance.filter((a) => a.status !== 'absent').forEach((a) => countDate(a.date));
      data.bookings
        .filter((b) => b.status !== 'cancelled' && b.status !== 'expired')
        .forEach((b) => countDate(b.date));
      data.enrollments
        .filter((e) => e.status !== 'cancelled')
        .forEach((e) => countDate(e.createdAt));

      const nowMs = Date.now();
      const msDay = 86400000;
      const weekBuckets = [0, 0, 0, 0];
      if (data.permissions.canViewPayments) {
        data.payments
          .filter((p) => p.status === 'paid' || p.status === 'paid_demo')
          .forEach((p) => {
            const ts = Date.parse(p.createdAt);
            const ageDays = Number.isNaN(ts) ? 0 : Math.max(0, (nowMs - ts) / msDay);
            if (ageDays < 7) weekBuckets[3] += p.amountKgs;
            else if (ageDays < 14) weekBuckets[2] += p.amountKgs;
            else if (ageDays < 21) weekBuckets[1] += p.amountKgs;
            else if (ageDays < 28) weekBuckets[0] += p.amountKgs;
          });
      }

      setOverview({
        kpis: {
          totalClients: data.users.length,
          activeMemberships: data.userMemberships.filter((m) => m.status === 'active').length,
          totalBookings: data.bookings.length,
          demoRevenueKgs: data.permissions.canViewPayments ? paidTotal : null,
          avgOccupancyPercent: avgOcc,
        },
        charts: {
          attendanceTrend: weekdayNames.map((label, i) => ({
            label,
            visits: weekdayCounts[i],
          })),
          revenueTrend: data.permissions.canViewPayments
            ? [
                { label: '−3 нед', amountKgs: weekBuckets[0] },
                { label: '−2 нед', amountKgs: weekBuckets[1] },
                { label: 'Прошлая', amountKgs: weekBuckets[2] },
                { label: 'Текущая', amountKgs: weekBuckets[3] },
              ]
            : [],
          topSports,
          utilizationByFacility,
        },
        permissions: data.permissions,
      });
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Нет доступа к панели управления');
    }
  }, [user, catalog, pushToast]);

  useEffect(() => {
    if (user && ['manager', 'admin', 'super_admin'].includes(user.role)) {
      loadAll();
    }
  }, [user, loadAll]);

  if (!user || !['manager', 'admin', 'super_admin'].includes(user.role)) {
    return (
      <div className="max-w-[700px] mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold text-white">Панель администратора</h1>
        <p className="text-sm text-zinc-400">
          Доступ разрешён только для ролей Менеджер, Администратор и Суперадмин.
        </p>
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="px-6 py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold cursor-pointer"
        >
          Войти в систему
        </button>
      </div>
    );
  }

  const handleLoadAiInsights = async () => {
    setLoadingAi(true);
    try {
      const res = await api.aiAdminInsights(
        overview
          ? {
              totalClients: overview.kpis.totalClients,
              activeMemberships: overview.kpis.activeMemberships,
              totalBookings: overview.kpis.totalBookings,
              revenueKgs: overview.kpis.demoRevenueKgs ?? 0,
              avgOccupancyPercent: overview.kpis.avgOccupancyPercent,
              topSports: overview.charts.topSports,
            }
          : undefined
      );
      setAiInsights(res);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка AI-аналитика');
    } finally {
      setLoadingAi(false);
    }
  };

  const handleSeedCatalog = async () => {
    try {
      const seeded = await seedInitialCatalogOnce(user.uid || String(user.id));
      await refreshCatalog();
      pushToast(
        'info',
        seeded
          ? 'Базовый каталог объектов, расписания и акций сохранён в Firestore.'
          : 'Базовый каталог уже синхронизирован в Firestore.'
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка синхронизации');
    }
  };

  const handleBookingStatus = async (booking: Booking, status: BookingStatus) => {
    try {
      await updateBookingStatusInFirestore(booking, status, user);
      await loadAll();
      pushToast('success', 'Статус бронирования обновлён.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка');
    }
  };

  const handleRoleChange = async (targetUid: string, role: RoleCode) => {
    try {
      await updateUserAccessInFirestore(targetUid, { role }, user);
      await loadAll();
      pushToast('success', 'Роль пользователя обновлена.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка изменения роли');
    }
  };

  const handleTrainerLinkChange = async (targetUid: string, trainerId: number) => {
    try {
      await updateUserAccessInFirestore(targetUid, { trainerId }, user);
      await loadAll();
      pushToast('success', 'Профиль тренера привязан к аккаунту.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка привязки тренера');
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      const res = await createStaffInviteInFirestore(user, {
        role: inviteRole,
        maxUses: inviteMaxUses,
        customCode: inviteCustomCode.trim() || undefined,
      });
      setCreatedPlainCode(res.plainCode);
      setCopiedCode(false);
      setInviteCustomCode('');
      await loadAll();
      pushToast('success', 'Код доступа создан и сохранён в Firestore.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка создания кода');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleCopyPlainCode = async () => {
    if (!createdPlainCode) return;
    try {
      await navigator.clipboard.writeText(createdPlainCode);
      setCopiedCode(true);
      pushToast('success', 'Код доступа скопирован в буфер обмена.');
    } catch {
      pushToast('info', `Код доступа: ${createdPlainCode}`);
    }
  };

  const handleToggleInviteActive = async (invite: StaffInvite) => {
    try {
      await toggleStaffInviteActiveInFirestore(invite.codeHash, !invite.isActive);
      await loadAll();
      pushToast('info', invite.isActive ? 'Код доступа отозван.' : 'Код доступа активирован.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка обновления кода');
    }
  };

  const handleRoleRequestDecision = async (req: RoleRequest, decision: 'approved' | 'rejected') => {
    setProcessingReqUid(req.uid);
    try {
      await processRoleRequestInFirestore(user, req, decision);
      if (decision === 'approved' && req.requestedRole === 'trainer' && req.trainerLinkMode === 'new') {
        await refreshCatalog();
      }
      await loadAll();
      pushToast(
        decision === 'approved' ? 'success' : 'info',
        decision === 'approved'
          ? `Заявка ${req.fullName} одобрена.`
          : `Заявка ${req.fullName} отклонена.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка обработки заявки');
    } finally {
      setProcessingReqUid(null);
    }
  };

  const handleToggleUserActive = async (target: User) => {
    try {
      await updateUserAccessInFirestore(
        target.uid || String(target.id),
        { isActive: !target.isActive },
        user
      );
      await loadAll();
      pushToast('info', target.isActive ? 'Аккаунт заблокирован.' : 'Аккаунт активирован.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка');
    }
  };

  const handleCreateFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createFacilityInFirestore({
        name: facName,
        zoneLabel: 'Новый сектор',
        capacity: facCap,
        areaSqm: 420,
        surfaceType: 'Профессиональное покрытие',
        hourlyRateKgs: facRate,
        sportSlugs: ['fitness'],
        description: 'Новый спортивный объект ARENA SPORT.',
      });
      setFacName('');
      await refreshCatalog();
      await loadAll();
      pushToast('success', 'Объект добавлен в Firestore.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка создания');
    }
  };

  const handleCreateNews = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createNewsInFirestore({
        title: newsTitle,
        category: 'event',
        summary: newsSummary,
        content: newsSummary,
      });
      setNewsTitle('');
      setNewsSummary('');
      await refreshCatalog();
      pushToast('success', 'Новость опубликована.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка публикации');
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createPromotionInFirestore({
        code: promoCode,
        title: `Промокод ${promoCode.toUpperCase()}`,
        description: `Скидка ${promoPercent}% на бронирование`,
        discountPercent: promoPercent,
        validUntil: '2027-01-31',
      });
      setPromoCode('');
      await Promise.all([refreshCatalog(), loadAll()]);
      pushToast('success', 'Промокод создан.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка создания промокода');
    }
  };

  const handleModerateReview = async (id: string | number, status: 'published' | 'hidden') => {
    try {
      await moderateReviewInFirestore(String(id), status);
      await Promise.all([refreshCatalog(), loadAll()]);
      pushToast('info', 'Статус отзыва обновлён.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm) return;
    try {
      await saveSettingsInFirestore(settingsForm);
      await refreshCatalog();
      await loadAll();
      pushToast('success', 'Системные настройки сохранены в Firestore.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка сохранения');
    }
  };

  const perms = overview?.permissions;
  const pendingRoleRequestsCount = roleRequests.filter((r) => r.status === 'pending').length;

  const navTabs: { id: AdminTab; label: string; icon: React.ReactNode; visible: boolean }[] = [
    { id: 'overview', label: 'Обзор и аналитика', icon: <BarChart3 className="w-4 h-4" />, visible: true },
    { id: 'bookings', label: 'Бронирования', icon: <Calendar className="w-4 h-4" />, visible: Boolean(perms?.canManageBookings) },
    {
      id: 'users',
      label:
        pendingRoleRequestsCount > 0
          ? `Клиенты и направления (${pendingRoleRequestsCount})`
          : 'Клиенты и направления',
      icon: <Users className="w-4 h-4" />,
      visible: Boolean(perms?.canManageUsers),
    },
    { id: 'catalog', label: 'Объекты, спорт, тренеры', icon: <Building2 className="w-4 h-4" />, visible: Boolean(perms?.canManageCatalog) },
    { id: 'payments', label: 'Платежи через QR-код', icon: <CreditCard className="w-4 h-4" />, visible: Boolean(perms?.canViewPayments) },
    { id: 'attendance', label: 'Посещаемость', icon: <Activity className="w-4 h-4" />, visible: true },
    { id: 'content', label: 'Новости, акции, отзывы', icon: <FileText className="w-4 h-4" />, visible: Boolean(perms?.canManageContent) },
    { id: 'audit', label: 'Журнал аудита', icon: <Shield className="w-4 h-4" />, visible: Boolean(perms?.canViewAuditLogs) },
    { id: 'settings', label: 'Настройки', icon: <Settings className="w-4 h-4" />, visible: Boolean(perms?.canManageSettings) },
  ];

  const filteredBookings = bookings.filter((b) => {
    const matchStatus = statusFilter === 'all' || b.status === statusFilter;
    const matchSearch =
      !searchTerm ||
      b.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      b.userName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      b.facilityName.toLowerCase().includes(searchTerm.toLowerCase());
    return matchStatus && matchSearch;
  });
  const totalPages = Math.max(1, Math.ceil(filteredBookings.length / PAGE_SIZE));
  const pagedBookings = filteredBookings.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <div className="text-xs text-zinc-400">
            ARENA SPORT / Панель управления /{' '}
            <span className="text-[#B7F34A]">{ROLE_LABELS_RU[user.role]}</span>
          </div>
          <h1 className="font-display text-3xl font-bold text-white mt-1">
            Центр управления комплексом
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {perms?.canManageSettings && (
            <button
              type="button"
              onClick={handleSeedCatalog}
              className="px-3.5 py-2 rounded-xl border border-[#B7F34A]/40 text-xs text-[#B7F34A] hover:bg-[#B7F34A]/10 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Синхронизировать каталог</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/architecture')}
            className="px-3.5 py-2 rounded-xl border border-white/15 text-xs text-zinc-300 hover:text-white cursor-pointer"
          >
            Схема БД и API
          </button>
          <button
            type="button"
            onClick={() => logout()}
            className="px-3.5 py-2 rounded-xl border border-white/15 text-xs text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Выйти</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-6">
        <aside className="lg:col-span-3 space-y-1">
          {navTabs
            .filter((t) => t.visible)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setPage(1);
                }}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  tab === t.id
                    ? 'bg-[#B7F34A] text-[#0A0B0D]'
                    : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
        </aside>

        <div className="lg:col-span-9 space-y-6">
          {tab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-[#13151A] border border-white/10 rounded-xl p-4">
                  <div className="text-xs text-zinc-400">Пользователей</div>
                  <div className="font-mono-num text-2xl font-bold text-white mt-1">
                    {overview.kpis.totalClients}
                  </div>
                </div>
                <div className="bg-[#13151A] border border-white/10 rounded-xl p-4">
                  <div className="text-xs text-zinc-400">Абонементов</div>
                  <div className="font-mono-num text-2xl font-bold text-white mt-1">
                    {overview.kpis.activeMemberships}
                  </div>
                </div>
                <div className="bg-[#13151A] border border-white/10 rounded-xl p-4">
                  <div className="text-xs text-zinc-400">Бронирований</div>
                  <div className="font-mono-num text-2xl font-bold text-white mt-1">
                    {overview.kpis.totalBookings}
                  </div>
                </div>
                {overview.kpis.demoRevenueKgs !== null && (
                  <div className="bg-[#13151A] border border-white/10 rounded-xl p-4">
                    <div className="text-xs text-zinc-400">Оплачено в Firestore</div>
                    <div className="font-mono-num text-xl font-bold text-[#B7F34A] mt-1">
                      {formatKgs(overview.kpis.demoRevenueKgs)}
                    </div>
                  </div>
                )}
                <div className="bg-[#13151A] border border-white/10 rounded-xl p-4">
                  <div className="text-xs text-zinc-400">Загрузка залов</div>
                  <div className="font-mono-num text-2xl font-bold text-white mt-1">
                    {overview.kpis.avgOccupancyPercent}%
                  </div>
                </div>
              </div>

              {perms?.canManageUsers && (
                <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-white">
                        Зарегистрированные клиенты и выбранные направления
                      </h2>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Клиентов и курсантов:{' '}
                        <span className="font-mono-num text-white">
                          {usersList.filter((u) => u.role === 'client').length}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('users')}
                      className="text-xs text-[#B7F34A] hover:underline self-start cursor-pointer"
                    >
                      Все клиенты и фильтр по направлениям →
                    </button>
                  </div>
                  {(() => {
                    const sportMap = new Map(
                      (catalog?.sports || []).map((sp) => [sp.slug, sp.name])
                    );
                    const clients = usersList.filter((u) => u.role === 'client');
                    if (clients.length === 0) {
                      return (
                        <p className="text-xs text-zinc-400">
                          Зарегистрированных клиентов пока нет.
                        </p>
                      );
                    }
                    return (
                      <div className="divide-y divide-white/8 text-xs">
                        {clients.slice(0, 6).map((c) => {
                          const sportName = c.preferredSportSlug
                            ? sportMap.get(c.preferredSportSlug) || c.preferredSportSlug
                            : 'Не выбрано';
                          return (
                            <div
                              key={c.uid || c.id}
                              className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <div>
                                <span className="font-medium text-white">{c.fullName}</span>
                                <span className="text-zinc-400 ml-2 font-mono-num">
                                  {c.phone} · {c.email}
                                </span>
                              </div>
                              <div className="text-[#B7F34A] font-medium shrink-0">
                                {sportName}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}

              {catalog && (
                <AdminAnalyticsCharts
                  attendance={attendance}
                  bookings={bookings}
                  enrollments={enrollments}
                  payments={payments}
                  users={usersList}
                  catalog={catalog}
                  canViewPayments={Boolean(perms?.canViewPayments)}
                  onRefresh={loadAll}
                />
              )}

              {perms?.canUseAdminAi && (
                <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#B7F34A]">
                      <Sparkles className="w-4 h-4" />
                      <span>AI-аналитик комплекса (только агрегированные KPI, без ПДн)</span>
                    </div>
                    <button
                      type="button"
                      disabled={loadingAi}
                      onClick={handleLoadAiInsights}
                      className="px-4 py-2 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                    >
                      {loadingAi ? 'Анализ...' : 'Сформировать сводку'}
                    </button>
                  </div>
                  {aiInsights && (
                    <div className="p-4 rounded-xl bg-[#0A0B0D] border border-white/10 space-y-3 text-sm">
                      <div className="text-xs text-zinc-400">
                        Режим: {aiInsights.mode === 'gemini' ? 'Gemini AI' : 'Аналитик'}
                      </div>
                      <p className="text-zinc-200 leading-relaxed">{aiInsights.summary}</p>
                      <ul className="space-y-1.5 text-xs text-zinc-300">
                        {(aiInsights.actionItems ?? []).map((item) => (
                          <li key={item}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'bookings' && (
            <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-bold text-white">Управление бронями</h2>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Поиск по коду или клиенту..."
                    className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setPage(1);
                    }}
                    className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    <option value="all">Все статусы</option>
                    <option value="pending">Ожидает</option>
                    <option value="confirmed">Подтверждено</option>
                    <option value="completed">Завершено</option>
                    <option value="cancelled">Отменено</option>
                    <option value="expired">Истекло</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-zinc-400 border-b border-white/10">
                    <tr>
                      <th className="py-3 pr-3">Код</th>
                      <th className="py-3 pr-3">Клиент</th>
                      <th className="py-3 pr-3">Объект</th>
                      <th className="py-3 pr-3">Дата и слот</th>
                      <th className="py-3 pr-3">Статус</th>
                      <th className="py-3 pr-3 text-right">Сумма</th>
                      <th className="py-3 text-right">Статус-действие</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8 text-zinc-200">
                    {pagedBookings.map((b) => (
                      <tr key={b.id}>
                        <td className="py-3 pr-3 font-mono-num text-[#B7F34A]">{b.code}</td>
                        <td className="py-3 pr-3">{b.userName}</td>
                        <td className="py-3 pr-3 max-w-[200px] truncate">{b.facilityName}</td>
                        <td className="py-3 pr-3 font-mono-num">
                          {b.date} · {b.startTime}–{b.endTime}
                        </td>
                        <td className={`py-3 pr-3 ${BOOKING_STATUS_META[b.status].colorClass}`}>
                          {BOOKING_STATUS_META[b.status].label}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono-num">
                          {formatKgs(b.totalPriceKgs)}
                        </td>
                        <td className="py-3 text-right">
                          <select
                            value={b.status}
                            onChange={(e) =>
                              handleBookingStatus(b, e.target.value as BookingStatus)
                            }
                            aria-label={`Сменить статус ${b.code}`}
                            className="bg-[#0A0B0D] border border-white/15 rounded-lg px-2 py-1 text-xs text-white"
                          >
                            <option value="pending">Ожидает</option>
                            <option value="confirmed">Подтвердить</option>
                            <option value="completed">Завершить</option>
                            <option value="cancelled">Отменить</option>
                            <option value="expired">Истекло</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between pt-2 text-xs text-zinc-400">
                <span>
                  Страница {page} из {totalPages} (всего {filteredBookings.length})
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="px-3 py-1.5 rounded-lg border border-white/15 disabled:opacity-40 cursor-pointer"
                  >
                    Назад
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1.5 rounded-lg border border-white/15 disabled:opacity-40 cursor-pointer"
                  >
                    Далее
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="space-y-6">
              {/* Role Requests Queue */}
              <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-white">
                      Заявки на роли (Тренер / Администратор)
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1">
                      Сотрудники, зарегистрированные без кода доступа, ожидают вашего подтверждения.
                    </p>
                  </div>
                  <span className="font-mono-num text-xs text-[#B7F34A]">
                    Ожидают: {pendingRoleRequestsCount}
                  </span>
                </div>

                {roleRequests.length === 0 ? (
                  <p className="text-sm text-zinc-400">Заявок на повышение роли пока нет.</p>
                ) : (
                  <div className="divide-y divide-white/8 text-xs">
                    {roleRequests.map((req) => {
                      const existingTrainer = catalog?.trainers.find(
                        (t) => t.id === req.existingTrainerId
                      );
                      return (
                        <div
                          key={req.uid}
                          className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-white">{req.fullName}</span>
                              <span className="text-[#B7F34A] font-medium">
                                → {ROLE_LABELS_RU[req.requestedRole]}
                              </span>
                              <span
                                className={
                                  req.status === 'pending'
                                    ? 'text-amber-300'
                                    : req.status === 'approved'
                                      ? 'text-emerald-400'
                                      : 'text-rose-400'
                                }
                              >
                                ({req.status === 'pending' ? 'Ожидает' : req.status === 'approved' ? 'Одобрена' : 'Отклонена'})
                              </span>
                            </div>
                            <div className="text-zinc-400 font-mono-num">
                              {req.email} · {req.phone}
                            </div>
                            {req.requestedRole === 'trainer' && (
                              <div className="text-zinc-300">
                                {req.trainerLinkMode === 'new' && req.newTrainerDraft
                                  ? `Новый профиль: ${req.newTrainerDraft.specialization} (${formatKgs(
                                      req.newTrainerDraft.hourlyPersonalRateKgs
                                    )}/ч, стаж ${req.newTrainerDraft.experienceYears} л.)`
                                  : `Привязка к тренеру: ${
                                      existingTrainer?.fullName || `#${req.existingTrainerId || 1}`
                                    }`}
                              </div>
                            )}
                          </div>

                          {req.status === 'pending' && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={processingReqUid === req.uid}
                                onClick={() => handleRoleRequestDecision(req, 'approved')}
                                className="px-3.5 py-2 rounded-xl bg-[#B7F34A] text-[#0A0B0D] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Одобрить</span>
                              </button>
                              <button
                                type="button"
                                disabled={processingReqUid === req.uid}
                                onClick={() => handleRoleRequestDecision(req, 'rejected')}
                                className="px-3.5 py-2 rounded-xl border border-rose-500/40 text-rose-300 hover:bg-rose-500/10 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Отклонить</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Staff Invite Codes Generator & Table */}
              <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-5">
                <div className="flex items-center gap-2 text-[#B7F34A] text-xs font-semibold">
                  <KeyRound className="w-4 h-4" />
                  <span>Коды доступа для регистрации сотрудников</span>
                </div>

                <form onSubmit={handleCreateInvite} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Роль</label>
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as 'trainer' | 'admin')}
                      className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                    >
                      <option value="trainer">Тренер</option>
                      <option value="admin">Администратор</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Макс. активаций</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={inviteMaxUses}
                      onChange={(e) => setInviteMaxUses(Number(e.target.value))}
                      className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Свой код (необяз.)</label>
                    <input
                      type="text"
                      value={inviteCustomCode}
                      onChange={(e) => setInviteCustomCode(e.target.value.toUpperCase())}
                      placeholder="Автогенерация"
                      className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white uppercase font-mono-num"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={creatingInvite}
                    className="py-2.5 px-4 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold hover:bg-[#C8F76E] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {creatingInvite ? 'Создание...' : 'Создать код'}
                  </button>
                </form>

                {createdPlainCode && (
                  <div className="p-4 rounded-xl bg-[#0A0B0D] border border-[#B7F34A]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-zinc-400">
                        Новый код доступа (в базе хранится только SHA-256 хэш, сохраните код сейчас):
                      </div>
                      <div className="font-mono-num text-lg font-bold text-[#B7F34A] mt-0.5">
                        {createdPlainCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyPlainCode}
                      className="px-3.5 py-2 rounded-xl border border-[#B7F34A]/40 text-xs text-[#B7F34A] hover:bg-[#B7F34A]/10 inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCode ? 'Скопировано' : 'Копировать'}</span>
                    </button>
                  </div>
                )}

                {staffInvites.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-zinc-400 border-b border-white/10">
                        <tr>
                          <th className="py-2.5 pr-4">Префикс кода</th>
                          <th className="py-2.5 pr-4">Роль</th>
                          <th className="py-2.5 pr-4">Использований</th>
                          <th className="py-2.5 text-right">Статус</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8 text-zinc-200">
                        {staffInvites.map((inv) => (
                          <tr key={inv.codeHash}>
                            <td className="py-2.5 pr-4 font-mono-num text-[#B7F34A]">
                              {inv.codePreview}
                            </td>
                            <td className="py-2.5 pr-4">{ROLE_LABELS_RU[inv.role]}</td>
                            <td className="py-2.5 pr-4 font-mono-num">
                              {inv.usedCount} / {inv.maxUses}
                            </td>
                            <td className="py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleInviteActive(inv)}
                                className={`px-3 py-1 rounded-lg border text-xs cursor-pointer ${
                                  inv.isActive
                                    ? 'border-[#B7F34A]/40 text-[#B7F34A]'
                                    : 'border-rose-500/40 text-rose-300'
                                }`}
                              >
                                {inv.isActive ? 'Активен (отозвать)' : 'Отозван (включить)'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Users & Client Directions Table */}
              <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-5">
                {(() => {
                  const sportNameMap = new Map(
                    (catalog?.sports || []).map((sp) => [sp.slug, sp.name])
                  );
                  const clientsOnly = usersList.filter((u) => u.role === 'client');
                  const sportBreakdown = (catalog?.sports || []).map((sp) => ({
                    slug: sp.slug,
                    name: sp.name,
                    count: clientsOnly.filter((u) => u.preferredSportSlug === sp.slug).length,
                  }));
                  const normalizedSearch = userSearch.trim().toLowerCase();
                  const filteredUsers = usersList.filter((u) => {
                    if (userRoleFilter === 'client' && u.role !== 'client') return false;
                    if (userRoleFilter === 'staff' && u.role === 'client') return false;

                    const linkedTr =
                      u.role === 'trainer' && u.trainerId
                        ? catalog?.trainers.find((t) => t.id === u.trainerId)
                        : undefined;
                    if (userSportFilter !== 'all') {
                      const matchesClientSport = u.preferredSportSlug === userSportFilter;
                      const matchesTrainerSport = Boolean(
                        linkedTr?.sportSlugs.includes(userSportFilter)
                      );
                      if (!matchesClientSport && !matchesTrainerSport) return false;
                    }

                    if (normalizedSearch) {
                      const hay = `${u.fullName} ${u.email} ${u.phone}`.toLowerCase();
                      if (!hay.includes(normalizedSearch)) return false;
                    }
                    return true;
                  });

                  return (
                    <>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h2 className="font-display text-2xl font-bold text-white">
                            Зарегистрированные клиенты и направления
                          </h2>
                          <p className="text-xs text-zinc-400 mt-1">
                            Всего пользователей: {usersList.length} · Клиентов и курсантов:{' '}
                            {clientsOnly.length}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => loadAll()}
                          className="px-3.5 py-2 rounded-xl border border-white/15 text-xs text-zinc-200 hover:text-white hover:bg-white/5 self-start cursor-pointer"
                        >
                          Обновить список
                        </button>
                      </div>

                      {/* Interactive filter buttons by sport direction */}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setUserSportFilter('all')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                            userSportFilter === 'all'
                              ? 'bg-[#B7F34A] text-[#0A0B0D]'
                              : 'bg-[#0A0B0D] border border-white/10 text-zinc-300 hover:text-white'
                          }`}
                        >
                          Все направления ({clientsOnly.length})
                        </button>
                        {sportBreakdown.map((sp) => (
                          <button
                            key={sp.slug}
                            type="button"
                            onClick={() => setUserSportFilter(sp.slug)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                              userSportFilter === sp.slug
                                ? 'bg-[#B7F34A] text-[#0A0B0D]'
                                : 'bg-[#0A0B0D] border border-white/10 text-zinc-300 hover:text-white'
                            }`}
                          >
                            {sp.name} · <span className="font-mono-num">{sp.count}</span>
                          </button>
                        ))}
                      </div>

                      {/* Search & Role Filter */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="search"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Поиск по ФИО, email или телефону..."
                          className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white"
                        />
                        <select
                          value={userRoleFilter}
                          onChange={(e) =>
                            setUserRoleFilter(e.target.value as 'all' | 'client' | 'staff')
                          }
                          className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white"
                        >
                          <option value="all">Все роли</option>
                          <option value="client">Только клиенты и курсанты</option>
                          <option value="staff">Только тренеры и персонал</option>
                        </select>
                        <select
                          value={userSportFilter}
                          onChange={(e) => setUserSportFilter(e.target.value)}
                          className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white"
                        >
                          <option value="all">Любое направление</option>
                          {catalog?.sports.map((sp) => (
                            <option key={sp.slug} value={sp.slug}>
                              {sp.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {filteredUsers.length === 0 ? (
                        <p className="text-sm text-zinc-400 py-6 text-center">
                          По выбранным фильтрам пользователи не найдены.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="text-zinc-400 border-b border-white/10">
                              <tr>
                                <th className="py-3 pr-4">ФИО</th>
                                <th className="py-3 pr-4">Email / Телефон</th>
                                <th className="py-3 pr-4">Выбранное направление</th>
                                <th className="py-3 pr-4">Роль</th>
                                <th className="py-3 pr-4">Профиль тренера</th>
                                <th className="py-3 text-right">Доступ</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/8 text-zinc-200">
                              {filteredUsers.map((u) => {
                                const targetUid = u.uid || String(u.id);
                                const linkedTr =
                                  u.role === 'trainer' && u.trainerId
                                    ? catalog?.trainers.find((t) => t.id === u.trainerId)
                                    : undefined;
                                const directionLabel =
                                  u.role === 'trainer' && linkedTr
                                    ? linkedTr.sportSlugs
                                        .map((s) => sportNameMap.get(s) || s)
                                        .join(', ')
                                    : u.preferredSportSlug
                                      ? sportNameMap.get(u.preferredSportSlug) ||
                                        u.preferredSportSlug
                                      : 'Не выбрано';

                                return (
                                  <tr key={targetUid}>
                                    <td className="py-3 pr-4">
                                      <div className="font-medium text-white">{u.fullName}</div>
                                      <div className="text-[11px] text-zinc-500 font-mono-num">
                                        Рег.: {u.createdAt.slice(0, 10)}
                                      </div>
                                    </td>
                                    <td className="py-3 pr-4">
                                      <div>{u.email}</div>
                                      <div className="text-zinc-400 font-mono-num">{u.phone}</div>
                                    </td>
                                    <td className="py-3 pr-4">
                                      <span
                                        className={
                                          directionLabel === 'Не выбрано'
                                            ? 'text-zinc-500'
                                            : 'text-[#B7F34A] font-medium'
                                        }
                                      >
                                        {directionLabel}
                                      </span>
                                    </td>
                                    <td className="py-3 pr-4">
                                      <select
                                        value={u.role}
                                        onChange={(e) =>
                                          handleRoleChange(targetUid, e.target.value as RoleCode)
                                        }
                                        className="bg-[#0A0B0D] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white"
                                      >
                                        {(
                                          [
                                            'client',
                                            'trainer',
                                            'reception',
                                            'manager',
                                            'admin',
                                            'super_admin',
                                          ] as RoleCode[]
                                        ).map((r) => (
                                          <option key={r} value={r}>
                                            {ROLE_LABELS_RU[r]}
                                          </option>
                                        ))}
                                      </select>
                                    </td>
                                    <td className="py-3 pr-4">
                                      {u.role === 'trainer' ? (
                                        <select
                                          value={u.trainerId || 1}
                                          onChange={(e) =>
                                            handleTrainerLinkChange(
                                              targetUid,
                                              Number(e.target.value)
                                            )
                                          }
                                          className="bg-[#0A0B0D] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white max-w-[180px]"
                                        >
                                          {catalog?.trainers.map((tr) => (
                                            <option key={tr.id} value={tr.id}>
                                              {tr.fullName}
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <span className="text-zinc-500">—</span>
                                      )}
                                    </td>
                                    <td className="py-3 text-right">
                                      <button
                                        type="button"
                                        onClick={() => handleToggleUserActive(u)}
                                        className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                                          u.isActive
                                            ? 'border-[#B7F34A]/40 text-[#B7F34A]'
                                            : 'border-rose-500/40 text-rose-300'
                                        }`}
                                      >
                                        {u.isActive ? 'Активен' : 'Заблокирован'}
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {tab === 'catalog' && catalog && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateFacility}
                className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4"
              >
                <h2 className="font-display text-xl font-bold text-white">
                  Добавить новый спортивный объект
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    required
                    type="text"
                    value={facName}
                    onChange={(e) => setFacName(e.target.value)}
                    placeholder="Название зала"
                    className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white"
                  />
                  <input
                    required
                    type="number"
                    value={facRate}
                    onChange={(e) => setFacRate(Number(e.target.value))}
                    placeholder="Цена в час (сом)"
                    className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white font-mono-num"
                  />
                  <input
                    required
                    type="number"
                    value={facCap}
                    onChange={(e) => setFacCap(Number(e.target.value))}
                    placeholder="Вместимость"
                    className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white font-mono-num"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                >
                  Создать объект
                </button>
              </form>

              <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-3">
                <h3 className="font-semibold text-white">
                  Активные объекты ({catalog.facilities.length})
                </h3>
                <div className="divide-y divide-white/8 text-xs">
                  {catalog.facilities.map((f) => (
                    <div key={f.id} className="py-3 flex justify-between">
                      <div>
                        <div className="text-white font-medium">{f.name}</div>
                        <div className="text-zinc-400">
                          {f.zoneLabel} · до {f.capacity} чел. · {f.areaSqm} м²
                        </div>
                      </div>
                      <div className="font-mono-num text-[#B7F34A]">
                        {formatKgs(f.hourlyRateKgs)}/ч
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'payments' && (
            <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-2xl font-bold text-white">
                Платежи через QR-код (ELQR / MBank · KGS)
              </h2>
              {payments.length === 0 ? (
                <p className="text-sm text-zinc-400">Платёжные операции появятся после первых заказов.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-zinc-400 border-b border-white/10">
                      <tr>
                        <th className="py-3 pr-4">Номер</th>
                        <th className="py-3 pr-4">Клиент</th>
                        <th className="py-3 pr-4">Назначение</th>
                        <th className="py-3 pr-4">Статус</th>
                        <th className="py-3 pr-4 text-right">Сумма</th>
                        <th className="py-3 text-right">Действие</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 text-zinc-200">
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 pr-4 font-mono-num text-[#B7F34A]">{p.reference}</td>
                          <td className="py-3 pr-4">{p.userName}</td>
                          <td className="py-3 pr-4">{p.itemTitle}</td>
                          <td
                            className={`py-3 pr-4 ${
                              PAYMENT_STATUS_META[p.status]?.colorClass || 'text-zinc-300'
                            }`}
                          >
                            {PAYMENT_STATUS_META[p.status]?.label || p.status}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono-num font-semibold">
                            {formatKgs(p.amountKgs)}
                          </td>
                          <td className="py-3 text-right">
                            {p.status === 'pending' ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await confirmQrPaymentInFirestore(p, user);
                                    await loadAll();
                                    pushToast(
                                      'success',
                                      `Платёж ${p.reference} подтверждён.`
                                    );
                                  } catch (err) {
                                    pushToast(
                                      'error',
                                      err instanceof Error
                                        ? err.message
                                        : 'Не удалось подтвердить платёж'
                                    );
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#B7F34A] text-[#0A0B0D] font-semibold hover:bg-[#C8F76E] cursor-pointer"
                              >
                                Подтвердить оплату
                              </button>
                            ) : (
                              <span className="text-zinc-500">Подтверждено</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'attendance' && (
            <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-2xl font-bold text-white">Журнал посещаемости</h2>
              <div className="divide-y divide-white/8 text-xs">
                {attendance.map((a) => (
                  <div key={a.id} className="py-3 flex justify-between">
                    <div>
                      <div className="text-white font-medium">{a.userName}</div>
                      <div className="text-zinc-400">
                        {a.title} · Отметил: {a.markedBy}
                      </div>
                    </div>
                    <div className="font-mono-num text-right text-[#B7F34A]">
                      {a.date} · {a.checkInTime}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'content' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form
                  onSubmit={handleCreateNews}
                  className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-3"
                >
                  <h3 className="font-semibold text-white">Опубликовать новость</h3>
                  <input
                    required
                    type="text"
                    value={newsTitle}
                    onChange={(e) => setNewsTitle(e.target.value)}
                    placeholder="Заголовок новости"
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <textarea
                    required
                    rows={3}
                    value={newsSummary}
                    onChange={(e) => setNewsSummary(e.target.value)}
                    placeholder="Краткое описание..."
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                  >
                    Опубликовать
                  </button>
                </form>

                <form
                  onSubmit={handleCreatePromo}
                  className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-3"
                >
                  <h3 className="font-semibold text-white">Создать промокод</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      required
                      type="text"
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value)}
                      placeholder="ARENA20"
                      className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white uppercase font-mono-num"
                    />
                    <input
                      required
                      type="number"
                      min={5}
                      max={50}
                      value={promoPercent}
                      onChange={(e) => setPromoPercent(Number(e.target.value))}
                      className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono-num"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                  >
                    Активировать акцию
                  </button>
                  <div className="pt-2 space-y-1 text-xs text-zinc-400">
                    {promotions.map((p) => (
                      <div key={p.id}>
                        <span className="font-mono-num text-[#B7F34A]">{p.code}</span> (-
                        {p.discountPercent}%) · {p.title}
                      </div>
                    ))}
                  </div>
                </form>
              </div>

              <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-3">
                <h3 className="font-semibold text-white">Модерация отзывов</h3>
                <div className="divide-y divide-white/8 text-xs">
                  {reviews.map((r) => (
                    <div key={r.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-white font-medium">
                          {r.authorName} · {r.targetName} (★ {r.rating})
                        </div>
                        <div className="text-zinc-400 mt-0.5">{r.comment}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleModerateReview(r.id, r.status === 'published' ? 'hidden' : 'published')
                        }
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-white shrink-0 cursor-pointer"
                      >
                        {r.status === 'published' ? 'Скрыть' : 'Опубликовать'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-3">
                <h3 className="font-semibold text-white">
                  Входящие обращения ({contacts.length})
                </h3>
                <div className="divide-y divide-white/8 text-xs">
                  {contacts.map((c) => (
                    <div key={c.id} className="py-3">
                      <div className="text-white font-medium">
                        {c.name} ({c.phone}) · {c.topic}
                      </div>
                      <div className="text-zinc-400 mt-1">{c.message}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'audit' && (
            <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-2xl font-bold text-white">Журнал аудита действий</h2>
              <div className="divide-y divide-white/8 text-xs">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono-num text-[#B7F34A] mr-2">{log.action}</span>
                      <span className="text-white font-medium">{log.actorName}</span>
                      <span className="text-zinc-400"> ({ROLE_LABELS_RU[log.actorRole]})</span>
                      <div className="text-zinc-400 mt-0.5">{log.details}</div>
                    </div>
                    <div className="font-mono-num text-zinc-500 shrink-0">
                      {log.createdAt.slice(0, 16).replace('T', ' ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'settings' && settingsForm && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4 max-w-2xl"
            >
              <h2 className="font-display text-2xl font-bold text-white">Настройки комплекса</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-zinc-400 mb-1">Телефон</label>
                  <input
                    type="text"
                    value={settingsForm.phone}
                    onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })}
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Email</label>
                  <input
                    type="email"
                    value={settingsForm.email}
                    onChange={(e) => setSettingsForm({ ...settingsForm, email: e.target.value })}
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Открытие</label>
                  <input
                    type="time"
                    value={settingsForm.openTime}
                    onChange={(e) => setSettingsForm({ ...settingsForm, openTime: e.target.value })}
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Закрытие</label>
                  <input
                    type="time"
                    value={settingsForm.closeTime}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, closeTime: e.target.value })
                    }
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Отмена брони (часов до старта)</label>
                  <input
                    type="number"
                    value={settingsForm.bookingCancelHours}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        bookingCancelHours: Number(e.target.value),
                      })
                    }
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">AI-ассистент активен</label>
                  <select
                    value={settingsForm.aiAssistantEnabled ? 'yes' : 'no'}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        aiAssistantEnabled: e.target.value === 'yes',
                      })
                    }
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="yes">Включён</option>
                    <option value="no">Отключён</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
              >
                Сохранить настройки
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
