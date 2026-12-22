import { useCallback, useEffect, useRef, useState } from 'react';
import { Trophy, RotateCcw, LogOut, Maximize2, Smartphone } from 'lucide-react';
import { BrArmoryModal } from './components/BrArmoryModal';
import { BrHud } from './components/BrHud';
import { BrMapModal } from './components/BrMapModal';
import { LobbyOverlay } from './components/LobbyOverlay';
import { LOADING_SPLASH_BG, MatchLoadingScreen } from './components/MatchLoadingScreen';
import { BattleRoyaleWorld, type BrHudSnapshot } from './game/brWorld';
import {
  auth,
  onAuthStateChanged,
  signInWithGooglePopup,
  signOutFirebase,
  type User,
} from './firebase';
import {
  createFirebaseRoom,
  ensureUserAccountAndProfile,
  joinFirebaseRoom,
  leaveFirebaseRoom,
  lockProfileUsername,
  recordFirebaseMatchEnd,
  searchFirebaseProfiles,
  startFirebaseMatch,
  subscribeActiveRooms,
  subscribeRoomSession,
  toRoomFullSnapshot,
  updateFirebaseMemberLoadout,
  type FirebaseMemberDoc,
  type FirebaseProfileDoc,
} from './game/firebaseServer';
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
  ServerType,
  VehicleNetState,
} from './game/netTypes';
import { AURA_ROSTER, AURA_ROSTER_BY_ID, DEFAULT_ROSTER_ID, type AuraRosterId } from './game/roster';
import { attemptSafeAutoRestart, triggerManualSafeRestart } from './game/safeRecovery';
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

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints ?? 0) > 0
  );
}

/**
 * Aura Boyes root app wired to the explicit MatchLifecycleController state machine:
 *   LobbyState -> ServerConnectAndAssetLoadState -> MatchLoadingComplete -> GameplayHUDState -> MatchEndedState -> LobbyState
 *
 * Strictly locked to 16:9 horizontal framing (fixed 1280x720 virtual stage in Lobby/Loading
 * + centered 16:9 horizontal viewport in gameplay) so buttons/characters never shift or stretch to 9:16.
 */
