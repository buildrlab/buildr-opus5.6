/** Stand-alone page for the world. ?seed= &q=high|medium|low &t=0.3 &storm=0 &lit=0 &view=landing &still */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EventBus } from '../src/core/events';
import { makeRng } from '../src/core/rng';
import { LIGHT_IDS, type Ctx, type GameState, type LightId, type LightState, type Quality } from '../src/core/types';
import { Post } from '../src/core/post';
import { create } from '../src/world/index';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const seed = q.get('seed') ?? 'wild-gannet-42';
const still = q.has('still');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = q.get('q') !== 'low';
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.15, 6000);
const post = new Post(renderer, (q.get('q') ?? 'high') as Quality);
post.fade = 0;
const size = () => { post.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 1.5)); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
size(); addEventListener('resize', size);

const uniforms = {
  uTime: { value: 0 }, uWind: { value: new THREE.Vector3(0.8, 0.3, 0.3) }, uStorm: { value: 0 },
  uPlayer: { value: new THREE.Vector3() }, uDog: { value: new THREE.Vector3(0, -99, 0) },
  uTide: { value: 0 }, uLantern: { value: new THREE.Vector4() },
};
const ctx: Ctx = { scene, camera, renderer, seed, rng: (n) => makeRng(seed, n), quality: (q.get('q') ?? 'high') as Quality, events: new EventBus(), uniforms };
const t0 = performance.now();
const world = await create(ctx);
console.log('world built in', Math.round(performance.now() - t0), 'ms');
const lights = Object.fromEntries(LIGHT_IDS.map((id) => [id, { lit: 0, yaw: 0, pitch: 0, beam: 0 }])) as Record<LightId, LightState>;
const S = world.sites;
const state: GameState = {
  time: 0, dayTime: num('t', 0.36), storm: num('storm', 0), wind: new THREE.Vector3(), gust: 0, shelter: 0, lit: 0, total: 5, lights,
  tide: num('tide', 0), finale: num('finale', 0), cinematic: false,
  player: { position: S.landing.position.clone(), velocity: new THREE.Vector3(), yaw: S.landing.yaw, roll: 0, grounded: true, mode: 'walk', gesture: 'none', flame: 1, shield: 0 },
  dog: { position: new THREE.Vector3(0, -99, 0), mood: 'happy' },
};
const controls = new OrbitControls(camera, renderer.domElement);
const setLit = (n: number) => {
  state.lit = n;
  LIGHT_IDS.forEach((id, i) => {
    const l = lights[id];
    l.lit = i < n ? 1 : 0; l.beam = l.lit; l.pitch = -0.02;
    l.yaw = num('byaw', 0.6 + i * 1.3);
  });
};
setLit(num('lit', 0));
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const dir = (yaw: number) => V(Math.sin(yaw), 0, Math.cos(yaw));
/** Third-person camera behind a spot, as the game frames it */
const behind = (p: THREE.Vector3, yaw: number, back = 6, up = 2.6, look = 30, ly = 3) => {
  const d = dir(yaw), e = p.clone().addScaledVector(d, -back); e.y = Math.max(world.heightAt(e.x, e.z), state.tide) + up;
  return { eye: e, at: p.clone().addScaledVector(d, look).setY(p.y + ly), p };
};
const views: Record<string, () => { eye: THREE.Vector3; at: THREE.Vector3; p: THREE.Vector3 }> = {
  landing: () => behind(S.landing.position, S.landing.yaw, 7, 2.6, 60, 14),
  sea: () => behind(S.landing.position, S.landing.yaw + Math.PI, 12, 3, 60, 1),
  high: () => ({ eye: V(520, 300, 760), at: V(0, 20, 0), p: V(0, 0, 0) }),
  top: () => ({ eye: V(0, 1500, 1), at: V(0, 0, 0), p: V(0, 0, 0) }),
  launch: () => behind(S.launch.position, S.launch.yaw, 7, 3, 60, 0),
  moorglide: () => { const l = S.lighthouses[1], y = l.gallery.yaw; const p = l.lamp.clone().addScaledVector(dir(y), 25); return { eye: p.clone().addScaledVector(dir(y), -7).add(V(0, 1.5, 0)), at: p.clone().addScaledVector(dir(y), 30).add(V(0, -9, 0)), p }; },
  seabed: () => { const r = S.paths.find((p) => p.to === 'tide')!.points; const i = Math.floor(r.length * 0.3), a = r[i], b = r[i + 2]; return behind(a, Math.atan2(b.x - a.x, b.z - a.z), 7, 2.4, 60, 8); },
  chimes: () => { const l = S.lighthouses[3].base, c = S.chimes[0].top.clone().add(S.chimes[3].top).multiplyScalar(0.5); return behind(c.setY(world.heightAt(c.x, c.z)), Math.atan2(l.x - c.x, l.z - c.z), 12, 3, 60, 4); },
  cliffs: () => { const b = S.lighthouses[2].base; return { eye: V(b.x - 150, 26, b.z + 190), at: V(b.x + 60, 26, b.z), p: V(b.x, b.y, b.z) }; },
};
S.lighthouses.forEach((l) => {
  views[l.id] = () => { const d = dir(l.yaw), s = V(d.z, 0, -d.x); const e = l.base.clone().addScaledVector(d, -34).addScaledVector(s, 16); e.y = Math.max(0, world.heightAt(e.x, e.z)) + 3; if (e.y < l.base.y - 4) e.y = l.base.y + 2; return { eye: e, at: l.base.clone().add(V(0, 11, 0)), p: l.base.clone() }; };
  views[l.id + 'top'] = () => { const g = l.gallery, d = dir(g.yaw); return { eye: g.position.clone().addScaledVector(d, -1.0).add(V(0, 4.5, 0)), at: g.position.clone().addScaledVector(d, 40).add(V(0, -8, 0)), p: g.position.clone() }; };
  views[l.id + 'lamp'] = () => { const d = dir(l.yaw + 0.5); return { eye: l.lamp.clone().addScaledVector(d, 13).add(V(0, 1.5, 0)), at: l.lamp.clone(), p: l.base.clone() }; };
});
S.pages.forEach((s, i) => { views['page' + i] = () => behind(s.position, s.yaw + num('turn', 0), num('back', 14), 3.2, 4, 1.2); });
S.braziers.forEach((s, i) => { views['brazier' + i] = () => behind(s.position, s.yaw, 6, 2.2, 4, 1); });
S.shards.forEach((s, i) => { views['shard' + i] = () => behind(s.position, s.yaw, 6, 2.2, 4, 1); });
S.paths.forEach((p) => [0.3, 0.6].forEach((t, k) => { views[`path-${p.to}-${k}`] = () => { const i = Math.floor(p.points.length * t), a = p.points[i], b = p.points[i + 2]; return behind(a, Math.atan2(b.x - a.x, b.z - a.z), 6, 2.4, 30, 3); }; }));

