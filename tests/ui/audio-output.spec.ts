/**
 * «Устройство вывода звука» в Настройки → Воспроизведение (демо-режим): один кастомный дропдаун.
 * navigator.mediaDevices подменяется детерминированным списком; setSinkId записывается
 * в window.__sinkCalls — реальные аудиоустройства не нужны.
 *
 * Покрытие: список и выбор, сохранение в настройках, применение setSinkId (элементы и
 * AudioContext), обновление по devicechange, скрытые метки («Устройство N» + пояснение),
 * исчезновение устройства → «По умолчанию (системное)» + ненавязчивое уведомление;
 * обратно автоматически НЕ переключается.
 */
import { test, expect, type Page } from '@playwright/test';
import { goToScene, openDemoApp } from './helpers';

const FAKE_DEVICES = [
  { deviceId: 'speaker-1', kind: 'audiooutput', label: 'Колонки (демо)' },
  { deviceId: 'headphones-1', kind: 'audiooutput', label: 'Наушники (демо)' },
];

const STUB_TIMELINE = ({ devices, labelsHidden }: { devices: typeof FAKE_DEVICES; labelsHidden: boolean }) => {
  const list = labelsHidden
    ? devices.map((d) => ({ ...d, label: '' }))
    : devices;
  const defaultEntry = { deviceId: 'default', kind: 'audiooutput', label: labelsHidden ? '' : 'Системное устройство' };
  (window as unknown as { __fakeDevices: typeof list }).__fakeDevices = [defaultEntry, ...list];
  const calls: Array<{ target: string; sinkId: string }> = [];
  (window as unknown as { __sinkCalls: typeof calls }).__sinkCalls = calls;

  const mediaDevices = navigator.mediaDevices ?? ({} as MediaDevices);
  Object.defineProperty(navigator, 'mediaDevices', { value: mediaDevices, configurable: true });
  Object.defineProperty(mediaDevices, 'enumerateDevices', {
    value: async () => [...(window as unknown as { __fakeDevices: typeof list }).__fakeDevices],
    configurable: true,
  });
  const record = (target: string, sinkId: string) => {
    (window as unknown as { __sinkCalls: Array<{ target: string; sinkId: string }> }).__sinkCalls.push({ target, sinkId });
    return Promise.resolve();
  };
  // Переопределяем setSinkId у медиаэлементов и AudioContext — пишем вызовы, ничего не выводим.
  Object.defineProperty(HTMLMediaElement.prototype, 'setSinkId', {
    value: function (this: HTMLMediaElement, sinkId: string) { return record('media', sinkId); },
    configurable: true,
  });
  if (typeof AudioContext !== 'undefined') {
    Object.defineProperty(AudioContext.prototype, 'setSinkId', {
      value: function (sinkId: string) { return record('audioContext', sinkId); },
      configurable: true,
    });
  }
};

const installStub = async (page: Page, labelsHidden = false) => {
  await page.addInitScript(STUB_TIMELINE, { devices: FAKE_DEVICES, labelsHidden });
};

