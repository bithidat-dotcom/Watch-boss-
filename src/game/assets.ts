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
  | 'houseTownCity'
  | 'americanHouse'
  | 'lowPolyBuilding'
  | 'trainStation'
  | 'oakTrees'
  | 'treeAnimate'
  | 'weapons'
  | 'houseJp'
  | 'smallTree'
  | 'lowPolyTrees'
  | 'lowPolyTreesAlt'
  | 'grassPatch'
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
  kind: 'bark' | 'leaf' | 'branch' | 'baked';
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
  americanHouseScene: THREE.Group | null;
  lowPolyCityScene: THREE.Group | null;
  lowPolyBuildingScene: THREE.Group | null;
  trainStationScene: THREE.Group | null;
  treeAnimateScene: THREE.Group | null;
  treeAnimateClips: THREE.AnimationClip[];
  treeInstancedParts: TreePartBatch[];
  oakInstancedParts: TreePartBatch[];
  lowPolyTreeParts: TreePartBatch[];
  treeLowPolyAltParts: TreePartBatch[];
  smallTreeScene: THREE.Group | null;
  tropicalPlantPart: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } | null;
  grassLowPolyPart: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } | null;
  simpleGrassGroundScene: THREE.Group | null;
  grassyGroundPatchScene: THREE.Group | null;
  planeWaterLowScene: THREE.Group | null;
  dubaiCloudsScene: THREE.Group | null;
  dubaiCloudsAltScene: THREE.Group | null;
  fluffyCloudScene: THREE.Group | null;
  cloudTestScene: THREE.Group | null;
  concreteBuildings: ConcreteBuildingAsset[];
  streetAvenueScene: THREE.Group | null;
  waterTankScene: THREE.Group | null;
  waterTankRadius: number;
  // Uploaded 3D vehicles, weapons & landmark assets
  fordTransitScene: THREE.Group | null;
  vaz2101Scene: THREE.Group | null;
  ural4320Scene: THREE.Group | null;
  chevyOptraScene: THREE.Group | null;
  chevyCobaltScene: THREE.Group | null;
  chevyTrailblazerScene: THREE.Group | null;
  chevyTahoeScene: THREE.Group | null;
  chevySilveradoScene: THREE.Group | null;
  pp19VityazScene: THREE.Group | null;
  pp19BizonScene: THREE.Group | null;
  ak47ScopeScene: THREE.Group | null;
  vssScene: THREE.Group | null;
  heraH6Scene: THREE.Group | null;
  failedUrls: string[];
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

