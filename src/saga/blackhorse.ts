import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import { clamp, damp, smooth } from '../core/math';
import { tween, type Scene } from '../core/script';
import type { Ctx, GameState, Life, StoryLine, World } from '../core/types';
import type { Game } from '../game/game';
import type { Puca } from '../life/wild/puca';
import type { Ui } from '../ui/ui';

interface Deps { ctx: Ctx; game: Game; ui: Ui; world: World; state: GameState; life: Life & { puca?: Puca }; colliders: ColliderIndex }

/** One small shoe, the left, lying on its side in the grass. */
function shoe(): THREE.Group {
  const g = new THREE.Group();
  const hide = new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: 0.7 });
  const sole = new THREE.MeshStandardMaterial({ color: 0x191512, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x080605, roughness: 1 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.scale.set(sx, sy, sz);
    o.castShadow = true;
    g.add(o);
    return o;
  };
  const ball = new THREE.SphereGeometry(1, 20, 14);
  add(ball, hide, 0, 0.032, 0.052, 0.036, 0.03, 0.055);
  add(ball, hide, 0, 0.042, -0.035, 0.032, 0.044, 0.052);
  add(new THREE.CylinderGeometry(0.027, 0.03, 0.02, 20), hide, 0, 0.082, -0.042, 1, 1, 1.35);
  add(new THREE.CylinderGeometry(0.023, 0.023, 0.004, 20), dark, 0, 0.093, -0.042, 1, 1, 1.35);
  add(ball, sole, 0, 0.008, 0.045, 0.039, 0.012, 0.064);
  add(ball, sole, 0, 0.008, -0.045, 0.033, 0.014, 0.047);
  const lace = new THREE.CylinderGeometry(0.0022, 0.0022, 0.045, 5);
  for (const z of [-0.004, 0.012, 0.028]) add(lace, dark, 0, 0.073 - 0.35 * (z + 0.004), z).rotation.z = Math.PI / 2;
  return g;
}

