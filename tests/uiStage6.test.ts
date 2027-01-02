/**
 * Этап 6 (0.28.10): кликабельные имена сущностей.
 * UserLink/TrackLink (EntityLink) проведены по плееру, очереди, модалкам,
 * комментариям, уведомлениям, сообщениям, странице трека, профилю, бейджу
 * ленты и шапке плейлиста. Интерактивные строки, содержащие имена, —
 * div role="button" (не кнопка в кнопке). MiniPlayerView не тронут.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');
const comp = (name: string) => src(`src/renderer/components/${name}.tsx`);

describe('stage 6: EntityLink primitives', () => {
  it('UserLink/TrackLink: button без фона, stopPropagation, fallback в текст', () => {
    const el = comp('EntityLink');
    expect(el).toContain('export const UserLink = forwardRef');
    expect(el).toContain('export const TrackLink = forwardRef');
    expect(el).toContain('hover:underline underline-offset-4');
    expect(el).toContain('focus-visible:ring-[var(--wc-accent)]');
    expect(el).toContain("event.key === 'Enter' || event.key === ' '");
    expect(el).toContain('event.stopPropagation()');
    // без положительного id — обычный текст
    expect(el).toContain("typeof userId === 'number' && userId > 0");
    expect(el).toContain('data-track-title={dataTrackTitle || undefined}');
  });
});

describe('stage 6: player surfaces', () => {
  it('PlayerBar: название — TrackLink, артист — UserLink', () => {
    const pb = comp('PlayerBar');
    expect(pb).toContain('<TrackLink');
    expect(pb).toContain('onOpenTrack={onOpenTrack}');
    expect(pb).toContain('<UserLink');
    expect(pb).toContain('ref={titleRef}');
  });

  it('ImmersiveNowPlaying: название в h1 и артист — ссылки', () => {
    const np = comp('ImmersiveNowPlaying');
    expect(np).toContain('<TrackLink track={track} onOpenTrack={onOpenTrack}>');
    expect(np).toContain('<UserLink');
  });

  it('ImmersiveWave: карточки «продолжить слушать» — div role=button со ссылками внутри', () => {
    const w = comp('ImmersiveWave');
    expect(w).toContain('role="button"');
    expect(w).toContain('tabIndex={0}');
    expect(w).toContain('<TrackLink track={track} onOpenTrack={onOpenTrack}');
    expect(w).toContain('<UserLink userId={track.user?.id} onOpen={onOpenArtist}');
    expect(w).toContain('event.target !== event.currentTarget');
  });

  it('MiniPlayerView не тронут этапом', () => {
    expect(comp('MiniPlayerView')).not.toContain('EntityLink');
  });
});

describe('stage 6: queue', () => {
  it('QueueStudio: строка — div role=button, название/артист — ссылки; заголовок текущего — тоже', () => {
    const qs = comp('QueueStudio');
    expect(qs).toContain('<div className="studio-row-info" role="button" tabIndex={0}');
    expect(qs).not.toContain('<button type="button" className="studio-row-info"');
    expect(qs).toContain('<TrackLink track={track} onOpenTrack={p.onOpenTrack}');
    expect(qs).toContain('<UserLink userId={track.user?.id} onOpen={p.onArtist}');
    expect(qs).toContain('<TrackLink track={current} onOpenTrack={p.onOpenTrack}');
    expect(comp('QueueDrawer')).toContain('onOpenTrack?: (track: ScTrack) => void;');
  });
});

describe('stage 6: modals and comments', () => {
  it('LyricsModal: шапка — TrackLink/UserLink, модалка закрывается перед переходом', () => {
    const lm = comp('LyricsModal');
    expect(lm).toContain('<TrackLink track={track} onOpenTrack={openTrackPage}>');
    expect(lm).toContain('<UserLink userId={track.user?.id} onOpen={openArtistPage}');
    expect(lm).toContain('onClose(); onOpenTrack(t)');
    expect(lm).toContain('onClose(); onOpenArtist(id)');
  });

  it('TrackComments/CommentsModal: авторы — UserLink, заголовок модалки комментариев — TrackLink', () => {
    expect(comp('TrackComments')).toContain('<UserLink');
    expect(comp('TrackComments')).toContain('userId={comment.user?.id}');
    const cm = comp('CommentsModal');
    expect(cm).toContain('<UserLink userId={c.user?.id} onOpen={openUser}');
    expect(cm).toContain('<TrackLink track={track} onOpenTrack={openTrackPage}');
    expect(cm).toContain('setTarget(null); onOpenUser(id)');
  });
});

describe('stage 6: notifications and messages', () => {
  it('NotificationsView: имя — UserLink, название — TrackLink (не внешний window.open)', () => {
    const nv = comp('NotificationsView');
    expect(nv).toContain('<UserLink');
    expect(nv).toContain('<TrackLink');
    expect(nv).toContain("ariaLabel={t('main.notificationsOpenTrackAria')}");
    expect(nv).not.toContain('window.open(url');
    expect(comp('TitleBar')).toContain('<UserLink');
    expect(comp('TitleBar')).toContain('onOpenNotificationTrack');
  });

  it('MessagesView: строки диалогов/подбора и шапка чата — div role=button, имена — UserLink', () => {
    const mv = comp('MessagesView');
    expect(mv.match(/role="button"/g)?.length).toBeGreaterThanOrEqual(3);
    expect(mv).toContain('userId={other?.id}');
    expect(mv).toContain('<UserLink userId={activeOtherUser.id} onOpen={onOpenUser}');
    expect(mv).toContain('onOpenUser={onOpenUser}');
    expect(mv).not.toContain('<button\n                    key={conv.id}');
  });

  it('MessageTrackCard: название — TrackLink с data-track-title, артист — UserLink', () => {
    const mc = comp('MessageTrackCard');
    expect(mc).toContain('<TrackLink');
    expect(mc).toContain('dataTrackTitle');
    expect(mc).toContain('<UserLink');
  });
});

describe('stage 6: pages and feed', () => {
  it('TrackPage: артист в кикере — UserLink; авторы комментариев кликабельны', () => {
    const tp = comp('TrackPage');
    expect(tp).toContain('<UserLink');
    expect(tp).toContain('onOpenUser={onOpenArtist}');
  });

  it('ProfileView: названия в мини-строках — TrackLink', () => {
    const pv = comp('ProfileView');
    expect(pv).toContain('<TrackLink');
    expect(pv).toContain('onOpenTrack={onOpenTrack}');
  });

  it('бейдж репоста в ленте: badgeUsers в данных и ссылки в TrackList', () => {
    expect(src('src/shared/feed.ts')).toContain('badgeUsers');
    const tl = comp('TrackList');
    expect(tl).toContain("t('shared.repostBadgePrefix')");
    expect(tl).toContain('<UserLink userId={u.id} onOpen={onOpenArtist}');
  });

  it('App: проводка колбэков, кикер плейлиста удалён (уборка подсказок)', () => {
    const app = src('src/renderer/App.tsx');
    expect((app.match(/onOpenTrack=\{openTrack\}/g) || []).length).toBeGreaterThanOrEqual(4);
    expect(app).toContain('onOpenNotificationTrack={(track)');
    expect(app).not.toContain('<UserLink');
    expect(app).not.toContain('userId={selectedPlaylist.user?.id}');
  });
});
