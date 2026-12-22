import { useState } from 'react';
import { Flame, X } from 'lucide-react';
import { ITEMS, RECIPES } from '../game/catalog';
import { canCraft, countItem } from '../game/survival';
import type { BuildPieceType, HudSnapshot, RecipeDef } from '../game/types';
import { ItemIcon } from './ItemIcon';

interface CraftingModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onOpenInventory: () => void;
  onCraft: (recipeId: string) => void;
  onPlaceBuild: (piece: BuildPieceType) => void;
}

const TABS: { id: 'all' | RecipeDef['category']; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'tools', label: 'Tools' },
  { id: 'survival', label: 'Survival' },
  { id: 'cooking', label: 'Cooking' },
  { id: 'building', label: 'Building' },
  { id: 'story', label: 'Story' },
];

export function CraftingModal({
  hud,
  onClose,
  onOpenInventory,
  onCraft,
  onPlaceBuild,
}: CraftingModalProps) {
  const [tab, setTab] = useState<'all' | RecipeDef['category']>('all');
  const filtered = tab === 'all' ? RECIPES : RECIPES.filter((r) => r.category === tab);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 12, 10, 0.72)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Crafting and Building"
        className="w-full max-w-4xl max-h-[86vh] flex flex-col bg-[#141b18] border border-[#efe8d8]/22 rounded-md overflow-hidden text-[#efe8d8]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#efe8d8]/12">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-2xl font-bold tracking-wide text-[#f2ecdf]">
              Crafting &amp; Building
            </h2>
            <button
              type="button"
              onClick={onOpenInventory}
              className="text-xs font-semibold text-[#d99b43] hover:text-[#ebb565]"
            >
              Switch to Inventory →
            </button>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-[#c7c0b0] flex items-center gap-1.5">
              <Flame className={`w-3.5 h-3.5 ${hud.nearCampfire ? 'text-[#ef9f48]' : 'text-[#6c6960]'}`} />
              {hud.nearCampfire ? 'Campfire Nearby' : 'No Campfire Nearby'}
            </span>
            <button
              type="button"
              aria-label="Close crafting"
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category segmented bar */}
        <div className="px-5 py-3 border-b border-[#efe8d8]/10 flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                tab === t.id
                  ? 'bg-[#d99b43] text-[#101614]'
                  : 'bg-[#1d2622] text-[#cfc8b8] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto wild-scroll grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((recipe) => {
            const out = ITEMS[recipe.outputId];
            if (!out) return null;
            const check = canCraft(recipe.id, hud.inventory, hud.nearCampfire);
            const ownedCount = countItem(hud.inventory, out.id);
            return (
              <div
                key={recipe.id}
                className="flex flex-col justify-between bg-[#1b2420] border border-[#efe8d8]/14 rounded p-3.5 gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded bg-[#101614] flex items-center justify-center shrink-0">
                    <ItemIcon icon={out.icon} color={out.color} size={26} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#f2ecdf]">
                        {out.name}
                        {recipe.outputQty > 1 ? ` ×${recipe.outputQty}` : ''}
                      </h3>
                      <span className="text-[11px] font-mono tabular-nums text-[#a7a08f]">
                        Own {ownedCount}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#bdb6a5] leading-snug mt-0.5">
                      {out.description}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2 pt-2 border-t border-[#efe8d8]/10">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums">
                    {recipe.ingredients.map((ing) => {
                      const have = countItem(hud.inventory, ing.itemId);
                      const ok = have >= ing.qty;
                      return (
                        <span
                          key={ing.itemId}
                          className={ok ? 'text-[#9bd18c]' : 'text-[#e07a67]'}
                        >
                          {ITEMS[ing.itemId]?.name ?? ing.itemId} {have}/{ing.qty}
                        </span>
                      );
                    })}
                    {recipe.requiresCampfire && (
                      <span className={hud.nearCampfire ? 'text-[#ef9f48]' : 'text-[#e07a67]'}>
                        Campfire req.
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    {out.buildPiece && ownedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onPlaceBuild(out.buildPiece!);
                          onClose();
                        }}
                        className="px-3 py-1.5 bg-[#2a3630] hover:bg-[#36463e] text-[#efe8d8] text-xs font-semibold rounded"
                      >
                        Place
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!check.ok}
                      onClick={() => onCraft(recipe.id)}
                      className={`px-3.5 py-1.5 text-xs font-bold rounded transition-colors ${
                        check.ok
                          ? 'bg-[#d99b43] hover:bg-[#e5aa52] text-[#101614]'
                          : 'bg-white/8 text-[#8a8373] cursor-not-allowed'
                      }`}
                    >
                      Craft
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
