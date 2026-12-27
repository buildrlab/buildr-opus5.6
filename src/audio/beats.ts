/* The filmed moments of the week that ought to be heard: the harbour lamp, the black horse, the sheep at her window, the man in the kiosk, and the first night of all. Sent by src/saga as saga:beat. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents, Surface } from '../core/types';
import type { Mixer, PlaceOptions } from './mixer';
import type { Music } from './music';

/** What a hoof sounds like on it. */
const HOOF: Partial<Record<Surface, string>> = { water: 'hoof-water', sand: 'hoof-sand', shingle: 'hoof-sand', rock: 'hoof-rock', wood: 'hoof-rock' };

export function beatSounds(events: EventBus, desk: () => { mixer: Mixer; music: Music } | undefined, rng: Rng): { off: (() => void)[]; /** Every frame, once the listener has moved. */ update(): void } {
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;
  type At = NonNullable<GameEvents['saga:beat']['position']>;
  /** Where the black horse is, for as long as it is walking to her. */
  let horse: At | undefined;
  /** The line to the barracks, while somebody is on it. */
  let line: { since: number; cut(): void } | undefined;
  /** The two at the wall. */
  let men: GainNode | undefined;
  /** Whether the board that she had hold of has come away. */
  let pulled = false;
  /** The snore that he is in the middle of, and when it began. */
  let asleep: GainNode | undefined, snored = -9;
  /** Where the cell door hangs, and whether she has got the other one open. */
  let hinge: number | undefined, outside = false;
  const hushed = () => {
    const all = asleep;
    asleep = undefined;
    if (!all) return;
    const { ac } = desk()!.mixer, last = ac.createConstantSource();
    all.gain.setTargetAtTime(0, ac.currentTime, 0.04);
    last.onended = () => all.disconnect(); last.start(); last.stop(ac.currentTime + 1);
  };
  /** A beat comes with a cut, and is sent before the ear has moved to the new picture. */
  const due: { beat: GameEvents['saga:beat']; frames: number }[] = [];

  const hear = ({ of, position }: GameEvents['saga:beat']) => {
    const now = desk();
    if (!now) return;
    const { mixer } = now, { ac } = mixer;
    const play = (key: string, gain: number, o: Parameters<Mixer['play']>[2] = {}) => mixer.play(key, gain, o);
    const place = (key: string, gain: number, o: PlaceOptions = {}) => { if (position) mixer.place(key, position, { gain, ...o }); };
    // The county's boards, off her gran's door: the nails give a little, and then all at once. The next thing heard of any of them is the grass.
    if (of === 'creak') { pulled = false; place('nail', 0.5, { reach: 12, rate: vary(0.08), room: 0.06 }); }
    if (of === 'plank' && !pulled) { pulled = true; place('board-off', 0.62, { reach: 14, rate: vary(0.06), room: 0.12 }); }
    else if (of === 'plank') place('board-down', 0.8, { reach: 14, rate: vary(0.1), room: 0.06 });
    if (of === 'hearth') place('turf', 0.6, { reach: 14, room: 0.15 });
    // The sergeant, asleep at his table, and a door that is older than he is. She goes by the sound of him, so a snore is played at the length it was made.
    if (of === 'snore' && position && ac.currentTime - snored > 2) {
      hushed();
      const all = ac.createGain();
      all.connect(mixer.effects);
      mixer.place('snore', position, { gain: 0.6, reach: 9, room: 0.12, to: all });
      asleep = all; snored = ac.currentTime;
    }
    if (of === 'latch' && position) {
      hinge ??= position.x;
      // The way out is another door, and it is latched after her. That is the end of the snoring.
      if (Math.abs(hinge - position.x) < 0.01) place('off-pin', 0.3, { reach: 9, rate: vary(0.08), room: 0.2 });
      else { place('off-pin', 0.36, { reach: 9, rate: 0.8 * vary(0.05), room: 0.2 }); if (outside) hushed(); outside = !outside; }
    }
    if (of === 'squeal') { hushed(); place('hinge-cry', 0.48, { reach: 11, rate: vary(0.05), room: 0.3 }); }
    if (of === 'stirs') place('stirs', 0.55, { reach: 9, delay: 0.55, room: 0.15 });
    if (of === 'wakes') { hinge = undefined; outside = false; }
    // On the county's paper.
    if (of === 'tick') play('pencil', 0.34, { rate: vary(0.05) });
    // In a gale, but in her own two hands.
    if (of === 'strike') play('match', 0.62, { rate: vary(0.05), pan: 0.08 });
    if (of === 'blown') { play('gust', 0.6, { pan: -0.35, rate: 1.1 }); play('flame-off', 0.4, { rate: 1.3 }); }
    if (of === 'lit') { play('flame-on', 0.4, { rate: 0.85 }); play('lantern', 0.42, { delay: 0.55, rate: 0.9 }); }
    // The same light, from where the three of them are.
    if (of === 'offshore') { play('wave', 0.5, { rate: 0.72, room: 0.05 }); play('timber', 0.4, { delay: 0.7, rate: 0.85, pan: 0.25 }); play('slosh', 0.4, { delay: 1.5, rate: 0.75, pan: -0.3 }); play('timber', 0.3, { delay: 3.3, rate: 0.95, pan: -0.2 }); play('slosh', 0.3, { delay: 4.4, rate: 0.85, pan: 0.3 }); }

    if (of === 'horse' && position) {
      horse = position;
      // It has come up out of the water without a splash, and the water is still running off it.
      place('pull', 0.55, { reach: 26, rate: 0.6, room: 0.4 });
      for (let i = 0; i < 7; i++) place('plop', 0.3 * vary(0.3), { reach: 20, rate: 1.1 * vary(0.25), delay: 0.5 + 0.34 * i * vary(0.2), room: 0.4 });
      place('huff', 0.5, { reach: 24, rate: 0.62, delay: 1.5, room: 0.35 });
    }
    if (of === 'hand') { place('huff', 0.5, { reach: 9, rate: 0.66, delay: 0.25, room: 0.1 }); place('huff', 0.44, { reach: 9, rate: 0.6, delay: 2.2, room: 0.1 }); place('nicker', 0.32, { reach: 9, rate: 0.55, delay: 3.6, room: 0.15 }); }
    if (of === 'rear') {
      horse = undefined;
      place('puca', 0.8, { reach: 24, room: 0.7, rate: 1.06 });
      for (const [delay, gain] of [[0.02, 0.5], [0.16, 0.6], [1.3, 0.8], [1.39, 0.7]] as const) place('hoof-water', gain, { reach: 14, rate: 0.72 * vary(0.05), delay, room: 0.2 });
    }

    // The title, before the week begins. The eight houses with somebody in them.
    if (of === 'eight') { play('door', 0.1, { pan: 0.35, delay: 1.1, rate: 1.15, room: 0.4 }); play('bark', 0.07, { pan: 0.55, delay: 3.2, rate: 0.95, room: 0.5 }); play('jackdaw', 0.08, { pan: -0.35, delay: 5, room: 0.5 }); }
    // The far field is a long way from all of them, and the wind has it.
    if (of === 'hill') { play('gust', 0.34, { pan: -0.4, rate: 0.8, delay: 0.1 }); play('sheep', 0.07, { pan: 0.4, delay: 2.4, room: 0.6 }); play('gust', 0.26, { pan: 0.35, rate: 0.7, delay: 3.8 }); }
    // Two men, and the wall between them and anybody hearing. There is nothing in it to make out, and they stop with the picture.
    if (of === 'men') {
      men?.gain.setTargetAtTime(0, ac.currentTime, 0.05);
      men = ac.createGain();
      men.connect(mixer.effects);
      play('two-men', 0.36, { to: men, delay: 0.5, lowpass: 1500, pan: 0.05 });
      play('gust', 0.24, { pan: -0.45, rate: 0.75 }); play('gust', 0.2, { pan: 0.4, rate: 0.9, delay: 4.6 });
    }
    // And then nobody. One more stone comes down off it.
    if (of === 'stick') {
      men?.gain.setTargetAtTime(0, ac.currentTime, 0.02); men = undefined;
      play('gust', 0.3, { pan: 0.3, rate: 0.62, delay: 0.2 }); play('rock', 0.26, { pan: -0.3, rate: 0.7, delay: 2.3, room: 0.1 }); play('rock', 0.12, { pan: -0.25, rate: 0.95, delay: 2.62, room: 0.1 }); play('lantern', 0.14, { pan: 0.2, delay: 3.9 });
      play('gust', 0.24, { pan: -0.4, rate: 0.7, delay: 5 });
    }

    // Forty witnesses, and five of them have come to the window.
    if (of === 'sheep') {
      play('chew', 0.3, { pan: -0.2, delay: 0.3 }); play('chew', 0.22, { pan: 0.3, rate: 1.12, delay: 1.2 });
      play('sheep', 0.17, { pan: -0.15, rate: 0.9, delay: 1.5, room: 0.08 });
      // Somebody at the back thinks so too. Then they remember where they are.
      play('sheep', 0.09, { pan: 0.35, rate: 0.8, delay: 4.7, room: 0.1 }); play('lamb', 0.07, { pan: 0.15, delay: 5.1, room: 0.1 });
      play('cough', 0.14, { pan: -0.25, rate: 1.45, delay: 6.6, room: 0.08 });
      play('chew', 0.2, { pan: -0.2, delay: 7.6, rate: 0.94 });
    }

    if (of === 'call') {
      line?.cut();
      const all = ac.createGain(), from = ac.currentTime;
      all.connect(mixer.effects);
      // The wire outside in the wind, his voice with a pane of glass and his own back in the way of it, and the receiver.
      play('wire', 0.09, { to: all }); play('mutter', 0.17, { to: all, delay: 0.7, lowpass: 620 }); play('receiver', 0.36, { to: all, delay: 5.55, lowpass: 2600 });
      line = { since: from, cut() { all.gain.setTargetAtTime(0, ac.currentTime, 0.12); const last = ac.createConstantSource(); last.onended = () => all.disconnect(); last.start(); last.stop(ac.currentTime + 1.5); } };
    }

    // Somebody's engine, out past where she can see. The second time, it is shut off before it is far enough away.
    if (of === 'engine' || of === 'engine-stops') {
      const putt = mixer.pick('putt');
      if (putt) {
        const src = ac.createBufferSource(), out = ac.createGain(), far = ac.createBiquadFilter(), side = ac.createStereoPanner(), t = ac.currentTime, stops = of === 'engine-stops', long = stops ? 8.2 : 13;
        src.buffer = putt; src.loop = true; far.type = 'lowpass'; far.frequency.value = 1300; side.pan.setValueAtTime(-0.5, t); side.pan.linearRampToValueAtTime(0.35, t + long);
        out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(0.68, t + 1.8);
        if (stops) {
          out.gain.linearRampToValueAtTime(0.42, t + long - 0.7);
          src.playbackRate.setValueAtTime(1, t + long - 0.7); src.playbackRate.linearRampToValueAtTime(0.4, t + long); out.gain.linearRampToValueAtTime(0, t + long);
        } else { out.gain.setValueAtTime(0.68, t + 7); out.gain.linearRampToValueAtTime(0, t + long); }
        src.connect(far).connect(side).connect(out).connect(mixer.effects);
        src.onended = () => out.disconnect(); src.start(t); src.stop(t + long + 0.1);
      }
    }
    // The bird in his field, while she reads what he wrote. Then somebody is walking.
    if (of === 'bird-stops') {
      for (let k = 0; k < 3; k++) play('corncrake', 0.32, { delay: 0.3 + 2.46 * k, pan: -0.4, room: 0.3, lowpass: 5200 });
      for (let k = 0; k < 4; k++) play('long-grass', 0.11 * vary(0.15), { delay: 7.5 + 0.62 * k, pan: -0.4 + 0.04 * k, room: 0.2, rate: 0.85 * vary(0.06) });
    }

    // One wave, a good while, and another. And something a long way behind her that is not asleep yet.
    if (of === 'dark') { play('wave', 0.2, { rate: 0.75, pan: -0.3, delay: 0.4, room: 0.3 }); play('curlew', 0.1, { delay: 3, pan: 0.6, room: 0.9, rate: 0.96, lowpass: 2600 }); play('wave', 0.15, { rate: 0.7, pan: 0.35, delay: 5.4, room: 0.3 }); }
  };

  return {
    off: [
      events.on('saga:beat', (beat) => { desk()?.music.onBeat(beat.of); due.push({ beat, frames: beat.of === 'call' || beat.of === 'snore' ? 0 : 2 }); }),
      // Any horse on the hill has feet. This one is all there is to hear.
      events.on('pony:step', ({ position, surface }) => {
        if (horse && Math.hypot(position.x - horse.x, position.z - horse.z) < 3) desk()?.mixer.place(HOOF[surface] ?? 'hoof-grass', position, { gain: 0.55 * vary(0.12), reach: 14, rate: 0.78 * vary(0.05), room: 0.25 });
      }),
      // The next thing said is said in the field again.
      events.on('folk:say', () => { const now = desk()?.mixer.ac.currentTime ?? 0; if (line && now - line.since > 0.5) { line.cut(); line = undefined; } }),
    ],
    update() { for (let i = 0; i < due.length;) if (--due[i]!.frames <= 0) hear(due.splice(i, 1)[0]!.beat); else i++; },
  };
}
