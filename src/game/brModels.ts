import * as THREE from 'three';
import type { LoadedGameAssets } from './assets';
import type { LootNetState, VehicleKind } from './netTypes';
import type { MaterialLibrary } from './textures';
import { BRIDGE_DEFS, ROAD_SEGMENTS, groundHeightAt, type CampTentSiteDef } from './terrain';
import { AMMO_COLORS, WEAPON_BY_ID, type WeaponDef } from './weapons';

export interface VehicleSpec {
  label: string;
  maxSpeed: number;     // m/s
  reverseSpeed: number; // m/s
  accel: number;        // m/s^2
  brake: number;        // m/s^2
  turnRate: number;     // rad/s
  grip: number;         // lateral damping strength
  hitRadius: number;    // solid collision & roadkill radius (m)
  camDist: number;
  camHeight: number;
  maxHp: number;
}

export const VEHICLE_SPECS: Record<VehicleKind, VehicleSpec> = {
  vaz_2101:          { label: 'VAZ-2101',         maxSpeed: 36, reverseSpeed: 13, accel: 21, brake: 34, turnRate: 2.15, grip: 5.2, hitRadius: 2.05, camDist: 8.0,  camHeight: 3.4, maxHp: 320 },
  ford_transit:      { label: 'Ford Transit',     maxSpeed: 31, reverseSpeed: 11, accel: 16, brake: 28, turnRate: 1.75, grip: 4.4, hitRadius: 2.45, camDist: 9.6,  camHeight: 4.2, maxHp: 460 },
  ural_4320:         { label: 'Ural-4320',        maxSpeed: 27, reverseSpeed: 9,  accel: 13, brake: 24, turnRate: 1.48, grip: 3.9, hitRadius: 2.95, camDist: 11.4, camHeight: 4.9, maxHp: 680 },
  chevy_optra:       { label: 'Chevy Optra',      maxSpeed: 39, reverseSpeed: 14, accel: 24, brake: 36, turnRate: 2.25, grip: 5.5, hitRadius: 2.10, camDist: 8.2,  camHeight: 3.4, maxHp: 340 },
  chevy_cobalt:      { label: 'Chevy Cobalt LT',  maxSpeed: 41, reverseSpeed: 15, accel: 25, brake: 37, turnRate: 2.30, grip: 5.7, hitRadius: 2.10, camDist: 8.2,  camHeight: 3.4, maxHp: 340 },
  chevy_trailblazer: { label: 'Trailblazer EXT',  maxSpeed: 35, reverseSpeed: 13, accel: 20, brake: 32, turnRate: 1.92, grip: 5.0, hitRadius: 2.35, camDist: 9.2,  camHeight: 4.0, maxHp: 480 },
  chevy_tahoe:       { label: 'Chevy Tahoe',      maxSpeed: 36, reverseSpeed: 13, accel: 21, brake: 32, turnRate: 1.88, grip: 5.1, hitRadius: 2.45, camDist: 9.5,  camHeight: 4.1, maxHp: 520 },
  chevy_silverado:   { label: 'Silverado 2020',   maxSpeed: 34, reverseSpeed: 12, accel: 19, brake: 30, turnRate: 1.76, grip: 4.9, hitRadius: 2.70, camDist: 10.4, camHeight: 4.4, maxHp: 600 },
  buggy:             { label: 'Buggy',            maxSpeed: 40, reverseSpeed: 15, accel: 26, brake: 36, turnRate: 2.4,  grip: 5.8, hitRadius: 1.9,  camDist: 7.8,  camHeight: 3.3, maxHp: 280 },
  suv:               { label: 'SUV',              maxSpeed: 34, reverseSpeed: 13, accel: 19, brake: 30, turnRate: 1.9,  grip: 4.8, hitRadius: 2.25, camDist: 8.8,  camHeight: 3.9, maxHp: 440 },
  pickup:            { label: 'Pickup',           maxSpeed: 33, reverseSpeed: 12, accel: 18, brake: 29, turnRate: 1.85, grip: 4.6, hitRadius: 2.35, camDist: 9.2,  camHeight: 3.9, maxHp: 450 },
  coupe:             { label: 'Coupe',            maxSpeed: 44, reverseSpeed: 16, accel: 28, brake: 38, turnRate: 2.3,  grip: 5.5, hitRadius: 1.95, camDist: 8.0,  camHeight: 3.3, maxHp: 300 },
};

