import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import Stripe from 'stripe';
import {
  runAdminAnalyticsInsights,
  runComplexAssistantChat,
  runOccupancyInsights,
  runProgramRecommendation,
} from './server/aiService.ts';
import {
  INITIAL_BOOKINGS,
  INITIAL_FACILITIES,
  INITIAL_MEMBERSHIPS,
  INITIAL_PAYMENTS,
  INITIAL_PROMOTIONS,
  INITIAL_SPORTS,
  INITIAL_TRAINERS,
  INITIAL_TRAINING_SESSIONS,
  INITIAL_USERS,
  INITIAL_USER_MEMBERSHIPS,
  INITIAL_SETTINGS,
} from './src/data/seedData.ts';
import type { MembershipTierCode } from './src/types/domain.ts';

interface FirebaseTokenUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

interface AuthenticatedRequest extends Request {
  fbUser?: FirebaseTokenUser;
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Load provisioned Firebase projectId cleanly
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    firebaseProjectId = String(cfg.projectId || '');
  }
} catch {
  firebaseProjectId = '';
}

function getStripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  return new Stripe(key);
}

// ---------- ZERO-IAM FIREBASE ID TOKEN VERIFIER ----------

let cachedCerts: Record<string, string> = {};
let certsExpireAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpireAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase public certificates');
  }
  const cc = resp.headers.get('cache-control') || '';
  const match = cc.match(/max-age=(\d+)/);
  const maxAge = match ? Number(match[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpireAt = Date.now() + maxAge * 1000;
  return cachedCerts;
}

async function verifyFirebaseIdToken(idToken: string): Promise<FirebaseTokenUser | null> {
  if (!firebaseProjectId) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      iss?: string;
      aud?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (!payload.iat || payload.iat > nowSec + 300) return null;
    if (payload.aud !== firebaseProjectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;

    const certs = await getFirebasePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();

    const sigBuf = Buffer.from(sigB64, 'base64url');
    const valid = verifier.verify(cert, sigBuf);
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      emailVerified: Boolean(payload.email_verified),
      name: typeof payload.name === 'string' ? payload.name : undefined,
    };
  } catch {
    return null;
  }
}

// Stripe Webhook MUST receive raw body BEFORE express.json()
app.post(
  '/api/payments/webhook',
  express.raw({ type: 'application/json' }),
  (req: Request, res: Response) => {
    const stripe = getStripeClient();
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!stripe || !webhookSecret) {
      return res.status(503).json({ error: 'Stripe webhook is not configured.' });
    }
    const sig = req.headers['stripe-signature'];
    if (typeof sig !== 'string') {
      return res.status(400).send('Missing stripe-signature header');
    }
    try {
      const event = stripe.webhooks.constructEvent(req.body as Buffer, sig, webhookSecret);
      if (event.type === 'checkout.session.completed') {
        const session = event.data.object as Stripe.Checkout.Session;
        console.log(`Stripe checkout completed: ${session.id}, status=${session.payment_status}`);
      }
      return res.json({ received: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Webhook verification failed';
      return res.status(400).send(`Webhook Error: ${msg}`);
    }
  }
);

app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// Sliding-window rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxPerMinute: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || 'unknown';
    const key = `${ip}:${req.baseUrl || req.path}`;
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || entry.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    if (entry.count >= maxPerMinute) {
      return res.status(429).json({
        error: 'Слишком много запросов. Повторите попытку через минуту.',
      });
    }
    entry.count += 1;
    return next();
  };
}

app.use('/api', rateLimit(180));

async function requireFirebaseAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Требуется авторизация через Firebase Auth.' });
  }
  const token = header.slice(7).trim();
  const user = await verifyFirebaseIdToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Недействительный или истёкший токен авторизации.' });
  }
  if (!user.emailVerified) {
    return res.status(403).json({
      error: 'Подтвердите email (перейдите по ссылке из письма), чтобы совершать оплату.',
    });
  }
  req.fbUser = user;
  return next();
}

function getSafeBaseUrl(req: Request): string {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && /^https?:\/\/[a-zA-Z0-9._:-]+$/.test(origin)) {
    return origin;
  }
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && /^https?:\/\//.test(appUrl)) {
    return appUrl.replace(/\/$/, '');
  }
  return `http://localhost:${PORT}`;
}

