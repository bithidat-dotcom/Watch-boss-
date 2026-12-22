import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Configured GLTFLoader with legacy KHR_materials_pbrSpecularGlossiness support so Sketchfab GLBs keep real textures. */
function createConfiguredGltfLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.register((parser) => ({
    name: 'KHR_materials_pbrSpecularGlossiness',
    extendMaterialParams: async (materialIndex: number, materialParams: Record<string, any>) => {
      const materialDef = parser.json.materials?.[materialIndex];
      const ext = materialDef?.extensions?.KHR_materials_pbrSpecularGlossiness;
      if (!ext) return;
      if (Array.isArray(ext.diffuseFactor)) {
        const [r, g, b, a] = ext.diffuseFactor;
        materialParams.color = new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
        if (typeof a === 'number' && a < 1) materialParams.opacity = a;
      }
      if (typeof ext.glossinessFactor === 'number') {
        materialParams.roughness = Math.max(0.18, Math.min(1.0, 1.0 - ext.glossinessFactor * 0.65));
      } else {
        materialParams.roughness = 0.85;
      }
      materialParams.metalness = 0.0;
      if (ext.diffuseTexture && typeof ext.diffuseTexture.index === 'number') {
        await parser.assignTexture(materialParams, 'map', ext.diffuseTexture, THREE.SRGBColorSpace);
      }
      if (materialDef.alphaMode === 'MASK') {
        materialParams.alphaTest = typeof materialDef.alphaCutoff === 'number' ? materialDef.alphaCutoff : 0.35;
        materialParams.transparent = false;
      } else if (materialDef.alphaMode === 'BLEND') {
        materialParams.transparent = true;
      }
      if (materialDef.doubleSided) {
        materialParams.side = THREE.DoubleSide;
      }
    },
  }));
  return loader;
}

export type LoadedAssetKey =
  | 'clouds'
  | 'tropical'
  | 'waterTank'
  | 'heraH6'
  | 'altChar'
  | 'streetAvenue'
  | 'concreteBuildings'
  | 'oakTrees'
  | 'treeAnimate'
  | 'weapons'
  | 'houseJp'
  | 'smallTree'
  | 'vehicles'
  | 'eldreda';

/** Exact Mixamo -> ValveBiped.Bip01 bone mapping for Eldreda GLB skeleton. */
const MIXAMO_TO_VALVE_PREFIX: Record<string, string> = {
  Hips: 'ValveBiped.Bip01_Pelvis',
  Spine: 'ValveBiped.Bip01_Spine',
  Spine1: 'ValveBiped.Bip01_Spine1',
  Spine2: 'ValveBiped.Bip01_Spine2',
  Neck: 'ValveBiped.Bip01_Neck1',
  Head: 'ValveBiped.Bip01_Head1',
  LeftShoulder: 'ValveBiped.Bip01_L_Clavicle',
  LeftArm: 'ValveBiped.Bip01_L_UpperArm',
  LeftForeArm: 'ValveBiped.Bip01_L_Forearm',
  LeftHand: 'ValveBiped.Bip01_L_Hand',
  RightShoulder: 'ValveBiped.Bip01_R_Clavicle',
  RightArm: 'ValveBiped.Bip01_R_UpperArm',
  RightForeArm: 'ValveBiped.Bip01_R_Forearm',
  RightHand: 'ValveBiped.Bip01_R_Hand',
  LeftUpLeg: 'ValveBiped.Bip01_L_Thigh',
  LeftLeg: 'ValveBiped.Bip01_L_Calf',
  LeftFoot: 'ValveBiped.Bip01_L_Foot',
  LeftToeBase: 'ValveBiped.Bip01_L_Toe0',
  RightUpLeg: 'ValveBiped.Bip01_R_Thigh',
  RightLeg: 'ValveBiped.Bip01_R_Calf',
  RightFoot: 'ValveBiped.Bip01_R_Foot',
  RightToeBase: 'ValveBiped.Bip01_R_Toe0',
};

function stripMixamoPrefix(raw: string): string {
  return raw.replace(/^mixamorig[0-9]*:/i, '').replace(/_skin$/i, '').trim();
}

function findBoneByPrefix(bones: THREE.Object3D[], prefix: string): THREE.Object3D | undefined {
  const lower = prefix.toLowerCase();
  return (
    bones.find((b) => b.name.toLowerCase() === lower) ??
    bones.find((b) => {
      const bn = b.name.toLowerCase();
      return bn.startsWith(lower + '_') && /^_\d+$/.test(bn.slice(lower.length));
    })
  );
}

interface RetargetedClipSet {
  fast_run: THREE.AnimationClip | null;
  gunplay: THREE.AnimationClip | null;
  hit_reaction: THREE.AnimationClip | null;
  reloading: THREE.AnimationClip | null;
}

export interface TreePartBatch {
  geo: THREE.BufferGeometry;
  mat: THREE.MeshStandardMaterial;
  localMatrix: THREE.Matrix4;
  kind: 'bark' | 'leaf' | 'branch';
}

export interface ConcreteBuildingAsset {
  scene: THREE.Group;
  hx: number;
  hz: number;
}

