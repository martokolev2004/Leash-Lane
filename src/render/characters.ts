import * as THREE from 'three';
import type { DogId } from '../content/dogs';
import { mat } from './materials';

/** Pivoted limb: a group at the joint with a mesh hanging below it. */
function limb(length: number, radius: number, material: THREE.Material): { pivot: THREE.Group; mesh: THREE.Mesh } {
  const pivot = new THREE.Group();
  const geo = new THREE.CapsuleGeometry(radius, Math.max(0.01, length - radius * 2), 3, 7);
  geo.translate(0, -length / 2, 0);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  pivot.add(mesh);
  return { pivot, mesh };
}

function shadowed<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = false;
    }
  });
  return o;
}

export interface PersonLook {
  jacket: number;
  pants: number;
  skin: number;
  hair: number;
  longHair: boolean;
  beard: boolean;
  /** Pedestrians carry no leash. */
  leash: boolean;
}

export const WALKER_LOOK: PersonLook = { jacket: 0x2d6a73, pants: 0x34465e, skin: 0xc99a78, hair: 0x3b2a1e, longHair: false, beard: true, leash: true };

/** A few passers-by. */
export const PEDESTRIAN_LOOKS: PersonLook[] = [
  { jacket: 0x8a3b3b, pants: 0x2b2b30, skin: 0xe0b896, hair: 0x6b4a2a, longHair: true, beard: false, leash: false },
  { jacket: 0x4a5a3a, pants: 0x5a4a3a, skin: 0xb07a58, hair: 0x1e1a16, longHair: false, beard: false, leash: false },
  { jacket: 0xd8c8a8, pants: 0x34465e, skin: 0xd9a884, hair: 0x9a9a9a, longHair: false, beard: true, leash: false },
  { jacket: 0x3a4a7a, pants: 0x222222, skin: 0xc99a78, hair: 0xb08040, longHair: true, beard: false, leash: false },
  { jacket: 0x7a5a8a, pants: 0x4a4a4a, skin: 0x8a5a3a, hair: 0x101010, longHair: true, beard: false, leash: false },
  { jacket: 0xc07a2f, pants: 0x34465e, skin: 0xe8c0a0, hair: 0x4a3a2a, longHair: false, beard: false, leash: false },
];

export interface WalkerPose {
  runPhase: number;
  speed: number;
  /** -1..1 lateral lean (positive = moving right). */
  lean: number;
  duck: number;
  airborne: boolean;
  vy: number;
  /** 0..1, 0 = just hit. */
  stumble: number;
  /** World-space direction (local x/z) the leash hand reaches toward, plus 0..1 tension. */
  leashLocal: THREE.Vector3;
  tension: number;
  warning: boolean;
  /** End reaction. */
  outro: null | { reason: string; t: number };
  /** Walking gait (pedestrians) instead of running. */
  walk?: boolean;
}

/**
 * The adult walker. Stylized low-poly man with a jacket, built so the leash
 * hand position is stable. Dimensions match TUNING.human (1.78 m standing).
 */
export class WalkerModel {
  readonly root = new THREE.Group();
  readonly hand = new THREE.Object3D();
  private readonly hips = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly armL: { shoulder: THREE.Group; elbow: THREE.Group };
  private readonly armR: { shoulder: THREE.Group; elbow: THREE.Group };
  private readonly legL: { hip: THREE.Group; knee: THREE.Group };
  private readonly legR: { hip: THREE.Group; knee: THREE.Group };
  private readonly body = new THREE.Group();

  readonly look: PersonLook;

