import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminConsoleModal } from './components/AdminConsoleModal';
import { AnnouncementBanner } from './components/AnnouncementBanner';
import { AppsView } from './components/AppsView';
import { FooterBar } from './components/FooterBar';
import { GamePlayerView } from './components/GamePlayerView';
import { GamesView } from './components/GamesView';
import { HomeView } from './components/HomeView';
import { LockdownScreen } from './components/LockdownScreen';
import { AddTileModal, PortalInfoModal } from './components/PortalModals';
import {
  ProxyBrowserView,
  type BrowserTabItem,
} from './components/ProxyBrowserView';
import { SettingsView } from './components/SettingsView';
import { TopBar } from './components/TopBar';
import {
  readStoredAdminSiteConfig,
  saveStoredAdminSiteConfig,
  type AdminSiteConfig,
} from './utils/adminAuth';
import {
  GN_ZONES_URL,
  fetchAndMergeCommunityCatalog,
  filterVisibleCatalogGames,
  getBuiltInGamesCatalog,
  getPinnedCatalogGames,
  type CatalogGame,
} from './utils/gamesCatalog';
import {
  APPS_CATALOG,
  DEFAULT_SETTINGS,
  DEFAULT_TILES,
  TAB_CLOAK_TITLES,
  type AppItem,
  type PortalSettings,
  type PortalTab,
  type QuickTile,
} from './utils/portalLogic';
import {
  SEARCH_ENGINE_TEMPLATES,
  buildTargetUrl,
  initializeProxyTransport,
  isStaticGithubPagesHost,
  launchInAboutBlank,
  type TransportStatus,
} from './utils/proxyEngine';

const STORAGE_KEYS = {
  settings: 'lux_unblocker_settings_v1',
  tiles: 'lux_unblocker_tiles_v1',
  bookmarks: 'lux_unblocker_bookmarks_v1',
};

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) } as T;
  } catch {
    return fallback;
  }
}

