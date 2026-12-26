/** Boat stuff, close to: weathered wood with its grain, and canvas under coats of tar. Worked out in the shader, so there is nothing to load. */
import * as THREE from 'three';
import { LETTERS, painted, shows, tarred as brushed } from './lettering';

let parts = 0;
/** Marks a piece with which way its grain runs: along its longest side. The three numbers are along, across, and which piece it is. */
export function grain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeBoundingBox();
  const size = g.boundingBox!.getSize(new THREE.Vector3()).toArray();
  const long = size.indexOf(Math.max(...size));
  const p = g.attributes.position;
  const a = new Float32Array(p.count * 3);
  const which = (parts = (parts * 7 + 3) % 101);
  for (let i = 0; i < p.count; i++) {
    const at = [p.getX(i), p.getY(i), p.getZ(i)];
    a[i * 3] = at[long];
    a[i * 3 + 1] = at[(long + 1) % 3] + 1.31 * at[(long + 2) % 3];
    a[i * 3 + 2] = which;
  }
  g.setAttribute('aGrain', new THREE.BufferAttribute(a, 3));
  return g;
}

const NOISE = /* glsl */ `
  float hash2(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float veil(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
  // A layer of grain is only drawn while a pixel can hold it: 1 up close, 0 once its lines are finer than that.
  float holds(float lines) { return 1.0 - smoothstep(0.22, 0.8, lines); }
  float rise = 0.0;`;

/** Turns `rise`, in metres, into a surface that catches the light. */
const BUMP = /* glsl */ `#include <normal_fragment_maps>
  {
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    vec3 r1 = cross(py, normal), r2 = cross(normal, px);
    float det = dot(px, r1);
    vec3 bent = normalize(abs(det) * normal - sign(det) * (dFdx(rise) * r1 + dFdy(rise) * r2));
    normal = normalize(mix(bent, normal, smoothstep(5.0, 16.0, length(vViewPosition))));
  }`;

export function patch(m: THREE.MeshStandardMaterial, key: string, head: string, color: string, rough: string, uniforms: Record<string, THREE.IUniform> = {}): void {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${key === 'timber' ? 'attribute vec3 aGrain; varying vec3 vGrain;' : ''} varying vec3 vAt;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${key === 'timber' ? 'vGrain = aGrain;' : ''} vAt = position;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt; ${head}${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <normal_fragment_maps>', BUMP);
  };
  m.customProgramCacheKey = () => `boat-${key}`;
}

export function timber(roughness: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness });
  patch(m, 'timber', 'varying vec3 vGrain;', /* glsl */ `
    vec2 g = vec2(vGrain.x, vGrain.y) + vGrain.z * vec2(3.7, 1.9);
    float px = fwidth(g.y) + fwidth(g.x) * 0.02;
    float wave = veil(vec2(g.x * 2.2, g.y * 14.0)) - 0.5;
    float lines = mix(0.5, veil(vec2(g.x * 3.0, g.y * 150.0 + wave * 9.0)), holds(px * 150.0));
    float fine = mix(0.5, veil(vec2(g.x * 14.0, g.y * 520.0)), holds(px * 520.0));
    // From further off, the broad streaks and stains are what is left to see.
    float streak = mix(0.5, veil(vec2(g.x * 1.1 + 3.0, g.y * 42.0 + wave * 3.0)), holds(px * 42.0));
    float split = smoothstep(0.80, 0.9, veil(vec2(g.x * 1.6 + 9.0, g.y * 90.0 + wave * 5.0))) * holds(px * 110.0);
    float worn = veil(g * vec2(1.7, 9.0) + 4.0);
    // No two boards are off the one tree, and where hands and boots go it is polished pale.
    diffuseColor.rgb *= 0.78 + 0.34 * fract(vGrain.z * 0.381);
    diffuseColor.rgb *= (0.70 + 0.42 * lines + 0.14 * (fine - 0.5)) * (0.80 + 0.40 * streak);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.36, 0.45, 0.19))) * vec3(1.02, 1.0, 0.95), 0.42 * worn);
    diffuseColor.rgb *= 1.0 - 0.6 * split;
    rise = 0.0011 * lines - 0.0022 * split + 0.0004 * fine;`,
  'roughnessFactor = clamp(roughnessFactor + 0.16 * (lines - 0.5) - 0.2 * worn, 0.3, 1.0);');
  return m;
}

