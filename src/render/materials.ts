import * as THREE from 'three';

/** Shared palette and lazily created materials/textures for the neighborhood art kit. */
export const PALETTE = {
  asphalt: 0x4a4d52,
  asphaltPatch: 0x3d4045,
  sidewalk: 0xb9b2a4,
  curb: 0x8f8a80,
  verge: 0x6f8a4c,
  cobble: 0x9c8a72,
  path: 0xb59a6e,
  laneLine: 0xe8e2d0,
  courtyardWall: 0xd9c7a3,
  gateGreen: 0x2f9a4a,
  hedge: 0x4b7a35,
  kiosk: 0x3a78b8,
  wood: 0x9a6a3c,
  metal: 0x6d737a,
  stripeRed: 0xc8372d,
  white: 0xf2efe8,
  treat: 0xf0c27a,
  foliage: 0x5d8a3a,
  trunk: 0x6b4a30,
};

const cache = new Map<string, THREE.Material>();

export function mat(color: number, opts: { rough?: number; metal?: number; emissive?: number; key?: string } = {}): THREE.MeshStandardMaterial {
  const key = opts.key ?? `${color}|${opts.rough ?? 0.85}|${opts.metal ?? 0}|${opts.emissive ?? 0}`;
  let m = cache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.rough ?? 0.85,
      metalness: opts.metal ?? 0,
      emissive: opts.emissive ?? 0x000000,
      flatShading: true,
    });
    cache.set(key, m);
  }
  return m;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

const facadeCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Apartment façade: a grid of windows with balcony rails, tinted per building.
 * One texture tile = one window bay (one floor x one column).
 */