/** Friday night, by the lake: a shoe in the grass, and then what is standing at the water. Ends in the dark, with the ride to come. */
export function* blackHorse({ ctx, game, ui, world, state, life, colliders }: Deps, lines: StoryLine[]): Scene {
  const { stage, clock } = game;
  const lough = world.sites.lough;
  const horse = life.puca;
  if (!lough || !horse) {
    ui.say(lines);
    yield () => !ui.speaking;
    return;
  }
  const S = lough.shore.position;
  const floor = (x: number, z: number) => Math.max(world.heightAt(x, z), lough.level - 0.3);
  // Along the edge of the water from her, as far off as there is open ground for it.
  let from = S.clone().add(new THREE.Vector3(Math.sin(lough.shore.yaw), 0, Math.cos(lough.shore.yaw)).multiplyScalar(5));
  let best = -Infinity;
  for (const a of [0.45, -0.45, 0.7, -0.7, 0.95, -0.95, 1.2, -1.2])
    for (const d of [12, 10, 8, 6.5]) {
      const [sx, sz] = [Math.sin(lough.shore.yaw + a), Math.cos(lough.shore.yaw + a)];
      const [x, z] = [S.x + sx * d, S.z + sz * d];
      const wet = lough.level - world.heightAt(x, z);
      let shut = 0;
      for (let k = 1.5; k < d + 1; k += 0.7) if (colliders.blocks(S.x + sx * k, floor(S.x + sx * k, S.z + sz * k) + 0.6, S.z + sz * k, 0.4)) shut++;
      const score = d - shut * 6 - Math.abs(wet - 0.05) * 9;
      if (score > best) {
        best = score;
        from = new THREE.Vector3(x, 0, z);
      }
    }
  from.y = floor(from.x, from.z);
  const dir = from.clone().sub(S).setY(0).normalize();
  const across = new THREE.Vector3(dir.z, 0, -dir.x);
  const to = S.clone().addScaledVector(dir, 2.05);
  to.y = floor(to.x, to.z);
  const face = Math.atan2(dir.x, dir.z);
  const upright = innerWidth < innerHeight;

  yield* stage.fade(1, 0.35);
  stage.cinematic(true);
  stage.place(S.clone(), face);
  const dog = S.clone().addScaledVector(dir, -1.3).addScaledVector(across, -1);
  life.placeDog(dog.setY(world.heightAt(dog.x, dog.z)), face);
  life.command({ do: 'sit', at: dog, yaw: face });
  const found = shoe();
  const at = S.clone().addScaledVector(dir, 0.95).addScaledVector(across, 0.35);
  found.position.copy(at.setY(world.heightAt(at.x, at.z) + 0.035));
  found.rotation.set(0.1, face + 2.2, 1.15);
  ctx.scene.add(found);

  let shot = 0;
  let t = 0;
  let near = 0;
  stage.camera.play((_t, position, target) => {
    t += clock.dt;
    if (shot === 0) {
      // Down in the grass with it, and her boots beyond.
      position.copy(at).addScaledVector(dir, 0.95 - 0.02 * t).addScaledVector(across, 0.5);
      position.y = Math.max(world.heightAt(position.x, position.z) + 0.2, at.y + 0.3);
      target.copy(at).addScaledVector(dir, -0.15).setY(at.y + 0.07 + 0.012 * t);
      stage.camera.sharp = position.distanceTo(at);
      return upright ? 44 : 34;
    }
    if (shot === 1) {
      position.copy(S).addScaledVector(dir, -2.7 + 0.06 * t).addScaledVector(across, upright ? 0.75 : 1.15);
      position.y = Math.max(S.y, world.heightAt(position.x, position.z)) + 1.75;
      target.copy(horse.at).setY(horse.at.y + 1.25);
      target.lerp(S, 0.12);
      stage.camera.sharp = position.distanceTo(horse.at);
      return upright ? 50 : 38;
    }
    if (shot === 3) {
      // Up on its hind legs, from low down at her shoulder.
      position.copy(S).addScaledVector(dir, -1.9).addScaledVector(across, upright ? 1.4 : 2.2);
      position.y = Math.max(S.y, world.heightAt(position.x, position.z)) + 0.9;
      target.copy(S).lerp(horse.at, 0.7).setY(S.y + 1.75);
      stage.camera.sharp = position.distanceTo(horse.at);
      return upright ? 62 : 52;
    }
    // From the side, with her hand and its nose in the middle.
    const mid = Math.min((upright ? 0.4 : 0.5) - near * 0.12, 1.5 / Math.max(0.1, S.distanceTo(horse.at)));
    position.copy(S).lerp(horse.at, mid).addScaledVector(across, (upright ? 4.6 : 3.3) - 0.9 * near);
    position.y = Math.max(S.y + 1.45, world.heightAt(position.x, position.z) + 0.8);
    target.copy(S).lerp(horse.at, mid).setY(S.y + 1.32);
    stage.camera.sharp = position.distanceTo(target);
    return upright ? 54 : 40;
  });
  yield 0.25;
  yield* stage.fade(0, 0.6);
  ui.say(lines.slice(0, 1));
  yield () => !ui.speaking;
  yield 0.4;

  // It was not there, and then it is.
  const stand = { x: from.x, z: from.z, walk: 0 };
  let pace = 0;
  let fire = 0;
  horse.out = true;
  horse.ridden = horse.flying = false;
  horse.speed = horse.lean = horse.fire = horse.bow = horse.rear = horse.laugh = 0;
  const eyes = new THREE.Vector3();
  const side = Math.sign(across.x * Math.sin(lough.shore.yaw) + across.z * Math.cos(lough.shore.yaw)) || 1;
  // Side on to her at first, with its head turned.
  let yaw = face + (Math.PI / 2) * side;
  const total = Math.hypot(to.x - from.x, to.z - from.z);
  const pose = () => {
    const dt = clock.dt;
    stand.walk = Math.min(1, stand.walk + (pace * dt) / total);
    const x = from.x + (to.x - from.x) * stand.walk;
    const z = from.z + (to.z - from.z) * stand.walk;
    horse.at.set(x, floor(x, z), z);
    const want = pace > 0 || stand.walk > 0 ? face + Math.PI : yaw;
    yaw += clamp(Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)), -1.5 * dt, 1.5 * dt);
    horse.yaw = yaw;
    horse.speed = stand.walk < 1 ? pace : 0;
    horse.fire = damp(horse.fire, fire, 2.5, dt);
    horse.eye = eyes.copy(S).setY(S.y + 1.6);
  };
  const until = (over: () => boolean) => () => {
    pose();
    return over();
  };
  const wait = (seconds: number) => until(() => (seconds -= clock.dt) <= 0);
  pose();
  shot = 1;
  t = 0;
  yield until(() => t > 0.12);
  horse.cloud();
  ctx.events.emit('saga:beat', { of: 'horse', position: horse.at });
  yield until(() => t > 1.4);
  ui.say(lines.slice(1, 2));
  yield until(() => !ui.speaking);
  pace = 1.35;
  yield until(() => stand.walk > (upright ? 0.9 : 0.72));
  shot = 2;
  t = 0;
  state.player.gesture = 'offer';
  yield until(() => stand.walk >= 1);
  horse.bow = 0.34;
  ctx.events.emit('saga:beat', { of: 'hand', position: horse.at });
  fire = 0.35;
  yield* tween(1.6, clock, (k) => {
    pose();
    near = smooth(k);
  });
  ui.say(lines.slice(2));
  yield until(() => !ui.speaking);
  horse.bow = 0;
  fire = 1;
  yield wait(0.9);
  shot = 3;
  horse.rear = 1;
  ctx.events.emit('saga:beat', { of: 'rear', position: horse.at });
  horse.sparks(horse.at, 30, 4);
  yield wait(1.15);
  yield* stage.fade(1, 0.35);
  horse.rear = 0;
  horse.eye = null;
  state.player.gesture = 'none';
  found.removeFromParent();
  found.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  stage.camera.release(0);
  stage.cinematic(false);
}
