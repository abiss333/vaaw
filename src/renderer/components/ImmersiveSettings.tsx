import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Toggle } from './Toggle';
import { NavRow } from './NavRow';
import {
  AudioWaveform,
  CheckCircle2,
  Loader2,
  Clock,
  Compass,
  Globe,
  Headphones,
  Heart,
  LogOut,
  Palette,
  RefreshCw,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  UserRound,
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
import { Card, Row } from './SectionCard';
import { DiagnosticsCard } from './DiagnosticsCard';
import { AppLogo } from './AppLogo';
import { version as appVersion } from '../../../package.json';
import { ArtworkImage } from './ArtworkImage';
import { AppearanceSection } from './AppearanceSection';
import type { UiCustomizationSettings } from '../../shared/customization';
import { normalizeUiCustomization, resetUiCustomization } from '../../shared/customization';
import { normalizeCrossfadeSec } from '../../shared/crossfade';
import { Download, Upload } from 'lucide-react';
import {
  acceleratorFromKeyboardEvent,
  formatAcceleratorForDisplay,
  resolveShortcutBindings,
  validateNewShortcut,
  commitShortcutBindings,
  SHORTCUT_ACTIONS,
  SHORTCUT_ACTION_LABELS,
  SHORTCUT_ACTION_DESCRIPTIONS,
  DEFAULT_SHORTCUT_BINDINGS,
  type MediaShortcutAction,
  type ShortcutRegistrationStatus,
} from '../../shared/shortcuts';
import { hasWhatsNewContent } from '../services/whatsNew';
import { AudioOutputSettingsCard } from './AudioOutputSettingsCard';
import { EqualizerSettingsCard } from './EqualizerSettingsCard';
import { LastfmSettingsCard } from './LastfmSettingsCard';
import { normalizeEqualizerSettings } from '../../shared/equalizer';
import { t, type TranslationKey } from '../../i18n';
import { Tooltip } from './Tooltip';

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
  /** Выйти из приложения (Electron); в браузере не передаётся — кнопки нет. */
  onQuitApp?: () => void;
  /** Оформление (студия кастомизации) — рендерится прямо в «Внешнем виде», без отдельных окон. */
  uiCustomization: UiCustomizationSettings;
  onUiCustomizationChange: (next: UiCustomizationSettings) => void;
  /** Раздел, который открыть при монтировании/смене (шестерёнка в шапке → сеть и прокси). */
  initialSection?: ImmersiveSettingsSection;
  /** Идёт запись оформления на диск (IPC) — плашку «сохранено» не показываем до завершения. */
  uiSaving?: boolean;
  onNavigate: (target: ImmersiveNavTarget) => void;
  updateInstall?: UpdateInstallState | null;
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

const SECTIONS: Array<{ id: ImmersiveSettingsSection; labelKey: TranslationKey; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'account', labelKey: 'settings.navAccount', Icon: UserRound },
  { id: 'playback', labelKey: 'settings.navPlayback', Icon: Headphones },
  { id: 'appearance', labelKey: 'settings.navAppearance', Icon: Palette },
  { id: 'network', labelKey: 'settings.navNetwork', Icon: Globe },
  { id: 'about', labelKey: 'settings.navAbout', Icon: Info },
];

const RAIL: Array<{ id: ImmersiveNavTarget; labelKey: TranslationKey; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'wave', labelKey: 'common.myWave', Icon: AudioWaveform },
  { id: 'feed', labelKey: 'library.feedTitle', Icon: Compass },
  { id: 'likes', labelKey: 'common.myLikes', Icon: Heart },
  { id: 'history', labelKey: 'common.history', Icon: Clock },
  { id: 'settings', labelKey: 'common.settings', Icon: SlidersHorizontal },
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

// Card/Row переехали в SectionCard.tsx (этап C) — здесь только реэкспорт для совместимости (UiGallery).
export { Card } from './SectionCard';

