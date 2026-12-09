import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Award, Calendar, Check, Clock, MapPin, Shield, Users } from 'lucide-react';
import { FacilityImage, TrainerPortrait, formatKgs } from '../../components/VisualMedia';
import { useArena } from '../../context/ArenaContext';
import { updateOwnProfile } from '../../services/firestoreService';

export function AboutPage() {
  const { catalog, navigate } = useArena();
  if (!catalog) return null;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="text-xs font-medium text-[#B7F34A]">О комплексе ARENA SPORT</div>
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-white leading-tight">
            Инфраструктура олимпийского уровня в центре Бишкека
          </h1>
          <p className="text-base text-zinc-300 leading-relaxed">
            ARENA SPORT объединяет 8 сертифицированных спортивных объектов под одной крышей: от
            главной баскетбольной арены и футбольных манежей до 50-метрового бассейна и боевого
            крыла. Мы спроектировали комплекс так, чтобы профессиональные атлеты, корпоративные
            команды и семьи тренировались в безопасной и технологичной среде.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/facilities')}
              className="px-5 py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] cursor-pointer"
            >
              Смотреть объекты
            </button>
            <button
              type="button"
              onClick={() => navigate('/ai')}
              className="px-5 py-3 rounded-xl border border-white/15 text-sm font-medium text-white hover:bg-white/5 cursor-pointer"
            >
              Подобрать программу
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 grid grid-cols-2 gap-4">
          {[
            { k: '12 400 м²', v: 'Общая площадь комплекса' },
            { k: '8 объектов', v: 'Залы, поля, бассейн, ринг' },
            { k: '280 мест', v: 'Трибуна главной арены' },
            { k: '99.4%', v: 'Оценка чистоты и сервиса' },
          ].map((m) => (
            <div key={m.k} className="bg-[#13151A] border border-white/10 rounded-2xl p-6">
              <div className="font-display text-3xl font-bold text-[#B7F34A]">{m.k}</div>
              <div className="text-xs text-zinc-400 mt-1.5">{m.v}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-white/10 pt-12">
        {[
          {
            title: 'Спортивная безопасность',
            desc: 'Амортизирующие покрытия FIBA и FIFA снижают ударную нагрузку на колени и голеностоп. В боевом крыле и аква-зоне дежурит медицинский пост.',
          },
          {
            title: 'Цифровой доступ без очередей',
            desc: 'Онлайн-бронирование слотов, прозрачные тарифы в KGS, автоматический учёт квот абонемента и мгновенные уведомления в кабинете.',
          },
          {
            title: 'Детские секции и турниры',
            desc: '4 профильные академии для детей от 4 лет и регулярные городские чемпионаты по футзалу, баскетболу и плаванию.',
          },
        ].map((card, i) => (
          <div key={card.title} className="bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-3">
            <div className="font-mono-num text-xs text-[#B7F34A]">0{i + 1}. Стандарт комплекса</div>
            <h2 className="font-display text-2xl font-semibold text-white">{card.title}</h2>
            <p className="text-sm text-zinc-400 leading-relaxed">{card.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SportsPage() {
  const {
    user,
    catalog,
    navigate,
    setPreselectedSportSlug,
    reloadAuthUser,
    refreshAccount,
    pushToast,
  } = useArena();
  const [category, setCategory] = useState<string>('all');
  const [savingSlug, setSavingSlug] = useState<string | null>(null);

  if (!catalog) return null;

  const handleSelectDirection = async (sportSlug: string, sportName: string) => {
    if (!user) {
      setPreselectedSportSlug(sportSlug);
      pushToast('info', `Войдите или зарегистрируйтесь, чтобы закрепить направление «${sportName}».`);
      navigate('/auth');
      return;
    }
    setSavingSlug(sportSlug);
    try {
      await updateOwnProfile(user.uid || String(user.id), {
        fullName: user.fullName,
        phone: user.phone || '+996 555 000 000',
        preferredSportSlug: sportSlug,
      });
      await Promise.all([reloadAuthUser(), refreshAccount()]);
      pushToast('success', `Направление «${sportName}» сохранено в вашем профиле.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Не удалось сохранить направление');
    } finally {
      setSavingSlug(null);
    }
  };

  const categories = [
    { id: 'all', label: 'Все дисциплины' },
    { id: 'team', label: 'Командные' },
    { id: 'aquatics', label: 'Водные' },
    { id: 'fitness', label: 'Фитнес' },
    { id: 'combat', label: 'Единоборства' },
    { id: 'gymnastics', label: 'Гимнастика' },
  ];

  const items =
    category === 'all'
      ? catalog.sports
      : catalog.sports.filter((s) => s.category === category);

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold text-white">Виды спорта</h1>
          <p className="text-sm sm:text-base text-zinc-400 mt-2">
            9 ключевых спортивных направлений с профессиональными залами и сертифицированными тренерами.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-[#13151A] p-1.5 rounded-xl border border-white/10">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                category === c.id
                  ? 'bg-[#B7F34A] text-[#0A0B0D]'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {items.map((sport) => {
          const relatedFacilities = catalog.facilities.filter((f) =>
            f.sportSlugs.includes(sport.slug)
          );
          const relatedTrainers = catalog.trainers.filter((t) =>
            t.sportSlugs.includes(sport.slug)
          );

          return (
            <div
              key={sport.id}
              className="bg-[#13151A] border border-white/10 rounded-2xl p-6 flex flex-col justify-between space-y-5"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>{sport.accentMetric}</span>
                  <span className="font-mono-num text-[#B7F34A]">~{sport.caloriesPerHour} ккал/ч</span>
                </div>
                <h2 className="font-display text-2xl font-bold text-white mt-2">{sport.name}</h2>
                <p className="text-sm text-zinc-300 mt-3 leading-relaxed">{sport.fullDescription}</p>

                <div className="mt-4 pt-4 border-t border-white/8 space-y-2 text-xs text-zinc-400">
                  <div>Возраст: {sport.ageGroup}</div>
                  <div>
                    Инвентарь: {sport.equipmentIncluded ? 'Выдаётся в комплексе' : 'Личная экипировка'}
                  </div>
                  <div>
                    Объекты: {relatedFacilities.map((f) => f.name).join(', ') || 'Главная арена'}
                  </div>
                  <div>
                    Тренеры: {relatedTrainers.map((t) => t.fullName).join(', ') || 'Штат комплекса'}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  disabled={savingSlug === sport.slug}
                  onClick={() => handleSelectDirection(sport.slug, sport.name)}
                  className={`w-full py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    user?.preferredSportSlug === sport.slug
                      ? 'bg-[#B7F34A]/15 border border-[#B7F34A] text-[#B7F34A]'
                      : 'bg-white/10 hover:bg-white/15 text-white'
                  }`}
                >
                  {user?.preferredSportSlug === sport.slug && <Check className="w-3.5 h-3.5" />}
                  <span>
                    {savingSlug === sport.slug
                      ? 'Сохранение...'
                      : user?.preferredSportSlug === sport.slug
                        ? 'Ваше выбранное направление'
                        : 'Выбрать моим направлением'}
                  </span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPreselectedSportSlug(sport.slug);
                      navigate('/schedule');
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold hover:bg-[#C8F76E] cursor-pointer"
                  >
                    Расписание
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/booking')}
                    className="flex-1 py-2.5 rounded-xl border border-white/15 text-xs font-medium text-white hover:bg-white/5 cursor-pointer"
                  >
                    Арендовать зал
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function FacilitiesPage({ slug }: { slug?: string }) {
  const { catalog, navigate, setPreselectedFacilityId } = useArena();
  const [sportFilter, setSportFilter] = useState<string>('all');

  if (!catalog) return null;

  if (slug) {
    const facility = catalog.facilities.find((f) => f.slug === slug);
    if (!facility) {
      return (
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
          <h1 className="font-display text-3xl font-bold text-white">Объект не найден</h1>
          <button
            type="button"
            onClick={() => navigate('/facilities')}
            className="px-5 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold cursor-pointer"
          >
            Вернуться к списку объектов
          </button>
        </div>
      );
    }

    const sessions = catalog.trainingSessions.filter((s) => s.facilityId === facility.id);

    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-10">
        <button
          type="button"
          onClick={() => navigate('/facilities')}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Все спортивные объекты</span>
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-white/10 min-h-[340px]">
            <FacilityImage
              imageUrl={facility.imageUrl}
              alt={facility.name}
              theme={facility.visualTheme}
              title={facility.name}
              subtitle={facility.zoneLabel}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="lg:col-span-5 bg-[#13151A] border border-white/10 rounded-2xl p-7 flex flex-col justify-between space-y-6">
            <div>
              <div className="text-xs text-[#B7F34A] font-medium">{facility.zoneLabel}</div>
              <h1 className="font-display text-3xl font-bold text-white mt-2">{facility.name}</h1>
              <p className="text-sm text-zinc-300 mt-3 leading-relaxed">{facility.description}</p>

              <div className="mt-6 grid grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#0A0B0D] border border-white/8">
                  <div className="text-zinc-400">Вместимость</div>
                  <div className="font-mono-num text-base font-semibold text-white mt-1">
                    до {facility.capacity} чел.
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#0A0B0D] border border-white/8">
                  <div className="text-zinc-400">Площадь</div>
                  <div className="font-mono-num text-base font-semibold text-white mt-1">
                    {facility.areaSqm} м²
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#0A0B0D] border border-white/8">
                  <div className="text-zinc-400">Часы работы</div>
                  <div className="font-mono-num text-base font-semibold text-white mt-1">
                    {String(facility.openHour).padStart(2, '0')}:00–{String(facility.closeHour).padStart(2, '0')}:00
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#0A0B0D] border border-white/8">
                  <div className="text-zinc-400">Покрытие</div>
                  <div className="text-white font-medium mt-1 truncate">{facility.surfaceType}</div>
                </div>
              </div>

              <div className="mt-5">
                <div className="text-xs font-semibold text-zinc-300 mb-2">Оснащение и удобства</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-zinc-400">
                  {facility.amenities.map((a) => (
                    <span key={a} className="inline-flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-[#B7F34A]" />
                      {a}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-5 border-t border-white/10 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-zinc-400">Стоимость аренды</div>
                <div className="font-mono-num text-2xl font-bold text-white">
                  {formatKgs(facility.hourlyRateKgs)}
                  <span className="text-xs font-normal text-zinc-400"> / час</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreselectedFacilityId(facility.id);
                  navigate('/booking');
                }}
                className="px-5 py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] cursor-pointer"
              >
                Забронировать
              </button>
            </div>
          </div>
        </div>

        {sessions.length > 0 && (
          <div className="space-y-4">
            <h2 className="font-display text-2xl font-bold text-white">
              Ближайшие групповые тренировки на этом объекте
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="bg-[#13151A] border border-white/10 rounded-xl p-5 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-xs font-mono-num text-[#B7F34A]">
                      {s.date} · {s.startTime}–{s.endTime}
                    </div>
                    <div className="font-semibold text-white mt-1">{s.title}</div>
                    <div className="text-xs text-zinc-400 mt-1">
                      Мест: {s.capacity - s.enrolledCount} из {s.capacity}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/schedule')}
                    className="px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold text-white hover:border-[#B7F34A] cursor-pointer"
                  >
                    В расписание
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const list =
    sportFilter === 'all'
      ? catalog.facilities
      : catalog.facilities.filter((f) => f.sportSlugs.includes(sportFilter));

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold text-white">Спортивные объекты</h1>
          <p className="text-sm sm:text-base text-zinc-400 mt-2">
            Выберите площадку для просмотра технических характеристик, вместимости и онлайн-бронирования.
          </p>
        </div>

        <select
          value={sportFilter}
          onChange={(e) => setSportFilter(e.target.value)}
          aria-label="Фильтр по виду спорта"
          className="bg-[#13151A] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#B7F34A]"
        >
          <option value="all">Все виды спорта</option>
          {catalog.sports.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {list.map((facility) => (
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
            </div>
            <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
              <div>
                <div className="text-xs text-zinc-400">
                  {facility.zoneLabel} · до {facility.capacity} чел. · {facility.areaSqm} м²
                </div>
                <h2 className="font-display text-xl font-bold text-white mt-1.5">{facility.name}</h2>
                <p className="text-sm text-zinc-400 mt-2 line-clamp-2">{facility.description}</p>
              </div>
              <div className="pt-4 border-t border-white/10 flex items-center justify-between">
                <div className="font-mono-num text-lg font-bold text-white">
                  {formatKgs(facility.hourlyRateKgs)}
                  <span className="text-xs font-normal text-zinc-400"> / ч</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/facilities/${facility.slug}`)}
                    className="px-3 py-2 rounded-lg border border-white/15 text-xs text-zinc-200 hover:text-white cursor-pointer"
                  >
                    Обзор
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreselectedFacilityId(facility.id);
                      navigate('/booking');
                    }}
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
    </div>
  );
}

export function TrainersPage({ slug }: { slug?: string }) {
  const { catalog, navigate } = useArena();
  const [sportFilter, setSportFilter] = useState<string>('all');

  if (!catalog) return null;

  if (slug) {
    const trainer = catalog.trainers.find((t) => t.slug === slug);
    if (!trainer) {
      return (
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
          <h1 className="font-display text-3xl font-bold text-white">Тренер не найден</h1>
          <button
            type="button"
            onClick={() => navigate('/trainers')}
            className="px-5 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold cursor-pointer"
          >
            Все тренеры
          </button>
        </div>
      );
    }

    const trainerSessions = catalog.trainingSessions.filter((s) => s.trainerId === trainer.id);

    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-10">
        <button
          type="button"
          onClick={() => navigate('/trainers')}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Весь тренерский штаб</span>
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-4 rounded-2xl overflow-hidden border border-white/10 min-h-[360px]">
            <TrainerPortrait
              photoUrl={trainer.photoUrl}
              fullName={trainer.fullName}
              initials={trainer.initials}
              specialization={trainer.specialization}
            />
          </div>

          <div className="lg:col-span-8 bg-[#13151A] border border-white/10 rounded-2xl p-7 sm:p-9 space-y-6">
            <div>
              <div className="text-xs text-[#B7F34A] font-medium">{trainer.specialization}</div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1.5">
                {trainer.fullName}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-zinc-300 font-mono-num">
                <span>Стаж: {trainer.experienceYears} лет</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#B7F34A]">★ {trainer.rating} ({trainer.reviewsCount} отзывов)</span>
                <span aria-hidden="true">·</span>
                <span>Персональная: {formatKgs(trainer.hourlyPersonalRateKgs)} / час</span>
              </div>
            </div>

            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">{trainer.bio}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-white/10">
              <div>
                <h2 className="text-xs font-semibold text-zinc-400 mb-2.5">Сертификации</h2>
                <ul className="space-y-1.5 text-sm text-zinc-200">
                  {trainer.certifications.map((c) => (
                    <li key={c} className="flex items-center gap-2">
                      <Award className="w-4 h-4 text-[#B7F34A] shrink-0" />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h2 className="text-xs font-semibold text-zinc-400 mb-2.5">Достижения и график</h2>
                <ul className="space-y-1.5 text-sm text-zinc-200">
                  {trainer.achievements.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                  <li className="text-xs text-zinc-400 pt-2">
                    Дни работы: {trainer.workingDays.join(', ')}
                  </li>
                </ul>
              </div>
            </div>

            <div className="pt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate('/schedule')}
                className="px-5 py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] cursor-pointer"
              >
                Записаться на групповую
              </button>
              <button
                type="button"
                onClick={() => navigate('/contacts')}
                className="px-5 py-3 rounded-xl border border-white/15 text-sm font-medium text-white hover:bg-white/5 cursor-pointer"
              >
                Запрос на персональную тренировку
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="font-display text-2xl font-bold text-white">Ближайшие занятия тренера</h2>
          {trainerSessions.length === 0 ? (
            <div className="bg-[#13151A] border border-white/10 rounded-xl p-6 text-sm text-zinc-400">
              На ближайшие дни групповых слотов нет — доступны индивидуальные тренировки по записи.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {trainerSessions.map((s) => (
                <div
                  key={s.id}
                  className="bg-[#13151A] border border-white/10 rounded-xl p-5 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-xs font-mono-num text-[#B7F34A]">
                      {s.date} · {s.startTime}–{s.endTime}
                    </div>
                    <div className="font-semibold text-white mt-1">{s.title}</div>
                    <div className="text-xs text-zinc-400 mt-1 font-mono-num">
                      {formatKgs(s.priceKgs)} · Свободно {s.capacity - s.enrolledCount} мест
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/schedule')}
                    className="px-4 py-2 rounded-lg bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                  >
                    Перейти
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const list =
    sportFilter === 'all'
      ? catalog.trainers
      : catalog.trainers.filter((t) => t.sportSlugs.includes(sportFilter));

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold text-white">Тренерский штаб</h1>
          <p className="text-sm sm:text-base text-zinc-400 mt-2">
            Мастера спорта и сертифицированные наставники по всем 9 дисциплинам комплекса.
          </p>
        </div>

        <select
          value={sportFilter}
          onChange={(e) => setSportFilter(e.target.value)}
          aria-label="Фильтр тренеров по спорту"
          className="bg-[#13151A] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#B7F34A]"
        >
          <option value="all">Все направления</option>
          {catalog.sports.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {list.map((trainer) => (
          <div
            key={trainer.id}
            className="bg-[#13151A] border border-white/10 rounded-2xl overflow-hidden flex flex-col"
          >
            <div className="aspect-[3/4] overflow-hidden">
              <TrainerPortrait
                photoUrl={trainer.photoUrl}
                fullName={trainer.fullName}
                initials={trainer.initials}
                specialization={trainer.specialization}
              />
            </div>
            <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white">{trainer.fullName}</h2>
                <p className="text-xs text-zinc-400 mt-1">{trainer.specialization}</p>
                <div className="mt-3 flex items-center gap-2 text-xs text-zinc-300 font-mono-num">
                  <span>Стаж {trainer.experienceYears} лет</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#B7F34A]">★ {trainer.rating}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/trainers/${trainer.slug}`)}
                className="w-full py-2.5 rounded-xl border border-white/15 text-xs font-semibold text-white hover:border-[#B7F34A] hover:text-[#B7F34A] transition-colors cursor-pointer"
              >
                Профиль и расписание
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
