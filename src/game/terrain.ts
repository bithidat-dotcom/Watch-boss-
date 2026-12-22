import type { WeatherType } from './types';

export const WORLD_RADIUS = 650;
export const TERRAIN_SIZE = 1560;
export const WATER_LEVEL = 0;

export interface BridgeDef {
  id: string;
  name: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  deckY: number;
}

export interface RoadSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
}

export interface HouseSiteDef {
  id: string;
  x: number;
  z: number;
  rotY: number;
  padY: number;
  padRadius: number;
}

export interface ConcreteBuildingSiteDef {
  id: string;
  x: number;
  z: number;
  rotY: number;
  padY: number;
  padRadius: number;
  variant: 0 | 1 | 2;
}

export interface CampTentSiteDef {
  id: string;
  x: number;
  z: number;
  rotY: number;
  padY: number;
  variant: 'olive' | 'tan' | 'blue' | 'orange';
}

export interface IslandMeta {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  color: string;
}

/** Single source of truth for map rendering across minimap, tactical map, and terrain. */
export const ISLAND_DEFS: IslandMeta[] = [
  { id: 'mainland', name: 'Mainland · Oakhaven', x: 0, z: 0, radius: 175, color: '#3f6237' },
  { id: 'north_ice', name: 'North Ice Mountain', x: -4, z: -348, radius: 108, color: '#cfe4f0' },
  { id: 'east_arid', name: 'Arid Tank Depot', x: 356, z: 8, radius: 102, color: '#b5925f' },
  { id: 'sw_atoll', name: 'Coral Atoll', x: -292, z: 268, radius: 92, color: '#5a8046' },
  { id: 'nw_camp', name: 'Emerald Camp Island', x: -318, z: -252, radius: 106, color: '#3a6f47' },
  { id: 'ne_concrete', name: 'Ironhaven Concrete District', x: 334, z: -278, radius: 108, color: '#6f7378' },
  { id: 'se_housetown', name: 'House Town Island', x: 288, z: 272, radius: 114, color: '#5b8245' },
];

export const HOUSE_TOWN_LANDMARK = {
  id: 'town_center_se',
  x: 288,
  z: 272,
  rotY: 0.78,
  padY: 4.6,
  padRadius: 46,
};

export const TRAIN_STATION_SITE = {
  id: 'train_station_se',
  x: 238,
  z: 306,
  rotY: 0.78,
  padY: 4.6,
  padRadius: 24,
};

/** Single source of truth for EVERY abandoned house & extra-flat building pad across all islands. */
export const HOUSE_SITES: HouseSiteDef[] = [
  // Mainland Oakhaven Compound (extra-flat town)
  { id: 'h_oak_1', x: -64, z: -18, rotY: 0.15, padY: 4.5, padRadius: 24 },
  { id: 'h_oak_2', x: -44, z: -4, rotY: -1.45, padY: 4.5, padRadius: 22 },
  { id: 'h_oak_3', x: -82, z: -2, rotY: 1.65, padY: 4.5, padRadius: 22 },
  // Mainland South Crash Road Houses
  { id: 'h_sth_1', x: 52, z: 68, rotY: 0.45, padY: 4.2, padRadius: 22 },
  { id: 'h_sth_2', x: -72, z: 68, rotY: 2.35, padY: 4.2, padRadius: 22 },
  // Mainland East & North Roadside Compounds
  { id: 'h_est_1', x: 96, z: -56, rotY: -0.5, padY: 4.5, padRadius: 22 },
  { id: 'h_nth_1', x: 24, z: -116, rotY: 0.1, padY: 4.8, padRadius: 22 },
  // North Ice Mountain Outpost
  { id: 'h_ice_1', x: -26, z: -318, rotY: 0.05, padY: 5.5, padRadius: 26 },
  { id: 'h_ice_2', x: 22, z: -328, rotY: -1.55, padY: 5.5, padRadius: 24 },
  // East Arid Tank Depot
  { id: 'h_arid_1', x: 344, z: -12, rotY: 0.2, padY: 4.8, padRadius: 26 },
  { id: 'h_arid_2', x: 378, z: 26, rotY: -1.4, padY: 4.8, padRadius: 24 },
  // South-West Coral Atoll
  { id: 'h_atoll_1', x: -280, z: 254, rotY: 0.75, padY: 4.2, padRadius: 24 },
  { id: 'h_atoll_2', x: -316, z: 280, rotY: -0.85, padY: 4.2, padRadius: 22 },
  // NW Emerald Camp Base
  { id: 'h_camp_1', x: -312, z: -232, rotY: 0.25, padY: 4.6, padRadius: 26 },
  { id: 'h_camp_2', x: -348, z: -262, rotY: -1.2, padY: 4.6, padRadius: 24 },
  // House Town Side Island (7th Island - Residential Town & American Houses)
  { id: 'h_town_1', x: 254, z: 226, rotY: 0.78, padY: 4.6, padRadius: 22 },
  { id: 'h_town_2', x: 332, z: 238, rotY: -0.82, padY: 4.6, padRadius: 22 },
  { id: 'h_town_3', x: 334, z: 318, rotY: -2.35, padY: 4.6, padRadius: 22 },
  { id: 'h_town_4', x: 274, z: 334, rotY: 2.25, padY: 4.6, padRadius: 22 },
];

