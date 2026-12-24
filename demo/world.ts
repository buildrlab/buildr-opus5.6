/** Stand-alone page for the world. ?seed= &q=high|medium|low &t=0.3 &storm=0 &lit=0 &view=landing &still */
import * as THREE from 'three';
import { makeSnug, type Snug } from '../src/world/snug';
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
  tide: num('tide', 0), finale: num('finale', 0), cinematic: false, catching: 0,
  player: { position: S.landing.position.clone(), velocity: new THREE.Vector3(), yaw: S.landing.yaw, roll: 0, grounded: true, mode: 'walk', riding: false, gesture: 'none', flame: 1, shield: 0 },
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

for (let k = 1; k < 20; k++) views['bed' + k] = () => { const P = S.paths.find((p) => p.to === 'tide')!.points, i = Math.floor((P.length - 2) * k / 20), a = P[i], b = P[i + 1]; return behind(a, Math.atan2(b.x - a.x, b.z - a.z), 4, 2.2, 30, 3); };

for (const l of S.lighthouses) views[l.id + 'door'] = () => { const e = l.position.clone().add(V(0, 1.6, 0)), d = dir(l.yaw), q = l.base.clone().sub(l.position).setY(0).normalize(); void d; e.addScaledVector(q, -9); e.y = world.heightAt(e.x, e.z) + 1.7; return { eye: e, at: l.base.clone().setY(l.lamp.y - 4), p: e.clone().add(V(0, 0, 40)) }; };
for (const [n, k] of [['lantern', 2], ['lanterns', 9]] as const) views[n] = () => { const L = (world.object!.userData.climb as { lamps: { x: number; y: number; z: number }[] }).lamps[n === 'lantern' ? 14 : 14], e = V(L.x + k * 0.8, 0, L.z + k * 0.6); e.y = Math.max(world.heightAt(e.x, e.z) + 0.6, L.y + k * 0.18); return { eye: e, at: V(L.x, L.y, L.z), p: V(L.x, L.y, L.z + 3) }; };
(['pine', 'haw', 'gorse', 'fern'] as const).forEach((n, k) => { views[n] = () => { const L = (world.object!.userData.wilds as { kinds: { list: { x: number; y: number; z: number; s: number }[] }[] }).kinds[k].list, p = L[Math.floor(L.length * pickN)], d = [11, 8, 4.2, 3][k], e = V(p.x + d * 0.5, 0, p.z + d * 0.86); e.y = Math.max(world.heightAt(e.x, e.z) + 1.5, p.y + 0.6); return { eye: e, at: V(p.x, p.y + [3.6, 2, 0.6, 0.4][k], p.z), p: V(p.x + 9, p.y, p.z + 20) }; }; });
views.boat = () => { const b = (world.object!.userData.wilds as { boats: { x: number; z: number }[] }).boats[pickN > 0.5 ? 1 : 0], y = world.heightAt(b.x, b.z), e = V(b.x + 4.5, 0, b.z + 4); e.y = world.heightAt(e.x, e.z) + 1.7; return { eye: e, at: V(b.x, y + 0.5, b.z), p: V(b.x + 9, y, b.z + 20) }; };
// from a boat: eight bearings round the island, just off the shore at the given distance
for (let k = 0; k < 8; k++) views['boat' + k] = () => { const a = (k / 8) * Math.PI * 2, d = dir(a); let R = 760; while (R > 60 && world.heightAt(d.x * R, d.z * R) < 0.2) R -= 4; R += num('off', 200); return { eye: V(d.x * R, 1.5, d.z * R), at: V(d.x * (R - 200), 22, d.z * (R - 200)), p: V(d.x * R, 0, d.z * R) }; };
views.deck = () => { const q = (world.object!.userData.ruins as { kind: string; position: { x: number; z: number }; yaw: number }[]).find((r) => r.kind === 'pier')!, d = dir(q.yaw), e = V(q.position.x, 0, q.position.z).addScaledVector(d, -4); e.y = 3.7; return { eye: e, at: V(q.position.x, 1.2, q.position.z).addScaledVector(d, 14), p: e }; };
views.berth = () => { const q = (world.object!.userData.ruins as { kind: string; position: { x: number; z: number }; yaw: number }[]).find((r) => r.kind === 'pier')!, d = dir(q.yaw), at = (x: number, z: number) => V(q.position.x + x * d.z + z * d.x, 0, q.position.z - x * d.x + z * d.z), s = world.heightAt(at(5.2, 25).x, at(5.2, 25).z) < world.heightAt(at(-5.2, 25).x, at(-5.2, 25).z) ? 1 : -1; const e = at(s * 11, 29); e.y = 1.6; return { eye: e, at: at(s * 3, 17).setY(0.9), p: e }; };
// low along the beach either side of the landing, as from a pony
for (let k = 0; k < 6; k++) views['beach' + k] = () => { const L = S.landing.position, a0 = Math.atan2(L.z, L.x), a = a0 + (k - 2.5) * 0.09, f = (b: number) => { let R = 760; while (R > 60 && world.heightAt(Math.cos(b) * R, Math.sin(b) * R) < num('lev', 2.4)) R -= 1; return V(Math.cos(b) * R, world.heightAt(Math.cos(b) * R, Math.sin(b) * R), Math.sin(b) * R); }; const p = f(a), q = f(a + (k < 3 ? 0.05 : -0.05)); return { eye: p.clone().add(V(0, 1.6, 0)), at: q.add(V(0, 0.6, 0)), p }; };
views.ogham = () => { const o = (world.object!.userData.spots as { ogham: { x: number; y: number; z: number; yaw: number } }).ogham, e = V(o.x, o.y + 1.5, o.z).addScaledVector(dir(o.yaw), -0.9); return { eye: e, at: V(o.x, o.y + 1.25, o.z).addScaledVector(dir(o.yaw), 1.3), p: V(o.x, o.y, o.z + 30) }; };
views.pitch = () => { const P = S.pitch!, d = dir(P.yaw), e = P.position.clone().addScaledVector(d, -P.length / 2 + 8); e.y += 2.6; return { eye: e, at: P.position.clone().addScaledVector(d, 40).add(V(0, 3, 0)), p: P.position.clone() }; };
views.field = () => { const f = (S as unknown as { field: { position: THREE.Vector3; yaw: number } }).field, d = dir(f.yaw), e = f.position.clone().addScaledVector(d, -5).add(V(0, num('lev', 2.6), 0)); return { eye: e, at: f.position.clone().addScaledVector(d, 36).setY(f.position.y + 1), p: f.position.clone() }; };
for (const [n, turn, back, up] of [['cause', 0.35, 17, 5], ['causeside', 1.5, 34, 9], ['causesea', 2.7, 58, 7], ['causewalk', 0, 5, 2.2], ['causetip', Math.PI, 26, 2.2], ['causefar', 1.9, 170, 14]] as const) views[n] = () => { const C = (S as unknown as { causeway: { position: THREE.Vector3; yaw: number } }).causeway, d = dir(C.yaw), m = C.position.clone().addScaledVector(d, n === 'causewalk' ? 6 : 20), a = C.yaw + num('turn', turn), e = m.clone().addScaledVector(dir(a), n === 'causewalk' ? -back : -num('back', back)); e.y = Math.max(world.heightAt(e.x, e.z), 0) + num('lev', up); return { eye: e, at: m.clone().setY(n === 'causewalk' ? C.position.y : 2.5), p: C.position.clone() }; };
for (const [n, u, w, y, tu, tw, ty] of [['tomb', -15, 7, 2.6, 6, 0, 2.6], ['tombdoor', -5.2, -0.6, 1.7, 4, 0, 1.9], ['tombin', 5.6, 0.2, 2.35, 15, 0, 1.8], ['tombroom', 11.2, -0.3, 2.5, 15.4, 0.1, 1.75], ['tombroof', 14.6, -0.5, 2.0, 12.4, 0.4, 4.4], ['tombout', 14.6, 0, 2.4, 0, 0, 2.2], ['tombback', 42, 16, 7, 12, 0, 3], ['tombfar', -90, 60, 12, 10, 0, 3]] as const) views[n] = () => { const T = (S as unknown as { tomb: { position: THREE.Vector3; yaw: number } }).tomb, d = dir(T.yaw), o = T.position.clone().addScaledVector(d, 4.5), P = (a: number, b: number, h: number) => { const p = V(o.x + d.x * a + d.z * b, 0, o.z + d.z * a - d.x * b); p.y = (n === 'tombfar' || n === 'tombback' ? world.heightAt(p.x, p.z) : o.y) + h; return p; }; return { eye: P(u, w, y), at: P(tu, tw, ty), p: P(u < 0 ? u : 6, 0, 0) }; };
for (const [n, back, up, ty] of [['cross', 3.4, 1.9, 2.6], ['crossfar', 90, 6, 10]] as const) views[n] = () => { const c = (world.object!.userData.spots as { cross: { x: number; y: number; z: number; yaw: number } }).cross, d = dir(c.yaw + (n === 'cross' ? 0.3 : 0.5)), e = V(c.x - d.x * back, 0, c.z - d.z * back); e.y = Math.max(world.heightAt(e.x, e.z), n === 'cross' ? c.y : c.y - 20) + up; return { eye: e, at: V(c.x + d.x * 2, c.y + ty, c.z + d.z * 2), p: V(c.x + 3, c.y, c.z) }; };
views.pitchhigh = () => { const P = S.pitch!, d = dir(P.yaw + 2.6), e = P.position.clone().addScaledVector(d, 95); e.y += 42; return { eye: e, at: P.position.clone(), p: P.position.clone() }; };
for (const k of ['pub', 'croft', 'ringfort', 'pier', 'well', 'village', 'hermitage', 'dolmen', 'bog', 'tractor', 'graveyard']) views[k] = () => { const q = (world.object!.userData.ruins as { kind: string; position: { x: number; y: number; z: number }; yaw: number }[]).find((r) => r.kind === k)!, a = q.yaw + (k === 'pier' ? 2.5 : 0.45), D = ({ pub: 14, croft: 13, ringfort: 24, pier: 16, well: 5.5, village: 22, hermitage: 13, dolmen: 9, bog: 12, tractor: 6.5, graveyard: 21 } as Record<string, number>)[k], e = V(q.position.x + Math.sin(a) * D, 0, q.position.z + Math.cos(a) * D); e.y = Math.max(world.heightAt(e.x, e.z), q.position.y - 0.5) + (k === 'ringfort' ? 7 : k === 'pier' ? 4 : 2.2); return { eye: e, at: V(q.position.x + (k === 'pier' ? Math.sin(q.yaw) * 12 : 0), q.position.y + 1.4, q.position.z + (k === 'pier' ? Math.cos(q.yaw) * 12 : 0)), p: V(e.x, e.y, e.z + 30) }; };
views.eye = () => { const c = world.object!.userData.climb as { eye: THREE.Vector3; eyeYaw: number }, d = dir(c.eyeYaw), e = c.eye.clone().addScaledVector(d, -9).add(V(d.z * 2, 0, -d.x * 2)); e.y = world.heightAt(e.x, e.z) + 1.8; return { eye: e, at: c.eye.clone(), p: c.eye.clone().addScaledVector(d, -4) }; };
views.eyeback = () => { const c = world.object!.userData.climb as { eye: THREE.Vector3; eyeYaw: number }, d = dir(c.eyeYaw), e = c.eye.clone().addScaledVector(d, 12); e.y = world.heightAt(e.x, e.z) + 2; return { eye: e, at: c.eye.clone().setY(c.eye.y - 1.5), p: c.eye.clone() }; };
for (const [i, n] of [[0, 'cottage0'], [1, 'cottage1']] as const) views[n] = () => { const w = world.colliders.find((c) => c.kind === 'box' && Math.hypot(c.x - S.lighthouses[i].base.x, c.z - S.lighthouses[i].base.z) < 9) as { x: number; z: number; yaw: number }, d = dir(Math.atan2(w.x - S.lighthouses[i].base.x, w.z - S.lighthouses[i].base.z) + 0.95), e = V(w.x + d.x * 8, 0, w.z + d.z * 8); e.y = world.heightAt(e.x, e.z) + 1.7; return { eye: e, at: V(w.x, e.y, w.z), p: e.clone().add(V(0, 0, 30)) }; };
/** Eye height beside a path, in the thickest heather (heath) or the greenest turf (turf) */
const beside = (sign: number) => () => {
  let best = V(0, 0, 0), look = V(0, 0, 0), top = -1e9;
  for (const p of S.paths) for (let i = 4; i < p.points.length - 4; i += 2) for (const q of [-1, 1]) {
    const a = p.points[i], b = p.points[i + 2], d = V(b.z - a.z, 0, a.x - b.x).normalize().multiplyScalar(q), h = world.object!.userData.heath as (x: number, z: number) => number;
    const v = [3, 5, 7, 9].reduce((s, k) => s + h(a.x + d.x * k, a.z + d.z * k), 0) * sign;
    if (v > top && a.y < 60) { top = v; best = a.clone(); look = a.clone().addScaledVector(d, 5).add(V((b.x - a.x) * 0.8, 0, (b.z - a.z) * 0.8)); }
  }
  best.y += 1.75; look.y = world.heightAt(look.x, look.z) + 0.2;
  return { eye: best, at: look, p: best.clone().add(V(0, 0, 60)) };
};
views.heath = beside(1); views.turf = beside(-1);
views.thorn = () => { const t = world.object!.userData.thorn as { position: THREE.Vector3; from: THREE.Vector3 }, P = S.paths.find((p) => p.to === 'launch')!.points, i = P.reduce((b, p, k) => (p.distanceTo(t.from) < P[b].distanceTo(t.from) ? k : b), 0), e = P[Math.max(0, i - 4)].clone(); e.y += 2; return { eye: e, at: t.position.clone().add(V(1, 3, 0)), p: P[Math.max(0, i - 2)].clone() }; };

