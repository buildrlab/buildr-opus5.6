/** Fieldstones for cairns and markers: knocked about rather than round, with grain, lichen and, if asked, a coat of limewash. */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { patch } from './timber';

/** One stone about `r` across the middle, no two seeds alike. It stands on its flattest side. */
export function stone(r: number, seed: number, detail = 3): THREE.BufferGeometry {
  const ball = new THREE.IcosahedronGeometry(1, detail);
  ball.deleteAttribute('normal').deleteAttribute('uv');
  const g = mergeVertices(ball, 1e-4);
  ball.dispose();
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  // Broad faces where it broke, at every slant.
  const cuts = Array.from({ length: 9 }, (_, i) => {
    const a = seed * 2.7 + i * 2.4;
    const y = Math.sin(seed * 1.3 + i * 1.9) * 0.9;
    const f = Math.sqrt(1 - y * y);
    return { n: new THREE.Vector3(Math.cos(a) * f, y, Math.sin(a) * f), at: 0.74 + 0.14 * Math.sin(seed * 5 + i * 3.1) };
  });
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let k = 1 + 0.07 * Math.sin(v.x * 3.1 + seed) + 0.06 * Math.sin(v.y * 4.3 + v.z * 2.2 + seed * 3) + 0.03 * Math.sin(v.z * 9 + v.x * 7 + seed);
    for (const c of cuts) {
      const d = v.dot(c.n) * k;
      if (d > c.at) k *= 1 - (1 - c.at / d) * 0.88;
    }
    v.multiplyScalar(k * r);
    p.setXYZ(i, v.x * 1.2, v.y * 0.78, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** What it is made of. `lime` is how much of a whitewashed coat is left on it. */
export function fieldstone(color: number, lime = 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
  patch(m, `stone-${lime}`, '', /* glsl */ `
    vec2 s = vAt.xz + vAt.y * vec2(0.83, -0.61);
    float px = fwidth(s.x) + fwidth(s.y);
    float lumps = veil(s * 9.0), grit = mix(0.5, veil(s * 70.0), holds(px * 70.0)), fine = mix(0.5, veil(s * 240.0), holds(px * 240.0));
    float crust = smoothstep(0.60, 0.70, veil(s * 13.0 + 5.0) * 0.75 + 0.3 * grit);
    float coat = ${lime.toFixed(2)} * smoothstep(0.34, 0.46, veil(s * 11.0 + 21.0) * 0.55 + 0.25 * grit + 0.30 * veil(s * 4.0 + 8.0) + smoothstep(-0.10, 0.16, vAt.y) * 0.22);
    // splashed with the road, and green where the grass holds the wet to it
    float foot = smoothstep(0.02, -0.20, vAt.y + 0.10 * (lumps - 0.5));
    diffuseColor.rgb *= 0.66 + 0.34 * lumps + 0.24 * grit + 0.12 * fine;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.50, 0.36), 0.55 * crust);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.72, 0.65) * (0.70 + 0.22 * lumps + 0.14 * grit), coat);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.50, 0.50, 0.34), foot * ${lime > 0 ? '0.8' : '0.0'});
    rise = 0.009 * lumps + 0.0022 * grit + 0.0006 * fine + 0.0012 * coat;`,
  'roughnessFactor = 0.95;');
  return m;
}
