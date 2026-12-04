import * as THREE from 'three';
import { ITEM_IDS, ITEMS, YARD, type ItemId, type YardItemKind } from '../content/business';
import type { DogId } from '../content/dogs';
import { footprint, placementValid, yardWidth, type BusinessState, type Phase } from '../core/business';
import { makeRng } from '../core/rng';
import { DogModel, PEDESTRIAN_LOOKS, WalkerModel, WALKER_LOOK } from './characters';
import { baseBox } from './geom';
import { facadeMaterial, mat, PALETTE, pavingMaterial, signMaterial } from './materials';

/** World layout of the home base: the shop on the left, the yard to its right. */
const SHOP = { x0: -11, x1: -2, z0: -4.5, z1: 2.5, h: 3.6 };
const YARD_X0 = -1.2; // left fence of the yard
const YARD_Z = 0; // yard centre (z)

export function yardCenterX(b: BusinessState): number {
  return YARD_X0 + yardWidth(b) / 2;
}

interface DogAgent {
  id: string;
  dog: DogId;
  model: DogModel;
  x: number;
  z: number;
  heading: number;
  speed: number;
  phase: number;
  /** What it is doing: walking to a target, or an action with a timer. */
  mode: 'walk' | 'drink' | 'sit' | 'tunnel' | 'sleep';
  tx: number;
  tz: number;
  timer: number;
  path: { x: number; z: number }[];
}

const PHASE_LIGHT: Record<Phase, { sky: number; sun: number; sunI: number; hemi: number; sunPos: [number, number, number]; windows: number }> = {
  morning: { sky: 0xcfdde6, sun: 0xffd9b0, sunI: 2.0, hemi: 1.1, sunPos: [-20, 14, 16], windows: 0x2a2010 },
  day: { sky: 0xbcd3e0, sun: 0xfff0d8, sunI: 2.5, hemi: 1.3, sunPos: [6, 30, 14], windows: 0x2a2010 },
  afternoon: { sky: 0xe6c9a0, sun: 0xffb070, sunI: 2.1, hemi: 1.0, sunPos: [22, 12, 10], windows: 0x3a2a10 },
  evening: { sky: 0x34405e, sun: 0x8fa0d8, sunI: 0.5, hemi: 0.45, sunPos: [16, 18, -10], windows: 0xffc060 },
};

/**
 * The home base: the old pet shop (glass front, counter, shelves showing
 * real stock), the customer at the counter, and the daycare yard where dogs
 * use the bowl, the tunnel and the doghouse. Also handles mouse placement.
 */
