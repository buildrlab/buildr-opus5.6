/** Five lobster pots round the coast, each under a painted float with a flag. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ColliderIndex } from '../core/colliders';
import { clamp, smooth } from '../core/math';
import type { Rng } from '../core/rng';
import { swellAt, type Swell } from '../core/swell';
import type { Ctx, GameState, PotId, World } from '../core/types';

const COLOURS = [0xf26a1b, 0xe8e2d0, 0xd23a2e, 0xf4c030, 0x2f8fb8];
const COUNT = 5;

function paint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = out.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}
const ball = (r: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number, fine = 10) =>
  paint(new THREE.SphereGeometry(r, fine, Math.ceil(fine * 0.7)).scale(sx, sy, sz).translate(x, y, z), color);
function limb(points: number[][], r: number, color: number): THREE.BufferGeometry {
  return paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 10, r, 5), color);
}

function floatGeometry(colour: number): THREE.BufferGeometry {
  return mergeGeometries([
    ball(0.24, 0, 0.06, 0, 1, 0.86, 1, colour, 16),
    paint(new THREE.CylinderGeometry(0.246, 0.246, 0.07, 18).translate(0, 0.07, 0), 0xf3efe2),
    paint(new THREE.CylinderGeometry(0.014, 0.018, 1.5, 6).translate(0, 0.85, 0), 0x5b4a36),
    paint(new THREE.PlaneGeometry(0.42, 0.28, 4, 2).translate(0.22, 1.42, 0), colour),
    paint(new THREE.PlaneGeometry(0.42, 0.28, 4, 2).rotateY(Math.PI).translate(0.22, 1.42, 0), colour),
  ]);
}

/** A creel: hoops over a slatted floor, with netting between. */
function creelGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const wood = 0x8b7048;
  for (let i = 0; i < 5; i++) parts.push(paint(new THREE.BoxGeometry(0.07, 0.025, 0.74).translate(-0.18 + i * 0.09, 0, 0), wood));
  for (const z of [-0.34, 0, 0.34]) {
    parts.push(paint(new THREE.TorusGeometry(0.22, 0.016, 5, 16, Math.PI).scale(1, 1.35, 1).translate(0, 0, z), wood));
    parts.push(paint(new THREE.BoxGeometry(0.48, 0.03, 0.04).translate(0, 0, z), wood));
  }
  const net = 0x2d5a57;
  for (let i = 1; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    parts.push(paint(new THREE.CylinderGeometry(0.006, 0.006, 0.7, 3).rotateX(Math.PI / 2).translate(Math.cos(a) * 0.22, Math.sin(a) * 0.297, 0), net));
  }
  for (let k = 0; k < 9; k++) parts.push(paint(new THREE.TorusGeometry(0.221, 0.005, 3, 12, Math.PI).scale(1, 1.35, 1).translate(0, 0, -0.32 + k * 0.08), net));
  parts.push(limb([[0, 0.3, 0], [0.02, 0.45, 0.02], [0, 0.62, 0]], 0.012, 0xc2a35f));
  return mergeGeometries(parts);
}

