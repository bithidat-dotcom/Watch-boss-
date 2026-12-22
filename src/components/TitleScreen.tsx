import { DIFFICULTY_PRESETS } from '../game/catalog';
import type { Difficulty } from '../game/types';

interface TitleScreenProps {
  difficulty: Difficulty;
  hasSave: boolean;
  onDifficultyChange: (d: Difficulty) => void;
  onStart: () => void;
  onContinue: () => void;
}

export function TitleScreen({
  difficulty,
  hasSave,
  onDifficultyChange,
  onStart,
  onContinue,
}: TitleScreenProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-14">
      {/* Soft edge scrim for strong contrast over live world vista */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(105deg, rgba(11,16,14,0.82) 0%, rgba(11,16,14,0.44) 38%, rgba(11,16,14,0.06) 72%, rgba(11,16,14,0.18) 100%), linear-gradient(0deg, rgba(9,13,11,0.72) 0%, rgba(9,13,11,0) 22%)',
        }}
      />

      <div className="relative z-10 flex-1 flex items-center">
        <div className="pointer-events-auto max-w-md">
          {/* Bespoke inline SVG title crest emblem */}
          <div className="mb-6">
            <svg
              viewBox="0 0 380 128"
              className="w-[300px] sm:w-[370px] h-auto"
              role="img"
              aria-label="Wild Survival"
            >
              {/* Compass peak emblem */}
              <g transform="translate(0, 6)">
                <polygon
                  points="26,2 50,42 2,42"
                  fill="none"
                  stroke="#d99b43"
                  strokeWidth="2.4"
                />
                <polygon points="26,11 40,36 12,36" fill="rgba(217,155,67,0.18)" />
                <polygon points="26,14 34,36 18,36" fill="#efe8d8" opacity="0.9" />
                <line x1="26" y1="0" x2="26" y2="12" stroke="#d99b43" strokeWidth="2.2" />
              </g>
              <text
                x="66"
                y="40"
                fill="#d99b43"
                fontFamily="'IBM Plex Mono', monospace"
                fontSize="12"
                letterSpacing="4.5"
              >
                FLIGHT 418 ARCHIVE
              </text>
              <text
                x="0"
                y="90"
                fill="#f2ecdf"
                fontFamily="'Barlow Condensed', sans-serif"
                fontWeight="700"
                fontSize="58"
                letterSpacing="3"
                style={{ paintOrder: 'stroke fill', stroke: 'rgba(8,12,10,0.8)', strokeWidth: 4 }}
              >
                WILD SURVIVAL
              </text>
              <line x1="2" y1="104" x2="246" y2="104" stroke="#d99b43" strokeWidth="2" />
              <text
                x="2"
                y="123"
                fill="#c7c0b0"
                fontFamily="'Plus Jakarta Sans', sans-serif"
                fontSize="13.5"
                letterSpacing="0.8"
              >
                3D Open-World Island Survival
              </text>
            </svg>
          </div>

          {/* Difficulty segmented selector */}
          <div className="mb-6">
            <div className="text-[11px] uppercase tracking-[0.18em] text-[#b9b2a1] mb-2 font-medium">
              Difficulty
            </div>
            <div className="inline-flex bg-[#101614]/90 border border-[#efe8d8]/15 rounded-md p-1 gap-1">
              {(['explorer', 'survivor', 'hardcore'] as Difficulty[]).map((d) => {
                const active = difficulty === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onDifficultyChange(d)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#d99b43] text-[#111614]'
                        : 'text-[#cfc8b8] hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {DIFFICULTY_PRESETS[d].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary actions (<= 2) */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="px-7 py-3.5 bg-[#d99b43] hover:bg-[#e5aa52] text-[#111614] font-bold text-sm uppercase tracking-[0.12em] rounded transition-colors whitespace-nowrap shrink-0"
            >
              Start Game
            </button>
            {hasSave && (
              <button
                type="button"
                onClick={onContinue}
                className="px-6 py-3.5 bg-[#161e1b]/95 hover:bg-[#222e29] text-[#efe8d8] border border-[#efe8d8]/25 font-semibold text-sm uppercase tracking-[0.1em] rounded transition-colors whitespace-nowrap shrink-0"
              >
                Continue Save
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Single flat, borderless bottom control hint line */}
      <div className="relative z-10 text-xs text-[#d6cfc0]/90 hud-text-shadow tracking-wide">
        WASD Move · Space Jump · Shift Sprint · E Interact · Click Harvest/Attack · G Companion · X Sit · T Sleep · I Inventory · C Craft · M Map · Wheel Zoom
      </div>
    </div>
  );
}
