import * as THREE from 'three';
import type { AnimalSpecies, BuildPieceType, EnemyArchetype } from './types';
import type { MaterialLibrary } from './textures';

export interface CharacterRig {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  forearmL: THREE.Group;
  armR: THREE.Group;
  forearmR: THREE.Group;
  legL: THREE.Group;
  shinL: THREE.Group;
  legR: THREE.Group;
  shinR: THREE.Group;
  heldMesh: THREE.Group;
  toolBar: THREE.Mesh;
}

export function addContactShadow(
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  radius: number,
  y = 0.04,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 18), mats.contactShadow);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.renderOrder = 1;
  parent.add(mesh);
  return mesh;
}

/**
 * Realistic sculpted human survivor character rig with anatomical proportions,
 * rounded limbs, articulated knees/elbows/spine/head, hair, and gear.
 * Named child joints bind directly to THREE.AnimationMixer tracks.
 */
function buildHumanRig(
  mats: MaterialLibrary,
  opts: {
    variant: 'boy' | 'girl';
  },
): CharacterRig {
  const isGirl = opts.variant === 'girl';
  const root = new THREE.Group();

  const jacketMat = new THREE.MeshStandardMaterial({
    color: isGirl ? 0x2f6d6a : 0x3b5947,
    roughness: 0.78,
    metalness: 0.04,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: isGirl ? 0xe4d4b7 : 0xc9b898,
    roughness: 0.88,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: isGirl ? 0x2e3640 : 0x3c3730,
    roughness: 0.84,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x241d18,
    roughness: 0.56,
    metalness: 0.08,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: isGirl ? 0xe2b695 : 0xd9aa86,
    roughness: 0.64,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: isGirl ? 0x3b2419 : 0x261c15,
    roughness: 0.72,
  });
  const packMat = new THREE.MeshStandardMaterial({
    color: isGirl ? 0x8d5f38 : 0x765132,
    roughness: 0.82,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isGirl ? 0xd9863b : 0xc98b34,
    roughness: 0.52,
  });

  // Hips root (y = 0.92m ground standing height)
  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.set(0, 0.92, 0);
  root.add(hips);

  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(isGirl ? 0.145 : 0.155, isGirl ? 0.155 : 0.15, 0.2, 12),
    pantsMat,
  );
  pelvis.scale.set(1.12, 1, 0.76);
  pelvis.castShadow = true;
  hips.add(pelvis);

  // Utility belt + buckle
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(isGirl ? 0.15 : 0.16, isGirl ? 0.15 : 0.16, 0.055, 12),
    bootMat,
  );
  belt.scale.set(1.12, 1, 0.78);
  belt.position.y = 0.08;
  hips.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.03), accentMat);
  buckle.position.set(0, 0.08, -0.125);
  hips.add(buckle);

  // Spine & Chest
  const spine = new THREE.Group();
  spine.name = 'spine';
  spine.position.set(0, 0.1, 0);
  hips.add(spine);

  const torsoW = isGirl ? 0.155 : 0.185;
  const waistW = isGirl ? 0.125 : 0.148;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(torsoW, waistW, 0.44, 14), jacketMat);
  torso.scale.set(1.18, 1, 0.72);
  torso.position.y = 0.22;
  torso.castShadow = true;
  spine.add(torso);

  // Shoulders cap
  const shoulders = new THREE.Mesh(
    new THREE.CapsuleGeometry(isGirl ? 0.08 : 0.095, isGirl ? 0.2 : 0.25, 6, 12),
    jacketMat,
  );
  shoulders.rotation.z = Math.PI / 2;
  shoulders.position.set(0, 0.41, 0);
  shoulders.castShadow = true;
  spine.add(shoulders);

  // Inner shirt V-collar & scarf
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.12, 0.16, 10), shirtMat);
  collar.position.set(0, 0.36, -0.055);
  spine.add(collar);

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.032, 8, 14), accentMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 0.45, 0);
  spine.add(scarf);

  // Backpack & Bedroll
  const pack = new THREE.Mesh(
    new THREE.CapsuleGeometry(isGirl ? 0.11 : 0.13, 0.2, 6, 10),
    packMat,
  );
  pack.scale.set(1.2, 1, 0.72);
  pack.position.set(0, 0.25, 0.16);
  pack.castShadow = true;
  spine.add(pack);

  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.32, 10), accentMat);
  roll.rotation.z = Math.PI / 2;
  roll.position.set(0, 0.44, 0.17);
  spine.add(roll);

  // Neck & Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.1, 10), skinMat);
  neck.position.set(0, 0.49, 0);
  spine.add(neck);

  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.54, 0);
  spine.add(head);

  // Sculpted cranium + jaw
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 14), skinMat);
  cranium.scale.set(0.92, 1.08, 1.0);
  cranium.position.set(0, 0.11, 0);
  cranium.castShadow = true;
  head.add(cranium);

  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.062, 0.09, 10), skinMat);
  jaw.scale.set(0.92, 1, 0.95);
  jaw.position.set(0, 0.045, -0.02);
  head.add(jaw);

  // Subtle nose & ears
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.045, 6), skinMat);
  nose.rotation.x = -Math.PI / 2.2;
  nose.position.set(0, 0.095, -0.115);
  head.add(nose);

  [-0.1, 0.1].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), skinMat);
    ear.scale.set(0.5, 1, 0.75);
    ear.position.set(ex, 0.1, 0.01);
    head.add(ear);
  });

  // Eyes & Brows
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf6f3ee });
  const irisMat = new THREE.MeshBasicMaterial({ color: isGirl ? 0x2c4b3d : 0x2d3540 });
  [-0.038, 0.038].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), eyeWhiteMat);
    eye.scale.set(1, 0.75, 0.5);
    eye.position.set(ex, 0.115, -0.104);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), irisMat);
    iris.position.set(ex, 0.115, -0.111);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.009, 0.012), hairMat);
    brow.position.set(ex, 0.136, -0.104);
    head.add(eye, iris, brow);
  });

  // Layered sculpted Hair
  const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.122, 14, 12), hairMat);
  hairCrown.scale.set(0.95, 1.02, 1.04);
  hairCrown.position.set(0, 0.135, 0.018);
  hairCrown.castShadow = true;
  head.add(hairCrown);

  if (isGirl) {
    // Ponytail + side bangs
    const ponytail = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 10), hairMat);
    ponytail.rotation.x = 0.42;
    ponytail.position.set(0, 0.08, 0.14);
    ponytail.castShadow = true;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.01, 6, 10), accentMat);
    band.position.set(0, 0.14, 0.11);
    band.rotation.x = 0.4;
    head.add(ponytail, band);
  } else {
    // Textured bangs tuft
    const bangs = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), hairMat);
    bangs.scale.set(1.25, 0.52, 0.9);
    bangs.position.set(0, 0.205, -0.055);
    head.add(bangs);
  }

  // Articulated Arms (upper arm + elbow + forearm + hand)
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.name = side < 0 ? 'armL' : 'armR';
    arm.position.set(side * (isGirl ? 0.205 : 0.235), 0.41, 0);

    const upper = new THREE.Mesh(
      new THREE.CapsuleGeometry(isGirl ? 0.044 : 0.052, 0.2, 6, 10),
      jacketMat,
    );
    upper.position.y = -0.13;
    upper.castShadow = true;
    arm.add(upper);

    const forearm = new THREE.Group();
    forearm.name = side < 0 ? 'forearmL' : 'forearmR';
    forearm.position.set(0, -0.27, 0);
    arm.add(forearm);

    const lower = new THREE.Mesh(
      new THREE.CapsuleGeometry(isGirl ? 0.037 : 0.044, 0.18, 6, 10),
      jacketMat,
    );
    lower.position.y = -0.12;
    lower.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), skinMat);
    hand.scale.set(0.85, 1.15, 0.72);
    hand.position.y = -0.25;
    forearm.add(lower, hand);

    return { arm, forearm };
  };

  const leftA = makeArm(-1);
  const rightA = makeArm(1);
  spine.add(leftA.arm, rightA.arm);

  // Held tool mount inside right hand
  const heldMesh = new THREE.Group();
  heldMesh.position.set(0, -0.25, -0.06);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.68, 8), mats.woodLog);
  handle.rotation.x = Math.PI / 2.2;
  heldMesh.add(handle);
  const toolBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.14), mats.metalScrap);
  toolBar.position.set(0, 0.08, -0.28);
  heldMesh.add(toolBar);
  rightA.forearm.add(heldMesh);

  // Articulated Legs (thigh + knee + shin + boot)
  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.name = side < 0 ? 'legL' : 'legR';
    leg.position.set(side * (isGirl ? 0.095 : 0.105), -0.05, 0);

    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(isGirl ? 0.064 : 0.072, 0.3, 6, 10),
      pantsMat,
    );
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    leg.add(thigh);

    const shin = new THREE.Group();
    shin.name = side < 0 ? 'shinL' : 'shinR';
    shin.position.set(0, -0.41, 0);
    leg.add(shin);

    const calf = new THREE.Mesh(
      new THREE.CapsuleGeometry(isGirl ? 0.052 : 0.058, 0.28, 6, 10),
      pantsMat,
    );
    calf.position.y = -0.18;
    calf.castShadow = true;

    const bootShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.064, 0.14, 10),
      bootMat,
    );
    bootShaft.position.y = -0.36;
    const bootFoot = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.052, 0.12, 6, 8),
      bootMat,
    );
    bootFoot.rotation.x = Math.PI / 2;
    bootFoot.scale.set(1.05, 1, 0.72);
    bootFoot.position.set(0, -0.42, -0.05);
    bootFoot.castShadow = true;

    shin.add(calf, bootShaft, bootFoot);
    return { leg, shin };
  };

  const leftL = makeLeg(-1);
  const rightL = makeLeg(1);
  hips.add(leftL.leg, rightL.leg);

  addContactShadow(root, mats, 0.56, 0.04);

  return {
    root,
    hips,
    spine,
    head,
    armL: leftA.arm,
    forearmL: leftA.forearm,
    armR: rightA.arm,
    forearmR: rightA.forearm,
    legL: leftL.leg,
    shinL: leftL.shin,
    legR: rightL.leg,
    shinR: rightL.shin,
    heldMesh,
    toolBar,
  };
}

