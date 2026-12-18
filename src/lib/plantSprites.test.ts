import { describe, expect, it } from 'vitest';
import type { GrowthStage, MemoryKind } from '../types';
import {
  PLANT_SPRITE_URLS,
  computePlantSpriteLayout,
  isPlantSpriteReady,
  preloadPlantSprites,
  resolvePlantSprite,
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

  it('keeps flourishing milestone trees below the grove skyline and orders category heights cleanly', () => {
    const heightAtUnitScale = (kind: MemoryKind, stage: GrowthStage): number =>
      computePlantSpriteLayout({ kind, stage, anchorX: 400, anchorY: 400, scale: 1 }).dh;

    // Grove-heart milestone tree on a 1600x920 landscape stays well below the upper sky band
    const groveAnchorY = 0.46 * 920;
    const groveScale = 0.74 * Math.min(1600 / 1080, 920 / 640) * 1.95;
    const evergreenTree = computePlantSpriteLayout({
      kind: 'milestone',
      stage: 4,
      anchorX: 0.54 * 1600,
      anchorY: groveAnchorY,
      scale: groveScale,
    });
    expect(evergreenTree.dy).toBeGreaterThan(920 * 0.24);

    // Spec-target heights at unit scale across milestone growth stages and flourishing categories
    expect(heightAtUnitScale('milestone', 0)).toBeCloseTo(24, 5);
    expect(heightAtUnitScale('milestone', 1)).toBeCloseTo(44, 5);
    expect(heightAtUnitScale('milestone', 2)).toBeCloseTo(60, 5);
    expect(heightAtUnitScale('milestone', 3)).toBeCloseTo(72, 5);
    expect(heightAtUnitScale('milestone', 4)).toBeCloseTo(84.96, 5);

    expect(heightAtUnitScale('photo', 3)).toBeCloseTo(45, 5);
    expect(heightAtUnitScale('voice', 3)).toBeCloseTo(46, 5);
    expect(heightAtUnitScale('note', 3)).toBeCloseTo(37, 5);
    expect(heightAtUnitScale('milestone', 3)).toBeGreaterThan(heightAtUnitScale('voice', 3));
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
