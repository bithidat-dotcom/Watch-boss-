import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import type { LoadingSnapshot } from '../game/matchLifecycle';
import { AURA_ROSTER_BY_ID, type AuraRosterId } from '../game/roster';
import { AuraCharacterSprite } from './AuraCharacterSprite';

interface MatchLoadingScreenProps {
  loading: LoadingSnapshot;
  rosterId: AuraRosterId;
  onCancel: () => void;
  onRetry: () => void;
}

const MODE_LABELS: Record<string, string> = {
  islands_br: 'Battle Royale',
  friendly: 'Friendly',
  explore: 'Explore',
};

/**
 * Dedicated full-screen loading overlay rendered strictly between:
 * START MATCH click -> ServerConnectAndAssetLoadState -> MatchLoadingComplete.
 * Unmounts cleanly once GameplayHUDState begins.
 */
export function MatchLoadingScreen({ loading, rosterId, onCancel, onRetry }: MatchLoadingScreenProps) {
  const roster = AURA_ROSTER_BY_ID[rosterId];
  const pct = Math.max(0, Math.min(100, loading.progress));
  const hasError = Boolean(loading.error);

  return (
    <div
      className="relative w-[1280px] h-[720px] flex flex-col justify-between bg-white text-zinc-900 select-none overflow-hidden"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Clean geometric red/white backdrop accent */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 78% 24%, rgba(220,38,38,0.10), transparent 46%), radial-gradient(circle at 15% 88%, rgba(220,38,38,0.08), transparent 42%), #ffffff',
        }}
      />

      {/* Corner Brand Logo */}
      <header className="relative z-10 flex items-center justify-between px-8 py-4 border-b border-zinc-200">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-red-600 text-white flex items-center justify-center font-bold text-base tracking-tight" style={{ fontFamily: "'Barlow Condensed', sans-serif" }}>
            AB
          </div>
          <span
            className="text-xl font-bold tracking-tight text-zinc-900 leading-none"
            style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
          >
            AURA <span className="text-red-600">BOYES</span>
          </span>
        </div>

        <div className="text-xs font-medium text-zinc-500">
          {MODE_LABELS[loading.mode] ?? loading.mode}
          <span aria-hidden="true" className="mx-2">·</span>
          {roster.name}
        </div>
      </header>

      {/* Center Stage: Selected Fighter + Progress Readout */}
      <main className="relative z-10 flex-1 flex flex-row items-center justify-center px-10 py-4 gap-12 min-h-0">
        <div className="w-[220px] h-[320px] shrink-0 flex items-end justify-center">
          <AuraCharacterSprite rosterId={rosterId} className="w-full h-full" />
        </div>

        <div className="w-[460px] space-y-4">
          <div className="space-y-1">
            <h2
              className="text-4xl font-bold tracking-tight text-zinc-900"
              style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
            >
              {hasError ? 'Match Launch Paused' : loading.phase === 'MatchLoadingComplete' ? 'Ready to Deploy' : 'Deploying to Island'}
            </h2>
            <p className="text-sm text-zinc-600">
              {roster.name} · {roster.defaultWeaponLabel} · {roster.skill.name}
            </p>
          </div>

          {hasError ? (
            <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 text-red-900 text-sm">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{loading.error}</p>
            </div>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-4 text-sm">
                <span className="font-medium text-zinc-800 truncate">{loading.statusText}</span>
                <span className="font-mono font-semibold tabular-nums text-red-600 text-lg shrink-0">
                  {pct}%
                </span>
              </div>
              <div className="w-full h-3 bg-zinc-200 overflow-hidden">
                <div
                  className="h-full bg-red-600 transition-all duration-200 ease-out"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] text-center text-zinc-500">
                <span className={pct >= 12 ? 'text-red-600 font-semibold' : ''}>Match Room</span>
                <span className={pct >= 65 ? 'text-red-600 font-semibold' : ''}>Island Terrain</span>
                <span className={pct >= 98 ? 'text-red-600 font-semibold' : ''}>Deploying</span>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Bottom Controls: Cancel / Retry */}
      <footer className="relative z-10 flex items-center justify-center gap-3 px-6 py-5 border-t border-zinc-200 bg-zinc-50">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-white hover:bg-zinc-100 border border-zinc-300 text-zinc-900 font-semibold text-sm game-btn whitespace-nowrap shrink-0"
        >
          <X className="w-4 h-4" />
          Cancel
        </button>

        {hasError && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white font-semibold text-sm game-btn whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
            Retry
          </button>
        )}
      </footer>
    </div>
  );
}
