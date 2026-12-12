import React, { useState } from 'react';
import { ArrowRight, Clapperboard, Plus, Search } from 'lucide-react';
import { handleCardGlowLeave, handleCardGlowMove } from '../utils/cardGlow';
import type { QuickTile } from '../utils/portalLogic';
import { LuxLogoMark } from './LuxLogo';

interface HomeViewProps {
  tiles: QuickTile[];
  onSubmitSearch: (rawInput: string) => void;
  onLaunchTile: (tile: QuickTile) => void;
  onOpenNewTileModal: () => void;
}

function TileGlyph({ kind, label }: { kind: QuickTile['kind']; label: string }) {
  switch (kind) {
    case 'google':
      return <span className="text-lg font-semibold text-[#F4F4F6]">G</span>;
    case 'movies':
      return <Clapperboard className="w-5 h-5 text-[#F4F4F6]" />;
    case 'discord':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="text-[#F4F4F6]"
          aria-hidden="true"
        >
          <path d="M19.27 5.33C17.94 4.71 16.5 4.26 15 4a.09.09 0 0 0-.07.03c-.18.33-.39.76-.53 1.09a16.09 16.09 0 0 0-4.8 0c-.14-.34-.35-.76-.54-1.09-.01-.02-.04-.03-.07-.03-1.5.26-2.93.71-4.27 1.33-.01 0-.02.01-.03.02-2.72 4.07-3.47 8.03-3.1 11.95 0 .02.01.04.03.05 1.8 1.32 3.53 2.12 5.24 2.65.03.01.06 0 .07-.02.4-.55.76-1.13 1.07-1.74.02-.04 0-.08-.04-.09-.57-.22-1.11-.48-1.64-.78-.04-.02-.04-.08-.01-.11.11-.08.22-.17.33-.25.02-.02.05-.02.07-.01 3.44 1.57 7.15 1.57 10.55 0 .02-.01.05-.01.07.01.11.09.22.17.33.26.04.03.04.09-.01.11-.52.31-1.07.56-1.64.78-.04.01-.05.06-.04.09.32.61.68 1.19 1.07 1.74.03.02.06.03.09.02 1.72-.53 3.45-1.33 5.25-2.65.02-.01.03-.03.03-.05.44-4.53-.73-8.46-3.1-11.95-.01-.01-.02-.02-.04-.02zM8.52 14.91c-1.03 0-1.89-.95-1.89-2.12s.84-2.12 1.89-2.12c1.06 0 1.9.96 1.89 2.12 0 1.17-.84 2.12-1.89 2.12zm6.97 0c-1.03 0-1.89-.95-1.89-2.12s.84-2.12 1.89-2.12c1.06 0 1.9.96 1.89 2.12 0 1.17-.83 2.12-1.89 2.12z" />
        </svg>
      );
    case 'github':
      return (
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="text-[#F4F4F6]"
          aria-hidden="true"
        >
          <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.53 2.87 8.37 6.84 9.73.5.09.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.62.07-.62 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.35 1.12 2.92.85.09-.66.35-1.12.63-1.38-2.22-.26-4.55-1.14-4.55-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.31.1-2.73 0 0 .84-.28 2.75 1.05A9.38 9.38 0 0 1 12 6.84c.85 0 1.71.12 2.51.34 1.91-1.33 2.75-1.05 2.75-1.05.55 1.42.2 2.47.1 2.73.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.81 0 .27.18.59.69.49A10.26 10.26 0 0 0 22 12.26C22 6.58 17.52 2 12 2z" />
        </svg>
      );
    default:
      return (
        <span className="text-sm font-semibold text-[#F4F4F6]">
          {label.slice(0, 2).toUpperCase()}
        </span>
      );
  }
}

export function HomeView({
  tiles,
  onSubmitSearch,
  onLaunchTile,
  onOpenNewTileModal,
}: HomeViewProps) {
  const [query, setQuery] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    if (trimmed.toLowerCase() === 'lux://admin') {
      setQuery('');
    }
    onSubmitSearch(trimmed);
  };

  return (
    <section
      aria-label="Lux Unblocker Home"
      className="lux-enter flex flex-1 flex-col items-center justify-center px-5 py-12"
    >
      <div className="w-full max-w-[640px] flex flex-col items-center">
        {/* Minimalist Emblem + Wordmark */}
        <div className="flex items-center justify-center gap-4 mb-9">
          <div className="rounded-2xl p-1.5 shadow-[0_0_44px_-8px_rgba(255,255,255,0.22)]">
            <LuxLogoMark size={44} className="shrink-0" />
          </div>
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-[#F4F4F6]">
            Lux Unblocker
          </h1>
        </div>

        {/* Minimalist Obsidian Search Bar */}
        <form
          onSubmit={handleSubmit}
          className="lux-surface lux-search-glow w-full max-w-[580px] rounded-2xl pl-4 pr-2.5 py-2.5 flex items-center gap-3 mb-10"
        >
          <Search className="w-4 h-4 text-[#71717A] shrink-0" />

          <label htmlFor="hero-search-input" className="sr-only">
            Search the web or enter URL
          </label>
          <input
            id="hero-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the web or enter URL"
            className="w-full bg-transparent text-sm sm:text-[15px] text-[#F4F4F6] placeholder:text-[#71717A] focus:outline-none"
          />

          <button
            type="submit"
            aria-label="Submit search or URL"
            className="lux-btn-primary w-9 h-9 rounded-xl flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-white/50"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Monochrome Quick-Launch Tiles with Luminous Hover Glow */}
        <div className="flex flex-wrap items-start justify-center gap-5 sm:gap-7">
          {tiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              onClick={() => onLaunchTile(tile)}
              className="group flex flex-col items-center gap-2.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-white/50 rounded-2xl p-1"
            >
              <span
                onPointerMove={handleCardGlowMove}
                onPointerLeave={handleCardGlowLeave}
                className="lux-surface-interactive w-14 h-14 rounded-2xl flex items-center justify-center"
              >
                <span className="relative z-10 transition-transform duration-200 group-hover:scale-105">
                  <TileGlyph kind={tile.kind} label={tile.label} />
                </span>
              </span>
              <span className="text-xs font-medium text-[#71717A] group-hover:text-[#F4F4F6] transition-colors max-w-[76px] truncate">
                {tile.label}
              </span>
            </button>
          ))}

          <button
            type="button"
            onClick={onOpenNewTileModal}
            className="group flex flex-col items-center gap-2.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-white/50 rounded-2xl p-1"
          >
            <span
              onPointerMove={handleCardGlowMove}
              onPointerLeave={handleCardGlowLeave}
              className="lux-surface-interactive w-14 h-14 rounded-2xl flex items-center justify-center"
            >
              <Plus className="relative z-10 w-5 h-5 text-[#A1A1AA] group-hover:text-[#F4F4F6] transition-all duration-200 group-hover:scale-105" />
            </span>
            <span className="text-xs font-medium text-[#71717A] group-hover:text-[#F4F4F6] transition-colors">
              New
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