export interface LoadedGameAssets {
  eldredaScene: THREE.Group | null;
  eldredaClips: RetargetedClipSet;
  altCharScene: THREE.Group | null;
  houseJpScene: THREE.Group | null;
  houseJpHalfExtents: { hx: number; hz: number };
  treeAnimateScene: THREE.Group | null;
  treeAnimateClips: THREE.AnimationClip[];
  treeInstancedParts: TreePartBatch[];
  oakInstancedParts: TreePartBatch[];
  smallTreeScene: THREE.Group | null;
  tropicalPlantPart: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } | null;
  dubaiCloudsScene: THREE.Group | null;
  concreteBuildings: ConcreteBuildingAsset[];
  streetAvenueScene: THREE.Group | null;
  waterTankScene: THREE.Group | null;
  waterTankRadius: number;
  // Uploaded 3D vehicles, weapons & landmark assets
  fordTransitScene: THREE.Group | null;
  vaz2101Scene: THREE.Group | null;
  ural4320Scene: THREE.Group | null;
  pp19VityazScene: THREE.Group | null;
  pp19BizonScene: THREE.Group | null;
  ak47ScopeScene: THREE.Group | null;
  vssScene: THREE.Group | null;
  heraH6Scene: THREE.Group | null;
  ready: boolean;
}

/** Generate a crisp bark/leaf texture for GLB trees whose materials lacked baseColorTexture. */
function makeProceduralTreeTexture(kind: 'bark' | 'leaf'): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  if (kind === 'bark') {
    ctx.fillStyle = '#5c4028';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 90; i++) {
      const x = (i * 29) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(42,26,14,0.45)' : 'rgba(116,84,54,0.35)';
      ctx.fillRect(x, 0, 4 + (i % 5), size);
    }
  } else {
    ctx.clearRect(0, 0, size, size);
    const colors = ['#2e6a2e', '#3c7f33', '#4e9639', '#2b5927', '#5ca842'];
    for (let i = 0; i < 110; i++) {
      const ang = (i / 110) * Math.PI * 2 + i * 0.7;
      const dist = ((i * 37) % 100) * 0.92;
      const x = size / 2 + Math.cos(ang) * dist;
      const y = size / 2 + Math.sin(ang) * dist;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.ellipse(x, y, 16 + (i % 9), 10 + (i % 5), ang, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Generate a soft fluffy alpha cloud texture for cloud planes lacking embedded baseColorTexture. */
function makeProceduralCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  const puffs = [
    [0.5, 0.54, 0.34, 0.85],
    [0.32, 0.56, 0.25, 0.72],
    [0.68, 0.56, 0.26, 0.72],
    [0.44, 0.4, 0.24, 0.78],
    [0.59, 0.42, 0.22, 0.72],
    [0.24, 0.62, 0.18, 0.48],
    [0.76, 0.62, 0.18, 0.48],
  ];
  for (const [px, py, r, a] of puffs) {
    const grad = ctx.createRadialGradient(px * size, py * size, r * size * 0.08, px * size, py * size, r * size);
    grad.addColorStop(0, `rgba(255,253,248,${a})`);
    grad.addColorStop(0.55, `rgba(241,245,252,${a * 0.62})`);
    grad.addColorStop(1, 'rgba(232,240,250,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px * size, py * size, r * size, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Match GLB node names ignoring spaces, dots, and underscores (GLTFLoader sanitizes node names). */
function findNodeFuzzy(root: THREE.Object3D, wanted: string): THREE.Object3D | null {
  const key = wanted.toLowerCase().replace(/[^a-z0-9]/g, '');
  let exact: THREE.Object3D | null = null;
  let partial: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (exact || !o.name) return;
    const ok = o.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ok === key) exact = o;
    else if (!partial && ok.startsWith(key)) partial = o;
  });
  return exact ?? partial;
}

/** Extract diffuse texture from deprecated KHR_materials_pbrSpecularGlossiness extension via GLTFLoader parser. */
async function loadSpecGlossDiffuseMap(gltf: any): Promise<Map<string, THREE.Texture>> {
  const out = new Map<string, THREE.Texture>();
  try {
    const parser = gltf?.parser;
    const mats = parser?.json?.materials;
    if (!parser || !Array.isArray(mats)) return out;
    for (const m of mats) {
      const idx = m?.extensions?.KHR_materials_pbrSpecularGlossiness?.diffuseTexture?.index;
      if (typeof idx === 'number' && typeof m?.name === 'string') {
        try {
          const tex = (await parser.getDependency('texture', idx)) as THREE.Texture | null;
          if (tex) {
            tex.colorSpace = THREE.SRGBColorSpace;
            out.set(m.name.toLowerCase().replace(/[^a-z0-9]/g, ''), tex);
          }
        } catch {
          // ignore individual texture failure
        }
      }
    }
  } catch {
    // ignore parser errors
  }
  return out;
}

/** Normalize a BufferGeometry into non-indexed (position, normal, uv) without morph targets so mergeGeometries succeeds cleanly. */
function cleanGeometryForMerge(src: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  g.morphAttributes = {};
  g.morphTargetsRelative = false;
  g.applyMatrix4(matrix);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', g.getAttribute('position'));
  out.setAttribute('normal', g.getAttribute('normal'));
  out.setAttribute('uv', g.getAttribute('uv'));
  g.dispose();
  return out;
}

/** Retarget Mixamo FBX AnimationClip onto ValveBiped skeleton with strict NaN protection. */
function retargetMixamoClipToTarget(
  srcRoot: THREE.Object3D,
  srcClip: THREE.AnimationClip,
  targetRoot: THREE.Object3D,
  newName: string,
): THREE.AnimationClip | null {
  srcRoot.updateMatrixWorld(true);
  targetRoot.updateMatrixWorld(true);

  const srcNodes = new Map<string, THREE.Object3D>();
  srcRoot.traverse((o) => {
    const clean = stripMixamoPrefix(o.name);
    if (!srcNodes.has(clean)) srcNodes.set(clean, o);
  });

  const targetBones: THREE.Object3D[] = [];
  targetRoot.traverse((o) => {
    if ((o as THREE.Bone).isBone || o.name.includes('ValveBiped')) targetBones.push(o);
  });

  const tracks: THREE.KeyframeTrack[] = [];
  const qSrcWorld = new THREE.Quaternion();
  const qTgtWorld = new THREE.Quaternion();
  const qTgtParentWorld = new THREE.Quaternion();
  const qSrcParentWorld = new THREE.Quaternion();
  const qDelta = new THREE.Quaternion();
  const qLocal = new THREE.Quaternion();
  const qKey = new THREE.Quaternion();
  const qInvSrcRest = new THREE.Quaternion();
  const qSrcKeyWorld = new THREE.Quaternion();
  const qOutWorld = new THREE.Quaternion();

  for (const track of srcClip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx < 0) continue;
    const rawNodeName = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);
    const cleanMixamo = stripMixamoPrefix(rawNodeName);
    const valvePrefix = MIXAMO_TO_VALVE_PREFIX[cleanMixamo];
    if (!valvePrefix) continue;

    const targetBone = findBoneByPrefix(targetBones, valvePrefix);
    const srcBone = srcNodes.get(cleanMixamo);
    if (!targetBone || !srcBone) continue;

    if (prop === 'quaternion' && track instanceof THREE.QuaternionKeyframeTrack) {
      srcBone.getWorldQuaternion(qSrcWorld);
      targetBone.getWorldQuaternion(qTgtWorld);
      if (srcBone.parent) srcBone.parent.getWorldQuaternion(qSrcParentWorld);
      else qSrcParentWorld.identity();
      if (targetBone.parent) targetBone.parent.getWorldQuaternion(qTgtParentWorld);
      else qTgtParentWorld.identity();

      qInvSrcRest.copy(qSrcWorld).invert();
      qDelta.copy(qInvSrcRest).multiply(qTgtWorld);
      const qInvTgtParent = qTgtParentWorld.clone().invert();

      const times = track.times;
      const srcVals = track.values;
      const outVals = new Float32Array(srcVals.length);
      let bad = false;

      for (let i = 0; i < times.length; i++) {
        const o = i * 4;
        qKey.set(srcVals[o], srcVals[o + 1], srcVals[o + 2], srcVals[o + 3]);
        if (qKey.lengthSq() < 1e-8) { bad = true; break; }
        qKey.normalize();
        qSrcKeyWorld.copy(qSrcParentWorld).multiply(qKey);
        qOutWorld.copy(qSrcKeyWorld).multiply(qDelta);
        qLocal.copy(qInvTgtParent).multiply(qOutWorld);
        if (!Number.isFinite(qLocal.x) || !Number.isFinite(qLocal.w)) { bad = true; break; }
        qLocal.normalize();
        outVals[o] = qLocal.x;
        outVals[o + 1] = qLocal.y;
        outVals[o + 2] = qLocal.z;
        outVals[o + 3] = qLocal.w;
      }
      if (!bad) {
        tracks.push(
          new THREE.QuaternionKeyframeTrack(
            `${targetBone.name}.quaternion`,
            Array.from(times),
            Array.from(outVals),
          ),
        );
      }
    }
  }

  if (tracks.length === 0) return null;
  const clip = new THREE.AnimationClip(newName, srcClip.duration, tracks);
  clip.optimize();
  return clip;
}

