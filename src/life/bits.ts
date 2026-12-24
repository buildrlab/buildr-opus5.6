/** Small thrown things: earth from digging, water from a shaken coat, splashes. */
import * as THREE from 'three';

const N = 160;
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const s = new THREE.Vector3();
const p = new THREE.Vector3();

export class Bits {
  readonly mesh: THREE.InstancedMesh;
  private at = new Float32Array(N * 3);
  private vel = new Float32Array(N * 3);
  private life = new Float32Array(N);
  private size = new Float32Array(N);
  private floor = new Float32Array(N);
  private next = 0;
  private alive = 0;
  private geo = new THREE.IcosahedronGeometry(1, 0);
  private mat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  constructor(private rand: () => number) {
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, N);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    m.makeScale(0, 0, 0);
    for (let i = 0; i < N; i++) this.mesh.setMatrixAt(i, m);
    this.mesh.visible = false;
  }
  throw(
    at: THREE.Vector3,
    vx: number,
    vy: number,
    vz: number,
    spread: number,
    size: number,
    color: THREE.Color,
    floor: number,
    life = 1.1,
  ) {
    const i = this.next;
    this.next = (this.next + 1) % N;
    const r = this.rand;
    this.at.set([at.x + (r() - 0.5) * 0.08, at.y, at.z + (r() - 0.5) * 0.08], i * 3);
    this.vel[i * 3] = vx + (r() - 0.5) * spread;
    this.vel[i * 3 + 1] = vy + (r() - 0.5) * spread;
    this.vel[i * 3 + 2] = vz + (r() - 0.5) * spread;
    this.life[i] = life * (0.7 + r() * 0.6);
    this.size[i] = size * (0.5 + r());
    this.floor[i] = floor;
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor!.needsUpdate = true;
    this.alive = 2;
  }
  update(dt: number) {
    if (this.alive <= 0) {
      this.mesh.visible = false;
      return;
    }
    this.alive -= dt;
    this.mesh.visible = true;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0 && this.size[i] === 0) continue;
      const k = i * 3;
      this.life[i] -= dt;
      this.vel[k + 1] -= 9.8 * dt;
      for (let a = 0; a < 3; a++) this.at[k + a] += this.vel[k + a] * dt;
      if (this.at[k + 1] < this.floor[i]) {
        this.at[k + 1] = this.floor[i];
        this.vel[k] *= 0.3;
        this.vel[k + 1] = 0;
        this.vel[k + 2] *= 0.3;
      }
      if (this.life[i] <= 0) this.size[i] = 0;
      const z = this.size[i] * Math.min(1, this.life[i] * 5);
      e.set(this.at[k] * 9, this.at[k + 1] * 14, i);
      m.compose(p.set(this.at[k], this.at[k + 1], this.at[k + 2]), q.setFromEuler(e), s.setScalar(Math.max(0, z)));
      this.mesh.setMatrixAt(i, m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.dispose();
  }
}
