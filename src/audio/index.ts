import * as THREE from 'three';
import type { Audio, Ctx, GameEvents, GameState, Surface } from '../core/types';
import { story } from '../story';
import { Ambience } from './ambience';
import { Bank } from './bank';
import { Body } from './body';
import { offerDesk } from './guest';
import { Mixer } from './mixer';
import { Music } from './music';
import { Nearby } from './nearby';
import { Setting } from './setting';
import { darkSounds } from './dark';
import { Currach } from './boat';
import { calloutSounds } from './callout';
import { perilSounds } from './perils';
import { caseSounds } from './case';
import { Folk } from './folk';
import { Homely } from './homely';
import { stalkSounds } from './stalk';
import { standSounds } from './stand';
import { gatheredSounds } from './gathered';
import { taleSounds } from './tale';
import { beatSounds } from './beats';
import { turnSounds } from './turns';
import { bicycleSounds } from './bicycle';
import { loomSounds } from './loom';
import { gameSounds } from './games';
import { pitchSounds } from './pitch';
import { Places } from './places';
import { Saddle } from './pony';
import { Room } from './room';
import { Swans } from './swans';
import { wrenSounds } from './wren';
import { whistleNotes } from './score';

type P = GameEvents['player:step']['position'];

/** What the wildlife calls itself, and how it sounds. */

const CALLS: Record<string, { key: string; gain: number; reach: number; room?: number; rate?: number }> = {
  gull: { key: 'gull', gain: 0.42, reach: 22, room: 0.5 },
  seal: { key: 'seal', gain: 0.6, reach: 20, room: 0.5 },
  wader: { key: 'wader', gain: 0.27, reach: 18 },
  oystercatcher: { key: 'wader', gain: 0.27, reach: 18 },
  sandpiper: { key: 'wader', gain: 0.24, reach: 16 },
  curlew: { key: 'curlew', gain: 0.45, reach: 24, room: 0.7 },
  sheep: { key: 'sheep', gain: 0.5, reach: 16 },
  lamb: { key: 'lamb', gain: 0.42, reach: 16 },
  lark: { key: 'lark', gain: 0.22, reach: 26 },
  puffin: { key: 'puffin', gain: 0.5, reach: 11 },
  gannet: { key: 'gannet', gain: 0.42, reach: 22 },
  raven: { key: 'raven', gain: 0.4, reach: 24, room: 0.6 },
  corncrake: { key: 'corncrake', gain: 0.25, reach: 18 },
  dolphin: { key: 'dolphin', gain: 0.4, reach: 24 },
  whale: { key: 'whale', gain: 0.3, reach: 90, room: 0.6 },
  wings: { key: 'wings', gain: 0.4, reach: 9 },
  hare: { key: 'paw', gain: 0.4, reach: 6 },
  stag: { key: 'stag', gain: 0.75, reach: 48, room: 0.8 },
  deer: { key: 'deer', gain: 0.5, reach: 24, room: 0.5 },
  goat: { key: 'goat', gain: 0.45, reach: 17, room: 0.4 },
  clash: { key: 'clash', gain: 0.6, reach: 30, room: 0.8 },
  fox: { key: 'fox', gain: 0.4, reach: 30, room: 0.6 },
  pony: { key: 'whinny', gain: 0.45, reach: 28, room: 0.6 },
  snort: { key: 'snort', gain: 0.32, reach: 7 },
  hooves: { key: 'hooves', gain: 0.5, reach: 13, room: 0.1 },
  eagle: { key: 'eagle', gain: 0.34, reach: 34, room: 0.7 },
  owl: { key: 'owl', gain: 0.34, reach: 26, room: 0.6 },
  swan: { key: 'swan', gain: 0.34, reach: 36, room: 0.7 },
  // One sharp whistle to whoever is following it, and a thread of chat over the road.
  otter: { key: 'whine', gain: 0.2, reach: 16, rate: 2.3 },
  swallow: { key: 'finch', gain: 0.12, reach: 14, rate: 1.35 },
};


const STILL = new THREE.Vector3();

