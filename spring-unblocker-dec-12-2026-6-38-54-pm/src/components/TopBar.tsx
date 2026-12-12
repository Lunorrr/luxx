import { useRef } from 'react';
import { Gamepad2, LayoutGrid, Settings } from 'lucide-react';
import type { PortalTab } from '../utils/portalLogic';
import { LuxLogoMark } from './LuxLogo';

interface TopBarProps {
  activeTab: PortalTab;
  appsEnabled: boolean;
  gamesEnabled: boolean;
  settingsEnabled: boolean;
  onSelectTab: (tab: PortalTab) => void;
  onTriggerHiddenAdmin: () => void;
}

export function TopBar({
  activeTab,
  appsEnabled,
  gamesEnabled,
  settingsEnabled,
  onSelectTab,
  onTriggerHiddenAdmin,
}: TopBarProps) {
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);

  const handleVersionTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) {
      window.clearTimeout(tapTimerRef.current);
    }
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      onTriggerHiddenAdmin();
      return;
    }
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, 2000);
  };

  const navItems: Array<{
    id: 'apps' | 'games' | 'settings';
    label: string;
    icon: typeof LayoutGrid;
    visible: boolean;
  }> = [
    { id: 'apps', label: 'Apps', icon: LayoutGrid, visible: appsEnabled },
    { id: 'games', label: 'Games', icon: Gamepad2, visible: gamesEnabled },
    { id: 'settings', label: 'Settings', icon: Settings, visible: settingsEnabled },
  ];

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-5 py-3 md:px-8 border-b border-white/[0.08] bg-[#040406]/85 backdrop-blur-md">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          aria-label="Lux Unblocker Home"
          className="group flex items-center gap-2.5 text-left transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/40 rounded-lg cursor-pointer shrink-0"
        >
          <LuxLogoMark size={26} className="shrink-0" />
          <span className="text-base sm:text-[17px] font-semibold tracking-tight text-[#F4F4F6] whitespace-nowrap">
            Lux Unblocker
          </span>
        </button>

        <span
          onClick={handleVersionTap}
          className="hidden sm:inline-flex items-center rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-medium text-[#A1A1AA] bg-[#08090C] border border-white/[0.08] whitespace-nowrap shrink-0 select-none"
        >
          v5.1.1
        </span>
      </div>

      <nav aria-label="Primary Navigation" className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {navItems
          .filter((item) => item.visible)
          .map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id || (id === 'games' && activeTab === 'player');
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/40 ${
                  isActive
                    ? 'bg-[#12141c] text-[#F4F4F6] border border-white/[0.18] shadow-[0_0_18px_-6px_rgba(255,255,255,0.2)]'
                    : 'text-[#686872] hover:text-[#F4F4F6] hover:bg-[#0B0C10] border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
      </nav>
    </header>
  );
}
