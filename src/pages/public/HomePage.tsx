import React, { useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  Clock,
  MapPin,
  MessageSquare,
  Phone,
  Users,
} from 'lucide-react';
import { FacilityImage, TrainerPortrait, formatKgs } from '../../components/VisualMedia';
import { useArena } from '../../context/ArenaContext';
import { HERO_IMAGE_URL } from '../../data/seedData';
import { api } from '../../services/api';

const SKILL_LABEL: Record<string, string> = {
  beginner: 'Начальный',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  pro: 'Профи',
};

export function HomePage() {
  const {
    catalog,
    loadingCatalog,
    navigate,
    setPreselectedFacilityId,
    setPreselectedSportSlug,
    pushToast,
  } = useArena();

  const [quickQuestion, setQuickQuestion] = useState('');
  const [quickReply, setQuickReply] = useState<string | null>(null);
  const [quickMode, setQuickMode] = useState<'gemini' | 'demo' | null>(null);
  const [askingAi, setAskingAi] = useState(false);

  if (loadingCatalog || !catalog) {
    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="h-[460px] rounded-2xl bg-[#13151A] animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-[#13151A] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const handleBookFacility = (facilityId: number) => {
    setPreselectedFacilityId(facilityId);
    navigate('/booking');
  };

  const handleQuickAiAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickQuestion.trim()) return;
    setAskingAi(true);
    try {
      const res = await api.aiChat(quickQuestion, []);
      setQuickReply(res.reply);
      setQuickMode(res.mode);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка AI-ассистента');
    } finally {
      setAskingAi(false);
    }
  };

  return (
    <div className="pb-12">
      {/* 1. HERO SECTION */}
      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-8 pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between bg-[#13151A] border border-white/10 rounded-2xl p-7 sm:p-10">
            <div className="space-y-5">
              <div className="text-xs font-medium text-[#B7F34A] tracking-wide">
                Бишкек · Многофункциональный спортивный комплекс
              </div>
              <h1
                className="font-display font-bold text-white leading-[1.02] tracking-tight"
                style={{ fontSize: 'clamp(2.5rem, 4.5vw, 4.25rem)', textWrap: 'balance' }}
              >
                Твоя сила. Твоя арена.
              </h1>
              <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-xl">
                Девять олимпийских и игровых дисциплин, 50-метровый бассейн, футбольные манежи и
                единая цифровая платформа для онлайн-бронирования и тренировок.
              </p>
            </div>

            <div className="pt-8 space-y-6">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/booking')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] font-semibold text-sm hover:bg-[#C8F76E] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Забронировать объект</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/memberships')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl border border-white/15 bg-white/5 text-white font-medium text-sm hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Подобрать абонемент
                </button>
              </div>

              <div className="pt-5 border-t border-white/10 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-400">
                <span>Онлайн-слоты без звонков</span>
                <span aria-hidden="true">·</span>
                <span>Оплата в сомах (KGS)</span>
                <span aria-hidden="true">·</span>
                <span>06:00 — 23:30 ежедневно</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-white/10 min-h-[320px] lg:min-h-[480px]">
            <FacilityImage
              imageUrl={HERO_IMAGE_URL}
              alt="Главная баскетбольная и игровая арена комплекса ARENA SPORT"
              theme="arena"
              title="Главная Арена ARENA SPORT"
              className="w-full h-full lg:h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent pointer-events-none" />
            <div className="absolute bottom-6 left-6 right-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <div className="text-xs text-zinc-300">Сектор A · Центральный корт</div>
                <div className="font-display text-2xl font-semibold text-white mt-0.5">
                  Паркет FIBA Level 1 и трибуна на 280 мест
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('/facilities/main-arena-court')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B7F34A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Подробнее об арене</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Full-width 4-column Proof Strip immediately below Hero */}
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { value: '12 400 м²', label: 'Крытой спортивной площади' },
            { value: '9 дисциплин', label: 'От футбола до плавания 50 м' },
            { value: '8 тренеров', label: 'Мастера спорта и сертифицированные профи' },
            { value: 'от 900 сом', label: 'Разовый визит и гибкие тарифы' },
          ].map((stat) => (
            <div
              key={stat.value}
              className="bg-[#13151A] border border-white/10 rounded-xl px-5 py-4"
            >
              <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                {stat.value}
              </div>
              <div className="text-xs text-zinc-400 mt-1">{stat.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. SPORTS CATEGORIES (All 9 disciplines) */}
      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 py-14 border-t border-white/8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
              Виды спорта и направления
            </h2>
            <p className="text-sm sm:text-base text-zinc-400 mt-2 max-w-2xl">
              Девять профильных направлений для взрослых, юношеских секций и командных игр.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/sports')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#B7F34A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Все 9 дисциплин</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {catalog.sports.map((sport, idx) => (
            <button
              key={sport.id}
              type="button"
              onClick={() => {
                setPreselectedSportSlug(sport.slug);
                navigate('/schedule');
              }}
              className="group text-left bg-[#13151A] border border-white/10 hover:border-[#B7F34A]/60 rounded-xl p-6 transition-colors cursor-pointer flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-zinc-400 mb-3">
                  <span className="font-mono-num">0{idx + 1}</span>
                  <span>{sport.accentMetric}</span>
                </div>
                <h3 className="font-display text-2xl font-semibold text-white group-hover:text-[#B7F34A] transition-colors">
                  {sport.name}
                </h3>
                <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
                  {sport.shortDescription}
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-white/8 flex items-center justify-between text-xs text-zinc-300">
                <span>{sport.ageGroup}</span>
                <span className="font-mono-num text-[#B7F34A]">~{sport.caloriesPerHour} ккал/ч</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3. FACILITIES SHOWCASE */}
      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 py-14 border-t border-white/8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
              Спортивные объекты и залы
            </h2>
            <p className="text-sm sm:text-base text-zinc-400 mt-2">
              Мгновенная проверка свободных слотов и прозрачная почасовая стоимость в сомах.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/facilities')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#B7F34A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Каталог всех 8 объектов</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {catalog.facilities.slice(0, 6).map((facility) => (
            <div
              key={facility.id}
              className="bg-[#13151A] border border-white/10 rounded-2xl overflow-hidden flex flex-col"
            >
              <div className="aspect-[4/3] relative overflow-hidden">
                <FacilityImage
                  imageUrl={facility.imageUrl}
                  alt={facility.name}
                  theme={facility.visualTheme}
                  title={facility.name}
                  subtitle={facility.zoneLabel}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none" />
                <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-zinc-200">
                  <span>{facility.zoneLabel}</span>
                  <span className="font-mono-num">до {facility.capacity} чел.</span>
                </div>
              </div>

              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-display text-xl font-semibold text-white">
                    {facility.name}
                  </h3>
                  <div className="mt-1.5 text-xs text-zinc-400">
                    {facility.surfaceType} · {facility.areaSqm} м²
                  </div>
                  <p className="text-sm text-zinc-400 mt-3 line-clamp-2 leading-relaxed">
                    {facility.description}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-zinc-400">Аренда от</div>
                    <div className="font-mono-num text-lg font-bold text-white">
                      {formatKgs(facility.hourlyRateKgs)}
                      <span className="text-xs font-normal text-zinc-400"> / час</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/facilities/${facility.slug}`)}
                      className="px-3 py-2 rounded-lg border border-white/15 text-xs font-medium text-zinc-200 hover:text-white cursor-pointer"
                    >
                      Детали
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBookFacility(facility.id)}
                      className="px-3.5 py-2 rounded-lg bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold hover:bg-[#C8F76E] cursor-pointer"
                    >
                      Бронь
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. SCHEDULE PREVIEW & COACHES */}
      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 py-14 border-t border-white/8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Upcoming Trainings */}
          <div className="lg:col-span-7 space-y-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-3xl font-bold text-white">
                  Ближайшие тренировки
                </h2>
                <p className="text-sm text-zinc-400 mt-1">
                  Групповые занятия с контролем мест и записью онлайн.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/schedule')}
                className="text-sm font-semibold text-[#B7F34A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Всё расписание
              </button>
            </div>

            <div className="divide-y divide-white/8 border border-white/10 rounded-2xl bg-[#13151A]">
              {catalog.trainingSessions.slice(0, 5).map((session) => {
                const trainer = catalog.trainers.find((t) => t.id === session.trainerId);
                const spotsLeft = Math.max(0, session.capacity - session.enrolledCount);
                return (
                  <div
                    key={session.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        <span className="font-mono-num text-white">{session.date}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num text-[#B7F34A]">
                          {session.startTime}–{session.endTime}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{SKILL_LABEL[session.skillLevel] || session.skillLevel}</span>
                      </div>
                      <div className="font-semibold text-white text-base">{session.title}</div>
                      <div className="text-xs text-zinc-400">
                        Тренер: {trainer?.fullName || 'Штат комплекса'} · Осталось мест:{' '}
                        <span className="font-mono-num text-zinc-200">{spotsLeft}</span> из{' '}
                        <span className="font-mono-num">{session.capacity}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <span className="font-mono-num text-sm font-semibold text-white">
                        {formatKgs(session.priceKgs)}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate('/schedule')}
                        className="px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold text-white hover:border-[#B7F34A] hover:text-[#B7F34A] transition-colors cursor-pointer"
                      >
                        Записаться
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Coaching Team Preview */}
          <div className="lg:col-span-5 space-y-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-3xl font-bold text-white">Тренеры</h2>
                <p className="text-sm text-zinc-400 mt-1">
                  Наставники международного и республиканского уровня.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/trainers')}
                className="text-sm font-semibold text-[#B7F34A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Все тренеры
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
              {catalog.trainers.slice(0, 3).map((trainer) => (
                <button
                  key={trainer.id}
                  type="button"
                  onClick={() => navigate(`/trainers/${trainer.slug}`)}
                  className="text-left bg-[#13151A] border border-white/10 hover:border-[#B7F34A]/60 rounded-2xl p-4 flex items-center gap-4 transition-colors cursor-pointer"
                >
                  <div className="w-20 h-24 rounded-xl overflow-hidden shrink-0 border border-white/10">
                    <TrainerPortrait
                      photoUrl={trainer.photoUrl}
                      fullName={trainer.fullName}
                      initials={trainer.initials}
                      specialization={trainer.specialization}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-white truncate">{trainer.fullName}</div>
                    <div className="text-xs text-zinc-400 mt-0.5 line-clamp-2">
                      {trainer.specialization}
                    </div>
                    <div className="mt-2.5 flex items-center gap-2 text-xs text-zinc-300 font-mono-num">
                      <span>Стаж {trainer.experienceYears} лет</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#B7F34A]">★ {trainer.rating}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 5. MEMBERSHIPS PREVIEW */}
      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 py-14 border-t border-white/8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
              Абонементы ARENA SPORT
            </h2>
            <p className="text-sm sm:text-base text-zinc-400 mt-2">
              Прозрачные тарифы в сомах (KGS) со скидками на бронирование полей и доступом в бассейн.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/memberships')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#B7F34A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Сравнить все 5 тарифов</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {catalog.memberships.slice(1).map((plan) => (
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
                  <span>{plan.durationDays} дней</span>
                  {plan.isPopular && (
                    <span className="text-[#B7F34A] font-semibold">Выбор резидентов</span>
                  )}
                </div>
                <h3 className="font-display text-2xl font-bold text-white mt-2">{plan.name}</h3>
                <p className="text-xs text-zinc-400 mt-1">{plan.targetAudience}</p>
                <div className="mt-5 font-mono-num text-3xl font-bold text-white">
                  {formatKgs(plan.priceKgs)}
                </div>

                <ul className="mt-5 space-y-2.5 text-xs text-zinc-300">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#B7F34A] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => navigate('/memberships')}
                className={`mt-6 w-full py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  plan.isPopular
                    ? 'bg-[#B7F34A] text-[#0A0B0D] hover:bg-[#C8F76E]'
                    : 'border border-white/15 text-white hover:bg-white/5'
                }`}
              >
                Выбрать тариф
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 6. BENEFITS & INFRASTRUCTURE + AI ASSISTANT PREVIEW */}
      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 py-14 border-t border-white/8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-6 space-y-6">
            <h2 className="font-display text-3xl font-bold text-white">
              Почему выбирают ARENA SPORT
            </h2>
            <div className="divide-y divide-white/8 border-y border-white/8">
              {[
                {
                  num: '01.',
                  title: 'Антиконфликтное бронирование в реальном времени',
                  desc: 'Сервер проверяет занятость каждого зала и предлагает ближайшие альтернативные слоты при совпадении времени.',
                },
                {
                  num: '02.',
                  title: 'Озоновая очистка воды и климат-контроль',
                  desc: 'В 50-метровом бассейне поддерживается стабильная температура +27.5 °C без резкого запаха хлора.',
                },
                {
                  num: '03.',
                  title: 'Единый кабинет клиента и семьи',
                  desc: 'Контролируйте оставшиеся групповые визиты, историю посещений, уведомления и чеки в одном интерфейсе.',
                },
                {
                  num: '04.',
                  title: 'Умный подбор нагрузки на русском языке',
                  desc: 'Интеллектуальный помощник подскажет спорт, тренера и оптимальное время посещения с учётом загрузки залов.',
                },
              ].map((item) => (
                <div key={item.num} className="py-4 flex gap-4">
                  <span className="font-mono-num text-sm font-semibold text-[#B7F34A] shrink-0 pt-0.5">
                    {item.num}
                  </span>
                  <div>
                    <div className="font-semibold text-white">{item.title}</div>
                    <p className="text-sm text-zinc-400 mt-1 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Interactive AI Preview Box */}
          <div className="lg:col-span-6 bg-[#13151A] border border-white/10 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#B7F34A]">
                  <MessageSquare className="w-4 h-4" />
                  <span>AI-консультант ARENA SPORT</span>
                </div>
                <span className="text-xs text-zinc-400">
                  {catalog.aiMode === 'gemini' ? 'Gemini AI' : 'Демо-режим AI'}
                </span>
              </div>
              <h3 className="font-display text-2xl font-bold text-white mt-3">
                Задайте вопрос о залах, ценах или подборе тренировок
              </h3>
              <p className="text-sm text-zinc-400 mt-2">
                Например: «Сколько стоит аренда футбольного манежа?», «Какой абонемент включает
                бассейн?» или «С чего начать новичку?».
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                {[
                  'Сколько стоит абонемент с бассейном?',
                  'Как забронировать футбольный манеж?',
                  'Какие секции подходят для новичков?',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setQuickQuestion(sample)}
                    className="text-xs px-3 py-1.5 rounded-lg border border-white/10 bg-[#0A0B0D] text-zinc-300 hover:border-[#B7F34A] hover:text-white transition-colors cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>

              {quickReply && (
                <div className="mt-5 p-4 rounded-xl bg-[#0A0B0D] border border-white/10 text-sm text-zinc-200 whitespace-pre-line leading-relaxed">
                  <div className="text-xs text-[#B7F34A] mb-1.5">
                    Ответ ассистента ({quickMode === 'gemini' ? 'Gemini' : 'Демо-база комплекса'})
                  </div>
                  {quickReply}
                </div>
              )}
            </div>

            <div className="mt-6 space-y-3">
              <form onSubmit={handleQuickAiAsk} className="flex gap-2">
                <input
                  type="text"
                  value={quickQuestion}
                  onChange={(e) => setQuickQuestion(e.target.value)}
                  placeholder="Ваш вопрос на русском языке..."
                  className="flex-1 bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#B7F34A]"
                />
                <button
                  type="submit"
                  disabled={askingAi}
                  className="px-5 py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {askingAi ? 'Думаю...' : 'Спросить'}
                </button>
              </form>
              <button
                type="button"
                onClick={() => navigate('/ai')}
                className="text-xs font-medium text-zinc-400 hover:text-[#B7F34A] transition-colors cursor-pointer"
              >
                Открыть полный AI-подбор программы и аналитику загруженности →
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 7. NEWS & CONTACTS BAR */}
      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 py-14 border-t border-white/8">
        <div className="flex items-end justify-between gap-4 mb-8">
          <h2 className="font-display text-3xl font-bold text-white">Новости и события</h2>
          <button
            type="button"
            onClick={() => navigate('/news')}
            className="text-sm font-semibold text-[#B7F34A] hover:underline cursor-pointer"
          >
            Все публикации
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {catalog.news.slice(0, 3).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate('/news')}
              className="text-left bg-[#13151A] border border-white/10 hover:border-white/25 rounded-2xl p-6 transition-colors cursor-pointer flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono-num">
                  <span>{item.publishedAt}</span>
                  {item.eventDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#B7F34A]">Событие {item.eventDate}</span>
                    </>
                  )}
                </div>
                <h3 className="font-display text-xl font-semibold text-white mt-2.5 leading-snug">
                  {item.title}
                </h3>
                <p className="text-sm text-zinc-400 mt-2.5 leading-relaxed">{item.summary}</p>
              </div>
              <div className="mt-5 text-xs font-semibold text-[#B7F34A]">Читать далее →</div>
            </button>
          ))}
        </div>

        {/* Contact Strip */}
        <div className="mt-12 bg-[#13151A] border border-white/10 rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <h3 className="font-display text-2xl font-bold text-white">
              Приходите на пробную тренировку в Бишкеке
            </h3>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-zinc-300">
              <span className="inline-flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#B7F34A]" />
                {catalog.settings.address}
              </span>
              <span className="inline-flex items-center gap-2 font-mono-num">
                <Clock className="w-4 h-4 text-[#B7F34A]" />
                {catalog.settings.openTime}–{catalog.settings.closeTime}
              </span>
              <span className="inline-flex items-center gap-2 font-mono-num">
                <Phone className="w-4 h-4 text-[#B7F34A]" />
                {catalog.settings.phone}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/contacts')}
              className="px-5 py-3 rounded-xl border border-white/15 text-sm font-medium text-white hover:bg-white/5 cursor-pointer"
            >
              Связаться с нами
            </button>
            <button
              type="button"
              onClick={() => navigate('/booking')}
              className="px-5 py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] cursor-pointer inline-flex items-center gap-2"
            >
              <Calendar className="w-4 h-4" />
              <span>Выбрать слот</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
