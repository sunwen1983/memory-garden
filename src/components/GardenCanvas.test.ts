import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GARDEN_ANCHORS, findAnchor } from '../lib/garden';
import { getEastGardenBeaconPosition, getSceneMetrics, type PlantHitBox } from '../lib/plantRenderer';
import { createDemoSeedMemories } from '../lib/seed';
import { LocalCaptionService, LocalMediaStore } from '../lib/storage';
import {
  GardenCanvas,
  resolveGardenCanvasClick,
  resolveStoneRingActivation,
} from './GardenCanvas';
import { PlantMemoryModal } from './PlantMemoryModal';

describe('GardenCanvas stone rings', () => {
  const referenceDate = new Date('2026-12-15T12:00:00Z');

  it('renders a keyboard-focusable button for every unoccupied stone ring with Plant here / 种在这里 labels', () => {
    const emptyEnHtml = renderToStaticMarkup(
      createElement(GardenCanvas, {
        memories: [],
        season: 'spring',
        dusk: false,
        referenceDate,
        locale: 'en',
        selectedMemoryId: null,
        recentPlantedIds: new Map(),
        recentWateredIds: new Map(),
        onSelectMemory: () => {},
        onSelectEmptyAnchor: () => {},
      }),
    );

    // Reachability: every one of the 16 anchors renders a real focusable button when empty
    for (const anchor of GARDEN_ANCHORS) {
      expect(
        emptyEnHtml,
        `expected focusable stone ring button for ${anchor.id}`,
      ).toContain(`data-anchor-id="${anchor.id}"`);
      expect(emptyEnHtml).toContain(`aria-label="${anchor.labelEn} — Plant here"`);
    }

    // With 9 seed memories, only the 7 unoccupied anchors render stone ring buttons
    const seeds = createDemoSeedMemories(referenceDate);
    const occupied = new Set(seeds.map((m) => m.anchorId));
    const seededZhHtml = renderToStaticMarkup(
      createElement(GardenCanvas, {
        memories: seeds,
        season: 'spring',
        dusk: false,
        referenceDate,
        locale: 'zh',
        selectedMemoryId: null,
        recentPlantedIds: new Map(),
        recentWateredIds: new Map(),
        onSelectMemory: () => {},
        onSelectEmptyAnchor: () => {},
      }),
    );

    for (const anchor of GARDEN_ANCHORS) {
      if (occupied.has(anchor.id)) {
        expect(seededZhHtml).not.toContain(`data-anchor-id="${anchor.id}"`);
      } else {
        expect(seededZhHtml).toContain(`data-anchor-id="${anchor.id}"`);
        expect(seededZhHtml).toContain(`aria-label="${anchor.labelCn} — 种在这里"`);
      }
    }
  });
});

