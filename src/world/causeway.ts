import * as THREE from 'three';
import type { Collider, Ctx } from '../core/types';
import { Part, Stones, makeBasalt } from './basalt';
import { shared } from './atmosphere';
import { ATM, LAND } from './glsl';
import { COLUMN, type Column, type Island } from './island';

/** Lattice neighbours of a hexagon, one to each side, in the order its sides run */
const ROUND = [[[1, 0], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1]], [[1, 0], [1, 1], [0, 1], [-1, 0], [0, -1], [1, -1]]];

/** Basalt columns stepping down into the sea. Their places and heights are part of the island; this draws them and makes them solid. */
export class Causeway {
  readonly object = new THREE.Group();

  constructor(ctx: Ctx, island: Island, colliders: Collider[]) {
    this.object.name = 'causeway';
    const site = island.sites.causeway, r = ctx.rng('world/causeway'), low = ctx.quality === 'low';
    if (!site) return;
    const { columns } = island, at = new Map(columns.map((q) => [q.i * 1000 + q.j, q])), b = new Stones(), h = island.heightAt;
    const s = Math.sin(site.yaw), c = Math.cos(site.yaw), R = (COLUMN / Math.sqrt(3)) * 1.004;
    // lattice axes: rows run out to sea along (s, c), places along a row to the side (-c, s)
    const P = (x: number, z: number, side: number, along: number) => [x - c * side + s * along, z + s * side + c * along];
    const beside = (q: Column, k: number) => { const [di, dj] = ROUND[q.j & 1][k]; return at.get((q.i + di) * 1000 + q.j + dj); };
    const corner = (q: Column, k: number, m: number, y: number) => { const a = ((k - 0.5) / 6) * Math.PI * 2, [x, z] = P(q.x, q.z, Math.cos(a) * R * m, Math.sin(a) * R * m); return [x, y, z]; };
    const lean = (k: number, m: number) => { const a = ((k - 0.5) / 6) * Math.PI * 2, u = Math.cos(a), v = Math.sin(a); return [(-c * u + s * v) * m, 1, (s * u + c * v) * m]; };

    // how far the beach has come over each: the outermost low ones are nearly lost in it, and those behind them less and less
    const bury = new Map<Column, number>();
    let edge: Column[] = [];
    for (const q of columns) for (let k = 0; k < 6; k++) {
      if (beside(q, k)) continue;
      const [x, , z] = corner(q, k + 0.5, 1.9, 0), g = h(x, z);
      if (g < 0.35 || q.y - g > 1.0) continue;
      const v = Math.min(1, 1.12 - 0.62 * Math.max(0, q.y - g)); if (v > (bury.get(q) ?? 0)) { if (!bury.has(q)) edge.push(q); bury.set(q, v); }
    }
    for (let step = 0; step < 5; step++) {
      const next: Column[] = [];
      for (const q of edge) for (let k = 0; k < 6; k++) { const n = beside(q, k); if (!n || bury.has(n)) continue; const v = bury.get(q)! * 0.80 - Math.max(0, n.y - q.y) * 0.9; if (v > 0.12) { bury.set(n, v); next.push(n); } }
      edge = next;
    }

    // each is worn in its own way: tilted, hollowed like a socket or bossed like the ball that sat in it, corners gone, and a few with a piece split off
    const IN = 0.80;
    const shape = new Map(columns.map((q) => {
      const tip = r() < 0.14 ? 0.17 : 0.075, ta = (r() - 0.5) * tip, tb = (r() - 0.5) * tip, own = r(), socket = r();
      const dish = socket < 0.34 ? 0.045 + r() * 0.045 : socket > 0.80 ? -0.030 - r() * 0.025 : (r() - 0.4) * 0.03;
      const split = r() < 0.09 ? Math.floor(r() * 6) : -1, deep = 0.10 + r() * 0.16;
      const rim = Array.from({ length: 6 }, (_, k) => {
        const a = ((k - 0.5) / 6) * Math.PI * 2, y = q.y + Math.cos(a) * ta + Math.sin(a) * tb, gone = split >= 0 && (k === split || k === (split + 1) % 6) ? deep : 0, wear = 0.030 + r() * r() * 0.055;
        return { y: y - gone * 0.55, out: y - gone - wear, m: IN - r() * 0.07 - gone * 0.7 };
      });
      return [q, { rim, dish, own, tone: 0.76 + r() * 0.46, pool: dish > 0.045 && q.y < 3.4 && r() < 0.42 ? 1 : 0 }];
    }));
    for (const q of columns) {
      const w = shape.get(q)!, mid = [q.x, q.y - w.dish, q.z], sand = bury.get(q) ?? 0, slope = w.dish * 1.6;
      b.info = [w.tone, sand, w.own, Part.Top];
      for (let k = 0; k < 6; k++) {
        const n = (k + 1) % 6, e = w.rim[k], f = w.rim[n], E = corner(q, k, 1, e.out), F = corner(q, n, 1, f.out), ne = lean(k, 0.85), nf = lean(n, 0.85), up = [0, 1, 0];
        if (low) { b.vert(mid, up, 0, w.pool); b.vert(E, lean(k, 0.4), 1, w.pool); b.vert(F, lean(n, 0.4), 1, w.pool); }
        else {
          const G = corner(q, k, e.m, e.y), H = corner(q, n, f.m, f.y), ng = lean(k, 0.12 - slope), nh = lean(n, 0.12 - slope);
          b.vert(mid, up, 0, w.pool); b.vert(G, ng, e.m, w.pool); b.vert(H, nh, f.m, w.pool);
          b.vert(G, ng, e.m, w.pool); b.vert(E, ne, 1, w.pool); b.vert(F, nf, 1, w.pool); b.vert(G, ng, e.m, w.pool); b.vert(F, nf, 1, w.pool); b.vert(H, nh, f.m, w.pool);
        }
      }
      for (let k = 0; k < 6; k++) {
        const n = beside(q, k), m = (k + 1) % 6, e = w.rim[k].out, f = w.rim[m].out;
        // down to just below the lowest corner of the next, so that no light shows between them
        const E = corner(q, k, 1, e), F = corner(q, m, 1, f), foot = n ? Math.min(...shape.get(n)!.rim.map((p) => p.out)) - 0.05 : Math.min(h(E[0], E[2]), h(F[0], F[2]), h(q.x, q.z)) - 0.5;
        if (foot > Math.max(e, f)) continue;
        const D = [E[0], Math.min(foot, e), E[2]], C = [F[0], Math.min(foot, f), F[2]], half = R / 2, a = (k / 6) * Math.PI * 2, u = Math.cos(a), v = Math.sin(a), face = [-c * u + s * v, 0, s * u + c * v], tx = [F[0] - E[0], F[2] - E[2]];
        const ne = [face[0] - (tx[0] / R) * 0.42, 0, face[2] - (tx[1] / R) * 0.42], nf = [face[0] + (tx[0] / R) * 0.42, 0, face[2] + (tx[1] / R) * 0.42];
        // between two that lie in the sand there is no step to see, only the sand sloping from one to the other
        const lost = Math.min(sand, n ? bury.get(n) ?? 0 : sand * 0.8) > 0.42 && Math.max(e, f) - foot < 0.42;
        b.info = [w.tone, sand, w.own, lost ? Part.Sand : Part.Side];
        if (lost) { ne[1] = nf[1] = 1.1; }
        const u0 = k * R - half, u1 = k * R + half;
        b.vert(D, ne, u0, D[1]); b.vert(C, nf, u1, C[1]); b.vert(F, nf, u1, f); b.vert(D, ne, u0, D[1]); b.vert(F, nf, u1, f); b.vert(E, ne, u0, e);
      }
      colliders.push({ kind: 'cylinder', x: q.x, z: q.z, r: COLUMN * 0.585, /* round stones must meet at the corners of three, or she drops down the joint */ y0: q.y - 12, y1: q.y });
    }

    // sand blown and washed up against the outermost, so none stands on the beach like a tile
    const ground = (x: number, z: number) => [h(x - 0.8, z) - h(x + 0.8, z), 1.6, h(x, z - 0.8) - h(x, z + 0.8)], tossed: number[][] = [];
    for (const q of columns) for (let k = 0; k < 6; k++) {
      if (beside(q, k)) continue;
      const m = (k + 1) % 6, w = shape.get(q)!, luck = (i: number) => { const v = Math.sin(q.i * 12.99 + q.j * 78.23 + (i % 6) * 37.7) * 43758.5453; return v - Math.floor(v); };
      const foot = [k, m].map((i) => { const p = corner(q, i, 0.985, 0), g = h(p[0], p[2]); return { p, g, y: Math.min(w.rim[i].out + 0.03, g + (0.10 + 0.34 * luck(i)) * Math.min(1, Math.max(0, (g - 0.1) * 1.6))) }; });
      if (Math.max(foot[0].g, foot[1].g) < 0.2) continue;
      b.info = [1, 1, w.own, Part.Sand];
      const cut = low ? [0, 1] : [0, 0.4, 1], strip = foot.map((f, e) => { const i = e ? m : k, wide = 0.75 + 0.8 * luck(i + 11); return cut.map((t) => { const [x, , z] = corner(q, i, 0.985 + (wide * t) / R, 0), g = h(x, z), y = t === 1 ? g - 0.05 : Math.max(g - 0.02, g + (f.y - f.g) * (1 - t) ** 1.7); const N = ground(x, z), o = lean(i, 1); return { p: [x, y, z], n: [N[0] + o[0] * 0.5 * (1 - t), N[1], N[2] + o[2] * 0.5 * (1 - t)] }; }); });
      for (let t = 1; t < cut.length; t++) for (const [e, j] of [[0, t - 1], [0, t], [1, t], [0, t - 1], [1, t], [1, t - 1]]) b.vert(strip[e][j].p, strip[e][j].n, 0, 0);
      if (r() < 0.55) { const t = 0.15 + r() * 0.9, [x, , z] = corner(q, k + r(), 1 + t, 0); tossed.push([x, h(x, z) + 0.10 * (1 - t), z]); }
    }
    // round stones the sea has left against them, in the joints and in the hollows
    for (const q of columns) { const sand = bury.get(q) ?? 0; if (r() < 0.05 + 0.30 * sand && q.y < 2.6 && q.y > 0.7) { const k = Math.floor(r() * 6), hollow = shape.get(q)!.dish > 0.045, [x, , z] = corner(q, k, hollow ? r() * 0.3 : 0.94, 0); tossed.push([x, hollow ? q.y - shape.get(q)!.dish : shape.get(q)!.rim[k].out + 0.01, z]); } }
    if (!low) for (const [x, y, z] of tossed) for (let e = 1 + Math.floor(r() * 3); e > 0; e--) this.pebble(b, r, x + (r() - 0.5) * 0.30 * (e - 1), y, z + (r() - 0.5) * 0.30 * (e - 1));

    this.stone = makeBasalt(low, R);
    this.object.add(b.mesh(this.stone, !low));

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
  private stone?: THREE.Material;

  /** One rolled stone, bedded to its waist */
  private pebble(b: Stones, r: () => number, x: number, y: number, z: number) {
    const w = 0.045 + r() * r() * 0.10, t = w * (0.55 + r() * 0.25), d = w * (0.65 + r() * 0.3), turn = r() * 6.28, C = Math.cos(turn), S = Math.sin(turn), N = 8, rings = [[0.86, -0.5], [1, 0.05], [0.80, 0.60], [0, 1]];
    b.info = [0.8 + r() * 0.45, 0, r(), Part.Pebble];
    const put = (j: number, i: number) => { const a = (i / N) * 6.28319, X = Math.cos(a) * rings[j][0], Z = Math.sin(a) * rings[j][0], Y = rings[j][1], nx = X / w, nz = Z / d; b.vert([x + X * w * C + Z * d * S, y + Y * t, z - X * w * S + Z * d * C], [nx * C + nz * S, Y / t, -nx * S + nz * C], 0, Y * 0.5 + 0.5); };
    for (let j = 0; j < 3; j++) for (let i = 0; i < N; i++) { put(j, i); put(j + 1, i + 1); put(j, i + 1); if (j < 2) { put(j, i); put(j + 1, i); put(j + 1, i + 1); } }
  }

  dispose() { this.stone?.dispose(); (this.wash?.material as THREE.Material | undefined)?.dispose(); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
