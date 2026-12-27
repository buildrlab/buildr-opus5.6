/**
 * The one moment in each chase that is staged. Half way to Ingrid's a guard sits down for a smoke on the very wall she
 * is behind, and she has to keep Bosun quiet until he goes. Near the end of the way to the strand they all see her at
 * once, whatever she did, and it is a race for the boat. The chase goes on counting as running in both of them.
 */
import * as THREE from 'three';
import type { Input } from '../core/input';
import { clamp, damp, dampAngle, smoothstep } from '../core/math';
import type { Scene } from '../core/script';
import type { Ctx, GameState, Life } from '../core/types';
import type { Stage } from '../nollaig/midnight';
import type { Ui } from '../ui/ui';
import type { Hud } from './hud';
import type { Guard, Hunt } from './hunt';
import type { FieldWall } from './wall';

export interface Night {
  ctx: Ctx;
  life: Life;
  state: GameState;
  input: Input;
  hunt: Hunt;
  hud: Hud;
  /** Runs with every step while a scene has the picture. */
  act: ((dt: number) => void) | null;
}

/** Seconds she has to hush him in, each time: plenty at first. */
const STIRS = [5, 4, 3.6];
/** After a match, a pull on it, and then a few more. */
const said = (text: string, who = 'A guard') => ({ text, who, hold: Math.max(1.9, 1.3 + text.length * 0.05) });

const v = new THREE.Vector3();

