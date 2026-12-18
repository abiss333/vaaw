import { ChromeBridgePanel } from './ChromeBridgePanel';
import React, { useState } from 'react';
import {
  Mail,
  KeyRound,
  LogOut,
  Shield,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { LoginProvider } from '../../shared/auth';
import type { ScAuthState } from '../../shared/types';
import { getHighResArtwork } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { AppLogo } from './AppLogo';
import { useEscapeKey } from '../hooks/useEscapeKey';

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
}) => {
  // Esc закрывает модалку авторизации (как клик по фону/крестик)
  useEscapeKey(onClose, open);
  const [tokenInput, setTokenInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <div className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
      <div className="app-dialog w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl wc-accent-soft-bg border wc-accent-border flex items-center justify-center">
              <User className="w-4 h-4 wc-accent-light" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Аккаунт SoundCloud</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {isElectron && <ChromeBridgePanel />}
          {authState.isAuthenticated && authState.user ? (
            <div className="space-y-4">
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] border border-white/[0.08]">
                <ArtworkImage
                  src={getHighResArtwork(authState.user.avatar_url)}
                  alt=""
                  fallbackText={authState.user.username}
                  className="w-14 h-14 rounded-full border border-white/10"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-base font-semibold text-white truncate">
                    {authState.user.username}
                  </div>
                  <div className="text-xs text-zinc-400 mt-0.5">
                    {authState.user.followers_count} подписчиков · {authState.likedTrackIds.length} лайков
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void onLogout().then(onClose)}
                className="w-full h-10 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-200 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <LogOut className="w-4 h-4" />
                Выйти из аккаунта
              </button>
            </div>
          ) : (
            <>
              {!isElectron && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
                  Сейчас открыто браузерное превью. Реальная авторизация SoundCloud и встроенный прокси работают при запуске десктоп-приложения Windows (Electron).
                </div>
              )}

              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <AppLogo size={44} className="w-11 h-11 rounded-xl shadow shrink-0" title="Driftune" />
                  <div>
                    <h3 className="text-xl font-semibold text-white">Добро пожаловать в Driftune</h3>
                    <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">Выбери способ входа. Аккаунт подключится автоматически — копировать токены не нужно.</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {([
                    { id: 'google', label: 'Google', glyph: 'G', color: '#8ab4f8' },
                    { id: 'apple', label: 'Apple', glyph: '●', color: '#f4f4f5' },
                    { id: 'facebook', label: 'Facebook', glyph: 'f', color: '#74a8ff' },
                    { id: 'email', label: 'Почта', glyph: '@', color: '#ff914d' },
                  ] as const).map(method => <button key={method.id} type="button" disabled={busy || !isElectron} onClick={() => void handleWindowLogin(method.id)} className="h-12 rounded-xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-sm font-medium flex items-center justify-center gap-3 transition disabled:opacity-40">
                    <span style={{ color: method.color }} className="text-xl font-bold">{method.glyph}</span>{method.label}
                  </button>)}
                </div>
                <button type="button" disabled={busy || !isElectron} onClick={() => void handleWindowLogin()} className="w-full h-11 rounded-xl wc-accent-btn text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40"><Mail className="w-4 h-4" />{busy ? 'Ожидание завершения входа…' : 'Открыть окно входа'}</button>
                <p className="text-[11px] text-[color:var(--text-muted)] leading-relaxed">Пароль и подтверждения — только на официальных страницах SoundCloud и выбранного сервиса. Используется прокси Driftune. Google может ограничить вход из встроенных браузеров.</p>
              </div>

              <details className="rounded-xl border border-white/[0.07] p-3">
                <summary className="text-[11px] text-[color:var(--text-muted)] cursor-pointer">Технический резервный способ</summary>
              <form onSubmit={handleTokenLogin} className="space-y-3">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300 mb-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-zinc-400" />
                    Вход через cookie <code className="text-zinc-200">oauth_token</code>
                  </label>
                  <input
                    type="password"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="2-295124-123456789-xxxxxxxxxxxxxx"
                    className="w-full h-9 px-3 rounded-xl bg-black/45 border border-white/10 text-xs font-mono text-white placeholder:text-[color:var(--text-muted)] wc-accent-focus outline-none"
                  />
                  <p className="text-[11px] text-[color:var(--text-muted)] mt-1.5 leading-relaxed">
                    Только для диагностики. Для обычного входа используй кнопки выше.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={busy || !tokenInput.trim()}
                  className="w-full h-9 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] border border-white/10 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-40"
                >
                  Подключить токен
                </button>
              </form>

              </details>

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
                  Настроить прокси
                </button>

                <button
                  type="button"
                  onClick={() => void onToggleDemoMode(!authState.isDemoMode).then(onClose)}
                  className="h-9 px-3 rounded-xl wc-accent-soft-bg hover:brightness-110 border wc-accent-border text-xs font-medium wc-accent-light flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {authState.isDemoMode ? 'Остаться в Демо' : 'Включить Демо-режим'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
