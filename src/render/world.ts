import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import { makeRng } from '../core/rng';
import type { PlacedSegment, Route, RouteObstacle } from '../core/route';
import type { PropDef } from '../core/types';
import { Batch, baseBox, boxAlong, placeAt, routeMatrix, surfaceStrip } from './geom';
import { asphaltMaterial, cobbleMaterial, facadeMaterial, grassMaterial, grassTuftGeometry, grassTuftMaterial, mat, PALETTE, pavingMaterial, signMaterial } from './materials';
import { buildObstacle } from './obstacleModels';

const ST = TUNING.street;
const LANES = ST.parkingInner; // 3: lanes are -3..3
const CURB = ST.curb; // 5
const FRONT = ST.buildingLine; // 8.5
const KERB = ST.curbHeight;

/** Visual ground height: sidewalks sit on a raised kerb. Gameplay ignores it. */
export function groundY(x: number): number {
  const a = Math.abs(x);
  if (a >= CURB) return KERB;
  if (a <= CURB - 0.25) return 0;
  return ((a - (CURB - 0.25)) / 0.25) * KERB;
}

const SHOP_SIGNS: [string, string][] = [
  ['PHARMACY', '#2f8a5a'],
  ['FLOWERS', '#b0476a'],
  ['BARBER', '#2f4f8a'],
  ['MINI MARKET', '#9a3b2f'],
  ['BOOKS', '#6b4a8a'],
  ['TAILOR', '#5a6b3a'],
  ['PHONE REPAIR', '#3a6b8a'],
  ['DELI', '#8a5a2b'],
];

const FACADE_COLORS = ['#e8d9b8', '#d9c09a', '#c9d3b8', '#e3c4b0', '#d7d0c4', '#e6dcc2', '#bfc9c9', '#dcb99a'];

let boneGeo: THREE.BufferGeometry | null = null;
let flyerMat: THREE.MeshStandardMaterial | null = null;

/** A folded shop flyer: the pickup you post around the neighborhood. */
function treatGeometry(): THREE.BufferGeometry {
  if (boneGeo) return boneGeo;
  const g = new THREE.PlaneGeometry(0.34, 0.46);
  boneGeo = g;
  return boneGeo;
}