function tuneMaterials(root: THREE.Object3D, allowShadow = true): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = allowShadow;
      m.receiveShadow = true;
      const mat = m.material as THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[];
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const sm of mats) {
        if (!sm) continue;
        // Strip KHR_materials_transmission so Three.js never triggers a costly second full-scene render pass
        const phys = sm as THREE.MeshPhysicalMaterial;
        if (typeof phys.transmission === 'number' && phys.transmission > 0) {
          phys.transmission = 0;
          phys.thickness = 0;
          phys.transparent = true;
          phys.opacity = Math.min(phys.opacity ?? 1, 0.42);
          phys.needsUpdate = true;
        }
        if (typeof sm.envMapIntensity === 'number') {
          sm.envMapIntensity = Math.min(sm.envMapIntensity, 0.55);
        }
        if (sm.map && sm.map.colorSpace !== THREE.SRGBColorSpace) {
          sm.map.colorSpace = THREE.SRGBColorSpace;
        }
      }
    }
  });
}

function normalizeModelToHeight(model: THREE.Object3D, targetHeight: number, groundAtZero = true): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(model);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const h = Math.max(0.05, size.y);
  const scale = targetHeight / h;
  model.scale.multiplyScalar(scale);
  model.updateMatrixWorld(true);
  box.setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  if (groundAtZero) model.position.y -= box.min.y;
  tuneMaterials(model);
  return wrapper;
}

/** Normalize a GLB vehicle by target length along Z, wheels grounded at y=0. */
function normalizeVehicleToLength(model: THREE.Object3D, targetLength: number, flip180 = false): THREE.Group {
  const wrapper = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.add(model);
  wrapper.add(pivot);
  model.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(model);
  let size = box.getSize(new THREE.Vector3());

  // Rotate so longest horizontal axis runs along Z
  if (size.x > size.z * 1.1) {
    pivot.rotation.y = Math.PI / 2;
    pivot.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(pivot);
    size = box.getSize(new THREE.Vector3());
  }
  if (flip180) {
    pivot.rotation.y += Math.PI;
    pivot.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(pivot);
    size = box.getSize(new THREE.Vector3());
  }
  const scale = targetLength / Math.max(0.2, Math.max(size.z, size.x));
  pivot.scale.multiplyScalar(scale);
  pivot.updateMatrixWorld(true);
  box.setFromObject(pivot);
  const center = box.getCenter(new THREE.Vector3());
  pivot.position.x -= center.x;
  pivot.position.z -= center.z;
  pivot.position.y -= box.min.y;
  // Disable per-submesh shadow casting on ultra-high-poly imported vehicles (grounding shadow plane used instead)
  tuneMaterials(model, false);
  return wrapper;
}

