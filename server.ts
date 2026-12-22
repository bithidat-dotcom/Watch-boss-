import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  ClientMsg,
  KillFeedEntry,
  LootNetState,
  MapMode,
  MatchPhase,
  PlayerNetState,
  PlayerProfileSummary,
  RoomFullSnapshot,
  RoomPlayerMeta,
  RoomSummary,
  ServerMsg,
  ServerType,
  VehicleKind,
  VehicleNetState,
  ZoneState,
} from './src/game/netTypes';
import { AURA_ROSTER_BY_ID, DEFAULT_ROSTER_ID, type AuraRosterId } from './src/game/roster';
import { CAMP_TENT_SITES, CONCRETE_BUILDING_SITES, HOUSE_SITES, ROAD_SEGMENTS, WORLD_RADIUS, surfaceHeightAt } from './src/game/terrain';
import {
  AMMO_TYPES,
  HEAL_ITEMS,
  HELMET_ARMORS,
  VEST_ARMORS,
  WEAPONS,
  WEAPON_BY_ID,
  applyArmorDamage,
  computeRangeScaledDamage,
} from './src/game/weapons';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface ConnectedClient {
  id: string;
  playerId: string;
  ws: WebSocket;
  roomId: string | null;
  playerName: string;
  lastShotAt: number;
  lastStateAt: number;
}

interface ProfileRecord {
  playerId: string;
  username: string;
  clientId: string | null;
  roomCode: string | null;
  roomName: string | null;
  lastSeen: number;
}

interface RoomInternal {
  id: string;
  code: string;
  name: string;
  hostId: string;
  serverType: ServerType;
  password: string;
  mode: MapMode;
  maxPlayers: number;
  phase: MatchPhase;
  createdAt: number;
  startedAt: number;
  players: Map<string, RoomPlayerMeta>;
  entities: Map<string, PlayerNetState>;
  loot: Map<string, LootNetState>;
  vehicles: Map<string, VehicleNetState>;
  zone: ZoneState;
  zonePhaseIdx: number;
  zoneShrinkStartRadius: number;
  zoneShrinkStartX: number;
  zoneShrinkStartZ: number;
  winnerId: string | null;
  winnerName: string | null;
  killSeq: number;
  deathOrder: string[];
}

const ZONE_PHASES = [
  { waitSec: 40, shrinkSec: 34, radius: 410, dps: 2 },
  { waitSec: 30, shrinkSec: 28, radius: 265, dps: 5 },
  { waitSec: 24, shrinkSec: 22, radius: 145, dps: 9 },
  { waitSec: 20, shrinkSec: 18, radius: 68, dps: 14 },
  { waitSec: 14, shrinkSec: 16, radius: 24, dps: 20 },
  { waitSec: 10, shrinkSec: 14, radius: 0, dps: 28 },
];

function validateRosterId(raw: unknown): AuraRosterId {
  if (typeof raw === 'string' && raw in AURA_ROSTER_BY_ID) {
    return raw as AuraRosterId;
  }
  return DEFAULT_ROSTER_ID;
}

function sanitizeText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[<>"'`\x00-\x1f]/g, '').trim().slice(0, maxLen);
  return cleaned.length >= 1 ? cleaned : fallback;
}

function clampNum(v: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[crypto.randomInt(chars.length)];
  return out;
}

function makePlayerId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'WZ-';
  for (let i = 0; i < 6; i++) out += chars[crypto.randomInt(chars.length)];
  return out;
}

function createInitialZone(mode: MapMode): ZoneState {
  const enabled = mode === 'islands_br';
  const startR = 590;
  return {
    enabled,
    phase: 1,
    centerX: 0,
    centerZ: 0,
    currentRadius: enabled ? startR : WORLD_RADIUS,
    targetCenterX: 0,
    targetCenterZ: 0,
    targetRadius: enabled ? ZONE_PHASES[0].radius : WORLD_RADIUS,
    timeRemainingSec: enabled ? ZONE_PHASES[0].waitSec : 999,
    shrinking: false,
    damagePerSec: enabled ? ZONE_PHASES[0].dps : 0,
  };
}

function spawnLootForRoom(room: RoomInternal): void {
  room.loot.clear();
  let seq = 1;
  const addLoot = (l: Omit<LootNetState, 'id' | 'y' | 'picked'>) => {
    const id = `l_${seq++}`;
    const y = surfaceHeightAt(l.x, l.z);
    if (y < 0.25) return;
    room.loot.set(id, { ...l, id, y, picked: false });
  };

  // Fixed deterministic loot rings outside every house pad (no random spawning)
  HOUSE_SITES.forEach((hs, hIdx) => {
    for (let i = 0; i < 6; i++) {
      const a = hs.rotY + (i / 6) * Math.PI * 2;
      const dist = 10.5 + (i % 2) * 2.5;
      const x = hs.x + Math.cos(a) * dist;
      const z = hs.z + Math.sin(a) * dist;
      const slot = (hIdx * 6 + i) % 10;
      if (slot < 4) {
        const w = WEAPONS[(hIdx * 3 + i) % WEAPONS.length];
        addLoot({ kind: 'weapon', itemId: w.id, qty: 1, x, z });
        if (w.ammoType !== 'none') {
          addLoot({ kind: 'ammo', itemId: w.ammoType, qty: Math.max(30, w.magSize * 2), x: x + 1.2, z: z + 0.9 });
        }
      } else if (slot < 6) {
        const ammo = AMMO_TYPES[(hIdx + i) % AMMO_TYPES.length];
        addLoot({ kind: 'ammo', itemId: ammo, qty: ammo === 'Heavy Belt' ? 100 : 50, x, z });
      } else if (slot === 6) {
        const lv = (((hIdx + i) % 3) + 1) as 1 | 2 | 3;
        addLoot({ kind: 'vest', itemId: 'vest', level: lv, qty: 1, x, z });
      } else if (slot === 7) {
        const lv = (((hIdx + i + 1) % 3) + 1) as 1 | 2 | 3;
        addLoot({ kind: 'helmet', itemId: 'helmet', level: lv, qty: 1, x, z });
      } else {
        const hKeys: Array<keyof typeof HEAL_ITEMS> = ['bandage', 'energy_drink', 'medkit'];
        const hKey = hKeys[(hIdx + i) % hKeys.length];
        addLoot({ kind: 'heal', itemId: hKey, qty: hKey === 'bandage' ? 3 : 1, x, z });
      }
    }
  });
  // Fixed deterministic weapons at every Camp Tent site
  CAMP_TENT_SITES.forEach((ts, tIdx) => {
    const campWeapons = ['pp19_vityaz', 'pp19_bizon', 'ak47_scoped', 'm416'];
    const pickId = campWeapons[tIdx % campWeapons.length];
    const x = ts.x + Math.cos(ts.rotY) * 2.8;
    const z = ts.z + Math.sin(ts.rotY) * 2.8;
    addLoot({ kind: 'weapon', itemId: pickId, qty: 1, x, z });
    addLoot({ kind: 'ammo', itemId: pickId === 'ak47_scoped' ? '7.62mm' : pickId === 'm416' ? '5.56mm' : '9mm', qty: 60, x: x + 0.9, z: z + 0.7 });
  });
  // Fixed high-tier loot around Ironhaven Concrete Buildings
  CONCRETE_BUILDING_SITES.forEach((cb, cIdx) => {
    for (let i = 0; i < 4; i++) {
      const a = cb.rotY + (i / 4) * Math.PI * 2;
      const dist = 12.0;
      const x = cb.x + Math.cos(a) * dist;
      const z = cb.z + Math.sin(a) * dist;
      if (i === 0) {
        const wId = cIdx % 2 === 0 ? 'ak47_scoped' : 'vss_vintorez';
        addLoot({ kind: 'weapon', itemId: wId, qty: 1, x, z });
        addLoot({ kind: 'ammo', itemId: wId === 'ak47_scoped' ? '7.62mm' : '9mm', qty: 60, x: x + 1.0, z: z + 0.8 });
      } else if (i === 1) {
        addLoot({ kind: 'vest', itemId: 'vest', level: cIdx % 2 === 0 ? 3 : 2, qty: 1, x, z });
      } else if (i === 2) {
        addLoot({ kind: 'helmet', itemId: 'helmet', level: cIdx % 2 === 0 ? 3 : 2, qty: 1, x, z });
      } else {
        addLoot({ kind: 'heal', itemId: cIdx % 2 === 0 ? 'medkit' : 'energy_drink', qty: 1, x, z });
      }
    }
  });
}