const CATCH: Record<PotId, () => THREE.BufferGeometry> = {
  crab: () => {
    const red = 0xa8492a;
    const parts = [ball(0.13, 0, 0.1, 0, 1.25, 0.42, 0.85, red, 16)];
    for (const s of [1, -1]) {
      for (let i = 0; i < 4; i++) parts.push(limb([[s * 0.12, 0.09, -0.07 + i * 0.045], [s * 0.21, 0.15, -0.1 + i * 0.07], [s * 0.27, 0.03, -0.12 + i * 0.09]], 0.011, red));
      parts.push(limb([[s * 0.11, 0.1, 0.08], [s * 0.2, 0.12, 0.13], [s * 0.13, 0.11, 0.2]], 0.021, red), ball(0.045, s * 0.1, 0.11, 0.22, 1, 0.8, 1.5, 0x2a1712));
    }
    return mergeGeometries(parts);
  },
  // A live one is blue, not red.
  lobster: () => {
    const blue = 0x1f3d66;
    const parts = [ball(0.075, 0, 0.09, 0.04, 1, 0.9, 2, blue, 14)];
    for (let i = 0; i < 5; i++) parts.push(ball(0.062 - i * 0.004, 0, 0.09 - i * 0.004, -0.13 - i * 0.055, 1, 0.8, 0.62, blue));
    parts.push(ball(0.06, 0, 0.07, -0.42, 1.5, 0.25, 0.8, 0x35588a));
    for (const s of [1, -1]) {
      parts.push(limb([[s * 0.05, 0.09, 0.14], [s * 0.14, 0.1, 0.2], [s * 0.12, 0.1, 0.3]], 0.018, blue), ball(0.05, s * 0.11, 0.1, 0.38, 0.8, 0.6, 1.9, 0x274b7c));
      parts.push(limb([[s * 0.02, 0.11, 0.18], [s * 0.1, 0.26, 0.32], [s * 0.24, 0.3, 0.12]], 0.004, 0xc0582c));
      for (let i = 0; i < 4; i++) parts.push(limb([[s * 0.05, 0.07, 0.08 - i * 0.04], [s * 0.13, 0.1, 0.08 - i * 0.05], [s * 0.17, 0.0, 0.07 - i * 0.06]], 0.007, blue));
    }
    return mergeGeometries(parts);
  },
  sliotar: () => mergeGeometries([ball(0.07, 0, 0.1, 0, 1, 1, 1, 0xf0ebdc, 18), paint(new THREE.TorusGeometry(0.07, 0.006, 5, 24).rotateX(0.9).translate(0, 0.1, 0), 0x2a211c), paint(new THREE.TorusGeometry(0.07, 0.006, 5, 24).rotateY(1.2).translate(0, 0.1, 0), 0x2a211c)]),
  boot: () => mergeGeometries([
    paint(new THREE.CylinderGeometry(0.062, 0.055, 0.24, 14).translate(0, 0.22, -0.05), 0x1d2320),
    ball(0.068, 0, 0.08, 0.05, 0.92, 0.82, 1.75, 0x1d2320, 14),
    paint(new THREE.BoxGeometry(0.115, 0.03, 0.27).translate(0, 0.02, 0.03), 0x7a5a36),
    paint(new THREE.TorusGeometry(0.063, 0.01, 6, 18).rotateX(Math.PI / 2).translate(0, 0.34, -0.05), 0xcfc7b0),
  ]),
  bottle: () => mergeGeometries([
    paint(new THREE.CylinderGeometry(0.052, 0.052, 0.21, 16).translate(0, 0.14, 0), 0x3f7d58),
    paint(new THREE.CylinderGeometry(0.02, 0.05, 0.07, 16).translate(0, 0.28, 0), 0x3f7d58),
    paint(new THREE.CylinderGeometry(0.018, 0.02, 0.08, 12).translate(0, 0.35, 0), 0x3f7d58),
    paint(new THREE.CylinderGeometry(0.016, 0.014, 0.05, 10).translate(0, 0.405, 0), 0xb98a54),
    paint(new THREE.CylinderGeometry(0.024, 0.024, 0.15, 10).rotateZ(0.12).translate(0.03, 0.14, 0.032), 0xf0e4c4),
  ]),
};

export interface Pot { position: THREE.Vector3; lifted: boolean }

const swell: Swell = { height: 0, slopeX: 0, slopeZ: 0 };
const v = new THREE.Vector3();

export class Pots {
  readonly object = new THREE.Group();
  readonly items: Pot[] = [];
  private floats: THREE.Mesh[] = [];
  private creel: THREE.Mesh;
  private inside: THREE.Mesh;
  private material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  /** 0 under water .. 1 up at the rail. */
  private raised = 0;
  private at: THREE.Vector3 | null = null;
  /** The one whose float is in her hands. */
  private hauling = -1;

  constructor(private ctx: Ctx, private world: World, colliders: ColliderIndex, pier: THREE.Vector3, rng: Rng) {
    const first = Math.atan2(pier.x, pier.z);
    // The first is in sight of the pier, the last on the far side of the island.
    const turns = rng() < 0.5 ? [0.16, 0.75, 1.5, -0.7, -1.9] : [-0.16, -0.75, -1.5, 0.7, 1.9];
    for (const turn of turns) {
      const position = this.place(first + turn, turn, colliders);
      const mesh = new THREE.Mesh(floatGeometry(COLOURS[this.items.length]), this.material);
      mesh.castShadow = ctx.quality !== 'low';
      this.floats.push(mesh);
      this.items.push({ position, lifted: false });
      this.object.add(mesh);
    }
    this.creel = new THREE.Mesh(creelGeometry(), this.material);
    this.inside = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.creel.add(this.inside);
    this.creel.visible = false;
    this.object.add(this.creel);
  }

