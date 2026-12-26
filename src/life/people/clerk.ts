/**
 * The county man, who came out in a boat to ask who would leave: Delia's tweed round his shoulders, a bun in his
 * hand on the last night, and in the morning his flat case and a loaf.
 */
import * as THREE from 'three';
import type { AnyId } from '../../story/people';
import { clamp, lerp, smooth } from '../rig';
import { CLOTH } from '../player/wardrobe';
import { bench } from './things';
import type { Pulse } from './clap';
import type { Islander } from './index';

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** From the back of the neck to the edge: height, half width, and how far it stands out before and behind. */
const FALL: readonly (readonly [y: number, wide: number, front: number, back: number])[] = [
  [1.452, 0.098, 0.082, 0.112],
  [1.446, 0.14, 0.108, 0.13],
  [1.418, 0.198, 0.136, 0.146],
  [1.36, 0.246, 0.158, 0.158],
  [1.27, 0.3, 0.18, 0.178],
  [1.16, 0.37, 0.194, 0.206],
  [1.03, 0.424, 0.2, 0.216],
];
/** Where one side lies over the other. */
const CLASP = 1.25;

/** A length of tweed worn as a shawl: over both shoulders and held together on the chest, the ends hanging. A wide check of the cross thread, and two lines of the flecks along the edge. */
export function shawl(colour: number, edge: number, cross = colour) {
  return (bone: (name: string) => number): THREE.BufferGeometry => {
    const [COLS, ROWS] = [96, 40];
    const pos: number[] = [];
    const col: number[] = [];
    const si: number[] = [];
    const sw: number[] = [];
    const idx: number[] = [];
    const [base, dark, weft, c] = [new THREE.Color(colour), new THREE.Color(edge), new THREE.Color(cross), new THREE.Color()];
    const add = (x: number, y: number, z: number, shade: number, trim: number, check = 0) => {
      pos.push(x, y, z);
      c.lerpColors(base, weft, check).lerp(dark, trim).multiplyScalar(shade);
      col.push(c.r, c.g, c.b);
      const ax = Math.abs(x);
      const side = x > 0 ? 'L' : 'R';
      // The arms carry it at the sides; what hangs in front keeps to the chest.
      const arm = smooth(0.1, 0.215, ax) * smooth(1.47, 1.38, y) * lerp(1, 0.45, smooth(0.07, 0.17, z));
      const low = smooth(1.24, 1.05, y);
      si.push(bone('chest'), bone('spine'), bone('arm' + side), 0);
      sw.push((1 - arm) * (1 - low), (1 - arm) * low, arm, 0);
    };
    const at = (u: number, t: number): [number, number, number, number] => {
      const k = Math.min(FALL.length - 1.0001, t * (FALL.length - 1));
      const i = Math.floor(k);
      const [p, q] = [FALL[i], FALL[i + 1]];
      const f = k - i;
      const wide = lerp(p[1], q[1], f);
      const end = smooth(0.74, 1, Math.abs(u));
      // Longer in front, where the ends are, and a little behind.
      const y = lerp(p[0], q[0], f) - t ** 3 * (0.17 * end + 0.07 * smooth(0.5, 0, Math.abs(u)));
      // Open at the throat, closed at the clasp, and parted again below it.
      const over = u > 0 ? -0.022 : 0.012;
      const open = y > CLASP ? lerp(over, 0.066, smooth(CLASP, 1.44, y)) : lerp(over, 0.05, smooth(CLASP, 0.95, y));
      const a = Math.PI - u * (Math.PI - Math.asin(clamp(open / wide, -1, 1)));
      const s = Math.sin(a);
      const n = Math.cos(a);
      // Fuller at the corners than an ellipse: there are arms inside it.
      const r = 1 / (Math.abs(s) ** 2.5 + Math.abs(n) ** 2.5) ** 0.4;
      const gathered = 1 - smooth(0.12, 0, Math.abs(y - CLASP)) * smooth(0.12, 0.05, Math.abs(s * wide)) * smooth(0, 0.4, n);
      const fold = (0.6 * Math.sin(a * 11 + 2.5 * t) + 0.4 * Math.sin(a * 6 + 1.3 - 2 * t)) * gathered;
      const out = r * (1 + (0.075 * fold * t) / (0.4 + r));
      const deep = n > 0 ? lerp(p[2], q[2], f) : lerp(p[3], q[3], f);
      // The left side lies on top.
      return [s * wide * out, y, n * deep * out - 0.01 + (u > 0 ? 0.011 * smooth(0.8, 0.95, u) : 0), fold];
    };
    for (const face of [1, -1]) {
      const first = pos.length / 3;
      for (let j = 0; j <= ROWS; j++)
        for (let i = 0; i <= COLS; i++) {
          const u = (i / COLS) * 2 - 1;
          const [x, y, z, fold] = at(u, j / ROWS);
          const inside = face < 0 ? 0.007 / Math.max(0.1, Math.hypot(x, z)) : 0;
          const line = (v: number, at: number, half: number) => smooth(half + 0.012, half - 0.006, Math.abs(v - at));
          const rim = Math.max(line(j / ROWS, 0.93, 0.028), line(j / ROWS, 0.82, 0.014));
          const across = Math.abs(u) * 6;
          const check =
            0.5 *
            (line((j / ROWS) * 3.4 - Math.floor((j / ROWS) * 3.4), 0.5, 0.2) +
              smooth(0.27, 0.2, Math.abs(across - Math.floor(across) - 0.5)));
          add(x * (1 - inside), y, z * (1 - inside), (face > 0 ? 0.94 : 0.42) + 0.13 * fold * (j / ROWS), 0.9 * rim, check);
          if (!i || !j) continue;
          const k = first + j * (COLS + 1) + i;
          const o = k - COLS - 1;
          if (face > 0) idx.push(o - 1, k - 1, o, o, k - 1, k);
          else idx.push(o - 1, o, k - 1, o, k, k - 1);
        }
    }
    const cloth = new THREE.BufferGeometry();
    cloth.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cloth.setIndex(idx);
    cloth.computeVertexNormals();
    const nor = [...(cloth.attributes.normal.array as Float32Array)];
    cloth.dispose();
    // The warp left long where it was cut from the loom, twisted into tassels.
    for (const e of [1, -1])
      for (let n = 0; n < 15; n++) {
        const u = e * lerp(0.7, 0.995, n / 14);
        const [x0, y0, z0] = at(u - 0.006, 1);
        const [x1, , z1] = at(u + 0.006, 1);
        const long = 0.046 + 0.012 * Math.sin(n * 2.4 + e);
        const first = pos.length / 3;
        for (const [x, y, z] of [
          [x0, y0 + 0.004, z0],
          [x1, y0 + 0.004, z1],
          [lerp(x0, x1, 0.5) + 0.004 * Math.sin(n * 5), y0 - long, lerp(z0, z1, 0.5) + 0.003],
        ]) {
          add(x, y, z, 0.9, n % 3 ? 0 : 0.7);
          const l = Math.hypot(x, z);
          nor.push(x / l, 0, z / l);
        }
        // Seen from either side.
        const way = x1 * z0 - x0 * z1 > 0;
        idx.push(first, way ? first + 2 : first + 1, way ? first + 1 : first + 2);
      }
    const g = new THREE.BufferGeometry();
    const f = (x: number[], size: number) => new THREE.Float32BufferAttribute(x, size);
    g.setAttribute('position', f(pos, 3));
    g.setAttribute('normal', f(nor, 3));
    g.setAttribute('color', f(col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', f(sw, 4));
    g.setAttribute('aKnit', f(new Array(pos.length / 3).fill(CLOTH.tweed), 1));
    g.setIndex(idx);
    return g;
  };
}

/** A currant bun with a bite out of it. The palm is towards +X and the fingers along +Z, as things.teacup has it. */
export const bun = () =>
  bench((keep, m) => {
    const g = keep(new THREE.SphereGeometry(0.036, 44, 32));
    const p = g.attributes.position;
    // Two bites, side by side, as teeth leave them.
    const bites = [new THREE.Vector3(0.006, 0.011, 0.037), new THREE.Vector3(0.009, -0.011, 0.038)];
    const [glaze, side, under, crumb, hole] = [0x5f3115, 0xa87a48, 0xb89a6c, 0xeadcb8, 0xc4a878].map((c) => new THREE.Color(c));
    const c = new THREE.Color();
    const tint = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const up = v.x / 0.036;
      const uneven = 0.5 + 0.5 * Math.sin(v.y * 210 + 2 * Math.sin(v.z * 170)) * Math.sin(v.z * 230 + 1);
      // Dark and shining where the egg was brushed on, paler down the sides, and flat and floury where it sat on the tin.
      if (up > 0) c.copy(side).lerp(glaze, smooth(0.1, 0.75, up + 0.18 * (uneven - 0.5)));
      else c.copy(side).lerp(under, smooth(0, -0.4, up));
      v.x *= v.x > 0 ? 0.78 : 0.42;
      v.multiplyScalar(1 + 0.03 * (uneven - 0.5));
      for (const bite of bites) {
        const d = v.distanceTo(bite);
        if (d >= 0.0185) continue;
        const ragged = 0.0185 + 0.0011 * Math.sin(i * 2.4) + 0.0007 * Math.sin(i * 5.1);
        v.addScaledVector(v.clone().sub(bite).normalize(), ragged - d);
        c.copy(crumb).lerp(hole, 0.55 * (0.5 + 0.5 * Math.sin(i * 3.7)) ** 3);
      }
      p.setXYZ(i, v.x, v.y, v.z);
      c.toArray(tint, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    g.computeVertexNormals();
    const out: THREE.Object3D[] = [new THREE.Mesh(g, m(0xffffff))];
    for (const [y, z] of [
      [0.017, -0.012],
      [-0.012, -0.016],
      [0.004, 0.004],
      [-0.02, 0.006],
      [0.022, 0.01],
      [-0.004, -0.022],
      [0.011, -0.001],
      [-0.013, -0.003],
    ]) {
      const currant = new THREE.Mesh(keep(new THREE.SphereGeometry(0.0032, 7, 5)), m(0x2a1512));
      currant.position.set(0.028 * Math.sqrt(Math.max(0, 1 - (y * y + z * z) / 0.0013)), y, z);
      out.push(currant);
    }
    const whole = new THREE.Group();
    whole.add(...out);
    whole.position.set(0.022, 0.002, 0.034);
    return [whole];
  });

/** A flat brown case for papers, hanging from its handle at 0, its length along Z. */
export const flatCase = () =>
  bench((keep, m) => {
    const [hide, worn, brass] = [m(0x5a3a24), m(0x3d2616), m(0xb08d45)];
    const out: THREE.Object3D[] = [];
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const o = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), mat);
      o.position.set(x, y, z);
      out.push(o);
    };
    box(0.074, 0.27, 0.4, 0, -0.185, 0, hide);
    // The flap over the top and halfway down the outside, with a strap to each lock.
    box(0.08, 0.012, 0.404, 0, -0.047, 0, worn);
    box(0.006, 0.15, 0.396, -0.0395, -0.12, 0, worn);
    for (const z of [-0.11, 0.11]) {
      box(0.007, 0.19, 0.022, -0.043, -0.135, z, hide);
      box(0.009, 0.026, 0.03, -0.0445, -0.2, z, brass);
    }
    for (const z of [-0.196, 0.196]) box(0.078, 0.272, 0.007, 0, -0.185, z, worn);
    const grip = new THREE.CatmullRomCurve3(
      [
        [-0.045, -0.062],
        [-0.022, -0.004],
        [0.022, -0.004],
        [0.045, -0.062],
      ]
        .map(([z, y]) => [z * 1.35, y] as const)
        .map(([z, y]) => new THREE.Vector3(0, y, z)),
    );
    out.push(new THREE.Mesh(keep(new THREE.TubeGeometry(grip, 14, 0.0085, 8)), worn));
    return out;
  });

