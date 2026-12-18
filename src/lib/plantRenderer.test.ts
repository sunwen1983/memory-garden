import { describe, expect, it } from 'vitest';
import type { Memory, Season } from '../types';
import { EAST_GARDEN_ANCHORS, EAST_POND_GEOMETRY, GARDEN_ANCHORS, isInsidePond } from './garden';
import {
  buildBrokenCanopyPlan,
  buildSkyWashPlan,
  buildWatercolorCloudWashPlan,
  buildWinterSnowDriftPlan,
  findNearestEmptyAnchorForGroundClick,
  generatePaperSubstrateField,
  getGardenDecorationLayout,
  getIllustratedOverlayConfig,
  getPlantWatercolorStyle,
  getSceneMetrics,
  getSeasonPalette,
  getStaticLayerCacheKey,
  getWatercolorLayerPlan,
  hitTestEmptyAnchor,
  renderGardenScene,
} from './plantRenderer';
import { createDemoSeedMemories } from './seed';
import {
  PLANT_SPRITE_URLS,
  resolvePlantSprite,
  type DrawablePlantSprite,
  type PlantSpriteImages,
  type PlantSpriteKey,
} from './plantSprites';

const ALL_SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function luminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('getSeasonPalette', () => {
  it('provides distinct, complete warm storybook palettes for all four seasons and dusk', () => {
    const dayPalettes = ALL_SEASONS.map((s) => getSeasonPalette(s, false));
    const duskPalettes = ALL_SEASONS.map((s) => getSeasonPalette(s, true));

    // Each season has its own distinct meadow & sky mood
    const meadowTops = new Set(dayPalettes.map((p) => p.meadowTop));
    expect(meadowTops.size).toBe(4);

    for (let i = 0; i < ALL_SEASONS.length; i += 1) {
      const day = dayPalettes[i];
      const dusk = duskPalettes[i];

      // Dusk sky is noticeably darker than day sky
      expect(luminance(dusk.skyTop)).toBeLessThan(luminance(day.skyTop) - 40);

      // Every season exposes layered hill colors, cloud shading, and warm lantern/window light
      expect(day.hillFar).toMatch(/^#[0-9a-f]{6}$/i);
      expect(day.hillMid).toMatch(/^#[0-9a-f]{6}$/i);
      expect(day.cloudTop).toMatch(/^#[0-9a-f]{6}$/i);
      expect(day.windowGlow).toMatch(/^#[0-9a-f]{6}$/i);
      expect(day.lanternGlow).toMatch(/^#[0-9a-f]{6}$/i);
      expect(day.flowerDrifts.length).toBeGreaterThanOrEqual(4);
      expect(day.groundcover.length).toBeGreaterThanOrEqual(3);

      // Palettes are precomputed references (zero per-frame spread allocations)
      expect(getSeasonPalette(ALL_SEASONS[i], false)).toBe(day);
      expect(getSeasonPalette(ALL_SEASONS[i], true)).toBe(dusk);
    }

    // Seasonal color-direction checks against design brief:
    // Spring: fresh lush green meadow
    const [spR, spG, spB] = parseHexRgb(getSeasonPalette('spring', false).meadowTop);
    expect(spG).toBeGreaterThan(spR);
    expect(spG).toBeGreaterThan(spB);

    // Summer: deeper rich green meadow than spring
    const summerDay = getSeasonPalette('summer', false);
    expect(luminance(summerDay.meadowBottom)).toBeLessThan(
      luminance(getSeasonPalette('spring', false).meadowBottom),
    );

    // Autumn: warm amber/rust foliage (red dominates blue)
    const [auR, , auB] = parseHexRgb(getSeasonPalette('autumn', false).foliagePrimary);
    expect(auR).toBeGreaterThan(auB + 60);

    // Winter: cool blue-shadow snow tone + warm amber window-light accent
    const winterDay = getSeasonPalette('winter', false);
    const [wShR, , wShB] = parseHexRgb(winterDay.snowShadow);
    expect(wShB).toBeGreaterThan(wShR);
    const [winR, winG, winB] = parseHexRgb(winterDay.windowGlow);
    expect(winR).toBeGreaterThan(220);
    expect(winG).toBeGreaterThan(165);
    expect(winR).toBeGreaterThan(winB + 70);
  });

  it('uses warm, grounded stepping-stone tones rather than stark pale white in non-winter seasons', () => {
    for (const season of ['spring', 'summer', 'autumn'] as const) {
      const day = getSeasonPalette(season, false);
      // Warm sandstone/limestone tone: noticeably darker than pale off-white (lum < 200)
      // and visibly warm (red channel comfortably above blue channel)
      expect(luminance(day.stoneFill), `${season} stoneFill should not read pale/white`).toBeLessThan(200);
      expect(luminance(day.pathBase), `${season} pathBase should not dominate as a pale road`).toBeLessThan(192);
      const [sr, , sb] = parseHexRgb(day.stoneFill);
      expect(sr - sb, `${season} stoneFill should carry warm earthen tint`).toBeGreaterThanOrEqual(45);
    }
  });

  it('keeps winter flower drifts and climbing accents free of saturated summer-red tones', () => {
    const winterDay = getSeasonPalette('winter', false);
    for (const hex of [...winterDay.flowerDrifts, ...winterDay.climbingBloom]) {
      const [r, g, b] = parseHexRgb(hex);
      // Saturated summer-red has R strongly dominating both G and B (e.g. #d14a48 -> r=209, g=74, b=72)
      const isSummerRed = r > 170 && r - g > 65 && r - b > 65;
      expect(isSummerRed, `winter accent ${hex} should not be a summer-red flower`).toBe(false);
    }
  });
});

describe('getGardenDecorationLayout', () => {
  it('produces a deterministic storybook layout that keeps every prop clear of memory anchors and pond water', () => {
    const layoutA = getGardenDecorationLayout();
    const layoutB = getGardenDecorationLayout();
    expect(layoutA).toEqual(layoutB);

    // Rich background & upper-lawn layers exist
    expect(layoutA.clouds.length).toBeGreaterThanOrEqual(4);
    expect(layoutA.distantTrees.length).toBeGreaterThanOrEqual(24);
    expect(layoutA.upperFlowerDrifts.length).toBeGreaterThanOrEqual(3);
    expect(layoutA.pathEdgingFlowers.length).toBeGreaterThanOrEqual(16);

    // Discoverable storybook props are present
    const propKinds = new Set(layoutA.props.map((p) => p.kind));
    for (const requiredKind of [
      'arbor',
      'bench',
      'birdhouse',
      'wateringCan',
      'signpost',
      'lantern',
      'bush',
      'rockCluster',
    ] as const) {
      expect(propKinds.has(requiredKind), `expected prop kind ${requiredKind}`).toBe(true);
    }

    // Every foreground/midground prop stays within viewport, outside pond, and clear of all 16 anchors
    for (const prop of layoutA.props) {
      expect(prop.x).toBeGreaterThanOrEqual(0.02);
      expect(prop.x).toBeLessThanOrEqual(0.98);
      expect(prop.y).toBeGreaterThanOrEqual(0.38);
      expect(prop.y).toBeLessThanOrEqual(0.96);
      expect(isInsidePond(prop.x, prop.y, 1.04), `prop ${prop.kind} at (${prop.x},${prop.y}) must stay dry`).toBe(
        false,
      );

      for (const anchor of GARDEN_ANCHORS) {
        const dist = Math.hypot(prop.x - anchor.x, prop.y - anchor.y);
        expect(
          dist,
          `prop ${prop.kind} at (${prop.x},${prop.y}) is too close to anchor ${anchor.id} (${anchor.x},${anchor.y})`,
        ).toBeGreaterThanOrEqual(0.075);
      }

      // No prop sits inside a planted flower bed ellipse
      for (const bed of layoutA.beds) {
        const dx = prop.x - bed.cx;
        const dy = prop.y - bed.cy;
        const cos = Math.cos(-bed.rot);
        const sin = Math.sin(-bed.rot);
        const lx = dx * cos - dy * sin;
        const ly = dx * sin + dy * cos;
        const normDistSq = (lx * lx) / (bed.rx * bed.rx) + (ly * ly) / (bed.ry * bed.ry);
        expect(
          normDistSq,
          `prop ${prop.kind} at (${prop.x},${prop.y}) must sit outside bed (${bed.cx},${bed.cy})`,
        ).toBeGreaterThan(1);
      }
    }

    // Front tree silhouettes stay clear of the background cottage window zone around x=0.875
    const occludingTrees = layoutA.distantTrees.filter(
      (t) => t.layer === 'front' && t.x > 0.825 && t.x < 0.925,
    );
    expect(occludingTrees).toHaveLength(0);

    // Performance bounds: particles and animated ambient fauna stay strictly bounded
    expect(layoutA.particles.length).toBeGreaterThanOrEqual(32);
    expect(layoutA.particles.length).toBeLessThanOrEqual(56);
    expect(layoutA.butterflies.length).toBeGreaterThanOrEqual(2);
    expect(layoutA.butterflies.length).toBeLessThanOrEqual(5);
    expect(layoutA.bees.length).toBeGreaterThanOrEqual(1);
    expect(layoutA.bees.length).toBeLessThanOrEqual(4);
    expect(layoutA.skyBirds.length).toBeGreaterThanOrEqual(2);
    expect(layoutA.skyBirds.length).toBeLessThanOrEqual(5);
  });

  it('tightens midground beds, dense treeline, focal arbor cluster, and odd-number groupings', () => {
    const layout = getGardenDecorationLayout();

    // Compressed, denser wooded backdrop behind the fence
    expect(layout.distantTrees.length).toBeGreaterThanOrEqual(48);

    // Interlocking beds fill previously empty center, mid-ground right-center, and lower-center lawn
    expect(layout.beds.length).toBeGreaterThanOrEqual(5);
    const pointCoveredByBed = (px: number, py: number) =>
      layout.beds.some((bed) => {
        const dx = px - bed.cx;
        const dy = py - bed.cy;
        const cos = Math.cos(-bed.rot);
        const sin = Math.sin(-bed.rot);
        const lx = dx * cos - dy * sin;
        const ly = dx * sin + dy * cos;
        return (lx * lx) / (bed.rx * bed.rx) + (ly * ly) / (bed.ry * bed.ry) <= 1;
      });
    expect(pointCoveredByBed(0.42, 0.56), 'center-upper lawn should be planted').toBe(true);
    expect(pointCoveredByBed(0.8, 0.61), 'mid-ground right-center lawn should be planted').toBe(true);
    expect(pointCoveredByBed(0.5, 0.85), 'lower-center lawn between path and pond should be planted').toBe(true);

    // Arbor forms an upper-right focal cluster with the cottage; bench is pulled inward toward midground
    const arbor = layout.props.find((p) => p.kind === 'arbor')!;
    const bench = layout.props.find((p) => p.kind === 'bench')!;
    expect(arbor.x).toBeGreaterThanOrEqual(0.72);
    expect(bench.x).toBeLessThanOrEqual(0.78);

    // Odd-number landscape groupings for shrubs and rock clusters
    const bushes = layout.props.filter((p) => p.kind === 'bush');
    const rocks = layout.props.filter((p) => p.kind === 'rockCluster');
    expect(bushes.length % 2).toBe(1);
    expect(rocks.length % 2).toBe(1);
  });
});

function createValidatingCanvasMock() {
  const issues: string[] = [];
  const checkFinite = (label: string, values: number[]) => {
    for (const v of values) {
      if (!Number.isFinite(v)) {
        issues.push(`${label} received non-finite value ${v}`);
      }
    }
  };
  const noopGrad = { addColorStop: () => undefined };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    save: () => undefined,
    restore: () => undefined,
    translate: (x: number, y: number) => checkFinite('translate', [x, y]),
    rotate: (a: number) => checkFinite('rotate', [a]),
    scale: (x: number, y: number) => checkFinite('scale', [x, y]),
    beginPath: () => undefined,
    closePath: () => undefined,
    clip: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
    setLineDash: () => undefined,
    moveTo: (x: number, y: number) => checkFinite('moveTo', [x, y]),
    lineTo: (x: number, y: number) => checkFinite('lineTo', [x, y]),
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) =>
      checkFinite('quadraticCurveTo', [cx, cy, x, y]),
    bezierCurveTo: (c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) =>
      checkFinite('bezierCurveTo', [c1x, c1y, c2x, c2y, x, y]),
    fillRect: (x: number, y: number, w: number, h: number) => checkFinite('fillRect', [x, y, w, h]),
    strokeRect: (x: number, y: number, w: number, h: number) =>
      checkFinite('strokeRect', [x, y, w, h]),
    roundRect: (x: number, y: number, w: number, h: number) =>
      checkFinite('roundRect', [x, y, w, h]),
    arc: (x: number, y: number, r: number, sa: number, ea: number) => {
      checkFinite('arc', [x, y, r, sa, ea]);
      if (r < 0) issues.push(`arc received negative radius ${r}`);
    },
    ellipse: (x: number, y: number, rx: number, ry: number, rot: number, sa: number, ea: number) => {
      checkFinite('ellipse', [x, y, rx, ry, rot, sa, ea]);
      if (rx < 0 || ry < 0) issues.push(`ellipse received negative radius (${rx}, ${ry})`);
    },
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => {
      checkFinite('createLinearGradient', [x0, y0, x1, y1]);
      return noopGrad;
    },
    createRadialGradient: (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) => {
      checkFinite('createRadialGradient', [x0, y0, r0, x1, y1, r1]);
      if (r0 < 0 || r1 < 0) issues.push(`createRadialGradient received negative radius (${r0}, ${r1})`);
      return noopGrad;
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, issues };
}

describe('renderGardenScene', () => {
  it('renders all 9 seed memories cleanly across all 4 seasons, dusk, and mobile/desktop sizes', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const memories = createDemoSeedMemories(referenceDate);
    const viewports = [
      { width: 1080, height: 640 },
      { width: 375, height: 580 },
    ];

    for (const vp of viewports) {
      for (const season of ALL_SEASONS) {
        for (const dusk of [false, true]) {
          const { ctx, issues } = createValidatingCanvasMock();
          const hitBoxes = renderGardenScene(ctx, {
            width: vp.width,
            height: vp.height,
            season,
            dusk,
            timeSec: 3.25,
            referenceDate,
            memories,
            selectedMemoryId: memories[0].id,
            hoveredMemoryId: memories[3].id,
            hoveredAnchorId: null,
            recentPlantedIds: new Map(),
            recentWateredIds: new Map(),
            nowMs: 3250,
          });

          expect(issues, `Canvas issues for ${season} dusk=${dusk} ${vp.width}x${vp.height}`).toEqual([]);
          expect(hitBoxes).toHaveLength(memories.length);
          for (const box of hitBoxes) {
            expect(box.radius).toBeGreaterThanOrEqual(24);
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x).toBeLessThanOrEqual(vp.width);
            expect(box.y).toBeGreaterThanOrEqual(0);
            expect(box.y).toBeLessThanOrEqual(vp.height);
          }
        }
      }
    }
  });

  it('reuses cached offscreen static layers and paper-grain pattern cleanly across consecutive frames', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const memories = createDemoSeedMemories(referenceDate);
    const createdCanvases: Array<{ width: number; height: number; issues: string[] }> = [];
    let drawImageCalls = 0;
    let patternCalls = 0;

    const prevDocument = globalThis.document;
    try {
      (globalThis as { document?: unknown }).document = {
        createElement: (tag: string) => {
          expect(tag).toBe('canvas');
          const { ctx, issues } = createValidatingCanvasMock();
          const record = { width: 0, height: 0, issues };
          createdCanvases.push(record);
          return {
            get width() {
              return record.width;
            },
            set width(v: number) {
              record.width = v;
            },
            get height() {
              return record.height;
            },
            set height(v: number) {
              record.height = v;
            },
            getContext: () => ctx,
          };
        },
      };

      const { ctx, issues } = createValidatingCanvasMock();
      const browserCtx = ctx as unknown as Record<string, unknown>;
      browserCtx.drawImage = () => {
        drawImageCalls += 1;
      };
      browserCtx.createPattern = () => {
        patternCalls += 1;
        return {};
      };

      const renderOpts = {
        width: 1080,
        height: 640,
        season: 'spring' as const,
        dusk: false,
        timeSec: 1.0,
        referenceDate,
        memories,
        selectedMemoryId: null,
        hoveredMemoryId: null,
        hoveredAnchorId: null,
        recentPlantedIds: new Map<string, number>(),
        recentWateredIds: new Map<string, number>(),
        nowMs: 1000,
      };

      renderGardenScene(ctx, renderOpts);
      const canvasesAfterFrame1 = createdCanvases.length;
      const blitsAfterFrame1 = drawImageCalls;
      expect(canvasesAfterFrame1).toBeGreaterThanOrEqual(2);
      expect(blitsAfterFrame1).toBeGreaterThanOrEqual(2);
      expect(patternCalls).toBe(1);

      // Consecutive frame in the same season/size reuses cached canvases & pattern (zero reallocations)
      renderGardenScene(ctx, { ...renderOpts, timeSec: 2.5, nowMs: 2500 });
      expect(createdCanvases.length).toBe(canvasesAfterFrame1);
      expect(drawImageCalls).toBe(blitsAfterFrame1 * 2);
      expect(patternCalls).toBe(1);

      expect(issues).toEqual([]);
      for (const c of createdCanvases) {
        expect(c.issues).toEqual([]);
      }
    } finally {
      (globalThis as { document?: unknown }).document = prevDocument;
    }
  });
});

describe('getSceneMetrics', () => {
  it('recomposes portrait viewports with a roundish pond, dry bank anchors, and aligned hit-testing', () => {
    const portraitW = 375;
    const portraitH = 580;
    const portrait = getSceneMetrics(portraitW, portraitH);
    expect(portrait.isPortrait).toBe(true);

    // Pond stays roundish (wider than tall, not vertically stretched)
    const pondAspect = portrait.pond.rx / portrait.pond.ry;
    expect(pondAspect).toBeGreaterThanOrEqual(1.15);
    expect(pondAspect).toBeLessThanOrEqual(1.85);

    // Every anchor projects safely inside the portrait frame with horizontal margin
    for (const anchor of GARDEN_ANCHORS) {
      const pt = portrait.projectPoint(anchor.x, anchor.y);
      expect(pt.x).toBeGreaterThanOrEqual(portraitW * 0.04);
      expect(pt.x).toBeLessThanOrEqual(portraitW * 0.96);
      expect(pt.y).toBeGreaterThanOrEqual(portraitH * 0.3);
      expect(pt.y).toBeLessThanOrEqual(portraitH * 0.96);

      // Pond bank anchors stay strictly outside the recomposed pond water ellipse
      if (anchor.zone === 'pond') {
        const dx = pt.x - portrait.pond.cx;
        const dy = pt.y - portrait.pond.cy;
        const cos = Math.cos(-portrait.pond.rotation);
        const sin = Math.sin(-portrait.pond.rotation);
        const lx = dx * cos - dy * sin;
        const ly = dx * sin + dy * cos;
        const normSq =
          (lx * lx) / (portrait.pond.rx * portrait.pond.rx) +
          (ly * ly) / (portrait.pond.ry * portrait.pond.ry);
        expect(normSq, `anchor ${anchor.id} must sit on dry bank in portrait`).toBeGreaterThan(1.05);
      }
    }

    // hitTestEmptyAnchor uses the exact same portrait projection as rendering
    const emptyAnchor = GARDEN_ANCHORS.find((a) => a.id === 'path-gate')!;
    const projected = portrait.projectPoint(emptyAnchor.x, emptyAnchor.y);
    const hit = hitTestEmptyAnchor(projected.x, projected.y, portraitW, portraitH, new Set());
    expect(hit?.id).toBe(emptyAnchor.id);

    // Landscape stays landscape
    const landscape = getSceneMetrics(1080, 640);
    expect(landscape.isPortrait).toBe(false);
    expect(landscape.pond.rx).toBeGreaterThan(landscape.pond.ry);
  });
});

describe('generatePaperSubstrateField', () => {
  it('generates a seeded-deterministic cold-press field with clumped fibers, pitted valleys, and valley-concentrated granulation', () => {
    const fieldA = generatePaperSubstrateField(64, 902107);
    const fieldB = generatePaperSubstrateField(64, 902107);
    const fieldDifferentSeed = generatePaperSubstrateField(64, 135791);

    // Deterministic for identical seed, distinct for another seed
    expect(fieldA.size).toBe(64);
    expect(fieldA.heightMap.length).toBe(64 * 64);
    expect(fieldA.valleyMap.length).toBe(64 * 64);
    expect(Array.from(fieldA.heightMap)).toEqual(Array.from(fieldB.heightMap));
    expect(Array.from(fieldA.valleyMap)).toEqual(Array.from(fieldB.valleyMap));
    expect(fieldA.fibers).toEqual(fieldB.fibers);
    expect(fieldA.valleyPits).toEqual(fieldB.valleyPits);
    expect(Array.from(fieldA.heightMap)).not.toEqual(Array.from(fieldDifferentSeed.heightMap));

    // Fibrous clumping + pitted valleys exist (not uniform random noise)
    expect(fieldA.fibers.length).toBeGreaterThanOrEqual(24);
    expect(fieldA.valleyPits.length).toBeGreaterThanOrEqual(16);
    const uniqueClumps = new Set(fieldA.fibers.map((f) => f.clumpId));
    expect(uniqueClumps.size).toBeGreaterThanOrEqual(4);
    expect(uniqueClumps.size).toBeLessThan(fieldA.fibers.length / 2);

    // Spatial autocorrelation: neighboring pixels in cold-press tooth vary much less than distant pairs
    let neighborDiffSum = 0;
    let distantDiffSum = 0;
    let count = 0;
    for (let y = 0; y < 64; y += 1) {
      for (let x = 0; x < 64; x += 1) {
        const v = fieldA.heightMap[y * 64 + x];
        const vRight = fieldA.heightMap[y * 64 + ((x + 1) % 64)];
        const vFar = fieldA.heightMap[((y + 23) % 64) * 64 + ((x + 29) % 64)];
        neighborDiffSum += Math.abs(v - vRight);
        distantDiffSum += Math.abs(v - vFar);
        count += 1;
      }
    }
    expect(neighborDiffSum / count).toBeLessThan((distantDiffSum / count) * 0.72);

    // Pigment granulation settles preferentially into pitted valleys (low height) rather than raised crests
    let valleyGranSum = 0;
    let valleyCount = 0;
    let crestGranSum = 0;
    let crestCount = 0;
    for (let i = 0; i < fieldA.heightMap.length; i += 1) {
      const h = fieldA.heightMap[i];
      const g = fieldA.valleyMap[i];
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(1);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
      if (h < 0.38) {
        valleyGranSum += g;
        valleyCount += 1;
      } else if (h > 0.62) {
        crestGranSum += g;
        crestCount += 1;
      }
    }
    expect(valleyCount).toBeGreaterThan(200);
    expect(crestCount).toBeGreaterThan(200);
    expect(valleyGranSum / valleyCount).toBeGreaterThan((crestGranSum / crestCount) * 2.2);
  });
});

describe('getStaticLayerCacheKey', () => {
  it('changes whenever season, dusk, viewport size, or dpr changes and triggers cache rebuilds cleanly', () => {
    const base = getStaticLayerCacheKey('spring', false, 1080, 640, 2);
    expect(getStaticLayerCacheKey('spring', false, 1080, 640, 2)).toBe(base);

    // Must invalidate across season, dusk, width, height, and devicePixelRatio
    expect(getStaticLayerCacheKey('winter', false, 1080, 640, 2)).not.toBe(base);
    expect(getStaticLayerCacheKey('spring', true, 1080, 640, 2)).not.toBe(base);
    expect(getStaticLayerCacheKey('spring', false, 375, 640, 2)).not.toBe(base);
    expect(getStaticLayerCacheKey('spring', false, 1080, 580, 2)).not.toBe(base);
    expect(getStaticLayerCacheKey('spring', false, 1080, 640, 1)).not.toBe(base);

    // End-to-end cache invalidation through renderGardenScene: season change & resize rebuild static layers
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const memories = createDemoSeedMemories(referenceDate);
    let createdCount = 0;

    const prevDocument = globalThis.document;
    try {
      (globalThis as { document?: unknown }).document = {
        createElement: () => {
          createdCount += 1;
          const { ctx } = createValidatingCanvasMock();
          let cw = 0;
          let ch = 0;
          return {
            get width() {
              return cw;
            },
            set width(v: number) {
              cw = v;
            },
            get height() {
              return ch;
            },
            set height(v: number) {
              ch = v;
            },
            getContext: () => ctx,
          };
        },
      };

      const { ctx } = createValidatingCanvasMock();
      const browserCtx = ctx as unknown as Record<string, unknown>;
      browserCtx.drawImage = () => undefined;
      browserCtx.createPattern = () => ({});

      const baseOpts = {
        width: 960,
        height: 600,
        season: 'spring' as Season,
        dusk: false,
        timeSec: 1.0,
        referenceDate,
        memories,
        selectedMemoryId: null,
        hoveredMemoryId: null,
        hoveredAnchorId: null,
        recentPlantedIds: new Map<string, number>(),
        recentWateredIds: new Map<string, number>(),
        nowMs: 1000,
      };

      renderGardenScene(ctx, baseOpts);
      const afterSpring = createdCount;
      expect(afterSpring).toBeGreaterThanOrEqual(3); // paper substrate + sky + landscape layers

      // Season change rebuilds seasonal static layers
      renderGardenScene(ctx, { ...baseOpts, season: 'autumn' });
      const afterAutumn = createdCount;
      expect(afterAutumn).toBeGreaterThan(afterSpring);

      // Switching back to cached spring at the same viewport reuses cache (zero new canvases)
      renderGardenScene(ctx, { ...baseOpts, season: 'spring', timeSec: 2.0 });
      expect(createdCount).toBe(afterAutumn);

      // Viewport resize invalidates previous size's cached layers and rebuilds
      renderGardenScene(ctx, { ...baseOpts, width: 375, height: 580 });
      expect(createdCount).toBeGreaterThan(afterAutumn);
    } finally {
      (globalThis as { document?: unknown }).document = prevDocument;
    }
  });
});

describe('getWatercolorLayerPlan', () => {
  it('specifies reserved paper-white regions, valley granulation strongest in sky/hills/pond, and bounded wet-on-wet backruns', () => {
    const metrics = getSceneMetrics(1080, 640);

    for (const season of ALL_SEASONS) {
      const dayPlan = getWatercolorLayerPlan(season, false, metrics);
      const duskPlan = getWatercolorLayerPlan(season, true, metrics);

      // Warm unpainted cold-press cotton paper base (not stark #ffffff)
      expect(dayPlan.paperBaseHex).toMatch(/^#[0-9a-f]{6}$/i);
      const [pr, , pb] = parseHexRgb(dayPlan.paperBaseHex);
      expect(pr).toBeGreaterThan(235);
      expect(pr).toBeGreaterThan(pb); // warm cotton paper tint

      // Paper tooth composited under & over with multiply + overlay at balanced readable opacity
      expect(dayPlan.compositing.underPaper).toBe(true);
      expect(dayPlan.compositing.toothMultiplyAlpha).toBeGreaterThanOrEqual(0.28);
      expect(dayPlan.compositing.toothMultiplyAlpha).toBeLessThanOrEqual(0.48);
      expect(dayPlan.compositing.toothOverlayAlpha).toBeGreaterThanOrEqual(0.08);
      expect(dayPlan.compositing.toothOverlayAlpha).toBeLessThanOrEqual(0.22);
      expect(duskPlan.compositing.toothMultiplyAlpha).toBeLessThanOrEqual(
        dayPlan.compositing.toothMultiplyAlpha,
      );

      // Pigment granulation strongest in sky, hills, pond; subtle in foliage
      const g = dayPlan.granulationStrength;
      expect(g.sky).toBeGreaterThan(g.foliage * 1.8);
      expect(g.hills).toBeGreaterThan(g.foliage * 1.8);
      expect(g.pond).toBeGreaterThan(g.foliage * 1.8);
      expect(g.foliage).toBeGreaterThan(0);
      expect(g.foliage).toBeLessThanOrEqual(0.18);

      // Reserved paper-white regions exist for cloud tops, water sparkle, flower centers, and winter snow
      const regionKinds = new Set(dayPlan.reservedWhiteRegions.map((r) => r.kind));
      expect(regionKinds.has('cloudTops')).toBe(true);
      expect(regionKinds.has('waterSparkle')).toBe(true);
      expect(regionKinds.has('flowerCenters')).toBe(true);
      expect(regionKinds.has('snow')).toBe(season === 'winter');

      // Deliberate wet-on-wet backruns exist across sky/hills/meadow/pond and stay bounded
      expect(dayPlan.backruns.length).toBeGreaterThanOrEqual(4);
      expect(dayPlan.backruns.length).toBeLessThanOrEqual(14);
      const backrunZones = new Set(dayPlan.backruns.map((b) => b.zone));
      expect(backrunZones.has('sky')).toBe(true);
      expect(backrunZones.has('hills')).toBe(true);
      expect(backrunZones.has('pond')).toBe(true);
    }
  });
});

describe('watercolor canopy & cloud wash plans', () => {
  it('builds broken irregular tree canopies with negative-space sky holes rather than solid round lollipops', () => {
    const planA = buildBrokenCanopyPlan(240, 180, 42, 3, 7711);
    const planB = buildBrokenCanopyPlan(240, 180, 42, 3, 7711);
    expect(planA).toEqual(planB);

    // Multi-cluster broken silhouette with asymmetric cluster radii & outer twigs
    expect(planA.clusters.length).toBeGreaterThanOrEqual(5);
    const radii = planA.clusters.map((c) => c.rx);
    expect(Math.max(...radii) / Math.min(...radii)).toBeGreaterThan(1.25);
    expect(planA.outerSprigs.length).toBeGreaterThanOrEqual(4);

    // Explicit negative-space sky holes carved inside the canopy footprint
    expect(planA.skyHoles.length).toBeGreaterThanOrEqual(2);
    for (const hole of planA.skyHoles) {
      const dist = Math.hypot(hole.x - 240, hole.y - 180);
      expect(dist).toBeLessThan(42 * 0.95);
      expect(hole.rx).toBeGreaterThan(2);
      expect(hole.ry).toBeGreaterThan(1.5);
    }
  });

  it('builds visibly fuller canopies that cover branch forks with denser overlapping clusters and smaller bounded sky holes', () => {
    const cx = 240;
    const cy = 180;
    const r = 48;
    const heroPlan = buildBrokenCanopyPlan(cx, cy, r, 4, 1215);
    const crownDiskArea = Math.PI * r * r;

    // Fuller multi-cluster density well above the Day 2.7 sparse 8-cluster hollow ring baseline
    expect(heroPlan.clusters.length).toBeGreaterThanOrEqual(11);
    expect(heroPlan.clusters.length).toBeLessThanOrEqual(18);
    const totalClusterArea = heroPlan.clusters.reduce((acc, c) => acc + Math.PI * c.rx * c.ry, 0);
    expect(totalClusterArea / crownDiskArea).toBeGreaterThanOrEqual(2.3);

    // Core/lower-center clusters overlap the trunk-and-branch fork zone so branches emerge from foliage
    const forkCoveringClusters = heroPlan.clusters.filter(
      (c) => Math.abs(c.x - cx) <= r * 0.52 && c.y >= cy - r * 0.15 && c.y <= cy + r * 0.55,
    );
    expect(forkCoveringClusters.length).toBeGreaterThanOrEqual(3);

    // Broken irregular silhouette preserved (never a uniform round lollipop)
    const radii = heroPlan.clusters.map((c) => c.rx);
    expect(Math.max(...radii) / Math.min(...radii)).toBeGreaterThan(1.55);

    // Sky holes stay present for watercolor negative space, but fewer and smaller than sparse baseline
    expect(heroPlan.skyHoles.length).toBeGreaterThanOrEqual(2);
    expect(heroPlan.skyHoles.length).toBeLessThanOrEqual(3);
    const totalHoleArea = heroPlan.skyHoles.reduce((acc, h) => acc + Math.PI * h.rx * h.ry, 0);
    expect(totalHoleArea / crownDiskArea).toBeLessThan(0.05);
    for (const hole of heroPlan.skyHoles) {
      expect(hole.rx).toBeLessThanOrEqual(r * 0.12);
      expect(hole.ry).toBeLessThanOrEqual(r * 0.095);
    }
  });

  it('builds clouds as graded horizontal watercolor washes with reserved paper-white tops above shadow bases', () => {
    const layout = getGardenDecorationLayout();
    const cloud = layout.clouds[0];
    const plan = buildWatercolorCloudWashPlan(cloud, 320, 90, 1.0);

    // Wide horizontal watercolor wash geometry (not round cartoon puffs)
    expect(plan.width / plan.height).toBeGreaterThan(2.0);
    expect(plan.shadowBands.length).toBeGreaterThanOrEqual(2);
    expect(plan.reservedPaperTops.length).toBeGreaterThanOrEqual(2);
    expect(plan.wisps.length).toBeGreaterThanOrEqual(2);

    // Reserved paper-white upper billows sit visibly above the graded underside shadow wash
    const avgTopY =
      plan.reservedPaperTops.reduce((acc, r) => acc + r.y, 0) / plan.reservedPaperTops.length;
    const avgShadowY =
      plan.shadowBands.reduce((acc, b) => acc + b.y, 0) / plan.shadowBands.length;
    expect(avgTopY).toBeLessThan(avgShadowY);
  });
});

describe('buildSkyWashPlan', () => {
  it('generates seeded-deterministic irregular sky washes with partial horizontal extents, torn wavy edges, diagonal blooms, and clumped granulation', () => {
    const planA = buildSkyWashPlan(1080, 250, 'spring', false);
    const planB = buildSkyWashPlan(1080, 250, 'spring', false);
    const winterPlan = buildSkyWashPlan(1080, 250, 'winter', false);
    expect(planA).toEqual(planB);
    expect(planA).not.toEqual(winterPlan);

    // Enough overlapping washes to read richly without blowing up render cost
    expect(planA.bands.length).toBeGreaterThanOrEqual(6);
    expect(planA.bands.length).toBeLessThanOrEqual(12);

    // Bands must NOT be uniform full-width edge-to-edge stripes: horizontal starts, ends, and spans must vary
    const starts = planA.bands.map((b) => b.x0);
    const ends = planA.bands.map((b) => b.x1);
    const spans = planA.bands.map((b) => b.x1 - b.x0);
    expect(Math.max(...starts) - Math.min(...starts)).toBeGreaterThan(1080 * 0.35);
    expect(Math.max(...ends) - Math.min(...ends)).toBeGreaterThan(1080 * 0.35);
    const fullWidthCount = spans.filter((s) => s >= 1080 * 0.92).length;
    expect(fullWidthCount).toBe(0);

    // Band heights (thickness) and alphas vary substantially beyond uniform stripes
    const thicknesses = planA.bands.map((b) => b.thickness);
    const alphas = planA.bands.map((b) => b.alpha);
    expect(Math.max(...thicknesses) / Math.min(...thicknesses)).toBeGreaterThan(1.85);
    expect(Math.max(...alphas) / Math.min(...alphas)).toBeGreaterThan(1.65);

    // Every band fades smoothly at ends and has wavy/torn upper & lower contours (no straight ruler lines)
    for (const band of planA.bands) {
      expect(band.fadeStart).toBeGreaterThanOrEqual(0.1);
      expect(band.fadeEnd).toBeGreaterThanOrEqual(0.1);
      expect(band.upperEdge.length).toBeGreaterThanOrEqual(10);
      expect(band.lowerEdge.length).toBe(band.upperEdge.length);

      // Measure deviation of upperEdge points from a straight line connecting its endpoints
      const first = band.upperEdge[0];
      const last = band.upperEdge[band.upperEdge.length - 1];
      let maxDev = 0;
      for (const pt of band.upperEdge) {
        const u = (pt.x - first.x) / Math.max(1, last.x - first.x);
        const lineY = first.y + (last.y - first.y) * u;
        maxDev = Math.max(maxDev, Math.abs(pt.y - lineY));
      }
      expect(maxDev).toBeGreaterThan(band.thickness * 0.22);

      // Local thickness varies along the band (pinched/swollen torn edges, not constant-height ribbon)
      const localHeights = band.upperEdge.map((uPt, idx) => band.lowerEdge[idx].y - uPt.y);
      expect(Math.max(...localHeights) / Math.max(0.5, Math.min(...localHeights))).toBeGreaterThan(1.55);
    }

    // Soft diagonal wet-on-wet blooms (genuinely tilted, not horizontal) and clumped granulation pockets
    expect(planA.diagonalBlooms.length).toBeGreaterThanOrEqual(3);
    expect(planA.diagonalBlooms.length).toBeLessThanOrEqual(7);
    for (const bloom of planA.diagonalBlooms) {
      expect(Math.abs(bloom.angle)).toBeGreaterThanOrEqual(0.16);
      expect(bloom.rx).toBeGreaterThan(24);
      expect(bloom.ry).toBeGreaterThan(12);
    }

    expect(planA.granulationClumps.length).toBeGreaterThanOrEqual(4);
    expect(planA.granulationClumps.length).toBeLessThanOrEqual(9);
  });
});

describe('buildWinterSnowDriftPlan', () => {
  it('generates seeded-deterministic asymmetric wind-swept merged snow drifts with high shape variance and no round pillows', () => {
    const bedPlanA = buildWinterSnowDriftPlan('bed', { x: 0, y: 0, width: 220, height: 90 }, 4101);
    const bedPlanB = buildWinterSnowDriftPlan('bed', { x: 0, y: 0, width: 220, height: 90 }, 4101);
    const bedPlanOther = buildWinterSnowDriftPlan('bed', { x: 0, y: 0, width: 220, height: 90 }, 4319);
    expect(bedPlanA).toEqual(bedPlanB);
    expect(bedPlanA).not.toEqual(bedPlanOther);

    const treelinePlan = buildWinterSnowDriftPlan('treeline', { x: 0, y: 220, width: 1080, height: 42 }, 2801);
    const groundPlan = buildWinterSnowDriftPlan('ground', { x: 0, y: 260, width: 1080, height: 340 }, 2400);
    const crownPlan = buildWinterSnowDriftPlan('crown', { x: 240, y: 150, width: 110, height: 48 }, 1215);
    const fencePlan = buildWinterSnowDriftPlan('fence', { x: 100, y: 280, width: 240, height: 26 }, 3301);

    // Fewer, larger merged drift lines instead of dozens of repeated small pillows
    expect(bedPlanA.drifts.length).toBeGreaterThanOrEqual(2);
    expect(bedPlanA.drifts.length).toBeLessThanOrEqual(4);
    expect(treelinePlan.drifts.length).toBeGreaterThanOrEqual(3);
    expect(treelinePlan.drifts.length).toBeLessThanOrEqual(7);
    expect(crownPlan.drifts.length).toBeGreaterThanOrEqual(2);
    expect(crownPlan.drifts.length).toBeLessThanOrEqual(4);
    expect(fencePlan.drifts.length).toBeGreaterThanOrEqual(1);
    expect(fencePlan.drifts.length).toBeLessThanOrEqual(3);

    const allDrifts = [
      ...bedPlanA.drifts,
      ...treelinePlan.drifts,
      ...groundPlan.drifts,
      ...crownPlan.drifts,
      ...fencePlan.drifts,
    ];

    // No near-circular pillows anywhere; verify elongated aspect, asymmetry, and lee-shadow placement directly from geometry
    const geomWidths: number[] = [];
    const geomHeights: number[] = [];
    const geomAspects: number[] = [];
    for (const drift of allDrifts) {
      expect(drift.crestPoints.length).toBeGreaterThanOrEqual(10);
      expect(drift.basePoints.length).toBeGreaterThanOrEqual(8);
      expect(drift.leeShadowPoints.length).toBeGreaterThanOrEqual(8);

      const allX = [...drift.crestPoints, ...drift.basePoints].map((p) => p.x);
      const allY = [...drift.crestPoints, ...drift.basePoints].map((p) => p.y);
      const geomW = Math.max(...allX) - Math.min(...allX);
      const geomH = Math.max(...allY) - Math.min(...allY);
      const geomAspect = geomW / Math.max(0.5, geomH);
      geomWidths.push(geomW);
      geomHeights.push(geomH);
      geomAspects.push(geomAspect);
      expect(geomAspect).toBeGreaterThanOrEqual(2.0);

      // Verify crest peak is genuinely off-center (wind-swept mound + flattened tail, not a symmetric arch)
      let highestPt = drift.crestPoints[0];
      for (const pt of drift.crestPoints) {
        if (pt.y < highestPt.y) highestPt = pt;
      }
      const midX = (Math.min(...allX) + Math.max(...allX)) * 0.5;
      const peakOffsetRatio = Math.abs(highestPt.x - midX) / Math.max(1, geomW * 0.5);
      expect(peakOffsetRatio).toBeGreaterThanOrEqual(0.12);

      // Lee shadow sits lower than the sunlit paper-white crest
      const avgCrestY = drift.crestPoints.reduce((acc, p) => acc + p.y, 0) / drift.crestPoints.length;
      const avgShadowY =
        drift.leeShadowPoints.reduce((acc, p) => acc + p.y, 0) / drift.leeShadowPoints.length;
      expect(avgShadowY).toBeGreaterThan(avgCrestY);
    }

    // Continuous merged multi-lobe drift lines along beds, fence, and treeline
    for (const merged of [...bedPlanA.drifts, ...treelinePlan.drifts, ...fencePlan.drifts]) {
      expect(merged.lobeCount).toBeGreaterThanOrEqual(2);
    }

    // Crown snow strips elongate along branch/foliage shapes rather than round caps
    for (const strip of crownPlan.drifts) {
      expect(strip.aspectRatio).toBeGreaterThanOrEqual(2.8);
    }

    // Widely varying geometric widths, heights, and aspect ratios across drifts (breaks identical repetition)
    expect(Math.max(...geomWidths) / Math.min(...geomWidths)).toBeGreaterThan(3.0);
    expect(Math.max(...geomHeights) / Math.min(...geomHeights)).toBeGreaterThan(2.0);
    expect(Math.max(...geomAspects) / Math.min(...geomAspects)).toBeGreaterThan(1.5);
  });
});

describe('empty stone ring hit area and pulse', () => {
  it('enforces >=44px hit diameter (radius >=22px) across all 16 anchors in desktop and portrait viewports', () => {
    const viewports = [
      { width: 1080, height: 640 },
      { width: 375, height: 580 },
    ];

    for (const vp of viewports) {
      const metrics = getSceneMetrics(vp.width, vp.height);
      for (const anchor of GARDEN_ANCHORS) {
        // Test reachability of every slot with all other anchors occupied
        const othersOccupied = new Set(
          GARDEN_ANCHORS.filter((a) => a.id !== anchor.id).map((a) => a.id),
        );
        const pt = metrics.projectPoint(anchor.x, anchor.y);

        // 21px offset must hit (proving hit diameter >= 44px, radius >= 22px)
        const hitAtEdge = hitTestEmptyAnchor(pt.x + 21, pt.y, vp.width, vp.height, othersOccupied);
        expect(hitAtEdge?.id, `${anchor.id} at ${vp.width}x${vp.height} should hit at 21px offset`).toBe(
          anchor.id,
        );

        // Occupied anchor must never hit
        const allOccupied = new Set(GARDEN_ANCHORS.map((a) => a.id));
        expect(hitTestEmptyAnchor(pt.x, pt.y, vp.width, vp.height, allOccupied)).toBeNull();
      }
    }
  });

  it('supports reducedMotion option in renderGardenScene without canvas issues', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const memories = createDemoSeedMemories(referenceDate);

    for (const reducedMotion of [false, true]) {
      const { ctx, issues } = createValidatingCanvasMock();
      renderGardenScene(ctx, {
        width: 1080,
        height: 640,
        season: 'spring',
        dusk: false,
        timeSec: 1.4,
        referenceDate,
        memories,
        selectedMemoryId: null,
        hoveredMemoryId: null,
        hoveredAnchorId: 'bed-meadow',
        recentPlantedIds: new Map(),
        recentWateredIds: new Map(),
        nowMs: 1400,
        reducedMotion,
      });
      expect(issues).toEqual([]);
    }
  });
});

describe('findNearestEmptyAnchorForGroundClick', () => {
  const width = 1080;
  const height = 640;

  it('ignores sky and pond water clicks, and respects zone rules on beds, lawn, and grove', () => {
    const metrics = getSceneMetrics(width, height);

    // Sky click -> null
    expect(findNearestEmptyAnchorForGroundClick(540, 80, width, height, new Set())).toBeNull();

    // Pond water center click -> null
    expect(
      findNearestEmptyAnchorForGroundClick(metrics.pond.cx, metrics.pond.cy, width, height, new Set()),
    ).toBeNull();

    // Clicking inside a planted flower bed (top of Bed 2 at 0.35, 0.53) must pick a non-grove anchor
    // even when bed-meadow is occupied and grove-west (0.34, 0.47) is geometrically closer
    const bedClick = metrics.projectPoint(0.35, 0.53);
    const bedTarget = findNearestEmptyAnchorForGroundClick(
      bedClick.x,
      bedClick.y,
      width,
      height,
      new Set(['bed-meadow']),
    );
    expect(bedTarget).not.toBeNull();
    expect(bedTarget!.zone).not.toBe('grove');
    expect(bedTarget!.id).toBe('bed-terrace');

    // Clicking upper grove ridge picks nearest empty grove anchor
    const groveClick = metrics.projectPoint(0.72, 0.48);
    const groveTarget = findNearestEmptyAnchorForGroundClick(
      groveClick.x,
      groveClick.y,
      width,
      height,
      new Set(['grove-west', 'grove-heart']),
    );
    expect(groveTarget?.id).toBe('grove-east');
    expect(groveTarget?.zone).toBe('grove');

    // When all 16 anchors are occupied -> returns null
    const allOccupied = new Set(GARDEN_ANCHORS.map((a) => a.id));
    const lawnClick = metrics.projectPoint(0.25, 0.65);
    expect(findNearestEmptyAnchorForGroundClick(lawnClick.x, lawnClick.y, width, height, allOccupied)).toBeNull();
  });

  it('reaches every one of the 16 anchors via a nearby ground click in both desktop and portrait viewports', () => {
    for (const vp of [
      { width: 1080, height: 640 },
      { width: 375, height: 580 },
    ]) {
      const metrics = getSceneMetrics(vp.width, vp.height);
      for (const anchor of GARDEN_ANCHORS) {
        const pt = metrics.projectPoint(anchor.x, anchor.y);
        const found = findNearestEmptyAnchorForGroundClick(
          pt.x + 2,
          pt.y + 2,
          vp.width,
          vp.height,
          new Set(),
        );
        expect(found?.id, `${anchor.id} at ${vp.width}x${vp.height} should be reachable`).toBe(anchor.id);
      }
    }
  });
});

function hexSaturation(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const l = (max + min) / 2;
  return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
}

describe('softened watercolor plant rendering', () => {
  it('provides muted seasonal palettes, translucent washes, soft edge blur, and delicate pencil accents without hard outlines', () => {
    for (const season of ALL_SEASONS) {
      const style = getPlantWatercolorStyle(season, false);
      const duskStyle = getPlantWatercolorStyle(season, true);

      // Translucent watercolor washes & soft feathered edges
      expect(style.washAlpha).toBeGreaterThanOrEqual(0.28);
      expect(style.washAlpha).toBeLessThanOrEqual(0.56);
      expect(style.dabAlpha).toBeGreaterThanOrEqual(0.42);
      expect(style.dabAlpha).toBeLessThanOrEqual(0.72);
      expect(style.edgeBlurPx).toBeGreaterThanOrEqual(3);
      expect(style.edgeBlurPx).toBeLessThanOrEqual(12);
      expect(style.pencilStrokeAlpha).toBeGreaterThan(0.15);
      expect(style.pencilStrokeAlpha).toBeLessThanOrEqual(0.46);
      expect(duskStyle.washAlpha).toBeLessThanOrEqual(style.washAlpha);

      // Muted watercolor foliage palette harmonized with backgrounds (never neon/candy high-saturation)
      for (const hex of [
        style.foliageShadow,
        style.foliageMid,
        style.foliageLight,
        style.evergreen,
        style.herbLeaf,
        style.trunkColor,
        style.pencilHatchColor,
        ...style.blossomPalette,
      ]) {
        expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
        expect(
          hexSaturation(hex),
          `${season} plant color ${hex} should stay muted and watercolor-harmonized`,
        ).toBeLessThanOrEqual(0.58);
      }

      // Colored-pencil hatching and grouped warm user-plant distinctness halo tokens
      expect(style.halo.glowColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(style.halo.ringColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(style.halo.groundLightColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(style.halo.restAlpha).toBeGreaterThanOrEqual(0.18);
      expect(style.halo.restAlpha).toBeLessThanOrEqual(0.45);
      expect(style.halo.hoverAlpha).toBeGreaterThan(style.halo.restAlpha + 0.14);
      expect(style.halo.hoverAlpha).toBeLessThanOrEqual(0.78);
      expect(style.halo.groundLightRestAlpha).toBeGreaterThanOrEqual(0.18);
      expect(style.halo.groundLightHoverAlpha).toBeGreaterThan(style.halo.groundLightRestAlpha + 0.12);

      // Halo and ground light stay warm cream-gold (red channel comfortably above blue)
      const [hr, hg, hb] = parseHexRgb(style.halo.glowColor);
      expect(hr).toBeGreaterThan(230);
      expect(hg).toBeGreaterThan(195);
      expect(hr - hb).toBeGreaterThanOrEqual(45);
    }

    // Seasonal background-sampled hue alignment checks (independent truth from public/seasons/*.webp):
    // Spring background is warm sunlit yellow-green (red closer to green, noticeably above blue)
    const springStyle = getPlantWatercolorStyle('spring', false);
    const [spR, spG, spB] = parseHexRgb(springStyle.foliageMid);
    expect(spG).toBeGreaterThan(spB + 28);
    expect(spR).toBeGreaterThan(spB + 22);

    // Autumn background is warm russet/amber-ochre (red dominates blue strongly)
    const autumnStyle = getPlantWatercolorStyle('autumn', false);
    const [auR, , auB] = parseHexRgb(autumnStyle.foliageMid);
    expect(auR - auB).toBeGreaterThanOrEqual(55);

    // Winter background has cool periwinkle-slate snow shadow (blue > red) and warm dried-sedge reeds (red > blue)
    const winterStyle = getPlantWatercolorStyle('winter', false);
    const [wsR, , wsB] = parseHexRgb(winterStyle.snowShadow);
    expect(wsB).toBeGreaterThan(wsR + 12);
    const [wrR, , wrB] = parseHexRgb(winterStyle.reedStalk);
    expect(wrR).toBeGreaterThan(wrB + 18);

    // Verify rendering all 4 memory kinds applies soft edge blur on canvas without leaking blur or errors
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const memories = createDemoSeedMemories(referenceDate);
    const { ctx, issues } = createValidatingCanvasMock();
    let maxShadowBlurUsed = 0;
    let softBlurDraws = 0;
    const rawCtx = ctx as unknown as Record<string, unknown>;
    rawCtx.shadowBlur = 0;
    rawCtx.shadowColor = 'transparent';
    const origFill = rawCtx.fill as () => void;
    rawCtx.fill = () => {
      const blur = Number(rawCtx.shadowBlur ?? 0);
      if (blur > 0) {
        softBlurDraws += 1;
        maxShadowBlurUsed = Math.max(maxShadowBlurUsed, blur);
      }
      origFill();
    };
    const stateStack: Array<{ shadowBlur: unknown; shadowColor: unknown }> = [];
    rawCtx.save = () => {
      stateStack.push({ shadowBlur: rawCtx.shadowBlur, shadowColor: rawCtx.shadowColor });
    };
    rawCtx.restore = () => {
      const prev = stateStack.pop();
      if (prev) {
        rawCtx.shadowBlur = prev.shadowBlur;
        rawCtx.shadowColor = prev.shadowColor;
      }
    };

    renderGardenScene(ctx, {
      width: 1080,
      height: 640,
      season: 'spring',
      dusk: false,
      timeSec: 1.5,
      referenceDate,
      memories,
      selectedMemoryId: null,
      hoveredMemoryId: null,
      hoveredAnchorId: null,
      recentPlantedIds: new Map(),
      recentWateredIds: new Map(),
      nowMs: 1500,
    });

    expect(issues).toEqual([]);
    expect(softBlurDraws).toBeGreaterThanOrEqual(memories.length);
    expect(maxShadowBlurUsed).toBeGreaterThanOrEqual(3);
    expect(rawCtx.shadowBlur).toBe(0);
  });

  function parseRgbaColor(color: string): { r: number; g: number; b: number; a: number } | null {
    const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(color);
    if (m) {
      return {
        r: Number(m[1]),
        g: Number(m[2]),
        b: Number(m[3]),
        a: m[4] === undefined ? 1 : Number(m[4]),
      };
    }
    if (/^#[0-9a-f]{6}$/i.test(color)) {
      const [r, g, b] = parseHexRgb(color);
      return { r, g, b, a: 1 };
    }
    return null;
  }

  function isWarmGoldColor(color: string): boolean {
    const c = parseRgbaColor(color);
    return c !== null && c.r >= 230 && c.g >= 190 && c.r - c.b >= 35;
  }

  interface ParsedDropShadow {
    offsetX: number;
    offsetY: number;
    blurPx: number;
    color: string;
    rgba: { r: number; g: number; b: number; a: number };
  }

  function parseDropShadows(filter: string): ParsedDropShadow[] {
    const results: ParsedDropShadow[] = [];
    const regex = /drop-shadow\(\s*([-\d.]+)px\s+([-\d.]+)px\s+([\d.]+)px\s+([^)]+\)?)\s*\)/gi;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(filter)) !== null) {
      const offsetX = Number(m[1]);
      const offsetY = Number(m[2]);
      const blurPx = Number(m[3]);
      const color = m[4].trim();
      const rgba = parseRgbaColor(color);
      if (rgba && Number.isFinite(offsetX) && Number.isFinite(offsetY) && Number.isFinite(blurPx)) {
        results.push({ offsetX, offsetY, blurPx, color, rgba });
      }
    }
    return results;
  }

  function createRecordingCanvasMock() {
    const { ctx, issues } = createValidatingCanvasMock();
    const rawCtx = ctx as unknown as Record<string, unknown>;
    interface RecordedRadial {
      worldX: number;
      worldY: number;
      r1: number;
      scaleX: number;
      scaleY: number;
      stops: Array<{ offset: number; color: string }>;
    }
    interface RecordedStroke {
      strokeStyle: string;
      globalAlpha: number;
      lineWidth: number;
      shadowBlur: number;
      moveCount: number;
      cx: number;
      cy: number;
      width: number;
      height: number;
    }
    interface RecordedDrawImage {
      img: unknown;
      filter: string;
    }

    const radials: RecordedRadial[] = [];
    const strokes: RecordedStroke[] = [];
    const drawImages: RecordedDrawImage[] = [];
    let softTranslucentWashes = 0;

    let tx = 0;
    let ty = 0;
    let sx = 1;
    let sy = 1;
    let pathMoves = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const recordPt = (x: number, y: number) => {
      const wx = tx + x * sx;
      const wy = ty + y * sy;
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wy < minY) minY = wy;
      if (wy > maxY) maxY = wy;
    };

    const stateStack: Array<{
      globalAlpha: number;
      shadowBlur: number;
      shadowColor: string;
      filter: string;
      strokeStyle: string;
      lineWidth: number;
      tx: number;
      ty: number;
      sx: number;
      sy: number;
    }> = [];

    rawCtx.shadowBlur = 0;
    rawCtx.shadowColor = 'transparent';
    rawCtx.filter = 'none';
    rawCtx.drawImage = (img: unknown) => {
      drawImages.push({ img, filter: String(rawCtx.filter ?? 'none') });
    };
    rawCtx.createPattern = () => ({});
    rawCtx.save = () => {
      stateStack.push({
        globalAlpha: Number(rawCtx.globalAlpha ?? 1),
        shadowBlur: Number(rawCtx.shadowBlur ?? 0),
        shadowColor: String(rawCtx.shadowColor ?? 'transparent'),
        filter: String(rawCtx.filter ?? 'none'),
        strokeStyle: String(rawCtx.strokeStyle ?? ''),
        lineWidth: Number(rawCtx.lineWidth ?? 1),
        tx,
        ty,
        sx,
        sy,
      });
    };
    rawCtx.restore = () => {
      const prev = stateStack.pop();
      if (prev) {
        rawCtx.globalAlpha = prev.globalAlpha;
        rawCtx.shadowBlur = prev.shadowBlur;
        rawCtx.shadowColor = prev.shadowColor;
        rawCtx.filter = prev.filter;
        rawCtx.strokeStyle = prev.strokeStyle;
        rawCtx.lineWidth = prev.lineWidth;
        tx = prev.tx;
        ty = prev.ty;
        sx = prev.sx;
        sy = prev.sy;
      }
    };
    const origTranslate = rawCtx.translate as (x: number, y: number) => void;
    rawCtx.translate = (x: number, y: number) => {
      origTranslate(x, y);
      tx += x * sx;
      ty += y * sy;
    };
    const origScale = rawCtx.scale as (x: number, y: number) => void;
    rawCtx.scale = (x: number, y: number) => {
      origScale(x, y);
      sx *= x;
      sy *= y;
    };
    const origBeginPath = rawCtx.beginPath as () => void;
    rawCtx.beginPath = () => {
      pathMoves = 0;
      minX = Infinity;
      maxX = -Infinity;
      minY = Infinity;
      maxY = -Infinity;
      origBeginPath();
    };
    const origMoveTo = rawCtx.moveTo as (x: number, y: number) => void;
    rawCtx.moveTo = (x: number, y: number) => {
      pathMoves += 1;
      recordPt(x, y);
      origMoveTo(x, y);
    };
    const origLineTo = rawCtx.lineTo as (x: number, y: number) => void;
    rawCtx.lineTo = (x: number, y: number) => {
      recordPt(x, y);
      origLineTo(x, y);
    };
    const origQuad = rawCtx.quadraticCurveTo as (cx: number, cy: number, x: number, y: number) => void;
    rawCtx.quadraticCurveTo = (cx: number, cy: number, x: number, y: number) => {
      recordPt(x, y);
      origQuad(cx, cy, x, y);
    };
    const origArc = rawCtx.arc as (x: number, y: number, r: number, sa: number, ea: number) => void;
    rawCtx.arc = (x: number, y: number, r: number, sa: number, ea: number) => {
      recordPt(x - r, y - r);
      recordPt(x + r, y + r);
      origArc(x, y, r, sa, ea);
    };
    const origFill = rawCtx.fill as () => void;
    rawCtx.fill = () => {
      const blur = Number(rawCtx.shadowBlur ?? 0);
      const alpha = Number(rawCtx.globalAlpha ?? 1);
      if (blur > 0 && alpha > 0.04 && alpha <= 0.75) {
        softTranslucentWashes += 1;
      }
      origFill();
    };
    rawCtx.createRadialGradient = (x0: number, y0: number, _r0: number, _x1: number, _y1: number, r1: number) => {
      const rec: RecordedRadial = {
        worldX: tx + x0 * sx,
        worldY: ty + y0 * sy,
        r1,
        scaleX: Math.abs(sx),
        scaleY: Math.abs(sy),
        stops: [],
      };
      radials.push(rec);
      return {
        addColorStop: (offset: number, color: string) => {
          rec.stops.push({ offset, color });
        },
      };
    };
    rawCtx.stroke = () => {
      strokes.push({
        strokeStyle: String(rawCtx.strokeStyle ?? ''),
        globalAlpha: Number(rawCtx.globalAlpha ?? 1),
        lineWidth: Number(rawCtx.lineWidth ?? 1),
        shadowBlur: Number(rawCtx.shadowBlur ?? 0),
        moveCount: Math.max(1, pathMoves),
        cx: Number.isFinite(minX) ? (minX + maxX) / 2 : 0,
        cy: Number.isFinite(minY) ? (minY + maxY) / 2 : 0,
        width: Number.isFinite(minX) ? maxX - minX : 0,
        height: Number.isFinite(minY) ? maxY - minY : 0,
      });
    };

    return {
      ctx,
      rawCtx,
      issues,
      radials,
      strokes,
      drawImages,
      getSoftTranslucentWashes: () => softTranslucentWashes,
    };
  }

  function findCircularHaloRingsNear(
    strokes: ReadonlyArray<{ strokeStyle: string; cx: number; cy: number; width: number; height: number }>,
    pt: { x: number; y: number },
  ) {
    return strokes.filter(
      (s) =>
        isWarmGoldColor(s.strokeStyle) &&
        Math.abs(s.cx - pt.x) <= 60 &&
        s.cy <= pt.y + 24 &&
        Math.max(s.width, s.height) >= 24,
    );
  }

  it('renders silhouette contour drop-shadow glow without circular halo rings, strengthened on hover and respected in reduced motion', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const demoSeeds = createDemoSeedMemories(referenceDate);
    // Stage 1 demo seed herb planted 14 days ago (Dec 1 = winter), viewed in spring -> non-special resting demo plant
    const restingDemoPlant = demoSeeds.find((m) => m.id === 'demo-mem-dumplings')!;
    const restingUserPlant: Memory = {
      ...restingDemoPlant,
      id: 'user-mem-custom-shrub',
      gardenId: 'user-garden-1',
      kind: 'photo',
      anchorId: 'bed-terrace',
      plantSeed: 8821,
      plantedAt: '2026-11-28T12:00:00Z',
    };
    const anniversaryTree = demoSeeds.find((m) => m.id === 'demo-mem-first-snow')!;
    const springImg = { width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true };
    const plantSprites = createFakePlantSprites();
    const spriteSet = new Set<unknown>(Object.values(plantSprites));

    function capturePlantRender(memory: Memory, hovered: boolean, dusk = false, reducedMotion = false) {
      const rec = createRecordingCanvasMock();
      const hitBoxes = renderGardenScene(rec.ctx, {
        width: 1080,
        height: 640,
        season: 'spring',
        dusk,
        timeSec: 1.2,
        referenceDate,
        memories: [memory],
        selectedMemoryId: null,
        hoveredMemoryId: hovered ? memory.id : null,
        hoveredAnchorId: null,
        recentPlantedIds: new Map(),
        recentWateredIds: new Map(),
        nowMs: 1200,
        reducedMotion,
        backgroundImages: { spring: springImg },
        plantSprites,
      });

      const metrics = getSceneMetrics(1080, 640);
      const anchor = GARDEN_ANCHORS.find((a) => a.id === memory.anchorId)!;
      const pt = metrics.projectPoint(anchor.x, anchor.y);

      const spriteDraws = rec.drawImages.filter((d) => spriteSet.has(d.img));
      const contourShadows = spriteDraws.flatMap((d) => parseDropShadows(d.filter));
      const crownCircularHalos = rec.radials.filter(
        (g) =>
          Math.abs(g.worldX - pt.x) <= 28 &&
          g.worldY < pt.y - 6 &&
          g.stops.length >= 2 &&
          isWarmGoldColor(g.stops[0].color) &&
          (parseRgbaColor(g.stops[g.stops.length - 1].color)?.a ?? 1) === 0,
      );
      const circularHaloRings = findCircularHaloRingsNear(rec.strokes, pt);

      const directionalOutlines = contourShadows.filter(
        (s) => Math.abs(s.offsetX) > 0 || Math.abs(s.offsetY) > 0,
      );
      const diffuseHalos = contourShadows.filter((s) => s.offsetX === 0 && s.offsetY === 0);

      return {
        issues: rec.issues,
        finalFilter: String(rec.rawCtx.filter ?? 'none'),
        hitBox: hitBoxes[0],
        contourShadows,
        directionalOutlines,
        diffuseHalos,
        crownCircularHalos,
        circularHaloRings,
        maxOffsetPx: Math.max(
          0,
          ...directionalOutlines.map((s) => Math.max(Math.abs(s.offsetX), Math.abs(s.offsetY))),
        ),
        maxOutlineBlurPx: Math.max(0, ...directionalOutlines.map((s) => s.blurPx)),
        maxOutlineAlpha: Math.max(0, ...directionalOutlines.map((s) => s.rgba.a)),
        maxDiffuseBlurPx: Math.max(0, ...diffuseHalos.map((s) => s.blurPx)),
        maxDiffuseAlpha: Math.max(0, ...diffuseHalos.map((s) => s.rgba.a)),
        maxBlurPx: Math.max(0, ...contourShadows.map((s) => s.blurPx)),
        maxAlpha: Math.max(0, ...contourShadows.map((s) => s.rgba.a)),
      };
    }

    // User, demo, and anniversary plants all use stacked directional silhouette drop-shadow outline glow
    // in all 4 cardinal directions with a tightly reduced diffuse rim and ZERO circular rings/auras
    for (const mem of [restingUserPlant, restingDemoPlant, anniversaryTree]) {
      const rest = capturePlantRender(mem, false);
      expect(rest.issues).toEqual([]);
      expect(rest.finalFilter).toBe('none');
      expect(rest.circularHaloRings, `${mem.id} must not draw circular halo rings`).toHaveLength(0);
      expect(rest.crownCircularHalos, `${mem.id} must not draw circular crown aura discs`).toHaveLength(0);
      expect(rest.contourShadows.every((s) => isWarmGoldColor(s.color))).toBe(true);

      // True silhouette outline: stacked cardinal directional alpha-contour drop-shadows (+x, -x, +y, -y)
      expect(rest.directionalOutlines.some((s) => s.offsetX > 0 && s.offsetY === 0)).toBe(true);
      expect(rest.directionalOutlines.some((s) => s.offsetX < 0 && s.offsetY === 0)).toBe(true);
      expect(rest.directionalOutlines.some((s) => s.offsetY > 0 && s.offsetX === 0)).toBe(true);
      expect(rest.directionalOutlines.some((s) => s.offsetY < 0 && s.offsetX === 0)).toBe(true);
      expect(rest.maxOffsetPx).toBeGreaterThanOrEqual(0.8);
      expect(rest.maxOffsetPx).toBeLessThanOrEqual(2.2);
      expect(rest.maxOutlineBlurPx).toBeLessThanOrEqual(2.0);
      expect(rest.maxOutlineAlpha).toBeGreaterThanOrEqual(0.38);
      expect(rest.maxOutlineAlpha).toBeLessThanOrEqual(0.76);

      // Diffuse halo is tightly reduced (no wide cloudy halo blob)
      expect(rest.diffuseHalos.length).toBeLessThanOrEqual(1);
      expect(rest.maxDiffuseBlurPx).toBeLessThanOrEqual(4.5);
      expect(rest.maxDiffuseAlpha).toBeLessThanOrEqual(0.32);

      // Hover strengthens silhouette outline & tight rim without adding circular rings or wide diffuse blobs
      const hovered = capturePlantRender(mem, true);
      expect(hovered.issues).toEqual([]);
      expect(hovered.finalFilter).toBe('none');
      expect(hovered.circularHaloRings).toHaveLength(0);
      expect(hovered.crownCircularHalos).toHaveLength(0);
      expect(hovered.maxOffsetPx).toBeGreaterThan(rest.maxOffsetPx);
      expect(hovered.maxOutlineAlpha).toBeGreaterThan(rest.maxOutlineAlpha);
      expect(hovered.maxDiffuseBlurPx).toBeGreaterThan(rest.maxDiffuseBlurPx);
      expect(hovered.maxDiffuseBlurPx).toBeLessThanOrEqual(7.5);
      expect(hovered.maxDiffuseAlpha).toBeLessThanOrEqual(0.45);
    }

    // Dusk + reducedMotion renders cleanly with warm gold contour glow and no circular rings
    const duskReduced = capturePlantRender(restingDemoPlant, true, true, true);
    expect(duskReduced.issues).toEqual([]);
    expect(duskReduced.finalFilter).toBe('none');
    expect(duskReduced.circularHaloRings).toHaveLength(0);
    expect(duskReduced.contourShadows.length).toBeGreaterThanOrEqual(1);
  });

  it('grounds every plant with a soft elliptically-scaled radial watercolor wash pool shadow across all seasons and kinds', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const demoSeeds = createDemoSeedMemories(referenceDate);
    const sampleByKind = [
      demoSeeds.find((m) => m.kind === 'milestone')!,
      demoSeeds.find((m) => m.kind === 'photo')!,
      demoSeeds.find((m) => m.kind === 'voice')!,
      demoSeeds.find((m) => m.kind === 'note')!,
    ];
    const metrics = getSceneMetrics(1080, 640);
    const bgImg = { width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true };

    for (const season of ALL_SEASONS) {
      for (const mem of sampleByKind) {
        const rec = createRecordingCanvasMock();
        renderGardenScene(rec.ctx, {
          width: 1080,
          height: 640,
          season,
          dusk: false,
          timeSec: 1.0,
          referenceDate,
          memories: [mem],
          selectedMemoryId: null,
          hoveredMemoryId: null,
          hoveredAnchorId: null,
          recentPlantedIds: new Map(),
          recentWateredIds: new Map(),
          nowMs: 1000,
          backgroundImages: { [season]: bgImg },
        });

        expect(rec.issues).toEqual([]);
        const anchor = GARDEN_ANCHORS.find((a) => a.id === mem.anchorId)!;
        const pt = metrics.projectPoint(anchor.x, anchor.y);

        // Ground shadow uses elliptical radial scaling (scaleY < scaleX) tucked directly at the sprite root contact
        // Milestone trees sink roots below pt.y so their shadow follows the sunk roots; other plants stay anchored at pt.y
        const minShadowY = mem.kind === 'milestone' ? pt.y + 5 : pt.y - 10;
        const maxShadowY = mem.kind === 'milestone' ? pt.y + 24 : pt.y + 0.5;
        const shadowWashPools = rec.radials.filter((g) => {
          if (
            Math.abs(g.worldX - pt.x) > 10 ||
            g.worldY > maxShadowY ||
            g.worldY < minShadowY ||
            g.scaleY >= g.scaleX * 0.65 ||
            g.stops.length < 2
          ) {
            return false;
          }
          const inner = parseRgbaColor(g.stops[0].color);
          const outer = parseRgbaColor(g.stops[g.stops.length - 1].color);
          if (!inner || !outer) return false;
          const innerLum = 0.2126 * inner.r + 0.7152 * inner.g + 0.0722 * inner.b;
          return innerLum < 120 && inner.a >= 0.26 && inner.a <= 0.42 && outer.a === 0;
        });

        expect(
          shadowWashPools.length,
          `${season} ${mem.kind} should cast a grounding elliptical radial watercolor wash pool shadow right at its base`,
        ).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('renders watercolor sprites with soft ground shadow washes and warm breathing halos consistently across all 4 kinds, 5 stages, 4 seasons, and dusk', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const stageAgesDays: readonly number[] = [2, 12, 50, 160, 420];
    const kindSpecs = [
      { kind: 'milestone' as const, anchorId: 'grove-heart' },
      { kind: 'photo' as const, anchorId: 'bed-terrace' },
      { kind: 'voice' as const, anchorId: 'pond-reeds' },
      { kind: 'note' as const, anchorId: 'bed-herb' },
    ];
    const bgImg = { width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true };
    const plantSprites = createFakePlantSprites();
    const spriteImages = new Set<unknown>(Object.values(plantSprites));
    const metrics = getSceneMetrics(1080, 640);
    const lightingCases: ReadonlyArray<{ season: Season; dusk: boolean }> = [
      { season: 'spring', dusk: false },
      { season: 'summer', dusk: false },
      { season: 'autumn', dusk: false },
      { season: 'winter', dusk: false },
      { season: 'autumn', dusk: true },
    ];

    for (const { season, dusk } of lightingCases) {
      for (const spec of kindSpecs) {
        const anchor = GARDEN_ANCHORS.find((a) => a.id === spec.anchorId)!;
        const pt = metrics.projectPoint(anchor.x, anchor.y);

        for (let stage = 0; stage < stageAgesDays.length; stage += 1) {
          const plantedAt = new Date(
            referenceDate.getTime() - stageAgesDays[stage] * 24 * 60 * 60 * 1000,
          ).toISOString();
          const mem: Memory = {
            id: `matrix-${spec.kind}-s${stage}`,
            gardenId: 'user-garden',
            kind: spec.kind,
            titleEn: `${spec.kind} stage ${stage}`,
            titleCn: `${spec.kind} 阶段 ${stage}`,
            bodyEn: 'Matrix verification memory',
            bodyCn: '测试记忆',
            anchorId: spec.anchorId,
            plantSeed: 3100 + stage * 97,
            plantedAt,
            waterings: [],
          };

          const rec = createRecordingCanvasMock();
          const hitBoxes = renderGardenScene(rec.ctx, {
            width: 1080,
            height: 640,
            season,
            dusk,
            timeSec: 1.5,
            referenceDate,
            memories: [mem],
            selectedMemoryId: null,
            hoveredMemoryId: null,
            hoveredAnchorId: null,
            recentPlantedIds: new Map(),
            recentWateredIds: new Map(),
            nowMs: 1500,
            backgroundImages: { [season]: bgImg },
            plantSprites,
          });

          const label = `${season} dusk=${dusk} ${spec.kind} stage ${stage}`;
          const expectedKey = resolvePlantSprite(spec.kind, stage as 0 | 1 | 2 | 3 | 4).key;
          const drawnSprites = rec.drawImages.filter((d) => spriteImages.has(d.img));
          expect(rec.issues, `${label} canvas issues`).toEqual([]);
          expect(hitBoxes, `${label} hitbox`).toHaveLength(1);
          expect(rec.rawCtx.shadowBlur, `${label} should not leak shadowBlur`).toBe(0);
          expect(rec.rawCtx.filter, `${label} should not leak filter`).toBe('none');
          expect(drawnSprites.map((d) => d.img), `${label} should draw its mapped watercolor sprite`).toEqual([
            plantSprites[expectedKey],
          ]);
          expect(
            rec.getSoftTranslucentWashes(),
            `${label} should paint soft-edge ground shadow washes`,
          ).toBeGreaterThanOrEqual(1);

          // Warm gold contour drop-shadow glow follows sprite silhouette; zero circular halo rings
          const contourShadows = parseDropShadows(drawnSprites[0].filter);
          expect(contourShadows.length, `${label} should apply silhouette contour drop-shadow`).toBeGreaterThanOrEqual(1);
          expect(contourShadows.every((s) => isWarmGoldColor(s.color)), `${label} contour glow should be warm gold`).toBe(
            true,
          );
          const circularHaloRings = findCircularHaloRingsNear(rec.strokes, pt);
          expect(circularHaloRings, `${label} must not draw circular halo rings`).toHaveLength(0);
        }
      }
    }
  });
});

