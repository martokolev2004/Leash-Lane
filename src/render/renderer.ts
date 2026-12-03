import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import type { DogId } from '../content/dogs';
import type { RunSim } from '../core/sim';
import { DogModel, WalkerModel } from './characters';
import { LeashView } from './leash';
import { WorldView } from './world';

const CAM = TUNING.camera;

/**
 * Draws a RunSim. Gameplay truth lives in the sim; this class only reads it,
 * smoothing the camera and animating bodies for readability.
 */
export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private readonly sun: THREE.DirectionalLight;
  private readonly world = new WorldView();
  private readonly walker = new WalkerModel();
  private dog: DogModel | null = null;
  private readonly leash = new LeashView();
  private sim: RunSim | null = null;
  private time = 0;
  private camHeading = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private shake = 0;
  private humanRun = 0;
  private dogRun = 0;
  private trailEnd = new THREE.Vector3();
  reducedMotion = false;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-label', 'Leash Lane game view');

    const sky = new THREE.Color(0xbcd3e0);
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(0xc9d6dc, 70, 210);

    this.camera = new THREE.PerspectiveCamera(CAM.fov, 1, 0.1, 400);

    const hemi = new THREE.HemisphereLight(0xdbe8f2, 0x6b5a45, 1.25);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -28;
    sc.right = 28;
    sc.top = 28;
    sc.bottom = -28;
    sc.near = 1;
    sc.far = 120;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    this.scene.add(this.world.group, this.walker.root, this.leash.mesh);
    this.resize();
  }

  resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Prepare the scene for a new run. */
  attach(sim: RunSim, dogId: DogId): void {
    this.sim = sim;
    this.world.setRoute(sim.route);
    if (!this.dog || this.dog.id !== dogId) {
      if (this.dog) this.scene.remove(this.dog.root);
      this.dog = new DogModel(dogId);
      this.scene.add(this.dog.root);
    }
    this.shake = 0;
    const p = sim.route.pose(sim.human.s + CAM.headingLookAhead);
    this.camHeading = p.heading;
    this.update(0, true);
  }

  /** Visual reactions to simulation events. */
  onHit(obstacleId: number | undefined, heavy: boolean): void {
    if (obstacleId !== undefined) this.world.knock(obstacleId);
    if (!this.reducedMotion) this.shake = heavy ? 0.5 : 0.25;
  }

  onTreat(id: number): void {
    this.world.hideTreat(id);
  }

  update(dt: number, snap = false): void {
    const sim = this.sim;
    if (!sim || !this.dog) return;
    this.time += dt;
    const route = sim.route;
    const hu = sim.human;
    const dg = sim.dog;

    this.world.update(hu.s, this.time, dt);
    this.world.syncCollected(sim.collected);

    // Walker
    const hw = route.toWorld(hu.s, hu.x, hu.y);
    this.walker.root.position.set(hw.x, hw.y, hw.z);
    const lateralV = hu.vxPlayer + hu.vxLeash;
    const speedNow = sim.ended ? Math.max(0, 1 - sim.outroT / 0.8) * hu.speed : hu.speed;
    this.walker.root.rotation.y = -hw.heading - Math.atan2(lateralV, Math.max(2, speedNow)) * 0.6;
    this.humanRun += dt * speedNow * 1.45;

    // Dog
    const dw = route.toWorld(dg.s, dg.x, dg.y);
    this.dog.root.position.set(dw.x, dw.y, dw.z);
    const dogSpeed = sim.ended ? Math.max(0, 1 - sim.outroT / 1.1) * hu.speed : hu.speed;
    this.dog.root.rotation.y = -dw.heading - Math.atan2(dg.vx, Math.max(2, dogSpeed)) * 0.8;
    this.dogRun += dt * dogSpeed * (sim.dogProfile.id === 'beagle' ? 2.6 : 2.1);

    // Where the dog is looking, relative to its body.
    let lookYaw = 0;
    if (dg.attention > 0.01) {
      const ds = Math.max(1.5, dg.lookS - dg.s);
      lookYaw = Math.atan2(dg.lookX - dg.x, ds);
    }

    const outro = sim.ended ? { reason: sim.ended.reason, t: sim.outroT } : null;
    this.dog.pose(
      {
        runPhase: this.dogRun,
        speed: dogSpeed,
        lookYaw,
        attention: dg.attention,
        pulling: dg.pulling,
        sniff: dg.sniff,
        lean: Math.max(-1, Math.min(1, dg.vx / 3)),
        hop: dg.y,
        outro,
      },
      this.time,
    );
    this.dog.root.updateMatrixWorld(true);
    const harness = new THREE.Vector3();
    this.dog.harnessPoint.getWorldPosition(harness);

    // Leash direction in walker space for the arm pose.
    const toDog = harness.clone().sub(this.walker.root.position);
    const inv = new THREE.Matrix4().copy(this.walker.root.matrixWorld).invert();
    this.walker.root.updateMatrixWorld(true);
    inv.copy(this.walker.root.matrixWorld).invert();
    const local = toDog.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(inv)).normalize();
    const lz = sim.leash;
    const warning = lz.state === 'warning' && !sim.ended;
    this.walker.pose(
      {
        runPhase: this.humanRun,
        speed: speedNow,
        lean: Math.max(-1, Math.min(1, lateralV / 4)),
        duck: hu.duck,
        airborne: !hu.grounded,
        vy: hu.vy,
        stumble: sim.stumbleProgress,
        leashLocal: local,
        tension: sim.ended ? 0.2 : lz.tension,
        warning,
        outro,
      },
      this.time,
    );
    this.walker.root.updateMatrixWorld(true);
    const hand = new THREE.Vector3();
    this.walker.hand.getWorldPosition(hand);
    const released = !!sim.ended && (sim.ended.reason === 'release' || sim.ended.reason === 'lostGrip' || sim.ended.reason === 'snag');
    if (released) {
      if (sim.outroT < 0.05) this.trailEnd.copy(hand);
      // The free end of the leash drops and trails behind the dog.
      const behind = route.toWorld(dg.s - 1.6, dg.x, 0.02);
      this.trailEnd.lerp(new THREE.Vector3(behind.x, 0.02, behind.z), Math.min(1, dt * 6));
    }
    this.leash.update(hand, harness, sim.ended ? 0.1 : lz.tension, warning, this.time, released, this.trailEnd);

    // Camera: raised, trailing, looking ahead along the route.
    const target = route.pose(hu.s + CAM.headingLookAhead).heading;
    let dh = target - this.camHeading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    const k = snap ? 1 : 1 - Math.exp(-dt * 2.5);
    this.camHeading += dh * k;
    const fwd = new THREE.Vector3(Math.sin(this.camHeading), 0, -Math.cos(this.camHeading));
    const midX = (hu.x * 0.65 + dg.x * 0.35) * 0.8;
    const base = route.toWorld(hu.s, midX, 0);
    const desiredPos = new THREE.Vector3(base.x, CAM.height, base.z).addScaledVector(fwd, -CAM.distance);
    const ahead = route.toWorld(hu.s + CAM.lookAhead, midX * 0.7, 0);
    const desiredLook = new THREE.Vector3(ahead.x, CAM.lookHeight, ahead.z);
    const kc = snap ? 1 : 1 - Math.exp(-dt * CAM.followSharpness);
    this.camPos.lerp(desiredPos, kc);
    this.camLook.lerp(desiredLook, snap ? 1 : 1 - Math.exp(-dt * CAM.followSharpness * 1.4));
    // Keep forward distance exact so speed never makes the camera lag behind.
    const along = new THREE.Vector3().subVectors(desiredPos, this.camPos).dot(fwd);
    this.camPos.addScaledVector(fwd, along);
    this.camera.position.copy(this.camPos);
    if (this.shake > 0 && !this.reducedMotion) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.4;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.3;
      this.shake = Math.max(0, this.shake - dt * 1.5);
    }
    this.camera.lookAt(this.camLook);

    // Shadow camera follows the walker.
    const sunOffset = new THREE.Vector3(18, 30, 10);
    this.sun.position.copy(this.walker.root.position).add(sunOffset);
    this.sun.target.position.copy(this.walker.root.position).addScaledVector(fwd, 10);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  /** Idle backdrop for menus: a slow drift along the start of the route. */
  idle(dt: number): void {
    this.update(dt);
  }

  dispose(): void {
    this.world.clear();
    this.renderer.dispose();
  }
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}
