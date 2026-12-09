import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error);
    let friendly = 'Произошла ошибка при работе с базой данных или интерфейсом.';
    try {
      const parsed = JSON.parse(raw) as { error?: string; path?: string };
      if (parsed?.error) {
        if (parsed.error.includes('Quota exceeded')) {
          friendly =
            'Превышена дневная квота бесплатного тарифа Firestore. Лимит обновится на следующий день.';
        } else if (parsed.error.includes('Missing or insufficient permissions')) {
          friendly =
            'Недостаточно прав доступа для выполнения операции. Проверьте авторизацию и подтверждение email.';
        } else {
          friendly = parsed.error;
        }
      }
    } catch {
      if (raw) friendly = raw;
    }
    return { hasError: true, errorMessage: friendly };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0B0D] text-white flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#13151A] border border-rose-500/40 rounded-2xl p-8 space-y-5">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="font-display text-2xl font-bold text-white">
                Ошибка выполнения запроса
              </h1>
            </div>
            <p className="text-sm text-zinc-300 leading-relaxed">{this.state.errorMessage}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.href = '/';
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Вернуться на главную</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
