import * as THREE from 'three';
import { clamp, smooth } from '../core/math';
import { tween, type Scene } from '../core/script';
import type { GameState, StoryLine, World } from '../core/types';
import type { Game } from '../game/game';
import type { Ui } from '../ui/ui';
import { Flame } from './mouth';

interface Deps {
  scene: THREE.Scene; game: Game; ui: Ui; world: World; state: GameState;
  /** Something happens at the lamp that ought to be heard. */
  beat(of: 'strike' | 'blown' | 'lit' | 'offshore', position: THREE.Vector3): void;
  /** Puts Nóra at the foot of it. */
  nora(at: THREE.Vector3, yaw: number): void;
  /** Lights whoever is there, as if from here, or stops with null. */
  light(at: THREE.Vector3 | null): void;
  /** Whether there is room for somebody to stand. */
  room(at: THREE.Vector3): boolean;
}

/** Saturday: the harbour lamp, dark for sixty years. The first match goes out. Ends with it lit, and everybody able to see it. */
export function* harbourLamp({ scene, game, ui, world, state, beat, nora, light, room }: Deps, lines: StoryLine[]): Scene {
  const { stage, clock, berth } = game;
  const at = (world.object?.userData.week as { harbour?: { x: number; y: number; z: number } } | undefined)?.harbour;
  if (!at || !berth) {
    world.leave?.('light', true);
    ui.say(lines);
    yield () => !ui.speaking;
    return;
  }
  const upright = innerWidth < innerHeight;
  const lamp = new THREE.Vector3(at.x, at.y, at.z);
  const [s, c] = [Math.sin(berth.pier.yaw), Math.cos(berth.pier.yaw)];
  /** From the lamp: so far back along the pier, and so far to the side of it. */
  const by = (back: number, side: number, up = 0) => {
    const p = new THREE.Vector3(lamp.x - s * back + c * side, 0, lamp.z - c * back - s * side);
    return p.setY(up || world.heightAt(p.x, p.z));
  };
  yield* stage.fade(1, 0.5);
  stage.cinematic(true);
  const spots = [[1.1, 0.5], [1.1, -0.5], [1.5, 0], [0.4, 1.1], [0.4, -1.1], [2, 0.6], [2, -0.6]].map(([b, o]) => by(b, o)).filter(room);
  const hers = spots[0] ?? by(1.2, 0.5);
  const other = spots.find((p) => p.distanceTo(hers) > 0.85) ?? by(1.6, -0.6);
  stage.place(hers, berth.pier.yaw);
  nora(other, berth.pier.yaw);
  const flame = new Flame();
  flame.object.position.copy(lamp);
  scene.add(flame.object);

  let shot = 0;
  let t = 0;
  // The side of the pier that it is seen best from: across the end of it, out over the water.
  const gutter = () => 0.8 + 0.12 * Math.sin(state.time * 13) + 0.08 * Math.sin(state.time * 31);
  stage.camera.play((_t, position, target) => {
    t += clock.dt;
    if (shot === 0) {
      // Close to the glass, a little below it, with the sky going by behind.
      position.copy(by(1.75 - 0.03 * t, 0.9, lamp.y - 0.12));
      target.copy(lamp).y += 0.05;
      stage.camera.sharp = position.distanceTo(lamp);
      return upright ? 46 : 36;
    }
    if (shot === 1) {
      // From out in it, where the three of them are: the island a black shape, and the one light.
      const out = 34 + 1.3 * t;
      position.copy(by(-out, 9, state.tide + 3 + 0.5 * Math.sin(t * 0.9)));
      target.copy(lamp).y += 0.3;
      stage.camera.sharp = out;
      return upright ? 44 : 30;
    }
    // The two of them under it, with the light on their faces.
    const mid = hers.clone().lerp(other, 0.5);
    position.copy(by(0, 0)).sub(by(1, 0)).setY(0).multiplyScalar(2.7 - 0.05 * t).add(mid);
    position.y = Math.max(mid.y + 1.2, world.heightAt(position.x, position.z) + 0.5);
    target.copy(mid).y += 1.45;
    stage.camera.sharp = position.distanceTo(target);
    return upright ? 50 : 38;
  });
  yield 0.3;
  yield* stage.fade(0, 0.6);
  yield 0.8;
  // The first one the wind gets.
  beat('strike', lamp);
  yield* tween(0.5, clock, (k) => flame.set(0.32 * k * gutter()));
  yield* tween(0.7, clock, () => flame.set(0.32 * gutter()));
  beat('blown', lamp);
  yield* tween(0.18, clock, (k) => flame.set(0.32 * (1 - k)));
  yield 1.1;
  beat('strike', lamp);
  yield* tween(0.6, clock, (k) => flame.set(0.3 * k * gutter()));
  yield* tween(1.7, clock, (k) => flame.set((0.3 + 0.7 * smooth(clamp(k * 1.2 - 0.2))) * gutter()));
  world.leave?.('light', true);
  beat('lit', lamp);
  light(lamp.clone().add(new THREE.Vector3(s * 0.4, -0.9, c * 0.4)));
  flame.set(0.7);
  yield 0.9;
  yield* stage.fade(1, 0.25);
  shot = 1;
  t = 0;
  beat('offshore', lamp);
  flame.set(1, 3.4);
  yield 0.1;
  yield* stage.fade(0, 0.5);
  yield 0.6;
  ui.say(lines.slice(0, 1));
  yield () => !ui.speaking;
  yield 0.7;
  shot = 2;
  t = 0;
  // Low enough to be on their faces, as it would be if there were more of it.
  const warm = hers.clone().lerp(other, 0.5);
  light(warm.add(new THREE.Vector3(s * 0.9, 2.15, c * 0.9)));
  flame.set(0.7);
  ui.say(lines.slice(1));
  yield () => !ui.speaking;
  yield 0.6;
  yield* stage.fade(1, 0.5);
  light(null);
  flame.dispose();
  stage.camera.release(0);
}