/** A round of soda bread, cut with a cross and floury, its middle at 0 and its top along +Y. */
export const loaf = () =>
  bench((keep, m) => {
    const g = keep(new THREE.SphereGeometry(1, 40, 24));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const cut = y > 0 ? Math.max(Math.exp(-((x / 0.075) ** 2)), Math.exp(-((z / 0.075) ** 2))) * smooth(0.25, 0.6, y) : 0;
      const lump = 1 + 0.02 * Math.sin(x * 9 + z * 5) + 0.015 * Math.sin(z * 13);
      p.setXYZ(i, x * 0.112 * lump, (y > 0 ? y * 0.06 - 0.017 * cut : Math.max(y, -0.55) * 0.055) * lump, z * 0.112 * lump);
    }
    g.computeVertexNormals();
    const flour = keep(new THREE.SphereGeometry(1, 30, 10, 0, Math.PI * 2, 0, 0.75));
    const q = flour.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const [x, y, z] = [q.getX(i), q.getY(i), q.getZ(i)];
      const cut = Math.max(Math.exp(-((x / 0.075) ** 2)), Math.exp(-((z / 0.075) ** 2)));
      q.setXYZ(i, x * 0.112, y * 0.0612 - 0.02 * cut + 0.0004, z * 0.112);
    }
    flour.computeVertexNormals();
    return [new THREE.Mesh(g, m(0xa8713a)), new THREE.Mesh(flour, m(0xcdaa78))];
  });

