import * as THREE from 'three';
import type { Ctx, GameState, Quality } from '../core/types';
import { ATM, LAND } from './glsl';
import { LANDTEX, TURF, type LandTextures } from './land';
import type { Rand } from './noise';

/**
 * Grass, heather and flowers. Each layer is one instanced draw whose plants are laid out by the
 * vertex shader on a grid that wraps around the camera, so the whole island is covered and
 * nothing is streamed or sorted on the CPU.
 */
interface Layer {
  /** Side of the square patch, metres */
  size: number;
  count: number;
  geo: THREE.BufferGeometry;
  /** 0 grass, 1 heather, 2 flowers */
  kind: 0 | 1 | 2;
  height: number;
  width: number;
}

interface Uniforms { [k: string]: THREE.IUniform }

/** Blades in one plant. Each vertex: position = (side, up, blade random), aOff = (dx, dz, yaw, height). */
function tuft(blades: number, segs: number, spread: number, r: Rand): THREE.BufferGeometry {
  const pos: number[] = [], off: number[] = [], idx: number[] = [];
  for (let b = 0; b < blades; b++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * spread, yaw = r() * 6.283, h = 0.65 + r() * 0.5, q = r(), base = pos.length / 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const sides = s === segs ? [0] : [-1, 1];
      for (const x of sides) { pos.push(x * (1 - t * 0.55), t, q); off.push(Math.cos(a) * d, Math.sin(a) * d, yaw, h); }
    }
    for (let s = 0; s < segs; s++) {
      const o = base + s * 2;
      if (s === segs - 1) idx.push(o, o + 1, o + 2); else idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aOff', new THREE.Float32BufferAttribute(off, 4));
  g.setIndex(idx);
  return g;
}

/** A few stems with small bright heads. For head vertices, up is above 1 and side/random hold the petal shape. */
function flower(stems: number, r: Rand): THREE.BufferGeometry {
  const pos: number[] = [], off: number[] = [], idx: number[] = [];
  for (let b = 0; b < stems; b++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.22, yaw = r() * 6.283, h = 0.7 + r() * 0.5, o = pos.length / 3;
    const add = (x: number, y: number, z: number) => { pos.push(x, y, z); off.push(Math.cos(a) * d, Math.sin(a) * d, yaw, h); };
    add(-0.35, 0, 0); add(0.35, 0, 0); add(0, 1, 0);
    idx.push(o, o + 1, o + 2);
    // head: a shallow four-sided cup
    const c = o + 3;
    add(0, 2, 0);
    for (let k = 0; k < 5; k++) add(Math.cos(k * 1.2566), 3, Math.sin(k * 1.2566));
    for (let k = 0; k < 5; k++) idx.push(c, c + 1 + k, c + 1 + ((k + 1) % 5));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aOff', new THREE.Float32BufferAttribute(off, 4));
  g.setIndex(idx);
  return g;
}

const plantVertex = (kind: 0 | 1 | 2) => /* glsl */ `
  vec2 cell = aSeed.xy * uSize;
  vec2 xz = cell + floor((uCentre - cell) / uSize + 0.5) * uSize;
  vec2 fromC = abs(xz - uCentre) / (uSize * 0.5);
  float keep = 1.0 - smoothstep(0.72, 1.0, max(fromC.x, fromC.y) + (aSeed.z - 0.5) * 0.2);
  vec2 root = xz + aOff.xy * ${kind === 0 ? '1.0' : '1.0'};
  vec2 inside = step(abs(xz), vec2(745.0));
  keep *= inside.x * inside.y;
  float y = skHeight(root);
  vec3 gn = skNormal(root);
  vec4 sp = texture2D(tSplat, skTexM(root));
  float patchN = texture2D(tNoise, xz * 0.0093).r, fineN = texture2D(tNoise, xz * 0.061).r;
  float heath = smoothstep(0.40, 0.60, sp.g + (fineN - 0.5) * 0.4);
  // nothing grows on trails, sand, rock or under the tide
  keep *= smoothstep(0.62, 0.30, sp.r + (aSeed.w - 0.5) * 0.30);
  keep *= smoothstep(0.55, 0.25, sp.b + (fineN - 0.5) * 0.35);
  keep *= smoothstep(0.76, 0.84, gn.y + (fineN - 0.5) * 0.10) * step(1.4, y);
  keep *= smoothstep(125.0, 96.0, y + (fineN - 0.5) * 40.0);
  ${kind === 0 ? /* glsl */ `
  float lush = smoothstep(0.30, 0.72, patchN) * 0.75 + 0.35;
  lush *= mix(1.0, 0.62, heath) * mix(1.0, 0.6, smoothstep(30.0, 90.0, y));
  float H = uHeight * lush * (0.7 + 0.6 * aSeed.w) * aOff.w;` : kind === 1 ? /* glsl */ `
  keep *= step(0.5, heath + (aSeed.w - 0.5) * 0.5);
  float H = uHeight * (0.6 + 0.7 * aSeed.w) * aOff.w * (0.6 + 0.6 * fineN);` : /* glsl */ `
  float which = fract(aSeed.z * 7.31 + patchN * 3.0);
  float drift = texture2D(tNoise, xz * 0.027 + 0.7).r;
  keep *= step(0.60 - uBloom * 0.14, drift);
  float H = uHeight * (0.6 + 0.6 * aSeed.w) * aOff.w * mix(1.0, 0.75, heath);`}
  float camD = distance(vec3(xz.x, y, xz.y), cameraPosition);
  // wind: long gusts that roll across the hill, and a quick shiver
  vec2 wd = normalize(aWindDir + 1e-3);
  float roll = texture2D(tNoise, (xz - wd * aGustOff) * vec2(0.0085)).r;
  float gust = smoothstep(0.42, 0.72, roll) * (0.45 + 0.75 * aGust);
  float pw = min(aWindPow, 1.5);
  float lean = pw * (0.16 + 0.85 * gust) + 0.05 * sin(aTime * (2.6 + aSeed.z * 2.0) + xz.x * 0.7 + aSeed.w * 6.0) * (0.4 + pw);
  float t = min(position.y, 1.0);
  float yaw = aOff.z + aSeed.z * 6.283;
  vec2 fc = vec2(cos(yaw), sin(yaw));
  vec2 bend = wd * lean + fc.yx * vec2(-1.0, 1.0) * ${kind === 2 ? '(aSeed.w - 0.5) * 0.5' : kind === 1 ? '(position.z - 0.5) * 1.3' : '(position.z - 0.5) * 0.7'};
  // the player and the dog part the grass
  vec2 dp = root - uPlayer.xz, dq = root - uDog.xz;
  float pp = smoothstep(1.0, 0.1, length(dp)) * step(abs(uPlayer.y - y), 1.6), pq = smoothstep(0.7, 0.05, length(dq)) * step(abs(uDog.y - y), 1.2);
  bend += normalize(dp + 1e-3) * pp * 1.5 + normalize(dq + 1e-3) * pq * 1.2;
  H *= keep;
  float bl = length(bend), curl = bl * t * t;
  vec3 up = normalize(mix(gn, vec3(0.0, 1.0, 0.0), 0.6));
  float W = uWidth * (1.0 + camD * 0.011) * step(0.01, H);
  vec3 transformed = vec3(root.x, y - 0.03, root.y);
  transformed += up * H * t / sqrt(1.0 + curl * curl * 0.8);
  transformed.xz += bend * H * t * t * 0.62;
  ${kind === 2 ? /* glsl */ `
  if (position.y > 1.5) {
    float hs = W * 1.9 * step(0.01, H);
    // heads turn a little toward the eye, so they read as dots of colour from any side
    vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), uv = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1] + 0.7, viewMatrix[2][1]));
    transformed += (rt * position.x + uv * position.z * 0.8 + vec3(0.0, 0.3 * (position.y - 2.0), 0.0)) * hs;
  } else transformed.xz += fc * position.x * W * 0.4;` : 'transformed.xz += fc * position.x * W;'}
`;

