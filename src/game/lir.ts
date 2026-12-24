/** Evening by the lough. Four swans come in and sing, and if she whistles back they are, for as long as it takes a bell to ring, who they used to be. */
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { tween, type Scene } from '../core/script';
import type { Ctx, DogCommand, GameState, Life, Story, StoryLine, World } from '../core/types';
import type { CameraRig } from '../core/camera';

export interface LirDeps {
  ctx: Ctx;
  state: GameState;
  world: World;
  life: Life;
  story: Story;
  camera: CameraRig;
  weather: { day: number; stormOverride: number | null };
  clock: { dt: number };
  fade(to: number, seconds: number): Scene;
  cinematic(on: boolean): void;
  place(at: THREE.Vector3, yaw: number): void;
  gesture(kind: GameState['player']['gesture'], seconds: number): void;
  say(lines: StoryLine[]): void;
  /** How many evenings she has sat here before this one, and whether she has signed the book. */
  before: number;
  finished: boolean;
  /** Shows that she can whistle, or stops showing it. */
  hint(on: boolean): void;
  /** True on the frame that she does. */
  whistled(): boolean;
  whistle(): void;
}

const DUSK = 0.772;
const NIGHTFALL = 0.803;

export function* childrenOfLir(d: LirDeps): Scene {
  const { ctx, state, world, life, story, camera, weather, clock } = d;
  const lough = world.sites.lough!;
  const swans = life.swans!;
  const words = story.lir;
  const seat = (world.object?.userData.lough as { seat: { x: number; y: number; z: number; yaw: number } }).seat;
  const { yaw } = seat;
  const out = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const right = new THREE.Vector3(-out.z, 0, out.x);
  const spot = new THREE.Vector3(seat.x, seat.y, seat.z);
  /** Metres out from the stone over the water, to the right of it, and up from the lough. */
  const put = (v: THREE.Vector3, along: number, side: number, up: number) => v.set(seat.x, lough.level + up, seat.z).addScaledVector(out, along).addScaledVector(right, side);
  const meet = put(new THREE.Vector3(), 11, 0, 0);
  const middle = meet.clone();
  // On a phone held upright there is less room to either side: come back a little, and in towards the middle.
  const thin = smoothstep(1.3, 0.6, (ctx.camera as THREE.PerspectiveCamera).aspect);
  const was = { day: weather.day, storm: weather.stormOverride };
  const song = (stage: 'call' | 'gather' | 'turn' | 'after') => ctx.events.emit('lir:song', { position: middle, stage });

  d.cinematic(true);
  yield* d.fade(1, 0.8);
  weather.stormOverride = 0;
  weather.day = DUSK;
  state.player.flame = 0;
  d.place(spot, yaw);
  d.gesture('sit', 9999);
  const beside = put(new THREE.Vector3(), 0.2, -1.5, 0);
  beside.y = world.heightAt(beside.x, beside.z);
  life.placeDog(beside, yaw);
  life.command({ do: 'sit', at: beside, yaw } as DogCommand);

  // From behind her, low, with the whole of the water in front.
  camera.play((t, position, target) => {
    const k = smoothstep(0, 22, t);
    put(position, lerp(-5.6, -3.9, k) - 1.6 * thin, lerp(2.6, 1.7, k) * (1 - 0.72 * thin), 0);
    position.y = Math.max(seat.y + lerp(2.1, 1.75, k), world.heightAt(position.x, position.z) + 0.7);
    put(target, 13, lerp(-1.5, -0.3, k) * (1 - thin), lerp(2.6, 1.1, k));
    return 50;
  });
  d.say((d.before && words?.again.length ? words.again[(d.before - 1) % words.again.length] : words?.wait) ?? []);
  let hour = 0;
  /** The light goes on failing all through it. */
  let dusk = true;
  const until = (seconds: number) => {
    let left = seconds;
    return () => {
      if (dusk) weather.day = lerp(DUSK, NIGHTFALL, smoothstep(0, 60, (hour += clock.dt)));
      return (left -= clock.dt) <= 0;
    };
  };
  yield* d.fade(0, 1.6);
  yield until(3.5);

  // They come in over the crag, and down on to the water.
  swans.come(meet);
  yield until(7);
  song('call');
  swans.sing(true);
  yield until(9);
  d.say(words?.song ?? []);
  yield until(5);

  d.hint(true);
  let patience = 26;
  const tick = until(1e9);
  yield () => {
    tick();
    // Nobody is made to wait for ever: she has the tune in her own head by now.
    if (d.whistled() || (patience -= clock.dt) <= 0) {
      d.gesture('none', 0);
      d.whistle();
      return true;
    }
    return false;
  };
  d.hint(false);
  d.say([]);
  song('gather');
  yield until(3.4);

  // Down by the water, near them.
  camera.play((t, position, target) => {
    const k = smoothstep(0, 22, t);
    put(position, lerp(4.6, 5.6, k), lerp(-3.6, -2.2, k), lerp(0.62, 0.95, k));
    target.copy(middle).setY(lough.level + lerp(0.55, 0.85, k));
    return lerp(44, 37, k);
  });
  // Long enough for all four of them to have come in.
  yield until(12.8);
  song('turn');
  yield* tween(4.2, clock, (k) => (swans.turned = k));
  d.say(words?.turn ?? []);
  yield until(6.6);

  // From beyond them: four small backs, and herself and Bosun on the shore.
  camera.play((t, position, target) => {
    put(position, 17.2 + 3 * thin, lerp(2.3, 1.5, smoothstep(0, 9, t)) * (1 - 0.6 * thin), 1.75);
    put(target, 0, -0.9 + 0.7 * thin, 0.7);
    return 34;
  });
  yield until(6.4);
  song('after');
  yield until(1.2);
  camera.play((t, position, target) => {
    put(position, -3.4 - 1.8 * thin, 2.1 * (1 - 0.6 * thin), 0);
    position.y = Math.max(seat.y + 1.7, world.heightAt(position.x, position.z) + 0.7);
    put(target, 13, -0.3, 1 + 5 * smoothstep(5, 11, t));
    return 48;
  });
  yield* tween(3.4, clock, (k) => (swans.turned = 1 - k));
  swans.sing(false);
  yield until(1.4);
  swans.come(null);
  d.say((d.finished ? words?.afterTheEnd : words?.after) ?? []);
  yield until(8.5);

  dusk = false;
  yield* d.fade(1, 1.4);
  weather.day = was.day;
  weather.stormOverride = was.storm;
  d.gesture('none', 0);
  life.command({ do: 'follow' });
  const back = put(new THREE.Vector3(), -1.4, 0, 0);
  back.y = world.heightAt(back.x, back.z);
  d.place(back, yaw);
  camera.release(0);
  camera.behindPlayer();
  d.cinematic(false);
  yield* d.fade(0, 1);
}
