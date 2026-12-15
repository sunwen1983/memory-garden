import { SEASON_LABELS, UI_COPY, pickText } from '../lib/i18n';
import type { LocaleMode, Season } from '../types';

interface SeasonScrubberProps {
  season: Season;
  isToday: boolean;
  dusk: boolean;
  locale: LocaleMode;
  onSelectSeason: (season: Season) => void;
  onSelectToday: () => void;
  onToggleDusk: () => void;
}

const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

export function SeasonScrubber({
  season,
  isToday,
  dusk,
  locale,
  onSelectSeason,
  onSelectToday,
  onToggleDusk,
}: SeasonScrubberProps) {
  return (
    <div className="season-scrubber" role="group" aria-label="Season scrubber">
      <div className="scrubber-pills">
        {SEASONS.map((s) => {
          const active = season === s;
          return (
            <button
              key={s}
              type="button"
              className={`scrubber-btn ${active ? 'is-active' : ''}`}
              aria-pressed={active}
              onClick={() => onSelectSeason(s)}
            >
              {pickText(SEASON_LABELS[s], locale, ' ')}
            </button>
          );
        })}
      </div>

      <span className="scrubber-divider" aria-hidden="true" />

      <div className="scrubber-controls">
        <button
          type="button"
          className={`scrubber-btn ${isToday ? 'is-today' : ''}`}
          onClick={onSelectToday}
        >
          {pickText(UI_COPY.today, locale, ' ')}
        </button>

        <button
          type="button"
          className={`scrubber-btn ${dusk ? 'is-active' : ''}`}
          aria-pressed={dusk}
          onClick={onToggleDusk}
        >
          {pickText(dusk ? UI_COPY.dusk : UI_COPY.daylight, locale, ' ')}
        </button>
      </div>
    </div>
  );
}