  constructor(look: PersonLook = WALKER_LOOK) {
    this.look = look;
    const jacket = mat(look.jacket, { rough: 0.7 });
    const jacketDark = mat(new THREE.Color(look.jacket).multiplyScalar(0.8).getHex());
    const jeans = mat(look.pants);
    const skin = mat(look.skin);
    const hair = mat(look.hair);
    const shoe = mat(0xe9e5dc);
    const sole = mat(0x2a2a2a);

    this.root.add(this.body);
    this.body.add(this.hips);
    this.hips.position.y = 0.95;

    // Torso
    this.hips.add(this.torso);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.25), jacket);
    chest.position.y = 0.28;
    this.torso.add(chest);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.22), jacketDark);
    collar.position.y = 0.58;
    this.torso.add(collar);
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.23), jeans);
    pelvis.position.y = -0.02;
    this.hips.add(pelvis);
    const zip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.01), mat(0xcfcfcf));
    zip.position.set(0, 0.28, -0.128);
    this.torso.add(zip);

    // Head
    this.head.position.y = 0.64;
    this.torso.add(this.head);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 7), skin);
    neck.position.y = 0.02;
    this.head.add(neck);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), skin);
    skull.scale.set(0.95, 1.1, 1);
    skull.position.y = 0.15;
    this.head.add(skull);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.122, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairCap.position.y = 0.18;
    hairCap.rotation.x = 0.25;
    this.head.add(hairCap);
    if (look.beard) {
      const beard = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.07, 0.06), hair);
      beard.position.set(0, 0.08, -0.09);
      this.head.add(beard);
    }
    if (look.longHair) {
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.1), hair);
      back.position.set(0, 0.05, 0.08);
      this.head.add(back);
    }
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.04), skin);
    nose.position.set(0, 0.15, -0.12);
    this.head.add(nose);

    // Arms
    const mkArm = (side: number) => {
      const upper = limb(0.3, 0.055, jacket);
      upper.pivot.position.set(side * 0.27, 0.52, 0);
      this.torso.add(upper.pivot);
      const fore = limb(0.27, 0.048, jacket);
      fore.pivot.position.y = -0.3;
      upper.pivot.add(fore.pivot);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 7, 5), skin);
      hand.position.y = -0.29;
      fore.pivot.add(hand);
      return { shoulder: upper.pivot, elbow: fore.pivot, handMesh: hand };
    };
    const l = mkArm(-1);
    const r = mkArm(1);
    this.armL = l;
    this.armR = r;
    r.handMesh.add(this.hand);

    // Legs
    const mkLeg = (side: number) => {
      const thigh = limb(0.46, 0.075, jeans);
      thigh.pivot.position.set(side * 0.1, -0.04, 0);
      this.hips.add(thigh.pivot);
      const shin = limb(0.44, 0.06, jeans);
      shin.pivot.position.y = -0.46;
      thigh.pivot.add(shin.pivot);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.26), shoe);
      foot.position.set(0, -0.44, -0.05);
      shin.pivot.add(foot);
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.025, 0.27), sole);
      s.position.set(0, -0.48, -0.05);
      shin.pivot.add(s);
      return { hip: thigh.pivot, knee: shin.pivot };
    };
    this.legL = mkLeg(-1);
    this.legR = mkLeg(1);
    shadowed(this.root);
  }

  pose(p: WalkerPose, time: number): void {
    const ph = p.runPhase;
    const sw = Math.sin(ph);
    const stride = p.walk ? 0.42 : Math.min(1, p.speed / 7);
    let hipsY = 0.95 - Math.abs(Math.cos(ph)) * (p.walk ? 0.02 : 0.05) * stride;
    let torsoPitch = p.walk ? -0.03 : -0.18 * stride; // lean forward (negative x-rotation tips forward toward -Z)
    let torsoRoll = -p.lean * 0.15;
    let bodyPitch = 0;
    let bodyY = 0;

    // Legs
    let thighL = sw * 0.75 * stride;
    let thighR = -sw * 0.75 * stride;
    let kneeL = Math.max(0, -Math.cos(ph)) * 1.2 * stride + 0.15;
    let kneeR = Math.max(0, Math.cos(ph)) * 1.2 * stride + 0.15;
    let armSwingL = -sw * 0.6 * stride;
    let armSwingR = sw * 0.6 * stride;

    if (p.airborne) {
      thighL = 0.8;
      thighR = 0.25;
      kneeL = 1.3;
      kneeR = 0.7;
      armSwingL = 1.0;
      armSwingR = 0.6;
      torsoPitch = -0.1 + Math.max(-0.2, Math.min(0.2, p.vy * 0.03));
    }

    // Duck: lower the hips and fold forward so the head drops to duck height.
    const dk = p.duck;
    hipsY -= dk * 0.38;
    torsoPitch -= dk * 0.62;
    thighL += dk * 0.9;
    thighR += dk * 0.9;
    kneeL += dk * 1.3;
    kneeR += dk * 1.3;

    // Stumble: pitch and arms out.
    const st = 1 - p.stumble;
    if (st > 0) {
      const wob = Math.sin(time * 22) * st;
      torsoPitch -= st * 0.45;
      torsoRoll += wob * 0.25;
      armSwingL += st * 1.4;
      armSwingR += st * 0.6;
      this.armL.shoulder.rotation.z = -st * 0.9;
    } else this.armL.shoulder.rotation.z = -0.08;

    // End reactions.
    if (p.outro) {
      const t = p.outro.t;
      if (p.outro.reason === 'crash' || p.outro.reason === 'doubleHit') {
        const k = Math.min(1, t / 0.45);
        bodyPitch = -k * 1.35;
        bodyY = Math.sin(Math.min(1, t / 0.3) * Math.PI) * 0.15;
        armSwingL = 2.4 * k;
        armSwingR = 2.2 * k;
        thighL = 0.2;
        thighR = -0.3;
      } else if (p.outro.reason === 'finish') {
        const k = Math.min(1, t / 0.6);
        armSwingL = 2.6 * k;
        thighL *= 1 - k;
        thighR *= 1 - k;
        kneeL = kneeL * (1 - k) + 0.1 * k;
        kneeR = kneeR * (1 - k) + 0.1 * k;
        torsoPitch *= 1 - k;
      } else {
        // Released / lost grip: hands up, catch balance.
        const k = Math.min(1, t / 0.5);
        torsoPitch = torsoPitch * (1 - k) + 0.15 * k;
        armSwingL = 1.2 * k;
        armSwingR = 1.6 * k;
        thighL *= 1 - k;
        thighR *= 1 - k;
        kneeL = kneeL * (1 - k) + 0.1;
        kneeR = kneeR * (1 - k) + 0.1;
      }
    }

    this.body.rotation.x = bodyPitch;
    this.body.position.y = bodyY;
    this.hips.position.y = hipsY;
    this.torso.rotation.x = torsoPitch;
    this.torso.rotation.z = torsoRoll;
    this.head.rotation.x = -torsoPitch * 0.7;
    this.legL.hip.rotation.x = thighL;
    this.legR.hip.rotation.x = thighR;
    this.legL.knee.rotation.x = -kneeL;
    this.legR.knee.rotation.x = -kneeR;
    this.armL.shoulder.rotation.x = armSwingL;
    this.armL.elbow.rotation.x = 0.9;

    // Leash arm: reach toward the dog. Tension straightens the arm.
    const held = this.look.leash && (!p.outro || p.outro.reason === 'finish' || p.outro.reason === 'crash' || p.outro.reason === 'doubleHit');
    if (held) {
      const dir = p.leashLocal;
      const reach = 0.45 + Math.min(1, p.tension) * 0.55;
      const yaw = Math.atan2(dir.x, -dir.z);
      this.armR.shoulder.rotation.x = 0.5 + reach * 0.8 + (p.warning ? Math.sin(time * 40) * 0.08 : 0);
      this.armR.shoulder.rotation.z = Math.max(-0.2, Math.min(1.2, yaw * 0.9 + 0.1));
      this.armR.elbow.rotation.x = (1 - Math.min(1, p.tension)) * 0.8;
      this.torso.rotation.y = Math.max(-0.35, Math.min(0.35, -yaw * 0.25 * Math.min(1, p.tension + 0.3)));
    } else {
      this.armR.shoulder.rotation.x = armSwingR;
      this.armR.shoulder.rotation.z = 0.1;
      this.armR.elbow.rotation.x = 0.6;
      this.torso.rotation.y = 0;
    }
  }
}

