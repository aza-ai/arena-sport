import React, { useEffect, useState } from 'react';
import type { BookingStatus, Facility, PaymentStatus } from '../types/domain';

export function formatKgs(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '0 сом';
  const numeric = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(numeric)) return '0 сом';
  return `${numeric.toLocaleString('ru-RU')} сом`;
}

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; colorClass: string }
> = {
  pending: { label: 'Ожидает оплаты', colorClass: 'text-amber-400' },
  confirmed: { label: 'Подтверждено', colorClass: 'text-[#B7F34A]' },
  cancelled: { label: 'Отменено', colorClass: 'text-rose-400' },
  completed: { label: 'Завершено', colorClass: 'text-zinc-300' },
  expired: { label: 'Истекло', colorClass: 'text-zinc-500' },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; colorClass: string }
> = {
  pending: { label: 'Ожидает оплаты', colorClass: 'text-amber-400' },
  paid: { label: 'Оплачено (QR-код)', colorClass: 'text-[#B7F34A]' },
  refunded: { label: 'Возврат', colorClass: 'text-zinc-300' },
  paid_demo: { label: 'Оплачено', colorClass: 'text-[#B7F34A]' },
  refunded_demo: { label: 'Возврат', colorClass: 'text-zinc-300' },
  failed: { label: 'Ошибка', colorClass: 'text-rose-400' },
};

export function ArchitecturalFallback({
  theme,
  title,
  subtitle,
  className = '',
}: {
  theme: Facility['visualTheme'];
  title: string;
  subtitle?: string;
  className?: string;
}) {
  return (
    <div
      className={`relative overflow-hidden bg-[#13151A] flex flex-col justify-between p-6 select-none ${className}`}
    >
      <svg
        className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
        viewBox="0 0 400 300"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <pattern id={`grid-${theme}`} width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="400" height="300" fill={`url(#grid-${theme})`} />
        {theme === 'football' || theme === 'court' ? (
          <g stroke="#B7F34A" strokeOpacity="0.45" fill="none" strokeWidth="1.5">
            <rect x="30" y="30" width="340" height="240" rx="4" />
            <line x1="200" y1="30" x2="200" y2="270" />
            <circle cx="200" cy="150" r="46" />
          </g>
        ) : theme === 'pool' ? (
          <g stroke="#B7F34A" strokeOpacity="0.4" fill="none" strokeWidth="1.5">
            {[60, 100, 140, 180, 220].map((y) => (
              <line key={y} x1="20" y1={y} x2="380" y2={y} strokeDasharray="8 6" />
            ))}
          </g>
        ) : (
          <g stroke="#B7F34A" strokeOpacity="0.4" fill="none" strokeWidth="1.5">
            <circle cx="200" cy="150" r="85" />
            <circle cx="200" cy="150" r="42" />
            <line x1="60" y1="150" x2="340" y2="150" />
          </g>
        )}
      </svg>

      <div className="relative z-10 flex items-center justify-between text-xs text-zinc-400">
        <span>ARENA SPORT</span>
        <span className="font-mono-num text-[#B7F34A]">{subtitle || 'Сектор комплекса'}</span>
      </div>
      <div className="relative z-10 mt-auto pt-12">
        <p className="font-display text-xl font-semibold text-white leading-tight">{title}</p>
      </div>
    </div>
  );
}

export function FacilityImage({
  imageUrl,
  alt,
  theme,
  title,
  subtitle,
  className = 'w-full h-full object-cover',
}: {
  imageUrl: string | null;
  alt: string;
  theme: Facility['visualTheme'];
  title: string;
  subtitle?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [imageUrl]);

  if (!imageUrl || failed) {
    return (
      <ArchitecturalFallback
        theme={theme}
        title={title}
        subtitle={subtitle}
        className="w-full h-full"
      />
    );
  }

  return (
    <img
      src={imageUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function TrainerPortrait({
  photoUrl,
  fullName,
  initials,
  specialization,
}: {
  photoUrl: string | null;
  fullName: string;
  initials: string;
  specialization: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);

  if (!photoUrl || failed) {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#191C24] via-[#13151A] to-[#0D0F13] flex flex-col justify-between p-5 overflow-hidden">
        <svg
          className="absolute -right-8 -top-8 w-44 h-44 text-[#B7F34A]/12 pointer-events-none"
          viewBox="0 0 100 100"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="50" cy="50" r="46" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="50" cy="50" r="28" stroke="currentColor" strokeWidth="1" />
          <path d="M16 50 Q50 34 84 50" stroke="currentColor" strokeWidth="1" />
        </svg>
        <div className="text-[11px] font-medium text-zinc-400">Тренерский штаб</div>
        <div className="my-auto flex items-center justify-center">
          <div className="w-20 h-20 rounded-full border border-[#B7F34A]/30 bg-[#0A0B0D]/90 flex items-center justify-center font-display text-2xl font-semibold text-[#B7F34A]">
            {initials}
          </div>
        </div>
        <div className="text-xs text-zinc-300 truncate">{specialization}</div>
      </div>
    );
  }

  return (
    <img
      src={photoUrl}
      alt={`${fullName} — ${specialization}`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover object-top"
    />
  );
}
