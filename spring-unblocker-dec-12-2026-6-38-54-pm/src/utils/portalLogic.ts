import type { ProxyEngineType, SearchEngineType } from './proxyEngine';

export type PortalTab = 'home' | 'apps' | 'games' | 'settings' | 'browser' | 'player';

export type TabCloakPreset = 'default' | 'drive' | 'docs' | 'canvas';

export interface PortalSettings {
  tabCloak: TabCloakPreset;
  proxyEngine: ProxyEngineType;
  corsRelayUrl: string;
  wispUrl: string;
  customProxyUrl: string;
  searchEngine: SearchEngineType;
}

export interface QuickTile {
  id: string;
  label: string;
  url: string;
  kind: 'google' | 'movies' | 'discord' | 'github' | 'custom';
}

export interface AppItem {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  iconUrl: string;
  heavyApp?: boolean;
}

export const DEFAULT_SETTINGS: PortalSettings = {
  tabCloak: 'default',
  proxyEngine: 'cors-rewriter',
  corsRelayUrl: '/api/proxy?url={url}',
  wispUrl: 'wss://wisp.mercurywork.shop/',
  customProxyUrl: '',
  searchEngine: 'duckduckgo',
};

export const TAB_CLOAK_TITLES: Record<TabCloakPreset, string> = {
  default: 'Lux Unblocker',
  drive: 'My Drive - Google Drive',
  docs: 'Untitled document - Google Docs',
  canvas: 'Dashboard | Canvas',
};

export const DEFAULT_TILES: QuickTile[] = [
  {
    id: 'google',
    label: 'Google',
    url: 'https://www.google.com/?igu=1',
    kind: 'google',
  },
  {
    id: 'movies',
    label: 'Movies',
    url: 'https://tubitv.com/',
    kind: 'movies',
  },
  {
    id: 'discord',
    label: 'Discord',
    url: 'https://discord.com/app',
    kind: 'discord',
  },
  {
    id: 'github',
    label: 'GitHub',
    url: 'https://github.com',
    kind: 'github',
  },
];

export const APPS_CATALOG: AppItem[] = [
  {
    id: 'app-duckduckgo',
    title: 'DuckDuckGo',
    subtitle: 'Private Web Search',
    url: 'https://html.duckduckgo.com/html/',
    iconUrl: 'https://duckduckgo.com/favicon.ico',
  },
  {
    id: 'app-wikipedia',
    title: 'Wikipedia',
    subtitle: 'Open Encyclopedia',
    url: 'https://en.wikipedia.org',
    iconUrl: 'https://en.wikipedia.org/favicon.ico',
  },
  {
    id: 'app-github',
    title: 'GitHub',
    subtitle: 'Code & Repositories',
    url: 'https://github.com',
    iconUrl: 'https://github.com/favicon.ico',
  },
  {
    id: 'app-discord',
    title: 'Discord',
    subtitle: 'Direct / Live Proxy App',
    url: 'https://discord.com/app',
    iconUrl: 'https://discord.com/assets/f9bb9c4af2b9c32a2c5ee0014661546d.png',
    heavyApp: true,
  },
  {
    id: 'app-youtube',
    title: 'YouTube',
    subtitle: 'Direct / Live Proxy App',
    url: 'https://www.youtube.com',
    iconUrl: 'https://www.youtube.com/favicon.ico',
    heavyApp: true,
  },
  {
    id: 'app-photopea',
    title: 'Photopea',
    subtitle: 'Layered Image Studio',
    url: 'https://www.photopea.com',
    iconUrl: 'https://www.photopea.com/promo/icon512.png',
  },
  {
    id: 'app-spotify',
    title: 'Spotify',
    subtitle: 'Direct / Live Proxy App',
    url: 'https://open.spotify.com',
    iconUrl: 'https://open.spotify.com/favicon.ico',
    heavyApp: true,
  },
  {
    id: 'app-geforce',
    title: 'GeForce Now',
    subtitle: 'Direct / Live Proxy App',
    url: 'https://play.geforcenow.com',
    iconUrl: 'https://play.geforcenow.com/favicon.ico',
    heavyApp: true,
  },
];

export function filterApps(apps: AppItem[], query: string): AppItem[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return apps;
  return apps.filter(
    (a) =>
      a.title.toLowerCase().includes(trimmed) ||
      a.subtitle.toLowerCase().includes(trimmed),
  );
}
