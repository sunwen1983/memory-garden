export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Hemisphere = 'north' | 'south';
export type MemoryKind = 'photo' | 'voice' | 'note' | 'milestone';
export type GardenZone = 'path' | 'bed' | 'grove' | 'pond';
export type GardenSection = 'west' | 'east';
export type GrowthStage = 0 | 1 | 2 | 3 | 4;
export type LocaleMode = 'en' | 'zh' | 'bilingual';

export interface PlantAnchor {
  id: string;
  /** Which garden wing this planting spot belongs to */
  section: GardenSection;
  /** Normalized x position in [0, 1] across the garden canvas */
  x: number;
  /** Normalized y position in [0, 1] across the garden canvas */
  y: number;
  /** Perspective scale factor (smaller in background, larger in foreground) */
  depthScale: number;
  zone: GardenZone;
  labelEn: string;
  labelCn: string;
}

export interface Watering {
  id: string;
  memoryId: string;
  kind: 'note' | 'photo' | 'voice';
  body: string;
  mediaKey?: string;
  createdAt: string;
}

export interface Memory {
  id: string;
  gardenId: string;
  kind: MemoryKind;
  titleEn: string;
  titleCn: string;
  bodyEn: string;
  bodyCn: string;
  mediaKey?: string;
  /** Optional hex hue extracted from photo or chosen for shrub bloom */
  bloomColor?: string;
  transcript?: string;
  /** Optional Chinese voice-memo quote (original spoken language) */
  transcriptZh?: string;
  /** Optional English translation paired with a Chinese voice-memo quote */
  transcriptEn?: string;
  /** Marks synthetic demo voice transcripts that do not carry a real audio file */
  isDemoVoice?: boolean;
  anchorId: string;
  plantSeed: number;
  plantedAt: string;
  waterings: Watering[];
  authorLabel?: string;
}

export interface NewMemoryInput {
  kind: MemoryKind;
  titleEn: string;
  titleCn: string;
  bodyEn: string;
  bodyCn: string;
  mediaKey?: string;
  bloomColor?: string;
  transcript?: string;
  anchorId: string;
  plantedAt?: string;
  authorLabel?: string;
}