/** Camp Tent Sites across all islands (with flat pads & solid colliders). */
export const CAMP_TENT_SITES: CampTentSiteDef[] = [
  // Mainland Spawn Clearing Camp
  { id: 't_main_1', x: -18, z: 76, rotY: 0.4, padY: 4.1, variant: 'olive' },
  { id: 't_main_2', x: 22, z: 78, rotY: -0.5, padY: 4.1, variant: 'orange' },
  { id: 't_main_3', x: 34, z: 18, rotY: 1.9, padY: 4.4, variant: 'tan' },
  // Emerald Camp Island (Major Camp HQ!)
  { id: 't_nw_1', x: -282, z: -242, rotY: 0.2, padY: 4.6, variant: 'olive' },
  { id: 't_nw_2', x: -294, z: -266, rotY: 1.1, padY: 4.6, variant: 'olive' },
  { id: 't_nw_3', x: -326, z: -278, rotY: 2.3, padY: 4.6, variant: 'tan' },
  { id: 't_nw_4', x: -274, z: -222, rotY: -0.9, padY: 4.6, variant: 'orange' },
  // North Ice Expedition Camp
  { id: 't_ice_1', x: -4, z: -292, rotY: 0.3, padY: 5.2, variant: 'orange' },
  { id: 't_ice_2', x: 34, z: -302, rotY: -1.4, padY: 5.2, variant: 'blue' },
  // East Arid Military Camp
  { id: 't_arid_1', x: 318, z: 32, rotY: 0.8, padY: 4.6, variant: 'tan' },
  { id: 't_arid_2', x: 368, z: -38, rotY: -0.6, padY: 4.6, variant: 'olive' },
  // Coral Atoll Beach Camp
  { id: 't_atoll_1', x: -262, z: 274, rotY: -0.4, padY: 4.2, variant: 'blue' },
  { id: 't_atoll_2', x: -296, z: 234, rotY: 1.5, padY: 4.2, variant: 'orange' },
  // House Town Outskirts Camp
  { id: 't_town_1', x: 222, z: 256, rotY: 0.5, padY: 4.6, variant: 'blue' },
  { id: 't_town_2', x: 356, z: 278, rotY: -1.2, padY: 4.6, variant: 'orange' },
];