export function createPlayerModel(mats: MaterialLibrary): CharacterRig {
  return buildHumanRig(mats, { variant: 'boy' });
}

export function createCompanionModel(mats: MaterialLibrary): CharacterRig {
  const rig = buildHumanRig(mats, { variant: 'girl' });
  rig.heldMesh.visible = false;
  return rig;
}

/** Realistic sculpted composite wildlife models for all 7 species (including Fox!). */
export function createAnimalModel(species: AnimalSpecies, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();

  if (species === 'deer') {
    const fur = new THREE.MeshStandardMaterial({ color: 0x99693f, roughness: 0.85 });
    const belly = new THREE.MeshStandardMaterial({ color: 0xdfd0b8, roughness: 0.9 });
    const horn = new THREE.MeshStandardMaterial({ color: 0x4b3827, roughness: 0.72 });
    const hoof = new THREE.MeshStandardMaterial({ color: 0x241e19, roughness: 0.65 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.82, 8, 12), fur);
    body.rotation.x = Math.PI / 2;
    body.scale.set(0.92, 1, 1.02);
    body.position.y = 1.02;
    body.castShadow = true;

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), belly);
    chest.scale.set(0.85, 0.7, 1.35);
    chest.position.set(0, 0.88, -0.15);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.58, 10), fur);
    neck.position.set(0, 1.4, -0.5);
    neck.rotation.x = 0.42;
    neck.castShadow = true;

    const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.22, 6, 10), fur);
    head.rotation.x = Math.PI / 2.2;
    head.position.set(0, 1.66, -0.74);
    head.castShadow = true;

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 6), belly);
    tail.rotation.x = -0.7;
    tail.position.set(0, 1.12, 0.66);
    g.add(body, chest, neck, head, tail);

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 6), fur);
      ear.position.set(side * 0.13, 1.76, -0.62);
      ear.rotation.z = side * -0.55;
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.48, 6), horn);
      a.position.set(side * 0.14, 1.94, -0.66);
      a.rotation.z = side * -0.35;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.26, 5), horn);
      b.position.set(side * 0.24, 2.04, -0.68);
      b.rotation.z = side * 0.5;
      g.add(ear, a, b);
    });

    [
      [-0.19, -0.4],
      [0.19, -0.4],
      [-0.19, 0.4],
      [0.19, 0.4],
    ].forEach(([lx, lz]) => {
      const l = new THREE.Group();
      l.position.set(lx, 0.85, lz);
      const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.036, 0.82, 8), fur);
      legMesh.position.y = -0.41;
      legMesh.castShadow = true;
      const hMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 0.09, 6), hoof);
      hMesh.position.y = -0.81;
      l.add(legMesh, hMesh);
      l.name = 'leg';
      g.add(l);
    });
    addContactShadow(g, mats, 0.72, 0.04);
  } else if (species === 'fox') {
    const fur = new THREE.MeshStandardMaterial({ color: 0xc95d28, roughness: 0.86 });
    const whiteFur = new THREE.MeshStandardMaterial({ color: 0xeee5d8, roughness: 0.9 });
    const darkFur = new THREE.MeshStandardMaterial({ color: 0x261d19, roughness: 0.82 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.52, 8, 10), fur);
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.52;
    body.castShadow = true;

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), whiteFur);
    chest.position.set(0, 0.53, -0.26);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), fur);
    head.scale.set(1.0, 0.9, 1.15);
    head.position.set(0, 0.68, -0.45);
    head.castShadow = true;

    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 8), fur);
    snout.rotation.x = -Math.PI / 2;
    snout.position.set(0, 0.64, -0.64);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), darkFur);
    nose.position.set(0, 0.64, -0.75);

    // Bushy white-tipped tail
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.42, 6, 10), fur);
    tail.rotation.x = 1.1;
    tail.position.set(0, 0.56, 0.48);
    tail.name = 'tail';
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), whiteFur);
    tailTip.position.set(0, 0.65, 0.72);

    [-0.08, 0.08].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 6), fur);
      ear.position.set(ex, 0.84, -0.42);
      const earTip = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.06, 6), darkFur);
      earTip.position.set(ex, 0.89, -0.42);
      g.add(ear, earTip);
    });

    [
      [-0.11, -0.22],
      [0.11, -0.22],
      [-0.11, 0.22],
      [0.11, 0.22],
    ].forEach(([lx, lz]) => {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.026, 0.44, 8), darkFur);
      l.position.set(lx, 0.22, lz);
      l.name = 'leg';
      g.add(l);
    });

    g.add(body, chest, head, snout, nose, tail, tailTip);
    addContactShadow(g, mats, 0.52, 0.03);
  } else if (species === 'rabbit') {
    const fur = new THREE.MeshStandardMaterial({ color: 0xb9aea0, roughness: 0.92 });
    const inner = new THREE.MeshStandardMaterial({ color: 0xe8ded2, roughness: 0.9 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), fur);
    body.scale.set(0.9, 0.85, 1.3);
    body.position.y = 0.22;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), fur);
    head.position.set(0, 0.34, -0.25);
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), inner);
    tail.position.set(0, 0.22, 0.27);
    [-0.065, 0.065].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.18, 4, 6), fur);
      ear.position.set(ex, 0.54, -0.22);
      ear.rotation.x = -0.2;
      g.add(ear);
    });
    g.add(body, head, tail);
    addContactShadow(g, mats, 0.32, 0.03);
  } else if (species === 'wolf') {
    const fur = new THREE.MeshStandardMaterial({ color: 0x5c6266, roughness: 0.88 });
    const ruff = new THREE.MeshStandardMaterial({ color: 0x8f9496, roughness: 0.92 });
    const eye = new THREE.MeshBasicMaterial({ color: 0xf4c542 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.72, 8, 10), fur);
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.72;
    body.castShadow = true;
    const neck = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), ruff);
    neck.position.set(0, 0.8, -0.4);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), fur);
    head.scale.set(0.95, 0.9, 1.18);
    head.position.set(0, 0.94, -0.68);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 8), ruff);
    snout.rotation.x = -Math.PI / 2;
    snout.position.set(0, 0.9, -0.92);
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.38, 6, 8), fur);
    tail.rotation.x = 1.2;
    tail.position.set(0, 0.76, 0.68);
    [-0.1, 0.1].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 6), fur);
      ear.position.set(ex, 1.14, -0.64);
      const ey = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), eye);
      ey.position.set(ex * 0.85, 0.98, -0.84);
      g.add(ear, ey);
    });
    [
      [-0.17, -0.36],
      [0.17, -0.36],
      [-0.17, 0.36],
      [0.17, 0.36],
    ].forEach(([lx, lz]) => {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.58, 8), fur);
      l.position.set(lx, 0.29, lz);
      l.name = 'leg';
      g.add(l);
    });
    g.add(body, neck, head, snout, tail);
    addContactShadow(g, mats, 0.65, 0.04);
  } else if (species === 'bear') {
    const fur = new THREE.MeshStandardMaterial({ color: 0x422d1f, roughness: 0.93 });
    const snoutMat = new THREE.MeshStandardMaterial({ color: 0x735238, roughness: 0.88 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.52, 0.88, 10, 12), fur);
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.98;
    body.castShadow = true;
    const hump = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), fur);
    hump.position.set(0, 1.32, -0.36);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), fur);
    head.position.set(0, 1.24, -0.98);
    head.castShadow = true;
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.26, 8), snoutMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 1.15, -1.28);
    [-0.22, 0.22].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), fur);
      ear.position.set(ex, 1.5, -0.92);
      g.add(ear);
    });
    [
      [-0.34, -0.52],
      [0.34, -0.52],
      [-0.34, 0.52],
      [0.34, 0.52],
    ].forEach(([lx, lz]) => {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.68, 8), fur);
      l.position.set(lx, 0.34, lz);
      l.name = 'leg';
      g.add(l);
    });
    g.add(body, hump, head, snout);
    addContactShadow(g, mats, 1.05, 0.04);
  } else if (species === 'bird') {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe6e1d5, roughness: 0.75 });
    const wingTip = new THREE.MeshStandardMaterial({ color: 0x383e42, roughness: 0.75 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.32, 6, 8), bodyMat);
    body.rotation.x = Math.PI / 2;
    const wingL = new THREE.Group();
    const wL = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.025, 0.22), bodyMat);
    wL.position.x = -0.34;
    const wtL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.15), wingTip);
    wtL.position.x = -0.74;
    wingL.add(wL, wtL);
    wingL.name = 'wingL';
    const wingR = new THREE.Group();
    const wR = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.025, 0.22), bodyMat);
    wR.position.x = 0.34;
    const wtR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.15), wingTip);
    wtR.position.x = 0.74;
    wingR.add(wR, wtR);
    wingR.name = 'wingR';
    g.add(body, wingL, wingR);
  } else {
    const scaleMat = new THREE.MeshStandardMaterial({ color: 0x5ea3b5, roughness: 0.32, metalness: 0.45 });
    const finMat = new THREE.MeshStandardMaterial({ color: 0xd99b43, roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), scaleMat);
    body.scale.set(0.6, 0.75, 1.85);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.28, 5), finMat);
    tail.rotation.x = Math.PI / 2;
    tail.position.z = 0.42;
    tail.name = 'tail';
    const dorsal = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.24), finMat);
    dorsal.position.set(0, 0.18, -0.02);
    g.add(body, tail, dorsal);
  }

  return g;
}

