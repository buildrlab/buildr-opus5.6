import * as THREE from 'three';
import { ATM, LAND, RINGS } from './glsl';
import { GRAIN } from './grain';

/** What part of the causeway a triangle belongs to; the shader paints each differently. */
export const enum Part { Top = 0, Side = 1, Sand = 2, Pebble = 3 }

/**
 * Triangles of the causeway. Each corner carries aCol: tone, how far the sand has come over it, the column's own number, its part;
 * and aAt: on a top, how far out from the middle (1 at the joint) and whether it holds water; on a side, metres round the column and up it.
 */
export class Stones {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private at: number[] = [];
  /** Set for the triangles that follow */
  info: [number, number, number, Part] = [1, 0, 0, Part.Top];
  vert(p: number[], n: number[], u: number, v: number) { this.pos.push(p[0], p[1], p[2]); const l = 1 / (Math.hypot(n[0], n[1], n[2]) || 1); this.nor.push(n[0] * l, n[1] * l, n[2] * l); this.col.push(...this.info); this.at.push(u, v); }
  mesh(mat: THREE.Material, shadows: boolean) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.col, 4)); g.setAttribute('aAt', new THREE.Float32BufferAttribute(this.at, 2));
    const m = new THREE.Mesh(g, mat); m.castShadow = shadows; m.receiveShadow = true; m.matrixAutoUpdate = false;
    return m;
  }
}

