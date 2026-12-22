// server.ts
import crypto from "crypto";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocket, WebSocketServer } from "ws";

// src/game/terrain.ts
var HOUSE_SITES = [
  // Mainland Oakhaven Compound (extra-flat town)
  { id: "h_oak_1", x: -64, z: -18, rotY: 0.15, padY: 4.5, padRadius: 24 },
  { id: "h_oak_2", x: -44, z: -4, rotY: -1.45, padY: 4.5, padRadius: 22 },
  { id: "h_oak_3", x: -82, z: -2, rotY: 1.65, padY: 4.5, padRadius: 22 },
  // Mainland South Crash Road Houses
  { id: "h_sth_1", x: 52, z: 68, rotY: 0.45, padY: 4.2, padRadius: 22 },
  { id: "h_sth_2", x: -72, z: 68, rotY: 2.35, padY: 4.2, padRadius: 22 },
  // Mainland East & North Roadside Compounds
  { id: "h_est_1", x: 96, z: -56, rotY: -0.5, padY: 4.5, padRadius: 22 },
  { id: "h_nth_1", x: 24, z: -108, rotY: 0.1, padY: 4.8, padRadius: 22 },
  // North Ice Mountain Outpost
  { id: "h_ice_1", x: -24, z: -264, rotY: 0.05, padY: 5.5, padRadius: 26 },
  { id: "h_ice_2", x: 18, z: -272, rotY: -1.55, padY: 5.5, padRadius: 24 },
  // East Arid Tank Depot
  { id: "h_arid_1", x: 282, z: -12, rotY: 0.2, padY: 4.8, padRadius: 26 },
  { id: "h_arid_2", x: 312, z: 24, rotY: -1.4, padY: 4.8, padRadius: 24 },
  // South-West Coral Atoll
  { id: "h_atoll_1", x: -228, z: 204, rotY: 0.75, padY: 4.2, padRadius: 24 },
  { id: "h_atoll_2", x: -258, z: 228, rotY: -0.85, padY: 4.2, padRadius: 22 }
];
var BRIDGE_DEFS = [
  { id: "bridge_north_ice", name: "Frostbite Bridge", x1: -12, z1: -144, x2: -14, z2: -214, width: 12, deckY: 4.8 },
  { id: "bridge_east_arid", name: "Dune Causeway", x1: 144, z1: 14, x2: 222, z2: 18, width: 12, deckY: 4.6 },
  { id: "bridge_sw_atoll", name: "Coral Crossing", x1: -106, z1: 102, x2: -178, z2: 162, width: 11, deckY: 4.2 }
];
var ROAD_SEGMENTS = [
  // Wide flat Main Island Highway Ring
  { x1: -86, z1: 82, x2: 74, z2: 86, width: 9.5 },
  { x1: 74, z1: 86, x2: 124, z2: 16, width: 9.5 },
  { x1: 124, z1: 16, x2: 102, z2: -84, width: 9.5 },
  { x1: 102, z1: -84, x2: -12, z2: -132, width: 9.5 },
  { x1: -12, z1: -132, x2: -102, z2: -68, width: 9.5 },
  { x1: -102, z1: -68, x2: -110, z2: 24, width: 9.5 },
  { x1: -110, z1: 24, x2: -86, z2: 82, width: 9.5 },
  // Cross-island connectors
  { x1: -12, z1: -132, x2: -12, z2: -144, width: 9.5 },
  { x1: 124, z1: 16, x2: 144, z2: 14, width: 9.5 },
  { x1: -86, z1: 82, x2: -106, z2: 102, width: 9.2 },
  { x1: -86, z1: 82, x2: 0, z2: 68, width: 8.6 },
  { x1: -110, z1: 24, x2: -64, z2: -6, width: 8.6 },
  // North Ice Mountain road
  { x1: -14, z1: -214, x2: -16, z2: -268, width: 9 },
  { x1: -16, z1: -268, x2: 34, z2: -278, width: 8.6 },
  // East Arid Island road
  { x1: 222, z1: 18, x2: 294, z2: 14, width: 9 },
  { x1: 294, z1: 14, x2: 306, z2: -46, width: 8.6 },
  // SW Atoll road
  { x1: -178, z1: 162, x2: -242, z2: 212, width: 8.8 }
];
function hash2D(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function smoothNoise(x, z) {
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
function fbm(x, z, octaves = 3) {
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
function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
function gaussian(dx, dz, radius) {
  const d2 = dx * dx + dz * dz;
  return Math.exp(-d2 / (2 * radius * radius));
}
function distToSegment(px, pz, x1, z1, x2, z2) {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const len2 = vx * vx + vz * vz;
  if (len2 < 1e-6) return Math.hypot(px - x1, pz - z1);
  let t = ((px - x1) * vx + (pz - z1) * vz) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + vx * t), pz - (z1 + vz * t));
}
function bridgeHeightAt(x, z) {
  for (const b of BRIDGE_DEFS) {
    const d = distToSegment(x, z, b.x1, b.z1, b.x2, b.z2);
    if (d < b.width * 0.54) {
      return b.deckY;
    }
  }
  return null;
}
function groundHeightAt(x, z) {
  const coastNoise = (fbm(x * 0.012 + 4.1, z * 0.012 - 2.3, 2) - 0.5) * 24;
  const baseNoise = fbm(x * 8e-3 + 10.2, z * 8e-3 + 3.7, 3);
  const mainR = Math.hypot(x, z) + coastNoise * 0.85;
  const mainMask = 1 - smoothstep(138, 194, mainR);
  const iceR = Math.hypot((x + 4) * 0.88, (z + 292) * 1) + coastNoise * 0.65;
  const iceMask = 1 - smoothstep(78, 122, iceR);
  const aridR = Math.hypot((x - 294) * 0.92, (z - 4) * 0.92) + coastNoise * 0.6;
  const aridMask = 1 - smoothstep(72, 114, aridR);
  const atollR = Math.hypot((x + 236) * 1, (z - 216) * 1) + coastNoise * 0.5;
  const atollMask = 1 - smoothstep(64, 102, atollR);
  const islandMask = Math.max(mainMask, iceMask, aridMask, atollMask);
  let h = -8.5 + islandMask * (11.5 + baseNoise * 2.4);
  h += gaussian(x - 10, z + 112, 34) * 11;
  h += gaussian(x + 26, z + 332, 36) * 28;
  h += gaussian(x - 42, z + 324, 30) * 22;
  h += gaussian(x - 344, z + 42, 28) * 10;
  const lakeDist = Math.hypot(x + 8, z + 26);
  if (lakeDist < 24) {
    const carve = 1 - smoothstep(10, 24, lakeDist);
    h -= carve * 5.6;
  }
  const spawnDist = Math.hypot(x, z - 68);
  if (spawnDist < 32) {
    const fb = 1 - smoothstep(16, 32, spawnDist);
    h = h * (1 - fb) + 4 * fb;
  }
  let minRd = 999;
  for (const s of ROAD_SEGMENTS) {
    const d = distToSegment(x, z, s.x1, s.z1, s.x2, s.z2);
    if (d < minRd) minRd = d;
  }
  if (minRd < 12 && islandMask > 0.35) {
    const rb = 1 - smoothstep(5.2, 12, minRd);
    h = h * (1 - rb) + 4.3 * rb;
  }
  for (const hs of HOUSE_SITES) {
    const d = Math.hypot(x - hs.x, z - hs.z);
    if (d < hs.padRadius) {
      const inner = hs.padRadius * 0.56;
      const fb = 1 - smoothstep(inner, hs.padRadius, d);
      h = h * (1 - fb) + hs.padY * fb;
    }
  }
  const rimDrop = smoothstep(420, 520, Math.hypot(x, z)) * 12;
  h -= rimDrop;
  return h;
}
function surfaceHeightAt(x, z) {
  const gh = groundHeightAt(x, z);
  const bh = bridgeHeightAt(x, z);
  return bh !== null ? Math.max(gh, bh) : gh;
}

// src/game/weapons.ts
var MACHINE_GUNS = [
  {
    id: "m416",
    name: "M416",
    category: "mg",
    ammoType: "5.56mm",
    damage: 28,
    headshotMult: 2,
    fireRateRps: 10.5,
    magSize: 30,
    reloadSec: 2.1,
    range: 170,
    spreadDeg: 2.2,
    adsSpreadDeg: 0.45,
    recoilPitch: 0.011,
    recoilYaw: 4e-3,
    moveSpeedMult: 0.96,
    automatic: true,
    barrelColor: 2830390,
    accentColor: 4936538,
    length: 0.84,
    description: "Balanced 5.56mm tactical rifle with crisp recoil."
  },
  {
    id: "akm",
    name: "AKM",
    category: "mg",
    ammoType: "7.62mm",
    damage: 36,
    headshotMult: 2.1,
    fireRateRps: 8.8,
    magSize: 30,
    reloadSec: 2.4,
    range: 160,
    spreadDeg: 3.1,
    adsSpreadDeg: 0.65,
    recoilPitch: 0.018,
    recoilYaw: 8e-3,
    moveSpeedMult: 0.95,
    automatic: true,
    barrelColor: 2762275,
    accentColor: 8146476,
    length: 0.88,
    description: "Heavy-hitting 7.62mm rifle with wooden stock."
  },
  {
    id: "scar_l",
    name: "SCAR-L",
    category: "mg",
    ammoType: "5.56mm",
    damage: 29,
    headshotMult: 2,
    fireRateRps: 9.6,
    magSize: 30,
    reloadSec: 2.2,
    range: 168,
    spreadDeg: 2,
    adsSpreadDeg: 0.42,
    recoilPitch: 0.01,
    recoilYaw: 35e-4,
    moveSpeedMult: 0.96,
    automatic: true,
    barrelColor: 10257760,
    accentColor: 3880236,
    length: 0.82,
    description: "Desert-tan modular rifle with steady handling."
  },
  {
    id: "groza",
    name: "Groza",
    category: "mg",
    ammoType: "7.62mm",
    damage: 38,
    headshotMult: 2.1,
    fireRateRps: 11.4,
    magSize: 30,
    reloadSec: 2.5,
    range: 150,
    spreadDeg: 2.9,
    adsSpreadDeg: 0.6,
    recoilPitch: 0.017,
    recoilYaw: 7e-3,
    moveSpeedMult: 0.97,
    automatic: true,
    barrelColor: 2500909,
    accentColor: 14253356,
    length: 0.72,
    description: "Bullpup 7.62mm shredder prized in supply drops."
  },
  {
    id: "aug_a3",
    name: "AUG A3",
    category: "mg",
    ammoType: "5.56mm",
    damage: 31,
    headshotMult: 2,
    fireRateRps: 10.2,
    magSize: 30,
    reloadSec: 2.3,
    range: 185,
    spreadDeg: 1.85,
    adsSpreadDeg: 0.35,
    recoilPitch: 9e-3,
    recoilYaw: 3e-3,
    moveSpeedMult: 0.97,
    automatic: true,
    barrelColor: 4082751,
    accentColor: 2303780,
    length: 0.78,
    description: "High-velocity bullpup assault rifle with minimal kick."
  },
  {
    id: "qbz",
    name: "QBZ-95",
    category: "mg",
    ammoType: "5.56mm",
    damage: 29,
    headshotMult: 2,
    fireRateRps: 9.8,
    magSize: 30,
    reloadSec: 2.2,
    range: 165,
    spreadDeg: 2.1,
    adsSpreadDeg: 0.44,
    recoilPitch: 0.011,
    recoilYaw: 4e-3,
    moveSpeedMult: 0.96,
    automatic: true,
    barrelColor: 2896181,
    accentColor: 5200478,
    length: 0.76,
    description: "Compact island-issue 5.56mm carbine."
  },
  {
    id: "m762",
    name: "M762 Beryl",
    category: "mg",
    ammoType: "7.62mm",
    damage: 35,
    headshotMult: 2.05,
    fireRateRps: 10.6,
    magSize: 30,
    reloadSec: 2.35,
    range: 155,
    spreadDeg: 3.3,
    adsSpreadDeg: 0.7,
    recoilPitch: 0.02,
    recoilYaw: 9e-3,
    moveSpeedMult: 0.95,
    automatic: true,
    barrelColor: 2435116,
    accentColor: 12079661,
    length: 0.85,
    description: "Fast-cycling 7.62mm rifle for aggressive pushes."
  },
  {
    id: "ump45",
    name: "UMP45",
    category: "mg",
    ammoType: ".45 ACP",
    damage: 24,
    headshotMult: 1.85,
    fireRateRps: 9.2,
    magSize: 25,
    reloadSec: 1.7,
    range: 95,
    spreadDeg: 2.1,
    adsSpreadDeg: 0.55,
    recoilPitch: 8e-3,
    recoilYaw: 3e-3,
    moveSpeedMult: 1,
    automatic: true,
    barrelColor: 3027510,
    accentColor: 6779e3,
    length: 0.64,
    description: "Quiet, controllable .45 ACP tactical SMG."
  },
  {
    id: "vector",
    name: "Vector",
    category: "mg",
    ammoType: "9mm",
    damage: 19,
    headshotMult: 1.8,
    fireRateRps: 16.5,
    magSize: 25,
    reloadSec: 1.6,
    range: 75,
    spreadDeg: 2.8,
    adsSpreadDeg: 0.75,
    recoilPitch: 7e-3,
    recoilYaw: 5e-3,
    moveSpeedMult: 1.02,
    automatic: true,
    barrelColor: 3488575,
    accentColor: 13935688,
    length: 0.58,
    description: "Blistering close-quarters 9mm submachine gun."
  },
  {
    id: "dp28",
    name: "DP-28",
    category: "mg",
    ammoType: "7.62mm",
    damage: 34,
    headshotMult: 2,
    fireRateRps: 8.2,
    magSize: 47,
    reloadSec: 3.1,
    range: 175,
    spreadDeg: 2.3,
    adsSpreadDeg: 0.48,
    recoilPitch: 0.012,
    recoilYaw: 4e-3,
    moveSpeedMult: 0.91,
    automatic: true,
    barrelColor: 2632494,
    accentColor: 8016176,
    length: 1.02,
    description: "Pan-fed 47-round squad automatic rifle."
  }
];
var MINIGUNS = [
  {
    id: "m134_vulcan",
    name: "M134 Vulcan",
    category: "minigun",
    ammoType: "Heavy Belt",
    damage: 26,
    headshotMult: 1.75,
    fireRateRps: 18,
    magSize: 120,
    reloadSec: 4.2,
    range: 150,
    spreadDeg: 4.2,
    adsSpreadDeg: 2.1,
    recoilPitch: 8e-3,
    recoilYaw: 7e-3,
    moveSpeedMult: 0.78,
    automatic: true,
    barrelColor: 2303788,
    accentColor: 16096779,
    length: 1.08,
    description: "Six-barrel rotary minigun. Tears through cover and vehicles."
  },
  {
    id: "mg3",
    name: "MG3",
    category: "minigun",
    ammoType: "Heavy Belt",
    damage: 30,
    headshotMult: 1.85,
    fireRateRps: 14.5,
    magSize: 75,
    reloadSec: 3.8,
    range: 165,
    spreadDeg: 3.6,
    adsSpreadDeg: 1.4,
    recoilPitch: 0.011,
    recoilYaw: 6e-3,
    moveSpeedMult: 0.84,
    automatic: true,
    barrelColor: 3554110,
    accentColor: 7173496,
    length: 1.04,
    description: "Rapid-fire belt-fed heavy suppression machine gun."
  },
  {
    id: "m249_saw",
    name: "M249 SAW",
    category: "minigun",
    ammoType: "Heavy Belt",
    damage: 28,
    headshotMult: 1.85,
    fireRateRps: 12.2,
    magSize: 100,
    reloadSec: 4,
    range: 170,
    spreadDeg: 3.2,
    adsSpreadDeg: 1.15,
    recoilPitch: 0.01,
    recoilYaw: 5e-3,
    moveSpeedMult: 0.85,
    automatic: true,
    barrelColor: 2896944,
    accentColor: 9407077,
    length: 1,
    description: "100-round box-fed squad automatic heavy gun."
  },
  {
    id: "gatling_x",
    name: "Gatling X",
    category: "minigun",
    ammoType: "Heavy Belt",
    damage: 24,
    headshotMult: 1.7,
    fireRateRps: 20,
    magSize: 150,
    reloadSec: 4.5,
    range: 140,
    spreadDeg: 4.8,
    adsSpreadDeg: 2.5,
    recoilPitch: 7e-3,
    recoilYaw: 8e-3,
    moveSpeedMult: 0.74,
    automatic: true,
    barrelColor: 1909030,
    accentColor: 15680580,
    length: 1.12,
    description: "Overclocked rotary cannon with extreme magazine depth."
  },
  {
    id: "mk48_heavy",
    name: "Mk48 Heavy",
    category: "minigun",
    ammoType: "Heavy Belt",
    damage: 34,
    headshotMult: 1.9,
    fireRateRps: 10.5,
    magSize: 80,
    reloadSec: 3.6,
    range: 180,
    spreadDeg: 2.9,
    adsSpreadDeg: 1,
    recoilPitch: 0.013,
    recoilYaw: 5e-3,
    moveSpeedMult: 0.83,
    automatic: true,
    barrelColor: 3880237,
    accentColor: 10585174,
    length: 1.06,
    description: "High-caliber heavy machine gun built for long sightlines."
  }
];
var PISTOLS = [
  {
    id: "p92",
    name: "P92",
    category: "pistol",
    ammoType: "9mm",
    damage: 21,
    headshotMult: 1.9,
    fireRateRps: 5.5,
    magSize: 15,
    reloadSec: 1.35,
    range: 70,
    spreadDeg: 2.4,
    adsSpreadDeg: 0.85,
    recoilPitch: 0.014,
    recoilYaw: 4e-3,
    moveSpeedMult: 1.04,
    automatic: false,
    barrelColor: 3093560,
    accentColor: 6054761,
    length: 0.34,
    description: "Standard-issue semi-auto 9mm sidearm."
  },
  {
    id: "p1911",
    name: "P1911",
    category: "pistol",
    ammoType: ".45 ACP",
    damage: 28,
    headshotMult: 2,
    fireRateRps: 4.5,
    magSize: 7,
    reloadSec: 1.45,
    range: 65,
    spreadDeg: 2.2,
    adsSpreadDeg: 0.8,
    recoilPitch: 0.019,
    recoilYaw: 5e-3,
    moveSpeedMult: 1.04,
    automatic: false,
    barrelColor: 3553596,
    accentColor: 8080429,
    length: 0.36,
    description: "Classic .45 ACP pistol with crisp stopping power."
  },
  {
    id: "deagle",
    name: "Desert Eagle",
    category: "pistol",
    ammoType: ".45 ACP",
    damage: 46,
    headshotMult: 2.2,
    fireRateRps: 3.1,
    magSize: 7,
    reloadSec: 1.85,
    range: 95,
    spreadDeg: 2.6,
    adsSpreadDeg: 0.65,
    recoilPitch: 0.032,
    recoilYaw: 0.01,
    moveSpeedMult: 1.02,
    automatic: false,
    barrelColor: 11844802,
    accentColor: 2237993,
    length: 0.42,
    description: "Chrome hand-cannon capable of devastating headshots."
  },
  {
    id: "skorpion",
    name: "Skorpion",
    category: "pistol",
    ammoType: "9mm",
    damage: 16,
    headshotMult: 1.7,
    fireRateRps: 13,
    magSize: 20,
    reloadSec: 1.65,
    range: 55,
    spreadDeg: 3.5,
    adsSpreadDeg: 1.2,
    recoilPitch: 9e-3,
    recoilYaw: 6e-3,
    moveSpeedMult: 1.04,
    automatic: true,
    barrelColor: 2764338,
    accentColor: 9395506,
    length: 0.38,
    description: "Full-auto pocket machine pistol."
  },
  {
    id: "r1895",
    name: "R1895",
    category: "pistol",
    ammoType: "7.62mm",
    damage: 42,
    headshotMult: 2.15,
    fireRateRps: 2.2,
    magSize: 7,
    reloadSec: 2.6,
    range: 100,
    spreadDeg: 1.9,
    adsSpreadDeg: 0.5,
    recoilPitch: 0.028,
    recoilYaw: 6e-3,
    moveSpeedMult: 1.03,
    automatic: false,
    barrelColor: 4540750,
    accentColor: 7291686,
    length: 0.4,
    description: "Heavy 7.62mm revolver built for precision shots."
  }
];
var BATS = [
  {
    id: "wood_bat",
    name: "Wooden Bat",
    category: "bat",
    ammoType: "none",
    damage: 38,
    headshotMult: 1.5,
    fireRateRps: 1.8,
    magSize: 0,
    reloadSec: 0,
    range: 3.2,
    spreadDeg: 0,
    adsSpreadDeg: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    moveSpeedMult: 1.08,
    automatic: false,
    barrelColor: 10777673,
    accentColor: 4862237,
    length: 0.78,
    description: "Solid ashwood slugger for quiet close combat."
  },
  {
    id: "metal_bat",
    name: "Aluminum Bat",
    category: "bat",
    ammoType: "none",
    damage: 44,
    headshotMult: 1.55,
    fireRateRps: 2,
    magSize: 0,
    reloadSec: 0,
    range: 3.3,
    spreadDeg: 0,
    adsSpreadDeg: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    moveSpeedMult: 1.1,
    automatic: false,
    barrelColor: 11385026,
    accentColor: 2450411,
    length: 0.8,
    description: "Lightweight alloy bat with faster swing speed."
  },
  {
    id: "spiked_bat",
    name: "Spiked Bat",
    category: "bat",
    ammoType: "none",
    damage: 58,
    headshotMult: 1.65,
    fireRateRps: 1.65,
    magSize: 0,
    reloadSec: 0,
    range: 3.4,
    spreadDeg: 0,
    adsSpreadDeg: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    moveSpeedMult: 1.06,
    automatic: false,
    barrelColor: 6045222,
    accentColor: 14427686,
    length: 0.82,
    description: "Nail-studded survivor bat dealing heavy impact damage."
  },
  {
    id: "carbon_bat",
    name: "Carbon Tactical Bat",
    category: "bat",
    ammoType: "none",
    damage: 52,
    headshotMult: 1.6,
    fireRateRps: 2.25,
    magSize: 0,
    reloadSec: 0,
    range: 3.35,
    spreadDeg: 0,
    adsSpreadDeg: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    moveSpeedMult: 1.12,
    automatic: false,
    barrelColor: 1975338,
    accentColor: 16096779,
    length: 0.82,
    description: "Carbon-composite tactical bat built for speed and sprint."
  }
];
var WEAPONS = [...MACHINE_GUNS, ...MINIGUNS, ...PISTOLS, ...BATS];
var WEAPON_BY_ID = Object.fromEntries(
  WEAPONS.map((w) => [w.id, w])
);
var VEST_ARMORS = {
  1: { level: 1, name: "Lv.1 Police Vest", slot: "vest", reduction: 0.3, maxDurability: 200, color: 4937059 },
  2: { level: 2, name: "Lv.2 Tactical Vest", slot: "vest", reduction: 0.42, maxDurability: 240, color: 5991244 },
  3: { level: 3, name: "Lv.3 Military Vest", slot: "vest", reduction: 0.56, maxDurability: 300, color: 2042167 }
};
var HELMET_ARMORS = {
  1: { level: 1, name: "Lv.1 Moto Helmet", slot: "helmet", reduction: 0.28, maxDurability: 90, color: 7041664 },
  2: { level: 2, name: "Lv.2 Kevlar Helmet", slot: "helmet", reduction: 0.4, maxDurability: 150, color: 5070150 },
  3: { level: 3, name: "Lv.3 Spetsnaz Helmet", slot: "helmet", reduction: 0.55, maxDurability: 230, color: 1580064 }
};
var HEAL_ITEMS = {
  bandage: { id: "bandage", name: "Bandage", healAmount: 15, boostAmount: 0, useSec: 2, maxStack: 10, color: 15067115 },
  medkit: { id: "medkit", name: "Medkit", healAmount: 85, boostAmount: 0, useSec: 3.5, maxStack: 3, color: 1096065 },
  energy_drink: { id: "energy_drink", name: "Energy Drink", healAmount: 12, boostAmount: 45, useSec: 1.8, maxStack: 6, color: 3718648 }
};
var AMMO_TYPES = ["5.56mm", "7.62mm", "9mm", ".45 ACP", "Heavy Belt"];
function applyArmorDamage(rawDamage, isHeadshot, vestLv, vestDur, helmetLv, helmetDur) {
  let newVestDur = vestDur;
  let newHelmetDur = helmetDur;
  let newVestLv = vestLv;
  let newHelmetLv = helmetLv;
  let reduction = 0;
  if (isHeadshot && helmetLv !== 0 && helmetDur > 0) {
    reduction = HELMET_ARMORS[helmetLv].reduction;
    newHelmetDur = Math.max(0, helmetDur - rawDamage * 0.75);
    if (newHelmetDur <= 0) newHelmetLv = 0;
  } else if (!isHeadshot && vestLv !== 0 && vestDur > 0) {
    reduction = VEST_ARMORS[vestLv].reduction;
    newVestDur = Math.max(0, vestDur - rawDamage * 0.65);
    if (newVestDur <= 0) newVestLv = 0;
  }
  const hpLoss = Math.max(1, Math.round(rawDamage * (1 - reduction)));
  return { hpLoss, newVestDur, newHelmetDur, newVestLv, newHelmetLv };
}
function computeRangeScaledDamage(w, distMeters) {
  if (distMeters > w.range) return 0;
  if (w.category === "bat") return w.damage;
  const optimalEnd = w.range * 0.55;
  if (distMeters <= optimalEnd) return w.damage;
  const t = (distMeters - optimalEnd) / Math.max(1, w.range - optimalEnd);
  return Math.max(Math.round(w.damage * 0.45), Math.round(w.damage * (1 - t * 0.55)));
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var IS_PROD = process.env.NODE_ENV === "production";
var ZONE_PHASES = [
  { waitSec: 36, shrinkSec: 30, radius: 280, dps: 2 },
  { waitSec: 28, shrinkSec: 26, radius: 175, dps: 5 },
  { waitSec: 24, shrinkSec: 22, radius: 98, dps: 9 },
  { waitSec: 18, shrinkSec: 18, radius: 46, dps: 14 },
  { waitSec: 14, shrinkSec: 16, radius: 18, dps: 20 },
  { waitSec: 10, shrinkSec: 14, radius: 0, dps: 28 }
];
var BOT_NAMES = [
  "Viper-07",
  "Ghost_K9",
  "Frostbite",
  "NovaStrike",
  "IronWolf",
  "Echo_418",
  "Kestrel",
  "Atlas_BR",
  "ZeroCool",
  "Sable",
  "Cinder",
  "Riptide",
  "Tarmac",
  "Nomad_X",
  "HawkEye",
  "Obsidian"
];
function sanitizeText(raw, fallback, maxLen) {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/[<>"'`\x00-\x1f]/g, "").trim().slice(0, maxLen);
  return cleaned.length >= 1 ? cleaned : fallback;
}
function clampNum(v, min, max, fallback = 0) {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
}
function makeRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[crypto.randomInt(chars.length)];
  return out;
}
function makePlayerId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "WZ-";
  for (let i = 0; i < 6; i++) out += chars[crypto.randomInt(chars.length)];
  return out;
}
function createInitialZone(mode) {
  const enabled = mode === "islands_br";
  const startR = 420;
  return {
    enabled,
    phase: 1,
    centerX: 0,
    centerZ: 0,
    currentRadius: enabled ? startR : 500,
    targetCenterX: enabled ? (Math.random() - 0.5) * 120 : 0,
    targetCenterZ: enabled ? (Math.random() - 0.5) * 120 : 0,
    targetRadius: enabled ? ZONE_PHASES[0].radius : 500,
    timeRemainingSec: enabled ? ZONE_PHASES[0].waitSec : 999,
    shrinking: false,
    damagePerSec: enabled ? ZONE_PHASES[0].dps : 0
  };
}
function spawnLootForRoom(room) {
  room.loot.clear();
  let seq = 1;
  const addLoot = (l) => {
    const id = `l_${seq++}`;
    const y = surfaceHeightAt(l.x, l.z);
    if (y < 0.25) return;
    room.loot.set(id, { ...l, id, y, picked: false });
  };
  for (const hs of HOUSE_SITES) {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + Math.random() * 0.4;
      const dist = 8.5 + Math.random() * 7;
      const x = hs.x + Math.cos(a) * dist;
      const z = hs.z + Math.sin(a) * dist;
      const roll = Math.random();
      if (roll < 0.44) {
        const w = WEAPONS[crypto.randomInt(WEAPONS.length)];
        addLoot({ kind: "weapon", itemId: w.id, qty: 1, x, z });
        if (w.ammoType !== "none") {
          addLoot({ kind: "ammo", itemId: w.ammoType, qty: Math.max(30, w.magSize * 2), x: x + 1.2, z: z + 0.9 });
        }
      } else if (roll < 0.64) {
        const ammo = AMMO_TYPES[crypto.randomInt(AMMO_TYPES.length)];
        addLoot({ kind: "ammo", itemId: ammo, qty: ammo === "Heavy Belt" ? 100 : 50, x, z });
      } else if (roll < 0.76) {
        const lv = Math.random() < 0.45 ? 1 : Math.random() < 0.75 ? 2 : 3;
        addLoot({ kind: "vest", itemId: "vest", level: lv, qty: 1, x, z });
      } else if (roll < 0.88) {
        const lv = Math.random() < 0.45 ? 1 : Math.random() < 0.75 ? 2 : 3;
        addLoot({ kind: "helmet", itemId: "helmet", level: lv, qty: 1, x, z });
      } else {
        const hKey = Math.random() < 0.48 ? "bandage" : Math.random() < 0.74 ? "energy_drink" : "medkit";
        addLoot({ kind: "heal", itemId: hKey, qty: hKey === "bandage" ? 3 : 1, x, z });
      }
    }
  }
}
function spawnVehiclesForRoom(room) {
  room.vehicles.clear();
  const kinds = ["buggy", "suv", "pickup", "coupe"];
  const colors = [14251782, 3886398, 3359061, 12131356, 12759680, 1013358];
  const spots = [
    [-78, 82, 0],
    [42, 84, 0.1],
    [118, 28, 1.3],
    [108, -42, 1.5],
    [-12, -132, 0.05],
    [-104, -36, 1.4],
    [-96, 46, 1.1],
    [-16, -238, 0.15],
    [250, 16, 1.55],
    [296, -18, 0.1],
    [-194, 178, 0.8],
    [8, 66, 0.5]
  ];
  spots.forEach(([x, z, yaw], i) => {
    const kind = kinds[i % kinds.length];
    const id = `v_${i + 1}`;
    const y = surfaceHeightAt(x, z);
    room.vehicles.set(id, {
      id,
      kind,
      x,
      y,
      z,
      yaw,
      speed: 0,
      hp: kind === "suv" || kind === "pickup" ? 420 : 300,
      maxHp: kind === "suv" || kind === "pickup" ? 420 : 300,
      driverId: null,
      color: colors[i % colors.length]
    });
  });
}
function getSafeSpawnPoint(room, idx, isFirstPlayer = false) {
  if (isFirstPlayer) {
    return { x: 0, y: surfaceHeightAt(0, 68), z: 68 };
  }
  const nearPlayers = room.mode === "explore" ? 35 : 55;
  for (let tries = 0; tries < 24; tries++) {
    const angle = idx / Math.max(1, room.players.size + room.botsCount) * Math.PI * 2 + tries * 0.45;
    const dist = 16 + Math.random() * nearPlayers;
    const x = Math.cos(angle) * dist;
    const z = 42 + Math.sin(angle) * dist;
    const h = surfaceHeightAt(x, z);
    if (h >= 1.2 && h < 14) return { x, y: h, z };
  }
  return { x: 18 + idx * 4, y: surfaceHeightAt(18 + idx * 4, 62), z: 62 };
}
function serializeRoom(room) {
  let aliveCount = 0;
  for (const e of room.entities.values()) if (e.alive) aliveCount++;
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    phase: room.phase,
    mode: room.mode,
    maxPlayers: room.maxPlayers,
    botsCount: room.botsCount,
    hostId: room.hostId,
    players: Array.from(room.players.values()),
    winnerId: room.winnerId,
    winnerName: room.winnerName,
    zone: { ...room.zone },
    aliveCount: room.phase === "lobby" ? room.players.size + room.botsCount : aliveCount,
    totalCombatants: room.phase === "lobby" ? room.players.size + room.botsCount : room.entities.size
  };
}
var clients = /* @__PURE__ */ new Map();
var rooms = /* @__PURE__ */ new Map();
var profileDirectory = /* @__PURE__ */ new Map();
function upsertProfile(client, requestedPlayerId, requestedName) {
  const cleanName = sanitizeText(requestedName, "Survivor", 18);
  let pid = typeof requestedPlayerId === "string" && /^WZ-[A-Z0-9]{4,8}$/.test(requestedPlayerId.trim().toUpperCase()) ? requestedPlayerId.trim().toUpperCase() : client.playerId || makePlayerId();
  let rec = profileDirectory.get(pid);
  if (rec) {
    rec.clientId = client.id;
    rec.lastSeen = Date.now();
  } else {
    const taken = Array.from(profileDirectory.values()).find(
      (p) => p.username.toLowerCase() === cleanName.toLowerCase()
    );
    const finalName = taken ? `${cleanName}_${pid.slice(-2)}` : cleanName;
    rec = {
      playerId: pid,
      username: finalName,
      clientId: client.id,
      roomCode: null,
      roomName: null,
      lastSeen: Date.now()
    };
    profileDirectory.set(pid, rec);
  }
  client.playerId = rec.playerId;
  client.playerName = rec.username;
  return rec;
}
function syncProfileRoom(client) {
  const rec = profileDirectory.get(client.playerId);
  if (!rec) return;
  const r = client.roomId ? rooms.get(client.roomId) : null;
  rec.roomCode = r?.code ?? null;
  rec.roomName = r?.name ?? null;
  rec.lastSeen = Date.now();
}
function searchProfiles(query) {
  const q = query.trim().toLowerCase();
  const out = [];
  for (const p of profileDirectory.values()) {
    if (!q || p.playerId.toLowerCase().includes(q) || p.username.toLowerCase().includes(q)) {
      out.push({
        playerId: p.playerId,
        username: p.username,
        online: Boolean(p.clientId && clients.has(p.clientId)),
        roomCode: p.roomCode,
        roomName: p.roomName
      });
    }
    if (out.length >= 16) break;
  }
  return out;
}
function sendTo(ws, msg) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}
function broadcastRoom(room, msg, excludeId) {
  const payload = JSON.stringify(msg);
  for (const cid of room.players.keys()) {
    if (cid === excludeId) continue;
    const c = clients.get(cid);
    if (c && c.ws.readyState === WebSocket.OPEN) c.ws.send(payload);
  }
}
function listRoomSummaries() {
  const out = [];
  for (const r of rooms.values()) {
    const host = r.players.get(r.hostId);
    out.push({
      id: r.id,
      code: r.code,
      name: r.name,
      hostName: host?.name ?? "Host",
      players: r.players.size,
      maxPlayers: r.maxPlayers,
      botsCount: r.botsCount,
      phase: r.phase,
      mode: r.mode
    });
  }
  return out.sort((a, b) => (a.phase === "lobby" ? -1 : 1) - (b.phase === "lobby" ? -1 : 1));
}
function broadcastRoomList() {
  const msg = { type: "room_list", rooms: listRoomSummaries() };
  const payload = JSON.stringify(msg);
  for (const c of clients.values()) {
    if (!c.roomId && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}
function recordElimination(room, victim, killer, weaponName, headshot) {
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
  const entry = {
    id: ++room.killSeq,
    killerName: killer ? killer.name : "Blue Zone",
    victimName: victim.name,
    weaponName,
    headshot,
    timestamp: Date.now()
  };
  broadcastRoom(room, { type: "kill_feed", entry });
  if (room.mode === "friendly" && !victim.isBot) {
    setTimeout(() => {
      if (room.phase !== "playing") return;
      const sp = getSafeSpawnPoint(room, 1);
      victim.alive = true;
      victim.deadAt = void 0;
      victim.hp = victim.maxHp;
      victim.x = sp.x;
      victim.y = sp.y;
      victim.z = sp.z;
      if (pMeta) pMeta.alive = true;
    }, 5200);
    return;
  }
  if (room.mode === "islands_br") {
    checkMatchEnd(room);
  }
}
function checkMatchEnd(room) {
  if (room.phase !== "playing" || room.mode !== "islands_br") return;
  const alive = [];
  for (const e of room.entities.values()) if (e.alive) alive.push(e);
  if (alive.length <= 1) {
    room.phase = "ended";
    const winner = alive[0] ?? null;
    room.winnerId = winner?.id ?? null;
    room.winnerName = winner?.name ?? "Draw";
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
      type: "match_ended",
      winnerId: room.winnerId,
      winnerName: room.winnerName,
      placements
    });
    broadcastRoom(room, { type: "room_updated", room: serializeRoom(room) });
    broadcastRoomList();
  }
}
function startMatchInRoom(room) {
  room.phase = "playing";
  room.startedAt = Date.now();
  room.winnerId = null;
  room.winnerName = null;
  room.deathOrder = [];
  room.entities.clear();
  room.botMem.clear();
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
      stance: "stand",
      anim: "gun_hold",
      weaponId: "m416",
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
      vehicleId: null
    });
    idx++;
  }
  const effectiveBots = room.mode === "explore" ? 0 : room.botsCount;
  for (let b = 0; b < effectiveBots; b++) {
    const botId = `bot_${b + 1}`;
    const sp = getSafeSpawnPoint(room, idx++, false);
    const wChoice = WEAPONS[crypto.randomInt(Math.min(18, WEAPONS.length))];
    const lv = Math.random() < 0.6 ? 1 : 2;
    room.entities.set(botId, {
      id: botId,
      playerId: `BOT-${b + 1}`,
      name: BOT_NAMES[b % BOT_NAMES.length] + (b >= BOT_NAMES.length ? `-${b}` : ""),
      isBot: true,
      character: b % 2 === 0 ? "eldreda" : "soldier",
      x: sp.x,
      y: sp.y,
      z: sp.z,
      yaw: Math.random() * Math.PI * 2,
      pitch: 0,
      vx: 0,
      vz: 0,
      stance: "stand",
      anim: "run",
      weaponId: wChoice.id,
      firing: false,
      reloading: false,
      hp: 100,
      maxHp: 100,
      boost: 0,
      vestLv: lv,
      vestDur: VEST_ARMORS[lv].maxDurability,
      helmetLv: lv,
      helmetDur: HELMET_ARMORS[lv].maxDurability,
      alive: true,
      kills: 0,
      damageDealt: 0,
      vehicleId: null
    });
    room.botMem.set(botId, {
      goalX: room.zone.targetCenterX + (Math.random() - 0.5) * 90,
      goalZ: room.zone.targetCenterZ + (Math.random() - 0.5) * 90,
      strafePhase: Math.random() * Math.PI * 2,
      fireCooldown: 0.7 + Math.random() * 1.4,
      retargetAt: Date.now() + 4e3 + Math.random() * 4e3
    });
  }
  broadcastRoom(room, {
    type: "match_started",
    room: serializeRoom(room),
    entities: Array.from(room.entities.values()),
    loot: Array.from(room.loot.values()),
    vehicles: Array.from(room.vehicles.values())
  });
  broadcastRoomList();
}
function removeClientFromRoom(client) {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  client.roomId = null;
  syncProfileRoom(client);
  if (!room) return;
  room.players.delete(client.id);
  const ent = room.entities.get(client.id);
  if (ent) {
    if (room.phase === "playing" && room.mode === "islands_br" && ent.alive) {
      recordElimination(room, ent, null, "Disconnect", false);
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
      const nextHost = room.players.values().next().value;
      if (nextHost) {
        room.hostId = nextHost.id;
        nextHost.isHost = true;
      }
    }
    broadcastRoom(room, { type: "room_updated", room: serializeRoom(room) });
  }
  broadcastRoomList();
}
function handleMessage(client, raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (!msg || typeof msg.type !== "string") return;
  switch (msg.type) {
    case "list_rooms": {
      sendTo(client.ws, { type: "room_list", rooms: listRoomSummaries() });
      return;
    }
    case "register_profile": {
      const rec = upsertProfile(client, msg.playerId, msg.username);
      sendTo(client.ws, { type: "profile_registered", playerId: rec.playerId, username: rec.username });
      return;
    }
    case "search_player": {
      const q = sanitizeText(msg.query, "", 24);
      sendTo(client.ws, { type: "search_results", query: q, results: searchProfiles(q) });
      return;
    }
    case "create_room": {
      removeClientFromRoom(client);
      const rec = upsertProfile(client, msg.playerId, msg.playerName);
      const roomName = sanitizeText(msg.name, "Island Match", 28);
      const maxPlayers = Math.round(clampNum(msg.maxPlayers, 2, 16, 8));
      const mode = msg.mode === "friendly" ? "friendly" : msg.mode === "explore" ? "explore" : "islands_br";
      const botsCount = mode === "explore" ? 0 : Math.round(clampNum(msg.botsCount, 0, 16, 9));
      const character = msg.character === "soldier" ? "soldier" : "eldreda";
      const roomId = `r_${crypto.randomBytes(5).toString("hex")}`;
      const room = {
        id: roomId,
        code: makeRoomCode(),
        name: roomName,
        hostId: client.id,
        mode,
        maxPlayers,
        botsCount,
        phase: "lobby",
        createdAt: Date.now(),
        startedAt: 0,
        players: /* @__PURE__ */ new Map(),
        entities: /* @__PURE__ */ new Map(),
        botMem: /* @__PURE__ */ new Map(),
        loot: /* @__PURE__ */ new Map(),
        vehicles: /* @__PURE__ */ new Map(),
        zone: createInitialZone(mode),
        zonePhaseIdx: 0,
        zoneShrinkStartRadius: 420,
        zoneShrinkStartX: 0,
        zoneShrinkStartZ: 0,
        winnerId: null,
        winnerName: null,
        killSeq: 0,
        deathOrder: []
      };
      room.players.set(client.id, {
        id: client.id,
        playerId: rec.playerId,
        name: rec.username,
        ready: true,
        isHost: true,
        character,
        kills: 0,
        alive: true
      });
      rooms.set(roomId, room);
      client.roomId = roomId;
      syncProfileRoom(client);
      sendTo(client.ws, { type: "room_joined", room: serializeRoom(room), youId: client.id });
      broadcastRoomList();
      return;
    }
    case "join_room": {
      removeClientFromRoom(client);
      const rec = upsertProfile(client, msg.playerId, msg.playerName);
      const key = sanitizeText(msg.roomIdOrCode, "", 24);
      const character = msg.character === "soldier" ? "soldier" : "eldreda";
      const room = Array.from(rooms.values()).find(
        (r) => r.id === key || r.code.toUpperCase() === key.toUpperCase()
      );
      if (!room) {
        sendTo(client.ws, { type: "error", message: "Room not found. Check the room code." });
        return;
      }
      if (room.phase !== "lobby" && room.mode === "islands_br") {
        sendTo(client.ws, { type: "error", message: "That Battle Royale match already started." });
        return;
      }
      if (room.players.size >= room.maxPlayers) {
        sendTo(client.ws, { type: "error", message: "Room is full." });
        return;
      }
      room.players.set(client.id, {
        id: client.id,
        playerId: rec.playerId,
        name: rec.username,
        ready: true,
        isHost: false,
        character,
        kills: 0,
        alive: true
      });
      client.roomId = room.id;
      syncProfileRoom(client);
      sendTo(client.ws, { type: "room_joined", room: serializeRoom(room), youId: client.id });
      broadcastRoom(room, { type: "room_updated", room: serializeRoom(room) }, client.id);
      if (room.phase === "playing") {
        const sp = getSafeSpawnPoint(room, room.players.size);
        room.entities.set(client.id, {
          id: client.id,
          playerId: rec.playerId,
          name: rec.username,
          isBot: false,
          character,
          x: sp.x,
          y: sp.y,
          z: sp.z,
          yaw: 0,
          pitch: 0,
          vx: 0,
          vz: 0,
          stance: "stand",
          anim: "gun_hold",
          weaponId: "m416",
          firing: false,
          reloading: false,
          hp: 100,
          maxHp: 100,
          boost: 0,
          vestLv: 1,
          vestDur: 200,
          helmetLv: 1,
          helmetDur: 90,
          alive: true,
          kills: 0,
          damageDealt: 0,
          vehicleId: null
        });
        sendTo(client.ws, {
          type: "match_started",
          room: serializeRoom(room),
          entities: Array.from(room.entities.values()),
          loot: Array.from(room.loot.values()),
          vehicles: Array.from(room.vehicles.values())
        });
      }
      broadcastRoomList();
      return;
    }
    case "leave_room": {
      removeClientFromRoom(client);
      sendTo(client.ws, { type: "room_list", rooms: listRoomSummaries() });
      return;
    }
    case "set_ready": {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const pm = room?.players.get(client.id);
      if (!room || !pm) return;
      pm.ready = Boolean(msg.ready);
      broadcastRoom(room, { type: "room_updated", room: serializeRoom(room) });
      return;
    }
    case "start_match": {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      if (!room || room.hostId !== client.id || room.phase !== "lobby") return;
      startMatchInRoom(room);
      return;
    }
    case "restart_room": {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      if (!room || room.hostId !== client.id) return;
      room.phase = "lobby";
      room.entities.clear();
      room.botMem.clear();
      for (const pm of room.players.values()) {
        pm.alive = true;
        pm.kills = 0;
        pm.ready = true;
      }
      broadcastRoom(room, { type: "room_updated", room: serializeRoom(room) });
      broadcastRoomList();
      return;
    }
    case "player_state": {
      if (!client.roomId) return;
      const now = Date.now();
      if (now - client.lastStateAt < 30) return;
      client.lastStateAt = now;
      const room = rooms.get(client.roomId);
      const ent = room?.entities.get(client.id);
      if (!room || room.phase !== "playing" || !ent || !ent.alive) return;
      const s = msg.state;
      if (!s) return;
      ent.x = clampNum(s.x, -430, 430, ent.x);
      ent.y = clampNum(s.y, -15, 110, ent.y);
      ent.z = clampNum(s.z, -430, 430, ent.z);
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
      ent.vehicleId = typeof s.vehicleId === "string" && room.vehicles.has(s.vehicleId) ? s.vehicleId : null;
      return;
    }
    case "shoot": {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const shooter = room?.entities.get(client.id);
      if (!room || room.phase !== "playing" || !shooter || !shooter.alive) return;
      const w = WEAPON_BY_ID[msg.weaponId];
      if (!w) return;
      const now = Date.now();
      const minGapMs = Math.max(36, 1e3 / w.fireRateRps * 0.72);
      if (now - client.lastShotAt < minGapMs) return;
      client.lastShotAt = now;
      const ox = clampNum(msg.ox, -430, 430, shooter.x);
      const oy = clampNum(msg.oy, -15, 110, shooter.y + 1.4);
      const oz = clampNum(msg.oz, -430, 430, shooter.z);
      const dx = clampNum(msg.dx, -2, 2, 0);
      const dy = clampNum(msg.dy, -2, 2, 0);
      const dz = clampNum(msg.dz, -2, 2, -1);
      broadcastRoom(room, {
        type: "shot_fx",
        shooterId: shooter.id,
        weaponId: w.id,
        ox,
        oy,
        oz,
        dx,
        dy,
        dz
      }, client.id);
      if (msg.targetId) {
        const target = room.entities.get(msg.targetId);
        if (target && target.alive && target.id !== shooter.id) {
          if (room.mode === "friendly" && !target.isBot && !shooter.isBot) return;
          const dist = Math.hypot(target.x - ox, target.z - oz);
          const scaled = computeRangeScaledDamage(w, dist);
          if (scaled <= 0) return;
          const isHead = Boolean(msg.headshot);
          const raw2 = scaled * (isHead ? w.headshotMult : 1);
          const res = applyArmorDamage(raw2, isHead, target.vestLv, target.vestDur, target.helmetLv, target.helmetDur);
          target.vestLv = res.newVestLv;
          target.vestDur = res.newVestDur;
          target.helmetLv = res.newHelmetLv;
          target.helmetDur = res.newHelmetDur;
          target.hp = Math.max(0, target.hp - res.hpLoss);
          target.anim = "hit_reaction";
          shooter.damageDealt += res.hpLoss;
          broadcastRoom(room, {
            type: "blood_fx",
            x: target.x,
            y: target.y + (isHead ? 1.55 : 1.15),
            z: target.z,
            headshot: isHead
          });
          const killed = target.hp <= 0;
          sendTo(client.ws, {
            type: "hit_confirm",
            targetId: target.id,
            damage: res.hpLoss,
            headshot: isHead,
            killed
          });
          if (!target.isBot) {
            const tc = clients.get(target.id);
            if (tc) {
              sendTo(tc.ws, {
                type: "you_damaged",
                amount: res.hpLoss,
                byName: shooter.name,
                vestLv: target.vestLv,
                vestDur: target.vestDur,
                helmetLv: target.helmetLv,
                helmetDur: target.helmetDur,
                hp: target.hp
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
    case "pickup_loot": {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const ent = room?.entities.get(client.id);
      const loot = room?.loot.get(msg.lootId);
      if (!room || !ent || !ent.alive || !loot || loot.picked) return;
      if (Math.hypot(ent.x - loot.x, ent.z - loot.z) > 6.5) return;
      loot.picked = true;
      if (loot.kind === "vest" && loot.level && loot.level >= ent.vestLv) {
        ent.vestLv = loot.level;
        ent.vestDur = VEST_ARMORS[loot.level].maxDurability;
      } else if (loot.kind === "helmet" && loot.level && loot.level >= ent.helmetLv) {
        ent.helmetLv = loot.level;
        ent.helmetDur = HELMET_ARMORS[loot.level].maxDurability;
      }
      broadcastRoom(room, {
        type: "loot_picked",
        lootId: loot.id,
        byId: ent.id,
        kind: loot.kind,
        itemId: loot.itemId,
        level: loot.level,
        qty: loot.qty
      });
      return;
    }
    case "use_heal": {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const ent = room?.entities.get(client.id);
      const def = HEAL_ITEMS[msg.healId];
      if (!room || !ent || !ent.alive || !def) return;
      ent.hp = Math.min(ent.maxHp, ent.hp + def.healAmount);
      ent.boost = Math.min(100, ent.boost + def.boostAmount);
      return;
    }
    case "vehicle_enter": {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const ent = room?.entities.get(client.id);
      const v = room?.vehicles.get(msg.vehicleId);
      if (!room || !ent || !ent.alive || !v) return;
      if (v.driverId && v.driverId !== ent.id) return;
      if (Math.hypot(ent.x - v.x, ent.z - v.z) > 9) return;
      v.driverId = ent.id;
      ent.vehicleId = v.id;
      ent.stance = "drive";
      return;
    }
    case "vehicle_exit": {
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
      ent.x = clampNum(msg.x, -430, 430, ent.x);
      ent.y = clampNum(msg.y, -15, 110, ent.y);
      ent.z = clampNum(msg.z, -430, 430, ent.z);
      ent.stance = "stand";
      return;
    }
    case "vehicle_update": {
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      const v = room?.vehicles.get(msg.vehicleId);
      if (!room || !v || v.driverId !== client.id) return;
      v.x = clampNum(msg.x, -430, 430, v.x);
      v.y = clampNum(msg.y, -10, 80, v.y);
      v.z = clampNum(msg.z, -430, 430, v.z);
      v.yaw = clampNum(msg.yaw, -Math.PI * 4, Math.PI * 4, v.yaw);
      v.speed = clampNum(msg.speed, -25, 45, 0);
      return;
    }
  }
}
function tickRoom(room, dt) {
  if (room.phase !== "playing") return;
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
  const now = Date.now();
  const entitiesArr = Array.from(room.entities.values());
  for (const ent of entitiesArr) {
    if (!ent.alive) continue;
    if (room.zone.enabled) {
      const distFromZone = Math.hypot(ent.x - room.zone.centerX, ent.z - room.zone.centerZ);
      if (distFromZone > room.zone.currentRadius + 1.5) {
        ent.hp = Math.max(0, ent.hp - room.zone.damagePerSec * dt);
        if (ent.hp <= 0) {
          recordElimination(room, ent, null, "Blue Zone", false);
          continue;
        }
      }
    }
    if (ent.boost > 0) {
      ent.boost = Math.max(0, ent.boost - dt * 1.4);
      ent.hp = Math.min(ent.maxHp, ent.hp + dt * 1.8);
    }
    if (ent.isBot) {
      const mem = room.botMem.get(ent.id);
      if (!mem) continue;
      let nearest = null;
      let nearestD = 64;
      for (const other of entitiesArr) {
        if (!other.alive || other.id === ent.id) continue;
        if (room.mode === "friendly" && other.isBot) continue;
        const d = Math.hypot(other.x - ent.x, other.z - ent.z);
        if (d < nearestD) {
          nearestD = d;
          nearest = other;
        }
      }
      const distFromZone = Math.hypot(ent.x - room.zone.centerX, ent.z - room.zone.centerZ);
      if (room.zone.enabled && distFromZone > room.zone.targetRadius * 0.86 || now > mem.retargetAt) {
        const a = Math.random() * Math.PI * 2;
        const rr = Math.random() * (room.zone.enabled ? Math.max(8, room.zone.targetRadius * 0.6) : 95);
        mem.goalX = room.zone.targetCenterX + Math.cos(a) * rr;
        mem.goalZ = room.zone.targetCenterZ + Math.sin(a) * rr;
        mem.retargetAt = now + 4500 + Math.random() * 4500;
      }
      ent.firing = false;
      if (nearest && nearestD < 48) {
        const dx = nearest.x - ent.x;
        const dz = nearest.z - ent.z;
        ent.yaw = Math.atan2(-dx, -dz);
        mem.strafePhase += dt * 1.6;
        const moveX = -dz / Math.max(0.1, nearestD) * Math.sin(mem.strafePhase) * 3.4;
        const moveZ = dx / Math.max(0.1, nearestD) * Math.sin(mem.strafePhase) * 3.4;
        ent.x += moveX * dt;
        ent.z += moveZ * dt;
        ent.y = surfaceHeightAt(ent.x, ent.z);
        ent.stance = Math.sin(mem.strafePhase * 0.5) > 0.65 ? "sit" : "stand";
        ent.anim = ent.stance === "sit" ? "sit" : "gunplay";
        mem.fireCooldown -= dt;
        if (mem.fireCooldown <= 0) {
          const w = WEAPON_BY_ID[ent.weaponId] ?? WEAPONS[0];
          mem.fireCooldown = w.category === "bat" ? 1.1 : 0.6 + Math.random() * 0.6;
          ent.firing = true;
          broadcastRoom(room, {
            type: "shot_fx",
            shooterId: ent.id,
            weaponId: w.id,
            ox: ent.x,
            oy: ent.y + 1.35,
            oz: ent.z,
            dx: dx / Math.max(0.1, nearestD),
            dy: 0,
            dz: dz / Math.max(0.1, nearestD)
          });
          if (Math.random() < (nearestD < 22 ? 0.3 : 0.14)) {
            const scaled = computeRangeScaledDamage(w, nearestD) * 0.38;
            if (scaled > 0) {
              const res = applyArmorDamage(scaled, false, nearest.vestLv, nearest.vestDur, nearest.helmetLv, nearest.helmetDur);
              nearest.vestLv = res.newVestLv;
              nearest.vestDur = res.newVestDur;
              nearest.hp = Math.max(0, nearest.hp - res.hpLoss);
              ent.damageDealt += res.hpLoss;
              broadcastRoom(room, { type: "blood_fx", x: nearest.x, y: nearest.y + 1.15, z: nearest.z, headshot: false });
              if (!nearest.isBot) {
                const tc = clients.get(nearest.id);
                if (tc) {
                  sendTo(tc.ws, {
                    type: "you_damaged",
                    amount: res.hpLoss,
                    byName: ent.name,
                    vestLv: nearest.vestLv,
                    vestDur: nearest.vestDur,
                    helmetLv: nearest.helmetLv,
                    helmetDur: nearest.helmetDur,
                    hp: nearest.hp
                  });
                }
              }
              if (nearest.hp <= 0) recordElimination(room, nearest, ent, w.name, false);
            }
          }
        }
      } else {
        const gdx = mem.goalX - ent.x;
        const gdz = mem.goalZ - ent.z;
        const gd = Math.hypot(gdx, gdz);
        if (gd > 2.5) {
          const speed = room.zone.enabled && distFromZone > room.zone.currentRadius ? 6.6 : 4.6;
          ent.x += gdx / gd * speed * dt;
          ent.z += gdz / gd * speed * dt;
          ent.yaw = Math.atan2(-gdx, -gdz);
          ent.vx = gdx / gd * speed;
          ent.vz = gdz / gd * speed;
          ent.y = surfaceHeightAt(ent.x, ent.z);
          ent.anim = groundHeightAt(ent.x, ent.z) < -0.1 ? "swim" : speed > 5.5 ? "fast_run" : "run";
          ent.stance = ent.anim === "swim" ? "swim" : "stand";
        } else {
          ent.anim = "idle";
        }
      }
    }
  }
  let aliveCount = 0;
  for (const e of room.entities.values()) if (e.alive) aliveCount++;
  broadcastRoom(room, {
    type: "world_tick",
    entities: entitiesArr,
    vehicles: Array.from(room.vehicles.values()),
    zone: { ...room.zone },
    aliveCount
  });
}
async function main() {
  const app = express();
  app.use(express.json({ limit: "16kb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, players: clients.size, directory: profileDirectory.size });
  });
  app.get("/api/rooms", (_req, res) => {
    res.json({ rooms: listRoomSummaries() });
  });
  app.get("/api/players/search", (req, res) => {
    const q = sanitizeText(req.query.q, "", 24);
    res.json({ results: searchProfiles(q) });
  });
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 16384 });
  wss.on("connection", (ws) => {
    const client = {
      id: `p_${crypto.randomBytes(5).toString("hex")}`,
      playerId: makePlayerId(),
      ws,
      roomId: null,
      playerName: "Survivor",
      lastShotAt: 0,
      lastStateAt: 0
    };
    clients.set(client.id, client);
    sendTo(ws, { type: "welcome", clientId: client.id });
    sendTo(ws, { type: "room_list", rooms: listRoomSummaries() });
    ws.on("message", (data) => handleMessage(client, String(data)));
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
    ws.on("close", cleanup);
    ws.on("error", cleanup);
  });
  let lastTick = Date.now();
  setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.25, (now - lastTick) / 1e3);
    lastTick = now;
    for (const room of rooms.values()) tickRoom(room, dt);
  }, 100);
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    const publicDir = path.resolve(__dirname, "public");
    if (fs.existsSync(distDir)) app.use(express.static(distDir));
    if (fs.existsSync(publicDir)) app.use(express.static(publicDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.resolve(distDir, "index.html"));
    });
  }
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Wildzone Battle Royale server listening on http://0.0.0.0:${PORT} (${IS_PROD ? "prod" : "dev"})`);
  });
}
main().catch((err) => {
  console.error("Server boot failed:", err);
  process.exit(1);
});
