import * as THREE from 'three';
import { makeRng } from '../core/rng';
import type { PlacedSegment, Route, RouteObstacle } from '../core/route';
import type { PropDef } from '../core/types';
import { Batch, baseBox, boxAlong, placeAt, routeMatrix, surfaceStrip } from './geom';
import { asphaltMaterial, cobbleMaterial, facadeMaterial, mat, PALETTE, pavingMaterial, signMaterial } from './materials';
import { buildObstacle } from './obstacleModels';

const ROAD = 3.6;
const WALK = 6.0;
const FRONT = 8.2;

const FACADE_COLORS = ['#e8d9b8', '#d9c09a', '#c9d3b8', '#e3c4b0', '#d7d0c4', '#e6dcc2', '#bfc9c9', '#dcb99a'];

let boneGeo: THREE.BufferGeometry | null = null;
function treatGeometry(): THREE.BufferGeometry {
  if (boneGeo) return boneGeo;
  const parts: THREE.BufferGeometry[] = [];
  const shaft = new THREE.CylinderGeometry(0.045, 0.045, 0.26, 6);
  shaft.rotateZ(Math.PI / 2);
  parts.push(shaft);
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const k = new THREE.SphereGeometry(0.06, 6, 4);
      k.translate(sx * 0.14, sy * 0.045, 0);
      parts.push(k);
    }
  const b = new Batch();
  const tmp = new THREE.Group();
  const m = new THREE.MeshBasicMaterial();
  for (const p of parts) b.add(p, m);
  b.build(tmp, false);
  boneGeo = (tmp.children[0] as THREE.Mesh).geometry;
  boneGeo.scale(1.5, 1.5, 1.5);
  return boneGeo;
}

interface Animated {
  update(time: number): void;
}

/** Everything drawn for one placed segment. */
export class SegmentView {
  readonly group = new THREE.Group();
  readonly treats = new Map<number, THREE.Mesh>();
  readonly obstacles = new Map<number, { obj: THREE.Group; o: RouteObstacle; knockT: number }>();
  private readonly animated: Animated[] = [];
  private readonly owned: THREE.BufferGeometry[] = [];

  constructor(
    readonly seg: PlacedSegment,
    private readonly route: Route,
  ) {
    const rand = makeRng(seg.index * 7919 + 13);
    const batch = new Batch();
    const s0 = seg.s0;
    const s1 = seg.s0 + seg.data.length;
    this.buildGround(batch, s0, s1);
    this.buildBuildings(batch, s0, s1, rand);
    this.buildStreetFurniture(batch, s0, s1, rand);
    for (const w of seg.walls) this.buildWall(batch, w);
    for (const p of seg.props) this.buildProp(batch, p, rand);
    batch.build(this.group);

    for (const o of seg.obstacles) {
      const obj = buildObstacle(o, rand);
      placeAt(obj, route, o.s, o.x);
      if ((o.kind === 'branch' && o.x < 0) || (o.kind === 'awning' && o.x > 0)) obj.scale.x = -1;
      this.group.add(obj);
      this.obstacles.set(o.id, { obj, o, knockT: -1 });
    }

    const tGeo = treatGeometry();
    const tMat = mat(PALETTE.treat, { emissive: 0x5a3a10, rough: 0.5, key: 'treat' });
    for (const t of seg.treats) {
      const m = new THREE.Mesh(tGeo, tMat);
      placeAt(m, route, t.s, t.x, t.y);
      m.castShadow = true;
      m.userData.baseY = t.y;
      m.userData.phase = t.s * 0.7;
      this.group.add(m);
      this.treats.set(t.id, m);
    }
  }

  // -------------------------------------------------------------------------

