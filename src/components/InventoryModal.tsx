import { useState } from 'react';
import { X } from 'lucide-react';
import { ITEMS } from '../game/catalog';
import type { EquipSlot, HudSnapshot } from '../game/types';
import { ItemIcon } from './ItemIcon';

interface InventoryModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onOpenCrafting: () => void;
  onMoveSlot: (fromIdx: number, toIdx: number) => void;
  onUseSlot: (idx: number) => void;
  onDropSlot: (idx: number) => void;
  onUnequip: (slot: EquipSlot) => void;
}

const EQUIP_LABELS: { slot: EquipSlot; label: string }[] = [
  { slot: 'tool', label: 'Tool' },
  { slot: 'weapon', label: 'Weapon' },
  { slot: 'clothing', label: 'Clothing' },
  { slot: 'pack', label: 'Pack' },
];

export function InventoryModal({
  hud,
  onClose,
  onOpenCrafting,
  onMoveSlot,
  onUseSlot,
  onDropSlot,
  onUnequip,
}: InventoryModalProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  const selectedSlot = hud.inventory[selectedIdx];
  const selectedDef = selectedSlot ? ITEMS[selectedSlot.itemId] : null;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 12, 10, 0.72)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Inventory"
        className="w-full max-w-4xl bg-[#141b18] border border-[#efe8d8]/22 rounded-md overflow-hidden text-[#efe8d8]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#efe8d8]/12">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-2xl font-bold tracking-wide text-[#f2ecdf]">
              Inventory
            </h2>
            <button
              type="button"
              onClick={onOpenCrafting}
              className="text-xs font-semibold text-[#d99b43] hover:text-[#ebb565] transition-colors"
            >
              Switch to Crafting →
            </button>
          </div>
          <button
            type="button"
            aria-label="Close inventory"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Equipment slots */}
          <div className="md:col-span-3 flex flex-col gap-2">
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#a7a08f] mb-1">
              Equipment
            </div>
            {EQUIP_LABELS.map(({ slot, label }) => {
              const id = hud.equipment[slot];
              const def = id ? ITEMS[id] : null;
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => def && onUnequip(slot)}
                  disabled={!def}
                  className="flex items-center gap-3 p-2.5 rounded bg-[#1b2420] border border-[#efe8d8]/14 hover:border-[#d99b43]/60 disabled:opacity-60 text-left"
                >
                  <div className="w-9 h-9 rounded bg-[#101614] flex items-center justify-center shrink-0">
                    {def ? <ItemIcon icon={def.icon} color={def.color} size={22} /> : null}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#9d9685]">
                      {label}
                    </div>
                    <div className="text-xs font-medium truncate">
                      {def ? def.name : 'Empty'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Drag-and-drop inventory grid */}
          <div className="md:col-span-6">
            <div className="text-[11px] text-[#a7a08f] mb-2">
              Drag slots to rearrange or stack · Slots 1–6 appear on your hotbar
            </div>
            <div className="grid grid-cols-5 gap-2">
              {hud.inventory.map((slot, idx) => {
                const def = slot ? ITEMS[slot.itemId] : null;
                const isSelected = selectedIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    draggable={Boolean(slot)}
                    onDragStart={() => setDragFrom(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragFrom !== null) {
                        onMoveSlot(dragFrom, idx);
                        setSelectedIdx(idx);
                        setDragFrom(null);
                      }
                    }}
                    onClick={() => setSelectedIdx(idx)}
                    aria-label={def ? `${def.name} x${slot?.qty}` : `Empty slot ${idx + 1}`}
                    className={`relative aspect-square rounded flex items-center justify-center border transition-colors ${
                      isSelected
                        ? 'bg-[#2a2419] border-[#d99b43]'
                        : 'bg-[#1b2420] border-[#efe8d8]/14 hover:border-[#efe8d8]/35'
                    }`}
                  >
                    {idx < 6 && (
                      <span className="absolute top-1 left-1.5 text-[9px] font-mono text-[#9d9685]">
                        {idx + 1}
                      </span>
                    )}
                    {def && <ItemIcon icon={def.icon} color={def.color} size={28} />}
                    {slot && slot.qty > 1 && (
                      <span className="absolute bottom-1 right-1.5 text-[11px] font-mono font-semibold tabular-nums">
                        {slot.qty}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Item details inspector */}
          <div className="md:col-span-3 flex flex-col justify-between bg-[#1b2420] border border-[#efe8d8]/14 rounded p-4">
            {selectedDef && selectedSlot ? (
              <>
                <div>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-11 h-11 rounded bg-[#101614] flex items-center justify-center shrink-0">
                      <ItemIcon icon={selectedDef.icon} color={selectedDef.color} size={28} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#f2ecdf]">{selectedDef.name}</h3>
                      <div className="text-[11px] text-[#a7a08f] capitalize">
                        {selectedDef.category} · ×{selectedSlot.qty}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-[#cfc8b8] mb-3">
                    {selectedDef.description}
                  </p>
                  <div className="space-y-1 text-[11px] text-[#d99b43] font-mono tabular-nums">
                    {selectedDef.damage !== undefined && <div>Damage: {selectedDef.damage}</div>}
                    {selectedDef.harvestPower !== undefined && <div>Harvest Power: {selectedDef.harvestPower}×</div>}
                    {selectedDef.heal !== undefined && <div>Health: {selectedDef.heal > 0 ? `+${selectedDef.heal}` : selectedDef.heal}</div>}
                    {selectedDef.hungerRestore !== undefined && <div>Hunger: +{selectedDef.hungerRestore}</div>}
                    {selectedDef.thirstRestore !== undefined && <div>Thirst: +{selectedDef.thirstRestore}</div>}
                    {selectedDef.energyRestore !== undefined && <div>Energy: +{selectedDef.energyRestore}</div>}
                    {selectedDef.warmthBonus !== undefined && <div>Warmth: +{selectedDef.warmthBonus}</div>}
                  </div>
                </div>

                <div className="flex flex-col gap-2 mt-4">
                  {(selectedDef.equipSlot ||
                    selectedDef.buildPiece ||
                    selectedDef.heal ||
                    selectedDef.hungerRestore ||
                    selectedDef.thirstRestore ||
                    selectedDef.energyRestore) && (
                    <button
                      type="button"
                      onClick={() => {
                        onUseSlot(selectedIdx);
                        if (selectedDef.buildPiece) onClose();
                      }}
                      className="w-full py-2 bg-[#d99b43] hover:bg-[#e5aa52] text-[#101614] font-bold text-xs rounded"
                    >
                      {selectedDef.equipSlot
                        ? 'Equip'
                        : selectedDef.buildPiece
                          ? 'Place Structure'
                          : 'Use Item'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDropSlot(selectedIdx)}
                    className="w-full py-2 bg-white/8 hover:bg-white/15 text-[#d7d0c0] text-xs rounded"
                  >
                    Drop Stack
                  </button>
                </div>
              </>
            ) : (
              <div className="text-xs text-[#9d9685]">
                Select an item slot to inspect its stats, equip gear, consume food, or drag to organize your pack.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
