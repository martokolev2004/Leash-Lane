import * as THREE from 'three';

/**
 * Visible leash from the walker's hand to the dog's harness.
 * Slack = curved and sagging; tension = straight; warning = taut and trembling.
 * The shape change carries the information, the colour shift only reinforces it.
 */
export class LeashView {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3());
  private readonly base = new THREE.Color(0xb3322a);
  private readonly hot = new THREE.Color(0xff9a3c);

  constructor() {
    this.material = new THREE.MeshStandardMaterial({ color: this.base.clone(), roughness: 0.6, emissive: 0x000000 });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** tension: 0 slack .. 1 at the grip limit; released leashes trail on the ground. */
  update(hand: THREE.Vector3, harness: THREE.Vector3, tension: number, warning: boolean, time: number, released: boolean, trailEnd?: THREE.Vector3): void {
    const a = released && trailEnd ? trailEnd : hand;
    const b = harness;
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dist = a.distanceTo(b);
    const t = Math.max(0, Math.min(1, tension));
    const sag = released ? 0 : (1 - t) * (0.25 + dist * 0.12);
    mid.y -= sag;
    if (released) mid.y = Math.min(mid.y, 0.05);
    if (warning) {
      mid.x += Math.sin(time * 47) * 0.04;
      mid.y += Math.cos(time * 53) * 0.03;
    }
    this.curve.v0.copy(a);
    this.curve.v1.copy(mid);
    this.curve.v2.copy(b);
    const old = this.mesh.geometry;
    this.mesh.geometry = new THREE.TubeGeometry(this.curve, 18, warning ? 0.024 : 0.018, 5, false);
    old.dispose();
    const k = warning ? 0.6 + Math.sin(time * 20) * 0.4 : t * 0.35;
    this.material.color.copy(this.base).lerp(this.hot, k);
    this.material.emissive.setRGB(warning ? 0.25 * k : 0, warning ? 0.08 * k : 0, 0);
  }
}
