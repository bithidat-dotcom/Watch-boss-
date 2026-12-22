import {
  DIFFICULTY_PRESETS,
  ITEMS,
  MISSIONS,
  RECIPES,
  TOTAL_INVENTORY_SLOTS,
} from './catalog';
import { ambientTempC } from './terrain';
import type {
  Difficulty,
  EndingType,
  EquipSlot,
  InventorySlot,
  SaveData,
  Vitals,
  WeatherType,
} from './types';

export function createInitialInventory(): (InventorySlot | null)[] {
  const slots: (InventorySlot | null)[] = Array.from(
    { length: TOTAL_INVENTORY_SLOTS },
    () => null,
  );
  // Modest starter kit salvaged from the plane crash
  slots[0] = { itemId: 'wood', qty: 6 };
  slots[1] = { itemId: 'stone', qty: 4 };
  slots[2] = { itemId: 'leaves', qty: 5 };
  slots[3] = { itemId: 'berries', qty: 3 };
  slots[4] = { itemId: 'clean_water', qty: 2 };
  slots[5] = { itemId: 'bandage', qty: 1 };
  slots[6] = { itemId: 'scrap', qty: 2 };
  return slots;
}

export function createInitialVitals(): Vitals {
  return {
    health: 100,
    maxHealth: 100,
    stamina: 100,
    maxStamina: 100,
    hunger: 92,
    maxHunger: 100,
    thirst: 90,
    maxThirst: 100,
    energy: 95,
    maxEnergy: 100,
    warmth: 85,
    temperatureC: 22,
  };
}

export function countItem(inventory: (InventorySlot | null)[], itemId: string): number {
  let total = 0;
  for (const s of inventory) {
    if (s && s.itemId === itemId) total += s.qty;
  }
  return total;
}

export function addItemToInventory(
  inventory: (InventorySlot | null)[],
  itemId: string,
  qty: number,
): { slots: (InventorySlot | null)[]; added: number } {
  const def = ITEMS[itemId];
  if (!def || qty <= 0) return { slots: inventory, added: 0 };
  const next = inventory.map((s) => (s ? { ...s } : null));
  let remaining = qty;

  // Stack into existing slots first
  for (let i = 0; i < next.length && remaining > 0; i++) {
    const slot = next[i];
    if (slot && slot.itemId === itemId && slot.qty < def.maxStack) {
      const space = def.maxStack - slot.qty;
      const move = Math.min(space, remaining);
      slot.qty += move;
      remaining -= move;
    }
  }
  // Fill empty slots
  for (let i = 0; i < next.length && remaining > 0; i++) {
    if (!next[i]) {
      const move = Math.min(def.maxStack, remaining);
      next[i] = { itemId, qty: move };
      remaining -= move;
    }
  }

  return { slots: next, added: qty - remaining };
}

export function removeItemFromInventory(
  inventory: (InventorySlot | null)[],
  itemId: string,
  qty: number,
): (InventorySlot | null)[] {
  const next = inventory.map((s) => (s ? { ...s } : null));
  let remaining = qty;
  for (let i = next.length - 1; i >= 0 && remaining > 0; i--) {
    const slot = next[i];
    if (slot && slot.itemId === itemId) {
      const take = Math.min(slot.qty, remaining);
      slot.qty -= take;
      remaining -= take;
      if (slot.qty <= 0) next[i] = null;
    }
  }
  return next;
}

export function moveInventorySlot(
  inventory: (InventorySlot | null)[],
  fromIdx: number,
  toIdx: number,
): (InventorySlot | null)[] {
  if (
    fromIdx === toIdx ||
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= inventory.length ||
    toIdx >= inventory.length
  ) {
    return inventory;
  }
  const next = inventory.map((s) => (s ? { ...s } : null));
  const a = next[fromIdx];
  const b = next[toIdx];
  if (!a) return inventory;

  // Stack if identical item and space allows
  if (b && b.itemId === a.itemId) {
    const def = ITEMS[a.itemId];
    const space = (def?.maxStack ?? 99) - b.qty;
    if (space > 0) {
      const move = Math.min(space, a.qty);
      b.qty += move;
      a.qty -= move;
      if (a.qty <= 0) next[fromIdx] = null;
      return next;
    }
  }

  next[toIdx] = a;
  next[fromIdx] = b;
  return next;
}

