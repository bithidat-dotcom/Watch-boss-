import { Footprints, Flame, MessageSquare, Package, Shield, X } from 'lucide-react';
import type { CompanionMode, HudSnapshot } from '../game/types';

interface CompanionModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onSetMode: (mode: CompanionMode) => void;
  onTalk: () => void;
}

const MODES: {
  id: CompanionMode;
  label: string;
  desc: string;
  icon: typeof Footprints;
}[] = [
  {
    id: 'follow',
    label: 'Follow Me',
    desc: 'Stays close by and stops whenever you stop.',
    icon: Footprints,
  },
  {
    id: 'stay',
    label: 'Stay Here',
    desc: 'Holds position and watches the surroundings.',
    icon: Shield,
  },
  {
    id: 'gather',
    label: 'Gather Supplies',
    desc: 'Collects nearby timber, stones, leaves, and berries.',
    icon: Package,
  },
  {
    id: 'sit',
    label: 'Sit by Campfire',
    desc: 'Rests beside the nearest lit campfire.',
    icon: Flame,
  },
];

export function CompanionModal({ hud, onClose, onSetMode, onTalk }: CompanionModalProps) {
  const { companion } = hud;
  const activityLabel = companion.isSitting
    ? 'Sitting by Campfire'
    : companion.isGathering
      ? 'Gathering Supplies'
      : companion.mode === 'stay'
        ? 'Holding Position'
        : 'Following You';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 12, 10, 0.72)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${companion.name} Companion Menu`}
        className="w-full max-w-lg bg-[#141b18] border border-[#efe8d8]/22 rounded-md overflow-hidden text-[#efe8d8]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#efe8d8]/12">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-[#f2ecdf]">
              {companion.name} — Companion
            </h2>
            <div className="text-[11px] text-[#a7a08f] tabular-nums">
              {activityLabel} · {companion.distance}m away · Collected {companion.itemsGathered} items
            </div>
          </div>
          <button
            type="button"
            aria-label="Close companion menu"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Friendly Survival Dialogue Box */}
          <div className="bg-[#1b2420] border border-[#d99b43]/30 rounded p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-[0.16em] text-[#d99b43] font-semibold">
                {companion.name}
              </span>
              <button
                type="button"
                onClick={onTalk}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#d99b43] hover:bg-[#e5aa52] text-[#101614] text-xs font-bold rounded transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Talk / Check In
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[#efe8d8]">
              “{companion.lastLine}”
            </p>
          </div>

          {/* Companion Behavior Commands */}
          <div>
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#a7a08f] mb-2">
              Orders
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {MODES.map((m) => {
                const Icon = m.icon;
                const active = companion.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSetMode(m.id)}
                    className={`flex items-start gap-3 p-3 rounded border text-left transition-colors ${
                      active
                        ? 'bg-[#2a2419] border-[#d99b43] text-[#f2ecdf]'
                        : 'bg-[#1b2420] border-[#efe8d8]/14 hover:border-[#efe8d8]/35 text-[#cfc8b8]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        active ? 'text-[#d99b43]' : 'text-[#9d9685]'
                      }`}
                    />
                    <div>
                      <div className="text-xs font-bold">{m.label}</div>
                      <div className="text-[11px] text-[#a7a08f] leading-snug mt-0.5">
                        {m.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
