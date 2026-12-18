import { describe, expect, it } from 'vitest';
import type { GrowthStage, MemoryKind, Season } from '../types';
import {
  PLANT_SPRITE_URLS,
  computePlantSpriteLayout,
  isPlantSpriteReady,
  preloadPlantSprites,
  resolvePlantSprite,
  resolveSeasonalPlantSpriteTreatment,
  type PlantSpriteKey,
} from './plantSprites';

const ALL_KINDS: readonly MemoryKind[] = ['photo', 'voice', 'milestone', 'note'];
const ALL_STAGES: readonly GrowthStage[] = [0, 1, 2, 3, 4];

describe('plantSprites mapping & reachability', () => {
  it('maps every (kind, stage) to the expected watercolor sprite URL and scales up stage 4', () => {
    const expectedMatrix: ReadonlyArray<{
      kind: MemoryKind;
      stage: GrowthStage;
      key: string;
      url: string;
    }> = [
      // Stage 0 -> shared sprout sprite for every memory kind
      { kind: 'photo', stage: 0, key: 'sprout', url: '/plants/sprout.webp' },
      { kind: 'voice', stage: 0, key: 'sprout', url: '/plants/sprout.webp' },
      { kind: 'milestone', stage: 0, key: 'sprout', url: '/plants/sprout.webp' },
      { kind: 'note', stage: 0, key: 'sprout', url: '/plants/sprout.webp' },

      // photo -> shrub
      { kind: 'photo', stage: 1, key: 'shrub-young', url: '/plants/shrub-young.webp' },
      { kind: 'photo', stage: 2, key: 'shrub-mature', url: '/plants/shrub-mature.webp' },
      { kind: 'photo', stage: 3, key: 'shrub-flourishing', url: '/plants/shrub-flourishing.webp' },
      { kind: 'photo', stage: 4, key: 'shrub-flourishing', url: '/plants/shrub-flourishing.webp' },

      // voice -> grass
      { kind: 'voice', stage: 1, key: 'grass-young', url: '/plants/grass-young.webp' },
      { kind: 'voice', stage: 2, key: 'grass-mature', url: '/plants/grass-mature.webp' },
      { kind: 'voice', stage: 3, key: 'grass-flourishing', url: '/plants/grass-flourishing.webp' },
      { kind: 'voice', stage: 4, key: 'grass-flourishing', url: '/plants/grass-flourishing.webp' },

      // milestone -> tree
      { kind: 'milestone', stage: 1, key: 'tree-young', url: '/plants/tree-young.webp' },
      { kind: 'milestone', stage: 2, key: 'tree-mature', url: '/plants/tree-mature.webp' },
      { kind: 'milestone', stage: 3, key: 'tree-flourishing', url: '/plants/tree-flourishing.webp' },
      { kind: 'milestone', stage: 4, key: 'tree-flourishing', url: '/plants/tree-flourishing.webp' },

      // note -> herb
      { kind: 'note', stage: 1, key: 'herb-young', url: '/plants/herb-young.webp' },
      { kind: 'note', stage: 2, key: 'herb-mature', url: '/plants/herb-mature.webp' },
      { kind: 'note', stage: 3, key: 'herb-flourishing', url: '/plants/herb-flourishing.webp' },
      { kind: 'note', stage: 4, key: 'herb-flourishing', url: '/plants/herb-flourishing.webp' },
    ];

    for (const row of expectedMatrix) {
      const resolved = resolvePlantSprite(row.kind, row.stage);
      expect(resolved.key).toBe(row.key);
      expect(resolved.url).toBe(row.url);
    }

    // Stage 4 reuses flourishing sprite but scales up compared to stage 3
    for (const kind of ALL_KINDS) {
      const s3 = resolvePlantSprite(kind, 3);
      const s4 = resolvePlantSprite(kind, 4);
      expect(s4.key).toBe(s3.key);
      expect(s4.stageScale).toBeGreaterThan(s3.stageScale);
    }
  });

  it('reaches every sprite asset in the 13-file public/plants/ set through at least one (kind, stage) pair with zero orphans', () => {
    const expectedPlantAssets = [
      '/plants/grass-flourishing.webp',
      '/plants/grass-mature.webp',
      '/plants/grass-young.webp',
      '/plants/herb-flourishing.webp',
      '/plants/herb-mature.webp',
      '/plants/herb-young.webp',
      '/plants/shrub-flourishing.webp',
      '/plants/shrub-mature.webp',
      '/plants/shrub-young.webp',
      '/plants/sprout.webp',
      '/plants/tree-flourishing.webp',
      '/plants/tree-mature.webp',
      '/plants/tree-young.webp',
    ];

    const reachableUrls = new Set<string>();
    for (const kind of ALL_KINDS) {
      for (const stage of ALL_STAGES) {
        reachableUrls.add(resolvePlantSprite(kind, stage).url);
      }
    }

    const catalogUrls = Object.values(PLANT_SPRITE_URLS).sort();
    expect(Array.from(reachableUrls).sort()).toEqual(expectedPlantAssets);
    expect(catalogUrls).toEqual(expectedPlantAssets);
  });

  it('uses unclipped full-sprite fallback aspect ratios for all 13 sprites', () => {
    const expectedDims: ReadonlyArray<{
      kind: MemoryKind;
      stage: GrowthStage;
      key: PlantSpriteKey;
      width: number;
      height: number;
    }> = [
      { kind: 'photo', stage: 0, key: 'sprout', width: 343, height: 291 },
      { kind: 'photo', stage: 1, key: 'shrub-young', width: 307, height: 266 },
      { kind: 'photo', stage: 2, key: 'shrub-mature', width: 470, height: 426 },
      { kind: 'photo', stage: 3, key: 'shrub-flourishing', width: 512, height: 440 },
      { kind: 'voice', stage: 1, key: 'grass-young', width: 171, height: 187 },
      { kind: 'voice', stage: 2, key: 'grass-mature', width: 238, height: 395 },
      { kind: 'voice', stage: 3, key: 'grass-flourishing', width: 324, height: 512 },
      { kind: 'milestone', stage: 1, key: 'tree-young', width: 213, height: 295 },
      { kind: 'milestone', stage: 2, key: 'tree-mature', width: 349, height: 368 },
      { kind: 'milestone', stage: 3, key: 'tree-flourishing', width: 640, height: 538 },
      { kind: 'note', stage: 1, key: 'herb-young', width: 163, height: 197 },
      { kind: 'note', stage: 2, key: 'herb-mature', width: 337, height: 324 },
      { kind: 'note', stage: 3, key: 'herb-flourishing', width: 445, height: 483 },
    ];

    for (const { kind, stage, key, width, height } of expectedDims) {
      const layout = computePlantSpriteLayout({
        kind,
        stage,
        anchorX: 400,
        anchorY: 400,
        scale: 1,
      });
      expect(layout.dw / layout.dh, `${key} fallback aspect should match ${width}x${height}`).toBeCloseTo(
        width / height,
        3,
      );
    }
  });
});

