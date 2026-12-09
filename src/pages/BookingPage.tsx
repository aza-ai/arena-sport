import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, QrCode, ShieldCheck, Sparkles } from 'lucide-react';
import {
  QrPaymentModal,
  type ActiveQrPayment,
} from '../components/QrPaymentModal';
import { FacilityImage, formatKgs } from '../components/VisualMedia';
import { useArena } from '../context/ArenaContext';
import { getOffsetDate } from '../data/seedData';
import {
  BookingConflictError,
  createBookingInFirestore,
  getFacilityAvailabilityFromFirestore,
} from '../services/firestoreService';

export function BookingPage() {
  const {
    catalog,
    user,
    firebaseUser,
    emailVerified,
    activeMembership,
    preselectedFacilityId,
    setPreselectedFacilityId,
    refreshAccount,
    pushToast,
    navigate,
  } = useArena();

  const [facilityId, setFacilityId] = useState<number>(
    preselectedFacilityId || catalog?.facilities[0]?.id || 1
  );
  const [date, setDate] = useState<string>(getOffsetDate(0));
  const [startTime, setStartTime] = useState<string>('18:00');
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [participantsCount, setParticipantsCount] = useState<number>(8);
  const [promoCode, setPromoCode] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [slots, setSlots] = useState<
    { startTime: string; endTime: string; available: boolean; reason?: string }[]
  >([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<
    { facilityId: number; facilityName: string; date: string; startTime: string; endTime: string }[]
  >([]);
  const [confirmedCode, setConfirmedCode] = useState<string | null>(null);
  const [activeQrPayment, setActiveQrPayment] = useState<ActiveQrPayment | null>(null);

  useEffect(() => {
    if (preselectedFacilityId) {
      setFacilityId(preselectedFacilityId);
      setPreselectedFacilityId(null);
    }
  }, [preselectedFacilityId, setPreselectedFacilityId]);

  const facility = useMemo(
    () => catalog?.facilities.find((f) => f.id === facilityId) || catalog?.facilities[0],
    [catalog, facilityId]
  );

  const loadAvailability = useCallback(async () => {
    if (!facility || !catalog || !date) return;
    setLoadingSlots(true);
    setConflictError(null);
    setAlternatives([]);
    try {
      const list = await getFacilityAvailabilityFromFirestore(
        facility,
        date,
        catalog.trainingSessions
      );
      setSlots(list);
    } catch {
      setSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  }, [facility, catalog, date]);

  useEffect(() => {
    loadAvailability();
  }, [loadAvailability]);

  const pricing = useMemo(() => {
    if (!facility || !catalog) return { base: 0, discountPercent: 0, discount: 0, total: 0 };
    const base = Math.round((facility.hourlyRateKgs * durationMinutes) / 60);
    const plan = activeMembership
      ? catalog.memberships.find((m) => m.code === activeMembership.planCode)
      : undefined;
    let discountPercent = plan?.bookingDiscountPercent ?? 0;

    if (promoCode.trim()) {
      const promo = catalog.promotions.find(
        (p) => p.isActive && p.code.toUpperCase() === promoCode.trim().toUpperCase()
      );
      if (promo && promo.discountPercent > discountPercent) {
        discountPercent = promo.discountPercent;
      }
    }

    const discount = Math.round((base * discountPercent) / 100);
    return { base, discountPercent, discount, total: Math.max(0, base - discount) };
  }, [facility, catalog, durationMinutes, activeMembership, promoCode]);

  if (!catalog || !facility) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/auth');
      return;
    }

    setConflictError(null);
    setAlternatives([]);
    setSubmitting(true);
    try {
      const res = await createBookingInFirestore({
        user,
        facility,
        facilities: catalog.facilities,
        trainingSessions: catalog.trainingSessions,
        activeMembership,
        promotions: catalog.promotions,
        date,
        startTime,
        durationMinutes,
        participantsCount,
        paymentMethod: 'qr_code',
        notes,
        promoCode,
      });

      await Promise.all([loadAvailability(), refreshAccount()]);

      setActiveQrPayment({
        amountKgs: res.booking.totalPriceKgs,
        title: `Бронь ${res.booking.code} · ${facility.name}`,
        kind: 'booking',
        relatedRecordId: String(res.booking.id),
        paymentId: String(res.payment.id),
      });
      pushToast(
        'info',
        `Слот ${res.booking.code} зарезервирован. Отсканируйте QR-код для завершения оплаты.`
      );
    } catch (err) {
      if (err instanceof BookingConflictError) {
        setConflictError(err.message);
        setAlternatives(err.alternatives);
      } else {
        pushToast('error', err instanceof Error ? err.message : 'Ошибка бронирования');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const quickDates = [
    { label: 'Сегодня', value: getOffsetDate(0) },
    { label: 'Завтра', value: getOffsetDate(1) },
    { label: 'Через 2 дня', value: getOffsetDate(2) },
  ];

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div>
        <h1 className="font-display text-4xl font-bold text-white">Онлайн-бронирование объектов</h1>
        <p className="text-sm sm:text-base text-zinc-400 mt-2">
          Выберите зал, дату, время начала и длительность. Транзакции Firestore блокируют накладки
          и предлагают свободные альтернативные слоты.
        </p>
      </div>

      {confirmedCode && (
        <div className="bg-[#171B15] border border-[#B7F34A]/60 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#B7F34A] shrink-0 mt-0.5" />
            <div>
              <div className="font-display text-xl font-bold text-white">
                Бронирование {confirmedCode} оформлено
              </div>
              <p className="text-sm text-zinc-300 mt-1">
                Вы можете проверить статус оплаты и управлять бронью в личном кабинете.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/account')}
            className="px-5 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Мои бронирования
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Selection & Slots */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Спортивный объект</label>
                <select
                  value={facilityId}
                  onChange={(e) => setFacilityId(Number(e.target.value))}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-[#B7F34A]"
                >
                  {catalog.facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({formatKgs(f.hourlyRateKgs)}/ч)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Дата</label>
                <input
                  type="date"
                  value={date}
                  min={getOffsetDate(0)}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-3 text-sm text-white font-mono-num focus:outline-none focus:border-[#B7F34A]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {quickDates.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => setDate(d.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    date === d.value
                      ? 'bg-[#B7F34A] text-[#0A0B0D]'
                      : 'bg-[#0A0B0D] border border-white/10 text-zinc-300'
                  }`}
                >
                  {d.label} ({d.value.slice(5)})
                </button>
              ))}
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-zinc-400 mb-2.5">
                <span>Доступные часовые окна на {date}</span>
                <span className="font-mono-num">
                  Свободно: {slots.filter((s) => s.available).length} из {slots.length}
                </span>
              </div>

              {loadingSlots ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                    <div key={i} className="h-12 rounded-xl bg-white/5 animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {slots.map((slot) => {
                    const selected = startTime === slot.startTime;
                    return (
                      <button
                        key={slot.startTime}
                        type="button"
                        onClick={() => setStartTime(slot.startTime)}
                        title={slot.reason || 'Свободный слот'}
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#B7F34A] bg-[#B7F34A]/15 text-white'
                            : slot.available
                              ? 'border-white/10 bg-[#0A0B0D] text-zinc-200 hover:border-white/30'
                              : 'border-rose-500/20 bg-rose-500/5 text-zinc-500'
                        }`}
                      >
                        <div className="font-mono-num text-xs font-semibold">
                          {slot.startTime}
                        </div>
                        <div className="text-[10px] truncate mt-0.5">
                          {slot.available ? 'Свободно' : slot.reason || 'Занято'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="text-[11px] text-zinc-500 mt-2">
                Совет: при выборе занятого слота система автоматически подберёт ближайшие свободные
                окна или соседние залы.
              </p>
            </div>
          </div>

          <div className="bg-[#13151A] border border-white/10 rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-12">
            <div className="sm:col-span-5 aspect-[4/3] sm:aspect-auto">
              <FacilityImage
                imageUrl={facility.imageUrl}
                alt={facility.name}
                theme={facility.visualTheme}
                title={facility.name}
                subtitle={facility.zoneLabel}
              />
            </div>
            <div className="sm:col-span-7 p-5 space-y-2">
              <div className="text-xs text-[#B7F34A]">{facility.zoneLabel}</div>
              <div className="font-display text-xl font-bold text-white">{facility.name}</div>
              <div className="text-xs text-zinc-400">
                {facility.surfaceType} · до {facility.capacity} чел. · {facility.areaSqm} м²
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed pt-1">{facility.description}</p>
            </div>
          </div>
        </div>

        {/* Right: Checkout Form */}
        <div className="lg:col-span-5">
          <form
            onSubmit={handleSubmit}
            className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-5 sticky top-24"
          >
            <h2 className="font-display text-2xl font-bold text-white">Параметры бронирования</h2>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Длительность</label>
                <select
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white font-mono-num"
                >
                  <option value={60}>60 минут (1 ч)</option>
                  <option value={90}>90 минут (1.5 ч)</option>
                  <option value={120}>120 минут (2 ч)</option>
                  <option value={180}>180 минут (3 ч)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Участников</label>
                <input
                  type="number"
                  min={1}
                  max={facility.capacity}
                  value={participantsCount}
                  onChange={(e) => setParticipantsCount(Number(e.target.value))}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Начало</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Промокод</label>
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="MORNING15"
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white uppercase font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">Комментарий (инвентарь)</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Например: нужны манишки и 2 мяча"
                className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white"
              />
            </div>

            {conflictError && (
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/40 space-y-3">
                <div className="text-xs font-semibold text-rose-300">{conflictError}</div>
                {alternatives.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs text-[#B7F34A]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Свободные альтернативы на {date}:</span>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {alternatives.map((alt, i) => (
                        <button
                          key={`${alt.facilityId}-${alt.startTime}-${i}`}
                          type="button"
                          onClick={() => {
                            setFacilityId(alt.facilityId);
                            setStartTime(alt.startTime);
                            setConflictError(null);
                          }}
                          className="text-left px-3 py-2 rounded-lg bg-[#0A0B0D] border border-white/15 hover:border-[#B7F34A] text-xs text-zinc-200 flex items-center justify-between cursor-pointer"
                        >
                          <span className="truncate pr-2">{alt.facilityName}</span>
                          <span className="font-mono-num text-[#B7F34A] shrink-0">
                            {alt.startTime}–{alt.endTime}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="p-4 rounded-xl bg-[#0A0B0D] border border-white/10 space-y-2 text-xs">
              <div className="flex justify-between text-zinc-400">
                <span>Базовая стоимость ({durationMinutes} мин)</span>
                <span className="font-mono-num text-white">{formatKgs(pricing.base)}</span>
              </div>
              {pricing.discount > 0 && (
                <div className="flex justify-between text-[#B7F34A]">
                  <span>Скидка ({pricing.discountPercent}%)</span>
                  <span className="font-mono-num">-{formatKgs(pricing.discount)}</span>
                </div>
              )}
              <div className="pt-2 border-t border-white/10 flex justify-between text-sm font-semibold text-white">
                <span>Итого к оплате</span>
                <span className="font-mono-num text-lg text-[#B7F34A]">
                  {formatKgs(pricing.total)}
                </span>
              </div>
            </div>

            {/* Payment Method (QR Only) */}
            <div className="space-y-2">
              <label className="block text-xs text-zinc-400">Способ оплаты</label>
              <div className="p-3.5 rounded-xl border border-[#B7F34A]/60 bg-[#B7F34A]/10 text-xs flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-white flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-[#B7F34A]" />
                    <span>Только по QR-коду (ELQR / MBank)</span>
                  </div>
                  <div className="text-[11px] text-zinc-300 mt-1">
                    После нажатия кнопки откроется QR-код для мгновенного перевода на +996 (708) 171 960
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2 text-[11px] text-zinc-500 pt-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#B7F34A] shrink-0 mt-0.5" />
                <span>
                  Оплата принимается только через ELQR (MBank). Слот бронируется за вами сразу
                  после оформления заявки.
                </span>
              </div>
            </div>

            {!firebaseUser ? (
              <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-3">
                <p className="text-xs text-zinc-300">
                  Войдите или зарегистрируйтесь, чтобы сохранить бронирование на ваше имя в базе
                  данных.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/auth')}
                  className="w-full py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                >
                  Войти / Регистрация
                </button>
              </div>
            ) : !emailVerified ? (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-2">
                <p className="text-xs text-amber-200">
                  Подтвердите email в разделе авторизации, чтобы завершить бронирование.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/auth')}
                  className="px-4 py-2 rounded-lg bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                >
                  Подтвердить email
                </button>
              </div>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? 'Проверка и резерв слота...'
                  : `Оплатить по QR-коду (${formatKgs(pricing.total)})`}
              </button>
            )}
          </form>
        </div>
      </div>

      {activeQrPayment && user && (
        <QrPaymentModal
          payment={activeQrPayment}
          userUid={user.uid || String(user.id)}
          onClose={() => setActiveQrPayment(null)}
          onError={(msg) => pushToast('error', msg)}
          onConfirmed={async () => {
            await refreshAccount();
            setConfirmedCode(activeQrPayment.title);
            setActiveQrPayment(null);
            pushToast('success', 'Подтверждение оплаты по QR-коду отправлено администратору!');
          }}
        />
      )}
    </div>
  );
}