export function canCraft(
  recipeId: string,
  inventory: (InventorySlot | null)[],
  nearCampfire: boolean,
): { ok: boolean; reason?: string } {
  const recipe = RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { ok: false, reason: 'Recipe not found' };
  if (recipe.requiresCampfire && !nearCampfire) {
    return { ok: false, reason: 'Requires a nearby lit campfire' };
  }
  for (const ing of recipe.ingredients) {
    if (countItem(inventory, ing.itemId) < ing.qty) {
      return { ok: false, reason: `Need ${ing.qty} ${ITEMS[ing.itemId]?.name ?? ing.itemId}` };
    }
  }
  return { ok: true };
}

export function craftItem(
  recipeId: string,
  inventory: (InventorySlot | null)[],
  nearCampfire: boolean,
): { ok: boolean; slots: (InventorySlot | null)[]; outputId?: string; reason?: string } {
  const check = canCraft(recipeId, inventory, nearCampfire);
  if (!check.ok) return { ok: false, slots: inventory, reason: check.reason };
  const recipe = RECIPES.find((r) => r.id === recipeId)!;
  let next = inventory;
  for (const ing of recipe.ingredients) {
    next = removeItemFromInventory(next, ing.itemId, ing.qty);
  }
  const added = addItemToInventory(next, recipe.outputId, recipe.outputQty);
  return { ok: true, slots: added.slots, outputId: recipe.outputId };
}

export function equipItem(
  inventory: (InventorySlot | null)[],
  equipment: Record<EquipSlot, string | null>,
  slotIndex: number,
): {
  slots: (InventorySlot | null)[];
  equipment: Record<EquipSlot, string | null>;
  equippedSlot?: EquipSlot;
} {
  const slot = inventory[slotIndex];
  if (!slot) return { slots: inventory, equipment };
  const def = ITEMS[slot.itemId];
  if (!def || !def.equipSlot) return { slots: inventory, equipment };

  const target = def.equipSlot;
  const nextSlots = inventory.map((s) => (s ? { ...s } : null));
  const nextEq = { ...equipment };
  const prevId = nextEq[target];

  nextEq[target] = slot.itemId;
  nextSlots[slotIndex] = prevId ? { itemId: prevId, qty: 1 } : null;
  return { slots: nextSlots, equipment: nextEq, equippedSlot: target };
}

export function unequipItem(
  inventory: (InventorySlot | null)[],
  equipment: Record<EquipSlot, string | null>,
  equipSlot: EquipSlot,
): { slots: (InventorySlot | null)[]; equipment: Record<EquipSlot, string | null> } {
  const current = equipment[equipSlot];
  if (!current) return { slots: inventory, equipment };
  const res = addItemToInventory(inventory, current, 1);
  if (res.added === 0) return { slots: inventory, equipment };
  return { slots: res.slots, equipment: { ...equipment, [equipSlot]: null } };
}

export function consumeItem(
  inventory: (InventorySlot | null)[],
  vitals: Vitals,
  slotIndex: number,
): { slots: (InventorySlot | null)[]; vitals: Vitals; consumedName?: string } {
  const slot = inventory[slotIndex];
  if (!slot) return { slots: inventory, vitals };
  const def = ITEMS[slot.itemId];
  if (
    !def ||
    (!def.heal && !def.hungerRestore && !def.thirstRestore && !def.staminaRestore && !def.energyRestore)
  ) {
    return { slots: inventory, vitals };
  }

  const nextVitals: Vitals = {
    ...vitals,
    health: clamp(vitals.health + (def.heal ?? 0), 0, vitals.maxHealth),
    hunger: clamp(vitals.hunger + (def.hungerRestore ?? 0), 0, vitals.maxHunger),
    thirst: clamp(vitals.thirst + (def.thirstRestore ?? 0), 0, vitals.maxThirst),
    stamina: clamp(vitals.stamina + (def.staminaRestore ?? 0), 0, vitals.maxStamina),
    energy: clamp((vitals.energy ?? 90) + (def.energyRestore ?? 0), 0, vitals.maxEnergy ?? 100),
  };

  const nextSlots = inventory.map((s) => (s ? { ...s } : null));
  if (slot.qty > 1) {
    nextSlots[slotIndex] = { ...slot, qty: slot.qty - 1 };
  } else {
    nextSlots[slotIndex] = null;
  }

  return { slots: nextSlots, vitals: nextVitals, consumedName: def.name };
}

