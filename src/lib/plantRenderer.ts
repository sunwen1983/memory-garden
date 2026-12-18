import type { GardenSection, GrowthStage, Memory, PlantAnchor, Season } from '../types';
import {
  anchorsForKind,
  anchorsForSection,
  createSeededRng,
  findAnchor,
  growthStage,
  isAnniversaryBloom,
  isInsidePond,
  pondGeometryForSection,
  seasonFromDate,
} from './garden';
import {
  computeCoverDrawRect,
  isBackgroundImageReady,
  resolveSeasonCrossfade,
  type DrawableBackgroundImage,
  type SeasonBackgroundImages,
  type SeasonTransitionState,
} from './seasonBackgrounds';

/** Overall visual multiplier so the 9 seed memories read lush and full in the landscape. */
const PLANT_RENDER_SCALE = 1.95;

const PORTRAIT_ASPECT_THRESHOLD = 0.92;

function sceneScale(width: number, height: number): number {
  return width < height * PORTRAIT_ASPECT_THRESHOLD
    ? Math.min(width / 620, height / 780)
    : Math.min(width / 1080, height / 640);
}

export interface SceneMetrics {
  width: number;
  height: number;
  isPortrait: boolean;
  scale: number;
  horizonY: number;
  pond: {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    rotation: number;
  };
  projectPoint: (nx: number, ny: number) => { x: number; y: number };
}

const EAST_LANTERN_PROP = { x: 0.885, y: 0.518, scale: 0.86 } as const;
const HANGING_LANTERN_LAMP_OFFSET = { dx: -7, dy: -28 } as const;

function getGardenPropScale(
  prop: Pick<GardenPropSpec, 'y' | 'scale'>,
  metrics: SceneMetrics,
): number {
  const depthFactor = 0.86 + Math.max(0, Math.min(1, (prop.y - 0.42) / 0.52)) * 0.28;
  return prop.scale * metrics.scale * depthFactor;
}

export function getEastGardenBeaconPosition(metrics: SceneMetrics): { x: number; y: number } {
  const base = metrics.projectPoint(EAST_LANTERN_PROP.x, EAST_LANTERN_PROP.y);
  const s = getGardenPropScale(EAST_LANTERN_PROP, metrics);
  return {
    x: base.x + HANGING_LANTERN_LAMP_OFFSET.dx * s,
    y: base.y + HANGING_LANTERN_LAMP_OFFSET.dy * s,
  };
}

/**
 * Computes responsive picture-book composition metrics.
 * Portrait viewports are recomposed (stacked sky/hills/garden bands + roundish pond)
 * instead of vertically stretching the landscape scene.
 */
export function getSceneMetrics(
  width: number,
  height: number,
  section: GardenSection = 'west',
): SceneMetrics {
  const isPortrait = width < height * PORTRAIT_ASPECT_THRESHOLD;
  const scale = sceneScale(width, height);
  const projectPoint = isPortrait
    ? (nx: number, ny: number) => ({
        x: (0.04 + nx * 0.92) * width,
        y:
          ny <= 0.4
            ? (ny / 0.4) * 0.34 * height
            : (0.34 + ((ny - 0.4) / 0.6) * 0.62) * height,
      })
    : (nx: number, ny: number) => ({
        x: nx * width,
        y: ny * height,
      });

  const pondGeom = pondGeometryForSection(section);
  const pondShiftX = (isPortrait ? 0.005 : 0.018) * (section === 'east' ? -1 : 1);
  const pondCenter = projectPoint(
    pondGeom.cx - pondShiftX,
    pondGeom.cy - (isPortrait ? 0.004 : 0.014),
  );
  const pondRx = isPortrait
    ? Math.min(width * 0.15, height * 0.112)
    : width * pondGeom.rx * 1.03;
  const pondRy = isPortrait ? pondRx * 0.68 : height * pondGeom.ry * 1.04;

  return {
    width,
    height,
    isPortrait,
    scale,
    horizonY: projectPoint(0.5, 0.39).y,
    pond: {
      cx: pondCenter.x,
      cy: pondCenter.y,
      rx: pondRx,
      ry: pondRy,
      rotation: pondGeom.rotation,
    },
    projectPoint,
  };
}

interface PlantDrawResult {
  radius: number;
  centerOffsetY: number;
}

interface PlantDrawContext {
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  scale: number;
  stage: GrowthStage;
  seed: number;
  season: Season;
  palette: SeasonPalette;
  style: PlantWatercolorStyle;
  sway: number;
  anniversary: boolean;
  inPlantedSeason: boolean;
  isHovered: boolean;
  isSelected: boolean;
  reducedMotion: boolean;
}

export interface SceneRenderOptions {
  width: number;
  height: number;
  season: Season;
  dusk: boolean;
  timeSec: number;
  referenceDate: Date;
  memories: readonly Memory[];
  /** Active garden wing ('west' primary garden or 'east' expansion). Defaults to 'west'. */
  section?: GardenSection;
  selectedMemoryId: string | null;
  hoveredMemoryId: string | null;
  hoveredAnchorId: string | null;
  recentPlantedIds: ReadonlyMap<string, number>; // memoryId -> animation start timestamp (ms)
  recentWateredIds?: ReadonlyMap<string, number>; // memoryId -> watering animation start (ms)
  nowMs: number;
  reducedMotion?: boolean;
  /** Preloaded seasonal watercolor concept backgrounds; when provided, renders in illustrated mode. */
  backgroundImages?: SeasonBackgroundImages;
  /** Active season crossfade state driven by GardenCanvas when the user changes season. */
  seasonTransition?: SeasonTransitionState | null;
}

export interface PlantHitBox {
  memoryId: string;
  x: number;
  y: number;
  radius: number;
}

export interface SeasonPalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  horizonHaze: string;
  sunCore: string;
  sunHalo: string;
  warmWash: string;
  cloudTop: string;
  cloudShadow: string;
  hillFar: string;
  hillMid: string;
  hillHighlight: string;
  treeLineBack: string;
  treeLine: string;
  treeLinePine: string;
  meadowTop: string;
  meadowMid: string;
  meadowBottom: string;
  shadowColor: string;
  snowShadow: string;
  bedSoil: string;
  bedRim: string;
  pathBase: string;
  pathEdge: string;
  stoneFill: string;
  stoneHighlight: string;
  stoneStroke: string;
  pondOuter: string;
  pondInner: string;
  pondDeep: string;
  pondHighlight: string;
  foliagePrimary: string;
  foliageSecondary: string;
  foliageHighlight: string;
  evergreenFill: string;
  grassFill: string;
  herbFill: string;
  fenceWood: string;
  fenceTrim: string;
  cottageWall: string;
  cottageRoof: string;
  windowGlow: string;
  lanternGlow: string;
  particleColor: string;
  particleAlt: string;
  groundcover: readonly string[];
  flowerDrifts: readonly string[];
  climbingBloom: readonly string[];
}

const DAY_PALETTES: Record<Season, SeasonPalette> = {
  spring: {
    skyTop: '#8cb7c8',
    skyMid: '#c8dedf',
    skyBottom: '#f6ebd1',
    horizonHaze: 'rgba(248, 236, 206, 0.56)',
    sunCore: '#fff6d8',
    sunHalo: 'rgba(250, 224, 158, 0.44)',
    warmWash: 'rgba(252, 229, 174, 0.16)',
    cloudTop: '#fbf6ea',
    cloudShadow: '#cfd9dc',
    hillFar: '#94ae9d',
    hillMid: '#7c9f79',
    hillHighlight: 'rgba(241, 238, 192, 0.36)',
    treeLineBack: '#65866e',
    treeLine: '#517658',
    treeLinePine: '#3b5d4c',
    meadowTop: '#9bb677',
    meadowMid: '#7fa05e',
    meadowBottom: '#618249',
    shadowColor: 'rgba(42, 58, 38, 0.2)',
    snowShadow: '#8d9ec4',
    bedSoil: '#7c634d',
    bedRim: '#59784a',
    pathBase: '#c7b08b',
    pathEdge: '#9e8562',
    stoneFill: '#cfb896',
    stoneHighlight: '#e4d1b0',
    stoneStroke: '#8d7456',
    pondOuter: '#52838c',
    pondInner: '#7aa9b0',
    pondDeep: '#3b6570',
    pondHighlight: 'rgba(252, 247, 228, 0.46)',
    foliagePrimary: '#54824c',
    foliageSecondary: '#7fa662',
    foliageHighlight: '#b6cf84',
    evergreenFill: '#355f4a',
    grassFill: '#6b9350',
    herbFill: '#4c7a58',
    fenceWood: '#efe4cf',
    fenceTrim: '#b9a68a',
    cottageWall: '#f2e6d0',
    cottageRoof: '#b86b56',
    windowGlow: '#f8cf73',
    lanternGlow: '#fad782',
    particleColor: '#ebb1bc',
    particleAlt: '#faf2e6',
    groundcover: ['#5f8c50', '#7ca161', '#4a7243'],
    flowerDrifts: ['#e39aa5', '#edd07c', '#a999cb', '#f7f0df', '#e5ae7d'],
    climbingBloom: ['#d9828f', '#efc4c9', '#f7eedc'],
  },
  summer: {
    skyTop: '#6798b5',
    skyMid: '#a5c7d4',
    skyBottom: '#f4e5be',
    horizonHaze: 'rgba(248, 228, 178, 0.46)',
    sunCore: '#fdf0bc',
    sunHalo: 'rgba(248, 208, 122, 0.48)',
    warmWash: 'rgba(250, 214, 134, 0.17)',
    cloudTop: '#fbf4e6',
    cloudShadow: '#cad3ce',
    hillFar: '#6c8e78',
    hillMid: '#527956',
    hillHighlight: 'rgba(239, 222, 142, 0.32)',
    treeLineBack: '#42684f',
    treeLine: '#33593e',
    treeLinePine: '#264636',
    meadowTop: '#7ea059',
    meadowMid: '#5d8344',
    meadowBottom: '#416535',
    shadowColor: 'rgba(28, 48, 30, 0.23)',
    snowShadow: '#8299bc',
    bedSoil: '#6b533e',
    bedRim: '#3f6538',
    pathBase: '#c2a880',
    pathEdge: '#987e5a',
    stoneFill: '#cbb28c',
    stoneHighlight: '#e1cca6',
    stoneStroke: '#856c4e',
    pondOuter: '#3e707d',
    pondInner: '#6498a3',
    pondDeep: '#2c5561',
    pondHighlight: 'rgba(252, 240, 194, 0.46)',
    foliagePrimary: '#3c6e3d',
    foliageSecondary: '#66914c',
    foliageHighlight: '#9ebd6a',
    evergreenFill: '#28503b',
    grassFill: '#548042',
    herbFill: '#386b49',
    fenceWood: '#e9dcc2',
    fenceTrim: '#ae9979',
    cottageWall: '#efe0c4',
    cottageRoof: '#ad5e48',
    windowGlow: '#f6c864',
    lanternGlow: '#f8d070',
    particleColor: 'rgba(250, 228, 146, 0.84)',
    particleAlt: 'rgba(252, 245, 202, 0.72)',
    groundcover: ['#42713e', '#5d884a', '#315932'],
    flowerDrifts: ['#e4ae42', '#d67363', '#6f92c2', '#f6ecd2', '#df9154'],
    climbingBloom: ['#cf6462', '#e59a7a', '#f5dca4'],
  },
  autumn: {
    skyTop: '#7a91aa',
    skyMid: '#c2b0a2',
    skyBottom: '#f2c99b',
    horizonHaze: 'rgba(244, 192, 138, 0.52)',
    sunCore: '#fce2b0',
    sunHalo: 'rgba(242, 174, 102, 0.46)',
    warmWash: 'rgba(242, 174, 98, 0.18)',
    cloudTop: '#faebd6',
    cloudShadow: '#c7a492',
    hillFar: '#9d7963',
    hillMid: '#a96c46',
    hillHighlight: 'rgba(244, 198, 124, 0.34)',
    treeLineBack: '#854e38',
    treeLine: '#ab5a36',
    treeLinePine: '#415b48',
    meadowTop: '#c49c5c',
    meadowMid: '#a67e46',
    meadowBottom: '#815d36',
    shadowColor: 'rgba(62, 38, 24, 0.24)',
    snowShadow: '#8c96ae',
    bedSoil: '#6b4b36',
    bedRim: '#835e36',
    pathBase: '#be9f79',
    pathEdge: '#937453',
    stoneFill: '#c9aa84',
    stoneHighlight: '#e0c6a0',
    stoneStroke: '#806449',
    pondOuter: '#4a6b77',
    pondInner: '#6f909b',
    pondDeep: '#36515c',
    pondHighlight: 'rgba(248, 210, 152, 0.46)',
    foliagePrimary: '#bd5a32',
    foliageSecondary: '#dc9442',
    foliageHighlight: '#eec06a',
    evergreenFill: '#365743',
    grassFill: '#b58b44',
    herbFill: '#6a7648',
    fenceWood: '#dec8ac',
    fenceTrim: '#987a5c',
    cottageWall: '#ebd8be',
    cottageRoof: '#8e4c3a',
    windowGlow: '#f5be58',
    lanternGlow: '#f7ca6b',
    particleColor: '#c65a32',
    particleAlt: '#e49f42',
    groundcover: ['#867d46', '#a87b3e', '#656940'],
    flowerDrifts: ['#d47a38', '#9b6282', '#e4b34a', '#b8533b', '#f0d9ae'],
    climbingBloom: ['#c45d38', '#de9942', '#9e4c3f'],
  },
  winter: {
    skyTop: '#597a9e',
    skyMid: '#95b1cb',
    skyBottom: '#efe0d2',
    horizonHaze: 'rgba(236, 226, 224, 0.48)',
    sunCore: '#fcf1da',
    sunHalo: 'rgba(248, 214, 168, 0.44)',
    warmWash: 'rgba(250, 220, 178, 0.12)',
    cloudTop: '#f9f5f0',
    cloudShadow: '#a1b2cc',
    hillFar: '#879cb9',
    hillMid: '#aebfd6',
    hillHighlight: 'rgba(252, 242, 228, 0.48)',
    treeLineBack: '#546880',
    treeLine: '#3d5364',
    treeLinePine: '#2c4943',
    meadowTop: '#f2f4f7',
    meadowMid: '#dce4ef',
    meadowBottom: '#bcc9de',
    shadowColor: 'rgba(68, 84, 122, 0.24)',
    snowShadow: '#8d9ec4',
    bedSoil: '#685e58',
    bedRim: '#4c6b62',
    pathBase: '#b2bcc8',
    pathEdge: '#8899b0',
    stoneFill: '#cfd7e0',
    stoneHighlight: '#e9eef4',
    stoneStroke: '#73849a',
    pondOuter: '#426883',
    pondInner: '#729db8',
    pondDeep: '#2f5069',
    pondHighlight: 'rgba(252, 249, 244, 0.68)',
    foliagePrimary: '#355f51',
    foliageSecondary: '#4f7b68',
    foliageHighlight: '#7ba08e',
    evergreenFill: '#264c40',
    grassFill: '#b99660',
    herbFill: '#3f6756',
    fenceWood: '#e5ebf1',
    fenceTrim: '#8b9db4',
    cottageWall: '#ede3d5',
    cottageRoof: '#5b6a7d',
    windowGlow: '#f9ba4a',
    lanternGlow: '#fac966',
    particleColor: '#fafbfd',
    particleAlt: '#d6e3f2',
    groundcover: ['#335b4c', '#486f5f', '#27483d'],
    flowerDrifts: ['#eef3f8', '#c8d6e6', '#d9c6a3', '#a6b8ce', '#f4ead8'],
    climbingBloom: ['#e8eff6', '#c8d7e6', '#d4b47c'],
  },
};

function buildDuskPalette(season: Season): SeasonPalette {
  const base = DAY_PALETTES[season];
  return {
    ...base,
    skyTop: season === 'winter' ? '#1e2842' : '#1d2740',
    skyMid: season === 'autumn' ? '#513c54' : '#354263',
    skyBottom: season === 'autumn' ? '#a46854' : season === 'winter' ? '#5e6a86' : '#73657d',
    horizonHaze: 'rgba(150, 118, 134, 0.36)',
    sunCore: '#fcf3d4',
    sunHalo: 'rgba(238, 214, 164, 0.36)',
    warmWash: 'rgba(248, 196, 116, 0.09)',
    cloudTop: '#a299ad',
    cloudShadow: '#4d526a',
    hillFar: '#3a465d',
    hillMid: '#324253',
    hillHighlight: 'rgba(242, 196, 148, 0.16)',
    treeLineBack: '#2c3b4a',
    treeLine: '#24353f',
    treeLinePine: '#1c2c34',
    shadowColor: 'rgba(18, 22, 38, 0.32)',
    pondHighlight: 'rgba(250, 220, 152, 0.44)',
    windowGlow: '#f8b848',
    lanternGlow: '#fac762',
  };
}

const DUSK_PALETTES: Record<Season, SeasonPalette> = {
  spring: buildDuskPalette('spring'),
  summer: buildDuskPalette('summer'),
  autumn: buildDuskPalette('autumn'),
  winter: buildDuskPalette('winter'),
};

export function getSeasonPalette(season: Season, dusk: boolean): SeasonPalette {
  return dusk ? DUSK_PALETTES[season] : DAY_PALETTES[season];
}

export interface PlantHaloStyle {
  glowColor: string;
  ringColor: string;
  groundLightColor: string;
  restAlpha: number;
  hoverAlpha: number;
  groundLightRestAlpha: number;
  groundLightHoverAlpha: number;
}

export interface PlantWatercolorStyle {
  washAlpha: number;
  dabAlpha: number;
  edgeBlurPx: number;
  pencilStrokeAlpha: number;
  pencilHatchColor: string;
  trunkColor: string;
  trunkHighlight: string;
  foliageShadow: string;
  foliageMid: string;
  foliageLight: string;
  evergreen: string;
  reedStalk: string;
  herbLeaf: string;
  blossomPalette: readonly string[];
  snowWash: string;
  snowShadow: string;
  groundShadowTint: string;
  halo: PlantHaloStyle;
}

/**
 * Seasonal plant watercolor & colored-pencil palettes sampled directly from the
 * illustrated watercolor backgrounds in public/seasons/{spring,summer,autumn,winter}.webp.
 */
const DAY_PLANT_WATERCOLOR_STYLES: Record<Season, PlantWatercolorStyle> = {
  spring: {
    washAlpha: 0.42,
    dabAlpha: 0.52,
    edgeBlurPx: 6.0,
    pencilStrokeAlpha: 0.34,
    pencilHatchColor: '#6d5d46',
    trunkColor: '#877259',
    trunkHighlight: '#b09c82',
    foliageShadow: '#839154',
    foliageMid: '#a9b36e',
    foliageLight: '#cbd08d',
    evergreen: '#6b7d51',
    reedStalk: '#98a164',
    herbLeaf: '#7b8c58',
    blossomPalette: ['#dab8be', '#dfd0a4', '#aca5c2', '#dcc4b0', '#d0b6c4'],
    snowWash: '#f4eee2',
    snowShadow: '#9ea8c4',
    groundShadowTint: 'rgba(104, 96, 62, 0.20)',
    halo: {
      glowColor: '#fce5a6',
      ringColor: '#f6d686',
      groundLightColor: '#fff2ca',
      restAlpha: 0.28,
      hoverAlpha: 0.58,
      groundLightRestAlpha: 0.26,
      groundLightHoverAlpha: 0.52,
    },
  },
  summer: {
    washAlpha: 0.43,
    dabAlpha: 0.54,
    edgeBlurPx: 5.6,
    pencilStrokeAlpha: 0.34,
    pencilHatchColor: '#5c4e3a',
    trunkColor: '#78644d',
    trunkHighlight: '#a08c72',
    foliageShadow: '#5d7643',
    foliageMid: '#829755',
    foliageLight: '#b3bf77',
    evergreen: '#4c663b',
    reedStalk: '#808e50',
    herbLeaf: '#647f4b',
    blossomPalette: ['#d49c96', '#d9be88', '#9d9ec2', '#d7ab8c', '#96b1c2'],
    snowWash: '#f2ece1',
    snowShadow: '#95a3bf',
    groundShadowTint: 'rgba(72, 82, 46, 0.22)',
    halo: {
      glowColor: '#fbe19c',
      ringColor: '#f3cf7c',
      groundLightColor: '#fff0c2',
      restAlpha: 0.28,
      hoverAlpha: 0.58,
      groundLightRestAlpha: 0.26,
      groundLightHoverAlpha: 0.52,
    },
  },
  autumn: {
    washAlpha: 0.42,
    dabAlpha: 0.52,
    edgeBlurPx: 6.0,
    pencilStrokeAlpha: 0.34,
    pencilHatchColor: '#5b422e',
    trunkColor: '#75593f',
    trunkHighlight: '#9e8061',
    foliageShadow: '#9c633b',
    foliageMid: '#c18a4c',
    foliageLight: '#d4b887',
    evergreen: '#626943',
    reedStalk: '#a6854a',
    herbLeaf: '#787849',
    blossomPalette: ['#c98a58', '#d0b07a', '#a3848e', '#c18468', '#dcd0b8'],
    snowWash: '#f2ebe0',
    snowShadow: '#9aa2b8',
    groundShadowTint: 'rgba(92, 66, 36, 0.22)',
    halo: {
      glowColor: '#f9d892',
      ringColor: '#efc472',
      groundLightColor: '#fdebc0',
      restAlpha: 0.3,
      hoverAlpha: 0.6,
      groundLightRestAlpha: 0.28,
      groundLightHoverAlpha: 0.54,
    },
  },
  winter: {
    washAlpha: 0.39,
    dabAlpha: 0.5,
    edgeBlurPx: 6.4,
    pencilStrokeAlpha: 0.31,
    pencilHatchColor: '#5b5664',
    trunkColor: '#726665',
    trunkHighlight: '#9a8e8d',
    foliageShadow: '#5e6d68',
    foliageMid: '#7c8a86',
    foliageLight: '#a5b1ae',
    evergreen: '#515e6b',
    reedStalk: '#9e8770',
    herbLeaf: '#68756e',
    blossomPalette: ['#e0d9dc', '#bcc0d4', '#c8b6b1', '#a7adc5', '#e7dfd6'],
    snowWash: '#f1edf0',
    snowShadow: '#9197b5',
    groundShadowTint: 'rgba(90, 94, 122, 0.22)',
    halo: {
      glowColor: '#fbe09e',
      ringColor: '#f2cb7d',
      groundLightColor: '#fff0c8',
      restAlpha: 0.31,
      hoverAlpha: 0.62,
      groundLightRestAlpha: 0.27,
      groundLightHoverAlpha: 0.54,
    },
  },
};

const DUSK_PLANT_WATERCOLOR_STYLES: Record<Season, PlantWatercolorStyle> = {
  spring: {
    ...DAY_PLANT_WATERCOLOR_STYLES.spring,
    washAlpha: 0.37,
    dabAlpha: 0.48,
    edgeBlurPx: 6.5,
    pencilStrokeAlpha: 0.28,
    groundShadowTint: 'rgba(38, 42, 60, 0.24)',
    halo: {
      ...DAY_PLANT_WATERCOLOR_STYLES.spring.halo,
      restAlpha: 0.34,
      hoverAlpha: 0.66,
      groundLightRestAlpha: 0.3,
      groundLightHoverAlpha: 0.58,
    },
  },
  summer: {
    ...DAY_PLANT_WATERCOLOR_STYLES.summer,
    washAlpha: 0.38,
    dabAlpha: 0.49,
    edgeBlurPx: 6.2,
    pencilStrokeAlpha: 0.28,
    groundShadowTint: 'rgba(32, 38, 54, 0.25)',
    halo: {
      ...DAY_PLANT_WATERCOLOR_STYLES.summer.halo,
      restAlpha: 0.34,
      hoverAlpha: 0.66,
      groundLightRestAlpha: 0.3,
      groundLightHoverAlpha: 0.58,
    },
  },
  autumn: {
    ...DAY_PLANT_WATERCOLOR_STYLES.autumn,
    washAlpha: 0.37,
    dabAlpha: 0.48,
    edgeBlurPx: 6.5,
    pencilStrokeAlpha: 0.28,
    groundShadowTint: 'rgba(44, 34, 48, 0.25)',
    halo: {
      ...DAY_PLANT_WATERCOLOR_STYLES.autumn.halo,
      restAlpha: 0.36,
      hoverAlpha: 0.68,
      groundLightRestAlpha: 0.32,
      groundLightHoverAlpha: 0.6,
    },
  },
  winter: {
    ...DAY_PLANT_WATERCOLOR_STYLES.winter,
    washAlpha: 0.35,
    dabAlpha: 0.45,
    edgeBlurPx: 7.0,
    pencilStrokeAlpha: 0.26,
    groundShadowTint: 'rgba(38, 44, 68, 0.26)',
    halo: {
      ...DAY_PLANT_WATERCOLOR_STYLES.winter.halo,
      restAlpha: 0.36,
      hoverAlpha: 0.68,
      groundLightRestAlpha: 0.32,
      groundLightHoverAlpha: 0.6,
    },
  },
};

export function getPlantWatercolorStyle(season: Season, dusk: boolean): PlantWatercolorStyle {
  return dusk ? DUSK_PLANT_WATERCOLOR_STYLES[season] : DAY_PLANT_WATERCOLOR_STYLES[season];
}

export interface IllustratedOverlayConfig {
  sunWashAlpha: number;
  sunWashColor: string;
  duskWashTopAlpha: number;
  duskWashBottomAlpha: number;
  vignetteEdgeAlpha: number;
  vignetteColor: string;
  paperMultiplyAlpha: number;
  paperOverlayAlpha: number;
}

const DAY_ILLUSTRATED_OVERLAYS: Record<Season, IllustratedOverlayConfig> = {
  spring: {
    sunWashAlpha: 0.11,
    sunWashColor: '#fff3d6',
    duskWashTopAlpha: 0,
    duskWashBottomAlpha: 0,
    vignetteEdgeAlpha: 0.1,
    vignetteColor: '#6d5e4c',
    paperMultiplyAlpha: 0.1,
    paperOverlayAlpha: 0.04,
  },
  summer: {
    sunWashAlpha: 0.12,
    sunWashColor: '#ffefc8',
    duskWashTopAlpha: 0,
    duskWashBottomAlpha: 0,
    vignetteEdgeAlpha: 0.11,
    vignetteColor: '#565942',
    paperMultiplyAlpha: 0.1,
    paperOverlayAlpha: 0.04,
  },
  autumn: {
    sunWashAlpha: 0.12,
    sunWashColor: '#fce4ba',
    duskWashTopAlpha: 0,
    duskWashBottomAlpha: 0,
    vignetteEdgeAlpha: 0.12,
    vignetteColor: '#6c503a',
    paperMultiplyAlpha: 0.11,
    paperOverlayAlpha: 0.04,
  },
  winter: {
    sunWashAlpha: 0.09,
    sunWashColor: '#f8efe2',
    duskWashTopAlpha: 0,
    duskWashBottomAlpha: 0,
    vignetteEdgeAlpha: 0.11,
    vignetteColor: '#58647c',
    paperMultiplyAlpha: 0.09,
    paperOverlayAlpha: 0.035,
  },
};

const DUSK_ILLUSTRATED_OVERLAYS: Record<Season, IllustratedOverlayConfig> = {
  spring: {
    sunWashAlpha: 0,
    sunWashColor: '#f8d59a',
    duskWashTopAlpha: 0.26,
    duskWashBottomAlpha: 0.34,
    vignetteEdgeAlpha: 0.25,
    vignetteColor: '#1d243b',
    paperMultiplyAlpha: 0.08,
    paperOverlayAlpha: 0.03,
  },
  summer: {
    sunWashAlpha: 0,
    sunWashColor: '#f6cf8e',
    duskWashTopAlpha: 0.26,
    duskWashBottomAlpha: 0.35,
    vignetteEdgeAlpha: 0.26,
    vignetteColor: '#1a2338',
    paperMultiplyAlpha: 0.08,
    paperOverlayAlpha: 0.03,
  },
  autumn: {
    sunWashAlpha: 0,
    sunWashColor: '#f4c682',
    duskWashTopAlpha: 0.27,
    duskWashBottomAlpha: 0.36,
    vignetteEdgeAlpha: 0.27,
    vignetteColor: '#281f32',
    paperMultiplyAlpha: 0.085,
    paperOverlayAlpha: 0.03,
  },
  winter: {
    sunWashAlpha: 0,
    sunWashColor: '#f5cb86',
    duskWashTopAlpha: 0.28,
    duskWashBottomAlpha: 0.36,
    vignetteEdgeAlpha: 0.27,
    vignetteColor: '#1a233d',
    paperMultiplyAlpha: 0.075,
    paperOverlayAlpha: 0.025,
  },
};

export function getIllustratedOverlayConfig(
  season: Season,
  dusk: boolean,
): IllustratedOverlayConfig {
  return dusk ? DUSK_ILLUSTRATED_OVERLAYS[season] : DAY_ILLUSTRATED_OVERLAYS[season];
}

export type GardenPropKind =
  | 'arbor'
  | 'bench'
  | 'birdhouse'
  | 'wateringCan'
  | 'signpost'
  | 'lantern'
  | 'bush'
  | 'rockCluster';

export interface GardenPropSpec {
  kind: GardenPropKind;
  x: number;
  y: number;
  scale: number;
  variant: number;
  bloomOffsets?: readonly { dx: number; dy: number }[];
}

interface CloudSpec {
  baseX: number;
  y: number;
  scale: number;
  speed: number;
  puffs: readonly { dx: number; dy: number; r: number }[];
}

interface DistantTreeSpec {
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'round' | 'pine' | 'cluster';
  layer: 'back' | 'front';
  tintIndex: number;
}

interface FlowerDriftDot {
  x: number;
  y: number;
  radius: number;
  colorIdx: number;
  hasCenter: boolean;
}

interface UpperFlowerDriftSpec {
  dots: readonly FlowerDriftDot[];
}

interface PathEdgingSpec {
  x: number;
  y: number;
  scale: number;
  colorIdx: number;
  isPebble: boolean;
}

interface GrassTuftSpec {
  x: number;
  y: number;
  scale: number;
  lean: number;
  petalColorIdx: number;
}

interface ParticleSeedSpec {
  seedX: number;
  seedY: number;
  speed: number;
  drift: number;
  size: number;
  alt: boolean;
}

interface StarSpec {
  x: number;
  y: number;
  radius: number;
  phase: number;
  sparkle: boolean;
}

interface SnowSparkleSpec {
  x: number;
  y: number;
  phase: number;
  size: number;
}

interface ButterflySpec {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  speed: number;
  phase: number;
  colorIdx: number;
}

interface BeeSpec {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  speed: number;
  phase: number;
}

interface SkyBirdSpec {
  baseX: number;
  y: number;
  speed: number;
  scale: number;
  phase: number;
}

interface BedCushion {
  nx: number;
  ny: number;
  nrx: number;
  nry: number;
  rot: number;
  colorIdx: number;
  snowCap: boolean;
  brightSnow: boolean;
}

interface BedFlowerCluster {
  nx: number;
  ny: number;
  colorIdx: number;
  groundIdx: number;
  hasCenter: boolean;
  petals: readonly { dx: number; dy: number; r: number }[];
}

interface BedGrassBlade {
  nx: number;
  ny: number;
  midDx: number;
  tipDx: number;
  height: number;
}

export interface PlantedBedLayout {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rot: number;
  cushions: readonly BedCushion[];
  clusters: readonly BedFlowerCluster[];
  winterClusterCount: number;
  edgeBlades: readonly BedGrassBlade[];
}

export interface GardenDecorationLayout {
  clouds: readonly CloudSpec[];
  stars: readonly StarSpec[];
  distantTrees: readonly DistantTreeSpec[];
  beds: readonly PlantedBedLayout[];
  upperFlowerDrifts: readonly UpperFlowerDriftSpec[];
  pathEdgingFlowers: readonly PathEdgingSpec[];
  grassTufts: readonly GrassTuftSpec[];
  snowSparkles: readonly SnowSparkleSpec[];
  props: readonly GardenPropSpec[];
  particles: readonly ParticleSeedSpec[];
  butterflies: readonly ButterflySpec[];
  bees: readonly BeeSpec[];
  skyBirds: readonly SkyBirdSpec[];
}

