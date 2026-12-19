import { describe, expect, it } from 'vitest';
import {
  createDefaultUiCustomization,
  isQuickThemeBundleSelected,
  normalizeProfileId,
  normalizeUiCustomization,
  QUICK_THEME_BUNDLES,
  resetUiCustomization,
} from '../src/shared/customization';

describe('normalizeUiCustomization — строгие типы', () => {
  it('отбрасывает не-булевы adaptiveGlow / glassBlur / floatingSidebar', () => {
    for (const bogus of ['yes', 1, 0, null, {}, []] as unknown[]) {
      const ui = normalizeUiCustomization({
        adaptiveGlow: bogus,
        glassBlur: bogus,
        floatingSidebar: bogus,
      } as never);
      expect(ui.adaptiveGlow).toBe(true); // дефолт из createDefaultUiCustomization()
      expect(ui.glassBlur).toBe(createDefaultUiCustomization().glassBlur);
      expect(ui.floatingSidebar).toBe(false);
    }
    expect(normalizeUiCustomization({ adaptiveGlow: false } as never).adaptiveGlow).toBe(false);
    expect(normalizeUiCustomization({ glassBlur: false } as never).glassBlur).toBe(false);
    expect(normalizeUiCustomization({ floatingSidebar: true } as never).floatingSidebar).toBe(true);
  });

  it('lastProxyProfileId: принимает корректные id, отклоняет мусор', () => {
    expect(normalizeUiCustomization({ lastProxyProfileId: 'singbox-vless' } as never).lastProxyProfileId).toBe('singbox-vless');
    expect(normalizeUiCustomization({ lastProxyProfileId: '  spaced id  ' } as never).lastProxyProfileId).toBe('singbox-vless'); // внутренние пробелы → fallback к дефолту
    for (const bogus of ['', '   ', 'with space', 'with\nnewline', 42, null, undefined, 'x'.repeat(129)] as unknown[]) {
      expect(normalizeProfileId(bogus, 'fallback-id')).toBe('fallback-id');
    }
    expect(normalizeProfileId('x'.repeat(128), 'fallback-id')).toBe('x'.repeat(128));
    expect(normalizeProfileId('ok-id_123', 'fallback-id')).toBe('ok-id_123');
  });
});

describe('resetUiCustomization — сброс оформления', () => {
  it('возвращает все настройки к дефолтам, кроме запомненного профиля прокси', () => {
    const current = {
      ...createDefaultUiCustomization(),
      accentColor: '#10b981',
      themeMode: 'graphite' as const,
      density: 'compact' as const,
      lastProxyProfileId: 'my-vless-profile',
    };
    const reset = resetUiCustomization(current);
    const defaults = createDefaultUiCustomization();
    expect(reset.accentColor).toBe(defaults.accentColor);
    expect(reset.themeMode).toBe(defaults.themeMode);
    expect(reset.density).toBe(defaults.density);
    expect(reset.cardBorderLevel).toBe(defaults.cardBorderLevel);
    expect(reset.waveformStyle).toBe(defaults.waveformStyle);
    expect(reset.lastProxyProfileId).toBe('my-vless-profile');
  });

  it('не сохраняет мусорный id запомненного профиля', () => {
    expect(resetUiCustomization({ lastProxyProfileId: 'bad id' }).lastProxyProfileId).toBe('singbox-vless');
    expect(resetUiCustomization({ lastProxyProfileId: undefined }).lastProxyProfileId).toBe('singbox-vless');
  });
});

describe('isQuickThemeBundleSelected — выделение готовых стилей', () => {
  it('все бандлы выбираются на своих patch-полях', () => {
    for (const bundle of QUICK_THEME_BUNDLES) {
      const applied = { ...createDefaultUiCustomization(), ...bundle.patch, accentColor: (bundle.patch.accentColor as string).toUpperCase() };
      expect(isQuickThemeBundleSelected(bundle, applied)).toBe(true);
    }
  });

  it('требует совпадения ВСЕХ полей patch (accent/themeMode/waveform/density/glassBlur/cardBorderLevel)', () => {
    const classic = QUICK_THEME_BUNDLES.find((b) => b.id === 'classic')!;
    // У «Классики» есть glassBlur — при отключённом blur подсветки быть не должно,
    // даже если совпали акцент, тема и форма волны.
    const noBlur = {
      ...createDefaultUiCustomization(),
      accentColor: '#ff5500',
      themeMode: 'obsidian' as const,
      waveformStyle: 'mirrored' as const,
      glassBlur: false,
    };
    expect(isQuickThemeBundleSelected(classic, noBlur)).toBe(false);

    const oled = QUICK_THEME_BUNDLES.find((b) => b.id === 'oled-minimal')!;
    const wrongDensity = {
      ...createDefaultUiCustomization(),
      accentColor: '#06b6d4',
      themeMode: 'amoled' as const,
      waveformStyle: 'minimal' as const,
      density: 'comfortable' as const,
      glassBlur: false,
    };
    expect(isQuickThemeBundleSelected(oled, wrongDensity)).toBe(false);

    const graphite = QUICK_THEME_BUNDLES.find((b) => b.id === 'studio-graphite')!;
    const wrongBorder = {
      ...createDefaultUiCustomization(),
      accentColor: '#10b981',
      themeMode: 'graphite' as const,
      waveformStyle: 'classic' as const,
      cardBorderLevel: 'crisp' as const,
      glassBlur: true,
    };
    expect(isQuickThemeBundleSelected(graphite, wrongBorder)).toBe(false);
  });
});
