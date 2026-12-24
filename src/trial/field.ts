/** Finds a field for the trial, and builds the post, the hurdles and the pen in it. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rng } from '../core/rng';
import type { Collider, Sites, Spot, World } from '../core/types';
import { grain, timber } from '../game/timber';
import { settle, steady } from '../life/steady';
import { FIELD, GATES, PEN, PEN_RAILS, penGate, wings, type Rail } from './course';

export class Frame {
  constructor(
    readonly x: number,
    readonly z: number,
    readonly yaw: number,
    private s = Math.sin(yaw),
    private c = Math.cos(yaw),
  ) {}
  world(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.x + x * this.c + z * this.s, out.y, this.z - x * this.s + z * this.c);
  }
  local(p: { x: number; z: number }, out: { x: number; z: number }): void {
    const dx = p.x - this.x;
    const dz = p.z - this.z;
    out.x = dx * this.c - dz * this.s;
    out.z = dx * this.s + dz * this.c;
  }
  /** A direction in the world, turned into the field's frame. */
  turn(vx: number, vz: number, out: { vx: number; vz: number }): void {
    out.vx = vx * this.c - vz * this.s;
    out.vz = vx * this.s + vz * this.c;
  }
}

const STEP = 14;
/** The levellest open ground of the right size, not far from a path if it can be had. */
export function findField(world: World): Frame | null {
  const { field }: Sites & { field?: Spot } = world.sites;
  if (field) return new Frame(field.position.x, field.position.z, field.yaw);
  const { heightAt: h, biomeAt } = world;
  const long = FIELD.far - FIELD.back;
  const mid = (FIELD.far + FIELD.back) / 2;
  const paths: THREE.Vector3[] = [];
  for (const p of world.sites.paths) for (let i = 0; i < p.points.length; i += 4) paths.push(p.points[i]);
  const light = world.sites.lighthouses[0].position;
  const { pitch } = world.sites;
  let best: Frame | null = null;
  let least = Infinity;
  for (let gx = -440; gx <= 440; gx += STEP) {
    for (let gz = -440; gz <= 440; gz += STEP) {
      if (h(gx, gz) < 3) continue;
      const biome = biomeAt(gx, gz);
      if (biome !== 'meadow' && biome !== 'moor') continue;
      if (pitch && Math.hypot(gx - pitch.position.x, gz - pitch.position.z) < pitch.length / 2 + long / 2 + 4) continue;
      for (let k = 0; k < 12; k++) {
        const yaw = (k * Math.PI) / 6;
        const f = new Frame(gx - Math.sin(yaw) * mid, gz - Math.cos(yaw) * mid, yaw);
        let steep = 0;
        let n = 0;
        let ok = true;
        for (let u = -FIELD.half; ok && u <= FIELD.half; u += FIELD.half / 3) {
          for (let w = FIELD.back; w <= FIELD.far; w += long / 10) {
            const { x, z } = f.world(u, w, at);
            const slope = Math.hypot(h(x + 2, z) - h(x - 2, z), h(x, z + 2) - h(x, z - 2)) / 4;
            if (slope > 0.3 || h(x, z) < 2.4) {
              ok = false;
              break;
            }
            steep += slope;
            n++;
          }
        }
        if (!ok) continue;
        let near = Infinity;
        for (const p of paths) near = Math.min(near, outside(f, p.x, p.z));
        if (near < 3) continue;
        if (world.colliders.some((c) => outside(f, c.x, c.z) < (c.kind === 'box' ? Math.hypot(c.hx, c.hz) : c.r) + 1)) continue;
        // A trail may cross the field, but not where the pen stands.
        let trail = 0;
        for (let u = -18; u <= 18; u += 3)
          for (let w = 0; w <= 62; w += 3) {
            const { x, z } = f.world(u, w, at);
            if (world.surfaceAt(x, z) === 'shingle') trail += w < 21 ? 4 : 1;
          }
        const walk = light ? Math.hypot(light.x - f.x, light.z - f.z) : 0;
        const score = steep / n + near * 0.0012 + walk * 0.0002 + trail * 0.004;
        if (score < least) {
          least = score;
          best = f;
        }
      }
    }
  }
  return best;
}
const at = new THREE.Vector3();
const l = { x: 0, z: 0 };
/** Metres outside the field's edges, less than nothing when inside. */
function outside(f: Frame, x: number, z: number): number {
  f.local({ x, z }, l);
  return Math.max(Math.abs(l.x) - FIELD.half, l.z - FIELD.far, FIELD.back - l.z);
}

