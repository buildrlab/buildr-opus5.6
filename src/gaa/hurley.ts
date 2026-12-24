import * as THREE from 'three';

/** A hurley along +Y from the top of the grip, its flat faces towards +Z and -Z. */
export function hurleyGeometry(): THREE.BufferGeometry {
  // Distance along, half width, half thickness, how far the middle leans to the toe side.
  const cuts = [
    [0, 0.017, 0.013, 0], [0.012, 0.02, 0.016, 0], [0.04, 0.0165, 0.013, 0], [0.24, 0.0155, 0.0125, 0], [0.25, 0.0145, 0.0115, 0], [0.42, 0.016, 0.0115, 0],
    [0.56, 0.021, 0.0115, 0.002], [0.66, 0.031, 0.011, 0.008], [0.72, 0.043, 0.0105, 0.015], [0.77, 0.054, 0.01, 0.022], [0.82, 0.06, 0.009, 0.028],
    [0.86, 0.055, 0.0085, 0.031], [0.89, 0.038, 0.008, 0.03], [0.905, 0.012, 0.005, 0.026],
  ];
  const round = 12;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const wood = new THREE.Color(0xd9b57c);
  const grip = new THREE.Color(0x24324a);
  const band = new THREE.Color(0xa9adb0);
  cuts.forEach(([y, w, t, lean], k) => {
    for (let i = 0; i < round; i++) {
      const a = (i / round) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos.push(lean + w * Math.sign(c) * Math.abs(c) ** 0.7, y, t * Math.sign(s) * Math.abs(s) ** 0.8);
      const q = y < 0.245 ? grip : y > 0.835 && y < 0.88 ? band : wood;
      const shade = q === wood ? 0.92 + 0.08 * Math.cos(i * 2.4 + y * 9) : 1;
      col.push(q.r * shade, q.g * shade, q.b * shade);
      if (k) {
        const o = (k - 1) * round;
        const j = (i + 1) % round;
        idx.push(o + i, o + round + i, o + j, o + j, o + round + i, o + round + j);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
