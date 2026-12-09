import React, { useEffect, useState } from 'react';
import { QrPaymentModal, type ActiveQrPayment } from '../components/QrPaymentModal';
import { formatKgs } from '../components/VisualMedia';
import { useArena } from '../context/ArenaContext';
import {
  cancelTrainingEnrollmentInFirestore,
  enrollTrainingInFirestore,
} from '../services/firestoreService';

const SKILL_RU: Record<string, string> = {
  beginner: 'Начальный',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  pro: 'Профи',
};

export function SchedulePage() {
  const {
    catalog,
    user,
    firebaseUser,
    emailVerified,
    activeMembership,
    accountData,
    preselectedSportSlug,
    setPreselectedSportSlug,
    refreshCatalog,
    refreshAccount,
    pushToast,
    navigate,
  } = useArena();

  const [sportFilter, setSportFilter] = useState<string>(preselectedSportSlug || 'all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [activeQrPayment, setActiveQrPayment] = useState<ActiveQrPayment | null>(null);

  useEffect(() => {
    if (preselectedSportSlug) {
      setSportFilter(preselectedSportSlug);
      setPreselectedSportSlug(null);
    }
  }, [preselectedSportSlug, setPreselectedSportSlug]);

  if (!catalog) return null;

  const uniqueDates = Array.from(new Set(catalog.trainingSessions.map((s) => s.date))).sort();

  const filtered = catalog.trainingSessions.filter((s) => {
    if (sportFilter !== 'all' && s.sportSlug !== sportFilter) return false;
    if (levelFilter !== 'all' && s.skillLevel !== levelFilter) return false;
    if (dateFilter !== 'all' && s.date !== dateFilter) return false;
    return true;
  });

  const handleEnroll = async (
    sessionId: number,
    paymentMode: 'membership' | 'qr_code'
  ) => {
    if (!user) {
      navigate('/auth');
      return;
    }
    const session = catalog.trainingSessions.find((s) => s.id === sessionId);
    if (!session) return;

    setBusyId(sessionId);
    try {
      const res = await enrollTrainingInFirestore({
        user,
        session,
        paymentMode,
        activeMembership,
      });
      await Promise.all([refreshCatalog(), refreshAccount()]);

      if (paymentMode === 'qr_code') {
        setActiveQrPayment({
          amountKgs: session.priceKgs,
          title: `Тренировка: ${session.title}`,
          kind: 'training',
          relatedRecordId: res.enrollmentId,
          paymentId: res.paymentId,
        });
        pushToast('info', 'Место зарезервировано. Отсканируйте QR-код для оплаты.');
      } else {
        pushToast('success', 'Вы успешно записаны на тренировку!');
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка записи');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelEnroll = async (sessionId: number) => {
    if (!user) return;
    setBusyId(sessionId);
    try {
      await cancelTrainingEnrollmentInFirestore(user, sessionId, activeMembership);
      await Promise.all([refreshCatalog(), refreshAccount()]);
      pushToast('info', 'Запись на тренировку отменена.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка отмены');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold text-white">Расписание тренировок</h1>
          <p className="text-sm sm:text-base text-zinc-400 mt-2">
            Групповые занятия по 9 видам спорта. Запись по абонементу или с оплатой по QR-коду
            (ELQR / MBank).
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <select
            value={sportFilter}
            onChange={(e) => setSportFilter(e.target.value)}
            aria-label="Вид спорта"
            className="bg-[#13151A] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white"
          >
            <option value="all">Все виды спорта</option>
            {catalog.sports.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            aria-label="Уровень подготовки"
            className="bg-[#13151A] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white"
          >
            <option value="all">Любой уровень</option>
            <option value="beginner">Начальный</option>
            <option value="intermediate">Средний</option>
            <option value="advanced">Продвинутый</option>
          </select>

          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Дата"
            className="bg-[#13151A] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono-num"
          >
            <option value="all">Все ближайшие даты</option>
            {uniqueDates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#13151A] border border-white/10 rounded-2xl p-10 text-center space-y-3">
          <p className="text-zinc-300 text-sm">По выбранным фильтрам тренировок не найдено.</p>
          <button
            type="button"
            onClick={() => {
              setSportFilter('all');
              setLevelFilter('all');
              setDateFilter('all');
            }}
            className="px-4 py-2 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
          >
            Сбросить фильтры
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((session) => {
            const sport = catalog.sports.find((s) => s.slug === session.sportSlug);
            const trainer = catalog.trainers.find((t) => t.id === session.trainerId);
            const facility = catalog.facilities.find((f) => f.id === session.facilityId);
            const spotsLeft = Math.max(0, session.capacity - session.enrolledCount);
            const isEnrolled = Boolean(
              accountData?.enrollments.some(
                (e) => e.sessionId === session.id && e.status === 'enrolled'
              )
            );

            return (
              <div
                key={session.id}
                className="bg-[#13151A] border border-white/10 rounded-2xl p-6 flex flex-col justify-between space-y-5"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                    <span className="font-mono-num text-[#B7F34A]">
                      {session.date} · {session.startTime}–{session.endTime}
                    </span>
                    <span>
                      {sport?.name} · {SKILL_RU[session.skillLevel] || session.skillLevel}
                    </span>
                  </div>

                  <h2 className="font-display text-2xl font-bold text-white">{session.title}</h2>
                  <p className="text-sm text-zinc-300 leading-relaxed">{session.description}</p>

                  <div className="pt-2 space-y-1 text-xs text-zinc-400">
                    <div>Тренер: {trainer?.fullName || 'Штат комплекса'}</div>
                    <div>Локация: {facility?.name || 'Комплекс ARENA SPORT'}</div>
                    <div>
                      Отмена без списания квоты: за {session.cancelHoursBefore} ч. до начала
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-mono-num text-lg font-bold text-white">
                      {formatKgs(session.priceKgs)}
                    </div>
                    <div className="text-xs text-zinc-400 font-mono-num">
                      Свободно мест: {spotsLeft} из {session.capacity}
                    </div>
                  </div>

                  {!firebaseUser || !emailVerified ? (
                    <button
                      type="button"
                      onClick={() => navigate('/auth')}
                      className="px-4 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                    >
                      {firebaseUser && !emailVerified ? 'Подтвердить email' : 'Войти и записаться'}
                    </button>
                  ) : isEnrolled ? (
                    <button
                      type="button"
                      disabled={busyId === session.id}
                      onClick={() => handleCancelEnroll(session.id)}
                      className="px-4 py-2.5 rounded-xl border border-rose-500/40 text-rose-300 text-xs font-semibold hover:bg-rose-500/10 cursor-pointer"
                    >
                      {busyId === session.id ? 'Отмена...' : 'Отменить запись'}
                    </button>
                  ) : spotsLeft === 0 ? (
                    <span className="text-xs text-zinc-500 font-semibold">Мест нет</span>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {activeMembership && (
                        <button
                          type="button"
                          disabled={busyId === session.id}
                          onClick={() => handleEnroll(session.id, 'membership')}
                          className="px-4 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold hover:bg-[#C8F76E] cursor-pointer"
                        >
                          По абонементу
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === session.id}
                        onClick={() => handleEnroll(session.id, 'qr_code')}
                        className={`px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer ${
                          activeMembership
                            ? 'border border-white/15 text-white hover:bg-white/5'
                            : 'bg-[#B7F34A] text-[#0A0B0D] hover:bg-[#C8F76E]'
                        }`}
                      >
                        Оплатить по QR-коду
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeQrPayment && user && (
        <QrPaymentModal
          payment={activeQrPayment}
          userUid={user.uid || String(user.id)}
          onClose={() => setActiveQrPayment(null)}
          onError={(msg) => pushToast('error', msg)}
          onConfirmed={async () => {
            await refreshAccount();
            setActiveQrPayment(null);
            pushToast('success', 'Подтверждение оплаты по QR-коду отправлено администратору!');
          }}
        />
      )}
    </div>
  );
}
