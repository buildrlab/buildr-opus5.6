import * as THREE from 'three';
import { ATM, LAND } from './glsl';

type P3 = [number, number, number];

/** Washing on a line and bunting between the houses: cloth hung by its top edge, blown by the wind. All of it is one mesh. */
export class Linen {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private hang: number[] = []; private lay: number[] = [];
  private c = new THREE.Color();
  /** Whether anything has been hung yet */
  get some() { return this.pos.length > 0; }

  /** A sheet pinned along its top from a to b, `drop` metres long. `cut` gives its half-width (1 is full) and `paint` its colour, both from 0 at the top to 1 at the hem; `at` picks a colour across. */
  sheet(a: P3, b: P3, drop: number, paint: (v: number, u: number) => number, cut: (v: number) => number = () => 1, nu = 4, nv = 6) {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = -(b[2] - a[2]) / L, nz = (b[0] - a[0]) / L, ph = a[0] * 1.7 + a[2] * 2.3;
    const P = (u: number, v: number) => { const k = 0.5 + (u - 0.5) * cut(v), belly = Math.sin(u * 9 + ph) * 0.035 * v; return [a[0] + (b[0] - a[0]) * k + nx * belly, a[1] + (b[1] - a[1]) * k - v * drop, a[2] + (b[2] - a[2]) * k + nz * belly]; };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      this.c.setHex(paint((j + 0.5) / nv, (i + 0.5) / nu));
      for (const [p, q] of [[0, 1], [1, 1], [1, 0], [0, 1], [1, 0], [0, 0]]) {
        const u = (i + p) / nu, v = (j + q) / nv;
        this.pos.push(...P(u, v)); this.nor.push(nx, 0, nz); this.col.push(this.c.r, this.c.g, this.c.b); this.hang.push(v * drop, nx, nz, ph + u * 1.4); this.lay.push(0, 0, 0, 0);
      }
    }
  }
  /**
   * Something heavier, pegged up wet: it sags between its pegs, and the folds run down from them and open out. `cut` and `paint` as for a sheet,
   * and `slip` moves it sideways as it goes down, in widths. `pinned` false hangs it from what it is sewn to, with no pegs.
   */
  wet(a: P3, b: P3, drop: number, pegs: number, paint: (v: number, u: number) => number, o: { cut?: (v: number) => number; slip?: (v: number) => number; nu?: number; nv?: number; pinned?: boolean; from?: number } = {}) {
    const { cut = () => 1, slip = () => 0, nu = 12, nv = 10, pinned = true, from = 0 } = o, L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, tx = (b[0] - a[0]) / L, tz = (b[2] - a[2]) / L, nx = -tz, nz = tx, ph = a[0] * 1.7 + a[2] * 2.3, gaps = Math.max(1, pegs - 1);
    const P = (u: number, v: number): P3 => {
      const c = cut(v), k = 0.5 + (u - 0.5) * c + slip(v), near = Math.abs(Math.cos(u * gaps * Math.PI)), down = v * drop;
      const sag = pinned ? (0.018 + 0.05 * L / gaps) * (1 - near * near) * (1 - 0.55 * v) : 0, soft = Math.min(1, down * 4);
      const fold = 0.042 * soft * Math.sin(u * gaps * 9.4 + ph + 0.9 * Math.sin(v * 2.6 + ph)) * (0.55 + 0.45 * near) + 0.045 * v * Math.sin(u * 5.3 + ph * 2);
      return [a[0] + (b[0] - a[0]) * k + nx * fold, a[1] + (b[1] - a[1]) * k - down - sag, a[2] + (b[2] - a[2]) * k + nz * fold];
    };
    const N = (u: number, v: number): P3 => {
      const e = 0.02, p = P(u - e, v), q = P(u + e, v), m = P(u, Math.max(0, v - e)), n = P(u, v + e), A = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], B = [m[0] - n[0], m[1] - n[1], m[2] - n[2]], c: P3 = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], l = Math.hypot(...c) || 1, w = c[0] * nx + c[2] * nz < 0 ? -1 / l : 1 / l;
      return [c[0] * w, c[1] * w, c[2] * w];
    };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      this.c.setHex(paint((j + 0.5) / nv, (i + 0.5) / nu));
      for (const [p, q] of [[0, 1], [1, 1], [1, 0], [0, 1], [1, 0], [0, 0]]) {
        const u = (i + p) / nu, v = (j + q) / nv, W = L * cut(v);
        this.pos.push(...P(u, v)); this.nor.push(...N(u, v)); this.col.push(this.c.r, this.c.g, this.c.b); this.hang.push(from + v * drop, nx, nz, ph + u * 1.4);
        this.lay.push(u * W, v * drop, Math.min(u * W, (1 - u) * W, (1 - v) * drop), 1);
      }
    }
    if (pinned) for (let k = 0; k < pegs; k++) this.peg(P(pegs > 1 ? 0.02 + 0.96 * (k / gaps) : 0.5, 0), tx, tz);
  }
  /** A wooden peg over the line */
  private peg(p: P3, tx: number, tz: number) {
    const w = 0.007, d = 0.011; this.c.setHex(0xb08d5c);
    const at = (x: number, y: number, z: number): P3 => [p[0] + tx * x * w - tz * z * d, p[1] + y, p[2] + tz * x * w + tx * z * d];
    const F: [P3, P3, P3, P3, P3][] = [-1, 1].flatMap((m): [P3, P3, P3, P3, P3][] => [
      [at(-1, -0.045, m), at(1, -0.045, m), at(1, 0.035, m), at(-1, 0.035, m), [-tz * m, 0, tx * m]], [at(m, -0.045, -1), at(m, -0.045, 1), at(m, 0.035, 1), at(m, 0.035, -1), [tx * m, 0, tz * m]],
    ]);
    for (const [q, e, f, g, n] of F) for (const v of [q, e, f, q, f, g]) { this.pos.push(...v); this.nor.push(...n); this.col.push(this.c.r, this.c.g, this.c.b); this.hang.push(0, -tz, tx, 0); this.lay.push(0, 0, 0, 0); }
  }
  /** Pegged at the shoulders, so the neck hangs open between them and the arms hang down */
  shirt(a: P3, b: P3, long: number, paint: (v: number) => number) {
    const at = (t: number, y = 0): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - y, a[2] + (b[2] - a[2]) * t];
    this.wet(at(0.21), at(0.79), long, 2, paint, { cut: (v) => 1 - 0.06 * Math.sin(v * 3), nu: 10, nv: 12 });
    for (const m of [0, 1]) this.wet(at(m ? 0.77 : 0.03, 0.015), at(m ? 0.97 : 0.23, 0.015), long * 0.66, 2, () => paint(0.02), { pinned: false, cut: (v) => 1 - 0.32 * v, slip: (v) => (m ? 1 : -1) * 0.20 * Math.sqrt(v), nu: 4, nv: 8 });
  }
  /** Hung by the waist */
  trousers(a: P3, b: P3, long: number, hex: number) {
    const at = (t: number, y = 0): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - y, a[2] + (b[2] - a[2]) * t], shade = () => hex, top = long * 0.28;
    this.wet(a, b, top, 3, shade, { nu: 8, nv: 4 });
    for (const [u, v, m] of [[0.01, 0.50, -1], [0.50, 0.99, 1]]) this.wet(at(u, top * 0.97), at(v, top * 0.97), long * 0.72, 2, shade, { pinned: false, from: top, cut: (t) => 1 - 0.30 * t, slip: (t) => m * 0.05 * t, nu: 5, nv: 9 });
  }
  /** One wool sock, pegged by the welt, with the toe hanging lowest */
  sock(a: P3, b: P3, long: number, hex: number, heel: number) {
    this.wet(a, b, long, 1, (v) => (v > 0.55 && v < 0.70 ? heel : v > 0.9 ? heel : hex), { cut: (v) => (v < 0.5 ? 1 - 0.12 * v : v < 0.68 ? 1.25 : 1.15 - 1.1 * (v - 0.68)), slip: (v) => (v > 0.45 ? 1.5 * (v - 0.45) : 0), nu: 4, nv: 14 });
  }
  /** Little flags on a cord that sags between two points */
  bunting(a: P3, b: P3, sag: number, hexes: number[]) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.round(L / 0.44), at = (t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    for (let k = 0; k < n; k++) { const t = (k + 0.14) / n, e = (k + 0.86) / n; this.sheet(at(t), at(e), 0.36, () => hexes[k % hexes.length], (v) => 1 - v, 1, 2); }
    return Array.from({ length: 13 }, (_, k) => at(k / 12));
  }

  mesh(shadows: boolean): { mesh: THREE.Mesh; dispose(): void } {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('aHang', new THREE.Float32BufferAttribute(this.hang, 4)); g.setAttribute('aLay', new THREE.Float32BufferAttribute(this.lay, 4));
    const sway = /* glsl */ `
      float lw = min(aWindPow, 1.2), into = dot(aWindDir, aHang.yz), flap = sin(aTime * (3.2 + 2.0 * lw) + aHang.w * 2.0 - aHang.x * 3.4), lift = aHang.x * (0.10 + 0.55 * lw + 0.25 * aGust * lw);
      vec3 lp = position; lp.xz += aHang.yz * lift * (into * 0.9 + flap * 0.20) + aWindDir * lift * 0.12; lp.y += lift * lift * 0.30 / max(aHang.x, 0.3);`;
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${ATM}\nattribute vec4 aHang, aLay; varying float vHang; varying vec4 vLay; varying vec3 vEye;`)
        .replace('#include <beginnormal_vertex>', `${sway}\nvHang = aHang.x; vLay = aLay; vec3 objectNormal = normalize(normal + vec3(aHang.z, 0.0, -aHang.y) * flap * 0.35 * step(0.01, aHang.x) - vec3(0.0, lift * into, 0.0));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = lp; vEye = (modelMatrix * vec4(lp, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${ATM}\n${LAND}\nvarying vec4 vLay; varying vec3 vEye;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vLay.w > 0.5) { // creased from the wringing, a hem turned up all round, and close to, the threads
            float far = distance(vEye, cameraPosition), crease = texture2D(tNoise, vLay.xy * vec2(1.9, 0.30) + vLay.w * 0.3).r * 0.6 + texture2D(tNoise, vLay.xy * vec2(4.6, 0.8)).g * 0.4;
            diffuseColor.rgb *= 0.90 + 0.17 * smoothstep(0.25, 0.75, crease);
            diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.034, 0.030, vLay.z) - 0.22 * smoothstep(0.004, 0.0015, abs(vLay.z - 0.028)) * smoothstep(7.0, 3.0, far);
            vec2 th = vLay.xy * 520.0; diffuseColor.rgb *= 1.0 + 0.10 * (sin(th.x) * sin(th.y)) * smoothstep(3.0, 1.0, far);
          }`)
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * aSunCol * skSun * 0.16; // light comes through the weave\n#include <opaque_fragment>');
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = false; mesh.receiveShadow = shadows; mesh.matrixAutoUpdate = false;
    return { mesh, dispose() { m.dispose(); } };
  }
}
