import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addItemToInventory,
  canCraft,
  checkEndings,
  computeEnemyAlert,
  consumeItem,
  countItem,
  craftItem,
  createInitialInventory,
  createInitialVitals,
  deserializeSave,
  equipItem,
  evaluateMissions,
  formatClock,
  moveInventorySlot,
  serializeSave,
  stepVitals,
} from './survival';
import { ambientTempC, biomeAt, getZoneAt, groundHeightAt, isPointInWater } from './terrain';

test('terrain heightmap is deterministic and spawns on dry flat ground', () => {
  const h1 = groundHeightAt(0, 56);
  const h2 = groundHeightAt(0, 56);
  assert.equal(h1, h2);
  assert.ok(h1 > 1.2, `Expected dry spawn beach height > 1.2, got ${h1}`);
  assert.equal(isPointInWater(0, 56), false);
  assert.ok(groundHeightAt(10, -74) > 18, 'North Ridge Tower summit should be elevated');
  assert.equal(biomeAt(-40, -60), 'snow');
  assert.equal(biomeAt(155, 0), 'ocean');
});

test('zone detection honors safe zone around campfire, danger zones, and hidden camp', () => {
  assert.equal(getZoneAt(0, 56, false, true).kind, 'safe');
  assert.equal(getZoneAt(30, 30, true, true).kind, 'safe');
  assert.equal(getZoneAt(10, -74, false, false).kind, 'danger');
  assert.equal(getZoneAt(64, -26, false, false).kind, 'danger');
  assert.equal(getZoneAt(-36, 46, false, false).label, 'Hidden Ridge Camp');
  assert.ok(ambientTempC(-40, -60, 22, 'storm', false, 0) < 0);
});

test('inventory add, stack, drag-drop swap, and equip work cleanly', () => {
  let inv = createInitialInventory();
  const initialWood = countItem(inv, 'wood');
  const res = addItemToInventory(inv, 'wood', 4);
  inv = res.slots;
  assert.equal(res.added, 4);
  assert.equal(countItem(inv, 'wood'), initialWood + 4);

  // Swap slot 0 with empty slot 12
  const swapped = moveInventorySlot(inv, 0, 12);
  assert.equal(swapped[0], null);
  assert.equal(swapped[12]?.itemId, 'wood');

  // Craft Stone Axe and equip it
  const crafted = craftItem('r_stone_axe', inv, false);
  assert.equal(crafted.ok, true);
  assert.equal(countItem(crafted.slots, 'stone_axe'), 1);

  const axeIdx = crafted.slots.findIndex((s) => s?.itemId === 'stone_axe');
  const eq = equipItem(
    crafted.slots,
    { tool: null, weapon: null, clothing: null, pack: null },
    axeIdx,
  );
  assert.equal(eq.equipment.tool, 'stone_axe');
  assert.equal(eq.slots[axeIdx], null);
});

test('campfire-gated recipes enforce campfire proximity', () => {
  const withMeat = addItemToInventory(createInitialInventory(), 'raw_meat', 2).slots;
  assert.equal(canCraft('r_cooked_meat', withMeat, false).ok, false);
  const cooked = craftItem('r_cooked_meat', withMeat, true);
  assert.equal(cooked.ok, true);
  assert.equal(countItem(cooked.slots, 'cooked_meat'), 1);
  assert.equal(countItem(cooked.slots, 'raw_meat'), 1);
});

test('consumeItem restores vitals and energy and decrements quantity', () => {
  const inv = createInitialInventory();
  const lowVitals = { ...createInitialVitals(), hunger: 50, thirst: 40, health: 70, energy: 60 };
  const berryIdx = inv.findIndex((s) => s?.itemId === 'berries');
  const res = consumeItem(inv, lowVitals, berryIdx);
  assert.ok(res.vitals.hunger > 50);
  assert.ok(res.vitals.thirst > 40);
  assert.ok(res.vitals.energy > 60);
  assert.equal(res.slots[berryIdx]?.qty, 2);
});