/** Detailed 3D weapon model — uses real uploaded GLBs for PP-19 Vityaz, PP-19 Bizon, AK-47 Scoped & VSS Vintorez! */
export function createWeaponMesh(weaponId: string, assets?: LoadedGameAssets | null): THREE.Group {
  if (weaponId === 'pp19_vityaz' && assets?.pp19VityazScene) {
    return assets.pp19VityazScene.clone(true);
  }
  if (weaponId === 'pp19_bizon' && assets?.pp19BizonScene) {
    return assets.pp19BizonScene.clone(true);
  }
  if (weaponId === 'ak47_scoped' && assets?.ak47ScopeScene) {
    return assets.ak47ScopeScene.clone(true);
  }
  if (weaponId === 'vss_vintorez' && assets?.vssScene) {
    return assets.vssScene.clone(true);
  }
  const def: WeaponDef = WEAPON_BY_ID[weaponId] ?? WEAPON_BY_ID.m416;
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: def.barrelColor,
    roughness: 0.42,
    metalness: def.category === 'bat' ? 0.35 : 0.72,
  });
  const accMat = new THREE.MeshStandardMaterial({
    color: def.accentColor,
    roughness: 0.58,
    metalness: def.category === 'minigun' ? 0.65 : 0.25,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d21,
    roughness: 0.5,
    metalness: 0.75,
  });

  if (def.category === 'bat') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.021, 0.28, 10), accMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.06;
    const taper = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.019, 0.56, 12), bodyMat);
    taper.rotation.x = Math.PI / 2;
    taper.position.z = -0.34;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), darkMat);
    knob.position.z = 0.2;
    g.add(handle, taper, knob);

    if (def.id === 'spiked_bat') {
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.055, 5), darkMat);
        spike.position.set(Math.cos(ang) * 0.042, Math.sin(ang) * 0.042, -0.44 - (i % 3) * 0.07);
        spike.rotation.z = ang - Math.PI / 2;
        g.add(spike);
      }
    }
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    return g;
  }

  if (def.category === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.052, def.length * 0.78), bodyMat);
    slide.position.set(0, 0.035, -def.length * 0.22);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.036, def.length * 0.68), darkMat);
    frame.position.set(0, 0.0, -def.length * 0.16);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.12, 0.055), accMat);
    grip.position.set(0, -0.058, 0.02);
    grip.rotation.x = 0.22;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, def.length * 0.45, 8), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.032, -def.length * 0.56);
    g.add(slide, frame, grip, barrel);
    return g;
  }

  if (def.category === 'minigun') {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.15, 0.34), bodyMat);
    housing.position.set(0, 0.0, -0.06);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.14, 12), accMat);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0.09, -0.06, -0.04);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.24), darkMat);
    handle.position.set(0, 0.125, -0.1);
    const rearGrip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.07), darkMat);
    rearGrip.position.set(0, -0.05, 0.12);

    // Rotary multi-barrel cluster
    const barrelCluster = new THREE.Group();
    barrelCluster.name = 'rotaryBarrels';
    barrelCluster.position.set(0, 0.0, -0.44);
    const bCount = def.id === 'm134_vulcan' || def.id === 'gatling_x' ? 6 : 2;
    for (let i = 0; i < bCount; i++) {
      const a = (i / bCount) * Math.PI * 2;
      const rad = bCount > 2 ? 0.038 : 0.016;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.62, 8), darkMat);
      b.rotation.x = Math.PI / 2;
      b.position.set(Math.cos(a) * rad, Math.sin(a) * rad, 0);
      barrelCluster.add(b);
    }
    if (bCount > 2) {
      const clamp1 = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.035, 12), accMat);
      clamp1.rotation.x = Math.PI / 2;
      clamp1.position.z = -0.12;
      const clamp2 = clamp1.clone();
      clamp2.position.z = 0.14;
      barrelCluster.add(clamp1, clamp2);
    }
    g.add(housing, drum, handle, rearGrip, barrelCluster);
    return g;
  }

  // Machine Gun / Rifle (10 variants)
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.088, 0.34), bodyMat);
  receiver.position.set(0, 0.01, -0.06);
  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.065, def.length * 0.42), accMat);
  handguard.position.set(0, 0.012, -0.28);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, def.length * 0.56, 8), darkMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.024, -def.length * 0.46);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.082, 0.24), accMat);
  stock.position.set(0, -0.005, 0.22);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.048), darkMat);
  grip.position.set(0, -0.075, 0.04);
  grip.rotation.x = 0.25;
  const optic = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.042, 0.1), darkMat);
  optic.position.set(0, 0.075, -0.04);

  if (def.id === 'dp28') {
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 14), darkMat);
    pan.position.set(0, 0.075, -0.14);
    g.add(pan);
  } else {
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.14, 0.055), darkMat);
    mag.position.set(0, -0.085, -0.13);
    mag.rotation.x = -0.16;
    g.add(mag);
  }

  g.add(receiver, handguard, barrel, stock, grip, optic);
  return g;
}