/** 3 distinct hostile mysterious creature archetypes with emissive telegraph cues. */
export function createEnemyModel(archetype: EnemyArchetype, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();

  const ringMat = new THREE.MeshBasicMaterial({
    color: archetype === 'weeper' ? 0x3ec9b6 : 0xff5a36,
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const telegraphRing = new THREE.Mesh(
    new THREE.RingGeometry(archetype === 'brute' ? 1.4 : 0.9, archetype === 'brute' ? 1.85 : 1.2, 24),
    ringMat,
  );
  telegraphRing.rotation.x = -Math.PI / 2;
  telegraphRing.position.y = 0.08;
  telegraphRing.visible = false;
  telegraphRing.name = 'telegraphRing';
  g.add(telegraphRing);

  if (archetype === 'stalker') {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x222628, roughness: 0.85, metalness: 0.12 });
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xc8c0aa, roughness: 0.65 });
    const eyeMat = mats.glowAmber;

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 1.15, 10), bodyMat);
    torso.position.y = 1.45;
    torso.rotation.x = 0.18;
    torso.castShadow = true;

    const mask = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), boneMat);
    mask.scale.set(0.85, 1.15, 0.8);
    mask.position.set(0, 2.15, -0.14);
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
    eyeL.position.set(-0.08, 2.18, -0.29);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.08;

    [-1, 1].forEach((side) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.44, 6), boneMat);
      horn.position.set(side * 0.16, 2.48, -0.06);
      horn.rotation.z = side * -0.35;
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.95, 6, 8), bodyMat);
      arm.position.set(side * 0.34, 1.38, -0.12);
      arm.rotation.x = 0.42;
      arm.name = 'limb';
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.78, 6, 8), bodyMat);
      leg.position.set(side * 0.15, 0.46, 0);
      leg.name = 'leg';
      g.add(horn, arm, leg);
    });
    g.add(torso, mask, eyeL, eyeR);
    addContactShadow(g, mats, 0.68, 0.04);
  } else if (archetype === 'weeper') {
    const cloakMat = new THREE.MeshStandardMaterial({ color: 0x26353a, roughness: 0.92 });
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.9, 12), cloakMat);
    skirt.position.y = 1.05;
    skirt.castShadow = true;
    const cowl = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), cloakMat);
    cowl.position.set(0, 2.02, -0.08);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), mats.glowTeal);
    core.position.set(0, 1.65, -0.34);
    core.name = 'orb';
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.045, 8, 16), mats.glowTeal);
    crown.rotation.x = Math.PI / 2;
    crown.position.set(0, 2.38, -0.06);
    g.add(skirt, cowl, core, crown);
    addContactShadow(g, mats, 0.72, 0.04);
  } else {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x1e2124, roughness: 0.78, metalness: 0.28 });
    const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(0.88, 1), rockMat);
    torso.scale.set(0.92, 1.05, 0.75);
    torso.position.y = 1.55;
    torso.castShadow = true;
    const fissure = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.86, 0.98), mats.glowAmber);
    fissure.position.set(0, 1.55, 0);
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), rockMat);
    head.position.set(0, 2.48, -0.18);
    [-1, 1].forEach((side) => {
      const shoulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 1), rockMat);
      shoulder.position.set(side * 0.78, 2.05, -0.05);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.9, 6, 8), rockMat);
      arm.position.set(side * 0.82, 1.15, -0.12);
      arm.name = 'limb';
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.62, 6, 8), rockMat);
      leg.position.set(side * 0.36, 0.44, 0);
      leg.name = 'leg';
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.62, 6), mats.glowAmber);
      horn.position.set(side * 0.36, 2.75, -0.25);
      horn.rotation.x = -0.7;
      g.add(shoulder, arm, leg, horn);
    });
    g.add(torso, fissure, head);
    addContactShadow(g, mats, 1.15, 0.04);
  }

  return g;
}