// inside the pub: the camera's own corner, then a look at each wall. room=x,y,z,tx,ty,tz for anywhere else
let snug: Snug | undefined, photo = q.has('photo');
for (const [n, e, a] of [['snug', null, [-1.4, 0.7, -0.5]], ['snugfire', [-0.4, 1.5, 0.9], [-3.6, 0.9, 0]], ['snugbar', [-0.6, 1.6, 1.2], [3.4, 1.2, -0.8]], ['snugnorth', [-0.2, 1.6, 0.9], [0.0, 1.35, -3]], ['snugsouth', [0.2, 1.6, -1.6], [-0.7, 1.35, 3]], ['snugmap', [-1.15, 1.6, 1.75], [-1.15, 1.58, 3]], ['snugnail', [0.1, 1.68, -1.7], [0.2, 1.6, -3]], ['snugband', [2.0, 1.7, -0.2], [-2.6, 0.9, 1.2]]] as [string, number[] | null, number[]][])
  views[n] = () => { snug ??= makeSnug(ctx, world); snug.inside(true); snug.photograph(photo); const P = snug.position, eye = V(0, 0, 0); if (e) eye.set(e[0], e[1], e[2]).add(P); else snug.view(eye); return { eye, at: P.clone().add(V(a[0], a[1], a[2])), p: P.clone() }; };
