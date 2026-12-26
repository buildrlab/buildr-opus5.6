import * as THREE from 'three';

/**
 * What the lightest setting can leave out without anyone seeing it go. A phone spends as long on asking for a thing
 * to be drawn as on drawing it, and a point of the shadow map is four centimetres across.
 */

/** Cuts something that covers the whole map into pieces that can be passed over when they are out of view. They share its corners, so nothing is stored twice but the order they are drawn in. */
export function parcel(mesh: THREE.Mesh, size = 90, least = 1500): THREE.Object3D {
  const from = mesh.geometry, at = from.attributes.position, had = from.index, n = had ? had.count : at.count, kept: number[][] = [];
  let left: number[] = []; for (let i = 0; i < n; i++) left.push(had ? had.getX(i) : i);
  // odds and ends are gathered over wider and wider ground, and the last of them go together: asking for each on its own would cost more than it saves
  for (let s = size; left.length && s <= size * 4; s *= 2) {
    const heaps = new Map<string, number[]>();
    for (let i = 0; i < left.length; i += 3) {
      const key = `${Math.floor(at.getX(left[i]) / s)},${Math.floor(at.getZ(left[i]) / s)}`;
      let h = heaps.get(key); if (!h) heaps.set(key, (h = []));
      h.push(left[i], left[i + 1], left[i + 2]);
    }
    left = []; for (const h of heaps.values()) if (h.length < least * 3) for (const i of h) left.push(i); else kept.push(h);
  }
  if (left.length) kept.push(left);
  if (kept.length < 2) return mesh;
  const all = new THREE.Group(); all.name = mesh.name; all.matrixAutoUpdate = false; all.visible = mesh.visible;
  for (const h of kept) {
    const g = new THREE.BufferGeometry(); if (h === kept[0]) g.userData = from.userData; for (const k in from.attributes) g.setAttribute(k, from.attributes[k]);
    g.setIndex(at.count > 65535 ? new THREE.Uint32BufferAttribute(h, 1) : new THREE.Uint16BufferAttribute(h, 1));
    const box = new THREE.Box3(), p = new THREE.Vector3(); for (const i of h) box.expandByPoint(p.fromBufferAttribute(at as THREE.BufferAttribute, i));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    g.computeBoundingSphere = () => {}; // asked again, it would measure every corner there is and not only those this piece uses
    const m = new THREE.Mesh(g, mesh.material); m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.matrixAutoUpdate = false; all.add(m);
  }
  return all;
}

/** Eyes, buttons and collars throw no shadow that shows within the shadow of the body they are on, and hands none that shows from a few steps off. */
export class Sieve {
  private wait = 0; private off = new WeakSet<THREE.Object3D>(); private p = new THREE.Vector3();

  update(dt: number, scene: THREE.Object3D, eye: THREE.Vector3) {
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.5; this.walk(scene, false, eye);
  }

  private walk(o: THREE.Object3D, boned: boolean, eye: THREE.Vector3) {
    if (!o.visible) return;
    const m = o as THREE.Mesh;
    if (boned && m.isMesh && (m.castShadow || this.off.has(m))) {
      const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      const e = m.matrixWorld.elements, r = g.boundingSphere!.radius * Math.hypot(e[0], e[1], e[2]);
      if (r < 0.1) {
        const cast = !!m.parent && m.parent.name.startsWith('hand') && this.p.setFromMatrixPosition(m.matrixWorld).distanceToSquared(eye) < 16;
        if (cast) this.off.delete(m); else this.off.add(m);
        m.castShadow = cast;
      }
    }
    const b = boned || (o as THREE.Bone).isBone === true, k = o.children;
    for (let i = 0; i < k.length; i++) this.walk(k[i], b, eye);
  }
}
