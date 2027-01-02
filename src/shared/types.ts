import type { ShortcutBindings, ShortcutRegistrationStatus } from './shortcuts';
import type { LoginProvider } from './auth';
import type { UiCustomizationSettings } from './customization';
import type { WaveGenerationParams, WaveGenerationResult } from './wave';
import type { UpdateStatus } from './update';

export type ProxyMode = 'direct' | 'proxy' | 'singbox-uri';

export interface ProxyProfile {
  id: string;
  name: string;
  mode: ProxyMode;
  proxyUrl: string; // e.g., socks5://127.0.0.1:1080 or http://user:pass@host:port
  uri: string; // e.g., vless://... or ss://... or trojan://... or vmess://...
  localPort: number; // local sing-box socks/http mixed port (default 17890)
  subscriptionUrl?: string; // optional https://... subscription source
  /** Режим совместимости: фрагментация TLS-рукопожатия в sing-box (fragment + fragment_fallback_delay). Только singbox-uri, по умолчанию выключено. */
  tlsFragment?: boolean;
  /** Фрагментация TLS-записи клиента (record_fragment; поле есть в sing-box 1.14). */
  recordFragment?: boolean;
  /** Отключить мультиплексирование в outbound sing-box. */
  disableMultiplex?: boolean;
  /** Выключить TCP Fast Open в outbound sing-box. */
  disableTcpFastOpen?: boolean;
  /** Отпечаток uTLS, выбранный пользователем (перекрывает fp из ссылки). Меняется только вручную. */
  utlsFingerprint?: string;
}

export type NetworkFailureReason =
  | 'tls'
  | 'timeout'
  | 'reset'
  | 'proxy-refused'
  | 'no-route'
  | 'dns'
  | 'http'
  | 'other';

export interface NetworkDiagnostics {
  proxyReachable: boolean;
  webReachable: boolean;
  apiReachable: boolean;
  cdnReachable: boolean;
  /** Результат DNS-проверки адреса soundcloud.com (локальный резолвер). */
  dnsReachable?: boolean;
  /** DNS адреса сервера прокси (встроенный sing-box): хоть один резолвер ответил. */
  proxyDnsReachable?: boolean;
  /** Кто ответил: 'system' или IP публичного резолвера. */
  proxyDnsResolver?: string;
  /** Проверяемый адрес сервера прокси (домен или IP из URI профиля). */
  proxyDnsHost?: string;
  latencyMs?: number;
  /** Причина отказа одним кодом (обрыв TLS, таймаут, reset, отказ прокси, нет маршрута…) — для раздела диагностики и отчёта поддержки. */
  failureReason?: NetworkFailureReason;
  clientIdValid?: boolean;
  error?: string;
  checkedAt: number;
}

export interface ConnectionStatus {
  state: 'disconnected' | 'connecting' | 'connected' | 'error';
  activeMode: ProxyMode;
  activeProfileName: string;
  localEndpoint?: string;
  singBoxAvailable: boolean;
  singBoxPath?: string;
  singBoxVersion?: string;
  lastError?: string;
  logs: string[];
  diagnostics?: NetworkDiagnostics;
  /** Текущая фаза подключения — локализованная строка для хедера и настроек сети. */
  phase?: string;
  /** Какой попыткой проверки туннеля завершилось/идёт подключение (1 — сразу, 2/3 — после повтора). */
  attempt?: number;
  /** Подозрение на конфликт с локальным DPI-обходчиком (детект только локально: логи sing-box, процессы, служба WinDivert). */
  dpiConflict?: { sources: Array<'logs' | 'process' | 'service'> };
  /** Сколько раз подряд REALITY-рукопожатие падало при применении этого профиля (подсказка про отпечаток TLS). */
  handshakeFailures?: number;
}

export interface ScComment {
  id: number;
  body: string;
  created_at: string;
  timestamp?: number | null;
  user: ScUser;
}

