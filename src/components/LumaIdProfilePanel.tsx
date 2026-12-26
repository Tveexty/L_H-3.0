import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Eye,
  EyeOff,
  Laptop,
  LogOut,
  Monitor,
  QrCode,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Tv,
  X,
} from 'lucide-react';

export interface LumaIdProfileData {
  id?: string;
  device?: string;
  name?: string;
  email?: string;
  avatar?: string;
  avatar_image?: string;
  otp?: boolean;
  devices?: { id: string; name: string; created: number; expires: number }[];
}

export interface LumaIdSessionState {
  signedIn: boolean;
  server: string;
  updatedAt: number;
  profile: LumaIdProfileData | null;
}

interface LumaIdProfilePanelProps {
  isDark: boolean;
  surfaceCls: string;
  btnCls: string;
  mutedCls: string;
  session: LumaIdSessionState;
  onSessionRefresh: () => Promise<void>;
  onOpenFaceId: () => void;
  onPushToast: (title: string, msg: string, type?: 'info' | 'success' | 'warning') => void;
}

const DEFAULT_SERVER = 'https://account.luma-os.download';

function passwordScore(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: 'Минимум 10 символов', color: 'bg-zinc-500/40' };
  let score = 0;
  if (pw.length >= 10) score += 25;
  else if (pw.length >= 6) score += 12;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 25;
  if (/\d/.test(pw)) score += 25;
  if (/[^a-zA-Z\d]/.test(pw) || pw.length >= 14) score += 25;
  if (score < 40) return { score: Math.max(15, score), label: 'Слабый пароль', color: 'bg-rose-500' };
  if (score < 75) return { score, label: 'Хороший пароль', color: 'bg-amber-400' };
  return { score: 100, label: 'Надёжный пароль', color: 'bg-emerald-400' };
}

function resizeAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Не удалось открыть изображение'));
      img.onload = () => {
        const size = 192;
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas недоступен'));
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        let quality = 0.82;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 36000 && quality > 0.45) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function DeviceIcon({ name }: { name: string }) {
  const lower = name.toLowerCase();
  if (lower.includes('tv')) return <Tv className="w-4 h-4 text-fuchsia-400 shrink-0" />;
  if (lower.includes('android') || lower.includes('phone')) {
    return <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />;
  }
  if (lower.includes('mac') || lower.includes('linux')) {
    return <Laptop className="w-4 h-4 text-sky-400 shrink-0" />;
  }
  return <Monitor className="w-4 h-4 text-sky-400 shrink-0" />;
}