  /** In from the open sea along a bearing, until there are six metres of water and no rocks near. */
  private place(bearing: number, turn: number, colliders: ColliderIndex): THREE.Vector3 {
    const h = this.world.heightAt;
    for (let nudge = 0; nudge < 12; nudge++) {
      const b = bearing + (nudge % 2 ? 1 : -1) * Math.ceil(nudge / 2) * 0.07;
      for (let r = 660; r > 120; r -= 4) {
        const x = Math.sin(b) * r;
        const z = Math.cos(b) * r;
        if (h(x, z) < -6.5) continue;
        let clear = true;
        for (let k = 0; k < 8 && clear; k++) {
          const px = x + Math.sin(k * 0.785) * 9;
          const pz = z + Math.cos(k * 0.785) * 9;
          clear = h(px, pz) < -2 && colliders.roofAt(px, pz) < -1;
        }
        if (clear) return new THREE.Vector3(x, 0, z);
        break;
      }
    }
    return new THREE.Vector3(Math.sin(bearing) * (560 + turn), 0, Math.cos(bearing) * 560);
  }

  get lifted(): number {
    return this.items.reduce((n, p) => n + (p.lifted ? 1 : 0), 0);
  }

  recall(indexes: number[]): void {
    indexes.forEach((i) => this.items[i] && (this.items[i].lifted = true));
  }

  nearest(from: THREE.Vector3): number {
    let best = 0;
    this.items.forEach((p, i) => {
      if (p.position.distanceToSquared(from) < this.items[best].position.distanceToSquared(from)) best = i;
    });
    return best;
  }

  /** The nearest that has not been up yet. */
  next(from: THREE.Vector3): Pot | null {
    const left = this.items.filter((p) => !p.lifted).sort((a, b) => a.position.distanceToSquared(from) - b.position.distanceToSquared(from));
    return left[0] ?? null;
  }

  /** Show pot number `index` at `at`, with what is in it; null puts it back. */
  show(at: THREE.Vector3 | null, inside: PotId | null = null, index = -1): void {
    this.at = at;
    this.hauling = index;
    if (!inside) return;
    this.inside.geometry.dispose();
    this.inside.geometry = CATCH[inside]();
    // Tall things lie on their sides, or they would stand up through the netting.
    const flat = inside === 'bottle' || inside === 'boot';
    this.inside.position.set(0, flat ? 0.075 : 0.03, flat ? -0.2 : 0);
    this.inside.rotation.set(flat ? Math.PI / 2 : 0, 0, 0);
  }

  /** How far up it has come, 0..1. */
  raise(k: number): void {
    this.raised = clamp(k);
  }

  update(state: GameState): void {
    const eye = this.ctx.camera.position;
    this.items.forEach((pot, i) => {
      const mesh = this.floats[i];
      const { x, z } = pot.position;
      mesh.visible = i !== this.hauling && eye.distanceToSquared(pot.position) < 420 * 420;
      if (!mesh.visible) return;
      swellAt(x, z, state.tide - this.world.heightAt(x, z), state, swell);
      pot.position.y = state.tide + swell.height;
      mesh.position.set(x, pot.position.y, z);
      mesh.rotation.set(swell.slopeZ * 1.4 + Math.sin(state.time * 1.3 + i) * 0.05, Math.atan2(-state.wind.z, state.wind.x), -swell.slopeX * 1.4 + Math.cos(state.time * 1.1 + i * 2) * 0.06);
      // A lifted pot has its flag down, so there is no going back for it by mistake.
      mesh.scale.y = 1;
      if (pot.lifted) mesh.rotation.x += 1.15;
    });
    this.creel.visible = !!this.at;
    if (this.at) {
      v.copy(this.at);
      v.y += -1.2 + 1.55 * smooth(this.raised);
      this.creel.position.copy(v);
      this.creel.rotation.set(Math.sin(state.time * 1.7) * 0.05, state.time * 0.35, Math.cos(state.time * 1.4) * 0.05);
    }
  }
}
