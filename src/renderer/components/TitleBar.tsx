import { SearchSuggestions } from './SearchSuggestions';
import { AppLogo } from './AppLogo';
import { RecentSearches } from './RecentSearches';
import type { SearchResultBundle } from '../../shared/types';
import React, { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPanel } from '../utils/viewportAnchor';
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Heart,
  ListMusic,
  MessageCircle,
  MessageSquare,
  Minus,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Repeat2,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Square,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ConnectionStatus,
  ScAuthState,
  ScNotificationItem,
  ScPlaylist,
  ScTrack,
} from '../../shared/types';
import { formatHistoryDate, getHighResArtwork } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { useTrackMenu } from './TrackMenuProvider';
import { useT } from '../i18n';
import { Tooltip } from './Tooltip';
import { TrackLink, UserLink } from './EntityLink';

interface TitleBarProps {
  isElectron: boolean;
  isMaximized: boolean;
  searchQuery: string;
  onSearchSuggest: (query: string) => Promise<SearchResultBundle>;
  onSearchChange: (q: string) => void;
  onSearchSubmit: () => void;
  /** Недавно искали (до 3 запросов); показываются при пустом поле поиска. */
  recentSearches: string[];
  onSelectRecentSearch: (query: string) => void;
  onRemoveRecentSearch: (query: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement>;
  authState: ScAuthState;
  isSyncing: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  notifications: ScNotificationItem[];
  unreadNotificationsCount: number;
  seenNotificationIds?: Set<string>;
  notificationsLoading: boolean;
  onRefreshNotifications: () => void;
  onMarkNotificationsRead: () => void;
  onOpenAllNotifications: () => void;
  onOpenMessages: () => void;
  unreadMessagesCount: number;
  messagesActive: boolean;
  onPlayNotificationTrack: (track: ScTrack) => void;
  onOpenNotificationArtist: (userId: number) => void;
  /** Открыть страницу трека по названию в уведомлении (этап 6). */
  onOpenNotificationTrack?: (track: ScTrack) => void;
  onOpenNotificationPlaylist: (playlist: ScPlaylist) => void;
  onLogout: () => void;
  onOpenProfileOrAuth: () => void;
  onWindowControl: (action: 'minimize' | 'maximize' | 'close') => void;
  floatingSidebar: boolean;
  floatingSidebarOpen: boolean;
  onToggleFloatingSidebarOpen: () => void;
  /** Режим боковой панели: обычная → компактная → скрытая (циклично одной кнопкой). */
  sidebarPanelMode: 'expanded' | 'compact' | 'floating';
  onCycleSidebarPanelMode: () => void;
  onNavigateHome: () => void;
  onEnterMiniPlayer: () => void;
  connectionStatus: ConnectionStatus | null;
  proxySwitching?: boolean;
  proxyEnabled: boolean;
  onToggleProxy: (enabled: boolean) => void;
  onOpenNetworkSettings: () => void;
  accentColor: string;
}

function getNotificationActionText(
  item: ScNotificationItem,
  t: (key: string) => string
): string {
  const type = String(item.type || '').toLowerCase();
  if (type.includes('comment')) return t('common.commented');
  if (type.includes('mention')) return t('common.mentionedYou');
  if (item.text) return item.text;
  if (type.includes('like')) return type.includes('playlist') ? t('common.likedPlaylist') : t('common.likedTrack');
  if (type.includes('repost')) return type.includes('playlist') ? t('common.repostedPlaylist') : t('common.reposted');
  if (type.includes('follow') || type.includes('affiliation')) return t('common.followed');
  if (type.includes('playlist')) return t('common.updatedPlaylist');
  return t('common.publishedTrack');
}

export const TitleBar: React.FC<TitleBarProps> = memo(
  ({
    isElectron,
    isMaximized,
    searchQuery,
    onSearchSuggest,
    onSearchChange,
    onSearchSubmit,
    recentSearches,
    onSelectRecentSearch,
    onRemoveRecentSearch,
    searchInputRef,
    authState,
    isSyncing,
    canGoBack,
    canGoForward,
    onGoBack,
    onGoForward,
    notifications,
    unreadNotificationsCount,
    seenNotificationIds,
    notificationsLoading,
    onRefreshNotifications,
    onMarkNotificationsRead,
    onOpenAllNotifications,
    onOpenMessages,
    unreadMessagesCount,
    messagesActive,
    onPlayNotificationTrack,
    onOpenNotificationArtist,
    onOpenNotificationTrack,
    onOpenNotificationPlaylist,
    onLogout,
    onOpenProfileOrAuth,
    onWindowControl,
    floatingSidebar,
    floatingSidebarOpen,
    onToggleFloatingSidebarOpen,
    sidebarPanelMode,
    onCycleSidebarPanelMode,
    onNavigateHome,
    connectionStatus,
    proxySwitching,
    proxyEnabled,
    onToggleProxy,
    onOpenNetworkSettings,
    accentColor,
  }) => {
    const [profileMenu, setProfileMenu] = useState(false);
    const [suggestionsOpen, setSuggestionsOpen] = useState(false);
    const [notifMenuOpen, setNotifMenuOpen] = useState(false);
    const notifMenuRef = useRef<HTMLDivElement>(null);
    const profileButtonRef = useRef<HTMLButtonElement>(null);
    // Единый viewport-anchor механизм (блок F): панели всегда целиком в окне.
    const notifAnchor = useAnchoredPanel(notifMenuRef, notifMenuOpen, { preferred: 'below', align: 'end', offset: 8 });
    const profileAnchor = useAnchoredPanel(profileButtonRef, profileMenu, { preferred: 'below', align: 'end', offset: 6 });
    const trackMenu = useTrackMenu();
    const t = useT();
    // Треки из уведомлений — для контекста «играть из списка»
    const notifTrackList = notifications.map((n) => n.track).filter((t): t is ScTrack => Boolean(t));

    useEffect(() => {
      if (!notifMenuOpen) return;
      const handleOutside = (e: MouseEvent) => {
        const target = e.target as Node;
        const insideAnchor = Boolean(notifMenuRef.current?.contains(target));
        const insidePanel = Boolean(notifAnchor.panelRef.current?.contains(target));
        if (notifMenuOpen && !insideAnchor && !insidePanel) {
          setNotifMenuOpen(false);
        }
      };
      const handleKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setNotifMenuOpen(false);
        }
      };
      document.addEventListener('mousedown', handleOutside);
      window.addEventListener('keydown', handleKey);
      return () => {
        document.removeEventListener('mousedown', handleOutside);
        window.removeEventListener('keydown', handleKey);
      };
    }, [notifMenuOpen]);

