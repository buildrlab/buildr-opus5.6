/** A stool in the session outside the pub, and somebody else's bodhrán. The core hands over the player and the camera while `active`. */
import { Kind, Still } from '../pastime/kind';
import * as THREE from 'three';
import { guestDesk, type GuestDesk, type GuestKind, type Stick } from '../audio/guest';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { clamp, damp } from '../core/math';
import type { Collider, Ctx, GameState, Life, Sport, World } from '../core/types';
import { even } from '../game/form';
import { upTo } from '../game/shells';
import { Finish, reward, type Ending } from '../pastime/finish';
import { Ear, type Grade } from './ear';
import { Hud } from './hud';
import { KINDS, LESSONS, MORE, word } from './words';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  colliders: ColliderIndex;
  screen: HTMLElement;
}

/** How far out from the barrel she sits, in the side of the ring that is left open. */
const OUT = 1.75;
const STOOL = 0.45;
const BEST = 'skerrylight:bodhran';
const LATE = 'skerrylight:late';
const LEARNT = 'skerrylight:bodhran:level';
/** Seconds of clapping before the card comes up. */
const CLAP = 2.6;
/** The next tune to try, after each. */
const after = (kind: GuestKind): GuestKind => KINDS[(KINDS.indexOf(kind) + 1) % KINDS.length]!;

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

export function create(ctx: Ctx, deps: Deps): Sport {
  return new Drummer(ctx, deps);
}

class Drummer implements Sport {
  readonly colliders: Collider[] = [];
  active = false;

  private hud: Hud;
  private finish: Finish;
  private ending: Ending | null = null;
  private offs: (() => void)[] = [];
  /** The band is out, whoever is drumming. */
  private session = false;
  private phase: 'wait' | 'play' | 'rest' = 'wait';
  private since = 0;
  private kind: GuestKind = 'jig';
  private ear: Ear | null = null;
  private level = 0;
  private still = new Still();
  private owed = new Kind('skerrylight:bodhran');
  private stray = 0;
  private quiet = false;
  private late = clamp(read(LATE, 0), -0.08, 0.3);
  private sets = 0;
  private shouted = 0;
  private players = 0;
  private stand = new THREE.Vector3();
  private middle = new THREE.Vector3();
  private yaw = 0;
  private strokes = 0;
  private look = { x: 0, y: 0 };
  private t = 0;
  private pad: boolean[] = [];
  private toldLate = 0;
  private input: Input | null = null;

  constructor(private ctx: Ctx, private deps: Deps) {
    this.hud = new Hud(deps.screen, (stick, when) => this.strike(stick, when));
    this.finish = new Finish(this.hud.root);
    this.offs.push(
      ctx.events.on('session:start', () => (this.session = true)),
      ctx.events.on('session:stop', () => {
        this.session = false;
        this.stop();
      }),
      ctx.events.on('music:beat', (e) => this.active && this.phase === 'play' && this.hud.band(e.playing ?? [])),
    );
  }

  private get desk(): GuestDesk | undefined {
    return guestDesk(this.ctx.events);
  }

  prompt(): string | null {
    return this.session && this.deps.state.player.gesture === 'none' ? 'Take the bodhrán' : null;
  }

  use(): void {
    this.begin();
  }

  begin(): void {
    const { cottage } = this.deps.world.sites;
    if (this.active || !cottage) return;
    const { world, life, state } = this.deps;
    const { player } = state;
    this.active = true;
    this.t = this.sets = 0;
    this.look.x = this.look.y = 0;
    this.yaw = cottage.yaw + Math.PI;
    this.middle.copy(cottage.position);
    const sin = Math.sin(cottage.yaw);
    const cos = Math.cos(cottage.yaw);
    this.stand.set(this.middle.x + sin * OUT, 0, this.middle.z + cos * OUT);
    this.stand.y = world.heightAt(this.stand.x, this.stand.z);
    player.position.copy(this.stand);
    player.velocity.set(0, 0, 0);
    player.yaw = this.yaw;
    player.gesture = 'sit';
    player.drum = { seat: this.stand.clone().setY(this.stand.y + STOOL), strokes: 0, stick: 1, force: 0, joy: 0.3 };
    this.strokes = 0;
    const beside = new THREE.Vector3(this.stand.x + sin * 0.7 + cos * 1.1, 0, this.stand.z + cos * 0.7 - sin * 1.1);
    beside.y = world.heightAt(beside.x, beside.z);
    life.command({ do: 'sit', at: beside, yaw: this.yaw });
    this.hud.show(true);
    this.show(null);
    // What she had learned the last time, less a step to warm up. In a string of games everybody starts from the beat.
    this.level = even.on ? 0 : Math.max(0, read(LEARNT, 0) - 1);
    this.hud.word(null);
    this.hud.band([]);
    this.enter('wait');
  }

