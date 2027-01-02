import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  ConnectionStatus,
  ScNotificationFilter,
  ScAuthState,
  ScTrack,
  StreamResolveOptions,
  DriftuneBridge,
} from '../shared/types';
import type { UpdateStatus } from '../shared/update';
import type { WaveGenerationParams } from '../shared/wave';

const isTestBuild = ipcRenderer.sendSync('app:isTestBuild') === true;

const bridge: DriftuneBridge = {
  isElectron: true,
  isTestBuild,

  windowControl: (action) => ipcRenderer.invoke('window:control', action),
  setLanguage: (language: string) => ipcRenderer.invoke('i18n:setLanguage', language),
  setMiniPlayerMode: (enabled: boolean) => ipcRenderer.invoke('window:setMiniMode', enabled),
  setAlwaysOnTop: (alwaysOnTop: boolean) => ipcRenderer.invoke('window:setAlwaysOnTop', alwaysOnTop),
  getWindowBounds: () => ipcRenderer.invoke('window:getBounds'),
  resizeMiniWindow: (bounds) => ipcRenderer.invoke('window:setMiniBounds', bounds),
  getWindowMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onWindowMaximizedChange: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, maximized: boolean) => cb(maximized);
    ipcRenderer.on('window:maximized', handler);
    return () => ipcRenderer.removeListener('window:maximized', handler);
  },
  onTrayPlayerCommand: (cb) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      cmd: 'toggle' | 'next' | 'prev' | 'stop'
    ) => cb(cmd);
    ipcRenderer.on('player:command', handler);
    return () => ipcRenderer.removeListener('player:command', handler);
  },
  onNavCommand: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, direction: 'back' | 'forward') =>
      cb(direction);
    ipcRenderer.on('nav:command', handler);
    return () => ipcRenderer.removeListener('nav:command', handler);
  },

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings: AppSettings) => ipcRenderer.invoke('settings:save', settings),
  saveVolume: (volume: number) => ipcRenderer.invoke('settings:saveVolume', volume),
  getShortcutRegistrationStatus: () => ipcRenderer.invoke('shortcuts:status'),
  getConnectionStatus: () => ipcRenderer.invoke('network:status'),
  applyNetworkProfile: (profileId?: string) => ipcRenderer.invoke('network:apply', profileId),
  runDiagnostics: () => ipcRenderer.invoke('network:diagnostics'),
  importProxyFromUrl: (urlOrText: string) => ipcRenderer.invoke('network:importUrl', urlOrText),
  onConnectionStatusChange: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, status: ConnectionStatus) => cb(status);
    ipcRenderer.on('network:statusChanged', handler);
    return () => ipcRenderer.removeListener('network:statusChanged', handler);
  },
  reportOsNetworkChange: (online: boolean) => ipcRenderer.send('network:osNetworkChange', Boolean(online)),

  onAuthStateChange: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, state: ScAuthState) => cb(state);
    ipcRenderer.on('auth:updated', handler);
    return () => ipcRenderer.removeListener('auth:updated', handler);
  },
  getAuthState: (refreshFromRemote?: boolean) =>
    ipcRenderer.invoke('auth:state', Boolean(refreshFromRemote)),
  openLoginWindow: (provider) => ipcRenderer.invoke('auth:loginWindow', provider),
  loginWithToken: (token: string) => ipcRenderer.invoke('auth:loginToken', token),
  logout: () => ipcRenderer.invoke('auth:logout'),
  enterDemoMode: (enabled: boolean) => ipcRenderer.invoke('auth:demoMode', enabled),

  getTrackLikes: (cursor) => ipcRenderer.invoke('sc:likes', cursor),
  getPlayHistory: (cursor) => ipcRenderer.invoke('sc:history', cursor),
  recordPlayHistory: (track: ScTrack) => ipcRenderer.invoke('sc:recordHistory', track),
  getStreamFeed: (cursor) => ipcRenderer.invoke('sc:stream', cursor),
  getRecommendations: (genre?: string, seedTrack?: ScTrack | null) =>
    ipcRenderer.invoke('sc:recommendations', genre, seedTrack),
  getMyWave: (params: WaveGenerationParams) => ipcRenderer.invoke('sc:wave', params),
  getMyPlaylists: () => ipcRenderer.invoke('sc:playlists'),
  getPlaylistDetails: (playlistKey: string | number) =>
    ipcRenderer.invoke('sc:playlistDetails', playlistKey),
  getSearchSuggestions: (query) => ipcRenderer.invoke('sc:suggest', query),
  searchAll: (query: string) => ipcRenderer.invoke('sc:search', query),
  toggleLikeTrack: (trackId: number, like: boolean) => ipcRenderer.invoke('sc:toggleLike', trackId, like),
  toggleRepostTrack: (trackId: number, repost: boolean) =>
    ipcRenderer.invoke('sc:toggleRepost', trackId, repost),
  toggleFollowUser: (targetUserId: number, follow: boolean) =>
    ipcRenderer.invoke('sc:toggleFollow', targetUserId, follow),
  addTrackToPlaylist: (playlistId: number, trackId: number) =>
    ipcRenderer.invoke('sc:playlistAddTrack', playlistId, trackId),
  removeTrackFromPlaylist: (playlistId: number, trackId: number) =>
    ipcRenderer.invoke('sc:playlistRemoveTrack', playlistId, trackId),
  createPlaylist: (title: string, isPublic?: boolean, initialTrackId?: number) =>
    ipcRenderer.invoke('sc:playlistCreate', title, isPublic, initialTrackId),
  getUserProfile: (userId: number) => ipcRenderer.invoke('sc:userProfile', userId),
  getUserTracks: (userId: number, cursor?: string | null) =>
    ipcRenderer.invoke('sc:userTracks', userId, cursor),
  getUserLikes: (userId: number, cursor?: string | null) =>
    ipcRenderer.invoke('sc:userLikes', userId, cursor),
  getUserReposts: (userId: number, cursor?: string | null) =>
    ipcRenderer.invoke('sc:userReposts', userId, cursor),
  getUserFollowers: (userId: number, cursor?: string | null, limit?: number) =>
    ipcRenderer.invoke('sc:userFollowers', userId, cursor, limit),
  getUserFollowings: (userId: number, cursor?: string | null, limit?: number) =>
    ipcRenderer.invoke('sc:userFollowings', userId, cursor, limit),
  getNotifications: (cursor?: string | null, filter?: ScNotificationFilter) =>
    ipcRenderer.invoke('sc:notifications', cursor, filter),

  getConversations: (cursor?: string | null) => ipcRenderer.invoke('sc:conversations', cursor),
  getUnreadConversationsCount: () => ipcRenderer.invoke('sc:unreadConversations'),
  getConversationMessages: (otherUserId: number, cursor?: string | null) =>
    ipcRenderer.invoke('sc:conversationMessages', otherUserId, cursor),
  sendMessage: (otherUserId: number, contents: string, track?: ScTrack | null) =>
    ipcRenderer.invoke('sc:sendMessage', otherUserId, contents, track ?? null),
  getTrackDetails: (trackId: number) =>
    ipcRenderer.invoke('sc:trackDetails', trackId),
  resolveTrackPermalink: (url: string) =>
    ipcRenderer.invoke('sc:resolveTrack', url) as Promise<ScTrack | null>,
  markConversationRead: (otherUserId: number, read = true) =>
    ipcRenderer.invoke('sc:markConversationRead', otherUserId, read),

  resolveTrackStream: (track: ScTrack, options?: StreamResolveOptions) =>
    ipcRenderer.invoke('sc:resolveStream', track, options),
  getWaveform: (waveformUrl: string) => ipcRenderer.invoke('sc:waveform', waveformUrl),
  getTrackComments: (trackId, cursor) => ipcRenderer.invoke('sc:comments', trackId, cursor),
  postTrackComment: (trackId, body) => ipcRenderer.invoke('sc:postComment', trackId, body),
  updateDiscordPresence: (activity) => ipcRenderer.invoke('discord:update', activity),
  notifyTrackChanged: (info) => ipcRenderer.invoke('notification:trackChanged', info),
  lastfmGetStatus: () => ipcRenderer.invoke('lastfm:status'),
  lastfmConnect: () => ipcRenderer.invoke('lastfm:connect'),
  lastfmDisconnect: () => ipcRenderer.invoke('lastfm:disconnect'),
  lastfmNowPlaying: (info) => ipcRenderer.invoke('lastfm:nowPlaying', info),
  lastfmScrobble: (item) => ipcRenderer.invoke('lastfm:scrobble', item),
  uploadViewShow: (req) => ipcRenderer.invoke('uploadView:show', req),
  uploadViewSetBounds: (bounds) => ipcRenderer.invoke('uploadView:setBounds', bounds),
  uploadViewSetVisible: (visible) => ipcRenderer.invoke('uploadView:setVisible', visible),
  uploadViewNav: (action, url) => ipcRenderer.invoke('uploadView:nav', action, url),
  uploadViewDestroy: () => ipcRenderer.invoke('uploadView:destroy'),
  onUploadViewStateChange: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, state: import('../shared/uploadView').UploadViewStateEvent) => cb(state);
    ipcRenderer.on('uploadView:stateChanged', handler);
    return () => ipcRenderer.removeListener('uploadView:stateChanged', handler);
  },
  openExternalUrl: (url) => ipcRenderer.invoke('shell:openExternal', url),
  verifySetSurfaceRect: (input) => ipcRenderer.invoke('verify:surfaceRect', input),
  verifyCancel: () => ipcRenderer.invoke('verify:cancel'),
  verifyRefresh: () => ipcRenderer.invoke('verify:refresh'),
  onVerifyStateChange: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, state: { phase: import('../shared/types').VerifySurfacePhase }) => cb(state);
    ipcRenderer.on('verify:stateChanged', handler);
    return () => ipcRenderer.removeListener('verify:stateChanged', handler);
  },
  uploadProfileImage: (kind, dataUrl) => ipcRenderer.invoke('sc:uploadProfileImage', kind, dataUrl),
  updateProfile: (expectedUserId, fields) => ipcRenderer.invoke('sc:updateProfile', expectedUserId, fields),
  getTrackLyrics: (track: ScTrack) => ipcRenderer.invoke('sc:lyrics', track),

  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  getUpdateStatus: () => ipcRenderer.invoke('update:getStatus'),
  copySupportReport: (failureCategory?: string) => ipcRenderer.invoke('support:copyReport', failureCategory),
  openUpdatePage: () => ipcRenderer.invoke('update:openPage'),
  onUpdateAvailable: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, status: UpdateStatus) => cb(status);
    ipcRenderer.on('update:available', handler);
    return () => ipcRenderer.removeListener('update:available', handler);
  },
  onUpdateDownloading: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: { version: string }) => cb(payload?.version ?? '');
    ipcRenderer.on('update:downloading', handler);
    return () => ipcRenderer.removeListener('update:downloading', handler);
  },
  onUpdateProgress: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: { version: string; percent: number }) =>
      cb({ version: payload?.version ?? '', percent: Number(payload?.percent) || 0 });
    ipcRenderer.on('update:progress', handler);
    return () => ipcRenderer.removeListener('update:progress', handler);
  },
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
};

contextBridge.exposeInMainWorld('driftune', bridge);