  private buildGround(b: Batch, s0: number, s1: number): void {
    const r = this.route;
    const asphalt = asphaltMaterial();
    const paving = pavingMaterial();
    const curb = mat(PALETTE.curb);
    const verge = mat(PALETTE.verge);
    const own = (g: THREE.BufferGeometry, m: THREE.Material) => {
      b.add(g, m);
      g.dispose();
    };
    own(surfaceStrip(r, s0, s1, -ROAD, ROAD, 0, 6), asphalt);
    for (const side of [-1, 1]) {
      const a = side < 0 ? -WALK - 0.2 : ROAD;
      const c = side < 0 ? -ROAD : WALK + 0.2;
      own(surfaceStrip(r, s0, s1, a, c, 0.06, 2), paving);
      const k0 = side < 0 ? -ROAD - 0.15 : ROAD;
      own(boxAlong(r, s0, s1, k0, k0 + 0.15, 0, 0.08), curb);
      const v0 = side < 0 ? -FRONT - 30 : WALK + 0.2;
      const v1 = side < 0 ? -WALK - 0.2 : FRONT + 30;
      own(surfaceStrip(r, s0, s1, v0, v1, 0.04, 3), verge);
    }
    // Centre dashes.
    const line = mat(PALETTE.laneLine);
    for (let s = s0 + 2; s < s1 - 3; s += 8) {
      if (this.route.wallsAt(s).some((w) => w.x0 < 0.2 && w.x1 > -0.2)) continue;
      own(surfaceStrip(r, s, s + 3, -0.08, 0.08, 0.012), line);
    }
  }

  private sideBlocked(side: 'left' | 'right', s: number): boolean {
    for (const p of this.seg.props) {
      if (p.type === 'noBuildings' && p.side === side && s >= p.s0 && s <= p.s1) return true;
    }
    return false;
  }

  private buildBuildings(b: Batch, s0: number, s1: number, rand: () => number): void {
    const curved = Math.abs(this.seg.data.turn) > 0.01;
    for (const side of ['left', 'right'] as const) {
      const sx = side === 'left' ? -1 : 1;
      let s = s0;
      while (s < s1) {
        const len = curved ? 9 + rand() * 4 : 14 + rand() * 7;
        const e = Math.min(s1, s + len);
        const mid = (s + e) / 2;
        if (!this.sideBlocked(side, mid) && e - s > 3) {
          const floors = 4 + Math.floor(rand() * 4);
          const height = floors * 3 + 1;
          const depth = 10;
          const width = e - s - (curved ? 0 : 0.6);
          const cols = Math.max(2, Math.round(width / 3.2));
          const color = FACADE_COLORS[Math.floor(rand() * FACADE_COLORS.length)];
          const m = routeMatrix(this.route, mid, sx * (FRONT + depth / 2));
          const geo = baseBox(depth, height - 3, width);
          geo.translate(0, 3, 0);
          b.add(geo, facadeMaterial(color, cols, floors - 1), m);
          // Shops/entrances on the ground floor.
          const gf = baseBox(depth + 0.1, 3, width);
          b.add(gf, mat(0x8b7f70), m);
          const roof = baseBox(depth + 0.4, 0.4, width + 0.3);
          roof.translate(0, height, 0);
          b.add(roof, mat(0x6e5d50), m);
          // Balconies sticking out toward the street.
          for (let f = 1; f < floors; f++) {
            for (let c = 0; c < cols; c++) {
              if (rand() < 0.45) continue;
              const bal = baseBox(0.9, 0.9, 2.2);
              bal.translate(-sx * (depth / 2 + 0.45), f * 3 + 0.1, -width / 2 + (c + 0.5) * (width / cols));
              b.add(bal, mat(rand() < 0.5 ? 0xd8d2c4 : 0xb9b1a3), m);
            }
          }
          // Ground-floor windows and a door.
          const win = baseBox(0.08, 1.6, 2.2);
          win.translate(-sx * (depth / 2 + 0.04), 0.9, -width / 4);
          b.add(win, mat(0x3c4c5a, { rough: 0.2, metal: 0.3 }), m);
          const door = baseBox(0.08, 2.2, 1.2);
          door.translate(-sx * (depth / 2 + 0.04), 0, width / 4);
          b.add(door, mat(0x5a3d2a), m);
          [geo, gf, roof, win, door].forEach((g) => g.dispose());
        }
        s = e;
      }
    }
  }

