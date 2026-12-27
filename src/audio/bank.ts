/* Renders every sound the game needs, a few milliseconds at a time, most urgent first. */
import type { Rng } from '../core/rng';
import * as dsp from './dsp';
import { single } from './player';
import { VOICES } from './speech';
import { sing } from './throat';
import type { Animal, Foley, Loop, Render } from './dsp';
import { PARTS, STONE_NOTES, whistleNotes, type Instrument, type Player } from './score';

export interface Sample { root: number; buffer: AudioBuffer }

interface Tuned {
  make(hz: number, seconds: number, sr: number, rnd: dsp.Random): Render;
  roots: readonly number[];
  seconds: number;
}

const TUNED: Record<'piano' | (typeof PARTS)[number] | Exclude<Player, 'bodhran'>, Tuned> = {
  tin: { make: single('tin'), roots: [81, 74, 88, 78, 85, 92], seconds: 3.4 },
  fiddle: { make: single('fiddle'), roots: [69, 76, 62, 73, 81, 66, 57], seconds: 3.4 },
  pipes: { make: single('pipes'), roots: [69, 76, 62, 73, 81, 66], seconds: 3.4 },
  drones: { make: dsp.drones, roots: [38], seconds: 6.5 },
  flute: { make: single('flute'), roots: [69, 76, 62, 73, 81], seconds: 3.4 },
  bouzouki: { make: dsp.bouzouki, roots: [50, 62, 43, 57, 38], seconds: 2.2 },
  piano: { make: dsp.piano, roots: [62, 38, 50, 74, 44, 68, 56, 80, 30], seconds: 5.5 },
  concertina: { make: dsp.concertina, roots: [69, 63, 75, 57, 80], seconds: 5.5 },
  harp: { make: dsp.harp, roots: [62, 74, 50, 40, 68, 56, 80, 86], seconds: 3.6 },
  cello: { make: dsp.cello, roots: [50, 57, 45, 62, 67], seconds: 6.6 },
  glass: { make: dsp.glass, roots: [88, 81, 94], seconds: 3.6 },
  voice: { make: dsp.voice, roots: [69, 74, 65, 78, 82], seconds: 6 },
};

const STEPS: readonly Foley[] = ['sand', 'grass', 'rock', 'wood', 'heather', 'shingle', 'water'];
const TOUCH: readonly Foley[] = ['click', 'page', 'flame-on', 'flame-off', 'dig', 'pat', 'shake', 'brazier', 'land', 'cloth', 'splash', 'door', 'lamp', 'shard', 'beam', 'tide'];
const ANIMALS: readonly [Animal, number][] = [
  ['bark', 4], ['yip', 3], ['whine', 2], ['pant', 1], ['howl', 1], ['gull', 3], ['gullfar', 2], ['seal', 2], ['wader', 2], ['sheep', 2], ['lamb', 2],
  ['lark', 2], ['puffin', 2], ['gannet', 2], ['curlew', 2], ['corncrake', 1], ['raven', 1], ['wings', 1], ['dolphin', 2], ['whale', 2], ['swan', 3],
];

const PONY: readonly [Animal, number][] = [['whinny', 2], ['snort', 3], ['huff', 3], ['nicker', 2]];
const BEASTS: readonly [Animal, number][] = [
  ['robin', 3], ['finch', 2], ['pigeon', 1], ['blackbird', 5], ['wren', 2], ['pipit', 2], ['snipe', 1], ['jackdaw', 3], ['bee', 2], ['stag', 2], ['deer', 2], ['goat', 3], ['fox', 1], ['eagle', 2], ['owl', 2],
];

export class Bank {
  private sounds = new Map<string, AudioBuffer[]>();
  private notes = new Map<Instrument, Sample[]>();
  private queue: { run(): Render; keep(buffer: AudioBuffer): void; sr: number }[] = [];
  private current: { render: Render; keep(buffer: AudioBuffer): void; sr: number } | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** How many are still to be made before anybody can play a note. */
  private first = 0;

  /** Samples a second for whatever has a top to it. */
  readonly rate: number;