const ASH = new THREE.Color(0xa58a62);
const GREY = new THREE.Color(0x857868);
const col = new THREE.Color();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Field {
  readonly object = new THREE.Group();
  readonly colliders: Collider[] = [];
  private trash: { dispose(): void }[] = [];
  private gate = new THREE.Group();
  private flags: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; gate: number }[] = [];
  private flagRest: Float32Array;
  private hinge = new THREE.Vector3();

  constructor(
    private world: World,
    private frame: Frame,
    private rng: Rng,
    shadows: boolean,
  ) {
    this.object.name = 'trial';
    const parts: THREE.BufferGeometry[] = [];
    const wood = this.keep(timber(0.9));
    // The rails are a pixel wide from the far end of the field.
    const paint = wood.onBeforeCompile;
    wood.onBeforeCompile = (s, renderer) => {
      paint.call(wood, s, renderer);
      s.fragmentShader = steady(s.fragmentShader);
    };
    wood.customProgramCacheKey = () => 'trial-timber';
    for (const r of [...GATES.flatMap(wings), ...PEN_RAILS]) this.hurdle(parts, r, true);
    // The post she stands at, with a crook leaned on it.
    const foot = this.ground(0.75, 0.1, v1).clone();
    parts.push(this.bar(v2.copy(foot).setY(foot.y - 0.3), v3.copy(foot).setY(foot.y + 1.35), 0.062, 0.062, GREY, true));
    parts.push(
      this.bar(v2.copy(foot).add(v3.set(0.28, 0, 0.1)), v3.copy(foot).add(new THREE.Vector3(0.02, 1.25, 0.06)), 0.016, 0.016, ASH),
    );
    this.colliders.push({ kind: 'cylinder', x: foot.x, z: foot.z, r: 0.12, y0: foot.y - 0.3, y1: foot.y + 1.35 });
    const mesh = new THREE.Mesh(this.keep(mergeGeometries(parts)!), wood);
    parts.forEach((p) => p.dispose());

    // The pen's gate swings on its own.
    const shut = penGate(0);
    this.ground(shut.x1, shut.z1, this.hinge);
    const g: THREE.BufferGeometry[] = [];
    this.hurdle(g, shut, false);
    const geo = this.keep(mergeGeometries(g)!);
    g.forEach((p) => p.dispose());
    geo.translate(-this.hinge.x, -this.hinge.y, -this.hinge.z);
    const swing = new THREE.Mesh(geo, wood);
    this.gate.position.copy(this.hinge);
    this.gate.add(swing);
    this.object.add(mesh, this.gate);
    for (const m of [mesh, swing]) m.castShadow = m.receiveShadow = shadows;

    // A pennant on each side of each opening. The next to go through flies orange.
    const flag = this.keep(new THREE.PlaneGeometry(0.62, 0.36, 8, 2).translate(0.31, 0, 0));
    const p = flag.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1 - (p.getX(i) / 0.62) * 0.85));
    this.flagRest = (p.array as Float32Array).slice();
    const poles: THREE.BufferGeometry[] = [];
    const openings = [...GATES, PEN];
    openings.forEach((o, i) => {
      for (const s of [1, -1]) {
        const at = this.ground(o.x - o.nz * s * o.half, o.z + o.nx * s * o.half, v1).clone();
        poles.push(this.bar(at, v2.copy(at).setY(at.y + 2.35), 0.022, 0.022, ASH));
        const m = new THREE.Mesh(
          flag,
          this.keep(settle(new THREE.MeshStandardMaterial({ color: 0xf2ece0, roughness: 0.8, side: THREE.DoubleSide }))),
        );
        m.position.copy(at).setY(at.y + 2.14);
        this.object.add(m);
        this.flags.push({ mesh: m, gate: i });
      }
    });
    const pole = new THREE.Mesh(this.keep(mergeGeometries(poles)!), wood);
    poles.forEach((x) => x.dispose());
    pole.castShadow = shadows;
    this.object.add(pole);
    this.swing(1);
    this.next(-1);
  }

  private keep<T extends { dispose(): void }>(t: T): T {
    this.trash.push(t);
    return t;
  }
  ground(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    this.frame.world(x, z, out);
    out.y = this.world.heightAt(out.x, out.z);
    return out;
  }

  /** A squared length of wood from a to b, or a round one with the bark off. */
  private bar(a: THREE.Vector3, b: THREE.Vector3, w: number, t: number, c: THREE.Color, round = false): THREE.BufferGeometry {
    const d = new THREE.Vector3().subVectors(b, a);
    const g = grain((round ? new THREE.CylinderGeometry(w * 0.9, w * 1.08, d.length(), 14, 1) : new THREE.BoxGeometry(w * 2, d.length(), t * 2)).toNonIndexed());
    g.deleteAttribute('uv');
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    const n = g.attributes.position.count;
    const out = new Float32Array(n * 3);
    col.copy(c).multiplyScalar(0.8 + this.rng() * 0.35);
    for (let i = 0; i < n; i++) col.toArray(out, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(out, 3));
    return g;
  }

  /** Split-ash hurdles, one after another along a line, each following the ground. */
  private hurdle(parts: THREE.BufferGeometry[], r: Rail, solid: boolean): void {
    const long = Math.hypot(r.x2 - r.x1, r.z2 - r.z1);
    const n = Math.max(1, Math.round(long / 2.6));
    for (let i = 0; i < n; i++) {
      const on = (t: number) =>
        this.ground(r.x1 + (r.x2 - r.x1) * ((i + t) / n), r.z1 + (r.z2 - r.z1) * ((i + t) / n), new THREE.Vector3());
      const a = on(0.015);
      const b = on(0.985);
      const up = (p: THREE.Vector3, y: number) => p.clone().setY(p.y + y);
      parts.push(this.bar(up(a, -0.2), up(a, 1.2), 0.04, 0.04, GREY), this.bar(up(b, -0.2), up(b, 1.2), 0.04, 0.04, GREY));
      for (const y of [0.18, 0.4, 0.62, 0.84, 1.06]) {
        const sag = (this.rng() - 0.5) * 0.03;
        parts.push(this.bar(up(a, y + sag), up(b, y - sag), 0.034, 0.014, ASH));
      }
      const m = a.clone().lerp(b, 0.5);
      parts.push(
        this.bar(up(m, 0.12), up(m, 1.12), 0.026, 0.018, ASH),
        this.bar(up(a, 0.16), up(m, 1.05), 0.024, 0.012, ASH),
        this.bar(up(b, 0.16), up(m, 1.05), 0.024, 0.012, ASH),
      );
      if (solid) {
        this.colliders.push({
          kind: 'box',
          x: m.x,
          z: m.z,
          hx: 0.06,
          hz: a.distanceTo(b) / 2,
          yaw: Math.atan2(b.x - a.x, b.z - a.z),
          y0: m.y - 0.4,
          y1: m.y + 1.2,
        });
      }
    }
  }

  /** 0 shut .. 1 swung right out. */
  swing(open: number): void {
    const a = penGate(0);
    const b = penGate(open);
    const turn = Math.atan2(b.x2 - b.x1, b.z2 - b.z1) - Math.atan2(a.x2 - a.x1, a.z2 - a.z1);
    this.gate.rotation.y = turn;
  }

  /** Which opening is next, or -1. */
  next(i: number): void {
    for (const f of this.flags) f.mesh.material.color.setHex(f.gate === i ? 0xff6a14 : 0xf2ece0);
  }

  update(time: number, wind: { x: number; z: number }): void {
    const p = this.flags[0].mesh.geometry.attributes.position;
    const a = p.array as Float32Array;
    const R = this.flagRest;
    for (let i = 0; i < p.count; i++) {
      const u = R[i * 3] / 0.62;
      a[i * 3 + 2] = Math.sin(time * 7 - u * 5) * 0.07 * u;
      a[i * 3 + 1] = R[i * 3 + 1] + Math.sin(time * 5.3 - u * 4) * 0.035 * u - 0.05 * u * u;
    }
    p.needsUpdate = true;
    const yaw = Math.atan2(-wind.z, wind.x || 0.001);
    for (const f of this.flags) f.mesh.rotation.y = yaw;
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}