/** `hers`: the one with the name on her. */
/** `paint` is a coat of house paint over the tar, from the water up. */
export function tarred(hers: boolean, paint?: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
  patch(m, 'tarred', `uniform vec4 uPaint; ${LETTERS}`, /* glsl */ `
    // Brushed on along her, one coat over another, over canvas drawn tight on the ribs.
    float brush = veil(vec2(vAt.z * 1.4, atan(vAt.x, vAt.y - 0.4) * 34.0));
    float pool = veil(vec2(vAt.z * 5.0, atan(vAt.x, vAt.y - 0.4) * 7.0));
    float weave = sin(vAt.z * 1100.0) * sin((vAt.y + vAt.x) * 1100.0) * holds((fwidth(vAt.z) + fwidth(vAt.x + vAt.y)) * 700.0);
    float rib = pow(0.5 + 0.5 * cos((vAt.z + 2.43) * 6.2832 / 0.4157), 8.0);
    float patchy = smoothstep(0.62, 0.68, veil(vec2(vAt.z * 0.9 + 3.0, vAt.y * 2.2 + step(0.0, vAt.x) * 5.0)));
    // Dried salt and scum where the water comes to.
    float line = smoothstep(0.05, 0.0, abs(vAt.y - 0.09 - 0.03 * pool)) * smoothstep(0.35, 0.75, veil(vec2(vAt.z * 9.0, vAt.y * 40.0)));
    float below = 1.0 - smoothstep(0.06, 0.13, vAt.y + 0.03 * pool);
    diffuseColor.rgb *= 0.72 + 0.5 * brush + 0.35 * patchy;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.30, 0.27), 0.5 * line);
    diffuseColor.rgb *= 1.0 - 0.35 * below;
    // Brushed on over the ribs, and only chipped here and there: they are nearly new.
    float coat = uPaint.w * smoothstep(0.10, 0.125, vAt.y + 0.02 * pool) * (1.0 - 0.6 * smoothstep(0.86, 0.9, veil(vec2(vAt.z * 24.0, vAt.y * 46.0 + 9.0))));
    diffuseColor.rgb = mix(diffuseColor.rgb, uPaint.rgb * (0.86 + 0.18 * brush - 0.12 * rib), coat);
    // Her name on both bows, reading from left to right on each.
    float across = (vAt.z - 0.95) / 0.95;
    float name = lettered(vec2(vAt.x > 0.0 ? 1.0 - across : across, (vAt.y - 0.27 - 0.06 * across) / 0.178)) * (0.72 + 0.28 * brush);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.72, 0.66), name);
    rise = 0.0016 * brush + 0.0022 * pool + 0.004 * rib + 0.00016 * weave + 0.001 * patchy + 0.0006 * name;`,
  'roughnessFactor = clamp(0.38 + 0.4 * pool - 0.1 * brush + 0.3 * line - 0.24 * below, 0.12, 1.0);', { uName: painted, uShows: hers ? shows : { value: 0 }, uPaint: { value: new THREE.Vector4(...new THREE.Color(paint ?? 0).toArray(), paint === undefined ? 0 : 1) } });
  return m;
}

/** A currach keel up on her trestles, being tarred: black and wet as far as the brush has got, and past that the bare canvas with her laths and ribs showing through. Runs along X. */
export function upturned(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  patch(m, 'upturned', `uniform float uTar; float gloss = 0.85; ${LETTERS}`, /* glsl */ `
    if (vColor.r > 1.5) {
      float round = atan(vAt.z, vAt.y - 0.42);
      float near = holds((fwidth(vAt.x) + fwidth(vAt.z)) * 420.0);
      // Each stroke stops where it stops, and drags out dry before it does.
      float reach = uTar + 0.55 * (veil(vec2(round * 5.0, 3.0)) - 0.5) + 0.42 * (veil(vec2(round * 17.0, 8.0)) - 0.5);
      float hairs = veil(vec2(vAt.x * 5.0, round * 120.0)) * 0.6 + veil(vec2(vAt.x * 2.0 + 4.0, round * 46.0)) * 0.4;
      float wet = smoothstep(-0.06, 0.06, (reach - vAt.x) / 0.34 + (hairs - 0.72));
      float brush = veil(vec2(vAt.x * 1.6, round * 30.0));
      float pool = veil(vec2(vAt.x * 4.0, round * 6.0));
      float rib = pow(0.5 + 0.5 * cos(vAt.x * 6.2832 / 0.42), 10.0);
      float lath = pow(0.5 + 0.5 * cos(round * 6.2832 / 0.33), 6.0);
      float weave = sin(vAt.x * 900.0) * sin(round * 520.0) * near;
      float seam = smoothstep(0.012, 0.0, abs(vAt.x - 0.98)) + smoothstep(0.012, 0.0, abs(vAt.x + 0.6));
      float stain = veil(vec2(vAt.x * 1.3 + 7.0, round * 2.4));
      vec3 canvas = vec3(0.37, 0.325, 0.245) * (0.82 + 0.3 * stain + 0.05 * weave) * (1.0 - 0.16 * max(rib, lath)) * (1.0 - 0.4 * seam);
      vec3 black = vec3(0.012, 0.011, 0.0105) * (0.75 + 0.8 * brush);
      diffuseColor.rgb = mix(canvas, black, wet);
      // What was put on first has begun to dull.
      float fresh = smoothstep(uTar - 2.9, uTar + 0.35, vAt.x);
      gloss = mix(0.92, clamp(0.5 - 0.26 * fresh + 0.3 * (pool - 0.4) - 0.12 * brush, 0.16, 0.8), wet);
      rise = 0.0045 * rib + 0.004 * lath + 0.0014 * seam + mix(0.00012 * weave, 0.0012 * brush + 0.0016 * pool, wet) + 0.0009 * wet;
      // Right way up for a boat the right way up, which this one is not.
      float across = (vAt.x - 0.95) / 0.95;
      float name = lettered(vec2(vAt.z > 0.0 ? 1.0 - across : across, (0.80 - vAt.y) / 0.178)) * (0.72 + 0.28 * brush);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.72, 0.66), name);
      gloss = mix(gloss, 0.5, name);
    }`,
  'if (vColor.r > 1.5) roughnessFactor = gloss;', { uTar: brushed, uName: painted, uShows: shows });
  return m;
}
