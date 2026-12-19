import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Toggle } from './Toggle';
import {
  AudioWaveform,
  CheckCircle2,
  Loader2,
  Clock,
  Compass,
  Heart,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  User,
  Volume2,
  Info,
  Keyboard,
} from 'lucide-react';
import type {
  AppSettings,
  ConnectionStatus,
  NetworkDiagnostics,
  ScAuthState,
  ImportProxyUrlResult,
} from '../../shared/types';
import { humanizeUpdateError, type UpdateInstallState, type UpdateStatus } from '../../shared/update';
import { getHighResArtwork } from '../utils/format';
import { getBridge } from '../services/bridge';
import { NetworkSettingsPanel } from './NetworkSettingsPanel';
import { DiagnosticsCard } from './DiagnosticsCard';
import { AppLogo } from './AppLogo';
import { version as appVersion } from '../../../package.json';
import { ArtworkImage } from './ArtworkImage';
import { CustomizationModal } from './CustomizationModal';
import type { UiCustomizationSettings } from '../../shared/customization';
import { normalizeUiCustomization } from '../../shared/customization';
import { normalizeCrossfadeSec } from '../../shared/crossfade';
import { Download, Upload } from 'lucide-react';
import {
  acceleratorFromKeyboardEvent,
  formatAcceleratorForDisplay,
  resolveShortcutBindings,
  validateNewShortcut,
  SHORTCUT_ACTIONS,
  SHORTCUT_ACTION_LABELS,
  SHORTCUT_ACTION_DESCRIPTIONS,
  DEFAULT_SHORTCUT_BINDINGS,
  type MediaShortcutAction,
  type ShortcutRegistrationStatus,
} from '../../shared/shortcuts';
import { hasWhatsNewContent } from '../services/whatsNew';
import { LanguageCard } from '../i18n/LanguageCard';

export type ImmersiveSettingsSection = 'account' | 'playback' | 'appearance' | 'network' | 'about';
export type ImmersiveNavTarget = 'wave' | 'feed' | 'likes' | 'history' | 'settings';

export interface ImmersiveSettingsProps {
  settings: AppSettings;
  /** Текущий язык интерфейса (undefined/«auto» = автоматически). */
  language?: string;
  /** Сменить язык: сохраняет настройку и применяет сразу. */
  onLanguageChange?: (language: string) => void | Promise<void>;
  connectionStatus: ConnectionStatus | null;
  authState: ScAuthState;
  onSaveAndApply: (next: AppSettings) => Promise<void>;
  onRunDiagnostics: () => Promise<NetworkDiagnostics>;
  onImportFromUrl: (urlOrText: string) => Promise<ImportProxyUrlResult>;
  onOpenAuthModal: () => void;
  onOpenMyProfile: () => void;
  /** Оформление (студия кастомизации) — рендерится прямо в «Внешнем виде», без отдельных окон. */
  uiCustomization: UiCustomizationSettings;
  onUiCustomizationChange: (next: UiCustomizationSettings) => void;
  /** Раздел, который открыть при монтировании/смене (шестерёнка в шапке → сеть и прокси). */
  initialSection?: ImmersiveSettingsSection;
  /** Идёт запись оформления на диск (IPC) — плашку «сохранено» не показываем до завершения. */
  uiSaving?: boolean;
  onNavigate: (target: ImmersiveNavTarget) => void;
  updateInstall?: UpdateInstallState | null;
  onInstallUpdate?: () => void;
  /** Текст песни рядом с большим плеером (управляется снаружи, когда передано). */
  lyricsPanelEnabled?: boolean;
  onToggleLyricsPanel?: (v: boolean) => void;
  /** «Пройти настройку заново» — мастер первого запуска. */
  onRerunOnboarding?: () => void;
  /** «Сообщить о проблеме» — копирует санитизированный лог в буфер. */
  onReportProblem?: () => void;
  /** «Что нового» в «О приложении» — повторное открытие заметок текущей версии. */
  onOpenWhatsNew?: () => void;
}

const SECTIONS: Array<{ id: ImmersiveSettingsSection; label: string }> = [
  { id: 'account', label: 'Аккаунт' },
  { id: 'playback', label: 'Воспроизведение' },
  { id: 'appearance', label: 'Внешний вид' },
  { id: 'network', label: 'Сеть и прокси' },
  { id: 'about', label: 'О приложении' },
];

const RAIL: Array<{ id: ImmersiveNavTarget; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'wave', label: 'Моя волна', Icon: AudioWaveform },
  { id: 'feed', label: 'Лента', Icon: Compass },
  { id: 'likes', label: 'Мои лайки', Icon: Heart },
  { id: 'history', label: 'История', Icon: Clock },
  { id: 'settings', label: 'Настройки', Icon: SlidersHorizontal },
];