/** Crashed Flight 418 fuselage + cabin windows + torn wing + smoking turbine engine. */
export function createCrashSiteModel(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();

  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.48, 8.8, 16), mats.fuselage);
  body.rotation.z = Math.PI / 2;
  body.rotation.y = 0.25;
  body.position.set(0, 1.35, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.59, 1.52, 1.3, 16), mats.fuselageStripe);
  stripe.rotation.z = Math.PI / 2;
  stripe.rotation.y = 0.25;
  stripe.position.set(1.2, 1.35, -0.3);
  g.add(stripe);

  // Cabin porthole windows
  const winMat = new THREE.MeshStandardMaterial({ color: 0x16262e, roughness: 0.14, metalness: 0.85 });
  for (let i = -3; i <= 2; i++) {
    const win = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 3.16, 8), winMat);
    win.rotation.x = Math.PI / 2;
    win.rotation.z = -0.25;
    win.position.set(i * 1.1, 1.65, -i * 0.28);
    g.add(win);
  }

  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.52, 14, 10), mats.fuselage);
  nose.scale.set(1.25, 0.95, 0.95);
  nose.position.set(-4.3, 1.3, 1.1);
  nose.castShadow = true;
  g.add(nose);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 6.6), mats.fuselage);
  wing.position.set(0.5, 0.68, 3.1);
  wing.rotation.set(0.12, 0.32, -0.04);
  wing.castShadow = true;
  g.add(wing);

  const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.6, 1.9, 12), mats.metalScrap);
  engine.rotation.z = Math.PI / 2;
  engine.position.set(0.8, 0.55, 4.5);
  engine.castShadow = true;
  g.add(engine);

  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.9, 0.24), mats.fuselageStripe);
  tailFin.position.set(4.1, 2.35, -1.05);
  tailFin.rotation.z = -0.38;
  tailFin.rotation.y = 0.25;
  tailFin.castShadow = true;
  g.add(tailFin);

  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), winMat);
  glass.scale.set(1.1, 0.55, 0.85);
  glass.position.set(-4.1, 1.88, 1.0);
  glass.rotation.y = 0.25;
  g.add(glass);

  const crateMat = new THREE.MeshStandardMaterial({ color: 0x6b4d32, roughness: 0.88, envMapIntensity: 0.15 });
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.78, 0.72), crateMat);
  c1.position.set(-2.2, 0.24, -2.9);
  c1.rotation.y = 0.5;
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.62, 0.62), mats.fuselageStripe);
  c2.position.set(-1.1, 0.18, -3.5);
  c2.rotation.y = -0.3;
  g.add(c1, c2);

  return g;
}

