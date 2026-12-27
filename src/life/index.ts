import { plainer } from './thin';
import * as THREE from 'three';
import type { Collider, Ctx, DogCommand, GameState, Life, World } from '../core/types';
import { BREEZE, type Breeze } from './breeze';
import { clamp } from './rig';
import { Bits } from './bits';
import { DogBrain } from './dog/brain';
import { buildDog } from './dog/model';
import { Shades } from './shades';
import { Toy } from './dog/toy';
import { DogMotion } from './dog/motion';
import { Nav, insideCollider } from './nav';
import { buildKeeper } from './player/model';
import { ALONE } from './player/acting';
import { eyesOf } from './player/eyes';
import { Heed } from './player/heed';
import { KeeperMotion } from './player/motion';
import { Breath } from './breath';
import { Reins } from './player/reins';
import { FolkShop } from './player/folk';
import { HerJacket } from './people/storm';
import { Wrens } from './wren';
import { People } from './people';
import { Doorstep } from './people/doorstep';
import { Swans, lough } from './lir';
import { Flock } from './wild/herds';
import { Puca } from './wild/puca';
import { Racers } from './wild/racers';
import { Session } from './player/session';
import { Wild } from './wild';
import { Roam } from './wild/roam';
import { Crowd } from './wild/crowd';
import { Meetings } from './wild/meetings';
import { Sights } from './wild/sights';

const EARTH = [new THREE.Color(0x4a3524), new THREE.Color(0x6a4c30), new THREE.Color(0x57713a)];
const WATER = new THREE.Color(0xbfd6dd);
const v = new THREE.Vector3();
const v2 = new THREE.Vector3();
const turned = new THREE.Quaternion();
const shoulders = new THREE.Vector3();

export interface LifeInternals {
  breath: Breath;
  dog: DogMotion;
  mind: DogBrain;
  keeper: KeeperMotion;
  wild: Wild;
  roam: Roam;
  session: Session;
  racers: Racers;
  puca: Puca;
  people: People;
  toy: Toy;
  meetings: Meetings;
  breeze: Breeze;
}