const plantColor = (kind: 0 | 1 | 2) => /* glsl */ `
  float bright = 0.62 + 0.68 * t;
  vec3 ground = skTurf(root, sp.g, y);
  ${kind === 0 ? /* glsl */ `
  vec3 tip = mix(ground * 1.18, vec3(0.40, 0.41, 0.135), 0.30 * smoothstep(0.35, 0.8, aSeed.w) + 0.35 * step(0.90, aSeed.z));
  vCol = mix(ground * 0.92, tip, t * t) * bright;
  vCol = mix(vCol, vec3(0.50, 0.54, 0.34), gust * t * 0.30 * pw);` : kind === 1 ? /* glsl */ `
  vec3 bell = mix(vec3(0.36, 0.105, 0.235), vec3(0.54, 0.24, 0.42), aSeed.z);
  bell = mix(bell, vec3(0.17, 0.155, 0.05), step(0.74, fract(aSeed.w * 13.7)));
  vCol = mix(vec3(0.06, 0.05, 0.028), bell, smoothstep(0.25, 0.75, t)) * (0.75 + 0.5 * fineN);` : /* glsl */ `
  vec3 petal = which < 0.40 ? vec3(0.86, 0.36, 0.52) : which < 0.68 ? vec3(0.92, 0.90, 0.80) : which < 0.88 ? vec3(0.90, 0.66, 0.08) : vec3(0.42, 0.36, 0.86);
  petal = mix(petal, mix(petal, vec3(0.94, 0.93, 0.88), 0.7), heath);
  vCol = position.y > 1.5 ? petal * (position.y > 2.5 ? 1.0 : 0.62) : ground * 1.1;`}
  vThin = ${kind === 2 ? 'position.y > 1.5 ? 0.7 : 0.3' : 't'};
`;

