/** What the keeper wears: woven oilskin, seams and stitching. */
import * as THREE from 'three';
import { moonlit, steady } from '../steady';
import type { V3 } from '../sculpt';

/** The colours she wears. `uDyed` is 0 for the oilskin she came in, which keeps the colours it was painted with. */
const dye = { uMain: { value: new THREE.Color() }, uTrim: { value: new THREE.Color() }, uDyed: { value: 0 } };
export function wear(colours: { main: number; trim: number } | null): void {
  dye.uDyed.value = colours ? 1 : 0;
  if (!colours) return;
  dye.uMain.value.set(colours.main);
  dye.uTrim.value.set(colours.trim);
}

/** A plain cloth that is all trim: her cuffs. */
export function trimmed(m: THREE.MeshStandardMaterial): void {
  m.customProgramCacheKey = () => 'keeper-trim';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, dye);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTrim; uniform float uDyed;')
      .replace(
        '#include <alphamap_fragment>',
        'diffuseColor.rgb = mix(diffuseColor.rgb, uTrim * 0.92, uDyed);\n#include <alphamap_fragment>',
      );
  };
}

/** Per-pixel seams, stitching and weave, so that the coat reads as cloth and not as one smooth shape. */
export function tailor(m: THREE.MeshStandardMaterial, kind: 'coat' | 'cape' | 'skirt' | 'scarf'): THREE.MeshStandardMaterial {
  m.customProgramCacheKey = () => 'keeper-' + kind;
  m.onBeforeCompile = (s) => {
    const cloth = kind !== 'coat';
    Object.assign(s.uniforms, dye);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCut;${cloth ? ' attribute vec2 aCut;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvCut = ${cloth ? 'vec3(aCut, 0.0)' : 'position'};`);
    const code = {
      // Down the back and sides, round the yoke, along each sleeve.
      coat: `
        // Yellow is the coat, and teal the collar and cuffs, whatever shade each was painted.
        float dyeMain = uDyed * step(0.25, vColor.r) * step(vColor.b * 7.0, vColor.r) * step(0.8, vCut.y);
        float dyeTrim = uDyed * step(vColor.r * 2.0, vColor.b) * step(0.95, vCut.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, uMain * min(1.15, vColor.r / 0.888), dyeMain);
        diffuseColor.rgb = mix(diffuseColor.rgb, uTrim * min(1.2, vColor.b / 0.147), dyeTrim);
        float isCoat = step(0.25, vColor.r) * step(vColor.b * 7.0, vColor.r) * step(0.85, vCut.y);
        float arm = step(0.2, abs(vCut.x));
        float a = arm > 0.5 ? abs(vCut.z + 0.008) : min(vCut.z < 0.0 ? abs(vCut.x) : 1.0, abs(abs(vCut.x) - 0.095 - (1.3 - vCut.y) * 0.05));
        float yoke = arm > 0.5 ? 1.0 : abs(vCut.y - 1.285 - abs(vCut.x) * 0.12);
        if (vColor.b > vColor.r * 2.0 && vCut.y > 1.38) {
          float turn = atan(vCut.x, vCut.z - 0.005);
          diffuseColor.rgb *= 0.62 + 0.5 * abs(sin(turn * 22.0 + 1.2 * sin(vCut.y * 90.0)));
        }
        seam(min(a, yoke), arm > 0.5 ? vCut.y : (a < yoke ? vCut.y : vCut.x), isCoat);`,
      cape: `
        diffuseColor.rgb = mix(diffuseColor.rgb, uMain * min(1.15, vColor.r / 0.888), uDyed);
        float hem = (1.0 - vCut.y) * 0.34;
        float edge = min(vCut.x, 1.0 - vCut.x) * 0.9;
        seam(abs(vCut.x - 0.5) * 0.9, vCut.y * 0.34, 1.0);
        seam(abs(vCut.x - 0.27) * 0.9, vCut.y * 0.34, 1.0);
        seam(abs(vCut.x - 0.73) * 0.9, vCut.y * 0.34, 1.0);
        float band = 1.0 - smoothstep(0.03, 0.033, min(hem, edge));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.045, 0.12, 0.14), uTrim, uDyed), band);
        seam(abs(min(hem, edge) - 0.036), hem < edge ? vCut.x : vCut.y * 0.34, 1.0);`,
      skirt: `
        diffuseColor.rgb = mix(diffuseColor.rgb, uMain * min(1.15, vColor.r / 0.888), uDyed);
        float hem = (1.0 - vCut.y) * 0.38;
        for (int i = 0; i < 4; i++) { float d = abs(fract(vCut.x + float(i) * 0.25 + 0.5) - 0.5) * 1.15; seam(d, vCut.y * 0.38, 1.0); }
        float band = 1.0 - smoothstep(0.034, 0.037, hem);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.045, 0.12, 0.14), uTrim, uDyed), band);
        seam(abs(hem - 0.04), vCut.x, 1.0);
        // One mended patch, sewn on a little askew by somebody in a hurry
        vec2 m = mat2(0.985, 0.174, -0.174, 0.985) * vec2((vCut.x - 0.57) * 1.15, vCut.y * 0.38 - 0.21);
        float sq = max(abs(m.x) - 0.034, abs(m.y) - 0.04);
        float on = 1.0 - smoothstep(-0.0008, 0.0008, sq);
        vec3 tweed = mix(vec3(0.16, 0.2, 0.17), vec3(0.3, 0.31, 0.24), step(0.5, fract(m.x * 62.0)) * 0.5 + step(0.5, fract(m.y * 62.0)) * 0.5);
        tweed = mix(tweed, vec3(0.42, 0.13, 0.08), max(step(0.9, fract(m.x * 26.0)), step(0.9, fract(m.y * 26.0))) * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, tweed, on);
        diffuseColor.rgb *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.0045, abs(sq - 0.002)));
        float across = abs(m.x) - 0.034 > abs(m.y) - 0.04 ? m.y : m.x;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.72, 0.5), step(0.52, fract(across * 95.0)) * (1.0 - smoothstep(0.0035, 0.0048, abs(sq + 0.001))));
        // flap pockets
        for (int i = 0; i < 2; i++) {
          vec2 q = vec2(abs(fract(vCut.x - (i == 0 ? 0.17 : 0.83) + 0.5) - 0.5) * 1.15, vCut.y * 0.38 - 0.11);
          float b = max(q.x - 0.062, abs(q.y) - 0.026);
          diffuseColor.rgb *= 1.0 - 0.16 * (1.0 - smoothstep(-0.002, 0.002, b)) - 0.4 * (1.0 - smoothstep(0.0, 0.004, abs(b)));
        }`,
      scarf: `
        diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, uDyed);
        float rib = 0.5 + 0.5 * sin(vCut.x * 6.2832 * 5.0);
        diffuseColor.rgb *= 0.72 + 0.4 * rib;
        float st = vCut.y;
        float pale = step(0.7, st) * step(st, 0.75) + step(0.79, st) * step(st, 0.84) + step(0.88, st) * step(st, 0.93);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.80, 0.72, 0.55), uMain, uDyed) * (0.72 + 0.4 * rib), pale);
        if (st > 0.96 && fract(vCut.x * 9.0) > 0.6) discard;`,
    }[kind];
    s.fragmentShader = steady(s.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCut; uniform vec3 uMain, uTrim; uniform float uDyed;
        #define seam(d, along, k) { float dd = (d); float w = fwidth(dd) + 1e-5; \\
          diffuseColor.rgb *= 1.0 - (k) * 0.42 * (1.0 - smoothstep(0.0022, 0.0022 + w, dd)); \\
          float st = step(0.42, fract((along) * 88.0)) * (1.0 - smoothstep(0.0011, 0.0011 + w, abs(dd - 0.0068))); \\
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.78, 0.42), st * (k) * 0.55 * clamp(0.0025 / w, 0.0, 1.0)); }
        float weave(vec3 p) { return sin(p.x * 900.0) * sin(p.y * 900.0) + 0.6 * sin(p.x * 37.0 + 4.0 * sin(p.y * 23.0)) * sin(p.y * 31.0 + p.z * 29.0); }`,
      )
      .replace('#include <map_fragment>', '#include <map_fragment>')
      .replace('#include <alphamap_fragment>', `{ ${code} diffuseColor.rgb *= 1.0 + 0.035 * weave(vCut); }\n#include <alphamap_fragment>`);
    moonlit(s);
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
