import { useCallback, useEffect, useRef, useState } from 'react';
import { Trophy, RotateCcw, LogOut } from 'lucide-react';
import { BrArmoryModal } from './components/BrArmoryModal';
import { BrHud } from './components/BrHud';
import { BrMapModal } from './components/BrMapModal';
import { LobbyOverlay } from './components/LobbyOverlay';
import { MatchLoadingScreen } from './components/MatchLoadingScreen';
import { BattleRoyaleWorld, type BrHudSnapshot } from './game/brWorld';
import {
  MatchLifecycleController,
  type LoadingSnapshot,
} from './game/matchLifecycle';
import { NetClient } from './game/netClient';
import type {
  GraphicsQuality,
  LootNetState,
  MapMode,
  PlayerNetState,
  PlayerProfileSummary,
  RoomFullSnapshot,
  RoomSummary,
  ServerMsg,
  VehicleNetState,
} from './game/netTypes';
import { AURA_ROSTER_BY_ID, DEFAULT_ROSTER_ID, type AuraRosterId } from './game/roster';
import type { HealDef } from './game/weapons';

interface EndedInfo {
  winnerId: string | null;
  winnerName: string;
  placements: Array<{ id: string; name: string; kills: number; damage: number; placement: number }>;
}

interface PendingMatchPayload {
  room: RoomFullSnapshot;
  entities: PlayerNetState[];
  loot: LootNetState[];
  vehicles: VehicleNetState[];
}

const DEFAULT_HUD: BrHudSnapshot = {
  mode: 'islands_br',
  graphicsQuality: 'high',
  aliveCount: 1,
  totalCombatants: 1,
  kills: 0,
  damageDealt: 0,
  hp: 100,
  maxHp: 100,
  boost: 0,
  vestLv: 1,
  vestDur: 200,
  vestMaxDur: 200,
  helmetLv: 1,
  helmetDur: 90,
  helmetMaxDur: 90,
  activeSlot: 0,
  activeWeaponRange: 235,
  slots: [
    { weaponId: 'ak47_scoped', mag: 30 },
    { weaponId: 'm134_vulcan', mag: 120 },
    { weaponId: 'deagle', mag: 7 },
    { weaponId: 'carbon_bat', mag: 0 },
  ],
  ammoBag: { '5.56mm': 120, '7.62mm': 90, '9mm': 90, '.45 ACP': 60, 'Heavy Belt': 200, none: 0 },
  heals: { bandage: 5, medkit: 1, energy_drink: 2 },
  reloading: false,
  reloadProgress: 0,
  healing: null,
  healProgress: 0,
  stance: 'stand',
  animState: 'gun_hold',
  cameraMode: 'first',
  ads: false,
  inVehicle: false,
  vehicleKind: null,
  vehicleSpeedKmh: 0,
  inWater: false,
  zone: {
    enabled: true,
    phase: 1,
    centerX: 0,
    centerZ: 0,
    currentRadius: 620,
    targetCenterX: 0,
    targetCenterZ: 0,
    targetRadius: 340,
    timeRemainingSec: 32,
    shrinking: false,
    damagePerSec: 2,
  },
  outsideZone: false,
  distToSafe: 0,
  playerX: 0,
  playerY: 4,
  playerZ: 56,
  playerYaw: 0,
  killFeed: [],
  nearbyPrompt: null,
  damageFlash: 0,
  hitmarkerTimer: 0,
  hitmarkerHeadshot: false,
  hitmarkerKill: false,
  hurtBy: '',
  pointerLocked: false,
  assetsProgress: 0,
  assetsLabel: '',
  assetsReady: false,
  minimapPlayers: [],
  minimapVehicles: [],
  minimapLootCount: 0,
  muted: false,
  rosterId: DEFAULT_ROSTER_ID,
  skillName: AURA_ROSTER_BY_ID[DEFAULT_ROSTER_ID].skill.name,
  skillShortLabel: AURA_ROSTER_BY_ID[DEFAULT_ROSTER_ID].skill.shortLabel,
  skillCooldown: 0,
  skillCooldownMax: AURA_ROSTER_BY_ID[DEFAULT_ROSTER_ID].skill.cooldownSec,
  skillActiveTimer: 0,
  skillAccentHex: AURA_ROSTER_BY_ID[DEFAULT_ROSTER_ID].skill.accentHex,
};

