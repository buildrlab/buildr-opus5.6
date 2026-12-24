/** Straw suits and tall straw masks for St Stephen's Day, and the holly bush the wren boys carry. */
import * as THREE from 'three';
import { settle } from '../steady';
import { bake, type FolkLook } from '../player/folk';
import { holly } from '../festive';
import { smooth } from '../rig';

type Keep = <T extends { dispose(): void }>(t: T) => T;
type Bone = (name: string) => number;

const TONES = [0xd9b765, 0xc49c48, 0xe9cf8b, 0xb1863a, 0xcfab58].map((c) => new THREE.Color(c));
const n = (i: number) => {
  const s = Math.sin(i * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

/** Rows of long straw tied at the shoulders, the ribs and the waist, as a body wears it. */
export function strawSuit(ribbon: number) {
  return (bone: Bone): THREE.BufferGeometry => {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const si: number[] = [];
    const sw: number[] = [];
    const idx: number[] = [];
    const c = new THREE.Color();
    const sash = new THREE.Color(ribbon);
    const [chest, spine, hips] = ['chest', 'spine', 'hips'].map(bone);
    const skin = (x: number, y: number, z: number, low: boolean) => {
      if (!low) {
        const k = smooth(1.08, 1.2, y);
        si.push(chest, spine, hips, 0);
        sw.push(k, 1 - k, 0, 0);
        return;
      }
      const left = smooth(-0.07, 0.07, x);
      const leg = smooth(0.96, 0.7, y) * (0.72 + 0.2 * smooth(-0.1, 0.1, z));
      si.push(hips, bone('thighL'), bone('thighR'), 0);
      sw.push(1 - leg, leg * left, leg * (1 - left), 0);
    };
    const put = (a: number, w: number, y: number, side: number, tone: THREE.Color, low: boolean) => {
      const x = Math.sin(a) * w + Math.cos(a) * side;
      const z = Math.cos(a) * w * 0.8 - Math.sin(a) * side - 0.006;
      pos.push(x, y, z);
      nor.push(Math.sin(a) * 0.9, 0.25, Math.cos(a) * 0.9);
      col.push(tone.r, tone.g, tone.b);
      skin(x, y, z, low);
    };
    // from, to, how wide at the top and the bottom, how many stalks
    const rows: [number, number, number, number, number, boolean][] = [
      [1.04, 0.52, 0.166, 0.285, 74, true],
      [1.05, 0.68, 0.172, 0.262, 66, true],
      [1.25, 0.94, 0.17, 0.225, 60, false],
      [1.425, 1.1, 0.115, 0.262, 78, false],
      [1.435, 1.22, 0.1, 0.25, 64, false],
    ];
    let seed = 1;
    for (const [from, to, near, far, count, low] of rows)
      for (let i = 0; i < count; i++) {
        seed++;
        const a = ((i + n(seed)) / count) * Math.PI * 2;
        const tone = TONES[Math.floor(n(seed + 0.3) * TONES.length)];
        const wide = 0.007 + 0.006 * n(seed + 0.7);
        const end = to + 0.07 * (n(seed + 0.5) - 0.5);
        const fan = 0.09 * (n(seed + 0.9) - 0.5);
        for (const face of [1, -1]) {
          const first = pos.length / 3;
          for (let r = 0; r <= 3; r++) {
            const t = r / 3;
            const y = from + (end - from) * t;
            // Over the shoulder and then straight down.
            const w = near + (far - near) * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) + 0.02 * (n(seed + 0.2) - 0.5) * t;
            c.copy(tone).multiplyScalar((0.62 + 0.42 * t) * (face > 0 ? 1 : 0.5));
            put(a + fan * t, w, y, -wide * (1 - 0.7 * t), c, low);
            put(a + fan * t, w, y, wide * (1 - 0.7 * t), c, low);
          }
          for (let r = 0; r < 3; r++) {
            const q = first + r * 2;
            if (face > 0) idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
            else idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
          }
        }
      }
    // A sash over the ties at the waist.
    const N = 40;
    const first = pos.length / 3;
    for (let i = 0; i <= N; i++) for (const y of [1.055, 1.0]) put((i / N) * Math.PI * 2, 0.187, y, 0, sash, true);
    for (let i = 0; i < N; i++) {
      const q = first + i * 2;
      idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
    }
    const g = new THREE.BufferGeometry();
    const f = (x: number[], size: number) => new THREE.Float32BufferAttribute(x, size);
    g.setAttribute('position', f(pos, 3));
    g.setAttribute('normal', f(nor, 3));
    g.setAttribute('color', f(col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', f(sw, 4));
    g.setAttribute(
      'aKnit',
      f(
        pos.filter((_, i) => i % 3 === 0).map(() => -1),
        1,
      ),
    );
    g.setIndex(idx);
    return g;
  };
}

/** The same person with straw over their clothes, and hair pressed flat for what goes on top. */
export function inStraw(look: FolkLook, ribbon: number): FolkLook {
  return {
    ...look,
    body: 0xb99645,
    sleeve: 0xc2a052,
    collar: 0x8d6d2c,
    knit: true,
    vest: undefined,
    over: undefined,
    cap: undefined,
    bun: false,
    head: undefined,
    hem: strawSuit(ribbon),
    hair: { ...look.hair, capped: true },
  };
}

/** A tall plaited cone down to the collar, with two slits to see out of. In the face's own space. `tall` in metres. */
export function strawMask(ribbon: number, tall: number, seed: number): THREE.BufferGeometry {
  const scrap: { dispose(): void }[] = [];
  const temp: Keep = (t) => (scrap.push(t), t);
  const g = new THREE.Group();
  const plain = temp(new THREE.MeshStandardMaterial());
  const R = 0.158;
  const FOOT = -0.15;
  const wide = (t: number) => R * (1 - smooth(0.32, 1, t) * 0.86) * (1 + 0.05 * Math.sin(t * Math.PI));
  const AROUND = 84;
  const UP = 46;
  const shell = temp(new THREE.CylinderGeometry(1, 1, 1, AROUND, UP, true));
  const p = shell.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  const dark = new THREE.Color(0x140d06);
  const band = new THREE.Color(ribbon);
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const t = p.getY(i) + 0.5;
    // Plaits wind round it both ways, over and under.
    const u = (a / (Math.PI * 2)) * 14;
    const v = t * 15;
    const one = Math.sin((u + v) * Math.PI);
    const two = Math.sin((u - v) * Math.PI);
    const over = Math.max(Math.abs(one), Math.abs(two));
    const r = wide(t) + 0.0075 * over;
    const y = FOOT + t * tall;
    p.setXYZ(i, Math.sin(a) * r, y, Math.cos(a) * r * 1.06 - 0.018);
    c.copy(TONES[Math.abs(one) > Math.abs(two) ? 0 : 1]).multiplyScalar(0.5 + 0.55 * over);
    const eye = Math.hypot((Math.abs(a) - 0.3) / 0.15, (y - 0.014) / 0.016);
    const mouth = Math.hypot(a / 0.2, (y + 0.058) / 0.01);
    c.lerp(dark, smooth(1.15, 0.75, Math.min(eye, mouth)));
    c.toArray(col, i * 3);
  }
  shell.setAttribute('color', new THREE.BufferAttribute(col, 3));
  shell.computeVertexNormals();
  g.add(new THREE.Mesh(shell, plain));
  // Dark inside, for when it is lifted.
  const inside = temp(shell.clone());
  const index = inside.index!;
  for (let i = 0; i < index.count; i += 3) {
    const x = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, x);
  }
  inside.scale(0.97, 1, 0.97);
  for (let i = 0; i < col.length; i++) inside.attributes.color.array[i] *= 0.3;
  inside.computeVertexNormals();
  g.add(new THREE.Mesh(inside, plain));
  const stalk = (a: THREE.Vector3, b: THREE.Vector3, r: number, tone: THREE.Color) => {
    const d = b.clone().sub(a);
    const o = new THREE.Mesh(
      temp(new THREE.CylinderGeometry(r * 0.5, r, d.length(), 4)),
      temp(new THREE.MeshStandardMaterial({ color: tone })),
    );
    o.position.copy(a).add(b).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.add(o);
  };
  const top = FOOT + tall;
  const rim = wide(1);
  // The brush at the top, and the fringe on the shoulders.
  for (let i = 0; i < 30; i++) {
    const a = i * 2.4 + seed;
    const out = 0.03 + 0.1 * n(i + seed);
    stalk(
      new THREE.Vector3(Math.sin(a) * rim * 0.6, top - 0.03, Math.cos(a) * rim * 0.6 - 0.018),
      new THREE.Vector3(Math.sin(a) * out, top + 0.13 + 0.08 * n(i * 3 + seed), Math.cos(a) * out - 0.018),
      0.0055,
      TONES[i % 5],
    );
  }
  for (let i = 0; i < 58; i++) {
    const a = (i / 58) * Math.PI * 2;
    stalk(
      new THREE.Vector3(Math.sin(a) * R * 0.99, FOOT + 0.015, Math.cos(a) * R * 1.04 - 0.018),
      new THREE.Vector3(Math.sin(a) * (R + 0.045), FOOT - 0.085 - 0.04 * n(i + seed), Math.cos(a) * (R + 0.045) - 0.018),
      0.0062,
      TONES[(i * 3) % 5],
    );
  }
  for (const [y, tube] of [
    [FOOT + 0.022, 0.0095],
    [0.066, 0.0085],
    [top - 0.035, 0.009],
  ]) {
    const t = (y - FOOT) / tall;
    const o = new THREE.Mesh(
      temp(new THREE.TorusGeometry(wide(t) + 0.007, tube, 6, 40)),
      temp(new THREE.MeshStandardMaterial({ color: band })),
    );
    o.position.set(0, y, -0.018);
    o.rotation.x = Math.PI / 2;
    o.scale.y = 1.05;
    g.add(o);
  }
  // Two long ends of ribbon down the back.
  for (const s of [1, -1]) {
    const strip = temp(new THREE.PlaneGeometry(0.026, 0.36, 1, 8));
    const q = strip.attributes.position;
    for (let i = 0; i < q.count; i++) q.setZ(i, 0.012 * Math.sin(q.getY(i) * 22 + s));
    strip.computeVertexNormals();
    for (const back of [0, Math.PI]) {
      const o = new THREE.Mesh(strip, temp(new THREE.MeshStandardMaterial({ color: band })));
      o.position.set(0.035 * s, -0.12, -0.185 - 0.02 * Math.abs(s));
      o.rotation.set(0.12, back, 0.12 * s);
      g.add(o);
    }
  }
  const out = bake(g);
  for (const s of scrap) s.dispose();
  return out;
}

/** The bush: holly tied to the top of a pole, ribbons, and a little wooden wren sitting on it. Origin where a hand holds it. */
export class Bush {
  readonly object = new THREE.Group();
  readonly top = new THREE.Vector3(0, 1.02, 0);
  private ribbons: THREE.Mesh[] = [];
  private trash: { dispose(): void }[] = [];

  constructor(solid: boolean) {
    const keep: Keep = (t) => (this.trash.push(t), t);
    const wood = keep(settle(new THREE.MeshStandardMaterial({ color: 0x7a5a38, roughness: 0.85 })));
    const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.0125, 0.016, 1.62, 10)), wood);
    pole.position.y = 0.2;
    this.object.add(pole);
    const sprig = holly(this.trash);
    const many = new THREE.InstancedMesh(sprig.geometry, sprig.material as THREE.Material, 46);
    const o = new THREE.Object3D();
    for (let i = 0; i < many.count; i++) {
      const y = 1 - ((i + 0.5) / many.count) * 1.9;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = i * 2.39996;
      const d = new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
      o.position.copy(this.top).addScaledVector(d, 0.125 + 0.025 * n(i));
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
      o.rotateZ(n(i + 5) * 6.28);
      o.scale.setScalar(1.35 + 0.5 * n(i + 9));
      o.updateMatrix();
      many.setMatrixAt(i, o.matrix);
    }
    many.frustumCulled = false;
    many.castShadow = solid;
    this.object.add(many);
    const heart = new THREE.Mesh(
      keep(new THREE.SphereGeometry(0.115, 14, 10)),
      keep(settle(new THREE.MeshStandardMaterial({ color: 0x123c1f, roughness: 0.9 }))),
    );
    heart.position.copy(this.top);
    this.object.add(heart);
    [0xc22f2a, 0xf3eddc, 0xe0a526, 0x2c6f9c, 0xc22f2a, 0x2f7a45].forEach((colour, i) => {
      const g = keep(new THREE.PlaneGeometry(0.032, 0.62, 1, 10).translate(0, -0.31, 0));
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) p.setZ(k, 0.02 * Math.sin(p.getY(k) * 13 + i * 2));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, keep(settle(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.6, side: THREE.DoubleSide }))));
      const a = (i / 6) * Math.PI * 2;
      m.position.set(this.top.x + Math.sin(a) * 0.09, this.top.y - 0.08, this.top.z + Math.cos(a) * 0.09);
      m.rotation.order = 'YXZ';
      m.rotation.y = a;
      this.ribbons.push(m);
      this.object.add(m);
    });
    this.object.add(wren(keep));
    this.object.traverse((x) => ((x as THREE.Mesh).isMesh ? (x.castShadow = solid) : 0));
  }

  /** `sway` is how fast it is being carried about, in metres a second. */
  update(time: number, sway: number): void {
    this.ribbons.forEach((m, i) => {
      m.rotation.x = -0.16 - Math.min(0.9, sway * 0.35) - 0.12 * Math.sin(time * (3.1 + i * 0.3) + i * 1.7);
      m.rotation.z = 0.14 * Math.sin(time * (2.3 + i * 0.2) + i);
    });
  }
  dispose(): void {
    for (const t of this.trash) t.dispose();
  }
}