export class HomeView {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2.4);
  private readonly hemi = new THREE.HemisphereLight(0xdbe8f2, 0x6b5a45, 1.2);
  private readonly shelves = new THREE.Group();
  private readonly yardGroup = new THREE.Group();
  private readonly itemsGroup = new THREE.Group();
  private readonly windowsMat: THREE.MeshStandardMaterial;
  private readonly lamp: THREE.PointLight;
  private readonly keeper = new WalkerModel(WALKER_LOOK);
  private customerModel: WalkerModel | null = null;
  private customerKey = '';
  private stockKey = '';
  private yardKey = '';
  private readonly dogs = new Map<string, DogAgent>();
  private time = 0;
  private ghost: THREE.Group | null = null;
  private ghostMats: THREE.MeshStandardMaterial[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** Current placement: what is being placed or moved, and where. */
  placing: null | { kind: YardItemKind; moveId: number; x: number; z: number; rot: number; valid: boolean } = null;
  private business: BusinessState | null = null;
  private camTarget = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  reducedMotion = false;

  constructor() {
    this.scene.fog = new THREE.Fog(0xbcd3e0, 50, 120);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -24;
    sc.right = 24;
    sc.top = 20;
    sc.bottom = -20;
    sc.far = 90;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.windowsMat = new THREE.MeshStandardMaterial({ color: 0xf3d9a4, emissive: 0x2a2010, roughness: 0.3 });
    this.lamp = new THREE.PointLight(0xffc070, 0, 14, 1.6);
    this.lamp.position.set(-6.5, 2.9, -0.5);
    this.scene.add(this.lamp);
    this.buildStatic();
    this.scene.add(this.shelves, this.yardGroup, this.itemsGroup);
    this.keeper.root.position.set(-4.8, 0, -1.2);
    this.scene.add(this.keeper.root);
  }

  // ---------------------------------------------------------------- build

  private add(geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.scene): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private buildStatic(): void {
    // Street in front, sidewalk, and the neighbours' blocks behind.
    const street = this.add(new THREE.PlaneGeometry(120, 14), mat(PALETTE.asphalt), 5, 0, 13);
    street.rotation.x = -Math.PI / 2;
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(120, 5), pavingMaterial());
    walk.rotation.x = -Math.PI / 2;
    walk.position.set(5, 0.12, 5);
    walk.receiveShadow = true;
    this.scene.add(walk);
    this.add(new THREE.BoxGeometry(120, 0.14, 0.2), mat(0xa29d93), 5, 0.07, 7.5);
    const back = this.add(new THREE.PlaneGeometry(120, 40), mat(PALETTE.verge), 5, 0.01, -20);
    back.rotation.x = -Math.PI / 2;
    const colors = ['#e8d9b8', '#d9c09a', '#c9d3b8', '#e3c4b0'];
    for (let i = 0; i < 6; i++) {
      const w = 12;
      const floors = 4 + (i % 3);
      const g = baseBox(w - 0.4, floors * 3, 9);
      this.add(g, facadeMaterial(colors[i % 4], 4, floors), -34 + i * 14, 0, -14).castShadow = true;
    }
    for (const x of [-28, -16]) {
      const g = baseBox(11, 13, 9);
      this.add(g, facadeMaterial('#dcb99a', 4, 4), x, 0, 1);
    }

    // The shop.
    const S = SHOP;
    const wallMat = mat(0xd9c7a3);
    const w = S.x1 - S.x0;
    const d = S.z1 - S.z0;
    const cx = (S.x0 + S.x1) / 2;
    const cz = (S.z0 + S.z1) / 2;
    this.add(new THREE.BoxGeometry(w, 0.15, d), mat(0x9a8468), cx, 0.07, cz); // floor
    this.add(new THREE.BoxGeometry(w, S.h, 0.3), wallMat, cx, S.h / 2, S.z0); // back
    this.add(new THREE.BoxGeometry(0.3, S.h, d), wallMat, S.x0, S.h / 2, cz); // left
    this.add(new THREE.BoxGeometry(0.3, S.h, d), wallMat, S.x1, S.h / 2, cz); // right
    // Front: low wall, glass, door frame.
    this.add(new THREE.BoxGeometry(w, 0.6, 0.3), wallMat, cx, 0.3, S.z1);
    const glass = new THREE.MeshStandardMaterial({ color: 0xbcd7e8, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.2, depthWrite: false });
    const front = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, S.h - 0.6, 0.05), glass);
    front.position.set(cx, 0.6 + (S.h - 0.6) / 2, S.z1);
    this.scene.add(front);
    for (const x of [S.x0 + 0.1, cx - 1.8, cx + 1.8, S.x1 - 0.1]) this.add(new THREE.BoxGeometry(0.12, S.h, 0.12), mat(0x3c4c3c), x, S.h / 2, S.z1);
    // No roof: the camera looks into the shop like a doll's house. A cornice tops the walls.
    for (const [x, z, bw, bd] of [[cx, S.z0, w + 0.4, 0.5], [S.x0, cz, 0.5, d + 0.4], [S.x1, cz, 0.5, d + 0.4]] as const)
      this.add(new THREE.BoxGeometry(bw, 0.2, bd), mat(0x6e5d50), x, S.h + 0.1, z);
    // Sign on the side wall facing the yard, so it never hides the counter.
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.8), signMaterial('PET SHOP', '#2f9a4a'));
    sign.position.set(S.x1 + 0.17, S.h - 0.7, cz + 0.6);
    sign.rotation.y = Math.PI / 2;
    this.scene.add(sign);
    // A low striped valance over the glass.
    for (let i = 0; i < 9; i++) this.add(new THREE.BoxGeometry(w / 9, 0.25, 0.08), mat(i % 2 ? 0xf2efe8 : 0x2f9a4a), S.x0 + (w / 9) * (i + 0.5), S.h - 0.15, S.z1 + 0.15);
    // Counter, till and a lamp.
    this.add(baseBox(3.6, 1.0, 0.9), mat(PALETTE.wood), -4.8, 0.08, -0.2);
    this.add(baseBox(3.8, 0.08, 1.0), mat(0x6e4a28), -4.8, 1.08, -0.2);
    this.add(baseBox(0.5, 0.35, 0.4), mat(0x3a3a3a), -5.9, 1.16, -0.2);
    this.add(new THREE.CylinderGeometry(0.25, 0.4, 0.3, 10, 1, true), mat(0xf2d070, { emissive: 0x4a3a10 }), -6.5, 3.1, -0.5);
    // Shelf units along the back wall.
    // Open shelf units: a back panel, two sides and three boards.
    for (const x of [-9.4, -6.8, -4.2]) {
      this.add(baseBox(2.3, 2.6, 0.08), mat(0x8a6a48), x, 0.08, S.z0 + 0.2);
      for (const sx of [-1.12, 1.12]) this.add(baseBox(0.06, 2.6, 0.6), mat(0x8a6a48), x + sx, 0.08, S.z0 + 0.48);
      for (const y of [0.7, 1.4, 2.1]) this.add(baseBox(2.3, 0.06, 0.6), mat(0x6e4a28), x, y, S.z0 + 0.48);
    }
    // Windows of the flat upstairs, lit in the evening.
    const upstairs = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.2), this.windowsMat);
    upstairs.position.set(-16, 6, 5.55);
    this.scene.add(upstairs);
  }

  /** Stock on the shelves: one box per unit, up to six per item. */
  private syncShelves(b: BusinessState): void {
    const key = ITEM_IDS.map((id) => b.stock[id]).join(',');
    if (key === this.stockKey) return;
    this.stockKey = key;
    for (const c of [...this.shelves.children]) {
      this.shelves.remove(c);
      (c as THREE.Mesh).geometry?.dispose();
    }
    const slots: [number, number][] = [
      [-9.4, 0.73],
      [-6.8, 0.73],
      [-4.2, 0.73],
      [-9.4, 1.43],
    ];
    ITEM_IDS.forEach((id: ItemId, i) => {
      const [x, y] = slots[i];
      const n = Math.min(6, b.stock[id]);
      for (let k = 0; k < n; k++) {
        const box = new THREE.Mesh(id === 'ball' ? new THREE.SphereGeometry(0.15, 10, 8) : new THREE.BoxGeometry(0.3, 0.32, 0.3), mat(ITEMS[id].color));
        box.position.set(x - 0.85 + k * 0.34, y + (id === 'ball' ? 0.21 : 0.22), SHOP.z0 + 0.5);
        box.castShadow = true;
        this.shelves.add(box);
      }
      const label = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.22), signMaterial(`${ITEMS[id].name.toUpperCase()} × ${b.stock[id]}`, '#4a3a2a'));
      label.position.set(x, y - 0.1, SHOP.z0 + 0.79);
      this.shelves.add(label);
    });
  }

  private syncCustomer(b: BusinessState): void {
    const key = b.customer ? `${b.customer.name}|${b.customer.line}` : '';
    if (key === this.customerKey) return;
    this.customerKey = key;
    if (this.customerModel) {
      this.scene.remove(this.customerModel.root);
      this.customerModel = null;
    }
    if (!b.customer) return;
    const look = PEDESTRIAN_LOOKS[b.customer.name.length % PEDESTRIAN_LOOKS.length];
    this.customerModel = new WalkerModel(look);
    this.customerModel.root.position.set(-4.6, 0.08, 0.95);
    this.customerModel.root.rotation.y = 0; // facing the counter (-z)
    this.scene.add(this.customerModel.root);
  }

  private syncYard(b: BusinessState): void {
    const key = `${b.yardExtensions}|` + b.yard.map((i) => `${i.id}:${i.kind}:${i.x.toFixed(2)}:${i.z.toFixed(2)}:${i.rot}`).join(';');
    if (key === this.yardKey) return;
    this.yardKey = key;
    for (const g of [this.yardGroup, this.itemsGroup])
      for (const c of [...g.children]) {
        g.remove(c);
        c.traverse((m) => (m as THREE.Mesh).geometry?.dispose());
      }
    const W = yardWidth(b);
    const D = YARD.depth;
    const cx = yardCenterX(b);
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0x6f9a4c));
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(cx, 0.02, YARD_Z);
    grass.receiveShadow = true;
    this.yardGroup.add(grass);
    // Fence with a gate gap toward the street.
    const wood = mat(0xb08a5a);
    const post = (x: number, z: number) => this.add(baseBox(0.12, 1.1, 0.12), wood, x, 0, z, this.yardGroup);
    const rail = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const m = this.add(new THREE.BoxGeometry(len, 0.08, 0.06), wood, (x0 + x1) / 2, 0.85, (z0 + z1) / 2, this.yardGroup);
      m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
      const m2 = m.clone();
      m2.position.y = 0.45;
      this.yardGroup.add(m2);
    };
    const xL = cx - W / 2;
    const xR = cx + W / 2;
    const zB = YARD_Z - D / 2;
    const zF = YARD_Z + D / 2;
    for (let x = xL; x <= xR + 0.01; x += 1.25) {
      post(x, zB);
      if (Math.abs(x - (xL + 2)) > 1) post(x, zF);
    }
    for (let z = zB; z <= zF + 0.01; z += 1.25) post(xR, z);
    rail(xL, zB, xR, zB);
    rail(xR, zB, xR, zF);
    rail(xL + 2.8, zF, xR, zF);
    rail(xL, zF, xL + 1.2, zF);
    const yardSign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), signMaterial('DAYCARE', '#c0702f'));
    yardSign.position.set(xL + 4.5, 1.25, zF + 0.05);
    this.yardGroup.add(yardSign);
    for (const it of b.yard) {
      const g = buildYardItem(it.kind);
      g.position.set(cx + it.x, 0, YARD_Z + it.z);
      g.rotation.y = (-it.rot * Math.PI) / 2;
      g.userData.itemId = it.id;
      this.itemsGroup.add(g);
    }
  }

  private syncDogs(b: BusinessState): void {
    const want: { id: string; dog: DogId }[] = [{ id: 'own', dog: 'mixed' }, ...b.daycare.map((d) => ({ id: `dc-${d.dog}`, dog: d.dog }))];
    for (const [id, a] of this.dogs) {
      if (!want.some((w) => w.id === id)) {
        this.scene.remove(a.model.root);
        this.dogs.delete(id);
      }
    }
    const rand = makeRng(b.day * 31 + this.dogs.size);
    for (const w of want) {
      if (this.dogs.has(w.id)) continue;
      const model = new DogModel(w.dog);
      this.scene.add(model.root);
      const x = yardCenterX(b) + (rand() - 0.5) * 4;
      this.dogs.set(w.id, { id: w.id, dog: w.dog, model, x, z: YARD_Z + 1.5, heading: 0, speed: 0, phase: rand() * 6, mode: 'sit', tx: x, tz: 0, timer: 1 + rand() * 2, path: [] });
    }
  }

  // ---------------------------------------------------------------- dogs

  private chooseActivity(a: DogAgent, b: BusinessState, rand: () => number): void {
    const cx = yardCenterX(b);
    const W = yardWidth(b) / 2 - 0.6;
    const D = YARD.depth / 2 - 0.6;
    const house = b.yard.find((i) => i.kind === 'doghouse');
    if (b.phase === 'evening' && a.id === 'own' && house) {
      const f = footprint('doghouse', house.rot);
      this.walkTo(a, cx + house.x, YARD_Z + house.z + f.d / 2 + 0.3, 'sleep');
      return;
    }
    const r = rand();
    const bowls = b.yard.filter((i) => i.kind === 'bowl');
    const tunnels = b.yard.filter((i) => i.kind === 'tunnel');
    if (r < 0.3 && bowls.length) {
      const bw = bowls[Math.floor(rand() * bowls.length)];
      this.walkTo(a, cx + bw.x, YARD_Z + bw.z + 0.55, 'drink');
    } else if (r < 0.55 && tunnels.length) {
      const t = tunnels[Math.floor(rand() * tunnels.length)];
      const f = footprint('tunnel', t.rot);
      const along = f.d > f.w;
      const half = (along ? f.d : f.w) / 2 + 0.5;
      const ex = along ? 0 : half;
      const ez = along ? half : 0;
      a.path = [{ x: cx + t.x - ex, z: YARD_Z + t.z - ez }];
      this.walkTo(a, cx + t.x + ex, YARD_Z + t.z + ez, 'tunnel');
      const first = a.path.shift()!;
      a.path.push({ x: a.tx, z: a.tz });
      a.tx = first.x;
      a.tz = first.z;
    } else if (r < 0.75) {
      this.walkTo(a, cx + (rand() * 2 - 1) * W, YARD_Z + (rand() * 2 - 1) * D, 'sit');
    } else {
      this.walkTo(a, cx + (rand() * 2 - 1) * W, YARD_Z + (rand() * 2 - 1) * D, 'walk');
    }
  }

  private walkTo(a: DogAgent, x: number, z: number, then: DogAgent['mode']): void {
    a.tx = x;
    a.tz = z;
    a.mode = 'walk';
    a.timer = -1;
    a.path = [];
    (a as DogAgent & { then?: DogAgent['mode'] }).then = then;
  }

  private updateDogs(dt: number, b: BusinessState): void {
    for (const a of this.dogs.values()) {
      const rand = makeRng(Math.floor(this.time * 1000) + a.id.length * 17);
      const then = (a as DogAgent & { then?: DogAgent['mode'] }).then ?? 'sit';
      if (a.mode === 'walk' || a.mode === 'tunnel') {
        const dx = a.tx - a.x;
        const dz = a.tz - a.z;
        const dist = Math.hypot(dx, dz);
        const target = a.mode === 'tunnel' ? 2.2 : 1.8;
        a.speed += (target - a.speed) * Math.min(1, dt * 4);
        if (dist < 0.15) {
          if (a.path.length) {
            const p = a.path.shift()!;
            a.tx = p.x;
            a.tz = p.z;
            a.mode = 'tunnel';
          } else {
            a.mode = then === 'tunnel' ? 'sit' : then;
            a.timer = a.mode === 'sleep' ? 1e9 : 2 + rand() * 3;
          }
        } else {
          const want = Math.atan2(dx, -dz);
          let dh = want - a.heading;
          while (dh > Math.PI) dh -= Math.PI * 2;
          while (dh < -Math.PI) dh += Math.PI * 2;
          a.heading += dh * Math.min(1, dt * 6);
          const step = Math.min(dist, a.speed * dt);
          a.x += Math.sin(a.heading) * step;
          a.z -= Math.cos(a.heading) * step;
        }
      } else {
        a.speed = Math.max(0, a.speed - dt * 6);
        a.timer -= dt;
        if (a.timer <= 0 || (a.mode === 'sleep' && b.phase !== 'evening')) this.chooseActivity(a, b, rand);
        if (b.phase === 'evening' && a.id === 'own' && a.mode !== 'sleep' && a.mode === 'sit') this.chooseActivity(a, b, rand);
      }
      a.phase += dt * a.speed * 2.4;
      a.model.root.position.set(a.x, a.mode === 'tunnel' ? 0 : 0, a.z);
      a.model.root.rotation.y = -a.heading;
      const sitting = a.mode === 'sit' || a.mode === 'sleep';
      a.model.pose(
        {
          runPhase: a.phase,
          speed: a.speed * 2,
          lookYaw: a.mode === 'sit' ? Math.sin(this.time * 0.7 + a.phase) * 0.6 : 0,
          attention: a.mode === 'drink' ? 1 : 0.2,
          pulling: 0,
          sniff: a.mode === 'drink',
          lean: 0,
          hop: 0,
          outro: sitting ? { reason: 'finish', t: 2 } : null,
        },
        this.time,
      );
      // A sleeping dog curls up just inside the doghouse door.
      if (a.mode === 'sleep') a.model.root.position.y = -0.12;
    }
  }

  // ---------------------------------------------------------------- placement

  startPlacement(kind: YardItemKind, moveId = -1, rot = 0): void {
    this.cancelPlacement();
    const g = buildYardItem(kind);
    this.ghostMats = [];
    g.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      const gm = (m.material as THREE.MeshStandardMaterial).clone();
      gm.transparent = true;
      gm.opacity = 0.6;
      m.material = gm;
      m.castShadow = false;
      this.ghostMats.push(gm);
    });
    this.ghost = g;
    this.scene.add(g);
    this.placing = { kind, moveId, x: 0, z: 0, rot, valid: false };
    if (moveId >= 0) {
      const obj = this.itemsGroup.children.find((c) => c.userData.itemId === moveId);
      if (obj) obj.visible = false;
    }
  }

  cancelPlacement(): void {
    if (this.ghost) {
      this.scene.remove(this.ghost);
      this.ghost.traverse((c) => (c as THREE.Mesh).geometry?.dispose());
      for (const m of this.ghostMats) m.dispose();
    }
    this.ghost = null;
    if (this.placing && this.placing.moveId >= 0) for (const c of this.itemsGroup.children) c.visible = true;
    this.placing = null;
  }

  rotatePlacement(): void {
    if (this.placing) this.placing.rot = (this.placing.rot + 1) % 4;
  }

  /** Update the ghost from a pointer position in normalized device coordinates. */
  pointerMove(ndcX: number, ndcY: number): void {
    const b = this.business;
    if (!this.placing || !b) return;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.ground, hit)) return;
    const p = this.placing;
    p.x = Math.round((hit.x - yardCenterX(b)) * 4) / 4;
    p.z = Math.round((hit.z - YARD_Z) * 4) / 4;
    p.valid = placementValid(b, p.kind, p.x, p.z, p.rot, p.moveId);
  }

  /** Which placed yard item is under the pointer (-1 if none). */
  pickItem(ndcX: number, ndcY: number): number {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.itemsGroup.children, true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && o.userData.itemId === undefined) o = o.parent;
      if (o) return o.userData.itemId as number;
    }
    return -1;
  }

  // ---------------------------------------------------------------- frame

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, b: BusinessState): void {
    this.business = b;
    this.time += dt;
    this.syncShelves(b);
    this.syncCustomer(b);
    this.syncYard(b);
    this.syncDogs(b);
    this.updateDogs(dt, b);

    const L = PHASE_LIGHT[b.phase];
    this.scene.background = new THREE.Color(L.sky);
    (this.scene.fog as THREE.Fog).color.setHex(L.sky);
    this.sun.color.setHex(L.sun);
    this.sun.intensity = L.sunI;
    this.hemi.intensity = L.hemi;
    this.sun.position.set(-2 + L.sunPos[0], L.sunPos[1], L.sunPos[2]);
    this.sun.target.position.set(-2, 0, 0);
    this.windowsMat.emissive.setHex(L.windows);
    this.lamp.intensity = b.phase === 'evening' ? 6 : b.phase === 'afternoon' ? 1.5 : 0;

    // The shopkeeper stands at the counter; a customer faces him.
    this.keeper.root.rotation.y = Math.PI;
    const idle = { runPhase: 0, speed: 0, lean: 0, duck: 0, airborne: false, vy: 0, stumble: 1, leashLocal: new THREE.Vector3(0, 0, -1), tension: 0, warning: false, outro: null, walk: true };
    this.keeper.pose({ ...idle, runPhase: Math.sin(this.time) * 0.05 }, this.time);
    this.keeper.root.position.y = 0.08;
    if (this.customerModel) this.customerModel.pose({ ...idle, runPhase: Math.sin(this.time * 0.8) * 0.08 }, this.time);

    if (this.ghost && this.placing) {
      const p = this.placing;
      this.ghost.position.set(yardCenterX(b) + p.x, 0.02, YARD_Z + p.z);
      this.ghost.rotation.y = (-p.rot * Math.PI) / 2;
      for (const m of this.ghostMats) m.emissive.setHex(p.valid ? 0x0a5a1a : 0x7a0a0a);
    }

    // Camera frames the shop and the whole yard.
    const W = yardWidth(b);
    const left = SHOP.x0 - 1;
    const right = YARD_X0 + W + 1;
    const span = right - left;
    // The left panel covers about a third of the screen: frame the scene to its right.
    const midX = (left + right) / 2 - span * 0.27;
    const dist = span * 0.92 + 3;
    this.camTarget.set(midX, 0.6, -0.8);
    const drift = this.reducedMotion ? 0 : Math.sin(this.time * 0.08) * 0.8;
    const want = new THREE.Vector3(midX + drift, dist * 0.62, dist * 0.78 + 2);
    if (this.camPos.lengthSq() === 0) this.camPos.copy(want);
    this.camPos.lerp(want, Math.min(1, dt * 2));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
  }
}

