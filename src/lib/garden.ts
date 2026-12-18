import type {
  GrowthStage,
  Hemisphere,
  LocaleMode,
  MemoryKind,
  PlantAnchor,
  Season,
} from '../types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const DAYS_PER_WATERING = 14;
const GROWTH_STAGE_THRESHOLDS: readonly number[] = [0, 7, 30, 120, 365];
const ANNIVERSARY_WINDOW_DAYS = 7;
const NORTH_SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
const EN_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface PondGeometry {
  /** Normalized center x in [0, 1] */
  cx: number;
  /** Normalized center y in [0, 1] */
  cy: number;
  /** Normalized horizontal semi-axis in [0, 1] */
  rx: number;
  /** Normalized vertical semi-axis in [0, 1] */
  ry: number;
  /** Slight ellipse tilt in radians */
  rotation: number;
}

/**
 * Single source of truth for the bottom-right pond geometry, shared by
 * scene rendering and anchor bank-clearance validation.
 */
export const POND_GEOMETRY: Readonly<PondGeometry> = {
  cx: 0.76,
  cy: 0.85,
  rx: 0.135,
  ry: 0.088,
  rotation: -0.04,
};

/** Returns true when normalized point (x, y) lies inside the pond ellipse scaled by `margin`. */
export function isInsidePond(x: number, y: number, margin = 1): boolean {
  const dx = x - POND_GEOMETRY.cx;
  const dy = y - POND_GEOMETRY.cy;
  const cos = Math.cos(-POND_GEOMETRY.rotation);
  const sin = Math.sin(-POND_GEOMETRY.rotation);
  const localX = dx * cos - dy * sin;
  const localY = dx * sin + dy * cos;
  const rx = POND_GEOMETRY.rx * margin;
  const ry = POND_GEOMETRY.ry * margin;
  return (localX * localX) / (rx * rx) + (localY * localY) / (ry * ry) <= 1;
}

/**
 * Authored planting spots across the designed landscape:
 * - grove (upper-mid background): milestone trees only
 * - bed (midground terraces left & center): flowering shrubs & herbs
 * - path (winding stone path from bottom-left toward the grove): everyday memories
 * - pond (bottom-right water's edge): reflective notes & swaying reeds
 */
export const GARDEN_ANCHORS: readonly PlantAnchor[] = [
  // Grove (upper-mid horizon ridge — milestone trees, clear of the left cottage)
  { id: 'grove-west', x: 0.42, y: 0.47, depthScale: 0.72, zone: 'grove', labelEn: 'West Grove Ridge', labelCn: '西林坡' },
  { id: 'grove-heart', x: 0.54, y: 0.46, depthScale: 0.74, zone: 'grove', labelEn: 'Heart of the Grove', labelCn: '林间高地' },
  { id: 'grove-east', x: 0.74, y: 0.47, depthScale: 0.72, zone: 'grove', labelEn: 'East Grove Clearing', labelCn: '东林空地' },
  { id: 'grove-bend', x: 0.64, y: 0.50, depthScale: 0.8, zone: 'grove', labelEn: 'Grove Entrance', labelCn: '林径入口' },

  // Midground Beds (sunlit garden terraces & flower borders)
  { id: 'bed-sunlit', x: 0.09, y: 0.72, depthScale: 0.92, zone: 'bed', labelEn: 'Sunlit West Bed', labelCn: '西向阳花床' },
  { id: 'bed-terrace', x: 0.31, y: 0.65, depthScale: 0.94, zone: 'bed', labelEn: 'Terrace Border', labelCn: '梯田花境' },
  { id: 'bed-meadow', x: 0.42, y: 0.58, depthScale: 0.86, zone: 'bed', labelEn: 'Midground Meadow', labelCn: '中景草甸' },
  { id: 'bed-herb', x: 0.60, y: 0.65, depthScale: 0.98, zone: 'bed', labelEn: 'Herb Terrace', labelCn: '香草台地' },

  // Winding Stone Path (bottom-left curving toward grove)
  { id: 'path-gate', x: 0.17, y: 0.87, depthScale: 1.14, zone: 'path', labelEn: 'Garden Gate Stones', labelCn: '园门石阶' },
  { id: 'path-bend', x: 0.26, y: 0.76, depthScale: 1.06, zone: 'path', labelEn: 'First Path Bend', labelCn: '小径初弯' },
  { id: 'path-lantern', x: 0.42, y: 0.76, depthScale: 1.04, zone: 'path', labelEn: 'Stone Lantern Edge', labelCn: '石灯路畔' },
  { id: 'path-rise', x: 0.51, y: 0.55, depthScale: 0.84, zone: 'path', labelEn: 'Upper Path Rise', labelCn: '高处石径' },

  // Pond Edge (bottom-right quiet water — all anchors sit on the dry bank across all 4 seasons)
  { id: 'pond-reeds', x: 0.58, y: 0.75, depthScale: 1.02, zone: 'pond', labelEn: 'Pond Reed Bank', labelCn: '池畔芦苇岸' },
  { id: 'pond-willow', x: 0.80, y: 0.69, depthScale: 0.94, zone: 'pond', labelEn: 'East Pond Shore', labelCn: '东岸水畔' },
  { id: 'pond-stone', x: 0.52, y: 0.89, depthScale: 1.12, zone: 'pond', labelEn: 'Stepping Stone Edge', labelCn: '汀步石旁' },
  { id: 'pond-cove', x: 0.93, y: 0.74, depthScale: 1.04, zone: 'pond', labelEn: 'Quiet Lily Cove', labelCn: '静莲小湾' },
];

