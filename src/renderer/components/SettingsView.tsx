import { version } from '../../../package.json';
import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  LayoutGrid,
  ListMusic,
  Minus,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  User,
  Volume2,
} from 'lucide-react';
import { CustomizationModal } from './CustomizationModal';
import { CROSSFADE_OPTIONS, normalizeCrossfadeSec } from '../../shared/crossfade';
import { createDefaultUiCustomization, type UiCustomizationSettings } from '../../shared/customization';
import type {
  AppSettings,
  ConnectionStatus,
  ImportProxyUrlResult,
  NetworkDiagnostics,
  ScAuthState,
} from '../../shared/types';
import { humanizeUpdateError, type UpdateInstallState, type UpdateStatus } from '../../shared/update';
import { getBridge } from '../services/bridge';
import { getHighResArtwork } from '../utils/format';
import { NetworkSettingsPanel } from './NetworkSettingsPanel';

export type SettingsTab = 'network' | 'player' | 'shortcuts';

interface SettingsViewProps {
  onUiCustomizationChange?: (ui: UiCustomizationSettings) => void;
  discordStatus?: string;
  settings: AppSettings;
  connectionStatus: ConnectionStatus | null;
  authState: ScAuthState;
  initialTab?: SettingsTab;
  onSaveAndApply: (next: AppSettings) => Promise<void>;
  onRunDiagnostics: () => Promise<NetworkDiagnostics>;
  onImportFromUrl: (urlOrText: string) => Promise<ImportProxyUrlResult>;
  onOpenAuthModal: () => void;
  onOpenMyProfile: () => void;
  onOpenCustomization: () => void;
  design?: 'minimal' | 'modern' | 'classic' | 'immersive';
  onDesignChange?: (design: 'minimal' | 'modern' | 'classic' | 'immersive') => void;
  /** Состояние установки обновления: скачивается или готово к установке. */
  updateInstall?: UpdateInstallState | null;
  onInstallUpdate?: () => void;
  /** «Пройти настройку заново» — мастер первого запуска. */
  onRerunOnboarding?: () => void;
  /** «Сообщить о проблеме» — копирует санитизированный лог в буфер. */
  onReportProblem?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  onUiCustomizationChange,
  discordStatus,
  settings,
  connectionStatus,
  authState,
  initialTab = 'network',
  onSaveAndApply,
  onRunDiagnostics,
  onImportFromUrl,
  onOpenAuthModal,
  onOpenMyProfile,
  design,
  onDesignChange,
  updateInstall,
  onInstallUpdate,
  onRerunOnboarding,
  onReportProblem,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab === 'shortcuts' ? 'player' : initialTab);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  React.useEffect(() => {
    setDraft(settings);
  }, [settings]);

  React.useEffect(() => {
    setActiveTab(initialTab === 'shortcuts' ? 'player' : initialTab);
  }, [initialTab]);

  React.useEffect(() => {
    let mounted = true;
    getBridge()
      .getUpdateStatus()
      .then((status) => {
        if (mounted) setUpdateStatus(status);
      })
      .catch(() => undefined);
    const unsubscribe = getBridge().onUpdateAvailable((status) => setUpdateStatus(status));
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const handleCheckForUpdates = async () => {
    setCheckingUpdate(true);
    try {
      setUpdateStatus(await getBridge().checkForUpdates());
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleOpenUpdatePage = () => {
    void getBridge().openUpdatePage();
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveAndApply({ ...draft, audioQuality: 'auto', minimizeToTray: true, globalShortcuts: true });
    } finally {
      setSaving(false);
    }
  };

  const accentColor = settings.ui?.accentColor || '#ff5500';

  const tabs: Array<{
    id: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'network', label: 'Сеть и прокси', icon: Shield },
    { id: 'player', label: 'Плеер и оформление', icon: Volume2 },
  ];

  return (
    <div className="settings-surface space-y-5">
      {/* Top Header + Save */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center border border-white/10"
            style={{ backgroundColor: `${accentColor}22`, color: accentColor }}
          >
            <Settings className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Настройки</h1>

          </div>
        </div>

        <div className="flex items-center gap-2">
        {onReportProblem && (
          <button
            type="button"
            onClick={onReportProblem}
            title="Копирует санитизированный лог в буфер: токены, cookie и ссылки скрыты"
            className="h-9 px-3 rounded-xl border border-white/10 hover:border-white/20 text-[11px] font-medium text-zinc-300 hover:text-white transition cursor-pointer"
          >
            Сообщить о проблеме
          </button>
        )}
        {onRerunOnboarding && (
          <button
            type="button"
            onClick={onRerunOnboarding}
            className="h-9 px-3 rounded-xl border border-white/10 hover:border-white/20 text-[11px] font-medium text-zinc-300 hover:text-white transition cursor-pointer"
          >
            Пройти настройку заново
          </button>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          style={{
            backgroundColor: accentColor,
            boxShadow: `0 6px 18px ${accentColor}38`,
          }}
          className="h-9 px-5 rounded-xl hover:brightness-110 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
        >
          {saving ? 'Сохранение…' : 'Сохранить изменения'}
        </button>
        </div>
      </div>

      {/* Compact Account Bar */}
      <section className="px-4 py-3.5 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {authState.user?.avatar_url ? (
            <img
              src={getHighResArtwork(authState.user.avatar_url)}
              alt=""
              className="w-10 h-10 rounded-full object-cover border border-white/10 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center shrink-0">
              <User className="w-4 h-4 text-zinc-400" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white flex items-center gap-2 truncate">
              <span className="truncate">{authState.user?.username || 'Аккаунт не подключён'}</span>
              {authState.isAuthenticated && (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 shrink-0">
                  <CheckCircle2 className="w-3 h-3" />
                  Подключён
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              {authState.isAuthenticated
                ? `Лайки: ${authState.likedTrackIds.length} · Репосты: ${authState.repostedTrackIds.length} · Подписки: ${authState.followingUserIds.length}`
                : authState.isDemoMode
                  ? 'Активен локальный демо-режим'
                  : 'Войдите в SoundCloud для работы со своей библиотекой'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {authState.user && (
            <button
              type="button"
              onClick={onOpenMyProfile}
              className="h-8 px-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] border border-white/[0.09] text-xs font-medium text-zinc-200 cursor-pointer"
            >
              Профиль
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAuthModal}
            style={{
              backgroundColor: `${accentColor}26`,
              borderColor: `${accentColor}4d`,
              color: accentColor,
            }}
            className="h-8 px-3.5 rounded-xl border hover:brightness-110 text-xs font-semibold cursor-pointer"
          >
            {authState.isAuthenticated ? 'Аккаунт' : 'Войти'}
          </button>
        </div>
      </section>

      {/* Clean Segmented Tabs */}
      <div className="inline-flex p-1 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] border border-white/[0.08] gap-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={
                active
                  ? {
                      backgroundColor: `${accentColor}28`,
                      borderColor: `${accentColor}66`,
                      color: '#ffffff',
                    }
                  : undefined
              }
              className={`h-8 px-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                active
                  ? 'shadow-sm'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Network & Proxy */}
      {activeTab === 'network' && (
        <section className="p-5 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_4%,transparent)] border border-white/[0.08]">
          <label className="flex items-center justify-between gap-4 mb-4 text-xs text-zinc-300"><span>Cloudflare DNS при ошибке системного DNS<br /><span className="text-zinc-500">Только прямые запросы приложения. Не устраняет блокировки и таймауты сервера.</span></span><input type="checkbox" checked={Boolean(draft.useCloudflareDns)} onChange={(event) => setDraft({ ...draft, useCloudflareDns: event.target.checked })} /></label>
          <NetworkSettingsPanel
            draft={draft}
            setDraft={setDraft}
            connectionStatus={connectionStatus}
            onSaveAndApply={onSaveAndApply}
            onRunDiagnostics={onRunDiagnostics}
            onImportFromUrl={onImportFromUrl}
          />
        </section>
      )}

      {activeTab === 'player' && <div className="space-y-4">
        {design && onDesignChange && <section className="p-5 rounded-2xl border border-white/10" aria-label="Оформление приложения">
          <h2 className="text-sm font-medium">Оформление приложения</h2>
          <p className="text-xs text-zinc-500 mt-1">Минимализм — спокойная лента референса, Студия — расширенный вид, Классика — прежний интерфейс, Иммерсив — тёмный чёрный с текстом песни рядом с плеером.</p>
          <div className="design-options" role="radiogroup" aria-label="Оформление">
            {([
              { id: 'minimal', name: 'Минимализм', description: 'Плоские строки, тихая навигация и точка входа — «Моя волна»', Icon: Minus },
              { id: 'modern', name: 'Студия', description: 'Афиши, подсветка и расширенные панели «Моей волны» и очереди', Icon: LayoutGrid },
              { id: 'classic', name: 'Классика', description: 'Старый добрый интерфейс Driftune', Icon: ListMusic },
              { id: 'immersive', name: 'Иммерсив', description: 'Тёмный чёрный, крупные карточки и текст песни рядом с плеером', Icon: Sparkles },
            ] as const).map(({ id, name, description, Icon }) => {
              const selected = design === id;
              return <button key={id} type="button" role="radio" aria-checked={selected} className={`design-option ${selected ? 'is-active' : ''}`} onClick={() => onDesignChange(id)}>
                <span className="design-option-head"><Icon className="w-4 h-4" /><span className="design-option-name">{name}</span>{selected && <CheckCircle2 className="design-option-check w-4 h-4" />}</span>
                <span className="design-option-desc">{description}</span>
              </button>;
            })}
          </div>
        </section>}
        <section className="px-4 py-3 rounded-2xl border border-white/10 flex items-center justify-between gap-4">
          <div><h2 className="text-sm font-medium">Поддерживать сессию SoundCloud</h2><p className="text-xs text-zinc-500 mt-1">Эксперимент, по умолчанию выключен. Открывает скрытую страницу soundcloud.com при 401 и раз в 6 часов, чтобы подхватить обновлённый токен. Не гарантирует продление входа; ничего не удаляет и не выходит из аккаунта.</p></div>
          <button type="button" role="switch" aria-checked={draft.keepSessionAlive === true} aria-label="Поддерживать сессию SoundCloud" onClick={() => {
            const next = { ...draft, keepSessionAlive: draft.keepSessionAlive !== true };
            setDraft(next); void onSaveAndApply(next);
          }} className={`w-10 h-6 p-1 rounded-full flex items-center shrink-0 ${draft.keepSessionAlive === true ? 'wc-accent-btn' : 'bg-[color-mix(in_srgb,var(--wc-accent)_30%,transparent)]'}`}><span className={`h-4 w-4 rounded-full bg-white ${draft.keepSessionAlive === true ? 'translate-x-4' : ''}`} /></button>
        </section>
        <section className="px-4 py-3 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_5%,transparent)] border border-white/10 flex items-center justify-between gap-4">
          <div><h2 className="text-sm font-medium">Показывать активность в Discord</h2><p className="text-xs text-zinc-500 mt-1">{discordStatus || 'Выключено'}</p></div>
          <button type="button" role="switch" aria-checked={draft.discordActivityEnabled !== false} aria-label="Показывать активность в Discord" onClick={() => {
            const next = { ...draft, discordActivityEnabled: draft.discordActivityEnabled === false };
            setDraft(next); void onSaveAndApply(next);
          }} className={`w-10 h-6 p-1 rounded-full flex items-center transition cursor-pointer ${draft.discordActivityEnabled !== false ? 'wc-accent-btn' : 'bg-[color-mix(in_srgb,var(--wc-accent)_30%,transparent)]'}`}><span className={`h-4 w-4 rounded-full bg-white transition-transform ${draft.discordActivityEnabled !== false ? 'translate-x-4' : ''}`} /></button>
        </section>
        <section className="px-4 py-3 rounded-2xl border border-white/10 flex items-center justify-between gap-4" aria-label="Кроссфейд между треками">
          <div>
            <h2 className="text-sm font-medium">Кроссфейд между треками</h2>
            <p className="text-xs text-zinc-500 mt-1">Плавное наложение: конец текущего трека растворяется, следующий наплывает. Выключен по умолчанию; не действует для демо-треков.</p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0" role="radiogroup" aria-label="Длительность кроссфейда">
            {CROSSFADE_OPTIONS.map((sec) => {
              const active = normalizeCrossfadeSec(draft.crossfadeSec) === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={sec === 0 ? 'Кроссфейд выключен' : `Кроссфейд ${sec} секунд`}
                  onClick={() => {
                    const next = { ...draft, crossfadeSec: sec };
                    setDraft(next);
                    void onSaveAndApply(next);
                  }}
                  className={`h-8 min-w-9 px-2 rounded-lg text-xs font-medium border transition cursor-pointer ${
                    active
                      ? 'wc-accent-btn text-white border-transparent'
                      : 'bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] border-white/[0.09] text-zinc-300'
                  }`}
                >
                  {sec === 0 ? 'Выкл' : `${sec} с`}
                </button>
              );
            })}
          </div>
        </section>
        <CustomizationModal inline open value={draft.ui || createDefaultUiCustomization()} onChange={(ui) => { const next = { ...draft, ui }; setDraft(next); onUiCustomizationChange?.(ui); }} onClose={() => undefined} />
      </div>}
      {/* Updates */}
      <section className="px-4 py-3.5 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_4%,transparent)] border border-white/[0.08] space-y-2.5" aria-label="Обновление Driftune">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-medium text-zinc-100 flex items-center gap-2"><RefreshCw className="w-4 h-4 text-zinc-400" />Обновление Driftune</h2>
            <p className="text-xs text-zinc-400 mt-1" aria-live="polite">
              {updateInstall?.phase === 'ready'
                ? `Версия ${updateInstall.version} скачана. Она установится, когда вы закроете приложение, или сразу — по кнопке.`
                : updateInstall?.phase === 'downloading'
                  ? `Скачиваю версию ${updateInstall.version}… ${updateInstall.percent}%. Музыку это не прервёт.`
                  : !updateStatus || !updateStatus.checkedAt
                    ? `Сейчас установлена версия ${version}. Нажмите «Проверить сейчас», чтобы узнать, есть ли новая.`
                    : updateStatus.error
                      ? humanizeUpdateError(updateStatus.error)
                      : updateStatus.updateAvailable
                        ? `Вышла новая версия ${updateStatus.latestVersion} (у вас ${updateStatus.currentVersion}).`
                        : `У вас последняя версия (${updateStatus.currentVersion}).`}
            </p>
            {updateInstall?.phase === 'downloading' && (
              <div className="mt-2 h-1.5 w-56 max-w-full rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={updateInstall.percent}>
                <div className="h-full rounded-full" style={{ width: `${updateInstall.percent}%`, backgroundColor: accentColor }} />
              </div>
            )}
            {!updateInstall && updateStatus?.checkedAt && !updateStatus.error && (
              <p className="text-[11px] text-zinc-600 mt-0.5">
                Проверено в {new Date(updateStatus.checkedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                {updateStatus.updateAvailable && updateStatus.assetSize ? ` · ${(updateStatus.assetSize / 1024 / 1024).toFixed(0)} МБ` : ''}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {updateInstall?.phase === 'ready' && (
              <button
                type="button"
                onClick={() => onInstallUpdate?.()}
                style={{ backgroundColor: accentColor }}
                className="h-8 px-3.5 rounded-xl hover:brightness-110 text-xs font-semibold text-white cursor-pointer inline-flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Перезапустить и обновить
              </button>
            )}
            {!updateInstall && updateStatus?.updateAvailable && (
              <button
                type="button"
                onClick={handleOpenUpdatePage}
                className="h-8 px-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] border border-white/[0.09] text-xs font-medium text-zinc-200 cursor-pointer inline-flex items-center gap-2"
                title="Автоматическая установка недоступна в этой копии — скачайте установщик вручную"
              >
                <Download className="w-3.5 h-3.5" />
                Скачать вручную
              </button>
            )}
            {!updateInstall && (
              <button
                type="button"
                onClick={() => void handleCheckForUpdates()}
                disabled={checkingUpdate}
                className="h-8 px-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] border border-white/[0.09] text-xs font-medium text-zinc-200 disabled:opacity-50 cursor-pointer"
              >
                {checkingUpdate ? 'Проверяю…' : 'Проверить сейчас'}
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-white/5 pt-2.5">
          <label htmlFor="auto-update-check" className="text-xs text-zinc-300">
            Искать и скачивать обновления автоматически<br />
            <span className="text-[11px] text-zinc-500">При запуске Driftune проверяет новую версию и скачивает её в фоне. Устанавливается она, когда вы закроете приложение; само оно не перезапускается.</span>
          </label>
          <button
            id="auto-update-check"
            type="button"
            role="switch"
            aria-checked={draft.autoUpdateCheck !== false}
            aria-label="Искать и скачивать обновления автоматически"
            onClick={() => {
              const next = { ...draft, autoUpdateCheck: draft.autoUpdateCheck === false };
              setDraft(next);
              void onSaveAndApply(next);
            }}
            className={`w-10 h-6 p-1 rounded-full flex items-center shrink-0 transition cursor-pointer ${draft.autoUpdateCheck !== false ? 'wc-accent-btn' : 'bg-[color-mix(in_srgb,var(--wc-accent)_30%,transparent)]'}`}
          >
            <span className={`h-4 w-4 rounded-full bg-white ${draft.autoUpdateCheck !== false ? 'translate-x-4' : ''}`} />
          </button>
        </div>
      </section>

      <section className="px-4 py-3 rounded-2xl border border-white/10 text-xs text-zinc-500 space-y-1.5" aria-label="Правовая информация">
        <p className="text-zinc-300 font-medium">Правовая информация</p>
        <p>Driftune — неофициальный клиент, не связан с SoundCloud и не одобрен им. Используйте только свой аккаунт и соблюдайте условия SoundCloud. Приложение бесплатное, распространяется по лицензии MIT «как есть», без гарантий.</p>
        <p>Конфиденциальность: у приложения нет сервера автора, аналитики и рекламы. Токен и cookie входа хранятся только на этом компьютере. Запросы идут в SoundCloud, на lrclib.net (тексты песен) и в выбранный вами прокси. Выход из аккаунта удаляет токен и cookie входа. Полные тексты лежат в папке «legal» рядом с приложением и в репозитории проекта.</p>
      </section>
      <section className="px-4 py-3 rounded-2xl border border-white/10 text-xs text-zinc-500" aria-label="Кредиты">Driftune {version} · Кредиты · <span className="text-zinc-300">Leather Robot</span></section>
    </div>
  );
};
