import React, { useEffect, useRef, useState } from 'react';

interface ArtworkImageProps {
  /** Уже подготовленный URL (getHighResArtwork и т.п.). Пустая строка — сразу заглушка. */
  src?: string | null;
  alt?: string;
  /** Текст для инициалов в заглушке (название трека/плейлиста, имя пользователя). */
  fallbackText: string;
  /** Классы размера и скругления (w-… h-… rounded-… object-cover…). */
  className?: string;
  loading?: 'lazy' | 'eager';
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

/**
 * Единая картинка обложки/аватара: при пустой ссылке или ошибке загрузки
 * показывает градиентную плитку с инициалами — вместо чёрного кружка или битой иконки.
 */
/** Максимум ожидания сетевой обложки: дальше считаем загрузку неудачной и показываем инициалы, а не вечный скелетон. */
const ARTWORK_LOAD_TIMEOUT_MS = 10_000;

export const ArtworkImage: React.FC<ArtworkImageProps> = ({ src, alt, fallbackText, className, loading = 'lazy' }) => {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // Ленивая картинка вне экрана ещё не грузится — таймаут запускаем только рядом с экраном
  // (иначе «медленный» интерент заменял обложки на инициалы навсегда).
  const [inView, setInView] = useState(loading === 'eager');
  const loadedRef = useRef(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);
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
  useEffect(() => {
    setFailed(false);
    setLoaded(false);
    loadedRef.current = false;
    if (!src || src.startsWith('data:') || !inView) return undefined;
    // Страховка от «зависшего» <img> (прокси/VPN не отвечает и не шлёт error):
    // по таймауту уходим в заглушку с инициалами, а не оставляем плитку пустой навсегда.
    const timer = window.setTimeout(() => {
      if (!loadedRef.current) setFailed(true);
    }, ARTWORK_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [src, inView]);

  const text = (fallbackText || '?').trim() || '?';
  const hue = hashString(text) % 360;
  const showImage = src && !failed;

  if (!showImage) {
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
  // (плитка↔картинка). Для сетевых URL скелетон остаётся.
  if (showImage && isDataUri) {
    return (
      <span className={`relative inline-block overflow-hidden align-middle ${className || ''}`}>
        <img
          src={src}
          alt={alt || ''}
          loading={loading}
          decoding="sync"
          draggable={false}
          onError={() => setFailed(true)}
          className="absolute inset-0 w-full h-full object-cover"
        />
      </span>
    );
  }

  // Пока картинка грузится — пульсирующая плитка-скелет с теми же инициалами: вместо пустого чёрного квадрата и скачка вёрстки
  return (
    <span ref={wrapRef} className={`relative inline-block overflow-hidden align-middle ${className || ''}`}>
      {!loaded && (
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
      <img
        src={src}
        alt={alt || ''}
        loading={loading}
        decoding="async"
        draggable={false}
        onLoad={() => { loadedRef.current = true; setLoaded(true); }}
        onError={() => setFailed(true)}
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </span>
  );
};
