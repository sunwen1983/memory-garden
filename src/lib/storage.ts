import { createClient, type BackendClient } from '@aws-amplifygen3/backend-client-js';
import type { Memory, MemoryKind, NewMemoryInput, Watering } from '../types';
import type { BackendConfig } from './backendConfig';
import { findAnchor } from './garden';
import { DEMO_GARDEN_ID, createDemoSeedMemories } from './seed';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface MemoryStore {
  list(gardenId?: string): Promise<Memory[]>;
  plant(input: NewMemoryInput, gardenId?: string): Promise<Memory>;
  water(
    memoryId: string,
    watering: { kind: Watering['kind']; body: string; mediaKey?: string },
  ): Promise<Memory>;
  getEastGardenUnlocked(gardenId?: string): Promise<boolean>;
  unlockEastGarden(gardenId?: string): Promise<void>;
  resetDemo?(): Promise<Memory[]>;
}

export interface MediaStore {
  saveBlob(blob: Blob, hintName?: string): Promise<string>;
  resolveUrl(mediaKey: string): string | null;
}

export interface CaptionSuggestion {
  bodyEn: string;
  bodyCn: string;
  transcript?: string;
}

export interface CaptionService {
  suggestBilingual(input: {
    textEn?: string;
    textCn?: string;
    transcript?: string;
  }): Promise<CaptionSuggestion>;
}

const MEMORIES_STORAGE_KEY = 'memory-garden:memories:v1';
export const EAST_GARDEN_STORAGE_KEY = 'memory-garden:east-garden-unlocked:v1';
const MEDIA_STORAGE_PREFIX = 'memory-garden:media:v1:';
const MAX_LOCALSTORAGE_MEDIA_BYTES = 750 * 1024; // Avoid blowing localStorage quota

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 999999 + 1;
}

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizePlantInput(input: NewMemoryInput, id: string) {
  if (!findAnchor(input.anchorId)) {
    throw new Error(`Unknown garden anchor: ${input.anchorId}`);
  }
  const plantedAt = input.plantedAt ?? new Date().toISOString();
  const titleEn = input.titleEn.trim() || input.titleCn.trim() || 'Untitled Memory';
  const titleCn = input.titleCn.trim() || input.titleEn.trim() || '未命名记忆';
  return {
    plantedAt,
    titleEn,
    titleCn,
    bodyEn: input.bodyEn.trim(),
    bodyCn: input.bodyCn.trim(),
    transcript: input.transcript?.trim() || undefined,
    authorLabel: input.authorLabel?.trim() || undefined,
    plantSeed: hashSeed(`${id}:${input.anchorId}:${plantedAt}`),
  };
}

