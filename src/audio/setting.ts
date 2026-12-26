/* The first five minutes: what can be heard behind the opening words, and the sea a long way below the cliff path. */
import type { Rng } from '../core/rng';
import type { GameState, World } from '../core/types';
import type { Mixer } from './mixer';

/** Seconds into the picture, what, how loud, and how far off to one side. */
type Cue = readonly [at: number, key: string, gain: number, pan: number, rate?: number];
type View = 'sea' | 'houses' | 'door' | 'dark';

const HEARD: Record<View, readonly Cue[]> = {
  sea: [[1.2, 'wave', 0.2, -0.4], [3.6, 'gullfar', 0.13, 0.5], [6.4, 'lap', 0.14, 0.2], [7.6, 'wave', 0.18, 0.4, 0.9]],
  houses: [[0.8, 'sheep', 0.1, -0.5], [3.4, 'door', 0.09, 0.4, 1.2], [5.6, 'bark', 0.07, 0.6, 0.95], [8.6, 'jackdaw', 0.09, -0.3]],
  // Nobody has lived behind this one for a long time.
  door: [[1.4, 'timber', 0.13, 0.15, 1.2], [5, 'timber', 0.1, -0.2, 1.05], [8, 'gullfar', 0.08, 0.5]],
  // On foot, by bicycle and by boat.
  dark: [[4.4, 'heel', 0.12, -0.3], [4.9, 'heel', 0.12, -0.2], [5.4, 'heel', 0.12, -0.1], [6.4, 'ratchet', 0.12, 0], [8.4, 'oar', 0.2, 0.2], [9, 'pull', 0.18, 0.2], [10.4, 'oar', 0.2, 0.35], [11, 'pull', 0.18, 0.35]],
};

/** Metres up at which the sea is somewhere below, and how far out from the path to look for it. */
const HIGH = 35, OUT = [30, 60, 100, 150, 210] as const;

export class Setting {
  private view: View | undefined;
  private since = 0;
  private told = 0;
  private nextLook = 0;
  private below: { x: number; z: number } | undefined;
  private nextBreak = 0;
  private nextBird = 0;

  constructor(private mixer: Mixer, private rng: Rng, private world: World | undefined) {}

  /** The opening words are up, and only what is written for them is heard. */
  get telling() { return !!this.view; }

  /** Ten times a second, with where the ear is in place of where she is. `still` is while somebody has the floor. */
  update(state: GameState, still: boolean) {
    const t = this.mixer.ac.currentTime;
    if (state.weekDay !== 0 || state.title) { this.view = undefined; return; }
    if (this.world?.where !== 'mainland') { if (state.cinematic) this.opening(state, t); return; }
    // The last of the opening words are read in the dark, with the ground already changed.
    if (this.view && state.cinematic) { this.show('dark', t); if (this.told < HEARD.dark.length) return; }
    this.view = undefined;
    this.cliffs(state, t, still);
  }

  private opening(state: GameState, t: number) {
    const { mixer, world } = this, una = world?.sites.una, ear = mixer.at;
    if (!una) return;
    const homes = (world.object?.userData.ruins as { kind: string; position: { x: number; z: number } }[] | undefined)?.find((r) => r.kind === 'village')?.position;
    const to = (p: { x: number; z: number }) => Math.hypot(p.x - ear.x, p.z - ear.z);
    this.show(to(una.position) < 13 ? 'door' : homes && to(homes) < 42 ? 'houses' : 'sea', t);
  }

  private show(view: View, t: number) {
    if (view !== this.view) { this.view = view; this.since = t; this.told = 0; }
    const cues = HEARD[view];
    while (this.told < cues.length && t - this.since >= cues[this.told]![0]) {
      const [, key, gain, pan, rate = 1] = cues[this.told++]!;
      this.mixer.play(key, gain, { pan, rate, room: view === 'door' ? 0.2 : 0.4 });
    }
  }

  /** You see the wave break, and then you hear it. */
  private cliffs(state: GameState, t: number, still: boolean) {
    const { mixer, rng, world } = this, ear = mixer.at;
    if (ear.y < HIGH || !world) return;
    if (t > this.nextLook) {
      this.nextLook = t + 2;
      this.below = undefined;
      for (const out of OUT) for (let i = 0; i < 16 && !this.below; i++) {
        const x = ear.x + Math.sin((i / 16) * Math.PI * 2) * out, z = ear.z + Math.cos((i / 16) * Math.PI * 2) * out;
        if (world.heightAt(x, z) < state.tide) this.below = { x, z };
      }
    }
    const sea = this.below;
    if (!sea) return;
    const down = Math.min(1, 90 / ear.y), pan = mixer.side(sea.x - ear.x, sea.z - ear.z) * 0.7;
    if (t > this.nextBreak) {
      this.nextBreak = t + 7 + 5 * rng();
      // Slower than close by, and most of it echo.
      mixer.play('breaker', (still ? 0.09 : 0.16) * (0.6 + 0.4 * down) * (0.8 + 0.4 * rng()), { pan, rate: 0.72 + 0.12 * rng(), room: 0.8, lowpass: 2400, to: mixer.weather });
    }
    if (t > this.nextBird) {
      this.nextBird = t + 9 + 9 * rng();
      if (still || state.storm > 0.5) return;
      const who = rng(), key = who < 0.5 ? 'gullfar' : who < 0.75 ? 'raven' : 'lark';
      // The gulls are under her here.
      mixer.play(key, key === 'lark' ? 0.06 : 0.1, { pan: Math.max(-0.9, Math.min(0.9, pan + rng() - 0.5)), rate: 0.94 + 0.12 * rng(), room: 0.8 });
    }
  }
}
