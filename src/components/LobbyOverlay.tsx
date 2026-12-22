import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crosshair,
  Globe,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Sliders,
  Smartphone,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { attemptSafeAutoRestart, triggerManualSafeRestart } from '../game/safeRecovery';
import type {
  GraphicsQuality,
  MapMode,
  PlayerProfileSummary,
  RoomFullSnapshot,
  RoomSummary,
  ServerType,
} from '../game/netTypes';
import { AURA_ROSTER, AURA_ROSTER_BY_ID, type AuraRosterId } from '../game/roster';
import {
  CATEGORY_LABELS,
  LOBBY_SHOWCASE_WEAPONS,
  WEAPON_BY_ID,
  type WeaponDef,
} from '../game/weapons';
import { AuraCharacterSprite } from './AuraCharacterSprite';

interface LobbyOverlayProps {
  connected: boolean;
  firebaseSignedIn?: boolean;
  firebaseEmail?: string | null;
  onFirebaseSignIn?: () => void;
  onFirebaseSignOut?: () => void;
  rooms: RoomSummary[];
  currentRoom: RoomFullSnapshot | null;
  youId: string | null;
  playerId: string;
  savedUsername: string;
  usernameLocked: boolean;
  searchResults: PlayerProfileSummary[];
  errorMsg: string | null;
  rosterId: AuraRosterId;
  previewWeaponId: string;
  graphicsQuality: GraphicsQuality;
  muted?: boolean;
  sensitivity?: number;
  touchMode?: 'auto' | 'on' | 'off';
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onSelectRoster: (id: AuraRosterId) => void;
  onPreviewWeaponChange: (weaponId: string) => void;
  onRegisterProfile: (username: string) => void;
  onSearchPlayers: (query: string) => void;
  onGraphicsChange: (q: GraphicsQuality) => void;
  onToggleMute?: () => void;
  onSensitivityChange?: (s: number) => void;
  onTouchModeChange?: (m: 'auto' | 'on' | 'off') => void;
  onRefreshRooms: () => void;
  onCreateRoom: (opts: {
    name: string;
    playerName: string;
    maxPlayers: number;
    serverType: ServerType;
    password?: string;
    mode: MapMode;
    character: 'eldreda' | 'soldier';
    rosterId: AuraRosterId;
    weaponId: string;
  }) => void;
  onJoinRoom: (roomIdOrCode: string, playerName: string, character: 'eldreda' | 'soldier', password?: string) => void;
  onSetReady: (ready: boolean) => void;
  onLeaveRoom: () => void;
  onStartMatch: (mode: MapMode) => void;
  onPlayClick?: () => void;
}

const MODE_INFO: Record<MapMode, { label: string; short: string; desc: string }> = {
  islands_br: { label: 'Battle Royale', short: 'BR', desc: 'Shrinking zone · Multiplayer PvP · Last alive wins' },
  friendly: { label: 'Friendly', short: 'FRIENDLY', desc: 'No friendly fire · Quick respawn · Squad play' },
  explore: { label: 'Explore', short: 'EXPLORE', desc: 'Open island roam · Zero zone or combat' },
};

const MAIN_LOBBY_BG = '/assets/aistudio/Gemini_Generated_Image_02881386556b82ad_b251ff2a.jpeg';
const CHARACTER_LOBBY_BG = '/assets/aistudio/Gemini_Generated_Image_fb2db5fb933027d9_3ce618db.jpeg';
const GUN_LOBBY_BG = '/assets/aistudio/Gemini_Generated_Image_f0b9d4e04e302c61_0c3a0ddb.jpeg';

const BTN_CHARACTERS_PATH = '/assets/ui/btn_characters.png';
const BTN_WEAPONS_PATH = '/assets/ui/btn_weapons.png';
const BTN_START_MATCH_PATH = '/assets/ui/btn_start_match.png';
const BTN_ROOM_PATH = '/assets/aistudio/make_the_room_button_2f17c1c2_8f8b485e.png';

type GunFilter = 'all' | 'rifle' | 'smg' | 'heavy' | 'pistol';

const GUN_FILTER_MATCH: Record<GunFilter, (w: WeaponDef) => boolean> = {
  all: () => true,
  rifle: (w) => ['ak47_scoped', 'm416', 'xlook_ar', 'car15', 'm4a1', 'aks74u'].includes(w.id),
  smg: (w) => ['p90', 'mp5', 'ump45'].includes(w.id),
  heavy: (w) => w.category === 'minigun',
  pistol: (w) => w.category === 'pistol',
};

function WeaponCutoutImage({
  weapon,
  className = '',
}: {
  weapon: WeaponDef;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = weapon.imagePath ?? '/assets/ui/gun_ak47.png';
  if (failed) {
    return (
      <div className={`flex items-center justify-center bg-zinc-800/80 border border-white/15 px-2 py-1 text-[10px] font-bold text-zinc-200 uppercase ${className}`}>
        {weapon.name}
      </div>
    );
  }
  return (
    <img
      key={weapon.id}
      src={src}
      alt={weapon.name}
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => {
        setFailed(true);
        attemptSafeAutoRestart(`Weapon image failed: ${weapon.id}`);
      }}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={`object-contain game-img-locked ${className}`}
    />
  );
}

function StatBar({
  label,
  value,
  max = 100,
  accent = '#dc2626',
}: {
  label: string;
  value: number;
  max?: number;
  accent?: string;
}) {
  const pct = Math.max(4, Math.min(100, Math.round((value / max) * 100)));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-zinc-300 font-medium">{label}</span>
        <span className="font-mono tabular-nums font-bold text-white">{value}</span>
      </div>
      <div className="h-1.5 bg-white/15 overflow-hidden">
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: accent }}
        />
      </div>
    </div>
  );
}

/**
 * Fixed 1280x720 16:9 Stage Lobby:
 * Every button, mode pill, character sprite, pedestal, and weapon card sits at exact pixel coordinates
 * so resizing or switching preview windows NEVER shifts buttons or alters character size.
 */
