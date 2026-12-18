import { useEffect, useState } from 'react';
import { UI_COPY, pickText } from '../lib/i18n';
import type { LocaleMode } from '../types';

interface EastGardenModalProps {
  open: boolean;
  plantedCount: number;
  totalSpots: number;
  locale: LocaleMode;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

export function EastGardenModal({
  open,
  plantedCount,
  totalSpots,
  locale,
  onClose,
  onConfirm,
}: EastGardenModalProps) {
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setError(null);
      setUnlocking(false);
      return;
    }
    if (typeof window === 'undefined') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !unlocking) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, unlocking, onClose]);

  if (!open) return null;

  const clampedPlanted = Math.min(Math.max(0, plantedCount), totalSpots);
  const isFull = clampedPlanted >= totalSpots;
  const pct = totalSpots > 0 ? Math.round((clampedPlanted / totalSpots) * 100) : 0;

  const handleConfirm = async () => {
    if (unlocking) return;
    setError(null);
    setUnlocking(true);
    try {
      await onConfirm();
      onClose();
    } catch {
      setError(pickText(UI_COPY.eastGardenUnlockError, locale));
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="east-garden-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !unlocking) {
          onClose();
        }
      }}
    >
      <div className="modal-card east-garden-modal-card">
        <div className="modal-header">
          <div className="east-garden-title-group">
            <h2 id="east-garden-modal-title">{pickText(UI_COPY.eastGardenTitle, locale)}</h2>
            <span className="east-garden-badge">
              ✦ {pickText(UI_COPY.eastGardenExpansionBadge, locale)}
            </span>
          </div>
          <button
            type="button"
            className="icon-close"
            disabled={unlocking}
            onClick={onClose}
            aria-label={pickText(UI_COPY.close, locale)}
          >
            ×
          </button>
        </div>

        <p className="east-garden-body">
          {pickText(isFull ? UI_COPY.eastGardenFullBody : UI_COPY.eastGardenIntroBody, locale)}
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

        {error && (
          <p className="helper-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="ghost-btn"
            disabled={unlocking}
            onClick={onClose}
          >
            {pickText(UI_COPY.cancel, locale)}
          </button>
          <button
            type="button"
            className="primary-btn"
            disabled={unlocking}
            onClick={handleConfirm}
          >
            {pickText(
              unlocking ? UI_COPY.eastGardenUnlocking : UI_COPY.eastGardenUnlockCta,
              locale,
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
