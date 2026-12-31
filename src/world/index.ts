import { Sieve } from './thrift';
import * as THREE from 'three';
import type { Ctx, GameState, Sites, Spot, Surface, World } from '../core/types';
import { createIsland, type P3, type PSpot } from './island';
import { Strand } from './strand';
import { Terrain } from './terrain';
import { Ledges } from './ledges';
import { makeCloudNoise } from './noise3';
import { CloudMap } from './clouds';
import { Atmosphere, shared, tomb as tombLight } from './atmosphere';
import { Grain } from './grain';
import { Mearing, spare } from './mearing';
import { hearth, makeLandTextures, makeWay, shadeLand, wearLand, yardLand, peatLand, makeTerrainMaterial, SunMap } from './land';
import { Beams, Shine, Weather } from './effects';
import { buildPlaces } from './places';
import { makeNoiseTexture } from './noisetex';
import { Plants } from './plants';
import { Sea } from './sea';
import { Sky } from './sky';
import { Seabed } from './seabed';
import { WishingThorn } from './tree';
import { Causeway } from './causeway';
import { Tomb } from './tomb';
import { Climb } from './climb';
import { Stair } from './stair';
import { Lough } from './lough';
import { Cave } from './cave';
import { lee } from '../core/swell';
import { CAVE, fromCave } from './cavern';
import { Wilds } from './wilds';
import { Across } from './across';
import { bedsUniform, findBeds } from './beds';
import { Eighth } from './eighth';
import { EIGHTH } from './plots';
import { Feel, gustAt } from './underfoot';
import { Week, type Left } from './week';
import { Stones } from './stones';
import { Friel, type Clue, type Stage } from './friel';
import { Hold } from './hold';
import { Cover } from './cover';
import type { Look } from './looks';
import { Burst } from './burst';
import { findPlots } from './plots';
import { Mainland } from './mainland/index';
type MainSites = NonNullable<World['mainland']>['sites'];

const v3 = (p: P3) => new THREE.Vector3(p.x, p.y, p.z);
const spot = (s: PSpot): Spot => ({ position: v3(s.position), yaw: s.yaw });
const pause = () => new Promise<void>((r) => setTimeout(r, 0));