describe('illustrated seasonal backgrounds, crossfade, vignette, and subtle paper texture', () => {
  it('configures natural atmospheric washes, gentle vignette, and subtle paper texture for illustrated backgrounds', () => {
    const metrics = getSceneMetrics(1080, 640);
    for (const season of ALL_SEASONS) {
      const dayOverlay = getIllustratedOverlayConfig(season, false);
      const duskOverlay = getIllustratedOverlayConfig(season, true);
      const proceduralPlan = getWatercolorLayerPlan(season, false, metrics);

      // Subtle paper texture over pre-painted watercolor artwork (lighter than procedural wash overlay)
      expect(dayOverlay.paperMultiplyAlpha).toBeGreaterThan(0.04);
      expect(dayOverlay.paperMultiplyAlpha).toBeLessThanOrEqual(0.16);
      expect(dayOverlay.paperMultiplyAlpha).toBeLessThan(proceduralPlan.compositing.toothMultiplyAlpha * 0.6);
      expect(dayOverlay.paperOverlayAlpha).toBeGreaterThan(0.01);
      expect(dayOverlay.paperOverlayAlpha).toBeLessThanOrEqual(0.07);

      // Natural gentle edge vignette (stronger at dusk, light and airy by day)
      expect(dayOverlay.vignetteEdgeAlpha).toBeGreaterThan(0.05);
      expect(dayOverlay.vignetteEdgeAlpha).toBeLessThanOrEqual(0.18);
      expect(duskOverlay.vignetteEdgeAlpha).toBeGreaterThan(dayOverlay.vignetteEdgeAlpha);
      expect(duskOverlay.vignetteEdgeAlpha).toBeLessThanOrEqual(0.36);

      // Day uses gentle sunlit wash; dusk uses twilight wash
      expect(dayOverlay.sunWashAlpha).toBeGreaterThan(0.04);
      expect(dayOverlay.sunWashAlpha).toBeLessThanOrEqual(0.18);
      expect(dayOverlay.duskWashBottomAlpha).toBe(0);
      expect(duskOverlay.duskWashBottomAlpha).toBeGreaterThan(0.2);
      expect(duskOverlay.duskWashBottomAlpha).toBeLessThanOrEqual(0.45);
    }
  });

  it('crossfades seasonal background images cleanly on season change and keeps all 9 plant hitboxes aligned', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const memories = createDemoSeedMemories(referenceDate);
    const springImg = { width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true };
    const winterImg = { width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true };
    const backgroundImages = { spring: springImg, winter: winterImg };

    const drawCalls: Array<{ img: unknown; alpha: number; dx: number; dy: number; dw: number; dh: number }> = [];
    const { ctx, issues } = createValidatingCanvasMock();
    const rawCtx = ctx as unknown as Record<string, unknown>;
    rawCtx.drawImage = (img: unknown, dx: number, dy: number, dw: number, dh: number) => {
      drawCalls.push({ img, alpha: Number(rawCtx.globalAlpha ?? 1), dx, dy, dw, dh });
    };

    const hitBoxes = renderGardenScene(ctx, {
      width: 1080,
      height: 640,
      season: 'winter',
      dusk: false,
      timeSec: 2.0,
      referenceDate,
      memories,
      selectedMemoryId: null,
      hoveredMemoryId: null,
      hoveredAnchorId: null,
      recentPlantedIds: new Map(),
      recentWateredIds: new Map(),
      nowMs: 1360, // midpoint of 720ms transition starting at 1000ms
      backgroundImages,
      seasonTransition: { fromSeason: 'spring', toSeason: 'winter', startMs: 1000 },
    });

    expect(issues).toEqual([]);
    expect(hitBoxes).toHaveLength(memories.length);

    // Mid-crossfade must draw base spring image at alpha=1 and overlay winter image at alpha=0.5 with cover rect
    const bgDraws = drawCalls.filter((c) => c.img === springImg || c.img === winterImg);
    expect(bgDraws).toHaveLength(2);
    expect(bgDraws[0].img).toBe(springImg);
    expect(bgDraws[0].alpha).toBeCloseTo(1, 3);
    expect(bgDraws[1].img).toBe(winterImg);
    expect(bgDraws[1].alpha).toBeCloseTo(0.5, 3);
    expect(bgDraws[0].dh).toBeCloseTo(640, 2);
    expect(bgDraws[0].dw).toBeCloseTo(640 * (1600 / 900), 2);

    // With reducedMotion, crossfade snaps directly to winter (only 1 background draw)
    drawCalls.length = 0;
    renderGardenScene(ctx, {
      width: 1080,
      height: 640,
      season: 'winter',
      dusk: true,
      timeSec: 2.0,
      referenceDate,
      memories,
      selectedMemoryId: null,
      hoveredMemoryId: null,
      hoveredAnchorId: null,
      recentPlantedIds: new Map(),
      recentWateredIds: new Map(),
      nowMs: 1100,
      reducedMotion: true,
      backgroundImages,
      seasonTransition: { fromSeason: 'spring', toSeason: 'winter', startMs: 1000 },
    });

    const reducedBgDraws = drawCalls.filter((c) => c.img === springImg || c.img === winterImg);
    expect(reducedBgDraws).toHaveLength(1);
    expect(reducedBgDraws[0].img).toBe(winterImg);
    expect(reducedBgDraws[0].alpha).toBeCloseTo(1, 3);
  });
});

