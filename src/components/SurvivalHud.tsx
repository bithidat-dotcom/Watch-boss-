import { useEffect, useRef, useState } from 'react';
import {
  Armchair,
  Backpack,
  BookOpen,
  Compass,
  Eye,
  Hammer,
  Map as MapIcon,
  Moon,
  Pause,
  Settings,
  Smartphone,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { HOTBAR_SLOTS, ITEMS, MISSIONS } from '../game/catalog';
import { formatClock } from '../game/survival';
import { groundHeightAt, WATER_LEVEL } from '../game/terrain';
import type { ActiveModal, HudSnapshot } from '../game/types';
import { ItemIcon } from './ItemIcon';

interface SurvivalHudProps {
  hud: HudSnapshot;
  onOpenModal: (m: ActiveModal) => void;
  onSelectHotbar: (idx: number) => void;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onToggleSit: () => void;
  onSleep: () => void;
  onToggleTouchControls: () => void;
  onZoomDelta: (delta: number) => void;
  onPause: () => void;
  onCancelBuild: () => void;
  onRotateBuild: () => void;
  onTouchMove: (x: number, z: number, sprint: boolean) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onTouchJump: () => void;
  onTouchInteract: () => void;
  onTouchAttack: () => void;
}

function VitalBar({
  label,
  value,
  max,
  color,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const low = pct < 26;
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 text-[10px] uppercase tracking-[0.12em] text-[#d7d0c0] font-semibold hud-text-shadow">
        {label}
      </span>
      <div className="relative h-2.5 w-28 sm:w-32 bg-[#0c110f]/90 border border-[#efe8d8]/20 overflow-hidden rounded-[2px]">
        <div
          className="absolute inset-y-0 left-0 opacity-40 transition-all duration-700"
          style={{ width: `${pct}%`, backgroundColor: '#efe8d8' }}
        />
        <div
          className="absolute inset-y-0 left-0 transition-all duration-150"
          style={{ width: `${pct}%`, backgroundColor: low ? '#d64c3d' : color }}
        />
      </div>
      <span className="w-7 text-right text-[11px] font-mono tabular-nums text-[#efe8d8] hud-text-shadow">
        {Math.round(value)}
      </span>
    </div>
  );
}

function Minimap({ hud }: { hud: HudSnapshot }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const half = size / 2;
    const range = 72;

    ctx.fillStyle = '#183d4a';
    ctx.fillRect(0, 0, size, size);

    const step = 6;
    for (let py = 0; py < size; py += step) {
      for (let px = 0; px < size; px += step) {
        const wx = hud.playerX + ((px - half) / half) * range;
        const wz = hud.playerZ + ((py - half) / half) * range;
        const h = groundHeightAt(wx, wz);
        if (h < WATER_LEVEL - 0.1) continue;
        if (h < WATER_LEVEL + 2.0) ctx.fillStyle = '#c4b183';
        else if (h > 19.8) ctx.fillStyle = '#dde4e8';
        else if (h > 13.5) ctx.fillStyle = '#737673';
        else if (h > 5) ctx.fillStyle = '#385835';
        else ctx.fillStyle = '#4e7542';
        ctx.fillRect(px, py, step, step);
      }
    }

    hud.minimapEntities.forEach((ent) => {
      const mx = half + ((ent.x - hud.playerX) / range) * half;
      const my = half + ((ent.z - hud.playerZ) / range) * half;
      if (mx < 3 || mx > size - 3 || my < 3 || my > size - 3) return;
      if (ent.kind === 'landmark') {
        ctx.fillStyle = '#d99b43';
        ctx.fillRect(mx - 3, my - 3, 6, 6);
      } else if (ent.kind === 'structure') {
        ctx.fillStyle = '#efe8d8';
        ctx.fillRect(mx - 2.5, my - 2.5, 5, 5);
      } else if (ent.kind === 'enemy') {
        ctx.fillStyle = '#df4d3a';
        ctx.beginPath();
        ctx.arc(mx, my, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'doc') {
        ctx.fillStyle = '#57c9b8';
        ctx.beginPath();
        ctx.arc(mx, my, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'companion') {
        ctx.fillStyle = '#6fe0cf';
        ctx.beginPath();
        ctx.arc(mx, my, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'marker') {
        ctx.fillStyle = '#f5cb82';
        ctx.fillRect(mx - 2.5, my - 2.5, 5, 5);
      } else if (ent.kind === 'wildlife') {
        ctx.fillStyle = '#d6c89d';
        ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
      }
    });

    // Player heading arrow at center
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-hud.playerYaw);
    ctx.fillStyle = '#f5f1e6';
    ctx.strokeStyle = '#0c110f';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud.playerX, hud.playerZ, hud.playerYaw, hud.minimapEntities]);

  return (
    <canvas
      ref={canvasRef}
      width={118}
      height={118}
      className="block rounded border border-[#efe8d8]/30 bg-[#101614]"
    />
  );
}

function VirtualJoystick({
  onMove,
}: {
  onMove: (x: number, z: number, sprint: boolean) => void;
}) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const maxR = 42;

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    const normX = dx / maxR;
    const normZ = dy / maxR;
    const mag = Math.hypot(normX, normZ);
    onMove(normX, normZ, mag > 0.84);
  };

  const reset = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0, false);
  };

  return (
    <div
      ref={padRef}
      role="application"
      aria-label="Virtual movement joystick"
      onPointerDown={(e) => {
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        reset();
      }}
      onPointerCancel={reset}
      className="pointer-events-auto relative w-28 h-28 rounded-full bg-[#101614]/78 border border-[#efe8d8]/28 touch-none flex items-center justify-center"
    >
      <div className="w-12 h-12 rounded-full border border-[#efe8d8]/14 pointer-events-none" />
      <div
        className="w-11 h-11 rounded-full bg-[#d99b43]/90 border-2 border-[#efe8d8]/80 pointer-events-none absolute"
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
    </div>
  );
}

