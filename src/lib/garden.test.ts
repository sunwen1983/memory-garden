import { describe, expect, it } from 'vitest';
import {
  GARDEN_ANCHORS,
  POND_GEOMETRY,
  anchorsForKind,
  createSeededRng,
  defaultDemoSeason,
  formatBilingualDate,
  growthStage,
  isAnniversaryBloom,
  isInsidePond,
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
});
