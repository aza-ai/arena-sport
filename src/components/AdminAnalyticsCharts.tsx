import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { RefreshCw } from 'lucide-react';
import { formatKgs } from './VisualMedia';
import type { CatalogResponse } from '../services/api';
import type {
  AttendanceRecord,
  Booking,
  Payment,
  TrainingEnrollment,
  User,
} from '../types/domain';

interface AdminAnalyticsChartsProps {
  attendance: AttendanceRecord[];
  bookings: Booking[];
  enrollments: TrainingEnrollment[];
  payments: Payment[];
  users: User[];
  catalog: CatalogResponse;
  canViewPayments: boolean;
  onRefresh: () => Promise<void> | void;
}

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDateShiftIso(daysOffset: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + daysOffset);
  return toLocalIsoDate(d);
}

function parseIsoDayIndex(dateStr: string): number | null {
  const clean = (dateStr || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  if (Number.isNaN(dt.getTime())) return null;
  // JS getDay(): 0=Sun..6=Sat -> map to 0=Mon..6=Sun
  return (dt.getDay() + 6) % 7;
}

function useAnimatedNumber(target: number, durationMs = 650): number {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    let frameId = 0;
    const start = performance.now();
    const initial = display;
    const diff = target - initial;
    if (diff === 0) return;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(initial + diff * eased));
      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, durationMs]);

  return display;
}

