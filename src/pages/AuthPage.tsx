import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { CheckCircle2, KeyRound, Mail, RefreshCw, ShieldCheck, UserPlus } from 'lucide-react';
import { ROLE_LABELS_RU, useArena } from '../context/ArenaContext';
import { auth, signInWithGoogleSafe } from '../lib/firebase';

const WORKING_DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

type DesiredRegRole = 'client' | 'trainer' | 'admin';

function mapFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  if (code === 'auth/operation-not-allowed') {
    return 'Вход по Email/паролю ещё не включён в Firebase Console (Authentication → Sign-in method → Email/Password). Воспользуйтесь входом через Google или включите метод в консоли Firebase.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Пользователь с таким email уже зарегистрирован.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Неверный email или пароль.';
  }
  if (code === 'auth/weak-password') {
    return 'Пароль слишком простой. Используйте минимум 6 символов.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Окно авторизации Google было закрыто до завершения входа.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Браузер заблокировал всплывающее окно Google. Разрешите всплывающие окна или войдите по Email и паролю.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Предыдущий запрос входа Google был отменён. Повторите попытку.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Текущий домен ещё не добавлен в Authorized domains в Firebase Console (Authentication → Settings).';
  }
  if (code === 'auth/web-storage-unsupported') {
    return 'В текущем окне заблокированы сторонние cookie/хранилище для окна Google. Откройте сайт в новой вкладке или войдите по Email.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Ошибка сети при подключении к Firebase Auth. Проверьте интернет-соединение.';
  }
  if (msg.includes('Pending promise was never set') || msg.includes('INTERNAL ASSERTION FAILED')) {
    return 'Сбой всплывающего окна входа Google. Разрешите всплывающие окна и сторонние cookie, откройте страницу в отдельной вкладке или войдите по Email и паролю.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Слишком много попыток. Подождите пару минут и попробуйте снова.';
  }
  return msg || 'Ошибка авторизации';
}

