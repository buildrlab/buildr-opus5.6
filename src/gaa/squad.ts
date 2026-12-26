/** The bodies in the match: her team-mates in green and gold, the visitors in maroon, Gráinne and her father in the goals, and the referee. */
import * as THREE from 'three';
import type { Borrowed, Life } from '../core/types';
import type { Folk, FolkLook } from '../life/player/folk';
import { strip } from '../life/player/wardrobe';
import { Rival } from '../alley/rival';
import { dancer, type Playing } from './crowd';
import type { Player } from './full';

type Head = [skin: number, brow: number, iris: number, dark: number, mid: number, light: number, long: number, beard?: number];
interface Kit {
  body: number;
  sleeve: number;
  collar: number;
  shorts: number;
  socks: number;
  gloves?: number;
}
const OURS: Kit = { body: 0xe0ac1c, sleeve: 0x1d6a37, collar: 0x1d6a37, shorts: 0x1d6a37, socks: 0x1d6a37 };
const THEIRS: Kit = { body: 0x74182a, sleeve: 0x74182a, collar: 0xeee9df, shorts: 0xe9e5dc, socks: 0x74182a };
const BLACK: Kit = { body: 0x17181c, sleeve: 0x17181c, collar: 0xe8e4da, shorts: 0x17181c, socks: 0x17181c };

const dress = (kit: Kit, scale: number, girth: number, h: Head, woman = false): FolkLook => ({
  scale,
  girth,
  woman,
  face: { skin: h[0], brow: h[1], iris: h[2] },
  hair: { dark: h[3], mid: h[4], light: h[5], long: h[6], fringe: true, beard: h[7] ?? 0 },
  body: kit.body,
  sleeve: kit.sleeve,
  collar: kit.collar,
  trousers: kit.shorts,
  shorts: { kit: true },
  socks: kit.socks,
  boots: 0x1b1a1c,
  gloves: kit.gloves,
  knit: false,
  wear: [strip(kit)],
});
/** In the order of `runners`: two of hers, her goalkeeper, three of theirs, their goalkeeper and the referee. It is 1980, so nobody has had a haircut. */
const LOOKS: [FolkLook, number][] = [
  [dress(OURS, 1.05, 1.1, [0xe4bfa8, 0x3a2416, 0x55708a, 0x1f130c, 0x46301f, 0x7a573a, 0.3]), 3],
  [dress(OURS, 0.99, 1.0, [0xecccb9, 0x4a2a16, 0x5b7a45, 0x54260f, 0x94501f, 0xc98040, 0.6], true), 8],
  // Only if Gr\u00e1inne herself is not to be had.
  [
    dress(
      { ...OURS, body: 0x1d6a37, gloves: 0xdfe6ea },
      1.03,
      1.05,
      [0xdcb79e, 0x1d120c, 0x4b3420, 0x0f0a08, 0x2a1c16, 0x55402f, 0.9],
      true,
    ),
    1,
  ],
  [dress(THEIRS, 1.06, 1.16, [0xdfb8a0, 0x30201a, 0x4f6a4a, 0x17100c, 0x382820, 0x665040, 0.32, 0.07]), 3],
  [dress(THEIRS, 1.02, 1.02, [0xf0d2c2, 0x9a6230, 0x4f7f9c, 0x7a4a1c, 0xc08a45, 0xe8c07c, 0.5]), 9],
  [dress(THEIRS, 1.04, 1.07, [0xe6c1ab, 0x3a2a20, 0x6a7f94, 0x2a1d15, 0x5a4230, 0x8e6f52, 0.28]), 8],
  // Her father, who will never say it.
  [
    dress(
      { ...THEIRS, body: 0x3d6c93, sleeve: 0x3d6c93, socks: 0x3d6c93, gloves: 0xe6e2d6 },
      1.06,
      1.24,
      [0xd9b197, 0x3c342e, 0x4b3420, 0x35302c, 0x6b645e, 0xa39c95, 0.22, 0.06],
    ),
    1,
  ],
  [dress(BLACK, 1.0, 1.22, [0xe3bda6, 0x8c8379, 0x55708a, 0x6a645d, 0x97918a, 0xc7c2ba, 0.08]), 0],
];
const GRAINNE = 2;
/** The one of theirs who has been marking her. */
export const LEADER = 3;
/** Her own: only what is below the neck is used. */
const HERS = dress(OURS, 1, 1, [0xecc9b4, 0x6b3417, 0x5b7a45, 0x54260f, 0x94501f, 0xc98040, 1], true);

interface One {
  playing: Playing;
  folk: Folk | null;
  lent: Borrowed | null;
  /** Stepped out of it, to meet her. */
  out?: Rival;
}

export class Squad {
  readonly object = new THREE.Group();
  private list: One[] = [];
  private trash: { dispose(): void }[] = [];
  private time = 0;