const _vehShadowGeo = new THREE.CircleGeometry(1, 18);
const _vehShadowMat = new THREE.MeshBasicMaterial({
  color: 0x050806,
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
});

function wrapWithContactShadow(model: THREE.Group, rx: number, rz: number): THREE.Group {
  const g = new THREE.Group();
  g.add(model);
  const sh = new THREE.Mesh(_vehShadowGeo, _vehShadowMat);
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.04;
  sh.scale.set(rx, rz, 1);
  g.add(sh);
  return g;
}

/** Realistic drivable vehicle meshes — uses ONLY real uploaded GLB car models (no fake procedural box cars). */
export function createVehicleModel(kind: VehicleKind, _color: number, assets?: LoadedGameAssets | null): THREE.Group | null {
  if (kind === 'ford_transit' && assets?.fordTransitScene) {
    return wrapWithContactShadow(assets.fordTransitScene.clone(true), 1.55, 3.05);
  }
  if (kind === 'vaz_2101' && assets?.vaz2101Scene) {
    return wrapWithContactShadow(assets.vaz2101Scene.clone(true), 1.35, 2.45);
  }
  if (kind === 'ural_4320' && assets?.ural4320Scene) {
    return wrapWithContactShadow(assets.ural4320Scene.clone(true), 1.85, 3.85);
  }
  if (kind === 'chevy_optra' && assets?.chevyOptraScene) {
    return wrapWithContactShadow(assets.chevyOptraScene.clone(true), 1.35, 2.55);
  }
  if (kind === 'chevy_cobalt' && assets?.chevyCobaltScene) {
    return wrapWithContactShadow(assets.chevyCobaltScene.clone(true), 1.35, 2.55);
  }
  if (kind === 'chevy_trailblazer' && assets?.chevyTrailblazerScene) {
    return wrapWithContactShadow(assets.chevyTrailblazerScene.clone(true), 1.55, 2.85);
  }
  if (kind === 'chevy_tahoe' && assets?.chevyTahoeScene) {
    return wrapWithContactShadow(assets.chevyTahoeScene.clone(true), 1.65, 2.95);
  }
  if (kind === 'chevy_silverado' && assets?.chevySilveradoScene) {
    return wrapWithContactShadow(assets.chevySilveradoScene.clone(true), 1.75, 3.25);
  }
  return null;
}

/** Heavy Armored Tank tactical cover landmark. */
export function createTankCoverModel(): THREE.Group {
  const g = new THREE.Group();
  const olive = new THREE.MeshStandardMaterial({ color: 0x3b4836, roughness: 0.72, metalness: 0.35 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x262a2d, roughness: 0.62, metalness: 0.55 });
  const trackMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.92 });

  // Treads
  [-1.35, 1.35].forEach((tx) => {
    const tread = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.95, 5.8), trackMat);
    tread.position.set(tx, 0.48, 0);
    tread.castShadow = true;
    tread.receiveShadow = true;
    g.add(tread);
  });

  // Armored hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.05, 5.2), olive);
  hull.position.set(0, 0.95, 0);
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  // Turret + long barrel
  const turret = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.78, 2.35), olive);
  turret.position.set(0, 1.85, 0.2);
  turret.castShadow = true;
  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.16, 10), steel);
  hatch.position.set(0.35, 2.28, 0.3);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.12, 4.1, 10), steel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 1.85, -2.55);
  barrel.castShadow = true;
  g.add(turret, hatch, barrel);

  return g;
}