  private enter(phase: typeof this.phase): void {
    this.phase = phase;
    this.since = 0;
  }

  private show(ending: Ending | null): void {
    this.finish.show(ending);
    this.hud.root.classList.toggle('over', !!ending);
  }

  private start(kind: GuestKind): boolean {
    const set = this.desk?.play(kind);
    if (!set) return false;
    this.kind = kind;
    this.ending = null;
    this.show(null);
    this.hud.share(0);
    this.ear = new Ear(set, this.level, this.late, this.owed.help);
    this.stray = 0;
    this.quiet = false;
    this.level = this.ear.level;
    this.players = 1;
    this.shouted = 0;
    this.desk!.drive = this.ear.drive;
    this.hud.pattern(set);
    this.hud.word(null);
    this.hud.band([]);
    // What to do, for somebody who has never had a drum in her hand, and otherwise how this kind of tune goes.
    this.hud.tip(Object.keys(read(BEST, {})).length ? LESSONS[kind].tip : `${this.press} each time the <b>↓</b> lights up. That is the whole job.`);
    this.toldLate = 0;
    this.enter('play');
    return true;
  }

  /** The very moment a key goes down: the sound first, and then what we thought of it. */
  private strike(asked: Stick | 0, when: number): void {
    if (!this.active || this.finish.open) return;
    const { desk, ear } = this;
    const units = this.phase === 'play' && desk ? desk.clock(when) : null;
    // One button does for the whole tune: her wrist knows which way it is going.
    const stick = asked || (units !== null && ear ? ear.wants(units) : 1);
    const grade = units === null || !ear ? 'near' : ear.hit(units, stick);
    // Every other stroke of a real hand is a little lighter, and so is one that found no beat.
    const force = (stick === 1 ? 0.95 : 0.72) * (grade === 'stray' ? 0.75 : 1) * (0.92 + 0.08 * Math.sin(this.strokes * 2.4));
    desk?.hit(stick, force);
    const drum = this.deps.state.player.drum;
    if (drum) Object.assign(drum, { strokes: ++this.strokes, stick, force });
    if (grade === 'stray') this.stray++;
    this.hud.hit(stick, grade);
    if (units !== null && ear) this.hud.call(this.verdict(grade, ear, stick, units), grade === 'true');
    if (ear && ear.run > 0 && ear.run % 48 === 0 && ear.run !== this.shouted) {
      this.shouted = ear.run;
      desk?.whoop(0.8);
    }
  }

  /** Every stroke gets a word, and one that went wrong gets the reason. */
  private verdict(grade: Grade, ear: Ear, stick: Stick, units: number): string {
    if (units < ear.set.from - 1) return 'Nearly';
    if (grade === 'true') return ear.run > 0 && ear.run % 16 === 0 ? `${ear.run} in a row` : 'On it';
    if (grade === 'other') return stick === 1 ? 'That one is up' : 'That one is down';
    if (grade === 'stray') return 'No beat there';
    return ear.off < -0.02 ? 'A shade early' : ear.off > 0.02 ? 'A shade late' : 'Good';
  }

