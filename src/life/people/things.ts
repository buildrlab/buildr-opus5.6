/** What they work with. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rods } from '../player/model';
import { bake, flatCap } from '../player/folk';
import type { V3 } from '../sculpt';

type Keep = <T extends { dispose(): void }>(t: T) => T;

export function bench(build: (keep: Keep, m: (c: number) => THREE.Material) => THREE.Object3D[]): THREE.BufferGeometry {
  const scrap: { dispose(): void }[] = [];
  const keep: Keep = (t) => (scrap.push(t), t);
  const g = new THREE.Group();
  g.add(...build(keep, (c) => keep(new THREE.MeshStandardMaterial({ color: c }))));
  const out = bake(g);
  for (const s of scrap) s.dispose();
  return out;
}

/** A fish box, turned over to sit on: 0.46 high. */
export const fishBox = () =>
  bench((keep, m) => {
    const out: THREE.Object3D[] = [];
    const tones = [m(0x6f8a94), m(0x5f7c88), m(0x7d949b)];
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, n: number) => {
      const o = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), tones[n % 3]);
      o.position.set(x, y, z);
      out.push(o);
    };
    for (let i = 0; i < 4; i++) add(0.62, 0.02, 0.095, 0, 0.45, -0.155 + i * 0.103, i);
    for (const z of [-0.2, 0.2]) for (let i = 0; i < 3; i++) add(0.62, 0.125, 0.018, 0, 0.375 - i * 0.14, z, i + (z > 0 ? 1 : 0));
    for (const x of [-0.3, 0.3]) for (let i = 0; i < 3; i++) add(0.018, 0.125, 0.38, x, 0.375 - i * 0.14, 0, i + 1);
    return out;
  });

/** Whether a spot is on the drift log beside the shore fire (drawn in world/places.ts). Whoever sits there needs no stool. */
export function onDriftLog(fires: readonly { bowl: THREE.Vector3; yaw: number; plain?: boolean }[], at: THREE.Vector3): boolean {
  return fires.some((f) => {
    if (!f.plain) return false;
    const [x, z] = [at.x - f.bowl.x, at.z - f.bowl.z];
    const [c, s] = [Math.cos(f.yaw), Math.sin(f.yaw)];
    const [lx, lz] = [x * c - z * s + 2.45, x * s + z * c - 1.35];
    const t = Math.min(1, Math.max(0, (lx * 0.95 - lz * 2.8) / (0.95 ** 2 + 2.8 ** 2)));
    return Math.hypot(lx - 0.95 * t + 0.16 * Math.sin(t * Math.PI), lz + 2.8 * t) < 0.38;
  });
}

/** A creepie: a low stool on three legs, as stood beside every fire. */
export const creepie = () =>
  bench((keep, m) => {
    const rod = rods(keep);
    const [top, leg] = [m(0x6a4a30), m(0x553a26)];
    const seat = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.185, 0.17, 0.045, 22)), top);
    seat.position.y = 0.435;
    const out: THREE.Object3D[] = [seat];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      out.push(rod([Math.sin(a) * 0.1, 0.42, Math.cos(a) * 0.1], [Math.sin(a) * 0.19, -0.04, Math.cos(a) * 0.19], 0.019, leg));
    }
    return out;
  });

/** The same, with a man's cap left on it. */
export const keptStool = () => {
  const stool = creepie();
  const cap = bench((keep) => {
    const g = flatCap(keep, 0x57534a);
    g.position.set(0.01, 0.434, 0);
    g.rotation.set(-0.06, 0.4, 0.03);
    return [g];
  });
  return mergeGeometries([stool, cap]);
};

