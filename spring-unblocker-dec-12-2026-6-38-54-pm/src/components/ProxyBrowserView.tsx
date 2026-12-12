import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  EyeOff,
  Globe,
  Plus,
  RefreshCw,
  RotateCw,
  Settings,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { TAB_CLOAK_TITLES, type TabCloakPreset } from '../utils/portalLogic';
import {
  CLOUDFLARE_WORKER_PROXY_SCRIPT,
  DEFAULT_RELAY_TIMEOUT_MS,
  buildTargetUrl,
  classifyTargetLaunchability,
  fetchProxiedPageHtml,
  formatHealthStateLabel,
  launchHtmlInAboutBlank,
  launchInAboutBlank,
  normalizeProxyPrefixUrl,
  resolveCustomProxyUrl,
  routeThroughProxyEngine,
  type EndpointHealthState,
  type ProxyEngineType,
  type RelayAttemptDiagnostic,
  type SearchEngineType,
  type TransportStatus,
} from '../utils/proxyEngine';

export interface BrowserTabItem {
  id: string;
  title: string;
  targetUrl: string;
  history: string[];
  historyIndex: number;
}

interface ProxyBrowserViewProps {
  tabs: BrowserTabItem[];
  activeTabId: string;
  proxyEngine: ProxyEngineType;
  corsRelayUrl: string;
  customProxyUrl: string;
  searchEngine: SearchEngineType;
  tabCloak: TabCloakPreset;
  aboutBlankEnabled: boolean;
  transportStatus: TransportStatus;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onAddNewTab: () => void;
  onNavigateTab: (tabId: string, nextUrl: string, title?: string) => void;
  onHistoryStep: (tabId: string, delta: -1 | 1) => void;
  onChangeEngine: (engine: ProxyEngineType) => void;
  onConfigureCustomProxy: (proxyUrl: string) => void;
  onChangeTabCloak: (cloak: TabCloakPreset) => void;
  onOpenSettings: () => void;
  onBackHome: () => void;
}

const FRAME_LOAD_WATCHDOG_MS = 3200;

