import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const css = read('src/renderer/styles.css');
const app = read('src/renderer/App.tsx');

describe('glass fix stage 1: glow passes through the whole shell', () => {
  it('content area is transparent (no opaque paint over the glow layer)', () => {
    const rule = css.slice(css.indexOf('.app-immersive .app-content {'), css.indexOf('.app-immersive .app-content {') + 200);
    expect(rule).toContain('background:transparent;');
    expect(rule).not.toContain('var(--bg-base)');
  });

  it('page surfaces and immersive panel overrides no longer paint opaque backgrounds', () => {
    expect(css).not.toContain('.profile-surface { background:var(--bg-base); }');
    expect(css).not.toContain('.search-surface,.app-immersive .discover-surface');
    expect(css).not.toContain('.settings-surface > section,.app-immersive .profile-surface > header');
    expect(css).not.toContain('.profile-surface > header { border-radius:22px; background-color:var(--bg-elevated); }');
    expect(css).not.toContain('.notifications-surface > div:last-child > div { background-color:var(--bg-elevated)');
    // Inputs: immersive rule keeps only the border, glass backgrounds come from components.
    const inputs = css.slice(css.indexOf('.app-content input:not([type=range])'), css.indexOf('.app-content input:not([type=range])') + 260);
    expect(inputs).not.toContain('background:var(--bg-elevated)');
  });

  it('titlebar search and floating sidebar use the glass material', () => {
    const search = css.slice(css.indexOf('.wc-search-input {'), css.indexOf('.wc-search-input {') + 160);
    expect(search).toContain('background:var(--glass-bg);');
    const floating = css.slice(css.indexOf('.sidebar-floating-panel {'), css.indexOf('.sidebar-floating-panel {') + 220);
    expect(floating).not.toContain('background:var(--bg-elevated) !important');
    expect(floating).toContain('box-shadow:');
  });

  it('glow is two soft layers over the cover/accent colour (adaptiveGlow kept)', () => {
    expect(app).toContain('radial-gradient(900px 520px at 20% -4%');
    expect(app).toContain('radial-gradient(700px 420px at 88% 0%');
    expect(app).toContain('color-mix(in srgb, ${ambientGlowColor} 34%, transparent)');
    expect(app).toContain('color-mix(in srgb, ${ambientGlowColor} 14%, transparent)');
    expect(app).toContain('color-mix(in srgb, var(--wc-accent) 34%, transparent)');
    expect(app).toContain('uiCustomization.adaptiveGlow');
    // Единственная глухая заливка — корень приложения под слоем света.
    expect(app).toContain("backgroundColor: 'var(--bg-base)'");
    expect(app).toContain('data-stage-glow');
  });
});
