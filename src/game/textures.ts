import * as THREE from 'three';

export interface MaterialLibrary {
  terrainBump: THREE.CanvasTexture;
  terrainRough: THREE.CanvasTexture;
  terrainDetail: THREE.CanvasTexture;
  bark: THREE.MeshStandardMaterial;
  pineLeaf: THREE.MeshStandardMaterial;
  broadLeaf: THREE.MeshStandardMaterial;
  palmFrond: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  darkStone: THREE.MeshStandardMaterial;
  woodPlank: THREE.MeshStandardMaterial;
  woodLog: THREE.MeshStandardMaterial;
  reinforcedStone: THREE.MeshStandardMaterial;
  thatch: THREE.MeshStandardMaterial;
  metalScrap: THREE.MeshStandardMaterial;
  fuselage: THREE.MeshStandardMaterial;
  fuselageStripe: THREE.MeshStandardMaterial;
  waterBump: THREE.CanvasTexture;
  waterBump2: THREE.CanvasTexture;
  waterfallTex: THREE.CanvasTexture;
  contactShadow: THREE.MeshBasicMaterial;
  emberMat: THREE.MeshBasicMaterial;
  glowTeal: THREE.MeshStandardMaterial;
  glowAmber: THREE.MeshStandardMaterial;
  fabricCanvas: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeat: number,
  isColor: boolean,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createTerrainNoiseCanvas(size = 256, seed = 17): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const rand = seededRand(seed);
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    const wave =
      Math.sin((x / size) * Math.PI * 6) * Math.cos((y / size) * Math.PI * 6) * 20;
    const n = 128 + wave + (rand() - 0.5) * 70;
    const v = Math.max(0, Math.min(255, n));
    const idx = i * 4;
    img.data[idx] = v;
    img.data[idx + 1] = v;
    img.data[idx + 2] = v;
    img.data[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createTerrainDetailCanvas(size = 256): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const rand = seededRand(303);
  ctx.fillStyle = '#dcdcdc';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.5 + rand() * 5;
    const tone = 192 + (rand() - 0.5) * 52;
    ctx.fillStyle = `rgba(${tone | 0},${tone | 0},${(tone * 0.96) | 0},0.35)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function createWoodPlankCanvas(size = 256, dark = false): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const rand = seededRand(dark ? 91 : 43);
  ctx.fillStyle = dark ? '#5f422b' : '#8b613c';
  ctx.fillRect(0, 0, size, size);

  const plankCount = 6;
  const ph = size / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y = p * ph;
    const shade = (rand() - 0.5) * 26;
    const r = Math.min(255, Math.max(0, (dark ? 96 : 138) + shade));
    const g = Math.min(255, Math.max(0, (dark ? 66 : 96) + shade * 0.8));
    const b = Math.min(255, Math.max(0, (dark ? 43 : 58) + shade * 0.6));
    ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
    ctx.fillRect(0, y, size, ph - 2);

    ctx.strokeStyle = 'rgba(42, 24, 12, 0.28)';
    ctx.lineWidth = 1;
    for (let s = 0; s < 14; s++) {
      const sy = y + rand() * (ph - 4);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.bezierCurveTo(size * 0.3, sy + (rand() - 0.5) * 5, size * 0.7, sy + (rand() - 0.5) * 5, size, sy);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(26, 15, 8, 0.65)';
    ctx.fillRect(0, y + ph - 2, size, 2);

    ctx.fillStyle = '#313538';
    ctx.fillRect(10, y + ph * 0.3, 3, 3);
    ctx.fillRect(10, y + ph * 0.7, 3, 3);
    ctx.fillRect(size - 14, y + ph * 0.3, 3, 3);
    ctx.fillRect(size - 14, y + ph * 0.7, 3, 3);
  }
  return c;
}

function createBarkCanvas(size = 256): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const rand = seededRand(121);
  ctx.fillStyle = '#4a3829';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const w = 2 + rand() * 7;
    const tone = 38 + rand() * 48;
    ctx.fillStyle = `rgb(${(tone * 1.15) | 0}, ${(tone * 0.9) | 0}, ${(tone * 0.7) | 0})`;
    ctx.fillRect(x, 0, w, size);
    ctx.fillStyle = 'rgba(18, 12, 8, 0.45)';
    ctx.fillRect(x + w - 1, rand() * size * 0.4, 2, size * (0.3 + rand() * 0.6));
  }
  return c;
}

function createFoliageCanvas(size = 256, tint = '#355c31'): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const rand = seededRand(709);
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 5 + rand() * 11;
    const ang = rand() * Math.PI * 2;
    const shade = (rand() - 0.5) * 40;
    const r = Math.max(15, Math.min(180, 52 + shade));
    const g = Math.max(30, Math.min(200, 96 + shade * 1.2));
    const b = Math.max(15, Math.min(140, 44 + shade * 0.7));
    ctx.strokeStyle = `rgba(${r | 0},${g | 0},${b | 0},0.8)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  return c;
}

function createStoneCanvas(size = 256, tint = 128): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const rand = seededRand(tint + 7);
  ctx.fillStyle = `rgb(${tint},${tint + 2},${tint + 4})`;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 4 + rand() * 18;
    const delta = (rand() - 0.5) * 46;
    const v = Math.max(25, Math.min(230, tint + delta)) | 0;
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(24,28,30,0.32)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    const x = rand() * size;
    const y = rand() * size;
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 45, y + (rand() - 0.5) * 35);
    ctx.stroke();
  }
  return c;
}

