/* Her, and the dog: boots, wool, a wire handle, breath, and four small feet. */
import type { Rng } from '../core/rng';
import type { GameState, Surface, World } from '../core/types';
import type { Bare, Underfoot } from '../world/underfoot';
import type { Mixer } from './mixer';

interface Tread {
  gain: number;
  /** The heel under it: how much of it there is, and how deep. */
  heel: number; deep: number;
  room: number;
  /** What a foot now and then finds that the last one did not. */
  found?: readonly [key: string, gain: number, rate: number];
}
const TREADS: Record<Surface, Tread> = {
  sand: { gain: 0.23, heel: 0.16, deep: 0.8, room: 0.02, found: ['shingle', 0.05, 1.5] },
  grass: { gain: 0.19, heel: 0.24, deep: 0.92, room: 0.03, found: ['weed', 0.1, 1.3] },
  heather: { gain: 0.22, heel: 0.2, deep: 0.88, room: 0.03, found: ['weed', 0.12, 1.05] },
  rock: { gain: 0.26, heel: 0.2, deep: 1.3, room: 0.16, found: ['shingle', 0.08, 1.35] },
  wood: { gain: 0.27, heel: 0.2, deep: 1.05, room: 0.16 },
  shingle: { gain: 0.26, heel: 0.13, deep: 1.05, room: 0.05, found: ['rock', 0.09, 1.5] },
  water: { gain: 0.25, heel: 0.08, deep: 0.8, room: 0.05 },
};
/** The same for ground that the map of the island calls one thing, and she can see is another. */
const SHOWS: Partial<Record<Bare, Tread & { key: string }>> = {
  // Most of her walking is on it, so it is the quietest of the hard ones.
  track: { key: 'track', gain: 0.24, heel: 0.18, deep: 1.08, room: 0.06, found: ['shingle', 0.1, 1.2] },
  green: { key: 'grass', ...TREADS.grass, found: ['shingle', 0.05, 1.3] },
  puddle: { key: 'water', gain: 0.17, heel: 0.14, deep: 0.95, room: 0.04, found: ['mud', 0.1, 1.2] },
  earth: { key: 'earth', gain: 0.24, heel: 0.2, deep: 1.08, room: 0.05, found: ['shingle', 0.05, 1.4] },
  peat: { key: 'peat', gain: 0.24, heel: 0.14, deep: 0.78, room: 0.02, found: ['mud', 0.09, 1] },
  'wet-sand': { key: 'wet-sand', gain: 0.23, heel: 0.13, deep: 1, room: 0.03, found: ['shingle', 0.04, 1.6] },
  weed: { key: 'weed', gain: 0.24, heel: 0.12, deep: 0.85, room: 0.03, found: ['mud', 0.08, 1.35] },
  stones: { key: 'shingle', ...TREADS.shingle },
  sand: { key: 'sand', ...TREADS.sand },
};
const DOG_STRIDE = 0.42;
type Land = { underfoot?(x: number, z: number): Underfoot; beside?(x: number, z: number): { bush: number; wall: number } | null; clumps?: readonly { x: number; z: number; r: number }[] } | undefined;

export class Body {
  /** The ground underfoot, and how long it has been the same: the ear stops listening to a path after a while, so the path need not shout. */
  worn = 0;
  private ground: string | undefined;
  private brushed = 0;
  private steppedAt = 0;
  private foot = 0;
  private loose = 9;
  private swing = 4;
  /** How hard she has been going, 0..1. */
  private effort = 0;
  private nextBreath = 0;
  private out = false;
  private dogWalked = 0;
  private dogX = 0; private dogZ = 0;
  private dogWork = 0;
  private nextPant = 0;
  private panting = 0;
  private nextTag = 6;

  private sweep = 1;

  constructor(private mixer: Mixer, private rng: Rng, private world: World | undefined) {}

  private vary(by: number) { return 1 + (this.rng() * 2 - 1) * by; }
  private get moods() { return this.world?.object?.userData.moods as { wet?: number; snow?: number; deep?: number } | undefined; }

