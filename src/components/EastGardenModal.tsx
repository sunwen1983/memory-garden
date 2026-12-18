import { useEffect } from 'react';
import { UI_COPY, pickText } from '../lib/i18n';
import type { LocaleMode } from '../types';

interface EastGardenModalProps {
  open: boolean;
  plantedCount: number;
  totalSpots: number;
  locale: LocaleMode;
  onClose: () => void;
}

export function EastGardenModal({
  open,
  plantedCount,
  totalSpots,
  locale,
  onClose,
}: EastGardenModalProps) {
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const clampedPlanted = Math.min(Math.max(0, plantedCount), totalSpots);
  const isFull = clampedPlanted >= totalSpots;
  const pct = totalSpots > 0 ? Math.round((clampedPlanted / totalSpots) * 100) : 0;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="east-garden-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-card east-garden-modal-card">
        <div className="modal-header">
          <div className="east-garden-title-group">
            <h2 id="east-garden-modal-title">{pickText(UI_COPY.eastGardenTitle, locale)}</h2>
            <span className="east-garden-badge">
              ✦ {pickText(UI_COPY.eastGardenComingSoon, locale)}
            </span>
          </div>
          <button
            type="button"
            className="icon-close"
            onClick={onClose}
            aria-label={pickText(UI_COPY.close, locale)}
          >
            ×
          </button>
        </div>

        <p className="east-garden-body">
          {pickText(isFull ? UI_COPY.eastGardenFullBody : UI_COPY.eastGardenTeaserBody, locale)}
        </p>

        <div className="east-garden-progress">
          <div className="east-garden-progress-header">
            <span>{pickText(UI_COPY.eastGardenPlantedLabel, locale)}</span>
            <strong>
              {clampedPlanted} / {totalSpots}
            </strong>
          </div>
          <div className="east-garden-progress-track" aria-hidden="true">
            <span className="east-garden-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="primary-btn" onClick={onClose}>
            {pickText(UI_COPY.close, locale)}
          </button>
        </div>
      </div>
    </div>
  );
}
