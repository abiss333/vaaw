import React, { useMemo, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import {
  WAVE_GENRE_GROUPS,
  WAVE_MAX_GENRES,
  WAVE_MAX_MOODS,
  WAVE_MOODS,
  filterWaveGenreOptions,
  findWaveGenreOption,
} from '../../shared/wave';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';

export interface WaveInterestsValue {
  genres: string[];
  moods: string[];
}

interface WaveInterestsPickerProps {
  genres: string[];
  moods: string[];
  onChange: (next: WaveInterestsValue) => void;
  accentColor?: string;
}

const moodOptions = WAVE_MOODS.filter((m) => m.id !== 'any');

/** Классы чипа жанра/настроения — единый источник для пикера и галереи компонентов. */
export const waveChipClass = (active: boolean, disabled: boolean) =>
  `h-8 px-3 rounded-full text-[12px] font-medium border transition ${
    active
      ? 'text-white cursor-pointer'
      : disabled
        ? 'bg-white/[0.02] border-white/[0.05] text-[color:var(--text-muted)] cursor-not-allowed'
        : 'bg-white/[0.03] border-white/[0.09] text-zinc-300 hover:text-white hover:border-white/25 cursor-pointer'
  }`;
/** Стили активного чипа (акцент с прозрачностью). */
export const waveChipStyle = (active: boolean, accent: string): React.CSSProperties | undefined =>
  active
    ? {
        background: `color-mix(in srgb, ${accent} 28%, transparent)`,
        borderColor: `color-mix(in srgb, ${accent} 62%, transparent)`,
      }
    : undefined;

/**
 * Единый выбор жанров (до 5) и настроений (до 3) для «Моей волны»:
 * поиск, группы, чипы выбранного сверху с крестиком.
 */
export const WaveInterestsPicker: React.FC<WaveInterestsPickerProps> = ({
  genres,
  moods,
  onChange,
  accentColor,
}) => {
  const [query, setQuery] = useState('');
  // Ручные переопределения сворачивания групп жанров пользователем.
  const [groupOverrides, setGroupOverrides] = useState<Partial<Record<string, boolean>>>({});
  const accent = accentColor || 'var(--wc-accent, #ff5500)';

  const trimmedQuery = query.trim().toLowerCase();
  const visibleGenres = useMemo(() => filterWaveGenreOptions(trimmedQuery), [trimmedQuery]);
  const visibleMoods = useMemo(
    () =>
      trimmedQuery
        ? moodOptions.filter((m) => m.label.toLowerCase().includes(trimmedQuery) || m.id.toLowerCase().includes(trimmedQuery))
        : moodOptions,
    [trimmedQuery]
  );

  const toggleGenre = (id: string) => {
    const next = genres.includes(id)
      ? genres.filter((g) => g !== id)
      : genres.length >= WAVE_MAX_GENRES
        ? genres
        : [...genres, id];
    onChange({ genres: next, moods });
  };
  const toggleMood = (id: string) => {
    const next = moods.includes(id)
      ? moods.filter((m) => m !== id)
      : moods.length >= WAVE_MAX_MOODS
        ? moods
        : [...moods, id];
    onChange({ genres, moods: next });
  };

  const selectedChips = [
    ...genres.map((id) => ({ kind: 'genre' as const, id, label: findWaveGenreOption(id)?.label || id })),
    ...moods.map((id) => ({ kind: 'mood' as const, id, label: moodOptions.find((m) => m.id === id)?.label || id })),
  ];
  const total = selectedChips.length;

  const chipClass = (active: boolean, disabled: boolean) => waveChipClass(active, disabled);
  const chipStyle = (active: boolean): React.CSSProperties | undefined => waveChipStyle(active, accent);

  const isGroupOpen = (groupId: string, hasSelected: boolean, isFirst: boolean) => {
    const override = groupOverrides[groupId];
    if (override !== undefined) return override;
    if (trimmedQuery) return true;
    return hasSelected || isFirst;
  };

  const renderGroups = () => {
    if (trimmedQuery && visibleGenres.length === 0 && visibleMoods.length === 0) {
      return <p className="text-xs text-[color:var(--text-muted)] py-3 text-center">{t('library.waveNotFound', { query: query.trim() })}</p>;
    }
    return (
      <>
        {WAVE_GENRE_GROUPS.map((group, groupIndex) => {
          const inGroup = visibleGenres.filter((g) => g.group === group.id);
          if (inGroup.length === 0) return null;
          const selectedInGroup = inGroup.filter((g) => genres.includes(g.id)).length;
          const open = isGroupOpen(group.id, selectedInGroup > 0, groupIndex === 0);
          return (
            <div key={group.id}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setGroupOverrides((prev) => ({ ...prev, [group.id]: !open }))}
                className="w-full flex items-center justify-between gap-2 py-1 text-left cursor-pointer group"
              >
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[color:var(--text-muted)] group-hover:text-zinc-200 transition-colors">{group.label}</span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  {selectedInGroup > 0 && (
                    <span className="inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full text-[10px] font-bold text-white tabular-nums" style={{ background: `color-mix(in srgb, ${accent} 32%, transparent)` }}>
                      {selectedInGroup}
                    </span>
                  )}
                  <ChevronDown className={`w-3.5 h-3.5 text-[color:var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
                </span>
              </button>
              {open && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {inGroup.map((g) => {
                  const active = genres.includes(g.id);
                  const disabled = !active && genres.length >= WAVE_MAX_GENRES;
                  return (
                    <Tooltip label={disabled ? t('library.waveMaxGenres', { max: WAVE_MAX_GENRES }) : g.label}><button
                      key={g.id}
                      type="button"
                      aria-pressed={active}
                      disabled={disabled}
                      onClick={() => toggleGenre(g.id)}
                      className={chipClass(active, disabled)}
                      style={chipStyle(active)}
                     
                    >
                      {g.label}
                    </button></Tooltip>
                  );
                })}
              </div>
              )}
            </div>
          );
        })}
        {visibleMoods.length > 0 && (
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[color:var(--text-muted)]">{t('library.waveMoodsSection', { max: WAVE_MAX_MOODS })}</p>
              <span className="text-[10px] text-[color:var(--text-muted)] tabular-nums">{t('library.waveMoodsSelected', { count: moods.length, max: WAVE_MAX_MOODS })}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {visibleMoods.map((m) => {
                const active = moods.includes(m.id);
                const disabled = !active && moods.length >= WAVE_MAX_MOODS;
                return (
                  <Tooltip label={disabled ? t('library.waveMaxMoods', { max: WAVE_MAX_MOODS }) : m.label}><button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    disabled={disabled}
                    onClick={() => toggleMood(m.id)}
                    className={chipClass(active, disabled)}
                    style={chipStyle(active)}
                   
                  >
                    {m.label}
                  </button></Tooltip>
                );
              })}
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="space-y-3">
      {/* Выбранное сверху с крестиком */}
      <div className="flex flex-wrap items-center gap-1.5 min-h-[32px]">
        {selectedChips.length === 0 ? (
          <span className="text-[11px] text-[color:var(--text-muted)]">{t('library.waveNothingSelected')}</span>
        ) : (
          <>
            {selectedChips.map((chip) => (
              <span
                key={`${chip.kind}:${chip.id}`}
                className="inline-flex items-center gap-1.5 h-8 pl-3 pr-1.5 rounded-full text-[11px] font-semibold text-white border"
                style={{
                  background: `color-mix(in srgb, ${accent} 30%, transparent)`,
                  borderColor: `color-mix(in srgb, ${accent} 60%, transparent)`,
                }}
              >
                {chip.label}
                <button
                  type="button"
                  onClick={() => (chip.kind === 'genre' ? toggleGenre(chip.id) : toggleMood(chip.id))}
                  aria-label={t('library.waveRemoveChipAria', { label: chip.label })}
                  className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            <span className="text-[10px] text-[color:var(--text-muted)] tabular-nums ml-1">{t('library.waveOfMax', { total, max: WAVE_MAX_GENRES + WAVE_MAX_MOODS })}</span>
          </>
        )}
      </div>

      {/* Поиск */}
      <div className="relative w-full max-w-72">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[color:var(--text-muted)] pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('library.waveFindPlaceholder')}
          aria-label={t('library.waveFindAria')}
          className="w-full h-9 pl-10 pr-9 rounded-xl bg-black/40 border border-white/10 text-xs text-white placeholder:text-[color:var(--text-muted)] outline-none focus:border-white/25"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={t('library.waveClearSearchAria')}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center text-[color:var(--text-muted)] hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_17%,transparent)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="space-y-3">{renderGroups()}</div>
    </div>
  );
};