const readLocal = (key: string, fallback: string): string => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
const writeLocal = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* no-op */
  }
};

export const Card: React.FC<{ title: string; Icon: React.ComponentType<{ className?: string }>; accent: string; aside?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  Icon,
  accent,
  aside,
  children,
}) => (
  <section className="rounded-2xl border border-white/[0.06] bg-[var(--bg-elevated)] overflow-hidden">
    <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/[0.06]">
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
          style={{ background: `color-mix(in srgb, ${accent} 16%, transparent)`, color: accent }}
        >
          <Icon className="w-4 h-4" />
        </span>
        <h2 className="text-[15px] font-bold text-zinc-100 truncate">{title}</h2>
      </div>
      {aside ? <div className="shrink-0">{aside}</div> : null}
    </div>
    <div className="divide-y divide-white/[0.05]">{children}</div>
  </section>
);

const Row: React.FC<{ title: string; sub?: string; children: React.ReactNode }> = ({ title, sub, children }) => (
  <div className="flex items-center justify-between gap-6 px-5 py-4">
    <div className="min-w-0">
      <p className="text-[13px] font-semibold text-zinc-100 leading-snug">{title}</p>
      {sub ? <p className="mt-0.5 text-[11px] leading-snug text-[color:var(--text-muted)]">{sub}</p> : null}
    </div>
    <div className="shrink-0 flex items-center gap-2">{children}</div>
  </div>
);