export const LumaIdProfilePanel: React.FC<LumaIdProfilePanelProps> = ({
  isDark,
  surfaceCls,
  btnCls,
  mutedCls,
  session,
  onSessionRefresh,
  onOpenFaceId,
  onPushToast,
}) => {
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'reset'>('login');
  const [serverUrl, setServerUrl] = useState<string>(session.server || DEFAULT_SERVER);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [otp, setOtp] = useState('');
  const [code, setCode] = useState('');
  const [regName, setRegName] = useState('');
  const [step2, setStep2] = useState(false);
  const [step2Message, setStep2Message] = useState('');
  const [pendingAvatar, setPendingAvatar] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState('');

  // QR login state
  const [pairCode, setPairCode] = useState('');
  const [pairQr, setPairQr] = useState('');
  const [pairSecret, setPairSecret] = useState('');
  const [pairStatus, setPairStatus] = useState('');
  const pollRef = useRef<number | null>(null);

  // Signed-in profile state
  const [profile, setProfile] = useState<LumaIdProfileData | null>(session.profile);
  const [editName, setEditName] = useState(session.profile?.name || '');
  const [editAvatar, setEditAvatar] = useState(session.profile?.avatar || '❄');
  const [approveCode, setApproveCode] = useState('');
  const [loadingMe, setLoadingMe] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const regFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setServerUrl(session.server || DEFAULT_SERVER);
  }, [session.server]);

  useEffect(() => {
    setProfile(session.profile);
  }, [session.profile]);

  useEffect(() => {
    setEditName(session.profile?.name || '');
    setEditAvatar(session.profile?.avatar || '❄');
  }, [session.profile?.id, session.profile?.name, session.profile?.avatar]);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopPolling();
  }, []);

  const callApi = async (op: string, payload: Record<string, unknown> = {}) => {
    const cleanServer = serverUrl.trim().replace(/\/+$/, '');
    if (!cleanServer.startsWith('https://')) {
      throw new Error('Укажите HTTPS-адрес сервера Luma ID');
    }
    const r = await fetch('/api/kernel/luma-id/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        op,
        server: cleanServer,
        payload: { ...payload, device: 'windows · os' },
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d?.ok === false) {
      throw new Error(d?.error || `Ошибка сервера (${r.status})`);
    }
    return d;
  };

  const refreshMe = async () => {
    if (!session.signedIn) return;
    setLoadingMe(true);
    try {
      const me = await callApi('me');
      setProfile(me);
      setEditName(me.name || '');
      setEditAvatar(me.avatar || '❄');
      await onSessionRefresh();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Не удалось обновить профиль');
    } finally {
      setLoadingMe(false);
    }
  };

  useEffect(() => {
    if (session.signedIn) {
      stopPolling();
      void refreshMe();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.signedIn]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');
    setBusy(true);
    try {
      await callApi('login', { email: email.trim(), password, otp: otp.trim() });
      await onSessionRefresh();
      onPushToast('Luma ID', 'Вход выполнен — SSO активирован для всех приложений ПК', 'success');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Ошибка входа');
    } finally {
      setBusy(false);
    }
  };

  const handleSendCode = async (mode: 'register' | 'recover') => {
    setErrorText('');
    if (!email.trim()) {
      setErrorText('Введите адрес электронной почты');
      return;
    }
    setBusy(true);
    try {
      const r = await callApi(mode, { email: email.trim() });
      setStep2(true);
      setStep2Message(r.message || 'Код подтверждения отправлен на почту');
      onPushToast('Luma ID', 'Код подтверждения отправлен', 'info');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Не удалось отправить код');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOrReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');
    setBusy(true);
    try {
      if (authTab === 'register') {
        const res = await callApi('verify', {
          email: email.trim(),
          password,
          code: code.trim(),
          name: regName.trim() || email.trim().split('@')[0],
          avatar_image: pendingAvatar,
        });
        let photoSaved = !pendingAvatar || res?.avatarSaved;
        if (pendingAvatar && !photoSaved) {
          // Servers before 1.5 only accept the image through the profile endpoint.
          try {
            await callApi('profile', {
              name: regName.trim() || email.trim().split('@')[0],
              avatar: '❄',
              avatar_image: pendingAvatar,
            });
            photoSaved = true;
          } catch {
            photoSaved = false;
          }
        }
        setPendingAvatar(undefined);
        if (photoSaved) onPushToast('Luma ID', 'Аккаунт создан', 'success');
        else onPushToast('Luma ID', 'Аккаунт создан. Повторите загрузку фото в профиле.', 'warning');
      } else {
        await callApi('reset', {
          email: email.trim(),
          password,
          code: code.trim(),
        });
        onPushToast('Luma ID', 'Пароль обновлён, вход выполнен', 'success');
      }
      setStep2(false);
      await onSessionRefresh();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Ошибка подтверждения');
    } finally {
      setBusy(false);
    }
  };

  const handleStartQrPair = async () => {
    stopPolling();
    setErrorText('');
    setPairStatus('Создаём код входа…');
    try {
      const r = await callApi('pair');
      setPairCode(r.code || '');
      setPairQr(r.qr || '');
      setPairSecret(r.secret || '');
      setPairStatus('Отсканируйте код в приложении Luma ID на телефоне');
      pollRef.current = window.setInterval(async () => {
        try {
          const p = await callApi('poll', { secret: r.secret, code: r.code });
          if (p?.token) {
            stopPolling();
            setPairCode('');
            setPairQr('');
            setPairSecret('');
            setPairStatus('');
            await onSessionRefresh();
            onPushToast('Luma ID', 'Вход по QR-коду выполнен!', 'success');
          }
        } catch {
          // keep polling softly until user cancels
        }
      }, 2000);
    } catch (err) {
      setPairStatus('');
      setErrorText(err instanceof Error ? err.message : 'Не удалось создать QR-код');
    }
  };

  const handlePickPhoto = async (file: File | undefined, immediateUpload: boolean) => {
    if (!file) return;
    setErrorText('');
    try {
      const dataUrl = await resizeAvatarFile(file);
      if (immediateUpload) {
        setBusy(true);
        await callApi('profile', {
          name: editName.trim() || profile?.name || 'Пользователь Luma',
          avatar: editAvatar || '❄',
          avatar_image: dataUrl,
        });
        setProfile((prev) => ({ ...(prev || {}), avatar_image: dataUrl }));
        await onSessionRefresh();
        onPushToast('Luma ID', 'Фото сохранено в Luma ID. Оно появится на других устройствах при синхронизации.', 'success');
      } else {
        setPendingAvatar(dataUrl);
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Ошибка загрузки фото');
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    setBusy(true);
    setErrorText('');
    try {
      await callApi('profile', {
        name: editName.trim() || profile?.name || 'Пользователь Luma',
        avatar: editAvatar || '❄',
        avatar_image: '',
      });
      setProfile((prev) => ({ ...(prev || {}), avatar_image: '' }));
      await onSessionRefresh();
      onPushToast('Luma ID', 'Фото профиля удалено', 'info');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Не удалось удалить фото');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorText('');
    try {
      await callApi('profile', {
        name: editName.trim() || 'Пользователь Luma',
        avatar: editAvatar || '❄',
      });
      await refreshMe();
      onPushToast('Luma ID', 'Профиль сохранён и синхронизирован', 'success');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Ошибка сохранения профиля');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeDevice = async (devId: string) => {
    setBusy(true);
    setErrorText('');
    try {
      await callApi('revoke', { id: devId });
      await refreshMe();
      onPushToast('Luma ID', 'Сеанс устройства завершён', 'info');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Не удалось завершить сеанс');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveCode.trim()) return;
    setBusy(true);
    setErrorText('');
    try {
      await callApi('approve', { code: approveCode.trim() });
      setApproveCode('');
      onPushToast('Luma ID', 'Вход на другом устройстве подтверждён', 'success');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Код не принят');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    setErrorText('');
    try {
      if (!(await fetch('/api/kernel/luma-id/logout', { method: 'POST' })).ok) throw Error();
      await onSessionRefresh();
      onPushToast('Luma ID', 'Вы вышли из аккаунта на этом ПК', 'info');
    } catch {
      setErrorText('Не удалось выйти из Luma ID');
    } finally {
      setBusy(false);
    }
  };

  const pwInfo = passwordScore(password);
  const avatarImg = profile?.avatar_image || '';
  const devices = Array.isArray(profile?.devices) ? profile!.devices! : [];

  if (!session.signedIn) {
    return (
      <div className="space-y-4">
        <div
          className={`p-5 rounded-3xl border relative overflow-hidden ${
            isDark
              ? 'border-white/12 bg-gradient-to-br from-[#122038]/90 via-[#11192c]/95 to-[#0d1f26]/90'
              : 'border-slate-200 bg-gradient-to-br from-sky-50 via-white to-emerald-50/70'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-500 to-blue-600 text-white flex items-center justify-center shadow-lg shadow-teal-500/25 shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-black tracking-tight flex items-center gap-2">
                  Luma ID
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    SSO
                  </span>
                </h2>
                <p className={`text-xs ${mutedCls}`}>
                  Один аккаунт и фото профиля для Luma OS, Luma Store, Luma Browser и Android
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenFaceId}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${btnCls}`}
            >
              <ScanFace className="w-3.5 h-3.5 text-sky-400" />
              Face ID и блокировка
            </button>
          </div>
        </div>

        {errorText && (
          <div className="p-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs flex items-center justify-between gap-2">
            <span>{errorText}</span>
            <button type="button" onClick={() => setErrorText('')} className="cursor-pointer opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* Auth Form Card */}
          <div className={`lg:col-span-3 p-5 rounded-3xl border space-y-4 ${surfaceCls}`}>
            {/* Segmented tabs */}
            <div
              className={`grid grid-cols-3 p-1 rounded-2xl border ${
                isDark ? 'bg-black/30 border-white/10' : 'bg-slate-100 border-slate-200'
              }`}
            >
              {(
                [
                  ['login', 'Вход'],
                  ['register', 'Регистрация'],
                  ['reset', 'Сброс'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setAuthTab(key);
                    setStep2(false);
                    setErrorText('');
                  }}
                  className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                    authTab === key
                      ? 'bg-gradient-to-r from-emerald-500 to-blue-600 text-white shadow'
                      : isDark
                        ? 'text-zinc-300 hover:bg-white/5'
                        : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {authTab !== 'login' && (
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-400">
                  1. Почта и пароль
                </span>
                <span className="opacity-35">→</span>
                <span
                  className={`px-2.5 py-1 rounded-full ${
                    step2 ? 'bg-emerald-500/20 text-emerald-400' : isDark ? 'bg-white/5 text-zinc-400' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  2. {authTab === 'register' ? 'Код, имя и фото' : 'Код и новый пароль'}
                </span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                if (authTab === 'login') return void handleLogin(e);
                if (step2) return void handleVerifyOrReset(e);
                e.preventDefault();
                void handleSendCode(authTab === 'register' ? 'register' : 'recover');
              }}
              className="space-y-3"
            >
              <label className="block space-y-1 text-xs font-semibold">
                <span className={mutedCls}>Электронная почта</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none focus:border-emerald-400 ${btnCls}`}
                />
              </label>

              {(authTab === 'login' || (authTab === 'register' && !step2) || (authTab === 'reset' && step2)) && (
                <label className="block space-y-1 text-xs font-semibold">
                  <span className={mutedCls}>{authTab === 'reset' ? 'Новый пароль' : 'Пароль'}</span>
                  <div className="relative">
                    <input
                      type={showPw ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authTab === 'login' ? 'Ваш пароль' : 'От 10 символов'}
                      className={`w-full pl-3.5 pr-10 py-2.5 rounded-xl border text-sm outline-none focus:border-emerald-400 ${btnCls}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100 cursor-pointer"
                      aria-label="Показать или скрыть пароль"
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {authTab !== 'login' && (
                    <div className="pt-1 space-y-1">
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${pwInfo.color}`}
                          style={{ width: `${pwInfo.score}%` }}
                        />
                      </div>
                      <div className={`text-[10.5px] ${mutedCls}`}>{pwInfo.label}</div>
                    </div>
                  )}
                </label>
              )}

              {authTab === 'login' && (
                <label className="block space-y-1 text-xs font-semibold">
                  <span className={mutedCls}>Код 2FA (если включён)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="000 000"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono tracking-widest outline-none focus:border-emerald-400 ${btnCls}`}
                  />
                </label>
              )}

              {step2 && authTab !== 'login' && (
                <div className="p-3.5 rounded-2xl border border-emerald-500/35 bg-emerald-500/[0.08] space-y-3">
                  <div className="text-xs text-emerald-300 font-medium">{step2Message}</div>
                  <label className="block space-y-1 text-xs font-semibold">
                    <span className={mutedCls}>Код из письма</span>
                    <input
                      type="text"
                      required
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="12345678"
                      className={`w-full px-3.5 py-2 rounded-xl border text-sm font-mono outline-none focus:border-emerald-400 ${btnCls}`}
                    />
                  </label>

                  {authTab === 'register' && (
                    <>
                      <label className="block space-y-1 text-xs font-semibold">
                        <span className={mutedCls}>Ваше имя</span>
                        <input
                          type="text"
                          required
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                          placeholder="Как вас называть"
                          className={`w-full px-3.5 py-2 rounded-xl border text-sm outline-none focus:border-emerald-400 ${btnCls}`}
                        />
                      </label>

                      <div className="flex items-center gap-3 p-2.5 rounded-xl border border-white/10 bg-black/15">
                        {pendingAvatar ? (
                          <img src={pendingAvatar} alt="" className="w-11 h-11 rounded-full object-cover shrink-0 ring-2 ring-emerald-400/50" />
                        ) : (
                          <div className="w-11 h-11 rounded-full bg-gradient-to-br from-emerald-400 to-blue-600 flex items-center justify-center text-lg shrink-0">
                            ❄
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold">Фото профиля (необязательно)</div>
                          <div className={`text-[10.5px] ${mutedCls}`}>Сразу появится на всех устройствах</div>
                        </div>
                        <input
                          ref={regFileInputRef}
                          type="file"
                          accept="image/*"
                          hidden
                          onChange={(e) => {
                            void handlePickPhoto(e.target.files?.[0], false);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => regFileInputRef.current?.click()}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${btnCls}`}
                        >
                          Выбрать
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-blue-600 hover:brightness-110 text-white text-sm font-extrabold shadow-lg shadow-teal-500/20 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {busy && <RefreshCw className="w-4 h-4 animate-spin" />}
                {authTab === 'login'
                  ? 'Войти в Luma ID'
                  : authTab === 'register'
                    ? step2
                      ? 'Подтвердить и создать Luma ID'
                      : 'Получить код подтверждения'
                    : step2
                      ? 'Сохранить новый пароль'
                      : 'Отправить код сброса'}
              </button>
            </form>

            <details className="pt-1 text-xs">
              <summary className={`cursor-pointer select-none ${mutedCls}`}>Адрес сервера Luma ID</summary>
              <div className="mt-2 flex gap-2">
                <input
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  className={`flex-1 px-3 py-1.5 rounded-xl border text-xs font-mono ${btnCls}`}
                />
                <button
                  type="button"
                  onClick={() => setServerUrl(DEFAULT_SERVER)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${btnCls}`}
                >
                  По умолчанию
                </button>
              </div>
            </details>
          </div>

          {/* QR Login Card */}
          <div className={`lg:col-span-2 p-5 rounded-3xl border flex flex-col justify-between gap-4 ${surfaceCls}`}>
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-extrabold">Вход по QR-коду</div>
                  <div className={`text-[11px] ${mutedCls}`}>Без ввода пароля и почты</div>
                </div>
              </div>

              {pairQr || pairCode ? (
                <div className="space-y-2.5 text-center">
                  {pairQr ? (
                    <div className="inline-block p-2.5 rounded-2xl bg-white shadow">
                      <img src={pairQr} alt="QR-код для входа в Luma ID" className="w-40 h-40 block" />
                    </div>
                  ) : (
                    <div className={`p-3 rounded-2xl border font-mono text-sm font-bold tracking-widest ${btnCls}`}>
                      {pairCode}
                    </div>
                  )}
                  <div className={`text-[11px] ${mutedCls}`}>{pairStatus}</div>
                  {pairCode && (
                    <div className="text-[11px] font-mono opacity-80">
                      Код: <b>{pairCode}</b>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      stopPolling();
                      setPairCode('');
                      setPairQr('');
                      setPairSecret('');
                      setPairStatus('');
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${btnCls}`}
                  >
                    Отмена
                  </button>
                </div>
              ) : (
                <ol className={`space-y-2 text-xs ${mutedCls} list-decimal pl-4`}>
                  <li>Откройте приложение <b>Luma ID</b> на телефоне.</li>
                  <li>Нажмите <b>«Сканировать QR»</b> и наведите камеру.</li>
                  <li>Подтвердите вход — профиль и аватар сразу появятся на этом ПК.</li>
                </ol>
              )}
            </div>

            {!pairCode && !pairSecret && (
              <button
                type="button"
                onClick={() => void handleStartQrPair()}
                className={`w-full py-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${btnCls}`}
              >
                <QrCode className="w-4 h-4 text-emerald-400" />
                Показать QR-код
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {errorText && (
        <div className="p-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs flex items-center justify-between gap-2">
          <span>{errorText}</span>
          <button type="button" onClick={() => setErrorText('')} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Signed-in Hero Profile Card */}
      <div
        className={`p-5 rounded-3xl border flex flex-wrap items-center gap-5 ${
          isDark
            ? 'border-white/12 bg-gradient-to-br from-[#122038]/90 via-[#11192c]/95 to-[#0d1f26]/90'
            : 'border-slate-200 bg-gradient-to-br from-sky-50 via-white to-emerald-50/70'
        }`}
      >
        <div className="relative group shrink-0">
          {avatarImg ? (
            <img
              src={avatarImg}
              alt="Фото профиля Luma ID"
              className="w-20 h-20 rounded-full object-cover shadow-lg ring-2 ring-emerald-400/55"
            />
          ) : (
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-emerald-400 via-teal-500 to-blue-600 text-white text-3xl flex items-center justify-center shadow-lg">
              {profile?.avatar || '❄'}
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void handlePickPhoto(e.target.files?.[0], true);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            title="Изменить фото профиля"
            className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white flex items-center justify-center shadow-md cursor-pointer ring-2 ring-[#0f172a]"
          >
            <Camera className="w-4 h-4" />
          </button>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="text-xl font-black tracking-tight truncate">
            {profile?.name || 'Пользователь Luma'}
          </div>
          <div className={`text-xs truncate ${mutedCls}`}>
            {profile?.email || 'Почта не указана'} · Luma ID <span className="font-mono">{profile?.id || '—'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 inline-flex items-center gap-1">
              <Check className="w-3 h-3" /> SSO активен на этом ПК
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border inline-flex items-center gap-1 ${
                profile?.otp
                  ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                  : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
              }`}
            >
              <ShieldCheck className="w-3 h-3" />
              {profile?.otp ? '2FA включена' : '2FA выключена'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Camera className="w-3.5 h-3.5" />
            Изменить фото
          </button>
          {avatarImg && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRemovePhoto()}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${btnCls}`}
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              Убрать
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Edit Name & Emoji + QR Approve */}
        <div className="space-y-4">
          <form onSubmit={(e) => void handleSaveProfile(e)} className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
            <div className="text-sm font-extrabold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              Данные профиля
            </div>
            <label className="block space-y-1 text-xs font-semibold">
              <span className={mutedCls}>Имя (отображается в системе и приложениях)</span>
              <input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border text-sm outline-none focus:border-emerald-400 ${btnCls}`}
              />
            </label>
            <label className="block space-y-1 text-xs font-semibold">
              <span className={mutedCls}>Резервный эмодзи-аватар</span>
              <input
                value={editAvatar}
                onChange={(e) => setEditAvatar(e.target.value)}
                maxLength={4}
                className={`w-28 px-3 py-2 rounded-xl border text-sm text-center outline-none focus:border-emerald-400 ${btnCls}`}
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-[var(--luma-accent)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              Сохранить профиль
            </button>
          </form>

          <form onSubmit={(e) => void handleApproveCode(e)} className={`p-4 rounded-2xl border space-y-2.5 ${surfaceCls}`}>
            <div className="text-sm font-extrabold flex items-center gap-2">
              <QrCode className="w-4 h-4 text-sky-400" />
              Подтвердить вход на другом устройстве
            </div>
            <p className={`text-[11px] ${mutedCls}`}>
              Введите 10-значный код с экрана телевизора, браузера или другого ПК.
            </p>
            <div className="flex gap-2">
              <input
                value={approveCode}
                onChange={(e) => setApproveCode(e.target.value)}
                placeholder="a1b2c3d4e5"
                maxLength={12}
                className={`flex-1 px-3 py-2 rounded-xl border text-xs font-mono ${btnCls}`}
              />
              <button
                type="submit"
                disabled={busy || !approveCode.trim()}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-45"
              >
                Подтвердить
              </button>
            </div>
          </form>
        </div>

        {/* Connected Devices */}
        <div className={`p-4 rounded-2xl border space-y-3 ${surfaceCls}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-extrabold">Подключённые устройства</div>
            <button
              type="button"
              disabled={loadingMe}
              onClick={() => void refreshMe()}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${btnCls}`}
            >
              <RefreshCw className={`w-3 h-3 ${loadingMe ? 'animate-spin' : ''}`} />
              Обновить
            </button>
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {devices.length === 0 ? (
              <div className={`text-xs py-4 text-center ${mutedCls}`}>Список устройств обновится при подключении к серверу</div>
            ) : (
              devices.map((d) => {
                const isCurrent = profile?.device === d.id;
                const active = d.expires * 1000 > Date.now();
                return (
                  <div
                    key={d.id}
                    className={`p-2.5 rounded-xl border flex items-center gap-2.5 text-xs ${
                      isCurrent ? 'border-emerald-500/40 bg-emerald-500/[0.08]' : btnCls
                    }`}
                  >
                    <DeviceIcon name={d.name || ''} />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold truncate">{d.name}</div>
                      <div className={`text-[10.5px] ${mutedCls}`}>
                        {d.created ? new Date(d.created * 1000).toLocaleString('ru-RU') : 'Активен'}
                      </div>
                    </div>
                    {isCurrent ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400">
                        здесь
                      </span>
                    ) : active ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevokeDevice(d.id)}
                        className="px-2.5 py-1 rounded-lg border border-rose-500/35 text-rose-400 hover:bg-rose-500/15 text-[11px] font-semibold cursor-pointer"
                      >
                        Завершить
                      </button>
                    ) : (
                      <span className={`text-[10px] ${mutedCls}`}>завершён</span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={onOpenFaceId}
          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${btnCls}`}
        >
          <ScanFace className="w-4 h-4 text-sky-400" />
          Luma Face ID и блокировка
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleLogout()}
          className="px-4 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <LogOut className="w-3.5 h-3.5" />
          Выйти из Luma ID
        </button>
      </div>
    </div>
  );
};
