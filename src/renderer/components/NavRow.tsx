import React from 'react';
import { ChevronDown } from 'lucide-react';
import { Tooltip } from './Tooltip';

/**
 * Единая строка навигации приложения: основная навигация сайдбара и
 * подменю разделов настроек выглядят одинаково (фикс этап 4).
 * Высота строки берётся из плотности оформления, активная строка —
 * акцентная заливка; в компактном сайдбаре — квадрат 2.5rem с иконкой
 * 1.25rem по центру без плашки (этап B), активная строка целиком
 * акцентная, как плашка её иконки в обычном режиме.
 */
export interface NavRowProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  /** Узкий (компактный) сайдбар: активная строка заливается акцентом целиком. */
  compact?: boolean;
  /** Плотность из настроек оформления: у компактной строки высота 2rem вместо 2.5rem. */
  density?: 'comfortable' | 'compact';
  /** Акцентный цвет; по умолчанию — глобальный --wc-accent. */
  accent?: string;
  icon?: React.ReactNode;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}

/** Плашка иконки пункта меню: у активного пункта — акцентная заливка (--on-accent). */
export const NavIconTile: React.FC<{ active: boolean; accentColor?: string; children: React.ReactNode }> = ({
  active,
  accentColor,
  children,
}) => (
  <span
    className={`w-[1.75rem] h-[1.75rem] rounded-lg flex items-center justify-center shrink-0 ${
      active ? '' : 'bg-white/[0.05] text-[color:var(--text-muted)]'
    }`}
    style={active ? { backgroundColor: accentColor ?? 'var(--wc-accent)', color: 'var(--on-accent)' } : undefined}
  >
    {children}
  </span>
);

export const NavRow: React.FC<NavRowProps> = ({
  active = false,
  compact = false,
  density = 'comfortable',
  accent,
  icon,
  trailing,
  children,
  className = '',
  style,
  type = 'button',
  ...rest
}) => {
  const accentVar = accent ?? 'var(--wc-accent)';
  const activeStyle: React.CSSProperties | undefined = active
    ? compact
      ? {
          backgroundColor: accentVar,
          color: 'var(--on-accent)',
          borderColor: `color-mix(in srgb, ${accentVar} 45%, transparent)`,
        }
      : {
          background: `color-mix(in srgb, ${accentVar} 14%, transparent)`,
          color: `color-mix(in srgb, ${accentVar} 70%, white)`,
          borderColor: `color-mix(in srgb, ${accentVar} 45%, transparent)`,
        }
    : undefined;
  const button = (
    <button
      type={type}
      {...rest}
      style={{ ...activeStyle, ...style }}
      className={
        (compact
          ? 'nav-row relative mx-auto flex h-[2.5rem] w-[2.5rem] items-center justify-center rounded-[0.75rem] px-0 '
          : `nav-row relative w-full flex items-center justify-between gap-2 px-2.5 ${density === 'compact' ? 'h-8' : 'h-[2.5rem]'} rounded-[0.75rem] `) +
        'text-[13px] font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ' +
        (active ? 'is-active-nav' : 'text-[color:var(--text-secondary)] hover:text-white hover:bg-white/[0.06]') +
        (className ? ` ${className}` : '')
      }
    >
      <span className="sidebar-nav-iconwrap flex items-center gap-2.5 min-w-0">
        {icon ? (
          compact ? (
            // Компакт: голый значок 1.25rem по центру квадрата, без плашки (этап B).
            <span className="flex items-center justify-center [&>svg]:h-[1.25rem] [&>svg]:w-[1.25rem]">{icon}</span>
          ) : (
            <NavIconTile active={active} accentColor={accent}>
              {icon}
            </NavIconTile>
          )
        ) : null}
        <span className="sidebar-nav-label truncate">{children}</span>
      </span>
      {trailing}
    </button>
  );
  // Свёрнутый сайдбар: подпись скрыта, вместо неё подсказка по иконке.
  const tooltipLabel = compact
    ? (typeof rest['aria-label'] === 'string' && rest['aria-label'] ? rest['aria-label'] : typeof children === 'string' ? children : undefined)
    : undefined;
  return tooltipLabel ? <Tooltip label={tooltipLabel} className="block w-full">{button}</Tooltip> : button;
};

/** Подпись раздела навигации («Альбомы», «Плейлисты»): общий кикер сайдбара.
 * С onToggle заголовок становится кнопкой сворачивания: шеврон, название, счётчик справа. */
export const SectionLabel: React.FC<{
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  collapsed?: boolean;
  onToggle?: () => void;
  count?: number;
}> = ({ children, action, className = '', collapsed = false, onToggle, count }) => {
  const textCls = 'text-[10px] font-bold uppercase tracking-[0.22em] text-[color:var(--text-muted)]';
  if (onToggle) {
    return (
      <div className={`flex items-center gap-1 ${textCls} ${className}`}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          className="flex flex-1 min-w-0 items-center gap-1.5 text-left cursor-pointer transition hover:text-white"
        >
          <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${collapsed ? '-rotate-90' : ''}`} />
          <span className="flex-1 min-w-0 truncate">{children}</span>
          {count !== undefined && <span className="tabular-nums shrink-0">{count}</span>}
        </button>
        {action}
      </div>
    );
  }
  return (
    <div className={`flex items-center justify-between gap-2 ${textCls} ${className}`}>
      <span>{children}</span>
      {action}
    </div>
  );
};
