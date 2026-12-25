import * as THREE from 'three';
import { ATM, LAND } from './glsl';

type P3 = [number, number, number];

/** Washing on a line and bunting between the houses: cloth hung by its top edge, blown by the wind. All of it is one mesh. */
export class Linen {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private hang: number[] = [];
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
        this.pos.push(...P(u, v)); this.nor.push(nx, 0, nz); this.col.push(this.c.r, this.c.g, this.c.b); this.hang.push(v * drop, nx, nz, ph + u * 1.4);
      }
    }
  }
  shirt(a: P3, b: P3, long: number, paint: (v: number) => number) { this.sheet(a, b, long, paint, (v) => (v < 0.3 ? 1 : 0.56), 6, 7); }
  trousers(a: P3, b: P3, long: number, hex: number) {
    const at = (t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], shade = () => hex;
    this.sheet(a, b, long * 0.3, shade, undefined, 4, 2);
    for (const [u, v] of [[0.02, 0.46], [0.54, 0.98]]) { const p = at(u), q = at(v); p[1] -= long * 0.28; q[1] -= long * 0.28; this.sheet(p, q, long * 0.72, shade, (t) => 1 - 0.2 * t, 2, 4); }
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
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('aHang', new THREE.Float32BufferAttribute(this.hang, 4));
    const sway = /* glsl */ `
      float lw = min(aWindPow, 1.2), into = dot(aWindDir, aHang.yz), flap = sin(aTime * (3.2 + 2.0 * lw) + aHang.w * 2.0 - aHang.x * 3.4), lift = aHang.x * (0.10 + 0.55 * lw + 0.25 * aGust * lw);
      vec3 lp = position; lp.xz += aHang.yz * lift * (into * 0.9 + flap * 0.20) + aWindDir * lift * 0.12; lp.y += lift * lift * 0.30 / max(aHang.x, 0.3);`;
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${ATM}\nattribute vec4 aHang; varying float vHang;`)
        .replace('#include <beginnormal_vertex>', `${sway}\nvHang = aHang.x; vec3 objectNormal = normalize(normal + vec3(aHang.z, 0.0, -aHang.y) * flap * 0.35 * step(0.01, aHang.x) - vec3(0.0, lift * into, 0.0));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = lp;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${ATM}\n${LAND}`)
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * aSunCol * skSun * 0.16; // light comes through the weave\n#include <opaque_fragment>');
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = false; mesh.receiveShadow = shadows; mesh.matrixAutoUpdate = false;
    return { mesh, dispose() { m.dispose(); } };
  }
}
