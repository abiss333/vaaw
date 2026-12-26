/**
 * Этап 3 (0.28.7): рамка у каждой кнопки меню (NavRow), иконки разделов
 * настроек в плашках и карточках, панель подменю по высоте содержимого.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

describe('stage 3: NavRow has a visible border in every state', () => {
  it('CSS gives nav rows the glass border and a brighter hover border', () => {
    const css = src('src/renderer/styles.css');
    expect(css).toContain('.nav-row { border: 1px solid var(--glass-border); }');
    expect(css).toContain('.nav-row:hover { border-color: rgba(255,255,255,0.18); }');
  });

  it('NavRow applies the class and the accent-45 border when active', () => {
    const nr = src('src/renderer/components/NavRow.tsx');
    // Этап B (0.28.14): обычная ветка — nav-row relative w-full; компактная — квадрат 2.5rem по центру.
    expect(nr).toContain('nav-row relative w-full flex');
    expect(nr).toContain('mx-auto flex h-[2.5rem] w-[2.5rem]');
    const activeBorders = nr.match(/borderColor: `color-mix\(in srgb, \$\{accentVar\} 45%, transparent\)`/g) ?? [];
    expect(activeBorders).toHaveLength(2);
  });

  it('playlist/album rows have no visible frame, but the active one is outlined', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain('border border-transparent');
    expect(sb).toContain('borderColor: `color-mix(in srgb, ${accentColor} 45%, transparent)`');
  });
});

describe('stage 3: settings submenu icons and panel height', () => {
  it('each section has its icon tile in the submenu', () => {
    const st = src('src/renderer/components/ImmersiveSettings.tsx');
    expect(st).toContain("Icon: UserRound");
    expect(st).toContain("Icon: Headphones");
    expect(st).toContain("Icon: Palette");
    expect(st).toContain("Icon: Globe");
    expect(st).toContain("Icon: Info");
    expect(st).toContain('icon={<Icon className="w-4 h-4" />}');
  });

  it('section cards use the same icons as the submenu', () => {
    const st = src('src/renderer/components/ImmersiveSettings.tsx');
    expect(st).toContain("<Card title={t('settings.navAccount')} Icon={UserRound}");
    expect(st).toContain("<Card title={t('settings.navPlayback')} Icon={Headphones}");
    expect(st).toContain("<Card title={t('settings.networkCardTitle')} Icon={Globe}");
    expect(st).toContain("<Card title={t('settings.navAbout')} Icon={Info}");
  });

  it('submenu panel sizes to content instead of stretching full height', () => {
    const st = src('src/renderer/components/ImmersiveSettings.tsx');
    expect(st).toContain('self-start max-h-[calc(100%-1.5rem)]');
  });
});
