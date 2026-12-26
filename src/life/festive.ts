/** What comes out of the drawer between Christmas Eve and the sixth of January. */
import type { Skull } from './player/head';
import * as THREE from 'three';
import { settle } from './steady';
import { bake, type FolkLook } from './player/folk';
import { woolHat } from './people/looks';
import type { PersonId } from '../story/people';

type Keep = <T extends { dispose(): void }>(t: T) => T;

/** Two holly leaves and three berries, facing +Z, about 11 cm across. */
export function holly(trash: { dispose(): void }[]): THREE.Mesh {
  const scrap: { dispose(): void }[] = [];
  const temp: Keep = (t) => (scrap.push(t), t);
  const g = new THREE.Group();
  const outline = new THREE.Shape();
  // A spike at the end of every scallop.
  outline.moveTo(0, 0);
  const N = 4;
  for (const s of [1, -1])
    for (let k = 0; k < N; k++) {
      const i = s > 0 ? k : N - 1 - k;
      const at = (n: number) => [
        0.062 * (n / N),
        0.0165 * Math.sin(Math.PI * Math.min(1, n / N) * 0.92 + 0.06) + (n === N ? -0.002 : 0.004),
      ];
      const [ax, ay] = at(s > 0 ? i : i + 1);
      const [bx, by] = at(s > 0 ? i + 1 : i);
      if (k === 0 && s > 0) outline.lineTo(ax, ay * s);
      outline.quadraticCurveTo((ax + bx) / 2, ((ay + by) / 2 - 0.0085) * s, bx, by * s);
    }
  outline.closePath();
  const green = temp(new THREE.MeshStandardMaterial({ color: 0x1f6b33 }));
  const red = temp(new THREE.MeshStandardMaterial({ color: 0xd3201c }));
  for (const [turn, tip] of [
    [0.45, 0.25],
    [Math.PI - 0.45, 0.25],
    [Math.PI / 2, 0.1],
  ]) {
    const leaf = temp(new THREE.ExtrudeGeometry(outline, { depth: 0.0025, bevelEnabled: false, curveSegments: 4 }));
    const p = leaf.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.abs(p.getY(i)) * 0.5 + 0.004 * Math.sin(p.getX(i) * 90));
    leaf.computeVertexNormals();
    const o = new THREE.Mesh(leaf, green);
    o.rotation.set(0, -tip, turn, 'ZYX');
    g.add(o);
  }
  for (const [x, y] of [
    [0.008, 0.002],
    [-0.008, 0.003],
    [0, -0.01],
  ]) {
    const b = new THREE.Mesh(temp(new THREE.SphereGeometry(0.0085, 12, 9)), red);
    b.position.set(x, y, 0.011);
    g.add(b);
  }
  const geo = bake(g);
  const mat = settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, side: THREE.DoubleSide }));
  trash.push(geo, mat);
  for (const s of scrap) s.dispose();
  const out = new THREE.Mesh(geo, mat);
  out.castShadow = true;
  return out;
}

/** A wren boy's hat: a tall sheaf of straw tied at the top, with a fringe to the shoulders and a gap to see out of. */
const straw = (keep: Keep) => {
  const g = new THREE.Group();
  const tones = [0xd9b765, 0xc49c48, 0xe9cf8b, 0xb1863a].map((c) => keep(new THREE.MeshStandardMaterial({ color: c })));
  const cone = keep(new THREE.CylinderGeometry(0.02, 0.142, 0.33, 40, 6, true));
  const p = cone.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const r = 1 + 0.05 * Math.sin(a * 20) + 0.03 * Math.sin(a * 7 + p.getY(i) * 30);
    p.setX(i, p.getX(i) * r);
    p.setZ(i, p.getZ(i) * r * 1.04);
  }
  cone.computeVertexNormals();
  const hat = new THREE.Mesh(cone, tones[0]);
  hat.position.set(0, 0.215, -0.02);
  g.add(hat);
  const stalk = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, m: number) => {
    const d = new THREE.Vector3(bx - ax, by - ay, bz - az);
    const o = new THREE.Mesh(keep(new THREE.CylinderGeometry(r * 0.7, r, d.length(), 4)), tones[m % 4]);
    o.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.add(o);
  };
  const n = (i: number) => Math.sin(i * 12.9898) * 0.5 + 0.5;
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2;
    stalk(
      Math.sin(a) * 0.146,
      0.05,
      Math.cos(a) * 0.152 - 0.02,
      Math.sin(a) * 0.024,
      0.37,
      Math.cos(a) * 0.024 - 0.02,
      0.0065,
      i + (i >> 2),
    );
    // The brush at the very top.
    if (i % 3 === 0)
      stalk(
        Math.sin(a) * 0.012,
        0.36,
        Math.cos(a) * 0.012 - 0.02,
        Math.sin(a) * 0.06,
        0.5 + 0.05 * n(i),
        Math.cos(a) * 0.06 - 0.02,
        0.005,
        i,
      );
  }
  for (let i = 0; i < 62; i++) {
    const a = (i / 62) * Math.PI * 2;
    const front = Math.cos(a) > 0.62;
    const top = front ? -0.018 : 0.055;
    const r = 0.142 + 0.012 * n(i);
    stalk(
      Math.sin(a) * r,
      top,
      Math.cos(a) * r * 1.05 - 0.018,
      Math.sin(a) * (r + 0.03 + 0.02 * n(i + 9)),
      -0.17 - 0.05 * n(i + 3),
      Math.cos(a) * (r + 0.03) * 1.05 - 0.018,
      0.0058,
      i * 3 + 1,
    );
  }
  // Two plaited bands hold it all together, one across the nose.
  for (const [y, r, c] of [
    [0.058, 0.153, 0x9d2b25],
    [-0.02, 0.153, 0x2f6b3c],
    [0.352, 0.03, 0x9d2b25],
  ]) {
    const band = new THREE.Mesh(keep(new THREE.TorusGeometry(r, 0.0085, 6, 36)), keep(new THREE.MeshStandardMaterial({ color: c })));
    band.position.set(0, y, -0.02);
    band.rotation.x = Math.PI / 2;
    band.scale.y = 1.05;
    g.add(band);
  }
  return g;
};

const both =
  (...parts: NonNullable<FolkLook['head']>[]) =>
  (keep: Keep, skull: Skull) => {
    const g = new THREE.Group();
    for (const p of parts) g.add(p(keep, skull));
    return g;
  };

const HATS: Partial<Record<PersonId, [number, number]>> = {
  tadhg: [0xb4231f, 0xf3eddc],
};

/** The same person, dressed for the season. */
export function dressed(id: PersonId, look: FolkLook, wren: boolean): FolkLook {
  if (wren && (id === 'tadhg' || id === 'grainne')) return { ...look, hair: { ...look.hair, capped: true }, head: straw };
  const hat = HATS[id];
  if (!hat) return look;
  const wool = woolHat(...hat);
  return {
    ...look,
    cap: undefined,
    bun: false,
    hair: { ...look.hair, capped: true },
    head: look.head ? both(look.head, wool) : wool,
    headCloth: look.head ? undefined : 'wool',
  };
}
