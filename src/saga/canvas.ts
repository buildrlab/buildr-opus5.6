import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { clamp, damp, smooth } from '../core/math';
import type { Scene } from '../core/script';
import type { GameState, People, StoryLine, World } from '../core/types';
import type { Game } from '../game/game';
import { BARE, DONE, tarred } from '../game/lettering';
import { CURRACH } from '../life/people/things';
import type { Ui } from '../ui/ui';

interface Deps { game: Game; ui: Ui; input: Input; world: World; state: GameState; colliders: ColliderIndex; people?: People | null }

const SLACK = ['Don\u2019t let it go!', 'I said tight. That\u2019s a curtain.', 'Hold it, or we\u2019ll be bailing.'];

/** Something to press and keep pressing: a finger, the mouse, E or Space, or the gamepad's button. */
export function grip(root: HTMLElement, input: Input, says: string): { held(): boolean; fill(k: number): void; say(text: string): void; end(): void } {
  const b = document.createElement('button');
  b.className = 'grip';
  // Which key it is, for whoever has keys.
  const cap = document.createElement('kbd');
  const words = document.createElement('span');
  words.textContent = says;
  b.append(cap, words);
  let device = '';
  let down = false;
  let space = false;
  const press = (e: PointerEvent) => { down = true; e.preventDefault(); };
  const off = () => { down = false; };
  const key = (e: KeyboardEvent) => { if (e.code === 'Space' || e.code === 'Enter') space = e.type === 'keydown'; };
  const still = (e: Event) => e.preventDefault();
  b.addEventListener('pointerdown', press);
  b.addEventListener('contextmenu', still);
  addEventListener('pointerup', off);
  addEventListener('pointercancel', off);
  addEventListener('blur', off);
  addEventListener('keydown', key);
  addEventListener('keyup', key);
  root.append(b);
  root.classList.add('gripping');
  return {
    held() {
      if (device !== input.device) {
        device = input.device;
        cap.textContent = device === 'gamepad' ? 'X' : 'E';
        cap.hidden = device === 'touch';
      }
      const on = down || space || input.useHeld;
      cap.classList.toggle('k-down', on);
      b.classList.toggle('on', on);
      return on;
    },
    fill: (k) => b.style.setProperty('--k', k.toFixed(3)),
    say: (text) => { if (words.textContent !== text) words.textContent = text; },
    end() {
      for (const n of ['pointerup', 'pointercancel', 'blur'] as const) removeEventListener(n, off);
      removeEventListener('keydown', key);
      removeEventListener('keyup', key);
      root.classList.remove('gripping');
      b.remove();
    },
  };
}

/** The last of the canvas, from under Sorcha's brush out past the bow to two fists. `slack` is 1 when nobody is pulling. */
function flap(): { mesh: THREE.Mesh; pull(slack: number): void } {
  const [N, M] = [10, 6];
  const g = new THREE.PlaneGeometry(1, 1, N, M);
  const p = g.attributes.position as THREE.BufferAttribute;
  const pull = (slack: number) => {
    for (let j = 0; j <= M; j++)
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const s = j / M - 0.5;
        // Out of the shape of the bow into the straight edge she holds, in folds that run from fist to fist.
        const x = CURRACH.half - 0.3 + t * 0.55;
        const wide = 0.17 + 0.27 * t;
        const over = (1 - t) ** 2 * 0.3 * (2 * s) ** 2;
        const fold = 0.012 * t * Math.cos(s * 38) + 0.02 * (4 * s * s) * t;
        p.setXYZ(j * (N + 1) + i, x, 0.835 + 0.02 * t - over + fold - slack * 0.13 * Math.sin(Math.PI * t) * (1 - s * s), s * wide);
      }
    p.needsUpdate = true;
    g.computeVertexNormals();
  };
  pull(0);
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x7f745d, roughness: 0.95, side: THREE.DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, pull };
}

