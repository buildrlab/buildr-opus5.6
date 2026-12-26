/** Where the drawn top of a dry stone wall really is. What stops a walker is a plain box, and the stones stand a hand above it or below. */
import * as THREE from 'three';

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const ball = new THREE.Sphere();

/**
 * The highest thing drawn over each of `spots` between `low` and `high`, or -Infinity. It goes through every triangle
 * close by, so it is for asking once about somewhere that somebody is going to stay.
 */
export function drawnTops(root: THREE.Object3D, spots: readonly { x: number; z: number }[], low: number, high: number): number[] {
  const out = spots.map(() => -Infinity);
  const [x0, x1] = [Math.min(...spots.map((s) => s.x)), Math.max(...spots.map((s) => s.x))];
  const [z0, z1] = [Math.min(...spots.map((s) => s.z)), Math.max(...spots.map((s) => s.z))];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || m.name === 'terrain' || m.name === 'sea') return;
    const g = m.geometry;
    const at = g.attributes.position;
    if (!at) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    ball.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld);
    if (Math.hypot(ball.center.x - spots[0].x, ball.center.z - spots[0].z) > ball.radius + 1) return;
    const n = g.index ? g.index.count : at.count;
    const get = (i: number, v: THREE.Vector3) => v.fromBufferAttribute(at, g.index ? g.index.getX(i) : i).applyMatrix4(m.matrixWorld);
    for (let i = 0; i < n; i += 3) {
      get(i, a);
      if (a.x < x0 - 1.5 || a.x > x1 + 1.5 || a.z < z0 - 1.5 || a.z > z1 + 1.5) continue;
      get(i + 1, b);
      get(i + 2, c);
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (Math.abs(area) < 1e-9) continue;
      spots.forEach((s, k) => {
        const u = ((s.x - a.x) * (c.z - a.z) - (c.x - a.x) * (s.z - a.z)) / area;
        const v = ((b.x - a.x) * (s.z - a.z) - (s.x - a.x) * (b.z - a.z)) / area;
        if (u < 0 || v < 0 || u + v > 1) return;
        const y = a.y + (b.y - a.y) * u + (c.y - a.y) * v;
        if (y > out[k] && y > low && y < high) out[k] = y;
      });
    }
  });
  return out;
}