  /** What is against her shins, and how much of it. Nothing, where it is cropped or trodden. */
  private sward(x: number, z: number): { stalks: boolean; deep: number } | undefined {
    const land = this.world?.object?.userData as Land;
    // What she lies down in on the bad night is not part of the land.
    if (land?.clumps?.some((c) => Math.hypot(c.x - x, c.z - z) < c.r)) return { stalks: false, deep: 1 };
    const lie = land?.underfoot?.(x, z);
    if (!lie || lie.tall < 0.25 || !/^(long|bracken|rushes|heather)$/.test(lie.kind)) return undefined;
    // (heather is under the boot already, and only the top of it is at her shin)
    return { stalks: lie.kind === 'bracken', deep: Math.min(1, lie.tall) * (lie.kind === 'rushes' ? 0.8 : lie.kind === 'heather' ? 0.45 : 1) };
  }

  /** Gorse along her coat, or a sleeve along a wall, when she goes by close enough. Marram, down on the sand, is only long grass. */
  private brush(x: number, z: number, onSand: boolean, stalks: boolean, push: number, pan: number) {
    const by = (this.world?.object?.userData as Land)?.beside?.(x, z), { mixer } = this, now = mixer.ac.currentTime;
    if (!by || now < this.brushed) return;
    if (by.bush < 0.3 && !stalks) mixer.play(onSand ? 'long-grass' : 'gorse', (onSand ? 0.15 : 0.13) * push * Math.min(1, 1.1 - by.bush) * this.vary(0.25), { rate: this.vary(0.12), pan: pan * 2.4, room: 0.02, delay: 0.05 * this.rng() });
    else if (by.wall < 0.42) mixer.play('sleeve', 0.1 * push * this.vary(0.3), { rate: this.vary(0.14), pan: pan * 2.6, room: 0.05, delay: 0.05 * this.rng() });
    else return;
    this.brushed = now + 0.55 + 0.9 * this.rng();
  }

  /** Both arms round, in the sea. She breathes in as they come forward, and blows it out along the water. */
  stroke(speed: number) {
    const { mixer } = this, going = Math.min(1, speed / 2.6);
    this.sweep = -this.sweep;
    mixer.play('stroke', (0.13 + 0.2 * going) * this.vary(0.15), { rate: (0.86 + 0.2 * going) * this.vary(0.07), pan: 0.12 * this.sweep, room: 0.03 });
    if (going < 0.3 && this.sweep > 0) return;
    mixer.play('breath-in', (0.03 + 0.03 * going) * this.vary(0.15), { rate: 1.1 * this.vary(0.05), delay: 0.04 });
    mixer.play('breath-out', (0.05 + 0.045 * going) * this.vary(0.15), { rate: 0.95 * this.vary(0.05), delay: 0.62 });
  }

