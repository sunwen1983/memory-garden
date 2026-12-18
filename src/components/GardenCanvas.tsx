import { useEffect, useMemo, useRef, useState } from 'react';
import { anchorsForSection, findAnchor, growthStage, isAnniversaryBloom } from '../lib/garden';
import { STAGE_LABELS, UI_COPY, pickText } from '../lib/i18n';
import {
  findNearestEmptyAnchorForGroundClick,
  getEastGardenBeaconPosition,
  getSceneMetrics,
  hitTestEmptyAnchor,
  hitTestPlant,
  renderGardenScene,
  type PlantHitBox,
} from '../lib/plantRenderer';
import {
  preloadPlantSprites,
  type PlantSpriteImages,
} from '../lib/plantSprites';
import {
  preloadSeasonBackgrounds,
  type SeasonBackgroundImages,
  type SeasonTransitionState,
} from '../lib/seasonBackgrounds';
import type { GardenSection, LocaleMode, Memory, PlantAnchor, Season } from '../types';

export type GardenCanvasClickTarget =
  | { kind: 'memory'; memoryId: string }
  | { kind: 'anchor'; anchor: PlantAnchor };

export function resolveGardenCanvasClick(input: {
  x: number;
  y: number;
  width: number;
  height: number;
  hitBoxes: readonly PlantHitBox[];
  occupiedAnchorIds: ReadonlySet<string>;
  section?: GardenSection;
}): GardenCanvasClickTarget | null {
  const { x, y, width, height, hitBoxes, occupiedAnchorIds, section = 'west' } = input;
  const hitMemoryId = hitTestPlant(x, y, hitBoxes);
  if (hitMemoryId) {
    return { kind: 'memory', memoryId: hitMemoryId };
  }
  const directAnchor = hitTestEmptyAnchor(x, y, width, height, occupiedAnchorIds, section);
  if (directAnchor) {
    return { kind: 'anchor', anchor: directAnchor };
  }
  const nearestGroundAnchor = findNearestEmptyAnchorForGroundClick(
    x,
    y,
    width,
    height,
    occupiedAnchorIds,
    section,
  );
  if (nearestGroundAnchor) {
    return { kind: 'anchor', anchor: nearestGroundAnchor };
  }
  return null;
}

export function resolveStoneRingActivation(input: {
  anchor: PlantAnchor;
  pointerCoords: { x: number; y: number } | null;
  hitBoxes: readonly PlantHitBox[];
}): GardenCanvasClickTarget {
  if (input.pointerCoords) {
    const hitMemoryId = hitTestPlant(
      input.pointerCoords.x,
      input.pointerCoords.y,
      input.hitBoxes,
    );
    if (hitMemoryId) {
      return { kind: 'memory', memoryId: hitMemoryId };
    }
  }
  return { kind: 'anchor', anchor: input.anchor };
}

export interface TooltipState {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  isAnniversary?: boolean;
}

export type GardenHoverResolution =
  | {
      kind: 'memory';
      memoryId: string;
      hoveredAnchorId: null;
      plantableGroundHovered: false;
      tooltip: TooltipState | null;
    }
  | {
      kind: 'plantable';
      anchor: PlantAnchor;
      hoveredAnchorId: string;
      plantableGroundHovered: true;
      tooltip: TooltipState;
    }
  | {
      kind: 'none';
      hoveredAnchorId: null;
      plantableGroundHovered: false;
      tooltip: null;
    };

function buildMemoryTooltip(input: {
  x: number;
  y: number;
  memoryId: string;
  memories: readonly Memory[];
  referenceDate: Date;
  locale: LocaleMode;
}): TooltipState | null {
  const memory = input.memories.find((m) => m.id === input.memoryId);
  if (!memory) return null;
  const stage = growthStage(memory.plantedAt, memory.waterings.length, input.referenceDate);
  const anniversary = isAnniversaryBloom(memory, input.referenceDate);
  const anchor = findAnchor(memory.anchorId);
  const anchorLabel = anchor
    ? pickText({ en: anchor.labelEn, zh: anchor.labelCn }, input.locale)
    : '';
  return {
    x: input.x,
    y: input.y,
    title: pickText({ en: memory.titleEn, zh: memory.titleCn }, input.locale),
    subtitle: `${pickText(STAGE_LABELS[stage], input.locale)}${anchorLabel ? ` · ${anchorLabel}` : ''}`,
    isAnniversary: anniversary,
  };
}