export interface ScUser {
  permalink?: string;
  id: number;
  urn?: string;
  username: string;
  /** Дата регистрации аккаунта (SoundCloud created_at), если API её отдаёт. */
  created_at?: string;
  full_name?: string;
  first_name?: string;
  last_name?: string;
  avatar_url: string;
  permalink_url: string;
  description?: string | null;
  city?: string | null;
  country_code?: string | null;
  verified?: boolean;
  badges?: {
    pro?: boolean;
    pro_unlimited?: boolean;
    verified?: boolean;
  };
  followers_count: number;
  followings_count: number;
  likes_count?: number;
  playlist_likes_count?: number;
  playlist_count?: number;
  reposts_count?: number;
  track_count?: number;
  visuals?: {
    visuals?: Array<{ visual_url?: string }>;
  } | Array<{ visual_url?: string }>;
}

export interface ScTranscodingFormat {
  protocol: 'hls' | 'progressive' | 'cbc-encrypted-hls' | 'ctr-encrypted-hls' | string;
  mime_type: string;
}

export interface ScTranscoding {
  url: string;
  preset: string;
  duration: number;
  snipped: boolean;
  format: ScTranscodingFormat;
  quality?: string;
  is_legacy_transcoding?: boolean;
}

export interface ScTrack {
  id: number;
  urn: string;
  title: string;
  permalink_url: string;
  artwork_url: string | null;
  waveform_url?: string | null;
  description?: string | null;
  duration: number; // ms
  full_duration?: number; // ms
  genre?: string | null;
  tag_list?: string;
  likes_count?: number;
  playback_count?: number;
  reposts_count?: number;
  comment_count?: number;
  created_at?: string;
  display_date?: string;
  streamable?: boolean;
  policy?: string;
  track_authorization?: string;
  user: {
    id: number;
    username: string;
    avatar_url?: string;
    permalink_url?: string;
    verified?: boolean;
  };
  media?: {
    transcodings: ScTranscoding[];
  };
  demoSynth?: {
    bpm: number;
    rootHz: number;
    chord: number[];
    accent: string;
  };
}

export interface ScLikedTrackEntry {
  created_at: string;
  kind: 'like';
  track: ScTrack;
}

export interface ScPlayHistoryEntry {
  played_at: number; // unix ms
  track_id: number;
  track: ScTrack;
}

export interface ScStreamItem {
  type: 'track' | 'track-repost' | 'playlist' | 'playlist-repost' | string;
  created_at: string;
  uuid: string;
  user?: {
    id: number;
    username: string;
    avatar_url?: string;
  };
  track?: ScTrack;
  playlist?: ScPlaylist;
}

export interface ScPlaylist {
  id: number | string;
  urn?: string;
  title: string;
  permalink_url: string;
  artwork_url: string | null;
  description?: string | null;
  duration: number;
  track_count: number;
  likes_count?: number;
  reposts_count?: number;
  is_album?: boolean;
  sharing?: 'public' | 'private' | string;
  created_at?: string;
  user: {
    id: number;
    username: string;
    avatar_url?: string;
    verified?: boolean;
  };
  tracks?: ScTrack[];
}

export interface ScSelectionCard {
  key: string; // numeric id string or system-playlist urn
  title: string;
  description?: string | null;
  artwork_url: string | null;
  track_count?: number;
  subtitle?: string;
  isAlbum?: boolean;
}

export interface ScSelectionSection {
  id: string;
  title: string;
  description?: string | null;
  items: ScSelectionCard[];
}

export interface ScRecommendationsBundle {
  selections: ScSelectionSection[];
  albums?: ScSelectionCard[];
  relatedTracks: ScTrack[];
  relatedSeedTrack?: ScTrack | null;
  trendingTracks: ScTrack[];
  genre: string;
}

export type ScNotificationFilter = 'all' | 'likes' | 'reposts' | 'follows' | 'comments';

export interface ScNotificationItem {
  id: string;
  type:
    | 'track-like'
    | 'track-repost'
    | 'playlist-like'
    | 'playlist-repost'
    | 'comment'
    | 'mention'
    | 'follow'
    | 'affiliation'
    | 'track'
    | string;
  created_at: string;
  text?: string;
  user?: {
    id: number;
    username: string;
    avatar_url?: string;
    verified?: boolean;
  } | null;
  track?: ScTrack | null;
  playlist?: ScPlaylist | null;
}