  constructor(rng: Rng, tune: readonly number[], low: boolean) {
    const high = this.rate = low ? 24000 : 32000;
    const plain = 24000;
    const add = (key: string, sr: number, run: () => Render) =>
      this.queue.push({ sr, run, keep: (b) => { const l = this.sounds.get(key); if (l) l.push(b); else this.sounds.set(key, [b]); } });
    const tuned = (part: keyof typeof TUNED, count: number, skip = 0) => {
      const t = TUNED[part];
      const sr = part === 'harp' || part === 'glass' || part === 'concertina' || part === 'fiddle' || part === 'tin' || part === 'flute' || part === 'pipes' ? high : plain;
      for (const root of t.roots.slice(skip, skip + count)) {
        this.queue.push({
          sr, run: () => t.make(dsp.midiToHz(root), t.seconds, sr, rng),
          keep: (buffer) => { const l = this.notes.get(part); if (l) l.push({ root, buffer }); else this.notes.set(part, [{ root, buffer }]); },
        });
      }
    };
    const loop = (kind: Loop, seconds: number) => add(kind, kind === 'rain' || kind === 'noise' ? high : plain, () => dsp.loop(kind, seconds, kind === 'rain' || kind === 'noise' ? high : plain, rng));
    const step = (kind: Foley, n: number) => { for (let i = 0; i < n; i++) add(kind, high, () => dsp.foley(kind, high, rng)); };

    // What the first half minute needs.
    add('click', high, () => dsp.foley('click', high, rng));
    // The five on the title screen, in the order they come in, with the sea behind them. Middle notes first.
    tuned('fiddle', 2);
    for (const n of [2, 1] as const) add(`bodhran${n}`, plain, () => dsp.bodhran(n, plain, rng));
    this.first = this.queue.length;
    tuned('fiddle', 3, 2);
    for (const n of [1, 2, 2, 3] as const) add(`bodhran${n}`, plain, () => dsp.bodhran(n, plain, rng));
    loop('surf', low ? 9 : 14);
    tuned('flute', 9);
    // One whistle and something under it: the first air starts with the first click.
    tuned('tin', 9);
    tuned('cello', 2);
    loop('noise', low ? 7 : 11);
    add('air', plain, () => dsp.air(low ? 11 : 19, plain, rng));
    step('heel', low ? 3 : 5); step('swish', 3);
    tuned('concertina', 9);
    tuned('pipes', 9);
    tuned('fiddle', 9, 5);
    add('room', plain, () => dsp.impulse(low ? 1.8 : 3.1, plain, rng));
    for (let i = 0; i < 2; i++) add('whistle', high, () => dsp.whistle(whistleNotes(tune), high, rng, { small: false }));
    loop('rain', 6);
    for (const k of ['rain-soft', 'rain-water', 'hood'] as const) add(k, high, () => dsp.shower(k, low ? 4 : 6, high, rng));
    for (const k of ['breath-in', 'breath-out'] as const) for (let i = 0; i < 4; i++) add(k, plain, () => dsp.animal(k, plain, rng));
    add('wave', plain, () => dsp.wave(plain, rng, 0.8));
    add('thunder-near', plain, () => dsp.thunder(plain, rng, true));
    tuned('drones', 1);
    for (let i = 0; i < 4; i++) add('whoop', high, () => dsp.animal('whoop', high, rng));
    step('applause', 2);
    tuned('piano', 4);
    step('sand', 4);
    add('bark', high, () => dsp.animal('bark', high, rng));
    add('gull', high, () => dsp.animal('gull', high, rng));
    for (let i = 0; i < 2; i++) add('wave', plain, () => dsp.wave(plain, rng, i * 0.5));
    add('thunder-far', plain, () => dsp.thunder(plain, rng, false));
    tuned('piano', 9, 4);
    for (const k of TOUCH.slice(1, 9)) step(k, 1);
    loop('fire', 5);
    add('brook', plain, () => dsp.brook(low ? 6 : 9, plain, rng));
    step('paw', 4);
    for (const k of STEPS.slice(1)) step(k, 4);
    step('mud', 4); step('lantern', 3); step('tag', 2); step('snow', low ? 2 : 4);
    for (let i = 0; i < (low ? 1 : 3); i++) add('breaker', plain, () => dsp.breaker(plain, rng, i * 0.5));
    // There may be a pony before there is a light.
    for (const k of ['hoof-grass', 'hoof-rock', 'hoof-sand', 'hoof-water'] as const) step(k, low ? 3 : 5);
    step('tack', 3);
    for (const [kind, n] of PONY) for (let i = 0; i < n; i++) add(kind, plain, () => dsp.animal(kind, plain, rng));
    // Then the rest, in the order the lights ask for it.
    STONE_NOTES.forEach((n, i) => add(`stone${i}`, high, () => dsp.stone(dsp.midiToHz(n), high, rng)));
    for (const k of TOUCH.slice(9)) step(k, 1);
    tuned('harp', 9);
    tuned('bouzouki', 9);
    for (const [kind, n] of ANIMALS) for (let i = kind === 'bark' || kind === 'gull' ? 1 : 0; i < (low ? Math.min(n, 2) : n); i++) add(kind, high, () => dsp.animal(kind, high, rng));
    tuned('cello', 9, 2);
    tuned('glass', 9);
    tuned('voice', 9);
    add('drum', plain, () => dsp.drum(plain, rng));
    add('far-whistle', high, () => dsp.whistle(whistleNotes(tune), high, rng, { small: true }));
    // The same notes by somebody who is only learning.
    add('whistle-back', high, () => dsp.learning(whistleNotes(tune), high, rng));
    // The sea floor and the ending.
    step('drip', 4); step('weed', 3); step('pool', 1); step('timber', low ? 2 : 4); step('whale-fall', 1); step('flock', 1); step('ribbons', 1);
    // Whatever lives in the hills and the trees.
    for (const [kind, n] of BEASTS) for (let i = 0; i < (low ? 1 : n); i++) add(kind, high, () => dsp.animal(kind, high, rng));
    add('murmur', plain, () => dsp.murmur(low ? 6 : 10, plain, rng));
    for (const [kind, n] of [['cheer', low ? 4 : 7], ['ohh', low ? 3 : 5]] as const) for (let i = 0; i < n; i++) add(kind, plain, () => dsp.animal(kind, plain, rng));
    for (const k of ['cock', 'hen', 'cuckoo', 'donkey', 'axe', 'whet', 'pump', 'spade', 'mallet', 'walling'] as const) step(k, 1);
    step('indraw', 2);
    for (const k of ['boot', 'ash', 'football', 'sliotar', 'hands'] as const) step(k, 3);
    for (const k of ['oar', 'pull', 'lap'] as const) step(k, low ? 3 : 4);
    for (const k of ['post', 'net', 'referee', 'shutter', 'knock', 'fingers'] as const) step(k, 1);
    for (const o of dsp.ORDER_NAMES) add(`order-${o}`, high, () => dsp.order(o, high, rng));
    for (const k of ['shoe', 'iron-road', 'iron-grass'] as const) step(k, 3);
    step('stamp', 2); step('rolling', 1); step('china', low ? 3 : 5);
    step('ratchet', 3); step('plop', 3); step('flap', 2); for (const k of ['whip', 'twang', 'wellington'] as const) step(k, 1);
    for (const k of ['puca', 'puca-laugh'] as const) add(k, plain, () => dsp.animal(k, plain, rng));
    for (let i = 0; i < (low ? 2 : 4); i++) add('laugh', plain, () => dsp.animal('laugh', plain, rng));
    step('hooves', low ? 2 : 3); step('clash', 2);
    // Under a roof of one kind or another.
    for (const k of ['cave', 'tomb', 'alley', 'stairs'] as const) add(k, plain, () => dsp.space(k, plain, rng));
    step('slosh', 2);
    // The night of a call-out.
    for (const k of ['pier-bell', 'flare-up', 'flare-burst', 'jacket-0', 'jacket-1', 'jacket-2', 'haul', 'gasp', 'horn'] as const) step(k, 1);
    // The week's bad night.
    for (const k of ['putt', 'recorder', 'garda', 'keys', 'lock', 'cell-shut', 'cell-lift', 'oar-snap', 'packie'] as const) step(k, 1);
    step('scoop', low ? 2 : 3); step('overhead', low ? 2 : 4); step('rope', 2); step('cough', 1); step('growl', 1);
    // What the week is shown doing.
    for (const k of ['match', 'chew', 'smoke-in', 'board-off', 'board-down', 'off-pin'] as const) step(k, 2);
    step('nail', 4); step('snore', 2);
    step('stroke', low ? 3 : 5); step('at-ear', low ? 2 : 4); step('long-grass', low ? 3 : 5); step('bracken', low ? 3 : 4);
    for (const k of ['earth', 'peat', 'wet-sand', 'gorse', 'sleeve'] as const) step(k, low ? 3 : 4);
    step('track', low ? 5 : 9);
    for (const k of ['clutch', 'torch-click', 'two-men'] as const) step(k, 1);
    // Sorcha, in the dark, with the one name. The second time it goes up at the end.
    for (const [first, second, long] of [[67, 64, 0.95], [67, 69, 1.1], [69, 64, 1.25]] as const)
      add('tadhg', plain, () => sing({ ...VOICES.sorcha, soft: 0.05, breath: 0.25 }, [{ at: 0, length: 0.42, midi: first, force: 1, on: 't', vowel: 'a' }, { at: 0.42, length: long, midi: second, force: 0.95, on: '', vowel: 'a', to: 'i', bend: second > first ? 0.6 : -2.2 }], plain, rng));
    for (const k of ['gust', 'wire', 'mutter', 'receiver', 'turf', 'stirs', 'hinge-cry', 'pencil', 'smoke-out', 'shush'] as const) step(k, 1);
    // The old story, in the smoke.
    for (const k of ['lid', 'moo', 'cowbell', 'quench'] as const) step(k, 1);
    step('anvil', 2);
    // The room of the pub.
    add('parlour', plain, () => dsp.parlour(plain, rng));
    for (const k of ['latch-in', 'latch-out', 'tick', 'tock'] as const) step(k, 1);
    step('board', low ? 2 : 4); step('ember', low ? 2 : 4);
    if (!low) add('wave', plain, () => dsp.wave(plain, rng, 1));
  }

