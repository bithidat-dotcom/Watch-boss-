import { useState } from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import type { LoadingSnapshot } from '../game/matchLifecycle';
import { AURA_ROSTER_BY_ID, type AuraRosterId } from '../game/roster';
import { attemptSafeAutoRestart, triggerManualSafeRestart } from '../game/safeRecovery';

export const LOADING_SPLASH_BG = '/assets/aistudio/Gemini_Generated_Image_ae410fb8fa30b680_cc28ef67.jpeg';

interface MatchLoadingScreenProps {
  loading: LoadingSnapshot;
  rosterId: AuraRosterId;
  onCancel?: () => void;
  onRetry?: () => void;
  bootMode?: boolean;
  returnToLobby?: boolean;
}

const MODE_LABELS: Record<string, string> = {
  islands_br: 'Battle Royale',
  friendly: 'Friendly',
  explore: 'Explore',
};

/**
 * Full 1280x720 16:9 loading page using the dedicated Aura Boyes / Watch Boss key art.
 * Rendered cleanly both on game startup (brief asset warmup) and when starting a match.
 */
export function MatchLoadingScreen({
  loading,
  rosterId,
  onCancel,
  onRetry,
  bootMode = false,
  returnToLobby = false,
}: MatchLoadingScreenProps) {
  const roster = AURA_ROSTER_BY_ID[rosterId];
  const pct = Math.max(0, Math.min(100, loading.progress));
  const hasError = Boolean(loading.error);
  const [bgErr, setBgErr] = useState(false);
  const [rosterErr, setRosterErr] = useState(false);

  const handleBgError = () => {
    setBgErr(true);
    attemptSafeAutoRestart('Loading background image failed');
  };

  return (
    <div
      className="relative w-[1280px] h-[720px] flex flex-col justify-between bg-zinc-950 text-white select-none overflow-hidden game-surface-locked"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      {/* Full vivid 16:9 Loading Page Artwork */}
      {!bgErr ? (
        <img
          src={LOADING_SPLASH_BG}
          alt="Aura Boyes Loading"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={handleBgError}
          onDragStart={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
          className="absolute inset-0 w-full h-full object-cover object-center game-img-locked loading-bg-animate"
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(135deg, #09090b 0%, #450a0a 52%, #18181b 100%)' }}
        />
      )}

      {/* Bottom readability scrim only — keeps WATCH BOSS logo & all flying characters bright & clear */}
      <div
        className="absolute inset-x-0 bottom-0 h-[250px] pointer-events-none"
        style={{
          background:
            'linear-gradient(to top, rgba(9,9,11,0.94) 0%, rgba(9,9,11,0.72) 52%, rgba(9,9,11,0) 100%)',
        }}
      />

      {/* Top-Right Compact Mode / Squad Badge (leaves top-left WATCH BOSS mark open) */}
      <header className="relative z-10 flex items-center justify-end px-[28px] pt-[18px]">
        <div className="flex items-center gap-3 bg-black/62 backdrop-blur-md border border-white/20 px-4 py-2 shadow-xl">
          <div
            className="px-2 py-0.5 bg-red-600 text-white font-bold text-sm tracking-tight leading-none"
            style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
          >
            AURA BOYES
          </div>
          <span className="text-xs font-semibold text-zinc-200 tracking-wide">
            {returnToLobby
              ? 'RETURNING TO LOBBY'
              : bootMode
                ? 'GAME STARTING'
                : `${MODE_LABELS[loading.mode] ?? loading.mode} · ${roster.name.toUpperCase()}`}
          </span>
        </div>
      </header>

      {/* Bottom Docked Progress Bar & Controls */}
      <footer className="relative z-10 px-[36px] pb-[26px] pt-[16px] space-y-3">
        {hasError ? (
          <div className="flex items-center justify-between gap-4 bg-red-950/90 border border-red-500 px-4 py-3 shadow-2xl">
            <div className="flex items-center gap-3 min-w-0">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wider text-red-300">
                  Match Launch Paused
                </div>
                <p className="text-sm text-white truncate">{loading.error}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold game-btn"
                >
                  <X className="w-4 h-4" /> Cancel
                </button>
              )}
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold game-btn"
                >
                  <RotateCcw className="w-4 h-4" /> Retry
                </button>
              )}
              <button
                type="button"
                onClick={triggerManualSafeRestart}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold game-btn"
              >
                <RotateCcw className="w-4 h-4" /> Safe Restart
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-end justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                {!bootMode && !rosterErr && (
                  <div className="w-11 h-11 bg-zinc-900/90 border border-white/25 overflow-hidden shrink-0">
                    <img
                      src={roster.imagePath}
                      alt={roster.name}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() => {
                        setRosterErr(true);
                        attemptSafeAutoRestart(`Roster portrait failed: ${roster.id}`);
                      }}
                      className="w-full h-full object-cover object-top scale-125 game-img-locked"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <div
                    className="text-2xl font-bold tracking-tight text-white leading-none hud-text-shadow"
                    style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
                  >
                    {returnToLobby
                      ? 'RETURNING TO LOBBY'
                      : bootMode
                        ? 'AURA BOYES · INITIALIZING'
                        : loading.phase === 'MatchLoadingComplete'
                          ? 'READY TO DEPLOY'
                          : 'DEPLOYING TO ISLAND'}
                  </div>
                  <div className="text-xs font-medium text-zinc-200 mt-1 truncate">
                    {loading.statusText}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div className="text-right">
                  <span
                    className="text-3xl font-bold font-mono tabular-nums text-white leading-none hud-text-shadow"
                  >
                    {pct}%
                  </span>
                </div>
                {onCancel && !bootMode && (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-black/70 hover:bg-black/90 border border-white/25 text-white text-xs font-bold game-btn"
                  >
                    <X className="w-3.5 h-3.5" /> Cancel
                  </button>
                )}
              </div>
            </div>

            {/* High-contrast Red & Lime Animated Loading Bar */}
            <div className="w-full h-3.5 bg-white/20 border border-white/25 overflow-hidden shadow-lg">
              <div
                className="h-full transition-all duration-150 ease-out loading-bar-shimmer"
                style={{
                  width: `${pct}%`,
                  backgroundImage: 'linear-gradient(90deg, #dc2626 0%, #ef4444 45%, #a3e635 72%, #dc2626 100%)',
                }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider uppercase text-zinc-300">
              <span className={pct >= 15 ? 'text-lime-400' : ''}>
                {returnToLobby ? '1. Closing Match' : bootMode ? '1. Game Engine' : '1. Server Room'}
              </span>
              <span className={pct >= 60 ? 'text-lime-400' : ''}>
                {returnToLobby ? '2. Lobby Assets' : bootMode ? '2. Lobby Assets' : '2. Island Map'}
              </span>
              <span className={pct >= 98 ? 'text-lime-400' : ''}>
                {returnToLobby ? '3. Entering Lobby' : bootMode ? '3. Entering Lobby' : '3. Deploying'}
              </span>
            </div>
          </div>
        )}
      </footer>
    </div>
  );
}
