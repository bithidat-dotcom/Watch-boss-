import { useEffect, useState } from 'react';
import { AURA_ROSTER_BY_ID, type AuraRosterId } from '../game/roster';
import { attemptSafeAutoRestart } from '../game/safeRecovery';

interface AuraCharacterSpriteProps {
  rosterId: AuraRosterId;
  className?: string;
  showBaseRing?: boolean;
}

/**
 * Pure DOM/CSS character renderer (zero WebGL / zero map).
 * Renders ONLY the 4 user-provided transparent PNG cutouts (Jasper, Nahiyan, Choan, Tanvir).
 */
export function AuraCharacterSprite({
  rosterId,
  className = '',
  showBaseRing = true,
}: AuraCharacterSpriteProps) {
  const fighter = AURA_ROSTER_BY_ID[rosterId];
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [fighter.imagePath]);

  return (
    <div
      className={`relative flex items-end justify-center select-none pointer-events-none ${className}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Grounded drop shadow & subtle squad ring (skipped when standing directly on a lit backdrop pedestal if desired) */}
      <div className="absolute bottom-1 w-44 sm:w-60 h-8 rounded-full bg-black/55 blur-lg" />
      {showBaseRing && (
        <div
          className="absolute bottom-2 w-40 sm:w-56 h-3 rounded-full border-2 opacity-85"
          style={{
            borderColor:
              rosterId === 'nahiyan'
                ? 'rgba(74, 222, 128, 0.92)'
                : rosterId === 'jasper'
                  ? 'rgba(250, 204, 21, 0.85)'
                  : 'rgba(239, 68, 68, 0.9)',
            boxShadow:
              rosterId === 'nahiyan'
                ? '0 0 26px rgba(34, 197, 94, 0.6)'
                : rosterId === 'jasper'
                  ? '0 0 22px rgba(250, 204, 21, 0.42)'
                  : '0 0 24px rgba(239, 68, 68, 0.5)',
          }}
        />
      )}

      {/* Subtle emerald aura under Nahiyan's green glowing soccer ball */}
      {rosterId === 'nahiyan' && (
        <div
          className="absolute bottom-2 right-[18%] w-20 h-10 rounded-full blur-xl opacity-75 animate-pulse"
          style={{ background: 'radial-gradient(circle, rgba(74,222,128,0.85) 0%, rgba(22,163,74,0) 72%)' }}
        />
      )}

      {!imgErr ? (
        <img
          key={fighter.id}
          src={fighter.imagePath}
          alt={`${fighter.name} — ${fighter.outfitSummary}`}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => {
            setImgErr(true);
            attemptSafeAutoRestart(`Character sprite failed: ${fighter.id}`);
          }}
          onContextMenu={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
          className="relative z-10 h-full w-auto max-w-full object-contain object-bottom drop-shadow-[0_18px_30px_rgba(0,0,0,0.72)] aura-idle-breathe game-img-locked"
        />
      ) : (
        <div className="relative z-10 px-6 py-12 bg-black/60 border border-white/20 text-center">
          <div
            className="text-3xl font-bold text-white"
            style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
          >
            {fighter.name}
          </div>
          <div className="text-xs text-zinc-300 mt-1">{fighter.role}</div>
        </div>
      )}
    </div>
  );
}