export function stepVitals(
  vitals: Vitals,
  dt: number,
  opts: {
    difficulty: Difficulty;
    sprinting: boolean;
    swimming: boolean;
    climbing: boolean;
    sitting?: boolean;
    sleeping?: boolean;
    nearCampfire: boolean;
    inSafeZone: boolean;
    weather: WeatherType;
    timeOfDay: number;
    warmthBonus: number;
    hasPack: boolean;
    playerX?: number;
    playerZ?: number;
  },
): Vitals {
  const preset = DIFFICULTY_PRESETS[opts.difficulty];
  const isNight = opts.timeOfDay < 6 || opts.timeOfDay >= 19.5;
  const packMult = opts.hasPack ? 0.72 : 1.0;

  let hunger = vitals.hunger - dt * 0.22 * preset.hungerDrain * (opts.sprinting ? 1.35 : opts.sleeping ? 0.45 : 1);
  let thirst = vitals.thirst - dt * 0.29 * preset.thirstDrain * (opts.sprinting || opts.climbing ? 1.35 : opts.sleeping ? 0.45 : 1);

  let energy = vitals.energy ?? 95;
  const maxEnergy = vitals.maxEnergy ?? 100;
  if (opts.sleeping) {
    energy += dt * 16;
  } else if (opts.sitting && opts.nearCampfire) {
    energy += dt * 4.5;
  } else {
    const drain = (opts.sprinting ? 0.45 : opts.swimming || opts.climbing ? 0.35 : 0.12) * packMult;
    energy -= dt * drain;
  }

  let stamina = vitals.stamina;
  if (opts.sprinting) {
    stamina -= dt * 15 * packMult;
  } else if (opts.swimming) {
    stamina -= dt * 7 * packMult;
  } else if (opts.climbing) {
    stamina -= dt * 10 * packMult;
  } else {
    const regenRate = hunger > 25 && thirst > 25 && energy > 18 ? 16 : 7;
    stamina += dt * regenRate;
  }

  const temperatureC = ambientTempC(
    opts.playerX ?? 0,
    opts.playerZ ?? 56,
    opts.timeOfDay,
    opts.weather,
    opts.nearCampfire,
    opts.warmthBonus,
  );

  // Ambient warmth target
  let targetWarmth = 78 + opts.warmthBonus * 0.5;
  if (temperatureC < 10) targetWarmth -= (10 - temperatureC) * 2.2;
  if (isNight) targetWarmth -= 24;
  if (opts.weather === 'rain') targetWarmth -= 16;
  if (opts.weather === 'storm') targetWarmth -= 28;
  if (opts.weather === 'fog') targetWarmth -= 8;
  if (opts.swimming) targetWarmth -= 24;
  if (opts.nearCampfire) targetWarmth = Math.max(targetWarmth, 96);

  const warmthRate = targetWarmth > vitals.warmth ? 4.2 : 1.4;
  let warmth = vitals.warmth + Math.sign(targetWarmth - vitals.warmth) * Math.min(Math.abs(targetWarmth - vitals.warmth), dt * warmthRate);

  hunger = clamp(hunger, 0, vitals.maxHunger);
  thirst = clamp(thirst, 0, vitals.maxThirst);
  stamina = clamp(stamina, 0, vitals.maxStamina);
  energy = clamp(energy, 0, maxEnergy);
  warmth = clamp(warmth, 0, 100);

  let health = vitals.health;
  if (hunger <= 0) health -= dt * 2.2 * preset.enemyDamageMult;
  if (thirst <= 0) health -= dt * 2.8 * preset.enemyDamageMult;
  if (warmth <= 8) health -= dt * 2.0 * preset.enemyDamageMult;
  if (opts.sleeping && opts.nearCampfire && hunger > 25 && thirst > 25) {
    health += dt * 4.0;
  } else if (opts.inSafeZone && opts.nearCampfire && hunger > 40 && thirst > 40) {
    health += dt * 1.8;
  } else if (hunger > 75 && thirst > 75 && warmth > 55 && energy > 35) {
    health += dt * 0.5;
  }
  health = clamp(health, 0, vitals.maxHealth);

  return {
    ...vitals,
    health,
    stamina,
    hunger,
    thirst,
    energy,
    maxEnergy,
    warmth,
    temperatureC,
  };
}

