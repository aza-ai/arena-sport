import React, { useState } from 'react';
import {
  ChevronRight,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { ROLE_LABELS_RU, useArena } from '../context/ArenaContext';

const PRIMARY_NAV = [
  { label: 'Виды спорта', path: '/sports' },
  { label: 'Объекты', path: '/facilities' },
  { label: 'Тренеры', path: '/trainers' },
  { label: 'Расписание', path: '/schedule' },
  { label: 'Абонементы', path: '/memberships' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { route, navigate, user, logout, toasts, dismissToast } = useArena();
  const [mobileOpen, setMobileOpen] = useState(false);

  const dashboardPath =
    user?.role === 'trainer'
      ? '/trainer'
      : user?.role === 'reception'
        ? '/reception'
        : user?.role === 'manager' || user?.role === 'admin' || user?.role === 'super_admin'
          ? '/admin'
          : '/account';

  const handleNav = (path: string) => {
    setMobileOpen(false);
    navigate(path);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0A0B0D] text-[#F7F8FA]">
      {/* Top Bar Contract: 3 zones, single row, clean typography */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0A0B0D]/90 backdrop-blur-md">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => handleNav('/')}
            className="font-display text-xl font-bold tracking-tight text-white hover:text-[#B7F34A] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#B7F34A]"
          >
            ARENA SPORT
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Основная навигация"
            className="hidden lg:flex items-center gap-6 text-sm font-medium text-zinc-300"
          >
            {PRIMARY_NAV.map((item) => {
              const active = route === item.path || route.startsWith(`${item.path}/`);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => handleNav(item.path)}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'text-white border-[#B7F34A]'
                      : 'border-transparent hover:text-white hover:border-white/30'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary action + mobile trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNav(user ? dashboardPath : '/auth')}
              className="hidden sm:inline-flex items-center gap-2 text-sm font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0 px-3 py-2 cursor-pointer"
            >
              <UserIcon className="w-4 h-4 text-[#B7F34A]" aria-hidden="true" />
              <span>{user ? ROLE_LABELS_RU[user.role] : 'Войти'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleNav('/booking')}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Забронировать
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? 'Закрыть меню' : 'Открыть меню'}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-white/15 text-zinc-200 hover:text-white cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-white/10 bg-[#13151A] px-4 py-5 space-y-4">
            <div className="grid grid-cols-1 gap-1">
              {PRIMARY_NAV.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => handleNav(item.path)}
                  className="flex items-center justify-between py-2.5 px-3 rounded-lg text-left text-sm font-medium text-zinc-200 hover:bg-white/5"
                >
                  <span>{item.label}</span>
                  <ChevronRight className="w-4 h-4 text-zinc-500" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleNav('/ai')}
                className="flex items-center justify-between py-2.5 px-3 rounded-lg text-left text-sm font-medium text-zinc-200 hover:bg-white/5"
              >
                <span>AI-консультант</span>
                <ChevronRight className="w-4 h-4 text-zinc-500" />
              </button>
              <button
                type="button"
                onClick={() => handleNav('/about')}
                className="flex items-center justify-between py-2.5 px-3 rounded-lg text-left text-sm font-medium text-zinc-200 hover:bg-white/5"
              >
                <span>О комплексе</span>
                <ChevronRight className="w-4 h-4 text-zinc-500" />
              </button>
              <button
                type="button"
                onClick={() => handleNav('/contacts')}
                className="flex items-center justify-between py-2.5 px-3 rounded-lg text-left text-sm font-medium text-zinc-200 hover:bg-white/5"
              >
                <span>Контакты и FAQ</span>
                <ChevronRight className="w-4 h-4 text-zinc-500" />
              </button>
            </div>
            <div className="pt-3 border-t border-white/10 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => handleNav('/booking')}
                className="w-full py-3 rounded-lg bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold"
              >
                Забронировать зал
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleNav(user ? dashboardPath : '/auth')}
                  className="flex-1 py-2.5 rounded-lg border border-white/15 text-sm font-medium text-white"
                >
                  {user ? `Кабинет (${ROLE_LABELS_RU[user.role]})` : 'Войти / Регистрация'}
                </button>
                {user && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      logout();
                    }}
                    className="px-3 py-2.5 rounded-lg border border-white/15 text-zinc-300"
                    aria-label="Выйти"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-white/10 bg-[#0A0B0D] mt-20">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          <div className="space-y-3">
            <div className="font-display text-xl font-bold text-white">ARENA SPORT</div>
            <p className="text-sm text-zinc-400 leading-relaxed max-w-xs">
              Твоя сила. Твоя арена. Многофункциональный спортивный комплекс в Бишкеке с онлайн-бронированием и умным сервисом.
            </p>
            <p className="text-xs text-zinc-500">
              г. Бишкек, пр. Чынгыза Айтматова, 98 · Ежедневно 06:00–23:30
            </p>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-white mb-3">Комплекс</div>
            {[
              { label: 'О комплексе', path: '/about' },
              { label: 'Виды спорта', path: '/sports' },
              { label: 'Спортивные объекты', path: '/facilities' },
              { label: 'Тренерский штаб', path: '/trainers' },
              { label: 'Новости и турниры', path: '/news' },
            ].map((l) => (
              <button
                key={l.path}
                type="button"
                onClick={() => navigate(l.path)}
                className="block text-zinc-400 hover:text-[#B7F34A] transition-colors cursor-pointer"
              >
                {l.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-white mb-3">Сервисы</div>
            {[
              { label: 'Онлайн-бронирование', path: '/booking' },
              { label: 'Расписание тренировок', path: '/schedule' },
              { label: 'Абонементы и тарифы', path: '/memberships' },
              { label: 'Галерея, отзывы и FAQ', path: '/community' },
              { label: 'AI-помощник и подбор', path: '/ai' },
            ].map((l) => (
              <button
                key={l.path}
                type="button"
                onClick={() => navigate(l.path)}
                className="block text-zinc-400 hover:text-[#B7F34A] transition-colors cursor-pointer"
              >
                {l.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-white mb-3">Аккаунт и система</div>
            {[
              { label: user ? 'Перейти в кабинет' : 'Вход и регистрация', path: user ? dashboardPath : '/auth' },
              { label: 'Контакты и обратная связь', path: '/contacts' },
              { label: 'Архитектура Laravel 12 и API', path: '/architecture' },
            ].map((l) => (
              <button
                key={l.path}
                type="button"
                onClick={() => navigate(l.path)}
                className="block text-zinc-400 hover:text-[#B7F34A] transition-colors cursor-pointer"
              >
                {l.label}
              </button>
            ))}
            <div className="pt-3 flex items-center gap-2 text-xs text-zinc-500">
              <ShieldCheck className="w-4 h-4 text-[#B7F34A] shrink-0" />
              <span>Оплата через QR-код (ELQR / MBank) и учёт в Firebase Firestore</span>
            </div>
          </div>
        </div>

        <div className="border-t border-white/8">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
            <span>© 2026 ARENA SPORT. Цифровая платформа спортивного комплекса.</span>
            <span>Валюта: кыргызский сом (KGS)</span>
          </div>
        </div>
      </footer>

      {/* Quick AI Assistant Action Button (non-intrusive, bottom right) */}
      {route !== '/ai' && (
        <button
          type="button"
          onClick={() => navigate('/ai')}
          aria-label="Открыть AI-ассистента ARENA SPORT"
          className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#13151A] border border-white/15 text-sm font-medium text-white shadow-xl hover:border-[#B7F34A] transition-colors cursor-pointer"
        >
          <MessageSquare className="w-4 h-4 text-[#B7F34A]" aria-hidden="true" />
          <span className="hidden sm:inline">AI-помощник</span>
        </button>
      )}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-20 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start justify-between gap-3 p-4 rounded-xl border bg-[#13151A] shadow-2xl text-sm ${
                t.type === 'success'
                  ? 'border-[#B7F34A]/50 text-white'
                  : t.type === 'error'
                    ? 'border-rose-500/50 text-rose-200'
                    : 'border-white/15 text-zinc-200'
              }`}
            >
              <span>{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Закрыть уведомление"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
