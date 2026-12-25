/** Lids, and where the eyes go: small things that tell a face from a doll's. */
import * as THREE from 'three';
import { clamp, damp, smooth } from '../rig';

/** For the plainer faces of the crowd at the pitch. */
export const EYE = { x: 0.031, y: 0.012, z: 0.0682, turn: 0.3, size: 0.96 };
const W = 0.0176;
const H = 0.0148;
const D = 0.0138;
/** How far round the ball each lid's edge stands, radians above the middle: open, shut, and the lower lid at rest and smiling. */
const OPEN = 0.74;
const SHUT = -0.5;
const LOWER = -0.66;
const SMILE = -0.34;

const c = new THREE.Color();
const lash = new THREE.Color(0x2a130a);
const eyeAt = new THREE.Matrix4();
const e1 = new THREE.Euler();
const p = new THREE.Vector3();
const e2 = new THREE.Vector3();

/** Both pairs of lids in one skin, in the face's own space. The first morph shuts them, the second lifts the lower lids as a smile does. */
export function makeLids(skin: THREE.ColorRepresentation): THREE.BufferGeometry {
  const tone = new THREE.Color(skin).multiply(c.setRGB(0.66, 0.56, 0.53));
  const ALONG = 14;
  const UPPER = 7;
  const UNDER = 4;
  const at: number[] = [];
  const shut: number[] = [];
  const smile: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const put = (out: number[], u: number, a: number, grow: number) => {
    const s = Math.sin(Math.PI * u);
    p.set(Math.cos(Math.PI * u) * W, s * Math.sin(a) * H * grow, s * Math.cos(a) * D * grow - 0.0006).applyMatrix4(eyeAt);
    out.push(p.x, p.y, p.z);
  };
  for (const e of [1, -1]) {
    eyeAt
      .makeRotationFromEuler(e1.set(0, EYE.turn * e, 0))
      .scale(e2.setScalar(EYE.size))
      .setPosition(EYE.x * e - 0.0008 * e, EYE.y, EYE.z);
    for (const top of [true, false]) {
      const rings = top ? UPPER : UNDER;
      const first = at.length / 3;
      for (let j = 0; j <= rings; j++) {
        // The last two rings of the upper lid are the lashes, standing a little proud.
        const lashes = top && j >= rings - 1;
        const f = lashes ? 1 : Math.min(1, j / (top ? rings - 2 : rings));
        const back = top ? 1.75 : -1.7;
        const angle = (edge: number) => back + (edge - back) * f - (j === rings && top ? 0.2 : 0);
        const grow = lashes ? 1.07 : 1;
        for (let i = 0; i <= ALONG; i++) {
          const u = i / ALONG;
          put(at, u, angle(top ? OPEN : LOWER), grow);
          put(shut, u, angle(top ? SHUT : LOWER), grow);
          put(smile, u, angle(top ? OPEN - 0.08 : SMILE), grow);
          (lashes ? lash : c.copy(tone).multiplyScalar(top ? 0.84 - 0.1 * f : 1.16)).toArray(colour, colour.length);
          if (j && i) {
            const b = first + j * (ALONG + 1) + i;
            const a = b - ALONG - 1;
            if (top) index.push(a - 1, a, b - 1, a, b, b - 1);
            else index.push(a - 1, b - 1, a, a, b - 1, b);
          }
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  const f = (x: number[]) => new THREE.Float32BufferAttribute(x, 3);
  g.setAttribute('position', f(at));
  g.setAttribute('color', f(colour));
  g.setIndex(index);
  g.computeVertexNormals();
  g.morphAttributes.position = [f(shut), f(smile)];
  return g;
}

/** Seconds into each round of 7.3 at which they blink: uneven, now and then two together. */
const BLINKS = [1.1, 3.9, 4.2, 6.4];

/** Whatever has morphs, or stands in for something that does. */
export interface Morphs {
  morphTargetInfluences?: number[];
}

export class Gaze {
  private y = 0;
  private x = 0;
  private shut = 0;
  private flick = 0;
  /** 0..1, shut and staying shut. */
  asleep = 0;
  /** What is felt: the upper lid hanging, or below 0 drawn up off the eye, and both lids narrowed, 0..1. */
  lid = 0;
  narrow = 0;
  /** How far the upper lid goes down with the eye, 0..1. */
  follow = 0.75;

  /** `look` turns the eyes, x to the left and y down; the lids' first morph shuts them and the second is a smile. */
  constructor(
    private look: { value: THREE.Vector2 },
    private lids: Morphs,
    /** How far the lids stand from the middle of the ball, up and down, for the shade they throw on it. */
    private shade?: { value: THREE.Vector2 },
  ) {}

  /** Shuts them for a moment, unless they have just been shut. */
  blink() {
    if (this.flick <= -0.7) this.flick = 0.17;
  }

  /** `y` and `x` are how far the eyes turn from where the head points, to the left and down; `glad` is 0..1, and `wide` keeps the lids up. */
  update(dt: number, t: number, y: number, x: number, glad: number, wide = 0) {
    y = clamp(y, -0.55, 0.55);
    x = clamp(x, -0.4, 0.4);
    // People blink as their eyes leap to something new.
    if (Math.abs(y - this.y) > 0.45 && this.flick <= 0) this.flick = 0.17;
    this.flick = Math.max(-1.5, this.flick - dt);
    this.y = damp(this.y, y, 28, dt);
    this.x = damp(this.x, x, 28, dt);
    // Never quite still, even on one thing.
    const drift = Math.sin(t * 1.7) + Math.sin(t * 2.9 + 1);
    this.look.value.set(this.y + 0.006 * drift, this.x + 0.004 * Math.sin(t * 2.3));
    const beat = t % 7.3;
    let shut = this.flick > 0 ? Math.sin((this.flick / 0.17) * Math.PI) : 0;
    for (const b of BLINKS) shut = Math.max(shut, 1 - Math.abs(beat - b) / 0.09);
    this.shut = Math.max(smooth(0, 0.62, shut), this.asleep);
    const m = this.lids.morphTargetInfluences!;
    // The upper lid rides on the eye: down when it looks down, up when it looks up.
    m[1] = Math.max(0.75 * glad, this.narrow) * (1 - this.shut);
    m[0] = Math.max(
      this.shut,
      clamp((0.05 + this.x * this.follow + 0.06 * glad) * (1 - wide) + this.lid, -0.12 + Math.min(0, this.lid), 0.5),
    );
    this.shade?.value.setX(0.0055 * (1 - 1.7 * m[0]));
  }
}
