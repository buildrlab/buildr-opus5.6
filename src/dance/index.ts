/** A half-door off its hinges, laid on the grass beside the session, and somebody to dance on it. The core hands over the player and the camera while `active`. */
import * as THREE from 'three';
import { guestDesk, type GuestDesk, type GuestKind } from '../audio/guest';
import type { Input } from '../core/input';
import { grain, timber } from '../game/timber';
import { clamp, damp } from '../core/math';
import type { Rng } from '../core/rng';
import type { Collider, Ctx, GameState, Life, Pastime, Sport, World } from '../core/types';
import type { Play } from '../gaa/play';
import type { Ending } from '../pastime/finish';
import { even } from '../game/form';
import { upTo, worth } from '../game/shells';
import { Hud, NAMES, TUNES } from './hud';
import { Caller, HARDEST, type Grade, type Step } from './steps';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  screen: HTMLElement;
}

const BEST = 'skerrylight:dance';
const LATE = 'skerrylight:late';
/** The door: half its width, half its depth, and how high its top stands off the grass. */
const DOOR = { x: 1.05, z: 0.62, top: 0.13 };
/** Metres from the middle of the ring of players. */
const OUT = 4.1;
/** The one thing that cost her most, and what to do about it. */
function advice({ slips: { loose, wrong, gone, behind } }: Caller): string {
  if (behind > 8 && behind >= gone) return 'You were mostly a little late. Press as the arrow touches the ring, before it is in the middle.';
  if (gone >= wrong && gone * 4 >= loose) return `${gone} ${gone === 1 ? 'step' : 'steps'} went by without you. Even the wrong foot is better than none.`;
  if (wrong * 3 >= loose) return 'You have the beat. Now try the arrows themselves: look at the next one, not the one in the ring.';
  return 'You have the feet. Now listen for the beat, and press as the arrow fills the ring.';
}

const TIPS: Record<GuestKind, string> = {
  reel: 'A <b>reel</b>: four to the bar, and no waiting about.',
  jig: 'A <b>jig</b>: say <b>rashers and sausages</b>, and land on the <b>r</b> and the <b>s</b>.',
  polka: 'A <b>polka</b>: quick and square, straight down into the boards.',
  hornpipe: 'A <b>hornpipe</b>: slower, with a swing in it. Let it carry you.',
};

const read = <T>(key: string, other: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? other;
  } catch {
    return other;
  }
};
const write = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage is off */ }
};

/** Null where the island has no yard for it. */
export function create(ctx: Ctx, deps: Deps): Pastime | null {
  const { cottage } = deps.world.sites;
  if (!cottage) return null;
  const spot = lay(deps, cottage.position, cottage.yaw);
  const sport = new Dancer(ctx, deps, spot.at, spot.yaw);
  return {
    id: 'dance', label: 'the step dancing', sport, position: spot.at, radius: 1.9, rank: 2.5,
    start: { x: spot.at.x + Math.sin(spot.yaw) * 1.6, z: spot.at.z + Math.cos(spot.yaw) * 1.6, yaw: spot.yaw + Math.PI }, hour: 0.785, lit: 5,
  };
}

/** The levellest clear ground on the open side of the ring. */
function lay({ world }: Deps, middle: THREE.Vector3, yaw: number): { at: THREE.Vector3; yaw: number } {
  let best = Infinity;
  const at = new THREE.Vector3();
  let facing = yaw;
  for (const turn of [0.55, -0.55, 0.85, -0.85, 0.3, -0.3, 0]) {
    for (const out of [OUT, OUT + 0.7]) {
      const a = yaw + turn;
      const x = middle.x + Math.sin(a) * out;
      const z = middle.z + Math.cos(a) * out;
      let low = Infinity;
      let high = -Infinity;
      for (const [dx, dz] of [[0, 0], [1, 0.6], [-1, 0.6], [1, -0.6], [-1, -0.6]] as const) {
        const h = world.heightAt(x + dx, z + dz);
        low = Math.min(low, h);
        high = Math.max(high, h);
      }
      let crowd = 0;
      for (const c of world.colliders) if (Math.hypot(c.x - x, c.z - z) < 1.9 && c.y1 > low + 0.2) crowd++;
      const cost = (high - low) * 3 + crowd * 2 + Math.abs(turn) * 0.1;
      if (cost < best) {
        best = cost;
        facing = a;
        at.set(x, high, z);
      }
    }
  }
  return { at, yaw: facing };
}