  constructor(
    private life: Life,
    private toWorld: (l: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3,
    private heightAt: (x: number, z: number) => number,
    private turned: number,
  ) {
    const keep = <T extends { dispose(): void }>(t: T) => (this.trash.push(t), t);
    life.change?.(HERS, shirt(11, '#123f22', 1, keep));
    LOOKS.forEach(([look, number], i) => {
      const lent = i === GRAINNE ? (life.people?.borrow?.('grainne') ?? null) : null;
      const folk = lent ? null : (life.folk?.(look, keep) ?? null);
      if (!lent && !folk) return;
      const rig = lent?.rig ?? folk!.rig;
      this.list[i] = { playing: dancer(rig, lent?.tall ?? look.scale, i + 20), folk, lent };
      if (!folk) return;
      if (number && i !== GRAINNE)
        folk.rig.get('chest').add(shirt(number, look.body === THEIRS.body ? '#eee9df' : '#123f22', look.girth, keep));
      this.object.add(folk.root);
    });
  }

  update(dt: number, pace: number, runners: Player[]): void {
    this.time += dt;
    runners.forEach((r, i) => {
      const one = this.list[i];
      if (!one || one.out) return;
      const { playing, folk, lent } = one;
      playing.play(dt * pace, this.time, r);
      const { position, rotation } = playing.root;
      if (folk) {
        folk.root.position.copy(position);
        folk.root.rotation.copy(rotation);
        folk.gaze.update(dt, this.time + i * 7.3, 0, 0, r.move === 'cheer' ? 0.8 : 0.1);
        const lips = folk.mouth.morphTargetInfluences!;
        const effort = r.move === 'cheer' ? 0.7 : r.speed > 5 ? 0.3 : 0;
        lips[0] += ((r.move === 'cheer' ? 0.9 : 0.1) - lips[0]) * Math.min(1, dt * 6);
        lips[1] += (effort - lips[1]) * Math.min(1, dt * 6);
        folk.hair.time.value = this.time;
      } else if (lent) {
        this.toWorld(position, w);
        const lift = position.y;
        w.y = this.heightAt(w.x, w.z) + lift;
        lent.stand(w, rotation.y + this.turned, dt);
        lent.rig.bones[0].parent!.rotation.z = rotation.z;
      }
    });
  }

  /** One of them on their own two feet, to be stood somewhere in the world, until `rejoin`. */
  step(i: number, toField: (w: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3): Rival | null {
    const one = this.list[i];
    if (!one?.folk) return null;
    const { folk } = one;
    const { root } = folk;
    return (one.out = new Rival({
      rig: folk.rig,
      tall: LOOKS[i][0].scale,
      stand: (at, yaw, dt) => {
        toField(at, root.position);
        root.rotation.set(0, yaw - this.turned, 0);
        this.time += dt * 0.1;
        folk.gaze.update(dt, this.time + i * 7.3, 0, 0, 0.5);
        const lips = folk.mouth.morphTargetInfluences!;
        lips[0] += (0.45 - lips[0]) * Math.min(1, dt * 5);
        lips[1] += -lips[1] * Math.min(1, dt * 6);
      },
      back: () => {},
    }));
  }
  rejoin(): void {
    for (const o of this.list) if (o) o.out = undefined;
  }

  /** One of their jerseys, folded. */
  jersey(): THREE.Object3D {
    if (this.fold) return this.fold;
    const keep = <T extends { dispose(): void }>(t: T) => (this.trash.push(t), t);
    const g = keep(new THREE.BoxGeometry(0.29, 0.055, 0.23, 14, 3, 11));
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)];
      // Soft at the edges, and it sags where nobody has hold of it.
      const edge = Math.max(Math.abs(x) / 0.145, Math.abs(z) / 0.115) ** 6;
      p.setY(k, y * (1 - 0.45 * edge) + 0.003 * Math.sin(x * 47 + z * 21) + 0.004 * Math.sin(z * 39 - x * 13) - 0.012 * (1 - (x / 0.145) ** 2));
    }
    g.computeVertexNormals();
    const cloth = keep(new THREE.MeshStandardMaterial({ color: THEIRS.body, roughness: 0.95 }));
    const trim = keep(new THREE.MeshStandardMaterial({ color: THEIRS.collar, roughness: 0.9 }));
    const o = (this.fold = new THREE.Group());
    const collar = new THREE.Mesh(keep(new THREE.TorusGeometry(0.052, 0.011, 6, 18, Math.PI * 1.35)), trim);
    collar.rotation.set(-Math.PI / 2, 0, Math.PI * 0.82);
    collar.scale.z = 0.7;
    collar.position.set(0, 0.021, 0.05);
    o.add(new THREE.Mesh(g, cloth), collar);
    for (const m of o.children) m.castShadow = m.receiveShadow = true;
    return o;
  }
  private fold: THREE.Group | null = null;

  dispose(): void {
    this.fold?.removeFromParent();
    this.life.change?.(null);
    for (const o of this.list) {
      if (!o?.lent) continue;
      o.lent.rig.bones[0].parent!.rotation.z = 0;
      o.lent.back();
    }
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}

const w = new THREE.Vector3();

/** A number on the back, stitched to the curve of it. */
function shirt(n: number, colour: string, girth: number, keep: <T extends { dispose(): void }>(t: T) => T): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = colour;
  g.font = "bold 116px 'Alegreya Sans', Arial, sans-serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 64, 68);
  const map = keep(new THREE.CanvasTexture(c));
  map.colorSpace = THREE.SRGBColorSpace;
  const geo = keep(new THREE.PlaneGeometry(0.21, 0.21, 6, 1));
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, -p.getX(i) * p.getX(i) * 2.6);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, keep(new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.3, roughness: 0.9 })));
  m.rotation.y = Math.PI;
  m.position.set(0, 0.075, -0.128 * girth - 0.0095);
  m.receiveShadow = true;
  return m;
}
