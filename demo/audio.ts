/* A desk for listening to src/audio without the rest of the game, and for rendering it to a file to measure. */
import { allIn } from '../src/audio/song';
import { people } from '../src/story/people';
import * as THREE from 'three';
import { EventBus } from '../src/core/events';
import { makeRng } from '../src/core/rng';
import { LIGHT_IDS, type Afloat, type Ctx, type GameEvents, type GameState, type LightId, type Sites, type Surface, type World } from '../src/core/types';
import { create } from '../src/audio';
import { Bank } from '../src/audio/bank';
import { Mixer } from '../src/audio/mixer';
import { Music } from '../src/audio/music';
import { TUNES, playSet, type Band } from '../src/audio/trad';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function island(quality: Ctx['quality'] = 'high') {
  const events = new EventBus();
  const camera = new THREE.PerspectiveCamera();
  const heightAt = (x: number, z: number) => 60 * (1 - (x * x + z * z) / 300 ** 2);
  const spot = (x: number, z: number) => ({ position: V(x, Math.max(0, heightAt(x, z)), z), yaw: 0 });
  const towers: [number, number][] = [[0, 200], [150, 40], [-200, 0], [120, -240], [0, 0]];
  const sites: Sites = {
    landing: spot(0, 290),
    lighthouses: towers.map(([x, z], i) => { const s = spot(x, z); return { ...s, id: LIGHT_IDS[i]!, base: s.position, lamp: s.position.clone().setY(s.position.y + 18), gallery: s, radius: 4 }; }),
    braziers: [[4, 280], [60, 120]].map(([x, z]) => { const s = spot(x!, z!); return { ...s, bowl: s.position }; }),
    pages: [], shards: [], launch: spot(-150, 0), paths: [],
    chimes: [0, 1, 2, 3].map((i) => { const s = spot(100 + i * 3, -180); return { ...s, top: s.position }; }),
  };
  const object = new THREE.Object3D();
  object.userData.thorn = { position: spot(-100, 60).position };
  object.userData.groves = [{ x: 60, z: 160, r: 14 }];
  object.userData.pub = { x: 200, y: 50, z: 200 };
  object.userData.falls = [{ x: -60, y: 50, z: 100, size: 0.6 }];
  const world = { sites, heightAt, object } as unknown as World;
  const ctx = { camera, seed: 'demo', rng: (n: string) => makeRng('demo', n), quality, events, world } as unknown as Ctx;
  const lights = Object.fromEntries(LIGHT_IDS.map((id) => [id, { lit: 0, yaw: 0, pitch: 0, beam: 0 }])) as GameState['lights'];
  const state: GameState = {
    time: 0, dayTime: 0.4, storm: 1, wind: V(0.8, 0, 0.6), gust: 0, shelter: 0, lit: 0, total: 5, lights, tide: 0, finale: 0, catching: 0, cinematic: false,
    player: { position: V(0, 3, 285), velocity: V(), yaw: Math.PI, roll: 0, grounded: true, riding: false, mode: 'walk', gesture: 'none', flame: 0, shield: 0 },
    dog: { position: V(1, 3, 284), mood: 'happy' },
  } as GameState;
  const place = () => { camera.position.copy(state.player.position).add(V(0, 1.6, 4)); camera.updateMatrixWorld(); };
  place();
  return { ctx, events, state, place, camera };
}

type Isle = ReturnType<typeof island>;
const HERE = (i: Isle) => i.state.player.position.clone();

function light(i: Isle, index: number) {
  i.state.lit = index + 1;
  i.state.lights[LIGHT_IDS[index] as LightId].lit = 1;
  i.events.emit('light:lit', { id: LIGHT_IDS[index]!, index, position: HERE(i) });
}

