import { Upload, X } from 'lucide-react';
import { DIFFICULTY_PRESETS } from '../game/catalog';
import type { Difficulty, HudSnapshot, WeatherSetting } from '../game/types';

interface SettingsModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onDifficulty: (d: Difficulty) => void;
  onWeather: (w: WeatherSetting) => void;
  onSensitivity: (s: number) => void;
  onCameraZoom: (z: number) => void;
  onToggleCamera: () => void;
  onToggleTouchControls: () => void;
  onToggleMute: () => void;
  onUploadGlb: (role: 'player' | 'companion', file: File) => void;
  onSave: () => void;
  onLoad: () => void;
  onRestart: () => void;
}

export function SettingsModal({
  hud,
  onClose,
  onDifficulty,
  onWeather,
  onSensitivity,
  onCameraZoom,
  onToggleCamera,
  onToggleTouchControls,
  onToggleMute,
  onUploadGlb,
  onSave,
  onLoad,
  onRestart,
}: SettingsModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 12, 10, 0.72)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="w-full max-w-lg max-h-[88vh] flex flex-col bg-[#141b18] border border-[#efe8d8]/22 rounded-md overflow-hidden text-[#efe8d8]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#efe8d8]/12">
          <h2 className="font-display text-2xl font-bold tracking-wide text-[#f2ecdf]">
            Settings &amp; Save
          </h2>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto wild-scroll space-y-5">
          <div>
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#a7a08f] mb-2">
              Difficulty
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['explorer', 'survivor', 'hardcore'] as Difficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onDifficulty(d)}
                  className={`py-2 text-xs font-semibold rounded ${
                    hud.difficulty === d
                      ? 'bg-[#d99b43] text-[#101614]'
                      : 'bg-[#1d2622] text-[#cfc8b8] hover:text-white'
                  }`}
                >
                  {DIFFICULTY_PRESETS[d].label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#a7a08f] mb-2">
              Weather Control
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {(['auto', 'sunny', 'fog', 'rain', 'storm'] as WeatherSetting[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onWeather(w)}
                  className={`py-2 text-xs font-semibold rounded capitalize ${
                    hud.weatherSetting === w
                      ? 'bg-[#d99b43] text-[#101614]'
                      : 'bg-[#1d2622] text-[#cfc8b8] hover:text-white'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="look-sens" className="text-xs text-[#d7d0c0]">
                Camera Sensitivity ({hud.lookSensitivity.toFixed(1)}×)
              </label>
              <input
                id="look-sens"
                type="range"
                min="0.4"
                max="2.2"
                step="0.1"
                value={hud.lookSensitivity}
                onChange={(e) => onSensitivity(Number(e.target.value))}
                className="w-40 accent-[#d99b43]"
              />
            </div>
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="cam-zoom" className="text-xs text-[#d7d0c0]">
                Camera Distance ({hud.cameraZoom.toFixed(1)}m)
              </label>
              <input
                id="cam-zoom"
                type="range"
                min="3.6"
                max="11.2"
                step="0.2"
                value={hud.cameraZoom}
                onChange={(e) => onCameraZoom(Number(e.target.value))}
                className="w-40 accent-[#d99b43]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onToggleCamera}
              className="py-2.5 bg-[#1d2622] hover:bg-[#2a3630] text-xs font-semibold rounded"
            >
              View: {hud.cameraMode === 'first' ? '1st' : '3rd'}
            </button>
            <button
              type="button"
              onClick={onToggleTouchControls}
              className="py-2.5 bg-[#1d2622] hover:bg-[#2a3630] text-xs font-semibold rounded"
            >
              Touch Pad: {hud.touchControlsEnabled ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="py-2.5 bg-[#1d2622] hover:bg-[#2a3630] text-xs font-semibold rounded"
            >
              Audio: {hud.muted ? 'Muted' : 'On'}
            </button>
          </div>

          {/* Optional custom GLB character rig loader via GLTFLoader */}
          <div className="pt-3 border-t border-[#efe8d8]/12 space-y-2">
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#a7a08f]">
              Custom 3D Character Models (.glb / .gltf)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-center gap-2 py-2 px-3 bg-[#1d2622] hover:bg-[#2a3630] text-xs font-medium rounded cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#d99b43]" />
                <span className="truncate">
                  {hud.customPlayerModelName ?? 'Load Boy GLB'}
                </span>
                <input
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onUploadGlb('player', f);
                  }}
                />
              </label>
              <label className="flex items-center justify-center gap-2 py-2 px-3 bg-[#1d2622] hover:bg-[#2a3630] text-xs font-medium rounded cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#57c9b8]" />
                <span className="truncate">
                  {hud.customCompanionModelName ?? 'Load Girl GLB'}
                </span>
                <input
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onUploadGlb('companion', f);
                  }}
                />
              </label>
            </div>
          </div>

          <div className="pt-4 border-t border-[#efe8d8]/12 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#a7a08f]">
              <span>Save Progress</span>
              <span>{hud.saveStatusText}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onSave}
                className="py-2.5 bg-[#d99b43] hover:bg-[#e5aa52] text-[#101614] text-xs font-bold rounded"
              >
                Save Game
              </button>
              <button
                type="button"
                disabled={!hud.hasSave}
                onClick={onLoad}
                className="py-2.5 bg-[#1d2622] hover:bg-[#2a3630] disabled:opacity-45 text-xs font-semibold rounded"
              >
                Load Save
              </button>
              <button
                type="button"
                onClick={() => {
                  onRestart();
                  onClose();
                }}
                className="py-2.5 bg-[#3b2522] hover:bg-[#4e302c] text-[#f0d8d4] text-xs font-semibold rounded"
              >
                New Game
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
