import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { clamp, damp, smooth } from '../core/math';
import { tween, type Scene } from '../core/script';
import type { GameState, Life, StoryLine, World } from '../core/types';
import type { Game } from '../game/game';
import type { Ui } from '../ui/ui';
import { grip } from './canvas';

interface Deps {
  scene: THREE.Scene; game: Game; ui: Ui; input: Input; world: World; state: GameState; life: Life; colliders: ColliderIndex;
  /** Something happens at the door that ought to be heard. */
  beat(of: 'creak' | 'plank' | 'hearth', position: THREE.Vector3): void;
  /** Lights her as if from here, or stops with null. */
  light(at: THREE.Vector3 | null): void;
}

/** The county's notice, too wet to read more than the first of it. */
function notice(): THREE.CanvasTexture {
  const c = Object.assign(document.createElement('canvas'), { width: 192, height: 256 });
  const g = c.getContext('2d')!;
  g.fillStyle = '#e4dcc6';
  g.fillRect(0, 0, 192, 256);
  g.fillStyle = '#3c362c';
  g.textAlign = 'center';
  g.font = '600 21px "Alegreya Sans", sans-serif';
  g.fillText('DONEGAL', 96, 40);
  g.fillText('COUNTY COUNCIL', 96, 64);
  g.font = '700 42px "Alegreya Sans", sans-serif';
  g.fillText('VACANT', 96, 126);
  g.fillStyle = 'rgb(60 54 44 / 0.45)';
  for (const [y, w] of [[156, 140], [174, 150], [192, 144], [210, 90]]) g.fillRect(96 - w / 2, y, w, 5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Light from `stops` round one place, on nothing. */
function fire(width: number, height: number, x: number, y: number, r: number, stops: [number, string][]): THREE.CanvasTexture {
  const c = Object.assign(document.createElement('canvas'), { width, height });
  const g = c.getContext('2d')!;
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, colour] of stops) f.addColorStop(at, colour);
  g.fillStyle = f;
  g.fillRect(0, 0, width, height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** What is seen of it in the doorway: the hearth is low, at the back. */
const warmth = () => fire(128, 256, 74, 196, 210, [[0, '#ffdf9c'], [0.12, '#f7a146'], [0.4, '#a8501c'], [0.8, '#4a1e0c'], [1, '#2a0f06']]);
/** And what gets out over the step. */
const pool = () => fire(128, 128, 64, 36, 78, [[0, '#c8742e'], [0.4, '#6a3312'], [1, '#000000']]);

/** Each pull, in seconds of holding on. The county did not spare the nails. */
const PULL = 1.7;

/** Grey, split along the grain, and wet for a good many winters. */
function weathered(): THREE.CanvasTexture {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 32 });
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 256, 32);
  for (let i = 0; i < 46; i++) {
    const y = (i * 13.7) % 32;
    g.strokeStyle = `rgb(40 34 26 / ${0.08 + ((i * 7) % 5) * 0.05})`;
    g.lineWidth = 0.6 + ((i * 3) % 4) * 0.4;
    g.beginPath();
    g.moveTo((i * 61) % 180, y);
    g.bezierCurveTo(90, y + 2.4 * Math.sin(i), 170, y - 2 * Math.cos(i), 60 + ((i * 97) % 200), y + 0.8);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The county's boards, as they are nailed across the door: how high, how wide and how crooked each is, and the long one over the rest of them. */
const BOARDS = [
  { y: 0.34, w: 0.19, roll: 0.03 }, { y: 0.72, w: 0.19, roll: -0.04 }, { y: 1.1, w: 0.19, roll: 0.02 }, { y: 1.48, w: 0.19, roll: 0.05 }, { y: 1.86, w: 0.19, roll: -0.02 },
  { y: 1.09, w: 0.15, roll: 0.995, long: 2.17, out: 0.035 },
];
/** Which come away with each pull, one that she can get her hands to. The second of them goes by itself, a moment after. */
const TURNS = [[5, 4], [2, 3], [1, 0]];
/** How far from her the board is when she has hold of it: closer for one that is over her head. */
const arms = (high: number) => (high > 1.4 ? 0.42 : 0.54);

/** Monday: her gran's door, and the boards the county put over it. Three good pulls, and then a fire. Ends with smoke from the chimney. */
export function* takeDown({ scene, game, ui, input, world, state, life, colliders, beat, light }: Deps, door: THREE.Vector3, yaw: number, lines: StoryLine[]): Scene {
  const { stage, clock } = game;
  const upright = innerWidth < innerHeight;
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  /** So far out from the door, and so far along the wall from it. */
  const by = (out: number, aside: number, up = 0) => new THREE.Vector3(door.x + s * out + c * aside, door.y + up, door.z + c * out - s * aside);
  const onGround = (p: THREE.Vector3) => p.setY(world.heightAt(p.x, p.z));

  yield* stage.fade(1, 0.5);
  stage.cinematic(true);
  world.leave?.('boards', true);
  const wood = weathered();
  const frame = new THREE.Group();
  frame.position.copy(door);
  frame.rotation.y = yaw;
  scene.add(frame);
  const made: { dispose(): void }[] = [wood];
  const planks = BOARDS.map(({ y, w, roll, long = 1.32, out = 0 }, i) => {
    /** Where her hands go: the top edge near the loose end, or as far up the long one as she can reach. */
    const hands = new THREE.Vector3(long > 2 ? long / 2 + (1.52 - y) / Math.sin(roll) : long - 0.17, w / 2, 0);
    const geometry = new THREE.BoxGeometry(long, w, 0.03);
    // It swings on the nail at its left end.
    geometry.translate(long / 2, 0, 0);
    const material = new THREE.MeshStandardMaterial({ map: wood, color: [0x8f8672, 0xa0947c, 0x7c7260][i % 3], roughness: 0.95 });
    made.push(geometry, material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.rotation.z = roll;
    mesh.position.set((-Math.cos(roll) * long) / 2, y - (Math.sin(roll) * long) / 2, 0.015 + out);
    frame.add(mesh);
    return { mesh, hands, roll, home: mesh.position.clone(), falling: -1, spin: i % 2 ? 1 : -1, landed: false };
  });
  // The county's notice, on the board that goes across all the others.
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.4), new THREE.MeshStandardMaterial({ map: notice(), roughness: 1, side: THREE.DoubleSide }));
  made.push(paper.geometry, paper.material as THREE.Material, (paper.material as THREE.MeshStandardMaterial).map!);
  paper.position.set(1.3, 0.1, 0.02);
  paper.rotation.z = -0.95;
  planks[5].mesh.add(paper);

  const p = state.player;
  /** How far out from the door she is, and how far along it. */
  const her = { out: 0.78, aside: 0.2 };
  const grasp = { at: new THREE.Vector3(), along: new THREE.Vector3(), strain: 0 };
  /** Both hands on the board, wherever it is, so hard. */
  const take = (board: (typeof planks)[number], strain: number) => {
    board.mesh.updateWorldMatrix(true, false);
    grasp.at.copy(board.hands).applyMatrix4(board.mesh.matrixWorld);
    grasp.along.set(1, 0, 0).transformDirection(board.mesh.matrixWorld);
    grasp.strain = strain;
  };
  /** Moves her there on her own feet, at `rate`. */
  const shift = (out: number, aside: number, rate: number) => {
    const dt = clock.dt;
    const from = by(her.out, her.aside);
    her.out = damp(her.out, out, rate, dt);
    her.aside = damp(her.aside, aside, rate, dt);
    p.position.copy(onGround(by(her.out, her.aside)));
    p.velocity.set(p.position.x - from.x, 0, p.position.z - from.z).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 2);
  };
  /** Up to the board, and back with it as it comes. */
  const follow = (rate: number) => {
    const [dx, dz] = [grasp.at.x - door.x, grasp.at.z - door.z];
    shift(dx * s + dz * c + arms(grasp.at.y - door.y), dx * c - dz * s, rate);
  };
  take(planks[TURNS[0][0]], 0);
  her.out = 0.05 + arms(grasp.at.y - door.y);
  her.aside = (grasp.at.x - door.x) * c - (grasp.at.z - door.z) * s;
  stage.place(onGround(by(her.out, her.aside)), yaw + Math.PI);
  p.gesture = 'pull';
  p.grasp = grasp;

  // From the side that nothing stands in the way of, far enough round to see what her hands are doing.
  const seat = (turn: number, far: number, up: number) => {
    const p = by(Math.cos(turn) * far, Math.sin(turn) * far);
    return p.setY(Math.max(world.heightAt(p.x, p.z), door.y) + up);
  };
  const turns = [0.95, -0.95, 0.75, -0.75, 1.1, -1.1];
  const clear = (turn: number) => {
    const p = seat(turn, upright ? 4.2 : 3.5, 1.5);
    let hidden = 0;
    for (let k = 0.15; k < 0.85; k += 0.1) if (colliders.blocks(p.x + (door.x + s * 0.5 - p.x) * k, door.y + 1.2, p.z + (door.z + c * 0.5 - p.z) * k, 0.15)) hidden++;
    return hidden;
  };
  const turn = turns.reduce((best, t) => (clear(t) < clear(best) ? t : best));
  // Bosun keeps out of the way of the boards, and out of the way of the lens.
  const beside = onGround(by(2.1, -1.5 * Math.sign(turn)));
  life.placeDog(beside, Math.atan2(door.x - beside.x, door.z - beside.z));
  let shot: 'pull' | 'dark' = 'pull';
  let near = 0;
  let t = 0;
  let jolt = 0;
  let up = 0;
  let smoked = false;
  const look = by(0.35, 0, 1.12);
  const face = by(0, 0, 1.15);
  stage.camera.play((_t, position, target) => {
    const dt = clock.dt;
    t += dt;
    jolt = damp(jolt, 0, 7, dt);
    if (shot === 'pull') {
      position.copy(seat(turn, (upright ? 4.3 : 3.6) - 0.7 * smooth(near), 1.45));
      target.copy(look);
      target.y += 0.025 * jolt * Math.sin(t * 47);
      stage.camera.sharp = position.distanceTo(look);
      return upright ? 50 : 42;
    }
    // Straight on, from the potatoes, with the dog on the step.
    // Then back and up from it, to where the smoke will be.
    up = damp(up, smoked ? 1 : 0, 1.1, dt);
    position.copy(seat(-0.16 * Math.sign(turn), 6.4 - 0.16 * Math.min(t, 5) + 3.2 * up, 1.35 + 0.5 * up));
    target.copy(face).y += 0.35 + 1.5 * up;
    stage.camera.sharp = position.distanceTo(face);
    return upright ? 54 : 40;
  });

  const say = (line?: StoryLine) => line && ui.say([line]);
  yield 0.3;
  yield* stage.fade(0, 0.7);
  say(lines[0]);
  yield () => !ui.speaking;

  /** One board on its way to the ground, and where it comes to rest: thrown aside, on the side away from the lens. */
  const fall = (dt: number) => {
    for (const p of planks) {
      if (p.falling < 0 || p.landed) continue;
      p.falling += dt;
      const k = clamp(p.falling / 0.62);
      const aside = -Math.sign(turn);
      const { mesh, home } = p;
      const n = planks.indexOf(p);
      const x = home.x + aside * (1.15 + 0.07 * n) * k;
      const z = home.z + (0.3 + 0.08 * (n % 3)) * k;
      const w = by(z, x);
      const ground = world.heightAt(w.x, w.z) - door.y + 0.03 + 0.02 * n;
      mesh.position.set(x, Math.max(ground, home.y + 0.9 * k - (home.y + 0.9 - ground) * k * k), z);
      mesh.rotation.set(1.5 * k, p.spin * 0.16 * k, p.roll * (1 - k) + p.spin * 0.12 * k);
      if (k >= 1) {
        p.landed = true;
        beat('plank', w);
      }
    }
  };
  let first = true;
  for (const [n, [own, after]] of TURNS.entries()) {
    const board = planks[own];
    const pull = grip(ui.root, input, first ? 'Hold to pull it off' : 'Hold to pull the next one');
    first = false;
    let k = 0;
    let strain = 0;
    let crept = 0;
    let idle = 0;
    yield () => {
      const dt = clock.dt;
      const on = pull.held();
      idle = on ? 0 : idle + dt;
      // It goes back a little when she lets go. Left alone altogether, the wind has it off in the end.
      k = clamp(k + (on ? dt / PULL : idle > 12 ? dt / 3 : -dt / 5));
      strain = damp(strain, on ? 1 : 0, 9, dt);
      near = damp(near, (n + k) / 3, 2, dt);
      if (on && k > crept) {
        crept = k + 0.3;
        beat('creak', board.mesh.getWorldPosition(new THREE.Vector3()));
      }
      const shake = strain * 0.012 * Math.sin(state.time * 38);
      board.mesh.rotation.y = -(0.05 * strain + 0.3 * k * k) - shake;
      board.mesh.position.z = board.home.z + 0.05 * k;
      take(board, Math.max(strain, 0.4 * k));
      follow(9);
      pull.fill(k);
      fall(dt);
      return k >= 1;
    };
    pull.end();
    input.clear();
    jolt = 1;
    beat('plank', board.mesh.getWorldPosition(new THREE.Vector3()));
    board.falling = 0;
    p.gesture = 'none';
    p.grasp = null;
    // It gives all at once, and she has to take a step back or sit down.
    const [gave, along] = [her.out + 0.42, her.aside];
    let left = 0.55;
    yield () => {
      fall(clock.dt);
      shift(gave, along, 5.5);
      return (left -= clock.dt) <= 0;
    };
    planks[after].falling = 0;
    jolt = 0.5;
    say(lines[1 + n]);
    left = 1.1;
    const next = TURNS[n + 1];
    if (next) take(planks[next[0]], 0);
    yield () => {
      fall(clock.dt);
      left -= clock.dt;
      // A look at it, and in again for the next.
      if (left < 0.5 && next) {
        p.gesture = 'pull';
        p.grasp = grasp;
        follow(4);
      } else shift(gave, along, 5.5);
      return left <= -0.4 && !ui.speaking;
    };
    p.velocity.set(0, 0, 0);
  }

  // In she goes. It is dark, and then it is not.
  yield* stage.fade(1, 0.45);
  shot = 'dark';
  t = 0;
  life.away?.(true);
  frame.visible = false;
  const step = onGround(by(1.1, 0.75 * Math.sign(turn)));
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.02, 1.9),
    new THREE.MeshBasicMaterial({ map: warmth(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  made.push(glow.geometry, glow.material as THREE.Material, (glow.material as THREE.MeshBasicMaterial).map!);
  glow.position.copy(by(-0.24, 0, 1.0));
  glow.rotation.y = yaw;
  scene.add(glow);
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.4), new THREE.MeshBasicMaterial({ map: pool(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  made.push(spill.geometry, spill.material as THREE.Material, (spill.material as THREE.MeshBasicMaterial).map!);
  spill.position.copy(onGround(by(1.5, 0))).y += 0.06;
  spill.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ');
  scene.add(spill);
  yield 0.5;
  yield* stage.fade(0, 0.7);
  yield 1;
  beat('hearth', by(-1.2, 0, 0.6));
  let lit = 0;
  const flicker = () => 0.86 + 0.09 * Math.sin(state.time * 8.3) + 0.05 * Math.sin(state.time * 21);
  const burn = () => {
    (glow.material as THREE.MeshBasicMaterial).opacity = lit * flicker();
    (spill.material as THREE.MeshBasicMaterial).opacity = 0.5 * lit * flicker();
  };
  yield* tween(2.6, clock, (k) => {
    lit = smooth(k);
    burn();
  });
  world.leave?.('smoke', true);
  smoked = true;
  light(step.clone().add(new THREE.Vector3(-s * 0.5, 0.9, -c * 0.5)));
  say(lines[4]);
  let more = 3.6;
  yield () => {
    burn();
    return !ui.speaking && (more -= clock.dt) <= 0;
  };
  yield* stage.fade(1, 0.8);
  light(null);
  life.away?.(false);
  frame.removeFromParent();
  glow.removeFromParent();
  spill.removeFromParent();
  for (const m of made) m.dispose();
  const out = onGround(by(1.6, 0));
  stage.place(out, yaw);
  life.placeDog(onGround(by(1.9, 0.9)), yaw);
  state.player.gesture = 'none';
  stage.camera.behindPlayer();
  stage.camera.release(0);
  stage.cinematic(false);
  yield* stage.fade(0, 0.7);
}
