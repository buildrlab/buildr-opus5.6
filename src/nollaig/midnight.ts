/** Midnight on Christmas Eve, outside the middle house. The animals have the use of words for as long as it takes the bell to stop. */
import * as THREE from 'three';
import { lerp, smoothstep } from '../core/math';
import type { Scene } from '../core/script';
import type { Ctx, DogCommand, GameState, Life, StoryLine, World } from '../core/types';
import type { CameraRig } from '../core/camera';

/** What the core lends to a scene. */
export interface Stage {
  /** How far the picture is faded out, 0..1. */
  readonly dark: number;
  camera: CameraRig;
  weather: { day: number; stormOverride: number | null };
  clock: { dt: number };
  run(scene: Scene): void;
  fade(to: number, seconds: number): Scene;
  cinematic(on: boolean): void;
  place(at: THREE.Vector3, yaw: number): void;
  gesture(kind: GameState['player']['gesture'], seconds: number): void;
}
export interface MidnightDeps {
  ctx: Ctx;
  world: World;
  life: Life;
  state: GameState;
  stage: Stage;
  say(lines: StoryLine[]): void;
  /** Outside the middle house's door, facing out. */
  step: { x: number; z: number; yaw: number };
}


const MIDNIGHT = 0.985;

/** Snow over everything, and more on its way. */
export function snowIn(world: World): void {
  const moods = (world.object?.userData as { moods?: { deep: number; now: string | null; ask(m: 'snow'): void } } | undefined)?.moods;
  if (!moods) return;
  moods.deep = 1;
  if (moods.now !== 'snow') moods.ask('snow');
}

/** Metres out from the step, and to the right of it. */
const SHEEP: [number, number][] = [[4.7, 1.0], [5.3, -0.7], [5.9, 2.3], [6.6, 0.6], [6.3, -2.0]];
const BOSUN: [number, number] = [2.9, -0.55];

type View = 'door' | 'dog' | 'sheep' | 'her' | 'both' | 'high';

