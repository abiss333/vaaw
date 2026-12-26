// @vitest-environment jsdom
/**
 * Part 2 (layout): unified tokens, TitleBar left cluster, TrackList columns,
 * continue-listening cards, hero cover stack. Source asserts + render smoke.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { TitleBar } from '../src/renderer/components/TitleBar';
import { ImmersiveWave } from '../src/renderer/components/ImmersiveWave';
import type { ScPlayHistoryEntry } from '../src/shared/types';

const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

function mount(el: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(el); });
  return {
    container,
    unmount() { act(() => { root.unmount(); }); container.remove(); },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('part 2 item 1: continue-listening card title never reaches the duration', () => {
  it('card is a bounded flex row: min-w-0 chain + truncate + shrink-0 duration', () => {
    const tsx = src('src/renderer/components/ImmersiveWave.tsx');
    expect(tsx).toContain('basis-[240px] min-w-[240px] max-w-full');
    expect(tsx).toContain('group w-full min-w-0 max-w-full text-left');
    expect(tsx).toContain('className="block w-full');
    expect(tsx).toContain('shrink-0 self-start whitespace-nowrap select-none');
    expect(tsx).not.toContain('basis-[240px] min-w-[240px]"><button');
  });

  it('long title truncates inside its own box and does not overlap the duration', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    const longTitle = 'A'.repeat(120);
    const entry = {
      played_at: Date.now() - 60_000,
      track_id: 9001,
      track: {
        id: 9001, title: longTitle, duration: 187_000,
        user: { id: 1, username: 'Artist One', avatar_url: null },
        artwork_url: null,
      },
    } as unknown as ScPlayHistoryEntry;
    const noop = () => {};
    const waveProps: React.ComponentProps<typeof ImmersiveWave> = {
      accentColor: '#ff5500',
      waveSettings: { mood: 'any', activity: 'any', character: 'balanced', genre: 'all', genres: [], moods: [] },
      waveTracks: [],
      loading: false,
      loadingMore: false,
      isPlaying: false,
      isWavePlaying: false,
      isWaveMode: false,
      likedSet: new Set<number>(),
      repostedSet: new Set<number>(),
      history: [entry],
      onChangeSettings: noop,
      onStartOrToggleWave: noop,
      onRefreshWave: noop,
      onLoadMoreWave: noop,
      onPlayTrack: noop,
      onTogglePlayPause: noop,
      onToggleLike: noop,
      onToggleRepost: noop,
      onAddToPlaylist: noop,
      onAddToQueue: noop,
      onDislikeWaveTrack: noop,
      onOpenArtist: noop,
    };
    const { container, unmount } = mount(createElement(ImmersiveWave, waveProps));
    const matches = Array.from(container.querySelectorAll('span')).filter((el) => el.textContent === longTitle);
    expect(matches.length).toBeGreaterThan(0);
    const title = matches.find((el) => !Array.from(el.querySelectorAll('span')).some((c) => c.textContent === longTitle)) ?? matches[matches.length - 1];
    expect(title.className).toContain('truncate');
    const durationEl = Array.from(container.querySelectorAll('span')).find((s) => s.textContent === '3:07');
    expect(durationEl).toBeDefined();
    expect(durationEl?.className).toContain('shrink-0');
    expect(durationEl?.className).toContain('whitespace-nowrap');
    // Walk up from title to the card; a min-w-0 must appear on the path.
    let node: Element | null = title;
    let foundMinW0 = false;
    while (node && !node.className?.toString().includes('basis-[240px]')) {
      if (node.className?.toString().includes('min-w-0')) foundMinW0 = true;
      node = node.parentElement;
    }
    expect(node).not.toBeNull();
    expect(foundMinW0).toBe(true);
    unmount();
  });
});

describe('part 2 item 5: hero cover stack is not clipped at the bottom', () => {
  it('collage box is tall enough for the rotated bottom tiles', () => {
    const tsx = src('src/renderer/components/ImmersiveWave.tsx');
    expect(tsx).toContain('relative w-64 h-44 xl:w-80 xl:h-64');
    expect(tsx).not.toContain('relative w-64 h-40 xl:w-80 xl:h-48');
  });
});

describe('part 2 item 2: TrackList stat columns are fixed-width', () => {
  it('plays/repost/like share one fixed column width and right-align', () => {
    const tsx = src('src/renderer/components/TrackList.tsx');
    // Glass stage 2: фиксированная ширина колонок теперь живёт в треках сетки строки
    // (6rem статистика / 4.5rem репост / 5rem лайк), а кнопки тянутся на всю колонку.
    expect(tsx).toContain('grid-cols-[2.5rem_minmax(0,1fr)_6rem_4.5rem_5rem_3.25rem_1.75rem]');
    expect(tsx).toContain('justify-end whitespace-nowrap tabular-nums');
    expect(tsx).not.toContain('min-w-[4.5rem] justify-center');
    expect(tsx).not.toContain('min-w-16 justify-end');
    expect(tsx).toContain('aria-hidden="true"');
  });
});

describe('part 2 item 3: TitleBar left cluster order and height', () => {
  it('DOM order is logo, back, forward, panel; no inert order-* classes', () => {
    const tsx = src('src/renderer/components/TitleBar.tsx');
    expect(tsx).not.toContain('order-1');
    expect(tsx).not.toContain('order-2');
    expect(tsx).not.toContain('order-3');
    expect(tsx).not.toContain('order-4');
    const logo = tsx.indexOf('App Title directly to the left of Search');
    const back = tsx.indexOf("t('common.backButton')}");
    const fwd = tsx.indexOf("t('common.forwardButton')}");
    const panel = tsx.indexOf("t('common.cycleSidebarMode')}");
    expect(logo).toBeGreaterThan(-1);
    expect(back).toBeGreaterThan(logo);
    expect(fwd).toBeGreaterThan(back);
    expect(panel).toBeGreaterThan(fwd);
  });

  it('renders logo first, then back/forward/panel with equal heights', () => {
    const noop = () => {};
    const props: React.ComponentProps<typeof TitleBar> = {
      isElectron: false,
      isMaximized: false,
      searchQuery: '',
      onSearchSuggest: async () => ({ tracks: [], albums: [], playlists: [], users: [] }),
      onSearchChange: noop,
      onSearchSubmit: noop,
      recentSearches: [],
      onSelectRecentSearch: noop,
      onRemoveRecentSearch: noop,
      searchInputRef: { current: null },
      authState: {
        isAuthenticated: false, isDemoMode: false, user: null, hasClientId: false,
        likedTrackIds: [], repostedTrackIds: [], followingUserIds: [],
      },
      isSyncing: false,
      canGoBack: true,
      canGoForward: true,
      onGoBack: noop,
      onGoForward: noop,
      notifications: [],
      unreadNotificationsCount: 0,
      notificationsLoading: false,
      onRefreshNotifications: noop,
      onMarkNotificationsRead: noop,
      onOpenAllNotifications: noop,
      onOpenMessages: noop,
      unreadMessagesCount: 0,
      messagesActive: false,
      onPlayNotificationTrack: noop,
      onOpenNotificationArtist: noop,
      onOpenNotificationPlaylist: noop,
      onLogout: noop,
      onOpenProfileOrAuth: noop,
      onWindowControl: noop,
      floatingSidebar: false,
      floatingSidebarOpen: false,
      onToggleFloatingSidebarOpen: noop,
      sidebarPanelMode: 'expanded',
      onCycleSidebarPanelMode: noop,
      onNavigateHome: noop,
      onEnterMiniPlayer: noop,
      connectionStatus: null,
      proxyEnabled: false,
      onToggleProxy: noop,
      onOpenNetworkSettings: noop,
      accentColor: '#ff5500',
    };
    const { container, unmount } = mount(createElement(TitleBar, props));
    const buttons = Array.from(container.querySelectorAll('button'));
    const byLabel = (label: string) => buttons.find((b) => b.getAttribute('aria-label') === label);
    const home = byLabel('Driftune — Моя волна');
    const back = byLabel('Назад (боковая кнопка мыши или Alt+←)');
    const fwd = byLabel('Вперёд (боковая кнопка мыши или Alt+→)');
    const panel = byLabel('Переключить режим панели (обычная / компактная / скрытая)');
    expect(home).toBeDefined();
    expect(back).toBeDefined();
    expect(fwd).toBeDefined();
    expect(panel).toBeDefined();
    const pos = (el: Element | undefined) => buttons.indexOf(el as HTMLButtonElement);
    expect(pos(home)).toBeLessThan(pos(back));
    expect(pos(back)).toBeLessThan(pos(fwd));
    expect(pos(fwd)).toBeLessThan(pos(panel));
    for (const el of [home, back, fwd, panel]) {
      expect(el?.className).toContain('h-8');
    }
    unmount();
  });
});

describe('part 2 item 4: one horizontal inset token', () => {
  it('--app-inline-pad is defined once and used by content, player and titlebar', () => {
    const css = src('src/renderer/styles.css');
    expect(css).toContain('--app-inline-pad: 1.5rem');
    expect(css.match(/--app-inline-pad:/g)?.length).toBeGreaterThanOrEqual(2);
    expect(css).toContain('padding-left:var(--app-inline-pad)');
    expect(css).toContain('padding-right:var(--app-inline-pad)');
    expect(css).toContain('--app-inline-pad: 1rem');
    const app = src('src/renderer/App.tsx');
    expect(app).toContain('px-[var(--app-inline-pad)]');
    const player = src('src/renderer/components/PlayerBar.tsx');
    expect(player).toContain('px-[var(--app-inline-pad)]');
    const title = src('src/renderer/components/TitleBar.tsx');
    expect(title).not.toContain('px-3.5');
  });
});

describe('part 2 item 7: player-height token, container queries, rem widths', () => {
  it('--player-height is the single source for player, content padding and studio queue', () => {
    const css = src('src/renderer/styles.css');
    expect(css).toContain('--player-height: 4.5rem');
    expect(css).toContain('bottom:calc(var(--player-height) + 1.5rem)');
    expect(css).not.toContain('bottom:92px');
    const player = src('src/renderer/components/PlayerBar.tsx');
    expect(player).toContain('h-[var(--player-height)]');
    expect(player).not.toContain('h-[92px]');
    const app = src('src/renderer/App.tsx');
    expect(app).toContain('pb-[calc(var(--player-height)_+_0.75rem)]');
    expect(app).not.toContain('pb-[112px]');
  });

  it('frame breakpoints are container queries on the named app container, not window media', () => {
    const css = src('src/renderer/styles.css');
    expect(css).not.toContain('@media (max-width');
    expect(css).not.toContain('@media (min-width');
    expect((css.match(/@container app /g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect(css).toContain('.app-shell { container-type: inline-size; container-name: app; }');
    // Narrow-viewport token override is scoped to the chrome elements inside the container.
    expect(css).toContain('.app-titlebar,.app-content,.app-playerbar { --app-inline-pad: 1rem; }');
    const app = src('src/renderer/App.tsx');
    expect(app).toContain('app-shell h-screen');
  });

  it('layout widths use rem (sidebar expanded/compact)', () => {
    const sidebar = src('src/renderer/components/Sidebar.tsx');
    expect(sidebar).toContain('w-[15.5rem]');
    expect(sidebar).not.toContain('w-[248px]');
    expect(sidebar).toContain('w-[3.5rem]');
    const css = src('src/renderer/styles.css');
    expect(css).not.toContain('.sidebar-compact { width:4.25rem');
    expect(css).not.toContain('.sidebar-compact { width:68px');
  });

  it('empty player state truncates instead of overflowing into transport', () => {
    const player = src('src/renderer/components/PlayerBar.tsx');
    expect(player).toContain("group-hover:text-white truncate\">{t('library.startWave')}");
    expect(player).toContain("text-[color:var(--text-muted)] truncate\">{t('library.startWaveSub')}");
    expect(player).toContain('cursor-pointer text-left min-w-0 max-w-full overflow-hidden');
  });

  it('playwright has a 940x620 minimal-window project', () => {
    const cfg = src('playwright.config.ts');
    expect(cfg).toContain("{ name: '940x620', use: { viewport: { width: 940, height: 620 }, deviceScaleFactor: 1 } }");
    expect(cfg).toContain("{ name: '940x620@1.5x', use: { viewport: { width: 940, height: 620 }, deviceScaleFactor: 1.5 } }");
  });
});

describe('part 2 item 6 (CI sweep findings at 940x620): settings panel + tooltip spec', () => {
  it('network settings panel uses container breakpoints, not window widths', () => {
    const panel = src('src/renderer/components/NetworkSettingsPanel.tsx');
    expect(panel).toContain('@container');
    expect(panel).toContain('@[700px]:flex-row');
    expect(panel).toContain('@[700px]:w-72');
    expect(panel).toContain('@[640px]:grid-cols-4');
    expect(panel).not.toContain('md:flex-row');
    expect(panel).not.toContain('md:w-72');
    expect(panel).not.toContain('sm:grid-cols-4');
    expect(panel).not.toContain('sm:flex-row');
  });

  it('tooltip spec resolves portal tooltips via aria-describedby', () => {
    const spec = src('tests/ui/tooltip.spec.ts');
    expect(spec).toContain('aria-describedby');
    expect(spec).not.toContain('data-tooltip-root]:has(');
  });
});