class Dancer implements Sport {
  readonly object = new THREE.Group();
  readonly colliders: Collider[] = [];
  active = false;

  private hud: Hud;
  private offs: (() => void)[] = [];
  private session = false;
  private phase: 'wait' | 'play' | 'rest' = 'wait';
  private since = 0;
  private kind: GuestKind = 'reel';
  private caller: Caller | null = null;
  private level = 0;
  private late = clamp(read(LATE, 0), -0.08, 0.3);
  private random: Rng;
  private stand = new THREE.Vector3();
  private play_: Play;
  private struck = 9;
  private struckLeft = false;
  private t = 0;
  private look = { x: 0, y: 0 };
  private near = 0;
  private ending: Ending | null = null;
  private drop = 0;
  private pad: boolean[] = [];
  private input: Input | null = null;
  private shouted = 0;
  private light = new THREE.PointLight(0xffb066, 0, 9, 1.6);

  constructor(private ctx: Ctx, private deps: Deps, private at: THREE.Vector3, private yaw: number) {
    this.random = ctx.rng('dance');
    this.stand.copy(at).setY(at.y + DOOR.top);
    this.play_ = { sport: 'football', move: 'dance', t: 9, load: 0, power: 0, ball: at.clone(), hold: new THREE.Vector3() };
    this.build();
    this.hud = new Hud(deps.screen, (step, when) => this.strike(step, when));
    this.offs.push(
      ctx.events.on('session:start', () => (this.session = true)),
      ctx.events.on('session:stop', () => {
        this.session = false;
        this.stop();
      }),
    );
  }