function pointOnRoad(segIdx: number, t: number, lateralOffset = 0, reverse = false): { x: number; z: number; yaw: number } {
  const s = ROAD_SEGMENTS[Math.max(0, Math.min(ROAD_SEGMENTS.length - 1, segIdx))];
  const dx = s.x2 - s.x1;
  const dz = s.z2 - s.z1;
  const len = Math.max(0.01, Math.hypot(dx, dz));
  const nx = -dz / len;
  const nz = dx / len;
  const x = s.x1 + dx * t + nx * lateralOffset;
  const z = s.z1 + dz * t + nz * lateralOffset;
  const fdx = reverse ? -dx : dx;
  const fdz = reverse ? -dz : dz;
  // Vehicle forward vector in brWorld.ts is (-sin(yaw), -cos(yaw))
  const yaw = Math.atan2(-fdx, -fdz);
  return { x, z, yaw };
}

function spawnVehiclesForRoom(room: RoomInternal): void {
  room.vehicles.clear();
  // Every single vehicle spawns cleanly ON ROAD_SEGMENTS aligned parallel to the road lane!
  const roadPlacements: Array<[number, number, number, boolean, VehicleKind, number]> = [
    // Spawn access road (segment 11: [-88,88] -> [0,68]) — showcase Chevrolet lineup right near player spawn!
    [11, 0.82, 2.1, true,  'chevy_cobalt',      0x2563eb],
    [11, 0.62, -2.1, false, 'chevy_trailblazer', 0x991b1b],
    [11, 0.36, 2.1, true,  'chevy_optra',       0xe2e8f0],
    // Mainland Ring Road (segments 0..6)
    [0, 0.25, 2.4, false, 'chevy_cobalt',      0xd97706],
    [0, 0.55, -2.4, true,  'ural_4320',         0x3b4d3e],
    [0, 0.82, 2.4, false, 'vaz_2101',          0x0f766e],
    [1, 0.45, 2.4, false, 'ford_transit',      0x334155],
    [2, 0.50, -2.4, true,  'chevy_tahoe',       0x18181b],
    [3, 0.48, 2.4, false, 'ural_4320',         0x3b4d3e],
    [4, 0.52, -2.4, true,  'chevy_silverado',   0x7f1d1d],
    [5, 0.45, 2.4, false, 'chevy_optra',       0xb91c1c],
    [6, 0.40, -2.4, true,  'chevy_trailblazer', 0x334155],
    // North Ice Mountain Road (segments 13..14)
    [13, 0.35, 2.0, false, 'chevy_trailblazer', 0x1e293b],
    [14, 0.55, -2.0, true,  'chevy_tahoe',       0xf1f5f9],
    // East Arid Depot Road (segments 15..16)
    [15, 0.42, 2.0, false, 'chevy_silverado',   0xc2410c],
    [16, 0.55, -2.0, true,  'ural_4320',         0x3b4d3e],
    // SW Coral Atoll Road (segment 17)
    [17, 0.42, 2.0, false, 'chevy_optra',       0xf59e0b],
    [17, 0.78, -2.0, true,  'chevy_cobalt',      0x2563eb],
    // NW Emerald Camp Road (segments 18..19)
    [18, 0.45, 2.0, false, 'ural_4320',         0x3b4d3e],
    [19, 0.35, -2.0, true,  'chevy_trailblazer', 0x475569],
    [19, 0.78, 2.0, false, 'vaz_2101',          0xb91c1c],
    // NE Ironhaven Concrete District Boulevard (segments 20..22)
    [20, 0.48, 2.4, false, 'chevy_tahoe',       0x334155],
    [21, 0.42, -2.2, true,  'chevy_cobalt',      0xdc2626],
    [22, 0.28, 2.0, false, 'chevy_silverado',   0x3f3f46],
    [22, 0.76, -2.0, true,  'chevy_optra',       0xf8fafc],
    // SE House Town Island Avenues (segments 24..25)
    [24, 0.35, 2.2, false, 'chevy_cobalt',      0x2563eb],
    [24, 0.72, -2.2, true,  'chevy_tahoe',       0xf8fafc],
    [25, 0.45, 2.0, false, 'chevy_silverado',   0x991b1b],
    [25, 0.78, -2.0, true,  'chevy_optra',       0xd97706],
  ];
  roadPlacements.forEach(([segIdx, t, lat, rev, kind, color], i) => {
    const id = `v_${i + 1}`;
    const pos = pointOnRoad(segIdx, t, lat, rev);
    const y = surfaceHeightAt(pos.x, pos.z);
    const maxHp =
      kind === 'ural_4320' ? 680 :
      kind === 'chevy_silverado' ? 600 :
      kind === 'chevy_tahoe' ? 520 :
      kind === 'chevy_trailblazer' ? 480 :
      kind === 'ford_transit' || kind === 'suv' || kind === 'pickup' ? 460 :
      kind === 'chevy_optra' || kind === 'chevy_cobalt' ? 340 :
      320;
    room.vehicles.set(id, {
      id,
      kind,
      x: pos.x,
      y,
      z: pos.z,
      yaw: pos.yaw,
      speed: 0,
      hp: maxHp,
      maxHp,
      driverId: null,
      color,
    });
  });
}

