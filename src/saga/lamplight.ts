import * as THREE from 'three';
import { clamp, smooth } from '../core/math';
import { tween, type Scene } from '../core/script';
import type { GameState, StoryLine, World } from '../core/types';
import type { Game } from '../game/game';
import type { Ui } from '../ui/ui';
import { Flame } from './mouth';

interface Deps {
  scene: THREE.Scene; game: Game; ui: Ui; world: World; state: GameState;
  /** Something happens at the window that ought to be heard. */
  beat(of: 'strike' | 'lamp' | 'offshore', position: THREE.Vector3): void;
  /** Puts Nóra in front of the house, and gives back where she is standing. */
  nora(at: THREE.Vector3, yaw: number): void;
  feel(mood: 'grieving' | 'warm'): void;
  /** Lights whoever is there, as if from here, or stops with null. */
  light(at: THREE.Vector3 | null): void;
  /** Whether there is room for somebody to stand. */
  room(at: THREE.Vector3): boolean;
  /** Which way is out to sea from here. */
  seaward(from: THREE.Vector3): number;
  /** What was said was read. */
  spoken(lines: StoryLine[]): Scene;
}

export interface Lamplight {
  /** At the dark window, before she lights it. */
  before: StoryLine[];
  /** Nóra, coming up the road to her own house. */
  asked: StoryLine[];
  /** From out on the water. */
  after: StoryLine[];
}