function buildPlantHereTooltip(
  x: number,
  y: number,
  anchor: PlantAnchor,
  locale: LocaleMode,
): TooltipState {
  return {
    x,
    y,
    title: pickText({ en: anchor.labelEn, zh: anchor.labelCn }, locale),
    subtitle: pickText(UI_COPY.plantHere, locale),
  };
}

function hoverResolutionFromTarget(input: {
  target: GardenCanvasClickTarget | null;
  tooltipCoords: { x: number; y: number };
  memories: readonly Memory[];
  referenceDate: Date;
  locale: LocaleMode;
}): GardenHoverResolution {
  const { target, tooltipCoords, memories, referenceDate, locale } = input;
  if (!target) {
    return {
      kind: 'none',
      hoveredAnchorId: null,
      plantableGroundHovered: false,
      tooltip: null,
    };
  }
  if (target.kind === 'memory') {
    return {
      kind: 'memory',
      memoryId: target.memoryId,
      hoveredAnchorId: null,
      plantableGroundHovered: false,
      tooltip: buildMemoryTooltip({
        x: tooltipCoords.x,
        y: tooltipCoords.y,
        memoryId: target.memoryId,
        memories,
        referenceDate,
        locale,
      }),
    };
  }
  return {
    kind: 'plantable',
    anchor: target.anchor,
    hoveredAnchorId: target.anchor.id,
    plantableGroundHovered: true,
    tooltip: buildPlantHereTooltip(tooltipCoords.x, tooltipCoords.y, target.anchor, locale),
  };
}

export function resolveGardenCanvasHover(input: {
  x: number;
  y: number;
  width: number;
  height: number;
  hitBoxes: readonly PlantHitBox[];
  occupiedAnchorIds: ReadonlySet<string>;
  section?: GardenSection;
  memories: readonly Memory[];
  referenceDate: Date;
  locale: LocaleMode;
}): GardenHoverResolution {
  const target = resolveGardenCanvasClick({
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    hitBoxes: input.hitBoxes,
    occupiedAnchorIds: input.occupiedAnchorIds,
    section: input.section,
  });
  return hoverResolutionFromTarget({
    target,
    tooltipCoords: { x: input.x, y: input.y },
    memories: input.memories,
    referenceDate: input.referenceDate,
    locale: input.locale,
  });
}

export function resolveStoneRingHover(input: {
  anchor: PlantAnchor;
  anchorPoint: { x: number; y: number };
  pointerCoords: { x: number; y: number } | null;
  hitBoxes: readonly PlantHitBox[];
  memories: readonly Memory[];
  referenceDate: Date;
  locale: LocaleMode;
}): GardenHoverResolution {
  const target = resolveStoneRingActivation({
    anchor: input.anchor,
    pointerCoords: input.pointerCoords,
    hitBoxes: input.hitBoxes,
  });
  return hoverResolutionFromTarget({
    target,
    tooltipCoords: input.pointerCoords ?? input.anchorPoint,
    memories: input.memories,
    referenceDate: input.referenceDate,
    locale: input.locale,
  });
}

export interface GardenAnimationState {
  isDocumentHidden: boolean;
  isInViewport: boolean;
  reducedMotion: boolean;
}

export interface GardenAnimationController {
  start: () => void;
  setState: (patch: Partial<GardenAnimationState>) => void;
  requestSingleFrame: () => void;
  dispose: () => void;
}

