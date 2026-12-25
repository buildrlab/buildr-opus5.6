/**
 * A pair of white-tailed eagles. They turn slowly on broad wings within sight of
 * wherever you are, and every so often one slides down to the sea, takes a fish
 * off the surface with its feet and carries it away.
 */
import * as THREE from 'three';
import type { Rng } from '../../core/rng';
import type { Ctx, GameState, World } from '../../core/types';
import { clamp, damp, smooth, wrapAngle } from '../rig';
import { birdGeometry, birdMaterial } from './plumage';

interface Eagle {
  p: THREE.Vector3;
  v: THREE.Vector3;
  yaw: number;
  roll: number;
  pitch: number;
  flapA: number;
  phase: number;
  legs: number;
  head: number;
  plan: 'soar' | 'line' | 'strike' | 'climb';
  /** Seconds left with the fish. */
  fish: number;
}

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const q = new THREE.Quaternion();
const e = new THREE.Euler(0, 0, 0, 'YXZ');
const m4 = new THREE.Matrix4();
const one = new THREE.Vector3();
const SIZE = 1.15;

export class Eagles {
  readonly object = new THREE.Group();
  readonly pair: Eagle[] = [];
  private geo = birdGeometry('eagle');
  private mat = birdMaterial('eagle');
  private mesh: THREE.InstancedMesh;
  private fish: THREE.Mesh;
  private live = new THREE.InstancedBufferAttribute(new Float32Array(8), 4);
  private move = new THREE.InstancedBufferAttribute(new Float32Array(8), 4);
  private more = new THREE.InstancedBufferAttribute(new Float32Array(8), 4);
  /** The middle of the circle they are turning in. */
  private mid = new THREE.Vector3();
  private midT = 0;
  private callT = 12;
  private huntT: number;
  private readonly prey = new THREE.Vector3();
  private readonly start = new THREE.Vector3();
  private time = 0;
  private placed = false;

