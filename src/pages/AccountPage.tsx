import React, { useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  Clock,
  CreditCard,
  Dumbbell,
  KeyRound,
  LogOut,
  Settings,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  QrPaymentModal,
  type ActiveQrPayment,
} from '../components/QrPaymentModal';
import {
  BOOKING_STATUS_META,
  PAYMENT_STATUS_META,
  formatKgs,
} from '../components/VisualMedia';
import { ROLE_LABELS_RU, useArena } from '../context/ArenaContext';
import {
  cancelBookingInFirestore,
  cancelTrainingEnrollmentInFirestore,
  markNotificationReadInFirestore,
  redeemInviteCodeInFirestore,
  submitRoleRequestInFirestore,
  updateOwnProfile,
} from '../services/firestoreService';
import type { Booking, Payment } from '../types/domain';

type AccountTab =
  | 'overview'
  | 'bookings'
  | 'trainings'
  | 'memberships'
  | 'attendance'
  | 'notifications'
  | 'profile';

export function AccountPage() {
  const {
    user,
    activeMembership,
    accountData,
    refreshAccount,
    refreshCatalog,
    reloadAuthUser,
    catalog,
    logout,
    pushToast,
    navigate,
  } = useArena();

  const [tab, setTab] = useState<AccountTab>('overview');
  const [bookingFilter, setBookingFilter] = useState<string>('all');
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [preferredSportSlug, setPreferredSportSlug] = useState(user?.preferredSportSlug || 'boxing');
  const [savingProfile, setSavingProfile] = useState(false);
  const [activeQrPayment, setActiveQrPayment] = useState<ActiveQrPayment | null>(null);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [redeemingCode, setRedeemingCode] = useState(false);
  const [reqRole, setReqRole] = useState<'trainer' | 'admin'>('trainer');
  const [reqTrainerId, setReqTrainerId] = useState<number>(1);
  const [submittingRoleReq, setSubmittingRoleReq] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setPhone(user.phone);
      setPreferredSportSlug(user.preferredSportSlug || 'boxing');
      refreshAccount();
    }
  }, [user, refreshAccount]);

  if (!user) {
    return (
      <div className="max-w-[700px] mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold text-white">Личный кабинет</h1>
        <p className="text-sm text-zinc-400">
          Войдите в аккаунт или зарегистрируйтесь, чтобы управлять бронированиями, абонементом и
          расписанием тренировок.
        </p>
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="px-6 py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold cursor-pointer"
        >
          Перейти ко входу
        </button>
      </div>
    );
  }

  const bookings = accountData?.bookings || [];
  const filteredBookings =
    bookingFilter === 'all' ? bookings : bookings.filter((b) => b.status === bookingFilter);
  const enrollments = accountData?.enrollments || [];
  const payments = accountData?.payments || [];
  const attendance = accountData?.attendance || [];
  const notifications = accountData?.notifications || [];
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleCancelBooking = async (booking: Booking) => {
    try {
      await cancelBookingInFirestore(booking, user);
      await refreshAccount();
      pushToast('info', 'Бронирование отменено, слоты освобождены.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка отмены');
    }
  };

  const handleCancelEnrollment = async (sessionId: number) => {
    try {
      await cancelTrainingEnrollmentInFirestore(user, sessionId, activeMembership);
      await Promise.all([refreshAccount(), refreshCatalog()]);
      pushToast('info', 'Запись на тренировку отменена.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка отмены');
    }
  };

  const handleOpenQrForBooking = (b: Booking) => {
    setActiveQrPayment({
      amountKgs: b.totalPriceKgs,
      title: `Бронь ${b.code} · ${b.facilityName}`,
      kind: 'booking',
      relatedRecordId: String(b.id),
    });
  };

  const handleOpenQrForPayment = (p: Payment) => {
    const id = String(p.id);
    setActiveQrPayment({
      amountKgs: p.amountKgs,
      title: p.itemTitle,
      kind: p.kind,
      relatedRecordId: String(p.relatedRecordId || id),
      paymentId: id,
    });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateOwnProfile(user.uid || String(user.id), {
        fullName,
        phone,
        preferredSportSlug,
      });
      await reloadAuthUser();
      await refreshAccount();
      pushToast('success', 'Профиль сохранён в базе Firestore.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleQuickDirectionSave = async (nextSlug: string) => {
    setPreferredSportSlug(nextSlug);
    setSavingProfile(true);
    try {
      await updateOwnProfile(user.uid || String(user.id), {
        fullName: user.fullName,
        phone: user.phone || '+996 555 000 000',
        preferredSportSlug: nextSlug,
      });
      await reloadAuthUser();
      await refreshAccount();
      const sportName = catalog?.sports.find((s) => s.slug === nextSlug)?.name || nextSlug;
      pushToast('success', `Направление «${sportName}» выбрано и передано тренеру и администратору.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка сохранения направления');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleReadNotification = async (id: string | number) => {
    await markNotificationReadInFirestore(String(id)).catch(() => undefined);
    await refreshAccount();
  };

  const handleRedeemInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCodeInput.trim()) return;
    setRedeemingCode(true);
    try {
      const grantedRole = await redeemInviteCodeInFirestore(user, inviteCodeInput.trim(), {
        trainerLinkMode: roleRequest?.trainerLinkMode || 'existing',
        existingTrainerId: roleRequest?.existingTrainerId || reqTrainerId,
        newTrainerDraft: roleRequest?.newTrainerDraft,
      });
      setInviteCodeInput('');
      await Promise.all([reloadAuthUser(), refreshCatalog(), refreshAccount()]);
      pushToast('success', `Роль «${ROLE_LABELS_RU[grantedRole]}» активирована!`);
      if (grantedRole === 'trainer') navigate('/trainer');
      else if (grantedRole === 'admin') navigate('/admin');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка активации кода');
    } finally {
      setRedeemingCode(false);
    }
  };

  const handleSubmitRoleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingRoleReq(true);
    try {
      await submitRoleRequestInFirestore(user, {
        requestedRole: reqRole,
        trainerLinkMode: reqRole === 'trainer' ? 'existing' : undefined,
        existingTrainerId: reqRole === 'trainer' ? reqTrainerId : undefined,
      });
      await refreshAccount();
      pushToast(
        'success',
        `Заявка на роль «${ROLE_LABELS_RU[reqRole]}» отправлена администратору.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка отправки заявки');
    } finally {
      setSubmittingRoleReq(false);
    }
  };

  const roleRequest = accountData?.roleRequest || null;

  const navItems: { id: AccountTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Обзор', icon: <UserCheck className="w-4 h-4" /> },
    { id: 'bookings', label: 'Бронирования', icon: <Calendar className="w-4 h-4" /> },
    { id: 'trainings', label: 'Тренировки', icon: <Dumbbell className="w-4 h-4" /> },
    { id: 'memberships', label: 'Абонемент и чеки', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'attendance', label: 'Посещаемость', icon: <UserCheck className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: unreadCount > 0 ? `Уведомления (${unreadCount})` : 'Уведомления',
      icon: <Bell className="w-4 h-4" />,
    },
    { id: 'profile', label: 'Профиль', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-8 border-b border-white/10">
        <div>
          <div className="text-xs text-[#B7F34A]">
            {ROLE_LABELS_RU[user.role]} · {user.email}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1">
            {user.fullName}
          </h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate('/booking')}
            className="px-4 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
          >
            Новое бронирование
          </button>
          <button
            type="button"
            onClick={() => logout()}
            className="px-4 py-2.5 rounded-xl border border-white/15 text-xs font-medium text-zinc-300 hover:text-white inline-flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Выйти</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-8">
        <aside className="lg:col-span-3 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-[#B7F34A] text-[#0A0B0D]'
                  : 'text-zinc-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </aside>

        <div className="lg:col-span-9 space-y-6">
          {roleRequest && user.role === 'client' && roleRequest.status !== 'approved' && (
            <div className="bg-[#13151A] border border-[#B7F34A]/35 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  {roleRequest.status === 'pending' ? (
                    <Clock className="w-5 h-5 text-[#B7F34A] shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-white">
                      Заявка на роль «{ROLE_LABELS_RU[roleRequest.requestedRole]}»:{' '}
                      <span
                        className={
                          roleRequest.status === 'pending' ? 'text-[#B7F34A]' : 'text-rose-400'
                        }
                      >
                        {roleRequest.status === 'pending' ? 'На рассмотрении' : 'Отклонена'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400">
                      {roleRequest.status === 'pending'
                        ? 'Администратор комплекса рассмотрит заявку в ближайшее время. Вы можете ускорить активацию, если у вас есть код доступа.'
                        : 'Администратор отклонил заявку. Вы можете активировать роль по коду доступа или уточнить на ресепшн.'}
                    </p>
                  </div>
                </div>
              </div>

              <form onSubmit={handleRedeemInvite} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                  placeholder="Введите код доступа (например ARENA-TR-XXXXXX)"
                  className="flex-1 bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2 text-xs text-white uppercase font-mono-num"
                />
                <button
                  type="submit"
                  disabled={redeemingCode || inviteCodeInput.trim().length < 4}
                  className="px-4 py-2 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold hover:bg-[#C8F76E] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{redeemingCode ? 'Проверка...' : 'Активировать по коду'}</span>
                </button>
              </form>
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#13151A] border border-white/10 rounded-xl p-5">
                  <div className="text-xs text-zinc-400">Абонемент</div>
                  <div className="font-display text-2xl font-bold text-[#B7F34A] mt-1">
                    {activeMembership ? activeMembership.planName : 'Нет активного'}
                  </div>
                  <div className="text-xs text-zinc-400 mt-1 font-mono-num">
                    {activeMembership ? `до ${activeMembership.endDate}` : 'Оформите тариф'}
                  </div>
                </div>
                <div className="bg-[#13151A] border border-white/10 rounded-xl p-5">
                  <div className="text-xs text-zinc-400">Остаток занятий</div>
                  <div className="font-mono-num text-2xl font-bold text-white mt-1">
                    {activeMembership
                      ? activeMembership.remainingSessions === 'unlimited'
                        ? 'Безлимит'
                        : activeMembership.remainingSessions
                      : 0}
                  </div>
                  <div className="text-xs text-zinc-400 mt-1">По групповым программам</div>
                </div>
                <div className="bg-[#13151A] border border-white/10 rounded-xl p-5">
                  <div className="text-xs text-zinc-400">Бронирований</div>
                  <div className="font-mono-num text-2xl font-bold text-white mt-1">
                    {bookings.length}
                  </div>
                  <div className="text-xs text-zinc-400 mt-1">Сохранено в Firestore</div>
                </div>
                <div className="bg-[#13151A] border border-white/10 rounded-xl p-5">
                  <div className="text-xs text-zinc-400">Посещений</div>
                  <div className="font-mono-num text-2xl font-bold text-white mt-1">
                    {attendance.length}
                  </div>
                  <div className="text-xs text-zinc-400 mt-1">Подтверждено в системе</div>
                </div>
              </div>

              <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs text-[#B7F34A] font-medium">
                    Направление подготовки (вид спорта)
                  </div>
                  <h2 className="font-display text-xl font-bold text-white">
                    {catalog?.sports.find((s) => s.slug === (user.preferredSportSlug || preferredSportSlug))
                      ?.name || 'Не выбрано'}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Выбранное направление видят администратор комплекса и профильные тренеры этой
                    дисциплины.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                  <select
                    value={preferredSportSlug}
                    onChange={(e) => setPreferredSportSlug(e.target.value)}
                    disabled={savingProfile}
                    aria-label="Выбор спортивного направления"
                    className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white min-w-[200px]"
                  >
                    {catalog?.sports.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={() => handleQuickDirectionSave(preferredSportSlug)}
                    className="px-4 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold hover:bg-[#C8F76E] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {savingProfile ? 'Сохранение...' : 'Выбрать направление'}
                  </button>
                </div>
              </div>

              <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-bold text-white">
                    Последние бронирования
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('bookings')}
                    className="text-xs text-[#B7F34A] hover:underline cursor-pointer"
                  >
                    Все бронирования →
                  </button>
                </div>
                {bookings.length === 0 ? (
                  <p className="text-sm text-zinc-400">У вас пока нет бронирований.</p>
                ) : (
                  <div className="divide-y divide-white/8">
                    {bookings.slice(0, 3).map((b) => (
                      <div key={b.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                        <div>
                          <div className="font-semibold text-white">{b.facilityName}</div>
                          <div className="text-xs text-zinc-400 font-mono-num">
                            {b.code} · {b.date} · {b.startTime}–{b.endTime}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono-num font-semibold text-white">
                            {formatKgs(b.totalPriceKgs)}
                          </div>
                          <div className={`text-xs ${BOOKING_STATUS_META[b.status].colorClass}`}>
                            {BOOKING_STATUS_META[b.status].label}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'bookings' && (
            <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl font-bold text-white">Мои бронирования</h2>
                <select
                  value={bookingFilter}
                  onChange={(e) => setBookingFilter(e.target.value)}
                  className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value="all">Все статусы</option>
                  <option value="confirmed">Подтверждено</option>
                  <option value="pending">Ожидает оплаты</option>
                  <option value="completed">Завершено</option>
                  <option value="cancelled">Отменено</option>
                  <option value="expired">Истекло</option>
                </select>
              </div>

              {filteredBookings.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm text-zinc-400">Бронирования не найдены.</p>
                  <button
                    type="button"
                    onClick={() => navigate('/booking')}
                    className="px-4 py-2 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                  >
                    Забронировать зал
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-white/8">
                  {filteredBookings.map((b) => (
                    <div
                      key={b.id}
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs font-mono-num">
                          <span className="text-[#B7F34A]">{b.code}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-zinc-300">
                            {b.date} · {b.startTime}–{b.endTime}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={BOOKING_STATUS_META[b.status].colorClass}>
                            {BOOKING_STATUS_META[b.status].label}
                          </span>
                        </div>
                        <div className="font-semibold text-white">{b.facilityName}</div>
                        <div className="text-xs text-zinc-400">
                          Участников: {b.participantsCount} ·{' '}
                          {PAYMENT_STATUS_META[b.paymentStatus]?.label || b.paymentStatus}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono-num text-base font-bold text-white">
                          {formatKgs(b.totalPriceKgs)}
                        </span>
                        {b.paymentStatus === 'pending' && b.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleOpenQrForBooking(b)}
                            className="px-3 py-1.5 rounded-lg bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                          >
                            Оплатить по QR-коду
                          </button>
                        )}
                        {(b.status === 'pending' || b.status === 'confirmed') && (
                          <button
                            type="button"
                            onClick={() => handleCancelBooking(b)}
                            className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-xs text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                          >
                            Отменить
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'trainings' && (
            <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-bold text-white">
                  Записи на тренировки
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/schedule')}
                  className="text-xs text-[#B7F34A] hover:underline cursor-pointer"
                >
                  Выбрать занятие →
                </button>
              </div>
              {enrollments.length === 0 ? (
                <p className="text-sm text-zinc-400">Вы пока не записаны на групповые тренировки.</p>
              ) : (
                <div className="divide-y divide-white/8">
                  {enrollments.map((enr) => (
                    <div
                      key={enr.id}
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div>
                        <div className="text-xs font-mono-num text-[#B7F34A]">
                          {enr.session?.date} · {enr.session?.startTime}–{enr.session?.endTime}
                        </div>
                        <div className="font-semibold text-white mt-0.5">
                          {enr.session?.title || enr.sessionTitle || `Тренировка #${enr.sessionId}`}
                        </div>
                        <div className="text-xs text-zinc-400 mt-0.5">
                          Статус: {enr.status === 'enrolled' ? 'Записан' : 'Отменено'} · Оплата:{' '}
                          {enr.paymentMode === 'membership'
                            ? 'Квота абонемента'
                            : enr.paymentMode === 'qr_code'
                              ? 'QR-код (ELQR)'
                              : enr.paymentMode === 'stripe_card'
                                ? 'Картой (Stripe)'
                                : 'На ресепшн'}
                        </div>
                      </div>
                      {enr.status === 'enrolled' && (
                        <button
                          type="button"
                          onClick={() => handleCancelEnrollment(enr.sessionId)}
                          className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-xs text-rose-300 hover:bg-rose-500/10 cursor-pointer self-start sm:self-center"
                        >
                          Отменить запись
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'memberships' && (
            <div className="space-y-6">
              <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[#B7F34A]">Текущий статус карты</div>
                  <h2 className="font-display text-2xl font-bold text-white mt-1">
                    {activeMembership ? `Тариф ${activeMembership.planName}` : 'Нет активного абонемента'}
                  </h2>
                  {activeMembership && (
                    <p className="text-xs text-zinc-400 mt-1 font-mono-num">
                      Срок: {activeMembership.startDate} — {activeMembership.endDate} · Осталось
                      занятий:{' '}
                      {activeMembership.remainingSessions === 'unlimited'
                        ? 'Безлимит'
                        : activeMembership.remainingSessions}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/memberships')}
                  className="px-5 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                >
                  Продлить / Сменить тариф
                </button>
              </div>

              <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
                <h3 className="font-display text-xl font-bold text-white">История платежей</h3>
                {payments.length === 0 ? (
                  <p className="text-sm text-zinc-400">Операций пока нет.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-zinc-400 border-b border-white/10">
                        <tr>
                          <th className="py-2.5 pr-4">Номер</th>
                          <th className="py-2.5 pr-4">Назначение</th>
                          <th className="py-2.5 pr-4">Статус</th>
                          <th className="py-2.5 pr-4 text-right">Сумма (KGS)</th>
                          <th className="py-2.5 text-right">Оплата</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8 text-zinc-200">
                        {payments.map((p) => (
                          <tr key={p.id}>
                            <td className="py-3 pr-4 font-mono-num text-[#B7F34A]">{p.reference}</td>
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
                                  onClick={() => handleOpenQrForPayment(p)}
                                  className="px-2.5 py-1 rounded-lg bg-[#B7F34A] text-[#0A0B0D] font-semibold cursor-pointer"
                                >
                                  Оплатить по QR-коду
                                </button>
                              ) : (
                                <span className="text-zinc-500">
                                  {p.provider === 'qr_code'
                                    ? 'QR-код (ELQR)'
                                    : p.provider === 'stripe'
                                      ? 'Stripe'
                                      : 'Ресепшн'}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'attendance' && (
            <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-2xl font-bold text-white">История посещений</h2>
              {attendance.length === 0 ? (
                <p className="text-sm text-zinc-400">Визиты ещё не зафиксированы.</p>
              ) : (
                <div className="divide-y divide-white/8">
                  {attendance.map((a) => (
                    <div key={a.id} className="py-3.5 flex items-center justify-between text-sm">
                      <div>
                        <div className="font-semibold text-white">{a.title}</div>
                        <div className="text-xs text-zinc-400">Отметил: {a.markedBy}</div>
                      </div>
                      <div className="text-right font-mono-num text-xs">
                        <div className="text-white">
                          {a.date} · {a.checkInTime}
                        </div>
                        <div className="text-[#B7F34A]">
                          {a.status === 'present' ? 'Присутствовал' : a.status}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'notifications' && (
            <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-2xl font-bold text-white">Уведомления</h2>
              {notifications.length === 0 ? (
                <p className="text-sm text-zinc-400">Новых уведомлений нет.</p>
              ) : (
                <div className="space-y-3">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-4 rounded-xl border flex items-start justify-between gap-4 ${
                        n.isRead
                          ? 'bg-[#0A0B0D] border-white/8 text-zinc-400'
                          : 'bg-[#171B15] border-[#B7F34A]/40 text-white'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-sm">{n.title}</div>
                        <div className="text-xs mt-1 opacity-90">{n.message}</div>
                      </div>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => handleReadNotification(n.id)}
                          className="text-xs text-[#B7F34A] hover:underline shrink-0 cursor-pointer"
                        >
                          Прочитано
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'profile' && (
            <div className="space-y-6 max-w-xl">
              <form
                onSubmit={handleSaveProfile}
                className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4"
              >
                <h2 className="font-display text-2xl font-bold text-white">Редактирование профиля</h2>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">ФИО</label>
                  <input
                    required
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Телефон</label>
                  <input
                    required
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Направление (вид спорта)</label>
                  <select
                    value={preferredSportSlug}
                    onChange={(e) => setPreferredSportSlug(e.target.value)}
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                  >
                    {catalog?.sports.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-6 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                >
                  {savingProfile ? 'Сохранение...' : 'Сохранить изменения'}
                </button>
              </form>

              {user.role === 'client' && (
                <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-5">
                  <div>
                    <h3 className="font-display text-xl font-bold text-white">
                      Доступ тренера или администратора
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1">
                      Активируйте роль сотрудника по коду доступа или отправьте заявку на
                      рассмотрение администратору.
                    </p>
                  </div>

                  <form onSubmit={handleRedeemInvite} className="space-y-2.5">
                    <label className="block text-xs text-zinc-400">У меня есть код доступа</label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={inviteCodeInput}
                        onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                        placeholder="ARENA-TR-XXXXXX"
                        className="flex-1 bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-xs text-white uppercase font-mono-num"
                      />
                      <button
                        type="submit"
                        disabled={redeemingCode || inviteCodeInput.trim().length < 4}
                        className="px-4 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        {redeemingCode ? 'Проверка...' : 'Активировать'}
                      </button>
                    </div>
                  </form>

                  {(!roleRequest || roleRequest.status === 'rejected') && (
                    <form
                      onSubmit={handleSubmitRoleRequest}
                      className="pt-4 border-t border-white/10 space-y-3"
                    >
                      <label className="block text-xs text-zinc-400">
                        Или отправить заявку администратору
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <select
                          value={reqRole}
                          onChange={(e) => setReqRole(e.target.value as 'trainer' | 'admin')}
                          className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white"
                        >
                          <option value="trainer">Тренер</option>
                          <option value="admin">Администратор</option>
                        </select>
                        {reqRole === 'trainer' && (
                          <select
                            value={reqTrainerId}
                            onChange={(e) => setReqTrainerId(Number(e.target.value))}
                            className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white"
                          >
                            {catalog?.trainers.map((tr) => (
                              <option key={tr.id} value={tr.id}>
                                {tr.fullName}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={submittingRoleReq}
                        className="px-4 py-2 rounded-xl border border-white/15 text-xs text-white hover:border-[#B7F34A] cursor-pointer"
                      >
                        {submittingRoleReq ? 'Отправка...' : 'Отправить заявку на роль'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {activeQrPayment && (
        <QrPaymentModal
          payment={activeQrPayment}
          userUid={user.uid || String(user.id)}
          onClose={() => setActiveQrPayment(null)}
          onError={(msg) => pushToast('error', msg)}
          onConfirmed={async () => {
            await refreshAccount();
            setActiveQrPayment(null);
            pushToast(
              'success',
              'Подтверждение оплаты по QR-коду отправлено администратору на проверку.'
            );
          }}
        />
      )}
    </div>
  );
}
