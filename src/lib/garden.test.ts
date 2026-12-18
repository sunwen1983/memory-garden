import { describe, expect, it } from 'vitest';
import {
  ALL_GARDEN_ANCHORS,
  EAST_GARDEN_ANCHORS,
  EAST_POND_GEOMETRY,
  GARDEN_ANCHORS,
  POND_GEOMETRY,
  anchorsForKind,
  anchorsForSection,
  createSeededRng,
  defaultDemoSeason,
  findAnchor,
  formatBilingualDate,
  getSectionCounts,
  growthProgress,
  growthStage,
  isAnniversaryBloom,
  isInsidePond,
  isWestGardenFull,
  seasonFromDate,
} from './garden';

describe('seasonFromDate', () => {
  it('maps meteorological northern-hemisphere boundary dates to seasons', () => {
    // Meteorological seasons:
    // Spring: Mar 1 - May 31, Summer: Jun 1 - Aug 31,
    // Autumn: Sep 1 - Nov 30, Winter: Dec 1 - Feb 28/29
    expect(seasonFromDate(new Date('2026-02-28T12:00:00Z'), 'north')).toBe('winter');
    expect(seasonFromDate(new Date('2026-03-01T12:00:00Z'), 'north')).toBe('spring');
    expect(seasonFromDate(new Date('2026-05-31T12:00:00Z'), 'north')).toBe('spring');
    expect(seasonFromDate(new Date('2026-06-01T12:00:00Z'), 'north')).toBe('summer');
    expect(seasonFromDate(new Date('2026-08-31T12:00:00Z'), 'north')).toBe('summer');
    expect(seasonFromDate(new Date('2026-09-01T12:00:00Z'), 'north')).toBe('autumn');
    expect(seasonFromDate(new Date('2026-11-30T12:00:00Z'), 'north')).toBe('autumn');
    expect(seasonFromDate(new Date('2026-12-01T12:00:00Z'), 'north')).toBe('winter');
  });

  it('inverts seasons for the southern hemisphere', () => {
    expect(seasonFromDate(new Date('2026-03-15T12:00:00Z'), 'south')).toBe('autumn');
    expect(seasonFromDate(new Date('2026-07-15T12:00:00Z'), 'south')).toBe('winter');
    expect(seasonFromDate(new Date('2026-10-15T12:00:00Z'), 'south')).toBe('spring');
    expect(seasonFromDate(new Date('2026-01-15T12:00:00Z'), 'south')).toBe('summer');
  });
});

describe('defaultDemoSeason', () => {
  it('always opens the demo garden on spring regardless of date', () => {
    expect(defaultDemoSeason()).toBe('spring');
  });
});

describe('growthStage', () => {
  const now = new Date('2026-12-15T12:00:00Z');

  it('progresses from sprout (0) through evergreen (4) with age and caps at 4', () => {
    expect(growthStage(new Date('2026-12-15T12:00:00Z'), 0, now)).toBe(0); // 0 days
    expect(growthStage(new Date('2026-12-09T12:00:00Z'), 0, now)).toBe(0); // 6 days
    expect(growthStage(new Date('2026-12-08T12:00:00Z'), 0, now)).toBe(1); // 7 days
    expect(growthStage(new Date('2026-11-15T12:00:00Z'), 0, now)).toBe(2); // 30 days
    expect(growthStage(new Date('2026-08-17T12:00:00Z'), 0, now)).toBe(3); // 120 days
    expect(growthStage(new Date('2025-12-15T12:00:00Z'), 0, now)).toBe(4); // 365 days
    expect(growthStage(new Date('2018-01-01T12:00:00Z'), 50, now)).toBe(4); // capped
  });

  it('accelerates growth when watered and handles future planted dates safely', () => {
    // Planted today (0 days): 1 watering advances sprout -> seedling
    expect(growthStage(now, 1, now)).toBe(1);
    // 3 waterings advances sprout -> blooming
    expect(growthStage(now, 3, now)).toBe(2);
    // Future planted date clamps to stage 0 when unwatered
    expect(growthStage(new Date('2027-01-01T00:00:00Z'), 0, now)).toBe(0);
  });
});