/** Cover crate box / concrete barrier / sandbag clusters. */
export function createCoverProp(kind: 'crate' | 'barrier' | 'sandbag', mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'crate') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.45, 1.85), mats.woodPlank);
    box.position.y = 0.725;
    box.castShadow = true;
    box.receiveShadow = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 1.9), mats.metalScrap);
    band.position.y = 0.75;
    g.add(box, band);
  } else if (kind === 'barrier') {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.15, 0.65), mats.stone);
    wall.position.y = 0.58;
    wall.castShadow = true;
    wall.receiveShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.36, 0.95), mats.darkStone);
    base.position.y = 0.18;
    g.add(wall, base);
  } else {
    const bagMat = new THREE.MeshStandardMaterial({ color: 0x9c8b6a, roughness: 0.95 });
    for (let row = 0; row < 3; row++) {
      for (let i = -1; i <= 1; i++) {
        const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.56, 4, 8), bagMat);
        bag.rotation.z = Math.PI / 2;
        bag.position.set(i * 0.92 + (row % 2) * 0.25, 0.2 + row * 0.34, 0);
        bag.castShadow = true;
        g.add(bag);
      }
    }
  }
  return g;
}

/** Composite multi-part realistic military/expedition camp tent with ridge pole, tarp, crate, bedroll, and stakes. */
export function createCampTentModel(variant: CampTentSiteDef['variant'], mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const colors: Record<CampTentSiteDef['variant'], number> = {
    olive: 0x4b5c3d,
    tan: 0xb69c72,
    blue: 0x2f5f8a,
    orange: 0xc95e28,
  };
  const canvasMat = new THREE.MeshStandardMaterial({
    color: colors[variant],
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x2c2925, roughness: 0.85 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f4b2b, roughness: 0.9 });
  const tarpMat = new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.95 });

  // Groundsheet floor tarp
  const floor = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 4.9), tarpMat);
  floor.position.y = 0.04;
  floor.receiveShadow = true;
  g.add(floor);

  // Two angled A-frame canvas roof panels
  const panelGeo = new THREE.BoxGeometry(2.55, 0.07, 4.8);
  const leftPanel = new THREE.Mesh(panelGeo, canvasMat);
  leftPanel.position.set(-0.96, 1.32, 0);
  leftPanel.rotation.z = 0.68;
  leftPanel.castShadow = true;
  leftPanel.receiveShadow = true;
  const rightPanel = new THREE.Mesh(panelGeo, canvasMat);
  rightPanel.position.set(0.96, 1.32, 0);
  rightPanel.rotation.z = -0.68;
  rightPanel.castShadow = true;
  rightPanel.receiveShadow = true;
  g.add(leftPanel, rightPanel);

  // Rear canvas triangular wall
  const rearGeo = new THREE.ConeGeometry(2.05, 2.38, 4);
  rearGeo.rotateY(Math.PI / 4);
  const rear = new THREE.Mesh(rearGeo, canvasMat);
  rear.scale.set(1.36, 1, 0.08);
  rear.position.set(0, 1.19, -2.36);
  rear.castShadow = true;
  g.add(rear);

  // Rolled front flap accent
  const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.85, 8), trimMat);
  flap.rotation.z = Math.PI / 2;
  flap.position.set(0, 2.02, 2.35);
  g.add(flap);

  // Wooden ridge beam & twin vertical support poles
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5.2, 8), woodMat);
  ridge.rotation.x = Math.PI / 2;
  ridge.position.y = 2.34;
  const frontPole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.4, 8), woodMat);
  frontPole.position.set(0, 1.2, 2.36);
  const rearPole = frontPole.clone();
  rearPole.position.z = -2.36;
  g.add(ridge, frontPole, rearPole);

  // Corner wooden pegs
  const stakeGeo = new THREE.CylinderGeometry(0.03, 0.015, 0.36, 6);
  for (const sx of [-2.05, 2.05]) {
    for (const sz of [-2.35, 2.35]) {
      const stake = new THREE.Mesh(stakeGeo, woodMat);
      stake.position.set(sx, 0.14, sz);
      stake.rotation.z = sx < 0 ? 0.3 : -0.3;
      g.add(stake);
    }
  }

  // Interior camp supply crate & bedroll for visual storytelling
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 0.72), mats.woodPlank);
  crate.position.set(-0.92, 0.34, -0.8);
  crate.castShadow = true;
  const bedroll = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.22, 1.95), new THREE.MeshStandardMaterial({ color: 0x3b4d3e, roughness: 0.96 }));
  bedroll.position.set(0.85, 0.16, -0.5);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.38), new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.9 }));
  pillow.position.set(0.85, 0.32, -1.25);
  g.add(crate, bedroll, pillow);

  return g;
}