function readStoredArray<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<PortalTab>('home');
  const [settings, setSettings] = useState<PortalSettings>(() =>
    readStored(STORAGE_KEYS.settings, DEFAULT_SETTINGS),
  );
  const [tiles, setTiles] = useState<QuickTile[]>(() =>
    readStoredArray(STORAGE_KEYS.tiles, DEFAULT_TILES),
  );
  const [bookmarkIds, setBookmarkIds] = useState<string[]>(() =>
    readStoredArray(STORAGE_KEYS.bookmarks, []),
  );
  const [gamesCatalog, setGamesCatalog] = useState<CatalogGame[]>(() =>
    getBuiltInGamesCatalog(),
  );
  const [adminConfig, setAdminConfig] = useState<AdminSiteConfig>(() =>
    readStoredAdminSiteConfig(),
  );
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);

  const [probing, setProbing] = useState(false);
  const [transportStatus, setTransportStatus] = useState<TransportStatus>(() => ({
    swRegistered: false,
    swControlling: false,
    transportReachable: false,
    builtinRelayOnline: !isStaticGithubPagesHost(),
    isStaticHost: isStaticGithubPagesHost(),
    healthState: 'testing',
    modeLabel: 'Testing...',
    endpoints: [],
  }));

  const [browserTabs, setBrowserTabs] = useState<BrowserTabItem[]>([]);
  const [activeBrowserTabId, setActiveBrowserTabId] = useState<string>('');
  const [activeGame, setActiveGame] = useState<CatalogGame | null>(null);

  const [addTileOpen, setAddTileOpen] = useState(false);
  const [infoModal, setInfoModal] = useState<{
    mode: 'cloak' | 'bookmarks';
    title: string;
  } | null>(null);

  // Silent background refresh of catalog & updated ports (never exposed in Settings UI)
  useEffect(() => {
    let active = true;
    fetchAndMergeCommunityCatalog(getBuiltInGamesCatalog(), GN_ZONES_URL).then((merged) => {
      if (active && merged.length > gamesCatalog.length) {
        setGamesCatalog(merged);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Hidden Admin Keyboard Trigger: Alt + Shift + A (or Ctrl + Shift + \)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const isAltShiftA =
        ev.altKey && ev.shiftKey && ev.key.toLowerCase() === 'a';
      const isCtrlShiftBackslash =
        (ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.key === '\\';
      if (isAltShiftA || isCtrlShiftBackslash) {
        ev.preventDefault();
        setAdminModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const runTransportProbe = useCallback(() => {
    setProbing(true);
    initializeProxyTransport(settings.wispUrl, settings.corsRelayUrl)
      .then((status) => {
        setTransportStatus(status);
      })
      .finally(() => {
        setProbing(false);
      });
  }, [settings.wispUrl, settings.corsRelayUrl]);

  useEffect(() => {
    runTransportProbe();
  }, [runTransportProbe]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
    document.title = TAB_CLOAK_TITLES[settings.tabCloak] || TAB_CLOAK_TITLES.default;
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.tiles, JSON.stringify(tiles));
    } catch {
      // ignore
    }
  }, [tiles]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(bookmarkIds));
    } catch {
      // ignore
    }
  }, [bookmarkIds]);

  const handleUpdateAdminConfig = useCallback((next: AdminSiteConfig) => {
    setAdminConfig(next);
    saveStoredAdminSiteConfig(next);
    setAnnouncementDismissed(false);
  }, []);

  // Redirect away from a tab if an operator disables it live
  useEffect(() => {
    if (activeTab === 'apps' && !adminConfig.features.appsEnabled) {
      setActiveTab('home');
    } else if (
      (activeTab === 'games' || activeTab === 'player') &&
      !adminConfig.features.gamesEnabled
    ) {
      setActiveTab('home');
    } else if (activeTab === 'settings' && !adminConfig.features.settingsEnabled) {
      setActiveTab('home');
    }
  }, [activeTab, adminConfig.features]);

  const handleResetUserData = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEYS.settings);
      localStorage.removeItem(STORAGE_KEYS.tiles);
      localStorage.removeItem(STORAGE_KEYS.bookmarks);
    } catch {
      // ignore
    }
    setSettings(DEFAULT_SETTINGS);
    setTiles(DEFAULT_TILES);
    setBookmarkIds([]);
    setBrowserTabs([]);
    setActiveBrowserTabId('');
    setActiveGame(null);
    setActiveTab('home');
  }, []);

  const navigateToTab = (nextTab: PortalTab) => {
    if (nextTab === activeTab) return;
    if (nextTab === 'apps' && !adminConfig.features.appsEnabled) return;
    if (
      (nextTab === 'games' || nextTab === 'player') &&
      !adminConfig.features.gamesEnabled
    ) {
      return;
    }
    if (nextTab === 'settings' && !adminConfig.features.settingsEnabled) return;

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
    setActiveTab(nextTab);
  };

  const openUrlInProxyBrowser = (targetUrl: string, title: string) => {
    const id = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newTab: BrowserTabItem = {
      id,
      title,
      targetUrl,
      history: [targetUrl],
      historyIndex: 0,
    };
    setBrowserTabs((prev) => [...prev, newTab]);
    setActiveBrowserTabId(id);
    navigateToTab('browser');
  };

  const handleSubmitHeroSearch = (rawInput: string) => {
    if (rawInput.trim().toLowerCase() === 'lux://admin') {
      setAdminModalOpen(true);
      return;
    }
    const resolved = buildTargetUrl(rawInput, settings.searchEngine);
    if (!resolved) return;
    openUrlInProxyBrowser(resolved.targetUrl, resolved.displayTitle);
  };

  const handleLaunchTile = (tile: QuickTile) => {
    openUrlInProxyBrowser(tile.url, tile.label);
  };

  const handleOpenApp = (app: AppItem) => {
    openUrlInProxyBrowser(app.url, app.title);
  };

  const handleAddNewBrowserTab = () => {
    const engineMeta = SEARCH_ENGINE_TEMPLATES[settings.searchEngine];
    openUrlInProxyBrowser(engineMeta.homeUrl, engineMeta.label);
  };

  const handleCloseBrowserTab = (tabId: string) => {
    setBrowserTabs((prev) => {
      const remaining = prev.filter((t) => t.id !== tabId);
      if (remaining.length === 0) {
        setActiveBrowserTabId('');
        navigateToTab('home');
      } else if (activeBrowserTabId === tabId) {
        setActiveBrowserTabId(remaining[remaining.length - 1].id);
      }
      return remaining;
    });
  };

  const handleNavigateBrowserTab = useCallback(
    (tabId: string, nextUrl: string, title?: string) => {
      if (nextUrl.trim().toLowerCase() === 'lux://admin') {
        setAdminModalOpen(true);
        return;
      }
      setBrowserTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== tabId) return tab;
          const slicedHistory = tab.history.slice(0, tab.historyIndex + 1);
          const nextHistory = [...slicedHistory, nextUrl];
          let derivedTitle = title;
          if (!derivedTitle) {
            try {
              derivedTitle = new URL(nextUrl).hostname;
            } catch {
              derivedTitle = nextUrl;
            }
          }
          return {
            ...tab,
            title: derivedTitle,
            targetUrl: nextUrl,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
          };
        }),
      );
    },
    [],
  );

  const handleBrowserHistoryStep = (tabId: string, delta: -1 | 1) => {
    setBrowserTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== tabId) return tab;
        const nextIdx = Math.max(
          0,
          Math.min(tab.history.length - 1, tab.historyIndex + delta),
        );
        const nextUrl = tab.history[nextIdx];
        let nextTitle = tab.title;
        try {
          nextTitle = new URL(nextUrl).hostname;
        } catch {
          nextTitle = nextUrl;
        }
        return {
          ...tab,
          targetUrl: nextUrl,
          title: nextTitle,
          historyIndex: nextIdx,
        };
      }),
    );
  };

  const handlePlayGame = (game: CatalogGame) => {
    setActiveGame(game);
    navigateToTab('player');
  };

  const handleAddTile = (label: string, url: string) => {
    const newTile: QuickTile = {
      id: `custom-${Date.now()}`,
      label,
      url,
      kind: 'custom',
    };
    setTiles((prev) => [...prev.slice(0, 6), newTile]);
  };

  const handleToggleBookmark = (game: CatalogGame) => {
    setBookmarkIds((prev) =>
      prev.includes(game.id) ? prev.filter((id) => id !== game.id) : [...prev, game.id],
    );
  };

  const visibleGames = useMemo(
    () => filterVisibleCatalogGames(gamesCatalog, adminConfig.disabledGameIds),
    [gamesCatalog, adminConfig.disabledGameIds],
  );

  const pinnedGames = useMemo(
    () => getPinnedCatalogGames(visibleGames, adminConfig.pinnedGameIds),
    [visibleGames, adminConfig.pinnedGameIds],
  );

  const bookmarkedGames = useMemo(
    () => visibleGames.filter((g) => bookmarkIds.includes(g.id)),
    [visibleGames, bookmarkIds],
  );

  if (adminConfig.lockdownEnabled) {
    return (
      <>
        <LockdownScreen
          title={adminConfig.lockdownTitle}
          message={adminConfig.lockdownMessage}
          onRequestAdminUnlock={() => setAdminModalOpen(true)}
        />
        {adminModalOpen && (
          <AdminConsoleModal
            config={adminConfig}
            games={gamesCatalog}
            onUpdateConfig={handleUpdateAdminConfig}
            onResetUserData={handleResetUserData}
            onClose={() => setAdminModalOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <div
      data-active-tab={activeTab}
      className="lux-ambient-canvas min-h-screen w-full flex flex-col justify-between bg-[#040406] text-[#F4F4F6] overflow-x-hidden"
    >
      <TopBar
        activeTab={activeTab}
        appsEnabled={adminConfig.features.appsEnabled}
        gamesEnabled={adminConfig.features.gamesEnabled}
        settingsEnabled={adminConfig.features.settingsEnabled}
        onSelectTab={navigateToTab}
        onTriggerHiddenAdmin={() => setAdminModalOpen(true)}
      />

      {adminConfig.announcement.enabled &&
        adminConfig.announcement.text.trim() &&
        !announcementDismissed && (
          <AnnouncementBanner
            text={adminConfig.announcement.text}
            tone={adminConfig.announcement.tone}
            dismissible={adminConfig.announcement.dismissible}
            onDismiss={() => setAnnouncementDismissed(true)}
          />
        )}

      <main className="flex-1 flex flex-col">
        {activeTab === 'home' && (
          <HomeView
            tiles={tiles}
            onSubmitSearch={handleSubmitHeroSearch}
            onLaunchTile={handleLaunchTile}
            onOpenNewTileModal={() => setAddTileOpen(true)}
          />
        )}

        {activeTab === 'games' && adminConfig.features.gamesEnabled && (
          <GamesView
            games={visibleGames}
            pinnedGames={pinnedGames}
            onPlayGame={handlePlayGame}
          />
        )}

        {activeTab === 'apps' && adminConfig.features.appsEnabled && (
          <AppsView apps={APPS_CATALOG} onOpenApp={handleOpenApp} />
        )}

        {activeTab === 'settings' && adminConfig.features.settingsEnabled && (
          <SettingsView
            settings={settings}
            transportStatus={transportStatus}
            probing={probing}
            onProbeTransport={runTransportProbe}
            onUpdateSettings={setSettings}
          />
        )}

        {activeTab === 'browser' && (
          <ProxyBrowserView
            tabs={browserTabs}
            activeTabId={activeBrowserTabId}
            proxyEngine={settings.proxyEngine}
            corsRelayUrl={settings.corsRelayUrl}
            customProxyUrl={settings.customProxyUrl}
            searchEngine={settings.searchEngine}
            tabCloak={settings.tabCloak}
            aboutBlankEnabled={adminConfig.features.aboutBlankEnabled}
            transportStatus={transportStatus}
            onSelectTab={setActiveBrowserTabId}
            onCloseTab={handleCloseBrowserTab}
            onAddNewTab={handleAddNewBrowserTab}
            onNavigateTab={handleNavigateBrowserTab}
            onHistoryStep={handleBrowserHistoryStep}
            onChangeEngine={(engine) =>
              setSettings((prev) => ({ ...prev, proxyEngine: engine }))
            }
            onConfigureCustomProxy={(proxyUrl) =>
              setSettings((prev) => ({
                ...prev,
                proxyEngine: 'custom',
                customProxyUrl: proxyUrl,
              }))
            }
            onChangeTabCloak={(tabCloak) =>
              setSettings((prev) => ({ ...prev, tabCloak }))
            }
            onOpenSettings={() => navigateToTab('settings')}
            onBackHome={() => navigateToTab('home')}
          />
        )}

        {activeTab === 'player' && activeGame && adminConfig.features.gamesEnabled && (
          <GamePlayerView
            game={activeGame}
            tabCloak={settings.tabCloak}
            corsRelayUrl={settings.corsRelayUrl}
            builtinRelayOnline={transportStatus.builtinRelayOnline}
            aboutBlankEnabled={adminConfig.features.aboutBlankEnabled}
            disableAds={adminConfig.features.disableAds}
            isBookmarked={bookmarkIds.includes(activeGame.id)}
            onChangeTabCloak={(tabCloak) =>
              setSettings((prev) => ({ ...prev, tabCloak }))
            }
            onToggleBookmark={handleToggleBookmark}
            onBackToGames={() => navigateToTab('games')}
          />
        )}
      </main>

      <FooterBar
        healthState={probing ? 'testing' : transportStatus.healthState}
        modeLabel={probing ? 'Testing...' : transportStatus.modeLabel}
        aboutBlankEnabled={adminConfig.features.aboutBlankEnabled}
        settingsEnabled={adminConfig.features.settingsEnabled}
        onOpenSettings={() => navigateToTab('settings')}
        onOpenCloak={() =>
          setInfoModal({
            mode: 'cloak',
            title: 'about:blank Cloak',
          })
        }
        onOpenBookmarks={() =>
          setInfoModal({
            mode: 'bookmarks',
            title: `Bookmarks (${bookmarkedGames.length})`,
          })
        }
      />

      {addTileOpen && (
        <AddTileModal onAdd={handleAddTile} onClose={() => setAddTileOpen(false)} />
      )}

      {infoModal && (
        <PortalInfoModal
          mode={infoModal.mode}
          title={infoModal.title}
          bookmarks={bookmarkedGames}
          onPlayBookmarked={(game) => {
            setInfoModal(null);
            handlePlayGame(game);
          }}
          onActivateCloak={() =>
            setSettings((prev) => ({ ...prev, tabCloak: 'drive' }))
          }
          onLaunchAboutBlankPortal={() =>
            launchInAboutBlank(
              window.location.href,
              TAB_CLOAK_TITLES.drive,
            )
          }
          onClose={() => setInfoModal(null)}
        />
      )}

      {adminModalOpen && (
        <AdminConsoleModal
          config={adminConfig}
          games={gamesCatalog}
          onUpdateConfig={handleUpdateAdminConfig}
          onResetUserData={handleResetUserData}
          onClose={() => setAdminModalOpen(false)}
        />
      )}
    </div>
  );
}