/** Nóra's good scarf, on whoever she gave it to: twice round the neck and down the front. Modelled where it lies on somebody at rest. */
export const goodScarf = () =>
  bench((keep, m) => {
    const wine = m(0x7c3038);
    const cream = m(0xcdbf9f);
    const out: THREE.Object3D[] = [];
    /** A soft roll along `at`, `wide` by `thick`, with creases running along it. */
    const roll = (
      at: (u: number) => [number, number, number],
      wide: number,
      thick: number,
      n: number,
      colour: THREE.Material,
      seed: number,
    ) => {
      const ROUND = 14;
      const pos: number[] = [];
      const index: number[] = [];
      const p = new THREE.Vector3();
      const q = new THREE.Vector3();
      const along = new THREE.Vector3();
      const side = new THREE.Vector3();
      const outward = new THREE.Vector3();
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        p.set(...at(u));
        along
          .set(...at(Math.min(1, u + 0.01)))
          .sub(q.set(...at(Math.max(0, u - 0.01))))
          .normalize();
        outward.set(p.x, 0, p.z).normalize();
        side.crossVectors(along, outward).normalize();
        outward.crossVectors(side, along).normalize();
        for (let j = 0; j <= ROUND; j++) {
          const a = (j / ROUND) * Math.PI * 2;
          const fold = 1 + 0.16 * Math.sin(a * 5 + seed + 2.2 * Math.sin(u * 9 + seed)) + 0.07 * Math.sin(a * 9 - u * 23);
          q.copy(p)
            .addScaledVector(side, Math.cos(a) * wide * fold)
            .addScaledVector(outward, Math.sin(a) * thick * fold);
          pos.push(q.x, q.y, q.z);
          if (i < n && j < ROUND) {
            const k = i * (ROUND + 1) + j;
            index.push(k, k + 1, k + ROUND + 1, k + 1, k + ROUND + 2, k + ROUND + 1);
          }
        }
      }
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      out.push(new THREE.Mesh(g, colour));
    };
    const loop =
      (y: number, r: number, dip: number) =>
      (u: number): [number, number, number] => {
        const a = u * Math.PI * 2 + 0.5;
        return [Math.sin(a) * r, y - dip * (0.5 + 0.5 * Math.cos(a)), Math.cos(a) * r + 0.012 * Math.max(0, Math.cos(a)) - 0.004];
      };
    roll(loop(1.49, 0.076, 0.026), 0.03, 0.018, 40, wine, 0.4);
    roll(loop(1.464, 0.106, 0.034), 0.054, 0.032, 40, wine, 2.1);
    const tail =
      (x: number, len: number, lean: number, z: number) =>
      (u: number): [number, number, number] => [x + lean * u, 1.43 - len * u, 0.108 + (z - 0.108) * Math.min(1, u * 2.6) ** 0.6];
    const part = (t: (u: number) => [number, number, number], a: number, b: number) => (u: number) => t(a + (b - a) * u);
    for (const [t, seed] of [
      [tail(0.022, 0.27, 0.045, 0.138), 1],
      [tail(-0.004, 0.2, -0.03, 0.134), 3],
    ] as const) {
      roll(part(t, 0, 0.84), 0.034, 0.009, 14, wine, seed);
      roll(part(t, 0.84, 0.9), 0.035, 0.0095, 2, cream, seed);
      roll(part(t, 0.9, 1), 0.034, 0.008, 3, wine, seed);
    }
    return out;
  });

/** The twine from the last knot to the needle: a metre of it along +Y, to be drawn out to whatever length it is. */
export const thread = () => bench((keep, m) => [rods(keep)([0, 0, 0], [0, 1, 0], 0.0028, m(0x3b8270))]);

/** A black beetle, its head to +Z. */
export const beetle = () =>
  bench((keep, m) => {
    const black = m(0x14121a);
    const rod = rods(keep);
    const out: THREE.Object3D[] = [
      orb(keep, black, 0.0065, 0.005, 0.011, 0, 0.006, -0.004),
      orb(keep, black, 0.0045, 0.0036, 0.005, 0, 0.0055, 0.009),
    ];
    for (const s of [1, -1]) {
      for (const z of [-0.008, 0, 0.007]) out.push(rod([0.004 * s, 0.005, z], [0.014 * s, 0, z * 1.8], 0.0008, black));
      out.push(rod([0.002 * s, 0.006, 0.013], [0.007 * s, 0.008, 0.022], 0.0006, black));
    }
    return out;
  });

/** The cloth she wipes the table with, bunched under a hand. */
export const cloth = () =>
  bench((keep, m) => {
    const g = keep(new THREE.SphereGeometry(1, 28, 10));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i));
      const k = 1 + 0.16 * Math.sin(a * 5 + 1) + 0.09 * Math.sin(a * 9);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * (1 + 0.35 * Math.sin(p.getX(i) * 7 + p.getZ(i) * 4)), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    const o = new THREE.Mesh(g, m(0x9fb3c4));
    // Flat under the palm, which is towards +X in a right hand, and out past the fingers.
    g.rotateZ(-Math.PI / 2);
    o.scale.set(0.011, 0.075, 0.095);
    o.position.set(0.03, 0, 0.015);
    return [o];
  });

/** A wooden netting needle, along its own +Y. */
export const needle = () =>
  bench((keep, m) => {
    const rod = rods(keep);
    const wood = m(0xc69a5c);
    const twine = m(0x2e6d5e);
    return [
      rod([0, -0.02, 0], [0, 0.15, 0], 0.006, wood),
      rod([0.004, 0, 0], [0.004, 0.1, 0], 0.0075, twine),
      rod([-0.004, 0, 0], [-0.004, 0.1, 0], 0.0075, twine),
    ];
  });

/** A bit of net gathered up in the fist, with the end of it hanging. */
export const hank = () =>
  bench((keep, m) => {
    // Three sides are plenty for a thread, and there are a great many of them.
    const thread = keep(new THREE.CylinderGeometry(0.0022, 0.0022, 1, 3, 1, true));
    const [p, q, up] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)];
    const line = (from: V3, to: V3, colour: THREE.Material) => {
      const o = new THREE.Mesh(thread, colour);
      q.set(...to).sub(p.set(...from));
      o.scale.y = q.length();
      o.position.copy(p).addScaledVector(q, 0.5);
      o.quaternion.setFromUnitVectors(up, q.normalize());
      return o;
    };
    const [twine, dark] = [m(0x2e6d5e), m(0x24574b)];
    const out: THREE.Object3D[] = [];
    // Nine strands through the hand, spreading below it, each knotted to the one beside it at every second step.
    const at = (i: number, j: number): V3 => {
      const a = ((i + (j % 2) * 0.5) / 9) * Math.PI * 2;
      const wide = 1 + 0.75 * j;
      return [Math.sin(a) * 0.016 * wide, 0.05 - j * 0.052, Math.cos(a) * 0.012 * wide];
    };
    for (let i = 0; i < 9; i++)
      for (let j = 1; j < 6; j++) {
        out.push(line(at(i, j - 1), at(i, j), i % 2 ? twine : dark));
        out.push(line(at(j % 2 ? i + 1 : i - 1, j - 1), at(i, j), twine));
      }
    return out;
  });