function createWaterBumpCanvas(size = 256, phaseShift = 0): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2 + phaseShift;
      const v = (y / size) * Math.PI * 2 - phaseShift * 0.7;
      const val =
        128 +
        Math.sin(u * 4 + v * 2) * 36 +
        Math.cos(u * 2 - v * 5) * 30 +
        Math.sin(u * 9 + v * 7) * 16;
      const cval = Math.max(0, Math.min(255, val)) | 0;
      const idx = (y * size + x) * 4;
      img.data[idx] = cval;
      img.data[idx + 1] = cval;
      img.data[idx + 2] = cval;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createWaterfallCanvas(size = 256): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const rand = seededRand(812);
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, 'rgba(225, 244, 250, 0.92)');
  grad.addColorStop(0.5, 'rgba(130, 198, 218, 0.75)');
  grad.addColorStop(1, 'rgba(235, 248, 252, 0.95)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 140; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const h = 18 + rand() * 52;
    ctx.strokeStyle = rand() > 0.35 ? 'rgba(255,255,255,0.65)' : 'rgba(70,150,175,0.45)';
    ctx.lineWidth = 1.5 + rand() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 3, y + h);
    ctx.stroke();
  }
  return c;
}

function createMetalCanvas(size = 256): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const rand = seededRand(555);
  ctx.fillStyle = '#aeb6ba';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 120; i++) {
    const y = rand() * size;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(60,70,75,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rand() - 0.5) * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(42, 48, 52, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, size - 8, size * 0.5 - 6);
  ctx.strokeRect(4, size * 0.5 + 2, size - 8, size * 0.5 - 6);
  ctx.fillStyle = '#535c61';
  for (let x = 14; x < size - 10; x += 22) {
    ctx.fillRect(x, 10, 3, 3);
    ctx.fillRect(x, size * 0.5 - 10, 3, 3);
    ctx.fillRect(x, size * 0.5 + 8, 3, 3);
    ctx.fillRect(x, size - 12, 3, 3);
  }
  return c;
}

