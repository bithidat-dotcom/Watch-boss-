import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BAT_LIST,
  HELMET_ARMORS,
  MACHINE_GUN_LIST,
  MINIGUN_LIST,
  PISTOL_LIST,
  VEST_ARMORS,
  WEAPON_BY_ID,
  WEAPONS,
  applyArmorDamage,
  computeRangeScaledDamage,
} from './weapons';
import {
  BRIDGE_DEFS,
  CAMP_TENT_SITES,
  CONCRETE_BUILDING_SITES,
  HOUSE_SITES,
  ISLAND_DEFS,
  ROAD_SEGMENTS,
  biomeAt,
  bridgeHeightAt,
  surfaceHeightAt,
} from './terrain';

test('arsenal contains 20 machine guns/SMGs/DMRs (incl. AK-47 Scoped, X-LOOK AR, M4A1, AKS-74U, MP5, CAR-15, P90 & PP-19 GLBs), 5 miniguns, 5 pistols, and 4 bats', () => {
  assert.equal(MACHINE_GUN_LIST.length, 20);
  assert.equal(MINIGUN_LIST.length, 5);
  assert.equal(PISTOL_LIST.length, 5);
  assert.equal(BAT_LIST.length, 4);
  assert.equal(WEAPONS.length, 34);
  const ids = new Set(WEAPONS.map((w) => w.id));
  assert.equal(ids.size, 34);
  assert.ok(WEAPON_BY_ID.pp19_vityaz, 'pp19_vityaz must exist');
  assert.ok(WEAPON_BY_ID.pp19_bizon, 'pp19_bizon must exist');
  assert.ok(WEAPON_BY_ID.ak47_scoped, 'ak47_scoped must exist');
  assert.ok(WEAPON_BY_ID.vss_vintorez, 'vss_vintorez must exist');
  assert.ok(WEAPON_BY_ID.car15, 'car15 must exist');
  assert.ok(WEAPON_BY_ID.p90, 'p90 must exist');
  assert.ok(WEAPON_BY_ID.aks74u, 'aks74u must exist');
  assert.ok(WEAPON_BY_ID.mp5, 'mp5 must exist');
  assert.ok(WEAPON_BY_ID.xlook_ar, 'xlook_ar must exist');
  assert.ok(WEAPON_BY_ID.m4a1, 'm4a1 must exist');
});

test('armor levels 1-3 reduce damage and degrade durability accurately', () => {
  const lv1 = applyArmorDamage(40, false, 1, VEST_ARMORS[1].maxDurability, 0, 0);
  const lv3 = applyArmorDamage(40, false, 3, VEST_ARMORS[3].maxDurability, 0, 0);
  assert.ok(lv3.hpLoss < lv1.hpLoss, 'Level 3 vest must mitigate more damage than Level 1');
  assert.ok(lv1.newVestDur < VEST_ARMORS[1].maxDurability);

  const helm = applyArmorDamage(50, true, 0, 0, 2, HELMET_ARMORS[2].maxDurability);
  assert.ok(helm.hpLoss < 50);
  assert.ok(helm.newHelmetDur < HELMET_ARMORS[2].maxDurability);
});

test('computeRangeScaledDamage enforces each weapon fixed max range and linear falloff', () => {
  const pistol = WEAPON_BY_ID.p92;
  const mg = WEAPON_BY_ID.m416;
  const bat = WEAPON_BY_ID.carbon_bat;
  assert.equal(computeRangeScaledDamage(pistol, 10), pistol.damage);
  const mid = computeRangeScaledDamage(pistol, pistol.range * 0.85);
  assert.ok(mid > 0 && mid < pistol.damage, `Expected falloff damage, got ${mid}`);
  assert.equal(computeRangeScaledDamage(pistol, pistol.range + 0.1), 0);
  assert.ok(mg.range > pistol.range, 'Rifle range must exceed pistol range');
  assert.equal(computeRangeScaledDamage(bat, bat.range + 1), 0);
});

test('expanded 1560m 6-island map includes Ironhaven Concrete District, ice mountain, arid island, emerald camp island, camp tents, flat pads, and 5 bridges', () => {
  assert.equal(ISLAND_DEFS.length, 6);
  assert.ok(ROAD_SEGMENTS.length >= 20);
  assert.equal(BRIDGE_DEFS.length, 5);
  assert.ok(HOUSE_SITES.length >= 15);
  assert.ok(CAMP_TENT_SITES.length >= 10);
  assert.ok(CONCRETE_BUILDING_SITES.length >= 6);

  // Every house pad must be very flat around its center
  for (const hs of HOUSE_SITES) {
    const hCenter = surfaceHeightAt(hs.x, hs.z);
    const hSide = surfaceHeightAt(hs.x + 8, hs.z + 6);
    assert.ok(Math.abs(hCenter - hSide) < 0.35, `House pad ${hs.id} should be extra flat (${hCenter} vs ${hSide})`);
  }

  // Every concrete building pad must be flat under the building footprint
  for (const cb of CONCRETE_BUILDING_SITES) {
    const hCenter = surfaceHeightAt(cb.x, cb.z);
    const hSide = surfaceHeightAt(cb.x + 8, cb.z + 6);
    assert.ok(Math.abs(hCenter - hSide) < 0.35, `Concrete building pad ${cb.id} should be flat (${hCenter} vs ${hSide})`);
  }

  // Every camp tent pad must be flat under the tent footprint
  for (const ts of CAMP_TENT_SITES) {
    const hCenter = surfaceHeightAt(ts.x, ts.z);
    const hSide = surfaceHeightAt(ts.x + 3.5, ts.z + 2.5);
    assert.ok(Math.abs(hCenter - hSide) < 0.45, `Camp tent pad ${ts.id} should be flat (${hCenter} vs ${hSide})`);
  }

  const iceBiome = biomeAt(-4, -348);
  assert.ok(iceBiome === 'snow' || iceBiome === 'ice', `Expected snow/ice on north island, got ${iceBiome}`);
  const aridBiome = biomeAt(356, 8);
  assert.ok(aridBiome === 'desert' || aridBiome === 'rock', `Expected desert/rock on east island, got ${aridBiome}`);
  const campBiome = biomeAt(-318, -252);
  assert.ok(campBiome === 'forest' || campBiome === 'grass', `Expected forest/grass on emerald camp island, got ${campBiome}`);
  const concreteBiome = biomeAt(334, -278);
  assert.ok(concreteBiome === 'rock' || concreteBiome === 'grass' || concreteBiome === 'forest', `Expected urban/grass on Ironhaven Concrete District, got ${concreteBiome}`);

  const bh = bridgeHeightAt(-11, -210);
  assert.ok(bh !== null && bh > 4.0, `Expected north bridge deck > 4.0, got ${bh}`);
  assert.ok(surfaceHeightAt(-11, -210) >= 4.5);

  const nwBh = bridgeHeightAt(-178, -146);
  assert.ok(nwBh !== null && nwBh > 4.0, `Expected NW Timber Span bridge deck > 4.0, got ${nwBh}`);

  const neBh = bridgeHeightAt(180, -147);
  assert.ok(neBh !== null && neBh > 4.0, `Expected NE Iron Span bridge deck > 4.0, got ${neBh}`);
});
