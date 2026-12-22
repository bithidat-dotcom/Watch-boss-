import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  cloneSkinnedAsset,
  createEmptyGameAssets,
  findRightHandBone,
  loadEssentialGameAssets,
  loadSilveradoTruckAsset,
  loadUralTruckAsset,
  releaseCachedGameAssets,
  streamRemainingGameAssets,
  type LoadedAssetKey,
  type LoadedGameAssets,
} from './assets';
import { AURA_ROSTER_BY_ID, DEFAULT_ROSTER_ID, type AuraRosterId } from './roster';
import { SurvivalAudio } from './audio';
import {
  VEHICLE_SPECS,
  buildRoadsAndBridges,
  buildWorldBoundaryMarkers,
  createCampTentModel,
  createCoverProp,
  createInstancedGrassGeometry,
  createLootPickupMesh,
  createProceduralHouseModel,
  createTankCoverModel,
  createVehicleModel,
  createWeaponMesh,
} from './brModels';
import { createHumanoidAnimator, type HumanoidAnimator } from './characterAnim';
import { createPlayerModel } from './models';
import type {
  AnimClipState,
  GraphicsQuality,
  KillFeedEntry,
  LootNetState,
  MapMode,
  PlayerNetState,
  StanceType,
  VehicleNetState,
  ZoneState,
} from './netTypes';
import {
  BRIDGE_DEFS,
  CAMP_TENT_SITES,
  CONCRETE_BUILDING_SITES,
  HOUSE_SITES,
  HOUSE_TOWN_LANDMARK,
  TANK_COVER_SITES,
  TERRAIN_SIZE,
  TRAIN_STATION_SITE,
  WATER_LEVEL,
  WATER_TANK_SITES,
  WORLD_RADIUS,
  biomeAt,
  distToSegment,
  fbm,
  groundHeightAt,
  hash2D,
  isNearCampTent,
  isNearConcreteBuilding,
  isNearHouse,
  isOnRoad,
  surfaceHeightAt,
} from './terrain';
import { createMaterialLibrary, type MaterialLibrary } from './textures';
import {
  AMMO_TYPES,
  HEAL_ITEMS,
  HELMET_ARMORS,
  VEST_ARMORS,
  WEAPON_BY_ID,
  type AmmoType,
  type ArmorLevel,
  type HealDef,
} from './weapons';

export interface BrHudSnapshot {
  aliveCount: number;
  totalCombatants: number;
  mode: MapMode;
  graphicsQuality: GraphicsQuality;
  kills: number;
  damageDealt: number;
  hp: number;
  maxHp: number;
  boost: number;
  vestLv: ArmorLevel;
  vestDur: number;
  vestMaxDur: number;
  helmetLv: ArmorLevel;
  helmetDur: number;
  helmetMaxDur: number;
  activeSlot: number;
  slots: Array<{ weaponId: string; mag: number } | null>;
  activeWeaponRange: number;
  ammoBag: Record<AmmoType, number>;
  heals: Record<HealDef['id'], number>;
  reloading: boolean;
  reloadProgress: number;
  healing: HealDef['id'] | null;
  healProgress: number;
  stance: StanceType;
  animState: AnimClipState;
  cameraMode: 'first' | 'third';
  ads: boolean;
  inVehicle: boolean;
  vehicleKind: string | null;
  vehicleSpeedKmh: number;
  inWater: boolean;
  zone: ZoneState;
  outsideZone: boolean;
  distToSafe: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  killFeed: KillFeedEntry[];
  nearbyPrompt: { key: string; label: string; detail?: string } | null;
  damageFlash: number;
  hitmarkerTimer: number;
  hitmarkerHeadshot: boolean;
  hitmarkerKill: boolean;
  hurtBy: string;
  spawnAnimating?: boolean;
  spawnProgress?: number;
  pointerLocked: boolean;
  assetsProgress: number;
  assetsLabel: string;
  assetsReady: boolean;
  minimapPlayers: Array<{ x: number; z: number; isBot: boolean }>;
  minimapVehicles: Array<{ x: number; z: number }>;
  minimapLootCount: number;
  muted: boolean;
  rosterId: AuraRosterId;
  skillName: string;
  skillShortLabel: string;
  skillCooldown: number;
  skillCooldownMax: number;
  skillActiveTimer: number;
  skillAccentHex: string;
}

export interface BrWorldCallbacks {
  onHudUpdate: (snap: BrHudSnapshot) => void;
  onSendPlayerState: (state: Omit<PlayerNetState, 'id' | 'playerId' | 'name' | 'isBot' | 'hp' | 'maxHp' | 'alive' | 'deadAt' | 'kills' | 'damageDealt'>) => void;
  onSendShoot: (payload: {
    weaponId: string;
    ox: number; oy: number; oz: number;
    dx: number; dy: number; dz: number;
    targetId?: string;
    headshot?: boolean;
    hitDist?: number;
  }) => void;
  onSendPickupLoot: (lootId: string) => void;
  onSendUseHeal: (healId: HealDef['id']) => void;
  onSendVehicleEnter: (vehicleId: string) => void;
  onSendVehicleExit: (x: number, y: number, z: number) => void;
  onSendVehicleUpdate: (vehicleId: string, x: number, y: number, z: number, yaw: number, speed: number) => void;
  onSendVehicleRoadkill: (vehicleId: string, targetId: string, speed: number) => void;
  onWebglContextLost?: (lost: boolean) => void;
  onFatalError?: (reason: string) => void;
}

interface RemoteAvatar {
  id: string;
  group: THREE.Group;
  bodyPivot: THREE.Group;
  weaponMount: THREE.Group;
  currentWeaponId: string;
  eldredaMixer: THREE.AnimationMixer | null;
  eldredaActions: Partial<Record<'fast_run' | 'gunplay' | 'hit_reaction' | 'reloading', THREE.AnimationAction>>;
  eldredaCurrent: string;
  fallbackAnim: HumanoidAnimator | null;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  stance: StanceType;
  anim: AnimClipState;
  alive: boolean;
  deadAt: number | null;
  deathPoolAdded: boolean;
  hitFlash: number;
  stepPhase: number;
}

interface TracerFX {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  life: number;
}

interface BloodParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface SoccerBallProjectile {
  group: THREE.Group;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  hitSent: boolean;
}

interface FireCluster {
  outer: THREE.Mesh;
  inner: THREE.Mesh;
  core: THREE.Mesh;
  light: THREE.PointLight | null;
  baseIntensity: number;
  phase: number;
}

interface CircleCollider {
  x: number;
  z: number;
  r: number;
}

interface BoxCollider {
  x: number;
  z: number;
  hx: number;
  hz: number;
  cos: number;
  sin: number;
}

const EYE_HEIGHT: Record<StanceType, number> = {
  stand: 1.62,
  sit: 1.06,
  lay: 0.48,
  roll: 0.85,
  jump: 1.66,
  swim: 0.72,
  drive: 1.38,
};

export class BattleRoyaleWorld {
  private container: HTMLElement;
  private cb: BrWorldCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private mats: MaterialLibrary;
  private envRT: THREE.WebGLRenderTarget;
  private pmrem: THREE.PMREMGenerator;
  public audio = new SurvivalAudio();

  private waterMesh: THREE.Mesh;
  private clouds: THREE.Group;
  private zoneWall: THREE.Mesh;
  private zoneTargetRing: THREE.LineLoop;
  private fireClusters: FireCluster[] = [];

  // Lobby 3D Character + Gun Showcase Stage
  private lobbyStage: THREE.Group;
  private lobbyCharSlot: THREE.Group;
  private lobbyGunSlot: THREE.Group;
  private lobbyCharChoice: 'eldreda' | 'soldier' = 'eldreda';
  private lobbyGunId = 'm416';
  private lobbySoldierAnim: HumanoidAnimator | null = null;
  private lobbyEldredaMixer: THREE.AnimationMixer | null = null;

