import type { Season } from '../types';

export const SEASON_BACKGROUND_URLS: Readonly<Record<Season, string>> = {
  spring: '/seasons/spring.webp',
  summer: '/seasons/summer.webp',
  autumn: '/seasons/autumn.webp',
  winter: '/seasons/winter.webp',
};

export const SEASON_CROSSFADE_MS = 720;

export interface CoverDrawRect {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export interface SeasonTransitionState {
  fromSeason: Season;
  toSeason: Season;
  startMs: number;
  durationMs?: number;
}

export interface ResolvedSeasonCrossfade {
  baseSeason: Season;
  overlaySeason: Season | null;
  overlayAlpha: number;
  isActive: boolean;
}

export interface DrawableBackgroundImage {
  naturalWidth?: number;
  naturalHeight?: number;
  width: number;
  height: number;
  complete?: boolean;
}

export type SeasonBackgroundImages = Partial<Record<Season, DrawableBackgroundImage>>;

export function computeCoverDrawRect(
  imageWidth: number,
  imageHeight: number,
  targetWidth: number,
  targetHeight: number,
): CoverDrawRect {
  const safeImgW = Math.max(1, imageWidth);
  const safeImgH = Math.max(1, imageHeight);
  const safeTargetW = Math.max(1, targetWidth);
  const safeTargetH = Math.max(1, targetHeight);

  const scale = Math.max(safeTargetW / safeImgW, safeTargetH / safeImgH);
  const dw = safeImgW * scale;
  const dh = safeImgH * scale;
  const dx = (safeTargetW - dw) * 0.5;
  const dy = (safeTargetH - dh) * 0.5;
  return { dx, dy, dw, dh };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function resolveSeasonCrossfade(
  transition: SeasonTransitionState,
  nowMs: number,
  reducedMotion = false,
): ResolvedSeasonCrossfade {
  const duration = transition.durationMs ?? SEASON_CROSSFADE_MS;
  if (reducedMotion || transition.fromSeason === transition.toSeason || duration <= 0) {
    return {
      baseSeason: transition.toSeason,
      overlaySeason: null,
      overlayAlpha: 1,
      isActive: false,
    };
  }

  const elapsed = Math.max(0, nowMs - transition.startMs);
  const progress = Math.min(1, elapsed / duration);
  if (progress >= 1) {
    return {
      baseSeason: transition.toSeason,
      overlaySeason: null,
      overlayAlpha: 1,
      isActive: false,
    };
  }

  return {
    baseSeason: transition.fromSeason,
    overlaySeason: transition.toSeason,
    overlayAlpha: easeInOutCubic(progress),
    isActive: true,
  };
}

export function isBackgroundImageReady(
  img: DrawableBackgroundImage | undefined,
): img is DrawableBackgroundImage {
  if (!img) return false;
  if (img.complete === false) return false;
  const w = img.naturalWidth ?? img.width;
  const h = img.naturalHeight ?? img.height;
  return w > 0 && h > 0;
}

export function preloadSeasonBackgrounds(
  onReady?: (season: Season) => void,
): { images: SeasonBackgroundImages; dispose: () => void } {
  const images: SeasonBackgroundImages = {};
  if (typeof Image === 'undefined') {
    return { images, dispose: () => {} };
  }

  let disposed = false;
  const entries = Object.entries(SEASON_BACKGROUND_URLS) as Array<[Season, string]>;
  const created: HTMLImageElement[] = [];

  for (const [season, url] of entries) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (disposed) return;
      images[season] = img;
      onReady?.(season);
    };
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      images[season] = img;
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