  /** One foot. `weight` is 1 for walking about, more for coming down from somewhere. */
  step(under: Surface, speed: number, weight: number, state: GameState | undefined, seabed: boolean) {
    const { mixer, rng } = this;
    // At Christmas it lies on the high ground whether or not any more is falling.
    const snow = !state?.inside && (Math.max(this.moods?.snow ?? 0, this.moods?.deep ?? 0) > 0.35 || (!!state?.christmas && state.player.position.y > 45)) && (under === 'grass' || under === 'heather' || under === 'shingle');
    const at = state?.player.position, surface = state?.inside ? 'wood' : under;
    // The map says grass before a door, and sand where the storms have thrown up a bank of stones. What can be seen there is what is heard.
    const lie = at && !snow && !state.inside && !seabed && /^(grass|heather|sand|shingle)$/.test(surface) ? (this.world?.object?.userData as Land)?.underfoot?.(at.x, at.z) : undefined;
    const shows = lie?.bare ? SHOWS[lie.bare] : undefined, tread = shows ?? TREADS[surface], tells = shows?.key ?? surface;
    this.foot = -this.foot || 1;
    const { foot } = this, run = Math.max(0, Math.min(1, (speed - 4.8) / 2.2));
    const push = (0.52 + 0.075 * Math.min(speed, 8) + 0.16 * run) * weight;
    const now = mixer.ac.currentTime, pan = foot * 0.09;
    this.worn = tells === this.ground && now - this.steppedAt < 3 ? Math.min(1, this.worn + 0.018) : this.worn * 0.35;
    this.ground = tells; this.steppedAt = now;
    const { worn } = this, ease = 1 - 0.32 * worn;
    const sward = !snow && at && !state.inside && !shows && (surface === 'grass' || surface === 'heather' || surface === 'sand') ? this.sward(at.x, at.z) : undefined;
    // It is the shin that is heard and not the boot, a little before the boot is down.
    const deep = sward?.deep ?? 0;
    if (sward) mixer.play(sward.stalks ? 'bracken' : 'long-grass', (sward.stalks ? 0.24 : 0.2) * deep * Math.min(1.1, push) * (1 - 0.2 * worn) * this.vary(0.25), { rate: (0.86 + 0.045 * Math.min(speed, 8)) * this.vary(0.12), pan: pan * 1.6, room: 0.02 });
    if (at && !state.inside && weight >= 1) this.brush(at.x, at.z, surface === 'sand' || lie?.bare === 'sand' || lie?.bare === 'stones', !!sward?.stalks, push, pan);
    const wet = state?.inside ? 0 : Math.max(this.moods?.wet ?? 0, (state?.storm ?? 0) > 0.6 ? 0.8 : 0);

    // Heel, and then the rest of the foot. Running, they come down together and further forward.
    mixer.play('heel', tread.heel * push * ease * (0.85 + 0.5 * run) * this.vary(0.22), { rate: tread.deep * (1 + 0.03 * foot) * this.vary(0.09), pan, room: tread.room * 0.5 });
    const key = snow ? 'snow' : tells, rate = (1 + 0.025 * foot) * this.vary(0.11);
    mixer.play(key, tread.gain * (1 - 0.45 * deep) * push * ease * this.vary(0.24), { rate, lowpass: worn > 0.3 ? 9000 - 4000 * worn * rng() : undefined, pan, room: tread.room, delay: 0.004 + 0.012 * rng() });
    if (run < 0.5 && weight <= 1) mixer.play(key, tread.gain * 0.36 * push * ease * this.vary(0.35), { rate: rate * 1.16, lowpass: 7000, pan: pan * 1.4, delay: 0.1 * this.vary(0.2) * (5.6 / (speed + 1)) });

    if (--this.loose < 0) {
      this.loose = 5 + Math.floor(11 * rng());
      const { found } = tread;
      if (found && weight === 1) mixer.play(found[0], found[1] * push * this.vary(0.3), { rate: found[2] * this.vary(0.18), pan: foot * 0.2, delay: 0.03 + 0.07 * rng(), room: 0.08 });
    }
    // A wet field holds on to a boot.
    if (wet > 0.2 && (tells === 'grass' || tells === 'heather' || tells === 'earth' || tells === 'peat') && !snow && rng() < 0.25 + 0.6 * wet) mixer.play('mud', 0.17 * wet * push * this.vary(0.35), { rate: this.vary(0.16), pan });
    else if (wet > 0.4 && surface !== 'water' && !state?.inside && rng() < 0.35) mixer.play('water', 0.05 * push, { rate: 1.3 * this.vary(0.2), pan });
    if (seabed) mixer.play('water', 0.07 * push, { rate: 1.15 * this.vary(0.2), room: 0.1 });

    // The cloak, from one side to the other, and the lantern on its wire.
    mixer.play('swish', (0.028 + 0.05 * run) * weight * this.vary(0.35), { rate: (0.85 + 0.25 * run) * this.vary(0.14), pan: -foot * 0.16, delay: 0.05 });
    if (--this.swing < 0) { this.swing = 3 + Math.floor((8 - 4 * run) * rng()); mixer.play('lantern', (0.03 + 0.025 * run) * weight * this.vary(0.4), { rate: this.vary(0.09), pan: 0.24, delay: 0.09 * rng() }); }
  }