/** Hidden Ridge Camp with canvas A-frame tent, lantern post, and supply crates. */
export function createHiddenCampModel(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();

  // Canvas tent roof panels
  const panelL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 3.2), mats.fabricCanvas);
  panelL.position.set(-0.78, 0.95, 0);
  panelL.rotation.z = -0.62;
  panelL.castShadow = true;
  const panelR = panelL.clone();
  panelR.position.x = 0.78;
  panelR.rotation.z = 0.62;
  g.add(panelL, panelR);

  // Ridge pole & front stakes
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 8), mats.woodLog);
  ridge.rotation.x = Math.PI / 2;
  ridge.position.y = 1.82;
  g.add(ridge);

  [-1.55, 1.55].forEach((pz) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.9, 6), mats.woodLog);
    pole.position.set(0, 0.95, pz);
    g.add(pole);
  });

  // Hanging lantern post
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.4, 8), mats.woodLog);
  post.position.set(2.1, 1.2, 1.2);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.08), mats.woodLog);
  arm.position.set(1.85, 2.32, 1.2);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.28, 8), mats.glowAmber);
  lantern.position.set(1.6, 2.1, 1.2);
  const light = new THREE.PointLight(0xffad48, 8, 14, 1.6);
  light.position.set(1.6, 2.0, 1.2);
  g.add(post, arm, lantern, light);

  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.65, 0.7), mats.woodPlank);
  crate.position.set(-1.9, 0.32, 1.1);
  crate.rotation.y = 0.35;
  g.add(crate);

  return g;
}