export function* midnight(d: MidnightDeps): Scene {
  const { ctx, world, life, state, stage, step } = d;
  const { camera, weather } = stage;
  const { yaw } = step;
  const out = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const right = new THREE.Vector3(-out.z, 0, out.x);
  const put = (v: THREE.Vector3, along: number, side: number, up: number): THREE.Vector3 => {
    v.set(step.x, 0, step.z).addScaledVector(out, along).addScaledVector(right, side);
    v.y = world.heightAt(v.x, v.z) + up;
    return v;
  };
  const was = { day: weather.day, storm: weather.stormOverride, flame: state.player.flame };
  // Upright on a phone there is less room to either side, so the wide shots are wider.
  const wider = 15 * smoothstep(1.3, 0.6, (ctx.camera as THREE.PerspectiveCamera).aspect);

  stage.cinematic(true);
  // Up from the street, over the thatch, with a light in every window.
  camera.play((t, position, target) => {
    const k = smoothstep(0, 9, t);
    put(position, lerp(9, 17, k), lerp(5, 9.5, k), lerp(2.2, 8.2, k));
    put(target, 0, lerp(-1.5, -0.5, k), lerp(1.4, 1.8, k));
    return lerp(50, 46, k) + wider;
  });
  d.say([
    { text: 'You leave the door on the latch, too. In case.', hold: 4 },
    { text: 'Gran said not to go out after midnight. She never said why. She was smiling.', hold: 4.6 },
  ]);
  yield 9.6;
  d.say([]);
  yield* stage.fade(1, 1.2);

  weather.stormOverride = 0;
  snowIn(world);
  weather.day = MIDNIGHT;
  // Turned down low: the windows and the snow do the rest.
  state.player.flame = 0.34;
  const spot = put(new THREE.Vector3(), 0.1, 0, 0);
  stage.place(spot, yaw);
  const dog = put(new THREE.Vector3(), ...BOSUN, 0);
  const toHer = Math.atan2(spot.x - dog.x, spot.z - dog.z);
  life.placeDog(dog, toHer);
  life.command({ do: 'sit', at: dog, yaw: toHer } as DogCommand);
  const at = new THREE.Vector3();
  const flock = SHEEP.map(([along, side]) => {
    put(at, along, side, 0);
    // Talking among themselves, with their backs to the door.
    return { x: at.x, z: at.z, yaw: Math.atan2(spot.x - at.x, spot.z - at.z) + Math.PI - side * 0.28 };
  });
  /** 1 with their heads down, getting on with it. */
  let graze = 1;

  let view: View = 'door';
  let since = 0;
  const show = (next: View) => () => {
    view = next;
    since = 0;
  };
  camera.play((_, position, target) => {
    since += stage.clock.dt;
    const k = smoothstep(0, 9, since);
    if (view === 'door') {
      put(position, lerp(-0.5, -0.2, k), lerp(1.42, 1.25, k), 1.85);
      position.y = Math.max(position.y, spot.y + 1.8);
      put(target, 5, 0.1, 0.35);
      return 52 + wider;
    }
    if (view === 'dog') {
      put(position, lerp(0.95, 1.15, k), lerp(0.25, 0.1, k), 0.62);
      put(target, 3.0, -0.55, 0.5);
      return lerp(36, 32, k);
    }
    if (view === 'sheep') {
      put(position, lerp(2.1, 2.5, k), lerp(1.9, 1.7, k), 0.8);
      put(target, 5.2, 0.55, 0.62);
      return 42 + wider;
    }
    if (view === 'her') {
      put(position, 3.4, lerp(0.75, 0.55, k), 1.2);
      put(target, 0, 0, 1.25);
      return lerp(34, 30, k);
    }
    if (view === 'both') {
      put(position, lerp(1.9, 2.2, k), lerp(3.9, 3.5, k), 0.95);
      put(target, 1.3, -0.4, 0.8);
      return 38 + wider;
    }
    put(position, lerp(8.5, 13, k), lerp(4, 6, k), lerp(2.4, 6.4, k));
    put(target, 1.5, 0, 1);
    return 46 + wider;
  });

  let over = false;
  const bell = (): void => ctx.events.emit('nollaig:bell', { position: put(new THREE.Vector3(), 160, 40, 6) });
  /** Behind whatever else is going on: the sheep stay where they are put only while they are being told to. */
  stage.run((function* (): Scene {
    while (!over) {
      flock.forEach((s, i) => life.flock?.set(i, s.x, s.z, s.yaw, 0, graze));
      yield 0;
    }
    life.flock?.clear();
  })());
  yield* stage.fade(0, 1.8);
  bell();
  yield 2.4;

  let done = false;
  d.say([
    { text: 'I only came out for turf.', hold: 2.6 },
    { who: 'A sheep', text: 'Is she gone in?', hold: 2.4, shown: () => { show('sheep')(); graze = 0; } },
    { who: 'Bosun', text: "She's behind you.", hold: 2.4, shown: show('dog') },
    { who: 'A sheep', text: 'Baa.', hold: 2.6, shown: () => { show('sheep')(); flock.forEach((s) => (s.yaw = Math.atan2(spot.x - s.x, spot.z - s.z))); } },
    { who: 'Bosun', text: "It's all right. It's only the one night. She won't tell.", hold: 3.8, shown: show('dog') },
    { text: 'Bosun?', hold: 2.2, shown: show('her') },
    { who: 'Bosun', text: "I've been meaning to say. About the stick.", hold: 3.4, shown: show('dog') },
    { who: 'Bosun', text: "You keep losing it. I keep finding it. I don't mind. I only thought you should know.", hold: 5.4 },
    { who: 'A sheep', text: "And there's thirty-one of us. Would somebody ever tell Packie.", hold: 4, shown: show('sheep') },
    { who: 'Bosun', text: "That first night. The storm. You couldn't see where you were.", hold: 4.2, shown: show('both') },
    { who: 'Bosun', text: 'I could.', hold: 3, shown: show('dog'), gone: bell },
    { text: 'Bosun, do you…', hold: 2.4, shown: show('her') },
    { who: 'Bosun', text: 'Woof.', hold: 2.6, shown: show('dog'), gone: () => (done = true) },
  ]);
  yield () => done;
  graze = 1;
  show('both')();
  stage.place(put(new THREE.Vector3(), 2.05, -0.5, 0), yaw);
  stage.gesture('pet', 3.4);
  life.command({ do: 'pet' });
  yield 1;
  d.say([{ text: 'Happy Christmas, Bosun.', hold: 4 }]);
  yield 3.6;
  show('high')();
  yield 6;
  yield* stage.fade(1, 1.6);
  over = true;
  weather.day = was.day;
  weather.stormOverride = was.storm;
  state.player.flame = was.flame;
  stage.gesture('none', 0);
  life.command({ do: 'follow' });
  stage.place(put(new THREE.Vector3(), 1.2, 0, 0), yaw);
  camera.release(0);
  camera.behindPlayer();
  stage.cinematic(false);
  yield* stage.fade(0, 1);
}