export function facadeMaterial(base: string, cols: number, floors: number): THREE.MeshStandardMaterial {
  const key = `${base}|${cols}|${floors}`;
  let m = facadeCache.get(key);
  if (m) return m;
  const [c, g] = canvas(64, 64);
  g.fillStyle = base;
  g.fillRect(0, 0, 64, 64);
  // Slight grime at the bottom of each bay.
  const grad = g.createLinearGradient(0, 40, 0, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(40,30,20,0.18)');
  g.fillStyle = grad;
  g.fillRect(0, 40, 64, 24);
  // Window.
  g.fillStyle = '#e9e4d6';
  g.fillRect(14, 12, 36, 34);
  g.fillStyle = '#4d6478';
  g.fillRect(17, 15, 30, 28);
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.fillRect(17, 15, 13, 28);
  g.fillStyle = '#e9e4d6';
  g.fillRect(31, 15, 2, 28);
  // Balcony rail.
  g.fillStyle = 'rgba(70,70,70,0.75)';
  g.fillRect(10, 46, 44, 3);
  for (let x = 12; x < 54; x += 5) g.fillRect(x, 46, 1.5, 12);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(cols, floors);
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
  facadeCache.set(key, m);
  return m;
}

const signCache = new Map<string, THREE.MeshStandardMaterial>();

/** A painted sign with English text. */
export function signMaterial(text: string, bg: string, fg = '#fdf8ec'): THREE.MeshStandardMaterial {
  const key = `${text}|${bg}|${fg}`;
  let m = signCache.get(key);
  if (m) return m;
  const [c, g] = canvas(512, 128);
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 6;
  g.strokeRect(8, 8, 496, 112);
  g.fillStyle = fg;
  g.font = 'bold 64px "Trebuchet MS", "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = 64;
  while (g.measureText(text).width > 470 && size > 24) {
    size -= 4;
    g.font = `bold ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  }
  g.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: 0x111111 });
  signCache.set(key, m);
  return m;
}

let asphaltTex: THREE.Texture | null = null;
/** Imperfect asphalt with cracks and patches. */
export function asphaltMaterial(): THREE.MeshStandardMaterial {
  const key = 'asphalt-tex';
  let m = cache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  if (!asphaltTex) {
    const [c, g] = canvas(256, 256);
    g.fillStyle = '#4b4e53';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const v = 60 + Math.floor(Math.random() * 40);
      g.fillStyle = `rgba(${v},${v},${v + 4},0.35)`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    g.fillStyle = 'rgba(30,32,36,0.35)';
    g.fillRect(40, 150, 70, 46);
    g.fillRect(170, 30, 50, 60);
    g.strokeStyle = 'rgba(25,25,28,0.6)';
    g.lineWidth = 1.5;
    for (let k = 0; k < 5; k++) {
      g.beginPath();
      let x = Math.random() * 256;
      let y = Math.random() * 256;
      g.moveTo(x, y);
      for (let j = 0; j < 6; j++) {
        x += (Math.random() - 0.5) * 40;
        y += Math.random() * 25;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    asphaltTex = new THREE.CanvasTexture(c);
    asphaltTex.colorSpace = THREE.SRGBColorSpace;
    asphaltTex.wrapS = asphaltTex.wrapT = THREE.RepeatWrapping;
    asphaltTex.anisotropy = 4;
  }
  m = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.95 });
  cache.set(key, m);
  return m;
}

let pavingTex: THREE.Texture | null = null;
export function pavingMaterial(): THREE.MeshStandardMaterial {
  const key = 'paving-tex';
  let m = cache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  if (!pavingTex) {
    const [c, g] = canvas(128, 128);
    g.fillStyle = '#bdb6a8';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(90,85,75,0.45)';
    g.lineWidth = 2;
    for (let i = 0; i <= 128; i += 32) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 128);
      g.moveTo(0, i);
      g.lineTo(128, i);
      g.stroke();
    }
    g.fillStyle = 'rgba(120,110,95,0.25)';
    g.fillRect(64, 32, 32, 32);
    g.fillRect(0, 96, 32, 32);
    pavingTex = new THREE.CanvasTexture(c);
    pavingTex.colorSpace = THREE.SRGBColorSpace;
    pavingTex.wrapS = pavingTex.wrapT = THREE.RepeatWrapping;
  }
  m = new THREE.MeshStandardMaterial({ map: pavingTex, roughness: 0.9 });
  cache.set(key, m);
  return m;
}

let cobbleTex: THREE.Texture | null = null;
export function cobbleMaterial(): THREE.MeshStandardMaterial {
  const key = 'cobble-tex';
  let m = cache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  if (!cobbleTex) {
    const [c, g] = canvas(128, 128);
    g.fillStyle = '#7d6d5a';
    g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 16) {
      for (let x = (y / 16) % 2 ? -8 : 0; x < 128; x += 16) {
        const v = 140 + Math.floor(Math.random() * 40);
        g.fillStyle = `rgb(${v},${v - 14},${v - 34})`;
        g.beginPath();
        g.roundRect(x + 1.5, y + 1.5, 13, 13, 4);
        g.fill();
      }
    }
    cobbleTex = new THREE.CanvasTexture(c);
    cobbleTex.colorSpace = THREE.SRGBColorSpace;
    cobbleTex.wrapS = cobbleTex.wrapT = THREE.RepeatWrapping;
  }
  m = new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.9 });
  cache.set(key, m);
  return m;
}

const grassCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Patchy, uneven grass. `wear` 0 = thick even lawn, 1 = worn with bare
 * earth showing through. Tiles every `tile` metres when used with
 * route/plane UVs in metres.
 */
export function grassMaterial(wear = 0.25, seed = 1): THREE.MeshStandardMaterial {
  const key = `${wear.toFixed(2)}|${seed}`;
  let m = grassCache.get(key);
  if (m) return m;
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  let s = seed * 9301 + 49297;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  // Base: mottled greens.
  g.fillStyle = '#5f8a3e';
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 260; i++) {
    const r = 6 + rnd() * 26;
    const shade = rnd();
    g.fillStyle = shade < 0.4 ? 'rgba(74,112,46,0.35)' : shade < 0.75 ? 'rgba(120,150,70,0.3)' : 'rgba(150,160,80,0.25)';
    g.beginPath();
    g.arc(rnd() * N, rnd() * N, r, 0, Math.PI * 2);
    g.fill();
  }
  // Bare earth patches, more of them when worn.
  const patches = Math.round(wear * 14);
  for (let i = 0; i < patches; i++) {
    const x = rnd() * N;
    const y = rnd() * N;
    const r = 10 + rnd() * 26 * (0.5 + wear);
    const grad = g.createRadialGradient(x, y, r * 0.2, x, y, r);
    grad.addColorStop(0, 'rgba(118,92,62,0.95)');
    grad.addColorStop(0.7, 'rgba(110,90,60,0.6)');
    grad.addColorStop(1, 'rgba(110,90,60,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // Blades: short strokes of light and dark green.
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * N;
    const y = rnd() * N;
    const l = 2 + rnd() * 5;
    const t = rnd();
    g.strokeStyle = t < 0.5 ? 'rgba(55,90,35,0.55)' : t < 0.85 ? 'rgba(130,170,80,0.5)' : 'rgba(190,190,110,0.4)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 2, y - l);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
  grassCache.set(key, m);
  return m;
}

let tuftGeo: THREE.BufferGeometry | null = null;

/** A tuft of grass: a few thin bent blades, about 25 cm tall at scale 1. */
export function grassTuftGeometry(): THREE.BufferGeometry {
  if (tuftGeo) return tuftGeo;
  const pos: number[] = [];
  const blades = 7;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + i * 0.7;
    const r = 0.03 + (i % 3) * 0.02;
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    const lean = 0.06 + (i % 2) * 0.05;
    const tx = bx + Math.cos(a) * lean;
    const tz = bz + Math.sin(a) * lean;
    const h = 0.18 + ((i * 37) % 10) * 0.012;
    const w = 0.018;
    const px = -Math.sin(a) * w;
    const pz = Math.cos(a) * w;
    // Two triangles per blade (double-sided material).
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, tx, h, tz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  tuftGeo = g;
  return g;
}

let tuftMat: THREE.MeshStandardMaterial | null = null;
export function grassTuftMaterial(): THREE.MeshStandardMaterial {
  if (!tuftMat) tuftMat = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.9 });
  return tuftMat;
}

/**
 * Scatter grass tufts over a rectangle (x0..x1, z0..z1) as one instanced mesh.
 * `green` 0..1 shifts colour from dry yellow-green to fresh green.
 */
export function scatterTufts(count: number, x0: number, x1: number, z0: number, z1: number, green: number, rand: () => number, y = 0): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(grassTuftGeometry(), grassTuftMaterial(), Math.max(1, count));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const col = new THREE.Color();
  const dry = new THREE.Color(0x9a9a4a);
  const fresh = new THREE.Color(0x4f8a32);
  for (let i = 0; i < count; i++) {
    const sc = 0.7 + rand() * 0.9;
    e.set((rand() - 0.5) * 0.2, rand() * Math.PI * 2, (rand() - 0.5) * 0.2);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(x0 + rand() * (x1 - x0), y, z0 + rand() * (z1 - z0)), q, new THREE.Vector3(sc, sc * (0.8 + rand() * 0.6), sc));
    mesh.setMatrixAt(i, m);
    col.copy(dry).lerp(fresh, Math.min(1, Math.max(0, green + (rand() - 0.5) * 0.35)));
    mesh.setColorAt(i, col);
  }
  mesh.count = count;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}