export function computeEnemyAlert(opts: {
  distance: number;
  playerSprinting: boolean;
  playerSwinging: boolean;
  isNight: boolean;
  inLineOfSight: boolean;
  difficulty: Difficulty;
  playerInSafeZone: boolean;
}): { alerted: boolean; detectionStrength: number } {
  if (opts.playerInSafeZone) {
    return { alerted: false, detectionStrength: 0 };
  }
  const preset = DIFFICULTY_PRESETS[opts.difficulty];
  const sightRange = (opts.isNight ? 18 : 13) * preset.enemyDetectMult;
  const soundRange = (opts.playerSwinging ? 22 : opts.playerSprinting ? 17 : 8) * preset.enemyDetectMult;

  let strength = 0;
  if (opts.inLineOfSight && opts.distance < sightRange) {
    strength = Math.max(strength, 1 - opts.distance / sightRange);
  }
  if (opts.distance < soundRange) {
    strength = Math.max(strength, (1 - opts.distance / soundRange) * 0.9);
  }
  return {
    alerted: strength > 0.22,
    detectionStrength: clamp(strength, 0, 1),
  };
}

export function evaluateMissions(
  progress: Record<string, number>,
  completed: string[],
): { completed: string[]; activeId: string; newlyCompleted: string[] } {
  const nextCompleted = new Set(completed);
  const newlyCompleted: string[] = [];

  for (const m of MISSIONS) {
    const val = progress[m.id] ?? 0;
    if (val >= m.targetCount && !nextCompleted.has(m.id)) {
      nextCompleted.add(m.id);
      newlyCompleted.push(m.id);
    }
  }

  const nextArr = Array.from(nextCompleted);
  const nextMain = MISSIONS.find((m) => m.type === 'main' && !nextCompleted.has(m.id));
  const nextAny = MISSIONS.find((m) => !nextCompleted.has(m.id));
  return {
    completed: nextArr,
    activeId: (nextMain ?? nextAny ?? MISSIONS[0]).id,
    newlyCompleted,
  };
}

export function checkEndings(opts: {
  health: number;
  radioFixed: boolean;
  relicActivated: boolean;
}): { ending: EndingType; summary: string } {
  if (opts.health <= 0) {
    return {
      ending: 'defeat',
      summary: 'The island claimed another survivor before rescue could arrive.',
    };
  }
  if (opts.radioFixed) {
    return {
      ending: 'rescue',
      summary: 'Your repaired beacon cut through the storm. A coastal rescue vessel locked onto Flight 418 and reached you and Maya at dawn.',
    };
  }
  if (opts.relicActivated) {
    return {
      ending: 'ascension',
      summary: 'The Echo Cave monolith harmonized with both shards, silencing the island storm and clearing the skies forever for you and Maya.',
    };
  }
  return { ending: null, summary: '' };
}

export function serializeSave(data: SaveData): string {
  return JSON.stringify(data);
}

export function deserializeSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (
      !parsed ||
      (parsed.version !== 1 && parsed.version !== 2) ||
      !parsed.vitals ||
      !Array.isArray(parsed.inventory) ||
      typeof parsed.playerX !== 'number'
    ) {
      return null;
    }
    // Backfill v1 saves with energy & temperatureC
    const vitals: Vitals = {
      ...createInitialVitals(),
      ...parsed.vitals,
      energy: parsed.vitals.energy ?? 95,
      maxEnergy: parsed.vitals.maxEnergy ?? 100,
      temperatureC: parsed.vitals.temperatureC ?? 22,
    };
    return {
      ...(parsed as SaveData),
      vitals,
    };
  } catch {
    return null;
  }
}

export function nextWeatherType(current: WeatherType, day: number, rand: number): WeatherType {
  if (day <= 1 && current === 'sunny' && rand < 0.65) return 'sunny';
  if (rand < 0.42) return 'sunny';
  if (rand < 0.64) return 'fog';
  if (rand < 0.87) return 'rain';
  return 'storm';
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function formatClock(timeOfDay: number): string {
  const normalized = ((timeOfDay % 24) + 24) % 24;
  const hrs = Math.floor(normalized);
  const mins = Math.floor((normalized - hrs) * 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}