function flyerMaterial(): THREE.MeshStandardMaterial {
  if (flyerMat) return flyerMat;
  const c = document.createElement('canvas');
  c.width = 68;
  c.height = 92;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff4c4';
  g.fillRect(0, 0, 68, 92);
  g.fillStyle = '#2f9a4a';
  g.fillRect(0, 0, 68, 22);
  g.fillStyle = '#fdf8ec';
  g.font = 'bold 12px sans-serif';
  g.textAlign = 'center';
  g.fillText('PET SHOP', 34, 15);
  g.fillStyle = '#c0702f';
  g.beginPath();
  g.arc(34, 50, 13, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#4a4d52';
  for (let y = 70; y < 88; y += 5) g.fillRect(10, y, 48, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  flyerMat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, emissive: 0x3a3010, roughness: 0.7 });
  return flyerMat;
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
  readonly fadeables: THREE.Mesh[] = [];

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
      placeAt(obj, route, o.s, o.x, groundY(o.x));
      if ((o.kind === 'branch' && o.x < 0) || (o.kind === 'awning' && o.x > 0) || (o.kind === 'lamp' && o.x < 0)) obj.scale.x = -1;
      this.group.add(obj);
      this.obstacles.set(o.id, { obj, o, knockT: -1 });
      // Crowns and lamp heads fade when the camera passes close, so they never hide the walker.
      obj.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh || m.name !== 'crown') return;
        const own = (m.material as THREE.MeshStandardMaterial).clone();
        own.transparent = true;
        m.material = own;
        this.fadeables.push(m);
      });
    }

    const tGeo = treatGeometry();
    const tMat = flyerMaterial();
    for (const t of seg.treats) {
      const m = new THREE.Mesh(tGeo, tMat);
      const ty = t.y + groundY(t.x);
      placeAt(m, route, t.s, t.x, ty);
      m.castShadow = true;
      m.userData.baseY = ty;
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
    const curbMat = mat(0xa29d93);
    const line = mat(PALETTE.laneLine, { rough: 0.6 });
    const own = (g: THREE.BufferGeometry, m: THREE.Material) => {
      b.add(g, m);
      g.dispose();
    };
    // Road and parking strips.
    own(surfaceStrip(r, s0, s1, -CURB, CURB, 0, 6), asphalt);
    // Solid edge lines between the lanes and the parking strips; dashed centre line.
    for (const x of [-LANES, LANES]) own(surfaceStrip(r, s0, s1, x - 0.07, x + 0.07, 0.012), line);
    for (let s = s0 + 1; s < s1 - 3; s += 7) {
      if (this.crosswalkNear(s, 3)) continue;
      own(surfaceStrip(r, s, s + 3, -0.07, 0.07, 0.012), line);
    }
    // Parking bay ticks.
    for (let s = s0 + 2.5; s < s1 - 0.5; s += 5.5) {
      if (this.crosswalkNear(s, 5)) continue;
      for (const sx of [-1, 1]) own(surfaceStrip(r, s, s + 0.1, sx > 0 ? LANES : -CURB + 0.2, sx > 0 ? CURB - 0.2 : -LANES, 0.012), line);
    }
    for (const side of [-1, 1]) {
      // Kerb stones and the raised sidewalk.
      const k0 = side > 0 ? CURB - 0.18 : -CURB;
      own(boxAlong(r, s0, s1, k0, k0 + 0.18, 0, KERB + 0.01, 1), curbMat);
      own(surfaceStrip(r, s0, s1, side > 0 ? CURB : -FRONT - 0.3, side > 0 ? FRONT + 0.3 : -CURB, KERB, 2), paving);
      // Ground behind the building line (courtyards and parks draw over this).
      own(surfaceStrip(r, s0, s1, side > 0 ? FRONT + 0.3 : -FRONT - 30, side > 0 ? FRONT + 30 : -FRONT - 0.3, KERB - 0.01, 3), grassMaterial(0.3, 2));
    }
  }

  private crosswalkNear(s: number, margin: number): boolean {
    return this.seg.props.some((p) => p.type === 'crosswalk' && Math.abs(p.s - s) < margin);
  }

  private sideBlocked(side: 'left' | 'right', s: number): boolean {
    const local = s - this.seg.s0;
    if (this.seg.data.openings.some((o) => o.side === side && local >= o.s0 - 1 && local <= o.s1 + 1)) return true;
    for (const p of this.seg.props) {
      if (p.type === 'noBuildings' && p.side === side && s >= p.s0 && s <= p.s1) return true;
    }
    return false;
  }

  private buildBuildings(b: Batch, s0: number, s1: number, rand: () => number): void {
    const curved = Math.abs(this.seg.data.turn) > 0.01;
    const shopFront = (side: 'left' | 'right', s: number) =>
      this.seg.props.some((p) => p.type === 'storefront' && p.side === side && s >= p.s0 - 2 && s <= p.s1 + 2);
    for (const side of ['left', 'right'] as const) {
      const sx = side === 'left' ? -1 : 1;
      let s = s0;
      while (s < s1) {
        let len = curved ? 9 + rand() * 4 : 14 + rand() * 7;
        // Never let a building straddle the start of an opening.
        for (const o of this.seg.data.openings) {
          if (o.side !== side) continue;
          const g0 = o.s0 + this.seg.s0 - 1;
          if (s < g0 && s + len > g0) len = g0 - s;
        }
        const e = Math.min(s1, s + Math.max(len, 1));
        const mid = (s + e) / 2;
        if (!this.sideBlocked(side, mid) && !this.sideBlocked(side, s + 0.5) && !this.sideBlocked(side, e - 0.5) && e - s > 2.5) {
          const floors = 4 + Math.floor(rand() * 4);
          const height = floors * 3 + 1;
          const depth = 10;
          const width = e - s - (curved ? 0 : 0.3);
          const cols = Math.max(1, Math.round(width / 3.2));
          const color = FACADE_COLORS[Math.floor(rand() * FACADE_COLORS.length)];
          const m = routeMatrix(this.route, mid, sx * (FRONT + depth / 2));
          const geo = baseBox(depth, height - 3, width);
          geo.translate(0, 3 + KERB, 0);
          b.add(geo, facadeMaterial(color, cols, floors - 1), m);
          const gf = baseBox(depth + 0.1, 3, width);
          gf.translate(0, KERB, 0);
          b.add(gf, mat(0x8b7f70), m);
          const plinth = baseBox(depth + 0.16, 0.5, width);
          plinth.translate(0, KERB, 0);
          b.add(plinth, mat(0x6f655a), m);
          const cornice = baseBox(depth + 0.3, 0.25, width);
          cornice.translate(0, 3 + KERB, 0);
          b.add(cornice, mat(0xcfc6b5), m);
          const roof = baseBox(depth + 0.4, 0.4, width + 0.3);
          roof.translate(0, height + KERB, 0);
          b.add(roof, mat(0x6e5d50), m);
          for (let f = 1; f < floors; f++) {
            for (let c = 0; c < cols; c++) {
              if (rand() < 0.45) continue;
              const bal = baseBox(0.9, 0.9, 2.2);
              bal.translate(-sx * (depth / 2 + 0.45), f * 3 + 0.1 + KERB, -width / 2 + (c + 0.5) * (width / cols));
              b.add(bal, mat(rand() < 0.5 ? 0xd8d2c4 : 0xb9b1a3), m);
            }
          }
          const isShop = !shopFront(side, mid) && rand() < 0.5 && width > 6;
          const win = baseBox(0.08, isShop ? 2.0 : 1.5, isShop ? width * 0.55 : 2.2);
          win.translate(-sx * (depth / 2 + 0.04), isShop ? 0.6 + KERB : 0.9 + KERB, -width / 4 + (isShop ? width * 0.1 : 0));
          b.add(win, isShop ? mat(0xe8dcc0, { emissive: 0x2a2010, rough: 0.25 }) : mat(0x3c4c5a, { rough: 0.2, metal: 0.3 }), m);
          const door = baseBox(0.08, 2.2, 1.2);
          door.translate(-sx * (depth / 2 + 0.04), KERB, width / 2 - 1.2);
          b.add(door, mat(0x5a3d2a), m);
          [geo, gf, plinth, cornice, roof, win, door].forEach((g) => g.dispose());
          if (isShop) {
            const [text, colr] = SHOP_SIGNS[Math.floor(rand() * SHOP_SIGNS.length)];
            const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(5, width * 0.6), 0.6), signMaterial(text, colr));
            this.owned.push(sign.geometry);
            placeAt(sign, this.route, mid - width * 0.05, sx * (FRONT - 0.06), 2.9 + KERB, (sx * Math.PI) / 2);
            this.group.add(sign);
          }
        }
        s = e;
      }
    }
  }

  private buildStreetFurniture(b: Batch, s0: number, s1: number, rand: () => number): void {
    // Park trees stand behind the walkable park path, in long uneven grass.
    const trunk = mat(PALETTE.trunk);
    const leaves = mat(PALETTE.foliage);
    for (const p of this.seg.props) {
      if (p.type !== 'trees') continue;
      const sx = p.side === 'left' ? -1 : 1;
      const n = Math.round((Math.min(s1, p.s1) - Math.max(s0, p.s0)) * 6);
      if (n > 0) {
        const tufts = new THREE.InstancedMesh(grassTuftGeometry(), grassTuftMaterial(), n);
        const m4 = new THREE.Matrix4();
        const col = new THREE.Color();
        for (let i = 0; i < n; i++) {
          const ts = Math.max(s0, p.s0) + rand() * (Math.min(s1, p.s1) - Math.max(s0, p.s0));
          const tx = sx * (9.1 + rand() * 12);
          const w = this.route.toWorld(ts, tx, KERB);
          const sc = 0.8 + rand() * 1.4;
          m4.compose(new THREE.Vector3(w.x, KERB, w.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * 6, 0)), new THREE.Vector3(sc, sc * (0.8 + rand() * 0.8), sc));
          tufts.setMatrixAt(i, m4);
          tufts.setColorAt(i, col.setHex(rand() < 0.6 ? 0x5a8a36 : 0x8a9a4a));
        }
        tufts.receiveShadow = true;
        this.group.add(tufts);
      }
      for (let s = Math.max(s0, p.s0) + rand() * 3; s < Math.min(s1, p.s1); s += 5 + rand() * 3) {
        for (const x of [13 + rand() * 1.5, 16 + rand() * 4]) {
          const h = 2.6 + rand() * 1.4;
          const m = routeMatrix(this.route, s + rand() * 2, sx * x);
          const tr = baseBox(0.3, h, 0.3);
          tr.translate(0, KERB, 0);
          const crown = new THREE.IcosahedronGeometry(1.6 + rand() * 0.8, 1);
          crown.translate(0, h + 1.0 + KERB, 0);
          b.add(tr, trunk, m);
          b.add(crown, leaves, m);
          tr.dispose();
          crown.dispose();
        }
      }
    }
  }

  private buildWall(b: Batch, w: PlacedSegment['walls'][number]): void {
    const r = this.route;
    const y0 = groundY((w.x0 + w.x1) / 2);
    const h = (w.height ?? 2.2) + y0;
    switch (w.kind) {
      case 'courtyardWall': {
        const g = boxAlong(r, w.s0, w.s1, w.x0, w.x1, y0, h);
        b.add(g, mat(PALETTE.courtyardWall));
        const cap = boxAlong(r, w.s0, w.s1, w.x0 - 0.05, w.x1 + 0.05, h, h + 0.12);
        b.add(cap, mat(0xb4a283));
        g.dispose();
        cap.dispose();
        break;
      }
      case 'gatePost': {
        const g = boxAlong(r, w.s0, w.s1, w.x0, w.x1, y0, h);
        b.add(g, mat(0xcbb48c));
        const cap = boxAlong(r, w.s0 - 0.05, w.s1 + 0.05, w.x0 - 0.05, w.x1 + 0.05, h, h + 0.18);
        b.add(cap, mat(0x9e8a68));
        g.dispose();
        cap.dispose();
        break;
      }
      case 'kiosk': {
        const g = boxAlong(r, w.s0, w.s1, w.x0, w.x1, y0, h);
        b.add(g, mat(PALETTE.kiosk));
        const roof = boxAlong(r, w.s0 - 0.4, w.s1 + 0.4, w.x0 - 0.3, w.x1 + 0.3, h, h + 0.18);
        b.add(roof, mat(0xe8e2d0));
        const win = boxAlong(r, w.s0 + 1, w.s1 - 1, w.x0 - 0.02, w.x1 + 0.02, y0 + 1.1, y0 + 2.0);
        b.add(win, mat(0xbcd7e8, { rough: 0.2 }));
        // Newspaper rack facing the player.
        const rack = boxAlong(r, w.s0 - 0.25, w.s0, w.x0 + 0.3, w.x1 - 0.3, y0, y0 + 1.0);
        b.add(rack, mat(0xd94f3d));
        [g, roof, win, rack].forEach((x) => x.dispose());
        break;
      }
      case 'hedge': {
        const g = boxAlong(r, w.s0, w.s1, w.x0, w.x1, y0, h);
        b.add(g, mat(PALETTE.hedge));
        g.dispose();
        break;
      }
      case 'shopWall': {
        const g = boxAlong(r, w.s0, w.s1, w.x0, w.x1, y0, h);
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
          placeAt(m, r, p.s - 0.05, p.x, 3.3 + groundY(p.x));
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
          placeAt(leaf, r, p.s + (closed ? 0.3 : 0.7), hinge, KERB, closed ? 0 : -side * 1.45);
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
        for (const x of [-8.3, 8.3]) {
          const g = boxAlong(r, p.s - 0.3, p.s + 0.3, x - 0.3, x + 0.3, KERB, 5.2);
          b.add(g, m);
          g.dispose();
        }
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.5), signMaterial(p.text, '#9a3b2f'));
        this.owned.push(banner.geometry);
        placeAt(banner, r, p.s, 0, 4.5);
        this.group.add(banner);
        for (const [a, c, y] of [[-CURB, CURB, 0.015], [CURB, FRONT, KERB + 0.01], [-FRONT, -CURB, KERB + 0.01]] as const) {
          const lineG = surfaceStrip(r, p.s - 0.25, p.s + 0.25, a, c, y);
          b.add(lineG, mat(0xf2efe8));
          lineG.dispose();
        }
        break;
      }
      case 'courtyard': {
        const g = surfaceStrip(r, p.s0, p.s1, p.x0 > 0 ? p.x0 : p.x0 - 2.2, p.x0 > 0 ? p.x1 + 2.2 : p.x1, KERB + 0.01, 2);
        b.add(g, cobbleMaterial());
        g.dispose();
        // Low two-storey houses at the back of the courtyard.
        const sx = p.x0 > 0 ? 1 : -1;
        const inner = sx > 0 ? p.x1 : -p.x0;
        for (let s = p.s0 + 2; s < p.s1 - 4; s += 14) {
          const m = routeMatrix(r, s + 6, sx * (inner + 4.2));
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
        const surf = p.surface === 'cobble' ? cobbleMaterial() : p.surface === 'grass' ? grassMaterial(0.2, 3) : mat(PALETTE.path);
        const g = surfaceStrip(r, p.s0, p.s1, p.x0, p.x1, KERB + 0.01, 2);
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
        const win = boxAlong(r, p.s0 + 1, p.s1 - 1, sx > 0 ? FRONT - 0.1 : -FRONT, sx > 0 ? FRONT : -FRONT + 0.1, KERB + 0.4, KERB + 2.6);
        b.add(win, mat(0xf3d9a4, { emissive: 0x3a2a10, rough: 0.3 }));
        win.dispose();
        break;
      }
      case 'marketStalls': {
        for (let s = p.s0; s < p.s1; s += 6) {
          for (const sx of [-1, 1]) {
            const m = routeMatrix(r, s, sx * 7.4);
            m.multiply(new THREE.Matrix4().makeTranslation(0, KERB, 0));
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
      case 'crosswalk': {
        const white = mat(0xf2efe8, { rough: 0.6 });
        for (let x = -CURB + 0.4; x < CURB - 0.3; x += 1.0) {
          const g = surfaceStrip(r, p.s - 2, p.s + 2, x, x + 0.55, 0.014);
          b.add(g, white);
          g.dispose();
        }
        // Low kerb ramps: lighter paving on both sidewalks.
        for (const sx of [-1, 1]) {
          const g = surfaceStrip(r, p.s - 2, p.s + 2, sx > 0 ? CURB : -CURB - 1.2, sx > 0 ? CURB + 1.2 : -CURB, KERB + 0.012);
          b.add(g, mat(0xd8cfbd));
          g.dispose();
        }
        // Zebra crossing sign posts at the kerb.
        for (const sx of [-1, 1]) {
          const post = new THREE.Group();
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), mat(0x8a8f94, { metal: 0.5 }));
          pole.position.y = 1.3;
          const plate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.04), mat(0x2f6fb3, { emissive: 0x0a1a30 }));
          plate.position.y = 2.6;
          const tri = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.32, 0.05), mat(0xf2efe8));
          tri.position.y = 2.6;
          post.add(pole, plate, tri);
          this.owned.push(pole.geometry, plate.geometry, tri.geometry);
          placeAt(post, r, p.s - 2.4, sx * (CURB + 0.25), KERB);
          post.traverse((c) => (c.castShadow = true));
          this.group.add(post);
        }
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
    for (const m of this.fadeables) (m.material as THREE.Material).dispose();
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

  /** Fade tree crowns and lamp heads near the camera. */
  fadeNear(cam: THREE.Vector3): void {
    const p = new THREE.Vector3();
    for (const v of this.views.values())
      for (const m of v.fadeables) {
        m.getWorldPosition(p);
        const d = Math.hypot(p.x - cam.x, p.z - cam.z) - Math.max(0, p.y - cam.y) * 0.3;
        const mat = m.material as THREE.MeshStandardMaterial;
        const o = Math.max(0.12, Math.min(1, (d - 2.5) / 4));
        mat.opacity = o;
        mat.depthWrite = o > 0.95;
      }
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
