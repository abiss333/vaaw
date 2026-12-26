/**
 * Этап 7 (0.28.11): уборка «нейрослопа» из копирайта.
 * Слоганы и повторы переписаны короче и прямее; плашки «Ваш профиль»,
 * «ВАША МУЗЫКА» и пояснение про даты удалены вместе с ключами (паритет
 * локалей сохранён); aria-подписи только укорочены, не удалены.
 * Легальные/ошибочные/сетевые тексты не тронуты.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');
const loc = (l: string, ns: string) => JSON.parse(read(`src/i18n/locales/${l}/${ns}.json`));
const LOCALES = ['ru', 'en', 'de', 'uk', 'pl', 'fr', 'es'];

describe('stage 7: slogans and restating labels rewritten', () => {
  it('wave kickers: no «поток» slogan, no possessive', () => {
    const lib = loc('ru', 'library');
    expect(lib.waveKicker).toBe('Из лайков и истории');
    expect(lib.startWaveSub).toBe('Из лайков и истории');
    expect(lib.waveTracks).toBe('Треки волны');
    expect(lib.waveLoadingTitle).toBe('Собираем волну…');
    expect(loc('en', 'library').waveKicker).toBe('From likes and history');
  });

  it('saved toast is one word; empty states are short', () => {
    expect(loc('ru', 'settings').allSaved).toBe('Сохранено');
    expect(loc('ru', 'main').messagesEmptyThread).toBe('Сообщений пока нет');
    expect(loc('ru', 'main').messagesEmptyThread).not.toContain('!');
    expect(loc('ru', 'main').queueEmptyTitle).toBe('Здесь будет музыка');
    expect(loc('ru', 'main').playlistPickerEmpty).toBe('Плейлистов пока нет');
    expect(loc('ru', 'common').playlistsEmpty).toBe('Здесь появятся плейлисты');
    expect(loc('ru', 'profile').topTracksEmpty).toBe('Треков пока нет');
  });

  it('onboarding tagline and wave descriptions lose «ваш»', () => {
    expect(loc('ru', 'onboarding').tagline).toBe('SoundCloud с двусторонней синхронизацией');
    expect(loc('ru', 'onboarding').wizardStep1Body).not.toMatch(/ваш/iu);
    expect(loc('ru', 'shared').waveCharacter.discoveryDescription).toBe('Свежие релизы');
    expect(loc('ru', 'shared').waveEmptySubtitle).toBe('Лайки синхронизируются с аккаунтом SoundCloud');
    expect(loc('ru', 'profile').aboutEmptyOwn).toBe('Расскажите о себе — это увидят посетители профиля.');
  });
});

describe('stage 7: plaques and date-rule note removed with their keys', () => {
  it('keys absent from every locale (parity kept by simultaneous removal)', () => {
    for (const l of LOCALES) {
      expect(loc(l, 'profile')).not.toHaveProperty('yourProfile');
      expect(loc(l, 'profile')).not.toHaveProperty('recentDateRule');
      expect(loc(l, 'main')).not.toHaveProperty('queueKicker');
    }
  });

  it('components no longer render the removed texts', () => {
    expect(read('src/renderer/components/ProfileView.tsx')).not.toContain('profile.yourProfile');
    expect(read('src/renderer/components/ProfileView.tsx')).not.toContain('profile.recentDateRule');
    expect(read('src/renderer/components/QueueStudio.tsx')).not.toContain('main.queueKicker');
    expect(read('src/renderer/components/QueueStudio.tsx')).not.toContain('studio-queue-kicker');
  });
});

describe('stage 7: aria-labels shortened, never deleted', () => {
  it('long aria strings are shorter now but keys still exist', () => {
    const ruMain = loc('ru', 'main');
    const ruSettings = loc('ru', 'settings');
    expect(ruMain.profileImageFrameAria.length).toBeLessThan(60);
    expect(ruSettings.shortcutRecordAria).toContain('{action}');
    expect(ruSettings.shortcutRecordAria.length).toBeLessThan(60);
    expect(ruSettings.shortcutResetAria).toContain('{action}');
    expect(ruSettings.shortcutResetAria).toContain('{shortcut}');
    for (const l of LOCALES) {
      expect(loc(l, 'main').profileImageFrameAria).toBeTruthy();
      expect(loc(l, 'settings').shortcutRecordAria).toContain('{action}');
    }
  });
});
