/** A rope halter and two reins, from a pony's nose to the hands of whoever is on its back. */
import * as THREE from 'three';
import { settle } from '../steady';

const RING = 12;
const SPAN = 9;
const SIDES = 4;
const R = 0.0065;
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const t = new THREE.Vector3();
const u = new THREE.Vector3();
const w = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Reins {
  readonly mesh: THREE.Mesh;
  private at: THREE.BufferAttribute;
  private nor: THREE.BufferAttribute;
  private line: THREE.Vector3[] = [];

  constructor() {
    const rows = RING + 1 + 2 * (SPAN + 1);
    for (let i = 0; i < rows; i++) this.line.push(new THREE.Vector3());
    const g = new THREE.BufferGeometry();
    this.at = new THREE.BufferAttribute(new Float32Array(rows * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(rows * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.at);
    g.setAttribute('normal', this.nor);
    const index: number[] = [];
    for (let i = 0; i + 1 < rows; i++) {
      if (i === RING || i === RING + SPAN + 1) continue;
      for (let k = 0; k < SIDES; k++) {
        const p = i * SIDES + k;
        const q = i * SIDES + ((k + 1) % SIDES);
        index.push(p, q, p + SIDES, q, q + SIDES, p + SIDES);
      }
    }
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, settle(new THREE.MeshStandardMaterial({ color: 0x8a6b45, roughness: 0.9, side: THREE.DoubleSide })));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.visible = false;
  }

  /** `halter` is the ring round the nose; the hands are in the world. */
  update(halter: THREE.Vector3[], left: THREE.Vector3, right: THREE.Vector3): void {
    const L = this.line;
    for (let i = 0; i <= RING; i++) L[i].copy(halter[i % RING]);
    for (const s of [0, 1]) {
      // Tied a little below the corners of the mouth.
      const from = halter[s ? RING - 4 : 4];
      const to = s ? right : left;
      const slack = 0.05 + 0.1 * Math.max(0, 1 - from.distanceTo(to));
      for (let i = 0; i <= SPAN; i++) {
        const k = i / SPAN;
        const p = L[RING + 1 + s * (SPAN + 1) + i].lerpVectors(from, to, k);
        p.y -= slack * 4 * k * (1 - k);
      }
    }
    for (let i = 0; i < L.length; i++) {
      const first = i === 0 || i === RING + 1 || i === RING + SPAN + 2;
      const last = i === RING || i === RING + SPAN + 1 || i === L.length - 1;
      a.copy(L[first ? i : i - 1]);
      b.copy(L[last ? i : i + 1]);
      t.subVectors(b, a).normalize();
      u.crossVectors(t, UP);
      if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
      u.normalize();
      w.crossVectors(u, t);
      for (let k = 0; k < SIDES; k++) {
        const g = (k / SIDES) * Math.PI * 2;
        a.copy(u).multiplyScalar(Math.cos(g)).addScaledVector(w, Math.sin(g));
        const j = i * SIDES + k;
        this.nor.setXYZ(j, a.x, a.y, a.z);
        this.at.setXYZ(j, L[i].x + a.x * R, L[i].y + a.y * R, L[i].z + a.z * R);
      }
    }
    this.at.needsUpdate = this.nor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