export function create(
  ctx: Ctx,
): Life & { internals: LifeInternals; puca: Puca; toy: Toy; crews: People['crews']; say(text: string): void; wrens: Wrens } {
  const world = ctx.world!;
  const rein0 = new THREE.Vector3();
  const rein1 = new THREE.Vector3();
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

  plainer.on = ctx.quality === 'low';
  const keeperModel = buildKeeper(ctx.quality);
  const keeper = new KeeperMotion(keeperModel, ctx);
  const jacket = new HerJacket(keeperModel.rig, ctx.quality !== 'low');
  keeper.groundFn = floorAt;
  const reins = new Reins();
  object.add(keeperModel.root, keeperModel.loose, reins.mesh);

  const dogModel = buildDog(ctx.quality);
  // Set down somewhere the terrain knows nothing about, such as a lighthouse gallery:
  // that height is his floor until he is put somewhere else or told to walk away.
  let deck: number | null = null;
  let boards: ((x: number, z: number) => number) | null = null;
  const dog: DogMotion = new DogMotion(dogModel, (x, z) => boards?.(x, z) ?? deck ?? floorAt(x, z, dog.position.y), ctx.rng('dog-body'));
  const setDown = (p: THREE.Vector3, yaw: number) => {
    refreshNear(p);
    deck = p.y > world.heightAt(p.x, p.z) + 2.5 ? p.y : null;
    mind.aloft = deck !== null;
    dog.place(p, yaw);
    mind.resetMotion();
  };
  object.add(dogModel.root, dogModel.bibMesh);
  const nav = new Nav(world);
  const mind = new DogBrain(ctx, dog, nav);
  mind.floorAt = floorAt;

  const roam = new Roam(ctx, world, nav, floorAt);
  object.add(roam.object);

  const bits = new Bits(ctx.rng('bits'));
  object.add(bits.mesh);
  const dirt = ctx.rng('dirt');
  mind.onDirt = (at, yaw) => {
    v.copy(at).y += 0.05;
    const r = 1.6;
    bits.throw(v, -Math.sin(yaw) * r, 2.3, -Math.cos(yaw) * r, 1.6, 0.022, EARTH[Math.floor(dirt() * 3)], at.y);
  };
  const wetRng = ctx.rng('drops');
  // Thrown water: a torn sheet or two, streaks that stretch as they fly, and a mist.
  const splash = (at: THREE.Vector3, n: number, up: number) => {
    const r = wetRng;
    for (let i = 0; i < n * 1.4; i++) {
      const sheet = i < 3;
      const out = up * (sheet ? 0.35 : 0.75);
      wild.spray.puff(
        at.x + (r() - 0.5) * 0.2,
        at.y,
        at.z + (r() - 0.5) * 0.2,
        (r() - 0.5) * out,
        up * (0.55 + r() * 0.6),
        (r() - 0.5) * out,
        sheet ? 0.2 + r() * 0.14 : 0.01 + r() * r() * 0.022,
        sheet ? 0.55 : 0.5 + r() * 0.45,
        sheet ? 0.4 : 1,
      );
    }
  };
  mind.onDrops = (at) => {
    // From the whole coat, flung outwards round the line of his back: a few drops
    // you can follow, many fine streaks, and a mist.
    const r = wetRng;
    const fx = Math.sin(dog.yaw);
    const fz = Math.cos(dog.yaw);
    for (let i = 0; i < 8; i++) {
      const along = -r() * 0.8;
      const a = (r() - 0.5) * 3.6;
      const out = Math.sin(a);
      const up = Math.cos(a);
      const s = 1.6 + r() * 2.2;
      const mist = i === 0;
      v.set(at.x + fx * along + fz * out * 0.14, at.y - 0.13 + up * 0.1, at.z + fz * along - fx * out * 0.14);
      wild.spray.puff(
        v.x,
        v.y,
        v.z,
        (fz * out + (r() - 0.5) * 0.5) * (mist ? 0.7 : s),
        up * (mist ? 0.5 : s * 0.75) + 0.3,
        (-fx * out + (r() - 0.5) * 0.5) * (mist ? 0.7 : s),
        mist ? 0.16 + r() * 0.1 : 0.009 + r() * 0.011,
        mist ? 0.5 : 0.45 + r() * 0.3,
        mist ? 0.16 : 1,
      );
    }
    if (r() < 0.3) bits.throw(v, 0, 1.2, 0, 4.2, 0.006, WATER, dog.position.y, 0.5);
  };

  const wild = new Wild(ctx, world);
  object.add(wild.object);
  const breath = new Breath(ctx.rng('breath'), ctx.camera);
  object.add(breath.mesh);
  const mouth = new THREE.Vector3();
  wild.worms.onTrail = () => mind.lookBack();
  ctx.scene.add(object);

  dog.place(v.copy(world.sites.landing.position), world.sites.landing.yaw);
  let riding = false;
  let tide = 0;
  let yawNow = 0;
  let aloft = 0;
  const offSplash = ctx.events.on('player:splash', (e) => splash(e.position, 18, 2.6));

  const offTravel = ctx.events.on('world:travel', ({ to }) => {
    const away = to === 'mainland';
    nav.travel();
    // His way was worked out over the other ground.
    mind.travel();
    people.travel(away);
    const door = away && !doorstep && world.mainland?.doors?.[3];
    if (door) object.add((doorstep = new Doorstep(ctx, world, shop, door)).object);
    if (doorstep) doorstep.object.visible = away;
    wild.travel(away);
    const { glenFoot, glenTop } = world.mainland?.sites ?? {};
    const by = (c: THREE.Vector3 | undefined, kind: 'donkey' | 'goat') => {
      if (!c) return undefined;
      const steep = kind === 'goat' ? 0.7 : 0.4;
      return roam.spot(c, 9, 22, steep, ctx.rng('abroad-' + kind)) ?? c;
    };
    roam.travel(away ? { donkey: by(glenFoot?.position, 'donkey'), goat: by(glenTop?.position, 'goat') } : null);
    for (const o of [racers.object, puca.object, swans?.object]) if (o) o.visible = !away;
    refreshNear(dog.position);
  });

  const offCase = [
    ctx.events.on('folk:say', ({ text }) => keeper.hear(text)),
    ctx.events.on('saga:shot', ({ of }) => {
      if (of === 'kneel' || of === 'hers') keeper.act(ALONE[of]);
    }),
    ctx.events.on('case:turn', ({ to }) => (keeper.bereft = to === 'found')),
    ctx.events.on('chase:alert', ({ level }) => (keeper.hunted = level)),
  ];
  const offPot = ctx.events.on('boat:pot', (e) => {
    keeper.hauled(e.position);
    mind.hauled(e.position);
  });

  const refreshNear = (p: THREE.Vector3) => {
    near.length = 0;
    for (const c of world.colliders) {
      const r = c.kind === 'cylinder' ? c.r : Math.hypot(c.hx, c.hz);
      if (Math.hypot(c.x - p.x, c.z - p.z) < r + 22) near.push(c);
    }
  };

  const shop = new FolkShop(ctx.quality);
  const session = new Session(ctx, shop);
  const racers = new Racers(ctx, world, roam, shop);
  object.add(racers.object);
  // Made the first time it is seen.
  const puca = new Puca(ctx, world, floorAt);
  object.add(puca.object);
  // Out on St Stephen's Day, and not made until then.
  const wrens = new Wrens(ctx, shop, floorAt);
  object.add(wrens.object);
  const people = new People(ctx, world, floorAt, shop, nav, {
    position: dog.position,
    race: (flow, to, rival) => (mind.racing = { flow, to, rival, home: false }),
    get home() {
      return mind.racing?.home ?? true;
    },
    stop: () => (mind.racing = null),
  });
  object.add(people.object);
  const heed = (keeper.heed = new Heed(people, wild.flocks));
  const offWords = ctx.events.on('folk:murmur', (e) => heed.heard(e.position));
  /** Made on the first crossing, as the rest of what lives over there. */
  let doorstep: Doorstep | null = null;
  wild.raids.marks.unshift({ at: () => people.fish, taken: (thief) => people.robbed(thief) });
  roam.hares = wild.hares;
  wild.hares.near(roam.bands.filter((b) => b.kind === 'fox').map((b) => roam.spot(b.home, 16, 26, 0.5, ctx.rng('leverets')) ?? b.home));
  const meetings = new Meetings(ctx, world, wild, roam, people.everybody);
  object.add(meetings.object);
  const shades = new Shades(world);
  object.add(shades.mesh);
  /** Half the width and length of what each kind puts on the ground, and how high its middle rides. */
  const PRINTS: Record<string, [number, number]> = {
    sheep: [0.34, 0.55],
    hare: [0.15, 0.26],
    otter: [0.17, 0.4],
    seal: [0.42, 0.95],
    crab: [0.1, 0.07],
  };
  let print = PRINTS.hare;
  let sea = 0;
  const pressed = (x: number, y: number, z: number, size: number, yaw: number) => {
    const g = world.heightAt(x, z);
    if (g > sea - 0.03) shades.put(ctx.camera.position, x, g, z, yaw, print[0] * size, print[1] * size, 0.78, Math.max(0, y - g));
  };
  const tread = (o: THREE.Object3D, yaw: number, wide: number, long: number, off: number) => {
    v.setFromMatrixPosition(o.matrixWorld);
    const f = floorAt(v.x, v.z, v.y);
    if (f > sea - 0.03)
      shades.put(
        ctx.camera.position,
        v.x + Math.sin(yaw) * off,
        f,
        v.z + Math.cos(yaw) * off,
        yaw,
        wide,
        long,
        0.72,
        Math.max(0, v.y - f - 0.1),
      );
  };
  const press = (st: GameState) => {
    sea = st.tide;
    shades.begin();
    if (!st.player.riding && st.player.mode === 'walk')
      for (const side of ['ankleL', 'ankleR']) tread(keeperModel.rig.get(side), st.player.yaw, 0.2, 0.3, 0.05);
    if (!dog.carried && dog.swim < 0.3) {
      for (const f of dog.feet) {
        const g = floorAt(f.shown.x, f.shown.z, f.shown.y);
        if (g > sea - 0.03)
          shades.put(ctx.camera.position, f.shown.x, g, f.shown.z, dog.yaw, 0.12, 0.14, 0.7, Math.max(0, f.shown.y - g - 0.03));
      }
    }
    for (const p of people.everybody)
      if (p.body && p.here && p.now?.pose !== 'lie')
        for (const side of ['ankleL', 'ankleR']) tread(p.body.folk.rig.get(side), p.yaw, 0.2, 0.3, 0.05);
    for (const h of wild.abroad ? [wild.abroad.sheep, wild.abroad.seals] : [wild.otters, wild.hares, wild.sheep, wild.seals, wild.crabs]) {
      if (h.presence <= 0.001) continue;
      print = PRINTS[h.kind];
      h.each(pressed);
    }
    shades.end();
  };
  const toy = new Toy(
    ctx,
    world,
    floorAt,
    (c) => mind.command(c),
    (b) => mind.chasing(b),
  );
  object.add(toy.object);
  // The trial's sheep, made when the trial first sets one.
  let flock: Flock | null = null;
  // The lough on the mountain, where there is one.
  let swans: Swans | null = null;
  const lir = () => {
    const at = lough(world);
    if (at && !swans) object.add((swans = new Swans(ctx, world, at, shop, wild.spray)).object);
    return swans;
  };
  lir();
  object.add(session.object);

  const sights = new Sights(ctx.camera, world, wild, roam, dog, () => swans);
  const tongue = ctx.rng('her-talk');
  if (people) people.hers = keeper.talk;
  return {
    object,
    internals: { breath, dog, mind, keeper, wild, roam, session, racers, puca, people, toy, meetings, breeze: BREEZE },
    ponies: roam,
    way(goal: THREE.Vector3) {
      nav.prepare(Infinity);
      return nav.field(goal, tide);
    },
    command(c: DogCommand) {
      mind.command(c);
    },
    away(on) {
      for (const o of [keeperModel.root, dogModel.root, dogModel.bibMesh]) o.visible = !on;
    },
    mourn(at) {
      if (!at) return mind.mourn(null);
      const bed = people?.bedside(at, dog.position);
      if (bed) mind.mourn(bed.at, bed.yaw, bed.him);
      else mind.mourn(at, Math.atan2(at.x - dog.position.x, at.z - dog.position.z));
    },
    hark(at) {
      mind.interest.copy(at);
      mind.interestHeat = 2.6;
    },
    placeDog(p, yaw) {
      dog.carried = false;
      riding = false;
      setDown(p, yaw);
    },
    say: (text) => {
      keeper.say(text, tongue);
      people.hears(text);
    },
    feel: (mood, strength) => keeper.feel(mood, strength),
    folk: (look, keep) => shop.make(look, keep),
    change: (look, badge) => keeperModel.change(look, badge),
    session: (spot, on) => session.set(spot, on),
    readySession: () => session.prepare(),
    racers,
    people,
    crews: people.crews,
    sea: {
      dolphins: (boat, state, seconds) => wild.bow.join(boat, state, seconds),
      clearOf(boat) {
        wild.seals.boat = boat;
      },
      gannets(at, seconds) {
        const flock = wild.flocks.find((f) => f.sp === 'gannet' && f.presence > 0.5);
        flock?.shoal(at, ctx.quality === 'low' ? 5 : 9, seconds);
        return !!flock;
      },
    },
    wrens,
    toy,
    puca,
    get swans() {
      return lir() ?? undefined;
    },
    flock: {
      set(i, x, z, yaw, speed, graze) {
        if (!flock) object.add((flock = new Flock(ctx, world, ctx.rng('trial-sheep'))).mesh);
        flock.set(i, x, z, yaw, speed, graze);
      },
      clear: () => flock?.clear(),
    },
    sights: (each) => sights.look(each, tide),
    dogMouth(out) {
      return out.set(0, -0.045, 0.17).applyMatrix4(dog.boneById.head.matrixWorld);
    },
    shoulder(side, out) {
      const arm = keeperModel.rig.get(side > 0 ? 'armL' : 'armR');
      const chest = keeperModel.rig.get('chest');
      arm.updateWorldMatrix(true, false);
      // Up the way her back is up, and a little in towards the neck, whatever the arm is doing.
      v2.set(-0.035 * side, 0.062, 0).applyQuaternion(chest.getWorldQuaternion(turned));
      return out.setFromMatrixPosition(arm.matrixWorld).add(v2);
    },
    lanternPosition(out) {
      // In the air the lantern hangs against the coat. Taking the light a little ahead and
      // below keeps the figure's shape instead of flooding it.
      const s = Math.sin(yawNow);
      const c = Math.cos(yawNow);
      return out.copy(keeper.flameWorld).add(v2.set(s * 0.9 * aloft, -1.3 * aloft, c * 0.9 * aloft));
    },
    update(dt: number, st: GameState) {
      if (dt <= 0) return;
      tide = st.tide;
      yawNow = st.player.yaw;
      aloft += ((st.player.mode === 'glide' ? 1 : 0) - aloft) * (1 - Math.exp(-4 * dt));
      nearAt -= dt;
      if (nearAt < 0) {
        nearAt = 0.4;
        refreshNear(st.player.position);
      }
      nav.prepare(1500);

      // The band is made in the last stretch, a little in each frame.
      if (st.lit >= 4 && !session.on) session.prepare();
      session.update(dt);
      keeper.tap = session.tap;
      keeper.pace = session.pace;
      const drum = st.player.drum;
      keeper.kit = drum || keeper.kit ? session.lend(drum ? keeperModel.root : null, drum?.seat) : null;

      const ride = mind.cmd.do === 'ride';
      keeper.riding = ride;
      roam.update(dt, st);
      racers.update(dt, st);
      puca.update(dt, st);
      eyesOf(keeperModel.rig.get('head'), people.herEyes);
      people.playing = session.on;
      people.update(dt, st);
      doorstep?.update(dt, st);
      flock?.update(dt, st);
      swans?.update(dt, st);
      wrens.update(dt);
      keeper.pole = wrens.held;
      keeper.pony = puca.mount ?? roam.ride?.beast.q ?? null;
      keeper.dogHead.copy(dog.headWorld);
      keeper.sight.copy(roam.sight);
      keeper.sightFar = roam.sightFar;
      heed.update(dt, st.player.position);
      keeper.lens.copy(ctx.camera.position);
      keeper.listening = people.facing(keeper.voice, people.voice);
      keeper.holding = toy.state === 'hand' || toy.tossed >= 0;
      keeper.charge = toy.charge;
      keeper.toss = toy.tossed;
      keeper.shower = (world.object?.userData.moods as { shower?: number } | undefined)?.shower ?? 0;
      BREEZE.update(dt, st, (world.inCave?.(st.player.position.x, st.player.position.z) ?? 0) > 0.3);
      keeper.update(dt, st);
      if (keeper.idling.called && !dog.carried) mind.patted();
      const mount = puca.mount ? null : (roam.ride?.beast.q ?? null);
      reins.mesh.visible = !!mount && mount.halter.length > 0;
      if (mount) {
        while (mount.halter.length < 12) mount.halter.push(new THREE.Vector3());
        const grip = (s: string, out: THREE.Vector3) => out.set(0, -0.055, 0.012).applyMatrix4(keeperModel.rig.get('hand' + s).matrixWorld);
        if (reins.mesh.visible) reins.update(mount.halter, grip('L', rein0), grip('R', rein1));
      }
      wrens.carry(dt, keeperModel.rig.get('handL'), st.player.yaw);
      jacket.update(st);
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
        v.y = floorAt(v.x, v.z, v.y);
        if (st.player.grounded && st.player.position.y > v.y + 1.5) v.y = st.player.position.y;
        setDown(v, st.player.yaw);
      }
      riding = ride;

      if (deck !== null && !mind.stays()) {
        deck = null;
        mind.aloft = false;
        mind.catchUp(st);
      }
      mind.update(dt, st);
      if (!ride && !dog.carried) people.part(dog.position, 0.22, dt);
      boards = mind.boards;
      if (boards) {
        deck = null;
        mind.aloft = false;
      }
      if (session.pace && dog.want.wag > 0.05) dog.wagSpeed = session.pace;
      dog.update(dt);
      toy.update(dt, st, dog, keeperModel.rig.get('handL'));
      // By the pub's windows his lamp has little to add.
      const yard = ctx.world?.sites.cottage;
      dogModel.lamp.update(dt, st, yard ? clamp(1.6 - st.dog.position.distanceTo(yard.position) / 16) : 0);
      dogModel.festive(!!st.christmas);
      dogModel.detail(ctx.camera.position.distanceTo(dog.headWorld));
      bits.update(dt);
      wild.flame.copy(keeper.flameWorld);
      meetings.update(dt, st);
      Crowd.subject =
        st.cinematic || st.player.riding || st.player.boat ? null : shoulders.copy(st.player.position).setY(st.player.position.y + 0.95);
      wild.update(dt, st, mind);

      breath.weather(dt, st, (world.object?.userData.moods as { snow?: number } | undefined)?.snow ?? 0);
      const P = st.player;
      const vx = P.velocity.x;
      const vz = P.velocity.z;
      const skull = keeperModel.rig.get('head').matrixWorld;
      mouth.set(0, 0.036, 0.15).applyMatrix4(skull);
      const e = skull.elements;
      if (P.mode !== 'swim') breath.from(keeper, dt, mouth, Math.atan2(e[8], e[10]), 0, 0.15, vx, vz, keeper.puffed, keeper.breath);
      const muzzle = dogModel.rig.get('head').matrixWorld;
      mouth.set(0, 0, 0.19).applyMatrix4(muzzle);
      const h = muzzle.elements;
      const pant = clamp(dog.pant);
      breath.from(
        dog,
        dt,
        mouth,
        Math.atan2(h[8], h[10]),
        0.4 + 2.2 * pant,
        0.11,
        Math.sin(dog.yaw) * dog.speed,
        Math.cos(dog.yaw) * dog.speed,
        pant,
      );
      for (const p of people.everybody) {
        if (!p.body || !p.here || p.now?.pose === 'lie') continue;
        mouth.set(0, 0.036, 0.15).applyMatrix4(p.body.folk.rig.get('head').matrixWorld);
        const m = p.body.folk.rig.get('head').matrixWorld.elements;
        breath.from(p, dt, mouth, Math.atan2(m[8], m[10]), 0.27, p.talking ? 0.08 : 0.13, 0, 0, 0);
      }
      for (const b of roam.bands) for (const a of b.list) if (a.shown) breath.beast(a.q, dt);
      breath.update(dt, st.wind.x, st.wind.z);
      press(st);

      st.dog.position.copy(ride ? st.player.position : dog.position);
      st.dog.mood = mind.mood;
      ctx.uniforms.uDog.value.copy(st.dog.position);
    },
    dispose() {
      offSplash();
      offPot();
      offWords();
      for (const off of offCase) off();
      offTravel();
      mind.dispose();
      dogModel.dispose();
      keeper.dispose();
      jacket.dispose();
      reins.dispose();
      breath.dispose();
      keeperModel.dispose();
      session.dispose();
      racers.dispose();
      puca.dispose();
      people.dispose();
      doorstep?.dispose();
      toy.dispose();
      shades.dispose();
      flock?.dispose();
      swans?.dispose();
      wrens.dispose();
      shop.dispose();
      bits.dispose();
      meetings.dispose();
      Crowd.subject = null;
      wild.dispose();
      roam.dispose();
      object.removeFromParent();
    },
  };
}
