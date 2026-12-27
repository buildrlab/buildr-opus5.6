/**
 * The long outer coat of a collie: thousands of thin locks combed over the
 * shell fur, short on the back, long in the ruff, the breeches, down the backs
 * of the forelegs and all along the tail. They sway with the same lean as the
 * fur beneath.
 */
import * as THREE from 'three';
import { lampLight, type FurUniforms } from '../fur';
import { clamp, smooth } from '../rig';
import { steady } from '../steady';

const ROWS = 4;
/** Shorter fur than this has no outer coat: the face, the ears and the lower legs. */
const LEAST = 0.0165;
/** Close to, where there is the power for it, the legs and the ears have one as well. */
const LEAST_NEAR = 0.0088;

const scatter = (i: number, k: number) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Where the red neckerchief lies, so that the hair stays under it. */
export interface Neckerchief {
  centre: THREE.Vector3;
  up: THREE.Vector3;
  fwd: THREE.Vector3;
  /** Half the angle the bib spans at the top, and how far down it hangs. */
  wide: number;
  drop: number;
}

/** `near` marks the locks that are only there close to.
 * `skin` is the painted body: position, normal, colour, skin weights and aFur (comb and length). */
export function growCoat(
  skin: THREE.BufferGeometry,
  quality: 'low' | 'medium' | 'high',
  tie: Neckerchief,
): { geometry: THREE.BufferGeometry; near: Uint8Array } {
  const P = skin.attributes.position;
  const N = skin.attributes.normal;
  const C = skin.attributes.color;
  const F = skin.attributes.aFur;
  const SI = skin.attributes.skinIndex;
  const SW = skin.attributes.skinWeight;
  const index = skin.index!.array;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const lock: number[] = [];
  const si: number[] = [];
  const sw: number[] = [];
  const idx: number[] = [];
  const low = quality === 'low';
  const thick = quality === 'high' ? 0.0066 : quality === 'medium' ? 0.0085 : 0.0165;
  const perArea = quality === 'high' ? 11500 : quality === 'medium' ? 7600 : 2900;
  /** How many more there are close to. */
  const more = quality === 'high' ? 0.8 : quality === 'medium' ? 0.35 : 0;
  const near: number[] = [];

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const root = new THREE.Vector3();
  const n = new THREE.Vector3();
  const comb = new THREE.Vector3();
  const across = new THREE.Vector3();
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  let owed = 0;
  let count = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [i, j, k] = [index[t], index[t + 1], index[t + 2]];
    const len = (F.getW(i) + F.getW(j) + F.getW(k)) / 3;
    const short = len < LEAST;
    if (short && (low || len < LEAST_NEAR)) continue;
    a.fromBufferAttribute(P, i);
    b.fromBufferAttribute(P, j);
    c.fromBufferAttribute(P, k);
    const area = v.copy(b).sub(a).cross(p.copy(c).sub(a)).length() / 2;
    // Longer hair needs fewer roots to cover the same skin.
    // Where it hangs long on a phone, on the tail and the chest, it takes finer locks and more of them to look like hair.
    const fine = low ? smooth(0.03, 0.055, len) : 0;
    owed += area * perArea * clamp(0.045 / len, 0.6, 1.25) * (1 + more) * (1 + 0.6 * fine);
    while (owed > 1) {
      owed--;
      const s = count++;
      let u = scatter(s, 1);
      let w = scatter(s, 2);
      if (u + w > 1) {
        u = 1 - u;
        w = 1 - w;
      }
      root
        .copy(a)
        .multiplyScalar(1 - u - w)
        .addScaledVector(b, u)
        .addScaledVector(c, w);
      n.fromBufferAttribute(N, i);
      comb.set(F.getX(i), F.getY(i), F.getZ(i)).addScaledVector(n, -comb.dot(n));
      if (comb.lengthSq() < 0.02) comb.set(0, -1, -0.3).addScaledVector(n, -comb.dot(n));
      comb.normalize();
      across.crossVectors(comb, n).normalize();
      // No two lie quite the same way.
      comb.addScaledVector(across, (scatter(s, 3) - 0.5) * 0.5).normalize();
      across.crossVectors(comb, n).normalize();
      let long = len * (1.25 + 0.7 * scatter(s, 4));
      let flat = 1;
      v.copy(root).sub(tie.centre);
      const high = v.dot(tie.up);
      const front = v.dot(tie.fwd);
      if (root.z > 0.1 && high < 0.13 && high > -0.2) {
        // When he sits up, the skin just under the band comes out from beneath it.
        if (high < 0.026 && high > (low || Math.abs(Math.atan2(v.x, front)) < tie.wide ? -0.026 : -0.008)) continue;
        if (high > 0) {
          // Hair from the throat stops short of the band.
          long = Math.min(long, high * 1.05);
          flat = clamp(high / 0.09, 0.3, 1);
        } else {
          const down = -high / tie.drop;
          const edge = tie.wide * (1 - 0.8 * down) + 0.12;
          if (down < 1.05 && Math.abs(Math.atan2(v.x, front)) < edge) {
            // Pressed flat under the middle of the bib, and free again towards its sides, which move about.
            const under = low ? 1 : smooth(edge, edge * 0.65, Math.abs(Math.atan2(v.x, front)));
            long *= 1 - (low ? 0.55 : 0.4) * under;
            flat = 1 - (low ? 0.8 : 0.62) * under;
          }
        }
      }
      near.push(short || scatter(s, 9) < more / (1 + more) ? 1 : 0);
      // Each has a bend of its own.
      const curl = low ? 0 : (scatter(s, 10) - 0.5) * 0.34 * long;
      const width = thick * (0.8 + 0.5 * scatter(s, 5)) * clamp(0.35 + len * 18, 0.6, 1.8) * (1 - 0.5 * fine);
      const shade = 0.78 + 0.42 * scatter(s, 6);
      const base = pos.length / 3;
      const rise = flat * len * (0.86 + 0.26 * scatter(s, 7));
      for (let r = 0; r <= ROWS; r++) {
        const q = r / ROWS;
        p.copy(root)
          .addScaledVector(n, rise * (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, 0.1 + 0.8 * q))))
          .addScaledVector(comb, long * q);
        p.y -= long * 0.22 * q * q;
        p.addScaledVector(across, curl * Math.sin(q * 2.6));
        const wide = width * (q < 0.5 ? 0.7 + 0.6 * q : 1 - ((q - 0.5) / 0.5) * (low ? 0.94 : 0.85));
        for (let e = -1; e <= 1; e++) {
          pos.push(p.x + across.x * e * wide * 0.5, p.y + across.y * e * wide * 0.5, p.z + across.z * e * wide * 0.5);
          v.copy(n)
            .addScaledVector(across, e * 0.45)
            .addScaledVector(comb, 0.25 * q)
            .normalize();
          nor.push(v.x, v.y, v.z);
          const g = shade * (0.8 + 0.36 * q);
          col.push(C.getX(i) * g, C.getY(i) * g, C.getZ(i) * g);
          lock.push(q, e, scatter(s, 8), long);
          for (let m = 0; m < 4; m++) {
            si.push(SI.getComponent(i, m));
            sw.push(SW.getComponent(i, m));
          }
        }
      }
      for (let r = 0; r < ROWS; r++)
        for (let e = 0; e < 2; e++) {
          const o = base + r * 3 + e;
          idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4);
        }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aLock', new THREE.Float32BufferAttribute(lock, 4));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  return { geometry: g, near: Uint8Array.from(near) };
}

