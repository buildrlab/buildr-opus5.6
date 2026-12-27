import * as THREE from 'three';
import type { Scene } from '../core/script';
import type { Ctx, Life, StoryLine, World } from '../core/types';
import type { Game } from '../game/game';
import type { Ui } from '../ui/ui';

interface Deps { ctx: Ctx; game: Game; ui: Ui; world: World; life: Life }

/** Tuesday night: water from the well, and then Packie's sheep, who have found her window. Ends in the dark, with the day over. */
export function* sheepAtWindow({ ctx, game, ui, world, life }: Deps, lines: StoryLine[], well: THREE.Vector3): Scene {
  const { stage, clock, weather } = game;
  const una = world.sites.una;
  const upright = innerWidth < innerHeight;
  yield* stage.fade(1, 0.3);
  stage.cinematic(true);
  // The can going in, heard in the dark.
  ctx.events.emit('player:splash', { position: well.clone() });
  yield 0.9;
  if (!una) {
    yield* stage.fade(0, 0.3);
    ui.say(lines);
    yield () => !ui.speaking;
    stage.camera.release(0);
    stage.cinematic(false);
    return;
  }

  // Outside, long after dark, with the lamp lit within.
  weather.day = Math.floor(weather.day) + 0.87;
  world.look?.('lantern', 0);
  const [s, c] = [Math.sin(una.yaw), Math.cos(una.yaw)];
  const at = (out: number, side: number) => ({ x: una.position.x + s * out + c * side, z: una.position.z + c * out - s * side });
  const inn = una.yaw + Math.PI;
  const flock: [number, number, number][] = [[1.45, -2.45, 0], [2.0, -3.7, -0.35], [2.3, -1.3, 0.3], [3.4, -2.6, 0.1], [3.2, -0.2, 0.5]];
  let near = 0;
  const graze = () => flock.forEach(([out, side, turn], i) => {
    const p = at(out - (i ? 0.25 * near : 0), side);
    life.flock?.set(i, p.x, p.z, inn + turn, 0, 0);
  });
  graze();
  const her = at(9, -4);
  stage.place(new THREE.Vector3(her.x, world.heightAt(her.x, her.z), her.z), inn);
  let t = 0;
  stage.camera.play((_t, position, target) => {
    t += clock.dt;
    near = Math.min(1, t / 9);
    graze();
    const p = at((upright ? 4.9 : 5.2) - 0.1 * t, (upright ? -4.7 : -5.9) + 0.05 * t);
    position.set(p.x, Math.max(una.position.y, world.heightAt(p.x, p.z)) + 1.35, p.z);
    const w = at(0.9, upright ? -3.1 : -2.3);
    target.set(w.x, una.position.y + 1.15, w.z);
    stage.camera.sharp = position.distanceTo(target);
    return upright ? 58 : 36;
  });
  yield 0.6;
  ctx.events.emit('saga:beat', { of: 'sheep', position: una.position });
  yield* stage.fade(0, 0.8);
  yield 0.9;
  for (const l of lines) {
    if (l.hear) ctx.events.emit('saga:beat', { of: l.hear });
    ui.say([l]);
    yield () => !ui.speaking;
    yield 0.5;
  }
  yield 0.5;
  yield* stage.fade(1, 0.9);
  life.flock?.clear();
  world.look?.(null, 0);
  stage.camera.release(0);
  stage.cinematic(false);
}
