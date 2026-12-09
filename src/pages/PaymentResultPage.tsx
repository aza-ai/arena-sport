import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { formatKgs } from '../components/VisualMedia';
import { useArena } from '../context/ArenaContext';
import { api } from '../services/api';
import { markStripePaymentVerifiedInFirestore } from '../services/firestoreService';

export function PaymentResultPage() {
  const { authReady, user, refreshAccount, navigate, pushToast } = useArena();
  const [state, setState] = useState<'verifying' | 'paid' | 'cancelled' | 'error'>('verifying');
  const [message, setMessage] = useState('Проверяем статус оплаты Stripe...');
  const [amountKgs, setAmountKgs] = useState<number | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('status');
    const sessionId = params.get('session_id');
    const kindParam = params.get('kind') as 'booking' | 'membership' | 'training' | null;
    const recordIdParam = params.get('recordId') || '';
    const paymentIdParam = params.get('paymentId') || '';

    if (status === 'cancel') {
      setState('cancelled');
      setMessage('Оплата была отменена. Вы можете завершить её позже в личном кабинете.');
      return;
    }

    if (!authReady) return;
    if (!user) {
      setState('error');
      setMessage('Войдите в аккаунт, чтобы привязать подтверждение оплаты к вашему профилю.');
      return;
    }

    if (!sessionId) {
      setState('error');
      setMessage('Не передан идентификатор сессии Stripe.');
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const verified = await api.verifyStripeSession(sessionId);
        if (cancelled) return;
        if (!verified.paid) {
          setState('cancelled');
          setMessage(`Платёж ещё не оплачен (статус Stripe: ${verified.paymentStatus}).`);
          return;
        }
        const kind = (verified.kind || kindParam || 'booking') as
          | 'booking'
          | 'membership'
          | 'training';
        const relatedRecordId = verified.relatedRecordId || recordIdParam;
        const paymentId = verified.paymentId || paymentIdParam || undefined;

        if (relatedRecordId) {
          await markStripePaymentVerifiedInFirestore({
            uid: user.uid || String(user.id),
            kind,
            relatedRecordId,
            paymentId,
            stripeSessionId: verified.sessionId,
          });
        }
        await refreshAccount();
        if (!cancelled) {
          setAmountKgs(verified.amountKgs);
          setState('paid');
          setMessage('Оплата через Stripe успешно подтверждена и сохранена в базе Firestore.');
          pushToast('success', 'Оплата подтверждена!');
        }
      } catch (err) {
        if (!cancelled) {
          setState('error');
          setMessage(err instanceof Error ? err.message : 'Ошибка проверки оплаты');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user, refreshAccount, pushToast]);

  return (
    <div className="max-w-[580px] mx-auto px-4 py-16">
      <div className="bg-[#13151A] border border-white/10 rounded-2xl p-8 text-center space-y-5">
        {state === 'verifying' && (
          <RefreshCw className="w-10 h-10 text-[#B7F34A] mx-auto animate-spin" />
        )}
        {state === 'paid' && <CheckCircle2 className="w-10 h-10 text-[#B7F34A] mx-auto" />}
        {(state === 'cancelled' || state === 'error') && (
          <XCircle className="w-10 h-10 text-rose-400 mx-auto" />
        )}

        <h1 className="font-display text-3xl font-bold text-white">
          {state === 'verifying'
            ? 'Проверка платежа'
            : state === 'paid'
              ? 'Оплата подтверждена'
              : state === 'cancelled'
                ? 'Оплата не завершена'
                : 'Требуется внимание'}
        </h1>

        {amountKgs !== null && state === 'paid' && (
          <div className="font-mono-num text-2xl font-bold text-[#B7F34A]">
            {formatKgs(amountKgs)}
          </div>
        )}

        <p className="text-sm text-zinc-300 leading-relaxed">{message}</p>

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/account')}
            className="px-6 py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
          >
            В личный кабинет
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-6 py-3 rounded-xl border border-white/15 text-xs text-white cursor-pointer"
          >
            На главную
          </button>
        </div>
      </div>
    </div>
  );
}
