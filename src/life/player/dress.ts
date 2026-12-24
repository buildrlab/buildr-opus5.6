/** What the keeper wears and grows: hair the wind gets into, woven oilskin, seams and stitching. */
import * as THREE from 'three';
import { steady } from '../steady';
import type { V3 } from '../sculpt';

const scatter = (i: number, k: number) => {
  const s = Math.sin(i * 91.7 + k * 47.3) * 43758.5453;
  return s - Math.floor(s);
};

export interface Hair {
  mesh: THREE.Mesh;
  /** Which way loose hair wants to go, in the head's own space: down, plus wind and speed. */
  pull: { value: THREE.Vector3 };
  time: { value: number };
}

/** The skull the hair lies on, in body space. */
const SKULL = new THREE.Vector3(0, 1.594, -0.006);
const RX = 0.0985;
const RY = 0.114;
const RZ = 0.108;

export interface HairLook {
  dark: number;
  mid: number;
  light: number;
  /** How far the locks fall below the head, 1 for the keeper's own. */
  long: number;
  fringe: boolean;
  /** Under a cap: hair starts at its band. */
  capped?: boolean;
  /** Length of a beard, 0 for none. */
  beard: number;
}
const COPPER: HairLook = {
  dark: 0x4a1f0e,
  mid: 0x8a3d1a,
  light: 0xc46a30,
  long: 1,
  fringe: true,
  beard: 0,
};

