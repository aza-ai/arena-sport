import { GoogleGenAI, Type } from '@google/genai';
import type {
  AiChatResponse,
  AiRecommendationResult,
  Facility,
  MembershipPlan,
  Sport,
  Trainer,
} from '../src/types/domain.ts';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0],
  attempts = 3
) {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (!isTransient || i === attempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 500 * Math.pow(2, i)));
    }
  }
  throw lastErr;
}

function safeJsonParse<T>(rawText: string | undefined, fallback: T): T {
  if (!rawText) return fallback;
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '');
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

export interface ComplexPublicContext {
  sports: Sport[];
  facilities: Facility[];
  trainers: Trainer[];
  memberships: MembershipPlan[];
  hours: string;
  address: string;
  phone: string;
}

export async function runComplexAssistantChat(
  message: string,
  history: { role: 'user' | 'assistant'; text: string }[],
  ctx: ComplexPublicContext
): Promise<AiChatResponse> {
  const ai = createGeminiClient();
  const cleanMsg = message.trim();

  if (!ai) {
    return buildDemoChatResponse(cleanMsg, ctx);
  }

  const catalogSummary = {
    address: ctx.address,
    hours: ctx.hours,
    phone: ctx.phone,
    sports: ctx.sports.map((s) => `${s.name}: ${s.shortDescription} (${s.accentMetric})`),
    facilities: ctx.facilities.map(
      (f) => `${f.name} — ${f.hourlyRateKgs} сом/час, вместимость ${f.capacity} чел.`
    ),
    memberships: ctx.memberships.map(
      (m) => `${m.name}: ${m.priceKgs} сом / ${m.durationDays} дн. (${m.restrictions})`
    ),
    trainers: ctx.trainers.map(
      (t) => `${t.fullName} — ${t.specialization}, стаж ${t.experienceYears} лет`
    ),
  };

  const systemInstruction = `Ты — официальный AI-консультант многофункционального спортивного комплекса ARENA SPORT в Бишкеке.
Отвечай вежливо, точно и лаконично на русском языке.
Используй ТОЛЬКО утверждённые данные комплекса ниже.
Строгие правила:
- НЕ ставь медицинские диагнозы и не давай лечебных назначений.
- НЕ подтверждай оплаты, не изменяй цены и не оформляй бронирования без явного действия пользователя на сайте.
- Указывай цены только в сомах (KGS).
- Если пользователь хочет забронировать зал или записаться на тренировку, направляй его в соответствующий раздел сайта.

Данные комплекса:
${JSON.stringify(catalogSummary, null, 2)}`;

  const conversationText = history
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'Клиент' : 'Ассистент'}: ${h.text}`)
    .join('\n');

  const prompt = conversationText
    ? `${conversationText}\nКлиент: ${cleanMsg}`
    : cleanMsg;

  const response = await generateWithRetry(ai, {
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction,
    },
  });

  const reply =
    response.text?.trim() ||
    'Уточните, пожалуйста, ваш вопрос по объектам, расписанию или абонементам ARENA SPORT.';

  return {
    mode: 'gemini',
    reply,
    suggestedActions: inferActionsFromText(cleanMsg + ' ' + reply),
  };
}

export async function runProgramRecommendation(
  prefs: {
    goal: string;
    experience: string;
    preferredTime: string;
    format: string;
    frequencyPerWeek: number;
  },
  ctx: ComplexPublicContext
): Promise<AiRecommendationResult> {
  const ai = createGeminiClient();

  if (!ai) {
    return buildDemoRecommendation(prefs, ctx);
  }

  const prompt = `Подбери персональную спортивную программу в комплексе ARENA SPORT (Бишкек) на русском языке.
Параметры клиента (без персональных данных):
- Цель: ${prefs.goal}
- Уровень подготовки: ${prefs.experience}
- Удобное время: ${prefs.preferredTime}
- Предпочтительный формат: ${prefs.format}
- Частота тренировок в неделю: ${prefs.frequencyPerWeek}

