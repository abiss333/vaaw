import {
  createDefaultUiCustomization,
  normalizeUiCustomization,
} from '../../shared/customization';
import { normalizeCrossfadeSec } from '../../shared/crossfade';
import { normalizeEqualizerSettings } from '../../shared/equalizer';
import { inspectProxyProfileInput, parseMultipleProxyLinks } from '../../shared/proxyParser';
import { matchesBilingualQuery, stripSearchHashtags } from '../../shared/translit';
import { attachmentFromTrack, normalizeTrackPermalink, withParsedTrackAttachment } from '../../shared/messageTrack';
import { version as appVersion } from '../../../package.json';
import type { UpdateStatus } from '../../shared/update';
import type {
  AppSettings,
  ConnectionStatus,
  ImportProxyUrlResult,
  NetworkDiagnostics,
  ScAuthState,
  ScConversation,
  ScLikedTrackEntry,
  ScMessage,
  ScNotificationFilter,
  ScPlayHistoryEntry,
  ScPlaylist,
  ScTrack,
  ScUserProfileData,
  DriftuneBridge,
} from '../../shared/types';
import {
  createDemoConversations,
  createDemoFollowers,
  createDemoFollowings,
  createDemoMessagesMap,
  createDemoNotifications,
  createDemoRecommendations,
  createDemoWave,
  createInitialDemoHistory,
  createInitialDemoLikes,
  createInitialDemoStream,
  DEMO_PLAYLISTS,
  DEMO_SYSTEM_PLAYLISTS,
  DEMO_TRACKS,
  DEMO_USER,
  DEMO_USERS,
  generateDemoWaveform,
  INITIAL_DEMO_FOLLOWING_IDS,
  INITIAL_DEMO_LIKED_IDS,
  INITIAL_DEMO_REPOSTED_IDS,
  resolveDemoUser,
} from './demoData';
import { normalizeProxyProfileNames } from '../../shared/proxyProfiles';
import { t } from '../../i18n';

declare global {
  interface Window {
    driftune?: DriftuneBridge;
  }
}