  /** Every frame. */
  update(state: GameState, dt: number) {
    const { mixer, rng } = this, { player } = state, now = mixer.ac.currentTime;
    const afoot = player.mode === 'walk' && !player.riding && !player.boat;
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    // Twelve seconds of running to be out of breath, sooner uphill, and about as long again to get it back.
    const work = afoot ? Math.max(0, Math.min(1, (speed - 5) / 2 + Math.max(0, player.velocity.y) * 0.22 * Math.min(1, speed / 4))) : player.mode === 'swim' ? 0.6 : 0;
    this.effort += (work - this.effort) * Math.min(1, dt / (work > this.effort ? 11 : 8));
    const hard = (this.effort - 0.42) / 0.5;
    if (hard > 0 && now > this.nextBreath && !state.cinematic && !state.title && player.mode !== 'glide' && player.mode !== 'swim') {
      const every = 0.98 - 0.36 * Math.min(1, hard);
      this.nextBreath = now + every * (this.out ? 1.08 : 0.88) * this.vary(0.08);
      mixer.play(this.out ? 'breath-out' : 'breath-in', (0.018 + 0.04 * Math.min(1, hard)) * (this.out ? 1 : 0.62) * this.vary(0.15), { rate: this.vary(0.06) * (0.95 + 0.15 * Math.min(1, hard)), room: 0.03 });
      this.out = !this.out;
    }
    this.dog(state, dt, now);
  }

  private dog(state: GameState, dt: number, now: number) {
    const { mixer, rng } = this, d = state.dog.position;
    const moved = Math.hypot(d.x - this.dogX, d.z - this.dogZ);
    this.dogX = d.x; this.dogZ = d.z;
    if (moved > 1.5 || state.player.mode === 'glide') return;
    const speed = dt > 0 ? moved / dt : 0;
    this.dogWork += (Math.min(1, speed / 6.5) - this.dogWork) * Math.min(1, dt / 9);
    this.dogWalked += moved;
    if (this.dogWalked > DOG_STRIDE) {
      this.dogWalked %= DOG_STRIDE;
      const under = state.inside ? 'wood' : (this.world?.surfaceAt(d.x, d.z) ?? 'grass');
      const claws = under === 'rock' || under === 'wood';
      const at = { gain: (claws ? 0.17 : 0.13) * (1 - 0.35 * this.worn), reach: 4, room: claws ? 0.1 : 0.03, rate: (claws ? 1.25 : 0.95) * this.vary(0.2) };
      mixer.place('paw', d, at);
      if (under === 'water' || under === 'shingle' || under === 'sand') mixer.place(under, d, { gain: under === 'sand' ? 0.05 : 0.075, reach: 4, room: 0.02, rate: 1.55 * this.vary(0.2) });
      if (--this.nextTag < 0) { this.nextTag = 14 + Math.floor(30 * rng()); mixer.place('tag', d, { gain: 0.045, reach: 4, room: 0.03, rate: this.vary(0.03) }); }
    }
    // He is not as young as he was, and he will tell you so when he stops.
    if (state.cinematic || state.title || now < this.nextPant) return;
    const blown = this.dogWork > 0.45 && speed < 2;
    if (blown && this.panting < 1) this.panting = 4;
    if (this.panting >= 1 || state.player.mode === 'still') {
      const took = mixer.place('pant', d, { gain: this.panting >= 1 ? 0.15 : 0.12, reach: 4, room: 0.03, rate: (this.panting >= 1 ? 1.08 : 1) * this.vary(0.05) });
      this.panting = Math.max(0, this.panting - 1);
      this.nextPant = now + (this.panting >= 1 ? took + 0.1 : 15 + 16 * rng());
    } else this.panting = 0;
  }
}