function getBrowserStorage(): StorageLike | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export class LocalMemoryStore implements MemoryStore {
  private readonly storage: StorageLike | null;
  private readonly seedFactory: () => Memory[];
  private memoryCache: Memory[] | null = null;
  private eastGardenUnlockedCache: boolean | null = null;

  constructor(
    storage: StorageLike | null = getBrowserStorage(),
    initialSeed?: Memory[],
  ) {
    this.storage = storage;
    this.seedFactory = initialSeed ? () => structuredClone(initialSeed) : createDemoSeedMemories;
  }

  private loadAll(): Memory[] {
    if (this.memoryCache) {
      return this.memoryCache;
    }

    if (this.storage) {
      const raw = this.storage.getItem(MEMORIES_STORAGE_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Memory[];
          if (Array.isArray(parsed)) {
            this.memoryCache = parsed;
            return this.memoryCache;
          }
        } catch {
          // Fall back to demo seed if localStorage is corrupted
        }
      }
    }

    this.memoryCache = this.seedFactory();
    this.persist();
    return this.memoryCache;
  }

  private persist(): void {
    if (!this.storage || !this.memoryCache) return;
    this.storage.setItem(MEMORIES_STORAGE_KEY, JSON.stringify(this.memoryCache));
  }

  async list(gardenId: string = DEMO_GARDEN_ID): Promise<Memory[]> {
    const all = this.loadAll();
    return structuredClone(all.filter((m) => m.gardenId === gardenId));
  }

  async plant(input: NewMemoryInput, gardenId: string = DEMO_GARDEN_ID): Promise<Memory> {
    const id = createId('mem');
    const normalized = normalizePlantInput(input, id);
    const all = this.loadAll();

    const memory: Memory = {
      id,
      gardenId,
      kind: input.kind,
      titleEn: normalized.titleEn,
      titleCn: normalized.titleCn,
      bodyEn: normalized.bodyEn,
      bodyCn: normalized.bodyCn,
      mediaKey: input.mediaKey,
      bloomColor: input.bloomColor,
      transcript: normalized.transcript,
      anchorId: input.anchorId,
      plantSeed: normalized.plantSeed,
      plantedAt: normalized.plantedAt,
      waterings: [],
      authorLabel: normalized.authorLabel,
    };

    all.push(memory);
    this.persist();
    return structuredClone(memory);
  }

  async water(
    memoryId: string,
    watering: { kind: Watering['kind']; body: string; mediaKey?: string },
  ): Promise<Memory> {
    const all = this.loadAll();
    const target = all.find((m) => m.id === memoryId);
    if (!target) {
      throw new Error(`Memory not found: ${memoryId}`);
    }
    const entry: Watering = {
      id: createId('water'),
      memoryId,
      kind: watering.kind,
      body: watering.body.trim(),
      mediaKey: watering.mediaKey,
      createdAt: new Date().toISOString(),
    };
    target.waterings.push(entry);
    this.persist();
    return structuredClone(target);
  }

  async getEastGardenUnlocked(): Promise<boolean> {
    if (this.eastGardenUnlockedCache !== null) {
      return this.eastGardenUnlockedCache;
    }
    const stored = this.storage?.getItem(EAST_GARDEN_STORAGE_KEY);
    this.eastGardenUnlockedCache = stored === '1' || stored === 'true';
    return this.eastGardenUnlockedCache;
  }

  async unlockEastGarden(): Promise<void> {
    this.eastGardenUnlockedCache = true;
    this.storage?.setItem(EAST_GARDEN_STORAGE_KEY, '1');
  }

  async resetDemo(): Promise<Memory[]> {
    this.memoryCache = this.seedFactory();
    this.eastGardenUnlockedCache = false;
    this.persist();
    this.storage?.setItem(EAST_GARDEN_STORAGE_KEY, '0');
    return structuredClone(this.memoryCache);
  }
}

export class LocalMediaStore implements MediaStore {
  private readonly objectUrls = new Map<string, string>();
  private readonly storage: StorageLike | null;

  constructor(storage: StorageLike | null = getBrowserStorage()) {
    this.storage = storage;
  }

  async saveBlob(blob: Blob, hintName = 'media'): Promise<string> {
    const key = `${MEDIA_STORAGE_PREFIX}${createId(hintName.replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'blob')}`;

    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      this.objectUrls.set(key, URL.createObjectURL(blob));
    }

    if (this.storage && blob.size <= MAX_LOCALSTORAGE_MEDIA_BYTES && typeof FileReader !== 'undefined') {
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      if (dataUrl) {
        try {
          this.storage.setItem(key, dataUrl);
        } catch {
          // Storage quota exceeded; session object URL still works
        }
      }
    }

    return key;
  }

  resolveUrl(mediaKey: string): string | null {
    if (!mediaKey) return null;
    if (mediaKey.startsWith('data:') || mediaKey.startsWith('blob:')) {
      return mediaKey;
    }
    const cached = this.objectUrls.get(mediaKey);
    if (cached) return cached;
    if (this.storage) {
      return this.storage.getItem(mediaKey);
    }
    return null;
  }
}

export class LocalCaptionService implements CaptionService {
  async suggestBilingual(input: {
    textEn?: string;
    textCn?: string;
    transcript?: string;
  }): Promise<CaptionSuggestion> {
    const en = input.textEn?.trim() || input.transcript?.trim() || input.textCn?.trim() || '';
    const cn = input.textCn?.trim() || input.transcript?.trim() || input.textEn?.trim() || '';
    return {
      bodyEn: en,
      bodyCn: cn,
      transcript: input.transcript?.trim() || undefined,
    };
  }
}