export const ImmersiveSettings: React.FC<ImmersiveSettingsProps> = ({
  settings,
  connectionStatus,
  authState,
  onSaveAndApply,
  onRunDiagnostics,
  onImportFromUrl,
  onOpenAuthModal,
  onOpenMyProfile,
  onQuitApp,
  uiCustomization,
  onUiCustomizationChange,
  initialSection,
  uiSaving = false,
  onNavigate,
  updateInstall,
  lyricsPanelEnabled,
  onToggleLyricsPanel,
  onRerunOnboarding,
  onReportProblem,
  onOpenWhatsNew,
  language,
  onLanguageChange,
}) => {
  // Вход в настройки: явный раздел (баннеры) важнее запомненной вкладки;
  // без обоих — первая содержательная вкладка, как раньше.
  const [section, setSection] = useState<ImmersiveSettingsSection>(
    () => initialSection ?? uiCustomization.settingsTab ?? 'playback',
  );
  // Переход по вкладкам запоминается в ui.settingsTab (тихий сейв, сеть не дёргается).
  const goToSection = (id: ImmersiveSettingsSection) => {
    setSection(id);
    if (uiCustomization.settingsTab !== id) {
      onUiCustomizationChange({ ...uiCustomization, settingsTab: id });
    }
  };
  // Переходы из карточек диагностики/сети в соседний раздел с прокруткой к якорю.
  const scrollToIdSoon = (id: string) => {
    window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };
  const openConnectionHelp = () => {
    goToSection('about');
    scrollToIdSoon('connection-help');
  };
  const openCompatCard = () => {
    goToSection('network');
    scrollToIdSoon('network-compat-card');
  };
  // Двухшаговый сброс оформления: первый клик просит подтверждение, второй — сбрасывает (4 с на раздумье).
  const [resetArmed, setResetArmed] = useState(false);
  useEffect(() => {
    if (!resetArmed) return;
    const timer = window.setTimeout(() => setResetArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [resetArmed]);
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
    if (initialSection) {
      setSection(initialSection);
      // Явный переход (баннер в сеть) становится и запомненной вкладкой.
      if (uiCustomization.settingsTab !== initialSection) {
        onUiCustomizationChange({ ...uiCustomization, settingsTab: initialSection });
      }
    }
    // uiCustomization намеренно не в deps: эффект — по смене явного раздела.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // Режим записи ловит клавиши на уровне окна: фокус может уйти из поля записи,
  // но сочетание всё равно должно записаться. Снимается при завершении записи.
  useEffect(() => {
    if (!recordingAction) return;
    const action = recordingAction;
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setRecordingAction(null);
        setShortcutError(null);
        return;
      }
      if (event.key === 'Tab') {
        setRecordingAction(null);
        setShortcutError(null);
        return;
      }
      event.preventDefault();
      const accel = acceleratorFromKeyboardEvent(event);
      if (!accel) return;
      const result = validateNewShortcut(accel, effectiveBindings, action);
      if (!result.ok) {
        setShortcutError({ action, message: result.message });
        return;
      }
      setShortcutError(null);
      setRecordingAction(null);
      const previous = draft.shortcutBindings;
      const next: { [K in MediaShortcutAction]?: string } = { ...(previous ?? {}), [action]: result.accelerator };
      // Сохраняем через save + проверку регистрации: если сочетание занято другой
      // программой, откатываемся на прежние привязки и показываем причину.
      void (async () => {
        const commit = await commitShortcutBindings(
          {
            save: (bindings) => onSaveAndApply({ ...settings, shortcutBindings: bindings }),
            getStatus: () => getBridge().getShortcutRegistrationStatus(),
          },
          next,
          previous,
          [action],
        );
        if (!commit.ok) {
          setShortcutError({ action: commit.action, message: t('settings.shortcutConflict') });
          setDraft(settings);
        } else {
          setDraft((current) => ({ ...current, shortcutBindings: next }));
        }
      })();
    };
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => window.removeEventListener('keydown', onWindowKeyDown, true);
  }, [recordingAction, effectiveBindings, draft.shortcutBindings, settings, onSaveAndApply]);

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
  const handleRecordKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    // Перехват идёт на уровне окна (см. эффект рядом с recordingAction).
    // Здесь только на случай, если фокус остался в поле записи.
    event.stopPropagation();
  };

  const persistShortcutBindings = (next: { [K in MediaShortcutAction]?: string } | undefined) => {
    // Сохраняем с проверкой регистрации и откатом при неудаче (блок E).
    onSaveAndApply({ ...settings, shortcutBindings: next });
    setDraft((current) => ({ ...current, shortcutBindings: next }));
  };

  const resetShortcut = (action: MediaShortcutAction) => {
    const nextCustom = { ...(draft.shortcutBindings ?? {}) };
    delete nextCustom[action];
    setShortcutError(null);
    setRecordingAction((current) => (current === action ? null : current));
    persistShortcutBindings(Object.keys(nextCustom).length > 0 ? nextCustom : undefined);
  };

  const resetAllShortcuts = () => {
    setShortcutError(null);
    setRecordingAction(null);
    persistShortcutBindings(undefined);
  };

  const accent = settings.ui?.accentColor || '#ff5500';
  const formDirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(settings), [draft, settings]);
  // Плашка «сохранено» честна и для оформления из студии: пока IPC пишет — не подтверждаем.
  const dirty = uiSaving || formDirty;
  const crossfade = Math.max(0, Math.min(12, Math.round(draft.crossfadeSec ?? 0)));

  const [confirmDownload, setConfirmDownload] = useState<string | null>(null);
  const [startingDownload, setStartingDownload] = useState(false);

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    setConfirmDownload(null);
    try {
      const status = await getBridge().checkForUpdates();
      setUpdateStatus(status);
      // Найдено обновление — сначала спрашиваем, а не скачиваем молча.
      if (status.updateAvailable && status.latestVersion) {
        setConfirmDownload(status.latestVersion);
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleConfirmDownload = async () => {
    setStartingDownload(true);
    try {
      const result = await getBridge().downloadUpdate();
      setConfirmDownload(null);
      if (result !== 'started') {
        // Нативное обновление недоступно (например, запуск из dev-сборки) —
        // открываем страницу релиза для ручного скачивания.
        void getBridge().openUpdatePage();
      }
    } finally {
      setStartingDownload(false);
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
    setSettingsTransferNote(t('settings.settingsExportedNote'));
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
        setSettingsTransferNote(t('settings.settingsNotDriftune'));
        return;
      }
      if (typeof parsed.version === 'number' && parsed.version > 1) {
        setSettingsTransferNote(t('settings.settingsNewerVersion'));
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
                name: cleanString(p.name, 128) || t('settings.importedProfileName'),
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
      setSettingsTransferNote(t('settings.settingsImportedNote'));
    } catch {
      setSettingsTransferNote(t('settings.settingsImportFailed'));
    }
  };

  const isSignedIn = authState.isAuthenticated || authState.isDemoMode;

  const railButton = (id: ImmersiveNavTarget, label: string, Icon: React.ComponentType<{ className?: string }>) => {
    const active = id === 'settings';
    return (
      <Tooltip label={label}><button
        key={id}
        type="button"
        onClick={() => onNavigate(id)}
       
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
      </button></Tooltip>
    );
  };

  return (
    <div className="h-full flex text-zinc-100 overflow-hidden">
      {/* ===== Утилитарная рейка (иконки): нужна только при плавающем сайдбаре.
        Закреплённый сайдбар виден рядом и дублировать его рейкой не нужно (фикс этап 4). ===== */}
      {uiCustomization.floatingSidebar && (
        <nav aria-label={t('settings.sectionsAppAria')} className="w-16 shrink-0 flex flex-col items-center py-4 gap-2 ml-[var(--shell-gap)] mt-[var(--shell-gap)] mb-[var(--shell-gap)]">
          {RAIL.map(({ id, labelKey, Icon }) => railButton(id, t(labelKey), Icon))}
        </nav>
      )}

      {/* ===== Список разделов настроек: плавающая стеклянная панель в материале сайдбара ===== */}
      <nav aria-label={t('settings.sectionsSettingsAria')} className="w-56 shrink-0 self-start max-h-[calc(100%-1.5rem)] hidden md:flex flex-col glass rounded-[var(--radius-panel)] mx-[var(--shell-gap)] my-[var(--shell-gap)] p-2 space-y-1 overflow-y-auto">
        {SECTIONS.map(({ id, labelKey, Icon }) => {
          const label = t(labelKey);
          const active = section === id;
          return (
            <NavRow
              key={id}
              onClick={() => goToSection(id)}
              aria-current={active ? 'true' : undefined}
              active={active}
              accent={accent}
              density={uiCustomization.density}
              icon={<Icon className="w-4 h-4" />}
            >
              {label}
            </NavRow>
          );
        })}
      </nav>

      {/* ===== Контент ===== */}
      <div className="flex-1 min-w-0 overflow-y-auto" data-testid="settings-content">
        <div className="w-full mx-auto px-6 lg:px-8 py-6 space-y-6 max-w-[60rem]">
          {/* Шапка + пилюля сохранения (+ «Сбросить» оформления в «Внешнем виде», этап C) */}
          <div className="flex items-end justify-between gap-4">
            <h1 className="text-[34px] leading-none font-black tracking-tight text-white">{section === 'appearance' ? t('settings.navAppearance') : t('common.settings')}</h1>
            <span className="inline-flex items-center gap-2">
            {section === 'appearance' && (
              <button
                type="button"
                onClick={() => {
                  if (!resetArmed) { setResetArmed(true); return; }
                  setResetArmed(false);
                  onUiCustomizationChange(resetUiCustomization(uiCustomization));
                }}
                onBlur={() => setResetArmed(false)}
                aria-label={resetArmed ? t('settings.resetConfirmAria') : t('settings.resetAria')}
                title={resetArmed ? t('settings.resetArmedTitle') : t('settings.resetAria')}
                className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 text-[11px] font-semibold text-zinc-300 transition hover:text-white"
                style={resetArmed ? { borderColor: 'color-mix(in srgb, #f43f5e 45%, transparent)', color: '#fda4af' } : undefined}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {resetArmed ? t('settings.resetConfirmButton') : t('settings.resetButton')}
              </button>
            )}
            <span
              className="inline-flex items-center gap-1.5 h-7 pl-2 pr-3 rounded-full text-[11px] font-semibold border"
              style={
                dirty
                  ? { color: 'var(--wc-warning)', borderColor: 'color-mix(in srgb, var(--wc-warning) 35%, transparent)', background: 'color-mix(in srgb, var(--wc-warning) 8%, transparent)' }
                  : { color: 'var(--wc-success)', borderColor: 'color-mix(in srgb, var(--wc-success) 35%, transparent)', background: 'color-mix(in srgb, var(--wc-success) 8%, transparent)' }
              }
            >
              {uiSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              {uiSaving ? t('settings.savingAppearance') : dirty ? t('settings.unsavedChanges') : t('settings.allSaved')}
            </span>
            </span>
          </div>

          {/* Разделы (мобильная навигация чипами) */}
          <div className="md:hidden flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {SECTIONS.map(({ id, labelKey }) => {
              const label = t(labelKey);
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => goToSection(id)}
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
            <Card title={t('settings.navAccount')} Icon={UserRound} accent={accent}>
              <Row
                info="accountStatus"
                title={isSignedIn ? authState.user?.username || t('settings.accountSignedIn') : t('settings.accountNotSignedIn')}
                sub={authState.isDemoMode ? t('settings.demoModeNote') : isSignedIn ? t('settings.syncNote') : t('settings.connectAccountNote')}
              >
                {authState.user?.avatar_url ? (
                  <ArtworkImage src={getHighResArtwork(authState.user.avatar_url, 300)} alt="" fallbackText={authState.user.username || 'D'} className="w-11 h-11 rounded-full border border-white/10" />
                ) : (
                  <span className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold text-white" style={{ background: `color-mix(in srgb, ${accent} 45%, #1c1917)` }}>
                    {(authState.user?.username || 'D')[0]?.toUpperCase()}
                  </span>
                )}
              </Row>
              <Row title={t('settings.profileTitle')} sub={t('settings.profileSub')}>
                <button type="button" onClick={onOpenMyProfile} className="h-9 px-4 rounded-xl text-[12px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer">
                  {t('settings.openProfile')}
                </button>
                <button type="button" onClick={onOpenAuthModal} className="h-9 px-4 rounded-xl text-[12px] font-semibold text-[color:var(--on-accent)] transition cursor-pointer hover:brightness-110" style={{ background: accent }}>
                  {isSignedIn ? t('settings.switchAccount') : t('common.signIn')}
                </button>
              </Row>
              <Row
                title={t('settings.keepSessionTitle')}
                sub={t('settings.keepSessionSub')}
              >
                <Toggle
                  on={draft.keepSessionAlive === true}
                  onChange={(v) => apply({ ...draft, keepSessionAlive: v })}
                  label={t('settings.keepSessionTitle')}
                  accent={accent}
                />
              </Row>
            </Card>
          )}

          {/* ===== Воспроизведение ===== */}
          {section === 'playback' && (
            <>
            <AudioOutputSettingsCard
              deviceId={draft.outputDeviceId}
              accent={accent}
              onSelect={(deviceId) => apply({ ...draft, outputDeviceId: deviceId })}
            />
            <EqualizerSettingsCard
              settings={normalizeEqualizerSettings(draft.equalizer)}
              accent={accent}
              onChange={(equalizer) => apply({ ...draft, equalizer })}
            />
            <LastfmSettingsCard accent={accent} />
            <Card title={t('settings.navPlayback')} Icon={Headphones} accent={accent}>
              <Row
                title={t('settings.crossfadeTitle')}
                sub={t('settings.crossfadeSub')}
              >
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={1}
                  value={crossfade}
                  onChange={(e) => apply({ ...draft, crossfadeSec: Number(e.target.value) })}
                  aria-label={t('settings.crossfadeAria')}
                  className="wc-range w-40 xl:w-48"
                  style={{
                    background: `linear-gradient(90deg, var(--wc-accent) ${(crossfade / 12) * 100}%, color-mix(in srgb, #000 22%, transparent) ${(crossfade / 12) * 100}%)`,
                  }}
                />
                <span className="text-[12px] text-zinc-300 tabular-nums w-10 text-right">
                  {crossfade === 0 ? t('settings.crossfadeOff') : t('settings.crossfadeSeconds', { seconds: crossfade })}
                </span>
              </Row>
              <Row title={t('settings.lyricsPanelTitle')} sub={t('settings.lyricsPanelSub')}>
                <Toggle
                  on={lyricsPanel}
                  onChange={setLyricsPanel}
                  label={t('settings.lyricsPanelTitle')}
                  accent={accent}
                />
              </Row>
              <Row title={t('settings.trackNotificationTitle')} sub={t('settings.trackNotificationSub')}>
                <Toggle
                  on={draft.trackChangeNotification === true}
                  onChange={(v) => apply({ ...draft, trackChangeNotification: v })}
                  label={t('settings.trackNotificationTitle')}
                  accent={accent}
                />
              </Row>
              <Row title={t('settings.discordTitle')} sub={t('settings.discordSub')}>
                <Toggle
                  on={draft.discordActivityEnabled !== false}
                  onChange={(v) => apply({ ...draft, discordActivityEnabled: v })}
                  label={t('settings.discordTitle')}
                  accent={accent}
                />
              </Row>
              <Row
                title={t('settings.rememberTitle')}
                sub={t('settings.rememberSub')}
              >
                <Toggle
                  on={draft.rememberPlayerState !== false}
                  onChange={(v) => apply({ ...draft, rememberPlayerState: v })}
                  label={t('settings.rememberTitle')}
                  accent={accent}
                />
              </Row>
            </Card>

            {/* ===== Горячие клавиши (глобальные) ===== */}
            <Card title={t('settings.shortcutsTitle')} Icon={Keyboard} accent={accent}>
              {SHORTCUT_ACTIONS.map((action) => {
                const label = SHORTCUT_ACTION_LABELS[action];
                const bindings = effectiveBindings;
                const accel = bindings[action];
                const isCustom = Boolean(draft.shortcutBindings?.[action]);
                const isRecording = recordingAction === action;
                const conflict = shortcutRegistration?.[action] === 'conflict';
                const error = shortcutError?.action === action ? shortcutError.message : null;
                return (
                  <div key={action} className="px-4 py-3">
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
                            aria-label={t('settings.shortcutRecordAria', { action: label })}
                            onKeyDown={handleRecordKeyDown}
                            className="h-9 px-3 inline-flex items-center gap-2 rounded-xl border border-dashed border-[color:var(--wc-accent)] text-[12px] font-semibold text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-[var(--wc-accent)] whitespace-nowrap"
                          >
                            {t('settings.shortcutPress')}
                            <kbd className="text-[10px] font-semibold text-zinc-400 border border-white/10 rounded px-1.5 py-0.5">Esc</kbd>
                          </div>
                        ) : (
                          <kbd
                            className="glass-inset h-9 px-3 inline-flex items-center rounded-xl text-[11px] font-semibold text-zinc-200 tabular-nums whitespace-nowrap"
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
                          aria-label={isRecording ? t('settings.shortcutCancelAria', { action: label }) : t('settings.shortcutEditAria', { action: label })}
                          className="h-9 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer"
                        >
                          {isRecording ? t('settings.cancelShortcut') : t('settings.changeShortcut')}
                        </button>
                        <button
                          type="button"
                          onClick={() => resetShortcut(action)}
                          disabled={!isCustom}
                          aria-label={t('settings.shortcutResetAria', { action: label, shortcut: formatAcceleratorForDisplay(DEFAULT_SHORTCUT_BINDINGS[action]) })}
                          className="h-9 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer disabled:opacity-40 disabled:cursor-default"
                        >
                          {t('settings.resetToDefault')}
                        </button>
                      </div>
                    </div>
                    {conflict && (
                      <p role="alert" className="mt-2 text-[11px] leading-snug text-amber-300/95">
                        {t('settings.shortcutConflict')}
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
              <div className="px-4 py-3">
                <button
                  type="button"
                  onClick={resetAllShortcuts}
                  disabled={Object.keys(draft.shortcutBindings ?? {}).length === 0}
                  className="h-9 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer disabled:opacity-40 disabled:cursor-default"
                >
                  {t('settings.resetAllShortcuts')}
                </button>
                <p className="mt-3 text-[11px] leading-snug text-[color:var(--text-muted)]">
                  {t('settings.shortcutsHint1')}
                </p>
              </div>
            </Card>
            </>
          )}

          {/* ===== Внешний вид: три карточки одной колонки (этап C) ===== */}
          {section === 'appearance' && (
            <AppearanceSection
              value={uiCustomization}
              onChange={onUiCustomizationChange}
              language={language}
              onLanguageChange={onLanguageChange ?? (() => undefined)}
            />
          )}

          {/* ===== Сеть и прокси ===== */}
          {section === 'network' && (
            <Card title={t('settings.networkCardTitle')} Icon={Globe} accent={accent}>
              <div className="p-4">
                <NetworkSettingsPanel
                  draft={draft}
                  setDraft={setDraft}
                  connectionStatus={connectionStatus}
                  onSaveAndApply={onSaveAndApply}
                  onRunDiagnostics={onRunDiagnostics}
                  onImportFromUrl={onImportFromUrl}
                  onOpenConnectionHelp={openConnectionHelp}
                />
              </div>
            </Card>
          )}

          {/* ===== О приложении ===== */}
          {section === 'about' && (
            <>
          {/* ===== Обновления (перенесено в «О приложении») ===== */}
            <Card
              title={t('settings.updatesTitle')}
              Icon={RefreshCw}
              accent={accent}
              aside={
                <span className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-zinc-400">{t('settings.searchAuto')}</span>
                  <Toggle
                    on={draft.autoUpdateCheck !== false}
                    onChange={(v) => apply({ ...draft, autoUpdateCheck: v })}
                    label={t('settings.autoUpdateAria')}
                    accent={accent}
                  />
                </span>
              }
            >
              <Row
                title={
                  confirmDownload
                    ? t('settings.confirmDownloadTitle', { version: confirmDownload })
                    : updateInstall?.phase === 'downloading'
                      ? t('settings.updateDownloadingVersion', { version: updateInstall.version, percent: updateInstall.percent })
                      : checkingUpdate
                        ? t('settings.checkingUpdates')
                        : updateStatus?.error
                          ? humanizeUpdateError(updateStatus.error)
                          : updateStatus?.updateAvailable
                            ? t('settings.updateAvailableHeading', { version: updateStatus.latestVersion ?? '' })
                            : updateStatus?.checkedAt
                              ? t('settings.upToDate')
                              : t('settings.notCheckedYet')
                }
                sub={
                  confirmDownload
                    ? t('settings.confirmDownloadSub', { version: confirmDownload })
                    : updateInstall?.phase === 'downloading'
                      ? t('settings.wontInterrupt')
                      : t('settings.checkedOnLaunchNote')
                }
              >
                {confirmDownload ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleConfirmDownload()}
                      disabled={startingDownload}
                      className="h-9 px-4 rounded-xl text-[12px] font-bold text-[color:var(--on-accent)] transition cursor-pointer hover:brightness-110 inline-flex items-center gap-2 disabled:opacity-60 disabled:cursor-default"
                      style={{ background: accent }}
                    >
                      <Download className="w-4 h-4" />
                      {t('settings.confirmDownloadButton')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDownload(null)}
                      className="h-9 px-4 rounded-xl text-[12px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer"
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                ) : (
                  <>
                  {!updateInstall && updateStatus?.updateAvailable && (
                    <Tooltip label={t('settings.manualDownloadTitle')}><button aria-label={t('settings.manualDownloadTitle')}
                      type="button"
                      onClick={() => void getBridge().openUpdatePage()}
                     
                      className="h-9 px-4 rounded-xl text-[12px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer"
                    >
                      {t('settings.downloadManually')}
                    </button></Tooltip>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCheckUpdates()}
                    disabled={checkingUpdate}
                    className="h-9 px-4 rounded-xl text-[12px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer disabled:opacity-50"
                  >
                    {checkingUpdate ? t('settings.checkingShort') : t('settings.checkNow')}
                  </button>
                  </>
                )}
              </Row>
              {updateInstall?.phase === 'downloading' && (
                <div className="px-4 py-3">
                  <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={updateInstall.percent}>
                    <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${updateInstall.percent}%`, background: accent }} />
                  </div>
                </div>
              )}
              <div className="px-4 py-3 text-[12px] text-[color:var(--text-muted)]">
                {t('settings.installedVersionNow', { version: appVersion })}
                {updateInstall?.phase === 'downloading' ? t('settings.downloadingSuffix') : ''}
              </div>
            </Card>
            <DiagnosticsCard
              connectionStatus={connectionStatus}
              authState={authState}
              onRunDiagnostics={onRunDiagnostics}
              accent={accent}
              onOpenCompatCard={openCompatCard}
            />
            <Card title={t('settings.navAbout')} Icon={Info} accent={accent}>
              {authState.storageEncryptionAvailable === false && (
                <Row
                  info="storageWarning"
                  title={t('settings.storageWarningTitle')}
                  sub={t('settings.storageWarningSub')}
                >
                  <Shield className="w-4 h-4 text-[color:var(--wc-warning)] shrink-0" aria-hidden="true" />
                </Row>
              )}
              <Row info="version" title={t('settings.versionTitle')} sub={t('settings.versionSub')}>
                <span className="text-[13px] font-semibold text-zinc-200 tabular-nums">{appVersion}</span>
              </Row>
              <Row
                title={t('settings.appSettingsTitle')}
                sub={t('settings.appSettingsSub')}
              >
                <div className="flex items-center gap-2">
                  <button type="button" onClick={exportSettings} className="h-8 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer inline-flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5" />
                    {t('settings.exportSettings')}
                  </button>
                  <button type="button" onClick={() => fileInputRef.current?.click()} className="h-8 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    {t('settings.importSettings')}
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
                <div className="px-4 pb-3 -mt-2 text-[11px] text-[color:var(--text-muted)]" role="status">{settingsTransferNote}</div>
              )}
              {onOpenWhatsNew && hasWhatsNewContent(appVersion, updateStatus) && (
                <Row title={t('common.whatsNewShort')} sub={t('settings.whatsNewRowSub', { version: appVersion })}>
                  <button
                    type="button"
                    onClick={onOpenWhatsNew}
                    className="h-8 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer inline-flex items-center gap-1.5"
                  >
                    {t('settings.openWhatsNew')}
                  </button>
                </Row>
              )}
              <Row info="status" title={t('settings.statusTitle')} sub={t('settings.statusSub')}>
                <AppLogo size={22} className="w-5 h-5" title="Driftune" />
              </Row>
              <Row info="author" title={t('settings.authorTitle')} sub="Leather Robot">
                <span />
              </Row>
              {onReportProblem && (
                <Row title={t('settings.reportProblemTitle')} sub={t('settings.reportProblemSub')}>
                  <button
                    type="button"
                    onClick={onReportProblem}
                    className="h-8 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer"
                  >
                    {t('settings.copyReport')}
                  </button>
                </Row>
              )}
              {onRerunOnboarding && (
                <Row title={t('settings.onboardingAgainTitle')} sub={t('settings.onboardingAgainSub')}>
                  <button
                    type="button"
                    onClick={onRerunOnboarding}
                    className="h-8 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer"
                  >
                    {t('settings.rerunOnboarding')}
                  </button>
                </Row>
              )}
              {onQuitApp && (
                <div className="px-4 py-3">
                  <button type="button" onClick={onQuitApp} className="btn-danger">
                    <LogOut className="w-4 h-4" />
                    {t('settings.quitApp')}
                  </button>
                </div>
              )}
              <div className="px-4 py-3 text-[11px] leading-relaxed text-[color:var(--text-muted)] space-y-1.5" aria-label={t('settings.legalAria')}>
                <p className="text-zinc-300 font-medium text-[12px]">{t('settings.legalTitle')}</p>
                <p>{t('settings.legalDisclaimer')}</p>
                <p>{t('settings.legalPrivacy')}</p>
              </div>
            </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
