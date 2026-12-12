import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  EyeOff,
  KeyRound,
  Lock,
  Megaphone,
  Pin,
  RotateCcw,
  Search,
  Shield,
  Sliders,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  DEFAULT_ADMIN_SITE_CONFIG,
  clearAdminSession,
  clearStoredVault,
  computeNextLockoutState,
  createAdminSession,
  createAdminVaultRecord,
  getRemainingLockoutSeconds,
  readActiveAdminSession,
  readLockoutState,
  readStoredVault,
  saveLockoutState,
  saveStoredVault,
  verifyPasscodeAgainstVault,
  type AdminLockoutState,
  type AdminSessionState,
  type AdminSiteConfig,
  type AnnouncementTone,
} from '../utils/adminAuth';
import type { CatalogGame } from '../utils/gamesCatalog';

interface AdminConsoleModalProps {
  config: AdminSiteConfig;
  games: CatalogGame[];
  onUpdateConfig: (next: AdminSiteConfig) => void;
  onResetUserData: () => void;
  onClose: () => void;
}

const TONE_OPTIONS: Array<{ value: AnnouncementTone; label: string }> = [
  { value: 'neutral', label: 'Neutral' },
  { value: 'silver', label: 'Silver' },
  { value: 'amber', label: 'Amber' },
  { value: 'alert', label: 'Alert' },
];

