import * as THREE from 'three';
import { ITEM_IDS, ITEMS, YARD, type ItemId, type YardItemKind } from '../content/business';
import type { DogId } from '../content/dogs';
import { footprint, placementValid, yardWidth, YARD_TIDY_MAX, type BusinessState, type Phase } from '../core/business';
import { makeRng } from '../core/rng';
import { DogModel, PEDESTRIAN_LOOKS, WalkerModel, WALKER_LOOK } from './characters';
import { baseBox } from './geom';
import { facadeMaterial, grassMaterial, grassTuftGeometry, grassTuftMaterial, mat, PALETTE, pavingMaterial, scatterTufts, signMaterial } from './materials';

/** World layout of the home base: the shop on the left, the yard to its right. */
const SHOP = { x0: -11, x1: -2, z0: -4.5, z1: 2.5, h: 3.6 };
const YARD_X0 = -1.2; // left fence of the yard
const YARD_Z = 0; // yard centre (z)

export function yardCenterX(b: BusinessState): number {
  return YARD_X0 + yardWidth(b) / 2;
}

export type HomeCamera = 'outside' | 'shop' | 'yard';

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
  /** Where the camera is: the whole scene, inside the shop, or over the yard. */
  view: HomeCamera = 'outside';
  private readonly shopGroup = new THREE.Group();
  private readonly ceiling: THREE.Mesh;
  private readonly lotsGroup = new THREE.Group();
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
    this.ceiling = new THREE.Mesh(new THREE.PlaneGeometry(SHOP.x1 - SHOP.x0, SHOP.z1 - SHOP.z0), mat(0xeae2d0));
    this.buildStatic();
    this.scene.add(this.shelves, this.yardGroup, this.itemsGroup, this.shopGroup, this.lotsGroup);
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
    this.scene.add(grassPlane(120, 40, 5, -20, 0.01, 0.3, 2));
    const rand = makeRng(5);
    // Tufts along the edges of the pavement and behind the shop.
    this.scene.add(scatterTufts(260, -30, 30, 2.6, 3.4, 0.55, rand, 0.01));
    this.scene.add(scatterTufts(320, -30, 30, -9, -4.8, 0.6, rand, 0.01));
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
    // Interior: tiled floor, posters, a display dog bed, a plant, price tags. Parented to
    // shopGroup so a click anywhere on the shop can be picked.
    const tiles = document.createElement('canvas');
    tiles.width = tiles.height = 64;
    const tg = tiles.getContext('2d')!;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      tg.fillStyle = (i + j) % 2 ? '#d8cbb0' : '#b8a382';
      tg.fillRect(i * 16, j * 16, 16, 16);
    }
    const tileTex = new THREE.CanvasTexture(tiles);
    tileTex.colorSpace = THREE.SRGBColorSpace;
    tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;
    tileTex.repeat.set(w / 2, d / 2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, d - 0.3), new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.6 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0.152, cz);
    floor.receiveShadow = true;
    this.shopGroup.add(floor);
    const poster = (text: string, color: string, x: number, y: number, z: number, ry: number, pw = 2.2) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(pw, 0.55), signMaterial(text, color));
      p.position.set(x, y, z);
      p.rotation.y = ry;
      this.shopGroup.add(p);
    };
    poster('WALKS · DAYCARE · DELIVERY', '#2f6fb3', cx + 0.4, 3.15, S.z0 + 0.17, 0, 4.2);
    poster('OPEN 8:00 – 18:00', '#6e4a28', S.x0 + 0.17, 2.4, cz, Math.PI / 2);
    poster('GOOD DOGS ONLY', '#c0702f', S.x1 - 0.17, 2.4, cz - 1.2, -Math.PI / 2);
    // Dog bed display and a basket of balls near the window.
    const bed = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.22, 16), mat(0x8a5a9a));
    bed.position.set(-9.6, 0.27, 1.4);
    const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 16), mat(0xe8d8f0));
    cushion.position.set(-9.6, 0.36, 1.4);
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.28, 0.4, 12), mat(0xb08a5a));
    basket.position.set(-2.9, 0.35, 1.6);
    this.shopGroup.add(bed, cushion, basket);
    for (let i = 0; i < 5; i++) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat([0x3aa0d8, 0xf2c230, 0xd9534f][i % 3]));
      ball.position.set(-2.9 + Math.cos(i * 1.3) * 0.15, 0.6, 1.6 + Math.sin(i * 1.3) * 0.15);
      this.shopGroup.add(ball);
    }
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.2, 0.45, 10), mat(0xb0623a));
    pot.position.set(-2.6, 0.38, -3.6);
    const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), mat(0x4f8a3a));
    plant.position.set(-2.6, 0.95, -3.6);
    this.shopGroup.add(pot, plant);
    // Till and a little bell on the counter.
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xd9b52c, { metal: 0.7, rough: 0.3 }));
    bell.position.set(-3.6, 1.12, 0.05);
    this.shopGroup.add(bell);
    this.shopGroup.traverse((c) => (c.castShadow = true));
    // Ceiling, shown only when the camera is inside.
    this.ceiling.rotation.x = Math.PI / 2;
    this.ceiling.position.set(cx, S.h, cz);
    this.ceiling.visible = false;
    this.scene.add(this.ceiling);
    // An invisible box covering the shop, for clicks.
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w, S.h, d), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(cx, S.h / 2, cz);
    hit.name = 'shop-hit';
    this.shopGroup.add(hit);

    // The block at the far end of the lots marks how far the park can grow.
    const endX = YARD_X0 + YARD.baseWidth + YARD.maxExtensions * YARD.extension + 0.4;
    const endB = baseBox(12, 13, 10);
    this.add(endB, facadeMaterial('#c9d3b8', 4, 4), endX + 6, 0, -0.5);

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
    const key = `${b.yardExtensions}|${b.yardCondition}|` + b.yard.map((i) => `${i.id}:${i.kind}:${i.x.toFixed(2)}:${i.z.toFixed(2)}:${i.rot}`).join(';');
    if (key === this.yardKey) return;
    this.yardKey = key;
    for (const g of [this.yardGroup, this.itemsGroup])
      for (const c of [...g.children]) {
        g.remove(c);
        disposeOwned(c);
      }
    const W = yardWidth(b);
    const D = YARD.depth;
    const cx = yardCenterX(b);
    const cond = b.yardCondition; // 0 = neglected .. 4 = proper lawn
    const t = cond / YARD_TIDY_MAX;
    const rand = makeRng(911 + b.yardExtensions * 13);
    const xL = cx - W / 2;
    const xR = cx + W / 2;
    const zB = YARD_Z - D / 2;
    const zF = YARD_Z + D / 2;

    // Ground: worn, patchy grass that thickens as the yard is tidied.
    this.yardGroup.add(grassPlane(W, D, cx, YARD_Z, 0.02, 1 - t * 0.9, 3 + cond));
    this.yardGroup.add(scatterTufts(Math.round(W * D * (1.2 + t * 2.6)), xL + 0.2, xR - 0.2, zB + 0.2, zF - 0.2, 0.25 + t * 0.7, rand, 0.02));

    // Mess that goes away step by step.
    if (cond < 3) {
      // A muddy patch where the drainpipe empties.
      const mud = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshStandardMaterial({ color: 0x5a4430, roughness: 0.35, metalness: 0.05 }));
      mud.rotation.x = -Math.PI / 2;
      mud.scale.set(1.5 - cond * 0.4, 0.9 - cond * 0.2, 1);
      mud.position.set(xL + 6.4, 0.03, zB + 1.7);
      mud.receiveShadow = true;
      this.yardGroup.add(mud);
    }
    if (cond < 4) {
      // Tall weeds along the fence and in clumps, with dandelions and a thistle or two.
      const weeds = Math.round((YARD_TIDY_MAX - cond) * W * 1.6);
      const wm = new THREE.InstancedMesh(grassTuftGeometry(), grassTuftMaterial(), weeds);
      const m4 = new THREE.Matrix4();
      const col = new THREE.Color();
      for (let i = 0; i < weeds; i++) {
        const edge = rand() < 0.65;
        const x = edge ? (rand() < 0.5 ? xL + 0.25 + rand() * 0.5 : xR - 0.25 - rand() * 0.5) : xL + 0.4 + rand() * (W - 0.8);
        const z = edge ? zB + 0.2 + rand() * (D - 0.4) : rand() < 0.5 ? zB + 0.25 + rand() * 0.6 : zF - 0.3 - rand() * 0.5;
        const sc = 2.2 + rand() * 2.2;
        m4.compose(new THREE.Vector3(x, 0.02, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * 6, 0)), new THREE.Vector3(sc * 0.8, sc, sc * 0.8));
        wm.setMatrixAt(i, m4);
        wm.setColorAt(i, col.setHex(rand() < 0.6 ? 0x5e6e2e : 0x7a7a3a));
      }
      this.yardGroup.add(wm);
      const flowers = (YARD_TIDY_MAX - cond) * 8;
      for (let i = 0; i < flowers; i++) {
        const thistle = rand() < 0.25;
        const f = new THREE.Mesh(new THREE.SphereGeometry(thistle ? 0.06 : 0.04, 6, 4), mat(thistle ? 0x8a5aa0 : 0xf2d040));
        f.position.set(xL + 0.3 + rand() * (W - 0.6), 0.35 + rand() * 0.3, zB + 0.3 + rand() * (D - 0.6));
        this.yardGroup.add(f);
      }
    }
    if (cond < 1) {
      // An old tyre and a split rubbish bag.
      const tyre = this.add(new THREE.TorusGeometry(0.32, 0.12, 8, 16), mat(0x1c1c1c, { rough: 0.9 }), xR - 1.4, 0.12, zB + 1.0, this.yardGroup);
      tyre.rotation.x = Math.PI / 2;
      for (const [dx, dz] of [[0, 0], [0.45, 0.2]]) {
        const bag = this.add(new THREE.IcosahedronGeometry(0.32, 1), mat(0x202326, { rough: 0.3 }), xL + 3.4 + dx, 0.24, zF - 0.8 + dz, this.yardGroup);
        bag.scale.set(1, 0.8, 0.9);
      }
    }
    if (cond < 2) {
      // A broken crate and a rusty bucket on its side.
      const plank = mat(0x8a6a48);
      for (let i = 0; i < 4; i++) {
        const p = this.add(new THREE.BoxGeometry(0.8, 0.04, 0.14), plank, xR - 3 + i * 0.12, 0.04 + i * 0.03, zF - 1.2 + i * 0.1, this.yardGroup);
        p.rotation.set(0, i * 0.5, (i - 1.5) * 0.15);
      }
      const bucket = this.add(new THREE.CylinderGeometry(0.16, 0.12, 0.3, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0x8a5a3a, side: THREE.DoubleSide, roughness: 0.8, metalness: 0.3 }), xL + 5.2, 0.16, zB + 0.7, this.yardGroup);
      bucket.rotation.z = Math.PI / 2;
    }

    // Fence: broken and weathered at first, repaired at 2, painted at 4.
    const fenceColor = cond >= 4 ? 0xf2efe8 : cond >= 2 ? 0xb08a5a : 0x8a7a66;
    const wood = mat(fenceColor);
    const broken = cond === 0 ? 0.3 : cond === 1 ? 0.15 : 0;
    const post = (x: number, z: number) => {
      const p = this.add(baseBox(0.12, 1.1, 0.12), wood, x, 0, z, this.yardGroup);
      if (broken) p.rotation.set((rand() - 0.5) * broken * 0.8, 0, (rand() - 0.5) * broken * 0.8);
    };
    const rails = (x0: number, z0: number, x1: number, z1: number) => {
      const steps = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.25));
      for (let i = 0; i < steps; i++) {
        const ax = x0 + ((x1 - x0) * i) / steps;
        const az = z0 + ((z1 - z0) * i) / steps;
        const bx = x0 + ((x1 - x0) * (i + 1)) / steps;
        const bz = z0 + ((z1 - z0) * (i + 1)) / steps;
        for (const y of [0.85, 0.45]) {
          if (rand() < broken) continue; // missing rail
          const len = Math.hypot(bx - ax, bz - az);
          const r = this.add(new THREE.BoxGeometry(len, 0.08, 0.06), wood, (ax + bx) / 2, y, (az + bz) / 2, this.yardGroup);
          r.rotation.y = -Math.atan2(bz - az, bx - ax);
          if (broken && rand() < broken) r.rotation.z = (rand() - 0.5) * 0.5; // hanging off one nail
        }
      }
    };
    for (let x = xL; x <= xR + 0.01; x += 1.25) {
      post(x, zB);
      if (Math.abs(x - (xL + 2)) > 1) post(x, zF);
    }
    for (let z = zB; z <= zF + 0.01; z += 1.25) post(xR, z);
    rails(xL, zB, xR, zB);
    rails(xR, zB, xR, zF);
    rails(xL + 2.8, zF, xR, zF);
    rails(xL, zF, xL + 1.2, zF);
    const signText = cond >= 2 ? 'DAYCARE' : 'DAYCARE · SOON';
    const yardSign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), signMaterial(signText, cond >= 2 ? '#c0702f' : '#7a6a5a'));
    yardSign.position.set(xL + 4.5, 1.25, zF + 0.05);
    if (cond < 2) yardSign.rotation.z = -0.06;
    this.yardGroup.add(yardSign);
    this.syncLots(b);
    for (const it of b.yard) {
      const g = buildYardItem(it.kind);
      g.position.set(cx + it.x, 0, YARD_Z + it.z);
      g.rotation.y = (-it.rot * Math.PI) / 2;
      g.userData.itemId = it.id;
      this.itemsGroup.add(g);
    }
  }

  /**
   * The empty lots beside the yard: overgrown, behind an old fence, with a
   * sign. A Fence Extension clears the next one and the yard grows into it.
   */
  private syncLots(b: BusinessState): void {
    for (const c of [...this.lotsGroup.children]) {
      this.lotsGroup.remove(c);
      disposeOwned(c);
    }
    const rand = makeRng(77);
    const D = YARD.depth;
    for (let i = b.yardExtensions; i < YARD.maxExtensions; i++) {
      const x0 = YARD_X0 + YARD.baseWidth + i * YARD.extension;
      const x1 = x0 + YARD.extension;
      const cx = (x0 + x1) / 2;
      this.lotsGroup.add(grassPlane(YARD.extension, D, cx, YARD_Z, 0.021, 1, 20 + i));
      this.lotsGroup.add(scatterTufts(70, x0 + 0.1, x1 - 0.1, YARD_Z - D / 2 + 0.1, YARD_Z + D / 2 - 0.1, 0.1, rand, 0.02));
      const tall = scatterTufts(40, x0 + 0.1, x1 - 0.1, YARD_Z - D / 2 + 0.1, YARD_Z + D / 2 - 0.1, 0.05, rand, 0.02);
      tall.scale.set(1, 1, 1);
      for (let k = 0; k < tall.count; k++) {
        const m4 = new THREE.Matrix4();
        tall.getMatrixAt(k, m4);
        m4.multiply(new THREE.Matrix4().makeScale(2.4, 3.4, 2.4));
        tall.setMatrixAt(k, m4);
      }
      this.lotsGroup.add(tall);
      for (let k = 0; k < 6; k++) {
        const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35 + rand() * 0.3, 0), mat(0x5e6e2e));
        bush.position.set(x0 + 0.4 + rand() * (YARD.extension - 0.8), 0.25, YARD_Z - D / 2 + 0.5 + rand() * (D - 1));
        bush.castShadow = true;
        this.lotsGroup.add(bush);
      }
      // A rusty old fence along the street side.
      const rust = mat(0x7a5a3a, { metal: 0.4, rough: 0.8 });
      for (let x = x0 + 0.4; x < x1; x += 1) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.3, 0.06), rust);
        p.position.set(x, 0.65, YARD_Z + D / 2);
        p.rotation.z = (rand() - 0.5) * 0.25;
        this.lotsGroup.add(p);
      }
      const wire = new THREE.Mesh(new THREE.BoxGeometry(YARD.extension, 1.0, 0.02), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, transparent: true, opacity: 0.35 }));
      wire.position.set(cx, 0.7, YARD_Z + D / 2);
      this.lotsGroup.add(wire);
      if (i === b.yardExtensions) {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.7), signMaterial('FOR SALE · PARK LOT', '#9a3b2f'));
        sign.position.set(cx, 1.4, YARD_Z + D / 2 + 0.05);
        this.lotsGroup.add(sign);
      }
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

  /** What a click outside placement means: the shop, the yard, or nothing. */
  pickArea(ndcX: number, ndcY: number): HomeCamera | null {
    const b = this.business;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    if (this.raycaster.intersectObjects(this.shopGroup.children, false).length) return 'shop';
    const hit = new THREE.Vector3();
    if (b && this.raycaster.ray.intersectPlane(this.ground, hit)) {
      const W = yardWidth(b) / 2;
      if (Math.abs(hit.x - yardCenterX(b)) < W && Math.abs(hit.z - YARD_Z) < YARD.depth / 2) return 'yard';
    }
    return null;
  }

  setView(v: HomeCamera): void {
    this.view = v;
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

    // Camera: the whole scene, inside the shop, or over the yard.
    // The left panel covers about a third of the screen, so targets sit left of centre.
    const W = yardWidth(b);
    const drift = this.reducedMotion ? 0 : Math.sin(this.time * 0.08) * 0.8;
    let want: THREE.Vector3;
    let look: THREE.Vector3;
    if (this.view === 'shop') {
      // Standing just inside the glass door, looking at the counter and shelves.
      want = new THREE.Vector3(-3.4, 2.7, 2.3);
      look = new THREE.Vector3(-6.9, 0.9, -1.9);
    } else if (this.view === 'yard') {
      const cx = yardCenterX(b);
      const span = W + 2;
      want = new THREE.Vector3(cx - span * 0.18 + drift * 0.3, span * 0.55 + 2.5, YARD_Z + span * 0.62 + 2.5);
      look = new THREE.Vector3(cx - span * 0.18, 0, YARD_Z - 0.5);
    } else {
      const left = SHOP.x0 - 1;
      const right = YARD_X0 + YARD.baseWidth + YARD.maxExtensions * YARD.extension + 1;
      const span = right - left;
      const midX = (left + right) / 2 - span * 0.2;
      const dist = span * 0.98 + 4;
      want = new THREE.Vector3(midX + drift, dist * 0.62, dist * 0.78 + 2);
      look = new THREE.Vector3(midX, 0.6, -0.8);
    }
    this.ceiling.visible = this.view === 'shop';
    if (this.camPos.lengthSq() === 0) {
      this.camPos.copy(want);
      this.camTarget.copy(look);
    }
    const k = Math.min(1, dt * 3);
    this.camPos.lerp(want, k);
    this.camTarget.lerp(look, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
    const fov = this.view === 'shop' ? 58 : 42;
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * k;
      this.camera.updateProjectionMatrix();
    }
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

/** A flat grass rectangle with the texture tiled every 3 m. */
function grassPlane(w: number, d: number, x: number, z: number, y: number, wear: number, seed: number): THREE.Mesh {
  const base = grassMaterial(Math.round(wear * 4) / 4, seed % 5);
  const m = base.clone();
  m.map = base.map!.clone();
  m.map.needsUpdate = true;
  m.map.repeat.set(w / 3, d / 3);
  m.userData.owned = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  return mesh;
}

/** Dispose geometry (except the shared tuft) and materials created for one object. */
function disposeOwned(o: THREE.Object3D): void {
  o.traverse((c) => {
    const mesh = c as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry !== grassTuftGeometry()) mesh.geometry.dispose();
    const m = mesh.material as THREE.Material;
    if (m.userData?.owned) {
      (m as THREE.MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
  });
}
