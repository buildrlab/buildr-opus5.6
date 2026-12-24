import * as THREE from 'three';
import type { Collider, Ctx, DogCommand, GameState, Life, World } from '../core/types';
import { Bits } from './bits';
import { DogBrain } from './dog/brain';
import { buildDog } from './dog/model';
import { DogMotion } from './dog/motion';
import { Nav, insideCollider } from './nav';
import { buildKeeper } from './player/model';
import { KeeperMotion } from './player/motion';
import { Wild } from './wild';

const EARTH = [new THREE.Color(0x4a3524), new THREE.Color(0x6a4c30), new THREE.Color(0x57713a)];
const WATER = new THREE.Color(0xbfd6dd);
const v = new THREE.Vector3();

export interface LifeInternals {
  dog: DogMotion;
  mind: DogBrain;
  keeper: KeeperMotion;
  wild: Wild;
}

export function create(ctx: Ctx): Life & { internals: LifeInternals } {
  const world = ctx.world!;
  const object = new THREE.Group();
  object.name = 'life';

  // Ground that includes the tops of walls, steps and boulders within reach.
  const near: Collider[] = [];
  let nearAt = -1;
  const floorAt = (x: number, z: number, y: number) => {
    let h = world.heightAt(x, z);
    for (const c of near) if (c.y1 > h && c.y1 < y + 0.55 && insideCollider(c, x, z, 0)) h = c.y1;
    return h;
  };

  const keeperModel = buildKeeper(ctx.quality);
  const keeper = new KeeperMotion(keeperModel, ctx);
  keeper.groundFn = floorAt;
  object.add(keeperModel.root, keeperModel.loose);

  const dogModel = buildDog(ctx.quality);
  const dog: DogMotion = new DogMotion(dogModel, (x, z) => floorAt(x, z, dog.position.y), ctx.rng('dog-body'));
  object.add(dogModel.root, dogModel.bibMesh);
  const nav = new Nav(world);
  const mind = new DogBrain(ctx, dog, nav);

  const bits = new Bits(ctx.rng('bits'));
  object.add(bits.mesh);
  const dirt = ctx.rng('dirt');
  mind.onDirt = (at, yaw) => {
    v.copy(at).y += 0.05;
    const r = 1.6;
    bits.throw(v, -Math.sin(yaw) * r, 2.3, -Math.cos(yaw) * r, 1.6, 0.022, EARTH[Math.floor(dirt() * 3)], at.y);
  };
  const splash = (at: THREE.Vector3, n: number, up: number, sea: number) => {
    for (let i = 0; i < n; i++) bits.throw(at, 0, up, 0, up * 0.9, 0.03, WATER, sea, 0.9);
  };
  mind.onDrops = (at) => {
    v.copy(at).y -= 0.15;
    bits.throw(v, 0, 1.2, 0, 4.6, 0.011, WATER, dog.position.y, 0.6);
  };

  const wild = new Wild(ctx, world);
  object.add(wild.object);
  ctx.scene.add(object);

  dog.place(v.copy(world.sites.landing.position), world.sites.landing.yaw);
  let riding = false;
  let tide = 0;
  const offSplash = ctx.events.on('player:splash', (e) => splash(e.position, 18, 2.6, tide));

  const refreshNear = (p: THREE.Vector3) => {
    near.length = 0;
    for (const c of world.colliders) {
      const r = c.kind === 'cylinder' ? c.r : Math.hypot(c.hx, c.hz);
      if (Math.hypot(c.x - p.x, c.z - p.z) < r + 22) near.push(c);
    }
  };

  return {
    object,
    internals: { dog, mind, keeper, wild },
    command(c: DogCommand) {
      mind.command(c);
    },
    placeDog(p, yaw) {
      dog.place(p, yaw);
      mind.resetMotion();
      nearAt = -1;
    },
    lanternPosition(out) {
      return out.copy(keeper.flameWorld);
    },
    update(dt: number, st: GameState) {
      if (dt <= 0) return;
      tide = st.tide;
      nearAt -= dt;
      if (nearAt < 0) {
        nearAt = 0.4;
        refreshNear(st.player.position);
      }
      nav.prepare(1500);

      const ride = mind.cmd.do === 'ride';
      keeper.riding = ride;
      keeper.dogHead.copy(dog.headWorld);
      keeper.update(dt, st);
      if (ride) {
        dog.carried = true;
        dog.seat.copy(keeper.seat);
        dog.seatRoll = st.player.roll * 0.8;
        dog.yaw = st.player.yaw;
      } else if (riding) {
        // Out he hops, beside you.
        dog.carried = false;
        const y = st.player.yaw + 1.2;
        v.copy(st.player.position);
        v.x += Math.sin(y) * 0.95;
        v.z += Math.cos(y) * 0.95;
        v.y = world.heightAt(v.x, v.z);
        dog.place(v, st.player.yaw);
        mind.resetMotion();
      }
      riding = ride;

      mind.update(dt, st);
      dog.update(dt);
      dogModel.detail(ctx.camera.position.distanceTo(dog.headWorld));
      bits.update(dt);
      wild.update(dt, st, mind);

      st.dog.position.copy(ride ? st.player.position : dog.position);
      st.dog.mood = mind.mood;
      ctx.uniforms.uDog.value.copy(st.dog.position);
    },
    dispose() {
      offSplash();
      mind.dispose();
      dogModel.dispose();
      keeper.dispose();
      keeperModel.dispose();
      bits.dispose();
      wild.dispose();
      object.removeFromParent();
    },
  };
}