export const WATER_TANK_SITES: Array<{ x: number; z: number; rotY: number }> = [
  { x: -54, z: -34, rotY: 0.3 },
  { x: 362, z: 8, rotY: 1.1 },
  { x: 68, z: 74, rotY: -0.4 },
  { x: -4, z: -306, rotY: 0.8 },
  { x: -292, z: 244, rotY: 2.0 },
  { x: -304, z: -252, rotY: 0.6 },
  { x: 312, z: 214, rotY: 0.9 },
];

export const TANK_COVER_SITES: Array<{ x: number; z: number; rotY: number }> = [
  { x: -16, z: 54, rotY: 0.35 },
  { x: 90, z: 18, rotY: -1.1 },
  { x: 326, z: 14, rotY: 0.85 },
  { x: 366, z: -24, rotY: 2.2 },
  { x: -10, z: -286, rotY: 0.2 },
  { x: -268, z: 256, rotY: -0.6 },
  { x: -288, z: -234, rotY: 0.9 },
  { x: 216, z: 226, rotY: 0.78 },
];

export const CONCRETE_BUILDING_SITES: ConcreteBuildingSiteDef[] = [
  // Ironhaven Concrete District (6th Island at 334, -278)
  { id: 'cb_ne_1', x: 306, z: -248, rotY: 0.25, padY: 4.8, padRadius: 24, variant: 0 },
  { id: 'cb_ne_2', x: 342, z: -242, rotY: -1.32, padY: 4.8, padRadius: 24, variant: 1 },
  { id: 'cb_ne_3', x: 368, z: -272, rotY: 1.58, padY: 4.8, padRadius: 24, variant: 2 },
  { id: 'cb_ne_4', x: 318, z: -308, rotY: 0.05, padY: 4.8, padRadius: 24, variant: 1 },
  { id: 'cb_ne_5', x: 364, z: -314, rotY: -0.65, padY: 4.8, padRadius: 24, variant: 0 },
  // Extra Concrete Landmarks on Mainland, Arid Depot & House Town
  { id: 'cb_main_1', x: 76, z: -8, rotY: -0.25, padY: 4.5, padRadius: 22, variant: 2 },
  { id: 'cb_arid_1', x: 340, z: 46, rotY: 0.15, padY: 4.8, padRadius: 22, variant: 0 },
  { id: 'cb_town_1', x: 356, z: 256, rotY: -0.78, padY: 4.6, padRadius: 22, variant: 1 },
];

export const BRIDGE_DEFS: BridgeDef[] = [
  { id: 'bridge_north_ice', name: 'Frostbite Bridge', x1: -12, z1: -158, x2: -10, z2: -262, width: 13.0, deckY: 4.8 },
  { id: 'bridge_east_arid', name: 'Dune Causeway', x1: 158, z1: 14, x2: 274, z2: 14, width: 13.0, deckY: 4.6 },
  { id: 'bridge_sw_atoll', name: 'Coral Crossing', x1: -116, z1: 112, x2: -222, z2: 204, width: 12.0, deckY: 4.2 },
  { id: 'bridge_nw_camp', name: 'Timber Span', x1: -118, z1: -98, x2: -238, z2: -194, width: 13.0, deckY: 4.6 },
  { id: 'bridge_ne_concrete', name: 'Iron Span', x1: 112, z1: -88, x2: 248, z2: -206, width: 13.5, deckY: 4.8 },
  { id: 'bridge_se_housetown', name: 'Harbor Town Bridge', x1: 104, z1: 92, x2: 208, z2: 196, width: 13.5, deckY: 4.6 },
];

