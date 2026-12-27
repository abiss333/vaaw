import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import {
  createDefaultUiCustomization,
  normalizeUiCustomization,
} from '../shared/customization';
import { normalizeCrossfadeSec } from '../shared/crossfade';
import { normalizeEqualizerSettings } from '../shared/equalizer';
import {
  normalizeLastfmScrobbleItem,
  trimLastfmQueue,
  type LastfmScrobbleItem,
} from '../shared/lastfm';
import { normalizeShortcutBindings } from '../shared/shortcuts';
import { normalizeProxyProfileNames } from '../shared/proxyProfiles';
import type { AppSettings, ScPlayHistoryEntry, ScTrack, ScUser } from '../shared/types';
import { t } from '../i18n';

/**
 * The ui theme lives inside the main config, but this tiny sidecar file is
 * rewritten on every settings save so the theme survives even if the main
 * config file is lost, renamed by a migration, or recreated during an app
 * update (e.g. product/folder renames). On load, a missing ui in the main
 * config is recovered from this backup.
 */
export const UI_BACKUP_FILE_NAME = 'driftune-ui-customization.json';

/** Побочный бэкап основного конфига: туда уходит предыдущее состояние перед каждым сохранением. */
export const CONFIG_BACKUP_FILE_NAME = 'driftune-config.json.bak';

/**
 * Секреты в конфиге (uri подписки, proxyUrl с учёткой) хранятся только в зашифрованном
 * виде: safeStorage (DPAPI на Windows) + префикс enc:v1:. В памяти — всегда расшифрованные
 * значения, шифрование происходит только на границе записи файла. Без safeStorage
 * (например, тесты/Linux без keyring) — обратная совместимость: plaintext как раньше.
 * Исключение: OAuth-токен SoundCloud при недоступном шифровании на диск НЕ пишется —
 * он остаётся только в cookie сессии Electron; при старте oauthTokenPlain вычищается миграцией.
 */
const SECRET_FIELD_PREFIX = 'enc:v1:';

function encryptAtRest(value: string): string {
  if (!value) return value;
  if (value.startsWith(SECRET_FIELD_PREFIX)) return value;
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return SECRET_FIELD_PREFIX + safeStorage.encryptString(value).toString('base64');
    }
  } catch {
    // safeStorage недоступен — пишем как есть (как и раньше)
  }
  return value;
}

function decryptAtRest(value: string): string {
  if (!value || !value.startsWith(SECRET_FIELD_PREFIX)) return value;
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(value.slice(SECRET_FIELD_PREFIX.length), 'base64'));
    }
  } catch {
    // Повреждённое или чужое значение — не крашим загрузку, просто теряем ссылку
    return '';
  }
  return '';
}

function mapProfilesAtRest<T extends { uri: string; proxyUrl: string }>(profiles: T[] | undefined, map: (v: string) => string): T[] | undefined {
  if (!Array.isArray(profiles)) return profiles;
  return profiles.map((profile) => ({
    ...profile,
    uri: typeof profile.uri === 'string' ? map(profile.uri) : profile.uri,
    proxyUrl: typeof profile.proxyUrl === 'string' ? map(profile.proxyUrl) : profile.proxyUrl,
    ...(typeof (profile as { subscriptionUrl?: unknown }).subscriptionUrl === 'string'
      ? { subscriptionUrl: map((profile as { subscriptionUrl?: string }).subscriptionUrl as string) }
      : {}),
  }));
}

export interface PersistedStoreData {
  sessionCookieHash?: string;
  oauthTokenEncrypted?: string;
  oauthTokenPlain?: string;
  /** Last.fm: ключ сессии; на диск — только шифртекст safeStorage, plain живёт только в памяти. */
  lastfmSessionKeyEncrypted?: string;
  lastfmSessionKeyPlain?: string;
  lastfmUsername?: string;
  /** Last.fm: очередь неотправленных скрабблов (повтор при следующем запуске/треке). */
  lastfmQueue?: LastfmScrobbleItem[];
  clientId?: string;
  userProfile?: ScUser | null;
  accountIds?: { userId: number; likes: number[]; reposts: number[]; following: number[] };
  demoMode?: boolean;
  playHistory?: ScPlayHistoryEntry[];
  settings: AppSettings;
}

