import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BUILD_UPGRADE_COST,
  DIFFICULTY_PRESETS,
  DOCUMENTS,
  ITEMS,
  LANDMARKS,
} from './catalog';
import { SurvivalAudio } from './audio';
import {
  createHumanoidAnimator,
  loadCharacterGlbFromFile,
  type HumanoidAnimator,
} from './characterAnim';
import {
  createAnimalModel,
  createCompanionModel,
  createCrashSiteModel,
  createEnemyModel,
  createHiddenCampModel,
  createPickupModel,
  createPlayerModel,
  createRadioTowerModel,
  createSeaCaveModel,
  createStructureModel,
  createVillageCabinModel,
  type CharacterRig,
} from './models';
import {
  addItemToInventory,
  canCraft,
  checkEndings,
  clamp,
  computeEnemyAlert,
  consumeItem,
  countItem,
  craftItem,
  createInitialInventory,
  createInitialVitals,
  deserializeSave,
  equipItem,
  evaluateMissions,
  moveInventorySlot,
  nextWeatherType,
  removeItemFromInventory,
  serializeSave,
  stepVitals,
  unequipItem,
} from './survival';
import {
  biomeAt,
  getZoneAt,
  groundHeightAt,
  hash2D,
  riverCenterX,
  TERRAIN_SIZE,
  terrainSlopeAt,
  WATER_LEVEL,
  WORLD_RADIUS,
} from './terrain';
import { createMaterialLibrary, type MaterialLibrary } from './textures';
import type {
  AnimalSpecies,
  BuildPieceType,
  CameraMode,
  CharacterAnimState,
  CompanionMode,
  CustomMarker,
  Difficulty,
  EndingType,
  EnemyArchetype,
  EquipSlot,
  GamePhase,
  HudSnapshot,
  InteractionPrompt,
  InventorySlot,
  MinimapEntity,
  PickupToast,
  PlacedStructure,
  SaveData,
  Vitals,
  WeatherSetting,
  WeatherType,
} from './types';

const SAVE_KEY = 'wild_survival_save_v1';

// Pre-allocated scratch helpers (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _skyDay = new THREE.Color(0x5b95c2);
const _skyDusk = new THREE.Color(0xd98a5b);
const _skyNight = new THREE.Color(0x0f1a26);
const _skyStorm = new THREE.Color(0x3a4952);
const _skyFog = new THREE.Color(0x5b95c2);
const _skyTop = new THREE.Color(0x285a8c);

interface PickupEntity {
  id: string;
  itemId: string;
  qty: number;
  kind: string;
  docId?: string;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  respawnTimer: number;
}

interface TreeNode {
  x: number;
  y: number;
  z: number;
  scale: number;
  hp: number;
  maxHp: number;
  chopped: boolean;
  index: number;
}

interface RockNode {
  x: number;
  y: number;
  z: number;
  scale: number;
  hp: number;
  maxHp: number;
  mined: boolean;
  index: number;
}

interface AnimalEntity {
  id: string;
  species: AnimalSpecies;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeZ: number;
  yaw: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  state: 'idle' | 'wander' | 'flee' | 'chase' | 'dead';
  timer: number;
  phase: number;
  respawnTimer: number;
  hitFlash: number;
  koTimer: number;
}

interface EnemyEntity {
  id: string;
  archetype: EnemyArchetype;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeZ: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: 'patrol' | 'alert' | 'windup' | 'attack' | 'recover' | 'dead';
  stateTimer: number;
  phase: number;
  hitFlash: number;
  koTimer: number;
  respawnTimer: number;
  hasToken: boolean;
}

interface ProjectileEntity {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

interface CloudCluster {
  group: THREE.Group;
  speed: number;
  baseY: number;
}

export class WildSurvivalWorld {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private mats: MaterialLibrary;
  private audio = new SurvivalAudio();
  private isSoftwareGl: boolean;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private skyDome!: THREE.Mesh;
  private skyUniforms!: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uDayFactor: { value: number };
  };
  private clouds: CloudCluster[] = [];
  private grassUniforms = { uTime: { value: 0 }, uWindStrength: { value: 1.0 } };
  private waterUniforms = { uTime: { value: 0 } };

  private sunDisc: THREE.Mesh;
  private moonDisc: THREE.Mesh;
  private stars: THREE.Points;
  private waterMesh: THREE.Mesh;
  private waterMat: THREE.MeshPhysicalMaterial;
  private waterfallSplash!: THREE.Mesh;
  private rainLines: THREE.LineSegments;
  private rainGeo: THREE.BufferGeometry;

  private playerRig: CharacterRig;
  private playerAnimator: HumanoidAnimator;
  private customPlayerScene: THREE.Group | null = null;
  private customPlayerModelName: string | null = null;

  private companionRig: CharacterRig;
  private companionAnimator: HumanoidAnimator;
  private customCompanionScene: THREE.Group | null = null;
  private customCompanionModelName: string | null = null;

  private buildGhost: THREE.Group | null = null;
  private buildGhostType: BuildPieceType | null = null;
  private buildGhostValid = true;
  private structureMeshes = new Map<string, THREE.Group>();
  private treeTrunks!: THREE.InstancedMesh;
  private treeBoughs!: THREE.InstancedMesh;
  private treeCanopy1!: THREE.InstancedMesh;
  private treeCanopy2!: THREE.InstancedMesh;
  private treeCanopy3!: THREE.InstancedMesh;
  private rockInstanced!: THREE.InstancedMesh;
  private grassInstanced!: THREE.InstancedMesh;
  private flowerInstanced!: THREE.InstancedMesh;
  private bushInstanced!: THREE.InstancedMesh;

  private radioBeaconMesh!: THREE.Mesh;
  private radioBeaconLight!: THREE.PointLight;
  private caveMonolith!: THREE.Mesh;
  private caveLight!: THREE.PointLight;
  private spawnCampfireFlame!: THREE.Mesh;

  private trees: TreeNode[] = [];
  private rocks: RockNode[] = [];
  private pickups: PickupEntity[] = [];
  private animals: AnimalEntity[] = [];
  private enemies: EnemyEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private particleMesh!: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Game state
  private phase: GamePhase = 'title';
  private modalPaused = false;
  private ending: EndingType = null;
  private endingSummary = '';
  private difficulty: Difficulty = 'survivor';
  private weatherSetting: WeatherSetting = 'auto';
  private weather: WeatherType = 'sunny';
  private weatherTimer = 95;
  private lightningTimer = 14;
  private lightningFlash = 0;
  private day = 1;
  private timeOfDay = 9.2;
  private vitals: Vitals = createInitialVitals();
  private inventory: (InventorySlot | null)[] = createInitialInventory();
  private equipment: Record<EquipSlot, string | null> = {
    tool: null,
    weapon: null,
    clothing: null,
    pack: null,
  };
  private hotbarIndex = 0;
  private buildMode: BuildPieceType | null = null;
  private buildRotation = 0;
  private buildValid = true;
  private structures: PlacedStructure[] = [];
  private documentsFound = new Set<string>();
  private landmarksFound = new Set<string>(['crash_site']);
  private customMarkers: CustomMarker[] = [];
  private nextMarkerId = 1;

  // Companion ("Maya") state
  private companionName = 'Maya';
  private companionMode: CompanionMode = 'follow';
  private companionX = 2.4;
  private companionY = 0;
  private companionZ = 54.4;
  private companionYaw = 0;
  private companionSitting = false;
  private companionGathering = false;
  private companionTargetPickupId: string | null = null;
  private companionCollectTimer = 0;
  private companionWalkCycle = 0;
  private companionIdleAtFireTimer = 0;
  private companionItemsGathered = 0;
  private companionLastLine =
    "I grabbed what I could from the cabin. Let's gather timber and check the ridge tower together.";

  private missionsProgress: Record<string, number> = {
    m_gather_supplies: 0,
    m_build_shelter: 0,
    m_find_village: 0,
    m_craft_relay: 0,
    s_documents: 0,
    s_hunt: 0,
    s_monolith: 0,
  };
  private missionsCompleted: string[] = [];
  private activeMissionId = 'm_gather_supplies';
  private kills = 0;
  private harvests = 0;
  private playTimeSec = 0;
  private radioFixed = false;
  private relicActivated = false;
  private toasts: PickupToast[] = [];
  private nextToastId = 1;
  private saveStatusText = '';

  // Player physics & camera
  private playerX = 0;
  private playerY = 0;
  private playerZ = 56;
  private playerYaw = 0;
  private playerVy = 0;
  private cameraYaw = 0;
  private cameraPitch = 0.28;
  private cameraZoom = 6.8;
  private cameraMode: CameraMode = 'third';
  private lookSensitivity = 1.0;
  private onGround = true;
  private prevOnGround = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private inWater = false;
  private isClimbing = false;
  private isSitting = false;
  private isSleeping = false;
  private sleepTimer = 0;
  private collectTimer = 0;
  private landTimer = 0;
  private nearCampfire = false;
  private nearShelter = false;
  private stepSoundDist = 0;
  private swingTimer = 0;
  private swingCooldown = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private damageFlash = 0;
  private hurtBy = '';
  private titleOrbitAngle = 0;
  private pointerLocked = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private playerAnimState: CharacterAnimState = 'idle';

  // Input & Mobile controls
  private keys = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveZ = 0;
  private virtualSprint = false;
  private touchControlsEnabled: boolean;

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private hudEmitAccum = 0;
  private currentPrompt: InteractionPrompt | null = null;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.touchControlsEnabled =
      typeof window !== 'undefined' &&
      (('ontouchstart' in window) || navigator.maxTouchPoints > 0 || window.innerWidth < 768);