/** Moments a script can ask for, by name. */
const cues: Record<string, (i: Isle, n: number) => void> = {
  light, whistle: (i) => i.events.emit('player:whistle', { position: HERE(i) }),
  round: (i) => i.events.emit('ending:round', {}),
  lightning: (i, n) => i.events.emit('weather:lightning', { position: HERE(i).add(V(n, 80, 0)), strength: 1 }),
  brazier: (i, n) => i.events.emit('brazier:lit', { index: n, position: HERE(i) }),
  storm: (i, n) => { i.state.storm = n; }, gust: (i, n) => { i.state.gust = n; }, day: (i, n) => { i.state.dayTime = n; }, tide: (i, n) => { i.state.tide = n; },
  lit: (i, n) => { i.state.lit = n; }, flame: (i, n) => { i.state.player.flame = n; }, shelter: (i, n) => { i.state.shelter = n; },
  inland: (i, n) => { i.state.player.position.set(0, 60 - n / 5, n); i.place(); },
  at: (i, n) => { const p = [V(-100, 0, 100), V(-100, 0, 64), V(104, 0, -140), V(104, 0, -176)][n]!; i.state.player.position.set(p.x, i.ctx.world!.heightAt(p.x, p.z), p.z); i.place(); },
  walk: (i, n) => { i.state.player.velocity.set(0, 0, -n); },
  glide: (i, n) => { if (n) i.state.player.position.y += 40; i.state.player.mode = n ? 'glide' : 'walk'; i.state.player.velocity.set(0, 0, -n); i.events.emit('player:glide', { on: n > 0 }); },
  catch: (i, n) => { i.state.catching = n; },
  caught: (i, n) => i.events.emit('beam:caught', { index: n }),
  climb: (i, n) => { i.state.player.position.copy(i.ctx.world!.sites.lighthouses[n]!.position); i.state.player.gesture = 'kindle'; i.state.cinematic = true; },
  turn: (i) => i.events.emit('tide:turned', { position: HERE(i) }),
  mount: (i) => { i.state.player.riding = true; i.events.emit('pony:mount', { position: HERE(i) }); },
  dismount: (i) => { i.state.player.riding = false; i.state.player.velocity.set(0, 0, 0); i.events.emit('pony:dismount', { position: HERE(i) }); },
  field: (i) => { i.ctx.world!.sites.pitch = { position: HERE(i), yaw: 0, length: 90, width: 60 }; },
  kick: (i, n) => i.events.emit('gaa:kick', { position: HERE(i), power: n, from: 'ground' }),
  puck: (i, n) => i.events.emit('gaa:puck', { position: HERE(i), power: n }),
  bounce: (i, n) => i.events.emit('gaa:bounce', { position: HERE(i).add(V(4, 0, -6)), speed: n, ball: 'football' }),
  sliotar: (i, n) => i.events.emit('gaa:bounce', { position: HERE(i).add(V(4, 0, -6)), speed: n, ball: 'sliotar' }),
  hands: (i) => i.events.emit('gaa:catch', { position: HERE(i) }),
  solo: (i) => i.events.emit('gaa:solo', { position: HERE(i) }),
  post: (i, n) => i.events.emit('gaa:post', { position: HERE(i).add(V(0, 5, -25)), speed: n }),
  net: (i, n) => i.events.emit('gaa:net', { position: HERE(i).add(V(0, 1, -18)), speed: n }),
  referee: (i) => i.events.emit('gaa:whistle', { position: HERE(i).add(V(6, 1, -6)) }),
  score: (i, n) => i.events.emit('gaa:score', { position: HERE(i).add(V(0, 2, -20)), kind: (['point', 'two', 'goal', 'wide', 'saved'] as const)[n]! }),
  title: (i, n) => { i.state.title = !!n; },
  boat: (i) => { i.state.player.boat = { speed: 2.4 } as Afloat; i.events.emit('boat:launch', { position: HERE(i) }); },
  stroke: (i, n) => i.events.emit('boat:stroke', { position: HERE(i), effort: n }),
  pot: (i) => i.events.emit('boat:pot', { position: HERE(i).add(V(1.4, 0, 0)), index: 0, found: true }),
  ashore: (i) => { i.state.player.boat = null; i.events.emit('boat:land', { position: HERE(i) }); },
  howl: (i) => i.events.emit('dog:bark', { position: HERE(i).add(V(3, 0, -4)), kind: 'howl' }),
  session: (i) => i.events.emit('session:start', { position: HERE(i).add(V(0, 0, -6)) }),
  sessionstop: (i) => i.events.emit('session:stop', {}),
  walkaway: (i, n) => { i.state.player.position.set(0, 60 - (60 + n) / 5, 60 + n); i.place(); },
  used: (i, n) => i.events.emit('place:used', { kind: (['well', 'ogham', 'pub', 'sit', 'castle', 'currach'] as const)[n]!, position: HERE(i).add(V(1, 0, -2)) }),
  photo: (i, n) => i.events.emit('photo:taken', { kind: null, first: !!n }),
  named: (i) => i.events.emit('place:named', { position: HERE(i) }),
  tap: (i, n) => i.events.emit('dance:tap', { position: HERE(i), step: Math.abs(n) as 1, true: n > 0 }),
  danced: (i, n) => i.events.emit('dance:done', { position: HERE(i), share: n, best: n > 0.9 }),
  bowl: (i, n) => i.events.emit('bowls:throw', { position: HERE(i), power: n }),
  clank: (i, n) => i.events.emit('bowls:bounce', { position: HERE(i).add(V(0, 0, -12)), speed: n }),
  roll: (i, n) => i.events.emit('bowls:roll', { position: HERE(i).add(V(0, 0, -14)), speed: Math.abs(n), road: n > 0 }),
  bowled: (i, n) => i.events.emit('bowls:home', { position: HERE(i).add(V(0, 0, -9)), throws: 9, record: !!n }),
  puca: (i) => { i.state.player.riding = true; i.events.emit('puca:take', { position: HERE(i) }); },
  fairy: (i, n) => i.events.emit('puca:light', { position: HERE(i), index: n, clean: n % 2 > 0, streak: n }),
  missed: (i) => i.events.emit('puca:miss', { position: HERE(i) }),
  thrown: (i, n) => { i.state.player.riding = false; i.state.player.velocity.set(0, 0, 0); i.events.emit('puca:thrown', { position: HERE(i).add(V(5, 0, -5)), wet: !!n }); },
  returned: (i, n) => { i.state.player.velocity.set(0, 0, 0); i.events.emit('puca:home', { position: HERE(i), best: !!n }); },
  /** Somebody says hello, n metres in front of her. */
  ...Object.fromEntries(people.map((p) => [p.id, (i: Isle, n: number) => { const l = p.says[n]![0]!; i.events.emit('folk:say', { who: p.id, text: l.text, position: HERE(i).add(V(1.5, 1.5, -3)) }); }])),
  cast: (i) => i.events.emit('fish:cast', { position: HERE(i), power: 0.8 }),
  plop: (i, n) => i.events.emit('fish:plop', { position: HERE(i).add(V(4, 0, -20)), size: n }),
  nibble: (i) => i.events.emit('fish:nibble', { position: HERE(i).add(V(4, 0, -20)) }),
  bite: (i) => { i.events.emit('fish:bite', { position: HERE(i).add(V(4, 0, -20)) }); },
  hook: (i) => { i.events.emit('fish:hook', { position: HERE(i).add(V(4, 0, -20)) }); },
  /** Winding, or with 1 the fish running. */
  reel: (i, n) => i.events.emit('fish:reel', { position: HERE(i), out: n >= 1, tension: n % 1 }),
  snapped: (i, n) => i.events.emit('fish:lost', { position: HERE(i).add(V(4, 0, -15)), snapped: !n }),
  landed: (i, n) => i.events.emit('fish:land', { position: HERE(i), kg: n, record: n > 5 }),
  vault: (i) => i.events.emit('pony:jump', { position: HERE(i) }),
  touch: (i, n) => i.events.emit('player:land', { position: HERE(i), surface: 'grass', speed: n }),
  grove: (i, n) => { i.state.player.position.set(60 - n, i.ctx.world!.heightAt(60 - n, 160), 160); i.place(); },
  pub: (i, n) => { i.state.player.position.set(200 - n, i.ctx.world!.heightAt(200 - n, 200), 200); i.place(); },
  /** Into the pub's room, which is somewhere else altogether, and out again. 1 brings the session along. */
  enter: (i, n) => { i.events.emit('pub:in', { position: HERE(i) }); i.state.inside = true; i.state.player.position.set(600, -40, 600); i.place(); if (n) { cues.sessionstop!(i, 0); cues.session!(i, 0); } },
  leave: (i, n) => { i.events.emit('pub:out', { position: HERE(i) }); i.state.inside = false; cues.pub!(i, 5); if (n) { cues.sessionstop!(i, 0); cues.session!(i, 0); } },
  fall: (i, n) => { i.state.player.position.set(-60 - n, i.ctx.world!.heightAt(-60 - n, 100), 100); i.place(); },
  finale: (i, n) => { i.state.finale = n; },
  splash: (i, n) => i.events.emit('player:splash', { position: HERE(i).add(V(n, 0, 0)) }),
  bark: (i) => i.events.emit('dog:bark', { position: HERE(i).add(V(3, 0, -4)), kind: 'alert' }),
};