describe('East Garden rendering and hit-testing', () => {
  it('renders only east memories, mirrors the watercolor background horizontally, and hit-tests all 16 east anchors', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const westMemories = createDemoSeedMemories(referenceDate);
    const eastMemory = {
      ...westMemories[0],
      id: 'mem-east-lotus',
      anchorId: 'east-pond-lotus',
      titleEn: 'Lotus Dawn',
      titleCn: '荷岸晨光',
    };
    const combinedMemories = [...westMemories, eastMemory];
    const springImg = { width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true };

    const { ctx, issues } = createValidatingCanvasMock();
    const rawCtx = ctx as unknown as Record<string, unknown>;
    const scaleCalls: Array<[number, number]> = [];
    const origScale = rawCtx.scale as ((sx: number, sy: number) => void) | undefined;
    rawCtx.scale = (sx: number, sy: number) => {
      scaleCalls.push([sx, sy]);
      origScale?.(sx, sy);
    };
    rawCtx.drawImage = () => {};

    const hitBoxes = renderGardenScene(ctx, {
      width: 1080,
      height: 640,
      season: 'spring',
      dusk: false,
      timeSec: 1.5,
      referenceDate,
      memories: combinedMemories,
      section: 'east',
      selectedMemoryId: null,
      hoveredMemoryId: null,
      hoveredAnchorId: null,
      recentPlantedIds: new Map(),
      recentWateredIds: new Map(),
      nowMs: 1000,
      backgroundImages: { spring: springImg },
    });

    expect(issues).toEqual([]);
    // Only the east memory is drawn in the East Garden scene
    expect(hitBoxes.map((b) => b.memoryId)).toEqual(['mem-east-lotus']);
    // Background was mirrored horizontally with scale(-1, 1)
    expect(scaleCalls.some(([sx, sy]) => sx === -1 && sy === 1)).toBe(true);

    // Reachability: every single one of the 16 East Garden anchors is hit-testable when empty
    const metrics = getSceneMetrics(1080, 640, 'east');
    const emptyOccupied = new Set<string>();
    for (const anchor of EAST_GARDEN_ANCHORS) {
      const pt = metrics.projectPoint(anchor.x, anchor.y);
      const hit = hitTestEmptyAnchor(pt.x, pt.y, 1080, 640, emptyOccupied, 'east');
      expect(hit?.id, `expected hitTestEmptyAnchor to hit ${anchor.id}`).toBe(anchor.id);
    }

    // Mirrored bottom-left pond rejects ground click
    const eastPondCenter = metrics.projectPoint(EAST_POND_GEOMETRY.cx, EAST_POND_GEOMETRY.cy);
    expect(
      findNearestEmptyAnchorForGroundClick(eastPondCenter.x, eastPondCenter.y, 1080, 640, emptyOccupied, 'east'),
    ).toBeNull();

    // Clicking an east meadow spot targets an east non-grove anchor
    const eastMeadowPt = metrics.projectPoint(0.75, 0.72);
    const groundHit = findNearestEmptyAnchorForGroundClick(
      eastMeadowPt.x,
      eastMeadowPt.y,
      1080,
      640,
      emptyOccupied,
      'east',
    );
    expect(groundHit?.section).toBe('east');
    expect(groundHit?.zone).not.toBe('grove');
  });
});

