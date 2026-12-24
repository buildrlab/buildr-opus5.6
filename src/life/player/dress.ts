/** What the keeper wears: woven oilskin, seams and stitching. */
import * as THREE from 'three';
import { moonlit, steady } from '../steady';
import { fabric, type Stuff } from './fabric';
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
export function trimmed(m: THREE.MeshStandardMaterial, plain = false): void {
  m.customProgramCacheKey = () => 'keeper-trim' + (plain ? '-plain' : '');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, dye);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = position;');
    s.fragmentShader = steady(s.fragmentShader)
      .replace('#include <common>', '#include <common>\nvarying vec3 vCut; uniform vec3 uTrim; uniform float uDyed;')
      .replace(
        '#include <alphamap_fragment>',
        'diffuseColor.rgb = mix(diffuseColor.rgb, uTrim * 0.92, uDyed);\n#include <alphamap_fragment>',
      );
    if (!plain)
      fabric(s, {
        height: 'return 0.0022 * cRidge(p * vec3(24.0, 46.0, 24.0)) + 0.0004 * cNoise(p * 140.0);',
        look: 'diffuseColor.rgb *= 0.74 + 0.5 * cNoise(p * 38.0); cRough = 0.9;',
        deep: 0.0024,
      });
    moonlit(s);
  };
}

/** Per-pixel seams, stitching and weave, so that the coat reads as cloth and not as one smooth shape. */
export function tailor(
  m: THREE.MeshStandardMaterial,
  kind: 'coat' | 'cape' | 'skirt' | 'scarf',
  plain = false,
): THREE.MeshStandardMaterial {
  m.customProgramCacheKey = () => 'keeper-' + kind + (plain ? '-plain' : '');
  m.onBeforeCompile = (s) => {
    const cloth = kind !== 'coat';
    Object.assign(s.uniforms, dye);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vCut;${cloth ? ' attribute vec2 aCut;' : ' attribute vec4 aStuff; varying vec4 vStuff;'}`,
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvCut = ${cloth ? 'vec3(aCut, 0.0)' : 'position; vStuff = aStuff'};`);
    const code = {
      // Down the back and sides, round the yoke, along each sleeve.
      coat: `
        // Yellow is the coat, and teal the collar and cuffs, whatever shade each was painted.
        float dyeMain = uDyed * step(0.25, vColor.r) * step(vColor.b * 7.0, vColor.r) * step(0.8, vCut.y);
        float dyeTrim = uDyed * step(vColor.r * 2.0, vColor.b) * step(0.95, vCut.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, uMain * min(1.15, vColor.r / 0.745), dyeMain);
        diffuseColor.rgb = mix(diffuseColor.rgb, uTrim * min(1.2, vColor.b / 0.085), dyeTrim);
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
        diffuseColor.rgb = mix(diffuseColor.rgb, uMain * min(1.15, vColor.r / 0.745), uDyed);
        float hem = (1.0 - vCut.y) * 0.34;
        float edge = min(vCut.x, 1.0 - vCut.x) * 0.9;
        seam(abs(vCut.x - 0.5) * 0.9, vCut.y * 0.34, 1.0);
        seam(abs(vCut.x - 0.27) * 0.9, vCut.y * 0.34, 1.0);
        seam(abs(vCut.x - 0.73) * 0.9, vCut.y * 0.34, 1.0);
        float band = 1.0 - smoothstep(0.03, 0.033, min(hem, edge));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.026, 0.072, 0.08), uTrim, uDyed), band);
        seam(abs(min(hem, edge) - 0.036), hem < edge ? vCut.x : vCut.y * 0.34, 1.0);`,
      skirt: `
        diffuseColor.rgb = mix(diffuseColor.rgb, uMain * min(1.15, vColor.r / 0.745), uDyed);
        float hem = (1.0 - vCut.y) * 0.38;
        for (int i = 0; i < 4; i++) { float d = abs(fract(vCut.x + float(i) * 0.25 + 0.5) - 0.5) * 1.15; seam(d, vCut.y * 0.38, 1.0); }
        float band = 1.0 - smoothstep(0.034, 0.037, hem);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.026, 0.072, 0.08), uTrim, uDyed), band);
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
        varying vec3 vCut; ${cloth ? '' : 'varying vec4 vStuff;'} uniform vec3 uMain, uTrim; uniform float uDyed;
        #define seam(d, along, k) { float dd = (d); float w = fwidth(dd) + 1e-5; \\
          diffuseColor.rgb *= 1.0 - (k) * 0.5 * (1.0 - smoothstep(0.0012, 0.0012 + w, dd)); \\
          float st = step(0.38, fract((along) * 190.0)) * (1.0 - smoothstep(0.0005, 0.0005 + w, abs(dd - 0.0055))); \\
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.78, 0.42), st * (k) * 0.5 * clamp(0.0011 / w, 0.0, 1.0)); }`,
      )
      .replace('#include <map_fragment>', '#include <map_fragment>')
      .replace('#include <alphamap_fragment>', `{ ${code} }\n#include <alphamap_fragment>`);
    if (!plain) fabric(s, STUFF[kind]);
    moonlit(s);
  };
  return m;
}

