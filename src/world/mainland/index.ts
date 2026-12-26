import * as THREE from 'three';
import type { Collider, Ctx, GameState, Spot, Surface, World } from '../../core/types';
import { N, type Island, type PSpot } from '../island';
import { makeBuiltMaterial } from '../build';
import { Stones } from '../stones';
import { Wilds } from '../wilds';
import { Caves } from './caves';
import { Far } from './far';
import { Homes } from './homes';
import { Quay, slipAt } from './quay';
import { dress, inPins } from './dress';
import { Mearing, spare } from '../mearing';
import { Cotton, trail } from './trail';
import { Gulf } from './gulf';
import { makeLandTextures, shadeLand, makeTerrainMaterial, type LandTextures } from '../land';
import { Terrain } from '../terrain';
import { createMainland, type MainlandMap } from './map';

const spot = (s: PSpot): Spot => ({ position: new THREE.Vector3(s.position.x, s.position.y, s.position.z), yaw: s.yaw });

/** South-west Donegal, which takes its turn where the island stands. Made on the first visit. */
export class Mainland {
  readonly object = new THREE.Group();
  readonly map: MainlandMap = createMainland();
  readonly colliders: Collider[] = [];
  readonly tex: LandTextures;
  readonly sites: Record<string, Spot> = {};
  readonly road: THREE.Vector3[]; readonly climb: THREE.Vector3[];
  readonly home = { value: [1, 1, 1, 1, 1] };
  private built: THREE.MeshLambertMaterial; private stones: Stones | null = null; private wilds: Wilds; private caves: Caves; readonly quay: Quay; readonly homes: Homes; private far: Far; private cotton: Cotton; private gulf: Gulf;
  readonly mearing: Mearing;
  private terrain: Terrain; private tar: { value: THREE.DataTexture };

  constructor(ctx: Ctx, tex: LandTextures) {
    const m = this.map, low = ctx.quality === 'low', as = { heights: m.heights, splat: m.splat, sites: {} } as unknown as Island;
    const glow = { value: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] }; const near = { value: new THREE.Vector4() }; this.built = makeBuiltMaterial(glow, this.home, near);
    for (const [k, s] of Object.entries(m.sites)) this.sites[k] = spot(s);
    this.road = m.glen.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    this.tex = makeLandTextures(as); this.tex.uFar.value[1].z = 1; // blanket bog on the high ground
    const t = new THREE.DataTexture(m.tar as never, N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.tar = { value: t };
    // the island's own slots, whose contents are changed over on the way, so everything already drawn from them goes on working
    this.terrain = new Terrain(as, makeTerrainMaterial(tex, false, low, { tTar: this.tar }), low ? 0.45 : ctx.quality === 'medium' ? 0.8 : 1, true);
    // the island's own planting, with a layout for this side
    const far = { x: 9e3, y: 0, z: 9e3 }, none = { position: far, yaw: 0 }, off = () => 1e3;
    const land = { ...as, ...m, pitchAt: off, fieldAt: off, loughAt: off, caveAt: off, strandAt: () => false, ruins: [], stack: far, islet: far, sites: { landing: none, launch: none, lighthouses: [{ ...none, base: far }], braziers: [], pages: [], shards: [], chimes: [], paths: [] } } as unknown as Island;
    this.wilds = new Wilds({ ...ctx, rng: (n: string) => ctx.rng(`mainland/${n}`) } as Ctx, land, this.built, this.colliders, [], null, (t) => { dress(ctx, m, this.colliders, t); trail(ctx, m, this.colliders, t); });
    shadeLand(this.tex, this.wilds.shade);
    this.climb = m.climb.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    this.caves = new Caves(ctx, m.heightAt, this.colliders, tex);
    this.far = new Far(ctx.quality, m.heightAt); this.cotton = new Cotton(ctx, m); this.gulf = new Gulf(ctx, m);
    this.homes = new Homes(ctx, m, m.homes, this.colliders, this.built, this.home);
    this.quay = new Quay(ctx, m, this.colliders, this.built, { heightAt: this.heightAt } as World);
    const slip = this.sites.slip.position; slip.y = slipAt(slip.x, slip.z)!;
    const free = spare([m.bog, m.glen, m.low, m.climb, m.burn], 9, this.colliders, m.homes.map((q) => ({ x: q.x, z: q.z, r: 22 })));
    this.mearing = new Mearing({ heightAt: m.heightAt, slopeAt: m.slopeAt, box: [-60, 400, -420, 260], from: 5, to: 130, metres: 5200, rocks: 60, steep: 0.27,
      free: (x, z, r) => m.inland(x, z) > 14 && !inPins(m, x, z) && free(x, z, r) }, (n) => ctx.rng(`mainland/${n}`), tex, this.built, this.colliders, ctx.quality);
    this.object.name = 'mainland';
    this.object.add(this.terrain.object, this.wilds.object, this.caves.object, this.quay.object, this.homes.object, this.far.object, this.cotton.mesh, this.gulf.mesh, this.mearing.object);
    if (!low) { this.stones = new Stones(ctx, this.object, near, (table) => makeBuiltMaterial(glow, this.home, near, table)); this.object.add(this.stones.mesh); }
  }

  /** On the step of each door along the road, looking out at it: from the glen floor down to the strand */
  get doors() { return this.homes.doors; }
  heightAt = (x: number, z: number) => slipAt(x, z) ?? this.caves.floor(x, z, this.map.heightAt(x, z));
  heathAt = (x: number, z: number) => this.map.heathAt(x, z);
  inside(x: number, z: number) { return this.caves.inside(x, z); }
  /** Before anything asks how high the ground is */
  where(player: THREE.Vector3, eye: THREE.Vector3) { this.caves.where(player); return Math.hypot(eye.x + 245, eye.z + 555) < 260 ? 2 : 0; }
  surfaceAt(x: number, z: number): Surface {
    const m = this.map, h = m.heightAt(x, z), b = m.biomeAt(x, z);
    if (this.inside(x, z) > 0) return 'sand';
    if ((slipAt(x, z) ?? -1) > 0) return 'rock';
    if (b === 'sea') return 'water';
    if (m.pathAt(x, z) > 0.5) return h > 0.3 ? 'rock' : 'sand';
    if (b === 'beach' || b === 'seabed') return 'sand';
    return b === 'rock' || b === 'cliff' ? 'rock' : b === 'moor' || b === 'summit' ? 'heather' : 'grass';
  }
  update(cam: THREE.Vector3, state: GameState) { this.terrain.update(cam); this.wilds.update(); this.quay.update(state); this.cotton.update(cam); this.gulf.update(cam, state.storm, state.dayTime); this.stones?.update(cam); }
  dispose() { this.stones?.dispose(); this.mearing.dispose(); this.terrain.dispose(); this.wilds.dispose(); this.caves.dispose(); this.quay.dispose(); this.homes.dispose(); this.far.dispose(); this.cotton.dispose(); this.gulf.dispose(); this.built.dispose(); this.tar.value.dispose(); for (const k of ['tHeight', 'tGround', 'tSplat'] as const) this.tex[k].value.dispose(); }
}
