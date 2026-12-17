/**
 * Слёт сессии SoundCloud (401 mid-session).
 *
 * Правила показа:
 * - окно «Нужно войти снова» показывается РОВНО ОДИН РАЗ за «эпизод»
 *   (эпизод = непрерывный период, когда токен отклонён);
 * - после успешного повторного входа контроллер сбрасывается — следующий 401
 *   покажет окно снова;
 * - демо-режим и обычный «никогда не входил» не считаются истёкшей сессией;
 * - текущий трек не прерывается: окно — это только UI-подсказка, состояние
 *   воспроизведения и очередь этим модулем не трогаются.
 */

export interface SessionExpiryProbe {
  isAuthenticated: boolean;
  isDemoMode: boolean;
  error?: string | null;
}

/** Похоже ли состояние авторизации на отклонённую сессию (HTTP 401). */
export function isSessionExpired(state: SessionExpiryProbe): boolean {
  if (state.isAuthenticated || state.isDemoMode) return false;
  return typeof state.error === 'string' && state.error.includes('HTTP 401');
}

/**
 * Контент можно показывать как при входе, так и при истёкшей сессии —
 * вкладка, очередь и воспроизведение сохраняются, пока пользователь не войдёт.
 */
export function isSessionContentAllowed(canLoadAccountData: boolean, expired: boolean): boolean {
  return canLoadAccountData || expired;
}

export type SessionExpiryEffect = 'show' | null;

export class SessionExpiryController {
  /** Показывали ли уже окно в текущем эпизоде отклонения сессии. */
  private promptShownForOpenEpisode = false;

  /** Состояние после обновления авторизации: 'show' — открыть окно, null — не менять. */
  update(state: SessionExpiryProbe): SessionExpiryEffect {
    if (state.isAuthenticated || state.isDemoMode) {
      // Повторный вход состоялся — эпизод закрыт, следующий 401 покажет окно снова.
      this.promptShownForOpenEpisode = false;
      return null;
    }
    if (!isSessionExpired(state)) return null;
    if (this.promptShownForOpenEpisode) return null;
    this.promptShownForOpenEpisode = true;
    return 'show';
  }

  /** Пользователь закрыл окно — не показывать повторно в этом эпизоде. */
  dismiss(): void {
    this.promptShownForOpenEpisode = true;
  }
}
