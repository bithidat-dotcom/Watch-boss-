import { useEffect, useRef, useState } from 'react';
import { Shield, Heart, Volume2, VolumeX, Map as MapIcon, Backpack, LogOut, Zap, Maximize2, Minimize2 } from 'lucide-react';
import type { BrHudSnapshot } from '../game/brWorld';
import { BRIDGE_DEFS, CAMP_TENT_SITES, CONCRETE_BUILDING_SITES, ISLAND_DEFS, ROAD_SEGMENTS } from '../game/terrain';
import { WEAPON_BY_ID } from '../game/weapons';

import type { GraphicsQuality } from '../game/netTypes';

interface BrHudProps {
  hud: BrHudSnapshot;
  isTouchDevice?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onSelectSlot: (idx: number) => void;
  onToggleMute: () => void;
  onCycleGraphics: (q: GraphicsQuality) => void;
  onOpenMap: () => void;
  onOpenArmory: () => void;
  onLeaveMatch: () => void;
  onTouchMove: (x: number, y: number) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onTouchAction: (action: 'fireStart' | 'fireEnd' | 'adsToggle' | 'jump' | 'sit' | 'lay' | 'roll' | 'reload' | 'interact' | 'heal' | 'skill') => void;
  onTouchDrive?: (control: 'gas' | 'brake' | 'handbrake' | 'left' | 'right', active: boolean) => void;
}

function VirtualJoystick({ onMove }: { onMove: (x: number, y: number) => void }) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const maxRadius = 38;

  const updateFromEvent = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnob({ x: dx, y: dy });
    onMove(dx / maxRadius, dy / maxRadius);
  };

  const reset = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="Movement joystick"
      onPointerDown={(e) => {
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromEvent(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromEvent(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        reset();
      }}
      onPointerCancel={reset}
      className="relative w-28 h-28 rounded-full bg-white/18 border-2 border-white/55 backdrop-blur-sm touch-none select-none flex items-center justify-center shadow-lg"
    >
      <div className="absolute w-2 h-2 rounded-full bg-red-500/80 pointer-events-none" />
      <div
        className="w-12 h-12 rounded-full bg-white border-2 border-red-600 shadow-md pointer-events-none"
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
    </div>
  );
}

