import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { CharacterAnimState } from './types';

export interface HumanoidAnimator {
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<CharacterAnimState, THREE.AnimationAction>>;
  currentState: CharacterAnimState;
  setState: (next: CharacterAnimState, fadeSec?: number) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

function qTrack(
  nodeName: string,
  times: number[],
  eulers: [number, number, number][],
): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [rx, ry, rz] of eulers) {
    e.set(rx, ry, rz, 'XYZ');
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values);
}

function posTrack(
  nodeName: string,
  times: number[],
  positions: [number, number, number][],
): THREE.VectorKeyframeTrack {
  const values: number[] = [];
  for (const [x, y, z] of positions) values.push(x, y, z);
  return new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, values);
}

/** Build authentic procedural skeletal AnimationClips for all 12 required character states. */
export function buildProceduralCharacterClips(): Record<CharacterAnimState, THREE.AnimationClip> {
  // 1. IDLE (natural breathing & gentle weight shift)
  const idle = new THREE.AnimationClip('idle', 2.6, [
    posTrack('hips', [0, 1.3, 2.6], [
      [0, 0.92, 0],
      [0, 0.935, 0],
      [0, 0.92, 0],
    ]),
    qTrack('spine', [0, 1.3, 2.6], [
      [0.02, 0, 0],
      [-0.025, 0, 0],
      [0.02, 0, 0],
    ]),
    qTrack('head', [0, 1.3, 2.6], [
      [0.02, -0.05, 0],
      [-0.02, 0.05, 0],
      [0.02, -0.05, 0],
    ]),
    qTrack('armL', [0, 1.3, 2.6], [
      [0.04, 0, 0.1],
      [0.08, 0, 0.13],
      [0.04, 0, 0.1],
    ]),
    qTrack('armR', [0, 1.3, 2.6], [
      [0.04, 0, -0.1],
      [0.08, 0, -0.13],
      [0.04, 0, -0.1],
    ]),
    qTrack('forearmL', [0, 2.6], [[-0.22, 0, 0], [-0.22, 0, 0]]),
    qTrack('forearmR', [0, 2.6], [[-0.22, 0, 0], [-0.22, 0, 0]]),
    qTrack('legL', [0, 2.6], [[0, 0, 0.03], [0, 0, 0.03]]),
    qTrack('legR', [0, 2.6], [[0, 0, -0.03], [0, 0, -0.03]]),
    qTrack('shinL', [0, 2.6], [[0.03, 0, 0], [0.03, 0, 0]]),
    qTrack('shinR', [0, 2.6], [[0.03, 0, 0], [0.03, 0, 0]]),
  ]);

  // 2. WALK (natural gait with knee bend and arm counter-swing)
  const walkT = [0, 0.22, 0.44, 0.66, 0.88];
  const walk = new THREE.AnimationClip('walk', 0.88, [
    posTrack('hips', walkT, [
      [0, 0.9, 0],
      [0, 0.935, 0],
      [0, 0.9, 0],
      [0, 0.935, 0],
      [0, 0.9, 0],
    ]),
    qTrack('spine', walkT, [
      [0.06, -0.05, 0],
      [0.04, 0, 0],
      [0.06, 0.05, 0],
      [0.04, 0, 0],
      [0.06, -0.05, 0],
    ]),
    qTrack('legL', walkT, [
      [-0.48, 0, 0],
      [0.04, 0, 0],
      [0.44, 0, 0],
      [0.06, 0, 0],
      [-0.48, 0, 0],
    ]),
    qTrack('shinL', walkT, [
      [0.12, 0, 0],
      [0.08, 0, 0],
      [0.24, 0, 0],
      [0.62, 0, 0],
      [0.12, 0, 0],
    ]),
    qTrack('legR', walkT, [
      [0.44, 0, 0],
      [0.06, 0, 0],
      [-0.48, 0, 0],
      [0.04, 0, 0],
      [0.44, 0, 0],
    ]),
    qTrack('shinR', walkT, [
      [0.24, 0, 0],
      [0.62, 0, 0],
      [0.12, 0, 0],
      [0.08, 0, 0],
      [0.24, 0, 0],
    ]),
    qTrack('armL', walkT, [
      [0.36, 0, 0.08],
      [0, 0, 0.08],
      [-0.38, 0, 0.08],
      [0, 0, 0.08],
      [0.36, 0, 0.08],
    ]),
    qTrack('forearmL', walkT, [
      [-0.38, 0, 0],
      [-0.3, 0, 0],
      [-0.24, 0, 0],
      [-0.32, 0, 0],
      [-0.38, 0, 0],
    ]),
    qTrack('armR', walkT, [
      [-0.38, 0, -0.08],
      [0, 0, -0.08],
      [0.36, 0, -0.08],
      [0, 0, -0.08],
      [-0.38, 0, -0.08],
    ]),
    qTrack('forearmR', walkT, [
      [-0.24, 0, 0],
      [-0.32, 0, 0],
      [-0.38, 0, 0],
      [-0.3, 0, 0],
      [-0.24, 0, 0],
    ]),
  ]);

  // 3. RUN
  const runT = [0, 0.16, 0.32, 0.48, 0.64];
  const run = new THREE.AnimationClip('run', 0.64, [
    posTrack('hips', runT, [
      [0, 0.87, 0],
      [0, 0.94, 0],
      [0, 0.87, 0],
      [0, 0.94, 0],
      [0, 0.87, 0],
    ]),
    qTrack('spine', runT, [
      [0.18, -0.08, 0],
      [0.16, 0, 0],
      [0.18, 0.08, 0],
      [0.16, 0, 0],
      [0.18, -0.08, 0],
    ]),
    qTrack('legL', runT, [
      [-0.78, 0, 0],
      [0.05, 0, 0],
      [0.65, 0, 0],
      [0.1, 0, 0],
      [-0.78, 0, 0],
    ]),
    qTrack('shinL', runT, [
      [0.24, 0, 0],
      [0.15, 0, 0],
      [0.45, 0, 0],
      [1.05, 0, 0],
      [0.24, 0, 0],
    ]),
    qTrack('legR', runT, [
      [0.65, 0, 0],
      [0.1, 0, 0],
      [-0.78, 0, 0],
      [0.05, 0, 0],
      [0.65, 0, 0],
    ]),
    qTrack('shinR', runT, [
      [0.45, 0, 0],
      [1.05, 0, 0],
      [0.24, 0, 0],
      [0.15, 0, 0],
      [0.45, 0, 0],
    ]),
    qTrack('armL', runT, [
      [0.68, 0, 0.1],
      [0, 0, 0.1],
      [-0.75, 0, 0.1],
      [0, 0, 0.1],
      [0.68, 0, 0.1],
    ]),
    qTrack('forearmL', runT, [
      [-1.05, 0, 0],
      [-0.9, 0, 0],
      [-0.8, 0, 0],
      [-0.9, 0, 0],
      [-1.05, 0, 0],
    ]),
    qTrack('armR', runT, [
      [-0.75, 0, -0.1],
      [0, 0, -0.1],
      [0.68, 0, -0.1],
      [0, 0, -0.1],
      [-0.75, 0, -0.1],
    ]),
    qTrack('forearmR', runT, [
      [-0.8, 0, 0],
      [-0.9, 0, 0],
      [-1.05, 0, 0],
      [-0.9, 0, 0],
      [-0.8, 0, 0],
    ]),
  ]);

  // 4. SPRINT (deeper forward lean, faster stride)
  const spT = [0, 0.125, 0.25, 0.375, 0.5];
  const sprint = new THREE.AnimationClip('sprint', 0.5, [
    posTrack('hips', spT, [
      [0, 0.85, 0],
      [0, 0.95, 0],
      [0, 0.85, 0],
      [0, 0.95, 0],
      [0, 0.85, 0],
    ]),
    qTrack('spine', spT, [
      [0.28, -0.1, 0],
      [0.26, 0, 0],
      [0.28, 0.1, 0],
      [0.26, 0, 0],
      [0.28, -0.1, 0],
    ]),
    qTrack('legL', spT, [
      [-0.95, 0, 0],
      [0.1, 0, 0],
      [0.82, 0, 0],
      [0.1, 0, 0],
      [-0.95, 0, 0],
    ]),
    qTrack('shinL', spT, [
      [0.3, 0, 0],
      [0.2, 0, 0],
      [0.55, 0, 0],
      [1.22, 0, 0],
      [0.3, 0, 0],
    ]),
    qTrack('legR', spT, [
      [0.82, 0, 0],
      [0.1, 0, 0],
      [-0.95, 0, 0],
      [0.1, 0, 0],
      [0.82, 0, 0],
    ]),
    qTrack('shinR', spT, [
      [0.55, 0, 0],
      [1.22, 0, 0],
      [0.3, 0, 0],
      [0.2, 0, 0],
      [0.55, 0, 0],
    ]),
    qTrack('armL', spT, [
      [0.9, 0, 0.12],
      [0, 0, 0.12],
      [-0.95, 0, 0.12],
      [0, 0, 0.12],
      [0.9, 0, 0.12],
    ]),
    qTrack('forearmL', spT, [
      [-1.25, 0, 0],
      [-1.15, 0, 0],
      [-1.05, 0, 0],
      [-1.15, 0, 0],
      [-1.25, 0, 0],
    ]),
    qTrack('armR', spT, [
      [-0.95, 0, -0.12],
      [0, 0, -0.12],
      [0.9, 0, -0.12],
      [0, 0, -0.12],
      [-0.95, 0, -0.12],
    ]),
    qTrack('forearmR', spT, [
      [-1.05, 0, 0],
      [-1.15, 0, 0],
      [-1.25, 0, 0],
      [-1.15, 0, 0],
      [-1.05, 0, 0],
    ]),
  ]);

  // 5. JUMP
  const jump = new THREE.AnimationClip('jump', 0.45, [
    posTrack('hips', [0, 0.25, 0.45], [[0, 0.9, 0], [0, 0.96, 0], [0, 0.94, 0]]),
    qTrack('spine', [0, 0.45], [[0.08, 0, 0], [0.04, 0, 0]]),
    qTrack('armL', [0, 0.3, 0.45], [[-0.6, 0, 0.3], [-1.35, 0, 0.35], [-1.1, 0, 0.3]]),
    qTrack('armR', [0, 0.3, 0.45], [[-0.6, 0, -0.3], [-1.35, 0, -0.35], [-1.1, 0, -0.3]]),
    qTrack('legL', [0, 0.25, 0.45], [[-0.4, 0, 0], [-0.55, 0, 0], [-0.35, 0, 0]]),
    qTrack('shinL', [0, 0.25, 0.45], [[0.7, 0, 0], [0.95, 0, 0], [0.65, 0, 0]]),
    qTrack('legR', [0, 0.25, 0.45], [[0.2, 0, 0], [-0.15, 0, 0], [-0.2, 0, 0]]),
    qTrack('shinR', [0, 0.25, 0.45], [[0.25, 0, 0], [0.5, 0, 0], [0.45, 0, 0]]),
  ]);

  // 6. FALL
  const fall = new THREE.AnimationClip('fall', 0.7, [
    posTrack('hips', [0, 0.7], [[0, 0.94, 0], [0, 0.94, 0]]),
    qTrack('spine', [0, 0.35, 0.7], [[0.14, 0, 0], [0.1, 0, 0], [0.14, 0, 0]]),
    qTrack('armL', [0, 0.35, 0.7], [[-0.85, 0, 0.55], [-1.05, 0, 0.7], [-0.85, 0, 0.55]]),
    qTrack('armR', [0, 0.35, 0.7], [[-0.85, 0, -0.55], [-1.05, 0, -0.7], [-0.85, 0, -0.55]]),
    qTrack('legL', [0, 0.35, 0.7], [[-0.35, 0, 0.08], [-0.45, 0, 0.1], [-0.35, 0, 0.08]]),
    qTrack('shinL', [0, 0.7], [[0.65, 0, 0], [0.65, 0, 0]]),
    qTrack('legR', [0, 0.35, 0.7], [[-0.2, 0, -0.08], [-0.3, 0, -0.1], [-0.2, 0, -0.08]]),
    qTrack('shinR', [0, 0.7], [[0.5, 0, 0], [0.5, 0, 0]]),
  ]);

  // 7. LAND
  const land = new THREE.AnimationClip('land', 0.32, [
    posTrack('hips', [0, 0.12, 0.32], [[0, 0.92, 0], [0, 0.74, 0], [0, 0.92, 0]]),
    qTrack('spine', [0, 0.12, 0.32], [[0.1, 0, 0], [0.28, 0, 0], [0.02, 0, 0]]),
    qTrack('legL', [0, 0.12, 0.32], [[-0.2, 0, 0], [-0.62, 0, 0], [0, 0, 0]]),
    qTrack('shinL', [0, 0.12, 0.32], [[0.4, 0, 0], [1.05, 0, 0], [0.04, 0, 0]]),
    qTrack('legR', [0, 0.12, 0.32], [[-0.2, 0, 0], [-0.62, 0, 0], [0, 0, 0]]),
    qTrack('shinR', [0, 0.12, 0.32], [[0.4, 0, 0], [1.05, 0, 0], [0.04, 0, 0]]),
    qTrack('armL', [0, 0.12, 0.32], [[0.2, 0, 0.25], [0.45, 0, 0.35], [0.04, 0, 0.1]]),
    qTrack('armR', [0, 0.12, 0.32], [[0.2, 0, -0.25], [0.45, 0, -0.35], [0.04, 0, -0.1]]),
  ]);

  // 8. SIT (resting calmly on ground / by campfire)
  const sit = new THREE.AnimationClip('sit', 2.4, [
    posTrack('hips', [0, 1.2, 2.4], [[0, 0.26, 0], [0, 0.27, 0], [0, 0.26, 0]]),
    qTrack('spine', [0, 1.2, 2.4], [[0.12, 0, 0], [0.08, 0, 0], [0.12, 0, 0]]),
    qTrack('head', [0, 1.2, 2.4], [[0.06, -0.06, 0], [0.02, 0.06, 0], [0.06, -0.06, 0]]),
    qTrack('legL', [0, 2.4], [[-1.32, 0.18, 0], [-1.32, 0.18, 0]]),
    qTrack('shinL', [0, 2.4], [[1.45, 0, 0], [1.45, 0, 0]]),
    qTrack('legR', [0, 2.4], [[-1.32, -0.18, 0], [-1.32, -0.18, 0]]),
    qTrack('shinR', [0, 2.4], [[1.45, 0, 0], [1.45, 0, 0]]),
    qTrack('armL', [0, 1.2, 2.4], [[-0.45, 0, 0.12], [-0.4, 0, 0.14], [-0.45, 0, 0.12]]),
    qTrack('forearmL', [0, 2.4], [[-0.55, 0, 0], [-0.55, 0, 0]]),
    qTrack('armR', [0, 1.2, 2.4], [[-0.45, 0, -0.12], [-0.4, 0, -0.14], [-0.45, 0, -0.12]]),
    qTrack('forearmR', [0, 2.4], [[-0.55, 0, 0], [-0.55, 0, 0]]),
  ]);

  // 9. SLEEP (lying down peacefully to restore energy)
  const sleep = new THREE.AnimationClip('sleep', 2.8, [
    posTrack('hips', [0, 2.8], [[0, 0.18, 0], [0, 0.18, 0]]),
    qTrack('hips', [0, 2.8], [[-Math.PI / 2 + 0.05, 0, 0], [-Math.PI / 2 + 0.05, 0, 0]]),
    qTrack('spine', [0, 1.4, 2.8], [[0.04, 0, 0], [-0.02, 0, 0], [0.04, 0, 0]]),
    qTrack('head', [0, 2.8], [[0.1, 0.25, 0.1], [0.1, 0.25, 0.1]]),
    qTrack('armL', [0, 2.8], [[0.12, 0, 0.22], [0.12, 0, 0.22]]),
    qTrack('armR', [0, 2.8], [[0.1, 0, -0.22], [0.1, 0, -0.22]]),
    qTrack('legL', [0, 2.8], [[-0.08, 0, 0.05], [-0.08, 0, 0.05]]),
    qTrack('shinL', [0, 2.8], [[0.2, 0, 0], [0.2, 0, 0]]),
    qTrack('legR', [0, 2.8], [[-0.05, 0, -0.05], [-0.05, 0, -0.05]]),
    qTrack('shinR', [0, 2.8], [[0.12, 0, 0], [0.12, 0, 0]]),
  ]);

  // 10. COLLECT (kneeling/reaching down to gather wood/berries/stones)
  const colT = [0, 0.25, 0.55];
  const collect = new THREE.AnimationClip('collect', 0.55, [
    posTrack('hips', colT, [[0, 0.92, 0], [0, 0.62, 0], [0, 0.92, 0]]),
    qTrack('spine', colT, [[0.06, 0, 0], [0.68, 0, 0], [0.06, 0, 0]]),
    qTrack('legL', colT, [[0, 0, 0], [-0.72, 0, 0], [0, 0, 0]]),
    qTrack('shinL', colT, [[0.05, 0, 0], [1.18, 0, 0], [0.05, 0, 0]]),
    qTrack('legR', colT, [[0, 0, 0], [-0.45, 0, 0], [0, 0, 0]]),
    qTrack('shinR', colT, [[0.05, 0, 0], [0.85, 0, 0], [0.05, 0, 0]]),
    qTrack('armR', colT, [[-0.2, 0, -0.1], [-1.05, 0, -0.08], [-0.2, 0, -0.1]]),
    qTrack('armL', colT, [[0.1, 0, 0.14], [-0.75, 0, 0.16], [0.1, 0, 0.14]]),
  ]);

  // 11. INTERACT (tool swing / reach forward)
  const intT = [0, 0.12, 0.26, 0.42];
  const interact = new THREE.AnimationClip('interact', 0.42, [
    posTrack('hips', intT, [[0, 0.92, 0], [0, 0.9, 0], [0, 0.88, 0], [0, 0.92, 0]]),
    qTrack('spine', intT, [[0.05, 0.12, 0], [0.08, -0.18, 0], [0.24, 0.22, 0], [0.05, 0, 0]]),
    qTrack('armR', intT, [[-0.3, 0, -0.12], [-1.95, 0, -0.25], [-0.45, 0, -0.05], [-0.2, 0, -0.1]]),
    qTrack('forearmR', intT, [[-0.35, 0, 0], [-0.55, 0, 0], [-0.2, 0, 0], [-0.25, 0, 0]]),
    qTrack('armL', intT, [[0.1, 0, 0.12], [0.35, 0, 0.22], [-0.25, 0, 0.15], [0.05, 0, 0.1]]),
  ]);

  // 12. SWIM (horizontal stroke)
  const swT = [0, 0.4, 0.8, 1.2];
  const swim = new THREE.AnimationClip('swim', 1.2, [
    posTrack('hips', swT, [[0, 0.62, 0], [0, 0.66, 0], [0, 0.62, 0], [0, 0.62, 0]]),
    qTrack('hips', swT, [[1.15, 0, 0], [1.12, 0.08, 0], [1.18, -0.08, 0], [1.15, 0, 0]]),
    qTrack('head', swT, [[-0.9, 0, 0], [-0.85, 0, 0], [-0.9, 0, 0], [-0.9, 0, 0]]),
    qTrack('armL', swT, [[-2.4, 0, 0.3], [-1.1, 0, 0.9], [0.2, 0, 0.4], [-2.4, 0, 0.3]]),
    qTrack('armR', swT, [[0.2, 0, -0.4], [-2.4, 0, -0.3], [-1.1, 0, -0.9], [0.2, 0, -0.4]]),
    qTrack('legL', swT, [[-0.25, 0, 0], [0.25, 0, 0], [-0.25, 0, 0], [-0.25, 0, 0]]),
    qTrack('legR', swT, [[0.25, 0, 0], [-0.25, 0, 0], [0.25, 0, 0], [0.25, 0, 0]]),
  ]);

  return {
    idle,
    walk,
    run,
    sprint,
    jump,
    fall,
    land,
    sit,
    sleep,
    collect,
    interact,
    swim,
  };
}

