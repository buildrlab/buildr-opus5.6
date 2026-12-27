/** Between one ball and the next she still goes where she is pushed: a thumb on the glass is never met with nothing. */
import { clamp, damp, dampAngle } from '../core/math';

/** Metres a second, with nothing to hurry for. */
export const JOG = 4.2;

/** Tells a new push of the stick from a thumb still lying where it was when the ball was struck. */
export class Fresh {
  private held = 0;
  private on = false;

  /** Whatever is being pushed now was for the ball. */
  begin(): void {
    this.held = 0;
    this.on = false;
  }
  /** Is she to be moved? A new push at once, and an old one after this many seconds. */
  ask(amount: number, dt: number, patience = 0.45): boolean {
    if (amount < 0.2) {
      this.on = true;
      this.held = 0;
      return false;
    }
    this.held += dt;
    return this.on || this.held > patience;
  }
}

interface Jogger {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
}

/** Moves her by the stick within the field. Its frame has left as +x, and she is seen from behind. */
export function jog(b: Jogger, push: { x: number; y: number }, half: number, line: number, dt: number): void {
  b.vx = damp(b.vx, -push.x * JOG, 9, dt);
  b.vz = damp(b.vz, push.y * JOG, 9, dt);
  b.x = clamp(b.x + b.vx * dt, -half, half);
  b.z = clamp(b.z + b.vz * dt, -line + 1, line - 1);
  b.speed = Math.hypot(b.vx, b.vz);
  b.yaw = dampAngle(b.yaw, Math.atan2(-push.x, push.y), 10, dt);
}
