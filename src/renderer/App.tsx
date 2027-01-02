import { chooseShuffleNext, excludeQueueItems, moveQueueItem, movedIndex, removeQueueItem } from './utils/queueLogic';
import { normalizeCrossfadeSec, shouldTriggerCrossfade } from '../shared/crossfade';
import { normalizeEqualizerSettings } from '../shared/equalizer';
import { shouldScrobble } from '../shared/lastfm';
import { enumerateAudioOutputs, isSelectionMissing } from './services/audioOutput';
import { SessionExpiryController, isSessionExpired, isSessionContentAllowed } from '../shared/sessionExpiry';
import { allowedInWave } from './utils/waveExclusions';
import { CommentsModal, openTrackComments } from './components/CommentsModal';
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Clock,
  Disc3,
  Filter,
  Heart,
  History,
  ListMusic,
  Play,
  Rss,
  Search,
  Shield,
  Shuffle,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import {
  createDefaultUiCustomization,
  getSurfaceTheme,
  hexToRgba,
  mixWithWhite,
  normalizeUiCustomization,
  type UiCustomizationSettings,
} from '../shared/customization';
import { HealthBanner } from './components/HealthBanner';
import { NetworkDownBanner } from './components/NetworkDownBanner';
import {
  clearHealthSignals,
  getHealthVerdict,
  getHealthVersion,
  recordHealthSignal,
  subscribeHealth,
} from './services/healthStore';
import {
  WAVE_ACTIVITIES,
  WAVE_MOODS,
  buildFingerprintString,
  createDefaultWaveSettings,
  findWaveGenreOption,
  normalizeWaveSettings,
  type WaveSettings,
  type WaveTrackItem,
} from '../shared/wave';
import { dedupeFeedReposts } from '../shared/feed';
import { matchesBilingualQuery } from '../shared/translit';
import {
  readLongTrackMemory,
  restoreLongTrackPosition,
  writeLongTrackMemory,
} from '../shared/longTrackMemory';
import type { SleepTimerSetting } from '../shared/sleepTimer';
import { version as appVersion } from '../../package.json';
import { parseReleaseNotes, type NotesBlock } from '../shared/releaseNotes';
import { WHATS_NEW_STORAGE_KEY, resolveWhatsNewView, type WhatsNewView } from './services/whatsNew';
import { PREFETCH_WINDOW_MS, StreamPrefetchCache } from './services/streamPrefetch';
import {
  buildPlayerState,
  clearPlayerState,
  persistedToScTrack,
  readPlayerState,
  shouldResumePlayerState,
  writePlayerState,
} from '../shared/playerState';
import type {
  AppSettings,
  ConnectionStatus,
  PaginatedResult,
  ScAuthState,
  ScConversation,
  ScLikedTrackEntry,
  ScMessage,
  ScNotificationFilter,
  ScNotificationItem,
  ScPlayHistoryEntry,
  ScPlaylist,
  ScRecommendationsBundle,
  ScStreamItem,
  ImportProxyUrlResult,
  ScTrack,
  ScUser,
  ScUserProfileData,
  ScWaveformData,
  SearchResultBundle,
  TrackLyricsResult,
  VerifySurfacePhase,
} from '../shared/types';
import { InfiniteScrollSentinel } from './components/InfiniteScrollSentinel';
import { LoadErrorBanner } from './components/LoadErrorBanner';
import { BootSkeleton } from './components/BootSkeleton';
import { mergeConversations, fetchAllConversations } from './utils/conversations';
import { mergeFirstPage, keepPagedCursor, appendUniqueItems, appendProfileSection } from './utils/refreshMerge';
import { createTimeThrottle } from './utils/timeThrottle';
import { bumpNetworkEpoch } from './utils/networkEpoch';
import { MessagesView } from './components/MessagesView';
import { ImmersiveWave } from './components/ImmersiveWave';
import { PageHero } from './components/PageHero';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NotificationsView } from './components/NotificationsView';
import { PlayerBar, type RepeatMode } from './components/PlayerBar';
import { attachmentFromTrack, normalizeTrackPermalink, parseMessageTrackAttachment } from '../shared/messageTrack';
import { applySentMessage, extractSentMessage, mergeLatestMessages, shouldPollMessages } from '../shared/messageMerge';
import { ProfileView } from './components/ProfileView';
import { ProfileSectionView, profileSectionTitleKey } from './components/ProfileSectionView';
import { QueueDrawer } from './components/QueueDrawer';
import { useEscapeKey } from './hooks/useEscapeKey';
import { Sidebar, type NavSection } from './components/Sidebar';
import { TitleBar } from './components/TitleBar';
import { FeedControls } from './components/FeedControls';
import { TrackList } from './components/TrackList';
import { UserLink } from './components/EntityLink';
import { TrackMenuProvider, TrackRmbButton, TrackRmbSpan } from './components/TrackMenuProvider';
import { LogoAccentContext } from './services/logoAccent';
import { AudioEngine } from './services/audioEngine';
import { createBrowserDemoBridge, getBridge } from './services/bridge';
import { setLanguage, t } from '../i18n';
import { formatDate } from '../i18n/intl';
import { ArtworkImage } from './components/ArtworkImage';
import {
  buildFallbackPalette,
  extractArtworkPalette,
  onAccentColor,
  type ArtworkPalette,
} from './utils/color';
import {
  formatCompactNumber,
  formatDuration,
  formatHistoryDate,
  formatStatCount,
  getHighResArtwork,
  getHistoryGroupLabel,
} from './utils/format';
import {
  createNavHistory,
  getNavKey,
  isSameNav,
  pushNavHistory,
  stepNavHistory,
  type NavHistoryState,
} from './utils/playbackHistory';
import { Tooltip } from './components/Tooltip';
import { TrackPage } from './components/TrackPage';
import { UploadPage } from './components/UploadPage';
import { VerifyCard } from './components/VerifyCard';
import { buildTrackEditUrl } from '../shared/uploadView';
import { ImmersiveSettings, type ImmersiveSettingsSection } from './components/ImmersiveSettings';

// Редкие экраны и окна вынесены в отдельные чанки (Этап 3, п. 13): скачиваются при первом открытии.
const ProfileTextEditor = lazy(() => import('./components/ProfileTextEditor').then((m) => ({ default: m.ProfileTextEditor })));
const ProfileImageEditor = lazy(() => import('./components/ProfileImageEditor').then((m) => ({ default: m.ProfileImageEditor })));
const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })));
const OnboardingWizard = lazy(() => import('./components/OnboardingWizard').then((m) => ({ default: m.OnboardingWizard })));
const LyricsModal = lazy(() => import('./components/LyricsModal').then((m) => ({ default: m.LyricsModal })));
const MiniPlayerView = lazy(() => import('./components/MiniPlayerView').then((m) => ({ default: m.MiniPlayerView })));
const ImmersiveNowPlaying = lazy(() => import('./components/ImmersiveNowPlaying').then((m) => ({ default: m.ImmersiveNowPlaying })));
const NetworkModal = lazy(() => import('./components/NetworkModal').then((m) => ({ default: m.NetworkModal })));
const PlaylistPickerModal = lazy(() => import('./components/PlaylistPickerModal').then((m) => ({ default: m.PlaylistPickerModal })));
const SendTrackModal = lazy(() => import('./components/SendTrackModal').then((m) => ({ default: m.SendTrackModal })));

const LAZY_SCREEN_FALLBACK = (
  <div className="py-6 flex flex-col gap-3" aria-hidden="true" data-lazy-fallback>
    <div className="h-24 rounded-[var(--radius-panel)] bg-white/[0.05] motion-safe:animate-pulse" />
    <div className="h-12 rounded-[var(--radius-panel)] bg-white/[0.05] motion-safe:animate-pulse [animation-delay:150ms]" />
    <div className="h-12 rounded-[var(--radius-panel)] bg-white/[0.05] motion-safe:animate-pulse [animation-delay:300ms]" />
  </div>
);

const VOLUME_BACKUP_KEY = 'driftune_volume_v1';
const SEEN_NOTIFS_KEY = 'driftune_seen_notifs_v1';
const WAVE_SETTINGS_KEY = 'driftune_wave_settings_v1';
const WAVE_DISLIKED_KEY = 'driftune_wave_disliked_v1';
const WAVE_MEMORY_KEY = 'driftune_wave_memory_v1';
/** Caps keep the persisted memory bounded; entries are refreshed on write (FIFO). */
const WAVE_PLAYED_IDS_CAP = 600;
const WAVE_PLAYED_FPS_CAP = 600;
const WAVE_SKIPS_CAP = 240;

interface WaveMemory {
  /** Most recently played-in-wave track ids, oldest first. */
  playedIds: number[];
  /** Fingerprints of those same tracks (artwork-title-artist). */
  playedFps: string[];
  /** Skipped-artist ids repeated per skip (max 3 per artist), oldest first. */
  skips: number[];
}

function readWaveMemory(): WaveMemory {
  try {
    const raw = localStorage.getItem(WAVE_MEMORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WaveMemory>;
      return {
        playedIds: Array.isArray(parsed.playedIds) ? parsed.playedIds.filter(Number.isFinite) : [],
        playedFps: Array.isArray(parsed.playedFps) ? parsed.playedFps.filter((x) => typeof x === 'string') : [],
        skips: Array.isArray(parsed.skips) ? parsed.skips.filter(Number.isFinite) : [],
      };
    }
  } catch {
    // ignore
  }
  return { playedIds: [], playedFps: [], skips: [] };
}

function writeWaveMemory(mem: WaveMemory): void {
  try {
    localStorage.setItem(WAVE_MEMORY_KEY, JSON.stringify(mem));
  } catch {
    // ignore quota errors
  }
}

function refreshedTail(list: number[], value: number, cap: number): number[] {
  const next = list.filter((x) => x !== value);
  next.push(value);
  return next.length > cap ? next.slice(next.length - cap) : next;
}

function refreshedTailStr(list: string[], value: string, cap: number): string[] {
  const next = list.filter((x) => x !== value);
  next.push(value);
  return next.length > cap ? next.slice(next.length - cap) : next;
}

/** Write-through: remember a wave-played track so the next launch does not re-serve it. */
function persistWavePlayed(trackId: number, fp: string): void {
  const mem = readWaveMemory();
  writeWaveMemory({
    ...mem,
    playedIds: refreshedTail(mem.playedIds, trackId, WAVE_PLAYED_IDS_CAP),
    playedFps: refreshedTailStr(mem.playedFps, fp, WAVE_PLAYED_FPS_CAP),
  });
}

/** Write-through: persist the current skip tally so it survives restarts (max 3 per artist). */
function persistWaveSkips(counts: Map<number, number>): void {
  const mem = readWaveMemory();
  const skips = Array.from(counts.entries())
    .sort((a, b) => a[0] - b[0])
    .flatMap(([artistId, count]) => Array.from({ length: Math.min(3, count) }, () => artistId))
    .slice(-WAVE_SKIPS_CAP);
  writeWaveMemory({ ...mem, skips });
}

function readWaveSkipCounts(): Map<number, number> {
  const mem = readWaveMemory();
  const counts = new Map<number, number>();
  for (const artistId of mem.skips) counts.set(artistId, (counts.get(artistId) || 0) + 1);
  return counts;
}

function readWaveSettings(): WaveSettings {
  try {
    const raw = localStorage.getItem(WAVE_SETTINGS_KEY);
    if (raw) {
      return normalizeWaveSettings(JSON.parse(raw) as Partial<WaveSettings>);
    }
  } catch {
    // ignore
  }
  return createDefaultWaveSettings();
}

function readWaveDisliked(): { ids: number[]; fps: string[]; artistIds: number[]; tags: string[] } {
  try {
    const raw = localStorage.getItem(WAVE_DISLIKED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { ids?: number[]; fps?: string[]; artistIds?: number[]; tags?: string[] };
      return {
        ids: Array.isArray(parsed.ids) ? parsed.ids : [],
        fps: Array.isArray(parsed.fps) ? parsed.fps : [],
        artistIds: Array.isArray(parsed.artistIds) ? parsed.artistIds : [],
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
      };
    }
  } catch {
    // ignore
  }
  return { ids: [], fps: [], artistIds: [], tags: [] };
}

function trackTagHints(track: ScTrack): string[] {
  const pieces = (track.tag_list || '').split(/[\s,]+/)
    .map(part => part.replace(/"/g, '').trim().toLowerCase())
    .filter(part => part.length >= 3 && part.length <= 24);
  const genre = (track.genre || '').trim().toLowerCase();
  return Array.from(new Set(genre ? [...pieces, genre] : pieces)).slice(0, 8);
}

/** Потолок списка просмотренного — иначе localStorage растёт без границ месяцами. */
const SEEN_NOTIFS_CAP = 500;

function readSeenNotificationIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_NOTIFS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.map(String).slice(-SEEN_NOTIFS_CAP));
    }
  } catch {
    // ignore storage errors
  }
  return new Set();
}

function saveSeenNotificationIds(ids: Set<string>): void {
  try {
    const arr = Array.from(ids);
    localStorage.setItem(SEEN_NOTIFS_KEY, JSON.stringify(arr.length > SEEN_NOTIFS_CAP ? arr.slice(-SEEN_NOTIFS_CAP) : arr));
  } catch {
    // ignore storage errors
  }
}

function readInitialVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_BACKUP_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return Math.max(0, Math.min(1, parsed));
    }
  } catch {
    // ignore storage errors
  }
  return 0.85;
}

// Блок G: первая порция подписчиков/подписок — 24, остальное догружается по прокрутке.
const PROFILE_PEOPLE_PAGE_SIZE = 24;