/**
 * Вложение трека в личном сообщении. Источник — либо локальная отправка из клиента
 * (поля заполнены из объекта трека), либо разбор ссылки в тексте сообщения
 * (только permalinkUrl до ленивого resolve). Структурированного поля attachment
 * в API сообщений SoundCloud не подтверждено — см. shared/messageTrack.ts.
 */
export interface ScMessageTrackAttachment {
  type: 'track';
  /** Нормализованный permalink трека; отсутствует, если трек локальный (например, демо). */
  permalinkUrl?: string | null;
  trackId?: number | null;
  title?: string | null;
  artist?: string | null;
  artworkUrl?: string | null;
  durationMs?: number | null;
}

export interface ScMessage {
  id: string;
  conversation_id: string;
  sender_urn?: string;
  sender?: ScUser | null;
  content: string;
  sent_at: string;
  attachment?: ScMessageTrackAttachment | null;
}

export interface ScConversation {
  id: string;
  read: boolean;
  users: ScUser[];
  otherUser?: ScUser | null;
  last_message?: ScMessage | null;
  started_at?: string;
}

export interface ScUserProfileData {
  user: ScUser;
  tracks: PaginatedResult<ScTrack>;
  playlists: ScPlaylist[];
  likes: PaginatedResult<ScLikedTrackEntry>;
  reposts: PaginatedResult<ScStreamItem>;
}

export interface ScWaveformData {
  width: number;
  height: number;
  samples: number[];
}

export interface PaginatedResult<T> {
  items: T[];
  nextHref: string | null;
}

export interface ScAuthState {
  isAuthenticated: boolean;
  isDemoMode: boolean;
  user: ScUser | null;
  hasClientId: boolean;
  likedTrackIds: number[];
  repostedTrackIds: number[];
  followingUserIds: number[];
  error?: string;
  /** false, если Windows не даёт защитить файл настроек (DPAPI недоступна) — токен не хранится на диске. */
  storageEncryptionAvailable?: boolean;
}

export interface EqualizerSettings {
  enabled: boolean;
  presetId: string;
  bands: number[]; // 10 полос, дБ (-12 .. +12)
}

export interface AppSettings {
  keepSessionAlive?: boolean;
  discordActivityEnabled?: boolean;
  useCloudflareDns?: boolean;
  discordApplicationId?: string;
  activeProfileId: string;
  profiles: ProxyProfile[];
  audioQuality: 'auto' | 'hls' | 'progressive';
  minimizeToTray: boolean;
  globalShortcuts: boolean;
  volume: number;
  autoConnectProxy: boolean;
  autoBypassGeoBlocked?: boolean;
  ui?: UiCustomizationSettings;
  /** Проверять наличие новых версий при запуске. По умолчанию включено. */
  autoUpdateCheck?: boolean;
  /** Кроссфейд между треками, секунд (0 — выключен, 5–12 — включён). */
  crossfadeSec?: number;
  /** Интересы, выбранные при первом запуске. Локальный холодный старт волны; на сервер не отправляются. */
  coldStartInterests?: string[];
  /** Мастер «Первого запуска» завершён (показан один раз; можно открыть заново из настроек). */
  onboardingCompleted?: boolean;
  /** Пользовательские сочетания глобальных медиа-клавиш (только отклонения от стандарта). */
  shortcutBindings?: ShortcutBindings;
  /** «Запоминать очередь и позицию» — по умолчанию включено (undefined = включено). */
  rememberPlayerState?: boolean;
  /** Язык интерфейса: «auto» или код локали ('ru', 'en', 'uk', …). Отсутствует = auto (по системной локали). */
  language?: string;
  /** Уведомление Windows о смене трека, когда окно свёрнуто или в трее. По умолчанию выключено. */
  trackChangeNotification?: boolean;
  /** Эквалайзер: включён/пресет/полосы. Отсутствует = выключен, ровный тон. */
  equalizer?: EqualizerSettings;
  /** Устройство вывода звука (deviceId из enumerateDevices). Отсутствует = «По умолчанию (системное)». */
  outputDeviceId?: string;
}