interface Script { seconds: number; cues: [at: number, cue: string, n?: number][]; surface?: Surface; music?: number; effects?: number; solo?: string; quality?: Ctx['quality'] }

/** 16-bit stereo, as base64. */
function pack(out: AudioBuffer) {
  const pcm = new Int16Array(out.length * 2);
  const l = out.getChannelData(0), r = out.getChannelData(1);
  for (let i = 0; i < out.length; i++) { pcm[i * 2] = Math.max(-1, Math.min(1, l[i]!)) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, r[i]!)) * 32767; }
  const bytes = new Uint8Array(pcm.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}

/** Render a script faster than real time. Returns 16-bit stereo PCM as base64, and when each game event went out. */
async function render(script: Script) {
  const rate = 44100, tick = 1 / 60;
  const isle = island(script.quality);
  const ac = new OfflineAudioContext(2, Math.ceil(script.seconds * rate), rate);
  const audio = create(isle.ctx, ac);
  audio.setVolume(1, script.music ?? 1, script.effects ?? 1);
  audio.solo(script.solo);
  const heard: [string, number][] = [];
  for (const name of ['ending:gap', 'ending:resolved', 'whistle:answered', 'music:tune'] as (keyof GameEvents)[]) isle.events.on(name, (e) => heard.push([name + (Object.keys(e).length ? ' ' + JSON.stringify(e) : ''), ac.currentTime]));
  const todo = [...script.cues].sort((a, b) => a[0] - b[0]);
  let stride = 0;
  /** The pony's feet, timed as its legs are: how many to a stride, where in it each lands, and strides a second. */
  let leg = 0, turned = 0;
  const trot = (speed: number) => {
    const [feet, rate] = speed < 2.2 ? [[0, 0.25, 0.5, 0.75], 0.55 + 0.35 * speed] : speed < 6.2 ? [[0, 0.5], 1.25 + 0.09 * speed] : speed < 10.5 ? [[0, 0.24, 0.48], 1.45 + 0.035 * speed] : [[0, 0.14, 0.33, 0.47], 1.7 + 0.045 * speed];
    turned += rate * tick;
    if (leg >= feet.length) { if (turned >= 1) { turned -= 1; leg = 0; } else return; }
    while (leg < feet.length && turned >= feet[leg]!) { leg++; isle.events.emit('pony:step', { position: HERE(isle), surface: script.surface ?? 'grass', speed }); }
  };
  const frame = () => {
    const t = ac.currentTime;
    while (todo[0] && todo[0][0] <= t) { const [, cue, n] = todo.shift()!; cues[cue]!(isle, n ?? 0); }
    const speed = isle.state.player.velocity.length();
    if (isle.state.player.riding) { if (speed > 0.4) trot(speed); }
    else if (isle.state.player.mode === 'walk' && speed > 0) {
      stride += speed * tick;
      if (stride > 0.55 + speed * 0.2) { stride = 0; isle.events.emit('player:step', { position: HERE(isle), surface: script.surface ?? 'grass', speed }); }
    }
    isle.state.time = t;
    audio.update(tick, isle.state);
  };
  for (let t = tick; t < script.seconds - tick; t += tick) void ac.suspend(t).then(() => { frame(); void ac.resume(); });
  frame();
  const out = await ac.startRendering();
  audio.dispose();
  return { rate, heard, pcm: pack(out) };
}

