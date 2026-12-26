import React from 'react';
import { Tooltip } from './Tooltip';

/**
 * Общая система карточек настроек (этап C): «подпись слева, элемент справа».
 * Card — панель .glass с шапкой (иконка в нейтральной вставке, акцент только
 * в цвете глифа); Row — строка 3.5rem с заголовком слева и контролом справа.
 * Отсюда импортируют ImmersiveSettings и AppearanceSection — без циклов.
 */
export const Card: React.FC<{ title: string; Icon: React.ComponentType<{ className?: string }>; accent: string; aside?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  Icon,
  accent,
  aside,
  children,
}) => (
  <section className="glass rounded-[var(--radius-panel)] overflow-hidden">
    <div className="flex items-center justify-between gap-4 px-4 py-3 border-b border-white/[0.06]">
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className="glass-inset w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
          style={{ color: accent }}
        >
          <Icon className="w-4 h-4" />
        </span>
        <Tooltip label={title} className="w-full min-w-0"><h2 className="text-[15px] font-bold text-zinc-100 truncate">{title}</h2></Tooltip>
      </div>
      {aside ? <div className="shrink-0">{aside}</div> : null}
    </div>
    <div className="divide-y divide-white/[0.05]">{children}</div>
  </section>
);

export const Row: React.FC<{ title: string; sub?: string; children: React.ReactNode; info?: string }> = ({ title, sub, children, info }) => (
  // info — имя из явного списка исключений (информационные строки «О приложении» и статус аккаунта):
  // интерактивного элемента нет осознанно; см. tests/ui/settings-stubs.spec.ts
  <div
    className="flex items-center justify-between gap-6 px-4 py-3 min-h-[3.5rem]"
    data-settings-row={info ? 'info' : 'interactive'}
    data-info-row={info}
  >
    <div className="min-w-0">
      <p className="text-[13px] font-semibold text-zinc-100 leading-snug">{title}</p>
      {sub ? <p className="mt-0.5 text-[11px] leading-snug text-[color:var(--text-muted)]">{sub}</p> : null}
    </div>
    <div className="shrink-0 flex items-center gap-2">{children}</div>
  </div>
);
