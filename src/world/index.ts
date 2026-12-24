import * as THREE from 'three';
import type { Collider, Ctx, GameState, Sites, Spot, Surface, World } from '../core/types';
import { createIsland, type P3, type PSpot } from './island';
import { Terrain } from './terrain';
import { CloudMap } from './clouds';
import { Atmosphere, shared } from './atmosphere';
import { makeLandTextures, makeTerrainMaterial, SunMap } from './land';
import { makeNoiseTexture } from './noisetex';
import { Plants } from './plants';
import { Sea } from './sea';
import { Sky } from './sky';

const v3 = (p: P3) => new THREE.Vector3(p.x, p.y, p.z);
const spot = (s: PSpot): Spot => ({ position: v3(s.position), yaw: s.yaw });
const pause = () => new Promise<void>((r) => setTimeout(r, 0));

/** ROUGH first version: shapes and sites are final, looks are placeholders. */
export async function create(ctx: Ctx, progress: (p: number) => void = () => {}): Promise<World> {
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
    paths: s.paths.map((p) => ({ from: p.from, to: p.to, points: p.points.map(v3) })),
  };
  const colliders: Collider[] = [];

  shared.tNoise.value = makeNoiseTexture(ctx.rng('world/noise'));
  const atmosphere = new Atmosphere(ctx, sites.lighthouses.map((l) => l.lamp));
  const tex = makeLandTextures(island);
  const sunMap = new SunMap(ctx.renderer, tex, ctx.quality === 'low' ? 256 : 512, ctx.quality === 'low' ? 26 : 44);
  progress(0.65);
  await pause();
  const terrain = new Terrain(island, makeTerrainMaterial(tex), ctx.quality === 'low' ? 0.45 : ctx.quality === 'medium' ? 0.8 : 1, ctx.quality !== 'low');
  root.add(terrain.object);
  const clouds = ctx.quality === 'high' ? new CloudMap(ctx.renderer, 1024, 32, 30, 4)
    : ctx.quality === 'medium' ? new CloudMap(ctx.renderer, 768, 32, 22, 3) : new CloudMap(ctx.renderer, 512, 32, 16, 2);
  const sky = new Sky(clouds.uniforms);
  const sea = new Sea(tex, clouds.uniforms, ctx.quality);
  let lastDay = -1;
  const plants = new Plants(ctx, tex);
  root.add(sky.object, sea.object, plants.object);
  progress(0.8);
  await pause();

  const white = new THREE.MeshLambertMaterial({ color: 0xf0ece0 }), stone = new THREE.MeshLambertMaterial({ color: 0x6d6a66 });
  const lamps: THREE.MeshBasicMaterial[] = [];
  for (const l of s.lighthouses) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(l.radius * 0.7, l.radius, l.tower, 24), white);
    t.position.set(l.base.x, l.base.y + l.tower / 2, l.base.z);
    t.castShadow = true;
    const g = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.3, 24), stone);
    g.position.set(l.base.x, l.base.y + l.tower - 0.15, l.base.z);
    const lm = new THREE.MeshBasicMaterial({ color: 0x222222 });
    lamps.push(lm);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2.4, 12), lm);
    lamp.position.set(l.lamp.x, l.lamp.y, l.lamp.z);
    root.add(t, g, lamp);
    colliders.push({ kind: 'cylinder', x: l.base.x, z: l.base.z, r: l.radius, y0: l.base.y - 1, y1: l.base.y + l.tower });
    colliders.push({ kind: 'cylinder', x: l.base.x, z: l.base.z, r: 1.6, y0: l.base.y + l.tower, y1: l.lamp.y + 2 });
  }
  const fires = s.braziers.map((b) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.35, 0.8, 10), stone);
    m.position.set(b.bowl.x, b.bowl.y - 0.4, b.bowl.z);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.4, 0.6) }));
    f.position.set(b.bowl.x, b.bowl.y + 0.4, b.bowl.z);
    f.visible = false;
    root.add(m, f);
    return f;
  });
  const chimeMats = s.chimes.map((c) => {
    const base = island.heightAt(c.top.x, c.top.z);
    const m = new THREE.MeshStandardMaterial({ color: 0x77787c, emissive: 0x55ddff, emissiveIntensity: 0 });
    const q = new THREE.Mesh(new THREE.BoxGeometry(0.9, c.top.y - base + 0.4, 0.5), m);
    q.position.set(c.top.x, (c.top.y + base) / 2, c.top.z);
    q.rotation.y = c.yaw;
    root.add(q);
    colliders.push({ kind: 'cylinder', x: c.top.x, z: c.top.z, r: 0.6, y0: base - 1, y1: c.top.y + 0.2 });
    return m;
  });
  for (const q of island.ruins) {
    if (q.radius < 4) continue;
    const m = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 0.6), stone);
    const x = q.position.x + Math.cos(q.yaw) * q.radius * 0.6, z = q.position.z - Math.sin(q.yaw) * q.radius * 0.6;
    const y = island.heightAt(x, z);
    m.position.set(x, y + 0.9, z);
    m.rotation.y = q.yaw;
    root.add(m);
    colliders.push({ kind: 'box', x, z, hx: 1.5, hz: 0.3, yaw: q.yaw, y0: y - 1, y1: y + 1.9 });
  }

  root.add(atmosphere.sun, atmosphere.sun.target, atmosphere.hemi);
  ctx.scene.add(root);
  progress(1);

  return {
    object: root, sites, colliders, sky: atmosphere.sky,
    heightAt: island.heightAt, biomeAt: island.biomeAt,
    surfaceAt(x, z): Surface {
      const b = island.biomeAt(x, z), h = island.heightAt(x, z);
      if (b === 'sea') return 'water';
      if (b === 'seabed' || b === 'beach') return h > 2.6 ? 'shingle' : 'sand';
      if (b === 'rock' || b === 'cliff') return 'rock';
      if (island.pathAt(x, z) > 0.45) return 'shingle';
      return b === 'moor' ? 'heather' : b === 'summit' ? 'rock' : 'grass';
    },
    setBrazier(i, lit) { if (fires[i]) fires[i].visible = lit; },
    setChimeGlow(i, g) { if (chimeMats[i]) chimeMats[i].emissiveIntensity = g * 3; },
    update(dt: number, state: GameState) {
      atmosphere.update(dt, state);
      sunMap.update(atmosphere.sky.sunDirection);
      const jump = Math.abs(state.dayTime - lastDay);
      if (lastDay < 0 || jump > 0.03) clouds.prime(); else clouds.update(jump > dt * 0.004);
      lastDay = state.dayTime;
      plants.update(state);
      sea.update(ctx.camera.position);
      s.lighthouses.forEach((l, i) => lamps[i].color.setRGB(12, 9, 5).multiplyScalar(0.01 + state.lights[l.id].lit));
      terrain.update(ctx.camera.position);
    },
    dispose() { terrain.dispose(); sky.dispose(); sea.dispose(); plants.dispose(); sunMap.dispose(); clouds.dispose(); ctx.scene.remove(root); },
  };
}