export function* sitDown(night: Night, wall: FieldWall, stage: Stage, ui: Ui, clock: { dt: number }): Scene {
  const { ctx, life, state, input, hunt, hud } = night;
  const upright = () => innerWidth < innerHeight;
  const tell = (of: Parameters<typeof ctx.events.emit<'chase:turn'>>[1]['of'], position = v.set(him.x, him.y + 1.4, him.z)) =>
    ctx.events.emit('chase:turn', { of, position: position.clone() });
  // The nearest of them that is not needed elsewhere.
  const him: Guard = hunt.guards.reduce((a, g) =>
    Math.hypot(g.x - wall.at.x, g.z - wall.at.z) < Math.hypot(a.x - wall.at.x, a.z - wall.at.z) ? g : a,
  );
  const rest = { sat: 0, smoke: 0, draw: 0, match: 0, breathing: false };
  let t = 0;
  /** What he is at, and since when. */
  let doing: 'walk' | 'sit' | 'smoke' | 'look' | 'go' = 'walk';
  let since = 0;
  const now = (d: typeof doing) => ((doing = d), (since = 0));
  /** Which way he goes along the wall. */
  const from = -2.6;
  const seat = 0.3;
  let side = from;
  let out = 0.95;
  let sweep = 0;
  let puff = 0;
  let struck = false;
  const act = (dt: number) => {
    t += dt;
    since += dt;
    hunt.idle(dt);
    let yaw = wall.yaw;
    let pace = 0;
    let torch = wall.yaw + 0.35 + Math.sin(t * 0.7) * 0.09;
    let tilt = -0.17;
    if (doing === 'walk') {
      const on = Math.min(seat - side, 1.65 * dt);
      side += on;
      if (on > 0.001) {
        pace = 1.65;
        yaw = wall.yaw + Math.PI / 2;
        torch = yaw + Math.sin(t * 2) * 0.25;
      } else now('sit');
      yaw = wall.yaw + (Math.PI / 2) * smoothstep(0, 0.6, seat - side);
    } else if (doing === 'sit') {
      rest.sat = smoothstep(0.25, 1, since);
      out = 0.95 - 0.79 * smoothstep(0.1, 0.95, since);
      rest.smoke = smoothstep(0.7, 1.2, since);
      if (since > 1.35 && !struck) {
        struck = true;
        tell('match');
      }
      rest.match = smoothstep(1.35, 1.45, since) * (1 - smoothstep(2.9, 3.1, since));
      rest.draw = smoothstep(1.7, 2, since) * (1 - smoothstep(2.7, 3.2, since));
      if (since > 3.2) now('smoke');
    } else if (doing === 'smoke') {
      // Down on his knee, up for a pull, and out again slowly.
      const k = since % 5.2;
      rest.match = 0;
      if (k > 2.7 && Math.floor(since / 5.2) >= puff) {
        puff++;
        tell('draw');
      }
      rest.smoke = 1 - smoothstep(0, 0.6, k) + smoothstep(2.4, 3, k);
      rest.draw = smoothstep(3, 3.3, k) * (1 - smoothstep(4.2, 4.6, k));
      rest.breathing = k > 0.4 && k < 1.6;
    } else if (doing === 'look') {
      // Up on his feet and round with the light: over the top of them.
      rest.sat = 1 - smoothstep(0, 0.6, since) + smoothstep(2.9, 3.6, since);
      out = 0.16 + 0.6 * (1 - rest.sat);
      rest.smoke = damp(rest.smoke, 0, 6, dt);
      rest.draw = 0;
      const round = smoothstep(0.35, 1, since) * (1 - smoothstep(2.5, 3.2, since));
      yaw = wall.yaw + Math.PI * 0.86 * round;
      torch = yaw + Math.sin((since - 1) * 2.4) * 0.5 * round + 0.35 * (1 - round);
      tilt = -0.17 + 0.2 * round;
      sweep = round;
      if (since > 3.6) {
        since = 0.6;
        puff = 0;
        doing = 'smoke';
      }
    } else {
      rest.sat = 1 - smoothstep(0, 0.6, since);
      rest.smoke = damp(rest.smoke, 0, 6, dt);
      rest.draw = 0;
      out = 0.16 + 0.75 * (1 - rest.sat);
      if (since > 1) {
        pace = 1.6;
        yaw = wall.yaw - 0.35;
        out += (since - 1) * 1.5;
        torch = yaw + Math.sin(t * 2) * 0.25;
      }
    }
    wall.by(out, side, 0, v);
    him.x = v.x;
    him.z = v.z;
    const under = out > 0.7 ? hunt.height(v.x, v.z) : wall.at.y;
    him.y = damp(him.y, under, 10, dt);
    him.speed = pace;
    him.yaw = yaw;
    him.torch += Math.atan2(Math.sin(torch - him.torch), Math.cos(torch - him.torch)) * Math.min(1, dt * 7);
    him.tilt = damp(him.tilt, tilt, 6, dt);
    state.player.crouch = 1;
  };

  let tapped = false;
  const tap = () => (tapped = true);
  const pressed = () => {
    const any = tapped || input.take('use') || input.take('jump') || input.take('confirm');
    tapped = false;
    return any;
  };
  stage.cinematic(true);
  try {
    yield* stage.fade(1, 0.3);
    /* Everybody in their places. */
    const her = wall.by(-0.66, 0.1);
    her.y = hunt.height(her.x, her.z);
    // Along the wall, with Bosun in front of her.
    const yaw = wall.yaw - Math.PI / 2;
    const dog = wall.by(-0.62, 1.08);
    dog.y = hunt.height(dog.x, dog.z);
    stage.place(her, yaw);
    life.placeDog(dog, yaw + Math.PI);
    const still = () => life.command({ do: 'sit', at: dog, yaw: yaw + Math.PI });
    still();
    him.rest = rest;
    him.mind = 'beat';
    him.sure = 0;
    him.sees = false;
    him.y = wall.at.y;
    him.torch = wall.yaw + Math.PI / 2;
    // Nobody else about, or there would be two things to watch.
    for (const g of hunt.guards) if (g !== him) hunt.away30(g, wall.at);
    night.act = act;
    window.addEventListener('pointerdown', tap);

    /* From out in front: his boots, the match, and his face in the light of it. */
    stage.camera.play((s, position, target) => {
      wall.by(2.75 - s * 0.09, -0.75, 1.3, position);
      position.y = Math.max(position.y, hunt.height(position.x, position.z) + 0.8);
      wall.by(0, seat - 0.12, 1.3, target);
      return upright() ? 54 : 45;
    });
    tell('comes');
    yield* stage.fade(0, 0.3);
    yield () => doing === 'sit';
    tell('sits');
    ui.say([said('Five minutes, Martin.')]);
    yield () => doing === 'sit' && since > 2.5;

    /* From her side of it, and there it stays: the two of them below, and his back above. */
    let shake = 0;
    stage.camera.play((s, position, target) => {
      const near = upright() ? 3.5 : 3.1;
      wall.by(-near + Math.min(s, 20) * 0.02, -0.55, 1.0, position);
      position.y = Math.max(position.y, hunt.height(position.x, position.z) + 0.6);
      wall.by(-0.35, 0.5, 1.12 + 0.008 * Math.sin(s * 40) * shake, target);
      return upright() ? 54 : 46;
    });
    hud.turn(true);
    hud.say('He has not seen you. Keep still, and keep Bosun quiet.');
    yield 2.4;

    let missed = 0;
    for (const [i, most] of STIRS.entries()) {
      /* He has smelt the tobacco, or a mouse. */
      tell('stir', dog.clone());
      ctx.events.emit('dog:bark', { position: dog.clone(), kind: 'whine' });
      life.command({ do: 'sit', at: dog, yaw: wall.yaw - 0.5 });
      input.clear();
      tapped = false;
      let left = most;
      shake = 1;
      hud.say(i ? 'Bosun again. Hush him!' : 'Bosun is going to bark. Hush him!');
      let good = false;
      yield () => {
        left -= clock.dt;
        hud.hush(v.copy(dog).setY(dog.y + 0.95), ctx.camera, left / most, input.device);
        return (good = pressed()) || left <= 0;
      };
      hud.hush(null, ctx.camera, 0, input.device);
      shake = 0;
      if (good) {
        tell('hush', dog.clone());
        still();
        life.command({ do: 'pet' });
        stage.gesture('pet', 1.5);
        hud.say(i < 2 ? 'Good. Not a sound.' : 'Good dog.');
        yield 1.7;
        still();
        yield i < 2 ? 1.1 : 0.3;
      } else {
        /* One bark. He has a look, and sees a field. */
        ctx.events.emit('dog:bark', { position: dog.clone(), kind: 'alert' });
        tell('missed');
        now('look');
        still();
        hud.say('Too late, but he is looking over your head. Stay down.');
        ui.say(missed++ ? (missed > 2 ? [said('Is that the same sheep?'), said('She should be in her bed.')] : [said('There it is again.'), said('That sheep has a cough.')]) : [said("Who's there?"), said('A sheep.')]);
        yield () => doing === 'smoke';
        tell('settles');
        yield 0.8;
      }
    }

    /* And off with him. */
    hud.say('');
    now('go');
    tell('goes');
    ui.say([said('Good night to you.')]);
    yield 2.6;
    hud.say('He said it to the gatepost. Go now, the way the arrow points.');
    yield 1.2;
  } finally {
    window.removeEventListener('pointerdown', tap);
    night.act = null;
    him.rest = null;
    hunt.off(him);
    hud.hush(null, ctx.camera, 0, input.device);
    hud.turn(false);
    life.command({ do: 'follow' });
    stage.camera.release(0.9);
    stage.cinematic(false);
  }
}