export interface StreamResolveOptions {
  preferredProtocol?: 'hls' | 'progressive';
  forceProxyRelay?: boolean;
  skipOriginal?: boolean;
}

export interface StreamResolveResult {
  url: string;
  protocol: 'hls' | 'progressive';
  mimeType: string;
  preset: string;
  snipped: boolean;
}

export interface SearchResultBundle {
  tracks: ScTrack[];
  albums: ScPlaylist[];
  playlists: ScPlaylist[];
  users: ScUser[];
}

export interface ParsedProxySummary {
  valid: boolean;
  protocol?: 'vless' | 'shadowsocks' | 'trojan' | 'vmess' | 'hysteria2' | 'socks5' | 'http' | 'https';
  label?: string;
  server?: string;
  port?: number;
  security?: string;
  transport?: string;
  sni?: string;
  flow?: string;
  /** Ссылка содержит allowInsecure/insecure=1 — проверка сертификата будет отключена. */
  insecure?: boolean;
  /** Отпечаток uTLS из ссылки (нормализованный), если задан. */
  fp?: string;
  error?: string;
}

export interface ImportProxyUrlResult {
  profiles: ProxyProfile[];
  importedCount: number;
  sourceType: 'subscription' | 'uri';
  subscriptionTitle?: string;
}

export interface TrackLyricsLine {
  timeMs: number;
  text: string;
}

export interface TrackLyricsResult {
  trackId: number;
  source: 'description' | 'lrclib' | 'none';
  plainLyrics: string | null;
  syncedLines?: TrackLyricsLine[];
  description?: string | null;
  hasDescriptionLyrics: boolean;
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Фазы предъявления встроенной проверки DataDome (main → renderer). */
export type VerifySurfacePhase = 'loading' | 'waiting' | 'passed' | 'error' | 'ip-blocked' | 'timeout' | 'cancelled';

export interface DriftuneBridge {
  isElectron: boolean;
  /** Тестовая сборка («Driftune Test», маркер в asar): кастомная Студия вместо встроенной страницы. */
  isTestBuild: boolean;
  /** Сменить язык в главном процессе (трей, уведомления). Отсутствует в демо-режиме в браузере. */
  setLanguage?: (language: string) => Promise<unknown> | unknown;
  windowControl: (action: 'minimize' | 'maximize' | 'close' | 'quit') => Promise<void>;
  setMiniPlayerMode: (enabled: boolean) => Promise<void>;
  setAlwaysOnTop: (alwaysOnTop: boolean) => Promise<void>;
  getWindowBounds: () => Promise<WindowBounds | null>;
  resizeMiniWindow: (bounds: WindowBounds) => Promise<void>;
  getWindowMaximized: () => Promise<boolean>;
  onWindowMaximizedChange: (cb: (maximized: boolean) => void) => () => void;
  onTrayPlayerCommand: (cb: (command: 'toggle' | 'next' | 'prev' | 'stop') => void) => () => void;
  onNavCommand: (cb: (direction: 'back' | 'forward') => void) => () => void;

  getSettings: () => Promise<AppSettings>;
  saveSettings: (settings: AppSettings) => Promise<AppSettings>;
  saveVolume: (volume: number) => Promise<void>;
  /** Состояние регистрации настраиваемых горячих клавиш в main-процессе ('ok' — зарегистрировано, 'conflict' — занято). */
  getShortcutRegistrationStatus: () => Promise<ShortcutRegistrationStatus>;
  getConnectionStatus: () => Promise<ConnectionStatus>;
  applyNetworkProfile: (profileId?: string) => Promise<ConnectionStatus>;
  runDiagnostics: () => Promise<NetworkDiagnostics>;
  importProxyFromUrl: (urlOrText: string) => Promise<ImportProxyUrlResult>;
  onConnectionStatusChange: (cb: (status: ConnectionStatus) => void) => () => void;
  /** Сообщить main-процессу о переключении ОС online/offline (best-effort; без ответа). */
  reportOsNetworkChange?: (online: boolean) => void;