// Fixed deterministic spawn positions across the island network (no random spawning!)
const FIXED_SPAWN_POINTS: Array<[number, number]> = [
  [0, 68],      // Player 1 primary spawn clearing overlooking road & houses
  [8, 66],      // Squad slot 2
  [-8, 66],     // Squad slot 3
  [0, 56],      // Squad slot 4
  [-56, 86],    // Mainland South-West road
  [64, 88],     // Mainland South-East road
  [124, 18],    // Mainland East highway
  [92, -78],    // Mainland North-East highway
  [-12, -132],  // Mainland North bridge approach
  [-102, -52],  // Mainland West Oakhaven road
  [-106, 28],   // Mainland West ring road
  [-10, -304],  // North Ice Mountain base
  [334, 14],    // East Arid Depot road
  [-274, 248],  // SW Coral Atoll road
  [-296, -242], // NW Emerald Camp Island
  [334, -278],  // NE Ironhaven Concrete District
  [288, 272],   // SE House Town Island center
  [254, 240],   // SE House Town Island North-West avenue
  [324, 304],   // SE House Town Island South-East avenue
  [238, 300],   // SE House Town Train Station plaza
];

function getSafeSpawnPoint(_room: RoomInternal, idx: number, isFirstPlayer = false): { x: number; y: number; z: number } {
  const pick = isFirstPlayer ? FIXED_SPAWN_POINTS[0] : FIXED_SPAWN_POINTS[idx % FIXED_SPAWN_POINTS.length];
  const x = pick[0];
  const z = pick[1];
  return { x, y: surfaceHeightAt(x, z), z };
}

function serializeRoom(room: RoomInternal): RoomFullSnapshot {
  let aliveCount = 0;
  for (const e of room.entities.values()) if (e.alive) aliveCount++;
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    serverType: room.serverType,
    hasPassword: room.password.length > 0,
    phase: room.phase,
    mode: room.mode,
    maxPlayers: room.maxPlayers,
    botsCount: 0,
    hostId: room.hostId,
    players: Array.from(room.players.values()),
    winnerId: room.winnerId,
    winnerName: room.winnerName,
    zone: { ...room.zone },
    aliveCount: room.phase === 'lobby' ? room.players.size : aliveCount,
    totalCombatants: room.phase === 'lobby' ? room.players.size : room.entities.size,
  };
}

const clients = new Map<string, ConnectedClient>();
const rooms = new Map<string, RoomInternal>();
const profileDirectory = new Map<string, ProfileRecord>(); // keyed by playerId

function upsertProfile(client: ConnectedClient, requestedPlayerId: unknown, requestedName: unknown): ProfileRecord {
  const cleanName = sanitizeText(requestedName, 'Survivor', 18);
  let pid = typeof requestedPlayerId === 'string' && /^WZ-[A-Z0-9]{4,8}$/.test(requestedPlayerId.trim().toUpperCase())
    ? requestedPlayerId.trim().toUpperCase()
    : client.playerId || makePlayerId();

  let rec = profileDirectory.get(pid);
  if (rec) {
    // Username stays locked 1-time once registered for this Player ID
    rec.clientId = client.id;
    rec.lastSeen = Date.now();
  } else {
    // Ensure unique username if another player already claimed it
    const taken = Array.from(profileDirectory.values()).find(
      (p) => p.username.toLowerCase() === cleanName.toLowerCase(),
    );
    const finalName = taken ? `${cleanName}_${pid.slice(-2)}` : cleanName;
    rec = {
      playerId: pid,
      username: finalName,
      clientId: client.id,
      roomCode: null,
      roomName: null,
      lastSeen: Date.now(),
    };
    profileDirectory.set(pid, rec);
  }
  client.playerId = rec.playerId;
  client.playerName = rec.username;
  return rec;
}

function syncProfileRoom(client: ConnectedClient): void {
  const rec = profileDirectory.get(client.playerId);
  if (!rec) return;
  const r = client.roomId ? rooms.get(client.roomId) : null;
  rec.roomCode = r?.code ?? null;
  rec.roomName = r?.name ?? null;
  rec.lastSeen = Date.now();
}

function searchProfiles(query: string): PlayerProfileSummary[] {
  const q = query.trim().toLowerCase();
  const out: PlayerProfileSummary[] = [];
  for (const p of profileDirectory.values()) {
    if (!q || p.playerId.toLowerCase().includes(q) || p.username.toLowerCase().includes(q)) {
      out.push({
        playerId: p.playerId,
        username: p.username,
        online: Boolean(p.clientId && clients.has(p.clientId)),
        roomCode: p.roomCode,
        roomName: p.roomName,
      });
    }
    if (out.length >= 16) break;
  }
  return out;
}

function sendTo(ws: WebSocket, msg: ServerMsg): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoom(room: RoomInternal, msg: ServerMsg, excludeId?: string): void {
  const payload = JSON.stringify(msg);
  for (const cid of room.players.keys()) {
    if (cid === excludeId) continue;
    const c = clients.get(cid);
    if (c && c.ws.readyState === WebSocket.OPEN) c.ws.send(payload);
  }
}

function listRoomSummaries(): RoomSummary[] {
  const out: RoomSummary[] = [];
  for (const r of rooms.values()) {
    const host = r.players.get(r.hostId);
    out.push({
      id: r.id,
      code: r.code,
      name: r.name,
      hostName: host?.name ?? 'Host',
      players: r.players.size,
      maxPlayers: r.maxPlayers,
      botsCount: 0,
      serverType: r.serverType,
      hasPassword: r.password.length > 0,
      phase: r.phase,
      mode: r.mode,
    });
  }
  return out.sort((a, b) => (a.phase === 'lobby' ? -1 : 1) - (b.phase === 'lobby' ? -1 : 1));
}

