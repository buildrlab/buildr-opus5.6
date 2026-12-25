import * as THREE from 'three';
import type { Ctx, GameState, Sites, Spot, Surface, World } from '../core/types';
import { createIsland, type P3, type PSpot } from './island';
import { Strand } from './strand';
import { Terrain } from './terrain';
import { makeCloudNoise } from './noise3';
import { CloudMap } from './clouds';
import { Atmosphere, shared } from './atmosphere';
import { Grain } from './grain';
import { makeLandTextures, shadeLand, makeTerrainMaterial, SunMap } from './land';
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
import { Week, type Left } from './week';

const v3 = (p: P3) => new THREE.Vector3(p.x, p.y, p.z);
const spot = (s: PSpot): Spot => ({ position: v3(s.position), yaw: s.yaw });
const pause = () => new Promise<void>((r) => setTimeout(r, 0));

/** The whole island: land, sea, sky, weather, plants and everything built on it. */
export async function create(ctx: Ctx, progress: (p: number) => void = () => {}): Promise<World & { inCave(x: number, z: number): number }> {
  progress(0.02);
  await pause();
  const island = createIsland((n) => ctx.rng(`world/${n}`));
  progress(0.5);
  await pause();

  const root = new THREE.Group();
  root.name = 'world';
  const s = island.sites;
  const sites: Sites = {
    landing: spot(s.landing),
    lighthouses: s.lighthouses.map((l) => ({
      ...spot(l), id: l.id, base: v3(l.base), lamp: v3(l.lamp), gallery: spot(l.gallery), radius: l.radius,
    })),
    braziers: s.braziers.map((b) => ({ ...spot(b), bowl: v3(b.bowl) })),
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
  const terrain = new Terrain(island, makeTerrainMaterial(tex, false, ctx.quality === 'low'), ctx.quality === 'low' ? 0.45 : ctx.quality === 'medium' ? 0.8 : 1, true, island.cave && makeTerrainMaterial(tex, true, ctx.quality === 'low'));
  root.add(terrain.object);
  const heap = makeCloudNoise(ctx.rng('world/clouds'), ctx.quality === 'low' ? 32 : 64);
  const clouds = ctx.quality === 'high' ? new CloudMap(ctx.renderer, 1536, 64, 42, 4, heap)
    : ctx.quality === 'medium' ? new CloudMap(ctx.renderer, 768, 32, 30, 3, heap) : new CloudMap(ctx.renderer, 512, 32, 22, 2, heap);
  const sky = new Sky(clouds.uniforms, ctx.quality === 'low' ? 36 : ctx.quality === 'medium' ? 42 : 48);
  const sea = new Sea(tex, clouds.uniforms, ctx.quality, ctx.uniforms.uLantern);
  let lastDay = -1, lastStorm = 0;
  const plants = new Plants(ctx, tex, island.heathAt, island.heightAt);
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
  progress(0.93);
  await pause();
  const beams = new Beams(tex, ctx.quality === 'high' ? 16 : ctx.quality === 'medium' ? 11 : 7);
  const weather = new Weather(ctx, tex, atmosphere, island.heightAt);
  const strand = new Strand(ctx, island, places.material, places.colliders);
  const week = new Week(ctx, island, places.material, places.colliders, places, wilds.groves), shine = new Shine(ctx, island, [...(week.bowl ? [{ ...week.bowl, size: 0.8 }] : [{ x: 0, y: -900, z: 0, size: 0.8 }]), ...(week.harbour ? [{ ...week.harbour, size: 0 }] : [])]);
  root.add(places.object, seabed.object, thorn.object, climb.object, stair.object, causeway.object, tomb.object, lough.object, cave.object, wilds.object, strand.object, week.object, beams.object, shine.object, weather.object);
  root.add(atmosphere.sun, atmosphere.sun.target, atmosphere.hemi);
  root.userData.thorn = { position: thorn.position, from: thorn.from };
  root.userData.heath = island.heathAt;
  root.userData.climb = climb;
  root.userData.wilds = wilds;
  root.userData.week = week;
  root.userData.tomb = tomb;
  root.userData.lough = lough;
  root.userData.cave = cave;
  root.userData.moods = atmosphere.moods;
  root.userData.ruins = island.ruins;
  // where music might be heard from, and where a door stands open
  { const q = island.ruins.find((p) => p.kind === 'pub'); if (q) root.userData.pub = { x: q.position.x, y: q.position.y, z: q.position.z, yaw: q.yaw }; }
  root.userData.spots = places.spots;
  root.userData.groves = wilds.groves;
  root.userData.strike = () => weather.strikeNow();
  ctx.scene.add(root);
  progress(1);

  return {
    object: root, sites, colliders: places.colliders, sky: atmosphere.sky,
    heightAt: island.heightAt, biomeAt: island.biomeAt,
    surfaceAt(x, z): Surface {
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
    setChimeGlow(i, g) { shine.setChime(i, g); },
    inCave: (x, z) => cave.inside(x, z),
    update(dt: number, state: GameState) {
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
      sea.update(ctx.camera.position, state.storm);
      for (let i = 0; i < 5; i++) places.glow.value[i] = atmosphere.lampPower[i];
      const last = state.lights[sites.lighthouses[4].id].lit;
      if (week.on) { // 1980: the fires are lit by the story, not by the lamps
        const w = week.left; for (let i = 0; i < 5; i++) places.home.value[i] = i === 3 ? (w.music ? 1 : 0) : w.smoke || w.music ? 1 : 0;
        places.mend(true, w.smoke, false);
      } else { for (let i = 0; i < 5; i++) places.home.value[i] = i === 3 ? last : state.lights[sites.lighthouses[i].id].lit; places.mend(last > 0.5); }
      shine.setFire(0, week.on && week.left.fire); shine.setFire(1, week.on && week.left.light);
      week.update(state); places.pierLamp.visible = !week.on;
      places.yule(!!state.christmas);
      climb.update(dt, state);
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
      weather.update(dt, state);
      terrain.update(ctx.camera.position);
    },
    dispose() { grain.dispose(); terrain.dispose(); sky.dispose(); seabed.dispose(); thorn.dispose(); climb.dispose(); stair.dispose(); causeway.dispose(); tomb.dispose(); lough.dispose(); cave.dispose(); wilds.dispose(); week.dispose(); sea.dispose(); plants.dispose(); places.dispose(); beams.dispose(); shine.dispose(); weather.dispose(); sunMap.dispose(); clouds.dispose(); ctx.scene.remove(root); },
  };
}
