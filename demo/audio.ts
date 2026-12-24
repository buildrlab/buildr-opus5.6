/* A desk for listening to src/audio without the rest of the game, and for rendering it to a file to measure. */
import * as THREE from 'three';
import { EventBus } from '../src/core/events';
import { makeRng } from '../src/core/rng';
import { LIGHT_IDS, type Ctx, type GameEvents, type GameState, type LightId, type Sites, type Surface, type World } from '../src/core/types';
import { create } from '../src/audio';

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
  const world = { sites, heightAt } as unknown as World;
  const ctx = { camera, seed: 'demo', rng: (n: string) => makeRng('demo', n), quality, events, world } as unknown as Ctx;
  const lights = Object.fromEntries(LIGHT_IDS.map((id) => [id, { lit: 0, yaw: 0, pitch: 0, beam: 0 }])) as GameState['lights'];
  const state: GameState = {
    time: 0, dayTime: 0.4, storm: 1, wind: V(0.8, 0, 0.6), gust: 0, shelter: 0, lit: 0, total: 5, lights, tide: 0, finale: 0, catching: 0, cinematic: false,
    player: { position: V(0, 3, 285), velocity: V(), yaw: Math.PI, roll: 0, grounded: true, mode: 'walk', gesture: 'none', flame: 0, shield: 0 },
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
  walk: (i, n) => { i.state.player.velocity.set(0, 0, -n); },
  glide: (i, n) => { if (n) i.state.player.position.y += 40; i.state.player.mode = n ? 'glide' : 'walk'; i.state.player.velocity.set(0, 0, -n); i.events.emit('player:glide', { on: n > 0 }); },
  catch: (i, n) => { i.state.catching = n; },
  caught: (i, n) => i.events.emit('beam:caught', { index: n }),
  climb: (i, n) => { i.state.player.position.copy(i.ctx.world!.sites.lighthouses[n]!.position); i.state.player.gesture = 'kindle'; i.state.cinematic = true; },
  turn: (i) => i.events.emit('tide:turned', { position: HERE(i) }),
  bark: (i) => i.events.emit('dog:bark', { position: HERE(i).add(V(3, 0, -4)), kind: 'alert' }),
};

interface Script { seconds: number; cues: [at: number, cue: string, n?: number][]; surface?: Surface; music?: number; effects?: number; solo?: string; quality?: Ctx['quality'] }

/** Render a script faster than real time. Returns 16-bit stereo PCM as base64, and when each game event went out. */
async function render(script: Script) {
  const rate = 44100, tick = 0.05;
  const isle = island(script.quality);
  const ac = new OfflineAudioContext(2, Math.ceil(script.seconds * rate), rate);
  const audio = create(isle.ctx, ac);
  audio.setVolume(1, script.music ?? 1, script.effects ?? 1);
  audio.solo(script.solo);
  const heard: [string, number][] = [];
  for (const name of ['ending:gap', 'ending:resolved', 'whistle:answered'] as (keyof GameEvents)[]) isle.events.on(name, () => heard.push([name, ac.currentTime]));
  const todo = [...script.cues].sort((a, b) => a[0] - b[0]);
  let stride = 0;
  const frame = () => {
    const t = ac.currentTime;
    while (todo[0] && todo[0][0] <= t) { const [, cue, n] = todo.shift()!; cues[cue]!(isle, n ?? 0); }
    const speed = isle.state.player.velocity.length();
    if (isle.state.player.mode === 'walk' && speed > 0) {
      stride += speed * tick;
      if (stride > 0.55 + speed * 0.2) { stride = 0; isle.events.emit('player:step', { position: HERE(isle), surface: script.surface ?? 'grass', speed }); }
    }
    isle.state.time = t;
    audio.update(tick, isle.state);
  };
  for (let t = tick; t < script.seconds - tick; t += tick) void ac.suspend(t).then(() => { frame(); void ac.resume(); });
  frame();
  const out = await ac.startRendering();
  const pcm = new Int16Array(out.length * 2);
  const l = out.getChannelData(0), r = out.getChannelData(1);
  for (let i = 0; i < out.length; i++) { pcm[i * 2] = Math.max(-1, Math.min(1, l[i]!)) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, r[i]!)) * 32767; }
  audio.dispose();
  const bytes = new Uint8Array(pcm.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { rate, heard, pcm: btoa(text) };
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
for (const kind of ['gull', 'seal', 'wader', 'curlew', 'sheep', 'lamb', 'lark', 'puffin', 'gannet', 'raven', 'corncrake', 'dolphin', 'whale']) button('events', kind, () => live.events.emit('wildlife:call', { kind, position: HERE(live).add(V(-8, 2, -8)) }));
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

Object.assign(window, { __demo: { render, audio, live } });
