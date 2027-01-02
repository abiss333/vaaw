/**
 * Скелетон контентной области на время загрузки настроек/связи/авторизации.
 * Рендерится внутри той же оболочки, что и рабочий интерфейс (TitleBar + Sidebar +
 * контент + PlayerBar остаются на месте), поэтому переход скелетон → интерфейс
 * не двигает сайдбар и плеер. Текста нет: только мягкая пульсация блоков;
 * при prefers-reduced-motion пульс отключается (motion-safe).
 */
import React from 'react';

const blockClass = 'rounded-[var(--radius-panel)] bg-white/[0.055] motion-safe:animate-pulse';

export const BootSkeleton: React.FC = () => (
  <div className="flex flex-col gap-3.5 pt-1" aria-hidden="true" data-boot-skeleton>
    <div className={`${blockClass} h-28 [animation-delay:0ms]`} />
    <div className={`${blockClass} h-14 [animation-delay:120ms]`} />
    <div className={`${blockClass} h-14 [animation-delay:240ms]`} />
    <div className={`${blockClass} h-14 [animation-delay:360ms]`} />
    <div className={`${blockClass} h-14 [animation-delay:480ms]`} />
  </div>
);
