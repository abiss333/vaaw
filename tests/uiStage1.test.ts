/**
 * Этап 1 (0.28.5): сайдбар без заголовка «Медиатека» и меню с тремя точками.
 * Функции переселены: кастомизация — первой карточкой во «Внешний вид»,
 * выход — в «О приложении»; мини-плеер уже есть в плеере, уведомления
 * остаются в шапке окна.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');
const json = (rel: string) => JSON.parse(src(rel)) as Record<string, unknown>;

describe('stage 1: sidebar header and tools menu removed', () => {
  it('no header row, kicker, three-dot button or menu state left', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).not.toContain('sidebar-header-row');
    expect(sb).not.toContain('sidebar-tools');
    expect(sb).not.toContain('menuOpen');
    expect(sb).not.toContain("t('common.mediaLibrary')");
    expect(sb).not.toContain('MoreHorizontal');
  });

  it('dead Sidebar props are gone (functions live elsewhere now)', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).not.toContain('onOpenCustomization');
    expect(sb).not.toContain('onEnterMiniPlayer');
    expect(sb).not.toContain('onQuitApp');
    expect(sb).not.toContain('unreadNotificationsCount');
    expect(sb).not.toContain('isElectron');
  });

  it('navigation list starts right after the aside opens', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    const asideOpen = sb.indexOf('>\n\n        {/* Основная навигация');
    expect(asideOpen).toBeGreaterThan(0);
    expect(sb).toContain('data-nav="wave"');
    expect(sb).toContain("from './NavRow'");
  });
});

describe('stage 1: relocated actions in settings', () => {
  it('appearance opens customization as the first card', () => {
    const st = src('src/renderer/components/ImmersiveSettings.tsx');
    expect(st).toContain('onOpenCustomization?: () => void');
    expect(st).toContain("t('common.customizationAndButtons')");
    const appearanceIdx = st.indexOf("section === 'appearance'");
    const buttonIdx = st.indexOf("t('common.customizationAndButtons')");
    const langIdx = st.indexOf('<LanguageCard');
    expect(appearanceIdx).toBeGreaterThan(0);
    expect(buttonIdx).toBeGreaterThan(appearanceIdx);
    expect(buttonIdx).toBeLessThan(langIdx);
  });

  it('quit button with .btn-danger lives in About and is Electron-gated via App', () => {
    const st = src('src/renderer/components/ImmersiveSettings.tsx');
    expect(st).toContain('onQuitApp?: () => void');
    expect(st).toContain('className="btn-danger"');
    expect(st).toContain("t('settings.quitApp')");
    const app = src('src/renderer/App.tsx');
    expect(app).toContain('onQuitApp={realBridge.isElectron ?');
    expect(app).toContain('onOpenCustomization={() => setCustomizationOpen(true)}');
  });

  it('mini-player button already exists in the player bar (nothing to add)', () => {
    const pb = src('src/renderer/components/PlayerBar.tsx');
    expect(pb).toContain('onClick={onEnterMiniPlayer}');
    expect(pb).toContain('PictureInPicture2');
  });

  it('.btn-danger is defined on the danger token', () => {
    const css = src('src/renderer/styles.css');
    expect(css).toContain('.btn-danger {');
    expect(css).toContain('var(--wc-danger)');
  });
});

describe('stage 1: locale keys cleaned up and quit label added', () => {
  it('dead common keys removed from ru/en; quitApp present everywhere checked', () => {
    for (const loc of ['ru', 'en', 'de', 'uk', 'pl', 'fr', 'es']) {
      const common = json(`src/i18n/locales/${loc}/common.json`);
      expect(common).not.toHaveProperty('mediaLibrary');
      expect(common).not.toHaveProperty('mediaLibraryActions');
      expect(common).not.toHaveProperty('hidePanel');
      expect(common).not.toHaveProperty('closeApp');
      const settings = json(`src/i18n/locales/${loc}/settings.json`) as Record<string, string>;
      expect(settings.quitApp).toBeTruthy();
    }
    const ru = json('src/i18n/locales/ru/settings.json') as Record<string, string>;
    expect(ru.quitApp).toBe('Выйти из приложения');
  });
});