describe('growthProgress', () => {
  const now = new Date('2026-12-15T12:00:00Z');

  it('reports days grown, current stage, days to next stage, and +14d watering bonus across all 5 stages', () => {
    // Stage 0 (Sprout): 3 days old, 0 waterings -> 4 days until Seedling (7)
    expect(growthProgress('2026-12-12T12:00:00Z', 0, now)).toEqual({
      ageDays: 3,
      wateringBonusDays: 0,
      effectiveDays: 3,
      stage: 0,
      nextStage: 1,
      daysToNextStage: 4,
      stageProgress: 3 / 7,
      daysPerWatering: 14,
    });

    // Stage 1 (Seedling): 14 days old + 1 watering (+14d) = 28 effective days -> 2 days until Blooming (30)
    expect(growthProgress('2026-12-01T12:00:00Z', 1, now)).toEqual({
      ageDays: 14,
      wateringBonusDays: 14,
      effectiveDays: 28,
      stage: 1,
      nextStage: 2,
      daysToNextStage: 2,
      stageProgress: (28 - 7) / (30 - 7),
      daysPerWatering: 14,
    });

    // Stage 2 (Blooming): 55 days old, 0 waterings -> 65 days until Mature (120)
    expect(growthProgress('2026-10-21T12:00:00Z', 0, now)).toEqual({
      ageDays: 55,
      wateringBonusDays: 0,
      effectiveDays: 55,
      stage: 2,
      nextStage: 3,
      daysToNextStage: 65,
      stageProgress: (55 - 30) / (120 - 30),
      daysPerWatering: 14,
    });

    // Stage 3 (Mature): 200 days old, 0 waterings -> 165 days until Evergreen (365)
    expect(growthProgress('2026-05-29T12:00:00Z', 0, now)).toEqual({
      ageDays: 200,
      wateringBonusDays: 0,
      effectiveDays: 200,
      stage: 3,
      nextStage: 4,
      daysToNextStage: 165,
      stageProgress: (200 - 120) / (365 - 120),
      daysPerWatering: 14,
    });

    // Stage 4 (Evergreen): 400 days old, 2 waterings -> capped, no next stage
    expect(growthProgress('2025-11-10T12:00:00Z', 2, now)).toEqual({
      ageDays: 400,
      wateringBonusDays: 28,
      effectiveDays: 428,
      stage: 4,
      nextStage: null,
      daysToNextStage: 0,
      stageProgress: 1,
      daysPerWatering: 14,
    });

    // Fractional day right before threshold never reports 0 days remaining
    const almostSeedling = new Date(now.getTime() - 6.8 * 24 * 60 * 60 * 1000);
    const almostResult = growthProgress(almostSeedling, 0, now);
    expect(almostResult.stage).toBe(0);
    expect(almostResult.ageDays).toBe(6);
    expect(almostResult.daysToNextStage).toBe(1);

    // Future planted date clamps safely to 0 days grown and 7 days to Seedling
    expect(growthProgress('2027-01-01T12:00:00Z', 0, now)).toEqual({
      ageDays: 0,
      wateringBonusDays: 0,
      effectiveDays: 0,
      stage: 0,
      nextStage: 1,
      daysToNextStage: 7,
      stageProgress: 0,
      daysPerWatering: 14,
    });
  });
});

describe('isAnniversaryBloom', () => {
  it('returns true within +/-7 days of a yearly anniversary, and false in year zero or outside the window', () => {
    const winterMemory = { plantedAt: '2024-12-15T10:00:00Z' };
    expect(isAnniversaryBloom(winterMemory, new Date('2024-12-15T12:00:00Z'))).toBe(false);
    expect(isAnniversaryBloom(winterMemory, new Date('2025-12-15T12:00:00Z'))).toBe(true);
    expect(isAnniversaryBloom(winterMemory, new Date('2026-12-22T12:00:00Z'))).toBe(true);
    expect(isAnniversaryBloom(winterMemory, new Date('2026-12-08T12:00:00Z'))).toBe(true);
    expect(isAnniversaryBloom(winterMemory, new Date('2026-12-23T12:00:00Z'))).toBe(false);
    expect(isAnniversaryBloom(winterMemory, new Date('2026-06-15T12:00:00Z'))).toBe(false);
  });

  it('handles year-boundary anniversary windows (late December / early January)', () => {
    const newYearsEveMemory = { plantedAt: '2024-12-30T10:00:00Z' };
    expect(isAnniversaryBloom(newYearsEveMemory, new Date('2026-01-03T12:00:00Z'))).toBe(true);
    expect(isAnniversaryBloom(newYearsEveMemory, new Date('2026-01-12T12:00:00Z'))).toBe(false);
  });
});

