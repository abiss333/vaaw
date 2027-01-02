import React from 'react';
import { Pause, Play, Shuffle } from 'lucide-react';
import { Tooltip } from './Tooltip';

export interface PageHeroProps {
  /** Компактная шапка раздела: вдвое ниже (обложка 5.5rem, заголовок 1.85rem). Главный экран волны остаётся крупным. */
  compact?: boolean;
  /** Обложка страницы: узел сам задаёт размер (компактно 5.5rem², крупно 10.5rem², radius-panel, тень). */
  cover: React.ReactNode;
  /** coverPosition="end" — обложка справа (коллаж «Моей волны»), по умолчанию слева. */
  coverPosition?: 'start' | 'end';
  /** Верхняя строка над заголовком; необязательна (без неё заголовок — первый). */
  kicker?: React.ReactNode;
  title: React.ReactNode;
  /** Подсказка полного заголовка; для строкового title берётся сам title. */
  titleLabel?: string;
  meta?: React.ReactNode;
  onPlayAll?: () => void;
  playAllLabel?: string;
  /** aria-label кнопки действия (по умолчанию — видимая подпись). */
  playAllAriaLabel?: string;
  playing?: boolean;
  playAllDisabled?: boolean;
  onShuffle?: () => void;
  shuffleLabel?: string;
  shuffleDisabled?: boolean;
  /** Дополнительные кнопки после shuffle (например, «Настроить» у волны). */
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Герой страницы-коллекции (этап 2, «стекло + обложка»): не карточка — лежит прямо
 * на фоне окна. Обложка + кикер + крупный заголовок + строка меты + кнопки действий.
 */
export const PageHero: React.FC<PageHeroProps> = ({
  compact = false,
  cover,
  coverPosition = 'start',
  kicker,
  title,
  titleLabel,
  meta,
  onPlayAll,
  playAllLabel,
  playAllAriaLabel,
  playing = false,
  playAllDisabled = false,
  onShuffle,
  shuffleLabel,
  shuffleDisabled = false,
  children,
  className,
  style,
}) => {
  const coverBox = <div className="shrink-0">{cover}</div>;
  const heading = (
    <h1 className={`page-hero-title${compact ? ' page-hero-title-compact' : ''} ${compact ? 'mt-1.5 text-[1.85rem] leading-[1.15]' : 'mt-3 text-[3.25rem] leading-[1.12]'} pb-[0.08em] text-white line-clamp-2 break-words font-bold tracking-[-0.03em]`}>{title}</h1>
  );
  const label = titleLabel ?? (typeof title === 'string' ? title : undefined);
  return (
    <section style={style} className={`flex items-center ${compact ? 'gap-4' : 'gap-6'} rounded-[var(--radius-panel)] ${className ?? ''}`}>
      {coverPosition === 'start' && coverBox}
      <div className="min-w-0 flex-1">
        {kicker && <p className="text-[12px] font-bold tracking-[0.14em] text-[color:var(--wc-accent)]">{kicker}</p>}
        {label ? (
          <Tooltip label={label} className="block w-full min-w-0">{heading}</Tooltip>
        ) : (
          heading
        )}
        {meta && (
          <div className={`${compact ? 'mt-1.5' : 'mt-2.5'} text-sm text-[color:var(--text-secondary)] tabular-nums`}>{meta}</div>
        )}
        {(onPlayAll || onShuffle || children) && (
          <div className={`${compact ? 'mt-4' : 'mt-6'} flex flex-wrap items-center gap-3`}>
            {onPlayAll && (
              <button
                type="button"
                onClick={onPlayAll}
                disabled={playAllDisabled}
                aria-label={playAllAriaLabel}
                className="h-[2.75rem] px-6 rounded-full bg-[var(--wc-accent)] text-[color:var(--on-accent)] text-[15px] font-extrabold flex items-center gap-2.5 shadow-lg transition hover:brightness-110 disabled:opacity-40 cursor-pointer"
              >
                {playing ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
                {playAllLabel}
              </button>
            )}
            {onShuffle && (
              <Tooltip label={shuffleLabel ?? ''}>
                <button
                  type="button"
                  onClick={onShuffle}
                  disabled={shuffleDisabled}
                  aria-label={shuffleLabel}
                  className="glass w-[2.75rem] h-[2.75rem] rounded-full flex items-center justify-center text-white hover:bg-white/[0.08] transition disabled:opacity-40 cursor-pointer"
                >
                  <Shuffle className="w-[18px] h-[18px]" />
                </button>
              </Tooltip>
            )}
            {children}
          </div>
        )}
      </div>
      {coverPosition === 'end' && coverBox}
    </section>
  );
};