/** A mop of hair: locks that follow the skull from the crown and fall free below it. */
export function growHair(quality: 'low' | 'medium' | 'high', look: HairLook = COPPER): Hair {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const root: number[] = [];
  const free: number[] = [];
  const idx: number[] = [];
  const dark = new THREE.Color(look.dark);
  const mid = new THREE.Color(look.mid);
  const light = new THREE.Color(look.light);
  const c = new THREE.Color();
  const on = (lon: number, lat: number, lift: number, out: THREE.Vector3) =>
    out.set(
      SKULL.x + Math.sin(lon) * Math.cos(lat) * (RX + lift),
      SKULL.y + Math.sin(lat) * (RY + lift),
      SKULL.z + Math.cos(lon) * Math.cos(lat) * (RZ + lift),
    );
  const p = new THREE.Vector3();
  const nx = new THREE.Vector3();
  const t0 = new THREE.Vector3();
  const across = new THREE.Vector3();
  const pts: THREE.Vector3[] = [];
  const rows = quality === 'low' ? 6 : 9;
  const lock = (
    lon0: number,
    lat0: number,
    lon1: number,
    end: number,
    tail: number,
    width: number,
    lift: number,
    shade: number,
    flick: number,
  ) => {
    // Over the skull first, then off it.
    pts.length = 0;
    const over = Math.round(rows * 0.55);
    for (let i = 0; i <= over; i++) {
      const t = i / over;
      const e = t * t * (3 - 2 * t);
      pts.push(
        on(lon0 + (lon1 - lon0) * Math.min(1, e * 1.3), lat0 + (end - lat0) * t, lift + 0.007 * Math.sin(Math.PI * t), new THREE.Vector3()),
      );
    }
    const leave = pts[over].clone();
    for (let i = 1; i <= rows - over; i++) {
      const t = i / (rows - over);
      pts.push(
        new THREE.Vector3(
          leave.x + Math.sin(lon1) * (0.012 * t + flick * t * t * 0.03),
          leave.y - tail * t,
          leave.z + Math.cos(lon1) * (0.006 * t + flick * t * t * 0.03) - 0.008 * t,
        ),
      );
    }
    const base = pos.length / 3;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      p.copy(pts[i]);
      t0.subVectors(pts[Math.min(rows, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      nx.set((p.x - SKULL.x) / RX, i <= over ? (p.y - SKULL.y) / RY : 0.15, (p.z - SKULL.z) / RZ).normalize();
      across.crossVectors(t0, nx).normalize();
      const w = width * (t < 0.25 ? 0.55 + 1.8 * t : t > 0.62 ? 1 - ((t - 0.62) / 0.38) * 0.94 : 1);
      for (let k = -1; k <= 1; k++) {
        const ridge = k === 0 ? width * 0.3 : 0;
        pos.push(
          p.x + across.x * k * w * 0.5 + nx.x * ridge,
          p.y + across.y * k * w * 0.5 + nx.y * ridge,
          p.z + across.z * k * w * 0.5 + nx.z * ridge,
        );
        const n = nx
          .clone()
          .addScaledVector(across, k * 0.75)
          .normalize();
        nor.push(n.x, n.y, n.z);
        root.push(leave.x, leave.y, leave.z);
        free.push(i <= over ? 0 : (i - over) / (rows - over));
        const s = shade * (k === 0 ? 1.15 : 0.62) + 0.25 * Math.sin(t * 5) * shade;
        c.copy(dark);
        if (s < 0.5) c.lerp(mid, Math.max(0, s) * 2);
        else c.copy(mid).lerp(light, Math.min(1, (s - 0.5) * 1.6));
        col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < 2; k++) {
        const a = base + i * 3 + k;
        idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      }
  };
  // Two layers from a crown set back on the head, thick at the nape and short over the ears.
  const n = quality === 'low' ? 34 : quality === 'medium' ? 54 : 72;
  for (let layer = 0; layer < 2; layer++) {
    const m = layer ? n : Math.round(n * 0.7);
    for (let i = 0; i < m; i++) {
      const u = (i + 0.7 * scatter(i, layer)) / m;
      // Round the back from temple to temple.
      const lon = 0.95 + u * (Math.PI * 2 - 1.9);
      const back = 0.5 - 0.5 * Math.cos(lon);
      lock(
        lon * 0.75 + Math.PI * 0.25,
        look.capped ? 0.5 - layer * 0.05 : 1.54 - 0.22 * scatter(i, 3) - layer * 0.05,
        lon + (scatter(i, 4) - 0.5) * 0.25,
        -0.12 - 0.42 * back - 0.1 * scatter(i, 5),
        ((layer ? 0.055 : 0.075) + 0.05 * back + 0.035 * scatter(i, 6)) * look.long,
        (layer ? 0.036 : 0.044) * (1 + 0.4 * scatter(i, 7)) * (quality === 'low' ? 1.5 : quality === 'medium' ? 1.15 : 1),
        layer * 0.007 + 0.002,
        0.3 + 0.75 * scatter(i, 8),
        scatter(i, 9) * 1.4 - 0.2,
      );
    }
  }
  // A fringe swept to one side.
  for (let i = 0; i < (look.fringe ? 15 : 0); i++) {
    const u = i / 14;
    const lon = -1.0 + u * 2.0;
    lock(
      0.55 + (u - 0.5) * 2.2,
      1.5 - 0.12 * scatter(i, 11),
      lon - 0.12,
      0.5 - 0.1 * scatter(i, 12) - 0.12 * Math.abs(u - 0.4),
      0.018 + 0.022 * scatter(i, 13),
      0.034,
      0.011,
      0.45 + 0.6 * scatter(i, 14),
      0.9,
    );
  }
  // A beard from ear to ear, and a moustache parted under the nose.
  if (look.beard > 0) {
    const b = quality === 'low' ? 16 : 30;
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < b; i++) {
        const lon = -1.35 + (2.7 * (i + 0.6 * scatter(i, 20 + row))) / b;
        const front = Math.cos(lon);
        lock(
          lon,
          -0.5 - 0.17 * row - 0.12 * front + 0.32 * (1 - front),
          lon * 0.92,
          -0.86 - 0.08 * row,
          (0.028 + 0.03 * front + 0.02 * scatter(i, 23 + row)) * look.beard,
          0.024,
          0.012 + 0.018 * front - 0.003 * row,
          0.35 + 0.6 * scatter(i, 26 + row),
          -0.3,
        );
      }
    for (const e of [1, -1])
      for (let i = 0; i < 4; i++)
        lock(e * 0.03, -0.31 - 0.03 * i, e * (0.34 + 0.05 * i), -0.5 - 0.05 * i, 0.012, 0.017, 0.031, 0.5 + 0.1 * i, 0.2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aRoot', new THREE.Float32BufferAttribute(root, 3));
  g.setAttribute('aFree', new THREE.Float32BufferAttribute(free, 1));
  g.setIndex(idx);
  const pull = { value: new THREE.Vector3(0, -1, 0) };
  const time = { value: 0 };
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const move = (s: { uniforms: Record<string, unknown>; vertexShader: string }) => {
    s.uniforms.uPull = pull;
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 aRoot; attribute float aFree; uniform vec3 uPull; uniform float uTime;',
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = position;
        if (aFree > 0.0) {
          vec3 d = position - aRoot; float len = length(d) + 1e-5;
          float f = dot(aRoot, vec3(70.0, 41.0, 57.0));
          float s = length(uPull);
          vec3 o = d / len + (uPull - vec3(0.0, -1.0, 0.0)) * (0.35 + 0.85 * aFree)
            + 0.12 * s * aFree * vec3(sin(uTime * 7.0 + f), 0.6 * sin(uTime * 9.0 + f * 1.7), cos(uTime * 6.0 + f));
          vec3 q = aRoot + normalize(o) * len;
          // never through the head
          vec3 e = (q - vec3(0.0, 1.594, -0.006)) / vec3(0.1, 0.116, 0.11);
          float r = length(e);
          if (r < 1.0) q += (e / max(r, 0.1)) * (1.0 - r) * 0.108;
          transformed = q;
        }`,
      );
  };
  m.onBeforeCompile = (s) => {
    move(s);
    s.fragmentShader = steady(s.fragmentShader).replace(
      '#include <normal_fragment_maps>',
      '#include <normal_fragment_maps>\nnormal = normalize(vNormal + vec3(0.0, 1e-5, 0.0));',
    );
  };
  m.customProgramCacheKey = () => 'keeper-hair';
  const mesh = new THREE.Mesh(g, m);
  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
  });
  depth.onBeforeCompile = move;
  depth.customProgramCacheKey = () => 'keeper-hair-depth';
  mesh.customDepthMaterial = depth;
  mesh.castShadow = quality !== 'low';
  mesh.frustumCulled = false;
  return { mesh, pull, time };
}

/** Per-pixel seams, stitching and weave, so that the coat reads as cloth and not as one smooth shape. */
export function tailor(m: THREE.MeshStandardMaterial, kind: 'coat' | 'cape' | 'skirt' | 'scarf'): THREE.MeshStandardMaterial {
  m.customProgramCacheKey = () => 'keeper-' + kind;
  m.onBeforeCompile = (s) => {
    const cloth = kind !== 'coat';
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCut;${cloth ? ' attribute vec2 aCut;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvCut = ${cloth ? 'vec3(aCut, 0.0)' : 'position'};`);
    const code = {
      // Down the back and sides, round the yoke, along each sleeve.
      coat: `
        float isCoat = step(0.25, vColor.r) * step(vColor.b * 3.0, vColor.r) * step(0.85, vCut.y);
        float arm = step(0.2, abs(vCut.x));
        float a = arm > 0.5 ? abs(vCut.z + 0.008) : min(vCut.z < 0.0 ? abs(vCut.x) : 1.0, abs(abs(vCut.x) - 0.095 - (1.3 - vCut.y) * 0.05));
        float yoke = arm > 0.5 ? 1.0 : abs(vCut.y - 1.285 - abs(vCut.x) * 0.12);
        if (vColor.b > vColor.r * 2.0 && vCut.y > 1.38) {
          float turn = atan(vCut.x, vCut.z - 0.005);
          diffuseColor.rgb *= 0.62 + 0.5 * abs(sin(turn * 22.0 + 1.2 * sin(vCut.y * 90.0)));
        }
        seam(min(a, yoke), arm > 0.5 ? vCut.y : (a < yoke ? vCut.y : vCut.x), isCoat);`,
      cape: `
        float hem = (1.0 - vCut.y) * 0.34;
        float edge = min(vCut.x, 1.0 - vCut.x) * 0.9;
        seam(abs(vCut.x - 0.5) * 0.9, vCut.y * 0.34, 1.0);
        seam(abs(vCut.x - 0.27) * 0.9, vCut.y * 0.34, 1.0);
        seam(abs(vCut.x - 0.73) * 0.9, vCut.y * 0.34, 1.0);
        float band = 1.0 - smoothstep(0.03, 0.033, min(hem, edge));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.12, 0.14), band);
        seam(abs(min(hem, edge) - 0.036), hem < edge ? vCut.x : vCut.y * 0.34, 1.0);`,
      skirt: `
        float hem = (1.0 - vCut.y) * 0.38;
        for (int i = 0; i < 4; i++) { float d = abs(fract(vCut.x + float(i) * 0.25 + 0.5) - 0.5) * 1.15; seam(d, vCut.y * 0.38, 1.0); }
        float band = 1.0 - smoothstep(0.034, 0.037, hem);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.12, 0.14), band);
        seam(abs(hem - 0.04), vCut.x, 1.0);
        // flap pockets
        for (int i = 0; i < 2; i++) {
          vec2 q = vec2(abs(fract(vCut.x - (i == 0 ? 0.17 : 0.83) + 0.5) - 0.5) * 1.15, vCut.y * 0.38 - 0.11);
          float b = max(q.x - 0.062, abs(q.y) - 0.026);
          diffuseColor.rgb *= 1.0 - 0.16 * (1.0 - smoothstep(-0.002, 0.002, b)) - 0.4 * (1.0 - smoothstep(0.0, 0.004, abs(b)));
        }`,
      scarf: `
        float rib = 0.5 + 0.5 * sin(vCut.x * 6.2832 * 5.0);
        diffuseColor.rgb *= 0.72 + 0.4 * rib;
        float st = vCut.y;
        float pale = step(0.7, st) * step(st, 0.75) + step(0.79, st) * step(st, 0.84) + step(0.88, st) * step(st, 0.93);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.72, 0.55) * (0.72 + 0.4 * rib), pale);
        if (st > 0.96 && fract(vCut.x * 9.0) > 0.6) discard;`,
    }[kind];
    s.fragmentShader = steady(s.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCut;
        #define seam(d, along, k) { float dd = (d); float w = fwidth(dd) + 1e-5; \\
          diffuseColor.rgb *= 1.0 - (k) * 0.42 * (1.0 - smoothstep(0.0022, 0.0022 + w, dd)); \\
          float st = step(0.42, fract((along) * 88.0)) * (1.0 - smoothstep(0.0011, 0.0011 + w, abs(dd - 0.0068))); \\
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.78, 0.42), st * (k) * 0.55 * clamp(0.0025 / w, 0.0, 1.0)); }
        float weave(vec3 p) { return sin(p.x * 900.0) * sin(p.y * 900.0) + 0.6 * sin(p.x * 37.0 + 4.0 * sin(p.y * 23.0)) * sin(p.y * 31.0 + p.z * 29.0); }`,
      )
      .replace('#include <map_fragment>', '#include <map_fragment>')
      .replace('#include <alphamap_fragment>', `{ ${code} diffuseColor.rgb *= 1.0 + 0.035 * weave(vCut); }\n#include <alphamap_fragment>`);
  };
  return m;
}

/** Column and row of each point of a sheet, for `tailor`. */
export function cutMarks(g: THREE.BufferGeometry, cols: number, rows: number, closed: boolean) {
  const a = new Float32Array(cols * rows * 2);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      a[(r * cols + c) * 2] = c / (closed ? cols : cols - 1);
      a[(r * cols + c) * 2 + 1] = r / (rows - 1);
    }
  g.setAttribute('aCut', new THREE.BufferAttribute(a, 2));
}

/** The free end of the scarf, down the back. */
export const SCARF = { cols: 5, rows: 13 };
export function scarfShape(): Float32Array {
  const { cols, rows } = SCARF;
  const out = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const t = r / (rows - 1);
      const i = (r * cols + c) * 3;
      out[i] = 0.055 + (c / (cols - 1) - 0.5) * (0.075 + 0.045 * Math.min(1, t * 3)) + 0.03 * t;
      out[i + 1] = 1.44 - t * 0.74;
      out[i + 2] = -0.15 - 0.125 * Math.min(1, t * 2.4) + 0.05 * Math.max(0, t - 0.45);
    }
  return out;
}
export type { V3 };
