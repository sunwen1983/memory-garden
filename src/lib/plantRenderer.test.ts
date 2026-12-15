import { describe, expect, it } from 'vitest';
import type { Season } from '../types';
import { GARDEN_ANCHORS, isInsidePond } from './garden';
import {
  buildBrokenCanopyPlan,
  buildWatercolorCloudWashPlan,
  generatePaperSubstrateField,
  getGardenDecorationLayout,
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
