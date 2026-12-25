/** What he carries, and what he leaves behind him: a lantern, a ladder, and straw rope tied with a small, tidy knot. */
import * as THREE from 'three';

function builder(g: THREE.Group) {
  return (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
}

/** A storm lantern, hung from its handle: the middle of the glass is 0.14 up. */
export function lantern(): THREE.Group {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x2c3032, roughness: 0.5, metalness: 0.6 });
  const glass = new THREE.MeshBasicMaterial({ color: 0xffc46a });
  const part = builder(g);
  part(new THREE.CylinderGeometry(0.075, 0.085, 0.07, 14), iron, 0, 0.035, 0);
  part(new THREE.CylinderGeometry(0.05, 0.055, 0.13, 14), glass, 0, 0.14, 0);
  part(new THREE.CylinderGeometry(0.03, 0.07, 0.06, 14), iron, 0, 0.235, 0);
  part(new THREE.TorusGeometry(0.075, 0.006, 6, 20, Math.PI), iron, 0, 0.25, 0);
  g.userData.glass = glass;
  return g;
}

export const LADDER = 3.1;
/** Along z, on its edge: the upper rail is at 0 and the lower one below it. */
export function ladder(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a7a60, roughness: 0.9 });
  const part = builder(g);
  for (const y of [0, -0.36]) part(new THREE.CylinderGeometry(0.02, 0.026, LADDER, 8), wood, 0, y, 0).rotation.x = Math.PI / 2;
  for (let k = 0; k < 9; k++) part(new THREE.CylinderGeometry(0.013, 0.013, 0.36, 6), wood, 0, -0.18, (k / 8 - 0.5) * (LADDER - 0.34));
  for (const mesh of g.children) mesh.castShadow = true;
  return g;
}

let straw: THREE.MeshStandardMaterial | null = null;
/** New straw rope, a good deal paler than anything it is tied to. */
function rope(): THREE.MeshStandardMaterial {
  if (straw) return straw;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      // Two strands, laid round each other, with the straws showing in them.
      const lay = Math.abs(Math.sin(((x + y * 2) / size) * Math.PI * 2));
      const stalk = 0.86 + 0.14 * Math.sin((x * 7 + y * 3) * 1.7);
      const k = (0.62 + 0.38 * Math.sqrt(lay)) * stalk;
      data.set([236 * k, 204 * k, 136 * k, 255], (y * size + x) * 4);
    }
  const map = new THREE.DataTexture(data, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  straw = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
  return straw;
}

/** Rope along `points`, `r` thick. */
export function roped(points: THREE.Vector3[], r: number, closed = false): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const length = curve.getLength();
  const geometry = new THREE.TubeGeometry(curve, Math.min(300, Math.max(72, Math.round(length * (closed ? 90 : 40)))), r, 10, closed);
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * length * (0.09 / r));
  const mesh = new THREE.Mesh(geometry, rope());
  mesh.castShadow = true;
  return mesh;
}

/** The knot, lying in the xy plane and facing +z, with the rope coming in along x from either side: a reef knot, its ends cut short and square. */
export function knot(r = 0.011): THREE.Group {
  const g = new THREE.Group();
  const k = r / 0.011;
  // Two bights, each lying over both parts of the other: this one from the left, and the same turned half round.
  const half = (s: number) => [
    [-0.13, 0, -0.004], [-0.075, 0.007, -0.002], [-0.038, 0.0125, -0.002], [0, 0.03, 0.012], [0.029, 0.03, 0.021], [0.044, 0, 0.025],
    [0.029, -0.03, 0.021], [0, -0.0135, 0.012], [-0.038, -0.0125, -0.002], [-0.066, -0.021, 0.003], [-0.088, -0.034, 0.008],
  ].map(([x, y, z]) => new THREE.Vector3(x * s * k, y * s * k, z * k));
  for (const s of [1, -1]) {
    const points = half(s);
    g.add(roped(points, r));
    const end = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.004 * k, 10), rope());
    const last = points[points.length - 1];
    end.position.copy(last);
    end.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), last.clone().sub(points[points.length - 2]).normalize());
    g.add(end);
  }
  return g;
}
