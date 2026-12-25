import * as THREE from 'three';
import type { Collider, Ctx } from '../../core/types';
import { shared } from '../atmosphere';
import { ATM, LAND } from '../glsl';
import { GRAIN, GRAIN_SIZE } from '../grain';
import { LANDTEX, QUARTZ, type LandTextures } from '../land';
import { Noise, lerp, mulberry, smooth } from '../noise';
import { MAG, mag, magBed } from './hollows';

/** The caves at Maghera: rock lining the hollows that the cliff is drawn open for, walls to stop at, and a floor of sand. */
export class Caves {
  readonly object = new THREE.Group();
  /** She is down on the sand and near, so the floor of the caves is the ground and not the hill over them */
  low = false;
  private trash: { dispose(): void }[] = [];

  constructor(ctx: Ctx, private land: (x: number, z: number) => number, colliders: Collider[], tex: LandTextures) {
    this.object.name = 'caves'; this.lining(ctx.quality === 'low' ? 1.05 : 0.7, tex); this.walls(colliders);
  }
  where(p: THREE.Vector3) { this.low = p.y < 9 && p.x > MAG.x0 - 6 && p.x < MAG.x1 + 30 && p.z > MAG.z0 - 20 && p.z < MAG.z1 + 20; }
  inside(x: number, z: number): number { return !this.low || x > -227 || mag(x, 1.6, z) > 1.2 || x < MAG.x0 || z < MAG.z0 || z > MAG.z1 ? 0 : smooth(-227, -237, x) * smooth(-609, -600, z); }
  floor(x: number, z: number, y: number): number { return this.low && x < MAG.x1 && x > MAG.x0 && z > MAG.z0 && z < MAG.z1 && mag(x, 1.6, z) < 0.9 ? Math.min(y, magBed(x, z)) : y; }

