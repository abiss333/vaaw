import React, { useEffect, useState } from 'react';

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
export const ArtworkImage: React.FC<ArtworkImageProps> = ({ src, alt, fallbackText, className, loading = 'lazy' }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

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

  return (
    <img
      src={src}
      alt={alt || ''}
      loading={loading}
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      className={`object-cover ${className || ''}`}
    />
  );
};