test('stepVitals drains under sprint/storm and recovers during sleep near campfire', () => {
  const base = createInitialVitals();
  const drained = stepVitals(base, 10, {
    difficulty: 'hardcore',
    sprinting: true,
    swimming: false,
    climbing: false,
    nearCampfire: false,
    inSafeZone: false,
    weather: 'storm',
    timeOfDay: 22,
    warmthBonus: 0,
    hasPack: false,
  });
  assert.ok(drained.stamina < base.stamina);
  assert.ok(drained.hunger < base.hunger);
  assert.ok(drained.thirst < base.thirst);
  assert.ok(drained.energy < base.energy);
  assert.ok(drained.warmth < base.warmth);

  const rested = stepVitals({ ...drained, health: 60, hunger: 80, thirst: 80, energy: 30 }, 5, {
    difficulty: 'survivor',
    sprinting: false,
    swimming: false,
    climbing: false,
    sleeping: true,
    nearCampfire: true,
    inSafeZone: true,
    weather: 'sunny',
    timeOfDay: 12,
    warmthBonus: 20,
    hasPack: false,
  });
  assert.ok(rested.warmth > drained.warmth);
  assert.ok(rested.energy > 50);
  assert.ok(rested.health > 60);
});

test('enemy alert respects safe zone, sound, sight, and difficulty', () => {
  const safeCheck = computeEnemyAlert({
    distance: 4,
    playerSprinting: true,
    playerSwinging: true,
    isNight: true,
    inLineOfSight: true,
    difficulty: 'hardcore',
    playerInSafeZone: true,
  });
  assert.equal(safeCheck.alerted, false);

  const nightSprint = computeEnemyAlert({
    distance: 11,
    playerSprinting: true,
    playerSwinging: false,
    isNight: true,
    inLineOfSight: true,
    difficulty: 'survivor',
    playerInSafeZone: false,
  });
  assert.equal(nightSprint.alerted, true);
});

test('missions advance and endings trigger properly', () => {
  const evalRes = evaluateMissions({ m_gather_supplies: 6, m_build_shelter: 0 }, []);
  assert.ok(evalRes.completed.includes('m_gather_supplies'));
  assert.equal(evalRes.activeId, 'm_build_shelter');

  assert.equal(checkEndings({ health: 0, radioFixed: false, relicActivated: false }).ending, 'defeat');
  assert.equal(checkEndings({ health: 80, radioFixed: true, relicActivated: false }).ending, 'rescue');
  assert.equal(checkEndings({ health: 80, radioFixed: false, relicActivated: true }).ending, 'ascension');
  assert.equal(checkEndings({ health: 80, radioFixed: false, relicActivated: false }).ending, null);
});

test('save serialization round-trips safely and rejects corrupt data', () => {
  const payload = {
    version: 2,
    timestamp: Date.now(),
    difficulty: 'survivor' as const,
    day: 2,
    timeOfDay: 14.5,
    weather: 'rain' as const,
    vitals: createInitialVitals(),
    playerX: 4,
    playerY: 3.1,
    playerZ: 51,
    playerYaw: 0.4,
    inventory: createInitialInventory(),
    equipment: { tool: 'stone_axe', weapon: null, clothing: null, pack: null },
    structures: [],
    documentsFound: ['doc_manifest'],
    landmarksFound: ['crash_site'],
    customMarkers: [{ id: 'm1', label: 'Camp', x: 12, z: 30, color: '#d99b43' }],
    companionMode: 'follow' as const,
    companionX: 2,
    companionZ: 53,
    missionsProgress: { m_gather_supplies: 6 },
    missionsCompleted: ['m_gather_supplies'],
    kills: 1,
    harvests: 4,
    playTimeSec: 120,
    radioFixed: false,
    relicActivated: false,
  };
  const restored = deserializeSave(serializeSave(payload));
  assert.ok(restored);
  assert.equal(restored.day, 2);
  assert.equal(restored.equipment.tool, 'stone_axe');
  assert.equal(restored.customMarkers?.length, 1);
  assert.equal(deserializeSave('{broken json'), null);
  assert.equal(formatClock(14.5), '14:30');
});