    const isConnected = connectionStatus?.state === 'connected';
    const isConnecting = connectionStatus?.state === 'connecting';
    const connectedAfterRetry = isConnected && (connectionStatus?.attempt ?? 1) > 1;
    // Фаза подключения из main (локализована там): «Сеть ещё переключается, повтор 2 из 3» и т.п.
    const phaseText = isConnecting && connectionStatus?.phase ? connectionStatus.phase : null;

    return (
      <header className="app-titlebar app-drag relative h-[var(--titlebar-height)] shrink-0 flex items-center justify-between gap-2.5 select-none z-[100]">
        {/* Left: Mini-player button + Back/Forward + App Name (active Library trigger left of Search) */}
        <div className="app-no-drag flex items-center gap-1.5 shrink-0">
          {/* App Title directly to the left of Search — active Library button when floating mode is enabled */}
          <Tooltip label={
              floatingSidebar
                ? floatingSidebarOpen
                  ? t('common.closeMediaLibrary')
                  : t('common.openMediaLibrary')
                : t('common.driftuneHome')
            }><button aria-label={
              floatingSidebar
                ? floatingSidebarOpen
                  ? t('common.closeMediaLibrary')
                  : t('common.openMediaLibrary')
                : t('common.driftuneHome')
            }
            type="button"
            onClick={floatingSidebar ? onToggleFloatingSidebarOpen : onNavigateHome}
           
            style={
              floatingSidebar
                ? floatingSidebarOpen
                  ? {
                      backgroundColor: `${accentColor}26`,
                      borderColor: `${accentColor}88`,
                      boxShadow: `0 0 14px ${accentColor}30`,
                    }
                  : {
                      borderColor: `${accentColor}44`,
                    }
                : undefined
            }
            className={`h-8 px-2.5 rounded-xl border flex items-center gap-2 transition cursor-pointer ${
              floatingSidebar
                ? 'bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_22%,transparent)] text-white'
                : 'border-transparent hover:bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] text-zinc-100'
            }`}
          >
            <AppLogo size={20} className="w-5 h-5 shrink-0 rounded-[4px] shadow-sm" title="Driftune" />
            <span
              style={{ fontSize: 10, letterSpacing: '.14em', fontWeight: 700, color: '#898a98' }}
              className="uppercase"
            >
              Driftune
            </span>
            {floatingSidebar && (
              <ChevronDown
                className={`w-3 h-3 text-zinc-400 transition-transform ${
                  floatingSidebarOpen ? 'rotate-180 text-white' : ''
                }`}
              />
            )}
            {isSyncing && (
              <span
                aria-hidden="true"
                style={{ backgroundColor: accentColor }}
                className="w-1.5 h-1.5 rounded-full animate-pulse"
              />
            )}
          </button></Tooltip>

          <Tooltip label={t('common.backButton')}><button aria-label={t('common.backButton')}
            type="button"
            onClick={onGoBack}
            disabled={!canGoBack}
           
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] disabled:opacity-25 disabled:pointer-events-none transition cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button></Tooltip>
          <Tooltip label={t('common.forwardButton')}><button aria-label={t('common.forwardButton')}
            type="button"
            onClick={onGoForward}
            disabled={!canGoForward}
           
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] disabled:opacity-25 disabled:pointer-events-none transition cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button></Tooltip>
          <Tooltip label={
              sidebarPanelMode === 'expanded'
                ? t('common.panelModeExpandedHint')
                : sidebarPanelMode === 'compact'
                  ? t('common.panelModeCompactHint')
                  : t('common.panelModeFloatingHint')
            }><button
            type="button"
            onClick={onCycleSidebarPanelMode}
           
            aria-label={t('common.cycleSidebarMode')}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-300 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] transition cursor-pointer"
          >
            {sidebarPanelMode === 'expanded' && <PanelLeft className="w-4 h-4" />}
            {sidebarPanelMode === 'compact' && <PanelLeftClose className="w-4 h-4" />}
            {sidebarPanelMode === 'floating' && <PanelLeftOpen className="w-4 h-4" />}
          </button></Tooltip>

        </div>

        {/* Center: Search bar + compact Russia Access popover button right next to Search */}
        <div className="app-no-drag flex-1 max-w-lg flex items-center gap-1.5 min-w-[180px]">
          <form
            className="flex-1 min-w-0"
            onSubmit={(e) => {
              e.preventDefault();
              setSuggestionsOpen(false);
              onSearchSubmit();
            }}
          >
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 z-10 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setSuggestionsOpen(true)}
                onBlur={() => setSuggestionsOpen(false)}
                onKeyDown={(event) => { if (event.key === 'Escape') setSuggestionsOpen(false); }}
                onChange={(e) => { onSearchChange(e.target.value); setSuggestionsOpen(true); }}
                placeholder={t('common.searchPlaceholder')}
                className="wc-search-input glass w-full h-[2.125rem] pl-9 pr-3.5 rounded-full outline-none text-xs transition placeholder:text-zinc-500"
              />
              {suggestionsOpen && (searchQuery.trim().length >= 2
                ? <SearchSuggestions query={searchQuery} search={onSearchSuggest} onTrack={onPlayNotificationTrack} onArtist={onOpenNotificationArtist} onPlaylist={onOpenNotificationPlaylist} onClose={() => setSuggestionsOpen(false)} />
                : <RecentSearches recents={recentSearches.slice(0, 3)} onSelect={(q) => { setSuggestionsOpen(false); onSelectRecentSearch(q); }} onRemove={onRemoveRecentSearch} onClose={() => setSuggestionsOpen(false)} />)}
            </div>
          </form>

          {/* Прямой тумблер «прокси / напрямую» — без захода в настройки; ссылка VPN сохраняется в профиле */}
          <div className="flex items-center gap-1 shrink-0">
            <Tooltip label={
                proxyEnabled
                  ? (connectionStatus?.activeProfileName
                      ? t('common.proxyRfConnectionNamed', { name: connectionStatus.activeProfileName })
                      : t('common.proxyRfConnection'))
                  : t('common.directConnection')
              }><button
              type="button"
              role="switch"
              disabled={proxySwitching}
              aria-busy={proxySwitching}
              aria-checked={proxyEnabled}
              onClick={() => onToggleProxy(!proxyEnabled)}
             
              className="h-7 pl-1.5 pr-1 rounded-full border border-white/[0.1] bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] flex items-center gap-1.5 text-[11px] font-medium text-zinc-200 transition cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              {proxyEnabled && isConnected ? (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <ShieldAlert
                  className={`w-3.5 h-3.5 ${proxyEnabled ? 'text-amber-400' : 'text-zinc-400'}`}
                />
              )}
              <span className="hidden sm:inline tabular-nums">{phaseText ?? (proxySwitching ? t('common.switching') : t('common.proxyRuShort'))}</span>
              <span
                style={proxyEnabled ? { backgroundColor: accentColor } : undefined}
                className={`relative w-9 h-5 rounded-full shrink-0 transition-colors ${
                  proxyEnabled ? '' : 'bg-[color-mix(in_srgb,var(--wc-accent)_30%,transparent)]'
                }`}
              >
                <span
                  className="absolute top-[2px] block w-4 h-4 rounded-full bg-white shadow transition-all duration-200"
                  style={{ left: proxyEnabled ? 20 : 2 }}
                />
              </span>
            </button></Tooltip>
            {connectedAfterRetry && (
              <Tooltip label={t('network.connectedAfterRetry')}>
                <span
                  role="status"
                  className="hidden md:inline-flex items-center gap-1 h-6 pl-1.5 pr-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 text-[10px] font-medium text-emerald-300 whitespace-nowrap"
                >
                  <ShieldCheck className="w-3 h-3" />
                  {t('network.connectedAfterRetry')}
                </span>
              </Tooltip>
            )}
            <Tooltip label={t('common.networkSettings')}><button
              type="button"
              onClick={onOpenNetworkSettings}
             
              aria-label={t('common.networkSettings')}
              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] transition cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button></Tooltip>
          </div>
        </div>

        {/* Right: Messenger, Notifications, Profile, Window controls */}
        <div className="app-no-drag flex items-center gap-1.5 shrink-0">
          {/* SoundCloud Messenger quick button */}
          <Tooltip label={t('common.messagesSoundCloud')}><button aria-label={unreadMessagesCount > 0 ? t('common.messagesUnread', { count: unreadMessagesCount }) : t('common.messagesSoundCloud')}
            type="button"
            onClick={onOpenMessages}
           
            style={
              messagesActive
                ? {
                    backgroundColor: `${accentColor}26`,
                    borderColor: `${accentColor}73`,
                    color: 'var(--wc-accent-light)',
                  }
                : undefined
            }
            className={`relative h-7 w-7 rounded-full border flex items-center justify-center transition cursor-pointer ${
              messagesActive
                ? ''
                : 'bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] border-white/[0.09] text-zinc-300 hover:text-white'
            }`}
            data-allow-clip="badge"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {unreadMessagesCount > 0 && (
              <span
                style={{ backgroundColor: accentColor }} aria-hidden="true"
                className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center leading-none shadow"
              >
                {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
              </span>
            )}
          </button></Tooltip>

          {/* Notifications Bell + Dropdown */}
          <div className="relative" ref={notifMenuRef}>
            <Tooltip label={t('common.notifications')}><button aria-label={unreadNotificationsCount > 0 ? t('common.notificationsUnread', { count: unreadNotificationsCount }) : t('common.notifications')}
              type="button"
              onClick={() => {
                const next = !notifMenuOpen;
                setNotifMenuOpen(next);
                if (next) {
                  if (notifications.length === 0 && !notificationsLoading) {
                    onRefreshNotifications();
                  } else {
                    onMarkNotificationsRead();
                  }
                }
              }}
             
              style={
                notifMenuOpen
                  ? {
                      backgroundColor: `${accentColor}26`,
                      borderColor: `${accentColor}73`,
                      color: 'var(--wc-accent-light)',
                    }
                  : undefined
              }
              className={`relative h-7 w-7 rounded-full border flex items-center justify-center transition cursor-pointer ${
                notifMenuOpen
                  ? ''
                  : 'bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] border-white/[0.09] text-zinc-300 hover:text-white'
              }`}
              data-allow-clip="badge"
            >
              <Bell className="w-3.5 h-3.5" />
              {unreadNotificationsCount > 0 && (
                <span
                  style={{ backgroundColor: accentColor }} aria-hidden="true"
                  className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center leading-none shadow"
                >
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button></Tooltip>

            {notifMenuOpen && createPortal(
              <div ref={notifAnchor.panelRef} style={notifAnchor.style} className="wc-anim-menu fixed w-[360px] max-w-[calc(100vw-16px)] max-h-[460px] rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))]/95 wc-glass border border-white/15 shadow-2xl flex flex-col overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bell className="w-3.5 h-3.5" style={{ color: 'var(--wc-accent-light)' }} />
                    <span className="text-xs font-semibold text-white">{t('common.notifications')}</span>
                    {notifications.length > 0 && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] text-zinc-300 tabular-nums">
                        {notifications.length}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifMenuOpen(false);
                      onOpenAllNotifications();
                    }}
                    style={{
                      backgroundColor: `${accentColor}24`,
                      color: 'var(--wc-accent-light)',
                    }}
                    className="h-6 px-2.5 rounded-lg text-[11px] font-medium hover:brightness-110 cursor-pointer"
                  >
                    {t('common.viewAll')}
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
                  {notifications.length === 0 ? (
                    <div className="py-10 px-4 text-center text-xs text-[color:var(--text-muted)]">
                      {notificationsLoading ? t('common.loadingNotifications') : t('common.noNotifications')}
                    </div>
                  ) : (
                    notifications.slice(0, 14).map((item) => {
                      const avatar = getHighResArtwork(item.user?.avatar_url, 300);
                      const typeLower = String(item.type || '').toLowerCase();
                      const BadgeIcon = typeLower.includes('like')
                        ? Heart
                        : typeLower.includes('repost')
                          ? Repeat2
                          : typeLower.includes('follow') || typeLower.includes('affiliation')
                            ? UserPlus
                            : typeLower.includes('comment') || typeLower.includes('mention')
                              ? MessageCircle
                              : typeLower.includes('playlist')
                                ? ListMusic
                                : Play;
                      const isComment =
                        typeLower.includes('comment') || typeLower.includes('mention');
                      const isUnseen = seenNotificationIds ? !seenNotificationIds.has(item.id) : false;

                      return (
                        <div
                          key={item.id}
                          onContextMenu={
                            item.track && trackMenu
                              ? (event) => {
                                  setNotifMenuOpen(false);
                                  trackMenu.openTrackMenu(event, item.track!, notifTrackList);
                                }
                              : undefined
                          }
                          onClick={() => {
                            setNotifMenuOpen(false);
                            if (item.track) onPlayNotificationTrack(item.track);
                            else if (item.playlist) onOpenNotificationPlaylist(item.playlist);
                            else if (item.user?.id) onOpenNotificationArtist(item.user.id);
                          }}
                          className={`p-3 hover:bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] transition flex items-start gap-2.5 cursor-pointer ${
                            isUnseen ? 'bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)]' : ''
                          }`}
                        >
                          <div className="relative shrink-0">
                            {avatar ? (
                              <ArtworkImage
                                src={avatar}
                                alt=""
                                fallbackText={item.user?.username || 'SC'}
                                className="w-9 h-9 rounded-full bg-zinc-800"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center">
                                <Bell className="w-4 h-4 text-[color:var(--text-muted)]" />
                              </div>
                            )}
                            <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] border border-white/15 flex items-center justify-center">
                              <BadgeIcon
                                className="w-2.5 h-2.5"
                                style={{ color: 'var(--wc-accent-light)' }}
                              />
                            </span>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] leading-snug text-zinc-300">
                              <UserLink
                                userId={item.user?.id}
                                onOpen={(id) => { setNotifMenuOpen(false); onOpenNotificationArtist(id); }}
                                className="font-semibold text-white"
                              >
                                {item.user?.username || 'SoundCloud'}
                              </UserLink>{' '}
                              {getNotificationActionText(item, t)}
                            </div>
                            {isComment && item.text && (
                              <div className="text-[11px] text-zinc-300 line-clamp-2 mt-0.5 italic">
                                «{item.text}»
                              </div>
                            )}
                            {item.track && (
                              <Tooltip label={item.track.title} className="w-full min-w-0"><TrackLink
                                track={item.track}
                                onOpenTrack={onOpenNotificationTrack ? (t) => { setNotifMenuOpen(false); onOpenNotificationTrack(t); } : undefined}
                                className="block w-full text-[11px] font-medium truncate mt-0.5"
                                style={{ color: 'var(--wc-accent-light)' }}
                              >
                                {item.track.title}
                              </TrackLink></Tooltip>
                            )}
                            {item.playlist && !item.track && (
                              <Tooltip label={item.playlist.title} className="w-full min-w-0"><div className="text-[11px] font-medium text-sky-300 truncate mt-0.5">
                                {item.playlist.title}
                              </div></Tooltip>
                            )}
                            <div className="text-[10px] text-[color:var(--text-muted)] mt-0.5">
                              {formatHistoryDate(item.created_at)}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>, document.body)}
          </div>

          <Tooltip label={authState.user ? t('common.profileWithName', { name: authState.user.username }) : authState.isDemoMode ? t('common.demoMode') : t('common.signInToSoundCloud')}><button aria-label={authState.user ? authState.user.username : authState.isDemoMode ? t('common.demoMode') : t('common.signInToSoundCloud')}
            ref={profileButtonRef}
            type="button"
            onContextMenu={(event) => { event.preventDefault(); setProfileMenu(true); }}
            onClick={onOpenProfileOrAuth}
           
            className="glass h-[2.125rem] pl-1 pr-2.5 rounded-full flex items-center gap-2 transition cursor-pointer hover:bg-white/[0.08]"
          >
            {authState.user?.avatar_url ? (
              <ArtworkImage
                src={getHighResArtwork(authState.user.avatar_url, 300)}
                alt={authState.user.username}
                fallbackText={authState.user.username}
                className="w-5 h-5 rounded-full"
              />
            ) : (
              <div className="w-5 h-5 rounded-full bg-zinc-800 flex items-center justify-center">
                <User className="w-3 h-3 text-zinc-300" />
              </div>
            )}
            <span className="text-xs font-medium text-zinc-200 max-w-[110px] truncate">
              {authState.user
                ? authState.user.username
                : authState.isDemoMode
                  ? t('common.demoMode')
                  : t('common.signIn')}
            </span>
          </button></Tooltip>

          {profileMenu && <>
            <div className="fixed inset-0 z-[90] app-no-drag" onClick={() => setProfileMenu(false)} onContextMenu={(event) => { event.preventDefault(); setProfileMenu(false); }} />
            {createPortal(<div ref={profileAnchor.panelRef} style={profileAnchor.style} className="fixed z-[91] rounded-xl p-1.5 bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] border border-white/15 shadow-xl app-no-drag"><button className="px-4 py-2 text-xs text-rose-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] rounded-lg cursor-pointer" onClick={() => { setProfileMenu(false); onLogout(); }}>{t('common.signOut')}</button></div>, document.body)}
          </>}
          {isElectron && (
            <div className="flex items-center ml-1 border-l border-white/[0.08] pl-1">
              <button
                type="button"
                onClick={() => onWindowControl('minimize')}
                className="w-8 h-7 rounded hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] flex items-center justify-center text-zinc-400 hover:text-white transition"
                aria-label={t('common.minimize')}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onWindowControl('maximize')}
                className="w-8 h-7 rounded hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] flex items-center justify-center text-zinc-400 hover:text-white transition"
                aria-label={t('common.maximize')}
              >
                {isMaximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={() => onWindowControl('close')}
                className="w-8 h-7 rounded hover:bg-rose-600/80 flex items-center justify-center text-zinc-400 hover:text-white transition"
                aria-label={t('common.closeWindow')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>
    );
  }
);