export function createDefaultSettings(): AppSettings {
  return {
    activeProfileId: 'singbox-vless',
    profiles: [
      {
        id: 'singbox-vless',
        name: t('network.providerLinkProfile'),
        mode: 'singbox-uri',
        proxyUrl: '',
        uri: '',
        localPort: 17890,
      },
      {
        id: 'local-socks',
        name: t('network.localSocksProfile'),
        mode: 'proxy',
        proxyUrl: 'socks5://127.0.0.1:10808',
        uri: '',
        localPort: 17890,
      },
      {
        id: 'direct',
        name: t('network.directProfileName'),
        mode: 'direct',
        proxyUrl: '',
        uri: '',
        localPort: 17890,
      },
    ],
    keepSessionAlive: false,
    audioQuality: 'auto',
    minimizeToTray: true,
    globalShortcuts: true,
    autoUpdateCheck: true,
    volume: 0.85,
    autoConnectProxy: true,
    autoBypassGeoBlocked: true,
    ui: createDefaultUiCustomization(),
    crossfadeSec: 0,
  };
}

/** One-time rename of the pre-rename config file ('wavecloud-config.json'). Keeps existing settings. */
function migrateLegacyConfigFile(dir: string, newFilePath: string): void {
  try {
    const legacyFilePath = path.join(dir, 'wavecloud-config.json');
    if (!fs.existsSync(newFilePath) && fs.existsSync(legacyFilePath)) {
      fs.renameSync(legacyFilePath, newFilePath);
    }
  } catch {
    // best effort — load() falls back to defaults if anything goes wrong
  }
}

export class AppStore {
  private filePath: string;
  private uiBackupPath: string;
  private dir: string;
  private data: PersistedStoreData;

  constructor(customDir?: string) {
    this.dir = customDir || app.getPath('userData');
    fs.mkdirSync(this.dir, { recursive: true });
    this.filePath = path.join(this.dir, 'driftune-config.json');
    this.uiBackupPath = path.join(this.dir, UI_BACKUP_FILE_NAME);
    migrateLegacyConfigFile(this.dir, this.filePath);
    this.data = this.load();
    this.migrateOAuthTokenAtRest();
  }

  /** Прочитать и провалидировать конфиг: основной файл, при битости — .bak предыдущего сохранения. */
  private readConfigJson(): { raw: string; source: 'main' | 'bak' } | undefined {
    const backupPath = path.join(this.dir, CONFIG_BACKUP_FILE_NAME);
    for (const candidate of [this.filePath, backupPath] as const) {
      try {
        if (!fs.existsSync(candidate)) continue;
        const raw = fs.readFileSync(candidate, 'utf8');
        JSON.parse(raw); // валидация
        return { raw, source: candidate === this.filePath ? 'main' : 'bak' };
      } catch {
        // битый кандидат — пробуем следующий
      }
    }
    return undefined;
  }