export const ROAD_SEGMENTS: RoadSegment[] = [
  // Wide flat Main Island Highway Ring
  { x1: -88, z1: 88, x2: 80, z2: 92, width: 10.5 },
  { x1: 80, z1: 92, x2: 132, z2: 16, width: 10.5 },
  { x1: 132, z1: 16, x2: 112, z2: -88, width: 10.5 },
  { x1: 112, z1: -88, x2: -12, z2: -140, width: 10.5 },
  { x1: -12, z1: -140, x2: -108, z2: -76, width: 10.5 },
  { x1: -108, z1: -76, x2: -116, z2: 26, width: 10.5 },
  { x1: -116, z1: 26, x2: -88, z2: 88, width: 10.5 },
  // Cross-island bridge connectors
  { x1: -12, z1: -140, x2: -12, z2: -158, width: 10.5 },
  { x1: 132, z1: 16, x2: 158, z2: 14, width: 10.5 },
  { x1: -88, z1: 88, x2: -116, z2: 112, width: 10.0 },
  { x1: -108, z1: -76, x2: -118, z2: -98, width: 10.0 },
  // Inner spawn / town roads
  { x1: -88, z1: 88, x2: 0, z2: 68, width: 9.2 },
  { x1: -116, z1: 26, x2: -64, z2: -6, width: 9.2 },
  // North Ice Mountain road
  { x1: -10, z1: -262, x2: -12, z2: -322, width: 9.8 },
  { x1: -12, z1: -322, x2: 38, z2: -332, width: 9.2 },
  // East Arid Island road
  { x1: 274, z1: 14, x2: 356, z2: 14, width: 9.8 },
  { x1: 356, z1: 14, x2: 374, z2: -46, width: 9.2 },
  // SW Atoll road
  { x1: -222, z1: 204, x2: -292, z2: 264, width: 9.4 },
  // 5th Island: NW Emerald Camp road network
  { x1: -238, z1: -194, x2: -306, z2: -248, width: 10.0 },
  { x1: -306, z1: -248, x2: -348, z2: -286, width: 9.4 },
  // 6th Island: NE Ironhaven Concrete District boulevard
  { x1: 248, z1: -206, x2: 334, z2: -278, width: 11.2 },
  { x1: 334, z1: -278, x2: 392, z2: -324, width: 10.0 },
  { x1: 294, z1: -288, x2: 378, z2: -248, width: 9.6 },
  // 7th Island: SE House Town Island approach & avenues
  { x1: 80, z1: 92, x2: 104, z2: 92, width: 10.5 },
  { x1: 208, z1: 196, x2: 352, z2: 336, width: 10.8 },
  { x1: 234, z1: 318, x2: 344, z2: 214, width: 9.8 },
];

export function hash2D(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x: number, z: number, octaves = 3): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amplitude * smoothNoise(x * frequency, z * frequency);
    norm += amplitude;
    frequency *= 1.98;
    amplitude *= 0.48;
  }
  return value / norm;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function gaussian(dx: number, dz: number, radius: number): number {
  const d2 = dx * dx + dz * dz;
  return Math.exp(-d2 / (2 * radius * radius));
}

export function distToSegment(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): number {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const len2 = vx * vx + vz * vz;
  if (len2 < 1e-6) return Math.hypot(px - x1, pz - z1);
  let t = ((px - x1) * vx + (pz - z1) * vz) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + vx * t), pz - (z1 + vz * t));
}

export function isOnRoad(x: number, z: number, pad = 0): boolean {
  for (const s of ROAD_SEGMENTS) {
    if (distToSegment(x, z, s.x1, s.z1, s.x2, s.z2) < s.width * 0.58 + pad) return true;
  }
  for (const b of BRIDGE_DEFS) {
    if (distToSegment(x, z, b.x1, b.z1, b.x2, b.z2) < b.width * 0.58 + pad) return true;
  }
  return false;
}

export function isNearHouse(x: number, z: number, margin = 12): boolean {
  for (const hs of HOUSE_SITES) {
    if (Math.hypot(x - hs.x, z - hs.z) < margin) return true;
  }
  return false;
}

export function isNearCampTent(x: number, z: number, margin = 9): boolean {
  for (const ts of CAMP_TENT_SITES) {
    if (Math.hypot(x - ts.x, z - ts.z) < margin) return true;
  }
  return false;
}