// ---------------------------------------------------------------------------
// Amplify Gen 3 Data API client (gardens / memories / waterings via PostgREST)
// ---------------------------------------------------------------------------

export interface AmplifyResult<T = unknown> {
  data: T | null;
  error: { message: string } | null;
}

export interface AmplifyLeafQuery extends PromiseLike<AmplifyResult<unknown>> {
  single(): PromiseLike<AmplifyResult<unknown>>;
  limit(count: number): PromiseLike<AmplifyResult<unknown>>;
  order(column: string, options?: { ascending?: boolean }): PromiseLike<AmplifyResult<unknown>>;
}

export interface AmplifyFilterQuery extends AmplifyLeafQuery {
  select(columns?: string): AmplifyLeafQuery;
  eq(column: string, value: string): AmplifyLeafQuery;
}

export interface AmplifyTableQuery {
  select(columns?: string): AmplifyFilterQuery;
  insert(values: Record<string, unknown>): AmplifyFilterQuery;
  update(values: Record<string, unknown>): AmplifyFilterQuery;
}

export interface AmplifyDataClient {
  from(table: string): AmplifyTableQuery;
}

export type AmplifyClientFactory = (config: BackendConfig) => AmplifyDataClient;

export function asAmplifyDataClient(client: BackendClient): AmplifyDataClient {
  return client as unknown as AmplifyDataClient;
}

export function createAmplifyBackendClient(config: BackendConfig): BackendClient {
  return createClient(config.backendUrl, config.publishableKey);
}

interface WateringRow {
  id: string;
  memory_id: string;
  kind: Watering['kind'];
  body: string;
  media_key: string | null;
  created_at: string;
}

interface MemoryRow {
  id: string;
  garden_id: string;
  kind: MemoryKind;
  title_en: string;
  title_cn: string;
  body_en: string;
  body_cn: string;
  media_key: string | null;
  bloom_color: string | null;
  transcript: string | null;
  transcript_zh: string | null;
  transcript_en: string | null;
  is_demo_voice: boolean;
  author_label: string | null;
  anchor_id: string;
  plant_seed: number;
  planted_at: string;
  waterings?: WateringRow[] | null;
}

function mapWateringRow(row: WateringRow): Watering {
  return {
    id: row.id,
    memoryId: row.memory_id,
    kind: row.kind,
    body: row.body,
    mediaKey: row.media_key ?? undefined,
    createdAt: row.created_at,
  };
}

function mapMemoryRow(row: MemoryRow): Memory {
  const waterings = Array.isArray(row.waterings)
    ? [...row.waterings]
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map(mapWateringRow)
    : [];

  return {
    id: row.id,
    gardenId: row.garden_id,
    kind: row.kind,
    titleEn: row.title_en,
    titleCn: row.title_cn,
    bodyEn: row.body_en,
    bodyCn: row.body_cn,
    mediaKey: row.media_key ?? undefined,
    bloomColor: row.bloom_color ?? undefined,
    transcript: row.transcript ?? undefined,
    transcriptZh: row.transcript_zh ?? undefined,
    transcriptEn: row.transcript_en ?? undefined,
    isDemoVoice: row.is_demo_voice ? true : undefined,
    authorLabel: row.author_label ?? undefined,
    anchorId: row.anchor_id,
    plantSeed: row.plant_seed,
    plantedAt: row.planted_at,
    waterings,
  };
}

export class AmplifyMemoryStore implements MemoryStore {
  private readonly config: BackendConfig;
  private client: AmplifyDataClient | null;
  private readonly clientFactory: AmplifyClientFactory;
  private cachedGardenId: string | null = null;
  private cachedEastGardenUnlocked: boolean | null = null;
  private gardenIdPromise: Promise<string> | null = null;

  constructor(
    config: BackendConfig,
    clientOrFactory?: AmplifyDataClient | AmplifyClientFactory,
  ) {
    this.config = config;
    if (typeof clientOrFactory === 'function') {
      this.client = null;
      this.clientFactory = clientOrFactory;
    } else if (clientOrFactory) {
      this.client = clientOrFactory;
      this.clientFactory = () => clientOrFactory;
    } else {
      this.client = null;
      this.clientFactory = (cfg) => asAmplifyDataClient(createAmplifyBackendClient(cfg));
    }
  }

