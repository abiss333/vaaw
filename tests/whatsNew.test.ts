/**
 * Окно «Что нового»: логика показа, приоритет источников, безопасный разбор заметок.
 */
import { describe, expect, it } from 'vitest';
import {
  parseInlineSegments,
  parseReleaseNotes,
  RELEASE_NOTES_MAX_LENGTH,
  sanitizeReleaseNotes,
} from '../src/shared/releaseNotes';
import {
  hasWhatsNewContent,
  resolveWhatsNewView,
  shouldShowWhatsNew,
} from '../src/renderer/services/whatsNew';

describe('shouldShowWhatsNew — «первый запуск / обновление / то же значение / нет заметок»', () => {
  it('первый запуск после установки (сохранённой версии нет) — не показывать', () => {
    expect(shouldShowWhatsNew(null, '0.24.0')).toBe(false);
    expect(shouldShowWhatsNew('', '0.24.0')).toBe(false);
    expect(shouldShowWhatsNew('   ', '0.24.0')).toBe(false);
  });

  it('та же версия — не показывать', () => {
    expect(shouldShowWhatsNew('0.24.0', '0.24.0')).toBe(false);
  });

  it('другая версия (обновление) — показывать', () => {
    expect(shouldShowWhatsNew('0.23.0', '0.24.0')).toBe(true);
  });

  it('пустая текущая версия — не показывать', () => {
    expect(shouldShowWhatsNew('0.23.0', '')).toBe(false);
  });
});

describe('resolveWhatsNewView — источники и приоритет', () => {
  const github = { releaseNotes: 'Заголовок\n\n- пункт один\n- пункт два', releaseUrl: 'https://github.com/abiss333/vaaw/releases/tag/v0.24.0', releaseDate: '2026-12-19T10:00:00.000Z' };

  it('сначала данные обновления (GitHub-заметки важнее встроенной статьи)', () => {
    const view = resolveWhatsNewView('0.23.0', github); // у 0.23.0 есть встроенная статья — но приоритет у заметок
    expect(view.mode).toBe('notes');
    expect(view.notes).toContain('пункт один');
    expect(view.date).toBe('2026-12-19T10:00:00.000Z');
    expect(view.releaseUrl).toBe(github.releaseUrl);
  });

  it('если заметок нет — встроенная статья версии', () => {
    const view = resolveWhatsNewView('0.23.0', { releaseNotes: null, releaseUrl: null, releaseDate: null });
    expect(view.mode).toBe('entry');
    expect(view.entry?.version).toBe('0.23.0');
    expect(view.releaseUrl).toBe('https://github.com/abiss333/vaaw/releases/tag/v0.23.0');
  });

  it('если нет ни заметок, ни статьи — минимальная заготовка с GitHub-ссылкой', () => {
    const view = resolveWhatsNewView('9.9.9', { releaseNotes: null, releaseUrl: null, releaseDate: null });
    expect(view.mode).toBe('minimal');
    expect(view.releaseUrl).toBe('https://github.com/abiss333/vaaw/releases/tag/v9.9.9');
  });

  it('заметки из ненадёжного источника санитайзятся перед показом', () => {
    const view = resolveWhatsNewView('9.9.9', {
      releaseNotes: '<script>alert(1)</script>**Важно**: [ссылка](https://evil.example.com)',
      releaseUrl: null,
      releaseDate: null,
    });
    expect(view.mode).toBe('notes');
    expect(view.notes).not.toContain('<script>');
    expect(view.notes).not.toContain('evil.example.com');
    expect(view.notes).toContain('Важно');
  });

  it('пробельные заметки считаются отсутствующими', () => {
    const view = resolveWhatsNewView('9.9.9', { releaseNotes: '   \n  ', releaseUrl: null, releaseDate: null });
    expect(view.mode).toBe('minimal');
  });

  it('hasWhatsNewContent: есть заметки или статья → true; нет — false', () => {
    expect(hasWhatsNewContent('0.23.0', null)).toBe(true); // встроенная статья
    expect(hasWhatsNewContent('9.9.9', null)).toBe(false); // ничего нет
    expect(hasWhatsNewContent('9.9.9', { releaseNotes: '- x', releaseUrl: null, releaseDate: null })).toBe(true);
  });
});

describe('sanitizeReleaseNotes — HTML/скрипты не выполняются, длина ограничена', () => {
  it('теги вычищаются, текст остаётся обычным', () => {
    const clean = sanitizeReleaseNotes('<p>Привет</p><script>alert("x")</script>мир')!;
    expect(clean).not.toContain('<p>');
    expect(clean).not.toContain('<script>');
    expect(clean).toContain('Привет');
    expect(clean).toContain('alert("x")'); // текст не выполняется — просто символы
  });

  it('markdown-ссылки превращаются в обычный текст без URL', () => {
    const clean = sanitizeReleaseNotes('[Нажми меня](https://evil.example.com/track)')!;
    expect(clean).toBe('Нажми меня');
    expect(clean).not.toContain('https://');
  });

  it('длина обрезается до лимита', () => {
    const clean = sanitizeReleaseNotes('x'.repeat(RELEASE_NOTES_MAX_LENGTH + 500))!;
    expect(clean.length).toBeLessThanOrEqual(RELEASE_NOTES_MAX_LENGTH + 1); // +1 за «…»
  });

  it('пусто/только мусор → null', () => {
    expect(sanitizeReleaseNotes('')).toBeNull();
    expect(sanitizeReleaseNotes('   ')).toBeNull();
    expect(sanitizeReleaseNotes(null)).toBeNull();
    expect(sanitizeReleaseNotes(undefined)).toBeNull();
  });
});