function buildGardenDecorationLayout(): GardenDecorationLayout {
  const rng = createSeededRng(202605);

  const clouds: CloudSpec[] = [
    {
      baseX: 0.14,
      y: 0.11,
      scale: 1.05,
      speed: 0.0042,
      puffs: [
        { dx: -34, dy: 5, r: 17 },
        { dx: -14, dy: -6, r: 24 },
        { dx: 14, dy: -3, r: 21 },
        { dx: 36, dy: 6, r: 15 },
      ],
    },
    {
      baseX: 0.42,
      y: 0.08,
      scale: 0.85,
      speed: 0.0031,
      puffs: [
        { dx: -26, dy: 4, r: 14 },
        { dx: -4, dy: -5, r: 20 },
        { dx: 20, dy: 3, r: 15 },
      ],
    },
    {
      baseX: 0.68,
      y: 0.14,
      scale: 1.12,
      speed: 0.0038,
      puffs: [
        { dx: -38, dy: 6, r: 16 },
        { dx: -16, dy: -5, r: 23 },
        { dx: 10, dy: -8, r: 26 },
        { dx: 34, dy: 4, r: 18 },
      ],
    },
    {
      baseX: 0.9,
      y: 0.1,
      scale: 0.78,
      speed: 0.0027,
      puffs: [
        { dx: -22, dy: 4, r: 13 },
        { dx: 0, dy: -4, r: 18 },
        { dx: 22, dy: 4, r: 13 },
      ],
    },
    {
      baseX: 0.3,
      y: 0.21,
      scale: 0.68,
      speed: 0.0024,
      puffs: [
        { dx: -20, dy: 3, r: 11 },
        { dx: 2, dy: -3, r: 15 },
        { dx: 21, dy: 4, r: 11 },
      ],
    },
  ];

  const stars: StarSpec[] = Array.from({ length: 32 }, (_, i) => ({
    x: rng(),
    y: 0.02 + rng() * 0.25,
    radius: 0.7 + rng() * 1.4,
    phase: rng() * Math.PI * 2,
    sparkle: i % 5 === 0,
  }));

  const distantTrees: DistantTreeSpec[] = [];
  for (let i = 0; i < 56; i += 1) {
    const layer: 'back' | 'front' = i < 28 ? 'back' : 'front';
    const idx = i % 28;
    const x = -0.03 + (idx / 27) * 1.06 + (rng() - 0.5) * 0.022;
    const ridgeWave = Math.sin(x * Math.PI * 2.2 + 0.5) * 0.014;
    const y = (layer === 'back' ? 0.392 : 0.422) + ridgeWave;
    const roll = rng();
    const kind: DistantTreeSpec['kind'] =
      roll < 0.34 ? 'pine' : roll < 0.68 ? 'round' : 'cluster';
    const width = (layer === 'back' ? 32 : 36) + rng() * 22;
    const height = (layer === 'back' ? 44 : 52) + rng() * 28;
    // Keep front trees from covering the cozy background cottage windows around x=0.86..0.88
    if (layer === 'front' && x > 0.825 && x < 0.925) continue;
    distantTrees.push({
      x,
      y,
      width,
      height,
      kind,
      layer,
      tintIndex: i % 3,
    });
  }

  // Precompute static interlocking planted beds once so drawPlantedBed never runs RNG per frame
  const bedConfigs = [
    { cx: 0.21, cy: 0.62, rx: 0.17, ry: 0.085, rot: -0.06, seed: 4101 },
    { cx: 0.415, cy: 0.555, rx: 0.115, ry: 0.055, rot: -0.05, seed: 4153 },
    { cx: 0.575, cy: 0.655, rx: 0.12, ry: 0.064, rot: 0.06, seed: 4207 },
    { cx: 0.83, cy: 0.615, rx: 0.138, ry: 0.064, rot: 0.06, seed: 4319 },
    { cx: 0.495, cy: 0.855, rx: 0.135, ry: 0.068, rot: -0.04, seed: 4409 },
  ];
  const driftBandDefs = [
    { startX: -0.78, endX: 0.22, baseY: -0.3, ampY: 0.16, colorIdx: 0 },
    { startX: -0.26, endX: 0.8, baseY: -0.06, ampY: -0.14, colorIdx: 1 },
    { startX: -0.68, endX: 0.34, baseY: 0.3, ampY: -0.12, colorIdx: 2 },
    { startX: 0.08, endX: 0.78, baseY: 0.24, ampY: 0.11, colorIdx: 3 },
    { startX: -0.44, endX: 0.5, baseY: 0.06, ampY: 0.12, colorIdx: 4 },
  ];
  const beds: PlantedBedLayout[] = bedConfigs.map((cfg) => {
    const bedRng = createSeededRng(cfg.seed);
    const cushions: BedCushion[] = [];
    const cushionCount = 30;
    for (let i = 0; i < cushionCount; i += 1) {
      const angle = (i / cushionCount) * Math.PI * 2 + (bedRng() - 0.5) * 0.42;
      const dist = Math.sqrt(bedRng()) * 0.88;
      cushions.push({
        nx: Math.cos(angle) * dist,
        ny: Math.sin(angle) * dist,
        nrx: 0.16 + bedRng() * 0.15,
        nry: 0.3 + bedRng() * 0.24,
        rot: (bedRng() - 0.5) * 0.35,
        colorIdx: i % 3,
        snowCap: i % 2 === 0,
        brightSnow: i % 4 === 0,
      });
    }

    // Group blooms into denser odd-number painterly clumps instead of evenly spaced dots
    const clusters: BedFlowerCluster[] = [];
    for (const band of driftBandDefs) {
      const clumpCenters = 5;
      for (let c = 0; c < clumpCenters; c += 1) {
        const t = c / Math.max(1, clumpCenters - 1);
        const coreX = band.startX + (band.endX - band.startX) * t + (bedRng() - 0.5) * 0.08;
        const coreY = band.baseY + Math.sin(t * Math.PI) * band.ampY + (bedRng() - 0.5) * 0.1;
        const subCount = c % 2 === 0 ? 3 : 5;
        for (let s = 0; s < subCount; s += 1) {
          const nx = coreX + (bedRng() - 0.5) * 0.16;
          const ny = coreY + (bedRng() - 0.5) * 0.16;
          const petals = Array.from({ length: 4 }, () => ({
            dx: (bedRng() - 0.5) * 7.2,
            dy: (bedRng() - 0.5) * 4.4,
            r: 2.3 + bedRng() * 1.6,
          }));
          clusters.push({
            nx,
            ny,
            colorIdx: (band.colorIdx + (s === 2 ? 1 : 0)) % 5,
            groundIdx: (c + s + band.colorIdx) % 3,
            hasCenter: s === 0,
            petals,
          });
        }
      }
    }

    const edgeBlades: BedGrassBlade[] = [];
    for (let k = 0; k < 20; k += 1) {
      const a = -Math.PI + (k / 19) * Math.PI * 1.12 - 0.06;
      edgeBlades.push({
        nx: Math.cos(a) * 0.92,
        ny: Math.sin(a) * 0.88,
        midDx: (bedRng() - 0.5) * 5,
        tipDx: (bedRng() - 0.5) * 6.5,
        height: 6 + bedRng() * 7.5,
      });
    }

    return {
      cx: cfg.cx,
      cy: cfg.cy,
      rx: cfg.rx,
      ry: cfg.ry,
      rot: cfg.rot,
      cushions,
      clusters,
      winterClusterCount: Math.floor(clusters.length * 0.45),
      edgeBlades,
    };
  });

  // Sweeping upper-lawn & midground clustered wildflower drifts (odd-number clumps, never sprinkled dots)
  const driftRibbons = [
    { x0: 0.02, x1: 0.32, yBase: 0.48, yAmp: 0.022, bandSpread: 0.03, clumps: 7, perClump: 5, colorOffset: 0 },
    { x0: 0.04, x1: 0.26, yBase: 0.525, yAmp: -0.014, bandSpread: 0.024, clumps: 5, perClump: 5, colorOffset: 1 },
    { x0: 0.32, x1: 0.72, yBase: 0.455, yAmp: 0.015, bandSpread: 0.022, clumps: 7, perClump: 5, colorOffset: 2 },
    { x0: 0.6, x1: 0.96, yBase: 0.51, yAmp: -0.018, bandSpread: 0.032, clumps: 7, perClump: 5, colorOffset: 3 },
    { x0: 0.66, x1: 0.95, yBase: 0.565, yAmp: 0.018, bandSpread: 0.028, clumps: 7, perClump: 5, colorOffset: 0 },
    { x0: 0.68, x1: 0.94, yBase: 0.67, yAmp: 0.014, bandSpread: 0.022, clumps: 5, perClump: 5, colorOffset: 4 },
    { x0: 0.04, x1: 0.28, yBase: 0.74, yAmp: 0.016, bandSpread: 0.024, clumps: 5, perClump: 5, colorOffset: 1 },
  ];
  const upperFlowerDrifts: UpperFlowerDriftSpec[] = driftRibbons.map((ribbon) => {
    const dots: FlowerDriftDot[] = [];
    for (let c = 0; c < ribbon.clumps; c += 1) {
      const t = c / Math.max(1, ribbon.clumps - 1);
      const cx = ribbon.x0 + (ribbon.x1 - ribbon.x0) * t + (rng() - 0.5) * 0.018;
      const cy =
        ribbon.yBase +
        Math.sin(t * Math.PI) * ribbon.yAmp +
        (rng() - 0.5) * ribbon.bandSpread * 0.45;
      const baseColor = (ribbon.colorOffset + c) % 5;
      for (let j = 0; j < ribbon.perClump; j += 1) {
        const ang = (j / ribbon.perClump) * Math.PI * 2 + rng() * 0.8;
        const rad = 0.004 + rng() * 0.014;
        dots.push({
          x: cx + Math.cos(ang) * rad * 1.4,
          y: cy + Math.sin(ang) * rad * 0.7,
          radius: 2.3 + rng() * 2.1,
          colorIdx: (baseColor + (j % 3 === 0 ? 1 : 0)) % 5,
          hasCenter: j < 2,
        });
      }
    }
    return { dots };
  });

  // Charming flower & pebble edging hugging both sides of the narrower S-curve stepping-stone path
  const pathEdgingFlowers: PathEdgingSpec[] = [];
  const edgingSteps = 15;
  for (let i = 0; i < edgingSteps; i += 1) {
    const t = 0.05 + (i / (edgingSteps - 1)) * 0.88;
    const sample = samplePathPoint(t);
    for (const side of [-1, 1] as const) {
      const edgeOffset = sample.halfW * (1.12 + rng() * 0.34);
      const fx = sample.x + sample.nx * side * edgeOffset + (rng() - 0.5) * 0.01;
      const fy = sample.y + sample.ny * side * edgeOffset * 0.65 + (rng() - 0.5) * 0.008;
      if (isInsidePond(fx, fy, 1.08)) continue;
      pathEdgingFlowers.push({
        x: fx,
        y: fy,
        scale: (0.72 + (1 - t) * 0.38) * (0.85 + rng() * 0.3),
        colorIdx: (i + (side > 0 ? 2 : 0)) % 5,
        isPebble: (i + (side > 0 ? 1 : 0)) % 4 === 3,
      });
    }
  }

  // Scattered subtle meadow grass tufts and fallen petal flecks
  const grassTufts: GrassTuftSpec[] = [];
  for (let i = 0; i < 44; i += 1) {
    const gx = 0.03 + rng() * 0.94;
    const gy = 0.43 + rng() * 0.52;
    grassTufts.push({
      x: gx,
      y: gy,
      scale: 0.65 + rng() * 0.6,
      lean: (rng() - 0.5) * 0.5,
      petalColorIdx: i % 5,
    });
  }

  const snowSparkles: SnowSparkleSpec[] = Array.from({ length: 28 }, () => ({
    x: 0.04 + rng() * 0.92,
    y: 0.41 + rng() * 0.54,
    phase: rng() * Math.PI * 2,
    size: 2.2 + rng() * 2.6,
  }));

  const makeBushBlooms = (seed: number) => {
    const bRng = createSeededRng(seed);
    return Array.from({ length: 4 }, () => ({
      dx: (bRng() - 0.5) * 1.25,
      dy: -(0.25 + bRng() * 0.52),
    }));
  };

  // Midground authored storybook props & decorative greenery (pulled closer to path, beds, & focal arbor/cottage;
  // all clear of anchors, beds, & pond, with odd-number shrub (7) and rock (3) groupings)
  const props: GardenPropSpec[] = [
    { kind: 'arbor', x: 0.825, y: 0.455, scale: 0.92, variant: 0 },
    { kind: 'bush', x: 0.245, y: 0.468, scale: 0.78, variant: 1, bloomOffsets: makeBushBlooms(8201) },
    { kind: 'bush', x: 0.155, y: 0.475, scale: 0.84, variant: 0, bloomOffsets: makeBushBlooms(8202) },
    { kind: 'birdhouse', x: 0.915, y: 0.465, scale: 0.84, variant: 0 },
    { kind: 'rockCluster', x: 0.34, y: 0.465, scale: 0.74, variant: 0 },
    { kind: 'bush', x: 0.06, y: 0.485, scale: 0.86, variant: 2, bloomOffsets: makeBushBlooms(8203) },
    { kind: 'bush', x: 0.945, y: 0.515, scale: 0.88, variant: 0, bloomOffsets: makeBushBlooms(8204) },
    { kind: 'lantern', ...EAST_LANTERN_PROP, variant: 1 },
    { kind: 'rockCluster', x: 0.065, y: 0.535, scale: 0.82, variant: 1 },
    { kind: 'bench', x: 0.715, y: 0.555, scale: 0.92, variant: 0 },
    { kind: 'bush', x: 0.675, y: 0.575, scale: 0.86, variant: 1, bloomOffsets: makeBushBlooms(8205) },
    { kind: 'wateringCan', x: 0.05, y: 0.83, scale: 0.92, variant: 0 },
    { kind: 'signpost', x: 0.365, y: 0.705, scale: 0.88, variant: 0 },
    { kind: 'bush', x: 0.97, y: 0.85, scale: 0.94, variant: 2, bloomOffsets: makeBushBlooms(8206) },
    { kind: 'bush', x: 0.025, y: 0.62, scale: 0.98, variant: 1, bloomOffsets: makeBushBlooms(8207) },
    { kind: 'lantern', x: 0.345, y: 0.845, scale: 0.98, variant: 0 },
    { kind: 'rockCluster', x: 0.66, y: 0.95, scale: 0.94, variant: 2 },
  ];

  const particles: ParticleSeedSpec[] = Array.from({ length: 44 }, (_, i) => ({
    seedX: rng(),
    seedY: rng(),
    speed: 0.015 + rng() * 0.03,
    drift: rng() * Math.PI * 2,
    size: 2.0 + rng() * 3.3,
    alt: i % 2 === 1,
  }));

  const butterflies: ButterflySpec[] = [
    { cx: 0.24, cy: 0.55, rx: 0.065, ry: 0.035, speed: 0.52, phase: 0.4, colorIdx: 0 },
    { cx: 0.67, cy: 0.6, rx: 0.07, ry: 0.04, speed: 0.44, phase: 2.3, colorIdx: 1 },
    { cx: 0.84, cy: 0.5, rx: 0.055, ry: 0.03, speed: 0.48, phase: 4.1, colorIdx: 2 },
  ];

  const bees: BeeSpec[] = [
    { cx: 0.19, cy: 0.61, rx: 0.04, ry: 0.022, speed: 1.05, phase: 1.1 },
    { cx: 0.58, cy: 0.65, rx: 0.036, ry: 0.02, speed: 0.95, phase: 3.7 },
  ];

  const skyBirds: SkyBirdSpec[] = [
    { baseX: 0.35, y: 0.16, speed: 0.011, scale: 0.95, phase: 0.2 },
    { baseX: 0.39, y: 0.145, speed: 0.011, scale: 0.78, phase: 1.4 },
    { baseX: 0.72, y: 0.2, speed: 0.0085, scale: 0.72, phase: 2.7 },
  ];

  return {
    clouds,
    stars,
    distantTrees,
    beds,
    upperFlowerDrifts,
    pathEdgingFlowers,
    grassTufts,
    snowSparkles,
    props,
    particles,
    butterflies,
    bees,
    skyBirds,
  };
}

let cachedDecorationLayout: GardenDecorationLayout | null = null;

/** Deterministic, precomputed storybook garden decoration layout (allocated once). */
export function getGardenDecorationLayout(): GardenDecorationLayout {
  if (!cachedDecorationLayout) {
    cachedDecorationLayout = buildGardenDecorationLayout();
  }
  return cachedDecorationLayout;
}

/* -------------------------------------------------------------------------- */
/*  Picture-Book Gouache / Watercolor Brushstroke Texture Engine              */
/* -------------------------------------------------------------------------- */

/**
 * Traces a hand-painted organic closed contour using deterministic multi-harmonic
 * wobble so shapes have irregular painterly edges instead of geometric circles/ovals.
 */
function traceOrganicContour(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  wobble = 0.14,
  points = 12,
): void {
  const safeRx = Math.max(0.5, rx);
  const safeRy = Math.max(0.5, ry);
  const p1 = (seed * 1.6180339) % (Math.PI * 2);
  const p2 = (seed * 2.7182818) % (Math.PI * 2);
  const p3 = (seed * 3.1415926) % (Math.PI * 2);

  const vertsX: number[] = [];
  const vertsY: number[] = [];
  for (let i = 0; i < points; i += 1) {
    const a = (i / points) * Math.PI * 2;
    const n =
      Math.sin(a * 2 + p1) * 0.45 +
      Math.sin(a * 3 - p2) * 0.35 +
      Math.cos(a * 5 + p3) * 0.2;
    const f = 1 + n * wobble;
    vertsX.push(cx + Math.cos(a) * safeRx * f);
    vertsY.push(cy + Math.sin(a) * safeRy * f);
  }

  ctx.beginPath();
  const lastX = (vertsX[points - 1] + vertsX[0]) * 0.5;
  const lastY = (vertsY[points - 1] + vertsY[0]) * 0.5;
  ctx.moveTo(lastX, lastY);
  for (let i = 0; i < points; i += 1) {
    const next = (i + 1) % points;
    const midX = (vertsX[i] + vertsX[next]) * 0.5;
    const midY = (vertsY[i] + vertsY[next]) * 0.5;
    ctx.quadraticCurveTo(vertsX[i], vertsY[i], midX, midY);
  }
  ctx.closePath();
}

/**
 * Paints a layered translucent watercolor wash fill with:
 * - Wet-on-wet bleeding under-wash
 * - 2-3 translucent layered glazes so cold-press paper luminosity shines through
 * - Edge darkening where pigment pools at wash boundaries
 * - Optional crisp hard edge where a wash dried against dry paper
 */
function drawGouacheWash(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  baseColor: string,
  altColor: string,
  rimColor: string,
  seed: number,
  options?: {
    highlightColor?: string;
    wobble?: number;
    alpha?: number;
    rimAlpha?: number;
    rimWidth?: number;
    points?: number;
    hardEdge?: boolean;
  },
): void {
  const safeRx = Math.max(0.6, rx);
  const safeRy = Math.max(0.6, ry);
  const wobble = options?.wobble ?? 0.14;
  const alpha = options?.alpha ?? 0.84;
  const rimAlpha = options?.rimAlpha ?? 0.28;
  const rimWidth = options?.rimWidth ?? Math.max(0.85, Math.min(safeRx, safeRy) * 0.085);
  const points = options?.points ?? 12;

  ctx.save();

  // 1. Wet-on-wet bleeding outer bloom slightly beyond core contour
  ctx.globalAlpha = alpha * 0.26;
  ctx.fillStyle = altColor;
  traceOrganicContour(ctx, cx, cy, safeRx * 1.09, safeRy * 1.09, seed + 17, wobble * 1.2, points);
  ctx.fill();

  // 2. First translucent glaze (lets warm cold-press paper glow through)
  ctx.globalAlpha = alpha * 0.62;
  ctx.fillStyle = baseColor;
  traceOrganicContour(ctx, cx, cy, safeRx, safeRy, seed, wobble, points);
  ctx.fill();

  // 3. Second shifted translucent glaze building watercolor depth & hue variation
  ctx.globalAlpha = alpha * 0.36;
  ctx.fillStyle = options?.highlightColor ?? altColor;
  traceOrganicContour(
    ctx,
    cx - safeRx * 0.16,
    cy - safeRy * 0.15,
    safeRx * 0.72,
    safeRy * 0.66,
    seed + 31,
    wobble * 1.18,
    10,
  );
  ctx.fill();

  // 4. Third pooled lower-right shadow glaze
  ctx.globalAlpha = alpha * 0.28;
  ctx.fillStyle = rimColor;
  traceOrganicContour(
    ctx,
    cx + safeRx * 0.16,
    cy + safeRy * 0.2,
    safeRx * 0.62,
    safeRy * 0.52,
    seed + 53,
    wobble,
    10,
  );
  ctx.fill();

  // 5. Capillary edge darkening where pigment pools along dried wash boundaries
  if (rimAlpha > 0.01) {
    ctx.globalAlpha = alpha * rimAlpha * 0.65;
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = rimWidth * 1.65;
    traceOrganicContour(ctx, cx, cy, safeRx * 0.99, safeRy * 0.99, seed, wobble, points);
    ctx.stroke();

    ctx.globalAlpha = alpha * Math.min(0.6, rimAlpha * 1.2);
    ctx.lineWidth = Math.max(0.65, rimWidth * 0.65);
    traceOrganicContour(ctx, cx, cy, safeRx * 0.995, safeRy * 0.995, seed, wobble, points);
    ctx.stroke();
  }

  // 6. Occasional deliberate hard edge where a wash dried against dry cold-press paper
  if (options?.hardEdge) {
    const startAng = ((seed % 11) / 11) * Math.PI * 2;
    const endAng = startAng + Math.PI * 0.72;
    ctx.globalAlpha = alpha * Math.min(0.55, rimAlpha * 1.55);
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = Math.max(0.8, rimWidth * 0.85);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(cx, cy, safeRx * 0.98, safeRy * 0.98, 0, startAng, endAng);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Paints a single tapered, slightly curved dry-brush stroke.
 * Wider/textured strokes split into broken dry-brush bristle slivers so cold-press
 * paper tooth breathes through the brushstroke (for grass, trees, and hill ridges).
 */
function drawDryBrushDab(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  halfWidth: number,
  angle: number,
  color: string,
  alpha = 0.85,
  bend = 0.16,
  broken?: boolean,
): void {
  const len = Math.max(0.8, length);
  const hw = Math.max(0.4, halfWidth);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const nx = -sin;
  const ny = cos;

  const isBroken = broken ?? (len >= 11 && hw >= 1.55);
  const mainHw = isBroken ? hw * 0.64 : hw;

  const x0 = x - cos * len * 0.5;
  const y0 = y - sin * len * 0.5;
  const x1 = x + cos * len * 0.5;
  const y1 = y + sin * len * 0.5;

  const midX = x + nx * len * bend;
  const midY = y + ny * len * bend;

  ctx.fillStyle = color;
  ctx.globalAlpha = isBroken ? alpha * 0.82 : alpha;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(midX + nx * mainHw, midY + ny * mainHw, x1, y1);
  ctx.quadraticCurveTo(midX - nx * mainHw, midY - ny * mainHw, x0, y0);
  ctx.closePath();
  ctx.fill();

  // Split-bristle dry-brush streaks leaving tiny unpainted paper-tooth gaps along the stroke
  if (isBroken) {
    const gap = hw * 0.72;
    const subHw = hw * 0.28;
    const bx0 = x - cos * len * 0.34 + nx * gap;
    const by0 = y - sin * len * 0.34 + ny * gap;
    const bx1 = x + cos * len * 0.46 + nx * gap;
    const by1 = y + sin * len * 0.46 + ny * gap;
    const bMidX = midX + nx * gap;
    const bMidY = midY + ny * gap;
    ctx.globalAlpha = alpha * 0.58;
    ctx.beginPath();
    ctx.moveTo(bx0, by0);
    ctx.quadraticCurveTo(bMidX + nx * subHw, bMidY + ny * subHw, bx1, by1);
    ctx.quadraticCurveTo(bMidX - nx * subHw, bMidY - ny * subHw, bx0, by0);
    ctx.closePath();
    ctx.fill();

    const cx0 = x - cos * len * 0.44 - nx * (gap * 0.82);
    const cy0 = y - sin * len * 0.44 - ny * (gap * 0.82);
    const cx1 = x + cos * len * 0.24 - nx * (gap * 0.82);
    const cy1 = y + sin * len * 0.24 - ny * (gap * 0.82);
    const cMidX = midX - nx * (gap * 0.82);
    const cMidY = midY - ny * (gap * 0.82);
    ctx.globalAlpha = alpha * 0.48;
    ctx.beginPath();
    ctx.moveTo(cx0, cy0);
    ctx.quadraticCurveTo(cMidX + nx * subHw, cMidY + ny * subHw, cx1, cy1);
    ctx.quadraticCurveTo(cMidX - nx * subHw, cMidY - ny * subHw, cx0, cy0);
    ctx.closePath();
    ctx.fill();
  }
}

export interface SkyHoleSpec {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export interface CanopyClusterSpec {
  x: number;
  y: number;
  rx: number;
  ry: number;
  seedOffset: number;
}

export interface OuterSprigSpec {
  x: number;
  y: number;
  len: number;
  hw: number;
  angle: number;
  isHighlight: boolean;
}

export interface BrokenCanopyPlan {
  clusters: readonly CanopyClusterSpec[];
  skyHoles: readonly SkyHoleSpec[];
  outerSprigs: readonly OuterSprigSpec[];
}

/**
 * Generates an asymmetric, broken watercolor tree canopy plan with irregular sub-clusters,
 * explicit negative-space sky holes inside the crown, and wispy outer leaf-tip sprigs
 * (eliminates round cartoon lollipop silhouettes).
 */
export function buildBrokenCanopyPlan(
  cx: number,
  cy: number,
  radius: number,
  stage: GrowthStage,
  seed: number,
): BrokenCanopyPlan {
  const r = Math.max(6, radius);
  const rng = createSeededRng(seed + 409);
  const clusters: CanopyClusterSpec[] = [];

  // 1. Core & lower-center clusters covering the trunk-and-branch forks so branches emerge from foliage
  const coreCount = stage >= 3 ? 4 : 3;
  for (let c = 0; c < coreCount; c += 1) {
    const u = coreCount > 1 ? c / (coreCount - 1) - 0.5 : 0;
    const px = cx + u * r * 0.64 + (rng() - 0.5) * r * 0.18;
    const py = cy + r * (0.04 + (c % 2 === 0 ? 0.16 : 0.02)) + (rng() - 0.5) * r * 0.14;
    const rx = r * (0.44 + rng() * 0.16);
    const ry = rx * (0.72 + rng() * 0.22);
    clusters.push({
      x: px,
      y: py,
      rx,
      ry,
      seedOffset: c * 53 + 7,
    });
  }

  // 2. Asymmetric overlapping outer & upper crown lobes (broken silhouette, never a round lollipop)
  const outerCount = Math.max(7, stage + 6);
  const tilt = (rng() - 0.5) * 0.48;
  for (let i = 0; i < outerCount; i += 1) {
    const baseAngle = (i / outerCount) * Math.PI * 2 + tilt;
    const angle = baseAngle + (rng() - 0.5) * 0.52;
    const isMajor = i % 3 !== 2;
    const dist = r * (isMajor ? 0.28 + rng() * 0.26 : 0.5 + rng() * 0.28);
    const rx = r * (isMajor ? 0.42 + rng() * 0.18 : 0.21 + rng() * 0.1);
    const ry = rx * (0.7 + rng() * 0.28);
    // Slight upward lift on upper lobes, natural bough sprawl laterally
    const px = cx + Math.cos(angle) * dist * 1.1;
    const py = cy + Math.sin(angle) * dist * 0.72 - (Math.sin(angle) < 0 ? r * 0.1 : 0);
    clusters.push({
      x: px,
      y: py,
      rx,
      ry,
      seedOffset: (i + coreCount) * 71 + 13,
    });
  }

  // Carve fewer, smaller negative-space sky holes tucked into the upper/mid-outer crown (clear of fork core)
  const holeCount = stage >= 4 ? 3 : 2;
  const skyHoles: SkyHoleSpec[] = [];
  for (let h = 0; h < holeCount; h += 1) {
    const ang = -Math.PI * 0.88 + (h / Math.max(1, holeCount - 1)) * Math.PI * 0.76 + (rng() - 0.5) * 0.2;
    const dist = r * (0.42 + rng() * 0.24);
    skyHoles.push({
      x: cx + Math.cos(ang) * dist,
      y: cy + Math.sin(ang) * dist * 0.68 - r * 0.06,
      rx: Math.max(2.3, r * (0.068 + rng() * 0.036)),
      ry: Math.max(1.8, r * (0.052 + rng() * 0.026)),
    });
  }

  // Irregular wispy outer leaf-tip sprigs breaking the silhouette perimeter
  const sprigCount = Math.max(5, stage + 5);
  const outerSprigs: OuterSprigSpec[] = [];
  for (let s = 0; s < sprigCount; s += 1) {
    const ang = (s / sprigCount) * Math.PI * 2 + (rng() - 0.5) * 0.42;
    const dist = r * (0.78 + rng() * 0.3);
    const len = r * (0.28 + rng() * 0.22);
    outerSprigs.push({
      x: cx + Math.cos(ang) * dist * 1.08,
      y: cy + Math.sin(ang) * dist * 0.74,
      len,
      hw: len * (0.22 + rng() * 0.12),
      angle: ang + (rng() - 0.5) * 0.36,
      isHighlight: Math.sin(ang) < 0 && Math.cos(ang) < 0.35,
    });
  }

  return { clusters, skyHoles, outerSprigs };
}

function isInsideSkyHole(x: number, y: number, skyHoles: readonly SkyHoleSpec[] | undefined): boolean {
  if (!skyHoles || skyHoles.length === 0) return false;
  for (let i = 0; i < skyHoles.length; i += 1) {
    const hole = skyHoles[i];
    const dx = (x - hole.x) / hole.rx;
    const dy = (y - hole.y) / hole.ry;
    if (dx * dx + dy * dy < 1) return true;
  }
  return false;
}

/**
 * Paints a watercolor foliage mass as layered clusters of directional broken dry-brush
 * strokes in 3 harmonious hues (shadow -> midtone -> sunlit tip), with optional open-canopy
 * sky holes and subtle valley pigment granulation.
 */
function drawFoliageBrushCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  shadowColor: string,
  midColor: string,
  highlightColor: string,
  seed: number,
  strokeCount: number,
  options?: {
    baseAlpha?: number;
    fanOut?: boolean;
    dabScale?: number;
    angleBias?: number;
    openCanopy?: boolean;
    skyHoles?: readonly SkyHoleSpec[];
    granulationStrength?: number;
    softEdgeBlur?: number;
    pencilHatchColor?: string;
    pencilHatchAlpha?: number;
  },
): void {
  const safeRx = Math.max(2, rx);
  const safeRy = Math.max(2, ry);
  const rng = createSeededRng(seed);
  const baseAlpha = options?.baseAlpha ?? 1;
  const fanOut = options?.fanOut ?? true;
  const dabScale = options?.dabScale ?? 1;
  const angleBias = options?.angleBias ?? -Math.PI * 0.5;
  const openCanopy = options?.openCanopy ?? false;
  const skyHoles = options?.skyHoles;
  const granStrength = options?.granulationStrength ?? 0.08;
  const softEdgeBlur = options?.softEdgeBlur ?? 0;
  const pencilHatchColor = options?.pencilHatchColor;
  const pencilHatchAlpha = options?.pencilHatchAlpha ?? 0;

  ctx.save();

  // Layered translucent watercolor under-glazes (open-canopy trees get richer shadow->midtone->sunlit depth while respecting sky holes)
  if (openCanopy) {
    if (!isInsideSkyHole(cx, cy, skyHoles)) {
      if (softEdgeBlur > 0) {
        ctx.shadowColor = hexToRgba(shadowColor, Math.min(0.38, 0.36 * baseAlpha));
        ctx.shadowBlur = softEdgeBlur;
      }
      ctx.globalAlpha = 0.48 * baseAlpha;
      ctx.fillStyle = shadowColor;
      traceOrganicContour(ctx, cx + safeRx * 0.08, cy + safeRy * 0.1, safeRx * 0.82, safeRy * 0.78, seed + 7, 0.22, 10);
      ctx.fill();

      if (softEdgeBlur > 0) {
        ctx.shadowColor = hexToRgba(midColor, Math.min(0.34, 0.32 * baseAlpha));
        ctx.shadowBlur = softEdgeBlur * 0.85;
      }
      ctx.globalAlpha = 0.4 * baseAlpha;
      ctx.fillStyle = midColor;
      traceOrganicContour(ctx, cx - safeRx * 0.06, cy - safeRy * 0.05, safeRx * 0.72, safeRy * 0.68, seed + 19, 0.24, 10);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.globalAlpha = 0.24 * baseAlpha;
      ctx.fillStyle = highlightColor;
      traceOrganicContour(ctx, cx - safeRx * 0.16, cy - safeRy * 0.16, safeRx * 0.52, safeRy * 0.48, seed + 31, 0.24, 9);
      ctx.fill();
    }
  } else {
    if (softEdgeBlur > 0) {
      ctx.shadowColor = hexToRgba(shadowColor, Math.min(0.36, 0.34 * baseAlpha));
      ctx.shadowBlur = softEdgeBlur;
    }
    ctx.globalAlpha = 0.44 * baseAlpha;
    ctx.fillStyle = shadowColor;
    traceOrganicContour(ctx, cx + safeRx * 0.05, cy + safeRy * 0.08, safeRx * 0.86, safeRy * 0.82, seed + 7, 0.18, 10);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.globalAlpha = 0.36 * baseAlpha;
    ctx.fillStyle = midColor;
    traceOrganicContour(ctx, cx - safeRx * 0.06, cy - safeRy * 0.05, safeRx * 0.76, safeRy * 0.72, seed + 19, 0.2, 10);
    ctx.fill();
  }

  const baseLen = Math.max(4, Math.min(safeRx, safeRy) * (openCanopy ? 0.56 : 0.48)) * dabScale;
  const count = Math.max(8, Math.floor(strokeCount));

  // Layered directional broken dry-brush strokes: shadow underside -> midtone body -> sunlit crown
  for (let i = 0; i < count; i += 1) {
    const t = i / count;
    const ang = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * (openCanopy ? 1.02 : 0.96);
    const ox = Math.cos(ang) * safeRx * dist;
    const oy = Math.sin(ang) * safeRy * dist;

    // Bias shadow strokes lower-right, sunlit strokes upper-left
    let color = midColor;
    let sx = cx + ox;
    let sy = cy + oy;
    let alpha = ((openCanopy ? 0.72 : 0.62) + rng() * (openCanopy ? 0.22 : 0.24)) * baseAlpha;

    if (t < 0.34) {
      color = shadowColor;
      sx += safeRx * 0.12;
      sy += safeRy * 0.16;
      alpha *= openCanopy ? 0.94 : 0.92;
    } else if (t > (openCanopy ? 0.72 : 0.74)) {
      color = highlightColor;
      sx -= safeRx * 0.16;
      sy -= safeRy * 0.18;
      alpha *= openCanopy ? 0.88 : 0.84;
    }

    // Preserve explicit negative-space sky holes inside broken canopies
    if (isInsideSkyHole(sx, sy, skyHoles)) continue;

    const growthAngle = fanOut
      ? Math.atan2(sy - (cy + safeRy * 0.45), sx - cx) + (rng() - 0.5) * 0.65
      : angleBias + (rng() - 0.5) * 0.8;
    const len = baseLen * ((openCanopy ? 0.76 : 0.72) + rng() * (openCanopy ? 0.66 : 0.68));
    const hw = len * ((openCanopy ? 0.27 : 0.23) + rng() * (openCanopy ? 0.14 : 0.13));
    const bend = (rng() - 0.5) * 0.28;

    drawDryBrushDab(ctx, sx, sy, len, hw, growthAngle, color, alpha, bend, true);
  }

  // Subtle pigment granulation speckling settled into shaded lower foliage valleys
  if (granStrength > 0.01) {
    const speckCount = Math.min(6, Math.max(2, Math.round(count * 0.24)));
    ctx.fillStyle = shadowColor;
    for (let g = 0; g < speckCount; g += 1) {
      const gx = cx + (rng() - 0.38) * safeRx * 1.1;
      const gy = cy + (rng() - 0.25) * safeRy * 0.95;
      if (isInsideSkyHole(gx, gy, skyHoles)) continue;
      const gr = Math.max(0.8, Math.min(safeRx, safeRy) * (0.045 + rng() * 0.035));
      ctx.globalAlpha = Math.min(0.32, granStrength * 2.1 * baseAlpha);
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle colored-pencil botanical hatching over shaded foliage contours
  if (pencilHatchColor && pencilHatchAlpha > 0.05) {
    drawColoredPencilHatching(
      ctx,
      cx,
      cy,
      safeRx * 0.88,
      safeRy * 0.84,
      pencilHatchColor,
      pencilHatchAlpha,
      Math.max(4, Math.min(10, Math.round(count * 0.45))),
      -Math.PI * 0.34,
      seed + 211,
      {
        crossHatch: openCanopy,
        lineWidth: Math.max(0.6, Math.min(1.15, Math.min(safeRx, safeRy) * 0.045)),
        skyHoles,
        biasLowerRight: true,
      },
    );
  }

  ctx.restore();
}

export type SnowDriftZone = 'ground' | 'bed' | 'treeline' | 'fence' | 'crown';

export interface SnowDriftPoint {
  x: number;
  y: number;
}

export interface SnowDriftShapeSpec {
  zone: SnowDriftZone;
  cx: number;
  cy: number;
  width: number;
  height: number;
  aspectRatio: number;
  tailDirection: -1 | 1;
  asymmetry: number;
  lobeCount: number;
  liftUnderlyingWash: boolean;
  alpha: number;
  seed: number;
  crestPoints: readonly SnowDriftPoint[];
  basePoints: readonly SnowDriftPoint[];
  leeShadowPoints: readonly SnowDriftPoint[];
}

export interface WinterSnowDriftPlan {
  drifts: readonly SnowDriftShapeSpec[];
}

function buildSingleWindSweptDrift(params: {
  zone: SnowDriftZone;
  cx: number;
  cy: number;
  width: number;
  height: number;
  tailDirection: -1 | 1;
  lobeCount: number;
  liftUnderlyingWash: boolean;
  alpha: number;
  seed: number;
}): SnowDriftShapeSpec {
  const safeW = Math.max(8, params.width);
  const minAspect = params.zone === 'crown' ? 2.95 : params.zone === 'fence' ? 3.8 : 2.55;
  const safeH = Math.max(1.8, Math.min(params.height, safeW / minAspect));
  const aspectRatio = safeW / safeH;
  const rng = createSeededRng(params.seed);

  // Prevailing wind shifts the main crest windward and drags a long flattened lee tail
  const peakS = 0.21 + rng() * 0.14;
  const lobe2S = 0.5 + rng() * 0.14;
  const lobe2Amp = params.lobeCount >= 2 ? 0.46 + rng() * 0.2 : 0;
  const lobe3S = 0.72 + rng() * 0.1;
  const lobe3Amp = params.lobeCount >= 3 ? 0.26 + rng() * 0.14 : 0;
  const wobblePhase = rng() * Math.PI * 2;
  const xLeft = params.cx - safeW * 0.5;

  const crestSamples = 14;
  const crestPoints: SnowDriftPoint[] = [];
  let highestPt: SnowDriftPoint = { x: params.cx, y: params.cy };

  for (let i = 0; i < crestSamples; i += 1) {
    const u = i / (crestSamples - 1);
    const s = params.tailDirection === 1 ? u : 1 - u;

    // Asymmetric primary mound: steeper windward face, long flattened concave tail
    const primary =
      s <= peakS
        ? Math.pow(Math.max(0, s / peakS), 0.72)
        : Math.pow(Math.max(0, (1 - s) / Math.max(0.01, 1 - peakS)), 1.72);

    // Merged neighboring mounds along the drift line (smoothly capped below primary crest)
    const shoulder2 =
      lobe2Amp > 0 ? lobe2Amp * Math.exp(-Math.pow((s - lobe2S) / 0.16, 2)) : 0;
    const shoulder3 =
      lobe3Amp > 0 ? lobe3Amp * Math.exp(-Math.pow((s - lobe3S) / 0.13, 2)) : 0;
    const endFade = Math.sin(u * Math.PI);
    const mergedH = Math.min(1.06, Math.max(primary, shoulder2, shoulder3));
    const micro = Math.sin(u * Math.PI * 3.4 + wobblePhase) * 0.045 * endFade;
    const lift = Math.max(0, mergedH + micro) * safeH;

    const pt: SnowDriftPoint = {
      x: xLeft + u * safeW,
      y: params.cy + safeH * 0.18 - lift,
    };
    crestPoints.push(pt);
    if (i === 0 || pt.y < highestPt.y) highestPt = pt;
  }

  const baseSamples = 10;
  const basePoints: SnowDriftPoint[] = [];
  for (let i = 0; i < baseSamples; i += 1) {
    const u = i / (baseSamples - 1);
    const endEnv = Math.sin(u * Math.PI);
    const sag = (0.18 + 0.14 * endEnv + Math.sin(u * Math.PI * 2.5 + wobblePhase) * 0.05 * endEnv) * safeH;
    basePoints.push({
      x: xLeft + u * safeW,
      y: params.cy + sag,
    });
  }

  // Blue-violet shadow polygon concentrated on the lee flank & underside belly (leaving crest paper-white)
  const leeShadowPoints: SnowDriftPoint[] = [];
  const shadowSamples = 6;
  const leeStartU = params.tailDirection === 1 ? peakS * 0.82 : 0.04;
  const leeEndU = params.tailDirection === 1 ? 0.98 : 1 - peakS * 0.82;
  for (let i = 0; i < shadowSamples; i += 1) {
    const t = i / (shadowSamples - 1);
    const u = leeStartU + (leeEndU - leeStartU) * t;
    const crestIdx = Math.min(crestPoints.length - 1, Math.round(u * (crestPoints.length - 1)));
    const cp = crestPoints[crestIdx];
    const sink = (0.34 + 0.18 * Math.sin(t * Math.PI)) * safeH;
    leeShadowPoints.push({
      x: cp.x + params.tailDirection * safeW * 0.025,
      y: cp.y + sink,
    });
  }
  for (let i = shadowSamples - 1; i >= 0; i -= 1) {
    const t = i / (shadowSamples - 1);
    const u = leeStartU * 0.7 + (leeEndU - leeStartU * 0.7) * t;
    const endEnv = Math.sin(u * Math.PI);
    leeShadowPoints.push({
      x: xLeft + u * safeW + params.tailDirection * safeW * 0.03,
      y: params.cy + safeH * (0.28 + 0.28 * endEnv),
    });
  }

  const asymmetry = Math.abs(highestPt.x - params.cx) / Math.max(1, safeW * 0.5);

  return {
    zone: params.zone,
    cx: params.cx,
    cy: params.cy,
    width: safeW,
    height: safeH,
    aspectRatio,
    tailDirection: params.tailDirection,
    asymmetry,
    lobeCount: params.lobeCount,
    liftUnderlyingWash: params.liftUnderlyingWash,
    alpha: params.alpha,
    seed: params.seed,
    crestPoints,
    basePoints,
    leeShadowPoints,
  };
}

interface DriftZoneTemplate {
  nx: number;
  ny: number;
  wf: number;
  hf: number;
  dir: -1 | 1;
  lobes: number;
  alpha: number;
  lift?: boolean;
}

interface DriftZoneConfig {
  seedOffset: number;
  seedStep: number;
  jitterX: number;
  jitterY: number;
  jitterW: number;
  jitterH: number;
  minHeight?: number;
  defaultLift: boolean;
  templates: readonly DriftZoneTemplate[];
}

const DRIFT_ZONE_CONFIGS: Record<SnowDriftZone, DriftZoneConfig> = {
  bed: {
    seedOffset: 101,
    seedStep: 73,
    jitterX: 0.08,
    jitterY: 0.07,
    jitterW: 0.12,
    jitterH: 0.05,
    defaultLift: false,
    templates: [
      { nx: 0.44, ny: 0.28, wf: 0.78, hf: 0.22, dir: 1, lobes: 3, alpha: 0.9 },
      { nx: 0.34, ny: 0.64, wf: 0.56, hf: 0.19, dir: 1, lobes: 2, alpha: 0.84 },
      { nx: 0.71, ny: 0.72, wf: 0.48, hf: 0.14, dir: -1, lobes: 2, alpha: 0.82 },
    ],
  },
  treeline: {
    // Continuous merged drift lines across treeline while leaving the cottage window zone (0.82..0.925) open
    seedOffset: 211,
    seedStep: 89,
    jitterX: 0.015,
    jitterY: 0.12,
    jitterW: 0.03,
    jitterH: 0.14,
    defaultLift: false,
    templates: [
      { nx: 0.12, ny: 0.48, wf: 0.25, hf: 0.56, dir: 1, lobes: 3, alpha: 0.86 },
      { nx: 0.33, ny: 0.42, wf: 0.27, hf: 0.68, dir: 1, lobes: 3, alpha: 0.88 },
      { nx: 0.53, ny: 0.5, wf: 0.22, hf: 0.48, dir: -1, lobes: 2, alpha: 0.84 },
      { nx: 0.71, ny: 0.44, wf: 0.2, hf: 0.58, dir: 1, lobes: 2, alpha: 0.86 },
      { nx: 0.965, ny: 0.52, wf: 0.11, hf: 0.44, dir: -1, lobes: 2, alpha: 0.82 },
    ],
  },
  fence: {
    // Merged snow ridge draped across picket tops + continuous wind-swept base drift
    seedOffset: 307,
    seedStep: 52,
    jitterX: 0.05,
    jitterY: 0.02,
    jitterW: 0.08,
    jitterH: 0.08,
    minHeight: 2.6,
    defaultLift: false,
    templates: [
      { nx: 0.5, ny: 0.04, wf: 0.94, hf: 0.26, dir: 1, lobes: 3, alpha: 0.92, lift: false },
      { nx: 0.52, ny: 0.98, wf: 0.86, hf: 0.36, dir: 1, lobes: 2, alpha: 0.78, lift: true },
    ],
  },
  crown: {
    // Elongated asymmetric snow ledges resting along upper foliage/branch masses (never round caps)
    seedOffset: 409,
    seedStep: 67,
    jitterX: 0.08,
    jitterY: 0.08,
    jitterW: 0.1,
    jitterH: 0.04,
    defaultLift: false,
    templates: [
      { nx: 0.48, ny: 0.24, wf: 0.68, hf: 0.22, dir: 1, lobes: 2, alpha: 0.92 },
      { nx: 0.28, ny: 0.52, wf: 0.46, hf: 0.18, dir: -1, lobes: 1, alpha: 0.88 },
      { nx: 0.72, ny: 0.56, wf: 0.5, hf: 0.17, dir: 1, lobes: 2, alpha: 0.88 },
    ],
  },
  ground: {
    // Sweeping irregular meadow snowbanks (varying scale, aspect ratio, and flattened lee tails)
    seedOffset: 503,
    seedStep: 97,
    jitterX: 0.05,
    jitterY: 0.05,
    jitterW: 0.08,
    jitterH: 0.03,
    defaultLift: true,
    templates: [
      { nx: 0.5, ny: 0.14, wf: 0.56, hf: 0.13, dir: 1, lobes: 3, alpha: 0.76 },
      { nx: 0.2, ny: 0.52, wf: 0.42, hf: 0.16, dir: 1, lobes: 2, alpha: 0.74 },
      { nx: 0.82, ny: 0.4, wf: 0.36, hf: 0.11, dir: -1, lobes: 2, alpha: 0.72 },
      { nx: 0.38, ny: 0.84, wf: 0.48, hf: 0.12, dir: 1, lobes: 3, alpha: 0.74 },
    ],
  },
};

/**
 * Pure seeded planner for winter snow drifts across beds, distant tree line, fence,
 * meadow ground, and tree crowns. Produces asymmetric, wind-swept, merged drift shapes
 * with wide size/aspect-ratio variance instead of repeated round white pillows.
 */
export function buildWinterSnowDriftPlan(
  zone: SnowDriftZone,
  bounds: { x: number; y: number; width: number; height: number },
  seed: number,
): WinterSnowDriftPlan {
  const bw = Math.max(20, bounds.width);
  const bh = Math.max(8, bounds.height);
  const rng = createSeededRng(seed + 1907);
  const cfg = DRIFT_ZONE_CONFIGS[zone];

  const drifts = cfg.templates.map((t, i) => {
    const w = bw * (t.wf + (rng() - 0.5) * cfg.jitterW);
    const rawH = bh * (t.hf + (rng() - 0.5) * cfg.jitterH);
    const h = cfg.minHeight ? Math.max(cfg.minHeight, rawH) : rawH;
    return buildSingleWindSweptDrift({
      zone,
      cx: bounds.x + bw * (t.nx + (rng() - 0.5) * cfg.jitterX),
      cy: bounds.y + bh * (t.ny + (rng() - 0.5) * cfg.jitterY),
      width: w,
      height: h,
      tailDirection: t.dir,
      lobeCount: t.lobes,
      liftUnderlyingWash: t.lift ?? cfg.defaultLift,
      alpha: t.alpha,
      seed: seed + cfg.seedOffset + i * cfg.seedStep,
    });
  });

  return { drifts };
}

function traceClosedSmoothPoints(
  ctx: CanvasRenderingContext2D,
  pts: readonly SnowDriftPoint[],
): void {
  const n = pts.length;
  if (n < 3) return;
  ctx.beginPath();
  ctx.moveTo((pts[n - 1].x + pts[0].x) * 0.5, (pts[n - 1].y + pts[0].y) * 0.5);
  for (let i = 0; i < n; i += 1) {
    const next = pts[(i + 1) % n];
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + next.x) * 0.5, (pts[i].y + next.y) * 0.5);
  }
  ctx.closePath();
}

function drawSnowDriftShape(
  ctx: CanvasRenderingContext2D,
  drift: SnowDriftShapeSpec,
  snowShadowColor: string,
): void {
  const rng = createSeededRng(drift.seed + 17);
  const bodyPoints = [...drift.crestPoints, ...[...drift.basePoints].reverse()];
  ctx.save();

  // 1. Soft underside contact shadow beneath the drift base
  ctx.globalAlpha = drift.alpha * 0.42;
  ctx.fillStyle = snowShadowColor;
  traceClosedSmoothPoints(ctx, drift.leeShadowPoints);
  ctx.fill();

  // 2. Reserved unpainted cold-press cotton paper crest & wind-swept body
  if (drift.liftUnderlyingWash) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = drift.alpha * 0.8;
    ctx.fillStyle = '#000000';
    traceClosedSmoothPoints(ctx, bodyPoints);
    ctx.fill();
    ctx.restore();

    ctx.globalAlpha = drift.alpha * 0.28;
    ctx.fillStyle = PAPER_BASE_HEX;
    traceClosedSmoothPoints(ctx, bodyPoints);
    ctx.fill();
  } else {
    ctx.globalAlpha = drift.alpha * 0.88;
    ctx.fillStyle = PAPER_BASE_HEX;
    traceClosedSmoothPoints(ctx, bodyPoints);
    ctx.fill();
  }

  // 3. Translucent blue-violet watercolor shadow wash glazed onto the lee slope & underside trough
  //    (applied AFTER body fill so the lee flank reads clearly shaded while the windward crest stays pure paper-white)
  ctx.globalAlpha = drift.alpha * 0.36;
  ctx.fillStyle = snowShadowColor;
  traceClosedSmoothPoints(ctx, drift.leeShadowPoints);
  ctx.fill();

  ctx.globalAlpha = drift.alpha * 0.2;
  ctx.strokeStyle = snowShadowColor;
  ctx.lineWidth = Math.max(0.7, Math.min(drift.width, drift.height) * 0.09);
  traceClosedSmoothPoints(ctx, drift.leeShadowPoints);
  ctx.stroke();

  // 4. Elongated directional dry-brush paper-white highlights along sunlit windward crest + cool lee wisps
  const crestCount = 3;
  for (let i = 0; i < crestCount; i += 1) {
    const idx = Math.min(
      drift.crestPoints.length - 2,
      Math.max(1, Math.round((0.16 + i * 0.24) * (drift.crestPoints.length - 1))),
    );
    const pt = drift.crestPoints[idx];
    const next = drift.crestPoints[Math.min(drift.crestPoints.length - 1, idx + 1)];
    const slopeAng = Math.atan2(next.y - pt.y, Math.max(1, next.x - pt.x));
    drawDryBrushDab(
      ctx,
      pt.x,
      pt.y + drift.height * 0.12,
      drift.width * (0.24 + rng() * 0.14),
      Math.max(1.0, drift.height * 0.18),
      slopeAng,
      i < 2 ? PAPER_BASE_HEX : '#dce6f4',
      drift.alpha * (drift.liftUnderlyingWash ? 0.44 : 0.68),
      0.08,
      true,
    );
  }
  ctx.restore();
}

function drawWinterSnowDrifts(
  ctx: CanvasRenderingContext2D,
  zone: SnowDriftZone,
  bounds: { x: number; y: number; width: number; height: number },
  snowShadowColor: string,
  seed: number,
  tiltRad = 0,
): void {
  const plan = buildWinterSnowDriftPlan(zone, bounds, seed);
  if (Math.abs(tiltRad) > 0.005) {
    const midX = bounds.x + bounds.width * 0.5;
    const midY = bounds.y + bounds.height * 0.5;
    ctx.save();
    ctx.translate(midX, midY);
    ctx.rotate(tiltRad);
    ctx.translate(-midX, -midY);
    for (const drift of plan.drifts) {
      drawSnowDriftShape(ctx, drift, snowShadowColor);
    }
    ctx.restore();
    return;
  }
  for (const drift of plan.drifts) {
    drawSnowDriftShape(ctx, drift, snowShadowColor);
  }
}

/**
 * Paints an asymmetric wind-swept winter snow drift as reserved unpainted cold-press paper
 * paired with cool blue-violet lee/underside shadow washes (replaces round white pillows).
 */
function drawTexturedSnowPillow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  snowShadowColor: string,
  seed: number,
  alpha = 0.92,
  liftUnderlyingWash = false,
): void {
  const safeW = Math.max(6, rx * 2.15);
  const safeH = Math.max(1.8, Math.min(ry * 1.45, safeW / 2.65));
  const drift = buildSingleWindSweptDrift({
    zone: 'crown',
    cx,
    cy,
    width: safeW,
    height: safeH,
    tailDirection: seed % 3 === 0 ? -1 : 1,
    lobeCount: safeW > 22 ? 2 : 1,
    liftUnderlyingWash,
    alpha,
    seed,
  });
  drawSnowDriftShape(ctx, drift, snowShadowColor);
}