  private buttons(input: Input): void {
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    const now = pad?.buttons.map((b) => b.pressed) ?? [];
    const pressed = (...which: number[]) => which.some((i) => now[i] && !this.pad[i]);
    if (pressed(0, 2)) this.strike(0, performance.now());
    if (pressed(4, 6, 13)) this.strike(1, performance.now());
    if (pressed(5, 7, 12)) this.strike(2, performance.now());
    const leave = pressed(1) && !this.finish.open;
    const turn = pressed(15) ? 1 : pressed(14) ? 3 : 0;
    this.pad = now;
    if (leave) return this.stop();
    // Well into a tune there is no other to be had until it is over, so a stray tap cannot start it all again.
    const busy = this.phase === 'play' && this.since > 8;
    this.hud.busy(busy);
    if (turn && !busy) return this.change(KINDS[(KINDS.indexOf(this.kind) + turn) % KINDS.length]!);
    for (let ask = this.hud.ask(); ask; ask = this.hud.ask()) {
      if (ask === 'leave') return this.stop();
      if (busy) continue;
      if (ask !== 'again') return this.change(ask);
      // Enter, while they are still clapping.
      if (this.phase === 'rest' && this.since > 1.2 && !this.finish.open && !even.on) return this.change(this.kind);
    }
    this.hud.buttons(this.kind, input.device, this.phase === 'rest');
  }

  private get press(): string {
    const device = this.input?.device;
    return device === 'keyboard' ? 'Press <kbd>E</kbd>' : device === 'gamepad' ? 'Press <kbd>X</kbd>' : 'Tap';
  }

  private change(kind: GuestKind): void {
    // What she can do in one tune she can nearly do in the next.
    if (kind !== this.kind) this.level = Math.max(0, this.level - 1);
    this.start(kind);
  }

  play(dt: number, input: Input): void {
    this.since += dt;
    this.t += dt;
    this.look.x = clamp(this.look.x + input.look.x * 0.5, -0.9, 0.9);
    this.look.y = clamp(this.look.y + input.look.y * 0.5, -0.25, 0.5);
    this.input = input;
    // Both mouse buttons are drumsticks, and the pointer has tunes to choose.
    if (input.captureMouse) {
      input.captureMouse = false;
      input.releaseMouse();
    }
    const choice = this.finish.ask(input);
    if (choice === 'leave') return this.stop();
    if (choice) return this.change(choice === 'next' ? after(this.kind) : this.kind);
    this.buttons(input);
    input.clear();
    if (!this.active) return;
    const { player } = this.deps.state;
    player.position.copy(this.stand);
    player.velocity.set(0, 0, 0);
    player.yaw = this.yaw;
    const { desk, ear } = this;
    // Asked every frame: the sound may only just have woken.
    desk?.seat(this.stand);
    if (this.phase === 'wait') {
      this.hud.tip(this.since < 9 ? "They're tuning up." : input.device === 'touch' ? "No sound yet. Tap the screen once, and check that the phone isn't on silent." : "No sound yet. Press any key once, and check that this page isn't muted.");
      if (this.since > 1.4 && this.session && desk?.ready()) this.start(this.kind);
    } else if (this.phase === 'play' && desk && ear) {
      this.still.update(dt, input);
      if (this.still.wondering !== this.quiet) {
        this.quiet = this.still.wondering;
        this.hud.tip(this.quiet ? `${this.press} once, each time a button lights up. The band is waiting on you.` : '');
      }
      this.follow(desk, ear);
    }
    else if (this.phase === 'rest' && this.ending && this.since > CLAP) {
      this.hud.word(null);
      this.show(this.ending);
      this.ending = null;
    }
    if (player.drum) player.drum.joy = damp(player.drum.joy, this.phase === 'rest' ? 1 : ear?.drive ?? 0.3, 1.5, dt);
    this.hud.update(dt);
  }

  private follow(desk: GuestDesk, ear: Ear): void {
    const units = desk.clock();
    if (units === null || units > ear.set.to + ear.set.width * 0.6) return this.end(desk, ear);
    const { set } = ear;
    this.hud.missed(ear.update(units));
    this.hud.turn(units, ear.level);
    // How long there is to go, once there is enough of it behind her to tell by.
    const gone = units - set.from;
    const left = this.since > 6 && gone > 0 ? (this.since / gone) * (set.to - units) : 0;
    this.hud.share(Math.round(ear.score * 100), left);
    desk.drive = ear.drive;
    const bar = (units - set.from) / set.width;
    if (ear.level > this.level) this.hud.tip(MORE[set.kind][ear.level - 1] ?? '');
    this.level = ear.level;
    // The words go away once they have been read, and the first ones once they have been learned.
    if (bar > 6 && ear.level === 0 && ear.struck < 3 && this.toldLate === 0) {
      this.toldLate = 1;
      this.hud.tip(`${this.press} each time the <b>↓</b> lights up. The band is waiting on you.`);
    } else if (bar > 8 && bar % 4 > 3.6 && this.toldLate === 0) this.hud.tip('');
    const { players } = desk;
    if (players > this.players) desk.whoop(players === 4 ? 1 : 0.45);
    if (players === 4 && this.players < 4) desk.whoop(0.7);
    this.players = players;
  }