// ---------------------------------------------------------------------------

export interface DogPose {
  runPhase: number;
  speed: number;
  /** Head yaw toward the point of interest (radians, positive = right). */
  lookYaw: number;
  attention: number;
  pulling: number;
  sniff: boolean;
  lean: number;
  hop: number;
  outro: null | { reason: string; t: number };
}

interface DogLook {
  scale: number;
  body: number;
  belly: number;
  saddle: number | null;
  head: number;
  muzzle: number;
  ear: number;
  tailTip: number;
  harness: number;
  legLen: number;
  bodyLen: number;
  bodyH: number;
  earStyle: 'mixed' | 'floppy';
  scruffy: boolean;
}

const LOOKS: Record<DogId, DogLook> = {
  // Medium, scruffy, one ear up and one folded.
  mixed: {
    scale: 1.3,
    body: 0x9a7650,
    belly: 0xdcc8a8,
    saddle: null,
    head: 0x9a7650,
    muzzle: 0xdcc8a8,
    ear: 0x5e4630,
    tailTip: 0xdcc8a8,
    harness: 0xc8372d,
    legLen: 0.36,
    bodyLen: 0.72,
    bodyH: 0.28,
    earStyle: 'mixed',
    scruffy: true,
  },
  // Compact tricolour with long floppy ears and a white-tipped tail.
  beagle: {
    scale: 1.35,
    body: 0xc98a45,
    belly: 0xf4efe6,
    saddle: 0x2a221c,
    head: 0xc98a45,
    muzzle: 0xf4efe6,
    ear: 0x9a5f2c,
    tailTip: 0xf4efe6,
    harness: 0x2f6fb3,
    legLen: 0.24,
    bodyLen: 0.58,
    bodyH: 0.24,
    earStyle: 'floppy',
    scruffy: false,
  },
};