/** World ground loot pickup icon with tactical colored ring. */
export function createLootPickupMesh(loot: LootNetState, assets?: LoadedGameAssets | null): THREE.Group {
  const g = new THREE.Group();
  let ringColor = 0xf59e0b;
  if (loot.kind === 'ammo') {
    ringColor = AMMO_COLORS[loot.itemId as keyof typeof AMMO_COLORS] ?? 0x94a3b8;
  } else if (loot.kind === 'vest' || loot.kind === 'helmet') {
    ringColor = loot.level === 3 ? 0xef4444 : loot.level === 2 ? 0x3b82f6 : 0x10b981;
  } else if (loot.kind === 'heal') {
    ringColor = 0x22c55e;
  }

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.58, 18),
    new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  g.add(ring);

  if (loot.kind === 'weapon') {
    const wm = createWeaponMesh(loot.itemId, assets);
    wm.position.y = 0.42;
    wm.rotation.set(0.15, 0.6, 0.12);
    wm.name = 'spin';
    g.add(wm);
  } else if (loot.kind === 'ammo') {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.26, 0.34),
      new THREE.MeshStandardMaterial({ color: ringColor, roughness: 0.5, metalness: 0.3 }),
    );
    box.position.y = 0.22;
    box.name = 'spin';
    g.add(box);
  } else if (loot.kind === 'vest') {
    const vest = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.52, 0.24),
      new THREE.MeshStandardMaterial({ color: ringColor, roughness: 0.65, metalness: 0.2 }),
    );
    vest.position.y = 0.42;
    vest.name = 'spin';
    g.add(vest);
  } else if (loot.kind === 'helmet') {
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 10),
      new THREE.MeshStandardMaterial({ color: ringColor, roughness: 0.42, metalness: 0.45 }),
    );
    helm.scale.set(1, 0.88, 1.1);
    helm.position.y = 0.38;
    helm.name = 'spin';
    g.add(helm);
  } else {
    const med = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.28, 0.38),
      new THREE.MeshStandardMaterial({ color: loot.itemId === 'energy_drink' ? 0x38bdf8 : 0xf8fafc, roughness: 0.4 }),
    );
    med.position.y = 0.26;
    med.name = 'spin';
    g.add(med);
  }

  return g;
}