export function isNearConcreteBuilding(x: number, z: number, margin = 15): boolean {
  for (const cb of CONCRETE_BUILDING_SITES) {
    if (Math.hypot(x - cb.x, z - cb.z) < margin) return true;
  }
  return false;
}

export function bridgeHeightAt(x: number, z: number): number | null {
  for (const b of BRIDGE_DEFS) {
    const d = distToSegment(x, z, b.x1, b.z1, b.x2, b.z2);
    if (d < b.width * 0.54) {
      return b.deckY;
    }
  }
  return null;
}

export function riverCenterX(z: number): number {
  return 22 + Math.sin(z * 0.04) * 14 + z * 0.18;
}

/**
 * Massive 1480m × 1480m smooth, flat-friendly 7-island terrain heightfield.
 * Every house pad, camp tent pad, town plaza, & road corridor is flattened smoothly.
 */
export function groundHeightAt(x: number, z: number): number {
  const coastNoise = (fbm(x * 0.01 + 4.1, z * 0.01 - 2.3, 2) - 0.5) * 28;
  const baseNoise = fbm(x * 0.007 + 10.2, z * 0.007 + 3.7, 3);

  // 1. Massive Main Battleground Island
  const mainR = Math.hypot(x, z) + coastNoise * 0.85;
  const mainMask = 1 - smoothstep(148, 204, mainR);

  // 2. North Ice Mountain Island
  const iceR = Math.hypot((x + 4) * 0.88, (z + 348) * 1.0) + coastNoise * 0.65;
  const iceMask = 1 - smoothstep(86, 134, iceR);

  // 3. East Arid / Industrial Outpost Island
  const aridR = Math.hypot((x - 356) * 0.92, (z - 8) * 0.92) + coastNoise * 0.6;
  const aridMask = 1 - smoothstep(82, 126, aridR);

  // 4. South-West Coastal Atoll
  const atollR = Math.hypot((x + 292) * 1.0, (z - 268) * 1.0) + coastNoise * 0.5;
  const atollMask = 1 - smoothstep(72, 114, atollR);

  // 5. North-West Emerald Camp Island
  const campR = Math.hypot((x + 318) * 0.96, (z + 252) * 0.96) + coastNoise * 0.6;
  const campMask = 1 - smoothstep(86, 132, campR);

  // 6. North-East Ironhaven Concrete District
  const concreteR = Math.hypot((x - 334) * 0.94, (z + 278) * 0.94) + coastNoise * 0.55;
  const concreteMask = 1 - smoothstep(88, 134, concreteR);

  // 7. South-East House Town Island (Residential Town & Train Station)
  const housetownR = Math.hypot((x - 288) * 0.94, (z - 272) * 0.94) + coastNoise * 0.55;
  const housetownMask = 1 - smoothstep(90, 138, housetownR);

  const islandMask = Math.max(mainMask, iceMask, aridMask, atollMask, campMask, concreteMask, housetownMask);

  // Smooth playable plain around ~4.1m
  let h = -8.8 + islandMask * (11.7 + baseNoise * 2.5);

  // Scenic mountain landmarks along outer rims (playable centers stay super flat!)
  h += gaussian(x - 10, z + 118, 34) * 11;
  h += gaussian(x + 26, z + 402, 42) * 32; // North Ice Peak
  h += gaussian(x - 54, z + 394, 34) * 24; // Second Glacier Peak
  h += gaussian(x - 418, z + 42, 32) * 12; // Arid Mesa
  h += gaussian(x + 372, z + 296, 36) * 15; // Emerald Camp Ridge

  // Gentle shallow central lake
  const lakeDist = Math.hypot(x + 8, z + 26);
  if (lakeDist < 24) {
    const carve = 1 - smoothstep(10, 24, lakeDist);
    h -= carve * 5.6;
  }

  // Extra-flat spawn clearing
  const spawnDist = Math.hypot(x, z - 68);
  if (spawnDist < 34) {
    const fb = 1 - smoothstep(18, 34, spawnDist);
    h = h * (1 - fb) + 4.1 * fb;
  }

  // Flatten EVERY road corridor cleanly at 4.35m
  let minRd = 999;
  for (const s of ROAD_SEGMENTS) {
    const d = distToSegment(x, z, s.x1, s.z1, s.x2, s.z2);
    if (d < minRd) minRd = d;
  }
  if (minRd < 13 && islandMask > 0.35) {
    const rb = 1 - smoothstep(5.6, 13, minRd);
    h = h * (1 - rb) + 4.35 * rb;
  }

  // Extra-flat plateaus under EVERY abandoned house site!
  for (const hs of HOUSE_SITES) {
    const d = Math.hypot(x - hs.x, z - hs.z);
    if (d < hs.padRadius) {
      const inner = hs.padRadius * 0.56;
      const fb = 1 - smoothstep(inner, hs.padRadius, d);
      h = h * (1 - fb) + hs.padY * fb;
    }
  }

  // Extra-flat pads under EVERY camp tent!
  for (const ts of CAMP_TENT_SITES) {
    const d = Math.hypot(x - ts.x, z - ts.z);
    if (d < 11) {
      const fb = 1 - smoothstep(5.5, 11, d);
      h = h * (1 - fb) + ts.padY * fb;
    }
  }

  // Extra-flat pads under EVERY concrete building!
  for (const cb of CONCRETE_BUILDING_SITES) {
    const d = Math.hypot(x - cb.x, z - cb.z);
    if (d < cb.padRadius) {
      const inner = cb.padRadius * 0.58;
      const fb = 1 - smoothstep(inner, cb.padRadius, d);
      h = h * (1 - fb) + cb.padY * fb;
    }
  }

  // Extra-flat town center & train station pads on House Town Island
  for (const pad of [HOUSE_TOWN_LANDMARK, TRAIN_STATION_SITE]) {
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d < pad.padRadius) {
      const inner = pad.padRadius * 0.62;
      const fb = 1 - smoothstep(inner, pad.padRadius, d);
      h = h * (1 - fb) + pad.padY * fb;
    }
  }

  // Smooth outer ocean dropoff near rim
  const rimDrop = smoothstep(620, 755, Math.hypot(x, z)) * 14;
  h -= rimDrop;

  return h;
}