/* ---------- a recorded playthrough ---------- */

/** One tenth of a second of a real game, as recorded from the headless player. */
type Frame = [time: number, at: number[], velocity: number[], mode: GameState['player']['mode'], gesture: GameState['player']['gesture'], flame: number, yaw: number, storm: number, gust: number, shelter: number, dayTime: number, lit: number, tide: number, finale: number, catching: number, cinematic: boolean, dog: number[], wind: number[], camera: number[], lamps: number[]];
interface Trace { sites: Sites; h: number[]; ev: [time: number, name: keyof GameEvents, payload: never][]; fr: Frame[] }

/** Render seconds `from`..`to` of a recorded game. */
async function replay(trace: Trace, from: number, to: number, solo?: { music?: number; effects?: number }) {
  const rate = 44100;
  const events = new EventBus();
  const camera = new THREE.PerspectiveCamera();
  camera.matrixAutoUpdate = false;
  const heightAt = (x: number, z: number) => trace.h[Math.max(0, Math.min(179, Math.round((z + 716) / 8))) * 180 + Math.max(0, Math.min(179, Math.round((x + 716) / 8)))]!;
  const isle = island();
  const ctx = { ...isle.ctx, camera, events, world: { sites: trace.sites, heightAt } as unknown as World } as Ctx;
  const ac = new OfflineAudioContext(2, Math.ceil((to - from) * rate), rate);
  const audio = create(ctx, ac);
  audio.setVolume(1, solo?.music ?? 1, solo?.effects ?? 1);
  const frames = trace.fr.filter((f) => f[0] >= from && f[0] <= to);
  const todo = trace.ev.filter((e) => e[0] >= from && e[0] <= to);
  const { state } = isle;
  const show = (f: Frame) => {
    const [time, at, velocity, mode, gesture, flame, yaw, storm, gust, shelter, dayTime, lit, tide, finale, catching, cinematic, dog, wind, cam, lamps] = f;
    Object.assign(state, { time, storm, gust, shelter, dayTime, lit, tide, finale, catching, cinematic });
    Object.assign(state.player, { mode, gesture, flame, yaw });
    state.player.position.fromArray(at); state.player.velocity.fromArray(velocity); state.dog.position.fromArray(dog); state.wind.fromArray(wind);
    LIGHT_IDS.forEach((id, i) => { state.lights[id].lit = lamps[i]!; });
    camera.matrixWorld.fromArray(cam);
    while (todo[0] && todo[0][0] <= time) { const e = todo.shift()!; events.emit(e[1], e[2]); }
    audio.update(0.1, state);
  };
  for (const f of frames.slice(1)) { const t = f[0] - from; if (t > 0.05 && t < to - from - 0.1) void ac.suspend(t).then(() => { show(f); void ac.resume(); }); }
  show(frames[0]!);
  const out = await ac.startRendering();
  audio.dispose();
  return { rate, heard: [], pcm: pack(out) };
}