export async function loadSilveradoTruckAsset(): Promise<THREE.Group | null> {
  try {
    const loader = createConfiguredGltfLoader();
    const g = await loader.loadAsync('/assets/chevrolet_silverado.glb');
    return normalizeVehicleToLength(g.scene, 5.75, true);
  } catch (err) {
    console.warn('[3D Assets] Failed to load chevrolet_silverado.glb:', err);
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
    disposeObjectTree(assets.americanHouseScene);
    disposeObjectTree(assets.lowPolyCityScene);
    disposeObjectTree(assets.lowPolyBuildingScene);
    disposeObjectTree(assets.trainStationScene);
    disposeObjectTree(assets.treeAnimateScene);
    disposeObjectTree(assets.smallTreeScene);
    disposeObjectTree(assets.simpleGrassGroundScene);
    disposeObjectTree(assets.grassyGroundPatchScene);
    disposeObjectTree(assets.planeWaterLowScene);
    disposeObjectTree(assets.dubaiCloudsScene);
    disposeObjectTree(assets.dubaiCloudsAltScene);
    disposeObjectTree(assets.fluffyCloudScene);
    disposeObjectTree(assets.cloudTestScene);
    disposeObjectTree(assets.streetAvenueScene);
    disposeObjectTree(assets.waterTankScene);
    disposeObjectTree(assets.fordTransitScene);
    disposeObjectTree(assets.vaz2101Scene);
    disposeObjectTree(assets.ural4320Scene);
    disposeObjectTree(assets.chevyOptraScene);
    disposeObjectTree(assets.chevyCobaltScene);
    disposeObjectTree(assets.chevyTrailblazerScene);
    disposeObjectTree(assets.chevyTahoeScene);
    disposeObjectTree(assets.chevySilveradoScene);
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
    for (const part of assets.lowPolyTreeParts) {
      part.geo.dispose();
      part.mat.map?.dispose?.();
      part.mat.dispose?.();
    }
    for (const part of assets.treeLowPolyAltParts) {
      part.geo.dispose();
      part.mat.map?.dispose?.();
      part.mat.dispose?.();
    }
    if (assets.tropicalPlantPart) {
      assets.tropicalPlantPart.geo.dispose();
      assets.tropicalPlantPart.mat.map?.dispose?.();
      assets.tropicalPlantPart.mat.dispose?.();
    }
    if (assets.grassLowPolyPart) {
      assets.grassLowPolyPart.geo.dispose();
      assets.grassLowPolyPart.mat.map?.dispose?.();
      assets.grassLowPolyPart.mat.dispose?.();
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
    americanHouseScene: null,
    lowPolyCityScene: null,
    lowPolyBuildingScene: null,
    trainStationScene: null,
    treeAnimateScene: null,
    treeAnimateClips: [],
    treeInstancedParts: [],
    oakInstancedParts: [],
    lowPolyTreeParts: [],
    treeLowPolyAltParts: [],
    smallTreeScene: null,
    tropicalPlantPart: null,
    grassLowPolyPart: null,
    simpleGrassGroundScene: null,
    grassyGroundPatchScene: null,
    planeWaterLowScene: null,
    dubaiCloudsScene: null,
    dubaiCloudsAltScene: null,
    fluffyCloudScene: null,
    cloudTestScene: null,
    concreteBuildings: [],
    streetAvenueScene: null,
    waterTankScene: null,
    waterTankRadius: 2.3,
    fordTransitScene: null,
    vaz2101Scene: null,
    ural4320Scene: null,
    chevyOptraScene: null,
    chevyCobaltScene: null,
    chevyTrailblazerScene: null,
    chevyTahoeScene: null,
    chevySilveradoScene: null,
    pp19VityazScene: null,
    pp19BizonScene: null,
    ak47ScopeScene: null,
    vssScene: null,
    heraH6Scene: null,
    failedUrls: [],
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
  retries = 1,
  onDone?: (label: string) => void,
  failedLog?: string[],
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
        console.warn(`[3D Assets] Failed ${url}:`, err);
        failedLog?.push(url);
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
 * Preloads core map objects (clouds, houses, concrete buildings, trees with wood trunks,
 * props, and lightweight Chevrolet vehicles) in parallel under the Loading Screen so that
 * when loading hits 100%, the entire island map is already populated and ready.
 */
export async function loadEssentialGameAssets(
  out: LoadedGameAssets,
  onProgress?: (label: string, pct: number) => void,
  onAssetReady?: (key: LoadedAssetKey, assets: LoadedGameAssets) => void,
  options?: LoadAssetsOptions,
): Promise<LoadedGameAssets> {
  const signal = options?.signal;
  const lightweight = Boolean(options?.lightweightMode);
  const perFileTimeoutMs = options?.perFileTimeoutMs ?? (lightweight ? 9_000 : 14_000);
  const gltfLoader = createConfiguredGltfLoader();
  THREE.Cache.enabled = true;

  const total = lightweight ? 15 : 21;
  let done = 0;
  const bump = (label: string) => {
    done++;
    onProgress?.(label, Math.min(100, Math.round((done / total) * 100)));
  };

  // --- Fast Core Pack (always preloaded before 100% on BOTH mobile & desktop) ---
  const [
    cloudsGltf,
    cloudsAltGltf,
    fluffyCloudGltf,
    cloudTestGltf,
    tropicalGltf,
    waterTankGltf,
    heraGltf,
    altCharGltf,
    lowPolyTreeGltf,
    lowPolyTreeAltGltf,
    lowPolyBuildingGltf,
    concreteGltf,
    optraGltf,
    cobaltGltf,
    trailblazerGltf,
  ] = await Promise.all([
    safeLoadGltf(gltfLoader, '/assets/dubai_clouds.glb', 'Sky clouds', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/dubai_clouds_alt.glb', 'Sky cloud layers', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/fluffy_cloud.glb', 'Fluffy clouds', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/cloud_test.glb', 'Cumulus clouds', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/tropical_plant.glb', 'Tropical foliage', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/water_tank.glb', 'Water tanks', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/hera_h6.glb', 'Island props', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/character_alt.glb', 'Island figure', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/tree_low_poly.glb', 'Island trees', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/tree_low_poly_alt.glb', 'Grove trees', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/bulding_low-polygon.glb', 'Town buildings', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/concrete_buildings.glb', 'District buildings', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/chevrolet_optra.glb', 'Chevrolet Optra', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/chevrolet_cobalt.glb', 'Chevrolet Cobalt LT', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    safeLoadGltf(gltfLoader, '/assets/chevrolet_trailblazer.glb', 'Trailblazer EXT', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
  ]);

  // --- Desktop full map pack (houses, House Town plaza, train station, Tahoe, oak + animated trees preloaded BEFORE 100%) ---
  let houseGltf: any = null;
  let oakGltf: any = null;
  let treeGltf: any = null;
  let tahoeGltf: any = null;
  let lowPolyCityGltf: any = null;
  let trainStationGltf: any = null;
  if (!lightweight && !signal?.aborted) {
    [houseGltf, oakGltf, treeGltf, tahoeGltf, lowPolyCityGltf, trainStationGltf] = await Promise.all([
      safeLoadGltf(gltfLoader, '/assets/house_jp.glb', 'Island houses', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
      safeLoadGltf(gltfLoader, '/assets/oak_trees.glb', 'Oak forests', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
      safeLoadGltf(gltfLoader, '/assets/tree_animate.glb', 'Animated trees', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
      safeLoadGltf(gltfLoader, '/assets/chevrolet_tahoe.glb', 'Chevrolet Tahoe', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
      safeLoadGltf(gltfLoader, '/assets/low_poly_city_v2.glb', 'House Town plaza', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
      safeLoadGltf(gltfLoader, '/assets/train_station.glb', 'Town train station', perFileTimeoutMs, signal, 1, bump, out.failedUrls),
    ]);
  }

  // Real 3D clouds from uploaded GLBs (dubai_clouds, dubai_clouds_alt, fluffy_cloud, cloud_test)
  const cloudFallbackTex = makeProceduralCloudTexture();
  const processCloudGltf = async (gltf: any, targetH: number): Promise<THREE.Group | null> => {
    if (!gltf) return null;
    const sgMaps = await loadSpecGlossDiffuseMap(gltf);
    const normClouds = normalizeModelToHeight(gltf.scene, targetH);
    normClouds.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const srcMat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      const matName = (srcMat?.name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const tex = srcMat?.map ?? sgMaps.get(matName) ?? sgMaps.get('cloud01') ?? sgMaps.get('cloud00') ?? cloudFallbackTex;
      tex.colorSpace = THREE.SRGBColorSpace;
      m.material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: tex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      });
      m.castShadow = false;
      m.receiveShadow = false;
    });
    return normClouds;
  };
  if (cloudsGltf) out.dubaiCloudsScene = await processCloudGltf(cloudsGltf, 14.0);
  if (cloudsAltGltf) out.dubaiCloudsAltScene = await processCloudGltf(cloudsAltGltf, 13.0);
  if (fluffyCloudGltf) out.fluffyCloudScene = await processCloudGltf(fluffyCloudGltf, 10.5);
  if (cloudTestGltf) out.cloudTestScene = await processCloudGltf(cloudTestGltf, 11.5);
  if (out.dubaiCloudsScene || out.dubaiCloudsAltScene || out.fluffyCloudScene || out.cloudTestScene) {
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

  const extractLowPolyTreeParts = (gltf: any): TreePartBatch[] => {
    const treeNode = findNodeFuzzy(gltf.scene, 'tree1') ?? gltf.scene;
    const normLowTree = normalizeModelToHeight(treeNode.clone(true), 10.2, true);
    normLowTree.updateMatrixWorld(true);
    const lpParts: TreePartBatch[] = [];
    normLowTree.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const srcMat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      const map = srcMat?.map ?? null;
      if (map) map.colorSpace = THREE.SRGBColorSpace;
      const g = m.geometry.clone();
      g.morphAttributes = {};
      g.morphTargetsRelative = false;
      lpParts.push({
        geo: g,
        mat: new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map,
          vertexColors: Boolean(g.getAttribute('color')),
          roughness: 0.86,
          metalness: 0.0,
          transparent: false,
          depthWrite: true,
          side: THREE.DoubleSide,
          envMapIntensity: 0.16,
        }),
        localMatrix: m.matrixWorld.clone(),
        kind: 'baked',
      });
    });
    return lpParts;
  };

  if (lowPolyTreeGltf) {
    const lpParts = extractLowPolyTreeParts(lowPolyTreeGltf);
    if (lpParts.length > 0) {
      out.lowPolyTreeParts = lpParts;
      onAssetReady?.('lowPolyTrees', out);
    }
  }

  if (lowPolyTreeAltGltf) {
    const altParts = extractLowPolyTreeParts(lowPolyTreeAltGltf);
    if (altParts.length > 0) {
      out.treeLowPolyAltParts = altParts;
      onAssetReady?.('lowPolyTreesAlt', out);
    }
  }

  if (lowPolyBuildingGltf) {
    out.lowPolyBuildingScene = normalizeModelToHeight(lowPolyBuildingGltf.scene, 11.5, true);
    onAssetReady?.('lowPolyBuilding', out);
  }

  if (lowPolyCityGltf) {
    out.lowPolyCityScene = normalizeModelToHeight(lowPolyCityGltf.scene, 14.5, true);
    onAssetReady?.('houseTownCity', out);
  }

  if (trainStationGltf) {
    out.trainStationScene = normalizeModelToHeight(trainStationGltf.scene, 9.2, true);
    onAssetReady?.('trainStation', out);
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

  if (optraGltf) out.chevyOptraScene = normalizeVehicleToLength(optraGltf.scene, 4.45, false);
  if (cobaltGltf) out.chevyCobaltScene = normalizeVehicleToLength(cobaltGltf.scene, 4.5, true);
  if (trailblazerGltf) out.chevyTrailblazerScene = normalizeVehicleToLength(trailblazerGltf.scene, 4.95, false);
  if (tahoeGltf) out.chevyTahoeScene = normalizeVehicleToLength(tahoeGltf.scene, 5.15, false);
  if (optraGltf || cobaltGltf || trailblazerGltf || tahoeGltf) {
    onAssetReady?.('vehicles', out);
  }

  if (houseGltf) {
    out.houseJpScene = normalizeModelToHeight(houseGltf.scene, 7.8);
    out.houseJpScene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = !lightweight;
      m.receiveShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat && 'side' in mat) (mat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      }
    });
    const box = new THREE.Box3().setFromObject(out.houseJpScene);
    const sz = box.getSize(new THREE.Vector3());
    out.houseJpHalfExtents = { hx: Math.max(3.6, sz.x * 0.47), hz: Math.max(3.6, sz.z * 0.47) };
    onAssetReady?.('houseJp', out);
  }

  if (oakGltf) {
    await processOakTreeGltf(oakGltf, out, onAssetReady);
  }

  if (treeGltf) {
    await processTreeAnimateGltf(treeGltf, out, onAssetReady);
  }

  out.ready = true;
  return out;
}

async function processOakTreeGltf(
  oakGltf: any,
  out: LoadedGameAssets,
  onAssetReady?: (key: LoadedAssetKey, assets: LoadedGameAssets) => void,
): Promise<void> {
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
    const isBark = nm.includes('bark') || nm.includes('trunk') || nm.includes('wood') || nm.includes('stem') || nm.includes('log') || nm.includes('treesmall_bark');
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
          color: oakBarkTex ? 0xf2dfc8 : 0x7c5433,
          map: oakBarkTex ?? makeProceduralTreeTexture('bark'),
          roughness: 0.94,
          metalness: 0.0,
          transparent: false,
          depthWrite: true,
          side: THREE.DoubleSide,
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
          alphaTest: 0.3,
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

async function processTreeAnimateGltf(
  treeGltf: any,
  out: LoadedGameAssets,
  onAssetReady?: (key: LoadedAssetKey, assets: LoadedGameAssets) => void,
): Promise<void> {
  const sgMaps = await loadSpecGlossDiffuseMap(treeGltf);
  const barkFallback = makeProceduralTreeTexture('bark');
  const leafFallback = makeProceduralTreeTexture('leaf');
  let realBarkTex: THREE.Texture | null = sgMaps.get('bark') ?? null;
  let realLeafTex: THREE.Texture | null = sgMaps.get('leaf') ?? null;
  let realBranchTex: THREE.Texture | null = sgMaps.get('branch') ?? null;

  treeGltf.scene.traverse((o: THREE.Object3D) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const srcMat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const nm = `${m.name} ${srcMat?.name ?? ''}`.toLowerCase();
    if (srcMat?.map) {
      if (nm.includes('bark') || nm.includes('trunk') || nm.includes('wood') || nm.includes('stem')) realBarkTex = realBarkTex ?? srcMat.map;
      else if (nm.includes('branch')) realBranchTex = realBranchTex ?? srcMat.map;
      else realLeafTex = realLeafTex ?? srcMat.map;
    }
  });

  if (realBarkTex) realBarkTex.colorSpace = THREE.SRGBColorSpace;
  if (realLeafTex) realLeafTex.colorSpace = THREE.SRGBColorSpace;
  if (realBranchTex) realBranchTex.colorSpace = THREE.SRGBColorSpace;

  const barkMat = new THREE.MeshStandardMaterial({
    color: realBarkTex ? 0xf2dfc8 : 0x7d5536,
    map: realBarkTex ?? barkFallback,
    roughness: 0.92,
    metalness: 0.0,
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
    envMapIntensity: 0.16,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: realLeafTex ?? leafFallback,
    roughness: 0.82,
    metalness: 0.0,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    envMapIntensity: 0.18,
  });
  const branchMat = new THREE.MeshStandardMaterial({
    color: realBranchTex ? 0xffffff : 0x5c422a,
    map: realBranchTex ?? realBarkTex ?? barkFallback,
    roughness: 0.86,
    metalness: 0.0,
    alphaTest: realBranchTex ? 0.24 : 0,
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
    envMapIntensity: 0.16,
  });

  const heroBarkMat = barkMat.clone();
  const heroLeafMat = leafMat.clone();
  heroLeafMat.color.setHex(realLeafTex ? 0xe8f5df : 0x62a84b);
  const heroBranchMat = branchMat.clone();

  treeGltf.scene.traverse((o: THREE.Object3D) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const nm = `${m.name} ${(m.material as THREE.Material)?.name ?? ''}`.toLowerCase();
    if (nm.includes('bark') || nm.includes('trunk') || nm.includes('wood') || nm.includes('object_4')) {
      m.material = heroBarkMat;
      m.castShadow = true;
    } else if (nm.includes('branch')) {
      m.material = heroBranchMat;
      m.castShadow = true;
    } else {
      m.material = heroLeafMat;
      m.castShadow = false;
    }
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
      nm.includes('bark') || nm.includes('trunk') || nm.includes('wood') || nm.includes('object_4')
        ? 'bark'
        : nm.includes('branch')
          ? 'branch'
          : 'leaf';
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

/**
 * Streams remaining high-detail assets (boulevard, GLB weapons, remaining vehicles,
 * pine trees, and desktop Eldreda operator animations) smoothly after gameplay starts.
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

  // --- Wave 2: Ironhaven boulevard & any remaining buildings/forests not already preloaded ---
  const [streetGltf, concreteGltf, oakGltf, treeGltf] = await Promise.all([
    !out.streetAvenueScene
      ? safeLoadGltf(gltfLoader, '/assets/street_avenue.glb', 'Avenue street', perFileTimeoutMs, signal)
      : Promise.resolve(null),
    out.concreteBuildings.length === 0
      ? safeLoadGltf(gltfLoader, '/assets/concrete_buildings.glb', 'Concrete buildings', perFileTimeoutMs, signal)
      : Promise.resolve(null),
    out.oakInstancedParts.length === 0
      ? safeLoadGltf(gltfLoader, '/assets/oak_trees.glb', 'Oak trees', perFileTimeoutMs, signal)
      : Promise.resolve(null),
    out.treeInstancedParts.length === 0
      ? safeLoadGltf(gltfLoader, '/assets/tree_animate.glb', 'Real 3D tree', perFileTimeoutMs, signal)
      : Promise.resolve(null),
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

  if (oakGltf) {
    await processOakTreeGltf(oakGltf, out, onAssetReady);
  }

  if (treeGltf) {
    await processTreeAnimateGltf(treeGltf, out, onAssetReady);
  }

  if (signal?.aborted) return out;
  await yieldFrame(60, signal);
  if (signal?.aborted) return out;
  // --- Wave 3: Weapons, Japanese Houses (if skipped on mobile) & Small Pine Trees ---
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
    !out.houseJpScene
      ? safeLoadGltf(gltfLoader, '/assets/house_jp.glb', 'Abandoned house', perFileTimeoutMs, signal)
      : Promise.resolve(null),
    !out.smallTreeScene
      ? safeLoadGltf(gltfLoader, '/assets/small_trees.glb', 'Pine/Small trees', perFileTimeoutMs, signal)
      : Promise.resolve(null),
  ]);

  if (houseGltf) {
    out.houseJpScene = normalizeModelToHeight(houseGltf.scene, 7.8);
    out.houseJpScene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = !options?.lightweightMode;
      m.receiveShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat && 'side' in mat) (mat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      }
    });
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
          color: existingMap || sgMaps.has('pinebark') ? 0xf0dcc4 : 0x7c5433,
          map: existingMap ?? barkFallback,
          roughness: 0.92,
          metalness: 0.0,
          transparent: false,
          depthWrite: true,
          side: THREE.DoubleSide,
          envMapIntensity: 0.16,
        });
        m.castShadow = true;
      } else {
        m.material = new THREE.MeshStandardMaterial({
          color: existingMap || sgMaps.has('leaf02') ? 0xe8f5df : 0x62a64c,
          map: existingMap ?? leafFallback,
          roughness: 0.84,
          metalness: 0.0,
          alphaTest: 0.26,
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
  // --- Wave 4: House Town Side Island Landmark, American Houses, Train Station, Grass & Water Plane ---
  const [cityGltf, stationGltf, americanHouseGltf, grassLowGltf, simpleGrassGltf, waterPlaneGltf, grassyPatchGltf] = await Promise.all([
    !out.lowPolyCityScene
      ? safeLoadGltf(gltfLoader, '/assets/low_poly_city_v2.glb', 'House Town plaza', perFileTimeoutMs, signal)
      : Promise.resolve(null),
    !out.trainStationScene
      ? safeLoadGltf(gltfLoader, '/assets/train_station.glb', 'Town train station', perFileTimeoutMs, signal)
      : Promise.resolve(null),
    safeLoadGltf(gltfLoader, '/assets/american_house.glb', 'American Town Houses', perFileTimeoutMs, signal),
    safeLoadGltf(gltfLoader, '/assets/grass_low_poly.glb', 'Scanned grass', perFileTimeoutMs, signal),
    safeLoadGltf(gltfLoader, '/assets/simple_grass_ground.glb', 'Ground grass patches', perFileTimeoutMs, signal),
    safeLoadGltf(gltfLoader, '/assets/plane_water_low.glb', 'Lagoon water surface', perFileTimeoutMs, signal),
    !options?.lightweightMode
      ? safeLoadGltf(gltfLoader, '/assets/grassy_ground_patch.glb', 'Detailed meadow patch', perFileTimeoutMs, signal)
      : Promise.resolve(null),
  ]);

  if (cityGltf) {
    out.lowPolyCityScene = normalizeModelToHeight(cityGltf.scene, 14.5, true);
    onAssetReady?.('houseTownCity', out);
  }
  if (stationGltf) {
    out.trainStationScene = normalizeModelToHeight(stationGltf.scene, 9.2, true);
    onAssetReady?.('trainStation', out);
  }
  if (americanHouseGltf) {
    out.americanHouseScene = normalizeModelToHeight(americanHouseGltf.scene, 8.4, true);
    onAssetReady?.('americanHouse', out);
  }
  if (grassLowGltf) {
    const normGrass = normalizeModelToHeight(grassLowGltf.scene, 0.95, true);
    normGrass.updateMatrixWorld(true);
    let foundGeo: THREE.BufferGeometry | null = null;
    let foundMat: THREE.MeshStandardMaterial | null = null;
    normGrass.traverse((o) => {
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
        roughness: 0.88,
        metalness: 0.0,
        alphaTest: 0.22,
        side: THREE.DoubleSide,
        envMapIntensity: 0.14,
      });
    });
    if (foundGeo && foundMat) out.grassLowPolyPart = { geo: foundGeo, mat: foundMat };
  }
  if (simpleGrassGltf) {
    out.simpleGrassGroundScene = normalizeModelToHeight(simpleGrassGltf.scene, 0.9, true);
  }
  if (grassyPatchGltf) {
    out.grassyGroundPatchScene = normalizeModelToHeight(grassyPatchGltf.scene, 1.15, true);
  }
  if (waterPlaneGltf) {
    const normW = normalizeModelToHeight(waterPlaneGltf.scene, 0.25, true);
    tuneMaterials(normW, false);
    out.planeWaterLowScene = normW;
  }
  if (out.grassLowPolyPart || out.simpleGrassGroundScene || out.grassyGroundPatchScene || out.planeWaterLowScene) {
    onAssetReady?.('grassPatch', out);
  }

  if (signal?.aborted) return out;
  await yieldFrame(60, signal);
  if (signal?.aborted) return out;
  // --- Wave 5: Remaining Vehicles (VAZ, Ford Transit, Tahoe if skipped) + Eldreda Operator ---
  const [vazGltf, fordGltf, tahoeGltf] = await Promise.all([
    !out.vaz2101Scene
      ? safeLoadGltf(gltfLoader, '/assets/vaz_2101.glb', 'VAZ-2101 Sedan', perFileTimeoutMs, signal, 1, undefined, out.failedUrls)
      : Promise.resolve(null),
    !out.fordTransitScene
      ? safeLoadGltf(gltfLoader, '/assets/ford_transit.glb', 'Ford Transit Van', perFileTimeoutMs, signal, 1, undefined, out.failedUrls)
      : Promise.resolve(null),
    !out.chevyTahoeScene
      ? safeLoadGltf(gltfLoader, '/assets/chevrolet_tahoe.glb', 'Chevrolet Tahoe', perFileTimeoutMs, signal, 1, undefined, out.failedUrls)
      : Promise.resolve(null),
  ]);
  if (vazGltf) out.vaz2101Scene = normalizeVehicleToLength(vazGltf.scene, 4.3, false);
  if (fordGltf) out.fordTransitScene = normalizeVehicleToLength(fordGltf.scene, 5.2, true);
  if (tahoeGltf) out.chevyTahoeScene = normalizeVehicleToLength(tahoeGltf.scene, 5.15, false);
  if (vazGltf || fordGltf || tahoeGltf) {
    onAssetReady?.('vehicles', out);
  }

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
