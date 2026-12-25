/** Tweed, drawn thread by thread from a record of every throw, so that whatever happened at the loom is there to be seen in it. */
import * as THREE from 'three';
import { PICKS, type Pick } from './weave';

/** Across, metres, and how many threads that is. */
export const WIDE = 0.88;
export const ENDS = 112;
/** From one throw to the next, metres. Thicker than life, or nobody could see it. */
export const PITCH = 0.0078;
/** Woven before she sat down. */
export const BEFORE = 44;
const ROWS = BEFORE + PICKS;

export class Cloth {
  readonly material: THREE.MeshStandardMaterial;
  /** Throws in it so far, those from before counted too. It runs on smoothly while the next is beaten in. */
  readonly rows = { value: BEFORE };
  readonly colours = [new THREE.Color(), new THREE.Color(), new THREE.Color()] as const;
  private data = new Uint8Array(ROWS * 4);
  private texture: THREE.DataTexture;
  private hanging: THREE.MeshStandardMaterial;

  constructor() {
    this.texture = new THREE.DataTexture(this.data, 1, ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.clear();
    this.material = this.make(this.rows, -1);
    this.hanging = this.make({ value: 0 }, 1);
  }

  /** Back to what was there before: a careful hand, and a plain twill. */
  clear(): void {
    this.data.fill(0);
    for (let i = 0; i < BEFORE; i++) this.write(i, { twill: true, step: i % 4, gap: 0, edge: 0 });
    this.rows.value = BEFORE;
  }
  add(n: number, pick: Pick): void {
    this.write(BEFORE + n, pick);
  }
  private write(row: number, { twill, step, gap, edge }: Pick): void {
    this.data.set([twill ? step : 8 + (row & 1), Math.round(gap * 255), Math.round(127.5 + edge * 127), 255], row * 4);
    this.texture.needsUpdate = true;
  }

  dye(which: number, hex: number): void {
    this.colours[which].set(hex);
  }

  private make(from: { value: number }, sign: number): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.96, side: THREE.DoubleSide });
    m.customProgramCacheKey = () => 'tweed';
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        tPicks: { value: this.texture },
        uFrom: from,
        uSign: { value: sign },
        uWarp: { value: this.colours[0] },
        uWeft: { value: this.colours[1] },
        uFleck: { value: this.colours[2] },
      });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aAt; varying vec2 vAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = aAt;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          varying vec2 vAt; uniform sampler2D tPicks; uniform float uFrom, uSign; uniform vec3 uWarp, uWeft, uFleck;
          float twHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          // One yarn: \`id\` which, \`along\` in threads, \`u\` -1..1 across it.
          vec3 twYarn(vec3 dye, float id, float along, float u) {
            float a = along * 0.55, i = floor(a), f = fract(a);
            float slub = mix(twHash(vec2(id, i)), twHash(vec2(id, i + 1.0)), f * f * (3.0 - 2.0 * f));
            float fibre = twHash(vec2(floor(along * 5.0 + u * 2.0), id * 7.0 + floor(u * 3.0)));
            vec3 c = dye * (0.74 + 0.38 * slub + 0.20 * fibre);
            c += (fibre - 0.5) * 0.035;
            // The little knots: most of them her colour, and a few from whatever else was on the floor.
            float k = floor(along * 0.62), h = twHash(vec2(k + 3.0, id * 3.0 + 11.0));
            if (h < 0.075) {
              float w = twHash(vec2(k, id + 71.0));
              vec3 knot = w < 0.70 ? uFleck : w < 0.82 ? vec3(0.72, 0.66, 0.52) : w < 0.92 ? vec3(0.46, 0.16, 0.06) : vec3(0.05, 0.16, 0.18);
              c = mix(c, knot * (0.9 + 0.3 * fibre), smoothstep(1.0, 0.5, abs(fract(along * 0.62) - 0.5) * 2.2) * smoothstep(1.1, 0.6, abs(u)));
            }
            return c;
          }`,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          {
            float r = uFrom + uSign * vAt.y / ${PITCH.toFixed(5)}, row = floor(r), f = r - row;
            if (r < 0.0 || row >= ${ROWS.toFixed(1)}) discard;
            vec4 d = texelFetch(tPicks, ivec2(0, int(row)), 0);
            if (d.a < 0.5) discard;
            float kind = floor(d.r * 255.0 + 0.5), gap = d.g, edge = d.b * 2.0 - 1.0;
            float x = vAt.x / ${(WIDE / ENDS).toFixed(6)} + ${(ENDS / 2).toFixed(1)}, end = floor(x), fx = (x - end) * 2.0 - 1.0;
            float half0 = ${(ENDS / 2).toFixed(1)} + edge * 1.7 + (twHash(vec2(row, 5.0)) - 0.5) * 0.7;
            if (abs(x - ${(ENDS / 2).toFixed(1)}) > half0) discard;
            bool up = kind > 7.5 ? mod(end + kind, 2.0) < 0.5 : mod(end - kind + 8.0, 4.0) < 1.5;
            // A slack throw leaves a slit before it.
            float fy = (f - 0.5) * 2.0, thick = 0.98 - 0.62 * gap, wy = (fy - gap * 0.5) / thick;
            bool onWarp = abs(fx) < 0.90, onWeft = abs(wy) < 1.0, warp = up ? onWarp : (onWarp && !onWeft);
            float u = warp ? fx / 0.90 : wy;
            float high = sqrt(max(0.0, 1.0 - u * u)), under = (warp != up) ? 0.42 : 1.0;
            vec3 c = warp ? twYarn(uWarp, end, r, u) : twYarn(uWeft, row + 300.0, x, u);
            if (!onWarp && !onWeft) c = vec3(0.012);
            // Rounded, and dipping where it goes under its neighbour.
            c *= under * mix(0.42, 1.12, high) * (1.0 + 0.10 * u);
            diffuseColor.rgb = c;
          }`,
        );
    };
    return m;
  }

  /** The cloth on the loom: along \`path\` from where it is being woven, towards her and down. Points are y, z. */
  onLoom(path: readonly [number, number][]): THREE.BufferGeometry {
    const at: number[] = [];
    const where: number[] = [];
    const index: number[] = [];
    let s = 0;
    path.forEach(([y, z], i) => {
      if (i) s += Math.hypot(y - path[i - 1][0], z - path[i - 1][1]);
      for (const x of [-1, 1]) {
        at.push(x * (WIDE / 2 + 0.03), y, z);
        where.push(x * (WIDE / 2 + 0.03), s);
      }
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    });
    return this.shape(at, where, index);
  }

  /** All of what she wove, hung from its last throw in soft folds, facing +Z with its top at the origin. */
  hung(): THREE.Mesh {
    const at: number[] = [];
    const where: number[] = [];
    const index: number[] = [];
    const [nx, ny] = [48, 24];
    const long = PICKS * PITCH;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const u = (i / nx - 0.5) * (WIDE + 0.06);
        const v = (j / ny) * long;
        const deep = 0.006 + 0.022 * (j / ny);
        at.push(u * (1 - 0.02 * (j / ny)), -v, deep * Math.sin(u * 13 + 0.6) + deep * 0.5 * Math.sin(u * 29 + v * 3));
        where.push(u, (ROWS - 0.02) * PITCH - v);
        if (i && j) {
          const q = j * (nx + 1) + i;
          index.push(q - nx - 2, q - 1, q - nx - 1, q - 1, q, q - nx - 1);
        }
      }
    return new THREE.Mesh(this.shape(at, where, index), this.hanging);
  }

  private shape(at: number[], where: number[], index: number[]): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('aAt', new THREE.Float32BufferAttribute(where, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }

  dispose(): void {
    this.texture.dispose();
    this.material.dispose();
    this.hanging.dispose();
  }
}
