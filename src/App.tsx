import { useEffect, useMemo, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { EastGardenModal } from './components/EastGardenModal';
import {
  FirstVisitHint,
  dismissFirstVisitHint,
  isFirstVisitHintDismissed,
} from './components/FirstVisitHint';
import { GardenCanvas } from './components/GardenCanvas';
import { MemoryDetailPanel } from './components/MemoryDetailPanel';
import { PlantMemoryModal } from './components/PlantMemoryModal';
import { SeasonScrubber } from './components/SeasonScrubber';
import {
  createAmplifyAuthService,
  type AuthService,
  type AuthUser,
} from './lib/auth';
import { backendConfigFromImportMeta, type BackendConfig } from './lib/backendConfig';
import {
  GARDEN_ANCHORS,
  defaultDemoSeason,
  formatBilingualDate,
  seasonFromDate,
} from './lib/garden';
import { UI_COPY, pickText } from './lib/i18n';
import {
  AmplifyMemoryStore,
  LocalCaptionService,
  LocalMediaStore,
  LocalMemoryStore,
  asAmplifyDataClient,
  createAmplifyBackendClient,
  type MemoryStore,
  type StorageLike,
} from './lib/storage';
import type { LocaleMode, Memory, NewMemoryInput, PlantAnchor, Season } from './types';

export const DEFAULT_LOCALE: LocaleMode = 'en';

export interface AppProps {
  backendConfig?: BackendConfig | null;
  initialUser?: AuthUser | null;
  authService?: AuthService | null;
  hintStorage?: StorageLike | null;
}

export async function plantMemoryAndDismissHint(
  store: MemoryStore,
  input: NewMemoryInput,
  hintStorage?: StorageLike | null,
): Promise<Memory> {
  const planted = await store.plant(input);
  dismissFirstVisitHint(hintStorage);
  return planted;
}

export async function restoreSessionUser(authService: AuthService): Promise<AuthUser | null> {
  try {
    return await authService.getUser();
  } catch {
    return null;
  }
}

export async function loadGardenMemories(
  primaryStore: MemoryStore,
  fallbackStore: MemoryStore,
  isCloud: boolean,
): Promise<{ memories: Memory[]; usedFallback: boolean }> {
  try {
    const memories = await primaryStore.list();
    return { memories, usedFallback: false };
  } catch {
    if (!isCloud) {
      return { memories: [], usedFallback: false };
    }
    const memories = await fallbackStore.list();
    return { memories, usedFallback: true };
  }
}

function isLocalDusk(now: Date): boolean {
  const hour = now.getHours();
  return hour >= 18 || hour < 6;
}

export function App({
  backendConfig: injectedBackendConfig,
  initialUser = null,
  authService: injectedAuthService,
  hintStorage,
}: AppProps) {
  const backendConfig = useMemo(
    () => (injectedBackendConfig === undefined ? backendConfigFromImportMeta() : injectedBackendConfig),
    [injectedBackendConfig],
  );

  // Single shared BackendClient so auth session JWT automatically authorizes Data API calls.
  const backendRuntime = useMemo(() => {
    if (!backendConfig) return null;
    if (injectedAuthService !== undefined) {
      return {
        authService: injectedAuthService,
        createCloudMemoryStore: () => new AmplifyMemoryStore(backendConfig),
      };
    }
    try {
      const client = createAmplifyBackendClient(backendConfig);
      return {
        authService: createAmplifyAuthService(client),
        createCloudMemoryStore: () =>
          new AmplifyMemoryStore(backendConfig, asAmplifyDataClient(client)),
      };
    } catch {
      return null;
    }
  }, [backendConfig, injectedAuthService]);

  const authService = backendRuntime?.authService ?? null;
  const localMemoryStore = useMemo(() => new LocalMemoryStore(), []);
  const mediaStore = useMemo(() => new LocalMediaStore(), []);
  const captionService = useMemo(() => new LocalCaptionService(), []);

  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [cloudFallback, setCloudFallback] = useState(false);

  const cloudMemoryStore = useMemo(() => {
    if (!backendRuntime || !user) return null;
    return backendRuntime.createCloudMemoryStore();
  }, [backendRuntime, user?.id]);

  const isUsingCloud = Boolean(cloudMemoryStore && !cloudFallback);
  const activeMemoryStore: MemoryStore = isUsingCloud ? cloudMemoryStore! : localMemoryStore;

  const today = useMemo(() => new Date(), []);
  const todaySeason = useMemo(() => seasonFromDate(today, 'north'), [today]);

  const [memories, setMemories] = useState<Memory[]>([]);
  const [season, setSeason] = useState<Season>(() => defaultDemoSeason());
  const [isToday, setIsToday] = useState(() => defaultDemoSeason() === todaySeason);
  const [dusk, setDusk] = useState<boolean>(() => isLocalDusk(today));
  const [locale, setLocale] = useState<LocaleMode>(DEFAULT_LOCALE);

  const [selectedMemoryId, setSelectedMemoryId] = useState<string | null>(null);
  const [plantModalOpen, setPlantModalOpen] = useState(false);
  const [eastGardenOpen, setEastGardenOpen] = useState(false);
  const [preferredAnchor, setPreferredAnchor] = useState<PlantAnchor | null>(null);
  const [showFirstVisitHint, setShowFirstVisitHint] = useState(
    () => !isFirstVisitHintDismissed(hintStorage),
  );
  const [recentPlantedIds, setRecentPlantedIds] = useState<Map<string, number>>(() => new Map());
  const [recentWateredIds, setRecentWateredIds] = useState<Map<string, number>>(() => new Map());

  // Restore session on mount and stay in sync with SDK auth-state changes.
  useEffect(() => {
    if (!authService) return;
    let cancelled = false;

    restoreSessionUser(authService).then((restored) => {
      if (cancelled || !restored) return;
      setUser((prev) =>
        prev && prev.id === restored.id && prev.email === restored.email ? prev : restored,
      );
    });

    const unsubscribe = authService.onAuthStateChange((nextUser) => {
      if (cancelled) return;
      setUser((prev) =>
        prev?.id === nextUser?.id && prev?.email === nextUser?.email ? prev : nextUser,
      );
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authService]);

  // Load memories whenever the active store (demo vs signed-in cloud garden) changes.
  useEffect(() => {
    let cancelled = false;
    const targetStore = cloudMemoryStore ?? localMemoryStore;
    const targetIsCloud = Boolean(cloudMemoryStore);

    setMemories([]);
    setSelectedMemoryId(null);
    if (targetIsCloud) {
      setCloudFallback(false);
    }

    loadGardenMemories(targetStore, localMemoryStore, targetIsCloud).then(
      ({ memories: loaded, usedFallback }) => {
        if (cancelled) return;
        setMemories(loaded);
        if (usedFallback) {
          setUser(null);
          setCloudFallback(true);
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [cloudMemoryStore, localMemoryStore]);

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

  const handleDismissFirstVisitHint = () => {
    dismissFirstVisitHint(hintStorage);
    setShowFirstVisitHint(false);
  };

  const handlePlant = async (input: NewMemoryInput) => {
    const planted = await plantMemoryAndDismissHint(activeMemoryStore, input, hintStorage);
    setShowFirstVisitHint(false);
    setMemories((prev) => [...prev, planted]);
    recordTimestamp(setRecentPlantedIds, planted.id);
    setSelectedMemoryId(planted.id);
  };

  const handleWater = async (memoryId: string, note: string) => {
    const updated = await activeMemoryStore.water(memoryId, { kind: 'note', body: note });
    setMemories((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    recordTimestamp(setRecentWateredIds, memoryId);
  };

  const handleResetDemo = async () => {
    if (!activeMemoryStore.resetDemo) return;
    const reset = await activeMemoryStore.resetDemo();
    setMemories(reset);
    setSelectedMemoryId(null);
  };

  const handleSignOut = async () => {
    if (!authService || signingOut) return;
    setSigningOut(true);
    try {
      await authService.signOut();
    } catch {
      // Return to the demo garden even if the remote session was already expired.
    } finally {
      setUser(null);
      setCloudFallback(false);
      setSelectedMemoryId(null);
      setSigningOut(false);
    }
  };

  const handleAuthenticated = (nextUser: AuthUser) => {
    setCloudFallback(false);
    setSelectedMemoryId(null);
    setUser(nextUser);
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

  const showEmptyCloudHint = isUsingCloud && memories.length === 0;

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

          {authService && (
            <div className="auth-controls">
              {user ? (
                <>
                  <span className="auth-user-email" title={user.email}>
                    {user.email}
                  </span>
                  <button
                    type="button"
                    className="secondary-btn auth-btn"
                    disabled={signingOut}
                    onClick={handleSignOut}
                  >
                    {pickText(UI_COPY.signOut, locale)}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="secondary-btn auth-btn"
                  onClick={() => setAuthModalOpen(true)}
                >
                  {pickText(UI_COPY.signIn, locale)}
                </button>
              )}
            </div>
          )}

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
          onOpenEastGarden={() => setEastGardenOpen(true)}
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

        <FirstVisitHint
          open={
            showFirstVisitHint &&
            !selectedMemory &&
            !plantModalOpen &&
            !eastGardenOpen &&
            !authModalOpen
          }
          locale={locale}
          onDismiss={handleDismissFirstVisitHint}
        />

        <div className="garden-date-chip">
          <span>{formatBilingualDate(today, locale)}</span>
          <span className="hint-separator">·</span>
          <span>
            {showEmptyCloudHint
              ? pickText(UI_COPY.emptyGardenHint, locale)
              : pickText(UI_COPY.tapHint, locale)}
          </span>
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
        <span>
          {isUsingCloud
            ? pickText(UI_COPY.cloudGardenFooter, locale)
            : cloudFallback
              ? pickText(UI_COPY.cloudLoadFallback, locale)
              : pickText(UI_COPY.demoFooter, locale)}
        </span>
        {!isUsingCloud && activeMemoryStore.resetDemo && (
          <button type="button" className="footer-reset" onClick={handleResetDemo}>
            {pickText(UI_COPY.resetDemo, locale)}
          </button>
        )}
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

      <EastGardenModal
        open={eastGardenOpen}
        plantedCount={occupiedAnchorIds.size}
        totalSpots={GARDEN_ANCHORS.length}
        locale={locale}
        onClose={() => setEastGardenOpen(false)}
      />

      {authService && (
        <AuthModal
          open={authModalOpen}
          locale={locale}
          authService={authService}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleAuthenticated}
        />
      )}
    </div>
  );
}
