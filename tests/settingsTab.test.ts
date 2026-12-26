/**
 * Блок A: настройки запоминают последнюю вкладку (ui.settingsTab).
 * Нормализация/валидация + восстановление при рендере; явный переход
 * (баннер в сеть) важнее запомненной вкладки.
 */
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import {
  createDefaultUiCustomization,
  normalizeSettingsTab,
  normalizeUiCustomization,
  resetUiCustomization,
  type UiCustomizationSettings,
} from '../src/shared/customization';
import { ImmersiveSettings } from '../src/renderer/components/ImmersiveSettings';
import { setLanguage } from '../src/i18n';
import type { AppSettings } from '../src/shared/types';

describe('normalizeSettingsTab — валидация запомненной вкладки', () => {
  it('принимает существующие вкладки', () => {
    for (const tab of ['account', 'playback', 'appearance', 'network', 'about'] as const) {
      expect(normalizeSettingsTab(tab)).toBe(tab);
    }
  });

  it('отбрасывает удалённые и мусорные значения', () => {
    expect(normalizeSettingsTab('library')).toBeUndefined();
    expect(normalizeSettingsTab('')).toBeUndefined();
    expect(normalizeSettingsTab(undefined)).toBeUndefined();
    expect(normalizeSettingsTab(null)).toBeUndefined();
    expect(normalizeSettingsTab(42)).toBeUndefined();
  });

  it('normalizeUiCustomization хранит валидную и чистит невалидную', () => {
    expect(normalizeUiCustomization({ settingsTab: 'network' }).settingsTab).toBe('network');
    expect(normalizeUiCustomization({ settingsTab: 'gone' as never }).settingsTab).toBeUndefined();
    expect(normalizeUiCustomization({}).settingsTab).toBeUndefined();
  });

  it('сброс оформления не трогает запомненную вкладку и профиль прокси', () => {
    const current: UiCustomizationSettings = {
      ...createDefaultUiCustomization(),
      accentColor: '#06b6d4',
      settingsTab: 'network',
      lastProxyProfileId: 'my-node',
    };
    const reset = resetUiCustomization(current);
    expect(reset.settingsTab).toBe('network');
    expect(reset.lastProxyProfileId).toBe('my-node');
    expect(reset.accentColor).not.toBe('#06b6d4');
  });
});

const fixtureSettings = (ui: UiCustomizationSettings): AppSettings =>
  ({
    profiles: [{ id: 'direct', name: 'Напрямую', mode: 'direct', proxyUrl: '', uri: '', localPort: 17890 }],
    activeProfileId: 'direct',
    autoConnectProxy: false,
    autoBypassGeoBlocked: true,
    ui,
    shortcutBindings: {},
    bindings: {},
  } as unknown as AppSettings);

const renderSettings = (ui: UiCustomizationSettings, initialSection?: 'playback' | 'network'): string => {
  void setLanguage('ru');
  return renderToString(
    React.createElement(ImmersiveSettings, {
      settings: fixtureSettings(ui),
      connectionStatus: null,
      authState: { signedIn: false } as never,
      onSaveAndApply: async () => undefined,
      onRunDiagnostics: async () => ({}) as never,
      onImportFromUrl: async () => ({ profiles: [], importedCount: 0, sourceType: 'uri' }) as never,
      onOpenAuthModal: () => undefined,
      onOpenMyProfile: () => undefined,
      uiCustomization: ui,
      onUiCustomizationChange: () => undefined,
      initialSection,
      onNavigate: () => undefined,
      language: 'ru',
      onLanguageChange: () => undefined,
    }),
  );
};

describe('ImmersiveSettings — восстановление вкладки при входе', () => {
  it('запомненная вкладка «Воспроизведение» (горячие клавиши) открывается снова', () => {
    const html = renderSettings({ ...createDefaultUiCustomization(), settingsTab: 'playback' });
    expect(html).toContain('Горячие клавиши');
    expect(html).not.toContain('Тип маршрутизации');
  });

  it('запомненная вкладка «Сеть» открывается снова', () => {
    const html = renderSettings({ ...createDefaultUiCustomization(), settingsTab: 'network' });
    expect(html).toContain('Тип маршрутизации');
    expect(html).not.toContain('Горячие клавиши');
  });

  it('явный переход (баннер в сеть/назад) важнее запомненной вкладки', () => {
    const html = renderSettings({ ...createDefaultUiCustomization(), settingsTab: 'network' }, 'playback');
    expect(html).toContain('Горячие клавиши');
    expect(html).not.toContain('Тип маршрутизации');
  });

  it('без запомненной вкладки открывается воспроизведение, как раньше', () => {
    const html = renderSettings(createDefaultUiCustomization());
    expect(html).toContain('Горячие клавиши');
  });
});