/** Basalt between the tides and above them: weed, barnacles, bare grey and orange lichen by height, with sand and pools where it lies low. */
export function makeBasalt(low: boolean, wide: number): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.customProgramCacheKey = () => `basalt${low}`;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCol; attribute vec2 aAt; varying vec4 vC; varying vec2 vAt; varying vec3 vWP, vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = aCol; vAt = aAt; vWP = position; vWN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${low ? '#define LOW\n' : ''}#define WIDE ${wide.toFixed(4)}\nvarying vec4 vC; varying vec2 vAt; varying vec3 vWP, vWN;\n${ATM}\n${LAND}\n${GRAIN}\n${RINGS}\nvec3 stoneN; float gloss, pool;`)
      .replace('#include <color_fragment>', /* glsl */ `
        stoneN = normalize(vWN); gloss = 0.0; pool = 0.0;
        float eye = distance(vWP, cameraPosition), side = step(0.5, vC.w) * step(vC.w, 1.5), top = step(vC.w, 0.5), drift = step(1.5, vC.w) * step(vC.w, 2.5), loose = step(2.5, vC.w), own = vC.z;
        vec3 gx = dFdx(vWP), gy = dFdy(vWP);
        vec2 q = side > 0.5 ? vec2(vAt.x + own * 37.0, vAt.y) : vWP.xz + own * 37.0, qx = side > 0.5 ? dFdx(vAt) : gx.xz, qy = side > 0.5 ? dFdy(vAt) : gy.xz;
        float px = max(length(qx), length(qy));
        // what grows runs round the corners of a stone; across it, how far this is from the middle of the face
        vec2 wrap = side > 0.5 ? q : vWP.xz; float face = side > 0.5 ? (fract(vAt.x / WIDE + 0.5) - 0.5) * WIDE : 0.0;
        float na = texture2D(tNoise, wrap * 0.09).r, nb = texture2D(tNoise, wrap * 0.42).r, nc = texture2D(tNoise, wrap * 1.7).r, nd = texture2D(tNoise, wrap * 4.3).g;
        Bit g = skGrain(q, qx, qy, 2.0, 2.3, 0.0);
        vec3 bc = vec3(0.178, 0.174, 0.166) * vC.x * mix(vec3(1.0), g.c / vec3(0.189, 0.186, 0.176), 0.55) * mix(0.78, 1.0, g.o);
        vec2 sl = g.s * 0.30;
        #ifndef LOW
        float close = smoothstep(3.6, 1.2, eye);
        if (close > 0.01) { Bit g2 = skGrain(q * 1.13, qx * 1.13, qy * 1.13, 2.0, 0.62, 1.0); bc *= mix(vec3(1.0), g2.c / vec3(0.189, 0.186, 0.176), 0.45 * close); sl += g2.s * 0.12 * close; }
        #endif
        float y = vWP.y, hi = y + (nb - 0.5) * 0.75 + (na - 0.5) * 0.45, up = smoothstep(0.45, 0.90, stoneN.y);
        vec3 along = normalize(vec3(stoneN.z, 0.0, -stoneN.x) + 1e-5);
        // bare stone bleaches where it lies open to the sky
        bc = mix(bc, vec3(0.262, 0.257, 0.240) * (0.80 + 0.40 * g.h) * (0.85 + 0.15 * vC.x), up * smoothstep(1.3, 2.3, hi) * (0.30 + 0.45 * smoothstep(0.35, 0.65, nc * 0.5 + na * 0.5)));
        if (side > 0.5) {
          // it cooled in drums, one on another: cracks run across at their own spacing in every column, never quite level
          float gap = 0.42 + 0.50 * fract(own * 7.31), run = (vAt.y + own * 9.0 + (texture2D(tNoise, vec2(vAt.x * 0.22 + own * 5.0, own * 3.7)).r - 0.5) * 0.12) / gap, f = (fract(run) - 0.5) * gap, wide = 0.012 + 0.018 * nd + px * 0.6;
          float crack = smoothstep(wide + 0.018, wide * 0.4, abs(f)) * min(1.0, 0.040 / (px + 0.022)) * smoothstep(0.20, 0.42, nb + 0.2 * fract(floor(run) * 0.618 + own * 3.0));
          float drum = fract(sin((floor(run + 0.5) + own * 91.0) * 12.99) * 43758.5);
          bc *= (0.84 + 0.30 * drum) * (1.0 - 0.72 * crack);
          sl.y += clamp(f / 0.05, -1.0, 1.0) * smoothstep(0.075, 0.03, abs(f)) * smoothstep(0.05, 0.012, px) * -0.42; // each drum's edge is worn round
          // rain has run down it from every lip
          float st = texture2D(tNoise, vec2(vAt.x * 0.95 + own * 11.0, vAt.y * 0.035)).r * 0.76 + texture2D(tNoise, vec2(vAt.x * 2.1 + own * 5.0, vAt.y * 0.09)).r * 0.24;
          bc *= mix(1.0, 0.50, smoothstep(0.48, 0.66, st) * smoothstep(0.7, 1.6, hi));
          bc = mix(bc, vec3(0.30, 0.295, 0.27), smoothstep(0.46, 0.34, st) * smoothstep(1.2, 2.2, hi) * 0.38);
          bc *= 1.0 + 0.35 * smoothstep(0.235, 0.285, abs(face)) * (0.4 + nc); // the arris is rubbed pale
        }
        float rad = vAt.x, joint = top * smoothstep(0.900, 0.985, rad + (nd - 0.5) * 0.07);
        if (top > 0.5) bc *= (1.0 - 0.66 * joint) * (1.0 + 0.16 * smoothstep(0.70, 0.86, rad) * (1.0 - joint));
        // ---- bands by height: weed and wet, barnacles, a black tide mark, bare grey, and orange only on the highest
        float wet = smoothstep(1.05, 0.50, hi);
        bc *= mix(1.0, 0.40, wet);
        float mark = smoothstep(1.10, 1.35, hi) * smoothstep(1.95, 1.50, hi); bc *= 1.0 - 0.48 * mark * smoothstep(0.30, 0.6, nc * 0.6 + nb * 0.4);
        { // acorn barnacles crowd together in a pale crust that breaks into single dots at its rim
          float crowd = smoothstep(0.42, 0.72, hi) * smoothstep(1.42, 1.05, hi) * (0.12 + 1.0 * smoothstep(0.34, 0.56, nb * 0.45 + nc * 0.55)), far = smoothstep(0.004, 0.011, px), crust = crowd * 0.50, pit = 0.0;
          #ifndef LOW
          if (far < 1.0 && crowd > 0.01) {
            float all = 0.0; vec2 bump = vec2(0.0);
            for (int k = 0; k < 3; k++) { // three crowds of them laid over each other at a slant, or they stand in rows
              vec2 w = k == 0 ? vec2(wrap.x * 0.891 - wrap.y * 0.454, wrap.x * 0.454 + wrap.y * 0.891) * 24.0 : k == 1 ? vec2(wrap.x * 0.375 + wrap.y * 0.927, wrap.y * 0.375 - wrap.x * 0.927) * 31.0 : vec2(wrap.x * 0.669 - wrap.y * 0.743, wrap.x * 0.743 + wrap.y * 0.669) * 41.0;
              w += (vec2(nb, nc) - 0.5) * 2.2 + float(k) * 17.3;
              vec2 cell = floor(w), hh = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453), f = fract(w) - 0.5 - (hh - 0.5) * 0.52;
              float size = 0.15 + 0.17 * fract(hh.x * 9.7 + hh.y), d = length(f) / size, one = smoothstep(1.10, 0.85, d) * step(fract(hh.x * 3.1 + hh.y * 5.7), crowd * 0.85);
              if (one > all) { all = one; pit = smoothstep(0.45, 0.25, d) * one; bump = f / size * one * 0.5; }
            }
            crust = mix(all, crust, far); pit *= 1.0 - far; sl += bump * (1.0 - far);
          }
          #endif
          bc = mix(bc, vec3(0.50, 0.48, 0.41) * (0.75 + 0.4 * nd) * (1.0 - 0.72 * pit), crust * 0.88);
        }
        { // bladder wrack, hanging down a side and lying flat on a top
          vec2 wv = side > 0.5 ? vec2(vAt.x * 2.1 + own * 7.0, vAt.y * 0.42) : wrap * vec2(0.9, 1.3);
          float strand = texture2D(tNoise, wv).r * 0.6 + texture2D(tNoise, wv * 2.7 + 0.3).g * 0.4, weed = smoothstep(0.78, 0.40, hi) * smoothstep(0.36, 0.50, strand + 0.22 * smoothstep(0.55, 0.0, hi));
          bc = mix(bc, mix(vec3(0.030, 0.027, 0.010), vec3(0.128, 0.098, 0.026), smoothstep(0.38, 0.68, strand)), weed * 0.94);
          gloss = max(gloss, max(0.75 * wet, 0.55 * weed)); sl *= 1.0 + 1.2 * weed;
        }
        float coin = smoothstep(0.585, 0.64, texture2D(tNoise, wrap * 0.83 + 0.7).r * 0.7 + nd * 0.3) * smoothstep(1.7, 2.4, hi); bc = mix(bc, vec3(0.37, 0.375, 0.34), coin * 0.55);
        float gold = smoothstep(3.6, 7.5, y + (na - 0.5) * 2.4) * smoothstep(0.52, 0.62, texture2D(tNoise, wrap * 0.31 + 0.4).r * 0.55 + nc * 0.45 + 0.05 * up); bc = mix(bc, vec3(0.42, 0.255, 0.065) * (0.70 + 0.6 * nd), gold * 0.62);
        // ---- sand and grit: over the lowest, in the joints of those beside them, and heaped against the outermost
        float bury = vC.y * (1.0 - side), heap = max(drift, smoothstep(-0.05, 0.06, bury * 1.08 + 0.34 * pow(max(rad, 0.0), 5.0) * step(0.04, bury) + (na * 0.4 + nb * 0.6 - 0.5) * 1.1 - 0.72 - (g.h - 0.5) * 0.16) * top);
        if (loose > 0.5) { bc = mix(vec3(0.165, 0.170, 0.180), own < 0.35 ? vec3(0.225, 0.155, 0.125) : own > 0.8 ? vec3(0.40, 0.385, 0.35) : vec3(0.150, 0.155, 0.165), 0.75) * vC.x * (0.7 + 0.6 * g.h) * mix(1.0, 0.62, wet); heap = smoothstep(0.42, 0.08, vAt.y) * 0.8; }
        if (heap > 0.004) {
          float n1 = texture2D(tNoise, vWP.xz * 0.017).r, n2 = (texture2D(tNoise, vWP.xz * 0.061).r * 0.55 + texture2D(tNoise, vec2(dot(vWP.xz, vec2(0.81, 0.59)), dot(vWP.xz, vec2(-0.59, 0.81))) * 0.041).r * 0.45 - 0.5) * 1.35 + 0.5;
          vec3 sand = mix(vec3(0.430, 0.372, 0.280), vec3(0.590, 0.530, 0.420), smoothstep(0.42, 0.60, n1 * 0.6 + n2 * 0.4));
          // on a steep bank it is seen from the side
          vec3 fq = cross(gx, gy); fq /= max(length(fq), 1e-9); vec2 bank = abs(fq.y) < 0.75 ? normalize(fq.xz + 1e-6) : vec2(0.0);
          Bit bs = skGrain(vWP.xz + bank * y, gx.xz + bank * gx.y, gy.xz + bank * gy.y, 3.0, 2.6, 0.0); sand *= bs.c / vec3(0.221, 0.218, 0.214);
          float turned = y - 1.00 - (n1 - 0.5) * 0.7 - (n2 - 0.5) * 0.28, damp = smoothstep(0.03, -0.10, turned);
          sand = mix(sand, mix(vec3(0.262, 0.204, 0.134), sand * 0.55, 0.45), damp * 0.88);
          sand *= mix(1.0, 0.72, top * smoothstep(0.98, 0.4, heap)); // damp where it thins out over the stone
          sand *= 1.0 - 0.45 * smoothstep(0.66, 0.74, texture2D(tNoise, vWP.xz * 2.3).a) * (1.0 - drift * 0.5); // broken shell and grit
          bc = mix(bc, sand, heap); sl = mix(sl, bs.s * 0.35, heap); stoneN = normalize(mix(stoneN, vec3(0.0, 1.0, 0.0), 0.55 * heap * top)); gloss = mix(gloss, 0.45 * damp, heap);
        }
        // ---- sea and rain stand in the hollows
        if (top > 0.5 && vAt.y > 0.5) {
          float edge = rad + (nb - 0.5) * 0.30 + (nc - 0.5) * 0.12, w = smoothstep(0.60, 0.53, edge) * (1.0 - 0.9 * heap);
          bc *= mix(1.0, 0.62, smoothstep(0.78, 0.55, edge)); pool = w; bc = mix(bc, bc * vec3(0.55, 0.66, 0.60) + vec3(0.004, 0.012, 0.008), w);
        }
        float drench = aSoak * smoothstep(0.0, 0.6, y); bc *= mix(1.0, 0.68, drench * (1.0 - wet)); gloss = max(gloss, drench * (0.40 + 0.30 * up)); pool = max(pool, drench * up * smoothstep(0.52, 0.62, nb * 0.7 + na * 0.3) * 0.6);
        if (aSnow > 0.01) { float lie = smoothstep(0.5, 0.85, stoneN.y) * smoothstep(1.8, 3.4, y) * max(aDeep, aSnow * smoothstep(5.0, 24.0, y)) * smoothstep(0.25, 0.60, nb * 0.5 + nc * 0.5 + 0.35 * aDeep); bc = mix(bc, vec3(0.78, 0.82, 0.88), lie * 0.9); }
        stoneN = normalize(stoneN - (side > 0.5 ? along * sl.x + vec3(0.0, sl.y, 0.0) : vec3(sl.x, 0.0, sl.y)) * (1.0 - pool));
        if (pool > 0.0) stoneN = normalize(mix(stoneN, vec3(0.0, 1.0, 0.0), pool));
        bc *= mix(1.0, 0.76, aStorm);
        diffuseColor.rgb = bc;`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize((viewMatrix * vec4(stoneN, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <opaque_fragment>', /* glsl */ `
        if (gloss > 0.02 || pool > 0.01) { // wet stone catches the sun and a little sky; a pool holds all of it
          vec3 sv = normalize(vWP - cameraPosition), hv = normalize(aSunDir - sv); float nl = max(dot(stoneN, aSunDir), 0.0), hd = max(dot(stoneN, hv), 0.0), fre = 0.04 + 0.96 * pow(1.0 - max(dot(-sv, stoneN), 0.0), 5.0);
          float sunny = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(diffuseColor.rgb * aSunCol, vec3(1.0)) * nl * 0.318, 1e-3), 0.0, 1.0) * step(0.02, nl), tight = mix(18.0, 220.0, gloss * gloss);
          vec3 rv = reflect(sv, normalize(mix(stoneN, vec3(0.0, 1.0, 0.0), 0.25))); rv.y = abs(rv.y);
          outgoingLight += aSunCol * sunny * pow(hd, tight) * (tight + 8.0) * 0.0398 * 0.05 * gloss * nl + skAir(rv) * (0.03 + fre) * gloss * 0.45 * (1.0 - pool);
          if (pool > 0.01) {
            float ruff = texture2D(tNoise, vWP.xz * 0.9 + aTime * 0.021).r - 0.5; vec2 ring = aRain > 0.02 ? skRings(vWP.xz) * 0.30 * aRain * smoothstep(26.0, 6.0, eye) : vec2(0.0);
            vec3 pr = reflect(sv, normalize(vec3(ruff * 0.05 + ring.x, 1.0, -ruff * 0.04 + ring.y))); pr.y = abs(pr.y);
            outgoingLight = mix(outgoingLight, skAir(pr) + aSunCol * sunny * pow(max(dot(pr, aSunDir), 0.0), 260.0) * 2.0, pool * (0.08 + 0.88 * pow(max(1.0 - max(-sv.y, 0.0), 0.0), 2.6)));
          }
        }
        #include <opaque_fragment>`);
  };
  return m;
}