export class Plants {
  readonly object = new THREE.Group();
  private layers: { u: Uniforms; ahead: number }[] = [];
  private bloom = { value: 0 };
  private fwd = new THREE.Vector3();

  constructor(private ctx: Ctx, tex: LandTextures) {
    const r = ctx.rng('world/plants'), q = ctx.quality;
    const n = (h: number, m: number, l: number) => ({ high: h, medium: m, low: l })[q as Quality];
    const layers: Layer[] = [
      { size: n(34, 28, 24), count: n(46000, 20000, 5000), geo: tuft(1, q === 'high' ? 3 : 2, 0, r), kind: 0, height: 0.52, width: n(0.022, 0.028, 0.045) },
      { size: n(96, 84, 64), count: n(26000, 13000, 4200), geo: tuft(4, 1, 0.34, r), kind: 0, height: 0.62, width: n(0.05, 0.06, 0.08) },
      { size: n(300, 220, 150), count: n(26000, 11000, 3000), geo: tuft(3, 1, 0.9, r), kind: 0, height: 0.85, width: n(0.13, 0.15, 0.2) },
      { size: n(110, 90, 60), count: n(12000, 5500, 1500), geo: tuft(q === 'low' ? 5 : 9, 1, 0.42, r), kind: 1, height: 0.46, width: n(0.055, 0.06, 0.09) },
      { size: n(80, 70, 44), count: n(6500, 3000, 500), geo: flower(3, r), kind: 2, height: 0.36, width: 0.02 },
    ];
    for (const L of layers) this.add(L, tex, r);
    this.object.name = 'plants';
  }

  private add(L: Layer, tex: LandTextures, r: Rand) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', L.geo.getAttribute('position'));
    g.setAttribute('aOff', L.geo.getAttribute('aOff'));
    g.setIndex(L.geo.getIndex());
    const seed = new Float32Array(L.count * 4), side = Math.ceil(Math.sqrt(L.count));
    for (let i = 0; i < L.count; i++) {
      // jittered grid: even cover without clumps or rows
      seed[i * 4] = ((i % side) + r()) / side;
      seed[i * 4 + 1] = (Math.floor(i / side) + r()) / side;
      seed[i * 4 + 2] = r();
      seed[i * 4 + 3] = r();
    }
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = L.count;
    const u: Uniforms = {
      ...tex, uSize: { value: L.size }, uCentre: { value: new THREE.Vector2() }, uHeight: { value: L.height },
      uWidth: { value: L.width }, uBloom: this.bloom, uPlayer: this.ctx.uniforms.uPlayer, uDog: this.ctx.uniforms.uDog,
    };
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const kind = L.kind;
    m.customProgramCacheKey = () => `plants${kind}`;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aSeed; attribute vec4 aOff;
          uniform float uSize, uHeight, uWidth, uBloom; uniform vec2 uCentre; uniform vec3 uPlayer, uDog;
          varying vec3 vCol, vNrm; varying float vThin;
          ${ATM}\n${LAND}\n${LANDTEX}\n${TURF}`)
        .replace('#include <beginnormal_vertex>', `${plantVertex(kind)}
          vec3 objectNormal = normalize(gn + vec3(fc.y, 0.0, -fc.x) * 0.38 + vec3(0.0, 0.25, 0.0));
          vNrm = normalMatrix * objectNormal;
          ${plantColor(kind)}`)
        .replace('#include <begin_vertex>', '');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCol, vNrm; varying float vThin;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol * mix(1.0, 0.8, aStorm);')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNrm); vec3 nonPerturbedNormal = normal;')
        .replace('#include <opaque_fragment>', /* glsl */ `
          { // light coming through the blades when you look toward the sun
            vec3 tv = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);
            float th = pow(max(dot(tv, aSunDir), 0.0), 3.0) * vThin;
            outgoingLight += vCol * vec3(1.25, 1.15, 0.55) * aSunCol * skSun * th * 0.55;
          }
          #include <opaque_fragment>`);
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.receiveShadow = this.ctx.quality !== 'low';
    mesh.matrixAutoUpdate = false;
    this.object.add(mesh);
    this.layers.push({ u, ahead: L.size * 0.29 });
  }

  update(state: GameState) {
    const cam = this.ctx.camera, f = this.fwd;
    cam.getWorldDirection(f);
    const l = Math.hypot(f.x, f.z) || 1;
    for (const L of this.layers) {
      const k = (L.ahead * Math.min(1, l * 1.4)) / l;
      (L.u.uCentre.value as THREE.Vector2).set(cam.position.x + f.x * k, cam.position.z + f.z * k);
    }
    this.bloom.value += (state.lit / 5 - this.bloom.value) * 0.01;
  }
  dispose() {
    this.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    });
  }
}