export function AuthPage() {
  const {
    catalog,
    firebaseUser,
    emailVerified,
    user,
    reloadAuthUser,
    setPendingRegProfile,
    preselectedSportSlug,
    logout,
    pushToast,
    navigate,
  } = useArena();

  const [tab, setTab] = useState<'login' | 'register' | 'reset'>('login');
  const [busy, setBusy] = useState(false);
  const actionLockRef = useRef(false);

  // Login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register
  const [desiredRole, setDesiredRole] = useState<DesiredRegRole>('client');
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [phone, setPhone] = useState('+996 ');
  const [regPassword, setRegPassword] = useState('');
  const [preferredSport, setPreferredSport] = useState(preselectedSportSlug || 'boxing');
  const [inviteCode, setInviteCode] = useState('');

  // Trainer linking / profile creation
  const [trainerLinkMode, setTrainerLinkMode] = useState<'existing' | 'new'>('existing');
  const [existingTrainerId, setExistingTrainerId] = useState<number>(1);
  const [trainerSpec, setTrainerSpec] = useState('');
  const [trainerSports, setTrainerSports] = useState<string[]>(['fitness']);
  const [trainerExp, setTrainerExp] = useState(4);
  const [trainerRate, setTrainerRate] = useState(1800);
  const [trainerDays, setTrainerDays] = useState<string[]>(['Пн', 'Ср', 'Пт']);
  const [trainerBio, setTrainerBio] = useState('');

  // Track submitted role before email verification completes
  const [submittedRole, setSubmittedRole] = useState<DesiredRegRole>('client');

  // Reset
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);

  const trainersList = useMemo(() => catalog?.trainers || [], [catalog?.trainers]);

  useEffect(() => {
    if (trainersList.length > 0 && !trainersList.some((t) => t.id === existingTrainerId)) {
      setExistingTrainerId(trainersList[0].id);
    }
  }, [trainersList, existingTrainerId]);

  // Redirect once verified user profile loads
  useEffect(() => {
    if (user) {
      if (user.role === 'trainer') navigate('/trainer');
      else if (user.role === 'reception') navigate('/reception');
      else if (['manager', 'admin', 'super_admin'].includes(user.role)) navigate('/admin');
      else navigate('/account');
    }
  }, [user, navigate]);

  const toggleTrainerSport = (slug: string) => {
    setTrainerSports((prev) =>
      prev.includes(slug) ? (prev.length > 1 ? prev.filter((s) => s !== slug) : prev) : [...prev, slug]
    );
  };

  const toggleTrainerDay = (day: string) => {
    setTrainerDays((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day]
    );
  };

  const handleGoogleSignIn = async () => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setBusy(true);
    try {
      setPendingRegProfile(null);
      await signInWithGoogleSafe();
      pushToast('success', 'Вход через Google выполнен!');
    } catch (err) {
      if (auth.currentUser?.emailVerified) {
        pushToast('success', 'Вход через Google выполнен!');
      } else {
        pushToast('error', mapFirebaseAuthError(err));
      }
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, loginEmail.trim(), loginPassword);
      if (!cred.user.emailVerified) {
        pushToast('info', 'Подтвердите email по ссылке из письма, чтобы открыть доступ к базе.');
      } else {
        pushToast('success', 'Добро пожаловать в ARENA SPORT!');
      }
    } catch (err) {
      pushToast('error', mapFirebaseAuthError(err));
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      pushToast('error', 'Укажите корректное ФИО.');
      return;
    }

    if (desiredRole === 'trainer' && trainerLinkMode === 'new') {
      if (trainerSpec.trim().length < 3) {
        pushToast('error', 'Укажите специализацию нового тренера.');
        return;
      }
      if (trainerSports.length === 0) {
        pushToast('error', 'Выберите хотя бы одно спортивное направление.');
        return;
      }
      if (trainerRate < 300) {
        pushToast('error', 'Минимальная ставка персональной тренировки — 300 сом.');
        return;
      }
    }

    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setBusy(true);
    try {
      setSubmittedRole(desiredRole);
      setPendingRegProfile({
        fullName: fullName.trim(),
        phone: phone.trim() || '+996 555 000 000',
        preferredSportSlug: desiredRole === 'trainer' && trainerLinkMode === 'new'
          ? trainerSports[0] || preferredSport
          : preferredSport,
        desiredRole,
        inviteCode: desiredRole !== 'client' ? inviteCode.trim() || undefined : undefined,
        trainerLinkMode: desiredRole === 'trainer' ? trainerLinkMode : undefined,
        existingTrainerId:
          desiredRole === 'trainer' && trainerLinkMode === 'existing' ? existingTrainerId : undefined,
        newTrainerDraft:
          desiredRole === 'trainer' && trainerLinkMode === 'new'
            ? {
                specialization: trainerSpec.trim(),
                sportSlugs: trainerSports,
                experienceYears: trainerExp,
                hourlyPersonalRateKgs: trainerRate,
                workingDays: trainerDays,
                bio: trainerBio.trim(),
              }
            : undefined,
      });

      const cred = await createUserWithEmailAndPassword(auth, regEmail.trim(), regPassword);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      await sendEmailVerification(cred.user);
      pushToast('success', 'Аккаунт создан! Мы отправили письмо подтверждения на ваш email.');
    } catch (err) {
      setPendingRegProfile(null);
      pushToast('error', mapFirebaseAuthError(err));
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, resetEmail.trim());
      setResetSent(true);
      pushToast('success', 'Ссылка для смены пароля отправлена на указанный email.');
    } catch (err) {
      pushToast('error', mapFirebaseAuthError(err));
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!firebaseUser || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusy(true);
    try {
      await sendEmailVerification(firebaseUser);
      pushToast('success', 'Письмо с подтверждением отправлено повторно.');
    } catch (err) {
      pushToast('error', mapFirebaseAuthError(err));
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleCheckVerification = async () => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setBusy(true);
    try {
      const ok = await reloadAuthUser();
      if (ok) {
        pushToast('success', 'Email подтверждён! Открываем рабочий кабинет...');
      } else {
        pushToast('info', 'Email ещё не подтверждён. Перейдите по ссылке в письме.');
      }
    } catch (err) {
      pushToast('error', mapFirebaseAuthError(err));
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  // Waiting for email verification card
  if (firebaseUser && !emailVerified) {
    return (
      <div className="max-w-[580px] mx-auto px-4 py-14">
        <div className="bg-[#13151A] border border-[#B7F34A]/40 rounded-2xl p-7 sm:p-9 space-y-6">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#B7F34A]">
            <Mail className="w-4 h-4" />
            <span>Подтверждение электронной почты</span>
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-bold text-white">Проверьте ваш почтовый ящик</h1>
            <p className="text-sm text-zinc-300 leading-relaxed">
              На адрес <strong className="text-white">{firebaseUser.email}</strong> отправлена
              ссылка для активации аккаунта. Правила безопасности Firestore разрешают доступ только
              после подтверждения email.
            </p>
            {submittedRole !== 'client' && (
              <div className="p-3.5 rounded-xl bg-[#0A0B0D] border border-white/10 text-xs text-zinc-300 leading-relaxed">
                Выбрана роль:{' '}
                <strong className="text-[#B7F34A]">{ROLE_LABELS_RU[submittedRole]}</strong>. После
                подтверждения email роль активируется по коду доступа или отправится на
                одобрение администратору.
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleCheckVerification}
              className="flex-1 py-3 px-4 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-xs font-semibold hover:bg-[#C8F76E] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Я подтвердил(а) email — продолжить</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleResendVerification}
              className="py-3 px-4 rounded-xl border border-white/15 text-xs font-medium text-white hover:bg-white/5 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Отправить ещё раз</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => logout()}
            className="text-xs text-zinc-400 hover:text-white underline cursor-pointer"
          >
            Выйти и использовать другой аккаунт
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1140px] mx-auto px-4 sm:px-6 py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Real Firebase Auth Form */}
        <div className="lg:col-span-7 bg-[#13151A] border border-white/10 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex gap-1 bg-[#0A0B0D] p-1 rounded-xl border border-white/10">
            {[
              { id: 'login', label: 'Вход' },
              { id: 'register', label: 'Регистрация' },
              { id: 'reset', label: 'Сброс пароля' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id as 'login' | 'register' | 'reset');
                  setResetSent(false);
                }}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  tab === t.id ? 'bg-[#B7F34A] text-[#0A0B0D]' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Primary Google Sign-In (strictly 1-click without role selector) */}
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogleSignIn}
            className="w-full py-3 px-4 rounded-xl border border-white/15 bg-[#0A0B0D] hover:border-[#B7F34A] text-sm font-semibold text-white transition-colors flex items-center justify-center gap-3 cursor-pointer"
          >
            <span className="w-5 h-5 rounded-full bg-white text-[#0A0B0D] font-bold text-xs flex items-center justify-center">
              G
            </span>
            <span>Войти через Google (мгновенное подтверждение)</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <div className="h-px flex-1 bg-white/10" />
            <span>или через Email и пароль</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          {tab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h1 className="font-display text-3xl font-bold text-white">Вход в ARENA SPORT</h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Система автоматически откроет кабинет Клиента, Тренера или Администратора по
                  сохранённой роли.
                </p>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Email</label>
                <input
                  required
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Пароль</label>
                <input
                  required
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Вход...' : 'Войти'}
              </button>
            </form>
          )}

          {tab === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <h1 className="font-display text-3xl font-bold text-white">
                  Регистрация: {ROLE_LABELS_RU[desiredRole]}
                </h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Выберите роль для регистрации по Email. После отправки мы пришлём письмо
                  подтверждения.
                </p>
              </div>

              {/* Role Segmented Control */}
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Тип аккаунта</label>
                <div className="grid grid-cols-3 gap-1.5 bg-[#0A0B0D] p-1 rounded-xl border border-white/10">
                  {(
                    [
                      { id: 'client', label: 'Клиент' },
                      { id: 'trainer', label: 'Тренер' },
                      { id: 'admin', label: 'Администратор' },
                    ] as { id: DesiredRegRole; label: string }[]
                  ).map((roleOption) => (
                    <button
                      key={roleOption.id}
                      type="button"
                      onClick={() => setDesiredRole(roleOption.id)}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        desiredRole === roleOption.id
                          ? 'bg-[#B7F34A] text-[#0A0B0D]'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {roleOption.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">ФИО *</label>
                <input
                  required
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Айбек Токтогулов"
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Email *</label>
                  <input
                    required
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="name@mail.kg"
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Телефон *</label>
                  <input
                    required
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+996 555 123 456"
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Пароль (от 6 симв.) *</label>
                  <input
                    required
                    minLength={6}
                    type="password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                  />
                </div>
                {desiredRole === 'client' && (
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Направление (вид спорта) *
                    </label>
                    <select
                      value={preferredSport}
                      onChange={(e) => setPreferredSport(e.target.value)}
                      className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-3 py-2.5 text-sm text-white"
                    >
                      {catalog?.sports.map((s) => (
                        <option key={s.slug} value={s.slug}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Trainer Profile Linking / Creation */}
              {desiredRole === 'trainer' && (
                <div className="p-4 rounded-xl bg-[#0A0B0D] border border-white/10 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">Профиль тренера в системе</span>
                    <div className="inline-flex bg-[#13151A] p-0.5 rounded-lg border border-white/10">
                      <button
                        type="button"
                        onClick={() => setTrainerLinkMode('existing')}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                          trainerLinkMode === 'existing'
                            ? 'bg-[#B7F34A] text-[#0A0B0D]'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        Из каталога
                      </button>
                      <button
                        type="button"
                        onClick={() => setTrainerLinkMode('new')}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                          trainerLinkMode === 'new'
                            ? 'bg-[#B7F34A] text-[#0A0B0D]'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        Создать профиль
                      </button>
                    </div>
                  </div>

                  {trainerLinkMode === 'existing' ? (
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">
                        Выберите существующего тренера из каталога
                      </label>
                      <select
                        value={existingTrainerId}
                        onChange={(e) => setExistingTrainerId(Number(e.target.value))}
                        className="w-full bg-[#13151A] border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white"
                      >
                        {trainersList.map((tr) => (
                          <option key={tr.id} value={tr.id}>
                            {tr.fullName} — {tr.specialization}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Специализация *</label>
                        <input
                          required
                          type="text"
                          value={trainerSpec}
                          onChange={(e) => setTrainerSpec(e.target.value)}
                          placeholder="Тренер по боксу и функциональному тренингу"
                          className="w-full bg-[#13151A] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-zinc-400 mb-1.5">Направления *</label>
                        <div className="flex flex-wrap gap-1.5">
                          {catalog?.sports.map((sp) => {
                            const active = trainerSports.includes(sp.slug);
                            return (
                              <button
                                key={sp.slug}
                                type="button"
                                onClick={() => toggleTrainerSport(sp.slug)}
                                className={`px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer whitespace-nowrap ${
                                  active
                                    ? 'bg-[#B7F34A] text-[#0A0B0D] border-[#B7F34A] font-semibold'
                                    : 'bg-[#13151A] text-zinc-300 border-white/10 hover:border-white/25'
                                }`}
                              >
                                {sp.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-zinc-400 mb-1">Стаж (лет)</label>
                          <input
                            type="number"
                            min={0}
                            max={60}
                            value={trainerExp}
                            onChange={(e) => setTrainerExp(Number(e.target.value))}
                            className="w-full bg-[#13151A] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-zinc-400 mb-1">Ставка (KGS/час)</label>
                          <input
                            type="number"
                            min={300}
                            step={100}
                            value={trainerRate}
                            onChange={(e) => setTrainerRate(Number(e.target.value))}
                            className="w-full bg-[#13151A] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono-num"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs text-zinc-400 mb-1.5">Рабочие дни</label>
                        <div className="flex flex-wrap gap-1.5">
                          {WORKING_DAYS.map((d) => {
                            const active = trainerDays.includes(d);
                            return (
                              <button
                                key={d}
                                type="button"
                                onClick={() => toggleTrainerDay(d)}
                                className={`px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#B7F34A] text-[#0A0B0D] border-[#B7F34A] font-semibold'
                                    : 'bg-[#13151A] text-zinc-300 border-white/10'
                                }`}
                              >
                                {d}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">Коротко о себе</label>
                        <textarea
                          rows={2}
                          value={trainerBio}
                          onChange={(e) => setTrainerBio(e.target.value)}
                          placeholder="Квалификация, достижения, подход к тренировкам..."
                          className="w-full bg-[#13151A] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Invite Code / Admin Approval Notice for Trainer or Admin */}
              {desiredRole !== 'client' && (
                <div className="p-4 rounded-xl bg-[#0A0B0D] border border-white/10 space-y-2.5">
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#B7F34A]">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Код доступа сотрудника (необязательно)</span>
                  </label>
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder={desiredRole === 'trainer' ? 'ARENA-TR-XXXXXX' : 'ARENA-AD-XXXXXX'}
                    className="w-full bg-[#13151A] border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white uppercase font-mono-num"
                  />
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    С действующим кодом роль активируется сразу после подтверждения email. Если
                    кода нет, аккаунт создаётся в статусе «Клиент», а заявка на роль «
                    {ROLE_LABELS_RU[desiredRole]}» отправляется администратору на одобрение.
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <UserPlus className="w-4 h-4" />
                <span>
                  {busy
                    ? 'Создание аккаунта...'
                    : `Создать аккаунт (${ROLE_LABELS_RU[desiredRole]})`}
                </span>
              </button>
            </form>
          )}

          {tab === 'reset' && (
            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <h1 className="font-display text-3xl font-bold text-white">Восстановление пароля</h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Firebase отправит официальную ссылку для сброса пароля на ваш email.
                </p>
              </div>
              {resetSent && (
                <div className="p-3.5 rounded-xl bg-[#B7F34A]/10 border border-[#B7F34A]/40 text-xs text-[#B7F34A]">
                  Письмо отправлено на {resetEmail}. Проверьте папку «Входящие» или «Спам».
                </div>
              )}
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Email аккаунта</label>
                <input
                  required
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full bg-[#0A0B0D] border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-[#B7F34A] text-[#0A0B0D] text-sm font-semibold hover:bg-[#C8F76E] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Отправка...' : 'Отправить ссылку сброса'}
              </button>
            </form>
          )}
        </div>

        {/* Right: Security & Role Info */}
        <div className="lg:col-span-5 bg-[#13151A] border border-white/10 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#B7F34A]">
            <ShieldCheck className="w-4 h-4" />
            <span>Безопасность и ролевая модель</span>
          </div>
          <h2 className="font-display text-2xl font-bold text-white">
            Единый доступ ARENA SPORT
          </h2>
          <ul className="space-y-3 text-xs text-zinc-300 leading-relaxed">
            <li>
              • <strong className="text-white">Клиент:</strong> онлайн-бронирование залов с
              защитой слотов от двойной брони, абонементы, расписание и оплата по QR-коду (ELQR).
            </li>
            <li>
              • <strong className="text-white">Тренер:</strong> привязка к карточке тренера или
              создание нового профиля, управление групповыми тренировками и отметка посещаемости.
            </li>
            <li>
              • <strong className="text-white">Администратор:</strong> центр управления комплексом,
              подтверждение заявок сотрудников и выпуск одноразовых/многоразовых кодов доступа.
            </li>
            <li>
              • <strong className="text-white">Защита от самоприсвоения прав:</strong> elevated-роли
              активируются только через проверенный SHA-256 код доступа или одобрение
              суперадминистратора.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

