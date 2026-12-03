import * as THREE from 'three';
import type { RouteObstacle } from '../core/route';
import { baseBox } from './geom';
import { mat, PALETTE, signMaterial } from './materials';

/**
 * Obstacle models. Each is built from the same width/depth/height as its
 * collision volume (src/content/obstacles.ts), centred on the obstacle with
 * the route's forward direction along -Z.
 */
export function buildObstacle(o: RouteObstacle, rand: () => number): THREE.Group {
  const g = new THREE.Group();
  const { w, d } = o;
  const h = o.spec.h;
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  switch (o.kind) {
    case 'crate': {
      const wood = mat(PALETTE.wood);
      const dark = mat(0x6e4a28);
      const n = Math.max(1, Math.round(w / 0.8));
      const cw = w / n;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + cw * (i + 0.5);
        add(baseBox(cw - 0.06, h - 0.02, d - 0.04), i % 2 ? wood : mat(0xa77a48), x, 0, 0);
        add(baseBox(cw - 0.02, 0.05, d), dark, x, h * 0.45, 0);
      }
      break;
    }
    case 'barrier': {
      const stripe = new THREE.Group();
      const n = 6;
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w / n, 0.16, 0.06), mat(i % 2 ? PALETTE.white : PALETTE.stripeRed));
        m.position.set(-w / 2 + (w / n) * (i + 0.5), h - 0.08, 0);
        m.castShadow = true;
        stripe.add(m);
      }
      g.add(stripe);
      for (const sx of [-1, 1]) {
        add(new THREE.BoxGeometry(0.06, h, 0.06), mat(PALETTE.metal), (sx * w) / 2.3, h / 2, -0.12).rotation.x = 0.25;
        add(new THREE.BoxGeometry(0.06, h, 0.06), mat(PALETTE.metal), (sx * w) / 2.3, h / 2, 0.12).rotation.x = -0.25;
      }
      add(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 8), mat(0xffa020, { emissive: 0x663300 }), w / 2 - 0.1, h + 0.05, 0);
      break;
    }
    case 'lowFence': {
      const wood = mat(0xcfc3a8);
      const gap = 0.55;
      const n = Math.floor(w / 0.22);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.11 + i * 0.22;
        if (Math.abs(x) < gap / 2) continue; // the dog-sized gap
        add(baseBox(0.12, h, 0.05), wood, x, 0, 0);
      }
      add(baseBox(w, 0.07, 0.05), wood, 0, h * 0.7, 0.04);
      add(baseBox(w, 0.07, 0.05), wood, 0, h * 0.25, 0.04);
      break;
    }
    case 'bar':
    case 'gateBar':
    case 'scaffold': {
      const isGate = o.kind === 'gateBar';
      const isScaffold = o.kind === 'scaffold';
      const barMat = isGate ? mat(PALETTE.gateGreen, { rough: 0.5, metal: 0.4 }) : isScaffold ? mat(0x9aa0a6, { metal: 0.6, rough: 0.4 }) : null;
      if (barMat) {
        add(new THREE.BoxGeometry(w + (isScaffold ? 0.6 : 0.2), 0.18, Math.min(d, 0.25)), barMat, 0, h + 0.09, 0);
      } else {
        const n = 8;
        for (let i = 0; i < n; i++) add(new THREE.BoxGeometry(w / n, 0.16, 0.12), mat(i % 2 ? PALETTE.white : PALETTE.stripeRed), -w / 2 + (w / n) * (i + 0.5), h + 0.08, 0);
        for (const sx of [-1, 1]) add(baseBox(0.1, h + 0.3, 0.1), mat(PALETTE.metal), (sx * (w + 0.1)) / 2, 0, 0);
      }
      if (isScaffold) {
        const pipe = mat(0x9aa0a6, { metal: 0.6, rough: 0.4 });
        // Uprights stand outside the walkable street; nothing crosses above head
        // height, so the camera always sees the walker under the pipe.
        for (const sx of [-1, 1]) {
          for (const z of [-d / 2, d / 2]) add(baseBox(0.1, 3.0, 0.1), pipe, sx * 6.25, 0, z);
          add(new THREE.BoxGeometry(0.1, 0.1, d + 0.2), pipe, sx * 6.25, 2.9, 0);
          const brace = add(new THREE.BoxGeometry(0.06, 1.8, 0.06), pipe, sx * 6.25, 1.6, 0);
          brace.rotation.x = 0.5;
          add(new THREE.BoxGeometry(0.5, 0.9, 0.05), mat(0xf2c230, { emissive: 0x2a2000 }), sx * 6.25, 2.2, -d / 2 - 0.08);
        }
        // Warning stripes on the low pipe make the clearance readable.
        for (let i = -6; i < 6; i += 1) add(new THREE.BoxGeometry(0.5, 0.2, 0.27), mat(0xf2c230, { emissive: 0x2a2000 }), i + 0.5, h + 0.09, 0);
      }
      if (isGate) {
        // Decorative iron arch above the bar; the bar is the clearance.
        const iron = mat(0x23733a, { rough: 0.5, metal: 0.4 });
        for (let i = 0; i < 7; i++) add(baseBox(0.05, 1.1, 0.05), iron, -w / 2 + 0.2 + i * ((w - 0.4) / 6), h + 0.18, 0);
        add(new THREE.BoxGeometry(w + 0.2, 0.12, 0.12), iron, 0, h + 1.3, 0);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.45), signMaterial('COURTYARD', '#23733a'));
        sign.position.set(0, h + 0.75, 0.08);
        g.add(sign);
      }
      break;
    }
    case 'awning': {
      const n = 8;
      for (let i = 0; i < n; i++) {
        const stripe = add(new THREE.BoxGeometry(w / n, 0.06, d + 0.4), mat(i % 2 ? 0xf3e6c8 : 0xc0702f), -w / 2 + (w / n) * (i + 0.5), h + 0.45, 0);
        stripe.rotation.x = 0;
        add(new THREE.BoxGeometry(w / n, 0.42, 0.04), mat(i % 2 ? 0xf3e6c8 : 0xc0702f), -w / 2 + (w / n) * (i + 0.5), h + 0.21, (d + 0.4) / 2);
      }
      for (const z of [-d / 2, d / 2]) add(new THREE.BoxGeometry(0.04, 0.04, 0.04), mat(PALETTE.metal), w / 2, h + 0.45, z);
      // Rods back to the shop wall.
      const rod = add(new THREE.CylinderGeometry(0.025, 0.025, w + 2.5, 6), mat(PALETTE.metal), -0.6, h + 1.3, 0);
      rod.rotation.z = Math.PI / 2 - 0.4;
      break;
    }
    case 'branch': {
      const bark = mat(PALETTE.trunk);
      const reach = w + 1.0;
      const branch = add(new THREE.CylinderGeometry(0.1, 0.16, reach, 7), bark, w / 2 - reach / 2 + 0.6, h + 0.12, 0);
      branch.rotation.z = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.28, 0.34, 4.5, 8), bark, w / 2 + 0.9, 2.25, 0);
      const leaves = mat(PALETTE.foliage);
      for (let i = 0; i < 5; i++) {
        const r = 0.5 + rand() * 0.3;
        add(new THREE.IcosahedronGeometry(r, 0), leaves, -w / 2 + 0.4 + i * (w / 4.5), h + 0.35 + r * 0.6, (rand() - 0.5) * 0.6);
      }
      add(new THREE.IcosahedronGeometry(1.8, 1), leaves, w / 2 + 0.9, 4.8, 0);
      break;
    }
    case 'planter': {
      add(baseBox(w, 0.7, d), mat(0x9b958a), 0, 0, 0);
      add(baseBox(w - 0.16, 0.06, d - 0.16), mat(0x4a3a2a), 0, 0.7, 0);
      add(new THREE.IcosahedronGeometry(0.55, 1), mat(0x4f8a3a), 0, 0.85, 0);
      add(new THREE.IcosahedronGeometry(0.15, 0), mat(0xd94f6b), 0.3, 1.1, 0.2);
      break;
    }
    case 'bin': {
      add(baseBox(w, h - 0.1, d), mat(0x2f6e4a, { rough: 0.6 }), 0, 0, 0);
      add(baseBox(w + 0.06, 0.1, d + 0.06), mat(0x245a3c), 0, h - 0.1, 0);
      for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 8), mat(0x222222), (sx * w) / 2.6, 0.08, d / 2);
      break;
    }
    case 'bench': {
      const wood = mat(PALETTE.wood);
      add(baseBox(w, 0.08, d * 0.6), wood, 0, 0.45, 0.05);
      add(baseBox(w, 0.45, 0.08), wood, 0, 0.55, -d / 2 + 0.05);
      for (const sx of [-1, 1]) add(baseBox(0.08, 0.45, d * 0.6), mat(0x333333), (sx * w) / 2.3, 0, 0.05);
      add(baseBox(w, 0.04, 0.04), mat(0x333333), 0, h - 0.04, -d / 2 + 0.05);
      break;
    }
    case 'cafeTable': {
      add(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 14), mat(0xf0ebe0), 0, 0.75, 0);
      add(new THREE.CylinderGeometry(0.04, 0.04, 0.75, 6), mat(0x333333), 0, 0.37, 0);
      for (const a of [0, Math.PI]) {
        const cx = Math.sin(a) * 0.5;
        const cz = Math.cos(a) * 0.5;
        add(baseBox(0.38, 0.45, 0.38), mat(0x3c7d5a), cx, 0, cz);
        add(baseBox(0.38, 0.5, 0.05), mat(0x3c7d5a), cx, 0.45, cz + Math.sign(cz) * 0.17);
      }
      add(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 5), mat(0x777777), 0, 1.5, 0);
      add(new THREE.ConeGeometry(1.0, 0.45, 8), mat(0xe8e2d0), 0, 2.4, 0);
      break;
    }
    case 'stall': {
      const wood = mat(PALETTE.wood);
      add(baseBox(w, 0.9, d * 0.7), wood, 0, 0, 0);
      const colors = [0xd9534f, 0xf0ad4e, 0x5cb85c, 0xf7e27a];
      for (let i = 0; i < 6; i++) add(new THREE.IcosahedronGeometry(0.16, 0), mat(colors[i % 4]), -w / 2 + 0.3 + i * (w / 6), 1.0, (rand() - 0.5) * 0.6);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(baseBox(0.08, h, 0.08), wood, (sx * w) / 2 - sx * 0.05, 0, (sz * d) / 2 - sz * 0.05);
      const n = 6;
      for (let i = 0; i < n; i++) add(new THREE.BoxGeometry(w / n, 0.08, d + 0.3), mat(i % 2 ? 0xf2efe8 : 0x9a3b2f), -w / 2 + (w / n) * (i + 0.5), h, 0);
      break;
    }
    case 'car':
    case 'van': {
      const colors = [0x8a2f2f, 0x2f4f8a, 0xd8d4c8, 0x5b6b3a, 0x3a3a3a, 0xb8862f];
      const body = mat(colors[Math.floor(rand() * colors.length)], { rough: 0.35, metal: 0.3 });
      const glass = mat(0x2c3a46, { rough: 0.15, metal: 0.5 });
      const tyre = mat(0x1c1c1c);
      if (o.kind === 'car') {
        add(baseBox(w, 0.75, d), body, 0, 0.3, 0);
        add(baseBox(w - 0.2, 0.42, d * 0.5), glass, 0, 1.05, 0.15);
        add(baseBox(w - 0.3, 0.06, d * 0.48), body, 0, 1.45 - 0.06, 0.15);
      } else {
        add(baseBox(w, h - 0.35, d * 0.72), mat(0xe8e6df, { rough: 0.5 }), 0, 0.35, 0.65);
        add(baseBox(w, 1.3, d * 0.28), body, 0, 0.35, -d * 0.36);
        add(baseBox(w - 0.15, 0.5, 0.05), glass, 0, 1.05, -d / 2 - 0.01);
        const s = new THREE.Mesh(new THREE.PlaneGeometry(d * 0.6, 0.6), signMaterial('FRESH DELIVERY', '#2f6fb3'));
        s.position.set(w / 2 + 0.01, 1.3, 0.65);
        s.rotation.y = Math.PI / 2;
        g.add(s);
      }
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const t = add(new THREE.CylinderGeometry(0.33, 0.33, 0.25, 12), tyre, (sx * w) / 2 - sx * 0.1, 0.33, sz * (d / 2 - 0.75));
          t.rotation.z = Math.PI / 2;
        }
      add(new THREE.BoxGeometry(0.3, 0.1, 0.05), mat(0xfff2c0, { emissive: 0x403010 }), -w / 3, 0.7, -d / 2);
      add(new THREE.BoxGeometry(0.3, 0.1, 0.05), mat(0xfff2c0, { emissive: 0x403010 }), w / 3, 0.7, -d / 2);
      break;
    }
  }
  return g;
}