function formatCompactKgs(amount: number): string {
  if (amount <= 0) return '0';
  if (amount >= 100000) return `${Math.round(amount / 1000)}k`;
  if (amount >= 10000) return `${(amount / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return amount.toLocaleString('ru-RU');
}

const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function AdminAnalyticsCharts({
  attendance,
  bookings,
  enrollments,
  payments,
  users,
  catalog,
  canViewPayments,
  onRefresh,
}: AdminAnalyticsChartsProps) {
  const [activityMode, setActivityMode] = useState<'window7' | 'weekday'>('window7');
  const [revenueMode, setRevenueMode] = useState<'weeks' | 'categories'>('weeks');
  const [includePendingRevenue, setIncludePendingRevenue] = useState(true);
  const [hoveredActivityIdx, setHoveredActivityIdx] = useState<number | null>(null);
  const [hoveredRevenueIdx, setHoveredRevenueIdx] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [replayTick, setReplayTick] = useState(0);

  const sessionDateMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of catalog.trainingSessions) {
      map.set(s.id, s.date);
    }
    return map;
  }, [catalog.trainingSessions]);

  const handleRefreshCharts = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
      setReplayTick((prev) => prev + 1);
    } finally {
      setRefreshing(false);
    }
  };

  // 1. REAL ATTENDANCE & ACTIVITY SERIES
  const activitySeries = useMemo(() => {
    const activeBookings = bookings.filter(
      (b) => b.status !== 'cancelled' && b.status !== 'expired'
    );
    const activeEnrollments = enrollments.filter((e) => e.status !== 'cancelled');
    const presentAttendance = attendance.filter((a) => a.status !== 'absent');

    if (activityMode === 'window7') {
      // Rolling window centered around today: -3 days ... today ... +3 days
      const offsets = [-3, -2, -1, 0, 1, 2, 3];
      return offsets.map((offset) => {
        const iso = getDateShiftIso(offset);
        const dayIdx = parseIsoDayIndex(iso);
        const weekdayLabel = dayIdx !== null ? WEEKDAY_SHORT[dayIdx] : '';
        const dateShort = `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

        const attCount = presentAttendance.filter((a) => a.date === iso).length;
        const bookCount = activeBookings.filter((b) => b.date === iso).length;
        const enrCount = activeEnrollments.filter((e) => {
          const d = sessionDateMap.get(e.sessionId) || e.createdAt.slice(0, 10);
          return d === iso;
        }).length;

        return {
          key: iso,
          label: offset === 0 ? 'Сег.' : weekdayLabel,
          subLabel: dateShort,
          isToday: offset === 0,
          attCount,
          bookCount,
          enrCount,
          total: attCount + bookCount + enrCount,
        };
      });
    }

    // Weekday mode: aggregate across all dates by Mon..Sun
    return WEEKDAY_SHORT.map((wd, idx) => {
      const attCount = presentAttendance.filter((a) => parseIsoDayIndex(a.date) === idx).length;
      const bookCount = activeBookings.filter((b) => parseIsoDayIndex(b.date) === idx).length;
      const enrCount = activeEnrollments.filter((e) => {
        const d = sessionDateMap.get(e.sessionId) || e.createdAt.slice(0, 10);
        return parseIsoDayIndex(d) === idx;
      }).length;

      return {
        key: wd,
        label: wd,
        subLabel: 'За всё время',
        isToday: parseIsoDayIndex(getDateShiftIso(0)) === idx,
        attCount,
        bookCount,
        enrCount,
        total: attCount + bookCount + enrCount,
      };
    });
  }, [activityMode, attendance, bookings, enrollments, sessionDateMap]);

  const totalActivityEvents = useMemo(
    () => activitySeries.reduce((sum, item) => sum + item.total, 0),
    [activitySeries]
  );
  const animatedActivityTotal = useAnimatedNumber(totalActivityEvents);
  const maxActivity = useMemo(
    () => Math.max(1, ...activitySeries.map((d) => d.total)),
    [activitySeries]
  );

  // 2. REAL REVENUE SERIES (QR-CODE + PENDING)
  const revenueSeries = useMemo(() => {
    if (!canViewPayments) return [];

    const isPaid = (p: Payment) => p.status === 'paid' || p.status === 'paid_demo';
    const isPending = (p: Payment) => p.status === 'pending';

    if (revenueMode === 'weeks') {
      const now = new Date();
      now.setHours(23, 59, 59, 999);
      const msDay = 86400000;

      const buckets = [
        { key: 'w3', label: '−3 нед', minDays: 21, maxDays: 28 },
        { key: 'w2', label: '−2 нед', minDays: 14, maxDays: 21 },
        { key: 'w1', label: 'Прошлая', minDays: 7, maxDays: 14 },
        { key: 'w0', label: 'Текущая', minDays: 0, maxDays: 7 },
      ];

      return buckets.map((b) => {
        let paidKgs = 0;
        let pendingKgs = 0;
        let txCount = 0;

        for (const p of payments) {
          const ts = Date.parse(p.createdAt);
          const ageDays = Number.isNaN(ts) ? 0 : Math.max(0, (now.getTime() - ts) / msDay);
          const matches =
            b.key === 'w0'
              ? ageDays < 7
              : ageDays >= b.minDays && ageDays < b.maxDays;
          if (!matches) continue;

          if (isPaid(p)) {
            paidKgs += p.amountKgs;
            txCount += 1;
          } else if (isPending(p)) {
            pendingKgs += p.amountKgs;
            txCount += 1;
          }
        }

        const totalShown = paidKgs + (includePendingRevenue ? pendingKgs : 0);
        return {
          key: b.key,
          label: b.label,
          paidKgs,
          pendingKgs,
          txCount,
          totalShown,
        };
      });
    }

    // Categories mode: Booking / Membership / Training
    const categories: { key: Payment['kind']; label: string }[] = [
      { key: 'booking', label: 'Брони залов' },
      { key: 'membership', label: 'Абонементы' },
      { key: 'training', label: 'Тренировки' },
    ];

    return categories.map((cat) => {
      let paidKgs = 0;
      let pendingKgs = 0;
      let txCount = 0;
      for (const p of payments) {
        if (p.kind !== cat.key) continue;
        if (isPaid(p)) {
          paidKgs += p.amountKgs;
          txCount += 1;
        } else if (isPending(p)) {
          pendingKgs += p.amountKgs;
          txCount += 1;
        }
      }
      const totalShown = paidKgs + (includePendingRevenue ? pendingKgs : 0);
      return {
        key: cat.key,
        label: cat.label,
        paidKgs,
        pendingKgs,
        txCount,
        totalShown,
      };
    });
  }, [canViewPayments, includePendingRevenue, payments, revenueMode]);

  const totalPaidRevenue = useMemo(
    () => revenueSeries.reduce((s, r) => s + r.paidKgs, 0),
    [revenueSeries]
  );
  const totalPendingRevenue = useMemo(
    () => revenueSeries.reduce((s, r) => s + r.pendingKgs, 0),
    [revenueSeries]
  );
  const animatedRevenueTotal = useAnimatedNumber(totalPaidRevenue);
  const maxRevenue = useMemo(
    () => Math.max(1, ...revenueSeries.map((r) => r.totalShown)),
    [revenueSeries]
  );

  // 3. REAL POPULAR SPORTS (sessions enrollments + client directions)
  const topSportsData = useMemo(() => {
    const clients = users.filter((u) => u.role === 'client');
    const items = catalog.sports.map((sp) => {
      const sportSessions = catalog.trainingSessions.filter((s) => s.sportSlug === sp.slug);
      const enrolled = sportSessions.reduce((sum, s) => sum + s.enrolledCount, 0);
      const chosenClients = clients.filter((c) => c.preferredSportSlug === sp.slug).length;
      const facilityIds = new Set(sportSessions.map((s) => s.facilityId));
      const sportBookings = bookings.filter(
        (b) =>
          b.status !== 'cancelled' &&
          b.status !== 'expired' &&
          facilityIds.has(b.facilityId)
      ).length;
      const score = enrolled + chosenClients * 2 + sportBookings;
      return {
        slug: sp.slug,
        name: sp.name,
        enrolled,
        chosenClients,
        sessionsCount: sportSessions.length,
        score,
      };
    });

    items.sort((a, b) => b.score - a.score);
    return items.slice(0, 6);
  }, [bookings, catalog.sports, catalog.trainingSessions, users]);

  const maxSportScore = useMemo(
    () => Math.max(1, ...topSportsData.map((s) => s.score)),
    [topSportsData]
  );

  // 4. REAL FACILITY UTILIZATION (based on live bookings + scheduled training hours vs capacity)
  const facilityUtilizationData = useMemo(() => {
    const activeBookings = bookings.filter(
      (b) => b.status !== 'cancelled' && b.status !== 'expired'
    );
    const items = catalog.facilities.map((fac) => {
      const facBookings = activeBookings.filter((b) => b.facilityId === fac.id);
      const bookedHours = facBookings.reduce((sum, b) => sum + b.durationMinutes / 60, 0);
      const facSessions = catalog.trainingSessions.filter((s) => s.facilityId === fac.id);
      const sessionHours = facSessions.length * 1.5;
      const weeklyOpenHours = Math.max(1, (fac.closeHour - fac.openHour) * 7);
      const totalUsedHours = bookedHours + sessionHours;
      const occupancyPercent = Math.min(
        100,
        Math.round((totalUsedHours / weeklyOpenHours) * 100)
      );

      return {
        facilityId: fac.id,
        name: fac.name,
        bookingsCount: facBookings.length,
        sessionsCount: facSessions.length,
        usedHours: Math.round(totalUsedHours * 10) / 10,
        occupancyPercent,
      };
    });

    items.sort((a, b) => b.occupancyPercent - a.occupancyPercent || b.bookingsCount - a.bookingsCount);
    return items.slice(0, 6);
  }, [bookings, catalog.facilities, catalog.trainingSessions]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span className="inline-block w-2 h-2 rounded-full bg-[#B7F34A] animate-pulse" />
          <span>Интерактивная аналитика в реальном времени по данным Firestore</span>
        </div>
        <button
          type="button"
          onClick={handleRefreshCharts}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 text-xs text-zinc-300 hover:text-white hover:bg-white/5 self-start cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Обновление...' : 'Обновить графики'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* CHART 1: ACTIVITY & ATTENDANCE */}
        <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4 relative overflow-visible">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-white">Динамика посещаемости и активности</h2>
              <div className="text-xs text-zinc-400 mt-0.5">
                Всего событий:{' '}
                <span className="font-mono-num text-[#B7F34A] font-semibold">
                  {animatedActivityTotal}
                </span>{' '}
                (отметки, брони, записи)
              </div>
            </div>
            <div className="inline-flex bg-[#0A0B0D] p-0.5 rounded-lg border border-white/10 text-[11px]">
              <button
                type="button"
                onClick={() => setActivityMode('window7')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  activityMode === 'window7'
                    ? 'bg-[#B7F34A] text-[#0A0B0D] font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                7 дней
              </button>
              <button
                type="button"
                onClick={() => setActivityMode('weekday')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  activityMode === 'weekday'
                    ? 'bg-[#B7F34A] text-[#0A0B0D] font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Дни недели
              </button>
            </div>
          </div>

          {/* Gridlines + Animated Bars */}
          <div className="relative h-48 pt-6 flex items-end gap-2.5 sm:gap-3">
            {/* Subtle horizontal reference lines */}
            <div className="absolute inset-x-0 top-6 bottom-7 flex flex-col justify-between pointer-events-none">
              <div className="border-b border-dashed border-white/6" />
              <div className="border-b border-dashed border-white/6" />
              <div className="border-b border-white/10" />
            </div>

            {activitySeries.map((d, idx) => {
              const targetPct = d.total > 0 ? Math.max(12, Math.round((d.total / maxActivity) * 100)) : 3;
              const isHovered = hoveredActivityIdx === idx;
              const isDimmed = hoveredActivityIdx !== null && hoveredActivityIdx !== idx;

              return (
                <div
                  key={`${d.key}-${activityMode}-${replayTick}`}
                  onMouseEnter={() => setHoveredActivityIdx(idx)}
                  onMouseLeave={() => setHoveredActivityIdx(null)}
                  onClick={() => setHoveredActivityIdx(isHovered ? null : idx)}
                  className={`relative flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer select-none transition-opacity duration-200 ${
                    isDimmed ? 'opacity-45' : 'opacity-100'
                  }`}
                >
                  <AnimatePresence>
                    {isHovered && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.94 }}
                        transition={{ duration: 0.16 }}
                        className="absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-30 w-40 rounded-xl bg-[#0A0B0D] border border-[#B7F34A]/50 p-2.5 shadow-xl text-[11px] pointer-events-none"
                      >
                        <div className="font-semibold text-white">
                          {d.label} · {d.subLabel}
                        </div>
                        <div className="text-zinc-300 mt-1 space-y-0.5 font-mono-num">
                          <div className="flex justify-between">
                            <span>Посещений:</span>
                            <span className="text-white">{d.attCount}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Бронирований:</span>
                            <span className="text-white">{d.bookCount}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Записей:</span>
                            <span className="text-white">{d.enrCount}</span>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <motion.span
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: idx * 0.05 }}
                    className={`text-[11px] font-mono-num relative z-10 ${
                      d.total > 0 ? 'text-zinc-200 font-semibold' : 'text-zinc-500'
                    }`}
                  >
                    {d.total}
                  </motion.span>

                  <div className="w-full flex-1 flex items-end relative z-10 min-h-[84px]">
                    <motion.div
                      key={`bar-act-${d.key}-${activityMode}-${replayTick}-${d.total}`}
                      initial={{ height: 0, opacity: 0.4 }}
                      animate={{ height: `${targetPct}%`, opacity: 1 }}
                      transition={{
                        type: 'spring',
                        stiffness: 190,
                        damping: 22,
                        delay: idx * 0.055,
                      }}
                      className={`w-full rounded-t-lg transition-colors ${
                        d.total === 0
                          ? 'bg-white/10'
                          : isHovered
                            ? 'bg-[#C8F76E] shadow-[0_0_20px_rgba(183,243,74,0.45)]'
                            : d.isToday
                              ? 'bg-[#B7F34A]'
                              : 'bg-[#B7F34A]/80'
                      }`}
                    />
                  </div>

                  <div className="text-center leading-tight">
                    <div
                      className={`text-xs ${
                        d.isToday ? 'text-[#B7F34A] font-semibold' : 'text-zinc-400'
                      }`}
                    >
                      {d.label}
                    </div>
                    {activityMode === 'window7' && (
                      <div className="text-[10px] font-mono-num text-zinc-500">{d.subLabel}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* CHART 2: REVENUE (QR-CODE & PENDING) */}
        {canViewPayments && (
          <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4 relative overflow-visible">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-white">Поступления по QR-коду (KGS)</h2>
                <div className="text-xs text-zinc-400 mt-0.5">
                  Оплачено:{' '}
                  <span className="font-mono-num text-[#B7F34A] font-semibold">
                    {formatKgs(animatedRevenueTotal)}
                  </span>
                  {totalPendingRevenue > 0 && (
                    <span className="text-amber-300 ml-2 font-mono-num">
                      · Ожидает: {formatKgs(totalPendingRevenue)}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex bg-[#0A0B0D] p-0.5 rounded-lg border border-white/10 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setRevenueMode('weeks')}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      revenueMode === 'weeks'
                        ? 'bg-[#B7F34A] text-[#0A0B0D] font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    По неделям
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevenueMode('categories')}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      revenueMode === 'categories'
                        ? 'bg-[#B7F34A] text-[#0A0B0D] font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    По видам
                  </button>
                </div>
              </div>
            </div>

            <div className="relative h-48 pt-6 flex items-end gap-4">
              <div className="absolute inset-x-0 top-6 bottom-7 flex flex-col justify-between pointer-events-none">
                <div className="border-b border-dashed border-white/6" />
                <div className="border-b border-dashed border-white/6" />
                <div className="border-b border-white/10" />
              </div>

              {revenueSeries.map((r, idx) => {
                const totalPct =
                  r.totalShown > 0
                    ? Math.max(12, Math.round((r.totalShown / maxRevenue) * 100))
                    : 3;
                const paidRatio =
                  r.totalShown > 0 ? Math.round((r.paidKgs / r.totalShown) * 100) : 0;
                const isHovered = hoveredRevenueIdx === idx;
                const isDimmed = hoveredRevenueIdx !== null && hoveredRevenueIdx !== idx;

                return (
                  <div
                    key={`${r.key}-${revenueMode}-${includePendingRevenue}-${replayTick}`}
                    onMouseEnter={() => setHoveredRevenueIdx(idx)}
                    onMouseLeave={() => setHoveredRevenueIdx(null)}
                    onClick={() => setHoveredRevenueIdx(isHovered ? null : idx)}
                    className={`relative flex-1 flex flex-col items-center gap-1.5 h-full justify-end cursor-pointer select-none transition-opacity duration-200 ${
                      isDimmed ? 'opacity-45' : 'opacity-100'
                    }`}
                  >
                    <AnimatePresence>
                      {isHovered && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.94 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.94 }}
                          transition={{ duration: 0.16 }}
                          className="absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-30 w-48 rounded-xl bg-[#0A0B0D] border border-[#B7F34A]/50 p-2.5 shadow-xl text-[11px] pointer-events-none"
                        >
                          <div className="font-semibold text-white">{r.label}</div>
                          <div className="text-zinc-300 mt-1 space-y-0.5 font-mono-num">
                            <div className="flex justify-between">
                              <span>Оплачено:</span>
                              <span className="text-[#B7F34A]">{formatKgs(r.paidKgs)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>Ожидает QR:</span>
                              <span className="text-amber-300">{formatKgs(r.pendingKgs)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>Транзакций:</span>
                              <span className="text-white">{r.txCount}</span>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <motion.span
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: idx * 0.06 }}
                      className={`text-[11px] font-mono-num relative z-10 ${
                        r.totalShown > 0 ? 'text-zinc-200 font-semibold' : 'text-zinc-500'
                      }`}
                    >
                      {formatCompactKgs(r.totalShown)}
                    </motion.span>

                    <div className="w-full flex-1 flex items-end relative z-10 min-h-[84px]">
                      <motion.div
                        key={`bar-rev-${r.key}-${revenueMode}-${includePendingRevenue}-${replayTick}-${r.totalShown}`}
                        initial={{ height: 0, opacity: 0.4 }}
                        animate={{ height: `${totalPct}%`, opacity: 1 }}
                        transition={{
                          type: 'spring',
                          stiffness: 175,
                          damping: 22,
                          delay: idx * 0.07,
                        }}
                        className={`w-full rounded-t-lg overflow-hidden flex flex-col justify-end border-t-2 ${
                          r.totalShown === 0
                            ? 'bg-white/10 border-white/15'
                            : isHovered
                              ? 'bg-amber-400/25 border-[#B7F34A] shadow-[0_0_20px_rgba(183,243,74,0.35)]'
                              : 'bg-amber-400/20 border-[#B7F34A]'
                        }`}
                      >
                        {r.paidKgs > 0 && (
                          <div
                            className="w-full bg-gradient-to-t from-[#B7F34A]/70 to-[#B7F34A] transition-all"
                            style={{ height: `${paidRatio}%` }}
                          />
                        )}
                      </motion.div>
                    </div>

                    <span className="text-xs text-zinc-400 text-center">{r.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-zinc-400">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#B7F34A]" />
                  <span>Оплачено</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-400/35 border border-amber-300/50" />
                  <span>Ожидает QR</span>
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includePendingRevenue}
                  onChange={(e) => setIncludePendingRevenue(e.target.checked)}
                  className="accent-[#B7F34A]"
                />
                <span>Учитывать ожидающие</span>
              </label>
            </div>
          </div>
        )}

        {/* CHART 3: POPULAR SPORTS */}
        <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-white">Популярные виды спорта</h2>
            <span className="text-xs text-zinc-400">Записи + выбор клиентов</span>
          </div>
          <div className="space-y-3.5">
            {topSportsData.map((sp, idx) => {
              const pct =
                sp.score > 0 ? Math.max(6, Math.round((sp.score / maxSportScore) * 100)) : 2;
              return (
                <div key={`${sp.slug}-${replayTick}`} className="space-y-1.5">
                  <div className="flex justify-between text-xs gap-2">
                    <span className="text-zinc-200 font-medium">{sp.name}</span>
                    <span className="font-mono-num text-zinc-400 text-right">
                      {sp.enrolled} в группах
                      {sp.chosenClients > 0 ? (
                        <span className="text-[#B7F34A]"> · {sp.chosenClients} выбрали</span>
                      ) : null}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#0A0B0D] overflow-hidden border border-white/5">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{
                        duration: 0.65,
                        ease: [0.22, 1, 0.36, 1],
                        delay: idx * 0.06,
                      }}
                      className="h-full bg-gradient-to-r from-[#B7F34A]/70 to-[#B7F34A] rounded-full"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* CHART 4: FACILITY UTILIZATION */}
        <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-white">Загруженность объектов</h2>
            <span className="text-xs text-zinc-400">Брони + тренировки</span>
          </div>
          <div className="space-y-3.5">
            {facilityUtilizationData.map((fac, idx) => {
              const widthPct = fac.occupancyPercent > 0 ? Math.max(4, fac.occupancyPercent) : 2;
              return (
                <div key={`${fac.facilityId}-${replayTick}`} className="space-y-1.5">
                  <div className="flex justify-between text-xs gap-2">
                    <span className="text-zinc-200 truncate pr-2">{fac.name}</span>
                    <span className="font-mono-num text-[#B7F34A] shrink-0">
                      {fac.bookingsCount} бр. · {fac.sessionsCount} тр. · {fac.occupancyPercent}%
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#0A0B0D] overflow-hidden border border-white/5">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${widthPct}%` }}
                      transition={{
                        duration: 0.65,
                        ease: [0.22, 1, 0.36, 1],
                        delay: idx * 0.06,
                      }}
                      className={`h-full rounded-full ${
                        fac.occupancyPercent >= 35
                          ? 'bg-[#B7F34A]'
                          : fac.occupancyPercent > 0
                            ? 'bg-white/60'
                            : 'bg-white/15'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
