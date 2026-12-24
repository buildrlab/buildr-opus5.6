/** The hero on the bodhrán: the drum on her left knee, the tipper in her right hand. In her own space, seated. */
import * as THREE from 'three';
import type { Drumming } from '../../core/types';
import { clamp, damp } from '../rig';
import { Hold } from './figure';

export interface DrumKit {
  drum: THREE.Object3D;
  tipper: THREE.Object3D;
}

/** From the top of the stool down to the ground. */
export const STOOL = 0.45;

const AXIS = new THREE.Vector3(-0.82, 0.1, 0.56).normalize();
const SPOT = new THREE.Vector3(0.215, 0.845, 0.27);
const UP = new THREE.Vector3(0, 1, 0);
const x = new THREE.Vector3();
const y = new THREE.Vector3();
const z = new THREE.Vector3();
const v = new THREE.Vector3();
const m = new THREE.Matrix4();

function lay(o: THREE.Object3D, at: THREE.Vector3, along: THREE.Vector3, up: THREE.Vector3) {
  z.copy(along).normalize();
  x.crossVectors(up, z).normalize();
  y.crossVectors(z, x);
  o.position.copy(at);
  o.quaternion.setFromRotationMatrix(m.makeBasis(x, y, z));
}

export class DrumPlay {
  readonly L = new Hold();
  readonly R = new Hold();
  /** How far she has settled to it, 0..1. */
  w = 0;
  joy = 0;
  private struck = 0;
  private since = 9;
  private down = 1;
  private force = 0;
  private time = 0;

  update(dt: number, d: Drumming | null, kit: DrumKit | null) {
    this.time += dt;
    this.w = damp(this.w, d ? 1 : 0, 9, dt);
    if (!d) return;
    this.joy = damp(this.joy, clamp(d.joy), 2.5, dt);
    this.since += dt;
    if (d.strokes !== this.struck) {
      this.struck = d.strokes;
      this.since = 0;
      this.down = d.stick === 1 ? 1 : -1;
      this.force = 0.45 + 0.75 * clamp(d.force);
      this.w = Math.max(this.w, 0.9);
    }
    // On the skin at once, for the sound is already out; through it, and then back to rest.
    const t = this.since;
    const rest = t > 0.24 ? Math.exp(-(t - 0.24) * 7) : 1;
    const s = this.down * (1 - Math.exp(-t / 0.04)) * this.force * rest;
    const off = 1 - Math.exp(-t / 0.05);
    this.L.at.copy(SPOT).addScaledVector(AXIS, -0.055);
    // The hand behind slides to change the note.
    this.L.at.y += 0.02 + 0.035 * Math.sin(this.time * 1.3);
    this.L.fingers.set(-0.1, 0.8, 0.6);
    this.L.palm.copy(AXIS);
    this.L.pole.set(1, -0.6, -0.3);
    this.R.at.copy(SPOT).addScaledVector(AXIS, 0.072 + 0.022 * off);
    this.R.at.y += 0.03 - s * 0.042;
    this.R.at.z += 0.02;
    this.R.fingers.set(0.62, -0.3 - s * 0.6, 0.55);
    this.R.palm.set(0.6, 0.1, -0.7);
    this.R.pole.set(0.9, -0.75, -0.2);
    if (!kit) return;
    lay(kit.drum, SPOT, AXIS, UP);
    v.set(0.25, -0.75 + s * 0.85, 0.62);
    v.addScaledVector(AXIS, -v.dot(AXIS) - 0.1 * (1 - off * 0.6));
    lay(kit.tipper, this.R.at, v, AXIS);
  }
}