  private buildStreetFurniture(b: Batch, s0: number, s1: number, rand: () => number): void {
    const trunk = mat(PALETTE.trunk);
    const leaves = mat(PALETTE.foliage);
    const pole = mat(0x3d4247, { metal: 0.5, rough: 0.5 });
    const lamp = mat(0xfff0c0, { emissive: 0x7a6a40 });
    const treeSide = (side: 'left' | 'right') => this.seg.props.some((p) => p.type === 'trees' && p.side === side);
    for (const side of ['left', 'right'] as const) {
      const sx = side === 'left' ? -1 : 1;
      const park = treeSide(side);
      const step = park ? 7 : 16;
      for (let s = s0 + 4 + rand() * 4; s < s1 - 2; s += step + rand() * 4) {
        const rows = park ? [6.9, 9.5 + rand() * 2, 13 + rand() * 3] : [6.9];
        for (const x of rows) {
          if (!park && this.sideBlocked(side, s)) continue;
          const h = 2.4 + rand() * 1.2;
          const m = routeMatrix(this.route, s + (park ? rand() * 3 : 0), sx * x);
          const tr = baseBox(0.25, h, 0.25);
          b.add(tr, trunk, m);
          const crown = new THREE.IcosahedronGeometry(1.4 + rand() * 0.6, 0);
          crown.translate(0, h + 0.9, 0);
          b.add(crown, leaves, m);
          tr.dispose();
          crown.dispose();
        }
      }
      if (!park) {
        for (let s = s0 + 12; s < s1; s += 26) {
          const m = routeMatrix(this.route, s, sx * 6.5);
          const p = baseBox(0.12, 4.6, 0.12);
          const arm = baseBox(1.1, 0.08, 0.1);
          arm.translate(-sx * 0.5, 4.5, 0);
          const bulb = baseBox(0.35, 0.15, 0.25);
          bulb.translate(-sx * 1.0, 4.36, 0);
          b.add(p, pole, m);
          b.add(arm, pole, m);
          b.add(bulb, lamp, m);
          [p, arm, bulb].forEach((g) => g.dispose());
        }
      }
    }
  }

  private buildWall(b: Batch, w: PlacedSegment['walls'][number]): void {
    const r = this.route;
    const h = w.height ?? 2.2;
    switch (w.kind) {
      case 'courtyardWall': {
        const g = boxAlong(r, w.s0, w.s1, w.x0, w.x1, 0, h);
        b.add(g, mat(PALETTE.courtyardWall));
        const cap = boxAlong(r, w.s0, w.s1, w.x0 - 0.05, w.x1 + 0.05, h, h + 0.12);
        b.add(cap, mat(0xb4a283));
        g.dispose();
        cap.dispose();
        break;
      }
      case 'gatePost': {
        const g = boxAlong(r, w.s0, w.s1, w.x0, w.x1, 0, h);
        b.add(g, mat(0xcbb48c));
        const cap = boxAlong(r, w.s0 - 0.05, w.s1 + 0.05, w.x0 - 0.05, w.x1 + 0.05, h, h + 0.18);
        b.add(cap, mat(0x9e8a68));
        g.dispose();
        cap.dispose();
        break;
      }
      case 'kiosk': {
        const g = boxAlong(r, w.s0, w.s1, w.x0, w.x1, 0, h);
        b.add(g, mat(PALETTE.kiosk));
        const roof = boxAlong(r, w.s0 - 0.4, w.s1 + 0.4, w.x0 - 0.3, w.x1 + 0.3, h, h + 0.18);
        b.add(roof, mat(0xe8e2d0));
        const win = boxAlong(r, w.s0 + 1, w.s1 - 1, w.x0 - 0.02, w.x1 + 0.02, 1.1, 2.0);
        b.add(win, mat(0xbcd7e8, { rough: 0.2 }));
        // Newspaper rack facing the player.
        const rack = boxAlong(r, w.s0 - 0.25, w.s0, w.x0 + 0.3, w.x1 - 0.3, 0, 1.0);
        b.add(rack, mat(0xd94f3d));
        [g, roof, win, rack].forEach((x) => x.dispose());
        break;
      }
      case 'hedge': {
        const g = boxAlong(r, w.s0, w.s1, w.x0, w.x1, 0, h);
        b.add(g, mat(PALETTE.hedge));
        g.dispose();
        break;
      }
      case 'shopWall': {
        const g = boxAlong(r, w.s0, w.s1, w.x0, w.x1, 0, h);
        b.add(g, mat(0xa39a8a));
        const rail = boxAlong(r, w.s0, w.s1, w.x0 + 0.2, w.x1 - 0.2, h, h + 0.5);
        b.add(rail, mat(0x3c4c3c, { metal: 0.4 }));
        g.dispose();
        rail.dispose();
        break;
      }
    }
  }