/** By the boat, down in the shadow, and all four of them go by after a dog. */
export function* ledOff(night: Night, dog: THREE.Vector3, stage: Stage, ui: Ui): Scene {
  const { state, hunt } = night;
  const p = state.player;
  stage.cinematic(true);
  try {
    ui.say([]);
    /** Which way the four of them are, and a bit ahead of them. */
    const where = () => {
      let x = 0;
      let z = 0;
      for (const g of hunt.guards) {
        const d = Math.max(1, Math.hypot(dog.x - g.x, dog.z - g.z));
        const on = Math.min(6, d) / d;
        x += g.x + (dog.x - g.x) * on - p.position.x;
        z += g.z + (dog.z - g.z) * on - p.position.z;
      }
      return Math.atan2(x, z);
    };
    // Where they will be in a second or two is what she turns to.
    const mid = Math.atan2(dog.x - p.position.x, dog.z - p.position.z);
    let round = dampAngle(where(), mid, 1, 0.5);
    stage.place(p.position.clone(), round);
    let down = 0;
    night.act = (dt) => {
      hunt.idle(dt);
      round = dampAngle(round, where(), 1.6, dt);
      p.crouch = down = Math.min(1, down + dt * 2.2);
    };
    const { x, y, z } = p.position;
    // Over her shoulder, along the strand to where he is telling them all about it.
    stage.camera.play((t, position, target) => {
      const s = Math.sin(round);
      const c = Math.cos(round);
      const up = innerWidth < innerHeight;
      const back = (up ? 3.3 : 2.7) - Math.min(t, 5) * 0.06;
      position.set(x - s * back - c * 0.8, 0, z - c * back + s * 0.8);
      position.y = Math.max(y + 1.4, hunt.height(position.x, position.z) + 0.6);
      target.set(x + s * 9 + c * 0.5, y + 1.15, z + c * 9 - s * 0.5);
      return up ? 54 : 42;
    }, 0.5);
    yield 4.2;
  } finally {
    night.act = null;
    p.crouch = 0;
    stage.camera.release(0.8);
    stage.cinematic(false);
  }
}

