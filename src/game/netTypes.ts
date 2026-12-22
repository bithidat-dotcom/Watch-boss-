import type { AuraRosterId } from './roster';
import type { AmmoType, ArmorLevel, HealDef } from './weapons';

export type StanceType = 'stand' | 'sit' | 'lay' | 'roll' | 'jump' | 'swim' | 'drive';

export type AnimClipState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'fast_run'
  | 'sprint'
  | 'jump'
  | 'fall'
  | 'land'
  | 'sit'
  | 'lay'
  | 'roll'
  | 'swim'
  | 'gun_hold'
  | 'gun_aim'
  | 'gunplay'
  | 'reloading'
  | 'hit_reaction'
  | 'bat_swing'
  | 'drive'
  | 'interact'
  | 'collect'
  | 'sleep';

export type MatchPhase = 'lobby' | 'playing' | 'ended';

export type MapMode = 'islands_br' | 'friendly' | 'explore';

export type ServerType = 'private' | 'public';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface PlayerProfileSummary {
  playerId: string;
  username: string;
  online: boolean;
  roomCode: string | null;
  roomName: string | null;
}

export interface RoomSummary {
  id: string;
  code: string;
  name: string;
  hostName: string;
  players: number;
  maxPlayers: number;
  botsCount: number;
  serverType: ServerType;
  hasPassword: boolean;
  phase: MatchPhase;
  mode: MapMode;
}

export interface RoomPlayerMeta {
  id: string;
  playerId: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  character: 'eldreda' | 'soldier';
  rosterId: AuraRosterId;
  weaponId: string;
  kills: number;
  alive: boolean;
}

export interface PlayerNetState {
  id: string;
  playerId: string;
  name: string;
  isBot: boolean;
  character: 'eldreda' | 'soldier';
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
  stance: StanceType;
  anim: AnimClipState;
  weaponId: string;
  firing: boolean;
  reloading: boolean;
  hp: number;
  maxHp: number;
  boost: number;
  vestLv: ArmorLevel;
  vestDur: number;
  helmetLv: ArmorLevel;
  helmetDur: number;
  alive: boolean;
  deadAt?: number;
  kills: number;
  damageDealt: number;
  vehicleId: string | null;
}

export type LootKind = 'weapon' | 'ammo' | 'vest' | 'helmet' | 'heal';

export interface LootNetState {
  id: string;
  kind: LootKind;
  itemId: string;
  level?: 1 | 2 | 3;
  qty: number;
  x: number;
  y: number;
  z: number;
  picked: boolean;
}

export type VehicleKind =
  | 'buggy'
  | 'suv'
  | 'pickup'
  | 'coupe'
  | 'ford_transit'
  | 'vaz_2101'
  | 'ural_4320'
  | 'chevy_optra'
  | 'chevy_cobalt'
  | 'chevy_trailblazer'
  | 'chevy_tahoe'
  | 'chevy_silverado';

export interface VehicleNetState {
  id: string;
  kind: VehicleKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  hp: number;
  maxHp: number;
  driverId: string | null;
  color: number;
}

export interface ZoneState {
  enabled: boolean;
  phase: number;
  centerX: number;
  centerZ: number;
  currentRadius: number;
  targetCenterX: number;
  targetCenterZ: number;
  targetRadius: number;
  timeRemainingSec: number;
  shrinking: boolean;
  damagePerSec: number;
}

export interface KillFeedEntry {
  id: number;
  killerName: string;
  victimName: string;
  weaponName: string;
  headshot: boolean;
  timestamp: number;
}

export interface RoomFullSnapshot {
  id: string;
  code: string;
  name: string;
  serverType: ServerType;
  hasPassword: boolean;
  phase: MatchPhase;
  mode: MapMode;
  maxPlayers: number;
  botsCount: number;
  hostId: string;
  players: RoomPlayerMeta[];
  winnerId: string | null;
  winnerName: string | null;
  zone: ZoneState;
  aliveCount: number;
  totalCombatants: number;
}