/** How long he takes over a mouthful, from one bite to the next. */
const MOUTHFUL = 9.5;

/** His left hand holds the cloth together on his chest. */
function clutch(p: Islander<AnyId>): void {
  const { L } = p.body!.want;
  L.at.set(0.05, 1.235, 0.196);
  L.fingers.set(-0.82, 0.5, 0.05);
  L.palm.set(0, 0.1, -1);
  L.pole.set(0.45, -1, 0.05);
  L.spread(0);
}

/** At the edge of the band, on his third bun, with a foot that would like to and a man who would rather it didn't. */
export function eating(p: Islander<AnyId>, now: number, pulse: Pulse): void {
  const b = p.body!;
  const W = b.want;
  const { R } = W;
  clutch(p);
  const t = (now + p.n * 1.7) % MOUTHFUL;
  const idle = p.talking || p.line > 0;
  const up = idle ? 0 : smooth(0.1, 0.9, t) * smooth(2.2, 1.6, t);
  R.at.set(lerp(-0.15, -0.075, up), lerp(1.13, 1.43, up), lerp(0.27, 0.2, up));
  R.fingers.set(lerp(0.75, 0.5, up), lerp(0.12, 0.62, up), lerp(0.55, -0.38, up));
  R.palm.set(lerp(-0.1, 0.3, up), lerp(0.9, 0.25, up), lerp(-0.3, -0.85, up));
  R.pole.set(0.6, -1, 0);
  R.spread(0.5, 0.45, 0.3);
  W.nod = 0.1 * up;
  // Eyes front for the bite: his head must be where the bun is going.
  if (up > 0.02) b.look = p.eyes.set(p.position.x + Math.sin(p.yaw) * 3, p.position.y + 1.45, p.position.z + Math.cos(p.yaw) * 3);
  b.busyHands = 1;
  b.quick = 7;
  b.glad = 0.35;
  if (!idle) {
    const bite = smooth(0.75, 1.05, t) * smooth(1.5, 1.32, t);
    // Chewing: slower as he goes, and stopping altogether to listen.
    const chew = smooth(1.8, 2.1, t) * smooth(7.4, 6.2, t);
    p.mum = Math.max(0.55 * bite, 0.085 * chew * Math.sin(now * 8.6) ** 2);
    // A good one.
    b.brow = 0.55 * smooth(2.4, 2.8, t) * smooth(4.4, 3.6, t);
  }
  // Two beats of a tap, a third that is hardly one, and then he notices.
  if (pulse.on > 0.05) {
    const { at } = pulse;
    const beat = Math.floor(at) % 12;
    const u = at % 1;
    const lift = beat === 4 ? 0.5 : beat === 5 || beat === 6 ? 1 : beat === 7 ? 0.45 : 0;
    b.kick(-1, 0.055 * lift * pulse.on * smooth(0.05, 0.4, u) * smooth(0.95, 0.65, u));
    const caught = smooth(7.4, 7.9, at % 12) * smooth(10, 9.3, at % 12) * pulse.on * (1 - up);
    W.nod += 0.3 * caught;
    if (caught > 0.4) b.brow = Math.max(b.brow, 0.6);
    W.hips.x += 0.012 * Math.sin((at * Math.PI) / 2) * pulse.on;
  }
}

