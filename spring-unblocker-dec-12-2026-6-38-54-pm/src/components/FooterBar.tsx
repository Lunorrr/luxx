import type { EndpointHealthState } from '../utils/proxyEngine';

interface FooterBarProps {
  healthState: EndpointHealthState;
  modeLabel: string;
  aboutBlankEnabled: boolean;
  settingsEnabled: boolean;
  onOpenSettings: () => void;
  onOpenCloak: () => void;
  onOpenBookmarks: () => void;
}

export function FooterBar({
  healthState,
  modeLabel,
  aboutBlankEnabled,
  settingsEnabled,
  onOpenSettings,
  onOpenCloak,
  onOpenBookmarks,
}: FooterBarProps) {
  const dotClass =
    healthState === 'fast' || healthState === 'ready'
      ? 'bg-[#F4F4F6]'
      : healthState === 'slow'
        ? 'bg-amber-400'
        : healthState === 'testing'
          ? 'bg-[#A1A1AA] animate-pulse'
          : 'bg-[#52525B]';

  return (
    <footer className="relative z-20 flex flex-wrap items-center justify-between gap-4 px-5 py-3 md:px-8 border-t border-white/[0.07] bg-[#040406] text-xs text-[#686872]">
      {settingsEnabled ? (
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-2 hover:text-[#F4F4F6] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white/40 rounded"
        >
          <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
          <span className="font-mono-tabular text-[11px]">{modeLabel}</span>
        </button>
      ) : (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
          <span className="font-mono-tabular text-[11px]">{modeLabel}</span>
        </span>
      )}

      <div className="flex items-center gap-2.5">
        {aboutBlankEnabled && (
          <>
            <button
              type="button"
              onClick={onOpenCloak}
              className="hover:text-[#F4F4F6] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white/40 rounded"
            >
              about:blank
            </button>

            <span aria-hidden="true" className="text-white/15">
              •
            </span>
          </>
        )}

        <button
          type="button"
          onClick={onOpenBookmarks}
          className="hover:text-[#F4F4F6] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white/40 rounded"
        >
          Bookmarks
        </button>
      </div>
    </footer>
  );
}
