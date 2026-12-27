import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  COLD_START_INTEREST_MAX,
  COLD_START_INTEREST_MIN,
} from '../../shared/coldStart';
import { WaveInterestsPicker } from './WaveInterestsPicker';
import { AppLogo } from './AppLogo';
import type { ImportProxyUrlResult, NetworkDiagnostics, ScAuthState } from '../../shared/types';
import { runConnectionCheck } from '../../shared/connectionCheck';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';

interface OnboardingWizardProps {
  open: boolean;
  isElectron: boolean;
  authState: ScAuthState;
  /** Есть лайки (аккаунт уже знает вкус) — шаг интересов пропускается автоматически. */
  hasLikes: boolean;
  onOpenLoginWindow: () => Promise<void>;
  /** Проверка доступности SoundCloud существующей сетевой диагностикой. */
  onRunDiagnostics: () => Promise<NetworkDiagnostics>;
  /** Импорт ссылки/подписки (тот же IPC, что в настройках сети). */
  onImportProxy: (urlOrText: string) => Promise<ImportProxyUrlResult>;
  /** Применить импортированные профили (мердж в настройки + сохранение + применение). */
  onApplyProxyProfiles: (res: ImportProxyUrlResult, target: string) => Promise<void>;
  /** Завершить мастер: interests — выбранные id (или null, если пропущены). */
  onFinish: (interests: string[] | null) => Promise<void>;
}

