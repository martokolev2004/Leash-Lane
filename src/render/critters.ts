import * as THREE from 'three';
import type { CritterKind } from '../core/traffic';
import { mat } from './materials';

const CAT_COATS = [
  { body: 0x2f2b28, belly: 0x4a4440 },
  { body: 0xd17a2c, belly: 0xf0c48e },
  { body: 0xeae4d8, belly: 0xffffff },
  { body: 0x7d6e60, belly: 0xb8a896 },
];
const SQUIRREL_COATS = [
  { body: 0x9a4b22, belly: 0xe8d2b0 },
  { body: 0x7a6c60, belly: 0xd8cfc2 },
];

/**
 * A small low-poly cat or squirrel. Faces -z like the dog. Sits (cat) or
 * sits up twitching (squirrel) until a dog comes close, then runs off.
 */
export class CritterModel {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly tail = new THREE.Group();
  private readonly legs: THREE.Object3D[] = [];
  private phase = Math.random() * 10;

  constructor(readonly kind: CritterKind, look: number) {
    const cat = kind === 'cat';
    const coat = cat ? CAT_COATS[look % CAT_COATS.length] : SQUIRREL_COATS[look % SQUIRREL_COATS.length];
    const fur = mat(coat.body, { rough: 0.9 });
    const belly = mat(coat.belly, { rough: 0.9 });
    const dark = mat(0x161412, { rough: 0.4 });
    this.root.add(this.body);

    const len = cat ? 0.42 : 0.22;
    const r = cat ? 0.11 : 0.07;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - r, 3, 8), fur);
    torso.rotation.x = Math.PI / 2;
    this.body.add(torso);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(r * 0.8, 8, 6), belly);
    chest.position.set(0, -r * 0.2, -len * 0.38);
    this.body.add(chest);
    this.body.position.y = cat ? 0.2 : 0.12;

    // Head
    this.head.position.set(0, r * 0.9, -len * 0.55);
    this.body.add(this.head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(r * 0.95, 10, 8), fur);
    this.head.add(skull);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(r * 0.45, 8, 6), belly);
    muzzle.position.set(0, -r * 0.25, -r * 0.75);
    this.head.add(muzzle);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(r * (cat ? 0.42 : 0.3), r * (cat ? 0.75 : 0.6), 4), fur);
      ear.position.set(s * r * 0.5, r * 0.85, 0);
      ear.rotation.z = -s * 0.25;
      this.head.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(r * 0.16, 6, 5), cat ? mat(0xc9d64a, { emissive: 0x202800 }) : dark);
      eye.position.set(s * r * 0.42, r * 0.15, -r * 0.78);
      this.head.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(r * 0.12, 6, 4), cat ? mat(0xd08a8a) : dark);
    nose.position.set(0, -r * 0.12, -r * 1.18);
    this.head.add(nose);

    // Legs
    const legGeo = new THREE.CapsuleGeometry(r * 0.28, cat ? 0.12 : 0.06, 2, 5);
    legGeo.translate(0, -(cat ? 0.1 : 0.06), 0);
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const leg = new THREE.Mesh(legGeo, fur);
      leg.position.set(x * r * 0.55, -r * 0.4, z * len * 0.32);
      this.body.add(leg);
      this.legs.push(leg);
    }

    // Tail: a cat's is long and thin, a squirrel's big and bushy, curled up its back.
    this.tail.position.set(0, r * 0.3, len * 0.5);
    this.body.add(this.tail);
    if (cat) {
      const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.36, 2, 5), fur);
      t.position.set(0, 0.06, 0.18);
      t.rotation.x = -0.9;
      this.tail.add(t);
    } else {
      for (let i = 0; i < 4; i++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.06 + i * 0.008, 7, 6), i % 2 ? fur : mat(coat.body + 0x0a0806, { rough: 1 }));
        const a = (i / 3) * 1.9;
        puff.position.set(0, Math.sin(a) * 0.16 + 0.02, Math.cos(a) * 0.05 + 0.04 - i * 0.012);
        this.tail.add(puff);
      }
    }
    // A little larger than life so they read from the camera.
    this.root.scale.setScalar(cat ? 1.75 : 2.1);
    this.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
  }

  /** fleeing: running away; t: time in seconds. */
  pose(fleeing: boolean, alert: boolean, t: number, dt: number): void {
    const cat = this.kind === 'cat';
    if (fleeing) {
      this.phase += dt * 22;
      const s = Math.sin(this.phase);
      this.body.rotation.x = s * 0.12;
      this.body.position.y = (cat ? 0.17 : 0.1) + Math.abs(s) * 0.05;
      this.legs.forEach((l, i) => (l.rotation.x = (i < 2 ? s : -s) * 0.9));
      this.tail.rotation.x = cat ? 0.5 : -0.3;
      this.head.rotation.set(0.1, 0, 0);
      return;
    }
    // Sitting: the back end down. A squirrel sits up and twitches its tail.
    this.body.rotation.x = cat ? -0.45 : -0.9;
    this.body.position.y = cat ? 0.2 : 0.14;
    this.legs.forEach((l, i) => (l.rotation.x = i < 2 ? 0.45 : 0.9));
    const look = alert ? 0 : Math.sin(t * 0.7 + this.phase) * 0.5;
    this.head.rotation.set(cat ? 0.4 : 0.8, look, 0);
    this.tail.rotation.y = Math.sin(t * (cat ? 1.6 : 6) + this.phase) * (cat ? 0.5 : 0.15);
    this.tail.rotation.x = cat ? 0.6 : 0.5 + Math.sin(t * 9 + this.phase) * 0.05;
  }
}
