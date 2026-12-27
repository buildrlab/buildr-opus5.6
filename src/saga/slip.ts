import * as THREE from 'three';
import type { Input } from '../core/input';
import { clamp, damp, smooth } from '../core/math';
import type { Scene } from '../core/script';
import type { GameState, Life, StoryLine, World } from '../core/types';
import type { Game } from '../game/game';
import type { Ui } from '../ui/ui';
import { grip } from './canvas';

interface Deps {
  game: Game; ui: Ui; input: Input; world: World; state: GameState; life: Life;
  /** Something in the lock-up that ought to be heard. */
  beat(of: 'snore' | 'squeal' | 'stirs' | 'latch' | 'wakes', position: THREE.Vector3): void;
}

/** How long he snores for, and how long he does not, in seconds. */
const LOUD = 3.6;
const QUIET = 1.9;
/** Seconds of holding on that it takes altogether. */
const LIFT = 6.6;
/** She has this long to let go once he has stopped. */
const GRACE = 0.75;

/** Thursday night: the cell door comes up off its hinge, as long as nobody hears it, and he is asleep at the table on the other side. Ends in the dark, with her on her way out. */
export function* slipOut({ game, ui, input, world, state, life, beat }: Deps, lines: StoryLine[]): Scene {
  const { stage, clock } = game;
  const { lockup } = world.sites;
  if (!lockup) return;
  const upright = innerWidth < innerHeight;
  const { position: mid, yaw } = lockup.table;
  /** So far from the middle of the table towards the chair she sat in, and so far along it from the cell. */
  const by = (far: number, along: number, up = 0) =>
    new THREE.Vector3(mid.x + Math.sin(yaw) * far + Math.cos(yaw) * along, mid.y + up, mid.z + Math.cos(yaw) * far - Math.sin(yaw) * along);
  const p = state.player;

  stage.cinematic(true);
  yield* stage.fade(1, 0.5);
  world.lockup?.(true, true);
  const chair = by(-0.86, 0);
  life.people?.gather?.([{ id: 'sergeant', at: chair, yaw, pose: 'doze' }]);
  const shadows = (world.object?.userData.hold as { figures?: { x: number; z: number; tall: number }[] } | undefined)?.figures;
  shadows?.splice(0, 3, { x: chair.x, z: chair.z, tall: 1.34 });
  const door = by(-1.3, -2.45, 1.1);
  /** The ring on her side of the door, or a place nearer the hinge: `u` metres from it, with the door so far open and so far up. */
  const onDoor = (u: number, open: number, up: number) => {
    const [s, c] = [Math.sin(1.75 * open), Math.cos(1.75 * open)];
    return by(-1.79 + u * c + 0.09 * s, -2.42 + u * s - 0.09 * c, 0.24 + up);
  };
  const behind = by(-0.96, -3.03);
  const through = by(-1.24, -2.66);
  const inside = Math.atan2(Math.cos(yaw), -Math.sin(yaw));
  stage.place(behind, inside);
  /** Where the scene has her. Her velocity is only for her legs: the controls would add it on top. */
  const spot = behind.clone();
  const last = new THREE.Vector3();
  p.gesture = 'lift';
  p.grasp = { at: onDoor(0.84, 0, 0), along: new THREE.Vector3(), strain: 0 };
  /** Both hands on the ring until the door swings, and then along the edge of it as she comes after it. */
  const hold = (open: number, up: number, strain: number) => {
    const g = p.grasp!;
    const u = 0.84 - 0.36 * smooth(open / 0.62);
    g.at.copy(onDoor(u, open, up));
    g.along.copy(onDoor(u + 0.1, open, up)).sub(g.at);
    g.strain = strain;
    last.copy(spot);
    spot.lerpVectors(behind, through, smooth(open / 0.62));
    p.position.copy(spot);
    p.position.y = world.heightAt(p.position.x, p.position.z);
    p.velocity.set(spot.x - last.x, 0, spot.z - last.z).divideScalar(Math.max(clock.dt, 1e-3)).clampLength(0, 1.2);
  };
  hold(0, 0, 0);
  state.snore = 0;

  let k = 0;
  let near = 0;
  let sharp = 1.6;
  let shot: 'door' | 'face' = 'door';
  const head = by(-0.72, 0, 1.12);
  stage.camera.play((_t, position, target) => {
    const dt = clock.dt;
    if (shot === 'door') {
      near = damp(near, smooth(k), 1.2, dt);
      // Over the table, with him on this side of it and the door on the other.
      position.copy(upright ? by(1.75 - 0.3 * near, 0.5, 1.36) : by(1.05 - 0.3 * near, 0.4 - 0.12 * near, 1.18));
      target.copy(upright ? by(-0.9, -0.72 - 0.25 * near, 1.02) : by(-0.9, -0.62, 1.06));
      sharp = damp(sharp, position.distanceTo(k > 0.03 ? door : head), 2.2, dt);
      stage.camera.sharp = sharp;
      return upright ? 60 : 56;
    }
    // His face, and the room behind it, with somebody going across it.
    near = damp(near, 1, 0.5, dt);
    position.copy(by(0.5 - 0.12 * near, 0.16, 1.02));
    target.copy(by(-0.86, upright ? 0 : 0.12, 1.12));
    stage.camera.sharp = position.distanceTo(head);
    return upright ? 46 : 38;
  });
  yield 0.4;
  yield* stage.fade(0, 0.9);

  // He snores for a while, and then he does not, and in between it is very quiet.
  let since = 0;
  let quiet = QUIET;
  const loud = () => since < LOUD;
  const snore = () => {
    if (since === 0) beat('snore', head);
    since += clock.dt;
    if (since >= LOUD + quiet) {
      since = 0;
      quiet = QUIET;
    }
    state.snore = loud() ? Math.sin((since / LOUD) * Math.PI) : 0;
  };
  ui.say(lines.slice(0, 1));
  yield () => {
    snore();
    return !ui.speaking && loud() && since < 0.3;
  };

  const lift = grip(ui.root, input, '');
  const b = ui.root.querySelector<HTMLElement>('.grip')!;
  let idle = 0;
  let over = 0;
  let caught = 0;
  let creaked = 0;
  yield () => {
    const dt = clock.dt;
    snore();
    const on = lift.held();
    idle = on ? 0 : idle + dt;
    const says = caught > 0 ? 'Let go, and wait' : loud() ? 'Hold to lift, while he snores' : on ? 'Let go!' : 'Wait';
    lift.say(says);
    b.classList.toggle('wait', !loud());
    caught = Math.max(0, caught - dt);
    over = on && !loud() ? over + dt : 0;
    if (over > GRACE && caught <= 0) {
      // The hinge says what it thinks. He says something as well, and it is a good while before he is off again.
      over = 0;
      caught = 2.4;
      since = LOUD + 0.01;
      quiet = 3.4;
      k = Math.max(0, k - 0.12);
      beat('squeal', door);
      beat('stirs', head);
      state.snore = undefined;
    }
    // Left to it, she gets there by herself.
    if (loud() && (on || idle > 12)) k = clamp(k + dt / LIFT);
    if (caught > 0) state.snore = caught > 1 ? undefined : 0;
    if (k > creaked + 0.16) {
      creaked = k;
      beat('latch', door);
    }
    const up = smooth(clamp(k / 0.42));
    const shake = on && loud() ? 0.0025 * Math.sin(state.time * 31) : 0;
    const open = 0.62 * smooth(clamp((k - 0.42) / 0.58));
    world.cellDoor?.(open, 0.055 * up + shake);
    hold(open, 0.055 * up + shake, on && loud() ? 1 : 0.7 * up);
    lift.fill(k);
    return k >= 1;
  };
  lift.end();
  input.clear();
  p.grasp = null;
  p.gesture = 'creep';
  p.eyes = head;

  /** On the toes, from place to place; true once she is at the last of them. */
  const way = [by(-1.34, -2.35), by(-1.5, -1.9), by(-1.95, -0.9), by(-2.05, 0.3), by(-2.16, 0.55), by(-3.5, 0.55), by(-4.6, 0.4)];
  let leg = 0;
  const step = new THREE.Vector3();
  const creep = (pace: number) => {
    const to = way[leg];
    if (!to) return true;
    step.subVectors(to, spot).setY(0);
    const far = step.length();
    if (far < 0.06) return ++leg >= way.length;
    step.multiplyScalar(1 / far);
    p.velocity.copy(step).multiplyScalar(pace);
    p.position.copy(spot.addScaledVector(step, Math.min(far, pace * clock.dt)));
    p.position.y = world.heightAt(p.position.x, p.position.z);
    // Half turned to him the whole way across, and only then to the door.
    const course = Math.atan2(step.x, step.z);
    const him = Math.atan2(head.x - spot.x, head.z - spot.z) - course;
    const turn = course + (leg < 5 ? clamp(Math.atan2(Math.sin(him), Math.cos(him)), -0.55, 0.55) : 0) - p.yaw;
    p.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, 6 * clock.dt);
    return false;
  };
  // Out through the gap, with the door in her hand, and then behind him.
  let swung = 0;
  yield () => {
    snore();
    swung = clamp(swung + clock.dt / 0.9);
    world.cellDoor?.(0.62 + 0.38 * smooth(swung), 0.055 * (1 - swung));
    creep(0.85);
    return leg >= 2;
  };
  shot = 'face';
  near = 0;
  if (!loud()) since = LOUD + quiet;
  let walked = 0;
  const past = (n: number) => () => {
    snore();
    walked += clock.dt;
    return creep(0.95) || leg >= n || walked > 14;
  };
  yield past(5);
  // The other door was never any trouble. Out, and pull it after her.
  beat('latch', by(-2.6, 0.55, 1));
  world.lockup?.(true, false);
  yield past(way.length);
  world.lockup?.(true, true);
  beat('latch', by(-2.6, 0.55, 1));
  p.velocity.set(0, 0, 0);
  p.gesture = 'none';
  p.eyes = null;
  life.away?.(true);
  // The snoring stops with the latch. He has not been asleep at all.
  state.snore = 0;
  yield 0.9;
  state.snore = undefined;
  beat('wakes', head);
  yield 3.5;
  yield* stage.fade(1, 0.6);
  life.away?.(false);
  life.people?.gather?.([]);
  state.snore = undefined;
  ui.say(lines.slice(1));
  yield () => !ui.speaking;
}
