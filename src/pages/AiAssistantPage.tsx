import React, { useEffect, useState } from 'react';
import { BarChart2, MessageSquare, Send, Sparkles } from 'lucide-react';
import { useArena } from '../context/ArenaContext';
import { api } from '../services/api';
import type { AiRecommendationResult } from '../types/domain';

export function AiAssistantPage() {
  const { catalog, navigate, pushToast } = useArena();
  const [activeTab, setActiveTab] = useState<'chat' | 'recommend' | 'occupancy'>('chat');

  // Chat state
  const [messages, setMessages] = useState<
    { role: 'user' | 'assistant'; text: string; mode?: 'gemini' | 'demo'; actions?: { label: string; route: string }[] }[]
  >([
    {
      role: 'assistant',
      text: 'Здравствуйте! Я AI-консультант ARENA SPORT. Расскажу о наших 9 видах спорта, стоимости аренды залов в сомах, абонементах и расписании тренеров. Чем помочь?',
      mode: catalog?.aiMode || 'demo',
      actions: [
        { label: 'Забронировать зал', route: '/booking' },
        { label: 'Абонементы', route: '/memberships' },
      ],
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  // Recommender state
  const [goal, setGoal] = useState('Выносливость и снижение веса');
  const [experience, setExperience] = useState('Начинающий');
  const [preferredTime, setPreferredTime] = useState('evening');
  const [format, setFormat] = useState('Групповые и индивидуальные');
  const [frequencyPerWeek, setFrequencyPerWeek] = useState(3);
  const [recResult, setRecResult] = useState<AiRecommendationResult | null>(null);
  const [loadingRec, setLoadingRec] = useState(false);

  // Occupancy state
  const [occupancy, setOccupancy] = useState<{
    mode: 'gemini' | 'demo';
    insights: string[];
    recommendation: string;
  } | null>(null);
  const [loadingOcc, setLoadingOcc] = useState(false);
  const [occupancyError, setOccupancyError] = useState<string | null>(null);
  const [occupancyAttempted, setOccupancyAttempted] = useState(false);

  const loadOccupancy = async () => {
    setLoadingOcc(true);
    setOccupancyError(null);
    setOccupancyAttempted(true);
    try {
      const res = await api.aiOccupancyInsights();
      setOccupancy({
        mode: res.mode,
        insights: Array.isArray(res.insights) ? res.insights : [],
        recommendation: res.recommendation || '',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка анализа загруженности';
      setOccupancyError(msg);
      pushToast('error', msg);
    } finally {
      setLoadingOcc(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'occupancy' && !occupancy && !occupancyAttempted) {
      loadOccupancy();
    }
  }, [activeTab, occupancy, occupancyAttempted]);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q) return;
    setInput('');
    const nextHistory = [...messages, { role: 'user' as const, text: q }];
    setMessages(nextHistory);
    setSending(true);
    try {
      const res = await api.aiChat(
        q,
        nextHistory.map((m) => ({ role: m.role, text: m.text }))
      );
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          mode: res.mode,
          actions: res.suggestedActions,
        },
      ]);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка AI-сервиса');
    } finally {
      setSending(false);
    }
  };

  const handleRecommend = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoadingRec(true);
    try {
      const res = await api.aiRecommend({
        goal,
        experience,
        preferredTime,
        format,
        frequencyPerWeek,
      });
      setRecResult(res);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Ошибка подбора программы');
    } finally {
      setLoadingRec(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="text-xs text-[#B7F34A] font-medium">
            Серверный AI-модуль ({catalog?.aiMode === 'gemini' ? 'Gemini API' : 'Демо-режим AI'})
          </div>
          <h1 className="font-display text-4xl font-bold text-white mt-1">
            Интеллектуальный помощник ARENA SPORT
          </h1>
          <p className="text-sm text-zinc-400 mt-2 max-w-2xl">
            Консультация по комплексу, персональный подбор спорта и анализ загруженности площадок.
            AI не оформляет оплаты и не ставит медицинских диагнозов.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-[#13151A] p-1.5 rounded-xl border border-white/10">
          {[
            { id: 'chat', label: 'Чат-консультант' },
            { id: 'recommend', label: 'Подбор программы' },
            { id: 'occupancy', label: 'Загрузка объектов' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as 'chat' | 'recommend' | 'occupancy')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                activeTab === t.id ? 'bg-[#B7F34A] text-[#0A0B0D]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'chat' && (
        <div className="bg-[#13151A] border border-white/10 rounded-2xl overflow-hidden flex flex-col h-[560px]">
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                    m.role === 'user'
                      ? 'bg-[#B7F34A] text-[#0A0B0D] font-medium'
                      : 'bg-[#0A0B0D] border border-white/10 text-zinc-200'
                  }`}
                >
                  {m.role === 'assistant' && (
                    <div className="text-[11px] text-[#B7F34A] mb-1">
                      {m.mode === 'gemini' ? 'Gemini AI' : 'Демо-консультант ARENA SPORT'}
                    </div>
                  )}
                  {m.text}
                </div>
                {m.actions && m.actions.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {m.actions.map((act) => (
                      <button
                        key={act.route}
                        type="button"
                        onClick={() => navigate(act.route)}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-zinc-300 hover:border-[#B7F34A] hover:text-white cursor-pointer"
                      >
                        {act.label} →
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <div className="text-xs text-zinc-400">Ассистент формирует ответ...</div>
            )}
          </div>

          <div className="border-t border-white/10 p-4 bg-[#0A0B0D] space-y-3">
            <div className="flex flex-wrap gap-2">
              {[
                'Какой абонемент включает бассейн 50 м?',
                'Сколько стоит час футбольного манежа?',
                'Какие секции по единоборствам у вас есть?',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setInput(sample)}
                  className="text-xs px-3 py-1 rounded-lg border border-white/10 text-zinc-400 hover:text-white cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>

            <form onSubmit={handleSendChat} className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Задайте вопрос по объектам, ценам, тренерам..."
                className="flex-1 bg-[#13151A] border border-white/15 rounded-xl px-4 py-3 text-sm text-white"
              />
              <button
                type="submit"
                disabled={sending}
                className="px-5 py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Отправить</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'recommend' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={handleRecommend}
            className="lg:col-span-5 bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-xs text-[#B7F34A] font-semibold">
              <Sparkles className="w-4 h-4" />
              <span>Параметры подбора</span>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Основная цель</label>
              <select
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white"
              >
                <option>Выносливость и снижение веса</option>
                <option>Сила и единоборства (бокс / борьба)</option>
                <option>Командный спорт (футбол / баскетбол / волейбол)</option>
                <option>Восстановление спины, плавание и гибкость</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Уровень подготовки</label>
              <select
                value={experience}
                onChange={(e) => setExperience(e.target.value)}
                className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white"
              >
                <option>Начинающий</option>
                <option>Средний</option>
                <option>Продвинутый</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Удобное время</label>
                <select
                  value={preferredTime}
                  onChange={(e) => setPreferredTime(e.target.value)}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white"
                >
                  <option value="morning">Утро (06:00–11:00)</option>
                  <option value="day">День (12:00–17:00)</option>
                  <option value="evening">Вечер (18:00–23:00)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Раз в неделю</label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={frequencyPerWeek}
                  onChange={(e) => setFrequencyPerWeek(Number(e.target.value))}
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Формат занятий</label>
              <input
                type="text"
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              disabled={loadingRec}
              className="w-full py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold cursor-pointer"
            >
              {loadingRec ? 'Подбор программы...' : 'Подобрать программу'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#13151A] border border-white/10 rounded-2xl p-6 space-y-5">
            {!recResult ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
                <MessageSquare className="w-8 h-8 text-[#B7F34A]" />
                <div className="font-semibold text-white">Персональная программа ARENA SPORT</div>
                <p className="text-xs text-zinc-400 max-w-sm">
                  Укажите цель, опыт и график слева — система подберёт подходящие виды спорта,
                  объекты, тренеров и оптимальный абонемент.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="text-xs text-[#B7F34A]">
                  Источник: {recResult.mode === 'gemini' ? 'Gemini AI' : 'Демо-алгоритм подбора'}
                </div>
                <p className="text-sm text-zinc-200 leading-relaxed">{recResult.summary}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-[#0A0B0D] border border-white/10 space-y-2">
                    <div className="text-xs font-semibold text-zinc-400">Рекомендуемый спорт</div>
                    {(recResult.recommendedSports ?? []).map((s) => (
                      <div key={s.slug} className="text-xs">
                        <span className="font-semibold text-white">{s.name}: </span>
                        <span className="text-zinc-400">{s.reason}</span>
                      </div>
                    ))}
                  </div>
                  <div className="p-4 rounded-xl bg-[#0A0B0D] border border-white/10 space-y-2">
                    <div className="text-xs font-semibold text-zinc-400">Оптимальный тариф</div>
                    <div className="font-display text-xl font-bold text-[#B7F34A]">
                      {recResult.recommendedPlan?.name || 'Standard'}
                    </div>
                    <div className="text-xs text-zinc-300">{recResult.recommendedPlan?.reason}</div>
                  </div>
                </div>

                {(recResult.recommendedFacilities?.length > 0 ||
                  recResult.recommendedTrainers?.length > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-[#0A0B0D] border border-white/10 space-y-1.5">
                      <div className="text-xs font-semibold text-zinc-400">Подходящие объекты</div>
                      {(recResult.recommendedFacilities ?? []).map((f) => (
                        <div key={f.slug} className="text-xs text-zinc-200">
                          <span className="font-medium text-white">{f.name}</span> · {f.bestTime}
                        </div>
                      ))}
                    </div>
                    <div className="p-4 rounded-xl bg-[#0A0B0D] border border-white/10 space-y-1.5">
                      <div className="text-xs font-semibold text-zinc-400">Тренеры</div>
                      {(recResult.recommendedTrainers ?? []).map((t) => (
                        <div key={t.id} className="text-xs text-zinc-200">
                          <span className="font-medium text-white">{t.fullName}</span> — {t.focus}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-zinc-400">План на неделю</div>
                  <ul className="space-y-1.5 text-xs text-zinc-200">
                    {(recResult.weeklyPlan ?? []).map((step) => (
                      <li key={step}>• {step}</li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[11px] text-zinc-500">{recResult.disclaimer}</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('/schedule')}
                      className="px-4 py-2 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer"
                    >
                      К расписанию
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/memberships')}
                      className="px-4 py-2 rounded-xl border border-white/15 text-xs text-white cursor-pointer"
                    >
                      Тарифы
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'occupancy' && (
        <div className="bg-[#13151A] border border-white/10 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#B7F34A]">
              <BarChart2 className="w-4 h-4" />
              <span>Анализ загруженности объектов</span>
            </div>
            {occupancy && (
              <span className="text-xs text-zinc-400">
                {occupancy.mode === 'gemini' ? 'Gemini AI' : 'Демо-аналитика'}
              </span>
            )}
          </div>

          {loadingOcc ? (
            <div className="h-32 rounded-xl bg-white/5 animate-pulse" />
          ) : occupancyError ? (
            <div className="p-5 rounded-xl bg-rose-500/10 border border-rose-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-sm text-rose-200">{occupancyError}</div>
              <button
                type="button"
                onClick={loadOccupancy}
                className="px-4 py-2 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Повторить анализ
              </button>
            </div>
          ) : occupancy ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(occupancy.insights ?? []).map((ins, i) => (
                  <div key={i} className="p-4 rounded-xl bg-[#0A0B0D] border border-white/10 text-sm text-zinc-200 leading-relaxed">
                    <div className="text-xs font-mono-num text-[#B7F34A] mb-1.5">0{i + 1}.</div>
                    {ins}
                  </div>
                ))}
              </div>
              {occupancy.recommendation && (
                <div className="p-4 rounded-xl bg-[#171B15] border border-[#B7F34A]/40 text-sm text-zinc-200">
                  <strong className="text-[#B7F34A]">Совет: </strong>
                  {occupancy.recommendation}
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
