import { useState } from 'react';
import { X, Shield, Heart } from 'lucide-react';
import type { BrHudSnapshot } from '../game/brWorld';
import {
  AMMO_TYPES,
  CATEGORY_LABELS,
  HEAL_ITEMS,
  WEAPONS,
  type HealDef,
  type WeaponCategory,
} from '../game/weapons';

interface BrArmoryModalProps {
  hud: BrHudSnapshot;
  onClose: () => void;
  onUseHeal: (id: HealDef['id']) => void;
  onEquipWeapon: (weaponId: string) => void;
}

export function BrArmoryModal({ hud, onClose, onUseHeal, onEquipWeapon }: BrArmoryModalProps) {
  const [tab, setTab] = useState<WeaponCategory>('mg');
  const filtered = WEAPONS.filter((w) => w.category === tab);

  return (
    <div className="fixed inset-0 z-30 bg-zinc-950/90 flex items-center justify-center p-4">
      <div className="bg-zinc-950 border border-white/14 max-w-4xl w-full max-h-[86vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div>
            <h2 className="text-xl font-bold text-white tracking-wide">ARMORY &amp; GEAR</h2>
            <p className="text-xs font-mono text-stone-400">
              14 MGs/SMGs/DMRs · 5 Miniguns · 5 Pistols · 4 Bats · Real 3D AK-47, VSS &amp; PP-19 GLBs · Lv 1–3 Armor
            </p>
          </div>
          <button onClick={onClose} className="p-2 text-stone-300 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 p-5 overflow-y-auto">
          {/* Left: Armor, Ammo, Heals */}
          <div className="md:col-span-4 space-y-4">
            <div className="bg-zinc-900/80 border border-white/10 p-3 space-y-2 text-xs font-mono">
              <div className="text-amber-400 uppercase flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5" /> Armor Status
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400">Helmet</span>
                <span className="text-white tabular-nums">Lv.{hud.helmetLv} ({hud.helmetDur}/{hud.helmetMaxDur})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400">Vest</span>
                <span className="text-white tabular-nums">Lv.{hud.vestLv} ({hud.vestDur}/{hud.vestMaxDur})</span>
              </div>
            </div>

            <div className="bg-zinc-900/80 border border-white/10 p-3 space-y-1.5 text-xs font-mono">
              <div className="text-amber-400 uppercase mb-1">Ammo Bag</div>
              {AMMO_TYPES.map((t) => (
                <div key={t} className="flex justify-between">
                  <span className="text-stone-400">{t}</span>
                  <span className="text-white tabular-nums">{hud.ammoBag[t] ?? 0}</span>
                </div>
              ))}
            </div>

            <div className="bg-zinc-900/80 border border-white/10 p-3 space-y-2 text-xs font-mono">
              <div className="text-emerald-400 uppercase flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5" /> Medical Supplies
              </div>
              {(['bandage', 'medkit', 'energy_drink'] as HealDef['id'][]).map((id) => (
                <div key={id} className="flex items-center justify-between">
                  <span className="text-stone-300">{HEAL_ITEMS[id].name} (x{hud.heals[id] ?? 0})</span>
                  <button
                    disabled={(hud.heals[id] ?? 0) <= 0}
                    onClick={() => { onUseHeal(id); onClose(); }}
                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-stone-500 text-white text-[10px] uppercase cursor-pointer"
                  >
                    Use
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Right: 28-Weapon Arsenal Catalog */}
          <div className="md:col-span-8 space-y-3">
            <div className="grid grid-cols-4 gap-1.5">
              {(['mg', 'minigun', 'pistol', 'bat'] as WeaponCategory[]).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setTab(cat)}
                  className={`py-2 text-xs font-mono uppercase border cursor-pointer ${
                    tab === cat
                      ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                      : 'bg-zinc-900 border-white/10 text-stone-400 hover:text-white'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filtered.map((w) => (
                <div key={w.id} className="bg-zinc-900/80 border border-white/10 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-white truncate">{w.name}</span>
                    <span className="text-[10px] font-mono text-amber-400 shrink-0">{w.ammoType === 'none' ? 'MELEE' : w.ammoType}</span>
                  </div>
                  <p className="text-[11px] text-stone-400">{w.description}</p>
                  <div className="flex items-center justify-between gap-2 pt-1.5">
                    <div className="flex items-center gap-2.5 text-[10px] font-mono tabular-nums text-stone-300">
                      <span>DMG {w.damage}</span>
                      <span>RNG {w.range}m</span>
                      <span>MAG {w.magSize || '∞'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onEquipWeapon(w.id);
                        onClose();
                      }}
                      className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-[10px] font-mono uppercase cursor-pointer"
                    >
                      Equip
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