export function ProxyBrowserView({
  tabs,
  activeTabId,
  proxyEngine,
  corsRelayUrl,
  customProxyUrl,
  searchEngine,
  tabCloak,
  aboutBlankEnabled,
  transportStatus,
  onSelectTab,
  onCloseTab,
  onAddNewTab,
  onNavigateTab,
  onHistoryStep,
  onChangeEngine,
  onConfigureCustomProxy,
  onChangeTabCloak,
  onOpenSettings,
  onBackHome,
}: ProxyBrowserViewProps) {
  const currentTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const blobUrlRef = useRef<string>('');

  const [omnibox, setOmnibox] = useState(currentTab?.targetUrl ?? '');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [forceRelayForHeavyApp, setForceRelayForHeavyApp] = useState(false);
  const [inlineProxyInput, setInlineProxyInput] = useState(customProxyUrl);
  const [inlineProxyError, setInlineProxyError] = useState('');
  const [showWorkerGuide, setShowWorkerGuide] = useState(false);
  const [copiedWorker, setCopiedWorker] = useState(false);

  const [loading, setLoading] = useState(true);
  const [rewrittenHtml, setRewrittenHtml] = useState('');
  const [blobFrameUrl, setBlobFrameUrl] = useState('');
  const [routeLabel, setRouteLabel] = useState<string>('Ready');
  const [routeHealth, setRouteHealth] = useState<EndpointHealthState>('testing');
  const [relayError, setRelayError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<RelayAttemptDiagnostic[]>([]);
  const [frameTimedOut, setFrameTimedOut] = useState(false);
  const [cloakNotice, setCloakNotice] = useState<string | null>(null);

  const revokeBlob = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = '';
    }
  }, []);

  useEffect(() => {
    if (currentTab) {
      setOmnibox(currentTab.targetUrl);
      setForceRelayForHeavyApp(false);
    }
  }, [currentTab?.id, currentTab?.targetUrl]);

  useEffect(() => {
    setInlineProxyInput(customProxyUrl);
  }, [customProxyUrl]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (
        !data ||
        data.type !== 'lux-proxy-navigate' ||
        typeof data.url !== 'string' ||
        !/^https?:\/\//i.test(data.url) ||
        !currentTab
      ) {
        return;
      }
      onNavigateTab(currentTab.id, data.url);
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [currentTab, onNavigateTab]);

  const heavyAdvisory = currentTab
    ? classifyTargetLaunchability(currentTab.targetUrl)
    : null;

  const hasCustomInteractiveProxy = Boolean(
    customProxyUrl.trim() && normalizeProxyPrefixUrl(customProxyUrl),
  );

  const hasLiveInteractiveProxy =
    (proxyEngine === 'custom' && hasCustomInteractiveProxy) ||
    ((proxyEngine === 'scramjet' || proxyEngine === 'ultraviolet') &&
      transportStatus.swControlling &&
      transportStatus.transportReachable);

  const showDirectLaunchAdvisory = Boolean(
    heavyAdvisory && !hasLiveInteractiveProxy && !forceRelayForHeavyApp,
  );

  const directRoute = currentTab
    ? routeThroughProxyEngine(currentTab.targetUrl, {
        engine: proxyEngine,
        customProxyUrl,
        swActive: transportStatus.swControlling,
        builtinBackendOnline: transportStatus.builtinRelayOnline,
      })
    : { frameUrl: '', routedMode: proxyEngine, usesServiceWorker: false, useRelayFailover: true };

  useEffect(() => {
    if (!currentTab) return;

    if (showDirectLaunchAdvisory) {
      revokeBlob();
      setBlobFrameUrl('');
      setRewrittenHtml('');
      setRelayError(null);
      setAttempts([]);
      setFrameTimedOut(false);
      setLoading(false);
      setRouteHealth('needs-backend');
      setRouteLabel('Proxy Host Required');
      return;
    }

    if (!directRoute.useRelayFailover) {
      revokeBlob();
      setBlobFrameUrl('');
      setRewrittenHtml('');
      setRelayError(null);
      setAttempts([]);
      setFrameTimedOut(false);
      setLoading(true);

      if (proxyEngine === 'custom' && !directRoute.frameUrl) {
        setRelayError('No valid Custom Proxy / Worker URL configured.');
        setRouteHealth('needs-backend');
        setRouteLabel('Needs Proxy URL');
        setLoading(false);
        return;
      }

      setRouteHealth('ready');
      setRouteLabel(
        directRoute.usesServiceWorker
          ? `${proxyEngine === 'scramjet' ? 'Scramjet' : 'Ultraviolet'} · Ready`
          : 'Custom Proxy · Ready',
      );
      return;
    }

    let cancelled = false;

    async function loadViaRelayFailover() {
      setLoading(true);
      setRelayError(null);
      setFrameTimedOut(false);
      setAttempts([]);
      setRouteHealth('testing');
      setRouteLabel('Testing relays...');
      revokeBlob();
      setBlobFrameUrl('');
      setRewrittenHtml('');

      const result = await fetchProxiedPageHtml(
        currentTab.targetUrl,
        corsRelayUrl,
        DEFAULT_RELAY_TIMEOUT_MS,
        { includeBuiltinBackend: transportStatus.builtinRelayOnline },
      );
      if (cancelled) return;

      setAttempts(result.attempts);

      if (!result.ok) {
        setRelayError(result.error ?? 'Relays timed out or blocked this site.');
        setRouteHealth('needs-backend');
        setRouteLabel('Blocked / Needs Backend');
        setLoading(false);
        return;
      }

      const blob = new Blob([result.html], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      blobUrlRef.current = url;
      setRewrittenHtml(result.html);
      setBlobFrameUrl(url);
      setRouteHealth(result.speedState);
      setRouteLabel(
        `${formatHealthStateLabel(result.speedState)} · ${result.via} (${result.latencyMs}ms)`,
      );
      setLoading(false);
    }

    loadViaRelayFailover();

    return () => {
      cancelled = true;
      revokeBlob();
    };
  }, [
    currentTab?.id,
    currentTab?.targetUrl,
    proxyEngine,
    corsRelayUrl,
    customProxyUrl,
    transportStatus.builtinRelayOnline,
    directRoute.useRelayFailover,
    directRoute.usesServiceWorker,
    directRoute.frameUrl,
    showDirectLaunchAdvisory,
    reloadNonce,
    revokeBlob,
  ]);

  useEffect(() => {
    if (directRoute.useRelayFailover || showDirectLaunchAdvisory || !loading || relayError) return;
    const timer = setTimeout(() => {
      setFrameTimedOut(true);
      setLoading(false);
      setRouteHealth('needs-backend');
      setRouteLabel('Blocked / Timed Out');
    }, FRAME_LOAD_WATCHDOG_MS);
    return () => clearTimeout(timer);
  }, [
    directRoute.useRelayFailover,
    showDirectLaunchAdvisory,
    loading,
    relayError,
    currentTab?.targetUrl,
    reloadNonce,
  ]);

  if (!currentTab) return null;

  const activeIframeSrc = directRoute.useRelayFailover
    ? blobFrameUrl
    : directRoute.frameUrl;

  const proxiedExternalLaunchUrl = hasCustomInteractiveProxy
    ? resolveCustomProxyUrl(currentTab.targetUrl, customProxyUrl)
    : directRoute.frameUrl || '';

  const handleSubmitOmnibox = (e: React.FormEvent) => {
    e.preventDefault();
    const resolved = buildTargetUrl(omnibox, searchEngine);
    if (!resolved) return;
    onNavigateTab(currentTab.id, resolved.targetUrl, resolved.displayTitle);
  };

  const handleOpenAboutBlank = () => {
    const title = TAB_CLOAK_TITLES[tabCloak] ?? 'My Drive - Google Drive';
    if (heavyAdvisory && !rewrittenHtml && !proxiedExternalLaunchUrl) {
      setCloakNotice(
        'Connect a Proxy Host or Worker first — unproxied about:blank is blocked by school networks.',
      );
      setTimeout(() => setCloakNotice(null), 4500);
      return;
    }

    const ok = rewrittenHtml
      ? launchHtmlInAboutBlank(rewrittenHtml, title)
      : launchInAboutBlank(proxiedExternalLaunchUrl || currentTab.targetUrl, title);

    if (!ok) {
      setCloakNotice('Popup blocked by browser — allow popups for about:blank.');
      setTimeout(() => setCloakNotice(null), 4000);
    }
  };

  const handleConnectInlineProxy = (e: React.FormEvent) => {
    e.preventDefault();
    setInlineProxyError('');
    const normalized = normalizeProxyPrefixUrl(inlineProxyInput);
    if (!normalized) {
      setInlineProxyError('Enter a valid https:// proxy host or Cloudflare Worker URL.');
      return;
    }
    onConfigureCustomProxy(inlineProxyInput.trim());
    setReloadNonce((n) => n + 1);
  };

  const handleCopyWorkerScript = async () => {
    try {
      await navigator.clipboard.writeText(CLOUDFLARE_WORKER_PROXY_SCRIPT);
      setCopiedWorker(true);
      setTimeout(() => setCopiedWorker(false), 2200);
    } catch {
      setCopiedWorker(false);
    }
  };

  return (
    <section
      aria-label="Lux Proxy Browser"
      className="lux-enter flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-3 flex flex-col"
    >
      <div className="lux-card rounded-2xl flex flex-col flex-1 min-h-[76vh] overflow-hidden">
        {/* Browser Tabs + Live Connection Status */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/[0.08] bg-[#08090C] overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 min-w-0">
            {tabs.map((tab) => {
              const isActive = tab.id === currentTab.id;
              return (
                <div
                  key={tab.id}
                  className={`flex items-center gap-1.5 rounded-xl pl-2.5 pr-1 py-1 text-xs max-w-[200px] shrink-0 border transition-colors ${
                    isActive
                      ? 'bg-[#12141c] border-white/[0.16] text-[#F4F4F6]'
                      : 'bg-transparent border-transparent text-[#686872] hover:text-[#F4F4F6] hover:bg-white/[0.04]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTab(tab.id)}
                    className="flex items-center gap-1.5 min-w-0 truncate cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">{tab.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCloseTab(tab.id)}
                    aria-label={`Close ${tab.title}`}
                    className="w-5 h-5 rounded-md flex items-center justify-center hover:bg-white/10 cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={onAddNewTab}
              aria-label="New browser tab"
              className="lux-btn-ghost w-7 h-7 rounded-xl flex items-center justify-center cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 bg-[#040406] border border-white/[0.08] font-mono-tabular text-[11px] text-[#A1A1AA]">
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  routeHealth === 'fast' || routeHealth === 'ready'
                    ? 'bg-[#F4F4F6]'
                    : routeHealth === 'slow'
                      ? 'bg-amber-400'
                      : routeHealth === 'testing'
                        ? 'bg-[#A1A1AA] animate-pulse'
                        : 'bg-[#52525B]'
                }`}
              />
              <span>{routeLabel}</span>
            </span>

            <button
              type="button"
              onClick={onBackHome}
              className="lux-btn-ghost rounded-xl px-3 py-1 text-xs font-medium cursor-pointer shrink-0"
            >
              Exit Browser
            </button>
          </div>
        </div>

        {/* Navigation + Omnibox + Instant Cloak Toolbar */}
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-white/[0.08] bg-[#040406]">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={currentTab.historyIndex <= 0}
              onClick={() => onHistoryStep(currentTab.id, -1)}
              aria-label="Back"
              className="lux-btn-ghost w-8 h-8 rounded-xl flex items-center justify-center disabled:opacity-30 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={currentTab.historyIndex >= currentTab.history.length - 1}
              onClick={() => onHistoryStep(currentTab.id, 1)}
              aria-label="Forward"
              className="lux-btn-ghost w-8 h-8 rounded-xl flex items-center justify-center disabled:opacity-30 cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              aria-label="Reload page"
              className="lux-btn-ghost w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer"
            >
              <RotateCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <form
            onSubmit={handleSubmitOmnibox}
            className="lux-card lux-search-glow flex-1 min-w-[200px] rounded-xl px-3 py-1.5 flex items-center gap-2"
          >
            <label htmlFor="proxy-omnibox-input" className="sr-only">
              Proxy address bar
            </label>
            <input
              id="proxy-omnibox-input"
              type="text"
              value={omnibox}
              onChange={(e) => setOmnibox(e.target.value)}
              placeholder="Search the web or enter URL"
              className="w-full bg-transparent text-xs sm:text-[13px] font-mono-tabular text-[#F4F4F6] placeholder:text-[#686872] focus:outline-none"
            />
            <button
              type="submit"
              className="lux-btn-primary rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer shrink-0"
            >
              Go
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <select
              aria-label="Active Proxy Engine"
              value={proxyEngine}
              onChange={(e) => onChangeEngine(e.target.value as ProxyEngineType)}
              className="lux-btn-ghost rounded-xl px-2.5 py-1.5 text-xs font-medium bg-[#08090C] focus:outline-none cursor-pointer"
            >
              <option value="cors-rewriter">Auto Relay</option>
              <option value="scramjet">Scramjet</option>
              <option value="ultraviolet">Ultraviolet</option>
              <option value="custom">Custom Proxy</option>
            </select>

            <select
              aria-label="Tab Cloak Preset"
              value={tabCloak}
              onChange={(e) => onChangeTabCloak(e.target.value as TabCloakPreset)}
              className="lux-btn-ghost rounded-xl px-2.5 py-1.5 text-xs font-medium bg-[#08090C] focus:outline-none cursor-pointer"
            >
              <option value="default">Cloak: Lux</option>
              <option value="drive">Cloak: Drive</option>
              <option value="docs">Cloak: Docs</option>
              <option value="canvas">Cloak: Canvas</option>
            </select>

            {aboutBlankEnabled && (
              <button
                type="button"
                onClick={handleOpenAboutBlank}
                className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">about:blank</span>
              </button>
            )}

            <a
              href={proxiedExternalLaunchUrl || currentTab.targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="lux-btn-primary inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {proxiedExternalLaunchUrl ? 'Proxied Tab' : 'New Tab'}
              </span>
            </a>
          </div>
        </div>

        {/* Sleek 2px Progress Bar */}
        <div className="h-[2px] w-full bg-white/[0.03] overflow-hidden shrink-0">
          <div
            className={`h-full bg-[#F4F4F6] transition-all duration-200 ${
              loading ? 'w-3/4 opacity-90' : 'w-full opacity-0'
            }`}
          />
        </div>

        {cloakNotice && (
          <div className="px-4 py-2 border-b border-white/[0.08] bg-[#08090C]">
            <p role="status" className="text-xs text-[#A1A1AA]">
              {cloakNotice}
            </p>
          </div>
        )}

        {/* Sandboxed Proxy Viewport or School-Safe Heavy-App Proxy Connector */}
        <div className="relative flex-1 min-h-[480px] bg-[#040406]">
          {showDirectLaunchAdvisory && heavyAdvisory ? (
            <div className="flex flex-col items-center justify-center p-5 sm:p-8 min-h-[480px]">
              <div className="lux-card w-full max-w-[580px] rounded-2xl p-6 flex flex-col gap-5">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#040406] border border-white/[0.1] flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-5 h-5 text-[#F4F4F6]" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <h3 className="text-base font-semibold text-[#F4F4F6]">
                      {heavyAdvisory.appName} needs a live Proxy Host or Worker
                    </h3>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">
                      Static GitHub Pages sites cannot proxy {heavyAdvisory.appName} WebSockets alone, and opening a direct New Tab or unproxied <code className="font-mono-tabular text-[#F4F4F6]">about:blank</code> still connects to {heavyAdvisory.appName} directly (which school filters block).
                    </p>
                  </div>
                </div>

                {/* Inline Connect Live Proxy / Cloudflare Worker */}
                <form
                  onSubmit={handleConnectInlineProxy}
                  className="rounded-xl p-4 bg-[#040406] border border-white/[0.08] flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="inline-proxy-connect"
                      className="text-xs font-medium text-[#F4F4F6]"
                    >
                      Connect a Proxy Host or Private Cloudflare Worker
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowWorkerGuide((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A1A1AA] hover:text-white cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{showWorkerGuide ? 'Hide 60s Worker Setup' : 'Get Free 60s Worker Code'}</span>
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="inline-proxy-connect"
                      type="text"
                      value={inlineProxyInput}
                      onChange={(e) => {
                        setInlineProxyInput(e.target.value);
                        setInlineProxyError('');
                      }}
                      placeholder="https://my-lux-proxy.yourname.workers.dev"
                      className="flex-1 rounded-xl px-3.5 py-2.5 bg-[#08090C] border border-white/[0.08] text-xs font-mono-tabular text-[#F4F4F6] placeholder:text-[#686872] focus:outline-none focus:border-white/25"
                    />
                    <button
                      type="submit"
                      className="lux-btn-primary rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Save &amp; Launch Proxied
                    </button>
                  </div>

                  {inlineProxyError && (
                    <p role="alert" className="text-xs text-red-400">
                      {inlineProxyError}
                    </p>
                  )}

                  {showWorkerGuide && (
                    <div className="mt-1 pt-3 border-t border-white/[0.07] flex flex-col gap-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] text-[#A1A1AA]">
                          1. Open <span className="text-[#F4F4F6]">dash.cloudflare.com</span> &rarr; Workers &rarr; Create &rarr; Paste this code &rarr; Deploy &rarr; Paste your <span className="font-mono-tabular text-[#F4F4F6]">*.workers.dev</span> URL above.
                        </p>
                        <button
                          type="button"
                          onClick={handleCopyWorkerScript}
                          className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium cursor-pointer shrink-0"
                        >
                          {copiedWorker ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy Worker</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="max-h-36 overflow-auto rounded-lg p-2.5 bg-[#08090C] border border-white/[0.07] text-[10px] font-mono-tabular text-[#A1A1AA] leading-relaxed">
                        {CLOUDFLARE_WORKER_PROXY_SCRIPT}
                      </pre>
                    </div>
                  )}
                </form>

                {/* Secondary Options */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setForceRelayForHeavyApp(true)}
                      className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Attempt Static Relay</span>
                    </button>

                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>Proxy Settings</span>
                    </button>
                  </div>

                  <a
                    href={currentTab.targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-[#686872] hover:text-[#A1A1AA] transition-colors"
                  >
                    Direct unproxied tab (off-campus only)
                  </a>
                </div>
              </div>
            </div>
          ) : relayError || frameTimedOut ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-4">
              <AlertCircle className="w-7 h-7 text-[#A1A1AA]" />
              <div className="flex flex-col gap-1 max-w-lg">
                <p className="text-sm font-semibold text-[#F4F4F6]">
                  {frameTimedOut
                    ? `Transport timed out loading ${currentTab.title}`
                    : `Unable to frame ${currentTab.title} via static relay`}
                </p>
                <p className="text-xs text-[#686872] font-mono-tabular">
                  {relayError ||
                    'Configured endpoint did not respond within 3.2 seconds.'}
                </p>
              </div>

              {attempts.length > 0 && (
                <div className="lux-card rounded-xl p-3 w-full max-w-md text-left flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#A1A1AA]">
                    Endpoint Failover Log
                  </span>
                  {attempts.map((a, idx) => (
                    <div
                      key={`${a.label}-${idx}`}
                      className="flex items-center justify-between text-[11px] font-mono-tabular text-[#686872]"
                    >
                      <span className="truncate">{a.label}</span>
                      <span className="shrink-0 ml-2">
                        {a.reason || (a.status ? `HTTP ${a.status}` : 'Failed')} ({a.latencyMs}ms)
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2">
                {aboutBlankEnabled && (rewrittenHtml || proxiedExternalLaunchUrl) && (
                  <button
                    type="button"
                    onClick={handleOpenAboutBlank}
                    className="lux-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Open Proxied about:blank</span>
                  </button>
                )}
                {proxyEngine !== 'cors-rewriter' && (
                  <button
                    type="button"
                    onClick={() => onChangeEngine('cors-rewriter')}
                    className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Failover to Auto Relay</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Configure Proxy</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="lux-btn-ghost rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
                >
                  Retry
                </button>
              </div>
            </div>
          ) : activeIframeSrc ? (
            <iframe
              key={`${currentTab.id}-${activeIframeSrc}-${reloadNonce}`}
              src={activeIframeSrc}
              title={currentTab.title}
              onLoad={() => setLoading(false)}
              sandbox="allow-scripts allow-forms allow-popups allow-modals allow-same-origin"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full border-0 block bg-white"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-xs font-mono-tabular text-[#686872]">
                Routing {currentTab.title}...
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