/** Yard objects. Built facing -z; footprints match YARD_ITEMS. */
export function buildYardItem(kind: YardItemKind): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  switch (kind) {
    case 'doghouse': {
      const wood = mat(0xa8743f);
      add(baseBox(1.3, 0.9, 1.5), wood, 0, 0, 0);
      const roofL = add(new THREE.BoxGeometry(0.85, 0.08, 1.7), mat(0xa4553a), -0.32, 1.12, 0);
      roofL.rotation.z = 0.62;
      const roofR = add(new THREE.BoxGeometry(0.85, 0.08, 1.7), mat(0xa4553a), 0.32, 1.12, 0);
      roofR.rotation.z = -0.62;
      const gable = new THREE.Shape([new THREE.Vector2(-0.65, 0), new THREE.Vector2(0.65, 0), new THREE.Vector2(0, 0.45)]);
      for (const z of [-0.751, 0.751]) add(new THREE.ShapeGeometry(gable), wood, 0, 0.9, z).rotation.y = z > 0 ? 0 : Math.PI;
      add(baseBox(0.55, 0.62, 0.04), mat(0x2a2018), 0, 0.02, 0.77);
      const name = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.16), signMaterial('HOME', '#6e4a28'));
      name.position.set(0, 0.85, 0.79);
      g.add(name);
      break;
    }
    case 'bowl': {
      add(new THREE.CylinderGeometry(0.26, 0.2, 0.12, 14), mat(0x3a78b8, { rough: 0.4 }), 0, 0.06, 0);
      add(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 14), mat(0x8ec8f0, { rough: 0.1, emissive: 0x10283a }), 0, 0.12, 0);
      break;
    }
    case 'tunnel': {
      const tube = add(new THREE.CylinderGeometry(0.42, 0.42, 2.5, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0xe8603a, side: THREE.DoubleSide, roughness: 0.7 }), 0, 0.42, 0);
      tube.rotation.x = Math.PI / 2;
      for (const z of [-1, -0.33, 0.33, 1]) {
        const ring = add(new THREE.TorusGeometry(0.43, 0.03, 5, 16), mat(0xf2c230), 0, 0.42, z);
        ring.rotation.y = 0;
      }
      break;
    }
    case 'fence':
      break;
  }
  return g;
}