/** With his case in one hand and Delia's loaf under the other arm, stood on a pier or walking down to it. */
export function laden(p: Islander<AnyId>, now: number): void {
  const b = p.body!;
  const W = b.want;
  const { L, R } = W;
  // Down with the weight of it, and swinging a little with his step.
  const go = clamp(b.speed / 0.9);
  const swing = Math.sin(b.step * Math.PI * 2) * 0.055 * go;
  R.at.set(-0.27, 0.815, 0.02 + swing);
  R.fingers.set(0.05, -1, 0.08);
  R.palm.set(1, 0, 0);
  R.pole.set(0.35, -0.2, -1);
  R.spread(0.02);
  // The loaf sits on his hand, against his chest.
  L.at.set(0.075, 1.05, 0.31);
  L.fingers.set(-0.9, 0.12, 0.25);
  L.palm.set(-0.05, 0.97, 0.12);
  L.pole.set(0.7, -1, -0.45);
  L.spread(0.72, 0.72, 0.9);
  // A shoulder lower on the side of the case.
  W.spine.z = -0.035;
  W.chest.z = -0.02;
  W.spine.x = 0.06;
  b.busyHands = 1;
  b.glad = 0.45 + 0.1 * Math.sin(now * 0.4);
}

/** Case and loaf go where his hands are. */
export function luggage(p: Islander<AnyId>): void {
  const { case: papers, loaf: bread } = p.parts;
  const { L, R } = p.body!.now;
  if (papers?.visible) {
    papers.position.copy(R.at).addScaledVector(R.fingers, 0.008 / R.fingers.length());
    papers.rotation.set((R.at.z - 0.02) * -1.4, 0.04, 0.03);
  }
  if (bread?.visible) {
    v.copy(L.palm).normalize();
    bread.quaternion.setFromUnitVectors(UP, v);
    bread.position.copy(L.at).addScaledVector(v, 0.045).addScaledVector(w.copy(L.fingers).normalize(), 0.025);
  }
}