  private buildProp(b: Batch, p: PropDef, rand: () => number): void {
    const r = this.route;
    switch (p.type) {
      case 'sign': {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), signMaterial(p.text, p.color ?? '#444'));
        this.owned.push(m.geometry);
        if (p.side === 'over') {
          placeAt(m, r, p.s - 0.05, p.x, 3.3);
          m.rotation.y += 0;
        } else {
          const sx = p.side === 'left' ? -1 : 1;
          placeAt(m, r, p.s, sx * (FRONT - 0.05), 3.6, sx * Math.PI / 2);
        }
        this.group.add(m);
        break;
      }
      case 'gate': {
        // Open (or closed) green gate leaves.
        const closed = this.route.wallsAt(p.s + 1).some((w) => w.x0 <= p.x0 && w.x1 >= p.x1);
        const leafW = (p.x1 - p.x0) / 2;
        const gm = mat(PALETTE.gateGreen, { rough: 0.5, metal: 0.4 });
        for (const side of [-1, 1]) {
          const hinge = side < 0 ? p.x0 : p.x1;
          const leaf = new THREE.Group();
          for (let i = 0; i < 6; i++) {
            const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.9, 0.04), gm);
            bar.position.set(-side * (0.1 + i * (leafW - 0.15) / 5), 0.95, 0);
            leaf.add(bar);
            this.owned.push(bar.geometry);
          }
          const top = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.08, 0.06), gm);
          top.position.set(-side * leafW / 2, 1.9, 0);
          const mid = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.06, 0.05), gm);
          mid.position.set(-side * leafW / 2, 0.5, 0);
          leaf.add(top, mid);
          this.owned.push(top.geometry, mid.geometry);
          placeAt(leaf, r, p.s + (closed ? 0.3 : 0.7), hinge, 0, closed ? 0 : -side * 1.45);
          leaf.traverse((c) => (c.castShadow = true));
          this.group.add(leaf);
        }
        break;
      }
      case 'archway': {
        const m = mat(0xcbb48c);
        for (const x of [p.x0, p.x1]) {
          const g = boxAlong(r, p.s - 0.3, p.s + 0.3, x - 0.3, x, 0, 3.4);
          b.add(g, m);
          g.dispose();
        }
        const top = boxAlong(r, p.s - 0.3, p.s + 0.3, p.x0 - 0.3, p.x1, 3.0, 3.6);
        b.add(top, m);
        top.dispose();
        break;
      }
      case 'finishArch': {
        const m = mat(0x9a3b2f);
        for (const x of [-6.6, 6.6]) {
          const g = boxAlong(r, p.s - 0.3, p.s + 0.3, x - 0.3, x + 0.3, 0, 4.8);
          b.add(g, m);
          g.dispose();
        }
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.4), signMaterial(p.text, '#9a3b2f'));
        this.owned.push(banner.geometry);
        placeAt(banner, r, p.s, 0, 4.2);
        this.group.add(banner);
        const lineG = surfaceStrip(r, p.s - 0.25, p.s + 0.25, -6, 6, 0.075);
        b.add(lineG, mat(0xf2efe8));
        lineG.dispose();
        break;
      }
      case 'courtyard': {
        const g = surfaceStrip(r, p.s0, p.s1, p.x0, p.x1 + 2.2, 0.08, 2);
        b.add(g, cobbleMaterial());
        g.dispose();
        // Low two-storey houses at the back of the courtyard.
        const sx = p.x0 > 0 ? 1 : -1;
        const inner = sx > 0 ? p.x1 : -p.x0;
        for (let s = p.s0 + 2; s < p.s1 - 4; s += 14) {
          const m = routeMatrix(r, s + 6, sx * (inner + 2.2 + 4));
          const hs = baseBox(8, 6.5, 12);
          b.add(hs, facadeMaterial(FACADE_COLORS[Math.floor(rand() * FACADE_COLORS.length)], 3, 2), m);
          const roof = new THREE.ConeGeometry(7.5, 2.4, 4);
          roof.rotateY(Math.PI / 4);
          roof.scale(0.75, 1, 1.1);
          roof.translate(0, 7.7, 0);
          b.add(roof, mat(0xa4553a), m);
          hs.dispose();
          roof.dispose();
        }
        // Potted plants and a laundry line overhead (well above head height).
        for (let s = p.s0 + 6; s < p.s1 - 4; s += 9) {
          const m = routeMatrix(r, s, sx * (inner + 0.8));
          const pot = baseBox(0.5, 0.5, 0.5);
          const plant = new THREE.IcosahedronGeometry(0.4, 0);
          plant.translate(0, 0.8, 0);
          b.add(pot, mat(0xb0623a), m);
          b.add(plant, mat(0x5d9a3a), m);
          pot.dispose();
          plant.dispose();
        }
        const lineG = boxAlong(r, p.s0 + 10, p.s0 + 10.05, p.x0, p.x1 + 2.2, 3.4, 3.43);
        b.add(lineG, mat(0xdddddd));
        lineG.dispose();
        for (let i = 0; i < 4; i++) {
          const cloth = boxAlong(r, p.s0 + 9.9, p.s0 + 10.1, p.x0 + 0.6 + i * 1.2, p.x0 + 1.4 + i * 1.2, 2.75, 3.4);
          b.add(cloth, mat([0xe86a5a, 0xf2efe8, 0x5a8ae8, 0xf2d05a][i]));
          cloth.dispose();
        }
        break;
      }
      case 'lane': {
        const surf = p.surface === 'cobble' ? cobbleMaterial() : mat(p.surface === 'path' ? PALETTE.path : PALETTE.verge);
        const g = surfaceStrip(r, p.s0, p.s1, p.x0, p.x1, 0.08, 2);
        b.add(g, surf);
        g.dispose();
        break;
      }
      case 'storefront': {
        const sx = p.side === 'left' ? -1 : 1;
        const mid = (p.s0 + p.s1) / 2;
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(8, p.s1 - p.s0 - 2), 1.1), signMaterial(p.text, p.color));
        this.owned.push(sign.geometry);
        placeAt(sign, r, mid, sx * (FRONT - 0.12), 3.5, sx * Math.PI / 2);
        this.group.add(sign);
        const win = boxAlong(r, p.s0 + 1, p.s1 - 1, sx > 0 ? FRONT - 0.1 : -FRONT, sx > 0 ? FRONT : -FRONT + 0.1, 0.4, 2.6);
        b.add(win, mat(0xf3d9a4, { emissive: 0x3a2a10, rough: 0.3 }));
        win.dispose();
        break;
      }
      case 'marketStalls': {
        for (let s = p.s0; s < p.s1; s += 6) {
          for (const sx of [-1, 1]) {
            const m = routeMatrix(r, s, sx * 7.4);
            const table = baseBox(1.2, 0.9, 2.4);
            const roof = baseBox(1.6, 0.1, 2.8);
            roof.translate(0, 2.3, 0);
            b.add(table, mat(PALETTE.wood), m);
            b.add(roof, mat(rand() < 0.5 ? 0x9a3b2f : 0x3c7d5a), m);
            table.dispose();
            roof.dispose();
          }
        }
        break;
      }
      case 'scentPuff': {
        // Warm wisps drifting from the bakery door: the scent cue, readable without sound.
        const puffMat = new THREE.MeshBasicMaterial({ color: 0xfff1d6, transparent: true, opacity: 0.55, depthWrite: false });
        const puffs: THREE.Mesh[] = [];
        const geo = new THREE.IcosahedronGeometry(0.22, 1);
        this.owned.push(geo);
        for (let i = 0; i < 8; i++) {
          const m = new THREE.Mesh(geo, puffMat);
          this.group.add(m);
          puffs.push(m);
        }
        const route = this.route;
        this.animated.push({
          update(time) {
            puffs.forEach((m, i) => {
              const t = (time * 0.35 + i / puffs.length) % 1;
              const w = route.toWorld(p.s + Math.sin(i * 1.7 + time) * 0.6 + t * 2, p.x + t * (p.x < 0 ? 2.2 : -2.2), 0.4 + t * 2.0);
              m.position.set(w.x, w.y, w.z);
              m.scale.setScalar(0.6 + t * 1.6);
              (m.material as THREE.MeshBasicMaterial).opacity = 0.5;
            });
            puffMat.opacity = 0.45;
          },
        });
        break;
      }
      case 'trees':
      case 'noBuildings':
        break;
    }
  }

  update(time: number, dt: number): void {
    for (const a of this.animated) a.update(time);
    for (const t of this.treats.values()) {
      if (!t.visible) continue;
      t.rotation.y += dt * 2.2;
      t.position.y = t.userData.baseY + Math.sin(time * 3 + t.userData.phase) * 0.06;
    }
    for (const ob of this.obstacles.values()) {
      if (ob.knockT < 0) continue;
      ob.knockT += dt;
      const k = Math.min(1, ob.knockT / 0.35);
      const cls = ob.o.spec.cls;
      if (cls === 'low') ob.obj.children.forEach((c, i) => (c.rotation.x = -k * (0.6 + (i % 3) * 0.2)));
      else ob.obj.rotation.z = Math.sin(ob.knockT * 30) * 0.03 * (1 - k);
    }
  }

  knock(obstacleId: number): void {
    const ob = this.obstacles.get(obstacleId);
    if (ob && ob.knockT < 0) ob.knockT = 0;
  }

  dispose(): void {
    this.group.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh && m.geometry !== boneGeo && m.matrixAutoUpdate === false) m.geometry.dispose();
    });
    for (const g of this.owned) g.dispose();
    for (const ob of this.obstacles.values())
      ob.obj.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
    this.group.removeFromParent();
  }
}

