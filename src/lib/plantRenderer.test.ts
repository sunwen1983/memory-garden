import { describe, expect, it } from 'vitest';
import type { Season } from '../types';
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
        ...style.blossomPalette,
      ]) {
        expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
        expect(
          hexSaturation(hex),
          `${season} plant color ${hex} should stay muted and watercolor-harmonized`,
        ).toBeLessThanOrEqual(0.58);
      }
    }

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
