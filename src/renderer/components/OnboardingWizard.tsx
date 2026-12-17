import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Loader2,
  Music,
  Sparkles,
  X,
} from 'lucide-react';
import {
  COLD_START_INTERESTS,
  COLD_START_INTEREST_MAX,
  COLD_START_INTEREST_MIN,
} from '../../shared/coldStart';
import type { ImportProxyUrlResult, ScAuthState } from '../../shared/types';
import type { LoginProvider } from '../../shared/auth';

interface OnboardingWizardProps {
  open: boolean;
  isElectron: boolean;
  authState: ScAuthState;
  /** Есть лайки (аккаунт уже знает вкус) — шаг 3 пропускается автоматически. */
  hasLikes: boolean;
  onOpenLoginWindow: (provider?: LoginProvider) => Promise<void>;
  onLoginWithToken: (token: string) => Promise<void>;
  /** Импорт ссылки/подписки (тот же IPC, что в настройках сети). */
  onImportProxy: (urlOrText: string) => Promise<ImportProxyUrlResult>;
  /** Применить импортированные профили (мердж в настройки + сохранение + применение). */
  onApplyProxyProfiles: (res: ImportProxyUrlResult, target: string) => Promise<void>;
  /** Завершить мастер: interests — выбранные id (или null, если пропущены). */
  onFinish: (interests: string[] | null) => Promise<void>;
}