export function createHumanoidAnimator(
  root: THREE.Object3D,
  customClips?: THREE.AnimationClip[],
): HumanoidAnimator {
  const mixer = new THREE.AnimationMixer(root);
  const actions: Partial<Record<CharacterAnimState, THREE.AnimationAction>> = {};
  const procClips = buildProceduralCharacterClips();

  const states: CharacterAnimState[] = [
    'idle',
    'walk',
    'run',
    'sprint',
    'jump',
    'fall',
    'land',
    'sit',
    'sleep',
    'collect',
    'interact',
    'swim',
  ];

  // Match GLB clips by fuzzy name if provided, otherwise fall back to procedural skeletal clips
  const findCustom = (name: CharacterAnimState): THREE.AnimationClip | undefined => {
    if (!customClips || customClips.length === 0) return undefined;
    const aliases: Record<CharacterAnimState, string[]> = {
      idle: ['idle', 'stand', 'breath'],
      walk: ['walk'],
      run: ['run', 'jog'],
      sprint: ['sprint', 'fast'],
      jump: ['jump'],
      fall: ['fall', 'air'],
      land: ['land'],
      sit: ['sit'],
      sleep: ['sleep', 'rest', 'lie'],
      collect: ['collect', 'gather', 'pick'],
      interact: ['interact', 'attack', 'swing', 'chop', 'use'],
      swim: ['swim'],
    };
    const keys = aliases[name];
    return customClips.find((c) => keys.some((k) => c.name.toLowerCase().includes(k)));
  };

  for (const st of states) {
    const clip = findCustom(st) ?? procClips[st];
    const action = mixer.clipAction(clip);
    if (st === 'jump' || st === 'land' || st === 'collect' || st === 'interact') {
      action.loop = THREE.LoopOnce;
      action.clampWhenFinished = true;
    } else {
      action.loop = THREE.LoopRepeat;
    }
    actions[st] = action;
  }

  let currentState: CharacterAnimState = 'idle';
  actions.idle?.play();

  const setState = (next: CharacterAnimState, fadeSec = 0.16) => {
    if (next === currentState) {
      const act = actions[next];
      if (act && !act.isRunning() && (next === 'collect' || next === 'interact' || next === 'jump' || next === 'land')) {
        act.reset().play();
      }
      return;
    }
    const prevAction = actions[currentState];
    const nextAction = actions[next] ?? actions.idle;
    if (!nextAction) return;

    nextAction.reset();
    nextAction.setEffectiveTimeScale(1);
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, fadeSec, false);
    }
    currentState = next;
  };

  return {
    mixer,
    actions,
    get currentState() {
      return currentState;
    },
    setState,
    update: (dt: number) => mixer.update(dt),
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}

/** Optional runtime GLB loader for user-uploaded .glb boy/girl character models. */
export async function loadCharacterGlbFromFile(file: File): Promise<{
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
  animator: HumanoidAnimator;
}> {
  const url = URL.createObjectURL(file);
  const loader = new GLTFLoader();
  try {
    const gltf = await loader.loadAsync(url);
    const model = gltf.scene;

    // Normalize height to ~1.76m and ground bottom-center at y=0
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const height = Math.max(0.1, size.y);
    const scale = 1.76 / height;
    model.scale.setScalar(scale);

    box.setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y;

    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    const wrapper = new THREE.Group();
    wrapper.add(model);
    const animator = createHumanoidAnimator(wrapper, gltf.animations);
    return { scene: wrapper, clips: gltf.animations, animator };
  } finally {
    URL.revokeObjectURL(url);
  }
}