function getComplexContext() {
  return {
    sports: INITIAL_SPORTS.filter((s) => s.isActive),
    facilities: INITIAL_FACILITIES.filter((f) => f.isActive),
    trainers: INITIAL_TRAINERS.filter((t) => t.isActive),
    memberships: INITIAL_MEMBERSHIPS,
    hours: `${INITIAL_SETTINGS.openTime}–${INITIAL_SETTINGS.closeTime}`,
    address: INITIAL_SETTINGS.address,
    phone: INITIAL_SETTINGS.phone,
  };
}

function getBaselineAnalytics() {
  const clients = INITIAL_USERS.filter((u) => u.role === 'client').length;
  const activeMemberships = INITIAL_USER_MEMBERSHIPS.filter((m) => m.status === 'active').length;
  const activeBookings = INITIAL_BOOKINGS.filter(
    (b) => b.status === 'confirmed' || b.status === 'pending' || b.status === 'completed'
  );
  const demoRevenueKgs = INITIAL_PAYMENTS.reduce((acc, p) => acc + p.amountKgs, 0);

  const utilizationByFacility = INITIAL_FACILITIES.map((fac) => {
    const count = INITIAL_BOOKINGS.filter(
      (b) => b.facilityId === fac.id && b.status !== 'cancelled' && b.status !== 'expired'
    ).length;
    const sessionsCount = INITIAL_TRAINING_SESSIONS.filter((s) => s.facilityId === fac.id).length;
    const occupancyPercent = Math.min(94, 34 + count * 14 + sessionsCount * 9);
    return {
      facilityId: fac.id,
      name: fac.name,
      bookingsCount: count,
      occupancyPercent,
    };
  });

  const avgOccupancyPercent = Math.round(
    utilizationByFacility.reduce((sum, u) => sum + u.occupancyPercent, 0) /
      Math.max(1, utilizationByFacility.length)
  );

  const topSports = INITIAL_SPORTS.map((sp) => {
    const sess = INITIAL_TRAINING_SESSIONS.filter((t) => t.sportSlug === sp.slug);
    const enrolled = sess.reduce((a, t) => a + t.enrolledCount, 0);
    return {
      slug: sp.slug,
      name: sp.name,
      sessions: sess.length,
      enrolled: enrolled + (sp.slug === 'football' ? 18 : sp.slug === 'boxing' ? 14 : 8),
    };
  }).sort((a, b) => b.enrolled - a.enrolled);

  return {
    totalClients: clients,
    activeMemberships,
    totalBookings: activeBookings.length,
    demoRevenueKgs,
    avgOccupancyPercent,
    utilizationByFacility,
    topSports,
    peakHours: '18:00–21:00',
    quietHours: '07:00–12:00',
    topFacility: utilizationByFacility[0]?.name || 'Главная Арена',
  };
}

// ---------- HEALTH & STRIPE PAYMENT ROUTES ----------

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    database: 'firebase-firestore',
    auth: 'firebase-auth',
    aiMode: process.env.GEMINI_API_KEY?.trim() ? 'gemini' : 'demo',
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
  });
});

app.get('/api/payments/config', (_req, res) => {
  res.json({
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    currency: 'KGS',
  });
});