export function BrHud({
  hud,
  isTouchDevice = false,
  isFullscreen = false,
  onToggleFullscreen,
  onSelectSlot,
  onToggleMute,
  onCycleGraphics,
  onOpenMap,
  onOpenArmory,
  onLeaveMatch,
  onTouchMove,
  onTouchLook,
  onTouchAction,
  onTouchDrive,
}: BrHudProps) {
  const miniRef = useRef<HTMLCanvasElement | null>(null);
  const lookTouchRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const activeSlotObj = hud.slots[hud.activeSlot];
  const activeWeapon = activeSlotObj ? WEAPON_BY_ID[activeSlotObj.weaponId] : null;
  const reserve = activeWeapon && activeWeapon.ammoType !== 'none' ? hud.ammoBag[activeWeapon.ammoType] ?? 0 : 0;

  useEffect(() => {
    const canvas = miniRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const half = size / 2;
    const scale = 0.24; // px per meter for expanded 1560m 6-island map

    ctx.fillStyle = '#0f3040';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(half, half);
    const ox = hud.playerX;
    const oz = hud.playerZ;

    // All 6 islands from terrain.ts single source of truth
    for (const isl of ISLAND_DEFS) {
      ctx.fillStyle = isl.color;
      ctx.beginPath();
      ctx.arc((isl.x - ox) * scale, (isl.z - oz) * scale, isl.radius * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Roads
    ctx.strokeStyle = '#3b3f42';
    ctx.lineWidth = 2.4;
    for (const s of ROAD_SEGMENTS) {
      ctx.beginPath();
      ctx.moveTo((s.x1 - ox) * scale, (s.z1 - oz) * scale);
      ctx.lineTo((s.x2 - ox) * scale, (s.z2 - oz) * scale);
      ctx.stroke();
    }

    // Bridges
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.8;
    for (const b of BRIDGE_DEFS) {
      ctx.beginPath();
      ctx.moveTo((b.x1 - ox) * scale, (b.z1 - oz) * scale);
      ctx.lineTo((b.x2 - ox) * scale, (b.z2 - oz) * scale);
      ctx.stroke();
    }

    // Concrete building footprints
    ctx.fillStyle = '#94a3b8';
    for (const cb of CONCRETE_BUILDING_SITES) {
      ctx.fillRect((cb.x - ox) * scale - 2, (cb.z - oz) * scale - 2, 4, 4);
    }

    // Camp tent markers
    ctx.fillStyle = '#f97316';
    for (const ts of CAMP_TENT_SITES) {
      ctx.fillRect((ts.x - ox) * scale - 1.5, (ts.z - oz) * scale - 1.5, 3, 3);
    }

    if (hud.zone.enabled) {
      // Blue Zone circle
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        (hud.zone.centerX - ox) * scale,
        (hud.zone.centerZ - oz) * scale,
        Math.max(1, hud.zone.currentRadius * scale),
        0,
        Math.PI * 2,
      );
      ctx.stroke();

      // White Next Safe circle
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(
        (hud.zone.targetCenterX - ox) * scale,
        (hud.zone.targetCenterZ - oz) * scale,
        Math.max(1, hud.zone.targetRadius * scale),
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Vehicles
    ctx.fillStyle = '#f59e0b';
    for (const v of hud.minimapVehicles) {
      ctx.fillRect((v.x - ox) * scale - 2, (v.z - oz) * scale - 2, 4, 4);
    }

    // Nearby enemies/bots (subtle sonar ping within 68m)
    ctx.fillStyle = '#ef4444';
    for (const p of hud.minimapPlayers) {
      if (Math.hypot(p.x - ox, p.z - oz) > 68) continue;
      ctx.beginPath();
      ctx.arc((p.x - ox) * scale, (p.z - oz) * scale, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player heading arrow
    ctx.rotate(-hud.playerYaw);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [hud]);

  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const armorColors: Record<number, string> = { 0: 'text-stone-600', 1: 'text-emerald-400', 2: 'text-sky-400', 3: 'text-rose-400' };

  return (
    <div className="absolute inset-0 z-10 pointer-events-none select-none text-stone-100">
      {/* Damage flash vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ boxShadow: `inset 0 0 110px rgba(220,38,38,${hud.damageFlash * 0.7})` }}
        />
      )}

      {/* Subtle water immersion overlay */}
      {hud.inWater && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'linear-gradient(to top, rgba(8,145,178,0.28) 0%, rgba(14,116,144,0.08) 65%, transparent 100%)',
            boxShadow: 'inset 0 0 80px rgba(6,182,212,0.3)',
          }}
        />
      )}

      {/* Spawn reveal animation caption */}
      {hud.spawnAnimating && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 pointer-events-none z-20">
          <div className="px-4 py-1.5 bg-zinc-950/82 border border-lime-400/60 text-lime-300 font-mono text-xs font-bold tracking-widest uppercase shadow-xl">
            Spawning Into Map...
          </div>
        </div>
      )}

      {/* Top Left: Killfeed & Blue Zone Alert */}
      <div className="absolute top-3 left-3 space-y-2 max-w-md">
        <div className="flex items-center gap-1.5 pointer-events-auto flex-wrap">
          <div className="px-2 py-1 bg-white text-zinc-900 font-bold text-xs tracking-tight border border-red-600/40" style={{ fontFamily: "'Barlow Condensed', sans-serif" }}>
            AURA <span className="text-red-600">BOYES</span>
          </div>
          <button onClick={onOpenArmory} className="px-2.5 py-1.5 bg-zinc-950/80 border border-white/15 text-xs font-mono hover:border-red-500 flex items-center gap-1.5 cursor-pointer">
            <Backpack className="w-3.5 h-3.5 text-red-500" />
            <span className="hidden sm:inline">[I] Armory</span>
          </button>
          <button onClick={onOpenMap} className="px-2.5 py-1.5 bg-zinc-950/80 border border-white/15 text-xs font-mono hover:border-red-500 flex items-center gap-1.5 cursor-pointer">
            <MapIcon className="w-3.5 h-3.5 text-red-500" />
            <span className="hidden sm:inline">[M] Map</span>
          </button>
          <button
            onClick={() => {
              const next: GraphicsQuality = hud.graphicsQuality === 'low' ? 'medium' : hud.graphicsQuality === 'medium' ? 'high' : 'low';
              onCycleGraphics(next);
            }}
            className="px-2 py-1.5 bg-zinc-950/80 border border-white/15 text-[10px] font-mono uppercase hover:border-red-500 cursor-pointer text-white"
            title="Cycle graphics quality"
          >
            {hud.graphicsQuality === 'medium' ? 'MED' : hud.graphicsQuality.toUpperCase()}
          </button>
          <button onClick={onToggleMute} className="p-1.5 bg-zinc-950/80 border border-white/15 hover:border-red-500 cursor-pointer">
            {hud.muted ? <VolumeX className="w-3.5 h-3.5 text-stone-400" /> : <Volume2 className="w-3.5 h-3.5 text-red-500" />}
          </button>
          {onToggleFullscreen && (
            <button onClick={onToggleFullscreen} className="p-1.5 bg-zinc-950/80 border border-white/15 hover:border-red-500 cursor-pointer" title="Toggle Fullscreen">
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-white" /> : <Maximize2 className="w-3.5 h-3.5 text-white" />}
            </button>
          )}
          <button onClick={onLeaveMatch} className="px-2 py-1.5 bg-red-600/90 hover:bg-red-600 border border-red-500 text-xs font-mono flex items-center gap-1 cursor-pointer" title="Exit to Lobby">
            <LogOut className="w-3.5 h-3.5 text-white" />
            <span className="hidden sm:inline">Exit</span>
          </button>
        </div>

        <div className="inline-block text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 bg-zinc-950/82 border border-red-500/45 text-white">
          {hud.mode === 'explore' ? 'EXPLORE' : hud.mode === 'friendly' ? 'FRIENDLY' : 'BATTLE ROYALE'}
        </div>

        {hud.zone.enabled && hud.outsideZone && (
          <div className="bg-blue-950/90 border border-blue-400 px-3 py-1.5 text-xs font-mono text-blue-200 uppercase tracking-wider">
            Outside Blue Zone · Move {hud.distToSafe}m Safe
          </div>
        )}

        <div className="space-y-1">
          {hud.killFeed.map((k) => (
            <div key={k.id} className="text-[11px] font-mono bg-zinc-950/78 border-l-2 border-amber-400 px-2.5 py-1 text-stone-200">
              <span className="text-amber-300">{k.killerName}</span>{' '}
              <span className="text-stone-400">[{k.weaponName}{k.headshot ? ' HS' : ''}]</span>{' '}
              <span className="text-rose-300">{k.victimName}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Top Right: Alive / Kills / Zone Timer + Minimap */}
      <div className="absolute top-4 right-4 flex flex-col items-end gap-2">
        <div className="flex items-center gap-2 font-mono tabular-nums text-xs">
          <div className="bg-zinc-950/85 border border-white/12 px-2.5 py-1.5 flex items-center gap-2">
            <span className="text-stone-400">ALIVE</span>
            <span className="text-base font-bold text-white">{hud.aliveCount}</span>
          </div>
          <div className="bg-zinc-950/85 border border-white/12 px-2.5 py-1.5 flex items-center gap-2">
            <span className="text-stone-400">KILLS</span>
            <span className="text-base font-bold text-amber-400">{hud.kills}</span>
          </div>
        </div>
        <div className="bg-zinc-950/88 border border-white/14 p-1">
          <canvas ref={miniRef} width={152} height={152} className="block" />
          <div className="flex items-center justify-between text-[10px] font-mono tabular-nums px-1 pt-1 text-stone-300">
            {hud.zone.enabled ? (
              <>
                <span className={hud.zone.shrinking ? 'text-blue-400' : 'text-stone-300'}>
                  {hud.zone.shrinking ? `SHRINK P${hud.zone.phase}` : `ZONE P${hud.zone.phase}`}
                </span>
                <span>{Math.ceil(hud.zone.timeRemainingSec)}s</span>
              </>
            ) : (
              <>
                <span className="text-emerald-400">FREE ROAM</span>
                <span>{Math.round(hud.playerX)},{Math.round(hud.playerZ)}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Center Dynamic Crosshair & Hitmarker */}
      {!hud.inVehicle && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="relative w-12 h-12 flex items-center justify-center">
            <div className="w-1 h-1 bg-amber-300 rounded-full" />
            <div className={`absolute w-[1.5px] h-2.5 bg-white/90 ${hud.ads ? '-translate-y-2' : '-translate-y-3'}`} />
            <div className={`absolute w-[1.5px] h-2.5 bg-white/90 ${hud.ads ? 'translate-y-2' : 'translate-y-3'}`} />
            <div className={`absolute h-[1.5px] w-2.5 bg-white/90 ${hud.ads ? '-translate-x-2' : '-translate-x-3'}`} />
            <div className={`absolute h-[1.5px] w-2.5 bg-white/90 ${hud.ads ? 'translate-x-2' : 'translate-x-3'}`} />
            {hud.hitmarkerTimer > 0 && (
              <div className={`absolute text-xl font-bold leading-none ${hud.hitmarkerKill ? 'text-rose-400' : hud.hitmarkerHeadshot ? 'text-amber-400' : 'text-white'}`}>
                ✕
              </div>
            )}
          </div>
        </div>
      )}

      {/* Nearby Interact Prompt / Reload / Heal Progress */}
      <div className="absolute bottom-36 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
        {hud.reloading && (
          <div className="w-44 bg-zinc-950/88 border border-amber-400/50 p-1.5 text-center">
            <div className="text-[10px] font-mono text-amber-300 uppercase mb-1">Reloading...</div>
            <div className="h-1 bg-zinc-800 overflow-hidden">
              <div className="h-full bg-amber-400" style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }} />
            </div>
          </div>
        )}
        {hud.healing && (
          <div className="w-44 bg-zinc-950/88 border border-emerald-400/50 p-1.5 text-center">
            <div className="text-[10px] font-mono text-emerald-300 uppercase mb-1">Using {hud.healing}...</div>
            <div className="h-1 bg-zinc-800 overflow-hidden">
              <div className="h-full bg-emerald-400" style={{ width: `${Math.round(hud.healProgress * 100)}%` }} />
            </div>
          </div>
        )}
        {hud.nearbyPrompt && (
          <div className="flex items-center gap-2 bg-zinc-950/88 border border-amber-400/60 px-3 py-1.5 text-xs font-mono pointer-events-auto">
            <span className="bg-amber-500 text-zinc-950 font-bold px-1.5 py-0.5">{hud.nearbyPrompt.key}</span>
            <span className="text-white">{hud.nearbyPrompt.label}</span>
          </div>
        )}
        {!hud.pointerLocked && !hud.inVehicle && !isTouchDevice && (
          <div className="text-[11px] font-mono text-stone-300 bg-zinc-950/75 border border-white/10 px-3 py-1">
            Click viewport to lock mouse aim
          </div>
        )}
      </div>

      {/* Bottom Center: Vitals, Armor Lv1-3, Stance, Weapons & Vehicle Speed */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[min(96vw,540px)] space-y-2 pointer-events-auto">
        {hud.inVehicle && (
          <div className="flex items-center justify-center gap-3 bg-zinc-950/85 border border-amber-400/40 px-4 py-1.5 font-mono text-xs tabular-nums mx-auto w-fit">
            <span className="text-amber-400 uppercase">{hud.vehicleKind?.replace(/_/g, ' ')}</span>
            <span className="text-lg font-bold text-white">{hud.vehicleSpeedKmh}</span>
            <span className="text-stone-400">KM/H</span>
          </div>
        )}

        {/* Active weapon ammo + Health + Armor bar */}
        <div className="bg-zinc-950/86 border border-white/12 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-xs font-mono">
              <div className={`flex items-center gap-1 ${armorColors[hud.helmetLv]}`}>
                <Shield className="w-3.5 h-3.5" />
                <span>H{hud.helmetLv}</span>
              </div>
              <div className={`flex items-center gap-1 ${armorColors[hud.vestLv]}`}>
                <Shield className="w-3.5 h-3.5" />
                <span>V{hud.vestLv}</span>
              </div>
              <span className="text-amber-400 uppercase">{hud.stance}</span>
            </div>
            <div className="flex items-center gap-2 font-mono tabular-nums">
              {activeWeapon && (
                <>
                  <span className="text-[10px] text-amber-400 border border-amber-400/35 px-1.5 py-0.5">
                    RNG {hud.activeWeaponRange}m
                  </span>
                  <span className="text-xs text-stone-300">{activeWeapon.name}</span>
                  {activeWeapon.category === 'bat' ? (
                    <span className="text-sm font-bold text-amber-400">MELEE</span>
                  ) : (
                    <span className="text-base font-bold text-white">
                      {activeSlotObj?.mag ?? 0} <span className="text-xs text-stone-400">/ {reserve}</span>
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Heart className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <div className="flex-1 h-2.5 bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${hpPct < 30 ? 'bg-rose-500' : 'bg-stone-100'}`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <span className="w-8 text-right text-xs font-mono tabular-nums text-white">{hud.hp}</span>
            </div>
            {hud.boost > 0 && (
              <div className="h-1 bg-zinc-800 overflow-hidden ml-5 mr-10">
                <div className="h-full bg-amber-400" style={{ width: `${hud.boost}%` }} />
              </div>
            )}
          </div>
        </div>

        {/* 4 Weapon Slots (MG / Minigun / Pistol / Bat) */}
        <div className="grid grid-cols-4 gap-1.5">
          {[0, 1, 2, 3].map((idx) => {
            const slot = hud.slots[idx];
            const w = slot ? WEAPON_BY_ID[slot.weaponId] : null;
            const active = hud.activeSlot === idx;
            return (
              <button
                key={idx}
                onClick={() => onSelectSlot(idx)}
                className={`text-left px-2 py-1.5 border text-[11px] font-mono cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-500/22 border-amber-400 text-white'
                    : 'bg-zinc-950/82 border-white/10 text-stone-400 hover:text-stone-200'
                }`}
              >
                <div className="flex justify-between text-[9px] text-amber-400">
                  <span>[{idx + 1}]</span>
                  <span>{w?.category.toUpperCase() ?? 'EMPTY'}</span>
                </div>
                <div className="truncate font-sans font-medium text-xs">{w?.name ?? '—'}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Desktop Controls Legend + Skill Hotkey */}
      {!isTouchDevice && (
        <div className="hidden lg:flex flex-col items-end gap-2 absolute bottom-4 right-4">
          <button
            type="button"
            onClick={() => onTouchAction('skill')}
            disabled={hud.skillCooldown > 0}
            className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2 bg-white text-zinc-900 border-2 shadow-lg font-bold text-xs game-btn disabled:opacity-65"
            style={{
              borderColor: hud.skillAccentHex,
              boxShadow: hud.skillCooldown <= 0 ? `0 0 18px ${hud.skillAccentHex}55` : undefined,
            }}
          >
            <Zap className="w-4 h-4" style={{ color: hud.skillAccentHex }} />
            <span>[G] {hud.skillShortLabel}</span>
            {hud.skillCooldown > 0 && (
              <span className="font-mono tabular-nums text-zinc-500">{hud.skillCooldown.toFixed(1)}s</span>
            )}
          </button>
          <div className="text-[10px] font-mono text-stone-300 bg-zinc-950/78 border border-white/12 px-2.5 py-1.5 leading-relaxed">
            <div>WASD Move · Shift Run · G Skill</div>
            <div>C Sit · Z Lay · X Roll · Space Jump</div>
            <div>LMB Fire · RMB ADS · R Reload · F Car</div>
          </div>
        </div>
      )}

      {/* Touch Controls (shown on phones/tablets even in wide 16:9 landscape!) */}
      {isTouchDevice && !hud.inVehicle && (
        <>
          {/* Mobile Touch Look Surface (Right Half) */}
          <div
            className="absolute inset-y-20 right-0 w-1/2 pointer-events-auto touch-none"
            onPointerDown={(e) => {
              if (e.target !== e.currentTarget) return;
              lookTouchRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
            }}
            onPointerMove={(e) => {
              const cur = lookTouchRef.current;
              if (!cur || cur.id !== e.pointerId) return;
              onTouchLook(e.clientX - cur.x, e.clientY - cur.y);
              cur.x = e.clientX;
              cur.y = e.clientY;
            }}
            onPointerUp={() => { lookTouchRef.current = null; }}
            onPointerCancel={() => { lookTouchRef.current = null; }}
          />

          {/* Left Thumb: Sprint + Virtual Joystick */}
          <div className="absolute bottom-20 left-3 flex flex-col items-start gap-2 pointer-events-auto z-20">
            <button
              type="button"
              onPointerDown={() => onTouchMove(0, -1)}
              onPointerUp={() => onTouchMove(0, 0)}
              onPointerCancel={() => onTouchMove(0, 0)}
              className="px-3.5 py-2.5 min-h-[44px] bg-amber-500/90 active:bg-amber-400 text-zinc-950 font-bold text-xs border border-white/70 shadow-lg touch-none"
            >
              RUN
            </button>
            <VirtualJoystick onMove={onTouchMove} />
          </div>

          {/* Right Thumb: Fire, Skill, Use/Car, Heal, ADS, Reload, Jump & Stance */}
          <div className="absolute bottom-20 right-3 flex flex-col items-end gap-2 pointer-events-auto z-20">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onTouchAction('interact')}
                className={`min-w-[56px] min-h-[48px] px-2.5 rounded-full font-bold text-[10px] border-2 shadow-lg active:scale-95 transition-transform touch-none ${
                  hud.nearbyPrompt
                    ? 'bg-amber-400 text-zinc-950 border-white animate-pulse'
                    : 'bg-zinc-900/85 text-white border-white/50'
                }`}
              >
                {hud.nearbyPrompt?.key === 'F' ? 'CAR' : 'USE'}
              </button>
              <button
                type="button"
                onClick={() => onTouchAction('skill')}
                disabled={hud.skillCooldown > 0}
                className="w-14 h-14 rounded-full bg-white text-zinc-900 font-bold text-[10px] border-2 shadow-lg flex flex-col items-center justify-center disabled:opacity-65 active:scale-95 transition-transform touch-none"
                style={{
                  borderColor: hud.skillAccentHex,
                  boxShadow: hud.skillCooldown <= 0 ? `0 0 18px ${hud.skillAccentHex}88` : undefined,
                }}
              >
                <Zap className="w-4 h-4" style={{ color: hud.skillAccentHex }} />
                <span className="leading-none mt-0.5">{hud.skillCooldown > 0 ? `${hud.skillCooldown.toFixed(0)}s` : hud.skillShortLabel}</span>
              </button>
              <button
                type="button"
                onPointerDown={() => onTouchAction('fireStart')}
                onPointerUp={() => onTouchAction('fireEnd')}
                onPointerCancel={() => onTouchAction('fireEnd')}
                className="w-18 h-18 rounded-full bg-red-600 text-white font-bold text-sm border-2 border-white shadow-xl active:scale-95 transition-transform touch-none"
              >
                FIRE
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              <button type="button" onClick={() => onTouchAction('heal')} className="min-w-[46px] min-h-[44px] px-2 bg-emerald-600/90 text-white font-bold border border-emerald-200/70 text-[10px] touch-none">HEAL</button>
              <button type="button" onClick={() => onTouchAction('adsToggle')} className="min-w-[46px] min-h-[44px] px-2 bg-white/90 text-zinc-900 font-bold border border-zinc-300 text-[10px] touch-none">ADS</button>
              <button type="button" onClick={() => onTouchAction('reload')} className="min-w-[46px] min-h-[44px] px-2 bg-white/90 text-zinc-900 font-bold border border-zinc-300 text-[10px] touch-none">RLD</button>
              <button type="button" onClick={() => onTouchAction('jump')} className="min-w-[46px] min-h-[44px] px-2 bg-white/90 text-zinc-900 font-bold border border-zinc-300 text-[10px] touch-none">JMP</button>
              <button type="button" onClick={() => onTouchAction('sit')} className="min-w-[46px] min-h-[44px] px-2 bg-zinc-950/85 text-white border border-white/30 text-[10px] touch-none">SIT</button>
              <button type="button" onClick={() => onTouchAction('lay')} className="min-w-[46px] min-h-[44px] px-2 bg-zinc-950/85 text-white border border-white/30 text-[10px] touch-none">LAY</button>
              <button type="button" onClick={() => onTouchAction('roll')} className="min-w-[46px] min-h-[44px] px-2 bg-zinc-950/85 text-white border border-white/30 text-[10px] touch-none col-span-2">ROLL</button>
            </div>
          </div>
        </>
      )}

      {/* Vehicle Touch Controls (dedicated steering & pedals when driving on mobile) */}
      {isTouchDevice && hud.inVehicle && (
        <>
          <div className="absolute bottom-24 left-4 flex items-center gap-2.5 pointer-events-auto z-20">
            <button
              type="button"
              onPointerDown={() => onTouchDrive?.('left', true)}
              onPointerUp={() => onTouchDrive?.('left', false)}
              onPointerCancel={() => onTouchDrive?.('left', false)}
              className="w-16 h-16 rounded-full bg-zinc-950/85 active:bg-amber-500 active:text-zinc-950 text-white font-bold text-lg border-2 border-white/70 shadow-xl touch-none"
            >
              ◀
            </button>
            <button
              type="button"
              onPointerDown={() => onTouchDrive?.('right', true)}
              onPointerUp={() => onTouchDrive?.('right', false)}
              onPointerCancel={() => onTouchDrive?.('right', false)}
              className="w-16 h-16 rounded-full bg-zinc-950/85 active:bg-amber-500 active:text-zinc-950 text-white font-bold text-lg border-2 border-white/70 shadow-xl touch-none"
            >
              ▶
            </button>
          </div>

          <div className="absolute bottom-24 right-4 flex flex-col items-end gap-2 pointer-events-auto z-20">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onTouchAction('interact')}
                className="min-h-[46px] px-4 bg-white text-zinc-950 font-bold text-xs border-2 border-red-600 shadow-lg touch-none"
              >
                EXIT CAR
              </button>
              <button
                type="button"
                onPointerDown={() => onTouchDrive?.('handbrake', true)}
                onPointerUp={() => onTouchDrive?.('handbrake', false)}
                onPointerCancel={() => onTouchDrive?.('handbrake', false)}
                className="min-h-[46px] px-4 bg-amber-500/95 active:bg-amber-400 text-zinc-950 font-bold text-xs border-2 border-white/80 shadow-lg touch-none"
              >
                DRIFT
              </button>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onPointerDown={() => onTouchDrive?.('brake', true)}
                onPointerUp={() => onTouchDrive?.('brake', false)}
                onPointerCancel={() => onTouchDrive?.('brake', false)}
                className="w-18 h-16 bg-red-600/95 active:bg-red-500 text-white font-bold text-xs border-2 border-white shadow-xl touch-none"
              >
                BRAKE
                <div className="text-[9px] font-normal opacity-90">REV</div>
              </button>
              <button
                type="button"
                onPointerDown={() => onTouchDrive?.('gas', true)}
                onPointerUp={() => onTouchDrive?.('gas', false)}
                onPointerCancel={() => onTouchDrive?.('gas', false)}
                className="w-20 h-20 bg-lime-500 active:bg-lime-400 text-zinc-950 font-bold text-sm border-2 border-white shadow-xl touch-none"
              >
                GAS
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