/** The torches turn, all of them, and then they are behind her. */
export function* seen(night: Night, stage: Stage, ui: Ui): Scene {
  const { ctx, state, hunt, hud } = night;
  const p = state.player;
  const her = { x: p.position.x, y: p.position.y, z: p.position.z, vx: 0, vz: 0, crouch: 0, riding: false };
  p.crouch = 0;
  stage.cinematic(true);
  try {
    /* Whichever of them can best be seen, and from whichever side. */
    let least = Infinity;
    let [star, from, behind] = [0, 1, 17];
    for (const far of [17, 21, 13, 26]) {
      hunt.chaseHer(her, far);
      for (const [i, g] of hunt.guards.entries())
        for (const side of [1, -1]) {
          const [s, c] = [Math.sin(g.torch), Math.cos(g.torch)];
          const bad =
            hunt.crowded(g.x + s * 2.9 - c * 1.5 * side, g.z + c * 2.9 + s * 1.5 * side) +
            hunt.crowded(g.x + s, g.z + c) +
            i * 0.5 +
            (side < 0 ? 0.4 : 0);
          if (bad < least) [least, star, from, behind] = [bad, i, side, far];
        }
      if (least < 2) break;
    }
    hunt.chaseHer(her, behind);
    const on = hunt.at(Math.min(hunt.length, hunt.along + 8));
    const ahead = Math.atan2(on.x - her.x, on.z - her.z);
    stage.place(p.position.clone(), ahead);
    const first = hunt.guards[star];
    const look = hunt.guards.map((g, i) => g.torch + [1.5, -1.9, 2.2, -1.4][i]);
    const homes = hunt.guards.map((g) => g.torch);
    let t = 0;
    hunt.guards.forEach((g, i) => (g.torch = look[i]));
    night.act = (dt) => {
      t += dt;
      hunt.guards.forEach((g, i) => {
        // One of them has her, and then all of them have.
        const k = smoothstep(0, 0.35, t - 0.35 - ((i - star + 4) % 4) * 0.22);
        g.torch = look[i] + (homes[i] - look[i]) * k;
        g.tilt = -0.08 + 0.05 * k;
        g.speed = damp(g.speed, t > 1.9 ? 5 : 0, 5, dt);
        if (t > 1.9) {
          g.x += Math.sin(homes[i]) * g.speed * dt;
          g.z += Math.cos(homes[i]) * g.speed * dt;
          g.y = hunt.height(g.x, g.z);
        }
        g.yaw = homes[i];
        if (i === star && t > 0.8) g.shouted = t - 0.8;
      });
    };
    // Low down in front of the first of them, looking up into his light with the rest coming round behind him.
    const s = Math.sin(homes[star]);
    const c = Math.cos(homes[star]);
    const { x, z } = first;
    stage.camera.play((at, position, target) => {
      const back = clamp((at - 1.9) * 2, 0, 3);
      position.set(x + s * (2.9 + back) - c * 1.5 * from, 0, z + c * (2.9 + back) + s * 1.5 * from);
      position.y = Math.max(first.y + 0.95, hunt.height(position.x, position.z) + 0.55);
      target.set(first.x - c * 0.1, first.y + 1.42, first.z + s * 0.1);
      return innerWidth < innerHeight ? 52 : 40;
    });
    ctx.events.emit('chase:turn', { of: 'seen', position: new THREE.Vector3(first.x, first.y + 1.6, first.z) });
    yield 0.9;
    ctx.events.emit('chase:shout', { position: new THREE.Vector3(first.x, first.y + 1.6, first.z) });
    ui.say([said('There she is! Down there!')]);
    yield 2;
    // Whatever ground they made in the picture, they start the race from their marks.
    hunt.chaseHer(her, 11);
    stage.camera.release(0);
    stage.camera.behindPlayer();
    hud.say('Run!');
    ctx.events.emit('chase:turn', { of: 'run', position: p.position.clone() });
    yield 0.05;
  } finally {
    night.act = null;
    stage.cinematic(false);
  }
}
