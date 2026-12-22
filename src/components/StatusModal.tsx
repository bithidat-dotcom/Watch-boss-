import type { HudSnapshot } from '../game/types';

interface StatusModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onSave: () => void;
  onLoad: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function StatusModal({
  hud,
  onResume,
  onSave,
  onLoad,
  onRestart,
  onTitle,
}: StatusModalProps) {
  const isPaused = hud.phase === 'paused';
  const isVictory = hud.phase === 'gameover' && hud.ending !== 'defeat';

  const heading = isPaused
    ? 'Game Paused'
    : hud.ending === 'rescue'
      ? 'Rescued From the Island'
      : hud.ending === 'ascension'
        ? 'The Storm Falls Silent'
        : 'Lost to the Wilderness';

  const minutes = Math.floor(hud.playTimeSec / 60);
  const secs = Math.floor(hud.playTimeSec % 60);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 12, 10, 0.76)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        className="w-full max-w-md bg-[#141b18] border border-[#efe8d8]/25 rounded-md p-6 text-[#efe8d8]"
      >
        <div
          className={`text-[11px] uppercase tracking-[0.2em] mb-1 font-semibold ${
            isVictory ? 'text-[#84cf7a]' : isPaused ? 'text-[#d99b43]' : 'text-[#e06c55]'
          }`}
        >
          {isPaused ? 'Paused' : isVictory ? 'Ending Reached' : 'Run Ended'}
        </div>
        <h2 className="font-display text-3xl font-bold tracking-wide text-[#f2ecdf] mb-2">
          {heading}
        </h2>
        {!isPaused && (
          <p className="text-xs leading-relaxed text-[#cfc8b8] mb-5">
            {hud.endingSummary}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2 mb-6">
          <div className="bg-[#1b2420] border border-[#efe8d8]/12 rounded p-3 text-center">
            <div className="text-xl font-bold font-mono tabular-nums text-[#f2ecdf]">
              {hud.day}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-[#a7a08f]">
              Days
            </div>
          </div>
          <div className="bg-[#1b2420] border border-[#efe8d8]/12 rounded p-3 text-center">
            <div className="text-xl font-bold font-mono tabular-nums text-[#f2ecdf]">
              {hud.structures.length}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-[#a7a08f]">
              Built
            </div>
          </div>
          <div className="bg-[#1b2420] border border-[#efe8d8]/12 rounded p-3 text-center">
            <div className="text-xl font-bold font-mono tabular-nums text-[#f2ecdf]">
              {minutes}:{String(secs).padStart(2, '0')}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-[#a7a08f]">
              Time
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {isPaused ? (
            <>
              <button
                type="button"
                onClick={onResume}
                className="w-full py-3 bg-[#d99b43] hover:bg-[#e5aa52] text-[#101614] font-bold text-xs uppercase tracking-[0.12em] rounded"
              >
                Resume
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onSave}
                  className="py-2.5 bg-[#1d2622] hover:bg-[#2a3630] text-xs font-semibold rounded"
                >
                  Save Game
                </button>
                <button
                  type="button"
                  disabled={!hud.hasSave}
                  onClick={onLoad}
                  className="py-2.5 bg-[#1d2622] hover:bg-[#2a3630] disabled:opacity-45 text-xs font-semibold rounded"
                >
                  Load Save
                </button>
              </div>
              <button
                type="button"
                onClick={onRestart}
                className="w-full py-2.5 bg-[#1d2622] hover:bg-[#2a3630] text-xs font-semibold rounded"
              >
                Restart
              </button>
            </>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="w-full py-3 bg-[#d99b43] hover:bg-[#e5aa52] text-[#101614] font-bold text-xs uppercase tracking-[0.12em] rounded"
            >
              Play Again
            </button>
          )}
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2.5 bg-transparent hover:bg-white/5 text-[#cfc8b8] text-xs font-semibold rounded border border-[#efe8d8]/15"
          >
            Main Title
          </button>
        </div>
      </div>
    </div>
  );
}