/* ---------- the session ---------- */

/** Render one old tune, with a whole band or with one player and no ornaments, to check it against its notation. */
async function tune(names: string[], who: string[], plain: boolean, times: number) {
  const rate = 44100;
  const rng = makeRng('demo', 'session');
  const bank = new Bank(makeRng('demo', 'audio'), [0, 1, 2, 1], false);
  while (!bank.work(1000));
  const set = TUNES.filter((t) => names.includes(t.name));
  const melody = who as Band['melody'];
  const piece = names[0] === 'All In' ? allIn(melody, rng, plain) : playSet(set, { band: { melody, drum: true, strings: true, harp: true, drones: who.includes('pipes'), reeds: !who.includes('concertina') }, times, plain }, rng);
  const beat = 60 / piece.bpm;
  const ac = new OfflineAudioContext(2, Math.ceil((piece.length * beat + 1) * rate), rate);
  const mixer = new Mixer(ac, bank, rng);
  const music = new Music(mixer, bank, rng, new EventBus(), [0, 1, 2, 1], undefined);
  music.perform(ac, piece, 0.1);
  const out = await ac.startRendering();
  return { rate, heard: piece.notes.filter((n) => n.part === who[0]).map((n) => [n.midi, +(0.1 + n.at * beat).toFixed(3), +(n.length * beat).toFixed(3)]), pcm: pack(out) };
}