function broadcastRoomList(): void {
  const msg: ServerMsg = { type: 'room_list', rooms: listRoomSummaries() };
  const payload = JSON.stringify(msg);
  for (const c of clients.values()) {
    if (!c.roomId && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function recordElimination(room: RoomInternal, victim: PlayerNetState, killer: PlayerNetState | null, weaponName: string, headshot: boolean): void {
  if (!victim.alive) return;
  victim.alive = false;
  victim.deadAt = Date.now();
  victim.hp = 0;
  victim.firing = false;
  victim.vehicleId = null;
  room.deathOrder.push(victim.id);
  const pMeta = room.players.get(victim.id);
  if (pMeta) pMeta.alive = false;

  for (const v of room.vehicles.values()) {
    if (v.driverId === victim.id) v.driverId = null;
  }

  if (killer && killer.id !== victim.id) {
    killer.kills += 1;
    const kMeta = room.players.get(killer.id);
    if (kMeta) kMeta.kills = killer.kills;
  }

  const entry: KillFeedEntry = {
    id: ++room.killSeq,
    killerName: killer ? killer.name : 'Blue Zone',
    victimName: victim.name,
    weaponName,
    headshot,
    timestamp: Date.now(),
  };
  broadcastRoom(room, { type: 'kill_feed', entry });

  // Friendly mode respawns human players after 5s instead of ending match immediately
  if (room.mode === 'friendly' && !victim.isBot) {
    setTimeout(() => {
      if (room.phase !== 'playing') return;
      const sp = getSafeSpawnPoint(room, 1);
      victim.alive = true;
      victim.deadAt = undefined;
      victim.hp = victim.maxHp;
      victim.x = sp.x;
      victim.y = sp.y;
      victim.z = sp.z;
      if (pMeta) pMeta.alive = true;
    }, 5200);
    return;
  }

  if (room.mode === 'islands_br') {
    checkMatchEnd(room);
  }
}

function checkMatchEnd(room: RoomInternal): void {
  if (room.phase !== 'playing' || room.mode !== 'islands_br') return;
  const alive: PlayerNetState[] = [];
  for (const e of room.entities.values()) if (e.alive) alive.push(e);
  if (alive.length === 0 || (room.entities.size >= 2 && alive.length <= 1)) {
    room.phase = 'ended';
    const winner = alive[0] ?? null;
    room.winnerId = winner?.id ?? null;
    room.winnerName = winner?.name ?? 'Draw';

    const total = room.entities.size;
    const placements = Array.from(room.entities.values()).map((e) => {
      let placement = 1;
      if (!e.alive) {
        const deathIdx = room.deathOrder.indexOf(e.id);
        placement = deathIdx >= 0 ? Math.max(2, total - deathIdx) : total;
      }
      return { id: e.id, name: e.name, kills: e.kills, damage: Math.round(e.damageDealt), placement };
    }).sort((a, b) => a.placement - b.placement);

    broadcastRoom(room, {
      type: 'match_ended',
      winnerId: room.winnerId,
      winnerName: room.winnerName,
      placements,
    });
    broadcastRoom(room, { type: 'room_updated', room: serializeRoom(room) });
    broadcastRoomList();
  }
}

function startMatchInRoom(room: RoomInternal): void {
  room.phase = 'playing';
  room.startedAt = Date.now();
  room.winnerId = null;
  room.winnerName = null;
  room.deathOrder = [];
  room.entities.clear();
  room.zonePhaseIdx = 0;
  room.zone = createInitialZone(room.mode);
  room.zoneShrinkStartRadius = room.zone.currentRadius;
  room.zoneShrinkStartX = room.zone.centerX;
  room.zoneShrinkStartZ = room.zone.centerZ;

  spawnLootForRoom(room);
  spawnVehiclesForRoom(room);

  let idx = 0;
  for (const pm of room.players.values()) {
    pm.alive = true;
    pm.kills = 0;
    const sp = getSafeSpawnPoint(room, idx, idx === 0);
    room.entities.set(pm.id, {
      id: pm.id,
      playerId: pm.playerId,
      name: pm.name,
      isBot: false,
      character: pm.character,
      x: sp.x,
      y: sp.y,
      z: sp.z,
      yaw: 0,
      pitch: 0,
      vx: 0,
      vz: 0,
      stance: 'stand',
      anim: 'gun_hold',
      weaponId: pm.weaponId || 'm416',
      firing: false,
      reloading: false,
      hp: 100,
      maxHp: 100,
      boost: 0,
      vestLv: 1,
      vestDur: VEST_ARMORS[1].maxDurability,
      helmetLv: 1,
      helmetDur: HELMET_ARMORS[1].maxDurability,
      alive: true,
      kills: 0,
      damageDealt: 0,
      vehicleId: null,
    });
    idx++;
  }

  broadcastRoom(room, {
    type: 'match_started',
    room: serializeRoom(room),
    entities: Array.from(room.entities.values()),
    loot: Array.from(room.loot.values()),
    vehicles: Array.from(room.vehicles.values()),
  });
  broadcastRoomList();
}

function removeClientFromRoom(client: ConnectedClient): void {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  client.roomId = null;
  syncProfileRoom(client);
  if (!room) return;
  room.players.delete(client.id);
  const ent = room.entities.get(client.id);
  if (ent) {
    if (room.phase === 'playing' && room.mode === 'islands_br' && ent.alive) {
      recordElimination(room, ent, null, 'Disconnect', false);
    }
    room.entities.delete(client.id);
  }
  for (const v of room.vehicles.values()) {
    if (v.driverId === client.id) v.driverId = null;
  }
  if (room.players.size === 0) {
    rooms.delete(room.id);
  } else {
    if (room.hostId === client.id) {
      const nextHost = room.players.values().next().value as RoomPlayerMeta | undefined;
      if (nextHost) {
        room.hostId = nextHost.id;
        nextHost.isHost = true;
      }
    }
    broadcastRoom(room, { type: 'room_updated', room: serializeRoom(room) });
  }
  broadcastRoomList();
}

function handleMessage(client: ConnectedClient, raw: string): void {
  let msg: ClientMsg;
  try {
    msg = JSON.parse(raw) as ClientMsg;
  } catch {
    return;
  }
  if (!msg || typeof msg.type !== 'string') return;

  switch (msg.type) {
    case 'list_rooms': {
      sendTo(client.ws, { type: 'room_list', rooms: listRoomSummaries() });
      return;
    }

    case 'register_profile': {
      const rec = upsertProfile(client, msg.playerId, msg.username);
      sendTo(client.ws, { type: 'profile_registered', playerId: rec.playerId, username: rec.username });
      return;
    }

    case 'search_player': {
      const q = sanitizeText(msg.query, '', 24);
      sendTo(client.ws, { type: 'search_results', query: q, results: searchProfiles(q) });
      return;
    }

    case 'create_room': {
      removeClientFromRoom(client);
      const rec = upsertProfile(client, msg.playerId, msg.playerName);
      const serverType: ServerType = msg.serverType === 'private' ? 'private' : 'public';
      const roomName = sanitizeText(msg.name, serverType === 'private' ? 'Private Room' : 'Public BR Server', 28);
      const mode: MapMode = msg.mode === 'friendly' ? 'friendly' : msg.mode === 'explore' ? 'explore' : 'islands_br';
      const maxAllowed = serverType === 'public' ? 100 : 16;
      const maxPlayers = Math.round(clampNum(msg.maxPlayers, 2, maxAllowed, serverType === 'public' ? 50 : 8));
      const password =
        serverType === 'private' && typeof msg.password === 'string'
          ? msg.password.replace(/[\x00-\x1f]/g, '').trim().slice(0, 24)
          : '';
      const rosterId = validateRosterId(msg.rosterId);
      const character = AURA_ROSTER_BY_ID[rosterId].netCharacter;
      const weaponId =
        typeof msg.weaponId === 'string' && WEAPON_BY_ID[msg.weaponId]
          ? msg.weaponId
          : AURA_ROSTER_BY_ID[rosterId].defaultWeaponId ?? '';

      const roomId = `r_${crypto.randomBytes(5).toString('hex')}`;
      const room: RoomInternal = {
        id: roomId,
        code: makeRoomCode(),
        name: roomName,
        hostId: client.id,
        serverType,
        password,
        mode,
        maxPlayers,
        phase: 'lobby',
        createdAt: Date.now(),
        startedAt: 0,
        players: new Map(),
        entities: new Map(),
        loot: new Map(),
        vehicles: new Map(),
        zone: createInitialZone(mode),
        zonePhaseIdx: 0,
        zoneShrinkStartRadius: 590,
        zoneShrinkStartX: 0,
        zoneShrinkStartZ: 0,
        winnerId: null,
        winnerName: null,
        killSeq: 0,
        deathOrder: [],
      };
      room.players.set(client.id, {
        id: client.id,
        playerId: rec.playerId,
        name: rec.username,
        ready: true,
        isHost: true,
        character,
        rosterId,
        weaponId,
        kills: 0,
        alive: true,
      });
      rooms.set(roomId, room);
      client.roomId = roomId;
      syncProfileRoom(client);
      sendTo(client.ws, { type: 'room_joined', room: serializeRoom(room), youId: client.id });
      broadcastRoomList();
      return;
    }

    case 'join_room': {
      const key = sanitizeText(msg.roomIdOrCode, '', 24);
      const room = Array.from(rooms.values()).find(
        (r) => r.id === key || r.code.toUpperCase() === key.toUpperCase(),
      );
      if (!room) {
        sendTo(client.ws, { type: 'error', message: 'Server not found. Check the code or server list.' });
        return;
      }
      const givenPw = typeof msg.password === 'string' ? msg.password.trim() : '';
      if (room.password && givenPw !== room.password) {
        sendTo(client.ws, { type: 'error', message: 'Wrong server password.' });
        return;
      }
      if (room.phase !== 'lobby' && room.mode === 'islands_br') {
        sendTo(client.ws, { type: 'error', message: 'That Battle Royale match already started.' });
        return;
      }
      if (room.players.size >= room.maxPlayers) {
        sendTo(client.ws, { type: 'error', message: 'Server is full.' });
        return;
      }

      removeClientFromRoom(client);
      const rec = upsertProfile(client, msg.playerId, msg.playerName);
      const rosterId = validateRosterId(msg.rosterId);
      const character = AURA_ROSTER_BY_ID[rosterId].netCharacter;
      const weaponId =
        typeof msg.weaponId === 'string' && WEAPON_BY_ID[msg.weaponId]
          ? msg.weaponId
          : AURA_ROSTER_BY_ID[rosterId].defaultWeaponId ?? '';

      room.players.set(client.id, {
        id: client.id,
        playerId: rec.playerId,
        name: rec.username,
        ready: true,
        isHost: false,
        character,
        rosterId,
        weaponId,
        kills: 0,
        alive: true,
      });
      client.roomId = room.id;
      syncProfileRoom(client);
      sendTo(client.ws, { type: 'room_joined', room: serializeRoom(room), youId: client.id });
      broadcastRoom(room, { type: 'room_updated', room: serializeRoom(room) }, client.id);
      if (room.phase === 'playing') {
        const sp = getSafeSpawnPoint(room, room.players.size);
        room.entities.set(client.id, {
          id: client.id,
          playerId: rec.playerId,
          name: rec.username,
          isBot: false,
          character,
          x: sp.x, y: sp.y, z: sp.z, yaw: 0, pitch: 0, vx: 0, vz: 0,
          stance: 'stand', anim: 'gun_hold', weaponId: weaponId || 'm416', firing: false, reloading: false,
          hp: 100, maxHp: 100, boost: 0, vestLv: 1, vestDur: 200, helmetLv: 1, helmetDur: 90,
          alive: true, kills: 0, damageDealt: 0, vehicleId: null,
        });
        sendTo(client.ws, {
          type: 'match_started',
          room: serializeRoom(room),
          entities: Array.from(room.entities.values()),
          loot: Array.from(room.loot.values()),
          vehicles: Array.from(room.vehicles.values()),
        });
      }
      broadcastRoomList();
      return;
    }

    case 'sync_firebase_room': {
      const cleanRoomId = sanitizeText(msg.roomId, '', 64).replace(/[^a-zA-Z0-9_-]/g, '');
      const cleanCode = sanitizeText(msg.code, '', 10).toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!cleanRoomId || !cleanCode) return;

      const rec = upsertProfile(client, msg.playerId, msg.playerName);
      const rosterId = validateRosterId(msg.rosterId);
      const character = AURA_ROSTER_BY_ID[rosterId].netCharacter;
      const weaponId =
        typeof msg.weaponId === 'string' && WEAPON_BY_ID[msg.weaponId]
          ? msg.weaponId
          : AURA_ROSTER_BY_ID[rosterId].defaultWeaponId ?? '';

      let room = rooms.get(cleanRoomId) ?? Array.from(rooms.values()).find((r) => r.code === cleanCode);
      if (client.roomId === room?.id && room) {
        const existingPm = room.players.get(client.id);
        if (existingPm) {
          existingPm.rosterId = rosterId;
          existingPm.character = character;
          existingPm.weaponId = weaponId;
          if (msg.isHost) {
            for (const other of room.players.values()) other.isHost = false;
            existingPm.isHost = true;
            room.hostId = client.id;
          }
          broadcastRoom(room, { type: 'room_updated', room: serializeRoom(room) });
        }
        return;
      }

      removeClientFromRoom(client);
      if (!room) {
        const serverType: ServerType = msg.serverType === 'private' ? 'private' : 'public';
        const roomName = sanitizeText(msg.name, serverType === 'private' ? 'Private Room' : 'Public BR Server', 28);
        const mode: MapMode = msg.mode === 'friendly' ? 'friendly' : msg.mode === 'explore' ? 'explore' : 'islands_br';
        const maxAllowed = serverType === 'public' ? 100 : 16;
        const maxPlayers = Math.round(clampNum(msg.maxPlayers, 2, maxAllowed, serverType === 'public' ? 50 : 8));
        room = {
          id: cleanRoomId,
          code: cleanCode,
          name: roomName,
          hostId: client.id,
          serverType,
          password: '',
          mode,
          maxPlayers,
          phase: 'lobby',
          createdAt: Date.now(),
          startedAt: 0,
          players: new Map(),
          entities: new Map(),
          loot: new Map(),
          vehicles: new Map(),
          zone: createInitialZone(mode),
          zonePhaseIdx: 0,
          zoneShrinkStartRadius: 590,
          zoneShrinkStartX: 0,
          zoneShrinkStartZ: 0,
          winnerId: null,
          winnerName: null,
          killSeq: 0,
          deathOrder: [],
        };
        rooms.set(room.id, room);
      }

      if (msg.isHost) {
        for (const other of room.players.values()) other.isHost = false;
        room.hostId = client.id;
      }

      room.players.set(client.id, {
        id: client.id,
        playerId: rec.playerId,
        name: rec.username,
        ready: true,
        isHost: room.hostId === client.id || Boolean(msg.isHost),
        character,
        rosterId,
        weaponId,
        kills: 0,
        alive: true,
      });
      client.roomId = room.id;
      syncProfileRoom(client);
      sendTo(client.ws, { type: 'room_joined', room: serializeRoom(room), youId: client.id });
      broadcastRoom(room, { type: 'room_updated', room: serializeRoom(room) }, client.id);

      if (room.phase === 'playing') {
        const sp = getSafeSpawnPoint(room, room.players.size);
        room.entities.set(client.id, {
          id: client.id,
          playerId: rec.playerId,
          name: rec.username,
          isBot: false,
          character,
          x: sp.x, y: sp.y, z: sp.z, yaw: 0, pitch: 0, vx: 0, vz: 0,
          stance: 'stand', anim: 'gun_hold', weaponId: weaponId || 'm416', firing: false, reloading: false,
          hp: 100, maxHp: 100, boost: 0, vestLv: 1, vestDur: 200, helmetLv: 1, helmetDur: 90,
          alive: true, kills: 0, damageDealt: 0, vehicleId: null,
        });
        sendTo(client.ws, {
          type: 'match_started',
          room: serializeRoom(room),
          entities: Array.from(room.entities.values()),
          loot: Array.from(room.loot.values()),
          vehicles: Array.from(room.vehicles.values()),
        });
      }
      broadcastRoomList();
      return;
    }

    case 'update_lobby_loadout': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const pm = room?.players.get(client.id);
      if (!room || !pm) return;
      pm.rosterId = validateRosterId(msg.rosterId);
      pm.character = AURA_ROSTER_BY_ID[pm.rosterId].netCharacter;
      pm.weaponId =
        typeof msg.weaponId === 'string' && WEAPON_BY_ID[msg.weaponId]
          ? msg.weaponId
          : AURA_ROSTER_BY_ID[pm.rosterId].defaultWeaponId ?? '';
      broadcastRoom(room, { type: 'room_updated', room: serializeRoom(room) });
      return;
    }

    case 'leave_room': {
      removeClientFromRoom(client);
      sendTo(client.ws, { type: 'room_list', rooms: listRoomSummaries() });
      return;
    }

    case 'set_ready': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const pm = room?.players.get(client.id);
      if (!room || !pm) return;
      pm.ready = Boolean(msg.ready);
      broadcastRoom(room, { type: 'room_updated', room: serializeRoom(room) });
      return;
    }

    case 'start_match': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      if (!room || room.hostId !== client.id || room.phase !== 'lobby') return;
      startMatchInRoom(room);
      return;
    }

    case 'restart_room': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      if (!room || room.hostId !== client.id) return;
      room.phase = 'lobby';
      room.entities.clear();
      for (const pm of room.players.values()) {
        pm.alive = true;
        pm.kills = 0;
        pm.ready = true;
      }
      broadcastRoom(room, { type: 'room_updated', room: serializeRoom(room) });
      broadcastRoomList();
      return;
    }

    case 'player_state': {
      if (!client.roomId) return;
      const now = Date.now();
      if (now - client.lastStateAt < 30) return;
      client.lastStateAt = now;
      const room = rooms.get(client.roomId);
      const ent = room?.entities.get(client.id);
      if (!room || room.phase !== 'playing' || !ent || !ent.alive) return;
      const s = msg.state;
      if (!s) return;
      ent.x = clampNum(s.x, -WORLD_RADIUS, WORLD_RADIUS, ent.x);
      ent.y = clampNum(s.y, -15, 110, ent.y);
      ent.z = clampNum(s.z, -WORLD_RADIUS, WORLD_RADIUS, ent.z);
      ent.yaw = clampNum(s.yaw, -Math.PI * 4, Math.PI * 4, ent.yaw);
      ent.pitch = clampNum(s.pitch, -1.6, 1.6, ent.pitch);
      ent.vx = clampNum(s.vx, -60, 60, 0);
      ent.vz = clampNum(s.vz, -60, 60, 0);
      ent.stance = s.stance;
      ent.anim = s.anim;
      ent.weaponId = WEAPON_BY_ID[s.weaponId] ? s.weaponId : ent.weaponId;
      ent.firing = Boolean(s.firing);
      ent.reloading = Boolean(s.reloading);
      ent.boost = clampNum(s.boost, 0, 100, ent.boost);
      ent.vehicleId = typeof s.vehicleId === 'string' && room.vehicles.has(s.vehicleId) ? s.vehicleId : null;
      return;
    }

    case 'shoot': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const shooter = room?.entities.get(client.id);
      if (!room || room.phase !== 'playing' || !shooter || !shooter.alive) return;
      const w = WEAPON_BY_ID[msg.weaponId];
      if (!w) return;
      const now = Date.now();
      const minGapMs = Math.max(36, (1000 / w.fireRateRps) * 0.72);
      if (now - client.lastShotAt < minGapMs) return;
      client.lastShotAt = now;

      const ox = clampNum(msg.ox, -WORLD_RADIUS, WORLD_RADIUS, shooter.x);
      const oy = clampNum(msg.oy, -15, 110, shooter.y + 1.4);
      const oz = clampNum(msg.oz, -WORLD_RADIUS, WORLD_RADIUS, shooter.z);
      const dx = clampNum(msg.dx, -2, 2, 0);
      const dy = clampNum(msg.dy, -2, 2, 0);
      const dz = clampNum(msg.dz, -2, 2, -1);

      broadcastRoom(room, {
        type: 'shot_fx',
        shooterId: shooter.id,
        weaponId: w.id,
        ox, oy, oz, dx, dy, dz,
      }, client.id);

      if (msg.targetId) {
        const target = room.entities.get(msg.targetId);
        if (target && target.alive && target.id !== shooter.id) {
          // Friendly mode blocks human-vs-human friendly fire
          if (room.mode === 'friendly' && !target.isBot && !shooter.isBot) return;

          const dist = Math.hypot(target.x - ox, target.z - oz);
          const scaled = computeRangeScaledDamage(w, dist);
          if (scaled <= 0) return; // Outside weapon's fixed max range!

          const isHead = Boolean(msg.headshot);
          const raw = scaled * (isHead ? w.headshotMult : 1.0);
          const res = applyArmorDamage(raw, isHead, target.vestLv, target.vestDur, target.helmetLv, target.helmetDur);
          target.vestLv = res.newVestLv;
          target.vestDur = res.newVestDur;
          target.helmetLv = res.newHelmetLv;
          target.helmetDur = res.newHelmetDur;
          target.hp = Math.max(0, target.hp - res.hpLoss);
          target.anim = 'hit_reaction';
          shooter.damageDealt += res.hpLoss;

          // Broadcast blood impact particle burst
          broadcastRoom(room, {
            type: 'blood_fx',
            x: target.x,
            y: target.y + (isHead ? 1.55 : 1.15),
            z: target.z,
            headshot: isHead,
          });

          const killed = target.hp <= 0;
          sendTo(client.ws, {
            type: 'hit_confirm',
            targetId: target.id,
            damage: res.hpLoss,
            headshot: isHead,
            killed,
          });

          if (!target.isBot) {
            const tc = clients.get(target.id);
            if (tc) {
              sendTo(tc.ws, {
                type: 'you_damaged',
                amount: res.hpLoss,
                byName: shooter.name,
                vestLv: target.vestLv,
                vestDur: target.vestDur,
                helmetLv: target.helmetLv,
                helmetDur: target.helmetDur,
                hp: target.hp,
              });
            }
          }

          if (killed) {
            recordElimination(room, target, shooter, w.name, isHead);
          }
        }
      }
      return;
    }

    case 'pickup_loot': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const ent = room?.entities.get(client.id);
      const loot = room?.loot.get(msg.lootId);
      if (!room || !ent || !ent.alive || !loot || loot.picked) return;
      if (Math.hypot(ent.x - loot.x, ent.z - loot.z) > 6.5) return;
      loot.picked = true;

      if (loot.kind === 'vest' && loot.level && loot.level >= ent.vestLv) {
        ent.vestLv = loot.level;
        ent.vestDur = VEST_ARMORS[loot.level].maxDurability;
      } else if (loot.kind === 'helmet' && loot.level && loot.level >= ent.helmetLv) {
        ent.helmetLv = loot.level;
        ent.helmetDur = HELMET_ARMORS[loot.level].maxDurability;
      }

      broadcastRoom(room, {
        type: 'loot_picked',
        lootId: loot.id,
        byId: ent.id,
        kind: loot.kind,
        itemId: loot.itemId,
        level: loot.level,
        qty: loot.qty,
      });
      return;
    }

    case 'use_heal': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const ent = room?.entities.get(client.id);
      const def = HEAL_ITEMS[msg.healId];
      if (!room || !ent || !ent.alive || !def) return;
      ent.hp = Math.min(ent.maxHp, ent.hp + def.healAmount);
      ent.boost = Math.min(100, ent.boost + def.boostAmount);
      return;
    }

    case 'vehicle_enter': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const ent = room?.entities.get(client.id);
      const v = room?.vehicles.get(msg.vehicleId);
      if (!room || !ent || !ent.alive || !v) return;
      if (v.driverId && v.driverId !== ent.id) return;
      if (Math.hypot(ent.x - v.x, ent.z - v.z) > 9.0) return;
      v.driverId = ent.id;
      ent.vehicleId = v.id;
      ent.stance = 'drive';
      return;
    }

    case 'vehicle_exit': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const ent = room?.entities.get(client.id);
      if (!room || !ent) return;
      if (ent.vehicleId) {
        const v = room.vehicles.get(ent.vehicleId);
        if (v && v.driverId === ent.id) {
          v.driverId = null;
          v.speed = 0;
        }
        ent.vehicleId = null;
      }
      ent.x = clampNum(msg.x, -WORLD_RADIUS, WORLD_RADIUS, ent.x);
      ent.y = clampNum(msg.y, -15, 110, ent.y);
      ent.z = clampNum(msg.z, -WORLD_RADIUS, WORLD_RADIUS, ent.z);
      ent.stance = 'stand';
      return;
    }

    case 'vehicle_update': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const v = room?.vehicles.get(msg.vehicleId);
      if (!room || !v || v.driverId !== client.id) return;
      v.x = clampNum(msg.x, -WORLD_RADIUS, WORLD_RADIUS, v.x);
      v.y = clampNum(msg.y, -10, 80, v.y);
      v.z = clampNum(msg.z, -WORLD_RADIUS, WORLD_RADIUS, v.z);
      v.yaw = clampNum(msg.yaw, -Math.PI * 4, Math.PI * 4, v.yaw);
      v.speed = clampNum(msg.speed, -25, 50, 0);
      return;
    }

    case 'vehicle_roadkill': {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const v = room?.vehicles.get(msg.vehicleId);
      const driver = room?.entities.get(client.id);
      const target = room?.entities.get(msg.targetId);
      if (!room || room.phase !== 'playing' || !v || !driver || !target) return;
      if (v.driverId !== client.id || !target.alive || target.id === driver.id) return;
      if (room.mode === 'friendly' && !target.isBot && !driver.isBot) return;
      const spd = Math.abs(clampNum(msg.speed, -50, 50, v.speed));
      if (spd < 3.6) return;
      if (Math.hypot(target.x - v.x, target.z - v.z) > 6.5) return;

      // Instant lethal roadkill — SPOT DEAD!
      const dmg = target.hp;
      target.hp = 0;
      driver.damageDealt += dmg;
      broadcastRoom(room, { type: 'blood_fx', x: target.x, y: target.y + 1.0, z: target.z, headshot: true });
      sendTo(client.ws, { type: 'hit_confirm', targetId: target.id, damage: dmg, headshot: true, killed: true });
      if (!target.isBot) {
        const tc = clients.get(target.id);
        if (tc) {
          sendTo(tc.ws, {
            type: 'you_damaged',
            amount: dmg,
            byName: `${driver.name} (${v.kind.replace('_', ' ').toUpperCase()})`,
            vestLv: target.vestLv, vestDur: target.vestDur,
            helmetLv: target.helmetLv, helmetDur: target.helmetDur,
            hp: 0,
          });
        }
      }
      recordElimination(room, target, driver, `ROADKILL · ${v.kind.replace('_', ' ').toUpperCase()}`, true);
      return;
    }
  }
}

