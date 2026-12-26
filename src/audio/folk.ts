/* Whoever has come to live on the island, saying what is on their mind. One of them talks at a time. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents } from '../core/types';
import type { Mixer } from './mixer';
import type { Render } from './dsp';
import { VOICES, speak } from './speech';
import { INTAKE, sing } from './throat';

const RATE = 24000;
/** Milliseconds a frame spent finding out what they sound like. A long line takes about ten frames. */
const WORK = 3.5;

type Said = GameEvents['folk:say'];
type Guard = 'garda1' | 'garda2' | 'garda3';

export class Folk {
  private making: { said: Said; render: Render; low: boolean } | undefined;
  private talking: { src: AudioBufferSourceNode; level: GainNode; pan: StereoPannerNode; dull: BiquadFilterNode; room: GainNode; at: Said['position']; low: boolean } | undefined;
  readonly off: (() => void)[];

  constructor(events: EventBus, private desk: () => { mixer: Mixer } | undefined, private rng: Rng) {
    this.off = [
      events.on('folk:say', (said) => this.say(said)),
      // What they say to each other never talks over what is said to her.
      events.on('folk:murmur', (said) => { if (!this.making && !this.talking) this.say(said, true); }),
    ];
  }

  private say(said: Said, low = false) {
    const mixer = this.desk()?.mixer, voice = VOICES[said.who];
    this.hush();
    if (!mixer || !voice || mixer.distance(said.position) > (low ? 32 : 60)) return;
    const line = speak(said.text, voice, this.rng, 1.1 + said.text.length * 0.052);
    if (line.length) this.making = { said, low, render: sing(voice, line, RATE, this.rng) };
  }

  private shouts = 0;
  /** A guard who has seen her. No two of them shout alike. */
  shout(position: Said['position'], words?: string) {
    const mixer = this.desk()?.mixer;
    if (!mixer || this.making) return;
    const n = this.shouts++, voice = VOICES[(['garda1', 'garda2', 'garda3'] as const)[n % 3]!];
    this.hush();
    const text = words ?? ['Hey! You there!', 'Stop! Stop there!', 'There she is!', 'Over here! Over here!'][n % 4]!;
    this.making = { said: { who: 'sergeant', text, position }, low: false, render: sing(voice, speak(text, voice, this.rng, 1.5), RATE, this.rng) };
  }

  private next: { text: string; position: Said['position']; at: number; who: 'somebody' | Guard }[] = [];
  /** Somebody with no name, talking to the dark. He takes his time over it, a line after a line. */
  dark(lines: readonly { text: string; hold?: number }[], position: Said['position']) {
    const now = this.desk()?.mixer.ac.currentTime;
    if (now === undefined) return;
    let at = now;
    this.next = lines.map(({ text, hold }) => { const one = { text, position, at, who: 'somebody' as const }; at += hold ?? 3; return one; });
  }

  /** One guard to another, or to nobody. He does not know that she can hear him. */
  guard(who: Guard, lines: readonly { text: string; hold: number }[], position: Said['position']) {
    let at = this.desk()?.mixer.ac.currentTime;
    if (at === undefined) return;
    this.next = lines.map(({ text, hold }) => { const one = { text, position, at: at!, who }; at! += hold; return one; });
  }

  /** Somebody else has started, or she has walked off. */
  hush() {
    this.making = undefined;
    const { talking } = this, ac = this.desk()?.mixer.ac;
    if (talking && ac) { talking.level.gain.setTargetAtTime(0, ac.currentTime, 0.05); talking.src.stop(ac.currentTime + 0.3); }
    this.talking = undefined;
  }

  /** Every frame. */
  update() {
    const mixer = this.desk()?.mixer;
    if (!mixer) return;
    if (this.next[0] && mixer.ac.currentTime >= this.next[0].at) {
      const { text, position, who } = this.next.shift()!, voice = VOICES[who];
      this.hush();
      this.making = { said: { who: 'condy', text, position }, low: false, render: sing(voice, speak(text, voice, this.rng, 1.1 + text.length * 0.052), RATE, this.rng) };
    }
    if (this.making) {
      const until = mixer.ac instanceof OfflineAudioContext ? Infinity : performance.now() + WORK;
      do {
        const r = this.making.render.next();
        if (r.done) { this.speak(mixer, this.making.said, r.value[0]!, this.making.low); this.making = undefined; break; }
      } while (performance.now() < until);
    }
    if (this.talking) this.follow(mixer, 0.08);
    mixer.giveWay(!!this.talking && !this.talking.low && mixer.distance(this.talking.at) < 12);
  }

  private speak(mixer: Mixer, said: Said, x: Float32Array, low: boolean) {
    const { ac } = mixer;
    // As loud as each other, whatever size they are.
    let sum = 0;
    for (const v of x) sum += v * v;
    const even = 0.16 / Math.sqrt(sum / x.length || 1);
    for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i]! * even);
    const buffer = new AudioBuffer({ numberOfChannels: 1, length: x.length, sampleRate: RATE });
    buffer.copyToChannel(x as Float32Array<ArrayBuffer>, 0);
    const src = ac.createBufferSource(), level = ac.createGain(), pan = ac.createStereoPanner(), dull = ac.createBiquadFilter(), room = ac.createGain();
    src.buffer = buffer;
    dull.type = 'lowpass'; dull.Q.value = 0.5;
    // Where consonants live, and where a phone still has something to say.
    const near = ac.createBiquadFilter();
    near.type = 'peaking'; near.frequency.value = 1900; near.Q.value = 0.7; near.gain.value = 4.5;
    src.connect(near).connect(dull).connect(level).connect(pan);
    pan.connect(mixer.under(said.position) ? mixer.effects : mixer.open);
    pan.connect(room).connect(mixer.room);
    const talking = this.talking = { src, level, pan, dull, room, at: said.position, low };
    this.follow(mixer, 0);
    src.onended = () => { pan.disconnect(); if (this.talking === talking) this.talking = undefined; };
    // The breath before it is silent, and has been spent already.
    src.start(ac.currentTime + 0.005, INTAKE * 0.4);
  }

  private follow(mixer: Mixer, ease: number) {
    const { level, pan, dull, room, at, low } = this.talking!, t = mixer.ac.currentTime;
    const d = mixer.distance(at);
    const set = (p: AudioParam, v: number) => { if (ease) p.setTargetAtTime(v, t, ease); else p.value = v; };
    set(level.gain, (low ? 0.4 : 0.8) * (9 / (9 + d)) ** 1.25);
    set(pan.pan, mixer.side(at.x - mixer.at.x, at.z - mixer.at.z) * 0.7);
    set(dull.frequency, 1200 + 9000 * Math.exp(-d / 40));
    set(room.gain, 0.12 + Math.min(0.5, d / 60));
  }
}