const INITIAL_LOADING: LoadingSnapshot = {
  phase: 'LobbyState',
  mode: 'islands_br',
  stage: 'connecting_server',
  statusText: 'Connecting to game server...',
  progress: 0,
  slowConnection: false,
  error: null,
  startedAt: 0,
  elapsedMs: 0,
};

/**
 * Aura Boyes root app wired to the explicit MatchLifecycleController state machine:
 *   LobbyState -> ServerConnectAndAssetLoadState -> MatchLoadingComplete -> GameplayHUDState -> MatchEndedState -> LobbyState
 *
 * CRITICAL GUARANTEE:
 * - In LobbyState, NO BattleRoyaleWorld, NO WebGLRenderer, NO map assets, and NO render loop exist.
 * - On Cancel / Exit / Unmount, all 3D resources and cached textures are completely disposed.
 */
export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<BattleRoyaleWorld | null>(null);
  const netRef = useRef<NetClient | null>(null);
  const lifecycleRef = useRef<MatchLifecycleController | null>(null);

  const quickSoloPendingRef = useRef(false);
  const youIdRef = useRef<string | null>(null);
  const matchReadyResolverRef = useRef<((payload: PendingMatchPayload) => void) | null>(null);
  const lastLaunchParamsRef = useRef<{ kind: 'quick'; playerName: string; mode: MapMode } | { kind: 'host'; mode: MapMode } | null>(null);
  const rosterIdRef = useRef<AuraRosterId>(DEFAULT_ROSTER_ID);
  const previewWeaponRef = useRef<string>(AURA_ROSTER_BY_ID[DEFAULT_ROSTER_ID].defaultWeaponId ?? 'p90');
  const gfxRef = useRef<GraphicsQuality>('high');

  const [lifecycle, setLifecycle] = useState<LoadingSnapshot>(INITIAL_LOADING);
  const [connected, setConnected] = useState(false);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [currentRoom, setCurrentRoom] = useState<RoomFullSnapshot | null>(null);
  const [youId, setYouId] = useState<string | null>(null);
  const [playerId, setPlayerId] = useState<string>(() => {
    try {
      return localStorage.getItem('wz_player_id') || '';
    } catch {
      return '';
    }
  });
  const [savedUsername, setSavedUsername] = useState<string>(() => {
    try {
      return localStorage.getItem('wz_username') || '';
    } catch {
      return '';
    }
  });
  const [usernameLocked, setUsernameLocked] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem('wz_username'));
    } catch {
      return false;
    }
  });
  const [searchResults, setSearchResults] = useState<PlayerProfileSummary[]>([]);
  const [rosterId, setRosterId] = useState<AuraRosterId>(DEFAULT_ROSTER_ID);
  const [previewWeaponId, setPreviewWeaponId] = useState<string>(AURA_ROSTER_BY_ID[DEFAULT_ROSTER_ID].defaultWeaponId ?? 'ak47_scoped');
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(() => {
    try {
      const saved = localStorage.getItem('wz_gfx');
      return saved === 'low' || saved === 'medium' || saved === 'high' ? saved : 'high';
    } catch {
      return 'high';
    }
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hud, setHud] = useState<BrHudSnapshot>(DEFAULT_HUD);
  const [modal, setModal] = useState<'none' | 'map' | 'armory'>('none');
  const [ended, setEnded] = useState<EndedInfo | null>(null);

  useEffect(() => {
    rosterIdRef.current = rosterId;
  }, [rosterId]);

  useEffect(() => {
    previewWeaponRef.current = previewWeaponId;
  }, [previewWeaponId]);

  useEffect(() => {
    gfxRef.current = graphicsQuality;
  }, [graphicsQuality]);

  /** Strict teardown ensuring zero map/WebGL leaks back into Lobby. */
  const disposeMatchWorld = useCallback(() => {
    quickSoloPendingRef.current = false;
    matchReadyResolverRef.current = null;
    const w = worldRef.current;
    if (w) {
      worldRef.current = null;
      w.releasePointerLock();
      w.dispose();
    }
    if (mountRef.current) {
      mountRef.current.innerHTML = '';
    }
    setModal('none');
    setWebglError(null);
  }, []);

  /**
   * Initialize lifecycle controller + lightweight WebSocket lobby connection.
   * Notice: NO BattleRoyaleWorld is created here!
   */
  useEffect(() => {
    const lifecycleCtrl = new MatchLifecycleController({
      onStateChange: (snap) => setLifecycle(snap),
      onDisposeWorld: disposeMatchWorld,
    });
    lifecycleRef.current = lifecycleCtrl;

    const net = new NetClient((isConn) => setConnected(isConn));
    netRef.current = net;

    const unsub = net.onMessage((msg: ServerMsg) => {
      switch (msg.type) {
        case 'welcome':
          youIdRef.current = msg.clientId;
          setYouId(msg.clientId);
          worldRef.current?.setIdentity(msg.clientId);
          try {
            const storedId = localStorage.getItem('wz_player_id') || undefined;
            const storedName = localStorage.getItem('wz_username');
            if (storedName) {
              net.send({ type: 'register_profile', playerId: storedId, username: storedName });
            }
          } catch {
            // ignore storage errors
          }
          break;
        case 'profile_registered':
          setPlayerId(msg.playerId);
          setSavedUsername(msg.username);
          setUsernameLocked(true);
          try {
            localStorage.setItem('wz_player_id', msg.playerId);
            localStorage.setItem('wz_username', msg.username);
          } catch {
            // ignore storage errors
          }
          break;
        case 'search_results':
          setSearchResults(msg.results);
          break;
        case 'room_list':
          setRooms(msg.rooms);
          break;
        case 'error':
          setErrorMsg(msg.message);
          if (lifecycleCtrl.getPhase() === 'ServerConnectAndAssetLoadState') {
            lifecycleCtrl.failLoad(msg.message);
          }
          break;
        case 'room_joined':
          setErrorMsg(null);
          youIdRef.current = msg.youId;
          setYouId(msg.youId);
          worldRef.current?.setIdentity(msg.youId);
          setCurrentRoom(msg.room);
          setEnded(null);
          if (quickSoloPendingRef.current) {
            quickSoloPendingRef.current = false;
            net.send({ type: 'start_match' });
          }
          break;
        case 'room_updated':
          setCurrentRoom(msg.room);
          if (msg.room.phase === 'lobby' && lifecycleCtrl.getPhase() !== 'LobbyState') {
            setEnded(null);
            lifecycleCtrl.returnToLobby();
          }
          break;
        case 'match_started': {
          setCurrentRoom(msg.room);
          setEnded(null);
          setModal('none');
          const payload: PendingMatchPayload = {
            room: msg.room,
            entities: msg.entities,
            loot: msg.loot,
            vehicles: msg.vehicles,
          };
          if (matchReadyResolverRef.current) {
            const resolve = matchReadyResolverRef.current;
            matchReadyResolverRef.current = null;
            resolve(payload);
          } else if (lifecycleCtrl.getPhase() === 'LobbyState') {
            // Non-host player receiving match_started from room host: run the dedicated loader flow!
            void runMatchLoadFlow(msg.room.mode, Promise.resolve(payload));
          }
          break;
        }
        case 'world_tick':
          worldRef.current?.applyWorldTick(msg.entities, msg.vehicles, msg.zone, msg.aliveCount);
          break;
        case 'shot_fx':
          worldRef.current?.onShotFx(msg.weaponId, msg.ox, msg.oy, msg.oz, msg.dx, msg.dy, msg.dz);
          break;
        case 'blood_fx':
          worldRef.current?.spawnBloodBurst(msg.x, msg.y, msg.z, msg.headshot);
          break;
        case 'hit_confirm':
          worldRef.current?.onHitConfirm(msg.damage, msg.headshot, msg.killed);
          break;
        case 'you_damaged':
          worldRef.current?.onYouDamaged(msg.amount, msg.byName, msg.vestLv, msg.vestDur, msg.helmetLv, msg.helmetDur, msg.hp);
          break;
        case 'kill_feed':
          worldRef.current?.onKillFeed(msg.entry);
          break;
        case 'loot_picked':
          worldRef.current?.onLootPicked(msg.lootId, msg.byId, msg.kind, msg.itemId, msg.level, msg.qty);
          break;
        case 'match_ended':
          worldRef.current?.releasePointerLock();
          setEnded({ winnerId: msg.winnerId, winnerName: msg.winnerName, placements: msg.placements });
          lifecycleCtrl.enterMatchEnded();
          break;
      }
    });

    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (lifecycleCtrl.getPhase() !== 'GameplayHUDState') return;
      if (e.code === 'KeyM') {
        setModal((prev) => {
          const next = prev === 'map' ? 'none' : 'map';
          if (next !== 'none') worldRef.current?.releasePointerLock();
          return next;
        });
      } else if (e.code === 'KeyI' || e.code === 'Tab') {
        e.preventDefault();
        setModal((prev) => {
          const next = prev === 'armory' ? 'none' : 'armory';
          if (next !== 'none') worldRef.current?.releasePointerLock();
          return next;
        });
      } else if (e.code === 'Escape') {
        setModal('none');
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      unsub();
      lifecycleCtrl.dispose();
      net.dispose();
      lifecycleRef.current = null;
      netRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disposeMatchWorld]);

  /**
   * Core Match Loading Pipeline:
   * 1. Enter ServerConnectAndAssetLoadState (renders MatchLoadingScreen immediately).
   * 2. Instantiate BattleRoyaleWorld ONLY now (zero map in Lobby!).
   * 3. Load map assets asynchronously with real 0–100% progress & abort support.
   * 4. Wait for server match_started payload.
   * 5. Sync roster & weapons, init 3D world, transition MatchLoadingComplete -> GameplayHUDState.
   */
  const runMatchLoadFlow = useCallback(async (mode: MapMode, matchPayloadPromise: Promise<PendingMatchPayload>) => {
    const lifecycleCtrl = lifecycleRef.current;
    const net = netRef.current;
    const mount = mountRef.current;
    if (!lifecycleCtrl || !net || !mount) return;

    const abortCtrl = lifecycleCtrl.beginMatchLoad(mode);
    const signal = abortCtrl.signal;

    try {
      lifecycleCtrl.updateProgress('connecting_server', 8, 'Connecting to game server...');
      // Allow React to paint MatchLoadingScreen cleanly before instantiating Three.js
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      if (signal.aborted) return;

      disposeMatchWorld();

      let world: BattleRoyaleWorld;
      try {
        world = new BattleRoyaleWorld(mount, {
          onHudUpdate: (snap) => setHud(snap),
          onSendPlayerState: (state) => net.send({ type: 'player_state', state }),
          onSendShoot: (p) => net.send({ type: 'shoot', ...p }),
          onSendPickupLoot: (lootId) => net.send({ type: 'pickup_loot', lootId }),
          onSendUseHeal: (healId) => net.send({ type: 'use_heal', healId }),
          onSendVehicleEnter: (vehicleId) => net.send({ type: 'vehicle_enter', vehicleId }),
          onSendVehicleExit: (x, y, z) => net.send({ type: 'vehicle_exit', x, y, z }),
          onSendVehicleUpdate: (vehicleId, x, y, z, yaw, speed) =>
            net.send({ type: 'vehicle_update', vehicleId, x, y, z, yaw, speed }),
          onSendVehicleRoadkill: (vehicleId, targetId, speed) =>
            net.send({ type: 'vehicle_roadkill', vehicleId, targetId, speed }),
          onWebglContextLost: (lost) => {
            setWebglError(
              lost
                ? '3D graphics context was interrupted. Return to lobby or reload to recover.'
                : null,
            );
          },
        });
      } catch {
        throw new Error('Could not start 3D graphics (WebGL unavailable). Close unused tabs or reload.');
      }

      if (signal.aborted) {
        world.dispose();
        return;
      }

      worldRef.current = world;
      world.setGraphicsQuality(gfxRef.current);
      world.setRosterCharacter(rosterIdRef.current, previewWeaponRef.current);
      if (youIdRef.current) world.setIdentity(youIdRef.current);

      // Stream & preload map assets with real progress mapped to 12%..84%
      lifecycleCtrl.updateProgress('loading_assets', 12, 'Loading map assets...');
      await world.preloadAssets((label, pct) => {
        const mapped = 12 + Math.round((pct / 100) * 72);
        lifecycleCtrl.updateProgress('loading_assets', mapped, `Loading map assets... (${label})`);
      }, signal);

      if (signal.aborted) return;

      // Sync with server match state (86%..94%)
      lifecycleCtrl.updateProgress('syncing_state', 88, 'Syncing roster & weapons...');
      const payload = await matchPayloadPromise;
      if (signal.aborted) return;

      lifecycleCtrl.updateProgress('initializing_world', 95, 'Preparing battlefield...');
      world.setIdentity(youIdRef.current || payload.room.players.find((p) => p.name === savedUsername)?.id || '');
      world.setRosterCharacter(rosterIdRef.current, previewWeaponRef.current);
      world.initMatch(payload.room.mode, payload.entities, payload.loot, payload.vehicles, payload.room.zone);

      // Only AFTER both server & assets hit 100%, reveal live gameplay HUD
      lifecycleCtrl.completeMatchLoad(() => {
        world.requestPointerLock();
      });
    } catch (err) {
      if (signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Failed to load match.';
      lifecycleCtrl.failLoad(msg);
    }
  }, [disposeMatchWorld, savedUsername]);

  const waitForMatchStarted = useCallback((signal: AbortSignal): Promise<PendingMatchPayload> => {
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        matchReadyResolverRef.current = null;
        reject(new DOMException('Aborted', 'AbortError'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      matchReadyResolverRef.current = (payload) => {
        signal.removeEventListener('abort', onAbort);
        resolve(payload);
      };
    });
  }, []);

  const handleRegisterProfile = useCallback((username: string) => {
    setErrorMsg(null);
    netRef.current?.send({ type: 'register_profile', playerId: playerId || undefined, username });
  }, [playerId]);

  const handleSearchPlayers = useCallback((query: string) => {
    netRef.current?.send({ type: 'search_player', query });
  }, []);

  const handleSelectRoster = useCallback((id: AuraRosterId) => {
    setRosterId(id);
    const def = AURA_ROSTER_BY_ID[id];
    const nextW = def.defaultWeaponId ?? '';
    setPreviewWeaponId(nextW);
    worldRef.current?.setRosterCharacter(id, nextW);
  }, []);

  const handleGraphicsChange = useCallback((q: GraphicsQuality) => {
    setGraphicsQuality(q);
    try {
      localStorage.setItem('wz_gfx', q);
    } catch {
      // ignore storage errors
    }
    worldRef.current?.setGraphicsQuality(q);
  }, []);

  const handleCreateRoom = useCallback((opts: {
    name: string;
    playerName: string;
    maxPlayers: number;
    botsCount: number;
    mode: MapMode;
    character: 'eldreda' | 'soldier';
  }) => {
    setErrorMsg(null);
    netRef.current?.send({ type: 'create_room', playerId: playerId || undefined, ...opts });
  }, [playerId]);

  const handleQuickStart = useCallback((playerName: string, character: 'eldreda' | 'soldier', mode: MapMode) => {
    const net = netRef.current;
    const lifecycleCtrl = lifecycleRef.current;
    if (!net || !lifecycleCtrl) return;

    setErrorMsg(null);
    lastLaunchParamsRef.current = { kind: 'quick', playerName, mode };
    quickSoloPendingRef.current = true;

    const payloadPromise = new Promise<PendingMatchPayload>((resolve, reject) => {
      matchReadyResolverRef.current = resolve;
      window.setTimeout(() => {
        if (matchReadyResolverRef.current === resolve) {
          matchReadyResolverRef.current = null;
          reject(new Error('Game server did not respond in time. Please retry.'));
        }
      }, 20_000);
    });

    net.send({
      type: 'create_room',
      name: `${playerName}'s ${mode === 'explore' ? 'Explore' : mode === 'friendly' ? 'Friendly' : 'BR'}`,
      playerName,
      playerId: playerId || undefined,
      maxPlayers: 8,
      botsCount: mode === 'explore' ? 0 : 11,
      mode,
      character,
    });

    void runMatchLoadFlow(mode, payloadPromise);
  }, [playerId, runMatchLoadFlow]);

  const handleHostStartMatch = useCallback((mode: MapMode) => {
    const net = netRef.current;
    const lifecycleCtrl = lifecycleRef.current;
    if (!net || !lifecycleCtrl) return;

    lastLaunchParamsRef.current = { kind: 'host', mode };
    const payloadPromise = new Promise<PendingMatchPayload>((resolve, reject) => {
      matchReadyResolverRef.current = resolve;
      window.setTimeout(() => {
        if (matchReadyResolverRef.current === resolve) {
          matchReadyResolverRef.current = null;
          reject(new Error('Game server did not respond in time. Please retry.'));
        }
      }, 20_000);
    });

    net.send({ type: 'start_match' });
    void runMatchLoadFlow(mode, payloadPromise);
  }, [runMatchLoadFlow]);

  const handleCancelLoad = useCallback(() => {
    netRef.current?.send({ type: 'leave_room' });
    setCurrentRoom(null);
    setEnded(null);
    lifecycleRef.current?.returnToLobby();
  }, []);

  const handleRetryLoad = useCallback(() => {
    const params = lastLaunchParamsRef.current;
    if (!params) {
      handleCancelLoad();
      return;
    }
    if (params.kind === 'host') {
      handleHostStartMatch(params.mode);
    } else {
      handleQuickStart(params.playerName, AURA_ROSTER_BY_ID[rosterId].netCharacter, params.mode);
    }
  }, [handleCancelLoad, handleHostStartMatch, handleQuickStart, rosterId]);

  const handleJoinRoom = useCallback((roomIdOrCode: string, playerName: string, character: 'eldreda' | 'soldier') => {
    setErrorMsg(null);
    netRef.current?.send({ type: 'join_room', roomIdOrCode, playerName, playerId: playerId || undefined, character });
  }, [playerId]);

  const handleLeaveRoom = useCallback(() => {
    netRef.current?.send({ type: 'leave_room' });
    setCurrentRoom(null);
    setEnded(null);
    lifecycleRef.current?.returnToLobby();
  }, []);

  const handleTouchAction = useCallback((action: string) => {
    const w = worldRef.current;
    if (!w) return;
    if (action === 'fireStart') w.triggerFire(true);
    else if (action === 'fireEnd') w.triggerFire(false);
    else if (action === 'adsToggle') w.triggerAds(!hud.ads);
    else if (action === 'jump') w.triggerJump();
    else if (action === 'sit') w.toggleCrouch();
    else if (action === 'lay') w.toggleProne();
    else if (action === 'roll') w.triggerRoll();
    else if (action === 'reload') w.triggerReload();
    else if (action === 'interact') w.triggerInteract();
    else if (action === 'heal') w.triggerHeal();
    else if (action === 'skill') w.triggerSkill();
  }, [hud.ads]);

  const myPlacement = ended?.placements.find((p) => p.id === youId);
  const showLobby = lifecycle.phase === 'LobbyState';
  const showLoading = lifecycle.phase === 'ServerConnectAndAssetLoadState' || lifecycle.phase === 'MatchLoadingComplete';
  const showGameplayHud = lifecycle.phase === 'GameplayHUDState';
  const showEnded = lifecycle.phase === 'MatchEndedState' && Boolean(ended);

  // Keep void helper referenced cleanly so lint never flags unused wait helper
  void waitForMatchStarted;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-zinc-100">
      {/* Match-only WebGL mount container: stays completely empty in LobbyState */}
      <div
        ref={mountRef}
        className={`w-full h-full ${showLobby ? 'hidden pointer-events-none' : 'block bg-zinc-950'}`}
      />

      {/* Graceful WebGL context recovery notice (only during active match) */}
      {!showLobby && webglError && (
        <div className="fixed inset-0 z-50 bg-zinc-950/94 flex items-center justify-center p-6 text-stone-100">
          <div className="max-w-md w-full bg-white text-zinc-900 border border-red-600/40 p-6 space-y-4 text-center shadow-2xl">
            <h2 className="text-2xl font-bold text-red-600" style={{ fontFamily: "'Barlow Condensed', sans-serif" }}>
              3D Graphics Paused
            </h2>
            <p className="text-sm text-zinc-600 leading-relaxed">{webglError}</p>
            <div className="flex gap-2 justify-center">
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-xs"
              >
                <LogOut className="w-4 h-4" /> Back to Lobby
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white font-semibold text-xs"
              >
                <RotateCcw className="w-4 h-4" /> Reload
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. LobbyState — Zero 3D map, red-and-white Aura Boyes UI + animated roster character */}
      {showLobby && (
        <LobbyOverlay
          connected={connected}
          rooms={rooms}
          currentRoom={currentRoom}
          youId={youId}
          playerId={playerId}
          savedUsername={savedUsername}
          usernameLocked={usernameLocked}
          searchResults={searchResults}
          errorMsg={errorMsg}
          rosterId={rosterId}
          previewWeaponId={previewWeaponId}
          graphicsQuality={graphicsQuality}
          onSelectRoster={handleSelectRoster}
          onPreviewWeaponChange={setPreviewWeaponId}
          onRegisterProfile={handleRegisterProfile}
          onSearchPlayers={handleSearchPlayers}
          onGraphicsChange={handleGraphicsChange}
          onRefreshRooms={() => netRef.current?.send({ type: 'list_rooms' })}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onStartMatch={handleHostStartMatch}
          onQuickStart={handleQuickStart}
        />
      )}

      {/* 2. ServerConnectAndAssetLoadState -> MatchLoadingComplete */}
      {showLoading && (
        <MatchLoadingScreen
          loading={lifecycle}
          rosterId={rosterId}
          onCancel={handleCancelLoad}
          onRetry={handleRetryLoad}
        />
      )}

      {/* 3. GameplayHUDState — Live 3D HUD + Joystick + Combat & Skill Buttons */}
      {showGameplayHud && (
        <BrHud
          hud={hud}
          onSelectSlot={(idx) => worldRef.current?.selectSlot(idx)}
          onToggleMute={() => worldRef.current?.toggleMute()}
          onCycleGraphics={handleGraphicsChange}
          onOpenMap={() => { worldRef.current?.releasePointerLock(); setModal('map'); }}
          onOpenArmory={() => { worldRef.current?.releasePointerLock(); setModal('armory'); }}
          onLeaveMatch={handleLeaveRoom}
          onTouchMove={(x, y) => worldRef.current?.setTouchMove(x, y)}
          onTouchLook={(dx, dy) => worldRef.current?.addTouchLook(dx, dy)}
          onTouchAction={handleTouchAction}
        />
      )}

      {/* Interactive Tactical Map */}
      {showGameplayHud && modal === 'map' && (
        <BrMapModal hud={hud} onClose={() => setModal('none')} />
      )}

      {/* Armory & Gear Modal */}
      {showGameplayHud && modal === 'armory' && (
        <BrArmoryModal
          hud={hud}
          onClose={() => setModal('none')}
          onUseHeal={(id: HealDef['id']) => worldRef.current?.triggerHeal(id)}
          onEquipWeapon={(weaponId: string) => worldRef.current?.equipAnyWeapon(weaponId)}
        />
      )}

      {/* 4. MatchEndedState */}
      {showEnded && ended && (
        <div className="fixed inset-0 z-40 bg-zinc-950/88 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-white text-zinc-900 border border-red-600/35 p-6 space-y-5 text-center shadow-2xl">
            <div className="flex justify-center">
              <Trophy className={`w-12 h-12 ${ended.winnerId === youId ? 'text-red-600' : 'text-zinc-400'}`} />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-widest text-red-600">
                {ended.winnerId === youId ? 'Victory!' : 'Match Finished'}
              </div>
              <h2 className="text-4xl font-bold mt-1 text-zinc-900" style={{ fontFamily: "'Barlow Condensed', sans-serif" }}>
                #{myPlacement?.placement ?? '-'} / {ended.placements.length}
              </h2>
              <p className="text-sm text-zinc-600 mt-1">
                Champion: <span className="text-zinc-900 font-semibold">{ended.winnerName}</span>
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-xs bg-zinc-50 border border-zinc-200 p-3">
              <div>
                <div className="text-zinc-500">KILLS</div>
                <div className="text-xl font-bold text-red-600">{myPlacement?.kills ?? hud.kills}</div>
              </div>
              <div>
                <div className="text-zinc-500">DAMAGE</div>
                <div className="text-xl font-bold text-zinc-900">{myPlacement?.damage ?? hud.damageDealt}</div>
              </div>
              <div>
                <div className="text-zinc-500">RANK</div>
                <div className="text-xl font-bold text-zinc-900">#{myPlacement?.placement ?? '-'}</div>
              </div>
            </div>

            <div className="flex gap-2">
              {currentRoom?.hostId === youId && (
                <button
                  type="button"
                  onClick={() => netRef.current?.send({ type: 'restart_room' })}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold text-sm game-btn"
                >
                  <RotateCcw className="w-4 h-4" /> Play Again
                </button>
              )}
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-sm game-btn"
              >
                <LogOut className="w-4 h-4" /> Return to Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