function setCappedCache<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number): void {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

const RECOMMEND_GENRES: Array<{ id: string; label?: string; labelKey?: 'library.genreAllMusic' }> = [
  { id: 'soundcloud:genres:all-music', labelKey: 'library.genreAllMusic' },
  { id: 'soundcloud:genres:electronic', label: 'Electronic' },
  { id: 'soundcloud:genres:hiphoprap', label: 'Hip-Hop & Rap' },
  { id: 'soundcloud:genres:danceedm', label: 'Dance & EDM' },
  { id: 'soundcloud:genres:house', label: 'House' },
  { id: 'soundcloud:genres:drumbass', label: 'Drum & Bass' },
  { id: 'soundcloud:genres:ambient', label: 'Ambient' },
  { id: 'soundcloud:genres:trap', label: 'Trap' },
];

interface PlaybackSnapshot {
  track: ScTrack;
  queue: ScTrack[];
  index: number;
}

export const App: React.FC = () => {
  // Единственный дизайн — иммерсив. Старые значения design в localStorage игнорируются и подчищаются.
  useEffect(() => {
    try {
      localStorage.removeItem('driftune-design-v2');
      localStorage.removeItem('driftune-music-design');
    } catch { /* storage may be unavailable */ }
  }, []);
  const realBridge = useMemo(() => getBridge(), []);
  const demoFallbackBridge = useMemo(() => createBrowserDemoBridge(), []);

  const [authState, setAuthState] = useState<ScAuthState>({
    isAuthenticated: false,
    isDemoMode: !realBridge.isElectron,
    user: null,
    hasClientId: false,
    likedTrackIds: [],
    repostedTrackIds: [],
    followingUserIds: [],
  });

  const latestAuthRef = useRef(authState);
  latestAuthRef.current = authState;

  const dataBridge = useMemo(() => {
    if (!realBridge.isElectron) return realBridge;
    if (authState.isDemoMode && !authState.isAuthenticated) return demoFallbackBridge;
    return realBridge;
  }, [realBridge, demoFallbackBridge, authState.isDemoMode, authState.isAuthenticated]);

  const [settings, setSettings] = useState<AppSettings | null>(null);
  // Бут оболочки: true после того, как разрешены настройки, статус связи и кэш авторизации.
  // До этого в контентной области — BootSkeleton внутри той же оболочки (без сдвига каркаса);
  // ошибка загрузки — встроенный LoadErrorBanner с повтором.
  const [booted, setBooted] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const bootInitRef = useRef<(() => Promise<void>) | null>(null);
  const retryBoot = useCallback(() => {
    setBootError(null);
    void bootInitRef.current?.();
  }, []);
  // Слёт сессии (HTTP 401): одно окно на эпизод, трек не прерывается,
  // вкладка и очередь сохраняются до повторного входа.
  const sessionExpiryRef = useRef(new SessionExpiryController());
  const [sessionExpiredOpen, setSessionExpiredOpen] = useState(false);
  // Встроенная проверка DataDome: карточка в главном окне; фазы присылает main-процесс.
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyPhase, setVerifyPhase] = useState<VerifySurfacePhase>('waiting');
  const handleVerifyCancel = useCallback(() => {
    setVerifyOpen(false);
    void realBridge.verifyCancel().catch(() => undefined);
  }, [realBridge]);
  const handleVerifyRefresh = useCallback(() => {
    void realBridge.verifyRefresh().catch(() => undefined);
  }, [realBridge]);
  useEffect(
    () =>
      realBridge.onVerifyStateChange(({ phase }) => {
        setVerifyPhase(phase);
        // Пройдена/отменена — карточка закрывается сама (поверхность уже уничтожена в main).
        setVerifyOpen(phase !== 'passed' && phase !== 'cancelled');
      }),
    [realBridge],
  );
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus | null>(null);
  const connectionStatusRef = useRef<ConnectionStatus | null>(null);
  useEffect(() => {
    connectionStatusRef.current = connectionStatus;
  }, [connectionStatus]);
  const [isMaximized, setIsMaximized] = useState(false);

  const [activeNav, setActiveNav] = useState<NavSection>({ type: 'wave' });
  // Целевой URL встроенного вида при открытии редактирования трека из меню трека.
  const [uploadTargetUrl, setUploadTargetUrl] = useState<string | null>(null);
  const immersiveFullBleed = activeNav.type === 'settings';
  const [navHistory, setNavHistory] = useState<NavHistoryState<NavSection>>(() =>
    createNavHistory<NavSection>({ type: 'wave' })
  );
  const navHistoryRef = useRef<NavHistoryState<NavSection>>(navHistory);
  navHistoryRef.current = navHistory;

  const [searchQuery, setSearchQuery] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('driftune:recent-searches');
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length >= 2).slice(0, 10)
        : [];
    } catch {
      return [];
    }
  });
  const [likesFilter, setLikesFilter] = useState('');

  // Library & Social Data
  const [feedItems, setFeedItems] = useState<ScStreamItem[]>([]);
  const [feedCursor, setFeedCursor] = useState<string | null>(null);
  const [likesItems, setLikesItems] = useState<ScLikedTrackEntry[]>([]);
  const [likesCursor, setLikesCursor] = useState<string | null>(null);
  const [historyItems, setHistoryItems] = useState<ScPlayHistoryEntry[]>([]);
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [notificationsItems, setNotificationsItems] = useState<ScNotificationItem[]>([]);
  const [notificationsCursor, setNotificationsCursor] = useState<string | null>(null);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationFilter, setNotificationFilter] = useState<ScNotificationFilter>('all');
  const [seenNotificationIds, setSeenNotificationIds] = useState<Set<string>>(() =>
    readSeenNotificationIds()
  );

  // SoundCloud Messenger State
  const [conversations, setConversations] = useState<ScConversation[]>([]);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [selectedOtherUserId, setSelectedOtherUserId] = useState<number | null>(null);
  const selectedOtherUserIdRef = useRef<number | null>(null);
  const [selectedOtherUserHint, setSelectedOtherUserHint] = useState<ScUser | null>(null);
  const [conversationMessages, setConversationMessages] = useState<ScMessage[]>([]);
  const [messagesCursor, setMessagesCursor] = useState<string | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [messageSendError, setMessageSendError] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<ScPlaylist[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<ScPlaylist | null>(null);
  const [profileImageEditorOpen, setProfileImageEditorOpen] = useState(false);
  const [profileTextEditorUser, setProfileTextEditorUser] = useState<ScUser | null>(null);
  const [profileData, setProfileData] = useState<ScUserProfileData | null>(null);
  const [profileFollowers, setProfileFollowers] = useState<PaginatedResult<ScUser>>({
    items: [],
    nextHref: null,
  });
  const [followersLoadedUserId, setFollowersLoadedUserId] = useState<number | null>(null);
  const [loadingFollowers, setLoadingFollowers] = useState(false);
  const [loadingMoreFollowers, setLoadingMoreFollowers] = useState(false);
  const [profileFollowings, setProfileFollowings] = useState<PaginatedResult<ScUser>>({
    items: [],
    nextHref: null,
  });
  const [followingsLoadedUserId, setFollowingsLoadedUserId] = useState<number | null>(null);
  const [loadingFollowings, setLoadingFollowings] = useState(false);
  const [loadingMoreFollowings, setLoadingMoreFollowings] = useState(false);

  const [trackPageData, setTrackPageData] = useState<ScTrack | null>(null);
  const [trackPageLoading, setTrackPageLoading] = useState(false);
  const trackPageSeq = useRef(0);

  const [recommendations, setRecommendations] = useState<ScRecommendationsBundle | null>(null);
  const [recommendGenre, setRecommendGenre] = useState<string>('soundcloud:genres:all-music');
  const [seedIndex, setSeedIndex] = useState<number>(0);

  // My Wave smart stream state
  const [waveSettings, setWaveSettings] = useState<WaveSettings>(() => readWaveSettings());
  const [waveTracks, setWaveTracks] = useState<WaveTrackItem[]>([]);
  const [waveLoading, setWaveLoading] = useState(false);
  const [waveLoadingMore, setWaveLoadingMore] = useState(false);
  const [waveModeActive, setWaveModeActive] = useState(false);
  const waveModeActiveRef = useRef(false);
  waveModeActiveRef.current = waveModeActive;
  const waveSessionPlayedIdsRef = useRef<Set<number>>(new Set([...readWaveDisliked().ids, ...readWaveMemory().playedIds]));
  const waveSessionPlayedFpsRef = useRef<Set<string>>(new Set([...readWaveDisliked().fps, ...readWaveMemory().playedFps]));
  /** Per artist skip counts, persisted across launches (bailing < 15s). */
  const waveSkipCountsRef = useRef<Map<number, number>>(readWaveSkipCounts());
  const waveAppendLockRef = useRef(false);
  const waveLoadSeqRef = useRef(0);

  const streamRetryStageRef = useRef<{ trackId: number; stage: number }>({ trackId: 0, stage: 0 });

  const [searchResults, setSearchResults] = useState<SearchResultBundle>({
    tracks: [],
    albums: [],
    playlists: [],
    users: [],
  });
  const [loadingView, setLoadingView] = useState(false);
  const [recoLoading, setRecoLoading] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const recoReqSeq = useRef(0);
  const searchReqSeq = useRef(0);
  const profileReqSeq = useRef(0);
  const followersReqSeq = useRef(0);
  const followingsReqSeq = useRef(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  // Modals & Overlays
  const [networkModalOpen, setNetworkModalOpen] = useState(false);
  // Явный раздел настроек для точечных переходов (баннер → сеть). Без него
  // настройки открывают запомненную вкладку (ui.settingsTab), а не этот стейт.
  const [settingsInitialSection, setSettingsInitialSection] = useState<ImmersiveSettingsSection | undefined>(undefined);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [whatsNewView, setWhatsNewView] = useState<WhatsNewView | null>(null);
  const [sleepSetting, setSleepSetting] = useState<SleepTimerSetting>(null);
  const [sleepDeadline, setSleepDeadline] = useState<number | null>(null);
  const [sleepNow, setSleepNow] = useState(() => Date.now());
  const sleepSettingRef = useRef<SleepTimerSetting>(null);
  const [floatingSidebarOpen, setFloatingSidebarOpen] = useState(false);
  const [sidebarCompact, setSidebarCompact] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('wc-sidebar-compact');
      return saved === null ? true : saved !== '0';
    } catch {
      return true;
    }
  });
  const [miniPlayer, setMiniPlayer] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [playlistPickerTrack, setPlaylistPickerTrack] = useState<ScTrack | null>(null);
  const [playlistPickerOpen, setPlaylistPickerOpen] = useState(false);
  const [trackToSend, setTrackToSend] = useState<ScTrack | null>(null);
  const [trackSendError, setTrackSendError] = useState<string | null>(null);
  const [showQueue, setShowQueue] = useState(false);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const [updateDownload, setUpdateDownload] = useState<{ version: string; percent: number } | null>(null);

  // Audio Player State
  const [queue, setQueue] = useState<ScTrack[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingStream, setIsLoadingStream] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [bufferedRatio, setBufferedRatio] = useState(0);
  const [volume, setVolume] = useState<number>(() => readInitialVolume());
  const volumeRef = useRef<number>(volume);
  const volumeSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [waveform, setWaveform] = useState<ScWaveformData | null>(null);
  const [coverPalette, setCoverPalette] = useState<ArtworkPalette>(() =>
    buildFallbackPalette('#ff5500')
  );
  const [lyricsModalOpen, setLyricsModalOpen] = useState(false);
  const [lyricsPanelEnabled, setLyricsPanelEnabled] = useState(() => {
    try {
      return localStorage.getItem('driftune-show-lyrics-panel') !== '0';
    } catch {
      return true;
    }
  });
  const [lyricsTrack, setLyricsTrack] = useState<ScTrack | null>(null);
  const [lyricsData, setLyricsData] = useState<TrackLyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const lyricsCacheRef = useRef<Map<number, TrackLyricsResult>>(new Map());
  const lyricsRequestRef = useRef(0);
  const likePendingRef = useRef(new Set<number>());
  const [uiCustomization, setUiCustomization] = useState<UiCustomizationSettings>(() =>
    createDefaultUiCustomization()
  );


  const searchInputRef = useRef<HTMLInputElement>(null);
  const mainScrollRef = useRef<HTMLElement>(null);
  const audioRef = useRef<AudioEngine | null>(null);
  const recordedPlayTrackIdRef = useRef<number | null>(null);
  const loadingMoreRef = useRef(false);
  const silentSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Navigation & Playback history refs + caches
  const scrollPositionsRef = useRef<Map<string, number>>(new Map());
  const pendingScrollRestoreRef = useRef<number | null>(null);
  const lastNavStepAtRef = useRef(0);

  const profileCacheRef = useRef<Map<number, { data: ScUserProfileData; ts: number }>>(new Map());
  const followersCacheRef = useRef<Map<number, { data: PaginatedResult<ScUser>; ts: number }>>(
    new Map()
  );
  const followingsCacheRef = useRef<Map<number, { data: PaginatedResult<ScUser>; ts: number }>>(
    new Map()
  );
  const playlistCacheRef = useRef<Map<string, { data: ScPlaylist; ts: number }>>(new Map());

  const playbackBackStackRef = useRef<PlaybackSnapshot[]>([]);
  const playbackForwardStackRef = useRef<PlaybackSnapshot[]>([]);
  /** Отложенное возобновление: трек восстановлен из сохранённого состояния, но ещё не загружен. */
  const pendingResumeMsRef = useRef<{ trackId: number; positionMs: number } | null>(null);
  /** Подряд авто-пропущенные недоступные треки (ограничитель цепочки при восстановлении). */
  const consecutiveAutoSkipsRef = useRef(0);
  /** Зеркало settings из состояния — нужно колбэкам/событиям, живущим дольше рендера. */
  const settingsRef = useRef<AppSettings | null>(null);
  const shufflePlayedIndicesRef = useRef<Set<number>>(new Set());
  const nextPriorityRef = useRef<number | null>(null);

  const currentTrack = currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  const likedSet = useMemo(() => {
    const s = new Set<number>(authState.likedTrackIds);
    for (const entry of likesItems) {
      if (entry?.track?.id) s.add(entry.track.id);
    }
    return s;
  }, [authState.likedTrackIds, likesItems]);

  const repostedSet = useMemo(() => new Set<number>(authState.repostedTrackIds), [authState.repostedTrackIds]);
  const followingSet = useMemo(() => new Set<number>(authState.followingUserIds), [authState.followingUserIds]);

  const queueRef = useRef(queue);
  const currentIndexRef = useRef(currentIndex);
  const currentTrackRef = useRef(currentTrack);
  const currentMsRef = useRef(currentMs);
  const durationMsRef = useRef(durationMs);
  const crossfadeSecRef = useRef(0);
  const crossfadeStateRef = useRef<{ trackId: number | null }>({ trackId: null });
  /** true, пока во время кроссфейда резолвится/грузится следующий стрим (страховка от двойного срабатывания). */
  const crossfadeInFlightRef = useRef(false);
  /** Отложенный коммит UI на момент начала fade (см. engine.onCrossfadeStart). */
  const pendingFadeUiCommitRef = useRef<(() => void) | null>(null);
  const isPlayingRef = useRef(isPlaying);
  const shuffleRef = useRef(shuffle);
  const repeatRef = useRef(repeat);
  const likedSetRef = useRef(likedSet);
  const repostedSetRef = useRef(repostedSet);
  const activeNavRef = useRef(activeNav);
  const dataBridgeRef = useRef(dataBridge);

  settingsRef.current = settings;
  queueRef.current = queue;
  currentIndexRef.current = currentIndex;
  currentTrackRef.current = currentTrack;
  currentMsRef.current = currentMs;
  durationMsRef.current = durationMs;
  isPlayingRef.current = isPlaying;
  shuffleRef.current = shuffle;
  repeatRef.current = repeat;
  likedSetRef.current = likedSet;
  repostedSetRef.current = repostedSet;
  activeNavRef.current = activeNav;
  selectedOtherUserIdRef.current = selectedOtherUserId;
  dataBridgeRef.current = dataBridge;

  // Apply UI customization theme variables cleanly to :root
  useEffect(() => {
    const root = document.documentElement;
    const accent = uiCustomization.accentColor;
    const surfaceTheme = getSurfaceTheme(uiCustomization.themeMode);
    const borderMap = {
      subtle: ['rgba(255, 255, 255, 0.055)', 'rgba(255, 255, 255, 0.13)'],
      crisp: ['rgba(255, 255, 255, 0.09)', 'rgba(255, 255, 255, 0.2)'],
      bright: ['rgba(255, 255, 255, 0.14)', 'rgba(255, 255, 255, 0.28)'],
    } as const;
    const [rowBorder, rowHover] = borderMap[uiCustomization.cardBorderLevel] || borderMap.crisp;

    root.style.setProperty('--wc-accent', accent);
    const onAccent = onAccentColor(accent);
    root.style.setProperty('--on-accent', onAccent);
    root.style.setProperty('--wc-on-accent', onAccent);
    root.dataset.glass = uiCustomization.glassBlur ? 'on' : 'off';
    root.style.setProperty('--wc-logo-accent', uiCustomization.accentColor);
    root.style.setProperty('--wc-accent-light', mixWithWhite(accent, 0.34));
    root.style.setProperty('--wc-accent-soft', hexToRgba(accent, 0.16));
    root.style.setProperty('--wc-accent-border', hexToRgba(accent, 0.38));
    root.style.setProperty('--wc-accent-glow', hexToRgba(accent, 0.45));
    root.style.setProperty('--wc-row-border', rowBorder);
    root.style.setProperty('--wc-row-border-hover', rowHover);
    root.style.setProperty('--wc-row-bg', hexToRgba(accent, 0.16));
    root.style.setProperty('--wc-row-bg-hover', hexToRgba(accent, 0.24));
    root.style.setProperty('--wc-blur', uiCustomization.glassBlur ? '16px' : '0px');
    root.style.setProperty('--bg-base', surfaceTheme.bgBase);
    root.style.setProperty('--bg-sidebar', surfaceTheme.bgSidebar);
    root.style.setProperty('--bg-elevated', surfaceTheme.bgElevated);
    root.removeAttribute('data-corners');
  }, [uiCustomization]);

  // Раздел загрузки: уход освежает свои треки (новый трек мог появиться), вид при этом живёт дальше.
  const wasUploadRef = useRef(activeNav.type === 'upload');
  useEffect(() => {
    const isUpload = activeNav.type === 'upload';
    if (wasUploadRef.current && !isUpload && authState.user?.id) {
      scheduleSilentSync(['profile']);
    }
    wasUploadRef.current = isUpload;
  }, [activeNav.type, authState.user?.id]);

  // Выход из аккаунта уничтожает встроенный вид (страница SoundCloud не должна остаться висеть).
  const prevAuthUserIdRef = useRef<number | null>(authState.user?.id ?? null);
  useEffect(() => {
    const prev = prevAuthUserIdRef.current;
    const cur = authState.user?.id ?? null;
    prevAuthUserIdRef.current = cur;
    if (prev != null && cur == null) {
      void getBridge().uploadViewDestroy().catch(() => undefined);
      if (activeNav.type === 'upload') navigateTo({ type: 'wave' });
    }
    // navigateTo/activeNav в замыкании намеренно: эффект реагирует только на смену сессии.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authState.user?.id]);

  const effectiveAccent = uiCustomization.accentColor;
  // «Свечение от обложки»: подсветка всей сцены берётся из палитры текущего трека;
  // выключено — свечения нет вовсе.
  const ambientGlowColor = coverPalette.glow;
  // «Масштаб интерфейса»: zoom с компенсацией высоты/ширины, чтобы 100vh/100vw сохранялись
  const uiScale = uiCustomization.fontScale === 'compact' ? 0.92 : uiCustomization.fontScale === 'large' ? 1.1 : 1;

  const navigateTo = useCallback((nextNav: NavSection) => {
    // Любой переход (настройки, DRIFTUNE, сайдбар, уведомления…) закрывает полноэкранный плеер —
    // иначе экран «обложки» остаётся поверх нового раздела.
    setNowPlayingOpen(false);
    // Уходя из настроек — сбрасываем явный раздел: следующий обычный вход
    // откроет запомненную вкладку, а не устаревший баннерный переход.
    if (nextNav.type !== 'settings') setSettingsInitialSection(undefined);
    const cur = activeNavRef.current;
    if (isSameNav(cur, nextNav)) return;
    if (mainScrollRef.current) {
      setCappedCache(scrollPositionsRef.current, getNavKey(cur), mainScrollRef.current.scrollTop, 40);
    }
    pendingScrollRestoreRef.current = 0;
    const nextHist = pushNavHistory(navHistoryRef.current, nextNav, isSameNav);
    navHistoryRef.current = nextHist;
    setNavHistory(nextHist);
    setActiveNav(nextNav);
  }, []);

  const handleNavStep = useCallback((direction: 'back' | 'forward') => {
    setNowPlayingOpen(false);
    const now = performance.now();
    if (now - lastNavStepAtRef.current < 80) return;
    lastNavStepAtRef.current = now;

    const { state: nextHist, target } = stepNavHistory(navHistoryRef.current, direction);
    if (!target) return;

    if (mainScrollRef.current) {
      setCappedCache(
        scrollPositionsRef.current,
        getNavKey(activeNavRef.current),
        mainScrollRef.current.scrollTop,
        40
      );
    }
    pendingScrollRestoreRef.current = scrollPositionsRef.current.get(getNavKey(target)) ?? 0;
    navHistoryRef.current = nextHist;
    setNavHistory(nextHist);
    setActiveNav(target);
  }, []);

  // Перезапуск fade-перехода раздела без remount <main>: убираем класс, форсируем reflow,
  // возвращаем его. Так key не нужен и состояние вью (скролл, развёрнутость, ленивые списки) сохраняется.
  useEffect(() => {
    const el = mainScrollRef.current;
    if (!el) return;
    el.classList.remove('app-view-fade');
    void el.offsetWidth;
    el.classList.add('app-view-fade');
  }, [activeNav.type]);

  useEffect(() => {
    if (pendingScrollRestoreRef.current === null) return;
    const targetTop = pendingScrollRestoreRef.current;
    pendingScrollRestoreRef.current = null;
    requestAnimationFrame(() => {
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = targetTop;
      }
    });
  }, [activeNav]);

  const showToast = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    const cleaned =
      tone === 'error'
        ? text.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '')
        : text;
    if (tone === 'error') {
      // Классификатор сам отличит сетевые/прокси/сессионные сбои от прочих ошибок;
      // unknown-сигнатуры тревоги не вызывают.
      const mode = connectionStatusRef.current?.activeMode;
      recordHealthSignal({ message: cleaned, proxyInUse: Boolean(mode && mode !== 'direct') });
    }
    setToast({ text: cleaned, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(t);
  }, [toast]);

  // Самодиагностика: вердикт по серии сбоев для баннера вверху основной области
  const healthVersion = useSyncExternalStore(subscribeHealth, getHealthVersion);
  const healthVerdict = useMemo(() => getHealthVerdict(), [healthVersion]);
  // Баннер можно скрыть до следующего срабатывания (по категории)
  const [healthBannerDismissed, setHealthBannerDismissed] = useState<string | null>(null);
  useEffect(() => {
    if (!healthVerdict) setHealthBannerDismissed(null);
  }, [healthVerdict]);
  const showHealthBanner = healthVerdict !== null && healthBannerDismissed !== healthVerdict.category;

  // Любой подтверждённый вход закрывает «эпизод» неполадок
  useEffect(() => {
    if (authState.isAuthenticated || authState.isDemoMode) clearHealthSignals();
  }, [authState.isAuthenticated, authState.isDemoMode]);

  // Тихая отклонённая сессия (authRecovery): ошибка приходит без исключения — фиксируем один раз на уникальный текст
  const lastAuthErrorRef = useRef<string | null>(null);
  useEffect(() => {
    const err = authState.error ?? null;
    if (err && err !== lastAuthErrorRef.current) {
      lastAuthErrorRef.current = err;
      const mode = connectionStatusRef.current?.activeMode;
      recordHealthSignal({ message: err, proxyInUse: Boolean(mode && mode !== 'direct') });
    } else if (!err) {
      lastAuthErrorRef.current = null;
    }
  }, [authState.error]);

  // Background update check: the main process reports here ~5s after launch (packaged builds only)
  useEffect(() => {
    const unsubscribe = realBridge.onUpdateAvailable((status) => {
      showToast(
        t('common.toastUpdateAvailable', { version: status.latestVersion ?? '' }),
        'info'
      );
    });
    return unsubscribe;
  }, [realBridge, showToast]);

  // Новая версия найдена — скачивание идёт в фоне; прогресс виден в «Настройки → Обновление».
  useEffect(() => {
    const unsubscribe = realBridge.onUpdateDownloading((version) => {
      if (!version) return;
      setUpdateDownload({ version, percent: 0 });
      showToast(t('common.toastUpdateDownloading', { version }), 'info');
    });
    return unsubscribe;
  }, [realBridge, showToast]);

  useEffect(() => realBridge.onUpdateProgress(({ version, percent }) => {
    setUpdateDownload((prev) => ({ version: version || prev?.version || '', percent }));
  }), [realBridge]);

  // Устройство вывода пропало → возвращаемся на «По умолчанию (системное)» и уведомляем один раз.
  // Обратно автоматически НЕ переключаемся: пользователь выбирает устройство явно.
  useEffect(() => {
    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!mediaDevices || typeof mediaDevices.addEventListener !== 'function') return undefined;
    const handleDeviceChange = () => {
      const selected = settingsRef.current?.outputDeviceId;
      if (!selected) return;
      void enumerateAudioOutputs()
        .then(({ devices }) => {
          const current = settingsRef.current;
          if (!current?.outputDeviceId) return;
          if (!isSelectionMissing(current.outputDeviceId, devices)) return;
          const next = { ...current, outputDeviceId: undefined };
          settingsRef.current = next;
          setSettings(next);
          audioRef.current?.setOutputDevice(undefined);
          showToast(t('settings.audioOutputLost'));
          realBridge.saveSettings(next).catch((error: unknown) => {
            console.warn('[driftune] Не удалось сохранить возврат устройства вывода на системное', error);
          });
        })
        .catch(() => undefined);
    };
    mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => mediaDevices.removeEventListener('devicechange', handleDeviceChange);
  }, [realBridge, showToast]);

  // Initialize settings, connection status & auth (refreshing remote if logged in)
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      setBootError(null);
      try {
        const authPromise = realBridge.getAuthState(false);
        void authPromise.catch(() => undefined);
        const [s, status, max] = await Promise.all([
          realBridge.getSettings(),
          realBridge.getConnectionStatus(),
          realBridge.getWindowMaximized(),
        ]);
        if (!mounted) return;
        const normalizedUi = normalizeUiCustomization(s.ui);
        const persistedVol =
          typeof s.volume === 'number' && Number.isFinite(s.volume)
            ? Math.max(0, Math.min(1, s.volume))
            : readInitialVolume();

        setSettings({ ...s, ui: normalizedUi, volume: persistedVol });
        if (s.onboardingCompleted !== true) {
          const initialAuth = await authPromise.catch(() => null);
          if (!mounted) return;
          if (initialAuth?.isAuthenticated) {
            // Уже вошедший пользователь: мастер при обновлении не показываем.
            void realBridge
              .saveSettings({ ...s, onboardingCompleted: true })
              .catch(() => undefined);
          } else {
            setOnboardingOpen(true);
          }
        }
        crossfadeSecRef.current = normalizeCrossfadeSec(s.crossfadeSec);
        audioRef.current?.setCrossfadeSeconds(crossfadeSecRef.current);
        audioRef.current?.setEqualizer(normalizeEqualizerSettings(s.equalizer));
        audioRef.current?.setOutputDevice(s.outputDeviceId);
        // Стартовая проверка: выбранное ранее устройство могло пропасть, пока приложение было закрыто.
        if (s.outputDeviceId) {
          void enumerateAudioOutputs()
            .then(({ devices }) => {
              if (!isSelectionMissing(s.outputDeviceId, devices)) return;
              const next = { ...s, ui: normalizedUi, volume: persistedVol, outputDeviceId: undefined };
              setSettings((current) => (current ? { ...current, outputDeviceId: undefined } : current));
              audioRef.current?.setOutputDevice(undefined);
              showToast(t('settings.audioOutputLost'));
              realBridge.saveSettings(next).catch((error: unknown) => {
                console.warn('[driftune] Не удалось сохранить возврат устройства вывода на системное', error);
              });
            })
            .catch(() => undefined);
        }
        setUiCustomization(normalizedUi);
        volumeRef.current = persistedVol;
        setVolume(persistedVol);
        audioRef.current?.setVolume(persistedVol);
        // Восстанавливаем очередь/позицию: плеер откроется на паузе, без автозапуска.
        if (shouldResumePlayerState(s)) {
          const restored = readPlayerState(localStorage);
          if (restored && restored.queue.length > 0) {
            const restoredTracks = restored.queue.map(persistedToScTrack);
            const restoredIdx = Math.min(Math.max(restored.index, 0), restoredTracks.length - 1);
            const restoredTrack = restoredTracks[restoredIdx] ?? null;
            setQueue(restoredTracks);
            setCurrentIndex(restoredIdx);
            setCurrentMsNow(restored.positionMs);
            setDurationMs(restoredTrack?.duration ?? 0);
            setBufferedRatio(0);
            setWaveform(null);
            setRepeat(restored.repeat);
            setShuffle(restored.shuffle);
            queueRef.current = restoredTracks;
            currentIndexRef.current = restoredIdx;
            currentTrackRef.current = restoredTrack;
            currentMsRef.current = restored.positionMs;
            durationMsRef.current = restoredTrack?.duration ?? 0;
            repeatRef.current = restored.repeat;
            shuffleRef.current = restored.shuffle;
            pendingResumeMsRef.current = restoredTrack
              ? { trackId: restoredTrack.id, positionMs: restored.positionMs }
              : null;
          }
        }
        try {
          localStorage.setItem(VOLUME_BACKUP_KEY, String(persistedVol));
        } catch {
          // ignore
        }

        setConnectionStatus(status);
        setIsMaximized(max);
        const auth = await authPromise;
        if (!mounted) return;
        setAuthState({
          ...auth,
          repostedTrackIds: auth.repostedTrackIds || [],
          followingUserIds: auth.followingUserIds || [],
        });
        // Настройки, связь и кэш авторизации готовы — скелетон снимается в тот же коммит,
        // что и применение uiCustomization/uiScale: каркас не прыгает.
        if (mounted) setBooted(true);
        setIsMaximized(max);
        void realBridge.getAuthState(true).then(next => {
          if (mounted) setAuthState(next);
        }).catch(err => {
          if (mounted) showToast(err instanceof Error ? err.message : String(err), 'error');
        });
      } catch (err) {
        if (mounted) {
          console.warn('[driftune] Boot failed:', err);
          setBootError(err instanceof Error ? err.message : String(err));
        }
      }
    };
    bootInitRef.current = init;
    const unsubscribeAuth = realBridge.onAuthStateChange(next => {
      if (mounted) setAuthState(next);
    });
    void init();

    const flushVolumeOnExit = () => {
      if (volumeSaveTimerRef.current) {
        clearTimeout(volumeSaveTimerRef.current);
        volumeSaveTimerRef.current = null;
      }
      const v = volumeRef.current;
      try {
        localStorage.setItem(VOLUME_BACKUP_KEY, String(v));
      } catch {
        // ignore
      }
      void realBridge.saveVolume(v);
    };
    window.addEventListener('beforeunload', flushVolumeOnExit);

    const unsubStatus = realBridge.onConnectionStatusChange((status) => {
      setConnectionStatus(status);
      // Эпоха сети: прокси подключился — обложки, умершие до этого, пробуют заново.
      if (status.state === 'connected') bumpNetworkEpoch();
    });
    const unsubMax = realBridge.onWindowMaximizedChange((max) => {
      setIsMaximized(max);
    });
    const unsubNav = realBridge.onNavCommand((dir) => {
      handleNavStep(dir);
    });

    // Сигналы online/offline ОС — best-effort уведомление для watchdog'а сети (main).
    const reportOnline = () => {
      realBridge.reportOsNetworkChange?.(true);
      bumpNetworkEpoch();
    };
    const reportOffline = () => realBridge.reportOsNetworkChange?.(false);
    window.addEventListener('online', reportOnline);
    window.addEventListener('offline', reportOffline);
    // Возврат фокуса в окно — ещё один повод дать failed-обложкам новый шанс.
    const bumpOnFocus = () => bumpNetworkEpoch();
    window.addEventListener('focus', bumpOnFocus);

    return () => {
      mounted = false;
      unsubscribeAuth();
      window.removeEventListener('beforeunload', flushVolumeOnExit);
      window.removeEventListener('online', reportOnline);
      window.removeEventListener('offline', reportOffline);
      window.removeEventListener('focus', bumpOnFocus);
      unsubStatus();
      unsubMax();
      unsubNav();
    };
  }, [realBridge, showToast, handleNavStep]);

  // --- Сохранение состояния плеера: не чаще раза в 4 с и при закрытии ---
  useEffect(() => {
    const save = () => {
      if (!shouldResumePlayerState(settingsRef.current)) return;
      const q = queueRef.current;
      const idx = currentIndexRef.current;
      if (idx < 0 || idx >= q.length) return;
      const snapshot = buildPlayerState(q, idx, currentMsRef.current, repeatRef.current, shuffleRef.current);
      if (snapshot) writePlayerState(localStorage, snapshot);
    };
    const interval = window.setInterval(save, 4000);
    window.addEventListener('beforeunload', save);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('beforeunload', save);
    };
  }, []);

  // Mouse Back / Forward side buttons (XButton1 = 3, XButton2 = 4) & Alt+Arrows
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4) {
        e.preventDefault();
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        handleNavStep('back');
      } else if (e.button === 4) {
        e.preventDefault();
        handleNavStep('forward');
      }
    };
    const onAltNav = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        handleNavStep('back');
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        handleNavStep('forward');
      }
    };

    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onAltNav);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onAltNav);
    };
  }, [handleNavStep]);

  const canLoadAccountData = authState.isAuthenticated || authState.isDemoMode;
  const canLoadAccountDataRef = useRef(canLoadAccountData);
  canLoadAccountDataRef.current = canLoadAccountData;
  const sessionExpired = isSessionExpired(authState);
  const canRenderAccountView = isSessionContentAllowed(canLoadAccountData, sessionExpired);

  const unreadNotificationsCount = useMemo(
    () => notificationsItems.filter((item) => !seenNotificationIds.has(item.id)).length,
    [notificationsItems, seenNotificationIds]
  );

  const markAllNotificationsRead = useCallback(
    (itemsOverride?: ScNotificationItem[]) => {
      const source = itemsOverride || notificationsItems;
      if (source.length === 0) return;
      setSeenNotificationIds((prev) => {
        const next = new Set(prev);
        let changed = false;
        for (const item of source) {
          if (!next.has(item.id)) {
            next.add(item.id);
            changed = true;
          }
        }
        if (!changed) return prev;
        saveSeenNotificationIds(next);
        return next;
      });
    },
    [notificationsItems]
  );

  const refreshNotificationsOnly = useCallback(
    async (filterOverride?: ScNotificationFilter) => {
      if (!canLoadAccountData) return;
      const f = filterOverride ?? notificationFilter;
      setNotificationsLoading(true);
      try {
        const res = await dataBridge.getNotifications(null, f);
        setNotificationsFailed(false);
        if (filterOverride) {
          // Смена фильтра — другой источник: полный сброс списка и курсора.
          setNotificationsItems(res.items);
          setNotificationsCursor(res.nextHref);
        } else {
          // Фоновое обновление (возврат в окно, минутный таймер): новое сверху, пролистанное и курсор сохраняются.
          setNotificationsItems((prev) => mergeFirstPage(prev, res.items, (item) => item.id));
          setNotificationsCursor((prev) => keepPagedCursor(prev, res.nextHref));
        }
      } catch {
        // keep existing notifications; показать ошибку с «Повторить»
        setNotificationsFailed(true);
      } finally {
        setNotificationsLoading(false);
      }
    },
    [canLoadAccountData, dataBridge, notificationFilter]
  );

  const handleChangeNotificationFilter = useCallback(
    (nextFilter: ScNotificationFilter) => {
      setNotificationFilter(nextFilter);
      void refreshNotificationsOnly(nextFilter);
    },
    [refreshNotificationsOnly]
  );

  const refreshConversations = useCallback(async () => {
    if (!canLoadAccountData) return;
    setLoadingConversations(true);
    try {
      // Страница 1 — сразу, остальные страницы догружаем по next_href (раньше диалоги обрезались на 30).
      const [all, unreadCount] = await Promise.all([
        fetchAllConversations((cursor) => dataBridge.getConversations(cursor)),
        dataBridge.getUnreadConversationsCount(),
      ]);
      setConversations(all);
      const localUnread = all.filter((c) => !c.read).length;
      setUnreadMessagesCount(Math.max(unreadCount, localUnread));
    } catch {
      // keep existing conversations
    } finally {
      setLoadingConversations(false);
    }
  }, [canLoadAccountData, dataBridge]);

  const messagesLoadSeq = useRef(0);
  const openConversationThread = useCallback(
    async (otherUser: ScUser) => {
      if (!canLoadAccountData || !otherUser?.id) return;
      const otherId = Number(otherUser.id);
      const generation = ++messagesLoadSeq.current;
      setSelectedOtherUserId(otherId);
      setSelectedOtherUserHint(otherUser);
      setMessageSendError(null);
      // Сначала очищаем переписку и курсор — иначе кадр покажет сообщения чужого диалога.
      setConversationMessages([]);
      setMessagesCursor(null);
      setLoadingMessages(true);
      try {
        const res = await dataBridge.getConversationMessages(otherId, null);
        // Ответ устаревшего запроса (переключили диалог, пока ждали) не применяем.
        if (generation !== messagesLoadSeq.current) return;
        setConversationMessages(res.items);
        setMessagesCursor(res.nextHref);

        const existingConv = conversations.find((c) => Number(c.otherUser?.id) === otherId);
        if (existingConv && !existingConv.read) {
          setConversations((prev) =>
            prev.map((c) => (Number(c.otherUser?.id) === otherId ? { ...c, read: true } : c))
          );
          setUnreadMessagesCount((n) => Math.max(0, n - 1));
          void dataBridge.markConversationRead(otherId, true).catch(() => undefined);
        }
      } catch (err) {
        if (generation !== messagesLoadSeq.current) return;
        setMessageSendError(
          err instanceof Error ? err.message : t('common.toastMessagesLoadFailed')
        );
      } finally {
        if (generation === messagesLoadSeq.current) setLoadingMessages(false);
      }
    },
    [canLoadAccountData, dataBridge, conversations]
  );

  const handleLoadMoreMessages = useCallback(async () => {
    if (!selectedOtherUserId || !messagesCursor || loadingMessages) return;
    setLoadingMessages(true);
    try {
      const res = await dataBridge.getConversationMessages(selectedOtherUserId, messagesCursor);
      setConversationMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const older = res.items.filter((m) => !seen.has(m.id));
        return [...older, ...prev].sort(
          (a, b) => new Date(a.sent_at).getTime() - new Date(b.sent_at).getTime()
        );
      });
      setMessagesCursor(res.nextHref);
    } catch {
      // ignore
    } finally {
      setLoadingMessages(false);
    }
  }, [selectedOtherUserId, messagesCursor, loadingMessages, dataBridge]);

  const handleSendMessage = useCallback(
    async (otherUserId: number, contents: string) => {
      const text = contents.trim();
      if (!text) return;
      // Блок E.3: сначала локальный пузырёк с clientId — виден сразу; серверная версия заменит его при подтверждении.
      const clientId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const isOpenChat = () => Number(selectedOtherUserIdRef.current) === Number(otherUserId);
      const localMsg: ScMessage = {
        id: clientId,
        conversation_id: '',
        sender: authState.user || undefined,
        content: text,
        sent_at: new Date().toISOString(),
      };
      if (isOpenChat()) {
        setConversationMessages((prev) =>
          prev.some((m) => m.id === clientId) ? prev : applySentMessage(prev, localMsg)
        );
      }
      setSendingMessage(true);
      setMessageSendError(null);
      const sentAfterMs = Date.now() - 30_000;
      try {
        const updatedConv = await dataBridge.sendMessage(otherUserId, contents);
        // last_message из POST не гарантирует наше сообщение: валидируем отправителя/текст/время.
        const serverSent = extractSentMessage(updatedConv.last_message, authState.user?.id, text, sentAfterMs);
        if (isOpenChat()) {
          setConversationMessages((prev) => {
            const stamped = prev.map((m) =>
              m.id === clientId ? { ...m, conversation_id: updatedConv.id } : m
            );
            return serverSent ? applySentMessage(stamped, serverSent) : stamped;
          });
        }
        setConversations((prev) => [
          updatedConv,
          ...prev.filter((c) => Number(c.otherUser?.id) !== Number(otherUserId)),
        ]);
      } catch (err) {
        // Отправка не прошла — локальный пузырёк не должен вводить в заблуждение.
        if (isOpenChat()) {
          setConversationMessages((prev) => prev.filter((m) => m.id !== clientId));
        }
        const msg = err instanceof Error ? err.message : t('common.toastMessageSendFailed');
        setMessageSendError(msg);
        throw err;
      } finally {
        setSendingMessage(false);
      }
    },
    [dataBridge, authState.user]
  );

  // «Отправить в сообщения»: caption + permalink трека в contents; вложение парсится из текста (см. shared/messageTrack.ts).
  const handleSendTrackToMessage = useCallback(
    async (otherUserId: number, caption: string) => {
      const track = trackToSend;
      if (!track) return;
      const permalink = normalizeTrackPermalink(track.permalink_url || '');
      const text = caption.trim();
      const contents = permalink ? (text ? `${text}\n${permalink}` : permalink) : text;
      if (!contents.trim()) {
        setTrackSendError(t('main.apiMessageEmpty'));
        return;
      }
      const attachment = attachmentFromTrack(track) ?? parseMessageTrackAttachment(contents);
      // Блок E.3: локальный пузырёк с clientId + вложением, серверная версия заменит при подтверждении.
      const clientId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const isOpenChat = () => Number(selectedOtherUserIdRef.current) === Number(otherUserId);
      const localMsg: ScMessage = {
        id: clientId,
        conversation_id: '',
        sender: authState.user || undefined,
        content: contents.trim(),
        sent_at: new Date().toISOString(),
        attachment,
      };
      if (isOpenChat()) {
        setConversationMessages((prev) =>
          prev.some((m) => m.id === clientId) ? prev : applySentMessage(prev, localMsg)
        );
      }
      setSendingMessage(true);
      setTrackSendError(null);
      const sentAfterMs = Date.now() - 30_000;
      try {
        const updatedConv = await dataBridge.sendMessage(otherUserId, contents, track);
        const serverSent = extractSentMessage(updatedConv.last_message, authState.user?.id, contents.trim(), sentAfterMs);
        const finalMsg: ScMessage = serverSent
          ? { ...serverSent, content: contents.trim(), attachment }
          : { ...localMsg, conversation_id: updatedConv.id };
        if (isOpenChat()) {
          setConversationMessages((prev) => applySentMessage(prev, finalMsg));
        }
        setConversations((prev) => [
          updatedConv,
          ...prev.filter((c) => Number(c.otherUser?.id) !== Number(otherUserId)),
        ]);
        showToast(t('main.messagesTrackSent'));
        setTrackToSend(null);
      } catch (err) {
        if (isOpenChat()) {
          setConversationMessages((prev) => prev.filter((m) => m.id !== clientId));
        }
        const msg = err instanceof Error ? err.message : t('common.toastMessageSendFailed');
        setTrackSendError(msg);
        // Ошибка уже показана в модалке — наружу не бросаем, чтобы модалка не закрылась.
      } finally {
        setSendingMessage(false);
      }
    },
    [trackToSend, dataBridge, authState.user, showToast]
  );

  const handleMarkConversationRead = useCallback(
    async (otherUserId: number, read: boolean) => {
      setConversations((prev) => {
        const next = prev.map((c) =>
          Number(c.otherUser?.id) === Number(otherUserId) ? { ...c, read } : c
        );
        setUnreadMessagesCount(next.filter((c) => !c.read).length);
        return next;
      });
      await dataBridge.markConversationRead(otherUserId, read).catch(() => undefined);
    },
    [dataBridge]
  );

  const handleOpenMessageWithUser = useCallback(
    (user: ScUser) => {
      navigateTo({ type: 'messages' });
      void openConversationThread(user);
    },
    [navigateTo, openConversationThread]
  );

  const handleSearchUsersForMessenger = useCallback(
    async (query: string) => {
      const res = await dataBridge.searchAll(query);
      return res.users;
    },
    [dataBridge]
  );

  const [feedFailed, setFeedFailed] = useState(false);
  const [likesFailed, setLikesFailed] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [notificationsFailed, setNotificationsFailed] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const libraryRefreshingRef = useRef(false);
  const refreshLibrary = useCallback(
    async (refreshRemoteAuth = false) => {
      if (!canLoadAccountData || libraryRefreshingRef.current) return;
      libraryRefreshingRef.current = true;
      setLoadingView(true);
      try {
        if (refreshRemoteAuth) {
          const verified = await dataBridge.getAuthState(true);
          setAuthState(verified);
          if (!verified.isAuthenticated && !verified.isDemoMode) return;
        }
        const owner = latestAuthRef.current.user?.id;
        const current = () => latestAuthRef.current.user?.id === owner &&
          (latestAuthRef.current.isAuthenticated || latestAuthRef.current.isDemoMode);
        // Optional social/history calls must not hold the main library spinner.
        void dataBridge.getPlayHistory(null).then(result => {
          if (!current()) return;
          setHistoryFailed(false);
          setHistoryItems(prev => {
            const byId = new Map<number, ScPlayHistoryEntry>();
            for (const entry of [...prev, ...result.items]) {
              if (!entry?.track?.id) continue;
              const id = entry.track_id || entry.track.id;
              const existing = byId.get(id);
              if (!existing || entry.played_at > existing.played_at) byId.set(id, { ...entry, track_id: id });
            }
            return [...byId.values()].sort((a, b) => b.played_at - a.played_at);
          });
          setHistoryCursor((prev) => keepPagedCursor(prev, result.nextHref));
        }).catch(() => { if (current()) setHistoryFailed(true); });
        void dataBridge.getNotifications(null, notificationFilter).then(result => {
          if (!current()) return;
          setNotificationsFailed(false);
          setNotificationsItems(result.items); setNotificationsCursor(result.nextHref);
        }).catch(() => { if (current()) setNotificationsFailed(true); });
        void dataBridge.getUnreadConversationsCount().then(count => {
          if (current()) setUnreadMessagesCount(count);
        }).catch(() => undefined);
        const results = await Promise.allSettled([
          dataBridge.getStreamFeed(null).then(result => {
            if (!current()) return;
            setFeedFailed(false);
            setFeedItems((prev) => mergeFirstPage(prev, result.items, (item) => item.uuid));
            setFeedCursor((prev) => keepPagedCursor(prev, result.nextHref));
          }).finally(() => setLoadingView(false)),
          dataBridge.getTrackLikes(null).then(result => {
            if (!current()) return;
            setLikesFailed(false);
            setLikesItems((prev) => mergeFirstPage(prev, result.items, (item) => item.track?.id ?? item.created_at));
            setLikesCursor((prev) => keepPagedCursor(prev, result.nextHref));
            setAuthState(prev => ({ ...prev, likedTrackIds: [...new Set([
              ...prev.likedTrackIds, ...result.items.map(item => item.track?.id).filter((id): id is number => Boolean(id)),
            ])] }));
          }),
          dataBridge.getMyPlaylists().then(result => { if (current()) setPlaylists(result); }),
        ]);
        setFeedFailed(results[0].status === 'rejected');
        setLikesFailed(results[1].status === 'rejected');
        if (results[2].status === 'rejected') {
          // Старый список остаётся на месте — показываем ошибку, а не пустое «Плейлисты».
          showToast(t('common.toastLoadSoundCloudFailed'), 'error');
        }
        if (results.every(result => result.status === 'rejected')) {
          const failure = results.find(result => result.status === 'rejected');
          if (failure?.status === 'rejected') throw failure.reason;
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : t('common.toastLoadSoundCloudFailed'), 'error');
      } finally {
        libraryRefreshingRef.current = false;
        setLoadingView(false);
      }
    },
    [canLoadAccountData, dataBridge, notificationFilter, showToast]
  );

  useEffect(() => {
    if (canLoadAccountData) {
      void refreshLibrary(false);
    }
  }, [canLoadAccountData, refreshLibrary]);

  // Load conversations whenever user opens Messenger
  useEffect(() => {
    if (activeNav.type === 'messages' && canLoadAccountData) {
      void refreshConversations();
    }
  }, [activeNav.type, canLoadAccountData, refreshConversations]);

  // Mark notifications as seen when opening Notifications view
  useEffect(() => {
    if (activeNav.type === 'notifications' && notificationsItems.length > 0) {
      markAllNotificationsRead(notificationsItems);
    }
  }, [activeNav.type, notificationsItems, markAllNotificationsRead]);

  // Окно «Нужно войти снова»: один раз за эпизод отклонения сессии
  useEffect(() => {
    const effect = sessionExpiryRef.current.update(authState);
    if (effect === 'show') setSessionExpiredOpen(true);
    else if (authState.isAuthenticated || authState.isDemoMode) setSessionExpiredOpen(false);
  }, [authState]);

  // Escape закрывает диалог «Что нового»
  useEscapeKey(() => setWhatsNewOpen(false), whatsNewOpen);

  // Escape со страницы трека или раздела профиля — вернуться на предыдущий экран (как кнопка «Назад»)
  useEscapeKey(
    () => handleNavStep('back'),
    (activeNav.type === 'track' || activeNav.type === 'profileSection') && !whatsNewOpen && !sessionExpiredOpen
  );

  // Escape закрывает окно «Нужно войти снова» (как «Позже»)
  useEffect(() => {
    if (!sessionExpiredOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        sessionExpiryRef.current.dismiss();
        setSessionExpiredOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sessionExpiredOpen]);

  // Silent 60s background refresh of notifications & unread messages
  useEffect(() => {
    if (!canLoadAccountData) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void refreshNotificationsOnly();
      void dataBridge
        .getUnreadConversationsCount()
        .then((n) => setUnreadMessagesCount(n))
        .catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [canLoadAccountData, dataBridge, refreshNotificationsOnly]);

  // Опрос открытой переписки: 12–15 с, только когда раздел «Сообщения» активен и окно видимо.
  // При скрытом окне и при уходе из раздела цикл останавливается (эффект размонтируется),
  // при возврате фокуса/видимости выполняется немедленный запрос.
  const [windowVisible, setWindowVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState === 'visible'
  );
  useEffect(() => {
    const onVisibility = () => setWindowVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  const messagesPollSeq = useRef(0);
  const canPollMessages = shouldPollMessages({
    navType: activeNav.type,
    windowVisible,
    hasSelection: Boolean(selectedOtherUserId),
    canLoad: canLoadAccountData,
  });
  useEffect(() => {
    if (!canPollMessages) return undefined;
    const otherId = Number(selectedOtherUserId);
    const generation = ++messagesPollSeq.current;
    const poll = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await dataBridge.getConversationMessages(otherId, null);
        if (generation !== messagesPollSeq.current) return;
        const myUserId = latestAuthRef.current.user?.id;
        setConversationMessages((prev) => {
          const { merged, changed } = mergeLatestMessages(prev, res.items, myUserId);
          return changed ? merged : prev;
        });
        // Список диалогов и счётчик непрочитанных — тем же циклом.
        const [convRes, unreadCount] = await Promise.all([
          dataBridge.getConversations(null),
          dataBridge.getUnreadConversationsCount(),
        ]);
        if (generation !== messagesPollSeq.current) return;
        setConversations((prev) => mergeConversations(prev, convRes.items));
        const localUnread = convRes.items.filter((c) => !c.read).length;
        setUnreadMessagesCount(Math.max(unreadCount, localUnread));
      } catch {
        // Тихо: следующий цикл повторит. Ошибку не показываем — опрос фоновый.
      }
    };
    void poll();
    const interval = window.setInterval(poll, 13_000);
    const onFocus = () => {
      void poll();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      messagesPollSeq.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPollMessages, selectedOtherUserId, dataBridge]);

  // Automatic background two-way sync when returning focus to the app (throttled to 45s)
  const lastFocusSyncRef = useRef<number>(Date.now());
  useEffect(() => {
    if (!authState.user && !authState.isDemoMode) return;
    const onFocus = () => {
      const now = Date.now();
      if (now - lastFocusSyncRef.current > 45_000) {
        lastFocusSyncRef.current = now;
        if (authState.isAuthenticated || authState.isDemoMode) void refreshLibrary(true);
        else void realBridge.getAuthState(true).then(setAuthState).catch(() => undefined);
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [authState.isAuthenticated, authState.isDemoMode, authState.user?.id, realBridge, refreshLibrary]);

  // Pick a seed track from likes or history for Recommendations
  const seedCandidates = useMemo(() => {
    const seen = new Set<number>();
    const list: ScTrack[] = [];
    for (const l of likesItems) {
      if (l.track?.id && !seen.has(l.track.id)) {
        seen.add(l.track.id);
        list.push(l.track);
      }
    }
    for (const h of historyItems) {
      if (h.track?.id && !seen.has(h.track.id)) {
        seen.add(h.track.id);
        list.push(h.track);
      }
    }
    return list;
  }, [likesItems, historyItems]);

  const activeSeedTrack =
    seedCandidates.length > 0 ? seedCandidates[seedIndex % seedCandidates.length] : null;

  const loadRecommendations = useCallback(
    async (genre = recommendGenre, seed = activeSeedTrack) => {
      if (!canLoadAccountData) return;
      const token = ++recoReqSeq.current;
      setRecoLoading(true);
      try {
        const res = await dataBridge.getRecommendations(genre, seed);
        if (token !== recoReqSeq.current) return;
        setRecommendations(res);
      } catch (err) {
        if (token !== recoReqSeq.current) return;
        showToast(err instanceof Error ? err.message : t('common.toastLoadRecommendationsFailed'), 'error');
      } finally {
        if (token === recoReqSeq.current) setRecoLoading(false);
      }
    },
    [canLoadAccountData, dataBridge, recommendGenre, activeSeedTrack, showToast]
  );

  useEffect(() => {
    if (activeNav.type === 'discover' && canLoadAccountData) {
      void loadRecommendations(recommendGenre, activeSeedTrack);
    }
  }, [activeNav.type, canLoadAccountData, recommendGenre, activeSeedTrack, loadRecommendations]);

  // Load playlist details when selected (with short cache for instant Back/Forward)
  useEffect(() => {
    if (activeNav.type !== 'playlist') return;
    const key = String(activeNav.playlistKey);
    const cached = playlistCacheRef.current.get(key);
    if (cached && Date.now() - cached.ts < 60_000) {
      setSelectedPlaylist(cached.data);
      return;
    }

    let cancelled = false;
    setSelectedPlaylist(null);
    void dataBridge
      .getPlaylistDetails(activeNav.playlistKey)
      .then((pl) => {
        if (!cancelled) {
          setCappedCache(playlistCacheRef.current, key, { data: pl, ts: Date.now() }, 15);
          setSelectedPlaylist(pl);
        }
      })
      .catch((err) => {
        if (!cancelled) showToast(err instanceof Error ? err.message : String(err), 'error');
      })
    return () => {
      cancelled = true;
    };
  }, [activeNav, dataBridge, showToast]);

  // Load user profile when selected (with LRU cache for instant Back/Forward)
  const loadProfile = useCallback(
    async (userId: number, bypassCache = false) => {
      if (!canLoadAccountData) return;
      const token = ++profileReqSeq.current;
      if (!bypassCache) {
        const cached = profileCacheRef.current.get(userId);
        if (cached && Date.now() - cached.ts < 60_000) {
          setProfileData(cached.data);
          setProfileLoading(false);
          return;
        }
      }
      setProfileLoading(true);
      try {
        const data = await dataBridge.getUserProfile(userId);
        if (token !== profileReqSeq.current) return;
        setCappedCache(profileCacheRef.current, userId, { data, ts: Date.now() }, 15);
        setProfileData(data);
      } catch (err) {
        if (token !== profileReqSeq.current) return;
        showToast(err instanceof Error ? err.message : t('common.toastProfileLoadFailed'), 'error');
      } finally {
        if (token === profileReqSeq.current) setProfileLoading(false);
      }
    },
    [canLoadAccountData, dataBridge, showToast]
  );

  const ensureProfileFollowings = useCallback(
    async (userId: number, bypassCache = false) => {
      if (!canLoadAccountData) return;
      const token = ++followingsReqSeq.current;
      const cached = followingsCacheRef.current.get(userId);
      if (!bypassCache && cached) {
        // Кэш сессии показываем мгновенно, первую страницу тихо обновляем в фоне.
        setProfileFollowings(cached.data);
        setFollowingsLoadedUserId(userId);
        const startedAt = performance.now();
        try {
          const res = await dataBridge.getUserFollowings(userId, null, PROFILE_PEOPLE_PAGE_SIZE);
          if (token !== followingsReqSeq.current) return;
          const tail = cached.data.items.slice(res.items.length);
          const data: PaginatedResult<ScUser> = {
            items: appendUniqueItems(res.items, tail, (u) => u.id),
            nextHref: cached.data.items.length > res.items.length ? cached.data.nextHref : res.nextHref,
          };
          setCappedCache(followingsCacheRef.current, userId, { data, ts: Date.now() }, 10);
          setProfileFollowings(data);
          console.debug(`[profile-people] followings refresh user=${userId} ms=${Math.round(performance.now() - startedAt)}`);
        } catch {
          // Тихое обновление: ошибку не показываем, остаётся кэш.
        }
        return;
      }
      setLoadingFollowings(true);
      const startedAt = performance.now();
      try {
        const res = await dataBridge.getUserFollowings(userId, null, PROFILE_PEOPLE_PAGE_SIZE);
        if (token !== followingsReqSeq.current) return;
        setCappedCache(followingsCacheRef.current, userId, { data: res, ts: Date.now() }, 10);
        setProfileFollowings(res);
        setFollowingsLoadedUserId(userId);
        console.debug(`[profile-people] followings first-page user=${userId} ms=${Math.round(performance.now() - startedAt)}`);
      } catch (err) {
        if (token !== followingsReqSeq.current) return;
        showToast(
          err instanceof Error ? err.message : t('common.toastFollowingsLoadFailed'),
          'error'
        );
      } finally {
        if (token === followingsReqSeq.current) setLoadingFollowings(false);
      }
    },
    [canLoadAccountData, dataBridge, showToast]
  );

  const loadMoreProfileFollowings = useCallback(
    async (userId: number) => {
      if (loadingMoreFollowings || !profileFollowings.nextHref) return;
      const token = ++followingsReqSeq.current;
      const cursor = profileFollowings.nextHref;
      setLoadingMoreFollowings(true);
      try {
        const res = await dataBridge.getUserFollowings(userId, cursor, PROFILE_PEOPLE_PAGE_SIZE);
        if (token !== followingsReqSeq.current) return;
        setProfileFollowings((prev) => {
          const next = { items: appendUniqueItems(prev.items, res.items, (u) => u.id), nextHref: res.nextHref };
          setCappedCache(followingsCacheRef.current, userId, { data: next, ts: Date.now() }, 10);
          return next;
        });
      } catch (err) {
        if (token !== followingsReqSeq.current) return;
        showToast(
          err instanceof Error ? err.message : t('common.toastFollowingsLoadMoreFailed'),
          'error'
        );
      } finally {
        if (token === followingsReqSeq.current) setLoadingMoreFollowings(false);
      }
    },
    [loadingMoreFollowings, profileFollowings.nextHref, dataBridge, showToast]
  );

  const ensureProfileFollowers = useCallback(
    async (userId: number, bypassCache = false) => {
      if (!canLoadAccountData) return;
      const token = ++followersReqSeq.current;
      const cached = followersCacheRef.current.get(userId);
      if (!bypassCache && cached) {
        // Кэш сессии показываем мгновенно, первую страницу тихо обновляем в фоне.
        setProfileFollowers(cached.data);
        setFollowersLoadedUserId(userId);
        const startedAt = performance.now();
        try {
          const res = await dataBridge.getUserFollowers(userId, null, PROFILE_PEOPLE_PAGE_SIZE);
          if (token !== followersReqSeq.current) return;
          const tail = cached.data.items.slice(res.items.length);
          const data: PaginatedResult<ScUser> = {
            items: appendUniqueItems(res.items, tail, (u) => u.id),
            nextHref: cached.data.items.length > res.items.length ? cached.data.nextHref : res.nextHref,
          };
          setCappedCache(followersCacheRef.current, userId, { data, ts: Date.now() }, 10);
          setProfileFollowers(data);
          console.debug(`[profile-people] followers refresh user=${userId} ms=${Math.round(performance.now() - startedAt)}`);
        } catch {
          // Тихое обновление: ошибку не показываем, остаётся кэш.
        }
        return;
      }
      setLoadingFollowers(true);
      const startedAt = performance.now();
      try {
        const res = await dataBridge.getUserFollowers(userId, null, PROFILE_PEOPLE_PAGE_SIZE);
        if (token !== followersReqSeq.current) return;
        setCappedCache(followersCacheRef.current, userId, { data: res, ts: Date.now() }, 10);
        setProfileFollowers(res);
        setFollowersLoadedUserId(userId);
        console.debug(`[profile-people] followers first-page user=${userId} ms=${Math.round(performance.now() - startedAt)}`);
      } catch (err) {
        if (token !== followersReqSeq.current) return;
        showToast(
          err instanceof Error ? err.message : t('common.toastFollowersLoadFailed'),
          'error'
        );
      } finally {
        if (token === followersReqSeq.current) setLoadingFollowers(false);
      }
    },
    [canLoadAccountData, dataBridge, showToast]
  );

  const loadMoreProfileFollowers = useCallback(
    async (userId: number) => {
      if (loadingMoreFollowers || !profileFollowers.nextHref) return;
      const token = ++followersReqSeq.current;
      const cursor = profileFollowers.nextHref;
      setLoadingMoreFollowers(true);
      try {
        const res = await dataBridge.getUserFollowers(userId, cursor, PROFILE_PEOPLE_PAGE_SIZE);
        if (token !== followersReqSeq.current) return;
        setProfileFollowers((prev) => {
          const next = { items: appendUniqueItems(prev.items, res.items, (u) => u.id), nextHref: res.nextHref };
          setCappedCache(followersCacheRef.current, userId, { data: next, ts: Date.now() }, 10);
          return next;
        });
      } catch (err) {
        if (token !== followersReqSeq.current) return;
        showToast(
          err instanceof Error ? err.message : t('common.toastFollowersLoadMoreFailed'),
          'error'
        );
      } finally {
        if (token === followersReqSeq.current) setLoadingMoreFollowers(false);
      }
    },
    [loadingMoreFollowers, profileFollowers.nextHref, dataBridge, showToast]
  );

  // Блок G: предзагрузка первых порций подписчиков и подписок, пока открыт профиль.
  // После неё клик по счётчику в шапке открывает раздел мгновенно (кэш сессии).
  const prefetchProfilePeople = useCallback(
    async (userId: number) => {
      const prefetch = async (kind: 'followers' | 'followings') => {
        const cache = kind === 'followers' ? followersCacheRef.current : followingsCacheRef.current;
        if (cache.has(userId)) return;
        const startedAt = performance.now();
        try {
          const res =
            kind === 'followers'
              ? await dataBridge.getUserFollowers(userId, null, PROFILE_PEOPLE_PAGE_SIZE)
              : await dataBridge.getUserFollowings(userId, null, PROFILE_PEOPLE_PAGE_SIZE);
          setCappedCache(cache, userId, { data: res, ts: Date.now() }, 10);
          console.debug(`[profile-people] ${kind} prefetch user=${userId} ms=${Math.round(performance.now() - startedAt)}`);
        } catch {
          // Тихо: предзагрузка не должна показывать ошибки.
        }
      };
      await Promise.all([prefetch('followers'), prefetch('followings')]);
    },
    [dataBridge]
  );

  useEffect(() => {
    const userId = profileData?.user?.id;
    if (!userId || !canLoadAccountData) return;
    void prefetchProfilePeople(userId);
  }, [profileData?.user?.id, canLoadAccountData, prefetchProfilePeople]);

  // Страница трека: свежие данные + комментарии отдельным компонентом.
  // seq-guard отсекает ответ по уже покинутому треку; сид сохраняется, если id совпал.
  useEffect(() => {
    if (activeNav.type !== 'track') return undefined;
    const id = activeNav.trackId;
    const generation = ++trackPageSeq.current;
    setTrackPageLoading(true);
    setTrackPageData((prev) => (prev && prev.id === id ? prev : null));
    dataBridge
      .getTrackDetails(id)
      .then((track) => {
        if (generation === trackPageSeq.current) setTrackPageData(track);
      })
      .catch(() => {
        if (generation !== trackPageSeq.current) return;
        setTrackPageData((prev) => (prev && prev.id === id ? prev : null));
        showToast(t('common.toastTrackLoadFailed'), 'error');
      })
      .finally(() => {
        if (generation === trackPageSeq.current) setTrackPageLoading(false);
      });
    return () => {
      trackPageSeq.current++;
    };
  }, [activeNav, dataBridge]);

  useEffect(() => {
    if ((activeNav.type === 'profile' || activeNav.type === 'profileSection') && canLoadAccountData) {
      // Смена цели профиля гасит незавершённые запросы подписчиков/подписок предыдущего (Этап 2, п. 6).
      followersReqSeq.current += 1;
      followingsReqSeq.current += 1;
      const cached = profileCacheRef.current.get(activeNav.userId);
      if (cached && Date.now() - cached.ts < 60_000) {
        setProfileData(cached.data);
      } else {
        setProfileData(null);
      }
      const cachedFollowings = followingsCacheRef.current.get(activeNav.userId);
      if (cachedFollowings && Date.now() - cachedFollowings.ts < 60_000) {
        setProfileFollowings(cachedFollowings.data);
        setFollowingsLoadedUserId(activeNav.userId);
      } else {
        setProfileFollowings({ items: [], nextHref: null });
        setFollowingsLoadedUserId(null);
      }
      const cachedFollowers = followersCacheRef.current.get(activeNav.userId);
      if (cachedFollowers && Date.now() - cachedFollowers.ts < 60_000) {
        setProfileFollowers(cachedFollowers.data);
        setFollowersLoadedUserId(activeNav.userId);
      } else {
        setProfileFollowers({ items: [], nextHref: null });
        setFollowersLoadedUserId(null);
      }
      void loadProfile(activeNav.userId, false);
    }
  }, [activeNav, canLoadAccountData, loadProfile]);

  const openArtistProfile = useCallback(
    (userId: number) => {
      navigateTo({ type: 'profile', userId });
    },
    [navigateTo]
  );

  // Открытие внутриприложенной страницы трека: по клику на название в списках
  // и на карточку в переписке. Трек-объект кладём сразу (мгновенная отрисовка),
  // свежие данные дотягиваются эффектом после смены activeNav.
  // Редактирование своего трека: встроенный вид SoundCloud на странице редактирования трека.
  const openUploadEdit = useCallback((track: ScTrack) => {
    const url = buildTrackEditUrl(track.permalink_url);
    if (!url) return;
    setUploadTargetUrl(url);
    navigateTo({ type: 'upload' });
  }, [navigateTo]);

  const openTrack = useCallback(
    (track: ScTrack) => {
      if (!track || !Number.isSafeInteger(track.id) || track.id <= 0) return;
      setTrackPageData(track);
      navigateTo({ type: 'track', trackId: track.id });
    },
    [navigateTo]
  );

  const openMyProfileOrAuth = useCallback(() => {
    if (authState.user?.id && canLoadAccountData) {
      navigateTo({ type: 'profile', userId: authState.user.id });
    } else {
      setAuthModalOpen(true);
    }
  }, [authState.user?.id, canLoadAccountData, navigateTo]);

  // Automatic silent background update after every user action (likes, reposts, playlists, follows, history)
  const scheduleSilentSync = useCallback(
    (areas: Array<'likes' | 'stream' | 'playlists' | 'history' | 'profile'>) => {
      if (silentSyncTimerRef.current) clearTimeout(silentSyncTimerRef.current);
      silentSyncTimerRef.current = setTimeout(async () => {
        const bridge = dataBridgeRef.current;
        const set = new Set(areas);
        try {
          const jobs: Promise<void>[] = [];
          if (set.has('likes')) {
            jobs.push(
              bridge.getTrackLikes(null).then((res) => {
                setLikesItems(res.items);
                setLikesCursor(res.nextHref);
              })
            );
          }
          if (set.has('stream')) {
            jobs.push(
              bridge.getStreamFeed(null).then((res) => {
                setFeedItems(res.items);
                setFeedCursor(res.nextHref);
              })
            );
          }
          if (set.has('playlists')) {
            jobs.push(
              bridge.getMyPlaylists().then((pls) => {
                setPlaylists(pls);
              })
            );
          }
          if (set.has('history')) {
            jobs.push(
              bridge.getPlayHistory(null).then((res) => {
                setHistoryItems((prev) => {
                  const byId = new Map<number, ScPlayHistoryEntry>();
                  for (const entry of [...prev, ...res.items]) {
                    if (!entry?.track?.id) continue;
                    const tid = entry.track_id || entry.track.id;
                    const existing = byId.get(tid);
                    if (!existing || entry.played_at > existing.played_at) {
                      byId.set(tid, { ...entry, track_id: tid });
                    }
                  }
                  return Array.from(byId.values()).sort((a, b) => b.played_at - a.played_at);
                });
                setHistoryCursor(res.nextHref);
              })
            );
          }
          const curNav = activeNavRef.current;
          if (set.has('profile') && curNav.type === 'profile') {
            profileCacheRef.current.delete(curNav.userId);
            jobs.push(
              bridge.getUserProfile(curNav.userId).then((prof) => {
                setCappedCache(profileCacheRef.current, curNav.userId, { data: prof, ts: Date.now() }, 15);
                setProfileData(prof);
              })
            );
          }
          if (curNav.type === 'playlist' && set.has('playlists')) {
            const key = String(curNav.playlistKey);
            playlistCacheRef.current.delete(key);
            jobs.push(
              bridge.getPlaylistDetails(curNav.playlistKey).then((pl) => {
                setCappedCache(playlistCacheRef.current, key, { data: pl, ts: Date.now() }, 15);
                setSelectedPlaylist(pl);
              })
            );
          }
          await Promise.allSettled(jobs);
        } catch {
          // silent background sync
        }
      }, 650);
    },
    []
  );

  const handleVolumeChange = useCallback(
    (nextVol: number) => {
      const clamped = Math.max(0, Math.min(1, nextVol));
      volumeRef.current = clamped;
      setVolume(clamped);
      audioRef.current?.setVolume(clamped);
      try {
        localStorage.setItem(VOLUME_BACKUP_KEY, String(clamped));
      } catch {
        // ignore
      }
      if (volumeSaveTimerRef.current) clearTimeout(volumeSaveTimerRef.current);
      volumeSaveTimerRef.current = setTimeout(() => {
        void realBridge.saveVolume(clamped);
      }, 150);
    },
    [realBridge]
  );

  // Remember the level before muting so unmuting restores it exactly.
  const lastNonZeroVolumeRef = useRef(readInitialVolume() > 0 ? readInitialVolume() : 0.85);
  const handleToggleMute = useCallback(
    (currentVolume: number) => {
      if (currentVolume > 0) {
        lastNonZeroVolumeRef.current = currentVolume;
        handleVolumeChange(0);
      } else {
        handleVolumeChange(lastNonZeroVolumeRef.current > 0 ? lastNonZeroVolumeRef.current : 0.85);
      }
    },
    [handleVolumeChange]
  );

  // Оформление применяется мгновенно (тема читает uiCustomization), но запись —
  // только после подтверждения IPC: при ошибке откатываем тему и показываем toast,
  // а плашку «сохранено» настройки не покажут, пока saveSettings не завершился (uiSaving).
  const [uiSaving, setUiSaving] = useState(false);
  const handleUiCustomizationChange = useCallback(
    (nextUi: UiCustomizationSettings) => {
      const normalized = normalizeUiCustomization(nextUi);
      const prevUi = uiCustomization;
      if (normalized.floatingSidebar && !uiCustomization.floatingSidebar) {
        setFloatingSidebarOpen(false);
      }
      setUiCustomization(normalized);
      if (!settings) return;
      const optimistic = { ...settings, ui: normalized };
      setUiSaving(true);
      realBridge.saveSettings(optimistic)
        .then((saved) => { setSettings(saved); setUiSaving(false); })
        .catch((error: unknown) => {
          setUiSaving(false);
          setUiCustomization((current) => (current === normalized ? prevUi : current));
          showToast(error instanceof Error ? error.message : t('settings.toastAppearanceSaveFailed'), 'error');
        });
    },
    [settings, realBridge, uiCustomization]
  );

  type SidebarPanelMode = 'expanded' | 'compact' | 'floating';
  const sidebarPanelMode: SidebarPanelMode = uiCustomization.floatingSidebar ? 'floating' : sidebarCompact ? 'compact' : 'expanded';
  const persistSidebarCompact = (compact: boolean) => {
    setSidebarCompact(compact);
    try {
      localStorage.setItem('wc-sidebar-compact', compact ? '1' : '0');
    } catch {
      /* хранилище недоступно — компактность просто не сохранится */
    }
  };
  const cycleSidebarPanelMode = () => {
    if (sidebarPanelMode === 'expanded') {
      persistSidebarCompact(true);
      showToast(t('common.toastPanelCompact'));
    } else if (sidebarPanelMode === 'compact') {
      persistSidebarCompact(false);
      handleUiCustomizationChange({ ...uiCustomization, floatingSidebar: true });
      showToast(t('common.toastPanelHidden'));
    } else {
      handleUiCustomizationChange({ ...uiCustomization, floatingSidebar: false });
      persistSidebarCompact(false);
      showToast(t('common.toastPanelNormal'));
    }
  };

  const activeProxyProfile = useMemo(() => {
    if (!settings) return null;
    return settings.profiles.find((p) => p.id === settings.activeProfileId) || settings.profiles[0] || null;
  }, [settings]);

  const proxyWidgetEnabled = Boolean(
    activeProxyProfile && activeProxyProfile.mode !== 'direct'
  );

  const [proxySwitching, setProxySwitching] = useState(false);
  const handleToggleProxyWidget = useCallback(
    async (enable: boolean) => {
      if (!settings || proxySwitching) return;
      const previousSettings = settings;
      const previousUi = uiCustomization;
      let pendingCandidateName: string | null = null;
      setProxySwitching(true);
      try {
      if (enable) {
        const candidate =
          settings.profiles.find(
            (p) => p.id === uiCustomization.lastProxyProfileId && p.mode !== 'direct'
          ) || settings.profiles.find((p) => p.mode !== 'direct');
        if (!candidate) {
          showToast(t('network.toastProxySetupNeeded'), 'error');
          return;
        }
        const saved = await realBridge.saveSettings({
          ...settings,
          activeProfileId: candidate.id,
        });
        setSettings(saved);
        pendingCandidateName = candidate.name;
      } else {
        const existingDirect = settings.profiles.find((p) => p.mode === 'direct');
        const directProfile = existingDirect || {
          id: 'direct',
          name: t('network.directProfileName'),
          mode: 'direct' as const,
          proxyUrl: '',
          uri: '',
          localPort: 17890,
        };
        const nextProfiles = existingDirect
          ? settings.profiles
          : [...settings.profiles, directProfile];
        const nextUi: UiCustomizationSettings = {
          ...uiCustomization,
          lastProxyProfileId:
            activeProxyProfile && activeProxyProfile.mode !== 'direct'
              ? activeProxyProfile.id
              : uiCustomization.lastProxyProfileId,
        };
        setUiCustomization(nextUi);
        const saved = await realBridge.saveSettings({
          ...settings,
          profiles: nextProfiles,
          activeProfileId: directProfile.id,
          ui: nextUi,
        });
        setSettings(saved);
      }
      // saveSettings в main блокируется до финального результата applySettings,
      // поэтому прочитанный здесь статус — окончательный (после всех повторов).
      const status = await realBridge.getConnectionStatus(); setConnectionStatus(status);
      if (status.state === 'error') {
        // Откат и error-тост — только по финальной ошибке, не по промежуточным повторам.
        // saveSettings(previousSettings) не вызывает повторный full apply,
        // потому что сетевые настройки идентичны предыдущим (networkChanged=false в main).
        try {
          const rolledBack = await realBridge.saveSettings(previousSettings);
          setSettings(rolledBack);
          setUiCustomization(previousUi);
          const restored = await realBridge.getConnectionStatus();
          setConnectionStatus(restored);
        } catch { /* откат не удался — оставляем как есть */ }
        showToast(status.lastError || t('network.toastProfileConnectFailed'), 'error');
      } else if (enable && status.state === 'connected' && pendingCandidateName) {
        showToast(t('network.toastProxyConnected', { name: pendingCandidateName }));
      } else if (!enable && status.state === 'connected') {
        showToast(t('network.toastProxyDisabled'));
      }
      } catch (error) { showToast(error instanceof Error ? error.message : t('network.toastProxySwitchFailed'), 'error'); }
      finally { setProxySwitching(false); }
    },
    [settings, uiCustomization, activeProxyProfile, realBridge, showToast, proxySwitching]
  );

  const handleEnterMiniPlayer = useCallback(async () => {
    setNowPlayingOpen(false);
    setShowQueue(false);
    setFloatingSidebarOpen(false);
    setMiniPlayer(true);
    setAlwaysOnTop(true);
    await realBridge.setMiniPlayerMode(true);
  }, [realBridge]);

  const handleExitMiniPlayer = useCallback(async () => {
    setMiniPlayer(false);
    setAlwaysOnTop(false);
    await realBridge.setMiniPlayerMode(false);
  }, [realBridge]);

  const handleToggleAlwaysOnTop = useCallback(async () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    await realBridge.setAlwaysOnTop(next);
  }, [alwaysOnTop, realBridge]);

  const playRequestRef = useRef(0);
  const playIndex = useCallback(
    async (
      targetQueue: ScTrack[],
      index: number,
      options: { historyMode?: 'push' | 'skip'; crossfade?: boolean; startPositionMs?: number; skipOnError?: boolean } = { historyMode: 'push' }
    ) => {
      const requestId = ++playRequestRef.current;
      nextPriorityRef.current = null;
      pendingResumeMsRef.current = null;
      if (options.skipOnError !== true) consecutiveAutoSkipsRef.current = 0;
      const track = targetQueue[index];
      if (!track || !audioRef.current) return;

      // Skip telemetry: bailing on a wave track inside 15s down-votes its artist for this session.
      const leavingTrack = currentTrackRef.current;
      if (leavingTrack && waveModeActiveRef.current) {
        const playedMs = currentMsRef.current;
        if (playedMs < 15000 && leavingTrack.user?.id) {
          const artistId = leavingTrack.user.id;
          waveSkipCountsRef.current.set(artistId, (waveSkipCountsRef.current.get(artistId) || 0) + 1);
          persistWaveSkips(waveSkipCountsRef.current);
        }
      }

      const prevTrack = currentTrackRef.current;
      const prevQueue = queueRef.current;
      const prevIdx = currentIndexRef.current;

      if (options.historyMode !== 'skip') {
        if (prevTrack && prevTrack.id !== track.id && prevIdx >= 0) {
          playbackBackStackRef.current.push({
            track: prevTrack,
            queue: prevQueue,
            index: prevIdx,
          });
          if (playbackBackStackRef.current.length > 120) {
            playbackBackStackRef.current.shift();
          }
        }
        playbackForwardStackRef.current = [];
      }

      if (prevQueue !== targetQueue) {
        shufflePlayedIndicesRef.current.clear();
      }
      shufflePlayedIndicesRef.current.add(index);

      // Логические рефы применяются сразу: они нужны движку, handleNext и crossfadeCheck.
      queueRef.current = targetQueue;
      currentIndexRef.current = index;
      currentTrackRef.current = track;
      crossfadeStateRef.current = { trackId: null };
      prefetchMarkRef.current = null; // разрешаем пре-резолв для нового трека заново
      streamRetryStageRef.current = { trackId: track.id, stage: 0 };
      recordedPlayTrackIdRef.current = null;
      waveSessionPlayedIdsRef.current.add(track.id);
      const playedFp = buildFingerprintString(track);
      waveSessionPlayedFpsRef.current.add(playedFp);
      persistWavePlayed(track.id, playedFp);

      // Коммит UI (шапка, прогресс, лирика, палитра обложки, волноформа).
      // Для кроссфейда откладывается до момента, когда новый трек реально начал звучать
      // (колбэк engine.onCrossfadeStart → pendingFadeUiCommitRef), чтобы интерфейс не
      // переключался раньше слышимого аудио.
      const applyTrackUi = () => {
        setQueue(targetQueue);
        setCurrentIndex(index);
        setCurrentMsNow(0);
        setDurationMs(track.duration || 0);
        setBufferedRatio(0);
        setWaveform(null);

        const art = getHighResArtwork(track.artwork_url);
        void extractArtworkPalette(art, track.demoSynth?.accent).then((pal) => {
          if (requestId !== playRequestRef.current) return;
          setCoverPalette(pal);
        });

        if (track.waveform_url) {
          void dataBridgeRef.current
            .getWaveform(track.waveform_url)
            .then((wf) => { if (requestId === playRequestRef.current) setWaveform(wf); })
            .catch(() => { if (requestId === playRequestRef.current) setWaveform(null); });
        }
      };

      if (options.crossfade) {
        pendingFadeUiCommitRef.current = applyTrackUi;
      } else {
        setIsLoadingStream(true);
        applyTrackUi();
      }

      try {
        // Если следующий поток уже пре-резолвлен (см. maybePrefetchNext) — используем его.
        const prefetched = prefetchCacheRef.current?.take(track.id) ?? null;
        const stream = prefetched ?? (await dataBridgeRef.current.resolveTrackStream(track));
        consecutiveAutoSkipsRef.current = 0;
        if (requestId !== playRequestRef.current) return;
        const engine = audioRef.current;
        const fading = options.crossfade && engine ? await engine.crossfadeTo(track, stream) : false;
        if (fading) {
          // Штатный путь: applyTrackUi уже дёрнулся колбэком onCrossfadeStart внутри beginFade.
          // Страховка на случай, если fade стартовал, но коммит не дошёл (например, гонка поколений).
          if (pendingFadeUiCommitRef.current) {
            const flush = pendingFadeUiCommitRef.current;
            pendingFadeUiCommitRef.current = null;
            flush();
          }
        }
        if (!fading) {
          if (pendingFadeUiCommitRef.current) {
            // Фейд не стартовал (например, пауза нажалась во время резолва) — переходим сразу.
            const flush = pendingFadeUiCommitRef.current;
            pendingFadeUiCommitRef.current = null;
            flush();
          }
          // Пауза/стоп, нажатый во время резолва кроссфейда, не должен сам запускать звук:
          // загружаем трек и тут же ставим на паузу — UI остаётся консистентным.
          const stillWanted = engine?.isPlaybackWanted() ?? true;
          await engine?.loadAndPlay(track, stream);
          if (!fading && requestId === playRequestRef.current) {
            try {
              const explicitPosition =
                typeof options.startPositionMs === 'number' && Number.isFinite(options.startPositionMs)
                  ? Math.max(0, Math.floor(options.startPositionMs))
                  : null;
              const duration = track.duration || 0;
              const resumeMs =
                explicitPosition !== null
                  ? duration > 0 && explicitPosition >= duration
                    ? 0
                    : explicitPosition
                  : restoreLongTrackPosition(
                      readLongTrackMemory(localStorage),
                      track.id,
                      duration
                    );
              if (resumeMs !== null) {
                audioRef.current?.seek(resumeMs);
                setCurrentMsNow(resumeMs);
                showToast(t('player.resumeFrom', { when: formatDuration(resumeMs) }));
              }
            } catch {
              // localStorage недоступен — играем с начала
            }
          }
          if (options.crossfade && engine && !stillWanted) {
            engine.pause();
          }
        }
      } catch (err) {
        if (requestId !== playRequestRef.current) return;
        // Поток не резолвлен — откладывать нечего: UI и так показывает «старый» трек.
        pendingFadeUiCommitRef.current = null;
        showToast(err instanceof Error ? err.message : t('player.streamLoadFailed'), 'error');
        setIsPlaying(false);
        if (options.skipOnError === true) {
          // Недоступный трек — пропускаем и переходим к следующему (максимум 5 подряд).
          const attempts = consecutiveAutoSkipsRef.current + 1;
          consecutiveAutoSkipsRef.current = attempts;
          if (attempts <= 5) {
            window.setTimeout(() => handleNextRef.current({ skipOnError: true }), 800);
          }
        }
      } finally {
        crossfadeInFlightRef.current = false;
        if (requestId === playRequestRef.current) setIsLoadingStream(false);
      }
    },
    [showToast]
  );

  const handleNext = useCallback((opts?: { crossfade?: boolean; skipOnError?: boolean }) => {
    const crossfade = opts?.crossfade === true;
    const skipOnError = opts?.skipOnError === true;
    const withSkip = skipOnError ? ({ skipOnError: true } as const) : {};
    const q = queueRef.current;
    const idx = currentIndexRef.current;
    const rep = repeatRef.current;
    const shuf = shuffleRef.current;
    if (q.length === 0) return;

    if (playbackForwardStackRef.current.length > 0) {
      const fwd = playbackForwardStackRef.current.pop()!;
      const curTrack = currentTrackRef.current;
      if (curTrack && idx >= 0) {
        playbackBackStackRef.current.push({ track: curTrack, queue: q, index: idx });
      }
      const fwdValid = fwd.queue[fwd.index]?.id === fwd.track.id;
      void playIndex(fwdValid ? fwd.queue : [fwd.track], fwdValid ? fwd.index : 0, {
        historyMode: 'skip',
        crossfade,
        ...withSkip,
      });
      return;
    }

    const priority = nextPriorityRef.current;
    if (priority !== null && priority !== idx && q[priority]) {
      void playIndex(q, priority, { historyMode: 'push', crossfade, ...withSkip });
      return;
    }

    if (shuf && q.length > 1) {
      const nextIdx = chooseShuffleNext(q.length, idx, shufflePlayedIndicesRef.current, rep === 'all');
      if (nextIdx !== null) void playIndex(q, nextIdx, { historyMode: 'push', crossfade, ...withSkip });
      else if (crossfade) {
        // Ничего не осталось — пусть трек доиграет до конца естественно (onEnded разберётся).
        crossfadeInFlightRef.current = false;
      } else { ++playRequestRef.current; audioRef.current?.pause(); setIsPlaying(false); setIsLoadingStream(false); }
      return;
    }

    const nextIdx = idx + 1;
    if (nextIdx < q.length) {
      void playIndex(q, nextIdx, { historyMode: 'push', crossfade, ...withSkip });
    } else if (rep === 'all') {
      void playIndex(q, 0, { historyMode: 'push', crossfade, ...withSkip });
    } else if (crossfade) {
      // Конец очереди — не глушим трек за crossfadeSec секунд до конца.
      crossfadeInFlightRef.current = false;
    } else {
      ++playRequestRef.current;
      audioRef.current?.pause();
      setIsPlaying(false);
      setIsLoadingStream(false);
    }
  }, [playIndex]);
  const handleNextRef = useRef(handleNext);
  handleNextRef.current = handleNext;

  const handlePrev = useCallback(() => {
    const q = queueRef.current;
    const idx = currentIndexRef.current;
    const rep = repeatRef.current;
    if (q.length === 0) return;

    if (currentMsRef.current > 4000) {
      audioRef.current?.seek(0);
      setCurrentMsNow(0);
      return;
    }

    if (playbackBackStackRef.current.length > 0) {
      const prevSnap = playbackBackStackRef.current.pop()!;
      const curTrack = currentTrackRef.current;
      if (curTrack && idx >= 0) {
        playbackForwardStackRef.current.push({ track: curTrack, queue: q, index: idx });
      }
      const prevValid = prevSnap.queue[prevSnap.index]?.id === prevSnap.track.id;
      void playIndex(prevValid ? prevSnap.queue : [prevSnap.track], prevValid ? prevSnap.index : 0, {
        historyMode: 'skip',
      });
      return;
    }

    const prevIdx = idx - 1;
    if (prevIdx >= 0) {
      void playIndex(q, prevIdx, { historyMode: 'skip' });
    } else if (rep === 'all') {
      void playIndex(q, q.length - 1, { historyMode: 'skip' });
    }
  }, [playIndex]);

  const fetchLyricsForTrack = useCallback(async (track: ScTrack) => {
    const requestId = ++lyricsRequestRef.current;
    setLyricsTrack(track);
    const cached = lyricsCacheRef.current.get(track.id);
    if (cached) {
      setLyricsData(cached);
      setLyricsLoading(false);
      return;
    }
    setLyricsData(null);
    setLyricsLoading(true);
    try {
      const res = await dataBridgeRef.current.getTrackLyrics(track);
      setCappedCache(lyricsCacheRef.current, track.id, res, 40);
      if (requestId === lyricsRequestRef.current) setLyricsData(res);
    } catch {
      if (requestId !== lyricsRequestRef.current) return;
      setLyricsData({
        trackId: track.id,
        source: 'none',
        plainLyrics: null,
        description: track.description || null,
        hasDescriptionLyrics: false,
      });
    } finally {
      if (requestId === lyricsRequestRef.current) setLyricsLoading(false);
    }
  }, []);

  // Immersive player shows the lyrics panel inline; fetch silently when it opens.
  useEffect(() => {
    if (nowPlayingOpen && currentTrack) {
      void fetchLyricsForTrack(currentTrack);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowPlayingOpen, currentTrack?.id, fetchLyricsForTrack]);

  const openLyricsForTrack = useCallback(
    (track: ScTrack) => {
      setLyricsModalOpen(true);
      void fetchLyricsForTrack(track);
    },
    [fetchLyricsForTrack]
  );

  const handleTogglePlay = useCallback(() => {
    if (!currentTrackRef.current || !audioRef.current) return;
    if (isPlayingRef.current) {
      audioRef.current.pause();
      return;
    }
    const pending = pendingResumeMsRef.current;
    if (pending && currentTrackRef.current.id === pending.trackId) {
      if (!canLoadAccountDataRef.current) {
        // Сессия неактивна — не грузим трек, плеер ждёт входа.
        showToast(t('player.signInToResumePlayback'), 'error');
        return;
      }
      pendingResumeMsRef.current = null;
      void playIndex(queueRef.current, currentIndexRef.current, {
        historyMode: 'skip',
        startPositionMs: pending.positionMs,
        skipOnError: true,
      });
      return;
    }
    pendingResumeMsRef.current = null;
    void audioRef.current.resume();
  }, [playIndex, showToast]);

  const handleStopPlayback = useCallback(() => {
    if (!audioRef.current) return;
    audioRef.current.stop();
    setCurrentMsNow(0);
    setIsPlaying(false);
  }, []);

  const handleSeekBy = useCallback((deltaMs: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const dur = durationMsRef.current || 0;
    const nextMs = Math.max(0, Math.min(dur > 0 ? dur : Infinity, currentMsRef.current + deltaMs));
    audio.seek(nextMs);
    setCurrentMsNow(nextMs);
  }, []);

  // onTimeUpdate бьёт 4–7 раз в секунду; React-state на весь App коммитим не чаще 4 раз в секунду.
  const throttledTimeStateRef = useRef(
    createTimeThrottle((cur: number, buf: number) => {
      setCurrentMs(cur);
      setBufferedRatio(buf);
    }, 250)
  );
  // Мгновенная установка позиции (seek/stop/конец трека): гасим отложенный хвостовой
  // вызов троттла, чтобы старый тик не откатывал ползунок после перемотки.
  function setCurrentMsNow(ms: number) {
    throttledTimeStateRef.current.cancel();
    setCurrentMs(ms);
  }

  const handleTrackEnded = useCallback(() => {
    if (sleepSettingRef.current === 'track') {
      setSleepSetting(null);
      audioRef.current?.pause();
      setCurrentMsNow(0);
      setIsPlaying(false);
      showToast(t('player.sleepTimerStopped'));
      return;
    }
    const q = queueRef.current;
    const idx = currentIndexRef.current;
    if (repeatRef.current === 'one' && idx >= 0 && q[idx]) {
      void playIndex(q, idx, { historyMode: 'skip' });
    } else {
      handleNext();
    }
  }, [handleNext, playIndex, showToast]);

  // Кроссфейд: вызывается из onTimeUpdate; один раз на трек, когда до конца осталось
  // не больше crossfadeSec секунд. Либо стартуем fade-повтор (repeat=one), либо обычный Next.
  const crossfadeCheck = useCallback(
    (curMs: number, durMs: number) => {
      const xf = crossfadeSecRef.current;
      if (xf <= 0) return;
      const track = currentTrackRef.current;
      if (!track) return;
      // Демо-треки не кроссфадим: движок отклонит fade, лучше естественный переход.
      if (track.demoSynth) return;
      // Стрим следующего трека уже резолвится — не стреляем повторно.
      if (crossfadeInFlightRef.current) return;
      if (crossfadeStateRef.current.trackId === track.id) return;
      if (!shouldTriggerCrossfade(curMs, durMs, xf)) return;
      crossfadeStateRef.current = { trackId: track.id };
      crossfadeInFlightRef.current = true;
      const q = queueRef.current;
      const idx = currentIndexRef.current;
      if (repeatRef.current === 'one' && idx >= 0 && q[idx]) {
        void playIndex(q, idx, { historyMode: 'skip', crossfade: true });
        return;
      }
      handleNext({ crossfade: true });
    },
    [handleNext, playIndex]
  );
  const crossfadeCheckRef = useRef(crossfadeCheck);
  crossfadeCheckRef.current = crossfadeCheck;
  // Last.fm: накопление прослушанного по тикам движка. Перемотка вперёд
  // (большой скачок позиции) не засчитывается — только реальное слушание.
  const lastfmListenRef = useRef({ trackId: null as number | null, listenedMs: 0, prevMs: 0, startedAtSec: 0 });
  const lastfmNowPlayingSentRef = useRef<number | null>(null);
  const lastfmScrobbleSentRef = useRef<number | null>(null);
  const lastfmInfoOf = useCallback((track: ScTrack) => ({
    artist: track.user?.username ?? '',
    track: track.title,
    album: '',
    durationSec: Math.round((track.duration ?? 0) / 1000),
  }), []);
  const lastfmOnTimeUpdate = useCallback((curMs: number) => {
    const state = lastfmListenRef.current;
    if (!state.trackId) return;
    const track = currentTrackRef.current;
    if (!track || track.id !== state.trackId) return;
    if (isPlayingRef.current) {
      const delta = curMs - state.prevMs;
      if (delta > 0 && delta <= 3000) state.listenedMs += delta;
    }
    state.prevMs = curMs;
    if (lastfmScrobbleSentRef.current === track.id) return;
    const info = lastfmInfoOf(track);
    if (shouldScrobble(info.durationSec, state.listenedMs / 1000)) {
      lastfmScrobbleSentRef.current = track.id;
      void realBridge.lastfmScrobble({ ...info, timestamp: state.startedAtSec }).catch(() => undefined);
    }
  }, [lastfmInfoOf, realBridge]);
  const lastfmCheckRef = useRef(lastfmOnTimeUpdate);
  lastfmCheckRef.current = lastfmOnTimeUpdate;
  // Пре-резолв следующего потока: прячем задержку резолва (особенно при обходе региона)
  // за доигрывающим треком — иначе кроссфейд не стартует вовремя через ретранслятор.
  const prefetchCacheRef = useRef<StreamPrefetchCache | null>(null);
  if (!prefetchCacheRef.current) prefetchCacheRef.current = new StreamPrefetchCache();
  const prefetchMarkRef = useRef<number | null>(null);
  // Один раз на трек: когда до конца осталось ≤ PREFETCH_WINDOW_MS, начинаем резолв
  // потока для следующего (детерминированный порядок; при shuffle следующий угадать нельзя).
  const maybePrefetchNext = useCallback((curMs: number, durMs: number) => {
    const track = currentTrackRef.current;
    if (!track || track.demoSynth) return;
    if (!Number.isFinite(durMs) || durMs <= 0 || !Number.isFinite(curMs)) return;
    const remaining = durMs - curMs;
    if (remaining <= 0 || remaining > PREFETCH_WINDOW_MS) return;
    if (prefetchMarkRef.current === track.id) return;
    const q = queueRef.current;
    const idx = currentIndexRef.current;
    if (idx < 0) return;
    let next: ScTrack | null = null;
    if (repeatRef.current === 'one') {
      next = q[idx] ?? null;
    } else if (shuffleRef.current) {
      next = null;
    } else if (q[idx + 1]) {
      next = q[idx + 1];
    } else if (repeatRef.current === 'all' && q.length > 0) {
      next = q[0];
    }
    if (!next || next.demoSynth) return;
    prefetchMarkRef.current = track.id;
    const target = next;
    prefetchCacheRef.current?.begin(target.id, () => dataBridgeRef.current.resolveTrackStream(target));
  }, []);
  const maybePrefetchNextRef = useRef(maybePrefetchNext);
  maybePrefetchNextRef.current = maybePrefetchNext;
  const trackEndedRef = useRef(handleTrackEnded);
  trackEndedRef.current = handleTrackEnded;

  const nextRef = useRef(handleNext);
  const prevRef = useRef(handlePrev);
  const toggleRef = useRef(handleTogglePlay);
  const stopRef = useRef(handleStopPlayback);
  const seekByRef = useRef(handleSeekBy);
  const likeCurrentRef = useRef<(track: ScTrack) => Promise<void>>(async () => {});
  const volumeAdjustRef = useRef<(vol: number) => void>(() => {});
  const toggleMuteRef = useRef<(currentVolume: number) => void>(() => {});
  const lastMediaCmdAtRef = useRef<{ cmd: string; ts: number }>({ cmd: '', ts: 0 });
  nextRef.current = handleNext;
  prevRef.current = handlePrev;
  toggleRef.current = handleTogglePlay;
  stopRef.current = handleStopPlayback;
  seekByRef.current = handleSeekBy;

  const dispatchMediaCommand = useCallback((cmd: 'toggle' | 'next' | 'prev' | 'stop') => {
    const now = performance.now();
    if (
      lastMediaCmdAtRef.current.cmd === cmd &&
      now - lastMediaCmdAtRef.current.ts < 180
    ) {
      return;
    }
    lastMediaCmdAtRef.current = { cmd, ts: now };
    if (cmd === 'toggle') toggleRef.current();
    else if (cmd === 'next') nextRef.current();
    else if (cmd === 'prev') prevRef.current();
    else if (cmd === 'stop') stopRef.current();
  }, []);
  const dispatchMediaCommandRef = useRef(dispatchMediaCommand);
  dispatchMediaCommandRef.current = dispatchMediaCommand;

  useEffect(() => {
    const engine = new AudioEngine({
      onTimeUpdate: (cur, dur, buf) => {
        throttledTimeStateRef.current(cur, buf);
        if (dur > 0) setDurationMs(dur);
        maybePrefetchNextRef.current?.(cur, dur);
        crossfadeCheckRef.current(cur, dur);
        lastfmCheckRef.current(cur);
      },
      onPlayStateChange: (playing) => setIsPlaying(playing),
      onEnded: () => trackEndedRef.current(),
      onCrossfadeStart: () => {
        // Только в обработчике начинается слышимый fade — фиксируем UI на новый трек.
        const flush = pendingFadeUiCommitRef.current;
        pendingFadeUiCommitRef.current = null;
        flush?.();
      },
      onError: (msg) => {
        const active = currentTrackRef.current;
        const retry = streamRetryStageRef.current;
        if (active && retry.trackId === active.id && retry.stage < 2) {
          const nextStage = retry.stage + 1;
          streamRetryStageRef.current = { trackId: active.id, stage: nextStage };
          void dataBridgeRef.current
            .resolveTrackStream(active, {
              preferredProtocol: 'progressive',
              forceProxyRelay: true,
              skipOriginal: nextStage >= 2,
            })
            .then(async (fallbackStream) => {
              if (currentTrackRef.current?.id !== active.id) return;
              await audioRef.current?.loadAndPlay(active, fallbackStream);
            })
            .catch((err: unknown) =>
              showToast(
                err instanceof Error && err.message ? err.message : msg,
                'error'
              )
            );
          return;
        }
        showToast(msg, 'error');
      },
    });

    engine.setMediaSessionHandlers({
      onPlay: () => {
        if (!isPlayingRef.current) void engine.resume();
      },
      onPause: () => {
        if (isPlayingRef.current) engine.pause();
      },
      onStop: () => dispatchMediaCommandRef.current('stop'),
      onNext: () => dispatchMediaCommandRef.current('next'),
      onPrev: () => dispatchMediaCommandRef.current('prev'),
      onSeekBy: (deltaMs) => seekByRef.current(deltaMs),
      onSeekTo: (targetMs) => {
        engine.seek(targetMs);
        setCurrentMsNow(targetMs);
      },
    });

    audioRef.current = engine;
    engine.setVolume(volumeRef.current);
    engine.setCrossfadeSeconds(crossfadeSecRef.current);
    engine.setEqualizer(normalizeEqualizerSettings(settingsRef.current?.equalizer));
    const unsubTray = realBridge.onTrayPlayerCommand((cmd) => {
      dispatchMediaCommandRef.current(cmd);
    });

    return () => {
      unsubTray();
      engine.destroy();
    };
  }, [realBridge, showToast]);

  useEffect(() => {
    if (!currentTrack || !isPlaying || currentMs < 1200) return;
    if (recordedPlayTrackIdRef.current === currentTrack.id) return;
    recordedPlayTrackIdRef.current = currentTrack.id;

    const playedTrack = currentTrack;
    const nowTs = Date.now();
    setHistoryItems((prev) => [
      { played_at: nowTs, track_id: playedTrack.id, track: playedTrack },
      ...prev.filter((h) => h.track_id !== playedTrack.id && h.track?.id !== playedTrack.id),
    ]);

    void dataBridge.recordPlayHistory(playedTrack).catch(() => undefined);
  }, [currentTrack, isPlaying, currentMs, dataBridge]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTextField =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      // Hardware multimedia keys work even if an input is focused
      if (e.key === 'MediaPlayPause' || e.code === 'MediaPlayPause') {
        e.preventDefault();
        dispatchMediaCommandRef.current('toggle');
        return;
      }
      if (e.key === 'MediaTrackNext' || e.code === 'MediaTrackNext') {
        e.preventDefault();
        dispatchMediaCommandRef.current('next');
        return;
      }
      if (e.key === 'MediaTrackPrevious' || e.code === 'MediaTrackPrevious') {
        e.preventDefault();
        dispatchMediaCommandRef.current('prev');
        return;
      }
      if (e.key === 'MediaStop' || e.code === 'MediaStop') {
        e.preventDefault();
        dispatchMediaCommandRef.current('stop');
        return;
      }

      if (isTextField || e.defaultPrevented || target?.closest('button, [role="button"], [role="menu"]')) return;

      if (e.code === 'Space' || (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyK')) {
        e.preventDefault();
        dispatchMediaCommandRef.current('toggle');
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyS') {
        e.preventDefault();
        dispatchMediaCommandRef.current('stop');
      } else if (
        (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyN') ||
        (e.shiftKey && e.code === 'ArrowRight')
      ) {
        e.preventDefault();
        dispatchMediaCommandRef.current('next');
      } else if (
        (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyP') ||
        (e.shiftKey && e.code === 'ArrowLeft')
      ) {
        e.preventDefault();
        dispatchMediaCommandRef.current('prev');
      } else if (!e.shiftKey && !e.altKey && !e.metaKey && e.code === 'ArrowRight') {
        e.preventDefault();
        seekByRef.current(5000);
      } else if (!e.shiftKey && !e.altKey && !e.metaKey && e.code === 'ArrowLeft') {
        e.preventDefault();
        seekByRef.current(-5000);
      } else if (!e.shiftKey && !e.altKey && !e.metaKey && e.code === 'ArrowUp') {
        e.preventDefault();
        volumeAdjustRef.current(Math.min(1, volumeRef.current + 0.05));
      } else if (!e.shiftKey && !e.altKey && !e.metaKey && e.code === 'ArrowDown') {
        e.preventDefault();
        volumeAdjustRef.current(Math.max(0, volumeRef.current - 0.05));
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyM') {
        e.preventDefault();
        toggleMuteRef.current(volumeRef.current);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyL') {
        e.preventDefault();
        if (currentTrackRef.current) void likeCurrentRef.current(currentTrackRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handlePlayTrackFromList = useCallback(
    (track: ScTrack, list: ScTrack[]) => {
      setWaveModeActive(false);
      ++waveLoadSeqRef.current;
      setWaveLoading(false);
      const idx = list.findIndex((t) => t.id === track.id);
      void playIndex(list, idx >= 0 ? idx : 0, { historyMode: 'push' });
    },
    [playIndex]
  );

  // Build user taste profile & station seeds primarily from liked tracks, returning up to 100 tracks
  const loadMyWave = useCallback(
    async (
      settingsOverride: WaveSettings = waveSettings,
      append = false,
      options?: { syncActiveQueue?: boolean; startPlaying?: boolean }
    ) => {
      const syncActiveQueue = options?.syncActiveQueue ?? false;
      const startPlaying = options?.startPlaying ?? false;
      if (!canLoadAccountData) return;
      if (append && waveAppendLockRef.current) return;
      const reqSeq = append ? waveLoadSeqRef.current : ++waveLoadSeqRef.current;
      if (append) {
        waveAppendLockRef.current = true;
        setWaveLoadingMore(true);
      } else {
        setWaveLoading(true);
      }

      try {
        const normalizedOverride = normalizeWaveSettings(settingsOverride);
        const moodHints = WAVE_MOODS.filter((m) => m.id !== 'any' && normalizedOverride.moods.includes(m.id))
          .flatMap((m) => m.tagHints);
        const actHints =
          WAVE_ACTIVITIES.find((a) => a.id === normalizedOverride.activity)?.tagHints || [];
        const genreHints = normalizedOverride.genres.flatMap(
          (id) => findWaveGenreOption(id)?.tagHints || []
        );
        const activeHints = [...moodHints, ...actHints, ...genreHints];

        // Prioritize liked tracks whose mood/genre match current Wave tuning, then shuffle other likes
        const matchedLikedIds: number[] = [];
        const otherLikedIds: number[] = [];
        const genreCounts = new Map<string, number>();
        const tagCounts = new Map<string, number>();
        const artistIdsSet = new Set<number>();

        for (const l of likesItems) {
          const t = l.track;
          if (!t?.id) continue;
          if (t.user?.id) artistIdsSet.add(t.user.id);
          const g = t.genre?.trim();
          if (g) genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
          for (const rawTag of (t.tag_list || '').split(/\s+/)) {
            const clean = rawTag.replace(/"/g, '').trim().toLowerCase();
            if (clean.length >= 3 && clean.length <= 24) {
              tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
            }
          }

          if (activeHints.length > 0) {
            const blob = `${t.genre || ''} ${t.tag_list || ''} ${t.title || ''}`.toLowerCase();
            if (activeHints.some((h) => blob.includes(h))) {
              matchedLikedIds.push(t.id);
              continue;
            }
          }
          otherLikedIds.push(t.id);
        }

        const shuffleArr = (arr: number[]) => {
          const copy = [...arr];
          for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
          }
          return copy;
        };
        // Weight seeds toward recent likes: the wave should drift with where your taste is now.
        const recentLikedIds = new Set(
          likesItems
            .slice()
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
            .slice(0, 25)
            .map((l) => l.track.id)
        );
        const recentFirst = (ids: number[]) => [
          ...shuffleArr(ids.filter((id) => recentLikedIds.has(id))),
          ...shuffleArr(ids.filter((id) => !recentLikedIds.has(id))),
        ];

        const rawSeeds: number[] = [
          ...recentFirst(matchedLikedIds),
          ...recentFirst(otherLikedIds),
        ];
        if (rawSeeds.length < 10) {
          for (const id of shuffleArr(Array.from(likedSetRef.current))) {
            rawSeeds.push(id);
          }
        }
        if (rawSeeds.length < 5) {
          for (const h of historyItems) {
            if (h.track?.id) rawSeeds.push(h.track.id);
          }
        }
        const uniqueSeeds = Array.from(new Set(rawSeeds));

        const tasteGenres = Array.from(genreCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([g]) => g)
          .slice(0, 8);
        const tasteTags = Array.from(tagCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([t]) => t)
          .slice(0, 14);

        const excludeIds = new Set<number>(waveSessionPlayedIdsRef.current);
        const excludeFps = new Set<string>(waveSessionPlayedFpsRef.current);
        if (append) {
          for (const w of waveTracks) {
            excludeIds.add(w.track.id);
            excludeFps.add(buildFingerprintString(w.track));
          }
          for (const qt of queueRef.current) {
            excludeIds.add(qt.id);
            excludeFps.add(buildFingerprintString(qt));
          }
        }

        const blockedForGeneration = readWaveDisliked();
        const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
        const recentHistoryIds = historyItems
          .filter((h) => (h.played_at || 0) >= sevenDaysAgo)
          .map((h) => h.track_id);
        const skippedArtistIds = Array.from(waveSkipCountsRef.current.entries())
          .flatMap(([artistId, count]) => Array.from({ length: Math.min(3, count) }, () => artistId));
        const res = await dataBridgeRef.current.getMyWave({
          settings: settingsOverride,
          seedTrackIds: uniqueSeeds.slice(0, 10),
          excludeTrackIds: Array.from(excludeIds),
          excludeFingerprints: Array.from(excludeFps),
          likedTrackIds: Array.from(likedSetRef.current),
          historyTrackIds: historyItems.map((h) => h.track_id),
          recentHistoryTrackIds: recentHistoryIds,
          followingUserIds: authState.followingUserIds,
          likedArtistIds: Array.from(artistIdsSet),
          tasteGenres,
          tasteTags,
          coldStartInterests: settings?.coldStartInterests,
          skippedArtistIds,
          dislikedArtistIds: blockedForGeneration.artistIds,
          dislikedTags: blockedForGeneration.tags,
          limit: append ? 50 : 100,
        });

        if (reqSeq !== waveLoadSeqRef.current) {
          return;
        }

        // Re-read dislikes after the request: a user may block a track in flight.
        const blocked = readWaveDisliked();
        res.tracks = res.tracks.filter(w => allowedInWave(w.track, blocked));
        if (append) {
          const existingSet = new Set(waveTracks.map((w) => w.track.id));
          const freshItems = res.tracks.filter((w) => !existingSet.has(w.track.id));
          if (freshItems.length > 0) {
            setWaveTracks((prev) => [...prev, ...freshItems]);
            if (waveModeActiveRef.current) setQueue((prev) => {
              const qIds = new Set(prev.map((t) => t.id));
              return [...prev, ...freshItems.map((w) => w.track).filter((t) => !qIds.has(t.id))];
            });
          } else {
            showToast(t('library.toastWaveNoNewTracks'));
          }
        } else {
          setWaveTracks(res.tracks);
          const nextList = res.tracks.map((w) => w.track);
          if (startPlaying && nextList.length > 0) {
            setWaveModeActive(true);
            void playIndex(nextList, 0, { historyMode: 'push' });
          } else if (syncActiveQueue && waveModeActiveRef.current && nextList.length > 0) {
            const cur = currentTrackRef.current;
            if (cur) {
              setQueue([cur, ...nextList.filter((t) => t.id !== cur.id)]);
              setCurrentIndex(0);
            } else {
              setQueue(nextList);
              setCurrentIndex(0);
            }
          }
        }
      } catch (err) {
        if (!append && reqSeq === waveLoadSeqRef.current) {
          showToast(err instanceof Error ? err.message : t('library.toastWaveRefreshFailed'), 'error');
        }
      } finally {
        if (append) {
          waveAppendLockRef.current = false;
          setWaveLoadingMore(false);
        } else if (reqSeq === waveLoadSeqRef.current) {
          setWaveLoading(false);
        }
      }
    },
    [
      canLoadAccountData,
      waveSettings,
      likesItems,
      historyItems,
      authState.followingUserIds,
      waveTracks,
      showToast,
      playIndex,
      settings,
    ]
  );

  // «Что нового» один раз после обновления версии.
  // Первый запуск после установки (версии нет в хранилище) — окно не показываем, только запоминаем.
  useEffect(() => {
    try {
      const last = localStorage.getItem(WHATS_NEW_STORAGE_KEY);
      if (!appVersion) return;
      if (last === null || last.trim() === '') {
        localStorage.setItem(WHATS_NEW_STORAGE_KEY, appVersion);
        return;
      }
      if (last === appVersion) return;
      localStorage.setItem(WHATS_NEW_STORAGE_KEY, appVersion);
      realBridge
        .getUpdateStatus()
        .then((status) => {
          setWhatsNewView(resolveWhatsNewView(appVersion, status, { since: last }));
          setWhatsNewOpen(true);
        })
        .catch(() => {
          setWhatsNewView(resolveWhatsNewView(appVersion, null, { since: last }));
          setWhatsNewOpen(true);
        });
    } catch {
      // localStorage недоступен — модалка просто не покажется
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load Wave initially when opening Wave tab
  useEffect(() => {
    if (activeNav.type === 'wave' && canLoadAccountData && waveTracks.length === 0 && !waveLoading) {
      void loadMyWave(waveSettings, false);
    }
  }, [activeNav.type, canLoadAccountData, waveTracks.length, waveLoading, loadMyWave, waveSettings]);

  // Endless Wave queue auto-refill when approaching end of queue
  useEffect(() => {
    if (!waveModeActive || !canLoadAccountData || currentIndex < 0) return;
    if (queue.length - currentIndex <= 3) {
      void loadMyWave(waveSettings, true);
    }
  }, [waveModeActive, canLoadAccountData, currentIndex, queue.length, loadMyWave, waveSettings]);

  const handleWaveSettingsChange = useCallback(
    (next: WaveSettings) => {
      const normalized = normalizeWaveSettings(next);
      setWaveSettings(normalized);
      try {
        localStorage.setItem(WAVE_SETTINGS_KEY, JSON.stringify(normalized));
      } catch {
        // ignore
      }
      void loadMyWave(normalized, false, { startPlaying: true });
    },
    [loadMyWave]
  );

  const handlePlayWaveFromList = useCallback(
    (track: ScTrack, list: ScTrack[]) => {
      setWaveModeActive(true);
      const idx = list.findIndex((t) => t.id === track.id);
      void playIndex(list, idx >= 0 ? idx : 0, { historyMode: 'push' });
    },
    [playIndex]
  );

  const handleStartOrToggleWave = useCallback(() => {
    if (waveModeActive && currentTrackRef.current) {
      handleTogglePlay();
      return;
    }
    if (waveTracks.length > 0) {
      setWaveModeActive(true);
      void playIndex(
        waveTracks.map((w) => w.track),
        0,
        { historyMode: 'push' }
      );
      return;
    }
    setWaveModeActive(true);
    void loadMyWave(waveSettings, false, { startPlaying: true });
  }, [waveModeActive, handleTogglePlay, waveTracks, playIndex, loadMyWave, waveSettings]);

  const handleDislikeWaveTrack = useCallback(
    (track: ScTrack) => {
      const fp = buildFingerprintString(track);
      waveSessionPlayedIdsRef.current.add(track.id);
      waveSessionPlayedFpsRef.current.add(fp);
      persistWavePlayed(track.id, fp);

      try {
        const stored = readWaveDisliked();
        const ids = Array.from(new Set([...stored.ids, track.id])).slice(-1000);
        const fps = Array.from(new Set([...stored.fps, fp])).slice(-1000);
        const artistIds = track.user?.id ? Array.from(new Set([...stored.artistIds, track.user.id])).slice(-1000) : stored.artistIds;
        const tags = Array.from(new Set([...stored.tags, ...trackTagHints(track)])).slice(0, 40);
        localStorage.setItem(WAVE_DISLIKED_KEY, JSON.stringify({ ids, fps, artistIds, tags }));
      } catch {
        // ignore
      }

      setWaveTracks(prev => prev.filter(w => w.track.id !== track.id && buildFingerprintString(w.track) !== fp));
      if (!waveModeActiveRef.current && queueRef.current.length > 0) {
        // Вне режима волны убираем трек из будущих позиций очереди — видимая реакция на 👎
        const cur = queueRef.current[currentIndexRef.current];
        const isCurrent = (item: ScTrack) => (item.id === track.id || buildFingerprintString(item) === fp) && item === cur;
        const result = excludeQueueItems(queueRef.current, currentIndexRef.current,
          item => !isCurrent(item) && (item.id === track.id || buildFingerprintString(item) === fp));
        if (result.items.length !== queueRef.current.length) {
          queueRef.current = result.items; currentIndexRef.current = result.current;
          setQueue(result.items); setCurrentIndex(result.current);
          showToast(t('library.toastWaveRemovedFromQueue', { title: track.title }));
          return;
        }
        showToast(t('library.toastWaveWillConsider', { title: track.title }));
        return;
      }
      if (waveModeActiveRef.current) {
        const result = excludeQueueItems(queueRef.current, currentIndexRef.current,
          item => item.id === track.id || buildFingerprintString(item) === fp);
        playbackBackStackRef.current = [];
        playbackForwardStackRef.current = [];
        nextPriorityRef.current = null;
        shufflePlayedIndicesRef.current = new Set(result.current >= 0 ? [result.current] : []);
        if (result.removedCurrent && result.current >= 0) {
          audioRef.current?.pause();
          setIsPlaying(false);
          void playIndex(result.items, result.current, { historyMode: 'skip' });
        } else {
          queueRef.current = result.items; currentIndexRef.current = result.current;
          setQueue(result.items); setCurrentIndex(result.current);
          if (result.removedCurrent) {
            ++playRequestRef.current; audioRef.current?.stop(); setIsPlaying(false); setIsLoadingStream(false);
            ++waveLoadSeqRef.current; setWaveModeActive(false); setWaveLoading(false);
          }
        }
      }
      showToast(
        waveModeActiveRef.current
          ? t('library.toastWaveRemovedFromQueueShort', { title: track.title })
          : t('library.toastWaveWillConsiderShort', { title: track.title })
      );
    },
    [playIndex, showToast]
  );

  // Two-way Like toggle synced to SoundCloud (with complete rollback on error)
  const handleToggleLike = useCallback(
    async (track: ScTrack) => {
      if (likePendingRef.current.has(track.id)) return;
      likePendingRef.current.add(track.id);
      const shouldLike = !likedSetRef.current.has(track.id);
      const delta = shouldLike ? 1 : -1;

      const bumpCount = (t: ScTrack, d: number) =>
        t.id === track.id
          ? { ...t, likes_count: Math.max(0, (t.likes_count || 0) + d) }
          : t;

      let addedLikeToList = false;
      let removedLikeEntry: ScLikedTrackEntry | null = null;

      setAuthState((prev) => {
        const next = new Set(prev.likedTrackIds);
        if (shouldLike) next.add(track.id);
        else next.delete(track.id);
        return { ...prev, likedTrackIds: Array.from(next) };
      });

      setFeedItems((prev) =>
        prev.map((s) => (s.track ? { ...s, track: bumpCount(s.track, delta) } : s))
      );
      setQueue((prev) => prev.map((t) => bumpCount(t, delta)));
      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              tracks: {
                ...prev.tracks,
                items: prev.tracks.items.map((t) => bumpCount(t, delta)),
              },
              likes: {
                ...prev.likes,
                items: prev.likes.items.map((l) => ({ ...l, track: bumpCount(l.track, delta) })),
              },
            }
          : prev
      );

      setLikesItems((prev) => {
        if (shouldLike) {
          if (prev.some((i) => i.track.id === track.id)) return prev;
          addedLikeToList = true;
          return [
            { created_at: new Date().toISOString(), kind: 'like', track: bumpCount(track, delta) },
            ...prev,
          ];
        }
        removedLikeEntry = prev.find((i) => i.track.id === track.id) || null;
        return prev.filter((i) => i.track.id !== track.id);
      });

      try {
        const res = await dataBridgeRef.current.toggleLikeTrack(track.id, shouldLike);
        setAuthState((prev) => {
          const next = new Set(prev.likedTrackIds);
          if (res.liked) next.add(track.id); else next.delete(track.id);
          return { ...prev, likedTrackIds: Array.from(next) };
        });
        scheduleSilentSync(['likes', 'profile']);
        showToast(
          shouldLike
            ? t('library.toastLiked', { title: track.title })
            : t('library.toastUnliked', { title: track.title })
        );
      } catch (err) {
        // Roll back ALL optimistic state so UI stays consistent with SoundCloud
        setAuthState((prev) => {
          const next = new Set(prev.likedTrackIds);
          if (shouldLike) next.delete(track.id);
          else next.add(track.id);
          return { ...prev, likedTrackIds: Array.from(next) };
        });
        setFeedItems((prev) =>
          prev.map((s) => (s.track ? { ...s, track: bumpCount(s.track, -delta) } : s))
        );
        setQueue((prev) => prev.map((t) => bumpCount(t, -delta)));
        setProfileData((prev) =>
          prev
            ? {
                ...prev,
                tracks: {
                  ...prev.tracks,
                  items: prev.tracks.items.map((t) => bumpCount(t, -delta)),
                },
                likes: {
                  ...prev.likes,
                  items: prev.likes.items.map((l) => ({
                    ...l,
                    track: bumpCount(l.track, -delta),
                  })),
                },
              }
            : prev
        );
        setLikesItems((prev) => {
          if (shouldLike) {
            return addedLikeToList ? prev.filter((i) => i.track.id !== track.id) : prev;
          }
          if (removedLikeEntry && !prev.some((i) => i.track.id === track.id)) {
            return [removedLikeEntry, ...prev];
          }
          return prev;
        });

        showToast(
          err instanceof Error ? err.message : t('library.toastLikeSyncFailed'),
          'error'
        );
      } finally {
        likePendingRef.current.delete(track.id);
      }
    },
    [showToast, scheduleSilentSync]
  );

  likeCurrentRef.current = handleToggleLike;
  volumeAdjustRef.current = handleVolumeChange;
  toggleMuteRef.current = handleToggleMute;

  // Two-way Repost toggle synced to SoundCloud (with complete rollback on error)
  const handleToggleRepost = useCallback(
    async (track: ScTrack) => {
      const shouldRepost = !repostedSetRef.current.has(track.id);
      const delta = shouldRepost ? 1 : -1;

      const bumpCount = (t: ScTrack, d: number) =>
        t.id === track.id
          ? { ...t, reposts_count: Math.max(0, (t.reposts_count || 0) + d) }
          : t;

      setAuthState((prev) => {
        const next = new Set(prev.repostedTrackIds);
        if (shouldRepost) next.add(track.id);
        else next.delete(track.id);
        return { ...prev, repostedTrackIds: Array.from(next) };
      });

      setFeedItems((prev) =>
        prev.map((s) => (s.track ? { ...s, track: bumpCount(s.track, delta) } : s))
      );
      setLikesItems((prev) => prev.map((l) => ({ ...l, track: bumpCount(l.track, delta) })));
      setQueue((prev) => prev.map((t) => bumpCount(t, delta)));

      try {
        const res = await dataBridgeRef.current.toggleRepostTrack(track.id, shouldRepost);
        setAuthState((prev) => ({ ...prev, repostedTrackIds: res.repostedTrackIds }));
        scheduleSilentSync(['stream', 'profile']);
        showToast(
          shouldRepost
            ? t('library.toastRepostSent', { title: track.title })
            : t('library.toastRepostRemoved', { title: track.title })
        );
      } catch (err) {
        setAuthState((prev) => {
          const next = new Set(prev.repostedTrackIds);
          if (shouldRepost) next.delete(track.id);
          else next.add(track.id);
          return { ...prev, repostedTrackIds: Array.from(next) };
        });
        setFeedItems((prev) =>
          prev.map((s) => (s.track ? { ...s, track: bumpCount(s.track, -delta) } : s))
        );
        setLikesItems((prev) => prev.map((l) => ({ ...l, track: bumpCount(l.track, -delta) })));
        setQueue((prev) => prev.map((t) => bumpCount(t, -delta)));
        showToast(err instanceof Error ? err.message : t('library.toastRepostFailed'), 'error');
      }
    },
    [showToast, scheduleSilentSync]
  );

  // Two-way Follow toggle synced to SoundCloud
  const handleToggleFollow = async (targetUserId: number, follow: boolean) => {
    setFollowBusy(true);
    setAuthState((prev) => {
      const next = new Set(prev.followingUserIds);
      if (follow) next.add(targetUserId);
      else next.delete(targetUserId);
      return { ...prev, followingUserIds: Array.from(next) };
    });

    if (profileData?.user.id === targetUserId) {
      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              user: {
                ...prev.user,
                followers_count: Math.max(0, prev.user.followers_count + (follow ? 1 : -1)),
              },
            }
          : prev
      );
    }

    try {
      const res = await dataBridge.toggleFollowUser(targetUserId, follow);
      setAuthState((prev) => ({ ...prev, followingUserIds: res.followingUserIds }));
      scheduleSilentSync(['stream', 'profile']);
      showToast(follow ? t('library.toastFollowSaved') : t('library.toastUnfollowed'));
    } catch (err) {
      setAuthState((prev) => {
        const next = new Set(prev.followingUserIds);
        if (follow) next.delete(targetUserId);
        else next.add(targetUserId);
        return { ...prev, followingUserIds: Array.from(next) };
      });
      showToast(err instanceof Error ? err.message : t('library.toastFollowFailed'), 'error');
    } finally {
      setFollowBusy(false);
    }
  };

  // Two-way Playlist sync
  const updatePlaylistInState = (updated: ScPlaylist) => {
    setPlaylists((prev) => {
      const exists = prev.some((p) => String(p.id) === String(updated.id));
      return exists
        ? prev.map((p) => (String(p.id) === String(updated.id) ? updated : p))
        : [updated, ...prev];
    });
    if (selectedPlaylist && String(selectedPlaylist.id) === String(updated.id)) {
      setSelectedPlaylist(updated);
    }
  };

  const handleAddTrackToPlaylist = async (playlistId: number, trackId: number) => {
    const updated = await dataBridge.addTrackToPlaylist(playlistId, trackId);
    updatePlaylistInState(updated);
    scheduleSilentSync(['playlists']);
    showToast(t('library.toastAddedToPlaylist', { title: updated.title }));
  };

  const handleRemoveTrackFromPlaylist = async (playlistId: number, trackId: number) => {
    const updated = await dataBridge.removeTrackFromPlaylist(playlistId, trackId);
    updatePlaylistInState(updated);
    scheduleSilentSync(['playlists']);
    showToast(t('library.toastRemovedFromPlaylist', { title: updated.title }));
  };

  const handleCreatePlaylist = async (
    title: string,
    isPublic: boolean,
    initialTrackId?: number
  ) => {
    const created = await dataBridge.createPlaylist(title, isPublic, initialTrackId);
    updatePlaylistInState(created);
    scheduleSilentSync(['playlists']);
    showToast(t('library.toastPlaylistCreated', { title: created.title }));
  };

  const openPlaylistPicker = useCallback((track: ScTrack | null) => {
    setPlaylistPickerTrack(track);
    setPlaylistPickerOpen(true);
  }, []);

  // History snapshots cannot restore an old queue after an edit. Remap shuffle
  // and the manually queued next occurrence into the new order.
  const applyQueueEdit = useCallback((next: ScTrack[], index: number, remap: (oldIndex: number) => number | null) => {
    playbackBackStackRef.current = [];
    playbackForwardStackRef.current = [];
    const played = new Set<number>();
    for (const oldIndex of shufflePlayedIndicesRef.current) {
      const mapped = remap(oldIndex);
      if (mapped !== null && mapped >= 0 && mapped < next.length) played.add(mapped);
    }
    if (index >= 0) played.add(index);
    shufflePlayedIndicesRef.current = played;
    nextPriorityRef.current = nextPriorityRef.current === null ? null : remap(nextPriorityRef.current);
    queueRef.current = next; currentIndexRef.current = index;
    setQueue(next); setCurrentIndex(index);
  }, []);

  const handleAddToQueue = useCallback((track: ScTrack, where: 'next' | 'last' = 'last') => {
    const previous = queueRef.current;
    if (!previous.length || currentIndexRef.current < 0) {
      void playIndex([track], 0, { historyMode: 'push' });
    } else {
      const next = previous.slice();
      const at = where === 'next' ? currentIndexRef.current + 1 : next.length;
      next.splice(at, 0, track);
      applyQueueEdit(next, currentIndexRef.current, i => i >= at ? i + 1 : i);
      if (where === 'next') nextPriorityRef.current = currentIndexRef.current + 1;
    }
    showToast(where === 'next' ? t('library.toastQueueNext', { title: track.title }) : t('library.toastQueueLast', { title: track.title }));
  }, [applyQueueEdit, playIndex, showToast]);

  const discordPlayback = useRef({ currentTrack, isPlaying, currentMs, durationMs });
  discordPlayback.current = { currentTrack, isPlaying, currentMs, durationMs };
  useEffect(() => {
    const update = () => {
      const { currentTrack: track, isPlaying: playing, currentMs: position, durationMs: duration } = discordPlayback.current;
      const artwork = track ? getHighResArtwork(track.artwork_url) : '';
      const artworkUrl = artwork.startsWith('https://') ? artwork : undefined;
      void realBridge.updateDiscordPresence(track ? { title: track.title, artist: track.user?.username || '', playing, position: position / 1000, duration: duration / 1000, url: track.permalink_url, artworkUrl } : null)
        .catch(() => { /* Discord недоступен — presence просто не обновится */ });
    };
    update(); const timer = setInterval(update, 15000);
    return () => { clearInterval(timer); };
  }, [realBridge, currentTrack?.id, isPlaying, settings?.discordApplicationId, settings?.discordActivityEnabled]);

  // Смена трека → main покажет уведомление Windows, только если окно свёрнуто или в трее,
  // и настройка включена (main перепроверяет настройку и состояние окна сам).
  useEffect(() => {
    if (!currentTrack || settingsRef.current?.trackChangeNotification !== true) return;
    void realBridge.notifyTrackChanged({ title: currentTrack.title, artist: currentTrack.user?.username || '' })
      .catch(() => { /* уведомление недоступно — молча пропускаем */ });
  }, [realBridge, currentTrack?.id]);

  // Last.fm: новый трек сбрасывает счётчик прослушивания (демо-треки не учитываются).
  useEffect(() => {
    const track = currentTrackRef.current;
    lastfmListenRef.current = {
      trackId: track && !track.demoSynth ? track.id : null,
      listenedMs: 0,
      prevMs: 0,
      startedAtSec: Math.floor(Date.now() / 1000),
    };
  }, [currentTrack?.id]);

  // Last.fm: «сейчас играет» — один раз на трек, при первом старте воспроизведения.
  useEffect(() => {
    if (!isPlaying || !currentTrack || currentTrack.demoSynth) return;
    if (lastfmNowPlayingSentRef.current === currentTrack.id) return;
    lastfmNowPlayingSentRef.current = currentTrack.id;
    void realBridge.lastfmNowPlaying(lastfmInfoOf(currentTrack)).catch(() => undefined);
  }, [realBridge, isPlaying, currentTrack?.id, lastfmInfoOf]);

  const persistRecentSearches = (next: string[]) => {
    try {
      localStorage.setItem('driftune:recent-searches', JSON.stringify(next.slice(0, 10)));
    } catch {
      /* хранилище недоступно — недавние просто не сохранятся */
    }
  };

  const runSearch = async (rawQuery: string) => {
    const q = rawQuery.trim();
    navigateTo({ type: 'search' });
    if (!q) return;
    if (q.length >= 2) {
      setRecentSearches((prev) => {
        const next = [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 10);
        persistRecentSearches(next);
        return next;
      });
    }
    const token = ++searchReqSeq.current;
    setSearchLoading(true);
    try {
      const res = await dataBridge.searchAll(q);
      // Пока ждали ответ, запрос мог устареть (новая строка поиска) — старый экран не затираем.
      if (token !== searchReqSeq.current) return;
      setSearchResults(res);
    } catch (err) {
      if (token !== searchReqSeq.current) return;
      showToast(err instanceof Error ? err.message : t('library.toastSearchFailed'), 'error');
    } finally {
      if (token === searchReqSeq.current) setSearchLoading(false);
    }
  };

  const handleSearchSubmit = () => runSearch(searchQuery);

  const handleSelectRecentSearch = (query: string) => {
    setSearchQuery(query);
    void runSearch(query);
  };

  const handleRemoveRecentSearch = (query: string) => {
    setRecentSearches((prev) => {
      const next = prev.filter((item) => item !== query);
      persistRecentSearches(next);
      return next;
    });
  };

  const handleSaveSettings = async (next: AppSettings) => {
    const prevSettings = settings;
    const saved = await realBridge.saveSettings(next);
    if (shouldResumePlayerState(prevSettings) && !shouldResumePlayerState(saved)) {
      // Выключили «Запоминать очередь и позицию» — сохранённое состояние удаляем.
      clearPlayerState(localStorage);
    }
    setSettings(saved);
    crossfadeSecRef.current = normalizeCrossfadeSec(saved.crossfadeSec);
    audioRef.current?.setCrossfadeSeconds(crossfadeSecRef.current);
    audioRef.current?.setEqualizer(normalizeEqualizerSettings(saved.equalizer));
    audioRef.current?.setOutputDevice(saved.outputDeviceId);
    const status = await realBridge.getConnectionStatus();
    setConnectionStatus(status);
    showToast(t('settings.toastSettingsSaved'));
  };

  // Язык интерфейса: выбор в настройках применяется сразу, настройка сохраняется.
  const handleLanguageChange = async (language: string) => {
    if (!settings) return;
    const stored = language === 'auto' ? undefined : language;
    const next: AppSettings = { ...settings, language: stored };
    try {
      const saved = await realBridge.saveSettings(next);
      setSettings(saved);
    } catch (error) {
      console.warn('[driftune] Не удалось сохранить язык интерфейса', error);
    }
    try {
      await setLanguage(stored ?? 'auto');
    } catch (error) {
      console.warn('[driftune] Не удалось применить язык интерфейса', error);
    }
    try {
      await realBridge.setLanguage?.(stored ?? 'auto');
    } catch {
      /* главный процесс недоступен (демо-режим) — не мешаем */
    }
  };

  // «Что нового» из «О приложении» — повторное открытие заметок текущей версии.
  const openWhatsNewFromAbout = () => {
    realBridge
      .getUpdateStatus()
      .then((status) => setWhatsNewView(resolveWhatsNewView(appVersion, status)))
      .catch(() => setWhatsNewView(resolveWhatsNewView(appVersion, null)))
      .finally(() => setWhatsNewOpen(true));
  };

  // --- Таймер сна ---
  sleepSettingRef.current = sleepSetting;
  const applySleepSetting = (setting: SleepTimerSetting) => {
    setSleepSetting(setting);
    if (setting === null) {
      setSleepDeadline(null);
      showToast(t('player.sleepTimerOffToast'));
      return;
    }
    if (setting === 'track') {
      setSleepDeadline(null);
      showToast(t('player.sleepTimerAfterTrackToast'));
      return;
    }
    setSleepDeadline(Date.now() + setting * 60_000);
    setSleepNow(Date.now());
    showToast(t('player.sleepTimerAfterMinutesToast', { minutes: setting }));
  };

  useEffect(() => {
    if (sleepDeadline === null) return;
    const timer = setInterval(() => setSleepNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [sleepDeadline]);

  useEffect(() => {
    if (sleepDeadline !== null && sleepNow >= sleepDeadline) {
      audioRef.current?.pause();
      setIsPlaying(false);
      setSleepSetting(null);
      setSleepDeadline(null);
      showToast(t('player.sleepTimerStopped'));
    }
  }, [sleepNow, sleepDeadline, showToast]);

  // Позиция длинных треков (>20 мин) хранится локально
  useEffect(() => {
    const timer = setInterval(() => {
      try {
        const track = currentTrackRef.current;
        const dur = durationMsRef.current || 0;
        if (!track?.id || dur <= 0) return;
        writeLongTrackMemory(localStorage, track.id, currentMsRef.current, dur, Date.now());
      } catch {
        // localStorage недоступен — не мешаем воспроизведению
      }
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  const completeOnboarding = async (interests: string[] | null) => {
    try {
      if (settings) {
        const next = {
          ...settings,
          ...(interests && interests.length >= 3 ? { coldStartInterests: interests } : {}),
          onboardingCompleted: true,
        };
        const saved = await realBridge.saveSettings(next);
        setSettings(saved);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('settings.toastSettingSaveFailed'), 'error');
    } finally {
      setOnboardingOpen(false);
    }
  };

  // Диагностика соединения с подтверждением успеха: снимает серию сбоев только при реальном успехе
  const runDiagnostics = useCallback(async () => {
    const result = await realBridge.runDiagnostics();
    if (result && (result.webReachable || result.apiReachable)) clearHealthSignals();
    return result;
  }, [realBridge]);

  const handleReportProblem = async (failureCategory?: string) => {
    try {
      const res = await realBridge.copySupportReport(failureCategory);
      if (res?.ok) {
        showToast(t('diagnostics.toastReportCopied'));
      } else {
        showToast(res?.error || t('diagnostics.toastReportUnavailable'), 'error');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('diagnostics.toastReportFailed'), 'error');
    }
  };

  // Главная кнопка баннера: по категории сбоя
  const [networkReconnecting, setNetworkReconnecting] = useState(false);
  // «Переподключиться» из баннера отсутствия сети: повторно применяем сохранённые
  // сетевые настройки без аргументов — выбранный профиль и маршрутизация не меняются,
  // прямого обхода прокси нет (fail-closed сохраняется).
  const handleReconnectNetwork = useCallback(() => {
    setNetworkReconnecting(true);
    void realBridge
      .applyNetworkProfile()
      .then((status) => {
        if (status) setConnectionStatus(status);
      })
      .catch(() => undefined)
      .finally(() => setNetworkReconnecting(false));
  }, [realBridge]);

  const handleHealthBannerPrimary = useCallback(() => {
    if (!healthVerdict) return;
    switch (healthVerdict.primaryAction) {
      case 'relogin':
        setAuthModalOpen(true);
        break;
      case 'check-proxy':
        setSettingsInitialSection('network');
        navigateTo({ type: 'settings' });
        break;
      default:
        void refreshLibrary(true);
    }
  }, [healthVerdict, navigateTo, refreshLibrary]);

  const applyOnboardingProxyProfiles = async (res: ImportProxyUrlResult, target: string) => {
    if (!settings) throw new Error(t('settings.settingsNotLoaded'));
    const filtered =
      res.sourceType === 'subscription'
        ? settings.profiles.filter((p) => p.subscriptionUrl !== target)
        : settings.profiles;
    const next = {
      ...settings,
      activeProfileId: res.profiles[0].id,
      profiles: [...filtered, ...res.profiles],
    };
    const saved = await realBridge.saveSettings(next);
    setSettings(saved);
    const status = await realBridge.getConnectionStatus();
    setConnectionStatus(status);
  };

  // Infinite scroll pagination loaders with concurrency guard
  const runPagedLoad = async (fn: () => Promise<void>) => {
    if (loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadMoreFailed(false);
    setLoadingMore(true);
    try {
      await fn();
    } catch (err) {
      // Автоподгрузка останавливается; «Повторить» на месте подгрузки повторит попытку.
      setLoadMoreFailed(true);
      showToast(err instanceof Error ? err.message : t('settings.toastLoadMoreFailed'), 'error');
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  const loadMoreLikes = () =>
    runPagedLoad(async () => {
      if (!likesCursor) return;
      const res = await dataBridge.getTrackLikes(likesCursor);
      setLikesItems((prev) => appendUniqueItems(prev, res.items, (item) => item.track?.id ?? 0));
      setLikesCursor(res.nextHref);
    });

  const loadMoreFeed = () =>
    runPagedLoad(async () => {
      if (!feedCursor) return;
      const res = await dataBridge.getStreamFeed(feedCursor);
      setFeedItems((prev) => appendUniqueItems(prev, res.items, (item) => item.uuid));
      setFeedCursor(res.nextHref);
    });

  const loadMoreHistory = () =>
    runPagedLoad(async () => {
      if (!historyCursor) return;
      const res = await dataBridge.getPlayHistory(historyCursor);
      setHistoryItems((prev) => appendUniqueItems(prev, res.items, (item) => item.track_id || item.track?.id || 0));
      setHistoryCursor(res.nextHref);
    });

  const loadMoreNotifications = () =>
    runPagedLoad(async () => {
      if (!notificationsCursor) return;
      const res = await dataBridge.getNotifications(notificationsCursor, notificationFilter);
      setNotificationsItems((prev) => appendUniqueItems(prev, res.items, (item) => item.id));
      setNotificationsCursor(res.nextHref);
    });

  const loadMoreProfileTracks = () =>
    runPagedLoad(async () => {
      const requestedUserId = profileData?.user?.id;
      const nextHref = profileData?.tracks.nextHref;
      if (!requestedUserId || !nextHref) return;
      const res = await dataBridge.getUserTracks(requestedUserId, nextHref);
      setProfileData((prev) => appendProfileSection(prev, requestedUserId, 'tracks', res, (item) => item.id));
    });

  const loadMoreProfileLikes = () =>
    runPagedLoad(async () => {
      const requestedUserId = profileData?.user?.id;
      const nextHref = profileData?.likes.nextHref;
      if (!requestedUserId || !nextHref) return;
      const res = await dataBridge.getUserLikes(requestedUserId, nextHref);
      setProfileData((prev) => appendProfileSection(prev, requestedUserId, 'likes', res, (item) => item.track?.id ?? 0));
    });

  const loadMoreProfileReposts = () =>
    runPagedLoad(async () => {
      const requestedUserId = profileData?.user?.id;
      const nextHref = profileData?.reposts.nextHref;
      if (!requestedUserId || !nextHref) return;
      const res = await dataBridge.getUserReposts(requestedUserId, nextHref);
      setProfileData((prev) => appendProfileSection(prev, requestedUserId, 'reposts', res, (item) => item.uuid));
    });

  const filteredLikes = useMemo(() => {
    const q = likesFilter.trim();
    if (!q) return likesItems;
    return likesItems.filter(
      (item) =>
        matchesBilingualQuery(item.track.title, q) ||
        matchesBilingualQuery(item.track.user?.username || '', q) ||
        matchesBilingualQuery(item.track.genre || '', q)
    );
  }, [likesItems, likesFilter]);

  const groupedHistory = useMemo(() => {
    const groups = new Map<string, ScPlayHistoryEntry[]>();
    for (const item of historyItems) {
      const label = getHistoryGroupLabel(item.played_at);
      const list = groups.get(label) || [];
      list.push(item);
      groups.set(label, list);
    }
    return Array.from(groups.entries()).map(([groupName, entries]) => ({
      groupName,
      rows: entries.map((entry) => ({
        track: entry.track,
        subtitleRight: formatHistoryDate(entry.played_at),
      })),
    }));
  }, [historyItems]);

  // Схлопываем одну и ту же запись, которая приходит и как исходный пост,
  // и как репосты разных друзей (см. shared/feed.ts).
  const feedRows = useMemo(() => dedupeFeedReposts(feedItems), [feedItems]);
  const feedRowTracks = useMemo(() => feedRows.map((row) => row.track), [feedRows]);

  const feedWaveArts = useMemo(() => {
    const seen = new Set<string>();
    const arts: Array<{ src: string; title: string; track: ScTrack }> = [];
    for (const item of waveTracks) {
      const track = item?.track;
      const src = track ? getHighResArtwork(track.artwork_url, 300) : '';
      if (track && src && !seen.has(src)) {
        seen.add(src);
        arts.push({ src, title: track.title, track });
      }
      if (arts.length >= 3) break;
    }
    return arts;
  }, [waveTracks]);

  const relatedRows = useMemo(
    () =>
      (recommendations?.relatedTracks || []).map((t) => ({
        track: t,
      })),
    [recommendations?.relatedTracks]
  );

  const trendingRows = useMemo(
    () => (recommendations?.trendingTracks || []).map((t) => ({ track: t })),
    [recommendations?.trendingTracks]
  );

  const tasteTrackRows = useMemo(() => {
    if (relatedRows.length > 0) return relatedRows;
    return (recommendations?.trendingTracks || []).slice(0, 8).map((t) => ({
      track: t,
    }));
  }, [relatedRows, recommendations?.trendingTracks]);

  const filteredLikesRows = useMemo(
    () => filteredLikes.map((item) => ({ track: item.track })),
    [filteredLikes]
  );

  const playlistRows = useMemo(
    () => (selectedPlaylist?.tracks || []).map((t) => ({ track: t })),
    [selectedPlaylist?.tracks]
  );

  const searchTrackRows = useMemo(
    () => searchResults.tracks.map((t) => ({ track: t })),
    [searchResults.tracks]
  );

  const handleToggleLikeSync = useCallback(
    (track: ScTrack) => {
      void handleToggleLike(track);
    },
    [handleToggleLike]
  );

  const handleToggleRepostSync = useCallback(
    (track: ScTrack) => {
      void handleToggleRepost(track);
    },
    [handleToggleRepost]
  );

  const displayLikesCount = Math.max(likesItems.length, likedSet.size);
  const isOwnSelectedPlaylist = Boolean(
    selectedPlaylist &&
      authState.user &&
      selectedPlaylist.user?.id === authState.user.id &&
      Number.isFinite(Number(selectedPlaylist.id))
  );

  if (miniPlayer) {
    return (
      <Suspense fallback={LAZY_SCREEN_FALLBACK}>
      <MiniPlayerView
        track={currentTrack}
        isPlaying={isPlaying}
        isLoading={isLoadingStream}
        isLiked={currentTrack ? likedSet.has(currentTrack.id) : false}
        shuffle={shuffle}
        currentTime={currentMs / 1000}
        duration={durationMs / 1000}
        volume={volume}
        isMuted={volume === 0}
        accentColor={effectiveAccent}
        coverPalette={coverPalette}
        alwaysOnTop={alwaysOnTop}
        lyricsData={
          currentTrack && lyricsTrack?.id === currentTrack.id
            ? lyricsData
            : currentTrack
              ? lyricsCacheRef.current.get(currentTrack.id) || null
              : null
        }
        lyricsLoading={lyricsLoading}
        onRequestLyrics={() => currentTrack && void fetchLyricsForTrack(currentTrack)}
        onToggleAlwaysOnTop={() => void handleToggleAlwaysOnTop()}
        onExitMiniPlayer={() => void handleExitMiniPlayer()}
        onTogglePlayPause={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onToggleLike={() => currentTrack && void handleToggleLike(currentTrack)}
        onSeek={(sec) => {
          const ms = sec * 1000;
          audioRef.current?.seek(ms);
          setCurrentMsNow(ms);
        }}
        onVolumeChange={handleVolumeChange}
        onToggleMute={() => handleToggleMute(volume)}
        onWindowControl={(action) => void realBridge.windowControl(action)}
        onGetWindowBounds={() => realBridge.getWindowBounds()}
        onResizeMiniWindow={(bounds) => realBridge.resizeMiniWindow(bounds)}
        isElectron={realBridge.isElectron}
      />
      </Suspense>
    );
  }

  return (
    <LogoAccentContext.Provider value={uiCustomization.accentColor}>
    <TrackMenuProvider
      currentTrackId={currentTrack?.id}
      isPlaying={isPlaying}
      likedSet={likedSet}
      repostedSet={repostedSet}
      onTogglePlayPause={handleTogglePlay}
      onPlayTrack={handlePlayTrackFromList}
      onToggleLike={handleToggleLikeSync}
      onToggleRepost={handleToggleRepostSync}
      onAddToQueue={handleAddToQueue}
      onDislike={handleDislikeWaveTrack}
      onAddToPlaylist={openPlaylistPicker}
      onOpenArtist={openArtistProfile}
      onOpenLyrics={openLyricsForTrack}
      onSendToMessage={(track) => { setTrackSendError(null); setTrackToSend(track); }}
    >
    <div
      style={{ backgroundColor: 'var(--bg-base)', zoom: uiScale, height: `${100 / uiScale}vh`, width: `${100 / uiScale}vw` }}
      className="app-shell h-screen w-screen flex flex-col text-zinc-100 overflow-hidden relative app-immersive"
      data-app-root
    >
      {sessionExpiredOpen && (
        <div role="dialog" aria-modal="true" aria-labelledby="session-expired-title" className="app-backdrop fixed inset-0 z-[216] flex items-center justify-center bg-black/60 wc-glass p-4" onClick={() => { sessionExpiryRef.current.dismiss(); setSessionExpiredOpen(false); }}>
          <div className="w-full max-w-md rounded-2xl border border-amber-400/25 bg-zinc-950 p-6 text-left shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <h2 id="session-expired-title" className="text-lg font-bold text-amber-200">{t('onboarding.sessionExpiredTitle')}</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300">{t('onboarding.sessionExpiredBody')}</p>
            <div className="mt-6 flex items-center justify-end gap-2">
              <button type="button" className="rounded-xl px-4 py-2.5 text-sm font-medium text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] transition cursor-pointer" onClick={() => { sessionExpiryRef.current.dismiss(); setSessionExpiredOpen(false); }}>{t('onboarding.sessionExpiredLater')}</button>
              <button type="button" className="rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_22%,transparent)] border border-[color-mix(in_srgb,var(--wc-accent)_45%,transparent)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_32%,transparent)] transition cursor-pointer" onClick={() => { setSessionExpiredOpen(false); setAuthModalOpen(true); }}>{t('onboarding.sessionExpiredSignIn')}</button>
            </div>
          </div>
        </div>
      )}
      {/* Фон окна (этап 0, «стекло + обложка»): фиксированный слой под каркасом;
          подсветка от обложки текущего трека (адаптивное свечение), иначе — от акцента. */}
      <div
        className="pointer-events-none fixed inset-0 z-0"
        data-stage-glow
        style={{
          background: `radial-gradient(900px 520px at 20% -4%, ${
            uiCustomization.adaptiveGlow
              ? `color-mix(in srgb, ${ambientGlowColor} 34%, transparent)`
              : 'color-mix(in srgb, var(--wc-accent) 34%, transparent)'
          } 0%, transparent 70%), radial-gradient(700px 420px at 88% 0%, ${
            uiCustomization.adaptiveGlow
              ? `color-mix(in srgb, ${ambientGlowColor} 14%, transparent)`
              : 'color-mix(in srgb, var(--wc-accent) 14%, transparent)'
          } 0%, transparent 70%)`,
        }}
      />

      {/* Custom Title Bar */}
      <TitleBar
        isElectron={realBridge.isElectron}
        isMaximized={isMaximized}
        searchQuery={searchQuery}
        onLogout={() => { clearPlayerState(localStorage); void realBridge.logout().then((next) => { setAuthState(next); setAuthModalOpen(true); }).catch((error) => showToast(error instanceof Error ? error.message : t('common.toastSignOutFailed'), 'error')); }}
        onSearchSuggest={dataBridge.getSearchSuggestions}
        onSearchChange={setSearchQuery}
        onSearchSubmit={() => { setNowPlayingOpen(false); void handleSearchSubmit(); }}
        recentSearches={recentSearches}
        onSelectRecentSearch={(q) => { setNowPlayingOpen(false); handleSelectRecentSearch(q); }}
        onRemoveRecentSearch={handleRemoveRecentSearch}
        searchInputRef={searchInputRef}
        authState={authState}
        isSyncing={loadingView}
        canGoBack={navHistory.index > 0}
        canGoForward={navHistory.index < navHistory.entries.length - 1}
        onGoBack={() => handleNavStep('back')}
        onGoForward={() => handleNavStep('forward')}
        notifications={notificationsItems}
        unreadNotificationsCount={unreadNotificationsCount}
        seenNotificationIds={seenNotificationIds}
        notificationsLoading={notificationsLoading}
        onRefreshNotifications={() => void refreshNotificationsOnly()}
        onMarkNotificationsRead={() => markAllNotificationsRead()}
        onOpenAllNotifications={() => navigateTo({ type: 'notifications' })}
        onOpenMessages={() => navigateTo({ type: 'messages' })}
        unreadMessagesCount={unreadMessagesCount}
        messagesActive={activeNav.type === 'messages'}
        onPlayNotificationTrack={(track) => { setNowPlayingOpen(false); handlePlayTrackFromList(track, [track]); }}
        onOpenNotificationArtist={(id) => { setNowPlayingOpen(false); openArtistProfile(id); }}
        onOpenNotificationTrack={(track) => { setNowPlayingOpen(false); openTrack(track); }}
        onOpenNotificationPlaylist={(pl) => { setNowPlayingOpen(false); navigateTo({ type: 'playlist', playlistKey: pl.id }); }}
        onOpenProfileOrAuth={openMyProfileOrAuth}
        onWindowControl={(action) => void realBridge.windowControl(action)}
        floatingSidebar={uiCustomization.floatingSidebar}
        floatingSidebarOpen={floatingSidebarOpen}
        onToggleFloatingSidebarOpen={() => setFloatingSidebarOpen((v) => !v)}
        sidebarPanelMode={sidebarPanelMode}
        onCycleSidebarPanelMode={cycleSidebarPanelMode}
        onNavigateHome={() => navigateTo({ type: 'wave' })}
        onEnterMiniPlayer={() => void handleEnterMiniPlayer()}
        connectionStatus={connectionStatus}
        proxyEnabled={proxyWidgetEnabled}
        proxySwitching={proxySwitching}
        onToggleProxy={(enabled) => void handleToggleProxyWidget(enabled)}
        accentColor={effectiveAccent}
      />

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 flex relative z-10">
        {(!immersiveFullBleed || !uiCustomization.floatingSidebar) && (
        <Sidebar
          onDropTrack={(track, playlistId) => {
            if (playlistId !== undefined) {
              void handleAddTrackToPlaylist(playlistId, track.id).catch((error) => showToast(error instanceof Error ? error.message : t('library.toastAddTrackToPlaylistFailed'), 'error'));
            } else if (!likedSet.has(track.id)) {
              void handleToggleLike(track);
            }
          }}
          activeNav={activeNav}
          onSelectNav={navigateTo}
          isWavePlaying={waveModeActive && isPlaying}
          likesCount={displayLikesCount}
          myUserId={canLoadAccountData ? authState.user?.id : null}
          playlists={playlists}
          onCreatePlaylist={() => openPlaylistPicker(null)}
          compact={sidebarCompact}
          density={uiCustomization.density}
          floating={uiCustomization.floatingSidebar}
          floatingOpen={floatingSidebarOpen}
          onCloseFloating={() => setFloatingSidebarOpen(false)}
          accentColor={effectiveAccent}
        />
        )}

        {/* Scrollable Content */}
        <ErrorBoundary label={t('common.errorBoundarySection', { name: activeNav.type })}>
        {/* key НЕ ставим: remount <main> при каждой смене раздела сбрасывает состояние вида.
            Анимация появления перезапускается через effect (см. ниже). */}
        <main ref={mainScrollRef} className={`app-content app-view-fade @container flex-1 min-w-0 ${immersiveFullBleed ? 'overflow-hidden h-full' : activeNav.type === 'upload' ? 'flex flex-col overflow-hidden px-[var(--app-inline-pad)] pt-5 pb-[calc(var(--player-height)_+_0.75rem)]' : 'overflow-y-auto px-[var(--app-inline-pad)] pt-5 pb-[calc(var(--player-height)_+_0.75rem)]'}`}>
          {booted ? (<>
          {!immersiveFullBleed && <div className="app-view-switch"><span className="app-view-breadcrumb">DRIFTUNE <span> / </span> {({ wave: t('common.breadcrumbWave'), feed: t('common.breadcrumbFeed'), discover: t('common.breadcrumbDiscover'), likes: t('common.breadcrumbLikes'), history: t('common.breadcrumbHistory'), messages: t('common.breadcrumbMessages'), notifications: t('common.breadcrumbNotifications'), search: t('common.breadcrumbSearch'), profile: t('common.breadcrumbProfile'), settings: t('common.breadcrumbSettings'), upload: t('library.uploadTrack'), playlist: t('common.breadcrumbPlaylist'), track: t('common.breadcrumbTrack'), profileSection: '' } as const)[activeNav.type] || (activeNav.type === 'profileSection' ? t(profileSectionTitleKey(activeNav.section) as Parameters<typeof t>[0]) : '')}</span></div>}
          {!immersiveFullBleed && connectionStatus?.state === 'error' && (
            <NetworkDownBanner onReconnect={handleReconnectNetwork} busy={networkReconnecting} />
          )}
          {!immersiveFullBleed && showHealthBanner && healthVerdict && (
            <HealthBanner
              verdict={healthVerdict}
              onPrimary={handleHealthBannerPrimary}
              onReportProblem={() => void handleReportProblem(healthVerdict.category)}
              onDismiss={() => setHealthBannerDismissed(healthVerdict.category)}
            />
          )}
          {activeNav.type === 'settings' && settings ? (
            <ImmersiveSettings
              settings={settings}
              connectionStatus={connectionStatus}
              authState={authState}
              onSaveAndApply={handleSaveSettings}
              language={settings?.language}
              onLanguageChange={handleLanguageChange}
              uiSaving={uiSaving}
              onRunDiagnostics={runDiagnostics}
              onImportFromUrl={(urlOrText) => realBridge.importProxyFromUrl(urlOrText)}
              onOpenAuthModal={() => setAuthModalOpen(true)}
              onOpenMyProfile={openMyProfileOrAuth}
              onQuitApp={realBridge.isElectron ? () => void realBridge.windowControl('quit') : undefined}
              uiCustomization={uiCustomization}
              onUiCustomizationChange={handleUiCustomizationChange}
              initialSection={settingsInitialSection}
              onRerunOnboarding={() => setOnboardingOpen(true)}
              onReportProblem={() => void handleReportProblem(healthVerdict?.category)}
              onNavigate={(target) => navigateTo({ type: target })}
              updateInstall={updateDownload ? { phase: 'downloading', ...updateDownload } : null}
              onOpenWhatsNew={openWhatsNewFromAbout}
              lyricsPanelEnabled={lyricsPanelEnabled}
              onToggleLyricsPanel={(v) => {
                setLyricsPanelEnabled(v);
                try { localStorage.setItem('driftune-show-lyrics-panel', v ? '1' : '0'); } catch { /* ignore */ }
              }}
            />
          ) : !canRenderAccountView ? (
            <div className="max-w-2xl mx-auto my-8 p-8 rounded-3xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))]/90 wc-glass shadow-2xl space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full wc-accent-pill border text-xs font-medium">
                <Sparkles className="w-3.5 h-3.5" />
                {t('onboarding.forWindows')}
              </div>

              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-white">
                  {t('onboarding.tagline')}
                </h1>
                <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
                  {t('onboarding.body')}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => navigateTo({ type: 'settings' })}
                  className="p-4 rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Shield className="w-4 h-4 text-emerald-400" />
                    {t('onboarding.step1Title')}
                  </div>
                  <p className="text-xs text-zinc-400 mt-1">
                    {t('onboarding.step1BodyLead')}<code className="text-zinc-300">https://...</code>{t('onboarding.step1BodyTail')}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="p-4 rounded-2xl border wc-accent-border wc-accent-soft-bg hover:brightness-110 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <UserPlus className="w-4 h-4 wc-accent-light" />
                    {t('onboarding.step2Title')}
                  </div>
                  <p className="text-xs text-zinc-300 mt-1">
                    {t('onboarding.step2BodyLead')}<code className="text-white">oauth_token</code>{t('onboarding.step2BodyTail')}
                  </p>
                </button>
              </div>

              <div className="pt-2 flex items-center justify-between border-t border-white/[0.07]">
                <span className="text-xs text-[color:var(--text-muted)]">{t('onboarding.previewQuestion')}</span>
                <button
                  type="button"
                  onClick={() =>
                    void realBridge.enterDemoMode(true).then((st) => {
                      setAuthState(st);
                    })
                  }
                  className="h-9 px-4 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] text-xs font-semibold text-white cursor-pointer"
                >
                  {t('onboarding.demoStart')}
                </button>
              </div>
            </div>
          ) : (
            <div className={immersiveFullBleed ? 'h-full' : activeNav.type === 'upload' ? 'flex flex-1 min-h-0 w-full max-w-[1680px] mx-auto flex-col pb-8' : 'max-w-[1680px] mx-auto space-y-6 pb-8'}>
              {authState.isDemoMode && !authState.isAuthenticated && !immersiveFullBleed && (
                <div className="px-4 py-2.5 rounded-2xl wc-accent-soft-bg border wc-accent-border flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-zinc-200 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 wc-accent-light shrink-0" />
                    <span>
                      {t('onboarding.demoActivePre')}<b>{t('onboarding.demoActive')}</b>{t('onboarding.demoActivePost')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    style={{ color: onAccentColor(effectiveAccent) }}
                    className="h-7 px-3 rounded-lg wc-accent-btn hover:brightness-110 text-[11px] font-semibold cursor-pointer"
                  >
                    {t('onboarding.demoConnect')}
                  </button>
                </div>
              )}

              {/* VIEW: MY WAVE */}
              {activeNav.type === 'wave' && (
                <ImmersiveWave
                  accentColor={effectiveAccent}
                  waveSettings={waveSettings}
                  waveTracks={waveTracks}
                  loading={waveLoading}
                  loadingMore={waveLoadingMore}
                  isPlaying={isPlaying}
                  isWavePlaying={waveModeActive && isPlaying}
                  isWaveMode={waveModeActive}
                  likedSet={likedSet}
                  repostedSet={repostedSet}
                  density={uiCustomization.density}
                  waveBackground={uiCustomization.waveBackground}
                  history={historyItems}
                  onChangeSettings={handleWaveSettingsChange}
                  onStartOrToggleWave={handleStartOrToggleWave}
                  onRefreshWave={() => void loadMyWave(waveSettings, false, { startPlaying: true })}
                  onLoadMoreWave={() => void loadMyWave(waveSettings, true)}
                  onPlayTrack={handlePlayWaveFromList}
                  onTogglePlayPause={handleTogglePlay}
                  onToggleLike={handleToggleLikeSync}
                  onToggleRepost={handleToggleRepostSync}
                  onAddToPlaylist={openPlaylistPicker}
                  onAddToQueue={handleAddToQueue}
                  onDislikeWaveTrack={handleDislikeWaveTrack}
                  onOpenArtist={openArtistProfile}
                  onOpenTrack={openTrack}
                  onOpenLyrics={openLyricsForTrack}
                  currentTrackId={currentTrack?.id}
                />
              )}

              {/* VIEW: FEED */}
              {activeNav.type === 'feed' && (
                <>
                  <PageHero
                    compact
                    cover={(
                      getHighResArtwork(feedRowTracks[0]?.artwork_url) ? (
                        <ArtworkImage
                          src={getHighResArtwork(feedRowTracks[0]?.artwork_url)}
                          alt=""
                          fallbackText={feedRowTracks[0]?.title ?? ''}
                          className="w-[5.5rem] h-[5.5rem] rounded-[var(--radius-panel)] shadow-[0_18px_40px_rgba(0,0,0,0.45)] border border-white/10"
                        />
                      ) : (
                        <div className="w-[5.5rem] h-[5.5rem] rounded-[var(--radius-panel)] bg-[color-mix(in_srgb,var(--wc-accent)_16%,var(--bg-elevated))] border border-white/10 shadow-[0_18px_40px_rgba(0,0,0,0.45)] flex items-center justify-center">
                          <Rss className="w-12 h-12 text-[color:var(--wc-accent)]" />
                        </div>
                      )
                    )}
                    kicker={t('library.heroFeedKicker')}
                    title={t('library.feedTitle')}
                    meta={`${formatStatCount(feedRowTracks.length, 'common.wordsTracks')} · ${formatDuration(feedRowTracks.reduce((sum, tr) => sum + (tr.duration || 0), 0))}`}
                  />
                  <FeedControls tracks={feedRowTracks} onPlay={(track, list, random) => { setShuffle(random); handlePlayTrackFromList(track, list); }} />
                  {/* Quick Stats Cards */}
                  <div className="grid grid-cols-1 @xl:grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => navigateTo({ type: 'likes' })}
                      style={{
                        background: `linear-gradient(135deg, ${effectiveAccent}2e 0%, ${effectiveAccent}0a 60%, transparent 100%)`,
                        borderColor: `${effectiveAccent}44`,
                      }}
                      className="p-4 rounded-2xl border text-left hover:brightness-110 transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs text-zinc-300">
                        <span>{t('library.feedLikesTitle')}</span>
                        <Heart className="w-4 h-4" style={{ color: effectiveAccent, fill: effectiveAccent }} />
                      </div>
                      <div className="text-2xl font-bold text-white mt-1 tabular-nums">
                        {displayLikesCount}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigateTo({ type: 'wave' })}
                      className="p-4 rounded-2xl bg-gradient-to-br from-violet-500/15 via-violet-500/5 to-transparent border wc-row-border text-left hover:border-violet-500/45 transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs text-zinc-300">
                        <span className="text-xl font-bold">{t('common.myWave')}</span>
                        <Sparkles className="w-4 h-4 text-violet-400" />
                      </div>
                      {feedWaveArts.length > 0 && (
                        <div className="mt-2.5 flex -space-x-2.5">
                          {feedWaveArts.map((art) => (
                            <TrackRmbSpan
                              key={art.src}
                              track={art.track}
                              trackList={waveTracks.map((item) => item.track)}
                              title={t('library.trackContextMenu', { title: art.title })}
                              className="inline-flex"
                            >
                              <ArtworkImage
                                src={art.src}
                                alt=""
                                fallbackText={art.title}
                                className="w-9 h-9 rounded-lg border border-black/70 shadow-md pointer-events-none"
                              />
                            </TrackRmbSpan>
                          ))}
                        </div>
                      )}
                    </button>

                    <TrackRmbButton
                      track={historyItems[0]?.track}
                      trackList={historyItems.map((h) => h.track).filter((t): t is ScTrack => Boolean(t))}
                      onClick={() => navigateTo({ type: 'history' })}
                      title={t('library.clickHistoryHint')}
                      className="p-4 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border wc-row-border text-left hover:bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs text-zinc-300">
                        <span>{t('library.historyInlineTitle')}</span>
                        <Clock className="w-4 h-4 text-sky-400" />
                      </div>
                      <div className="text-sm font-semibold text-white mt-2 truncate">
                        {historyItems[0]?.track ? `${historyItems[0].track.user?.username || t('library.unknownArtistShort')} — ${historyItems[0].track.title}` : t('library.nothingYet')}
                      </div>
                    </TrackRmbButton>
                  </div>

                  {feedFailed && feedRows.length > 0 && (
                    <LoadErrorBanner onRetry={() => void refreshLibrary(false)} />
                  )}
                  <div><TrackList
                    onDislike={handleDislikeWaveTrack}
                    rows={feedRows}
                    currentTrackId={currentTrack?.id}
                    isPlaying={isPlaying}
                    likedSet={likedSet}
                    repostedSet={repostedSet}
                    density={uiCustomization.density}
                    accentColor={effectiveAccent}
                    onPlayTrack={handlePlayTrackFromList}
                    onTogglePlayPause={handleTogglePlay}
                    onToggleLike={handleToggleLikeSync}
                    onToggleRepost={handleToggleRepostSync}
                    onAddToPlaylist={openPlaylistPicker}
                    onAddToQueue={handleAddToQueue}
                    onOpenArtist={openArtistProfile}
                    onOpenTrack={openTrack}
                    onOpenLyrics={openLyricsForTrack}
                    emptyTitle={feedFailed ? t('common.toastLoadSoundCloudFailed') : t('library.feedEmptyTitle')}
                    emptySubtitle={feedFailed ? t('main.loadErrorSubtitle') : t('library.feedEmptySubtitle')}
                    emptyActionLabel={feedFailed ? t('common.retry') : t('library.waveListen')}
                    onEmptyAction={feedFailed ? () => void refreshLibrary(false) : handleStartOrToggleWave}
                  /></div>

                  <InfiniteScrollSentinel
                    hasMore={Boolean(feedCursor)}
                    loading={loadingMore}
                    failed={loadMoreFailed}
                    onLoadMore={() => void loadMoreFeed()}
                  />
                </>
              )}

              {/* VIEW: RECOMMENDATIONS / DISCOVER */}
              {activeNav.type === 'discover' && (
                <>
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="text-2xl font-bold text-white">{t('library.recommendationsTitle')}</h1>
                    </div>
                  </div>

                  {/* 1. User-taste tracks FIRST */}
                  {tasteTrackRows.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-sm font-semibold text-white">
                            {t('library.tracksForYou')}
                          </h2>
                          {recommendations?.relatedSeedTrack && (
                            <p className="text-xs text-zinc-400">
                              {t('library.basedOnTrack')}{' '}
                              <span className="text-zinc-200">
                                {recommendations.relatedSeedTrack.title}
                              </span>
                            </p>
                          )}
                        </div>
                        {seedCandidates.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setSeedIndex((i) => i + 1)}
                            className="h-7 px-3 rounded-lg bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] border wc-row-border text-[11px] font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Shuffle className="w-3 h-3" style={{ color: effectiveAccent }} />
                            {t('library.changeSeed')}
                          </button>
                        )}
                      </div>

                      <TrackList
                        onDislike={handleDislikeWaveTrack}
                        rows={tasteTrackRows}
                        currentTrackId={currentTrack?.id}
                        isPlaying={isPlaying}
                        likedSet={likedSet}
                        repostedSet={repostedSet}
                        density={uiCustomization.density}
                        accentColor={effectiveAccent}
                        onPlayTrack={handlePlayTrackFromList}
                        onTogglePlayPause={handleTogglePlay}
                        onToggleLike={handleToggleLikeSync}
                        onToggleRepost={handleToggleRepostSync}
                        onAddToPlaylist={openPlaylistPicker}
                        onAddToQueue={handleAddToQueue}
                        onOpenArtist={openArtistProfile}
                        onOpenTrack={openTrack}
                        onOpenLyrics={openLyricsForTrack}
                      />
                    </section>
                  )}

                  {/* 2. Mixes & Curated Selections SECOND */}
                  {recommendations?.selections && recommendations.selections.length > 0 && (
                    <div className="space-y-5">
                      {recommendations.selections.slice(0, 3).map((section) => (
                        <section key={section.id} className="space-y-2.5">
                          <div>
                            <h2 className="text-sm font-semibold text-white">{section.title}</h2>
                            {section.description && (
                              <p className="text-xs text-zinc-400">{section.description}</p>
                            )}
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                            {section.items.slice(0, 8).map((card) => {
                              const art = getHighResArtwork(card.artwork_url);
                              return (
                                <button
                                  key={card.key}
                                  type="button"
                                  onClick={() =>
                                    navigateTo({ type: 'playlist', playlistKey: card.key })
                                  }
                                  className="glass group p-3 rounded-[var(--radius-panel)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] text-left transition cursor-pointer"
                                >
                                  <div className="aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-2.5 relative border border-white/[0.08]">
                                    {art ? (
                                      <ArtworkImage
                                        src={art}
                                        alt=""
                                        fallbackText={card.title}
                                        className="w-full h-full group-hover:scale-105 transition duration-300"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center">
                                        <ListMusic className="w-8 h-8 text-[color:var(--text-muted)]" />
                                      </div>
                                    )}
                                    <div
                                      style={{ backgroundColor: effectiveAccent }}
                                      className="absolute right-2 bottom-2 w-9 h-9 rounded-full text-white flex items-center justify-center opacity-0 group-hover:opacity-100 translate-y-1 group-hover:translate-y-0 transition shadow-lg"
                                    >
                                      <Play className="w-4 h-4 fill-white ml-0.5" />
                                    </div>
                                  </div>
                                  <Tooltip label={card.title} className="w-full min-w-0"><div className="text-xs font-semibold text-white truncate">
                                    {card.title}
                                  </div></Tooltip>
                                  <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                                    {card.subtitle || t('library.mixFallback')}
                                    {card.track_count ? ` · ${formatStatCount(card.track_count ?? 0, 'common.wordsTracks')}` : ''}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </section>
                      ))}
                    </div>
                  )}

                  {/* 3. Albums THIRD */}
                  {recommendations?.albums && recommendations.albums.length > 0 && (
                    <section className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <Disc3 className="w-4 h-4" style={{ color: effectiveAccent }} />
                        <h2 className="text-sm font-semibold text-white">{t('library.albumsForYou')}</h2>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                        {recommendations.albums.slice(0, 8).map((card, idx) => {
                          const art = getHighResArtwork(card.artwork_url);
                          return (
                            <button
                              key={`${card.key}-${idx}`}
                              type="button"
                              onClick={() =>
                                navigateTo({ type: 'playlist', playlistKey: card.key })
                              }
                              className="glass group p-3 rounded-[var(--radius-panel)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] text-left transition cursor-pointer"
                            >
                              <div className="aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-2.5 relative border border-white/[0.08]">
                                {art ? (
                                  <ArtworkImage
                                    src={art}
                                    alt=""
                                    fallbackText={card.title}
                                    className="w-full h-full group-hover:scale-105 transition duration-300"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Disc3 className="w-8 h-8 text-[color:var(--text-muted)]" />
                                  </div>
                                )}
                                <div
                                  style={{ backgroundColor: effectiveAccent }}
                                  className="absolute right-2 bottom-2 w-9 h-9 rounded-full text-white flex items-center justify-center opacity-0 group-hover:opacity-100 translate-y-1 group-hover:translate-y-0 transition shadow-lg"
                                >
                                  <Play className="w-4 h-4 fill-white ml-0.5" />
                                </div>
                              </div>
                              <Tooltip label={card.title} className="w-full min-w-0"><div className="text-xs font-semibold text-white truncate">
                                {card.title}
                              </div></Tooltip>
                              <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                                {card.subtitle || t('library.albumFallback')}
                                {card.track_count ? ` · ${formatStatCount(card.track_count ?? 0, 'common.wordsTracks')}` : ''}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* 4. Trending Charts by Genre */}
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-sm font-semibold text-white">{t('library.trendingTitle')}</h2>
                      <div className="flex flex-wrap gap-1.5">
                        {RECOMMEND_GENRES.map((g) => {
                          const active = recommendGenre === g.id;
                          return (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => setRecommendGenre(g.id)}
                              style={
                                active
                                  ? { backgroundColor: effectiveAccent, borderColor: effectiveAccent }
                                  : undefined
                              }
                              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                                active
                                  ? 'text-white'
                                  : 'bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] wc-row-border text-zinc-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)]'
                              }`}
                            >
                              {g.labelKey ? t(g.labelKey) : g.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <TrackList
                      onDislike={handleDislikeWaveTrack}
                      rows={trendingRows}
                      currentTrackId={currentTrack?.id}
                      isPlaying={isPlaying}
                      likedSet={likedSet}
                      repostedSet={repostedSet}
                      density={uiCustomization.density}
                      accentColor={effectiveAccent}
                      onPlayTrack={handlePlayTrackFromList}
                      onTogglePlayPause={handleTogglePlay}
                      onToggleLike={handleToggleLikeSync}
                      onToggleRepost={handleToggleRepostSync}
                      onAddToPlaylist={openPlaylistPicker}
                      onAddToQueue={handleAddToQueue}
                      onOpenArtist={openArtistProfile}
                      onOpenTrack={openTrack}
                      onOpenLyrics={openLyricsForTrack}
                      emptyTitle={
                        recoLoading ? t('library.recommendationsLoading') : t('library.recommendationsEmpty')
                      }
                      emptySubtitle={t('library.recommendationsEmptySubtitle')}
                    />
                  </section>
                </>
              )}

              {/* VIEW: LIKES (with automatic infinite scroll!) */}
              {activeNav.type === 'likes' && (
                <>
                  <PageHero
                    compact
                    cover={(
                      <div
                        style={{
                          background: 'linear-gradient(135deg, var(--wc-accent), var(--likes-deep))',
                          boxShadow: '0 18px 40px rgba(0,0,0,0.45)',
                        }}
                        className="w-[5.5rem] h-[5.5rem] rounded-[var(--radius-panel)] flex items-center justify-center"
                      >
                        <Heart className="w-7 h-7 text-white fill-white" />
                      </div>
                    )}
                    kicker={t('library.heroLikesKicker')}
                    title={t('library.myLikesTitle')}
                    meta={`${formatStatCount(displayLikesCount, 'common.wordsTracks')} · ${formatDuration(likesItems.reduce((sum, i) => sum + (i.track.duration || 0), 0))}`}
                    onPlayAll={() => {
                      setShuffle(false);
                      const list = filteredLikes.map(i => i.track);
                      if (list.length) handlePlayTrackFromList(list[0], list);
                    }}
                    playAllLabel={t('library.listenAll')}
                    playAllDisabled={filteredLikes.length === 0}
                    onShuffle={() => {
                      setShuffle(true);
                      const list = filteredLikes.map((i) => i.track);
                      const rand = Math.floor(Math.random() * list.length);
                      if (list[rand]) handlePlayTrackFromList(list[rand], list);
                    }}
                    shuffleLabel={t('library.shuffle')}
                    shuffleDisabled={filteredLikes.length === 0}
                  />
                  <div className="relative max-w-sm">
                    <Filter className="w-3.5 h-3.5 text-[color:var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={likesFilter}
                      onChange={(e) => setLikesFilter(e.target.value)}
                      placeholder={t('library.likesFilterPlaceholder')}
                      className="w-full h-9 pl-9 pr-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] border wc-row-border focus:border-white/30 outline-none text-xs text-white placeholder:text-[color:var(--text-muted)]"
                    />
                  </div>

                  {likesFailed && filteredLikesRows.length > 0 && (
                    <LoadErrorBanner onRetry={() => void refreshLibrary(false)} />
                  )}
                  <TrackList
                    onDislike={handleDislikeWaveTrack}
                    rows={filteredLikesRows}
                    currentTrackId={currentTrack?.id}
                    isPlaying={isPlaying}
                    likedSet={likedSet}
                    repostedSet={repostedSet}
                    density={uiCustomization.density}
                    accentColor={effectiveAccent}
                    onPlayTrack={handlePlayTrackFromList}
                    onTogglePlayPause={handleTogglePlay}
                    onToggleLike={handleToggleLikeSync}
                    onToggleRepost={handleToggleRepostSync}
                    onAddToPlaylist={openPlaylistPicker}
                    onAddToQueue={handleAddToQueue}
                    onOpenArtist={openArtistProfile}
                    onOpenTrack={openTrack}
                    onOpenLyrics={openLyricsForTrack}
                    emptyTitle={likesFailed ? t('common.toastLoadSoundCloudFailed') : t('library.likesEmptyTitle')}
                    emptySubtitle={likesFailed ? t('main.loadErrorSubtitle') : t('library.likesEmptySubtitle')}
                    emptyActionLabel={likesFailed ? t('common.retry') : t('library.waveListen')}
                    onEmptyAction={likesFailed ? () => void refreshLibrary(false) : handleStartOrToggleWave}
                  />

                  <InfiniteScrollSentinel
                    hasMore={Boolean(likesCursor)}
                    loading={loadingMore}
                    failed={loadMoreFailed}
                    onLoadMore={() => void loadMoreLikes()}
                    label={t('library.likesLoadMore')}
                  />
                </>
              )}

              {/* VIEW: HISTORY */}
              {activeNav.type === 'history' && (
                <>
                  <PageHero
                    compact
                    cover={(
                      <div className="w-[5.5rem] h-[5.5rem] rounded-[var(--radius-panel)] bg-[color-mix(in_srgb,var(--wc-accent)_16%,var(--bg-elevated))] border border-white/10 shadow-[0_18px_40px_rgba(0,0,0,0.45)] flex items-center justify-center">
                        <History className="w-7 h-7 text-[color:var(--wc-accent)]" />
                      </div>
                    )}
                    kicker={t('library.heroHistoryKicker')}
                    title={t('library.historyTitle')}
                    meta={`${formatStatCount(groupedHistory.reduce((n, g) => n + g.rows.length, 0), 'common.wordsTracks')} · ${formatDuration(groupedHistory.reduce((sum, g) => sum + g.rows.reduce((acc, r) => acc + (r.track.duration || 0), 0), 0))}`}
                  />

                  {groupedHistory.length === 0 ? (
                    <TrackList
                      onDislike={handleDislikeWaveTrack}
                      rows={[]}
                      currentTrackId={currentTrack?.id}
                      isPlaying={isPlaying}
                      likedSet={likedSet}
                      repostedSet={repostedSet}
                      density={uiCustomization.density}
                      accentColor={effectiveAccent}
                      onPlayTrack={handlePlayTrackFromList}
                      onTogglePlayPause={handleTogglePlay}
                      onToggleLike={handleToggleLikeSync}
                      onToggleRepost={handleToggleRepostSync}
                      onAddToPlaylist={openPlaylistPicker}
                      onAddToQueue={handleAddToQueue}
                      onOpenArtist={openArtistProfile}
                      onOpenTrack={openTrack}
                      onOpenLyrics={openLyricsForTrack}
                      emptyTitle={historyFailed ? t('common.toastLoadSoundCloudFailed') : t('library.historyEmptyTitle')}
                      emptySubtitle={historyFailed ? t('main.loadErrorSubtitle') : t('library.historyEmptySubtitle')}
                      emptyActionLabel={historyFailed ? t('common.retry') : t('library.waveListen')}
                      onEmptyAction={historyFailed ? () => void refreshLibrary(false) : handleStartOrToggleWave}
                    />
                  ) : (
                    <div className="space-y-6">
                      {historyFailed && <LoadErrorBanner onRetry={() => void refreshLibrary(false)} />}
                      {groupedHistory.map(({ groupName, rows }) => (
                        <section key={groupName} className="space-y-2">
                          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 px-1">
                            {groupName}
                          </h2>
                          <TrackList
                            onDislike={handleDislikeWaveTrack}
                            rows={rows}
                            currentTrackId={currentTrack?.id}
                            isPlaying={isPlaying}
                            likedSet={likedSet}
                            repostedSet={repostedSet}
                            density={uiCustomization.density}
                            accentColor={effectiveAccent}
                            onPlayTrack={handlePlayTrackFromList}
                            onTogglePlayPause={handleTogglePlay}
                            onToggleLike={handleToggleLikeSync}
                            onToggleRepost={handleToggleRepostSync}
                            onAddToPlaylist={openPlaylistPicker}
                            onAddToQueue={handleAddToQueue}
                            onOpenArtist={openArtistProfile}
                            onOpenTrack={openTrack}
                            onOpenLyrics={openLyricsForTrack}
                          />
                        </section>
                      ))}
                    </div>
                  )}

                  <InfiniteScrollSentinel
                    hasMore={Boolean(historyCursor)}
                    loading={loadingMore}
                    failed={loadMoreFailed}
                    onLoadMore={() => void loadMoreHistory()}
                  />
                </>
              )}

              {/* VIEW: MESSAGES (SoundCloud Messenger) */}
              {activeNav.type === 'messages' && (
                <MessagesView
                  myUserId={authState.user?.id}
                  conversations={conversations}
                  loadingConversations={loadingConversations}
                  selectedOtherUserId={selectedOtherUserId}
                  selectedOtherUserHint={selectedOtherUserHint}
                  messages={conversationMessages}
                  loadingMessages={loadingMessages}
                  hasMoreMessages={Boolean(messagesCursor)}
                  sending={sendingMessage}
                  sendError={messageSendError}
                  onSelectConversation={(user) => void openConversationThread(user)}
                  onLoadMoreMessages={() => void handleLoadMoreMessages()}
                  onSendMessage={handleSendMessage}
                  onMarkRead={handleMarkConversationRead}
                  onSearchUsers={handleSearchUsersForMessenger}
                  onOpenUser={openArtistProfile}
                  onPlayMessageTrack={(track) => handlePlayTrackFromList(track, [track])}
                  onResolveTrack={(url) => dataBridge.resolveTrackPermalink(url)}
                  onOpenTrack={openTrack}
                />
              )}

              {/* VIEW: NOTIFICATIONS */}
              {activeNav.type === 'notifications' && (
                <>
                {notificationsFailed && notificationsItems.length > 0 && (
                  <LoadErrorBanner onRetry={() => void refreshNotificationsOnly()} />
                )}
                <NotificationsView
                  items={notificationsItems}
                  activeFilter={notificationFilter}
                  seenIds={seenNotificationIds}
                  hasMore={Boolean(notificationsCursor)}
                  loading={notificationsLoading}
                  loadingMore={loadingMore}
                  loadError={notificationsFailed}
                  onRetry={() => void refreshNotificationsOnly()}
                  onChangeFilter={handleChangeNotificationFilter}
                  onLoadMore={() => void loadMoreNotifications()}
                  onOpenUser={openArtistProfile}
                  onOpenTrack={openTrack}
                  onPlayTrack={handlePlayTrackFromList}
                  onOpenPlaylist={(playlistKey) =>
                    navigateTo({ type: 'playlist', playlistKey })
                  }
                />
                </>
              )}

              {/* VIEW: USER PROFILE (own or other artist) — обзор: шапка, «О себе», статистика, топ/последние */}
              {activeNav.type === 'profile' && (
                <ProfileView
                  profile={profileData}
                  loading={profileLoading}
                  isOwnProfile={Boolean(authState.user && authState.user.id === activeNav.userId)}
                  isFollowing={followingSet.has(activeNav.userId)}
                  followBusy={followBusy}
                  currentTrackId={currentTrack?.id}
                  isPlaying={isPlaying}
                  onToggleFollow={(uid, follow) => void handleToggleFollow(uid, follow)}
                  onOpenAuthModal={() => {
                    setProfileImageEditorOpen(true);

                  }}
                  onEditProfile={() => { if (authState.user) setProfileTextEditorUser(authState.user); }}
                  onPlayTrack={handlePlayTrackFromList}
                  onTogglePlayPause={handleTogglePlay}
                  onOpenTrack={openTrack}
                  onMessageUser={handleOpenMessageWithUser}
                  onOpenSection={(section) =>
                    navigateTo({ type: 'profileSection', userId: activeNav.userId, section })
                  }
                />
              )}

              {/* VIEW: UPLOAD — официальная страница SoundCloud во встроенном виде (главное окно) */}
              {activeNav.type === 'upload' && (
                <UploadPage
                  userPermalink={authState.user?.permalink}
                  targetUrl={uploadTargetUrl}
                  signedIn={Boolean(authState.user)}
                  onSignIn={() => setAuthModalOpen(true)}
                  uiScale={uiScale}
                  nowPlayingOpen={nowPlayingOpen}
                  floatingOpen={floatingSidebarOpen}
                />
              )}

              {/* VIEW: PROFILE SECTION (блок D) — отдельная страница раздела: те же списки и пагинация */}
              {activeNav.type === 'profileSection' && (
                <ProfileSectionView
                  section={activeNav.section}
                  profile={profileData}
                  loading={profileLoading}
                  loadingMore={loadingMore}
                  followers={profileFollowers}
                  followersLoaded={followersLoadedUserId === activeNav.userId}
                  loadingFollowers={loadingFollowers}
                  loadingMoreFollowers={loadingMoreFollowers}
                  followings={profileFollowings}
                  followingsLoaded={followingsLoadedUserId === activeNav.userId}
                  loadingFollowings={loadingFollowings}
                  loadingMoreFollowings={loadingMoreFollowings}
                  followingSet={followingSet}
                  myUserId={authState.user?.id}
                  currentTrackId={currentTrack?.id}
                  isPlaying={isPlaying}
                  likedSet={likedSet}
                  repostedSet={repostedSet}
                  density={uiCustomization.density}
                  accentColor={effectiveAccent}
                  onBack={() => handleNavStep('back')}
                  onToggleFollow={(uid, follow) => void handleToggleFollow(uid, follow)}
                  onDislike={handleDislikeWaveTrack}
                  onPlayTrack={handlePlayTrackFromList}
                  onTogglePlayPause={handleTogglePlay}
                  onToggleLike={handleToggleLikeSync}
                  onToggleRepost={handleToggleRepostSync}
                  onAddToPlaylist={openPlaylistPicker}
                  onAddToQueue={handleAddToQueue}
                  onOpenArtist={openArtistProfile}
                  onOpenTrack={openTrack}
                  onOpenLyrics={openLyricsForTrack}
                  onEditTrack={openUploadEdit}
                  onOpenPlaylist={(pl) => navigateTo({ type: 'playlist', playlistKey: pl.id })}
                  onLoadMoreTracks={() => void loadMoreProfileTracks()}
                  onLoadMoreLikes={() => void loadMoreProfileLikes()}
                  onLoadMoreReposts={() => void loadMoreProfileReposts()}
                  onEnsureFollowers={() => void ensureProfileFollowers(activeNav.userId)}
                  onLoadMoreFollowers={() => void loadMoreProfileFollowers(activeNav.userId)}
                  onEnsureFollowings={() => void ensureProfileFollowings(activeNav.userId)}
                  onLoadMoreFollowings={() => void loadMoreProfileFollowings(activeNav.userId)}
                />
              )}

              {/* VIEW: TRACK PAGE */}
              {activeNav.type === 'track' && (
                <TrackPage
                  track={trackPageData}
                  loading={trackPageLoading}
                  currentTrackId={currentTrack?.id}
                  isPlaying={isPlaying}
                  likedSet={likedSet}
                  repostedSet={repostedSet}
                  accentColor={effectiveAccent}
                  bridge={dataBridge}
                  onPlayTrack={(track) => handlePlayTrackFromList(track, [track])}
                  onTogglePlayPause={handleTogglePlay}
                  onToggleLike={handleToggleLikeSync}
                  onToggleRepost={handleToggleRepostSync}
                  onAddToQueue={handleAddToQueue}
                  onOpenArtist={openArtistProfile}
                  onBack={() => handleNavStep('back')}
                />
              )}

              {/* VIEW: PLAYLIST */}
              {activeNav.type === 'playlist' && (
                <>
                  {selectedPlaylist ? (
                    <>
                      <PageHero
                        compact
                        cover={(
                          getHighResArtwork(selectedPlaylist.artwork_url) ? (
                            <ArtworkImage
                              src={getHighResArtwork(selectedPlaylist.artwork_url)}
                              alt=""
                              fallbackText={selectedPlaylist.title}
                              className="w-[5.5rem] h-[5.5rem] rounded-[var(--radius-panel)] shadow-[0_18px_40px_rgba(0,0,0,0.45)] border border-white/10"
                            />
                          ) : (
                            <div className="w-[5.5rem] h-[5.5rem] rounded-[var(--radius-panel)] bg-[color-mix(in_srgb,var(--wc-accent)_16%,var(--bg-elevated))] border border-white/10 shadow-[0_18px_40px_rgba(0,0,0,0.45)] flex items-center justify-center">
                              <ListMusic className="w-12 h-12 text-[color:var(--wc-accent)]" />
                            </div>
                          )
                        )}
                        kicker={(
                          <>
                            {t('library.heroPlaylistKicker')} ·{' '}
                            <UserLink
                              userId={selectedPlaylist.user?.id}
                              onOpen={openArtistProfile}
                              className="hover:text-white"
                            >
                              {selectedPlaylist.user?.username || 'SoundCloud'}
                            </UserLink>
                          </>
                        )}
                        title={selectedPlaylist.title}
                        meta={`${formatStatCount(selectedPlaylist.tracks?.length ?? selectedPlaylist.track_count ?? 0, 'common.wordsTracks')} · ${formatDuration(selectedPlaylist.duration)}`}
                        onPlayAll={() =>
                          selectedPlaylist.tracks?.length &&
                          handlePlayTrackFromList(selectedPlaylist.tracks[0], selectedPlaylist.tracks)
                        }
                        playAllLabel={t('library.startPlaylist')}
                        playAllDisabled={!selectedPlaylist.tracks?.length}
                      >
                        <Tooltip label={t('library.playlistCommentsAria')}><button aria-label={t('library.playlistCommentsAria')} type="button" onClick={() => openTrackComments(selectedPlaylist.tracks || [], selectedPlaylist.title)} className="h-[2.75rem] px-4 rounded-full glass text-xs font-semibold text-white cursor-pointer hover:bg-white/[0.08] transition">{t('library.commentsButton')}</button></Tooltip>
                      </PageHero>
                      <TrackList
                        onDislike={handleDislikeWaveTrack}
                        rows={playlistRows}
                        currentTrackId={currentTrack?.id}
                        isPlaying={isPlaying}
                        likedSet={likedSet}
                        repostedSet={repostedSet}
                        density={uiCustomization.density}
                        accentColor={effectiveAccent}
                        onPlayTrack={handlePlayTrackFromList}
                        onTogglePlayPause={handleTogglePlay}
                        onToggleLike={handleToggleLikeSync}
                        onToggleRepost={handleToggleRepostSync}
                        onAddToPlaylist={openPlaylistPicker}
                        onRemoveFromPlaylist={
                          isOwnSelectedPlaylist
                            ? (t) =>
                                void handleRemoveTrackFromPlaylist(
                                  Number(selectedPlaylist.id),
                                  t.id
                                )
                            : undefined
                        }
                        onAddToQueue={handleAddToQueue}
                        onOpenArtist={openArtistProfile}
                        onOpenTrack={openTrack}
                        onOpenLyrics={openLyricsForTrack}
                      />
                    </>
                  ) : (
                    <div className="py-16 text-center text-xs text-zinc-400">
                      {t('library.playlistLoading')}
                    </div>
                  )}
                </>
              )}

              {/* VIEW: SEARCH (Order: Артисты -> Треки -> Альбомы -> Плейлисты, without hashtags) */}
              {activeNav.type === 'search' && (
                <>
                  <div className="space-y-4">
                    <div>
                      <h1 className="text-2xl font-bold text-white">
                        {searchQuery.trim()
                          ? t('library.searchResultsFor', { query: searchQuery.trim() })
                          : t('library.searchAllTitle')}
                      </h1>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSearchSubmit();
                      }}
                      className="flex items-center gap-2 max-w-xl"
                    >
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={t('library.searchInputPlaceholder')}
                          className="glass w-full h-11 pl-10 pr-4 rounded-full focus:border-white/30 outline-none text-sm text-white placeholder:text-[color:var(--text-muted)]"
                        />
                      </div>
                      <button
                        type="submit"
                        style={{ backgroundColor: effectiveAccent, color: onAccentColor(effectiveAccent) }}
                        className="h-11 px-5 rounded-full hover:brightness-110 text-xs font-semibold cursor-pointer"
                      >
                        {t('library.findButton')}
                      </button>
                    </form>
                  </div>

                  {/* 1. Artists FIRST */}
                  {searchResults.users.length > 0 && (
                    <section className="space-y-2.5">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        {t('library.artistsSection')}
                      </h2>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {searchResults.users.slice(0, 8).map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => openArtistProfile(u.id)}
                            className="glass p-3 rounded-[var(--radius-panel)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] flex items-center gap-2.5 text-left transition cursor-pointer"
                          >
                            <ArtworkImage
                              src={getHighResArtwork(u.avatar_url, 300)}
                              alt=""
                              fallbackText={u.username}
                              className="w-10 h-10 rounded-full bg-zinc-800 shrink-0"
                            />
                            <div className="min-w-0">
                              <Tooltip label={u.username} className="w-full min-w-0"><div className="text-xs font-semibold text-white truncate">
                                {u.username}
                              </div></Tooltip>
                              <div className="text-[11px] text-[color:var(--text-muted)] tabular-nums">
                                {t('library.followersShort', { count: formatCompactNumber(u.followers_count) })}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* 2. Tracks SECOND */}
                  <section className="space-y-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      {t('library.tracksSection')}
                    </h2>
                    <TrackList
                      onDislike={handleDislikeWaveTrack}
                      rows={searchTrackRows}
                      currentTrackId={currentTrack?.id}
                      isPlaying={isPlaying}
                      likedSet={likedSet}
                      repostedSet={repostedSet}
                      density={uiCustomization.density}
                      accentColor={effectiveAccent}
                      onPlayTrack={handlePlayTrackFromList}
                      onTogglePlayPause={handleTogglePlay}
                      onToggleLike={handleToggleLikeSync}
                      onToggleRepost={handleToggleRepostSync}
                      onAddToPlaylist={openPlaylistPicker}
                      onAddToQueue={handleAddToQueue}
                      onOpenArtist={openArtistProfile}
                      onOpenTrack={openTrack}
                      onOpenLyrics={openLyricsForTrack}
                      emptyTitle={searchLoading ? t('library.searchInProgress') : t('library.searchEmptyTitle')}
                      emptySubtitle={t('library.searchEmptySubtitle')}
                    />
                  </section>

                  {/* 3. Albums THIRD */}
                  {searchResults.albums && searchResults.albums.length > 0 && (
                    <section className="space-y-2.5">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        {t('library.albumsSection')}
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {searchResults.albums.map((alb) => {
                          const cover = getHighResArtwork(alb.artwork_url);
                          return (
                            <button
                              key={`alb-${alb.id}`}
                              type="button"
                              onClick={() =>
                                navigateTo({ type: 'playlist', playlistKey: alb.id })
                              }
                              className="p-3 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] border wc-row-border flex items-center gap-3 text-left transition cursor-pointer"
                            >
                              {cover ? (
                                <ArtworkImage
                                  src={cover}
                                  alt=""
                                  fallbackText={t('library.albumFallback')}
                                  className="w-12 h-12 rounded-xl shrink-0"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-xl bg-zinc-800 flex items-center justify-center shrink-0">
                                  <Disc3 className="w-5 h-5 text-[color:var(--text-muted)]" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <Tooltip label={alb.title} className="w-full min-w-0"><div className="text-xs font-semibold text-white truncate">
                                  {alb.title}
                                </div></Tooltip>
                                <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                                  {t('library.albumMeta', { user: alb.user?.username, count: alb.track_count })}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* 4. Playlists FOURTH */}
                  {searchResults.playlists.length > 0 && (
                    <section className="space-y-2.5">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        {t('library.playlistsSection')}
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {searchResults.playlists.map((pl) => {
                          const cover = getHighResArtwork(pl.artwork_url) || getHighResArtwork(pl.tracks?.find((t) => t.artwork_url)?.artwork_url);
                          return (
                            <button
                              key={pl.id}
                              type="button"
                              onClick={() =>
                                navigateTo({ type: 'playlist', playlistKey: pl.id })
                              }
                              className="p-3 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] border wc-row-border flex items-center gap-3 text-left transition cursor-pointer"
                            >
                              {cover ? (
                                <ArtworkImage
                                  src={cover}
                                  alt=""
                                  fallbackText={pl.title}
                                  className="w-12 h-12 rounded-xl shrink-0"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-xl bg-zinc-800 flex items-center justify-center shrink-0">
                                  <ListMusic className="w-5 h-5 text-[color:var(--text-muted)]" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <Tooltip label={pl.title} className="w-full min-w-0"><div className="text-xs font-semibold text-white truncate">
                                  {pl.title}
                                </div></Tooltip>
                                <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                                  {t('library.playlistMeta', { user: pl.user?.username, count: pl.track_count })}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}
          </>) : bootError ? (
            <div className="pt-1" role="alert">
              <LoadErrorBanner onRetry={retryBoot} />
            </div>
          ) : (
            <BootSkeleton />
          )}
        </main>
        </ErrorBoundary>

        <QueueDrawer
          open={showQueue} queue={queue} currentIndex={currentIndex} accentColor={effectiveAccent} isPlaying={isPlaying}
          likedSet={likedSet} repostedSet={repostedSet}
          onSelectIndex={(idx) => void playIndex(queueRef.current, idx)} onTogglePlay={handleTogglePlay}
          onRemoveIndex={(idx) => { const result = removeQueueItem(queueRef.current, currentIndexRef.current, idx); if (result.items !== queueRef.current) applyQueueEdit(result.items, result.current, i => i === idx ? null : i > idx ? i - 1 : i); }}
          onMove={(from, to) => { const result = moveQueueItem(queueRef.current, currentIndexRef.current, from, to); if (result.items !== queueRef.current) applyQueueEdit(result.items, result.current, i => movedIndex(i, from, to)); }}
          onPlayNext={(from) => {
            const current = currentIndexRef.current;
            if (current < 0 || from === current) return;
            const result = moveQueueItem(queueRef.current, current, from, current + (from > current ? 1 : 0));
            const to = current + (from > current ? 1 : 0);
            applyQueueEdit(result.items, result.current, i => movedIndex(i, from, to));
            nextPriorityRef.current = result.current + 1;
          }}
          onClearUpcoming={() => {
            if (currentIndexRef.current < 0) return;
            ++waveLoadSeqRef.current; setWaveLoading(false); setWaveModeActive(false);
            const last = currentIndexRef.current;
            applyQueueEdit(queueRef.current.slice(0, last + 1), last, i => i <= last ? i : null);
            showToast(t('library.toastWaveQueueCleared'));
          }}
          onLike={handleToggleLikeSync} onRepost={handleToggleRepostSync} onDislike={handleDislikeWaveTrack}
          onPlaylist={openPlaylistPicker} onArtist={openArtistProfile} onLyrics={openLyricsForTrack}
          onOpenTrack={openTrack}
          onClose={() => setShowQueue(false)}
          onStartWave={handleStartOrToggleWave}
        />
      </div>

      {/* Bottom Persistent Player */}
      <ErrorBoundary label={t('player.playerErrorBoundary')} fallback={<div className="h-16 flex items-center justify-center border-t border-white/10 text-[11px] text-[color:var(--text-muted)]">{t('player.playerUnavailableFallback')}</div>}>
      <PlayerBar
        track={currentTrack}
        waveform={waveform}
        isPlaying={isPlaying}
        isLoadingStream={isLoadingStream}
        currentMs={currentMs}
        durationMs={durationMs}
        bufferedRatio={bufferedRatio}
        volume={volume}
        shuffle={shuffle}
        repeat={repeat}
        isLiked={currentTrack ? likedSet.has(currentTrack.id) : false}
        isReposted={currentTrack ? repostedSet.has(currentTrack.id) : false}
        queueCount={queue.length}
        showQueue={showQueue}
        accentColor={effectiveAccent}
        waveformStyle={uiCustomization.waveformStyle}
        onTogglePlay={handleTogglePlay}
        onNext={handleNext}
        onPrev={handlePrev}
        onSeek={(ms) => {
          audioRef.current?.seek(ms);
          setCurrentMsNow(ms);
        }}
        onVolumeChange={handleVolumeChange}
        onToggleMute={() => handleToggleMute(volume)}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onCycleRepeat={() =>
          setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
        }
        onDislike={() => currentTrack && handleDislikeWaveTrack(currentTrack)}
        onToggleLike={() => currentTrack && void handleToggleLike(currentTrack)}
        onToggleRepost={() => currentTrack && void handleToggleRepost(currentTrack)}
        onAddToPlaylist={() => currentTrack && openPlaylistPicker(currentTrack)}
        onOpenArtist={openArtistProfile}
        onOpenTrack={openTrack}
        onToggleQueue={() => setShowQueue((q) => !q)}
        onOpenNowPlaying={() => currentTrack && setNowPlayingOpen(true)}
        onEnterMiniPlayer={() => void handleEnterMiniPlayer()}
        onOpenLyrics={() => currentTrack && openLyricsForTrack(currentTrack)}
        onStartMyWave={handleStartOrToggleWave}
        sleepSetting={sleepSetting}
        sleepRemainingMs={sleepDeadline !== null ? Math.max(0, sleepDeadline - sleepNow) : null}
        onSetSleepTimer={applySleepSetting}
      />
      </ErrorBoundary>

      {/* Fullscreen Now Playing Overlay */}
      {nowPlayingOpen && currentTrack && (
        <ErrorBoundary label={t('player.fullscreenPlayerErrorBoundary')}>
<Suspense fallback={LAZY_SCREEN_FALLBACK}>
<ImmersiveNowPlaying
          track={currentTrack}
          waveform={waveform}
          isPlaying={isPlaying}
          currentMs={currentMs}
          durationMs={durationMs}
          bufferedRatio={bufferedRatio}
          volume={volume}
          shuffle={shuffle}
          repeat={repeat}
          isLiked={likedSet.has(currentTrack.id)}
          isReposted={repostedSet.has(currentTrack.id)}
          accentColor={effectiveAccent}
          waveformStyle={uiCustomization.waveformStyle}
          playerBackground={uiCustomization.playerBackground}
          playerBackgroundDim={uiCustomization.playerBackgroundDim}
          lyrics={lyricsData}
          lyricsLoading={lyricsLoading}
          showLyrics={lyricsPanelEnabled}
          onClose={() => setNowPlayingOpen(false)}
          onTogglePlay={handleTogglePlay}
          onNext={handleNext}
          onPrev={handlePrev}
          onSeek={(ms) => {
            audioRef.current?.seek(ms);
            setCurrentMsNow(ms);
          }}
          onVolumeChange={handleVolumeChange}
          onToggleShuffle={() => setShuffle((s) => !s)}
          onCycleRepeat={() =>
            setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
          }
          onDislike={() => handleDislikeWaveTrack(currentTrack)}
          onToggleLike={() => void handleToggleLike(currentTrack)}
          onToggleRepost={() => void handleToggleRepost(currentTrack)}
          onAddToPlaylist={() => openPlaylistPicker(currentTrack)}
          onAddToQueue={() => handleAddToQueue(currentTrack)}
          onOpenArtist={(id) => { setNowPlayingOpen(false); openArtistProfile(id); }}
          onOpenTrack={(track) => { setNowPlayingOpen(false); openTrack(track); }}
        />
</Suspense>
        </ErrorBoundary>
      )}

      {/* Lyrics / Track Description Modal */}
      {lyricsModalOpen && (
      <Suspense fallback={null}>
      <LyricsModal
        open={lyricsModalOpen}
        track={lyricsTrack}
        lyrics={lyricsData}
        loading={lyricsLoading}
        isCurrentTrack={Boolean(currentTrack && lyricsTrack && currentTrack.id === lyricsTrack.id)}
        currentMs={currentMs}
        accentColor={effectiveAccent}
        onSeek={(ms) => {
          audioRef.current?.seek(ms);
          setCurrentMsNow(ms);
        }}
        onClose={() => setLyricsModalOpen(false)}
        onOpenArtist={openArtistProfile}
        onOpenTrack={openTrack}
      />
      </Suspense>
      )}

      <CommentsModal bridge={dataBridge} onOpenUser={openArtistProfile} onOpenTrack={openTrack} />
      {/* «Отправить трек в личные сообщения» */}
      {trackToSend && (
        <Suspense fallback={null}>
        <SendTrackModal
          track={trackToSend}
          conversations={conversations}
          myUserId={authState.user?.id}
          sending={sendingMessage}
          error={trackSendError}
          onClose={() => setTrackToSend(null)}
          onSend={handleSendTrackToMessage}
          onSearchUsers={handleSearchUsersForMessenger}
        />
        </Suspense>
      )}

      {/* Playlist Picker Modal */}
      {playlistPickerOpen && (
      <Suspense fallback={null}>
      <PlaylistPickerModal
        open={playlistPickerOpen}
        track={playlistPickerTrack}
        myUserId={authState.user?.id}
        playlists={playlists}
        onClose={() => setPlaylistPickerOpen(false)}
        onAddTrack={handleAddTrackToPlaylist}
        onRemoveTrack={handleRemoveTrackFromPlaylist}
        onCreatePlaylist={handleCreatePlaylist}
      />
      </Suspense>
      )}

      {/* Встроенная проверка DataDome: нативная поверхность ровно в «дырке» карточки.
          Пока поверх открыто другое окно или тост — поверхность скрыта (suppressed). */}
      <VerifyCard
        open={verifyOpen}
        phase={verifyPhase}
        uiScale={uiScale}
        suppressed={networkModalOpen || authModalOpen || sessionExpiredOpen || toast !== null || miniPlayer}
        onCancel={handleVerifyCancel}
        onRefresh={handleVerifyRefresh}
        onChangeProxy={() => setNetworkModalOpen(true)}
      />

      {/* Quick Network Modal */}
      {settings && networkModalOpen && (
        <Suspense fallback={null}>
        <NetworkModal
          open={networkModalOpen}
          settings={settings}
          connectionStatus={connectionStatus}
          onClose={() => setNetworkModalOpen(false)}
          onSaveAndApply={handleSaveSettings}
          onRunDiagnostics={runDiagnostics}
          onImportFromUrl={(urlOrText) => realBridge.importProxyFromUrl(urlOrText)}
        />
        </Suspense>
      )}

      {profileTextEditorUser && <Suspense fallback={null}><ProfileTextEditor
        user={profileTextEditorUser}
        onClose={() => setProfileTextEditorUser(null)}
        onSave={async (userId, fields) => {
          const user = await realBridge.updateProfile(userId, fields);
          setAuthState(prev => prev.user?.id === user.id ? { ...prev, user } : prev);
          profileCacheRef.current.delete(user.id);
          setProfileData(prev => prev?.user.id === user.id ? { ...prev, user: { ...prev.user, ...user } } : prev);
          showToast(t('profile.toastProfileChangesConfirmed'));
        }}
      /></Suspense>}

      {profileImageEditorOpen && <Suspense fallback={null}><ProfileImageEditor
        accountName={authState.user ? `@${authState.user.permalink || authState.user.username} · ID ${authState.user.id}` : ''}
        onClose={() => setProfileImageEditorOpen(false)}
        onUpload={async (kind, dataUrl) => {
          const user = await realBridge.uploadProfileImage(kind, dataUrl);
          setAuthState(prev => ({ ...prev, user }));
          profileCacheRef.current.delete(user.id);
          await loadProfile(user.id, true);
          showToast(t('profile.toastProfileImageConfirmed'));
        }}
      /></Suspense>}

      {/* «Что нового» один раз после обновления */}
      {whatsNewOpen && (() => {
        const view = whatsNewView;
        const releaseDateLabel = (() => {
          if (!view?.date) return null;
          const parsed = new Date(view.date);
          if (Number.isNaN(parsed.getTime())) return null;
          return formatDate(parsed, { day: 'numeric', month: 'long', year: 'numeric' });
        })();
        const openReleasePage = () => {
          if (view?.releaseUrl) window.open(view.releaseUrl, '_blank', 'noopener,noreferrer');
        };
        const renderEntryBlock = (entry: NonNullable<WhatsNewView['entry']>, keyPrefix: string, showVersionTag: boolean) => (
          <div key={`${keyPrefix}-${entry.version}`} className="space-y-4">
            {showVersionTag && (
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--text-muted)]">v{entry.version}</p>
            )}
            <p className="text-[13px] leading-snug font-semibold text-white">{entry.headline}</p>
            {entry.sections.map((section) => (
              <section key={section.title}>
                <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--text-muted)] mb-1.5">{section.title}</h3>
                <ul className="space-y-1.5">
                  {section.items.map((item) => (
                    <li key={item.slice(0, 48)} className="flex gap-2 text-xs leading-relaxed text-zinc-200">
                      <span className="mt-[5px] w-1 h-1 rounded-full bg-[var(--wc-accent)] shrink-0" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        );
        const renderInline = (segments: Array<{ text: string; bold: boolean }>, keyPrefix: string) =>
          segments.map((segment, index) =>
            segment.bold ? (
              <strong key={`${keyPrefix}-${index}`} className="font-semibold text-white">{segment.text}</strong>
            ) : (
              <React.Fragment key={`${keyPrefix}-${index}`}>{segment.text}</React.Fragment>
            )
          );
        const renderNotesBlock = (block: NotesBlock, index: number) => {
          if (block.type === 'list') {
            return (
              <ul key={`notes-list-${index}`} className="space-y-1.5">
                {block.items.map((item, itemIndex) => (
                  <li key={`notes-list-${index}-${itemIndex}`} className="flex gap-2 text-xs leading-relaxed text-zinc-200">
                    <span className="mt-[5px] w-1 h-1 rounded-full bg-[var(--wc-accent)] shrink-0" aria-hidden="true" />
                    <span>{renderInline(item, `notes-list-${index}-${itemIndex}`)}</span>
                  </li>
                ))}
              </ul>
            );
          }
          return (
            <p key={`notes-p-${index}`} className="text-xs leading-relaxed text-zinc-200">
              {renderInline(block.segments, `notes-p-${index}`)}
            </p>
          );
        };
        return (
        <div className="app-backdrop fixed inset-0 z-[215] bg-black/70 wc-glass flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={t('common.whatsNewShort')} onClick={() => setWhatsNewOpen(false)}>
          <div className="w-full max-w-md rounded-3xl border border-white/12 bg-[var(--bg-elevated)] shadow-2xl overflow-hidden" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-white/[0.07]">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] border border-[color-mix(in_srgb,var(--wc-accent)_40%,transparent)] flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-amber-300" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">{t('common.whatsNewTitle', { version: view?.version ?? appVersion })}</h2>
                  <p className="text-[11px] text-zinc-400">
                    {releaseDateLabel ? t('common.releaseDate', { date: releaseDateLabel }) : t('common.updateInstalled')}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setWhatsNewOpen(false)} aria-label={t('common.close')} className="p-2 rounded-lg text-[color:var(--text-muted)] hover:text-white hover:bg-white/5 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-6 py-5 max-h-96 overflow-y-auto" role="region" aria-label={t('common.whatsNewNotesLabel')} tabIndex={0}>
              {view?.mode === 'entry' && view.entry ? (
                renderEntryBlock(view.entry, 'current', false)
              ) : view?.mode === 'notes' && view.notes ? (
                <div className="space-y-3">
                  {parseReleaseNotes(view.notes).map(renderNotesBlock)}
                  <p className="text-[10px] leading-snug text-[color:var(--text-muted)] pt-1">{t('common.whatsNewGithubNote')}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs leading-relaxed text-zinc-200">{t('common.whatsNewVersionInstalled', { version: view?.version ?? appVersion })}</p>
                  <p className="text-xs leading-relaxed text-[color:var(--text-muted)]">{t('common.whatsNewGithubDescription')}</p>
                </div>
              )}
              {view && view.previousEntries.length > 0 && (
                <div className="mt-4 pt-4 border-t border-white/[0.07] space-y-4">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--text-muted)]">{t('common.whatsNewEarlierReleases')}</p>
                  {view.previousEntries.map((entry) => (
                    <div key={entry.version} className="pl-3 border-l border-white/[0.08]">
                      {renderEntryBlock(entry, 'earlier', true)}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 px-6 pb-5">
              {view && (
                <button type="button" onClick={openReleasePage} className="h-9 px-3 rounded-xl border border-white/10 hover:border-white/20 text-[11px] font-medium text-zinc-300 hover:text-white cursor-pointer">
                  {view.mode === 'minimal' ? t('common.whatsNewOpenGithubDescription') : t('common.whatsNewOpenReleasePage')}
                </button>
              )}
              <button type="button" onClick={() => setWhatsNewOpen(false)} style={{ backgroundColor: 'var(--wc-accent,#ff5500)', color: onAccentColor(effectiveAccent) }} className="h-9 px-4 rounded-xl hover:brightness-110 text-xs font-semibold cursor-pointer">{t('common.gotIt')}</button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* First-launch onboarding (3 шага) */}
      {onboardingOpen && (
      <Suspense fallback={null}>
      <OnboardingWizard
        open={onboardingOpen}
        isElectron={realBridge.isElectron}
        authState={authState}
        hasLikes={displayLikesCount > 0}
        onOpenLoginWindow={async () => {
          const next = await realBridge.openLoginWindow();
          setAuthState(next);
        }}
        onRunDiagnostics={runDiagnostics}
        onImportProxy={(urlOrText) => realBridge.importProxyFromUrl(urlOrText)}
        onApplyProxyProfiles={applyOnboardingProxyProfiles}
        onFinish={completeOnboarding}
      />
      </Suspense>
      )}

      {/* Auth Modal */}
      {authModalOpen && (
      <Suspense fallback={null}>
      <AuthModal
        open={authModalOpen}
        isElectron={realBridge.isElectron}
        authState={authState}
        onClose={() => setAuthModalOpen(false)}
        onOpenLoginWindow={async (provider) => {
          const next = await realBridge.openLoginWindow(provider);
          setAuthState(next);
          showToast(t('common.toastSignedInAs', { name: next.user?.username || t('common.soundCloudUserFallback') }));
        }}
        onLoginWithToken={async (token) => {
          const next = await realBridge.loginWithToken(token);
          setAuthState(next);
          showToast(t('common.toastTokenConnected', { name: next.user?.username || 'SoundCloud' }));
        }}
        onLogout={async () => {
          clearPlayerState(localStorage);
          const next = await realBridge.logout();
          setAuthState(next);
          setFeedItems([]);
          setLikesItems([]);
          setHistoryItems([]);
          setNotificationsItems([]);
          setPlaylists([]);
          setProfileData(null);
          setRecommendations(null);
          showToast(t('common.toastSignedOut'));
        }}
        onToggleDemoMode={async (enabled) => {
          const next = await realBridge.enterDemoMode(enabled);
          setAuthState(next);
          showToast(enabled ? t('common.toastDemoModeEnabled') : t('common.toastDemoModeDisabled'));
        }}
        onOpenNetwork={() => navigateTo({ type: 'settings' })}
        onRunDiagnostics={runDiagnostics}
      />
      </Suspense>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-28 right-5 z-[350] px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xl wc-glass wc-anim-toast transition ${
            toast.tone === 'error'
              ? 'bg-[color-mix(in_srgb,var(--wc-danger)_16%,#16090c)] border-[color-mix(in_srgb,var(--wc-danger)_40%,transparent)] text-[color-mix(in_srgb,var(--wc-danger)_75%,white)]'
              : 'bg-zinc-900/95 border-white/15 text-zinc-100'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
    </TrackMenuProvider>
    </LogoAccentContext.Provider>
  );
};
