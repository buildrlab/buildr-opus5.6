/** Breath that shows in cold air: a small cloud at the mouth, carried forward, then off on the wind. */
import * as THREE from 'three';
import type { GameState } from '../core/types';
import { clamp, damp, smooth } from './rig';
import { Spray } from './wild/spray';
import type { Quad } from './wild/quad';

interface Lungs {
  phase: number;
  /** Seconds until the next wisp of the breath now going out. */
  due: number;
}
const dir = new THREE.Vector3();
const FAR = 26;

export class Breath {
  private puffs: Spray;
  readonly mesh: THREE.Object3D;
  /** 0 a mild day .. 1 bitter. */
  cold = 0;
  private lungs = new Map<object, Lungs>();
  constructor(
    private rand: () => number,
    private camera: THREE.Camera,
  ) {
    this.puffs = new Spray(rand, 160, -0.12);
    this.mesh = this.puffs.mesh;
  }

  /** How cold it is: worst before sunrise, and all day long when there is snow. */
  weather(dt: number, st: GameState, snow: number) {
    const day = ((st.dayTime % 1) + 1) % 1;
    const night = Math.max(smooth(0.76, 0.86, day), 1 - smooth(0.25, 0.33, day));
    // By day it is a hint: any more hangs in front of her face like smoke.
    const winter = st.christmas ? 0.14 : 0;
    // With the camera in close on people talking, a cloud between it and a face is only in the way.
    const close = st.cinematic ? 0.25 : 1;
    this.cold = damp(this.cold, clamp(Math.max(night * 0.7, winter, snow)) * (1 - 0.7 * st.storm) * close, st.cinematic ? 2 : 0.5, dt);
    const light = day > 0.2 && day < 0.8 ? Math.max(0, Math.sin((day - 0.2) * Math.PI * 1.66)) : 0;
    this.puffs.light(0.26 + 0.64 * light, st.finale);
  }

  /**
   * One creature, once a frame. `rate` is breaths a second, `size` the width of the cloud in metres,
   * `vx, vz` how fast it is moving itself. `at` is where in its breath it is, if it knows.
   */
  from(who: object, dt: number, mouth: THREE.Vector3, yaw: number, rate: number, size: number, vx: number, vz: number, work = 0, at = -1) {
    if (this.cold < 0.06) return;
    const d = mouth.distanceTo(this.camera.position);
    if (d > FAR) return;
    let L = this.lungs.get(who);
    if (!L) this.lungs.set(who, (L = { phase: this.rand(), due: 0 }));
    L.phase = at >= 0 ? at : (L.phase + dt * rate) % 1;
    // Out for a little under half of each breath, strongest at the start.
    if (L.phase > 0.42) {
      L.due = 0;
      return;
    }
    L.due -= dt;
    if (L.due > 0) return;
    L.due = 0.075;
    const push = (1 - L.phase / 0.42) * (0.5 + 0.6 * work);
    dir.set(Math.sin(yaw), 0, Math.cos(yaw));
    const r = this.rand;
    const side = () => (r() - 0.5) * 0.1;
    this.puffs.puff(
      mouth.x,
      mouth.y,
      mouth.z,
      vx + dir.x * push + side(),
      -0.1 * push + side(),
      vz + dir.z * push + side(),
      size * (0.75 + 0.5 * r()),
      0.7 + 0.7 * r() * this.cold + 0.3 * work,
      (0.34 + 0.2 * work) * this.cold * (1 - smooth(FAR * 0.6, FAR, d)) * smooth(0.9, 3.4, d),
    );
  }

  /** A pony, deer, goat or fox: both nostrils at once. */
  beast(q: Quad, dt: number) {
    if (q.nose.lengthSq() === 0 || q.swim > 0.5) return;
    const work = clamp(Math.abs(q.speed) / 11);
    const v = q.speed;
    const s = q.build.scale * q.size;
    this.from(q, dt, q.nose, q.yaw + q.now.lookYaw, 0.24 + 1.3 * work, 0.17 * s, Math.sin(q.yaw) * v, Math.cos(q.yaw) * v, work);
  }
  update(dt: number, wx: number, wz: number) {
    this.puffs.update(dt, wx, wz);
  }
  dispose() {
    this.puffs.dispose();
  }
}
