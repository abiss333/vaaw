import { t } from '../i18n';

/** Таймер сна. Чистые функции для UI и тестов. */

export const SLEEP_TIMER_MINUTES = [15, 30, 60] as const;
export type SleepTimerMinutes = (typeof SLEEP_TIMER_MINUTES)[number];
export type SleepTimerSetting = SleepTimerMinutes | 'track' | null;

/** Оставшееся время вида «14:32» (час показывается как «1:05:00»). */
export function formatSleepRemaining(msLeft: number): string {
  const totalSeconds = Math.max(0, Math.floor(msLeft / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function sleepTimerDescription(setting: SleepTimerSetting): string {
  if (setting === null) return t('player.sleepTimerOff');
  if (setting === 'track') return t('player.sleepTimerAfterTrack');
  return t('player.sleepTimerAfterMinutes', { minutes: setting });
}