describe('computePlantSpriteLayout', () => {
  it('anchors bottom-center at (anchorX, anchorY), preserves sprite aspect ratio, scales with depthScale, and scales up stage 4', () => {
    const shrubSprite = { width: 433, height: 512, naturalWidth: 433, naturalHeight: 512, complete: true };
    const anchorX = 320;
    const anchorY = 480;

    const stage3 = computePlantSpriteLayout({
      kind: 'photo',
      stage: 3,
      anchorX,
      anchorY,
      scale: 1.5,
      sprite: shrubSprite,
    });

    // Bottom-center sits strictly at (anchorX, anchorY)
    expect(stage3.dx + stage3.dw / 2).toBeCloseTo(anchorX, 5);
    expect(stage3.dy + stage3.dh).toBeCloseTo(anchorY, 5);
    // Natural aspect ratio preserved
    expect(stage3.dw / stage3.dh).toBeCloseTo(433 / 512, 4);
    // Visual center is horizontally centered and vertically midway up the sprite
    expect(stage3.centerX).toBeCloseTo(anchorX, 5);
    expect(stage3.centerY).toBeLessThan(anchorY);
    expect(stage3.centerY).toBeGreaterThan(stage3.dy);
    // Soft ground shadow ellipse is wider than tall
    expect(stage3.shadowRx).toBeGreaterThan(stage3.shadowRy * 2);

    // Stage 4 uses same flourishing sprite but scales up clearly above stage 3
    const stage4 = computePlantSpriteLayout({
      kind: 'photo',
      stage: 4,
      anchorX,
      anchorY,
      scale: 1.5,
      sprite: shrubSprite,
    });
    expect(stage4.dh).toBeGreaterThan(stage3.dh * 1.12);
    expect(stage4.dw).toBeGreaterThan(stage3.dw * 1.12);
    expect(stage4.dx + stage4.dw / 2).toBeCloseTo(anchorX, 5);
    expect(stage4.dy + stage4.dh).toBeCloseTo(anchorY, 5);

    // Scales linearly with depthScale / scale factor
    const doubled = computePlantSpriteLayout({
      kind: 'photo',
      stage: 3,
      anchorX,
      anchorY,
      scale: 3.0,
      sprite: shrubSprite,
    });
    expect(doubled.dw).toBeCloseTo(stage3.dw * 2, 4);
    expect(doubled.dh).toBeCloseTo(stage3.dh * 2, 4);

    // Tall grass sprite receives a taller-than-wide breathing halo framing its silhouette
    const grassSprite = { width: 226, height: 512, naturalWidth: 226, naturalHeight: 512, complete: true };
    const grassLayout = computePlantSpriteLayout({
      kind: 'voice',
      stage: 3,
      anchorX: 500,
      anchorY: 460,
      scale: 1.8,
      sprite: grassSprite,
    });
    expect(grassLayout.haloRy).toBeGreaterThan(grassLayout.haloRx);

    // Growth height increases monotonically from stage 0 -> 1 -> 2 -> 3 -> 4 for every kind
    for (const kind of ALL_KINDS) {
      const heights = ALL_STAGES.map(
        (stage) =>
          computePlantSpriteLayout({ kind, stage, anchorX: 400, anchorY: 400, scale: 1.5 }).dh,
      );
      for (let i = 1; i < heights.length; i += 1) {
        expect(heights[i], `${kind} stage ${i} should be taller than stage ${i - 1}`).toBeGreaterThan(
          heights[i - 1],
        );
      }
    }
  });

  it('scales up trees and all user plants while keeping evergreen milestone trees below the grove skyline', () => {
    const heightAtUnitScale = (kind: MemoryKind, stage: GrowthStage): number =>
      computePlantSpriteLayout({ kind, stage, anchorX: 400, anchorY: 400, scale: 1 }).dh;

    // Grounded grove-heart evergreen milestone tree (y=0.525, depthScale=0.78) on a 1600x920 landscape
    // reads grand while staying below the grove skyline (~18% height), sinks roots ~8-12% into the grass,
    // and seats its foreshortened ground shadow directly under/around the sunk roots
    const groveAnchorY = 0.525 * 920;
    const groveScale = 0.78 * Math.min(1600 / 1080, 920 / 640) * 1.95;
    const evergreenTree = computePlantSpriteLayout({
      kind: 'milestone',
      stage: 4,
      anchorX: 0.54 * 1600,
      anchorY: groveAnchorY,
      scale: groveScale,
    });
    expect(evergreenTree.dh).toBeGreaterThanOrEqual(290);
    expect(evergreenTree.dy).toBeGreaterThan(920 * 0.18);
    const treeBottomY = evergreenTree.dy + evergreenTree.dh;
    const treeSinkRatio = (treeBottomY - groveAnchorY) / evergreenTree.dh;
    expect(treeSinkRatio).toBeGreaterThanOrEqual(0.08);
    expect(treeSinkRatio).toBeLessThanOrEqual(0.12);
    // Ground shadow sits directly on the sunk roots (between anchorY and sprite bottom) and stays tightly foreshortened
    expect(evergreenTree.shadowY).toBeGreaterThan(groveAnchorY);
    expect(evergreenTree.shadowY).toBeLessThan(treeBottomY);
    expect(treeBottomY - evergreenTree.shadowY).toBeLessThanOrEqual(evergreenTree.dh * 0.06);
    expect(evergreenTree.shadowRx).toBeGreaterThan(evergreenTree.dw * 0.3);
    expect(evergreenTree.shadowRx).toBeLessThanOrEqual(evergreenTree.dw * 0.4);
    expect(evergreenTree.shadowRy).toBeLessThanOrEqual(evergreenTree.dh * 0.09);
    expect(evergreenTree.shadowRx).toBeGreaterThan(evergreenTree.shadowRy * 3);

    // Every tree stage (1..4) sinks ~8-12% into ground; milestone stage 0 (sprout) and all non-tree plants stay unsunk
    for (const stage of [1, 2, 3, 4] as const) {
      const treeLayout = computePlantSpriteLayout({
        kind: 'milestone',
        stage,
        anchorX: 400,
        anchorY: 400,
        scale: 1.5,
      });
      const sinkRatio = (treeLayout.dy + treeLayout.dh - 400) / treeLayout.dh;
      expect(sinkRatio, `milestone stage ${stage} should sink 8-12%`).toBeGreaterThanOrEqual(0.08);
      expect(sinkRatio, `milestone stage ${stage} should sink 8-12%`).toBeLessThanOrEqual(0.12);
      expect(treeLayout.shadowY, `milestone stage ${stage} shadowY should sit on sunk roots`).toBeGreaterThan(400);
      expect(treeLayout.shadowY, `milestone stage ${stage} shadowY should stay above bottom root tip`).toBeLessThan(
        treeLayout.dy + treeLayout.dh,
      );
    }
    const milestoneSprout = computePlantSpriteLayout({
      kind: 'milestone',
      stage: 0,
      anchorX: 400,
      anchorY: 400,
      scale: 1.5,
    });
    expect(milestoneSprout.dy + milestoneSprout.dh).toBeCloseTo(400, 5);
    expect(milestoneSprout.shadowY).toBeLessThanOrEqual(400);

    for (const kind of ['photo', 'voice', 'note'] as const) {
      for (const stage of ALL_STAGES) {
        const otherLayout = computePlantSpriteLayout({
          kind,
          stage,
          anchorX: 400,
          anchorY: 400,
          scale: 1.5,
        });
        expect(
          otherLayout.dy + otherLayout.dh,
          `${kind} stage ${stage} must not sink below anchorY`,
        ).toBeCloseTo(400, 5);
        expect(otherLayout.shadowY, `${kind} stage ${stage} shadowY should stay tucked at anchorY`).toBeLessThanOrEqual(
          400,
        );
      }
    }

    // Enlarged spec-target heights at unit scale across milestone growth stages and flourishing categories
    expect(heightAtUnitScale('milestone', 0)).toBeCloseTo(30, 5);
    expect(heightAtUnitScale('milestone', 1)).toBeCloseTo(56, 5);
    expect(heightAtUnitScale('milestone', 2)).toBeCloseTo(76, 5);
    expect(heightAtUnitScale('milestone', 3)).toBeCloseTo(118, 5);
    expect(heightAtUnitScale('milestone', 4)).toBeCloseTo(139.24, 5);

    expect(heightAtUnitScale('photo', 0)).toBeCloseTo(28, 5);
    expect(heightAtUnitScale('photo', 3)).toBeCloseTo(62, 5);
    expect(heightAtUnitScale('voice', 3)).toBeCloseTo(64, 5);
    expect(heightAtUnitScale('note', 3)).toBeCloseTo(54, 5);
    expect(heightAtUnitScale('milestone', 3)).toBeGreaterThan(heightAtUnitScale('voice', 3));
    expect(heightAtUnitScale('voice', 3)).toBeGreaterThan(heightAtUnitScale('photo', 3));
    expect(heightAtUnitScale('photo', 3)).toBeGreaterThan(heightAtUnitScale('note', 3));
  });
});

