import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, QrCode, RefreshCw, X } from 'lucide-react';
import { formatKgs } from './VisualMedia';
import { submitQrPaymentConfirmationInFirestore } from '../services/firestoreService';

export interface ActiveQrPayment {
  amountKgs: number;
  title: string;
  kind: 'booking' | 'membership' | 'training';
  relatedRecordId: string;
  paymentId?: string;
}

const QR_RECIPIENT_PHONE = '+996 (708) 171 960';
const QR_IMAGE_PATH = '/assets/aistudio/image_d9bab543.png';

export function QrPaymentModal({
  payment,
  userUid,
  onClose,
  onConfirmed,
  onError,
}: {
  payment: ActiveQrPayment;
  userUid: string;
  onClose: () => void;
  onConfirmed: () => Promise<void> | void;
  onError: (msg: string) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [transferNote, setTransferNote] = useState('');

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText('+996708171960');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleConfirmQrPaid = async () => {
    setSubmitting(true);
    try {
      await submitQrPaymentConfirmationInFirestore({
        uid: userUid,
        kind: payment.kind,
        title: payment.title,
        amountKgs: payment.amountKgs,
        note: transferNote.trim() || undefined,
      });
      await onConfirmed();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Не удалось зафиксировать оплату по QR-коду.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#13151A] border border-white/15 rounded-2xl max-w-md w-full p-6 space-y-5 relative my-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть окно оплаты"
          className="absolute top-4 right-4 text-zinc-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="pr-6">
          <div className="inline-flex items-center gap-1.5 text-xs text-[#B7F34A] font-medium">
            <QrCode className="w-3.5 h-3.5" />
            <span>Оплата по QR-коду · ELQR / MBank</span>
          </div>
          <h3 className="font-display text-xl sm:text-2xl font-bold text-white mt-1 leading-snug">
            {payment.title || 'Оплата услуги ARENA SPORT'}
          </h3>
          <div className="font-mono-num text-2xl font-bold text-[#B7F34A] mt-2">
            {formatKgs(payment.amountKgs)}
          </div>
        </div>

        {/* QR Code Card */}
        <div className="bg-white rounded-2xl p-3 flex flex-col items-center justify-center shadow-lg">
          <img
            src={QR_IMAGE_PATH}
            alt="QR-код ELQR MBank для оплаты в ARENA SPORT (+996 708 171 960)"
            className="w-full max-w-[260px] h-auto rounded-xl object-contain"
          />
        </div>

        {/* Recipient Phone + Copy */}
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#0A0B0D] border border-white/10 text-xs">
          <div>
            <div className="text-zinc-400">Получатель ELQR (MBank)</div>
            <div className="font-mono-num text-sm font-semibold text-white mt-0.5">
              {QR_RECIPIENT_PHONE}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyPhone}
            className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-zinc-200 hover:border-[#B7F34A] hover:text-[#B7F34A] inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#B7F34A]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Скопировано' : 'Копировать'}</span>
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-[#0A0B0D] border border-white/10 text-xs text-zinc-300 leading-relaxed space-y-1.5">
          <div>1. Откройте MBank или любое банковское приложение с поддержкой ELQR.</div>
          <div>
            2. Отсканируйте QR-код выше и переведите{' '}
            <strong className="text-white">{formatKgs(payment.amountKgs)}</strong>.
          </div>
          <div>3. Нажмите кнопку ниже, чтобы отправить подтверждение на проверку.</div>
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">
            Комментарий или имя отправителя (необязательно)
          </label>
          <input
            type="text"
            value={transferNote}
            onChange={(e) => setTransferNote(e.target.value)}
            maxLength={120}
            placeholder="Например: Оплачено с MBank, Азим"
            className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white"
          />
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={handleConfirmQrPaid}
            className="w-full py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span>{submitting ? 'Отправка подтверждения...' : 'Я оплатил(а) по QR-коду'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl border border-white/10 text-xs text-zinc-400 hover:text-white cursor-pointer"
          >
            Оплатить позже в личном кабинете
          </button>
        </div>
      </div>
    </div>
  );
}