describe('parseReleaseNotes — абзацы, списки, жирный', () => {
  it('абзацы разделяются пустыми строками; соседние строки склеиваются', () => {
    const blocks = parseReleaseNotes('Первый абзац\nпродолжение строки\n\nВторой абзац');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: 'paragraph' });
    if (blocks[0].type === 'paragraph') {
      expect(blocks[0].segments.map((s) => s.text).join('')).toBe('Первый абзац продолжение строки');
    }
  });

  it('маркеры списка (-, *, •, —) собираются в список', () => {
    const blocks = parseReleaseNotes('- раз\n* два\n• три\n— четыре');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: 'list' });
    if (blocks[0].type === 'list') {
      expect(blocks[0].items).toHaveLength(4);
      expect(blocks[0].items[0].map((s) => s.text).join('')).toBe('раз');
    }
  });

  it('**жирный** разбирается в сегменты, HTML не появляется', () => {
    const blocks = parseReleaseNotes('Обычный **важное слово** обычный');
    expect(blocks).toHaveLength(1);
    if (blocks[0].type === 'paragraph') {
      const bold = blocks[0].segments.find((s) => s.bold);
      expect(bold?.text).toBe('важное слово');
      expect(blocks[0].segments.every((s) => !s.text.includes('<'))).toBe(true);
    }
  });

  it('parseInlineSegments: пустая строка → безопасный пустой сегмент', () => {
    expect(parseInlineSegments('')).toEqual([{ text: '', bold: false }]);
  });

  it('скрипт в списке — просто текст пункта', () => {
    const blocks = parseReleaseNotes('- <script>alert(1)</script>');
    expect(blocks).toHaveLength(1);
    if (blocks[0].type === 'list') {
      const text = blocks[0].items[0].map((s) => s.text).join('');
      expect(text).not.toContain('<script>');
      expect(text).toContain('alert(1)');
    }
  });
});

describe('resolveWhatsNewView — кумулятивный показ непросмотренных версий (since)', () => {
  it('между lastSeen и текущей — все встроенные статьи, от новых к старым', () => {
    const view = resolveWhatsNewView('0.26.2', null, { since: '0.23.0' });
    expect(view.mode).toBe('entry'); // у 0.26.2 есть своя статья
    expect(view.entry?.version).toBe('0.26.2');
    expect(view.previousEntries.map((entry) => entry.version)).toEqual([
      '0.26.1',
      '0.26.0',
      '0.25.1',
      '0.25.0',
      '0.24.2',
      '0.24.1',
      '0.24.0',
    ]);
  });

  it('since равен предыдущей версии — она уже была видна, previousEntries пуст', () => {
    const view = resolveWhatsNewView('0.26.2', null, { since: '0.26.1' });
    expect(view.previousEntries).toEqual([]);
  });

  it('since = 0.26.0 — показывается статья 0.26.1', () => {
    const view = resolveWhatsNewView('0.26.2', null, { since: '0.26.0' });
    expect(view.previousEntries.map((entry) => entry.version)).toEqual(['0.26.1']);
  });

  it('since равен текущей версии — previousEntries пуст', () => {
    const view = resolveWhatsNewView('0.26.2', null, { since: '0.26.2' });
    expect(view.previousEntries).toEqual([]);
  });

  it('удалённые версии без статей пропускаются (дыры в нумерации не ломают логику)', () => {
    // в CHANGELOG_SPEC нет статей для 0.26.3 и 0.26.4 — диапазон просто на них не отреагирует
    const view = resolveWhatsNewView('0.26.2', null, { since: '0.22.0' });
    const versions = view.previousEntries.map((entry) => entry.version);
    expect(versions).toContain('0.23.0');
    expect(versions[0]).toBe('0.26.1');
    expect(versions.every((v, i) => i === 0 || versions[i - 1] > v)).toBe(true); // строго по убыванию
  });

  it('GitHub-заметки текущей версии не отменяют кумулятивный показ прошлых', () => {
    const status = { releaseNotes: '- новый пункт', releaseUrl: null, releaseDate: null };
    const view = resolveWhatsNewView('0.26.2', status, { since: '0.26.0' });
    expect(view.mode).toBe('notes');
    expect(view.previousEntries.map((entry) => entry.version)).toEqual(['0.26.1']);
  });

  it('since не передан (ручное открытие из «О приложении») — previousEntries пуст', () => {
    const view = resolveWhatsNewView('0.26.2', null);
    expect(view.previousEntries).toEqual([]);
  });

  it('каждой статьи в previousEntries — заголовок и хотя бы один пункт', () => {
    const view = resolveWhatsNewView('0.26.2', null, { since: '0.25.1' });
    expect(view.previousEntries.length).toBeGreaterThan(0);
    for (const entry of view.previousEntries) {
      expect(entry.headline.trim().length).toBeGreaterThan(0);
      expect(entry.sections.flatMap((s) => s.items).length).toBeGreaterThan(0);
    }
  });
});