describe('isPlantSpriteReady & preloadPlantSprites', () => {
  it('validates sprite readiness and preloads all 13 plant sprites with safe disposal', () => {
    expect(isPlantSpriteReady(undefined)).toBe(false);
    expect(isPlantSpriteReady({ width: 400, height: 512, complete: false })).toBe(false);
    expect(isPlantSpriteReady({ width: 0, height: 0, complete: true })).toBe(false);
    expect(
      isPlantSpriteReady({ width: 400, height: 512, naturalWidth: 400, naturalHeight: 512, complete: true }),
    ).toBe(true);

    // Safe no-op in Node when Image is unavailable
    const prevImage = globalThis.Image;
    try {
      (globalThis as { Image?: unknown }).Image = undefined;
      const noDom = preloadPlantSprites();
      expect(noDom.images).toEqual({});
      expect(() => noDom.dispose()).not.toThrow();

      // Browser Image preloading: requests all 13 sprite URLs, notifies onReady, detaches on dispose
      const created: Array<{
        src: string;
        decoding: string;
        complete: boolean;
        naturalWidth: number;
        naturalHeight: number;
        width: number;
        height: number;
        onload: (() => void) | null;
      }> = [];

      class FakeImage {
        src = '';
        decoding = '';
        complete = false;
        naturalWidth = 0;
        naturalHeight = 0;
        width = 0;
        height = 0;
        onload: (() => void) | null = null;
        constructor() {
          created.push(this);
        }
      }

      (globalThis as { Image?: unknown }).Image = FakeImage;
      const readyKeys: PlantSpriteKey[] = [];
      const handle = preloadPlantSprites((key) => readyKeys.push(key));

      expect(created).toHaveLength(13);
      expect(created.map((img) => img.src).sort()).toEqual(Object.values(PLANT_SPRITE_URLS).sort());
      expect(created.every((img) => img.decoding === 'async')).toBe(true);

      // Simulate first image finishing load
      const first = created[0];
      first.complete = true;
      first.naturalWidth = 378;
      first.naturalHeight = 384;
      first.width = 378;
      first.height = 384;
      first.onload?.();

      expect(readyKeys).toHaveLength(1);
      expect(handle.images[readyKeys[0]]).toBe(first);

      // After dispose, onload handlers are cleared and late loads do not mutate images
      handle.dispose();
      expect(created.every((img) => img.onload === null)).toBe(true);
    } finally {
      (globalThis as { Image?: unknown }).Image = prevImage;
    }
  });
});

