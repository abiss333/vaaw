import React, { useEffect, useRef, useState } from 'react';
import { useNetworkEpoch } from '../utils/networkEpoch';

interface ArtworkImageProps {
  /** Уже подготовленный URL (getHighResArtwork и т.п.). Пустая строка — сразу заглушка. */
  src?: string | null;
  alt?: string;
  /** Текст для инициалов в заглушке (название трека/плейлиста, имя пользователя). */
  fallbackText: string;
  /** Классы размера и скругления (w-… h-… rounded-… object-cover…). */
  className?: string;
  loading?: 'lazy' | 'eager';
  /** Что показывать после исчерпания попыток: инициалы (по умолчанию) или акцентный градиент (баннер). */
  fallbackMode?: 'initials' | 'gradient';
  /** object-position для img (например '50% 25%' для баннера). По умолчанию центр. */
  imgObjectPosition?: string;
  /** object-fit для img: 'cover' по умолчанию; 'contain' показывает картинку целиком (баннер). */
  imgObjectFit?: 'cover' | 'contain';
}

function hashString(text: string): number {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function initialsOf(text: string): string {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

// Успешно загруженные за сессию URL: повторный рендер не уходит в скелетон и не мигает.
// Ограничиваем объём (по старшинству вставки), чтобы бесконечная лента не раздувала память.
const loadedArtworkCache = new Set<string>();
const ARTWORK_CACHE_LIMIT = 500;
function rememberLoadedArtwork(url: string): void {
  loadedArtworkCache.add(url);
  if (loadedArtworkCache.size > ARTWORK_CACHE_LIMIT) {
    const oldest = loadedArtworkCache.keys().next().value;
    if (oldest !== undefined) loadedArtworkCache.delete(oldest);
  }
}

/** Максимум ожидания сетевой обложки: инициалы/градиент показываем только после исчерпания попыток и не раньше этого срока. */
export const ARTWORK_LOAD_TIMEOUT_MS = 15_000;
/** Паузы перед повторными попытками: после ошибки — 1 с, 3 с и 8 с (всего до 4 загрузок). */
export const ARTWORK_RETRY_DELAYS_MS = [1_000, 3_000, 8_000] as const;
/** Всего попыток загрузки: первая + повторы по ARTWORK_RETRY_DELAYS_MS. */
export const ARTWORK_MAX_ATTEMPTS = ARTWORK_RETRY_DELAYS_MS.length + 1;
/** Только для тестов: очистить кэш успешных загрузок сессии. */
export function clearArtworkSessionCache(): void {
  loadedArtworkCache.clear();
}

const stripQuery = (url: string): string => url.split('#')[0].split('?')[0];

/** Статус ответа по URL (если Chromium его отдаёт через Resource Timing): иначе null. */
function probeHttpStatus(url: string): number | null {
  try {
    if (typeof performance === 'undefined' || typeof performance.getEntriesByName !== 'function') {
      return null;
    }
    const entries = performance.getEntriesByName(url) as Array<PerformanceResourceTiming & { responseStatus?: number }>;
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const status = entries[i]?.responseStatus;
      if (typeof status === 'number' && Number.isFinite(status) && status > 0) return status;
    }
    return null;
  } catch {
    return null;
  }
}

/** Отладочный лог: URL без query, статус, тип ошибки, номер попытки. Без токенов и полных ссылок. */
function logArtwork(event: string, url: string | null | undefined, status: number | null, detail: string): void {
  if (typeof console === 'undefined') return;
  const safe = url ? stripQuery(url) : 'null';
  console.debug(`[artwork] ${event} url=${safe} status=${status ?? 'unknown'} ${detail}`);
}

/**
 * Единая картинка обложки/аватара.
 *
 * Поведение при сетевом URL:
 *  - попытка 1 сразу; после ошибки — повторы с паузами 1 с, 3 с и 8 с;
 *  - «зависшая» загрузка прерывается через 15 с и считается неудачной попыткой
 *    (следующий повтор — по той же лестнице пауз);
 *  - заглушка (инициалы/градиент) показывается только после исчерпания попыток
 *    и не раньше 15 секунд с момента начала загрузки — медленная обложка успевает показаться;
 *  - успешный URL запоминается в памяти сессии: списки не мигают при повторном открытии;
 *  - сброс происходит при смене src, при перемонтировании и при смене эпохи сети
 *    (подключение прокси / online / возврат фокуса): обложки, умершие до готовности
 *    сети, пробуют загрузиться заново, а не остаются заглушками навсегда.
 */
export const ArtworkImage: React.FC<ArtworkImageProps> = ({
  src,
  alt,
  fallbackText,
  className,
  loading = 'lazy',
  fallbackMode = 'initials',
  imgObjectPosition = '50% 50%',
  imgObjectFit = 'cover',
}) => {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(() => Boolean(src && loadedArtworkCache.has(src)));
  // Ленивая картинка вне экрана ещё не грузится — таймаут запускаем только рядом с экраном
  const [inView, setInView] = useState(loading === 'eager');
  const [attempt, setAttempt] = useState(0);
  const loadedRef = useRef(Boolean(src && loadedArtworkCache.has(src)));
  const startRef = useRef(Date.now());
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const failTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
    if (failTimerRef.current !== null) window.clearTimeout(failTimerRef.current);
    retryTimerRef.current = null;
    failTimerRef.current = null;
  };

  const text = (fallbackText || '?').trim() || '?';
  const hue = hashString(text) % 360;

  // Инициалы показываем только спустя 15 с от начала загрузки (даже если попытки исчерпались раньше).
  const exhaustToFailure = () => {
    const remaining = Math.max(0, ARTWORK_LOAD_TIMEOUT_MS - (Date.now() - startRef.current));
    if (failTimerRef.current !== null) window.clearTimeout(failTimerRef.current);
    failTimerRef.current = window.setTimeout(() => setFailed(true), remaining);
  };

  useEffect(() => {
    setInView(loading === 'eager');
    if (loading === 'eager') return undefined;
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [src, loading]);

  // Полный сброс при смене адреса или появлении в экране: новая загрузка с первой попытки.
  useEffect(() => {
    startRef.current = Date.now();
    const cached = Boolean(src && loadedArtworkCache.has(src));
    clearTimers();
    setAttempt(0);
    setFailed(false);
    setLoaded(cached);
    loadedRef.current = cached;
    return clearTimers;
  }, [src, inView]);

  // Watchdog одной попытки: зависшая загрузка (прокси ещё не подключён, CDN молчит)
  // прерывается через 15 с и уходит в следующую попытку по лестнице пауз handleError не нужен —
  // перемонтирование <img> по ключу попытки само отменяет висящий запрос.
  useEffect(() => {
    if (!src || src.startsWith('data:') || !inView || loadedArtworkCache.has(src)) return undefined;
    failTimerRef.current = window.setTimeout(() => {
      if (loadedRef.current) return;
      const status = probeHttpStatus(src);
      if (attempt < ARTWORK_RETRY_DELAYS_MS.length) {
        logArtwork('timeout-retry', src, status, `attempt=${attempt + 1}/${ARTWORK_MAX_ATTEMPTS} timeout=${ARTWORK_LOAD_TIMEOUT_MS}ms`);
        setAttempt((value) => value + 1);
        return;
      }
      logArtwork('timeout', src, status, `attempt=${attempt + 1}/${ARTWORK_MAX_ATTEMPTS} timeout=${ARTWORK_LOAD_TIMEOUT_MS}ms exhausted`);
      setFailed(true);
    }, ARTWORK_LOAD_TIMEOUT_MS);
    return () => {
      if (failTimerRef.current !== null) window.clearTimeout(failTimerRef.current);
      failTimerRef.current = null;
    };
  }, [src, inView, attempt]);

  // Смена эпохи сети (прокси подключился / online / фокус окна): картинки в failed
  // и незавершённой лестнице повторов сбрасываются и грузятся заново с первой попытки.
  const networkEpoch = useNetworkEpoch();
  const seenEpochRef = useRef(networkEpoch);
  const failedRef = useRef(failed);
  failedRef.current = failed;
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;
  useEffect(() => {
    if (networkEpoch === seenEpochRef.current) return;
    seenEpochRef.current = networkEpoch;
    if (!failedRef.current && attemptRef.current === 0) return;
    if (!src || src.startsWith('data:')) return;
    startRef.current = Date.now();
    clearTimers();
    setAttempt(0);
    setFailed(false);
    setLoaded(Boolean(loadedArtworkCache.has(src)));
    loadedRef.current = Boolean(loadedArtworkCache.has(src));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [networkEpoch, src]);

  const handleLoad = () => {
    loadedRef.current = true;
    setLoaded(true);
    if (src) rememberLoadedArtwork(src);
    clearTimers();
  };

  const handleError = () => {
    const status = probeHttpStatus(src ?? '');
    if (attempt < ARTWORK_RETRY_DELAYS_MS.length) {
      logArtwork('retry', src, status, `attempt=${attempt + 1}/${ARTWORK_MAX_ATTEMPTS} failed, retry in ${ARTWORK_RETRY_DELAYS_MS[attempt]}ms`);
      retryTimerRef.current = window.setTimeout(
        () => setAttempt((value) => value + 1),
        ARTWORK_RETRY_DELAYS_MS[attempt]
      );
      return;
    }
    logArtwork('failed', src, status, `attempt=${attempt + 1}/${ARTWORK_MAX_ATTEMPTS} exhausted`);
    exhaustToFailure();
  };

  if (!src) {
    if (typeof console !== 'undefined') {
      console.debug(`[artwork] null src fallbackText="${text}" data=null in payload`);
    }
    if (fallbackMode === 'gradient') {
      return (
        <div
          aria-hidden="true"
          className={`select-none ${className || ''}`}
          style={{
            background: `linear-gradient(135deg, color-mix(in srgb, var(--wc-accent) 55%, #14141c) 0%, color-mix(in srgb, var(--wc-accent) 18%, #0c0c12) 100%)`,
          }}
        />
      );
    }
    return (
      <div
        aria-hidden="true"
        className={`flex items-center justify-center select-none font-bold text-white/90 ${className || ''}`}
        style={{
          containerType: 'inline-size',
          background: `linear-gradient(150deg, hsl(${hue} 55% 46%) 0%, hsl(${(hue + 45) % 360} 50% 26%) 100%)`,
          textShadow: '0 1px 3px rgba(0,0,0,0.45)',
        }}
      >
        <span style={{ fontSize: '44cqi', lineHeight: 1 }}>{initialsOf(text)}</span>
      </div>
    );
  }

  if (failed) {
    if (fallbackMode === 'gradient') {
      return (
        <div
          aria-hidden="true"
          className={`select-none ${className || ''}`}
          style={{
            background: `linear-gradient(135deg, color-mix(in srgb, var(--wc-accent) 55%, #14141c) 0%, color-mix(in srgb, var(--wc-accent) 18%, #0c0c12) 100%)`,
          }}
        />
      );
    }
    return (
      <div
        aria-hidden="true"
        className={`flex items-center justify-center select-none font-bold text-white/90 ${className || ''}`}
        style={{
          containerType: 'inline-size',
          background: `linear-gradient(150deg, hsl(${hue} 55% 46%) 0%, hsl(${(hue + 45) % 360} 50% 26%) 100%)`,
          textShadow: '0 1px 3px rgba(0,0,0,0.45)',
        }}
      >
        <span style={{ fontSize: '44cqi', lineHeight: 1 }}>{initialsOf(text)}</span>
      </div>
    );
  }

  const isDataUri = typeof src === 'string' && src.startsWith('data:');

  // data:-URI (все демо-обложки и плейсхолдеры) декодируются практически синхронно — рендерим
  // картинку сразу и без скелетона, иначе между ранами снимков всплывает ~1% пикселей
  if (isDataUri) {
    return (
      <span className={`relative inline-block overflow-hidden align-middle ${className || ''}`}>
        <img
          src={src}
          alt={alt || ''}
          loading={loading}
          decoding="sync"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          style={{ objectPosition: imgObjectPosition }}
          className={`absolute inset-0 w-full h-full ${imgObjectFit === 'contain' ? 'object-contain' : 'object-cover'}`}
        />
      </span>
    );
  }

  // Пока картинка грузится — пульсирующая плитка-скелет с теми же инициалами: вместо пустого чёрного квадрата и скачка вёрстки
  return (
    <span ref={wrapRef} className={`relative inline-block overflow-hidden align-middle ${className || ''}`}>
      {!loaded && fallbackMode !== 'gradient' && (
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center select-none font-bold text-white/50 animate-pulse"
          style={{
            containerType: 'inline-size',
            background: `linear-gradient(150deg, hsl(${hue} 45% 30%) 0%, hsl(${(hue + 45) % 360} 45% 18%) 100%)`,
          }}
        >
          <span style={{ fontSize: '40cqi', lineHeight: 1 }}>{initialsOf(text)}</span>
        </span>
      )}
      {!loaded && fallbackMode === 'gradient' && (
        <span
          aria-hidden="true"
          className="absolute inset-0 animate-pulse block"
          style={{ background: 'linear-gradient(135deg, color-mix(in srgb, var(--wc-accent) 30%, #101018) 0%, #0c0c12 100%)' }}
        />
      )}
      <img
        // key по попытке: повтор после ошибки перемонтирует img и уходит за обложкой заново
        key={`${src}#${attempt}`}
        src={src}
        alt={alt || ''}
        loading={loading}
        decoding="async"
        draggable={false}
        referrerPolicy="no-referrer"
        onLoad={handleLoad}
        onError={handleError}
        style={{ objectPosition: imgObjectPosition }}
        className={`absolute inset-0 w-full h-full ${imgObjectFit === 'contain' ? 'object-contain' : 'object-cover'} transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </span>
  );
};
