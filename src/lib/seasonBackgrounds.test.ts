import { describe, expect, it } from 'vitest';
import type { Season } from '../types';
import {
  SEASON_BACKGROUND_URLS,
  SEASON_CROSSFADE_MS,
  computeCoverDrawRect,
  isBackgroundImageReady,
  resolveSeasonCrossfade,
} from './seasonBackgrounds';

const ALL_SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

describe('seasonBackgrounds', () => {
  it('maps every season to its optimized WebP public background path and validates image readiness', () => {
    for (const season of ALL_SEASONS) {
      expect(SEASON_BACKGROUND_URLS[season]).toBe(`/seasons/${season}.webp`);
    }

    expect(isBackgroundImageReady(undefined)).toBe(false);
    expect(isBackgroundImageReady({ width: 1600, height: 900, complete: false })).toBe(false);
    expect(isBackgroundImageReady({ width: 0, height: 0, complete: true })).toBe(false);
    expect(isBackgroundImageReady({ width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true })).toBe(true);
  });

  it('computes centered aspect-preserving cover rectangles for wider, taller, and matching viewports', () => {
    // Exact 16:9 match -> fills viewport with zero offset
    expect(computeCoverDrawRect(1600, 900, 1280, 720)).toEqual({
      dx: 0,
      dy: 0,
      dw: 1280,
      dh: 720,
    });

    // Taller viewport (1080x640, aspect 1.6875 < 1.778) -> fits height, crops left/right symmetrically
    const taller = computeCoverDrawRect(1600, 900, 1080, 640);
    expect(taller.dh).toBeCloseTo(640, 3);
    expect(taller.dy).toBeCloseTo(0, 3);
    expect(taller.dw).toBeCloseTo(640 * (1600 / 900), 3);
    expect(taller.dx).toBeCloseTo((1080 - taller.dw) / 2, 3);

    // Wider viewport (1600x700, aspect 2.286 > 1.778) -> fits width, crops top/bottom symmetrically
    const wider = computeCoverDrawRect(1600, 900, 1600, 700);
    expect(wider.dw).toBeCloseTo(1600, 3);
    expect(wider.dx).toBeCloseTo(0, 3);
    expect(wider.dh).toBeCloseTo(900, 3);
    expect(wider.dy).toBeCloseTo(-100, 3);
  });

  it('crossfades smoothly between seasons and snaps immediately when reducedMotion is enabled', () => {
    const startMs = 1000;
    const transition = { fromSeason: 'spring' as Season, toSeason: 'autumn' as Season, startMs };

    // At start: overlay alpha = 0 (showing spring fully)
    expect(resolveSeasonCrossfade(transition, startMs, false)).toEqual({
      baseSeason: 'spring',
      overlaySeason: 'autumn',
      overlayAlpha: 0,
      isActive: true,
    });

    // Midpoint: symmetric ease-in-out is 0.5
    const mid = resolveSeasonCrossfade(transition, startMs + SEASON_CROSSFADE_MS / 2, false);
    expect(mid.baseSeason).toBe('spring');
    expect(mid.overlaySeason).toBe('autumn');
    expect(mid.overlayAlpha).toBeCloseTo(0.5, 4);
    expect(mid.isActive).toBe(true);

    // Quarter-way: smooth ease-in progresses slower than linear (0.25)
    const quarter = resolveSeasonCrossfade(transition, startMs + SEASON_CROSSFADE_MS * 0.25, false);
    expect(quarter.overlayAlpha).toBeGreaterThan(0);
    expect(quarter.overlayAlpha).toBeLessThan(0.25);

    // After duration: settled on target season
    expect(resolveSeasonCrossfade(transition, startMs + SEASON_CROSSFADE_MS + 10, false)).toEqual({
      baseSeason: 'autumn',
      overlaySeason: null,
      overlayAlpha: 1,
      isActive: false,
    });

    // Reduced motion: snaps immediately without blending
    expect(resolveSeasonCrossfade(transition, startMs + 50, true)).toEqual({
      baseSeason: 'autumn',
      overlaySeason: null,
      overlayAlpha: 1,
      isActive: false,
    });
  });
});