app.post(
  '/api/payments/create-checkout-session',
  rateLimit(30),
  requireFirebaseAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const stripe = getStripeClient();
    if (!stripe) {
      return res.status(503).json({
        code: 'STRIPE_NOT_CONFIGURED',
        error:
          'Онлайн-оплата Stripe ещё не активирована: добавьте переменную STRIPE_SECRET_KEY в Settings → Secrets (или выберите оплату на ресепшн).',
      });
    }

    const {
      kind,
      relatedRecordId,
      paymentId,
      planCode,
      facilityId,
      durationMinutes,
      sessionId,
      promoCode,
      membershipPlanCode,
      customTitle,
      customAmountKgs,
    } = req.body ?? {};

    if (
      !['booking', 'membership', 'training'].includes(kind) ||
      typeof relatedRecordId !== 'string' ||
      !relatedRecordId.trim()
    ) {
      return res.status(400).json({ error: 'Некорректные параметры платежа.' });
    }

    let finalAmountKgs = 0;
    let itemTitle = '';

    if (kind === 'membership') {
      const plan = INITIAL_MEMBERSHIPS.find((m) => m.code === (planCode as MembershipTierCode));
      if (plan) {
        finalAmountKgs = plan.priceKgs;
        itemTitle = `Абонемент ARENA SPORT «${plan.name}» (${plan.durationDays} дн.)`;
      } else if (
        typeof customAmountKgs === 'number' &&
        customAmountKgs >= 100 &&
        typeof customTitle === 'string' &&
        customTitle.trim()
      ) {
        finalAmountKgs = Math.round(customAmountKgs);
        itemTitle = customTitle.trim().slice(0, 160);
      } else {
        return res.status(404).json({ error: 'Тариф абонемента не найден.' });
      }
    } else if (kind === 'booking') {
      const fac = INITIAL_FACILITIES.find((f) => f.id === Number(facilityId));
      const dur = Number(durationMinutes) || 60;
      if (dur < 60 || dur > 240 || dur % 30 !== 0) {
        return res.status(400).json({ error: 'Некорректная длительность бронирования.' });
      }
      if (fac) {
        const base = Math.round((fac.hourlyRateKgs * dur) / 60);
        const memPlan = membershipPlanCode
          ? INITIAL_MEMBERSHIPS.find((m) => m.code === membershipPlanCode)
          : undefined;
        let discountPct = memPlan?.bookingDiscountPercent ?? 0;
        if (typeof promoCode === 'string' && promoCode.trim()) {
          const promo = INITIAL_PROMOTIONS.find(
            (p) => p.isActive && p.code.toUpperCase() === promoCode.trim().toUpperCase()
          );
          if (promo && promo.discountPercent > discountPct) {
            discountPct = promo.discountPercent;
          }
        }
        finalAmountKgs = Math.max(100, base - Math.round((base * discountPct) / 100));
        itemTitle = `Бронирование зала: ${fac.name} (${dur} мин)`;
      } else if (typeof customAmountKgs === 'number' && customAmountKgs >= 100 && typeof customTitle === 'string') {
        finalAmountKgs = Math.round(customAmountKgs);
        itemTitle = customTitle.slice(0, 160);
      } else {
        return res.status(404).json({ error: 'Спортивный объект не найден.' });
      }
    } else if (kind === 'training') {
      const sess = INITIAL_TRAINING_SESSIONS.find((s) => s.id === Number(sessionId));
      if (sess) {
        finalAmountKgs = Math.max(100, sess.priceKgs);
        itemTitle = `Тренировка: ${sess.title}`;
      } else if (typeof customAmountKgs === 'number' && customAmountKgs >= 100 && typeof customTitle === 'string') {
        finalAmountKgs = Math.round(customAmountKgs);
        itemTitle = customTitle.slice(0, 160);
      } else {
        return res.status(404).json({ error: 'Тренировка не найдена.' });
      }
    }

    const baseUrl = getSafeBaseUrl(req);
    const successUrl = `${baseUrl}/payment-result?status=success&kind=${encodeURIComponent(kind)}&recordId=${encodeURIComponent(relatedRecordId)}&paymentId=${encodeURIComponent(String(paymentId || ''))}&session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = `${baseUrl}/payment-result?status=cancel&kind=${encodeURIComponent(kind)}&recordId=${encodeURIComponent(relatedRecordId)}`;

    try {
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: req.fbUser!.email || undefined,
        line_items: [
          {
            price_data: {
              currency: 'kgs',
              product_data: {
                name: itemTitle,
                description: 'ARENA SPORT · Многофункциональный спортивный комплекс, Бишкек',
              },
              unit_amount: Math.round(finalAmountKgs * 100),
            },
            quantity: 1,
          },
        ],
        metadata: {
          uid: req.fbUser!.uid,
          kind,
          relatedRecordId,
          paymentId: String(paymentId || ''),
        },
        success_url: successUrl,
        cancel_url: cancelUrl,
      });

      if (!session.url) {
        return res.status(502).json({ error: 'Stripe не вернул ссылку на страницу оплаты.' });
      }

      return res.json({
        sessionId: session.id,
        checkoutUrl: session.url,
        amountKgs: finalAmountKgs,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка создания платёжной сессии Stripe';
      return res.status(502).json({ error: `Stripe: ${msg}` });
    }
  }
);

app.get(
  '/api/payments/verify-session',
  rateLimit(40),
  requireFirebaseAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const stripe = getStripeClient();
    if (!stripe) {
      return res.status(503).json({
        code: 'STRIPE_NOT_CONFIGURED',
        error: 'Онлайн-оплата Stripe не настроена на сервере.',
      });
    }
    const sessionId = String(req.query.sessionId || '').trim();
    if (!sessionId || sessionId.length < 10) {
      return res.status(400).json({ error: 'Укажите корректный ID сессии Stripe.' });
    }

    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.metadata?.uid && session.metadata.uid !== req.fbUser!.uid) {
        return res.status(403).json({ error: 'Платёжная сессия принадлежит другому пользователю.' });
      }
      return res.json({
        paid: session.payment_status === 'paid',
        paymentStatus: session.payment_status,
        sessionId: session.id,
        kind: session.metadata?.kind || '',
        relatedRecordId: session.metadata?.relatedRecordId || '',
        paymentId: session.metadata?.paymentId || '',
        amountKgs: Math.round((session.amount_total || 0) / 100),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось проверить статус платежа Stripe';
      return res.status(502).json({ error: `Stripe: ${msg}` });
    }
  }
);

// ---------- AI ENDPOINTS ----------

app.post('/api/ai/chat', rateLimit(30), async (req, res) => {
  const { message, history } = req.body ?? {};
  if (typeof message !== 'string' || message.trim().length < 2) {
    return res.status(400).json({ error: 'Введите вопрос для AI-ассистента.' });
  }
  try {
    const safeHistory = Array.isArray(history)
      ? history
          .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.text === 'string')
          .slice(-6)
      : [];
    const result = await runComplexAssistantChat(message, safeHistory, getComplexContext());
    return res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка обращения к Gemini API';
    return res.status(502).json({ error: `Ошибка AI-сервиса: ${msg}` });
  }
});

app.post('/api/ai/recommend', rateLimit(20), async (req, res) => {
  const { goal, experience, preferredTime, format, frequencyPerWeek } = req.body ?? {};
  if (typeof goal !== 'string' || !goal.trim()) {
    return res.status(400).json({ error: 'Укажите спортивную цель.' });
  }
  try {
    const result = await runProgramRecommendation(
      {
        goal: goal.trim(),
        experience: typeof experience === 'string' ? experience : 'Средний',
        preferredTime: typeof preferredTime === 'string' ? preferredTime : 'evening',
        format: typeof format === 'string' ? format : 'Групповые и индивидуальные',
        frequencyPerWeek: Math.min(7, Math.max(1, Number(frequencyPerWeek) || 3)),
      },
      getComplexContext()
    );
    return res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка подбора программы';
    return res.status(502).json({ error: `Ошибка AI-сервиса: ${msg}` });
  }
});

app.get('/api/ai/occupancy-insights', rateLimit(20), async (_req, res) => {
  try {
    const analytics = getBaselineAnalytics();
    const result = await runOccupancyInsights({
      peakHours: analytics.peakHours,
      quietHours: analytics.quietHours,
      topFacility: analytics.topFacility,
      utilizationByFacility: analytics.utilizationByFacility,
    });
    return res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка анализа загруженности';
    return res.status(502).json({ error: `Ошибка AI-сервиса: ${msg}` });
  }
});

app.post('/api/ai/admin-insights', rateLimit(20), requireFirebaseAuth, async (req, res) => {
  try {
    const body = req.body ?? {};
    const analytics = getBaselineAnalytics();
    const result = await runAdminAnalyticsInsights({
      totalClients: Number(body.totalClients ?? analytics.totalClients),
      activeMemberships: Number(body.activeMemberships ?? analytics.activeMemberships),
      totalBookings: Number(body.totalBookings ?? analytics.totalBookings),
      demoRevenueKgs: Number(body.revenueKgs ?? analytics.demoRevenueKgs),
      avgOccupancyPercent: Number(body.avgOccupancyPercent ?? analytics.avgOccupancyPercent),
      topSports: Array.isArray(body.topSports) ? body.topSports.slice(0, 5) : analytics.topSports.slice(0, 5),
    });
    return res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Ошибка AI-аналитика';
    return res.status(502).json({ error: `Ошибка AI-сервиса: ${msg}` });
  }
});

// ---------- VITE / STATIC SERVING ----------

async function startServer() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndexHtml = path.join(distDir, 'index.html');
  const hasProdBuild = fs.existsSync(distIndexHtml);
  const isProd =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.K_SERVICE || process.env.K_REVISION) ||
    (process.env.npm_lifecycle_event === 'start' && hasProdBuild);

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndexHtml)) {
        res.sendFile(distIndexHtml);
      } else {
        res.status(404).send('Production build not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ARENA SPORT server running at http://0.0.0.0:${PORT} (prod=${isProd})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ARENA SPORT server:', err);
  process.exit(1);
});