    // Detect software WebGL strictly for rendering cost/pacing
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = _skyDay.clone();
    this.scene.fog = new THREE.FogExp2(0x6da1c7, 0.0036);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.25, 440);

    this.mats = createMaterialLibrary(this.renderer);

    // Outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x9ac7ea, 0x3b3828, 0.62);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffdfb0, 1.9);
    this.sunLight.position.set(45, 78, 36);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    const d = 54;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x8fb4d8, 0.45);
    this.rimLight.position.set(-55, 34, -48);
    this.scene.add(this.rimLight);

    // Sky dome, clouds, sun, moon, stars
    this.buildSkyAndClouds();

    this.sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(8.5, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff3c8, fog: false }),
    );
    this.moonDisc = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xd8e4f0, fog: false }),
    );
    this.scene.add(this.sunDisc, this.moonDisc);

    const starPos = new Float32Array(300 * 3);
    for (let i = 0; i < 300; i++) {
      const theta = hash2D(i, 1.3) * Math.PI * 2;
      const phi = 0.15 + hash2D(i, 7.1) * 1.15;
      const rad = 295;
      starPos[i * 3] = Math.cos(theta) * Math.cos(phi) * rad;
      starPos[i * 3 + 1] = Math.sin(phi) * rad;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * rad;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xf4f1e8, size: 1.9, fog: false, transparent: true, opacity: 0 }),
    );
    this.scene.add(this.stars);

    // Build terrain, water, waterfall, landmarks, vegetation, flora, pickups, fauna, enemies
    this.buildTerrain();
    const { mesh: wMesh, mat: wMat } = this.buildWater();
    this.waterMesh = wMesh;
    this.waterMat = wMat;
    this.buildWaterfall();
    this.buildLandmarks();
    this.buildForestAndRocks();
    this.buildGrassAndFlora();
    this.buildPickups();
    this.buildWildlife();
    this.buildEnemies();
    this.buildParticlePool();

    const { lines, geo } = this.buildRain();
    this.rainLines = lines;
    this.rainGeo = geo;

    // Boy Player Character + AnimationMixer
    this.playerRig = createPlayerModel(this.mats);
    this.playerY = groundHeightAt(this.playerX, this.playerZ);
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.scene.add(this.playerRig.root);
    this.playerAnimator = createHumanoidAnimator(this.playerRig.root);

    // Girlfriend Companion ("Maya") + AnimationMixer
    this.companionRig = createCompanionModel(this.mats);
    this.companionY = groundHeightAt(this.companionX, this.companionZ);
    this.companionRig.root.position.set(this.companionX, this.companionY, this.companionZ);
    this.scene.add(this.companionRig.root);
    this.companionAnimator = createHumanoidAnimator(this.companionRig.root);

    // Seed cozy starter campfire
    this.addStarterCampfire();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    document.body.dataset.state = 'title';
    this.lastTime = performance.now();
    this.emitHud();
    this.tick();
  }

  private buildSkyAndClouds(): void {
    this.skyUniforms = {
      uTopColor: { value: _skyTop.clone() },
      uHorizonColor: { value: _skyDay.clone() },
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.4).normalize() },
      uDayFactor: { value: 1.0 },
    };
    const skyGeo = new THREE.SphereGeometry(320, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform float uDayFactor;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 1.15, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.65));
          float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
          col += vec3(1.0, 0.85, 0.55) * pow(sunDot, 16.0) * 0.35 * uDayFactor;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);

    // Drifting puffy low-overhead clouds
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf4f6f8,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      fog: true,
    });
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const m = new THREE.Mesh(puffGeo, cloudMat);
        const sx = 5.5 + hash2D(i, p) * 4.5;
        const sy = 2.1 + hash2D(p, i) * 1.4;
        const sz = 4.2 + hash2D(i + 3, p) * 3.0;
        m.scale.set(sx, sy, sz);
        m.position.set((p - puffs * 0.5) * 4.5, (hash2D(i, p + 9) - 0.5) * 1.5, (hash2D(p, i + 4) - 0.5) * 2.5);
        g.add(m);
      }
      const x = (hash2D(i * 3.1, 2.7) - 0.5) * 280;
      const y = 62 + hash2D(i, 9.1) * 26;
      const z = (hash2D(i * 1.9, 6.4) - 0.5) * 280;
      g.position.set(x, y, z);
      this.scene.add(g);
      this.clouds.push({
        group: g,
        speed: 1.1 + hash2D(i, 4.2) * 1.4,
        baseY: y,
      });
    }
  }

  private buildTerrain(): void {
    const segs = 144;
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = groundHeightAt(x, z);
      pos.setY(i, h);

      const biome = biomeAt(x, z);
      const n = (hash2D(Math.floor(x * 0.45), Math.floor(z * 0.45)) - 0.5) * 0.06;
      if (biome === 'ocean') _color.setRGB(0.22 + n, 0.29 + n, 0.26 + n, THREE.SRGBColorSpace);
      else if (biome === 'beach') _color.setRGB(0.77 + n, 0.67 + n, 0.47 + n, THREE.SRGBColorSpace);
      else if (biome === 'riverbed') _color.setRGB(0.37 + n, 0.36 + n, 0.28 + n, THREE.SRGBColorSpace);
      else if (biome === 'grass') _color.setRGB(0.29 + n, 0.49 + n, 0.22 + n, THREE.SRGBColorSpace);
      else if (biome === 'forest') _color.setRGB(0.20 + n, 0.37 + n, 0.17 + n, THREE.SRGBColorSpace);
      else if (biome === 'rock') _color.setRGB(0.43 + n, 0.42 + n, 0.40 + n, THREE.SRGBColorSpace);
      else _color.setRGB(0.86 + n * 0.3, 0.89 + n * 0.3, 0.93 + n * 0.3, THREE.SRGBColorSpace);

      colors[i * 3] = _color.r;
      colors[i * 3 + 1] = _color.g;
      colors[i * 3 + 2] = _color.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.mats.terrainDetail,
      bumpMap: this.mats.terrainBump,
      bumpScale: 0.36,
      roughnessMap: this.mats.terrainRough,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.16,
    });

    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);
  }

  private buildWater(): { mesh: THREE.Mesh; mat: THREE.MeshPhysicalMaterial } {
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE + 120, TERRAIN_SIZE + 120, 48, 48);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x1e6b82,
      roughness: 0.11,
      metalness: 0.12,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      bumpMap: this.mats.waterBump,
      bumpScale: 0.28,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 1.45,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.waterUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float wave = sin(transformed.x * 0.14 + uTime * 1.4) * 0.08
                      + cos(transformed.z * 0.16 - uTime * 1.15) * 0.07;
           transformed.y += wave;`,
        );
    };

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = WATER_LEVEL;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return { mesh, mat };
  }

  private buildWaterfall(): void {
    const wfGroup = new THREE.Group();
    const fallMat = new THREE.MeshStandardMaterial({
      map: this.mats.waterfallTex,
      color: 0xdff5fc,
      transparent: true,
      opacity: 0.85,
      roughness: 0.15,
      side: THREE.DoubleSide,
      emissive: 0x2c6e85,
      emissiveIntensity: 0.25,
    });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 11.8, 4, 8), fallMat);
    sheet.position.set(-6, 5.2, -25.2);
    sheet.rotation.x = 0.22;
    wfGroup.add(sheet);

    const splashMat = new THREE.MeshBasicMaterial({
      color: 0xe6f8fc,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.waterfallSplash = new THREE.Mesh(new THREE.RingGeometry(1.2, 3.6, 20), splashMat);
    this.waterfallSplash.rotation.x = -Math.PI / 2;
    this.waterfallSplash.position.set(-6, WATER_LEVEL + 0.14, -23.5);
    wfGroup.add(this.waterfallSplash);

    this.scene.add(wfGroup);
  }

  private buildLandmarks(): void {
    // Flight 418 Crash Site
    const crash = createCrashSiteModel(this.mats);
    const cx = -11;
    const cz = 46;
    crash.position.set(cx, groundHeightAt(cx, cz) - 0.18, cz);
    crash.rotation.y = 0.48;
    this.scene.add(crash);

    // Towering North Ridge Radio Tower
    const tower = createRadioTowerModel(this.mats);
    const tx = 10;
    const tz = -74;
    tower.group.position.set(tx, groundHeightAt(tx, tz) - 0.2, tz);
    this.radioBeaconMesh = tower.beaconMesh;
    this.radioBeaconLight = tower.beaconLight;
    this.scene.add(tower.group);

    // Abandoned Village cabins (Oakhaven)
    const cabinCoords: [number, number, number][] = [
      [-52, 2, 0.2],
      [-41, 6, -1.2],
      [-49, 15, 2.7],
    ];
    cabinCoords.forEach(([x, z, ry]) => {
      const c = createVillageCabinModel(this.mats);
      c.position.set(x, groundHeightAt(x, z) - 0.1, z);
      c.rotation.y = ry;
      this.scene.add(c);
    });

    // Hidden Ridge Camp (-36, 46)
    const camp = createHiddenCampModel(this.mats);
    camp.position.set(-36, groundHeightAt(-36, 46) - 0.08, 46);
    camp.rotation.y = 0.85;
    this.scene.add(camp);

    // Echo Sea Cave & Monolith Relic
    const cave = createSeaCaveModel(this.mats);
    const ex = 64;
    const ez = -26;
    cave.group.position.set(ex, groundHeightAt(ex, ez) - 0.25, ez);
    cave.group.rotation.y = -Math.PI * 0.62;
    this.caveMonolith = cave.monolith;
    this.caveLight = cave.light;
    this.scene.add(cave.group);
  }

  private addStarterCampfire(): void {
    const x = -2.8;
    const z = 49.5;
    const y = groundHeightAt(x, z);
    const st: PlacedStructure = {
      id: 'starter_fire',
      type: 'campfire',
      x,
      y,
      z,
      rotY: 0,
      tier: 1,
    };
    this.structures.push(st);
    const mesh = createStructureModel('campfire', 1, this.mats);
    mesh.position.set(x, y, z);
    const flame = mesh.getObjectByName('flame') as THREE.Mesh | undefined;
    if (flame) this.spawnCampfireFlame = flame;
    this.structureMeshes.set(st.id, mesh);
    this.scene.add(mesh);
  }

  private isTooCloseToLandmark(x: number, z: number): boolean {
    if (Math.hypot(x - 0, z - 56) < 15.5) return true;
    if (z > 48 && z < 74 && Math.abs(x) < 10) return true;
    if (Math.hypot(x + 11, z - 46) < 8.5) return true;
    if (Math.hypot(x - 10, z + 74) < 10) return true;
    if (Math.hypot(x + 48, z - 8) < 14) return true;
    if (Math.hypot(x + 36, z - 46) < 9.5) return true;
    if (Math.hypot(x - 64, z + 26) < 10) return true;
    if (z > -62 && z < 52 && Math.abs(x - 2) < 5.5) return true;
    return false;
  }

  private buildForestAndRocks(): void {
    // Generate valid tree & rock positions
    for (let i = 0; i < 680 && this.trees.length < 220; i++) {
      const a = hash2D(i * 1.7, 3.1) * Math.PI * 2;
      const rad = 12 + Math.sqrt(hash2D(i * 2.3, 9.7)) * 102;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const h = groundHeightAt(x, z);
      const slope = terrainSlopeAt(x, z);
      if (h < 2.2 || h > 16.5 || slope > 0.62) continue;
      if (this.isTooCloseToLandmark(x, z)) continue;
      const rx = riverCenterX(z);
      if (z > -16 && z < 100 && Math.abs(x - rx) < 6.5) continue;

      const scale = 0.82 + hash2D(i, 5.5) * 0.56;
      this.trees.push({
        x,
        y: h,
        z,
        scale,
        hp: 3,
        maxHp: 3,
        chopped: false,
        index: this.trees.length,
      });
    }

    // Realistic multi-tier branching pine geometries (sculpted trunks + boughs + organic foliage clusters)
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.4, 5.4, 9);
    trunkGeo.translate(0, 2.7, 0);

    const boughGeo = new THREE.CylinderGeometry(0.06, 0.11, 2.2, 6);
    boughGeo.rotateZ(Math.PI / 2.6);
    boughGeo.translate(0.7, 3.2, 0);

    const makeOrganicCluster = (rad: number, heightScale: number, ty: number) => {
      const g = new THREE.IcosahedronGeometry(rad, 1);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i);
        const vy = p.getY(i);
        const vz = p.getZ(i);
        const jitter = 0.84 + hash2D(vx * 3.1 + vy * 1.7, vz * 2.9) * 0.34;
        p.setXYZ(i, vx * jitter, vy * heightScale * jitter, vz * jitter);
      }
      g.computeVertexNormals();
      g.translate(0, ty, 0);
      return g;
    };

    const c1Geo = makeOrganicCluster(2.05, 0.88, 3.9);
    const c2Geo = makeOrganicCluster(1.65, 0.92, 5.4);
    const c3Geo = makeOrganicCluster(1.15, 1.05, 6.85);

    this.treeTrunks = new THREE.InstancedMesh(trunkGeo, this.mats.bark, this.trees.length);
    this.treeBoughs = new THREE.InstancedMesh(boughGeo, this.mats.bark, this.trees.length);
    this.treeCanopy1 = new THREE.InstancedMesh(c1Geo, this.mats.pineLeaf, this.trees.length);
    this.treeCanopy2 = new THREE.InstancedMesh(c2Geo, this.mats.pineLeaf, this.trees.length);
    this.treeCanopy3 = new THREE.InstancedMesh(c3Geo, this.mats.pineLeaf, this.trees.length);
    this.treeTrunks.castShadow = !this.isSoftwareGl;
    this.treeCanopy1.castShadow = !this.isSoftwareGl;
    this.treeCanopy2.castShadow = !this.isSoftwareGl;
    this.treeCanopy1.receiveShadow = true;

    this.trees.forEach((t, i) => {
      _euler.set(0, hash2D(i, 8.8) * Math.PI * 2, (hash2D(i, 3.7) - 0.5) * 0.05);
      _quat.setFromEuler(_euler);
      _scale.set(t.scale, t.scale * (0.94 + hash2D(i, 1.9) * 0.28), t.scale);
      _mat4.compose(_v1.set(t.x, t.y - 0.16, t.z), _quat, _scale);
      this.treeTrunks.setMatrixAt(i, _mat4);
      this.treeBoughs.setMatrixAt(i, _mat4);
      this.treeCanopy1.setMatrixAt(i, _mat4);
      this.treeCanopy2.setMatrixAt(i, _mat4);
      this.treeCanopy3.setMatrixAt(i, _mat4);

      const tint = 0.8 + hash2D(i, 4.4) * 0.36;
      const isWarmOlive = hash2D(i, 6.2) > 0.65;
      _color.setRGB(
        (isWarmOlive ? 0.23 : 0.16) * tint,
        (isWarmOlive ? 0.39 : 0.34) * tint,
        0.18 * tint,
        THREE.SRGBColorSpace,
      );
      this.treeCanopy1.setColorAt(i, _color);
      _color.setRGB(0.21 * tint, 0.41 * tint, 0.2 * tint, THREE.SRGBColorSpace);
      this.treeCanopy2.setColorAt(i, _color);
      _color.setRGB(0.26 * tint, 0.46 * tint, 0.24 * tint, THREE.SRGBColorSpace);
      this.treeCanopy3.setColorAt(i, _color);
    });
    [this.treeTrunks, this.treeBoughs, this.treeCanopy1, this.treeCanopy2, this.treeCanopy3].forEach((im) => {
      im.computeBoundingSphere();
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      this.scene.add(im);
    });

    // Coastal curved Palm trees along warm sandy shores
    const palmCoords: [number, number][] = [];
    for (let i = 0; i < 180 && palmCoords.length < 34; i++) {
      const a = hash2D(i * 4.3, 1.9) * Math.PI * 2;
      const rad = 58 + hash2D(i * 1.3, 8.1) * 44;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const h = groundHeightAt(x, z);
      if (h > 1.1 && h < 4.2 && !this.isTooCloseToLandmark(x, z)) {
        palmCoords.push([x, z]);
      }
    }
    const palmTrunkGeo = new THREE.CylinderGeometry(0.14, 0.25, 5.2, 7);
    palmTrunkGeo.translate(0, 2.6, 0);
    const frondGeo = new THREE.ConeGeometry(0.45, 2.6, 4);
    frondGeo.scale(1, 1, 0.14);
    frondGeo.rotateZ(Math.PI / 2.4);
    frondGeo.translate(1.15, 5.05, 0);

    const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, this.mats.bark, palmCoords.length);
    const palmFronds = new THREE.InstancedMesh(frondGeo, this.mats.palmFrond, palmCoords.length * 6);
    palmCoords.forEach(([x, z], idx) => {
      const h = groundHeightAt(x, z);
      const yaw = hash2D(idx, 2.2) * Math.PI * 2;
      _euler.set(0.08, yaw, -0.06);
      _quat.setFromEuler(_euler);
      _scale.setScalar(0.85 + hash2D(idx, 5.5) * 0.35);
      _mat4.compose(_v1.set(x, h - 0.1, z), _quat, _scale);
      palmTrunks.setMatrixAt(idx, _mat4);
      for (let f = 0; f < 6; f++) {
        _euler.set(0.12, yaw + (f / 6) * Math.PI * 2, 0.18);
        _quat.setFromEuler(_euler);
        _mat4.compose(_v1.set(x, h - 0.1, z), _quat, _scale);
        palmFronds.setMatrixAt(idx * 6 + f, _mat4);
      }
    });
    palmTrunks.computeBoundingSphere();
    palmFronds.computeBoundingSphere();
    this.scene.add(palmTrunks, palmFronds);

    // Sculpted organic boulders (instanced & minable)
    for (let i = 0; i < 240 && this.rocks.length < 80; i++) {
      const a = hash2D(i * 3.1, 14.2) * Math.PI * 2;
      const rad = 14 + hash2D(i * 1.1, 6.7) * 98;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const h = groundHeightAt(x, z);
      if (h < 0.8 || this.isTooCloseToLandmark(x, z)) continue;
      const scale = 0.72 + hash2D(i, 2.2) * 1.25;
      this.rocks.push({
        x,
        y: h,
        z,
        scale,
        hp: 3,
        maxHp: 3,
        mined: false,
        index: this.rocks.length,
      });
    }

    const rockGeo = new THREE.IcosahedronGeometry(1.05, 1);
    const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rPos.count; i++) {
      const vx = rPos.getX(i);
      const vy = rPos.getY(i);
      const vz = rPos.getZ(i);
      const j = 0.78 + hash2D(vx * 4.2 + vy * 2.1, vz * 3.7) * 0.42;
      rPos.setXYZ(i, vx * j, vy * j, vz * j);
    }
    rockGeo.computeVertexNormals();

    this.rockInstanced = new THREE.InstancedMesh(rockGeo, this.mats.stone, this.rocks.length);
    this.rockInstanced.castShadow = !this.isSoftwareGl;
    this.rockInstanced.receiveShadow = true;
    this.rocks.forEach((rk, i) => {
      _euler.set(hash2D(i, 0.5) * 0.6, hash2D(i, 1.5) * Math.PI * 2, hash2D(i, 2.5) * 0.6);
      _quat.setFromEuler(_euler);
      _scale.set(rk.scale * 1.22, rk.scale * 0.76, rk.scale);
      _mat4.compose(_v1.set(rk.x, rk.y + rk.scale * 0.18, rk.z), _quat, _scale);
      this.rockInstanced.setMatrixAt(i, _mat4);
      const shade = 0.54 + hash2D(i, 9.1) * 0.3;
      _color.setRGB(shade, shade, shade * 1.03, THREE.SRGBColorSpace);
      this.rockInstanced.setColorAt(i, _color);
    });
    this.rockInstanced.computeBoundingSphere();
    if (this.rockInstanced.instanceColor) this.rockInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.rockInstanced);
  }

  private buildGrassAndFlora(): void {
    const tc = document.createElement('canvas');
    tc.width = 64;
    tc.height = 64;
    const tctx = tc.getContext('2d')!;
    tctx.clearRect(0, 0, 64, 64);
    tctx.fillStyle = '#ffffff';
    const blades = [
      [10, 64, 6, 16, 18, 64],
      [20, 64, 24, 5, 30, 64],
      [30, 64, 38, 9, 42, 64],
      [40, 64, 55, 18, 52, 64],
    ];
    blades.forEach(([x0, y0, tx, ty, x1, y1]) => {
      tctx.beginPath();
      tctx.moveTo(x0, y0);
      tctx.quadraticCurveTo((x0 + tx) * 0.5, (y0 + ty) * 0.45, tx, ty);
      tctx.quadraticCurveTo((x1 + tx) * 0.5, (y1 + ty) * 0.45, x1, y1);
      tctx.closePath();
      tctx.fill();
    });
    const grassTex = new THREE.CanvasTexture(tc);

    const grassGeo = new THREE.PlaneGeometry(0.86, 0.74);
    grassGeo.translate(0, 0.34, 0);
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      alphaMap: grassTex,
      alphaTest: 0.42,
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.12,
    });
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassUniforms.uTime;
      shader.uniforms.uWindStrength = this.grassUniforms.uWindStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform float uWindStrength;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float hWeight = max(0.0, transformed.y / 0.74);
           float sway = sin(uTime * 2.1 + instanceMatrix[3][0] * 0.4 + instanceMatrix[3][2] * 0.3) * 0.14 * uWindStrength;
           transformed.x += sway * hWeight * hWeight;`,
        );
    };

    const count = 1100;
    this.grassInstanced = new THREE.InstancedMesh(grassGeo, grassMat, count);
    let placed = 0;
    for (let i = 0; i < 2200 && placed < count - 1; i++) {
      const a = hash2D(i * 4.7, 2.9) * Math.PI * 2;
      const rad = 5 + Math.sqrt(hash2D(i, 11.4)) * 96;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const h = groundHeightAt(x, z);
      if (h < 2.2 || h > 13.5) continue;
      const rot = hash2D(i, 3.3) * Math.PI * 2;
      const s = 0.65 + hash2D(i, 5.1) * 0.78;
      const g = 0.34 + hash2D(i, 7.2) * 0.18;
      _color.setRGB(g * 0.62, g * 1.15, g * 0.44, THREE.SRGBColorSpace);
      for (let b = 0; b < 2; b++) {
        _euler.set(0, rot + b * (Math.PI / 2), (hash2D(i + b, 4.4) - 0.5) * 0.18);
        _quat.setFromEuler(_euler);
        _scale.set(s, s * 0.95, s);
        _mat4.compose(_v1.set(x, h - 0.04, z), _quat, _scale);
        this.grassInstanced.setMatrixAt(placed, _mat4);
        this.grassInstanced.setColorAt(placed, _color);
        placed++;
      }
    }
    this.grassInstanced.count = placed;
    this.grassInstanced.computeBoundingSphere();
    if (this.grassInstanced.instanceColor) this.grassInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.grassInstanced);

    // Leafy forest shrubs / bushes
    const bushGeo = new THREE.IcosahedronGeometry(0.65, 1);
    bushGeo.scale(1.25, 0.78, 1.15);
    bushGeo.translate(0, 0.42, 0);
    const bushCount = 130;
    this.bushInstanced = new THREE.InstancedMesh(bushGeo, this.mats.broadLeaf, bushCount);
    let bPlaced = 0;
    for (let i = 0; i < 400 && bPlaced < bushCount; i++) {
      const a = hash2D(i * 2.9, 7.4) * Math.PI * 2;
      const rad = 14 + hash2D(i * 1.7, 3.2) * 86;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const h = groundHeightAt(x, z);
      if (h < 2.6 || h > 13 || this.isTooCloseToLandmark(x, z)) continue;
      _euler.set(0, hash2D(i, 6.1) * Math.PI * 2, 0);
      _quat.setFromEuler(_euler);
      _scale.setScalar(0.75 + hash2D(i, 8.8) * 0.7);
      _mat4.compose(_v1.set(x, h - 0.05, z), _quat, _scale);
      this.bushInstanced.setMatrixAt(bPlaced, _mat4);
      const t = 0.78 + hash2D(i, 1.1) * 0.35;
      _color.setRGB(0.24 * t, 0.44 * t, 0.19 * t, THREE.SRGBColorSpace);
      this.bushInstanced.setColorAt(bPlaced, _color);
      bPlaced++;
    }
    this.bushInstanced.count = bPlaced;
    this.bushInstanced.computeBoundingSphere();
    if (this.bushInstanced.instanceColor) this.bushInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.bushInstanced);

    // Wildflowers across grassy clearings
    const flowerGeo = new THREE.DodecahedronGeometry(0.14, 0);
    flowerGeo.translate(0, 0.32, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
    const fCount = 190;
    this.flowerInstanced = new THREE.InstancedMesh(flowerGeo, flowerMat, fCount);
    const palette = [0xf2c94c, 0xeb8454, 0xf2f0e6, 0xb88be0];
    let fPlaced = 0;
    for (let i = 0; i < 600 && fPlaced < fCount; i++) {
      const a = hash2D(i * 5.2, 1.3) * Math.PI * 2;
      const rad = 10 + hash2D(i, 15.1) * 82;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const h = groundHeightAt(x, z);
      if (h < 2.6 || h > 10.5) continue;
      _quat.identity();
      _scale.setScalar(0.8 + hash2D(i, 3.9) * 0.65);
      _mat4.compose(_v1.set(x, h, z), _quat, _scale);
      this.flowerInstanced.setMatrixAt(fPlaced, _mat4);
      _color.setHex(palette[fPlaced % palette.length]);
      this.flowerInstanced.setColorAt(fPlaced, _color);
      fPlaced++;
    }
    this.flowerInstanced.count = fPlaced;
    this.flowerInstanced.computeBoundingSphere();
    if (this.flowerInstanced.instanceColor) this.flowerInstanced.instanceColor.needsUpdate = true;
    this.scene.add(this.flowerInstanced);
  }

  private buildPickups(): void {
    const addPickup = (kind: string, itemId: string, qty: number, x: number, z: number, docId?: string) => {
      const y = groundHeightAt(x, z);
      const mesh = createPickupModel(kind, this.mats);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.pickups.push({
        id: `p_${this.pickups.length}_${kind}`,
        itemId,
        qty,
        kind,
        docId,
        mesh,
        x,
        y,
        z,
        collected: false,
        respawnTimer: 0,
      });
    };

    // Starter pickups along the clear path from spawn
    addPickup('wood', 'wood', 3, 2.8, 46);
    addPickup('stone', 'stone', 3, -3.5, 42);
    addPickup('leaves', 'leaves', 4, 5.2, 41);
    addPickup('berries', 'berries', 3, -6.5, 38);
    addPickup('scrap', 'scrap', 3, -8.5, 49);
    addPickup('scrap', 'scrap', 3, -15, 44);
    addPickup('scrap', 'scrap', 3, -44, 6);
    addPickup('scrap', 'scrap', 3, -50, 12);

    // 2 humming Monolith Shards
    addPickup('relic_shard', 'relic_shard', 1, -46, -2);
    addPickup('relic_shard', 'relic_shard', 1, 14, -62);

    // Story documents
    DOCUMENTS.forEach((doc) => {
      addPickup('document', doc.id, 1, doc.x, doc.z, doc.id);
    });

    // Scatter natural island resources
    const specs: [string, string, number, number][] = [
      ['wood', 'wood', 3, 20],
      ['stone', 'stone', 2, 18],
      ['leaves', 'leaves', 3, 20],
      ['berries', 'berries', 3, 15],
    ];
    specs.forEach(([kind, itemId, qty, count], groupIdx) => {
      for (let i = 0; i < count; i++) {
        const a = hash2D(i * 2.1 + groupIdx * 31, groupIdx + 5) * Math.PI * 2;
        const rad = 16 + hash2D(i + groupIdx * 17, 13.7) * 78;
        const x = Math.cos(a) * rad;
        const z = Math.sin(a) * rad;
        if (groundHeightAt(x, z) < 1.5) continue;
        addPickup(kind, itemId, qty, x, z);
      }
    });
  }

  private buildWildlife(): void {
    const spawn = (species: AnimalSpecies, x: number, z: number, hp: number) => {
      const y =
        species === 'bird'
          ? groundHeightAt(x, z) + 14 + Math.random() * 8
          : species === 'fish'
            ? WATER_LEVEL - 0.55
            : groundHeightAt(x, z);
      const mesh = createAnimalModel(species, this.mats);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.animals.push({
        id: `a_${this.animals.length}_${species}`,
        species,
        mesh,
        x,
        y,
        z,
        homeX: x,
        homeZ: z,
        yaw: Math.random() * Math.PI * 2,
        vx: 0,
        vz: 0,
        hp,
        maxHp: hp,
        state: 'wander',
        timer: 2 + Math.random() * 4,
        phase: Math.random() * Math.PI * 2,
        respawnTimer: 0,
        hitFlash: 0,
        koTimer: 0,
      });
    };

    // Deer
    [[14, 24], [-18, 22], [8, 4], [-28, -24], [32, -8]].forEach(([x, z]) => spawn('deer', x, z, 40));
    // Rabbits
    [[6, 36], [-8, 32], [-34, 14], [18, 32], [-18, -6]].forEach(([x, z]) => spawn('rabbit', x, z, 18));
    // Foxes
    [[-14, 28], [22, 10], [-32, 34], [14, -18]].forEach(([x, z]) => spawn('fox', x, z, 28));
    // Wolves
    [[-36, -12], [28, -26], [-22, -46], [4, -42]].forEach(([x, z]) => spawn('wolf', x, z, 55));
    // Bears
    [[34, -44], [-52, -32]].forEach(([x, z]) => spawn('bear', x, z, 105));
    // Birds gliding overhead
    [[0, 20], [18, -12], [-24, 10], [32, 12], [-8, -36]].forEach(([x, z]) => spawn('bird', x, z, 15));
    // Fish swimming in river / tarn
    [[riverCenterX(24), 24], [riverCenterX(36), 36], [riverCenterX(48), 48], [-6, -10], [-2, -16]].forEach(([x, z]) => spawn('fish', x, z, 12));
  }

  private buildEnemies(): void {
    const spawn = (archetype: EnemyArchetype, x: number, z: number, hp: number) => {
      const y = groundHeightAt(x, z);
      const mesh = createEnemyModel(archetype, this.mats);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.enemies.push({
        id: `e_${this.enemies.length}_${archetype}`,
        archetype,
        mesh,
        x,
        y,
        z,
        homeX: x,
        homeZ: z,
        yaw: Math.random() * Math.PI * 2,
        hp,
        maxHp: hp,
        state: 'patrol',
        stateTimer: 1.5,
        phase: Math.random() * Math.PI * 2,
        hitFlash: 0,
        koTimer: 0,
        respawnTimer: 0,
        hasToken: false,
      });
    };

    spawn('stalker', 2, -62, 65);
    spawn('weeper', 18, -68, 55);
    spawn('brute', 10, -82, 120);
    spawn('stalker', 52, -20, 65);
    spawn('weeper', 58, -34, 55);
    spawn('stalker', -56, 2, 60);
  }

  private buildParticlePool(): void {
    const count = 110;
    const geo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, count);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.scene.add(this.particleMesh);
  }

  private spawnBurst(x: number, y: number, z: number, hex: number, count: number, speed = 4): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      const a = Math.random() * Math.PI * 2;
      const sp = (0.4 + Math.random() * 0.8) * speed;
      p.vx = Math.cos(a) * sp;
      p.vy = 2.0 + Math.random() * speed * 0.9;
      p.vz = Math.sin(a) * sp;
      p.life = 0.4 + Math.random() * 0.35;
      p.maxLife = p.life;
      p.size = 0.6 + Math.random() * 0.9;
      p.color.setHex(hex);
    }
  }

  private buildRain(): { lines: THREE.LineSegments; geo: THREE.BufferGeometry } {
    const count = 260;
    const verts = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 44;
      const ry = Math.random() * 24;
      const rz = (Math.random() - 0.5) * 44;
      verts[i * 6] = rx;
      verts[i * 6 + 1] = ry;
      verts[i * 6 + 2] = rz;
      verts[i * 6 + 3] = rx - 0.22;
      verts[i * 6 + 4] = ry - 1.35;
      verts[i * 6 + 5] = rz;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xb9d4e4, transparent: true, opacity: 0.48 });
    const lines = new THREE.LineSegments(geo, mat);
    lines.visible = false;
    lines.frustumCulled = false;
    this.scene.add(lines);
    return { lines, geo };
  }

  // ---- Input & events ----
  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }
    if (this.phase === 'title' && (code === 'Enter' || code === 'Space')) {
      this.startGame();
      return;
    }
    if (code === 'Space' && !this.keys.has('Space')) {
      this.jumpBufferTimer = 0.14;
      if (this.isSitting || this.isSleeping) {
        this.isSitting = false;
        this.isSleeping = false;
      }
    }
    if (this.phase === 'playing' && !this.modalPaused) {
      if (code === 'KeyE' && !this.keys.has('KeyE')) this.performInteract();
      if (code === 'KeyF' && !this.keys.has('KeyF')) this.performAttack();
      if (code === 'KeyV' && !this.keys.has('KeyV')) this.toggleCameraMode();
      if (code === 'KeyX' && !this.keys.has('KeyX')) this.toggleSit();
      if (code === 'KeyT' && !this.keys.has('KeyT')) this.startSleep();
      if (code === 'KeyR' && !this.keys.has('KeyR') && this.buildMode) {
        this.buildRotation = (this.buildRotation + Math.PI / 2) % (Math.PI * 2);
        this.emitHud();
      }
      if (code === 'KeyQ' && !this.keys.has('KeyQ') && this.buildMode) {
        this.buildMode = null;
        this.syncBuildGhost();
        this.emitHud();
      }
      if (code === 'KeyU' && !this.keys.has('KeyU')) this.upgradeNearestStructure();
      if (code.startsWith('Digit')) {
        const n = Number(code.slice(5));
        if (n >= 1 && n <= 6) this.selectHotbar(n - 1);
      }
    }
    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing' || this.modalPaused) return;
    if (e.target !== this.renderer.domElement) return;
    this.cameraZoom = clamp(this.cameraZoom + e.deltaY * 0.0045, 3.6, 11.2);
    this.emitHud();
  };

  private handlePointerDown = (e: MouseEvent) => {
    this.audio.unlock();
    if (this.phase !== 'playing' || this.modalPaused) return;
    if (e.target !== this.renderer.domElement) return;
    if (e.button === 0) {
      if (this.buildMode) {
        this.placeBuildPiece();
      } else {
        this.performAttack();
      }
    } else if (e.button === 2) {
      this.draggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
    if (!this.pointerLocked && e.button === 0 && !this.isSoftwareGl && !this.touchControlsEnabled) {
      this.renderer.domElement.requestPointerLock?.();
    }
  };

  private handlePointerUp = () => {
    this.draggingLook = false;
  };

  private handlePointerMove = (e: MouseEvent) => {
    if (this.phase !== 'playing' || this.modalPaused) return;
    if (this.pointerLocked) {
      this.cameraYaw -= e.movementX * 0.0028 * this.lookSensitivity;
      this.cameraPitch = clamp(this.cameraPitch + e.movementY * 0.0024 * this.lookSensitivity, -0.35, 1.05);
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.cameraYaw -= dx * 0.005 * this.lookSensitivity;
      this.cameraPitch = clamp(this.cameraPitch + dy * 0.004 * this.lookSensitivity, -0.35, 1.05);
    }
  };

  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private handleContextMenu = (e: MouseEvent) => {
    if (e.target === this.renderer.domElement) e.preventDefault();
  };

  private handleBlur = () => {
    this.keys.clear();
    this.draggingLook = false;
    this.virtualMoveX = 0;
    this.virtualMoveZ = 0;
  };

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('mousedown', this.handlePointerDown);
    window.addEventListener('mouseup', this.handlePointerUp);
    window.addEventListener('mousemove', this.handlePointerMove);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('visibilitychange', this.handleBlur);
  }

  // ---- Public API called by React UI ----
  public startGame(loadSaved = false, fromUserGesture = true): void {
    if (fromUserGesture) this.audio.unlock();
    if (loadSaved && this.loadGame()) {
      this.phase = 'playing';
      this.modalPaused = false;
      document.body.dataset.state = 'playing';
      this.keys.clear();
      this.emitHud();
      return;
    }
    this.resetWorldState();
    this.phase = 'playing';
    this.modalPaused = false;
    document.body.dataset.state = 'playing';
    this.keys.clear();
    this.pushToast('Explore the island with Maya, gather supplies, and reach North Ridge Tower.', 'quest');
    this.emitHud();
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    document.body.dataset.state = phase;
    if (phase !== 'playing') {
      document.exitPointerLock?.();
      this.keys.clear();
    }
    this.emitHud();
  }

  public setModalPaused(paused: boolean): void {
    this.modalPaused = paused;
    if (paused) {
      document.exitPointerLock?.();
      this.keys.clear();
    }
  }

  public setDifficulty(diff: Difficulty): void {
    this.difficulty = diff;
    this.emitHud();
  }

  public setWeatherSetting(setting: WeatherSetting): void {
    this.weatherSetting = setting;
    if (setting !== 'auto') {
      this.weather = setting;
    }
    this.emitHud();
  }

  public setLookSensitivity(sens: number): void {
    this.lookSensitivity = clamp(sens, 0.4, 2.2);
    this.emitHud();
  }

  public setCameraZoom(zoom: number): void {
    this.cameraZoom = clamp(zoom, 3.6, 11.2);
    this.emitHud();
  }

  public setTouchControlsEnabled(enabled: boolean): void {
    this.touchControlsEnabled = enabled;
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public setVolume(v: number): void {
    this.audio.unlock();
    this.audio.setVolume(v);
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'third' ? 'first' : 'third';
    this.getPlayerActiveObject().visible = this.cameraMode === 'third';
    this.emitHud();
  }

  public toggleSit(): void {
    if (this.inWater) {
      this.pushToast('Reach dry ground before sitting down.', 'warn');
      return;
    }
    this.isSleeping = false;
    this.isSitting = !this.isSitting;
    this.pushToast(this.isSitting ? 'Resting calmly' : 'Stood up', 'quest');
    this.emitHud();
  }

  public startSleep(): void {
    if (!this.nearCampfire && !this.nearShelter) {
      this.pushToast('Rest near a lit campfire or wooden shelter to sleep safely.', 'warn');
      this.emitHud();
      return;
    }
    this.isSitting = false;
    this.isSleeping = !this.isSleeping;
    if (this.isSleeping) {
      this.sleepTimer = 4.2;
      this.pushToast('Sleeping by the fire to restore Energy & Health...', 'heal');
    }
    this.emitHud();
  }

  public setCompanionMode(mode: CompanionMode): void {
    this.companionMode = mode;
    this.companionSitting = mode === 'sit';
    this.companionGathering = mode === 'gather';
    if (mode === 'follow') {
      this.companionLastLine = "Right beside you. Let's keep moving.";
    } else if (mode === 'stay') {
      this.companionLastLine = "I'll hold position right here and keep watch.";
    } else if (mode === 'gather') {
      this.companionLastLine = "I'll gather nearby branches, stones, and berries for us.";
    } else {
      this.companionLastLine = 'Taking a breather near the campfire.';
    }
    this.pushToast(`${this.companionName}: ${mode.toUpperCase()}`, 'quest');
    this.emitHud();
  }

  public talkToCompanion(): string {
    const isNight = this.timeOfDay < 6 || this.timeOfDay >= 19.5;
    const zone = getZoneAt(this.playerX, this.playerZ, this.nearCampfire, isNight);
    let line = "Stay close and keep our campfire stocked. We'll make it off this island.";
    if (this.vitals.temperatureC <= 4) {
      line = "It's freezing up here—let's equip Basic Clothing or warm up by a fire.";
    } else if (this.weather === 'storm' || this.weather === 'rain') {
      line = 'This squall is picking up. A Wooden Shelter or campfire will keep our warmth steady.';
    } else if (isNight) {
      line = "Keep an eye on the treeline after dark. I've heard footsteps near the ridge.";
    } else if (zone.label.includes('Village')) {
      line = 'Oakhaven feels eerie, but check those cabins for scrap and old journals.';
    } else if (zone.label.includes('Tower')) {
      line = 'Once we craft a Signal Relay from 5 Scrap, 3 Stone, and 3 Rope, we can call rescue here!';
    } else if (zone.label.includes('Cave')) {
      line = 'That humming crystal inside Echo Cave... do you think both Monolith Shards react to it?';
    } else if (this.activeMissionId === 'm_gather_supplies') {
      line = "Let's gather timber, stones, and leaves around the crash beach first.";
    } else if (this.activeMissionId === 'm_build_shelter') {
      line = 'Try crafting a Wooden Shelter or Campfire [C] so we have a safe camp.';
    } else if (this.activeMissionId === 'm_craft_relay') {
      line = "We're close—five scrap plates, three stones, and three rope will build the Signal Relay.";
    }
    this.companionLastLine = line;
    this.audio.playPickup();
    this.emitHud();
    return line;
  }

  public addCustomMarker(x: number, z: number, label = 'Custom Marker'): void {
    const id = `mk_${this.nextMarkerId++}`;
    this.customMarkers.push({
      id,
      label: `${label} ${this.customMarkers.length + 1}`,
      x: Math.round(x),
      z: Math.round(z),
      color: '#57b8a8',
    });
    this.audio.playPickup();
    this.emitHud();
  }

  public removeCustomMarker(id: string): void {
    this.customMarkers = this.customMarkers.filter((m) => m.id !== id);
    this.emitHud();
  }

  public async loadCustomCharacterGlb(role: 'player' | 'companion', file: File): Promise<boolean> {
    try {
      const loaded = await loadCharacterGlbFromFile(file);
      if (role === 'player') {
        if (this.customPlayerScene) this.scene.remove(this.customPlayerScene);
        this.playerAnimator.dispose();
        this.playerRig.root.visible = false;
        loaded.scene.position.set(this.playerX, this.playerY, this.playerZ);
        loaded.scene.rotation.y = this.playerYaw;
        this.scene.add(loaded.scene);
        this.customPlayerScene = loaded.scene;
        this.playerAnimator = loaded.animator;
        this.customPlayerModelName = file.name;
      } else {
        if (this.customCompanionScene) this.scene.remove(this.customCompanionScene);
        this.companionAnimator.dispose();
        this.companionRig.root.visible = false;
        loaded.scene.position.set(this.companionX, this.companionY, this.companionZ);
        loaded.scene.rotation.y = this.companionYaw;
        this.scene.add(loaded.scene);
        this.customCompanionScene = loaded.scene;
        this.companionAnimator = loaded.animator;
        this.customCompanionModelName = file.name;
      }
      this.pushToast(`Loaded ${file.name} via GLTFLoader`, 'quest');
      this.emitHud();
      return true;
    } catch {
      this.pushToast(`Could not load GLB model: ${file.name}`, 'warn');
      this.emitHud();
      return false;
    }
  }

  private getPlayerActiveObject(): THREE.Object3D {
    return this.customPlayerScene ?? this.playerRig.root;
  }

  private getCompanionActiveObject(): THREE.Object3D {
    return this.customCompanionScene ?? this.companionRig.root;
  }

  public selectHotbar(idx: number): void {
    this.hotbarIndex = idx;
    const slot = this.inventory[idx];
    const def = slot ? ITEMS[slot.itemId] : null;
    if (def?.buildPiece) {
      this.buildMode = def.buildPiece;
      this.syncBuildGhost();
    } else if (this.buildMode) {
      this.buildMode = null;
      this.syncBuildGhost();
    }
    this.emitHud();
  }

  public startBuildMode(piece: BuildPieceType | null): void {
    this.buildMode = piece;
    this.syncBuildGhost();
    this.emitHud();
  }

  public rotateBuild(): void {
    this.buildRotation = (this.buildRotation + Math.PI / 2) % (Math.PI * 2);
    this.emitHud();
  }

  public moveSlot(fromIdx: number, toIdx: number): void {
    this.inventory = moveInventorySlot(this.inventory, fromIdx, toIdx);
    this.emitHud();
  }

  public useOrEquipSlot(slotIndex: number): void {
    const slot = this.inventory[slotIndex];
    if (!slot) return;
    const def = ITEMS[slot.itemId];
    if (!def) return;

    if (def.equipSlot) {
      const res = equipItem(this.inventory, this.equipment, slotIndex);
      this.inventory = res.slots;
      this.equipment = res.equipment;
      this.pushToast(`Equipped ${def.name}`, 'item');
      this.audio.playPickup();
      this.updateHeldToolVisual();
      this.emitHud();
      return;
    }

    if (def.buildPiece) {
      this.buildMode = def.buildPiece;
      this.syncBuildGhost();
      this.pushToast(`Placing ${def.name} — Click to place, R to rotate`, 'quest');
      this.emitHud();
      return;
    }

    const res = consumeItem(this.inventory, this.vitals, slotIndex);
    if (res.consumedName) {
      this.inventory = res.slots;
      this.vitals = res.vitals;
      this.audio.playPickup();
      this.pushToast(`Used ${res.consumedName}`, 'heal');
      this.emitHud();
    }
  }

  public dropSlot(slotIndex: number): void {
    const slot = this.inventory[slotIndex];
    if (!slot) return;
    this.inventory = this.inventory.map((s, i) => (i === slotIndex ? null : s));
    this.pushToast(`Dropped ${ITEMS[slot.itemId]?.name ?? slot.itemId}`, 'warn');
    this.emitHud();
  }

  public unequip(equipSlot: EquipSlot): void {
    const res = unequipItem(this.inventory, this.equipment, equipSlot);
    this.inventory = res.slots;
    this.equipment = res.equipment;
    this.updateHeldToolVisual();
    this.emitHud();
  }

  public craft(recipeId: string): boolean {
    const check = canCraft(recipeId, this.inventory, this.nearCampfire);
    if (!check.ok) {
      this.pushToast(check.reason ?? 'Cannot craft yet', 'warn');
      this.emitHud();
      return false;
    }
    const res = craftItem(recipeId, this.inventory, this.nearCampfire);
    if (res.ok && res.outputId) {
      this.inventory = res.slots;
      this.audio.playCraft();
      this.pushToast(`Crafted ${ITEMS[res.outputId]?.name ?? res.outputId}`, 'item');
      this.emitHud();
      return true;
    }
    return false;
  }

  public saveGame(): void {
    const payload: SaveData = {
      version: 2,
      timestamp: Date.now(),
      difficulty: this.difficulty,
      day: this.day,
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      vitals: { ...this.vitals },
      playerX: this.playerX,
      playerY: this.playerY,
      playerZ: this.playerZ,
      playerYaw: this.playerYaw,
      inventory: this.inventory.map((s) => (s ? { ...s } : null)),
      equipment: { ...this.equipment },
      structures: this.structures.map((s) => ({ ...s })),
      documentsFound: Array.from(this.documentsFound),
      landmarksFound: Array.from(this.landmarksFound),
      customMarkers: this.customMarkers.map((m) => ({ ...m })),
      companionMode: this.companionMode,
      companionX: this.companionX,
      companionZ: this.companionZ,
      missionsProgress: { ...this.missionsProgress },
      missionsCompleted: [...this.missionsCompleted],
      kills: this.kills,
      harvests: this.harvests,
      playTimeSec: this.playTimeSec,
      radioFixed: this.radioFixed,
      relicActivated: this.relicActivated,
    };
    try {
      localStorage.setItem(SAVE_KEY, serializeSave(payload));
      this.saveStatusText = `Saved Day ${this.day}`;
      this.pushToast('Game saved to local storage', 'quest');
    } catch {
      this.saveStatusText = 'Save failed';
    }
    this.emitHud();
  }

  public loadGame(): boolean {
    try {
      const parsed = deserializeSave(localStorage.getItem(SAVE_KEY));
      if (!parsed) return false;
      this.difficulty = parsed.difficulty;
      this.day = parsed.day;
      this.timeOfDay = parsed.timeOfDay;
      this.weather = parsed.weather;
      this.vitals = { ...parsed.vitals };
      this.playerX = parsed.playerX;
      this.playerY = parsed.playerY;
      this.playerZ = parsed.playerZ;
      this.playerYaw = parsed.playerYaw;
      this.cameraYaw = parsed.playerYaw;
      this.inventory = parsed.inventory;
      this.equipment = parsed.equipment;
      this.documentsFound = new Set(parsed.documentsFound ?? []);
      this.landmarksFound = new Set(parsed.landmarksFound ?? ['crash_site']);
      this.customMarkers = parsed.customMarkers ?? [];
      this.companionMode = parsed.companionMode ?? 'follow';
      this.companionX = parsed.companionX ?? this.playerX + 2.2;
      this.companionZ = parsed.companionZ ?? this.playerZ - 1.5;
      this.companionY = groundHeightAt(this.companionX, this.companionZ);
      this.missionsProgress = { ...this.missionsProgress, ...(parsed.missionsProgress ?? {}) };
      this.missionsCompleted = parsed.missionsCompleted ?? [];
      this.kills = parsed.kills ?? 0;
      this.harvests = parsed.harvests ?? 0;
      this.playTimeSec = parsed.playTimeSec ?? 0;
      this.radioFixed = !!parsed.radioFixed;
      this.relicActivated = !!parsed.relicActivated;

      this.structureMeshes.forEach((m) => this.scene.remove(m));
      this.structureMeshes.clear();
      this.structures = parsed.structures ?? [];
      this.structures.forEach((st) => {
        const mesh = createStructureModel(st.type, st.tier, this.mats);
        mesh.position.set(st.x, st.y, st.z);
        mesh.rotation.y = st.rotY;
        const hinge = mesh.getObjectByName('doorHinge');
        if (hinge && st.doorOpen) hinge.rotation.y = Math.PI * 0.52;
        this.structureMeshes.set(st.id, mesh);
        this.scene.add(mesh);
      });

      this.getPlayerActiveObject().position.set(this.playerX, this.playerY, this.playerZ);
      this.getCompanionActiveObject().position.set(this.companionX, this.companionY, this.companionZ);
      this.updateHeldToolVisual();
      this.saveStatusText = `Loaded Day ${this.day}`;
      this.pushToast('Saved game loaded', 'quest');
      this.emitHud();
      return true;
    } catch {
      return false;
    }
  }

  public hasSavedGame(): boolean {
    try {
      return deserializeSave(localStorage.getItem(SAVE_KEY)) !== null;
    } catch {
      return false;
    }
  }

  // Mobile touch control hooks
  public setVirtualMove(mx: number, mz: number, sprint = false): void {
    this.virtualMoveX = mx;
    this.virtualMoveZ = mz;
    this.virtualSprint = sprint;
  }

  public addVirtualLook(dx: number, dy: number): void {
    this.cameraYaw -= dx * 0.006 * this.lookSensitivity;
    this.cameraPitch = clamp(this.cameraPitch + dy * 0.005 * this.lookSensitivity, -0.35, 1.05);
  }

  public triggerJump(): void {
    this.jumpBufferTimer = 0.14;
    if (this.isSitting || this.isSleeping) {
      this.isSitting = false;
      this.isSleeping = false;
    }
  }

  public triggerInteract(): void {
    this.performInteract();
  }

  public triggerAttack(): void {
    if (this.buildMode) this.placeBuildPiece();
    else this.performAttack();
  }

  private resetWorldState(): void {
    this.ending = null;
    this.endingSummary = '';
    this.day = 1;
    this.timeOfDay = 9.2;
    this.weather = this.weatherSetting === 'auto' ? 'sunny' : this.weatherSetting;
    this.vitals = createInitialVitals();
    this.inventory = createInitialInventory();
    this.equipment = { tool: null, weapon: null, clothing: null, pack: null };
    this.hotbarIndex = 0;
    this.buildMode = null;
    this.syncBuildGhost();
    this.documentsFound.clear();
    this.landmarksFound = new Set(['crash_site']);
    this.customMarkers = [];
    this.missionsProgress = {
      m_gather_supplies: 0,
      m_build_shelter: 0,
      m_find_village: 0,
      m_craft_relay: 0,
      s_documents: 0,
      s_hunt: 0,
      s_monolith: 0,
    };
    this.missionsCompleted = [];
    this.activeMissionId = 'm_gather_supplies';
    this.kills = 0;
    this.harvests = 0;
    this.playTimeSec = 0;
    this.radioFixed = false;
    this.relicActivated = false;
    this.damageFlash = 0;
    this.hurtBy = '';
    this.isSitting = false;
    this.isSleeping = false;
    this.playerX = 0;
    this.playerZ = 56;
    this.playerY = groundHeightAt(0, 56);
    this.playerYaw = 0;
    this.cameraYaw = 0;
    this.cameraPitch = 0.28;
    this.cameraZoom = 6.8;
    this.playerVy = 0;
    this.getPlayerActiveObject().position.set(this.playerX, this.playerY, this.playerZ);

    this.companionMode = 'follow';
    this.companionSitting = false;
    this.companionGathering = false;
    this.companionItemsGathered = 0;
    this.companionX = 2.4;
    this.companionZ = 54.4;
    this.companionY = groundHeightAt(this.companionX, this.companionZ);
    this.getCompanionActiveObject().position.set(this.companionX, this.companionY, this.companionZ);

    this.structureMeshes.forEach((m, id) => {
      if (id !== 'starter_fire') this.scene.remove(m);
    });
    this.structures = this.structures.filter((s) => s.id === 'starter_fire');
    for (const [id] of Array.from(this.structureMeshes)) {
      if (id !== 'starter_fire') this.structureMeshes.delete(id);
    }

    this.pickups.forEach((p) => {
      p.collected = false;
      p.respawnTimer = 0;
      p.mesh.visible = true;
    });

    this.trees.forEach((t, i) => {
      if (t.chopped) {
        t.chopped = false;
        t.hp = t.maxHp;
        _euler.set(0, hash2D(i, 8.8) * Math.PI * 2, 0);
        _quat.setFromEuler(_euler);
        _scale.set(t.scale, t.scale, t.scale);
        _mat4.compose(_v1.set(t.x, t.y - 0.16, t.z), _quat, _scale);
        this.treeTrunks.setMatrixAt(i, _mat4);
        this.treeBoughs.setMatrixAt(i, _mat4);
        this.treeCanopy1.setMatrixAt(i, _mat4);
        this.treeCanopy2.setMatrixAt(i, _mat4);
        this.treeCanopy3.setMatrixAt(i, _mat4);
      }
    });
    [this.treeTrunks, this.treeBoughs, this.treeCanopy1, this.treeCanopy2, this.treeCanopy3].forEach((im) => {
      im.instanceMatrix.needsUpdate = true;
    });

    this.rocks.forEach((rk, i) => {
      if (rk.mined) {
        rk.mined = false;
        rk.hp = rk.maxHp;
        _scale.set(rk.scale * 1.22, rk.scale * 0.76, rk.scale);
        _quat.identity();
        _mat4.compose(_v1.set(rk.x, rk.y + rk.scale * 0.18, rk.z), _quat, _scale);
        this.rockInstanced.setMatrixAt(i, _mat4);
      }
    });
    this.rockInstanced.instanceMatrix.needsUpdate = true;

    this.enemies.forEach((en) => {
      en.x = en.homeX;
      en.z = en.homeZ;
      en.y = groundHeightAt(en.x, en.z);
      en.hp = en.maxHp;
      en.state = 'patrol';
      en.koTimer = 0;
      en.respawnTimer = 0;
      en.mesh.visible = true;
      en.mesh.rotation.set(0, en.yaw, 0);
      en.mesh.position.set(en.x, en.y, en.z);
    });
    this.updateHeldToolVisual();
  }

  private updateHeldToolVisual(): void {
    const equippedId = this.equipment.weapon ?? this.equipment.tool;
    this.playerRig.heldMesh.visible = Boolean(equippedId);
    if (equippedId) {
      const mat = this.playerRig.toolBar.material as THREE.MeshStandardMaterial;
      mat.color.set(ITEMS[equippedId]?.color ?? '#9aa4aa');
    }
  }

  private syncBuildGhost(valid = true): void {
    if (this.buildGhost && (this.buildGhostType !== this.buildMode || this.buildGhostValid !== valid)) {
      this.scene.remove(this.buildGhost);
      this.buildGhost = null;
      this.buildGhostType = null;
    }
    if (this.buildMode && !this.buildGhost) {
      this.buildGhost = createStructureModel(this.buildMode, 1, this.mats, true, valid);
      this.buildGhostType = this.buildMode;
      this.buildGhostValid = valid;
      this.scene.add(this.buildGhost);
    }
  }

  private getBuildPlacementPos(): { x: number; y: number; z: number } {
    const dist = this.buildMode === 'shelter' ? 5.2 : this.buildMode === 'floor' ? 3.8 : 4.2;
    const x = this.playerX - Math.sin(this.cameraYaw) * dist;
    const z = this.playerZ - Math.cos(this.cameraYaw) * dist;
    const y = Math.max(WATER_LEVEL + 0.1, groundHeightAt(x, z));
    return { x, y, z };
  }

  private isBuildPlacementValid(x: number, z: number, type: BuildPieceType): boolean {
    const h = groundHeightAt(x, z);
    if (h < WATER_LEVEL - 0.12) return false;
    const slope = terrainSlopeAt(x, z);
    if (slope > (type === 'shelter' ? 0.65 : 0.78)) return false;
    const minClear = type === 'shelter' ? 3.2 : 1.7;
    for (const st of this.structures) {
      const d = Math.hypot(st.x - x, st.z - z);
      if (d < minClear && st.type === type) return false;
      if (st.type === 'shelter' && d < 3.4) return false;
    }
    return true;
  }

  private placeBuildPiece(): void {
    if (!this.buildMode) return;
    const bpId = `bp_${this.buildMode}`;
    if (countItem(this.inventory, bpId) < 1) {
      this.pushToast(`No ${ITEMS[bpId]?.name ?? this.buildMode} left in inventory`, 'warn');
      this.buildMode = null;
      this.syncBuildGhost();
      this.emitHud();
      return;
    }
    const { x, y, z } = this.getBuildPlacementPos();
    if (!this.isBuildPlacementValid(x, z, this.buildMode)) {
      this.pushToast('Cannot place here — move away from deep water, cliffs, or overlapping structures.', 'warn');
      this.emitHud();
      return;
    }

    const st: PlacedStructure = {
      id: `st_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      type: this.buildMode,
      x,
      y,
      z,
      rotY: this.buildRotation,
      tier: 1,
      doorOpen: false,
      storedItems: this.buildMode === 'storage' ? [] : undefined,
    };
    this.inventory = removeItemFromInventory(this.inventory, bpId, 1);
    this.structures.push(st);
    const mesh = createStructureModel(st.type, 1, this.mats);
    mesh.position.set(x, y, z);
    mesh.rotation.y = this.buildRotation;
    this.structureMeshes.set(st.id, mesh);
    this.scene.add(mesh);
    this.spawnBurst(x, y + 0.8, z, 0xc79557, 10, 3.2);
    this.audio.playBuild();
    this.missionsProgress.m_build_shelter = (this.missionsProgress.m_build_shelter ?? 0) + 1;
    this.checkMissions();
    this.pushToast(`Placed ${ITEMS[bpId]?.name ?? st.type}`, 'item');
    if (countItem(this.inventory, bpId) <= 0) {
      this.buildMode = null;
      this.syncBuildGhost();
    }
    this.emitHud();
  }

  private upgradeNearestStructure(): void {
    let best: PlacedStructure | null = null;
    let bestD = 5.5;
    for (const st of this.structures) {
      if (st.tier >= 2) continue;
      const d = Math.hypot(st.x - this.playerX, st.z - this.playerZ);
      if (d < bestD) {
        bestD = d;
        best = st;
      }
    }
    if (!best) return;
    const cost = BUILD_UPGRADE_COST[best.type];
    if (
      countItem(this.inventory, 'stone') < cost.stone ||
      countItem(this.inventory, 'wood') < cost.wood ||
      countItem(this.inventory, 'scrap') < cost.scrap
    ) {
      this.pushToast(`Upgrade needs ${cost.stone} stone, ${cost.wood} wood`, 'warn');
      this.emitHud();
      return;
    }
    this.inventory = removeItemFromInventory(this.inventory, 'stone', cost.stone);
    this.inventory = removeItemFromInventory(this.inventory, 'wood', cost.wood);
    this.inventory = removeItemFromInventory(this.inventory, 'scrap', cost.scrap);
    best.tier = 2;
    const oldMesh = this.structureMeshes.get(best.id);
    if (oldMesh) this.scene.remove(oldMesh);
    const newMesh = createStructureModel(best.type, 2, this.mats);
    newMesh.position.set(best.x, best.y, best.z);
    newMesh.rotation.y = best.rotY;
    this.structureMeshes.set(best.id, newMesh);
    this.scene.add(newMesh);
    this.audio.playBuild();
    this.spawnBurst(best.x, best.y + 1, best.z, 0x9aa3a6, 12, 3.5);
    this.pushToast('Upgraded structure to Reinforced Tier 2', 'quest');
    this.emitHud();
  }

  private performAttack(): void {
    if (this.swingCooldown > 0) return;
    this.isSitting = false;
    this.isSleeping = false;
    this.swingTimer = 0.36;
    this.swingCooldown = 0.44;
    this.audio.playSwing();

    const weaponId = this.equipment.weapon;
    const toolId = this.equipment.tool;
    const dmg = (weaponId ? ITEMS[weaponId]?.damage : toolId ? ITEMS[toolId]?.damage : 12) ?? 12;
    const harvestPow = (toolId ? ITEMS[toolId]?.harvestPower : 1) ?? 1;
    const fwdX = -Math.sin(this.cameraYaw);
    const fwdZ = -Math.cos(this.cameraYaw);

    // 1. Hit enemies
    for (const en of this.enemies) {
      if (en.state === 'dead') continue;
      const dx = en.x - this.playerX;
      const dz = en.z - this.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 4.2) continue;
      const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.01, dist);
      if (dot < 0.2 && dist > 2.2) continue;
      en.hp -= dmg;
      en.hitFlash = 0.14;
      this.hitstopTimer = 0.04;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
      en.x += (dx / Math.max(0.1, dist)) * 1.1;
      en.z += (dz / Math.max(0.1, dist)) * 1.1;
      this.spawnBurst(en.x, en.y + 1.2, en.z, 0xff7b42, 12, 4.2);
      this.audio.playChop();
      if (en.hp <= 0) {
        en.state = 'dead';
        en.koTimer = 0.45;
        en.respawnTimer = 80;
        this.kills++;
        this.inventory = addItemToInventory(this.inventory, 'scrap', 2).slots;
        this.inventory = addItemToInventory(this.inventory, 'fiber', 2).slots;
        this.pushToast('Defeated hostile creature (+2 Scrap, +2 Rope)', 'quest');
      }
      this.emitHud();
      return;
    }

    // 2. Hunt wildlife
    for (const an of this.animals) {
      if (an.state === 'dead' || an.species === 'bird') continue;
      const dx = an.x - this.playerX;
      const dz = an.z - this.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 4.2) continue;
      an.hp -= dmg;
      an.hitFlash = 0.12;
      this.audio.playChop();
      this.spawnBurst(an.x, an.y + 0.7, an.z, 0xd45b4a, 8, 3.2);
      if (an.species === 'deer' || an.species === 'rabbit' || an.species === 'fox') {
        an.state = 'flee';
        an.timer = 5;
      } else if (an.species === 'wolf' || an.species === 'bear') {
        an.state = 'chase';
        an.timer = 8;
      }
      if (an.hp <= 0) {
        an.state = 'dead';
        an.koTimer = 0.35;
        an.respawnTimer = 65;
        this.kills++;
        const yieldItem = an.species === 'fish' ? 'raw_fish' : 'raw_meat';
        const yieldQty = an.species === 'bear' ? 4 : an.species === 'deer' ? 3 : 2;
        this.inventory = addItemToInventory(this.inventory, yieldItem, yieldQty).slots;
        this.missionsProgress.s_hunt = (this.missionsProgress.s_hunt ?? 0) + 1;
        this.checkMissions();
        this.pushToast(`Hunted ${an.species}`, 'item', yieldQty);
      }
      this.emitHud();
      return;
    }

    // 3. Harvest trees
    for (const tr of this.trees) {
      if (tr.chopped) continue;
      const dist = Math.hypot(tr.x - this.playerX, tr.z - this.playerZ);
      if (dist > 4.2) continue;
      tr.hp -= harvestPow;
      this.harvests++;
      this.audio.playChop();
      this.spawnBurst(tr.x, tr.y + 1.4, tr.z, 0x8f5d32, 8, 3.0);
      const bonus = DIFFICULTY_PRESETS[this.difficulty].harvestYieldBonus;
      this.inventory = addItemToInventory(this.inventory, 'wood', 1 + bonus).slots;
      this.missionsProgress.m_gather_supplies = (this.missionsProgress.m_gather_supplies ?? 0) + 1 + bonus;
      if (tr.hp <= 0) {
        tr.chopped = true;
        _mat4.makeScale(0, 0, 0);
        this.treeTrunks.setMatrixAt(tr.index, _mat4);
        this.treeBoughs.setMatrixAt(tr.index, _mat4);
        this.treeCanopy1.setMatrixAt(tr.index, _mat4);
        this.treeCanopy2.setMatrixAt(tr.index, _mat4);
        this.treeCanopy3.setMatrixAt(tr.index, _mat4);
        [this.treeTrunks, this.treeBoughs, this.treeCanopy1, this.treeCanopy2, this.treeCanopy3].forEach((im) => {
          im.instanceMatrix.needsUpdate = true;
        });
        this.inventory = addItemToInventory(this.inventory, 'wood', 3).slots;
        this.inventory = addItemToInventory(this.inventory, 'leaves', 2).slots;
        this.pushToast('Felled pine tree (+3 Timber, +2 Leaves)', 'item');
      } else {
        this.pushToast('Chopped timber', 'item', 1 + bonus);
      }
      this.checkMissions();
      this.emitHud();
      return;
    }

    // 4. Mine rocks
    for (const rk of this.rocks) {
      if (rk.mined) continue;
      const dist = Math.hypot(rk.x - this.playerX, rk.z - this.playerZ);
      if (dist > 4.0) continue;
      rk.hp -= harvestPow;
      this.harvests++;
      this.audio.playMine();
      this.spawnBurst(rk.x, rk.y + 0.6, rk.z, 0x9aa2a6, 8, 3.2);
      const bonus = DIFFICULTY_PRESETS[this.difficulty].harvestYieldBonus;
      this.inventory = addItemToInventory(this.inventory, 'stone', 1 + bonus).slots;
      this.missionsProgress.m_gather_supplies = (this.missionsProgress.m_gather_supplies ?? 0) + 1 + bonus;
      if (rk.hp <= 0) {
        rk.mined = true;
        _mat4.makeScale(0, 0, 0);
        this.rockInstanced.setMatrixAt(rk.index, _mat4);
        this.rockInstanced.instanceMatrix.needsUpdate = true;
        this.inventory = addItemToInventory(this.inventory, 'stone', 3).slots;
        this.pushToast('Broke boulder (+3 River Stone)', 'item');
      } else {
        this.pushToast('Mined stone', 'item', 1 + bonus);
      }
      this.checkMissions();
      this.emitHud();
      return;
    }
  }

  private performInteract(): void {
    // 0. Talk to Maya if right beside her and no closer story trigger
    const distMaya = Math.hypot(this.companionX - this.playerX, this.companionZ - this.playerZ);

    // 1. Radio Tower ending trigger
    if (Math.hypot(this.playerX - 10, this.playerZ + 74) < 6.5) {
      if (countItem(this.inventory, 'signal_relay') >= 1 && !this.radioFixed) {
        this.radioFixed = true;
        this.inventory = removeItemFromInventory(this.inventory, 'signal_relay', 1);
        this.missionsProgress.m_craft_relay = 1;
        this.checkMissions();
        this.triggerEnding();
        return;
      } else {
        this.pushToast('Craft a Signal Relay (5 Scrap, 3 Stone, 3 Rope) to activate this tower.', 'quest');
        this.emitHud();
        return;
      }
    }

    // 2. Echo Cave Monolith ending trigger
    if (Math.hypot(this.playerX - 64, this.playerZ + 26) < 6.5) {
      const shards = countItem(this.inventory, 'relic_shard');
      if (shards >= 2 && !this.relicActivated) {
        this.relicActivated = true;
        this.inventory = removeItemFromInventory(this.inventory, 'relic_shard', 2);
        this.missionsProgress.s_monolith = 1;
        this.checkMissions();
        this.triggerEnding();
        return;
      } else {
        this.pushToast(`Echo Spire needs 2 Monolith Shards (${shards}/2 collected).`, 'quest');
        this.emitHud();
        return;
      }
    }

    // 3. Pickups & documents
    for (const p of this.pickups) {
      if (p.collected) continue;
      if (Math.hypot(p.x - this.playerX, p.z - this.playerZ) < 3.6) {
        this.collectTimer = 0.45;
        this.isSitting = false;
        this.isSleeping = false;
        p.collected = true;
        p.mesh.visible = false;
        p.respawnTimer = p.docId || p.kind === 'relic_shard' ? 999999 : 95;
        this.audio.playPickup();
        this.spawnBurst(p.x, p.y + 0.5, p.z, p.kind === 'relic_shard' ? 0x3ec9b6 : 0xe4b252, 8, 3);
        if (p.docId) {
          this.documentsFound.add(p.docId);
          this.missionsProgress.s_documents = this.documentsFound.size;
          const doc = DOCUMENTS.find((d) => d.id === p.docId);
          this.pushToast(`Document Found: ${doc?.title ?? p.docId}`, 'lore');
        } else {
          const added = addItemToInventory(this.inventory, p.itemId, p.qty);
          this.inventory = added.slots;
          if (['wood', 'stone', 'leaves'].includes(p.itemId)) {
            this.missionsProgress.m_gather_supplies = (this.missionsProgress.m_gather_supplies ?? 0) + p.qty;
          }
          this.pushToast(`Picked up ${ITEMS[p.itemId]?.name ?? p.itemId}`, 'item', p.qty);
        }
        this.checkMissions();
        this.emitHud();
        return;
      }
    }

    // 4. Doors, Storage Box, Shelter & Campfire quick action
    for (const st of this.structures) {
      const dist = Math.hypot(st.x - this.playerX, st.z - this.playerZ);
      if (dist < 4.2 && st.type === 'doorway') {
        st.doorOpen = !st.doorOpen;
        const m = this.structureMeshes.get(st.id);
        const hinge = m?.getObjectByName('doorHinge');
        if (hinge) hinge.rotation.y = st.doorOpen ? Math.PI * 0.52 : 0;
        this.audio.playBuild();
        return;
      }
      if (dist < 4.2 && st.type === 'storage') {
        if (!st.storedItems) st.storedItems = [];
        if (st.storedItems.length === 0) {
          // Stash 2 timber or stone safely for camp reserve
          if (countItem(this.inventory, 'wood') >= 2) {
            this.inventory = removeItemFromInventory(this.inventory, 'wood', 2);
            st.storedItems.push({ itemId: 'wood', qty: 2 });
            this.pushToast('Stored 2 Timber in Storage Box', 'item');
          } else {
            this.pushToast('Storage Box ready — carry extra Timber to stash inside.', 'quest');
          }
        } else {
          const item = st.storedItems.pop()!;
          this.inventory = addItemToInventory(this.inventory, item.itemId, item.qty).slots;
          this.pushToast(`Retrieved ${ITEMS[item.itemId]?.name ?? item.itemId} ×${item.qty}`, 'item');
        }
        this.audio.playPickup();
        this.emitHud();
        return;
      }
      if (dist < 4.8 && st.type === 'shelter') {
        this.startSleep();
        return;
      }
      if (dist < 4.2 && st.type === 'campfire') {
        if (countItem(this.inventory, 'raw_meat') > 0) {
          this.craft('r_cooked_meat');
        } else if (countItem(this.inventory, 'raw_fish') > 0) {
          this.craft('r_cooked_fish');
        } else if (countItem(this.inventory, 'leaves') >= 2 && countItem(this.inventory, 'wood') >= 1) {
          this.craft('r_clean_water');
        } else {
          this.vitals.warmth = Math.min(100, this.vitals.warmth + 15);
          this.toggleSit();
        }
        return;
      }
    }

    // 5. River / waterfall / ocean water interaction
    if (this.inWater || groundHeightAt(this.playerX, this.playerZ) < WATER_LEVEL + 1.2) {
      this.vitals.thirst = clamp(this.vitals.thirst + 26, 0, this.vitals.maxThirst);
      this.inventory = addItemToInventory(this.inventory, 'clean_water', 1).slots;
      this.audio.playPickup();
      this.pushToast('Collected fresh water (+26 Thirst, +1 Water Container)', 'heal');
      this.emitHud();
      return;
    }

    // 6. Talk with Maya if close and looking toward her
    if (distMaya < 3.2) {
      const line = this.talkToCompanion();
      this.pushToast(`${this.companionName}: "${line}"`, 'quest');
      return;
    }

    // 7. Fallback chop/mine
    this.performAttack();
  }

  private checkMissions(): void {
    const res = evaluateMissions(this.missionsProgress, this.missionsCompleted);
    this.missionsCompleted = res.completed;
    this.activeMissionId = res.activeId;
    res.newlyCompleted.forEach((id) => {
      this.pushToast('Mission Complete', 'quest');
      if (id === 'm_craft_relay') this.radioFixed = true;
    });
  }

  private triggerEnding(): void {
    const res = checkEndings({
      health: this.vitals.health,
      radioFixed: this.radioFixed,
      relicActivated: this.relicActivated,
    });
    if (!res.ending) return;
    this.ending = res.ending;
    this.endingSummary = res.summary;
    this.phase = 'gameover';
    document.body.dataset.state = 'gameover';
    document.exitPointerLock?.();
    this.keys.clear();
    if (res.ending === 'defeat') this.audio.playDefeat();
    else this.audio.playVictory();
    this.emitHud();
  }

  private pushToast(label: string, tone: PickupToast['tone'], qty?: number): void {
    const now = performance.now();
    this.toasts = this.toasts.filter((t) => t.expiresAt > now).slice(-3);
    this.toasts.push({
      id: this.nextToastId++,
      label,
      qty,
      tone,
      expiresAt: now + 3800,
    });
  }

  // ---- Main Simulation Loop ----
  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += rawDt;

    if (this.phase === 'title') {
      this.updateTitleCamera(rawDt);
      this.updateAtmosphere(rawDt);
      this.updateAmbientEntities(rawDt);
      this.playerAnimator.setState('idle');
      this.playerAnimator.update(rawDt);
      this.companionAnimator.setState('idle');
      this.companionAnimator.update(rawDt);
    } else if (this.phase === 'playing' && !this.modalPaused) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= rawDt;
      } else {
        this.playTimeSec += rawDt;
        this.updateAtmosphere(rawDt);
        this.updatePlayer(rawDt);
        this.updateCompanion(rawDt);
        this.updatePickups(rawDt);
        this.updateWildlife(rawDt);
        this.updateEnemies(rawDt);
        this.updateProjectiles(rawDt);
        this.updatePromptProjection();
      }
      this.updateParticles(rawDt);
      this.updateCamera(rawDt);
      this.damageFlash = Math.max(0, this.damageFlash - rawDt * 2.2);
      this.cameraTrauma = Math.max(0, this.cameraTrauma - rawDt * 1.8);

      this.hudEmitAccum += rawDt;
      if (this.hudEmitAccum >= 0.14) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    } else {
      this.updateCampfireFlames();
    }

    this.renderer.render(this.scene, this.camera);
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateTitleCamera(dt: number): void {
    this.titleOrbitAngle += dt * 0.07;
    const ox = Math.sin(this.titleOrbitAngle * 0.75) * 14;
    const oz = Math.cos(this.titleOrbitAngle * 0.75) * 8;
    this.camera.position.set(16 + ox, 16.5 + Math.sin(this.titleOrbitAngle) * 1.2, 86 + oz);
    this.camera.lookAt(-6, 5.2, 18);
  }

  private updateCampfireFlames(): void {
    const pulse = 0.88 + Math.sin(this.elapsed * 11) * 0.16;
    if (this.spawnCampfireFlame) {
      this.spawnCampfireFlame.scale.set(pulse, 0.9 + Math.sin(this.elapsed * 15) * 0.2, pulse);
    }
    this.structureMeshes.forEach((m) => {
      const fl = m.getObjectByName('flame');
      if (fl) fl.scale.set(pulse, 0.88 + Math.cos(this.elapsed * 13) * 0.18, pulse);
    });
    if (this.caveMonolith) {
      this.caveMonolith.rotation.y += 0.012;
      this.caveMonolith.position.y = 2.7 + Math.sin(this.elapsed * 2.1) * 0.22;
    }
    if (this.radioBeaconMesh) {
      const s = 0.85 + Math.abs(Math.sin(this.elapsed * 3.5)) * 0.4;
      this.radioBeaconMesh.scale.setScalar(s);
    }
  }

  private updateAtmosphere(dt: number): void {
    this.updateCampfireFlames();

    // Water & waterfall scrolling + wind grass shader updates
    this.waterUniforms.uTime.value = this.elapsed;
    this.grassUniforms.uTime.value = this.elapsed;
    this.grassUniforms.uWindStrength.value =
      this.weather === 'storm' ? 2.4 : this.weather === 'rain' ? 1.55 : 1.0;

    this.mats.waterBump.offset.x += dt * 0.028;
    this.mats.waterBump.offset.y += dt * 0.016;
    this.mats.waterfallTex.offset.y -= dt * 0.95;
    if (this.waterfallSplash) {
      const sp = 0.92 + Math.sin(this.elapsed * 6) * 0.15;
      this.waterfallSplash.scale.setScalar(sp);
    }

    // Drifting clouds
    for (const c of this.clouds) {
      c.group.position.x += c.speed * dt;
      if (c.group.position.x > 165) c.group.position.x = -165;
    }

    // Day/night cycle (accelerates smoothly while sleeping)
    if (this.phase === 'playing') {
      const clockSpeed = this.isSleeping ? 1.2 : 0.04;
      this.timeOfDay += dt * clockSpeed;
      if (this.timeOfDay >= 24) {
        this.timeOfDay -= 24;
        this.day++;
        this.pushToast(`Day ${this.day} dawned on the island`, 'quest');
      }
      if (this.weatherSetting === 'auto') {
        this.weatherTimer -= dt;
        if (this.weatherTimer <= 0) {
          this.weather = nextWeatherType(this.weather, this.day, Math.random());
          this.weatherTimer = 65 + Math.random() * 55;
        }
      }
    }

    const sunAngle = ((this.timeOfDay - 6) / 12) * Math.PI;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle) * 140;
    const sunZ = -58;
    this.sunDisc.position.set(sunX, sunY * 140, sunZ);
    this.moonDisc.position.set(-sunX, -sunY * 130, -sunZ);

    const dayFactor = clamp((sunY + 0.12) / 0.52, 0, 1);
    const duskFactor = Math.exp(-Math.pow((sunY - 0.08) / 0.18, 2));

    _skyFog.copy(_skyNight).lerp(_skyDay, dayFactor).lerp(_skyDusk, duskFactor * 0.58);
    if (this.weather === 'rain' || this.weather === 'storm') {
      _skyFog.lerp(_skyStorm, this.weather === 'storm' ? 0.68 : 0.42);
    }

    if (this.weather === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 0.85;
        this.lightningTimer = 10 + Math.random() * 14;
        this.audio.playThunder();
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.5);
    if (this.lightningFlash > 0) {
      _skyFog.lerp(_color.setHex(0xdbe8f5), this.lightningFlash * 0.55);
    }

    this.skyUniforms.uHorizonColor.value.copy(_skyFog);
    this.skyUniforms.uTopColor.value
      .setHex(0x09131e)
      .lerp(_skyTop, dayFactor)
      .lerp(_skyStorm, this.weather === 'storm' ? 0.6 : 0);
    this.skyUniforms.uSunDir.value.set(sunX, sunY * 140, sunZ).normalize();
    this.skyUniforms.uDayFactor.value = dayFactor;
    this.skyDome.position.set(this.playerX, 0, this.playerZ);

    (this.scene.background as THREE.Color).copy(_skyFog);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(_skyFog);
    const targetDensity =
      this.weather === 'fog' ? 0.015 : this.weather === 'storm' ? 0.0105 : this.weather === 'rain' ? 0.008 : 0.0034;
    fog.density += (targetDensity - fog.density) * Math.min(1, dt * 1.5);

    this.sunLight.position.set(this.playerX + sunX * 0.4, Math.max(12, sunY * 95), this.playerZ + 32);
    this.sunLight.target.position.set(this.playerX, 0, this.playerZ);
    this.sunLight.intensity = (0.28 + dayFactor * 1.68) * (this.weather === 'storm' ? 0.52 : 1) + this.lightningFlash * 2.5;
    this.sunLight.color.setHex(duskFactor > 0.35 ? 0xffbe88 : 0xffebd0);
    this.hemiLight.intensity = 0.28 + dayFactor * 0.4;
    (this.stars.material as THREE.PointsMaterial).opacity = clamp(1 - dayFactor * 1.8, 0, 0.85);

    // Rain
    const raining = this.weather === 'rain' || this.weather === 'storm';
    this.rainLines.visible = raining;
    if (raining) {
      this.rainLines.position.set(this.playerX, this.playerY, this.playerZ);
      const posAttr = this.rainGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const fallSpeed = this.weather === 'storm' ? 38 : 26;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= dt * fallSpeed;
        arr[i + 4] -= dt * fallSpeed;
        if (arr[i + 1] < -2) {
          arr[i + 1] += 24;
          arr[i + 4] += 24;
        }
      }
      posAttr.needsUpdate = true;
    }

    this.audio.setWeatherIntensity(
      this.weather === 'storm' ? 1.0 : this.weather === 'rain' ? 0.55 : 0,
      this.weather === 'storm' ? 0.9 : this.weather === 'fog' ? 0.35 : 0.15,
    );
  }

  private updateAmbientEntities(dt: number): void {
    this.animals.forEach((an) => {
      if (an.species === 'bird') {
        an.phase += dt * 0.4;
        an.x = an.homeX + Math.cos(an.phase) * 14;
        an.z = an.homeZ + Math.sin(an.phase) * 14;
        an.mesh.position.set(an.x, an.y + Math.sin(an.phase * 2) * 1.2, an.z);
        an.mesh.rotation.y = -an.phase;
        const wl = an.mesh.getObjectByName('wingL');
        const wr = an.mesh.getObjectByName('wingR');
        const flap = Math.sin(this.elapsed * 6.5 + an.phase) * 0.48;
        if (wl) wl.rotation.z = flap;
        if (wr) wr.rotation.z = -flap;
      }
    });
  }

  private updatePlayer(dt: number): void {
    if (this.keys.has('ArrowLeft')) this.cameraYaw += dt * 2.1;
    if (this.keys.has('ArrowRight')) this.cameraYaw -= dt * 2.1;

    let inX = this.virtualMoveX;
    let inZ = this.virtualMoveZ;
    if (this.keys.has('KeyA')) inX -= 1;
    if (this.keys.has('KeyD')) inX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inZ += 1;

    const inputLen = Math.hypot(inX, inZ);
    if (inputLen > 0.15) {
      this.isSitting = false;
      this.isSleeping = false;
    }
    if (inputLen > 1) {
      inX /= inputLen;
      inZ /= inputLen;
    }

    if (this.isSleeping) {
      this.sleepTimer -= dt;
      if (this.sleepTimer <= 0 || this.vitals.energy >= 99) {
        this.isSleeping = false;
        this.pushToast('Rested and energized for the day ahead.', 'heal');
      }
    }

    const sprinting =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualSprint) &&
      inputLen > 0.1 &&
      this.vitals.stamina > 2 &&
      !this.inWater;

    const groundH = groundHeightAt(this.playerX, this.playerZ);
    const slope = terrainSlopeAt(this.playerX, this.playerZ);
    this.inWater = groundH < WATER_LEVEL - 0.35;
    this.isClimbing = !this.inWater && slope > 0.62 && inputLen > 0.1;

    const speed = this.inWater ? 4.4 : sprinting ? 10.6 : this.isClimbing ? 4.6 : 6.4;
    const moveX = (this.isSleeping || this.isSitting)
      ? 0
      : (inX * Math.cos(this.cameraYaw) + inZ * Math.sin(this.cameraYaw)) * speed;
    const moveZ = (this.isSleeping || this.isSitting)
      ? 0
      : (-inX * Math.sin(this.cameraYaw) + inZ * Math.cos(this.cameraYaw)) * speed;

    const nextX = this.playerX + moveX * dt;
    const nextZ = this.playerZ + moveZ * dt;

    const distR = Math.hypot(nextX, nextZ);
    if (distR < WORLD_RADIUS + 8) {
      this.playerX = nextX;
      this.playerZ = nextZ;
    }

    if (inputLen > 0.1 && !this.isSitting && !this.isSleeping) {
      const targetYaw = Math.atan2(-moveX, -moveZ);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 11);
    }

    const targetGroundY = this.inWater ? WATER_LEVEL - 0.65 : groundHeightAt(this.playerX, this.playerZ);
    if (this.onGround || this.inWater) this.coyoteTimer = 0.1;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    if (this.jumpBufferTimer > 0) this.jumpBufferTimer -= dt;
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.playerVy = this.inWater ? 5.2 : 8.4;
      this.onGround = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
    }

    if (this.inWater) {
      this.playerVy += (targetGroundY - this.playerY) * 8 * dt;
      this.playerVy *= 0.85;
    } else {
      this.playerVy -= 21 * dt;
    }

    this.prevOnGround = this.onGround;
    this.playerY += this.playerVy * dt;
    if (this.playerY <= targetGroundY) {
      this.playerY = targetGroundY;
      if (!this.prevOnGround && this.playerVy < -3.5) {
        this.landTimer = 0.24;
      }
      this.playerVy = 0;
      this.onGround = true;
    }

    // Check campfire & shelter proximity + landmark discovery
    this.nearCampfire = false;
    this.nearShelter = false;
    for (const st of this.structures) {
      const d = Math.hypot(st.x - this.playerX, st.z - this.playerZ);
      if (st.type === 'campfire' && d < 10.5) this.nearCampfire = true;
      if (st.type === 'shelter' && d < 7.0) this.nearShelter = true;
    }

    LANDMARKS.forEach((lm) => {
      if (!this.landmarksFound.has(lm.id) && Math.hypot(lm.x - this.playerX, lm.z - this.playerZ) < lm.radius) {
        this.landmarksFound.add(lm.id);
        this.pushToast(`Discovered: ${lm.name}`, 'quest');
        if (lm.id === 'abandoned_village') {
          this.missionsProgress.m_find_village = 1;
          this.checkMissions();
        }
      }
    });

    const isNight = this.timeOfDay < 6 || this.timeOfDay >= 19.5;
    const zone = getZoneAt(this.playerX, this.playerZ, this.nearCampfire, isNight);
    const cloakBonus = this.equipment.clothing ? (ITEMS[this.equipment.clothing]?.warmthBonus ?? 0) : 0;
    const packBonus = this.equipment.pack ? (ITEMS[this.equipment.pack]?.warmthBonus ?? 0) : 0;

    this.vitals = stepVitals(this.vitals, dt, {
      difficulty: this.difficulty,
      sprinting,
      swimming: this.inWater,
      climbing: this.isClimbing,
      sitting: this.isSitting,
      sleeping: this.isSleeping,
      nearCampfire: this.nearCampfire || this.nearShelter,
      inSafeZone: zone.kind === 'safe',
      weather: this.weather,
      timeOfDay: this.timeOfDay,
      warmthBonus: cloakBonus + packBonus,
      hasPack: Boolean(this.equipment.pack),
      playerX: this.playerX,
      playerZ: this.playerZ,
    });

    if (this.vitals.health <= 0) {
      this.triggerEnding();
    }

    // Update position & AnimationMixer across all 12 character states
    const activeObj = this.getPlayerActiveObject();
    activeObj.position.set(this.playerX, this.playerY, this.playerZ);
    activeObj.rotation.y = this.playerYaw;

    const speedMag = Math.hypot(moveX, moveZ);
    if (speedMag > 0.2) {
      this.stepSoundDist += dt * speedMag;
      if (this.stepSoundDist > (sprinting ? 3.2 : 2.6) && (this.onGround || this.inWater)) {
        this.stepSoundDist = 0;
        this.audio.playFootstep(this.inWater);
      }
    }

    if (this.swingTimer > 0) this.swingTimer -= dt;
    if (this.swingCooldown > 0) this.swingCooldown -= dt;
    if (this.collectTimer > 0) this.collectTimer -= dt;
    if (this.landTimer > 0) this.landTimer -= dt;

    let anim: CharacterAnimState = 'idle';
    if (this.isSleeping) anim = 'sleep';
    else if (this.isSitting) anim = 'sit';
    else if (this.inWater) anim = 'swim';
    else if (this.swingTimer > 0) anim = 'interact';
    else if (this.collectTimer > 0) anim = 'collect';
    else if (!this.onGround && this.playerVy > 1.0) anim = 'jump';
    else if (!this.onGround && this.playerVy <= 1.0) anim = 'fall';
    else if (this.landTimer > 0) anim = 'land';
    else if (sprinting && speedMag > 0.8) anim = 'sprint';
    else if (speedMag > 6.6) anim = 'run';
    else if (speedMag > 0.25) anim = 'walk';

    this.playerAnimState = anim;
    this.playerAnimator.setState(anim, anim === 'interact' || anim === 'land' ? 0.08 : 0.16);
    this.playerAnimator.update(dt);

    // Update build placement preview ghost & validation tint
    if (this.buildMode) {
      const bp = this.getBuildPlacementPos();
      this.buildValid = this.isBuildPlacementValid(bp.x, bp.z, this.buildMode);
      this.syncBuildGhost(this.buildValid);
      if (this.buildGhost) {
        this.buildGhost.position.set(bp.x, bp.y, bp.z);
        this.buildGhost.rotation.y = this.buildRotation;
      }
    }
  }

  private updateCompanion(dt: number): void {
    const obj = this.getCompanionActiveObject();
    const distToPlayer = Math.hypot(this.playerX - this.companionX, this.playerZ - this.companionZ);
    let targetX = this.companionX;
    let targetZ = this.companionZ;
    let desiredSpeed = 0;

    // Locate nearest campfire
    let fireSt: PlacedStructure | null = null;
    let fireDist = 999;
    for (const st of this.structures) {
      if (st.type === 'campfire') {
        const d = Math.hypot(st.x - this.companionX, st.z - this.companionZ);
        if (d < fireDist) {
          fireDist = d;
          fireSt = st;
        }
      }
    }

    if (this.companionMode === 'stay') {
      this.companionSitting = false;
      this.companionGathering = false;
      desiredSpeed = 0;
    } else if (this.companionMode === 'sit') {
      this.companionGathering = false;
      if (fireSt) {
        const sx = fireSt.x + 1.9;
        const sz = fireSt.z + 1.4;
        const d = Math.hypot(sx - this.companionX, sz - this.companionZ);
        if (d > 0.65) {
          this.companionSitting = false;
          targetX = sx;
          targetZ = sz;
          desiredSpeed = 4.2;
        } else {
          this.companionSitting = true;
          this.companionYaw = Math.atan2(-(fireSt.x - this.companionX), -(fireSt.z - this.companionZ));
        }
      } else {
        this.companionSitting = true;
      }
    } else if (this.companionMode === 'gather') {
      this.companionSitting = false;
      if (distToPlayer > 26) {
        // Rejoin player if too far away
        this.companionGathering = false;
        targetX = this.playerX - Math.sin(this.playerYaw + 1.2) * 2.5;
        targetZ = this.playerZ - Math.cos(this.playerYaw + 1.2) * 2.5;
        desiredSpeed = 6.2;
      } else {
        let targetP = this.pickups.find((p) => p.id === this.companionTargetPickupId && !p.collected);
        if (!targetP) {
          let bestD = 36;
          for (const p of this.pickups) {
            if (p.collected || p.docId || p.kind === 'relic_shard') continue;
            const d = Math.hypot(p.x - this.companionX, p.z - this.companionZ);
            if (d < bestD) {
              bestD = d;
              targetP = p;
            }
          }
          this.companionTargetPickupId = targetP?.id ?? null;
        }
        if (targetP) {
          this.companionGathering = true;
          const d = Math.hypot(targetP.x - this.companionX, targetP.z - this.companionZ);
          if (d > 1.35) {
            targetX = targetP.x;
            targetZ = targetP.z;
            desiredSpeed = 5.0;
          } else {
            this.companionCollectTimer += dt;
            this.companionAnimator.setState('collect', 0.1);
            if (this.companionCollectTimer >= 0.55) {
              this.companionCollectTimer = 0;
              targetP.collected = true;
              targetP.mesh.visible = false;
              targetP.respawnTimer = 95;
              this.inventory = addItemToInventory(this.inventory, targetP.itemId, targetP.qty).slots;
              this.companionItemsGathered += targetP.qty;
              if (['wood', 'stone', 'leaves'].includes(targetP.itemId)) {
                this.missionsProgress.m_gather_supplies = (this.missionsProgress.m_gather_supplies ?? 0) + targetP.qty;
                this.checkMissions();
              }
              this.pushToast(
                `${this.companionName} gathered ${ITEMS[targetP.itemId]?.name ?? targetP.itemId}`,
                'item',
                targetP.qty,
              );
              this.companionTargetPickupId = null;
            }
            this.companionAnimator.update(dt);
            return;
          }
        } else {
          this.companionGathering = false;
        }
      }
    } else {
      // Follow mode
      this.companionGathering = false;
      const trailX = this.playerX + Math.cos(this.playerYaw) * 2.2 - Math.sin(this.playerYaw) * -1.4;
      const trailZ = this.playerZ - Math.sin(this.playerYaw) * 2.2 - Math.cos(this.playerYaw) * -1.4;
      const dTrail = Math.hypot(trailX - this.companionX, trailZ - this.companionZ);
      if (distToPlayer > 3.2 || dTrail > 2.6) {
        this.companionSitting = false;
        this.companionIdleAtFireTimer = 0;
        targetX = trailX;
        targetZ = trailZ;
        desiredSpeed = distToPlayer > 11 ? 9.2 : distToPlayer > 5.5 ? 6.0 : 4.2;
      } else if (fireSt && fireDist < 6.0 && this.playerAnimState === 'idle') {
        this.companionIdleAtFireTimer += dt;
        if (this.companionIdleAtFireTimer > 4.0) {
          this.companionSitting = true;
          this.companionYaw = Math.atan2(-(fireSt.x - this.companionX), -(fireSt.z - this.companionZ));
        }
      } else {
        this.companionSitting = false;
        this.companionIdleAtFireTimer = 0;
      }
    }

    let cState: CharacterAnimState = 'idle';
    if (this.companionSitting) {
      cState = 'sit';
    } else if (desiredSpeed > 0.1) {
      let dx = targetX - this.companionX;
      let dz = targetZ - this.companionZ;
      const len = Math.hypot(dx, dz);
      if (len > 0.05) {
        dx /= len;
        dz /= len;
        // Obstacle avoidance steer away from nearby trees/rocks
        for (const tr of this.trees) {
          if (tr.chopped) continue;
          const ox = this.companionX - tr.x;
          const oz = this.companionZ - tr.z;
          const od = Math.hypot(ox, oz);
          if (od < 2.2 && od > 0.05) {
            dx += (ox / od) * 1.3;
            dz += (oz / od) * 1.3;
          }
        }
        for (const rk of this.rocks) {
          if (rk.mined) continue;
          const ox = this.companionX - rk.x;
          const oz = this.companionZ - rk.z;
          const od = Math.hypot(ox, oz);
          if (od < 2.0 && od > 0.05) {
            dx += (ox / od) * 1.3;
            dz += (oz / od) * 1.3;
          }
        }
        const nLen = Math.hypot(dx, dz);
        if (nLen > 0.01) {
          dx /= nLen;
          dz /= nLen;
        }
        const nx = this.companionX + dx * desiredSpeed * dt;
        const nz = this.companionZ + dz * desiredSpeed * dt;
        this.companionX = nx;
        this.companionZ = nz;
        const tYaw = Math.atan2(-dx, -dz);
        let diff = tYaw - this.companionYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.companionYaw += diff * Math.min(1, dt * 10);
        this.companionWalkCycle += dt * desiredSpeed;
      }
      const inWater = groundHeightAt(this.companionX, this.companionZ) < WATER_LEVEL - 0.35;
      cState = inWater ? 'swim' : desiredSpeed > 7.5 ? 'run' : 'walk';
    }

    const ch = groundHeightAt(this.companionX, this.companionZ);
    this.companionY = Math.max(WATER_LEVEL - 0.55, ch);
    obj.position.set(this.companionX, this.companionY, this.companionZ);
    obj.rotation.y = this.companionYaw;

    this.companionAnimator.setState(cState, 0.16);
    this.companionAnimator.update(dt);
  }

  private updateCamera(dt: number): void {
    const shake = this.cameraTrauma * this.cameraTrauma;
    const sx = (Math.random() - 0.5) * shake * 0.45;
    const sy = (Math.random() - 0.5) * shake * 0.35;

    if (this.cameraMode === 'first') {
      const eyeY = this.playerY + (this.isSitting ? 1.15 : 1.72);
      _v1.set(this.playerX + sx, eyeY + sy, this.playerZ);
      this.camera.position.lerp(_v1, Math.min(1, dt * 18));
      const lookX = this.playerX - Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * 10;
      const lookY = eyeY - Math.sin(this.cameraPitch) * 10;
      const lookZ = this.playerZ - Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * 10;
      this.camera.lookAt(lookX, lookY, lookZ);
      this.getPlayerActiveObject().visible = false;
    } else {
      this.getPlayerActiveObject().visible = true;
      const targetY = this.playerY + (this.isSitting ? 1.15 : 1.65);
      const dirX = Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch);
      const dirY = Math.sin(this.cameraPitch);
      const dirZ = Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch);

      // Camera collision pullback against terrain & placed structures
      let effectiveDist = this.cameraZoom;
      const steps = 6;
      for (let i = 1; i <= steps; i++) {
        const d = (i / steps) * this.cameraZoom;
        const px = this.playerX + dirX * d;
        const pz = this.playerZ + dirZ * d;
        const py = targetY + 0.65 + dirY * d;
        const gh = groundHeightAt(px, pz) + 0.85;
        if (py < gh) {
          effectiveDist = Math.min(effectiveDist, Math.max(2.4, d - 0.4));
          break;
        }
        for (const st of this.structures) {
          if (st.type === 'wall' || st.type === 'shelter') {
            if (Math.hypot(px - st.x, pz - st.z) < 1.35 && py < st.y + 3.0) {
              effectiveDist = Math.min(effectiveDist, Math.max(2.6, d - 0.5));
              break;
            }
          }
        }
      }

      const camX = this.playerX + dirX * effectiveDist;
      const camZ = this.playerZ + dirZ * effectiveDist;
      const minY = groundHeightAt(camX, camZ) + 0.95;
      const camY = Math.max(minY, targetY + 0.65 + dirY * effectiveDist);
      _v1.set(camX + sx, camY + sy, camZ);
      this.camera.position.lerp(_v1, 1 - Math.exp(-11 * dt));
      this.camera.lookAt(this.playerX, targetY, this.playerZ);
    }
  }

  private updatePickups(dt: number): void {
    for (const p of this.pickups) {
      if (p.collected) {
        if (p.respawnTimer < 500) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            p.collected = false;
            p.mesh.visible = true;
          }
        }
        continue;
      }
      const spin = p.mesh.getObjectByName('spin');
      if (spin) spin.rotation.y += dt * 1.4;
    }
  }

  private updateWildlife(dt: number): void {
    const preset = DIFFICULTY_PRESETS[this.difficulty];
    for (const an of this.animals) {
      if (an.state === 'dead') {
        if (an.koTimer > 0) {
          an.koTimer -= dt;
          an.mesh.rotation.z += dt * 3.8;
          if (an.koTimer <= 0) an.mesh.visible = false;
        }
        an.respawnTimer -= dt;
        if (an.respawnTimer <= 0) {
          an.state = 'wander';
          an.hp = an.maxHp;
          an.x = an.homeX;
          an.z = an.homeZ;
          an.mesh.rotation.z = 0;
          an.mesh.visible = true;
        }
        continue;
      }

      if (an.species === 'bird') {
        an.phase += dt * 0.4;
        an.x = an.homeX + Math.cos(an.phase) * 14;
        an.z = an.homeZ + Math.sin(an.phase) * 14;
        an.mesh.position.set(an.x, an.y + Math.sin(an.phase * 2) * 1.2, an.z);
        an.mesh.rotation.y = -an.phase;
        const wl = an.mesh.getObjectByName('wingL');
        const wr = an.mesh.getObjectByName('wingR');
        const flap = Math.sin(this.elapsed * 6.5 + an.phase) * 0.48;
        if (wl) wl.rotation.z = flap;
        if (wr) wr.rotation.z = -flap;
        continue;
      }

      if (an.species === 'fish') {
        an.phase += dt * 1.2;
        an.x = an.homeX + Math.sin(an.phase) * 2.5;
        an.z = an.homeZ + Math.cos(an.phase * 0.7) * 3.5;
        an.mesh.position.set(an.x, WATER_LEVEL - 0.55 + Math.sin(an.phase * 2) * 0.08, an.z);
        an.mesh.rotation.y = Math.atan2(Math.cos(an.phase), -Math.sin(an.phase * 0.7));
        const tail = an.mesh.getObjectByName('tail');
        if (tail) tail.rotation.y = Math.sin(this.elapsed * 8) * 0.35;
        continue;
      }

      const distToPlayer = Math.hypot(this.playerX - an.x, this.playerZ - an.z);
      an.timer -= dt;

      if ((an.species === 'deer' || an.species === 'rabbit' || an.species === 'fox') && distToPlayer < 10) {
        an.state = 'flee';
        an.timer = 3;
      } else if ((an.species === 'wolf' || an.species === 'bear') && distToPlayer < 11 && !this.nearCampfire && Math.hypot(this.playerX, this.playerZ - 56) > 22) {
        an.state = 'chase';
        an.timer = 4;
      } else if (an.timer <= 0) {
        an.state = Math.random() > 0.35 ? 'wander' : 'idle';
        an.timer = 2.5 + Math.random() * 4;
        an.yaw = Math.random() * Math.PI * 2;
      }

      let moveSpeed = 0;
      if (an.state === 'flee') {
        an.yaw = Math.atan2(an.x - this.playerX, an.z - this.playerZ) + Math.PI;
        moveSpeed = an.species === 'rabbit' ? 5.6 : an.species === 'fox' ? 6.4 : 6.2;
      } else if (an.state === 'chase') {
        an.yaw = Math.atan2(an.x - this.playerX, an.z - this.playerZ);
        moveSpeed = (an.species === 'wolf' ? 5.2 : 3.9) * preset.enemySpeedMult;
        if (distToPlayer < 2.1 && an.timer < 3.4) {
          this.hurtPlayer((an.species === 'bear' ? 16 : 9) * preset.enemyDamageMult, an.species);
          an.timer = 4.2;
        }
      } else if (an.state === 'wander') {
        moveSpeed = an.species === 'rabbit' ? 1.8 : 1.5;
      }

      const nx = an.x - Math.sin(an.yaw) * moveSpeed * dt;
      const nz = an.z - Math.cos(an.yaw) * moveSpeed * dt;
      if (groundHeightAt(nx, nz) > WATER_LEVEL + 0.6 && Math.hypot(nx - an.homeX, nz - an.homeZ) < 28) {
        an.x = nx;
        an.z = nz;
      }
      an.y = groundHeightAt(an.x, an.z);
      an.mesh.position.set(
        an.x,
        an.y + (an.species === 'rabbit' && moveSpeed > 0.1 ? Math.abs(Math.sin(this.elapsed * 9)) * 0.25 : 0),
        an.z,
      );
      an.mesh.rotation.y = an.yaw;

      // Animate legs & tails on moving quadrupeds
      if (moveSpeed > 0.1) {
        let legIdx = 0;
        an.mesh.children.forEach((child) => {
          if (child.name === 'leg') {
            child.rotation.x = Math.sin(this.elapsed * (moveSpeed * 2.1) + legIdx * Math.PI) * 0.45;
            legIdx++;
          } else if (child.name === 'tail') {
            child.rotation.y = Math.sin(this.elapsed * 6) * 0.2;
          }
        });
      }
    }
  }

  private updateEnemies(dt: number): void {
    const preset = DIFFICULTY_PRESETS[this.difficulty];
    const isNight = this.timeOfDay < 6 || this.timeOfDay >= 19.5;
    const inSafe = getZoneAt(this.playerX, this.playerZ, this.nearCampfire, isNight).kind === 'safe';
    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualSprint;

    let activeTokens = 0;
    for (const e of this.enemies) if (e.hasToken && e.state !== 'dead') activeTokens++;

    for (const en of this.enemies) {
      if (en.state === 'dead') {
        en.hasToken = false;
        if (en.koTimer > 0) {
          en.koTimer -= dt;
          en.mesh.rotation.x += dt * 3.1;
          if (en.koTimer <= 0) en.mesh.visible = false;
        }
        en.respawnTimer -= dt;
        if (en.respawnTimer <= 0) {
          en.state = 'patrol';
          en.hp = en.maxHp;
          en.x = en.homeX;
          en.z = en.homeZ;
          en.mesh.rotation.set(0, 0, 0);
          en.mesh.visible = true;
        }
        continue;
      }

      const ring = en.mesh.getObjectByName('telegraphRing');
      const dx = this.playerX - en.x;
      const dz = this.playerZ - en.z;
      const dist = Math.hypot(dx, dz);

      const detection = computeEnemyAlert({
        distance: dist,
        playerSprinting: sprinting,
        playerSwinging: this.swingTimer > 0,
        isNight,
        inLineOfSight: dist < 24,
        difficulty: this.difficulty,
        playerInSafeZone: inSafe,
      });

      if (en.state === 'patrol') {
        if (ring) ring.visible = false;
        if (detection.alerted) {
          en.state = 'alert';
          en.stateTimer = 0.6;
        } else {
          en.phase += dt * 0.45;
          en.x = en.homeX + Math.sin(en.phase) * 7.5;
          en.z = en.homeZ + Math.cos(en.phase * 0.8) * 6.5;
          en.yaw = Math.atan2(-Math.cos(en.phase), Math.sin(en.phase * 0.8));
        }
      } else if (en.state === 'alert') {
        if (inSafe || dist > 32) {
          en.state = 'patrol';
          en.hasToken = false;
        } else {
          en.yaw = Math.atan2(-dx, -dz);
          if (en.archetype === 'weeper') {
            const sp = 3.2 * preset.enemySpeedMult;
            if (dist > 12) {
              en.x += (dx / dist) * sp * dt;
              en.z += (dz / dist) * sp * dt;
            } else if (dist < 7) {
              en.x -= (dx / dist) * sp * 0.7 * dt;
              en.z -= (dz / dist) * sp * 0.7 * dt;
            }
            if (dist < 16 && activeTokens < 2 && en.stateTimer <= 0) {
              en.hasToken = true;
              activeTokens++;
              en.state = 'windup';
              en.stateTimer = 0.55;
              this.audio.playEnemyTelegraph();
            }
          } else {
            const sp = (en.archetype === 'brute' ? 3.5 : 4.6) * preset.enemySpeedMult;
            if (dist > 2.2) {
              en.x += (dx / dist) * sp * dt;
              en.z += (dz / dist) * sp * dt;
            }
            const attackRange = en.archetype === 'brute' ? 5.5 : 2.9;
            if (dist < attackRange && activeTokens < 2 && en.stateTimer <= 0) {
              en.hasToken = true;
              activeTokens++;
              en.state = 'windup';
              en.stateTimer = en.archetype === 'brute' ? 0.65 : 0.42;
              this.audio.playEnemyTelegraph();
            }
          }
          en.stateTimer -= dt;
        }
      } else if (en.state === 'windup') {
        en.yaw = Math.atan2(-dx, -dz);
        if (ring) {
          ring.visible = true;
          ring.scale.setScalar(0.8 + Math.sin(this.elapsed * 22) * 0.16);
        }
        en.stateTimer -= dt;
        if (en.stateTimer <= 0) {
          en.state = 'attack';
          en.stateTimer = 0.25;
          if (ring) ring.visible = false;
          if (en.archetype === 'weeper') {
            this.spawnSporeBolt(en.x, en.y + 1.6, en.z, this.playerX, this.playerY + 1.2, this.playerZ);
          } else if (en.archetype === 'brute') {
            en.x += (dx / Math.max(0.1, dist)) * 3.1;
            en.z += (dz / Math.max(0.1, dist)) * 3.1;
            if (Math.hypot(this.playerX - en.x, this.playerZ - en.z) < 3.4) {
              this.hurtPlayer(19 * preset.enemyDamageMult, 'Obsidian Brute');
            }
          } else if (dist < 3.2) {
            this.hurtPlayer(12 * preset.enemyDamageMult, 'Hollow Stalker');
          }
        }
      } else if (en.state === 'attack') {
        en.stateTimer -= dt;
        if (en.stateTimer <= 0) {
          en.state = 'recover';
          en.stateTimer = 0.9;
          en.hasToken = false;
        }
      } else if (en.state === 'recover') {
        en.stateTimer -= dt;
        if (en.stateTimer <= 0) en.state = 'alert';
      }

      en.y = groundHeightAt(en.x, en.z);
      en.mesh.position.set(en.x, en.y, en.z);
      en.mesh.rotation.y = en.yaw;
      if (en.hitFlash > 0) {
        en.hitFlash -= dt;
        en.mesh.scale.setScalar(1.0 + en.hitFlash * 0.6);
      } else {
        en.mesh.scale.setScalar(1.0);
      }
    }
  }

  private spawnSporeBolt(x: number, y: number, z: number, tx: number, ty: number, tz: number): void {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), this.mats.glowTeal);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    _v1.set(tx - x, ty - y, tz - z).normalize().multiplyScalar(13.5);
    this.projectiles.push({ mesh, x, y, z, vx: _v1.x, vy: _v1.y, vz: _v1.z, life: 3.0 });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;
      pr.mesh.position.set(pr.x, pr.y, pr.z);
      const d = Math.hypot(pr.x - this.playerX, pr.z - this.playerZ);
      if (d < 1.15 && Math.abs(pr.y - (this.playerY + 1.1)) < 1.4) {
        this.hurtPlayer(11 * DIFFICULTY_PRESETS[this.difficulty].enemyDamageMult, 'Spore Weeper');
        pr.life = 0;
      }
      if (pr.life <= 0) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private hurtPlayer(amount: number, source: string): void {
    this.isSleeping = false;
    this.isSitting = false;
    this.vitals.health = clamp(this.vitals.health - amount, 0, this.vitals.maxHealth);
    this.damageFlash = 0.8;
    this.hurtBy = source;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.55);
    this.audio.playHurt();
    this.emitHud();
    if (this.vitals.health <= 0) {
      this.triggerEnding();
    }
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= 12 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const sc = p.size * (p.life / p.maxLife);
      _scale.setScalar(sc);
      _quat.identity();
      _mat4.compose(_v1.set(p.x, p.y, p.z), _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updatePromptProjection(): void {
    let prompt: InteractionPrompt | null = null;
    const project = (wx: number, wy: number, wz: number, label: string, key = 'E', detail?: string) => {
      _v2.set(wx, wy, wz).project(this.camera);
      const visible = _v2.z >= -1 && _v2.z <= 1;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      prompt = {
        label,
        detail,
        key,
        screenX: (_v2.x * 0.5 + 0.5) * w,
        screenY: (-_v2.y * 0.5 + 0.5) * h,
        visible,
      };
    };

    if (Math.hypot(this.playerX - 10, this.playerZ + 74) < 6.5) {
      project(10, groundHeightAt(10, -74) + 3.2, -74, 'North Ridge Tower', 'E', countItem(this.inventory, 'signal_relay') > 0 ? 'Install Signal Relay' : 'Requires Signal Relay');
    } else if (Math.hypot(this.playerX - 64, this.playerZ + 26) < 6.5) {
      const shards = countItem(this.inventory, 'relic_shard');
      project(64, groundHeightAt(64, -26) + 3.2, -26, 'Echo Monolith', 'E', `Shards ${shards}/2`);
    } else {
      for (const p of this.pickups) {
        if (!p.collected && Math.hypot(p.x - this.playerX, p.z - this.playerZ) < 4.1) {
          const title = p.docId
            ? DOCUMENTS.find((d) => d.id === p.docId)?.title ?? 'Document'
            : `${ITEMS[p.itemId]?.name ?? p.itemId} ×${p.qty}`;
          project(p.x, p.y + 1.1, p.z, title, 'E', 'Collect');
          break;
        }
      }
      if (!prompt) {
        for (const st of this.structures) {
          if (Math.hypot(st.x - this.playerX, st.z - this.playerZ) < 4.4) {
            if (st.type === 'campfire') {
              project(st.x, st.y + 1.3, st.z, 'Campfire', 'E', 'Cook / Sit [T Sleep]');
              break;
            }
            if (st.type === 'shelter') {
              project(st.x, st.y + 2.0, st.z, 'Wooden Shelter', 'E', 'Sleep & Rest');
              break;
            }
            if (st.type === 'storage') {
              project(st.x, st.y + 1.2, st.z, 'Storage Box', 'E', st.storedItems?.length ? 'Retrieve Supplies' : 'Stash Supplies');
              break;
            }
            if (st.type === 'doorway') {
              project(st.x, st.y + 1.8, st.z, st.doorOpen ? 'Close Door' : 'Open Door', 'E', st.tier === 1 ? 'U to upgrade' : undefined);
              break;
            }
          }
        }
      }
      if (!prompt && Math.hypot(this.companionX - this.playerX, this.companionZ - this.playerZ) < 3.0) {
        project(this.companionX, this.companionY + 1.9, this.companionZ, this.companionName, 'E', 'Talk [G Menu]');
      }
      if (!prompt) {
        for (const tr of this.trees) {
          if (!tr.chopped && Math.hypot(tr.x - this.playerX, tr.z - this.playerZ) < 4.2) {
            project(tr.x, tr.y + 2.2, tr.z, 'Pine Tree', 'Click / F', 'Chop Timber');
            break;
          }
        }
      }
      if (!prompt) {
        for (const rk of this.rocks) {
          if (!rk.mined && Math.hypot(rk.x - this.playerX, rk.z - this.playerZ) < 4.0) {
            project(rk.x, rk.y + 1.4, rk.z, 'Basalt Boulder', 'Click / F', 'Mine Stone');
            break;
          }
        }
      }
    }
    this.currentPrompt = prompt;
  }

  private emitHud(): void {
    const isNight = this.timeOfDay < 6 || this.timeOfDay >= 19.5;
    const zone = getZoneAt(this.playerX, this.playerZ, this.nearCampfire || this.nearShelter, isNight);
    const now = performance.now();
    this.toasts = this.toasts.filter((t) => t.expiresAt > now);

    const minimapEntities: MinimapEntity[] = [];
    LANDMARKS.forEach((lm) => minimapEntities.push({ x: lm.x, z: lm.z, kind: 'landmark', label: lm.name }));
    this.structures.forEach((st) => minimapEntities.push({ x: st.x, z: st.z, kind: 'structure' }));
    this.pickups.forEach((p) => {
      if (!p.collected && (p.docId || p.kind === 'relic_shard')) {
        minimapEntities.push({ x: p.x, z: p.z, kind: 'doc' });
      }
    });
    this.animals.forEach((an) => {
      if (an.state !== 'dead' && an.species !== 'bird' && an.species !== 'fish') {
        minimapEntities.push({ x: an.x, z: an.z, kind: 'wildlife' });
      }
    });
    this.enemies.forEach((en) => {
      if (en.state !== 'dead') {
        minimapEntities.push({ x: en.x, z: en.z, kind: 'enemy' });
      }
    });
    minimapEntities.push({ x: this.companionX, z: this.companionZ, kind: 'companion', label: this.companionName });
    this.customMarkers.forEach((m) => minimapEntities.push({ x: m.x, z: m.z, kind: 'marker', label: m.label }));

    this.onHudUpdate({
      phase: this.phase,
      ending: this.ending,
      endingSummary: this.endingSummary,
      vitals: { ...this.vitals },
      day: this.day,
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      weatherSetting: this.weatherSetting,
      zoneLabel: zone.label,
      zoneKind: zone.kind,
      inWater: this.inWater,
      isClimbing: this.isClimbing,
      isSitting: this.isSitting,
      isSleeping: this.isSleeping,
      nearCampfire: this.nearCampfire || this.nearShelter,
      cameraMode: this.cameraMode,
      cameraZoom: this.cameraZoom,
      difficulty: this.difficulty,
      playerX: this.playerX,
      playerY: this.playerY,
      playerZ: this.playerZ,
      playerYaw: this.cameraYaw,
      playerAnim: this.playerAnimState,
      inventory: this.inventory,
      equipment: { ...this.equipment },
      hotbarIndex: this.hotbarIndex,
      buildMode: this.buildMode,
      buildRotation: this.buildRotation,
      buildValid: this.buildValid,
      structures: this.structures,
      documentsFound: Array.from(this.documentsFound),
      landmarksFound: Array.from(this.landmarksFound),
      customMarkers: [...this.customMarkers],
      companion: {
        name: this.companionName,
        mode: this.companionMode,
        x: this.companionX,
        z: this.companionZ,
        distance: Math.round(Math.hypot(this.companionX - this.playerX, this.companionZ - this.playerZ)),
        isSitting: this.companionSitting,
        isGathering: this.companionGathering,
        lastLine: this.companionLastLine,
        itemsGathered: this.companionItemsGathered,
      },
      missionsProgress: { ...this.missionsProgress },
      missionsCompleted: [...this.missionsCompleted],
      activeMissionId: this.activeMissionId,
      kills: this.kills,
      harvests: this.harvests,
      playTimeSec: this.playTimeSec,
      prompt: this.currentPrompt,
      toasts: [...this.toasts],
      muted: this.audio.isMuted(),
      hasSave: this.hasSavedGame(),
      saveStatusText: this.saveStatusText,
      minimapEntities,
      radioFixed: this.radioFixed,
      relicActivated: this.relicActivated,
      lookSensitivity: this.lookSensitivity,
      damageFlash: this.damageFlash,
      hurtBy: this.hurtBy,
      pointerLocked: this.pointerLocked,
      touchControlsEnabled: this.touchControlsEnabled,
      customPlayerModelName: this.customPlayerModelName,
      customCompanionModelName: this.customCompanionModelName,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('mousedown', this.handlePointerDown);
    window.removeEventListener('mouseup', this.handlePointerUp);
    window.removeEventListener('mousemove', this.handlePointerMove);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('visibilitychange', this.handleBlur);
    this.playerAnimator.dispose();
    this.companionAnimator.dispose();
    this.mats.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
