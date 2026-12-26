/**
 * Этап 2 (0.28.6): сайдбар — сворачиваемые разделы со счётчиками,
 * группы альбомов, подзаголовки «Мои»/«Сохранённые», лимит «Ещё N»,
 * компактный режим с разделителями. Drag-and-drop не перехватывается.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

const groupSegment = (sb: string) => {
  const start = sb.indexOf('const renderAlbumGroup');
  const end = sb.indexOf('const asideBody');
  return sb.slice(start, end);
};

describe('stage 2: collapsible sections with counts and persistence', () => {
  it('Sidebar drives both sections through the shared util and localStorage', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain('buildAlbumSubsections(albums, myUserId)');
    expect(sb).toContain("SIDEBAR_SECTIONS_KEY");
    expect(sb).toContain('parseSidebarSections(localStorage.getItem(SIDEBAR_SECTIONS_KEY))');
    expect(sb).toContain('serializeSidebarSections(sectionsExpanded)');
    expect(sb).toContain('collapsed={!sectionsExpanded.albums}');
    expect(sb).toContain('collapsed={!sectionsExpanded.playlists}');
    expect(sb).toContain('count={albums.length}');
    expect(sb).toContain('count={userPlaylists.length}');
  });

  it('SectionLabel renders a toggle button with chevron and aria-expanded', () => {
    const nr = src('src/renderer/components/NavRow.tsx');
    expect(nr).toContain('aria-expanded={!collapsed}');
    expect(nr).toContain('ChevronDown');
    expect(nr).toContain('onToggle');
  });

  it('active album auto-expands its section and group', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain('locateAlbum(albums, myUserId, activeNav.playlistKey)');
    expect(sb).toContain('setExpandedGroups');
  });
});

describe('stage 2: artist groups and row limit', () => {
  it('group row shows stacked covers, artist, album count and chevron', () => {
    const seg = groupSegment(src('src/renderer/components/Sidebar.tsx'));
    expect(seg).toContain("t('library.albumsCount', { count: node.albums.length })");
    expect(seg).toContain('ml-[0.75rem]');
    expect(seg).toContain('border-l border-white/[0.08]');
    expect(seg).toContain('aria-expanded={open}');
  });

  it('group header does not intercept track drag-and-drop', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    const seg = groupSegment(sb);
    expect(seg).not.toContain('onDrop');
    expect(seg).not.toContain('onDragOver');
    // Drop zone stays on the playlist tiles themselves.
    expect(sb).toContain('onDragOver={(!myUserId || pl.user?.id === myUserId) ? allowTrackDrop : undefined}');
  });

  it('sections cap at 8 rows with «Ещё N» / «Свернуть»', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain('SIDEBAR_ROW_LIMIT');
    expect(sb).toContain("t('library.moreCount'");
    expect(sb).toContain("t('library.collapseList')");
    expect(sb).toContain("t('library.mySection')");
    expect(sb).toContain("t('library.savedSection')");
  });
});

describe('stage 2: compact mode', () => {
  it('section headers become thin dividers; group is a cover stack with badge and tooltips', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain('const sectionDivider');
    expect(sb).toContain('bg-white/[0.08]');
    const seg = groupSegment(sb);
    expect(seg).toContain('Tooltip');
    expect(seg).toContain('min-w-4');
    expect(seg).toContain('data-tile-index={tileCounter++}');
  });
});