/** An old net over the knees and down in a heap in front, for somebody seated at the origin. */
export function net(material: (m: THREE.MeshStandardMaterial) => THREE.MeshStandardMaterial): {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
} {
  const COLS = 40;
  const ROWS = 44;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  // From the lap over the knees, down to the grass, and away in folds.
  const side = new THREE.CatmullRomCurve3(
    (
      [
        [0.69, 0.1],
        [0.735, 0.26],
        [0.7, 0.47],
        [0.5, 0.63],
        [0.2, 0.68],
        [0.045, 0.8],
        [0.05, 1.05],
        [0.02, 1.4],
      ] as const
    ).map(([y, z]) => new THREE.Vector3(0, y, z)),
  );
  const p = new THREE.Vector3();
  for (let r = 0; r <= ROWS; r++) {
    const t = r / ROWS;
    side.getPointAt(t, p);
    const heap = Math.max(0, t - 0.55) / 0.45;
    const half = 0.27 + 0.1 * t + 0.45 * heap;
    for (let c = 0; c <= COLS; c++) {
      const u = (c / COLS) * 2 - 1;
      const fold = Math.sin(u * 15 + t * 4) * 0.02 + Math.sin(u * 8 - t * 9) * 0.02;
      const lie = 0.05 * heap * (1 + Math.sin(u * 11 + t * 17) * Math.sin(t * 23 + u * 3));
      // Between the knees it sags, and past them it hangs.
      const lap = 1 - heap;
      const sag = lap * (-0.012 * Math.exp(-((u / 0.3) ** 2)) - 0.28 * Math.max(0, Math.abs(u) - 0.72) ** 1.2);
      pos.push(
        u * half + heap * Math.sin(t * 9) * 0.08,
        Math.max(0.012, p.y + fold * (0.3 + 0.7 * t) + sag + lie),
        p.z + fold * 0.9 + heap * 0.12 * Math.sin(u * 4 + 1),
      );
      uv.push(u * (0.36 + 0.3 * t) * 15, t * 2.05 * 15);
    }
  }
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c;
      idx.push(a, a + COLS + 1, a + 1, a + 1, a + COLS + 1, a + COLS + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = material(new THREE.MeshStandardMaterial({ color: 0x2f7565, roughness: 0.9, side: THREE.DoubleSide }));
  const before = m.onBeforeCompile;
  m.defines = { USE_UV: '' };
  m.customProgramCacheKey = () => 'islander-net';
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `{
        // Diamonds of twine with a knot at each crossing. Too far off to see them, a haze of the same weight.
        vec2 q = vec2(vUv.x + vUv.y, vUv.x - vUv.y) * 0.5;
        vec2 d = 0.5 - abs(fract(q) - 0.5);
        float w = max(length(fwidth(q)), 1e-4);
        float line = min(d.x, d.y);
        float knot = length(d) - 0.05;
        float net = 1.0 - smoothstep(0.045, 0.045 + w, min(line, knot));
        float grain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
        if (mix(net, 0.45, smoothstep(0.35, 0.9, w)) < mix(0.5, grain, smoothstep(0.2, 0.6, w))) discard;
        diffuseColor.rgb *= 0.8 + 0.35 * sin(vUv.y * 60.0 + vUv.x * 60.0);
      }`,
    );
  };
  return { geometry: g, material: m };
}

const cyl = (keep: Keep, m: THREE.Material, r0: number, r1: number, h: number, x: number, y: number, z: number, sides = 14) => {
  const o = new THREE.Mesh(keep(new THREE.CylinderGeometry(r1, r0, h, sides)), m);
  o.position.set(x, y, z);
  return o;
};
const orb = (keep: Keep, m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
  const o = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 22, 14)), m);
  o.scale.set(sx, sy, sz);
  o.position.set(x, y, z);
  return o;
};