/** Normalize a GLB gun so barrel aligns along -Z and grip sits near origin. */
function normalizeWeaponToLength(model: THREE.Object3D, targetLength: number): THREE.Group {
  const wrapper = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.add(model);
  wrapper.add(pivot);
  model.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(model);
  let size = box.getSize(new THREE.Vector3());

  if (size.x > size.z * 1.15) {
    pivot.rotation.y = Math.PI / 2;
    pivot.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(pivot);
    size = box.getSize(new THREE.Vector3());
  }
  const scale = targetLength / Math.max(0.05, size.z);
  pivot.scale.multiplyScalar(scale);
  pivot.updateMatrixWorld(true);
  box.setFromObject(pivot);
  const center = box.getCenter(new THREE.Vector3());
  pivot.position.x -= center.x;
  pivot.position.y -= center.y;
  pivot.position.z -= center.z + size.z * scale * 0.14;
  tuneMaterials(model, false);
  return wrapper;
}

export async function loadUralTruckAsset(): Promise<THREE.Group | null> {
  try {
    const loader = createConfiguredGltfLoader();
    const g = await loader.loadAsync('/assets/ural_4320.glb');
    return normalizeVehicleToLength(g.scene, 6.8, true);
  } catch (err) {
    console.warn('[3D Assets] Failed to load ural_4320.glb:', err);
    return null;
  }
}

export interface LoadAssetsOptions {
  signal?: AbortSignal;
  perFileTimeoutMs?: number;
  lightweightMode?: boolean;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(tid);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const tid = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      reject(new Error(`Timeout loading ${label}`));
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (v) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(tid);
        signal?.removeEventListener('abort', onAbort);
        resolve(v);
      },
      (err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(tid);
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

function disposeObjectTree(obj: THREE.Object3D | null | undefined): void {
  if (!obj) return;
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      std.map?.dispose?.();
      std.normalMap?.dispose?.();
      std.roughnessMap?.dispose?.();
      std.metalnessMap?.dispose?.();
      std.emissiveMap?.dispose?.();
      std.bumpMap?.dispose?.();
      m.dispose?.();
    }
  });
}

/**
 * Frees GPU geometries, materials, textures, and Three.js file cache when returning to Lobby.
 */
export function releaseCachedGameAssets(assets: LoadedGameAssets | null): void {
  if (assets) {
    disposeObjectTree(assets.eldredaScene);
    disposeObjectTree(assets.altCharScene);
    disposeObjectTree(assets.houseJpScene);
    disposeObjectTree(assets.treeAnimateScene);
    disposeObjectTree(assets.smallTreeScene);
    disposeObjectTree(assets.dubaiCloudsScene);
    disposeObjectTree(assets.streetAvenueScene);
    disposeObjectTree(assets.waterTankScene);
    disposeObjectTree(assets.fordTransitScene);
    disposeObjectTree(assets.vaz2101Scene);
    disposeObjectTree(assets.ural4320Scene);
    disposeObjectTree(assets.pp19VityazScene);
    disposeObjectTree(assets.pp19BizonScene);
    disposeObjectTree(assets.ak47ScopeScene);
    disposeObjectTree(assets.vssScene);
    disposeObjectTree(assets.heraH6Scene);
    for (const cb of assets.concreteBuildings) disposeObjectTree(cb.scene);
    for (const part of assets.treeInstancedParts) {
      part.geo.dispose();
      part.mat.map?.dispose?.();
      part.mat.dispose?.();
    }
    for (const part of assets.oakInstancedParts) {
      part.geo.dispose();
      part.mat.map?.dispose?.();
      part.mat.dispose?.();
    }
    if (assets.tropicalPlantPart) {
      assets.tropicalPlantPart.geo.dispose();
      assets.tropicalPlantPart.mat.map?.dispose?.();
      assets.tropicalPlantPart.mat.dispose?.();
    }
  }
  THREE.Cache.clear();
}

export function createEmptyGameAssets(): LoadedGameAssets {
  return {
    eldredaScene: null,
    eldredaClips: {
      fast_run: null,
      gunplay: null,
      hit_reaction: null,
      reloading: null,
    },
    altCharScene: null,
    houseJpScene: null,
    houseJpHalfExtents: { hx: 4.8, hz: 4.8 },
    treeAnimateScene: null,
    treeAnimateClips: [],
    treeInstancedParts: [],
    oakInstancedParts: [],
    smallTreeScene: null,
    tropicalPlantPart: null,
    dubaiCloudsScene: null,
    concreteBuildings: [],
    streetAvenueScene: null,
    waterTankScene: null,
    waterTankRadius: 2.3,
    fordTransitScene: null,
    vaz2101Scene: null,
    ural4320Scene: null,
    pp19VityazScene: null,
    pp19BizonScene: null,
    ak47ScopeScene: null,
    vssScene: null,
    heraH6Scene: null,
    ready: false,
  };
}

function yieldFrame(ms = 40, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const tid = window.setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      window.clearTimeout(tid);
      resolve();
    }, { once: true });
  });
}

async function safeLoadGltf(
  gltfLoader: GLTFLoader,
  url: string,
  label: string,
  timeoutMs: number,
  signal?: AbortSignal,
  retries = 0,
  onDone?: (label: string) => void,
) {
  if (signal?.aborted) return null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) return null;
    try {
      const g = await withTimeout(gltfLoader.loadAsync(url), timeoutMs, label, signal);
      if (signal?.aborted) return null;
      onDone?.(label);
      return g;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || signal?.aborted) return null;
      if (attempt === retries) {
        console.warn(`[3D Assets] Skipped ${url}:`, err);
        onDone?.(label);
        return null;
      }
    }
  }
  return null;
}