let pickN = num('pick', 0.1);
const go = (name: string) => {
  if (snug && !name.startsWith('snug')) snug.inside(false);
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
  snug?.update(dt, state);
};
const frame = () => { post.render(scene, camera, state, world, 0.5); };
/** Change view, hour, weather and progress without rebuilding: apply('view=launch&t=.7&storm=0&lit=2') */
const apply = (query: string) => {
  const p = new URLSearchParams(query); pickN = Number(p.get('pick') ?? 0.1); const g = (k: string, d: number) => (p.has(k) ? Number(p.get(k)) : d);
  state.dayTime = g('t', 0.36); state.storm = g('storm', 0); state.tide = g('tide', 0); state.finale = g('finale', 0);
  setLit(g('lit', 0));
  if (p.has('byaw')) LIGHT_IDS.forEach((id, i) => { lights[id].yaw = g('byaw', 0) + i * 1.3; });
  S.braziers.forEach((_, i) => world.setBrazier(i, i < g('fires', 0)));
  S.chimes.forEach((_, i) => world.setChimeGlow(i, g('glow', 0)));
  photo = p.has('photo');
  go(p.get('view') ?? 'landing');
  if (p.has('yaw')) { const y = g('yaw', 0) / 57.3, e = g('pitch', 0) / 57.3; camera.lookAt(camera.position.clone().add(V(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)))); }
  camera.fov = g('fov', 55); camera.updateProjectionMatrix();
  if (p.has('wake')) for (const l of (world.object!.userData.climb as { lamps: { lit: boolean }[] }).lamps) l.lit = true;
  t = g('time', 40); step(0.4); if (p.has('wake')) for (let i = 0; i < 12; i++) step(0.4);
  if (p.has('bolt')) { world.object!.userData.strike(); step(0.03); }
  frame();
};
Object.assign(window, { __demo: { apply, views: Object.keys(views), go, state, setLit, step, frame, world, renderer, scene, camera, THREE, uniforms } });
if (still) document.title = 'ready';
else {
  let last = performance.now();
  renderer.setAnimationLoop((now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; controls.update(); step(dt); frame(); document.getElementById('i')!.textContent = `${Math.round(renderer.info.render.triangles / 1000)}k tris ${renderer.info.render.calls} calls`; });
}