/** Waxed cotton: it takes a crease and keeps it, goes pale along the top of each and holds the dirt at the bottom. */
const WAXED = `
  float rub = cNoise(q * 9.0), grain = cNoise(q * 46.0), slub = cNoise(q * vec3(900.0, 140.0, 900.0));
  float high = smoothstep(0.55, 1.0, cH / DEEP);
  float dusty = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
  vec3 aged = mix(diffuseColor.rgb, vec3(dusty) * vec3(1.12, 1.0, 0.78), 0.1 + 0.16 * rub);
  aged = mix(aged, aged * 1.22 + 0.015, high * (0.25 + 0.5 * grain) * cNear);
  aged *= 0.86 + 0.2 * rub + 0.1 * grain;
  aged *= 1.0 + 0.14 * (slub - 0.5) * (1.0 - smoothstep(0.0015, 0.005, cPx));`;
/** Metres round the sheet and down it, for a place in `aCut`. */
const STUFF: Record<'coat' | 'cape' | 'skirt' | 'scarf', Stuff> = {
  // x coat, y trousers, z boots, w skin; what is left over is the wool at her neck.
  coat: {
    deep: 0.006,
    body: 'keeper',
    height: `
      float wool = clamp(1.0 - dot(vStuff, vec4(1.0)), 0.0, 1.0);
      float h = (vStuff.x + vStuff.y) * bodyFolds(p);
      if (vStuff.z > 0.1) h += vStuff.z * (0.0032 * cBell(p.y - 0.135, 0.035) * cRidge(vec3(p.x * 9.0, p.y * 62.0 + 2.0 * cNoise(p * 24.0), p.z * 9.0)) + 0.0006 * cNoise(p * 28.0));
      if (wool > 0.1) h += wool * 0.0022 * (0.5 + 0.5 * sin(atan(p.x, p.z) * 44.0 + 1.2 * sin(p.y * 90.0)));
      return h + vStuff.w * 0.0003 * cNoise(p * 160.0);`,
    look: `
      vec3 q = p;
      if (vStuff.x > 0.5) {
        #define DEEP 0.0075
        ${WAXED}
        // Elbows and cuffs shine and go dark first.
        float soiled = smoothstep(0.33, 0.37, abs(p.x)) * 0.35 + 0.25 * cBell(length(vec2(abs(p.x) - 0.292, p.y - 1.119)), 0.05);
        diffuseColor.rgb = aged * (1.0 - soiled * rub);
        cRough = 0.66 - 0.16 * high;
        // Under the cape, and in the armpits, less of the sky gets in.
        cShade *= 1.0 - 0.3 * smoothstep(1.2, 1.26, p.y) * smoothstep(1.4, 1.34, p.y) * smoothstep(0.1, 0.16, abs(p.x));
        #undef DEEP
      } else if (vStuff.y > 0.5) {
        // Heavy blue drill, gone white where it folds.
        float twill = 0.5 + 0.5 * sin((p.x + p.z + p.y) * 2400.0);
        float worn = cNoise(p * 14.0) * smoothstep(0.35, 0.8, cH / 0.004);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.17, 0.23), 0.5 * worn * cNear + 0.2 * cBell(p.y - 0.47, 0.06) * step(0.0, p.z));
        diffuseColor.rgb *= 0.8 + 0.34 * cNoise(p * 60.0) + 0.12 * (twill - 0.5) * (1.0 - smoothstep(0.0006, 0.0014, cPx));
        diffuseColor.rgb *= 1.0 - 0.4 * smoothstep(0.004, 0.0, abs(abs(p.x) - 0.165)) * step(p.y, 0.85);
        cShade *= 1.0 - 0.55 * smoothstep(0.58, 0.74, p.y);
        cRough = 0.93;
      } else if (vStuff.z > 0.5) {
        // Rubber: a dull shine, dried salt, and a sole that has walked round the island.
        float salt = cNoise(p * 21.0) * cNoise(p * 70.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.19, 0.16), smoothstep(0.08, 0.6, salt) * smoothstep(0.2, 0.0, p.y) * 0.3 * (1.0 - uSoak));
        diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.0022, 0.0, abs(p.y - 0.03));
        if (p.y < 0.03) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.075, 0.055), 0.6);
        cRough = 0.36 + 0.4 * smoothstep(0.12, 0.45, salt);
      } else if (vStuff.w > 0.5) {
        cShade = 1.0;
        cRough = 0.58;
      } else cRough = 0.95;`,
    thirst: 'vStuff.x * 0.45 + vStuff.y + vStuff.w * 0.25 + max(0.0, 1.0 - dot(vStuff, vec4(1.0)))',
  },
  cape: {
    deep: 0.0058,
    height: `
      vec3 m = vec3(p.x * 0.95, p.y * 0.34, 0.0);
      float slack = cNoise(m * 12.0);
      return 0.0062 * smoothstep(0.0, 0.35, p.y) * cRidge(vec3(m.x * 15.0 + 1.5 * slack, m.y * 5.0, 3.0)) + 0.0024 * cRidge(m * 27.0 + slack) + 0.0004 * cNoise(m * 90.0);`,
    look: `
      vec3 q = vec3(p.x * 0.95, p.y * 0.34, 0.0);
      #define DEEP 0.0070
      ${WAXED}
      // The sun has been at the shoulders, and the rain at the hem.
      aged = mix(aged, vec3(dot(aged, vec3(0.33))) * vec3(1.3, 1.08, 0.66), 0.16 * smoothstep(0.55, 0.05, p.y));
      diffuseColor.rgb = aged * (1.0 - 0.16 * smoothstep(0.7, 1.0, p.y) * grain);
      cRough = 0.64 - 0.16 * high;
      if (!gl_FrontFacing) cShade *= 0.55;`,
    thirst: '0.45',
  },
  skirt: {
    deep: 0.0058,
    height: `
      vec3 m = vec3(p.x * 1.2, p.y * 0.38, 0.0);
      float slack = cNoise(m * 11.0);
      // Gathered tight by the belt, falling into fewer and wider folds.
      return 0.0056 * smoothstep(0.42, 0.0, p.y) * cRidge(vec3(m.x * 38.0 + slack, m.y * 6.0, 1.0)) + 0.006 * smoothstep(0.08, 0.5, p.y) * cRidge(vec3(m.x * 13.0 + 1.2 * slack, m.y * 4.0, 5.0)) + 0.0024 * cRidge(m * 27.0 + slack) + 0.0004 * cNoise(m * 90.0);`,
    look: `
      vec3 q = vec3(p.x * 1.2, p.y * 0.38, 0.0);
      #define DEEP 0.0075
      ${WAXED}
      float mud = smoothstep(0.72, 1.0, p.y + 0.14 * rub) * (0.35 + 0.65 * grain);
      diffuseColor.rgb = mix(aged, aged * vec3(0.52, 0.45, 0.42), 0.6 * mud);
      cRough = 0.64 - 0.16 * high + 0.2 * mud;
      if (!gl_FrontFacing) cShade *= 0.45;`,
    thirst: '0.45',
  },
  scarf: {
    height: `
      vec3 m = vec3(p.x * 0.12, p.y * 0.74, 0.0);
      return 0.0022 * (0.5 + 0.5 * sin(p.x * 6.2832 * 5.0)) + 0.0009 * sin(m.y * 700.0 + 2.6 * abs(sin(p.x * 6.2832 * 5.0))) * (1.0 - smoothstep(0.001, 0.003, length(fwidth(m)))) + 0.0014 * cNoise(m * 40.0);`,
    look: `
      vec3 q = vec3(p.x * 0.12, p.y * 0.74, 0.0);
      cPx = length(fwidth(q));
      diffuseColor.rgb *= 0.8 + 0.3 * cNoise(q * 60.0) + 0.16 * (cNoise(q * 420.0) - 0.5);
      cRough = 0.96;`,
    thirst: '1.0',
  },
};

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
