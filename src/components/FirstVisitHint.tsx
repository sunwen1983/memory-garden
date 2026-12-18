import { UI_COPY, pickText } from '../lib/i18n';
import type { StorageLike } from '../lib/storage';
import type { LocaleMode } from '../types';

export const FIRST_VISIT_HINT_STORAGE_KEY = 'memory-garden:first-visit-hint-dismissed:v1';

function resolveDefaultStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isFirstVisitHintDismissed(storage?: StorageLike | null): boolean {
  const target = resolveDefaultStorage(storage);
  if (!target) return false;
  try {
    return target.getItem(FIRST_VISIT_HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissFirstVisitHint(storage?: StorageLike | null): void {
  const target = resolveDefaultStorage(storage);
  if (!target) return;
  try {
    target.setItem(FIRST_VISIT_HINT_STORAGE_KEY, '1');
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}

interface FirstVisitHintProps {
  open: boolean;
  locale: LocaleMode;
  onDismiss: () => void;
}

export function FirstVisitHint({ open, locale, onDismiss }: FirstVisitHintProps) {
  if (!open) return null;

  return (
    <div
      className="first-visit-hint"
      role="region"
      aria-label={pickText(UI_COPY.firstVisitHintTitle, locale)}
    >
      <div className="first-visit-hint-copy">
        <strong className="first-visit-hint-title">
          {pickText(UI_COPY.firstVisitHintTitle, locale)}
        </strong>
        <p className="first-visit-hint-body">{pickText(UI_COPY.firstVisitHintBody, locale)}</p>
      </div>
      <div className="first-visit-hint-actions">
        <button type="button" className="secondary-btn first-visit-dismiss-btn" onClick={onDismiss}>
          {pickText(UI_COPY.firstVisitHintDismiss, locale)}
        </button>
        <button
          type="button"
          className="icon-close"
          onClick={onDismiss}
          aria-label={pickText(UI_COPY.close, locale)}
        >
          ×
        </button>
      </div>
    </div>
  );
}
