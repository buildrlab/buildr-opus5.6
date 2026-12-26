/**
 * The wind as hair and cloth feel it. The weather's own numbers are for the sea and the lantern: this turns them
 * into a push that hardly stirs a sleeve on a fair day, streams everything out in a gale, and is nothing under a roof.
 */
import * as THREE from 'three';
import type { GameState } from '../core/types';
import { clamp, damp, smooth } from './rig';

const to = new THREE.Vector3();
const back = new THREE.Quaternion();

export class Breeze {
  /** Which way it blows, in the world. */
  x = 1;
  z = 0;
  /** How hard: about 0.1 on a fair day, 0.5 on top of the cliffs, 1 in a gale, 1.6 in its gusts. */
  force = 0;
  /** 0..1, a gust that is worth ducking from. */
  gust = 0;
  private time = 0;

  /** `covered` is a cave or a room that the state doesn't know of. */
  update(dt: number, st: GameState, covered: boolean): void {
    this.time += dt;
    const t = this.time;
    const blow = Math.hypot(st.wind.x, st.wind.z);
    if (blow > 0.01) {
      this.x = st.wind.x / blow;
      this.z = st.wind.z / blow;
    }
    const open = covered || st.inside || st.lockup ? 0 : 1 - st.shelter * 0.6;
    // High up there is always wind, whatever it is doing on the strand.
    const high = 0.45 * smooth(70, 200, st.player.position.y);
    // It never leans on anybody evenly.
    const uneven = 1 + 0.16 * Math.sin(t * 1.9) + 0.12 * Math.sin(t * 3.7 + 1.3) + 0.07 * Math.sin(t * 7.9);
    const push = (1.2 * Math.pow(blow, 1.35) + high) * uneven;
    this.force = damp(this.force, Math.min(1.8, push) * open, open ? 5 : 9, dt);
    this.gust = damp(this.gust, clamp(st.gust * smooth(0.35, 0.8, st.storm)) * open, 6, dt);
    this.air.value.set(this.x * this.force, this.z * this.force, this.force, t);
  }

  /** The same for shaders: the push along x and z in the world, how hard it is, and a clock. */
  readonly air = { value: new THREE.Vector4() };

  /**
   * What the hair of somebody other than her hangs along, in the space of their head: `turn` is that head in the
   * world. It never comes across a face for long, and stays where it is under a hat.
   */
  comb(out: THREE.Vector3, turn: THREE.Quaternion, free: number, phase: number, dt: number): void {
    const push = 1.1 * Math.pow(this.force, 0.8) * free;
    const lift = 0.25 * smooth(0.7, 1.5, this.force) * free * Math.sin(this.time * 5.7 + phase);
    to.set(this.x * push, -1 + lift, this.z * push).applyQuaternion(back.copy(turn).invert());
    if (to.z > 0.3) to.z = 0.3 + 0.15 * (to.z - 0.3);
    out.lerp(to, 1 - Math.exp(-7 * dt));
  }
}

/** One wind for everybody. */
export const BREEZE = new Breeze();

/** For the vertex shader of anything that hangs: which way the wind goes in its own space, and how far the cloth is turned out by it. */
export const BLOWN = /* glsl */ `
uniform vec4 uAir;
vec3 airIn() { vec3 w = vec3(uAir.x, 0.0, uAir.y) * mat3(modelMatrix); return w / max(length(w), 1e-5); }
float airBeat(float down, vec3 p) { return sin(uAir.w * (7.0 + 4.0 * uAir.z) - down * 11.0 + p.x * 7.0 + p.z * 5.0 + modelMatrix[3].x + modelMatrix[3].z); }`;