export function LobbyOverlay({
  connected,
  firebaseSignedIn = false,
  firebaseEmail = null,
  onFirebaseSignIn,
  onFirebaseSignOut,
  rooms,
  currentRoom,
  youId,
  playerId,
  savedUsername,
  usernameLocked,
  searchResults,
  errorMsg,
  rosterId,
  previewWeaponId,
  graphicsQuality,
  muted = false,
  sensitivity = 1.0,
  touchMode = 'auto',
  isFullscreen = false,
  onToggleFullscreen,
  onSelectRoster,
  onPreviewWeaponChange,
  onRegisterProfile,
  onSearchPlayers,
  onGraphicsChange,
  onToggleMute,
  onSensitivityChange,
  onTouchModeChange,
  onRefreshRooms,
  onCreateRoom,
  onJoinRoom,
  onSetReady,
  onLeaveRoom,
  onStartMatch,
  onPlayClick,
}: LobbyOverlayProps) {
  const [draftName, setDraftName] = useState(savedUsername || 'Player');
  const [roomName, setRoomName] = useState('Aura BR Server');
  const [serverType, setServerType] = useState<ServerType>('public');
  const [roomPassword, setRoomPassword] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(50);
  const [mode, setMode] = useState<MapMode>('islands_br');
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [promptPwTarget, setPromptPwTarget] = useState<string | null>(null);
  const [promptPwValue, setPromptPwValue] = useState('');
  const [serverSearch, setServerSearch] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [gunFilter, setGunFilter] = useState<GunFilter>('all');
  const [activeView, setActiveView] = useState<'main' | 'characters' | 'weapons' | 'rooms'>('main');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [serverNotice, setServerNotice] = useState<string | null>(null);
  const [clickedBtn, setClickedBtn] = useState<string | null>(null);
  const [bgFailed, setBgFailed] = useState(false);
  const [btnFailed, setBtnFailed] = useState<Record<string, boolean>>({});

  const activeRoster = AURA_ROSTER_BY_ID[rosterId];
  const isHost = Boolean(currentRoom && youId && currentRoom.hostId === youId);
  const myRoomMeta = currentRoom?.players.find((p) => p.id === youId) ?? null;
  const effectiveName = (usernameLocked ? savedUsername : draftName.trim()) || 'Player';
  const joinedFriends = currentRoom ? currentRoom.players.filter((p) => p.id !== youId) : [];

  const filteredRooms = rooms.filter((r) => {
    const q = serverSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) ||
      r.code.toLowerCase().includes(q) ||
      r.hostName.toLowerCase().includes(q) ||
      r.serverType.toLowerCase().includes(q) ||
      (MODE_INFO[r.mode]?.short ?? r.mode).toLowerCase().includes(q)
    );
  });

  const filteredGuns = LOBBY_SHOWCASE_WEAPONS.filter(GUN_FILTER_MATCH[gunFilter]);
  const activeWeapon =
    LOBBY_SHOWCASE_WEAPONS.find((w) => w.id === previewWeaponId) ??
    (previewWeaponId ? WEAPON_BY_ID[previewWeaponId] : undefined) ??
    LOBBY_SHOWCASE_WEAPONS[0];

  const activeBackdrop =
    activeView === 'characters'
      ? CHARACTER_LOBBY_BG
      : activeView === 'weapons'
        ? GUN_LOBBY_BG
        : MAIN_LOBBY_BG;

  const fireClick = (btnId: string, fn: () => void) => {
    onPlayClick?.();
    setClickedBtn(btnId);
    window.setTimeout(() => setClickedBtn((prev) => (prev === btnId ? null : prev)), 260);
    fn();
  };

  const openCharactersLobby = () => {
    fireClick('btn_characters', () => {
      setBgFailed(false);
      setActiveView('characters');
    });
  };

  const openWeaponsLobby = () => {
    fireClick('btn_weapons', () => {
      setBgFailed(false);
      setGunFilter('all');
      if (!LOBBY_SHOWCASE_WEAPONS.some((w) => w.id === previewWeaponId)) {
        onPreviewWeaponChange(activeRoster.defaultWeaponId ?? 'ak47_scoped');
      }
      setActiveView('weapons');
    });
  };

  const handleCopyCode = () => {
    if (!currentRoom) return;
    void navigator.clipboard?.writeText(currentRoom.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleCopyId = () => {
    if (!playerId) return;
    void navigator.clipboard?.writeText(playerId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1600);
  };

  const handleLockUsername = () => {
    const clean = draftName.trim();
    if (clean.length < 2) return;
    onRegisterProfile(clean);
  };

  const handleSwitchServerType = (nextType: ServerType) => {
    setServerType(nextType);
    if (nextType === 'private') {
      setMaxPlayers((prev) => Math.min(16, Math.max(2, prev > 16 ? 8 : prev)));
    } else {
      setMaxPlayers((prev) => Math.max(10, prev < 10 ? 50 : prev));
      setMode('islands_br');
    }
  };

  const handleCreate = () => {
    if (!usernameLocked && draftName.trim().length >= 2) {
      onRegisterProfile(draftName.trim());
    }
    const clampedMax =
      serverType === 'public'
        ? Math.max(2, Math.min(100, maxPlayers))
        : Math.max(2, Math.min(16, maxPlayers));
    onCreateRoom({
      name: roomName.trim() || (serverType === 'private' ? 'Private Room' : 'Public BR Server'),
      playerName: effectiveName,
      maxPlayers: clampedMax,
      serverType,
      password: serverType === 'private' ? roomPassword.trim() : undefined,
      mode,
      character: activeRoster.netCharacter,
      rosterId,
      weaponId: previewWeaponId,
    });
    setServerNotice(null);
    setActiveView('main');
  };

  const handleTryJoinRoom = (r: RoomSummary) => {
    if (r.hasPassword) {
      setPromptPwTarget(r.id);
      setPromptPwValue('');
      return;
    }
    onJoinRoom(r.id, effectiveName, activeRoster.netCharacter);
    setActiveView('main');
  };

  const handleConfirmPasswordJoin = (roomId: string) => {
    onJoinRoom(roomId, effectiveName, activeRoster.netCharacter, promptPwValue);
    setPromptPwTarget(null);
    setPromptPwValue('');
    setActiveView('main');
  };

  const handleStart = () => {
    if (!usernameLocked && draftName.trim().length >= 2) {
      onRegisterProfile(draftName.trim());
    }
    if (!currentRoom) {
      // Never start a match directly! Player must create or join a server room first.
      setServerNotice('Create or join a server first to start a match.');
      onRefreshRooms();
      setActiveView('rooms');
      return;
    }
    if (isHost && currentRoom.phase === 'lobby') {
      onStartMatch(currentRoom.mode);
    } else if (!isHost && currentRoom.phase === 'lobby') {
      onSetReady(!(myRoomMeta?.ready ?? true));
    }
  };

  const equippedGunLabel =
    previewWeaponId && WEAPON_BY_ID[previewWeaponId]
      ? WEAPON_BY_ID[previewWeaponId].name
      : activeRoster.defaultWeaponLabel;

  return (
    <div
      className="relative w-[1280px] h-[720px] overflow-hidden game-surface-locked bg-zinc-950 text-white"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      {/* Dedicated Lobby Backdrops at FULL natural color & brightness (ZERO 3D Map / ZERO WebGL) */}
      {!bgFailed ? (
        <img
          key={activeBackdrop}
          src={activeBackdrop}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => {
            setBgFailed(true);
            attemptSafeAutoRestart('Lobby backdrop image failed');
          }}
          onDragStart={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
          className={`absolute inset-0 w-full h-full object-cover object-center transition-all duration-300 game-img-locked ${
            activeView === 'rooms' ? 'blur-md scale-105 brightness-50' : ''
          }`}
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(135deg, #18181b 0%, #450a0a 55%, #09090b 100%)' }}
        />
      )}

      {/* ==================== MAIN OPEN LOBBY (FIXED 1280x720) ==================== */}
      {activeView === 'main' && (
        <>
          {/* Top-Left Firebase Cloud Account & Server Status */}
          <div className="absolute top-[16px] left-[24px] z-20 flex items-center gap-2">
            {firebaseSignedIn ? (
              <div className="flex items-center gap-2 bg-black/62 backdrop-blur-md border border-lime-400/45 px-3 py-1.5 shadow-lg">
                <span className="w-2 h-2 bg-lime-400 shrink-0" />
                <span className="text-[11px] font-bold text-white max-w-[160px] truncate">
                  {savedUsername || firebaseEmail || 'Firebase Cloud'}
                </span>
                {playerId && (
                  <span className="text-[10px] font-mono text-lime-400">{playerId}</span>
                )}
              </div>
            ) : (
              onFirebaseSignIn && (
                <button
                  type="button"
                  onClick={() => fireClick('fb_signin_top', onFirebaseSignIn)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 border border-white/30 text-[11px] font-bold text-white shadow-lg game-btn"
                >
                  <Globe className="w-3.5 h-3.5 text-lime-300" />
                  <span>Sign in Google (Cloud Server)</span>
                </button>
              )
            )}
          </div>

          {/* Top-Right Utility Strip (removed Rooms pill; added Settings button in right corner) */}
          <header className="absolute top-[16px] right-[24px] z-20 flex items-center gap-[10px]">
            {onToggleFullscreen && (
              <button
                type="button"
                onClick={() => fireClick('fullscreen', onToggleFullscreen)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/20 text-[11px] font-semibold text-white whitespace-nowrap game-btn"
                title="Toggle Fullscreen"
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-lime-400" /> : <Maximize2 className="w-3.5 h-3.5 text-lime-400" />}
                <span>{isFullscreen ? 'Exit Full' : 'Fullscreen'}</span>
              </button>
            )}

            <div className="flex items-center bg-black/55 backdrop-blur-md border border-white/15 p-0.5 gap-0.5">
              {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => fireClick(`gfx_${q}`, () => onGraphicsChange(q))}
                  className={`px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap game-btn ${
                    graphicsQuality === q
                      ? 'bg-red-600 text-white'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {q === 'low' ? 'Low' : q === 'medium' ? 'Med' : 'High'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => fireClick('safe_restart', triggerManualSafeRestart)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-black/55 hover:bg-red-700/80 backdrop-blur-md border border-white/20 text-[11px] font-semibold text-white whitespace-nowrap game-btn"
              title="Safe Restart (reload if an image or object failed)"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
              <span>Safe Restart</span>
            </button>

            <span className="px-2.5 py-1.5 bg-black/45 backdrop-blur-md border border-white/15 text-[11px] font-medium text-zinc-200 whitespace-nowrap">
              {firebaseSignedIn ? 'Cloud Ready' : connected ? 'Online' : 'Syncing'}
            </span>

            <button
              type="button"
              onClick={() => fireClick('open_settings', () => setSettingsOpen(true))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-black/65 hover:bg-zinc-800 backdrop-blur-md border border-white/25 text-[11px] font-bold text-white whitespace-nowrap game-btn"
              title="Settings"
              aria-label="Open Settings"
            >
              <Settings className="w-3.5 h-3.5 text-lime-400" />
              <span>Settings</span>
            </button>
          </header>

          {/* Local Hero Character + Joined Friends standing live in Lobby! */}
          <div className="absolute left-[110px] bottom-[92px] z-10 pointer-events-none flex items-end gap-2">
            {/* Local Player Hero */}
            <div className="relative flex flex-col items-center">
              <div className="w-[310px] h-[465px] flex items-end justify-center">
                <AuraCharacterSprite rosterId={rosterId} className="w-full h-full" />
              </div>
              {currentRoom && (
                <div className="mt-1 px-2.5 py-0.5 bg-black/75 border border-lime-400/70 text-[11px] font-bold text-white flex items-center gap-1.5 shadow">
                  <span className="text-lime-400">{isHost ? 'HOST' : 'YOU'}</span>
                  <span>{effectiveName}</span>
                </div>
              )}
            </div>

            {/* Friends Joined to Server Room (rendered side-by-side in lobby!) */}
            {joinedFriends.slice(0, 3).map((friend, idx) => {
              const fRoster = AURA_ROSTER_BY_ID[friend.rosterId] ? friend.rosterId : 'nahiyan';
              const fWeapon = friend.weaponId && WEAPON_BY_ID[friend.weaponId] ? WEAPON_BY_ID[friend.weaponId].name : AURA_ROSTER_BY_ID[fRoster].defaultWeaponLabel;
              return (
                <div
                  key={friend.id}
                  className="relative flex flex-col items-center"
                  style={{ marginLeft: idx === 0 ? '-28px' : '-34px' }}
                >
                  <div className="w-[228px] h-[365px] flex items-end justify-center">
                    <AuraCharacterSprite rosterId={fRoster} className="w-full h-full" />
                  </div>
                  <div className="mt-1 px-2 py-0.5 bg-black/78 border border-white/25 text-[10px] font-semibold text-white flex items-center gap-1.5 shadow whitespace-nowrap">
                    <span className={friend.isHost ? 'text-amber-300 font-bold' : friend.ready ? 'text-lime-400 font-bold' : 'text-zinc-400'}>
                      {friend.isHost ? 'HOST' : friend.ready ? 'READY' : 'WAIT'}
                    </span>
                    <span className="max-w-[92px] truncate">{friend.name}</span>
                    <span className="text-zinc-400">· {fWeapon}</span>
                  </div>
                </div>
              );
            })}

            {joinedFriends.length > 3 && (
              <div className="mb-16 px-2.5 py-1 bg-black/75 border border-white/25 text-xs font-bold text-lime-400 shadow">
                +{joinedFriends.length - 3} more in server
              </div>
            )}
          </div>

          {/* Waiting Room Card (when inside a server room) */}
          {currentRoom && (
            <div className="absolute right-[24px] top-[68px] w-[268px] z-20 bg-black/78 backdrop-blur-md border border-white/20 p-3.5 space-y-2.5 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-lime-400 flex items-center gap-1">
                    {currentRoom.serverType === 'private' ? <Lock className="w-3 h-3 text-amber-300" /> : <Globe className="w-3 h-3 text-lime-400" />}
                    <span>
                      {currentRoom.serverType === 'private' ? 'Private' : 'Public'} · {MODE_INFO[currentRoom.mode]?.short}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white truncate">{currentRoom.name}</div>
                </div>
                <button
                  type="button"
                  onClick={() => fireClick('copy_code', handleCopyCode)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-white/10 text-[11px] font-mono text-white game-btn"
                >
                  {currentRoom.code}
                  {copiedCode ? <Check className="w-3 h-3 text-lime-400" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
              <div className="text-xs text-zinc-300 tabular-nums flex items-center justify-between">
                <span>{currentRoom.players.length}/{currentRoom.maxPlayers} players (0 bots)</span>
                {currentRoom.hasPassword && <span className="text-[10px] text-amber-300 font-semibold">Protected</span>}
              </div>

              <div className="max-h-24 overflow-y-auto wild-scroll space-y-1 border-y border-white/10 py-1.5">
                {currentRoom.players.map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-[11px]">
                    <span className="text-white truncate">{p.name}{p.id === youId ? ' (You)' : ''}</span>
                    <span className={p.isHost ? 'text-amber-300 font-bold' : p.ready ? 'text-lime-400 font-semibold' : 'text-zinc-400'}>
                      {p.isHost ? 'HOST' : p.ready ? 'READY' : 'WAIT'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                {isHost ? (
                  <button
                    type="button"
                    onClick={() => fireClick('room_host_start', () => onStartMatch(currentRoom.mode))}
                    className="flex-1 py-1.5 bg-lime-500 hover:bg-lime-400 text-zinc-950 text-xs font-extrabold uppercase tracking-wider game-btn"
                  >
                    Start Match
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => fireClick('toggle_ready', () => onSetReady(!(myRoomMeta?.ready ?? true)))}
                    className={`flex-1 py-1.5 text-xs font-bold uppercase tracking-wider game-btn ${
                      myRoomMeta?.ready ? 'bg-lime-500/90 text-zinc-950' : 'bg-amber-500 text-zinc-950'
                    }`}
                  >
                    {myRoomMeta?.ready ? 'Ready ✓' : 'Set Ready'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fireClick('leave_room', onLeaveRoom)}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 bg-white/10 hover:bg-red-600/80 text-xs font-semibold text-white game-btn"
                  title="Leave Server"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Fixed Bottom-Left Fighter Plate & Mode Bar */}
          <div className="absolute left-[28px] bottom-[22px] z-20 flex flex-col items-start gap-[8px]">
            <div className="flex items-baseline gap-2.5 hud-text-shadow bg-black/50 backdrop-blur-sm border border-white/15 px-3 py-1.5">
              <span
                className="text-[28px] font-bold tracking-tight text-white leading-none"
                style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
              >
                {activeRoster.name.toUpperCase()}
              </span>
              <span className="text-xs font-bold text-lime-400 uppercase tracking-wide">
                {equippedGunLabel}
              </span>
            </div>

            <div className="flex items-center bg-black/62 backdrop-blur-md border border-white/20 p-1 gap-1 shadow-lg">
              {(['islands_br', 'friendly', 'explore'] as MapMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => fireClick(`mode_${m}`, () => setMode(m))}
                  className={`px-4 py-1.5 text-xs font-bold transition-colors whitespace-nowrap game-btn ${
                    mode === m
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-zinc-200 hover:text-white hover:bg-white/10'
                  }`}
                  style={{ fontFamily: "'Barlow Condensed', sans-serif", letterSpacing: '0.06em' }}
                >
                  {MODE_INFO[m].short}
                </button>
              ))}
            </div>
          </div>

          {/* Fixed Bottom-Right Cutout Game Buttons */}
          <div className="absolute right-[28px] bottom-[20px] z-20 flex items-end gap-[14px]">
            <button
              type="button"
              aria-label="Open Server Rooms"
              onClick={() => fireClick('btn_room', () => setActiveView('rooms'))}
              onContextMenu={(e) => e.preventDefault()}
              className={`relative w-[168px] h-[94px] bg-transparent border-0 p-0 game-btn game-surface-locked drop-shadow-[0_10px_20px_rgba(132,204,22,0.4)] ${
                clickedBtn === 'btn_room' ? 'game-btn-clicked' : ''
              }`}
            >
              {!btnFailed.room ? (
                <img
                  src={BTN_ROOM_PATH}
                  alt="Room"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    setBtnFailed((p) => ({ ...p, room: true }));
                    attemptSafeAutoRestart('Room button image failed');
                  }}
                  onDragStart={(e) => e.preventDefault()}
                  onContextMenu={(e) => e.preventDefault()}
                  className="w-full h-full object-contain game-img-locked"
                />
              ) : (
                <span className="w-full h-full flex items-center justify-center bg-lime-500 border-2 border-white text-zinc-950 font-bold text-xl uppercase tracking-wider" style={{ fontFamily: "'Barlow Condensed', sans-serif" }}>
                  Room
                </span>
              )}
              {currentRoom && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 bg-red-600 border border-white text-[9px] font-mono font-bold text-white shadow">
                  {currentRoom.code}
                </span>
              )}
            </button>

            <button
              type="button"
              aria-label="Open Character Lobby"
              onClick={openCharactersLobby}
              onContextMenu={(e) => e.preventDefault()}
              className={`relative w-[94px] h-[94px] bg-transparent border-0 p-0 game-btn game-surface-locked drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)] ${
                clickedBtn === 'btn_characters' ? 'game-btn-clicked' : ''
              }`}
            >
              {!btnFailed.chars ? (
                <img
                  src={BTN_CHARACTERS_PATH}
                  alt="Characters Loadout"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    setBtnFailed((p) => ({ ...p, chars: true }));
                    attemptSafeAutoRestart('Characters button image failed');
                  }}
                  onDragStart={(e) => e.preventDefault()}
                  onContextMenu={(e) => e.preventDefault()}
                  className="w-full h-full object-contain game-img-locked"
                />
              ) : (
                <span className="w-full h-full flex items-center justify-center bg-zinc-900/90 border-2 border-white/50 text-xs font-bold uppercase tracking-wider text-white">
                  Chars
                </span>
              )}
            </button>

            <button
              type="button"
              aria-label="Open Gun Lobby"
              onClick={openWeaponsLobby}
              onContextMenu={(e) => e.preventDefault()}
              className={`relative w-[94px] h-[94px] bg-transparent border-0 p-0 game-btn game-surface-locked drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)] ${
                clickedBtn === 'btn_weapons' ? 'game-btn-clicked' : ''
              }`}
            >
              {!btnFailed.weapons ? (
                <img
                  src={BTN_WEAPONS_PATH}
                  alt="Weapons Armory"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    setBtnFailed((p) => ({ ...p, weapons: true }));
                    attemptSafeAutoRestart('Weapons button image failed');
                  }}
                  onDragStart={(e) => e.preventDefault()}
                  onContextMenu={(e) => e.preventDefault()}
                  className="w-full h-full object-contain game-img-locked"
                />
              ) : (
                <span className="w-full h-full flex items-center justify-center bg-zinc-900/90 border-2 border-white/50 text-xs font-bold uppercase tracking-wider text-white">
                  Guns
                </span>
              )}
            </button>

            <button
              type="button"
              aria-label={currentRoom ? (isHost ? `Start ${MODE_INFO[currentRoom.mode].label}` : 'Toggle Ready') : 'Open Server Browser'}
              onClick={() => fireClick('btn_start_match', handleStart)}
              onContextMenu={(e) => e.preventDefault()}
              className={`relative w-[238px] h-[108px] bg-transparent border-0 p-0 game-btn game-surface-locked drop-shadow-[0_12px_26px_rgba(132,204,22,0.45)] ${
                clickedBtn === 'btn_start_match' ? 'game-btn-clicked' : ''
              }`}
            >
              {!btnFailed.start ? (
                <img
                  src={BTN_START_MATCH_PATH}
                  alt="Start Match"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    setBtnFailed((p) => ({ ...p, start: true }));
                    attemptSafeAutoRestart('Start Match button image failed');
                  }}
                  onDragStart={(e) => e.preventDefault()}
                  onContextMenu={(e) => e.preventDefault()}
                  className="w-full h-full object-contain game-img-locked"
                />
              ) : (
                <span className="w-full h-full flex items-center justify-center bg-lime-500 border-2 border-white text-zinc-950 font-bold text-2xl uppercase tracking-wider" style={{ fontFamily: "'Barlow Condensed', sans-serif" }}>
                  {currentRoom ? (isHost ? 'Start Match' : myRoomMeta?.ready ? 'Ready' : 'Not Ready') : 'Find Server'}
                </span>
              )}
              {!currentRoom && (
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-zinc-950/90 border border-lime-400/70 text-[10px] font-bold uppercase tracking-wider text-lime-400 whitespace-nowrap">
                  Select Server First
                </span>
              )}
              {currentRoom && !isHost && (
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-zinc-950/90 border border-amber-400/70 text-[10px] font-bold uppercase tracking-wider text-amber-300 whitespace-nowrap">
                  {myRoomMeta?.ready ? 'Ready · Waiting Host' : 'Tap to Ready'}
                </span>
              )}
            </button>
          </div>
        </>
      )}

      {/* ==================== CHARACTER LOBBY (FIXED 1280x720) ==================== */}
      {activeView === 'characters' && (
        <div className="relative z-30 w-full h-full">
          {/* Top Navigation Bar */}
          <header className="absolute top-[14px] left-[28px] right-[28px] z-30 flex items-center justify-between">
            <div className="w-[150px] shrink-0" />
            <nav className="flex items-center gap-1.5 bg-black/68 backdrop-blur-md border border-white/15 px-2 py-1 shadow-xl">
              <button
                type="button"
                onClick={() => fireClick('nav_lobby_c', () => setActiveView('main'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold tracking-wider text-zinc-200 hover:text-white hover:bg-white/10 game-btn"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> LOBBY
              </button>
              <button
                type="button"
                onClick={() => fireClick('nav_char_c', () => setActiveView('characters'))}
                className="px-3.5 py-1.5 text-xs font-bold tracking-wider bg-red-600 text-white shadow game-btn"
              >
                CHARACTERS
              </button>
              <button
                type="button"
                onClick={openWeaponsLobby}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold tracking-wider text-zinc-200 hover:text-white hover:bg-white/10 game-btn"
              >
                <Crosshair className="w-3.5 h-3.5 text-red-400" /> WEAPONS
              </button>
              <button
                type="button"
                onClick={() => fireClick('nav_rooms_c', () => setActiveView('rooms'))}
                className="px-3 py-1.5 text-xs font-bold tracking-wider text-zinc-200 hover:text-white hover:bg-white/10 game-btn"
              >
                ROOMS
              </button>
            </nav>
            <div className="flex items-center justify-end gap-2 w-[150px] shrink-0">
              <span className="px-2.5 py-1 bg-black/60 border border-white/15 text-[11px] font-semibold text-white">
                4 Fighters
              </span>
              {onToggleFullscreen && (
                <button
                  type="button"
                  onClick={() => fireClick('fullscreen_c', onToggleFullscreen)}
                  className="p-1.5 bg-black/60 hover:bg-black/80 border border-white/15 text-white game-btn"
                  title="Toggle Fullscreen"
                >
                  {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </header>

          {/* Fixed Left 4-Character Roster Stack */}
          <aside className="absolute left-[28px] top-[100px] bottom-[28px] w-[260px] z-20 flex flex-col justify-center gap-[10px]">
            {AURA_ROSTER.map((fighter) => {
              const selected = fighter.id === rosterId;
              return (
                <button
                  key={fighter.id}
                  type="button"
                  onClick={() => fireClick(`sel_${fighter.id}`, () => onSelectRoster(fighter.id))}
                  className={`text-left p-2.5 border backdrop-blur-md transition-all flex items-center gap-3 game-btn ${
                    selected
                      ? 'bg-red-700/45 border-white shadow-[0_0_24px_rgba(220,38,38,0.55)]'
                      : 'bg-black/68 border-white/18 hover:border-white/45'
                  }`}
                >
                  <div className="w-12 h-14 bg-zinc-900/80 border border-white/20 flex items-start justify-center overflow-hidden shrink-0">
                    <img
                      src={fighter.imagePath}
                      alt={fighter.name}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() => attemptSafeAutoRestart(`Roster thumb failed: ${fighter.id}`)}
                      onContextMenu={(e) => e.preventDefault()}
                      className="w-full h-full object-cover object-top scale-125 game-img-locked"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="text-lg font-bold leading-none text-white truncate"
                        style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
                      >
                        {fighter.name.toUpperCase()}
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 text-lime-400 shrink-0" />}
                    </div>
                    <div className="text-[11px] text-zinc-300 truncate mt-0.5">{fighter.role}</div>
                    <div className="text-[10px] font-bold text-lime-400 truncate mt-0.5">
                      {fighter.defaultWeaponLabel}
                    </div>
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Fixed Center Showroom Pedestal Stage */}
          <div className="absolute left-1/2 -translate-x-1/2 bottom-[148px] w-[350px] h-[455px] z-10 pointer-events-none flex items-end justify-center">
            <AuraCharacterSprite
              rosterId={rosterId}
              showBaseRing={false}
              className="w-full h-full"
            />
          </div>

          {/* Fixed Right Active Character Details & Equip CTA */}
          <aside className="absolute right-[28px] top-[100px] bottom-[28px] w-[290px] z-20 flex flex-col justify-center">
            <div className="bg-black/74 backdrop-blur-md border border-white/20 p-4 space-y-3.5 shadow-2xl">
              <div className="border-b border-white/15 pb-2.5">
                <div className="text-[10px] font-bold uppercase tracking-widest text-red-400">
                  {activeRoster.role} · {activeRoster.defaultWeaponLabel}
                </div>
                <h2
                  className="text-3xl font-bold leading-none text-white mt-0.5"
                  style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
                >
                  {activeRoster.name.toUpperCase()}
                </h2>
                <p className="text-[11px] text-zinc-300 mt-1 leading-snug">
                  {activeRoster.outfitSummary}
                </p>
              </div>

              <div className="flex items-start gap-2.5 bg-white/8 border border-white/12 p-2.5">
                <Zap
                  className="w-4 h-4 shrink-0 mt-0.5"
                  style={{ color: activeRoster.skill.accentHex }}
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">{activeRoster.skill.name}</div>
                  <div className="text-[11px] text-zinc-300 leading-snug mt-0.5">
                    {activeRoster.skill.description}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <StatBar label="Attack" value={activeRoster.stats.attack} accent="#ef4444" />
                <StatBar label="Mobility" value={activeRoster.stats.mobility} accent="#84cc16" />
                <StatBar label="Control" value={activeRoster.stats.control} accent="#facc15" />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={openWeaponsLobby}
                  className="py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs game-btn"
                >
                  Pick Gun
                </button>
                <button
                  type="button"
                  onClick={() => fireClick('equip_char', () => setActiveView('main'))}
                  className="py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-lg game-btn"
                >
                  Equip & Lobby
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ==================== GUN LOBBY / ALL 12 UPLOADED WEAPONS (FIXED 1280x720) ==================== */}
      {activeView === 'weapons' && (
        <div className="relative z-30 w-full h-full">
          {/* Showroom Header + Category Filter */}
          <header className="absolute top-[14px] left-[28px] right-[28px] z-30 flex items-center justify-between">
            <div className="w-[140px] shrink-0" />
            <nav className="flex items-center gap-1.5 bg-black/68 backdrop-blur-md border border-white/15 px-2 py-1 shadow-xl">
              <button
                type="button"
                onClick={() => fireClick('nav_lobby_w', () => setActiveView('main'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold tracking-wider text-zinc-200 hover:text-white hover:bg-white/10 game-btn"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> LOBBY
              </button>
              <button
                type="button"
                onClick={openCharactersLobby}
                className="px-3 py-1.5 text-xs font-bold tracking-wider text-zinc-200 hover:text-white hover:bg-white/10 game-btn"
              >
                CHARACTERS
              </button>
              <button
                type="button"
                onClick={() => fireClick('nav_weapons_w', () => setActiveView('weapons'))}
                className="px-3.5 py-1.5 text-xs font-bold tracking-wider bg-red-600 text-white shadow game-btn"
              >
                WEAPONS ({LOBBY_SHOWCASE_WEAPONS.length})
              </button>
            </nav>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 bg-black/68 backdrop-blur-md border border-white/15 p-1">
                {(
                  [
                    ['all', `ALL (${LOBBY_SHOWCASE_WEAPONS.length})`],
                    ['rifle', 'RIFLES'],
                    ['smg', 'SMG'],
                    ['heavy', 'HEAVY'],
                    ['pistol', 'PISTOL'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => fireClick(`gfilt_${key}`, () => setGunFilter(key))}
                    className={`px-2.5 py-1 text-[11px] font-bold transition-colors whitespace-nowrap game-btn ${
                      gunFilter === key
                        ? 'bg-red-600 text-white'
                        : 'text-zinc-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {onToggleFullscreen && (
                <button
                  type="button"
                  onClick={() => fireClick('fullscreen_w', onToggleFullscreen)}
                  className="p-1.5 bg-black/68 hover:bg-black/85 border border-white/15 text-white game-btn"
                  title="Toggle Fullscreen"
                >
                  {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </header>

          {/* Fixed Left Active Gun Specs Card */}
          <div className="absolute left-[28px] top-[92px] w-[280px] z-20 bg-black/72 backdrop-blur-md border border-white/18 p-4 space-y-2.5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-widest text-red-400">
                {CATEGORY_LABELS[activeWeapon.category]}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-200 bg-white/10 px-2 py-0.5">
                <Shield className="w-3 h-3 text-red-400" />
                {activeWeapon.ammoType}
              </span>
            </div>
            <h2
              className="text-3xl font-bold text-white leading-none"
              style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
            >
              {activeWeapon.name.toUpperCase()}
            </h2>
            <p className="text-[11px] text-zinc-300 leading-snug">{activeWeapon.description}</p>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-1">
              <StatBar label="Damage" value={activeWeapon.damage} max={60} accent="#ef4444" />
              <StatBar label="Range (m)" value={activeWeapon.range} max={260} accent="#84cc16" />
              <StatBar
                label="Fire Rate"
                value={Math.round(activeWeapon.fireRateRps * 10) / 10}
                max={20}
                accent="#facc15"
              />
              <StatBar label="Mag Size" value={activeWeapon.magSize || 1} max={120} accent="#ffffff" />
            </div>
            <button
              type="button"
              onClick={() => fireClick('equip_weapon_done', () => setActiveView('main'))}
              className="w-full py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs tracking-wider shadow-lg game-btn"
            >
              EQUIP {activeWeapon.name.toUpperCase()}
            </button>
          </div>

          {/* Fixed Center Red/White Pedestal Floating Gun Showcase */}
          <div className="absolute left-1/2 -translate-x-1/2 top-[110px] w-[540px] h-[260px] z-10 pointer-events-none flex items-center justify-center">
            <WeaponCutoutImage
              weapon={activeWeapon}
              className="w-full max-h-[245px] drop-shadow-[0_26px_38px_rgba(0,0,0,0.85)] aura-idle-breathe"
            />
          </div>

          {/* Fixed Bottom Arsenal Grid (6 columns x 2 rows = ALL 12 Guns clearly visible!) */}
          <section className="absolute left-[28px] right-[28px] bottom-[18px] z-20">
            <div className="bg-black/76 backdrop-blur-md border border-white/18 p-2.5 shadow-2xl">
              <div className="grid grid-cols-6 gap-2">
                {filteredGuns.map((w) => {
                  const selected = activeWeapon.id === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => fireClick(`wp_${w.id}`, () => onPreviewWeaponChange(w.id))}
                      className={`group relative text-left px-2 py-1.5 border transition-all flex flex-col justify-between gap-1 h-[76px] game-btn ${
                        selected
                          ? 'bg-red-700/45 border-white shadow-[0_0_16px_rgba(220,38,38,0.55)]'
                          : 'bg-zinc-900/75 border-white/12 hover:border-white/45 hover:bg-zinc-800/80'
                      }`}
                    >
                      <div className="h-[42px] w-full flex items-center justify-center overflow-hidden">
                        <WeaponCutoutImage
                          weapon={w}
                          className="max-h-full max-w-full drop-shadow-[0_4px_8px_rgba(0,0,0,0.7)]"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-1 border-t border-white/10 pt-1">
                        <span className="text-[11px] font-bold text-white truncate">
                          {w.name}
                        </span>
                        <span className="text-[9px] font-mono text-lime-400 shrink-0 tabular-nums">
                          {w.damage}DMG
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ==================== PROFILE & SERVER ROOMS MODAL ==================== */}
      {activeView === 'rooms' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-5">
          <div className="w-[740px] max-h-[660px] overflow-y-auto wild-scroll bg-zinc-950/95 backdrop-blur-lg border border-white/20 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/12 pb-3">
              <div>
                <h2
                  className="text-2xl font-bold text-white leading-none"
                  style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
                >
                  SERVER <span className="text-red-500">BROWSER & ROOMS</span>
                </h2>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Zero bots · Create a Private Room (with password) or Public BR Server (up to 100 players).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setServerNotice(null);
                  setActiveView('main');
                }}
                className="p-1.5 bg-white/10 hover:bg-white/20 text-white game-btn"
                aria-label="Close rooms"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {serverNotice && (
              <div className="px-3 py-2 bg-amber-500/15 border border-amber-400/50 text-xs font-semibold text-amber-200">
                {serverNotice}
              </div>
            )}

            {/* Firebase Cloud Server Connection Bar */}
            <div className="flex items-center justify-between gap-3 bg-white/6 border border-white/15 px-3 py-2 text-xs">
              {firebaseSignedIn ? (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 bg-lime-400 shrink-0" />
                    <span className="text-zinc-200 truncate">
                      Firebase Server Active · <strong className="text-white">{firebaseEmail || savedUsername}</strong>
                    </span>
                  </div>
                  {onFirebaseSignOut && (
                    <button
                      type="button"
                      onClick={() => fireClick('fb_signout', onFirebaseSignOut)}
                      className="px-2.5 py-1 bg-white/10 hover:bg-red-600/80 text-white text-[11px] font-semibold game-btn shrink-0"
                    >
                      Sign Out
                    </button>
                  )}
                </>
              ) : (
                <>
                  <span className="text-amber-200 text-[11px]">
                    Sign in with Google to save your profile and host/join Firebase Cloud Servers.
                  </span>
                  {onFirebaseSignIn && (
                    <button
                      type="button"
                      onClick={() => fireClick('fb_signin_modal', onFirebaseSignIn)}
                      className="px-3 py-1 bg-lime-500 hover:bg-lime-400 text-zinc-950 text-[11px] font-bold game-btn shrink-0"
                    >
                      Sign in Google
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Player Profile & Find Friend */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                    {usernameLocked && <Lock className="w-3 h-3 text-lime-400" />}
                    Player Username
                  </span>
                  <button
                    type="button"
                    onClick={() => fireClick('copy_id', handleCopyId)}
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 hover:text-lime-400 tabular-nums"
                  >
                    <span>{playerId || 'ID Pending'}</span>
                    {copiedId ? <Check className="w-3 h-3 text-lime-400" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
                {usernameLocked ? (
                  <div className="bg-white/8 border border-white/15 px-3 py-2 text-sm font-semibold text-white">
                    {savedUsername}
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      maxLength={18}
                      placeholder="1-time username"
                      className="flex-1 min-w-0 bg-white/8 border border-white/20 px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500"
                    />
                    <button
                      type="button"
                      disabled={!connected || draftName.trim().length < 2}
                      onClick={() => fireClick('save_name', handleLockUsername)}
                      className="px-3.5 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-bold game-btn"
                    >
                      Save
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-lime-400" /> Find Friend by Name or ID
                </span>
                <div className="flex gap-2">
                  <input
                    value={searchQuery}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSearchQuery(val);
                      if (val.trim().length >= 2) onSearchPlayers(val.trim());
                    }}
                    placeholder="Friend ID or username"
                    className="flex-1 min-w-0 bg-white/8 border border-white/20 px-3 py-2 text-xs text-white focus:outline-none focus:border-lime-400"
                  />
                  <button
                    type="button"
                    disabled={!connected || searchQuery.trim().length < 2}
                    onClick={() => fireClick('search_go', () => onSearchPlayers(searchQuery.trim()))}
                    className="px-3 bg-white/12 hover:bg-white/22 disabled:opacity-40 text-white text-xs font-semibold game-btn"
                  >
                    Find
                  </button>
                </div>
                {searchResults.length > 0 && (
                  <div className="space-y-1 max-h-24 overflow-y-auto wild-scroll">
                    {searchResults.map((p) => (
                      <div key={p.playerId} className="flex items-center justify-between bg-white/8 px-2.5 py-1.5 text-xs">
                        <span className="text-white truncate">{p.username} · {p.playerId}</span>
                        {p.roomCode && (
                          <button
                            type="button"
                            onClick={() =>
                              fireClick(`join_${p.roomCode}`, () => {
                                const matching = rooms.find((rm) => rm.code === p.roomCode);
                                if (matching?.hasPassword) {
                                  setPromptPwTarget(matching.id);
                                  setPromptPwValue('');
                                } else {
                                  onJoinRoom(p.roomCode!, effectiveName, activeRoster.netCharacter);
                                  setActiveView('main');
                                }
                              })
                            }
                            className="px-2 py-0.5 bg-red-600 text-white text-[10px] font-bold game-btn"
                          >
                            Join
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Create Server (Private Nearby w/ Password OR Public BR w/ Player Quantity) */}
            <div className="border-t border-white/12 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-lime-400">
                  Create Server Room (No Bots)
                </span>
                <div className="flex items-center gap-1 bg-white/8 border border-white/15 p-0.5">
                  <button
                    type="button"
                    onClick={() => fireClick('srv_public', () => handleSwitchServerType('public'))}
                    className={`inline-flex items-center gap-1 px-3 py-1 text-[11px] font-bold game-btn ${
                      serverType === 'public' ? 'bg-lime-500 text-zinc-950' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    <Globe className="w-3 h-3" /> Public BR
                  </button>
                  <button
                    type="button"
                    onClick={() => fireClick('srv_private', () => handleSwitchServerType('private'))}
                    className={`inline-flex items-center gap-1 px-3 py-1 text-[11px] font-bold game-btn ${
                      serverType === 'private' ? 'bg-amber-400 text-zinc-950' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    <Lock className="w-3 h-3" /> Private (Nearby)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 items-end">
                <label className="text-[11px] text-zinc-300 space-y-1 block">
                  <span>Server Name</span>
                  <input
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    maxLength={28}
                    placeholder="Type server name"
                    className="w-full bg-white/8 border border-white/20 px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500"
                  />
                </label>

                <div className="text-[11px] text-zinc-300 space-y-1">
                  <span>Map Mode</span>
                  <div className="flex bg-white/8 border border-white/15 p-0.5 gap-0.5">
                    {(['islands_br', 'friendly', 'explore'] as MapMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => fireClick(`rm_mode_${m}`, () => setMode(m))}
                        className={`flex-1 py-1.5 text-[10px] font-bold game-btn ${
                          mode === m ? 'bg-red-600 text-white' : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        {MODE_INFO[m].short}
                      </button>
                    ))}
                  </div>
                </div>

                {serverType === 'private' ? (
                  <label className="text-[11px] text-zinc-300 space-y-1 block">
                    <span>Password (Optional)</span>
                    <input
                      type="text"
                      value={roomPassword}
                      onChange={(e) => setRoomPassword(e.target.value)}
                      maxLength={24}
                      placeholder="Leave empty or set password"
                      className="w-full bg-white/8 border border-amber-400/40 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </label>
                ) : (
                  <div className="text-[11px] text-zinc-300 space-y-1">
                    <div className="flex items-center justify-between font-mono">
                      <span>Player Qty</span>
                      <span className="text-lime-400 font-bold">{maxPlayers} max</span>
                    </div>
                    <div className="flex gap-1">
                      {[10, 20, 32, 50, 100].map((qty) => (
                        <button
                          key={qty}
                          type="button"
                          onClick={() => setMaxPlayers(qty)}
                          className={`flex-1 py-1.5 text-[10px] font-mono font-bold border game-btn ${
                            maxPlayers === qty
                              ? 'bg-lime-500 text-zinc-950 border-white'
                              : 'bg-white/8 text-zinc-200 border-white/15 hover:border-white/40'
                          }`}
                        >
                          {qty}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-4 pt-1">
                <label className="flex-1 flex items-center gap-3 text-[11px] font-mono text-zinc-300">
                  <span className="whitespace-nowrap">Players: {maxPlayers}</span>
                  <input
                    type="range"
                    min={2}
                    max={serverType === 'public' ? 100 : 16}
                    value={maxPlayers}
                    onChange={(e) => setMaxPlayers(Number(e.target.value))}
                    className="flex-1 accent-red-600"
                  />
                </label>

                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => fireClick('create_room', handleCreate)}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-bold game-btn"
                >
                  <Plus className="w-3.5 h-3.5" /> Create {serverType === 'private' ? 'Private Room' : 'Public BR Server'}
                </button>
              </div>
            </div>

            {/* Live Servers & Search Filter */}
            <div className="border-t border-white/12 pt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-zinc-200 shrink-0 inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-lime-400" /> Live Servers ({filteredRooms.length})
                </span>
                <div className="flex-1 relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={serverSearch}
                    onChange={(e) => setServerSearch(e.target.value)}
                    placeholder="Type server name, code, host, or BR/Private..."
                    className="w-full bg-white/8 border border-white/20 pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-lime-400"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => fireClick('refresh_rooms', onRefreshRooms)}
                  className="p-1.5 bg-white/8 hover:bg-white/15 border border-white/15 text-zinc-200 hover:text-white game-btn"
                  title="Refresh Servers"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {filteredRooms.length === 0 ? (
                <p className="text-xs text-zinc-400 border border-dashed border-white/15 p-3 text-center">
                  {rooms.length === 0
                    ? 'No live servers yet. Create a Private or Public BR server above.'
                    : 'No servers match your search.'}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto wild-scroll">
                  {filteredRooms.map((r) => (
                    <div key={r.id} className="bg-white/8 border border-white/12 px-3 py-2 text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate flex items-center gap-1.5">
                            {r.serverType === 'private' ? (
                              <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                            ) : (
                              <Globe className="w-3 h-3 text-lime-400 shrink-0" />
                            )}
                            <span className="truncate">{r.name}</span>
                            {r.hasPassword && (
                              <span className="px-1.5 py-0.5 bg-amber-500/20 border border-amber-400/40 text-[9px] font-bold text-amber-300">
                                PASSWORD
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-zinc-400 tabular-nums mt-0.5">
                            {r.code} · {r.serverType === 'private' ? 'PRIVATE' : 'PUBLIC BR'} · {MODE_INFO[r.mode]?.short ?? r.mode} · {r.players}/{r.maxPlayers} · Host: {r.hostName}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={(r.phase !== 'lobby' && r.mode === 'islands_br') || r.players >= r.maxPlayers}
                          onClick={() => fireClick(`join_r_${r.id}`, () => handleTryJoinRoom(r))}
                          className="px-3 py-1 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-bold game-btn shrink-0"
                        >
                          {r.phase !== 'lobby' && r.mode === 'islands_br' ? 'In Match' : 'Join'}
                        </button>
                      </div>

                      {promptPwTarget === r.id && (
                        <div className="flex gap-2 pt-1 border-t border-white/10">
                          <input
                            type="password"
                            value={promptPwValue}
                            onChange={(e) => setPromptPwValue(e.target.value)}
                            placeholder="Enter room password"
                            className="flex-1 bg-black/60 border border-amber-400/50 px-2.5 py-1 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => fireClick(`pw_go_${r.id}`, () => handleConfirmPasswordJoin(r.id))}
                            className="px-3 py-1 bg-lime-500 hover:bg-lime-400 text-zinc-950 text-xs font-bold game-btn"
                          >
                            Enter
                          </button>
                          <button
                            type="button"
                            onClick={() => setPromptPwTarget(null)}
                            className="px-2 py-1 bg-white/10 text-zinc-300 text-xs game-btn"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Room code"
                  maxLength={8}
                  className="w-36 bg-white/8 border border-white/20 px-3 py-2 text-xs font-mono uppercase tracking-wider text-white focus:outline-none focus:border-red-500"
                />
                <input
                  type="password"
                  value={joinPassword}
                  onChange={(e) => setJoinPassword(e.target.value)}
                  placeholder="Password (if Private)"
                  maxLength={24}
                  className="flex-1 bg-white/8 border border-white/20 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={!connected || joinCode.trim().length < 3}
                  onClick={() =>
                    fireClick('join_code', () => {
                      onJoinRoom(joinCode.trim(), effectiveName, activeRoster.netCharacter, joinPassword.trim() || undefined);
                      setActiveView('main');
                    })
                  }
                  className="px-4 bg-white/15 hover:bg-white/25 disabled:opacity-40 text-white text-xs font-semibold game-btn"
                >
                  Join Server
                </button>
              </div>
              {errorMsg && <p className="text-xs text-red-400 font-medium">{errorMsg}</p>}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TOP-RIGHT SETTINGS MODAL ==================== */}
      {settingsOpen && (
        <div className="absolute inset-0 z-40 bg-black/72 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="w-[460px] bg-zinc-950/96 border border-white/22 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/12 pb-3">
              <h2
                className="text-2xl font-bold text-white inline-flex items-center gap-2"
                style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
              >
                <Sliders className="w-5 h-5 text-lime-400" />
                GAME <span className="text-red-500">SETTINGS</span>
              </h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="p-1.5 bg-white/10 hover:bg-white/20 text-white game-btn"
                aria-label="Close settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {/* Graphics Quality */}
              <div className="flex items-center justify-between gap-3 bg-white/6 border border-white/12 p-3">
                <div>
                  <div className="font-bold text-white">Graphics Quality</div>
                  <div className="text-[11px] text-zinc-400">Adjust shadow & foliage detail for your device</div>
                </div>
                <div className="flex bg-black/60 border border-white/15 p-0.5 gap-0.5">
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => fireClick(`set_gfx_${q}`, () => onGraphicsChange(q))}
                      className={`px-2.5 py-1 text-[11px] font-bold game-btn ${
                        graphicsQuality === q ? 'bg-red-600 text-white' : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {q === 'low' ? 'Low' : q === 'medium' ? 'Med' : 'High'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sound Audio */}
              <div className="flex items-center justify-between gap-3 bg-white/6 border border-white/12 p-3">
                <div>
                  <div className="font-bold text-white">Master Audio</div>
                  <div className="text-[11px] text-zinc-400">Gunfire, footsteps, engines, and lobby clicks</div>
                </div>
                <button
                  type="button"
                  onClick={() => fireClick('set_mute', () => onToggleMute?.())}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-bold text-[11px] border game-btn ${
                    muted
                      ? 'bg-zinc-800 border-white/20 text-zinc-300'
                      : 'bg-lime-500 border-white text-zinc-950'
                  }`}
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{muted ? 'Muted' : 'Sound On'}</span>
                </button>
              </div>

              {/* Camera Look Sensitivity */}
              <div className="bg-white/6 border border-white/12 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">Aim & Look Sensitivity</span>
                  <span className="font-mono font-bold text-lime-400">{sensitivity.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.2}
                  step={0.05}
                  value={sensitivity}
                  onChange={(e) => onSensitivityChange?.(Number(e.target.value))}
                  className="w-full accent-red-600"
                />
              </div>

              {/* Mobile On-Screen Buttons */}
              <div className="flex items-center justify-between gap-3 bg-white/6 border border-white/12 p-3">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-lime-400 shrink-0" />
                  <div>
                    <div className="font-bold text-white">Mobile Buttons</div>
                    <div className="text-[11px] text-zinc-400">On-screen joystick, sit, lay, fire & jump</div>
                  </div>
                </div>
                <div className="flex bg-black/60 border border-white/15 p-0.5 gap-0.5">
                  {(['auto', 'on', 'off'] as const).map((tm) => (
                    <button
                      key={tm}
                      type="button"
                      onClick={() => fireClick(`set_touch_${tm}`, () => onTouchModeChange?.(tm))}
                      className={`px-2.5 py-1 text-[11px] font-bold uppercase game-btn ${
                        touchMode === tm ? 'bg-red-600 text-white' : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {tm}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/12">
              <button
                type="button"
                onClick={() => fireClick('set_restart', triggerManualSafeRestart)}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white/10 hover:bg-red-700/80 text-amber-300 font-semibold text-xs game-btn"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Safe Restart Game
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs game-btn"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
