import { describe, expect, it } from 'vitest';
import { findAnchor, growthStage, isAnniversaryBloom, seasonFromDate } from './garden';
import { createDemoSeedMemories } from './seed';
import { resolveBackendConfig } from './backendConfig';
import {
  AmplifyMediaStore,
  AmplifyMemoryStore,
  BedrockCaptionService,
  LocalCaptionService,
  LocalMediaStore,
  createGardenStores,
  LocalMemoryStore,
  type StorageLike,
} from './storage';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('LocalMemoryStore', () => {
  it('plants a new memory, persists it across store instances, and advances stage when watered', async () => {
    const backing = createMemoryStorage();
    const plantedAt = '2026-12-15T12:00:00Z';
    const storeA = new LocalMemoryStore(backing, []);

    const created = await storeA.plant({
      kind: 'note',
      titleEn: 'Mint by the Steps',
      titleCn: '台阶旁的薄荷',
      bodyEn: 'Pinched two leaves for evening tea.',
      bodyCn: '摘了两片薄荷叶泡晚茶。',
      anchorId: 'path-gate',
      plantedAt,
    });

    expect(created.id).toBeTruthy();
    expect(created.waterings).toHaveLength(0);
    expect(growthStage(created.plantedAt, created.waterings.length, new Date(plantedAt))).toBe(0);

    // Re-open store against the same backing storage to prove persistence
    const storeB = new LocalMemoryStore(backing, []);
    const reloaded = await storeB.list();
    expect(reloaded).toHaveLength(1);
    expect(reloaded[0].titleEn).toBe('Mint by the Steps');

    // Watering persists and advances sprout (0) -> seedling (1)
    const watered = await storeB.water(created.id, {
      kind: 'note',
      body: 'Smelled even stronger after the rain.',
    });
    expect(watered.waterings).toHaveLength(1);
    expect(growthStage(watered.plantedAt, watered.waterings.length, new Date(plantedAt))).toBe(1);
  });

  it('throws clear not-wired-yet errors on Amplify and Bedrock stubs rather than faking success', async () => {
    const amplifyMemories = new AmplifyMemoryStore({ backendUrl: 'https://example.invalid', publishableKey: 'pk_test' });
    const amplifyMedia = new AmplifyMediaStore();
    const bedrockCaptions = new BedrockCaptionService();
    const localCaptions = new LocalCaptionService();

    await expect(amplifyMemories.list()).rejects.toThrow(/not wired yet/i);
    await expect(amplifyMedia.saveBlob(new Blob(['demo']))).rejects.toThrow(/not wired yet/i);
    await expect(bedrockCaptions.suggestBilingual({ textEn: 'Hello' })).rejects.toThrow(
      /not wired yet/i,
    );

    const localResult = await localCaptions.suggestBilingual({
      textEn: 'Warm rain on cedar.',
      textCn: '雪松上的暖雨。',
    });
    expect(localResult.bodyEn).toBe('Warm rain on cedar.');
    expect(localResult.bodyCn).toBe('雪松上的暖雨。');
  });
});

describe('Demo seed garden reachability', () => {
  it.each([
    ['Dec 15, 2026', new Date('2026-12-15T12:00:00Z')],
    ['Jan 15, 2027 (deadline)', new Date('2027-01-15T12:00:00Z')],
    ['Jul 4, 2026 (summer)', new Date('2026-07-04T12:00:00Z')],
  ])(
    'covers every kind, zone, season, growth stage (0..4), and an active anniversary bloom on %s',
    (_label, referenceDate) => {
      const seeds = createDemoSeedMemories(referenceDate);

      expect(seeds.length).toBeGreaterThanOrEqual(8);
      expect(new Set(seeds.map((m) => m.kind))).toEqual(
        new Set(['photo', 'voice', 'note', 'milestone']),
      );
      expect(new Set(seeds.map((m) => m.anchorId)).size).toBe(seeds.length);

      const zones = new Set(
        seeds.map((m) => {
          const anchor = findAnchor(m.anchorId);
          expect(anchor).toBeDefined();
          return anchor!.zone;
        }),
      );
      expect(zones).toEqual(new Set(['path', 'bed', 'grove', 'pond']));

      const seasons = new Set(seeds.map((m) => seasonFromDate(new Date(m.plantedAt), 'north')));
      expect(seasons).toEqual(new Set(['spring', 'summer', 'autumn', 'winter']));

      const stages = new Set(
        seeds.map((m) => growthStage(m.plantedAt, m.waterings.length, referenceDate)),
      );
      expect(stages).toEqual(new Set([0, 1, 2, 3, 4]));

      const anniversaryCount = seeds.filter((m) => isAnniversaryBloom(m, referenceDate)).length;
      expect(anniversaryCount).toBeGreaterThanOrEqual(1);

      // Privacy guard: no external URLs in seed media
      for (const memory of seeds) {
        if (memory.mediaKey) {
          expect(memory.mediaKey.startsWith('data:image/svg+xml')).toBe(true);
        }
      }
    },
  );
});

describe('Backend config seam', () => {
  it('resolves config only when both Amplify values are present', () => {
    expect(resolveBackendConfig({})).toBeNull();
    expect(resolveBackendConfig({ AMPLIFY_BACKEND_URL: 'https://x' })).toBeNull();
    expect(resolveBackendConfig({ AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'pk' })).toBeNull();
    expect(
      resolveBackendConfig({
        AMPLIFY_BACKEND_URL: ' https://backend.example ',
        AMPLIFY_BACKEND_PUBLISHABLE_KEY: ' pk_live ',
      }),
    ).toEqual({ backendUrl: 'https://backend.example', publishableKey: 'pk_live' });
  });

  it('factory stays local-first without config and points at Amplify with config', async () => {
    const local = createGardenStores(null);
    expect(local.backendConfigured).toBe(false);
    expect(local.memoryStore).toBeInstanceOf(LocalMemoryStore);
    expect(local.mediaStore).toBeInstanceOf(LocalMediaStore);
    expect(local.captionService).toBeInstanceOf(LocalCaptionService);

    const cloud = createGardenStores({
      backendUrl: 'https://backend.example',
      publishableKey: 'pk_live',
    });
    expect(cloud.backendConfigured).toBe(true);
    expect(cloud.memoryStore).toBeInstanceOf(AmplifyMemoryStore);
    // Honest stub: configured but not implemented must throw, not fake sync.
    await expect(cloud.memoryStore.list()).rejects.toThrow(/not wired yet/i);
  });
});
