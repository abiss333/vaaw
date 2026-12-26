import type { ScPlaylist } from '../../shared/types';

/**
 * Группировка альбомов сайдбара (0.28.6, этап 2): свои и сохранённые
 * раздельно, внутри — альбомы одного артиста одной строкой-группой.
 * Чистые функции без React — покрыты Vitest.
 */

export type SidebarAlbumNode =
  | { type: 'album'; playlist: ScPlaylist }
  | { type: 'group'; artistId: number; artistName: string; albums: ScPlaylist[] };

export type SidebarSubsectionKind = 'own' | 'saved';

export interface SidebarAlbumSubsection {
  kind: SidebarSubsectionKind;
  nodes: SidebarAlbumNode[];
}

/** Сколько строк раздела показывать до кнопки «Ещё N» (группа = одна строка). */
export const SIDEBAR_ROW_LIMIT = 8;

function buildNodes(list: ScPlaylist[]): SidebarAlbumNode[] {
  const counts = new Map<number, number>();
  for (const pl of list) {
    const artistId = pl.user?.id;
    if (artistId != null) counts.set(artistId, (counts.get(artistId) ?? 0) + 1);
  }
  const nodes: SidebarAlbumNode[] = [];
  const grouped = new Set<number>();
  for (const pl of list) {
    const artistId = pl.user?.id;
    if (artistId != null && (counts.get(artistId) ?? 0) >= 2) {
      // Группа стоит на месте первого альбома артиста, порядок API сохраняется.
      if (grouped.has(artistId)) continue;
      grouped.add(artistId);
      nodes.push({
        type: 'group',
        artistId,
        artistName: pl.user?.username ?? '',
        albums: list.filter((a) => a.user?.id === artistId),
      });
    } else {
      nodes.push({ type: 'album', playlist: pl });
    }
  }
  return nodes;
}

/** «Мои» (pl.user.id === myUserId) и «Сохранённые» отдельно; пустой подраздел скрыт. */
export function buildAlbumSubsections(
  albums: ScPlaylist[],
  myUserId: number | null | undefined,
): SidebarAlbumSubsection[] {
  const own = myUserId != null ? albums.filter((pl) => pl.user?.id === myUserId) : [];
  const saved = myUserId != null ? albums.filter((pl) => pl.user?.id !== myUserId) : albums;
  const result: SidebarAlbumSubsection[] = [];
  const ownNodes = buildNodes(own);
  if (ownNodes.length > 0) result.push({ kind: 'own', nodes: ownNodes });
  const savedNodes = buildNodes(saved);
  if (savedNodes.length > 0) result.push({ kind: 'saved', nodes: savedNodes });
  return result;
}

/** Видимая часть списка с лимитом строк; группа считается одной строкой. */
export function visibleSlice<T>(nodes: T[], expanded: boolean, limit = SIDEBAR_ROW_LIMIT): { visible: T[]; hiddenCount: number } {
  if (expanded || nodes.length <= limit) return { visible: nodes, hiddenCount: 0 };
  return { visible: nodes.slice(0, limit), hiddenCount: nodes.length - limit };
}

export interface AlbumLocation {
  subsection: SidebarSubsectionKind;
  /** Артист группы, если альбом в группе от двух альбомов; иначе null. */
  artistId: number | null;
}

/** Где лежит альбом: для автораскрытия группы и раздела у активного альбома. */
export function locateAlbum(
  albums: ScPlaylist[],
  myUserId: number | null | undefined,
  playlistId: string | number,
): AlbumLocation | null {
  const target = albums.find((pl) => String(pl.id) === String(playlistId));
  if (!target) return null;
  const subsection: SidebarSubsectionKind =
    myUserId != null && target.user?.id === myUserId ? 'own' : 'saved';
  const artistId = target.user?.id;
  if (artistId == null) return { subsection, artistId: null };
  const sameSubsection = albums.filter(
    (pl) => pl.user?.id === artistId && (myUserId != null ? (pl.user?.id === myUserId) === (subsection === 'own') : true),
  );
  return { subsection, artistId: sameSubsection.length >= 2 ? artistId : null };
}

/** Состояние разделов сайдбара (развёрнуты ли) в localStorage. */
export const SIDEBAR_SECTIONS_KEY = 'wc-sidebar-sections';

export interface SidebarSectionsExpanded {
  albums: boolean;
  playlists: boolean;
}

export function parseSidebarSections(raw: string | null): SidebarSectionsExpanded {
  const fallback: SidebarSectionsExpanded = { albums: true, playlists: true };
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<SidebarSectionsExpanded>;
    return {
      albums: typeof parsed.albums === 'boolean' ? parsed.albums : fallback.albums,
      playlists: typeof parsed.playlists === 'boolean' ? parsed.playlists : fallback.playlists,
    };
  } catch {
    return fallback;
  }
}

export function serializeSidebarSections(state: SidebarSectionsExpanded): string {
  return JSON.stringify({ albums: state.albums, playlists: state.playlists });
}