export interface MatchResultSummary {
  placement: number;
  total: number;
  kills: number;
  damage: number;
  won: boolean;
  winnerName: string;
  survivalSec: number;
}

export type ClientMsg =
  | { type: 'list_rooms' }
  | { type: 'register_profile'; playerId?: string; username: string }
  | { type: 'search_player'; query: string }
  | { type: 'create_room'; name: string; playerName: string; playerId?: string; maxPlayers: number; serverType: ServerType; password?: string; mode: MapMode; character: 'eldreda' | 'soldier'; rosterId?: AuraRosterId; weaponId?: string }
  | { type: 'join_room'; roomIdOrCode: string; playerName: string; playerId?: string; password?: string; character: 'eldreda' | 'soldier'; rosterId?: AuraRosterId; weaponId?: string }
  | { type: 'sync_firebase_room'; roomId: string; code: string; name: string; serverType: ServerType; hasPassword: boolean; mode: MapMode; maxPlayers: number; isHost: boolean; playerName: string; playerId?: string; character: 'eldreda' | 'soldier'; rosterId?: AuraRosterId; weaponId?: string }
  | { type: 'update_lobby_loadout'; rosterId: AuraRosterId; weaponId: string }
  | { type: 'leave_room' }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'start_match' }
  | { type: 'restart_room' }
  | { type: 'player_state'; state: Omit<PlayerNetState, 'id' | 'playerId' | 'name' | 'isBot' | 'hp' | 'maxHp' | 'alive' | 'deadAt' | 'kills' | 'damageDealt'> }
  | { type: 'shoot'; weaponId: string; ox: number; oy: number; oz: number; dx: number; dy: number; dz: number; targetId?: string; headshot?: boolean; hitDist?: number }
  | { type: 'pickup_loot'; lootId: string }
  | { type: 'use_heal'; healId: HealDef['id'] }
  | { type: 'vehicle_enter'; vehicleId: string }
  | { type: 'vehicle_exit'; x: number; y: number; z: number }
  | { type: 'vehicle_update'; vehicleId: string; x: number; y: number; z: number; yaw: number; speed: number }
  | { type: 'vehicle_roadkill'; vehicleId: string; targetId: string; speed: number };

export type ServerMsg =
  | { type: 'welcome'; clientId: string }
  | { type: 'profile_registered'; playerId: string; username: string }
  | { type: 'search_results'; query: string; results: PlayerProfileSummary[] }
  | { type: 'room_list'; rooms: RoomSummary[] }
  | { type: 'error'; message: string }
  | { type: 'room_joined'; room: RoomFullSnapshot; youId: string }
  | { type: 'room_updated'; room: RoomFullSnapshot }
  | { type: 'match_started'; room: RoomFullSnapshot; entities: PlayerNetState[]; loot: LootNetState[]; vehicles: VehicleNetState[] }
  | { type: 'world_tick'; entities: PlayerNetState[]; vehicles: VehicleNetState[]; zone: ZoneState; aliveCount: number }
  | { type: 'shot_fx'; shooterId: string; weaponId: string; ox: number; oy: number; oz: number; dx: number; dy: number; dz: number }
  | { type: 'blood_fx'; x: number; y: number; z: number; headshot: boolean }
  | { type: 'hit_confirm'; targetId: string; damage: number; headshot: boolean; killed: boolean }
  | { type: 'you_damaged'; amount: number; byName: string; vestLv: ArmorLevel; vestDur: number; helmetLv: ArmorLevel; helmetDur: number; hp: number }
  | { type: 'kill_feed'; entry: KillFeedEntry }
  | { type: 'loot_picked'; lootId: string; byId: string; ammoType?: AmmoType; itemId: string; kind: LootKind; level?: 1 | 2 | 3; qty: number }
  | { type: 'match_ended'; winnerId: string | null; winnerName: string; placements: Array<{ id: string; name: string; kills: number; damage: number; placement: number }> };