/** Build terrain-hugging paved asphalt roads with lane markings + island bridges. */
export function buildRoadsAndBridges(): THREE.Group {
  const group = new THREE.Group();

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x36393c,
    roughness: 0.92,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const stripeMat = new THREE.MeshBasicMaterial({
    color: 0xe6c35a,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x9aa0a6,
    roughness: 0.86,
    metalness: 0.08,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.5,
    metalness: 0.7,
  });

  // Paved road ribbons hugging terrain smoothly
  for (const s of ROAD_SEGMENTS) {
    const dx = s.x2 - s.x1;
    const dz = s.z2 - s.z1;
    const len = Math.hypot(dx, dz);
    const steps = Math.max(4, Math.ceil(len / 5));
    const nx = -dz / Math.max(0.01, len);
    const nz = dx / Math.max(0.01, len);
    const hw = s.width * 0.5;

    const verts: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = s.x1 + dx * t;
      const cz = s.z1 + dz * t;
      const yL = groundHeightAt(cx - nx * hw, cz - nz * hw) + 0.14;
      const yR = groundHeightAt(cx + nx * hw, cz + nz * hw) + 0.14;
      const yC = Math.max(yL, yR, groundHeightAt(cx, cz) + 0.16);

      verts.push(cx - nx * hw, yC, cz - nz * hw);
      verts.push(cx + nx * hw, yC, cz + nz * hw);
      uvs.push(0, t * len * 0.1, 1, t * len * 0.1);

      if (i < steps) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }

      // Dashed yellow center line every ~10m
      if (i < steps && i % 2 === 0) {
        const mx = cx + (dx / steps) * 0.45;
        const mz = cz + (dz / steps) * 0.45;
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.24, len / steps * 0.55), stripeMat);
        dash.rotation.x = -Math.PI / 2;
        dash.rotation.z = -Math.atan2(dx, dz);
        dash.position.set(mx, groundHeightAt(mx, mz) + 0.2, mz);
        group.add(dash);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const roadMesh = new THREE.Mesh(geo, asphaltMat);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);
  }

  // Multi-island bridges with concrete deck, guardrails, and steel pillars
  for (const b of BRIDGE_DEFS) {
    const dx = b.x2 - b.x1;
    const dz = b.z2 - b.z1;
    const len = Math.hypot(dx, dz) + 8;
    const yaw = Math.atan2(dx, dz);

    const bg = new THREE.Group();
    bg.position.set((b.x1 + b.x2) * 0.5, b.deckY, (b.z1 + b.z2) * 0.5);
    bg.rotation.y = yaw;

    const deck = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.7, len), concreteMat);
    deck.position.y = -0.35;
    deck.receiveShadow = true;
    deck.castShadow = true;
    bg.add(deck);

    [-b.width * 0.48, b.width * 0.48].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.05, len), steelMat);
      rail.position.set(rx, 0.52, 0);
      rail.castShadow = true;
      bg.add(rail);
    });

    // Support piers into ocean
    const pierCount = Math.max(2, Math.floor(len / 18));
    for (let i = 0; i <= pierCount; i++) {
      const pz = -len * 0.42 + (i / pierCount) * (len * 0.84);
      [-b.width * 0.36, b.width * 0.36].forEach((px) => {
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 16, 8), concreteMat);
        pier.position.set(px, -8.2, pz);
        bg.add(pier);
      });
    }

    group.add(bg);
  }

  return group;
}

