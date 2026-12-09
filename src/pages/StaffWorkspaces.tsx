import React, { useCallback, useEffect, useState } from 'react';
import { LogOut, Plus } from 'lucide-react';
import { BOOKING_STATUS_META, formatKgs } from '../components/VisualMedia';
import { ROLE_LABELS_RU, useArena } from '../context/ArenaContext';
import { getOffsetDate } from '../data/seedData';
import {
  confirmQrPaymentInFirestore,
  createTrainingSessionInFirestore,
  loadAdminAndStaffData,
  markAttendanceInFirestore,
  updateBookingStatusInFirestore,
} from '../services/firestoreService';
import type {
  AttendanceRecord,
  Booking,
  Payment,
  TrainingEnrollment,
  TrainingSession,
  User,
} from '../types/domain';

export function TrainerDashboardPage() {
  const { user, catalog, refreshCatalog, logout, pushToast, navigate } = useArena();
  const [registeredUsers, setRegisteredUsers] = useState<User[]>([]);
  const [clientSportFilter, setClientSportFilter] = useState<string>('all');
  const [clientSearch, setClientSearch] = useState<string>('');
  const [enrollments, setEnrollments] = useState<
    (TrainingEnrollment & { user: User | null; session: TrainingSession | null })[]
  >([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [newTitle, setNewTitle] = useState('');
  const [newSport, setNewSport] = useState('boxing');
  const [newFacilityId, setNewFacilityId] = useState(5);
  const [newDate, setNewDate] = useState(getOffsetDate(1));
  const [newStart, setNewStart] = useState('18:00');
  const [newEnd] = useState('19:30');
  const [newCap, setNewCap] = useState(14);
  const [creating, setCreating] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await loadAdminAndStaffData(user.role);
      setRegisteredUsers(res.users);
      const userMap = new Map(res.users.map((u) => [u.uid || String(u.id), u]));
      const sessionMap = new Map((catalog?.trainingSessions || []).map((s) => [s.id, s]));
      setEnrollments(
        res.enrollments.map((e) => ({
          ...e,
          user: userMap.get(e.userUid || String(e.userId || '')) || null,
          session: sessionMap.get(e.sessionId) || null,
        }))
      );
      setAttendance(res.attendance);
    } catch {
      // Ignore permission subset errors
    } finally {
      setLoading(false);
    }
  }, [user, catalog?.trainingSessions]);

  const trainerId = user?.trainerId || 1;
  const linkedTrainer = catalog?.trainers.find((t) => t.id === trainerId) || null;

  useEffect(() => {
    if (linkedTrainer?.sportSlugs[0]) {
      setNewSport(linkedTrainer.sportSlugs[0]);
    }
  }, [linkedTrainer]);

  useEffect(() => {
    if (user && ['trainer', 'manager', 'admin', 'super_admin'].includes(user.role)) {
      loadData();
    }
  }, [user, loadData]);

  if (!user || !['trainer', 'manager', 'admin', 'super_admin'].includes(user.role)) {
    return (
      <div className="max-w-[700px] mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold text-white">Кабинет тренера</h1>
        <p className="text-sm text-zinc-400">Требуется авторизация с ролью «Тренер».</p>
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="px-5 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
        >
          Войти
        </button>
      </div>
    );
  }

  const mySessions =
    catalog?.trainingSessions.filter((s) => s.trainerId === trainerId) || [];
  const sportNameMap = new Map((catalog?.sports || []).map((sp) => [sp.slug, sp.name]));
  const mySportSlugs = linkedTrainer?.sportSlugs?.length
    ? linkedTrainer.sportSlugs
    : user.preferredSportSlug
      ? [user.preferredSportSlug]
      : [];
  const mySportNames = mySportSlugs.map((slug) => sportNameMap.get(slug) || slug);

  const normalizedClientSearch = clientSearch.trim().toLowerCase();
  const directionClients = registeredUsers.filter((u) => {
    if (u.role !== 'client' || !u.preferredSportSlug) return false;
    if (!mySportSlugs.includes(u.preferredSportSlug)) return false;
    if (clientSportFilter !== 'all' && u.preferredSportSlug !== clientSportFilter) return false;
    if (normalizedClientSearch) {
      const hay = `${u.fullName} ${u.email} ${u.phone}`.toLowerCase();
      if (!hay.includes(normalizedClientSearch)) return false;
    }
    return true;
  });

  const scopedEnrollments = enrollments.filter((e) => {
    if (e.status !== 'enrolled') return false;
    if (!e.session) return true;
    return e.session.trainerId === trainerId || mySportSlugs.includes(e.session.sportSlug);
  });

  const handleMarkAttendance = async (
    userUid: string,
    userName: string,
    sessionId: number,
    title: string,
    status: 'present' | 'absent' | 'late'
  ) => {
    try {
      await markAttendanceInFirestore(user, {
        userUid,
        userName,
        sourceType: 'training',
        sourceId: sessionId,
        title,
        status,
      });
      await loadData();
      pushToast('success', 'Посещаемость сохранена в Firestore.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка отметки');
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await createTrainingSessionInFirestore({
        title: newTitle,
        sportSlug: newSport,
        trainerId,
        facilityId: newFacilityId,
        date: newDate,
        startTime: newStart,
        endTime: newEnd,
        capacity: newCap,
        skillLevel: 'intermediate',
        priceKgs: 850,
        description: 'Тренировка под руководством тренера ARENA SPORT.',
      });
      setNewTitle('');
      await Promise.all([refreshCatalog(), loadData()]);
      pushToast('success', 'Тренировка добавлена в расписание.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка создания');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <div className="text-xs text-[#B7F34A]">{ROLE_LABELS_RU[user.role]} · Рабочее место</div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1">
            {user.fullName}
          </h1>
          {linkedTrainer && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-300 mt-1.5">
              <span>
                Профиль: <strong className="text-white">{linkedTrainer.fullName}</strong> (
                {linkedTrainer.specialization})
              </span>
              <span className="font-mono-num text-[#B7F34A]">
                {formatKgs(linkedTrainer.hourlyPersonalRateKgs)}/ч
              </span>
              <span className="text-zinc-400">
                Дни: {linkedTrainer.workingDays.join(', ')}
              </span>
            </div>
          )}
          <p className="text-xs text-zinc-400 mt-1">
            Управление своими группами и отметка посещаемости. Доступ к финансовым отчётам закрыт
            правилами безопасности Firestore.
          </p>
        </div>
        <button
          type="button"
          onClick={() => logout()}
          className="px-4 py-2.5 rounded-xl border border-white/15 text-xs text-zinc-300 hover:text-white inline-flex items-center gap-2 self-start cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Выйти</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Клиенты и курсанты моего направления
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Направления: <span className="text-[#B7F34A]">{mySportNames.join(' · ') || 'Не указаны'}</span>{' '}
                  · Найдено: <span className="font-mono-num text-white">{directionClients.length}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadData()}
                className="px-3.5 py-2 rounded-xl border border-white/15 text-xs text-zinc-200 hover:text-white hover:bg-white/5 self-start cursor-pointer"
              >
                Обновить
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="search"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Поиск клиента по ФИО, телефону или email..."
                className="flex-1 bg-[#0A0B0D] border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white"
              />
              {mySportSlugs.length > 1 && (
                <select
                  value={clientSportFilter}
                  onChange={(e) => setClientSportFilter(e.target.value)}
                  className="bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value="all">Все мои направления</option>
                  {mySportSlugs.map((slug) => (
                    <option key={slug} value={slug}>
                      {sportNameMap.get(slug) || slug}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {loading ? (
              <div className="h-24 rounded-xl bg-white/5 animate-pulse" />
            ) : directionClients.length === 0 ? (
              <p className="text-sm text-zinc-400">
                Клиентов и курсантов, выбравших ваше направление, пока нет.
              </p>
            ) : (
              <div className="divide-y divide-white/8">
                {directionClients.map((client) => {
                  const clientUid = client.uid || String(client.id);
                  const chosenSportName =
                    sportNameMap.get(client.preferredSportSlug || '') ||
                    client.preferredSportSlug ||
                    '—';
                  const hasEnrolledSession = scopedEnrollments.some(
                    (e) => (e.userUid || String(e.userId || '')) === clientUid
                  );

                  return (
                    <div
                      key={clientUid}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-white">{client.fullName}</span>
                          <span className="text-xs text-[#B7F34A]">· {chosenSportName}</span>
                          {hasEnrolledSession && (
                            <span className="text-[11px] text-emerald-300">
                              · Записан на занятие
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400 font-mono-num">
                          {client.phone} · {client.email}
                        </div>
                      </div>
                      <div className="text-xs text-zinc-500 font-mono-num shrink-0">
                        Рег.: {client.createdAt.slice(0, 10)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-2xl font-bold text-white">Мои тренировки</h2>
            {mySessions.length === 0 ? (
              <p className="text-sm text-zinc-400">Занятия пока не назначены.</p>
            ) : (
              <div className="divide-y divide-white/8">
                {mySessions.map((s) => (
                  <div key={s.id} className="py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-mono-num text-[#B7F34A]">
                        {s.date} · {s.startTime}–{s.endTime}
                      </div>
                      <div className="font-semibold text-white mt-0.5">{s.title}</div>
                      <div className="text-xs text-zinc-400 font-mono-num">
                        Записано: {s.enrolledCount} из {s.capacity}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-xl font-bold text-white">
              Записавшиеся участники (отметка посещаемости)
            </h3>
            {loading ? (
              <div className="h-24 rounded-xl bg-white/5 animate-pulse" />
            ) : scopedEnrollments.length === 0 ? (
              <p className="text-sm text-zinc-400">Активных записей пока нет.</p>
            ) : (
              <div className="divide-y divide-white/8">
                {scopedEnrollments.map((enr) => {
                    const targetUid = enr.userUid || String(enr.userId || '');
                    const targetName = enr.user?.fullName || enr.userName || 'Клиент';
                    const targetTitle = enr.session?.title || enr.sessionTitle || 'Тренировка';
                    return (
                      <div
                        key={enr.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-semibold text-sm text-white">{targetName}</div>
                          <div className="text-xs text-zinc-400">
                            {targetTitle} {enr.session?.date ? `· ${enr.session.date}` : ''}
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleMarkAttendance(
                                targetUid,
                                targetName,
                                enr.sessionId,
                                targetTitle,
                                'present'
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                          >
                            Присутствовал
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleMarkAttendance(
                                targetUid,
                                targetName,
                                enr.sessionId,
                                targetTitle,
                                'absent'
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-zinc-300 cursor-pointer"
                          >
                            Не явился
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleCreateSession}
            className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-xs text-[#B7F34A] font-semibold">
              <Plus className="w-4 h-4" />
              <span>Добавить тренировку в расписание</span>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Название занятия</label>
              <input
                required
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Вечерний спарринг и ОФП"
                className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Вид спорта</label>
                <select
                  value={newSport}
                  onChange={(e) => setNewSport(e.target.value)}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                >
                  {catalog?.sports.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Зал</label>
                <select
                  value={newFacilityId}
                  onChange={(e) => setNewFacilityId(Number(e.target.value))}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                >
                  {catalog?.facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Дата</label>
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-2 py-2 text-xs text-white font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Начало</label>
                <input
                  type="time"
                  value={newStart}
                  onChange={(e) => setNewStart(e.target.value)}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-2 py-2 text-xs text-white font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Мест</label>
                <input
                  type="number"
                  min={2}
                  max={40}
                  value={newCap}
                  onChange={(e) => setNewCap(Number(e.target.value))}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-2 py-2 text-xs text-white font-mono-num"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={creating}
              className="w-full py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
            >
              {creating ? 'Сохранение...' : 'Создать тренировку'}
            </button>
          </form>

          <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-3">
            <h3 className="font-semibold text-white text-sm">Журнал отметок</h3>
            <div className="divide-y divide-white/8 text-xs">
              {attendance.slice(0, 5).map((a) => (
                <div key={a.id} className="py-2.5 flex justify-between">
                  <div>
                    <div className="text-white font-medium">{a.userName}</div>
                    <div className="text-zinc-500">{a.title}</div>
                  </div>
                  <div className="text-right font-mono-num text-[#B7F34A]">
                    {a.date} · {a.checkInTime}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReceptionDashboardPage() {
  const { user, logout, pushToast, navigate } = useArena();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadBookings = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await loadAdminAndStaffData(user.role);
      setBookings(res.bookings);
      setPayments(res.payments);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user && ['reception', 'manager', 'admin', 'super_admin'].includes(user.role)) {
      loadBookings();
    }
  }, [user, loadBookings]);

  if (!user || !['reception', 'manager', 'admin', 'super_admin'].includes(user.role)) {
    return (
      <div className="max-w-[700px] mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold text-white">Стойка ресепшн</h1>
        <p className="text-sm text-zinc-400">Требуется авторизация с ролью «Ресепшн».</p>
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="px-5 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
        >
          Войти
        </button>
      </div>
    );
  }

  const handleStatus = async (booking: Booking, status: Booking['status']) => {
    try {
      await updateBookingStatusInFirestore(booking, status, user);
      await loadBookings();
      pushToast('success', `Статус бронирования обновлён (${BOOKING_STATUS_META[status].label}).`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка обновления');
    }
  };

  const handleCheckIn = async (b: Booking) => {
    try {
      await markAttendanceInFirestore(user, {
        userUid: b.userUid || String(b.userId || ''),
        userName: b.userName,
        sourceType: 'booking',
        sourceId: b.id,
        title: `${b.facilityName} (${b.code})`,
        status: 'present',
      });
      if (b.status === 'pending') {
        await updateBookingStatusInFirestore(b, 'confirmed', user);
      }
      await loadBookings();
      pushToast('success', `Визит клиента ${b.userName} зарегистрирован.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка регистрации визита');
    }
  };

  const filtered = bookings.filter(
    (b) =>
      b.code.toLowerCase().includes(search.toLowerCase()) ||
      b.userName.toLowerCase().includes(search.toLowerCase()) ||
      b.facilityName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <div className="text-xs text-[#B7F34A]">
            {ROLE_LABELS_RU[user.role]} · Стойка администратора зала
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1">
            {user.fullName}
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Регистрация прихода гостей, подтверждение оплат по QR-коду (ELQR / MBank) и управление
            текущими бронями. Системные настройки и аудит-логи скрыты правилами Firestore.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigate('/booking')}
            className="px-4 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
          >
            Создать бронь гостю
          </button>
          <button
            type="button"
            onClick={() => logout()}
            className="px-4 py-2.5 rounded-xl border border-white/15 text-xs text-zinc-300 cursor-pointer"
          >
            Выйти
          </button>
        </div>
      </div>

      <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-bold text-white">Журнал бронирований</h2>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по коду AR-, имени или залу..."
            className="bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2 text-xs text-white sm:w-72"
          />
        </div>

        {loading ? (
          <div className="h-32 rounded-xl bg-white/5 animate-pulse" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-400 border-b border-white/10">
                <tr>
                  <th className="py-3 pr-4">Код</th>
                  <th className="py-3 pr-4">Клиент</th>
                  <th className="py-3 pr-4">Объект и время</th>
                  <th className="py-3 pr-4">Статус</th>
                  <th className="py-3 pr-4 text-right">Сумма</th>
                  <th className="py-3 text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8 text-zinc-200">
                {filtered.map((b) => (
                  <tr key={b.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 pr-4 font-mono-num text-[#B7F34A] font-semibold">
                      {b.code}
                    </td>
                    <td className="py-3.5 pr-4">
                      <div className="font-medium text-white">{b.userName}</div>
                      <div className="text-zinc-400 font-mono-num">{b.userPhone}</div>
                    </td>
                    <td className="py-3.5 pr-4">
                      <div>{b.facilityName}</div>
                      <div className="text-zinc-400 font-mono-num">
                        {b.date} · {b.startTime}–{b.endTime}
                      </div>
                    </td>
                    <td className={`py-3.5 pr-4 ${BOOKING_STATUS_META[b.status].colorClass}`}>
                      {BOOKING_STATUS_META[b.status].label}
                    </td>
                    <td className="py-3.5 pr-4 text-right font-mono-num font-semibold">
                      {formatKgs(b.totalPriceKgs)}
                    </td>
                    <td className="py-3.5 text-right space-x-1.5 whitespace-nowrap">
                      {(b.status === 'pending' || b.status === 'confirmed') && (
                        <button
                          type="button"
                          onClick={() => handleCheckIn(b)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#B7F34A] text-[#0A0B0D] font-semibold cursor-pointer"
                        >
                          Пришёл
                        </button>
                      )}
                      {b.status === 'confirmed' && (
                        <button
                          type="button"
                          onClick={() => handleStatus(b, 'completed')}
                          className="px-2.5 py-1.5 rounded-lg border border-white/15 text-white cursor-pointer"
                        >
                          Завершить
                        </button>
                      )}
                      {(b.status === 'pending' || b.status === 'confirmed') && (
                        <button
                          type="button"
                          onClick={() => handleStatus(b, 'cancelled')}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-500/40 text-rose-300 cursor-pointer"
                        >
                          Отмена
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {payments.filter((p) => p.status === 'pending').length > 0 && (
        <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-2xl font-bold text-white">
            Ожидают подтверждения оплаты по QR-коду (ELQR)
          </h2>
          <div className="divide-y divide-white/8 text-xs">
            {payments
              .filter((p) => p.status === 'pending')
              .map((p) => (
                <div
                  key={p.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-mono-num text-[#B7F34A] font-semibold">{p.reference}</div>
                    <div className="text-white font-medium mt-0.5">{p.itemTitle}</div>
                    <div className="text-zinc-400">{p.userName}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num text-sm font-bold text-white">
                      {formatKgs(p.amountKgs)}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await confirmQrPaymentInFirestore(p, user);
                          await loadBookings();
                          pushToast('success', `Платёж ${p.reference} подтверждён.`);
                        } catch (err) {
                          pushToast(
                            'error',
                            err instanceof Error ? err.message : 'Ошибка подтверждения оплаты'
                          );
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#B7F34A] text-[#0A0B0D] font-semibold hover:bg-[#C8F76E] cursor-pointer"
                    >
                      Подтвердить QR-оплату
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
