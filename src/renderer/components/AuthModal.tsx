import { ChromeBridgePanel } from './ChromeBridgePanel';
import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  Shield,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { LoginProvider } from '../../shared/auth';
import { runConnectionCheck } from '../../shared/connectionCheck';
import type { NetworkDiagnostics, ScAuthState } from '../../shared/types';
import { getHighResArtwork } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { AppLogo } from './AppLogo';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';

interface AuthModalProps {
  open: boolean;
  isElectron: boolean;
  authState: ScAuthState;
  onClose: () => void;
  onOpenLoginWindow: (provider?: LoginProvider) => Promise<void>;
  onLoginWithToken: (token: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onToggleDemoMode: (enabled: boolean) => Promise<void>;
  onOpenNetwork: () => void;
  onRunDiagnostics: () => Promise<NetworkDiagnostics>;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  isElectron,
  authState,
  onClose,
  onOpenLoginWindow,
  onLoginWithToken,
  onLogout,
  onToggleDemoMode,
  onOpenNetwork,
  onRunDiagnostics,
}) => {
  // Esc закрывает модалку авторизации (как клик по фону/крестик)
  useEscapeKey(onClose, open);
  const [tokenInput, setTokenInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Сначала связь: пока SoundCloud недоступен, вход не предлагаем.
  const [connState, setConnState] = useState<'checking' | 'available' | 'unavailable' | 'timeout' | 'skipped'>('checking');
  const [connError, setConnError] = useState<string | undefined>(undefined);
  const connSeq = useRef(0);

  const runCheck = async () => {
    const seq = ++connSeq.current;
    setConnState('checking');
    setConnError(undefined);
    const outcome = await runConnectionCheck(onRunDiagnostics);
    if (seq !== connSeq.current) return;
    if (outcome.state === 'available') setConnState('available');
    else if (outcome.state === 'timeout') setConnState('timeout');
    else {
      setConnState('unavailable');
      setConnError(outcome.diagnostics?.error ?? outcome.error);
    }
  };

  useEffect(() => {
    if (open && !authState.isAuthenticated) void runCheck();
    // Проверка запускается при открытии окна входа для гостя.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, authState.isAuthenticated]);

  if (!open) return null;

  const handleWindowLogin = async (provider?: LoginProvider) => {
    setError(null);
    setBusy(true);
    try {
      await onOpenLoginWindow(provider);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleTokenLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onLoginWithToken(tokenInput);
      setTokenInput('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-backdrop fixed inset-0 z-[200] bg-black/75 wc-glass flex items-center justify-center p-4">
      <div className="app-dialog w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] shadow-2xl">
        <div className="shrink-0 px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl wc-accent-soft-bg border wc-accent-border flex items-center justify-center">
              <User className="w-4 h-4 wc-accent-light" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">{t('main.authTitle')}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto min-h-0 p-6 space-y-5">
          {isElectron && <ChromeBridgePanel />}
          {authState.isAuthenticated && authState.user ? (
            <div className="space-y-4">
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] border border-white/[0.08]">
                <ArtworkImage
                  src={getHighResArtwork(authState.user.avatar_url, 300)}
                  alt=""
                  fallbackText={authState.user.username}
                  className="w-14 h-14 rounded-full border border-white/10"
                />
                <div className="min-w-0 flex-1">
                  <Tooltip label={authState.user.username} className="w-full min-w-0"><div className="text-base font-semibold text-white truncate">
                    {authState.user.username}
                  </div></Tooltip>
                  <div className="text-xs text-zinc-400 mt-0.5">
                    {authState.user.followers_count} {t('profile.followersWord')} · {authState.likedTrackIds.length} {t('player.nowPlayingLikesWord')}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void onLogout().then(onClose)}
                className="w-full h-10 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-200 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <LogOut className="w-4 h-4" />
                {t('main.authSignOut')}
              </button>
            </div>
          ) : (
            <>
              {!isElectron && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
                  {t('main.authBrowserPreviewWarning')}
                </div>
              )}

              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <AppLogo size={44} className="w-11 h-11 rounded-xl shadow shrink-0" title="Driftune" />
                  <div>
                    <h3 className="text-xl font-semibold text-white">{t('main.authWelcome')}</h3>
                    <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">{t('main.authChooseLogin')}</p>
                  </div>
                </div>

                {connState === 'checking' && (
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.04] border border-white/10" role="status">
                    <Loader2 className="w-5 h-5 animate-spin shrink-0 wc-accent-light" />
                    <p className="text-xs text-zinc-300">{t('main.authConnectionChecking')}</p>
                  </div>
                )}

                {(connState === 'unavailable' || connState === 'timeout') && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 space-y-2.5">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                      <p className="text-xs font-semibold text-rose-200">{t('main.authConnectionFailedTitle')}</p>
                    </div>
                    <p className="text-[11px] leading-relaxed text-rose-100/80">
                      {connState === 'timeout' ? t('main.authConnectionTimeout') : t('main.authConnectionFailedBody')}
                    </p>
                    {connState === 'unavailable' && connError && (
                      <p className="text-[11px] leading-relaxed text-rose-100/60">{connError}</p>
                    )}
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runCheck()}
                        className="h-9 px-3.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-semibold text-rose-100 flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        {t('main.authConnectionRecheck')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConnState('skipped')}
                        className="h-9 px-2 text-xs text-rose-100/70 hover:text-rose-50 underline underline-offset-2 cursor-pointer"
                      >
                        {t('main.authConnectionContinueWithoutCheck')}
                      </button>
                    </div>
                  </div>
                )}

                {(connState === 'available' || connState === 'skipped') && (
                  <>
                    <button type="button" disabled={busy || !isElectron} onClick={() => void handleWindowLogin('email')} className="w-full h-11 rounded-xl wc-accent-btn text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40"><Mail className="w-4 h-4" />{busy ? t('main.authBusy') : t('main.authEmailLabel')}</button>
                    <p className="text-[11px] text-[color:var(--text-muted)] leading-relaxed">{t('main.authGoogleEmailHint')}</p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {([
                        { id: 'apple', label: 'Apple', glyph: '●', color: '#f4f4f5' },
                        { id: 'facebook', label: 'Facebook', glyph: 'f', color: '#74a8ff' },
                      ] as const).map(method => <button key={method.id} type="button" disabled={busy || !isElectron} onClick={() => void handleWindowLogin(method.id)} className="h-11 rounded-xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-sm font-medium flex items-center justify-center gap-3 transition disabled:opacity-40">
                        <span style={{ color: method.color }} className="text-xl font-bold">{method.glyph}</span>{method.label}
                      </button>)}
                    </div>
                    <p className="text-[11px] text-[color:var(--text-muted)] leading-relaxed">{t('main.authLoginWindowHint')}</p>
                  </>
                )}
              </div>

              {(connState === 'available' || connState === 'skipped') && (
              <details className="rounded-xl border border-white/[0.07] p-3">
                <summary className="text-[11px] text-[color:var(--text-muted)] cursor-pointer">{t('main.authTechSummary')}</summary>
              <form onSubmit={handleTokenLogin} className="space-y-3">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300 mb-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-zinc-400" />
                    {t('main.authCookieLogin')} <code className="text-zinc-200">oauth_token</code>
                  </label>
                  <input
                    type="password"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="2-295124-123456789-xxxxxxxxxxxxxx"
                    className="w-full h-9 px-3 rounded-xl bg-black/45 border border-white/10 text-xs font-mono text-white placeholder:text-[color:var(--text-muted)] wc-accent-focus outline-none"
                  />
                  <p className="text-[11px] text-[color:var(--text-muted)] mt-1.5 leading-relaxed">
                    {t('main.authCookieHint')}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={busy || !tokenInput.trim()}
                  className="w-full h-9 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] border border-white/10 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-40"
                >
                  {t('main.authConnectToken')}
                </button>
              </form>

              </details>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenNetwork();
                  }}
                  className="h-9 px-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-xs font-medium text-zinc-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5 text-emerald-400" />
                  {t('main.authOpenProxy')}
                </button>

                <button
                  type="button"
                  onClick={() => void onToggleDemoMode(!authState.isDemoMode).then(onClose)}
                  className="h-9 px-3 rounded-xl wc-accent-soft-bg hover:brightness-110 border wc-accent-border text-xs font-medium wc-accent-light flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {authState.isDemoMode ? t('main.authStayInDemo') : t('main.authEnableDemo')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
