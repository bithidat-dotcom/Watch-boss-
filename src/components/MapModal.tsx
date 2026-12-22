import { useEffect, useRef } from 'react';
import { MapPin, X } from 'lucide-react';
import { LANDMARKS } from '../game/catalog';
import { biomeAt, groundHeightAt, WATER_LEVEL } from '../game/terrain';
import type { HudSnapshot } from '../game/types';

interface MapModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onAddMarker: (x: number, z: number) => void;
  onRemoveMarker: (id: string) => void;
}

const WORLD_RANGE = 138;

export function MapModal({ hud, onClose, onAddMarker, onRemoveMarker }: MapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    const toScreen = (wx: number, wz: number) => ({
      x: ((wx + WORLD_RANGE) / (WORLD_RANGE * 2)) * w,
      y: ((wz + WORLD_RANGE) / (WORLD_RANGE * 2)) * h,
    });

    ctx.fillStyle = '#173a47';
    ctx.fillRect(0, 0, w, h);

    // Topographic elevation & snow biome map
    const step = 4;
    for (let py = 0; py < h; py += step) {
      for (let px = 0; px < w; px += step) {
        const wx = (px / w) * WORLD_RANGE * 2 - WORLD_RANGE;
        const wz = (py / h) * WORLD_RANGE * 2 - WORLD_RANGE;
        const elev = groundHeightAt(wx, wz);
        if (elev < WATER_LEVEL - 0.1) continue;
        const b = biomeAt(wx, wz);
        if (b === 'beach') ctx.fillStyle = '#c5b283';
        else if (b === 'snow') ctx.fillStyle = '#dde4e8';
        else if (b === 'rock') ctx.fillStyle = '#737673';
        else if (b === 'forest') ctx.fillStyle = '#335232';
        else ctx.fillStyle = '#4c7340';
        ctx.fillRect(px, py, step, step);
      }
    }

    // Subtle map grid lines
    ctx.strokeStyle = 'rgba(239, 232, 216, 0.12)';
    ctx.lineWidth = 1;
    for (let g = 1; g < 6; g++) {
      const gx = (w / 6) * g;
      const gy = (h / 6) * g;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Landmark zones and labels (discovered vs undiscovered styling)
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    LANDMARKS.forEach((lm) => {
      const pt = toScreen(lm.x, lm.z);
      const rad = (lm.radius / (WORLD_RANGE * 2)) * w;
      const discovered = hud.landmarksFound.includes(lm.id);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
      ctx.strokeStyle =
        lm.kind === 'safe'
          ? 'rgba(126, 196, 130, 0.78)'
          : lm.kind === 'danger' || lm.kind === 'cave'
            ? 'rgba(224, 108, 85, 0.78)'
            : 'rgba(217, 155, 67, 0.65)';
      ctx.lineWidth = discovered ? 1.8 : 1.1;
      if (!discovered) ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = discovered ? '#f2ecdf' : '#b4ad9d';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 4;
      ctx.fillText(discovered ? lm.name : `${lm.name} (?)`, pt.x, pt.y - rad * 0.35 - 5);
      ctx.shadowBlur = 0;
    });

    // Player-built structures
    hud.structures.forEach((st) => {
      const pt = toScreen(st.x, st.z);
      ctx.fillStyle = st.type === 'campfire' ? '#ef9f48' : '#efe8d8';
      ctx.fillRect(pt.x - 3, pt.y - 3, 6, 6);
    });

    // Undiscovered documents & shards
    hud.minimapEntities.forEach((ent) => {
      if (ent.kind !== 'doc') return;
      const pt = toScreen(ent.x, ent.z);
      ctx.fillStyle = '#57c9b8';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
      ctx.fill();
    });

    // Custom markers
    hud.customMarkers.forEach((mk) => {
      const pt = toScreen(mk.x, mk.z);
      ctx.fillStyle = '#d99b43';
      ctx.strokeStyle = '#101614';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - 9);
      ctx.lineTo(pt.x + 6, pt.y + 3);
      ctx.lineTo(pt.x - 6, pt.y + 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f5cb82';
      ctx.fillText(mk.label, pt.x, pt.y + 14);
    });

    // Maya Companion diamond marker
    const cp = toScreen(hud.companion.x, hud.companion.z);
    ctx.fillStyle = '#57c9b8';
    ctx.strokeStyle = '#101614';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cp.x, cp.y - 6);
    ctx.lineTo(cp.x + 6, cp.y);
    ctx.lineTo(cp.x, cp.y + 6);
    ctx.lineTo(cp.x - 6, cp.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8be4d6';
    ctx.fillText(hud.companion.name, cp.x, cp.y + 16);

    // Player heading marker
    const pp = toScreen(hud.playerX, hud.playerZ);
    ctx.save();
    ctx.translate(pp.x, pp.y);
    ctx.rotate(-hud.playerYaw);
    ctx.fillStyle = '#f5f1e6';
    ctx.strokeStyle = '#101614';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [
    hud.playerX,
    hud.playerZ,
    hud.playerYaw,
    hud.structures,
    hud.minimapEntities,
    hud.companion.x,
    hud.companion.z,
    hud.companion.name,
    hud.landmarksFound,
    hud.customMarkers,
  ]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const wx = nx * WORLD_RANGE * 2 - WORLD_RANGE;
    const wz = ny * WORLD_RANGE * 2 - WORLD_RANGE;
    onAddMarker(wx, wz);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 12, 10, 0.72)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Island Map"
        className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-[#141b18] border border-[#efe8d8]/22 rounded-md overflow-hidden text-[#efe8d8]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#efe8d8]/12">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-[#f2ecdf]">
              Island Map
            </h2>
            <div className="text-[11px] text-[#a7a08f] tabular-nums">
              Position: {Math.round(hud.playerX)}E, {Math.round(-hud.playerZ)}N · Discovered{' '}
              {hud.landmarksFound.length}/{LANDMARKS.length} locations · Click map to place a marker
            </div>
          </div>
          <button
            type="button"
            aria-label="Close map"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto wild-scroll grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-8 flex flex-col items-center gap-3">
            <canvas
              ref={canvasRef}
              width={540}
              height={440}
              onClick={handleCanvasClick}
              className="w-full max-w-[540px] h-auto rounded border border-[#efe8d8]/20 cursor-crosshair"
            />
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[#c7c0b0]">
              <span>Green · Safe Zone</span>
              <span>Red · Danger Zone</span>
              <span>Teal Diamond · Maya</span>
              <span>Teal Dot · Relic / Note</span>
              <span>Amber Pin · Custom Marker</span>
            </div>
          </div>

          <div className="md:col-span-4 bg-[#1b2420] border border-[#efe8d8]/14 rounded p-3.5 space-y-3">
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#a7a08f]">
              Custom Markers ({hud.customMarkers.length})
            </div>
            {hud.customMarkers.length === 0 ? (
              <p className="text-xs text-[#9d9685]">
                Click anywhere on the island map to drop a custom waypoint pin.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto wild-scroll">
                {hud.customMarkers.map((mk) => (
                  <div
                    key={mk.id}
                    className="flex items-center justify-between gap-2 bg-[#141b18] px-2.5 py-1.5 rounded text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-[#d99b43] shrink-0" />
                      <span className="truncate font-medium">{mk.label}</span>
                      <span className="text-[10px] font-mono text-[#9d9685] tabular-nums">
                        {mk.x},{-mk.z}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${mk.label}`}
                      onClick={() => onRemoveMarker(mk.id)}
                      className="text-[#a7a08f] hover:text-[#e06c55]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-[#efe8d8]/10">
              <div className="text-[11px] uppercase tracking-[0.16em] text-[#a7a08f] mb-1.5">
                Locations
              </div>
              <div className="space-y-1 text-xs">
                {LANDMARKS.map((lm) => {
                  const found = hud.landmarksFound.includes(lm.id);
                  return (
                    <div
                      key={lm.id}
                      className="flex items-center justify-between text-[11px]"
                    >
                      <span className={found ? 'text-[#efe8d8]' : 'text-[#8a8373]'}>
                        {lm.name}
                      </span>
                      <span className={found ? 'text-[#84cf7a]' : 'text-[#6e685c]'}>
                        {found ? 'Found' : 'Unvisited'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
