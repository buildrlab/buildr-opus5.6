/** What the keeper wears: woven oilskin, seams and stitching. */
import * as THREE from 'three';
import { moonlit, steady } from '../steady';
import { fabric, type Stuff } from './fabric';
import type { V3 } from '../sculpt';

/** The colours she wears. `uDyed` is 0 for the oilskin she came in, which keeps the colours it was painted with. */
export const DYE = { uMain: { value: new THREE.Color() }, uTrim: { value: new THREE.Color() }, uDyed: { value: 0 } };
export function wear(colours: { main: number; trim: number } | null): void {
  DYE.uDyed.value = colours ? 1 : 0;
  if (!colours) return;
  DYE.uMain.value.set(colours.main);
  DYE.uTrim.value.set(colours.trim);
}

/** Per-pixel seams, stitching and weave, so that the coat reads as cloth and not as one smooth shape. */
export function tailor(m: THREE.MeshStandardMaterial, kind: 'cape' | 'skirt', plain = false): THREE.MeshStandardMaterial {
  m.customProgramCacheKey = () => 'keeper-' + kind + (plain ? '-plain' : '');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, DYE);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCut; attribute vec2 aCut;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvCut = vec3(aCut, 0.0);`);
    const code = {
      cape: `
        diffuseColor.rgb = mix(diffuseColor.rgb, uMain * min(1.15, vColor.r / 0.745), uDyed);
        float hem = (1.0 - vCut.y) * 0.34;
        float edge = min(vCut.x, 1.0 - vCut.x) * 0.9;
        seam(abs(vCut.x - 0.5) * 0.9, vCut.y * 0.34, 1.0);
        seam(abs(vCut.x - 0.27) * 0.9, vCut.y * 0.34, 1.0);
        seam(abs(vCut.x - 0.73) * 0.9, vCut.y * 0.34, 1.0);
        float band = 1.0 - smoothstep(0.03, 0.033, min(hem, edge));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.2, 0.12, 0.02), uTrim, uDyed), band);
        seam(abs(min(hem, edge) - 0.036), hem < edge ? vCut.x : vCut.y * 0.34, 1.0);`,
      skirt: `
        diffuseColor.rgb = mix(diffuseColor.rgb, uMain * min(1.15, vColor.r / 0.745), uDyed);
        float hem = (1.0 - vCut.y) * 0.38;
        for (int i = 0; i < 4; i++) { float d = abs(fract(vCut.x + float(i) * 0.25 + 0.5) - 0.5) * 1.15; seam(d, vCut.y * 0.38, 1.0); }
        seam(abs(hem - 0.018), vCut.x, 1.0);
        // It buttons over in front.
        float front = min(vCut.x, 1.0 - vCut.x) * 1.15;
        diffuseColor.rgb *= 1.0 - 0.55 * smoothstep(0.0035, 0.0, abs(vCut.x > 0.5 ? front : 1.0));
        seam(vCut.x < 0.5 ? abs(front - 0.03) : 1.0, vCut.y * 0.38, 1.0);
        // flap pockets
        for (int i = 0; i < 2; i++) {
          vec2 q = vec2(abs(fract(vCut.x - (i == 0 ? 0.17 : 0.83) + 0.5) - 0.5) * 1.15, vCut.y * 0.38 - 0.11);
          float b = max(q.x - 0.062, abs(q.y) - 0.026);
          diffuseColor.rgb *= 1.0 - 0.16 * (1.0 - smoothstep(-0.002, 0.002, b)) - 0.4 * (1.0 - smoothstep(0.0, 0.004, abs(b)));
        }`,
    }[kind];
    s.fragmentShader = steady(s.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCut; uniform vec3 uMain, uTrim; uniform float uDyed;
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
const STUFF: Record<'cape' | 'skirt', Stuff> = {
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
    deep: 0.0035,
    height: `
      vec3 m = vec3(p.x * 1.2, p.y * 0.38, 0.0);
      float slack = cNoise(m * 11.0);
      // The same few long folds that the jacket hangs in, opening towards the hem.
      float n = 1.0 - abs(2.0 * cNoise(vec3(m.x * 13.0 + 0.6 * slack, m.y * 1.9, 5.0)) - 1.0);
      return (0.004 + 0.0022 * p.y) * n * n * (1.5 - 0.5 * n) + 0.0005 * cRidge(m * 42.0) + 0.0003 * cNoise(m * 90.0);`,
    look: `
      vec3 q = vec3(p.x * 1.2, p.y * 0.38, 0.0);
      float rub = cNoise(q * 9.0), grain = cNoise(q * 46.0);
      float high = smoothstep(0.5, 1.0, cH / 0.006);
      vec3 aged = mix(diffuseColor.rgb, diffuseColor.rgb * 1.18 + 0.012, high * 0.5) * (0.9 + 0.16 * cNoise(q * 13.0)) * (0.86 + 0.28 * (0.6 * rub + 0.4 * cNoise(q * 31.0)));
      float mud = smoothstep(0.72, 1.0, p.y + 0.14 * rub) * (0.35 + 0.65 * grain);
      diffuseColor.rgb = mix(aged, aged * vec3(0.52, 0.45, 0.42), 0.4 * mud);
      cRough = 0.5 - 0.1 * high + 0.3 * mud;
      if (!gl_FrontFacing) cShade *= 0.45;`,
    thirst: '0.9',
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
