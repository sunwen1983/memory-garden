import type { GrowthStage, MemoryKind, Season } from '../types';
import { resolveSeasonCrossfade, type SeasonTransitionState } from './seasonBackgrounds';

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

interface PlantGroundingProfile {
  /** Downward sprite sink as a fraction of rendered height so tree roots overlap grass. */
  rootSinkRatio: number;
  shadowRxRatio: number;
  shadowRyFromRxRatio: number;
  shadowRyMaxHeightRatio: number;
  /** Upward shadow center offset from sprite bottom (fraction of dh), or null to use capped default tuck. */
  shadowContactOffsetRatio: number | null;
}

const TREE_GROUNDING_PROFILE: Readonly<PlantGroundingProfile> = {
  rootSinkRatio: 0.11,
  shadowRxRatio: 0.34,
  shadowRyFromRxRatio: 0.22,
  shadowRyMaxHeightRatio: 0.08,
  shadowContactOffsetRatio: 0.045,
};

const DEFAULT_GROUNDING_PROFILE: Readonly<PlantGroundingProfile> = {
  rootSinkRatio: 0,
  shadowRxRatio: 0.44,
  shadowRyFromRxRatio: 0.34,
  shadowRyMaxHeightRatio: 0.18,
  shadowContactOffsetRatio: null,
};

const BASE_HEIGHT_BY_CATEGORY: Readonly<Record<PlantSpriteCategory, readonly number[]>> = {
  tree: [30, 56, 76, 118, 118],
  shrub: [28, 39, 50, 62, 62],
  grass: [28, 40, 52, 64, 64],
  herb: [28, 35, 44, 54, 54],
};

const FALLBACK_ASPECT_BY_KEY: Readonly<Record<PlantSpriteKey, number>> = {
  sprout: 343 / 291,
  'shrub-young': 307 / 266,
  'shrub-mature': 470 / 426,
  'shrub-flourishing': 512 / 440,
  'grass-young': 171 / 187,
  'grass-mature': 238 / 395,
  'grass-flourishing': 324 / 512,
  'tree-young': 213 / 295,
  'tree-mature': 349 / 368,
  'tree-flourishing': 640 / 373,
  'herb-young': 163 / 197,
  'herb-mature': 337 / 324,
  'herb-flourishing': 445 / 483,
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
  shadowY: number;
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

  const isTreeSprite = resolved.category === 'tree' && resolved.key !== 'sprout';
  const grounding = isTreeSprite ? TREE_GROUNDING_PROFILE : DEFAULT_GROUNDING_PROFILE;
  const rootSinkY = dh * grounding.rootSinkRatio;

  const dx = anchorX - dw * 0.5;
  const dy = anchorY + rootSinkY - dh;
  const spriteBottomY = dy + dh;
  const centerX = anchorX;
  const centerY = dy + dh * 0.5;
  const hitRx = Math.max(20, Math.min(dw * 0.42, dh * 0.48));
  const hitRy = Math.max(24, dh * 0.46);
  const radius = Math.max(24, Math.min(dw, dh) * 0.46);
  const shadowRx = Math.max(dw * grounding.shadowRxRatio, 14 * safeScale);
  const shadowRy = Math.max(
    Math.min(shadowRx * grounding.shadowRyFromRxRatio, dh * grounding.shadowRyMaxHeightRatio),
    4.8 * safeScale,
  );
  const shadowY =
    grounding.shadowContactOffsetRatio !== null
      ? spriteBottomY - dh * grounding.shadowContactOffsetRatio
      : anchorY - Math.min(6, dh * 0.03);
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
    shadowY,
    shadowRx,
    shadowRy,
    haloRx,
    haloRy,
  };
}

export interface PlantSpriteFilterParams {
  sepia: number;
  hueRotateDeg: number;
  saturate: number;
  brightness: number;
  contrast: number;
}

export interface PlantSpriteOverlayParams {
  tintRgb: readonly [number, number, number];
  tintAlpha: number;
  blossomAlpha: number;
  sunlitAlpha: number;
  amberAlpha: number;
  snowAlpha: number;
}

export interface SeasonalPlantSpriteTreatment {
  filter: PlantSpriteFilterParams;
  cssFilter: string;
  overlay: PlantSpriteOverlayParams;
}

function formatPlantSpriteCssFilter(filter: PlantSpriteFilterParams): string {
  return `sepia(${filter.sepia.toFixed(3)}) hue-rotate(${filter.hueRotateDeg.toFixed(1)}deg) saturate(${filter.saturate.toFixed(3)}) brightness(${filter.brightness.toFixed(3)}) contrast(${filter.contrast.toFixed(3)})`;
}