export function createGardenAnimationController(options: {
  onFrame: (nowMs: number) => void;
  requestAnimationFrame: (callback: (nowMs: number) => void) => number;
  cancelAnimationFrame: (id: number) => void;
  initialState: GardenAnimationState;
}): GardenAnimationController {
  const { onFrame, requestAnimationFrame: raf, cancelAnimationFrame: caf } = options;
  let state: GardenAnimationState = { ...options.initialState };
  let rafId: number | null = null;
  let started = false;
  let disposed = false;

  const isVisible = () => !state.isDocumentHidden && state.isInViewport;

  const cancelPending = () => {
    if (rafId !== null) {
      caf(rafId);
      rafId = null;
    }
  };

  const scheduleNext = () => {
    if (disposed || !started || !isVisible() || rafId !== null) return;
    rafId = raf((nowMs) => {
      rafId = null;
      if (disposed || !started || !isVisible()) return;
      onFrame(nowMs);
      if (!disposed && started && isVisible() && !state.reducedMotion) {
        scheduleNext();
      }
    });
  };

  return {
    start() {
      if (disposed) return;
      started = true;
      if (isVisible()) {
        scheduleNext();
      }
    },
    setState(patch) {
      if (disposed) return;
      const wasVisible = isVisible();
      const wasReduced = state.reducedMotion;
      state = { ...state, ...patch };
      const nowVisible = isVisible();
      if (!nowVisible) {
        cancelPending();
        return;
      }
      if (!started) return;
      if (!wasVisible || wasReduced !== state.reducedMotion) {
        scheduleNext();
      }
    },
    requestSingleFrame() {
      if (disposed || !started || !isVisible()) return;
      scheduleNext();
    },
    dispose() {
      disposed = true;
      started = false;
      cancelPending();
    },
  };
}

interface GardenCanvasProps {
  memories: readonly Memory[];
  section?: GardenSection;
  eastGardenUnlocked?: boolean;
  season: Season;
  dusk: boolean;
  referenceDate: Date;
  locale: LocaleMode;
  selectedMemoryId: string | null;
  recentPlantedIds: ReadonlyMap<string, number>;
  recentWateredIds: ReadonlyMap<string, number>;
  onSelectMemory: (memoryId: string) => void;
  onSelectEmptyAnchor: (anchor: PlantAnchor) => void;
  onOpenEastGarden?: () => void;
}

