/** Tuesday, after the sheep are in: the whole of it, from the pen and back to the pen. `yield* fogScene(fog, deps)` from the week. */
import * as THREE from 'three';
import { Builder, makeBuiltMaterial, Surf } from '../world/build';
import type { Input } from '../core/input';
import type { Scene } from '../core/script';
import type { Ctx, GameState, Life, StoryLine, World } from '../core/types';
import type { Game } from '../game/game';
import { fog as words } from '../story/perils';
import type { AnyId } from '../story/people';
import type { Ui } from '../ui/ui';
import type { Fog } from './index';

export interface FogSceneDeps {
  ctx: Ctx;
  game: Game;
  ui: Ui;
  life: Life;
  world: World;
  state: GameState;
  input: Input;
}

const VOICES: Record<string, AnyId> = { Packie: 'packie', 'The man in the coat': 'condy' };
const read = (l: StoryLine) => Math.max(2, l.hold ?? 1.7 + l.text.length * 0.052);

export function* fogScene(fog: Fog, { ctx, game, ui, life, world, state, input }: FogSceneDeps): Scene {
  const { stage, clock } = game;
  const { people } = life;
  const pen = game.spot('pen');
  if (!pen || !people?.gather) return;
  const ground = (x: number, z: number) => new THREE.Vector3(x, world.heightAt(x, z), z);

  /** Says them one after another, and lets her press on. `on` is told as each comes up. */
  function* speak(lines: StoryLine[], on?: (i: number) => void): Scene {
    for (const [i, l] of lines.entries()) {
      on?.(i);
      const hold = read(l);
      const id = l.who ? VOICES[l.who] : undefined;
      ui.say([{ ...l, hold }]);
      if (id) {
        people!.speak(id, hold - 0.4);
        const from = [...people!.list, ...(people!.guests ?? [])].find((p) => p.id === id)?.position ?? state.player.position;
        ctx.events.emit('folk:say', { who: id, text: l.text, position: from });
      } else life.say?.(l.text);
      input.clear();
      let left = hold + 0.15;
      yield () => (left -= clock.dt) <= 0 || (left < hold - 0.4 && (input.take('use') || input.take('confirm') || input.take('jump')));
    }
  }

  stage.cinematic(true);
  yield* stage.fade(1, 0.9);
  if (!fog.start(words, pen)) {
    stage.cinematic(false);
    yield* stage.fade(0, 0.8);
    return;
  }
  const { him } = fog.where!;
  const [s, c] = [Math.sin(him.out), Math.cos(him.out)];
  /** By him: metres back from the edge, and to the right looking out. */
  const by = (back: number, side: number) => ground(him.x - s * back - c * side, him.z - c * back + s * side);
  const sat = { id: 'packie' as const, at: by(0, 0), yaw: him.out, pose: 'sit' as const };
  const over = by(0.5, 0.1);
  // That rock.
  const stone = new Builder(ctx.rng('fog/rock'), ctx.quality === 'low').at(0, 0, 0);
  // Knee high, flat on top, no deeper than leaves his legs out in front of it, and worn, with a smaller one fallen against it.
  stone.set(Surf.Stone, 0x9a958a).box(0, -0.2, -0.16, 1.0, 0.7, 0.5, { round: true, worn: true, jit: 0.1, turn: 0.08 });
  stone.box(0.62, -0.15, 0.24, 0.42, 0.36, 0.38, { round: true, worn: true, jit: 0.2, turn: 0.9, tilt: 0.12 });
  const rockSkin = makeBuiltMaterial({ value: [0, 0, 0, 0, 0] }, { value: [0, 0, 0, 0, 0] });
  const rock = stone.mesh(rockSkin, false);
  rock.castShadow = rock.receiveShadow = ctx.quality !== 'low';
  rock.position.copy(sat.at);
  rock.rotation.y = him.out;
  rock.updateMatrix(); // built things stand still, and don't look for themselves
  ctx.scene.add(rock);
  people.gather([sat, { id: 'condy', at: over, yaw: him.out, pose: 'grip' }]);
  stage.camera.release(0);
  stage.camera.behindPlayer();
  yield 0.4;
  yield* stage.fade(0, 1.6);
  try {
    yield* speak(words.start);
    stage.cinematic(false);
    yield () => fog.state !== 'running';
    if (fog.state !== 'there') return;

    /* Two people in the fog, one standing over the other: seen from behind, where it cannot be told. */
    stage.cinematic(true);
    const p = state.player.position;
    const him_y = world.heightAt(him.x, him.z);
    // From the side of him she came by.
    const hand = (p.x - him.x) * -c + (p.z - him.z) * s < 0 ? -1 : 1;
    const near = Math.hypot(p.x - him.x, p.z - him.z) < 14;
    if (!near) yield* stage.fade(1, 0.6);
    const wide = innerWidth < innerHeight ? 16 : 0;
    stage.camera.play(
      (t, position, target) => {
        position.copy(by(6.2 - t * 0.12, hand * 2.6)).y += 1.35;
        position.y = Math.max(position.y, him_y + 1.2);
        target.copy(by(0.3, 0)).y += 0.95;
        return 27 + wide;
      },
      near ? 0.9 : 0,
    );
    if (!near) yield* stage.fade(0, 0.8);
    yield* speak(words.found.slice(0, 1));
    // She comes up beside them, on the other side from where it is seen.
    const her = by(1.5, -hand * 1.7);
    stage.place(her, Math.atan2(over.x - her.x, over.z - her.z));
    life.placeDog(by(2.6, -hand * 2.2), him.out);
    life.command({ do: 'sit', at: by(2.6, -hand * 2.2), yaw: Math.atan2(over.x - her.x, over.z - her.z) });
    const three = (t: number, position: THREE.Vector3, target: THREE.Vector3) => {
      position.copy(by(2.6, hand * (3.5 - t * 0.02))).y = him_y + 1.35;
      position.y = Math.max(position.y, world.heightAt(position.x, position.z) + 0.8);
      target.copy(by(0.7, -hand * 0.55)).y = him_y + 1.12;
      // Three of them across, and a narrow picture to get them into.
      return 37 + wide * 1.6;
    };
    const close = (t: number, position: THREE.Vector3, target: THREE.Vector3) => {
      position.copy(by(0.95, hand * (1.55 - Math.min(t, 6) * 0.02))).y = him_y + 1.5;
      target.copy(by(0.12, 0)).y = him_y + 1.08;
      return 33 + wide * 0.6;
    };
    // From out over the drop, which is the only place both their faces can be seen from.
    const out = (t: number, position: THREE.Vector3, target: THREE.Vector3) => {
      position.copy(by(-3.4 + Math.min(t, 9) * 0.05, hand * 1.1)).y = him_y + 1.15;
      position.y = Math.max(position.y, world.heightAt(position.x, position.z) + 0.5);
      target.copy(by(0.3, 0)).y = him_y + 0.92;
      return 36 + wide * 0.5;
    };
    function* letGo(): Scene {
      yield 1.4;
      people!.gather!([sat, { id: 'condy', at: over, yaw: him.out, pose: 'stand' }]);
    }
    const after = words.found.slice(1);
    stage.camera.play(three, 0);
    yield* speak(after, (i) => {
      if (i === after.length - 3) stage.camera.play(out, 0);
      // The hand, on its way off him. He takes a moment to do it.
      if (i === after.length - 1) {
        stage.camera.play(close, 0);
        stage.run(letGo());
      }
    });
    yield* stage.fade(1, 0.9);

    /* Down again, and it goes as it came. */
    const down = Math.atan2(him.x - pen.x, him.z - pen.z);
    const at = ground(pen.x + Math.sin(down) * 7, pen.z + Math.cos(down) * 7);
    const beside = ground(at.x + Math.cos(down) * 1.5, at.z - Math.sin(down) * 1.5);
    people.gather([
      { id: 'packie', at: beside, yaw: down + Math.PI, pose: 'stand' },
      { id: 'condy', at: over, yaw: 0, pose: 'away' },
    ]);
    stage.place(at, down + Math.PI);
    life.placeDog(ground(at.x - Math.cos(down) * 1.3, at.z + Math.sin(down) * 1.3), down + Math.PI);
    life.command({ do: 'follow' });
    fog.beat('home');
    fog.lift(11);
    stage.camera.play((t, position, target) => {
      position.copy(
        ground(
          at.x - Math.sin(down) * (4.6 - t * 0.05) + Math.cos(down) * 2,
          at.z - Math.cos(down) * (4.6 - t * 0.05) - Math.sin(down) * 2,
        ),
      ).y += 1.6;
      target.lerpVectors(at, beside, 0.5).y += 1.25;
      return 40 + wide;
    }, 0);
    yield 0.3;
    yield* stage.fade(0, 1.4);
    yield* speak(words.home);
    stage.camera.release(1.2);
    stage.camera.behindPlayer();
    stage.cinematic(false);
  } finally {
    rock.removeFromParent();
    rock.geometry.dispose();
    rockSkin.dispose();
    fog.lift(3);
    if (state.cinematic) stage.cinematic(false);
  }
}