export function AdminConsoleModal({
  config,
  games,
  onUpdateConfig,
  onResetUserData,
  onClose,
}: AdminConsoleModalProps) {
  const [vault, setVault] = useState(() => readStoredVault());
  const [session, setSession] = useState<AdminSessionState | null>(() =>
    readActiveAdminSession(),
  );
  const [lockout, setLockout] = useState<AdminLockoutState>(() => readLockoutState());
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Passcode gate inputs
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // Admin Console state
  const [gameQuery, setGameQuery] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [rotateStatus, setRotateStatus] = useState<string | null>(null);
  const [confirmResetSite, setConfirmResetSite] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (session && session.expiresAt <= now) {
        clearAdminSession();
        setSession(null);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [session]);

  const remainingLockoutSec = getRemainingLockoutSeconds(lockout, nowMs);
  const remainingSessionSec = session
    ? Math.max(0, Math.ceil((session.expiresAt - nowMs) / 1000))
    : 0;

  const formatDuration = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return mins > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${secs}s`;
  };

  const handleInitializeVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (passcode.trim().length < 8) {
      setAuthError('Use at least 8 characters for the vault passcode.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }

    setSubmittingAuth(true);
    try {
      const nextVault = await createAdminVaultRecord(passcode);
      saveStoredVault(nextVault);
      saveLockoutState({ failedAttempts: 0, lockedUntil: 0 });
      setVault(nextVault);
      setLockout({ failedAttempts: 0, lockedUntil: 0 });
      setSession(createAdminSession());
      setPasscode('');
      setConfirmPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to initialize vault.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vault) return;
    if (remainingLockoutSec > 0) {
      setAuthError(`Locked out for ${formatDuration(remainingLockoutSec)}.`);
      return;
    }

    setAuthError('');
    setSubmittingAuth(true);
    try {
      const valid = await verifyPasscodeAgainstVault(passcode, vault);
      if (!valid) {
        const nextLockout = computeNextLockoutState(lockout, Date.now());
        saveLockoutState(nextLockout);
        setLockout(nextLockout);
        const waitSec = getRemainingLockoutSeconds(nextLockout, Date.now());
        setAuthError(
          waitSec > 0
            ? `Invalid passcode. Cooldown active for ${formatDuration(waitSec)}.`
            : `Invalid passcode (${nextLockout.failedAttempts} failed attempt${
                nextLockout.failedAttempts === 1 ? '' : 's'
              }).`,
        );
        setPasscode('');
        return;
      }

      const resetLockout = { failedAttempts: 0, lockedUntil: 0 };
      saveLockoutState(resetLockout);
      setLockout(resetLockout);
      setSession(createAdminSession());
      setPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLockNow = () => {
    clearAdminSession();
    setSession(null);
    setPasscode('');
    setAuthError('');
  };

  const handleRotatePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setRotateStatus(null);
    if (newPasscode.trim().length < 8) {
      setRotateStatus('New passcode must be at least 8 characters.');
      return;
    }
    try {
      const updatedVault = await createAdminVaultRecord(newPasscode);
      saveStoredVault(updatedVault);
      setVault(updatedVault);
      setNewPasscode('');
      setRotateStatus('Vault passcode updated (PBKDF2-SHA256).');
    } catch (err) {
      setRotateStatus(err instanceof Error ? err.message : 'Failed to update passcode.');
    }
  };

  const filteredGames = useMemo(() => {
    const q = gameQuery.trim().toLowerCase();
    const list = q
      ? games.filter(
          (g) =>
            g.title.toLowerCase().includes(q) ||
            g.category.toLowerCase().includes(q),
        )
      : games.filter(
          (g) =>
            config.pinnedGameIds.includes(g.id) ||
            config.disabledGameIds.includes(g.id),
        );

    const fallbackList =
      list.length > 0 ? list : games.slice(0, 12);
    return fallbackList.slice(0, 18);
  }, [games, gameQuery, config.pinnedGameIds, config.disabledGameIds]);

  const togglePinnedGame = (id: string) => {
    const exists = config.pinnedGameIds.includes(id);
    const nextPinned = exists
      ? config.pinnedGameIds.filter((x) => x !== id)
      : [id, ...config.pinnedGameIds];
    onUpdateConfig({ ...config, pinnedGameIds: nextPinned });
  };

  const toggleDisabledGame = (id: string) => {
    const exists = config.disabledGameIds.includes(id);
    const nextDisabled = exists
      ? config.disabledGameIds.filter((x) => x !== id)
      : [...config.disabledGameIds, id];
    onUpdateConfig({ ...config, disabledGameIds: nextDisabled });
  };

  const toggleFeature = (key: keyof AdminSiteConfig['features']) => {
    onUpdateConfig({
      ...config,
      features: {
        ...config.features,
        [key]: !config.features[key],
      },
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Operator Admin Console"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm overflow-y-auto"
    >
      {!session ? (
        <form
          onSubmit={vault ? handleUnlockVault : handleInitializeVault}
          className="lux-card w-full max-w-[420px] rounded-xl p-6 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#040406] border border-white/[0.08] flex items-center justify-center">
                <Shield className="w-4 h-4 text-[#F4F4F6]" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#F4F4F6]">
                  {vault ? 'Unlock Operator Vault' : 'Initialize Operator Vault'}
                </h2>
                <p className="text-[11px] font-mono-tabular text-[#686872]">
                  PBKDF2-SHA256 · 150k rounds
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin modal"
              className="lux-btn-ghost w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {!vault && (
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              No operator passcode is stored yet. Set an 8+ character passcode to seal this vault using a salted Web Crypto PBKDF2 digest.
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="admin-passcode-input" className="text-xs font-medium text-[#A1A1AA]">
              {vault ? 'Operator Passcode' : 'New Passcode (min 8 chars)'}
            </label>
            <input
              id="admin-passcode-input"
              type="password"
              autoFocus
              disabled={remainingLockoutSec > 0 || submittingAuth}
              value={passcode}
              onChange={(e) => {
                setPasscode(e.target.value);
                setAuthError('');
              }}
              placeholder="Enter passcode..."
              className="rounded-lg px-3.5 py-2.5 bg-[#040406] border border-white/[0.08] text-sm font-mono-tabular text-[#F4F4F6] placeholder:text-[#686872] focus:outline-none focus:border-white/25 disabled:opacity-50"
            />
          </div>

          {!vault && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-passcode-confirm" className="text-xs font-medium text-[#A1A1AA]">
                Confirm Passcode
              </label>
              <input
                id="admin-passcode-confirm"
                type="password"
                disabled={submittingAuth}
                value={confirmPasscode}
                onChange={(e) => {
                  setConfirmPasscode(e.target.value);
                  setAuthError('');
                }}
                placeholder="Confirm passcode..."
                className="rounded-lg px-3.5 py-2.5 bg-[#040406] border border-white/[0.08] text-sm font-mono-tabular text-[#F4F4F6] placeholder:text-[#686872] focus:outline-none focus:border-white/25"
              />
            </div>
          )}

          {remainingLockoutSec > 0 && (
            <div className="rounded-lg px-3 py-2 bg-red-950/30 border border-red-500/25 text-xs font-mono-tabular text-red-200 flex items-center justify-between">
              <span>Cooldown active</span>
              <span>{formatDuration(remainingLockoutSec)}</span>
            </div>
          )}

          {authError && (
            <p role="alert" className="text-xs text-red-400">
              {authError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="lux-btn-ghost rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={remainingLockoutSec > 0 || submittingAuth}
              className="lux-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                {submittingAuth
                  ? 'Deriving key...'
                  : vault
                    ? 'Unlock Vault'
                    : 'Create & Unlock'}
              </span>
            </button>
          </div>
        </form>
      ) : (
        <div className="lux-card w-full max-w-[780px] max-h-[88vh] rounded-xl flex flex-col overflow-hidden">
          {/* Console Header */}
          <div className="px-5 py-3.5 border-b border-white/[0.07] bg-[#040406] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-[#F4F4F6]" />
              <h2 className="text-sm font-semibold text-[#F4F4F6]">
                Operator Control Console
              </h2>
              <span className="font-mono-tabular text-[11px] text-[#686872]">
                Auto-locks in {formatDuration(remainingSessionSec)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLockNow}
                className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock Vault</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close console"
                className="lux-btn-ghost w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="p-5 overflow-y-auto flex flex-col gap-5">
            {/* 1. Site Lockdown / Maintenance Mode */}
            <div className="rounded-xl p-4 bg-[#040406] border border-white/[0.07] flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#A1A1AA]" />
                  <div>
                    <h3 className="text-xs font-semibold text-[#F4F4F6]">
                      Site Lockdown / Maintenance Mode
                    </h3>
                    <p className="text-[11px] text-[#686872]">
                      Replaces the portal with a full-screen maintenance lock screen.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Toggle site lockdown"
                  aria-checked={config.lockdownEnabled}
                  onClick={() =>
                    onUpdateConfig({
                      ...config,
                      lockdownEnabled: !config.lockdownEnabled,
                    })
                  }
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                    config.lockdownEnabled
                      ? 'bg-red-500/90 text-white'
                      : 'lux-btn-ghost text-[#A1A1AA]'
                  }`}
                >
                  {config.lockdownEnabled ? 'Lockdown Active' : 'Enable Lockdown'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  aria-label="Lockdown title"
                  value={config.lockdownTitle}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, lockdownTitle: e.target.value })
                  }
                  placeholder="Maintenance Title"
                  className="rounded-lg px-3 py-2 bg-[#08090C] border border-white/[0.07] text-xs text-[#F4F4F6] focus:outline-none focus:border-white/25"
                />
                <input
                  type="text"
                  aria-label="Lockdown message"
                  value={config.lockdownMessage}
                  onChange={(e) =>
                    onUpdateConfig({ ...config, lockdownMessage: e.target.value })
                  }
                  placeholder="Lockdown explanation message..."
                  className="rounded-lg px-3 py-2 bg-[#08090C] border border-white/[0.07] text-xs text-[#F4F4F6] focus:outline-none focus:border-white/25"
                />
              </div>
            </div>

            {/* 2. Global Announcement Broadcast */}
            <div className="rounded-xl p-4 bg-[#040406] border border-white/[0.07] flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-[#A1A1AA]" />
                  <div>
                    <h3 className="text-xs font-semibold text-[#F4F4F6]">
                      Global Announcement Broadcast
                    </h3>
                    <p className="text-[11px] text-[#686872]">
                      Broadcast a live notice across the portal header.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {config.announcement.text && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          ...config,
                          announcement: {
                            ...config.announcement,
                            enabled: false,
                            text: '',
                          },
                        })
                      }
                      className="lux-btn-ghost rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-label="Toggle global announcement"
                    aria-checked={config.announcement.enabled}
                    onClick={() =>
                      onUpdateConfig({
                        ...config,
                        announcement: {
                          ...config.announcement,
                          enabled: !config.announcement.enabled,
                        },
                      })
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      config.announcement.enabled
                        ? 'lux-btn-primary'
                        : 'lux-btn-ghost text-[#A1A1AA]'
                    }`}
                  >
                    {config.announcement.enabled ? 'Live' : 'Off'}
                  </button>
                </div>
              </div>

              <input
                type="text"
                aria-label="Global announcement message"
                value={config.announcement.text}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    announcement: {
                      ...config.announcement,
                      text: e.target.value,
                    },
                  })
                }
                placeholder="Enter announcement text to broadcast..."
                className="rounded-lg px-3 py-2 bg-[#08090C] border border-white/[0.07] text-xs text-[#F4F4F6] placeholder:text-[#686872] focus:outline-none focus:border-white/25"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {TONE_OPTIONS.map((opt) => {
                    const active = config.announcement.tone === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            ...config,
                            announcement: {
                              ...config.announcement,
                              tone: opt.value,
                            },
                          })
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                          active ? 'lux-btn-primary font-semibold' : 'lux-btn-ghost text-[#A1A1AA]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      ...config,
                      announcement: {
                        ...config.announcement,
                        dismissible: !config.announcement.dismissible,
                      },
                    })
                  }
                  className="text-[11px] text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                >
                  Dismissible: {config.announcement.dismissible ? 'Yes' : 'Locked'}
                </button>
              </div>
            </div>

            {/* 3. Full Site Feature Toggles */}
            <div className="rounded-xl p-4 bg-[#040406] border border-white/[0.07] flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#A1A1AA]" />
                <h3 className="text-xs font-semibold text-[#F4F4F6]">
                  Site Section &amp; Policy Controls
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {(
                  [
                    { key: 'appsEnabled', label: 'Apps Section' },
                    { key: 'gamesEnabled', label: 'Games Catalog' },
                    { key: 'settingsEnabled', label: 'Settings Tab' },
                    { key: 'aboutBlankEnabled', label: 'about:blank Cloak' },
                    { key: 'disableAds', label: 'Disable Ads & Trackers' },
                  ] as const
                ).map((item) => {
                  const enabled = config.features[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => toggleFeature(item.key)}
                      className="rounded-lg px-3 py-2.5 bg-[#08090C] border border-white/[0.07] flex items-center justify-between gap-2 cursor-pointer hover:border-white/20 transition-colors"
                    >
                      <span className="text-xs text-[#F4F4F6] truncate">{item.label}</span>
                      <span
                        className={`text-[11px] font-mono-tabular font-semibold ${
                          enabled ? 'text-[#F4F4F6]' : 'text-[#686872]'
                        }`}
                      >
                        {enabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Featured / Disabled Games Governance */}
            <div className="rounded-xl p-4 bg-[#040406] border border-white/[0.07] flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Pin className="w-4 h-4 text-[#A1A1AA]" />
                  <h3 className="text-xs font-semibold text-[#F4F4F6]">
                    Catalog Governance
                  </h3>
                </div>
                <span className="font-mono-tabular text-[11px] text-[#686872]">
                  {config.pinnedGameIds.length} pinned · {config.disabledGameIds.length} hidden
                </span>
              </div>

              <div className="flex items-center gap-2 rounded-lg px-3 py-2 bg-[#08090C] border border-white/[0.07]">
                <Search className="w-3.5 h-3.5 text-[#686872]" />
                <input
                  type="search"
                  aria-label="Search games to pin or disable"
                  value={gameQuery}
                  onChange={(e) => setGameQuery(e.target.value)}
                  placeholder="Search games or ports to pin or disable..."
                  className="w-full bg-transparent text-xs text-[#F4F4F6] placeholder:text-[#686872] focus:outline-none"
                />
              </div>

              <div className="max-h-[210px] overflow-y-auto flex flex-col gap-1.5 pr-1">
                {filteredGames.map((g) => {
                  const isPinned = config.pinnedGameIds.includes(g.id);
                  const isDisabled = config.disabledGameIds.includes(g.id);
                  return (
                    <div
                      key={g.id}
                      className="rounded-lg px-3 py-2 bg-[#08090C] border border-white/[0.06] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#F4F4F6] truncate">
                          {g.title}
                        </p>
                        <p className="text-[10px] text-[#686872] truncate">
                          {g.category}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => togglePinnedGame(g.id)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                            isPinned ? 'lux-btn-primary font-semibold' : 'lux-btn-ghost text-[#A1A1AA]'
                          }`}
                        >
                          {isPinned ? 'Pinned' : 'Pin'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleDisabledGame(g.id)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                            isDisabled
                              ? 'bg-red-500/80 text-white'
                              : 'lux-btn-ghost text-[#A1A1AA]'
                          }`}
                        >
                          {isDisabled ? 'Hidden' : 'Hide'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 5. Vault Passcode & Data Reset */}
            <div className="rounded-xl p-4 bg-[#040406] border border-white/[0.07] flex flex-col gap-3">
              <form onSubmit={handleRotatePasscode} className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  aria-label="New operator passcode"
                  value={newPasscode}
                  onChange={(e) => {
                    setNewPasscode(e.target.value);
                    setRotateStatus(null);
                  }}
                  placeholder="Rotate passcode (8+ chars)..."
                  className="flex-1 min-w-[180px] rounded-lg px-3 py-2 bg-[#08090C] border border-white/[0.07] text-xs font-mono-tabular text-[#F4F4F6] placeholder:text-[#686872] focus:outline-none focus:border-white/25"
                />
                <button
                  type="submit"
                  className="lux-btn-ghost rounded-lg px-3 py-2 text-xs font-medium cursor-pointer"
                >
                  Update Passcode
                </button>
              </form>

              {rotateStatus && (
                <p className="text-xs text-[#A1A1AA] flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>{rotateStatus}</span>
                </p>
              )}

              <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirmResetSite) {
                        setConfirmResetSite(true);
                        return;
                      }
                      onResetUserData();
                      setConfirmResetSite(false);
                    }}
                    className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {confirmResetSite ? 'Click Again to Wipe User Data' : 'Clear Site Data'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateConfig(DEFAULT_ADMIN_SITE_CONFIG)}
                    className="lux-btn-ghost inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Site Policy</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    clearStoredVault();
                    setVault(null);
                    setSession(null);
                  }}
                  className="text-[11px] text-[#686872] hover:text-red-400 transition-colors cursor-pointer inline-flex items-center gap-1"
                >
                  <Unlock className="w-3 h-3" />
                  <span>Reset Vault Key</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