/** Length of the currach and how far it stands off the grass on its trestles. */
export const CURRACH = { half: 2.55, wide: 0.6, keel: 1.06 };
/** A point on her skin: `u` from stern to bow, -1..1, and `a` round from the keel, 1.5 at a gunwale. */
export function hull(u: number, a: number, grow = 1): V3 {
  const { half, wide, keel } = CURRACH;
  // The bow sweeps, the stern is cut off nearly square.
  const end = u > 0 ? 1 - u ** 3.2 : 1 - 0.5 * (-u) ** 7;
  const rise = u > 0 ? 0.3 * u ** 3 : 0.05 * u * u;
  const w = wide * Math.max(0.02, end) ** 0.75;
  const deep = 0.52 * Math.max(0.12, end) ** 0.35;
  return [u * half, keel - rise - (1 - Math.cos(a) ** 0.8) * deep * 1.0 - (1 - grow) * 0.02, Math.sin(a) ** 1 * w * grow];
}
/** Where the tar pot stands, on her own side of the boat, and how high its rim is. */
export const TAR = { x: -1.5, z: -0.92, rim: 0.3 };
/** Upside down on two trestles, to be half tarred by `upturned` in game/timber.ts. Runs along X. */
export function currach(): THREE.BufferGeometry {
  return bench((keep, m) => {
    const out: THREE.Object3D[] = [];
    const bare = new THREE.Color(0x8c7f68);
    const c = new THREE.Color();
    const COLS = 60;
    const ROWS = 45;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    for (const grow of [1, 0.965]) {
      const base = pos.length / 3;
      for (let i = 0; i <= COLS; i++)
        for (let j = 0; j <= ROWS; j++) {
          const u = -1 + (i / COLS) * 1.995;
          const a = ((j / ROWS) * 2 - 1) * 1.5;
          pos.push(...hull(u, a, grow));
          // The outside of her is drawn by `upturned`, which knows it by being brighter than any paint.
          if (grow === 1) c.setRGB(2, 2, 2);
          else c.copy(bare).multiplyScalar(0.35);
          col.push(c.r, c.g, c.b);
        }
      for (let i = 0; i < COLS; i++)
        for (let j = 0; j < ROWS; j++) {
          const p = base + i * (ROWS + 1) + j;
          const q = p + ROWS + 1;
          if (grow === 1) idx.push(p, p + 1, q, q, p + 1, q + 1);
          else idx.push(p, q, p + 1, q, q + 1, p + 1);
        }
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    out.push(new THREE.Mesh(g, m(0xffffff)));
    const rod = rods(keep);
    const ash = m(0xb08a58);
    for (const s of [1, -1]) {
      let last: V3 | null = null;
      for (let i = 0; i <= 16; i++) {
        const p = hull((i / 16) * 1.94 - 0.97, 1.5 * s, 1.03);
        if (last) out.push(rod(last, p, 0.02, ash));
        last = p;
      }
    }
    const grey = m(0x7f776a);
    for (const x of [-1.45, 1.35]) {
      out.push(rod([x, 0.5, -0.62], [x, 0.5, 0.62], 0.035, grey));
      for (const z of [-0.45, 0.45]) for (const k of [-0.2, 0.2]) out.push(rod([x, 0.5, z], [x + k, -0.12, z * 1.25], 0.024, grey));
    }
    // The tar pot, on three stones.
    const iron = m(0x1b1c1e);
    out.push(cyl(keep, iron, 0.13, 0.16, 0.26, TAR.x, 0.17, TAR.z), cyl(keep, m(0x060606), 0.14, 0.14, 0.01, TAR.x, 0.285, TAR.z));
    for (let i = 0; i < 3; i++)
      out.push(orb(keep, m(0x8d8a84), 0.09, 0.06, 0.08, TAR.x + Math.sin(i * 2.1) * 0.14, 0.03, TAR.z + Math.cos(i * 2.1) * 0.14));
    return out;
  });
}

/* Things held in a fist: +Y comes out past the thumb, +Z runs on along the fingers. */
export const brush = () =>
  bench((keep, m) => {
    const rod = rods(keep);
    return [
      rod([0, -0.07, 0], [0, 0.13, 0], 0.012, m(0xa67c4a)),
      cyl(keep, m(0x3a3b3d), 0.024, 0.03, 0.05, 0, 0.155, 0),
      cyl(keep, m(0x0d0c0b), 0.03, 0.024, 0.08, 0, 0.215, 0),
    ];
  });

/** The size and white of a match football, with its seams. */
export const football = () =>
  bench((keep, m) => {
    const g = keep(new THREE.SphereGeometry(0.108, 36, 24));
    const p = g.attributes.position;
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [Math.abs(p.getX(i)), Math.abs(p.getY(i)), Math.abs(p.getZ(i))];
      const most = Math.max(x, y, z);
      // Three strips to each of six faces.
      const seam = Math.min(Math.abs(x - y), Math.abs(y - z), Math.abs(x - z)) < 0.005 && most < 0.0815;
      c.fill(seam ? 0.35 : 0.9, i * 3, i * 3 + 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return [new THREE.Mesh(g, m(0xffffff))];
  });

/** Eyepieces at the origin, looking along +Z. */
export const binoculars = () =>
  bench((keep, m) => {
    const black = m(0x17191b);
    const out: THREE.Object3D[] = [];
    for (const s of [1, -1]) {
      const a = cyl(keep, black, 0.017, 0.02, 0.07, 0.033 * s, 0, 0.035);
      const b = cyl(keep, black, 0.024, 0.027, 0.075, 0.04 * s, 0, 0.105);
      const glass = cyl(keep, m(0x4a6a86), 0.022, 0.022, 0.004, 0.04 * s, 0, 0.144);
      for (const o of [a, b, glass]) o.rotation.x = Math.PI / 2;
      out.push(a, b, glass);
    }
    out.push(orb(keep, black, 0.03, 0.012, 0.03, 0, 0.004, 0.06));
    return out;
  });

/** Open on a palm: +Y is up off the page. */
export const notebook = () =>
  bench((keep, m) => {
    const box = (w: number, h: number, d: number, x: number, y: number, c: number) => {
      const o = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), m(c));
      o.position.set(x, y, 0.03);
      return o;
    };
    const out = [
      box(0.2, 0.006, 0.15, 0, 0.024, 0x274a3a),
      box(0.094, 0.006, 0.14, 0.049, 0.029, 0xf2ecdc),
      box(0.094, 0.006, 0.14, -0.049, 0.029, 0xf2ecdc),
    ];
    for (let i = 0; i < 6; i++) {
      const o = box(0.07, 0.001, 0.003, -0.049, 0.0325, 0x55585e);
      o.position.z = 0.08 - i * 0.018;
      out.push(o);
    }
    return out;
  });

