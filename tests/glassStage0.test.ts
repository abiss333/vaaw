/**
 * Этап 0 («стекло + обложка»): токены материала, --on-accent с контрастом ≥4.5:1
 * на всех пресетах акцента, стеклянный фолбэк без размытия, фон окна.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACCENT_PRESETS } from '../src/shared/customization';
import { contrastRatio, onAccentColor } from '../src/renderer/utils/color';

const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('stage 0: --on-accent contrast on every accent preset', () => {
  it('all 8 presets give ≥4.5:1 with the chosen on-accent', () => {
    expect(ACCENT_PRESETS).toHaveLength(8);
    for (const preset of ACCENT_PRESETS) {
      const on = onAccentColor(preset.color);
      expect(contrastRatio(preset.color, on), `${preset.id} (${preset.color}) -> ${on}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('violet needs the black fallback (dark ≈4.47, white ≈4.23)', () => {
    expect(contrastRatio('#8b5cf6', '#14100d')).toBeLessThan(4.5);
    expect(contrastRatio('#8b5cf6', '#ffffff')).toBeLessThan(4.5);
    expect(onAccentColor('#8b5cf6')).toBe('#000000');
  });

  it('bright accents take warm dark, very dark custom accent takes white', () => {
    expect(onAccentColor('#ff5500')).toBe('#14100d');
    expect(onAccentColor('#f59e0b')).toBe('#14100d');
    expect(onAccentColor('#1e3a5f')).toBe('#ffffff');
  });
});

describe('stage 0: glass material tokens and classes', () => {
  it('tokens defined in :root', () => {
    const css = src('src/renderer/styles.css');
    expect(css).toContain('--glass-bg: rgba(255, 255, 255, 0.05)');
    expect(css).toContain('--glass-bg-strong: rgba(255, 255, 255, 0.08)');
    expect(css).toContain('--glass-border: rgba(255, 255, 255, 0.09)');
    expect(css).toContain('--glass-blur: var(--wc-blur)');
    expect(css).toContain('--radius-panel: 1.375rem');
    expect(css).toContain('--radius-row: 0.875rem');
    expect(css).toContain('--on-accent:');
  });

  it('.glass/.glass-strong use panel tokens; blur-off keeps panel translucency (блок 1 фона)', () => {
    const css = src('src/renderer/styles.css');
    expect(css).toContain('.glass {');
    expect(css).toContain('background: var(--panel-cards-bg, var(--glass-bg));');
    expect(css).toContain('.glass-strong {');
    expect(css).toContain('background: var(--panel-cards-bg-strong, var(--glass-bg-strong));');
    expect(css).toContain('html[data-glass="off"] .glass');
    // Блок 1 фона: без стекла панели остаются полупрозрачными (непрозрачность усилена в переменных),
    // фон окна сквозь них виден; непрозрачный color-mix остался только у диалогов.
    const offRule = css.slice(css.indexOf('html[data-glass="off"] .glass,'), css.indexOf('html[data-glass="off"] .glass,') + 260);
    expect(offRule).toContain('background: var(--panel-cards-bg, var(--glass-bg))');
    expect(css).not.toContain('color-mix(in srgb, var(--bg-elevated), var(--wc-accent) 6%)');
    expect(css).toContain('backdrop-filter: none');
    // .glass-inset — третий материал (затемнение 22% поверх панели) для вставок/полей в настройках.
    expect(css).toContain('.glass-inset {');
    expect(css).toContain('background: color-mix(in srgb, #000 22%, transparent);');
  });

  it('App applies --on-accent and toggles data-glass from the background glass blur', () => {
    const app = src('src/renderer/App.tsx');
    expect(app).toContain("root.style.setProperty('--on-accent', onAccent)");
    expect(app).toContain("root.dataset.glass = (uiCustomization.background?.panels.global.blur");
    expect(app).not.toContain('readableTextOn');
  });

  it('window background is a fixed z-0 layer tinted by cover or accent', () => {
    const app = src('src/renderer/App.tsx');
    expect(app).toContain('className="pointer-events-none fixed inset-0 z-0"');
    expect(app).toContain('data-stage-glow');
    expect(app).toContain('radial-gradient(900px 520px at 20% -4%');
    expect(app).toContain('color-mix(in srgb, var(--wc-accent) 34%, transparent)');
    expect(app).toContain('radial-gradient(700px 420px at 88% 0%');
    expect(app).toContain('ambientGlowColor');
  });
});
