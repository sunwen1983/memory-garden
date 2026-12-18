import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  App,
  DEFAULT_LOCALE,
  loadGardenMemories,
  plantMemoryAndDismissHint,
  restoreSessionUser,
  shouldPromptEastGardenUnlock,
} from './App';
import {
  FIRST_VISIT_HINT_STORAGE_KEY,
  isFirstVisitHintDismissed,
} from './components/FirstVisitHint';
import type { AuthService } from './lib/auth';
import { EAST_GARDEN_ANCHORS, GARDEN_ANCHORS } from './lib/garden';
import { LocalMemoryStore, type MemoryStore, type StorageLike } from './lib/storage';

const stubAuthService: AuthService = {
  getUser: vi.fn(async () => null),
  signIn: vi.fn(async () => ({ id: 'u-1', email: 'lin@example.com' })),
  signUp: vi.fn(async () => ({ id: 'u-1', email: 'lin@example.com' })),
  signOut: vi.fn(async () => {}),
  onAuthStateChange: vi.fn(() => () => {}),
};

describe('App default locale', () => {
  it('defaults to English on initial load while keeping EN / 中文 / bilingual toggle controls', () => {
    expect(DEFAULT_LOCALE).toBe('en');

    const html = renderToStaticMarkup(createElement(App));

    // Brand heading opens in English-only, not bilingual
    expect(html).toContain('<h1 class="brand-title">Memory Garden</h1>');
    expect(html).not.toContain('记忆花园 · Memory Garden');

    // Primary CTA is English
    expect(html).toContain('+ Plant a Memory');

    // Language toggle stays functional with all 3 options, EN active by default
    expect(html).toMatch(/aria-pressed="true"[^>]*>EN<\/button>/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>中文<\/button>/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>双语<\/button>/);

    // Without backend config, no auth UI is shown and demo footer stays intact
    expect(html).not.toContain('Sign in');
    expect(html).not.toContain('Sign out');
    expect(html).toContain('Reset Demo');
  });
});

describe('App auth UI wiring', () => {
  const testConfig = {
    backendUrl: 'https://backend.example',
    publishableKey: 'pk_test',
  };

  it('shows a Sign in affordance in the top bar when backend config is present and user is signed out', () => {
    const html = renderToStaticMarkup(
      createElement(App, {
        backendConfig: testConfig,
        authService: stubAuthService,
      }),
    );

    expect(html).toContain('Sign in');
    expect(html).not.toContain('Sign out');
    expect(html).toContain('Reset Demo');
  });

  it('shows user email and Sign out in the top bar and hides Reset Demo when signed in', () => {
    const html = renderToStaticMarkup(
      createElement(App, {
        backendConfig: testConfig,
        authService: stubAuthService,
        initialUser: { id: 'u-1', email: 'lin@example.com', name: 'Lin' },
      }),
    );

    expect(html).toContain('lin@example.com');
    expect(html).toContain('Sign out');
    expect(html).not.toContain('>Sign in<');
    expect(html).not.toContain('Reset Demo');
    expect(html).toContain('Personal Cloud Garden');
  });

  it('restores a session user on mount and falls back to null when session check fails', async () => {
    const signedInAuth: AuthService = {
      ...stubAuthService,
      getUser: vi.fn(async () => ({ id: 'u-5', email: 'maya@example.com' })),
    };
    expect(await restoreSessionUser(signedInAuth)).toEqual({
      id: 'u-5',
      email: 'maya@example.com',
    });

    const failingAuth: AuthService = {
      ...stubAuthService,
      getUser: vi.fn(async () => {
        throw new Error('network timeout');
      }),
    };
    expect(await restoreSessionUser(failingAuth)).toBeNull();
  });

  it('keeps an empty cloud garden empty without seeding demo rows, and falls back to demo garden if cloud load fails', async () => {
    const demoStore = new LocalMemoryStore(null);
    const emptyCloudStore: MemoryStore = {
      list: vi.fn(async () => []),
      plant: vi.fn(),
      water: vi.fn(),
      getEastGardenUnlocked: vi.fn(async () => false),
      unlockEastGarden: vi.fn(async () => {}),
    };

    const cloudEmpty = await loadGardenMemories(emptyCloudStore, demoStore, true);
    expect(cloudEmpty).toEqual({
      memories: [],
      eastGardenUnlocked: false,
      usedFallback: false,
    });

    const brokenCloudStore: MemoryStore = {
      list: vi.fn(async () => {
        throw new Error('backend paused');
      }),
      plant: vi.fn(),
      water: vi.fn(),
      getEastGardenUnlocked: vi.fn(async () => false),
      unlockEastGarden: vi.fn(async () => {}),
    };
    const fallback = await loadGardenMemories(brokenCloudStore, demoStore, true);
    expect(fallback.usedFallback).toBe(true);
    expect(fallback.eastGardenUnlocked).toBe(false);
    expect(fallback.memories.length).toBeGreaterThanOrEqual(8);
  });
});