/** Towering North Ridge Radio Tower landmark. */
export function createRadioTowerModel(mats: MaterialLibrary): {
  group: THREE.Group;
  beaconMesh: THREE.Mesh;
  beaconLight: THREE.PointLight;
} {
  const g = new THREE.Group();

  const pad = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.9, 7.2), mats.stone);
  pad.position.y = 0.45;
  pad.receiveShadow = true;
  g.add(pad);

  const legGeo = new THREE.CylinderGeometry(0.18, 0.24, 24.4, 8);
  [
    [-2.4, -2.4, -0.07, 0.07],
    [2.4, -2.4, -0.07, -0.07],
    [-2.4, 2.4, 0.07, 0.07],
    [2.4, 2.4, 0.07, -0.07],
  ].forEach(([lx, lz, rx, rz]) => {
    const leg = new THREE.Mesh(legGeo, mats.metalScrap);
    leg.position.set(lx * 0.72, 12.2, lz * 0.72);
    leg.rotation.set(rx, 0, rz);
    leg.castShadow = true;
    g.add(leg);
  });

  [4.5, 9.5, 14.5, 19.5].forEach((hy, idx) => {
    const span = 4.6 - idx * 0.85;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(span, 0.28, span), mats.fuselageStripe);
    bar.position.y = hy;
    g.add(bar);
  });

  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.9, 1.4), mats.metalScrap);
  consoleBox.position.set(0, 1.8, 2.5);
  consoleBox.castShadow = true;
  g.add(consoleBox);

  const dish = new THREE.Mesh(
    new THREE.ConeGeometry(1.75, 0.7, 14, 1, true),
    mats.fuselage,
  );
  dish.position.set(1.2, 21.2, 0.9);
  dish.rotation.x = Math.PI * 0.38;
  g.add(dish);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.24, 6.5, 8), mats.metalScrap);
  spire.position.y = 26.8;
  g.add(spire);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff5a36,
    emissive: 0xff451f,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const beaconMesh = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10), beaconMat);
  beaconMesh.position.y = 30.2;
  g.add(beaconMesh);

  const beaconLight = new THREE.PointLight(0xff5a36, 12, 28, 1.5);
  beaconLight.position.y = 30.2;
  g.add(beaconLight);

  return { group: g, beaconMesh, beaconLight };
}

/** Abandoned Village wooden cabin with porch, stone chimney, and real framed doorway. */
export function createVillageCabinModel(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.45, 6.0), mats.stone);
  base.position.set(0, 0.22, 0.4);
  base.receiveShadow = true;
  g.add(base);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.8, 0.28), mats.woodLog);
  backWall.position.set(0, 1.82, -2.2);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  g.add(backWall);

  [-2.5, 2.5].forEach((sx) => {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.8, 4.6), mats.woodLog);
    side.position.set(sx, 1.82, 0);
    side.castShadow = true;
    side.receiveShadow = true;
    g.add(side);
  });

  const frontL = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.8, 0.28), mats.woodPlank);
  frontL.position.set(-1.68, 1.82, 2.2);
  const frontR = frontL.clone();
  frontR.position.x = 1.68;
  const header = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.65, 0.28), mats.woodPlank);
  header.position.set(0, 2.9, 2.2);
  g.add(frontL, frontR, header);

  // Porch posts
  [-2.4, 2.4].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 2.9, 8), mats.woodLog);
    post.position.set(px, 1.75, 3.2);
    g.add(post);
  });

  // Stone chimney
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.9, 4.8, 0.9), mats.darkStone);
  chimney.position.set(2.2, 2.6, -1.7);
  chimney.castShadow = true;
  g.add(chimney);

  const roofL = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.26, 6.4), mats.thatch);
  roofL.position.set(-1.45, 3.85, 0.35);
  roofL.rotation.z = 0.42;
  roofL.castShadow = true;
  const roofR = roofL.clone();
  roofR.position.x = 1.45;
  roofR.rotation.z = -0.42;
  g.add(roofL, roofR);

  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.72, 0.85), mats.woodPlank);
  crate.position.set(-1.7, 0.81, -1.45);
  g.add(crate);

  return g;
}