export function SurvivalHud({
  hud,
  onOpenModal,
  onSelectHotbar,
  onToggleCamera,
  onToggleMute,
  onToggleSit,
  onSleep,
  onToggleTouchControls,
  onZoomDelta,
  onPause,
  onCancelBuild,
  onRotateBuild,
  onTouchMove,
  onTouchLook,
  onTouchJump,
  onTouchInteract,
  onTouchAttack,
}: SurvivalHudProps) {
  const lookRef = useRef<{ id: number | null; x: number; y: number }>({
    id: null,
    x: 0,
    y: 0,
  });

  const activeMission = MISSIONS.find((m) => m.id === hud.activeMissionId) ?? MISSIONS[0];
  const missionVal = hud.missionsProgress[activeMission.id] ?? 0;
  const headingDeg = Math.round(((((-hud.playerYaw * 180) / Math.PI) % 360) + 360) % 360);
  const cardinal =
    headingDeg < 23 || headingDeg >= 338
      ? 'N'
      : headingDeg < 68
        ? 'NE'
        : headingDeg < 113
          ? 'E'
          : headingDeg < 158
            ? 'SE'
            : headingDeg < 203
              ? 'S'
              : headingDeg < 248
                ? 'SW'
                : headingDeg < 293
                  ? 'W'
                  : 'NW';

  const weatherLabel =
    hud.weather === 'sunny'
      ? 'Clear'
      : hud.weather === 'fog'
        ? 'Foggy'
        : hud.weather === 'rain'
          ? 'Rain'
          : 'Storm';

  const lowHp = hud.vitals.health < 28;
  const vignetteOpacity = Math.max(hud.damageFlash * 0.55, lowHp ? 0.35 : 0);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Touch camera look surface on right half when touch controls are enabled */}
      {hud.touchControlsEnabled && (
        <div
          aria-label="Touch camera look area"
          onPointerDown={(e) => {
            if (e.target !== e.currentTarget) return;
            lookRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (lookRef.current.id !== e.pointerId) return;
            const dx = e.clientX - lookRef.current.x;
            const dy = e.clientY - lookRef.current.y;
            lookRef.current.x = e.clientX;
            lookRef.current.y = e.clientY;
            onTouchLook(dx, dy);
          }}
          onPointerUp={(e) => {
            if (lookRef.current.id === e.pointerId) lookRef.current.id = null;
          }}
          onPointerCancel={() => {
            lookRef.current.id = null;
          }}
          className="pointer-events-auto absolute top-16 bottom-24 right-0 w-1/2 touch-none"
        />
      )}

      {/* Damage / critical low HP peripheral vignette */}
      {vignetteOpacity > 0.02 && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            opacity: vignetteOpacity,
            boxShadow: 'inset 0 0 120px 32px rgba(190, 42, 32, 0.85)',
          }}
        />
      )}

      {/* Center reticle */}
      <div
        className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full border border-[#efe8d8]/85"
        style={{ boxShadow: '0 0 4px rgba(0,0,0,0.85)' }}
      />

      {/* World-projected interaction prompt */}
      {hud.prompt && hud.prompt.visible && (
        <div
          className="pointer-events-none fixed -translate-x-1/2 -translate-y-full px-3 py-1.5 rounded bg-[#101614]/92 border border-[#d99b43]/60 text-[#efe8d8]"
          style={{
            left: Math.max(90, Math.min(window.innerWidth - 90, hud.prompt.screenX)),
            top: Math.max(70, Math.min(window.innerHeight - 100, hud.prompt.screenY)),
          }}
        >
          <div className="flex items-center gap-2 whitespace-nowrap text-xs">
            <span className="font-mono font-semibold text-[#d99b43]">[{hud.prompt.key}]</span>
            <span className="font-semibold">{hud.prompt.label}</span>
          </div>
          {hud.prompt.detail && (
            <div className="text-[11px] text-[#c7c0b0]">{hud.prompt.detail}</div>
          )}
        </div>
      )}

      {/* Top-left: Vitals + Time/Weather + Temperature + Companion */}
      <div className="absolute top-3 left-3 sm:top-4 sm:left-4 flex flex-col gap-1.5">
        <div className="bg-[#101614]/88 border border-[#efe8d8]/18 rounded px-3 py-2 flex flex-col gap-1">
          <VitalBar label="Health" value={hud.vitals.health} max={hud.vitals.maxHealth} color="#c94f3d" />
          <VitalBar label="Stamina" value={hud.vitals.stamina} max={hud.vitals.maxStamina} color="#d9a143" />
          <VitalBar label="Hunger" value={hud.vitals.hunger} max={hud.vitals.maxHunger} color="#7ea84c" />
          <VitalBar label="Thirst" value={hud.vitals.thirst} max={hud.vitals.maxThirst} color="#4d9bb8" />
          <VitalBar label="Energy" value={hud.vitals.energy} max={hud.vitals.maxEnergy} color="#7ab882" />
        </div>
        <div className="bg-[#101614]/86 border border-[#efe8d8]/15 rounded px-3 py-1.5 text-[11px] text-[#e6dfd0] flex items-center gap-2 tabular-nums whitespace-nowrap">
          <span className="font-mono font-semibold text-[#d99b43]">Day {hud.day}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{formatClock(hud.timeOfDay)}</span>
          <span aria-hidden="true">·</span>
          <span>{weatherLabel}</span>
          <span aria-hidden="true">·</span>
          <span
            className={`font-mono ${
              hud.vitals.temperatureC <= 4
                ? 'text-[#6ec6eb]'
                : hud.nearCampfire
                  ? 'text-[#ef9f48]'
                  : 'text-[#e6dfd0]'
            }`}
          >
            {hud.vitals.temperatureC}°C
          </span>
          {hud.inWater && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#69bddb]">Swim</span>
            </>
          )}
          {hud.isSitting && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#84cf7a]">Sitting</span>
            </>
          )}
          {hud.isSleeping && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#d99b43]">Sleeping</span>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenModal('companion');
          }}
          className="pointer-events-auto self-start bg-[#101614]/86 hover:bg-[#1b2420] border border-[#efe8d8]/16 hover:border-[#d99b43]/60 rounded px-3 py-1 text-[11px] text-[#efe8d8] flex items-center gap-2 tabular-nums transition-colors"
        >
          <span className="font-semibold text-[#6fe0cf]">{hud.companion.name}</span>
          <span className="text-[#a7a08f]">
            {hud.companion.isSitting
              ? 'By Fire'
              : hud.companion.isGathering
                ? 'Gathering'
                : hud.companion.mode}
          </span>
          <span className="font-mono text-[#c7c0b0]">{hud.companion.distance}m</span>
          <span className="font-mono text-[#d99b43]">[G]</span>
        </button>
      </div>

      {/* Top-center: Compass + Active Objective */}
      <div className="hidden lg:flex absolute top-4 left-1/2 -translate-x-1/2 flex-col items-center gap-1">
        <div className="bg-[#101614]/88 border border-[#efe8d8]/18 rounded px-4 py-1.5 flex items-center gap-3 text-xs whitespace-nowrap">
          <Compass className="w-3.5 h-3.5 text-[#d99b43]" />
          <span className="font-mono font-semibold text-[#efe8d8] tabular-nums w-12 text-center">
            {cardinal} {headingDeg}°
          </span>
          <span aria-hidden="true" className="text-[#efe8d8]/30">|</span>
          <span
            className={`font-medium ${
              hud.zoneKind === 'safe'
                ? 'text-[#7ec482]'
                : hud.zoneKind === 'danger'
                  ? 'text-[#e06c55]'
                  : 'text-[#d9d2c2]'
            }`}
          >
            {hud.zoneLabel}
          </span>
        </div>
        <div className="bg-[#101614]/82 border border-[#efe8d8]/14 rounded px-3 py-0.5 text-[11px] text-[#efe8d8]">
          {activeMission.title}:{' '}
          {activeMission.objective.replace(
            /\(\d+\/\d+\)/,
            `(${Math.min(missionVal, activeMission.targetCount)}/${activeMission.targetCount})`,
          )}
        </div>
      </div>

      {/* Top-right: Utility buttons */}
      <div className="pointer-events-auto absolute top-3 right-3 sm:top-4 sm:right-4 flex flex-wrap justify-end max-w-[230px] sm:max-w-none items-center gap-1.5">
        {[
          { label: 'Inventory', key: 'I', icon: Backpack, onClick: () => onOpenModal('inventory') },
          { label: 'Crafting', key: 'C', icon: Wrench, onClick: () => onOpenModal('crafting') },
          { label: 'Build', key: 'B', icon: Hammer, onClick: () => onOpenModal('crafting') },
          { label: 'Map', key: 'M', icon: MapIcon, onClick: () => onOpenModal('map') },
          { label: 'Journal', key: 'J', icon: BookOpen, onClick: () => onOpenModal('journal') },
          { label: 'Companion', key: 'G', icon: Users, onClick: () => onOpenModal('companion') },
          { label: 'Sit', key: 'X', icon: Armchair, onClick: onToggleSit },
          { label: 'Sleep', key: 'T', icon: Moon, onClick: onSleep },
          { label: `Camera (${hud.cameraMode === 'first' ? '1st' : '3rd'})`, key: 'V', icon: Eye, onClick: onToggleCamera },
          { label: 'Touch Controls', key: '', icon: Smartphone, onClick: onToggleTouchControls },
          { label: 'Settings', key: '', icon: Settings, onClick: () => onOpenModal('settings') },
          { label: hud.muted ? 'Unmute' : 'Mute', key: '', icon: hud.muted ? VolumeX : Volume2, onClick: onToggleMute },
          { label: 'Pause', key: 'Esc', icon: Pause, onClick: onPause },
        ].map((btn) => {
          const Icon = btn.icon;
          const highlighted =
            (btn.label === 'Sit' && hud.isSitting) ||
            (btn.label === 'Sleep' && hud.isSleeping) ||
            (btn.label === 'Touch Controls' && hud.touchControlsEnabled);
          return (
            <button
              key={btn.label}
              type="button"
              tabIndex={-1}
              title={btn.key ? `${btn.label} (${btn.key})` : btn.label}
              aria-label={btn.label}
              onClick={(e) => {
                e.currentTarget.blur();
                btn.onClick();
              }}
              className={`w-9 h-9 flex items-center justify-center rounded border transition-colors ${
                highlighted
                  ? 'bg-[#2a2419] border-[#d99b43] text-[#d99b43]'
                  : 'bg-[#101614]/88 hover:bg-[#232f2a] border-[#efe8d8]/22 text-[#efe8d8]'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}
      </div>

      {/* Bottom-left: Minimap (shifts up above joystick if touch controls active) */}
      <div
        className={`hidden sm:flex absolute left-4 flex-col gap-1 pointer-events-auto ${
          hud.touchControlsEnabled ? 'bottom-36' : 'bottom-4'
        }`}
      >
        <button
          type="button"
          aria-label="Open island map"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenModal('map');
          }}
          className="rounded overflow-hidden hover:border-[#d99b43] transition-colors"
        >
          <Minimap hud={hud} />
        </button>
      </div>

      {/* Pickup & quest toasts */}
      <div className="pointer-events-none absolute bottom-24 right-4 flex flex-col items-end gap-1.5">
        {hud.toasts.map((t) => (
          <div
            key={t.id}
            className="bg-[#101614]/92 border border-[#efe8d8]/20 rounded px-3 py-1.5 text-xs text-[#efe8d8] flex items-center gap-2 max-w-xs"
          >
            <span
              className={`font-semibold ${
                t.tone === 'warn'
                  ? 'text-[#e06c55]'
                  : t.tone === 'quest'
                    ? 'text-[#d99b43]'
                    : t.tone === 'lore'
                      ? 'text-[#6ccbb8]'
                      : t.tone === 'heal'
                        ? 'text-[#89cc7a]'
                        : 'text-[#efe8d8]'
              }`}
            >
              {t.label}
            </span>
            {t.qty !== undefined && (
              <span className="font-mono tabular-nums text-[#d99b43]">+{t.qty}</span>
            )}
          </div>
        ))}
      </div>

      {/* Build mode banner */}
      {hud.buildMode && (
        <div className="pointer-events-auto absolute bottom-24 left-1/2 -translate-x-1/2 bg-[#101614]/94 border border-[#d99b43]/70 rounded px-4 py-2 flex items-center gap-3 text-xs whitespace-nowrap">
          <span className="text-[#d99b43] font-semibold">
            Placing: {ITEMS[`bp_${hud.buildMode}`]?.name ?? hud.buildMode}
          </span>
          <span className={hud.buildValid ? 'text-[#6fe0cf]' : 'text-[#e06c55]'}>
            {hud.buildValid ? 'Valid' : 'Blocked'}
          </span>
          <button
            type="button"
            onClick={onRotateBuild}
            className="px-2.5 py-1 bg-white/10 hover:bg-white/20 rounded text-[#efe8d8]"
          >
            Rotate [R]
          </button>
          <button
            type="button"
            disabled={!hud.buildValid}
            onClick={onTouchAttack}
            className="px-2.5 py-1 bg-[#d99b43] disabled:opacity-45 text-[#101614] font-semibold rounded"
          >
            Place
          </button>
          <button
            type="button"
            onClick={onCancelBuild}
            className="px-2.5 py-1 bg-white/10 hover:bg-white/20 rounded text-[#efe8d8]"
          >
            Cancel [Q]
          </button>
        </div>
      )}

      {/* Bottom-center: Hotbar */}
      <div className="pointer-events-auto absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1 sm:gap-1.5 bg-[#101614]/90 border border-[#efe8d8]/20 rounded p-1.5">
        {Array.from({ length: HOTBAR_SLOTS }).map((_, idx) => {
          const slot = hud.inventory[idx];
          const def = slot ? ITEMS[slot.itemId] : null;
          const active = hud.hotbarIndex === idx;
          return (
            <button
              key={idx}
              type="button"
              tabIndex={-1}
              aria-label={`Hotbar slot ${idx + 1}${def ? `: ${def.name}` : ''}`}
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectHotbar(idx);
              }}
              className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded flex items-center justify-center border transition-colors ${
                active
                  ? 'bg-[#2a2419] border-[#d99b43]'
                  : 'bg-[#171f1c] border-[#efe8d8]/12 hover:border-[#efe8d8]/35'
              }`}
            >
              <span className="absolute top-0.5 left-1 text-[9px] font-mono text-[#a7a08f]">
                {idx + 1}
              </span>
              {def && <ItemIcon icon={def.icon} color={def.color} size={24} />}
              {slot && slot.qty > 1 && (
                <span className="absolute bottom-0.5 right-1 text-[10px] font-mono font-semibold tabular-nums text-[#efe8d8]">
                  {slot.qty}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Mobile / Touch Virtual Joystick & Action Buttons (>= 44px targets) */}
      {hud.touchControlsEnabled && (
        <>
          <div className="absolute bottom-20 sm:bottom-5 left-3 sm:left-5">
            <VirtualJoystick onMove={onTouchMove} />
          </div>
          <div className="pointer-events-auto absolute bottom-20 sm:bottom-5 right-3 sm:right-5 flex flex-col items-end gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => onZoomDelta(-1.2)}
                className="w-11 h-11 flex items-center justify-center rounded bg-[#101614]/88 border border-[#efe8d8]/28 text-[#efe8d8]"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => onZoomDelta(1.2)}
                className="w-11 h-11 flex items-center justify-center rounded bg-[#101614]/88 border border-[#efe8d8]/28 text-[#efe8d8]"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onTouchInteract}
                className="h-11 min-w-14 px-4 rounded bg-[#d99b43] text-[#101614] text-xs font-bold"
              >
                Use [E]
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onTouchAttack}
                className="h-11 min-w-14 px-3.5 rounded bg-[#101614]/88 border border-[#efe8d8]/30 text-xs font-semibold text-[#efe8d8]"
              >
                Act
              </button>
              <button
                type="button"
                onClick={onTouchJump}
                className="h-11 min-w-14 px-3.5 rounded bg-[#101614]/88 border border-[#efe8d8]/30 text-xs font-semibold text-[#efe8d8]"
              >
                Jump
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