describe('App first-visit hint integration', () => {
  function createMemoryStorage(initial?: Record<string, string>): StorageLike {
    const map = new Map<string, string>(Object.entries(initial ?? {}));
    return {
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => {
        map.set(key, value);
      },
    };
  }

  it('shows the first-visit hint when not yet dismissed and hides it when dismissed in storage', () => {
    const freshStorage = createMemoryStorage();
    const freshHtml = renderToStaticMarkup(createElement(App, { hintStorage: freshStorage }));
    expect(freshHtml).toContain('Plant anywhere in the garden');

    const dismissedStorage = createMemoryStorage({ [FIRST_VISIT_HINT_STORAGE_KEY]: '1' });
    const dismissedHtml = renderToStaticMarkup(
      createElement(App, { hintStorage: dismissedStorage }),
    );
    expect(dismissedHtml).not.toContain('Plant anywhere in the garden');
  });

  it('dismisses and persists the first-visit hint after planting a memory', async () => {
    const storage = createMemoryStorage();
    const store = new LocalMemoryStore(null, []);

    const planted = await plantMemoryAndDismissHint(
      store,
      {
        kind: 'note',
        titleEn: 'Morning Tea',
        titleCn: '早茶',
        bodyEn: 'Quiet sunrise on the porch.',
        bodyCn: '门廊安静的日出。',
        anchorId: 'path-gate',
      },
      storage,
    );

    expect(planted.titleEn).toBe('Morning Tea');
    expect(isFirstVisitHintDismissed(storage)).toBe(true);
  });
});

describe('App East Garden expansion flow and scene switcher', () => {
  it('prompts East Garden unlock only when all 16 West plots are full and East Garden is still locked', () => {
    const fifteenWest = new Set(GARDEN_ANCHORS.slice(0, 15).map((a) => a.id));
    const allSixteenWest = new Set(GARDEN_ANCHORS.map((a) => a.id));

    expect(
      shouldPromptEastGardenUnlock({ occupiedAnchorIds: fifteenWest, eastGardenUnlocked: false }),
    ).toBe(false);
    expect(
      shouldPromptEastGardenUnlock({ occupiedAnchorIds: allSixteenWest, eastGardenUnlocked: false }),
    ).toBe(true);
    expect(
      shouldPromptEastGardenUnlock({ occupiedAnchorIds: allSixteenWest, eastGardenUnlocked: true }),
    ).toBe(false);
  });

  it('loads persisted eastGardenUnlocked state from store and infers unlock if east-* memories already exist', async () => {
    const fallbackStore = new LocalMemoryStore(null, []);
    const unlockedStore = new LocalMemoryStore(null, []);
    await unlockedStore.unlockEastGarden();

    const loadedUnlocked = await loadGardenMemories(unlockedStore, fallbackStore, false);
    expect(loadedUnlocked.eastGardenUnlocked).toBe(true);

    // Even if flag returns false, existing memory on an east-* anchor keeps East Garden unlocked
    const eastOnlyStore: MemoryStore = {
      list: async () => [
        {
          id: 'mem-east-1',
          gardenId: 'g-1',
          kind: 'note',
          titleEn: 'East Note',
          titleCn: '东园手记',
          bodyEn: '',
          bodyCn: '',
          anchorId: EAST_GARDEN_ANCHORS[0].id,
          plantSeed: 101,
          plantedAt: '2026-12-17T12:00:00Z',
          waterings: [],
        },
      ],
      plant: vi.fn(),
      water: vi.fn(),
      getEastGardenUnlocked: async () => false,
      unlockEastGarden: async () => {},
    };
    const inferred = await loadGardenMemories(eastOnlyStore, fallbackStore, true);
    expect(inferred.eastGardenUnlocked).toBe(true);
  });

  it('hides the West/East garden switcher when locked and shows West/East tabs when unlocked', () => {
    const lockedHtml = renderToStaticMarkup(
      createElement(App, { initialEastGardenUnlocked: false }),
    );
    expect(lockedHtml).not.toContain('role="tablist"');

    const unlockedHtml = renderToStaticMarkup(
      createElement(App, { initialEastGardenUnlocked: true, initialSection: 'east' }),
    );
    expect(unlockedHtml).toContain('role="tablist"');
    expect(unlockedHtml).toContain('West Garden');
    expect(unlockedHtml).toContain('East Garden');
    expect(unlockedHtml).toContain('data-garden-section="east"');
  });
});