  onAuthStateChange: (cb: (state: ScAuthState) => void) => () => void;
  getAuthState: (refreshFromRemote?: boolean) => Promise<ScAuthState>;
  openLoginWindow: (provider?: LoginProvider) => Promise<ScAuthState>;
  loginWithToken: (token: string) => Promise<ScAuthState>;
  logout: () => Promise<ScAuthState>;
  enterDemoMode: (enabled: boolean) => Promise<ScAuthState>;

  getTrackLikes: (cursor?: string | null) => Promise<PaginatedResult<ScLikedTrackEntry>>;
  getPlayHistory: (cursor?: string | null) => Promise<PaginatedResult<ScPlayHistoryEntry>>;
  recordPlayHistory: (track: ScTrack) => Promise<void>;
  getStreamFeed: (cursor?: string | null) => Promise<PaginatedResult<ScStreamItem>>;
  getRecommendations: (genre?: string, seedTrack?: ScTrack | null) => Promise<ScRecommendationsBundle>;
  getMyWave: (params: WaveGenerationParams) => Promise<WaveGenerationResult>;
  getMyPlaylists: () => Promise<ScPlaylist[]>;
  getPlaylistDetails: (playlistKey: string | number) => Promise<ScPlaylist>;
  getSearchSuggestions: (query: string) => Promise<SearchResultBundle>;
  searchAll: (query: string) => Promise<SearchResultBundle>;
  toggleLikeTrack: (
    trackId: number,
    like: boolean
  ) => Promise<{ liked: boolean; likedTrackIds: number[] }>;
  toggleRepostTrack: (
    trackId: number,
    repost: boolean
  ) => Promise<{ reposted: boolean; repostedTrackIds: number[] }>;
  toggleFollowUser: (
    targetUserId: number,
    follow: boolean
  ) => Promise<{ following: boolean; followingUserIds: number[] }>;
  addTrackToPlaylist: (playlistId: number, trackId: number) => Promise<ScPlaylist>;
  removeTrackFromPlaylist: (playlistId: number, trackId: number) => Promise<ScPlaylist>;
  createPlaylist: (
    title: string,
    isPublic?: boolean,
    initialTrackId?: number
  ) => Promise<ScPlaylist>;
  getUserProfile: (userId: number) => Promise<ScUserProfileData>;
  getUserTracks: (userId: number, cursor?: string | null) => Promise<PaginatedResult<ScTrack>>;
  getUserLikes: (
    userId: number,
    cursor?: string | null
  ) => Promise<PaginatedResult<ScLikedTrackEntry>>;
  getUserReposts: (userId: number, cursor?: string | null) => Promise<PaginatedResult<ScStreamItem>>;
  getUserFollowers: (
    userId: number,
    cursor?: string | null,
    limit?: number
  ) => Promise<PaginatedResult<ScUser>>;
  getUserFollowings: (
    userId: number,
    cursor?: string | null,
    limit?: number
  ) => Promise<PaginatedResult<ScUser>>;
  getNotifications: (
    cursor?: string | null,
    filter?: ScNotificationFilter
  ) => Promise<PaginatedResult<ScNotificationItem>>;

  getConversations: (cursor?: string | null) => Promise<PaginatedResult<ScConversation>>;
  getUnreadConversationsCount: () => Promise<number>;
  getConversationMessages: (
    otherUserId: number,
    cursor?: string | null
  ) => Promise<PaginatedResult<ScMessage>>;
  sendMessage: (
    otherUserId: number,
    contents: string,
    track?: ScTrack | null
  ) => Promise<ScConversation>;
  /** Ленивый resolve пермалинка в трек (карточка вложения в переписке). null — не трек/не найден. */
  /** Свежие данные трека по id (страница трека). null — трек не найден/недоступен. */
  getTrackDetails: (trackId: number) => Promise<ScTrack | null>;
  resolveTrackPermalink: (url: string) => Promise<ScTrack | null>;
  markConversationRead: (otherUserId: number, read?: boolean) => Promise<void>;