export const pencilStub = () =>
  bench((keep, m) => {
    const rod = rods(keep);
    return [rod([0, -0.03, 0], [0, 0.07, 0], 0.004, m(0xd9a02e)), rod([0, 0.07, 0], [0, 0.082, 0], 0.002, m(0x222222))];
  });

/** A plate of scones, the middle of its foot at 0. */
export const scones = () =>
  bench((keep, m) => {
    const plate = new THREE.Mesh(
      keep(
        new THREE.LatheGeometry(
          [
            [0, 0],
            [0.06, 0],
            [0.105, 0.014],
            [0.108, 0.018],
            [0.06, 0.008],
            [0, 0.007],
          ].map(([x, y]) => new THREE.Vector2(x, y)),
          28,
        ),
      ),
      m(0xe9e4d6),
    );
    const out: THREE.Object3D[] = [plate];
    const crust = m(0xc98f4e);
    const side = m(0xe3c48e);
    for (const [x, y, z] of [
      [-0.036, 0.022, -0.02],
      [0.037, 0.022, -0.018],
      [0.001, 0.022, 0.043],
      [0.004, 0.051, 0.004],
    ]) {
      const body = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.031, 0.033, 0.027, 16)), side);
      const top = new THREE.Mesh(keep(new THREE.SphereGeometry(0.031, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2)), crust);
      body.position.set(x, y, z);
      top.position.set(x, y + 0.0125, z);
      top.scale.y = 0.42;
      out.push(body, top);
    }
    return out;
  });

/** A claw hammer, the grip at 0 and the head along +Y. */
export const hammer = () =>
  bench((keep, m) => {
    const rod = rods(keep);
    const ash = m(0xb58a55);
    const iron = m(0x4b4e52);
    return [
      rod([0, -0.07, 0], [0, 0.21, 0], 0.0135, ash),
      rod([0, 0.215, -0.02], [0, 0.215, 0.062], 0.0125, iron),
      rod([0, 0.215, 0.05], [0, 0.215, 0.07], 0.0165, iron),
      rod([0.007, 0.215, -0.02], [0.013, 0.197, -0.075], 0.006, iron),
      rod([-0.007, 0.215, -0.02], [-0.013, 0.197, -0.075], 0.006, iron),
    ];
  });

/** An envelope, held by its edge. */
export const letter = () =>
  bench((keep, m) => {
    const o = new THREE.Mesh(keep(new THREE.BoxGeometry(0.004, 0.17, 0.11)), m(0xf1e8d2));
    o.position.set(0, 0.06, 0.02);
    const stamp = new THREE.Mesh(keep(new THREE.BoxGeometry(0.005, 0.026, 0.021)), m(0x2f7d4f));
    stamp.position.set(0, 0.125, 0.055);
    const red = new THREE.Mesh(keep(new THREE.BoxGeometry(0.005, 0.004, 0.06)), m(0x3a3a48));
    red.position.set(0, 0.06, 0.01);
    return [o, stamp, red];
  });

