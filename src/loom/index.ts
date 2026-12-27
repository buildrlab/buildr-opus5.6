/** Delia's loom, in the room at the back of the red door. The core hands over the player and the camera while `active`. */
import { hands } from '../pastime/hands';
import { Kind, Still } from '../pastime/kind';
import * as THREE from 'three';
import type { Device, Input } from '../core/input';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Player } from '../core/player';
import type { Borrowed, Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import { even, Form } from '../game/form';
import { upTo } from '../game/shells';
import { reward, type Ending } from '../pastime/finish';
import { Rival } from '../alley/rival';
import { hang } from '../pastime/after';
import { Hud } from './hud';
import { PITCH } from './cloth';
import { Loom } from './loom';
import { AT, LOOM_Z, Shed } from './shed';
import { FEEL, PICKS, PLAIN, TWILL, Weave, type News } from './weave';
import { ASKS, YARNS } from './yarns';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  screen: HTMLElement;
  player: Player;
  say(lines: StoryLine[]): void;
  /** Darkens the picture, 0..1. */
  veil(k: number): void;
}

const KEY = 'skerrylight:loom';
/** Seconds at it before it is cut, however far it has got. */
const LONG = 165;
/** Which of the doors in the village it is behind: the red one. */
const DOOR = 2;
/** Seconds looking at what she made before the card comes up. */
const LOOK = 3.4;
const WORDS = {
  first: [
    { text: 'Delia says it is only over and under.', hold: 3 },
    { text: 'She has been saying it for fifty years and it is still not true.', hold: 4 },
  ],
  good: [
    [{ text: 'Delia held it up to the window for a long time. Then she asked could she keep it.', hold: 4.4 }],
    [{ text: 'You could go to a wedding in that. You could go to several.', hold: 3.8 }],
  ],
  fair: [
    [{ text: 'Delia says the crooked bits are how you know a person made it.', hold: 4 }],
    [{ text: 'That will be a very good cushion.', hold: 3.2 }],
  ],
  rough: [
    [{ text: 'Delia says it would keep the rain off a cow.', hold: 3.6 }],
    [{ text: 'Every hole in it is a place where I was thinking of something else.', hold: 4 }],
  ],
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

type Phase = 'choose' | 'weave' | 'look' | 'over';
interface Door {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** The loom as something to take up, or null where the village has no such door. */
export function create(ctx: Ctx, deps: Deps): Pastime | null {
  const spots = deps.world.object?.userData.spots as { steps?: Door[] } | undefined;
  const door = spots?.steps?.[DOOR];
  if (!door) return null;
  return {
    id: 'loom',
    label: "Delia's loom",
    sport: new Weaving(ctx, deps, door),
    position: new THREE.Vector3(door.x, door.y, door.z),
    radius: 2.6,
    start: { x: door.x + Math.sin(door.yaw) * 1.2, z: door.z + Math.cos(door.yaw) * 1.2, yaw: door.yaw + Math.PI },
    hour: 0.42,
    lit: 5,
  };
}

class Weaving implements Sport {
  readonly colliders: Collider[] = [];
  active = false;

  private hud: Hud;
  /** Built the first time she goes in. */
  private made: { shed: Shed; loom: Loom; hung: THREE.Mesh } | null = null;
  private weave: Weave | null = null;
  private form = new Form(`${KEY}:form`);
  private phase: Phase = 'choose';
  private t = 0;
  private cloths = 0;
  private asked = 0;
  private yarns: number[] = [2, 1, 4];
  private stick = 0;
  private dark = 0;
  private missedTurns = 0;
  private still = new Still();
  private owed = new Kind(KEY);
  private count = { slack: 0, caught: 0, early: 0, late: 0 };
  private cut = true;
  private eye = new THREE.Vector3();
  private aim = new THREE.Vector3();
  private fov = 50;
  private random: () => number;

  constructor(
    private ctx: Ctx,
    private deps: Deps,
    private door: Door,
  ) {
    this.random = ctx.rng('loom');
    this.hud = new Hud(deps.screen);
    try {
      const kept = JSON.parse(localStorage.getItem(`${KEY}:yarns`) ?? 'null') as unknown;
      if (Array.isArray(kept) && kept.length === 3 && kept.every((k) => Number.isInteger(k) && YARNS[k as number]))
        this.yarns = kept as number[];
    } catch {
      /* Private windows keep nothing. */
    }
  }

  prompt(): string | null {
    const { state } = this.deps;
    return state.lit >= 5 && state.player.gesture === 'none' ? 'Sit in at the loom' : null;
  }
  use(): void {
    this.begin();
    this.dark = 1;
  }

  begin(): void {
    if (this.active) return;
    const { deps, ctx, hud } = this;
    const { state, life } = deps;
    this.made ??= this.build();
    this.active = true;
    state.inside = true;
    this.made.shed.inside(true);
    ctx.events.emit('pub:in', { position: this.made.shed.object.position });
    state.player.bike = this.made.loom.pose;
    // He knows where the fire is in every house on the island.
    v.set(AT.x - 1.35, AT.y, AT.z + 1.25);
    life.placeDog(v, -2.2);
    life.command({ do: 'sit', at: v.clone(), yaw: 1.9 });
    hud.show(true);
    this.fresh();
    if (!this.cloths && !this.told()) deps.say(WORDS.first);
  }

  /** Delia, come in to see it. */
  private lent: Borrowed | null = null;
  private delia: Rival | null = null;
  private sees = 0;
  /** She takes the edge of it between finger and thumb. After that there is no need for her to say anything. */
  private feel(dt: number): void {
    if (!this.lent) {
      this.lent = this.deps.life.people?.borrow?.('delia') ?? null;
      if (!this.lent) return;
      this.delia = new Rival(this.lent);
      this.sees = 0;
    }
    const d = this.delia!;
    const t = (this.sees += dt);
    const { position: line } = this.made!.shed.line;
    const good = (this.weave?.score ?? 0) >= 45;
    // In from the side of it, with her hand on the near edge.
    const come = smooth(clamp(t / 0.8));
    d.at.set(AT.x + line.x - 0.42, AT.y, AT.z + line.z + lerp(1.75, 0.8, come));
    d.velocity.set(0, 0, come < 1 ? -1.4 * Math.sin(Math.PI * clamp(t / 0.8)) : 0);
    d.live = false;
    v.set(AT.x + line.x - 0.02, AT.y + line.y - 0.8 * PICKS * PITCH, AT.z + line.z + 0.43);
    d.yaw = Math.atan2(v.x - d.at.x, v.z - d.at.z) + 0.15;
    const on = smooth(clamp((t - 0.7) / 0.5)) * (1 - smooth(clamp((t - 2.7) / 0.5)));
    const seen = smooth(clamp((t - 2.1) / 0.3));
    // At the cloth, and then at whoever made it.
    d.eyes.copy(v).lerp(this.at, seen);
    d.nod = good ? 0.13 * Math.sin((t - 2.2) * 8) * seen * (1 - smooth(clamp((t - 3.2) / 0.3))) : 0;
    d.glad = good ? 0.5 * seen : 0.35 * smooth(clamp((t - 2.9) / 0.4));
    d.lean = 0.12 * on;
    const [s, c] = [Math.sin(d.yaw), Math.cos(d.yaw)];
    const { L, R } = d.hands;
    hang(L, 1);
    hang(R, -1);
    const rub = 0.012 * Math.sin(t * 9) * on;
    const [x, z] = [v.x - d.at.x, v.z - d.at.z + rub];
    R.at.lerp(u.set((x * c - z * s) / d.tall, (v.y - AT.y) / d.tall, (x * s + z * c) / d.tall - 0.03), on);
    R.fingers.lerp(u.set(0.25, 0.1, 1), on);
    R.palm.lerp(u.set(0.8, -0.35, 0), on);
    R.pole.lerp(u.set(0.6, -1, -0.3), on);
    R.spread(0.5, 0.5, 0.5 - 0.5 * on);
    d.handsW = 1;
    d.update(dt);
  }
  private alone(): void {
    this.lent?.back();
    this.lent = this.delia = null;
  }

  private build() {
    const { ctx, deps } = this;
    const shed = new Shed(ctx, deps.world);
    const loom = new Loom(shed.built, ctx.quality !== 'low', ctx.rng('loom/frame'));
    loom.object.position.set(0, 0, LOOM_Z);
    loom.object.rotation.y = Math.PI;
    const hung = loom.cloth.hung();
    hung.position.copy(shed.line.position);
    hung.rotation.y = shed.line.yaw;
    hung.visible = false;
    shed.object.add(loom.object, hung);
    const { pose } = loom;
    pose.position.set(AT.x, AT.y, AT.z + LOOM_Z);
    pose.yaw = Math.PI;
    pose.quaternion.setFromAxisAngle(v.set(0, 1, 0), Math.PI);
    return { shed, loom, hung };
  }

  private told(): boolean {
    return !!this.deps.screen.closest('#ui')?.classList.contains('week');
  }

  /** A new piece on the loom, and the shelf to pick from. */
  private fresh(): void {
    this.alone();
    const { loom, hung } = this.made!;
    this.weave = null;
    this.phase = 'choose';
    this.t = 0;
    this.asked = 0;
    this.cut = true;
    this.count = { slack: 0, caught: 0, early: 0, late: 0 };
    this.missedTurns = 0;
    loom.clear();
    hung.visible = false;
    this.yarns.forEach((y, i) => loom.cloth.dye(i, YARNS[y].hex));
    this.hud.over(null);
    this.hud.mode('choose');
    this.hud.yarn(0, this.yarns[0]);
  }

  play(dt: number, input: Input): void {
    const { hud, made } = this;
    this.t += dt;
    // There are buttons on the glass to be pressed.
    if (input.captureMouse) {
      input.captureMouse = false;
      input.releaseMouse();
    }
    const choice = hud.ask(input);
    if (choice === 'leave') return this.stop();
    if (choice) return this.fresh();
    hud.keys(input.device);
    const taps = hud.tapped();
    const push = Math.abs(input.move.x) > 0.5 ? Math.sign(input.move.x) : 0;
    const side = (push !== this.stick ? push : 0) || (taps.right ? 1 : taps.left ? -1 : 0);
    this.stick = push;
    const yes = [input.take('use'), input.take('confirm')].some(Boolean);
    const jump = [input.take('jump'), input.take('whistle')].some(Boolean);
    if (this.phase === 'choose' || this.phase === 'weave') this.still.update(dt, input);
    if (this.still.gone) return this.away();
    if (this.phase === 'choose') this.choose(side, yes || jump || taps.take, taps.yarn, input.device);
    else if (this.phase === 'weave') this.work(dt, side as -1 | 0 | 1, yes || jump || taps.throw || taps.beat, input.device);
    else if (this.phase === 'look' && (this.t > LOOK || ((yes || jump) && this.t > 1))) this.finish();
    if (this.phase === 'look' || (this.phase === 'over' && this.delia)) this.feel(dt);
    hud.update(dt);
    made!.loom.update(dt, this.weave);
    const { player } = this.deps.state;
    player.position.copy(made!.loom.pose.position);
    player.yaw = Math.PI;
    player.velocity.set(0, 0, 0);
    player.grounded = true;
    player.mode = 'walk';
  }

  /** Nobody has touched it for a good while. */
  private away(): void {
    this.phase = 'over';
    this.still.reset();
    const { hud } = this;
    hud.want(null, 0, false, 0);
    hud.over({
      title: "Delia's loom",
      result: 'Whenever you are ready',
      hint: 'Pick a yarn, and then press each time a button lights up.',
    });
  }

  private choose(side: number, take: boolean, tapped: number, device: Device): void {
    const { yarns, hud, ctx } = this;
    const { cloth } = this.made!.loom;
    if (this.still.wondering)
      hud.why(
        `${{ touch: 'Tap a colour, and then <b>Take it</b>', keyboard: '<kbd>A</kbd> <kbd>D</kbd> to look, and <kbd>E</kbd> to take one', gamepad: 'Stick to look, and <kbd>X</kbd> to take one' }[device]}. Any will do`,
      );
    let at = yarns[this.asked];
    if (side) at = (at + side + YARNS.length) % YARNS.length;
    if (tapped >= 0) at = tapped;
    if (at !== yarns[this.asked]) {
      yarns[this.asked] = at;
      cloth.dye(this.asked, YARNS[at].hex);
      hud.yarn(this.asked, at);
      ctx.events.emit('loom:yarn', { position: AT });
    }
    // Not the press that brought her in.
    if (!take || this.t < 0.35) return;
    this.asked++;
    ctx.events.emit('loom:yarn', { position: AT });
    if (this.asked < ASKS.length) return hud.yarn(this.asked, yarns[this.asked]);
    try {
      localStorage.setItem(`${KEY}:yarns`, JSON.stringify(yarns));
    } catch {
      /* As above. */
    }
    // The same paper for everybody on Pattern Day.
    this.weave = new Weave(this.form.level, even.on ? ctx.rng('loom-pattern') : this.random, this.owed.help, this.cloths > 0 && !even.on);
    this.phase = 'weave';
    this.t = 0;
    hud.mode('weave');
    hud.paper(this.weave.turns);
  }

  private work(dt: number, side: -1 | 0 | 1, pressed: boolean, device: Device): void {
    const w = this.weave!;
    const { hud } = this;
    if (side) w.tread(side);
    if (pressed) w.press();
    w.update(dt);
    this.report(w);
    const n = w.cloth.length;
    const wants = w.done ? null : w.phase === 'throw' ? 'throw' : 'beat';
    const { due } = w;
    const turn = w.turning && w.phase === 'throw' ? (-w.way as 1 | -1) : 0;
    // It lights sooner for slower hands, but never before the shuttle has gone, and less so once the cloth is a hard one.
    const early = hands.lead * (1 - 0.6 * w.level);
    const lead = w.phase === 'throw' ? Math.min(early, w.gap - 0.15) : early;
    hud.want(wants, clamp(1 - (due - lead) / 0.55), due < 0.05 + lead, turn);
    hud.along(n, n < PLAIN ? 'Plain' : n < TWILL ? 'Twill' : 'Herringbone');
    this.tell(w, turn, device);
    // Some take their time. Delia cuts it where it is, and it is still a piece of cloth.
    if (!w.done && (this.t < LONG || even.on)) return;
    this.phase = 'look';
    this.t = 0;
    hud.want(null, 0, false, 0);
    hud.mode('look');
    this.made!.hung.visible = true;
    this.cut = true;
    this.ctx.events.emit('loom:cut', { position: AT });
  }

  /** The one thing she needs to know now. */
  private tell(w: Weave, turn: number, device: Device): void {
    const { hud } = this;
    if (this.still.wondering && !turn)
      return hud.tip(
        device === 'touch'
          ? 'Tap the button that is lit'
          : `Press ${device === 'gamepad' ? '<kbd>X</kbd>' : '<kbd>E</kbd>'} once, when a button lights up`,
      );
    const n = w.cloth.length;
    const touch = device === 'touch';
    const key = (k: string) => `<kbd>${k}</kbd>`;
    const pad = device === 'gamepad';
    const which =
      turn > 0
        ? touch
          ? 'the <b>▶︎</b> button'
          : pad
            ? 'the stick right'
            : key('D')
        : touch
          ? 'the <b>◀︎</b> button'
          : pad
            ? 'the stick left'
            : key('A');
    if (turn) return hud.tip(pad ? `Turn the pattern: push ${which}` : `Turn the pattern: press ${which}`);
    if (n < FEEL) return hud.tip(w.phase === 'throw' ? 'Throw the shuttle across' : 'Beat the thread home when it lands');
    if (n < 9) return hud.tip('Press each one as it lights up. Throw, then beat');
    if (n >= PLAIN && n < PLAIN + 6) return hud.tip('Now the threads climb by one each time. Keep the same beat');
    if (n >= TWILL - 5 && n < TWILL) return hud.tip('Next is herringbone. You will turn the pattern where the paper turns');
    hud.tip('');
  }
  private report(w: Weave): void {
    for (const n of w.news) this.one(n, w);
    w.news.length = 0;
  }
  private one({ what, grade, off = 0 }: News, w: Weave): void {
    const { hud, ctx, count } = this;
    const { loom } = this.made!;
    const { events } = ctx;
    const n = w.cloth.length;
    const easy = n <= FEEL;
    if (what === 'throw') {
      loom.throw(w.side);
      if (n) hands.pressed(off);
      events.emit('loom:throw', { position: AT, side: w.side });
      if (!easy && grade === 'slack') this.fault(off < 0 ? 'Thrown early' : 'Thrown late');
    } else if (what === 'land') events.emit('loom:land', { position: AT, side: -w.side });
    else if (what === 'caught') {
      count.caught++;
      hands.pressed(-w.due);
      loom.beat(0.4);
      events.emit('loom:caught', { position: AT });
      hud.word('Caught the shuttle. Let it land first');
    } else if (what === 'soon') {
      events.emit('loom:tap', { position: AT });
      hud.word(w.phase === 'throw' ? (w.since < 0.2 ? 'Not yet' : 'Throw first') : 'Beat it home first');
    } else if (what === 'turn') {
      events.emit('loom:tread', { position: AT });
      if (n > TWILL || w.turns.has(n)) hud.word('Turned', true);
    } else if (what === 'missed') {
      this.missedTurns++;
      hud.word('Missed the turn. It goes on the way it was');
    } else if (what === 'beat') {
      hands.pressed(off);
      loom.cloth.add(n - 1, w.cloth[n - 1]);
      loom.beat(grade === 'true' ? 1 : 0.75);
      events.emit('loom:beat', { position: AT, force: grade === 'true' ? 1 : 0.7, ease: w.ease });
      events.emit('loom:tread', { position: AT });
      if (grade === 'slack') {
        count.slack++;
        if (off > 0) count.late++;
        else count.early++;
      }
      if (easy) hud.word(n === FEEL ? 'That is the whole of it' : 'Good', true);
      else if (grade === 'true') hud.word(w.run > 0 && w.run % 10 === 0 ? `${w.run} even throws` : 'Tight', true);
      else if (grade === 'near') this.fault(off < 0 ? 'A shade early' : 'A shade late');
      else if (grade === 'slack') this.fault(off < 0 ? 'Too soon. It pulls the edge in' : 'Slack. Beat sooner');
    } else if (what === 'part') {
      events.emit('loom:part', { position: AT });
      hud.word(n === PLAIN ? 'Twill' : 'Herringbone', true);
    }
  }

  /** Once is telling her. The same again a second later is nagging. */
  private fault(text: string): void {
    if (text === this.scold && this.t - this.scoldAt < 7) return;
    this.scold = text;
    this.scoldAt = this.t;
    this.hud.word(text);
  }
  private scold = '';
  private scoldAt = -9;

  private finish(): void {
    const w = this.weave!;
    const { hud, ctx, deps, form, count } = this;
    this.phase = 'over';
    this.cloths++;
    const { score } = w;
    const kept = upTo('loom', score, form.level > 0 && !this.owed.help);
    const names = this.yarns.map((y) => YARNS[y].name.toLowerCase());
    const tight = w.cloth.filter((p) => p.gap < 0.06 && Math.abs(p.edge) < 0.3).length;
    const loose = w.cloth.filter((p) => p.gap >= 0.06).length;
    ctx.events.emit('sport:result', { id: 'loom', score: kept, note: `${score} out of 100, in ${names[0]} and ${names[1]}` });
    this.owed.went(score >= 60 ? 'well' : score < 45 ? 'badly' : 'so-so');
    const harder = form.raced(score >= 84 ? 1 : score >= 40 ? 2 : 3, 3);
    let best = 0;
    try {
      best = Number(localStorage.getItem(KEY)) || 0;
      if (score > best) localStorage.setItem(KEY, String(score));
    } catch {
      /* Private windows keep nothing. */
    }
    const { shells, hint } = reward('loom', kept);
    const ending: Ending = {
      title: `${cap(names[0])} and ${names[1]}, flecked with ${names[2]}`,
      // Nobody is told that none of it was any good.
      result: tight * 4 < w.cloth.length ? `A cloth of ${w.cloth.length} throws` : `${tight} of ${w.cloth.length} throws lie even`,
      shells,
      best: `${score} out of 100. ${score > best ? (best ? `Your best yet, by ${score - best}.` : 'That is the one to beat.') : `Your best is ${best}.`}`,
      hint: harder
        ? 'Delia will want it quicker the next time, with more turns.'
        : count.caught > 3
          ? 'Wait for the shuttle to land before you beat.'
          : tight < w.cloth.length * 0.4
            ? loose * 2 >= w.cloth.length - tight
              ? 'Press as soon as a button lights up. A late one leaves a gap in the cloth.'
              : 'Wait for the light. A hurried beat pulls the edge in.'
            : this.missedTurns > 1
              ? 'Where the line on the paper turns, turn the pattern before you throw.'
              : hint,
      again: 'Weave another',
    };
    hud.over(ending);
    const lines = score >= 78 ? WORDS.good : score >= 45 ? WORDS.fair : WORDS.rough;
    if (!this.told()) deps.say(lines[this.cloths % lines.length]);
  }

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const slim = clamp((1.3 - innerWidth / innerHeight) / 0.8);
    const { eye, aim } = this;
    const { t } = this;
    let fov = 46;
    // Along the cloth, in the loom's own frame, and then turned to the room's.
    const put = (out: THREE.Vector3, x: number, y: number, z: number) => out.set(AT.x - x, AT.y + y, AT.z + LOOM_Z - z);
    const drift = 0.02 * Math.sin(t * 0.31);
    if (this.phase === 'choose') {
      // Straight down on it from over her brow, with the cloth above the shelf of yarn.
      // On a phone on its side the yarn is at the right, so the cloth goes to the left.
      const by = innerHeight < 480 ? clamp(0.62 - 0.175 * this.ctx.camera.aspect, 0.2, 0.36) : 0;
      put(eye, by + drift, 2.06, 0.3);
      put(aim, by + drift, 0.9, lerp(0.42, 0.36, slim));
      fov = lerp(39, 56, slim);
    } else if (this.phase === 'weave') {
      // In over the shoulder, and then over her brow, square to the cloth, so that left and right are left and right.
      const k = smooth(clamp(t / 4));
      // Held upright, a phone stands back until both ends of the shuttle's road are in.
      put(eye, lerp(-1.35, drift, k), lerp(1.95, 2.12 + 0.06 * slim, k), lerp(-1.0, 0.42, k));
      put(aim, lerp(0, drift, k), 0.86, lerp(0.5, 0.58, k));
      fov = lerp(54, 84, slim);
    } else {
      // What she made, by the light of the window.
      const { position: at } = this.made!.shed.line;
      const k = smooth(clamp(t / LOOK));
      const over = this.phase === 'over' ? 1 : 0;
      const near = lerp(1.75, this.delia ? 1.75 : 1.3, k) + (this.delia ? 0.75 : 0.5) * slim + 0.45 * over * (1 - slim);
      eye.set(AT.x + at.x - near, AT.y + 1.62, AT.z + at.z - 0.35 + 0.3 * k + (this.delia ? 0.25 + 0.15 * slim : 0) + drift);
      aim.set(
        AT.x + at.x,
        AT.y + at.y - 0.34 - 0.1 * over * slim,
        AT.z + at.z - 0.66 * over * (1 - slim) + (this.delia ? 0.3 + 0.14 * slim : 0),
      );
      fov = lerp(44, 58, slim);
    }
    const rate = this.cut ? 1 : 1 - Math.exp(-3.5 * dt);
    position.copy(this.at.lerp(eye, rate));
    target.copy(this.to.lerp(aim, rate));
    this.fov = this.cut ? fov : damp(this.fov, fov, 3.5, dt);
    this.cut = false;
    return this.fov;
  }
  private at = new THREE.Vector3();
  private to = new THREE.Vector3();

  update(dt: number, state: GameState): void {
    if (this.active) this.made?.shed.update(state.time);
    if (this.dark > 0) {
      this.dark = Math.max(0, this.dark - dt * 1.8);
      this.deps.veil(smooth(this.dark));
    }
  }

  stop(): void {
    if (!this.active) return;
    this.alone();
    this.active = false;
    const { deps, door, hud, made } = this;
    const { state, life, player, world } = deps;
    state.player.bike = null;
    state.inside = false;
    made!.shed.inside(false);
    this.weave = null;
    hud.show(false);
    // Out on the step again, looking down the village.
    v.set(door.x + Math.sin(door.yaw) * 1.1, 0, door.z + Math.cos(door.yaw) * 1.1);
    v.y = world.heightAt(v.x, v.z);
    player.place(v, door.yaw);
    this.ctx.events.emit('pub:out', { position: v });
    v.x += Math.cos(door.yaw) * 1.1;
    v.z -= Math.sin(door.yaw) * 1.1;
    v.y = world.heightAt(v.x, v.z);
    life.placeDog(v, door.yaw);
    life.command({ do: 'follow' });
  }

  dispose(): void {
    this.stop();
    this.made?.hung.geometry.dispose();
    this.made?.loom.dispose();
    this.made?.shed.dispose();
    this.hud.dispose();
  }
}
const v = new THREE.Vector3();
const u = new THREE.Vector3();