async function safeLoadFbx(
  fbxLoader: FBXLoader,
  url: string,
  label: string,
  timeoutMs: number,
  signal?: AbortSignal,
  onDone?: (label: string) => void,
) {
  if (signal?.aborted) return null;
  try {
    const f = await withTimeout(fbxLoader.loadAsync(url), timeoutMs, label, signal);
    if (signal?.aborted) return null;
    onDone?.(label);
    return f;
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || signal?.aborted) return null;
    console.warn(`[3D Assets] Skipped ${url}:`, err);
    onDone?.(label);
    return null;
  }
}

/**
 * Fast Wave 1 preload (~3.4 MB total) so gameplay launches in ~1-2 seconds on any device.
 * Heavy optional GLB upgrades stream smoothly afterwards without blocking match launch.
 */
export async function loadEssentialGameAssets(
  out: LoadedGameAssets,
  onProgress?: (label: string, pct: number) => void,
  onAssetReady?: (key: LoadedAssetKey, assets: LoadedGameAssets) => void,
  options?: LoadAssetsOptions,
): Promise<LoadedGameAssets> {
  const signal = options?.signal;
  const perFileTimeoutMs = options?.perFileTimeoutMs ?? 7_500;
  const gltfLoader = createConfiguredGltfLoader();
  THREE.Cache.enabled = true;

  let done = 0;
  const total = 5;
  const bump = (label: string) => {
    done++;
    onProgress?.(label, Math.round((done / total) * 100));
  };

  // --- Wave 1: Lightweight world objects (~3.4 MB total) ---
  const [cloudsGltf, tropicalGltf, waterTankGltf, heraGltf, altCharGltf] = await Promise.all([
    safeLoadGltf(gltfLoader, '/assets/dubai_clouds.glb', 'Sky clouds', perFileTimeoutMs, signal, 0, bump),
    safeLoadGltf(gltfLoader, '/assets/tropical_plant.glb', 'Tropical foliage', perFileTimeoutMs, signal, 0, bump),
    safeLoadGltf(gltfLoader, '/assets/water_tank.glb', 'Water tank', perFileTimeoutMs, signal, 0, bump),
    safeLoadGltf(gltfLoader, '/assets/hera_h6.glb', 'Island props', perFileTimeoutMs, signal, 0, bump),
    safeLoadGltf(gltfLoader, '/assets/character_alt.glb', 'Island figure', perFileTimeoutMs, signal, 0, bump),
  ]);

  if (cloudsGltf) {
    const cloudFallbackTex = makeProceduralCloudTexture();
    const cloudGroup = new THREE.Group();
    let cloudTex: THREE.Texture | null = null;
    cloudsGltf.scene.traverse((o) => {
      if (cloudTex) return;
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const srcMat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      if (srcMat?.map) cloudTex = srcMat.map;
    });
    if (!cloudTex) {
      const sgMaps = await loadSpecGlossDiffuseMap(cloudsGltf);
      cloudTex = sgMaps.get('cloud01') ?? sgMaps.get('cloud00') ?? cloudFallbackTex;
    }
    cloudTex.colorSpace = THREE.SRGBColorSpace;
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    planeGeo.rotateX(-Math.PI / 2);
    const planeMat = new THREE.MeshBasicMaterial({
      color: 0xf8fbff,
      map: cloudTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    const basePuff = new THREE.Mesh(planeGeo, planeMat);
    basePuff.castShadow = false;
    basePuff.receiveShadow = false;
    cloudGroup.add(basePuff);
    out.dubaiCloudsScene = cloudGroup;
    onAssetReady?.('clouds', out);
  }

  if (tropicalGltf) {
    const normPlant = normalizeModelToHeight(tropicalGltf.scene, 1.85);
    normPlant.updateMatrixWorld(true);
    let foundGeo: THREE.BufferGeometry | null = null;
    let foundMat: THREE.MeshStandardMaterial | null = null;
    normPlant.traverse((o) => {
      if (foundGeo) return;
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      foundGeo = cleanGeometryForMerge(m.geometry, m.matrixWorld);
      const srcMat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      const map = srcMat?.map ?? makeProceduralTreeTexture('leaf');
      map.colorSpace = THREE.SRGBColorSpace;
      foundMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map,
        roughness: 0.84,
        metalness: 0.0,
        alphaTest: 0.24,
        side: THREE.DoubleSide,
        envMapIntensity: 0.16,
      });
    });
    if (foundGeo && foundMat) {
      out.tropicalPlantPart = { geo: foundGeo, mat: foundMat };
      onAssetReady?.('tropical', out);
    }
  }

  if (waterTankGltf) {
    out.waterTankScene = normalizeModelToHeight(waterTankGltf.scene, 8.2);
    const box = new THREE.Box3().setFromObject(out.waterTankScene);
    const sz = box.getSize(new THREE.Vector3());
    out.waterTankRadius = Math.max(1.8, Math.max(sz.x, sz.z) * 0.44);
    onAssetReady?.('waterTank', out);
  }

  if (heraGltf) {
    out.heraH6Scene = normalizeModelToHeight(heraGltf.scene, 2.8);
    onAssetReady?.('heraH6', out);
  }

  if (altCharGltf) {
    altCharGltf.scene.rotation.x = -Math.PI / 2;
    out.altCharScene = normalizeModelToHeight(altCharGltf.scene, 1.72);
    onAssetReady?.('altChar', out);
  }

  out.ready = true;
  return out;
}

