import type { GrowthStage, MemoryKind } from '../types';

export type PlantSpriteCategory = 'shrub' | 'grass' | 'tree' | 'herb';
export type PlantSpriteTier = 'young' | 'mature' | 'flourishing';
export type PlantSpriteKey = 'sprout' | `${PlantSpriteCategory}-${PlantSpriteTier}`;

export const PLANT_SPRITE_URLS: Readonly<Record<PlantSpriteKey, string>> = {
  sprout: '/plants/sprout.webp',
  'shrub-young': '/plants/shrub-young.webp',
  'shrub-mature': '/plants/shrub-mature.webp',
  'shrub-flourishing': '/plants/shrub-flourishing.webp',
  'grass-young': '/plants/grass-young.webp',
  'grass-mature': '/plants/grass-mature.webp',
  'grass-flourishing': '/plants/grass-flourishing.webp',
  'tree-young': '/plants/tree-young.webp',
  'tree-mature': '/plants/tree-mature.webp',
  'tree-flourishing': '/plants/tree-flourishing.webp',
  'herb-young': '/plants/herb-young.webp',
  'herb-mature': '/plants/herb-mature.webp',
  'herb-flourishing': '/plants/herb-flourishing.webp',
};

const KIND_TO_CATEGORY: Readonly<Record<MemoryKind, PlantSpriteCategory>> = {
  photo: 'shrub',
  voice: 'grass',
  milestone: 'tree',
  note: 'herb',
};

const STAGE_FOUR_SCALE_MULTIPLIER = 1.18;

const BASE_HEIGHT_BY_CATEGORY: Readonly<Record<PlantSpriteCategory, readonly number[]>> = {
  tree: [24, 58, 84, 108, 108],
  shrub: [24, 34, 46, 58, 58],
  grass: [24, 36, 48, 60, 60],
  herb: [24, 28, 38, 48, 48],
};

const FALLBACK_ASPECT_BY_KEY: Readonly<Record<PlantSpriteKey, number>> = {
  sprout: 378 / 384,
  'shrub-young': 512 / 464,
  'shrub-mature': 480 / 512,
  'shrub-flourishing': 433 / 512,
  'grass-young': 311 / 512,
  'grass-mature': 242 / 512,
  'grass-flourishing': 226 / 512,
  'tree-young': 293 / 512,
  'tree-mature': 263 / 512,
  'tree-flourishing': 354 / 512,
  'herb-young': 429 / 512,
  'herb-mature': 390 / 512,
  'herb-flourishing': 344 / 512,
};

export interface DrawablePlantSprite {
  naturalWidth?: number;
  naturalHeight?: number;
  width: number;
  height: number;
  complete?: boolean;
}

export type PlantSpriteImages = Partial<Record<PlantSpriteKey, DrawablePlantSprite>>;

export interface ResolvedPlantSprite {
  key: PlantSpriteKey;
  url: string;
  category: PlantSpriteCategory;
  stageScale: number;
}

export interface PlantSpriteLayout {
  resolved: ResolvedPlantSprite;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  centerX: number;
  centerY: number;
  radius: number;
  hitRx: number;
  hitRy: number;
  shadowRx: number;
  shadowRy: number;
  haloRx: number;
  haloRy: number;
}

export function resolvePlantSprite(kind: MemoryKind, stage: GrowthStage): ResolvedPlantSprite {
  const category = KIND_TO_CATEGORY[kind];
  if (stage === 0) {
    return {
      key: 'sprout',
      url: PLANT_SPRITE_URLS.sprout,
      category,
      stageScale: 1,
    };
  }

  const tier: PlantSpriteTier =
    stage === 1 ? 'young' : stage === 2 ? 'mature' : 'flourishing';
  const key: PlantSpriteKey = `${category}-${tier}`;

  return {
    key,
    url: PLANT_SPRITE_URLS[key],
    category,
    stageScale: stage === 4 ? STAGE_FOUR_SCALE_MULTIPLIER : 1,
  };
}

export function computePlantSpriteLayout(input: {
  kind: MemoryKind;
  stage: GrowthStage;
  anchorX: number;
  anchorY: number;
  scale: number;
  sprite?: DrawablePlantSprite;
}): PlantSpriteLayout {
  const { kind, stage, anchorX, anchorY, scale, sprite } = input;
  const resolved = resolvePlantSprite(kind, stage);
  const safeScale = Math.max(0.05, scale);
  const baseHeight = BASE_HEIGHT_BY_CATEGORY[resolved.category][stage];
  const dh = baseHeight * safeScale * resolved.stageScale;

  const spriteW = sprite?.naturalWidth ?? sprite?.width ?? 0;
  const spriteH = sprite?.naturalHeight ?? sprite?.height ?? 0;
  const aspect =
    spriteW > 0 && spriteH > 0 ? spriteW / spriteH : FALLBACK_ASPECT_BY_KEY[resolved.key];
  const dw = dh * aspect;

  const dx = anchorX - dw * 0.5;
  const dy = anchorY - dh;
  const centerX = anchorX;
  const centerY = anchorY - dh * 0.5;
  const hitRx = Math.max(20, dw * 0.42);
  const hitRy = Math.max(24, dh * 0.46);
  const radius = Math.max(24, Math.min(dw, dh) * 0.46);
  const shadowRx = Math.max(dw * 0.44, 14 * safeScale);
  const shadowRy = Math.max(shadowRx * 0.34, 4.8 * safeScale);
  const haloRx = Math.max(dw * 0.58, 15 * safeScale);
  const haloRy = Math.max(dh * 0.56, 17 * safeScale);

  return {
    resolved,
    dx,
    dy,
    dw,
    dh,
    centerX,
    centerY,
    radius,
    hitRx,
    hitRy,
    shadowRx,
    shadowRy,
    haloRx,
    haloRy,
  };
}

export function isPlantSpriteReady(
  img: DrawablePlantSprite | undefined,
): img is DrawablePlantSprite {
  if (!img) return false;
  if (img.complete === false) return false;
  const w = img.naturalWidth ?? img.width;
  const h = img.naturalHeight ?? img.height;
  return w > 0 && h > 0;
}

export function preloadPlantSprites(
  onReady?: (key: PlantSpriteKey) => void,
): { images: PlantSpriteImages; dispose: () => void } {
  const images: PlantSpriteImages = {};
  if (typeof Image === 'undefined') {
    return { images, dispose: () => {} };
  }

  let disposed = false;
  const entries = Object.entries(PLANT_SPRITE_URLS) as Array<[PlantSpriteKey, string]>;
  const created: HTMLImageElement[] = [];

  for (const [key, url] of entries) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (disposed) return;
      images[key] = img;
      onReady?.(key);
    };
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      images[key] = img;
    }
    created.push(img);
  }

  return {
    images,
    dispose: () => {
      disposed = true;
      for (const img of created) {
        img.onload = null;
      }
    },
  };
}
