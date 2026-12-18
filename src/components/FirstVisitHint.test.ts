import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { StorageLike } from '../lib/storage';
import {
  FIRST_VISIT_HINT_STORAGE_KEY,
  FirstVisitHint,
  dismissFirstVisitHint,
  isFirstVisitHintDismissed,
} from './FirstVisitHint';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('FirstVisitHint persistence and rendering', () => {
  it('persists dismissal in storage under a stable key and handles null/throwing storage safely', () => {
    const storage = createMemoryStorage();
    expect(isFirstVisitHintDismissed(storage)).toBe(false);

    dismissFirstVisitHint(storage);
    expect(storage.getItem(FIRST_VISIT_HINT_STORAGE_KEY)).toBe('1');
    expect(isFirstVisitHintDismissed(storage)).toBe(true);

    // Null storage (e.g. SSR or restricted environment) stays safe
    expect(isFirstVisitHintDismissed(null)).toBe(false);
    expect(() => dismissFirstVisitHint(null)).not.toThrow();

    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(isFirstVisitHintDismissed(throwingStorage)).toBe(false);
    expect(() => dismissFirstVisitHint(throwingStorage)).not.toThrow();
  });

  it('renders nothing when closed, and renders bilingual copy with dismiss button when open', () => {
    const closedHtml = renderToStaticMarkup(
      createElement(FirstVisitHint, {
        open: false,
        locale: 'en',
        onDismiss: () => {},
      }),
    );
    expect(closedHtml).toBe('');

    const enHtml = renderToStaticMarkup(
      createElement(FirstVisitHint, {
        open: true,
        locale: 'en',
        onDismiss: () => {},
      }),
    );
    expect(enHtml).toContain('Plant anywhere in the garden');
    expect(enHtml).toContain('stone ring');
    expect(enHtml).toContain('Got it');

    const zhHtml = renderToStaticMarkup(
      createElement(FirstVisitHint, {
        open: true,
        locale: 'zh',
        onDismiss: () => {},
      }),
    );
    expect(zhHtml).toContain('在花园里随处种下记忆');
    expect(zhHtml).toContain('空石环');
    expect(zhHtml).toContain('知道了');

    const bilingualHtml = renderToStaticMarkup(
      createElement(FirstVisitHint, {
        open: true,
        locale: 'bilingual',
        onDismiss: () => {},
      }),
    );
    expect(bilingualHtml).toContain('在花园里随处种下记忆');
    expect(bilingualHtml).toContain('Plant anywhere in the garden');
    expect(bilingualHtml).toContain('知道了');
    expect(bilingualHtml).toContain('Got it');
  });
});