export function GardenCanvas({
  memories,
  section = 'west',
  eastGardenUnlocked = false,
  season,
  dusk,
  referenceDate,
  locale,
  selectedMemoryId,
  recentPlantedIds,
  recentWateredIds,
  onSelectMemory,
  onSelectEmptyAnchor,
  onOpenEastGarden,
}: GardenCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationControllerRef = useRef<GardenAnimationController | null>(null);
  const hitBoxesRef = useRef<PlantHitBox[]>([]);
  const sizeRef = useRef({ width: 1080, height: 620 });
  const backgroundImagesRef = useRef<SeasonBackgroundImages>({});
  const plantSpritesRef = useRef<PlantSpriteImages>({});
  const prevSeasonRef = useRef<Season>(season);
  const seasonTransitionRef = useRef<SeasonTransitionState>({
    fromSeason: season,
    toSeason: season,
    startMs: 0,
  });

  const [stageSize, setStageSize] = useState({ width: 1080, height: 620 });
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isAnimationPaused, setIsAnimationPaused] = useState(false);
  const [hoveredMemoryId, setHoveredMemoryId] = useState<string | null>(null);
  const [hoveredAnchorId, setHoveredAnchorId] = useState<string | null>(null);
  const [hoveredPlantableGround, setHoveredPlantableGround] = useState(false);
  const hoveredGroundPointRef = useRef<{ x: number; y: number } | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const occupiedAnchorIds = useMemo(
    () => new Set(memories.map((m) => m.anchorId)),
    [memories],
  );

  const sectionAnchors = useMemo(() => anchorsForSection(section), [section]);

  const emptyAnchors = useMemo(
    () => sectionAnchors.filter((anchor) => !occupiedAnchorIds.has(anchor.id)),
    [sectionAnchors, occupiedAnchorIds],
  );

  const sceneMetrics = useMemo(
    () => getSceneMetrics(stageSize.width, stageSize.height, section),
    [stageSize.width, stageSize.height, section],
  );

  const eastBeaconPos = useMemo(() => getEastGardenBeaconPosition(sceneMetrics), [sceneMetrics]);
  const isGardenFull = emptyAnchors.length === 0;

  const clearHoverState = () => {
    setHoveredMemoryId(null);
    setHoveredAnchorId(null);
    setHoveredPlantableGround(false);
    hoveredGroundPointRef.current = null;
    setTooltip(null);
  };

  useEffect(() => {
    clearHoverState();
  }, [section, season]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(media.matches);
    sync();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', sync);
      return () => media.removeEventListener('change', sync);
    }
    return undefined;
  }, []);

  useEffect(() => {
    const requestFrame = () => animationControllerRef.current?.requestSingleFrame();
    const preloadedBackgrounds = preloadSeasonBackgrounds(requestFrame);
    const preloadedSprites = preloadPlantSprites(requestFrame);
    backgroundImagesRef.current = preloadedBackgrounds.images;
    plantSpritesRef.current = preloadedSprites.images;
    return () => {
      preloadedBackgrounds.dispose();
      preloadedSprites.dispose();
    };
  }, []);

  useEffect(() => {
    if (prevSeasonRef.current !== season) {
      seasonTransitionRef.current = {
        fromSeason: prevSeasonRef.current,
        toSeason: season,
        startMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      };
      prevSeasonRef.current = season;
    }
  }, [season]);

  // Keep latest render props in a ref so the RAF loop never restarts on hover/state churn
  const stateRef = useRef({
    memories,
    section,
    season,
    dusk,
    referenceDate,
    selectedMemoryId,
    hoveredMemoryId,
    hoveredAnchorId,
    hoveredPlantableGround,
    recentPlantedIds,
    recentWateredIds,
    reducedMotion,
  });
  stateRef.current = {
    memories,
    section,
    season,
    dusk,
    referenceDate,
    selectedMemoryId,
    hoveredMemoryId,
    hoveredAnchorId,
    hoveredPlantableGround,
    recentPlantedIds,
    recentWateredIds,
    reducedMotion,
  };

  useEffect(() => {
    animationControllerRef.current?.setState({ reducedMotion });
  }, [reducedMotion]);

  useEffect(() => {
    animationControllerRef.current?.requestSingleFrame();
  }, [
    memories,
    section,
    season,
    dusk,
    referenceDate,
    selectedMemoryId,
    hoveredMemoryId,
    hoveredAnchorId,
    hoveredPlantableGround,
    recentPlantedIds,
    recentWateredIds,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const startMs = performance.now();
    const drawFrame = (nowMs: number) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const { width, height } = sizeRef.current;
      const dpr = canvas.width / width;
      ctx.save();
      ctx.scale(dpr, dpr);
      const s = stateRef.current;
      hitBoxesRef.current = renderGardenScene(ctx, {
        width,
        height,
        season: s.season,
        dusk: s.dusk,
        timeSec: (nowMs - startMs) / 1000,
        referenceDate: s.referenceDate,
        memories: s.memories,
        section: s.section,
        selectedMemoryId: s.selectedMemoryId,
        hoveredMemoryId: s.hoveredMemoryId,
        hoveredAnchorId: s.hoveredAnchorId,
        hoveredPlantableGround: s.hoveredPlantableGround,
        hoveredGroundPoint: hoveredGroundPointRef.current,
        recentPlantedIds: s.recentPlantedIds,
        recentWateredIds: s.recentWateredIds,
        nowMs,
        reducedMotion: s.reducedMotion,
        backgroundImages: backgroundImagesRef.current,
        seasonTransition: seasonTransitionRef.current,
        plantSprites: plantSpritesRef.current,
      });
      ctx.restore();
    };

    let isDocumentHidden = typeof document !== 'undefined' ? document.hidden : false;
    let isInViewport = true;
    const syncPausedUi = () => setIsAnimationPaused(isDocumentHidden || !isInViewport);
    syncPausedUi();

    const controller = createGardenAnimationController({
      onFrame: drawFrame,
      requestAnimationFrame: (cb) => window.requestAnimationFrame(cb),
      cancelAnimationFrame: (id) => window.cancelAnimationFrame(id),
      initialState: {
        isDocumentHidden,
        isInViewport,
        reducedMotion: stateRef.current.reducedMotion,
      },
    });
    animationControllerRef.current = controller;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const flooredW = Math.floor(rect.width);
      const flooredH = Math.floor(rect.height);
      const width = flooredW > 0 ? flooredW : 320;
      const height = flooredH > 0 ? flooredH : 360;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      sizeRef.current = { width, height };
      setStageSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height },
      );
      controller.requestSingleFrame();
    };

    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    const handleVisibilityChange = () => {
      isDocumentHidden = document.hidden;
      syncPausedUi();
      controller.setState({ isDocumentHidden });
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          isInViewport = entry.isIntersecting;
          syncPausedUi();
          controller.setState({ isInViewport });
        },
        { threshold: 0 },
      );
      intersectionObserver.observe(container);
    }

    controller.start();
    return () => {
      controller.dispose();
      animationControllerRef.current = null;
      resizeObserver.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const getPointerCoords = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  };

  const applyHoverResolution = (
    resolution: GardenHoverResolution,
    groundPoint: { x: number; y: number } | null,
  ) => {
    setHoveredMemoryId(resolution.kind === 'memory' ? resolution.memoryId : null);
    setHoveredAnchorId(resolution.hoveredAnchorId);
    setHoveredPlantableGround(resolution.plantableGroundHovered);
    hoveredGroundPointRef.current = resolution.plantableGroundHovered ? groundPoint : null;
    setTooltip(resolution.tooltip);
    animationControllerRef.current?.requestSingleFrame();
  };

  const handleMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getPointerCoords(event);
    const { width, height } = sizeRef.current;
    const resolution = resolveGardenCanvasHover({
      x,
      y,
      width,
      height,
      hitBoxes: hitBoxesRef.current,
      occupiedAnchorIds,
      section,
      memories,
      referenceDate,
      locale,
    });
    applyHoverResolution(resolution, { x, y });
  };

  const handleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getPointerCoords(event);
    const { width, height } = sizeRef.current;
    const target = resolveGardenCanvasClick({
      x,
      y,
      width,
      height,
      hitBoxes: hitBoxesRef.current,
      occupiedAnchorIds,
      section,
    });
    if (!target) return;
    if (target.kind === 'memory') {
      onSelectMemory(target.memoryId);
    } else {
      onSelectEmptyAnchor(target.anchor);
    }
  };

  const getCanvasCoordsFromButtonEvent = (
    event: React.MouseEvent<HTMLButtonElement>,
  ): { x: number; y: number } | null => {
    if (!canvasRef.current) return null;
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const handleStoneRingClick = (
    event: React.MouseEvent<HTMLButtonElement>,
    anchor: PlantAnchor,
  ) => {
    const pointerCoords = event.detail > 0 ? getCanvasCoordsFromButtonEvent(event) : null;
    const target = resolveStoneRingActivation({
      anchor,
      pointerCoords,
      hitBoxes: hitBoxesRef.current,
    });
    if (target.kind === 'memory') {
      onSelectMemory(target.memoryId);
    } else {
      onSelectEmptyAnchor(target.anchor);
    }
  };

  const showEastBeaconTooltip = () => {
    clearHoverState();
    setTooltip({
      x: eastBeaconPos.x,
      y: eastBeaconPos.y,
      title: pickText(UI_COPY.eastGardenTitle, locale),
      subtitle: pickText(
        eastGardenUnlocked ? UI_COPY.eastGardenEnterLabel : UI_COPY.eastGardenExpansionBadge,
        locale,
      ),
    });
  };

  const updateStoneRingHover = (
    anchor: PlantAnchor,
    anchorPoint: { x: number; y: number },
    pointerCoords: { x: number; y: number } | null,
  ) => {
    const resolution = resolveStoneRingHover({
      anchor,
      anchorPoint,
      pointerCoords,
      hitBoxes: hitBoxesRef.current,
      memories,
      referenceDate,
      locale,
    });
    applyHoverResolution(resolution, pointerCoords ?? anchorPoint);
  };

  return (
    <div
      className={`garden-stage ${section === 'east' ? 'is-east-garden' : ''} ${isAnimationPaused ? 'is-paused' : ''}`}
      data-garden-section={section}
      ref={containerRef}
    >
      <canvas
        ref={canvasRef}
        className={`garden-canvas ${hoveredMemoryId || hoveredAnchorId || hoveredPlantableGround ? 'is-interactive' : ''}`}
        aria-label={pickText(UI_COPY.appTitle, locale)}
        onMouseMove={handleMouseMove}
        onMouseLeave={clearHoverState}
        onClick={handleClick}
      />

      {emptyAnchors.map((anchor) => {
        const pt = sceneMetrics.projectPoint(anchor.x, anchor.y);
        const anchorLabel = pickText({ en: anchor.labelEn, zh: anchor.labelCn }, locale);
        const plantHereLabel = pickText(UI_COPY.plantHere, locale);
        const handleStoneRingPointerHover = (event: React.MouseEvent<HTMLButtonElement>) =>
          updateStoneRingHover(anchor, pt, getCanvasCoordsFromButtonEvent(event));

        return (
          <button
            key={anchor.id}
            type="button"
            className={`stone-ring-btn ${hoveredAnchorId === anchor.id ? 'is-hovered' : ''}`}
            data-anchor-id={anchor.id}
            aria-label={`${anchorLabel} — ${plantHereLabel}`}
            style={{
              left: `${(pt.x / stageSize.width) * 100}%`,
              top: `${(pt.y / stageSize.height) * 100}%`,
            }}
            onMouseEnter={handleStoneRingPointerHover}
            onMouseMove={handleStoneRingPointerHover}
            onMouseLeave={clearHoverState}
            onFocus={() => updateStoneRingHover(anchor, pt, null)}
            onBlur={clearHoverState}
            onClick={(event) => handleStoneRingClick(event, anchor)}
          />
        );
      })}

      {section === 'west' && (
        <button
          type="button"
          className={`east-garden-beacon ${isGardenFull || eastGardenUnlocked ? 'is-ready' : ''}`}
          aria-label={pickText(
            eastGardenUnlocked ? UI_COPY.eastGardenEnterLabel : UI_COPY.eastGardenBeaconLabel,
            locale,
          )}
          style={{
            left: `${(eastBeaconPos.x / stageSize.width) * 100}%`,
            top: `${(eastBeaconPos.y / stageSize.height) * 100}%`,
          }}
          onMouseEnter={showEastBeaconTooltip}
          onMouseLeave={() => setTooltip(null)}
          onFocus={showEastBeaconTooltip}
          onBlur={() => setTooltip(null)}
          onClick={() => onOpenEastGarden?.()}
        >
          {eastGardenUnlocked ? '→' : '+'}
        </button>
      )}

      {tooltip && (
        <div
          className="garden-tooltip"
          style={{
            left: `${Math.min(Math.max(tooltip.x, 96), sizeRef.current.width - 96)}px`,
            top: `${Math.max(tooltip.y - 16, 48)}px`,
          }}
        >
          {tooltip.isAnniversary && (
            <span className="tooltip-badge">
              ✦ {pickText(UI_COPY.anniversaryBloom, locale)}
            </span>
          )}
          <strong className="tooltip-title">{tooltip.title}</strong>
          <span className="tooltip-subtitle">{tooltip.subtitle}</span>
        </div>
      )}
    </div>
  );
}