  private getClient(): AmplifyDataClient {
    if (!this.client) {
      this.client = this.clientFactory(this.config);
    }
    return this.client;
  }

  private async resolveGardenId(gardenId?: string): Promise<string> {
    if (gardenId) return gardenId;
    if (this.cachedGardenId) return this.cachedGardenId;
    if (this.gardenIdPromise) return this.gardenIdPromise;

    this.gardenIdPromise = (async () => {
      const client = this.getClient();
      const { data, error } = await client
        .from('gardens')
        .select('id, east_garden_unlocked')
        .limit(1);

      if (error) {
        throw new Error(error.message);
      }

      const rows = Array.isArray(data)
        ? (data as Array<{ id: string; east_garden_unlocked?: boolean | null }>)
        : [];
      if (rows.length > 0) {
        this.cachedGardenId = rows[0].id;
        this.cachedEastGardenUnlocked = Boolean(rows[0].east_garden_unlocked);
        return this.cachedGardenId;
      }

      const { data: created, error: insertError } = await client
        .from('gardens')
        .insert({ name: 'My Garden' })
        .select('id, east_garden_unlocked')
        .single();

      if (insertError) {
        throw new Error(insertError.message);
      }

      const createdGarden = created as { id: string; east_garden_unlocked?: boolean | null } | null;
      if (!createdGarden?.id) {
        throw new Error('Failed to create default garden');
      }

      this.cachedGardenId = createdGarden.id;
      this.cachedEastGardenUnlocked = Boolean(createdGarden.east_garden_unlocked);
      return this.cachedGardenId;
    })().catch((err) => {
      this.gardenIdPromise = null;
      throw err;
    });

    return this.gardenIdPromise;
  }

  async list(gardenId?: string): Promise<Memory[]> {
    const targetGardenId = await this.resolveGardenId(gardenId);
    const { data, error } = await this.getClient()
      .from('memories')
      .select('*, waterings(*)')
      .eq('garden_id', targetGardenId)
      .order('planted_at', { ascending: true });

    if (error) {
      throw new Error(error.message);
    }

    const rows = Array.isArray(data) ? (data as MemoryRow[]) : [];
    return rows.map(mapMemoryRow);
  }

