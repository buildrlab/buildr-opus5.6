import * as THREE from 'three';
import type { Collider, Ctx } from '../core/types';
import { Builder, Surf } from './build';
import { shared } from './atmosphere';
import { ATM, LAND } from './glsl';
import { COLUMN, type Island } from './island';

/** Lattice neighbours of a hexagon, one to each side, in the order its sides run */
const ROUND = [[[1, 0], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1]], [[1, 0], [1, 1], [0, 1], [-1, 0], [0, -1], [1, -1]]];

/** Basalt columns stepping down into the sea. Their places and heights are part of the island; this draws them and makes them solid. */
export class Causeway {
  readonly object = new THREE.Group();

  constructor(ctx: Ctx, island: Island, built: THREE.Material, colliders: Collider[]) {
    this.object.name = 'causeway';
    const site = island.sites.causeway, r = ctx.rng('world/causeway'), low = ctx.quality === 'low';
    if (!site) return;
    const { columns } = island, at = new Map(columns.map((q) => [q.i * 1000 + q.j, q])), b = new Builder(r);
    const s = Math.sin(site.yaw), c = Math.cos(site.yaw), R = (COLUMN / Math.sqrt(3)) * 1.004;
    // lattice axes: rows run out to sea along (s, c), places along a row to the side (-c, s)
    const P = (x: number, z: number, side: number, along: number) => [x - c * side + s * along, z + s * side + c * along];
    b.basalt = true;
    for (const q of columns) {
      // each is a little tilted, a little dished, and its corners are never quite regular
      const ta = (r() - 0.5) * 0.09, tb = (r() - 0.5) * 0.09, dish = (r() - 0.55) * 0.09, tone = 0.72 + r() * 0.42;
      const rim = Array.from({ length: 6 }, (_, k) => {
        const a = ((k - 0.5) / 6) * Math.PI * 2, u = Math.cos(a), v = Math.sin(a), [x, z] = P(q.x, q.z, u * R, v * R);
        return { x, y: q.y + u * ta + v * tb, z, n: [(-c * u + s * v) * 0.42, 1, (s * u + c * v) * 0.42] };
      });
      const mid = [q.x, q.y - dish, q.z], up = [0, 1, 0];
      b.set(Surf.Stone, q.y > 5.5 ? 0x75736f : 0x82807b);
      for (let k = 0; k < 6; k++) {
        const e = rim[k], f = rim[(k + 1) % 6];
        b.cap(mid, [e.x, e.y, e.z], [f.x, f.y, f.z], up, e.n, f.n, tone);
      }
      b.set(Surf.Stone, 0x5a5855);
      for (let k = 0; k < 6; k++) {
        const [di, dj] = ROUND[q.j & 1][k], n = at.get((q.i + di) * 1000 + q.j + dj), e = rim[k], f = rim[(k + 1) % 6];
        const foot = n ? n.y - 0.12 : Math.min(island.heightAt(e.x, e.z), island.heightAt(f.x, f.z), island.heightAt(q.x, q.z)) - 0.5;
        if (foot > q.y - 0.04) continue;
        // drums of stone, one on another
        const drums = low ? 1 : Math.max(1, Math.round((q.y - foot) / 0.95));
        for (let d = 0; d < drums; d++) {
          const t0 = d / drums, t1 = (d + 1) / drums, y = (w: { y: number }, t: number) => foot + (w.y - foot) * t;
          b.stone([e.x, y(e, t0), e.z], [f.x, y(f, t0), f.z], [f.x, y(f, t1), f.z], [e.x, y(e, t1), e.z], [q.x, y(e, (t0 + t1) / 2), q.z], tone * (0.85 + r() * 0.25), drums > 1);
        }
      }
      colliders.push({ kind: 'cylinder', x: q.x, z: q.z, r: COLUMN * 0.53, y0: q.y - 12, y1: q.y });
    }
    this.object.add(b.mesh(built, !low));

    // white water: a skirt round every stone the sea can reach, lying on the tide wherever that stands
    const pos: number[] = [], out: number[] = [], top: number[] = [];
    for (const q of columns) for (let k = 0; k < 6; k++) {
      if (q.y > 3.2 || island.heightAt(q.x, q.z) > 0.6) continue;
      const [di, dj] = ROUND[q.j & 1][k], n = at.get((q.i + di) * 1000 + q.j + dj);
      if (n && n.y > q.y - 0.05) continue;
      const a0 = ((k - 0.5) / 6) * Math.PI * 2, a1 = ((k + 0.5) / 6) * Math.PI * 2, reach = 1.5 + r() * 0.9;
      const V = (a: number, u: number) => { const [x, z] = P(q.x, q.z, Math.cos(a) * (R * 0.96 + u * reach), Math.sin(a) * (R * 0.96 + u * reach)); pos.push(x, 0, z); out.push(u); top.push(n ? Math.min(q.y, n.y) : -99, q.y); };
      V(a0, 0); V(a1, 0); V(a1, 1); V(a0, 0); V(a1, 1); V(a0, 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aOut', new THREE.Float32BufferAttribute(out, 1)); g.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 2));
    const foam = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...shared }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `${ATM}\nattribute float aOut; attribute vec2 aTop; varying vec3 vW; varying float vO, vB;
      void main() {
        // the swell heaps up on the seaward stones and drains off again; where the stone outside is drowned too, only a wash runs over it
        float ph = aTime * 0.62 + dot(position.xz, vec2(${(s * 0.21).toFixed(4)}, ${(c * 0.21).toFixed(4)})) + sin(position.x * 0.31) * 0.5;
        vB = 0.5 + 0.5 * sin(-ph); vO = aOut;
        vW = vec3(position.x, aTide + 0.07 + (0.10 + 0.30 * aStorm) * vB * (1.0 - aOut), position.z);
        float on = step(aTide - 0.45, aTop.y) * step(aTop.x, aTide + 0.05);
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, on);
      }`,
      fragmentShader: /* glsl */ `${ATM}\n${LAND}\nvarying vec3 vW; varying float vO, vB;
      void main() {
        vec2 q = vW.xz; float d = distance(vW, cameraPosition);
        float a = texture2D(tNoise, q * 0.23 + vec2(aTime * 0.013, -aTime * 0.009)).g, b = texture2D(tNoise, q * 0.71 - aTime * 0.017).g;
        float web = a * 0.55 + b * 0.45, vein = smoothstep(0.10, 0.02, abs(a - 0.5)) * 0.8 + smoothstep(0.10, 0.02, abs(b - 0.49)) * 0.6;
        float reach = 0.30 + 0.62 * vB + 0.3 * aStorm, near = smoothstep(reach, reach * 0.25, vO + (web - 0.5) * 0.7);
        float f = max(near * smoothstep(0.36, 0.56, web + near * 0.16), vein * smoothstep(1.0, 0.35, vO) * 0.42) * smoothstep(1.0, 0.75, vO);
        vec3 col = vec3(0.82, 0.88, 0.88) * (aAmbSky * 0.75 + aSunCol * skSunAt(vW) * 0.42 * (0.35 + max(aSunDir.y, 0.0))) + skBeams(vW, vec3(0.0, 1.0, 0.0)) * 0.3;
        vec4 hz = skHaze(cameraPosition, vW);
        gl_FragColor = vec4(mix(col, hz.rgb, hz.w), clamp(f, 0.0, 1.0) * 0.92 * smoothstep(420.0, 160.0, d));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    foam.renderOrder = 11; foam.name = 'wash'; foam.geometry.computeBoundingSphere();
    this.object.add(foam);
    this.wash = foam;
  }
  private wash?: THREE.Mesh;

  dispose() { (this.wash?.material as THREE.Material | undefined)?.dispose(); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
