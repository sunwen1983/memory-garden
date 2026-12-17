import type { Memory, NewMemoryInput, Watering } from '../types';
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
    if (!findAnchor(input.anchorId)) {
      throw new Error(`Unknown garden anchor: ${input.anchorId}`);
    }
    const all = this.loadAll();
    const plantedAt = input.plantedAt ?? new Date().toISOString();
    const id = createId('mem');

    const memory: Memory = {
      id,
      gardenId,
      kind: input.kind,
      titleEn: input.titleEn.trim() || input.titleCn.trim() || 'Untitled Memory',
      titleCn: input.titleCn.trim() || input.titleEn.trim() || '未命名记忆',
      bodyEn: input.bodyEn.trim(),
      bodyCn: input.bodyCn.trim(),
      mediaKey: input.mediaKey,
      bloomColor: input.bloomColor,
      transcript: input.transcript?.trim() || undefined,
      anchorId: input.anchorId,
      plantSeed: hashSeed(`${id}:${input.anchorId}:${plantedAt}`),
      plantedAt,
      waterings: [],
      authorLabel: input.authorLabel?.trim() || undefined,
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

  async resetDemo(): Promise<Memory[]> {
    this.memoryCache = this.seedFactory();
    this.persist();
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
// Amplify Gen 3 & Amazon Bedrock TODO stubs (intentionally throw, never fake)
// ---------------------------------------------------------------------------
//
// Wiring plan once the app is deployed (docs/deploy-runbook.md):
// - AmplifyMemoryStore: `createClient(backendUrl, publishableKey)` from
//   `@aws-amplifygen3/backend-client-js` (installed by
//   `aws amplifygen3 local init --type fullstack`), then PostgREST-style
//   queries against gardens/memories/waterings under the RLS policies in
//   migrations/20261216000001_init.sql. Requires a signed-in user (email/password).
// - AmplifyMediaStore: S3 integration (`aws amplifygen3 integration connect
//   s3 ...`) exposes BUCKET_NAME to SERVER code only, so uploads need a
//   server endpoint issuing presigned URLs. This static Vite SPA has no
//   server runtime yet — that is the blocker, stated honestly.
// - BedrockCaptionService: Bedrock integration (`integration connect
//   bedrock ...`) likewise exposes BEDROCK_MODEL_ID to server code only;
//   transcription + bilingual captions must run server-side, never with
//   credentials in the browser. Same server-runtime blocker.

export class AmplifyMemoryStore implements MemoryStore {
  constructor(private readonly config: BackendConfig) {}

  private notWired(): never {
    throw new Error(
      `Not wired yet: AmplifyMemoryStore has backend config (${this.config.backendUrl}) ` +
        'but the Data API client is not implemented. Install ' +
        '`@aws-amplifygen3/backend-client-js` via `aws amplifygen3 local init --type fullstack` ' +
        'and implement list/plant/water against gardens/memories/waterings (see docs/deploy-runbook.md).',
    );
  }

  async list(_gardenId?: string): Promise<Memory[]> {
    this.notWired();
  }

  async plant(_input: NewMemoryInput, _gardenId?: string): Promise<Memory> {
    this.notWired();
  }

  async water(
    _memoryId: string,
    _watering: { kind: Watering['kind']; body: string; mediaKey?: string },
  ): Promise<Memory> {
    this.notWired();
  }
}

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
 * seed, localStorage). With config, the memory store points at the Amplify
 * backend seam — which still throws "not wired yet" until the Data API
 * client lands, rather than silently pretending cloud sync works.
 * Media/captions stay local until a server runtime exists for the S3 and
 * Bedrock integrations.
 */
export function createGardenStores(config: BackendConfig | null): GardenStores {
  if (!config) {
    return {
      memoryStore: new LocalMemoryStore(),
      mediaStore: new LocalMediaStore(),
      captionService: new LocalCaptionService(),
      backendConfigured: false,
    };
  }
  return {
    memoryStore: new AmplifyMemoryStore(config),
    mediaStore: new LocalMediaStore(),
    captionService: new LocalCaptionService(),
    backendConfigured: true,
  };
}