describe('resolveSeasonalPlantSpriteTreatment', () => {
  const ALL_SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

  it('produces distinct seasonal CSS filters and overlays across all 4 seasons and smoothly interpolates transitions', () => {
    const spring = resolveSeasonalPlantSpriteTreatment('spring');
    const summer = resolveSeasonalPlantSpriteTreatment('summer');
    const autumn = resolveSeasonalPlantSpriteTreatment('autumn');
    const winter = resolveSeasonalPlantSpriteTreatment('winter');

    // Every season has a distinct, valid CSS filter string
    const filters = new Set(ALL_SEASONS.map((s) => resolveSeasonalPlantSpriteTreatment(s).cssFilter));
    expect(filters.size).toBe(4);
    for (const treatment of [spring, summer, autumn, winter]) {
      expect(treatment.cssFilter).toMatch(/sepia\(/);
      expect(treatment.cssFilter).toMatch(/hue-rotate\(/);
      expect(treatment.cssFilter).toMatch(/saturate\(/);
      expect(treatment.cssFilter).toMatch(/brightness\(/);
      expect(treatment.cssFilter).toMatch(/contrast\(/);
    }

    // Unified style across all 4 seasons: subtle tint wash only (no solid spot-overlay alphas), plus winter snow
    for (const [name, treatment] of [
      ['spring', spring],
      ['summer', summer],
      ['autumn', autumn],
      ['winter', winter],
    ] as const) {
      expect(treatment.overlay.tintAlpha, `${name} tintAlpha should stay subtle`).toBeGreaterThanOrEqual(0.06);
      expect(treatment.overlay.tintAlpha, `${name} tintAlpha should stay subtle`).toBeLessThanOrEqual(0.2);
      const overlayRecord = treatment.overlay as unknown as Record<string, unknown>;
      expect(overlayRecord.blossomAlpha, `${name} must not expose spot blossomAlpha`).toBeUndefined();
      expect(overlayRecord.sunlitAlpha, `${name} must not expose spot sunlitAlpha`).toBeUndefined();
      expect(overlayRecord.amberAlpha, `${name} must not expose spot amberAlpha`).toBeUndefined();
    }

    // Spring: subtle warm blossom tint, no snow
    expect(spring.overlay.tintRgb[0]).toBeGreaterThan(225);
    expect(spring.overlay.tintRgb[2]).toBeGreaterThan(spring.overlay.tintRgb[1]);
    expect(spring.overlay.snowAlpha).toBe(0);

    // Summer: vibrant lush green (no sepia wash, elevated saturation, subtle green tint), no snow
    expect(summer.filter.sepia).toBe(0);
    expect(summer.filter.saturate).toBeGreaterThan(1.08);
    expect(summer.overlay.tintRgb[1]).toBeGreaterThan(summer.overlay.tintRgb[0] + 35);
    expect(summer.overlay.tintRgb[1]).toBeGreaterThan(summer.overlay.tintRgb[2] + 35);
    expect(summer.overlay.snowAlpha).toBe(0);

    // Autumn: warm golden-amber shift (moderate sepia + gentle negative hue-rotate, avoiding salmon-pink)
    expect(autumn.filter.sepia).toBeGreaterThanOrEqual(0.45);
    expect(autumn.filter.hueRotateDeg).toBeLessThanOrEqual(-10);
    expect(autumn.filter.hueRotateDeg).toBeGreaterThanOrEqual(-18);
    expect(autumn.filter.saturate).toBeGreaterThan(1.2);
    expect(autumn.overlay.tintRgb[0]).toBeGreaterThan(190);
    expect(autumn.overlay.tintRgb[0]).toBeGreaterThan(autumn.overlay.tintRgb[1] + 50);
    expect(autumn.overlay.tintRgb[2]).toBeLessThan(80);
    expect(autumn.overlay.snowAlpha).toBe(0);

    // Winter: desaturated frosted cool tint + snow dusting alpha active
    expect(winter.filter.saturate).toBeLessThanOrEqual(0.48);
    expect(winter.filter.brightness).toBeGreaterThanOrEqual(1.04);
    expect(winter.overlay.tintRgb[2]).toBeGreaterThanOrEqual(winter.overlay.tintRgb[1]);
    expect(winter.overlay.tintRgb[1]).toBeGreaterThanOrEqual(winter.overlay.tintRgb[0]);
    expect(winter.overlay.tintRgb[0]).toBeGreaterThanOrEqual(210);
    expect(winter.overlay.snowAlpha).toBeGreaterThan(0.6);

    // Smooth transition from spring -> winter: monotonic midpoint interpolation
    const transition = { fromSeason: 'spring' as const, toSeason: 'winter' as const, startMs: 1000, durationMs: 720 };
    const atStart = resolveSeasonalPlantSpriteTreatment('winter', transition, 1000, false);
    const atMid = resolveSeasonalPlantSpriteTreatment('winter', transition, 1360, false);
    const atEnd = resolveSeasonalPlantSpriteTreatment('winter', transition, 1720, false);

    expect(atStart.filter.saturate).toBeCloseTo(spring.filter.saturate, 3);
    expect(atEnd.filter.saturate).toBeCloseTo(winter.filter.saturate, 3);
    expect(atMid.filter.saturate).toBeLessThan(spring.filter.saturate);
    expect(atMid.filter.saturate).toBeGreaterThan(winter.filter.saturate);
    expect(atMid.overlay.snowAlpha).toBeGreaterThan(0.1);
    expect(atMid.overlay.snowAlpha).toBeLessThan(winter.overlay.snowAlpha - 0.1);
    expect(atMid.cssFilter).not.toBe(spring.cssFilter);
    expect(atMid.cssFilter).not.toBe(winter.cssFilter);

    // Reduced motion snaps straight to target season with no intermediate blend
    const reduced = resolveSeasonalPlantSpriteTreatment('winter', transition, 1180, true);
    expect(reduced.cssFilter).toBe(winter.cssFilter);
    expect(reduced.overlay.snowAlpha).toBeCloseTo(winter.overlay.snowAlpha, 4);

    // Stale transition (pointing to an older season before effect syncs) never overrides requested season
    const stale = resolveSeasonalPlantSpriteTreatment(
      'autumn',
      { fromSeason: 'spring', toSeason: 'summer', startMs: 0, durationMs: 720 },
      5000,
      false,
    );
    expect(stale.cssFilter).toBe(autumn.cssFilter);
    expect(stale.overlay.tintAlpha).toBeCloseTo(autumn.overlay.tintAlpha, 4);
  });
});
