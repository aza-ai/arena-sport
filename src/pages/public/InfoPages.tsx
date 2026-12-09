import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Database,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Star,
} from 'lucide-react';
import {
  QrPaymentModal,
  type ActiveQrPayment,
} from '../../components/QrPaymentModal';
import { FacilityImage, formatKgs } from '../../components/VisualMedia';
import { useArena } from '../../context/ArenaContext';
import {
  createPendingMembershipInFirestore,
  createReviewInFirestore,
  submitContactToFirestore,
} from '../../services/firestoreService';
import type { MembershipPlan } from '../../types/domain';

export function MembershipsPage() {
  const {
    catalog,
    user,
    firebaseUser,
    emailVerified,
    activeMembership,
    refreshAccount,
    pushToast,
    navigate,
  } = useArena();
  const [selectedPlan, setSelectedPlan] = useState<MembershipPlan | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeQrPayment, setActiveQrPayment] = useState<ActiveQrPayment | null>(null);

  if (!catalog) return null;

  const handleConfirmPurchase = async () => {
    if (!selectedPlan || !user) return;
    setSubmitting(true);
    try {
      const pending = await createPendingMembershipInFirestore({
        user,
        planCode: selectedPlan.code,
        paymentMethod: 'qr_code',
      });
      await refreshAccount();
      setSelectedPlan(null);
      setActiveQrPayment({
        amountKgs: pending.priceKgs,
        title: `Абонемент ARENA SPORT «${pending.planName}»`,
        kind: 'membership',
        relatedRecordId: pending.membershipId,
        paymentId: pending.paymentId,
      });
      pushToast('info', 'Заявка создана. Отсканируйте QR-код для оплаты.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Не удалось оформить абонемент');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold text-white">Абонементы и тарифы</h1>
          <p className="text-sm sm:text-base text-zinc-400 mt-2 max-w-2xl">
            Пять уровней доступа к залам, бассейну и групповым тренировкам. Все цены указаны в
            кыргызских сомах (KGS).
          </p>
        </div>
        {activeMembership && (
          <div className="bg-[#13151A] border border-[#B7F34A]/40 rounded-xl px-4 py-3 text-xs">
            <span className="text-zinc-400">Ваш текущий тариф: </span>
            <span className="font-semibold text-[#B7F34A]">{activeMembership.planName}</span>
            <span className="text-zinc-400"> · до {activeMembership.endDate}</span>
          </div>
        )}
      </div>

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
        {catalog.memberships.map((plan) => (
          <div
            key={plan.id}
            className={`rounded-2xl p-6 flex flex-col justify-between border ${
              plan.isPopular
                ? 'bg-[#171B15] border-[#B7F34A]/60'
                : 'bg-[#13151A] border-white/10'
            }`}
          >
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="font-mono-num">{plan.durationDays} дн.</span>
                {plan.isPopular && <span className="text-[#B7F34A] font-semibold">Хит</span>}
              </div>
              <h2 className="font-display text-2xl font-bold text-white mt-2">{plan.name}</h2>
              <p className="text-xs text-zinc-400 mt-1">{plan.targetAudience}</p>
              <div className="mt-5 font-mono-num text-2xl font-bold text-white">
                {formatKgs(plan.priceKgs)}
              </div>

              <ul className="mt-5 space-y-2 text-xs text-zinc-300">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-[#B7F34A] shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>

              <p className="mt-4 pt-3 border-t border-white/8 text-[11px] text-zinc-400 leading-relaxed">
                Ограничения: {plan.restrictions}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSelectedPlan(plan)}
              className={`mt-6 w-full py-2.5 rounded-xl text-xs font-semibold cursor-pointer ${
                plan.isPopular
                  ? 'bg-[#B7F34A] text-[#0A0B0D] hover:bg-[#C8F76E]'
                  : 'border border-white/15 text-white hover:bg-white/5'
              }`}
            >
              Оформить тариф
            </button>
          </div>
        ))}
      </div>

      {/* Comparison Matrix */}
      <div className="bg-[#13151A] border border-white/10 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10">
          <h2 className="font-display text-xl font-semibold text-white">Сравнение условий</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-white/[0.02] text-xs text-zinc-400 border-b border-white/10">
              <tr>
                <th className="py-3.5 px-6">Параметр</th>
                {catalog.memberships.map((p) => (
                  <th key={p.code} className="py-3.5 px-4 font-semibold text-white">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8 text-xs text-zinc-300">
              <tr>
                <td className="py-3.5 px-6 text-zinc-400">Стоимость (KGS)</td>
                {catalog.memberships.map((p) => (
                  <td key={p.code} className="py-3.5 px-4 font-mono-num font-semibold text-white">
                    {formatKgs(p.priceKgs)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 px-6 text-zinc-400">Групповые занятия</td>
                {catalog.memberships.map((p) => (
                  <td key={p.code} className="py-3.5 px-4 font-mono-num">
                    {p.includedGroupSessions === 'unlimited'
                      ? 'Безлимит'
                      : `${p.includedGroupSessions} зан.`}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 px-6 text-zinc-400">Олимпийский бассейн 50 м</td>
                {catalog.memberships.map((p) => (
                  <td key={p.code} className="py-3.5 px-4">
                    {p.poolAccess ? 'Включён' : 'Нет'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 px-6 text-zinc-400">Скидка на аренду залов</td>
                {catalog.memberships.map((p) => (
                  <td key={p.code} className="py-3.5 px-4 font-mono-num text-[#B7F34A]">
                    {p.bookingDiscountPercent}%
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 px-6 text-zinc-400">Гостевые визиты / Заморозка</td>
                {catalog.memberships.map((p) => (
                  <td key={p.code} className="py-3.5 px-4 font-mono-num">
                    {p.guestPasses} виз. / {p.freezeDays} дн.
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Checkout Modal */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#13151A] border border-white/15 rounded-2xl max-w-md w-full p-6 space-y-5">
            <div>
              <div className="text-xs text-[#B7F34A]">Оформление абонемента</div>
              <h3 className="font-display text-2xl font-bold text-white mt-1">
                Тариф «{selectedPlan.name}»
              </h3>
              <div className="font-mono-num text-xl font-bold text-white mt-2">
                {formatKgs(selectedPlan.priceKgs)} · {selectedPlan.durationDays} дней
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0A0B0D] border border-white/10 text-xs text-zinc-300 leading-relaxed flex gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#B7F34A] shrink-0 mt-0.5" />
              <span>
                Оплата принимается только по QR-коду (ELQR / MBank). После перевода администратор
                подтвердит оплату и абонемент активируется в вашем личном кабинете.
              </span>
            </div>

            {!firebaseUser || !emailVerified ? (
              <div className="space-y-3 pt-2">
                <p className="text-sm text-zinc-300">
                  {firebaseUser && !emailVerified
                    ? 'Подтвердите ваш email в разделе авторизации, чтобы активировать абонемент.'
                    : 'Войдите или зарегистрируйтесь, чтобы привязать абонемент к вашему профилю.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlan(null);
                    navigate('/auth');
                  }}
                  className="w-full py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                >
                  {firebaseUser && !emailVerified ? 'Подтвердить email' : 'Вход / Регистрация'}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl border border-[#B7F34A]/50 bg-[#B7F34A]/10 text-xs">
                  <div className="font-semibold text-white">Способ оплаты: QR-код (ELQR / MBank)</div>
                  <div className="text-zinc-300 mt-1">
                    Единый способ оплаты на платформе ARENA SPORT.
                  </div>
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedPlan(null)}
                    className="flex-1 py-2.5 rounded-xl border border-white/15 text-xs font-medium text-zinc-300 cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleConfirmPurchase}
                    className="flex-1 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold hover:bg-[#C8F76E] disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? 'Оформление...' : 'Перейти к оплате по QR-коду'}
                  </button>
                </div>
              </div>
            )}
          </div>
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
            pushToast(
              'success',
              'Подтверждение оплаты по QR-коду отправлено администратору. Абонемент будет активирован после проверки.'
            );
            navigate('/account');
          }}
        />
      )}
    </div>
  );
}

export function NewsPage() {
  const { catalog } = useArena();
  const [cat, setCat] = useState<string>('all');
  const [activeId, setActiveId] = useState<number | null>(null);

  if (!catalog) return null;

  const filtered = cat === 'all' ? catalog.news : catalog.news.filter((n) => n.category === cat);
  const selected = catalog.news.find((n) => n.id === activeId) || filtered[0];

  const catLabels: Record<string, string> = {
    all: 'Все',
    tournament: 'Турниры',
    event: 'События',
    update: 'Обновления',
    promo: 'Акции',
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold text-white">Новости и события</h1>
          <p className="text-sm text-zinc-400 mt-2">
            Городские турниры, открытые заплывы, обновления инфраструктуры и акции ARENA SPORT.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-[#13151A] p-1.5 rounded-xl border border-white/10">
          {Object.entries(catLabels).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCat(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                cat === id ? 'bg-[#B7F34A] text-[#0A0B0D]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-3">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveId(item.id)}
              className={`w-full text-left p-5 rounded-2xl border transition-colors cursor-pointer ${
                selected?.id === item.id
                  ? 'bg-[#171B15] border-[#B7F34A]/60'
                  : 'bg-[#13151A] border-white/10 hover:border-white/25'
              }`}
            >
              <div className="text-xs font-mono-num text-zinc-400">
                {item.publishedAt} · {catLabels[item.category] || item.category}
              </div>
              <div className="font-display text-xl font-semibold text-white mt-1.5">{item.title}</div>
              <p className="text-xs text-zinc-400 mt-2">{item.summary}</p>
            </button>
          ))}
        </div>

        <div className="lg:col-span-7">
          {selected && (
            <div className="bg-[#13151A] border border-white/10 rounded-2xl p-7 sm:p-9 space-y-5">
              <div className="flex items-center gap-3 text-xs font-mono-num text-zinc-400">
                <span>Опубликовано: {selected.publishedAt}</span>
                {selected.eventDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#B7F34A]">Дата события: {selected.eventDate}</span>
                  </>
                )}
              </div>
              <h2 className="font-display text-3xl font-bold text-white leading-tight">
                {selected.title}
              </h2>
              <p className="text-base text-zinc-200 leading-relaxed">{selected.content}</p>

              {catalog.promotions.length > 0 && (
                <div className="pt-6 border-t border-white/10 space-y-3">
                  <div className="text-xs font-semibold text-[#B7F34A]">
                    Активные промокоды комплекса
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {catalog.promotions.map((p) => (
                      <div
                        key={p.id}
                        className="p-4 rounded-xl bg-[#0A0B0D] border border-white/10 text-xs space-y-1"
                      >
                        <div className="font-mono-num font-bold text-white">
                          {p.code} · -{p.discountPercent}%
                        </div>
                        <div className="text-zinc-300">{p.title}</div>
                        <div className="text-zinc-500">До {p.validUntil}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CommunityPage() {
  const { catalog, user, refreshCatalog, pushToast, navigate } = useArena();
  const [openFaq, setOpenFaq] = useState<number | null>(1);
  const [targetType, setTargetType] = useState<'complex' | 'trainer' | 'facility'>('complex');
  const [targetName, setTargetName] = useState('ARENA SPORT Бишкек');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  if (!catalog) return null;

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/auth');
      return;
    }
    setSavingReview(true);
    try {
      await createReviewInFirestore(user, { targetType, targetName, rating, comment });
      setComment('');
      await refreshCatalog();
      pushToast('success', 'Спасибо! Ваш отзыв сохранён и опубликован.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка публикации отзыва');
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-14">
      {/* Gallery */}
      <section className="space-y-6">
        <div>
          <h1 className="font-display text-4xl font-bold text-white">Галерея комплекса</h1>
          <p className="text-sm text-zinc-400 mt-2">
            Ключевые спортивные зоны, покрытия и атмосфера ARENA SPORT.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {catalog.gallery.map((g) => (
            <div
              key={g.id}
              className="bg-[#13151A] border border-white/10 rounded-2xl overflow-hidden"
            >
              <div className="aspect-[4/3] overflow-hidden">
                <FacilityImage
                  imageUrl={g.imageUrl}
                  alt={g.title}
                  theme={g.visualTheme}
                  title={g.title}
                  subtitle={g.zone}
                />
              </div>
              <div className="p-4">
                <div className="text-xs text-[#B7F34A]">{g.zone}</div>
                <div className="font-semibold text-white mt-0.5">{g.title}</div>
                <div className="text-xs text-zinc-400 mt-1">{g.caption}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Reviews */}
      <section className="border-t border-white/10 pt-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-display text-3xl font-bold text-white">Отзывы резидентов</h2>
          <div className="space-y-4">
            {catalog.reviews.map((rev) => (
              <div
                key={rev.id}
                className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">{rev.authorName}</span>
                  <span className="font-mono-num text-[#B7F34A]">
                    {'★'.repeat(rev.rating)} · {rev.createdAt}
                  </span>
                </div>
                <div className="text-xs text-zinc-400">{rev.targetName}</div>
                <p className="text-sm text-zinc-200 leading-relaxed">{rev.comment}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold text-white">Оставить отзыв</h3>
            {!user ? (
              <div className="space-y-3 text-sm text-zinc-400">
                <p>Войдите в аккаунт, чтобы оставить отзыв о комплексе, объекте или тренере.</p>
                <button
                  type="button"
                  onClick={() => navigate('/auth')}
                  className="px-4 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                >
                  Войти в аккаунт
                </button>
              </div>
            ) : (
              <form onSubmit={handleReviewSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Категория</label>
                  <select
                    value={targetType}
                    onChange={(e) => {
                      const v = e.target.value as 'complex' | 'trainer' | 'facility';
                      setTargetType(v);
                      if (v === 'complex') setTargetName('ARENA SPORT Бишкек');
                      else if (v === 'facility') setTargetName(catalog.facilities[0]?.name || '');
                      else setTargetName(catalog.trainers[0]?.fullName || '');
                    }}
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white"
                  >
                    <option value="complex">Комплекс в целом</option>
                    <option value="facility">Спортивный объект</option>
                    <option value="trainer">Тренер</option>
                  </select>
                </div>

                {targetType !== 'complex' && (
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Выберите объект/тренера</label>
                    <select
                      value={targetName}
                      onChange={(e) => setTargetName(e.target.value)}
                      className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white"
                    >
                      {targetType === 'facility'
                        ? catalog.facilities.map((f) => (
                            <option key={f.id} value={f.name}>
                              {f.name}
                            </option>
                          ))
                        : catalog.trainers.map((t) => (
                            <option key={t.id} value={t.fullName}>
                              {t.fullName}
                            </option>
                          ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Оценка</label>
                  <div className="flex gap-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRating(n)}
                        className={`p-2 rounded-lg border cursor-pointer ${
                          rating >= n
                            ? 'border-[#B7F34A] text-[#B7F34A]'
                            : 'border-white/10 text-zinc-500'
                        }`}
                      >
                        <Star className="w-4 h-4 fill-current" />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Комментарий</label>
                  <textarea
                    rows={3}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Поделитесь впечатлением о тренировке или зале..."
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingReview}
                  className="w-full py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold hover:bg-[#C8F76E] cursor-pointer"
                >
                  {savingReview ? 'Отправка...' : 'Опубликовать отзыв'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-white/10 pt-12 space-y-6">
        <h2 className="font-display text-3xl font-bold text-white">Частые вопросы (FAQ)</h2>
        <div className="divide-y divide-white/10 border border-white/10 rounded-2xl bg-[#13151A]">
          {catalog.faqs.map((faq) => {
            const isOpen = openFaq === faq.id;
            return (
              <div key={faq.id}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : faq.id)}
                  className="w-full px-6 py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
                >
                  <div>
                    <div className="text-xs text-[#B7F34A] mb-1">{faq.category}</div>
                    <div className="font-semibold text-white">{faq.question}</div>
                  </div>
                  <ChevronDown
                    className={`w-5 h-5 text-zinc-400 transition-transform shrink-0 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-sm text-zinc-300 leading-relaxed">{faq.answer}</div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function ContactsPage() {
  const { catalog, pushToast } = useArena();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('Корпоративное бронирование');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sentDone, setSentDone] = useState(false);

  if (!catalog) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await submitContactToFirestore({ name, phone, email, topic, message });
      pushToast('success', 'Обращение сохранено и передано администратору ARENA SPORT.');
      setSentDone(true);
      setName('');
      setPhone('');
      setEmail('');
      setMessage('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка отправки формы');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-10">
      <div>
        <h1 className="font-display text-4xl font-bold text-white">Контакты</h1>
        <p className="text-sm text-zinc-400 mt-2">
          Свяжитесь с ресепшн для индивидуальных экскурсий, турниров и корпоративных абонементов.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4 text-sm">
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-[#B7F34A] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Адрес комплекса</div>
                <div className="text-zinc-400 mt-0.5">{catalog.settings.address}</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Phone className="w-5 h-5 text-[#B7F34A] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Телефон ресепшн</div>
                <div className="font-mono-num text-zinc-400 mt-0.5">{catalog.settings.phone}</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Mail className="w-5 h-5 text-[#B7F34A] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Электронная почта</div>
                <div className="text-zinc-400 mt-0.5">{catalog.settings.email}</div>
              </div>
            </div>
          </div>

          <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-2">
            <div className="text-xs text-[#B7F34A] font-semibold">Часы работы</div>
            <div className="font-mono-num text-2xl font-bold text-white">
              {catalog.settings.openTime} — {catalog.settings.closeTime}
            </div>
            <p className="text-xs text-zinc-400">
              Без выходных · Бесплатный подземный и наземный паркинг для посетителей на 180 мест.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 bg-[#13151A] border border-white/10 rounded-2xl p-6 sm:p-8">
          <h2 className="font-display text-2xl font-bold text-white mb-5">Написать администратору</h2>
          {sentDone && (
            <div className="mb-5 p-4 rounded-xl bg-[#B7F34A]/10 border border-[#B7F34A]/40 text-sm text-[#B7F34A]">
              Ваше сообщение передано команде ARENA SPORT и доступно в журнале обращений
              администратора.
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Ваше имя *</label>
                <input
                  required
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Айбек Токтогулов"
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Телефон *</label>
                <input
                  required
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+996 555 000 000"
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.kg"
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Тема</label>
                <select
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                >
                  <option>Корпоративное бронирование</option>
                  <option>Персональные тренировки</option>
                  <option>Детские секции</option>
                  <option>Проведение турнира</option>
                  <option>Общий вопрос</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Сообщение *</label>
              <textarea
                required
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Опишите интересующий объект, дату или вопрос..."
                className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              disabled={sending}
              className="px-6 py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] disabled:opacity-50 cursor-pointer"
            >
              {sending ? 'Отправка...' : 'Отправить сообщение'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export function ArchitecturePage() {
  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-10">
      <div className="space-y-3">
        <div className="inline-flex items-center gap-2 text-xs text-[#B7F34A] font-medium">
          <Database className="w-4 h-4" />
          <span>Инженерная спецификация</span>
        </div>
        <h1 className="font-display text-4xl font-bold text-white">
          Архитектура: Облачная платформа и схема миграции на Laravel 12
        </h1>
        <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
          Работающая версия ARENA SPORT построена на стеке{' '}
          <strong className="text-white">
            React 19 + TypeScript + Express.js + Firebase Auth / Firestore + оплата ELQR (MBank)
          </strong>
          . Дополнительно в каталоге <code className="text-[#B7F34A]">/docs/</code> подготовлены
          реляционная схема MySQL 8 и спецификация REST API для корпоративного развёртывания на
          Laravel 12.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-2xl font-semibold text-white">
            Активный производственный контур
          </h2>
          <ul className="space-y-2 text-sm text-zinc-300">
            <li>• Постоянное хранилище Cloud Firestore с правилами безопасности и индексами</li>
            <li>• Атомарные транзакции блокировки слотов booking_slots против двойных броней</li>
            <li>• Регистрация и вход через Firebase Authentication (Google + Email/пароль)</li>
            <li>• Оплата по QR-коду (ELQR / MBank) и фиксация платежей в Cloud Firestore</li>
            <li>• Серверный AI-консультант на базе @google/genai</li>
          </ul>
        </div>

        <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-2xl font-semibold text-white">
            Реляционный эквивалент для Laravel 12 + MySQL 8
          </h2>
          <ul className="space-y-2 text-sm text-zinc-300">
            <li>• Полный SQL DDL на 29 таблиц с внешними ключами в /docs/database/schema.sql</li>
            <li>• Контракты эндпоинтов Sanctum / Policies в /docs/API_CONTRACTS.md</li>
            <li>• Поддержка локальных шлюзов КР (Elcart / MBank / DemirBank) через вебхуки</li>
            <li>• Слой сервисов клиента изолирован для переноса на Vue 3 + Pinia</li>
          </ul>
        </div>
      </div>

      <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold text-white">
          Реляционная схема (29 таблиц в /docs/database/schema.sql)
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 text-xs font-mono-num text-zinc-300">
          {[
            'users',
            'roles',
            'permissions',
            'user_roles',
            'role_permissions',
            'trainers',
            'sports',
            'facilities',
            'facility_images',
            'sections',
            'schedules',
            'training_sessions',
            'training_enrollments',
            'bookings',
            'booking_status_history',
            'memberships',
            'user_memberships',
            'payments',
            'payment_refunds',
            'attendance',
            'reviews',
            'news',
            'promotions',
            'notifications',
            'contact_messages',
            'ai_conversations',
            'ai_messages',
            'ai_recommendations',
            'audit_logs',
            'system_settings',
          ].map((tbl) => (
            <div key={tbl} className="px-3 py-2 rounded-lg bg-[#0A0B0D] border border-white/8">
              {tbl}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