describe('resolveGardenCanvasClick', () => {
  const width = 1080;
  const height = 640;
  const metrics = getSceneMetrics(width, height);

  it('opens existing plant detail when clicking a plant, and targets nearest empty anchor when clicking green/bed areas', () => {
    const bedSunlit = findAnchor('bed-sunlit')!;
    const sunlitPt = metrics.projectPoint(bedSunlit.x, bedSunlit.y);
    const hitBoxes: PlantHitBox[] = [
      { memoryId: 'mem-apricot', x: sunlitPt.x, y: sunlitPt.y, radius: 36 },
    ];
    const occupied = new Set<string>(['bed-sunlit']);

    // Existing plant click -> memory detail (takes priority over ground click)
    expect(
      resolveGardenCanvasClick({
        x: sunlitPt.x + 8,
        y: sunlitPt.y - 6,
        width,
        height,
        hitBoxes,
        occupiedAnchorIds: occupied,
      }),
    ).toEqual({ kind: 'memory', memoryId: 'mem-apricot' });

    // Click on green bed area away from any stone ring -> nearest empty non-grove anchor
    const openBedPt = metrics.projectPoint(0.24, 0.64);
    expect(
      resolveGardenCanvasClick({
        x: openBedPt.x,
        y: openBedPt.y,
        width,
        height,
        hitBoxes,
        occupiedAnchorIds: occupied,
      }),
    ).toEqual({ kind: 'anchor', anchor: findAnchor('bed-terrace') });

    // Sky click -> null
    expect(
      resolveGardenCanvasClick({
        x: 300,
        y: 60,
        width,
        height,
        hitBoxes,
        occupiedAnchorIds: occupied,
      }),
    ).toBeNull();

    // Pointer click on a stone ring overlapped by an existing plant yields to plant detail;
    // keyboard activation (pointerCoords: null) always selects the stone ring anchor
    const nearbyAnchor = findAnchor('bed-terrace')!;
    expect(
      resolveStoneRingActivation({
        anchor: nearbyAnchor,
        pointerCoords: { x: sunlitPt.x + 4, y: sunlitPt.y + 4 },
        hitBoxes,
      }),
    ).toEqual({ kind: 'memory', memoryId: 'mem-apricot' });
    expect(
      resolveStoneRingActivation({
        anchor: nearbyAnchor,
        pointerCoords: null,
        hitBoxes,
      }),
    ).toEqual({ kind: 'anchor', anchor: nearbyAnchor });
  });

  it('pre-selects the exact targeted anchor and zone-matching kind in PlantMemoryModal', () => {
    const mediaStore = new LocalMediaStore(null);
    const captionService = new LocalCaptionService();
    const groveBend = findAnchor('grove-bend')!;

    const html = renderToStaticMarkup(
      createElement(PlantMemoryModal, {
        open: true,
        initialAnchor: groveBend,
        occupiedAnchorIds: new Set(['grove-west', 'grove-heart']),
        locale: 'en',
        mediaStore,
        captionService,
        onClose: () => {},
        onPlant: async () => {},
      }),
    );

    // Must select milestone kind and pre-select the exact targeted grove-bend option
    expect(html).toContain('value="grove-bend" selected=""');
    expect(html).not.toContain('value="bed-meadow"');
  });
});

describe('GardenCanvas far light "+" east garden button', () => {
  const referenceDate = new Date('2026-12-15T12:00:00Z');

  it('positions the far light "+" button on the east side inside viewport bounds and clear of all 16 anchors', () => {
    for (const vp of [
      { width: 1080, height: 640 },
      { width: 375, height: 580 },
    ]) {
      const metrics = getSceneMetrics(vp.width, vp.height);
      const pos = getEastGardenBeaconPosition(metrics);

      expect(pos.x).toBeGreaterThan(vp.width * 0.78);
      expect(pos.x).toBeLessThan(vp.width - 20);
      expect(pos.y).toBeGreaterThan(vp.height * 0.3);
      expect(pos.y).toBeLessThan(vp.height * 0.65);

      for (const anchor of GARDEN_ANCHORS) {
        const pt = metrics.projectPoint(anchor.x, anchor.y);
        expect(
          Math.hypot(pos.x - pt.x, pos.y - pt.y),
          `east garden beacon should stay clear of ${anchor.id} at ${vp.width}x${vp.height}`,
        ).toBeGreaterThanOrEqual(44);
      }
    }
  });

  it('renders a real focusable "+" button with bilingual accessible labels in GardenCanvas', () => {
    const enHtml = renderToStaticMarkup(
      createElement(GardenCanvas, {
        memories: [],
        season: 'spring',
        dusk: false,
        referenceDate,
        locale: 'en',
        selectedMemoryId: null,
        recentPlantedIds: new Map(),
        recentWateredIds: new Map(),
        onSelectMemory: () => {},
        onSelectEmptyAnchor: () => {},
        onOpenEastGarden: () => {},
      }),
    );
    expect(enHtml).toContain('class="east-garden-beacon');
    expect(enHtml).toContain('aria-label="East Garden — Expansion coming soon"');
    expect(enHtml).toContain('>+</button>');

    const zhHtml = renderToStaticMarkup(
      createElement(GardenCanvas, {
        memories: [],
        season: 'spring',
        dusk: false,
        referenceDate,
        locale: 'zh',
        selectedMemoryId: null,
        recentPlantedIds: new Map(),
        recentWateredIds: new Map(),
        onSelectMemory: () => {},
        onSelectEmptyAnchor: () => {},
        onOpenEastGarden: () => {},
      }),
    );
    expect(zhHtml).toContain('aria-label="东园扩展 — 即将开放"');
  });
});