export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<BattleRoyaleWorld | null>(null);
  const netRef = useRef<NetClient | null>(null);
  const lifecycleRef = useRef<MatchLifecycleController | null>(null);

  const youIdRef = useRef<string | null>(null);
  const matchReadyResolverRef = useRef<((payload: PendingMatchPayload) => void) | null>(null);
  const payloadTimeoutRef = useRef<number | null>(null);
  const lastLaunchParamsRef = useRef<{ kind: 'host'; mode: MapMode } | null>(null);
  const rosterIdRef = useRef<AuraRosterId>(DEFAULT_ROSTER_ID);
  const previewWeaponRef = useRef<string>(AURA_ROSTER_BY_ID[DEFAULT_ROSTER_ID].defaultWeaponId ?? 'p90');
  const gfxRef = useRef<GraphicsQuality>('high');
  const mutedRef = useRef<boolean>(false);
  const sensRef = useRef<number>(1.0);

  const returnTimersRef = useRef<number[]>([]);
  const [bootState, setBootState] = useState<{ active: boolean; progress: number; status: string; returnToLobby?: boolean }>({
    active: true,
    progress: 14,
    status: 'Starting Aura Boyes...',
    returnToLobby: false,
  });

  const clearReturnTimers = useCallback(() => {
    for (const id of returnTimersRef.current) window.clearTimeout(id);
    returnTimersRef.current = [];
  }, []);

  const showLobbyReturnLoading = useCallback(() => {
    clearReturnTimers();
    setBootState({ active: true, progress: 18, status: 'Closing match...', returnToLobby: true });
    const steps: Array<[number, number, string]> = [
      [220, 48, 'Preparing lobby artwork...'],
      [480, 78, 'Syncing squad lobby...'],
      [740, 100, 'Entering lobby...'],
    ];
    for (const [delay, progress, status] of steps) {
      returnTimersRef.current.push(
        window.setTimeout(() => {
          setBootState({ active: true, progress, status, returnToLobby: true });
        }, delay),
      );
    }
    returnTimersRef.current.push(
      window.setTimeout(() => {
        setBootState({ active: false, progress: 100, status: 'Ready', returnToLobby: false });
      }, 920),
    );
  }, [clearReturnTimers]);

  useEffect(() => clearReturnTimers, [clearReturnTimers]);

  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1280,
    vh: typeof window !== 'undefined' ? window.innerHeight : 720,
    isFullscreen: typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  }));
  const [isTouchDevice, setIsTouchDevice] = useState(() => detectTouchDevice());
  const [portraitBypassed, setPortraitBypassed] = useState(false);

  const [lifecycle, setLifecycle] = useState<LoadingSnapshot>(INITIAL_LOADING);
  const [connected, setConnected] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firebaseProfile, setFirebaseProfile] = useState<FirebaseProfileDoc | null>(null);
  const [firebaseRooms, setFirebaseRooms] = useState<RoomSummary[]>([]);
  const [firebaseRoomId, setFirebaseRoomId] = useState<string | null>(null);
  const [firebaseRoomSnapshot, setFirebaseRoomSnapshot] = useState<RoomFullSnapshot | null>(null);
  const firebaseMembersRef = useRef<FirebaseMemberDoc[]>([]);
  const firebaseRoomIdRef = useRef<string | null>(null);
  const firebaseRoomSnapRef = useRef<RoomFullSnapshot | null>(null);
  const firebaseUserRef = useRef<User | null>(null);
  const firebaseProfileRef = useRef<FirebaseProfileDoc | null>(null);
  const lastWsSyncKeyRef = useRef<string>('');
  const loadoutDebounceRef = useRef<number | null>(null);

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
      if (saved === 'low' || saved === 'medium' || saved === 'high') return saved;
    } catch {
      // ignore storage errors
    }
    return detectTouchDevice() ? 'low' : 'high';
  });
  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wz_muted') === '1';
    } catch {
      return false;
    }
  });
  const [sensitivity, setSensitivity] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('wz_sens'));
      if (Number.isFinite(v) && v >= 0.3 && v <= 2.5) return v;
    } catch {
      // ignore
    }
    return 1.0;
  });
  const [touchMode, setTouchMode] = useState<'auto' | 'on' | 'off'>(() => {
    try {
      const v = localStorage.getItem('wz_touch');
      if (v === 'on' || v === 'off' || v === 'auto') return v;
    } catch {
      // ignore
    }
    return 'auto';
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

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    sensRef.current = sensitivity;
  }, [sensitivity]);

  useEffect(() => {
    firebaseRoomIdRef.current = firebaseRoomId;
  }, [firebaseRoomId]);

  useEffect(() => {
    firebaseRoomSnapRef.current = firebaseRoomSnapshot;
  }, [firebaseRoomSnapshot]);

  useEffect(() => {
    firebaseUserRef.current = firebaseUser;
  }, [firebaseUser]);

  useEffect(() => {
    firebaseProfileRef.current = firebaseProfile;
  }, [firebaseProfile]);

  // Firebase Auth readiness gate + Profile sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user || !user.emailVerified) {
        setFirebaseProfile(null);
        setFirebaseRooms([]);
        setFirebaseRoomId(null);
        setFirebaseRoomSnapshot(null);
        return;
      }
      try {
        let localName = '';
        let localPid = '';
        try {
          localName = localStorage.getItem('wz_username') || '';
          localPid = localStorage.getItem('wz_player_id') || '';
        } catch {
          // ignore
        }
        const prof = await ensureUserAccountAndProfile(user, localName, localPid);
        setFirebaseProfile(prof);
        setPlayerId(prof.playerId);
        setSavedUsername(prof.username);
        setUsernameLocked(prof.usernameLocked);
        try {
          localStorage.setItem('wz_player_id', prof.playerId);
          if (prof.usernameLocked) localStorage.setItem('wz_username', prof.username);
        } catch {
          // ignore
        }
        netRef.current?.send({
          type: 'register_profile',
          playerId: prof.playerId,
          username: prof.username,
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not load Firebase profile.');
      }
    });
    return unsub;
  }, []);

  // Firestore Live Active Server Rooms listener (gated by Auth readiness)
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) return;
    const unsub = subscribeActiveRooms((list) => {
      setFirebaseRooms(list);
    });
    return unsub;
  }, [authReady, firebaseUser]);

  // Firestore Joined Room Session listener (syncs friends, loadouts & start state)
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified || !firebaseRoomId) {
      setFirebaseRoomSnapshot(null);
      firebaseMembersRef.current = [];
      return;
    }
    const unsub = subscribeRoomSession(firebaseRoomId, (roomDoc, members) => {
      firebaseMembersRef.current = members;
      if (!roomDoc) {
        setFirebaseRoomId(null);
        setFirebaseRoomSnapshot(null);
        return;
      }
      const snap = toRoomFullSnapshot(roomDoc, members);
      setFirebaseRoomSnapshot(snap);

      // Keep WebSocket room hydrated with matching Firestore room metadata & host
      const isHost = roomDoc.hostUid === firebaseUser.uid;
      const prof = firebaseProfileRef.current;
      const syncKey = `${roomDoc.id}:${roomDoc.code}:${isHost}:${rosterIdRef.current}:${previewWeaponRef.current}`;
      if (lastWsSyncKeyRef.current !== syncKey) {
        lastWsSyncKeyRef.current = syncKey;
        netRef.current?.send({
          type: 'sync_firebase_room',
          roomId: roomDoc.id,
          code: roomDoc.code,
          name: roomDoc.name,
          serverType: roomDoc.serverType,
          hasPassword: roomDoc.hasPassword,
          mode: roomDoc.mode,
          maxPlayers: roomDoc.maxPlayers,
          isHost,
          playerName: prof?.username || savedUsername || firebaseUser.displayName || 'Survivor',
          playerId: prof?.playerId || undefined,
          character: AURA_ROSTER_BY_ID[rosterIdRef.current].netCharacter,
          rosterId: rosterIdRef.current,
          weaponId: previewWeaponRef.current,
        });
      }
    });
    return unsub;
  }, [authReady, firebaseUser, firebaseRoomId, savedUsername]);

  // Dynamic viewport & fullscreen tracking (fixes mobile browser bar clipping + orientation rotation)
  useEffect(() => {
    const syncViewport = () => {
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      setViewport({
        vw: Math.max(320, vw),
        vh: Math.max(200, vh),
        isFullscreen: Boolean(document.fullscreenElement),
      });
      setIsTouchDevice(detectTouchDevice());
      if (vw >= vh) {
        setPortraitBypassed(false);
      }
      requestAnimationFrame(() => {
        worldRef.current?.forceResize();
      });
    };

    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    document.addEventListener('fullscreenchange', syncViewport);
    window.visualViewport?.addEventListener('resize', syncViewport);

    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      document.removeEventListener('fullscreenchange', syncViewport);
      window.visualViewport?.removeEventListener('resize', syncViewport);
    };
  }, []);

  const enterFullscreenAndLandscape = useCallback(async () => {
    try {
      const root = document.documentElement;
      if (!document.fullscreenElement && typeof root.requestFullscreen === 'function') {
        await root.requestFullscreen();
      }
    } catch {
      // ignore if iframe / browser restricts fullscreen
    }
    try {
      const orient = screen.orientation as { lock?: (mode: string) => Promise<void> } | undefined;
      if (orient && typeof orient.lock === 'function') {
        await orient.lock('landscape');
      }
    } catch {
      // ignore on iOS Safari / desktop where orientation lock isn't supported
    }
    setPortraitBypassed(true);
    requestAnimationFrame(() => worldRef.current?.forceResize());
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        await document.exitFullscreen();
        return;
      }
    } catch {
      // ignore
    }
    await enterFullscreenAndLandscape();
  }, [enterFullscreenAndLandscape]);

  // Fast initial game-launch splash (~750ms max 1.5s) preloading ONLY Lobby backdrop & 4 character cutouts
  useEffect(() => {
    let cancelled = false;
    const urls = [
      LOADING_SPLASH_BG,
      '/assets/aistudio/Gemini_Generated_Image_02881386556b82ad_b251ff2a.jpeg',
      ...AURA_ROSTER.map((r) => r.imagePath),
    ];
    let loadedCount = 0;
    const preloadImg = (src: string) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = src;
      }).then(() => {
        if (cancelled) return;
        loadedCount += 1;
        const pct = Math.min(92, 18 + Math.round((loadedCount / urls.length) * 74));
        setBootState((prev) => (prev.active ? { ...prev, progress: pct, status: 'Preparing lobby...' } : prev));
      });

    const minDelay = new Promise<void>((r) => window.setTimeout(r, 700));
    const maxCap = new Promise<void>((r) => window.setTimeout(r, 1500));

    void Promise.race([
      Promise.all([minDelay, ...urls.map(preloadImg)]),
      maxCap,
    ]).then(() => {
      if (cancelled) return;
      setBootState({ active: true, progress: 100, status: 'Entering lobby...' });
      window.setTimeout(() => {
        if (!cancelled) setBootState({ active: false, progress: 100, status: 'Ready' });
      }, 120);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  /** Disposes only the WebGL/3D world resources without wiping active match-start handshakes. */
  const disposeWorldResourcesOnly = useCallback(() => {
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

  /** Strict full teardown (Cancel / Exit / Return to Lobby / Fail): clears pending handshakes + 3D world. */
  const disposeMatchWorld = useCallback(() => {
    matchReadyResolverRef.current = null;
    if (payloadTimeoutRef.current !== null) {
      window.clearTimeout(payloadTimeoutRef.current);
      payloadTimeoutRef.current = null;
    }
    disposeWorldResourcesOnly();
  }, [disposeWorldResourcesOnly]);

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
          break;
        case 'room_updated':
          setCurrentRoom(msg.room);
          if (msg.room.phase === 'lobby' && lifecycleCtrl.getPhase() !== 'LobbyState') {
            setEnded(null);
            setErrorMsg(null);
            setWebglError(null);
            setModal('none');
            lifecycleCtrl.returnToLobby();
            showLobbyReturnLoading();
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
            if (payloadTimeoutRef.current !== null) {
              window.clearTimeout(payloadTimeoutRef.current);
              payloadTimeoutRef.current = null;
            }
            resolve(payload);
          } else if (lifecycleCtrl.getPhase() === 'LobbyState') {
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
        case 'match_ended': {
          worldRef.current?.releasePointerLock();
          setEnded({ winnerId: msg.winnerId, winnerName: msg.winnerName, placements: msg.placements });
          lifecycleCtrl.enterMatchEnded();
          const fbUser = firebaseUserRef.current;
          const fbProf = firebaseProfileRef.current;
          const fbRoomId = firebaseRoomIdRef.current;
          const fbSnap = firebaseRoomSnapRef.current;
          if (fbUser && fbProf && fbRoomId) {
            const myStat = msg.placements.find((p) => p.id === youIdRef.current);
            const isHost = firebaseMembersRef.current.some((m) => m.uid === fbUser.uid && m.isHost);
            void recordFirebaseMatchEnd(fbRoomId, fbUser, fbProf, {
              roomName: fbSnap?.name ?? 'Aura Server',
              mode: fbSnap?.mode ?? 'islands_br',
              isHost,
              winnerName: msg.winnerName,
              won: msg.winnerId === youIdRef.current,
              kills: myStat?.kills ?? 0,
              participantUids: firebaseMembersRef.current.map((m) => m.uid),
            }).catch(() => {
              // ignore duplicate end writes
            });
          }
          break;
        }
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
   * 3. Load lightweight essential assets (~1-2s) asynchronously with 0-100% progress.
   * 4. Wait for server match_started payload (without ever clearing active handshakes!).
   * 5. Init 3D world & stream high-detail buildings/forests/weapons smoothly in background.
   */
  const runMatchLoadFlow = useCallback(async (mode: MapMode, matchPayloadPromise: Promise<PendingMatchPayload>) => {
    const lifecycleCtrl = lifecycleRef.current;
    const net = netRef.current;
    const mount = mountRef.current;
    if (!lifecycleCtrl || !net || !mount) return;

    const abortCtrl = lifecycleCtrl.beginMatchLoad(mode);
    const signal = abortCtrl.signal;

    try {
      lifecycleCtrl.updateProgress('connecting_server', 10, 'Connecting to game server...');
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      if (signal.aborted) return;

      // Clear only any old 3D world resources — DO NOT clear quickSoloPendingRef or matchReadyResolverRef!
      disposeWorldResourcesOnly();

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
            if (lost) {
              attemptSafeAutoRestart('WebGL graphics context lost');
            }
            setWebglError(
              lost
                ? '3D graphics context was interrupted. Return to lobby or tap Safe Restart to recover.'
                : null,
            );
          },
          onFatalError: (reason) => {
            const restarting = attemptSafeAutoRestart(reason);
            if (!restarting) {
              setWebglError(`${reason} Tap Safe Restart to reload cleanly.`);
            }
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
      world.setSensitivity(sensRef.current);
      if (mutedRef.current) world.toggleMute();
      world.setRosterCharacter(rosterIdRef.current, previewWeaponRef.current);
      if (youIdRef.current) world.setIdentity(youIdRef.current);

      // Load essential lightweight Wave 1 assets quickly (18%..82%)
      lifecycleCtrl.updateProgress('loading_assets', 18, 'Preparing island terrain...');
      await world.preloadAssets((label, pct) => {
        const mapped = 18 + Math.round((pct / 100) * 64);
        lifecycleCtrl.updateProgress('loading_assets', mapped, `${label}...`);
      }, signal);

      if (signal.aborted) return;

      // Sync with server match state (85%..95%)
      lifecycleCtrl.updateProgress('syncing_state', 86, 'Joining battlefield...');
      const payload = await matchPayloadPromise;
      if (signal.aborted) return;

      lifecycleCtrl.updateProgress('initializing_world', 95, 'Spawning squad...');
      world.setIdentity(youIdRef.current || payload.room.players.find((p) => p.name === savedUsername)?.id || '');
      world.setRosterCharacter(rosterIdRef.current, previewWeaponRef.current);
      world.initMatch(payload.room.mode, payload.entities, payload.loot, payload.vehicles, payload.room.zone);

      // Only AFTER both server & essential assets hit 100%, reveal live gameplay HUD
      lifecycleCtrl.completeMatchLoad(() => {
        world.forceResize();
        world.requestPointerLock();
      });
    } catch (err) {
      if (signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Failed to load match.';
      lifecycleCtrl.failLoad(msg);
    }
  }, [disposeWorldResourcesOnly, savedUsername]);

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

  const handleFirebaseSignIn = useCallback(async () => {
    setErrorMsg(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Sign-In cancelled.');
    }
  }, []);

  const handleFirebaseSignOut = useCallback(async () => {
    const rid = firebaseRoomIdRef.current;
    const u = firebaseUserRef.current;
    if (rid && u) {
      const next = firebaseMembersRef.current.find((m) => m.uid !== u.uid) ?? null;
      await leaveFirebaseRoom(rid, u.uid, next).catch(() => {});
    }
    setFirebaseRoomId(null);
    setFirebaseRoomSnapshot(null);
    lastWsSyncKeyRef.current = '';
    await signOutFirebase();
  }, []);

  const handleRegisterProfile = useCallback(async (username: string) => {
    setErrorMsg(null);
    const fbUser = firebaseUserRef.current;
    if (fbUser && fbUser.emailVerified) {
      try {
        const clean = await lockProfileUsername(fbUser, username);
        setSavedUsername(clean);
        setUsernameLocked(true);
        setFirebaseProfile((p) => (p ? { ...p, username: clean, usernameLower: clean.toLowerCase(), usernameLocked: true } : p));
        try {
          localStorage.setItem('wz_username', clean);
        } catch {
          // ignore
        }
        netRef.current?.send({ type: 'register_profile', playerId: playerId || undefined, username: clean });
        return;
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to save username.');
        return;
      }
    }
    netRef.current?.send({ type: 'register_profile', playerId: playerId || undefined, username });
  }, [playerId]);

  const handleSearchPlayers = useCallback(async (query: string) => {
    if (firebaseUserRef.current?.emailVerified) {
      try {
        const results = await searchFirebaseProfiles(query);
        setSearchResults(results);
        return;
      } catch {
        // fallback to WS search
      }
    }
    netRef.current?.send({ type: 'search_player', query });
  }, []);

  const scheduleFirebaseLoadoutSync = useCallback((nextRoster: AuraRosterId, nextWeapon: string) => {
    const rid = firebaseRoomIdRef.current;
    const u = firebaseUserRef.current;
    if (!rid || !u) return;
    if (loadoutDebounceRef.current !== null) {
      window.clearTimeout(loadoutDebounceRef.current);
    }
    loadoutDebounceRef.current = window.setTimeout(() => {
      loadoutDebounceRef.current = null;
      void updateFirebaseMemberLoadout(rid, u.uid, {
        rosterId: nextRoster,
        weaponId: nextWeapon,
      }).catch(() => {});
    }, 1000);
  }, []);

  const handleSelectRoster = useCallback((id: AuraRosterId) => {
    setRosterId(id);
    const def = AURA_ROSTER_BY_ID[id];
    const nextW = def.defaultWeaponId ?? '';
    setPreviewWeaponId(nextW);
    worldRef.current?.setRosterCharacter(id, nextW);
    netRef.current?.send({ type: 'update_lobby_loadout', rosterId: id, weaponId: nextW });
    scheduleFirebaseLoadoutSync(id, nextW);
  }, [scheduleFirebaseLoadoutSync]);

  const handlePreviewWeaponChange = useCallback((weaponId: string) => {
    setPreviewWeaponId(weaponId);
    worldRef.current?.setRosterCharacter(rosterIdRef.current, weaponId);
    netRef.current?.send({ type: 'update_lobby_loadout', rosterId: rosterIdRef.current, weaponId });
    scheduleFirebaseLoadoutSync(rosterIdRef.current, weaponId);
  }, [scheduleFirebaseLoadoutSync]);

  const handleGraphicsChange = useCallback((q: GraphicsQuality) => {
    setGraphicsQuality(q);
    try {
      localStorage.setItem('wz_gfx', q);
    } catch {
      // ignore storage errors
    }
    worldRef.current?.setGraphicsQuality(q);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('wz_muted', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
    worldRef.current?.toggleMute();
  }, []);

  const handleSensitivityChange = useCallback((s: number) => {
    const clamped = Math.max(0.3, Math.min(2.5, Math.round(s * 20) / 20));
    setSensitivity(clamped);
    try {
      localStorage.setItem('wz_sens', String(clamped));
    } catch {
      // ignore
    }
    worldRef.current?.setSensitivity(clamped);
  }, []);

  const handleTouchModeChange = useCallback((nextMode: 'auto' | 'on' | 'off') => {
    setTouchMode(nextMode);
    try {
      localStorage.setItem('wz_touch', nextMode);
    } catch {
      // ignore
    }
  }, []);

  const handleCreateRoom = useCallback(async (opts: {
    name: string;
    playerName: string;
    maxPlayers: number;
    serverType: ServerType;
    password?: string;
    mode: MapMode;
    character: 'eldreda' | 'soldier';
    rosterId: AuraRosterId;
    weaponId: string;
  }) => {
    setErrorMsg(null);
    let fbUser = firebaseUserRef.current;
    let fbProf = firebaseProfileRef.current;
    if (!fbUser || !fbUser.emailVerified) {
      try {
        fbUser = await signInWithGooglePopup();
        fbProf = await ensureUserAccountAndProfile(fbUser, opts.playerName, playerId);
        setFirebaseUser(fbUser);
        setFirebaseProfile(fbProf);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Sign in with Google to host a Firebase Cloud Server.');
        return;
      }
    }
    if (!fbProf) {
      fbProf = await ensureUserAccountAndProfile(fbUser, opts.playerName, playerId);
      setFirebaseProfile(fbProf);
    }

    try {
      const prevRid = firebaseRoomIdRef.current;
      if (prevRid) {
        const next = firebaseMembersRef.current.find((m) => m.uid !== fbUser.uid) ?? null;
        await leaveFirebaseRoom(prevRid, fbUser.uid, next).catch(() => {});
      }
      const created = await createFirebaseRoom(fbUser, fbProf, opts);
      lastWsSyncKeyRef.current = '';
      setFirebaseRoomId(created.roomId);
      netRef.current?.send({
        type: 'sync_firebase_room',
        roomId: created.roomId,
        code: created.code,
        name: created.name,
        serverType: created.serverType,
        hasPassword: created.hasPassword,
        mode: created.mode,
        maxPlayers: created.maxPlayers,
        isHost: true,
        playerName: opts.playerName,
        playerId: fbProf.playerId,
        character: opts.character,
        rosterId: opts.rosterId,
        weaponId: opts.weaponId,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create Firebase server.');
    }
  }, [playerId]);

  const handleHostStartMatch = useCallback((mode: MapMode) => {
    const net = netRef.current;
    const lifecycleCtrl = lifecycleRef.current;
    if (!net || !lifecycleCtrl) return;

    const rid = firebaseRoomIdRef.current;
    const u = firebaseUserRef.current;
    const prof = firebaseProfileRef.current;
    if (rid && u && firebaseRoomSnapshot) {
      void startFirebaseMatch(rid).catch(() => {});
      net.send({
        type: 'sync_firebase_room',
        roomId: rid,
        code: firebaseRoomSnapshot.code,
        name: firebaseRoomSnapshot.name,
        serverType: firebaseRoomSnapshot.serverType,
        hasPassword: firebaseRoomSnapshot.hasPassword,
        mode: firebaseRoomSnapshot.mode,
        maxPlayers: firebaseRoomSnapshot.maxPlayers,
        isHost: true,
        playerName: prof?.username || savedUsername || 'Survivor',
        playerId: prof?.playerId || undefined,
        character: AURA_ROSTER_BY_ID[rosterIdRef.current].netCharacter,
        rosterId: rosterIdRef.current,
        weaponId: previewWeaponRef.current,
      });
    }

    lastLaunchParamsRef.current = { kind: 'host', mode };
    if (payloadTimeoutRef.current !== null) {
      window.clearTimeout(payloadTimeoutRef.current);
      payloadTimeoutRef.current = null;
    }
    const payloadPromise = new Promise<PendingMatchPayload>((resolve, reject) => {
      matchReadyResolverRef.current = resolve;
      payloadTimeoutRef.current = window.setTimeout(() => {
        payloadTimeoutRef.current = null;
        if (matchReadyResolverRef.current === resolve) {
          matchReadyResolverRef.current = null;
          reject(new Error('Game server did not respond in time. Please retry.'));
        }
      }, 25_000);
    });

    net.send({ type: 'start_match' });
    void runMatchLoadFlow(mode, payloadPromise);
  }, [firebaseRoomSnapshot, runMatchLoadFlow, savedUsername]);

  const handleCancelLoad = useCallback(() => {
    const rid = firebaseRoomIdRef.current;
    const u = firebaseUserRef.current;
    if (rid && u) {
      const next = firebaseMembersRef.current.find((m) => m.uid !== u.uid) ?? null;
      void leaveFirebaseRoom(rid, u.uid, next).catch(() => {});
      setFirebaseRoomId(null);
      setFirebaseRoomSnapshot(null);
    }
    lastWsSyncKeyRef.current = '';
    netRef.current?.send({ type: 'leave_room' });
    setCurrentRoom(null);
    setEnded(null);
    setErrorMsg(null);
    setWebglError(null);
    setModal('none');
    lifecycleRef.current?.returnToLobby();
    showLobbyReturnLoading();
  }, [showLobbyReturnLoading]);

  const handleRetryLoad = useCallback(() => {
    const params = lastLaunchParamsRef.current;
    if (!params) {
      handleCancelLoad();
      return;
    }
    handleHostStartMatch(params.mode);
  }, [handleCancelLoad, handleHostStartMatch]);

  const handleJoinRoom = useCallback(async (
    roomIdOrCode: string,
    playerName: string,
    character: 'eldreda' | 'soldier',
    password?: string,
  ) => {
    setErrorMsg(null);
    let fbUser = firebaseUserRef.current;
    let fbProf = firebaseProfileRef.current;
    if (!fbUser || !fbUser.emailVerified) {
      try {
        fbUser = await signInWithGooglePopup();
        fbProf = await ensureUserAccountAndProfile(fbUser, playerName, playerId);
        setFirebaseUser(fbUser);
        setFirebaseProfile(fbProf);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Sign in with Google to join a Firebase Cloud Server.');
        return;
      }
    }
    if (!fbProf) {
      fbProf = await ensureUserAccountAndProfile(fbUser, playerName, playerId);
      setFirebaseProfile(fbProf);
    }

    try {
      const prevRid = firebaseRoomIdRef.current;
      if (prevRid && prevRid !== roomIdOrCode) {
        const next = firebaseMembersRef.current.find((m) => m.uid !== fbUser.uid) ?? null;
        await leaveFirebaseRoom(prevRid, fbUser.uid, next).catch(() => {});
      }
      const joined = await joinFirebaseRoom(fbUser, fbProf, roomIdOrCode, {
        playerName,
        password,
        rosterId: rosterIdRef.current,
        weaponId: previewWeaponRef.current,
      });
      lastWsSyncKeyRef.current = '';
      setFirebaseRoomId(joined.id);
      netRef.current?.send({
        type: 'sync_firebase_room',
        roomId: joined.id,
        code: joined.code,
        name: joined.name,
        serverType: joined.serverType,
        hasPassword: joined.hasPassword,
        mode: joined.mode,
        maxPlayers: joined.maxPlayers,
        isHost: joined.hostUid === fbUser.uid,
        playerName,
        playerId: fbProf.playerId,
        character,
        rosterId: rosterIdRef.current,
        weaponId: previewWeaponRef.current,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to join Firebase server.');
    }
  }, [playerId]);

  const handleSetReady = useCallback((ready: boolean) => {
    netRef.current?.send({ type: 'set_ready', ready });
    const rid = firebaseRoomIdRef.current;
    const u = firebaseUserRef.current;
    if (rid && u) {
      void updateFirebaseMemberLoadout(rid, u.uid, { ready }).catch(() => {});
    }
  }, []);

  const handleLeaveRoom = useCallback(() => {
    const rid = firebaseRoomIdRef.current;
    const u = firebaseUserRef.current;
    if (rid && u) {
      const next = firebaseMembersRef.current.find((m) => m.uid !== u.uid) ?? null;
      void leaveFirebaseRoom(rid, u.uid, next).catch(() => {});
      setFirebaseRoomId(null);
      setFirebaseRoomSnapshot(null);
    }
    lastWsSyncKeyRef.current = '';
    netRef.current?.send({ type: 'leave_room' });
    setCurrentRoom(null);
    setEnded(null);
    setErrorMsg(null);
    setWebglError(null);
    setModal('none');
    lifecycleRef.current?.returnToLobby();
    showLobbyReturnLoading();
  }, [showLobbyReturnLoading]);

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

  // Strict 16:9 Horizontal Viewport Calculation (no 9:16 distortion, fixed element proportions everywhere)
  const stageScale = Math.max(0.15, Math.min(viewport.vw / 1280, viewport.vh / 720));
  const gameW = Math.round(1280 * stageScale);
  const gameH = Math.round(720 * stageScale);
  const showRotatePrompt = isTouchDevice && viewport.vw < viewport.vh && !portraitBypassed;

  void waitForMatchStarted;

  const effectiveTouchDevice = touchMode === 'on' ? true : touchMode === 'off' ? false : isTouchDevice;

  return (
    <div className="relative w-[100dvw] h-[100dvh] overflow-hidden bg-zinc-950 flex items-center justify-center select-none">
      {/* Strict 16:9 Horizontal Game Viewport Window */}
      <div
        className="relative overflow-hidden bg-zinc-950 shadow-[0_0_60px_rgba(0,0,0,0.85)]"
        style={{ width: `${gameW}px`, height: `${gameH}px` }}
      >
        {/* Match-only WebGL mount container: empty in LobbyState, always keeps non-zero 16:9 layout box */}
        <div
          ref={mountRef}
          className={`w-full h-full ${showLobby || bootState.active ? 'opacity-0 pointer-events-none' : 'opacity-100 bg-zinc-950'}`}
        />

        {/* 0. Initial Game Startup Loading Screen (briefly warms Lobby artwork & cutouts) */}
        {bootState.active && showLobby && (
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden z-40"
            style={{
              width: '1280px',
              height: '720px',
              transform: `translate(-50%, -50%) scale(${stageScale})`,
              transformOrigin: 'center center',
            }}
          >
            <MatchLoadingScreen
              bootMode={!bootState.returnToLobby}
              returnToLobby={Boolean(bootState.returnToLobby)}
              rosterId={rosterId}
              loading={{
                ...INITIAL_LOADING,
                progress: bootState.progress,
                statusText: bootState.status,
              }}
            />
          </div>
        )}

        {/* 1. LobbyState — Fixed 1280x720 scaled 16:9 stage (zero moving buttons or changing character sizes) */}
        {!bootState.active && showLobby && (
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden"
            style={{
              width: '1280px',
              height: '720px',
              transform: `translate(-50%, -50%) scale(${stageScale})`,
              transformOrigin: 'center center',
            }}
          >
            <LobbyOverlay
              connected={connected}
              firebaseSignedIn={Boolean(firebaseUser && firebaseUser.emailVerified)}
              firebaseEmail={firebaseUser?.email ?? null}
              onFirebaseSignIn={handleFirebaseSignIn}
              onFirebaseSignOut={handleFirebaseSignOut}
              rooms={firebaseUser?.emailVerified ? firebaseRooms : rooms}
              currentRoom={firebaseUser?.emailVerified ? firebaseRoomSnapshot : currentRoom}
              youId={firebaseUser?.emailVerified ? firebaseUser.uid : youId}
              playerId={playerId}
              savedUsername={savedUsername}
              usernameLocked={usernameLocked}
              searchResults={searchResults}
              errorMsg={errorMsg}
              rosterId={rosterId}
              previewWeaponId={previewWeaponId}
              graphicsQuality={graphicsQuality}
              muted={muted}
              sensitivity={sensitivity}
              touchMode={touchMode}
              isFullscreen={viewport.isFullscreen}
              onToggleFullscreen={handleToggleFullscreen}
              onSelectRoster={handleSelectRoster}
              onPreviewWeaponChange={handlePreviewWeaponChange}
              onRegisterProfile={handleRegisterProfile}
              onSearchPlayers={handleSearchPlayers}
              onGraphicsChange={handleGraphicsChange}
              onToggleMute={handleToggleMute}
              onSensitivityChange={handleSensitivityChange}
              onTouchModeChange={handleTouchModeChange}
              onRefreshRooms={() => netRef.current?.send({ type: 'list_rooms' })}
              onCreateRoom={handleCreateRoom}
              onJoinRoom={handleJoinRoom}
              onSetReady={handleSetReady}
              onLeaveRoom={handleLeaveRoom}
              onStartMatch={handleHostStartMatch}
            />
          </div>
        )}

        {/* 2. ServerConnectAndAssetLoadState -> MatchLoadingComplete (fixed 1280x720 16:9 stage) */}
        {showLoading && (
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden z-40"
            style={{
              width: '1280px',
              height: '720px',
              transform: `translate(-50%, -50%) scale(${stageScale})`,
              transformOrigin: 'center center',
            }}
          >
            <MatchLoadingScreen
              loading={lifecycle}
              rosterId={rosterId}
              onCancel={handleCancelLoad}
              onRetry={handleRetryLoad}
            />
          </div>
        )}

        {/* 3. GameplayHUDState — Live 3D HUD inside 16:9 horizontal frame */}
        {showGameplayHud && (
          <BrHud
            hud={hud}
            isTouchDevice={effectiveTouchDevice}
            isFullscreen={viewport.isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
            onSelectSlot={(idx) => worldRef.current?.selectSlot(idx)}
            onToggleMute={handleToggleMute}
            onCycleGraphics={handleGraphicsChange}
            onOpenMap={() => { worldRef.current?.releasePointerLock(); setModal('map'); }}
            onOpenArmory={() => { worldRef.current?.releasePointerLock(); setModal('armory'); }}
            onLeaveMatch={handleLeaveRoom}
            onTouchMove={(x, y) => worldRef.current?.setTouchMove(x, y)}
            onTouchLook={(dx, dy) => worldRef.current?.addTouchLook(dx, dy)}
            onTouchAction={handleTouchAction}
            onTouchDrive={(control, active) => worldRef.current?.setTouchDriveControl(control, active)}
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

        {/* Graceful WebGL context recovery notice (only during active match) */}
        {!showLobby && webglError && (
          <div className="absolute inset-0 z-50 bg-zinc-950/94 flex items-center justify-center p-6 text-stone-100">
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
                  onClick={triggerManualSafeRestart}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white font-semibold text-xs"
                >
                  <RotateCcw className="w-4 h-4" /> Safe Restart
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 4. MatchEndedState */}
        {showEnded && ended && (
          <div className="absolute inset-0 z-40 bg-zinc-950/88 flex items-center justify-center p-4">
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
                    onClick={() => {
                      const snap = firebaseRoomSnapRef.current;
                      if (snap && firebaseUserRef.current?.emailVerified) {
                        setEnded(null);
                        lifecycleRef.current?.returnToLobby();
                        void handleCreateRoom({
                          name: snap.name,
                          playerName: savedUsername || 'Survivor',
                          maxPlayers: snap.maxPlayers,
                          serverType: snap.serverType,
                          mode: snap.mode,
                          character: AURA_ROSTER_BY_ID[rosterIdRef.current].netCharacter,
                          rosterId: rosterIdRef.current,
                          weaponId: previewWeaponRef.current,
                        });
                      } else {
                        netRef.current?.send({ type: 'restart_room' });
                      }
                    }}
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

      {/* Non-blocking Mobile Landscape Tip (never locks phone users out of playing) */}
      {showRotatePrompt && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-zinc-950/92 border border-red-500/70 px-3 py-1.5 text-white text-[11px] shadow-xl max-w-[94vw]">
          <Smartphone className="w-4 h-4 text-red-400 rotate-90 shrink-0" />
          <span className="truncate">Rotate sideways for wider 16:9 view</span>
          <button
            type="button"
            onClick={() => void enterFullscreenAndLandscape()}
            className="inline-flex items-center gap-1 px-2 py-1 bg-red-600 hover:bg-red-700 text-white font-bold text-[10px] shrink-0"
          >
            <Maximize2 className="w-3 h-3" /> Full
          </button>
          <button
            type="button"
            onClick={() => setPortraitBypassed(true)}
            className="px-2 py-1 bg-white/15 hover:bg-white/25 text-white font-semibold text-[10px] shrink-0"
          >
            OK
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