  resolveTrackStream: (track: ScTrack, options?: StreamResolveOptions) => Promise<StreamResolveResult>;
  getWaveform: (waveformUrl: string) => Promise<ScWaveformData | null>;
  getTrackComments: (trackId: number, cursor?: string | null) => Promise<PaginatedResult<ScComment>>;
  postTrackComment: (trackId: number, body: string) => Promise<ScComment>;
  uploadProfileImage: (kind: 'avatar' | 'banner', dataUrl: string) => Promise<ScUser>;
  updateProfile: (expectedUserId: number, fields: import('./profileEdit').ProfileEditFields) => Promise<ScUser>;
  updateDiscordPresence: (activity: { title: string; artist: string; playing: boolean; position: number; duration: number; url?: string; artworkUrl?: string } | null) => Promise<string>;
  /** Уведомить main о смене трека (показ решает main по состоянию окна и настройке). */
  notifyTrackChanged: (info: { title: string; artist: string }) => Promise<boolean>;
  /** Last.fm: статус/подключение; события воспроизведения. Секция видна только при configured. */
  lastfmGetStatus: () => Promise<import('./lastfm').LastfmStatus>;
  lastfmConnect: () => Promise<import('./lastfm').LastfmStatus>;
  lastfmDisconnect: () => Promise<import('./lastfm').LastfmStatus>;
  lastfmNowPlaying: (info: import('./lastfm').LastfmTrackInfo) => Promise<boolean>;
  lastfmScrobble: (item: import('./lastfm').LastfmScrobbleItem) => Promise<boolean>;
  /** Встроенный вид SoundCloud (загрузка/редактирование треков) в главном окне. */
  uploadViewShow: (req: { url?: string; bounds: import('./uploadView').UploadViewBounds }) => Promise<boolean>;
  uploadViewSetBounds: (bounds: import('./uploadView').UploadViewBounds) => Promise<boolean>;
  uploadViewSetVisible: (visible: boolean) => Promise<boolean>;
  uploadViewNav: (action: 'back' | 'reload' | 'upload' | 'mytracks', url?: string) => Promise<boolean>;
  uploadViewDestroy: () => Promise<boolean>;
  onUploadViewStateChange: (cb: (state: import('./uploadView').UploadViewStateEvent) => void) => () => void;
  /** Открыть официальный адрес SoundCloud во внешнем браузере (проверяет main). */
  openExternalUrl: (url: string) => Promise<boolean>;
  /** Встроенная поверхность проверки DataDome в главном окне: rect «дырки» карточки (null — скрыть). */
  verifySetSurfaceRect: (input: { rect: { x: number; y: number; width: number; height: number }; uiScale: number } | null) => Promise<boolean>;
  verifyCancel: () => Promise<boolean>;
  verifyRefresh: () => Promise<boolean>;
  onVerifyStateChange: (cb: (state: { phase: VerifySurfacePhase }) => void) => () => void;
  getTrackLyrics: (track: ScTrack) => Promise<TrackLyricsResult>;

  checkForUpdates: () => Promise<UpdateStatus>;
  getUpdateStatus: () => Promise<UpdateStatus>;
  /** Скопировать санитизированный диагностический отчёт в буфер. */
  copySupportReport: (failureCategory?: string) => Promise<{ ok: boolean; chars?: number; error?: string }>;
  openUpdatePage: () => Promise<void>;
  onUpdateAvailable: (cb: (status: UpdateStatus) => void) => () => void;
  onUpdateDownloading: (cb: (version: string) => void) => () => void;
  onUpdateProgress: (cb: (info: { version: string; percent: number }) => void) => () => void;
  /** «Скачать обновление?» подтверждено: начать фоновое скачивание. */
  downloadUpdate: () => Promise<'started' | 'not-available' | 'unsupported'>;
}