  async plant(input: NewMemoryInput, gardenId?: string): Promise<Memory> {
    const normalized = normalizePlantInput(input, createId('mem'));
    const targetGardenId = await this.resolveGardenId(gardenId);

    const { data, error } = await this.getClient()
      .from('memories')
      .insert({
        garden_id: targetGardenId,
        kind: input.kind,
        title_en: normalized.titleEn,
        title_cn: normalized.titleCn,
        body_en: normalized.bodyEn,
        body_cn: normalized.bodyCn,
        media_key: input.mediaKey ?? null,
        bloom_color: input.bloomColor ?? null,
        transcript: normalized.transcript ?? null,
        author_label: normalized.authorLabel ?? null,
        anchor_id: input.anchorId,
        plant_seed: normalized.plantSeed,
        planted_at: normalized.plantedAt,
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(error.message);
    }

    if (!data) {
      throw new Error('Failed to plant memory');
    }

    return mapMemoryRow(data as MemoryRow);
  }

  async water(
    memoryId: string,
    watering: { kind: Watering['kind']; body: string; mediaKey?: string },
  ): Promise<Memory> {
    const client = this.getClient();
    const { error: insertError } = await client
      .from('waterings')
      .insert({
        memory_id: memoryId,
        kind: watering.kind,
        body: watering.body.trim(),
        media_key: watering.mediaKey ?? null,
      })
      .select('*')
      .single();

    if (insertError) {
      throw new Error(insertError.message);
    }

    const { data, error: fetchError } = await client
      .from('memories')
      .select('*, waterings(*)')
      .eq('id', memoryId)
      .single();

    if (fetchError) {
      throw new Error(fetchError.message);
    }

    if (!data) {
      throw new Error(`Memory not found: ${memoryId}`);
    }

    return mapMemoryRow(data as MemoryRow);
  }

  async getEastGardenUnlocked(gardenId?: string): Promise<boolean> {
    if (gardenId && gardenId !== this.cachedGardenId) {
      const { data, error } = await this.getClient()
        .from('gardens')
        .select('east_garden_unlocked')
        .eq('id', gardenId)
        .single();
      if (error) {
        throw new Error(error.message);
      }
      const row = data as { east_garden_unlocked?: boolean | null } | null;
      return Boolean(row?.east_garden_unlocked);
    }

    await this.resolveGardenId();
    return Boolean(this.cachedEastGardenUnlocked);
  }

  async unlockEastGarden(gardenId?: string): Promise<void> {
    const targetGardenId = await this.resolveGardenId(gardenId);
    const { error } = await this.getClient()
      .from('gardens')
      .update({ east_garden_unlocked: true })
      .eq('id', targetGardenId);

    if (error) {
      throw new Error(error.message);
    }

    if (!gardenId || gardenId === this.cachedGardenId) {
      this.cachedEastGardenUnlocked = true;
    }
  }
}

// ---------------------------------------------------------------------------
// S3 & Amazon Bedrock TODO stubs (intentionally throw, never fake)
// ---------------------------------------------------------------------------
//
// - AmplifyMediaStore: S3 integration (`aws amplifygen3 integration connect
//   s3 ...`) exposes BUCKET_NAME to SERVER code only, so uploads need a
//   server endpoint issuing presigned URLs. This static Vite SPA has no
//   server runtime yet — that is the blocker, stated honestly.
// - BedrockCaptionService: Bedrock integration (`integration connect
//   bedrock ...`) likewise exposes BEDROCK_MODEL_ID to server code only;
//   transcription + bilingual captions must run server-side, never with
//   credentials in the browser. Same server-runtime blocker.

export class AmplifyMediaStore implements MediaStore {
  async saveBlob(_blob: Blob, _hintName?: string): Promise<string> {
    throw new Error(
      'Not wired yet: AmplifyMediaStore needs an S3 integration plus a server endpoint for presigned URLs (integration variables are server-only; this static SPA has no server runtime yet).',
    );
  }

  resolveUrl(_mediaKey: string): string | null {
    throw new Error(
      'Not wired yet: AmplifyMediaStore needs an S3 integration plus a server endpoint for presigned URLs.',
    );
  }
}

export class BedrockCaptionService implements CaptionService {
  async suggestBilingual(_input: {
    textEn?: string;
    textCn?: string;
    transcript?: string;
  }): Promise<CaptionSuggestion> {
    throw new Error(
      'Not wired yet: BedrockCaptionService needs a Bedrock integration called from server code (BEDROCK_MODEL_ID is server-only; never call Bedrock from the browser). This static SPA has no server runtime yet.',
    );
  }
}

// ---------------------------------------------------------------------------
// Store factory: config-only swap between local demo and Amplify backend.
// ---------------------------------------------------------------------------

export interface GardenStores {
  memoryStore: MemoryStore;
  mediaStore: MediaStore;
  captionService: CaptionService;
  /** True when Amplify backend config was present (deployed / local run). */
  backendConfigured: boolean;
}

/**
 * Without backend config the garden is fully local-first (fictional demo
 * seed, localStorage). With config, the memory store targets the Amplify
 * Data API (gardens/memories/waterings). Media/captions stay local until
 * a server runtime exists for the S3 and Bedrock integrations.
 */
export function createGardenStores(
  config: BackendConfig | null,
  clientOrFactory?: AmplifyDataClient | AmplifyClientFactory,
): GardenStores {
  if (!config) {
    return {
      memoryStore: new LocalMemoryStore(),
      mediaStore: new LocalMediaStore(),
      captionService: new LocalCaptionService(),
      backendConfigured: false,
    };
  }
  return {
    memoryStore: new AmplifyMemoryStore(config, clientOrFactory),
    mediaStore: new LocalMediaStore(),
    captionService: new LocalCaptionService(),
    backendConfigured: true,
  };
}
