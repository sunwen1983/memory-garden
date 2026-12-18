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
  type AmplifyDataClient,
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

  it('persists east garden unlock state across localStorage instances, plants on east-* anchors, and resets on resetDemo', async () => {
    const backing = createMemoryStorage();
    const storeA = new LocalMemoryStore(backing, []);

    expect(await storeA.getEastGardenUnlocked()).toBe(false);
    await storeA.unlockEastGarden();
    expect(await storeA.getEastGardenUnlocked()).toBe(true);

    // Plant and water a memory in the East Garden
    const eastPlanted = await storeA.plant({
      kind: 'milestone',
      titleEn: 'Eastern Cedar Planting',
      titleCn: '东园种下雪松',
      bodyEn: 'A fresh chapter beyond the arbor.',
      bodyCn: '花拱门外的新篇章。',
      anchorId: 'east-grove-cedar',
      plantedAt: '2026-12-17T12:00:00Z',
    });
    expect(eastPlanted.anchorId).toBe('east-grove-cedar');

    // Re-open store against same backing storage -> unlocked state & east memory persist
    const storeB = new LocalMemoryStore(backing, []);
    expect(await storeB.getEastGardenUnlocked()).toBe(true);
    const reloaded = await storeB.list();
    expect(reloaded.map((m) => m.anchorId)).toContain('east-grove-cedar');

    // Resetting demo restores locked East Garden state
    await storeB.resetDemo();
    expect(await storeB.getEastGardenUnlocked()).toBe(false);
    const storeC = new LocalMemoryStore(backing, []);
    expect(await storeC.getEastGardenUnlocked()).toBe(false);
  });

  it('throws clear not-wired-yet errors on S3 media and Bedrock stubs rather than faking success', async () => {
    const amplifyMedia = new AmplifyMediaStore();
    const bedrockCaptions = new BedrockCaptionService();
    const localCaptions = new LocalCaptionService();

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
  });
});

interface RecordedOp {
  table: string;
  action: 'select' | 'insert' | 'update';
  columns?: string;
  payload?: Record<string, unknown>;
  filters: Array<[string, string]>;
  order?: { column: string; ascending?: boolean };
  limit?: number;
  single?: boolean;
}