  private lining(S: number, tex: LandTextures) {
    const n = new Noise(mulberry(77)), lo = [MAG.x0, -1.2, MAG.z0], nx = Math.ceil((MAG.x1 - MAG.x0) / S), ny = Math.ceil(13.5 / S), nz = Math.ceil((MAG.z1 - MAG.z0) / S), W = nx + 1, H = ny + 1;
    const at = (x: number, y: number, z: number) => Math.max(mag(x, y, z), magBed(x, z) - y), f = new Float32Array(W * H * (nz + 1));
    for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) f[(k * H + j) * W + i] = at(lo[0] + i * S, lo[1] + j * S, lo[2] + k * S);
    const id = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], nor: number[] = [], idx: number[] = [], cell = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let mask = 0; const v: number[] = [];
      for (let q = 0; q < 8; q++) { const e = f[((k + (q >> 2)) * H + j + ((q >> 1) & 1)) * W + i + (q & 1)]; v.push(e); if (e < 0) mask |= 1 << q; }
      if (mask === 0 || mask === 255) continue;
      let x = 0, y = 0, z = 0, m = 0;
      for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) {
        if (a & b || v[a] < 0 === v[a | b] < 0) continue;
        const t = v[a] / (v[a] - v[a | b]); x += (a & 1) + (b === 1 ? t : 0); y += ((a >> 1) & 1) + (b === 2 ? t : 0); z += (a >> 2) + (b === 4 ? t : 0); m++;
      }
      let X = lo[0] + (i + x / m) * S, Y = lo[1] + (j + y / m) * S, Z = lo[2] + (k + z / m) * S;
      const e = 0.12, g = [at(X - e, Y, Z) - at(X + e, Y, Z), at(X, Y - e, Z) - at(X, Y + e, Z), at(X, Y, Z - e) - at(X, Y, Z + e)], l = Math.hypot(g[0], g[1], g[2]) || 1;
      // knocked into blocks where it does not have to meet the cliff outside
      const over = this.land(X, Z) - Y, d = smooth(1.5, 6, over) * smooth(0.3, 1.6, Y - magBed(X, Z)) * (0.40 * n.at(X * 0.34 + Y * 0.21, Z * 0.34 - Y * 0.27) + 0.22 * n.at(X * 0.9 - Y * 0.5, Z * 0.9 + Y * 0.6));
      X += (g[0] / l) * d; Y += (g[1] / l) * d; Z += (g[2] / l) * d;
      id[cell(i, j, k)] = pos.length / 3; pos.push(X, Y, Z); nor.push(g[0] / l, g[1] / l, g[2] / l);
    }
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
      const o = f[(k * H + j) * W + i] < 0;
      if (o !== f[(k * H + j) * W + i + 1] < 0) quad(id[cell(i, j - 1, k - 1)], id[cell(i, j, k - 1)], id[cell(i, j, k)], id[cell(i, j - 1, k)], o);
      if (o !== f[(k * H + j + 1) * W + i] < 0) quad(id[cell(i - 1, j, k - 1)], id[cell(i - 1, j, k)], id[cell(i, j, k)], id[cell(i, j, k - 1)], o);
      if (o !== f[((k + 1) * H + j) * W + i] < 0) quad(id[cell(i - 1, j - 1, k)], id[cell(i, j - 1, k)], id[cell(i, j, k)], id[cell(i - 1, j, k)], o);
    }
    let vote = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], e = [0, 1, 2].map((q) => pos[b + q] - pos[a + q]), g = [0, 1, 2].map((q) => pos[c + q] - pos[a + q]);
      vote += (e[1] * g[2] - e[2] * g[1]) * nor[a] + (e[2] * g[0] - e[0] * g[2]) * nor[a + 1] + (e[0] * g[1] - e[1] * g[0]) * nor[a + 2];
    }
    if (vote < 0) idx.reverse();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.MeshLambertMaterial(); m.customProgramCacheKey = () => 'magwall';
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, tex);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = position; vWn = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW, vWn;\n${ATM}\n${LAND}\n${LANDTEX}\n${GRAIN}\n${QUARTZ}`)
        .replace('#include <color_fragment>', /* glsl */ `
          // outside the cliff there is nothing to line
          if (vW.z > -595.0 && (vW.x > -225.0 || (vW.x > -227.6 && vW.y < max(skMagBed(vW.xz), skHeight(vW.xz)) + 0.09))) discard;
          { vec2 up0 = -skNormal(vW.xz).xz; float far0 = distance(vW, cameraPosition); if (vW.y > skHeight(vW.xz + up0 * inversesqrt(max(dot(up0, up0), 1e-4)) * (0.14 + 0.0015 * far0)) + 0.05 + 0.002 * far0) discard; }
          vec3 wn = normalize(vWn), eye = vW - cameraPosition; float ey = length(eye), up = vW.y - skMagBed(vW.xz);
          vec2 face = abs(wn.x) > abs(wn.z) ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y); if (abs(wn.y) > 0.75) face = vW.xz;
          vec4 a1 = texture2D(tNoise, face * 0.11), a2 = texture2D(tNoise, face * 0.47 + 0.3), a3 = texture2D(tNoise, face * 1.9);
          vec3 gx = dFdx(vW), gy = dFdy(vW);
          Bit br = skGrain(face, abs(wn.y) > 0.75 ? gx.xz : abs(wn.x) > abs(wn.z) ? gx.zy : gx.xy, abs(wn.y) > 0.75 ? gy.xz : abs(wn.x) > abs(wn.z) ? gy.zy : gy.xy, 2.0, ${GRAIN_SIZE[2].toFixed(2)}, a1.r);
          vec3 c = skQuartz(vW, wn) * mix(vec3(1.0), br.c / vec3(0.189, 0.186, 0.176), 0.75) * mix(0.55, 1.0, br.o) * (0.75 + 0.5 * a2.a);
          // green just inside where the light still reaches, purple and black weed low down, rust from the drip
          float day = smoothstep(-243.0, -230.0, vW.x) + smoothstep(-596.0, -606.0, vW.z);
          c = mix(c, mix(vec3(0.035, 0.085, 0.016), vec3(0.13, 0.20, 0.035), a3.a) * (0.6 + 0.7 * a2.g), clamp(day, 0.0, 1.0) * smoothstep(1.4, 2.6, up) * smoothstep(0.42, 0.62, a1.r * 0.6 + a2.a * 0.4 + 0.10 * wn.y) * 0.72);
          c = mix(c, vec3(0.115, 0.055, 0.060) * (0.7 + 0.7 * a3.a), smoothstep(2.2, 0.9, up + (a1.g - 0.5) * 1.4) * 0.55);
          c = mix(c, vec3(0.022, 0.022, 0.014) * (0.7 + a3.a), smoothstep(0.9, 0.3, up + (a2.r - 0.5) * 0.7) * 0.65);
          // sand, ribbed by the last tide, damp all through and standing wet at the foot of the walls
          float lie = smoothstep(0.74, 0.90, wn.y) * smoothstep(0.55, 0.25, up); vec2 dent = vec2(0.0);
          if (lie > 0.01) {
            Bit bs = skGrain(vW.xz, gx.xz, gy.xz, 3.0, ${GRAIN_SIZE[3].toFixed(2)}, a1.g);
            vec3 sand = mix(vec3(0.300, 0.236, 0.158), vec3(0.395, 0.322, 0.222), a1.r) * bs.c / vec3(0.221, 0.218, 0.214) * mix(0.7, 1.0, bs.o);
            float edge = clamp(-skMag(vec3(vW.x, 1.3, vW.z)) / 1.6, 0.0, 1.0); sand *= mix(0.42, 1.0, smoothstep(0.0, 0.8, edge + (a1.b - 0.5) * 0.4));
            c = mix(c, sand, lie); dent = bs.s * 0.8 * lie;
          }
          float rim = smoothstep(1.6, 0.15, (skHeight(vW.xz) - vW.y) * max(skNormal(vW.xz).y, 0.13)) * step(0.5, day);
          vec3 out0 = skNormal(vW.xz); if (rim > 0.0) { c = mix(c, skQuartz(vW, out0), rim * (1.0 - lie)); wn = normalize(mix(wn, out0, rim * 0.6 * (1.0 - lie))); }
          float damp0 = (smoothstep(3.4, 0.8, up) * 0.8 + 0.25 * smoothstep(0.5, 0.7, a1.a)) * (0.4 + 0.9 * a3.a) * (1.0 - rim) * (1.0 - 0.6 * lie);
          diffuseColor.rgb = c;`)
        .replace('#include <normal_fragment_begin>', /* glsl */ `#include <normal_fragment_begin>
          { vec3 bmp = (vec3(a2.r, a2.g, a3.a) - 0.5) * 0.9 * smoothstep(40.0, 6.0, ey) * (1.0 - lie); bmp.xz -= dent; normal = normalize((viewMatrix * vec4(wn + bmp, 0.0)).xyz); }`)
        .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
          { vec3 rv = reflect(normalize(eye), (vec4(normal, 0.0) * viewMatrix).xyz); // wet rock catches the mouths
            float gl = pow(max(rv.x, 0.0), 6.0) * smoothstep(-272.0, -232.0, vW.x) * smoothstep(-566.0, -556.0, vW.z) + 0.6 * pow(max(-rv.z, 0.0), 6.0) * smoothstep(-556.0, -596.0, vW.z);
            reflectedLight.directDiffuse += (aAmbSky + aSunCol * 0.15) * mix(1.0, 0.2, aNight) * min(damp0, 0.8) * gl * 0.085; }`);
    };
    const mesh = new THREE.Mesh(g, m); mesh.name = 'magwall'; mesh.receiveShadow = false; this.object.add(mesh); this.trash.push(g, m);
    // plain darkness behind the rim, where cliff and lining do not quite meet
    const back: number[] = [], rim: number[] = []; for (let k = 0; k < pos.length; k++) back.push(pos[k] - nor[k] * 0.9);
    for (let t = 0; t < idx.length; t += 3) { const x = pos[idx[t] * 3], z = pos[idx[t] * 3 + 2]; if (x > -242 || z < -594) rim.push(idx[t], idx[t + 1], idx[t + 2]); }
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(back, 3)); g2.setIndex(rim); g2.computeBoundingSphere();
    const m2 = new THREE.ShaderMaterial({ uniforms: { ...shared, ...tex }, side: THREE.DoubleSide, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${ATM}\n${LAND}\n${LANDTEX}\nvarying vec3 vP; void main() { if (vP.y > skHeight(vP.xz) - 0.25 || vP.y < skMagBed(vP.xz) + 0.1 || (vP.x > -227.8 && vP.z > -595.0)) discard; gl_FragColor = vec4(aAmbSky * 0.018, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    this.object.add(new THREE.Mesh(g2, m2)); this.trash.push(g2, m2);
  }

  /** Solid rock, for her and for the camera behind her */
  private walls(colliders: Collider[]) {
    const S = 1.1, nx = Math.ceil((MAG.x1 - MAG.x0) / S), nz = Math.ceil((MAG.z1 - MAG.z0) / S);
    for (const [y0, y1, ys] of [[-4, 4.2, [1.0, 2.4, 3.8]], [4.2, 6.6, [4.3, 5.4, 6.4]]] as [number, number, number[]][]) {
      const f = (x: number, z: number) => Math.max(...ys.map((y) => mag(x, y, z)));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = MAG.x0 + i * S, z = MAG.z0 + j * S, c = [[x, z], [x + S, z], [x + S, z + S], [x, z + S]].map(([a, b]) => [a, b, f(a, b)]), cut: number[][] = [];
        for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) % 4]; if (a[2] < 0 !== b[2] < 0) { const t = a[2] / (a[2] - b[2]); cut.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); } }
        for (let k = 0; k + 1 < cut.length; k += 2) {
          const [a, b] = [cut[k], cut[k + 1]], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.02) continue;
          let px = f(mx + 0.2, mz) - f(mx - 0.2, mz), pz = f(mx, mz + 0.2) - f(mx, mz - 0.2); const l = Math.hypot(px, pz) || 1; px /= l; pz /= l;
          const hi = Math.min(y1, Math.min(this.land(mx + px * 0.9, mz + pz * 0.9), this.land(mx, mz)) - 0.25); if (hi < Math.max(y0, magBed(mx, mz)) + 0.5) continue;
          colliders.push({ kind: 'box', x: mx + px * 0.75, z: mz + pz * 0.75, hx: L / 2 + 0.12, hz: 0.75, yaw: Math.atan2(px, pz), y0, y1: hi });
        }
      }
    }
    for (let x = MAG.x0 + 2; x < -230; x += 2.4) for (let z = MAG.z0 + 4; z < MAG.z1; z += 2.4) { // overhead, only ever met by the camera
      if (mag(x, 3, z) > 0) continue; let y = 3; while (y < 12 && mag(x, y, z) < 0) y += 0.4;
      if (y > magBed(x, z) + 2.4 && y < 11.5 && this.land(x, z) > y + 2.2) colliders.push({ kind: 'box', x, z, hx: 1.2, hz: 1.2, yaw: 0, y0: y - 0.3, y1: y + 1.8 });
    }
  }
  dispose() { this.trash.forEach((t) => t.dispose()); }
}