  private load(): PersistedStoreData {
    try {
      const config = this.readConfigJson();
      if (config) {
        const raw = config.raw;
        const parsed = JSON.parse(raw) as Partial<PersistedStoreData>;
        const defaults = createDefaultSettings();
        const rawVol = parsed.settings?.volume;
        const safeVol =
          typeof rawVol === 'number' && Number.isFinite(rawVol)
            ? Math.max(0, Math.min(1, rawVol))
            : defaults.volume;
        const {
          shortcutBindings: _rawShortcutBindings,
          rememberPlayerState: _rawRememberPlayerState,
          ...parsedSettingsClean
        } = (parsed.settings || {}) as typeof parsed.settings & { shortcutBindings?: unknown; rememberPlayerState?: unknown };
        // Если ui-темы нет в основном конфиге (например, конфиг пересоздан при обновлении),
        // восстанавливаем её из sidecar-бэкапа, сохранённого при прошлом сохранении настроек.
        const configUi = parsed.settings?.ui;
        const recoveredUi = configUi ?? (this.readUiBackup() as Parameters<typeof normalizeUiCustomization>[0]);
        const ui = normalizeUiCustomization(recoveredUi);
        this.writeUiBackup(ui);
        const shortcutBindings = normalizeShortcutBindings(parsed.settings?.shortcutBindings);
        const rememberPlayerState =
          typeof parsed.settings?.rememberPlayerState === 'boolean'
            ? parsed.settings.rememberPlayerState
            : undefined;
        return {
          ...parsed,
          settings: {
            ...defaults,
            ...parsedSettingsClean,
            audioQuality: 'auto',
            minimizeToTray: true,
            globalShortcuts: true,
            autoBypassGeoBlocked:
              parsed.settings?.autoBypassGeoBlocked ?? defaults.autoBypassGeoBlocked,
            volume: safeVol,
            profiles: mapProfilesAtRest(normalizeProxyProfileNames(parsed.settings?.profiles?.length ? parsed.settings.profiles : defaults.profiles), decryptAtRest) ?? normalizeProxyProfileNames(defaults.profiles),
            ui,
            crossfadeSec: normalizeCrossfadeSec(parsed.settings?.crossfadeSec),
            equalizer: normalizeEqualizerSettings(parsed.settings?.equalizer),
            ...(shortcutBindings ? { shortcutBindings } : {}),
            ...(rememberPlayerState !== undefined ? { rememberPlayerState } : {}),
          },
        };
      }
    } catch {
      // Fallback to fresh defaults if corrupted
    }
    const defaults = createDefaultSettings();
    // Конфига нет вообще — пробуем восстановить тему из бэкапа (страховка от потери конфига при обновлении).
    const recoveredUi = this.readUiBackup() as Parameters<typeof normalizeUiCustomization>[0];
    if (recoveredUi) {
      defaults.ui = normalizeUiCustomization(recoveredUi);
    }
    return {
      settings: defaults,
      userProfile: null,
      demoMode: false,
    };
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const atRest = JSON.parse(JSON.stringify(this.data)) as PersistedStoreData;
    // OAuth-токен никогда не уходит на диск открытым текстом: при доступном шифровании —
    // апгрейд в шифртекст, иначе — удаляем поле (токен живёт в cookie сессии Electron).
    if (typeof atRest.oauthTokenPlain === 'string' && atRest.oauthTokenPlain) {
      if (this.isStorageEncryptionAvailable()) {
        atRest.oauthTokenEncrypted = this.encryptToken(atRest.oauthTokenPlain) ?? atRest.oauthTokenEncrypted;
      }
      delete atRest.oauthTokenPlain;
    }
    // Ключ сессии Last.fm в открытом виде на диск не попадает (как oauthTokenPlain выше).
    if (typeof atRest.lastfmSessionKeyPlain === 'string') {
      delete atRest.lastfmSessionKeyPlain;
    }
    if (atRest.settings?.profiles) {
      atRest.settings = {
        ...atRest.settings,
        profiles: mapProfilesAtRest(atRest.settings.profiles, encryptAtRest) ?? atRest.settings.profiles,
      };
    }
    const text = JSON.stringify(atRest, null, 2);
    // .bak = предыдущее состояние конфига (до успеха записи). Best effort — не мешаем сохранению.
    const backupPath = path.join(this.dir, CONFIG_BACKUP_FILE_NAME);
    try {
      if (fs.existsSync(this.filePath)) fs.copyFileSync(this.filePath, backupPath);
    } catch {
      // best effort
    }
    // Атомарная запись: временный файл + rename, чтобы при сбое не остался обрезанный конфиг.
    const tmpPath = `${this.filePath}.tmp-${process.pid}`;
    try {
      fs.writeFileSync(tmpPath, text, 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      try { fs.rmSync(tmpPath, { force: true }); } catch { /* ignore */ }
      throw err;
    }
  }

  private isStorageEncryptionAvailable(): boolean {
    try {
      return safeStorage.isEncryptionAvailable();
    } catch {
      return false;
    }
  }

  /** Публичная проверка: защита хранилища доступна. Для UI-заметки о недоступности. */
  isStorageProtectionAvailable(): boolean {
    return this.isStorageEncryptionAvailable();
  }

  private encryptToken(token: string): string | null {
    try {
      if (this.isStorageEncryptionAvailable()) {
        return safeStorage.encryptString(token).toString('base64');
      }
    } catch {
      // шифрование недоступно — вызывающий решит, что делать с открытым значением
    }
    return null;
  }

  /**
   * Миграция при запуске: открытый токен из старого конфига — перешифровать (если можно)
   * или выбросить (если нельзя); в .bak открытого токена тоже не должно остаться.
   */
  private migrateOAuthTokenAtRest(): void {
    let migrated = false;
    const plain = this.data.oauthTokenPlain;
    if (typeof plain === 'string' && plain) {
      const encrypted = this.encryptToken(plain);
      if (encrypted) {
        this.data.oauthTokenEncrypted = encrypted;
      } else {
        // Шифрование недоступно: токен не сохраняем — он остаётся в cookie сессии Electron.
        console.warn('[driftune] Защищённое хранилище недоступно: токен входа не сохраняется на диск');
      }
      delete this.data.oauthTokenPlain;
      migrated = true;
    }
    if (migrated) {
      this.save();
    }
    // .bak может держать старый открытый токен даже если основной конфиг чист — вычищаем всегда.
    this.scrubConfigBackup();
  }

  private scrubConfigBackup(): void {
    const backupPath = path.join(this.dir, CONFIG_BACKUP_FILE_NAME);
    try {
      if (!fs.existsSync(backupPath)) return;
      const raw = fs.readFileSync(backupPath, 'utf8');
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        // Битый .bak — JSON не разобрать; токен открытого текста оттуда не извлечь структурно. Оставляем как есть.
        return;
      }
      if (!parsed || typeof parsed !== 'object') return;
      const plain = parsed.oauthTokenPlain;
      if (typeof plain === 'string' && plain) {
        const encrypted = this.encryptToken(plain);
        if (encrypted && typeof parsed.oauthTokenEncrypted !== 'string') {
          parsed.oauthTokenEncrypted = encrypted;
        }
        delete parsed.oauthTokenPlain;
        fs.writeFileSync(backupPath, JSON.stringify(parsed, null, 2), 'utf8');
      }
    } catch {
      // best effort — миграция не должна мешать запуску
    }
  }