  constructor(
    private ctx: Ctx,
    private world: World,
    private rng: Rng,
    private splash: (at: THREE.Vector3, sea: number) => void,
  ) {
    this.geo.setAttribute('aLive', this.live);
    this.geo.setAttribute('aMove', this.move);
    this.geo.setAttribute('aMore', this.more);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, 2);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    const f = new THREE.SphereGeometry(1, 10, 8);
    f.scale(0.045, 0.07, 0.2);
    this.fish = new THREE.Mesh(f, new THREE.MeshStandardMaterial({ color: 0xaebcc6, roughness: 0.25, metalness: 0.4 }));
    this.fish.visible = false;
    this.object.add(this.mesh, this.fish);
    this.huntT = rng.range(35, 60);
    for (let i = 0; i < 2; i++)
      this.pair.push({
        p: new THREE.Vector3(),
        v: new THREE.Vector3(8, 0, 0),
        yaw: 0,
        roll: 0,
        pitch: 0,
        flapA: 0,
        phase: i,
        legs: 0,
        head: 0,
        plan: 'soar',
        fish: 0,
      });
  }

  /** The nearest open water to `c` that is deep enough to hold fish. */
  private water(c: THREE.Vector3, sea: number): boolean {
    const h = this.world.heightAt;
    const turn = this.rng() * 6.283;
    for (let r = 26; r < 230; r += 14)
      for (let i = 0; i < 14; i++) {
        const a = turn + (i / 14) * 6.283;
        const x = c.x + Math.sin(a) * r;
        const z = c.z + Math.cos(a) * r;
        if (h(x, z) > sea - 1.5 || h(x + 9, z) > sea - 0.8 || h(x - 9, z) > sea - 0.8 || h(x, z + 9) > sea - 0.8 || h(x, z - 9) > sea - 0.8)
          continue;
        this.prey.set(x, sea, z);
        return true;
      }
    return false;
  }
  /** One of them goes fishing now, near `at`. */
  hunt(at: THREE.Vector3, sea: number): boolean {
    const b = this.pair[0];
    if (b.plan !== 'soar' || !this.water(at, sea)) return false;
    // Come in along the shore, so that the whole slide is seen from the side.
    const dx = this.prey.x - at.x;
    const dz = this.prey.z - at.z;
    const d = Math.hypot(dx, dz) || 1;
    const s = (b.p.x - this.prey.x) * dz - (b.p.z - this.prey.z) * dx > 0 ? 1 : -1;
    const x = this.prey.x + ((dz * s) / d) * 62 + (dx / d) * 18;
    const z = this.prey.z - ((dx * s) / d) * 62 + (dz / d) * 18;
    this.start.set(x, Math.max(this.world.heightAt(x, z), sea) + 21, z);
    b.plan = 'line';
    return true;
  }

  update(dt: number, st: GameState) {
    this.time += dt;
    const pl = st.player.position;
    const h = this.world.heightAt;
    this.midT -= dt;
    if (!this.placed || this.midT < 0 || this.mid.distanceTo(pl) > 190) {
      // Somewhere ahead of you, not overhead, where a glance upward finds them.
      this.midT = this.rng.range(45, 80);
      const a = st.player.yaw + this.rng.range(-0.7, 0.7);
      const r = this.rng.range(38, 58);
      this.mid.set(pl.x + Math.sin(a) * r, 0, pl.z + Math.cos(a) * r);
      this.mid.y = Math.max(h(this.mid.x, this.mid.z), pl.y, st.tide) + this.rng.range(15, 22);
    }
    this.huntT -= dt;
    if (this.huntT < 0) {
      this.huntT = st.storm < 0.7 && !st.cinematic && this.hunt(pl, st.tide) ? this.rng.range(70, 120) : 15;
    }
    this.pair.forEach((b, i) => {
      if (!this.placed) {
        b.p.copy(this.mid);
        b.p.x += i ? 30 : -30;
      }
      this.fly(b, i, dt, st);
      b.fish = Math.max(0, b.fish - dt);
      e.set(-b.pitch, b.yaw, -b.roll);
      m4.compose(b.p, q.setFromEuler(e), one.setScalar(SIZE));
      this.mesh.setMatrixAt(i, m4);
      const beat = Math.sin(b.phase);
      this.move.setXYZW(
        i,
        0.13 + b.flapA * (0.05 + beat * 0.6),
        -0.06 - b.flapA * Math.cos(b.phase) * 0.4,
        0.12 * smooth(0.25, 0.5, -b.pitch),
        b.head,
      );
      this.live.setXYZW(i, 0.8 - 0.4 * b.flapA, 0.08, -Math.cos(b.phase) * b.flapA, (this.time + i * 2) % 5 < 0.12 ? 0 : 1);
      this.more.setXYZW(i, 0, 0, 1 - b.legs, 0.3 * Math.sin(this.time * 0.5 + i * 2));
      if (i === 0) {
        this.fish.visible = b.fish > 0;
        if (b.fish > 0) {
          this.fish.position.set(0, -0.24, 0.02).applyMatrix4(m4);
          this.fish.quaternion.copy(q);
          this.fish.rotateY(0.25 * Math.sin(this.time * 14) * smooth(20, 26, b.fish));
        }
      }
    });
    this.placed = true;
    this.mesh.instanceMatrix.needsUpdate = this.move.needsUpdate = this.more.needsUpdate = this.live.needsUpdate = true;
    this.callT -= dt;
    if (this.callT < 0) {
      this.callT = this.rng.range(24, 55);
      const b = this.pair[1];
      if (b.p.distanceTo(this.ctx.camera.position) < 170) this.ctx.events.emit('wildlife:call', { kind: 'eagle', position: b.p });
    }
  }

  private fly(b: Eagle, i: number, dt: number, st: GameState) {
    const h = this.world.heightAt;
    let speed = 8.5;
    let steer = 0.85;
    let legs = b.fish > 0 ? 0.45 : 0;
    let head = 0.15;
    if (b.plan === 'line') {
      v.copy(this.start);
      speed = 13;
      steer = 1.1;
      if (Math.hypot(b.p.x - v.x, b.p.z - v.z) < 12) b.plan = 'strike';
    } else if (b.plan === 'strike') {
      const d = Math.hypot(this.prey.x - b.p.x, this.prey.z - b.p.z);
      // A long flat curve that touches the water at one place.
      v.copy(this.prey);
      v.y = st.tide + 0.42 + 20 * smooth(0, 78, d) * smooth(0, 78, d);
      speed = 14.5 - 3 * smooth(14, 2, d);
      steer = 3.4;
      legs = smooth(24, 9, d);
      head = 0.5 * smooth(50, 10, d);
      b.p.y = damp(b.p.y, v.y, 6, dt);
      if (d < 1.6) {
        b.plan = 'climb';
        b.fish = 28;
        this.splash(this.prey, st.tide);
        this.ctx.events.emit('wildlife:call', { kind: 'eagle', position: b.p });
        b.v.y = 1.5;
      }
    } else if (b.plan === 'climb') {
      v.set(b.p.x + Math.sin(b.yaw) * 30, st.tide + 24, b.p.z + Math.cos(b.yaw) * 30);
      steer = 1.4;
      speed = 9.5;
      legs = 0.8;
      if (b.p.y > Math.max(st.tide, h(b.p.x, b.p.z)) + 11) b.plan = 'soar';
    }
    if (b.plan === 'soar') {
      const R = 24 + i * 9;
      const a = Math.atan2(b.p.x - this.mid.x, b.p.z - this.mid.z) + 0.55;
      v.set(this.mid.x + Math.sin(a) * R, this.mid.y + i * 5 + 3 * Math.sin(this.time * 0.13 + i * 2), this.mid.z + Math.cos(a) * R);
    }
    w.subVectors(v, b.p);
    w.multiplyScalar(speed / (w.length() || 1));
    const ox = b.v.x;
    const oz = b.v.z;
    b.v.lerp(w, 1 - Math.exp(-steer * dt));
    if (b.plan === 'strike') b.v.y = clamp(b.v.y, -6, 1);
    b.p.addScaledVector(b.v, dt);
    const floor = Math.max(h(b.p.x, b.p.z), st.tide);
    const room = b.plan === 'strike' ? 0.35 : b.plan === 'climb' ? 0.5 : 9;
    if (b.p.y < floor + room) {
      b.v.y += (floor + room - b.p.y) * 1.6 * dt;
      b.p.y = Math.max(b.p.y, floor + 0.35);
    }
    const turn = wrapAngle(Math.atan2(b.v.x, b.v.z) - Math.atan2(ox, oz)) / Math.max(dt, 1e-3);
    b.yaw = Math.atan2(b.v.x, b.v.z);
    b.roll = damp(b.roll, clamp(turn * 1.15, -0.8, 0.8), 2.4, dt);
    const flat = Math.hypot(b.v.x, b.v.z);
    // Rears back with its feet thrown forward at the last moment.
    b.pitch = damp(b.pitch, Math.atan2(b.v.y, flat) * 0.8 + (b.plan === 'strike' ? 0.5 * legs : 0), 5, dt);
    b.legs = damp(b.legs, legs, 6, dt);
    b.head = damp(b.head, head, 4, dt);
    const work =
      b.plan === 'climb' ? 1 : b.plan === 'strike' ? 0 : b.v.y > 0.9 ? 0.8 : Math.sin(this.time * 0.37 + i * 2.6) > 0.82 ? 0.7 : 0;
    b.flapA = damp(b.flapA, work, 2.6, dt);
    b.phase += dt * (b.plan === 'climb' ? 14 : 11);
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.dispose();
    this.fish.geometry.dispose();
    (this.fish.material as THREE.Material).dispose();
  }
}