/** What is coming out of the speakers at `when`, on the audio clock. Sound leaves later than it is asked for, by far more on some headphones. */
function heard(ac: BaseAudioContext, when: number): number {
  const since = (when - performance.now()) / 1000;
  if (!(ac instanceof AudioContext)) return ac.currentTime + since;
  const stamp = ac.getOutputTimestamp?.();
  if (stamp?.contextTime && stamp.performanceTime) {
    const t = stamp.contextTime + (when - stamp.performanceTime) / 1000;
    // Some browsers report nonsense just after waking up.
    if (Math.abs(t - ac.currentTime) < 0.6) return t;
  }
  return ac.currentTime + since - (ac.outputLatency || ac.baseLatency || 0);
}

/** Makes no sound until start(). `offline` renders the same thing to a buffer, for checking. */
export function create(ctx: Ctx, offline?: OfflineAudioContext): Audio & { ready(): boolean; solo(part?: string): void; /** For tests. */ internals(): { music: Music; mixer: Mixer } | undefined } {
  const rng = ctx.rng('audio');
  const tune = story.tune(ctx.rng('tune'));
  const { events, world } = ctx;
  const bank = new Bank(rng, tune, ctx.quality === 'low');
  let desk: { ac: BaseAudioContext; mixer: Mixer; music: Music; ambience: Ambience; nearby: Nearby; setting: Setting; saddle: Saddle; currach: Currach; room: Room; places: Places; body: Body } | undefined;
  let last: GameState | undefined;
  let ducked = 0;
  let volume: [number, number, number] = [1, 1, 1];
  let slow = 0;
  let hush = 0;
  let kindling = false;
  /** The sun is on the back wall of the tomb. */
  let dawned = false;

  if (!offline) bank.begin();

  const play = (key: string, gain: number, o?: Parameters<Mixer['play']>[2]) => desk?.mixer.play(key, gain, o);
  const place = (key: string, at: P, gain: number, reach = 10, room = 0.25, rate = 1, delay = 0) =>
    desk?.mixer.place(key, at, { gain, reach, room, rate, delay });
  const vary = (by: number) => 1 + (rng() * 2 - 1) * by;

  const step = (under: Surface, speed: number, weight = 1) => {
    if (!desk) return;
    desk.body.step(under, speed, weight, last, !!last && desk.nearby.onSeabed(last));
    if (last?.inside) desk.room.step(Math.min(1.25, 0.5 + speed * 0.1) * weight);
  };

  /** There is something she ought to be listening to. */
  const attending = ({ music, setting }: NonNullable<typeof desk>) => music.staged || music.inPeril || music.busy || music.seated || setting.telling;

  const stand = standSounds(events, () => desk, ctx.rng('stand'));
  const gathered = gatheredSounds(events, () => desk, ctx.rng('gathered'), world);
  const pitch = pitchSounds(events, () => desk, ctx.rng('crowd'), () => stand.burst());
  const games = gameSounds(events, () => desk, ctx.rng('games'));
  const bicycle = bicycleSounds(events, () => desk, ctx.rng('bicycle'));
  const loom = loomSounds(events, () => desk, ctx.rng('loom sound'));
  const callout = calloutSounds(events, () => desk, ctx.rng('callout sound'));
  const perils = perilSounds(events, () => desk, ctx.rng('peril sound'), (lines, at) => folk.dark(lines, at));
  const wren = wrenSounds(events, () => desk, ctx.rng('wren sound'));
  const swans = new Swans(events, () => desk, ctx.rng('swans'), world, whistleNotes(tune).map((n) => n - 12));
  let splashed = -9;
  const beats = beatSounds(events, () => desk, ctx.rng('beat sound'));
  const tale = taleSounds(events, () => desk, ctx.rng('tale sound'));
  const homely = new Homely(events, () => desk, ctx.rng('homely'), world);
  const folk = new Folk(events, () => desk, ctx.rng('folk'));
  const turns = turnSounds(events, () => desk, folk, ctx.rng('turn sound'));
  const stalk = stalkSounds(events, () => desk, ctx.rng('stalk sound'));
  const dark = darkSounds(events, () => desk, ctx.rng('dark sound'));
  const murder = caseSounds(events, () => desk, folk, ctx.rng('case sound'));
  const off = [
    ...pitch.off, ...stand.off, ...gathered.off, ...homely.off,
    ...games.off, ...bicycle.off, ...loom, ...callout.off, ...perils.off, ...wren.off, ...tale.off, ...beats.off, ...turns.off, ...stalk.off, ...folk.off, ...murder.off, ...swans.off, ...dark.off,
    events.on('saga:shot', ({ of }) => {
      desk?.music.onShot(of);
      // The sea at the foot of the cliffs: it goes into them somewhere you can't see, and then it comes down.
      if (of === 'slieveleague') for (const [at, gain, pan] of [[0.5, 0.42, -0.35], [3.1, 0.5, 0.3], [5.9, 0.4, -0.2]] as const) {
        play('thunder-far', gain * 0.3, { delay: at, rate: 1.5, pan, room: 0.3, lowpass: 240 });
        play('breaker', gain, { delay: at + 0.25, rate: 0.72 * vary(0.05), pan, room: 0.35, lowpass: 5200 });
      }
      if (of === 'glengesh') play('wave', 0.2, { delay: 5.4, rate: 0.8, room: 0.2, lowpass: 2400 });
      if (of === 'maghera') for (const [at, pan] of [[0.6, 0.3], [4.4, -0.25]] as const) play('wave', 0.34, { delay: at, rate: 0.82 * vary(0.05), pan, room: 0.3 });
    }),
    events.on('place:named', () => desk?.music.onPlace()),
    events.on('pub:in', () => desk?.room.door(false)),
    events.on('pub:out', () => desk?.room.door(true)),
    events.on('session:start', (e) => desk?.music.onSession(e.position, e.players)),
    events.on('boat:launch', () => { desk?.currach.launch(); desk?.music.onLaunch(); }),
    events.on('boat:stroke', (e) => { desk?.currach.stroke(e.effort); desk?.music.onStroke(); }),
    events.on('boat:land', () => { desk?.currach.land(); desk?.music.onLand(); }),
    events.on('row:catch', ({ quality }) => {
      if (!desk) return;
      desk.currach.bite(quality);
      desk.music.onRace(true);
      // Only a clean one rings.
      if (quality < 1) return;
      const at = desk.ac.currentTime + 0.02;
      [81, 86].forEach((midi, i) => desk!.music.ring({ at: 0, part: 'glass', midi, length: 1.3, force: 0.55 }, at + 0.05 * i));
    }),
    events.on('row:crab', () => { desk?.currach.crab(); desk?.music.onRace(true); }),
    // The pier is a little way off, and everybody on it is leaning out.
    events.on('row:finish', ({ won }) => {
      play('applause', won ? 0.38 : 0.24, { room: 0.4, rate: vary(0.04), pan: 0.2 });
      if (won) play('applause', 0.26, { room: 0.4, delay: 0.8, rate: 0.93, pan: -0.35 });
      for (let i = 0; i < (won ? 5 : 2); i++) play('whoop', (won ? 0.2 : 0.12) * vary(0.2), { delay: 0.1 + 0.4 * i * vary(0.3), pan: (rng() - 0.5) * 1.4, room: 0.5, rate: vary(0.12) });
      desk?.music.onRace(false);
      if (won) desk?.music.onScore('goal');
    }),
    events.on('find:up', () => desk?.music.onFind()),
    events.on('pattern:board', ({ done, total }) => desk?.music.onBoard(done, total)),
    events.on('boat:pot', (e) => { desk?.currach.pot(e.position, e.found); if (e.found) desk?.music.onPage(1.2); }),
    events.on('session:stop', () => desk?.music.offSession()),
    events.on('photo:taken', (e) => { play('shutter', 0.3, { rate: vary(0.03), room: 0.06 }); if (e.first) desk?.music.onPage(); }),
    events.on('place:used', ({ kind, position: at }) => {
      if (kind === 'well') { place('cloth', at, 0.2, 8, 0.1, 1.4); [0.7, 1.5, 2.9].forEach((t, i) => place('drip', at, 0.5 - 0.1 * i, 8, 1.6, 0.8 + 0.12 * i, t * vary(0.1))); place('pool', at, 0.12, 8, 1.4, 1, 1.52); }
      else if (kind === 'ogham') place('fingers', at, 0.3, 8, 0.12);
      else if (kind === 'pub') place('knock', at, 0.6, 10, 0.3, vary(0.03));
      else if (kind === 'sit') { place('timber', at, 0.16, 8, 0.05, 1.5); place('cloth', at, 0.18, 8, 0.05, 0.9, 0.1); }
      else if (kind === 'castle') { step('rock', 2); place('rock', at, 0.3, 14, 1.8, 0.85, 0.35); place('rock', at, 0.18, 14, 2, 0.8, 0.8); }
      else { place('timber', at, 0.34, 9, 0.12, 1.25); place('timber', at, 0.24, 9, 0.12, 1.45 * vary(0.08), 0.9); place('water', at, 0.3, 9, 0.15, 0.7, 0.35); }
    }),
    events.on('player:step', (e) => step(e.surface, e.speed, last?.player.gesture === 'creep' ? 0.16 : 1)),
    events.on('player:stroke', ({ speed }) => { if (last && !last.cinematic) desk?.body.stroke(speed); }),
    events.on('player:jump', () => play('cloth', 0.14, { rate: 1.25 * vary(0.1) })),
    events.on('player:land', (e) => { if (last?.player.riding) { desk?.saddle.land(e.surface, e.speed); return; } step(e.surface, e.speed, 1.2); play('land', Math.min(0.5, 0.1 + 0.035 * e.speed), { rate: vary(0.08) }); }),
    events.on('pony:mount', () => desk?.saddle.mount()),
    events.on('pony:dismount', () => desk?.saddle.dismount()),
    events.on('pony:jump', () => desk?.saddle.jump()),
    events.on('pony:step', (e) => {
      const me = last?.player;
      if (me?.riding && Math.hypot(e.position.x - me.position.x, e.position.z - me.position.z) < 2.2) desk?.saddle.step(e.surface, e.speed);
      else desk?.saddle.other(e.position, e.surface, e.speed);
    }),
    // It goes out over the field, and a little of it comes back.
    events.on('trial:whistle', ({ command }) => {
      play(`order-${command}`, 0.13, { rate: vary(0.012), room: 0.35 });
      play(`order-${command}`, 0.018, { delay: 0.46, room: 0.9, lowpass: 2600, pan: 0.4 });
    }),
    events.on('race:finish', ({ position, won }) => {
      play('applause', won ? 0.4 : 0.26, { room: 0.35, rate: vary(0.04) });
      if (won) play('applause', 0.28, { room: 0.35, delay: 0.7, rate: 0.93, pan: -0.4 });
      for (let i = 0; i < (won ? 4 : 1); i++) play('whoop', (won ? 0.2 : 0.13) * vary(0.2), { delay: 0.1 + 0.45 * i * vary(0.3), pan: (rng() - 0.5) * 1.4, room: 0.45, rate: vary(0.12) });
      place('gull', position, 0.24, 30, 0.5, vary(0.05), 0.5);
      if (won) desk?.music.onScore('goal');
    }),
    events.on('player:glide', (e) => {
      const p = last?.player.position;
      if (p) desk?.music.onGlide(e.on, p.y - Math.max(last!.tide, world?.heightAt(p.x, p.z) ?? 0));
      play(e.on ? 'cloth' : 'wings', e.on ? 0.36 : 0.2, { rate: e.on ? 0.8 : 1, room: 0.2 });
    }),
    // Canvas filling, then the wing beating as it climbs.
    events.on('player:loft', () => {
      play('cloth', 0.42, { rate: 0.55, room: 0.35 });
      play('wings', 0.2, { rate: 0.7, delay: 0.35, room: 0.35 });
      play('wings', 0.14, { rate: 0.85, delay: 1.1, room: 0.4 });
    }),
    events.on('player:splash', (e) => {
      // Anything that lands in the sea this far off is a whale.
      if (desk && desk.mixer.distance(e.position) > 40) { if (!desk.music.inPeril && !desk.music.staged) place('whale-fall', e.position, 0.6, 110, 0.8, vary(0.08)); }
      // A big sea comes in over the side in several places, and it is still one sea.
      else if (desk && desk.mixer.ac.currentTime - splashed > 0.06) { splashed = desk.mixer.ac.currentTime; play('splash', 0.5, { room: 0.15 }); }
    }),
    events.on('player:whistle', () => {
      if (!desk) return;
      const at = 0.015;
      play('whistle', desk.music.waiting ? 0.19 : last?.inside ? 0.085 : 0.14, { delay: at, room: desk.music.waiting ? 0.9 : 0.45 });
      desk.music.onWhistle(desk.ac.currentTime + at);
    }),
    events.on('whistle:back', ({ all }) => {
      desk?.music.onAnswered(all);
      if (!all) return play('whistle-back', 0.13, { delay: 1.9, room: 0.8, pan: 0.35, lowpass: 3800 });
      // From the end of the pier, a long way back over the water: seven of them nearly together. And then the eighth, who had to go back for a note.
      [0, 0.06, 0.13, 0.17, 0.26, 0.3, 0.41].forEach((late, i) => play('far-whistle', 0.05, { rate: 0.985 + 0.0055 * ((i * 3) % 7), delay: 0.9 + late, room: 0.9, pan: -0.3 + 0.1 * i, lowpass: 2900 }));
      play('whistle-back', 0.05, { delay: 1.35, room: 0.9, pan: 0.12, lowpass: 2900 });
    }),
    events.on('flame:lit', () => play('flame-on', 0.34, { rate: vary(0.06), room: 0.1 })),
    events.on('flame:out', () => play('flame-off', 0.42, { rate: vary(0.05), room: 0.1 })),
    events.on('brazier:lit', (e) => { place('brazier', e.position, 0.6, 14, 0.4); desk?.ambience.braziers(e.index); if (!desk) waitingBraziers.push(e.index); }),
    events.on('light:lit', (e) => { play('lamp', 0.75, { room: 0.6 }); desk?.music.onLit(e.index); }),
    events.on('ending:round', () => desk?.music.onLastRound()),
    events.on('beam:caught', () => { play('beam', 0.3, { room: 0.6 }); desk?.music.onCaught(); }),
    events.on('shard:found', () => play('shard', 0.24, { room: 0.6, delay: 0.1 })),
    events.on('story:found', () => play('page', 0.3, { room: 0.08 })),
    events.on('tide:turned', () => { play('tide', 0.4, { room: 0.35 }); desk?.music.onTide(); }),
    events.on('ui:click', () => play('click', 0.12)),
    events.on('dog:bark', (e) => {
      if (e.kind === 'whine') place('whine', e.position, 0.32, 9, 0.2, vary(0.08));
      else if (e.kind === 'howl') place('howl', e.position, desk?.music.busy ? 0.6 : 0.34, 30, 0.9, vary(0.02));
      else place(e.kind === 'happy' ? 'yip' : 'bark', e.position, e.kind === 'happy' ? 0.3 : 0.52, 16, 0.4, vary(0.05));
    }),
    events.on('dog:dig', (e) => place('dig', e.position, 0.5, 8, 0.1, vary(0.06))),
    events.on('dog:pickup', (e) => { place('pat', e.position, 0.2, 7, 0.05, 1.7); place('huff', e.position, 0.16, 7, 0.05, 1.7, 0.12); }),
    events.on('dog:drop', (e) => { place('paw', e.position, 0.3, 7, 0.05, 0.7); place('pant', e.position, 0.2, 5, 0.05, vary(0.05), 0.3); }),
    events.on('dog:arrived', (e) => place('pant', e.position, 0.2, 5, 0.05)),
    events.on('dog:petted', (e) => { place('pat', e.position, 0.42, 6, 0.05); place('pant', e.position, 0.26, 5, 0.05, vary(0.05), 0.5); }),
    events.on('weather:lightning', (e) => {
      if (!desk) return;
      const d = desk.mixer.distance(e.position);
      const near = d < 900 && e.strength > 0.45;
      desk.mixer.play(near ? 'thunder-near' : 'thunder-far', (near ? 0.85 : 0.6) * (0.4 + 0.6 * e.strength) * Math.min(1, 700 / (d + 300)) * (desk.music.waiting ? 0.2 : last?.inside ? 1.1 : 1), {
        delay: Math.min(7, d / 343), rate: vary(0.12), room: 0.3, lowpass: 500 + 9000 * Math.exp(-d / 600),
        pan: 0.6 * desk.mixer.side(e.position.x - ctx.camera.position.x, e.position.z - ctx.camera.position.z), to: desk.mixer.weather,
      });
    }),
    events.on('wildlife:call', (e) => {
      const c = CALLS[e.kind.toLowerCase()];
      // Nobody sings while she is in danger. And there are several whales, so between them they get one song a minute or so.
      if (desk?.music.staged || desk?.music.inPeril || desk?.music.busy || desk?.music.seated || desk?.setting.telling) return;
      if (e.kind === 'whale') { const now = desk?.ac.currentTime ?? 0; if (now < nextWhale) return; nextWhale = now + 45 + 40 * rng(); }
      // Whatever is being said to her comes first. They are only further off for as long as it lasts.
      if (c) place(c.key, e.position, c.gain * (folk.addressing ? 0.4 : 1), c.reach, c.room ?? 0.35, (c.rate ?? 1) * vary(0.07));
      // Going over, you hear the wings before you hear the bird.
      if (e.kind === 'swan' && world && e.position.y > world.heightAt(e.position.x, e.position.z) + 5) for (let i = 0; i < 3; i++) place('wings', e.position, 0.3, 22, 0.3, 0.62 * vary(0.05), 0.3 + 0.62 * i);
    }),
  ];
  let nextWhale = 0;
  const waitingBraziers: number[] = [];

  /** The state as the camera has it, where a scene is looking on from a long way off: the ears go with the eyes. */
  let ears: GameState | undefined;
  const from = (state: GameState): GameState => {
    const { position: eye } = ctx.camera, p = state.player.position;
    if (!state.cinematic || state.title || state.inside || Math.hypot(eye.x - p.x, eye.y - p.y, eye.z - p.z) < 20) return state;
    ears ??= Object.assign(Object.create(state) as GameState, { player: Object.create(state.player) as GameState['player'], shelter: 0 });
    // Nobody is there: no hood for the rain to land on, no lantern, no air going past.
    Object.assign(ears.player, { position: eye, velocity: STILL, flame: 0, mode: 'swim' });
    return ears;
  };

  const onHide = () => {
    const ac = desk?.ac;
    if (!(ac instanceof AudioContext)) return;
    if (document.hidden) void ac.suspend(); else void ac.resume();
  };

  const open = (ac: BaseAudioContext) => {
    const mixer = new Mixer(ac, bank, rng, ctx.quality !== 'low');
    desk = {
      ac, mixer,
      music: new Music(mixer, bank, ctx.rng('music'), events, tune, world?.sites, world),
      ambience: new Ambience(mixer, bank, rng, world),
      nearby: new Nearby(mixer, rng, world),
      setting: new Setting(mixer, ctx.rng('setting'), world),
      saddle: new Saddle(mixer, ctx.rng('saddle')),
      currach: new Currach(mixer, ctx.rng('currach')),
      places: new Places(mixer, ctx.rng('places'), world),
      body: new Body(mixer, ctx.rng('body'), world),
      room: new Room(mixer, ctx.rng('room'), () => world?.object?.userData.pubRoom),
    };
    mixer.volume(...volume);
    mixer.duck.gain.value = 1 - ducked;
    const { music } = desk;
    offerDesk(events, {
      ready: () => !!bank.get('bodhran3') && !!bank.note('pipes', 74),
      play: (kind, where) => music.guestSet(kind, where === 'door'),
      clock: (when = performance.now()) => music.guestBeat(heard(ac, when)),
      hit(stick, force) { music.strike({ at: 0, part: 'bodhran', midi: stick, length: 1, force }, ac.currentTime, 1); },
      get drive() { return music.guestDrive; },
      set drive(v) { music.guestDrive = v; },
      get players() { return music.guestPlayers; },
      seat(at) { music.guestSeat = at; },
      whoop(size) { play('whoop', (0.1 + 0.12 * size) * vary(0.2), { pan: (rng() - 0.5) * 1.2, room: 0.4, rate: vary(0.08), delay: 0.12 * rng() }); },
      applaud(size) { play('applause', 0.34 * size, { room: 0.25 }); },
      stop() { music.guestStop(); },
    });
    waitingBraziers.forEach((i) => desk!.ambience.braziers(i));
    ctx.camera.updateMatrixWorld();
    mixer.listen(ctx.camera);
  };

  if (offline) { while (!bank.work(1000)); open(offline); }

  return {
    ready: () => bank.done,
    internals: () => desk,

    /** For the demo desk: hear one player alone. */
    solo(part) { desk?.music.solo(part); },

    async start(begun) {
      if (!desk) {
        open(begun ?? new AudioContext({ latencyHint: 'interactive' }));
        document.addEventListener('visibilitychange', onHide);
      }
      if (desk!.ac instanceof AudioContext) await desk!.ac.resume();
    },

    setVolume(master, music, effects) { volume = [master, music, effects]; desk?.mixer.volume(master, music, effects); },

    idle: () => !desk || !(last?.cinematic || folk.addressing || attending(desk)),

    stream: () => desk?.mixer.stream() ?? null,

    playChime(index, position) { place(`stone${index}`, position, 0.85, 16, 0.7); },

    setDuck(amount) {
      ducked = Math.min(1, Math.max(0, amount));
      desk?.mixer.duck.gain.setTargetAtTime(1 - ducked, desk.ac.currentTime, 0.15);
    },

    update(dt, state) {
      last = state;
      if (!desk) return;
      const { mixer, music, ambience, nearby, setting, saddle, currach, room, places, body, ac } = desk;
      mixer.listen(ctx.camera);
      mixer.inside(!!state.inside || !!state.lockup);
      music.update(state);
      saddle.update(state, dt);
      games.update(state);
      bicycle.update();
      callout.update(state);
      perils.update();
      tale.update();
      beats.update();
      turns.update(state);
      stalk.update(state);
      folk.update(state.cinematic || attending(desk), !!state.player.boat);
      murder.update(state);
      dark.update(state);
      swans.update(state);
      currach.update(state);
      const sunlit = (world?.object?.userData.tomb as { sunlit?: number } | undefined)?.sunlit ?? 0;
      if (sunlit > 0.04 && !dawned) { dawned = true; if (state.cinematic) music.onSunrise(); } else if (sunlit < 0.01) dawned = false;
      slow += dt;
      if (slow >= 0.1) {
        hush += ((music.waiting ? 1 : music.lull) - hush) * Math.min(1, slow * 1.4);
        slow = 0;
        mixer.tryRoom();
        music.balance(state, ac.currentTime);
        const here = from(state);
        ambience.still = attending(desk);
        ambience.update(here, hush, places.update(here));
        // It is only a storm that has to be asked.
        mixer.carve(Math.min(1, 0.25 + 1.4 * state.storm) * (mixer.spokenTo ? 10 : music.playing ? 12 : 0));
        if (!state.inside) nearby.update(here, hush);
        setting.update(state, state.cinematic || mixer.spokenTo);
        room.update(state);
        pitch.update();
        stand.update();
        gathered.update(state);
        homely.update(here, attending(desk) || state.cinematic, music.playing);
      }
      // Black screen: the key turns, the door gives, and somebody climbs.
      const kindle = state.cinematic && state.player.gesture === 'kindle';
      if (kindle && !kindling) {
        const p = state.player.position;
        if (world?.sites.lighthouses.some((s) => Math.hypot(s.position.x - p.x, s.position.z - p.z) < 12)) {
          mixer.space('stairs', 1);
          play('door', 0.4, { rate: 1.3, room: 0.4 });
          for (let i = 0; i < 6; i++) play('rock', 0.17 + 0.012 * i, { delay: 0.75 + 0.235 * i, rate: 0.92 + 0.02 * i, pan: i % 2 ? 0.2 : -0.2, room: 0.3 });
        }
      }
      if (kindling && !kindle) mixer.space('stairs', 0);
      kindling = kindle;
      body.update(state, dt);
    },

    dispose() {
      off.forEach((f) => f());
      bank.stop();
      document.removeEventListener('visibilitychange', onHide);
      desk?.ambience.stop();
      if (desk?.ac instanceof AudioContext) void desk.ac.close();
    },
  };
}