  /** Keep working in the gaps between frames until everything is made. */
  begin() {
    if (this.timer !== undefined) return;
    // A tune is wanted as soon as she touches the screen, so one fiddle and a drum come before a smooth picture. Everybody else can take their time.
    const pump = () => { const wanted = this.first > 0; this.timer = this.work(wanted ? 22 : 5) ? undefined : setTimeout(pump, wanted ? 2 : 9); };
    this.timer = setTimeout(pump, 0);
  }

  /** Render for up to `ms`. True when there is nothing left to do. */
  work(ms: number): boolean {
    const until = performance.now() + ms;
    do {
      if (!this.current) {
        const job = this.queue.shift();
        if (!job) return true;
        this.current = { render: job.run(), keep: job.keep, sr: job.sr };
      }
      const r = this.current.render.next();
      if (r.done) {
        const channels = r.value;
        const buffer = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0]!.length, sampleRate: this.current.sr });
        channels.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i));
        this.current.keep(buffer);
        this.current = undefined;
        this.first--;
      }
    } while (performance.now() < until);
    return false;
  }

  get(key: string): readonly AudioBuffer[] | undefined { return this.sounds.get(key); }

  /** Whether a player has enough notes made to take a tune: two reach over the most of any of them. */
  plays(part: Instrument): boolean { return (this.notes.get(part)?.length ?? 0) >= 2; }

  /** The recorded note nearest to this one. */
  note(part: Instrument, midi: number): Sample | undefined {
    let best: Sample | undefined;
    for (const s of this.notes.get(part) ?? []) if (!best || Math.abs(s.root - midi) < Math.abs(best.root - midi)) best = s;
    return best;
  }

  get done() { return !this.current && this.queue.length === 0; }

  stop() { clearTimeout(this.timer); this.queue.length = 0; this.current = undefined; }
}
