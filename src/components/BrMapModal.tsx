import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { BrHudSnapshot } from '../game/brWorld';
import { BRIDGE_DEFS, CAMP_TENT_SITES, CONCRETE_BUILDING_SITES, HOUSE_TOWN_LANDMARK, ISLAND_DEFS, ROAD_SEGMENTS, TRAIN_STATION_SITE, WORLD_RADIUS } from '../game/terrain';

interface BrMapModalProps {
  hud: BrHudSnapshot;
  onClose: () => void;
}

export function BrMapModal({ hud, onClose }: BrMapModalProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const size = c.width;
    const half = size / 2;
    const scale = (size * 0.46) / WORLD_RADIUS;

    ctx.fillStyle = '#0c2c3a';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(half, half);

    // All 7 Biomes / Islands matching expanded 1560m map
    for (const isl of ISLAND_DEFS) {
      ctx.fillStyle = isl.color;
      ctx.beginPath();
      ctx.arc(isl.x * scale, isl.z * scale, isl.radius * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Roads
    ctx.strokeStyle = '#36393c';
    ctx.lineWidth = 4;
    for (const s of ROAD_SEGMENTS) {
      ctx.beginPath();
      ctx.moveTo(s.x1 * scale, s.z1 * scale);
      ctx.lineTo(s.x2 * scale, s.z2 * scale);
      ctx.stroke();
    }

    // Bridges
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 5;
    for (const b of BRIDGE_DEFS) {
      ctx.beginPath();
      ctx.moveTo(b.x1 * scale, b.z1 * scale);
      ctx.lineTo(b.x2 * scale, b.z2 * scale);
      ctx.stroke();
    }

    // House Town Plaza & Train Station markers
    ctx.fillStyle = '#a3e635';
    ctx.fillRect(HOUSE_TOWN_LANDMARK.x * scale - 6, HOUSE_TOWN_LANDMARK.z * scale - 6, 12, 12);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(TRAIN_STATION_SITE.x * scale - 4, TRAIN_STATION_SITE.z * scale - 4, 8, 8);

    // Concrete building footprints
    ctx.fillStyle = '#cbd5e1';
    for (const cb of CONCRETE_BUILDING_SITES) {
      ctx.fillRect(cb.x * scale - 3, cb.z * scale - 3, 6, 6);
    }

    // Camp tent markers
    ctx.fillStyle = '#f97316';
    for (const ts of CAMP_TENT_SITES) {
      ctx.fillRect(ts.x * scale - 2.2, ts.z * scale - 2.2, 4.4, 4.4);
    }

    if (hud.zone.enabled) {
      // Blue Zone
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(hud.zone.centerX * scale, hud.zone.centerZ * scale, Math.max(1, hud.zone.currentRadius * scale), 0, Math.PI * 2);
      ctx.stroke();

      // Next Safe Zone
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(hud.zone.targetCenterX * scale, hud.zone.targetCenterZ * scale, Math.max(1, hud.zone.targetRadius * scale), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Vehicles
    ctx.fillStyle = '#f59e0b';
    for (const v of hud.minimapVehicles) {
      ctx.fillRect(v.x * scale - 3, v.z * scale - 3, 6, 6);
    }

    // Player marker
    ctx.save();
    ctx.translate(hud.playerX * scale, hud.playerZ * scale);
    ctx.rotate(-hud.playerYaw);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Labels
    ctx.font = 'bold 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    for (const isl of ISLAND_DEFS) {
      const boxW = Math.max(104, isl.name.length * 6.8 + 12);
      ctx.fillStyle = 'rgba(10,12,14,0.78)';
      ctx.fillRect(isl.x * scale - boxW / 2, isl.z * scale - 9, boxW, 15);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(isl.name, isl.x * scale, isl.z * scale + 2);
    }

    ctx.restore();
  }, [hud]);

  return (
    <div className="fixed inset-0 z-30 bg-zinc-950/88 flex items-center justify-center p-4">
      <div className="bg-zinc-950 border border-white/14 p-4 max-w-xl w-full space-y-3">
        <div className="flex items-center justify-between border-b border-white/10 pb-2">
          <div>
            <h2 className="text-lg font-bold text-white tracking-wide">TACTICAL ISLAND MAP</h2>
            <p className="text-xs font-mono text-stone-400">
              {ISLAND_DEFS.length} Islands · {BRIDGE_DEFS.length} Bridges · {CAMP_TENT_SITES.length} Camps · {hud.zone.enabled ? `Zone Phase ${hud.zone.phase} · ${Math.ceil(hud.zone.timeRemainingSec)}s` : 'Explore Mode'} · {hud.minimapVehicles.length} Vehicles
            </p>
          </div>
          <button onClick={onClose} className="p-2 text-stone-300 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        <canvas ref={ref} width={520} height={520} className="w-full h-auto block border border-white/10" />
      </div>
    </div>
  );
}
