import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { DOCUMENTS, MISSIONS } from '../game/catalog';
import type { HudSnapshot } from '../game/types';

interface JournalModalProps {
  hud: HudSnapshot;
  onClose: () => void;
}

export function JournalModal({ hud, onClose }: JournalModalProps) {
  const [tab, setTab] = useState<'missions' | 'documents'>('missions');

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 12, 10, 0.72)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Survival Journal"
        className="w-full max-w-3xl max-h-[84vh] flex flex-col bg-[#141b18] border border-[#efe8d8]/22 rounded-md overflow-hidden text-[#efe8d8]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#efe8d8]/12">
          <h2 className="font-display text-2xl font-bold tracking-wide text-[#f2ecdf]">
            Journal &amp; Story
          </h2>
          <button
            type="button"
            aria-label="Close journal"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[#efe8d8]/10 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('missions')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded ${
              tab === 'missions' ? 'bg-[#d99b43] text-[#101614]' : 'bg-[#1d2622] text-[#cfc8b8]'
            }`}
          >
            Missions ({hud.missionsCompleted.length}/{MISSIONS.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('documents')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded ${
              tab === 'documents' ? 'bg-[#d99b43] text-[#101614]' : 'bg-[#1d2622] text-[#cfc8b8]'
            }`}
          >
            Documents ({hud.documentsFound.length}/{DOCUMENTS.length})
          </button>
        </div>

        <div className="p-5 overflow-y-auto wild-scroll space-y-3">
          {tab === 'missions'
            ? MISSIONS.map((m) => {
                const done = hud.missionsCompleted.includes(m.id);
                const val = Math.min(hud.missionsProgress[m.id] ?? 0, m.targetCount);
                return (
                  <div
                    key={m.id}
                    className="p-3.5 rounded bg-[#1b2420] border border-[#efe8d8]/14 flex items-start justify-between gap-4"
                  >
                    <div>
                      <div className="text-[10px] uppercase tracking-[0.16em] text-[#d99b43] mb-0.5">
                        {m.type === 'main' ? 'Main Mission' : 'Side Quest'}
                      </div>
                      <h3 className="text-sm font-bold text-[#f2ecdf]">{m.title}</h3>
                      <p className="text-xs text-[#c7c0b0] mt-1">
                        {m.objective.replace(/\(\d+\/\d+\)/, `(${val}/${m.targetCount})`)}
                      </p>
                      <div className="text-[11px] text-[#9b9482] mt-1">{m.rewardText}</div>
                    </div>
                    <div className="text-xs font-mono tabular-nums shrink-0 flex items-center gap-1.5">
                      {done ? (
                        <span className="text-[#86cc7c] flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" /> Done
                        </span>
                      ) : (
                        <span className="text-[#d9d2c2]">
                          {val}/{m.targetCount}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            : DOCUMENTS.map((doc) => {
                const found = hud.documentsFound.includes(doc.id);
                return (
                  <div
                    key={doc.id}
                    className="p-4 rounded bg-[#1b2420] border border-[#efe8d8]/14"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#f2ecdf]">
                        {found ? doc.title : 'Undiscovered Note'}
                      </h3>
                      <span className="text-[11px] text-[#a7a08f]">{doc.locationName}</span>
                    </div>
                    {found ? (
                      <>
                        <div className="text-[11px] text-[#d99b43] mt-0.5 mb-2">
                          {doc.author}
                        </div>
                        <p className="text-xs leading-relaxed text-[#d7d0c0]">{doc.body}</p>
                      </>
                    ) : (
                      <p className="text-xs text-[#8a8373] mt-1">
                        Explore {doc.locationName} to recover this field document.
                      </p>
                    )}
                  </div>
                );
              })}
        </div>
      </div>
    </div>
  );
}