function tickRoom(room: RoomInternal, dt: number): void {
  if (room.phase !== 'playing') return;

  // 1. Blue Zone progression (enabled only in Battle Royale mode)
  if (room.zone.enabled) {
    const zp = ZONE_PHASES[Math.min(ZONE_PHASES.length - 1, room.zonePhaseIdx)];
    room.zone.timeRemainingSec = Math.max(0, room.zone.timeRemainingSec - dt);
    if (!room.zone.shrinking) {
      if (room.zone.timeRemainingSec <= 0) {
        room.zone.shrinking = true;
        room.zone.timeRemainingSec = zp.shrinkSec;
        room.zoneShrinkStartRadius = room.zone.currentRadius;
        room.zoneShrinkStartX = room.zone.centerX;
        room.zoneShrinkStartZ = room.zone.centerZ;
      }
    } else {
      const progress = 1 - room.zone.timeRemainingSec / Math.max(0.1, zp.shrinkSec);
      room.zone.currentRadius = room.zoneShrinkStartRadius + (room.zone.targetRadius - room.zoneShrinkStartRadius) * progress;
      room.zone.centerX = room.zoneShrinkStartX + (room.zone.targetCenterX - room.zoneShrinkStartX) * progress;
      room.zone.centerZ = room.zoneShrinkStartZ + (room.zone.targetCenterZ - room.zoneShrinkStartZ) * progress;
      if (room.zone.timeRemainingSec <= 0) {
        room.zone.shrinking = false;
        room.zone.currentRadius = room.zone.targetRadius;
        room.zone.centerX = room.zone.targetCenterX;
        room.zone.centerZ = room.zone.targetCenterZ;
        if (room.zonePhaseIdx < ZONE_PHASES.length - 1) {
          room.zonePhaseIdx++;
          const nextP = ZONE_PHASES[room.zonePhaseIdx];
          room.zone.phase = room.zonePhaseIdx + 1;
          room.zone.targetRadius = nextP.radius;
          room.zone.damagePerSec = nextP.dps;
          room.zone.timeRemainingSec = nextP.waitSec;
          const shiftMax = Math.max(0, (room.zone.currentRadius - nextP.radius) * 0.4);
          const a = Math.random() * Math.PI * 2;
          room.zone.targetCenterX = room.zone.centerX + Math.cos(a) * Math.random() * shiftMax;
          room.zone.targetCenterZ = room.zone.centerZ + Math.sin(a) * Math.random() * shiftMax;
        } else {
          room.zone.timeRemainingSec = 10;
        }
      }
    }
  }

  // 2. Zone damage & Boost regen (zero bots — real multiplayer players only!)
  const entitiesArr = Array.from(room.entities.values());
  for (const ent of entitiesArr) {
    if (!ent.alive) continue;
    if (room.zone.enabled) {
      const distFromZone = Math.hypot(ent.x - room.zone.centerX, ent.z - room.zone.centerZ);
      if (distFromZone > room.zone.currentRadius + 1.5) {
        ent.hp = Math.max(0, ent.hp - room.zone.damagePerSec * dt);
        if (ent.hp <= 0) {
          recordElimination(room, ent, null, 'Blue Zone', false);
          continue;
        }
      }
    }
    if (ent.boost > 0) {
      ent.boost = Math.max(0, ent.boost - dt * 1.4);
      ent.hp = Math.min(ent.maxHp, ent.hp + dt * 1.8);
    }
  }

  // 3. Authoritative Vehicle Roadkill check (instant SPOT DEAD on high-speed impact!)
  for (const v of room.vehicles.values()) {
    if (!v.driverId || Math.abs(v.speed) < 3.8) continue;
    const driver = room.entities.get(v.driverId);
    if (!driver) continue;
    const hitR =
      v.kind === 'ural_4320' ? 3.2 :
      v.kind === 'chevy_silverado' ? 2.9 :
      v.kind === 'ford_transit' || v.kind === 'chevy_tahoe' || v.kind === 'chevy_trailblazer' ? 2.75 :
      2.45;
    for (const target of entitiesArr) {
      if (!target.alive || target.id === driver.id || target.vehicleId === v.id) continue;
      if (room.mode === 'friendly' && !target.isBot && !driver.isBot) continue;
      if (Math.hypot(target.x - v.x, target.z - v.z) <= hitR) {
        const dmg = target.hp;
        target.hp = 0;
        driver.damageDealt += dmg;
        broadcastRoom(room, { type: 'blood_fx', x: target.x, y: target.y + 1.0, z: target.z, headshot: true });
        const dc = clients.get(driver.id);
        if (dc) sendTo(dc.ws, { type: 'hit_confirm', targetId: target.id, damage: dmg, headshot: true, killed: true });
        if (!target.isBot) {
          const tc = clients.get(target.id);
          if (tc) {
            sendTo(tc.ws, {
              type: 'you_damaged',
              amount: dmg,
              byName: `${driver.name} (${v.kind.replace('_', ' ').toUpperCase()})`,
              vestLv: target.vestLv, vestDur: target.vestDur,
              helmetLv: target.helmetLv, helmetDur: target.helmetDur,
              hp: 0,
            });
          }
        }
        recordElimination(room, target, driver, `ROADKILL · ${v.kind.replace('_', ' ').toUpperCase()}`, true);
      }
    }
  }

  let aliveCount = 0;
  for (const e of room.entities.values()) if (e.alive) aliveCount++;
  broadcastRoom(room, {
    type: 'world_tick',
    entities: entitiesArr,
    vehicles: Array.from(room.vehicles.values()),
    zone: { ...room.zone },
    aliveCount,
  });
}