/** Walkable/drivable height including bridge decks. */
export function surfaceHeightAt(x: number, z: number): number {
  const gh = groundHeightAt(x, z);
  const bh = bridgeHeightAt(x, z);
  return bh !== null ? Math.max(gh, bh) : gh;
}

export function terrainSlopeAt(x: number, z: number): number {
  const eps = 2.0;
  const hL = groundHeightAt(x - eps, z);
  const hR = groundHeightAt(x + eps, z);
  const hD = groundHeightAt(x, z - eps);
  const hU = groundHeightAt(x, z + eps);
  return Math.hypot((hR - hL) / (2 * eps), (hU - hD) / (2 * eps));
}

export type BiomeType = 'ocean' | 'beach' | 'riverbed' | 'grass' | 'forest' | 'rock' | 'snow' | 'ice' | 'desert';

export function biomeAt(x: number, z: number): BiomeType {
  const h = groundHeightAt(x, z);
  const slope = terrainSlopeAt(x, z);
  if (h < WATER_LEVEL - 0.15) return 'ocean';

  // NE Ironhaven Concrete District (urban coastal meadow + concrete pads)
  if (Math.hypot(x - 334, z + 278) < 126) {
    if (h < WATER_LEVEL + 1.8) return 'beach';
    if (slope > 0.6 || h > 10.5) return 'rock';
    return isNearConcreteBuilding(x, z, 19) ? 'rock' : h > 4.6 ? 'forest' : 'grass';
  }

  // NW Emerald Camp Island (stay lush forest/grass!)
  if (Math.hypot(x + 318, z + 252) < 125) {
    if (h < WATER_LEVEL + 1.8) return 'beach';
    if (h > 10.5 || slope > 0.62) return 'rock';
    return h > 4.6 ? 'forest' : 'grass';
  }

  // North Glacier / Ice Mountain Island
  if (z < -230 && x > -185 && x < 200) {
    if (h > 14.5) return 'ice';
    return 'snow';
  }

  // SE House Town Island (7th Island - lush suburban lawns & town avenues)
  if (Math.hypot(x - 288, z - 272) < 130) {
    if (h < WATER_LEVEL + 1.8) return 'beach';
    if (slope > 0.6 || h > 10.5) return 'rock';
    return isNearHouse(x, z, 15) || isNearConcreteBuilding(x, z, 17) ? 'rock' : h > 4.6 ? 'forest' : 'grass';
  }

  // East Arid / Industrial Outpost Island
  if (x > 225 && z > -145) {
    if (slope > 0.55 || h > 10.5) return 'rock';
    return h < WATER_LEVEL + 1.8 ? 'beach' : 'desert';
  }

  // South-West Tropical Atoll
  if (x < -175 && z > 155) {
    return h < 3.5 ? 'beach' : 'grass';
  }

  if (h < WATER_LEVEL + 1.9 && Math.hypot(x, z) > 85) return 'beach';
  if (h < WATER_LEVEL + 1.2) return 'riverbed';
  if (h > 14.5) return 'snow';
  if (h > 9.8 || slope > 0.58) return 'rock';
  if (h > 4.6) return 'forest';
  return 'grass';
}

