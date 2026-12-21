import React, { useEffect, useRef, useState } from 'react';
import { Heart } from 'lucide-react';

interface PopHeartProps {
  /** Текущее состояние «лайкнуто». */
  liked: boolean;
  size?: number;
  /** Явный fill для лайкнутого состояния (по умолчанию currentColor). */
  likedFill?: string;
  className?: string;
  'aria-hidden'?: boolean | 'true' | 'false';
}

/**
 * Сердце «лайка» с единым поведением: аккуратный pop только в момент переключения
 * в «лайкнуто» по действию пользователя (не при монтировании строки). Класс wc-pop
 * держится ~350 мс, чтобы анимация гарантированно доиграла даже при частых ререндерах.
 */
export const PopHeart: React.FC<PopHeartProps> = ({ liked, size = 16, likedFill = 'currentColor', className, ...rest }) => {
  const [pop, setPop] = useState(false);
  const prevLikedRef = useRef(liked);

  useEffect(() => {
    if (liked && !prevLikedRef.current) {
      setPop(true);
    }
    prevLikedRef.current = liked;
  }, [liked]);

  useEffect(() => {
    if (!pop) return undefined;
    const timer = window.setTimeout(() => setPop(false), 350);
    return () => window.clearTimeout(timer);
  }, [pop]);

  return (
    <Heart
      size={size}
      fill={liked ? likedFill : 'none'}
      aria-hidden={rest['aria-hidden'] ?? true}
      className={`${className || ''}${pop ? ' wc-pop' : ''}`.trim()}
    />
  );
};