const INSECURE_PATTERN = /(?:^|[?&#])(allowInsecure|insecure)=1(?:&|#|$)|allowInsecure%3D1/i;

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  open,
  isElectron,
  authState,
  hasLikes,
  onOpenLoginWindow,
  onLoginWithToken,
  onImportProxy,
  onApplyProxyProfiles,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [closing, setClosing] = useState(false);

  // Шаг 1 — вход
  const [token, setToken] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const isSignedIn = authState.isAuthenticated || authState.isDemoMode;

  // Шаг 2 — прокси
  const [proxyInput, setProxyInput] = useState('');
  const [proxyBusy, setProxyBusy] = useState(false);
  const [proxyMessage, setProxyMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [proxyConnected, setProxyConnected] = useState(false);
  const [pendingInsecure, setPendingInsecure] = useState<{
    res: ImportProxyUrlResult;
    target: string;
  } | null>(null);
  const [insecureAccepted, setInsecureAccepted] = useState(false);

  // Шаг 3 — интересы
  const [selected, setSelected] = useState<string[]>([]);
  const [savingInterests, setSavingInterests] = useState(false);

  useEffect(() => {
    if (open) {
      setStep(1);
      setToken('');
      setAuthError(null);
      setProxyInput('');
      setProxyMessage(null);
      setProxyConnected(false);
      setPendingInsecure(null);
      setInsecureAccepted(false);
      setSelected([]);
      setClosing(false);
    }
  }, [open]);

  const genreInterests = useMemo(() => COLD_START_INTERESTS.filter((i) => i.kind === 'genre'), []);
  const moodInterests = useMemo(() => COLD_START_INTERESTS.filter((i) => i.kind === 'mood'), []);

  if (!open) return null;

  const toggleInterest = (id: string) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= COLD_START_INTEREST_MAX) return prev;
      return [...prev, id];
    });
  };

  const finish = async (interests: string[] | null) => {
    if (closing) return;
    setClosing(true);
    try {
      await onFinish(interests);
    } finally {
      setClosing(false);
    }
  };

  const goNextFromProxy = () => {
    // Аккаунт с лайками уже знает вкус — последний шаг не показываем.
    if (hasLikes) {
      void finish(null);
      return;
    }
    setStep(3);
  };

  const connectProxy = async () => {
    const target = proxyInput.trim();
    if (!target || proxyBusy) return;
    setProxyBusy(true);
    setProxyMessage(null);
    try {
      const res = await onImportProxy(target);
      if (!res.profiles?.length) throw new Error('Подписка не содержит узлов');
      if (res.profiles.some((p) => INSECURE_PATTERN.test(p.uri || ''))) {
        // allowInsecure: никакого молчаливого применения — ждём явного согласия.
        setPendingInsecure({ res, target });
        setInsecureAccepted(false);
        return;
      }
      await onApplyProxyProfiles(res, target);
      setProxyConnected(true);
      setProxyInput('');
      setProxyMessage({ text: `Подключено: ${res.importedCount} узл(а/ов)` });
    } catch (err) {
      setProxyMessage({ text: err instanceof Error ? err.message : 'Не удалось подключить', isError: true });
    } finally {
      setProxyBusy(false);
    }
  };

  const confirmInsecure = async () => {
    if (!pendingInsecure || !insecureAccepted) return;
    const { res, target } = pendingInsecure;
    setProxyBusy(true);
    try {
      await onApplyProxyProfiles(res, target);
      setPendingInsecure(null);
      setProxyConnected(true);
      setProxyInput('');
      setProxyMessage({ text: `Подключено с отключённой проверкой сертификата: ${res.importedCount} узл(а/ов)` });
    } catch (err) {
      setProxyMessage({ text: err instanceof Error ? err.message : 'Не удалось подключить', isError: true });
    } finally {
      setProxyBusy(false);
    }
  };

  const loginWithWindow = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await onOpenLoginWindow();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Не удалось открыть окно входа');
    } finally {
      setAuthBusy(false);
    }
  };

  const loginWithTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = token.trim();
    if (!trimmed || authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await onLoginWithToken(trimmed);
      setToken('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Не удалось войти по токену');
    } finally {
      setAuthBusy(false);
    }
  };

  const canSaveInterests = selected.length >= COLD_START_INTEREST_MIN && selected.length <= COLD_START_INTEREST_MAX;

  const renderInterestChip = (id: string, label: string) => {
    const active = selected.includes(id);
    return (
      <button
        key={id}
        type="button"
        aria-pressed={active}
        onClick={() => toggleInterest(id)}
        className={`h-8 px-3 rounded-full text-[11px] font-medium border transition cursor-pointer ${
          active
            ? 'bg-[color-mix(in_srgb,var(--wc-accent)_35%,transparent)] border-[color-mix(in_srgb,var(--wc-accent)_65%,transparent)] text-white'
            : 'bg-white/[0.03] border-white/[0.08] text-zinc-300 hover:text-white hover:border-white/20'
        }`}
      >
        {label}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-[220] bg-black/75 backdrop-blur-md flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Первый запуск Driftune">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl border border-white/12 bg-[#121218] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_22%,transparent)] border border-[color-mix(in_srgb,var(--wc-accent)_40%,transparent)] flex items-center justify-center">
              <Music className="w-4 h-4 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white">Добро пожаловать в Driftune</h1>
              <p className="text-[11px] text-zinc-400">Три шага — и «Моя волна» заработает</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void finish(null)}
            aria-label="Пропустить всё"
            title="Пропустить всё"
            className="p-2 rounded-lg text-zinc-500 hover:text-white hover:bg-white/5 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step dots */}
        <div className="flex items-center gap-2 px-6 pt-4">
          {[1, 2, 3].map((n) => (
            <React.Fragment key={n}>
              <div
                className={`h-1.5 rounded-full transition-all ${
                  step === n ? 'w-8 bg-[var(--wc-accent,#ff5500)]' : step > n ? 'w-4 bg-[var(--wc-accent,#ff5500)]/70' : 'w-4 bg-white/10'
                }`}
              />
            </React.Fragment>
          ))}
          <span className="ml-auto text-[10px] uppercase tracking-wider text-zinc-500 tabular-nums">Шаг {step} из 3</span>
        </div>

        {/* Step 1: вход */}
        {step === 1 && (
          <div className="px-6 py-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">Войдите в SoundCloud</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Лайки, история и «Моя волна» привязаны к вашему аккаунту. Вход происходит в отдельном окне — пароль в приложение не попадает.
              </p>
            </div>
            {isSignedIn ? (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/25">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <div className="text-xs text-emerald-200">
                  Вы вошли как <span className="font-semibold">{authState.user?.username || 'демо-режим'}</span>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void loginWithWindow()}
                  className="w-full h-11 rounded-xl bg-[var(--wc-accent,#ff5500)] hover:brightness-110 disabled:opacity-50 text-sm font-semibold text-white flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
                  {isElectron ? 'Войти через SoundCloud' : 'Войти через SoundCloud (в приложении)'}
                </button>
                <form onSubmit={loginWithTokenSubmit} className="space-y-2">
                  <label className="block text-[11px] text-zinc-500">или вставьте токен</label>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={token}
                      autoComplete="off"
                      onChange={(e) => setToken(e.target.value)}
                      placeholder="oauth_token"
                      className="flex-1 h-9 px-3 rounded-xl bg-black/45 border border-white/10 text-xs text-white font-mono placeholder:text-zinc-600 outline-none focus:border-white/25"
                    />
                    <button
                      type="submit"
                      disabled={authBusy || !token.trim()}
                      className="h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-200 disabled:opacity-40 cursor-pointer"
                    >
                      Подключить
                    </button>
                  </div>
                </form>
                {authError && <p className="text-[11px] text-rose-300">{authError}</p>}
              </>
            )}
            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] text-zinc-600">Без входа поиск и волна не работают с вашим аккаунтом</span>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="h-9 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-zinc-100 cursor-pointer"
              >
                {isSignedIn ? 'Продолжить' : 'Пропустить вход'}
              </button>
            </div>
          </div>
        )}

        {/* Step 2: прокси (необязательно) */}
        {step === 2 && (
          <div className="px-6 py-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">Нужен доступ к SoundCloud?</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Если SoundCloud недоступен у вас напрямую, вставьте ссылку от вашего провайдера — подписку или ссылку узла. Можно пропустить и сделать это позже в настройках.
              </p>
            </div>
            {pendingInsecure ? (
              <div className="p-3 rounded-2xl bg-amber-500/[0.08] border border-amber-500/30 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <p className="text-[11px] leading-relaxed text-amber-100/90">
                    Эта ссылка отключает проверку сертификата (<code className="text-amber-100">allowInsecure</code>): трафик можно будет перехватить. Используйте только если провайдер явно советует и вы ему доверяете.
                  </p>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-amber-100/80 cursor-pointer select-none">
                  <input type="checkbox" checked={insecureAccepted} onChange={(e) => setInsecureAccepted(e.target.checked)} />
                  Я понимаю риск и доверяю провайдеру
                </label>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setPendingInsecure(null)} className="h-8 px-3 rounded-xl bg-black/40 border border-white/10 text-[11px] text-zinc-200 cursor-pointer">Не использовать</button>
                  <button type="button" disabled={!insecureAccepted || proxyBusy} onClick={() => void confirmInsecure()} className="h-8 px-3 rounded-xl bg-amber-500/85 hover:bg-amber-500 disabled:opacity-40 text-[11px] font-semibold text-black cursor-pointer">Всё равно использовать</button>
                </div>
              </div>
            ) : (
              <>
                <textarea
                  rows={3}
                  value={proxyInput}
                  onChange={(e) => setProxyInput(e.target.value)}
                  placeholder="https://sub.example.com/xxxx  или  ссылка узла"
                  className="w-full p-3 rounded-2xl bg-black/45 border border-white/10 text-xs font-mono text-white placeholder:text-zinc-600 outline-none focus:border-emerald-500/50 resize-none"
                />
                <button
                  type="button"
                  disabled={proxyBusy || !proxyInput.trim()}
                  onClick={() => void connectProxy()}
                  className="h-10 w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                >
                  {proxyBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
                  Подключить
                </button>
              </>
            )}
            {proxyMessage && (
              <p className={`text-[11px] ${proxyMessage.isError ? 'text-rose-300' : 'text-emerald-300'}`}>{proxyMessage.text}</p>
            )}
            <div className="flex items-center justify-between pt-1">
              <button type="button" onClick={() => setStep(1)} className="h-9 px-3 text-xs text-zinc-500 hover:text-zinc-200 cursor-pointer">Назад</button>
              <div className="flex items-center gap-2">
                {!proxyConnected && (
                  <button type="button" onClick={goNextFromProxy} className="h-9 px-3 text-xs text-zinc-500 hover:text-zinc-200 cursor-pointer">Пропустить</button>
                )}
                <button type="button" onClick={goNextFromProxy} className="h-9 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-zinc-100 cursor-pointer">
                  Продолжить
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: интересы (холодный старт волны) */}
        {step === 3 && (
          <div className="px-6 py-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">Что слушаете?</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Выберите от {COLD_START_INTEREST_MIN} до {COLD_START_INTEREST_MAX} интересов — так «Моя волна» соберётся до первых лайков. Интересы хранятся только на этом компьютере и не отправляются в SoundCloud.
              </p>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-500">Жанры</span>
                <span className="text-[10px] text-zinc-600 tabular-nums">Выбрано: {selected.length}/{COLD_START_INTEREST_MAX}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">{genreInterests.map((i) => renderInterestChip(i.id, i.label))}</div>
            </div>
            <div>
              <div className="mb-1.5 text-[10px] uppercase tracking-wider text-zinc-500">Настроение</div>
              <div className="flex flex-wrap gap-1.5">{moodInterests.map((i) => renderInterestChip(i.id, i.label))}</div>
            </div>
            <div className="flex items-center justify-between pt-1">
              <button type="button" onClick={() => setStep(2)} className="h-9 px-3 text-xs text-zinc-500 hover:text-zinc-200 cursor-pointer">Назад</button>
              <div className="flex items-center gap-2">
                <button type="button" disabled={savingInterests} onClick={() => void finish(null)} className="h-9 px-3 text-xs text-zinc-500 hover:text-zinc-200 disabled:opacity-40 cursor-pointer">Пропустить</button>
                <button
                  type="button"
                  disabled={!canSaveInterests || savingInterests}
                  onClick={() => { setSavingInterests(true); void finish(selected).finally(() => setSavingInterests(false)); }}
                  className="h-9 px-4 rounded-xl bg-[var(--wc-accent,#ff5500)] hover:brightness-110 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
                >
                  {savingInterests ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  Готово
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