const INSECURE_PATTERN = /(?:^|[?&#])(allowInsecure|insecure)=1(?:&|#|$)|allowInsecure%3D1/i;

type ConnectionState = 'checking' | 'available' | 'unavailable' | 'timeout';

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  open,
  isElectron,
  authState,
  hasLikes,
  onOpenLoginWindow,
  onRunDiagnostics,
  onImportProxy,
  onApplyProxyProfiles,
  onFinish,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [closing, setClosing] = useState(false);
  const checkSeq = useRef(0);

  // Шаг 1 — связь с SoundCloud
  const [connState, setConnState] = useState<ConnectionState>('checking');
  const [connError, setConnError] = useState<string | undefined>(undefined);
  const [proxyInput, setProxyInput] = useState('');
  const [proxyBusy, setProxyBusy] = useState(false);
  const [proxyMessage, setProxyMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [pendingInsecure, setPendingInsecure] = useState<{
    res: ImportProxyUrlResult;
    target: string;
  } | null>(null);
  const [insecureAccepted, setInsecureAccepted] = useState(false);

  // Шаг 2 — вход
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const isSignedIn = authState.isAuthenticated || authState.isDemoMode;

  // Шаг 3 — интересы
  const [selected, setSelected] = useState<string[]>([]);
  const [selectedMoods, setSelectedMoods] = useState<string[]>([]);
  const [savingInterests, setSavingInterests] = useState(false);

  const runCheck = async () => {
    const seq = ++checkSeq.current;
    setConnState('checking');
    setConnError(undefined);
    const outcome = await runConnectionCheck(onRunDiagnostics);
    if (seq !== checkSeq.current) return;
    if (outcome.state === 'available') {
      setConnState('available');
    } else if (outcome.state === 'timeout') {
      setConnState('timeout');
    } else {
      setConnState('unavailable');
      setConnError(outcome.diagnostics?.error ?? outcome.error);
    }
  };

  useEffect(() => {
    if (open) {
      setStep(1);
      setConnState('checking');
      setConnError(undefined);
      setAuthError(null);
      setProxyInput('');
      setProxyMessage(null);
      setPendingInsecure(null);
      setInsecureAccepted(false);
      setSelected([]);
      setSelectedMoods([]);
      setClosing(false);
      void runCheck();
    }
    // runCheck намеренно не в зависимостях: проверка запускается при открытии мастера.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const totalSelected = selected.length + selectedMoods.length;

  const finish = async (interests: string[] | null) => {
    if (closing) return;
    setClosing(true);
    try {
      await onFinish(interests);
    } finally {
      setClosing(false);
    }
  };

  const goNextFromConnection = () => {
    // Аккаунт с лайками уже знает вкус — последний шаг не показываем.
    if (hasLikes) {
      void finish(null);
      return;
    }
    setStep(2);
  };

  const goNextFromLogin = () => {
    if (hasLikes) {
      void finish(null);
      return;
    }
    setStep(3);
  };

  const afterProxyApplied = async (message: { text: string }) => {
    setProxyInput('');
    setProxyMessage(message);
    // Успех показываем только по результату повторной проверки, не по факту импорта.
    await runCheck();
  };

  const connectProxy = async () => {
    const target = proxyInput.trim();
    if (!target || proxyBusy) return;
    setProxyBusy(true);
    setProxyMessage(null);
    try {
      const res = await onImportProxy(target);
      if (!res.profiles?.length) throw new Error(t('onboarding.wizardSubscriptionEmpty'));
      if (res.profiles.some((p) => INSECURE_PATTERN.test(p.uri || ''))) {
        // allowInsecure: никакого молчаливого применения — ждём явного согласия.
        setPendingInsecure({ res, target });
        setInsecureAccepted(false);
        return;
      }
      await onApplyProxyProfiles(res, target);
      await afterProxyApplied({ text: t('onboarding.wizardConnectedCount', { count: res.importedCount }) });
    } catch (err) {
      setProxyMessage({ text: err instanceof Error ? err.message : t('onboarding.wizardConnectFailed'), isError: true });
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
      await afterProxyApplied({ text: t('onboarding.wizardConnectedInsecureCount', { count: res.importedCount }) });
    } catch (err) {
      setProxyMessage({ text: err instanceof Error ? err.message : t('onboarding.wizardConnectFailed'), isError: true });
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
      setAuthError(err instanceof Error ? err.message : t('onboarding.wizardLoginWindowFailed'));
    } finally {
      setAuthBusy(false);
    }
  };

  const canSaveInterests = totalSelected >= COLD_START_INTEREST_MIN && totalSelected <= COLD_START_INTEREST_MAX;
  const checking = connState === 'checking';
  const available = connState === 'available';

  return (
    <div className="app-backdrop fixed inset-0 z-[220] bg-black/75 wc-glass flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={t('onboarding.wizardAria')}>
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden rounded-3xl border border-white/12 bg-[var(--bg-elevated)] shadow-2xl">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-6 pt-5 pb-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-3">
            <AppLogo size={36} className="w-9 h-9 rounded-2xl shadow" title="Driftune" />
            <div>
              <h1 className="text-sm font-bold text-white">{t('onboarding.wizardWelcomeTitle')}</h1>
              <p className="text-[11px] text-zinc-400">{t('onboarding.wizardWelcomeSub')}</p>
            </div>
          </div>
          <Tooltip label={t('onboarding.skipAll')}><button
            type="button"
            onClick={() => void finish(null)}
            aria-label={t('onboarding.skipAll')}

            className="p-2 rounded-lg text-[color:var(--text-muted)] hover:text-white hover:bg-white/5 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button></Tooltip>
        </div>

        {/* Step dots */}
        <div className="shrink-0 flex items-center gap-2 px-6 pt-4">
          {[1, 2, 3].map((n) => (
            <React.Fragment key={n}>
              <div
                className={`h-1.5 rounded-full transition-all ${
                  step === n ? 'w-8 bg-[var(--wc-accent,#ff5500)]' : step > n ? 'w-4 bg-[var(--wc-accent,#ff5500)]/70' : 'w-4 bg-white/10'
                }`}
              />
            </React.Fragment>
          ))}
          <span className="ml-auto text-[10px] uppercase tracking-wider text-[color:var(--text-muted)] tabular-nums">{t('onboarding.stepOf', { step })}</span>
        </div>

        <div className="flex-1 overflow-y-auto min-h-0">
        {/* Step 1: связь */}
        {step === 1 && (
          <div className="px-6 py-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">{t('onboarding.wizardStep1Title')}</h2>
              <p className="text-xs text-zinc-400 mt-1">
                {t('onboarding.wizardStep1Body')}
              </p>
            </div>

            {checking && (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.04] border border-white/10" role="status">
                <Loader2 className="w-5 h-5 animate-spin shrink-0 text-[color:var(--wc-accent,#ff5500)]" />
                <p className="text-xs text-zinc-300">{t('onboarding.wizardConnectionChecking')}</p>
              </div>
            )}

            {available && (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/25">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-emerald-200">{t('onboarding.wizardConnectionOk')}</p>
                  <p className="text-[11px] text-emerald-200/70 mt-0.5">{t('onboarding.wizardConnectionOkBody')}</p>
                </div>
              </div>
            )}

            {connState === 'unavailable' && (
              <div className="p-3 rounded-2xl bg-rose-500/[0.08] border border-rose-500/25 space-y-1.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                  <p className="text-xs font-semibold text-rose-200">{t('onboarding.wizardConnectionFailedTitle')}</p>
                </div>
                <p className="text-[11px] leading-relaxed text-rose-100/80">{t('onboarding.wizardConnectionFailedBody')}</p>
                {connError && <p className="text-[11px] leading-relaxed text-rose-100/60">{connError}</p>}
              </div>
            )}

            {connState === 'timeout' && (
              <div className="p-3 rounded-2xl bg-amber-500/[0.08] border border-amber-500/30">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <p className="text-[11px] leading-relaxed text-amber-100/90">{t('onboarding.wizardConnectionTimeout')}</p>
                </div>
              </div>
            )}

            {!checking && !available && (
              <>
                <div>
                  <p className="text-[11px] font-medium text-zinc-300 mb-2">{t('onboarding.wizardProxyHeading')}</p>
                  {pendingInsecure ? (
                    <div className="p-3 rounded-2xl bg-amber-500/[0.08] border border-amber-500/30 space-y-2.5">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                        <p className="text-[11px] leading-relaxed text-amber-100/90">
                          {t('onboarding.wizardInsecurePre')}<code className="text-amber-100">allowInsecure</code>{t('onboarding.wizardInsecurePost')}
                        </p>
                      </div>
                      <label className="flex items-center gap-2 text-[11px] text-amber-100/80 cursor-pointer select-none">
                        <input type="checkbox" checked={insecureAccepted} onChange={(e) => setInsecureAccepted(e.target.checked)} />
                        {t('onboarding.wizardInsecureAccept')}
                      </label>
                      <div className="flex items-center justify-end gap-2">
                        <button type="button" onClick={() => setPendingInsecure(null)} className="h-8 px-3 rounded-xl bg-black/40 border border-white/10 text-[11px] text-zinc-200 cursor-pointer">{t('network.doNotUse')}</button>
                        <button type="button" disabled={!insecureAccepted || proxyBusy} onClick={() => void confirmInsecure()} className="h-8 px-3 rounded-xl bg-amber-500/85 hover:bg-amber-500 disabled:opacity-40 text-[11px] font-semibold text-black cursor-pointer">{t('network.useAnyway')}</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <textarea
                        rows={3}
                        value={proxyInput}
                        onChange={(e) => setProxyInput(e.target.value)}
                        placeholder={t('network.importPlaceholder')}
                        className="w-full p-3 rounded-2xl bg-black/45 border border-white/10 text-xs font-mono text-white placeholder:text-[color:var(--text-muted)] outline-none focus:border-emerald-500/50 resize-none"
                      />
                      <button
                        type="button"
                        disabled={proxyBusy || !proxyInput.trim()}
                        onClick={() => void connectProxy()}
                        className="mt-2 h-10 w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {proxyBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
                        {t('onboarding.wizardConnect')}
                      </button>
                    </>
                  )}
                  {proxyMessage && (
                    <p className={`mt-2 text-[11px] ${proxyMessage.isError ? 'text-rose-300' : 'text-emerald-300'}`}>{proxyMessage.text}</p>
                  )}
                </div>
              </>
            )}

            {!checking && (
              <div className="flex items-center justify-between pt-1">
                {available ? (
                  <span className="text-[10px] text-[color:var(--text-muted)]">{t('onboarding.wizardConnectionOkBody')}</span>
                ) : (
                  <button type="button" onClick={goNextFromConnection} className="h-9 px-2 text-xs text-[color:var(--text-muted)] hover:text-zinc-200 cursor-pointer underline underline-offset-2">
                    {t('onboarding.wizardContinueWithoutCheck')}
                  </button>
                )}
                <div className="flex items-center gap-2">
                  {!available && (
                    <button
                      type="button"
                      disabled={proxyBusy}
                      onClick={() => void runCheck()}
                      className="h-9 px-4 rounded-xl bg-white/[0.06] hover:bg-[color-mix(in_srgb,var(--wc-accent)_17%,transparent)] border border-white/10 text-xs font-semibold text-zinc-100 flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {t('onboarding.wizardRecheck')}
                    </button>
                  )}
                  {available && (
                    <button type="button" onClick={goNextFromConnection} className="h-9 px-4 rounded-xl bg-[var(--wc-accent,#ff5500)] hover:brightness-110 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer">
                      {t('onboarding.wizardContinue')}
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 2: вход */}
        {step === 2 && (
          <div className="px-6 py-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">{t('onboarding.wizardStep2Title')}</h2>
              <p className="text-xs text-zinc-400 mt-1">
                {t('onboarding.wizardStep2Body')}
              </p>
            </div>
            {isSignedIn ? (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/25">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <div className="text-xs text-emerald-200">
                  {t('onboarding.wizardSignedInAs')} <span className="font-semibold">{authState.user?.username || t('diagnostics.sessionDemo')}</span>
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
                  {isElectron ? t('onboarding.wizardSignIn') : t('onboarding.wizardSignInInApp')}
                </button>
                <p className="text-[11px] leading-relaxed text-[color:var(--text-muted)]">{t('onboarding.wizardGoogleEmailHint')}</p>
                {authError && <p className="text-[11px] text-rose-300">{authError}</p>}
              </>
            )}
            <div className="flex items-center justify-between pt-1">
              <button type="button" onClick={() => setStep(1)} className="h-9 px-3 text-xs text-[color:var(--text-muted)] hover:text-zinc-200 cursor-pointer">{t('onboarding.wizardBack')}</button>
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-[10px] text-[color:var(--text-muted)]">{t('onboarding.wizardNoAccountNote')}</span>
                <button
                  type="button"
                  onClick={goNextFromLogin}
                  className="h-9 px-4 rounded-xl bg-white/[0.06] hover:bg-[color-mix(in_srgb,var(--wc-accent)_17%,transparent)] border border-white/10 text-xs font-semibold text-zinc-100 cursor-pointer"
                >
                  {isSignedIn ? t('onboarding.wizardContinue') : t('onboarding.wizardSkipSignIn')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: интересы (холодный старт волны) */}
        {step === 3 && (
          <div className="px-6 py-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">{t('onboarding.wizardStep3Title')}</h2>
              <p className="text-xs text-zinc-400 mt-1">
                {t('onboarding.wizardStep3Body', { min: COLD_START_INTEREST_MIN, max: COLD_START_INTEREST_MAX })}
              </p>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] uppercase tracking-wider text-[color:var(--text-muted)]">{t('onboarding.wizardGenresMoods')}</span>
                <span className="text-[10px] text-[color:var(--text-muted)] tabular-nums">{t('onboarding.wizardSelectedCount', { total: totalSelected, max: COLD_START_INTEREST_MAX })}</span>
              </div>
              <WaveInterestsPicker
                genres={selected}
                moods={selectedMoods}
                onChange={(next) => {
                  const nextTotal = next.genres.length + next.moods.length;
                  if (nextTotal <= COLD_START_INTEREST_MAX) {
                    setSelected(next.genres);
                    setSelectedMoods(next.moods);
                  }
                }}
              />
            </div>
            <div className="flex items-center justify-between pt-1">
              <button type="button" onClick={() => setStep(2)} className="h-9 px-3 text-xs text-[color:var(--text-muted)] hover:text-zinc-200 cursor-pointer">{t('onboarding.wizardBack')}</button>
              <div className="flex items-center gap-2">
                <button type="button" disabled={savingInterests} onClick={() => void finish(null)} className="h-9 px-3 text-xs text-[color:var(--text-muted)] hover:text-zinc-200 disabled:opacity-40 cursor-pointer">{t('onboarding.wizardSkip')}</button>
                <button
                  type="button"
                  disabled={!canSaveInterests || savingInterests}
                  onClick={() => { setSavingInterests(true); void finish([...selected, ...selectedMoods]).finally(() => setSavingInterests(false)); }}
                  className="h-9 px-4 rounded-xl bg-[var(--wc-accent,#ff5500)] hover:brightness-110 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
                >
                  {savingInterests ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {t('onboarding.wizardDone')}
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