async function main() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, players: clients.size, directory: profileDirectory.size });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: listRoomSummaries() });
  });

  app.get('/api/players/search', (req, res) => {
    const q = sanitizeText(req.query.q, '', 24);
    res.json({ results: searchProfiles(q) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16384 });

  wss.on('connection', (ws) => {
    const client: ConnectedClient = {
      id: `p_${crypto.randomBytes(5).toString('hex')}`,
      playerId: makePlayerId(),
      ws,
      roomId: null,
      playerName: 'Survivor',
      lastShotAt: 0,
      lastStateAt: 0,
    };
    clients.set(client.id, client);
    sendTo(ws, { type: 'welcome', clientId: client.id });
    sendTo(ws, { type: 'room_list', rooms: listRoomSummaries() });

    ws.on('message', (data) => handleMessage(client, String(data)));
    const cleanup = () => {
      const rec = profileDirectory.get(client.playerId);
      if (rec && rec.clientId === client.id) {
        rec.clientId = null;
        rec.roomCode = null;
        rec.roomName = null;
      }
      removeClientFromRoom(client);
      clients.delete(client.id);
    };
    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  let lastTick = Date.now();
  setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.25, (now - lastTick) / 1000);
    lastTick = now;
    for (const room of rooms.values()) tickRoom(room, dt);
  }, 100);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const publicDir = path.resolve(__dirname, 'public');
    if (fs.existsSync(distDir)) app.use(express.static(distDir));
    if (fs.existsSync(publicDir)) app.use(express.static(publicDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Wildzone Battle Royale server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
  });
}

main().catch((err) => {
  console.error('Server boot failed:', err);
  process.exit(1);
});
