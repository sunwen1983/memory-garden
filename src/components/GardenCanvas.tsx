import { useEffect, useMemo, useRef, useState } from 'react';
import { findAnchor, growthStage, isAnniversaryBloom } from '../lib/garden';
import { STAGE_LABELS, UI_COPY, pickText } from '../lib/i18n';
import {
  hitTestEmptyAnchor,
  hitTestPlant,
  renderGardenScene,
  type PlantHitBox,
} from '../lib/plantRenderer';
import type { LocaleMode, Memory, PlantAnchor, Season } from '../types';

interface GardenCanvasProps {
  memories: readonly Memory[];
  season: Season;
  dusk: boolean;
  referenceDate: Date;
  locale: LocaleMode;
  selectedMemoryId: string | null;
  recentPlantedIds: ReadonlyMap<string, number>;
  recentWateredIds: ReadonlyMap<string, number>;
  onSelectMemory: (memoryId: string) => void;
  onSelectEmptyAnchor: (anchor: PlantAnchor) => void;
}

interface TooltipState {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  isAnniversary?: boolean;
}

export function GardenCanvas({
  memories,
  season,
  dusk,
  referenceDate,
  locale,
  selectedMemoryId,
  recentPlantedIds,
  recentWateredIds,
  onSelectMemory,
  onSelectEmptyAnchor,
}: GardenCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitBoxesRef = useRef<PlantHitBox[]>([]);
  const sizeRef = useRef({ width: 1080, height: 620 });

  const [hoveredMemoryId, setHoveredMemoryId] = useState<string | null>(null);
  const [hoveredAnchorId, setHoveredAnchorId] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const occupiedAnchorIds = useMemo(
    () => new Set(memories.map((m) => m.anchorId)),
    [memories],
  );

  // Keep latest render props in a ref so the RAF loop never restarts on hover/state churn
  const stateRef = useRef({
    memories,
    season,
    dusk,
    referenceDate,
    selectedMemoryId,
    hoveredMemoryId,
    hoveredAnchorId,
    recentPlantedIds,
    recentWateredIds,
  });
  stateRef.current = {
    memories,
    season,
    dusk,
    referenceDate,
    selectedMemoryId,
    hoveredMemoryId,
    hoveredAnchorId,
    recentPlantedIds,
    recentWateredIds,
  };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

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
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    let rafId = 0;
    const startMs = performance.now();

    const frame = (nowMs: number) => {
      const ctx = canvas.getContext('2d');
      if (ctx) {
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
          selectedMemoryId: s.selectedMemoryId,
          hoveredMemoryId: s.hoveredMemoryId,
          hoveredAnchorId: s.hoveredAnchorId,
          recentPlantedIds: s.recentPlantedIds,
          recentWateredIds: s.recentWateredIds,
          nowMs,
        });
        ctx.restore();
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const getPointerCoords = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  };

  const handleMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getPointerCoords(event);
    const hitMemoryId = hitTestPlant(x, y, hitBoxesRef.current);

    if (hitMemoryId) {
      const memory = memories.find((m) => m.id === hitMemoryId);
      setHoveredMemoryId(hitMemoryId);
      setHoveredAnchorId(null);
      if (memory) {
        const stage = growthStage(memory.plantedAt, memory.waterings.length, referenceDate);
        const anniversary = isAnniversaryBloom(memory, referenceDate);
        const anchor = findAnchor(memory.anchorId);
        const anchorLabel = anchor
          ? pickText({ en: anchor.labelEn, zh: anchor.labelCn }, locale)
          : '';
        setTooltip({
          x,
          y,
          title: pickText({ en: memory.titleEn, zh: memory.titleCn }, locale),
          subtitle: `${pickText(STAGE_LABELS[stage], locale)}${anchorLabel ? ` · ${anchorLabel}` : ''}`,
          isAnniversary: anniversary,
        });
      }
      return;
    }

    const { width, height } = sizeRef.current;
    const emptyAnchor = hitTestEmptyAnchor(x, y, width, height, occupiedAnchorIds);
    setHoveredMemoryId(null);
    if (emptyAnchor) {
      setHoveredAnchorId(emptyAnchor.id);
      setTooltip({
        x,
        y,
        title: pickText({ en: emptyAnchor.labelEn, zh: emptyAnchor.labelCn }, locale),
        subtitle: pickText(UI_COPY.plantMemory, locale),
      });
      return;
    }

    setHoveredAnchorId(null);
    setTooltip(null);
  };

  const handleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getPointerCoords(event);
    const hitMemoryId = hitTestPlant(x, y, hitBoxesRef.current);
    if (hitMemoryId) {
      onSelectMemory(hitMemoryId);
      return;
    }
    const { width, height } = sizeRef.current;
    const emptyAnchor = hitTestEmptyAnchor(x, y, width, height, occupiedAnchorIds);
    if (emptyAnchor) {
      onSelectEmptyAnchor(emptyAnchor);
    }
  };

  return (
    <div className="garden-stage" ref={containerRef}>
      <canvas
        ref={canvasRef}
        className={`garden-canvas ${hoveredMemoryId || hoveredAnchorId ? 'is-interactive' : ''}`}
        aria-label={pickText(UI_COPY.appTitle, locale)}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => {
          setHoveredMemoryId(null);
          setHoveredAnchorId(null);
          setTooltip(null);
        }}
        onClick={handleClick}
      />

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