const openPlayback = async (page: Page) => {
  await openDemoApp(page, { preserveStateOnReload: true });
  await goToScene(page, 'settings');
  await page.getByRole('button', { name: 'Воспроизведение', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Устройство вывода звука' })).toBeVisible();
};
const storedSettings = (page: Page) =>
  page.evaluate(() => {
    try {
      return JSON.parse(localStorage.getItem('driftune_browser_settings_v1') ?? '{}') as Record<string, unknown>;
    } catch {
      return {};
    }
  });

const outputTrigger = (page: Page) => page.getByRole('button', { name: 'Устройство вывода звука' });

const openOutputMenu = async (page: Page): Promise<void> => {
  await outputTrigger(page).click();
  await expect(page.getByRole('listbox', { name: 'Устройство вывода звука' })).toBeVisible();
};

const pickOutput = async (page: Page, name: string): Promise<void> => {
  await openOutputMenu(page);
  await page.getByRole('option', { name }).click();
};

test('список: «По умолчанию (системное)» + найденные устройства; выбор применяется и сохраняется', async ({ page }) => {
  await installStub(page);
  await openPlayback(page);
  // стартовое значение — системное по умолчанию (подпись триггера)
  await expect(outputTrigger(page)).toContainText('По умолчанию (системное)');
  await openOutputMenu(page);
  const listbox = page.getByRole('listbox', { name: 'Устройство вывода звука' });
  await expect(listbox.getByRole('option', { name: 'По умолчанию (системное)' })).toHaveAttribute('aria-selected', 'true');
  await expect(listbox.getByRole('option', { name: 'Колонки (демо)' })).toBeVisible();
  await expect(listbox.getByRole('option', { name: 'Наушники (демо)' })).toBeVisible();
  await listbox.getByRole('option', { name: 'Наушники (демо)' }).click();

  await expect(outputTrigger(page)).toContainText('Наушники (демо)');
  const stored = await storedSettings(page);
  expect(stored.outputDeviceId).toBe('headphones-1');
  // применение дошло до движка: хотя бы один setSinkId('headphones-1') прозвучал
  const calls = await page.evaluate(() => (window as unknown as { __sinkCalls: Array<{ target: string; sinkId: string }> }).__sinkCalls);
  expect(calls.some((call) => call.sinkId === 'headphones-1')).toBe(true);

  // Воспроизведение работает с выбранным устройством: в демо кнопка «Воспроизвести»
  // отключена, пока нет трека — стартуем волну (плеер на паузе без автозапуска).
  // Из полного экрана настроек сайдбара с [data-nav] нет — возвращаемся «волной» по рейлу.
  await page.getByRole('button', { name: 'Моя волна', exact: true }).first().click();
  await expect(page.locator('[data-nav="wave"]')).toBeVisible();
  await page.getByRole('button', { name: 'Слушать волну' }).first().click();
  await expect(page.locator('button[aria-label="Пауза"]').first()).toBeVisible({ timeout: 15_000 });
  await page.locator('button[aria-label="Пауза"]').first().click();
  await page.locator('[data-nav="settings"]').click();
  await page.getByRole('button', { name: 'Воспроизведение', exact: true }).first().click();

  // Перезагрузка страницы: выбор сохранён и подхватывается
  await page.reload({ waitUntil: 'load' });
  await goToScene(page, 'settings');
  await page.getByRole('button', { name: 'Воспроизведение', exact: true }).first().click();
  await expect(outputTrigger(page)).toContainText('Наушники (демо)');
});

test('устройство исчезло → «По умолчанию (системное)» + ненавязчивое уведомление', async ({ page }) => {
  await installStub(page);
  await openPlayback(page);
  await pickOutput(page, 'Колонки (демо)');
  await expect.poll(async () => (await storedSettings(page)).outputDeviceId).toBe('speaker-1');

  // Устройство отключили: в списке остаётся только системное
  await page.evaluate(() => {
    (window as unknown as { __fakeDevices: Array<{ deviceId: string; kind: string; label: string }> }).__fakeDevices = [
      { deviceId: 'default', kind: 'audiooutput', label: 'Системное устройство' },
    ];
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
  });
  await expect(page.getByText('Выбранное устройство пропало — звук переключён на системное по умолчанию.')).toBeVisible();
  await expect(outputTrigger(page)).toContainText('По умолчанию (системное)');
  await expect.poll(async () => (await storedSettings(page)).outputDeviceId ?? null).toBeNull();

  // Устройство вернулось — обратно НЕ переключаемся без команды пользователя
  await page.evaluate((devices) => {
    (window as unknown as { __fakeDevices: typeof devices }).__fakeDevices = [
      { deviceId: 'default', kind: 'audiooutput', label: 'Системное устройство' },
      ...devices,
    ];
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
  }, FAKE_DEVICES);
  await expect(outputTrigger(page)).toContainText('По умолчанию (системное)');
  await openOutputMenu(page);
  const listbox = page.getByRole('listbox', { name: 'Устройство вывода звука' });
  await expect(listbox.getByRole('option', { name: 'По умолчанию (системное)' })).toHaveAttribute('aria-selected', 'true');
  await expect(listbox.getByRole('option', { name: 'Колонки (демо)' })).toHaveAttribute('aria-selected', 'false');
});

test('без разрешения на названия: «Устройство 1, 2…» + пояснение', async ({ page }) => {
  await installStub(page, true);
  await openPlayback(page);
  await openOutputMenu(page);
  const listbox = page.getByRole('listbox', { name: 'Устройство вывода звука' });
  await expect(listbox.getByRole('option', { name: 'Устройство 1' })).toBeVisible();
  await expect(listbox.getByRole('option', { name: 'Устройство 2' })).toBeVisible();
  await expect(listbox.getByRole('option', { name: 'Устройство 1' })).toBeDisabled();
  await expect(page.getByText(/аудио-доступ/)).toBeVisible();
});