/** The whole island: land, sea, sky, weather, plants and everything built on it. */
export async function create(ctx: Ctx, progress: (p: number) => void = () => {}): Promise<World & { inCave(x: number, z: number): number; condy(on: boolean): void; coverAt(x: number, z: number): number; look(name: Look | null, seconds?: number): Look | null }> {
  progress(0.02);
  await pause();
  const island = createIsland((n) => ctx.rng(`world/${n}`));
  progress(0.5);
  await pause();

  const root = new THREE.Group(), isle = new THREE.Group();
  root.name = 'world'; isle.name = 'island';
  /** What is under her feet now: the island, or the mainland while she is there */
  let here: { heightAt(x: number, z: number): number; heathAt(x: number, z: number): number } = island, main: Mainland | null = null, away = false;
  const s = island.sites;
  const sites: Sites = {
    landing: spot(s.landing),
    lighthouses: s.lighthouses.map((l) => ({
      ...spot(l), id: l.id, base: v3(l.base), lamp: v3(l.lamp), gallery: spot(l.gallery), radius: l.radius,
    })),
    braziers: s.braziers.map((b) => ({ ...spot(b), bowl: v3(b.bowl), plain: b.plain })),
    pages: s.pages.map(spot), shards: s.shards.map(spot),
    chimes: s.chimes.map((c) => ({ ...spot(c), top: v3(c.top) })),
    launch: spot(s.launch),
    pitch: s.pitch && { ...spot(s.pitch), length: s.pitch.length, width: s.pitch.width },
    paths: s.paths.map((p) => ({ from: p.from, to: p.to, points: p.points.map(v3) })),
  };
  if (s.field) (sites as Sites & { field?: Spot }).field = spot(s.field);
  if (s.alley) sites.alley = spot(s.alley);
  if (s.cottage) (sites as Sites & { cottage?: Spot }).cottage = spot(s.cottage);
  if (s.causeway) Object.assign(sites, { causeway: { ...spot(s.causeway), tip: v3(s.causeway.tip), crag: v3(s.causeway.crag) } });
  if (s.tomb) Object.assign(sites, { tomb: { ...spot(s.tomb), chamber: v3(s.tomb.chamber) } });
  if (s.lough) Object.assign(sites, { lough: { centre: v3(s.lough.centre), radius: s.lough.radius, level: s.lough.level, shore: spot(s.lough.shore), fall: v3(s.lough.fall) } });
  lee.x = s.cave ? s.cave.mouth.position.x : 1e6; lee.z = s.cave ? s.cave.mouth.position.z : 1e6;
  if (s.cave) Object.assign(sites, { cave: { mouth: spot(s.cave.mouth), middle: v3(s.cave.middle), beach: spot(s.cave.beach), radius: s.cave.radius, level: s.cave.level } });
  shared.tNoise.value = makeNoiseTexture(ctx.rng('world/noise'));
  const atmosphere = new Atmosphere(ctx, sites.lighthouses.map((l) => l.lamp));
  const tex = makeLandTextures(island);
  shared.tHeight.value = tex.tHeight.value;
  const sunMap = new SunMap(ctx.renderer, tex, ctx.quality === 'low' ? 256 : 512, ctx.quality === 'low' ? 26 : 44);
  progress(0.65);
  await pause();
  const grain = new Grain(ctx.renderer, ctx.quality);
  tex.tGrain = grain.tGrain; tex.tGrainN = grain.tGrainN;
  const way = makeWay(island), terrain = new Terrain(island, makeTerrainMaterial(tex, false, ctx.quality === 'low', null, way), ctx.quality === 'low' ? 0.45 : ctx.quality === 'medium' ? 0.8 : 1, true, island.cave && makeTerrainMaterial(tex, true, ctx.quality === 'low', null, way));
  const ledges = new Ledges(ctx, island, terrain.material, (nodes, by) => terrain.sink(nodes, by));
  isle.add(terrain.object, ledges.object);
  root.add(isle);
  const heap = makeCloudNoise(ctx.rng('world/clouds'), ctx.quality === 'low' ? 32 : 64);
  const clouds = ctx.quality === 'high' ? new CloudMap(ctx.renderer, 1536, 64, 42, 4, heap)
    : ctx.quality === 'medium' ? new CloudMap(ctx.renderer, 768, 32, 30, 3, heap) : new CloudMap(ctx.renderer, 512, 32, 22, 2, heap);
  const sky = new Sky(clouds.uniforms, ctx.quality === 'low' ? 36 : ctx.quality === 'medium' ? 42 : 48);
  const sea = new Sea(tex, clouds.uniforms, ctx.quality, ctx.uniforms.uLantern);
  let lastDay = -1, lastStorm = 0;
  const plants = new Plants(ctx, tex, (x, z) => here.heathAt(x, z), (x, z) => here.heightAt(x, z));
  root.add(sky.object, sea.object, plants.object);
  progress(0.8);
  await pause();

  const places = buildPlaces(ctx, island);
  const seabed = new Seabed(ctx, island, places.material, places.colliders);
  const thorn = new WishingThorn(ctx, island, places.material, places.colliders);
  const climb = new Climb(ctx, island, places.material, places.colliders);
  const stair = new Stair(ctx, island, places.material, places.colliders);
  const causeway = new Causeway(ctx, island, places.colliders);
  const tomb = new Tomb(ctx, island, places.material, places.colliders);
  const lough = new Lough(ctx, island, places.material, places.colliders, tex, clouds.uniforms);
  const cave = new Cave(ctx, island, places.material, places.colliders, tex), roof = island.cave && fromCave(island.cave, CAVE.holeU, CAVE.holeW);
  // last, so it can keep clear of everything placed before it
  const wilds = new Wilds(ctx, island, places.material, places.colliders, [
    { x: thorn.position.x, z: thorn.position.z, r: 9 }, { x: climb.eye.x, z: climb.eye.z, r: 7 }, ...climb.lamps.map((l) => ({ x: l.x, z: l.z, r: 1.6 })),
    ...(roof ? [{ ...roof, r: island.cave!.lip + 2 }] : []),
  ], thorn.stands ? thorn.position : null);
  shadeLand(tex, wilds.shade);
  wearLand(tex, [...places.spots.steps, ...places.spots.keepers, ...(sites.cottage ? [{ x: sites.cottage.position.x, z: sites.cottage.position.z }] : [])], wilds.gates);
  const beds = findBeds(island, places.colliders); bedsUniform(beds).forEach((v, k) => tex.uBeds.value[k].set(...v));
  progress(0.93);
  await pause();
  const beams = new Beams(tex, ctx.quality === 'high' ? 16 : ctx.quality === 'medium' ? 11 : 7);
  const weather = new Weather(ctx, tex, atmosphere, (x, z) => here.heightAt(x, z));
  const strand = new Strand(ctx, island, places.material, places.colliders);
  const week = new Week(ctx, island, places.material, places.colliders, places, wilds.groves), shine = new Shine(ctx, island, [...(week.bowl ? [{ ...week.bowl, size: 0.8 }] : [{ x: 0, y: -900, z: 0, size: 0.8 }]), ...(week.harbour ? [{ ...week.harbour, size: 0 }] : [])]);
  // what the murder needs, on ground that nothing else has a use for
  const plots = findPlots(island, places.colliders, week.others(beds)), friel = new Friel(ctx, island, week, places.material, places.colliders, places, plots, tex), hold = new Hold(ctx, island, week, places.colliders, plots);
  Object.assign(sites, { farField: friel.farField, keel: friel.keel, lockup: hold.site });
  const eighth = plots.goal && new Eighth(ctx, island, plots.goal, places.material, places.colliders, places.home);
  if (eighth) { isle.add(eighth.object); wilds.clear(plots.goal!, EIGHTH.x + 2.6, EIGHTH.z + 2.4); wearLand(tex, [eighth.door], []); root.userData.grainne = eighth.door; }
  if (sites.farField) { const v = island.ruins.find((q) => q.kind === 'village'); atmosphere.hollow = sites.farField.position.y; if (v) atmosphere.thin = Math.min(1, Math.max(0.5, 14 / Math.max(1, atmosphere.hollow + 12 - v.position.y))); }
  const blue = places.spots.steps[1];
  if (blue) sites.una = { position: new THREE.Vector3(blue.x, blue.y, blue.z), yaw: blue.yaw };
  const yellow = places.spots.steps[0];
  if (yellow) sites.nora = { position: new THREE.Vector3(yellow.x, yellow.y, yellow.z), yaw: yellow.yaw };
  if (plots.far) wilds.clear(plots.far, 12.4, 10); if (plots.lockup) wilds.clear(plots.lockup, 6, 4.6);
  week.show();
  // the ground itself, once everybody's place on it is known
  let mearing: Mearing;
  { const q = island.ruins.find((p) => p.kind === 'village'), cuts = week.marks.filter((m) => m.name.startsWith('turf')); if (q) yardLand(tex, { x: q.position.x, z: q.position.z, yaw: q.yaw });
    const keep = [
      ...island.ruins.map((p) => ({ x: p.position.x, z: p.position.z, r: p.radius + (p.kind === 'village' || p.kind === 'croft' || p.kind === 'pub' ? 14 : 3) })), ...sites.lighthouses.map((l) => ({ x: l.base.x, z: l.base.z, r: 15 })),
      ...[sites.launch, ...sites.pages, ...sites.shards, ...sites.braziers].map((p) => ({ x: p.position.x, z: p.position.z, r: 5 })), ...week.others(beds), ...(eighth ? [{ x: plots.goal!.x, z: plots.goal!.z, r: 15 }] : []),
      ...(plots.far ? [{ x: plots.far.x, z: plots.far.z, r: 26 }] : []), ...(plots.lockup ? [{ x: plots.lockup.x, z: plots.lockup.z, r: 14 }] : []),
    ];
    root.userData.peat = peatLand(tex, island, q ? q.position : null, keep, cuts);
    const free = spare(sites.paths.map((p) => p.points), 9, places.colliders, keep);
    mearing = new Mearing({ heightAt: island.heightAt, slopeAt: island.slopeAt, box: [-620, 620, -620, 620], from: 9, to: 66, metres: 4600, rocks: 46, steep: 0.17,
      free: (x, z, r) => island.pitchAt(x, z) > 10 && island.fieldAt(x, z) > 8 && island.loughAt(x, z) > 9 && island.caveAt(x, z) > 8 && !island.strandAt(x, z) && free(x, z, r) }, (n) => ctx.rng(`world/${n}`), tex, places.material, places.colliders, ctx.quality); }
  const pier = island.ruins.find((q) => q.kind === 'pier'), burst = new Burst(pier ? { x: pier.position.x, z: pier.position.z, yaw: pier.yaw } : null, ctx.quality); isle.add(burst.object);
  let cover: Cover | null = null;
  const across = new Across(ctx.quality); isle.add(across.object);
  isle.add(places.object, seabed.object, thorn.object, climb.object, stair.object, causeway.object, tomb.object, lough.object, cave.object, wilds.object, strand.object, week.object, beams.object, shine.object, mearing.object);
  const stones = ctx.quality === 'low' ? null : new Stones(ctx, isle, places.near, places.twin); if (stones) isle.add(stones.mesh);
  root.add(weather.object);
  root.add(atmosphere.sun, atmosphere.sun.target, atmosphere.hemi);
  root.userData.thorn = { position: thorn.position, from: thorn.from };
  root.userData.heath = island.heathAt;
  root.userData.climb = climb;
  root.userData.wilds = wilds;
  root.userData.week = week; root.userData.stones = stones;
  root.userData.mearing = mearing;
  root.userData.burning = () => shine.burning();
  root.userData.beds = beds;
  root.userData.condy = friel.boat;
  root.userData.hold = hold;
  root.userData.tomb = tomb;
  root.userData.lough = lough;
  root.userData.cave = cave;
  root.userData.moods = atmosphere.moods;
  root.userData.looks = atmosphere.looks;
  root.userData.squalls = atmosphere.squalls;
  root.userData.ruins = island.ruins;
  // where music might be heard from, and where a door stands open
  { const q = island.ruins.find((p) => p.kind === 'pub'); if (q) root.userData.pub = { x: q.position.x, y: q.position.y, z: q.position.z, yaw: q.yaw }; }
  root.userData.spots = places.spots;
  root.userData.groves = wilds.groves;
  // for the sound of her legs and of the wind on the water: underfoot(x, z) and gustAt(x, z), see underfoot.ts
  { let feel: Feel | null = null; root.userData.underfoot = (x: number, z: number) => (feel ??= new Feel(island, tex, wilds.fronds, way)).at(x, z, away); root.userData.gustAt = gustAt; }
  root.userData.beside = (x: number, z: number) => (away ? null : (cover ??= new Cover(island, isleSolid, wilds.thickets, plots.far)).beside(x, z));
  root.userData.strike = () => weather.strikeNow();
  root.userData.steady = (on: boolean) => (weather.calm = on);
  ctx.scene.add(root);
  progress(1);

  // the mainland's places are known from the start; the rest of it is made when she first sets out for it
  const own = { tHeight: tex.tHeight.value, tGround: tex.tGround.value, tSplat: tex.tSplat.value, uPitch: tex.uPitch.value, uPitchSize: tex.uPitchSize.value, uField: tex.uField.value, uBeds: tex.uBeds.value, uFar: tex.uFar.value }, leeOf = { x: lee.x, z: lee.z };
  const change = (t: { [K in keyof typeof own]: { value: (typeof own)[K] } } | null) => {
    const to = t ? { tHeight: t.tHeight.value, tGround: t.tGround.value, tSplat: t.tSplat.value, uPitch: t.uPitch.value, uPitchSize: t.uPitchSize.value, uField: t.uField.value, uBeds: t.uBeds.value, uFar: t.uFar.value } : own;
    tex.tHeight.value = to.tHeight; tex.tGround.value = to.tGround; tex.tSplat.value = to.tSplat; tex.uPitch.value = to.uPitch; tex.uPitchSize.value = to.uPitchSize; tex.uField.value = to.uField; tex.uBeds.value = to.uBeds; tex.uFar.value = to.uFar;
    shared.tHeight.value = to.tHeight;
  };
  const isleSolid = places.colliders.slice(), sieve = ctx.quality === 'low' ? new Sieve() : null;

  return {
    object: root, sites, colliders: places.colliders, sky: atmosphere.sky,
    heightAt: (x, z) => here.heightAt(x, z), biomeAt: (x, z) => (away ? main!.map.biomeAt(x, z) : island.biomeAt(x, z)),
    get where() { return away ? 'mainland' as const : 'island' as const; },
    get mainland() { return main ? { sites: main.sites as MainSites, road: main.road, burn: main.map.burn, climb: main.climb, doors: main.doors, mearing: main.mearing } : undefined; },
    async travel(to) {
      if (to === 'mainland' && !main) { main = new Mainland(ctx, tex); root.add(main.object); }
      const go = to === 'mainland';
      if (go === away) return;
      away = go; here = go ? main! : island; atmosphere.gulf = go ? 0.055 : 0;
      change(go ? main!.tex : null);
      isle.visible = !go; if (main) main.object.visible = go;
      lee.x = go ? 1e6 : leeOf.x; lee.z = go ? 1e6 : leeOf.z;
      // the list keeps its place and changes what is in it, since others hold on to it
      const list = places.colliders; if (go) isleSolid.splice(0, isleSolid.length, ...list);
      list.splice(0, list.length, ...(go ? main!.colliders : isleSolid));
      lastDay = -1;
      if (go) await ctx.renderer.compileAsync(root, ctx.camera, ctx.scene);
    },
    surfaceAt(x, z): Surface {
      if (away) return main!.surfaceAt(x, z);
      if (cave.inside(x, z) > 0.05) return island.heightAt(x, z) < 0 ? 'water' : 'shingle';
      if (x > 880) return 'rock'; // the flags of the pub's own room
      const b = island.biomeAt(x, z), h = island.heightAt(x, z);
      if (island.pierAt(x, z)) return 'rock';
      if (b === 'sea' || island.loughAt(x, z) < -0.7) return 'water';
      if (b === 'seabed' || b === 'beach') return h > 2.6 ? 'shingle' : 'sand';
      if (b === 'rock' || b === 'cliff') return 'rock';
      if (island.pathAt(x, z) > 0.45) return 'shingle';
      return b === 'moor' ? 'heather' : b === 'summit' ? 'rock' : 'grass';
    },
    setBrazier(i, lit) { shine.setBrazier(i, lit); },
    leave(what: Left | 'week', on: boolean) { week.set(what, on); },
    look(name: Look | null, seconds = 12) { const was = atmosphere.looks.now; if (name === was) return was; atmosphere.looks.set(name, seconds); if (seconds <= 0) lastDay = -1; return was; },
    farField(stage: Stage) { friel.set(stage); },
    taken(clue: Clue) { friel.taken(clue); },
    rubbed(k: number) { friel.rubbed(k); },
    lockup(inside: boolean, shut = true) { hold.set(inside, shut); },
    cellDoor(open: number, up: number) { hold.swing(open, up); },
    coverAt(x: number, z: number) { return away ? 0 : (cover ??= new Cover(island, isleSolid, wilds.thickets, plots.far)).at(x, z); },
    condy(on: boolean) { friel.port(on); },
    setChimeGlow(i, g) { shine.setChime(i, g); },
    inCave: (x, z) => (away ? main!.inside(x, z) : cave.inside(x, z)),
    update(dt: number, state: GameState) {
      sieve?.update(dt, ctx.scene, ctx.camera.position);
      if (away) {
        hearth.value.w = 0;
        const cavesNear = main!.where(state.player.position, ctx.camera.position);
        tombLight.here = tombLight.on = false;
        atmosphere.update(dt, state);
        // no lamps, no sea cave
        const A = shared.uAtm.value; for (let i = 0; i < 5; i++) { A[(11 + i) * 4 + 3] = 0; atmosphere.lampPower[i] = 0; }
        A[47 * 4 + 1] = cavesNear; A[24 * 4] = 0.6;
        plants.object.visible = main!.inside(ctx.camera.position.x, ctx.camera.position.z) < 0.9;
        sunMap.update(atmosphere.sky.sunDirection);
        const jump = Math.abs(state.dayTime - lastDay);
        if (lastDay < 0 || jump > 0.03 || Math.abs(state.storm - lastStorm) > 0.25) clouds.prime(); else clouds.update(jump > dt * 0.004);
        lastDay = state.dayTime; lastStorm = state.storm;
        plants.update(state);
        sea.update(ctx.camera.position, state.storm);
        weather.update(dt, state);
        main!.update(ctx.camera.position, state);
        return;
      }
      cave.where(state);
      tomb.update(dt, state, ctx.camera.position);
      lough.update(state, ctx.camera.position);
      atmosphere.update(dt, state);
      cave.update(dt, state, ctx.camera.position, atmosphere.sky.sunDirection);
      // From the back of the cave nothing that grows on the island can be seen.
      plants.object.visible = wilds.object.visible = cave.inside(ctx.camera.position.x, ctx.camera.position.z) < 0.9;
      sunMap.update(atmosphere.sky.sunDirection);
      const jump = Math.abs(state.dayTime - lastDay);
      if (lastDay < 0 || jump > 0.03 || Math.abs(state.storm - lastStorm) > 0.25) clouds.prime(); else clouds.update(jump > dt * 0.004);
      lastDay = state.dayTime;
      lastStorm = state.storm;
      plants.update(state);
      wilds.update();
      strand.update(ctx.camera.position);
      ledges.update(ctx.camera.position);
      sea.update(ctx.camera.position, state.storm);
      for (let i = 0; i < 5; i++) places.glow.value[i] = atmosphere.lampPower[i];
      const last = state.lights[sites.lighthouses[4].id].lit;
      if (week.on) { // 1980: the fires are lit by the story, not by the lamps
        const w = week.left; for (let i = 0; i < 5; i++) places.home.value[i] = i === 4 || w.music || (i !== 2 && w.smoke) ? 1 : 0; // Nóra's, then hers, and the last of them on the big night
        places.mend(true, w.smoke, false);
      } else { for (let i = 0; i < 5; i++) places.home.value[i] = i === 3 ? last : state.lights[sites.lighthouses[i].id].lit; places.mend(last > 0.5); }
      shine.setFire(0, week.on && week.left.fire); shine.setFire(1, week.on && week.left.light);
      week.update(state); friel.update(state); hold.update(state, ctx.camera.position); places.pierLamp.visible = !week.on; across.object.visible = week.on;
      places.yule(!!state.christmas);
      climb.update(dt, state); week.spill();
      stair.update(ctx.camera.position.x, ctx.camera.position.z);
      seabed.update(state.tide);
      thorn.update(ctx.camera.position);
      for (let i = 0; i < 4; i++) {
        // the marks wake as you come near, and flare when rung
        const c = sites.chimes[i].top, d = Math.hypot(c.x - state.player.position.x, c.z - state.player.position.z);
        places.glow.value[5 + i] = 0.10 + 0.55 * Math.max(0, Math.min(1, (16 - d) / 12)) + 1.7 * shine.chime(i);
      }
      beams.update(ctx.camera.position);
      shine.update(dt, atmosphere, state.time);
      shine.near(ctx.camera.position, hearth.value);
      burst.update(state.storm);
      weather.update(dt, state);
      terrain.update(ctx.camera.position);
      stones?.update(ctx.camera.position); // after the days have shown or hidden their walls
    },
    dispose() { stones?.dispose(); mearing.dispose(); eighth?.dispose(); main?.dispose(); way.tWay.value.dispose(); burst.dispose(); across.dispose(); grain.dispose(); terrain.dispose(); ledges.dispose(); sky.dispose(); seabed.dispose(); thorn.dispose(); climb.dispose(); stair.dispose(); causeway.dispose(); tomb.dispose(); lough.dispose(); cave.dispose(); wilds.dispose(); week.dispose(); sea.dispose(); plants.dispose(); places.dispose(); beams.dispose(); shine.dispose(); weather.dispose(); sunMap.dispose(); clouds.dispose(); ctx.scene.remove(root); },
  };
}
