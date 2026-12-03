import * as THREE from 'three';
import { mat } from './materials';

export const CAR_COLORS = [0x8a2f2f, 0x2f4f8a, 0xd8d4c8, 0x5b6b3a, 0x3a3a3a, 0xb8862f, 0x6e7c86, 0xf2efe8];

/**
 * A low-poly hatchback built to a given footprint (w x d), facing -Z.
 * Moving cars flip it to face the walker.
 */
export function buildCar(w: number, d: number, color: number, opts: { lightsOn?: boolean } = {}): THREE.Group {
  const g = new THREE.Group();
  const body = mat(color, { rough: 0.35, metal: 0.35 });
  const trim = mat(0x1e2226, { rough: 0.6 });
  const glass = mat(0x22303b, { rough: 0.1, metal: 0.6 });
  const tyre = mat(0x161616, { rough: 0.9 });
  const rim = mat(0xb7bcc2, { metal: 0.7, rough: 0.3 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  // Lower body with a slightly narrower bumper section.
  add(new THREE.BoxGeometry(w, 0.55, d - 0.3), body, 0, 0.58, 0);
  add(new THREE.BoxGeometry(w - 0.12, 0.42, 0.3), body, 0, 0.52, -d / 2 + 0.15);
  add(new THREE.BoxGeometry(w - 0.12, 0.42, 0.3), body, 0, 0.52, d / 2 - 0.15);
  add(new THREE.BoxGeometry(w + 0.02, 0.14, d - 0.2), trim, 0, 0.32, 0);
  // Cabin: a tapered shape from a scaled cylinder gives a sloped windscreen.
  const cabinLen = d * 0.52;
  const cabin = new THREE.CylinderGeometry(0.5, 0.72, cabinLen, 4, 1);
  cabin.rotateX(Math.PI / 2);
  cabin.rotateZ(Math.PI / 4);
  cabin.scale((w - 0.2) / 1.02, 0.62, 1);
  const cab = add(cabin, glass, 0, 1.08, d * 0.06);
  cab.scale.set(1, 1, 1);
  add(new THREE.BoxGeometry(w - 0.3, 0.06, cabinLen * 0.62), body, 0, 1.42, d * 0.08);
  // Hood slope line and grille.
  add(new THREE.BoxGeometry(w - 0.5, 0.12, 0.04), trim, 0, 0.62, -d / 2 - 0.01);
  // Lights.
  const head = mat(0xfff4d0, { emissive: opts.lightsOn ? 0xfff0c0 : 0x5a5030, rough: 0.2, key: opts.lightsOn ? 'headlight-on' : undefined });
  const tail = mat(0xb01818, { emissive: 0x400808, rough: 0.3 });
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.34, 0.14, 0.05), head, sx * (w / 2 - 0.3), 0.7, -d / 2 - 0.02);
    add(new THREE.BoxGeometry(0.3, 0.14, 0.05), tail, sx * (w / 2 - 0.25), 0.72, d / 2 + 0.02);
    // Mirrors.
    add(new THREE.BoxGeometry(0.16, 0.1, 0.1), body, sx * (w / 2 + 0.06), 1.0, -d * 0.15);
  }
  // Wheels.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const t = add(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14), tyre, sx * (w / 2 - 0.12), 0.32, sz * (d / 2 - 0.78));
      t.rotation.z = Math.PI / 2;
      const r = add(new THREE.CylinderGeometry(0.17, 0.17, 0.25, 8), rim, sx * (w / 2 - 0.11), 0.32, sz * (d / 2 - 0.78));
      r.rotation.z = Math.PI / 2;
    }
  // Plate.
  add(new THREE.BoxGeometry(0.5, 0.11, 0.02), mat(0xf4f4f0), 0, 0.42, -d / 2 - 0.03);
  return g;
}

export function disposeGroup(g: THREE.Object3D): void {
  g.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh) m.geometry.dispose();
  });
  g.removeFromParent();
}