/**
 * Streams high-detail buildings, forests, weapons, vehicles, and operator animations smoothly
 * after gameplay starts, yielding between waves so FPS stays smooth and nothing is removed.
 */
export async function streamRemainingGameAssets(
  out: LoadedGameAssets,
  onAssetReady?: (key: LoadedAssetKey, assets: LoadedGameAssets) => void,
  options?: LoadAssetsOptions,
): Promise<LoadedGameAssets> {
  const signal = options?.signal;
  const perFileTimeoutMs = options?.perFileTimeoutMs ?? 20_000;
  const gltfLoader = createConfiguredGltfLoader();
  const fbxLoader = new FBXLoader();

  if (signal?.aborted) return out;
  await yieldFrame(60, signal);
  if (signal?.aborted) return out;

  // --- Wave 2: Concrete buildings, Ironhaven boulevard & real 3D forests ---
  const [streetGltf, concreteGltf, oakGltf, treeGltf] = await Promise.all([
    safeLoadGltf(gltfLoader, '/assets/street_avenue.glb', 'Avenue street', perFileTimeoutMs, signal),
    safeLoadGltf(gltfLoader, '/assets/concrete_buildings.glb', 'Concrete buildings', perFileTimeoutMs, signal),
    safeLoadGltf(gltfLoader, '/assets/oak_trees.glb', 'Oak trees', perFileTimeoutMs, signal),
    safeLoadGltf(gltfLoader, '/assets/tree_animate.glb', 'Real 3D tree', perFileTimeoutMs, signal),
  ]);

  if (streetGltf) {
    const normStreet = normalizeVehicleToLength(streetGltf.scene, 56, false);
    normStreet.updateMatrixWorld(true);
    const sb = new THREE.Box3().setFromObject(normStreet);
    const ssz = sb.getSize(new THREE.Vector3());
    if (ssz.y > 0.16) {
      normStreet.scale.y *= 0.14 / ssz.y;
    }
    normStreet.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.receiveShadow = true;
      }
    });
    out.streetAvenueScene = normStreet;
    onAssetReady?.('streetAvenue', out);
  }

  if (concreteGltf) {
    const defs: Array<[string, number]> = [
      ['building 1', 11.8],
      ['building 5', 13.2],
      ['building 4', 9.6],
    ];
    for (const [nodeName, targetH] of defs) {
      const node = findNodeFuzzy(concreteGltf.scene, nodeName);
      if (!node) continue;
      const wrapped = normalizeModelToHeight(node.clone(true), targetH, true);
      wrapped.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(wrapped);
      const sz = box.getSize(new THREE.Vector3());
      out.concreteBuildings.push({
        scene: wrapped,
        hx: Math.max(3.4, sz.x * 0.48),
        hz: Math.max(3.4, sz.z * 0.48),
      });
    }
    if (out.concreteBuildings.length > 0) onAssetReady?.('concreteBuildings', out);
  }

  // Merge oak_trees.glb (198 meshes -> 2 instanced draw calls: 1 bark + 1 leaf!)
  if (oakGltf) {
    const normalizedOak = normalizeModelToHeight(oakGltf.scene, 11.4);
    normalizedOak.updateMatrixWorld(true);
    const barkGeos: THREE.BufferGeometry[] = [];
    const leafGeos: THREE.BufferGeometry[] = [];
    let oakBarkTex: THREE.Texture | null = null;
    let oakLeafTex: THREE.Texture | null = null;

    normalizedOak.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      const nm = `${m.name} ${mat?.name ?? ''}`.toLowerCase();
      const stdMat = mat as THREE.MeshStandardMaterial;
      const isBark = nm.includes('bark') || nm.includes('trunk') || nm.includes('treesmall_bark');
      if (isBark) {
        if (!oakBarkTex && stdMat?.map) oakBarkTex = stdMat.map;
        barkGeos.push(cleanGeometryForMerge(m.geometry, m.matrixWorld));
      } else {
        if (!oakLeafTex && stdMat?.map) oakLeafTex = stdMat.map;
        leafGeos.push(cleanGeometryForMerge(m.geometry, m.matrixWorld));
      }
    });

    const oakParts: TreePartBatch[] = [];
    const identity = new THREE.Matrix4();
    if (barkGeos.length > 0) {
      const mergedBark = mergeGeometries(barkGeos, false);
      barkGeos.forEach((g) => g.dispose());
      if (mergedBark) {
        if (oakBarkTex) (oakBarkTex as THREE.Texture).colorSpace = THREE.SRGBColorSpace;
        oakParts.push({
          geo: mergedBark,
          mat: new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: oakBarkTex ?? makeProceduralTreeTexture('bark'),
            roughness: 0.94,
            metalness: 0.0,
            envMapIntensity: 0.16,
          }),
          localMatrix: identity.clone(),
          kind: 'bark',
        });
      }
    }
    if (leafGeos.length > 0) {
      const mergedLeaf = mergeGeometries(leafGeos, false);
      leafGeos.forEach((g) => g.dispose());
      if (mergedLeaf) {
        if (oakLeafTex) (oakLeafTex as THREE.Texture).colorSpace = THREE.SRGBColorSpace;
        oakParts.push({
          geo: mergedLeaf,
          mat: new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: oakLeafTex ?? makeProceduralTreeTexture('leaf'),
            roughness: 0.84,
            metalness: 0.0,
            alphaTest: 0.34,
            side: THREE.DoubleSide,
            envMapIntensity: 0.18,
          }),
          localMatrix: identity.clone(),
          kind: 'leaf',
        });
      }
    }
    out.oakInstancedParts = oakParts;
    if (oakParts.length > 0) onAssetReady?.('oakTrees', out);
  }

  // Real animated 3D tree (now keeps REAL embedded KHR spec-gloss textures!)
  if (treeGltf) {
    const sgMaps = await loadSpecGlossDiffuseMap(treeGltf);
    const barkFallback = makeProceduralTreeTexture('bark');
    const leafFallback = makeProceduralTreeTexture('leaf');
    let realBarkTex: THREE.Texture | null = sgMaps.get('bark') ?? null;
    let realLeafTex: THREE.Texture | null = sgMaps.get('leaf') ?? null;
    let realBranchTex: THREE.Texture | null = sgMaps.get('branch') ?? null;

    treeGltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const srcMat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      const nm = `${m.name} ${srcMat?.name ?? ''}`.toLowerCase();
      if (srcMat?.map) {
        if (nm.includes('bark') || nm.includes('trunk')) realBarkTex = realBarkTex ?? srcMat.map;
        else if (nm.includes('branch')) realBranchTex = realBranchTex ?? srcMat.map;
        else realLeafTex = realLeafTex ?? srcMat.map;
      }
    });

    const barkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: realBarkTex ?? barkFallback,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.16,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: realLeafTex ?? leafFallback,
      roughness: 0.82,
      metalness: 0.0,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      envMapIntensity: 0.18,
    });
    const branchMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: realBranchTex ?? realLeafTex ?? leafFallback,
      roughness: 0.86,
      metalness: 0.0,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      envMapIntensity: 0.16,
    });

    const heroBarkMat = barkMat.clone();
    heroBarkMat.color.setHex(realBarkTex ? 0xeadbc8 : 0x8b623f);
    const heroLeafMat = leafMat.clone();
    heroLeafMat.color.setHex(realLeafTex ? 0xe8f5df : 0x62a84b);
    const heroBranchMat = branchMat.clone();
    heroBranchMat.color.setHex(realBranchTex ? 0xd9e8cf : 0x4c7e38);

    treeGltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const nm = `${m.name} ${(m.material as THREE.Material)?.name ?? ''}`.toLowerCase();
      if (nm.includes('bark') || nm.includes('trunk')) {
        m.material = heroBarkMat;
      } else if (nm.includes('branch')) {
        m.material = heroBranchMat;
      } else {
        m.material = heroLeafMat;
      }
      m.castShadow = nm.includes('bark') || nm.includes('trunk');
      m.receiveShadow = true;
    });

    const normalizedTree = normalizeModelToHeight(treeGltf.scene, 10.6);
    normalizedTree.updateMatrixWorld(true);
    out.treeAnimateScene = normalizedTree;
    out.treeAnimateClips = treeGltf.animations ?? [];

    const parts: TreePartBatch[] = [];
    normalizedTree.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const nm = `${m.name} ${(m.material as THREE.Material)?.name ?? ''}`.toLowerCase();
      const kind: 'bark' | 'leaf' | 'branch' =
        nm.includes('bark') || nm.includes('trunk') ? 'bark' : nm.includes('branch') ? 'branch' : 'leaf';
      const g = m.geometry.clone();
      g.morphAttributes = {};
      g.morphTargetsRelative = false;
      parts.push({
        geo: g,
        mat: kind === 'bark' ? barkMat : kind === 'branch' ? branchMat : leafMat,
        localMatrix: m.matrixWorld.clone(),
        kind,
      });
    });
    out.treeInstancedParts = parts;
    onAssetReady?.('treeAnimate', out);
  }

  if (signal?.aborted) return out;
  await yieldFrame(60, signal);
  if (signal?.aborted) return out;
  // --- Wave 3: Weapons, Japanese Houses & Small Pine Trees ---
  const [bizonGltf, vityazGltf, akScopeGltf, vssGltf] = await Promise.all([
    safeLoadGltf(gltfLoader, '/assets/pp19_bizon.glb', 'PP-19 Bizon SMG', perFileTimeoutMs, signal),
    safeLoadGltf(gltfLoader, '/assets/pp19_vityaz.glb', 'PP-19-01 Vityaz SMG', perFileTimeoutMs, signal),
    safeLoadGltf(gltfLoader, '/assets/ak47_scope.glb', 'AK-47 Scoped', perFileTimeoutMs, signal),
    safeLoadGltf(gltfLoader, '/assets/vss.glb', 'VSS Vintorez', perFileTimeoutMs, signal),
  ]);
  if (bizonGltf) out.pp19BizonScene = normalizeWeaponToLength(bizonGltf.scene, 0.74);
  if (vityazGltf) out.pp19VityazScene = normalizeWeaponToLength(vityazGltf.scene, 0.72);
  if (akScopeGltf) out.ak47ScopeScene = normalizeWeaponToLength(akScopeGltf.scene, 0.92);
  if (vssGltf) out.vssScene = normalizeWeaponToLength(vssGltf.scene, 0.9);
  if (bizonGltf || vityazGltf || akScopeGltf || vssGltf) onAssetReady?.('weapons', out);

  if (signal?.aborted) return out;
  await yieldFrame(60, signal);
  if (signal?.aborted) return out;

  const [houseGltf, smallTreeGltf] = await Promise.all([
    safeLoadGltf(gltfLoader, '/assets/house_jp.glb', 'Abandoned house', perFileTimeoutMs, signal),
    safeLoadGltf(gltfLoader, '/assets/small_trees.glb', 'Pine/Small trees', perFileTimeoutMs, signal),
  ]);

  if (houseGltf) {
    out.houseJpScene = normalizeModelToHeight(houseGltf.scene, 7.6);
    const box = new THREE.Box3().setFromObject(out.houseJpScene);
    const sz = box.getSize(new THREE.Vector3());
    out.houseJpHalfExtents = { hx: Math.max(3.6, sz.x * 0.47), hz: Math.max(3.6, sz.z * 0.47) };
    onAssetReady?.('houseJp', out);
  }

  if (smallTreeGltf) {
    const sgMaps = await loadSpecGlossDiffuseMap(smallTreeGltf);
    const barkFallback = sgMaps.get('pinebark') ?? makeProceduralTreeTexture('bark');
    const leafFallback = sgMaps.get('leaf02') ?? makeProceduralTreeTexture('leaf');
    const targetNode =
      findNodeFuzzy(smallTreeGltf.scene, 'tree001') ??
      findNodeFuzzy(smallTreeGltf.scene, 'tree002') ??
      findNodeFuzzy(smallTreeGltf.scene, 'tree') ??
      smallTreeGltf.scene;
    const cloned = targetNode.clone(true);
    cloned.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      const nm = `${m.name} ${mat?.name ?? ''}`.toLowerCase();
      const isLeaf = nm.includes('leaf') || nm.includes('leaves');
      const existingMap = (mat as THREE.MeshStandardMaterial)?.map;
      if (!isLeaf) {
        m.material = new THREE.MeshStandardMaterial({
          color: existingMap || sgMaps.has('pinebark') ? 0xe6d6c3 : 0x7c583b,
          map: existingMap ?? barkFallback,
          roughness: 0.92,
          metalness: 0.0,
          envMapIntensity: 0.16,
        });
        m.castShadow = true;
      } else {
        m.material = new THREE.MeshStandardMaterial({
          color: existingMap || sgMaps.has('leaf02') ? 0xe8f5df : 0x62a64c,
          map: existingMap ?? leafFallback,
          roughness: 0.84,
          metalness: 0.0,
          alphaTest: 0.28,
          side: THREE.DoubleSide,
          envMapIntensity: 0.18,
        });
        m.castShadow = false;
      }
      m.receiveShadow = true;
    });
    out.smallTreeScene = normalizeModelToHeight(cloned, 8.8);
    onAssetReady?.('smallTree', out);
  }

  if (signal?.aborted) return out;
  await yieldFrame(60, signal);
  if (signal?.aborted) return out;
  // --- Wave 4: Vehicles + Eldreda Operator & FBX combat animations ---
  const [vazGltf, fordGltf] = await Promise.all([
    safeLoadGltf(gltfLoader, '/assets/vaz_2101.glb', 'VAZ-2101 Sedan', perFileTimeoutMs, signal),
    safeLoadGltf(gltfLoader, '/assets/ford_transit.glb', 'Ford Transit Van', perFileTimeoutMs, signal),
  ]);
  if (vazGltf) out.vaz2101Scene = normalizeVehicleToLength(vazGltf.scene, 4.3, false);
  if (fordGltf) out.fordTransitScene = normalizeVehicleToLength(fordGltf.scene, 5.2, true);
  if (vazGltf || fordGltf) onAssetReady?.('vehicles', out);

  if (!options?.lightweightMode && !signal?.aborted) {
    await yieldFrame(80, signal);
    const [eldredaGltf, fastRunFbx, gunplayFbx, hitReactionFbx, reloadingFbx] = await Promise.all([
      safeLoadGltf(gltfLoader, '/assets/eldreda.glb', 'Operator rig', perFileTimeoutMs, signal),
      safeLoadFbx(fbxLoader, '/assets/fast_run.fbx', 'Fast Run motion', perFileTimeoutMs, signal),
      safeLoadFbx(fbxLoader, '/assets/gunplay.fbx', 'Gunplay motion', perFileTimeoutMs, signal),
      safeLoadFbx(fbxLoader, '/assets/hit_reaction.fbx', 'Hit Reaction motion', perFileTimeoutMs, signal),
      safeLoadFbx(fbxLoader, '/assets/reloading.fbx', 'Reloading motion', perFileTimeoutMs, signal),
    ]);

    if (eldredaGltf && !signal?.aborted) {
      const normalized = normalizeModelToHeight(eldredaGltf.scene, 1.76);
      out.eldredaScene = normalized;

      const pairs: Array<[keyof RetargetedClipSet, THREE.Group | null]> = [
        ['fast_run', fastRunFbx],
        ['gunplay', gunplayFbx],
        ['hit_reaction', hitReactionFbx],
        ['reloading', reloadingFbx],
      ];
      for (const [key, fbx] of pairs) {
        if (fbx && fbx.animations && fbx.animations.length > 0) {
          const retargeted = retargetMixamoClipToTarget(fbx, fbx.animations[0], normalized, key);
          if (retargeted) out.eldredaClips[key] = retargeted;
        }
      }
      onAssetReady?.('eldreda', out);
    }
  }

  return out;
}

export async function loadAllGameAssets(
  onProgress?: (label: string, pct: number) => void,
  onAssetReady?: (key: LoadedAssetKey, assets: LoadedGameAssets) => void,
  options?: LoadAssetsOptions,
): Promise<LoadedGameAssets> {
  const out = createEmptyGameAssets();
  await loadEssentialGameAssets(out, onProgress, onAssetReady, options);
  if (options?.signal?.aborted) return out;
  await streamRemainingGameAssets(out, onAssetReady, options);
  return out;
}

export function cloneSkinnedAsset(template: THREE.Object3D): THREE.Group {
  return SkeletonUtils.clone(template) as THREE.Group;
}

export function findRightHandBone(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (found) return;
    if (o.name.includes('Bip01_R_Hand') || o.name.toLowerCase().includes('righthand')) {
      found = o;
    }
  });
  return found;
}