/**
 * Paints an authentic wet-on-wet watercolor backrun / cauliflower bloom:
 * a soft pushed-out luminous inner wash encircled by an irregular capillary pigment tide-line.
 */
function drawWatercolorBackrun(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tideColor: string,
  seed: number,
  alpha = 0.24,
  liftCenter = false,
): void {
  const safeRx = Math.max(4, rx);
  const safeRy = Math.max(3, ry);

  ctx.save();
  // 1. Pushed-out pale inner bloom (wet water diluting pigment outward)
  if (liftCenter) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = alpha * 0.65;
    ctx.fillStyle = '#000000';
    traceOrganicContour(ctx, cx, cy, safeRx * 0.84, safeRy * 0.84, seed + 5, 0.22, 14);
    ctx.fill();
    ctx.restore();
  } else {
    ctx.globalAlpha = alpha * 0.34;
    ctx.fillStyle = PAPER_BASE_HEX;
    traceOrganicContour(ctx, cx, cy, safeRx * 0.82, safeRy * 0.82, seed + 5, 0.22, 14);
    ctx.fill();
  }

  // 2. Feathered outer cauliflower halo
  ctx.globalAlpha = alpha * 0.42;
  ctx.strokeStyle = tideColor;
  ctx.lineWidth = Math.max(1.4, Math.min(safeRx, safeRy) * 0.14);
  traceOrganicContour(ctx, cx, cy, safeRx, safeRy, seed, 0.24, 16);
  ctx.stroke();

  // 3. Crisp dark capillary pigment tide-line on the drying perimeter
  ctx.globalAlpha = alpha * 0.72;
  ctx.lineWidth = Math.max(0.7, Math.min(safeRx, safeRy) * 0.045);
  traceOrganicContour(ctx, cx, cy, safeRx * 1.02, safeRy * 1.02, seed, 0.24, 16);
  ctx.stroke();
  ctx.restore();
}

function hexToRgba(hex: string, alpha: number): string {
  if (!hex.startsWith('#') || hex.length !== 7) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return hex;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

/** Softens any hex pigment toward warm watercolor paper so blooms harmonize with the backgrounds. */
function muteWatercolorHex(hex: string, paperBlend = 0.28): string {
  if (!hex.startsWith('#') || hex.length !== 7) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return hex;
  const t = Math.max(0, Math.min(0.65, paperBlend));
  const mr = Math.round(r * (1 - t) + 239 * t);
  const mg = Math.round(g * (1 - t) + 230 * t);
  const mb = Math.round(b * (1 - t) + 216 * t);
  return `#${mr.toString(16).padStart(2, '0')}${mg.toString(16).padStart(2, '0')}${mb.toString(16).padStart(2, '0')}`;
}

/** Paints a translucent watercolor wash with feathered shadow-blur edges that bleed gently into paper. */
function drawSoftWatercolorWash(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  alpha: number,
  blurPx: number,
  seed: number,
): void {
  const safeRx = Math.max(1.5, rx);
  const safeRy = Math.max(1.5, ry);
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = Math.max(0.05, Math.min(0.85, alpha));
  ctx.shadowColor = hexToRgba(color, Math.min(0.45, alpha * 0.88));
  ctx.shadowBlur = Math.max(0, blurPx);
  traceOrganicContour(ctx, cx, cy, safeRx, safeRy, seed, 0.2, 11);
  ctx.fill();
  ctx.restore();
}

/**
 * Paints delicate directional colored-pencil hatching marks across foliage, bark,
 * or botanical silhouettes so user-planted flora shares the hand-drawn texture of
 * the seasonal watercolor backgrounds without heavy outlines.
 */
function drawColoredPencilHatching(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  alpha: number,
  strokeCount: number,
  angle: number,
  seed: number,
  options?: {
    crossHatch?: boolean;
    lineWidth?: number;
    skyHoles?: readonly SkyHoleSpec[];
    biasLowerRight?: boolean;
  },
): void {
  const safeRx = Math.max(2, rx);
  const safeRy = Math.max(2, ry);
  const count = Math.max(3, Math.floor(strokeCount));
  const rng = createSeededRng(seed);
  const lineWidth = Math.max(0.55, Math.min(1.6, options?.lineWidth ?? 0.85));
  const biasLowerRight = options?.biasLowerRight ?? true;
  const skyHoles = options?.skyHoles;
  const baseStrokeLen = Math.max(3.5, Math.min(safeRx, safeRy) * 0.56);

  const drawPass = (passAngle: number, passCount: number, passAlpha: number) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = Math.max(0.09, Math.min(0.42, passAlpha));
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let drawn = 0;

    for (let i = 0; i < passCount; i += 1) {
      const a = rng() * Math.PI * 2;
      const rDist = Math.sqrt(rng()) * 0.88;
      let sx = cx + Math.cos(a) * safeRx * rDist;
      let sy = cy + Math.sin(a) * safeRy * rDist;
      if (biasLowerRight && i < passCount * 0.65) {
        sx += safeRx * 0.14;
        sy += safeRy * 0.16;
      }
      if (isInsideSkyHole(sx, sy, skyHoles)) continue;

      const jitter = (rng() - 0.5) * 0.34;
      const strokeAng = passAngle + jitter;
      const len = baseStrokeLen * (0.62 + rng() * 0.68);
      const dx = Math.cos(strokeAng) * len * 0.5;
      const dy = Math.sin(strokeAng) * len * 0.5;
      const curve = (rng() - 0.5) * len * 0.24;
      const nx = -Math.sin(strokeAng);
      const ny = Math.cos(strokeAng);

      ctx.moveTo(sx - dx, sy - dy);
      ctx.quadraticCurveTo(sx + nx * curve, sy + ny * curve, sx + dx, sy + dy);
      drawn += 1;
    }

    if (drawn > 0) {
      ctx.stroke();
    }
    ctx.restore();
  };

  drawPass(angle, count, alpha);
  if (options?.crossHatch) {
    drawPass(angle + 0.58, Math.max(3, Math.round(count * 0.52)), alpha * 0.62);
  }
}

export type SkyWashColorRole = 'skyTop' | 'skyMid' | 'skyBottom' | 'sunCore';

export interface SkyWashBandSpec {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  thickness: number;
  alpha: number;
  colorRole: SkyWashColorRole;
  fadeStart: number;
  fadeEnd: number;
  upperEdge: readonly { x: number; y: number }[];
  lowerEdge: readonly { x: number; y: number }[];
}

export interface SkyDiagonalBloomSpec {
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
  alpha: number;
  colorRole: SkyWashColorRole;
  seed: number;
}

export interface SkyGranulationClumpSpec {
  x: number;
  y: number;
  rx: number;
  ry: number;
  alpha: number;
  seed: number;
}

export interface SkyWashPlan {
  bands: readonly SkyWashBandSpec[];
  diagonalBlooms: readonly SkyDiagonalBloomSpec[];
  granulationClumps: readonly SkyGranulationClumpSpec[];
}

const SEASON_SKY_SEED_OFFSET: Record<Season, number> = {
  spring: 101,
  summer: 233,
  autumn: 367,
  winter: 509,
};

/**
 * Pure seeded planner for organic, non-striped watercolor sky washes:
 * partial-width staggered bands with torn wavy contours and horizontal fades,
 * soft diagonal wet-on-wet blooms, and clumped granulation pockets.
 */
export function buildSkyWashPlan(
  width: number,
  horizonY: number,
  season: Season,
  dusk: boolean,
  seed = 1103,
): SkyWashPlan {
  const safeW = Math.max(64, width);
  const safeH = Math.max(48, horizonY);
  const rng = createSeededRng(seed + SEASON_SKY_SEED_OFFSET[season] + (dusk ? 997 : 0));

  // Staggered partial-width wash anchors (left, center, right, diagonal sweeps — never full-width stripes)
  const templates: ReadonlyArray<{
    x0Min: number;
    spanMin: number;
    spanMax: number;
    yBase: number;
    slopeSign: -1 | 1;
    thMin: number;
    thMax: number;
    alphaMin: number;
    alphaMax: number;
    colorRole: SkyWashColorRole;
  }> = [
    { x0Min: -0.05, spanMin: 0.46, spanMax: 0.66, yBase: 0.09, slopeSign: 1, thMin: 0.08, thMax: 0.14, alphaMin: 0.11, alphaMax: 0.17, colorRole: 'skyTop' },
    { x0Min: 0.36, spanMin: 0.44, spanMax: 0.66, yBase: 0.15, slopeSign: -1, thMin: 0.13, thMax: 0.22, alphaMin: 0.16, alphaMax: 0.24, colorRole: 'skyMid' },
    { x0Min: 0.08, spanMin: 0.38, spanMax: 0.56, yBase: 0.27, slopeSign: 1, thMin: 0.06, thMax: 0.1, alphaMin: 0.07, alphaMax: 0.11, colorRole: 'skyBottom' },
    { x0Min: 0.48, spanMin: 0.36, spanMax: 0.54, yBase: 0.33, slopeSign: -1, thMin: 0.14, thMax: 0.23, alphaMin: 0.12, alphaMax: 0.19, colorRole: 'skyMid' },
    { x0Min: -0.04, spanMin: 0.42, spanMax: 0.64, yBase: 0.46, slopeSign: 1, thMin: 0.16, thMax: 0.25, alphaMin: 0.15, alphaMax: 0.23, colorRole: 'skyBottom' },
    { x0Min: 0.28, spanMin: 0.4, spanMax: 0.62, yBase: 0.61, slopeSign: -1, thMin: 0.07, thMax: 0.12, alphaMin: 0.08, alphaMax: 0.14, colorRole: 'sunCore' },
    { x0Min: 0.52, spanMin: 0.38, spanMax: 0.52, yBase: 0.74, slopeSign: 1, thMin: 0.12, thMax: 0.19, alphaMin: 0.14, alphaMax: 0.22, colorRole: 'skyBottom' },
    { x0Min: -0.03, spanMin: 0.48, spanMax: 0.68, yBase: 0.85, slopeSign: -1, thMin: 0.15, thMax: 0.23, alphaMin: 0.16, alphaMax: 0.25, colorRole: 'skyBottom' },
  ];

  const duskScale = dusk ? 0.62 : 1;
  const edgePoints = 15;
  const bands: SkyWashBandSpec[] = templates.map((tpl) => {
    const jitterX = (rng() - 0.5) * 0.09;
    const rawX0 = Math.max(-0.06, Math.min(0.62, tpl.x0Min + jitterX));
    const spanFrac = Math.min(0.82, tpl.spanMin + rng() * (tpl.spanMax - tpl.spanMin));
    const x0 = rawX0 * safeW;
    const x1 = Math.min(safeW * 1.06, x0 + spanFrac * safeW);

    const yBase = Math.max(0.05, Math.min(0.92, tpl.yBase + (rng() - 0.5) * 0.07));
    const slope = tpl.slopeSign * (0.04 + rng() * 0.075);
    const y0 = yBase * safeH;
    const y1 = Math.max(safeH * 0.04, Math.min(safeH * 0.96, (yBase + slope) * safeH));

    const thickness = safeH * (tpl.thMin + rng() * (tpl.thMax - tpl.thMin));
    const alpha = (tpl.alphaMin + rng() * (tpl.alphaMax - tpl.alphaMin)) * duskScale;
    const fadeStart = 0.14 + rng() * 0.18;
    const fadeEnd = 0.14 + rng() * 0.2;

    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const p3 = rng() * Math.PI * 2;
    const tearCenter = 0.25 + rng() * 0.5;
    const tearSign = rng() > 0.5 ? 1 : -1;

    const upperEdge: { x: number; y: number }[] = [];
    const lowerEdge: { x: number; y: number }[] = [];
    for (let i = 0; i < edgePoints; i += 1) {
      const u = i / (edgePoints - 1);
      const px = x0 + (x1 - x0) * u;
      const centerY = y0 + (y1 - y0) * u;
      const spineWave =
        Math.sin(u * Math.PI * 2.1 + p1) * thickness * 0.34 +
        Math.cos(u * Math.PI * 3.7 + p2) * thickness * 0.19;

      // Torn/pinched localized indentation so top & bottom edges never stay parallel
      const tearEnv = Math.exp(-Math.pow((u - tearCenter) / 0.22, 2));
      const endTaper = 0.34 + 0.66 * Math.pow(Math.sin(u * Math.PI), 0.65);
      const topScale =
        endTaper *
        (0.55 +
          0.32 * Math.sin(u * Math.PI * 2.6 + p3) +
          0.22 * tearSign * tearEnv +
          (rng() - 0.5) * 0.26);
      const botScale =
        endTaper *
        (0.56 +
          0.3 * Math.cos(u * Math.PI * 3.1 - p2) -
          0.18 * tearSign * tearEnv +
          (rng() - 0.5) * 0.26);

      const safeTopHalf = Math.max(thickness * 0.12, thickness * 0.58 * topScale);
      const safeBotHalf = Math.max(thickness * 0.12, thickness * 0.58 * botScale);

      upperEdge.push({ x: px, y: centerY + spineWave - safeTopHalf });
      lowerEdge.push({ x: px, y: centerY + spineWave + safeBotHalf });
    }

    return {
      x0,
      x1,
      y0,
      y1,
      thickness,
      alpha,
      colorRole: tpl.colorRole,
      fadeStart,
      fadeEnd,
      upperEdge,
      lowerEdge,
    };
  });

  // Soft diagonal wet-on-wet sky blooms breaking any horizontal wash rhythm
  const bloomDefs: ReadonlyArray<{
    nx: number;
    ny: number;
    rx: number;
    ry: number;
    angleBase: number;
    colorRole: SkyWashColorRole;
  }> = [
    { nx: 0.18, ny: 0.24, rx: 0.18, ry: 0.24, angleBase: -0.34, colorRole: 'skyMid' },
    { nx: 0.47, ny: 0.32, rx: 0.21, ry: 0.26, angleBase: 0.28, colorRole: 'skyBottom' },
    { nx: 0.77, ny: 0.22, rx: 0.19, ry: 0.25, angleBase: -0.31, colorRole: 'skyTop' },
    { nx: 0.64, ny: 0.64, rx: 0.2, ry: 0.22, angleBase: 0.26, colorRole: 'sunCore' },
  ];
  const diagonalBlooms: SkyDiagonalBloomSpec[] = bloomDefs.map((bd, idx) => ({
    x: safeW * (bd.nx + (rng() - 0.5) * 0.08),
    y: safeH * (bd.ny + (rng() - 0.5) * 0.1),
    rx: Math.max(28, safeW * (bd.rx + (rng() - 0.5) * 0.04)),
    ry: Math.max(16, safeH * (bd.ry + (rng() - 0.5) * 0.05)),
    angle: bd.angleBase + (rng() - 0.5) * 0.14,
    alpha: (0.09 + rng() * 0.07) * duskScale,
    colorRole: bd.colorRole,
    seed: Math.round(seed + 701 + idx * 89 + rng() * 100),
  }));

  // Clumped pigment granulation pockets across the sky wash
  const clumpCount = 6;
  const granulationClumps: SkyGranulationClumpSpec[] = Array.from({ length: clumpCount }, (_, idx) => {
    const slotX = (idx + 0.5) / clumpCount;
    return {
      x: safeW * Math.max(0.06, Math.min(0.94, slotX + (rng() - 0.5) * 0.12)),
      y: safeH * (0.12 + rng() * 0.68),
      rx: Math.max(24, safeW * (0.07 + rng() * 0.08)),
      ry: Math.max(14, safeH * (0.12 + rng() * 0.14)),
      alpha: (0.12 + rng() * 0.11) * (dusk ? 0.72 : 1),
      seed: Math.round(seed + 919 + idx * 67 + rng() * 100),
    };
  });

  return { bands, diagonalBlooms, granulationClumps };
}