function createContactShadowCanvas(size = 128): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size * 0.48);
  g.addColorStop(0, 'rgba(6, 10, 8, 0.62)');
  g.addColorStop(0.55, 'rgba(6, 10, 8, 0.25)');
  g.addColorStop(1, 'rgba(6, 10, 8, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

export function createMaterialLibrary(renderer: THREE.WebGLRenderer): MaterialLibrary {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const track = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const terrainBump = track(finalizeTexture(createTerrainNoiseCanvas(256, 17), 36, false, aniso));
  const terrainRough = track(finalizeTexture(createTerrainNoiseCanvas(256, 99), 28, false, aniso));
  const terrainDetail = track(finalizeTexture(createTerrainDetailCanvas(256), 44, true, aniso));
  const barkMap = track(finalizeTexture(createBarkCanvas(256), 2, true, aniso));
  const foliageMap = track(finalizeTexture(createFoliageCanvas(256, '#396234'), 2, true, aniso));
  const plankMap = track(finalizeTexture(createWoodPlankCanvas(256, false), 1.5, true, aniso));
  const logMap = track(finalizeTexture(createWoodPlankCanvas(256, true), 1.2, true, aniso));
  const stoneMap = track(finalizeTexture(createStoneCanvas(256, 128), 2, true, aniso));
  const stoneBump = track(finalizeTexture(createStoneCanvas(256, 110), 2, false, aniso));
  const metalMap = track(finalizeTexture(createMetalCanvas(256), 1.5, true, aniso));
  const waterBump = track(finalizeTexture(createWaterBumpCanvas(256, 0), 26, false, aniso));
  const waterBump2 = track(finalizeTexture(createWaterBumpCanvas(256, 1.4), 18, false, aniso));
  const waterfallTex = track(finalizeTexture(createWaterfallCanvas(256), 1, true, aniso));
  const shadowTex = track(new THREE.CanvasTexture(createContactShadowCanvas(128)));

  const bark = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barkMap,
      bumpMap: barkMap,
      bumpScale: 0.16,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.14,
    }),
  );

  const pineLeaf = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: foliageMap,
      bumpMap: foliageMap,
      bumpScale: 0.12,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.14,
    }),
  );

  const broadLeaf = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x457335,
      map: foliageMap,
      bumpMap: foliageMap,
      bumpScale: 0.1,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.16,
    }),
  );

  const palmFrond = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x57873e,
      map: foliageMap,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.18,
    }),
  );

  const stone = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0d4d6,
      map: stoneMap,
      bumpMap: stoneBump,
      bumpScale: 0.24,
      roughness: 0.9,
      metalness: 0.04,
      envMapIntensity: 0.18,
    }),
  );

  const darkStone = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x52585c,
      bumpMap: stoneBump,
      bumpScale: 0.28,
      roughness: 0.86,
      metalness: 0.08,
      envMapIntensity: 0.2,
    }),
  );

  const reinforcedStone = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8e969a,
      map: stoneMap,
      bumpMap: stoneBump,
      bumpScale: 0.2,
      roughness: 0.65,
      metalness: 0.28,
      envMapIntensity: 0.45,
    }),
  );

  const woodPlank = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: plankMap,
      bumpMap: plankMap,
      bumpScale: 0.09,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.2,
    }),
  );

  const woodLog = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: logMap,
      bumpMap: barkMap,
      bumpScale: 0.1,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.16,
    }),
  );

  const thatch = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f7d45,
      bumpMap: terrainBump,
      bumpScale: 0.2,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.14,
    }),
  );

  const metalScrap = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb7c2c8,
      map: metalMap,
      roughness: 0.4,
      metalness: 0.78,
    }),
  );

  const fuselage = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6e4dc,
      map: metalMap,
      roughness: 0.35,
      metalness: 0.6,
    }),
  );

  const fuselageStripe = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb8472e,
      roughness: 0.55,
      metalness: 0.22,
    }),
  );

  const contactShadow = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    }),
  );

  const emberMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff8b2e,
    }),
  );

  const glowTeal = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3ec9b6,
      emissive: 0x26b5a2,
      emissiveIntensity: 1.4,
      roughness: 0.22,
      metalness: 0.35,
    }),
  );

  const glowAmber = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4a83d,
      emissive: 0xea7f24,
      emissiveIntensity: 1.6,
      roughness: 0.25,
      metalness: 0.25,
    }),
  );

  const fabricCanvas = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8b7e62,
      bumpMap: terrainBump,
      bumpScale: 0.08,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  return {
    terrainBump,
    terrainRough,
    terrainDetail,
    bark,
    pineLeaf,
    broadLeaf,
    palmFrond,
    stone,
    darkStone,
    woodPlank,
    woodLog,
    reinforcedStone,
    thatch,
    metalScrap,
    fuselage,
    fuselageStripe,
    waterBump,
    waterBump2,
    waterfallTex,
    contactShadow,
    emberMat,
    glowTeal,
    glowAmber,
    fabricCanvas,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
