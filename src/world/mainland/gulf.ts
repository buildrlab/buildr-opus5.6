import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { ATM } from '../glsl';
import type { MainlandMap } from './map';
import { paces } from './trail';

/** Fulmars and kittiwakes on the air between the path and the sea: far enough below her to be specks, which is what tells how high she is. */
export class Gulf {
  readonly mesh: THREE.Mesh;
  private mid = new THREE.Vector3();
  constructor(ctx: Ctx, m: MainlandMap) {
    const r = ctx.rng('mainland/gulf'), n = ctx.quality === 'low' ? 90 : ctx.quality === 'medium' ? 150 : 220, way = paces(m, 4);
    // a body and two wings that bend at the wrist: x across, z along, w how far out on the wing
    const V: number[] = [], tri = (...p: number[][]) => p.forEach((q) => V.push(...q));
    const nose = [0, 0, 0.36, 0], tail = [0, 0, -0.34, 0];
    for (const s of [-1, 1]) {
      const side = [0.075 * s, 0.01, 0.02, 0], a = [0.30 * s, 0, 0.15, 0.45], b = [0.30 * s, 0, -0.04, 0.45], tip = [0.74 * s, 0, -0.06, 1];
      tri(nose, side, tail); tri([0.05 * s, 0, 0.16, 0], a, [0.05 * s, 0, -0.08, 0]); tri(a, b, [0.05 * s, 0, -0.08, 0]); tri(a, tip, b);
    }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V.filter((_, i) => i % 4 !== 3), 3)); g.setAttribute('aOut', new THREE.Float32BufferAttribute(V.filter((_, i) => i % 4 === 3), 1));
    const ring = new Float32Array(n * 4), way2 = new Float32Array(n * 4); let k = 0;
    // over the water off the foot of the cliffs, all along the walk
    const over: [number, number][] = [];
    for (const p of way) for (const s of [-1, 1]) for (let d = 30; d < 320; d += 10) { const x = p.x - p.dz * s * d, z = p.z + p.dx * s * d; if (m.inland(x, z) < -6 && x < -200) { over.push([x, z]); break; } }
    for (; k < n && over.length; k++) {
      const [x, z] = over[Math.floor(r() * over.length)], out = r();
      ring.set([x + (r() - 0.5) * 30, 14 + 118 * Math.pow(r(), 1.2), z + (r() - 0.5) * 30, 9 + 26 * out], k * 4);
      way2.set([r() * 6.283, (r() < 0.5 ? -1 : 1) * (7 + 4 * r()) / (9 + 26 * out), r(), 0.9 + 0.5 * r()], k * 4);
    }
    g.setAttribute('aRing', new THREE.InstancedBufferAttribute(ring, 4)); g.setAttribute('aWay', new THREE.InstancedBufferAttribute(way2, 4)); g.instanceCount = k;
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    mat.customProgramCacheKey = () => 'gulf';
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aOut; attribute vec4 aRing, aWay; varying vec3 vBird;\n${ATM}`)
        .replace('#include <begin_vertex>', /* glsl */ `
          float a = aWay.x + aTime * aWay.y, turn = sign(aWay.y), reach = aRing.w * (1.0 + 0.35 * sin(a * 0.37 + aWay.z * 9.0));
          vec3 at = vec3(aRing.x + cos(a) * reach, aRing.y + 5.0 * sin(a * 0.53 + aWay.z * 6.0), aRing.z + sin(a) * reach * 0.7);
          vec2 to = normalize(vec2(-sin(a), cos(a) * 0.7)) * turn;
          // stiff-winged for a long glide, then a few quick beats
          float beat = smoothstep(0.55, 0.75, sin(aTime * 0.7 + aWay.z * 40.0)) * sin(aTime * 21.0 + aWay.z * 30.0), up = aOut * (0.10 + 0.34 * beat);
          vec3 q = position * aWay.w * (1.0 + 0.9 * smoothstep(60.0, 260.0, distance(at, cameraPosition))); // the eye picks out a bird from farther off than a screen can draw one
          float lean = -0.55 * turn, c1 = cos(lean), s1 = sin(lean); q.y += up * aWay.w; q.xy = vec2(q.x * c1 - q.y * s1, q.x * s1 + q.y * c1);
          vec3 transformed = at + vec3(q.x * to.y + q.z * to.x, q.y, -q.x * to.x + q.z * to.y);
          float under = smoothstep(0.75, 0.95, aOut);
          vBird = mix(vec3(0.86, 0.87, 0.86), vec3(0.30, 0.32, 0.35), max(under, 0.45 * step(0.2, aOut))) * (aAmbSky * 0.85 + aSunCol * (0.16 + 0.20 * max(aSunDir.y, 0.0)));`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBird;').replace('#include <color_fragment>', 'diffuseColor.rgb = vBird;');
    };
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.name = 'gulf birds';
    const p = way[way.length - 40]; this.mid.set(p.x, 120, p.z);
  }
  /** They go to roost in the dark and sit out a gale. */
  update(eye: THREE.Vector3, storm: number, day: number) { this.mesh.visible = eye.distanceTo(this.mid) < 620 && storm < 0.6 && day > 0.22 && day < 0.82; }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
