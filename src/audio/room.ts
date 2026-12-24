/* Inside the pub: a turf fire, a clock, the boards underfoot, and a door that knows its own weight. */
import type { Rng } from '../core/rng';
import type { GameState } from '../core/types';
import type { Mixer } from './mixer';

/** Seconds from tick to tock. It was slow when they bought it. */
const SWING = 0.94;
type Spot = { x: number; y: number; z: number };

export class Room {
  private fire: { level: GainNode; pan: StereoPannerNode } | undefined;
  private nextTick = 0;
  private tock = false;
  private nextEmber = 0;
  private nextBoard = 0;
  private was = false;

  /** `spots` says where the hearth and the clock are, once the room has been built. */
  constructor(private mixer: Mixer, private rng: Rng, private spots: () => { fire?: Spot; clock?: Spot } | undefined) {}

  door(going: boolean) { this.mixer.play(going ? 'latch-out' : 'latch-in', 0.42, { rate: 0.98 + 0.04 * this.rng(), room: 0.35 }); }

  /** Boards. Most of them keep it to themselves. */
  step(weight: number) {
    const t = this.mixer.ac.currentTime;
    if (t < this.nextBoard || this.rng() > 0.3) return;
    this.nextBoard = t + 1.1;
    this.mixer.play('board', 0.1 * weight * (0.6 + 0.8 * this.rng()), { rate: 0.82 + 0.4 * this.rng(), pan: this.rng() * 0.4 - 0.2, room: 0.3, delay: 0.03 });
  }

  /** Ten times a second. */
  update(state: GameState) {
    const { mixer, rng } = this;
    const on = !!state.inside, t = mixer.ac.currentTime;
    if (!on && !this.was) return;
    if (on && !this.was) { this.nextTick = t + 0.5; this.nextEmber = t + 1.5; }
    this.was = on;
    const spots = on ? this.spots() : undefined;
    const near = (at: Spot | undefined, reach: number) => (at ? 1 / (1 + (mixer.distance(at) / reach) ** 1.5) : 0.6);
    const pan = (at: Spot | undefined, rest: number) => (at ? mixer.side(at.x - mixer.at.x, at.z - mixer.at.z) * 0.6 : rest);
    if (!this.fire) {
      const buffer = mixer.pick('fire');
      if (buffer) {
        const { ac } = mixer;
        const s = ac.createBufferSource(), colour = ac.createBiquadFilter(), level = ac.createGain(), side = ac.createStereoPanner();
        s.buffer = buffer; s.loop = true; s.playbackRate.value = 0.8;
        colour.type = 'lowpass'; colour.frequency.value = 2400;
        level.gain.value = 0;
        s.connect(colour).connect(level).connect(side).connect(mixer.effects);
        s.start(0, rng() * buffer.duration);
        this.fire = { level, pan: side };
      }
    }
    this.fire?.level.gain.setTargetAtTime(on ? 0.16 * near(spots?.fire, 4) : 0, t, on ? 0.3 : 0.1);
    if (!on) return;
    this.fire?.pan.pan.setTargetAtTime(pan(spots?.fire, -0.3), t, 0.2);
    if (t > this.nextEmber) { this.nextEmber = t + 1.5 + 5 * rng(); mixer.play('ember', 0.12 * near(spots?.fire, 4) * (0.5 + rng()), { pan: pan(spots?.fire, -0.3), rate: 0.8 + 0.4 * rng(), room: 0.2 }); }
    // Laid down a little ahead, so that the clock keeps better time than the picture does.
    if (this.nextTick < t - 1) this.nextTick = t;
    while (this.nextTick < t + 0.2) {
      mixer.play(this.tock ? 'tock' : 'tick', 0.15 * near(spots?.clock, 5), { delay: Math.max(0, this.nextTick - t), pan: pan(spots?.clock, 0.4), room: 0.3 });
      this.tock = !this.tock;
      this.nextTick += SWING;
    }
  }
}