/** Lightweight multi-blade 3D crossed grass tuft (15 triangles, 1 draw call when instanced!) */
export function createInstancedGrassGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const blades = [
    { x: 0, z: 0, rot: 0, h: 0.78, w: 0.14, lean: 0.14 },
    { x: 0.12, z: 0.06, rot: 1.25, h: 0.64, w: 0.12, lean: 0.18 },
    { x: -0.11, z: 0.08, rot: 2.55, h: 0.72, w: 0.13, lean: 0.16 },
    { x: 0.04, z: -0.12, rot: 3.9, h: 0.56, w: 0.11, lean: 0.15 },
    { x: -0.06, z: -0.09, rot: 5.1, h: 0.68, w: 0.12, lean: 0.17 },
  ];

  for (const b of blades) {
    const c = Math.cos(b.rot);
    const s = Math.sin(b.rot);
    const hw = b.w * 0.5;
    const lx0 = b.x - c * hw;
    const lz0 = b.z - s * hw;
    const rx0 = b.x + c * hw;
    const rz0 = b.z + s * hw;

    const tipX = b.x - s * b.lean;
    const tipZ = b.z + c * b.lean;
    const midY = b.h * 0.52;
    const midOff = b.lean * 0.35;
    const mlx = b.x - c * hw * 0.58 - s * midOff;
    const mlz = b.z - s * hw * 0.58 + c * midOff;
    const mrx = b.x + c * hw * 0.58 - s * midOff;
    const mrz = b.z + s * hw * 0.58 + c * midOff;

    // Quad lower + tip triangle = 3 tris per blade (15 tris total per tuft)
    positions.push(
      lx0, 0, lz0, rx0, 0, rz0, mrx, midY, mrz,
      lx0, 0, lz0, mrx, midY, mrz, mlx, midY, mlz,
      mlx, midY, mlz, mrx, midY, mrz, tipX, b.h, tipZ,
    );
    // Slightly upward-biased normal for soft natural outdoor lighting
    for (let i = 0; i < 9; i++) {
      normals.push(-s * 0.32, 0.88, c * 0.32);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

/** Grounded residential house model placed immediately so houses are always visible at 100% load. */
export function createProceduralHouseModel(variant: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const wallColors = [0xd8cfc2, 0xc9d2cf, 0xd4be9e, 0xc2c6cc];
  const roofColors = [0x6e3a2c, 0x3b4956, 0x4b5548, 0x7a4b32];
  const wallMat = new THREE.MeshStandardMaterial({
    color: wallColors[variant % wallColors.length],
    roughness: 0.88,
    metalness: 0.04,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: roofColors[variant % roofColors.length],
    roughness: 0.78,
    metalness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3a322c, roughness: 0.86, metalness: 0.05 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x264152, roughness: 0.16, metalness: 0.65 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5d4027, roughness: 0.9, metalness: 0.02 });

  // Stone foundation slab
  const base = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.7, 9.0), mats.stone);
  base.position.y = 0.25;
  base.receiveShadow = true;
  g.add(base);

  // Main two-story residential body
  const body = new THREE.Mesh(new THREE.BoxGeometry(9.8, 5.2, 7.8), wallMat);
  body.position.y = 3.1;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Pitched gabled roof with overhang
  const roofGeo = new THREE.ConeGeometry(7.2, 2.7, 4);
  roofGeo.rotateY(Math.PI / 4);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.scale.set(1.06, 1.0, 0.88);
  roof.position.y = 7.0;
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // Front porch awning & wooden posts
  const porch = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.26, 2.4), roofMat);
  porch.position.set(0, 2.95, 4.8);
  g.add(porch);
  [-1.85, 1.85].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.5, 0.24), woodMat);
    post.position.set(px, 1.7, 5.7);
    g.add(post);
  });

  // Door & windows on front/back
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.35, 0.16), woodMat);
  door.position.set(0, 1.75, 3.92);
  g.add(door);

  const winGeo = new THREE.BoxGeometry(1.35, 1.15, 0.16);
  const frameGeo = new THREE.BoxGeometry(1.52, 1.32, 0.1);
  [
    [-3.0, 2.2, 3.92], [3.0, 2.2, 3.92],
    [-3.0, 4.45, 3.92], [0, 4.45, 3.92], [3.0, 4.45, 3.92],
    [-3.0, 2.2, -3.92], [3.0, 2.2, -3.92], [0, 4.45, -3.92],
  ].forEach(([wx, wy, wz]) => {
    const fr = new THREE.Mesh(frameGeo, trimMat);
    fr.position.set(wx, wy, wz);
    const gl = new THREE.Mesh(winGeo, winMat);
    gl.position.set(wx, wy, wz + (wz > 0 ? 0.04 : -0.04));
    g.add(fr, gl);
  });

  return g;
}

/** Visible sea perimeter boundary buoys & coastal warning markers lining WORLD_RADIUS. */
export function buildWorldBoundaryMarkers(worldRadius: number): THREE.Group {
  const g = new THREE.Group();
  const buoyGeo = new THREE.CylinderGeometry(0.85, 1.25, 3.2, 8);
  const capGeo = new THREE.SphereGeometry(0.75, 8, 6);
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.2 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.52, metalness: 0.1 });
  const rockGeo = new THREE.DodecahedronGeometry(6.5, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.94, metalness: 0.02 });

  const count = 48;
  const r = worldRadius - 12;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const buoy = new THREE.Mesh(buoyGeo, i % 2 === 0 ? redMat : whiteMat);
    buoy.position.set(x, 1.1, z);
    const cap = new THREE.Mesh(capGeo, i % 2 === 0 ? whiteMat : redMat);
    cap.position.set(x, 3.0, z);
    g.add(buoy, cap);

    if (i % 3 === 0) {
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(Math.cos(a) * (worldRadius + 16), 1.8 + (i % 4) * 1.4, Math.sin(a) * (worldRadius + 16));
      rock.scale.set(1.8 + (i % 3) * 0.6, 0.9 + (i % 2) * 0.8, 1.6);
      rock.rotation.y = a;
      g.add(rock);
    }
  }
  return g;
}