/** A postman's bag on its strap, in the body's own space. */
export const satchel = () =>
  bench((keep, m) => {
    const leather = m(0x6b452a);
    const dark = m(0x573620);
    const brass = m(0xa88c48);
    const bag = new THREE.Group();
    const put = (g: THREE.BufferGeometry, mat: THREE.Material) => bag.add(new THREE.Mesh(keep(g), mat));
    const [HIGH, LONG] = [0.25, 0.33];
    /** Half as thick as it is there: fullest low down, where the post has settled, and drawn in at the ends. */
    const half = (u: number, v: number) =>
      (0.024 + 0.03 * Math.sin(Math.PI * Math.min(1, 0.16 + 0.62 * (1 - v)))) * (1 - 0.42 * u ** 4) + 0.0035 * Math.sin(u * 4 + v * 5);
    /** A sheet from numbers across and down to a place. It is seen from the side +x is on, or with `back` from the other. */
    const sheet = (nu: number, nv: number, at: (u: number, v: number) => [number, number, number], back = false) => {
      const g = new THREE.PlaneGeometry(1, 1, nu, nv);
      const q = g.attributes.position;
      for (let i = 0; i < q.count; i++) q.setXYZ(i, ...at(q.getX(i) * 2, q.getY(i) + 0.5));
      if (back) {
        const ix = g.index!.array;
        for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
      }
      g.computeVertexNormals();
      return g;
    };
    /** Its outline: the bottom corners are round, and the top sags in the middle. */
    const place = (u: number, v: number): [number, number] => {
      const low = 1 - 0.13 * Math.max(0, 1 - v * 4) ** 2;
      const y = v * HIGH - HIGH / 2 - (1 - u * u) * 0.012 * v + 0.028 * Math.abs(u) ** 5 * (1 - v);
      return [y, (-u * low * LONG) / 2];
    };
    for (const side of [1, -1])
      put(
        sheet(
          18,
          12,
          (u, v) => {
            const [y, z] = place(u, v);
            // The two sides are sewn together at the ends and the bottom.
            const seam = Math.min(1, (1 - Math.abs(u)) * 7) * Math.min(1, v * 7);
            return [side * half(u, v) * Math.sqrt(seam), y, z];
          },
          side < 0,
        ),
        leather,
      );
    // The flap goes over the top from behind and most of the way down the front.
    const reach = 0.72;
    put(
      sheet(18, 16, (u, w) => {
        const down = (1 - w) * (reach + 0.18) - 0.18;
        const wide = 1.03 - 0.1 * Math.max(0, (down - reach + 0.16) / 0.16) ** 2;
        const [y, z] = place(u * wide, 1 - Math.max(0, down));
        const thick = half(u, 1 - Math.max(0, down)) + 0.006;
        if (down < 0) {
          const a = (down / -0.18) * Math.PI;
          return [Math.cos(a) * thick, y + 0.016 * Math.sin(a), z];
        }
        return [thick + 0.003 * down, y - 0.012 * u ** 4 * down, z];
      }),
      dark,
    );
    // Two straps down over it, each with its buckle.
    for (const z of [-0.085, 0.085]) {
      const u = (-z * 2) / LONG;
      put(
        sheet(2, 12, (k, w) => {
          const v = 0.98 - (1 - w) * 0.8;
          return [half(u, v) + 0.0125, place(u, v)[0], z - k * 0.0085];
        }),
        leather,
      );
      const buckle = new THREE.TorusGeometry(0.0125, 0.0022, 6, 4).rotateZ(Math.PI / 4).rotateY(Math.PI / 2);
      put(buckle.translate(half(u, 0.33) + 0.0155, place(u, 0.33)[0], z), brass);
    }
    // Two or three long envelopes that would not go down.
    for (const [x, z, up, tilt] of [
      [-0.008, -0.045, 0.034, 0.05],
      [0.002, 0.03, 0.026, -0.07],
      [0.01, 0.075, 0.018, 0.03],
    ]) {
      const g = new THREE.BoxGeometry(0.0025, 0.09, 0.15).rotateX(tilt);
      put(g.translate(x - 0.028, HIGH / 2 - 0.045 + up, z), m(z > 0.05 ? 0xb99b6b : 0xd6cdb8));
    }
    // What it hangs by, from each end up to the strap over his shoulder.
    for (const e of [1, -1])
      put(
        sheet(2, 8, (k, w) => [
          -0.02 - 0.055 * w ** 1.5 + k * 0.004,
          HIGH / 2 - 0.03 + 0.12 * w,
          e * (LONG / 2 - 0.004 - 0.075 * w) - k * 0.013,
        ]),
        dark,
      );
    bag.position.set(0.262, 0.86, 0.0);
    bag.rotation.z = 0.07;
    return [bag];
  });