/** Streams segment views in and out around the walker. */
export class WorldView {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, SegmentView>();
  private route: Route | null = null;

  setRoute(route: Route): void {
    this.clear();
    this.route = route;
  }

  clear(): void {
    for (const v of this.views.values()) v.dispose();
    this.views.clear();
  }

  update(s: number, time: number, dt: number): void {
    const route = this.route;
    if (!route) return;
    const keepFrom = s - 40;
    const keepTo = s + 230;
    for (const seg of route.segments) {
      const inRange = seg.s0 + seg.data.length >= keepFrom && seg.s0 <= keepTo;
      const v = this.views.get(seg.index);
      if (inRange && !v) {
        const nv = new SegmentView(seg, route);
        this.views.set(seg.index, nv);
        this.group.add(nv.group);
      } else if (!inRange && v) {
        v.dispose();
        this.views.delete(seg.index);
      }
    }
    for (const v of this.views.values()) v.update(time, dt);
  }

  hideTreat(id: number): void {
    for (const v of this.views.values()) {
      const t = v.treats.get(id);
      if (t) {
        t.visible = false;
        return;
      }
    }
  }

  knock(id: number): void {
    for (const v of this.views.values()) v.knock(id);
  }

  /** Re-hide treats already collected (after a view is rebuilt). */
  syncCollected(collected: Set<number>): void {
    for (const v of this.views.values()) for (const [id, t] of v.treats) if (collected.has(id)) t.visible = false;
  }
}