const DEFAULT_BROWSER_SETTINGS: AppSettings = {
  activeProfileId: 'singbox-vless',
  profiles: [
    {
      id: 'singbox-vless',
      name: t('network.defaultProviderLinkName'),
      mode: 'singbox-uri',
      proxyUrl: '',
      uri: 'vless://11111111-2222-3333-4444-555555555555@nl-edge.example.com:443?type=tcp&security=reality&pbk=demoPublicKeyValue123456&fp=chrome&sni=www.cloudflare.com&sid=8a2f&flow=xtls-rprx-vision#NL-Reality-Demo',
      localPort: 17890,
    },
    {
      id: 'local-socks',
      name: t('network.localSocksProfileName'),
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

const STORAGE_KEY = 'driftune_browser_settings_v1';

export function createBrowserDemoBridge(): DriftuneBridge {
  let settings: AppSettings = DEFAULT_BROWSER_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      settings = {
        ...DEFAULT_BROWSER_SETTINGS,
        ...parsed,
        ui: normalizeUiCustomization(parsed.ui),
        crossfadeSec: normalizeCrossfadeSec(parsed.crossfadeSec),
        equalizer: normalizeEqualizerSettings(parsed.equalizer),
      };
    }
  } catch {
    // ignore storage errors
  }

  let likedIds = [...INITIAL_DEMO_LIKED_IDS];
  let repostedIds = [...INITIAL_DEMO_REPOSTED_IDS];
  let followingIds = [...INITIAL_DEMO_FOLLOWING_IDS];
  let likesEntries: ScLikedTrackEntry[] = createInitialDemoLikes();
  const DEMO_HISTORY_STORAGE_KEY = 'driftune_demo_history_v1';
  let historyEntries: ScPlayHistoryEntry[] = (() => {
    try {
      const raw = localStorage.getItem(DEMO_HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return createInitialDemoHistory();
  })();
  let demoPlaylists: ScPlaylist[] = DEMO_PLAYLISTS.map((p) => ({
    ...p,
    tracks: [...(p.tracks || [])],
  }));
  const streamEntries = createInitialDemoStream();
  const demoNotifications = createDemoNotifications();
  const demoMessagesMap: Record<number, ScMessage[]> = createDemoMessagesMap();
  let demoConversations: ScConversation[] = createDemoConversations(demoMessagesMap);
  let demoEnabled = true;

  const statusListeners = new Set<(s: ConnectionStatus) => void>();

  const buildStatus = (): ConnectionStatus => {
    const profile =
      settings.profiles.find((p) => p.id === settings.activeProfileId) || settings.profiles[0];
    const parsed = inspectProxyProfileInput(profile);
    return {
      state: parsed.valid ? 'connected' : 'error',
      activeMode: profile.mode,
      activeProfileName: profile.name,
      localEndpoint:
        profile.mode === 'singbox-uri'
          ? `127.0.0.1:${profile.localPort}`
          : profile.mode === 'proxy'
            ? profile.proxyUrl
            : undefined,
      singBoxAvailable: true,
      singBoxVersion: '1.14.6 (Web Preview)',
      lastError: parsed.valid ? undefined : parsed.error,
      logs: [
        `[${new Date().toLocaleTimeString()}] Preview mode active`,
        `[${new Date().toLocaleTimeString()}] Profile: ${profile.name} (${profile.mode})`,
      ],
    };
  };

  let currentStatus = buildStatus();

  const emitStatus = () => {
    currentStatus = buildStatus();
    for (const cb of statusListeners) cb(currentStatus);
  };

  return {
    isElectron: false,
    isTestBuild: false,

    windowControl: async () => undefined,
    setMiniPlayerMode: async () => undefined,
    setAlwaysOnTop: async () => undefined,
    getWindowBounds: async () => null,
    resizeMiniWindow: async () => undefined,
    getWindowMaximized: async () => false,
    onWindowMaximizedChange: () => () => undefined,
    onTrayPlayerCommand: () => () => undefined,
    onNavCommand: () => () => undefined,

    getSettings: async () => settings,
    getShortcutRegistrationStatus: async () => ({
      toggle: 'ok',
      next: 'ok',
      previous: 'ok',
      stop: 'ok',
    }),
    saveSettings: async (next) => {
      settings = { ...next, equalizer: normalizeEqualizerSettings(next.equalizer), profiles: normalizeProxyProfileNames(next.profiles) };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      emitStatus();
      return settings;
    },
    saveVolume: async (volume) => {
      settings = { ...settings, volume: Math.max(0, Math.min(1, volume)) };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      } catch {
        // ignore
      }
    },

    getConnectionStatus: async () => currentStatus,
    applyNetworkProfile: async (profileId) => {
      if (profileId) {
        settings = { ...settings, activeProfileId: profileId };
      }
      emitStatus();
      return currentStatus;
    },

    runDiagnostics: async (): Promise<NetworkDiagnostics> => {
      const profile =
        settings.profiles.find((p) => p.id === settings.activeProfileId) || settings.profiles[0];
      const parsed = inspectProxyProfileInput(profile);
      await new Promise((r) => setTimeout(r, 450));
      const diag: NetworkDiagnostics = {
        proxyReachable: parsed.valid,
        webReachable: parsed.valid,
        apiReachable: parsed.valid,
        cdnReachable: parsed.valid,
        clientIdValid: parsed.valid,
        latencyMs: parsed.valid ? 58 : undefined,
        error: parsed.valid ? undefined : parsed.error,
        checkedAt: Date.now(),
      };
      currentStatus = { ...currentStatus, diagnostics: diag };
      for (const cb of statusListeners) cb(currentStatus);
      return diag;
    },

    importProxyFromUrl: async (urlOrText: string): Promise<ImportProxyUrlResult> => {
      const trimmed = urlOrText.trim();
      if (!trimmed) throw new Error(t('main.bridgeImportEmpty'));
      if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
        try {
          const res = await fetch(trimmed);
          const text = await res.text();
          const parsed = parseMultipleProxyLinks(text, 17890, trimmed);
          if (parsed.length > 0) {
            return { profiles: parsed, importedCount: parsed.length, sourceType: 'subscription' };
          }
        } catch {
          throw new Error(
            t('main.bridgeImportCorsNote')
          );
        }
      }
      const profiles = parseMultipleProxyLinks(trimmed, 17890);
      if (profiles.length === 0) {
        throw new Error(t('main.bridgeImportNoValidLinks'));
      }
      return { profiles, importedCount: profiles.length, sourceType: 'uri' };
    },

    onConnectionStatusChange: (cb) => {
      statusListeners.add(cb);
      return () => statusListeners.delete(cb);
    },
    reportOsNetworkChange: () => undefined,

    onAuthStateChange: () => () => undefined,
    getAuthState: async (): Promise<ScAuthState> => ({
      isAuthenticated: false,
      isDemoMode: demoEnabled,
      user: demoEnabled ? DEMO_USER : null,
      hasClientId: true,
      likedTrackIds: likedIds,
      repostedTrackIds: repostedIds,
      followingUserIds: followingIds,
    }),

    openLoginWindow: async () => {
      throw new Error(
        t('main.bridgeLoginWindowDesktopOnly')
      );
    },

    loginWithToken: async () => {
      throw new Error(
        t('main.bridgeTokenDesktopOnly')
      );
    },

    logout: async () => {
      demoEnabled = false;
      return {
        isAuthenticated: false,
        isDemoMode: false,
        user: null,
        hasClientId: true,
        likedTrackIds: [],
        repostedTrackIds: [],
        followingUserIds: [],
      };
    },

    enterDemoMode: async (enabled) => {
      demoEnabled = enabled;
      return {
        isAuthenticated: false,
        isDemoMode: enabled,
        user: enabled ? DEMO_USER : null,
        hasClientId: true,
        likedTrackIds: likedIds,
        repostedTrackIds: repostedIds,
        followingUserIds: followingIds,
      };
    },

    getTrackLikes: async () => ({
      items: likesEntries,
      nextHref: null,
    }),

    getPlayHistory: async () => ({
      items: historyEntries,
      nextHref: null,
    }),

    recordPlayHistory: async (track: ScTrack) => {
      historyEntries = [
        { played_at: Date.now(), track_id: track.id, track },
        ...historyEntries.filter((h) => h.track_id !== track.id),
      ].slice(0, 100);
      try {
        localStorage.setItem(DEMO_HISTORY_STORAGE_KEY, JSON.stringify(historyEntries));
      } catch {
        // ignore
      }
    },

    getStreamFeed: async () => ({
      items: streamEntries,
      nextHref: null,
    }),

    getRecommendations: async (genre, seedTrack) => createDemoRecommendations(genre, seedTrack),

    getMyWave: async (params) => createDemoWave(params),

    getMyPlaylists: async () => demoPlaylists,
    getPlaylistDetails: async (playlistKey) => {
      const found = [...demoPlaylists, ...DEMO_SYSTEM_PLAYLISTS].find(
        (p) => String(p.id) === String(playlistKey)
      );
      if (!found) throw new Error(t('main.bridgePlaylistNotFound'));
      return found;
    },

    getSearchSuggestions: async (query) => {
      const clean = stripSearchHashtags(query);
      if (!clean) return { tracks: [], albums: [], playlists: [], users: [] };
      const tracks = DEMO_TRACKS.filter(
        (t) =>
          matchesBilingualQuery(t.title, clean) ||
          matchesBilingualQuery(t.user.username, clean) ||
          matchesBilingualQuery(t.genre || '', clean)
      );
      const allPlaylists = demoPlaylists.filter(
        (p) =>
          matchesBilingualQuery(p.title, clean) ||
          matchesBilingualQuery(p.user.username, clean)
      );
      const albums = allPlaylists.filter((p) => Boolean(p.is_album));
      const playlists = allPlaylists.filter((p) => !p.is_album);
      const users = DEMO_USERS.filter((u) => matchesBilingualQuery(u.username, clean));
      return { users, tracks, albums, playlists };
    },

    searchAll: async (query) => {
      const clean = stripSearchHashtags(query);
      if (!clean) return { tracks: [], albums: [], playlists: [], users: [] };
      const tracks = DEMO_TRACKS.filter(
        (t) =>
          matchesBilingualQuery(t.title, clean) ||
          matchesBilingualQuery(t.user.username, clean) ||
          matchesBilingualQuery(t.genre || '', clean)
      );
      const allPlaylists = demoPlaylists.filter(
        (p) =>
          matchesBilingualQuery(p.title, clean) ||
          matchesBilingualQuery(p.user.username, clean)
      );
      const albums = allPlaylists.filter((p) => Boolean(p.is_album));
      const playlists = allPlaylists.filter((p) => !p.is_album);
      const users = DEMO_USERS.filter((u) => matchesBilingualQuery(u.username, clean));
      return { users, tracks, albums, playlists };
    },

    toggleLikeTrack: async (trackId, like) => {
      const set = new Set(likedIds);
      if (like) {
        set.add(trackId);
        const found = DEMO_TRACKS.find((t) => t.id === trackId);
        if (found && !likesEntries.some((l) => l.track.id === trackId)) {
          likesEntries = [
            { created_at: new Date().toISOString(), kind: 'like', track: found },
            ...likesEntries,
          ];
        }
      } else {
        set.delete(trackId);
        likesEntries = likesEntries.filter((l) => l.track.id !== trackId);
      }
      likedIds = Array.from(set);
      return { liked: like, likedTrackIds: likedIds };
    },

    toggleRepostTrack: async (trackId, repost) => {
      const set = new Set(repostedIds);
      if (repost) set.add(trackId);
      else set.delete(trackId);
      repostedIds = Array.from(set);
      return { reposted: repost, repostedTrackIds: repostedIds };
    },

    toggleFollowUser: async (targetUserId, follow) => {
      const set = new Set(followingIds);
      if (follow) set.add(targetUserId);
      else set.delete(targetUserId);
      followingIds = Array.from(set);
      return { following: follow, followingUserIds: followingIds };
    },

    addTrackToPlaylist: async (playlistId, trackId) => {
      const track = DEMO_TRACKS.find((t) => t.id === trackId);
      let updated: ScPlaylist | null = null;
      demoPlaylists = demoPlaylists.map((pl) => {
        if (Number(pl.id) !== playlistId) return pl;
        const tracks = [...(pl.tracks || [])];
        if (track && !tracks.some((t) => t.id === trackId)) {
          tracks.push(track);
        }
        updated = {
          ...pl,
          tracks,
          track_count: tracks.length,
          duration: tracks.reduce((s, t) => s + t.duration, 0),
        };
        return updated;
      });
      if (!updated) throw new Error(t('main.bridgePlaylistNotFound'));
      return updated;
    },

    removeTrackFromPlaylist: async (playlistId, trackId) => {
      let updated: ScPlaylist | null = null;
      demoPlaylists = demoPlaylists.map((pl) => {
        if (Number(pl.id) !== playlistId) return pl;
        const tracks = (pl.tracks || []).filter((t) => t.id !== trackId);
        updated = {
          ...pl,
          tracks,
          track_count: tracks.length,
          duration: tracks.reduce((s, t) => s + t.duration, 0),
        };
        return updated;
      });
      if (!updated) throw new Error(t('main.bridgePlaylistNotFound'));
      return updated;
    },

    createPlaylist: async (title, isPublic = true, initialTrackId) => {
      const track = initialTrackId ? DEMO_TRACKS.find((t) => t.id === initialTrackId) : undefined;
      const tracks = track ? [track] : [];
      const created: ScPlaylist = {
        id: Date.now(),
        title: title.trim(),
        permalink_url: 'https://soundcloud.com',
        artwork_url: track?.artwork_url || DEMO_USER.avatar_url,
        duration: tracks.reduce((s, t) => s + t.duration, 0),
        track_count: tracks.length,
        sharing: isPublic ? 'public' : 'private',
        user: { id: DEMO_USER.id, username: DEMO_USER.username },
        tracks,
      };
      demoPlaylists = [created, ...demoPlaylists];
      return created;
    },

    getUserProfile: async (userId): Promise<ScUserProfileData> => {
      const user = resolveDemoUser(userId);
      const isMe = userId === DEMO_USER.id;
      const tracks = isMe ? DEMO_TRACKS.slice(0, 4) : DEMO_TRACKS.filter((t) => t.user.id === userId);
      const resolvedTracks = tracks.length > 0 ? tracks : DEMO_TRACKS.slice(0, 3);
      return {
        user,
        tracks: { items: resolvedTracks, nextHref: null },
        playlists: isMe ? demoPlaylists : [],
        likes: {
          items: isMe
            ? likesEntries
            : DEMO_TRACKS.slice(2, 6).map((track, idx) => ({
                created_at: new Date(Date.now() - idx * 3600000).toISOString(),
                kind: 'like',
                track,
              })),
          nextHref: null,
        },
        reposts: {
          items: isMe
            ? DEMO_TRACKS.filter((t) => repostedIds.includes(t.id)).map((track, i) => ({
                uuid: `rep-${i}`,
                type: 'track-repost',
                created_at: new Date().toISOString(),
                track,
              }))
            : streamEntries.filter((s) => s.type === 'track-repost'),
          nextHref: null,
        },
      };
    },

    getUserTracks: async () => ({ items: [], nextHref: null }),
    getUserLikes: async () => ({ items: [], nextHref: null }),
    getUserReposts: async () => ({ items: [], nextHref: null }),
    getUserFollowers: async (userId, cursor, limit = 24) => {
      const clampedLimit = Math.max(1, Math.min(100, Math.round(limit || 24)));
      const all = createDemoFollowers(userId, 128);
      const offsetMatch = typeof cursor === 'string' ? cursor.match(/offset=(\d+)/) : null;
      const offset = offsetMatch ? Number(offsetMatch[1]) : 0;
      const slice = all.slice(offset, offset + clampedLimit);
      const nextOffset = offset + slice.length;
      return {
        items: slice,
        nextHref: nextOffset < all.length ? `demo://followers?offset=${nextOffset}` : null,
      };
    },

    getUserFollowings: async (userId, cursor, limit = 24) => {
      const clampedLimit = Math.max(1, Math.min(100, Math.round(limit || 24)));
      const all = createDemoFollowings(userId, 64);
      const offsetMatch = typeof cursor === 'string' ? cursor.match(/offset=(\d+)/) : null;
      const offset = offsetMatch ? Number(offsetMatch[1]) : 0;
      const slice = all.slice(offset, offset + clampedLimit);
      const nextOffset = offset + slice.length;
      return {
        items: slice,
        nextHref: nextOffset < all.length ? `demo://followings?offset=${nextOffset}` : null,
      };
    },
    getNotifications: async (_cursor?: string | null, filter: ScNotificationFilter = 'all') => {
      const items =
        filter === 'all'
          ? demoNotifications
          : demoNotifications.filter((n) => {
              if (filter === 'likes') return n.type.includes('like');
              if (filter === 'reposts') return n.type.includes('repost');
              if (filter === 'follows') {
                return n.type.includes('follow') || n.type.includes('affiliation');
              }
              if (filter === 'comments') return n.type.includes('comment') || n.type.includes('mention');
              return true;
            });
      return { items, nextHref: null };
    },

    getConversations: async () => ({
      items: [...demoConversations].sort(
        (a, b) =>
          new Date(b.last_message?.sent_at || 0).getTime() -
          new Date(a.last_message?.sent_at || 0).getTime()
      ),
      nextHref: null,
    }),

    getUnreadConversationsCount: async () => demoConversations.filter((c) => !c.read).length,

    getConversationMessages: async (otherUserId: number) => ({
      items: [...(demoMessagesMap[otherUserId] || [])].map(withParsedTrackAttachment),
      nextHref: null,
    }),

    sendMessage: async (otherUserId: number, contents: string, track?: ScTrack | null) => {
      const trimmed = contents.trim();
      const other = resolveDemoUser(otherUserId);
      const convId = `${DEMO_USER.id}:${otherUserId}`;
      const newMsg: ScMessage = withParsedTrackAttachment({
        id: `m-${otherUserId}-${Date.now()}`,
        conversation_id: convId,
        sender: DEMO_USER,
        content: trimmed,
        sent_at: new Date().toISOString(),
        attachment: attachmentFromTrack(track ?? null) ?? undefined,
      });
      demoMessagesMap[otherUserId] = [...(demoMessagesMap[otherUserId] || []), newMsg];
      const existing = demoConversations.find((c) => Number(c.otherUser?.id) === Number(otherUserId));
      const updatedConv: ScConversation = {
        id: convId,
        read: true,
        users: [DEMO_USER, other],
        otherUser: other,
        last_message: newMsg,
        started_at: existing?.started_at || newMsg.sent_at,
      };
      demoConversations = [
        updatedConv,
        ...demoConversations.filter((c) => Number(c.otherUser?.id) !== Number(otherUserId)),
      ];
      return updatedConv;
    },

    resolveTrackPermalink: async (url: string) => {
      const normalized = normalizeTrackPermalink(url);
      if (!normalized) return null;
      const tail = normalized.split('/').pop() || '';
      const idMatch = /(\d+)$/.exec(tail);
      if (!idMatch) return null;
      const id = Number(idMatch[1]);
      const found = DEMO_TRACKS.find((tr) => tr.id === id);
      return found ? { ...found, permalink_url: normalized } : null;
    },

    markConversationRead: async (otherUserId: number, read = true) => {
      demoConversations = demoConversations.map((c) =>
        Number(c.otherUser?.id) === Number(otherUserId) ? { ...c, read } : c
      );
    },

    checkForUpdates: async (): Promise<UpdateStatus> => ({
      currentVersion: appVersion,
      latestVersion: null,
      updateAvailable: false,
      releaseUrl: 'https://github.com/abiss333/vaaw/releases',
      releaseName: null,
      assetUrl: null,
      assetName: null,
      assetSize: null,
      checkedAt: new Date().toISOString(),
      error: null,
      releaseNotes: null,
      releaseDate: null,
    }),
    getUpdateStatus: async (): Promise<UpdateStatus> => ({
      currentVersion: appVersion,
      latestVersion: null,
      updateAvailable: false,
      releaseUrl: 'https://github.com/abiss333/vaaw/releases',
      releaseName: null,
      assetUrl: null,
      assetName: null,
      assetSize: null,
      checkedAt: null,
      error: null,
      releaseNotes: null,
      releaseDate: null,
    }),
    copySupportReport: async (failureCategory?: string) => {
      if (typeof window !== 'undefined' && window.driftune?.copySupportReport) {
        return window.driftune.copySupportReport(failureCategory);
      }
      return { ok: false, error: t('main.bridgeDesktopOnlyApp') };
    },
    openUpdatePage: async () => {
      if (typeof window !== 'undefined') {
        window.open('https://github.com/abiss333/vaaw/releases', '_blank', 'noopener');
      }
    },
    onUpdateAvailable: () => () => undefined,
    onUpdateDownloading: () => () => undefined,
    onUpdateProgress: () => () => undefined,
    downloadUpdate: async (): Promise<'unsupported'> => 'unsupported',

    resolveTrackStream: async (track, options) => ({
      url: `demo://synth/${track.id}`,
      protocol: options?.preferredProtocol === 'hls' ? 'hls' : 'progressive',
      mimeType: 'audio/demo-synth',
      preset: 'demo',
      snipped: false,
    }),

    getWaveform: async (waveformUrl) => {
      const match = waveformUrl.match(/(\d+)/);
      const seed = match ? Number(match[1]) : 1001;
      return generateDemoWaveform(seed);
    },

    getTrackDetails: async (trackId: number) =>
      DEMO_TRACKS.find((track) => track.id === trackId) ?? null,
    getTrackComments: async () => ({ items: [], nextHref: null }),
    postTrackComment: async () => { throw new Error(t('main.bridgeCommentsRequireSignIn')); },
    updateDiscordPresence: async () => t('main.bridgeDesktopOnly'),
    notifyTrackChanged: async () => false,
    lastfmGetStatus: async () => ({ configured: false, connected: false, authPending: false }),
    lastfmConnect: async () => ({ configured: false, connected: false, authPending: false }),
    lastfmDisconnect: async () => ({ configured: false, connected: false, authPending: false }),
    lastfmNowPlaying: async () => false,
    lastfmScrobble: async () => false,
    uploadViewShow: async () => false,
    uploadViewSetBounds: async () => false,
    uploadViewSetVisible: async () => false,
    uploadViewNav: async () => false,
    uploadViewDestroy: async () => false,
    onUploadViewStateChange: () => () => undefined,
    openExternalUrl: async () => false,
    verifySetSurfaceRect: async () => false,
    verifyCancel: async () => false,
    verifyRefresh: async () => false,
    onVerifyStateChange: () => () => undefined,
    uploadProfileImage: async () => { throw new Error(t('main.bridgeProfileImageDesktopOnly')); },
    updateProfile: async () => { throw new Error(t('main.bridgeProfileEditRequiresSignIn')); },
    getTrackLyrics: async (track) => {
      const { analyzeTrackDescription } = await import('../../shared/lyrics');
      const analyzed = analyzeTrackDescription(track.description);
      if (analyzed.kind === 'lyrics' && analyzed.cleanedLyrics) {
        return {
          trackId: track.id,
          source: 'description',
          plainLyrics: analyzed.cleanedLyrics,
          description: analyzed.rawText || null,
          hasDescriptionLyrics: true,
        };
      }
      return {
        trackId: track.id,
        source: 'none',
        plainLyrics: null,
        description: analyzed.rawText || null,
        hasDescriptionLyrics: false,
      };
    },
  };
}

let singletonBridge: DriftuneBridge | null = null;

export function getBridge(): DriftuneBridge {
  if (singletonBridge) return singletonBridge;
  if (typeof window !== 'undefined' && window.driftune) {
    singletonBridge = window.driftune;
  } else {
    singletonBridge = createBrowserDemoBridge();
  }
  return singletonBridge;
}