describe('createSeededRng', () => {
  it('produces identical bounded [0, 1) sequences for the same seed and differs across seeds', () => {
    const rngA1 = createSeededRng(4207);
    const rngA2 = createSeededRng(4207);
    const rngB = createSeededRng(9911);

    const seqA1 = Array.from({ length: 8 }, () => rngA1());
    const seqA2 = Array.from({ length: 8 }, () => rngA2());
    const seqB = Array.from({ length: 8 }, () => rngB());

    expect(seqA1).toEqual(seqA2);
    expect(seqA1).not.toEqual(seqB);
    for (const value of [...seqA1, ...seqB]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe('formatBilingualDate', () => {
  it('formats EN, CN, and bilingual dates matching the design brief', () => {
    const date = new Date('2026-12-15T12:00:00Z');
    expect(formatBilingualDate(date, 'en')).toBe('Dec 15, 2026');
    expect(formatBilingualDate(date, 'zh')).toBe('2026年12月15日');
    expect(formatBilingualDate(date, 'bilingual')).toBe('2026年12月15日 · Dec 15, 2026');
  });
});

describe('GARDEN_ANCHORS and anchorsForKind', () => {
  it('places milestone trees in the grove and keeps non-milestone memories outside the grove', () => {
    const zones = new Set(GARDEN_ANCHORS.map((a) => a.zone));
    expect(zones).toEqual(new Set(['path', 'bed', 'grove', 'pond']));

    const milestoneAnchors = anchorsForKind('milestone');
    expect(milestoneAnchors.length).toBeGreaterThan(0);
    expect(milestoneAnchors.every((a) => a.zone === 'grove')).toBe(true);

    for (const kind of ['photo', 'voice', 'note'] as const) {
      const anchors = anchorsForKind(kind);
      expect(anchors.length).toBeGreaterThan(0);
      expect(anchors.some((a) => a.zone === 'grove')).toBe(false);
    }
  });

  it('keeps every garden anchor on dry ground outside the pond water and shoreline', () => {
    expect(isInsidePond(POND_GEOMETRY.cx, POND_GEOMETRY.cy)).toBe(true);
    expect(isInsidePond(0.2, 0.6)).toBe(false);

    for (const anchor of GARDEN_ANCHORS) {
      expect(isInsidePond(anchor.x, anchor.y, 1.06), `anchor ${anchor.id} should sit outside pond`).toBe(
        false,
      );
      if (anchor.zone === 'pond') {
        expect(isInsidePond(anchor.x, anchor.y, 2.0), `pond anchor ${anchor.id} should remain near pond bank`).toBe(
          true,
        );
      }
    }
  });

  it('keeps all 16 anchors clear of the left cottage footprint and well-spaced on the watercolor backgrounds', () => {
    // Across all 4 watercolor seasonal backgrounds, the left stone cottage occupies x <= 0.39, y <= 0.61
    for (const anchor of GARDEN_ANCHORS) {
      const insideCottage = anchor.x <= 0.39 && anchor.y <= 0.61;
      expect(
        insideCottage,
        `anchor ${anchor.id} (${anchor.x}, ${anchor.y}) overlaps the left cottage on the seasonal backgrounds`,
      ).toBe(false);
    }

    // Pond center aligns with the lower-right painted pond (y >= 0.83)
    expect(POND_GEOMETRY.cy).toBeGreaterThanOrEqual(0.83);

    // Every pair of anchors keeps clear separation so plants and hit targets do not crowd
    for (let i = 0; i < GARDEN_ANCHORS.length; i += 1) {
      for (let j = i + 1; j < GARDEN_ANCHORS.length; j += 1) {
        const a = GARDEN_ANCHORS[i];
        const b = GARDEN_ANCHORS[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        expect(
          dist,
          `anchors ${a.id} and ${b.id} are too close (${dist.toFixed(3)})`,
        ).toBeGreaterThanOrEqual(0.085);
      }
    }
  });

  it('roots all West and East back/grove anchors onto the visible ground ridge (y >= 0.52) so trees never float in air', () => {
    const allGroveAnchors = ALL_GARDEN_ANCHORS.filter((anchor) => anchor.zone === 'grove');
    expect(allGroveAnchors).toHaveLength(8);
    for (const anchor of allGroveAnchors) {
      expect(
        anchor.y,
        `grove anchor ${anchor.id} (y=${anchor.y}) floats above the visible ground ridge`,
      ).toBeGreaterThanOrEqual(0.52);
      expect(
        anchor.y,
        `grove anchor ${anchor.id} (y=${anchor.y}) should remain on the upper grove ridge`,
      ).toBeLessThanOrEqual(0.57);
    }
  });
});

describe('East Garden expansion anchors and section helpers', () => {
  it('defines 16 unique east-* anchors across all 4 zones, bringing total capacity to 32', () => {
    expect(GARDEN_ANCHORS).toHaveLength(16);
    expect(EAST_GARDEN_ANCHORS).toHaveLength(16);
    expect(ALL_GARDEN_ANCHORS).toHaveLength(32);

    const allIds = ALL_GARDEN_ANCHORS.map((a) => a.id);
    expect(new Set(allIds).size).toBe(32);

    expect(EAST_GARDEN_ANCHORS.every((a) => a.id.startsWith('east-'))).toBe(true);
    expect(EAST_GARDEN_ANCHORS.every((a) => a.section === 'east')).toBe(true);
    expect(GARDEN_ANCHORS.every((a) => a.section === 'west')).toBe(true);

    const eastZones = new Set(EAST_GARDEN_ANCHORS.map((a) => a.zone));
    expect(eastZones).toEqual(new Set(['path', 'bed', 'grove', 'pond']));

    expect(anchorsForSection('west')).toHaveLength(16);
    expect(anchorsForSection('east')).toHaveLength(16);
    expect(anchorsForKind('milestone', 'east')).toHaveLength(4);
    expect(anchorsForKind('milestone', 'east').every((a) => a.zone === 'grove')).toBe(true);
    expect(anchorsForKind('photo', 'east')).toHaveLength(12);
    expect(anchorsForKind('photo', 'east').some((a) => a.zone === 'grove')).toBe(false);

    // Reachability: every single West and East anchor is resolvable via findAnchor
    for (const anchor of ALL_GARDEN_ANCHORS) {
      expect(findAnchor(anchor.id)).toEqual(anchor);
    }
  });

  it('keeps all 16 East Garden anchors clear of the mirrored right cottage, outside the mirrored pond, and well-spaced', () => {
    expect(isInsidePond(EAST_POND_GEOMETRY.cx, EAST_POND_GEOMETRY.cy, 1, 'east')).toBe(true);
    expect(isInsidePond(0.8, 0.6, 1, 'east')).toBe(false);

    for (const anchor of EAST_GARDEN_ANCHORS) {
      // Mirrored background places cottage on right side: x >= 0.61, y <= 0.61
      const insideRightCottage = anchor.x >= 0.61 && anchor.y <= 0.61;
      expect(
        insideRightCottage,
        `east anchor ${anchor.id} (${anchor.x}, ${anchor.y}) overlaps the mirrored right cottage`,
      ).toBe(false);

      expect(
        isInsidePond(anchor.x, anchor.y, 1.06, 'east'),
        `east anchor ${anchor.id} should sit outside mirrored pond`,
      ).toBe(false);

      if (anchor.zone === 'pond') {
        expect(
          isInsidePond(anchor.x, anchor.y, 2.0, 'east'),
          `east pond anchor ${anchor.id} should remain near mirrored pond bank`,
        ).toBe(true);
      }
    }

    for (let i = 0; i < EAST_GARDEN_ANCHORS.length; i += 1) {
      for (let j = i + 1; j < EAST_GARDEN_ANCHORS.length; j += 1) {
        const a = EAST_GARDEN_ANCHORS[i];
        const b = EAST_GARDEN_ANCHORS[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        expect(
          dist,
          `east anchors ${a.id} and ${b.id} are too close (${dist.toFixed(3)})`,
        ).toBeGreaterThanOrEqual(0.085);
      }
    }
  });

  it('tracks per-section plot counts and detects when all 16 West Garden spots are full', () => {
    const partial = new Set(GARDEN_ANCHORS.slice(0, 15).map((a) => a.id));
    expect(isWestGardenFull(partial)).toBe(false);
    expect(getSectionCounts(partial, 'west')).toEqual({ planted: 15, total: 16 });
    expect(getSectionCounts(partial, 'east')).toEqual({ planted: 0, total: 16 });

    // Adding an east anchor while west has 15 does not make west full
    const fifteenWestPlusEast = new Set([...partial, EAST_GARDEN_ANCHORS[0].id]);
    expect(isWestGardenFull(fifteenWestPlusEast)).toBe(false);
    expect(getSectionCounts(fifteenWestPlusEast, 'west')).toEqual({ planted: 15, total: 16 });
    expect(getSectionCounts(fifteenWestPlusEast, 'east')).toEqual({ planted: 1, total: 16 });

    // Filling all 16 West anchors marks West full
    const fullWest = new Set(GARDEN_ANCHORS.map((a) => a.id));
    expect(isWestGardenFull(fullWest)).toBe(true);
    expect(getSectionCounts(fullWest, 'west')).toEqual({ planted: 16, total: 16 });
  });
});