export function ambientTempC(
  x: number,
  z: number,
  timeOfDay: number,
  weather: WeatherType,
  nearCampfire: boolean,
  warmthBonus: number,
): number {
  const h = groundHeightAt(x, z);
  const isNight = timeOfDay < 6 || timeOfDay >= 19.5;
  let temp = 22 - Math.max(0, h - 4) * 0.75;
  if (z < -230 && x > -185 && x < 200) temp -= 14;
  if (x > 225 && z > -145) temp += 8;
  if (isNight) temp -= 8;
  if (weather === 'fog') temp -= 2;
  if (weather === 'rain') temp -= 4.5;
  if (weather === 'storm') temp -= 7;
  temp += warmthBonus * 0.25;
  if (nearCampfire) temp = Math.max(temp, 27);
  return Math.round(temp);
}

export function getZoneAt(
  x: number,
  z: number,
  nearPlayerCampfire: boolean,
  isNight: boolean,
): { label: string; kind: 'safe' | 'wild' | 'danger' } {
  if (nearPlayerCampfire) return { label: 'Safe Camp', kind: 'safe' };
  if (Math.hypot(x - 288, z - 272) < 128) return { label: 'House Town Island', kind: isNight ? 'danger' : 'wild' };
  if (Math.hypot(x - 334, z + 278) < 124) return { label: 'Ironhaven Concrete', kind: 'danger' };
  if (Math.hypot(x + 318, z + 252) < 120) return { label: 'Emerald Camp Island', kind: 'wild' };
  if (z < -230 && x > -185 && x < 200) return { label: 'Frostbite Ice Peaks', kind: 'danger' };
  if (x > 225 && z > -145) return { label: 'Arid Tank Depot', kind: 'danger' };
  if (x < -175 && z > 155) return { label: 'Coral Atoll', kind: 'wild' };
  if (Math.hypot(x + 64, z + 12) < 42) return { label: 'Oakhaven Houses', kind: isNight ? 'danger' : 'wild' };
  return { label: 'Mainland Roads', kind: 'wild' };
}

export function isPointInWater(x: number, z: number): boolean {
  if (bridgeHeightAt(x, z) !== null) return false;
  return groundHeightAt(x, z) < WATER_LEVEL - 0.12;
}
