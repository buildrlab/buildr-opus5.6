import * as THREE from 'three';

/** A round patch, as thick at each distance from the middle as `stops` say. */
function round(stops: [number, number][]): THREE.CanvasTexture {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of stops) r.addColorStop(at, `rgb(255 255 255 / ${a})`);
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** A flame behind glass, from a match to a lamp: a bright middle and the air lit round it. */
export class Flame {
  readonly object = new THREE.Group();
  private map = round([[0, 1], [0.12, 0.62], [0.35, 0.2], [0.65, 0.05], [1, 0]]);
  private parts = [0xff9a48, 0xffe6b4].map((color) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.map, color, transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    s.renderOrder = 22;
    this.object.add(s);
    return s;
  });
  /** `k` is how big it burns, 0 to 1; `far` makes it larger, for a long way off. */
  set(k: number, far = 1): void {
    const [halo, core] = this.parts;
    halo.material.opacity = Math.min(1, k * 0.9);
    halo.scale.setScalar((0.5 + 2.1 * k) * far);
    core.material.opacity = Math.min(1, k * 2.4);
    core.scale.set((0.16 + 0.34 * k) * far, (0.26 + 0.5 * k) * far, 1);
  }
  dispose(): void {
    this.object.removeFromParent();
    this.map.dispose();
    for (const s of this.parts) s.material.dispose();
  }
}

/** The dark in the mouth of the cave at Maghera, and the one light that somebody lit in it. Seen from the strand, while Colm tells it. */
export class CaveMouth {
  readonly object = new THREE.Group();
  private dark: THREE.Sprite;
  private glow: THREE.Sprite;
  private flame: THREE.Sprite;
  private map: THREE.CanvasTexture;
  private k = 0;

  constructor(x: number, y: number, z: number) {
    this.map = round([[0, 1], [0.35, 0.86], [0.7, 0.3], [1, 0]]);
    const sprite = (color: number, wide: number, high: number, up: number, add: boolean) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.map, color, transparent: true, depthWrite: false, fog: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
      s.scale.set(wide, high, 1);
      s.position.set(x, y + up, z);
      this.object.add(s);
      return s;
    };
    this.dark = sprite(0x010304, 13, 14, 1.6, false);
    this.glow = sprite(0xff8a3a, 7, 5.6, 1.75, true);
    this.flame = sprite(0xffe0a0, 0.3, 0.6, 1.5, true);
    [this.dark, this.glow, this.flame].forEach((s, i) => (s.renderOrder = 20 + i));
  }

  update(t: number, dt: number, lit: boolean): void {
    // It catches slowly, and goes out at once.
    this.k = lit ? Math.min(1, this.k + dt / 0.9) : Math.max(0, this.k - dt / 0.25);
    const flick = 0.86 + 0.09 * Math.sin(t * 11) + 0.05 * Math.sin(t * 27.3);
    this.glow.material.opacity = 0.09 * this.k * flick;
    this.flame.material.opacity = this.k * flick;
    this.flame.scale.y = 0.6 * flick;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.map.dispose();
    for (const s of [this.dark, this.glow, this.flame]) s.material.dispose();
  }
}