/** Echo Sea Cave rock arch + humming Monolith Relic + crystal stalactites. */
export function createSeaCaveModel(mats: MaterialLibrary): {
  group: THREE.Group;
  monolith: THREE.Mesh;
  light: THREE.PointLight;
} {
  const g = new THREE.Group();

  [-4.2, 4.2].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.DodecahedronGeometry(3.6, 1), mats.darkStone);
    pillar.scale.set(1.0, 1.85, 1.35);
    pillar.position.set(px, 3.2, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    g.add(pillar);
  });
  const archTop = new THREE.Mesh(new THREE.DodecahedronGeometry(4.4, 1), mats.darkStone);
  archTop.scale.set(1.65, 0.78, 1.35);
  archTop.position.set(0, 7.6, -0.4);
  archTop.castShadow = true;
  g.add(archTop);

  const back = new THREE.Mesh(new THREE.DodecahedronGeometry(5.2, 1), mats.darkStone);
  back.scale.set(1.3, 1.35, 0.9);
  back.position.set(0, 3.6, -5.8);
  g.add(back);

  // Crystal stalactite accents inside cavern
  [-2.1, 0.4, 2.3].forEach((cx, i) => {
    const st = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.4 + i * 0.25, 6), mats.glowTeal);
    st.rotation.x = Math.PI;
    st.position.set(cx, 5.4, -2.5);
    g.add(st);
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.1, 0.9, 8), mats.stone);
  base.position.set(0, 0.45, -1.8);
  g.add(base);

  const monolith = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), mats.glowTeal);
  monolith.scale.set(0.75, 2.1, 0.75);
  monolith.position.set(0, 2.7, -1.8);
  monolith.castShadow = true;
  g.add(monolith);

  const light = new THREE.PointLight(0x3ec9b6, 14, 24, 1.5);
  light.position.set(0, 3.0, -1.4);
  g.add(light);

  return { group: g, monolith, light };
}