function traceBandContour(
  ctx: CanvasRenderingContext2D,
  upper: readonly { x: number; y: number }[],
  lower: readonly { x: number; y: number }[],
  offsetY = 0,
): void {
  if (upper.length < 2 || lower.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(upper[0].x, upper[0].y + offsetY);
  for (let i = 1; i < upper.length - 1; i += 1) {
    const midX = (upper[i].x + upper[i + 1].x) * 0.5;
    const midY = (upper[i].y + upper[i + 1].y) * 0.5 + offsetY;
    ctx.quadraticCurveTo(upper[i].x, upper[i].y + offsetY, midX, midY);
  }
  const uLast = upper[upper.length - 1];
  ctx.lineTo(uLast.x, uLast.y + offsetY);

  const lLast = lower[lower.length - 1];
  ctx.lineTo(lLast.x, lLast.y + offsetY);
  for (let i = lower.length - 2; i >= 1; i -= 1) {
    const midX = (lower[i].x + lower[i - 1].x) * 0.5;
    const midY = (lower[i].y + lower[i - 1].y) * 0.5 + offsetY;
    ctx.quadraticCurveTo(lower[i].x, lower[i].y + offsetY, midX, midY);
  }
  ctx.lineTo(lower[0].x, lower[0].y + offsetY);
  ctx.closePath();
}

function drawSkyWashBand(
  ctx: CanvasRenderingContext2D,
  band: SkyWashBandSpec,
  color: string,
): void {
  const transparent = hexToRgba(color, 0);
  const grad = ctx.createLinearGradient(band.x0, band.y0, band.x1, band.y1);
  grad.addColorStop(0, transparent);
  grad.addColorStop(Math.min(0.45, band.fadeStart), color);
  grad.addColorStop(Math.max(0.55, 1 - band.fadeEnd), color);
  grad.addColorStop(1, transparent);

  ctx.save();
  ctx.fillStyle = grad;

  // Soft wet-on-wet outer bleeds above and below so neither torn edge looks ruled or cut out
  ctx.globalAlpha = band.alpha * 0.32;
  traceBandContour(ctx, band.upperEdge, band.lowerEdge, -band.thickness * 0.14);
  ctx.fill();
  traceBandContour(ctx, band.upperEdge, band.lowerEdge, band.thickness * 0.14);
  ctx.fill();

  // Main irregular torn-edge wash body
  ctx.globalAlpha = band.alpha * 0.82;
  traceBandContour(ctx, band.upperEdge, band.lowerEdge, 0);
  ctx.fill();
  ctx.restore();
}

function drawSkyDiagonalBloom(
  ctx: CanvasRenderingContext2D,
  bloom: SkyDiagonalBloomSpec,
  color: string,
  tideColor: string,
): void {
  const r = Math.max(bloom.rx, bloom.ry);
  ctx.save();
  ctx.translate(bloom.x, bloom.y);
  ctx.rotate(bloom.angle);
  ctx.scale(bloom.rx / r, bloom.ry / r);

  // Soft wet-on-wet bleeding watercolor bloom (stronger off-center, feathered edge)
  const grad = ctx.createRadialGradient(-r * 0.14, -r * 0.08, r * 0.08, 0, 0, r);
  grad.addColorStop(0, hexToRgba(color, bloom.alpha * 1.15));
  grad.addColorStop(0.62, hexToRgba(color, bloom.alpha * 0.65));
  grad.addColorStop(0.88, hexToRgba(tideColor, bloom.alpha * 0.34));
  grad.addColorStop(1, hexToRgba(color, 0));

  ctx.fillStyle = grad;
  traceOrganicContour(ctx, 0, 0, r, r, bloom.seed, 0.22, 14);
  ctx.fill();
  ctx.restore();
}

/**
 * Paints a broad, gently wavering watercolor brush band along a horizontal/sloped sweep
 * (used for contour hill washes, meadow washes, and cloud washes).
 */
function drawBrushBandWash(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  color: string,
  alpha: number,
  seed: number,
): void {
  const steps = 8;
  const th = Math.max(1, thickness);
  const p1 = (seed * 1.37) % (Math.PI * 2);
  const p2 = (seed * 2.51) % (Math.PI * 2);

  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const px = x0 + (x1 - x0) * t;
    const wave = Math.sin(t * Math.PI * 2 + p1) * th * 0.22 + Math.cos(t * Math.PI * 3 + p2) * th * 0.12;
    const taper = Math.sin(t * Math.PI) * 0.35 + 0.65;
    const py = y0 + (y1 - y0) * t + wave - th * 0.5 * taper;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  for (let i = steps; i >= 0; i -= 1) {
    const t = i / steps;
    const px = x0 + (x1 - x0) * t;
    const wave = Math.sin(t * Math.PI * 2 + p1) * th * 0.22 - Math.cos(t * Math.PI * 4 + p2) * th * 0.1;
    const taper = Math.sin(t * Math.PI) * 0.35 + 0.65;
    const py = y0 + (y1 - y0) * t + wave + th * 0.5 * taper;
    ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/* -------------------------------------------------------------------------- */
/*  Cold-Press Paper Substrate, Pigment Granulation & Static Layer Caching    */
/* -------------------------------------------------------------------------- */

/** Warm unpainted 300gsm cold-press cotton watercolor paper base. */
const PAPER_BASE_HEX = '#f7f1e3';
const PAPER_SUBSTRATE_SEED = 902107;
const PAPER_TILE_SIZE = 256;

export interface PaperFiberSpec {
  clumpId: number;
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  width: number;
  alpha: number;
  isHighlight: boolean;
}

export interface PaperValleySpec {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  depth: number;
}

export interface PaperSubstrateField {
  size: number;
  seed: number;
  /** Normalized cold-press paper height in [0, 1] (low = pitted valley, high = raised tooth crest). */
  heightMap: Float32Array;
  /** Pigment granulation affinity in [0, 1] (peaks inside pitted paper valleys). */
  valleyMap: Float32Array;
  /** Seeded clumped cotton fibers (not uniform noise). */
  fibers: readonly PaperFiberSpec[];
  /** Seeded pitted cold-press valleys where water & pigment pool. */
  valleyPits: readonly PaperValleySpec[];
}

function samplePeriodicValueNoise(
  grid: Float32Array,
  period: number,
  u: number,
  v: number,
): number {
  const gx = (((u * period) % period) + period) % period;
  const gy = (((v * period) % period) + period) % period;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const fx = gx - x0;
  const fy = gy - y0;
  // Smoothstep (cubic Hermite) for organic rounded cold-press tooth rather than sharp grid noise
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const n00 = grid[y0 * period + x0];
  const n10 = grid[y0 * period + x1];
  const n01 = grid[y1 * period + x0];
  const n11 = grid[y1 * period + x1];

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * Generates a deterministic, tileable cold-press watercolor paper substrate field:
 * multi-scale rounded cotton tooth + clustered pitted valleys + clumped fibers, plus
 * a valley-concentrated pigment granulation map.
 */
export function generatePaperSubstrateField(
  size = PAPER_TILE_SIZE,
  seed = PAPER_SUBSTRATE_SEED,
): PaperSubstrateField {
  const safeSize = Math.max(16, Math.round(size));
  const rng = createSeededRng(seed);

  const makeGrid = (period: number): Float32Array => {
    const grid = new Float32Array(period * period);
    for (let i = 0; i < grid.length; i += 1) {
      grid[i] = rng();
    }
    return grid;
  };

  // Three periodic octaves (coarse pulp undulation, medium cold-press dimples, fine fibrous grain)
  const pCoarse = Math.max(4, Math.min(12, Math.round(safeSize / 24)));
  const pMed = Math.max(8, Math.min(28, Math.round(safeSize / 9)));
  const pFine = Math.max(14, Math.min(48, Math.round(safeSize / 5)));
  const coarseGrid = makeGrid(pCoarse);
  const medGrid = makeGrid(pMed);
  const fineGrid = makeGrid(pFine);
  const flocGrid = makeGrid(pFine);

  // Clustered pitted cold-press valleys (groups of 3-4 dimples per pulp hollow)
  const valleyPits: PaperValleySpec[] = [];
  const pitClusters = Math.max(6, Math.round(safeSize / 10));
  for (let c = 0; c < pitClusters; c += 1) {
    const clusterX = rng() * safeSize;
    const clusterY = rng() * safeSize;
    const pitsInCluster = 3 + (c % 2);
    for (let k = 0; k < pitsInCluster; k += 1) {
      const spread = safeSize * 0.08;
      const cx = (clusterX + (rng() - 0.5) * spread + safeSize) % safeSize;
      const cy = (clusterY + (rng() - 0.5) * spread + safeSize) % safeSize;
      const rx = (2.1 + rng() * 3.4) * (safeSize / 64);
      const ry = (1.6 + rng() * 2.8) * (safeSize / 64);
      valleyPits.push({
        cx,
        cy,
        rx: Math.min(rx, safeSize * 0.12),
        ry: Math.min(ry, safeSize * 0.11),
        depth: 0.24 + rng() * 0.28,
      });
    }
  }

  // Clumped cotton fibers: bundles of slightly curved fibers sharing clump centers & angles
  const fibers: PaperFiberSpec[] = [];
  const clumpCount = Math.max(8, Math.round(safeSize / 8));
  for (let clumpId = 0; clumpId < clumpCount; clumpId += 1) {
    const clumpX = rng() * safeSize;
    const clumpY = rng() * safeSize;
    const baseAngle = (rng() < 0.62 ? 0 : Math.PI * 0.5) + (rng() - 0.5) * 0.65;
    const fibersPerClump = 4 + (clumpId % 3);
    for (let f = 0; f < fibersPerClump; f += 1) {
      const ox = clumpX + (rng() - 0.5) * safeSize * 0.14;
      const oy = clumpY + (rng() - 0.5) * safeSize * 0.14;
      const len = (2 + rng() * 4.5) * (safeSize / 64);
      const angle = baseAngle + (rng() - 0.5) * 0.42;
      const dx = Math.cos(angle) * len;
      const dy = Math.sin(angle) * len;
      const bend = (rng() - 0.5) * len * 0.38;
      const nx = -Math.sin(angle);
      const ny = Math.cos(angle);
      fibers.push({
        clumpId,
        x0: (ox + safeSize) % safeSize,
        y0: (oy + safeSize) % safeSize,
        cx: ((ox + dx * 0.5 + nx * bend) % safeSize + safeSize) % safeSize,
        cy: ((oy + dy * 0.5 + ny * bend) % safeSize + safeSize) % safeSize,
        x1: ((ox + dx) % safeSize + safeSize) % safeSize,
        y1: ((oy + dy) % safeSize + safeSize) % safeSize,
        width: (0.35 + rng() * 0.5) * Math.max(0.75, safeSize / 128),
        alpha: 0.025 + rng() * 0.045,
        isHighlight: rng() < 0.36,
      });
    }
  }

  // Synthesize seamless heightMap combining smooth tooth octaves + pitted valley depressions
  const rawHeight = new Float32Array(safeSize * safeSize);

  for (let y = 0; y < safeSize; y += 1) {
    const v = y / safeSize;
    for (let x = 0; x < safeSize; x += 1) {
      const u = x / safeSize;
      const nCoarse = samplePeriodicValueNoise(coarseGrid, pCoarse, u, v);
      const nMed = samplePeriodicValueNoise(medGrid, pMed, u, v);
      const nFine = samplePeriodicValueNoise(fineGrid, pFine, u, v);
      const idx = y * safeSize + x;
      rawHeight[idx] = nCoarse * 0.48 + nMed * 0.36 + nFine * 0.16;
    }
  }

  // Carve toroidal pitted valleys into rawHeight so depressions have smooth concave basins
  const half = safeSize * 0.5;
  for (let p = 0; p < valleyPits.length; p += 1) {
    const pit = valleyPits[p];
    const rMaxX = Math.ceil(pit.rx * 1.4);
    const rMaxY = Math.ceil(pit.ry * 1.4);
    const invRx2 = 1 / Math.max(0.5, pit.rx * pit.rx);
    const invRy2 = 1 / Math.max(0.5, pit.ry * pit.ry);
    const cyInt = Math.round(pit.cy);
    const cxInt = Math.round(pit.cx);

    for (let dy = -rMaxY; dy <= rMaxY; dy += 1) {
      const py = ((cyInt + dy) % safeSize + safeSize) % safeSize;
      let ddy = py - pit.cy;
      if (ddy > half) ddy -= safeSize;
      else if (ddy < -half) ddy += safeSize;
      const termY = ddy * ddy * invRy2;
      if (termY >= 1.4) continue;

      for (let dx = -rMaxX; dx <= rMaxX; dx += 1) {
        const px = ((cxInt + dx) % safeSize + safeSize) % safeSize;
        let ddx = px - pit.cx;
        if (ddx > half) ddx -= safeSize;
        else if (ddx < -half) ddx += safeSize;
        const d2 = ddx * ddx * invRx2 + termY;
        if (d2 < 1.4) {
          const falloff = Math.exp(-d2 * 2.1);
          rawHeight[py * safeSize + px] -= pit.depth * falloff;
        }
      }
    }
  }

  // Normalize by mean & standard deviation so deep overlapping pits don't flatten the rest of the tooth
  let sum = 0;
  for (let i = 0; i < rawHeight.length; i += 1) {
    sum += rawHeight[i];
  }
  const mean = sum / rawHeight.length;
  let varSum = 0;
  for (let i = 0; i < rawHeight.length; i += 1) {
    const d = rawHeight[i] - mean;
    varSum += d * d;
  }
  const std = Math.max(1e-5, Math.sqrt(varSum / rawHeight.length));
  const heightMap = new Float32Array(safeSize * safeSize);
  const valleyMap = new Float32Array(safeSize * safeSize);

  for (let y = 0; y < safeSize; y += 1) {
    const v = y / safeSize;
    for (let x = 0; x < safeSize; x += 1) {
      const u = x / safeSize;
      const idx = y * safeSize + x;
      // Map roughly [-2.1σ, +2.1σ] into [0, 1] for rich, tactile cold-press valleys & crests
      const z = (rawHeight[idx] - mean) / (std * 2.1);
      const h = Math.max(0, Math.min(1, 0.5 + z * 0.5));
      heightMap[idx] = h;

      // Pigment granulation settles preferentially into pitted paper valleys with organic flocculation
      const valleyDepth = Math.pow(1 - h, 2.05);
      const floc = samplePeriodicValueNoise(flocGrid, pFine, u, v);
      const gran = valleyDepth * (0.55 + 0.45 * floc);
      valleyMap[idx] = Math.max(0, Math.min(1, gran));
    }
  }

  return {
    size: safeSize,
    seed,
    heightMap,
    valleyMap,
    fibers,
    valleyPits,
  };
}

function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

interface PaperSubstrateTiles {
  field: PaperSubstrateField;
  toothTile: HTMLCanvasElement;
  granulationTile: HTMLCanvasElement;
}

let cachedPaperSubstrates: PaperSubstrateTiles | null = null;
const paperPatternCache = new WeakMap<CanvasRenderingContext2D, CanvasPattern | null>();

function drawWrappedFiber(
  ctx: CanvasRenderingContext2D,
  fiber: PaperFiberSpec,
  size: number,
): void {
  // Handle toroidal wrap cleanly when a fiber crosses tile boundary
  const dx = fiber.x1 - fiber.x0;
  const dy = fiber.y1 - fiber.y0;
  if (Math.abs(dx) > size * 0.5 || Math.abs(dy) > size * 0.5) return;

  ctx.strokeStyle = fiber.isHighlight
    ? `rgba(255, 252, 244, ${(fiber.alpha * 1.35).toFixed(3)})`
    : `rgba(128, 112, 92, ${fiber.alpha.toFixed(3)})`;
  ctx.lineWidth = fiber.width;
  ctx.beginPath();
  ctx.moveTo(fiber.x0, fiber.y0);
  ctx.quadraticCurveTo(fiber.cx, fiber.cy, fiber.x1, fiber.y1);
  ctx.stroke();
}

/**
 * Pre-renders two seeded 256x256 seamless cold-press paper offscreen canvases once:
 * 1. `toothTile` — warm cotton paper relief with pitted valleys & clumped fibers.
 * 2. `granulationTile` — darker pigment speckling settled into paper valleys.
 */
function getPaperSubstrates(): PaperSubstrateTiles | null {
  if (cachedPaperSubstrates) return cachedPaperSubstrates;

  const size = PAPER_TILE_SIZE;
  const toothTile = createOffscreenCanvas(size, size);
  const granulationTile = createOffscreenCanvas(size, size);
  if (!toothTile || !granulationTile) return null;

  const tctx = toothTile.getContext('2d');
  const gctx = granulationTile.getContext('2d');
  if (!tctx || !gctx) return null;

  const field = generatePaperSubstrateField(size, PAPER_SUBSTRATE_SEED);

  // 1. Render cold-press paper tooth relief tile (ImageData pixel tooth in browser; vector fallback in mocks)
  if (typeof tctx.createImageData === 'function' && typeof tctx.putImageData === 'function') {
    const img = tctx.createImageData(size, size);
    const data = img.data;
    const hMap = field.heightMap;
    for (let y = 0; y < size; y += 1) {
      const yPrev = (y - 1 + size) % size;
      const yNext = (y + 1) % size;
      for (let x = 0; x < size; x += 1) {
        const xPrev = (x - 1 + size) % size;
        const xNext = (x + 1) % size;
        const idx = y * size + x;
        const h = hMap[idx];
        // Subtle directional raking light from upper-left reveals tactile 3D cold-press dimples
        const slope =
          (hMap[y * size + xNext] - hMap[y * size + xPrev]) * 0.65 +
          (hMap[yNext * size + x] - hMap[yPrev * size + x]) * 0.55;
        const shade = (h - 0.5) * 17 - slope * 13;
        const r = Math.max(198, Math.min(255, Math.round(244 + shade)));
        const g = Math.max(188, Math.min(253, Math.round(237 + shade * 1.04)));
        const b = Math.max(170, Math.min(244, Math.round(223 + shade * 1.12)));
        const off = idx * 4;
        data[off] = r;
        data[off + 1] = g;
        data[off + 2] = b;
        data[off + 3] = 255;
      }
    }
    tctx.putImageData(img, 0, 0);
  } else {
    // Fallback for lightweight canvas mocks without ImageData
    tctx.fillStyle = PAPER_BASE_HEX;
    tctx.fillRect(0, 0, size, size);
    for (let i = 0; i < field.valleyPits.length; i += 1) {
      const pit = field.valleyPits[i];
      tctx.fillStyle = `rgba(138, 122, 102, ${(pit.depth * 0.32).toFixed(3)})`;
      tctx.beginPath();
      tctx.ellipse(pit.cx, pit.cy, pit.rx, pit.ry, 0, 0, Math.PI * 2);
      tctx.fill();
    }
  }

  // Overlay seeded clumped cotton fibers onto the paper tooth tile
  tctx.lineCap = 'round';
  for (let i = 0; i < field.fibers.length; i += 1) {
    drawWrappedFiber(tctx, field.fibers[i], size);
  }

  // 2. Render pigment granulation tile (speckling concentrated strictly in pitted valleys)
  if (typeof gctx.createImageData === 'function' && typeof gctx.putImageData === 'function') {
    const img = gctx.createImageData(size, size);
    const data = img.data;
    const vMap = field.valleyMap;
    for (let i = 0; i < vMap.length; i += 1) {
      const gran = vMap[i];
      const off = i * 4;
      if (gran > 0.45) {
        // Warm neutral deep sepia-slate pigment speckling that multiplies naturally into any wash hue
        const strength = Math.min(1, (gran - 0.45) / 0.55);
        data[off] = 96;
        data[off + 1] = 94;
        data[off + 2] = 92;
        data[off + 3] = Math.round(strength * 64);
      } else {
        data[off] = 0;
        data[off + 1] = 0;
        data[off + 2] = 0;
        data[off + 3] = 0;
      }
    }
    gctx.putImageData(img, 0, 0);
  } else {
    for (let i = 0; i < field.valleyPits.length; i += 1) {
      const pit = field.valleyPits[i];
      gctx.fillStyle = `rgba(64, 68, 82, ${(pit.depth * 0.45).toFixed(3)})`;
      gctx.beginPath();
      gctx.ellipse(pit.cx, pit.cy, pit.rx * 0.85, pit.ry * 0.85, 0, 0, Math.PI * 2);
      gctx.fill();
    }
  }

  cachedPaperSubstrates = { field, toothTile, granulationTile };
  return cachedPaperSubstrates;
}

/**
 * Composites the cached cold-press paper tooth over the finished watercolor scene using
 * multiply (valley tooth & clumped fibers) + subtle overlay (raised ridge light catch)
 * so close-up tooth is tangible while full view stays luminous and hero memories stay crisp.
 */
function applyPaperGrainOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dusk: boolean,
  toothMultiplyAlpha?: number,
  toothOverlayAlpha?: number,
): void {
  if (typeof ctx.drawImage !== 'function') return;
  const substrates = getPaperSubstrates();
  if (!substrates) return;
  const tile = substrates.toothTile;

  const multAlpha = toothMultiplyAlpha ?? (dusk ? 0.2 : 0.3);
  const ovAlpha = toothOverlayAlpha ?? (dusk ? 0.06 : 0.1);

  ctx.save();
  if (typeof ctx.createPattern === 'function') {
    let pattern = paperPatternCache.get(ctx);
    if (pattern === undefined) {
      pattern = ctx.createPattern(tile, 'repeat');
      paperPatternCache.set(ctx, pattern);
    }
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = multAlpha;
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = ovAlpha;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      return;
    }
  }

  const tw = tile.width;
  const th = tile.height;
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = multAlpha;
  for (let y = 0; y < h; y += th) {
    for (let x = 0; x < w; x += tw) {
      ctx.drawImage(tile, x, y);
    }
  }
  ctx.restore();
}

export type ReservedWhiteKind = 'cloudTops' | 'waterSparkle' | 'flowerCenters' | 'snow';

export interface ReservedWhiteRegion {
  kind: ReservedWhiteKind;
  description: string;
}

export interface WatercolorBackrunSpec {
  zone: 'sky' | 'hills' | 'meadow' | 'pond';
  x: number;
  y: number;
  rx: number;
  ry: number;
  seed: number;
  alpha: number;
}

export interface WatercolorLayerPlan {
  paperBaseHex: string;
  compositing: {
    underPaper: boolean;
    toothMultiplyAlpha: number;
    toothOverlayAlpha: number;
  };
  granulationStrength: {
    sky: number;
    hills: number;
    pond: number;
    meadow: number;
    foliage: number;
  };
  reservedWhiteRegions: readonly ReservedWhiteRegion[];
  backruns: readonly WatercolorBackrunSpec[];
}

/**
 * Pure declarative watercolor layer plan for a given season, dusk state, and viewport.
 * Drives cold-press paper compositing, valley pigment granulation (strongest in sky,
 * hills, and pond; subtle in foliage), reserved paper-white highlights, and wet-on-wet backruns.
 */
export function getWatercolorLayerPlan(
  season: Season,
  dusk: boolean,
  metrics: SceneMetrics,
): WatercolorLayerPlan {
  const { width: w, height: h, horizonY, pond } = metrics;

  const reservedWhiteRegions: ReservedWhiteRegion[] = [
    { kind: 'cloudTops', description: 'Unpainted cold-press paper along sunlit upper cloud billows' },
    { kind: 'waterSparkle', description: 'Unpainted paper glints across sunlit pond ripples' },
    { kind: 'flowerCenters', description: 'Reserved warm cotton-paper centers inside blossom drifts' },
  ];
  if (season === 'winter') {
    reservedWhiteRegions.push({
      kind: 'snow',
      description: 'Reserved unpainted paper snow crests & drifts paired with blue-violet shadows',
    });
  }

  const m1 = metrics.projectPoint(0.28, 0.57);
  const m2 = metrics.projectPoint(0.76, 0.72);
  const backruns: WatercolorBackrunSpec[] = [
    { zone: 'sky', x: w * 0.34, y: horizonY * 0.44, rx: w * 0.14, ry: horizonY * 0.18, seed: 6101, alpha: dusk ? 0.14 : 0.22 },
    { zone: 'sky', x: w * 0.74, y: horizonY * 0.56, rx: w * 0.12, ry: horizonY * 0.15, seed: 6109, alpha: dusk ? 0.12 : 0.19 },
    { zone: 'hills', x: w * 0.22, y: horizonY * 0.78, rx: w * 0.13, ry: horizonY * 0.12, seed: 6203, alpha: dusk ? 0.14 : 0.24 },
    { zone: 'hills', x: w * 0.68, y: horizonY * 0.82, rx: w * 0.14, ry: horizonY * 0.11, seed: 6217, alpha: dusk ? 0.14 : 0.22 },
    { zone: 'meadow', x: m1.x, y: m1.y, rx: w * 0.13, ry: h * 0.055, seed: 6301, alpha: dusk ? 0.12 : 0.18 },
    { zone: 'meadow', x: m2.x, y: m2.y, rx: w * 0.11, ry: h * 0.048, seed: 6311, alpha: dusk ? 0.12 : 0.17 },
    { zone: 'pond', x: pond.cx - pond.rx * 0.24, y: pond.cy + pond.ry * 0.14, rx: pond.rx * 0.44, ry: pond.ry * 0.42, seed: 6401, alpha: dusk ? 0.16 : 0.26 },
    { zone: 'pond', x: pond.cx + pond.rx * 0.28, y: pond.cy - pond.ry * 0.16, rx: pond.rx * 0.36, ry: pond.ry * 0.34, seed: 6413, alpha: dusk ? 0.14 : 0.22 },
  ];

  return {
    paperBaseHex: PAPER_BASE_HEX,
    compositing: {
      underPaper: true,
      toothMultiplyAlpha: dusk ? 0.2 : 0.3,
      toothOverlayAlpha: dusk ? 0.06 : 0.1,
    },
    granulationStrength: {
      sky: dusk ? 0.14 : 0.2,
      hills: dusk ? 0.15 : 0.21,
      pond: dusk ? 0.17 : 0.24,
      meadow: dusk ? 0.09 : 0.13,
      foliage: dusk ? 0.04 : 0.06,
    },
    reservedWhiteRegions,
    backruns,
  };
}

/**
 * Stamps pre-rendered seeded pigment granulation (darker speckling settled strictly in
 * pitted cold-press paper valleys) inside the currently active clip region.
 */
function applyGranulationInClip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  strength: number,
): void {
  if (strength <= 0.01 || typeof ctx.drawImage !== 'function') return;
  const substrates = getPaperSubstrates();
  if (!substrates) return;
  const tile = substrates.granulationTile;
  const tw = tile.width;
  const th = tile.height;
  if (tw <= 0 || th <= 0) return;

  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = strength;
  const startX = Math.floor(x / tw) * tw;
  const startY = Math.floor(y / th) * th;
  for (let py = startY; py < y + h; py += th) {
    for (let px = startX; px < x + w; px += tw) {
      ctx.drawImage(tile, px, py);
    }
  }
  ctx.restore();
}

/**
 * Pure cache key for pre-rendered static watercolor layers (paper substrate,
 * granulated sky wash, granulated landscape washes). Invalidates on season,
 * dusk, viewport size, or devicePixelRatio change.
 */
export function getStaticLayerCacheKey(
  season: Season,
  dusk: boolean,
  width: number,
  height: number,
  dpr = 1,
): string {
  const safeDpr = Math.max(0.5, Math.min(2, dpr));
  const rw = Math.max(1, Math.round(width * safeDpr));
  const rh = Math.max(1, Math.round(height * safeDpr));
  return `${season}|${dusk ? 1 : 0}|${rw}x${rh}@${safeDpr.toFixed(2)}`;
}

interface StaticLayerCacheEntry {
  paperCanvas: HTMLCanvasElement;
  skyCanvas: HTMLCanvasElement;
  landscapeCanvas: HTMLCanvasElement;
}

const staticSceneCache = new Map<string, StaticLayerCacheEntry>();
let cachedSceneDimensionsKey = '';
let cachedPaperBaseCanvas: HTMLCanvasElement | null = null;

function getOrBuildPaperBaseCanvas(rw: number, rh: number, dpr: number, w: number, h: number): HTMLCanvasElement | null {
  if (cachedPaperBaseCanvas) return cachedPaperBaseCanvas;
  const paperCanvas = createOffscreenCanvas(rw, rh);
  if (!paperCanvas) return null;
  const pctx = paperCanvas.getContext('2d');
  if (!pctx) return null;

  pctx.save();
  pctx.scale(dpr, dpr);
  pctx.fillStyle = PAPER_BASE_HEX;
  pctx.fillRect(0, 0, w, h);

  // Imprint cold-press paper tooth & clumped cotton fibers right into the base sheet under all washes
  const substrates = getPaperSubstrates();
  if (substrates && typeof pctx.drawImage === 'function') {
    const tile = substrates.toothTile;
    const tw = tile.width;
    const th = tile.height;
    pctx.globalAlpha = 0.85;
    for (let y = 0; y < h; y += th) {
      for (let x = 0; x < w; x += tw) {
        pctx.drawImage(tile, x, y);
      }
    }
  }
  pctx.restore();

  cachedPaperBaseCanvas = paperCanvas;
  return paperCanvas;
}

function getStaticSceneCacheEntry(
  season: Season,
  dusk: boolean,
  metrics: SceneMetrics,
  renderStaticSky: (c: CanvasRenderingContext2D) => void,
  renderStaticLandscape: (c: CanvasRenderingContext2D) => void,
): StaticLayerCacheEntry | null {
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const rw = Math.max(1, Math.round(metrics.width * dpr));
  const rh = Math.max(1, Math.round(metrics.height * dpr));
  const dimKey = `${rw}x${rh}@${dpr.toFixed(2)}`;
  if (cachedSceneDimensionsKey !== dimKey) {
    staticSceneCache.clear();
    cachedPaperBaseCanvas = null;
    cachedSceneDimensionsKey = dimKey;
  }

  const key = getStaticLayerCacheKey(season, dusk, metrics.width, metrics.height, dpr);
  const existing = staticSceneCache.get(key);
  if (existing) return existing;

  const paperCanvas = getOrBuildPaperBaseCanvas(rw, rh, dpr, metrics.width, metrics.height);
  const skyCanvas = createOffscreenCanvas(rw, rh);
  const landscapeCanvas = createOffscreenCanvas(rw, rh);
  if (!paperCanvas || !skyCanvas || !landscapeCanvas) return null;

  const skyCtx = skyCanvas.getContext('2d');
  const landCtx = landscapeCanvas.getContext('2d');
  if (!skyCtx || !landCtx) return null;

  skyCtx.save();
  skyCtx.scale(dpr, dpr);
  renderStaticSky(skyCtx);
  skyCtx.restore();

  landCtx.save();
  landCtx.scale(dpr, dpr);
  renderStaticLandscape(landCtx);
  landCtx.restore();

  if (staticSceneCache.size >= 8) {
    const firstKey = staticSceneCache.keys().next().value;
    if (firstKey !== undefined) {
      staticSceneCache.delete(firstKey);
    }
  }

  const entry: StaticLayerCacheEntry = { paperCanvas, skyCanvas, landscapeCanvas };
  staticSceneCache.set(key, entry);
  return entry;
}

const COTTAGE_WINDOWS: readonly { wx: number; wy: number; ww: number; wh: number }[] = [
  { wx: -14, wy: -15, ww: 7.5, wh: 8 },
  { wx: 10.5, wy: -15, ww: 7.5, wh: 8 },
  { wx: -3.2, wy: -33, ww: 6.4, wh: 5.5 },
];

/** Fast, allocation-free layered warm glow (avoids creating CanvasGradients inside hot loops). */
function drawLayeredWarmGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha * 0.22;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = alpha * 0.42;
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.56, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = alpha * 0.72;
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Shared textured snow blanket draped over pitched cottage or birdhouse roofs in winter. */
function drawRoofSnowCap(
  ctx: CanvasRenderingContext2D,
  halfW: number,
  eaveY: number,
  peakY: number,
  dipY: number,
  eaveDrop: number,
  snowShadow = '#8d9ec4',
): void {
  // Soft blue-violet underside shadow
  ctx.save();
  ctx.fillStyle = snowShadow;
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.moveTo(-halfW * 0.96, eaveY + eaveDrop * 0.55);
  ctx.lineTo(0, peakY + 1.2);
  ctx.lineTo(halfW * 0.96, eaveY + eaveDrop * 0.55);
  ctx.lineTo(halfW * 0.86, eaveY + eaveDrop * 1.25);
  ctx.quadraticCurveTo(0, dipY + eaveDrop * 0.5, -halfW * 0.86, eaveY + eaveDrop * 1.25);
  ctx.closePath();
  ctx.fill();

  // Reserved warm cold-press cotton paper snow blanket (not painted stark white)
  ctx.globalAlpha = 0.94;
  ctx.fillStyle = PAPER_BASE_HEX;
  ctx.beginPath();
  ctx.moveTo(-halfW, eaveY);
  ctx.lineTo(0, peakY);
  ctx.lineTo(halfW, eaveY);
  ctx.lineTo(halfW * 0.88, eaveY + eaveDrop);
  ctx.quadraticCurveTo(0, dipY, -halfW * 0.88, eaveY + eaveDrop);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFourPointSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  fill: string,
  alpha: number,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x, y - radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.quadraticCurveTo(x, y, x, y + radius);
  ctx.quadraticCurveTo(x, y, x - radius, y);
  ctx.quadraticCurveTo(x, y, x, y - radius);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export interface CloudWashBandSpec {
  x0: number;
  y: number;
  x1: number;
  thickness: number;
  alpha: number;
  seed: number;
}

export interface CloudPaperTopSpec {
  x: number;
  y: number;
  rx: number;
  ry: number;
  seed: number;
}

export interface CloudWispSpec {
  x: number;
  y: number;
  len: number;
  hw: number;
  angle: number;
}

export interface WatercolorCloudWashPlan {
  width: number;
  height: number;
  shadowBands: readonly CloudWashBandSpec[];
  reservedPaperTops: readonly CloudPaperTopSpec[];
  wisps: readonly CloudWispSpec[];
}

/**
 * Builds a graded horizontal watercolor cloud wash plan with feathered underside shadows,
 * wind-swept wisps, and reserved paper-white sunlit upper billows (replaces round puffs).
 */
export function buildWatercolorCloudWashPlan(
  cloud: CloudSpec,
  cx: number,
  cy: number,
  scale: number,
): WatercolorCloudWashPlan {
  const s = cloud.scale * scale;
  const seedBase = Math.round(cloud.baseX * 1000 + cloud.y * 500);

  let minX = Infinity;
  let maxX = -Infinity;
  let maxR = 14;
  for (let i = 0; i < cloud.puffs.length; i += 1) {
    const p = cloud.puffs[i];
    if (p.dx - p.r < minX) minX = p.dx - p.r;
    if (p.dx + p.r > maxX) maxX = p.dx + p.r;
    if (p.r > maxR) maxR = p.r;
  }

  const width = Math.max(48, (maxX - minX) * s * 1.24);
  const height = Math.max(12, maxR * s * 1.18);
  const halfW = width * 0.5;

  // Flat-bottomed graded wet-on-wet underside shadow wash bands
  const shadowBands: CloudWashBandSpec[] = [
    {
      x0: cx - halfW * 0.96,
      y: cy + height * 0.24,
      x1: cx + halfW * 0.98,
      thickness: height * 0.42,
      alpha: 0.42,
      seed: seedBase + 11,
    },
    {
      x0: cx - halfW * 0.78,
      y: cy + height * 0.36,
      x1: cx + halfW * 0.84,
      thickness: height * 0.28,
      alpha: 0.32,
      seed: seedBase + 29,
    },
    {
      x0: cx - halfW * 0.62,
      y: cy + height * 0.08,
      x1: cx + halfW * 0.68,
      thickness: height * 0.36,
      alpha: 0.24,
      seed: seedBase + 47,
    },
  ];

  // Reserved unpainted cold-press paper sunlit top billows (elongated horizontal ridges, never circles)
  const reservedPaperTops: CloudPaperTopSpec[] = [];
  const ridgeCount = Math.max(3, Math.min(4, cloud.puffs.length));
  for (let i = 0; i < ridgeCount; i += 1) {
    const t = ridgeCount === 1 ? 0.5 : i / (ridgeCount - 1);
    const crownLift = Math.sin(t * Math.PI);
    reservedPaperTops.push({
      x: cx + (t - 0.5) * width * 0.64,
      y: cy - height * (0.06 + crownLift * 0.24),
      rx: width * (0.22 + crownLift * 0.1),
      ry: height * (0.24 + crownLift * 0.14),
      seed: seedBase + 101 + i * 31,
    });
  }

  // Wind-swept dry-brush cloud trails tapering horizontally from the flanks
  const wisps: CloudWispSpec[] = [
    {
      x: cx - halfW * 0.84,
      y: cy + height * 0.08,
      len: width * 0.34,
      hw: height * 0.14,
      angle: -0.06,
    },
    {
      x: cx + halfW * 0.88,
      y: cy + height * 0.14,
      len: width * 0.38,
      hw: height * 0.13,
      angle: 0.05,
    },
    {
      x: cx - halfW * 0.15,
      y: cy - height * 0.28,
      len: width * 0.44,
      hw: height * 0.12,
      angle: -0.04,
    },
  ];

  return { width, height, shadowBands, reservedPaperTops, wisps };
}

function drawStorybookCloud(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cloud: CloudSpec,
  scale: number,
  palette: SeasonPalette,
  dusk: boolean,
): void {
  const plan = buildWatercolorCloudWashPlan(cloud, cx, cy, scale);
  const duskScale = dusk ? 0.52 : 1;

  ctx.save();

  // 1. Soft graded wet-on-wet underside watercolor shadow bands bleeding into the sky
  for (let i = 0; i < plan.shadowBands.length; i += 1) {
    const band = plan.shadowBands[i];
    drawBrushBandWash(
      ctx,
      band.x0,
      band.y,
      band.x1,
      band.y + (i % 2 === 0 ? 1.5 : -1.2) * scale,
      band.thickness,
      palette.cloudShadow,
      band.alpha * duskScale,
      band.seed,
    );
  }

  // 2. Soft mid-body translucent watercolor glaze tying base shadow to luminous paper crest
  const midColor = dusk ? palette.cloudTop : palette.cloudTop;
  for (let i = 0; i < plan.reservedPaperTops.length; i += 1) {
    const top = plan.reservedPaperTops[i];
    ctx.fillStyle = midColor;
    ctx.globalAlpha = (dusk ? 0.34 : 0.62) * (0.9 + (i % 2) * 0.1);
    traceOrganicContour(
      ctx,
      top.x,
      top.y + top.ry * 0.32,
      top.rx * 1.12,
      top.ry * 0.92,
      top.seed + 7,
      0.19,
      12,
    );
    ctx.fill();
  }

  // 3. Reserved paper-white sunlit upper billows (unpainted cotton paper luminosity showing along top)
  const topPaperCol = dusk ? palette.cloudTop : PAPER_BASE_HEX;
  for (let i = 0; i < plan.reservedPaperTops.length; i += 1) {
    const top = plan.reservedPaperTops[i];
    ctx.fillStyle = topPaperCol;
    ctx.globalAlpha = dusk ? 0.38 : 0.86;
    traceOrganicContour(ctx, top.x, top.y, top.rx, top.ry * 0.84, top.seed, 0.21, 12);
    ctx.fill();
  }

  // 4. Broken dry-brush sunlit wind wisps feathering outward horizontally
  for (let i = 0; i < plan.wisps.length; i += 1) {
    const wisp = plan.wisps[i];
    drawDryBrushDab(
      ctx,
      wisp.x,
      wisp.y,
      wisp.len,
      wisp.hw,
      wisp.angle,
      i === 2 && !dusk ? PAPER_BASE_HEX : palette.cloudTop,
      (dusk ? 0.26 : 0.56) * (i === 2 ? 1.1 : 0.85),
      0.1,
      true,
    );
  }

  ctx.restore();
}

function getCottageLayout(metrics: SceneMetrics) {
  const pos = metrics.projectPoint(0.862, 0.428);
  const s = metrics.scale * (metrics.isPortrait ? 0.96 : 1.08);
  const bodyW = 48 * s;
  const bodyH = 27 * s;
  return {
    cx: pos.x,
    cy: pos.y,
    s,
    bodyW,
    bodyH,
    chimX: bodyW * 0.25,
    chimY: -bodyH - 14 * s,
  };
}

/** Static gouache cottage architecture (cached inside static landscape layer). */
function drawBackgroundCottageStatic(
  ctx: CanvasRenderingContext2D,
  metrics: SceneMetrics,
  palette: SeasonPalette,
  season: Season,
  dusk: boolean,
): void {
  const { cx, cy, s, bodyW, bodyH, chimX, chimY } = getCottageLayout(metrics);

  ctx.save();
  ctx.translate(cx, cy);

  // Soft cozy window glow halo behind cottage in dusk or winter
  const warmAccentStrength = dusk ? 0.68 : season === 'winter' ? 0.48 : 0.22;
  drawLayeredWarmGlow(ctx, 0, -bodyH * 0.45, 44 * s, palette.windowGlow, warmAccentStrength);

  // Hand-painted chimney wash
  ctx.fillStyle = '#928274';
  ctx.fillRect(chimX, chimY, 7.6 * s, 16 * s);
  ctx.fillStyle = '#75665a';
  ctx.fillRect(chimX + 4.8 * s, chimY, 2.8 * s, 16 * s);

  // Cottage plaster walls with soft watercolor shading (no harsh vector outline)
  ctx.fillStyle = dusk ? '#8a7f78' : palette.cottageWall;
  ctx.beginPath();
  ctx.roundRect(-bodyW * 0.5, -bodyH, bodyW, bodyH, 2 * s);
  ctx.fill();

  // Warm shaded right wall + eave shadow wash
  ctx.fillStyle = dusk ? 'rgba(42, 38, 48, 0.24)' : 'rgba(132, 108, 84, 0.16)';
  ctx.fillRect(bodyW * 0.08, -bodyH, bodyW * 0.42, bodyH);
  ctx.fillRect(-bodyW * 0.5, -bodyH, bodyW, 4.2 * s);

  // Subtle ink-touch wall corner accent
  ctx.strokeStyle = 'rgba(78, 60, 46, 0.24)';
  ctx.lineWidth = Math.max(0.7, 0.85 * s);
  ctx.beginPath();
  ctx.moveTo(-bodyW * 0.5, 0);
  ctx.lineTo(-bodyW * 0.5, -bodyH);
  ctx.moveTo(bodyW * 0.5, -bodyH);
  ctx.lineTo(bodyW * 0.5, 0);
  ctx.stroke();

  // Pitched storybook gouache roof with subtle sunlit slope wash
  ctx.fillStyle = dusk ? '#54464b' : palette.cottageRoof;
  ctx.beginPath();
  ctx.moveTo(-bodyW * 0.64, -bodyH + 2.2 * s);
  ctx.lineTo(0, -bodyH - 19 * s);
  ctx.lineTo(bodyW * 0.64, -bodyH + 2.2 * s);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = dusk ? 'rgba(240, 210, 180, 0.08)' : 'rgba(255, 240, 210, 0.16)';
  ctx.beginPath();
  ctx.moveTo(-bodyW * 0.62, -bodyH + 2 * s);
  ctx.lineTo(0, -bodyH - 18.5 * s);
  ctx.lineTo(-bodyW * 0.05, -bodyH + 2 * s);
  ctx.closePath();
  ctx.fill();

  if (season === 'winter') {
    drawRoofSnowCap(
      ctx,
      bodyW * 0.64,
      -bodyH + 2.6 * s,
      -bodyH - 19.5 * s,
      -bodyH - 9.5 * s,
      3.2 * s,
      palette.snowShadow,
    );
  }

  // Arched wooden door
  ctx.fillStyle = '#79553c';
  ctx.beginPath();
  ctx.roundRect(-4.6 * s, -12.5 * s, 9.2 * s, 12.5 * s, [4.6 * s, 4.6 * s, 0, 0]);
  ctx.fill();

  // Warm glowing mullioned windows (key warm amber accent in winter & dusk!)
  for (const win of COTTAGE_WINDOWS) {
    const wx = win.wx * s;
    const wy = win.wy * s;
    const ww = win.ww * s;
    const wh = win.wh * s;
    if (dusk || season === 'winter') {
      drawLayeredWarmGlow(
        ctx,
        wx + ww * 0.5,
        wy + wh * 0.5,
        15 * s,
        palette.windowGlow,
        dusk ? 0.74 : 0.52,
      );
    }

    ctx.fillStyle = palette.windowGlow;
    ctx.fillRect(wx, wy, ww, wh);
    ctx.strokeStyle = 'rgba(94, 70, 52, 0.72)';
    ctx.lineWidth = Math.max(0.65, 0.85 * s);
    ctx.beginPath();
    ctx.moveTo(wx + ww * 0.5, wy);
    ctx.lineTo(wx + ww * 0.5, wy + wh);
    ctx.moveTo(wx, wy + wh * 0.5);
    ctx.lineTo(wx + ww, wy + wh * 0.5);
    ctx.stroke();
  }

  ctx.restore();
}

/** Animated curling hearth smoke drifting from the cottage chimney in autumn, winter, & dusk. */
function drawBackgroundCottageSmoke(
  ctx: CanvasRenderingContext2D,
  metrics: SceneMetrics,
  season: Season,
  dusk: boolean,
  timeSec: number,
): void {
  if (season !== 'winter' && season !== 'autumn' && !dusk) return;
  const { cx, cy, s, chimX, chimY } = getCottageLayout(metrics);

  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 3; i += 1) {
    const p = (timeSec * 0.2 + i * 0.33) % 1;
    const sx = chimX + 3.5 * s + Math.sin(timeSec * 0.85 + i * 2) * 4 * s + p * 11 * s;
    const sy = chimY - 4 * s - p * 27 * s;
    const sr = (3.4 + p * 6) * s;
    ctx.fillStyle = dusk ? 'rgba(218, 222, 238, 0.28)' : 'rgba(250, 245, 236, 0.48)';
    ctx.globalAlpha = (1 - p) * (dusk ? 0.32 : 0.48);
    traceOrganicContour(ctx, sx, sy, sr, sr * 0.78, 700 + i * 19, 0.18, 8);
    ctx.fill();
  }
  ctx.restore();
}

function drawDistantTreeBrush(
  ctx: CanvasRenderingContext2D,
  tree: DistantTreeSpec,
  metrics: SceneMetrics,
  palette: SeasonPalette,
  season: Season,
  pass: 'back' | 'front',
): void {
  const pt = metrics.projectPoint(tree.x, tree.y);
  const scale = metrics.scale;
  const tw = tree.width * scale * (metrics.isPortrait ? 0.92 : 1.05);
  const th = tree.height * scale * (metrics.isPortrait ? 0.88 : 1.04);
  const seed = Math.round(tree.x * 9173 + tree.y * 4129 + tree.tintIndex * 97);

  if (tree.kind === 'pine') {
    const rng = createSeededRng(seed);
    const tiers = 4;
    // Subtle dark ink-touch trunk base
    ctx.strokeStyle = 'rgba(58, 46, 38, 0.45)';
    ctx.lineWidth = Math.max(1, 1.8 * scale);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y + 4 * scale);
    ctx.lineTo(pt.x, pt.y - th * 0.42);
    ctx.stroke();

    // Layered sweeping dry-brush boughs instead of a flat triangle
    for (let tier = 0; tier < tiers; tier += 1) {
      const f = tier / tiers;
      const tierY = pt.y - th * (0.16 + f * 0.72);
      const tierW = tw * (0.58 - f * 0.36);
      const dabs = 7 - tier;
      for (let d = 0; d < dabs; d += 1) {
        const u = (d / Math.max(1, dabs - 1) - 0.5) * 2;
        const dx = pt.x + u * tierW * 0.65;
        const dy = tierY + Math.abs(u) * 4.5 * scale + (rng() - 0.5) * 2.5 * scale;
        const ang = u * 0.55 + (u < 0 ? Math.PI : 0) + (rng() - 0.5) * 0.25;
        drawDryBrushDab(
          ctx,
          dx,
          dy,
          tierW * (0.55 + rng() * 0.25),
          (3.6 - f * 1.1) * scale,
          ang,
          d % 2 === 0 ? palette.treeLinePine : palette.treeLine,
          pass === 'back' ? 0.72 : 0.86,
          0.18,
        );
      }
      if (season === 'winter' && tier >= 1) {
        drawDryBrushDab(
          ctx,
          pt.x - tierW * 0.14,
          tierY - 1.5 * scale,
          tierW * 0.86,
          2.4 * scale,
          0.08,
          '#f2f5f9',
          0.76,
          0.12,
        );
      }
    }
    return;
  }

  const shadowCol = pass === 'back' ? palette.treeLineBack : palette.treeLine;
  const midCol =
    tree.tintIndex === 0
      ? palette.treeLine
      : tree.tintIndex === 1
        ? palette.hillMid
        : palette.treeLineBack;
  const lightCol =
    season === 'winter'
      ? '#dce5f0'
      : season === 'autumn'
        ? palette.foliageSecondary
        : palette.foliageSecondary;

  // Soft distant trunk hint for front layer
  if (pass === 'front') {
    ctx.strokeStyle = 'rgba(72, 54, 42, 0.38)';
    ctx.lineWidth = Math.max(1, 2.1 * scale);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y + 4 * scale);
    ctx.lineTo(pt.x + (tree.tintIndex - 1) * 1.5 * scale, pt.y - th * 0.34);
    ctx.stroke();
  }

  const rx = tw * (tree.kind === 'cluster' ? 0.66 : 0.56);
  const ry = th * 0.44;
  const cy = pt.y - th * 0.46;
  const canopyPlan = buildBrokenCanopyPlan(
    pt.x,
    cy,
    Math.max(rx, ry),
    pass === 'back' ? 1 : 2,
    seed,
  );
  const baseAlpha = pass === 'back' ? 0.72 : 0.86;

  // Broken irregular cluster silhouette with sky holes (never round lollipop blobs)
  for (let i = 0; i < canopyPlan.clusters.length; i += 1) {
    const cl = canopyPlan.clusters[i];
    drawFoliageBrushCluster(
      ctx,
      cl.x,
      cl.y,
      cl.rx,
      cl.ry,
      shadowCol,
      midCol,
      lightCol,
      seed + cl.seedOffset,
      pass === 'back' ? 5 : 7,
      {
        baseAlpha,
        dabScale: 1.08,
        openCanopy: true,
        skyHoles: canopyPlan.skyHoles,
        granulationStrength: 0.09,
      },
    );
  }
  for (let i = 0; i < canopyPlan.outerSprigs.length; i += 1) {
    const sp = canopyPlan.outerSprigs[i];
    drawDryBrushDab(
      ctx,
      sp.x,
      sp.y,
      sp.len,
      sp.hw,
      sp.angle,
      sp.isHighlight ? lightCol : midCol,
      baseAlpha * 0.72,
      0.2,
      true,
    );
  }
}