Доступные виды спорта: ${ctx.sports.map((s) => `${s.slug} (${s.name})`).join(', ')}
Доступные объекты: ${ctx.facilities.map((f) => `${f.slug} (${f.name}, ${f.hourlyRateKgs} сом/ч)`).join(', ')}
Тренеры: ${ctx.trainers.map((t) => `id=${t.id} ${t.fullName} (${t.specialization})`).join(', ')}
Тарифы: ${ctx.memberships.map((m) => `${m.code} (${m.name} - ${m.priceKgs} сом)`).join(', ')}

Без медицинских диагнозов. Дай практичный план на неделю и подбери 2-3 спорта, 2 объекта, 2 тренеров и 1 тариф.`;

  const response = await generateWithRetry(ai, {
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'Ты спортивный методист ARENA SPORT. Возвращай строго валидный JSON по заданной схеме на русском языке. Используй только существующие slug и id из запроса.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'summary',
          'recommendedSports',
          'recommendedFacilities',
          'recommendedTrainers',
          'recommendedPlan',
          'weeklyPlan',
        ],
        properties: {
          summary: { type: Type.STRING },
          recommendedSports: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['slug', 'name', 'reason'],
              properties: {
                slug: { type: Type.STRING },
                name: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
            },
          },
          recommendedFacilities: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['slug', 'name', 'bestTime'],
              properties: {
                slug: { type: Type.STRING },
                name: { type: Type.STRING },
                bestTime: { type: Type.STRING },
              },
            },
          },
          recommendedTrainers: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['id', 'fullName', 'focus'],
              properties: {
                id: { type: Type.INTEGER },
                fullName: { type: Type.STRING },
                focus: { type: Type.STRING },
              },
            },
          },
          recommendedPlan: {
            type: Type.OBJECT,
            required: ['code', 'name', 'reason'],
            properties: {
              code: { type: Type.STRING },
              name: { type: Type.STRING },
              reason: { type: Type.STRING },
            },
          },
          weeklyPlan: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
      },
    },
  });

  const raw = safeJsonParse<Record<string, any>>(response.text, {});
  const validPlanCodes = ['single', 'basic', 'standard', 'premium', 'vip'];
  const planCode = validPlanCodes.includes(raw?.recommendedPlan?.code)
    ? raw.recommendedPlan.code
    : 'standard';

  return {
    mode: 'gemini',
    summary: raw.summary || 'Персональный маршрут тренировок в ARENA SPORT сформирован.',
    recommendedSports: Array.isArray(raw.recommendedSports) ? raw.recommendedSports.slice(0, 3) : [],
    recommendedFacilities: Array.isArray(raw.recommendedFacilities)
      ? raw.recommendedFacilities.slice(0, 2)
      : [],
    recommendedTrainers: Array.isArray(raw.recommendedTrainers)
      ? raw.recommendedTrainers.slice(0, 2)
      : [],
    recommendedPlan: {
      code: planCode,
      name: raw?.recommendedPlan?.name || 'Standard',
      reason: raw?.recommendedPlan?.reason || 'Оптимальный баланс цены и доступа в зал и бассейн.',
    },
    weeklyPlan: Array.isArray(raw.weeklyPlan) ? raw.weeklyPlan : [],
    disclaimer:
      'Рекомендация носит спортивно-информационный характер и не является медицинской консультацией.',
  };
}

export async function runOccupancyInsights(aggregated: {
  peakHours: string;
  quietHours: string;
  topFacility: string;
  utilizationByFacility: { name: string; occupancyPercent: number; bookingsCount: number }[];
}): Promise<{ mode: 'gemini' | 'demo'; insights: string[]; recommendation: string }> {
  const ai = createGeminiClient();
  if (!ai) {
    const sorted = [...aggregated.utilizationByFacility].sort(
      (a, b) => b.occupancyPercent - a.occupancyPercent
    );
    const highest = sorted[0];
    const lowest = sorted[sorted.length - 1];
    return {
      mode: 'demo',
      insights: [
        `Пиковая нагрузка комплекса приходится на ${aggregated.peakHours} — в это время заполняемость игровых зон достигает максимума.`,
        `Наиболее востребованный объект сейчас: ${highest?.name || aggregated.topFacility} (${highest?.occupancyPercent ?? 78}%).`,
        `Лучшее окно для спокойных тренировок и скидки 15% — ${aggregated.quietHours} (свободно до 65% слотов на ${lowest?.name || 'дополнительных площадках'}).`,
      ],
      recommendation:
        'Для командных игр бронируйте манеж и главную арену за 2–3 дня, либо выбирайте утренний и дневной интервалы с пониженной загрузкой.',
    };
  }

  const response = await generateWithRetry(ai, {
    model: 'gemini-4-hydrogen',
    contents: `Проанализируй агрегированную статистику загруженности спортивного комплекса ARENA SPORT и сформулируй 3 кратких вывода и 1 рекомендацию на русском языке.
