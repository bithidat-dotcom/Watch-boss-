export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type ActiveModal =
  | 'none'
  | 'inventory'
  | 'crafting'
  | 'map'
  | 'journal'
  | 'companion'
  | 'settings';

export type CameraMode = 'third' | 'first';

export type Difficulty = 'explorer' | 'survivor' | 'hardcore';

export type WeatherType = 'sunny' | 'fog' | 'rain' | 'storm';

export type WeatherSetting = 'auto' | WeatherType;

export type EndingType = 'rescue' | 'ascension' | 'defeat' | null;

export type ItemCategory =
  | 'resource'
  | 'food'
  | 'water'
  | 'tool'
  | 'weapon'
  | 'clothing'
  | 'buildable'
  | 'medical'
  | 'story';

export type EquipSlot = 'tool' | 'weapon' | 'clothing' | 'pack';

export type BuildPieceType =
  | 'floor'
  | 'wall'
  | 'doorway'
  | 'roof'
  | 'campfire'
  | 'storage'
  | 'shelter';

export type AnimalSpecies = 'deer' | 'rabbit' | 'fox' | 'wolf' | 'bear' | 'bird' | 'fish';

export type EnemyArchetype = 'stalker' | 'weeper' | 'brute';

export type CompanionMode = 'follow' | 'stay' | 'gather' | 'sit';

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'fall'
  | 'land'
  | 'sit'
  | 'sleep'
  | 'collect'
  | 'interact'
  | 'swim';

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  description: string;
  maxStack: number;
  icon: string;
  color: string;
  equipSlot?: EquipSlot;
  buildPiece?: BuildPieceType;
  heal?: number;
  hungerRestore?: number;
  thirstRestore?: number;
  staminaRestore?: number;
  energyRestore?: number;
  damage?: number;
  harvestPower?: number;
  warmthBonus?: number;
  extraSlots?: number;
}

export interface InventorySlot {
  itemId: string;
  qty: number;
}

export interface RecipeIngredient {
  itemId: string;
  qty: number;
}

export interface RecipeDef {
  id: string;
  outputId: string;
  outputQty: number;
  category: 'tools' | 'survival' | 'cooking' | 'building' | 'story';
  requiresCampfire?: boolean;
  ingredients: RecipeIngredient[];
  label?: string;
}

export interface Vitals {
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  hunger: number;
  maxHunger: number;
  thirst: number;
  maxThirst: number;
  energy: number;
  maxEnergy: number;
  warmth: number;
  temperatureC: number;
}

export interface PlacedStructure {
  id: string;
  type: BuildPieceType;
  x: number;
  y: number;
  z: number;
  rotY: number;
  tier: 1 | 2;
  doorOpen?: boolean;
  storedItems?: InventorySlot[];
}

export interface DocumentDef {
  id: string;
  title: string;
  locationName: string;
  author: string;
  body: string;
  x: number;
  z: number;
}

export interface MissionDef {
  id: string;
  type: 'main' | 'side';
  title: string;
  objective: string;
  targetCount: number;
  rewardText: string;
}

export interface LandmarkDef {
  id: string;
  name: string;
  kind: 'safe' | 'landmark' | 'danger' | 'village' | 'cave' | 'water' | 'snow' | 'camp';
  x: number;
  z: number;
  radius: number;
}

export interface CustomMarker {
  id: string;
  label: string;
  x: number;
  z: number;
  color: string;
}

export interface CompanionSnapshot {
  name: string;
  mode: CompanionMode;
  x: number;
  z: number;
  distance: number;
  isSitting: boolean;
  isGathering: boolean;
  lastLine: string;
  itemsGathered: number;
}

export interface PickupToast {
  id: number;
  label: string;
  qty?: number;
  tone: 'item' | 'lore' | 'quest' | 'warn' | 'heal';
  expiresAt: number;
}

export interface InteractionPrompt {
  label: string;
  detail?: string;
  key: string;
  screenX: number;
  screenY: number;
  visible: boolean;
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'wildlife' | 'enemy' | 'structure' | 'doc' | 'pickup' | 'landmark' | 'companion' | 'marker';
  label?: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  ending: EndingType;
  endingSummary: string;
  vitals: Vitals;
  day: number;
  timeOfDay: number; // 0..24
  weather: WeatherType;
  weatherSetting: WeatherSetting;
  zoneLabel: string;
  zoneKind: 'safe' | 'wild' | 'danger';
  inWater: boolean;
  isClimbing: boolean;
  isSitting: boolean;
  isSleeping: boolean;
  nearCampfire: boolean;
  cameraMode: CameraMode;
  cameraZoom: number;
  difficulty: Difficulty;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  playerAnim: CharacterAnimState;
  inventory: (InventorySlot | null)[];
  equipment: Record<EquipSlot, string | null>;
  hotbarIndex: number;
  buildMode: BuildPieceType | null;
  buildRotation: number;
  buildValid: boolean;
  structures: PlacedStructure[];
  documentsFound: string[];
  landmarksFound: string[];
  customMarkers: CustomMarker[];
  companion: CompanionSnapshot;
  missionsProgress: Record<string, number>;
  missionsCompleted: string[];
  activeMissionId: string;
  kills: number;
  harvests: number;
  playTimeSec: number;
  prompt: InteractionPrompt | null;
  toasts: PickupToast[];
  muted: boolean;
  hasSave: boolean;
  saveStatusText: string;
  minimapEntities: MinimapEntity[];
  radioFixed: boolean;
  relicActivated: boolean;
  lookSensitivity: number;
  damageFlash: number;
  hurtBy: string;
  pointerLocked: boolean;
  touchControlsEnabled: boolean;
  customPlayerModelName: string | null;
  customCompanionModelName: string | null;
}

export interface SaveData {
  version: number;
  timestamp: number;
  difficulty: Difficulty;
  day: number;
  timeOfDay: number;
  weather: WeatherType;
  vitals: Vitals;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  inventory: (InventorySlot | null)[];
  equipment: Record<EquipSlot, string | null>;
  structures: PlacedStructure[];
  documentsFound: string[];
  landmarksFound: string[];
  customMarkers?: CustomMarker[];
  companionMode?: CompanionMode;
  companionX?: number;
  companionZ?: number;
  missionsProgress: Record<string, number>;
  missionsCompleted: string[];
  kills: number;
  harvests: number;
  playTimeSec: number;
  radioFixed: boolean;
  relicActivated: boolean;
}