  private assets: LoadedGameAssets | null = null;
  private assetsProgress = 0;
  private assetsLabel = 'Initializing 3D engine...';
  private assetsReady = false;
  private spawnedAssets = new Set<string>();
  private treeMixers: THREE.AnimationMixer[] = [];
  private realTreeSpots: Array<{ x: number; y: number; z: number; rotY: number; scale: number; tint: number }> = [];
  private oakTreeSpots: Array<{ x: number; y: number; z: number; rotY: number; scale: number; tint: number }> = [];
  private lowPolyTreeSpots: Array<{ x: number; y: number; z: number; rotY: number; scale: number; tint: number }> = [];
  private realTreeMeshes: THREE.InstancedMesh[] = [];
  private oakTreeMeshes: THREE.InstancedMesh[] = [];
  private lowPolyTreeMeshes: THREE.InstancedMesh[] = [];
  private lowPolyAltTreeMeshes: THREE.InstancedMesh[] = [];
  private tropicalMesh: THREE.InstancedMesh | null = null;
  private grassMesh: THREE.InstancedMesh | null = null;
  private grassLowPolyMesh: THREE.InstancedMesh | null = null;
  private circleColliders: CircleCollider[] = [];
  private boxColliders: BoxCollider[] = [];
  private houseGroup = new THREE.Group();
  private houseMeshById = new Map<string, THREE.Object3D>();
  private houseCollidersAdded = false;
  private isTouchDevice = false;
  private spawnAnimTimer = 0;
  private readonly spawnAnimDuration = 1.65;
  private waterRipples: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; age: number; maxAge: number }> = [];
  private waterSplashParticles: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number }> = [];
  private waterRippleGeo = new THREE.RingGeometry(0.42, 0.68, 18);
  private waterSplashGeo = new THREE.SphereGeometry(0.11, 5, 4);
  private waterSplashMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.85 });
  private waterRippleAccum = 0;
  private wasInWater = false;
  private swimVx = 0;
  private swimVz = 0;

  // Local player & Viewmodel
  private youId = '';
  private mode: MapMode = 'islands_br';
  private graphicsQuality: GraphicsQuality = 'high';
  private localAvatar: THREE.Group;
  private localBodyPivot: THREE.Group;
  private localFallbackAnim: HumanoidAnimator;
  private localEldredaRoot: THREE.Group | null = null;
  private localEldredaMixer: THREE.AnimationMixer | null = null;
  private localEldredaActions: Partial<Record<'fast_run' | 'gunplay' | 'hit_reaction' | 'reloading', THREE.AnimationAction>> = {};
  private localEldredaCurrent = '';
  private localWeaponMount: THREE.Group;

  private viewmodelPivot: THREE.Group;
  private viewmodelWeapon: THREE.Group;
  private muzzleFlash: THREE.Group;
  private muzzleFlashTimer = 0;

  // Player kinematics
  private px = 0;
  private py = 4;
  private pz = 68;
  private vy = 0;
  private yaw = 0;
  private pitch = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private landDip = 0;
  private peakFallVy = 0;
  private stance: StanceType = 'stand';
  private animState: AnimClipState = 'gun_hold';
  private rollTimer = 0;
  private rollDirX = 0;
  private rollDirZ = 0;
  private readonly cameraMode: 'first' = 'first';
  private lookSensitivity = 1.0;

  // Combat state
  private hp = 100;
  private maxHp = 100;
  private boost = 0;
  private vestLv: ArmorLevel = 1;
  private vestDur = VEST_ARMORS[1].maxDurability;
  private helmetLv: ArmorLevel = 1;
  private helmetDur = HELMET_ARMORS[1].maxDurability;
  private kills = 0;
  private damageDealt = 0;
  private activeSlot = 0;
  private slots: Array<{ weaponId: string; mag: number } | null> = [
    { weaponId: 'm416', mag: 30 },
    { weaponId: 'm134_vulcan', mag: 120 },
    { weaponId: 'deagle', mag: 7 },
    { weaponId: 'carbon_bat', mag: 0 },
  ];
  private ammoBag: Record<AmmoType, number> = {
    '5.56mm': 150,
    '7.62mm': 120,
    '9mm': 120,
    '.45 ACP': 90,
    'Heavy Belt': 240,
    none: 0,
  };
  private heals: Record<HealDef['id'], number> = {
    bandage: 5,
    medkit: 2,
    energy_drink: 3,
  };
  private fireCooldown = 0;
  private recoilPitchOffset = 0;
  private reloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1;
  private healing: HealDef['id'] | null = null;
  private healTimer = 0;
  private healDuration = 1;
  private batSwingTimer = 0;
  private weaponBarrelSpin = 0;
  private stepAccum = 0;
  private bobPhase = 0;
  private aliveCount = 1;
  private totalCombatants = 1;
  private killFeed: KillFeedEntry[] = [];
  private damageFlash = 0;
  private hitmarkerTimer = 0;
  private hitmarkerHeadshot = false;
  private hitmarkerKill = false;
  private hurtBy = '';
  private activeVehicleId: string | null = null;
  private vehicleSpeed = 0;
  private carVx = 0;
  private carVz = 0;
  private carRoll = 0;
  private carPitch = 0;
  private carShake = 0;
  private carSuspY = 0;
  private carSuspVy = 0;
  private lastSafeCarX = 0;
  private lastSafeCarZ = 68;
  private matchActive = false;

  // World entities synced from server
  private remoteAvatars = new Map<string, RemoteAvatar>();
  private lootMap = new Map<string, { data: LootNetState; mesh: THREE.Group }>();
  private vehicleMap = new Map<string, { data: VehicleNetState; mesh: THREE.Group | null }>();
  private tracers: TracerFX[] = [];
  private bloodParticles: BloodParticle[] = [];
  private bloodPools: Array<{ mesh: THREE.Mesh; life: number }> = [];
  private soccerBalls: SoccerBallProjectile[] = [];
  private soccerGeo = new THREE.SphereGeometry(0.28, 14, 12);
  private soccerHaloGeo = new THREE.SphereGeometry(0.42, 12, 10);
  private soccerGlowMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private soccerTex: THREE.CanvasTexture | null = null;
  private bloodGeo = new THREE.SphereGeometry(0.085, 6, 5);
  private bloodMat = new THREE.MeshBasicMaterial({ color: 0xb91c1c, transparent: true, opacity: 0.95 });
  private poolGeo = new THREE.CircleGeometry(0.68, 12);
  private rosterId: AuraRosterId = DEFAULT_ROSTER_ID;
  private customWeaponId: string | null = null;
  private skillCooldown = 0;
  private skillActiveTimer = 0;
  private loopRunning = false;

  private zone: ZoneState = {
    enabled: true,
    phase: 1,
    centerX: 0,
    centerZ: 0,
    currentRadius: 620,
    targetCenterX: 0,
    targetCenterZ: 0,
    targetRadius: 340,
    timeRemainingSec: 36,
    shrinking: false,
    damagePerSec: 2,
  };

  // Input state
  private keys = new Set<string>();
  private mouseDown = false;
  private dragLooking = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private ads = false;
  private pointerLocked = false;
  private touchMove = { x: 0, y: 0 };
  private touchLook = { dx: 0, dy: 0 };
  private touchDrive = { gas: false, brake: false, handbrake: false, left: false, right: false };
  private lastSendStateAt = 0;
  private lastHudAt = 0;
  private rafId = 0;
  private paceTimerId = 0;
  private lastFrame = 0;
  private clockTime = 0;
  private isSoftwareGl = false;
  private contextLost = false;
  private pageHidden = false;
  private currentShadowSize = 0;
  private streamAbortCtrl: AbortController | null = null;
  private disposed = false;

  // Scratch vectors (zero GC in render loop)
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _rayOrigin = new THREE.Vector3();
  private readonly _rayDir = new THREE.Vector3();
  private readonly _camTarget = new THREE.Vector3();
  private readonly _hitBox = new THREE.Box3();
  private readonly _hitPt = new THREE.Vector3();

  constructor(container: HTMLElement, cb: BrWorldCallbacks) {
    this.container = container;
    this.cb = cb;

    const renderer = this.createSafeRenderer();
    this.renderer = renderer;

    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rstr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      this.isSoftwareGl = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(rstr);
    } catch {
      this.isSoftwareGl = false;
    }

    this.isTouchDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || (navigator.maxTouchPoints ?? 0) > 0);
    const isCompact = Math.min(window.innerWidth, window.innerHeight) < 768 || this.isTouchDevice;
    renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isCompact ? 1.15 : 1.5));
    renderer.setSize(
      Math.max(1, container.clientWidth || window.innerWidth),
      Math.max(1, container.clientHeight || window.innerHeight),
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8db6d6);
    this.scene.fog = new THREE.FogExp2(0x9bc0d9, 0.00135);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.42;

    this.camera = new THREE.PerspectiveCamera(
      72,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.08,
      1650,
    );
    this.scene.add(this.camera);

    this.mats = createMaterialLibrary(renderer);

    // Three-point outdoor lighting
    const hemi = new THREE.HemisphereLight(0xd1e8ff, 0x62664a, 0.85);
    const sun = new THREE.DirectionalLight(0xfff1d4, 2.35);
    sun.position.set(160, 220, 130);
    sun.castShadow = !this.isSoftwareGl;
    this.currentShadowSize = this.isSoftwareGl ? 0 : 1024;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 650;
    const sc = 220;
    sun.shadow.camera.left = -sc;
    sun.shadow.camera.right = sc;
    sun.shadow.camera.top = sc;
    sun.shadow.camera.bottom = -sc;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    this.sunLight = sun;
    const fill = new THREE.DirectionalLight(0x93b8dc, 0.5);
    fill.position.set(-140, 75, -160);
    this.scene.add(hemi, sun, fill);

    // Sky dome + clouds
    this.scene.add(this.buildSkyDome());
    this.clouds = this.buildClouds();
    this.scene.add(this.clouds);

    // Massive flatter smooth multi-island terrain + perimeter sea boundary buoys
    this.scene.add(this.buildTerrain());
    this.waterMesh = this.buildWater();
    this.scene.add(this.waterMesh);
    this.scene.add(buildRoadsAndBridges());
    this.scene.add(buildWorldBoundaryMarkers(WORLD_RADIUS));
    this.scene.add(this.houseGroup);

    // Build clean Lobby 3D Character & Weapon Showcase Stage
    this.lobbyStage = new THREE.Group();
    this.lobbyCharSlot = new THREE.Group();
    this.lobbyGunSlot = new THREE.Group();
    this.buildLobbyShowcaseStage();
    this.scene.add(this.lobbyStage);

    // Populate clean environment + solid colliders + high-graphic fire barrels
    this.populateEnvironment();

    // Shrinking Blue Zone energy cylinder + target safe ring
    const zwGeo = new THREE.CylinderGeometry(1, 1, 140, 64, 1, true);
    const zwMat = new THREE.MeshBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.zoneWall = new THREE.Mesh(zwGeo, zwMat);
    this.zoneWall.position.y = 58;
    this.scene.add(this.zoneWall);

    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    this.zoneTargetRing = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.72 }),
    );
    this.zoneTargetRing.position.y = 5.2;
    this.scene.add(this.zoneTargetRing);

    // Local Player fallback rig + body pivot + weapon mount
    this.localAvatar = new THREE.Group();
    this.localBodyPivot = new THREE.Group();
    const rig = createPlayerModel(this.mats);
    this.localBodyPivot.add(rig.root);
    this.localAvatar.add(this.localBodyPivot);
    this.localFallbackAnim = createHumanoidAnimator(rig.root);
    this.localWeaponMount = new THREE.Group();
    this.localWeaponMount.position.set(0.28, 1.24, -0.34);
    this.localBodyPivot.add(this.localWeaponMount);
    this.localWeaponMount.add(createWeaponMesh('m416'));
    this.scene.add(this.localAvatar);

    // First-Person viewmodel + High-graphic layered muzzle fire
    this.viewmodelPivot = new THREE.Group();
    this.viewmodelPivot.position.set(0.26, -0.24, -0.44);
    this.viewmodelWeapon = createWeaponMesh('m416');
    this.viewmodelPivot.add(this.viewmodelWeapon);
    this.muzzleFlash = this.buildMuzzleFireGroup();
    this.muzzleFlash.position.set(0, 0.03, -0.82);
    this.muzzleFlash.visible = false;
    this.viewmodelPivot.add(this.muzzleFlash);
    this.camera.add(this.viewmodelPivot);

    this.py = surfaceHeightAt(this.px, this.pz);
    this.lobbyStage.visible = false;
    this.bindEvents();
    // Note: Do NOT auto-load heavy 3D assets or start the render loop in constructor.
    // The Loading Screen calls preloadAssets(), and initMatch() starts the loop only when ready.
    this.lastFrame = performance.now();
  }

  private createSafeRenderer(): THREE.WebGLRenderer {
    const attempts: THREE.WebGLRendererParameters[] = [
      { antialias: true, powerPreference: 'default', failIfMajorPerformanceCaveat: false },
      { antialias: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false },
    ];
    let lastErr: unknown;
    for (const opts of attempts) {
      try {
        return new THREE.WebGLRenderer(opts);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('WebGL context could not be created.');
  }

  private buildMuzzleFireGroup(): THREE.Group {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.38, 8),
      new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    outer.rotation.x = -Math.PI / 2;
    const mid = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: 0xffb703, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff8dc, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    g.add(outer, mid, core);
    return g;
  }

  private buildAnimatedFireBarrel(x: number, y: number, z: number, withLight = false): void {
    const bg = new THREE.Group();
    bg.position.set(x, y, z);
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.48, 1.05, 12),
      new THREE.MeshStandardMaterial({ color: 0x2f353b, roughness: 0.7, metalness: 0.65 }),
    );
    drum.position.y = 0.525;
    drum.castShadow = !this.isSoftwareGl;
    bg.add(drum);

    const outer = new THREE.Mesh(
      new THREE.ConeGeometry(0.44, 1.35, 9),
      new THREE.MeshBasicMaterial({ color: 0xff4500, transparent: true, opacity: 0.68, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    outer.position.y = 1.62;
    const inner = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.95, 8),
      new THREE.MeshBasicMaterial({ color: 0xffb703, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    inner.position.y = 1.48;
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff5cc, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    core.position.y = 1.24;
    let light: THREE.PointLight | null = null;
    if (withLight) {
      light = new THREE.PointLight(0xff7b29, 14, 18, 1.6);
      light.position.y = 1.85;
      bg.add(light);
    }
    bg.add(outer, inner, core);
    this.scene.add(bg);
    this.fireClusters.push({ outer, inner, core, light, baseIntensity: 14, phase: Math.random() * 10 });
    this.circleColliders.push({ x, z, r: 0.62 });
  }

  private buildLobbyShowcaseStage(): void {
    const sy = surfaceHeightAt(0, 68);
    this.lobbyStage.position.set(0, sy, 68);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(2.8, 3.2, 0.22, 32),
      new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.52, metalness: 0.4 }),
    );
    plinth.position.y = 0.11;
    plinth.receiveShadow = true;
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(2.55, 2.75, 32),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide }),
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.23;

    this.lobbyCharSlot.position.set(-0.65, 0.22, 0);
    this.lobbyGunSlot.position.set(1.15, 1.18, 0.35);
    this.lobbyGunSlot.scale.setScalar(1.45);
    this.lobbyStage.add(plinth, rim, this.lobbyCharSlot, this.lobbyGunSlot);

    this.rebuildLobbyPreview();
  }

  private rebuildLobbyPreview(): void {
    // Character preview
    this.lobbyCharSlot.clear();
    this.lobbyEldredaMixer = null;
    this.lobbySoldierAnim?.dispose();
    this.lobbySoldierAnim = null;

    if (this.lobbyCharChoice === 'eldreda' && this.assets?.eldredaScene) {
      const clone = cloneSkinnedAsset(this.assets.eldredaScene);
      const mx = new THREE.AnimationMixer(clone);
      if (this.assets.eldredaClips.gunplay) {
        mx.clipAction(this.assets.eldredaClips.gunplay).play();
      }
      this.lobbyEldredaMixer = mx;
      const rh = findRightHandBone(clone);
      if (rh) {
        const w = createWeaponMesh(this.lobbyGunId, this.assets);
        w.position.set(0.02, 0.04, 0.02);
        rh.add(w);
      }
      this.lobbyCharSlot.add(clone);
    } else {
      const rig = createPlayerModel(this.mats);
      this.lobbySoldierAnim = createHumanoidAnimator(rig.root);
      this.lobbySoldierAnim.setState('idle');
      const wMount = new THREE.Group();
      wMount.position.set(0.28, 1.24, -0.34);
      wMount.add(createWeaponMesh(this.lobbyGunId, this.assets));
      rig.root.add(wMount);
      this.lobbyCharSlot.add(rig.root);
    }

    // Gun preview
    this.lobbyGunSlot.clear();
    this.lobbyGunSlot.add(createWeaponMesh(this.lobbyGunId, this.assets));
  }

  public setLobbyPreview(character: 'eldreda' | 'soldier', weaponId: string): void {
    this.lobbyCharChoice = character;
    this.lobbyGunId = weaponId;
    this.rebuildLobbyPreview();
  }

  public setGraphicsQuality(q: GraphicsQuality): void {
    this.graphicsQuality = q;
    if (this.isSoftwareGl || q === 'low') {
      this.renderer.setPixelRatio(1.0);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      (this.scene.fog as THREE.FogExp2).density = q === 'low' ? 0.0019 : 0.0016;
      this.clouds.visible = true;
      if (this.currentShadowSize !== 0) {
        this.currentShadowSize = 0;
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      return;
    }

    const desiredShadow = q === 'medium' ? 1024 : 2048;
    if (q === 'medium') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      (this.scene.fog as THREE.FogExp2).density = 0.0021;
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      (this.scene.fog as THREE.FogExp2).density = 0.00145;
    }
    this.renderer.shadowMap.enabled = true;
    this.sunLight.castShadow = true;
    this.clouds.visible = true;
    if (this.currentShadowSize !== desiredShadow) {
      this.currentShadowSize = desiredShadow;
      this.sunLight.shadow.mapSize.set(desiredShadow, desiredShadow);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private buildSkyDome(): THREE.Mesh {
    const skyGeo = new THREE.SphereGeometry(1260, 32, 18);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x2f6ba8) },
        midColor: { value: new THREE.Color(0x7cb0d8) },
        horizonColor: { value: new THREE.Color(0xd7e3ea) },
        sunDir: { value: new THREE.Vector3(0.55, 0.65, 0.42).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
          col = mix(col, topColor, smoothstep(0.28, 0.85, h));
          float sunDot = max(dot(dir, sunDir), 0.0);
          col += vec3(1.0, 0.92, 0.72) * pow(sunDot, 160.0) * 1.4;
          col += vec3(1.0, 0.88, 0.68) * pow(sunDot, 14.0) * 0.22;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    return new THREE.Mesh(skyGeo, skyMat);
  }

  private buildClouds(): THREE.Group {
    // Only real 3D clouds from dubai_clouds.glb are added once loaded (no fake puff spheres).
    return new THREE.Group();
  }

  private upgradeRealSkyClouds(loaded: LoadedGameAssets): void {
    const templates = [
      loaded.dubaiCloudsScene,
      loaded.fluffyCloudScene,
      loaded.cloudTestScene,
      loaded.dubaiCloudsAltScene,
    ].filter((c): c is THREE.Group => Boolean(c));
    if (templates.length === 0) return;

    this.clouds.clear();
    const count = this.isSoftwareGl ? 16 : 32;
    for (let i = 0; i < count; i++) {
      const tpl = templates[i % templates.length];
      const c = tpl.clone(true);
      const s = 1.5 + hash2D(i, 19) * 2.1;
      c.scale.set(s * 1.45, s * 0.92, s * 1.28);
      c.rotation.y = hash2D(i, 29) * Math.PI * 2;
      c.position.set(
        (hash2D(i, 31) - 0.5) * 1260,
        76 + hash2D(i, 37) * 52,
        (hash2D(i, 41) - 0.5) * 1260,
      );
      this.clouds.add(c);
    }
  }

  private buildTerrain(): THREE.Mesh {
    const segs = this.isSoftwareGl ? 112 : 176;
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    const colAlt = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = groundHeightAt(x, z);
      pos.setY(i, h);

      const b = biomeAt(x, z);
      // Multi-scale FBM color variation for realistic patchy grass, soil, sand, and stone!
      const macro = fbm(x * 0.016 + 3.1, z * 0.016 - 4.7, 2);
      const patch = fbm(x * 0.055 - 8.2, z * 0.055 + 2.5, 2);
      const fine = (hash2D(x * 0.17, z * 0.17) - 0.5) * 0.035;

      if (b === 'ocean') {
        col.setHex(0x1f4556).lerp(colAlt.setHex(0x2d6473), macro);
      } else if (b === 'riverbed') {
        col.setHex(0x7c704e).lerp(colAlt.setHex(0x9b8c64), patch);
      } else if (b === 'beach') {
        const wet = Math.max(0, Math.min(1, (h - WATER_LEVEL) / 1.4));
        col.setHex(0xa89268).lerp(colAlt.setHex(0xdecba1), wet * 0.75 + patch * 0.25);
      } else if (b === 'desert') {
        // Ochre + warm terracotta + dry scrub patches
        col.setHex(0xc89d60).lerp(colAlt.setHex(0xae7746), macro * 0.65);
        if (patch > 0.66) col.lerp(colAlt.setHex(0x888450), (patch - 0.66) * 0.9);
      } else if (b === 'ice') {
        col.setHex(0xa6d2ec).lerp(colAlt.setHex(0xd6ecfa), patch);
      } else if (b === 'snow') {
        col.setHex(0xdfe9f0).lerp(colAlt.setHex(0xf4f8fc), macro);
      } else if (b === 'rock') {
        // Urban slate/concrete in Ironhaven vs dark basalt rock elsewhere
        if (Math.hypot(x - 334, z + 278) < 126) {
          col.setHex(0x6b7075).lerp(colAlt.setHex(0x83888d), patch);
        } else {
          col.setHex(0x5a5f5d).lerp(colAlt.setHex(0x7f7d73), macro);
        }
      } else if (b === 'forest') {
        // Deep pine green blended with olive & warm mossy dirt
        col.setHex(0x315c2d).lerp(colAlt.setHex(0x527337), macro);
        if (patch > 0.64) col.lerp(colAlt.setHex(0x6b6040), (patch - 0.64) * 0.7);
      } else {
        // Vibrant multi-tone meadow: deep grass, bright clover green, golden dry meadow patches
        col.setHex(0x467b35).lerp(colAlt.setHex(0x69943e), macro);
        if (patch > 0.6) col.lerp(colAlt.setHex(0x9e8f48), (patch - 0.6) * 0.85);
        else if (patch < 0.3) col.lerp(colAlt.setHex(0x38612c), (0.3 - patch) * 0.75);
      }

      colors[i * 3] = Math.min(1, Math.max(0, col.r + fine));
      colors[i * 3 + 1] = Math.min(1, Math.max(0, col.g + fine));
      colors[i * 3 + 2] = Math.min(1, Math.max(0, col.b + fine));
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.mats.terrainDetail,
      bumpMap: this.mats.terrainBump,
      bumpScale: 0.14,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.14,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildWater(): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE + 520, TERRAIN_SIZE + 520, 1, 1);
    geo.rotateX(-Math.PI / 2);
    // Avoid `transmission > 0` because it forces an extra full-scene render pass every frame
    // which causes WebGL context loss on large worlds and software renderers.
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x165e73,
      roughness: 0.14,
      metalness: 0.12,
      transparent: true,
      opacity: 0.86,
      bumpMap: this.mats.waterBump,
      bumpScale: 0.24,
      clearcoat: 0.72,
      clearcoatRoughness: 0.15,
      envMapIntensity: 0.92,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = WATER_LEVEL;
    m.receiveShadow = true;
    return m;
  }

  private addBoxCollider(x: number, z: number, hx: number, hz: number, rotY: number): void {
    this.boxColliders.push({
      x,
      z,
      hx,
      hz,
      cos: Math.cos(-rotY),
      sin: Math.sin(-rotY),
    });
  }

  private resolveCollisions(
    nx: number,
    nz: number,
    radius: number,
    forVehicle = false,
  ): { x: number; z: number; hit: boolean; hitNx: number; hitNz: number } {
    const bound = WORLD_RADIUS - Math.max(4, radius + 3);
    let x = nx;
    let z = nz;
    let hit = false;
    let hitNx = 0;
    let hitNz = 0;

    // 2 solid resolution passes eliminate corner tunneling between trees, buildings, and walls
    for (let pass = 0; pass < 2; pass++) {
      // 1. Solid outer island perimeter boundary (blocks BOTH players and cars!)
      if (x < -bound) { x = -bound; hit = true; hitNx = 1; hitNz = 0; }
      else if (x > bound) { x = bound; hit = true; hitNx = -1; hitNz = 0; }
      if (z < -bound) { z = -bound; hit = true; hitNx = 0; hitNz = 1; }
      else if (z > bound) { z = bound; hit = true; hitNx = 0; hitNz = -1; }

      // 1b. Bridge guardrail containment so players & cars stay safely on bridge decks across water
      for (const b of BRIDGE_DEFS) {
        const vx = b.x2 - b.x1;
        const vz = b.z2 - b.z1;
        const len2 = vx * vx + vz * vz;
        if (len2 < 1e-6) continue;
        const t = ((x - b.x1) * vx + (z - b.z1) * vz) / len2;
        if (t > 0.04 && t < 0.96) {
          const projX = b.x1 + vx * t;
          const projZ = b.z1 + vz * t;
          const dx = x - projX;
          const dz = z - projZ;
          const latDist = Math.hypot(dx, dz);
          const safeHalfW = Math.max(2.0, b.width * 0.45 - radius * 0.35);
          if (latDist > safeHalfW && latDist < b.width * 0.85 && groundHeightAt(x, z) < WATER_LEVEL + 0.4) {
            const nxB = -dx / latDist;
            const nzB = -dz / latDist;
            x = projX + (dx / latDist) * safeHalfW;
            z = projZ + (dz / latDist) * safeHalfW;
            hit = true;
            hitNx = nxB;
            hitNz = nzB;
          }
        }
      }

      // 2. Solid rotated box colliders (Houses, Concrete Buildings, Camp Tents, Armored Tanks, Barriers, Crates)
      for (const b of this.boxColliders) {
        const dx = x - b.x;
        const dz = z - b.z;
        const lx = dx * b.cos - dz * b.sin;
        const lz = dx * b.sin + dz * b.cos;

        const cx = Math.max(-b.hx, Math.min(b.hx, lx));
        const cz = Math.max(-b.hz, Math.min(b.hz, lz));
        const diffX = lx - cx;
        const diffZ = lz - cz;
        const distSq = diffX * diffX + diffZ * diffZ;

        if (distSq < radius * radius) {
          let pushLx = 0;
          let pushLz = 0;
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const overlap = radius - dist;
            pushLx = (diffX / dist) * overlap;
            pushLz = (diffZ / dist) * overlap;
          } else {
            const ox = b.hx + radius - Math.abs(lx);
            const oz = b.hz + radius - Math.abs(lz);
            if (ox < oz) pushLx = lx >= 0 ? ox : -ox;
            else pushLz = lz >= 0 ? oz : -oz;
          }
          const invCos = b.cos;
          const invSin = -b.sin;
          const wx = pushLx * invCos - pushLz * invSin;
          const wz = pushLx * invSin + pushLz * invCos;
          x += wx;
          z += wz;
          const plen = Math.hypot(wx, wz);
          if (plen > 1e-4) { hit = true; hitNx = wx / plen; hitNz = wz / plen; }
        }
      }

      // 3. Solid circle colliders (Water Tanks, ALL Real 3D Tree Trunks, Rocks, Fire Barrels)
      for (const col of this.circleColliders) {
        const dx = x - col.x;
        const dz = z - col.z;
        const minD = col.r + radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = minD - d;
          const nxx = dx / d;
          const nzz = dz / d;
          x += nxx * push;
          z += nzz * push;
          hit = true;
          hitNx = nxx;
          hitNz = nzz;
        }
      }

      // 4. Vehicle-vs-Vehicle solid collision when driving (only for vehicles with real loaded GLB meshes)
      if (forVehicle) {
        for (const v of this.vehicleMap.values()) {
          if (!v.mesh || v.data.id === this.activeVehicleId) continue;
          const otherSpec = VEHICLE_SPECS[v.data.kind] ?? VEHICLE_SPECS.suv;
          const dx = x - v.data.x;
          const dz = z - v.data.z;
          const minD = otherSpec.hitRadius + radius * 0.88;
          const d2 = dx * dx + dz * dz;
          if (d2 < minD * minD && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const push = minD - d;
            const nxx = dx / d;
            const nzz = dz / d;
            x += nxx * push;
            z += nzz * push;
            hit = true;
            hitNx = nxx;
            hitNz = nzz;
          }
        }
      }
    }

    return { x, z, hit, hitNx, hitNz };
  }

  private populateEnvironment(): void {
    // 0. Solid residential houses on EVERY HOUSE_SITE immediately (upgraded seamlessly to house_jp.glb / american_house.glb!)
    this.houseGroup.clear();
    this.houseMeshById.clear();
    HOUSE_SITES.forEach((hs, idx) => {
      const hModel = createProceduralHouseModel(idx, this.mats);
      const y = groundHeightAt(hs.x, hs.z);
      hModel.position.set(hs.x, y - 0.08, hs.z);
      hModel.rotation.y = hs.rotY;
      this.houseGroup.add(hModel);
      this.houseMeshById.set(hs.id, hModel);
      if (!this.houseCollidersAdded) {
        this.addBoxCollider(hs.x, hs.z, 4.9, 4.1, hs.rotY);
      }
    });
    this.houseCollidersAdded = true;

    // 1. Armored Tanks with solid rotated box colliders
    for (const t of TANK_COVER_SITES) {
      const tank = createTankCoverModel();
      const y = groundHeightAt(t.x, t.z);
      tank.position.set(t.x, y, t.z);
      tank.rotation.y = t.rotY;
      this.scene.add(tank);
      this.addBoxCollider(t.x, t.z, 2.05, 3.05, t.rotY);
    }

    // 2. High-graphic burning fire barrels near camps & key compounds on all 7 islands
    // Attach dynamic PointLights only to the 3 primary camps to keep per-fragment lighting fast
    const fireSpots: Array<[number, number]> = [
      [-10, 62], [-56, -14], [58, 74], [344, 16], [-12, -296], [-276, 256],
      [-286, -248], [-318, -270], [26, 74], [332, -276], [358, -252], [234, 258], [340, 278],
    ];
    fireSpots.forEach(([fx, fz], idx) => {
      this.buildAnimatedFireBarrel(fx, groundHeightAt(fx, fz), fz, idx < 3);
    });

    // 3. Realistic Composite Camp Tents across ALL islands (with solid BoxColliders!)
    for (const ts of CAMP_TENT_SITES) {
      const tent = createCampTentModel(ts.variant, this.mats);
      const y = groundHeightAt(ts.x, ts.z);
      tent.position.set(ts.x, y - 0.03, ts.z);
      tent.rotation.y = ts.rotY;
      this.scene.add(tent);
      this.addBoxCollider(ts.x, ts.z, 1.85, 2.35, ts.rotY);
    }

    // 4. Tactical Cover Crates, Concrete Barriers & Sandbag Walls around houses & concrete buildings
    for (const hs of HOUSE_SITES) {
      for (let i = 0; i < 3; i++) {
        const a = hs.rotY + i * 2.1 + 0.6;
        const x = hs.x + Math.cos(a) * 10.5;
        const z = hs.z + Math.sin(a) * 10.5;
        if (isOnRoad(x, z, 2.5) || isNearCampTent(x, z, 5.5) || isNearConcreteBuilding(x, z, 11)) continue;
        const y = groundHeightAt(x, z);
        if (y < 1.0) continue;
        const kind = i === 0 ? 'crate' : i === 1 ? 'barrier' : 'sandbag';
        const prop = createCoverProp(kind, this.mats);
        prop.position.set(x, y, z);
        prop.rotation.y = a;
        this.scene.add(prop);
        this.addBoxCollider(x, z, kind === 'barrier' ? 1.7 : 1.0, kind === 'barrier' ? 0.52 : 1.0, a);
      }
    }
    for (const cb of CONCRETE_BUILDING_SITES) {
      const a = cb.rotY + 0.9;
      const x = cb.x + Math.cos(a) * 12.5;
      const z = cb.z + Math.sin(a) * 12.5;
      if (isOnRoad(x, z, 2.5)) continue;
      const y = groundHeightAt(x, z);
      if (y < 1.0) continue;
      const prop = createCoverProp('barrier', this.mats);
      prop.position.set(x, y, z);
      prop.rotation.y = a;
      this.scene.add(prop);
      this.addBoxCollider(x, z, 1.7, 0.52, a);
    }

    // 5. Generate MULTI-VARIANT REAL 3D tree placements mixed together across groves!
    // Variant A: tree_animate.glb | Variant B: oak_trees.glb | Variant C: tree_low_poly.glb
    const animTarget = this.isSoftwareGl ? 24 : 48;
    const oakTarget = this.isSoftwareGl ? 36 : 76;
    const lowPolyTarget = this.isSoftwareGl ? 24 : 46;
    const totalTarget = animTarget + oakTarget + lowPolyTarget;
    this.realTreeSpots = [];
    this.oakTreeSpots = [];
    this.lowPolyTreeSpots = [];
    const placedTrees: Array<{ x: number; z: number }> = [];

    for (let i = 0; i < totalTarget * 9; i++) {
      if (this.realTreeSpots.length + this.oakTreeSpots.length + this.lowPolyTreeSpots.length >= totalTarget) break;
      const x = (hash2D(i, 11) - 0.5) * 1020;
      const z = (hash2D(i, 23) - 0.5) * 1020;
      if (
        isOnRoad(x, z, 5.6) ||
        isNearHouse(x, z, 19) ||
        isNearConcreteBuilding(x, z, 20) ||
        isNearCampTent(x, z, 9.5) ||
        Math.hypot(x, z - 68) < 26
      ) continue;
      const h = groundHeightAt(x, z);
      const b = biomeAt(x, z);
      if (h < 2.2 || b === 'ocean' || b === 'beach' || b === 'ice') continue;
      if (b === 'desert' && hash2D(i, 91) > 0.24) continue;
      // Avoid overlapping trunks so trees stay cleanly navigable
      let tooClose = false;
      for (const pt of placedTrees) {
        if ((pt.x - x) * (pt.x - x) + (pt.z - z) * (pt.z - z) < 48) { tooClose = true; break; }
      }
      if (tooClose) continue;
      placedTrees.push({ x, z });

      const scale = 0.78 + hash2D(x, z) * 0.62;
      const rotY = hash2D(z, x) * Math.PI * 2;
      const leafPalette =
        b === 'snow' ? [0xd7ebf4, 0xc3dce9, 0xe4f1f8] :
        b === 'desert' ? [0x8f9d58, 0x9da15a, 0x7a8a4c] :
        [0x59a646, 0x458b3c, 0x6ea842, 0x3b7838, 0x869e43];
      const tint = leafPalette[Math.floor(hash2D(i, 37) * leafPalette.length)];
      const spot = { x, y: h - 0.14, z, rotY, scale, tint };

      // Fit-place-wise mix: Low-poly stylized trees thrive in Emerald Camp, Mainland meadows & Coral Atoll
      const rPick = hash2D(i, 73);
      if (
        this.lowPolyTreeSpots.length < lowPolyTarget &&
        (rPick < 0.34 || b === 'grass' || (this.oakTreeSpots.length >= oakTarget && this.realTreeSpots.length >= animTarget))
      ) {
        this.lowPolyTreeSpots.push(spot);
      } else if (this.oakTreeSpots.length < oakTarget && (rPick < 0.76 || this.realTreeSpots.length >= animTarget)) {
        this.oakTreeSpots.push(spot);
      } else {
        this.realTreeSpots.push(spot);
      }
      // Solid trunk collider — blocks BOTH players AND cars!
      this.circleColliders.push({ x, z, r: 0.66 * scale });
    }

    // 6. Lightweight 3D Grass Tufts EVERYWHERE across all 6 islands (1 draw call, ~15 tris/tuft!)
    this.buildInstancedGrassField();

    // 7. Rocks outside clearings, roads, houses, concrete buildings & camp tents
    const dummy = new THREE.Object3D();
    const rockCount = this.isSoftwareGl ? 68 : 136;
    const rockGeo = new THREE.DodecahedronGeometry(1.15, 0);
    const rockInst = new THREE.InstancedMesh(rockGeo, this.mats.stone, rockCount);
    rockInst.castShadow = !this.isSoftwareGl;
    rockInst.receiveShadow = true;
    let placedR = 0;
    for (let i = 0; i < rockCount * 6 && placedR < rockCount; i++) {
      const x = (hash2D(i, 41) - 0.5) * 1020;
      const z = (hash2D(i, 53) - 0.5) * 1020;
      if (
        isOnRoad(x, z, 4.5) ||
        isNearHouse(x, z, 16) ||
        isNearConcreteBuilding(x, z, 18) ||
        isNearCampTent(x, z, 8.5) ||
        Math.hypot(x, z - 68) < 22
      ) continue;
      const h = groundHeightAt(x, z);
      if (h < 1.2) continue;
      const s = 0.7 + hash2D(i, 61) * 1.6;
      dummy.position.set(x, h + s * 0.3, z);
      dummy.rotation.set(hash2D(i, 71), hash2D(i, 83) * Math.PI, 0);
      dummy.scale.set(s * 1.15, s * 0.65, s);
      dummy.updateMatrix();
      rockInst.setMatrixAt(placedR++, dummy.matrix);
      this.circleColliders.push({ x, z, r: s * 0.92 });
    }
    rockInst.count = placedR;
    rockInst.computeBoundingSphere();
    this.scene.add(rockInst);

    // 8. Radio Tower landmark on North Ridge
    const towerBase = new THREE.Group();
    const ty = groundHeightAt(10, -118);
    towerBase.position.set(10, ty, -118);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.35, 30, 6), this.mats.metalScrap);
    spire.position.y = 15;
    spire.castShadow = !this.isSoftwareGl;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 8), this.mats.glowAmber);
    beacon.position.y = 30.5;
    towerBase.add(spire, beacon);
    this.scene.add(towerBase);
    this.circleColliders.push({ x: 10, z: -118, r: 1.8 });
  }

  private buildInstancedGrassField(): void {
    const count = this.isSoftwareGl ? 420 : 960;
    const geo = createInstancedGrassGeometry();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.14,
    });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.castShadow = false;
    inst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const grassColors = [0x4c8832, 0x5d9638, 0x3b6e28, 0x7b983b, 0x9aa047];
    let placed = 0;
    for (let i = 0; i < count * 6 && placed < count; i++) {
      const x = (hash2D(i, 101) - 0.5) * 1020;
      const z = (hash2D(i, 107) - 0.5) * 1020;
      if (isOnRoad(x, z, 2.2) || isNearHouse(x, z, 11) || isNearConcreteBuilding(x, z, 12) || isNearCampTent(x, z, 4.2)) continue;
      const h = groundHeightAt(x, z);
      const b = biomeAt(x, z);
      if (h < 1.3 || b === 'ocean' || b === 'beach' || b === 'ice') continue;
      if (b === 'snow' && hash2D(i, 113) > 0.25) continue;
      if (b === 'desert' && hash2D(i, 127) > 0.35) continue;

      const s = 0.72 + hash2D(i, 131) * 0.9;
      dummy.position.set(x, h - 0.04, z);
      dummy.rotation.set(0, hash2D(i, 137) * Math.PI * 2, 0);
      dummy.scale.set(s * 1.15, s * (0.75 + hash2D(i, 139) * 0.65), s * 1.15);
      dummy.updateMatrix();
      inst.setMatrixAt(placed, dummy.matrix);

      if (b === 'snow') col.setHex(0xcbdbe2);
      else if (b === 'desert') col.setHex(hash2D(i, 149) > 0.5 ? 0xa3974e : 0x8f8545);
      else col.setHex(grassColors[Math.floor(hash2D(i, 151) * grassColors.length)]);
      inst.setColorAt(placed, col);
      placed++;
    }
    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    this.grassMesh = inst;
    this.scene.add(inst);
  }

  private buildInstancedTreeBatch(
    parts: LoadedGameAssets['treeInstancedParts'],
    spots: Array<{ x: number; y: number; z: number; rotY: number; scale: number; tint: number }>,
    targetList: THREE.InstancedMesh[],
  ): void {
    if (parts.length === 0 || spots.length === 0) return;
    for (const old of targetList) this.scene.remove(old);
    targetList.length = 0;

    const count = spots.length;
    const treeMat4 = new THREE.Matrix4();
    const finalMat4 = new THREE.Matrix4();
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    for (const part of parts) {
      if (part.geo.morphAttributes && (part.geo.morphAttributes.position || part.geo.morphAttributes.normal || part.geo.morphAttributes.color)) {
        part.geo.morphAttributes = {};
        part.geo.morphTargetsRelative = false;
      }
      const inst = new THREE.InstancedMesh(part.geo, part.mat, count);
      inst.castShadow = part.kind === 'bark' && !this.isSoftwareGl;
      inst.receiveShadow = true;
      for (let i = 0; i < count; i++) {
        const sp = spots[i];
        dummy.position.set(sp.x, sp.y, sp.z);
        dummy.rotation.set(0, sp.rotY, 0);
        dummy.scale.set(sp.scale, sp.scale * (0.9 + (i % 5) * 0.045), sp.scale);
        dummy.updateMatrix();
        treeMat4.copy(dummy.matrix);
        finalMat4.multiplyMatrices(treeMat4, part.localMatrix);
        inst.setMatrixAt(i, finalMat4);
        if (part.kind === 'bark' || part.kind === 'baked' || part.kind === 'branch') {
          // Preserve natural brown wood/bark colors & baked tree textures (never tint trunks green!)
          col.setHex(0xffffff);
        } else {
          col.setHex(sp.tint);
        }
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      this.scene.add(inst);
      targetList.push(inst);
    }
  }

  private buildInstancedTropicalPlants(loaded: LoadedGameAssets): void {
    if (!loaded.tropicalPlantPart) return;
    if (this.tropicalMesh) this.scene.remove(this.tropicalMesh);
    const count = this.isSoftwareGl ? 105 : 240;
    const inst = new THREE.InstancedMesh(loaded.tropicalPlantPart.geo, loaded.tropicalPlantPart.mat, count);
    inst.castShadow = false;
    inst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const shades = [0x6bb853, 0x569e42, 0x7bc257, 0x488a3a];
    let placed = 0;
    for (let i = 0; i < count * 6 && placed < count; i++) {
      const x = (hash2D(i, 211) - 0.5) * 1000;
      const z = (hash2D(i, 223) - 0.5) * 1000;
      if (isOnRoad(x, z, 3.2) || isNearHouse(x, z, 13) || isNearConcreteBuilding(x, z, 14) || isNearCampTent(x, z, 5.5)) continue;
      const h = groundHeightAt(x, z);
      const b = biomeAt(x, z);
      if (h < 1.5 || b === 'ocean' || b === 'beach' || b === 'ice' || b === 'snow' || b === 'desert') continue;

      const s = 0.7 + hash2D(i, 227) * 0.85;
      dummy.position.set(x, h - 0.08, z);
      dummy.rotation.set(0, hash2D(i, 229) * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      inst.setMatrixAt(placed, dummy.matrix);
      col.setHex(shades[Math.floor(hash2D(i, 233) * shades.length)]);
      inst.setColorAt(placed, col);
      placed++;
    }
    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    this.tropicalMesh = inst;
    this.scene.add(inst);
  }

  private handleAssetReady(key: LoadedAssetKey, loaded: LoadedGameAssets): void {
    if (this.disposed || this.spawnedAssets.has(key)) return;
    this.spawnedAssets.add(key);
    this.assets = loaded;

    if (key === 'clouds') {
      this.upgradeRealSkyClouds(loaded);
    } else if (key === 'tropical') {
      this.buildInstancedTropicalPlants(loaded);
    } else if (key === 'waterTank' && loaded.waterTankScene) {
      for (const wtSite of WATER_TANK_SITES) {
        const y = groundHeightAt(wtSite.x, wtSite.z);
        const wt = loaded.waterTankScene.clone(true);
        wt.position.set(wtSite.x, y - 0.06, wtSite.z);
        wt.rotation.y = wtSite.rotY;
        this.scene.add(wt);
        this.circleColliders.push({ x: wtSite.x, z: wtSite.z, r: loaded.waterTankRadius });
      }
    } else if (key === 'heraH6' && loaded.heraH6Scene) {
      const hera = loaded.heraH6Scene.clone(true);
      const hx = -296;
      const hz = -238;
      hera.position.set(hx, groundHeightAt(hx, hz), hz);
      hera.rotation.y = 0.55;
      this.scene.add(hera);
      this.circleColliders.push({ x: hx, z: hz, r: 1.4 });
    } else if (key === 'altChar' && loaded.altCharScene) {
      const fig = loaded.altCharScene.clone(true);
      const fx = -10;
      const fz = -318;
      fig.position.set(fx, groundHeightAt(fx, fz), fz);
      this.scene.add(fig);
    } else if (key === 'streetAvenue' && loaded.streetAvenueScene) {
      const av1 = loaded.streetAvenueScene.clone(true);
      av1.position.set(334, groundHeightAt(334, -278) + 0.02, -278);
      av1.rotation.y = Math.atan2(392 - 248, -324 - -206);
      this.scene.add(av1);
    } else if (key === 'concreteBuildings' && loaded.concreteBuildings.length > 0) {
      for (const cb of CONCRETE_BUILDING_SITES) {
        const tpl = loaded.concreteBuildings[cb.variant % loaded.concreteBuildings.length];
        const y = groundHeightAt(cb.x, cb.z);
        const bClone = tpl.scene.clone(true);
        bClone.position.set(cb.x, y - 0.08, cb.z);
        bClone.rotation.y = cb.rotY;
        this.scene.add(bClone);
        this.addBoxCollider(cb.x, cb.z, tpl.hx, tpl.hz, cb.rotY);
      }
    } else if (key === 'lowPolyTrees') {
      const primarySpots = this.lowPolyTreeSpots.filter((_, idx) => idx % 2 === 0);
      this.buildInstancedTreeBatch(loaded.lowPolyTreeParts, primarySpots, this.lowPolyTreeMeshes);
    } else if (key === 'lowPolyTreesAlt') {
      const altSpots = this.lowPolyTreeSpots.filter((_, idx) => idx % 2 === 1);
      this.buildInstancedTreeBatch(loaded.treeLowPolyAltParts, altSpots, this.lowPolyAltTreeMeshes);
    } else if (key === 'oakTrees') {
      this.buildInstancedTreeBatch(loaded.oakInstancedParts, this.oakTreeSpots, this.oakTreeMeshes);
    } else if (key === 'treeAnimate') {
      this.buildInstancedTreeBatch(loaded.treeInstancedParts, this.realTreeSpots, this.realTreeMeshes);
      if (loaded.treeAnimateScene) {
        const animTreeSpots: Array<[number, number, number]> = [
          [-22, 62, 0.1], [26, 62, 1.4], [-264, -228, 1.1], [312, 242, 0.9],
        ];
        for (const [tx, tz, ry] of animTreeSpots) {
          if (isOnRoad(tx, tz, 4.5)) continue;
          const y = groundHeightAt(tx, tz);
          const tree = loaded.treeAnimateScene.clone(true);
          tree.position.set(tx, y - 0.1, tz);
          tree.rotation.y = ry;
          this.scene.add(tree);
          if (loaded.treeAnimateClips.length > 0) {
            const mx = new THREE.AnimationMixer(tree);
            mx.clipAction(loaded.treeAnimateClips[0]).play();
            this.treeMixers.push(mx);
          }
          this.circleColliders.push({ x: tx, z: tz, r: 0.9 });
        }
      }
    } else if (key === 'houseJp' && loaded.houseJpScene) {
      // Upgrade mainland & outer island houses to Japanese GLB houses (leave House Town sites for american_house)
      for (const hs of HOUSE_SITES) {
        if (hs.id.startsWith('h_town_')) continue;
        const prev = this.houseMeshById.get(hs.id);
        if (prev) this.houseGroup.remove(prev);
        const y = groundHeightAt(hs.x, hs.z);
        const hClone = loaded.houseJpScene.clone(true);
        hClone.position.set(hs.x, y - 0.06, hs.z);
        hClone.rotation.y = hs.rotY;
        this.houseGroup.add(hClone);
        this.houseMeshById.set(hs.id, hClone);
      }
    } else if (key === 'americanHouse' && loaded.americanHouseScene) {
      // Upgrade House Town Side Island homes to real American House GLBs
      for (const hs of HOUSE_SITES) {
        if (!hs.id.startsWith('h_town_')) continue;
        const prev = this.houseMeshById.get(hs.id);
        if (prev) this.houseGroup.remove(prev);
        const y = groundHeightAt(hs.x, hs.z);
        const hClone = loaded.americanHouseScene.clone(true);
        hClone.position.set(hs.x, y - 0.06, hs.z);
        hClone.rotation.y = hs.rotY;
        this.houseGroup.add(hClone);
        this.houseMeshById.set(hs.id, hClone);
      }
    } else if (key === 'houseTownCity' && loaded.lowPolyCityScene) {
      const city = loaded.lowPolyCityScene.clone(true);
      const cy = groundHeightAt(HOUSE_TOWN_LANDMARK.x, HOUSE_TOWN_LANDMARK.z);
      city.position.set(HOUSE_TOWN_LANDMARK.x, cy - 0.08, HOUSE_TOWN_LANDMARK.z);
      city.rotation.y = HOUSE_TOWN_LANDMARK.rotY;
      city.scale.setScalar(1.35);
      this.scene.add(city);
      // Four quadrant colliders keeping cross-roads navigable through the town plaza
      for (const [ox, oz] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) {
        this.addBoxCollider(HOUSE_TOWN_LANDMARK.x + ox, HOUSE_TOWN_LANDMARK.z + oz, 5.2, 5.2, HOUSE_TOWN_LANDMARK.rotY);
      }
    } else if (key === 'trainStation' && loaded.trainStationScene) {
      const st = loaded.trainStationScene.clone(true);
      const sy = groundHeightAt(TRAIN_STATION_SITE.x, TRAIN_STATION_SITE.z);
      st.position.set(TRAIN_STATION_SITE.x, sy - 0.08, TRAIN_STATION_SITE.z);
      st.rotation.y = TRAIN_STATION_SITE.rotY;
      this.scene.add(st);
      this.addBoxCollider(TRAIN_STATION_SITE.x, TRAIN_STATION_SITE.z, 8.8, 4.6, TRAIN_STATION_SITE.rotY);
    } else if (key === 'lowPolyBuilding' && loaded.lowPolyBuildingScene) {
      const bSpots: Array<[number, number, number]> = [
        [316, 224, -0.78],
        [352, 294, 0.78],
        [246, 270, 2.35],
        [302, -264, 0.25],
        [362, -296, -1.2],
      ];
      for (const [bx, bz, ry] of bSpots) {
        if (isOnRoad(bx, bz, 3.5)) continue;
        const b = loaded.lowPolyBuildingScene.clone(true);
        b.position.set(bx, groundHeightAt(bx, bz) - 0.08, bz);
        b.rotation.y = ry;
        this.scene.add(b);
        this.addBoxCollider(bx, bz, 4.2, 4.2, ry);
      }
    } else if (key === 'grassPatch') {
      if (loaded.grassLowPolyPart) {
        if (this.grassLowPolyMesh) this.scene.remove(this.grassLowPolyMesh);
        const count = this.isSoftwareGl ? 110 : 260;
        const inst = new THREE.InstancedMesh(loaded.grassLowPolyPart.geo, loaded.grassLowPolyPart.mat, count);
        inst.castShadow = false;
        inst.receiveShadow = true;
        const dummy = new THREE.Object3D();
        let placed = 0;
        for (let i = 0; i < count * 6 && placed < count; i++) {
          const x = (hash2D(i, 311) - 0.5) * 1020;
          const z = (hash2D(i, 331) - 0.5) * 1020;
          if (isOnRoad(x, z, 2.8) || isNearHouse(x, z, 12) || isNearConcreteBuilding(x, z, 13)) continue;
          const h = groundHeightAt(x, z);
          const b = biomeAt(x, z);
          if (h < 1.5 || b === 'ocean' || b === 'beach' || b === 'ice' || b === 'snow' || b === 'desert') continue;
          const s = 0.8 + hash2D(i, 347) * 1.1;
          dummy.position.set(x, h - 0.05, z);
          dummy.rotation.set(0, hash2D(i, 353) * Math.PI * 2, 0);
          dummy.scale.setScalar(s);
          dummy.updateMatrix();
          inst.setMatrixAt(placed++, dummy.matrix);
        }
        inst.count = placed;
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        this.grassLowPolyMesh = inst;
        this.scene.add(inst);
      }
      if (loaded.simpleGrassGroundScene) {
        const spots: Array<[number, number]> = [
          [260, 260], [312, 290], [288, 224], [-18, 48], [22, 48], [-82, -24], [-290, -254],
        ];
        for (let i = 0; i < spots.length; i++) {
          const [gx, gz] = spots[i];
          const g = loaded.simpleGrassGroundScene.clone(true);
          g.position.set(gx, groundHeightAt(gx, gz) - 0.08, gz);
          g.rotation.y = i * 0.9;
          g.scale.set(2.4, 1.0, 2.4);
          this.scene.add(g);
        }
      }
      if (loaded.grassyGroundPatchScene) {
        const pSpots: Array<[number, number]> = [
          [242, 232], [336, 256], [268, 316], [-32, 82], [32, 82],
        ];
        for (let i = 0; i < pSpots.length; i++) {
          const [gx, gz] = pSpots[i];
          const gp = loaded.grassyGroundPatchScene.clone(true);
          gp.position.set(gx, groundHeightAt(gx, gz) - 0.06, gz);
          gp.rotation.y = i * 1.1;
          gp.scale.set(2.8, 1.0, 2.8);
          this.scene.add(gp);
        }
      }
      if (loaded.planeWaterLowScene) {
        for (const [wx, wz] of [[156, 144], [-170, 158]] as Array<[number, number]>) {
          const wp = loaded.planeWaterLowScene.clone(true);
          wp.position.set(wx, WATER_LEVEL - 0.03, wz);
          wp.scale.set(18, 1, 18);
          this.scene.add(wp);
        }
      }
    } else if (key === 'smallTree' && loaded.smallTreeScene) {
      const smallSpots: Array<[number, number, number]> = [
        [-14, 52, 0.5], [19, 54, 2.2], [-276, -216, 1.4], [292, -264, 0.7], [304, 212, 1.2],
      ];
      for (const [sx, sz, ry] of smallSpots) {
        if (isOnRoad(sx, sz, 4.0)) continue;
        const st = loaded.smallTreeScene.clone(true);
        st.position.set(sx, groundHeightAt(sx, sz) - 0.08, sz);
        st.rotation.y = ry;
        this.scene.add(st);
        this.circleColliders.push({ x: sx, z: sz, r: 0.75 });
      }
    } else if (key === 'weapons') {
      this.rebuildLobbyPreview();
      this.equipWeaponVisual(this.slots[this.activeSlot]?.weaponId ?? 'm416');
      // Upgrade any already-spawned ground loot pickups for the 4 real 3D GLB rifles/SMGs
      const glbIds = new Set(['pp19_vityaz', 'pp19_bizon', 'ak47_scoped', 'vss_vintorez']);
      for (const entry of this.lootMap.values()) {
        if (entry.data.kind === 'weapon' && glbIds.has(entry.data.itemId)) {
          const replacement = createLootPickupMesh(entry.data, loaded);
          replacement.position.copy(entry.mesh.position);
          this.scene.remove(entry.mesh);
          this.scene.add(replacement);
          entry.mesh = replacement;
        }
      }
      for (const av of this.remoteAvatars.values()) {
        if (glbIds.has(av.currentWeaponId)) {
          av.weaponMount.clear();
          av.weaponMount.add(createWeaponMesh(av.currentWeaponId, loaded));
        }
      }
    } else if (key === 'vehicles') {
      for (const v of this.vehicleMap.values()) {
        if (
          v.data.kind === 'ford_transit' ||
          v.data.kind === 'vaz_2101' ||
          v.data.kind === 'chevy_optra' ||
          v.data.kind === 'chevy_cobalt' ||
          v.data.kind === 'chevy_trailblazer' ||
          v.data.kind === 'chevy_tahoe'
        ) {
          const replacement = createVehicleModel(v.data.kind, v.data.color, loaded);
          if (!replacement) continue;
          if (v.mesh) {
            replacement.position.copy(v.mesh.position);
            replacement.rotation.copy(v.mesh.rotation);
            this.scene.remove(v.mesh);
          } else {
            replacement.position.set(v.data.x, v.data.y, v.data.z);
            replacement.rotation.y = v.data.yaw;
          }
          this.scene.add(replacement);
          v.mesh = replacement;
        }
      }
    } else if (key === 'eldreda' && loaded.eldredaScene) {
      this.rebuildLobbyPreview();
      this.attachEldredaToLocalPlayer(loaded);
      for (const av of this.remoteAvatars.values()) {
        // Reserve heavy 88k-tri Eldreda GLB for human players so bots stay silky-smooth
        if (!av.eldredaMixer && !av.id.startsWith('bot_')) {
          this.upgradeRemoteToEldreda(av, loaded);
        }
      }
    }
  }

  /**
   * Preloads essential lightweight 3D world assets (~3.4 MB) under Loading Screen control
   * so matches launch in ~1-2 seconds on mobile & desktop, then streams heavier map upgrades smoothly in background.
   */
  public async preloadAssets(
    onProgress?: (label: string, pct: number) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    if (this.disposed || signal?.aborted) return;
    const loaded = createEmptyGameAssets();
    this.assets = loaded;

    const lightweightMode = this.graphicsQuality === 'low' || this.isTouchDevice;
    await loadEssentialGameAssets(
      loaded,
      (label, pct) => {
        if (this.disposed || signal?.aborted) return;
        this.assetsLabel = label;
        this.assetsProgress = pct;
        onProgress?.(label, pct);
      },
      (key, partialAssets) => {
        if (this.disposed || signal?.aborted) return;
        this.handleAssetReady(key, partialAssets);
      },
      { signal, perFileTimeoutMs: lightweightMode ? 9_000 : 14_000, lightweightMode },
    );
    if (this.disposed || signal?.aborted) return;
    if (loaded.failedUrls.length >= 6) {
      this.cb.onFatalError?.('Critical 3D world objects failed to load cleanly.');
      throw new Error('Critical 3D world objects failed to load cleanly.');
    }
    loaded.ready = true;
    this.assetsReady = true;
    this.assetsLabel = 'Map complete!';
    this.assetsProgress = 100;
    onProgress?.(this.assetsLabel, 100);
  }

  /** Streams detailed concrete buildings, forests, GLB guns, vehicles, and operator rigs smoothly after launch. */
  private startBackgroundStreaming(): void {
    if (this.disposed || !this.assets) return;
    this.streamAbortCtrl?.abort();
    const ctrl = new AbortController();
    this.streamAbortCtrl = ctrl;
    const targetAssets = this.assets;
    const isCompactViewport = Math.min(window.innerWidth, window.innerHeight) < 600;
    const lightweightMode = this.graphicsQuality === 'low' || isCompactViewport;

    void streamRemainingGameAssets(
      targetAssets,
      (key, partialAssets) => {
        if (this.disposed || ctrl.signal.aborted) return;
        this.handleAssetReady(key, partialAssets);
      },
      { signal: ctrl.signal, perFileTimeoutMs: 20_000, lightweightMode },
    ).then(() => {
      if (this.disposed || ctrl.signal.aborted || !this.assets) return;
      return Promise.all([
        loadUralTruckAsset().then((ural) => {
          if (!ural || this.disposed || ctrl.signal.aborted || !this.assets) return;
          this.assets.ural4320Scene = ural;
          for (const v of this.vehicleMap.values()) {
            if (v.data.kind === 'ural_4320') {
              const replacement = createVehicleModel('ural_4320', v.data.color, this.assets);
              if (!replacement) continue;
              if (v.mesh) {
                replacement.position.copy(v.mesh.position);
                replacement.rotation.copy(v.mesh.rotation);
                this.scene.remove(v.mesh);
              } else {
                replacement.position.set(v.data.x, v.data.y, v.data.z);
                replacement.rotation.y = v.data.yaw;
              }
              this.scene.add(replacement);
              v.mesh = replacement;
            }
          }
        }),
        loadSilveradoTruckAsset().then((silverado) => {
          if (!silverado || this.disposed || ctrl.signal.aborted || !this.assets) return;
          this.assets.chevySilveradoScene = silverado;
          for (const v of this.vehicleMap.values()) {
            if (v.data.kind === 'chevy_silverado') {
              const replacement = createVehicleModel('chevy_silverado', v.data.color, this.assets);
              if (!replacement) continue;
              if (v.mesh) {
                replacement.position.copy(v.mesh.position);
                replacement.rotation.copy(v.mesh.rotation);
                this.scene.remove(v.mesh);
              } else {
                replacement.position.set(v.data.x, v.data.y, v.data.z);
                replacement.rotation.y = v.data.yaw;
              }
              this.scene.add(replacement);
              v.mesh = replacement;
            }
          }
        }),
      ]);
    });
  }

  public setRosterCharacter(rosterId: AuraRosterId, customWeaponId?: string): void {
    this.rosterId = rosterId;
    this.customWeaponId = customWeaponId && WEAPON_BY_ID[customWeaponId] ? customWeaponId : null;
    const def = AURA_ROSTER_BY_ID[rosterId];
    this.setLobbyPreview(def.netCharacter, this.customWeaponId ?? def.defaultWeaponId ?? 'wood_bat');
    this.applyRosterLoadout();
  }

  private applyRosterLoadout(): void {
    const def = AURA_ROSTER_BY_ID[this.rosterId];
    const chosenId = this.customWeaponId;
    const chosenDef = chosenId ? WEAPON_BY_ID[chosenId] : null;

    if (chosenDef && chosenDef.category === 'pistol') {
      const primary = WEAPON_BY_ID[def.defaultWeaponId ?? 'm416'] ?? WEAPON_BY_ID.m416;
      this.slots = [
        { weaponId: primary.id, mag: primary.magSize },
        { weaponId: 'm134_vulcan', mag: 120 },
        { weaponId: chosenDef.id, mag: chosenDef.magSize },
        { weaponId: 'carbon_bat', mag: 0 },
      ];
      this.activeSlot = 2;
      this.viewmodelWeapon.visible = true;
      this.equipWeaponVisual(chosenDef.id);
      return;
    }

    if (chosenDef && chosenDef.category !== 'bat') {
      this.slots = [
        { weaponId: chosenDef.id, mag: chosenDef.magSize },
        { weaponId: 'm134_vulcan', mag: 120 },
        { weaponId: 'deagle', mag: 7 },
        { weaponId: 'carbon_bat', mag: 0 },
      ];
      this.activeSlot = 0;
      this.viewmodelWeapon.visible = true;
      this.equipWeaponVisual(chosenDef.id);
      return;
    }

    if (def.id === 'choan') {
      // Choan: red/white/black techwear, no gun (melee/agility loadout)
      this.slots = [
        { weaponId: 'carbon_bat', mag: 0 },
        null,
        null,
        null,
      ];
      this.activeSlot = 0;
      this.equipWeaponVisual('carbon_bat');
      this.viewmodelWeapon.visible = false;
    } else if (def.defaultWeaponId && WEAPON_BY_ID[def.defaultWeaponId]) {
      const wDef = WEAPON_BY_ID[def.defaultWeaponId];
      this.slots = [
        { weaponId: wDef.id, mag: wDef.magSize },
        { weaponId: 'm134_vulcan', mag: 120 },
        { weaponId: 'deagle', mag: 7 },
        { weaponId: 'carbon_bat', mag: 0 },
      ];
      this.activeSlot = 0;
      this.viewmodelWeapon.visible = true;
      this.equipWeaponVisual(wDef.id);
    }
  }

  private ensureSoccerTexture(): THREE.CanvasTexture {
    if (this.soccerTex) return this.soccerTex;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#052e16';
      ctx.fillRect(0, 0, c.width, c.height);
      // Glowing white-emerald soccer panel seams
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 4;
      for (let x = 16; x < c.width; x += 48) {
        for (let y = 16; y < c.height; y += 44) {
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            const px = x + Math.cos(a) * 16;
            const py = y + Math.sin(a) * 16;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fillStyle = (Math.floor(x / 48) + Math.floor(y / 44)) % 2 === 0 ? '#111827' : '#dcfce7';
          ctx.fill();
          ctx.stroke();
        }
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.soccerTex = tex;
    return tex;
  }

  private startLoop(): void {
    if (this.loopRunning || this.disposed) return;
    this.loopRunning = true;
    this.lastFrame = performance.now();
    this.loop(this.lastFrame);
  }

  private attachEldredaToLocalPlayer(loaded: LoadedGameAssets): void {
    if (!loaded.eldredaScene) return;
    const model = cloneSkinnedAsset(loaded.eldredaScene);
    const mixer = new THREE.AnimationMixer(model);
    const actions: Partial<Record<'fast_run' | 'gunplay' | 'hit_reaction' | 'reloading', THREE.AnimationAction>> = {};
    for (const key of ['fast_run', 'gunplay', 'hit_reaction', 'reloading'] as const) {
      const clip = loaded.eldredaClips[key];
      if (clip) {
        const act = mixer.clipAction(clip);
        if (key === 'hit_reaction' || key === 'reloading') {
          act.loop = THREE.LoopOnce;
          act.clampWhenFinished = true;
        }
        actions[key] = act;
      }
    }
    const rHand = findRightHandBone(model);
    if (rHand) {
      this.localWeaponMount.position.set(0.02, 0.04, 0.02);
      this.localWeaponMount.rotation.set(0, Math.PI / 2, 0);
      rHand.add(this.localWeaponMount);
    }
    this.localBodyPivot.clear();
    this.localBodyPivot.add(model);
    if (!rHand) this.localBodyPivot.add(this.localWeaponMount);
    this.localEldredaRoot = model;
    this.localEldredaMixer = mixer;
    this.localEldredaActions = actions;
    this.localEldredaCurrent = '';
  }

  private upgradeRemoteToEldreda(av: RemoteAvatar, loaded: LoadedGameAssets): void {
    if (!loaded.eldredaScene) return;
    const model = cloneSkinnedAsset(loaded.eldredaScene);
    const mixer = new THREE.AnimationMixer(model);
    const actions: Partial<Record<'fast_run' | 'gunplay' | 'hit_reaction' | 'reloading', THREE.AnimationAction>> = {};
    for (const key of ['fast_run', 'gunplay', 'hit_reaction', 'reloading'] as const) {
      const clip = loaded.eldredaClips[key];
      if (clip) {
        const act = mixer.clipAction(clip);
        if (key === 'hit_reaction' || key === 'reloading') {
          act.loop = THREE.LoopOnce;
          act.clampWhenFinished = true;
        }
        actions[key] = act;
      }
    }
    const rHand = findRightHandBone(model);
    av.bodyPivot.clear();
    av.bodyPivot.add(model);
    if (rHand) {
      av.weaponMount.position.set(0.02, 0.04, 0.02);
      rHand.add(av.weaponMount);
    } else {
      av.bodyPivot.add(av.weaponMount);
    }
    av.eldredaMixer = mixer;
    av.eldredaActions = actions;
    av.fallbackAnim?.dispose();
    av.fallbackAnim = null;
  }

  private playEldredaClip(
    mixerActions: Partial<Record<'fast_run' | 'gunplay' | 'hit_reaction' | 'reloading', THREE.AnimationAction>>,
    currentRef: string,
    target: 'fast_run' | 'gunplay' | 'hit_reaction' | 'reloading',
  ): string {
    const next = mixerActions[target];
    if (!next) return currentRef;
    if (currentRef === target && next.isRunning()) return currentRef;
    const prev = currentRef ? mixerActions[currentRef as keyof typeof mixerActions] : undefined;
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (prev && prev !== next) prev.crossFadeTo(next, 0.14, false);
    return target;
  }

  // ---- Blood Drop & Ground Pool FX ----

  public spawnBloodBurst(x: number, y: number, z: number, headshot = false): void {
    const count = this.graphicsQuality === 'low' ? 6 : headshot ? 18 : 12;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.bloodGeo, this.bloodMat);
      mesh.position.set(x, y, z);
      const scale = 0.65 + Math.random() * 1.1;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const sp = 1.6 + Math.random() * 4.2;
      this.bloodParticles.push({
        mesh,
        vx: Math.cos(a) * sp,
        vy: 1.8 + Math.random() * 3.8,
        vz: Math.sin(a) * sp,
        life: 0.75 + Math.random() * 0.45,
        maxLife: 1.1,
      });
    }
  }

  private spawnBloodPool(x: number, z: number): void {
    const pool = new THREE.Mesh(
      this.poolGeo,
      new THREE.MeshBasicMaterial({ color: 0x7f1d1d, transparent: true, opacity: 0.78, depthWrite: false }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, surfaceHeightAt(x, z) + 0.06, z);
    this.scene.add(pool);
    this.bloodPools.push({ mesh: pool, life: 5.2 });
  }

  // ---- Server Sync API ----

  public setIdentity(youId: string): void {
    this.youId = youId;
  }

  public initMatch(mode: MapMode, entities: PlayerNetState[], loot: LootNetState[], vehicles: VehicleNetState[], zone: ZoneState): void {
    this.mode = mode;
    this.matchActive = true;
    this.lobbyStage.visible = false;
    this.zone = { ...zone };
    this.killFeed = [];
    this.kills = 0;
    this.damageDealt = 0;
    this.activeVehicleId = null;
    this.vehicleSpeed = 0;
    this.reloading = false;
    this.healing = null;
    this.hurtBy = '';
    this.damageFlash = 0;
    this.totalCombatants = entities.length;
    this.aliveCount = entities.filter((e) => e.alive).length;

    this.applyRosterLoadout();
    this.ammoBag = { '5.56mm': 150, '7.62mm': 120, '9mm': 120, '.45 ACP': 90, 'Heavy Belt': 240, none: 0 };
    this.heals = { bandage: 5, medkit: 2, energy_drink: 3 };
    this.skillCooldown = 0;
    this.skillActiveTimer = 0;

    for (const r of this.remoteAvatars.values()) {
      this.scene.remove(r.group);
      r.fallbackAnim?.dispose();
    }
    this.remoteAvatars.clear();

    for (const l of this.lootMap.values()) this.scene.remove(l.mesh);
    this.lootMap.clear();
    for (const l of loot) {
      if (l.picked) continue;
      const mesh = createLootPickupMesh(l, this.assets);
      mesh.position.set(l.x, l.y, l.z);
      this.scene.add(mesh);
      this.lootMap.set(l.id, { data: l, mesh });
    }

    for (const v of this.vehicleMap.values()) {
      if (v.mesh) this.scene.remove(v.mesh);
    }
    this.vehicleMap.clear();
    for (const v of vehicles) {
      const mesh = createVehicleModel(v.kind, v.color, this.assets);
      if (mesh) {
        mesh.position.set(v.x, v.y, v.z);
        mesh.rotation.y = v.yaw;
        this.scene.add(mesh);
      }
      this.vehicleMap.set(v.id, { data: v, mesh });
    }

    const me = entities.find((e) => e.id === this.youId);
    if (me) {
      this.px = me.x;
      this.py = me.y;
      this.pz = me.z;
      this.hp = me.hp;
      this.maxHp = me.maxHp;
      this.boost = me.boost;
      this.vestLv = me.vestLv;
      this.vestDur = me.vestDur;
      this.helmetLv = me.helmetLv;
      this.helmetDur = me.helmetDur;
    }

    // Reset facing & trigger smooth cinematic spawn drop/glide animation when map finishes at 100%!
    this.yaw = 0.08;
    this.pitch = -0.05;
    this.spawnAnimTimer = this.spawnAnimDuration;
    this.wasInWater = false;
    this.swimVx = 0;
    this.swimVz = 0;

    this.applyWorldTick(entities, vehicles, zone, this.aliveCount);
    this.forceResize();
    this.startLoop();
    this.startBackgroundStreaming();
  }

  public showLobbyStage(): void {
    this.matchActive = false;
    this.lobbyStage.visible = false;
    this.releasePointerLock();
  }

  public applyWorldTick(entities: PlayerNetState[], vehicles: VehicleNetState[], zone: ZoneState, aliveCount: number): void {
    this.zone = { ...zone };
    this.aliveCount = aliveCount;
    const seen = new Set<string>();

    for (const e of entities) {
      if (e.id === this.youId) {
        this.hp = e.hp;
        this.boost = e.boost;
        this.vestLv = e.vestLv;
        this.vestDur = e.vestDur;
        this.helmetLv = e.helmetLv;
        this.helmetDur = e.helmetDur;
        this.kills = e.kills;
        this.damageDealt = Math.round(e.damageDealt);
        continue;
      }
      seen.add(e.id);
      let av = this.remoteAvatars.get(e.id);
      if (!av) {
        const group = new THREE.Group();
        const bodyPivot = new THREE.Group();
        const rig = createPlayerModel(this.mats);
        bodyPivot.add(rig.root);
        const wMount = new THREE.Group();
        wMount.position.set(0.28, 1.24, -0.34);
        wMount.add(createWeaponMesh(e.weaponId, this.assets));
        bodyPivot.add(wMount);
        group.add(bodyPivot);
        group.position.set(e.x, e.y, e.z);
        this.scene.add(group);
        av = {
          id: e.id,
          group,
          bodyPivot,
          weaponMount: wMount,
          currentWeaponId: e.weaponId,
          eldredaMixer: null,
          eldredaActions: {},
          eldredaCurrent: '',
          fallbackAnim: createHumanoidAnimator(rig.root),
          targetX: e.x,
          targetY: e.y,
          targetZ: e.z,
          targetYaw: e.yaw,
          stance: e.stance,
          anim: e.anim,
          alive: e.alive,
          deadAt: e.deadAt ?? null,
          deathPoolAdded: false,
          hitFlash: 0,
          stepPhase: Math.random() * 6,
        };
        if (this.assets?.eldredaScene && e.character === 'eldreda' && !e.isBot) {
          this.upgradeRemoteToEldreda(av, this.assets);
        }
        this.remoteAvatars.set(e.id, av);
      }

      // Detect newly killed transition -> trigger fall animation & blood pool
      if (av.alive && !e.alive) {
        av.deadAt = Date.now();
        av.deathPoolAdded = false;
        this.spawnBloodBurst(av.group.position.x, av.group.position.y + 1.1, av.group.position.z, true);
        this.spawnBloodPool(av.group.position.x, av.group.position.z);
        av.deathPoolAdded = true;
      } else if (!av.alive && e.alive) {
        // Respawn reset (Friendly mode)
        av.deadAt = null;
        av.deathPoolAdded = false;
        av.bodyPivot.rotation.set(0, 0, 0);
        av.bodyPivot.position.set(0, 0, 0);
        av.bodyPivot.scale.set(1, 1, 1);
      }

      av.targetX = e.x;
      av.targetY = e.y;
      av.targetZ = e.z;
      av.targetYaw = e.yaw;
      av.stance = e.stance;
      av.anim = e.anim;
      av.alive = e.alive;
      if (av.currentWeaponId !== e.weaponId) {
        av.currentWeaponId = e.weaponId;
        av.weaponMount.clear();
        av.weaponMount.add(createWeaponMesh(e.weaponId, this.assets));
      }
    }

    for (const [id, av] of this.remoteAvatars.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(av.group);
        av.fallbackAnim?.dispose();
        this.remoteAvatars.delete(id);
      }
    }

    for (const v of vehicles) {
      const entry = this.vehicleMap.get(v.id);
      if (entry && v.id !== this.activeVehicleId) {
        entry.data = v;
        if (entry.mesh) {
          entry.mesh.position.set(v.x, v.y, v.z);
          entry.mesh.rotation.y = v.yaw;
        }
      }
    }
  }

  public onShotFx(weaponId: string, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): void {
    const w = WEAPON_BY_ID[weaponId];
    const dist = Math.hypot(ox - this.px, oz - this.pz);
    if (w && dist < 160) {
      this.audio.playGunshot(w.category, Math.max(0.08, 1 - dist / 160) * 0.72);
    }
    const maxLen = w ? w.range : 90;
    this.spawnTracer(ox, oy, oz, ox + dx * maxLen, oy + dy * maxLen, oz + dz * maxLen, 0xfbbf24);
  }

  public onHitConfirm(damage: number, headshot: boolean, killed: boolean): void {
    void damage;
    this.hitmarkerTimer = killed ? 0.4 : 0.22;
    this.hitmarkerHeadshot = headshot;
    this.hitmarkerKill = killed;
    this.audio.playHitmarker(headshot, killed);
  }

  public onYouDamaged(amount: number, byName: string, vestLv: ArmorLevel, vestDur: number, helmetLv: ArmorLevel, helmetDur: number, hp: number): void {
    void amount;
    this.hp = hp;
    this.vestLv = vestLv;
    this.vestDur = vestDur;
    this.helmetLv = helmetLv;
    this.helmetDur = helmetDur;
    this.hurtBy = byName;
    this.damageFlash = 0.85;
    this.audio.playHurt();
    this.spawnBloodBurst(this.px, this.py + 1.25, this.pz, false);
    if (this.localEldredaMixer) {
      this.localEldredaCurrent = this.playEldredaClip(this.localEldredaActions, this.localEldredaCurrent, 'hit_reaction');
    }
  }

  public onKillFeed(entry: KillFeedEntry): void {
    this.killFeed = [entry, ...this.killFeed].slice(0, 5);
  }

  public onLootPicked(lootId: string, byId: string, kind: LootNetState['kind'], itemId: string, level: 1 | 2 | 3 | undefined, qty: number): void {
    const entry = this.lootMap.get(lootId);
    if (entry) {
      this.scene.remove(entry.mesh);
      this.lootMap.delete(lootId);
    }
    if (byId !== this.youId) return;
    this.audio.playPickup();
    if (kind === 'weapon') {
      const def = WEAPON_BY_ID[itemId];
      if (!def) return;
      const slotIdx = def.category === 'mg' ? 0 : def.category === 'minigun' ? 1 : def.category === 'pistol' ? 2 : 3;
      this.slots[slotIdx] = { weaponId: def.id, mag: def.magSize };
      if (this.activeSlot === slotIdx) this.equipWeaponVisual(def.id);
    } else if (kind === 'ammo') {
      this.ammoBag[itemId as AmmoType] = (this.ammoBag[itemId as AmmoType] ?? 0) + qty;
    } else if (kind === 'vest' && level && level >= this.vestLv) {
      this.vestLv = level;
      this.vestDur = VEST_ARMORS[level].maxDurability;
    } else if (kind === 'helmet' && level && level >= this.helmetLv) {
      this.helmetLv = level;
      this.helmetDur = HELMET_ARMORS[level].maxDurability;
    } else if (kind === 'heal') {
      const hk = itemId as HealDef['id'];
      this.heals[hk] = (this.heals[hk] ?? 0) + qty;
    }
  }

  public equipAnyWeapon(weaponId: string): void {
    const def = WEAPON_BY_ID[weaponId];
    if (!def) return;
    const slotIdx = def.category === 'mg' ? 0 : def.category === 'minigun' ? 1 : def.category === 'pistol' ? 2 : 3;
    this.slots[slotIdx] = { weaponId: def.id, mag: def.magSize };
    this.activeSlot = slotIdx;
    this.reloading = false;
    this.equipWeaponVisual(def.id);
  }

  public selectSlot(idx: number): void {
    if (idx < 0 || idx > 3) return;
    const s = this.slots[idx];
    if (!s) return;
    this.activeSlot = idx;
    this.reloading = false;
    this.equipWeaponVisual(s.weaponId);
  }

  public toggleCamera(): void {
    // Strictly First-Person Perspective (no TPP)
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
  }

  public setSensitivity(s: number): void {
    this.lookSensitivity = Math.max(0.3, Math.min(2.5, s));
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMove.x = x;
    this.touchMove.y = y;
  }

  public setTouchDriveControl(control: 'gas' | 'brake' | 'handbrake' | 'left' | 'right', active: boolean): void {
    this.touchDrive[control] = active;
  }

  public addTouchLook(dx: number, dy: number): void {
    this.touchLook.dx += dx;
    this.touchLook.dy += dy;
  }

  public triggerFire(active: boolean): void {
    this.audio.unlock();
    this.mouseDown = active;
  }

  public triggerAds(active: boolean): void {
    this.ads = active;
  }

  public triggerJump(): void {
    if (this.activeVehicleId) return;
    // Buffer jump input so slightly early Space taps still fire cleanly on landing
    this.jumpBufferTimer = 0.13;
    if (this.grounded || this.coyoteTimer > 0) {
      this.vy = 8.1;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.stance = 'jump';
    }
  }

  public toggleCrouch(): void {
    if (this.activeVehicleId) return;
    this.stance = this.stance === 'sit' ? 'stand' : 'sit';
  }

  public toggleProne(): void {
    if (this.activeVehicleId) return;
    this.stance = this.stance === 'lay' ? 'stand' : 'lay';
  }

  public triggerRoll(): void {
    if (this.activeVehicleId || this.rollTimer > 0) return;
    this.rollTimer = 0.56;
    this.stance = 'roll';
    this.rollDirX = -Math.sin(this.yaw);
    this.rollDirZ = -Math.cos(this.yaw);
    this.audio.playRoll();
  }

  /**
   * Triggers the active Aura Boyes roster character skill.
   * Nahiyan launches a glowing green soccer ball projectile with physics + impact burst!
   */
  public triggerSkill(): void {
    if (!this.matchActive || this.skillCooldown > 0) return;
    const def = AURA_ROSTER_BY_ID[this.rosterId];
    this.skillCooldown = def.skill.cooldownSec;
    this.audio.unlock();

    if (def.skill.id === 'football_kick') {
      const tex = this.ensureSoccerTexture();
      const ballMat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0x16a34a,
        emissiveIntensity: 1.85,
        roughness: 0.3,
        metalness: 0.15,
      });
      const ball = new THREE.Mesh(this.soccerGeo, ballMat);
      const halo = new THREE.Mesh(this.soccerHaloGeo, this.soccerGlowMat);
      const g = new THREE.Group();
      g.add(ball, halo);

      this.camera.getWorldDirection(this._rayDir);
      const spawnX = this.px + this._rayDir.x * 1.1;
      const spawnY = this.py + (EYE_HEIGHT[this.stance] ?? 1.5) - 0.35 + this._rayDir.y * 0.6;
      const spawnZ = this.pz + this._rayDir.z * 1.1;
      g.position.set(spawnX, spawnY, spawnZ);
      this.scene.add(g);

      const speed = 34;
      this.soccerBalls.push({
        group: g,
        vx: this._rayDir.x * speed,
        vy: Math.max(2.6, this._rayDir.y * speed + 3.2),
        vz: this._rayDir.z * speed,
        life: 3.2,
        hitSent: false,
      });
      this.audio.playRoll();
      this.skillActiveTimer = 0.65;
    } else if (def.skill.id === 'kinetic_dash') {
      this.rollTimer = 0.62;
      this.stance = 'roll';
      this.rollDirX = -Math.sin(this.yaw) * 1.55;
      this.rollDirZ = -Math.cos(this.yaw) * 1.55;
      this.skillActiveTimer = 1.1;
      this.audio.playRoll();
    } else if (def.skill.id === 'rapid_tactical') {
      this.skillActiveTimer = 4.0;
      const slot = this.slots[this.activeSlot];
      const wDef = slot ? WEAPON_BY_ID[slot.weaponId] : null;
      if (slot && wDef && wDef.category !== 'bat') {
        const need = wDef.magSize - slot.mag;
        const avail = this.ammoBag[wDef.ammoType] ?? 0;
        const take = Math.min(need, avail);
        slot.mag += take;
        this.ammoBag[wDef.ammoType] = avail - take;
        this.reloading = false;
      }
      this.audio.playReload();
    } else {
      // Jasper: Apex Focus speed & stability burst
      this.skillActiveTimer = 4.0;
      this.audio.playReload();
    }
  }

  public triggerReload(): void {
    const slot = this.slots[this.activeSlot];
    if (!slot || this.reloading) return;
    const def = WEAPON_BY_ID[slot.weaponId];
    if (!def || def.category === 'bat' || slot.mag >= def.magSize) return;
    if ((this.ammoBag[def.ammoType] ?? 0) <= 0) return;
    this.reloading = true;
    this.reloadDuration = def.reloadSec;
    this.reloadTimer = def.reloadSec;
    this.audio.playReload();
    if (this.localEldredaMixer) {
      this.localEldredaCurrent = this.playEldredaClip(this.localEldredaActions, this.localEldredaCurrent, 'reloading');
    }
  }

  public triggerHeal(kind?: HealDef['id']): void {
    if (this.healing || (this.hp >= this.maxHp && kind !== 'energy_drink')) return;
    const pick = kind ?? (this.heals.medkit > 0 ? 'medkit' : this.heals.bandage > 0 ? 'bandage' : this.heals.energy_drink > 0 ? 'energy_drink' : null);
    if (!pick || (this.heals[pick] ?? 0) <= 0) return;
    this.healing = pick;
    this.healDuration = HEAL_ITEMS[pick].useSec;
    this.healTimer = this.healDuration;
  }

  public triggerInteract(): void {
    if (this.activeVehicleId) {
      const exitRawX = this.px + Math.cos(this.yaw) * 2.8;
      const exitRawZ = this.pz - Math.sin(this.yaw) * 2.8;
      const res = this.resolveCollisions(exitRawX, exitRawZ, 0.55);
      const exitY = surfaceHeightAt(res.x, res.z);
      this.cb.onSendVehicleExit(res.x, exitY, res.z);
      this.activeVehicleId = null;
      this.vehicleSpeed = 0;
      this.carVx = 0;
      this.carVz = 0;
      this.carPitch = 0;
      this.carRoll = 0;
      this.carShake = 0;
      this.carSuspY = 0;
      this.carSuspVy = 0;
      this.touchDrive = { gas: false, brake: false, handbrake: false, left: false, right: false };
      this.px = res.x;
      this.py = exitY;
      this.pz = res.z;
      this.stance = 'stand';
      return;
    }

    const nv = this.findNearestVehicle(6.2);
    if (nv) {
      this.activeVehicleId = nv.data.id;
      this.lastSafeCarX = nv.data.x;
      this.lastSafeCarZ = nv.data.z;
      this.carSuspY = 0;
      this.carSuspVy = 0;
      this.stance = 'drive';
      this.cb.onSendVehicleEnter(nv.data.id);
      return;
    }

    const nl = this.findNearestLoot(5.4);
    if (nl) {
      this.cb.onSendPickupLoot(nl.data.id);
    }
  }

  public requestPointerLock(): void {
    this.audio.unlock();
    if (this.isTouchDevice) return;
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // ignore pointer lock rejections
    }
  }

  public releasePointerLock(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
  }

  private equipWeaponVisual(weaponId: string): void {
    this.viewmodelPivot.remove(this.viewmodelWeapon);
    this.viewmodelWeapon = createWeaponMesh(weaponId, this.assets);
    this.viewmodelPivot.add(this.viewmodelWeapon);
    this.localWeaponMount.clear();
    this.localWeaponMount.add(createWeaponMesh(weaponId, this.assets));
  }

  private findNearestLoot(maxDist: number): { data: LootNetState; mesh: THREE.Group } | null {
    let best: { data: LootNetState; mesh: THREE.Group } | null = null;
    let bestD = maxDist;
    for (const l of this.lootMap.values()) {
      const d = Math.hypot(l.data.x - this.px, l.data.z - this.pz);
      if (d < bestD) { bestD = d; best = l; }
    }
    return best;
  }

  private findNearestVehicle(maxDist: number): { data: VehicleNetState; mesh: THREE.Group } | null {
    let best: { data: VehicleNetState; mesh: THREE.Group } | null = null;
    let bestD = maxDist;
    for (const v of this.vehicleMap.values()) {
      if (!v.mesh) continue;
      if (v.data.driverId && v.data.driverId !== this.youId) continue;
      const d = Math.hypot(v.data.x - this.px, v.data.z - this.pz);
      if (d < bestD) { bestD = d; best = { data: v.data, mesh: v.mesh }; }
    }
    return best;
  }

  private spawnTracer(ox: number, oy: number, oz: number, ex: number, ey: number, ez: number, color: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(ox, oy, oz),
      new THREE.Vector3(ex, ey, ez),
    ]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.92 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, mat, life: 0.08 });
  }

  private fireActiveWeapon(): void {
    const slot = this.slots[this.activeSlot];
    if (!slot) return;
    const def = WEAPON_BY_ID[slot.weaponId];
    if (!def || this.reloading) return;

    if (def.category === 'bat') {
      this.fireCooldown = 1 / def.fireRateRps;
      this.batSwingTimer = 0.28;
      this.audio.playGunshot('bat', 0.95);
      let bestId: string | undefined;
      let bestD = def.range;
      for (const av of this.remoteAvatars.values()) {
        if (!av.alive) continue;
        const d = Math.hypot(av.group.position.x - this.px, av.group.position.z - this.pz);
        if (d < bestD) { bestD = d; bestId = av.id; }
      }
      if (bestId) {
        const hitAv = this.remoteAvatars.get(bestId)!;
        this.spawnBloodBurst(hitAv.group.position.x, hitAv.group.position.y + 1.15, hitAv.group.position.z, false);
      }
      this.cb.onSendShoot({
        weaponId: def.id,
        ox: this.px, oy: this.py + EYE_HEIGHT[this.stance], oz: this.pz,
        dx: -Math.sin(this.yaw), dy: 0, dz: -Math.cos(this.yaw),
        targetId: bestId, headshot: false, hitDist: bestD,
      });
      return;
    }

    if (slot.mag <= 0) {
      this.triggerReload();
      return;
    }

    slot.mag -= 1;
    this.fireCooldown = 1 / def.fireRateRps;
    this.muzzleFlashTimer = 0.065;
    const recoilScale = this.skillActiveTimer > 0 && this.rosterId === 'tanvir' ? 0.45 : 1;
    this.recoilPitchOffset = Math.min(0.14, this.recoilPitchOffset + def.recoilPitch * recoilScale);
    this.pitch = Math.min(1.42, this.pitch + def.recoilPitch * 0.45 * recoilScale);
    this.yaw += (Math.random() - 0.5) * def.recoilYaw * 1.6;
    this.audio.playGunshot(def.category, 1.0);
    if (def.category === 'minigun') this.weaponBarrelSpin = 32;

    // Raycast from camera strictly capped at weapon's FIXED max range!
    this._rayOrigin.copy(this.camera.position);
    this.camera.getWorldDirection(this._rayDir);
    const spreadRad = ((this.ads ? def.adsSpreadDeg : def.spreadDeg) * Math.PI) / 180;
    this._rayDir.x += (Math.random() - 0.5) * spreadRad;
    this._rayDir.y += (Math.random() - 0.5) * spreadRad;
    this._rayDir.z += (Math.random() - 0.5) * spreadRad;
    this._rayDir.normalize();

    let hitTargetId: string | undefined;
    let hitDist = def.range;
    let headshot = false;
    const ray = new THREE.Ray(this._rayOrigin, this._rayDir);

    for (const av of this.remoteAvatars.values()) {
      if (!av.alive) continue;
      const ax = av.group.position.x;
      const ay = av.group.position.y;
      const az = av.group.position.z;
      const h = av.stance === 'lay' ? 0.85 : av.stance === 'sit' ? 1.45 : 2.05;
      // Generous combat capsule AABB so shots feel crisp and kill reliably!
      this._hitBox.min.set(ax - 0.72, ay, az - 0.72);
      this._hitBox.max.set(ax + 0.72, ay + h, az + 0.72);
      if (ray.intersectBox(this._hitBox, this._hitPt)) {
        const d = this._hitPt.distanceTo(this._rayOrigin);
        if (d <= def.range && d < hitDist) {
          hitDist = d;
          hitTargetId = av.id;
          headshot = this._hitPt.y > ay + h * 0.70;
        }
      }
    }

    const endX = this._rayOrigin.x + this._rayDir.x * hitDist;
    const endY = this._rayOrigin.y + this._rayDir.y * hitDist;
    const endZ = this._rayOrigin.z + this._rayDir.z * hitDist;
    this.spawnTracer(this._rayOrigin.x, this._rayOrigin.y - 0.08, this._rayOrigin.z, endX, endY, endZ, 0xfef08a);

    if (hitTargetId) {
      this.spawnBloodBurst(endX, endY, endZ, headshot);
    }

    this.cb.onSendShoot({
      weaponId: def.id,
      ox: this._rayOrigin.x, oy: this._rayOrigin.y, oz: this._rayOrigin.z,
      dx: this._rayDir.x, dy: this._rayDir.y, dz: this._rayDir.z,
      targetId: hitTargetId, headshot, hitDist,
    });

    if (this.localEldredaMixer) {
      this.localEldredaCurrent = this.playEldredaClip(this.localEldredaActions, this.localEldredaCurrent, 'gunplay');
    }

    if (slot.mag === 0 && (this.ammoBag[def.ammoType] ?? 0) > 0) {
      this.triggerReload();
    }
  }

  public forceResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private bindEvents(): void {
    const onResize = () => {
      this.forceResize();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const code = e.code;
      this.keys.add(code);
      if (code === 'Digit1') this.selectSlot(0);
      else if (code === 'Digit2') this.selectSlot(1);
      else if (code === 'Digit3') this.selectSlot(2);
      else if (code === 'Digit4') this.selectSlot(3);
      else if (code === 'KeyC') this.toggleCrouch();
      else if (code === 'KeyZ') this.toggleProne();
      else if (code === 'KeyX' || code === 'AltLeft' || code === 'ControlLeft') this.triggerRoll();
      else if (code === 'KeyR') this.triggerReload();
      else if (code === 'KeyE' || code === 'KeyF') this.triggerInteract();
      else if (code === 'KeyH') this.triggerHeal();
      else if (code === 'KeyG') this.triggerSkill();
      else if (code === 'Space') { e.preventDefault(); this.triggerJump(); }
    };
    const onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
    const onMouseMove = (e: MouseEvent) => {
      if (!this.matchActive) return;
      const s = 0.0024 * this.lookSensitivity;
      if (this.pointerLocked) {
        this.yaw -= e.movementX * s;
        this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch - e.movementY * s));
      } else if (this.dragLooking) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.yaw -= dx * s * 1.4;
        this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch - dy * s * 1.4));
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (!this.matchActive) return;
      this.audio.unlock();
      if (e.target === this.renderer.domElement) {
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.dragLooking = true;
        if (!this.pointerLocked && !this.isTouchDevice) {
          try { this.renderer.domElement.requestPointerLock?.(); } catch { /* ignore */ }
        }
      }
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.ads = true;
    };
    const onMouseUp = (e: MouseEvent) => {
      this.dragLooking = false;
      if (e.button === 0) this.mouseDown = false;
      if (e.button === 2) this.ads = false;
    };
    const onContext = (e: MouseEvent) => e.preventDefault();
    const onLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      cancelAnimationFrame(this.rafId);
      window.clearTimeout(this.paceTimerId);
      this.cb.onWebglContextLost?.(true);
    };
    const onContextRestored = () => {
      this.contextLost = false;
      this.cb.onWebglContextLost?.(false);
      this.lastFrame = performance.now();
      if (!this.disposed) this.scheduleNextFrame();
    };
    const onVisibility = () => {
      this.pageHidden = document.hidden;
      if (!this.pageHidden && !this.contextLost && !this.disposed) {
        this.lastFrame = performance.now();
        this.scheduleNextFrame();
      }
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    this.renderer.domElement.addEventListener('contextmenu', onContext);
    this.renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);
    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('visibilitychange', onVisibility);

    this.cleanupEvents = () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      this.renderer.domElement.removeEventListener('contextmenu', onContext);
      this.renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      document.removeEventListener('pointerlockchange', onLockChange);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }
  private cleanupEvents = () => {};

  private scheduleNextFrame(): void {
    if (this.disposed || this.contextLost || this.pageHidden) return;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.paceTimerId);
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (sync) gl.flush();
      const poll = () => {
        if (this.disposed || this.contextLost || this.pageHidden) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (sync && status === gl.UNSIGNALED) {
          this.paceTimerId = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          this.paceTimerId = window.setTimeout(() => {
            if (!this.disposed && !this.contextLost && !this.pageHidden) {
              this.rafId = requestAnimationFrame(this.loop);
            }
          }, 80);
        }
      };
      this.paceTimerId = window.setTimeout(poll, 8);
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private loop = (now: number): void => {
    if (this.disposed || this.contextLost || this.pageHidden) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.clockTime += dt;

    // Animated ocean waves & drifting volumetric + GLB clouds
    this.mats.waterBump.offset.x += dt * 0.036;
    this.mats.waterBump.offset.y += dt * 0.022;
    this.waterMesh.position.y = WATER_LEVEL + Math.sin(this.clockTime * 1.15) * 0.06;
    if (this.clouds.visible) {
      this.clouds.children.forEach((c, i) => {
        c.position.x += dt * (1.8 + (i % 4) * 0.5);
        if (c.position.x > 720) c.position.x = -720;
      });
    }

    // Expanding water ripple rings
    for (let i = this.waterRipples.length - 1; i >= 0; i--) {
      const rp = this.waterRipples[i];
      rp.age += dt;
      if (rp.age >= rp.maxAge) {
        this.scene.remove(rp.mesh);
        rp.mat.dispose();
        this.waterRipples.splice(i, 1);
      } else {
        const k = rp.age / rp.maxAge;
        const sc = 1.0 + k * 3.8;
        rp.mesh.scale.set(sc, sc, 1);
        rp.mat.opacity = 0.72 * (1 - k);
      }
    }

    // Water splash droplets
    for (let i = this.waterSplashParticles.length - 1; i >= 0; i--) {
      const sp = this.waterSplashParticles[i];
      sp.life -= dt;
      sp.vy -= 11.5 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y += sp.vy * dt;
      sp.mesh.position.z += sp.vz * dt;
      if (sp.life <= 0 || sp.mesh.position.y < WATER_LEVEL - 0.15) {
        this.scene.remove(sp.mesh);
        this.waterSplashParticles.splice(i, 1);
      }
    }

    // Animated fire barrels flickering realistically
    for (const f of this.fireClusters) {
      const fl = 0.85 + Math.sin(this.clockTime * 12 + f.phase) * 0.16 + Math.cos(this.clockTime * 23 + f.phase) * 0.08;
      f.outer.scale.set(0.95 + (fl - 0.85) * 0.5, fl * 1.15, 0.95 + (fl - 0.85) * 0.5);
      f.inner.scale.set(0.92 + (fl - 0.85) * 0.4, fl * 1.05, 0.92 + (fl - 0.85) * 0.4);
      f.outer.rotation.y += dt * 2.2;
      f.core.scale.setScalar(0.88 + Math.sin(this.clockTime * 18 + f.phase) * 0.14);
      if (f.light) f.light.intensity = this.graphicsQuality === 'low' ? 0 : f.baseIntensity * fl;
    }

    // Update animated trees
    for (const mx of this.treeMixers) mx.update(dt);

    // Spin loot items gently
    for (const l of this.lootMap.values()) {
      const sp = l.mesh.getObjectByName('spin');
      if (sp) sp.rotation.y += dt * 1.4;
    }

    // Blue zone visuals (hidden in Friendly / Explore modes)
    this.zoneWall.visible = this.matchActive && this.zone.enabled;
    this.zoneTargetRing.visible = this.matchActive && this.zone.enabled;
    if (this.zone.enabled) {
      this.zoneWall.position.set(this.zone.centerX, 56, this.zone.centerZ);
      this.zoneWall.scale.set(Math.max(1, this.zone.currentRadius), 1, Math.max(1, this.zone.currentRadius));
      this.zoneTargetRing.position.set(this.zone.targetCenterX, 6, this.zone.targetCenterZ);
      this.zoneTargetRing.scale.set(Math.max(1, this.zone.targetRadius), 1, Math.max(1, this.zone.targetRadius));
    }

    // Update Tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        tr.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        tr.mat.opacity = tr.life / 0.08;
      }
    }

    // Update Nahiyan's green-glow soccer ball skill projectiles
    if (this.skillCooldown > 0) this.skillCooldown = Math.max(0, this.skillCooldown - dt);
    if (this.skillActiveTimer > 0) this.skillActiveTimer = Math.max(0, this.skillActiveTimer - dt);
    for (let i = this.soccerBalls.length - 1; i >= 0; i--) {
      const sb = this.soccerBalls[i];
      sb.life -= dt;
      sb.vy -= 14.5 * dt;
      sb.group.position.x += sb.vx * dt;
      sb.group.position.y += sb.vy * dt;
      sb.group.position.z += sb.vz * dt;
      sb.group.rotation.x += dt * 14;
      sb.group.rotation.z += dt * 8;
      const gh = surfaceHeightAt(sb.group.position.x, sb.group.position.z) + 0.3;
      if (sb.group.position.y < gh) {
        sb.group.position.y = gh;
        sb.vy = Math.abs(sb.vy) * 0.58;
        sb.vx *= 0.88;
        sb.vz *= 0.88;
      }
      // Check impact against enemies/bots
      let hitTarget: RemoteAvatar | null = null;
      for (const av of this.remoteAvatars.values()) {
        if (!av.alive) continue;
        const d = Math.hypot(
          av.group.position.x - sb.group.position.x,
          av.group.position.z - sb.group.position.z,
        );
        if (d < 2.2 && Math.abs(av.group.position.y + 0.9 - sb.group.position.y) < 2.1) {
          hitTarget = av;
          break;
        }
      }
      if (hitTarget && !sb.hitSent) {
        sb.hitSent = true;
        sb.life = 0;
        this.spawnTracer(this.px, this.py + 1.2, this.pz, sb.group.position.x, sb.group.position.y, sb.group.position.z, 0x22c55e);
        this.spawnBloodBurst(hitTarget.group.position.x, hitTarget.group.position.y + 1.2, hitTarget.group.position.z, false);
        this.cb.onSendShoot({
          weaponId: 'ak47_scoped',
          ox: this.px,
          oy: this.py + 1.4,
          oz: this.pz,
          dx: sb.vx / Math.max(1, Math.hypot(sb.vx, sb.vy, sb.vz)),
          dy: sb.vy / Math.max(1, Math.hypot(sb.vx, sb.vy, sb.vz)),
          dz: sb.vz / Math.max(1, Math.hypot(sb.vx, sb.vy, sb.vz)),
          targetId: hitTarget.id,
          headshot: false,
          hitDist: Math.hypot(hitTarget.group.position.x - this.px, hitTarget.group.position.z - this.pz),
        });
      }
      if (sb.life <= 0) {
        this.scene.remove(sb.group);
        const core = sb.group.children[0] as THREE.Mesh | undefined;
        if (core && core.material instanceof THREE.Material) core.material.dispose();
        this.soccerBalls.splice(i, 1);
      }
    }

    // Update 3D Blood Drop Particles
    for (let i = this.bloodParticles.length - 1; i >= 0; i--) {
      const p = this.bloodParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.bloodParticles.splice(i, 1);
        continue;
      }
      p.vy -= 14.5 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const gy = surfaceHeightAt(p.mesh.position.x, p.mesh.position.z) + 0.05;
      if (p.mesh.position.y < gy) {
        p.mesh.position.y = gy;
        p.vx *= 0.25;
        p.vz *= 0.25;
        p.vy = 0;
      }
    }

    // Fade blood pools after 5 seconds
    for (let i = this.bloodPools.length - 1; i >= 0; i--) {
      const bp = this.bloodPools[i];
      bp.life -= dt;
      if (bp.life <= 0) {
        this.scene.remove(bp.mesh);
        (bp.mesh.material as THREE.Material).dispose();
        this.bloodPools.splice(i, 1);
      } else if (bp.life < 1.2) {
        (bp.mesh.material as THREE.MeshBasicMaterial).opacity = (bp.life / 1.2) * 0.78;
      }
    }

    if (this.matchActive) {
      this.stepLocalPlayer(dt, now);
    } else {
      // Hero 3D Lobby Stage framing Character + Rotating Gun!
      const sy = this.lobbyStage.position.y;
      this.camera.position.set(0.25, sy + 1.85, 73.1);
      this.camera.lookAt(0.18, sy + 1.15, 68);
      this.lobbyCharSlot.rotation.y = Math.sin(this.clockTime * 0.65) * 0.35;
      this.lobbyGunSlot.rotation.y = this.clockTime * 1.1;
      this.lobbyGunSlot.position.y = 1.18 + Math.sin(this.clockTime * 1.8) * 0.05;
      this.lobbyEldredaMixer?.update(dt);
      this.lobbySoldierAnim?.update(dt);
      this.viewmodelPivot.visible = false;
      this.localAvatar.visible = false;
    }

    // Remote Avatars: smooth movement, animations, DEATH FALL & 5-SEC DISAPPEAR!
    const wallNow = Date.now();
    for (const av of this.remoteAvatars.values()) {
      if (!av.alive) {
        if (av.deadAt !== null) {
          const deadSec = Math.max(0, (wallNow - av.deadAt) / 1000);
          if (deadSec >= 5.0) {
            av.group.visible = false;
          } else {
            av.group.visible = true;
            // Dramatic fall-to-ground over first 0.7s
            const fallT = Math.min(1, deadSec / 0.7);
            const ease = 1 - Math.pow(1 - fallT, 3);
            av.bodyPivot.rotation.x = -ease * (Math.PI / 2 - 0.08);
            av.bodyPivot.position.y = ease * 0.14;
            // Smooth sink & shrink disappear between 3.8s and 5.0s
            if (deadSec > 3.8) {
              const fade = 1 - (deadSec - 3.8) / 1.2;
              av.bodyPivot.scale.setScalar(Math.max(0.05, fade));
              av.bodyPivot.position.y = 0.14 - (1 - fade) * 0.45;
            }
          }
        } else {
          av.group.visible = false;
        }
        continue;
      }

      av.group.visible = true;
      av.bodyPivot.scale.setScalar(1);
      const prevX = av.group.position.x;
      const prevZ = av.group.position.z;
      av.group.position.x += (av.targetX - av.group.position.x) * Math.min(1, dt * 10);
      av.group.position.y += (av.targetY - av.group.position.y) * Math.min(1, dt * 10);
      av.group.position.z += (av.targetZ - av.group.position.z) * Math.min(1, dt * 10);
      av.group.rotation.y = av.targetYaw;
      const moveSpd = Math.hypot(av.group.position.x - prevX, av.group.position.z - prevZ) / Math.max(0.001, dt);
      const isMoving = moveSpd > 0.35;
      if (isMoving) {
        av.stepPhase += dt * (moveSpd > 5.2 ? 12 : av.stance === 'sit' ? 7 : av.stance === 'lay' ? 5 : 8);
      }

      if (av.eldredaMixer) {
        // Eldreda GLB uses Mixamo FBX clips (fast_run, gunplay, hit_reaction, reloading); apply clean crouch/prone poses on bodyPivot!
        if (av.stance === 'lay') {
          av.bodyPivot.rotation.x = -Math.PI / 2 + 0.1;
          av.bodyPivot.rotation.z = isMoving ? Math.sin(av.stepPhase) * 0.06 : 0;
          av.bodyPivot.position.y = 0.22 + (isMoving ? Math.abs(Math.sin(av.stepPhase)) * 0.04 : 0);
        } else if (av.stance === 'sit') {
          av.bodyPivot.rotation.x = 0.24;
          av.bodyPivot.rotation.z = isMoving ? Math.sin(av.stepPhase) * 0.04 : 0;
          av.bodyPivot.position.y = -0.44 + (isMoving ? Math.abs(Math.sin(av.stepPhase)) * 0.05 : 0);
        } else {
          av.bodyPivot.rotation.x = 0;
          av.bodyPivot.rotation.z = isMoving ? Math.sin(av.stepPhase) * 0.05 : 0;
          av.bodyPivot.position.y = isMoving ? Math.abs(Math.sin(av.stepPhase)) * 0.09 : 0;
        }
        const clipKey: 'fast_run' | 'gunplay' | 'hit_reaction' | 'reloading' =
          av.anim === 'hit_reaction' ? 'hit_reaction' :
          av.anim === 'reloading' ? 'reloading' :
          isMoving || av.anim === 'fast_run' || av.anim === 'run' || av.anim === 'sprint' ? 'fast_run' : 'gunplay';
        av.eldredaCurrent = this.playEldredaClip(av.eldredaActions, av.eldredaCurrent, clipKey);
        const speedScale = av.stance === 'lay' ? (isMoving ? 0.5 : 0.15) : av.stance === 'sit' ? 0.65 : 1.0;
        av.eldredaMixer.update(dt * speedScale);
      } else if (av.fallbackAnim) {
        // Procedural HumanoidAnimator owns hips Y-drop & prone sleep rotation — zero double rotation on bodyPivot!
        av.bodyPivot.rotation.set(0, 0, isMoving && av.stance === 'stand' ? Math.sin(av.stepPhase) * 0.04 : 0);
        av.bodyPivot.position.set(0, 0, 0);
        const mapped =
          av.stance === 'lay' ? 'sleep' :
          av.stance === 'sit' ? 'sit' :
          av.stance === 'swim' ? 'swim' :
          moveSpd > 5.2 || av.anim === 'fast_run' || av.anim === 'sprint' ? 'sprint' :
          isMoving || av.anim === 'run' ? 'run' : 'idle';
        av.fallbackAnim.setState(mapped);
        av.fallbackAnim.update(dt);
      }
    }

    try {
      this.renderer.render(this.scene, this.camera);
    } catch {
      this.contextLost = true;
      cancelAnimationFrame(this.rafId);
      window.clearTimeout(this.paceTimerId);
      this.cb.onFatalError?.('3D renderer failed during frame render.');
      return;
    }

    if (now - this.lastHudAt > 90) {
      this.lastHudAt = now;
      this.emitHud();
    }

    this.scheduleNextFrame();
  };

  private spawnWaterRipple(x: number, z: number, scale = 1): void {
    if (this.waterRipples.length >= 24) {
      const oldest = this.waterRipples.shift();
      if (oldest) {
        this.scene.remove(oldest.mesh);
        oldest.mat.dispose();
      }
    }
    const mat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.waterRippleGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, WATER_LEVEL + 0.08 + Math.sin(this.clockTime * 1.15) * 0.05, z);
    mesh.scale.setScalar(scale);
    this.scene.add(mesh);
    this.waterRipples.push({ mesh, mat, age: 0, maxAge: 1.05 });
  }

  private spawnWaterSplash(x: number, z: number, intensity = 1, count = 8): void {
    const waveY = WATER_LEVEL + Math.sin(this.clockTime * 1.15) * 0.06;
    for (let i = 0; i < count; i++) {
      if (this.waterSplashParticles.length >= 40) {
        const oldest = this.waterSplashParticles.shift();
        if (oldest) this.scene.remove(oldest.mesh);
      }
      const mesh = new THREE.Mesh(this.waterSplashGeo, this.waterSplashMat);
      const ang = Math.random() * Math.PI * 2;
      const spd = (1.6 + Math.random() * 2.8) * intensity;
      mesh.position.set(x + Math.cos(ang) * 0.25, waveY + 0.14, z + Math.sin(ang) * 0.25);
      mesh.scale.setScalar(0.65 + Math.random() * 0.9 * intensity);
      this.scene.add(mesh);
      this.waterSplashParticles.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: (2.8 + Math.random() * 3.4) * intensity,
        vz: Math.sin(ang) * spd,
        life: 0.42 + Math.random() * 0.36,
      });
    }
  }

  private stepLocalPlayer(dt: number, now: number): void {
    // Allow keyboard yaw turning fallback if user plays on trackpad without pointer lock
    if (this.keys.has('KeyQ')) this.yaw += 1.9 * dt;
    if (this.keys.has('ArrowLeft') && !this.keys.has('KeyA')) this.yaw += 1.8 * dt;
    if (this.keys.has('ArrowRight') && !this.keys.has('KeyD')) this.yaw -= 1.8 * dt;

    if (this.touchLook.dx !== 0 || this.touchLook.dy !== 0) {
      this.yaw -= this.touchLook.dx * 0.005 * this.lookSensitivity;
      this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch - this.touchLook.dy * 0.005 * this.lookSensitivity));
      this.touchLook.dx = 0;
      this.touchLook.dy = 0;
    }

    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.recoilPitchOffset = Math.max(0, this.recoilPitchOffset - dt * 0.25);
    this.batSwingTimer = Math.max(0, this.batSwingTimer - dt);
    this.weaponBarrelSpin = Math.max(0, this.weaponBarrelSpin - dt * 18);

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      this.muzzleFlash.visible = true;
      this.muzzleFlash.rotation.z += dt * 45;
      const sc = 0.85 + Math.random() * 0.55;
      this.muzzleFlash.scale.set(sc, sc, sc * 1.25);
    } else {
      this.muzzleFlash.visible = false;
    }

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        const slot = this.slots[this.activeSlot];
        const def = slot ? WEAPON_BY_ID[slot.weaponId] : null;
        if (slot && def && def.category !== 'bat') {
          const need = def.magSize - slot.mag;
          const avail = this.ammoBag[def.ammoType] ?? 0;
          const take = Math.min(need, avail);
          slot.mag += take;
          this.ammoBag[def.ammoType] = avail - take;
        }
      }
    }

    if (this.healing) {
      this.healTimer -= dt;
      if (this.healTimer <= 0) {
        const hk = this.healing;
        this.healing = null;
        if ((this.heals[hk] ?? 0) > 0) {
          this.heals[hk] -= 1;
          this.hp = Math.min(this.maxHp, this.hp + HEAL_ITEMS[hk].healAmount);
          this.boost = Math.min(100, this.boost + HEAL_ITEMS[hk].boostAmount);
          this.cb.onSendUseHeal(hk);
        }
      }
    }

    let moveF = 0;
    let moveR = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveF += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveF -= 1;
    if (this.keys.has('KeyD')) moveR += 1;
    if (this.keys.has('KeyA')) moveR -= 1;
    if (Math.abs(this.touchMove.y) > 0.08) moveF = -this.touchMove.y;
    if (Math.abs(this.touchMove.x) > 0.08) moveR = this.touchMove.x;
    if (this.activeVehicleId) {
      if (this.touchDrive.gas) moveF = Math.max(moveF, 1);
      if (this.touchDrive.brake) moveF = Math.min(moveF, -1);
      if (this.touchDrive.left) moveR -= 1;
      if (this.touchDrive.right) moveR += 1;
    }

    const joyMag = Math.hypot(this.touchMove.x, this.touchMove.y);
    const moving = Math.hypot(moveF, moveR) > 0.05;
    const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || joyMag > 0.82) && moving && this.stance === 'stand';

    if (this.activeVehicleId) {
      const ventry = this.vehicleMap.get(this.activeVehicleId);
      if (ventry) {
        const spec = VEHICLE_SPECS[ventry.data.kind] ?? VEHICLE_SPECS.suv;
        const onRoad = isOnRoad(ventry.data.x, ventry.data.z, 0.5);
        const surfBiome = biomeAt(ventry.data.x, ventry.data.z);
        const curY = surfaceHeightAt(ventry.data.x, ventry.data.z);
        const inShallowWater = curY < 0.35 && curY > -1.05;
        const surfaceGrip = inShallowWater ? 0.52 : onRoad ? 1.22 : surfBiome === 'snow' || surfBiome === 'desert' ? 0.62 : 0.9;
        const handbrake = this.keys.has('Space') || this.touchDrive.handbrake;

        const fwdX = -Math.sin(this.yaw);
        const fwdZ = -Math.cos(this.yaw);
        const rightX = Math.cos(this.yaw);
        const rightZ = -Math.sin(this.yaw);

        // Current ground slope ahead vs behind for downhill momentum / uphill resistance
        const preF = surfaceHeightAt(ventry.data.x + fwdX * 2.1, ventry.data.z + fwdZ * 2.1);
        const preB = surfaceHeightAt(ventry.data.x - fwdX * 2.1, ventry.data.z - fwdZ * 2.1);
        const curSlopePitch = Math.atan2(preF - preB, 4.2);

        let fSpd = this.carVx * fwdX + this.carVz * fwdZ;
        let latSpd = this.carVx * rightX + this.carVz * rightZ;

        // Downhill assist / uphill gravity pull
        fSpd -= Math.sin(curSlopePitch) * 14.5 * dt;

        if (moveF > 0) {
          fSpd += spec.accel * (onRoad ? 1.12 : inShallowWater ? 0.62 : 0.94) * dt;
        } else if (moveF < 0) {
          fSpd -= (fSpd > 0.8 ? spec.brake : spec.accel * 0.68) * dt;
        } else {
          fSpd *= Math.pow(onRoad ? 0.52 : inShallowWater ? 0.16 : 0.34, dt);
        }

        if (handbrake) {
          fSpd *= Math.pow(0.24, dt);
        }
        if (inShallowWater) {
          fSpd *= Math.pow(0.42, dt);
        }
        const surfaceTopSpeed = inShallowWater ? spec.maxSpeed * 0.45 : onRoad ? spec.maxSpeed : spec.maxSpeed * 0.88;
        fSpd = Math.max(-spec.reverseSpeed, Math.min(surfaceTopSpeed, fSpd));

        // Progressive speed-sensitive steering (responsive at mid cruise, composed at top speed)
        const absSpd = Math.abs(fSpd);
        const speedNorm = Math.min(1, absSpd / 8.5);
        const highSpeedDamp = absSpd > 22 ? Math.max(0.68, 1 - (absSpd - 22) / 36) : 1;
        const steerSign = fSpd >= -0.2 ? 1 : -1;
        const steerRate = spec.turnRate * (handbrake ? 1.48 : 1.0) * speedNorm * highSpeedDamp;
        this.yaw -= moveR * steerRate * dt * steerSign;

        // Lateral tire grip / drift damping
        const gripDamp = handbrake ? 1.35 : spec.grip * surfaceGrip;
        latSpd *= Math.exp(-gripDamp * dt);

        // Recompose world velocity
        const nFwdX = -Math.sin(this.yaw);
        const nFwdZ = -Math.cos(this.yaw);
        const nRightX = Math.cos(this.yaw);
        const nRightZ = -Math.sin(this.yaw);
        this.carVx = nFwdX * fSpd + nRightX * latSpd;
        this.carVz = nFwdZ * fSpd + nRightZ * latSpd;
        this.vehicleSpeed = fSpd;

        // Collision against perimeter boundaries, bridge guardrails, houses, tents, tanks, trees & OTHER VEHICLES
        const nextX = ventry.data.x + this.carVx * dt;
        const nextZ = ventry.data.z + this.carVz * dt;
        const colRes = this.resolveCollisions(nextX, nextZ, spec.hitRadius, true);
        const ny = surfaceHeightAt(colRes.x, colRes.z);

        if (colRes.hit) {
          const vn = this.carVx * colRes.hitNx + this.carVz * colRes.hitNz;
          if (vn < 0) {
            const impact = Math.abs(vn);
            this.carVx -= 1.38 * vn * colRes.hitNx;
            this.carVz -= 1.38 * vn * colRes.hitNz;
            this.carVx *= 0.45;
            this.carVz *= 0.45;
            this.vehicleSpeed *= -0.28;
            if (impact > 4) {
              this.carShake = Math.min(0.65, impact * 0.03);
              this.carSuspVy -= Math.min(2.6, impact * 0.14);
              this.audio.playHurt();
            }
          }
        }

        if (ny > -1.05) {
          if (ny > 0.08) {
            this.lastSafeCarX = colRes.x;
            this.lastSafeCarZ = colRes.z;
          }

          const carInWater = ny < 0.35;
          const waveBob = carInWater ? Math.sin(this.clockTime * 3.1 + colRes.x * 0.2) * 0.08 : 0;

          // Vertical suspension spring-damper for terrain bumps
          const dyTerrain = ny - ventry.data.y;
          if (Math.abs(dyTerrain) > 0.015) {
            this.carSuspVy += Math.max(-2.2, Math.min(2.2, -dyTerrain * 5.2));
          }
          const suspAccel = -this.carSuspY * 92 - this.carSuspVy * 12;
          this.carSuspVy += suspAccel * dt;
          this.carSuspY = Math.max(-0.24, Math.min(0.28, this.carSuspY + this.carSuspVy * dt));

          // Terrain slope pitch & roll alignment + dynamic suspension squat/lean
          const hF = surfaceHeightAt(colRes.x + nFwdX * 2.1, colRes.z + nFwdZ * 2.1);
          const hB = surfaceHeightAt(colRes.x - nFwdX * 2.1, colRes.z - nFwdZ * 2.1);
          const hR = surfaceHeightAt(colRes.x + nRightX * 1.1, colRes.z + nRightZ * 1.1);
          const hL = surfaceHeightAt(colRes.x - nRightX * 1.1, colRes.z - nRightZ * 1.1);
          const slopePitch = Math.atan2(hF - hB, 4.2);
          const slopeRoll = Math.atan2(hL - hR, 2.2);
          const targetPitch = slopePitch + (moveF < 0 && fSpd > 2 ? -0.06 : moveF > 0 ? 0.032 : 0);
          const targetRoll = slopeRoll + moveR * Math.min(1, absSpd / 18) * 0.095;
          this.carPitch += (targetPitch - this.carPitch) * Math.min(1, dt * 8.5);
          this.carRoll += (targetRoll - this.carRoll) * Math.min(1, dt * 8.5);

          const visualY = carInWater ? Math.max(ny, WATER_LEVEL - 0.36) + waveBob : ny;
          ventry.data.x = colRes.x;
          ventry.data.z = colRes.z;
          ventry.data.y = ny;
          ventry.data.yaw = this.yaw;
          ventry.data.speed = this.vehicleSpeed;
          if (ventry.mesh) {
            ventry.mesh.position.set(colRes.x, visualY + this.carSuspY, colRes.z);
            ventry.mesh.rotation.order = 'YXZ';
            ventry.mesh.rotation.set(this.carPitch, this.yaw, this.carRoll);
            ventry.mesh.traverse((o) => {
              if (o.name === 'wheel' || /wheel|tire|tyre|rim/i.test(o.name)) {
                o.rotation.x -= this.vehicleSpeed * dt * 2.3;
              }
            });
          }
          this.px = colRes.x;
          this.py = Math.max(visualY, visualY + this.carSuspY);
          this.pz = colRes.z;

          // Car water wading ripples & spray droplets
          if (carInWater && absSpd > 1.2) {
            this.waterRippleAccum += dt * (2.5 + Math.min(6, absSpd * 0.35));
            if (this.waterRippleAccum >= 1) {
              this.waterRippleAccum = 0;
              this.spawnWaterRipple(colRes.x, colRes.z, 1.8);
              this.spawnWaterSplash(colRes.x + nFwdX * 1.1, colRes.z + nFwdZ * 1.1, Math.min(1.4, absSpd / 12), 5);
            }
          }

          // Instant Roadkill on hitting enemy/bot while moving
          const curSpd = Math.hypot(this.carVx, this.carVz);
          if (curSpd >= 3.6) {
            for (const av of this.remoteAvatars.values()) {
              if (!av.alive) continue;
              const d = Math.hypot(av.group.position.x - colRes.x, av.group.position.z - colRes.z);
              if (d <= spec.hitRadius + 0.65) {
                av.alive = false;
                av.deadAt = Date.now();
                this.spawnBloodBurst(av.group.position.x, av.group.position.y + 1.0, av.group.position.z, true);
                this.spawnBloodPool(av.group.position.x, av.group.position.z);
                this.hitmarkerTimer = 0.5;
                this.hitmarkerHeadshot = true;
                this.hitmarkerKill = true;
                this.carShake = 0.45;
                this.carSuspVy -= 1.8;
                this.audio.playHitmarker(true, true);
                this.cb.onSendVehicleRoadkill(this.activeVehicleId, av.id, curSpd);
              }
            }
          }

          this.cb.onSendVehicleUpdate(this.activeVehicleId, colRes.x, ny, colRes.z, this.yaw, this.vehicleSpeed);
        } else {
          // Hydro-lock dry-shore recovery: bounce and nudge gently back toward last safe shore
          const toSafeX = this.lastSafeCarX - ventry.data.x;
          const toSafeZ = this.lastSafeCarZ - ventry.data.z;
          const safeDist = Math.max(0.01, Math.hypot(toSafeX, toSafeZ));
          ventry.data.x += (toSafeX / safeDist) * Math.min(safeDist, 0.95);
          ventry.data.z += (toSafeZ / safeDist) * Math.min(safeDist, 0.95);
          ventry.data.y = Math.max(-0.55, surfaceHeightAt(ventry.data.x, ventry.data.z));
          if (ventry.mesh) ventry.mesh.position.set(ventry.data.x, ventry.data.y, ventry.data.z);
          this.px = ventry.data.x;
          this.py = ventry.data.y;
          this.pz = ventry.data.z;
          this.carVx *= -0.25;
          this.carVz *= -0.25;
          this.vehicleSpeed *= -0.25;
          this.carShake = 0.28;
          this.spawnWaterSplash(ventry.data.x, ventry.data.z, 1.15, 7);
          this.spawnWaterRipple(ventry.data.x, ventry.data.z, 2.0);
          this.cb.onSendVehicleUpdate(this.activeVehicleId, ventry.data.x, ventry.data.y, ventry.data.z, this.yaw, this.vehicleSpeed);
        }
      }
      this.carShake = Math.max(0, this.carShake - dt * 1.4);
      this.animState = 'drive';
    } else {
      const activeDef = WEAPON_BY_ID[this.slots[this.activeSlot]?.weaponId ?? 'm416'];
      let speed = sprinting ? 10.2 : this.stance === 'sit' ? 4.4 : this.stance === 'lay' ? 2.2 : 6.9;
      speed *= activeDef?.moveSpeedMult ?? 1;
      speed *= AURA_ROSTER_BY_ID[this.rosterId].speedBonus;
      if (this.skillActiveTimer > 0 && (this.rosterId === 'jasper' || this.rosterId === 'choan')) speed *= 1.18;
      if (this.ads) speed *= 0.68;

      let vx = 0;
      let vz = 0;
      if (this.rollTimer > 0) {
        this.rollTimer -= dt;
        vx = this.rollDirX * 11.6;
        vz = this.rollDirZ * 11.6;
        if (this.rollTimer <= 0) this.stance = 'stand';
      } else if (moving) {
        this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        const len = Math.max(1, Math.hypot(moveF, moveR));
        const airScale = this.grounded ? 1.0 : 0.84;
        vx = ((this._fwd.x * moveF + this._right.x * moveR) / len) * speed * airScale;
        vz = ((this._fwd.z * moveF + this._right.z * moveR) / len) * speed * airScale;
      }

      const preGroundY = surfaceHeightAt(this.px, this.pz);
      const inWater = groundHeightAt(this.px, this.pz) < WATER_LEVEL - 0.12 && preGroundY < WATER_LEVEL + 0.22;

      if (inWater) {
        // Real water drag & buoyant swim propulsion
        const swimTargetSpeed = sprinting ? 5.9 : 4.2;
        let tvx = 0;
        let tvz = 0;
        if (moving) {
          this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
          this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
          const len = Math.max(1, Math.hypot(moveF, moveR));
          tvx = ((this._fwd.x * moveF + this._right.x * moveR) / len) * swimTargetSpeed;
          tvz = ((this._fwd.z * moveF + this._right.z * moveR) / len) * swimTargetSpeed;
        }
        const dragRate = moving ? 4.4 : 3.2;
        this.swimVx += (tvx - this.swimVx) * Math.min(1, dt * dragRate);
        this.swimVz += (tvz - this.swimVz) * Math.min(1, dt * dragRate);
        vx = this.swimVx;
        vz = this.swimVz;
      } else {
        this.swimVx *= Math.exp(-8 * dt);
        this.swimVz *= Math.exp(-8 * dt);
      }

      const resolved = this.resolveCollisions(this.px + vx * dt, this.pz + vz * dt, 0.58);
      this.px = resolved.x;
      this.pz = resolved.z;

      const groundY = surfaceHeightAt(this.px, this.pz);
      const nowInWater = groundHeightAt(this.px, this.pz) < WATER_LEVEL - 0.12 && groundY < WATER_LEVEL + 0.22;
      if (this.coyoteTimer > 0) this.coyoteTimer -= dt;
      if (this.jumpBufferTimer > 0) this.jumpBufferTimer -= dt;
      this.landDip *= Math.exp(-11 * dt);

      if (nowInWater) {
        const waveY = WATER_LEVEL + Math.sin(this.clockTime * 1.6 + this.px * 0.25) * 0.08;
        const floatY = Math.max(waveY - 0.52, groundY);
        if (!this.wasInWater) {
          this.spawnWaterSplash(this.px, this.pz, Math.min(1.4, Math.max(0.65, Math.abs(this.vy) / 8)), 10);
          this.spawnWaterRipple(this.px, this.pz, 1.45);
          this.audio.playLand(0.45);
        }
        // Buoyancy spring to keep player gently bobbing at wave height
        const buoyForce = (floatY - this.py) * 18.0 - this.vy * 5.6;
        this.vy += buoyForce * dt;
        this.py = Math.max(groundY, this.py + this.vy * dt);
        this.grounded = true;
        this.peakFallVy = 0;
        this.stance = 'swim';

        const swimSpd = Math.hypot(this.swimVx, this.swimVz);
        this.waterRippleAccum += dt * (swimSpd > 0.45 ? 2.4 + swimSpd * 0.22 : 0.75);
        if (this.waterRippleAccum >= 1) {
          this.waterRippleAccum = 0;
          this.spawnWaterRipple(this.px, this.pz, swimSpd > 0.45 ? 1.1 : 0.8);
          if (swimSpd > 0.9) this.spawnWaterSplash(this.px, this.pz, 0.52, 3);
        }

        // Allow jumping up onto shallow shoreline
        if (this.jumpBufferTimer > 0 && groundY > WATER_LEVEL - 0.95) {
          this.vy = 7.4;
          this.grounded = false;
          this.jumpBufferTimer = 0;
          this.stance = 'jump';
          this.spawnWaterSplash(this.px, this.pz, 0.85, 6);
        }
      } else {
        this.vy -= 21.0 * dt;
        if (this.vy < this.peakFallVy) this.peakFallVy = this.vy;
        this.py += this.vy * dt;
        if (this.py <= groundY) {
          this.py = groundY;
          if (!this.grounded) {
            const impact = Math.abs(this.peakFallVy);
            if (impact > 4.2) {
              this.landDip = Math.min(0.28, impact * 0.022);
              this.audio.playLand(Math.min(1, impact / 12));
            }
            if (this.stance === 'jump') this.stance = 'stand';
          }
          this.vy = 0;
          this.peakFallVy = 0;
          this.grounded = true;
          this.coyoteTimer = 0.12;
          if (this.jumpBufferTimer > 0) {
            this.vy = 8.1;
            this.grounded = false;
            this.coyoteTimer = 0;
            this.jumpBufferTimer = 0;
            this.stance = 'jump';
          }
        } else if (this.grounded) {
          // Just stepped off a ledge -> allow brief coyote jump
          this.grounded = false;
          this.coyoteTimer = 0.12;
        }
        if (this.wasInWater && this.stance === 'swim') {
          this.stance = 'stand';
        }
      }
      this.wasInWater = nowInWater;

      if (moving && this.grounded && !nowInWater) {
        this.stepAccum += dt * (sprinting ? 2.75 : 1.85);
        this.bobPhase += dt * (sprinting ? 14.5 : 9.2);
        if (this.stepAccum >= 1) {
          this.stepAccum = 0;
          this.audio.playFootstep(false);
        }
      } else {
        this.bobPhase += dt * 1.9;
      }

      this.animState =
        this.rollTimer > 0 ? 'roll' :
        inWater ? 'swim' :
        this.reloading ? 'reloading' :
        this.mouseDown ? 'gunplay' :
        this.stance === 'lay' ? 'lay' :
        this.stance === 'sit' ? 'sit' :
        sprinting ? 'fast_run' :
        moving ? 'run' : 'gun_hold';
    }

    if (this.mouseDown && !this.activeVehicleId && this.fireCooldown <= 0) {
      this.fireActiveWeapon();
    }

    this.localAvatar.position.set(this.px, this.py, this.pz);
    this.localAvatar.rotation.y = this.yaw;
    // Strictly First-Person Perspective (never show local avatar over camera)
    this.localAvatar.visible = false;

    const eyeH = EYE_HEIGHT[this.stance];
    const targetFov = this.ads && !this.activeVehicleId ? 48 : sprinting ? 79 : 72;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 12);
    this.camera.updateProjectionMatrix();

    if (this.spawnAnimTimer > 0 && !this.activeVehicleId) {
      this.spawnAnimTimer = Math.max(0, this.spawnAnimTimer - dt);
      const t = 1 - this.spawnAnimTimer / this.spawnAnimDuration;
      const ease = 1 - Math.pow(1 - t, 3);
      const eyeY = this.py + eyeH;
      const startBack = 14.0;
      const startUp = 10.5;
      const curBack = startBack * (1 - ease);
      const curUp = startUp * (1 - ease);
      const swirl = Math.sin((1 - ease) * Math.PI) * 3.8;
      this.camera.position.set(
        this.px + Math.sin(this.yaw) * curBack + Math.cos(this.yaw) * swirl,
        eyeY + curUp,
        this.pz + Math.cos(this.yaw) * curBack - Math.sin(this.yaw) * swirl,
      );
      this._camTarget.set(
        this.px - Math.sin(this.yaw) * (ease * 6.0),
        this.py + 1.2 + ease * (eyeH - 1.2),
        this.pz - Math.cos(this.yaw) * (ease * 6.0),
      );
      this.camera.lookAt(this._camTarget);
      this.viewmodelPivot.visible = t > 0.88;
    } else if (this.activeVehicleId) {
      const ventry = this.vehicleMap.get(this.activeVehicleId);
      const spec = ventry ? (VEHICLE_SPECS[ventry.data.kind] ?? VEHICLE_SPECS.suv) : VEHICLE_SPECS.suv;
      const dist = spec.camDist;
      const sx = (Math.random() - 0.5) * this.carShake;
      const sy = (Math.random() - 0.5) * this.carShake;
      this.camera.position.set(
        this.px + Math.sin(this.yaw) * dist + sx,
        Math.max(surfaceHeightAt(this.px + Math.sin(this.yaw) * dist, this.pz + Math.cos(this.yaw) * dist) + 1.1, this.py + spec.camHeight + sy),
        this.pz + Math.cos(this.yaw) * dist,
      );
      this._camTarget.set(this.px, this.py + 1.65, this.pz);
      this.camera.lookAt(this._camTarget);
      this.viewmodelPivot.visible = false;
    } else {
      // Crisp First-Person running animation (figure-8 head bob + landing dip + weapon sprint cant!)
      const bobAmp = moving && this.grounded ? (sprinting ? 0.082 : 0.044) : 0.012;
      const bobY = Math.sin(this.bobPhase) * bobAmp - this.landDip;
      const bobX = moving && this.grounded ? Math.cos(this.bobPhase * 0.5) * (sprinting ? 0.036 : 0.016) : 0;
      const airLift = !this.grounded ? Math.max(-0.08, Math.min(0.08, -this.vy * 0.012)) : 0;

      this.camera.position.set(this.px + bobX * Math.cos(this.yaw), this.py + eyeH + bobY, this.pz - bobX * Math.sin(this.yaw));
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch - this.landDip * 0.14;
      this.camera.rotation.z = this.rollTimer > 0
        ? Math.sin(this.rollTimer * 11) * 0.42
        : moving && this.grounded ? Math.cos(this.bobPhase * 0.5) * (sprinting ? 0.018 : 0.006) : 0;

      this.viewmodelPivot.visible = true;
      const aimX = this.ads ? 0.0 : sprinting ? 0.21 : 0.25;
      const aimY = this.ads ? -0.17 : sprinting ? -0.275 : -0.24;
      const aimZ = this.ads ? -0.34 : sprinting ? -0.41 : -0.44;
      const recoilZ = this.recoilPitchOffset * 0.75;
      const reloadDrop = this.reloading ? Math.sin((1 - this.reloadTimer / this.reloadDuration) * Math.PI) * -0.22 : 0;
      const swingRot = this.batSwingTimer > 0 ? Math.sin((this.batSwingTimer / 0.28) * Math.PI) * 1.45 : 0;
      const swayX = Math.cos(this.bobPhase * 0.5) * (sprinting ? 0.028 : 0.009);
      const swayY = Math.abs(Math.sin(this.bobPhase * 0.5)) * (sprinting ? 0.032 : 0.012);
      this.viewmodelPivot.position.lerp(
        this._camTarget.set(aimX + swayX, aimY + bobY * 0.4 + swayY + airLift + reloadDrop, aimZ + recoilZ),
        Math.min(1, dt * 16),
      );
      const sprintPitch = sprinting && !this.ads && !this.mouseDown ? -0.18 : 0;
      const sprintYaw = sprinting && !this.ads && !this.mouseDown ? 0.28 : 0;
      const sprintRoll = sprinting && !this.ads && !this.mouseDown ? 0.14 : 0;
      this.viewmodelPivot.rotation.set(
        this.recoilPitchOffset * 1.1 + (this.reloading ? -0.45 : 0) + sprintPitch + airLift * 0.5,
        -swingRot + sprintYaw,
        swingRot * 0.35 + sprintRoll,
      );
      const rotary = this.viewmodelWeapon.getObjectByName('rotaryBarrels');
      if (rotary && this.weaponBarrelSpin > 0) rotary.rotation.z += this.weaponBarrelSpin * dt;
    }

    if (now - this.lastSendStateAt > 66) {
      this.lastSendStateAt = now;
      this.cb.onSendPlayerState({
        x: this.px, y: this.py, z: this.pz, yaw: this.yaw, pitch: this.pitch,
        vx: 0, vz: 0, stance: this.stance, anim: this.animState,
        weaponId: this.slots[this.activeSlot]?.weaponId ?? 'm416',
        firing: this.mouseDown, reloading: this.reloading, boost: this.boost,
        vestLv: this.vestLv, vestDur: this.vestDur, helmetLv: this.helmetLv, helmetDur: this.helmetDur,
        vehicleId: this.activeVehicleId, character: this.lobbyCharChoice,
      });
    }
  }

  private emitHud(): void {
    let prompt: BrHudSnapshot['nearbyPrompt'] = null;
    if (this.activeVehicleId) {
      prompt = { key: 'F', label: 'Exit Vehicle' };
    } else {
      const nv = this.findNearestVehicle(6.2);
      if (nv) {
        const label = VEHICLE_SPECS[nv.data.kind]?.label ?? nv.data.kind.toUpperCase();
        prompt = { key: 'F', label: `Drive ${label}`, detail: `HP ${nv.data.hp}` };
      } else {
        const nl = this.findNearestLoot(5.4);
        if (nl) {
          const l = nl.data;
          const label =
            l.kind === 'weapon' ? (WEAPON_BY_ID[l.itemId]?.name ?? l.itemId) :
            l.kind === 'ammo' ? `${l.itemId} x${l.qty}` :
            l.kind === 'vest' ? `Lv.${l.level} Vest` :
            l.kind === 'helmet' ? `Lv.${l.level} Helmet` :
            HEAL_ITEMS[l.itemId as HealDef['id']]?.name ?? 'Med';
          prompt = { key: 'E', label: `Pick up ${label}` };
        }
      }
    }

    const activeSlotObj = this.slots[this.activeSlot];
    const activeWeapon = activeSlotObj ? WEAPON_BY_ID[activeSlotObj.weaponId] : null;
    const distFromZone = Math.hypot(this.px - this.zone.centerX, this.pz - this.zone.centerZ);
    const outsideZone = this.zone.enabled && distFromZone > this.zone.currentRadius;
    const distToSafe = Math.max(0, Math.round(Math.hypot(this.px - this.zone.targetCenterX, this.pz - this.zone.targetCenterZ) - this.zone.targetRadius));
    const vEntry = this.activeVehicleId ? this.vehicleMap.get(this.activeVehicleId) : null;

    this.cb.onHudUpdate({
      aliveCount: this.aliveCount,
      totalCombatants: this.totalCombatants,
      mode: this.mode,
      graphicsQuality: this.graphicsQuality,
      kills: this.kills,
      damageDealt: this.damageDealt,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      boost: Math.round(this.boost),
      vestLv: this.vestLv,
      vestDur: Math.round(this.vestDur),
      vestMaxDur: this.vestLv === 0 ? 0 : VEST_ARMORS[this.vestLv].maxDurability,
      helmetLv: this.helmetLv,
      helmetDur: Math.round(this.helmetDur),
      helmetMaxDur: this.helmetLv === 0 ? 0 : HELMET_ARMORS[this.helmetLv].maxDurability,
      activeSlot: this.activeSlot,
      slots: this.slots.map((s) => (s ? { ...s } : null)),
      activeWeaponRange: activeWeapon?.range ?? 0,
      ammoBag: { ...this.ammoBag },
      heals: { ...this.heals },
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - this.reloadTimer / Math.max(0.1, this.reloadDuration) : 0,
      healing: this.healing,
      healProgress: this.healing ? 1 - this.healTimer / Math.max(0.1, this.healDuration) : 0,
      stance: this.stance,
      animState: this.animState,
      cameraMode: this.cameraMode,
      ads: this.ads,
      inVehicle: Boolean(this.activeVehicleId),
      vehicleKind: vEntry?.data.kind ?? null,
      vehicleSpeedKmh: Math.round(Math.abs(this.vehicleSpeed) * 3.6),
      inWater: this.stance === 'swim',
      zone: { ...this.zone },
      outsideZone,
      distToSafe,
      playerX: this.px,
      playerY: this.py,
      playerZ: this.pz,
      playerYaw: this.yaw,
      killFeed: [...this.killFeed],
      nearbyPrompt: prompt,
      damageFlash: this.damageFlash,
      hitmarkerTimer: this.hitmarkerTimer,
      hitmarkerHeadshot: this.hitmarkerHeadshot,
      hitmarkerKill: this.hitmarkerKill,
      hurtBy: this.hurtBy,
      pointerLocked: this.pointerLocked,
      assetsProgress: this.assetsProgress,
      assetsLabel: this.assetsLabel,
      assetsReady: this.assetsReady,
      minimapPlayers: Array.from(this.remoteAvatars.values()).filter((a) => a.alive).map((a) => ({
        x: a.group.position.x,
        z: a.group.position.z,
        isBot: a.id.startsWith('bot_'),
      })),
      minimapVehicles: Array.from(this.vehicleMap.values())
        .filter((v) => Boolean(v.mesh))
        .map((v) => ({ x: v.data.x, z: v.data.z })),
      minimapLootCount: this.lootMap.size,
      muted: this.audio.isMuted(),
      rosterId: this.rosterId,
      skillName: AURA_ROSTER_BY_ID[this.rosterId].skill.name,
      skillShortLabel: AURA_ROSTER_BY_ID[this.rosterId].skill.shortLabel,
      skillCooldown: this.skillCooldown,
      skillCooldownMax: AURA_ROSTER_BY_ID[this.rosterId].skill.cooldownSec,
      skillActiveTimer: this.skillActiveTimer,
      skillAccentHex: AURA_ROSTER_BY_ID[this.rosterId].skill.accentHex,
      spawnAnimating: this.spawnAnimTimer > 0,
      spawnProgress: this.spawnAnimTimer > 0 ? Math.max(0, Math.min(1, 1 - this.spawnAnimTimer / this.spawnAnimDuration)) : 1,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.loopRunning = false;
    this.matchActive = false;
    this.streamAbortCtrl?.abort();
    this.streamAbortCtrl = null;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.paceTimerId);
    this.cleanupEvents();
    this.audio.dispose();
    this.localFallbackAnim.dispose();
    this.lobbySoldierAnim?.dispose();
    for (const r of this.remoteAvatars.values()) r.fallbackAnim?.dispose();
    this.remoteAvatars.clear();
    for (const bp of this.bloodPools) {
      this.scene.remove(bp.mesh);
      (bp.mesh.material as THREE.Material).dispose();
    }
    this.bloodPools = [];
    for (const tr of this.tracers) {
      this.scene.remove(tr.line);
      tr.line.geometry.dispose();
      tr.mat.dispose();
    }
    this.tracers = [];
    for (const p of this.bloodParticles) this.scene.remove(p.mesh);
    this.bloodParticles = [];
    this.fireClusters = [];
    this.treeMixers = [];
    this.realTreeMeshes = [];
    this.oakTreeMeshes = [];
    this.lowPolyTreeMeshes = [];
    this.lowPolyAltTreeMeshes = [];
    this.grassLowPolyMesh = null;
    this.houseMeshById.clear();
    for (const sb of this.soccerBalls) {
      this.scene.remove(sb.group);
      const core = sb.group.children[0] as THREE.Mesh | undefined;
      if (core && core.material instanceof THREE.Material) core.material.dispose();
    }
    this.soccerBalls = [];
    this.soccerGeo.dispose();
    this.soccerHaloGeo.dispose();
    this.soccerGlowMat.dispose();
    this.soccerTex?.dispose();
    this.bloodGeo.dispose();
    this.bloodMat.dispose();
    this.poolGeo.dispose();
    for (const rp of this.waterRipples) {
      this.scene.remove(rp.mesh);
      rp.mat.dispose();
    }
    this.waterRipples = [];
    for (const sp of this.waterSplashParticles) this.scene.remove(sp.mesh);
    this.waterSplashParticles = [];
    this.waterRippleGeo.dispose();
    this.waterSplashGeo.dispose();
    this.waterSplashMat.dispose();
    // Dispose scene geometries & materials to prevent RAM leaks when returning to Lobby
    this.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry && typeof m.geometry.dispose === 'function') m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        if (mat && typeof mat.dispose === 'function') mat.dispose();
      }
    });
    releaseCachedGameAssets(this.assets);
    this.assets = null;
    this.mats.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}

export { AMMO_TYPES };