/** A round table with a cloth, cups for more people than there are, and a plate of scones. 0.72 high. */
/** Where her six cups stand on it, from the middle. */
export const CUPS = Array.from({ length: 6 }, (_, i) => ({ x: Math.sin(i * 1.047 + 0.4) * 0.32, z: Math.cos(i * 1.047 + 0.4) * 0.32 }));
export const teaTable = () =>
  bench((keep, m) => {
    const cloth = m(0xf3eee0);
    const wood = m(0x6d4a2c);
    const white = m(0xf7f5ee);
    const blue = m(0x37639a);
    const tea = m(0x7a3f16);
    const out: THREE.Object3D[] = [cyl(keep, cloth, 0.47, 0.46, 0.012, 0, 0.72, 0, 40), cyl(keep, wood, 0.05, 0.04, 0.7, 0, 0.35, 0)];
    // The cloth falls in folds.
    const skirt = keep(new THREE.CylinderGeometry(0.462, 0.5, 0.2, 60, 3, true));
    const p = skirt.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i));
      const k = 1 + 0.045 * Math.sin(a * 11) * (0.5 - p.getY(i) / 0.2);
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    skirt.computeVertexNormals();
    const fall = new THREE.Mesh(skirt, cloth);
    fall.position.y = 0.625;
    out.push(fall);
    for (let i = 0; i < 3; i++) {
      const foot = cyl(keep, wood, 0.022, 0.03, 0.34, Math.sin(i * 2.094) * 0.14, 0.05, Math.cos(i * 2.094) * 0.14, 8);
      foot.rotation.set(Math.cos(i * 2.094) * 1.2, 0, -Math.sin(i * 2.094) * 1.2);
      out.push(foot);
    }
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047 + 0.4;
      const x = Math.sin(a) * 0.32;
      const z = Math.cos(a) * 0.32;
      out.push(
        cyl(keep, white, 0.03, 0.066, 0.01, x, 0.732, z, 20),
        cyl(keep, white, 0.022, 0.039, 0.055, x, 0.765, z, 18),
        cyl(keep, blue, 0.0395, 0.04, 0.006, x, 0.788, z, 18),
        cyl(keep, tea, 0.035, 0.035, 0.002, x, 0.7925, z, 16),
      );
      const ear = new THREE.Mesh(keep(new THREE.TorusGeometry(0.014, 0.0035, 6, 12)), white);
      ear.position.set(x + Math.sin(a + 1.3) * 0.043, 0.768, z + Math.cos(a + 1.3) * 0.043);
      ear.rotation.y = a + 1.3 - Math.PI / 2;
      out.push(ear);
    }
    out.push(cyl(keep, white, 0.06, 0.12, 0.012, 0, 0.734, 0, 28));
    for (let i = 0; i < 5; i++)
      out.push(
        orb(
          keep,
          m(i % 2 ? 0xd9a45a : 0xc98f48),
          0.036,
          0.026,
          0.036,
          i < 4 ? Math.sin(i * 1.57) * 0.05 : 0,
          i < 4 ? 0.758 : 0.795,
          i < 4 ? Math.cos(i * 1.57) * 0.05 : 0,
        ),
      );
    return out;
  });

/** One of Delia's cups, held by its ear: two fingers are through it, round the origin, and the cup is beyond them. */
export const teacup = () =>
  bench((keep, m) => {
    const white = m(0xf7f5ee);
    const [x, y, z] = [0, 0.01, 0.083];
    const ear = new THREE.Mesh(keep(new THREE.TorusGeometry(0.021, 0.0042, 7, 20)), white);
    ear.position.set(x, y - 0.003, 0.026);
    ear.rotation.y = Math.PI / 2;
    ear.scale.x = 1.3;
    return [
      cyl(keep, white, 0.022, 0.039, 0.055, x, y, z, 24),
      cyl(keep, m(0x37639a), 0.0395, 0.04, 0.006, x, y + 0.023, z, 24),
      cyl(keep, m(0x7a3f16), 0.035, 0.035, 0.002, x, y + 0.0275, z, 18),
      ear,
    ];
  });

/** Held by its handle: the pot is ahead of the fist, its spout further still. */
export const teapot = () =>
  bench((keep, m) => {
    const brown = m(0x5c2a14);
    // Round-bellied on a small foot, with a lid that sits down into the neck.
    const belly = new THREE.LatheGeometry(
      (
        [
          [0.0001, -0.078],
          [0.05, -0.078],
          [0.052, -0.07],
          [0.073, -0.052],
          [0.087, -0.02],
          [0.086, 0.012],
          [0.072, 0.042],
          [0.053, 0.06],
          [0.052, 0.066],
          [0.046, 0.07],
          [0.03, 0.08],
          [0.01, 0.085],
          [0.007, 0.09],
          [0.0125, 0.099],
          [0.008, 0.106],
          [0.0001, 0.108],
        ] as const
      ).map(([r, y]) => new THREE.Vector2(r, y)),
      28,
    ).translate(0, 0, 0.135);
    const line = new THREE.CatmullRomCurve3(
      [
        [-0.035, 0.205],
        [-0.022, 0.235],
        [0.012, 0.253],
        [0.042, 0.262],
        [0.056, 0.279],
      ].map(([y, z]) => new THREE.Vector3(0, y, z)),
    );
    // Wide where it leaves the pot, and narrow at the lip.
    const spout = new THREE.TubeGeometry(line, 14, 1, 12);
    const at = spout.attributes.position;
    const mid = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      const t = Math.floor(i / 13) / 14;
      line.getPointAt(t, mid);
      v.fromBufferAttribute(at, i)
        .sub(mid)
        .multiplyScalar(0.0235 - 0.0145 * Math.sqrt(t))
        .add(mid);
      at.setXYZ(i, v.x, v.y, v.z);
    }
    spout.computeVertexNormals();
    const out: THREE.Object3D[] = [new THREE.Mesh(keep(belly), brown), new THREE.Mesh(keep(spout), brown)];
    const ear = new THREE.Mesh(keep(new THREE.TorusGeometry(0.043, 0.0075, 8, 22)), brown);
    ear.rotation.y = Math.PI / 2;
    ear.scale.set(0.85, 1.12, 1);
    ear.position.set(0, 0.002, 0.032);
    out.push(ear);
    // No band of cream round it: held low in a picture, it was a football.
    out.push(cyl(keep, m(0x2f1409), 0.0528, 0.0528, 0.002, 0, 0.0655, 0.135, 28));
    return out;
  });