  private readUiBackup(): unknown {
    try {
      if (!fs.existsSync(this.uiBackupPath)) return undefined;
      return (JSON.parse(fs.readFileSync(this.uiBackupPath, 'utf8')) as { ui?: unknown })?.ui;
    } catch {
      return undefined;
    }
  }

  private writeUiBackup(ui: unknown): void {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(this.uiBackupPath, JSON.stringify({ ui }, null, 2), 'utf8');
    } catch {
      // best effort — the main config still holds the theme
    }
  }

  getSessionCookieHash(): string | undefined { return this.data.sessionCookieHash; }
  setSessionCookieHash(hash: string): void { this.data.sessionCookieHash = hash; this.save(); }

  getSettings(): AppSettings {
    return this.data.settings;
  }

  saveSettings(settings: AppSettings): AppSettings {
    const safeVol =
      typeof settings.volume === 'number' && Number.isFinite(settings.volume)
        ? Math.max(0, Math.min(1, settings.volume))
        : this.data.settings.volume;
    const previousUi = this.data.settings?.ui;
    const nextUi = normalizeUiCustomization(settings.ui ?? previousUi);
    const shortcutBindings = normalizeShortcutBindings(settings.shortcutBindings);
    const rememberPlayerState =
      typeof settings.rememberPlayerState === 'boolean' ? settings.rememberPlayerState : undefined;
    const { shortcutBindings: _dropBrokenBindings, rememberPlayerState: _dropBrokenPlayerFlag, ...settingsWithoutShortcutBits } =
      settings as AppSettings & { shortcutBindings?: unknown; rememberPlayerState?: unknown };
    const outputDeviceId = typeof settings.outputDeviceId === 'string'
      && settings.outputDeviceId.length > 0
      && settings.outputDeviceId.length <= 512
      // deviceId — opaque-токен Chromium: управляющие символы не допускаем
      // eslint-disable-next-line no-control-regex
      && !/[\x00-\x1f\x7f]/.test(settings.outputDeviceId)
      ? settings.outputDeviceId
      : undefined;
    const { outputDeviceId: _dropInvalidSink, ...settingsWithoutSinkBits } = settingsWithoutShortcutBits as AppSettings & { outputDeviceId?: unknown };
    this.data.settings = {
      ...settingsWithoutSinkBits,
      ...(outputDeviceId ? { outputDeviceId } : {}),
      profiles: normalizeProxyProfileNames(settings.profiles),
      audioQuality: 'auto',
      minimizeToTray: true,
      globalShortcuts: true,
      volume: safeVol,
      ui: nextUi,
      crossfadeSec: normalizeCrossfadeSec(settings.crossfadeSec),
      equalizer: normalizeEqualizerSettings(settings.equalizer),
      trackChangeNotification: settings.trackChangeNotification === true,
      ...(shortcutBindings ? { shortcutBindings } : {}),
      ...(rememberPlayerState !== undefined ? { rememberPlayerState } : {}),
    };
    this.writeUiBackup(nextUi);
    this.save();
    return this.data.settings;
  }

  setVolume(volume: number): void {
    if (!Number.isFinite(volume)) return;
    this.data.settings.volume = Math.max(0, Math.min(1, volume));
    this.save();
  }

  getClientId(): string | undefined {
    return this.data.clientId;
  }

  setClientId(clientId: string): void {
    this.data.clientId = clientId;
    this.save();
  }

  getAccountIds() { return this.data.accountIds; }

  setAccountIds(ids: NonNullable<PersistedStoreData['accountIds']>): void {
    this.data.accountIds = ids;
    this.save();
  }

  getUserProfile(): ScUser | null {
    return this.data.userProfile ?? null;
  }

  setUserProfile(user: ScUser | null): void {
    this.data.userProfile = user;
    this.save();
  }

  getDemoMode(): boolean {
    return Boolean(this.data.demoMode);
  }

  setDemoMode(enabled: boolean): void {
    this.data.demoMode = enabled;
    this.save();
  }

  getLocalPlayHistory(): ScPlayHistoryEntry[] {
    return Array.isArray(this.data.playHistory) ? this.data.playHistory : [];
  }

  recordLocalPlayHistory(track: ScTrack): void {
    if (!track?.id) return;
    const entry: ScPlayHistoryEntry = {
      played_at: Date.now(),
      track_id: track.id,
      track,
    };
    const existing = this.getLocalPlayHistory().filter((h) => h.track_id !== track.id);
    this.data.playHistory = [entry, ...existing].slice(0, 150);
    this.save();
  }

  clearLocalPlayHistory(): void {
    delete this.data.playHistory;
    this.save();
  }

  getLastfmSessionKey(): string | null {
    if (this.data.lastfmSessionKeyEncrypted) {
      if (this.isStorageEncryptionAvailable()) {
        try {
          return safeStorage.decryptString(Buffer.from(this.data.lastfmSessionKeyEncrypted, 'base64'));
        } catch {
          return null;
        }
      }
      return null;
    }
    // Ключ в памяти (шифрование недоступно): на диск не попадает никогда.
    return this.data.lastfmSessionKeyPlain || null;
  }

  setLastfmCredentials(sessionKey: string, username: string): void {
    const encrypted = this.encryptToken(sessionKey);
    if (encrypted) {
      this.data.lastfmSessionKeyEncrypted = encrypted;
      delete this.data.lastfmSessionKeyPlain;
    } else {
      // Шифрование недоступно: ключ живёт только в памяти до перезапуска.
      delete this.data.lastfmSessionKeyEncrypted;
      this.data.lastfmSessionKeyPlain = sessionKey;
    }
    this.data.lastfmUsername = username;
    this.save();
  }

  clearLastfmCredentials(): void {
    delete this.data.lastfmSessionKeyEncrypted;
    delete this.data.lastfmSessionKeyPlain;
    delete this.data.lastfmUsername;
    delete this.data.lastfmQueue;
    this.save();
  }

  getLastfmUsername(): string | undefined {
    return typeof this.data.lastfmUsername === 'string' && this.data.lastfmUsername ? this.data.lastfmUsername : undefined;
  }

  getLastfmQueue(): LastfmScrobbleItem[] {
    if (!Array.isArray(this.data.lastfmQueue)) return [];
    const nowSec = Math.floor(Date.now() / 1000);
    const items: LastfmScrobbleItem[] = [];
    for (const raw of this.data.lastfmQueue) {
      const item = normalizeLastfmScrobbleItem(raw, nowSec);
      if (item) items.push(item);
    }
    return trimLastfmQueue(items);
  }

  setLastfmQueue(queue: LastfmScrobbleItem[]): void {
    const trimmed = trimLastfmQueue(queue);
    if (trimmed.length > 0) {
      this.data.lastfmQueue = trimmed;
    } else {
      delete this.data.lastfmQueue;
    }
    this.save();
  }

  getOAuthToken(): string | null {
    if (this.data.oauthTokenEncrypted) {
      if (this.isStorageEncryptionAvailable()) {
        try {
          const buf = Buffer.from(this.data.oauthTokenEncrypted, 'base64');
          return safeStorage.decryptString(buf);
        } catch {
          // Повреждённый шифртекст — как отсутствующий токен
          return null;
        }
      }
      return null;
    }
    // Токен в памяти (шифрование недоступно): на диск не попадает никогда.
    return this.data.oauthTokenPlain || null;
  }

  setOAuthToken(token: string | null): void {
    if (!token) {
      delete this.data.oauthTokenEncrypted;
      delete this.data.oauthTokenPlain;
      this.save();
      return;
    }

    const encrypted = this.encryptToken(token);
    if (encrypted) {
      this.data.oauthTokenEncrypted = encrypted;
      delete this.data.oauthTokenPlain;
    } else {
      // Шифрование недоступно: токен только в памяти (cookie сессии) — не в файле и не в .bak.
      this.data.oauthTokenPlain = token;
      delete this.data.oauthTokenEncrypted;
    }
    this.save();
  }
}
