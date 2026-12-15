import { useEffect, useMemo, useState } from 'react';
import { GardenCanvas } from './components/GardenCanvas';
import { MemoryDetailPanel } from './components/MemoryDetailPanel';
import { PlantMemoryModal } from './components/PlantMemoryModal';
import { SeasonScrubber } from './components/SeasonScrubber';
import { defaultDemoSeason, formatBilingualDate, seasonFromDate } from './lib/garden';
import { UI_COPY, pickText } from './lib/i18n';
import { backendConfigFromImportMeta } from './lib/backendConfig';
import { createGardenStores, type GardenStores } from './lib/storage';
import type { LocaleMode, Memory, NewMemoryInput, PlantAnchor, Season } from './types';

export const DEFAULT_LOCALE: LocaleMode = 'en';

function isLocalDusk(now: Date): boolean {
  const hour = now.getHours();
  return hour >= 18 || hour < 6;
}

export function App() {
  // Config-only swap: Amplify backend when deployed with backend config,
  // local-first demo garden otherwise (see src/lib/backendConfig.ts).
  const [stores, setStores] = useState<GardenStores>(() =>
    createGardenStores(backendConfigFromImportMeta()),
  );
  const { memoryStore, mediaStore, captionService } = stores;

  const today = useMemo(() => new Date(), []);
  const todaySeason = useMemo(() => seasonFromDate(today, 'north'), [today]);

  const [memories, setMemories] = useState<Memory[]>([]);
  const [season, setSeason] = useState<Season>(() => defaultDemoSeason());
  const [isToday, setIsToday] = useState(() => defaultDemoSeason() === todaySeason);
  const [dusk, setDusk] = useState<boolean>(() => isLocalDusk(today));
  const [locale, setLocale] = useState<LocaleMode>(DEFAULT_LOCALE);

  const [selectedMemoryId, setSelectedMemoryId] = useState<string | null>(null);
  const [plantModalOpen, setPlantModalOpen] = useState(false);
  const [preferredAnchor, setPreferredAnchor] = useState<PlantAnchor | null>(null);
  const [recentPlantedIds, setRecentPlantedIds] = useState<Map<string, number>>(() => new Map());
  const [recentWateredIds, setRecentWateredIds] = useState<Map<string, number>>(() => new Map());

  useEffect(() => {
    let cancelled = false;
    memoryStore
      .list()
      .then((loaded) => {
        if (!cancelled) setMemories(loaded);
      })
      .catch(() => {
        // Backend configured but Data API client not wired yet: fall back to
        // the local demo garden so the deployed site always shows a garden.
        // The stub itself still throws honestly; this is a UI-level fallback.
        if (!cancelled && stores.backendConfigured) {
          setStores(createGardenStores(null));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [memoryStore, stores.backendConfigured]);

  const occupiedAnchorIds = useMemo(
    () => new Set(memories.map((m) => m.anchorId)),
    [memories],
  );

  const selectedMemory = useMemo(
    () => memories.find((m) => m.id === selectedMemoryId) ?? null,
    [memories, selectedMemoryId],
  );

  const recordTimestamp = (
    setter: React.Dispatch<React.SetStateAction<Map<string, number>>>,
    memoryId: string,
  ) => {
    setter((prev) => {
      const next = new Map(prev);
      next.set(memoryId, performance.now());
      return next;
    });
  };

  const handlePlant = async (input: NewMemoryInput) => {
    const planted = await memoryStore.plant(input);
    setMemories((prev) => [...prev, planted]);
    recordTimestamp(setRecentPlantedIds, planted.id);
    setSelectedMemoryId(planted.id);
  };

  const handleWater = async (memoryId: string, note: string) => {
    const updated = await memoryStore.water(memoryId, { kind: 'note', body: note });
    setMemories((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    recordTimestamp(setRecentWateredIds, memoryId);
  };

  const handleResetDemo = async () => {
    if (!memoryStore.resetDemo) return;
    const reset = await memoryStore.resetDemo();
    setMemories(reset);
    setSelectedMemoryId(null);
  };

  const handleSelectSeason = (nextSeason: Season) => {
    setSeason(nextSeason);
    setIsToday(nextSeason === todaySeason);
  };

  const handleSelectToday = () => {
    setSeason(todaySeason);
    setIsToday(true);
    setDusk(isLocalDusk(new Date()));
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-block">
          <h1 className="brand-title">{pickText(UI_COPY.appTitle, locale)}</h1>
          <p className="brand-tagline">{pickText(UI_COPY.tagline, locale)}</p>
        </div>

        <div className="top-actions">
          <button
            type="button"
            className="primary-btn"
            onClick={() => {
              setPreferredAnchor(null);
              setPlantModalOpen(true);
            }}
          >
            + {pickText(UI_COPY.plantMemory, locale)}
          </button>

          <div className="locale-toggle" role="group" aria-label="Language toggle">
            {(
              [
                ['en', 'EN', 'English'],
                ['zh', '中文', 'Chinese'],
                ['bilingual', '双语', 'Bilingual'],
              ] as const
            ).map(([mode, label, title]) => (
              <button
                key={mode}
                type="button"
                className={`locale-btn ${locale === mode ? 'is-active' : ''}`}
                aria-pressed={locale === mode}
                title={title}
                onClick={() => setLocale(mode)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="garden-main">
        <GardenCanvas
          memories={memories}
          season={season}
          dusk={dusk}
          referenceDate={today}
          locale={locale}
          selectedMemoryId={selectedMemoryId}
          recentPlantedIds={recentPlantedIds}
          recentWateredIds={recentWateredIds}
          onSelectMemory={(id) => setSelectedMemoryId(id)}
          onSelectEmptyAnchor={(anchor) => {
            setPreferredAnchor(anchor);
            setPlantModalOpen(true);
          }}
        />

        <div className="scrubber-dock">
          <SeasonScrubber
            season={season}
            isToday={isToday}
            dusk={dusk}
            locale={locale}
            onSelectSeason={handleSelectSeason}
            onSelectToday={handleSelectToday}
            onToggleDusk={() => setDusk((prev) => !prev)}
          />
        </div>

        <div className="garden-date-chip">
          <span>{formatBilingualDate(today, locale)}</span>
          <span className="hint-separator">·</span>
          <span>{pickText(UI_COPY.tapHint, locale)}</span>
        </div>

        <MemoryDetailPanel
          memory={selectedMemory}
          referenceDate={today}
          locale={locale}
          mediaStore={mediaStore}
          onClose={() => setSelectedMemoryId(null)}
          onWater={handleWater}
        />
      </main>

      <footer className="demo-footer">
        <span>{pickText(UI_COPY.demoFooter, locale)}</span>
        <button type="button" className="footer-reset" onClick={handleResetDemo}>
          {pickText(UI_COPY.resetDemo, locale)}
        </button>
      </footer>

      <PlantMemoryModal
        open={plantModalOpen}
        initialAnchor={preferredAnchor}
        occupiedAnchorIds={occupiedAnchorIds}
        locale={locale}
        mediaStore={mediaStore}
        captionService={captionService}
        onClose={() => setPlantModalOpen(false)}
        onPlant={handlePlant}
      />
    </div>
  );
}