const mackerel = (keep: Keep, m: (c: number) => THREE.Material) => {
  const g = new THREE.Group();
  const back = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 10, 7).scale(0.125, 0.026, 0.03)), m(0x35656b));
  const belly = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 10, 7).scale(0.121, 0.026, 0.029)), m(0xe3ebec));
  belly.position.set(0, -0.007, 0.004);
  const tail = new THREE.Mesh(keep(new THREE.ConeGeometry(0.032, 0.05, 4).scale(1, 1, 0.25).rotateZ(-Math.PI / 2)), m(0x4b6d70));
  tail.position.x = -0.135;
  g.add(back, belly, tail);
  return g;
};
/** The morning's catch in a shallow box, and the one on top of it by itself. */
export const fishTray = () =>
  bench((keep, m) => {
    const wood = m(0x8a7a5e);
    const out: THREE.Object3D[] = [];
    const add = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), wood);
      o.position.set(x, y, z);
      out.push(o);
    };
    add(0.5, 0.02, 0.32, 0, 0.03, 0);
    for (const z of [-0.16, 0.16]) add(0.52, 0.13, 0.016, 0, 0.075, z);
    for (const x of [-0.255, 0.255]) add(0.016, 0.13, 0.32, x, 0.075, 0);
    for (let i = 0; i < 9; i++) {
      const f = mackerel(keep, m);
      f.position.set(((i % 3) - 1) * 0.045, 0.07 + 0.032 * Math.floor(i / 4), -0.105 + 0.07 * (i % 4));
      f.rotation.set(0.2 * Math.sin(i * 5), 0.35 * Math.sin(i * 2.4) + (i % 2 ? Math.PI : 0), 0.08 * Math.sin(i * 3));
      out.push(f);
    }
    return out;
  });
export const oneFish = () => bench((keep, m) => [mackerel(keep, m)]);

/** A referee's whistle on a bootlace round the neck. Modelled where it hangs when he stands. */
export const whistle = () =>
  bench((keep, m) => {
    const lace = new THREE.CatmullRomCurve3(
      [
        [-0.062, 1.44, 0.03],
        [-0.055, 1.385, 0.098],
        [-0.036, 1.3, 0.142],
        [0, 1.2, 0.166],
        [0.036, 1.3, 0.142],
        [0.055, 1.385, 0.098],
        [0.062, 1.44, 0.03],
      ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    );
    const out = [new THREE.Mesh(keep(new THREE.TubeGeometry(lace, 40, 0.0017, 6)), m(0xcfc6b2))];
    const steel = m(0xb4b8bb);
    const drum = cyl(keep, steel, 0.0105, 0.0105, 0.017, 0, 1.183, 0.172, 18);
    drum.rotation.z = Math.PI / 2;
    const pipe = new THREE.Mesh(keep(new THREE.BoxGeometry(0.0165, 0.009, 0.026)), steel);
    pipe.position.set(0, 1.191, 0.188);
    const slot = new THREE.Mesh(keep(new THREE.BoxGeometry(0.013, 0.0015, 0.005)), m(0x17181a));
    slot.position.set(0, 1.196, 0.181);
    const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(0.005, 0.0011, 6, 14)), steel);
    ring.position.set(0, 1.198, 0.167);
    return [...out, drum, pipe, slot, ring];
  });

/** Where the light leaves the torch, from the wrist, in the resting hand's space. The beam goes the way the forearm does, straight down there. */
export const LENS = new THREE.Vector3(0.026, -0.205, 0.012);
/** A black rubber torch, in the right hand of a resting arm: the wrist is the origin and the light points down. */
export const torch = () =>
  bench((keep, m) => {
    const rubber = m(0x15171a);
    const { x, y, z } = LENS;
    const out = [
      cyl(keep, rubber, 0.0165, 0.0165, 0.13, x, y + 0.105, z, 18),
      cyl(keep, rubber, 0.027, 0.0175, 0.034, x, y + 0.023, z, 20),
      cyl(keep, rubber, 0.0285, 0.0285, 0.012, x, y + 0.002, z, 20),
      cyl(keep, m(0xe9e4c8), 0.024, 0.024, 0.002, x, y - 0.0045, z, 20),
      cyl(keep, rubber, 0.018, 0.018, 0.008, x, y + 0.174, z, 18),
    ];
    for (let i = 0; i < 5; i++) out.push(cyl(keep, rubber, 0.0178, 0.0178, 0.004, x, y + 0.06 + i * 0.022, z, 18));
    const knob = new THREE.Mesh(keep(new THREE.BoxGeometry(0.009, 0.02, 0.006)), m(0x8c1f1a));
    knob.position.set(x, y + 0.055, z + 0.018);
    return [...out, knob];
  });
