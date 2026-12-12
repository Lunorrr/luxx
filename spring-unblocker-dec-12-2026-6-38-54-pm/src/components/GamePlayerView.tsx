import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  Check,
  ExternalLink,
  EyeOff,
  Flag,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCw,
} from 'lucide-react';
import {
  fetchGameHtmlWithFailover,
  prepareGameHtmlForBlob,
  type CatalogGame,
} from '../utils/gamesCatalog';
import { TAB_CLOAK_TITLES, type TabCloakPreset } from '../utils/portalLogic';
import {
  fetchProxiedPageHtml,
  launchHtmlInAboutBlank,
  launchInAboutBlank,
} from '../utils/proxyEngine';
import { GameIcon } from './GameIcon';

interface GamePlayerViewProps {
  game: CatalogGame;
  tabCloak: TabCloakPreset;
  corsRelayUrl: string;
  builtinRelayOnline: boolean;
  aboutBlankEnabled: boolean;
  disableAds: boolean;
  isBookmarked: boolean;
  onChangeTabCloak: (cloak: TabCloakPreset) => void;
  onToggleBookmark: (game: CatalogGame) => void;
  onBackToGames: () => void;
}

const FRAME_TIMEOUT_MS = 4500;

export function GamePlayerView({
  game,
  tabCloak,
  corsRelayUrl,
  builtinRelayOnline,
  aboutBlankEnabled,
  disableAds,
  isBookmarked,
  onChangeTabCloak,
  onToggleBookmark,
  onBackToGames,
}: GamePlayerViewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const blobUrlRef = useRef<string>('');

  const [reloadNonce, setReloadNonce] = useState(0);
  const [forceRelay, setForceRelay] = useState(false);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(25);
  const [sourceInfo, setSourceInfo] = useState<string>('');
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [frameTimedOut, setFrameTimedOut] = useState(false);
  const [preparedHtml, setPreparedHtml] = useState<string>('');
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const [cloakNotice, setCloakNotice] = useState<string | null>(null);

  const revokeCurrentBlob = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = '';
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadGame() {
      setLoading(true);
      setProgress(24);
      setFetchError(null);
      setFrameTimedOut(false);
      setSourceInfo('');
      revokeCurrentBlob();
      setBlobUrl('');
      setPreparedHtml('');

      if (forceRelay) {
        setProgress(52);
        const relayRes = await fetchProxiedPageHtml(game.rawHtmlUrl, corsRelayUrl, 2800, {
          includeBuiltinBackend: builtinRelayOnline,
        });
        if (cancelled) return;

        if (!relayRes.ok) {
          setFetchError(relayRes.error || 'Proxy relay could not fetch game.');
          setLoading(false);
          return;
        }

        const prepared = prepareGameHtmlForBlob(
          relayRes.html,
          game.assetBaseUrl,
          disableAds,
        );
        const blob = new Blob([prepared], { type: 'text/html' });
        const nextUrl = URL.createObjectURL(blob);
        blobUrlRef.current = nextUrl;
        setPreparedHtml(prepared);
        setBlobUrl(nextUrl);
        setSourceInfo(`${relayRes.via} · ${relayRes.latencyMs}ms`);
        setProgress(88);
        return;
      }

      setProgress(48);
      const res = await fetchGameHtmlWithFailover(
        game,
        corsRelayUrl,
        2800,
        disableAds,
        { includeBuiltinBackend: builtinRelayOnline },
      );
      if (cancelled) return;

      if (!res.ok) {
        setFetchError(res.error || 'Unable to fetch game source.');
        setLoading(false);
        return;
      }

      const blob = new Blob([res.html], { type: 'text/html' });
      const nextUrl = URL.createObjectURL(blob);
      blobUrlRef.current = nextUrl;
      setPreparedHtml(res.html);
      setBlobUrl(nextUrl);
      setSourceInfo(`${res.via} · ${res.latencyMs}ms`);
      setProgress(88);
    }

    loadGame();

    return () => {
      cancelled = true;
      revokeCurrentBlob();
    };
  }, [
    game.id,
    game.rawHtmlUrl,
    game.assetBaseUrl,
    corsRelayUrl,
    builtinRelayOnline,
    disableAds,
    forceRelay,
    reloadNonce,
    revokeCurrentBlob,
  ]);

  // 4.5s iframe readiness watchdog: prevents endless "Loading..." spinners
  useEffect(() => {
    if (!blobUrl || !loading || fetchError) return;
    const timer = setTimeout(() => {
      setFrameTimedOut(true);
      setLoading(false);
    }, FRAME_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [blobUrl, loading, fetchError]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  };

  const handleOpenAboutBlank = () => {
    const title = TAB_CLOAK_TITLES[tabCloak] ?? 'My Drive - Google Drive';
    const ok = preparedHtml
      ? launchHtmlInAboutBlank(preparedHtml, title)
      : launchInAboutBlank(game.rawHtmlUrl, title);

    if (!ok) {
      setCloakNotice('Popup blocked by browser — allow popups for about:blank cloaking.');
      setTimeout(() => setCloakNotice(null), 4000);
    }
  };

  const handlePopOutTab = () => {
    if (blobUrl) {
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
    } else {
      window.open(game.rawHtmlUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <section
      aria-label={`Playing ${game.title}`}
      className="lux-enter flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 md:px-8 py-3.5 flex flex-col"
    >
      <div
        ref={stageRef}
        className="lux-surface rounded-xl flex flex-col flex-1 min-h-[76vh] overflow-hidden"
      >
        {/* Top Bar: Back, Thumbnail, Title, Category, Source Status, Tab Cloak, Bookmark */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 border-b border-white/[0.06] bg-[#090A0D]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToGames}
              aria-label="Back to Games"
              className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Games</span>
            </button>

            <GameIcon
              title={game.title}
              src={game.coverUrl}
              aspectSquare
              className="w-8 h-8 rounded-md border border-white/[0.08] shrink-0"
            />

            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6] truncate">
                {game.title}
              </h1>
              <span className="hidden sm:inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium text-[#A1A1AA] bg-[#040406] border border-white/[0.06] shrink-0">
                {game.category}
              </span>
              {sourceInfo && (
                <span className="hidden md:inline-flex items-center rounded-md px-2 py-0.5 font-mono-tabular text-[10px] text-[#686872] bg-[#040406] border border-white/[0.06] shrink-0">
                  {sourceInfo}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              aria-label="Tab Cloak Preset"
              value={tabCloak}
              onChange={(e) => onChangeTabCloak(e.target.value as TabCloakPreset)}
              className="lux-btn-ghost rounded-lg px-2.5 py-1.5 text-xs font-medium bg-[#040406] focus:outline-none cursor-pointer"
            >
              <option value="default">Cloak: Lux</option>
              <option value="drive">Cloak: Drive</option>
              <option value="docs">Cloak: Docs</option>
              <option value="canvas">Cloak: Canvas</option>
            </select>

            <button
              type="button"
              onClick={() => onToggleBookmark(game)}
              aria-pressed={isBookmarked}
              className={`lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer shrink-0 ${
                isBookmarked ? 'border-white/25 text-white' : ''
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-white' : ''}`} />
              <span>{isBookmarked ? 'Bookmarked' : 'Bookmark'}</span>
            </button>
          </div>
        </div>

        {/* Sleek 2px Progress Bar */}
        <div className="h-[2px] w-full bg-white/[0.03] overflow-hidden shrink-0">
          <div
            style={{ width: `${loading ? progress : 100}%` }}
            className={`h-full bg-[#F4F4F6] transition-all duration-200 ${
              loading ? 'opacity-90' : 'opacity-0'
            }`}
          />
        </div>

        {/* Full-Bleed Responsive Blob/srcdoc Game Viewport */}
        <div className="relative flex-1 min-h-[480px] bg-[#040406]">
          {fetchError ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-3">
              <AlertCircle className="w-7 h-7 text-[#A1A1AA]" />
              <p className="text-sm font-semibold text-[#F4F4F6]">
                Could not load {game.title}
              </p>
              <p className="text-xs text-[#686872] max-w-md font-mono-tabular">
                {fetchError}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => {
                    setForceRelay(true);
                    setReloadNonce((n) => n + 1);
                  }}
                  className="lux-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Load via Proxy Relay</span>
                </button>
                {aboutBlankEnabled && (
                  <button
                    type="button"
                    onClick={handleOpenAboutBlank}
                    className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Open in about:blank</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePopOutTab}
                  className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Pop Out Tab</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForceRelay(false);
                    setReloadNonce((n) => n + 1);
                  }}
                  className="lux-btn-ghost rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
                >
                  Retry Direct
                </button>
              </div>
            </div>
          ) : (
            <>
              {blobUrl ? (
                <iframe
                  key={`${game.id}-${blobUrl}-${reloadNonce}`}
                  src={blobUrl}
                  title={game.title}
                  onLoad={() => {
                    setProgress(100);
                    setLoading(false);
                    setFrameTimedOut(false);
                  }}
                  allow="fullscreen; autoplay; gamepad"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full border-0 block bg-[#040406]"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-xs font-mono-tabular text-[#686872]">
                    Fetching {game.title} via mirror relay...
                  </span>
                </div>
              )}

              {frameTimedOut && (
                <div className="absolute bottom-4 left-4 right-4 z-10 lux-surface rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AlertCircle className="w-4 h-4 text-[#A1A1AA] shrink-0" />
                    <p className="text-xs text-[#A1A1AA]">
                      {game.title} is taking longer than {FRAME_TIMEOUT_MS / 1000}s to initialize inside this frame.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setForceRelay(true);
                        setReloadNonce((n) => n + 1);
                      }}
                      className="lux-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      Proxy Relay
                    </button>
                    {aboutBlankEnabled && (
                      <button
                        type="button"
                        onClick={handleOpenAboutBlank}
                        className="lux-btn-ghost rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
                      >
                        about:blank
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handlePopOutTab}
                      className="lux-btn-ghost rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      Pop Out
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {cloakNotice && (
          <div className="px-4 py-2 border-t border-white/[0.06] bg-[#090A0D]">
            <p role="status" className="text-xs text-[#A1A1AA]">
              {cloakNotice}
            </p>
          </div>
        )}

        {/* Bottom Hairline Toolbar: Open in about:blank, Pop Out Tab, Reload, Fullscreen, Report */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 border-t border-white/[0.06] bg-[#090A0D]">
          <div className="flex flex-wrap items-center gap-2">
            {aboutBlankEnabled && (
              <button
                type="button"
                onClick={handleOpenAboutBlank}
                className="lux-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>Open in about:blank</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePopOutTab}
              className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Pop Out Tab</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <RotateCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Reload</span>
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setReportOpen((v) => !v);
                setReportSent(false);
              }}
              className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Report Issue</span>
            </button>
          </div>
        </div>

        {reportOpen && (
          <div className="px-4 py-3 border-t border-white/[0.06] bg-[#040406] flex flex-wrap items-center justify-between gap-3 text-xs">
            {reportSent ? (
              <div className="flex items-center gap-2 text-[#F4F4F6]">
                <Check className="w-4 h-4" />
                <span>Report logged for {game.title}. Try Proxy Relay or Open in about:blank.</span>
              </div>
            ) : (
              <>
                <span className="text-[#A1A1AA]">
                  Is {game.title} failing to load assets or framing?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReportSent(true)}
                    className="lux-btn-primary rounded-lg px-3 py-1.5 font-semibold cursor-pointer"
                  >
                    Submit Report
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="lux-btn-ghost rounded-lg px-3 py-1.5 font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