Данные (без ПДн): ${JSON.stringify(aggregated)}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        required: ['insights', 'recommendation'],
        properties: {
          insights: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendation: { type: Type.STRING },
        },
      },
    },
  });

  const parsed = safeJsonParse<{ insights?: string[]; recommendation?: string }>(response.text, {});
  return {
    mode: 'gemini',
    insights: Array.isArray(parsed.insights) && parsed.insights.length > 0
      ? parsed.insights
      : [
          `Пиковые часы загруженности: ${aggregated.peakHours}.`,
          `Наиболее востребованный объект: ${aggregated.topFacility}.`,
          `Свободные окна для спокойных тренировок: ${aggregated.quietHours}.`,
        ],
    recommendation: parsed.recommendation || 'Планируйте бронирования заранее на пиковые вечерние часы.',
  };
}

export async function runAdminAnalyticsInsights(aggregatedKpis: {
  totalClients: number;
  activeMemberships: number;
  totalBookings: number;
  demoRevenueKgs: number;
  avgOccupancyPercent: number;
  topSports: { name: string; sessions: number }[];
}): Promise<{ mode: 'gemini' | 'demo'; summary: string; actionItems: string[] }> {
  const ai = createGeminiClient();

  if (!ai) {
    const leaderSport = aggregatedKpis.topSports[0]?.name || 'Бокс';
    return {
      mode: 'demo',
      summary: `В комплексе зарегистрировано ${aggregatedKpis.totalClients} клиентов и ${aggregatedKpis.activeMemberships} активных абонементов. Средняя загрузка объектов составляет ${aggregatedKpis.avgOccupancyPercent}%, а лидирующим направлением остаётся «${leaderSport}». Демо-выручка за период: ${aggregatedKpis.demoRevenueKgs.toLocaleString('ru-RU')} сом.`,
      actionItems: [
        'Расширить вечернюю сетку групповых тренировок по боксу и плаванию во вторник и четверг.',
        'Продвигать утренний промокод MORNING15 (-15%) для выравнивания загрузки с 07:00 до 11:00.',
        'Напоминать владельцам тарифа Basic о переходе на Standard с доступом в 50-метровый бассейн.',
      ],
    };
  }

  const response = await generateWithRetry(ai, {
    model: 'gemini-4-hydrogen',
    contents: `Ты — бизнес-аналитик спортивного комплекса ARENA SPORT. Проанализируй агрегированные показатели (демо-данные, без ПДн) и выдай краткое резюме и 3 управленческих шага на русском.
Показатели: ${JSON.stringify(aggregatedKpis)}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        required: ['summary', 'actionItems'],
        properties: {
          summary: { type: Type.STRING },
          actionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
      },
    },
  });

  const parsed = safeJsonParse<{ summary?: string; actionItems?: string[] }>(response.text, {});
  return {
    mode: 'gemini',
    summary: parsed.summary || 'Показатели комплекса стабильны.',
    actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
  };
}

function inferActionsFromText(text: string): { label: string; route: string }[] {
  const lower = text.toLowerCase();
  const actions: { label: string; route: string }[] = [];
  if (lower.includes('брон') || lower.includes('зал') || lower.includes('манеж') || lower.includes('поле')) {
    actions.push({ label: 'Забронировать объект', route: '/booking' });
  }
  if (lower.includes('абонемент') || lower.includes('тариф') || lower.includes('стоим') || lower.includes('цен')) {
    actions.push({ label: 'Смотреть абонементы', route: '/memberships' });
  }
  if (lower.includes('распис') || lower.includes('трениров') || lower.includes('запис')) {
    actions.push({ label: 'Открыть расписание', route: '/schedule' });
  }
  if (actions.length === 0) {
    actions.push({ label: 'Подобрать программу', route: '/ai' });
    actions.push({ label: 'Все объекты', route: '/facilities' });
  }
  return actions.slice(0, 2);
}

function buildDemoChatResponse(msg: string, ctx: ComplexPublicContext): AiChatResponse {
  const q = msg.toLowerCase();

  if (q.includes('цена') || q.includes('стоим') || q.includes('абонемент') || q.includes('тариф')) {
    return {
      mode: 'demo',
      reply:
        'В ARENA SPORT действуют 5 тарифов (в сомах KGS):\n• Разовое посещение — 900 сом\n• Basic — 4 500 сом/мес (тренажёрный зал + 4 групповые)\n• Standard — 7 900 сом/мес (зал + 50 м бассейн + сауна + 12 групповых + скидка 10% на бронь)\n• Premium — 12 500 сом/мес (полный безлимит и 2 персональные тренировки)\n• VIP Arena Club — 22 000 сом/мес (приоритет, шкафчик, 6 персональных тренировок).\nОформить тариф можно онлайн в разделе «Абонементы» через демо-оплату.',
      suggestedActions: [
        { label: 'Сравнить абонементы', route: '/memberships' },
        { label: 'Подобрать тариф с AI', route: '/ai' },
      ],
    };
  }

  if (q.includes('брон') || q.includes('футбол') || q.includes('манеж') || q.includes('баскетбол') || q.includes('арен')) {
    return {
      mode: 'demo',
      reply:
        'Для онлайн-бронирования доступны 8 объектов, включая Крытый футбольный манеж «Ала-Тоо» (3 800 сом/час), Главную Арену (4 200 сом/час) и Волейбольную площадку №2 (2 800 сом/час). Система проверяет слоты в реальном времени и исключает пересечения. Вы можете выбрать дату, время и длительность от 60 до 180 минут.',
      suggestedActions: [
        { label: 'Перейти к бронированию', route: '/booking' },
        { label: 'Каталог объектов', route: '/facilities' },
      ],
    };
  }

  if (q.includes('бассейн') || q.includes('плаван')) {
    return {
      mode: 'demo',
      reply:
        'Олимпийский бассейн длиной 50 м (8 дорожек, температура +27.5 °C, озоновая очистка) открыт ежедневно с 06:00 до 22:00. Доступен по разовому визиту (900 сом), по абонементам Standard/Premium/VIP или при аренде отдельной дорожки (1 800 сом/час). Групповые тренировки проводит старший тренер Айгуль Садыкова.',
      suggestedActions: [
        { label: 'Страница бассейна', route: '/facilities/olympic-pool-50m' },
        { label: 'Расписание по плаванию', route: '/schedule' },
      ],
    };
  }

  if (q.includes('время') || q.includes('график') || q.includes('адрес') || q.includes('где') || q.includes('контакт')) {
    return {
      mode: 'demo',
      reply: `Комплекс ARENA SPORT расположен по адресу: ${ctx.address}. Мы работаем ежедневно с ${ctx.hours}. Телефон ресепшн: ${ctx.phone}.`,
      suggestedActions: [
        { label: 'Контакты и карта', route: '/contacts' },
        { label: 'О комплексе', route: '/about' },
      ],
    };
  }

  if (q.includes('бокс') || q.includes('борьб') || q.includes('таэквондо') || q.includes('единобор')) {
    return {
      mode: 'demo',
      reply:
        'В боевом крыле комплекса проходят тренировки по боксу (Азамат Токтосунов), вольной борьбе (Нурлан Касымов) и таэквондо WT (Тимур Бекешев). Зал оборудован рингом 6х6 м, коврами UWW и мешками. Доступны группы для начинающих, детей и продвинутых спортсменов.',
      suggestedActions: [
        { label: 'Смотреть расписание', route: '/schedule' },
        { label: 'Наши тренеры', route: '/trainers' },
      ],
    };
  }

  return {
    mode: 'demo',
    reply:
      'Здравствуйте! Я AI-консультант ARENA SPORT (демо-режим). Помогу выбрать вид спорта из 9 направлений, проверить стоимость аренды залов в сомах, сравнить абонементы или подсказать расписание тренеров. Что именно вас интересует?',
    suggestedActions: [
      { label: 'Забронировать зал', route: '/booking' },
      { label: 'Подобрать программу', route: '/ai' },
    ],
  };
}

function buildDemoRecommendation(
  prefs: {
    goal: string;
    experience: string;
    preferredTime: string;
    format: string;
    frequencyPerWeek: number;
  },
  ctx: ComplexPublicContext
): AiRecommendationResult {
  const goal = prefs.goal.toLowerCase();
  let sportSlugs = ['fitness', 'swimming'];
  let planCode: 'basic' | 'standard' | 'premium' = 'standard';

  if (goal.includes('един') || goal.includes('бокс') || goal.includes('уверен') || goal.includes('сил')) {
    sportSlugs = ['boxing', 'wrestling', 'fitness'];
    planCode = prefs.frequencyPerWeek >= 4 ? 'premium' : 'standard';
  } else if (goal.includes('команд') || goal.includes('игр')) {
    sportSlugs = ['football', 'basketball', 'volleyball'];
    planCode = 'standard';
  } else if (goal.includes('восстанов') || goal.includes('спин') || goal.includes('гибк')) {
    sportSlugs = ['swimming', 'gymnastics'];
    planCode = 'standard';
  } else if (goal.includes('похуд') || goal.includes('вынос')) {
    sportSlugs = ['swimming', 'boxing', 'fitness'];
    planCode = prefs.frequencyPerWeek >= 4 ? 'premium' : 'standard';
  }

  const matchedSports = ctx.sports
    .filter((s) => sportSlugs.includes(s.slug))
    .map((s) => ({
      slug: s.slug,
      name: s.name,
      reason: `${s.shortDescription} Расход ~${s.caloriesPerHour} ккал/час.`,
    }));

  const matchedFacilities = ctx.facilities
    .filter((f) => f.sportSlugs.some((slug) => sportSlugs.includes(slug)))
    .slice(0, 2)
    .map((f) => ({
      slug: f.slug,
      name: f.name,
      bestTime:
        prefs.preferredTime === 'morning'
          ? '07:00–10:30 (свободные слоты, -15%)'
          : prefs.preferredTime === 'day'
            ? '12:00–16:00 (умеренная загрузка)'
            : '18:30–21:00 (основная вечерняя волна)',
    }));

  const matchedTrainers = ctx.trainers
    .filter((t) => t.sportSlugs.some((slug) => sportSlugs.includes(slug)))
    .slice(0, 2)
    .map((t) => ({
      id: t.id,
      fullName: t.fullName,
      focus: t.specialization,
    }));

  const plan = ctx.memberships.find((m) => m.code === planCode) || ctx.memberships[2];

  return {
    mode: 'demo',
    summary: `С учётом вашей цели («${prefs.goal}»), уровня «${prefs.experience}» и ритма ${prefs.frequencyPerWeek} раза в неделю оптимально сочетать базовую нагрузку с профильным залом и восстановлением.`,
    recommendedSports: matchedSports,
    recommendedFacilities: matchedFacilities,
    recommendedTrainers: matchedTrainers,
    recommendedPlan: {
      code: plan.code,
      name: plan.name,
      reason: `${plan.targetAudience}. Включает: ${plan.features[0]} и ${plan.features[1]}.`,
    },
    weeklyPlan: [
      `День 1 (${prefs.preferredTime === 'morning' ? 'утро' : 'вечер'}): ${matchedSports[0]?.name || 'Основное направление'} — 60 мин, техническая база и разминка.`,
      `День 2: ${matchedSports[1]?.name || 'Фитнес / Бассейн'} — 50–60 мин, развитие аэробной выносливости.`,
      prefs.frequencyPerWeek >= 3
        ? `День 3: Игровая или групповая сессия с тренером ${matchedTrainers[0]?.fullName || 'комплекса'} + сауна для восстановления.`
        : 'День 3: Лёгкая мобильность и прогулка/восстановление.',
    ],
    disclaimer:
      'Подбор выполнен в демонстрационном режиме AI и носит информационный характер. Перед интенсивными нагрузками учитывайте индивидуальное самочувствие.',
  };
}
