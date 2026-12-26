/** What a guard has in his fingers when he sits down: a match, and then a cigarette, and the smoke off it. */
import * as THREE from 'three';
import { clamp } from '../core/math';

const PUFFS = 7;

export class Cigarette {
  readonly object = new THREE.Group();
  private stick: THREE.Mesh;
  private tip: THREE.Mesh;
  private flame: THREE.Mesh;
  private puffs: { sprite: THREE.Sprite; age: number }[] = [];
  private trash: { dispose(): void }[] = [];
  private next = 0;
  private due = 0;

  constructor() {
    const keep = <T extends { dispose(): void }>(t: T) => (this.trash.push(t), t);
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => new THREE.Mesh(keep(g), keep(m));
    this.stick = mesh(
      new THREE.CylinderGeometry(0.0045, 0.0045, 0.07, 8).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x4a4843 }),
    );
    this.tip = mesh(new THREE.SphereGeometry(0.0062, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff6a1c }));
    this.tip.position.z = 0.037;
    this.flame = mesh(new THREE.SphereGeometry(0.011, 8, 8).scale(1, 2, 1), new THREE.MeshBasicMaterial({ color: 0xffd488 }));
    this.flame.position.z = 0.05;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d')!;
    const round = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    round.addColorStop(0, 'rgba(255,255,255,0.9)');
    round.addColorStop(0.5, 'rgba(255,255,255,0.35)');
    round.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = round;
    g.fillRect(0, 0, 64, 64);
    const map = keep(new THREE.CanvasTexture(canvas));
    for (let i = 0; i < PUFFS; i++) {
      const sprite = new THREE.Sprite(
        keep(new THREE.SpriteMaterial({ map, color: 0x7d8288, transparent: true, depthWrite: false, opacity: 0 })),
      );
      this.puffs.push({ sprite, age: 9 });
      this.object.add(sprite);
    }
    this.stick.add(this.tip, this.flame);
    this.object.add(this.stick);
    this.object.visible = false;
  }

  /** `hand` is where he holds it and `to` which way it points. `draw` 0..1 as he pulls on it, `match` 0..1 for the flame. */
  update(dt: number, hand: THREE.Vector3, to: THREE.Vector3, mouth: THREE.Vector3, draw: number, match: number, breathing: boolean): void {
    this.stick.position.copy(hand).addScaledVector(to, 0.03);
    this.stick.lookAt(hand.x + to.x, hand.y + to.y, hand.z + to.z);
    this.tip.scale.setScalar(1 + 0.5 * draw);
    (this.tip.material as THREE.MeshBasicMaterial).color.setRGB(1.6 + 3 * draw, 0.35 + 0.7 * draw, 0.06);
    this.flame.scale.setScalar(match);
    this.flame.visible = match > 0.02;
    this.due -= dt;
    if (this.due < 0) {
      this.due = breathing ? 0.16 : 0.75;
      const p = this.puffs[this.next++ % PUFFS];
      p.age = 0;
      p.sprite.position.copy(breathing ? mouth : hand);
    }
    for (const p of this.puffs) {
      p.age += dt;
      p.sprite.position.y += dt * 0.24;
      p.sprite.position.x += dt * 0.09;
      p.sprite.scale.setScalar(0.05 + p.age * 0.17);
      p.sprite.material.opacity = 0.26 * clamp(p.age * 5) * clamp(1 - p.age / 2.4);
    }
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}