/* ---------- the desk ---------- */

const live = island();
const audio = create(live.ctx);
const $ = (id: string) => document.getElementById(id)!;
const button = (where: string, text: string, press: () => void) => {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = () => { void audio.start(); press(); };
  $(where).append(b);
};
button('top', 'Start', () => {});
LIGHT_IDS.forEach((id, i) => button('top', `Light ${id}`, () => light(live, i)));
button('top', 'Whistle', () => cues.whistle!(live, 0));
button('top', 'Last round', () => cues.round!(live, 0));

const slide = (name: string, max: number, get: () => number, set: (v: number) => void) => {
  const l = document.createElement('label');
  const s = document.createElement('input');
  s.type = 'range'; s.min = '0'; s.max = String(max); s.step = '0.01'; s.value = String(get());
  s.oninput = () => set(+s.value);
  l.append(`${name} `, s);
  $('sliders').append(l);
};
const st = live.state;
slide('storm', 1, () => st.storm, (v) => { st.storm = v; });
slide('gust', 1, () => st.gust, (v) => { st.gust = v; });
slide('time of day', 1, () => st.dayTime, (v) => { st.dayTime = v; });
slide('inland', 290, () => 5, (v) => cues.inland!(live, 290 - v));
slide('flame', 1, () => 0, (v) => { st.player.flame = v; });
slide('walking', 6, () => 0, (v) => cues.walk!(live, v));

for (const s of ['sand', 'grass', 'heather', 'rock', 'wood', 'shingle', 'water'] as Surface[]) button('events', s, () => { for (let k = 0; k < 4; k++) setTimeout(() => live.events.emit('player:step', { position: HERE(live), surface: s, speed: 3 }), k * 420); });
for (const kind of ['alert', 'happy', 'whine', 'howl'] as const) button('events', `dog ${kind}`, () => live.events.emit('dog:bark', { position: HERE(live).add(V(3, 0, -3)), kind }));
for (const kind of ['gull', 'seal', 'wader', 'curlew', 'sheep', 'lamb', 'lark', 'puffin', 'gannet', 'raven', 'corncrake', 'dolphin', 'whale', 'stag', 'deer', 'goat', 'clash', 'fox', 'pony', 'snort', 'hooves', 'eagle', 'owl']) button('events', kind, () => live.events.emit('wildlife:call', { kind, position: HERE(live).add(V(-8, 2, -8)) }));
for (const i of [0, 1, 2, 3]) button('events', `stone ${i + 1}`, () => audio.playChime(i, HERE(live).add(V(i * 2 - 3, 0, -4))));
for (const name of ['flame:lit', 'flame:out', 'tide:turned', 'dog:dig', 'dog:petted', 'dog:arrived', 'player:splash', 'player:jump'] as const) button('events', name, () => live.events.emit(name, { position: HERE(live).add(V(1, 0, -2)) }));
button('events', 'brazier', () => cues.brazier!(live, 0));
button('events', 'thunder near', () => cues.lightning!(live, 250));
button('events', 'thunder far', () => cues.lightning!(live, 1500));
button('events', 'page', () => live.events.emit('story:found', { id: 'sign', index: 0, position: HERE(live) }));
button('events', 'shard', () => live.events.emit('shard:found', { index: 0, position: HERE(live) }));
button('events', 'beam', () => live.events.emit('beam:caught', { index: 1 }));

let before = performance.now();
let walked = 0;
const loop = (t: number) => {
  const dt = Math.min(0.05, (t - before) / 1000);
  before = t;
  const speed = st.player.velocity.length();
  walked += speed * dt;
  if (speed > 0 && walked > 0.55 + 0.2 * speed) { walked = 0; live.events.emit('player:step', { position: HERE(live), surface: 'grass', speed }); }
  audio.update(dt, st);
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
for (const name of ['ending:gap', 'ending:resolved', 'whistle:answered'] as const) live.events.on(name, () => { $('log').textContent += ` ${name}`; });

Object.assign(window, { __demo: { render, replay, tune, audio, live } });