function createFakeAmplifyClient(
  handler: (op: RecordedOp) => { data: unknown; error: { message: string } | null },
): { client: AmplifyDataClient; ops: RecordedOp[] } {
  const ops: RecordedOp[] = [];

  const makeBuilder = (op: RecordedOp) => {
    let executed = false;
    const execute = () => {
      if (!executed) {
        executed = true;
        ops.push({ ...op, filters: [...op.filters] });
      }
      return Promise.resolve(handler(op));
    };

    const builder = {
      select(columns = '*') {
        op.columns = columns;
        return builder;
      },
      eq(column: string, value: string) {
        op.filters.push([column, value]);
        return builder;
      },
      order(column: string, options?: { ascending?: boolean }) {
        op.order = { column, ascending: options?.ascending };
        return builder;
      },
      limit(count: number) {
        op.limit = count;
        return builder;
      },
      single() {
        op.single = true;
        return execute();
      },
      then<TResult1 = unknown, TResult2 = never>(
        onfulfilled?: ((value: { data: unknown; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
      ) {
        return execute().then(onfulfilled, onrejected);
      },
    };
    return builder;
  };

  const client: AmplifyDataClient = {
    from(table: string) {
      return {
        select(columns = '*') {
          return makeBuilder({ table, action: 'select', columns, filters: [] });
        },
        insert(values: Record<string, unknown>) {
          return makeBuilder({ table, action: 'insert', payload: values, filters: [] });
        },
        update(values: Record<string, unknown>) {
          return makeBuilder({ table, action: 'update', payload: values, filters: [] });
        },
      };
    },
  };

  return { client, ops };
}

describe('AmplifyMemoryStore', () => {
  const testConfig = {
    backendUrl: 'https://backend.example',
    publishableKey: 'pk_test',
  };

  it('uses an existing garden, fetches memories with waterings ordered by planted_at, and maps snake_case rows', async () => {
    const { client, ops } = createFakeAmplifyClient((op) => {
      if (op.table === 'gardens' && op.action === 'select') {
        return { data: [{ id: 'garden-42', name: 'My Garden' }], error: null };
      }
      if (op.table === 'memories' && op.action === 'select') {
        return {
          data: [
            {
              id: 'mem-1',
              garden_id: 'garden-42',
              kind: 'voice',
              title_en: 'Cicadas After Rain',
              title_cn: '雨后的蝉鸣',
              body_en: 'Recorded on the porch.',
              body_cn: '在走廊录下的。',
              media_key: null,
              bloom_color: '#d87a5b',
              transcript: 'Listen closely',
              transcript_zh: '听，雨停了',
              transcript_en: 'Listen, the rain stopped',
              is_demo_voice: true,
              author_label: 'Grandma',
              anchor_id: 'pond-west',
              plant_seed: 12345,
              planted_at: '2026-06-01T10:00:00Z',
              waterings: [
                {
                  id: 'w-2',
                  memory_id: 'mem-1',
                  kind: 'note',
                  body: 'Second note',
                  media_key: null,
                  created_at: '2026-07-02T09:00:00Z',
                },
                {
                  id: 'w-1',
                  memory_id: 'mem-1',
                  kind: 'note',
                  body: 'First note',
                  media_key: 'local:img1',
                  created_at: '2026-07-01T09:00:00Z',
                },
              ],
            },
          ],
          error: null,
        };
      }
      throw new Error(`Unexpected op: ${op.table} ${op.action}`);
    });

    const store = new AmplifyMemoryStore(testConfig, client);
    const memories = await store.list();

    expect(memories).toEqual([
      {
        id: 'mem-1',
        gardenId: 'garden-42',
        kind: 'voice',
        titleEn: 'Cicadas After Rain',
        titleCn: '雨后的蝉鸣',
        bodyEn: 'Recorded on the porch.',
        bodyCn: '在走廊录下的。',
        mediaKey: undefined,
        bloomColor: '#d87a5b',
        transcript: 'Listen closely',
        transcriptZh: '听，雨停了',
        transcriptEn: 'Listen, the rain stopped',
        isDemoVoice: true,
        authorLabel: 'Grandma',
        anchorId: 'pond-west',
        plantSeed: 12345,
        plantedAt: '2026-06-01T10:00:00Z',
        waterings: [
          {
            id: 'w-1',
            memoryId: 'mem-1',
            kind: 'note',
            body: 'First note',
            mediaKey: 'local:img1',
            createdAt: '2026-07-01T09:00:00Z',
          },
          {
            id: 'w-2',
            memoryId: 'mem-1',
            kind: 'note',
            body: 'Second note',
            mediaKey: undefined,
            createdAt: '2026-07-02T09:00:00Z',
          },
        ],
      },
    ]);

    expect(ops[0]).toMatchObject({ table: 'gardens', action: 'select', limit: 1 });
    expect(ops[1]).toMatchObject({
      table: 'memories',
      action: 'select',
      filters: [['garden_id', 'garden-42']],
      order: { column: 'planted_at', ascending: true },
    });
  });

  it('bootstraps a default garden when none exists and caches the garden id across calls', async () => {
    const { client, ops } = createFakeAmplifyClient((op) => {
      if (op.table === 'gardens' && op.action === 'select') {
        return { data: [], error: null };
      }
      if (op.table === 'gardens' && op.action === 'insert') {
        return { data: { id: 'garden-new-1', name: 'My Garden' }, error: null };
      }
      if (op.table === 'memories' && op.action === 'select') {
        return { data: [], error: null };
      }
      throw new Error(`Unexpected op: ${op.table} ${op.action}`);
    });

    const store = new AmplifyMemoryStore(testConfig, () => client);
    const first = await store.list();
    const second = await store.list();

    expect(first).toEqual([]);
    expect(second).toEqual([]);
    expect(ops.map((o) => `${o.table}:${o.action}`)).toEqual([
      'gardens:select',
      'gardens:insert',
      'memories:select',
      'memories:select',
    ]);
    expect(ops[1].payload).toEqual({ name: 'My Garden' });
    expect(ops[1].single).toBe(true);
    expect(ops[2].filters).toEqual([['garden_id', 'garden-new-1']]);
    expect(ops[3].filters).toEqual([['garden_id', 'garden-new-1']]);
  });

  it('deduplicates concurrent garden bootstraps so only one default garden is created', async () => {
    let gardenInserts = 0;
    const { client } = createFakeAmplifyClient((op) => {
      if (op.table === 'gardens' && op.action === 'select') {
        return { data: [], error: null };
      }
      if (op.table === 'gardens' && op.action === 'insert') {
        gardenInserts += 1;
        return { data: { id: `garden-${gardenInserts}`, name: 'My Garden' }, error: null };
      }
      if (op.table === 'memories' && op.action === 'select') {
        return { data: [], error: null };
      }
      throw new Error(`Unexpected op: ${op.table} ${op.action}`);
    });

    const store = new AmplifyMemoryStore(testConfig, client);
    await Promise.all([store.list(), store.list()]);
    expect(gardenInserts).toBe(1);
  });

  it('validates anchors and plants a memory row with computed plant_seed', async () => {
    const { client, ops } = createFakeAmplifyClient((op) => {
      if (op.table === 'gardens' && op.action === 'select') {
        return { data: [{ id: 'garden-9' }], error: null };
      }
      if (op.table === 'memories' && op.action === 'insert') {
        const p = op.payload!;
        return {
          data: {
            id: 'mem-new-1',
            garden_id: p.garden_id,
            kind: p.kind,
            title_en: p.title_en,
            title_cn: p.title_cn,
            body_en: p.body_en,
            body_cn: p.body_cn,
            media_key: p.media_key,
            bloom_color: p.bloom_color,
            transcript: p.transcript,
            transcript_zh: null,
            transcript_en: null,
            is_demo_voice: false,
            author_label: p.author_label,
            anchor_id: p.anchor_id,
            plant_seed: p.plant_seed,
            planted_at: p.planted_at,
          },
          error: null,
        };
      }
      throw new Error(`Unexpected op: ${op.table} ${op.action}`);
    });

    const store = new AmplifyMemoryStore(testConfig, client);

    await expect(
      store.plant({
        kind: 'note',
        titleEn: 'Bad Spot',
        titleCn: '',
        bodyEn: '',
        bodyCn: '',
        anchorId: 'nonexistent-anchor',
      }),
    ).rejects.toThrow(/Unknown garden anchor: nonexistent-anchor/);
    expect(ops).toHaveLength(0);

    const planted = await store.plant({
      kind: 'photo',
      titleEn: '  First Tomato  ',
      titleCn: '',
      bodyEn: ' Warm morning sun. ',
      bodyCn: '',
      bloomColor: '#c84b31',
      anchorId: 'bed-sunlit',
      plantedAt: '2026-08-01T12:00:00Z',
      authorLabel: ' Mom ',
    });

    expect(ops[1]).toMatchObject({ table: 'memories', action: 'insert', single: true });
    expect(ops[1].payload).toMatchObject({
      garden_id: 'garden-9',
      kind: 'photo',
      title_en: 'First Tomato',
      title_cn: 'First Tomato',
      body_en: 'Warm morning sun.',
      body_cn: '',
      bloom_color: '#c84b31',
      anchor_id: 'bed-sunlit',
      planted_at: '2026-08-01T12:00:00Z',
      author_label: 'Mom',
    });
    expect(typeof ops[1].payload?.plant_seed).toBe('number');
    expect(ops[1].payload?.plant_seed).toBeGreaterThan(0);

    expect(planted).toEqual({
      id: 'mem-new-1',
      gardenId: 'garden-9',
      kind: 'photo',
      titleEn: 'First Tomato',
      titleCn: 'First Tomato',
      bodyEn: 'Warm morning sun.',
      bodyCn: '',
      mediaKey: undefined,
      bloomColor: '#c84b31',
      transcript: undefined,
      transcriptZh: undefined,
      transcriptEn: undefined,
      isDemoVoice: undefined,
      authorLabel: 'Mom',
      anchorId: 'bed-sunlit',
      plantSeed: ops[1].payload?.plant_seed,
      plantedAt: '2026-08-01T12:00:00Z',
      waterings: [],
    });
  });

  it('inserts a watering row and returns the updated memory reflecting the new watering', async () => {
    const waterings: Array<Record<string, unknown>> = [
      {
        id: 'w-existing',
        memory_id: 'mem-5',
        kind: 'note',
        body: 'Earlier reflection',
        media_key: null,
        created_at: '2026-06-02T10:00:00Z',
      },
    ];

    const { client, ops } = createFakeAmplifyClient((op) => {
      if (op.table === 'waterings' && op.action === 'insert') {
        const created = {
          id: 'w-new',
          memory_id: op.payload!.memory_id,
          kind: op.payload!.kind,
          body: op.payload!.body,
          media_key: op.payload!.media_key,
          created_at: '2026-06-10T15:30:00Z',
        };
        waterings.push(created);
        return { data: created, error: null };
      }
      if (op.table === 'memories' && op.action === 'select') {
        return {
          data: {
            id: 'mem-5',
            garden_id: 'garden-9',
            kind: 'note',
            title_en: 'Mint by the Steps',
            title_cn: '台阶旁的薄荷',
            body_en: 'Fresh leaves.',
            body_cn: '嫩叶。',
            media_key: null,
            bloom_color: null,
            transcript: null,
            transcript_zh: null,
            transcript_en: null,
            is_demo_voice: false,
            author_label: null,
            anchor_id: 'path-gate',
            plant_seed: 777,
            planted_at: '2026-06-01T08:00:00Z',
            waterings: [...waterings],
          },
          error: null,
        };
      }
      throw new Error(`Unexpected op: ${op.table} ${op.action}`);
    });

    const store = new AmplifyMemoryStore(testConfig, client);
    const updated = await store.water('mem-5', {
      kind: 'note',
      body: '  Still fragrant after rain.  ',
    });

    expect(ops[0]).toMatchObject({
      table: 'waterings',
      action: 'insert',
      payload: {
        memory_id: 'mem-5',
        kind: 'note',
        body: 'Still fragrant after rain.',
        media_key: null,
      },
      single: true,
    });
    expect(ops[1]).toMatchObject({
      table: 'memories',
      action: 'select',
      filters: [['id', 'mem-5']],
      single: true,
    });
    expect(updated.waterings).toEqual([
      {
        id: 'w-existing',
        memoryId: 'mem-5',
        kind: 'note',
        body: 'Earlier reflection',
        mediaKey: undefined,
        createdAt: '2026-06-02T10:00:00Z',
      },
      {
        id: 'w-new',
        memoryId: 'mem-5',
        kind: 'note',
        body: 'Still fragrant after rain.',
        mediaKey: undefined,
        createdAt: '2026-06-10T15:30:00Z',
      },
    ]);
  });

  it('propagates backend errors honestly across garden lookup, list, plant, and water', async () => {
    const gardenFail = createFakeAmplifyClient(() => ({
      data: null,
      error: { message: 'permission denied for table gardens' },
    }));
    await expect(new AmplifyMemoryStore(testConfig, gardenFail.client).list()).rejects.toThrow(
      'permission denied for table gardens',
    );

    const plantFail = createFakeAmplifyClient((op) => {
      if (op.table === 'gardens') return { data: [{ id: 'g-1' }], error: null };
      return { data: null, error: { message: 'new row violates row-level security policy' } };
    });
    await expect(
      new AmplifyMemoryStore(testConfig, plantFail.client).plant({
        kind: 'note',
        titleEn: 'Test',
        titleCn: '测试',
        bodyEn: '',
        bodyCn: '',
        anchorId: 'path-gate',
      }),
    ).rejects.toThrow('new row violates row-level security policy');

    const waterFail = createFakeAmplifyClient(() => ({
      data: null,
      error: { message: 'foreign key violation on waterings' },
    }));
    await expect(
      new AmplifyMemoryStore(testConfig, waterFail.client).water('mem-missing', {
        kind: 'note',
        body: 'Hello',
      }),
    ).rejects.toThrow('foreign key violation on waterings');
  });

  it('reads and updates east_garden_unlocked on the gardens record and allows planting east-* anchors', async () => {
    let unlockedInDb = false;
    const { client, ops } = createFakeAmplifyClient((op) => {
      if (op.table === 'gardens' && op.action === 'select') {
        return {
          data: [{ id: 'garden-77', east_garden_unlocked: unlockedInDb }],
          error: null,
        };
      }
      if (op.table === 'gardens' && op.action === 'update') {
        unlockedInDb = Boolean(op.payload?.east_garden_unlocked);
        return { data: null, error: null };
      }
      if (op.table === 'memories' && op.action === 'insert') {
        const p = op.payload!;
        return {
          data: {
            id: 'mem-east-1',
            garden_id: p.garden_id,
            kind: p.kind,
            title_en: p.title_en,
            title_cn: p.title_cn,
            body_en: p.body_en,
            body_cn: p.body_cn,
            media_key: p.media_key,
            bloom_color: p.bloom_color,
            transcript: p.transcript,
            transcript_zh: null,
            transcript_en: null,
            is_demo_voice: false,
            author_label: p.author_label,
            anchor_id: p.anchor_id,
            plant_seed: p.plant_seed,
            planted_at: p.planted_at,
          },
          error: null,
        };
      }
      throw new Error(`Unexpected op: ${op.table} ${op.action}`);
    });

    const store = new AmplifyMemoryStore(testConfig, client);
    expect(await store.getEastGardenUnlocked()).toBe(false);

    await store.unlockEastGarden();
    expect(await store.getEastGardenUnlocked()).toBe(true);
    expect(unlockedInDb).toBe(true);
    expect(ops.find((o) => o.table === 'gardens' && o.action === 'update')).toMatchObject({
      table: 'gardens',
      action: 'update',
      payload: { east_garden_unlocked: true },
      filters: [['id', 'garden-77']],
    });

    // A fresh store instance reads east_garden_unlocked = true from the garden record
    const reloadedStore = new AmplifyMemoryStore(testConfig, client);
    expect(await reloadedStore.getEastGardenUnlocked()).toBe(true);

    const planted = await reloadedStore.plant({
      kind: 'photo',
      titleEn: 'Lotus Dawn',
      titleCn: '荷岸晨光',
      bodyEn: 'Morning reflection on the eastern pond.',
      bodyCn: '东园池畔的晨影。',
      anchorId: 'east-pond-lotus',
    });
    expect(planted.anchorId).toBe('east-pond-lotus');
  });
});