export function coatMaterial(u: FurUniforms, quality: 'low' | 'medium' | 'high'): THREE.MeshStandardMaterial {
  const low = quality === 'low';
  // Four samples to a pixel let a hair finer than a pixel cover part of it.
  const soft = quality === 'high';
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    side: THREE.DoubleSide,
    alphaToCoverage: soft,
  });
  m.customProgramCacheKey = () => 'dog-coat-' + quality;
  m.onBeforeCompile = (s) => {
    s.uniforms.uLean = u.uLean;
    s.uniforms.uWet = u.uWet;
    s.uniforms.uLamp = u.uLamp;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aLock; // along, across, number, length
        uniform vec3 uLean;
        uniform float uWet;
        varying vec4 vLock;`,
      )
      .replace(
        '#include <begin_vertex>',
        `vLock = aLock;
        vec3 transformed = position;
        transformed += uLean * aLock.w * aLock.x * aLock.x * 0.55;
        // Wet hair lies down.
        transformed -= normal * aLock.w * uWet * 0.3 * aLock.x;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${low ? '#define PLAIN' : soft ? '#define SOFT' : ''}
        uniform float uWet;
        uniform vec4 uLamp;
        varying vec4 vLock;
        float lockHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float lockNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(lockHash(i), lockHash(i + vec2(1, 0)), f.x), mix(lockHash(i + vec2(0, 1)), lockHash(i + vec2(1, 1)), f.x), f.y);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `diffuseColor.rgb *= clamp(vColor.rgb, 0.0, 1.0);
        {
          float n = vLock.z * 97.0;
          float near = 1.0 - smoothstep(3.0, 9.0, length(vViewPosition));
          #ifndef PLAIN
          // Single hairs side by side, each as long as it likes, until they are finer than the pixels.
          float x = vLock.y * 0.5 + 0.5 + 0.05 * sin(vLock.x * 6.0 + n);
          float many = clamp(1.6 - fwidth(x) * 8.0, 0.0, 1.0);
          float hair = lockNoise(vec2(x * 16.0 + n, n)) * 0.68 + lockNoise(vec2(x * 5.0 + n * 1.7, vLock.x * 1.5)) * 0.32;
          float gone = max(smoothstep(0.22, 1.0, vLock.x), 0.8 * smoothstep(0.55, 1.0, abs(vLock.y)));
          float side = 1.0 - abs(dot(normalize(vNormal + 1e-5), normalize(vViewPosition)));
          gone = max(gone, 0.6 * smoothstep(0.7, 1.0, side));
          float cover = mix(1.0 - 0.75 * gone, smoothstep(-0.13, 0.13, hair - gone * 1.02 + 0.1), many);
          cover = mix(1.0, cover, near);
          #ifdef SOFT
          if (cover < 0.04) discard;
          diffuseColor.a = cover;
          #else
          if (cover < 0.5) discard;
          #endif
          diffuseColor.rgb *= 1.0 + (mix(0.5, hair, many) - 0.5) * 1.45 * near;
          #else
          float thread = lockNoise(vec2(vLock.y * 2.6 + n, vLock.x * 1.2 + n)) * 0.6 + lockNoise(vec2(vLock.y * 6.0 + n * 1.7, vLock.x * 2.0)) * 0.4;
// Each lock comes to a point by its shape. Holes in it would only tear the edge, with no smoothing to mend them.
          diffuseColor.rgb *= 1.0 + (thread - 0.5) * 0.8 * near;
          #endif
          diffuseColor.rgb *= mix(1.0, 0.55, uWet);
          float edge = 1.0 - clamp(abs(dot(normalize(vNormal + 1e-5), normalize(vViewPosition))), 0.0, 1.0);
          diffuseColor.rgb += vec3(0.03, 0.028, 0.032) * edge * edge * (0.4 + vLock.x) * (1.0 - 0.6 * uWet);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.35, uWet);')
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\n// Lit by the side of the dog it grows on, whichever way the lock is turned.\nnormal = normalize(vNormal + vec3(0.0, 1e-5, 0.0));',
      );
    s.fragmentShader = steady(s.fragmentShader).replace('#include <opaque_fragment>', lampLight);
  };
  return m;
}

/** How far off the outer coat stops being worth drawing. */
export const coatShown = (distance: number) => smooth(34, 30, distance) > 0;