const go = (name: string) => {
  const v = views[name]();
  camera.position.copy(v.eye); controls.target.copy(v.at); camera.lookAt(v.at);
  state.player.position.copy(v.p);
};
go(q.get('view') ?? 'landing');
S.braziers.forEach((_, i) => { if (i < num('fires', 0)) world.setBrazier(i, true); });
S.chimes.forEach((_, i) => world.setChimeGlow(i, num('glow', 0)));

let t = num('time', 40);
const step = (dt: number) => {
  t += dt;
  state.time = t; uniforms.uTime.value = t; uniforms.uStorm.value = state.storm; uniforms.uTide.value = state.tide;
  uniforms.uPlayer.value.copy(state.player.position);
  const w = 0.35 + state.storm * 0.95, g = Math.max(0, Math.sin(t * 0.5)) * 0.7;
  state.gust = g; uniforms.uWind.value.set(w * 0.95, g, w * 0.3); state.wind.set(w * 0.95, 0, w * 0.3);
  world.update(dt, state);
};
const frame = () => { post.render(scene, camera, state, world, 0.5); };
/** Change view, hour, weather and progress without rebuilding: apply('view=launch&t=.7&storm=0&lit=2') */
const apply = (query: string) => {
  const p = new URLSearchParams(query), g = (k: string, d: number) => (p.has(k) ? Number(p.get(k)) : d);
  state.dayTime = g('t', 0.36); state.storm = g('storm', 0); state.tide = g('tide', 0); state.finale = g('finale', 0);
  setLit(g('lit', 0));
  if (p.has('byaw')) LIGHT_IDS.forEach((id, i) => { lights[id].yaw = g('byaw', 0) + i * 1.3; });
  S.braziers.forEach((_, i) => world.setBrazier(i, i < g('fires', 0)));
  S.chimes.forEach((_, i) => world.setChimeGlow(i, g('glow', 0)));
  go(p.get('view') ?? 'landing');
  camera.fov = g('fov', 55); camera.updateProjectionMatrix();
  t = g('time', 40); step(0.4);
  if (p.has('bolt')) { world.object!.userData.strike(); step(0.03); }
  frame();
};
Object.assign(window, { __demo: { apply, views: Object.keys(views), go, state, setLit, step, frame, world, renderer, scene, camera, THREE, uniforms } });
if (still) document.title = 'ready';
else {
  let last = performance.now();
  renderer.setAnimationLoop((now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; controls.update(); step(dt); frame(); document.getElementById('i')!.textContent = `${Math.round(renderer.info.render.triangles / 1000)}k tris ${renderer.info.render.calls} calls`; });
}