function buildSeasonalTreatment(
  filter: PlantSpriteFilterParams,
  overlay: PlantSpriteOverlayParams,
): SeasonalPlantSpriteTreatment {
  return {
    filter,
    cssFilter: formatPlantSpriteCssFilter(filter),
    overlay,
  };
}

const SEASONAL_PLANT_SPRITE_TREATMENTS: Readonly<Record<Season, SeasonalPlantSpriteTreatment>> = {
  spring: buildSeasonalTreatment(
    { sepia: 0.08, hueRotateDeg: -8, saturate: 1.08, brightness: 1.06, contrast: 0.98 },
    { tintRgb: [246, 178, 198], tintAlpha: 0.24, blossomAlpha: 0.78, sunlitAlpha: 0, amberAlpha: 0, snowAlpha: 0 },
  ),
  summer: buildSeasonalTreatment(
    { sepia: 0, hueRotateDeg: -4, saturate: 1.24, brightness: 1.01, contrast: 1.05 },
    { tintRgb: [92, 168, 78], tintAlpha: 0.16, blossomAlpha: 0, sunlitAlpha: 0.52, amberAlpha: 0, snowAlpha: 0 },
  ),
  autumn: buildSeasonalTreatment(
    { sepia: 0.62, hueRotateDeg: -26, saturate: 1.58, brightness: 0.95, contrast: 1.04 },
    { tintRgb: [212, 108, 42], tintAlpha: 0.28, blossomAlpha: 0, sunlitAlpha: 0, amberAlpha: 0.82, snowAlpha: 0 },
  ),
  winter: buildSeasonalTreatment(
    { sepia: 0.06, hueRotateDeg: 24, saturate: 0.32, brightness: 1.14, contrast: 0.93 },
    { tintRgb: [232, 240, 250], tintAlpha: 0.32, blossomAlpha: 0, sunlitAlpha: 0, amberAlpha: 0, snowAlpha: 0.86 },
  ),
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function resolveSeasonalPlantSpriteTreatment(
  season: Season,
  transition?: SeasonTransitionState | null,
  nowMs = 0,
  reducedMotion = false,
): SeasonalPlantSpriteTreatment {
  if (!transition || transition.toSeason !== season) {
    return SEASONAL_PLANT_SPRITE_TREATMENTS[season];
  }
  const crossfade = resolveSeasonCrossfade(transition, nowMs, reducedMotion);
  if (!crossfade.isActive || !crossfade.overlaySeason) {
    return SEASONAL_PLANT_SPRITE_TREATMENTS[season];
  }

  const from = SEASONAL_PLANT_SPRITE_TREATMENTS[crossfade.baseSeason];
  const to = SEASONAL_PLANT_SPRITE_TREATMENTS[crossfade.overlaySeason];
  const t = crossfade.overlayAlpha;

  const filter: PlantSpriteFilterParams = {
    sepia: lerp(from.filter.sepia, to.filter.sepia, t),
    hueRotateDeg: lerp(from.filter.hueRotateDeg, to.filter.hueRotateDeg, t),
    saturate: lerp(from.filter.saturate, to.filter.saturate, t),
    brightness: lerp(from.filter.brightness, to.filter.brightness, t),
    contrast: lerp(from.filter.contrast, to.filter.contrast, t),
  };

  const overlay: PlantSpriteOverlayParams = {
    tintRgb: [
      Math.round(lerp(from.overlay.tintRgb[0], to.overlay.tintRgb[0], t)),
      Math.round(lerp(from.overlay.tintRgb[1], to.overlay.tintRgb[1], t)),
      Math.round(lerp(from.overlay.tintRgb[2], to.overlay.tintRgb[2], t)),
    ],
    tintAlpha: lerp(from.overlay.tintAlpha, to.overlay.tintAlpha, t),
    blossomAlpha: lerp(from.overlay.blossomAlpha, to.overlay.blossomAlpha, t),
    sunlitAlpha: lerp(from.overlay.sunlitAlpha, to.overlay.sunlitAlpha, t),
    amberAlpha: lerp(from.overlay.amberAlpha, to.overlay.amberAlpha, t),
    snowAlpha: lerp(from.overlay.snowAlpha, to.overlay.snowAlpha, t),
  };

  return buildSeasonalTreatment(filter, overlay);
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
