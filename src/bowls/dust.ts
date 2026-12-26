/** What the iron leaves behind it: grit off the road where it lands, bits of grass out of the verge, and a streak while it is fast. */
import * as THREE from 'three';

const PUFFS = 36;
const TAIL = 12;
const M = new THREE.Matrix4();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const ROAD = new THREE.Color(0xb9ab92);
const GRASS = new THREE.Color(0x7d8f4a);
const ALONG = new THREE.Vector3(0, 0, 1);
const TURN = new THREE.Quaternion();

export class Dust {
  readonly object = new THREE.Group();
  private puffs = Array.from({ length: PUFFS }, () => ({ at: new THREE.Vector3(), v: new THREE.Vector3(), t: 9, life: 1, size: 0.1 }));
  private next = 0;
  private cloud: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private tail: THREE.InstancedMesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private trail: THREE.Vector3[] = [];

  constructor() {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d')!;
    const soft = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    soft.addColorStop(0, '#fff');
    soft.addColorStop(0.5, '#fff8');
    soft.addColorStop(1, '#fff0');
    g.fillStyle = soft;
    g.fillRect(0, 0, 32, 32);
    this.cloud = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.5, depthWrite: false }),
      PUFFS,
    );
    this.tail = new THREE.InstancedMesh(
      // One short length of it, along z.
      new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff4d8, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false }),
      TAIL,
    );
    for (let i = 0; i < PUFFS; i++) this.cloud.setColorAt(i, ROAD);
    for (const o of [this.cloud, this.tail]) {
      o.frustumCulled = false;
      o.renderOrder = 12;
      this.object.add(o);
    }
    this.clear();
  }

  clear(): void {
    this.trail.length = 0;
    for (const f of this.puffs) f.t = 9;
    this.object.visible = false;
  }

  /** Knocked up at `at`, mostly the way it is going. `hard` 0..1. */
  burst(at: THREE.Vector3, going: THREE.Vector3, hard: number, road: boolean, rng: () => number): void {
    this.object.visible = true;
    const n = Math.round(4 + 10 * hard);
    for (let i = 0; i < n; i++) {
      const f = this.puffs[this.next];
      this.cloud.setColorAt(this.next, road ? ROAD : GRASS);
      this.next = (this.next + 1) % PUFFS;
      f.at.copy(at);
      f.v.set((rng() - 0.5) * 2.2, 0.5 + rng() * 1.6, (rng() - 0.5) * 2.2).multiplyScalar(0.4 + 0.7 * hard);
      f.v.addScaledVector(going, 0.05 + 0.1 * rng());
      f.t = 0;
      f.life = 0.4 + rng() * 0.5;
      f.size = 0.08 + 0.2 * hard * rng();
    }
    this.cloud.instanceColor!.needsUpdate = true;
  }

  /** `r` is how big the iron is drawn, and `speed` how fast it goes, or 0 when it is not to have a streak. */
  update(dt: number, iron: THREE.Vector3, r: number, speed: number, facing: THREE.Quaternion): void {
    if (!this.object.visible) return;
    if (dt > 0) this.trail.unshift((this.trail.length > TAIL ? this.trail.pop()! : new THREE.Vector3()).copy(iron));
    const go = Math.min(1, Math.max(0, (speed - 7) / 9));
    for (let i = 0; i < TAIL; i++) {
      const [a, b] = [this.trail[i], this.trail[i + 1]];
      const long = a && b ? P.subVectors(b, a).length() : 0;
      const w = long > 1e-4 ? r * 0.7 * (1 - i / TAIL) ** 2 * go : 0;
      if (w) TURN.setFromUnitVectors(ALONG, P.divideScalar(long));
      this.tail.setMatrixAt(i, w ? M.compose(P.addVectors(a, b).multiplyScalar(0.5), TURN, S.set(w, w, long)) : M.makeScale(0, 0, 0));
    }
    this.tail.instanceMatrix.needsUpdate = true;
    this.puffs.forEach((f, i) => {
      f.t += dt;
      const u = f.t / f.life;
      if (u < 1) {
        f.v.multiplyScalar(Math.exp(-3 * dt));
        f.v.y -= 1.2 * dt;
        f.at.addScaledVector(f.v, dt);
      }
      this.cloud.setMatrixAt(i, M.compose(P.copy(f.at), facing, S.setScalar(u < 1 ? f.size * (1 + 3 * u) * Math.min(1, (1 - u) * 2) : 0)));
    });
    this.cloud.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.cloud.material.map?.dispose();
    for (const o of [this.cloud, this.tail]) {
      o.geometry.dispose();
      o.material.dispose();
      o.dispose();
    }
  }
}