  /** Boards, ledges and two strap hinges, on a pair of battens. */
  private build(): void {
    const { object, at, yaw } = this;
    const wood = timber(0.8);
    const iron = new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.6, metalness: 0.5 });
    const box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      object.add(mesh);
    };
    const plank = (color: number, w: number, h: number, d: number, x: number, y: number, z: number) => {
      const g = grain(new THREE.BoxGeometry(w, h, d));
      const c = new THREE.Color(color);
      const a = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      const mesh = new THREE.Mesh(g, wood);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      object.add(mesh);
    };
    const n = 7;
    const w = (DOOR.x * 2) / n;
    // The middle boards have lost their paint to other people's feet.
    for (let i = 0; i < n; i++) plank(i > 1 && i < 5 ? 0xa5774f : 0x8c3a2c, w - 0.012, 0.035, DOOR.z * 2, -DOOR.x + w * (i + 0.5), DOOR.top - 0.0175 - (i % 2) * 0.002, 0);
    for (const s of [-1, 1]) plank(0x5a4330, DOOR.x * 2 - 0.1, 0.6, 0.11, 0, DOOR.top - 0.335, s * (DOOR.z - 0.16));
    for (const s of [-1, 1]) box(iron, 0.62, 0.008, 0.05, -DOOR.x + 0.33, DOOR.top + 0.003, s * (DOOR.z - 0.16));
    // A lantern on a crook either side at the front, so that the feet can be seen.
    const glass = new THREE.MeshBasicMaterial({ color: 0xffc879 });
    for (const s of [-1, 1]) {
      const x = s * (DOOR.x + 0.35);
      box(iron, 0.022, 0.95, 0.022, x, 0.4, 0.75);
      box(iron, 0.16, 0.02, 0.02, x - s * 0.07, 0.87, 0.75);
      box(iron, 0.1, 0.02, 0.1, x - s * 0.14, 0.8, 0.75);
      box(glass, 0.075, 0.11, 0.075, x - s * 0.14, 0.73, 0.75);
      box(iron, 0.1, 0.02, 0.1, x - s * 0.14, 0.665, 0.75);
    }
    this.light.position.set(0.25, 1.15, 1.5);
    object.add(this.light);
    object.position.copy(at);
    object.rotation.y = yaw;
  }

  private get desk(): GuestDesk | undefined {
    return guestDesk(this.ctx.events);
  }

  prompt(): string | null {
    return this.session && this.deps.state.player.gesture === 'none' ? 'Dance on the half-door' : null;
  }

  use(): void {
    this.begin();
  }

  begin(): void {
    if (this.active) return;
    const { life, world, state } = this.deps;
    const { player } = state;
    this.active = true;
    this.t = this.near = 0;
    this.look.x = this.look.y = 0;
    this.struck = 9;
    player.position.copy(this.stand);
    player.velocity.set(0, 0, 0);
    player.yaw = this.yaw;
    player.gesture = 'none';
    player.play = this.play_;
    const side = this.yaw + 1.15;
    const beside = new THREE.Vector3(this.at.x + Math.sin(side) * 1.9, 0, this.at.z + Math.cos(side) * 1.9);
    beside.y = world.heightAt(beside.x, beside.z);
    life.command({ do: 'sit', at: beside, yaw: this.yaw - 1.2 });
    this.hud.show(true);
    this.ending = null;
    this.hud.word(null);
    this.hud.title('The half-door');
    this.enter('wait');
  }

  private enter(phase: typeof this.phase): void {
    this.phase = phase;
    this.since = 0;
  }

  private start(kind: GuestKind): void {
    this.kind = kind;
    const set = this.desk?.play(kind);
    // Asked again in a moment, if they are still putting down their glasses.
    if (!set) return this.enter('wait');
    this.caller = new Caller(set, even.on ? 0 : this.level, this.random, this.late);
    this.shouted = 0;
    this.hud.word(null);
    this.hud.tip(this.level ? TIPS[kind] : this.simply);
    this.enter('play');
  }

  private strike(asked: Step | 0, when: number): void {
    if (!this.active) return;
    const { desk, caller } = this;
    const units = this.phase === 'play' && desk ? desk.clock(when) : null;
    let grade: Grade = 'near';
    let step: Step = asked || (this.struckLeft ? 2 : 1);
    if (units !== null && caller) {
      const r = caller.hit(units, asked);
      if (r.grade !== 'miss' && r.call) step = r.call.step;
      grade = r.grade;
      this.hud.run(caller.run);
      if (caller.run && caller.run % 24 === 0 && caller.run !== this.shouted) {
        this.shouted = caller.run;
        desk?.whoop(clamp(0.5 + caller.run / 120));
      }
      this.hud.hitting(grade);
    }
    // We face her, so the foot on the left of the screen is her right one.
    this.play_.load = step === 1 ? 2 : step === 2 ? 1 : step;
    this.struck = 0;
    this.struckLeft = step === 1;
    this.ctx.events.emit('dance:tap', { position: this.stand, step, true: grade !== 'miss' });
  }

  private buttons(input: Input): void {
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    const now = pad?.buttons.map((b) => b.pressed) ?? [];
    const pressed = (...which: number[]) => which.some((i) => now[i] && !this.pad[i]);
    const when = performance.now();
    if (pressed(14, 2)) this.strike(1, when);
    if (pressed(15, 0)) this.strike(2, when);
    if (pressed(12, 3)) this.strike(3, when);
    if (pressed(13, 7)) this.strike(4, when);
    const leave = pressed(1);
    const turn = pressed(5) ? 1 : pressed(4) ? 3 : 0;
    this.pad = now;
    if (leave) return this.stop();
    // Well into a tune, a stray thumb shouldn't start it all over again.
    const busy = this.phase === 'play' && this.since > 8;
    this.hud.busy(busy);
    if (turn && !busy) return this.change(TUNES[(TUNES.indexOf(this.kind) + turn) % TUNES.length]!);
    const chosen = this.hud.chosen(input);
    if (chosen === 'leave') return this.stop();
    if (chosen) return this.change(chosen === 'next' ? this.following : this.kind);
    const ask = this.hud.ask();
    if (ask && (ask === 'leave' || !busy)) return ask === 'leave' ? this.stop() : this.change(ask);
    this.hud.buttons(this.kind, input.device);
  }

  private get following(): GuestKind {
    return TUNES[(TUNES.indexOf(this.kind) + 1) % TUNES.length]!;
  }

  private change(kind: GuestKind): void {
    this.hud.over(null);
    this.ending = null;
    if (this.caller) this.late = this.caller.late;
    if (kind !== this.kind) this.level = Math.max(0, this.level - 1);
    this.start(kind);
  }

  play(dt: number, input: Input): void {
    this.since += dt;
    this.t += dt;
    this.struck += dt;
    this.look.x = clamp(this.look.x + input.look.x * 0.5, -0.8, 0.8);
    this.look.y = clamp(this.look.y + input.look.y * 0.5, -0.25, 0.4);
    this.input = input;
    if (input.captureMouse) {
      input.captureMouse = false;
      input.releaseMouse();
    }
    this.buttons(input);
    input.clear();
    if (!this.active) return;
    const { player } = this.deps.state;
    const { desk, caller, play_ } = this;
    player.position.copy(this.stand);
    player.velocity.set(0, 0, 0);
    player.yaw = this.yaw;
    player.play = play_;
    play_.t = this.struck;
    if (this.struck > 0.4) play_.load = 0;
    desk?.seat(this.stand);
    if (this.phase === 'wait') {
      this.hud.tip(this.since < 9 ? "They're tuning up." : input.device === 'touch' ? "No sound yet. Tap the screen once, and check that the phone isn't on silent." : "No sound yet. Press any key once, and check that this page isn't muted.");
      play_.power = 0;
      if (this.since > 1.4 && this.session && desk?.ready()) this.start(this.kind);
    } else if (this.phase === 'play' && desk && caller) this.follow(desk, caller);
    else if (this.phase === 'rest') {
      play_.move = 'cheer';
      play_.t = Math.min(this.since, 2.4);
      // Let them clap first.
      if (this.ending && this.since > 1.6) {
        this.hud.word(null);
        this.hud.over(this.ending);
        this.ending = null;
      }
    }
    this.near = damp(this.near, this.phase === 'play' && (caller?.drive ?? 0) > 0.7 ? 1 : 0, 0.5, dt);
    this.hud.update(dt);
  }

  /** For the first steps, when one finger will do. */
  private get simply(): string {
    const device = this.input?.device;
    const press = device === 'touch' ? 'Tap the strip with the ring' : device === 'gamepad' ? 'Press any button' : 'Press <kbd>Space</kbd>';
    return `${press} as each step reaches the ring. Its own arrow is worth more.`;
  }

  private follow(desk: GuestDesk, caller: Caller): void {
    const { set } = caller;
    const units = desk.clock();
    if (units === null || units > set.to + set.width * 0.6) return this.finish(desk, caller);
    this.play_.move = 'dance';
    const level = caller.level;
    if (caller.update(units)) {
      this.hud.hitting('miss');
      this.hud.run(caller.run);
    }
    this.level = caller.level;
    desk.drive = caller.drive;
    const half = set.width / 2;
    const beat = (((units - set.from - caller.late / set.second) / half) % 1 + 1) % 1;
    // Still until the tune is up and running.
    this.play_.power = units < set.from ? 0 : beat;
    this.hud.lane(caller.calls, units - caller.late / set.second, set.second, units < set.from ? 0 : (1 - beat) ** 3);
    const bar = (units - set.from) / set.width;
    // Once she has the way of it, there are only her feet to look at.
    if (level === 0 && caller.behind > 0.14) this.hud.tip('A little sooner. Press as it <b>touches</b> the ring.');
    else if ((level > 0 && bar > 9) || (level === 0 && caller.most >= 8)) this.hud.tip('');
    else if (bar > 5) this.hud.tip(level ? 'Press each arrow as it reaches the ring.' : this.simply);
  }

  private finish(desk: GuestDesk, caller: Caller): void {
    const share = caller.score;
    const quick = caller.level >= HARDEST;
    const best = read<Record<string, number>>(BEST, {});
    const now = Math.round(share * 100);
    const score = upTo('dance', now, quick);
    const record = now > (best[this.kind] ?? 0);
    if (record) write(BEST, { ...best, [this.kind]: now });
    this.late = caller.late;
    write(LATE, Number(this.late.toFixed(3)));
    this.caller = null;
    this.hud.lane([], 0, 1, 0);
    this.hud.run(0);
    this.hud.tip('');
    this.hud.word(share > 0.9 ? 'They’re standing on the benches.' : share > 0.72 ? 'Mind the hinges!' : share > 0.45 ? 'You’ll be sore tomorrow.' : 'The door has seen worse.');
    const before = best[this.kind];
    this.ending = {
      title: `The ${NAMES[this.kind].toLowerCase()}`, result: `${now}% in time`, shells: worth('dance', score),
      best: before === undefined ? undefined : record ? 'Your best yet' : `Your best is ${before}%`,
      hint: share > 0.9 ? (quick ? `${caller.most} steps in a row, and those were the quickest they have.` : 'They saw that. The next one will have quicker steps in it, for the third shell.') : advice(caller), again: 'Dance again', next: NAMES[this.following],
    };
    desk.applaud(clamp(0.35 + share * 0.7));
    if (share > 0.7) desk.whoop(share);
    this.ctx.events.emit('dance:done', { position: this.stand, share, best: record });
    this.ctx.events.emit('sport:result', { id: 'dance', score, note: `${caller.most} steps in a row` });
    this.enter('rest');
  }

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const tall = innerHeight > innerWidth;
    // Out in front, with the band over her shoulder, and creeping in when it is going well.
    const a = this.yaw + 0.42 * Math.sin(this.t * 0.11 + 0.6) + this.look.x;
    const r = (tall ? 4.9 : 3.75) - this.near * 0.3;
    const { stand } = this;
    position.set(stand.x + Math.sin(a) * r, 0, stand.z + Math.cos(a) * r);
    position.y = Math.max(stand.y, this.deps.world.heightAt(position.x, position.z) + 0.1) + 0.85 - this.look.y * 1.5;
    // Upright, her feet are kept above the steps and the buttons. At the end she stands over the card, or beside it where there is the width.
    this.drop = damp(this.drop, this.phase === 'rest' ? 1 : 0, 2, dt);
    const aside = tall ? 0 : 0.95 * Math.min(1.9, innerWidth / innerHeight) * this.drop;
    target.set(stand.x + Math.cos(a) * aside, stand.y + (tall ? -0.06 : 0.55 + this.drop * 0.2), stand.z - Math.sin(a) * aside);
    return tall ? 56 : 48;
  }

  update(dt: number): void {
    const { light } = this;
    // Lit for the evening, while the band is out.
    const flicker = 0.93 + 0.07 * Math.sin(this.ctx.uniforms.uTime.value * 9.1) * Math.sin(this.ctx.uniforms.uTime.value * 5.3);
    light.intensity = damp(light.intensity, this.session ? (this.active ? 7 : 3.5) : 0, 2, dt) * (this.session ? flicker ** 0.2 : 1);
    light.visible = light.intensity > 0.02;
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    const { state, world, life } = this.deps;
    const { player } = state;
    if (this.caller) this.late = this.caller.late;
    this.caller = null;
    this.desk?.stop();
    player.play = null;
    player.position.set(this.at.x + Math.sin(this.yaw) * 1.3, 0, this.at.z + Math.cos(this.yaw) * 1.3);
    player.position.y = world.heightAt(player.position.x, player.position.z);
    life.command({ do: 'follow' });
    if (this.input) this.input.captureMouse = !state.cinematic;
    this.hud.show(false);
  }

  dispose(): void {
    this.stop();
    this.offs.forEach((f) => f());
    this.hud.dispose();
  }
}