/** Painted wood, with his tail up. */
function wren(keep: Keep): THREE.Object3D {
  const g = new THREE.Group();
  const brown = keep(settle(new THREE.MeshStandardMaterial({ color: 0x8a5530, roughness: 0.6 })));
  const pale = keep(settle(new THREE.MeshStandardMaterial({ color: 0xe2c79c, roughness: 0.6 })));
  const black = keep(settle(new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 0.3 })));
  const round = keep(new THREE.SphereGeometry(1, 18, 12));
  const add = (m: THREE.Material, x: number, y: number, z: number, a: number, b: number, c: number, turn = 0) => {
    const o = new THREE.Mesh(round, m);
    o.position.set(x, y, z);
    o.scale.set(a, b, c);
    o.rotation.x = turn;
    g.add(o);
  };
  add(brown, 0, 0, 0, 0.042, 0.04, 0.054, -0.35);
  add(pale, 0, -0.01, 0.018, 0.034, 0.032, 0.04);
  add(brown, 0, 0.034, 0.042, 0.03, 0.029, 0.031);
  add(brown, 0, 0.052, -0.062, 0.013, 0.05, 0.008, -0.45);
  for (const s of [1, -1]) {
    add(black, 0.0205 * s, 0.041, 0.062, 0.0055, 0.0055, 0.0055);
    add(pale, 0.018 * s, 0.051, 0.057, 0.009, 0.003, 0.014);
    add(brown, 0.037 * s, 0.004, -0.012, 0.01, 0.026, 0.038, -0.4);
  }
  const bill = new THREE.Mesh(keep(new THREE.ConeGeometry(0.0055, 0.03, 8)), black);
  bill.position.set(0, 0.036, 0.083);
  bill.rotation.x = Math.PI / 2;
  g.add(bill);
  g.position.set(0, 1.2, 0);
  g.scale.setScalar(1.25);
  return g;
}
