/** Which animals can be seen now, for the camera and its album. */
import * as THREE from 'three';
import type { SightKind, World } from '../../core/types';
import type { Wild } from './index';
import type { Swans } from '../lir';
import type { Roam } from './roam';

type Each = (kind: SightKind, middle: THREE.Vector3, size: number) => void;

/** Height of the middle of the body above the feet, and the longest side, both for a size of 1. */
const BODY: Record<Exclude<SightKind, 'puffin' | 'gannet' | 'gull' | 'eagle' | 'owl' | 'swallow'>, [number, number]> = {
  dog: [0.4, 1.05],
  sheep: [0.5, 1.15],
  pony: [0.95, 2.0],
  donkey: [0.9, 1.9],
  deer: [0.95, 1.8],
  goat: [0.6, 1.2],
  fox: [0.3, 1.0],
  hare: [0.2, 0.55],
  seal: [0.25, 1.6],
  crab: [0.05, 0.25],
  otter: [0.16, 1.1],
  swan: [0.35, 1.5],
  dolphin: [0, 2.4],
  whale: [0, 11],
  shark: [0.2, 7.4],
};

export class Sights {
  private middle = new THREE.Vector3();
  private frustum = new THREE.Frustum();
  private ball = new THREE.Sphere();
  private m = new THREE.Matrix4();
  private each: Each = () => {};
  private kind: SightKind = 'dog';
  private tide = 0;
  constructor(
    private camera: THREE.PerspectiveCamera,
    private world: World,
    private wild: Wild,
    private roam: Roam,
    private dog: { position: THREE.Vector3 },
    private swans: () => Swans | null,
  ) {}

  /** In the picture, near enough, and not behind a hill. */
  private see(kind: SightKind, x: number, y: number, z: number, size: number) {
    const c = this.camera.position;
    const p = this.middle.set(x, y, z);
    const far = kind === 'whale' ? 400 : 150;
    if (p.distanceToSquared(c) > far * far) return;
    this.ball.center.copy(p);
    this.ball.radius = size * 0.3;
    if (!this.frustum.intersectsSphere(this.ball)) return;
    const top = y + size * 0.2;
    for (let i = 1; i < 12; i++) {
      const t = i / 12.5;
      if (this.world.heightAt(c.x + (x - c.x) * t, c.z + (z - c.z) * t) > c.y + (top - c.y) * t) return;
    }
    this.each(kind, p, size);
  }
  private readonly stood = (x: number, y: number, z: number, size: number) => {
    const [up, long] = BODY[this.kind as keyof typeof BODY];
    // Swimmers count only while they show.
    const under =
      this.kind === 'whale'
        ? 1.6 * size
        : this.kind === 'dolphin'
          ? 0.15
          : this.kind === 'otter'
            ? 0.3
            : this.kind === 'seal'
              ? 0.75
              : this.kind === 'shark'
                ? 1.2
                : Infinity;
    if (y < this.tide - under || size < 0.3) return;
    this.see(this.kind, x, y + up * size, z, long * size);
  };

  private readonly swan = (x: number, y: number, z: number, size: number) => this.see('swan', x, y, z, size);

  look(each: Each, tide: number) {
    const cam = this.camera;
    this.each = each;
    this.tide = tide;
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const d = this.dog.position;
    this.kind = 'dog';
    this.stood(d.x, d.y, d.z, 1);
    const W = this.wild;
    const { abroad } = W;
    for (const h of abroad
      ? [abroad.sheep, abroad.seals]
      : [W.sheep, W.hares, W.seals, W.crabs, W.dolphins, W.whales, W.bow, W.peepers, W.shark, W.otters]) {
      if (h.presence <= 0.001) continue;
      this.kind = h.kind as SightKind;
      h.each(this.stood);
    }
    for (const g of this.roam.bands) {
      if (!g.out) continue;
      for (const b of g.list) {
        if (b.do === 'ridden') continue;
        this.kind = g.kind as SightKind;
        this.stood(b.q.at.x, b.q.at.y, b.q.at.z, b.q.size);
      }
    }
    for (const f of (abroad ?? W).flocks) {
      if ((f.sp !== 'gull' && f.sp !== 'gannet' && f.sp !== 'puffin' && f.sp !== 'swallow') || f.presence <= 0.01) continue;
      for (const b of f.birds) {
        if (b.here < 0.3 || b.p.y < tide - 0.3) continue;
        const wide = f.sp === 'gannet' ? 1.9 : f.sp === 'gull' ? 1.35 : f.sp === 'swallow' ? 0.5 : 0.6;
        const long = f.sp === 'gannet' ? 0.95 : f.sp === 'gull' ? 0.6 : 0.3;
        const loaf = b.plan === 'ground';
        this.see(f.sp, b.p.x, b.p.y + (loaf ? long * 0.4 : 0), b.p.z, (loaf ? long : wide) * b.size * 1.12);
      }
    }
    if (abroad) return;
    this.swans()?.sights(this.swan);
    for (const e of W.eagles.pair) this.see('eagle', e.p.x, e.p.y, e.p.z, 2.6);
    const o = W.owl;
    if (o.mesh.visible) this.see('owl', o.p.x, o.p.y, o.p.z, 1.2);
  }
}
