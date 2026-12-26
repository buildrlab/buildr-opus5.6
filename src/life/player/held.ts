/** What both her hands are at while she kneels, sits to be questioned, or is being led. In her own space. */
import * as THREE from 'three';
import type { PlayerGesture } from '../../core/types';
import { damp } from '../rig';
import { Hold } from './figure';

/** What she has hold of, in her own space. */
export interface Grasp {
  at: THREE.Vector3;
  along: THREE.Vector3;
  strain: number;
}
const over = new THREE.Vector3();
/** About what two hands can lift: across, high, deep. */
const STONE = { w: 0.13, h: 0.082, d: 0.1 } as const;

/** Grey and rounded, brown where it lay in the ground, with a rag of moss still round its foot: the same stone that lies beside him. */
function stone(): THREE.Mesh {
  const g = new THREE.SphereGeometry(1, 96, 64);
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  const col = new THREE.Color();
  const grey = new THREE.Color(0x77736a);
  const pale = new THREE.Color(0xa39e90);
  const moss = new THREE.Color(0x4a6326);
  const lime = new THREE.Color(0x7c8f3e);
  const earth = new THREE.Color(0x8b7a62);
  const v = new THREE.Vector3();
  // The planes it was split along, worn until they run into one another.
  const cuts = [
    [1, 0.1, 0.12],
    [-1, -0.08, 0.2],
    [0.1, 1, 0.14],
    [-0.06, -1, 0.1],
    [0.14, 0.1, 1],
    [-0.1, 0.16, -1],
    [0.8, 0.9, 0.5],
    [-0.8, 0.8, 0.7],
    [0.7, -0.6, 0.9],
    [-0.9, -0.7, 0.5],
  ].map((q, i) => {
    const l = Math.hypot(q[0], q[1], q[2]);
    return { n: q.map((e) => e / l), at: i < 6 ? 0.94 + 0.05 * Math.sin(i * 4.1) : 1.08 + 0.07 * Math.sin(i * 2.7) };
  });
  const grain = (x: number, y: number, z: number, f: number) =>
    Math.sin(x * f + 1.7 * Math.sin(z * f * 0.61 + 2)) *
    Math.sin(y * f * 1.13 + 1.3 * Math.sin(x * f * 0.47)) *
    Math.sin(z * f * 0.93 + 1.1 * Math.sin(y * f * 0.71 + 1));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const { x, y, z } = v;
    let sum = 0;
    for (const q of cuts) {
      const d = (x * q.n[0] + y * q.n[1] + z * q.n[2]) / q.at;
      if (d > 0) sum += d ** 10;
    }
    const rough = grain(x, y, z, 5) * 0.03 + grain(x, y, z, 13) * 0.014;
    // What lay in the ground is brown, and round its foot, which was in the air once, is a torn edge of moss.
    const torn = 0.2 * grain(x, y, z, 3.7) + 0.16 * grain(x + 2, y, z, 9) + 0.1 * grain(x, y + 1, z, 23);
    const green = THREE.MathUtils.smoothstep(torn - y, 0.16, 0.26);
    const r = sum ** -0.1 * (1 + rough + 0.035 * green);
    p.setXYZ(i, x * r * STONE.w * 0.88, y * r * STONE.h * 0.92, z * r * STONE.d * 0.9);
    col.copy(grey).multiplyScalar(0.92 + 0.5 * grain(x, y, z, 17) + 0.35 * grain(y, z, x, 41));
    if (grain(x + 5, y, z, 7) > 0.3) col.lerp(pale, 0.6);
    col.lerp(earth, 0.6 * THREE.MathUtils.smoothstep(y + torn, 0.05, 0.4) * (0.8 + 0.6 * grain(z, x, y, 19)));
    col.lerp(grain(x, y, z, 29) > 0.1 ? lime : moss, 0.88 * green);
    if (green > 0.3) col.multiplyScalar(0.85 + 0.6 * grain(y, x, z, 53));
    col.toArray(c, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.computeVertexNormals();
  const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  o.castShadow = o.receiveShadow = true;
  o.visible = false;
  return o;
}

export class Hands {
  readonly L = new Hold();
  readonly R = new Hold();
  /** How far they have got to it, 0..1. */
  w = 0;
  private block: THREE.Mesh | null = null;
  private time = 0;
  /** It came away in her hands, and they fly back. */
  private let = false;
  constructor(private root: THREE.Object3D) {}

  update(dt: number, gesture: PlayerGesture, since: number, grasp: Grasp | null = null, meet?: { L: Hold; R: Hold }): void {
    this.time += dt;
    const { L, R, time } = this;
    const on =
      gesture === 'kneel' ||
      gesture === 'stone' ||
      gesture === 'table' ||
      gesture === 'led' ||
      gesture === 'pull' ||
      gesture === 'offer' ||
      gesture === 'creep' ||
      gesture === 'lift' ||
      (gesture === 'meet' && !!meet);
    this.w = damp(this.w, on ? 1 : 0, on ? 6 : gesture === 'none' && this.let ? 16 : 8, dt);
    this.let = !!grasp || (this.let && !on);
    if (this.block) this.block.visible = gesture === 'stone' && this.w > 0.4;
    if (!on) return;
    if (gesture === 'meet') {
      L.copy(meet!.L);
      R.copy(meet!.R);
    } else if (gesture === 'kneel') {
      // The left on the knee that is up, the right down among the grass, moving a little from one thing to the next.
      L.at.set(0.13, 0.6, 0.3);
      L.fingers.set(-0.25, -0.4, 0.85);
      L.palm.set(0, -0.9, -0.4);
      L.pole.set(1, -0.2, -0.6);
      L.spread(0.7);
      R.at.set(-0.13 + 0.035 * Math.sin(time * 0.9), 0.17 + 0.02 * Math.sin(time * 1.7), 0.47 + 0.03 * Math.sin(time * 0.6));
      R.fingers.set(0.15, -0.75, 0.65);
      R.palm.set(0.25, -0.6, -0.7);
      R.pole.set(0.9, -0.2, -0.7);
      R.spread(0.6);
    } else if (gesture === 'stone') {
      this.block ??= this.make();
      // Up off the ground, and turned over a little one way and the other, to see all round it.
      const lift = Math.min(1, since / 0.9);
      const turn = 0.28 * Math.sin(time * 0.8) * lift;
      const y = 0.3 + 0.36 * lift * lift * (3 - 2 * lift);
      for (const S of [1, -1] as const) {
        const h = S > 0 ? L : R;
        h.at.set((STONE.w + 0.004) * S, y - 0.012, 0.44);
        h.fingers.set(-0.3 * S, -0.12 + turn * 0.4, 0.95);
        h.palm.set(-0.92 * S, 0.35, -0.1);
        h.pole.set(1, -0.5, -0.5);
        h.spread(0.72);
      }
      this.block.position.set(0, y, 0.445);
      this.block.rotation.set(turn, 0.15, 0);
    } else if (gesture === 'offer') {
      // One hand held out flat, and not quite steady. The other stays by her side.
      const shake = 0.005 * Math.sin(time * 9.1) + 0.007 * Math.sin(time * 2.2);
      L.at.set(0.25, 0.86, 0.04);
      L.fingers.set(0.05, -1, 0.15);
      L.palm.set(-1, 0, 0.1);
      L.pole.set(0.6, -0.3, -0.9);
      L.spread(0.55);
      R.at.set(-0.1, 1.2 + shake, 0.52);
      R.fingers.set(0.12, -0.05, 1);
      R.palm.set(0, 1, 0.1);
      R.pole.set(0.7, -0.9, -0.2);
      R.spread(0.95);
    } else if (gesture === 'creep') {
      // Out from her sides and a little ahead, palms down, one going up as the other comes down.
      const sway = 0.03 * Math.sin(time * 3.1) + 0.012 * Math.sin(time * 7.3);
      for (const S of [1, -1] as const) {
        const h = S > 0 ? L : R;
        h.at.set(0.37 * S, 1.03 + sway * S, 0.19 - sway * 0.6 * S);
        h.fingers.set(0.55 * S, 0.12, 0.8);
        h.palm.set(-0.05 * S, -1, 0.1);
        h.pole.set(0.8, -0.8, -0.6);
        h.spread(0.85);
      }
    } else if (gesture === 'lift') {
      // Both under the ring, the fingers through it and turned up.
      const shake = grasp ? 0.004 * grasp.strain * Math.sin(time * 33) : 0;
      if (grasp) over.copy(grasp.at);
      else over.set(0, 0.9, 0.42);
      for (const S of [1, -1] as const) {
        const h = S > 0 ? L : R;
        h.at.set(over.x + 0.042 * S, over.y - 0.045 + shake, over.z - 0.06);
        h.fingers.set(-0.22 * S, 0.3, 0.93);
        h.palm.set(0, 0.95, -0.3);
        h.pole.set(0.7, -0.75, -0.6);
        h.spread(0.22);
      }
    } else if (gesture === 'pull' && grasp) {
      // Over the edge of a board, a fist each side of the place, and they go wherever it goes.
      const { at, along, strain } = grasp;
      const way = along.x < 0 ? -1 : 1;
      const shake = 0.004 * strain * Math.sin(time * 29);
      over.set(-along.y * way, along.x * way, 0).normalize();
      for (const S of [1, -1] as const) {
        const h = S > 0 ? L : R;
        h.at
          .copy(at)
          .addScaledVector(along, 0.095 * S * way)
          .addScaledVector(over, 0.028 + shake);
        h.at.z -= 0.045;
        h.fingers.copy(over).multiplyScalar(-0.35).setZ(0.93);
        h.palm.copy(over).multiplyScalar(-0.93).setZ(-0.35);
        h.pole.set(0.9, -0.75, -0.4);
        h.spread(0.12);
      }
    } else if (gesture === 'pull') {
      // Two fists on the edge of the canvas, and a little give in it.
      const give = 0.012 * Math.sin(time * 2.3) + 0.006 * Math.sin(time * 5.7);
      for (const S of [1, -1] as const) {
        const h = S > 0 ? L : R;
        h.at.set(0.2 * S, 0.86 + 0.01 * Math.sin(time * 1.9 + S), 0.4 + give);
        h.fingers.set(-0.1 * S, -0.35, 0.93);
        h.palm.set(-0.15 * S, -0.93, -0.35);
        h.pole.set(1, -0.7, -0.4);
        h.spread(0.25);
      }
    } else if (gesture === 'table') {
      // One hand in the other on the boards, and the thumb that will not keep still.
      const fret = 0.004 * Math.sin(time * 3.1) * (0.5 + 0.5 * Math.sin(time * 0.37));
      L.at.set(0.022, 0.782, 0.53);
      L.fingers.set(-0.8, 0.02, 0.5);
      L.palm.set(-0.1, -0.75, -0.55);
      L.pole.set(1, -0.55, -0.2);
      L.spread(0.42);
      R.at.set(-0.014 + fret, 0.822, 0.54);
      R.fingers.set(0.82, -0.12, 0.45);
      R.palm.set(0.05, -0.85, -0.45);
      R.pole.set(1, -0.55, -0.2);
      R.spread(0.45);
    } else {
      // One wrist held in the other hand, low in front.
      L.at.set(0.03, 0.88, 0.19);
      L.fingers.set(-0.65, -0.65, 0.25);
      L.palm.set(-0.1, -0.1, -1);
      L.pole.set(0.8, -0.4, -0.6);
      L.spread(0.35);
      R.at.set(-0.03, 0.9, 0.215);
      R.fingers.set(0.7, -0.6, 0.2);
      R.palm.set(0.1, -0.1, -1);
      R.pole.set(0.8, -0.4, -0.6);
      R.spread(0.3);
    }
  }
  private make(): THREE.Mesh {
    const o = stone();
    this.root.add(o);
    return o;
  }
  dispose(): void {
    this.block?.geometry.dispose();
    (this.block?.material as THREE.Material | undefined)?.dispose();
  }
}