export class DogModel {
  readonly root = new THREE.Group();
  /** Leash attachment on the harness. */
  readonly harnessPoint = new THREE.Object3D();
  private readonly body = new THREE.Group();
  private readonly headPivot = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly earL = new THREE.Group();
  private readonly earR = new THREE.Group();
  private readonly tail = new THREE.Group();
  private readonly legs: { hip: THREE.Group; knee: THREE.Group; front: boolean; side: number }[] = [];
  private readonly look: DogLook;

  constructor(readonly id: DogId) {
    const L = (this.look = LOOKS[id]);
    // Stylized: dogs are drawn a little larger than life so body language reads from the raised camera.
    this.root.scale.setScalar(L.scale);
    const coat = mat(L.body);
    const belly = mat(L.belly);
    const headMat = mat(L.head);
    const muzzleMat = mat(L.muzzle);
    const earMat = mat(L.ear);
    const nose = mat(0x1a1a1a, { rough: 0.3 });
    const legY = L.legLen;
    const bodyY = legY + L.bodyH * 0.5;

    this.root.add(this.body);
    this.body.position.y = bodyY;

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(L.bodyH * 0.5, L.bodyLen - L.bodyH, 4, 8), coat);
    torso.rotation.x = Math.PI / 2;
    this.body.add(torso);
    const under = new THREE.Mesh(new THREE.CapsuleGeometry(L.bodyH * 0.38, L.bodyLen - L.bodyH * 1.2, 3, 7), belly);
    under.rotation.x = Math.PI / 2;
    under.position.y = -L.bodyH * 0.16;
    this.body.add(under);
    if (L.saddle !== null) {
      const saddle = new THREE.Mesh(new THREE.CapsuleGeometry(L.bodyH * 0.44, L.bodyLen * 0.55, 3, 7), mat(L.saddle));
      saddle.rotation.x = Math.PI / 2;
      saddle.position.set(0, L.bodyH * 0.14, L.bodyLen * 0.08);
      saddle.scale.set(1.02, 0.85, 1);
      this.body.add(saddle);
    }
    if (L.scruffy) {
      // Tufts of shaggy coat.
      const tuftMat = mat(0x80603f);
      for (let i = 0; i < 9; i++) {
        const t = new THREE.Mesh(new THREE.TetrahedronGeometry(0.07 + (i % 3) * 0.015, 0), i % 2 ? tuftMat : coat);
        t.position.set(((i % 3) - 1) * 0.1, L.bodyH * 0.45, -L.bodyLen * 0.35 + i * 0.09);
        t.rotation.set(i, i * 2, i * 0.5);
        this.body.add(t);
      }
    }
    // Harness
    const harness = new THREE.Mesh(new THREE.TorusGeometry(L.bodyH * 0.53, 0.025, 5, 14), mat(L.harness, { rough: 0.5 }));
    harness.position.z = -L.bodyLen * 0.22;
    this.body.add(harness);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.14), mat(L.harness));
    strap.position.set(0, L.bodyH * 0.52, -L.bodyLen * 0.2);
    this.body.add(strap);
    this.harnessPoint.position.set(0, L.bodyH * 0.58, -L.bodyLen * 0.15);
    this.body.add(this.harnessPoint);

    // Head
    this.headPivot.position.set(0, L.bodyH * 0.35, -L.bodyLen * 0.5);
    this.body.add(this.headPivot);
    this.headPivot.add(this.head);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(L.bodyH * 0.3, L.bodyH * 0.38, 0.2, 7), coat);
    neck.rotation.x = -0.7;
    neck.position.set(0, 0.06, -0.04);
    this.head.add(neck);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(L.bodyH * 0.5, 9, 7), headMat);
    skull.position.set(0, 0.16, -0.1);
    this.head.add(skull);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(L.bodyH * 0.45, L.bodyH * 0.38, L.bodyH * 0.6), muzzleMat);
    muzzle.position.set(0, 0.11, -0.1 - L.bodyH * 0.65);
    this.head.add(muzzle);
    const noseM = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), nose);
    noseM.position.set(0, 0.14, -0.1 - L.bodyH * 0.96);
    this.head.add(noseM);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), nose);
      eye.position.set(sx * L.bodyH * 0.22, 0.2, -0.1 - L.bodyH * 0.4);
      this.head.add(eye);
    }
    if (id === 'beagle') {
      const blaze = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.04), muzzleMat);
      blaze.position.set(0, 0.24, -0.1 - L.bodyH * 0.4);
      this.head.add(blaze);
    }

    // Ears
    for (const [ear, sx] of [
      [this.earL, -1],
      [this.earR, 1],
    ] as const) {
      ear.position.set(sx * L.bodyH * 0.38, 0.24, -0.06);
      this.head.add(ear);
      if (L.earStyle === 'floppy') {
        const e = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.11), earMat);
        e.position.set(sx * 0.02, -0.1, 0);
        ear.add(e);
      } else {
        const up = sx > 0;
        const e = new THREE.Mesh(new THREE.ConeGeometry(0.06, up ? 0.16 : 0.13, 4), earMat);
        e.position.set(0, up ? 0.07 : 0.0, 0);
        if (!up) e.rotation.z = sx * 2.0;
        ear.add(e);
      }
    }

    // Legs
    for (const front of [true, false])
      for (const side of [-1, 1]) {
        const hip = new THREE.Group();
        hip.position.set(side * L.bodyH * 0.32, -L.bodyH * 0.2, (front ? -1 : 1) * L.bodyLen * 0.34);
        this.body.add(hip);
        const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, legY * 0.45, 3, 6), coat);
        upper.position.y = -legY * 0.28;
        hip.add(upper);
        const knee = new THREE.Group();
        knee.position.y = -legY * 0.52;
        hip.add(knee);
        const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, legY * 0.36, 3, 6), id === 'beagle' ? muzzleMat : coat);
        lower.position.y = -legY * 0.24;
        knee.add(lower);
        const paw = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), id === 'beagle' ? muzzleMat : belly);
        paw.position.set(0, -legY * 0.46, -0.02);
        paw.scale.set(1, 0.6, 1.3);
        knee.add(paw);
        this.legs.push({ hip, knee, front, side });
      }

    // Tail
    this.tail.position.set(0, L.bodyH * 0.3, L.bodyLen * 0.5);
    this.body.add(this.tail);
    const tailMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 0.26, 5), coat);
    tailMesh.position.y = 0.12;
    this.tail.add(tailMesh);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 5, 4), mat(L.tailTip));
    tip.position.y = 0.26;
    this.tail.add(tip);
    shadowed(this.root);
  }

  pose(p: DogPose, time: number): void {
    const L = this.look;
    const ph = p.runPhase;
    const gait = Math.min(1, p.speed / 6);
    const sitting = p.outro && p.outro.t > 0.8;
    const sitK = p.outro ? Math.max(0, Math.min(1, (p.outro.t - 0.7) / 0.4)) : 0;

    // Gallop: front and back pairs offset.
    for (const leg of this.legs) {
      const off = (leg.front ? 0 : Math.PI) + (leg.side > 0 ? 0.35 : 0);
      const s = Math.sin(ph + off);
      let hip = s * 0.75 * gait;
      let knee = (leg.front ? -1 : 1) * Math.max(0, Math.cos(ph + off)) * 0.9 * gait;
      if (sitK > 0 && !leg.front) {
        hip = hip * (1 - sitK) + 0.9 * sitK;
        knee = knee * (1 - sitK) + 1.6 * sitK;
      }
      if (sitK > 0 && leg.front) {
        hip *= 1 - sitK;
        knee *= 1 - sitK;
      }
      leg.hip.rotation.x = hip;
      leg.knee.rotation.x = knee;
    }
    const bounce = Math.abs(Math.sin(ph)) * 0.05 * gait;
    this.body.position.y = L.legLen + L.bodyH * 0.5 + bounce + p.hop - sitK * L.legLen * 0.4;
    this.body.rotation.x = Math.sin(ph) * 0.08 * gait + p.pulling * -0.12 + sitK * 0.45 + (p.hop > 0.05 ? -0.2 : 0);
    // Lean into the pull.
    this.body.rotation.z = -p.lean * 0.25 * (0.4 + p.pulling);
    this.body.rotation.y = -p.lookYaw * 0.25 * p.pulling;

    // Head: look toward the interest; nose down when following a scent.
    const lookBack = p.outro && p.outro.reason !== 'finish' && p.outro.reason !== 'crash' && p.outro.reason !== 'doubleHit';
    let yaw = -p.lookYaw * (0.35 + 0.65 * p.attention);
    let pitch = p.sniff ? -0.55 * p.attention : 0.1 * p.attention;
    if (lookBack && sitting) {
      yaw = Math.PI * 0.75;
      pitch = -0.2;
    } else if (sitting) {
      yaw = Math.sin(time * 1.5) * 0.3;
      pitch = 0.25;
    }
    this.headPivot.rotation.y = Math.max(-1.3, Math.min(1.3, yaw - this.body.rotation.y));
    if (lookBack && sitting) this.headPivot.rotation.y = 2.2;
    this.headPivot.rotation.x = pitch + Math.sin(ph * 2) * 0.04 * gait;

    // Ears bounce with the gait; perk up with attention.
    const bob = Math.sin(ph * 2) * 0.25 * gait;
    if (L.earStyle === 'floppy') {
      this.earL.rotation.z = -0.15 + bob * 0.6;
      this.earR.rotation.z = 0.15 - bob * 0.6;
      this.earL.rotation.x = 0.3 * gait;
      this.earR.rotation.x = 0.3 * gait;
    } else {
      this.earR.rotation.x = -0.1 * p.attention + bob * 0.3;
      this.earL.rotation.x = bob;
    }

    // Tail: high and fast when interested.
    const wag = Math.sin(time * (p.attention > 0.5 ? 16 : 9)) * (0.4 + 0.4 * p.attention);
    this.tail.rotation.x = 0.4 + p.attention * 0.5 - sitK * 0.4;
    this.tail.rotation.z = wag;
  }
}
