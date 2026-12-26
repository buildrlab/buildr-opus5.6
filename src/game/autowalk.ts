import { Vector3 } from 'three';
import type { CameraRig } from '../core/camera';
import type { Input } from '../core/input';
import type { PlayerState } from '../core/types';

const turnBy = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * She walks to the goal by herself, or rows there, for anybody who would sooner watch, or has only the one thumb free.
 * It pushes the same stick the player does, so walls, jumps and edges are what they always were. Touching the stick takes over.
 */
export class AutoWalk {
  /** The goal she is walking to, or null. */
  private to: object | null = null;
  private stuck = 0;
  private aside = 0;
  private hand = 1;
  /** Asked for with a thumb still on the stick, which has to come off it before it can take over again. */
  private held = false;
  /** In the boat, where she rows to it instead. */
  private afloat = false;
  /** How often she has gone aside to get round something since she last got anywhere. */
  tries = 0;
  private gained = 0;
  private was = new Vector3();
  /** The way to a goal that has only just been given may still be the way to the last one. */
  private fresh = 0;
  /** Seconds before the view is brought round again. */
  private looking = 0;
  private best = Infinity;
  /** She has given up, and the player should be told. */
  lost: () => void = () => {};

  constructor(private input: Input, private camera: CameraRig, private player: PlayerState) {}

  get on(): boolean {
    return this.to !== null;
  }

  start(goal: object): void {
    this.to = goal;
    this.stuck = this.aside = this.tries = this.gained = 0;
    this.best = Infinity;
    this.held = true;
    this.afloat = !!this.player.boat;
    this.fresh = 0.3;
  }

  stop(): void {
    this.to = null;
    this.input.auto = null;
  }

  /** For as long as something else has the player. She goes on afterwards, if it is still the same goal. */
  pause(): void {
    this.input.auto = null;
  }

  /** `next` is where to go first, and `left` the metres still to go, of which she leaves `back` between them. `near` when there is something to press close to the goal, though it may be some other thing. */
  update(goal: object, { next, left }: { next: Vector3; left: number }, dt: number, there: boolean, near: boolean, back = 0): void {
    if (!this.to) return;
    const { input, camera, player } = this;
    this.held &&= input.pushed;
    this.fresh -= dt;
    if (goal !== this.to || (this.fresh <= 0 && (there || (near && left < (this.afloat ? 20 : 2.8)))) || (input.pushed && !this.held) || player.riding) return this.stop();
    if (!!player.boat !== this.afloat) {
      // Ashore, and on she goes up the road.
      if (player.boat) return this.stop();
      this.afloat = false;
      this.best = Infinity;
      this.stuck = this.tries = 0;
      this.fresh = 0.3;
    }
    if (left < back) {
      // Behind somebody who must not hear her.
      this.stuck = 0;
      this.best = left;
      return void (input.auto = { x: 0, y: 0, run: false });
    }
    // Off a ledge under her cape: down first, and then on.
    if (player.mode === 'glide') return this.pause();
    const yaw = Math.atan2(next.x - player.position.x, next.z - player.position.z);
    // Being held up by something is not getting anywhere, however fast her legs go.
    if (left < this.best - 0.8) {
      this.gained += Math.min(this.best - left, 2);
      this.best = left;
      this.stuck = 0;
      // A good stretch without trouble, and what held her up before is behind her.
      if (this.gained > 8) this.tries = 0;
    } else if (this.aside <= 0 && Math.hypot(player.position.x - this.was.x, player.position.z - this.was.z) > 2.5) {
      // Covering ground, though whoever she is going to is walking too.
      this.was.copy(player.position);
      this.stuck = 0;
    } else this.stuck += dt;
    // As close as she can get to it, and it is within reach.
    if (near && this.fresh <= 0 && this.stuck > 0.5) {
      if (!this.afloat || left < 20) return this.stop();
      // As near as the boat goes to somewhere up on the land, so out of it.
      this.stuck = -1;
      return void input.press('use');
    }
    if (this.stuck > 1.6 && this.aside <= 0) {
      this.stuck = this.gained = 0;
      this.best = left + 1;
      this.aside = 0.7 + this.tries * 0.35;
      this.hand = -this.hand;
      if (!this.afloat) input.nudge('jump');
      if ((this.tries += 1) > 6) {
        this.stop();
        return this.lost();
      }
    }
    this.aside -= dt;
    const off = turnBy(yaw + (this.aside > 0 ? this.hand * 1.25 : 0) - camera.yaw);
    input.auto = { x: -Math.sin(off), y: Math.cos(off), run: left > back + 9 };
    // The view comes round behind her, but not while the player is looking about at the country.
    this.looking = input.look.x || input.look.y ? 3.5 : this.looking - dt;
    // It stands a little to one side, and more so near the end, or she would hide the road and whoever is waiting on it.
    const from = turnBy(yaw - camera.yaw);
    const close = left < 11;
    if ((Math.abs(from) > 0.45 || Math.abs(from) < (close ? 0.2 : 0.07)) && this.looking <= 0 && !camera.turning) {
      camera.turnTo(yaw + (from > 0 ? -1 : 1) * (close ? 0.34 : 0.15));
    }
  }
}
