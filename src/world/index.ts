import * as THREE from 'three';
import type { Collider, Ctx, GameState, Sites, Spot, Surface, World } from '../core/types';
import { createIsland, type P3, type PSpot } from './island';
import { Terrain } from './terrain';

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

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const terrain = new Terrain(island, mat, 1, true);
  terrain.object.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!g) return;
    const p = g.getAttribute('position'), c = new Float32Array(p.count * 3), col = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), b = island.biomeAt(x, z);
      col.set({ sea: 0x46605c, seabed: 0x8a7f5a, beach: 0xd9c79a, meadow: 0x6f9148, moor: 0x7b5f6e, rock: 0x77726a, cliff: 0x55534f, summit: 0x8b8a86 }[b]);
      if (island.pathAt(x, z) > 0.4) col.set(0xbfa77a);
      c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  });
  root.add(terrain.object);

  const sea = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x1d5a66, roughness: 0.25, transparent: true, opacity: 0.9 }));
  root.add(sea);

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

  const sun = new THREE.DirectionalLight(0xffe2b8, 2.6), sky = new THREE.HemisphereLight(0xa8c8e8, 0x6b6350, 1.3);
  sun.castShadow = ctx.quality !== 'low';
  root.add(sun, sun.target, sky);
  ctx.scene.add(root);
  ctx.scene.background = new THREE.Color(0x9db8c8);
  ctx.scene.fog = new THREE.FogExp2(0x9db8c8, 0.0011);
  progress(1);

  const skyOut = { sunDirection: new THREE.Vector3(0, 1, 0), sunColor: new THREE.Color(1, 0.88, 0.7), fogColor: new THREE.Color(0x9db8c8) };
  return {
    object: root, sites, colliders, sky: skyOut,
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
    update(_dt: number, state: GameState) {
      sea.position.y = state.tide;
      const a = (state.dayTime - 0.25) * Math.PI * 2;
      skyOut.sunDirection.set(Math.cos(a), Math.sin(a), 0.45).normalize();
      if (skyOut.sunDirection.y < 0) skyOut.sunDirection.multiplyScalar(-1);
      sun.target.position.copy(state.player.position);
      sun.position.copy(state.player.position).addScaledVector(skyOut.sunDirection, 200);
      s.lighthouses.forEach((l, i) => lamps[i].color.setRGB(12, 9, 5).multiplyScalar(0.01 + state.lights[l.id].lit));
      terrain.update(ctx.camera.position);
    },
    dispose() { terrain.dispose(); ctx.scene.remove(root); },
  };
}