export const ImmersiveSettings: React.FC<ImmersiveSettingsProps> = ({
  settings,
  connectionStatus,
  authState,
  onSaveAndApply,
  onRunDiagnostics,
  onImportFromUrl,
  onOpenAuthModal,
  onOpenMyProfile,
  uiCustomization,
  onUiCustomizationChange,
  initialSection,
  uiSaving = false,
  onNavigate,
  updateInstall,
  onInstallUpdate,
  lyricsPanelEnabled,
  onToggleLyricsPanel,
  onRerunOnboarding,
  onReportProblem,
  onOpenWhatsNew,
  language,
  onLanguageChange,
}) => {
  const [section, setSection] = useState<ImmersiveSettingsSection>(initialSection ?? 'playback');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [lyricsPanelLocal, setLyricsPanelLocal] = useState<boolean>(() => readLocal('driftune-show-lyrics-panel', '1') !== '0');
  const lyricsPanel = lyricsPanelEnabled ?? lyricsPanelLocal;
  const setLyricsPanel = (v: boolean) => {
    if (onToggleLyricsPanel) onToggleLyricsPanel(v);
    else {
      setLyricsPanelLocal(v);
      writeLocal('driftune-show-lyrics-panel', v ? '1' : '0');
    }
  };
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [recordingAction, setRecordingAction] = useState<MediaShortcutAction | null>(null);
  const [shortcutError, setShortcutError] = useState<{ action: MediaShortcutAction; message: string } | null>(null);
  const [shortcutRegistration, setShortcutRegistration] = useState<ShortcutRegistrationStatus | null>(null);
  const recordBoxRef = useRef<HTMLDivElement | null>(null);
  const effectiveBindings = useMemo(() => resolveShortcutBindings(draft.shortcutBindings), [draft.shortcutBindings]);

  useEffect(() => {
    setDraft((current) => {
      if (JSON.stringify(current) === JSON.stringify(settings)) return settings;
      // Оформление изменилось в студии — переносим только `ui`, черновик формы не трогаем;
      // иначе любые незафиксированные правки в форме слов бы стерлись при сохранении студии.
      if (JSON.stringify(current.ui) !== JSON.stringify(settings.ui)) {
        return { ...current, ui: settings.ui };
      }
      return settings;
    });
  }, [settings]);

  useEffect(() => {
    if (initialSection) setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    let mounted = true;
    getBridge()
      .getShortcutRegistrationStatus()
      .then((status) => mounted && setShortcutRegistration(status))
      .catch(() => mounted && setShortcutRegistration(null));
    return () => {
      mounted = false;
    };
  }, [settings]);

  useEffect(() => {
    if (recordingAction) recordBoxRef.current?.focus();
  }, [recordingAction]);

  useEffect(() => {
    let mounted = true;
    getBridge()
      .getUpdateStatus()
      .then((status) => mounted && setUpdateStatus(status))
      .catch(() => undefined);
    const unsubscribe = getBridge().onUpdateAvailable((status) => setUpdateStatus(status));
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const apply = (next: AppSettings) => {
    setDraft(next);
    void onSaveAndApply(next);
  };

  // --- Горячие клавиши ---
  const handleRecordKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, action: MediaShortcutAction) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      setRecordingAction(null);
      setShortcutError(null);
      return;
    }
    if (event.key === 'Tab') {
      // Не запираем фокус внутри записи — Tab просто выходит из режима.
      setRecordingAction(null);
      setShortcutError(null);
      return;
    }
    event.preventDefault();
    const accel = acceleratorFromKeyboardEvent(event);
    if (!accel) return; // ждём клавишу, не являющуюся модификатором
    const result = validateNewShortcut(accel, effectiveBindings, action);
    if (!result.ok) {
      setShortcutError({ action, message: result.message });
      return;
    }
    setShortcutError(null);
    setRecordingAction(null);
    apply({ ...draft, shortcutBindings: { ...(draft.shortcutBindings ?? {}), [action]: result.accelerator } });
  };

  const resetShortcut = (action: MediaShortcutAction) => {
    const nextCustom = { ...(draft.shortcutBindings ?? {}) };
    delete nextCustom[action];
    setShortcutError(null);
    setRecordingAction((current) => (current === action ? null : current));
    apply({ ...draft, shortcutBindings: Object.keys(nextCustom).length > 0 ? nextCustom : undefined });
  };

  const accent = settings.ui?.accentColor || '#ff5500';
  const formDirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(settings), [draft, settings]);
  // Плашка «сохранено» честна и для оформления из студии: пока IPC пишет — не подтверждаем.
  const dirty = uiSaving || formDirty;
  const crossfade = Math.max(0, Math.min(12, Math.round(draft.crossfadeSec ?? 0)));

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    try {
      setUpdateStatus(await getBridge().checkForUpdates());
    } finally {
      setCheckingUpdate(false);
    }
  };

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [settingsTransferNote, setSettingsTransferNote] = useState<string | null>(null);

  // Экспорт: тема/оформление, прокси-профили (включая URI), медиа-хоткеи и основные параметры воспроизведения.
  // НЕ экспортируется: аккаунт и сессия, история/лайки, состояние волны, токены SoundCloud.
  // Файл содержит URI прокси (может включать пароли/ключи) — храните его как секрет.
  const exportSettings = (): void => {
    const payload = {
      app: 'driftune',
      kind: 'settings-export',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: {
        ui: draft.ui ?? settings.ui,
        volume: typeof draft.volume === 'number' ? draft.volume : settings.volume,
        crossfadeSec: draft.crossfadeSec ?? 0,
        audioQuality: draft.audioQuality ?? settings.audioQuality,
        profiles: draft.profiles ?? [],
        activeProfileId: draft.activeProfileId,
        autoConnectProxy: draft.autoConnectProxy,
        autoBypassGeoBlocked: draft.autoBypassGeoBlocked,
        useCloudflareDns: draft.useCloudflareDns,
        globalShortcuts: draft.globalShortcuts,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'driftune-settings.json';
    anchor.click();
    URL.revokeObjectURL(url);
    setSettingsTransferNote('Настройки выгружены в driftune-settings.json (содержит URI прокси — не публикуйте файл)');
  };

  const importSettings = async (file: File): Promise<void> => {
    try {
      const parsed = JSON.parse(await file.text()) as {
        app?: string;
        kind?: string;
        version?: number;
        settings?: {
          ui?: unknown;
          volume?: unknown;
          crossfadeSec?: unknown;
          audioQuality?: unknown;
          profiles?: unknown;
          activeProfileId?: unknown;
          autoConnectProxy?: unknown;
          autoBypassGeoBlocked?: unknown;
          useCloudflareDns?: unknown;
          globalShortcuts?: unknown;
        };
      };
      if (parsed?.app !== 'driftune' || parsed?.kind !== 'settings-export' || typeof parsed?.settings !== 'object') {
        setSettingsTransferNote('Файл не похож на настройки Driftune');
        return;
      }
      if (typeof parsed.version === 'number' && parsed.version > 1) {
        setSettingsTransferNote('Файл создан более новой версией Driftune');
        return;
      }
      const s = parsed.settings;
      const ui = normalizeUiCustomization(s?.ui as Parameters<typeof normalizeUiCustomization>[0]);
      const volumeRaw = s?.volume;
      const volume = typeof volumeRaw === 'number' && Number.isFinite(volumeRaw) ? Math.min(1, Math.max(0, volumeRaw)) : draft.volume;
      const crossfadeSec = normalizeCrossfadeSec(s?.crossfadeSec);
      const audioQuality = s?.audioQuality === 'hls' || s?.audioQuality === 'progressive' || s?.audioQuality === 'auto' ? s.audioQuality : draft.audioQuality;
      // Профили: только валидные записи с корректными полями; мусор отбрасываем
      const PROXY_MODES: ReadonlySet<string> = new Set(['direct', 'proxy', 'singbox-uri']);
      const cleanString = (value: unknown, max = 2048): string => (typeof value === 'string' ? value.slice(0, max) : '');
      const profiles = Array.isArray(s?.profiles)
        ? s.profiles
            .map((raw): AppSettings['profiles'][number] | null => {
              if (!raw || typeof raw !== 'object') return null;
              const p = raw as Record<string, unknown>;
              const mode = cleanString(p.mode, 32);
              const id = cleanString(p.id, 128);
              const uri = cleanString(p.uri);
              const proxyUrl = cleanString(p.proxyUrl);
              if (!PROXY_MODES.has(mode)) return null;
              if (mode === 'singbox-uri' && !uri) return null;
              if (!id) return null;
              const localPortRaw = p.localPort;
              const localPort = typeof localPortRaw === 'number' && Number.isFinite(localPortRaw) && localPortRaw > 0 && localPortRaw < 65536 ? Math.floor(localPortRaw) : 17890;
              return {
                id,
                name: cleanString(p.name, 128) || 'Импортированный профиль',
                mode: mode as AppSettings['profiles'][number]['mode'],
                uri,
                proxyUrl,
                localPort,
                ...(typeof p.subscriptionUrl === 'string' && p.subscriptionUrl.trim() ? { subscriptionUrl: cleanString(p.subscriptionUrl) } : {}),
              };
            })
            .filter((p): p is AppSettings['profiles'][number] => p !== null)
        : undefined;
      const nextProfiles = profiles ?? draft.profiles;
      const activeProfileIdRaw = cleanString(s?.activeProfileId, 128);
      const activeProfileId = activeProfileIdRaw && nextProfiles?.some((p) => p.id === activeProfileIdRaw)
        ? activeProfileIdRaw
        : nextProfiles?.[0]?.id ?? draft.activeProfileId;
      const boolOr = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
      await apply({
        ...draft,
        ui,
        volume: volume ?? draft.volume,
        crossfadeSec,
        audioQuality,
        profiles: nextProfiles,
        activeProfileId,
        autoConnectProxy: boolOr(s?.autoConnectProxy, draft.autoConnectProxy),
        autoBypassGeoBlocked: boolOr(s?.autoBypassGeoBlocked, draft.autoBypassGeoBlocked ?? false),
        useCloudflareDns: boolOr(s?.useCloudflareDns, draft.useCloudflareDns ?? false),
        globalShortcuts: boolOr(s?.globalShortcuts, draft.globalShortcuts),
      });
      setSettingsTransferNote('Настройки импортированы');
    } catch {
      setSettingsTransferNote('Не удалось прочитать файл настроек');
    }
  };

  const isSignedIn = authState.isAuthenticated || authState.isDemoMode;

  const railButton = (id: ImmersiveNavTarget, label: string, Icon: React.ComponentType<{ className?: string }>) => {
    const active = id === 'settings';
    return (
      <button
        key={id}
        type="button"
        onClick={() => onNavigate(id)}
        title={label}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        className="w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer"
        style={
          active
            ? { background: `color-mix(in srgb, ${accent} 20%, transparent)`, color: accent }
            : { color: 'var(--text-muted)' }
        }
      >
        <Icon className="w-5 h-5" />
      </button>
    );
  };

  return (
    <div className="h-full flex text-zinc-100 overflow-hidden" style={{ backgroundColor: 'var(--bg-base)' }}>
      {/* ===== Утилитарная рейка (иконки) ===== */}
      <nav aria-label="Разделы приложения" className="w-16 shrink-0 flex flex-col items-center py-4 gap-2 border-r border-white/[0.05]">
        {RAIL.map(({ id, label, Icon }) => railButton(id, label, Icon))}
      </nav>

      {/* ===== Список разделов настроек ===== */}
      <nav aria-label="Разделы настроек" className="w-56 shrink-0 hidden md:block border-r border-white/[0.05] p-4 space-y-1 overflow-y-auto">
        {SECTIONS.map(({ id, label }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              aria-current={active ? 'true' : undefined}
              className="w-full text-left px-4 py-2.5 rounded-xl text-[13px] font-semibold transition cursor-pointer"
              style={
                active
                  ? { background: `color-mix(in srgb, ${accent} 15%, transparent)`, color: `color-mix(in srgb, ${accent} 68%, white)` }
                  : { color: '#8e8e96' }
              }
            >
              {label}
            </button>
          );
        })}
      </nav>

      {/* ===== Контент ===== */}
      <div className="flex-1 min-w-0 overflow-y-auto">
        <div className={`w-full mx-auto px-6 lg:px-8 py-6 space-y-6 ${section === 'appearance' ? 'max-w-[1360px]' : 'max-w-4xl xl:max-w-5xl'}`}>
          {/* Шапка + пилюля сохранения */}
          <div className="flex items-end justify-between gap-4">
            <h1 className="text-[34px] leading-none font-black tracking-tight text-white">{section === 'appearance' ? 'Внешний вид' : 'Настройки'}</h1>
            <span
              className="inline-flex items-center gap-1.5 h-7 pl-2 pr-3 rounded-full text-[11px] font-semibold border"
              style={
                dirty
                  ? { color: 'var(--wc-warning)', borderColor: 'color-mix(in srgb, var(--wc-warning) 35%, transparent)', background: 'color-mix(in srgb, var(--wc-warning) 8%, transparent)' }
                  : { color: 'var(--wc-success)', borderColor: 'color-mix(in srgb, var(--wc-success) 35%, transparent)', background: 'color-mix(in srgb, var(--wc-success) 8%, transparent)' }
              }
            >
              {uiSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              {uiSaving ? 'Сохраняю оформление…' : dirty ? 'Есть несохранённые изменения' : 'Все изменения сохранены'}
            </span>
          </div>

          {/* Разделы (мобильная навигация чипами) */}
          <div className="md:hidden flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {SECTIONS.map(({ id, label }) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className="whitespace-nowrap h-8 px-3.5 rounded-full text-[12px] font-semibold border cursor-pointer"
                  style={active
                    ? { borderColor: accent, color: '#fff', background: `color-mix(in srgb, ${accent} 18%, transparent)` }
                    : { borderColor: 'rgba(255,255,255,0.09)', color: '#a1a1aa' }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* ===== Аккаунт ===== */}
          {section === 'account' && (
            <Card title="Аккаунт" Icon={User} accent={accent}>
              <Row
                title={isSignedIn ? authState.user?.username || 'Вы вошли в SoundCloud' : 'Вы не вошли в SoundCloud'}
                sub={authState.isDemoMode ? 'Демо-режим — показаны примеры треков' : isSignedIn ? 'SoundCloud · двусторонняя синхронизация' : 'Подключите аккаунт, чтобы открылась вся библиотека'}
              >
                {authState.user?.avatar_url ? (
                  <ArtworkImage src={getHighResArtwork(authState.user.avatar_url)} alt="" fallbackText={authState.user.username || 'D'} className="w-11 h-11 rounded-full border border-white/10" />
                ) : (
                  <span className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold text-white" style={{ background: `color-mix(in srgb, ${accent} 45%, #1c1917)` }}>
                    {(authState.user?.username || 'D')[0]?.toUpperCase()}
                  </span>
                )}
              </Row>
              <Row title="Профиль" sub="Любимые треки, подписчики и редактирование профиля">
                <button type="button" onClick={onOpenMyProfile} className="h-9 px-4 rounded-xl text-[12px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer">
                  Открыть профиль
                </button>
                <button type="button" onClick={onOpenAuthModal} className="h-9 px-4 rounded-xl text-[12px] font-semibold text-[#1a0d00] transition cursor-pointer hover:brightness-110" style={{ background: accent }}>
                  {isSignedIn ? 'Сменить аккаунт' : 'Войти'}
                </button>
              </Row>
              <Row
                title="Поддерживать сессию SoundCloud"
                sub="Эксперимент, по умолчанию выключен. Открывает скрытую страницу soundcloud.com при ошибке 401 и раз в 6 часов, чтобы подхватить обновлённый токен. Не гарантирует, что вход не слетит."
              >
                <Toggle
                  on={draft.keepSessionAlive === true}
                  onChange={(v) => apply({ ...draft, keepSessionAlive: v })}
                  label="Поддерживать сессию SoundCloud"
                  accent={accent}
                />
              </Row>
            </Card>
          )}

          {/* ===== Воспроизведение ===== */}
          {section === 'playback' && (
            <Card title="Воспроизведение" Icon={Volume2} accent={accent}>
              {/* Честность вместо заглушки: выбор качества не влияет на поток — клиент не управляет битрейтом */}
              <Row title="Качество звука" sub="Битрейт определяет SoundCloud: бесплатные треки до 128 кбит/с, клиент на поток не влияет">
                <span className="text-[12px] font-semibold text-zinc-400 whitespace-nowrap">Автоматически</span>
              </Row>
              <Row
                title="Плавный переход между треками"
                sub="Следующий трек начинается до конца предыдущего"
              >
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={1}
                  value={crossfade}
                  onChange={(e) => apply({ ...draft, crossfadeSec: Number(e.target.value) })}
                  aria-label="Длительность кроссфейда в секундах"
                  className="w-40 xl:w-48 cursor-pointer"
                  style={{ accentColor: accent }}
                />
                <span className="text-[12px] text-zinc-300 tabular-nums w-10 text-right">
                  {crossfade === 0 ? 'Выкл' : `${crossfade} с`}
                </span>
              </Row>
              <Row title="Выравнивание громкости" sub="Клиент не нормализует громкость — поток звучит так, как подготовлен на стороне SoundCloud">
                <span className="text-[12px] font-semibold text-zinc-400 whitespace-nowrap">Недоступно</span>
              </Row>
              <Row title="Тексты песен в большом плеере" sub="Показывать справа от обложки, когда текст найден">
                <Toggle
                  on={lyricsPanel}
                  onChange={setLyricsPanel}
                  label="Тексты песен в большом плеере"
                  accent={accent}
                />
              </Row>
              <Row title="Показывать трек в Discord" sub="Друзья видят, что вы слушаете">
                <Toggle
                  on={draft.discordActivityEnabled !== false}
                  onChange={(v) => apply({ ...draft, discordActivityEnabled: v })}
                  label="Показывать трек в Discord"
                  accent={accent}
                />
              </Row>
              <Row
                title="Запоминать очередь и позицию"
                sub="После перезапуска нижний плеер откроется с треком на паузе на том же месте; музыка сама не начнётся"
              >
                <Toggle
                  on={draft.rememberPlayerState !== false}
                  onChange={(v) => apply({ ...draft, rememberPlayerState: v })}
                  label="Запоминать очередь и позицию"
                  accent={accent}
                />
              </Row>
            </Card>
          )}

          {/* ===== Горячие клавиши (глобальные) ===== */}
          {section === 'playback' && (
            <Card title="Горячие клавиши" Icon={Keyboard} accent={accent}>
              {SHORTCUT_ACTIONS.map((action) => {
                const label = SHORTCUT_ACTION_LABELS[action];
                const bindings = effectiveBindings;
                const accel = bindings[action];
                const isCustom = Boolean(draft.shortcutBindings?.[action]);
                const isRecording = recordingAction === action;
                const conflict = shortcutRegistration?.[action] === 'conflict';
                const error = shortcutError?.action === action ? shortcutError.message : null;
                return (
                  <div key={action} className="px-5 py-4">
                    <div className="flex items-center justify-between gap-6">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-zinc-100 leading-snug">{label}</p>
                        <p className="mt-0.5 text-[11px] leading-snug text-[color:var(--text-muted)]">{SHORTCUT_ACTION_DESCRIPTIONS[action]}</p>
                      </div>
                      <div className="shrink-0 flex items-center gap-2 flex-wrap justify-end">
                        {isRecording ? (
                          <div
                            ref={recordBoxRef}
                            tabIndex={0}
                            role="group"
                            aria-label={`Запись сочетания для действия «${label}». Нажмите новое сочетание; Esc — отмена`}
                            onKeyDown={(event) => handleRecordKeyDown(event, action)}
                            className="h-9 px-3 inline-flex items-center gap-2 rounded-xl border border-dashed border-[color:var(--wc-accent)] text-[12px] font-semibold text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-[var(--wc-accent)] whitespace-nowrap"
                          >
                            Нажмите сочетание…
                            <kbd className="text-[10px] font-semibold text-zinc-400 border border-white/10 rounded px-1.5 py-0.5">Esc</kbd>
                          </div>
                        ) : (
                          <kbd
                            className="h-9 px-3 inline-flex items-center rounded-xl border border-white/10 bg-white/[0.04] text-[11px] font-semibold text-zinc-200 tabular-nums whitespace-nowrap"
                          >
                            {formatAcceleratorForDisplay(accel)}
                          </kbd>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setShortcutError(null);
                            setRecordingAction((current) => (current === action ? null : action));
                          }}
                          aria-pressed={isRecording}
                          aria-label={isRecording ? `Отменить запись сочетания для «${label}»` : `Изменить сочетание для «${label}»`}
                          className="h-9 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer"
                        >
                          {isRecording ? 'Отменить' : 'Изменить'}
                        </button>
                        <button
                          type="button"
                          onClick={() => resetShortcut(action)}
                          disabled={!isCustom}
                          aria-label={`Сбросить к стандартному — сочетание для «${label}» (${formatAcceleratorForDisplay(DEFAULT_SHORTCUT_BINDINGS[action])})`}
                          className="h-9 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer disabled:opacity-40 disabled:cursor-default"
                        >
                          Сбросить к стандартному
                        </button>
                      </div>
                    </div>
                    {conflict && (
                      <p role="alert" className="mt-2 text-[11px] leading-snug text-amber-300/95">
                        Занято другой программой — сочетание не действует, пока оно занято. Выберите другое.
                      </p>
                    )}
                    {error && (
                      <p role="alert" className="mt-2 text-[11px] leading-snug text-red-300/95">
                        {error}
                      </p>
                    )}
                  </div>
                );
              })}
              <div className="px-5 py-3 text-[11px] leading-snug text-[color:var(--text-muted)]">
                Медиаклавиши (Play/Pause, Next, Previous, Stop) всегда активны и отдельно не настраиваются.
                Сочетание должно содержать модификатор (Ctrl, Alt или Shift) — кроме отдельных F-клавиш.
                Запись завершится после действительного сочетания; Esc отменяет запись.
              </div>
            </Card>
          )}

          {/* ===== Внешний вид: одна карточка, две колонки; предпросмотр sticky ===== */}
          {section === 'appearance' && (
            <>
            <LanguageCard
              language={language}
              onLanguageChange={onLanguageChange ?? (() => undefined)}
            />
            <CustomizationModal
              inline
              open
              value={uiCustomization}
              onChange={onUiCustomizationChange}
              onClose={() => { /* inline — окно не открывается */ }}
            />
            </>
          )}

          {/* ===== Сеть и прокси ===== */}
          {section === 'network' && (
            <Card title="Сеть и прокси" Icon={Shield} accent={accent}>
              <div className="p-4">
                <NetworkSettingsPanel
                  draft={draft}
                  setDraft={setDraft}
                  connectionStatus={connectionStatus}
                  onSaveAndApply={onSaveAndApply}
                  onRunDiagnostics={onRunDiagnostics}
                  onImportFromUrl={onImportFromUrl}
                />
              </div>
            </Card>
          )}

          {/* ===== О приложении ===== */}
          {section === 'about' && (
            <>
          {/* ===== Обновления (перенесено в «О приложении») ===== */}
            <Card
              title="Обновления"
              Icon={RefreshCw}
              accent={accent}
              aside={
                <span className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-zinc-400">Искать автоматически</span>
                  <Toggle
                    on={draft.autoUpdateCheck !== false}
                    onChange={(v) => apply({ ...draft, autoUpdateCheck: v })}
                    label="Искать и скачивать обновления автоматически"
                    accent={accent}
                  />
                </span>
              }
            >
              <Row
                title={
                  updateInstall?.phase === 'ready'
                    ? `Версия ${updateInstall.version} скачана`
                    : updateInstall?.phase === 'downloading'
                      ? `Скачиваю версию ${updateInstall.version}… ${updateInstall.percent}%`
                      : checkingUpdate
                        ? 'Проверяю обновления…'
                        : updateStatus?.error
                          ? humanizeUpdateError(updateStatus.error)
                          : updateStatus?.updateAvailable
                            ? `Вышла новая версия ${updateStatus.latestVersion}`
                            : updateStatus?.checkedAt
                              ? 'У вас последняя версия'
                              : 'Ещё не проверялась'
                }
                sub={
                  updateInstall?.phase === 'ready'
                    ? 'Она установится, когда вы закроете приложение, или сразу — по кнопке'
                    : updateInstall?.phase === 'downloading'
                      ? 'Музыку это не прервёт'
                      : 'Проверка выполняется при запуске, если включена'
                }
              >
                {updateInstall?.phase === 'ready' ? (
                  <button type="button" onClick={() => onInstallUpdate?.()} className="h-9 px-4 rounded-xl text-[12px] font-bold text-[#1a0d00] transition cursor-pointer hover:brightness-110 inline-flex items-center gap-2" style={{ background: accent }}>
                    <RefreshCw className="w-4 h-4" />
                    Перезапустить и обновить
                  </button>
                ) : (
                  <>
                  {!updateInstall && updateStatus?.updateAvailable && (
                    <button aria-label="Автоматическая установка недоступна в этой копии — скачайте установщик вручную"
                      type="button"
                      onClick={() => void getBridge().openUpdatePage()}
                      title="Автоматическая установка недоступна в этой копии — скачайте установщик вручную"
                      className="h-9 px-4 rounded-xl text-[12px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer"
                    >
                      Скачать вручную
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCheckUpdates()}
                    disabled={checkingUpdate}
                    className="h-9 px-4 rounded-xl text-[12px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer disabled:opacity-50"
                  >
                    {checkingUpdate ? 'Проверяю…' : 'Проверить сейчас'}
                  </button>
                  </>
                )}
              </Row>
              {updateInstall?.phase === 'downloading' && (
                <div className="px-5 py-4">
                  <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={updateInstall.percent}>
                    <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${updateInstall.percent}%`, background: accent }} />
                  </div>
                </div>
              )}
              <div className="px-5 py-3.5 text-[12px] text-[color:var(--text-muted)]">
                Сейчас установлена {appVersion}
                {updateInstall?.phase === 'ready' ? ' · обновление установится, когда вы закроете приложение' : ''}
                {updateInstall?.phase === 'downloading' ? ' · скачиваю обновление' : ''}
              </div>
            </Card>
            <DiagnosticsCard
              connectionStatus={connectionStatus}
              authState={authState}
              onRunDiagnostics={onRunDiagnostics}
              accent={accent}
            />
            <Card title="О приложении" Icon={Info} accent={accent}>
              {authState.storageEncryptionAvailable === false && (
                <Row
                  title="Защита данных входа недоступна"
                  sub="Windows не может сохранить данные входа в защищённом виде, поэтому они остаются только на время работы — после перезапуска войдите снова."
                >
                  <Shield className="w-4 h-4 text-[color:var(--wc-warning)] shrink-0" aria-hidden="true" />
                </Row>
              )}
              <Row title="Версия" sub="Driftune для Windows">
                <span className="text-[13px] font-semibold text-zinc-200 tabular-nums">{appVersion}</span>
              </Row>
              <Row
                title="Настройки приложения"
                sub="Темы, прокси (включая URI — файл храните в тайне) и медиа-хоткеи. Без аккаунта, истории и лайков"
              >
                <div className="flex items-center gap-2">
                  <button type="button" onClick={exportSettings} className="h-8 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer inline-flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5" />
                    Экспорт
                  </button>
                  <button type="button" onClick={() => fileInputRef.current?.click()} className="h-8 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    Импорт
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void importSettings(file);
                      event.target.value = '';
                    }}
                  />
                </div>
              </Row>
              {settingsTransferNote && (
                <div className="px-5 pb-3 -mt-2 text-[11px] text-[color:var(--text-muted)]" role="status">{settingsTransferNote}</div>
              )}
              {onOpenWhatsNew && hasWhatsNewContent(appVersion, updateStatus) && (
                <Row title="Что нового" sub={`Заметки текущей версии ${appVersion}`}>
                  <button
                    type="button"
                    onClick={onOpenWhatsNew}
                    className="h-8 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer inline-flex items-center gap-1.5"
                  >
                    Открыть
                  </button>
                </Row>
              )}
              <Row title="Статус" sub="Неофициальный клиент SoundCloud. Не связан с SoundCloud и не одобрен им.">
                <AppLogo size={22} className="w-5 h-5" title="Driftune" />
              </Row>
              <Row title="Автор" sub="Leather Robot">
                <span />
              </Row>
              {onReportProblem && (
                <Row title="Сообщить о проблеме" sub="Копирует санитизированный лог в буфер: токены, cookie и ссылки скрыты">
                  <button
                    type="button"
                    onClick={onReportProblem}
                    className="h-8 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer"
                  >
                    Копировать отчёт
                  </button>
                </Row>
              )}
              {onRerunOnboarding && (
                <Row title="Первоначальная настройка" sub="Вход, прокси и интересы для «Моей волны» — можно пройти заново">
                  <button
                    type="button"
                    onClick={onRerunOnboarding}
                    className="h-8 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer"
                  >
                    Пройти настройку заново
                  </button>
                </Row>
              )}
              <div className="px-5 py-4 text-[11px] leading-relaxed text-[color:var(--text-muted)] space-y-1.5" aria-label="Правовая информация">
                <p className="text-zinc-300 font-medium text-[12px]">Правовая информация</p>
                <p>Driftune — неофициальный клиент, не связан с SoundCloud и не одобрен им. Используйте только свой аккаунт и соблюдайте условия SoundCloud. Приложение бесплатное, распространяется по лицензии MIT «как есть», без гарантий.</p>
                <p>Конфиденциальность: у приложения нет сервера автора, аналитики и рекламы. Токен и cookie входа хранятся только на этом компьютере. Запросы идут в SoundCloud, на lrclib.net (тексты песен) и в выбранный вами прокси. Выход из аккаунта удаляет токен и cookie входа. Полные тексты лежат в папке «legal» рядом с приложением и в репозитории проекта.</p>
              </div>
            </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