function createFakePlantSprites(): PlantSpriteImages {
  const dims: Record<PlantSpriteKey, [number, number]> = {
    sprout: [343, 291],
    'shrub-young': [307, 266],
    'shrub-mature': [470, 426],
    'shrub-flourishing': [512, 440],
    'grass-young': [171, 187],
    'grass-mature': [238, 395],
    'grass-flourishing': [324, 512],
    'tree-young': [213, 295],
    'tree-mature': [349, 368],
    'tree-flourishing': [640, 538],
    'herb-young': [163, 197],
    'herb-mature': [337, 324],
    'herb-flourishing': [445, 483],
  };
  const images: PlantSpriteImages = {};
  for (const key of Object.keys(PLANT_SPRITE_URLS) as PlantSpriteKey[]) {
    const [w, h] = dims[key];
    images[key] = {
      width: w,
      height: h,
      naturalWidth: w,
      naturalHeight: h,
      complete: true,
    } satisfies DrawablePlantSprite;
  }
  return images;
}

describe('sprite plant rendering and silhouette contour glow', () => {
  it('draws mapped sprites bottom-center anchored with depthScale sizing, stage-4 scale-up, pulsing contour drop-shadow glow, reduced-motion freeze, watering & anniversary bloom', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const plantSprites = createFakePlantSprites();
    const spriteImages = new Set<unknown>(Object.values(plantSprites));
    const bgImg = { width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true };
    const metrics = getSceneMetrics(1080, 640);

    function parseGlowMetrics(filter: string) {
      const shadows: Array<{ offsetX: number; offsetY: number; blurPx: number; alpha: number }> = [];
      const regex = /drop-shadow\(\s*([-\d.]+)px\s+([-\d.]+)px\s+([\d.]+)px\s+rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)\s*\)/gi;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(filter)) !== null) {
        shadows.push({
          offsetX: Number(m[1]),
          offsetY: Number(m[2]),
          blurPx: Number(m[3]),
          alpha: Number(m[4]),
        });
      }
      const directional = shadows.filter((s) => s.offsetX !== 0 || s.offsetY !== 0);
      return {
        count: shadows.length,
        directionalCount: directional.length,
        maxOffsetPx: Math.max(0, ...directional.map((s) => Math.max(Math.abs(s.offsetX), Math.abs(s.offsetY)))),
        maxBlurPx: Math.max(0, ...shadows.map((s) => s.blurPx)),
        maxAlpha: Math.max(0, ...shadows.map((s) => s.alpha)),
      };
    }

    function recordScene(input: {
      memories: readonly Memory[];
      timeSec: number;
      hoveredMemoryId?: string | null;
      selectedMemoryId?: string | null;
      reducedMotion?: boolean;
      recentWateredIds?: ReadonlyMap<string, number>;
    }) {
      const { ctx, issues } = createValidatingCanvasMock();
      const rawCtx = ctx as unknown as Record<string, unknown>;
      const spriteDraws: Array<{
        img: unknown;
        worldDx: number;
        worldDy: number;
        dw: number;
        dh: number;
        filter: string;
      }> = [];
      const ellipseCalls: Array<{ x: number; y: number; rx: number; ry: number }> = [];
      const shadowRadials: Array<{ worldX: number; worldY: number; scaleX: number; scaleY: number }> = [];

      let tx = 0;
      let ty = 0;
      let sx = 1;
      let sy = 1;
      const stack: Array<{ tx: number; ty: number; sx: number; sy: number; filter: string }> = [];

      rawCtx.shadowBlur = 0;
      rawCtx.shadowColor = 'transparent';
      rawCtx.filter = 'none';
      rawCtx.save = () => stack.push({ tx, ty, sx, sy, filter: String(rawCtx.filter ?? 'none') });
      rawCtx.restore = () => {
        const prev = stack.pop();
        if (prev) {
          ({ tx, ty, sx, sy } = prev);
          rawCtx.filter = prev.filter;
        }
      };
      const origTranslate = rawCtx.translate as (x: number, y: number) => void;
      rawCtx.translate = (x: number, y: number) => {
        origTranslate(x, y);
        tx += x * sx;
        ty += y * sy;
      };
      const origScale = rawCtx.scale as (x: number, y: number) => void;
      rawCtx.scale = (x: number, y: number) => {
        origScale(x, y);
        sx *= x;
        sy *= y;
      };
      const origEllipse = rawCtx.ellipse as (
        x: number,
        y: number,
        rx: number,
        ry: number,
        rot: number,
        sa: number,
        ea: number,
      ) => void;
      rawCtx.ellipse = (x: number, y: number, rx: number, ry: number, rot: number, sa: number, ea: number) => {
        ellipseCalls.push({ x: tx + x * sx, y: ty + y * sy, rx, ry });
        origEllipse(x, y, rx, ry, rot, sa, ea);
      };
      const origCreateRadialGradient = rawCtx.createRadialGradient as (
        x0: number,
        y0: number,
        r0: number,
        x1: number,
        y1: number,
        r1: number,
      ) => { addColorStop: (offset: number, color: string) => void };
      rawCtx.createRadialGradient = (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) => {
        const grad = origCreateRadialGradient(x0, y0, r0, x1, y1, r1);
        if (Math.abs(sy) < Math.abs(sx) * 0.65) {
          shadowRadials.push({
            worldX: tx + x0 * sx,
            worldY: ty + y0 * sy,
            scaleX: Math.abs(sx),
            scaleY: Math.abs(sy),
          });
        }
        return grad;
      };
      rawCtx.drawImage = (img: unknown, dx: number, dy: number, dw: number, dh: number) => {
        if (spriteImages.has(img)) {
          spriteDraws.push({
            img,
            worldDx: tx + dx * sx,
            worldDy: ty + dy * sy,
            dw: dw * Math.abs(sx),
            dh: dh * Math.abs(sy),
            filter: String(rawCtx.filter ?? 'none'),
          });
        }
      };

      const hitBoxes = renderGardenScene(ctx, {
        width: 1080,
        height: 640,
        season: 'spring',
        dusk: false,
        timeSec: input.timeSec,
        referenceDate,
        memories: input.memories,
        selectedMemoryId: input.selectedMemoryId ?? null,
        hoveredMemoryId: input.hoveredMemoryId ?? null,
        hoveredAnchorId: null,
        recentPlantedIds: new Map(),
        recentWateredIds: input.recentWateredIds ?? new Map(),
        nowMs: Math.round(input.timeSec * 1000),
        reducedMotion: input.reducedMotion ?? false,
        backgroundImages: { spring: bgImg },
        plantSprites,
      });

      return {
        issues,
        hitBoxes,
        spriteDraws,
        ellipseCalls,
        shadowRadials,
        finalFilter: String(rawCtx.filter ?? 'none'),
      };
    }

    // 1. All 4 kinds x 5 stages draw the exact mapped sprite bottom-center at anchor, with stage 4 larger than stage 3
    const stageAges = [2, 12, 50, 160, 420] as const;
    const kindSpecs = [
      { kind: 'photo' as const, anchorId: 'bed-terrace' },
      { kind: 'voice' as const, anchorId: 'pond-reeds' },
      { kind: 'milestone' as const, anchorId: 'grove-heart' },
      { kind: 'note' as const, anchorId: 'bed-herb' },
    ];

    for (const spec of kindSpecs) {
      const anchor = GARDEN_ANCHORS.find((a) => a.id === spec.anchorId)!;
      const pt = metrics.projectPoint(anchor.x, anchor.y);
      const heights: number[] = [];

      for (let stage = 0; stage < stageAges.length; stage += 1) {
        const mem: Memory = {
          id: `sprite-${spec.kind}-s${stage}`,
          gardenId: 'user-garden',
          kind: spec.kind,
          titleEn: spec.kind,
          titleCn: spec.kind,
          bodyEn: 'body',
          bodyCn: '正文',
          anchorId: spec.anchorId,
          plantSeed: 1000 + stage,
          plantedAt: new Date(referenceDate.getTime() - stageAges[stage] * 86400_000).toISOString(),
          waterings: [],
        };

        const res = recordScene({ memories: [mem], timeSec: 1.0, reducedMotion: true });
        expect(res.issues).toEqual([]);
        expect(res.finalFilter).toBe('none');
        expect(res.hitBoxes).toHaveLength(1);
        expect(res.spriteDraws).toHaveLength(1);

        const expectedKey = resolvePlantSprite(spec.kind, stage as 0 | 1 | 2 | 3 | 4).key;
        const draw = res.spriteDraws[0];
        expect(draw.img).toBe(plantSprites[expectedKey]);
        // Horizontally centered on anchor; tree sprites (stages 1..4) sink ~8-12% into the ground with shadow touching sunk roots,
        // while milestone sprouts (stage 0) and all non-tree plants remain strictly anchored at pt.y
        expect(draw.worldDx + draw.dw / 2).toBeCloseTo(pt.x, 3);
        const drawnBottomY = draw.worldDy + draw.dh;
        const plantShadow = res.shadowRadials.find((s) => Math.abs(s.worldX - pt.x) <= 2);
        expect(plantShadow, `${spec.kind} stage ${stage} should draw elliptical ground shadow`).toBeDefined();
        if (spec.kind === 'milestone' && stage >= 1) {
          const sinkRatio = (drawnBottomY - pt.y) / draw.dh;
          expect(sinkRatio, `milestone stage ${stage} should sink 8-12% into grass`).toBeGreaterThanOrEqual(0.08);
          expect(sinkRatio, `milestone stage ${stage} should sink 8-12% into grass`).toBeLessThanOrEqual(0.12);
          // Shadow pool sits directly under/around the sunk roots (between anchor and lowest root tip), never detached below
          expect(plantShadow!.worldY).toBeGreaterThan(pt.y);
          expect(plantShadow!.worldY).toBeLessThan(drawnBottomY);
          expect(drawnBottomY - plantShadow!.worldY).toBeLessThanOrEqual(draw.dh * 0.06);
        } else {
          expect(drawnBottomY, `${spec.kind} stage ${stage} must not sink below anchor`).toBeCloseTo(pt.y, 3);
          expect(plantShadow!.worldY).toBeLessThanOrEqual(pt.y + 0.5);
        }
        expect(parseGlowMetrics(draw.filter).count).toBeGreaterThanOrEqual(2);
        heights.push(draw.dh);
      }

      // Stage 4 flourishing sprite is scaled up above stage 3
      expect(heights[4]).toBeGreaterThan(heights[3] * 1.12);
    }

    // 2. Contour glow pulses gently over timeSec, strengthens on hover & selection, and freezes on reducedMotion
    const shrubMem: Memory = {
      id: 'mem-breathing-test',
      gardenId: 'user-garden',
      kind: 'photo',
      titleEn: 'Breathing Glow Test',
      titleCn: '呼吸轮廓光',
      bodyEn: 'body',
      bodyCn: '正文',
      anchorId: 'bed-terrace',
      plantSeed: 97, // phase = 0 so sin(0)=0, sin(pi/2)=+1 at t=0.8s, sin(3pi/2)=-1 at t=2.4s (period 3.2s)
      plantedAt: new Date(referenceDate.getTime() - 60 * 86400_000).toISOString(),
      waterings: [],
    };

    const breathPeak = recordScene({ memories: [shrubMem], timeSec: 0.8, reducedMotion: false });
    const breathTrough = recordScene({ memories: [shrubMem], timeSec: 2.4, reducedMotion: false });
    const peakGlow = parseGlowMetrics(breathPeak.spriteDraws[0].filter);
    const troughGlow = parseGlowMetrics(breathTrough.spriteDraws[0].filter);
    expect(peakGlow.directionalCount).toBeGreaterThanOrEqual(4);
    expect(peakGlow.maxOffsetPx).toBeGreaterThan(troughGlow.maxOffsetPx * 1.1);
    expect(peakGlow.maxBlurPx).toBeGreaterThan(troughGlow.maxBlurPx * 1.15);
    expect(peakGlow.maxAlpha).toBeGreaterThan(troughGlow.maxAlpha + 0.08);
    expect(peakGlow.maxAlpha).toBeLessThanOrEqual(0.78);

    // prefers-reduced-motion disables pulse completely across time
    const reducedA = recordScene({ memories: [shrubMem], timeSec: 0.8, reducedMotion: true });
    const reducedB = recordScene({ memories: [shrubMem], timeSec: 2.4, reducedMotion: true });
    expect(reducedA.spriteDraws[0].filter).toBe(reducedB.spriteDraws[0].filter);

    // Stronger on hover and strongest on selection while keeping diffuse halo compact
    const restAtBase = recordScene({ memories: [shrubMem], timeSec: 0, reducedMotion: true });
    const hovered = recordScene({
      memories: [shrubMem],
      timeSec: 0,
      hoveredMemoryId: shrubMem.id,
      reducedMotion: true,
    });
    const selected = recordScene({
      memories: [shrubMem],
      timeSec: 0,
      selectedMemoryId: shrubMem.id,
      reducedMotion: true,
    });
    const restGlow = parseGlowMetrics(restAtBase.spriteDraws[0].filter);
    const hoverGlow = parseGlowMetrics(hovered.spriteDraws[0].filter);
    const selectGlow = parseGlowMetrics(selected.spriteDraws[0].filter);
    expect(hoverGlow.maxOffsetPx).toBeGreaterThan(restGlow.maxOffsetPx);
    expect(hoverGlow.maxBlurPx).toBeGreaterThan(restGlow.maxBlurPx);
    expect(hoverGlow.maxAlpha).toBeGreaterThan(restGlow.maxAlpha);
    expect(selectGlow.maxOffsetPx).toBeGreaterThan(hoverGlow.maxOffsetPx);
    expect(selectGlow.maxBlurPx).toBeGreaterThan(hoverGlow.maxBlurPx);
    expect(selectGlow.maxBlurPx).toBeLessThanOrEqual(10);
    expect(selectGlow.maxAlpha).toBeGreaterThan(hoverGlow.maxAlpha);
    expect(selectGlow.maxAlpha).toBeLessThanOrEqual(0.95);

    // 3. Watering ripples and anniversary bloom remain intact with sprite rendering
    const anniversaryTree = createDemoSeedMemories(referenceDate).find(
      (m) => m.id === 'demo-mem-first-snow',
    )!;
    const watered = recordScene({
      memories: [anniversaryTree],
      timeSec: 1.5,
      recentWateredIds: new Map([[anniversaryTree.id, 1100]]),
      reducedMotion: false,
    });
    expect(watered.issues).toEqual([]);
    expect(watered.spriteDraws).toHaveLength(1);
    expect(watered.ellipseCalls.length).toBeGreaterThanOrEqual(4); // watering ripples + droplets
    expect(watered.hitBoxes).toHaveLength(1);
  });

  it('applies per-season CSS filters and seasonal overlays on sprites with smooth season transition interpolation', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const plantSprites = createFakePlantSprites();
    const spriteImages = new Set<unknown>(Object.values(plantSprites));
    const bgImg = { width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true };
    const treeMem: Memory = {
      id: 'mem-seasonal-tree',
      gardenId: 'user-garden',
      kind: 'milestone',
      titleEn: 'Seasonal Tree',
      titleCn: '四季之树',
      bodyEn: 'body',
      bodyCn: '正文',
      anchorId: 'grove-heart',
      plantSeed: 4242,
      plantedAt: new Date(referenceDate.getTime() - 200 * 86400_000).toISOString(),
      waterings: [],
    };
    const metrics = getSceneMetrics(1080, 640);
    const anchor = GARDEN_ANCHORS.find((a) => a.id === treeMem.anchorId)!;
    const pt = metrics.projectPoint(anchor.x, anchor.y);

    function parseCssFilterValue(filter: string, fnName: string): number | null {
      const m = new RegExp(`${fnName}\\(\\s*([-\\d.]+)(?:deg)?\\s*\\)`, 'i').exec(filter);
      return m ? Number(m[1]) : null;
    }

    function renderSeasonFrame(input: {
      season: Season;
      seasonTransition?: { fromSeason: Season; toSeason: Season; startMs: number; durationMs?: number };
      nowMs?: number;
      reducedMotion?: boolean;
    }) {
      const { ctx, issues } = createValidatingCanvasMock();
      const rawCtx = ctx as unknown as Record<string, unknown>;
      const spriteFilters: string[] = [];
      const canopyOverlayRadials: Array<{ stops: Array<{ offset: number; color: string }> }> = [];
      let postSpriteSpotEllipses = 0;
      let tx = 0;
      let ty = 0;
      let sx = 1;
      let sy = 1;
      let seenSpriteDraw = false;
      const stack: Array<{ tx: number; ty: number; sx: number; sy: number; filter: string }> = [];

      rawCtx.shadowBlur = 0;
      rawCtx.shadowColor = 'transparent';
      rawCtx.filter = 'none';
      rawCtx.save = () => stack.push({ tx, ty, sx, sy, filter: String(rawCtx.filter ?? 'none') });
      rawCtx.restore = () => {
        const prev = stack.pop();
        if (prev) {
          ({ tx, ty, sx, sy } = prev);
          rawCtx.filter = prev.filter;
        }
      };
      const origTranslate = rawCtx.translate as (x: number, y: number) => void;
      rawCtx.translate = (x: number, y: number) => {
        origTranslate(x, y);
        tx += x * sx;
        ty += y * sy;
      };
      const origScale = rawCtx.scale as (x: number, y: number) => void;
      rawCtx.scale = (x: number, y: number) => {
        origScale(x, y);
        sx *= x;
        sy *= y;
      };
      const origEllipse = rawCtx.ellipse as (
        x: number,
        y: number,
        rx: number,
        ry: number,
        rot: number,
        sa: number,
        ea: number,
      ) => void;
      rawCtx.ellipse = (x: number, y: number, rx: number, ry: number, rot: number, sa: number, ea: number) => {
        const wx = tx + x * sx;
        const wy = ty + y * sy;
        if (seenSpriteDraw && Math.abs(wx - pt.x) <= 140 && wy < pt.y && wy > pt.y - 300) {
          postSpriteSpotEllipses += 1;
        }
        origEllipse(x, y, rx, ry, rot, sa, ea);
      };
      rawCtx.drawImage = (img: unknown) => {
        if (spriteImages.has(img)) {
          seenSpriteDraw = true;
          spriteFilters.push(String(rawCtx.filter ?? 'none'));
        }
      };
      rawCtx.createRadialGradient = (x0: number, y0: number) => {
        const wx = tx + x0 * sx;
        const wy = ty + y0 * sy;
        const stops: Array<{ offset: number; color: string }> = [];
        if (seenSpriteDraw && Math.abs(wx - pt.x) <= 60 && wy < pt.y && wy > pt.y - 260) {
          canopyOverlayRadials.push({ stops });
        }
        return {
          addColorStop: (offset: number, color: string) => {
            stops.push({ offset, color });
          },
        };
      };

      renderGardenScene(ctx, {
        width: 1080,
        height: 640,
        season: input.season,
        dusk: false,
        timeSec: 1.0,
        referenceDate,
        memories: [treeMem],
        selectedMemoryId: null,
        hoveredMemoryId: null,
        hoveredAnchorId: null,
        recentPlantedIds: new Map(),
        recentWateredIds: new Map(),
        nowMs: input.nowMs ?? 1000,
        reducedMotion: input.reducedMotion ?? true,
        backgroundImages: { spring: bgImg, summer: bgImg, autumn: bgImg, winter: bgImg },
        seasonTransition: input.seasonTransition,
        plantSprites,
      });

      return {
        issues,
        finalFilter: String(rawCtx.filter ?? 'none'),
        spriteFilter: spriteFilters[0] ?? '',
        canopyOverlayRadials,
        postSpriteSpotEllipses,
      };
    }

    const bySeason = Object.fromEntries(
      ALL_SEASONS.map((s) => [s, renderSeasonFrame({ season: s })]),
    ) as Record<Season, ReturnType<typeof renderSeasonFrame>>;

    // All 4 seasons render cleanly with distinct CSS filters, subtle seasonal tint wash, and ZERO solid spot ellipses
    const distinctFilters = new Set(ALL_SEASONS.map((s) => bySeason[s].spriteFilter));
    expect(distinctFilters.size).toBe(4);
    for (const s of ALL_SEASONS) {
      expect(bySeason[s].issues).toEqual([]);
      expect(bySeason[s].finalFilter).toBe('none');
      expect(bySeason[s].spriteFilter).toContain('drop-shadow(');
      expect(
        bySeason[s].canopyOverlayRadials.length,
        `${s} should render a subtle seasonal tint wash over the sprite canopy`,
      ).toBeGreaterThanOrEqual(1);
    }
    for (const s of ALL_SEASONS) {
      expect(
        bySeason[s].postSpriteSpotEllipses,
        `${s} must not stamp solid color spots or snow blob ellipses over user plants`,
      ).toBe(0);
    }

    // Independent seasonal filter characteristics:
    // Summer: zero sepia, elevated green saturation
    expect(parseCssFilterValue(bySeason.summer.spriteFilter, 'sepia')).toBeCloseTo(0, 3);
    expect(parseCssFilterValue(bySeason.summer.spriteFilter, 'saturate')).toBeGreaterThan(1.08);
    // Autumn: warm golden-amber shift (moderate sepia + gentle negative hue-rotate, avoiding salmon-pink)
    expect(parseCssFilterValue(bySeason.autumn.spriteFilter, 'sepia')).toBeGreaterThanOrEqual(0.45);
    expect(parseCssFilterValue(bySeason.autumn.spriteFilter, 'hue-rotate')).toBeLessThanOrEqual(-10);
    expect(parseCssFilterValue(bySeason.autumn.spriteFilter, 'hue-rotate')).toBeGreaterThanOrEqual(-18);
    // Winter: desaturated & brightened for frosted winter palette
    expect(parseCssFilterValue(bySeason.winter.spriteFilter, 'saturate')).toBeLessThanOrEqual(0.48);
    expect(parseCssFilterValue(bySeason.winter.spriteFilter, 'brightness')).toBeGreaterThanOrEqual(1.04);

    // Smooth season transition spring -> autumn interpolates CSS filter at midpoint
    const midTransition = renderSeasonFrame({
      season: 'autumn',
      seasonTransition: { fromSeason: 'spring', toSeason: 'autumn', startMs: 1000, durationMs: 720 },
      nowMs: 1360,
      reducedMotion: false,
    });
    const springSepia = parseCssFilterValue(bySeason.spring.spriteFilter, 'sepia')!;
    const autumnSepia = parseCssFilterValue(bySeason.autumn.spriteFilter, 'sepia')!;
    const midSepia = parseCssFilterValue(midTransition.spriteFilter, 'sepia')!;
    expect(midSepia).toBeGreaterThan(springSepia + 0.1);
    expect(midSepia).toBeLessThan(autumnSepia - 0.1);

    // Reduced motion snaps transition directly to destination season
    const reducedTransition = renderSeasonFrame({
      season: 'autumn',
      seasonTransition: { fromSeason: 'spring', toSeason: 'autumn', startMs: 1000, durationMs: 720 },
      nowMs: 1180,
      reducedMotion: true,
    });
    expect(parseCssFilterValue(reducedTransition.spriteFilter, 'sepia')).toBeCloseTo(autumnSepia, 3);

    // Natural winter snow dusting: derives soft top-edge dusting from shifted sprite alpha (no ellipse blobs)
    // and fades cleanly to transparent below the upper canopy while smoothly scaling during season crossfade
    function captureWinterSnowDusting(
      nowMs: number,
      seasonTransition?: { fromSeason: Season; toSeason: Season; startMs: number; durationMs?: number },
    ) {
      const snowEllipses: number[] = [];
      const topEdgeSubtractions: Array<{ dx: number; dy: number }> = [];
      const linearGradients: Array<{
        y0: number;
        y1: number;
        stops: Array<{ offset: number; color: string }>;
      }> = [];
      const compositeBlits: Array<{ alpha: number; filter: string; op: string; canvas: unknown }> = [];
      const mainBlitAlphaByCanvas = new Map<unknown, number>();

      const prevDocument = globalThis.document;
      try {
        (globalThis as { document?: unknown }).document = {
          createElement: () => {
            const { ctx: sCtx } = createValidatingCanvasMock();
            const rawS = sCtx as unknown as Record<string, unknown>;
            let cw = 0;
            let ch = 0;
            rawS.filter = 'none';
            rawS.globalCompositeOperation = 'source-over';
            rawS.clearRect = () => undefined;
            const origSave = rawS.save as () => void;
            const origRestore = rawS.restore as () => void;
            const sStack: Array<{ alpha: number; filter: string; op: string }> = [];
            rawS.save = () => {
              sStack.push({
                alpha: Number(rawS.globalAlpha ?? 1),
                filter: String(rawS.filter ?? 'none'),
                op: String(rawS.globalCompositeOperation ?? 'source-over'),
              });
              origSave();
            };
            rawS.restore = () => {
              const prev = sStack.pop();
              if (prev) {
                rawS.globalAlpha = prev.alpha;
                rawS.filter = prev.filter;
                rawS.globalCompositeOperation = prev.op;
              }
              origRestore();
            };
            const origEllipse = rawS.ellipse as (
              x: number,
              y: number,
              rx: number,
              ry: number,
              rot: number,
              sa: number,
              ea: number,
            ) => void;
            rawS.ellipse = (x: number, y: number, rx: number, ry: number, rot: number, sa: number, ea: number) => {
              snowEllipses.push(rx);
              origEllipse(x, y, rx, ry, rot, sa, ea);
            };
            rawS.createLinearGradient = (_x0: number, y0: number, _x1: number, y1: number) => {
              const rec = { y0, y1, stops: [] as Array<{ offset: number; color: string }> };
              linearGradients.push(rec);
              return {
                addColorStop: (offset: number, color: string) => {
                  rec.stops.push({ offset, color });
                },
              };
            };
            const canvasObj = {
              get width() {
                return cw;
              },
              set width(v: number) {
                cw = v;
              },
              get height() {
                return ch;
              },
              set height(v: number) {
                ch = v;
              },
              getContext: () => sCtx,
            };
            rawS.drawImage = (img: unknown, dx: number, dy: number) => {
              if (spriteImages.has(img) && rawS.globalCompositeOperation === 'destination-out') {
                topEdgeSubtractions.push({ dx, dy });
              } else if (!spriteImages.has(img) && rawS.globalCompositeOperation === 'source-atop') {
                compositeBlits.push({
                  alpha: Number(rawS.globalAlpha ?? 1),
                  filter: String(rawS.filter ?? 'none'),
                  op: String(rawS.globalCompositeOperation),
                  canvas: canvasObj,
                });
              }
            };
            return canvasObj;
          },
        };

        const { ctx, issues } = createValidatingCanvasMock();
        const rawCtx = ctx as unknown as Record<string, unknown>;
        const mainStack: number[] = [];
        rawCtx.filter = 'none';
        rawCtx.globalAlpha = 1;
        const origMainSave = rawCtx.save as () => void;
        const origMainRestore = rawCtx.restore as () => void;
        rawCtx.save = () => {
          mainStack.push(Number(rawCtx.globalAlpha ?? 1));
          origMainSave();
        };
        rawCtx.restore = () => {
          rawCtx.globalAlpha = mainStack.pop() ?? 1;
          origMainRestore();
        };
        rawCtx.drawImage = (img: unknown) => {
          mainBlitAlphaByCanvas.set(img, Number(rawCtx.globalAlpha ?? 1));
        };
        rawCtx.createPattern = () => ({});

        renderGardenScene(ctx, {
          width: 1080,
          height: 640,
          season: 'winter',
          dusk: false,
          timeSec: 1.0,
          referenceDate,
          memories: [treeMem],
          selectedMemoryId: null,
          hoveredMemoryId: null,
          hoveredAnchorId: null,
          recentPlantedIds: new Map(),
          recentWateredIds: new Map(),
          nowMs,
          reducedMotion: false,
          backgroundImages: { spring: bgImg, winter: bgImg },
          seasonTransition,
          plantSprites,
        });

        const effectiveSnowAlpha =
          compositeBlits.length > 0
            ? compositeBlits[0].alpha * (mainBlitAlphaByCanvas.get(compositeBlits[0].canvas) ?? 1)
            : 0;
        return {
          issues,
          snowEllipses,
          topEdgeSubtractions,
          linearGradients,
          compositeBlits,
          effectiveSnowAlpha,
        };
      } finally {
        (globalThis as { document?: unknown }).document = prevDocument;
      }
    }

    const midTransitionSnow = captureWinterSnowDusting(1360, {
      fromSeason: 'spring',
      toSeason: 'winter',
      startMs: 1000,
      durationMs: 720,
    });
    const settledWinterSnow = captureWinterSnowDusting(1720, {
      fromSeason: 'spring',
      toSeason: 'winter',
      startMs: 1000,
      durationMs: 720,
    });

    expect(settledWinterSnow.issues).toEqual([]);
    expect(settledWinterSnow.snowEllipses).toHaveLength(0);
    // Derives top-facing foliage edges by subtracting the downward-shifted sprite silhouette
    expect(settledWinterSnow.topEdgeSubtractions.length).toBeGreaterThanOrEqual(1);
    expect(settledWinterSnow.topEdgeSubtractions[0].dy).toBeGreaterThan(1.5);
    expect(settledWinterSnow.topEdgeSubtractions[0].dx).toBe(0);
    // Applies a soft feathered top-to-bottom snow gradient that fades to transparent before trunk bottom
    const snowGrads = settledWinterSnow.linearGradients.filter((g) => g.y1 > g.y0 && g.stops.length >= 2);
    expect(snowGrads.length).toBeGreaterThanOrEqual(1);
    expect(snowGrads[0].stops[snowGrads[0].stops.length - 1].color).toMatch(/,\s*0(?:\.0+)?\s*\)$/);
    // Composites softly (with blur) and scales effective opacity smoothly during spring -> winter crossfade
    expect(settledWinterSnow.compositeBlits.length).toBeGreaterThanOrEqual(1);
    expect(settledWinterSnow.compositeBlits[0].filter).toMatch(/blur\(/);
    expect(midTransitionSnow.effectiveSnowAlpha).toBeGreaterThan(0.05);
    expect(midTransitionSnow.effectiveSnowAlpha).toBeLessThan(settledWinterSnow.effectiveSnowAlpha);
  });

  it('draws a breathing highlight clipped to the clickable plantable green area (excluding sky and pond) on hover, pulses over time, freezes on reducedMotion, and hides when full', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const bgImg = { width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true };
    const metrics = getSceneMetrics(1080, 640);

    function captureGroundHighlight(input: {
      season?: Season;
      hoveredPlantableGround: boolean;
      hoveredGroundPoint?: { x: number; y: number } | null;
      timeSec: number;
      reducedMotion?: boolean;
      memories?: readonly Memory[];
    }) {
      const season = input.season ?? 'spring';
      const { ctx, issues } = createValidatingCanvasMock();
      const rawCtx = ctx as unknown as Record<string, unknown>;
      const evenOddClips: Array<{
        minY: number;
        maxY: number;
        hasPondCutout: boolean;
      }> = [];
      const linearGradAlphaPeaks: number[] = [];
      let pathMinY = Infinity;
      let pathMaxY = -Infinity;
      let pathHasPondEllipse = false;
      let pathHasLargePondOutlineEllipse = false;
      let strokedLargePondEllipses = 0;
      let insideEvenOddHighlight = false;
      const clipStack: boolean[] = [];

      rawCtx.save = () => clipStack.push(insideEvenOddHighlight);
      rawCtx.restore = () => {
        insideEvenOddHighlight = clipStack.pop() ?? false;
      };
      const origBeginPath = rawCtx.beginPath as () => void;
      rawCtx.beginPath = () => {
        pathMinY = Infinity;
        pathMaxY = -Infinity;
        pathHasPondEllipse = false;
        pathHasLargePondOutlineEllipse = false;
        origBeginPath();
      };
      const origMoveTo = rawCtx.moveTo as (x: number, y: number) => void;
      rawCtx.moveTo = (x: number, y: number) => {
        pathMinY = Math.min(pathMinY, y);
        pathMaxY = Math.max(pathMaxY, y);
        origMoveTo(x, y);
      };
      const origLineTo = rawCtx.lineTo as (x: number, y: number) => void;
      rawCtx.lineTo = (x: number, y: number) => {
        pathMinY = Math.min(pathMinY, y);
        pathMaxY = Math.max(pathMaxY, y);
        origLineTo(x, y);
      };
      const origEllipse = rawCtx.ellipse as (
        x: number,
        y: number,
        rx: number,
        ry: number,
        rot: number,
        sa: number,
        ea: number,
      ) => void;
      rawCtx.ellipse = (x: number, y: number, rx: number, ry: number, rot: number, sa: number, ea: number) => {
        if (Math.abs(x - metrics.pond.cx) < 2 && Math.abs(y - metrics.pond.cy) < 2 && Math.abs(rx - metrics.pond.rx) < 2) {
          pathHasPondEllipse = true;
        }
        if (Math.abs(x - metrics.pond.cx) < 3 && Math.abs(y - metrics.pond.cy) < 3 && rx >= metrics.pond.rx) {
          pathHasLargePondOutlineEllipse = true;
        }
        origEllipse(x, y, rx, ry, rot, sa, ea);
      };
      rawCtx.stroke = () => {
        if (pathHasLargePondOutlineEllipse) {
          strokedLargePondEllipses += 1;
        }
      };
      rawCtx.clip = (rule?: string) => {
        if (rule === 'evenodd') {
          insideEvenOddHighlight = true;
          evenOddClips.push({
            minY: pathMinY,
            maxY: pathMaxY,
            hasPondCutout: pathHasPondEllipse,
          });
        }
      };
      rawCtx.createLinearGradient = () => {
        const stops: number[] = [];
        const recordStop = (color: string) => {
          const m = /rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)/i.exec(color);
          if (m) stops.push(Number(m[1]));
        };
        return {
          addColorStop: (_offset: number, color: string) => {
            if (insideEvenOddHighlight) {
              recordStop(color);
              linearGradAlphaPeaks.push(Math.max(0, ...stops));
            }
          },
        };
      };
      rawCtx.drawImage = () => {};

      renderGardenScene(ctx, {
        width: 1080,
        height: 640,
        season,
        dusk: false,
        timeSec: input.timeSec,
        referenceDate,
        memories: input.memories ?? [],
        selectedMemoryId: null,
        hoveredMemoryId: null,
        hoveredAnchorId: input.hoveredPlantableGround ? 'bed-terrace' : null,
        hoveredPlantableGround: input.hoveredPlantableGround,
        hoveredGroundPoint: input.hoveredGroundPoint ?? null,
        recentPlantedIds: new Map(),
        recentWateredIds: new Map(),
        nowMs: Math.round(input.timeSec * 1000),
        reducedMotion: input.reducedMotion ?? false,
        backgroundImages: { [season]: bgImg },
      });

      return {
        issues,
        evenOddClips,
        strokedLargePondEllipses,
        maxHighlightAlpha: linearGradAlphaPeaks.length > 0 ? Math.max(...linearGradAlphaPeaks) : 0,
      };
    }

    // Not hovering plantable green -> zero plantable ground highlight clips
    const idle = captureGroundHighlight({ hoveredPlantableGround: false, timeSec: 0.7 });
    expect(idle.issues).toEqual([]);
    expect(idle.evenOddClips).toHaveLength(0);

    // Hovering plantable green -> clips strictly below horizon (metrics.horizonY * 0.99) with pond cut out
    const peak = captureGroundHighlight({
      hoveredPlantableGround: true,
      hoveredGroundPoint: { x: 320, y: 420 },
      timeSec: 0.7, // sin(2pi * 0.7 / 2.8) = +1 (peak breath)
      reducedMotion: false,
    });
    const trough = captureGroundHighlight({
      hoveredPlantableGround: true,
      hoveredGroundPoint: { x: 320, y: 420 },
      timeSec: 2.1, // sin(2pi * 2.1 / 2.8) = -1 (trough breath)
      reducedMotion: false,
    });
    expect(peak.issues).toEqual([]);
    expect(peak.evenOddClips).toHaveLength(1);
    expect(peak.evenOddClips[0].minY).toBeCloseTo(metrics.horizonY * 0.99, 1);
    expect(peak.evenOddClips[0].maxY).toBeCloseTo(640, 1);
    expect(peak.evenOddClips[0].hasPondCutout).toBe(true);
    expect(peak.maxHighlightAlpha).toBeGreaterThan(trough.maxHighlightAlpha + 0.04);

    // prefers-reduced-motion freezes breathing highlight intensity across time
    const reducedA = captureGroundHighlight({ hoveredPlantableGround: true, timeSec: 0.7, reducedMotion: true });
    const reducedB = captureGroundHighlight({ hoveredPlantableGround: true, timeSec: 2.1, reducedMotion: true });
    expect(reducedA.maxHighlightAlpha).toBeCloseTo(reducedB.maxHighlightAlpha, 4);
    expect(reducedA.maxHighlightAlpha).toBeGreaterThan(0.08);

    // When all 16 anchors are occupied, no plantable highlight is drawn even if flag is passed
    const fullMemories: Memory[] = GARDEN_ANCHORS.map((anchor, idx) => ({
      id: `full-${idx}`,
      gardenId: 'user-garden',
      kind: anchor.zone === 'grove' ? 'milestone' : 'photo',
      titleEn: `Mem ${idx}`,
      titleCn: `记忆 ${idx}`,
      bodyEn: 'body',
      bodyCn: '正文',
      anchorId: anchor.id,
      plantSeed: 100 + idx,
      plantedAt: referenceDate.toISOString(),
      waterings: [],
    }));
    const full = captureGroundHighlight({
      hoveredPlantableGround: true,
      timeSec: 0.7,
      memories: fullMemories,
    });
    expect(full.issues).toEqual([]);
    expect(full.evenOddClips).toHaveLength(0);

    // When only grove spots remain open (all non-grove anchors occupied), pond ellipse MUST NOT be added
    // to the disjoint grove clip (which under evenodd would erroneously highlight pond water)
    const everydayFullMemories: Memory[] = GARDEN_ANCHORS.filter((a) => a.zone !== 'grove').map(
      (anchor, idx) => ({
        id: `everyday-${idx}`,
        gardenId: 'user-garden',
        kind: 'photo',
        titleEn: `Everyday ${idx}`,
        titleCn: `日常 ${idx}`,
        bodyEn: 'body',
        bodyCn: '正文',
        anchorId: anchor.id,
        plantSeed: 200 + idx,
        plantedAt: referenceDate.toISOString(),
        waterings: [],
      }),
    );
    const groveOnly = captureGroundHighlight({
      hoveredPlantableGround: true,
      timeSec: 0.7,
      memories: everydayFullMemories,
    });
    expect(groveOnly.issues).toEqual([]);
    expect(groveOnly.evenOddClips).toHaveLength(1);
    expect(groveOnly.evenOddClips[0].hasPondCutout).toBe(false);

    // Idle across all 4 seasons draws zero plantable highlight clips and zero pond-ellipse strokes
    for (const season of ALL_SEASONS) {
      const idleSeason = captureGroundHighlight({ season, hoveredPlantableGround: false, timeSec: 0.7 });
      expect(idleSeason.issues).toEqual([]);
      expect(idleSeason.evenOddClips, `${season} idle should not draw plantable highlight`).toHaveLength(0);
      expect(idleSeason.strokedLargePondEllipses, `${season} idle must never stroke large ellipse`).toBe(0);
    }

    // Spring & summer retain the pond-shoreline guidance outline on hover; autumn & winter hide it
    expect(
      captureGroundHighlight({ season: 'spring', hoveredPlantableGround: true, timeSec: 0.7 }).strokedLargePondEllipses,
    ).toBe(1);
    expect(
      captureGroundHighlight({ season: 'summer', hoveredPlantableGround: true, timeSec: 0.7 }).strokedLargePondEllipses,
    ).toBe(1);
    for (const season of ['autumn', 'winter'] as const) {
      const hoveredSeason = captureGroundHighlight({
        season,
        hoveredPlantableGround: true,
        hoveredGroundPoint: { x: 320, y: 420 },
        timeSec: 0.7,
      });
      expect(hoveredSeason.issues).toEqual([]);
      expect(hoveredSeason.evenOddClips, `${season} hover still clips plantable wash`).toHaveLength(1);
      expect(
        hoveredSeason.strokedLargePondEllipses,
        `${season} must hide large pond-ellipse guidance outline`,
      ).toBe(0);
    }
  });
});