/** Sunday, last thing: the lamp that Manus Friel put in Una's window every Sunday. Ends in the dark, with the week over. */
export function* lampInWindow({ scene, game, world, state, beat, nora, feel, light, room, seaward, spoken }: Deps, lines: Lamplight): Scene {
  const { stage, clock, weather } = game;
  const { una } = world.sites;
  yield* stage.fade(1, 0.5);
  stage.cinematic(true);
  if (!una) {
    yield* stage.fade(0, 0.3);
    yield* spoken([...lines.before, ...lines.asked, ...lines.after]);
    yield* stage.fade(1, 1.2);
    return;
  }
  const upright = innerWidth < innerHeight;
  weather.day = Math.floor(weather.day) + 0.89;
  world.look?.('lantern', 0);
  const [s, c] = [Math.sin(una.yaw), Math.cos(una.yaw)];
  /** So far out from the front of the house, and so far along it. */
  const by = (out: number, side: number, up = 0) => new THREE.Vector3(una.position.x + s * out + c * side, una.position.y + up, una.position.z + c * out - s * side);
  const ground = (p: THREE.Vector3) => p.setY(world.heightAt(p.x, p.z));
  const sill = by(SILL.out, SILL.side, SILL.up);
  // She is in behind it, as far as anybody is to know, and really well behind the picture.
  stage.place(ground(by(-12, SILL.side)), una.yaw + Math.PI);
  const spots = [[1.2, -1.9], [1.2, -4.3], [1.7, -2.4], [2.1, -1.1], [2.1, -3.6], [1.8, 0.2]].map(([o, a]) => ground(by(o, a))).filter(room);
  const hers = spots[0] ?? ground(by(1.2, -1.9));
  const facing = Math.atan2(sill.x - hers.x, sill.z - hers.z);
  nora(hers, facing);
  feel('grieving');
  const flame = new Flame();
  flame.object.position.copy(sill);
  scene.add(flame.object);
  // Nobody is in yet, so there is nothing behind the glass.
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(0.83, 0.87), new THREE.MeshBasicMaterial({ color: 0x05070c, transparent: true, opacity: 0.99, depthWrite: false }));
  dark.position.copy(by(-1.455, SILL.side, 1.36));
  dark.rotation.y = una.yaw;
  scene.add(dark);
  const gutter = () => 0.92 + 0.05 * Math.sin(state.time * 7) + 0.03 * Math.sin(state.time * 19);

  let shot = 0;
  let t = 0;
  const sea = offing(world, state.tide, sill, seaward(world.sites.landing.position));
  stage.camera.play((_t, position, target) => {
    t += clock.dt;
    if (shot === 0) {
      // The window, from the road, and nearer all the time.
      const far = (upright ? 3.6 : 3.3) - 0.07 * t;
      position.copy(by(SILL.out + far, SILL.side - 0.7, SILL.up + 0.25));
      target.copy(sill).y += 0.12;
      stage.camera.sharp = position.distanceTo(sill);
      return upright ? 46 : 34;
    }
    if (shot === 1) {
      // Her face, with the light of it on her, from beside the window.
      const k = smooth(clamp(t / 6));
      const turn = facing + (hers.x === sill.x ? 0 : 0.5);
      const far = 1.75 - 0.25 * k;
      position.set(hers.x + Math.sin(turn) * far, hers.y + 1.5, hers.z + Math.cos(turn) * far);
      target.copy(hers).y += 1.44;
      stage.camera.sharp = far;
      return upright ? 40 : 31;
    }
    // Out where the boats are. It draws away, and the light does not get any smaller for a while.
    const off = sea.far + 3.2 * t;
    position.set(sill.x + Math.sin(sea.way) * off, sea.up + 0.25 * Math.sin(t * 0.8) + 0.06 * t, sill.z + Math.cos(sea.way) * off);
    target.copy(sill).y += 0.05 * off;
    stage.camera.sharp = position.distanceTo(sill);
    return upright ? 40 : 26;
  });
  yield 0.4;
  yield* stage.fade(0, 0.9);
  yield 0.4;
  yield* spoken(lines.before);
  beat('strike', sill);
  yield* tween(0.5, clock, (k) => {
    flame.set(0.12 * k * gutter());
    dark.material.opacity = 0.99 - 0.06 * k;
  });
  yield 0.5;
  beat('lamp', sill);
  yield* tween(2.2, clock, (k) => {
    flame.set((0.12 + 0.34 * smooth(k)) * gutter());
    dark.material.opacity = 0.93 * (1 - smooth(k));
  });
  dark.removeFromParent();
  dark.geometry.dispose();
  dark.material.dispose();
  yield 1.1;
  shot = 1;
  t = 0;
  light(hers.clone().add(new THREE.Vector3(Math.sin(facing) * 0.62, 1.5, Math.cos(facing) * 0.62)));
  yield 0.7;
  yield* spoken(lines.asked.slice(0, 2));
  feel('warm');
  yield* spoken(lines.asked.slice(2));
  yield 1.6;
  yield* stage.fade(1, 0.7);
  light(null);
  shot = 2;
  t = 0;
  flame.set(0.9, Math.max(1.6, sea.far * 0.022));
  beat('offshore', sill);
  yield 0.15;
  yield* stage.fade(0, 1.2);
  yield 1.2;
  yield* spoken(lines.after);
  yield 2.4;
  yield* stage.fade(1, 2);
  flame.dispose();
  world.look?.(null, 0);
  stage.camera.release(0);
}

/** Somewhere over the water with nothing between it and the window: the nearest there is, and as low as it can be. `far` metres off, `way` round from it. */
function offing(world: World, tide: number, sill: THREE.Vector3, out: number): { way: number; far: number; up: number } {
  for (const up of [4, 7, 11, 16, 24])
    for (let far = 60; far <= 300; far += 20)
      for (const turn of [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6, 0.85, -0.85, 1.1, -1.1]) {
        const way = out + turn;
        const at = (d: number) => world.heightAt(sill.x + Math.sin(way) * d, sill.z + Math.cos(way) * d);
        if (at(far) > tide - 0.5 || at(far + 40) > tide - 0.5) continue;
        let clear = true;
        for (const from of [far, far + 40]) for (let d = 3; d < from - 2 && clear; d += 3) clear = at(d) < sill.y - 0.5 + ((tide + up - sill.y) * d) / from;
        if (clear) return { way, far, up: tide + up };
      }
  return { way: out, far: 150, up: tide + 26 };
}

/** The middle of her front window, from where she stands at the door. */
const SILL = { out: -1.42, side: -3.15, up: 1.13 };