/** Static sky layer cached per (season, dusk, width, height) with layered watercolor glazes & valley granulation. */
function drawStaticSkyLayer(
  ctx: CanvasRenderingContext2D,
  metrics: SceneMetrics,
  palette: SeasonPalette,
  season: Season,
  dusk: boolean,
  watercolorPlan: WatercolorLayerPlan,
): void {
  const { width: w, height: h, horizonY } = metrics;
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 18);
  skyGrad.addColorStop(0, palette.skyTop);
  skyGrad.addColorStop(0.56, palette.skyMid);
  skyGrad.addColorStop(1, palette.skyBottom);

  // Translucent watercolor wash glaze so warm cold-press paper luminosity shines through
  ctx.save();
  ctx.globalAlpha = dusk ? 0.92 : 0.82;
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizonY + 26);
  ctx.restore();

  // Irregular staggered partial-width watercolor sky washes, diagonal blooms, and clumped granulation
  const skyWashPlan = buildSkyWashPlan(w, horizonY, season, dusk);
  const resolveSkyColor = (role: SkyWashColorRole): string => {
    switch (role) {
      case 'skyTop':
        return palette.skyTop;
      case 'skyMid':
        return palette.skyMid;
      case 'sunCore':
        return palette.sunCore;
      default:
        return palette.skyBottom;
    }
  };

  for (const band of skyWashPlan.bands) {
    drawSkyWashBand(ctx, band, resolveSkyColor(band.colorRole));
  }

  for (const bloom of skyWashPlan.diagonalBlooms) {
    drawSkyDiagonalBloom(ctx, bloom, resolveSkyColor(bloom.colorRole), palette.skyTop);
  }

  // Soft wet-on-wet sky backruns / cauliflower watercolor blooms
  for (const br of watercolorPlan.backruns) {
    if (br.zone !== 'sky') continue;
    drawWatercolorBackrun(ctx, br.x, br.y, br.rx, br.ry, palette.skyTop, br.seed, br.alpha * 0.62, !dusk);
  }

  // Pigment granulation settling into pitted cold-press paper valleys (base veil + clumped pockets)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, horizonY + 26);
  ctx.lineTo(0, horizonY + 26);
  ctx.closePath();
  ctx.clip();
  applyGranulationInClip(ctx, 0, 0, w, horizonY + 26, watercolorPlan.granulationStrength.sky * 0.72);
  ctx.restore();

  for (const clump of skyWashPlan.granulationClumps) {
    ctx.save();
    traceOrganicContour(ctx, clump.x, clump.y, clump.rx, clump.ry, clump.seed, 0.24, 12);
    ctx.clip();
    applyGranulationInClip(
      ctx,
      clump.x - clump.rx,
      clump.y - clump.ry,
      clump.rx * 2,
      clump.ry * 2,
      Math.min(0.36, watercolorPlan.granulationStrength.sky + clump.alpha * 0.85),
    );
    ctx.restore();
  }

  // Sun with warm golden-hour wash & reserved paper-white sun core (day), or crescent moon (dusk)
  const orbX = dusk ? w * 0.8 : w * 0.22;
  const orbY = dusk ? horizonY * 0.34 : horizonY * 0.36;
  const orbRadius = Math.min(w, h) * (dusk ? 0.038 : 0.052);
  const halo = ctx.createRadialGradient(orbX, orbY, orbRadius * 0.2, orbX, orbY, orbRadius * 4.4);
  halo.addColorStop(0, palette.sunCore);
  halo.addColorStop(0.3, palette.sunHalo);
  halo.addColorStop(1, 'rgba(255, 245, 210, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbRadius * 4.4, 0, Math.PI * 2);
  ctx.fill();

  if (!dusk) {
    // Soft translucent watercolor sunbeams
    ctx.save();
    ctx.globalAlpha = season === 'winter' ? 0.075 : 0.11;
    ctx.fillStyle = palette.sunCore;
    for (let i = 0; i < 3; i += 1) {
      const spread = (i - 1) * 0.13;
      ctx.beginPath();
      ctx.moveTo(orbX, orbY);
      ctx.lineTo(orbX + w * (0.14 + spread), horizonY * 1.12);
      ctx.lineTo(orbX + w * (0.24 + spread), horizonY * 1.12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Reserved unpainted paper-white sun core (lift sky pigment so warm paperCanvas glows through)
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = '#000000';
    traceOrganicContour(ctx, orbX, orbY, orbRadius * 0.68, orbRadius * 0.66, 991, 0.06, 12);
    ctx.fill();
    ctx.restore();
  } else {
    const r = orbRadius * 0.72;
    ctx.save();
    ctx.translate(orbX, orbY);
    ctx.rotate(-0.35);
    ctx.fillStyle = PAPER_BASE_HEX;
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI * 0.42, Math.PI * 0.42, false);
    ctx.quadraticCurveTo(r * 0.42, 0, Math.cos(-Math.PI * 0.42) * r, Math.sin(-Math.PI * 0.42) * r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/** Dynamic animated sky elements (stars, drifting gouache clouds, gliding birds). */
function drawDynamicSkyElements(
  ctx: CanvasRenderingContext2D,
  metrics: SceneMetrics,
  palette: SeasonPalette,
  season: Season,
  dusk: boolean,
  timeSec: number,
  layout: GardenDecorationLayout,
): void {
  const { width: w, horizonY, scale } = metrics;

  if (dusk) {
    for (const star of layout.stars) {
      const twinkle = 0.45 + 0.55 * Math.sin(timeSec * 1.8 + star.phase);
      const sx = star.x * w;
      const sy = (star.y / 0.35) * horizonY * 0.78;
      if (star.sparkle) {
        drawFourPointSparkle(ctx, sx, sy, star.radius * 2.4, '#fdf6dc', twinkle * 0.85);
      } else {
        ctx.globalAlpha = twinkle * 0.7;
        ctx.fillStyle = '#fcf6e4';
        ctx.beginPath();
        ctx.arc(sx, sy, star.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  for (const cloud of layout.clouds) {
    const cx = (((cloud.baseX + timeSec * cloud.speed) % 1.24) - 0.12) * w;
    const cy = (cloud.y / 0.4) * horizonY * 0.92;
    drawStorybookCloud(ctx, cx, cy, cloud, scale, palette, dusk);
  }

  if (!dusk || season === 'summer') {
    ctx.save();
    ctx.strokeStyle = dusk ? 'rgba(232, 222, 208, 0.42)' : 'rgba(72, 74, 78, 0.38)';
    ctx.lineWidth = Math.max(0.95, 1.25 * scale);
    ctx.lineCap = 'round';
    for (const bird of layout.skyBirds) {
      const bx = (((bird.baseX + timeSec * bird.speed) % 1.16) - 0.08) * w;
      const by = (bird.y / 0.4) * horizonY * 0.92 + Math.sin(timeSec * 1.4 + bird.phase) * 3 * scale;
      const wing = 5.4 * bird.scale * scale;
      const flap = Math.sin(timeSec * 4.2 + bird.phase) * 2.2 * bird.scale * scale;
      ctx.beginPath();
      ctx.moveTo(bx - wing, by - flap);
      ctx.quadraticCurveTo(bx - wing * 0.45, by - 2.8 * scale, bx, by);
      ctx.quadraticCurveTo(bx + wing * 0.45, by - 2.8 * scale, bx + wing, by - flap);
      ctx.stroke();
    }
    ctx.restore();
  }
}

const FENCE_HEIGHT_BASE = 19;

const FENCE_SEGMENTS: readonly { x0: number; x1: number; yBase: number; posts: number; spans: number }[] = [
  { x0: 0.005, x1: 0.165, yBase: 0.456, posts: 6, spans: 2 },
  { x0: 0.195, x1: 0.315, yBase: 0.454, posts: 5, spans: 2 },
  { x0: 0.665, x1: 0.768, yBase: 0.455, posts: 4, spans: 2 },
  { x0: 0.822, x1: 0.99, yBase: 0.455, posts: 6, spans: 2 },
];

/**
 * Single parametric S-curve centerline for the garden stepping-stone path,
 * winding from the bottom-left foreground around the beds directly to the
 * rose arbor & cottage focal cluster (normalized coordinates, narrower ~56-62% width).
 */
interface PathSample {
  x: number;
  y: number;
  nx: number;
  ny: number;
  tangentAngle: number;
  halfW: number;
}

function evalCubic(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const inv = 1 - u;
  return inv * inv * inv * p0 + 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u * p3;
}

function evalCubicDeriv(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * (p1 - p0) + 6 * inv * u * (p2 - p1) + 3 * u * u * (p3 - p2);
}

function samplePathPoint(t: number): PathSample {
  const clamped = Math.max(0, Math.min(1, t));
  const split = 0.55;
  let x: number;
  let y: number;
  let dx: number;
  let dy: number;

  if (clamped <= split) {
    const u = clamped / split;
    x = evalCubic(0.125, 0.145, 0.415, 0.46, u);
    y = evalCubic(1.015, 0.84, 0.82, 0.67, u);
    dx = evalCubicDeriv(0.125, 0.145, 0.415, 0.46, u);
    dy = evalCubicDeriv(1.015, 0.84, 0.82, 0.67, u);
  } else {
    const u = (clamped - split) / (1 - split);
    x = evalCubic(0.46, 0.475, 0.6, 0.795, u);
    y = evalCubic(0.67, 0.555, 0.5, 0.458, u);
    dx = evalCubicDeriv(0.46, 0.475, 0.6, 0.795, u);
    dy = evalCubicDeriv(0.67, 0.555, 0.5, 0.458, u);
  }

  const len = Math.hypot(dx, dy) || 1;
  const tx = dx / len;
  const ty = dy / len;
  // Right-hand perpendicular normal in normalized screen space
  const nx = -ty;
  const ny = tx;
  // Narrower garden path (~56-62% of previous width), tapering naturally into distance
  const taper = Math.pow(1 - clamped, 1.18);
  const halfW = 0.012 + taper * 0.04;
  return { x, y, nx, ny, tangentAngle: Math.atan2(ty, tx), halfW };
}

/** 17 smaller, organically staggered stepping stones along the S-curve leading to the arbor & cottage. */
const PATH_STONES: readonly { x: number; y: number; rx: number; ry: number; rot: number }[] = (() => {
  const rng = createSeededRng(3917);
  const stones: Array<{ x: number; y: number; rx: number; ry: number; rot: number }> = [];
  const count = 17;
  for (let i = 0; i < count; i += 1) {
    const t = 0.035 + (i / (count - 1)) * 0.935;
    const sample = samplePathPoint(t);
    const stagger = (i % 2 === 0 ? -1 : 1) * sample.halfW * (0.2 + rng() * 0.18);
    const perspective = Math.pow(1 - t, 1.05);
    const rx = (5.2 + perspective * 11.2) * (0.9 + rng() * 0.2);
    const ry = (2.5 + perspective * 5.2) * (0.9 + rng() * 0.18);
    stones.push({
      x: sample.x + sample.nx * stagger,
      y: sample.y + sample.ny * stagger * 0.45,
      rx,
      ry,
      rot: (rng() - 0.5) * 0.26 - 0.08 * (1 - t),
    });
  }
  return stones;
})();

const POND_LILY_PADS: readonly { dx: number; dy: number; r: number; rot: number; bloom: boolean }[] = [
  { dx: -0.38, dy: 0.16, r: 10.5, rot: 0.25, bloom: true },
  { dx: -0.23, dy: 0.29, r: 7.5, rot: 1.1, bloom: false },
  { dx: 0.28, dy: -0.2, r: 9.5, rot: -0.4, bloom: true },
  { dx: 0.41, dy: -0.06, r: 7, rot: 2.1, bloom: false },
  { dx: 0.14, dy: 0.36, r: 8.5, rot: 0.7, bloom: false },
];

const POND_BANK_STONES: readonly { angle: number; rx: number; ry: number }[] = [
  { angle: -2.4, rx: 10.5, ry: 5.5 },
  { angle: -1.15, rx: 8.5, ry: 4.5 },
  { angle: -0.35, rx: 9.5, ry: 5 },
  { angle: 0.42, rx: 9.5, ry: 5 },
  { angle: 2.25, rx: 11, ry: 5.5 },
];

function drawPlantedBed(
  ctx: CanvasRenderingContext2D,
  bed: PlantedBedLayout,
  metrics: SceneMetrics,
  palette: SeasonPalette,
  season: Season,
): void {
  const { scale, isPortrait } = metrics;
  const center = metrics.projectPoint(bed.cx, bed.cy);
  const rx = isPortrait ? metrics.width * bed.rx * 1.02 : metrics.width * bed.rx * 1.08;
  const ry = isPortrait ? rx * 0.62 : metrics.height * bed.ry * 1.1;
  const groundColors = palette.groundcover;
  const driftColors = palette.flowerDrifts;
  const bedSeed = Math.round(bed.cx * 5000 + bed.cy * 3000);

  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(bed.rot);

  // Soft watercolor ground shadow beneath the bed
  ctx.fillStyle = palette.shadowColor;
  ctx.globalAlpha = 0.62;
  traceOrganicContour(ctx, 2 * scale, 4.5 * scale, rx * 1.05, ry * 1.08, bedSeed + 1, 0.08, 16);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Hand-painted organic bed base & mulch wash (no hard geometric ellipse!)
  drawGouacheWash(ctx, 0, 0, rx, ry, groundColors[2], palette.bedRim, palette.bedSoil, bedSeed, {
    wobble: 0.08,
    alpha: 0.88,
    rimAlpha: 0.24,
    points: 16,
  });

  // Soft warm soil wash peeking through center pockets
  ctx.save();
  ctx.fillStyle = palette.bedSoil;
  ctx.globalAlpha = season === 'winter' ? 0.22 : 0.32;
  traceOrganicContour(ctx, 0, 1.5 * scale, rx * 0.86, ry * 0.8, bedSeed + 9, 0.11, 14);
  ctx.fill();
  ctx.restore();

  // Soft organic foliage cushions painted with dry-brush strokes (overflowing edges gently)
  for (let i = 0; i < bed.cushions.length; i += 1) {
    const cushion = bed.cushions[i];
    const cx = cushion.nx * rx * 0.92;
    const cy = cushion.ny * ry * 0.9;
    const crx = cushion.nrx * rx * 0.95;
    const cry = cushion.nry * ry * 0.92;
    const cSeed = bedSeed + i * 37;

    drawGouacheWash(
      ctx,
      cx,
      cy,
      crx,
      cry,
      groundColors[cushion.colorIdx % groundColors.length],
      groundColors[(cushion.colorIdx + 1) % groundColors.length],
      groundColors[2],
      cSeed,
      {
        highlightColor: palette.foliageSecondary,
        wobble: 0.16,
        alpha: 0.78,
        rimAlpha: 0.15,
        points: 10,
      },
    );

    // Directional dry-brush foliage dabs on each cushion
    const dabCount = 4;
    for (let d = 0; d < dabCount; d += 1) {
      const a = (d / dabCount) * Math.PI * 2 + cushion.rot;
      drawDryBrushDab(
        ctx,
        cx + Math.cos(a) * crx * 0.42,
        cy + Math.sin(a) * cry * 0.4,
        Math.max(4, crx * 0.62),
        Math.max(1.8, cry * 0.28),
        a - Math.PI * 0.35,
        groundColors[(cushion.colorIdx + d) % groundColors.length],
        0.64,
        0.18,
      );
    }
  }

  // Winter beds: fewer, larger merged asymmetric wind-swept snow drifts instead of per-cushion round pillows
  if (season === 'winter') {
    drawWinterSnowDrifts(
      ctx,
      'bed',
      { x: -rx * 0.9, y: -ry * 0.72, width: rx * 1.8, height: ry * 1.44 },
      palette.snowShadow,
      bedSeed + 709,
    );
  }

  // Dense clustered gouache perennial flower drifts (winter shows frosted cream/ice/seedheads, never summer-red)
  const clusterLimit = season === 'winter' ? bed.winterClusterCount : bed.clusters.length;
  const petalLimit = season === 'winter' ? 2 : 4;
  for (let i = 0; i < clusterLimit; i += 1) {
    const cluster = bed.clusters[i];
    const bx = cluster.nx * rx * 0.88;
    const by = cluster.ny * ry * 0.86;

    // Soft leafy brush-dab cradle underneath each bloom clump
    drawDryBrushDab(
      ctx,
      bx,
      by + 2.2 * scale,
      10.5 * scale,
      3.4 * scale,
      (i % 2 === 0 ? 0.18 : -0.18),
      groundColors[cluster.groundIdx % groundColors.length],
      0.72,
      0.16,
    );

    const bloomCol = driftColors[cluster.colorIdx % driftColors.length];
    const altBloomCol = driftColors[(cluster.colorIdx + 1) % driftColors.length];
    for (let p = 0; p < petalLimit; p += 1) {
      const pt = cluster.petals[p % cluster.petals.length];
      const angle = (p * 1.45 + i * 0.7) % Math.PI;
      drawDryBrushDab(
        ctx,
        bx + pt.dx * scale,
        by + pt.dy * scale,
        pt.r * 2.5 * scale,
        pt.r * 1.05 * scale,
        angle,
        p === 0 ? bloomCol : p % 2 === 0 ? bloomCol : altBloomCol,
        season === 'winter' ? 0.72 : 0.88,
        0.2,
      );
    }

    if (season !== 'winter' && cluster.hasCenter) {
      // Reserved warm cotton-paper flower center
      drawDryBrushDab(
        ctx,
        bx,
        by - 0.5 * scale,
        3.2 * scale,
        1.4 * scale,
        0.4,
        PAPER_BASE_HEX,
        0.92,
        0.1,
        false,
      );
    }
  }

  // Tapered dry-brush grass & herb fronds breaking the border so beds interlock organically
  for (let k = 0; k < bed.edgeBlades.length; k += 1) {
    const blade = bed.edgeBlades[k];
    const tx = blade.nx * rx * 0.96;
    const ty = blade.ny * ry * 0.94;
    const bladeH = blade.height * scale * 1.2;
    const ang = Math.atan2(-bladeH, blade.tipDx * scale);
    drawDryBrushDab(
      ctx,
      tx + blade.midDx * 0.4 * scale,
      ty - bladeH * 0.45,
      bladeH,
      1.6 * scale,
      ang,
      k % 2 === 0 ? groundColors[1] : palette.grassFill,
      0.78,
      0.22,
    );
  }

  ctx.restore();
}

function drawFenceWoodwork(
  ctx: CanvasRenderingContext2D,
  metrics: SceneMetrics,
  palette: SeasonPalette,
  season: Season,
): void {
  const { scale } = metrics;
  const fenceH = FENCE_HEIGHT_BASE * scale;
  const picketW = 4.4 * scale;

  ctx.save();
  for (let segIdx = 0; segIdx < FENCE_SEGMENTS.length; segIdx += 1) {
    const seg = FENCE_SEGMENTS[segIdx];
    const start = metrics.projectPoint(seg.x0, seg.yBase);
    const end = metrics.projectPoint(seg.x1, seg.yBase);
    const startX = start.x;
    const endX = end.x;
    const y = start.y;

    // Soft gouache ground shadow beneath fence line
    ctx.fillStyle = palette.shadowColor;
    ctx.globalAlpha = 0.55;
    traceOrganicContour(
      ctx,
      (startX + endX) * 0.5,
      y + 2.5 * scale,
      (endX - startX) * 0.52,
      3.8 * scale,
      3100 + segIdx * 41,
      0.1,
      10,
    );
    ctx.fill();
    ctx.globalAlpha = 1;

    // Hand-painted horizontal wooden rails
    ctx.strokeStyle = palette.fenceTrim;
    ctx.lineWidth = Math.max(1.2, 2.2 * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, y - fenceH * 0.34);
    ctx.lineTo(endX, y - fenceH * 0.34);
    ctx.moveTo(startX, y - fenceH * 0.74);
    ctx.lineTo(endX, y - fenceH * 0.74);
    ctx.stroke();

    // Softly textured pickets (value-edge shaded, no heavy cartoon outline)
    for (let i = 0; i <= seg.posts; i += 1) {
      const t = i / seg.posts;
      const px = startX + (endX - startX) * t;
      const py = y + Math.sin(t * Math.PI) * 2.8 * scale;
      ctx.fillStyle = palette.fenceWood;
      ctx.beginPath();
      ctx.roundRect(
        px - picketW * 0.5,
        py - fenceH,
        picketW,
        fenceH,
        [picketW * 0.48, picketW * 0.48, 0, 0],
      );
      ctx.fill();

      // Shaded right edge of picket for hand-painted depth
      ctx.fillStyle = palette.fenceTrim;
      ctx.globalAlpha = 0.42;
      ctx.fillRect(px + picketW * 0.08, py - fenceH + 1.5 * scale, picketW * 0.4, fenceH - 1.5 * scale);
      ctx.globalAlpha = 1;
    }

    // Continuous merged snow drift draped along the fence ridge & wind-swept base (not per-picket dots)
    if (season === 'winter') {
      drawWinterSnowDrifts(
        ctx,
        'fence',
        { x: startX, y: y - fenceH, width: Math.max(24, endX - startX), height: fenceH },
        palette.snowShadow,
        3301 + segIdx * 83,
      );
    }
  }
  ctx.restore();
}

function drawFenceFairyLights(
  ctx: CanvasRenderingContext2D,
  metrics: SceneMetrics,
  palette: SeasonPalette,
  season: Season,
  dusk: boolean,
  timeSec: number,
): void {
  const { scale } = metrics;
  const fenceH = FENCE_HEIGHT_BASE * scale;

  ctx.save();
  for (const seg of FENCE_SEGMENTS) {
    const start = metrics.projectPoint(seg.x0, seg.yBase);
    const end = metrics.projectPoint(seg.x1, seg.yBase);
    const startX = start.x;
    const endX = end.x;
    const y = start.y;
    const spanStep = (endX - startX) / seg.spans;

    for (let sIdx = 0; sIdx < seg.spans; sIdx += 1) {
      const sx0 = startX + sIdx * spanStep;
      const sx1 = sx0 + spanStep;
      const midX = (sx0 + sx1) * 0.5;
      const sagY = y - fenceH * 0.36;
      const topY = y - fenceH * 0.88;

      ctx.strokeStyle = dusk ? 'rgba(64, 54, 46, 0.65)' : 'rgba(92, 76, 60, 0.36)';
      ctx.lineWidth = Math.max(0.65, 0.9 * scale);
      ctx.beginPath();
      ctx.moveTo(sx0, topY);
      ctx.quadraticCurveTo(midX, sagY, sx1, topY);
      ctx.stroke();

      const bulbs = 4;
      for (let b = 1; b <= bulbs; b += 1) {
        const u = b / (bulbs + 1);
        const inv = 1 - u;
        const bx = inv * inv * sx0 + 2 * inv * u * midX + u * u * sx1;
        const by = inv * inv * topY + 2 * inv * u * sagY + u * u * topY;
        const twinkle = 0.72 + 0.28 * Math.sin(timeSec * 2.2 + sIdx * 1.9 + b * 1.3);

        if (dusk || season === 'winter') {
          drawLayeredWarmGlow(
            ctx,
            bx,
            by,
            (dusk ? 10 : 6.6) * scale,
            palette.lanternGlow,
            (dusk ? 0.64 : 0.38) * twinkle,
          );
        }

        ctx.fillStyle = palette.lanternGlow;
        ctx.beginPath();
        ctx.arc(bx, by, (dusk ? 2.1 : 1.55) * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/**
 * Pre-rendered static landscape canvas (hills, back tree line, textured meadow washes,
 * clustered upper wildflowers, fence woodwork, interlocking beds, dry-brush grass,
 * S-curve stone path & stepping stones, pond water wash & bank stones) with layered
 * watercolor glazes, wet-on-wet backruns, valley granulation, and reserved paper-white snow.
 */
function drawStaticLandscapeLayer(
  ctx: CanvasRenderingContext2D,
  metrics: SceneMetrics,
  palette: SeasonPalette,
  season: Season,
  dusk: boolean,
  layout: GardenDecorationLayout,
  watercolorPlan: WatercolorLayerPlan,
): void {
  const { width: w, height: h, horizonY, scale, isPortrait } = metrics;

  // Layer 1: Far misty rolling hills (translucent watercolor glaze + valley granulation)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, horizonY + 18);
  ctx.bezierCurveTo(w * 0.16, horizonY * 0.54, w * 0.36, horizonY * 0.74, w * 0.56, horizonY * 0.62);
  ctx.bezierCurveTo(w * 0.74, horizonY * 0.52, w * 0.88, horizonY * 0.7, w, horizonY * 0.58);
  ctx.lineTo(w, horizonY + 46);
  ctx.lineTo(0, horizonY + 46);
  ctx.closePath();

  ctx.globalAlpha = dusk ? 0.92 : 0.84;
  ctx.fillStyle = palette.hillFar;
  ctx.fill();
  ctx.globalAlpha = 1;

  // Broad watercolor contour glazes, backruns & valley granulation clipped to far hill
  ctx.save();
  ctx.clip();
  drawBrushBandWash(ctx, -w * 0.05, horizonY * 0.7, w * 1.05, horizonY * 0.65, horizonY * 0.15, palette.skyBottom, dusk ? 0.08 : 0.24, 1301);
  drawBrushBandWash(ctx, -w * 0.05, horizonY * 0.84, w * 1.05, horizonY * 0.8, horizonY * 0.14, palette.treeLineBack, 0.24, 1307);
  applyGranulationInClip(ctx, 0, horizonY * 0.5, w, horizonY * 0.65, watercolorPlan.granulationStrength.hills * 0.85);
  ctx.restore();

  // Subtle pigment-pooling rim along dried far-hill ridge
  ctx.strokeStyle = palette.treeLineBack;
  ctx.globalAlpha = dusk ? 0.16 : 0.22;
  ctx.lineWidth = Math.max(1, 1.4 * scale);
  ctx.stroke();
  ctx.restore();

  // Layer 2: Mid sunlit rolling hills compressed directly behind the fence & treeline
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, horizonY * 0.76);
  ctx.quadraticCurveTo(w * 0.22, horizonY * 0.62, w * 0.46, horizonY * 0.78);
  ctx.quadraticCurveTo(w * 0.74, horizonY * 0.88, w, horizonY * 0.72);
  ctx.lineTo(w, horizonY + 48);
  ctx.lineTo(0, horizonY + 48);
  ctx.closePath();

  ctx.globalAlpha = dusk ? 0.94 : 0.88;
  ctx.fillStyle = palette.hillMid;
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.clip();
  drawBrushBandWash(ctx, -w * 0.05, horizonY * 0.78, w * 0.56, horizonY * 0.85, horizonY * 0.15, palette.hillHighlight, dusk ? 0.16 : 0.42, 1401);
  drawBrushBandWash(ctx, w * 0.42, horizonY * 0.88, w * 1.05, horizonY * 0.82, horizonY * 0.15, palette.treeLineBack, 0.28, 1409);

  // Wet-on-wet hill watercolor backruns & strong pigment granulation in paper valleys
  for (const br of watercolorPlan.backruns) {
    if (br.zone !== 'hills') continue;
    drawWatercolorBackrun(ctx, br.x, br.y, br.rx, br.ry, palette.treeLineBack, br.seed, br.alpha, false);
  }
  applyGranulationInClip(ctx, 0, horizonY * 0.58, w, horizonY * 0.6, watercolorPlan.granulationStrength.hills);

  // Broken dry-brush contour strokes following the hill slope
  const hillRng = createSeededRng(1427);
  for (let i = 0; i < 29; i += 1) {
    const t = i / 28;
    const hx = t * w;
    const crest =
      t < 0.46
        ? horizonY * (0.76 - Math.sin((t / 0.46) * Math.PI) * 0.07)
        : horizonY * (0.78 + Math.sin(((t - 0.46) / 0.54) * Math.PI) * 0.05 - (t - 0.46) * 0.05);
    drawDryBrushDab(
      ctx,
      hx,
      crest + (4 + hillRng() * 16) * scale,
      (18 + hillRng() * 20) * scale,
      (3.2 + hillRng() * 2.4) * scale,
      (t < 0.22 ? -0.15 : t < 0.65 ? 0.14 : -0.16) + (hillRng() - 0.5) * 0.12,
      i % 3 === 0 ? palette.hillHighlight : i % 2 === 0 ? palette.treeLineBack : palette.meadowTop,
      dusk ? 0.18 : 0.34,
      0.14,
      true,
    );
  }
  ctx.restore();

  // Deliberate hard dry-paper watercolor edge along sunlit left hill crest
  ctx.strokeStyle = palette.treeLineBack;
  ctx.globalAlpha = dusk ? 0.22 : 0.34;
  ctx.lineWidth = Math.max(1.0, 1.5 * scale);
  ctx.beginPath();
  ctx.moveTo(0, horizonY * 0.76);
  ctx.quadraticCurveTo(w * 0.22, horizonY * 0.62, w * 0.46, horizonY * 0.78);
  ctx.stroke();
  ctx.restore();

  // Back painterly tree line, cozy cottage architecture, then framing front trees (all cached!)
  for (const tree of layout.distantTrees) {
    if (tree.layer !== 'back') continue;
    drawDistantTreeBrush(ctx, tree, metrics, palette, season, 'back');
  }
  drawBackgroundCottageStatic(ctx, metrics, palette, season, dusk);
  for (const tree of layout.distantTrees) {
    if (tree.layer !== 'front') continue;
    drawDistantTreeBrush(ctx, tree, metrics, palette, season, 'front');
  }

  // Continuous merged wind-swept snow drifts undulating along the winter treeline (keeping cottage clear)
  if (season === 'winter') {
    drawWinterSnowDrifts(
      ctx,
      'treeline',
      { x: 0, y: horizonY - 52 * scale, width: w, height: Math.max(18, 34 * scale) },
      palette.snowShadow,
      2801,
    );
  }

  // Soft horizon atmospheric mist wash
  const haze = ctx.createLinearGradient(0, horizonY * 0.82, 0, horizonY * 1.15);
  haze.addColorStop(0, 'rgba(255,255,255,0)');
  haze.addColorStop(0.55, palette.horizonHaze);
  haze.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, horizonY * 0.82, w, horizonY * 0.34);

  // Meadow base translucent watercolor glaze + sweeping contour bands (paper luminosity glows through!)
  const groundTop = horizonY * 0.99;
  const groundGrad = ctx.createLinearGradient(0, groundTop, 0, h);
  groundGrad.addColorStop(0, palette.meadowTop);
  groundGrad.addColorStop(0.52, palette.meadowMid);
  groundGrad.addColorStop(1, palette.meadowBottom);
  ctx.save();
  ctx.globalAlpha = season === 'winter' ? (dusk ? 0.86 : 0.68) : dusk ? 0.92 : 0.82;
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, groundTop, w, h - groundTop);
  ctx.restore();

  // Broad translucent watercolor meadow contour washes (2-3 close harmonious hues)
  const meadowBands = [
    { ny: 0.44, ny2: 0.47, col: palette.meadowMid, alpha: 0.22, th: 0.09 },
    { ny: 0.53, ny2: 0.5, col: season === 'winter' ? palette.snowShadow : palette.foliageHighlight, alpha: season === 'winter' ? 0.22 : 0.18, th: 0.1 },
    { ny: 0.64, ny2: 0.69, col: palette.meadowBottom, alpha: 0.22, th: 0.11 },
    { ny: 0.78, ny2: 0.74, col: season === 'winter' ? palette.snowShadow : palette.meadowMid, alpha: season === 'winter' ? 0.24 : 0.24, th: 0.12 },
    { ny: 0.9, ny2: 0.94, col: palette.meadowBottom, alpha: 0.3, th: 0.14 },
  ];
  for (let i = 0; i < meadowBands.length; i += 1) {
    const b = meadowBands[i];
    const p0 = metrics.projectPoint(0, b.ny);
    const p1 = metrics.projectPoint(1, b.ny2);
    drawBrushBandWash(ctx, -w * 0.04, p0.y, w * 1.04, p1.y, h * b.th, b.col, b.alpha, 2100 + i * 59);
  }

  // Wet-on-wet meadow backruns & gentle valley granulation
  for (const br of watercolorPlan.backruns) {
    if (br.zone !== 'meadow') continue;
    drawWatercolorBackrun(
      ctx,
      br.x,
      br.y,
      br.rx,
      br.ry,
      season === 'winter' ? palette.snowShadow : palette.meadowBottom,
      br.seed,
      br.alpha,
      true,
    );
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, groundTop);
  ctx.lineTo(w, groundTop);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.clip();
  applyGranulationInClip(ctx, 0, groundTop, w, h - groundTop, watercolorPlan.granulationStrength.meadow);
  ctx.restore();

  // Sunlit dapple washes & winter wind-swept reserved paper-white snowbanks with lee blue-violet shadows
  if (season === 'winter') {
    drawWinterSnowDrifts(
      ctx,
      'ground',
      { x: 0, y: groundTop + (h - groundTop) * 0.06, width: w, height: (h - groundTop) * 0.88 },
      palette.snowShadow,
      2400,
    );
  } else {
    const knoll = metrics.projectPoint(0.52, 0.465);
    drawGouacheWash(
      ctx,
      knoll.x,
      knoll.y,
      w * 0.34,
      h * 0.085,
      palette.meadowMid,
      palette.groundcover[0],
      palette.meadowBottom,
      2451,
      { highlightColor: palette.meadowTop, alpha: 0.34, rimAlpha: 0.08, wobble: 0.12 },
    );

    // Subtle sunlit clearing washes framing the path & beds
    const sun1 = metrics.projectPoint(0.24, 0.54);
    const sun2 = metrics.projectPoint(0.8, 0.55);
    ctx.save();
    ctx.fillStyle = 'rgba(252, 244, 206, 0.16)';
    traceOrganicContour(ctx, sun1.x, sun1.y, w * 0.3, h * 0.1, 2461, 0.14, 12);
    ctx.fill();
    traceOrganicContour(ctx, sun2.x, sun2.y, w * 0.26, h * 0.09, 2473, 0.14, 12);
    ctx.fill();
    ctx.restore();
  }

  // Dense painterly hedgerow & midground foliage drifts eliminating empty upper-lawn & right-center gaps
  const hedgeClusters = [
    { nx: 0.05, ny: 0.468, rx: 46, ry: 19 },
    { nx: 0.17, ny: 0.472, rx: 44, ry: 18 },
    { nx: 0.29, ny: 0.462, rx: 44, ry: 18 },
    { nx: 0.42, ny: 0.452, rx: 48, ry: 18 },
    { nx: 0.55, ny: 0.452, rx: 48, ry: 19 },
    { nx: 0.67, ny: 0.462, rx: 46, ry: 18 },
    { nx: 0.77, ny: 0.47, rx: 40, ry: 17 },
    { nx: 0.87, ny: 0.468, rx: 44, ry: 18 },
    { nx: 0.96, ny: 0.478, rx: 42, ry: 18 },
  ];
  for (let i = 0; i < hedgeClusters.length; i += 1) {
    const hc = hedgeClusters[i];
    const pt = metrics.projectPoint(hc.nx, hc.ny);
    drawFoliageBrushCluster(
      ctx,
      pt.x,
      pt.y,
      hc.rx * scale,
      hc.ry * scale,
      palette.groundcover[2],
      palette.groundcover[0],
      season === 'winter' ? '#e6edf6' : palette.groundcover[1],
      2500 + i * 53,
      16,
      { baseAlpha: 0.78, dabScale: 1.04 },
    );
  }

  // Interlocking midground shrub/fern drifts tucking beds, bench, path, and pond shore together
  const midgroundDrifts = [
    { nx: 0.67, ny: 0.528, rx: 38, ry: 15 },
    { nx: 0.78, ny: 0.54, rx: 44, ry: 16 },
    { nx: 0.91, ny: 0.55, rx: 40, ry: 16 },
    { nx: 0.73, ny: 0.682, rx: 36, ry: 14 },
    { nx: 0.92, ny: 0.68, rx: 38, ry: 15 },
    { nx: 0.31, ny: 0.685, rx: 34, ry: 14 },
    { nx: 0.62, ny: 0.715, rx: 30, ry: 13 },
  ];
  for (let i = 0; i < midgroundDrifts.length; i += 1) {
    const md = midgroundDrifts[i];
    const pt = metrics.projectPoint(md.nx, md.ny);
    drawFoliageBrushCluster(
      ctx,
      pt.x,
      pt.y,
      md.rx * scale,
      md.ry * scale,
      palette.groundcover[2],
      palette.groundcover[0],
      season === 'winter' ? '#e2eaf5' : palette.foliageSecondary,
      2680 + i * 67,
      15,
      { baseAlpha: 0.72, dabScale: 1.0 },
    );
  }

  // Upper-lawn dense clustered wildflower drifts (painterly dabs, never sparse dots!)
  ctx.save();
  for (let dIdx = 0; dIdx < layout.upperFlowerDrifts.length; dIdx += 1) {
    const drift = layout.upperFlowerDrifts[dIdx];
    for (let i = 0; i < drift.dots.length; i += 1) {
      const dot = drift.dots[i];
      const pt = metrics.projectPoint(dot.x, dot.y);
      const r = dot.radius * scale;
      drawDryBrushDab(
        ctx,
        pt.x,
        pt.y + r * 0.7,
        r * 3.1,
        r * 0.95,
        (i % 2 === 0 ? 0.2 : -0.2),
        palette.groundcover[dot.colorIdx % palette.groundcover.length],
        season === 'winter' ? 0.42 : 0.66,
        0.16,
      );
      drawDryBrushDab(
        ctx,
        pt.x,
        pt.y,
        r * 2.4,
        r * 1.1,
        (i * 0.9 + dIdx) % Math.PI,
        palette.flowerDrifts[dot.colorIdx % palette.flowerDrifts.length],
        season === 'winter' ? 0.62 : 0.88,
        0.18,
      );
      if (dot.hasCenter && season !== 'winter') {
        // Reserved warm paper-white blossom center
        drawDryBrushDab(ctx, pt.x, pt.y, r * 0.95, r * 0.55, 0.3, PAPER_BASE_HEX, 0.92, 0.08, false);
      }
    }
  }
  ctx.restore();

  // Wooden garden picket fence flanking arbor & right meadow (lights animate per frame)
  drawFenceWoodwork(ctx, metrics, palette, season);

  // Interlocking midground planted beds
  for (const bed of layout.beds) {
    drawPlantedBed(ctx, bed, metrics, palette, season);
  }

  // Directional dry-brush grass strokes across the meadow (rendered BEFORE path so grass stays off stones)
  ctx.save();
  for (let i = 0; i < layout.grassTufts.length; i += 1) {
    const tuft = layout.grassTufts[i];
    if (isInsidePond(tuft.x, tuft.y, 1.14)) continue;
    const pt = metrics.projectPoint(tuft.x, tuft.y);
    const s = tuft.scale * scale;

    if (season !== 'winter') {
      const baseCol = i % 2 === 0 ? palette.grassFill : palette.groundcover[1];
      for (let b = -1; b <= 1; b += 1) {
        const ang = -Math.PI * 0.5 + tuft.lean * 0.65 + b * 0.24;
        const len = (8.5 + (b === 0 ? 2.5 : 0)) * s;
        drawDryBrushDab(
          ctx,
          pt.x + b * 2.5 * s,
          pt.y - len * 0.42,
          len,
          1.35 * s,
          ang,
          b === 0 ? palette.foliageSecondary : baseCol,
          0.66,
          0.22,
        );
      }
    } else if (i % 3 === 0) {
      // Subtle winter snow drift brushstroke instead of green grass
      drawDryBrushDab(
        ctx,
        pt.x,
        pt.y,
        12 * s,
        2.4 * s,
        0.05 + tuft.lean * 0.12,
        palette.snowShadow,
        0.32,
        0.1,
      );
    }

    if (i % 3 === 0) {
      drawDryBrushDab(
        ctx,
        pt.x + 5 * s,
        pt.y + 1.5 * s,
        4.6 * s,
        1.8 * s,
        tuft.lean,
        season === 'winter' ? '#f7f9fc' : palette.flowerDrifts[tuft.petalColorIdx % palette.flowerDrifts.length],
        season === 'winter' ? 0.5 : 0.68,
        0.15,
      );
    }
  }
  ctx.restore();

  // Narrower, warmer S-curve stepping-stone path leading directly toward the arbor & cottage focal cluster
  const pathSamples = 24;
  const leftEdge: Array<{ x: number; y: number }> = [];
  const rightEdge: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= pathSamples; i += 1) {
    const t = i / pathSamples;
    const sample = samplePathPoint(t);
    const wobble = Math.sin(t * Math.PI * 5) * sample.halfW * 0.08;
    const hw = sample.halfW + wobble;
    leftEdge.push(metrics.projectPoint(sample.x - sample.nx * hw, sample.y - sample.ny * hw * 0.42));
    rightEdge.push(metrics.projectPoint(sample.x + sample.nx * hw, sample.y + sample.ny * hw * 0.42));
  }

  // Soft outer earthen bleed wash (watercolor edge, no crisp vector stroke)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(leftEdge[0].x, leftEdge[0].y);
  for (let i = 1; i < leftEdge.length; i += 1) {
    ctx.lineTo(leftEdge[i].x, leftEdge[i].y);
  }
  for (let i = rightEdge.length - 1; i >= 0; i -= 1) {
    ctx.lineTo(rightEdge[i].x, rightEdge[i].y);
  }
  ctx.closePath();

  ctx.fillStyle = palette.pathEdge;
  ctx.globalAlpha = 0.44;
  ctx.fill();

  ctx.fillStyle = palette.pathBase;
  ctx.globalAlpha = 0.72;
  ctx.fill();

  // Internal dry-brush gravel & mossy earth texture strokes clipped to the narrower S-curve path
  ctx.save();
  ctx.clip();
  const pathRng = createSeededRng(3617);
  for (let i = 0; i < 42; i += 1) {
    const t = pathRng();
    const sample = samplePathPoint(t);
    const lateral = (pathRng() - 0.5) * sample.halfW * 1.65;
    const pt = metrics.projectPoint(sample.x + sample.nx * lateral, sample.y + sample.ny * lateral * 0.42);
    const dabScale = 0.55 + (1 - t) * 0.55;
    drawDryBrushDab(
      ctx,
      pt.x,
      pt.y,
      (12 + pathRng() * 14) * scale * dabScale,
      (2.4 + pathRng() * 2.2) * scale * dabScale,
      sample.tangentAngle + (pathRng() - 0.5) * 0.4,
      i % 3 === 0 ? palette.groundcover[1] : i % 2 === 0 ? palette.pathEdge : palette.stoneHighlight,
      i % 3 === 0 ? 0.2 : 0.28,
      0.14,
    );
  }
  ctx.restore();
  ctx.restore();

  // Soft tucked garden footpath continuing briefly past the rose arbor to the cottage doorway
  const spurStart = metrics.projectPoint(0.795, 0.458);
  const spurCtrl = metrics.projectPoint(0.832, 0.452);
  const spurEnd = metrics.projectPoint(0.86, 0.436);
  ctx.save();
  ctx.strokeStyle = palette.pathBase;
  ctx.globalAlpha = 0.52;
  ctx.lineWidth = Math.max(3, 6.5 * scale);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(spurStart.x, spurStart.y);
  ctx.quadraticCurveTo(spurCtrl.x, spurCtrl.y, spurEnd.x, spurEnd.y);
  ctx.stroke();
  ctx.restore();

  // Hand-painted stepping stones: smaller, warmer, more numerous gouache dabs with grounded underside shadows
  for (let i = 0; i < PATH_STONES.length; i += 1) {
    const stone = PATH_STONES[i];
    const pt = metrics.projectPoint(stone.x, stone.y);
    const srx = stone.rx * scale * (isPortrait ? 0.82 : 1);
    const sry = stone.ry * scale * (isPortrait ? 0.9 : 1);
    const sSeed = 3900 + i * 43;

    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(stone.rot);

    // Soft grounded underside shadow wash
    ctx.fillStyle = palette.shadowColor;
    ctx.globalAlpha = 0.68;
    traceOrganicContour(ctx, 1.1 * scale, 2.5 * scale, srx * 1.04, sry * 1.08, sSeed + 2, 0.11, 10);
    ctx.fill();

    // Organic mottled warm sandstone watercolor glaze with crisp dried-paper rim on alternating stones
    drawGouacheWash(ctx, 0, 0, srx, sry, palette.stoneFill, palette.pathBase, palette.stoneStroke, sSeed, {
      highlightColor: palette.stoneHighlight,
      wobble: 0.13,
      alpha: 0.9,
      rimAlpha: 0.36,
      rimWidth: Math.max(0.75, 1.0 * scale),
      points: 10,
      hardEdge: i % 3 === 0,
    });

    // Subtle sunlit top-left gouache edge dab
    drawDryBrushDab(
      ctx,
      -srx * 0.14,
      -sry * 0.34,
      srx * 1.02,
      sry * 0.25,
      -0.06,
      palette.stoneHighlight,
      0.56,
      0.14,
    );

    if (season === 'winter') {
      drawDryBrushDab(ctx, srx * 0.1, -sry * 0.24, srx * 0.78, sry * 0.28, 0.08, '#f4f7fb', 0.58, 0.12);
    }

    ctx.restore();
  }

  // Clustered stepping-stone edging blooms & mossy pebbles
  ctx.save();
  for (let i = 0; i < layout.pathEdgingFlowers.length; i += 1) {
    const edge = layout.pathEdgingFlowers[i];
    const pt = metrics.projectPoint(edge.x, edge.y);
    const s = edge.scale * scale;
    if (edge.isPebble) {
      drawGouacheWash(ctx, pt.x, pt.y, 4.2 * s, 2.4 * s, palette.stoneFill, palette.pathBase, palette.stoneStroke, 4500 + i * 19, {
        highlightColor: palette.stoneHighlight,
        wobble: 0.14,
        alpha: 0.88,
        rimAlpha: 0.25,
        points: 8,
      });
    } else {
      // Soft leaf cluster dab + 3 overlapping gouache flower dabs
      drawDryBrushDab(
        ctx,
        pt.x,
        pt.y + 1.8 * s,
        9.5 * s,
        3.2 * s,
        0.15,
        palette.groundcover[edge.colorIdx % palette.groundcover.length],
        0.74,
        0.15,
      );
      const col = palette.flowerDrifts[edge.colorIdx % palette.flowerDrifts.length];
      const alt = palette.flowerDrifts[(edge.colorIdx + 1) % palette.flowerDrifts.length];
      drawDryBrushDab(ctx, pt.x - 2.2 * s, pt.y, 4.4 * s, 1.9 * s, -0.35, col, season === 'winter' ? 0.65 : 0.86, 0.18);
      drawDryBrushDab(ctx, pt.x + 2.1 * s, pt.y - 0.9 * s, 4.2 * s, 1.8 * s, 0.42, alt, season === 'winter' ? 0.6 : 0.84, 0.18);
      drawDryBrushDab(ctx, pt.x, pt.y - 2.2 * s, 4.5 * s, 2 * s, 0.1, col, season === 'winter' ? 0.68 : 0.88, 0.16);
      if (season !== 'winter') {
        drawDryBrushDab(ctx, pt.x, pt.y - 1.1 * s, 2 * s, 1 * s, 0.2, PAPER_BASE_HEX, 0.92, 0.08, false);
      }
    }
  }
  ctx.restore();

  // Pond painterly base water wash & bank stones (roundish in portrait via metrics.pond!)
  const { cx: pondX, cy: pondY, rx: pondRx, ry: pondRy, rotation: pondRot } = metrics.pond;
  ctx.save();
  ctx.translate(pondX, pondY);
  ctx.rotate(pondRot);

  // Soft mossy/snowy pond bank rim shadow
  ctx.fillStyle = season === 'winter' ? 'rgba(92, 114, 152, 0.32)' : 'rgba(38, 58, 42, 0.28)';
  traceOrganicContour(ctx, 0, 3 * scale, pondRx * 1.07, pondRy * 1.09, 5101, 0.06, 18);
  ctx.fill();

  // Deep water base translucent watercolor glaze (warm paper shows softly through shallows)
  const pondGrad = ctx.createRadialGradient(
    -pondRx * 0.2,
    -pondRy * 0.24,
    pondRy * 0.08,
    0,
    0,
    pondRx * 1.04,
  );
  pondGrad.addColorStop(0, palette.pondInner);
  pondGrad.addColorStop(0.68, palette.pondOuter);
  pondGrad.addColorStop(1, palette.pondDeep);
  ctx.globalAlpha = dusk ? 0.92 : 0.84;
  ctx.fillStyle = pondGrad;
  traceOrganicContour(ctx, 0, 0, pondRx, pondRy, 5100, 0.055, 18);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Internal translucent watercolor water-brush streaks, wet-on-wet backruns & strongest valley granulation
  ctx.save();
  traceOrganicContour(ctx, 0, 0, pondRx * 0.99, pondRy * 0.99, 5100, 0.055, 18);
  ctx.clip();
  for (let i = 0; i < 9; i += 1) {
    const wy = (-0.65 + (i / 8) * 1.3) * pondRy;
    drawBrushBandWash(
      ctx,
      -pondRx * 0.95,
      wy,
      pondRx * 0.95,
      wy + (i % 2 === 0 ? 3 : -3) * scale,
      pondRy * 0.16,
      i % 2 === 0 ? palette.pondInner : palette.pondDeep,
      0.2,
      5150 + i * 29,
    );
  }
  for (const br of watercolorPlan.backruns) {
    if (br.zone !== 'pond') continue;
    // Transform world backrun coordinates into pond-local space
    const dx = br.x - pondX;
    const dy = br.y - pondY;
    const cos = Math.cos(-pondRot);
    const sin = Math.sin(-pondRot);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    drawWatercolorBackrun(ctx, lx, ly, br.rx, br.ry, palette.pondDeep, br.seed, br.alpha, true);
  }
  applyGranulationInClip(
    ctx,
    -pondRx * 1.1,
    -pondRy * 1.1,
    pondRx * 2.2,
    pondRy * 2.2,
    watercolorPlan.granulationStrength.pond,
  );
  ctx.restore();

  // Capillary watercolor pigment-pooling edge darkening around shoreline
  ctx.strokeStyle = palette.pondDeep;
  ctx.globalAlpha = 0.44;
  ctx.lineWidth = Math.max(1.4, 2.5 * scale);
  traceOrganicContour(ctx, 0, 0, pondRx * 0.99, pondRy * 0.99, 5100, 0.055, 18);
  ctx.stroke();
  ctx.globalAlpha = 0.56;
  ctx.lineWidth = Math.max(0.75, 1.0 * scale);
  traceOrganicContour(ctx, 0, 0, pondRx * 0.996, pondRy * 0.996, 5100, 0.055, 18);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();

  // Hand-painted pond bank stones (no cartoon outlines)
  for (let i = 0; i < POND_BANK_STONES.length; i += 1) {
    const bs = POND_BANK_STONES[i];
    const sx = pondX + Math.cos(bs.angle) * pondRx * 1.04;
    const sy = pondY + Math.sin(bs.angle) * pondRy * 1.06;
    const srx = bs.rx * scale;
    const sry = bs.ry * scale;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(bs.angle * 0.2);
    ctx.fillStyle = palette.shadowColor;
    traceOrganicContour(ctx, 0.8 * scale, 2 * scale, srx * 1.04, sry * 1.04, 5200 + i * 17, 0.12, 8);
    ctx.fill();
    drawGouacheWash(ctx, 0, 0, srx, sry, palette.stoneFill, palette.pathBase, palette.stoneStroke, 5210 + i * 17, {
      highlightColor: palette.stoneHighlight,
      wobble: 0.12,
      alpha: 0.92,
      rimAlpha: 0.26,
      points: 8,
    });
    drawDryBrushDab(ctx, -srx * 0.16, -sry * 0.32, srx * 0.95, sry * 0.26, -0.1, palette.stoneHighlight, 0.65, 0.12);
    ctx.restore();
  }
}

/** Dynamic per-frame pond reflections, shimmer, ripples, lily pads, and swaying shore reeds. */
function drawDynamicPondDetails(
  ctx: CanvasRenderingContext2D,
  metrics: SceneMetrics,
  palette: SeasonPalette,
  season: Season,
  dusk: boolean,
  timeSec: number,
): void {
  const { scale } = metrics;
  const { cx: pondX, cy: pondY, rx: pondRx, ry: pondRy, rotation: pondRot } = metrics.pond;

  ctx.save();
  ctx.save();
  ctx.translate(pondX, pondY);
  ctx.rotate(pondRot);
  traceOrganicContour(ctx, 0, 0, pondRx * 0.97, pondRy * 0.97, 5100, 0.055, 18);
  ctx.clip();

  // Gentle swaying sky reflection wash
  ctx.fillStyle = palette.skyBottom;
  ctx.globalAlpha = dusk ? 0.13 : 0.2;
  traceOrganicContour(
    ctx,
    -pondRx * 0.12 + Math.sin(timeSec * 0.65) * 3.5 * scale,
    -pondRy * 0.26,
    pondRx * 0.6,
    pondRy * 0.34,
    5301,
    0.14,
    10,
  );
  ctx.fill();

  // Reserved paper-white water sparkles catching sunlight across ripples (broken dry-brush glints)
  const shimmerCol = dusk ? palette.lanternGlow : PAPER_BASE_HEX;
  for (let r = 0; r < 6; r += 1) {
    const ryOff = (-0.5 + r * 0.2) * pondRy;
    const rxOff = Math.sin(timeSec * 1.05 + r * 1.5) * 8 * scale + (r - 2.5) * pondRx * 0.08;
    const barW = (16 + (r % 3) * 10) * scale;
    const pulse = 0.65 + 0.35 * Math.sin(timeSec * 1.7 + r);
    drawDryBrushDab(
      ctx,
      rxOff,
      ryOff,
      barW,
      1.35 * scale,
      0.02,
      shimmerCol,
      (dusk ? 0.28 : 0.62) * pulse,
      0.08,
      true,
    );
  }
  ctx.globalAlpha = 1;

  if (season === 'winter') {
    ctx.strokeStyle = 'rgba(242, 248, 255, 0.72)';
    ctx.lineWidth = 4 * scale;
    traceOrganicContour(ctx, 0, 0, pondRx * 0.94, pondRy * 0.94, 5100, 0.055, 18);
    ctx.stroke();

    ctx.fillStyle = 'rgba(232, 243, 255, 0.24)';
    ctx.beginPath();
    ctx.moveTo(-pondRx * 0.55, -pondRy * 0.7);
    ctx.lineTo(-pondRx * 0.15, -pondRy * 0.7);
    ctx.lineTo(-pondRx * 0.45, pondRy * 0.7);
    ctx.lineTo(-pondRx * 0.78, pondRy * 0.7);
    ctx.closePath();
    ctx.fill();
  }

  // Soft concentric ripples
  ctx.strokeStyle = palette.pondHighlight;
  ctx.lineWidth = Math.max(0.9, 1.25 * scale);
  for (let i = 0; i < 4; i += 1) {
    const phase = (timeSec * 0.36 + i * 0.25) % 1;
    const rx = (7 + phase * 30) * scale;
    const ry = rx * 0.38;
    ctx.globalAlpha = (1 - phase) * (season === 'winter' ? 0.26 : 0.48);
    ctx.beginPath();
    ctx.ellipse(
      (i - 1.5) * pondRx * 0.22,
      i % 2 === 0 ? -pondRy * 0.16 : pondRy * 0.22,
      rx,
      ry,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  if (season !== 'winter') {
    for (let idx = 0; idx < POND_LILY_PADS.length; idx += 1) {
      const pad = POND_LILY_PADS[idx];
      const px = pondRx * pad.dx;
      const py = pondRy * pad.dy;
      const pr = pad.r * scale;
      ctx.fillStyle = season === 'autumn' ? '#878348' : '#4e8050';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.ellipse(px, py, pr, pr * 0.58, pad.rot, 0.38, Math.PI * 2 - 0.08);
      ctx.closePath();
      ctx.fill();

      drawDryBrushDab(
        ctx,
        px - pr * 0.16,
        py - pr * 0.08,
        pr * 0.9,
        pr * 0.24,
        pad.rot,
        season === 'autumn' ? '#a99e58' : '#73a669',
        0.72,
        0.15,
      );

      if (pad.bloom && (season === 'spring' || season === 'summer')) {
        const petalCol = season === 'spring' ? '#f3c5cf' : '#f8ebd0';
        for (let p = 0; p < 5; p += 1) {
          const a = (p / 5) * Math.PI * 2;
          drawDryBrushDab(
            ctx,
            px + Math.cos(a) * 2.8 * scale,
            py - 1.5 * scale + Math.sin(a) * 1.6 * scale,
            5 * scale,
            1.6 * scale,
            a,
            petalCol,
            0.9,
            0.15,
          );
        }
        ctx.fillStyle = '#efc45e';
        ctx.beginPath();
        ctx.arc(px, py - 1.5 * scale, 1.45 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // Swaying decorative cattail tuft on outer east-north shore (clear of all pond anchors)
  const reedX = pondX + Math.cos(-0.48) * pondRx * 1.08;
  const reedY = pondY + Math.sin(-0.48) * pondRy * 1.08;
  const reedSway = Math.sin(timeSec * 1.45) * 2 * scale;
  ctx.strokeStyle = palette.grassFill;
  ctx.lineWidth = Math.max(1, 1.45 * scale);
  ctx.lineCap = 'round';
  for (let k = -1; k <= 1; k += 1) {
    const rxTip = reedX + k * 5 * scale + reedSway;
    const ryTip = reedY - (18 + (k === 0 ? 5 : 0)) * scale;
    ctx.beginPath();
    ctx.moveTo(reedX + k * 2 * scale, reedY);
    ctx.quadraticCurveTo(reedX + k * 3 * scale, reedY - 9 * scale, rxTip, ryTip);
    ctx.stroke();
    if (k !== 1) {
      drawDryBrushDab(ctx, rxTip, ryTip + 4 * scale, 8.8 * scale, 2.1 * scale, -Math.PI * 0.5 + 0.08 * k, '#6b4a34', 0.92, 0.08);
    }
  }
  ctx.restore();
}

export const MIN_EMPTY_ANCHOR_HIT_RADIUS = 22;

function drawEmptyAnchor(
  ctx: CanvasRenderingContext2D,
  anchor: PlantAnchor,
  metrics: SceneMetrics,
  isHovered: boolean,
  dusk: boolean,
  timeSec: number,
  reducedMotion: boolean,
): void {
  const { x, y } = metrics.projectPoint(anchor.x, anchor.y);
  const pulse = reducedMotion
    ? 0
    : 0.5 + 0.5 * Math.sin(timeSec * 1.9 + anchor.x * 7 + anchor.y * 5);
  const baseRadius = (isHovered ? 14 : 10.5) * anchor.depthScale * metrics.scale;
  const r = baseRadius * (1 + (isHovered ? 0.04 : pulse * 0.09));

  ctx.save();
  if (isHovered) {
    drawGlowRing(
      ctx,
      x,
      y,
      Math.max(MIN_EMPTY_ANCHOR_HIT_RADIUS, r * 1.9),
      dusk ? 'rgba(252, 232, 178, 0.48)' : 'rgba(250, 234, 188, 0.55)',
      pulse,
    );
  } else {
    const auraAlpha = dusk ? 0.14 + pulse * 0.12 : 0.1 + pulse * 0.1;
    drawGlowRing(
      ctx,
      x,
      y,
      Math.max(16, r * 1.55),
      `rgba(250, 238, 198, ${auraAlpha.toFixed(3)})`,
      pulse,
    );
  }

  ctx.strokeStyle = isHovered
    ? 'rgba(252, 242, 214, 0.85)'
    : dusk
      ? `rgba(242, 232, 206, ${(0.3 + pulse * 0.16).toFixed(3)})`
      : `rgba(92, 82, 68, ${(0.24 + pulse * 0.14).toFixed(3)})`;
  ctx.fillStyle = isHovered
    ? 'rgba(252, 244, 220, 0.28)'
    : `rgba(255, 250, 236, ${(0.1 + pulse * 0.07).toFixed(3)})`;
  ctx.lineWidth = isHovered ? 1.6 : 1.05;
  ctx.shadowColor = isHovered ? 'rgba(252, 236, 186, 0.55)' : 'rgba(252, 244, 224, 0.35)';
  ctx.shadowBlur = isHovered ? 6 : 3;
  ctx.setLineDash(isHovered ? [] : [3, 3.5]);
  traceOrganicContour(ctx, x, y, r, r * 0.56, anchor.x * 900 + anchor.y * 500, 0.08, 12);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function withRgbaAlpha(color: string, alpha: number): string {
  const safeAlpha = Math.max(0, Math.min(1, alpha)).toFixed(3);
  if (color.startsWith('#') && color.length === 7) {
    return hexToRgba(color, Number(safeAlpha));
  }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(color);
  if (m) {
    return `rgba(${Math.round(Number(m[1]))}, ${Math.round(Number(m[2]))}, ${Math.round(Number(m[3]))}, ${safeAlpha})`;
  }
  return color;
}

function extractColorAlpha(color: string, fallback = 0.2): number {
  const m = /^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/i.exec(color);
  if (!m) return fallback;
  const parsed = Number(m[1]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  shadowColor = 'rgba(64, 72, 58, 0.20)',
): void {
  const safeRx = Math.max(4, rx);
  const safeRy = Math.max(2, ry);
  const seed = Math.round(Math.abs(x * 13 + y * 7));
  const baseAlpha = Math.max(0.12, Math.min(0.36, extractColorAlpha(shadowColor, 0.2)));
  const poolOuterR = safeRx * 1.24;

  ctx.save();
  // 1. Soft elliptically-scaled radial watercolor wash pool fading smoothly to alpha 0 all 360° around
  ctx.save();
  ctx.translate(x, y + 2);
  ctx.scale(1, safeRy / safeRx);
  const poolGrad = ctx.createRadialGradient(0, 0, Math.max(1, safeRx * 0.08), 0, 0, poolOuterR);
  poolGrad.addColorStop(0, withRgbaAlpha(shadowColor, baseAlpha * 0.95));
  poolGrad.addColorStop(0.55, withRgbaAlpha(shadowColor, baseAlpha * 0.5));
  poolGrad.addColorStop(1, withRgbaAlpha(shadowColor, 0));
  ctx.fillStyle = poolGrad;
  traceOrganicContour(ctx, 0, 0, poolOuterR, poolOuterR, seed + 5, 0.12, 12);
  ctx.fill();
  ctx.restore();

  // 2. Feathered wet-on-wet organic shadow glaze pooled subtly along the lee side
  ctx.fillStyle = shadowColor;
  ctx.shadowColor = shadowColor;
  ctx.shadowBlur = Math.max(5, Math.min(13, safeRx * 0.34));
  ctx.globalAlpha = 0.36;
  traceOrganicContour(
    ctx,
    x + safeRx * 0.07,
    y + 2.2,
    safeRx * 0.92,
    safeRy * 0.92,
    seed + 11,
    0.15,
    10,
  );
  ctx.fill();

  // 3. Soft contact anchor directly under the stem/trunk roots
  ctx.globalAlpha = 0.28;
  traceOrganicContour(ctx, x, y + 1.4, safeRx * 0.56, safeRy * 0.54, seed, 0.1, 10);
  ctx.fill();
  ctx.restore();
}

function drawGlowRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  pulse: number,
): void {
  ctx.save();
  const r = radius * (1 + pulse * 0.08);
  const grad = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(255, 240, 195, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawUserPlantDistinctnessHalo(
  plant: PlantDrawContext,
  centerX: number,
  centerY: number,
  haloRx: number,
  haloRy: number,
  groundRx: number,
  groundRy: number,
): void {
  const { ctx, x, y, scale, style, sway, isHovered, isSelected, reducedMotion, seed } = plant;
  const { halo } = style;
  const safeHaloRx = Math.max(15 * scale, haloRx);
  const safeHaloRy = Math.max(15 * scale, haloRy);
  const safeGroundRx = Math.max(12 * scale, groundRx);
  const safeGroundRy = Math.max(4.5 * scale, groundRy);
  const pulse = reducedMotion ? 0 : Math.sin(sway * 1.4);
  const blurScale = Math.max(0.75, Math.min(1.3, scale));

  const groundAlpha = isSelected
    ? Math.min(0.68, halo.groundLightHoverAlpha + 0.06)
    : isHovered
      ? halo.groundLightHoverAlpha
      : halo.groundLightRestAlpha;
  const haloGlowAlpha = Math.max(
    0.16,
    Math.min(
      0.76,
      (isSelected ? halo.hoverAlpha + 0.08 : isHovered ? halo.hoverAlpha : halo.restAlpha) +
        pulse * (isHovered || isSelected ? 0.04 : 0.025),
    ),
  );
  const haloRingAlpha = Math.min(
    0.85,
    isSelected
      ? halo.hoverAlpha * 1.18
      : isHovered
        ? halo.hoverAlpha * 1.04
        : halo.restAlpha * 0.88,
  );

  // 1. Soft elliptically-scaled sunlit ground light spot fading smoothly to alpha 0 on all sides
  ctx.save();
  const groundOuterRx = safeGroundRx * (isSelected ? 1.65 : isHovered ? 1.54 : 1.32);
  const groundOuterRy = safeGroundRy * (isSelected ? 1.65 : isHovered ? 1.54 : 1.32);
  ctx.save();
  ctx.translate(x, y + 1.5);
  ctx.scale(1, groundOuterRy / groundOuterRx);
  const groundGrad = ctx.createRadialGradient(
    0,
    0,
    Math.max(1, groundOuterRx * 0.1),
    0,
    0,
    groundOuterRx,
  );
  groundGrad.addColorStop(0, hexToRgba(halo.groundLightColor, groundAlpha));
  groundGrad.addColorStop(0.55, hexToRgba(halo.glowColor, groundAlpha * 0.45));
  groundGrad.addColorStop(1, hexToRgba(halo.groundLightColor, 0));
  ctx.fillStyle = groundGrad;
  ctx.beginPath();
  ctx.arc(0, 0, groundOuterRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (isHovered || isSelected) {
    ctx.strokeStyle = hexToRgba(halo.ringColor, isSelected ? 0.72 : 0.52);
    ctx.shadowColor = hexToRgba(halo.glowColor, 0.55);
    ctx.shadowBlur = (isSelected ? 8 : 5.5) * blurScale;
    ctx.lineWidth = (isSelected ? 1.6 : 1.2) * blurScale;
    traceOrganicContour(ctx, x, y + 1.5, safeGroundRx * 1.08, safeGroundRy * 1.08, seed, 0.06, 12);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Warm translucent highlight halo glow framing the plant silhouette
  ctx.save();
  const maxHaloAxis = Math.max(safeHaloRx, safeHaloRy);
  const glowR = maxHaloAxis * (isSelected ? 1.48 : isHovered ? 1.38 : 1.22) * (1 + pulse * 0.035);
  const glowGrad = ctx.createRadialGradient(
    centerX,
    centerY,
    Math.max(1.5, glowR * 0.14),
    centerX,
    centerY,
    glowR,
  );
  glowGrad.addColorStop(0, hexToRgba(halo.glowColor, haloGlowAlpha));
  glowGrad.addColorStop(0.55, hexToRgba(halo.glowColor, haloGlowAlpha * 0.42));
  glowGrad.addColorStop(1, hexToRgba(halo.glowColor, 0));
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(centerX, centerY, glowR, 0, Math.PI * 2);
  ctx.fill();

  // 3. Feathered warm highlight halo ring comfortably outside the foliage silhouette
  const ringExpand = (isSelected ? 1.18 : isHovered ? 1.13 : 1.05) * (1 + pulse * 0.02);
  const ringRx = safeHaloRx * ringExpand;
  const ringRy = safeHaloRy * ringExpand;
  ctx.strokeStyle = hexToRgba(halo.ringColor, haloRingAlpha);
  ctx.shadowColor = hexToRgba(halo.glowColor, Math.min(0.75, haloRingAlpha * 0.92));
  ctx.shadowBlur = (isSelected ? 11 : isHovered ? 8.5 : 5.5) * blurScale;
  ctx.lineWidth = Math.max(1.0, (isSelected ? 2.0 : isHovered ? 1.65 : 1.1) * blurScale);
  traceOrganicContour(ctx, centerX, centerY, ringRx, ringRy, seed + 71, 0.05, 16);
  ctx.stroke();
  ctx.restore();
}

function drawAuraIfSpecial(
  plant: PlantDrawContext,
  centerX: number,
  centerY: number,
  radius: number,
): void {
  if (!plant.anniversary && plant.stage !== 4 && !plant.inPlantedSeason) return;
  const pulse = Math.sin(plant.sway * 1.5);
  const color = plant.anniversary
    ? 'rgba(250, 214, 118, 0.56)'
    : plant.inPlantedSeason
      ? 'rgba(248, 224, 158, 0.26)'
      : 'rgba(182, 224, 186, 0.28)';
  drawGlowRing(plant.ctx, centerX, centerY, radius, color, pulse);

  // Extra anniversary shimmer ring + gentle golden sparkles so the anniversary bloom stands out
  if (plant.anniversary) {
    const { ctx, scale } = plant;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 232, 156, ${(0.45 + pulse * 0.2).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.2, 1.3 * scale);
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius * (0.68 + pulse * 0.04), 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + plant.sway * 0.45;
      const dist = radius * (0.52 + (i % 2) * 0.22);
      const sx = centerX + Math.cos(a) * dist;
      const sy = centerY + Math.sin(a) * dist * 0.72;
      const sr = (1.6 + (i % 2) * 0.9) * scale;
      ctx.fillStyle = 'rgba(255, 244, 194, 0.92)';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawWateringFeedback(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  progress: number,
): void {
  const fade = 1 - progress;
  ctx.save();
  for (let i = 0; i < 2; i += 1) {
    const p = Math.min(1, Math.max(0, progress * 1.2 - i * 0.2));
    if (p <= 0) continue;
    const rx = (12 + p * 26) * scale;
    const ry = rx * 0.38;
    ctx.strokeStyle = `rgba(120, 196, 218, ${((1 - p) * 0.78).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.2, 1.5 * scale * (1 - p * 0.5));
    ctx.beginPath();
    ctx.ellipse(x, y + 2, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let d = 0; d < 5; d += 1) {
    const spread = (d - 2) * 8 * scale;
    const rise = (8 + progress * 34 + (d % 2) * 6) * scale;
    ctx.fillStyle = `rgba(155, 220, 236, ${(fade * 0.88).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(x + spread, y - rise, 1.9 * scale, 3 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMilestoneTree(plant: PlantDrawContext): PlantDrawResult {
  const { ctx, x, y, scale, stage, seed, season, style, sway, anniversary, inPlantedSeason } =
    plant;
  const rng = createSeededRng(seed);
  const trunkH = [18, 34, 52, 72, 88][stage] * scale;
  const trunkW = [2.4, 4.2, 6.4, 9, 11][stage] * scale;
  const canopyR = [10, 18, 28, 39, 48][stage] * scale;
  const topX = x + sway * (stage >= 2 ? 3.5 : 1.5) * scale;
  const topY = y - trunkH;
  const curveMidX = x + (rng() - 0.5) * 6 * scale;
  const blurPx = style.edgeBlurPx * Math.max(0.75, Math.min(1.35, scale));

  drawUserPlantDistinctnessHalo(
    plant,
    topX,
    topY - canopyR * 0.04,
    Math.max(22 * scale, canopyR * 1.24),
    Math.max(19 * scale, canopyR * 1.08),
    Math.max(16 * scale, canopyR * 0.88),
    Math.max(6 * scale, canopyR * 0.34),
  );
  drawGroundShadow(ctx, x, y, canopyR * 0.78, canopyR * 0.28, style.groundShadowTint);
  drawAuraIfSpecial(plant, topX, topY - canopyR * 0.2, canopyR * 1.55);

  ctx.save();
  const hasLeafyCrown = stage > 0 && !(season === 'winter' && stage < 4);
  const shadowCol = stage === 4 ? style.evergreen : style.foliageShadow;
  const midCol = stage === 4 ? style.foliageShadow : style.foliageMid;
  const lightCol = stage === 4 ? style.foliageMid : style.foliageLight;
  const crownCenterY = topY - canopyR * 0.02;

  // Soft translucent watercolor wash halo tucked behind branch forks
  if (hasLeafyCrown) {
    drawSoftWatercolorWash(
      ctx,
      topX + canopyR * 0.04,
      crownCenterY + canopyR * 0.1,
      canopyR * 0.68,
      canopyR * 0.5,
      shadowCol,
      style.washAlpha * 0.82,
      blurPx * 1.15,
      seed + 17,
    );
  }

  // Soft watercolor bark wash trunk (translucent + feathered edges, delicate colored-pencil grain — no hard ink outline)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalAlpha = Math.min(0.78, style.dabAlpha + 0.18);
  ctx.strokeStyle = style.trunkColor;
  ctx.shadowColor = hexToRgba(style.trunkColor, 0.34);
  ctx.shadowBlur = blurPx * 0.45;
  ctx.lineWidth = trunkW;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(curveMidX, y - trunkH * 0.5, topX, topY);
  ctx.stroke();

  // Warm sunlit parchment-umber edge wash along left of trunk
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.globalAlpha = style.washAlpha * 0.9;
  ctx.strokeStyle = style.trunkHighlight;
  ctx.lineWidth = Math.max(0.8, trunkW * 0.36);
  ctx.beginPath();
  ctx.moveTo(x - trunkW * 0.2, y - 2 * scale);
  ctx.quadraticCurveTo(curveMidX - trunkW * 0.2, y - trunkH * 0.5, topX - trunkW * 0.15, topY + 2 * scale);
  ctx.stroke();

  // Delicate colored-pencil bark grain + angled bark hatching along shaded right side of trunk
  ctx.globalAlpha = style.pencilStrokeAlpha;
  ctx.strokeStyle = style.pencilHatchColor;
  ctx.lineWidth = Math.max(0.6, Math.min(1.4, trunkW * 0.14));
  ctx.beginPath();
  ctx.moveTo(x + trunkW * 0.26, y - 1 * scale);
  ctx.quadraticCurveTo(curveMidX + trunkW * 0.22, y - trunkH * 0.5, topX + trunkW * 0.15, topY + 3 * scale);
  const barkTicks = 3 + stage;
  for (let t = 0; t < barkTicks; t += 1) {
    const u = (t + 0.5) / (barkTicks + 0.5);
    const inv = 1 - u;
    const bx = inv * inv * x + 2 * inv * u * curveMidX + u * u * topX;
    const by = inv * inv * y + 2 * inv * u * (y - trunkH * 0.5) + u * u * topY;
    ctx.moveTo(bx + trunkW * 0.05, by + 1.2 * scale);
    ctx.lineTo(bx + trunkW * 0.38, by - 2.2 * scale);
  }
  ctx.stroke();

  if (stage >= 2) {
    ctx.globalAlpha = style.dabAlpha + 0.08;
    ctx.strokeStyle = style.trunkColor;
    ctx.shadowColor = hexToRgba(style.trunkColor, 0.26);
    ctx.shadowBlur = blurPx * 0.32;
    ctx.lineWidth = trunkW * 0.42;
    const branchCount = stage >= 3 ? 3 : 2;
    for (let i = 0; i < branchCount; i += 1) {
      const dir = i % 2 === 0 ? -1 : 1;
      const startY = y - trunkH * (0.62 + i * 0.11);
      ctx.beginPath();
      ctx.moveTo(x + sway * 1.2 * scale, startY);
      ctx.quadraticCurveTo(
        x + dir * canopyR * 0.3,
        startY - 6 * scale,
        topX + dir * canopyR * (0.48 + rng() * 0.16),
        startY - canopyR * 0.38,
      );
      ctx.stroke();
    }
  }
  ctx.restore();

  // Canopy (soft translucent watercolor washes + feathered dry-brush foliage + colored-pencil hatching)
  if (stage === 0) {
    drawSoftWatercolorWash(ctx, topX, topY - 3 * scale, 9 * scale, 5 * scale, style.foliageLight, style.washAlpha * 0.72, blurPx * 0.75, seed + 5);
    drawDryBrushDab(ctx, topX - 5 * scale, topY - 2 * scale, 12 * scale, 3.6 * scale, -0.45, style.foliageShadow, style.dabAlpha + 0.08, 0.22);
    drawDryBrushDab(ctx, topX + 5 * scale, topY - 4 * scale, 12 * scale, 3.6 * scale, 0.42, style.foliageMid, style.dabAlpha + 0.1, -0.2);
    drawColoredPencilHatching(
      ctx,
      topX,
      topY - 3 * scale,
      7.5 * scale,
      4.5 * scale,
      style.pencilHatchColor,
      style.pencilStrokeAlpha * 0.9,
      4,
      -0.42,
      seed + 131,
      { lineWidth: Math.max(0.6, 0.75 * scale), biasLowerRight: false },
    );
  } else if (season === 'winter' && stage < 4) {
    drawSoftWatercolorWash(
      ctx,
      topX,
      topY - canopyR * 0.12,
      canopyR * 0.72,
      canopyR * 0.46,
      style.snowShadow,
      style.washAlpha * 0.42,
      blurPx * 1.05,
      seed + 223,
    );
    for (let i = 0; i < 5; i += 1) {
      const a = -Math.PI * 0.88 + (i / 4) * Math.PI * 0.76;
      const bx = topX + Math.cos(a) * canopyR * 0.82;
      const by = topY + Math.sin(a) * canopyR * 0.68;
      ctx.save();
      ctx.globalAlpha = style.dabAlpha + 0.08;
      ctx.strokeStyle = style.trunkColor;
      ctx.shadowColor = hexToRgba(style.trunkColor, 0.25);
      ctx.shadowBlur = blurPx * 0.35;
      ctx.lineWidth = 1.9 * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.restore();

      // Delicate frosted watercolor snow mist along the upper edge of bare winter branches
      const branchLen = Math.hypot(bx - topX, by - topY);
      const branchAng = Math.atan2(by - topY, bx - topX);
      drawDryBrushDab(
        ctx,
        (topX + bx) * 0.5,
        (topY + by) * 0.5 - 1.5 * scale,
        branchLen * 0.78,
        1.6 * scale,
        branchAng,
        style.snowWash,
        0.58,
        0.1,
        true,
      );
      drawDryBrushDab(
        ctx,
        (topX + bx) * 0.5 + 0.7 * scale,
        (topY + by) * 0.5 - 0.2 * scale,
        branchLen * 0.64,
        1.0 * scale,
        branchAng,
        style.snowShadow,
        0.26,
        0.08,
        false,
      );
    }
    drawColoredPencilHatching(
      ctx,
      topX,
      topY - canopyR * 0.14,
      canopyR * 0.68,
      canopyR * 0.44,
      style.pencilHatchColor,
      style.pencilStrokeAlpha * 0.85,
      6 + stage * 2,
      -Math.PI * 0.38,
      seed + 257,
      { crossHatch: true, lineWidth: Math.max(0.6, 0.8 * scale), biasLowerRight: false },
    );
  } else {
    const canopyPlan = buildBrokenCanopyPlan(topX, crownCenterY, canopyR, stage, seed);

    // Soft translucent watercolor wash clouds + feathered directional foliage clusters + colored-pencil hatching
    for (let i = 0; i < canopyPlan.clusters.length; i += 1) {
      const cl = canopyPlan.clusters[i];
      drawFoliageBrushCluster(
        ctx,
        cl.x,
        cl.y,
        cl.rx,
        cl.ry,
        shadowCol,
        midCol,
        lightCol,
        seed + cl.seedOffset,
        10 + stage * 2,
        {
          baseAlpha: style.dabAlpha + 0.06,
          dabScale: 1.12,
          openCanopy: true,
          skyHoles: canopyPlan.skyHoles,
          granulationStrength: 0.08,
          softEdgeBlur: blurPx,
          pencilHatchColor: style.pencilHatchColor,
          pencilHatchAlpha: style.pencilStrokeAlpha * 0.82,
        },
      );
    }

    // Wispy broken colored-pencil / dry-brush outer leaf-tip sprigs breaking the canopy silhouette
    for (let i = 0; i < canopyPlan.outerSprigs.length; i += 1) {
      const sp = canopyPlan.outerSprigs[i];
      drawDryBrushDab(
        ctx,
        sp.x,
        sp.y,
        sp.len,
        sp.hw,
        sp.angle,
        sp.isHighlight ? lightCol : i % 2 === 0 ? midCol : shadowCol,
        style.dabAlpha,
        0.22,
        true,
      );
    }

    if (season === 'winter' && stage === 4) {
      // Soft translucent watercolor snow veil settled over the upper evergreen crown
      const upperClusters = canopyPlan.clusters.filter((c) => c.y <= crownCenterY + canopyR * 0.08);
      for (let i = 0; i < Math.min(4, upperClusters.length); i += 1) {
        const c = upperClusters[i];
        drawSoftWatercolorWash(
          ctx,
          c.x,
          c.y - c.ry * 0.34,
          c.rx * 0.85,
          c.ry * 0.36,
          style.snowWash,
          style.washAlpha * 1.15,
          blurPx * 0.9,
          seed + 401 + i * 19,
        );
        drawSoftWatercolorWash(
          ctx,
          c.x + c.rx * 0.08,
          c.y - c.ry * 0.14,
          c.rx * 0.72,
          c.ry * 0.22,
          style.snowShadow,
          style.washAlpha * 0.5,
          blurPx * 0.7,
          seed + 451 + i * 19,
        );
      }
    }

    // Seasonal or anniversary soft watercolor blossom washes tucked onto leaf clusters
    if (anniversary || inPlantedSeason || season === 'spring') {
      const bloomCol = anniversary
        ? '#f0d89e'
        : inPlantedSeason
          ? style.blossomPalette[1] ?? '#e8d0a0'
          : style.blossomPalette[0] ?? '#e4bfc5';
      const dots = anniversary ? 14 : inPlantedSeason ? 9 : 7;
      for (let i = 0; i < dots; i += 1) {
        const bx = topX + (rng() - 0.5) * canopyR * 1.35;
        const by = crownCenterY - canopyR * 0.06 + (rng() - 0.5) * canopyR * 0.88;
        if (isInsideSkyHole(bx, by, canopyPlan.skyHoles)) continue;
        const bs = (anniversary ? 4.4 : 3.2) * scale;
        drawSoftWatercolorWash(ctx, bx, by, bs * 1.3, bs * 0.95, bloomCol, style.washAlpha * 1.15, blurPx * 0.55, seed + i * 29);
        drawDryBrushDab(ctx, bx, by, bs * 1.9, bs * 0.75, rng() * Math.PI, bloomCol, style.dabAlpha + 0.1, 0.18);
      }
    }
  }

  ctx.restore();
  return {
    radius: Math.max(22 * scale, canopyR * 1.1),
    centerOffsetY: trunkH * 0.82,
  };
}

function drawPhotoShrub(plant: PlantDrawContext, bloomColor: string | undefined): PlantDrawResult {
  const { ctx, x, y, scale, stage, seed, season, style, sway, anniversary, inPlantedSeason } =
    plant;
  const rng = createSeededRng(seed);
  const rawFlowerHex =
    bloomColor || style.blossomPalette[Math.floor(rng() * style.blossomPalette.length)];
  const flowerHex = muteWatercolorHex(rawFlowerHex, 0.26);
  const shrubR = [9.5, 16, 23, 30, 35][stage] * scale;
  const centerY = y - shrubR * 0.68;
  const blurPx = style.edgeBlurPx * Math.max(0.75, Math.min(1.3, scale));

  drawUserPlantDistinctnessHalo(
    plant,
    x + sway * 1.2 * scale,
    stage === 0 ? y - 11 * scale : centerY,
    Math.max(18 * scale, shrubR * 1.16),
    Math.max(16 * scale, shrubR * 0.98),
    Math.max(14 * scale, shrubR * 1.08),
    Math.max(5.5 * scale, shrubR * 0.38),
  );
  drawGroundShadow(ctx, x, y, shrubR * 0.98, shrubR * 0.34, style.groundShadowTint);
  drawAuraIfSpecial(plant, x, centerY, shrubR * 1.5);

  ctx.save();
  if (stage === 0) {
    ctx.save();
    ctx.globalAlpha = style.dabAlpha + 0.06;
    ctx.strokeStyle = style.herbLeaf;
    ctx.shadowColor = hexToRgba(style.herbLeaf, 0.25);
    ctx.shadowBlur = blurPx * 0.35;
    ctx.lineWidth = 1.65 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + sway * 2 * scale, y - 8 * scale, x + sway * 3 * scale, y - 15 * scale);
    ctx.stroke();
    ctx.restore();
    drawSoftWatercolorWash(ctx, x + sway * 2 * scale, y - 13 * scale, 8 * scale, 4.8 * scale, style.foliageLight, style.washAlpha * 0.72, blurPx * 0.7, seed + 11);
    drawDryBrushDab(ctx, x - 4.5 * scale + sway * 2 * scale, y - 13 * scale, 11 * scale, 3.2 * scale, -0.5, style.foliageShadow, style.dabAlpha + 0.08, 0.22);
    drawDryBrushDab(ctx, x + 4.5 * scale + sway * 2 * scale, y - 14 * scale, 11 * scale, 3.2 * scale, 0.45, style.foliageMid, style.dabAlpha + 0.08, -0.2);
    drawColoredPencilHatching(
      ctx,
      x + sway * 2 * scale,
      y - 12 * scale,
      7.5 * scale,
      5 * scale,
      style.pencilHatchColor,
      style.pencilStrokeAlpha * 0.9,
      4,
      -0.46,
      seed + 139,
      { lineWidth: Math.max(0.6, 0.75 * scale), biasLowerRight: false },
    );
    ctx.restore();
    return { radius: 16 * scale, centerOffsetY: 11 * scale };
  }

  // Soft watercolor under-wash uniting the shrub silhouette gently into the background
  drawSoftWatercolorWash(
    ctx,
    x + sway * 1.3 * scale,
    centerY + shrubR * 0.06,
    shrubR * 0.96,
    shrubR * 0.68,
    style.foliageShadow,
    style.washAlpha * 0.78,
    blurPx * 1.15,
    seed + 3,
  );

  const lobes = stage + 3;
  for (let i = 0; i < lobes; i += 1) {
    const a = -Math.PI + (i / Math.max(1, lobes - 1)) * Math.PI;
    const lx = x + Math.cos(a) * shrubR * 0.44 + sway * 1.5 * scale;
    const ly = y - shrubR * 0.44 + Math.sin(a) * shrubR * 0.34;
    const lr = shrubR * (0.48 + rng() * 0.16);
    drawFoliageBrushCluster(
      ctx,
      lx,
      ly,
      lr,
      lr * 0.85,
      style.evergreen,
      i % 2 === 0 ? style.foliageShadow : style.foliageMid,
      season === 'winter' ? style.foliageMid : style.foliageLight,
      seed + i * 61,
      9 + stage * 2,
      {
        baseAlpha: style.dabAlpha + 0.05,
        dabScale: 1.05,
        softEdgeBlur: blurPx * 0.95,
        pencilHatchColor: style.pencilHatchColor,
        pencilHatchAlpha: style.pencilStrokeAlpha * 0.82,
      },
    );
  }

  // Winter shrubs wear soft translucent watercolor frost veils instead of chunky snow pillows
  if (season === 'winter') {
    drawSoftWatercolorWash(
      ctx,
      x + sway * 1.4 * scale,
      y - shrubR * 0.82,
      shrubR * 0.84,
      shrubR * 0.34,
      style.snowWash,
      style.washAlpha * 1.15,
      blurPx,
      seed + 503,
    );
    drawSoftWatercolorWash(
      ctx,
      x + sway * 1.5 * scale + shrubR * 0.08,
      y - shrubR * 0.64,
      shrubR * 0.72,
      shrubR * 0.22,
      style.snowShadow,
      style.washAlpha * 0.48,
      blurPx * 0.75,
      seed + 547,
    );
  }

  // Soft translucent watercolor blossom washes (peak in planted season & anniversary; frosted buds in winter)
  let bloomCount = 0;
  if (anniversary) {
    bloomCount = 9 + stage * 2;
  } else if (inPlantedSeason && stage >= 1) {
    bloomCount = 6 + stage * 2;
  } else if (stage >= 2) {
    bloomCount = season === 'winter' ? 2 + stage : 3 + stage;
  } else if (season === 'winter') {
    bloomCount = 2;
  }
  const activeBloomColor = season === 'winter' && !anniversary ? '#e4ddd0' : flowerHex;
  for (let i = 0; i < bloomCount; i += 1) {
    const bx = x + (rng() - 0.5) * shrubR * 1.28 + sway * 1.8 * scale;
    const by = y - shrubR * (season === 'winter' ? 0.22 + rng() * 0.45 : 0.28 + rng() * 0.72);
    const br = (inPlantedSeason || anniversary ? 3.8 + rng() * 2.4 : 2.9 + rng() * 1.7) * scale;
    drawSoftWatercolorWash(ctx, bx, by, br * 1.45, br * 1.15, activeBloomColor, style.washAlpha * 1.1, blurPx * 0.55, seed + i * 37);
    for (let p = 0; p < 3; p += 1) {
      const pa = (p / 3) * Math.PI * 2 + i * 0.8;
      drawDryBrushDab(
        ctx,
        bx + Math.cos(pa) * br * 0.42,
        by + Math.sin(pa) * br * 0.34,
        br * 2.0,
        br * 0.82,
        pa,
        activeBloomColor,
        style.dabAlpha + 0.14,
        0.18,
      );
    }
    drawDryBrushDab(ctx, bx, by, br * 0.8, br * 0.45, 0.3, PAPER_BASE_HEX, 0.72, 0.08, false);
  }

  ctx.restore();
  return {
    radius: Math.max(18 * scale, shrubR * 1.05),
    centerOffsetY: shrubR * 0.62,
  };
}

function drawVoiceReeds(plant: PlantDrawContext): PlantDrawResult {
  const { ctx, x, y, scale, stage, seed, season, style, sway, anniversary, inPlantedSeason } =
    plant;
  const rng = createSeededRng(seed);
  const stalkCount = [3, 5, 7, 9, 11][stage];
  const maxHeight = [18, 30, 44, 56, 66][stage] * scale;
  const blurPx = style.edgeBlurPx * Math.max(0.7, Math.min(1.25, scale));

  drawUserPlantDistinctnessHalo(
    plant,
    x + sway * 2.4 * scale,
    y - maxHeight * 0.52,
    Math.max(17 * scale, maxHeight * 0.36),
    Math.max(19 * scale, maxHeight * 0.58),
    20 * scale,
    7.4 * scale,
  );
  drawGroundShadow(ctx, x, y, 18 * scale, 6.6 * scale, style.groundShadowTint);
  drawAuraIfSpecial(plant, x + sway * 3 * scale, y - maxHeight * 0.55, maxHeight * 0.72);

  ctx.save();
  // Soft watercolor wash anchoring the reed base into the pond bank
  drawSoftWatercolorWash(ctx, x, y - 4 * scale, 14 * scale, 6 * scale, style.foliageShadow, style.washAlpha * 0.75, blurPx * 0.85, seed + 13);

  for (let b = 0; b < 5; b += 1) {
    const ba = -Math.PI * 0.85 + (b / 4) * Math.PI * 0.7;
    drawDryBrushDab(
      ctx,
      x + (b - 2) * 4 * scale,
      y - 5 * scale,
      12 * scale,
      2.2 * scale,
      ba,
      b % 2 === 0 ? style.foliageShadow : style.reedStalk,
      style.dabAlpha,
      0.22,
    );
  }

  for (let i = 0; i < stalkCount; i += 1) {
    const spread = (i / Math.max(1, stalkCount - 1) - 0.5) * 21 * scale;
    const h = maxHeight * (0.68 + rng() * 0.36);
    const bend = spread * 0.9 + sway * (4.5 + rng() * 3) * scale;
    const tipX = x + bend;
    const tipY = y - h;

    ctx.save();
    ctx.globalAlpha = style.dabAlpha + 0.04;
    ctx.strokeStyle = i % 2 === 0 ? style.reedStalk : style.foliageShadow;
    ctx.shadowColor = hexToRgba(i % 2 === 0 ? style.reedStalk : style.foliageShadow, 0.24);
    ctx.shadowBlur = blurPx * 0.35;
    ctx.lineWidth = (1.3 + (stage >= 3 ? 0.4 : 0)) * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + spread * 0.35, y);
    ctx.quadraticCurveTo(x + spread * 0.5 + sway * 1.6 * scale, y - h * 0.55, tipX, tipY);
    ctx.stroke();
    ctx.restore();

    if (stage >= 1 && i % 2 === 0) {
      const plumeCol =
        anniversary || inPlantedSeason
          ? '#ecd69b'
          : season === 'winter'
            ? '#eae3d6'
            : '#e2d5bd';
      // Airy translucent watercolor reed plume
      const pAng = -Math.PI * 0.5 + sway * 0.14;
      drawSoftWatercolorWash(ctx, tipX, tipY, 5.5 * scale, 8 * scale, plumeCol, style.washAlpha * 0.85, blurPx * 0.65, seed + i * 23);
      drawDryBrushDab(ctx, tipX, tipY, 13 * scale, 2.6 * scale, pAng, plumeCol, style.dabAlpha + 0.1, 0.15);
      drawDryBrushDab(ctx, tipX - 1.4 * scale, tipY + 1.2 * scale, 9 * scale, 1.9 * scale, pAng - 0.18, '#f6efe0', style.dabAlpha * 0.92, 0.15);
      drawDryBrushDab(ctx, tipX + 1.4 * scale, tipY + 1.2 * scale, 9 * scale, 1.9 * scale, pAng + 0.18, plumeCol, style.dabAlpha, -0.15);
    }
  }

  // Delicate colored-pencil grass/reed blade hatching across the reed clump
  drawColoredPencilHatching(
    ctx,
    x + sway * 2 * scale,
    y - maxHeight * 0.42,
    12 * scale,
    maxHeight * 0.42,
    style.pencilHatchColor,
    style.pencilStrokeAlpha * 0.9,
    5 + stage * 2,
    -Math.PI * 0.48 + sway * 0.08,
    seed + 313,
    { lineWidth: Math.max(0.6, 0.78 * scale), biasLowerRight: false },
  );

  if (stage >= 2) {
    const chimeX = x + sway * 5.2 * scale;
    const chimeY = y - maxHeight * 0.74;
    ctx.save();
    ctx.globalAlpha = style.pencilStrokeAlpha + 0.08;
    ctx.strokeStyle = style.pencilHatchColor;
    ctx.lineWidth = 0.85 * scale;
    ctx.beginPath();
    ctx.moveTo(chimeX, chimeY - 6 * scale);
    ctx.lineTo(chimeX, chimeY + 5 * scale);
    ctx.stroke();
    ctx.restore();
    drawSoftWatercolorWash(
      ctx,
      chimeX,
      chimeY + 6 * scale,
      2.8 * scale,
      2.8 * scale,
      '#e3c88b',
      0.7,
      blurPx * 0.55,
      seed + 349,
    );
  }

  ctx.restore();
  return {
    radius: Math.max(18 * scale, maxHeight * 0.52),
    centerOffsetY: maxHeight * 0.5,
  };
}

function drawNoteHerb(plant: PlantDrawContext): PlantDrawResult {
  const { ctx, x, y, scale, stage, seed, season, style, sway } = plant;
  const rng = createSeededRng(seed);
  const height = [15, 24, 32, 40, 46][stage] * scale;
  const stemCount = [2, 3, 5, 6, 8][stage];
  const blurPx = style.edgeBlurPx * Math.max(0.7, Math.min(1.2, scale));

  drawUserPlantDistinctnessHalo(
    plant,
    x + sway * 0.9 * scale,
    y - height * 0.48,
    Math.max(19 * scale, height * 0.68),
    Math.max(17 * scale, height * 0.58),
    20 * scale,
    7.4 * scale,
  );
  drawGroundShadow(ctx, x, y, 19 * scale, 6.8 * scale, style.groundShadowTint);
  drawAuraIfSpecial(plant, x, y - height * 0.5, height * 0.9);

  ctx.save();
  // Soft watercolor herb foliage cushion wash behind the stems
  drawSoftWatercolorWash(
    ctx,
    x + sway * 1.1 * scale,
    y - height * 0.44,
    13 * scale + stage * 1.8 * scale,
    height * 0.46,
    style.herbLeaf,
    style.washAlpha * 0.74,
    blurPx * 0.95,
    seed + 31,
  );

  for (let i = 0; i < stemCount; i += 1) {
    const spread = (i / Math.max(1, stemCount - 1) - 0.5) * 18 * scale;
    const h = height * (0.72 + rng() * 0.32);
    const tipX = x + spread + sway * 2 * scale;
    const tipY = y - h;

    ctx.save();
    ctx.globalAlpha = style.dabAlpha + 0.04;
    ctx.strokeStyle = style.herbLeaf;
    ctx.shadowColor = hexToRgba(style.herbLeaf, 0.24);
    ctx.shadowBlur = blurPx * 0.32;
    ctx.lineWidth = 1.4 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + spread * 0.25, y);
    ctx.quadraticCurveTo(x + spread * 0.6, y - h * 0.5, tipX, tipY);
    ctx.stroke();
    ctx.restore();

    const pairs = Math.max(1, stage + 1);
    const leafCol = i % 2 === 0 ? style.herbLeaf : style.foliageMid;
    for (let p = 1; p <= pairs; p += 1) {
      const t = p / (pairs + 0.5);
      const lx = x + spread * (0.25 + 0.75 * t) + sway * 1.6 * t * scale;
      const ly = y - h * t;
      drawDryBrushDab(ctx, lx - 3.8 * scale, ly, 9.2 * scale, 2.3 * scale, -0.52, leafCol, style.dabAlpha + 0.04, 0.22);
      drawDryBrushDab(ctx, lx + 3.8 * scale, ly, 9.2 * scale, 2.3 * scale, 0.52, style.foliageLight, style.dabAlpha + 0.02, -0.22);
    }
  }

  // Delicate colored-pencil leaf-vein and foliage hatching across the herb clump
  drawColoredPencilHatching(
    ctx,
    x + sway * 1.2 * scale,
    y - height * 0.48,
    11 * scale + stage * 1.6 * scale,
    height * 0.44,
    style.pencilHatchColor,
    style.pencilStrokeAlpha * 0.9,
    5 + stage * 2,
    -0.44,
    seed + 419,
    { crossHatch: stage >= 2, lineWidth: Math.max(0.6, 0.78 * scale), biasLowerRight: true },
  );

  // Soft watercolor wooden botanical stake tucked beside the herb (feathered washes + colored-pencil lines)
  const stakeScale = scale * 0.76;
  const stakeX = x + 13 * stakeScale;
  const stakeY = y - 14 * stakeScale;
  ctx.save();
  ctx.translate(stakeX, stakeY);
  ctx.rotate(0.12);
  ctx.globalAlpha = 0.66;
  ctx.fillStyle = style.trunkHighlight;
  ctx.shadowColor = hexToRgba(style.trunkColor, 0.22);
  ctx.shadowBlur = blurPx * 0.35;
  ctx.fillRect(-1.3 * stakeScale, 0, 2.6 * stakeScale, 15.5 * stakeScale);
  drawSoftWatercolorWash(
    ctx,
    0,
    -2 * stakeScale,
    10.2 * stakeScale,
    5.4 * stakeScale,
    '#efe6d5',
    0.72,
    blurPx * 0.5,
    seed + 83,
  );

  if (season === 'winter') {
    drawSoftWatercolorWash(ctx, 0, -6.8 * stakeScale, 9.4 * stakeScale, 2.4 * stakeScale, style.snowWash, 0.72, blurPx * 0.45, seed + 88);
  }

  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.globalAlpha = style.pencilStrokeAlpha;
  ctx.strokeStyle = style.pencilHatchColor;
  ctx.lineWidth = Math.max(0.6, 0.75 * stakeScale);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-6 * stakeScale, -3 * stakeScale);
  ctx.lineTo(6 * stakeScale, -3 * stakeScale);
  ctx.moveTo(-6 * stakeScale, 0);
  ctx.lineTo(3 * stakeScale, 0);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
  return {
    radius: Math.max(18 * scale, height * 0.68),
    centerOffsetY: height * 0.52,
  };
}

function drawPerchedSongbird(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  facingRight: boolean,
  bodyColor: string,
  bellyColor: string,
  timeSec: number,
  phase: number,
): void {
  const dir = facingRight ? 1 : -1;
  const bob = Math.sin(timeSec * 3.1 + phase) * 1.0 * scale;
  const tailWag = Math.sin(timeSec * 2.2 + phase) * 0.14;

  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(dir, 1);

  // Tapered brush-dab tail feather
  ctx.save();
  ctx.translate(-5.2 * scale, -3.2 * scale);
  ctx.rotate(-0.4 + tailWag);
  drawDryBrushDab(ctx, -3.2 * scale, 0, 8.6 * scale, 1.5 * scale, 0, bodyColor, 0.92, 0.15);
  ctx.restore();

  // Organic painted body & warm chest wash
  ctx.fillStyle = bodyColor;
  traceOrganicContour(ctx, 0, -4 * scale, 6.2 * scale, 4.3 * scale, 610 + phase * 10, 0.08, 8);
  ctx.fill();

  ctx.fillStyle = bellyColor;
  traceOrganicContour(ctx, 1.5 * scale, -3.2 * scale, 4.1 * scale, 3 * scale, 617 + phase * 10, 0.08, 8);
  ctx.fill();

  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.arc(4.7 * scale, -7.1 * scale, 3.4 * scale, 0, Math.PI * 2);
  ctx.fill();

  // Delicate beak & ink-dot eye
  ctx.fillStyle = '#dfa046';
  ctx.beginPath();
  ctx.moveTo(7.6 * scale, -7.4 * scale);
  ctx.lineTo(10.4 * scale, -6.5 * scale);
  ctx.lineTo(7.6 * scale, -5.8 * scale);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#2d241e';
  ctx.beginPath();
  ctx.arc(5.7 * scale, -7.5 * scale, 0.8 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawRoseArbor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  palette: SeasonPalette,
  season: Season,
  dusk: boolean,
  timeSec: number,
): void {
  const halfW = 24 * s;
  const postH = 38 * s;

  drawGroundShadow(ctx, x, y, halfW * 1.18, 6.8 * s, palette.shadowColor);

  ctx.save();
  ctx.translate(x, y);

  // Hand-painted wooden archway frame
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-halfW, 0);
  ctx.lineTo(-halfW, -postH);
  ctx.arc(0, -postH, halfW, Math.PI, 0, false);
  ctx.lineTo(halfW, 0);
  ctx.strokeStyle = palette.fenceTrim;
  ctx.lineWidth = 4.6 * s;
  ctx.stroke();
  ctx.strokeStyle = palette.fenceWood;
  ctx.lineWidth = 2.8 * s;
  ctx.stroke();

  ctx.strokeStyle = palette.fenceTrim;
  ctx.lineWidth = 1.3 * s;
  ctx.beginPath();
  ctx.arc(0, -postH, halfW - 5 * s, Math.PI, 0, false);
  ctx.stroke();

  // Painterly dry-brush climbing foliage garland hugging the arch
  const leafNodes = 17;
  for (let i = 0; i <= leafNodes; i += 1) {
    const t = i / leafNodes;
    const angle = Math.PI + t * Math.PI;
    const lx = Math.cos(angle) * (halfW + ((i % 2) * 2 - 1) * 1.8 * s);
    const ly = -postH + Math.sin(angle) * (halfW + ((i % 3) - 1) * 1.6 * s);
    drawFoliageBrushCluster(
      ctx,
      lx,
      ly,
      (5.6 + (i % 3) * 0.9) * s,
      (4.8 + (i % 2) * 0.8) * s,
      palette.evergreenFill,
      palette.foliagePrimary,
      season === 'winter' ? '#dbe4f0' : palette.foliageSecondary,
      7100 + i * 23,
      6,
      { dabScale: 1.0 },
    );
  }

  // Merged asymmetric snow drifts draped across the upper arbor arch (instead of repeated small caps)
  if (season === 'winter') {
    drawWinterSnowDrifts(
      ctx,
      'crown',
      {
        x: -halfW * 0.96,
        y: -postH - halfW * 1.18,
        width: halfW * 1.92,
        height: halfW * 0.72,
      },
      palette.snowShadow,
      7201,
    );
  }

  // Clustered gouache climbing roses / seasonal accents tucked across garland
  for (let i = 1; i < leafNodes; i += 2) {
    const t = i / leafNodes;
    const angle = Math.PI + t * Math.PI;
    const bx = Math.cos(angle) * (halfW + 0.8 * s);
    const by = -postH + Math.sin(angle) * (halfW + 0.8 * s);
    const col = palette.climbingBloom[i % palette.climbingBloom.length];
    drawDryBrushDab(ctx, bx - 1.2 * s, by, 5.2 * s, 2.2 * s, angle + 0.4, col, 0.9, 0.16);
    drawDryBrushDab(ctx, bx + 1.2 * s, by - 0.8 * s, 4.8 * s, 2 * s, angle - 0.5, col, 0.86, 0.16);
    if (season !== 'winter') {
      drawDryBrushDab(ctx, bx, by - 0.3 * s, 2.1 * s, 1 * s, 0.2, '#faf0c8', 0.85, 0.08);
    }
  }

  // Warm fairy bulb accent nestled at the crest of the arbor
  const crestY = -postH - halfW + 4 * s;
  if (dusk || season === 'winter') {
    drawLayeredWarmGlow(ctx, 0, crestY, 15 * s, palette.lanternGlow, dusk ? 0.72 : 0.42);
  }
  ctx.fillStyle = palette.lanternGlow;
  ctx.beginPath();
  ctx.arc(0, crestY, 2.1 * s, 0, Math.PI * 2);
  ctx.fill();

  drawPerchedSongbird(
    ctx,
    halfW * 0.62,
    -postH - halfW * 0.78,
    s * 0.88,
    false,
    season === 'winter' ? '#b35c4e' : '#6c95b4',
    '#f6ecd9',
    timeSec,
    1.2,
  );

  ctx.restore();
}

function drawGardenBench(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  palette: SeasonPalette,
  season: Season,
): void {
  drawGroundShadow(ctx, x, y, 27 * s, 7.5 * s, palette.shadowColor);

  ctx.save();
  ctx.translate(x, y);

  // Dark bronze-iron ink-touch legs & armrests
  ctx.strokeStyle = '#4e4740';
  ctx.lineWidth = Math.max(1.2, 2.1 * s);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-20 * s, 0);
  ctx.lineTo(-19 * s, -15 * s);
  ctx.moveTo(20 * s, 0);
  ctx.lineTo(19 * s, -15 * s);
  ctx.moveTo(-17 * s, -2 * s);
  ctx.lineTo(-17 * s, -22 * s);
  ctx.moveTo(17 * s, -2 * s);
  ctx.lineTo(17 * s, -22 * s);
  ctx.stroke();

  // Warm honey-wood backrest slats (value-shaded, no black cartoon outline)
  ctx.fillStyle = '#bd8958';
  ctx.beginPath();
  ctx.roundRect(-21 * s, -23 * s, 42 * s, 5.2 * s, 2 * s);
  ctx.roundRect(-21 * s, -16.5 * s, 42 * s, 4.6 * s, 2 * s);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 240, 210, 0.24)';
  ctx.fillRect(-20 * s, -23 * s, 40 * s, 1.5 * s);
  ctx.fillRect(-20 * s, -16.5 * s, 40 * s, 1.4 * s);

  // Seat plank with soft sunlit top & shaded bottom
  ctx.fillStyle = '#ce9964';
  ctx.beginPath();
  ctx.roundRect(-23 * s, -11.5 * s, 46 * s, 5.2 * s, 2.2 * s);
  ctx.fill();
  ctx.fillStyle = 'rgba(104, 68, 38, 0.26)';
  ctx.fillRect(-22 * s, -8.2 * s, 44 * s, 1.9 * s);

  if (season === 'winter') {
    drawTexturedSnowPillow(ctx, 0, -11.8 * s, 19.5 * s, 3.2 * s, palette.snowShadow, 7301, 0.92);
    drawTexturedSnowPillow(ctx, 0, -23.2 * s, 17.5 * s, 2.6 * s, palette.snowShadow, 7309, 0.9);
  } else {
    drawDryBrushDab(ctx, -9 * s, -11.6 * s, 5 * s, 1.6 * s, 0.2, palette.flowerDrifts[0], 0.85, 0.14);
    drawDryBrushDab(ctx, 12 * s, -11.8 * s, 4.5 * s, 1.4 * s, -0.25, palette.flowerDrifts[1], 0.82, 0.14);
  }

  ctx.restore();
}

function drawBirdhouse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  palette: SeasonPalette,
  season: Season,
  timeSec: number,
): void {
  drawGroundShadow(ctx, x, y, 10 * s, 3.6 * s, palette.shadowColor);

  ctx.save();
  ctx.translate(x, y);

  // Wooden post with subtle shaded right edge
  ctx.fillStyle = '#866547';
  ctx.fillRect(-1.8 * s, -32 * s, 3.6 * s, 32 * s);
  ctx.fillStyle = 'rgba(54, 38, 24, 0.28)';
  ctx.fillRect(0.2 * s, -32 * s, 1.6 * s, 32 * s);

  // Hand-painted wooden birdhouse box (value-edge shaded, no cartoon outline)
  ctx.fillStyle = '#eee0c6';
  ctx.beginPath();
  ctx.roundRect(-9.5 * s, -45 * s, 19 * s, 14.5 * s, 2 * s);
  ctx.fill();
  ctx.fillStyle = 'rgba(130, 102, 74, 0.18)';
  ctx.fillRect(1 * s, -45 * s, 8.5 * s, 14.5 * s);

  // Pitched roof
  ctx.fillStyle = season === 'winter' ? '#5e7387' : '#b76752';
  ctx.beginPath();
  ctx.moveTo(-12.5 * s, -43.5 * s);
  ctx.lineTo(0, -54 * s);
  ctx.lineTo(12.5 * s, -43.5 * s);
  ctx.closePath();
  ctx.fill();

  if (season === 'winter') {
    drawRoofSnowCap(ctx, 12.5 * s, -43.5 * s, -54.5 * s, -49 * s, 2 * s, palette.snowShadow);
  }

  ctx.fillStyle = '#3f3026';
  ctx.beginPath();
  ctx.arc(0, -39 * s, 3 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#7e5e41';
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath();
  ctx.moveTo(0, -34.5 * s);
  ctx.lineTo(0, -31.8 * s);
  ctx.stroke();

  drawPerchedSongbird(
    ctx,
    4.5 * s,
    -50.5 * s,
    s * 0.92,
    true,
    '#665952',
    '#d67956',
    timeSec,
    3.6,
  );

  ctx.restore();
}

function drawWateringCan(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  palette: SeasonPalette,
  season: Season,
): void {
  drawGroundShadow(ctx, x, y, 13 * s, 4.8 * s, palette.shadowColor);

  ctx.save();
  ctx.translate(x, y);

  ctx.strokeStyle = '#4e736b';
  ctx.lineWidth = 2.3 * s;
  ctx.beginPath();
  ctx.arc(-8 * s, -8.5 * s, 5.5 * s, Math.PI * 0.45, Math.PI * 1.65);
  ctx.stroke();

  ctx.strokeStyle = '#608980';
  ctx.lineWidth = 2.7 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(7 * s, -5 * s);
  ctx.lineTo(16.5 * s, -13.5 * s);
  ctx.stroke();

  ctx.fillStyle = '#d19e52';
  ctx.beginPath();
  ctx.ellipse(17.5 * s, -14.5 * s, 2.5 * s, 3.8 * s, 0.7, 0, Math.PI * 2);
  ctx.fill();

  // Muted sage-enamel gouache body (value-shaded, no harsh vector outline)
  ctx.fillStyle = '#6e988e';
  ctx.beginPath();
  ctx.roundRect(-8.5 * s, -14.5 * s, 17 * s, 14.5 * s, [3 * s, 3 * s, 4 * s, 4 * s]);
  ctx.fill();
  ctx.fillStyle = 'rgba(42, 70, 64, 0.22)';
  ctx.beginPath();
  ctx.roundRect(1 * s, -14.5 * s, 7.5 * s, 14.5 * s, [0, 3 * s, 4 * s, 0]);
  ctx.fill();

  drawDryBrushDab(ctx, -4 * s, -7.5 * s, 8.5 * s, 1.8 * s, -Math.PI * 0.5, 'rgba(255, 250, 236, 0.45)', 0.8, 0.08);

  ctx.fillStyle = '#d19e52';
  ctx.beginPath();
  ctx.ellipse(0, -14.5 * s, 8.5 * s, 2.4 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  if (season === 'winter') {
    drawTexturedSnowPillow(ctx, 0, -15.2 * s, 7.4 * s, 2.4 * s, palette.snowShadow, 7401, 0.92);
  }

  ctx.restore();
}

function drawGardenSignpost(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  palette: SeasonPalette,
  season: Season,
): void {
  drawGroundShadow(ctx, x, y, 9 * s, 3.2 * s, palette.shadowColor);

  ctx.save();
  ctx.translate(x, y);

  // Wooden post with soft dark ink-touch accent
  ctx.fillStyle = '#856244';
  ctx.fillRect(-1.8 * s, -27 * s, 3.6 * s, 27 * s);
  ctx.strokeStyle = 'rgba(58, 42, 28, 0.42)';
  ctx.lineWidth = Math.max(0.7, 0.85 * s);
  ctx.beginPath();
  ctx.moveTo(1.6 * s, -27 * s);
  ctx.lineTo(1.6 * s, 0);
  ctx.stroke();

  // Upper arrow plaque pointing toward the grove
  ctx.fillStyle = '#ece0c7';
  ctx.beginPath();
  ctx.moveTo(-9 * s, -24 * s);
  ctx.lineTo(10 * s, -24 * s);
  ctx.lineTo(14 * s, -20.5 * s);
  ctx.lineTo(10 * s, -17 * s);
  ctx.lineTo(-9 * s, -17 * s);
  ctx.closePath();
  ctx.fill();

  // Lower arrow plaque pointing toward the pond
  ctx.beginPath();
  ctx.moveTo(10 * s, -15.5 * s);
  ctx.lineTo(-8 * s, -15.5 * s);
  ctx.lineTo(-12 * s, -12.5 * s);
  ctx.lineTo(-8 * s, -9.5 * s);
  ctx.lineTo(10 * s, -9.5 * s);
  ctx.closePath();
  ctx.fill();

  // Delicate ink-touch edge & carved writing lines
  ctx.strokeStyle = 'rgba(98, 76, 54, 0.62)';
  ctx.lineWidth = Math.max(0.7, 0.85 * s);
  ctx.beginPath();
  ctx.moveTo(-9 * s, -17 * s);
  ctx.lineTo(10 * s, -17 * s);
  ctx.moveTo(-8 * s, -9.5 * s);
  ctx.lineTo(10 * s, -9.5 * s);
  ctx.moveTo(-5.5 * s, -20.5 * s);
  ctx.lineTo(7 * s, -20.5 * s);
  ctx.moveTo(-5 * s, -12.5 * s);
  ctx.lineTo(6.5 * s, -12.5 * s);
  ctx.stroke();

  if (season === 'winter') {
    drawTexturedSnowPillow(ctx, 1 * s, -24.4 * s, 9.5 * s, 2.3 * s, palette.snowShadow, 7501, 0.92);
  }

  ctx.restore();
}

function drawGardenLantern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  variant: number,
  palette: SeasonPalette,
  season: Season,
  dusk: boolean,
  timeSec: number,
): void {
  const flicker = 0.88 + 0.12 * Math.sin(timeSec * 3.4 + x * 0.03);
  const glowStrength = dusk ? 0.78 : season === 'winter' ? 0.5 : 0.22;

  drawGroundShadow(ctx, x, y, 11 * s, 4.2 * s, palette.shadowColor);

  ctx.save();
  ctx.translate(x, y);

  if (variant === 0) {
    const flameY = -17.5 * s;
    drawLayeredWarmGlow(ctx, 0, flameY, (dusk ? 38 : 24) * s, palette.lanternGlow, glowStrength * flicker);

    // Textured stone base & column (value-shaded, no harsh vector outline)
    ctx.fillStyle = palette.stoneFill;
    ctx.beginPath();
    ctx.roundRect(-8 * s, -4.5 * s, 16 * s, 4.5 * s, 2 * s);
    ctx.roundRect(-4 * s, -13 * s, 8 * s, 9 * s, 1.5 * s);
    ctx.fill();
    ctx.fillStyle = palette.stoneStroke;
    ctx.globalAlpha = 0.3;
    ctx.fillRect(0.6 * s, -13 * s, 3.4 * s, 8.5 * s);
    ctx.globalAlpha = 1;

    ctx.fillStyle = palette.lanternGlow;
    ctx.beginPath();
    ctx.roundRect(-5.2 * s, -21.5 * s, 10.4 * s, 8.5 * s, 1.5 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(92, 74, 58, 0.55)';
    ctx.lineWidth = Math.max(0.7, 0.9 * s);
    ctx.strokeRect(-5.2 * s, -21.5 * s, 10.4 * s, 8.5 * s);

    // Curved stone pagoda roof with sunlit top edge
    ctx.fillStyle = palette.stoneFill;
    ctx.beginPath();
    ctx.moveTo(-11 * s, -21 * s);
    ctx.quadraticCurveTo(0, -30 * s, 11 * s, -21 * s);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -27.5 * s, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();

    if (season === 'winter') {
      drawTexturedSnowPillow(ctx, 0, -24.5 * s, 8.4 * s, 2.6 * s, palette.snowShadow, 7601, 0.92);
    }
  } else {
    const lampX = HANGING_LANTERN_LAMP_OFFSET.dx * s;
    const lampY = HANGING_LANTERN_LAMP_OFFSET.dy * s;

    drawLayeredWarmGlow(ctx, lampX, lampY, (dusk ? 42 : 26) * s, palette.lanternGlow, glowStrength * flicker);

    // Iron shepherd post (ink touch)
    ctx.strokeStyle = '#4c453f';
    ctx.lineWidth = Math.max(1.3, 2.2 * s);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -38 * s);
    ctx.quadraticCurveTo(0, -43 * s, -7 * s, -39 * s);
    ctx.lineTo(-7 * s, -34 * s);
    ctx.stroke();

    ctx.fillStyle = palette.lanternGlow;
    ctx.beginPath();
    ctx.roundRect(lampX - 4.2 * s, lampY - 5 * s, 8.4 * s, 10 * s, 2.5 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(84, 68, 54, 0.62)';
    ctx.lineWidth = Math.max(0.75, 1 * s);
    ctx.stroke();

    ctx.fillStyle = '#57473a';
    ctx.beginPath();
    ctx.moveTo(lampX - 6 * s, lampY - 5 * s);
    ctx.lineTo(lampX, lampY - 9 * s);
    ctx.lineTo(lampX + 6 * s, lampY - 5 * s);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawDecorativeBush(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  variant: number,
  bloomOffsets: readonly { dx: number; dy: number }[] | undefined,
  palette: SeasonPalette,
  season: Season,
): void {
  const r = (16 + variant * 2.6) * s;
  const seed = Math.round(Math.abs(x * 11 + y * 17) + variant * 89);

  drawGroundShadow(ctx, x, y, r * 1.1, r * 0.36, palette.shadowColor);

  ctx.save();
  // Quiet, muted dry-brush decorative bush (clearly softer than hero memory photo shrubs)
  drawFoliageBrushCluster(
    ctx,
    x,
    y - r * 0.38,
    r * 1.04,
    r * 0.7,
    palette.groundcover[2],
    palette.groundcover[0],
    season === 'winter' ? '#6c8d80' : palette.groundcover[1],
    seed,
    18,
    { baseAlpha: 0.92, dabScale: 1.05 },
  );

  if (season === 'winter') {
    drawTexturedSnowPillow(
      ctx,
      x + 0.04 * r,
      y - 0.66 * r,
      0.86 * r,
      0.24 * r,
      palette.snowShadow,
      seed + 601,
      0.94,
    );
  } else if (bloomOffsets) {
    const col = palette.flowerDrifts[(variant + 1) % palette.flowerDrifts.length];
    for (let i = 0; i < bloomOffsets.length; i += 1) {
      const offset = bloomOffsets[i];
      drawDryBrushDab(
        ctx,
        x + offset.dx * r,
        y + offset.dy * r,
        4.8 * s,
        2.1 * s,
        i * 1.1,
        col,
        0.82,
        0.16,
      );
    }
  }
  ctx.restore();
}

function drawRockAndMushroomCluster(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  variant: number,
  palette: SeasonPalette,
  season: Season,
): void {
  const seed = Math.round(Math.abs(x * 7 + y * 13) + variant * 53);
  drawGroundShadow(ctx, x, y, 16 * s, 5.5 * s, palette.shadowColor);

  ctx.save();
  ctx.translate(x, y);

  // Three hand-painted organic garden boulders in an odd-number cluster (no cartoon outlines)
  drawGouacheWash(ctx, -4.5 * s, -4.5 * s, 10.2 * s, 6.2 * s, palette.stoneFill, palette.pathBase, palette.stoneStroke, seed, {
    highlightColor: palette.stoneHighlight,
    wobble: 0.12,
    alpha: 0.95,
    rimAlpha: 0.28,
    points: 10,
  });
  drawDryBrushDab(ctx, -5.8 * s, -7.2 * s, 9.6 * s, 1.9 * s, -0.14, palette.stoneHighlight, 0.64, 0.12);

  drawGouacheWash(ctx, 6.2 * s, -3 * s, 6.6 * s, 4.4 * s, palette.stoneFill, palette.pathBase, palette.stoneStroke, seed + 17, {
    highlightColor: palette.stoneHighlight,
    wobble: 0.13,
    alpha: 0.92,
    rimAlpha: 0.26,
    points: 8,
  });

  drawGouacheWash(ctx, 0.6 * s, 0.8 * s, 4.4 * s, 2.7 * s, palette.pathBase, palette.stoneFill, palette.stoneStroke, seed + 41, {
    highlightColor: palette.stoneHighlight,
    wobble: 0.14,
    alpha: 0.9,
    rimAlpha: 0.24,
    points: 8,
  });

  // Mossy brush tuft or textured snow pillow on larger boulder
  if (season === 'winter') {
    drawTexturedSnowPillow(ctx, -4.5 * s, -8.8 * s, 6.8 * s, 2.8 * s, palette.snowShadow, seed + 29, 0.92);
  } else {
    drawDryBrushDab(ctx, -5 * s, -8.4 * s, 11 * s, 2.8 * s, -0.15, palette.groundcover[1], 0.84, 0.18);
  }

  // Quiet muted picture-book mushrooms in an odd-number cluster of 3 (hidden under snow in winter)
  if (season !== 'winter') {
    const mushrooms = [
      { mx: 11.2 * s, my: 0.5 * s, ms: 1.0, cap: variant % 2 === 0 ? '#c46c54' : '#cf8d4e' },
      { mx: 15.8 * s, my: 1.5 * s, ms: 0.72, cap: variant % 2 === 0 ? '#d28466' : '#bd6652' },
      { mx: 8.6 * s, my: 2.3 * s, ms: 0.58, cap: variant % 2 === 0 ? '#cf8d4e' : '#c46c54' },
    ];
    for (const m of mushrooms) {
      const ms = m.ms * s;
      ctx.fillStyle = '#f2e6d0';
      ctx.beginPath();
      ctx.roundRect(m.mx - 1.5 * ms, m.my - 5.2 * ms, 3 * ms, 5.2 * ms, 1.2 * ms);
      ctx.fill();

      ctx.fillStyle = m.cap;
      ctx.beginPath();
      ctx.ellipse(m.mx, m.my - 5 * ms, 4.6 * ms, 3.3 * ms, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#faf0dc';
      ctx.beginPath();
      ctx.arc(m.mx - 1.6 * ms, m.my - 6.3 * ms, 0.8 * ms, 0, Math.PI * 2);
      ctx.arc(m.mx + 1.3 * ms, m.my - 6.8 * ms, 0.7 * ms, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawGardenProp(
  ctx: CanvasRenderingContext2D,
  prop: GardenPropSpec,
  metrics: SceneMetrics,
  palette: SeasonPalette,
  season: Season,
  dusk: boolean,
  timeSec: number,
): void {
  const { x, y } = metrics.projectPoint(prop.x, prop.y);
  // Vary prop scale subtly with depth (foreground larger, upper-ridge props more intimate)
  const s = getGardenPropScale(prop, metrics);

  switch (prop.kind) {
    case 'arbor':
      drawRoseArbor(ctx, x, y, s, palette, season, dusk, timeSec);
      break;
    case 'bench':
      drawGardenBench(ctx, x, y, s, palette, season);
      break;
    case 'birdhouse':
      drawBirdhouse(ctx, x, y, s, palette, season, timeSec);
      break;
    case 'wateringCan':
      drawWateringCan(ctx, x, y, s, palette, season);
      break;
    case 'signpost':
      drawGardenSignpost(ctx, x, y, s, palette, season);
      break;
    case 'lantern':
      drawGardenLantern(ctx, x, y, s, prop.variant, palette, season, dusk, timeSec);
      break;
    case 'bush':
      drawDecorativeBush(ctx, x, y, s, prop.variant, prop.bloomOffsets, palette, season);
      break;
    case 'rockCluster':
      drawRockAndMushroomCluster(ctx, x, y, s, prop.variant, palette, season);
      break;
  }
}

const BUTTERFLY_COLORS: Record<Exclude<Season, 'winter'>, readonly string[]> = {
  spring: ['#e8a6b4', '#efd37e', '#b5a4d6'],
  summer: ['#eab94e', '#df857a', '#8cb0d8'],
  autumn: ['#d88240', '#e6b454', '#c46646'],
};

const UPPER_SPRIG_DIRS: readonly (-1 | 1)[] = [-1, 1];

function drawAmbientFauna(
  ctx: CanvasRenderingContext2D,
  metrics: SceneMetrics,
  season: Season,
  dusk: boolean,
  timeSec: number,
  layout: GardenDecorationLayout,
): void {
  if (season === 'winter' || dusk) return;

  const { scale } = metrics;
  const butterflyColors = BUTTERFLY_COLORS[season];

  ctx.save();
  for (const bf of layout.butterflies) {
    const t = timeSec * bf.speed + bf.phase;
    const pt = metrics.projectPoint(
      bf.cx + Math.sin(t) * bf.rx,
      bf.cy + Math.sin(t * 2) * bf.ry * 0.55,
    );
    const flap = Math.abs(Math.sin(timeSec * 8.5 + bf.phase));
    const wingW = (2.2 + flap * 4.0) * scale;
    const wingH = 3.6 * scale;
    const heading = Math.cos(t) >= 0 ? 0.18 : -0.18;

    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(heading);
    ctx.fillStyle = butterflyColors[bf.colorIdx % butterflyColors.length];
    ctx.beginPath();
    ctx.ellipse(-wingW * 0.55, -1 * scale, wingW * 0.72, wingH, -0.3, 0, Math.PI * 2);
    ctx.ellipse(wingW * 0.55, -1 * scale, wingW * 0.72, wingH, 0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#faf0d6';
    ctx.beginPath();
    ctx.ellipse(-wingW * 0.42, 1.8 * scale, wingW * 0.42, wingH * 0.55, -0.2, 0, Math.PI * 2);
    ctx.ellipse(wingW * 0.42, 1.8 * scale, wingW * 0.42, wingH * 0.55, 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5c4637';
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.8 * scale, 2.7 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (season === 'spring' || season === 'summer') {
    for (const bee of layout.bees) {
      const t = timeSec * bee.speed + bee.phase;
      const pt = metrics.projectPoint(
        bee.cx + Math.cos(t) * bee.rx,
        bee.cy + Math.sin(t * 1.7) * bee.ry,
      );
      const wingLift = Math.sin(timeSec * 22 + bee.phase) * 1.4 * scale;

      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.fillStyle = 'rgba(255, 253, 245, 0.72)';
      ctx.beginPath();
      ctx.ellipse(-1.2 * scale, -2.5 * scale - wingLift * 0.3, 2.1 * scale, 1.4 * scale, -0.4, 0, Math.PI * 2);
      ctx.ellipse(1.2 * scale, -2.5 * scale + wingLift * 0.3, 2.1 * scale, 1.4 * scale, 0.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e5b342';
      ctx.beginPath();
      ctx.ellipse(0, 0, 2.9 * scale, 2.0 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#3f3024';
      ctx.lineWidth = Math.max(0.75, 0.95 * scale);
      ctx.beginPath();
      ctx.moveTo(-0.7 * scale, -1.8 * scale);
      ctx.lineTo(-0.7 * scale, 1.8 * scale);
      ctx.moveTo(0.8 * scale, -1.7 * scale);
      ctx.lineTo(0.8 * scale, 1.7 * scale);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Rich picture-book foreground framing: larger overlapping dry-brush foliage clusters
 * at both bottom corners, subtle bottom-edge grass sweeps, and overhanging upper-corner boughs
 * (kept clear of memory anchors & top SeasonScrubber).
 */
function drawForegroundFraming(
  ctx: CanvasRenderingContext2D,
  metrics: SceneMetrics,
  palette: SeasonPalette,
  season: Season,
  timeSec: number,
): void {
  const { width: w, height: h, scale, isPortrait } = metrics;
  const sway = Math.sin(timeSec * 1.05) * 2.6 * scale;
  const frameScale = isPortrait ? scale * 0.85 : scale * 1.18;

  ctx.save();

  // Bottom-left & bottom-right overlapping foreground foliage framing
  // (bottom-right tucked lower & tighter so pond-cove memory at (0.90, 0.90) stays completely clear)
  for (let side = 0; side < 2; side += 1) {
    const cx = side === 0 ? 0 : w;
    const dirX = side === 0 ? 1 : -1;
    const sideScale = side === 0 ? frameScale : frameScale * 0.72;
    ctx.save();
    ctx.translate(cx, h);

    // Deep dark-value foreground foliage mass anchoring the corner
    drawFoliageBrushCluster(
      ctx,
      dirX * 24 * sideScale,
      -16 * sideScale,
      54 * sideScale,
      32 * sideScale,
      palette.evergreenFill,
      palette.foliagePrimary,
      season === 'winter' ? '#6d9184' : palette.foliageSecondary,
      8601 + side * 97,
      22,
      { dabScale: 1.12 },
    );

    drawFoliageBrushCluster(
      ctx,
      dirX * 68 * sideScale,
      -4 * sideScale,
      38 * sideScale,
      19 * sideScale,
      palette.foliagePrimary,
      palette.foliageSecondary,
      season === 'winter' ? '#e5edf6' : palette.foliageHighlight,
      8651 + side * 97,
      14,
      { dabScale: 1.02 },
    );

    // Arching tapered foreground fern / grass fronds swaying gently into the corner
    for (let f = 0; f < 5; f += 1) {
      const ang = (side === 0 ? -0.32 - f * 0.22 : -Math.PI + 0.28 + f * 0.18) + sway * 0.008;
      const len = (38 + (f % 3) * 12) * sideScale;
      const fx = dirX * (18 + f * 10) * sideScale;
      const fy = -(12 + (4 - f) * 6) * sideScale;
      drawDryBrushDab(
        ctx,
        fx + Math.cos(ang) * len * 0.36,
        fy + Math.sin(ang) * len * 0.36,
        len,
        (3.2 + (f % 2) * 1.1) * sideScale,
        ang,
        f % 2 === 0 ? palette.evergreenFill : palette.foliageSecondary,
        0.86,
        side === 0 ? -0.22 : 0.22,
      );
    }

    if (season === 'winter') {
      drawTexturedSnowPillow(ctx, dirX * 42 * sideScale, -24 * sideScale, 36 * sideScale, 8.5 * sideScale, palette.snowShadow, 8711 + side * 37, 0.9);
    } else {
      // Soft foreground wildflower bloom dabs tucked into framing foliage
      const bloomOffsets = [
        { dx: 44, dy: -20, colIdx: 0 },
        { dx: 22, dy: -36, colIdx: 1 },
        { dx: 62, dy: -14, colIdx: 3 },
      ];
      for (let b = 0; b < bloomOffsets.length; b += 1) {
        const bo = bloomOffsets[b];
        const col = palette.flowerDrifts[bo.colIdx % palette.flowerDrifts.length];
        drawDryBrushDab(ctx, dirX * bo.dx * sideScale, bo.dy * sideScale, 8.5 * sideScale, 3.4 * sideScale, b * 0.9, col, 0.9, 0.16);
        drawDryBrushDab(ctx, dirX * bo.dx * sideScale, bo.dy * sideScale, 3 * sideScale, 1.5 * sideScale, 0.3, '#faf0c8', 0.85, 0.08);
      }
    }
    ctx.restore();
  }

  // Soft low foreground grass sweeps along bottom edge (frames bottom without touching anchors)
  const edgeClusters = [0.3, 0.44, 0.58];
  for (let i = 0; i < edgeClusters.length; i += 1) {
    const ex = edgeClusters[i] * w;
    for (let k = -2; k <= 2; k += 1) {
      const ang = -Math.PI * 0.5 + k * 0.26 + sway * 0.01;
      const len = (18 + (2 - Math.abs(k)) * 6) * frameScale;
      drawDryBrushDab(
        ctx,
        ex + k * 7 * frameScale,
        h - len * 0.32,
        len,
        2.6 * frameScale,
        ang,
        season === 'winter'
          ? k % 2 === 0
            ? palette.snowShadow
            : '#f3f6fa'
          : k % 2 === 0
            ? palette.evergreenFill
            : palette.foliagePrimary,
        0.74,
        0.2,
      );
    }
  }

  // Overhanging upper-corner painted tree sprigs (well clear of centered SeasonScrubber)
  for (const dir of UPPER_SPRIG_DIRS) {
    const startX = dir === -1 ? 0 : w;
    ctx.save();
    ctx.globalAlpha = 0.68;
    ctx.strokeStyle = '#5c4637';
    ctx.lineWidth = Math.max(1.1, 1.9 * frameScale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, 2 * frameScale);
    ctx.quadraticCurveTo(
      startX - dir * 36 * frameScale,
      18 * frameScale,
      startX - dir * 64 * frameScale + sway,
      40 * frameScale,
    );
    ctx.stroke();

    for (let i = 1; i <= 6; i += 1) {
      const t = i / 6.5;
      const lx = startX - dir * 62 * t * frameScale + sway * t;
      const ly = (4 + 35 * t) * frameScale;
      drawDryBrushDab(
        ctx,
        lx,
        ly + 3.5 * frameScale,
        15 * frameScale,
        4.2 * frameScale,
        dir * (0.45 + (i % 2) * 0.25),
        i % 2 === 0 ? palette.foliagePrimary : palette.foliageSecondary,
        0.84,
        dir * 0.22,
      );
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scale: number,
  season: Season,
  dusk: boolean,
  palette: SeasonPalette,
  timeSec: number,
  layout: GardenDecorationLayout,
): void {
  ctx.save();

  if (season === 'winter') {
    for (const sp of layout.snowSparkles) {
      const pulse = Math.max(0, Math.sin(timeSec * 2.3 + sp.phase));
      if (pulse < 0.25) continue;
      drawFourPointSparkle(
        ctx,
        sp.x * w,
        sp.y * h,
        sp.size * scale * pulse,
        dusk ? '#e6f2ff' : '#fafcff',
        pulse * 0.82,
      );
    }
  }

  for (let i = 0; i < layout.particles.length; i += 1) {
    const p = layout.particles[i];
    const isFirefly =
      (season === 'summer' && dusk) || (dusk && season !== 'winter' && i % 3 === 0);

    if (isFirefly) {
      const fx = ((p.seedX + Math.sin(timeSec * 0.38 + p.drift) * 0.045 + 1) % 1) * w;
      const fy = (0.43 + p.seedY * 0.49 + Math.cos(timeSec * 0.52 + p.drift) * 0.028) * h;
      const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(timeSec * 2.5 + p.drift * 2));
      const radius = p.size * 3.2 * Math.max(0.65, scale);
      drawLayeredWarmGlow(ctx, fx, fy, radius, '#faea8c', pulse);
      continue;
    }

    const py = ((p.seedY + timeSec * p.speed) % 1.06) * h - 12;
    const px =
      ((p.seedX +
        timeSec * (season === 'winter' ? 0.008 : 0.017) +
        Math.sin(timeSec * 1.1 + p.drift) * 0.026) %
        1.06) *
        w -
      12;

    const pColor = p.alt ? palette.particleAlt : palette.particleColor;
    if (season === 'winter') {
      ctx.fillStyle = pColor;
      ctx.globalAlpha = 0.55 + (i % 4) * 0.1;
      ctx.beginPath();
      ctx.arc(px, py, p.size * 0.72 * Math.max(0.65, scale), 0, Math.PI * 2);
      ctx.fill();
    } else if (season === 'autumn') {
      drawDryBrushDab(
        ctx,
        px,
        py,
        p.size * 3.1,
        p.size * 0.95,
        timeSec * 0.85 + p.drift,
        pColor,
        0.86,
        0.22,
      );
    } else if (season === 'summer') {
      const shimmer = 0.42 + 0.45 * Math.sin(timeSec * 2.2 + p.drift);
      ctx.globalAlpha = shimmer;
      if (i % 5 === 0) {
        drawFourPointSparkle(ctx, px, py, p.size * 1.35, '#fbf4d2', shimmer);
      } else {
        ctx.fillStyle = pColor;
        ctx.beginPath();
        ctx.arc(px, py, p.size * 0.62, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      drawDryBrushDab(
        ctx,
        px,
        py,
        p.size * 2.4,
        p.size * 0.78,
        Math.sin(timeSec + p.drift) * 0.9,
        pColor,
        0.84,
        0.18,
      );
    }
  }
  ctx.restore();
}

function drawBackgroundImageCover(
  ctx: CanvasRenderingContext2D,
  img: DrawableBackgroundImage,
  w: number,
  h: number,
  alpha: number,
  mirror = false,
): void {
  if (typeof ctx.drawImage !== 'function') return;
  const imgW = img.naturalWidth ?? img.width;
  const imgH = img.naturalHeight ?? img.height;
  const rect = computeCoverDrawRect(imgW, imgH, w, h);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(img as unknown as CanvasImageSource, rect.dx, rect.dy, rect.dw, rect.dh);
  ctx.restore();
}

function drawEastGardenWatercolorGlaze(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  season: Season,
  dusk: boolean,
): void {
  // Subtle serene morning-sage / warm-dew tint distinguishing the East Garden backdrop
  ctx.save();
  const glaze = ctx.createLinearGradient(0, 0, w, h);
  if (dusk) {
    glaze.addColorStop(0, 'rgba(130, 166, 178, 0.08)');
    glaze.addColorStop(1, 'rgba(218, 186, 134, 0.06)');
  } else if (season === 'winter') {
    glaze.addColorStop(0, 'rgba(182, 214, 224, 0.11)');
    glaze.addColorStop(1, 'rgba(246, 236, 212, 0.08)');
  } else {
    glaze.addColorStop(0, 'rgba(176, 212, 188, 0.11)');
    glaze.addColorStop(0.55, 'rgba(244, 232, 194, 0.07)');
    glaze.addColorStop(1, 'rgba(154, 194, 176, 0.09)');
  }
  ctx.fillStyle = glaze;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawIllustratedAtmosphereAndVignette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  season: Season,
  dusk: boolean,
  overlayCfg: IllustratedOverlayConfig,
): void {
  ctx.save();
  if (!dusk && overlayCfg.sunWashAlpha > 0) {
    const sunWash = ctx.createRadialGradient(
      w * 0.36,
      h * 0.14,
      12,
      w * 0.36,
      h * 0.22,
      Math.max(w, h) * 0.88,
    );
    sunWash.addColorStop(0, hexToRgba(overlayCfg.sunWashColor, overlayCfg.sunWashAlpha));
    sunWash.addColorStop(0.55, hexToRgba(overlayCfg.sunWashColor, overlayCfg.sunWashAlpha * 0.35));
    sunWash.addColorStop(1, hexToRgba(overlayCfg.sunWashColor, 0));
    ctx.fillStyle = sunWash;
    ctx.fillRect(0, 0, w, h);
  } else if (dusk) {
    const duskTint = ctx.createLinearGradient(0, 0, 0, h);
    duskTint.addColorStop(0, `rgba(26, 34, 58, ${overlayCfg.duskWashTopAlpha.toFixed(3)})`);
    duskTint.addColorStop(0.55, `rgba(34, 38, 60, ${((overlayCfg.duskWashTopAlpha + overlayCfg.duskWashBottomAlpha) * 0.48).toFixed(3)})`);
    duskTint.addColorStop(1, `rgba(20, 26, 44, ${overlayCfg.duskWashBottomAlpha.toFixed(3)})`);
    ctx.fillStyle = duskTint;
    ctx.fillRect(0, 0, w, h);

    // Warm cozy cottage-window & distant grove lantern glow pockets at dusk
    const glowPoints = [
      { x: w * 0.18, y: h * 0.52, r: Math.max(w, h) * 0.17, a: season === 'winter' ? 0.22 : 0.16 },
      { x: w * 0.54, y: h * 0.47, r: Math.max(w, h) * 0.11, a: 0.14 },
    ];
    for (const gp of glowPoints) {
      const glow = ctx.createRadialGradient(gp.x, gp.y, 4, gp.x, gp.y, gp.r);
      glow.addColorStop(0, `rgba(252, 214, 134, ${gp.a.toFixed(3)})`);
      glow.addColorStop(0.45, `rgba(246, 194, 112, ${(gp.a * 0.36).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(246, 194, 112, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // Soft natural outer edge vignette keeping the heart of the garden bright and open
  const innerR = Math.min(w, h) * 0.42;
  const outerR = Math.hypot(w * 0.55, h * 0.55);
  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.48, innerR, w * 0.5, h * 0.48, outerR);
  vignette.addColorStop(0, hexToRgba(overlayCfg.vignetteColor, 0));
  vignette.addColorStop(0.68, hexToRgba(overlayCfg.vignetteColor, overlayCfg.vignetteEdgeAlpha * 0.28));
  vignette.addColorStop(1, hexToRgba(overlayCfg.vignetteColor, overlayCfg.vignetteEdgeAlpha));
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export function renderGardenScene(
  ctx: CanvasRenderingContext2D,
  options: SceneRenderOptions,
): PlantHitBox[] {
  const {
    width: w,
    height: h,
    season,
    dusk,
    timeSec,
    referenceDate,
    memories,
    section = 'west',
    selectedMemoryId,
    hoveredMemoryId,
    hoveredAnchorId,
    recentPlantedIds,
    recentWateredIds,
    nowMs,
    reducedMotion = false,
    backgroundImages,
    seasonTransition,
  } = options;

  const isEastGarden = section === 'east';
  const palette = getSeasonPalette(season, dusk);
  const plantStyle = getPlantWatercolorStyle(season, dusk);
  const layout = getGardenDecorationLayout();
  const metrics = getSceneMetrics(w, h, section);
  const westMetrics = isEastGarden ? getSceneMetrics(w, h, 'west') : metrics;
  const watercolorPlan = getWatercolorLayerPlan(season, dusk, metrics);
  const scaleFactor = metrics.scale;
  const hitBoxes: PlantHitBox[] = [];
  const useIllustratedBackground = backgroundImages !== undefined;

  if (useIllustratedBackground) {
    // Warm unpainted cotton paper base underneath the seasonal watercolor artwork
    ctx.fillStyle = PAPER_BASE_HEX;
    ctx.fillRect(0, 0, w, h);

    const transition: SeasonTransitionState = seasonTransition ?? {
      fromSeason: season,
      toSeason: season,
      startMs: nowMs,
    };
    const crossfade = resolveSeasonCrossfade(transition, nowMs, reducedMotion);
    const baseImg = backgroundImages[crossfade.baseSeason];
    const overlayImg = crossfade.overlaySeason
      ? backgroundImages[crossfade.overlaySeason]
      : undefined;

    if (crossfade.isActive && isBackgroundImageReady(baseImg) && isBackgroundImageReady(overlayImg)) {
      drawBackgroundImageCover(ctx, baseImg, w, h, 1, isEastGarden);
      if (crossfade.overlayAlpha > 0) {
        drawBackgroundImageCover(ctx, overlayImg, w, h, crossfade.overlayAlpha, isEastGarden);
      }
    } else if (isBackgroundImageReady(backgroundImages[season])) {
      drawBackgroundImageCover(ctx, backgroundImages[season]!, w, h, 1, isEastGarden);
    } else if (isBackgroundImageReady(baseImg)) {
      drawBackgroundImageCover(ctx, baseImg, w, h, 1, isEastGarden);
    }

    if (isEastGarden) {
      drawEastGardenWatercolorGlaze(ctx, w, h, season, dusk);
    }
  } else {
    ctx.save();
    if (isEastGarden) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    // Pre-rendered static texture layers (paper substrate, granulated sky & landscape) cached
    // per (season, dusk, size) in browser environments; falls back cleanly in Node/mock contexts.
    const canBlit = typeof ctx.drawImage === 'function';
    const cachedLayers = canBlit
      ? getStaticSceneCacheEntry(
          season,
          dusk,
          westMetrics,
          (skyCtx) => drawStaticSkyLayer(skyCtx, westMetrics, palette, season, dusk, watercolorPlan),
          (landCtx) =>
            drawStaticLandscapeLayer(landCtx, westMetrics, palette, season, dusk, layout, watercolorPlan),
        )
      : null;

    if (cachedLayers) {
      // Lay down unpainted warm cold-press cotton paper substrate under all translucent watercolor washes
      ctx.drawImage(cachedLayers.paperCanvas, 0, 0, w, h);
      ctx.drawImage(cachedLayers.skyCanvas, 0, 0, w, h);
    } else {
      ctx.fillStyle = PAPER_BASE_HEX;
      ctx.fillRect(0, 0, w, h);
      drawStaticSkyLayer(ctx, westMetrics, palette, season, dusk, watercolorPlan);
    }

    // Animated sky elements drift behind the rolling hills
    drawDynamicSkyElements(ctx, westMetrics, palette, season, dusk, timeSec, layout);

    if (cachedLayers) {
      ctx.drawImage(cachedLayers.landscapeCanvas, 0, 0, w, h);
    } else {
      drawStaticLandscapeLayer(ctx, westMetrics, palette, season, dusk, layout, watercolorPlan);
    }

    // Dynamic horizon & ground details: curling cottage chimney smoke, fence lights, pond motion
    drawBackgroundCottageSmoke(ctx, westMetrics, season, dusk, timeSec);
    drawFenceFairyLights(ctx, westMetrics, palette, season, dusk, timeSec);
    drawDynamicPondDetails(ctx, westMetrics, palette, season, dusk, timeSec);
    ctx.restore();

    if (isEastGarden) {
      drawEastGardenWatercolorGlaze(ctx, w, h, season, dusk);
    }
  }

  const sectionAnchors = anchorsForSection(section);
  const occupiedAnchorIds = new Set(memories.map((m) => m.anchorId));

  for (const anchor of sectionAnchors) {
    if (!occupiedAnchorIds.has(anchor.id)) {
      drawEmptyAnchor(
        ctx,
        anchor,
        metrics,
        hoveredAnchorId === anchor.id,
        dusk,
        timeSec,
        reducedMotion,
      );
    }
  }

  // Depth-sort memories (and procedural midground props only when using procedural fallback in West Garden)
  type DepthItem =
    | { kind: 'prop'; y: number; prop: GardenPropSpec }
    | { kind: 'memory'; y: number; memory: Memory; anchor: PlantAnchor };

  const depthItems: DepthItem[] = [];
  if (!useIllustratedBackground && !isEastGarden) {
    for (const prop of layout.props) {
      depthItems.push({ kind: 'prop', y: prop.y, prop });
    }
  }
  for (const memory of memories) {
    const anchor = findAnchor(memory.anchorId);
    if (anchor && anchor.section === section) {
      depthItems.push({ kind: 'memory', y: anchor.y, memory, anchor });
    }
  }
  depthItems.sort((a, b) => a.y - b.y);

  const heroMultiplier = metrics.isPortrait ? 1.55 : PLANT_RENDER_SCALE;

  for (const item of depthItems) {
    if (item.kind === 'prop') {
      drawGardenProp(ctx, item.prop, metrics, palette, season, dusk, timeSec);
      continue;
    }

    const { memory, anchor } = item;
    const projected = metrics.projectPoint(anchor.x, anchor.y);
    const px = projected.x;
    const py = projected.y;
    const stage = growthStage(memory.plantedAt, memory.waterings.length, referenceDate);
    const anniversary = isAnniversaryBloom(memory, referenceDate);

    // Planting sprout pop-in animation (0.7s ease-out)
    const animStart = recentPlantedIds.get(memory.id);
    let sproutScale = 1;
    if (animStart !== undefined) {
      const t = Math.min(1, Math.max(0, (nowMs - animStart) / 700));
      sproutScale = 0.25 + 0.75 * (1 - Math.pow(1 - t, 3));
    }

    const plantScale = anchor.depthScale * scaleFactor * heroMultiplier * sproutScale;
    const sway = Math.sin(timeSec * 1.35 + anchor.x * 5 + (memory.plantSeed % 17));
    const inPlantedSeason = seasonFromDate(new Date(memory.plantedAt), 'north') === season;
    const isSelected = selectedMemoryId === memory.id;
    const isHovered = hoveredMemoryId === memory.id;

    const drawContext: PlantDrawContext = {
      ctx,
      x: px,
      y: py,
      scale: plantScale,
      stage,
      seed: memory.plantSeed,
      season,
      palette,
      style: plantStyle,
      sway,
      anniversary,
      inPlantedSeason,
      isHovered,
      isSelected,
      reducedMotion,
    };

    let drawResult: PlantDrawResult;
    if (memory.kind === 'milestone') {
      drawResult = drawMilestoneTree(drawContext);
    } else if (memory.kind === 'photo') {
      drawResult = drawPhotoShrub(drawContext, memory.bloomColor);
    } else if (memory.kind === 'voice') {
      drawResult = drawVoiceReeds(drawContext);
    } else {
      drawResult = drawNoteHerb(drawContext);
    }

    const waterStart = recentWateredIds?.get(memory.id);
    if (waterStart !== undefined) {
      const waterProgress = (nowMs - waterStart) / 1400;
      if (waterProgress >= 0 && waterProgress < 1) {
        drawWateringFeedback(ctx, px, py, plantScale, waterProgress);
      }
    }

    hitBoxes.push({
      memoryId: memory.id,
      x: px,
      y: Math.max(0, Math.min(h, py - drawResult.centerOffsetY)),
      radius: Math.max(24, drawResult.radius),
    });
  }

  if (useIllustratedBackground) {
    ctx.save();
    ctx.globalAlpha = 0.72;
    drawAmbientFauna(ctx, metrics, season, dusk, timeSec, layout);
    drawParticles(ctx, w, h, scaleFactor, season, dusk, palette, timeSec, layout);
    ctx.restore();

    const overlayCfg = getIllustratedOverlayConfig(season, dusk);
    drawIllustratedAtmosphereAndVignette(ctx, w, h, season, dusk, overlayCfg);

    // Subtle cold-press watercolor paper tooth unifying plants and seasonal artwork
    applyPaperGrainOverlay(
      ctx,
      w,
      h,
      dusk,
      overlayCfg.paperMultiplyAlpha,
      overlayCfg.paperOverlayAlpha,
    );
  } else {
    drawAmbientFauna(ctx, metrics, season, dusk, timeSec, layout);
    drawParticles(ctx, w, h, scaleFactor, season, dusk, palette, timeSec, layout);
    drawForegroundFraming(ctx, metrics, palette, season, timeSec);

    // Warm golden-hour sunlit gradient wash (day) or cozy twilight vignette (dusk)
    if (!dusk) {
      const sunWash = ctx.createRadialGradient(w * 0.2, h * 0.14, 10, w * 0.22, h * 0.2, Math.max(w, h) * 0.92);
      sunWash.addColorStop(0, palette.warmWash);
      sunWash.addColorStop(1, 'rgba(255, 240, 200, 0)');
      ctx.fillStyle = sunWash;
      ctx.fillRect(0, 0, w, h);
    } else {
      const duskTint = ctx.createLinearGradient(0, 0, 0, h);
      duskTint.addColorStop(0, 'rgba(20, 28, 48, 0.22)');
      duskTint.addColorStop(1, 'rgba(16, 22, 34, 0.32)');
      ctx.fillStyle = duskTint;
      ctx.fillRect(0, 0, w, h);
    }

    // Cold-press watercolor paper tooth multiply + overlay unifying washes & dynamic plants
    applyPaperGrainOverlay(
      ctx,
      w,
      h,
      dusk,
      watercolorPlan.compositing.toothMultiplyAlpha,
      watercolorPlan.compositing.toothOverlayAlpha,
    );
  }

  return hitBoxes;
}

export function hitTestPlant(
  x: number,
  y: number,
  hitBoxes: readonly PlantHitBox[],
): string | null {
  // Iterate reverse (front-to-back) so foreground plants win overlap
  for (let i = hitBoxes.length - 1; i >= 0; i -= 1) {
    const box = hitBoxes[i];
    const dx = x - box.x;
    const dy = y - box.y;
    if (dx * dx + dy * dy <= box.radius * box.radius) {
      return box.memoryId;
    }
  }
  return null;
}

export function hitTestEmptyAnchor(
  x: number,
  y: number,
  width: number,
  height: number,
  occupiedAnchorIds: ReadonlySet<string>,
  section: GardenSection = 'west',
): PlantAnchor | null {
  const metrics = getSceneMetrics(width, height, section);
  const anchors = anchorsForSection(section);
  const radius = Math.max(MIN_EMPTY_ANCHOR_HIT_RADIUS, 24 * metrics.scale);
  const maxDistSq = radius * radius;
  let bestAnchor: PlantAnchor | null = null;
  let bestDistSq = maxDistSq;

  for (let i = anchors.length - 1; i >= 0; i -= 1) {
    const anchor = anchors[i];
    if (occupiedAnchorIds.has(anchor.id)) continue;
    const { x: ax, y: ay } = metrics.projectPoint(anchor.x, anchor.y);
    const dx = x - ax;
    const dy = y - ay;
    const distSq = dx * dx + dy * dy;
    if (distSq <= bestDistSq) {
      bestDistSq = distSq;
      bestAnchor = anchor;
    }
  }
  return bestAnchor;
}

function unprojectGroundPoint(
  x: number,
  y: number,
  metrics: SceneMetrics,
): { nx: number; ny: number } {
  if (!metrics.isPortrait) {
    return {
      nx: x / metrics.width,
      ny: y / metrics.height,
    };
  }
  const nyRatio = y / metrics.height;
  return {
    nx: (x / metrics.width - 0.04) / 0.92,
    ny:
      nyRatio <= 0.34
        ? (nyRatio / 0.34) * 0.4
        : 0.4 + ((nyRatio - 0.34) / 0.62) * 0.6,
  };
}

function isPointInRotatedEllipse(
  px: number,
  py: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotation: number,
): boolean {
  const dx = px - cx;
  const dy = py - cy;
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) <= 1;
}

function isPointInsideProjectedPond(x: number, y: number, metrics: SceneMetrics): boolean {
  return isPointInRotatedEllipse(
    x,
    y,
    metrics.pond.cx,
    metrics.pond.cy,
    metrics.pond.rx,
    metrics.pond.ry,
    metrics.pond.rotation,
  );
}

function isPointInsideAnyBed(nx: number, ny: number, layout: GardenDecorationLayout): boolean {
  return layout.beds.some((bed) =>
    isPointInRotatedEllipse(nx, ny, bed.cx, bed.cy, bed.rx, bed.ry, bed.rot),
  );
}

/**
 * Resolves a click on any plantable green/bed ground area (below the horizon, outside
 * pond water) to the nearest unoccupied anchor while strictly respecting zone rules:
 * flower beds and lower/midground lawn target everyday non-grove anchors; the upper
 * grove ridge targets milestone grove anchors.
 */
export function findNearestEmptyAnchorForGroundClick(
  x: number,
  y: number,
  width: number,
  height: number,
  occupiedAnchorIds: ReadonlySet<string>,
  section: GardenSection = 'west',
): PlantAnchor | null {
  const metrics = getSceneMetrics(width, height, section);
  if (y < metrics.horizonY * 0.99) return null;
  if (isPointInsideProjectedPond(x, y, metrics)) return null;

  const { nx, ny } = unprojectGroundPoint(x, y, metrics);
  const layoutNx = section === 'east' ? 1 - nx : nx;
  const layout = getGardenDecorationLayout();
  const inBed = isPointInsideAnyBed(layoutNx, ny, layout);
  const inGroveRidge = !inBed && ny <= 0.525 && layoutNx >= 0.24 && layoutNx <= 0.78;
  const eligible = anchorsForKind(inGroveRidge ? 'milestone' : 'photo', section);

  let bestAnchor: PlantAnchor | null = null;
  let bestDistSq = Infinity;

  for (const anchor of eligible) {
    if (occupiedAnchorIds.has(anchor.id)) continue;
    const pt = metrics.projectPoint(anchor.x, anchor.y);
    const dx = x - pt.x;
    const dy = y - pt.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestAnchor = anchor;
    }
  }

  return bestAnchor;
}