  private end(desk: GuestDesk, ear: Ear): void {
    const share = Math.round(ear.score * 100);
    const best = read<Partial<Record<GuestKind, number>>>(BEST, {});
    const before = best[this.kind] ?? 0;
    const played = ear.struck > 12;
    if (played && share > before) write(BEST, { ...best, [this.kind]: share });
    this.late = ear.late;
    if (played && !even.on) write(LEARNT, this.level);
    if (played) write(LATE, Math.round(this.late * 1000) / 1000);
    this.hud.band([]);
    this.hud.ready(0, false);
    const next = after(this.kind);
    const kept = upTo('bodhran', share, ear.level > 0 && !this.owed.help);
    this.ending = {
      title: LESSONS[this.kind].name,
      result: `${share}% on the beat`,
      best: before === 0 ? undefined : share > before ? 'Your best yet' : `Your best is ${before}%`,
      ...reward('bodhran', kept, 'All three shells. Try it with another tune.'),
      again: 'Play it again',
      next: LESSONS[next].name,
    };
    if (played && share < 45)
      this.ending.hint = this.stray > ear.struck ? 'One press for each light, and rest your hand in between.' : 'Press just as the button lights up. The down beat alone is enough.';
    if (!even.on) this.owed.went(share >= 60 && played ? 'well' : share < 45 ? 'badly' : 'so-so');
    if (!played) Object.assign(this.ending, { result: 'They played it anyway', hint: 'Press each time the ↓ lights up, and the others will join in.' });
    if (played) {
      desk.applaud(0.5 + ear.score * 0.5);
      desk.whoop(ear.score);
      this.hud.word(word(ear.score, this.sets));
    } else this.hud.word('They played it anyway.');
    this.ctx.events.emit('sport:result', { id: 'bodhran', score: played ? kept : 0, note: played ? `${share}% on the beat` : 'They played it anyway' });
    this.sets++;
    this.hud.tip('');
    this.ear = null;
    this.enter('rest');
  }

  camera(_dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { middle: c, stand } = this;
    // Behind her shoulder, on the side her drum is and never so far round that her back hides it, with the band beyond.
    const a = this.yaw + Math.PI - 0.68 - 0.1 * Math.cos(this.t * 0.06) + this.look.x;
    const tall = innerHeight > innerWidth;
    const r = tall ? 5.4 : 4.3;
    position.set(c.x + Math.sin(a) * r, 0, c.z + Math.cos(a) * r);
    position.y = Math.max(c.y, this.deps.world.heightAt(position.x, position.z)) + 1.75 - this.look.y;
    // Low, so that the drum on screen covers grass and not faces.
    target.set(c.x * 0.7 + stand.x * 0.3, c.y + (tall ? 0.45 : innerHeight < 480 ? -0.15 : 0.3), c.z * 0.7 + stand.z * 0.3);
    return tall ? 58 : 50;
  }

  update(): void { /* everything happens in play */ }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    const { player } = this.deps.state;
    if (this.ear) this.late = this.ear.late;
    this.ear = null;
    this.desk?.stop();
    player.drum = null;
    player.gesture = 'none';
    // Up off the stool, and back a step from the ring.
    player.position.set(this.stand.x - Math.sin(this.yaw) * 0.9, 0, this.stand.z - Math.cos(this.yaw) * 0.9);
    player.position.y = this.deps.world.heightAt(player.position.x, player.position.z);
    this.deps.life.command({ do: 'follow' });
    if (this.input) this.input.captureMouse = !this.deps.state.cinematic;
    this.show(null);
    this.hud.show(false);
  }

  dispose(): void {
    this.stop();
    this.offs.forEach((f) => f());
    this.finish.dispose();
    this.hud.dispose();
  }
}