describe('pre-rendered contour glow cache and transform/opacity-only breathing', () => {
  it('pre-renders silhouette contour glow once per sprite and animates breathing on the main canvas via transform and opacity with zero live drop-shadow filters', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const bgImg = { width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true };
    const plantSprites = createFakePlantSprites();
    const shrubMemA: Memory = {
      id: 'mem-glow-a',
      gardenId: 'user-garden',
      kind: 'photo',
      titleEn: 'Rose Bush A',
      titleCn: '玫瑰甲',
      bodyEn: 'body',
      bodyCn: '正文',
      anchorId: 'bed-terrace',
      plantSeed: 97, // phase = 0 -> sin=+1 at t=0.8s, sin=-1 at t=2.4s (period 3.2s)
      plantedAt: new Date(referenceDate.getTime() - 60 * 86400_000).toISOString(),
      waterings: [],
    };
    const shrubMemB: Memory = {
      ...shrubMemA,
      id: 'mem-glow-b',
      anchorId: 'bed-sunlit',
      plantSeed: 97,
    };

    interface OffscreenRecord {
      canvas: unknown;
      drawOps: Array<{ img: unknown; dx: number; dy: number; op: string; filter: string }>;
      fillStyles: string[];
    }

    const offscreenRecords = new Map<unknown, OffscreenRecord>();
    const prevDocument = globalThis.document;

    try {
      (globalThis as { document?: unknown }).document = {
        createElement: () => {
          const { ctx: oCtx } = createValidatingCanvasMock();
          const rawO = oCtx as unknown as Record<string, unknown>;
          let cw = 0;
          let ch = 0;
          const record: OffscreenRecord = { canvas: null, drawOps: [], fillStyles: [] };
          rawO.filter = 'none';
          rawO.globalCompositeOperation = 'source-over';
          rawO.clearRect = () => undefined;
          const oStack: Array<{ alpha: number; filter: string; op: string }> = [];
          const origSave = rawO.save as () => void;
          const origRestore = rawO.restore as () => void;
          rawO.save = () => {
            oStack.push({
              alpha: Number(rawO.globalAlpha ?? 1),
              filter: String(rawO.filter ?? 'none'),
              op: String(rawO.globalCompositeOperation ?? 'source-over'),
            });
            origSave();
          };
          rawO.restore = () => {
            const prev = oStack.pop();
            if (prev) {
              rawO.globalAlpha = prev.alpha;
              rawO.filter = prev.filter;
              rawO.globalCompositeOperation = prev.op;
            }
            origRestore();
          };
          const origFillRect = rawO.fillRect as (x: number, y: number, w: number, h: number) => void;
          rawO.fillRect = (x: number, y: number, w: number, h: number) => {
            if (typeof rawO.fillStyle === 'string') {
              record.fillStyles.push(rawO.fillStyle);
            }
            origFillRect(x, y, w, h);
          };
          rawO.drawImage = (img: unknown, dx = 0, dy = 0) => {
            record.drawOps.push({
              img,
              dx,
              dy,
              op: String(rawO.globalCompositeOperation ?? 'source-over'),
              filter: String(rawO.filter ?? 'none'),
            });
          };
          const canvas = {
            get width() {
              return cw;
            },
            set width(v: number) {
              cw = v;
            },
            get height() {
              return ch;
            },
            set height(v: number) {
              ch = v;
            },
            getContext: () => oCtx,
          };
          record.canvas = canvas;
          offscreenRecords.set(canvas, record);
          return canvas;
        },
      };

      function renderFrame(input: {
        memories: readonly Memory[];
        timeSec: number;
        hoveredMemoryId?: string | null;
        selectedMemoryId?: string | null;
        reducedMotion?: boolean;
      }) {
        const { ctx, issues } = createValidatingCanvasMock();
        const rawCtx = ctx as unknown as Record<string, unknown>;
        const mainDraws: Array<{
          img: unknown;
          dx: number;
          dy: number;
          dw: number;
          dh: number;
          alpha: number;
          scaleX: number;
          scaleY: number;
          filter: string;
        }> = [];
        let sx = 1;
        let sy = 1;
        const stack: Array<{ sx: number; sy: number; alpha: number; filter: string }> = [];

        rawCtx.filter = 'none';
        rawCtx.globalAlpha = 1;
        rawCtx.createPattern = () => ({});
        rawCtx.save = () => {
          stack.push({
            sx,
            sy,
            alpha: Number(rawCtx.globalAlpha ?? 1),
            filter: String(rawCtx.filter ?? 'none'),
          });
        };
        rawCtx.restore = () => {
          const prev = stack.pop();
          if (prev) {
            sx = prev.sx;
            sy = prev.sy;
            rawCtx.globalAlpha = prev.alpha;
            rawCtx.filter = prev.filter;
          }
        };
        const origScale = rawCtx.scale as (x: number, y: number) => void;
        rawCtx.scale = (x: number, y: number) => {
          origScale(x, y);
          sx *= x;
          sy *= y;
        };
        rawCtx.drawImage = (img: unknown, dx = 0, dy = 0, dw = 0, dh = 0) => {
          mainDraws.push({
            img,
            dx,
            dy,
            dw,
            dh,
            alpha: Number(rawCtx.globalAlpha ?? 1),
            scaleX: sx,
            scaleY: sy,
            filter: String(rawCtx.filter ?? 'none'),
          });
        };

        renderGardenScene(ctx, {
          width: 1080,
          height: 640,
          season: 'spring',
          dusk: false,
          timeSec: input.timeSec,
          referenceDate,
          memories: input.memories,
          selectedMemoryId: input.selectedMemoryId ?? null,
          hoveredMemoryId: input.hoveredMemoryId ?? null,
          hoveredAnchorId: null,
          recentPlantedIds: new Map(),
          recentWateredIds: new Map(),
          nowMs: Math.round(input.timeSec * 1000),
          reducedMotion: input.reducedMotion ?? false,
          backgroundImages: { spring: bgImg },
          plantSprites,
        });

        const offscreenDraws = mainDraws.filter((d) => offscreenRecords.has(d.img));
        return { issues, mainDraws, offscreenDraws, finalFilter: String(rawCtx.filter ?? 'none') };
      }

      // Frame 1: two plants sharing the same shrub-mature sprite at breathing peak (t=0.8s)
      const peakFrame = renderFrame({ memories: [shrubMemA, shrubMemB], timeSec: 0.8 });
      expect(peakFrame.issues).toEqual([]);
      expect(peakFrame.finalFilter).toBe('none');

      // Zero live drop-shadow filters on the main canvas
      const mainFiltersUsed = peakFrame.mainDraws.filter((d) => d.filter !== 'none');
      expect(mainFiltersUsed, 'main canvas must not apply live drop-shadow filters per frame').toHaveLength(0);

      // Each plant draws a pre-rendered glow layer + sprite layer (at least 2 offscreen blits per plant)
      expect(peakFrame.offscreenDraws.length).toBeGreaterThanOrEqual(4);
      const glowBlitA = peakFrame.offscreenDraws[0];
      const glowBlitB = peakFrame.offscreenDraws[2];
      // Both plants sharing shrub-mature reuse the exact same cached pre-rendered glow canvas
      expect(glowBlitA.img).toBe(glowBlitB.img);

      const canvasesAfterFrame1 = offscreenRecords.size;

      // Frame 2: breathing trough (t=2.4s) reuses the cached glow canvas (zero new glow canvases created)
      const troughFrame = renderFrame({ memories: [shrubMemA], timeSec: 2.4 });
      expect(offscreenRecords.size).toBe(canvasesAfterFrame1);
      expect(troughFrame.mainDraws.filter((d) => d.filter !== 'none')).toHaveLength(0);

      const troughGlow = troughFrame.offscreenDraws[0];
      expect(troughGlow.img).toBe(glowBlitA.img);
      // Breathing animates via opacity & transform scale only
      expect(glowBlitA.alpha).toBeGreaterThan(troughGlow.alpha + 0.08);
      expect(glowBlitA.scaleX).toBeGreaterThan(troughGlow.scaleX);
      expect(glowBlitA.scaleY).toBeGreaterThan(troughGlow.scaleY);

      // prefers-reduced-motion freezes both opacity and scale across time
      const reducedA = renderFrame({ memories: [shrubMemA], timeSec: 0.8, reducedMotion: true });
      const reducedB = renderFrame({ memories: [shrubMemA], timeSec: 2.4, reducedMotion: true });
      expect(reducedA.offscreenDraws[0].alpha).toBeCloseTo(reducedB.offscreenDraws[0].alpha, 5);
      expect(reducedA.offscreenDraws[0].scaleX).toBeCloseTo(reducedB.offscreenDraws[0].scaleX, 5);

      // Hover & selection strengthen glow opacity and scale over rest
      const rest = renderFrame({ memories: [shrubMemA], timeSec: 0, reducedMotion: true });
      const hovered = renderFrame({
        memories: [shrubMemA],
        timeSec: 0,
        hoveredMemoryId: shrubMemA.id,
        reducedMotion: true,
      });
      const selected = renderFrame({
        memories: [shrubMemA],
        timeSec: 0,
        selectedMemoryId: shrubMemA.id,
        reducedMotion: true,
      });
      expect(hovered.offscreenDraws[0].alpha).toBeGreaterThan(rest.offscreenDraws[0].alpha);
      expect(hovered.offscreenDraws[0].scaleX).toBeGreaterThan(rest.offscreenDraws[0].scaleX);
      expect(selected.offscreenDraws[0].alpha).toBeGreaterThan(hovered.offscreenDraws[0].alpha);
      expect(selected.offscreenDraws[0].scaleX).toBeGreaterThanOrEqual(hovered.offscreenDraws[0].scaleX);
    } finally {
      (globalThis as { document?: unknown }).document = prevDocument;
    }
  });

  it('caches seasonally filtered and winter-snow-dusted sprites per (sprite, season) and crossfades via opacity with zero per-frame filter re-runs', () => {
    const referenceDate = new Date('2026-12-15T12:00:00Z');
    const bgImg = { width: 1600, height: 900, naturalWidth: 1600, naturalHeight: 900, complete: true };
    const plantSprites = createFakePlantSprites();
    const treeA: Memory = {
      id: 'mem-cache-tree-a',
      gardenId: 'user-garden',
      kind: 'milestone',
      titleEn: 'Oak A',
      titleCn: '橡树甲',
      bodyEn: 'body',
      bodyCn: '正文',
      anchorId: 'grove-heart',
      plantSeed: 101,
      plantedAt: new Date(referenceDate.getTime() - 200 * 86400_000).toISOString(),
      waterings: [],
    };
    const treeB: Memory = {
      ...treeA,
      id: 'mem-cache-tree-b',
      anchorId: 'grove-west',
      plantSeed: 202,
    };

    let offscreenFilterDraws = 0;
    let offscreenCanvasResizes = 0;
    let offscreenCreatedCount = 0;
    const offscreenCanvases = new Set<unknown>();
    const prevDocument = globalThis.document;

    try {
      (globalThis as { document?: unknown }).document = {
        createElement: () => {
          offscreenCreatedCount += 1;
          const { ctx: oCtx } = createValidatingCanvasMock();
          const rawO = oCtx as unknown as Record<string, unknown>;
          let cw = 0;
          let ch = 0;
          let initialized = false;
          rawO.filter = 'none';
          rawO.globalCompositeOperation = 'source-over';
          rawO.clearRect = () => undefined;
          const oStack: Array<{ alpha: number; filter: string; op: string }> = [];
          const origSave = rawO.save as () => void;
          const origRestore = rawO.restore as () => void;
          rawO.save = () => {
            oStack.push({
              alpha: Number(rawO.globalAlpha ?? 1),
              filter: String(rawO.filter ?? 'none'),
              op: String(rawO.globalCompositeOperation ?? 'source-over'),
            });
            origSave();
          };
          rawO.restore = () => {
            const prev = oStack.pop();
            if (prev) {
              rawO.globalAlpha = prev.alpha;
              rawO.filter = prev.filter;
              rawO.globalCompositeOperation = prev.op;
            }
            origRestore();
          };
          rawO.drawImage = () => {
            if (String(rawO.filter ?? 'none') !== 'none') {
              offscreenFilterDraws += 1;
            }
          };
          const canvas = {
            get width() {
              return cw;
            },
            set width(v: number) {
              if (initialized && cw !== v) offscreenCanvasResizes += 1;
              cw = v;
              if (cw > 0 && ch > 0) initialized = true;
            },
            get height() {
              return ch;
            },
            set height(v: number) {
              if (initialized && ch !== v) offscreenCanvasResizes += 1;
              ch = v;
              if (cw > 0 && ch > 0) initialized = true;
            },
            getContext: () => oCtx,
          };
          offscreenCanvases.add(canvas);
          return canvas;
        },
      };

      function drawFrame(input: {
        season: Season;
        memories: readonly Memory[];
        nowMs: number;
        seasonTransition?: { fromSeason: Season; toSeason: Season; startMs: number; durationMs?: number };
        reducedMotion?: boolean;
      }) {
        const { ctx, issues } = createValidatingCanvasMock();
        const rawCtx = ctx as unknown as Record<string, unknown>;
        const mainOffscreenDraws: Array<{ img: unknown; alpha: number; filter: string }> = [];
        const stack: Array<{ alpha: number; filter: string }> = [];
        rawCtx.filter = 'none';
        rawCtx.globalAlpha = 1;
        rawCtx.createPattern = () => ({});
        rawCtx.save = () => {
          stack.push({ alpha: Number(rawCtx.globalAlpha ?? 1), filter: String(rawCtx.filter ?? 'none') });
        };
        rawCtx.restore = () => {
          const prev = stack.pop();
          if (prev) {
            rawCtx.globalAlpha = prev.alpha;
            rawCtx.filter = prev.filter;
          }
        };
        rawCtx.drawImage = (img: unknown) => {
          if (offscreenCanvases.has(img)) {
            mainOffscreenDraws.push({
              img,
              alpha: Number(rawCtx.globalAlpha ?? 1),
              filter: String(rawCtx.filter ?? 'none'),
            });
          }
        };

        renderGardenScene(ctx, {
          width: 1080,
          height: 640,
          season: input.season,
          dusk: false,
          timeSec: input.nowMs / 1000,
          referenceDate,
          memories: input.memories,
          selectedMemoryId: null,
          hoveredMemoryId: null,
          hoveredAnchorId: null,
          recentPlantedIds: new Map(),
          recentWateredIds: new Map(),
          nowMs: input.nowMs,
          reducedMotion: input.reducedMotion ?? false,
          backgroundImages: { spring: bgImg, summer: bgImg, autumn: bgImg, winter: bgImg },
          seasonTransition: input.seasonTransition,
          plantSprites,
        });

        return { issues, mainOffscreenDraws };
      }

      // Frame 1: two trees sharing tree-flourishing in winter -> bakes glow + winter sprite ONCE
      const winterF1 = drawFrame({ season: 'winter', memories: [treeA, treeB], nowMs: 1000 });
      expect(winterF1.issues).toEqual([]);
      const filtersAfterWinter1 = offscreenFilterDraws;
      const createdAfterWinter1 = offscreenCreatedCount;
      const resizesAfterWinter1 = offscreenCanvasResizes;

      // Frame 2: steady-state winter -> ZERO offscreen filter draws, ZERO new canvases, ZERO canvas resizes
      const winterF2 = drawFrame({ season: 'winter', memories: [treeA, treeB], nowMs: 1016 });
      expect(winterF2.issues).toEqual([]);
      expect(offscreenFilterDraws, 'steady-state frame must not re-run seasonal/snow filters').toBe(
        filtersAfterWinter1,
      );
      expect(offscreenCreatedCount).toBe(createdAfterWinter1);
      expect(offscreenCanvasResizes, 'must not resize shared scratch canvases per plant/frame').toBe(
        resizesAfterWinter1,
      );

      // Switch to autumn -> bakes autumn sprite once; switching back to winter hits cache (zero filter draws)
      drawFrame({ season: 'autumn', memories: [treeA, treeB], nowMs: 2000 });
      const filtersAfterAutumn = offscreenFilterDraws;
      expect(filtersAfterAutumn).toBeGreaterThan(filtersAfterWinter1);

      drawFrame({ season: 'winter', memories: [treeA, treeB], nowMs: 3000 });
      expect(offscreenFilterDraws, 'returning to cached winter must incur zero filter draws').toBe(
        filtersAfterAutumn,
      );

      // Active crossfade spring -> winter at two mid-transition timestamps:
      // bakes spring once, then second transition frame runs ZERO filter draws and blends via opacity
      const mid1 = drawFrame({
        season: 'winter',
        memories: [treeA],
        nowMs: 4240,
        seasonTransition: { fromSeason: 'spring', toSeason: 'winter', startMs: 4000, durationMs: 720 },
      });
      const filtersAfterMid1 = offscreenFilterDraws;
      const mid2 = drawFrame({
        season: 'winter',
        memories: [treeA],
        nowMs: 4480,
        seasonTransition: { fromSeason: 'spring', toSeason: 'winter', startMs: 4000, durationMs: 720 },
      });
      expect(offscreenFilterDraws, 'subsequent crossfade frames must reuse cached seasonal sprites').toBe(
        filtersAfterMid1,
      );
      expect(mid1.mainOffscreenDraws.every((d) => d.filter === 'none')).toBe(true);
      expect(mid2.mainOffscreenDraws.every((d) => d.filter === 'none')).toBe(true);
      // 1 glow blit + 2 seasonal sprite blits (fromSeason base + toSeason overlay with growing alpha)
      expect(mid1.mainOffscreenDraws.length).toBe(3);
      expect(mid2.mainOffscreenDraws.length).toBe(3);
      expect(mid2.mainOffscreenDraws[2].alpha).toBeGreaterThan(mid1.mainOffscreenDraws[2].alpha);

      // Reduced motion snaps straight to destination season (1 glow + 1 sprite blit)
      const reducedSnap = drawFrame({
        season: 'winter',
        memories: [treeA],
        nowMs: 4240,
        seasonTransition: { fromSeason: 'spring', toSeason: 'winter', startMs: 4000, durationMs: 720 },
        reducedMotion: true,
      });
      expect(reducedSnap.mainOffscreenDraws.length).toBe(2);
    } finally {
      (globalThis as { document?: unknown }).document = prevDocument;
    }
  });
});
