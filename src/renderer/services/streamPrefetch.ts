/**
 * Пре-резолв (prefetch) потока следующего трека: прячем задержку получения URL
 * (особенно длинную при обходе региона — цепочка anon → виджет → прокси → поиск-зеркало)
 * за доигрывающим треком. Иначе при «плавной смене треков» входящий поток не успевает
 * подготовиться к концу текущего: кроссфейд не стартует вовремя, трек обрывается с
 * тишиной и резким началом следующего.
 *
 * Один слот кэша: нужен только «следующий» трек. Запись одноразовая (take) и живёт
 * не дольше TTL — подписанные URLSoundCloud короткоживущие.
 */
import type { StreamResolveResult } from '../../shared/types';

/** Сколько живёт разрешённый URL (мс). Берём с запасом до ~2 минут. */
export const PREFETCH_TTL_MS = 120_000;
/** За какое время до конца трека начинаем пре-резолв следующего (мс). */
export const PREFETCH_WINDOW_MS = 45_000;

interface PrefetchedEntry {
  trackId: number;
  stream: StreamResolveResult;
  at: number;
}

export class StreamPrefetchCache {
  private entry: PrefetchedEntry | null = null;
  private inFlight = new Map<number, Promise<void>>();

  /** Валидная (не протухшая) запись для trackId, без изъятия. */
  peek(trackId: number, now: number = Date.now()): StreamResolveResult | null {
    const current = this.entry;
    if (!current || current.trackId !== trackId) return null;
    if (now - current.at > PREFETCH_TTL_MS) {
      this.entry = null;
      return null;
    }
    return current.stream;
  }

  /** Забрать запись (одноразовое использование). */
  take(trackId: number, now: number = Date.now()): StreamResolveResult | null {
    const stream = this.peek(trackId, now);
    this.entry = null;
    return stream;
  }

  /**
   * Запустить пре-резолв. Повторный вызов для того же trackId не плодит запросы
   * (запись и незавершённый запрос оба учитываются). Ошибки проглатываются:
   * на переходе сработает обычный путь резолва.
   */
  begin(trackId: number, loader: () => Promise<StreamResolveResult>): void {
    if (this.entry?.trackId === trackId) return;
    if (this.inFlight.has(trackId)) return;
    const task = loader()
      .then((stream) => {
        this.entry = stream?.url
          ? { trackId, stream, at: Date.now() }
          : null;
      })
      .catch(() => {
        // Не мешаем обычному пути — просто не кэшируем.
      })
      .finally(() => {
        this.inFlight.delete(trackId);
      });
    this.inFlight.set(trackId, task);
  }

  /** Есть ли незавершённый запрос для trackId (для диагностики/тестов). */
  isPending(trackId: number): boolean {
    return this.inFlight.has(trackId);
  }

  clear(): void {
    this.entry = null;
    this.inFlight.clear();
  }
}
