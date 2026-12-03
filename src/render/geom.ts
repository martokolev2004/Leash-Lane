import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Route } from '../core/route';

/** Collects static geometry per material and merges it into a few meshes. */
export class Batch {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(geo: THREE.BufferGeometry, material: THREE.Material, matrix?: THREE.Matrix4): void {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.getAttribute('uv')) {
      const n = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    // Keep only the attributes every part shares.
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    let list = this.parts.get(material);
    if (!list) this.parts.set(material, (list = []));
    list.push(g);
  }

  build(group: THREE.Group, shadows = true): void {
    for (const [material, geos] of this.parts) {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    this.parts.clear();
  }
}

/** Matrix placing an object at route (s, x, y), facing along the route. */
export function routeMatrix(route: Route, s: number, x: number, y = 0, yawOffset = 0): THREE.Matrix4 {
  const w = route.toWorld(s, x, y);
  const m = new THREE.Matrix4();
  m.makeRotationY(-w.heading + yawOffset);
  m.setPosition(w.x, w.y, w.z);
  return m;
}

export function placeAt(obj: THREE.Object3D, route: Route, s: number, x: number, y = 0, yawOffset = 0): void {
  const w = route.toWorld(s, x, y);
  obj.position.set(w.x, w.y, w.z);
  obj.rotation.y = -w.heading + yawOffset;
}

/** Flat surface following the route between lateral offsets x0..x1. */
export function surfaceStrip(route: Route, s0: number, s1: number, x0: number, x1: number, y: number, uvScale = 4): THREE.BufferGeometry {
  const n = Math.max(1, Math.ceil((s1 - s0) / 2));
  const pos: number[] = [];
  const uv: number[] = [];
  const pt = (s: number, x: number) => route.toWorld(s, x, y);
  for (let i = 0; i < n; i++) {
    const sa = s0 + ((s1 - s0) * i) / n;
    const sb = s0 + ((s1 - s0) * (i + 1)) / n;
    const a0 = pt(sa, x0);
    const a1 = pt(sa, x1);
    const b0 = pt(sb, x0);
    const b1 = pt(sb, x1);
    pos.push(a0.x, y, a0.z, a1.x, y, a1.z, b1.x, y, b1.z, a0.x, y, a0.z, b1.x, y, b1.z, b0.x, y, b0.z);
    const u0 = x0 / uvScale;
    const u1 = x1 / uvScale;
    const va = -sa / uvScale;
    const vb = -sb / uvScale;
    uv.push(u0, va, u1, va, u1, vb, u0, va, u1, vb, u0, vb);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** A box that follows the route (works on curves): s0..s1, x0..x1, y0..y1. */
export function boxAlong(route: Route, s0: number, s1: number, x0: number, x1: number, y0: number, y1: number, uvScale = 2): THREE.BufferGeometry {
  const n = Math.max(1, Math.ceil((s1 - s0) / 2));
  const pos: number[] = [];
  const uv: number[] = [];
  const P = (s: number, x: number, y: number) => {
    const w = route.toWorld(s, x, y);
    return [w.x, y, w.z];
  };
  const quad = (a: number[], b: number[], c: number[], d: number[], ua: number, ub: number, va: number, vb: number) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(ua, va, ub, va, ub, vb, ua, va, ub, vb, ua, vb);
  };
  for (let i = 0; i < n; i++) {
    const sa = s0 + ((s1 - s0) * i) / n;
    const sb = s0 + ((s1 - s0) * (i + 1)) / n;
    const ua = sa / uvScale;
    const ub = sb / uvScale;
    // top
    quad(P(sa, x0, y1), P(sa, x1, y1), P(sb, x1, y1), P(sb, x0, y1), x0 / uvScale, x1 / uvScale, -sa / uvScale, -sb / uvScale);
    // right side (x1)
    quad(P(sa, x1, y1), P(sa, x1, y0), P(sb, x1, y0), P(sb, x1, y1), y1 / uvScale, y0 / uvScale, ua, ub);
    // left side (x0)
    quad(P(sb, x0, y1), P(sb, x0, y0), P(sa, x0, y0), P(sa, x0, y1), y1 / uvScale, y0 / uvScale, ub, ua);
  }
  // front cap (s0) and back cap (s1)
  quad(P(s0, x0, y1), P(s0, x0, y0), P(s0, x1, y0), P(s0, x1, y1), 0, 1, 0, 1);
  quad(P(s1, x1, y1), P(s1, x1, y0), P(s1, x0, y0), P(s1, x0, y1), 0, 1, 0, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Box geometry with its base at y=0 (useful for stacking). */
export function baseBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  return g;
}