/** Wednesday: she pulls the last of the canvas tight while Sorcha tars her way along to her. Let go and it waits, though never for ever. */
export function* holdCanvas({ game, ui, input, world, state, people, colliders }: Deps, lines: StoryLine[], who: string): Scene {
  const { stage, clock } = game;
  const boat = people?.object?.getObjectByName('boat');
  if (!boat) {
    ui.say(lines);
    yield () => !ui.speaking;
    return;
  }
  boat.updateWorldMatrix(true, false);
  const put = (x: number, y: number, z: number) => boat.localToWorld(new THREE.Vector3(x, y, z));
  yield* stage.fade(1, 0.3);
  stage.cinematic(true);
  const stand = put(CURRACH.half + 0.64, 0, 0);
  const end = put(0, 0, 0);
  stage.place(stand.setY(world.heightAt(stand.x, stand.z)), Math.atan2(end.x - stand.x, end.z - stand.z));
  state.player.gesture = 'pull';
  const sail = flap();
  boat.add(sail.mesh);
  let slack = 0.3;
  people?.tar?.(BARE - 0.2);
  const upright = innerWidth < innerHeight;
  // Upright, from past the end of it, so that the two of them come close together.
  // Across the boat from Sorcha, so that it is her face and the tar coming, with the two hands at the end of it.
  const side = [1, -1].map((s) => upright ? put(s > 0 ? 5 : 4.2, 1.95, s > 0 ? 3.5 : 4.2) : put(s > 0 ? 1.2 : 3.4, 1.75, 3.7)).find((p) => {
    p.y = Math.max(p.y, world.heightAt(p.x, p.z) + 1);
    return !colliders.blocks(p.x, p.y, p.z, 0.3);
  }) ?? put(1.2, 2.2, 3.7);
  const look = upright ? put(2.45, 0.85, -0.2) : put(1.75, 0.95, -0.2);
  const near = upright ? put(4.6, 1.65, 3) : put(2, 1.35, 2.5);
  let k = 0;
  stage.camera.play((_t, position, target) => {
    position.lerpVectors(side, near, smooth(k) * 0.8);
    target.copy(look);
    stage.camera.sharp = position.distanceTo(look);
    return upright ? 58 : 44;
  });
  yield 0.2;
  yield* stage.fade(0, 0.4);
  const pull = grip(ui.root, input, 'Hold it tight');
  let shown = 0;
  let quiet = 0;
  let let_go = 0;
  let began = false;
  const speak = (line: StoryLine) => {
    ui.say([{ ...line, who }]);
    quiet = 0;
  };
  speak(lines[0]);
  shown = 1;
  yield () => {
    const dt = clock.dt;
    const on = pull.held();
    began ||= on;
    if (on) k += dt / 8;
    // Left alone altogether, she has it done herself in the end.
    else k += dt / 45;
    k = clamp(k);
    tarred.value = damp(tarred.value, BARE + (DONE - BARE) * k, 4, dt);
    people?.tar?.(Math.min(tarred.value - 0.15, 1.75));
    pull.fill(k);
    slack = damp(slack, on ? 0 : 1, 7, dt);
    sail.pull(slack);
    quiet += dt;
    let_go = on || !began ? 0 : let_go + dt;
    if (!ui.speaking && quiet > 1) {
      if (let_go > 0.7) speak({ text: SLACK[Math.floor(k * 3) % 3], hold: 2 });
      else if (shown < lines.length && k > shown / (lines.length + 0.3)) speak(lines[shown++]);
    }
    return k >= 1;
  };
  pull.end();
  input.clear();
  tarred.value = DONE;
  yield () => !ui.speaking;
  for (; shown < lines.length; shown++) {
    speak(lines[shown]);
    yield () => !ui.speaking;
  }
  yield 0.4;
  yield* stage.fade(1, 0.35);
  state.player.gesture = 'none';
  sail.mesh.removeFromParent();
  sail.mesh.geometry.dispose();
  (sail.mesh.material as THREE.Material).dispose();
  people?.tar?.(null);
  // Out from the end of it, on Sorcha's side.
  const away = put(1.2, 0, -2.3);
  const at = people?.list.find((p) => p.id === 'sorcha')?.position ?? end;
  stage.place(away.setY(world.heightAt(away.x, away.z)), Math.atan2(at.x - away.x, at.z - away.z));
  stage.camera.behindPlayer();
  stage.camera.release(0);
  stage.cinematic(false);
  yield* stage.fade(0, 0.4);
}