export function seasonFromDate(date: Date, hemisphere: Hemisphere = 'north'): Season {
  const month = date.getUTCMonth(); // 0 = Jan ... 11 = Dec
  let northIndex: number;
  if (month >= 2 && month <= 4) {
    northIndex = 0; // spring: Mar-May
  } else if (month >= 5 && month <= 7) {
    northIndex = 1; // summer: Jun-Aug
  } else if (month >= 8 && month <= 10) {
    northIndex = 2; // autumn: Sep-Nov
  } else {
    northIndex = 3; // winter: Dec-Feb
  }

  const index = hemisphere === 'south' ? (northIndex + 2) % 4 : northIndex;
  return NORTH_SEASONS[index];
}

/** Demo garden always opens on spring for best first-sight presentation regardless of real date. */
export function defaultDemoSeason(): Season {
  return 'spring';
}

export interface GrowthProgress {
  /** Whole calendar days elapsed since plantedAt (clamped >= 0) */
  ageDays: number;
  /** Bonus growth days contributed by waterings (14 days per watering) */
  wateringBonusDays: number;
  /** Total effective growth days (ageDays + wateringBonusDays) */
  effectiveDays: number;
  /** Current growth stage 0..4 */
  stage: GrowthStage;
  /** Next growth stage (1..4), or null once Evergreen (4) */
  nextStage: GrowthStage | null;
  /** Whole days remaining to reach nextStage (0 once Evergreen) */
  daysToNextStage: number;
  /** Progress fraction in [0, 1] through the current stage */
  stageProgress: number;
  /** Effective days added by each watering */
  daysPerWatering: number;
}

export function growthProgress(
  plantedAt: Date | string,
  waterings: number,
  now: Date = new Date(),
): GrowthProgress {
  const plantedTime = (plantedAt instanceof Date ? plantedAt : new Date(plantedAt)).getTime();
  const rawAgeDays = Math.max(0, (now.getTime() - plantedTime) / MS_PER_DAY);
  const safeWaterings = Math.max(0, Math.floor(waterings));
  const wateringBonusDays = safeWaterings * DAYS_PER_WATERING;
  const rawEffectiveDays = rawAgeDays + wateringBonusDays;

  let stage: GrowthStage = 0;
  for (let i = GROWTH_STAGE_THRESHOLDS.length - 1; i >= 0; i -= 1) {
    if (rawEffectiveDays >= GROWTH_STAGE_THRESHOLDS[i]) {
      stage = i as GrowthStage;
      break;
    }
  }

  const nextStage: GrowthStage | null = stage < 4 ? ((stage + 1) as GrowthStage) : null;
  const currentFloor = GROWTH_STAGE_THRESHOLDS[stage];
  const nextThreshold = nextStage !== null ? GROWTH_STAGE_THRESHOLDS[nextStage] : null;
  const daysToNextStage =
    nextThreshold !== null ? Math.max(1, Math.ceil(nextThreshold - rawEffectiveDays)) : 0;
  const stageProgress =
    nextThreshold !== null
      ? Math.min(1, Math.max(0, (rawEffectiveDays - currentFloor) / (nextThreshold - currentFloor)))
      : 1;

  return {
    ageDays: Math.floor(rawAgeDays),
    wateringBonusDays,
    effectiveDays: Math.floor(rawEffectiveDays),
    stage,
    nextStage,
    daysToNextStage,
    stageProgress,
    daysPerWatering: DAYS_PER_WATERING,
  };
}

export function growthStage(
  plantedAt: Date | string,
  waterings: number,
  now: Date = new Date(),
): GrowthStage {
  return growthProgress(plantedAt, waterings, now).stage;
}

export function isAnniversaryBloom(
  memory: { plantedAt: Date | string },
  date: Date = new Date(),
): boolean {
  const planted =
    memory.plantedAt instanceof Date ? memory.plantedAt : new Date(memory.plantedAt);
  const plantedDayMs = Date.UTC(
    planted.getUTCFullYear(),
    planted.getUTCMonth(),
    planted.getUTCDate(),
  );
  const targetDayMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const elapsedDays = (targetDayMs - plantedDayMs) / MS_PER_DAY;

  if (elapsedDays < 365 - ANNIVERSARY_WINDOW_DAYS) {
    return false;
  }

  const targetYear = date.getUTCFullYear();
  const plantedMonth = planted.getUTCMonth();
  const plantedDate = planted.getUTCDate();

  for (const candidateYear of [targetYear - 1, targetYear, targetYear + 1]) {
    if (candidateYear <= planted.getUTCFullYear()) continue;
    const anniversaryMs = Date.UTC(candidateYear, plantedMonth, plantedDate);
    const diffDays = Math.abs(targetDayMs - anniversaryMs) / MS_PER_DAY;
    if (diffDays <= ANNIVERSARY_WINDOW_DAYS) {
      return true;
    }
  }

  return false;
}

/** Deterministic PRNG (Mulberry32) yielding floats in [0, 1). */
export function createSeededRng(seed: number): () => number {
  let state = (Math.floor(seed) >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatBilingualDate(date: Date | string, locale: LocaleMode = 'bilingual'): string {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const day = d.getUTCDate();

  const en = `${EN_MONTHS[month]} ${day}, ${year}`;
  const zh = `${year}年${month + 1}月${day}日`;

  if (locale === 'en') return en;
  if (locale === 'zh') return zh;
  return `${zh} · ${en}`;
}

export function anchorsForKind(kind: MemoryKind): readonly PlantAnchor[] {
  if (kind === 'milestone') {
    return GARDEN_ANCHORS.filter((anchor) => anchor.zone === 'grove');
  }
  return GARDEN_ANCHORS.filter((anchor) => anchor.zone !== 'grove');
}

export function findAnchor(anchorId: string): PlantAnchor | undefined {
  return GARDEN_ANCHORS.find((anchor) => anchor.id === anchorId);
}
