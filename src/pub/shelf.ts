/** Two boards beside the door, for whatever Bosun has dug up on this island. What is still in the ground has only its card. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Ctx, StoryLine } from '../core/types';
import { dug } from '../finds';
import { things } from '../finds/things';
import { grain, timber } from '../game/timber';

const line = (text: string, hold = 4): StoryLine => ({ text, hold });
export const SHELF_WORDS = {
  none: [
    [line('Eight cards, and nothing standing behind any of them.'), line('“For what the island is sitting on,” it says over it. Bosun looks away.')],
    [line('Eight empty places. When Bosun stops and stares at a bit of ground, follow him.', 5)],
  ],
  some: [
    [line("They're keeping what Bosun finds. Somebody has dusted it.")],
    [line('Every one of them was somebody\'s, and every one of them was looked for.', 4.5)],
    [line('The cards with nothing behind them are the ones Bosun is still working on.', 4.5)],
  ],
  all: [
    [line('Eight cards and eight things. Three thousand years of people putting something down for a minute.', 5)],
    [line('There\'s a ninth card, smaller. “Dug by Bosun. Do not feed him, he has eaten.”', 5)],
  ],
};

const WIDE = 0.86;
/** Heights of the two boards. */
const ROWS = [1.62, 1.3];

function paint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g;
  if (o !== g) g.dispose();
  o.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const n = o.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  o.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return o;
}
const turned = (hex: number, rings: [number, number][], n = 20) => paint(new THREE.LatheGeometry(rings.map(([r, y]) => new THREE.Vector2(r, y)), n), hex);
const rod = (hex: number, a: [number, number, number], b: [number, number, number], r: number, r1 = r) => {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const d = q.clone().sub(p);
  const g = new THREE.CylinderGeometry(r1, r, d.length(), 7);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return paint(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), hex);
};
const ball = (hex: number, r: number, y: number) => paint(new THREE.SphereGeometry(r, 18, 12).translate(0, y, 0), hex);
const hoop = (hex: number, r: number, t: number) => paint(new THREE.TorusGeometry(r, t, 6, 24), hex);
/** A coin or a button, leaning back on a little wooden block. */
const disc = (hex: number, rim: number, r: number, marks: THREE.BufferGeometry[]) => {
  const face = [paint(new THREE.CylinderGeometry(r, r, 0.006, 28).rotateX(Math.PI / 2), hex), hoop(rim, r * 0.92, 0.0035).translate(0, 0, 0.003), ...marks];
  for (const g of face) g.translate(0, r, 0).rotateX(-0.22).translate(0, 0.012, 0);
  return [...face, paint(new THREE.BoxGeometry(r * 1.6, 0.016, 0.04).translate(0, 0.008, 0.004), 0x3a2618)];
};

/** Each stands on the origin and faces +z. */
const MAKE: Record<string, () => THREE.BufferGeometry[]> = {
  penny: () => disc(0xc9ccd0, 0x8d9298, 0.045, [ball(0xa9aeb4, 0.014, 0.008).scale(1, 1, 0.35).translate(0, 0, 0.004), rod(0xa9aeb4, [-0.016, -0.02, 0.004], [0.016, -0.02, 0.004], 0.005)]),
  pin: () => [
    rod(0x9a6a2e, [0, 0.012, 0], [0.012, 0.145, -0.01], 0.0022, 0.0045),
    hoop(0xb98238, 0.026, 0.0052).translate(0.013, 0.15, -0.01),
    paint(new THREE.BoxGeometry(0.06, 0.02, 0.04).translate(0, 0.01, 0), 0x3a2618),
  ],
  pipe: () => [
    rod(0xe9e2d2, [-0.07, 0.03, 0.02], [0.045, 0.016, 0], 0.0045, 0.007),
    turned(0xe9e2d2, [[0.0, 0.004], [0.013, 0.01], [0.019, 0.03], [0.018, 0.052], [0.014, 0.054], [0.012, 0.045]]).rotateZ(-0.22).translate(0.05, 0.004, 0),
    paint(new THREE.CylinderGeometry(0.012, 0.012, 0.003, 14).rotateZ(-0.22).translate(0.06, 0.05, 0), 0x241a14),
    paint(new THREE.BoxGeometry(0.02, 0.026, 0.03).translate(-0.05, 0.013, 0.015), 0x3a2618),
  ],
  butter: () => [
    turned(0x5e4128, [[0.036, 0], [0.047, 0.03], [0.05, 0.07], [0.046, 0.1], [0.041, 0.1]]),
    turned(0xd9c27a, [[0.043, 0.094], [0.03, 0.107], [0, 0.111]]),
    turned(0x33241a, [[0.0475, 0.026], [0.0495, 0.034]]), turned(0x33241a, [[0.0505, 0.07], [0.0495, 0.079]]),
  ],
  crotal: () => [
    turned(0x8a7a3c, [[0, 0.004], [0.022, 0.012], [0.034, 0.036], [0.03, 0.066], [0.013, 0.09], [0, 0.094]], 12),
    hoop(0x9c8840, 0.013, 0.0035).translate(0, 0.107, 0),
    turned(0x5f5a34, [[0.0345, 0.03], [0.0352, 0.037], [0.0345, 0.044]], 12),
  ],
  float: () => [
    ball(0x4f9a7a, 0.052, 0.058), turned(0x6fb898, [[0.012, 0.106], [0.013, 0.114], [0, 0.116]]),
    ...[0, 1, 2].map((k) => hoop(0x8a7448, 0.0535, 0.002).rotateY((k * Math.PI) / 3).translate(0, 0.058, 0)),
    hoop(0x8a7448, 0.0535, 0.002).rotateX(Math.PI / 2).translate(0, 0.058, 0),
    hoop(0x3a2618, 0.026, 0.006).rotateX(Math.PI / 2).translate(0, 0.006, 0),
  ],
  sliotar: () => [
    ball(0x6e4c2c, 0.042, 0.046),
    ...[0.3, 1.3, 2.4].map((a) => hoop(0xa07a48, 0.0415, 0.0035).rotateX(a).rotateY(a * 2).translate(0, 0.046, 0)),
    hoop(0x3a2618, 0.022, 0.005).rotateX(Math.PI / 2).translate(0, 0.005, 0),
  ],
  button: () => disc(0xc59a3e, 0x8a6420, 0.036, [
    rod(0x8a6420, [0, -0.02, 0.004], [0, 0.008, 0.004], 0.006, 0.004), ball(0x8a6420, 0.007, 0.014).translate(0, 0, 0.004),
    rod(0x1f2c48, [0.03, -0.028, 0.0], [0.046, -0.034, 0.006], 0.002),
  ]),
};