/** Buildable player structures (Wood Tier 1 or Reinforced Stone Tier 2) + full Wooden Shelter prefab. */
export function createStructureModel(
  type: BuildPieceType,
  tier: 1 | 2,
  mats: MaterialLibrary,
  isGhost = false,
  ghostValid = true,
): THREE.Group {
  const g = new THREE.Group();
  const primary = tier === 2 ? mats.reinforcedStone : mats.woodPlank;
  const trim = tier === 2 ? mats.metalScrap : mats.woodLog;

  if (type === 'floor') {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 3.4), primary);
    slab.position.y = 0.12;
    slab.castShadow = !isGhost;
    slab.receiveShadow = !isGhost;
    g.add(slab);
    [-1.4, 1.4].forEach((px) => {
      [-1.4, 1.4].forEach((pz) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.65, 8), trim);
        post.position.set(px, -0.25, pz);
        g.add(post);
      });
    });
  } else if (type === 'wall') {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.6, 0.26), primary);
    wall.position.y = 1.3;
    wall.castShadow = !isGhost;
    wall.receiveShadow = !isGhost;
    g.add(wall);
    [-1.6, 1.6].forEach((px) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.75, 0.34), trim);
      post.position.set(px, 1.35, 0);
      g.add(post);
    });
  } else if (type === 'doorway') {
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.6, 0.26), primary);
    left.position.set(-1.22, 1.3, 0);
    const right = left.clone();
    right.position.x = 1.22;
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.6, 0.26), primary);
    top.position.set(0, 2.3, 0);
    const hinge = new THREE.Group();
    hinge.position.set(-0.72, 1.0, 0);
    hinge.name = 'doorHinge';
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.98, 0.14), trim);
    door.position.set(0.71, 0, 0);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), mats.metalScrap);
    knob.position.set(1.25, 0, 0.12);
    hinge.add(door, knob);
    g.add(left, right, top, hinge);
  } else if (type === 'roof') {
    const roofMat = tier === 2 ? mats.reinforcedStone : mats.thatch;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(3.65, 0.22, 3.65), roofMat);
    panel.position.y = 2.65;
    panel.rotation.x = 0.22;
    panel.castShadow = !isGhost;
    g.add(panel);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.2, 0.22), trim);
    beam.position.set(0, 2.52, 0);
    g.add(beam);
  } else if (type === 'shelter') {
    const roofMat = tier === 2 ? mats.reinforcedStone : mats.thatch;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.28, 4.4), primary);
    floor.position.y = 0.14;
    floor.receiveShadow = !isGhost;
    const back = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.5, 0.24), primary);
    back.position.set(0, 1.4, -2.0);
    back.castShadow = !isGhost;
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.5, 4.2), primary);
    sideL.position.set(-2.0, 1.4, 0);
    sideL.castShadow = !isGhost;
    const sideR = sideL.clone();
    sideR.position.x = 2.0;
    const frontL = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.5, 0.24), primary);
    frontL.position.set(-1.45, 1.4, 2.0);
    const frontR = frontL.clone();
    frontR.position.x = 1.45;
    const header = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.55, 0.24), trim);
    header.position.set(0, 2.38, 2.0);
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.22, 4.8), roofMat);
    roofL.position.set(-1.15, 3.05, 0);
    roofL.rotation.z = 0.42;
    roofL.castShadow = !isGhost;
    const roofR = roofL.clone();
    roofR.position.x = 1.15;
    roofR.rotation.z = -0.42;
    g.add(floor, back, sideL, sideR, frontL, frontR, header, roofL, roofR);
  } else if (type === 'campfire') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.24, 1),
        tier === 2 ? mats.reinforcedStone : mats.stone,
      );
      rock.position.set(Math.cos(a) * 0.72, 0.12, Math.sin(a) * 0.72);
      rock.scale.y = 0.65;
      g.add(rock);
    }
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.96, 8), mats.woodLog);
      log.position.y = 0.16;
      log.rotation.z = Math.PI / 2.2;
      log.rotation.y = (i / 3) * Math.PI;
      g.add(log);
    }
    const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.08, 10), mats.emberMat);
    coals.position.y = 0.06;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.82, 8),
      new THREE.MeshBasicMaterial({ color: 0xffaa33 }),
    );
    flame.position.y = 0.5;
    flame.name = 'flame';
    g.add(coals, flame);
    if (!isGhost) {
      const light = new THREE.PointLight(0xff9238, tier === 2 ? 18 : 13, 18, 1.6);
      light.position.y = 1.1;
      light.name = 'fireLight';
      g.add(light);
    }
  } else {
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.78, 0.86), primary);
    chest.position.y = 0.39;
    chest.castShadow = !isGhost;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.22, 0.92), trim);
    lid.position.y = 0.84;
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.12), mats.metalScrap);
    clasp.position.set(0, 0.74, 0.45);
    g.add(chest, lid, clasp);
  }

  if (isGhost) {
    const ghostMat = new THREE.MeshBasicMaterial({
      color: ghostValid ? 0x57d6b8 : 0xe85a47,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    g.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).material = ghostMat;
      }
    });
  }

  return g;
}

/** Ground pickup / harvestable node models. */
export function createPickupModel(kind: string, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'wood') {
    const l1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.15, 8), mats.bark);
    l1.rotation.z = Math.PI / 2;
    l1.position.y = 0.12;
    const l2 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.92, 8), mats.bark);
    l2.rotation.z = Math.PI / 2;
    l2.rotation.y = 0.7;
    l2.position.set(0.08, 0.22, 0.12);
    g.add(l1, l2);
  } else if (kind === 'stone') {
    const s1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), mats.stone);
    s1.scale.set(1.2, 0.65, 1.0);
    s1.position.y = 0.2;
    const s2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), mats.darkStone);
    s2.position.set(0.34, 0.14, 0.16);
    g.add(s1, s2);
  } else if (kind === 'leaves') {
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.8, 5), mats.broadLeaf);
      blade.position.set(Math.cos(i * 1.57) * 0.18, 0.28, Math.sin(i * 1.57) * 0.18);
      blade.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.55;
      blade.rotation.y = i * 1.57;
      g.add(blade);
    }
  } else if (kind === 'berries') {
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 1), mats.broadLeaf);
    bush.scale.set(1.1, 0.8, 1.05);
    bush.position.y = 0.36;
    g.add(bush);
    const berryMat = new THREE.MeshStandardMaterial({ color: 0xc93545, roughness: 0.35 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), berryMat);
      b.position.set(Math.cos(a) * 0.42, 0.46 + (i % 2) * 0.15, Math.sin(a) * 0.42);
      g.add(b);
    }
  } else if (kind === 'scrap') {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.56), mats.metalScrap);
    plate.position.y = 0.08;
    plate.rotation.y = 0.4;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.48), mats.fuselageStripe);
    rib.position.set(0.12, 0.18, -0.04);
    g.add(plate, rib);
  } else if (kind === 'relic_shard') {
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), mats.glowTeal);
    crystal.scale.set(0.75, 1.6, 0.75);
    crystal.position.y = 0.85;
    crystal.name = 'spin';
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 0.28, 8), mats.darkStone);
    rock.position.y = 0.14;
    g.add(rock, crystal);
  } else if (kind === 'document') {
    const folio = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.07, 0.7),
      new THREE.MeshStandardMaterial({ color: 0xefe5ce, roughness: 0.75 }),
    );
    folio.position.y = 0.25;
    folio.rotation.y = 0.35;
    const beacon = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 16), mats.glowAmber);
    beacon.rotation.x = -Math.PI / 2;
    beacon.position.y = 0.06;
    beacon.name = 'spin';
    g.add(folio, beacon);
  }
  return g;
}