export class Shelf {
  readonly object = new THREE.Group();
  private kept: THREE.Mesh[] = [];
  private trash: { dispose(): void }[] = [];

  /** `at` is on the wall and on the floor; +z of the shelf looks into the room. */
  constructor(private ctx: Ctx, at: THREE.Vector3, yaw: number) {
    const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
    const oak = timber(0.62);
    const boards: THREE.BufferGeometry[] = [];
    const place = (i: number): [number, number] => [((i % 4) - 1.5) * 0.205, ROWS[i >> 2]];
    for (const y of ROWS) {
      boards.push(grain(paint(new THREE.BoxGeometry(WIDE, 0.022, 0.15).translate(0, y - 0.011, 0.075), 0x6b4426)));
      for (const s of [-1, 1]) boards.push(grain(paint(new THREE.BoxGeometry(0.02, 0.09, 0.1).translate(s * 0.33, y - 0.066, 0.05), 0x4a2e1a)));
    }
    const plank = new THREE.Mesh(mergeGeometries(boards)!, oak);
    for (const g of boards) g.dispose();
    plank.castShadow = plank.receiveShadow = ctx.quality !== 'low';

    const { map, cards } = this.write(place);
    this.object.add(plank, cards);
    this.trash.push(wood, oak, plank.geometry, map, cards.geometry, cards.material);
    things.forEach((t, i) => {
      const parts = MAKE[t.id]();
      const m = new THREE.Mesh(mergeGeometries(parts)!, wood);
      for (const g of parts) g.dispose();
      const [x, y] = place(i);
      m.position.set(x, y, 0.07);
      m.castShadow = ctx.quality !== 'low';
      m.visible = false;
      this.trash.push(m.geometry);
      this.kept.push(m);
      this.object.add(m);
    });
    this.object.position.copy(at);
    this.object.rotation.y = yaw;
  }

  /** A card on the edge of the board for each of them, and one over the lot. */
  private write(place: (i: number) => [number, number]) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 192;
    const g = c.getContext('2d')!;
    g.fillStyle = '#efe4c6';
    g.fillRect(0, 0, 1024, 192);
    g.fillStyle = '#2c2118';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    things.forEach((t, i) => {
      g.font = 'italic 34px Georgia, serif';
      g.fillText(t.from, (i % 4) * 256 + 128, i < 4 ? 32 : 96, 236);
    });
    g.font = '600 38px Georgia, serif';
    g.fillText('FOR WHAT THE ISLAND IS SITTING ON', 512, 160, 980);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const sheets: THREE.BufferGeometry[] = [];
    const card = (w: number, h: number, x: number, y: number, z: number, u0: number, v0: number, u1: number, v1: number) => {
      const p = new THREE.PlaneGeometry(w, h).translate(x, y, z);
      const uv = p.attributes.uv;
      for (let k = 0; k < 4; k++) uv.setXY(k, uv.getX(k) ? u1 : u0, uv.getY(k) ? 1 - v0 : 1 - v1);
      sheets.push(p);
    };
    things.forEach((_, i) => {
      const [x, y] = place(i);
      card(0.15, 0.036, x, y - 0.012, 0.153, (i % 4) / 4, i < 4 ? 0 : 1 / 3, (i % 4) / 4 + 0.25, i < 4 ? 1 / 3 : 2 / 3);
    });
    card(0.62, 0.0387, 0, 1.86, 0.012, 0, 2 / 3, 1, 1);
    const cards = new THREE.Mesh(mergeGeometries(sheets)!, new THREE.MeshLambertMaterial({ map }));
    for (const s of sheets) s.dispose();
    return { map, cards };
  }

  /** Puts up whatever has been dug since she was last in. */
  fill(): void {
    const found = dug(this.ctx.seed);
    things.forEach((t, i) => (this.kept[i].visible = found.includes(t.id)));
  }

  get count(): number {
    return this.kept.filter((m) => m.visible).length;
  }
  get full(): boolean {
    return this.count === this.kept.length;
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
  }
}
