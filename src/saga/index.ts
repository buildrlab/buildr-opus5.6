import { day as inTheDay } from '../pastime/finish';
import * as THREE from 'three';
import type { CameraRig } from '../core/camera';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { clamp, damp, lerp, smooth } from '../core/math';
import { wrapAngle } from '../life/rig';
import { MAG, magBed, MOUTHS } from '../world/mainland/hollows';
import { OFFING } from '../game/offing';
import { ACROSS } from '../world/across';
import { tween, type Scene } from '../core/script';
import type { Collider, Ctx, Exhibit, GameEvents, Gathered, GameState, Life, Mood, StoryLine, World } from '../core/types';
import type { Look } from '../world/looks';
import { Visitor } from './visitor';
import type { Game } from '../game/game';
import { guests, people, type AnyId, type PersonId } from '../story/people';
import type { Ui } from '../ui/ui';
import type { Stage } from '../nollaig/midnight';
import { creepie, keptStool, onDriftLog } from '../life/people/things';
import { Hud } from '../chase/hud';
import type { Follow } from '../follow';
import { crew, roof, strand as shore, type Seat } from '../story/perils';
import { shutIn } from '../story/case';
import { sunday } from '../story/saga';
import type { Strand } from '../strand';
import { BARE, christen, DONE, tarred } from '../game/lettering';
import { answers } from './answers';
import { blackHorse } from './blackhorse';
import { takeDown } from './boards';
import { slipOut } from './slip';
import { fillIn } from './tick';
import { holdCanvas } from './canvas';
import { harbourLamp } from './harbour';
import { belief, casebook, closed, notebook, recorder, slip } from './casework';
import { exhibit } from './exhibit';
import { frontPage } from './paper';
import { soFar } from '../story/sofar';
import { keep } from '../game/postcard';
import { CASE_OPENING, CROSSING, homes, HOUSES, OPENING, row, wonOn } from './houses';
import './saga.css';
import './tale.css';
import { TaleGlass } from './tale';
import { Kiosk } from './kiosk';
import { CaveMouth } from './mouth';
import { Overhear } from './overhear';
import { sheepAtWindow } from './window';
import { lampInWindow } from './lamplight';
import { recap } from '../story/recap';
import { marksBefore, pack, reach } from './carry';
import type { Chapter, Clue, ClueId, If, Step } from './types';

const KEY = 'skerrylight:week:';
const CASE = 'skerrylight:case:';
/** The furthest a week had got when she went back to an earlier day of it. */
const AGO = 'skerrylight:ahead:';
/** Version 1 had no far field: a week that was past Wednesday is two chapters further on now. */
const FIELD = 4;
/** The sky that each day has. */
const SKIES: Record<string, Look> = {
  road: 'cold', home: 'soft', flock: 'shafts', boat: 'pearl', 'before-boat': 'ember', field: 'white', run: 'cell', match: 'blowing', balor: 'story', gale: 'black', bignight: 'gold',
};
/** Metres between two people talking. */
const APART = 1.45;
/** A game counts as gone well from here. */
const GOOD = 60;
const HER = 'You';
/** Metres along from Una's door to the new rope over her thatch. */
const ALONG = 1.7;
/** The two evenings before it, out of the days they belong to: enough to know everybody that matters when the case is played by itself. */
function caseAlone(week: readonly Chapter[]): Chapter[] {
  const part = (id: string, opens: (s: Step) => boolean, title: string, irish: string): Chapter[] => {
    const day = week.find((c) => c.id === id);
    const from = day?.steps.findIndex(opens) ?? -1;
    if (!day || from < 0) return [];
    let to = from + (day.steps[from].do === 'scene' ? 2 : 1);
    while (to < day.steps.length && ['talk', 'read', 'follow'].includes(day.steps[to].do)) to++;
    const steps = day.steps.slice(from, to);
    const who = steps.flatMap((s) => (s.do === 'talk' ? [s.to] : []))[0];
    // Only what is said to her by the one she has come to meet.
    return [{ ...day, id: `before-${id}`, title, irish, who, hour: 0.7, storm: 0, leaves: undefined, steps: steps.filter((s) => s.do !== 'talk' || s.to === who) }];
  };
  return [...part('home', (s) => s.do === 'scene' && s.id === 'roof', 'The Lantern', 'An lóchrann'), ...part('flock', (s) => s.do === 'gather' && s.at === 'pen', 'The Dealer', 'An ceannaí'), ...part('boat', (s) => s.do === 'scene' && s.id === 'adrift', 'The Good Coat', 'An cóta maith'), ...week.filter((c) => c.id === 'field' || c.id === 'run')];
}
/** Where each of the four sits in the boat on Saturday. Three will be sitting between them on the way home, and the one nearest her is not taken. */
/** Behind her at the oars, a little to the side she is leaning, and facing her back, in the space of something turned the other way round from the boat. */
const COAT = new THREE.Vector3(0, 0.258, -1.16);
const SEATS: Record<Seat['who'], THREE.Vector3> = {
  sorcha: new THREE.Vector3(0.17, 0.258, 1.98), grainne: new THREE.Vector3(0.255, 0.258, -2.04), sergeant: new THREE.Vector3(-0.25, 0.258, -1.86), manus: new THREE.Vector3(0, 0.258, 1.22),
};
const EVERYBODY: readonly PersonId[] = ['nora', 'packie', 'sorcha', 'tadhg', 'grainne', 'colm', 'ingrid', 'delia'];
/** From this far she is offered a way past the walk. */
const FAR = 70;
const ENGLISH: Record<string, string> = { 'Dé Domhnaigh': 'Sunday', 'Dé Luain': 'Monday', 'Dé Máirt': 'Tuesday', 'Dé Céadaoin': 'Wednesday', Déardaoin: 'Thursday', 'Dé hAoine': 'Friday', 'Oíche Déardaoin': 'Thursday night', 'Tráthnóna Aoine': 'Friday evening', 'Oíche Aoine': 'Friday night', 'Dé Sathairn': 'Saturday' };

export interface WeekSave {
  /** 2: with the far field in it. 3: the case by itself, beginning on Monday night. */
  v: 1 | 2 | 3;
  day: number;
  step: number;
  marks: string[];
  done: boolean;
  /** How many marks there were on the morning of each day, so that it can be gone back to. */
  morn?: (number | null)[];
  /** The latest day reached, for somebody who has gone back. */
  far?: number;
}
export const storeWeek = (seed: string, week: WeekSave): void => {
  try {
    localStorage.setItem(KEY + seed, JSON.stringify(week));
    localStorage.setItem('skerrylight:last', JSON.stringify(seed));
  } catch { /* storage is off, and there is nowhere to put it */ }
};
export const loadWeek = (seed: string, alone = false): WeekSave | null => {
  try {
    const kept = JSON.parse(localStorage.getItem((alone ? CASE : KEY) + seed) ?? 'null') as WeekSave | null;
    if (kept?.v === 1 && !alone) return { ...kept, v: 2, day: kept.day >= FIELD ? kept.day + 2 : kept.day };
    // And the case by itself began on Tuesday.
    if (kept?.v === 2 && alone) return { ...kept, v: 3, day: kept.day + 1 };
    return kept?.v === (alone ? 3 : 2) ? kept : null;
  } catch {
    return null;
  }
};

export interface SagaDeps {
  game: Game;
  ui: Ui;
  life: Life;
  world: World;
  state: GameState;
  camera: CameraRig;
  colliders: ColliderIndex;
  input: Input;
  click(): void;
  met(id: PersonId): void;
  /** Over the island in the dark, with the guards after her. */
  chase?: Chase;
  /** Tuesday in the fog, all of it: see src/fog/scene.ts. */
  fog?: () => Scene;
  /** After somebody with a lantern. */
  follow?: Follow;
  /** Somebody at the mark of the keel before her. */
  strand?: Strand;
  /** Draws what the camera sees now, and hands over the picture. */
  view(): HTMLCanvasElement;
  /** Nobody is talking to her, and no music that matters is on. */
  quiet(): boolean;
}

/** What the week needs of src/chase. */
export interface Chase {
  readonly state: 'idle' | 'running' | 'caught' | 'there';
  readonly held: { x: number; y: number; z: number } | null;
  start(run: { to: THREE.Vector3; heat: 0 | 1; radius: number }): void;
  /** A moment in it is due that has to be staged. `scene` runs it, and she goes on from there. */
  readonly turn: string | null;
  scene(stage: Stage, ui: Ui, clock: { dt: number }): Scene;
  /** After she has been caught: she is somewhere she can start from again, and it is a little easier. */
  again(): void;
  stop(): void;
}

const everyone: readonly { id: AnyId; called: string }[] = [...people, ...guests];
const called = (id: AnyId) => everyone.find((p) => p.id === id)!.called;
/** Which way round a face the lens may stand, best first. */
const AROUND = [0.24, -0.24, 0.5, -0.5, 0, 0.8, -0.8];
const AROUND_FIRE = [0.85, -0.85, 0.65, -0.65, 1.05, -1.05];
const isGuest = (id: AnyId) => guests.some((g) => g.id === id);
/** The view is drawn over in the next frame, so what is to be kept of it is copied. */
function copy(view: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  [c.width, c.height] = [view.width, view.height];
  c.getContext('2d')!.drawImage(view, 0, 0);
  return c;
}
/** The dead of night, and how far up the road he is by the time she is out. */
const LATE = 0.955;
const AHEAD = 24;
/** Metres from him at which she has lost him. */
const ASTRAY = 110;
const read = (l: StoryLine) => l.hold ?? 1.7 + l.text.length * 0.052;

/** The cell window's bars (src/world/hold.ts): metres outside the place where she stands at it, and metres from one to the next. */
const BARS = { out: 0.925, apart: 0.135 };

/** How each feeling looks on the face of somebody being told of it, and how much of it. */
const GRAVE: [Mood, number] = ['worried', 0.42];
const CATCHES: Record<Mood, [Mood, number] | null> = {
  calm: null,
  warm: ['warm', 0.7],
  worried: ['worried', 0.6],
  afraid: ['worried', 0.95],
  angry: ['shut', 0.55],
  grieving: ['worried', 0.75],
  lying: null,
  shut: ['worried', 0.4],
};

/** Plays the week, day by day, from src/story/saga.ts. */
export class Saga {
  private kept: WeekSave;
  private card: HTMLElement;
  private overhear: Overhear;
  private houses: HTMLElement;
  private skip: HTMLElement;
  private offered = false;
  /** Whose line is up: they are looked at, and the other one listens. */
  private speaker: 'her' | 'them' = 'them';
  /** Who that is, when it is not the one she came to talk to. */
  private voice: AnyId | null = null;
  private her = new THREE.Vector3();
  private them = new THREE.Vector3();
  private side = new THREE.Vector3();

  constructor(private ctx: Ctx, private deps: SagaDeps, private chapters: readonly Chapter[], private endings: { staying: StoryLine[]; leaving: StoryLine[]; boards?: StoryLine[]; list?: { title: string; rows: { house: string; line: string | If }[]; end: string } }, private clues: readonly Clue[] = []) {
    this.glass = new TaleGlass(deps.ui.root, (of) => ctx.events.emit('saga:tale', { of }));
    this.kept = loadWeek(ctx.seed) ?? { v: 2, day: 0, step: 0, marks: [], done: false };
    this.card = document.createElement('div');
    this.card.className = 'day-card';
    this.card.innerHTML = '<span></span><b></b><em lang="ga"></em><div class="won"></div>';
    this.houses = document.createElement('div');
    this.houses.className = 'eight';
    this.skip = document.createElement('div');
    this.skip.className = 'walks';
    this.skip.innerHTML = '<button class="walk-there"></button><button class="skip-walk"><kbd>G</kbd> Skip the walk</button>';
    [this.walkThere] = this.skip.querySelectorAll('button');
    this.skip.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      b?.blur();
      if (b) b === this.walkThere ? this.stroll() : this.jump();
    });
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey) return;
      if (e.code === 'KeyG') this.jump();
      if (e.code === 'KeyT') this.stroll();
    });
    deps.ui.root.append(this.card, this.skip, this.houses);
    // Under what she has to do, however many lines that takes.
    const goal = deps.ui.root.querySelector<HTMLElement>('.waypoint');
    if (goal) new ResizeObserver(() => this.skip.style.setProperty('--goal', `${goal.offsetHeight}px`)).observe(goal);
    ctx.events.on('folk:say', ({ who }) => !isGuest(who) && this.greeted(who as PersonId));
    const { game, ui, state } = deps;
    this.overhear = new Overhear(ctx, {
      root: ui.root, state, camera: deps.camera.camera, called,
      now: () => {
        const day = this.chapters[this.kept.day];
        return !day || this.kept.done || !game.free || !game.task || state.hiding || state.lockup || state.player.boat || deps.chase?.state === 'running' ? null : { day, step: this.kept.step, marks: this.kept.marks };
      },
      idle: deps.quiet, taken: () => state.cinematic || ui.speaking || ui.reading,
      goal: () => game.task?.at() ?? null, kept: () => this.save(),
    });
    deps.life.people?.gossip?.(this.overhear);
  }

  /** On the island afterwards she counts them, as the county man did. */
  private greeted(who: PersonId): void {
    const { game, ui } = this.deps;
    if (!this.kept.done || !game.task || !EVERYBODY.includes(who) || this.kept.marks.includes(`met:${who}`)) return;
    this.kept.marks.push(`met:${who}`);
    this.save();
    const met = this.met;
    if (met < EVERYBODY.length) {
      game.task.text = this.counting;
      return;
    }
    game.task = null;
    game.director.run((function* (): Scene {
      yield () => !ui.speaking;
      yield 0.8;
      ui.say([{ who: HER, text: "That's eight. I counted.", hold: 4 }]);
      yield () => !ui.speaking;
      yield 1;
      ui.toast('The race, the pitch, the boats: they are all in the menu, any day', 6);
    })());
  }

  /** What she did and said, for whoever remembers it. */
  get marks(): readonly string[] {
    return this.kept.marks;
  }

  private get met(): number {
    return EVERYBODY.filter((id) => this.kept.marks.includes(`met:${id}`)).length;
  }

  private get counting(): string {
    return `Say good morning to everybody, ${this.met} of ${EVERYBODY.length}`;
  }

  /** Whoever is nearest that she has not said it to. */
  private readonly nextToGreet = (): THREE.Vector3 | null => {
    const from = this.deps.state.player.position;
    let best: THREE.Vector3 | null = null;
    let least = Infinity;
    for (const p of this.deps.life.people?.list ?? []) {
      if (!p.here || this.kept.marks.includes(`met:${p.id}`)) continue;
      const far = p.position.distanceToSquared(from);
      if (far < least) [least, best] = [far, p.position];
    }
    return best;
  };

  /** What the title says about it: the day she is on, or null before the first. */
  /** What has happened up to now, and what is next, for whoever comes back to it. */
  get sofar(): { sofar: string; next: string } {
    return recap(this.chapters, this.kept.day, this.kept.step);
  }

  /** Who the next thing in the story is to be heard from. */
  get awaited(): AnyId | null {
    const next = this.kept.done || !this.deps.state.week ? undefined : this.chapters[this.kept.day]?.steps.slice(this.kept.step).find((s) => s.do !== 'gather');
    return next?.do === 'talk' ? next.to : null;
  }

  get at(): string | null {
    const { day, step, done } = this.kept;
    const name = this.chapters[day]?.day ?? '';
    return done ? 'done' : day || step ? ENGLISH[name] ?? name : null;
  }

  /** Tuesday evening to Friday morning, by itself: from the title, and kept apart from the week. */
  solve(): void {
    this.alone = true;
    this.chapters = caseAlone(this.chapters);
    this.kept = loadWeek(this.ctx.seed, true) ?? { v: 3, day: 0, step: 0, marks: [], done: false };
    if (this.kept.done || !this.chapters[this.kept.day]) this.kept = { v: 3, day: 0, step: 0, marks: [], done: false };
    this.deps.state.christmas = this.deps.state.wrenDay = false;
    this.deps.game.depart();
    this.deps.game.director.run(this.week());
  }
  private alone = false;

  begin(fresh: boolean): void {
    if (fresh) this.kept = { v: this.alone ? 3 : 2, day: 0, step: 0, marks: [], done: false };
    // The week has its own time of year, with a corncrake in it. Christmas is for the open island and its own evening.
    this.deps.state.christmas = this.deps.state.wrenDay = false;
    this.deps.game.depart();
    this.deps.game.director.run(this.kept.done ? this.home() : this.week());
  }

  /** The week so far, as letters for an address. Nothing when there is none, or it is only the case. */
  get code(): string | null {
    return this.alone || !this.at ? null : pack(this.kept);
  }

  /** The days that can be gone back to, and where she is now. */
  get daysSeen(): { day: number; name: string; title: string; now: boolean }[] {
    if (this.alone || !this.at) return [];
    const { kept } = this;
    const far = kept.done ? this.chapters.length - 1 : Math.max(kept.far ?? 0, kept.day);
    return this.chapters
      .map((c, day) => ({ day, name: ENGLISH[c.day] ?? c.day, title: c.title, now: !kept.done && day === kept.day }))
      .filter(({ day }) => day <= far && !(this.chapters[day].id === 'road' && !this.deps.world.travel));
  }
  /** Where she was before she went back, if that was further on. */
  private get ahead(): WeekSave | null {
    try {
      const was = JSON.parse(localStorage.getItem(AGO + this.ctx.seed) ?? 'null') as WeekSave | null;
      return was?.v === 2 && !this.alone && reach(was) > reach(this.kept) ? was : null;
    } catch {
      return null;
    }
  }
  get further(): string | null {
    const was = this.ahead;
    return was && (was.done ? 'the end of the week' : ENGLISH[this.chapters[was.day]?.day] ?? null);
  }
  /** To the morning of a day she has already seen, or with nothing given to where she was before that. The page is opened again after it. */
  goBack(day?: number): void {
    const was = this.ahead;
    if (day === undefined) {
      if (was) storeWeek(this.ctx.seed, was);
      return;
    }
    const { kept } = this;
    try {
      if (!was) localStorage.setItem(AGO + this.ctx.seed, JSON.stringify(kept));
    } catch { /* then there is only the way back */ }
    storeWeek(this.ctx.seed, {
      v: 2, day, step: 0, done: false, marks: marksBefore(kept, this.chapters, day), morn: kept.morn?.slice(0, day + 1),
      far: kept.done ? this.chapters.length - 1 : Math.max(kept.far ?? 0, kept.day),
    });
  }

  forget(): void {
    this.kept = { v: 2, day: 0, step: 0, marks: [], done: false };
    this.save();
  }

  /** How many of the eight houses have a reason to stay by now. */
  get won(): number {
    const over = this.kept.done ? this.chapters : this.chapters.slice(0, this.kept.day);
    return HOUSES.filter((h) => over.some((c) => c.id === h.day)).length;
  }

  /** On a dark screen, before anything: who she is, what is being asked, and what she can do about it. */
  private *opening(lines = OPENING, houses = true, seen?: (n: number) => Scene): Scene {
    const { game, ui, input } = this.deps;
    const words = document.createElement('div');
    words.className = seen ? 'premise over' : 'premise';
    words.innerHTML = `${houses ? row(0) : ''}<p></p>`;
    ui.root.append(words);
    const p = words.querySelector('p')!;
    yield 0.4;
    for (const [n, text] of lines.entries()) {
      if (seen) yield* seen(n);
      p.textContent = text;
      words.classList.add('on');
      input.clear();
      const hold = 2 + text.length * 0.055;
      let left = hold;
      ui.onward();
      yield () => {
        left -= game.clock.dt;
        return left <= 0 || (left < hold - 0.7 && (input.take('use') || input.take('confirm') || input.take('jump')));
      };
      words.classList.remove('on');
      yield 0.55;
    }
    words.remove();
    input.clear();
  }

  /**
   * The same words over the island itself, in the evening: from out at sea, then along its houses, then at the door that is hers.
   * For the murder by itself: the houses, the far field from the air, and the foot of the wall where he will be lying.
   */
  private *overIsland(lines = OPENING): Scene {
    const { events } = this.ctx;
    const { game, world, ui, state, life } = this.deps;
    const { stage } = game;
    const { una, landing } = world.sites;
    const pier = game.spot('pier') ?? landing.position;
    const homes = (world.object?.userData.ruins as { kind: string; position: { x: number; z: number }; yaw: number }[] | undefined)?.find((r) => r.kind === 'village');
    const field = lines === CASE_OPENING ? world.sites.farField : undefined;
    if ((world.where ?? 'island') !== 'island' || !una || !homes) return yield* this.opening(lines, !this.alone);
    game.openDay(field ? 0.735 : 0.755, 0);
    // As they left it: lived in, and with no smoke yet from the one that is hers.
    this.dress();
    world.leave?.('week', true);
    world.look?.(field ? 'ember' : 'gold', 0);
    ui.quiet(true);
    const out = this.seaward(pier);
    const [ox, oz] = [Math.sin(out), Math.cos(out)];
    const wide = innerWidth < innerHeight ? 1.3 : 1;
    const above = (p: THREE.Vector3, up: number) => (p.y = Math.max(world.heightAt(p.x, p.z), state.tide) + up);
    const heart = new THREE.Vector3(homes.position.x, 0, homes.position.z);
    heart.y = world.heightAt(heart.x, heart.z);
    const shots: ((t: number, position: THREE.Vector3, target: THREE.Vector3) => number)[] = [
      (t, position, target) => {
        position.set(pier.x + ox * (190 - t * 4), 0, pier.z + oz * (190 - t * 4));
        above(position, 9);
        target.copy(heart).setY(heart.y + 22);
        return 50 * wide;
      },
      (t, position, target) => {
        const a = homes.yaw + 0.5 - t * 0.03;
        position.set(heart.x + Math.sin(a) * 31, 0, heart.z + Math.cos(a) * 31);
        position.y = Math.max(world.heightAt(position.x, position.z), heart.y) + 5;
        target.copy(heart).setY(heart.y + 0.6);
        return 42 * wide;
      },
      (t, position, target) => {
        const far = 8.5 - 4.2 * smooth(clamp(t / 11));
        const a = una.yaw + 0.26 - t * 0.012;
        position.set(una.position.x + Math.sin(a) * far, 0, una.position.z + Math.cos(a) * far);
        position.y = Math.max(una.position.y, world.heightAt(position.x, position.z)) + 1.55;
        target.copy(una.position).setY(una.position.y + 1.45);
        return 40 * wide;
      },
    ];
    const over = ({ body, position: gate, yaw }: NonNullable<typeof world.sites.farField>): typeof shots => [
      (t, position, target) => {
        const a = yaw + 2.5 + t * 0.03;
        position.set(body.x + Math.sin(a) * 38, 0, body.z + Math.cos(a) * 38);
        position.y = Math.max(world.heightAt(position.x, position.z), body.y) + 15;
        target.copy(gate).lerp(body, 0.5).setY(body.y);
        return 44 * wide;
      },
      // Two men at the wall, dark against the sea.
      (t, position, target) => {
        const away = Math.atan2(gate.x - body.x, gate.z - body.z);
        const far = 7.4 - 1.1 * smooth(clamp(t / 8));
        position.set(body.x + Math.sin(away) * far, 0, body.z + Math.cos(away) * far);
        position.y = world.heightAt(position.x, position.z) + 1.05;
        target.copy(body).setY(body.y + 1.3);
        return 36 * wide;
      },
    ];
    const pair = (): void => {
      if (!field) return;
      const { body, position: gate } = field;
      const away = Math.atan2(gate.x - body.x, gate.z - body.z);
      const by = (side: number) => {
        const at = new THREE.Vector3(body.x + Math.sin(away) * 1.5 + Math.cos(away) * side, 0, body.z + Math.cos(away) * 1.5 - Math.sin(away) * side);
        return at.setY(world.heightAt(at.x, at.z));
      };
      const [a, b] = [by(-0.72), by(0.72)];
      life.people?.gather?.([
        { id: 'manus', at: a, yaw: Math.atan2(b.x - a.x, b.z - a.z), pose: 'stand' },
        { id: 'condy', at: b, yaw: Math.atan2(a.x - b.x, a.z - b.z), pose: 'stand' },
      ], true);
    };
    const light = (on: boolean) => (this.lamplit = this.byFire = on);
    let dusk: (() => void) | undefined;
    if (field) {
      shots.shift();
      shots.splice(1, 1, ...over(field));
      pair();
    }
    if (world.sites.farField?.lies) {
      // Nothing of him but his stick, and the stones that are off the wall.
      const { body, position: gate, lies: { stick } } = world.sites.farField;
      const out = Math.atan2(gate.x - body.x, gate.z - body.z);
      shots.push((t, position, target) => {
        const far = 4.6 - 1.7 * smooth(clamp(t / 9));
        const a = out + 0.34 - t * 0.02;
        position.set(stick.x + Math.sin(a) * far, 0, stick.z + Math.cos(a) * far);
        position.y = Math.max(world.heightAt(position.x, position.z), body.y) + 1.05;
        target.copy(stick).lerp(body, wide > 1 ? 0.08 : 0.35).setY(stick.y);
        return 40 * wide;
      });
      dusk = () => {
        if (field) life.people?.gather?.(null, true);
        game.weather.day = 0.83;
        world.look?.('ember', 0);
        world.farField?.('found');
        this.lit.set(stick.x + Math.sin(out - 0.8) * 1.5, stick.y + 0.7, stick.z + Math.cos(out - 0.8) * 1.5);
        light(true);
      };
    }
    lines = lines.slice(0, shots.length);
    yield 0.6;
    this.lit.set(una.position.x + Math.sin(una.yaw - 0.35) * 1.05, una.position.y + 1.75, una.position.z + Math.cos(una.yaw - 0.35) * 1.05);
    yield* this.opening(lines, false, function* (n) {
      if (n) yield* stage.fade(1, 0.35);
      // As if by a lantern: enough to see the county's notice by, on the boards.
      light(n === 2 && !field);
      if (field) events.emit('saga:beat', { of: (['eight', 'hill', 'men', 'stick'] as const)[n], position: field.body.clone() });
      if (n === 3) dusk?.();
      stage.camera.play(shots[n]);
      yield 0.2;
      yield* stage.fade(0, n ? 0.6 : 1.4);
    });
    yield* stage.fade(1, 0.7);
    light(false);
    if (dusk) world.farField?.('before');
    if (field) life.people?.gather?.(null, true);
    stage.camera.release(0);
    ui.quiet(false);
  }

  /** For the instructions: what has happened, for somebody who has lost the thread of it, and what is to be done next. */
  get where(): string {
    const task = this.now?.task;
    return `${soFar[this.chapter.replace('before-', '')] ?? ''}${task ? ` Now: ${task}.` : ''}`.trim();
  }

  /** For the pause menu, while the week is under way. */
  get now(): { day: string; sofar: string; task: string; go: (() => void) | null; homes: string } | null {
    const { game, state } = this.deps;
    const c = this.chapters[this.kept.day];
    if (!game.days || this.kept.done || !c) return null;
    return { day: ENGLISH[c.day] ?? c.day, sofar: this.sofar.sofar, task: game.task?.text || this.sofar.next, go: this.shortcut, homes: (state.grave || this.pages.length ? casebook(this.pages) : '') + (this.alone ? '' : homes(new Set(this.chapters.slice(0, this.kept.day).map((d) => d.id)))) };
  }

  /** Sets her down where she is going, if it is far and nothing stands in the way of it. */
  private get shortcut(): (() => void) | null {
    const { game, state } = this.deps;
    const at = game.task?.at();
    const far = !!at && at.distanceTo(state.player.position) > 25;
    return far && game.free && !state.player.boat && !state.lockup && this.deps.chase?.state !== 'running' ? () => game.director.run(this.skipTo(at!.clone())) : null;
  }

  private walkThere!: HTMLButtonElement;
  private strolling: boolean | null = null;
  private rowing = false;
  private walkable = false;
  /** Off she goes by herself, or stops. */
  private stroll(): void {
    const { game } = this.deps;
    if (game.autoWalk.on) game.autoWalk.stop();
    else if (this.walkable && game.task) game.autoWalk.start(game.task);
  }
  private jump(): void {
    if (!this.offered) return;
    this.shortcut?.();
  }

  /** Something she could let go by: a game, a chase, or somebody to be followed or found. */
  get passable(): string | null {
    const { chase, follow, game } = this.deps;
    if (!this.deps.state.week || this.kept.done || this.passing) return null;
    if (chase?.state === 'running') return 'Get me past the guards';
    if (follow?.state === 'running') return 'Skip to the end of the road';
    if (game.ordeal?.active) return 'Get us through this';
    const step = this.chapters[this.kept.day]?.steps[this.kept.step];
    if (step?.do === 'play' && this.playing) return 'Let this game go by';
    return null;
  }
  private passing = false;
  /** Whether the game of this step is being asked for or played. */
  private playing = false;
  pass(): void {
    if (!this.passable) return;
    this.passing = true;
    const { game } = this.deps;
    if (this.playing) game.pastimes.find((p) => p.sport.active)?.sport.stop();
    else if (game.ordeal?.active) {
      game.ordeal.stop();
      this.passing = false;
    }
  }

  /** Every frame. */
  update(): void {
    const { game, state, ui, input } = this.deps;
    this.overhear.update(game.clock.dt);
    // Nobody looking for a lost child has anything to say about the trees.
    if (this.grave() || (this.kept.day === 7 && this.kept.step > 5 && this.kept.step < 10)) game.asideHush();
    const called = this.visitor?.calls(game.free && !ui.speaking && this.deps.quiet());
    if (called) ui.say(called);
    const at = game.task?.at();
    const { position } = state.player;
    const away = at ? Math.hypot(at.x - position.x, at.z - position.z) : 0;
    const may = !!at && game.free && this.deps.chase?.state !== 'running' && !ui.reading && !state.inside && !state.player.riding;
    const { boat } = state.player;
    const on = may && !boat && away > FAR;
    const near = may && (game.autoWalk.on || (state.lockup ? !ui.promptNow && away > 0.5 : away > (this.walkable && !ui.promptNow ? 2.2 : 3)));
    if (near !== this.walkable) {
      this.walkable = near;
      this.skip.classList.toggle('on', near);
    }
    // The arrows on a gamepad: down for her to walk, and right to skip it.
    if (input.take('walk')) this.stroll();
    if (input.take('skip')) this.jump();
    if (this.strolling !== game.autoWalk.on || this.rowing !== !!boat) {
      this.strolling = game.autoWalk.on;
      this.rowing = !!boat;
      this.walkThere.innerHTML = `<kbd>T</kbd> ${this.strolling ? 'Stop' : boat ? 'Row for me' : 'Walk for me'}`;
      this.walkThere.classList.toggle('now', this.strolling);
    }
    if (on === this.offered) return;
    this.offered = game.canSkip = on;
    this.skip.classList.toggle('far', on);
  }

  /** Sets her down a few steps from somewhere, facing it, wherever there is room to stand. */
  private nearby(at: THREE.Vector3): void {
    const { world, colliders, state } = this.deps;
    let best = at;
    let least = Infinity;
    // Under a hill, so not to be set down on: at the mouth of it instead, to walk in.
    const cave = world.where === 'mainland' && at.x < MAG.x1 && at.z < MAG.z1 && at.x > MAG.x0;
    if (cave) best = new THREE.Vector3(-210, world.heightAt(-210, -546), -546);
    for (let i = 0; i < 24 && !cave; i++) {
      const far = 3.6 + Math.floor(i / 12) * 4;
      const a = (i / 12) * Math.PI * 2;
      const p = new THREE.Vector3(at.x + Math.sin(a) * far, 0, at.z + Math.cos(a) * far);
      p.y = world.heightAt(p.x, p.z);
      const worth = Math.abs(p.y - at.y) + (colliders.blocks(p.x, p.y + 0.9, p.z, 0.5) ? 40 : 0) + (p.y < state.tide + 0.4 ? 60 : 0) + i * 0.01;
      if (worth < least) [least, best] = [worth, p];
    }
    this.deps.game.stage.place(best, Math.atan2(at.x - best.x, at.z - best.z));
  }

  private *skipTo(at: THREE.Vector3): Scene {
    const { stage } = this.deps.game;
    stage.cinematic(true);
    yield* stage.fade(1, 0.5);
    this.nearby(at);
    stage.camera.release(0);
    stage.camera.behindPlayer();
    stage.cinematic(false);
    yield* stage.fade(0, 0.8);
  }

  /** Cuts a walk she has only just made the other way, so that there are `left` metres of it to go. */
  private *shorten(at: THREE.Vector3, left: number): Scene {
    const { game, life, state } = this.deps;
    const { stage } = game;
    const { position } = state.player;
    let waited = 0;
    yield () => game.free || (waited += game.clock.dt) > 3;
    if (!game.free || !life.way || state.player.riding || state.player.boat || position.distanceTo(at) < left * 1.6) return;
    if (stage.dark < 1) yield* stage.fade(1, 0.5);
    this.setOnTheWay(at, left);
    yield* stage.fade(0, 0.8);
  }

  /** Puts her down on the way to `at`, facing along it, with `left` metres to go. */
  private setOnTheWay(at: THREE.Vector3, left: number): void {
    const { game, life, state, colliders, world } = this.deps;
    const { stage } = game;
    const { position } = state.player;
    // Behind the kerb of the old tomb there is only the hill of it, and the way there goes in at the back.
    const hill = world.where === 'mainland' ? undefined : world.sites.tomb?.chamber;
    const buried = (x: number, z: number) => !!hill && Math.hypot(x - hill.x, z - hill.z) < 17;
    const free = (x: number, y: number, z: number) => y >= state.tide + 0.4 && !buried(x, z) && !colliders.blocks(x, y + 0.9, z, 0.6);
    if (left <= 5 && hill && Math.hypot(at.x - hill.x, at.z - hill.z) < 24) {
      // Beside them, on the side away from it.
      const out = Math.atan2(at.x - hill.x, at.z - hill.z);
      for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
        const [x, z] = [at.x + Math.sin(out + turn) * 4, at.z + Math.cos(out + turn) * 4];
        const y = world.heightAt(x, z);
        if (Math.abs(y - at.y) > 1.2 || !free(x, y, z)) continue;
        stage.place(new THREE.Vector3(x, y, z), Math.atan2(at.x - x, at.z - z));
        stage.camera.release(0);
        stage.camera.behindPlayer();
        return;
      }
    }
    const flow = life.way?.(at.clone());
    if (!flow) return;
    flow.grow(1e6);
    const path = flow.path(position.x, position.z);
    let [x, z, gone] = [at.x, at.z, 0];
    for (let i = path.length - 1; i > 0; i--) {
      const q = path[i];
      gone += Math.hypot(q.x - x, q.z - z);
      ({ x, z } = q);
      const y = world.heightAt(x, z);
      if (gone < left || !free(x, y, z)) continue;
      const on = path[Math.min(i + 3, path.length - 1)];
      stage.place(new THREE.Vector3(x, y, z), Math.atan2(on.x - x, on.z - z));
      stage.camera.release(0);
      stage.camera.behindPlayer();
      break;
    }
  }

  /** Whoever comes back to a day part of the way through it does not have to cross the island, or climb Slieve League, a second time. */
  private pickUp(c: Chapter): void {
    const { game, state, world } = this.deps;
    const { player } = state;
    const next = c.steps.slice(this.kept.step).find((s) => s.do === 'talk' || s.do === 'go' || s.do === 'play' || s.do === 'search');
    if (!next || this.kept.step === 0) return;
    // Over there whoever is next is still where they were, until they are gathered. The scene has put her in the right place already.
    if (world.where === 'mainland' && c.steps[this.kept.step].do === 'gather') return;
    // Whoever is brought somewhere first is not there yet.
    const ahead = c.steps.slice(this.kept.step, c.steps.indexOf(next)).find((s) => s.do === 'gather' && next.do === 'talk' && next.to in s.who);
    const at = ahead?.do === 'gather' ? game.spot(ahead.at)
      : next.do === 'talk' ? this.body(next.to)?.position
      : next.do === 'play' ? game.pastimes.find((p) => p.id === (next.id === 'match' ? 'pitch' : next.id))?.position
      : next.do === 'go' ? this.body(next.to as AnyId)?.position ?? game.spot(next.to)
      : game.spot(next.at);
    if (!at || Math.hypot(at.x - player.position.x, at.z - player.position.z) < 90) return;
    // Where she had already been standing when it was left, she is standing still.
    const place = (s: Step | undefined) => (s?.do === 'go' ? s.to : s?.do === 'search' || s?.do === 'gather' ? s.at : null);
    const was = c.steps.slice(0, this.kept.step).reverse().find((s) => s.do === 'go' || s.do === 'search');
    if (world.where !== 'mainland') return this.setOnTheWay(at, was && place(was) === place(ahead ?? c.steps.slice(0, this.kept.step).reverse().find((s) => s.do === 'gather')) ? 5 : 45);
    // Along the cliffs there is the one path, and this is the last bend of it.
    const climb = world.mainland?.climb;
    const bend = climb?.slice().reverse().find((p) => p.distanceTo(at) > 18);
    if (!bend || climb![climb!.length - 1].distanceTo(at) > 25) return;
    game.stage.place(new THREE.Vector3(bend.x, world.heightAt(bend.x, bend.z), bend.z), Math.atan2(at.x - bend.x, at.z - bend.z));
    game.stage.camera.behindPlayer();
  }

  /** Puts her on the path along Slieve League, facing on, with `left` metres of it to go. */
  private setOnTheClimb(left: number): void {
    const { game, world } = this.deps;
    const climb = world.mainland?.climb;
    if (!climb) return;
    let gone = 0;
    for (let i = climb.length - 1; i > 0; i--) {
      gone += climb[i].distanceTo(climb[i - 1]);
      if (gone < left) continue;
      const [a, b] = [climb[i - 1], climb[i]];
      game.stage.place(new THREE.Vector3(a.x, world.heightAt(a.x, a.z), a.z), Math.atan2(b.x - a.x, b.z - a.z));
      return;
    }
  }

  private save(): void {
    try {
      localStorage.setItem((this.alone ? CASE : KEY) + this.ctx.seed, JSON.stringify(this.kept));
      localStorage.setItem('skerrylight:last', JSON.stringify(this.ctx.seed));
    } catch { /* storage is off: the week has to be done in one go */ }
  }

  /** Sorcha's boat: tarred once Wednesday's canvas is held, and named once she has named it. */
  private boat(): void {
    const day = this.chapters.findIndex((c) => c.id === 'boat');
    const { kept } = this;
    const held = this.chapters[day]?.steps.findIndex((s) => s.do === 'go' && s.to === 'hull') ?? 0;
    tarred.value = day >= 0 && (kept.done || kept.day > day || (kept.day === day && kept.step > held)) ? DONE : BARE;
    christen(['Una', 'Dan Coyle', 'Better Late'][['boat-una', 'boat-dan', 'boat-late'].findIndex((m) => kept.marks.includes(m))] ?? '');
  }
  /** What the days so far have left behind them. */
  private dress(): void {
    this.deps.game.days = [this.kept.done ? this.chapters.length : this.kept.day, this.chapters.length];
    if (this.chapter !== 'run') this.deps.state.hiding = false;
    this.boat();
    this.deps.state.grave = !this.kept.done && (this.alone || ['field', 'run'].includes(this.chapter));
    // Sound goes by the day of the week, and Thursday and Friday have two chapters each.
    this.deps.state.weekDay = this.kept.done ? 8 : ({ road: 0, home: 1, 'before-home': 1, flock: 2, 'before-flock': 2, boat: 3, 'before-boat': 3, field: 4, run: 4, match: 5, balor: 5, gale: 6, bignight: 7 } as Record<string, number>)[this.chapters[this.kept.day]?.id] ?? this.kept.day;
    this.chapters.forEach((c, i) => c.leaves && this.deps.world.leave?.(c.leaves, i < this.kept.day || this.kept.done));
    // By itself it is Thursday from the first: the flags of Friday and the lanterns of Sunday are still to come, whatever the title had up.
    if (this.alone) {
      for (const what of ['flock', 'boats'] as const) this.deps.world.leave?.(what, true);
      for (const what of ['colours', 'fire', 'light', 'music'] as const) this.deps.world.leave?.(what, false);
    }
    // Her own fire is lit before she looks back at it.
const home = this.chapters[this.kept.day]?.id === 'home' ? this.chapters[this.kept.day].steps.findIndex((s) => s.do === 'go' && s.to === 'bench') : -1;
    const lit = home >= 0 && (this.kept.step > home || (this.kept.step === home && this.kept.marks.includes('boards')));
    if (this.alone || lit) this.deps.world.leave?.('smoke', true);
    const gale = this.chapters.findIndex((c) => c.id === 'gale');
    if (gale === this.kept.day && this.kept.step > this.chapters[gale].steps.findIndex((s) => s.do === 'go' && s.to === 'pier')) this.deps.world.leave?.('light', true);
    // The flags went up while the match was on.
    const match = this.chapters.findIndex((c) => c.id === 'match');
    if (match === this.kept.day && this.kept.step > this.chapters[match].steps.findIndex((s) => s.do === 'play')) this.deps.world.leave?.('colours', true);
    if (this.strayed) {
      this.strayed = false;
      this.deps.life.people?.ewe?.stray(null);
    }
    this.deps.life.people?.scarf?.(this.kept.marks.includes('grainne-go') && (this.kept.done || this.chapter === 'bignight'));
    const { world } = this.deps;
    const case_ = this.chapters.findIndex((c) => c.id === 'field');
    const { day, step, done } = this.kept;
    const past = done || day > case_ + 1;
    // (he is not brought home, and carried up the hill, until the last morning)
    const buried = (this.deps.state.buried = past && !this.alone && (done || this.chapter === 'bignight'));
    world.farField?.(past ? (buried ? 'buried' : 'after') : day < case_ || (day === case_ && step < 1) ? 'before' : 'found');
    if (!past) for (const c of this.pages) if (['stick', 'moss', 'raddle', 'docket', 'keel'].includes(c.id)) world.taken?.(c.id as 'keel');
    const been = this.chapter === 'run' && step > this.chapters[day].steps.findIndex((s) => s.do === 'scene' && s.id === 'strand');
    world.rubbed?.(been ? 1 : 0);
    const { knots } = this.deps.follow ?? {};
    const after = done || day >= (this.alone ? 1 : 2);
    knots?.gate(after);
    if (after && !(this.chapter === 'flock' && step < 1)) knots?.tie(ALONG);
    world.condy?.(!done && ['flock', 'before-flock', 'field', 'run'].includes(this.chapter));
  }

  /* ---------------------------------------------------------------- the days */

  private *week(): Scene {
    const { kept } = this;
    this.resumed = kept.day > 0 || kept.step > 0;
    while (kept.day < this.chapters.length) {
      if (this.chapters[kept.day].id === 'road' && !this.deps.world.travel) {
        kept.day += 1;
        continue;
      }
      yield* this.dayOf(this.chapters[kept.day]);
      if (this.chapters[kept.day].id === 'run') yield* this.verdict();
      kept.day += 1;
      kept.step = 0;
      this.save();
    }
    if (this.alone) {
      kept.done = true;
      this.save();
      location.reload();
      return yield 60;
    }
    // Nobody has a race on while the last of it is told.
    this.deps.state.grave = true;
    yield* this.mornings();
    this.deps.life.away?.(false);
    this.deps.state.grave = false;
    kept.done = true;
    this.save();
    yield* this.home();
  }

  /** She had been at it before this page was opened. */
  private resumed = false;

  private *dayOf(c: Chapter): Scene {
    const { game, ui } = this.deps;
    if (this.kept.step === 0) (this.kept.morn ??= [])[this.kept.day] = this.kept.marks.length;
    const { stage } = game;
    game.task = null;
    stage.cinematic(true);
    yield* stage.fade(1, 1);
    if (this.alone && this.kept.day === 0 && this.kept.step === 0) yield* this.overIsland(CASE_OPENING);
    // Every day but the first is on the island. What is under way on the mainland goes on there.
    const first = c.id === 'road' && this.kept.step === 0;
    if (first) yield* this.overIsland();
    yield* this.deps.game.travel(c.id === 'road' ? 'mainland' : 'island', first ? this.opening(CROSSING) : undefined);
    game.openDay(this.slept(c, this.kept.step - 1) ? 0.272 : this.hourAfter(c, this.kept.step - 1), c.storm ?? 0);
    this.deps.world.look?.(this.skyAt(c, this.kept.step), 0);
    this.dress();
    ui.say([]);
    const [day, title, irish, won] = Array.from(this.card.children);
    // A morning says what the day before it did for the island.
    const fresh = this.kept.step === 0 ? wonOn(this.chapters[this.kept.day - 1]?.id) : [];
    won.innerHTML = c.id === 'road' || this.alone ? '' : `${row(this.won, fresh.length)}${fresh.map((h) => `<p><b>${h.name}</b> ${h.why}</p>`).join('')}`;
    // Somebody who comes back to it after a while is told where they were.
    const back = !this.resumed || fresh.length ? '' : this.alone ? soFar[c.id.replace('before-', '')] : this.sofar.sofar;
    this.resumed = false;
    if (back) won.innerHTML += `<p class="sofar">${back}</p>`;
    this.houses.innerHTML = this.alone ? '' : row(this.won);
    day.innerHTML = `<i lang="ga">${c.day}</i> ${ENGLISH[c.day] ?? ''}`;
    // The lettering's own capital H reads as a D: "The Road Dome".
    title.innerHTML = c.title.replace(/\bH/g, '<span class="plain">H</span>');
    title.setAttribute('aria-label', c.title);
    irish.textContent = c.irish;
    this.card.classList.add('on');
    const next = c.steps[this.kept.step];
    // Some days open on their own scene, which sees to where she is.
    const opens = next?.do === 'scene' && next.id !== 'gale' && next.id !== 'dawn' && next.id !== 'lamp';
    if (!opens) this.wake();
    // Taken up again part of the way through: whoever was brought together is there still.
    this.deps.life.people?.keep?.(next?.do === 'talk' ? next.to : null);
    this.deps.life.people?.gather?.(null);
    this.deps.state.asleep = null;
    this.due.clear();
    const before = c.steps.slice(0, this.kept.step);
    for (const s of before) if (s.do === 'gather') this.gather(s, true);
    this.keepParty(c, true);
    if (before.some((s) => s.do === 'scene' && s.id === 'gale')) game.weather.stormOverride = 0.95;
    yield 3.4 + fresh.length * 2 + (back ? 3.2 : 0);
    this.card.classList.remove('on');
    yield 0.7;
    const last = before.slice().reverse().find((s) => s.do === 'scene');
    const ran = before.slice().reverse().find((s) => s.do === 'chase');
    if (!opens && c.id === 'road' && last) {
      yield* this.scene(last.id, () => this.pickUp(c));
    }
    else if (!opens && last && (last.id === 'cell' || last.id === 'out' || last.id === 'strand') && !before.some((s) => s.do === 'accuse')) {
      // Left in the middle of the night: back behind the bars, or as far as she had got.
      yield* this.cell(last.id !== 'cell', ran?.do === 'chase' ? game.spot(ran.to) : null);
      for (const s of before) if (s.do === 'gather') this.gather(s, true);
    }
    else if (!opens) {
      const start = this.kept.step === 0 ? c.steps.find((s) => s.do !== 'gather') : undefined;
      if (start?.do === 'talk') yield* this.meanwhile(start.to);
      // The band has stopped, and nobody has gone home.
      if (last?.id === 'bignight') {
        this.horseshoe();
        game.weather.day = 0.82;
      } else this.pickUp(c);
      stage.camera.release(0);
      stage.camera.behindPlayer();
      stage.cinematic(false);
      yield* stage.fade(0, 1.4);
    }
    for (; this.kept.step < c.steps.length; this.kept.step++) {
      this.save();
      if (c.id === 'home') this.dress();
      // On the way somewhere it comes over slowly.
      if (c.id === 'run' || c.id === 'boat' || c.steps[this.kept.step]?.do === 'follow') this.deps.world.look?.(this.skyAt(c, this.kept.step), c.id === 'boat' ? 30 : 8);
      // Across a day the light moves on a little with everything she does.
      yield* this.play(c.steps[this.kept.step], c);
      this.easeFaces();
      if (!this.slept(c, this.kept.step) && !this.timed(c)) game.weather.day = Math.min(Math.max(game.weather.day, this.hourAfter(c, this.kept.step)), 1);
    }
    game.task = null;
  }

  /** Some days name their own hours, and keep to them. */
  private timed(c: Chapter): boolean {
    return c.steps.some((s) => s.do === 'gather' && s.hour !== undefined);
  }

  /** How late it is once this step is behind her. */
  private hourAfter(c: Chapter, step: number): number {
    return step < 0 || this.timed(c) ? c.hour : c.hour + (step / c.steps.length) * 0.1;
  }

  /** Friday night turns into Saturday morning at the old tomb, once this step is behind her. */
  private slept(c: Chapter, step: number): boolean {
    const dawn = c.steps.findIndex((s) => s.do === 'scene' && s.id === 'dawn');
    return dawn >= 0 && step >= dawn;
  }

  /** Wednesday goes red as Manus comes down to the landing. Thursday night has three of them: the rain on the lock-up, the moon she runs under, and what is there when it gets light. */
  private skyAt(c: Chapter, step: number): Look | null {
    if (this.slept(c, step - 1)) return 'pearl';
    if (c.id === 'boat') return step < c.steps.findIndex((s) => s.do === 'gather' && s.at === 'landing' && s.hour !== undefined) ? 'pearl' : 'ember';
    if (c.steps[step]?.do === 'follow') return 'lantern';
    if (c.id !== 'run') return SKIES[c.id] ?? null;
    const at = (d: Step['do']) => c.steps.findIndex((s) => s.do === d);
    // And when it is over, it is only a morning.
    const after = c.steps.findIndex((s) => s.do === 'gather' && s.at === 'farfield');
    return step < at('chase') - 1 ? 'cell' : step < at('accuse') - 1 ? 'hunted' : after < 0 || step < after ? 'iron' : 'gold';
  }

  /** Every morning starts at the pier house, looking up at the village. */
  private wake(): void {
    const { game, world } = this.deps;
    const at = game.porch;
    if (at) game.stage.place(new THREE.Vector3(at.position.x + Math.sin(at.yaw) * 7, 0, at.position.z + Math.cos(at.yaw) * 7).setY(at.position.y), at.yaw);
    else game.stage.place(world.sites.landing.position, world.sites.landing.yaw);
  }

  /** Metres that somebody stands off the middle of the picture. A phone held upright has no room for it. */
  private get aside(): number {
    return 0.55 * clamp(this.ctx.camera.aspect - 0.45);
  }

  /** The day opens on whoever it belongs to, at what they are at, before she has set out to them. */
  private *meanwhile(id: AnyId): Scene {
    const { game, state, world, input } = this.deps;
    const { stage } = game;
    const body = this.body(id);
    if (!body) return;
    const { position: p } = body;
    const turn = this.clearTurn(p, body.yaw, 4.6, [0.55, -0.55, 0.9, -0.9, 0.2, -0.2, 1.4, -1.4]);
    stage.camera.play((t, position, target) => {
      const a = body.yaw + turn + 0.045 * t * (turn > 0 ? -1 : 1);
      const far = 4.6 - 0.14 * t;
      position.set(p.x + Math.sin(a) * far, 0, p.z + Math.cos(a) * far);
      position.y = Math.max(p.y + 1.5, world.heightAt(position.x, position.z) + 0.9);
      // A little to one side of them, with the island in the rest of it.
      const aside = this.aside;
      target.set(p.x + Math.cos(a) * aside, p.y + 1.1, p.z - Math.sin(a) * aside);
      return 38;
    });
    input.clear();
    yield* stage.fade(0, 1.1);
    let t = 0;
    yield () => (t += game.clock.dt) > 5 || input.take('use') || input.take('confirm') || input.take('jump');
    yield* stage.fade(1, 0.6);
    // She starts out looking their way, unless there is a wall at her back.
    const her = state.player.position;
    const yaw = Math.atan2(p.x - her.x, p.z - her.z);
    const back = [1.5, 2.5, 3.5, 4.5].some((d) => this.deps.colliders.blocks(her.x - Math.sin(yaw) * d, her.y + 1.6, her.z - Math.cos(yaw) * d, 0.3));
    if (!back) stage.place(her.clone(), yaw);
    input.clear();
  }

  /** Which of `turns`, from `yaw`, gives the clearest view of somebody `far` metres off. The first is the one that is wanted. */
  private clearTurn(at: THREE.Vector3, yaw: number, far: number, turns: number[], past: THREE.Vector3[] = []): number {
    const { world, colliders } = this.deps;
    const cost = (turn: number) => {
      let n = 0.3 * turns.indexOf(turn);
      for (let d = 0.9; d < far + 0.6; d += 0.4) {
        const x = at.x + Math.sin(yaw + turn) * d;
        const z = at.z + Math.cos(yaw + turn) * d;
        if (colliders.blocks(x, at.y + 1, z, 0.15) || world.heightAt(x, z) > at.y + 1) n += 3;
        // Nor with somebody else's shoulder in the way.
        if (past.some((o) => Math.hypot(o.x - x, o.z - z) < 0.6)) n += 1;
      }
      return n;
    };
    return turns.reduce((best, a) => (cost(a) < cost(best) ? a : best));
  }

  /** Of these ways round somebody's face, the first with no pole growing out of their head. */
  private plainBehind(at: THREE.Vector3, yaw: number, turns: number[]): number {
    const { colliders } = this.deps;
    const poles = (turn: number) => {
      let n = 0;
      for (let d = 0.8; d < 12; d += 0.15)
        for (let side = -0.18; side < 0.19; side += 0.06) {
          const a = yaw + turn + Math.PI + side;
          if (colliders.blocks(at.x + Math.sin(a) * d, at.y + 1.6, at.z + Math.cos(a) * d, 0.08)) n++;
        }
      return n;
    };
    return turns.reduce((best, a) => (poles(a) < poles(best) ? a : best));
  }

  /** The week is over and the island is hers. */
  private *home(): Scene {
    const { game } = this.deps;
    const { stage } = game;
    stage.cinematic(true);
    yield* stage.fade(1, 1);
    game.openDay(0.4, 0);
    this.deps.world.look?.(null, 0);
    this.dress();
    game.finished = true;
    game.task = this.met < EVERYBODY.length ? { text: this.counting, at: this.nextToGreet } : null;
    this.deps.life.people?.gather?.(null);
    this.due.clear();
    this.wake();
    // Facing whoever is there to be said good morning to, once they are.
    yield 0.2;
    const { player } = this.deps.state;
    const near = game.task && this.nextToGreet();
    if (near) game.stage.place(player.position.clone(), Math.atan2(near.x - player.position.x, near.z - player.position.z));
    stage.camera.release(0);
    stage.camera.behindPlayer();
    stage.cinematic(false);
    yield* stage.fade(0, 1.5);
  }

  /* ---------------------------------------------------------------- one step */

  private *play(step: Step, day: Chapter): Scene {
    this.keepParty(day);
    switch (step.do) {
      case 'talk': return yield* this.talk(step);
      case 'go': return yield* this.go(step);
      case 'play': return yield* this.game(step, day);
      case 'read': {
        const { ui, input } = this.deps;
        input.releaseMouse();
        input.clear();
        if (step.hear) this.ctx.events.emit('saga:beat', { of: step.hear });
        yield ui.card({ title: step.title, text: step.body, look: step.look } as Parameters<Ui['card']>[0], 'paper');
        input.clear();
        return;
      }
      case 'gather': return step === this.welcomed ? undefined : yield* this.part(step);
      case 'scene': return yield* this.scene(step.id);
      case 'search': return yield* this.search(step);
      case 'question': return yield* this.question(step);
      case 'chase': return yield* this.chase(step);
      case 'follow': return yield* this.follow(step);
      case 'tape': return yield* this.tape(step);
      case 'accuse': return yield* this.accuse(step);
    }
  }

  private body(id: AnyId) {
    const { people: all } = this.deps.life;
    return all?.list.find((p) => p.id === id && p.here) ?? all?.guests?.find((p) => p.id === id && p.here);
  }

  private chosen(lines: StoryLine[] | If): StoryLine[] {
    if (Array.isArray(lines)) return lines;
    const mark = Object.keys(lines.marks).find((m) => this.kept.marks.includes(m));
    return mark ? lines.marks[mark] : lines.else;
  }

  /** The way to the sea from a place on the shore. */
  private seaward(from: THREE.Vector3): number {
    let [x, z] = [0, 0];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const deep = clamp(1.5 - this.deps.world.heightAt(from.x + Math.sin(a) * 45, from.z + Math.cos(a) * 45), 0, 3);
      x += Math.sin(a) * deep;
      z += Math.cos(a) * deep;
    }
    return Math.atan2(x, z);
  }
  /** The fire they are sitting round, if they are. */
  private hearth: THREE.Vector3 | null = null;
  private stool: THREE.Mesh | null = null;
  /** For this long the picture stays wide before it goes in to the faces. */
  private wide = 0;
  /** Something is open over the bottom half of the picture, so the face goes in the top of it. */
  private raised = false;
  /** How near the lens is to a face, 0..1, and how near it is going: somebody who feels something is looked at more closely. */
  private tight = 0;
  private closer = 0;
  /** Everybody is standing round, and anybody may speak: whoever does is seen from in front, and she is as well. */
  private round = false;
  /** Which way they faced when a place was found for the lens. */
  private seenYaw = 0;
  private seen: AnyId | 'her' | null = null;
  private slant = { turn: 0.24, far: 1 };

  /** Down on a stool across the fire from them. */
  private settle(fire: THREE.Vector3): void {
    const { state, world, game } = this.deps;
    const a = this.seaward(fire) + Math.PI;
    const x = fire.x + Math.sin(a) * 2;
    const z = fire.z + Math.cos(a) * 2;
    game.stage.place(new THREE.Vector3(x, world.heightAt(x, z), z), a + Math.PI);
    state.player.gesture = 'sit';
    this.side.set(Math.cos(a), 0, -Math.sin(a));
    this.stool ??= new THREE.Mesh(creepie(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    this.stool.castShadow = this.stool.receiveShadow = true;
    this.stool.position.copy(state.player.position);
    this.stool.visible = !onDriftLog(world.sites.braziers, this.stool.position);
    this.ctx.scene.add(this.stool);
  }

  /** Where the post office's bicycle is leaning, while it is. */
  private leant: THREE.Vector3 | null = null;
  private get bicycle() {
    return this.deps.game.pastimes.find((p) => p.id === 'bike')?.sport.prop;
  }

  /** In a half ring round the place, on the side with the most level ground, looking in. */
  private get chapter(): string {
    return this.chapters[this.kept.day]?.id ?? '';
  }

  /** The sky moves on to the hour and the weather a step asks for, while she gets on with it. */
  private *drift(hour: number, storm: number): Scene {
    const { weather, clock } = this.deps.game;
    const { chapter } = this;
    const from = weather.day;
    // The same hour is no time at all, not a whole day.
    const gap = (hour - from + 1) % 1;
    const far = gap > 0.95 ? 0 : gap;
    const wet = weather.stormOverride ?? 0;
    let t = 0;
    yield () => {
      t = Math.min(1, t + clock.dt / 45);
      if (this.chapter !== chapter) return true;
      weather.day = (from + far * t) % 1;
      weather.stormOverride = wet + (storm - wet) * t;
      return t >= 1;
    };
  }

  /** Places for five or more round a spot, some behind others, each of them on the level with nothing between them and the middle of it. */
  private crowd(mid: THREE.Vector3, who: readonly AnyId[]): { id: AnyId; at: THREE.Vector3; yaw: number }[] {
    const { world, colliders } = this.deps;
    const free: { at: THREE.Vector3; a: number; r: number }[] = [];
    for (let r = 2.3; r < 5.6; r += 0.55) {
      for (let i = 0; i < 28; i++) {
        const a = ((i + (r * 3) % 1) / 28) * Math.PI * 2;
        const at = new THREE.Vector3(mid.x + Math.sin(a) * r, 0, mid.z + Math.cos(a) * r);
        at.y = world.heightAt(at.x, at.z);
        if (Math.abs(at.y - mid.y) < 0.3 && !colliders.blocks(at.x, at.y + 0.35, at.z, 0.35) && !colliders.blocks(at.x, at.y + 1, at.z, 0.35)) free.push({ at, a, r });
      }
    }
    const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    let best: typeof free = [];
    let least = Infinity;
    for (const first of free) {
      if (first.r > 2.4) break;
      const taken = [first];
      let sum = 0;
      for (let n = 1; n < who.length; n++) {
        let next: (typeof free)[number] | null = null;
        let cost = Infinity;
        for (const c of free) {
          const worth = (c.r - 2.3) * 0.9 + turn(c.a, first.a) * 0.6;
          if (worth < cost && taken.every((o) => o.at.distanceTo(c.at) > 0.95 && turn(o.a, c.a) > 0.27)) [next, cost] = [c, worth];
        }
        if (!next) {
          sum += 20;
          continue;
        }
        taken.push(next);
        sum += cost;
      }
      if (sum < least) [least, best] = [sum, taken];
    }
    return best.map(({ at, a }, n) => ({ id: who[n], at, yaw: a + Math.PI }));
  }

  /** The last night: everybody is round her while she dances on the old door or plays the drum, with a gap for the picture to be taken from. */
  private lookOn(drum: boolean): void {
    const { world, colliders, state } = this.deps;
    const { position: mid, yaw } = state.player;
    // Metres to her left and in front of her. The small one gets the front, and an upright picture is so narrow that they stand behind her.
    // With the drum she has her back to the picture and the band is in front of her, so they are beyond the band.
    const places: [PersonId, number, number][] = drum
      ? [['tadhg', -1.1, 4.1], ['nora', 0.1, 4.6], ['delia', -2.1, 3.4], ['grainne', -2.9, 2.5], ['colm', 1.2, 4.5], ['ingrid', -0.5, 5.2], ['sorcha', 2.2, 4.0], ['packie', -1.8, 4.6]]
      : this.ctx.camera.aspect < 1
      ? [['tadhg', 0.95, -1.35], ['nora', -0.95, -1.35], ['delia', -1.45, -2.05], ['grainne', 1.45, -2.05], ['colm', -0.72, -2.5], ['ingrid', 0.74, -2.5], ['sorcha', -1.95, -2.9], ['packie', 1.95, -2.9]]
      : [['tadhg', 2, -0.1], ['nora', -2.35, 0.16], ['delia', -2.4, -0.75], ['grainne', 2.3, -0.95], ['colm', -2.1, -1.75], ['ingrid', 2.05, -1.85], ['sorcha', -3.25, -0.4], ['packie', 3.2, -0.7]];
    const at = new THREE.Vector3();
    const here: { id: AnyId; at: THREE.Vector3; yaw: number; pose: 'stand' }[] = [];
    for (const [id, left, ahead] of places) {
      const [a, r] = [Math.atan2(left, ahead), Math.hypot(left, ahead)];
      for (const out of [0, 0.35, 0.7]) {
        at.set(mid.x + Math.sin(yaw + a) * (r + out), 0, mid.z + Math.cos(yaw + a) * (r + out));
        at.y = world.heightAt(at.x, at.z);
        if (Math.abs(at.y - mid.y) > 0.6 || [0.4, 1].some((h) => colliders.blocks(at.x, at.y + h, at.z, 0.3)) || here.some((o) => o.at.distanceTo(at) < 0.7)) continue;
        here.push({ id, at: at.clone(), yaw: yaw + a + Math.PI, pose: 'stand' });
        break;
      }
    }
    this.bring(here, true);
  }

  /** Whoever is to be gone goes home. Beside her, that is in the dark between one hour and the next: nobody is looked for with them sitting there. */
  private *part(step: Extract<Step, { do: 'gather' }>): Scene {
    const { state, game: { stage } } = this.deps;
    const beside = (Object.entries(step.who) as [AnyId, string][]).some(([id, pose]) => {
      const at = pose === 'away' && this.body(id)?.position;
      return at && at.distanceTo(state.player.position) < 14;
    });
    if (!beside || stage.dark > 0.9) return this.gather(step);
    yield* stage.fade(1, 0.8);
    this.gather(step, true);
    yield 0.9;
    yield* stage.fade(0, 1.2);
  }

  /** People she has been brought to already, straight out of a game. */
  private welcomed: Step | null = null;
  private gather(step: Extract<Step, { do: 'gather' }>, again = false): void {
    const { game, life, world } = this.deps;
    const { weather } = game;
    if (step.hour !== undefined || step.storm !== undefined) {
      const [hour, storm] = [step.hour ?? weather.day, step.storm ?? weather.stormOverride ?? 0];
      if (again) [weather.day, weather.stormOverride] = [hour, storm];
      else game.director.run(this.drift(hour, storm));
    }
    if (this.sunk) {
      life.people?.aboard?.(this.sunk, null);
      world.condy?.(false);
      const { dry } = (world.object?.userData.condy ?? {}) as { dry?: THREE.Object3D };
      if (dry) dry.visible = true;
      this.sunk = null;
    }
    if (step.leave) world.leave?.(step.leave, true);
    const by = step.at === 'fire';
    // Round somebody at their work, or at a place.
    const mid = (by ? world.sites.braziers[0].bowl : life.people?.list.find((p) => p.id === step.at)?.position ?? game.spot(step.at))?.clone();
    if (!mid || !life.people?.gather) return;
    if (by) world.setBrazier(0, true);
    const who = Object.entries(step.who) as [AnyId, NonNullable<(typeof step.who)[AnyId]>][];
    const standing = who.filter(([, pose]) => pose !== 'away').length;
    let ring = by ? 2 : 1.7;
    const between = 0.95;
    // One alone is just there. Somebody lying down is where he fell.
    const { farField, lockup } = world.sites;
    const fallen = step.at === 'farfield' && farField ? who.filter(([, pose]) => pose === 'lie') : [];
    if (fallen.length) {
      // Whoever comes, comes to where he is lying.
      mid.copy(farField!.body);
      ring = 3.2;
      world.farField?.('found');
      life.mourn?.(farField!.body);
      who.splice(0, who.length, ...who.filter(([, pose]) => pose !== 'lie'));
    }
    if (!fallen.length) life.mourn?.(null);
    if (step.at === 'cell-under' && lockup) {
      // Tadhg is nine, and the sill is higher than he is: he has brought something to stand on.
      const box = 'tadhg' in step.who ? 0.4 : 0;
      this.boxUp(lockup.under.position, box);
      const up = (_id: AnyId) => lockup.under.position.clone().setY(lockup.under.position.y + box);
      return this.bring(who.map(([id, pose]) => ({ id, at: up(id), yaw: lockup.under.yaw, pose })));
    }
    if (standing > 4) {
      this.hearth = null;
      return this.bring(this.crowd(mid, who.filter(([, pose]) => pose !== 'away').map(([id]) => id)).map((p) => ({ ...p, pose: step.who[p.id]! })), again);
    }
    // Those who are only sent away take up no room.
    const doorway = step.door && game.porch;
    who.sort(([, a], [, b]) => +(a === 'away') - +(b === 'away'));
    let best = 0;
    let least = Infinity;
    const point = (a: number) => {
      const x = mid.x + Math.sin(a) * ring;
      const z = mid.z + Math.cos(a) * ring;
      return new THREE.Vector3(x, world.heightAt(x, z), z);
    };
    this.hearth = null;
    // Round the fire they sit with the sea behind them, and leave her the place across from it.
    const sea = by ? this.seaward(mid) : null;
    if (sea !== null) this.hearth = mid.clone();
    for (let i = 0; i < 16 && sea === null; i++) {
      const a = (i / 16) * Math.PI * 2;
      const worth = who.reduce((sum, [, pose], n) => {
        if (pose === 'away') return sum;
        const p = point(a + n * between);
        return sum + Math.abs(p.y - mid.y) + (this.deps.colliders.blocks(p.x, p.y + 0.9, p.z, 0.3) ? 9 : 0);
      }, 0);
      if (worth < least) [least, best] = [worth, a];
    }
    if (sea !== null) best = sea - 0.475;
    this.bring([...fallen.map(([id, pose]) => ({ id, at: farField!.body, yaw: farField!.lie, pose })), ...who.map(([id, pose], n) => ({ id, at: point(best + n * between + (by && pose === 'stand' ? 1.75 : 0)), yaw: best + n * between + (by && pose === 'stand' ? 1.75 : 0) + Math.PI, pose })), ...(doorway ? [{ id: step.door!, at: doorway.position, yaw: doorway.yaw, pose: 'stand' as const }] : [])]);
    // Off the island, the postman has the post office's bicycle beside him.
    if (step.who.colm && world.where === 'mainland') {
      const by = point(best - 0.75);
      this.bicycle?.stand(by, best + 1.1);
      this.leant = by.clone();
    }
  }

  /** Waits for E at a place, with the way there on screen. */
  private *reach(goal: string, at: () => THREE.Vector3 | null, radius: number, label: string | null, way: StoryLine[][] = [], over: () => boolean = () => false, beside?: () => THREE.Vector3 | undefined): Scene {
    const { game, state } = this.deps;
    game.task = { text: goal, at };
    game.goal = at();
    let there = false;
    const usable = {
      position: new THREE.Vector3(), radius, rank: -1, abroad: true, beside,
      label: () => (label && game.free ? label : null),
      act: () => { there = true; },
      near: () => { const p = at(); if (p) usable.position.copy(p); },
    };
    if (label) game.offer(usable);
    let told = 0;
    let longest = 0;
    let held = false;
    yield () => {
      const p = at();
      if (p) game.goal = p;
      // Not over the heads of people she is about to hear.
      const aside = (this.deps.life.people?.aside?.() ?? Infinity) < 45;
      held ||= aside;
      if (p && told < way.length && game.free && !aside && !this.deps.ui.speaking) {
        const left = game.metresTo(p);
        longest = Math.max(longest, left);
        // Past one that was meant for further back, it is let go: she may have skipped the walk.
        const done = 1 - left / longest;
        if (done > (told + 1) / (way.length + 1)) {
          if (done < (told + (held ? 1.95 : 1.6)) / (way.length + 1)) this.deps.ui.say(way[told]);
          told++;
          held = false;
        }
      }
      if (!label && p) there = game.free && Math.hypot(p.x - state.player.position.x, p.z - state.player.position.z) < radius;
      return there || !p || over();
    };
    if (label) game.withdraw(usable);
    game.task = null;
    game.goal = null;
  }

  private *go(step: Extract<Step, { do: 'go' }>): Scene {
    if (step.to === 'glen-top') {
      this.bicycle?.stow();
      this.leant = null;
    }
    const { game, ui, life } = this.deps;
    if (step.to === 'bench' && this.chapter === 'home') yield* this.ownDoor();
    const person = life.people?.list.find((p) => p.id === step.to);
    const spot = person ? null : game.spot(step.to);
    const at = () => person?.position ?? spot;
    if (!at()) return;
    if (step.near) yield* this.shorten(at()!, step.near);
    if (step.to === 'cell-door' && step.lines) {
      yield* this.reach(step.goal, at, 4, step.act ?? null);
      return yield* slipOut({ ...this.deps, beat: (of, position) => this.ctx.events.emit('saga:beat', { of, position }) }, step.lines);
    }
    // Sorcha has taken the shore.
    if (step.to === 'lough') this.ctx.events.emit('saga:beat', { of: 'shore', position: this.deps.world.sites.landing.position.clone() });
    // She is on the far side of the boat, and out of an upright phone's narrow picture.
    const beside = step.to === 'hull' ? () => life.people?.list.find((p) => p.id === 'sorcha')?.position : undefined;
    yield* this.reach(step.goal, at, step.act ? 4 : 9, step.act ?? null, step.way, undefined, beside);
    if (!step.lines?.length) return;
    if (step.to === 'boat') return yield* this.lookAcross(step.lines);
    if (step.to === 'farfield') return yield* this.atHisGate(step.lines);
    if (step.lines.some((l) => l.view)) return yield* this.vista(step.lines);
    if (step.to === 'pier' && this.chapter === 'gale') {
      yield* harbourLamp({
        ...this.deps, scene: this.ctx.scene,
        beat: (of, position) => this.ctx.events.emit('saga:beat', { of, position }),
        nora: (at, yaw) => this.bring([{ id: 'nora', at, yaw, pose: 'stand' }]),
        light: (at) => {
          this.lamplit = !!at;
          if (at) this.lit.copy(at);
        },
        room: (at) => !this.deps.colliders.blocks(at.x, at.y + 0.9, at.z, 0.3) && Math.abs(at.y - spot!.y) < 0.5,
      }, step.lines);
      return;
    }
    if (step.to === 'well') return yield* sheepAtWindow({ ...this.deps, ctx: this.ctx }, step.lines, spot!);
    if (step.to === 'lough') return yield* blackHorse({ ...this.deps, ctx: this.ctx }, step.lines);
    if (step.to === 'hull') return yield* holdCanvas({ ...this.deps, people: life.people }, step.lines, called('sorcha'));
    ui.say(step.lines);
    yield () => !ui.speaking;
  }

  /** Monday, before anything else can be done with the house that is hers: the county has it nailed shut. */
  private *ownDoor(): Scene {
    const { world, game } = this.deps;
    const { una } = world.sites;
    const door = (world.object?.userData.week as { door?: { x: number; y: number; z: number } } | undefined)?.door;
    if (this.kept.marks.includes('boards') || !una || !door) return;
    yield* this.shorten(una.position, 90);
    yield* this.reach('Go to your gran\u2019s house', () => una.position, 4, 'Take down the boards');
    game.asideHush();
    yield* takeDown({
      ...this.deps, scene: this.ctx.scene,
      beat: (of, position) => this.ctx.events.emit('saga:beat', { of, position }),
      light: (at) => {
        this.lamplit = this.byFire = !!at;
        if (at) this.lit.copy(at);
      },
    }, new THREE.Vector3(door.x, door.y, door.z), una.yaw, this.endings.boards ?? []);
    this.kept.marks.push('boards');
    this.save();
    this.dress();
  }

  /** Thursday: the knot on his gate, and then past it, into the field. */
  private *atHisGate(lines: StoryLine[]): Scene {
    const { game, ui, follow, world, state, life } = this.deps;
    const { stage, clock } = game;
    const { events } = this.ctx;
    const field = world.sites.farField;
    const knot = follow?.knots.his;
    if (!field || !knot?.out.lengthSq()) {
      ui.say(lines);
      yield () => !ui.speaking;
      return;
    }
    const { at, out } = knot;
    const [s, c] = [-out.x, -out.z];
    const near = at.clone().addScaledVector(out, 0.62).add(new THREE.Vector3(c * 0.1, 0.05, -s * 0.1));
    // In the middle of the gap, at the height of her eyes.
    const gap = field.position.clone().addScaledVector(out, 1.5);
    gap.y = world.heightAt(gap.x, gap.z) + 1.6;
    const him = field.body.clone();
    him.y += 0.3;
    // On from the gap, to where there is no mistaking what it is.
    const near2 = gap.clone().lerp(him, clamp(1 - 4.2 / gap.distanceTo(him)));
    near2.y = world.heightAt(near2.x, near2.z) + 1.6;
    let past = 0;
    let on = 0;
    stage.cinematic(true);
    yield* stage.fade(1, 0.35);
    const lens = () => (innerWidth < innerHeight ? 1.4 : 1);
    stage.camera.play((t, position, target) => {
      position.lerpVectors(near, gap, past);
      position.addScaledVector(out, 0.55 * Math.sin(past * Math.PI) - (past ? 0 : Math.min(t, 6) * 0.012));
      if (on) position.lerp(near2, on);
      target.lerpVectors(at, him, smooth(clamp(past * 1.25)));
      // From the knot to him, and the lens goes with it.
      stage.camera.sharp = position.distanceTo(target);
      return (30 + 10 * past - 6 * on) * lens();
    });
    // He got there first.
    if (state.dog.position.distanceTo(field.body) > 3) {
      const near = field.body.clone().addScaledVector(out, 1.6);
      life.placeDog(near.setY(world.heightAt(near.x, near.z)), field.yaw);
    }
    events.emit('saga:shot', { of: 'knot' });
    yield* stage.fade(0, 0.45);
    yield 0.7;
    ui.say(lines.slice(0, 1));
    yield () => !ui.speaking;
    yield 0.5;
    events.emit('saga:shot', { of: 'him' });
    // Through the gap and on in the one movement, and nothing said of him until he can be seen.
    let told = false;
    yield* tween(6.4, clock, (k) => {
      past = smooth(clamp((k * 6.4) / 2.6));
      on = smooth(clamp((k * 6.4 - 1.5) / 4.9));
      if (told || on < 0.4) return;
      told = true;
      ui.say(lines.slice(1, 2));
    });
    yield () => !ui.speaking;
    yield 0.3;
    // Down beside him, on the open side, with Bosun at his shoulder.
    yield* stage.fade(1, 0.3);
    const [hx, hz] = [Math.sin(field.lie), Math.cos(field.lie)];
    // `off` is out from him on the side that is not the wall.
    const shut = (side: number) => [0.9, 1.3, 1.8].filter((d) => this.deps.colliders.blocks(field.body.x - hz * d * side, field.body.y + 0.6, field.body.z + hx * d * side, 0.3)).length;
    const side = shut(1) > shut(-1) ? -1 : 1;
    const by = (up: number, off: number, high: number) => {
      const spot = new THREE.Vector3(field.body.x + hx * up - hz * off * side, 0, field.body.z + hz * up + hx * off * side);
      return spot.setY(world.heightAt(spot.x, spot.z) + high);
    };
    const knees = by(-0.45, 0.86, 0);
    stage.place(knees, Math.atan2(field.body.x + hx * 0.35 - knees.x, field.body.z + hz * 0.35 - knees.z));
    state.player.gesture = 'kneel';
    const face = by(-0.26, 0.66, 0.98);
    const coat = by(0.3, 0.02, 0.2);
    // Over him, to the two of them; then what she is looking at; then only her.
    const shots: [THREE.Vector3, THREE.Vector3, number][] = [
      [by(1.8, 0.6, 1), by(-0.2, 0.5, 0.58), 42],
      [by(-0.05, 1.3, 1.45), coat, 34],
      [by(0.85, 0.3, 0.85), face, 27],
    ];
    let [from, to, wide] = shots[0];
    let gone = 0;
    stage.camera.play((_t, position, target) => {
      position.copy(from).lerp(to, 0.012 * Math.min((gone += clock.dt), 9));
      target.copy(to);
      stage.camera.sharp = position.distanceTo(to);
      return wide * lens();
    });
    yield 0.3;
    events.emit('saga:shot', { of: 'kneel' });
    yield* stage.fade(0, 0.45);
    for (const [n, line] of lines.slice(2).entries()) {
      if (n === 2) events.emit('saga:shot', { of: 'hers' });
      if (n && shots[n]) {
        [from, to, wide] = shots[n];
        gone = 0;
      }
      yield 0.5;
      ui.say([line]);
      yield () => !ui.speaking;
      yield 0.4;
    }
    yield 0.6;
    state.player.gesture = 'none';
    stage.camera.behindPlayer();
    stage.camera.release(1.4);
    stage.cinematic(false);
  }

  /** The end of the first day: it gets dark over the water, and one window is lit out there. */
  /** What she says to herself somewhere, with the picture going to what she is looking at. */
  private *vista(lines: StoryLine[]): Scene {
    const { game, ui, state, world, life, input, colliders } = this.deps;
    const { stage, clock } = game;
    const p = state.player;
    yield* stage.fade(1, 0.3);
    stage.cinematic(true);
    if (lines[0].view === 'inside') {
      // At the back of the cave, looking in, with him beside her.
      const { x, z } = MAG.room;
      stage.place(new THREE.Vector3(x + 0.8, magBed(x + 0.8, z), z + 0.4), -Math.PI / 2 - 0.35);
      life.placeDog(new THREE.Vector3(x + 0.6, magBed(x + 0.6, z - 0.9), z - 0.9), -Math.PI / 2);
      life.command({ do: 'sit', at: new THREE.Vector3(x + 0.6, magBed(x + 0.6, z - 0.9), z - 0.9), yaw: -Math.PI / 2 });
    }
    // Her own face, from wherever there is nothing in the way.
    let turn = this.clearTurn(p.position, p.yaw, 1.9, [0.35, -0.35, 0.8, -0.8, 1.3, -1.3, 1.8, -1.8, 2.4, -2.4]);
    if (Math.abs(turn) > 1) {
      // She would be seen from behind: while it is dark, she turns to where it is open.
      stage.place(p.position.clone(), p.yaw + turn - Math.sign(turn) * 0.35);
      turn = Math.sign(turn) * 0.35;
    }
    const face = (position: THREE.Vector3, target: THREE.Vector3) => {
      const a = p.yaw + turn;
      position.set(p.position.x + Math.sin(a) * 2.1, 0, p.position.z + Math.cos(a) * 2.1);
      position.y = Math.max(p.position.y + 1.55, world.heightAt(position.x, position.z) + 0.6);
      target.copy(p.position).setY(p.position.y + 1.5);
      this.deps.camera.sharp = 2.1;
      return innerWidth < innerHeight ? 44 : 34;
    };
    let shot: typeof this.pointed = null;
    let was: StoryLine['view'];
    stage.camera.play((_t, position, target) => (shot ?? face)(position, target));
    yield 0.15;
    for (const [n, l] of lines.entries()) {
      if (l.view !== was) shot = l.view ? this.point(l.view) : null;
      was = l.view;
      if (!n) yield* stage.fade(0, 0.5);
      if (l.hear) this.ctx.events.emit('saga:beat', { of: l.hear });
      if (l.mood) life.feel?.(l.mood);
      if (l.view === 'inside' && n === 1) {
        this.ctx.events.emit('dog:bark', { position: state.dog.position.clone(), kind: 'alert' });
        yield 0.7;
      }
      if (l.view === 'inside' && n === 2) {
        // From the far end of it, where it lets out on the sea.
        yield 0.5;
        this.ctx.events.emit('dog:bark', { position: new THREE.Vector3(-262, 1.5, -590), kind: 'alert' });
        yield 1.1;
      }
      const hold = Math.max(2, read(l));
      ui.say([{ ...l, hold }]);
      input.clear();
      let left = hold + 0.3;
      ui.onward();
      yield () => (left -= clock.dt) <= 0 || (left < hold - 0.4 && (input.take('use') || input.take('confirm') || input.take('jump')));
    }
    yield* stage.fade(1, 0.35);
    this.lamplit = this.byFire = false;
    ui.say([]);
    life.feel?.('calm');
    stage.camera.behindPlayer();
    stage.camera.release(0);
    stage.cinematic(false);
    yield* stage.fade(0, 0.45);
  }
  private *lookAcross(lines: StoryLine[]): Scene {
    const { game, ui, state } = this.deps;
    const { stage, weather, clock } = game;
    const { world } = this.deps;
    const p = state.player.position;
    // The nearest bit of shore with nothing but water ahead of it.
    const shore = p.clone();
    let out = state.player.yaw;
    let best = Infinity;
    for (let r = 0; r <= 130; r += 10) {
      for (let j = 0; j < (r ? 20 : 1); j++) {
        const b = (j / 20) * Math.PI * 2;
        const x = p.x + Math.sin(b) * r;
        const z = p.z + Math.cos(b) * r;
        const y = world.heightAt(x, z);
        if (y < 0.7 || y > 6 || Math.abs(world.heightAt(x + 2, z) - y) + Math.abs(world.heightAt(x, z + 2) - y) > 1) continue;
        const a = Math.atan2(OFFING.x - x, OFFING.z - z);
        let up = 0;
        for (const side of [-0.3, -0.1, 0, 0.1, 0.3]) {
          for (const d of [8, 16, 30, 60, 100, 160, 240, 340, 480, 620, 800]) up += Math.max(0, world.heightAt(x + Math.sin(a + side) * d, z + Math.cos(a + side) * d) - y + 0.4) / d;
        }
        const score = up * 40 + r * 0.02 + y * 0.1;
        if (score < best) {
          best = score;
          out = a;
          shore.set(x, y, z);
        }
      }
    }
    if (shore.distanceTo(p) > 5) {
      yield* stage.fade(1, 0.5);
      stage.place(shore, out);
      yield 0.2;
      yield* stage.fade(0, 0.6);
    }
    const { offing } = game;
    const lamp = offing?.window.getWorldPosition(new THREE.Vector3());
    let drawn = 0;
    stage.cinematic(true);
    const eye = p.y + 1.75;
    stage.camera.play((t, position, target) => {
      const back = 2.9 - 0.5 * smooth(clamp(t / 24));
      const aside = innerWidth < innerHeight ? 0.34 : 0.9;
      position.set(p.x - Math.sin(out) * back + Math.cos(out) * aside, eye, p.z - Math.cos(out) * back - Math.sin(out) * aside);
      target.set(p.x + Math.sin(out) * 40, eye + 0.6, p.z + Math.cos(out) * 40);
      if (lamp && drawn > 0) target.lerp(v.subVectors(lamp, position).setLength(40).add(position), drawn);
      return 40 - 21 * drawn;
    }, 1.6);
    const turn = Math.atan2(Math.sin(out - state.player.yaw), Math.cos(out - state.player.yaw));
    const from = state.player.yaw;
    const theirs = lines.filter((l) => l.who !== HER);
    const hers = lines.filter((l) => l.who === HER);
    ui.say(theirs);
    yield* tween(1.2, clock, (k) => (state.player.yaw = from + turn * k));
    yield () => !ui.speaking;
    const day = weather.day;
    this.ctx.events.emit('saga:beat', { of: 'dark' });
    world.look?.('lamp', 7);
    yield* tween(7, clock, (k) => {
      weather.day = day + (0.97 - day) * smooth(k);
      if (offing) offing.gone = smooth(clamp(k * 2 - 1));
    });
    ui.say(hers.slice(0, 1));
    yield () => !ui.speaking;
    yield 1.2;
    this.ctx.events.emit('saga:beat', { of: 'lamp' });
    yield* tween(2.6, clock, (k) => offing && (offing.lamp = smooth(k)));
    ui.say(hers.slice(1));
    // Everything else in the world goes a little further off.
    yield* tween(6.5, clock, (k) => (drawn = smooth(k)));
    yield () => !ui.speaking;
    yield 1;
    yield* stage.fade(1, 1.6);
    if (offing) offing.lamp = offing.gone = 0;
    world.look?.(null, 0);
    stage.camera.release(0);
  }

  /* ---------------------------------------------------------------- face to face */

  private *talk(step: Extract<Step, { do: 'talk' }>): Scene {
    const { game, life, ui, input } = this.deps;
    const { stage } = game;
    // Somebody who has only been sent for is not put there while she is looking at the place.
    let waited = 0;
    yield () => this.come(step.to) || (waited += game.clock.dt) > (this.deps.state.lockup === 'cell' ? 3 : 11);
    this.hurry(step.to);
    const body = this.body(step.to);
    if (!body) return;
    life.people!.keep?.(step.to);
    // Through the bars of the cell: she goes to the window, and they stay where they are.
    const bars = this.deps.state.lockup === 'cell' ? this.deps.world.sites.lockup ?? null : null;
    if (step.near) yield* this.shorten(body.position, step.near);
    // Out in the dark, looking for him. She is heard before she is seen.
    if (this.chapter === 'balor' && step.to === 'sorcha') this.ctx.events.emit('saga:beat', { of: 'calls', position: body.position });
    if (!step.now) yield* this.reach(step.goal, () => bars?.window ?? body.position, bars ? 1.4 : 3.6, step.act ?? `Talk to ${called(step.to).replace(/^The /, 'the ')}`);
    game.asideHush();
    this.seenOf = this.crowdOf = this.seen = null;
    stage.cinematic(true);
    life.people!.talk(step.to);
    life.people!.keep?.(null);
    if (!isGuest(step.to)) this.deps.met(step.to as PersonId);
    const fire = this.hearth && this.hearth.distanceTo(body.position) < 4 ? this.hearth : null;
    if (fire) this.seen = null;
    yield 0.35;
    if (bars) {
      const yaw = Math.atan2(body.position.x - bars.window.x, body.position.z - bars.window.z);
      game.stage.place(bars.window.clone(), yaw);
      this.side.set(Math.cos(yaw), 0, -Math.sin(yaw));
    } else if (fire) this.settle(fire);
    else this.stand(body.position, body.yaw);
    if (this.chapter === 'field' && step.to === 'sergeant') this.deps.state.player.gesture = 'stone';
    this.speaker = 'them';
    this.voice = step.to;
    this.tight = this.closer = this.run = this.offer = this.inHand = 0;
    let lines = this.chosen(step.lines);
    // Somebody who comes running to it is looked at, and not the view.
    this.wide = fire && lines[0]?.mood !== 'afraid' ? 6.5 : 0;
    // A talk of any length opens on the two of them, and where they are.
    this.shot(0, new THREE.Vector3(), new THREE.Vector3());
    this.opens = !fire && !bars && lines.length > 3 && !lines[0].mood && !lines[0].show && this.beside();
    this.away = this.opens ? 'both' : null;
    stage.camera.play(this.shot, 0.7);
    this.facing = true;
    yield 0.6;
    if (this.chapter === 'field' && step.to === 'sergeant' && this.deps.state.player.gesture === 'stone') {
      // Found with it in her two hands. She gets up when she is told to put it down.
      yield* this.speak(step.to, lines.slice(0, 1));
      lines = lines.slice(1);
      this.deps.state.player.gesture = 'none';
    }
    yield* this.speak(step.to, lines);
    if (step.replies?.length) {
      this.speaker = 'her';
      ui.root.classList.add('answering');
      let which = 0;
      if (step.form) {
        const { form } = step;
        which = yield* fillIn(ui.root, input, form, step.replies.map((r) => r.say), `Hand it to ${called(step.to as PersonId)}`, () => this.deps.click(), () => this.ctx.events.emit('saga:beat', { of: 'tick' }));
      } else {
        const answer = answers(ui.root, input, step.replies.map((r) => r.say), () => this.deps.click());
        yield () => answer() !== null;
        which = answer()!;
      }
      ui.root.classList.remove('answering');
      const reply = step.replies[which];
      if (reply.mark) this.kept.marks.push(reply.mark);
      this.boat();
      yield* this.speak(step.to, [{ who: HER, text: reply.say }, ...reply.then]);
    }
    if (step.last) yield* this.speak(step.to, this.chosen(step.last));
    if (step.clue) this.note(step.clue);
    ui.say([]);
    this.facing = false;
    if (fire) {
      this.deps.state.player.gesture = 'none';
      this.stool?.removeFromParent();
    }
    life.people!.talk(null);
    stage.camera.behindPlayer();
    stage.camera.release(0.9);
    this.deps.state.overShoulder = false;
    stage.cinematic(false);
  }

  /** A body has been found, or there are people out in the gale: nobody listens with a smile. */
  private grave(): boolean {
    const { day, step } = this.kept;
    return (day === 4 && step > 0) || day === 5 || (day === 8 && step < 7);
  }
  /** Whoever has something on their face from what was said, and all of it gone again. */
  private moved = new Map<string, [Mood, number]>();
  private easeFaces(): void {
    const { life } = this.deps;
    for (const who of this.moved.keys()) who === HER ? life.feel?.('calm') : life.people?.feel?.(who as AnyId, 'calm');
    this.moved.clear();
  }

  /** Whether whoever is speaking has something in their hands to be looked at, and how far the picture has come down to it. */
  private inHand = 0;
  private offer = 0;
  /** What is being held up, and how to put it down. */
  private held: { what: Exhibit; drop(): void } | null = null;
  private hold(what?: Exhibit, by: AnyId = this.voice ?? 'nora'): void {
    if (this.held?.what === what) return;
    this.held?.drop();
    if (!what) return void (this.held = null);
    // The thing itself is in the hands of whoever is telling her about it. Anything there is to read is at the side as well.
    const drop = PLAIN.has(what) ? () => {} : exhibit(this.deps.ui.root, what);
    // The pencil is heard as it goes over the paper.
    if (what === 'ticked') this.deps.ui.root.querySelector('.x-tick')?.addEventListener('animationstart', () => this.ctx.events.emit('saga:beat', { of: 'tick' }), { once: true });
    const { people } = this.deps.life;
    people?.show?.(by, what);
    this.held = { what, drop: () => (drop(), people?.show?.(by, null)) };
  }

  /** One line at a time, for as long as it takes to read or until she has read it. */
  private *speak(who: AnyId, lines: StoryLine[]): Scene {
    const { ui, input, life } = this.deps;
    let own = false;
    for (const l of lines) {
      const hers = l.who === HER;
      // Somebody else may put in a word.
      const id = everyone.find((p) => p.called === l.who)?.id ?? who;
      this.hold(l.show, hers ? this.voice ?? who : id);
      // A new face is cut to as near as it should be. On the same one, the lens creeps in or out.
      const cut = this.speaker !== (hers ? 'her' : 'them') || (!hers && this.voice !== id);
      this.inHand = !hers && !!l.show && !FLAT.has(l.show) ? 1 : 0;
      this.closer = l.mood && !this.inHand ? 1 : 0;
      if (cut) {
        this.tight = this.closer * 0.75;
        this.offer = this.inHand;
      }
      this.speaker = hers ? 'her' : 'them';
      if (!hers) this.voice = id;
      // Somebody with a lot to say is not looked at from the one place for all of it: every third line is seen from the side, with both of them in it, or on the face of whoever is listening.
      this.run = cut ? 0 : this.run + 1;
      if (this.opens) this.run = -1;
      this.away = this.opens ? 'both' : l.mood || l.show || this.run % 3 !== 2 ? null : (this.run % 6 === 5 || !this.beside()) && !hers && !this.round && !this.hearth ? 'listener' : this.run % 6 === 5 || !this.beside() ? null : 'both';
      this.opens = false;
      this.mouth?.object.removeFromParent();
    this.kiosk?.object.removeFromParent();
      this.pointed = l.tale ? this.overFire() : l.view ? this.point(l.view) : null;
      this.glance = l.tale || l.view === 'county' ? 9 : 0;
      this.until = l.view === 'call' ? read(l) * 0.62 : Infinity;
      this.glass.show(l.tale ?? null);
      const hold = Math.max(2, read(l)) + (l.tale ? 1.2 : 0);
      ui.say([{ ...l, hold, who: hers ? HER : l.who ?? called(who) }]);
      if (l.mood) {
        hers ? life.feel?.(l.mood) : life.people!.feel?.(id, l.mood);
        this.moved.set(hers ? HER : id, [l.mood, 1]);
        own ||= hers;
      } else {
        // Gone on to something else, it goes off their face again, a good half of it with every line, and off hers if it was only caught.
        const fades = (of: string) => {
          const felt = this.moved.get(of);
          if (!felt) return;
          felt[1] *= 0.45;
          of === HER ? life.feel?.(...felt) : life.people!.feel?.(of as AnyId, ...felt);
        };
        fades(hers ? HER : id);
        if (!hers && !own && !this.grave()) fades(HER);
      }
      // What somebody feels is caught by whoever they are telling, unless she has a feeling of her own about it.
      const caught = hers || own ? null : l.mood ? CATCHES[l.mood] : !this.moved.has(HER) && this.grave() ? GRAVE : null;
      if (caught) {
        life.feel?.(...caught);
        this.moved.set(HER, [...caught]);
      }
      if (!hers) {
        life.people!.speak(id, hold - 0.4);
        this.ctx.events.emit('folk:say', { who: id, text: l.text, position: (this.body(id) ?? this.body(who) ?? this.deps.state.player).position });
      } else life.say?.(l.text);
      input.clear();
      let left = hold + 0.15;
      ui.onward();
      yield () => {
        left -= this.deps.game.clock.dt;
        return left <= 0 || (left < hold - 0.4 && (input.take('use') || input.take('confirm') || input.take('jump')));
      };
    }
    this.hold();
    this.inHand = 0;
    this.away = null;
    this.pointed = null;
    this.mouth?.object.removeFromParent();
    this.kiosk?.object.removeFromParent();
    this.glass.show(null);
  }
  /** The old story comes up in the smoke, so that is where everybody is looking. */
  private glass: TaleGlass;
  private mouth: CaveMouth | null = null;
  private kiosk: Kiosk | null = null;
  /** Beside whoever is talking, a stool that nobody is to sit on, with the cap of whoever sat there. */
  private saved: THREE.Mesh | null = null;
  /** A sheep where nobody would look for one: on the step of the blue house, or bought and paid for beside Packie. */
  private sheep(upright: boolean): typeof this.pointed {
    const { world, colliders, life, game } = this.deps;
    const { una } = world.sites;
    const ewe = life.people?.ewe;
    const party = this.chapter === 'bignight';
    const him = party ? this.body('packie') : undefined;
    if (!ewe || (party ? !him : !una)) return null;
    let at: THREE.Vector3;
    let yaw: number;
    if (him) {
      const spots = [1.5, -1.5, 1.1, -1.1, 2, -2].flatMap((o) => [1.5, 1.9].map((far) => {
        const a = him.yaw + o;
        const p = new THREE.Vector3(him.position.x + Math.sin(a) * far, 0, him.position.z + Math.cos(a) * far);
        p.y = world.heightAt(p.x, p.z);
        return p;
      })).filter((p) => Math.abs(p.y - him.position.y) < 0.35 && !colliders.blocks(p.x, p.y + 0.5, p.z, 0.5)
        && p.distanceTo(this.deps.state.player.position) > 1.2 && life.people!.list.every((q) => !q.here || q.position.distanceTo(p) > 1));
      if (!spots.length) return null;
      at = spots[0];
      yaw = him.yaw;
    } else {
      yaw = una!.yaw;
      at = una!.position.clone().addScaledVector(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), -0.35);
      at.y = world.heightAt(at.x, at.z);
    }
    ewe.stray(at, yaw);
    this.strayed = true;
    const a = yaw + this.clearTurn(at, yaw, 3, [0.6, -0.6, 0.2, 1, -1]);
    let t = 0;
    return (position, target) => {
      t += game.clock.dt;
      const far = (upright ? 3.7 : 3) - 0.08 * t;
      position.set(at.x + Math.sin(a) * far, 0, at.z + Math.cos(a) * far);
      position.y = Math.max(at.y + 1.15, world.heightAt(position.x, position.z) + 0.4);
      target.copy(at).setY(at.y + (him ? 0.62 : 0.85));
      this.deps.camera.sharp = position.distanceTo(target);
      this.lamplit = true;
      this.lit.lerpVectors(at, position, 0.45).setY(at.y + 1.3);
      return upright ? 42 : 34;
    };
  }
  private strayed = false;
  private keptSeat(upright: boolean): typeof this.pointed {
    const { world, colliders, life, game } = this.deps;
    const him = this.body(this.voice!);
    if (!him) return null;
    // Either side of him, and a little in front, on ground that is near enough level.
    const spots = [1.35, -1.35, 0.9, -0.9, 1.8, -1.8].flatMap((o) => [1.05, 1.3].map((far) => {
      const a = him.yaw + o;
      const p = new THREE.Vector3(him.position.x + Math.sin(a) * far, 0, him.position.z + Math.cos(a) * far);
      p.y = world.heightAt(p.x, p.z);
      return p;
    })).filter((p) => Math.abs(p.y - him.position.y) < 0.35 && !colliders.blocks(p.x, p.y + 0.5, p.z, 0.3) && p.distanceTo(this.deps.state.player.position) > 0.9);
    // Low, from in front, with him behind it out of focus, and no end of a wall in the way.
    const others = [...life.people!.list, ...(life.people!.guests ?? [])].filter((p) => p.here).map((p) => p.position);
    let spot: THREE.Vector3 | null = null;
    let a = 0;
    look: for (const wall of [0.6, 0.3]) for (const o of [0.45, -0.45, 0.8, -0.8, 0.15, 1.2, -1.2, 1.7, -1.7]) for (const p of spots) {
      a = Math.atan2(p.x - him.position.x, p.z - him.position.z) + o;
      if (![0.9, 1.4, 1.9].every((d) => {
        const [x, z] = [p.x + Math.sin(a) * d, p.z + Math.cos(a) * d];
        return !colliders.blocks(x, p.y + 0.75, z, wall) && world.heightAt(x, z) < p.y + 0.55 && others.every((q) => Math.hypot(q.x - x, q.z - z) > 0.6) && Math.hypot(this.her.x - x, this.her.z - z) > 0.7;
      })) continue;
      spot = p;
      break look;
    }
    if (!spot) return null;
    const at = spot;
    this.saved ??= new THREE.Mesh(keptStool(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
    this.saved.castShadow = this.saved.receiveShadow = true;
    this.saved.position.copy(spot);
    // The peak of the cap to the lens.
    this.saved.rotation.y = a + 0.1;
    this.ctx.scene.add(this.saved);
    let t = 0;
    return (position, target) => {
      t += game.clock.dt;
      const far = (upright ? 2.1 : 1.8) - 0.05 * t;
      position.set(at.x + Math.sin(a) * far, 0, at.z + Math.cos(a) * far);
      position.y = Math.max(at.y + 0.95, world.heightAt(position.x, position.z) + 0.3);
      target.copy(at).setY(at.y + 0.46);
      this.deps.camera.sharp = position.distanceTo(target);
      this.glow.lerpVectors(at, position, 0.5).setY(at.y + 1.25);
      return upright ? 42 : 34;
    };
  }
  private overFire(): typeof this.pointed {
    const { hearth } = this;
    if (!hearth) return null;
    const her = this.deps.state.player.position.clone();
    this.wide = 0;
    return (position, target) => {
      v.subVectors(hearth, her).setY(0).normalize();
      position.copy(hearth).addScaledVector(v, -1.95).setY(hearth.y + 0.95);
      target.copy(hearth).setY(hearth.y + 1.2);
      this.deps.camera.sharp = 1.95;
      return innerWidth < innerHeight ? 60 : 46;
    };
  }
  /** The picture of what a line points at, in place of whoever says it. */
  private pointed: ((position: THREE.Vector3, target: THREE.Vector3) => number) | null = null;
  private glance = 0;
  private until = Infinity;
  private point(what: NonNullable<StoryLine['view']>): typeof this.pointed {
    const { state, world, colliders, life, game } = this.deps;
    const her = state.player.position;
    const upright = innerWidth < innerHeight;
    const clock = game.clock;
    let t = 0;
    if (what === 'dog') {
      // He is sitting beside her, looking up at whoever she is talking to.
      const spots = [1, -1].map((s) => new THREE.Vector3(her.x + this.side.x * s * 0.85, 0, her.z + this.side.z * s * 0.85)).filter((p) => {
        p.y = world.heightAt(p.x, p.z);
        return Math.abs(p.y - her.y) < 0.4 && !colliders.blocks(p.x, p.y + 0.4, p.z, 0.3);
      });
      if (!spots.length) return null;
      // Colm's bicycle is nothing that anybody can walk into, but it can stand in the way of a picture.
      const wheels = world.where === 'mainland' ? this.leant : null;
      const shots = spots.map((by) => {
        const yaw = Math.atan2(this.them.x - by.x, this.them.z - by.z);
        // From the side away from her, so that it is not her coat behind him.
        const out = (by.x - her.x) * Math.cos(yaw) - (by.z - her.z) * Math.sin(yaw) > 0 ? 0.75 : -0.75;
        let clear = 9;
        if (wheels) for (const k of [0, 0.35, 0.7, 1]) clear = Math.min(clear, Math.hypot(by.x + Math.sin(yaw + out) * 1.75 * k - wheels.x, by.z + Math.cos(yaw + out) * 1.75 * k - wheels.z));
        return { by, yaw, out, clear };
      });
      const { by, yaw, out, clear } = shots.sort((p, q) => Math.min(q.clear, 1.2) - Math.min(p.clear, 1.2))[0];
      if (clear < 0.75) return null;
      life.placeDog(by, yaw);
      life.command({ do: 'sit', at: by, yaw, look: new THREE.Vector3(this.them.x, this.them.y + 1.05, this.them.z) });
      return (position, target) => {
        t += clock.dt;
        const far = 1.75 - 0.05 * t;
        position.set(by.x + Math.sin(yaw + out) * far, 0, by.z + Math.cos(yaw + out) * far);
        position.y = Math.max(by.y + 0.5, world.heightAt(position.x, position.z) + 0.3);
        target.copy(by).setY(by.y + 0.52);
        this.deps.camera.sharp = far;
        this.glow.copy(position).setY(by.y + 1.2);
        return upright ? 42 : 34;
      };
    }
    if (what === 'seat') return this.keptSeat(upright);
    if (what === 'ewe') return this.sheep(upright);
    if (what === 'county') {
      const him = this.clerkShot();
      return him && ((position, target) => {
        this.byFire = true;
        return him(position, target);
      });
    }
    if (what === 'palms') {
      // Both of them, held out, and what is on them.
      const him = this.body('condy');
      if (!him) return null;
      let facing = him.yaw;
      return (position, target) => {
        if (!t) facing = him.yaw;
        if (!t) life.people?.palms?.('condy', 'out');
        t += clock.dt;
        // From where he stood when he was told to, or it swings about with him.
        const a = facing + 0.16;
        const far = (upright ? 1.4 : 1.25) - 0.05 * Math.min(t, 4);
        position.set(him.position.x + Math.sin(a) * far, him.position.y + 1.42, him.position.z + Math.cos(a) * far);
        target.set(him.position.x + Math.sin(facing) * 0.2, him.position.y + 1.15, him.position.z + Math.cos(facing) * 0.2);
        this.deps.camera.sharp = far - 0.3;
        this.glow.copy(position).setY(him.position.y + 1.7);
        return upright ? 46 : 38;
      };
    }
    if (what === 'grief') {
      const him = world.sites.farField?.body;
      const { position: dog } = state.dog;
      if (!him) return null;
      if (dog.distanceTo(him) > 4) {
        // Reopened part of the way through, he can be anywhere. He would be here.
        const a = Math.atan2(her.x - him.x, her.z - him.z) + 1.6;
        const by = new THREE.Vector3(him.x + Math.sin(a) * 1.2, 0, him.z + Math.cos(a) * 1.2);
        life.placeDog(by.setY(world.heightAt(by.x, by.z)), a + Math.PI);
        life.mourn?.(him);
      }
      // Low down on Bosun's side, across his back to the coat he is lying against.
      const from = Math.atan2(dog.x - him.x, dog.z - him.z);
      const a = [0.5, -0.5, 0.9, -0.9].map((o) => from + o)
        .find((a) => !colliders.blocks(dog.x + Math.sin(a) * 1.9, dog.y + 0.6, dog.z + Math.cos(a) * 1.9, 0.3)
          && Math.hypot(dog.x + Math.sin(a) * 1.9 - her.x, dog.z + Math.cos(a) * 1.9 - her.z) > 0.8) ?? from + 0.5;
      return (position, target) => {
        t += clock.dt;
        const far = (upright ? 2.4 : 1.9) - 0.06 * t;
        position.set(dog.x + Math.sin(a) * far, 0, dog.z + Math.cos(a) * far);
        position.y = Math.max(dog.y + 0.62, world.heightAt(position.x, position.z) + 0.3);
        target.copy(dog).lerp(him, 0.25).setY(dog.y + 0.2);
        this.deps.camera.sharp = position.distanceTo(target);
        this.glow.copy(position).setY(dog.y + 1.3);
        return upright ? 48 : 38;
      };
    }
    if (what === 'name') {
      const boat = life.people?.object?.getObjectByName('boat');
      if (!boat) return null;
      // On whichever side of her they are standing.
      const by = Math.sign(boat.worldToLocal(v.copy(her)).z) || -1;
      const at = boat.localToWorld(new THREE.Vector3(1.42, 0.72, 0.45 * by));
      return (position, target) => {
        t += clock.dt;
        position.copy(boat.localToWorld(v.set(1.6, 1.25, (upright ? 2.5 : 1.85) * by - 0.05 * t * by)));
        target.copy(at);
        this.deps.camera.sharp = position.distanceTo(at);
        return upright ? 44 : 38;
      };
    }
    if (what === 'call') {
      const kiosk = (this.kiosk ??= new Kiosk());
      this.ctx.scene.add(kiosk.object);
      let rung = false;
      return (position, target) => {
        // Heard from when it is seen, so that the receiver goes down with his arm.
        if (!rung) this.ctx.events.emit('saga:beat', { of: 'call' });
        rung = true;
        t += clock.dt;
        const fov = kiosk.frame(t, position, target, upright);
        this.deps.camera.sharp = position.distanceTo(target);
        return fov;
      };
    }
    if (what === 'cave' || what === 'lit' || what === 'dark') {
      if (world.where !== 'mainland') return null;
      // The black mouth of it, from the strand: then with a light a long way in, and then without one.
      const z = MOUTHS[0][0];
      const y = world.heightAt(-216, z);
      const mouth = (this.mouth ??= new CaveMouth(-224.5, y, z));
      this.ctx.scene.add(mouth.object);
      return (position, target) => {
        t += clock.dt;
        position.set((upright ? -196 : -203) - 0.6 * t, y + 1.4, z + 5);
        target.set(-226, y + (upright ? 2.6 : 2.3), z + 0.4);
        this.deps.camera.sharp = 0;
        mouth.update(t, clock.dt, what === 'lit' && t > 0.4);
        return upright ? 46 : 38;
      };
    }
    if (what === 'inside') {
      // From the back of the cave, with the two of them dark against the day outside.
      const { x, z } = MAG.room;
      const y = magBed(x, z);
      return (position, target) => {
        t += clock.dt;
        position.set(x - 4.6 + 0.05 * t, y + 1.25, z - 0.6);
        target.set(x + 6, y + (upright ? 1.9 : 1.6), z + 0.9);
        this.deps.camera.sharp = 5.4;
        return upright ? 62 : 48;
      };
    }
    if (what === 'asleep' || what === 'awake') {
      // Down beside him, with the fire on him. Then up, to whoever has been minding it.
      const boy = this.body('tadhg');
      const nora = this.body('nora');
      if (!boy || !nora) return null;
      const on = (what === 'asleep' ? boy : nora).position;
      const away = what === 'asleep' ? boy.yaw : Math.atan2(boy.position.x - nora.position.x, boy.position.z - nora.position.z);
      const round = this.clearTurn(on, away, 2.6, what === 'asleep' ? [0.5, -0.5, 0.2, 0.9, -0.9, 1.4, -1.4] : [0.45, -0.45, 0.8, -0.8, 0.1, 1.2, -1.2]);
      return (position, target) => {
        t += clock.dt;
        const a = away + round;
        const far = (what === 'asleep' ? 2.7 : 2.2) - 0.07 * t;
        position.set(on.x + Math.sin(a) * far, 0, on.z + Math.cos(a) * far);
        position.y = Math.max(on.y + (what === 'asleep' ? 1.25 : 1.2), world.heightAt(position.x, position.z) + 0.5);
        target.copy(on).setY(on.y + (what === 'asleep' ? 0.4 : 1.05));
        this.lamplit = this.byFire = true;
        this.lit.lerpVectors(on, position, 0.6).setY(on.y + 1);
        this.deps.camera.sharp = position.distanceTo(target);
        return upright ? 46 : 36;
      };
    }
    if (what === 'hill') {
      const top = game.spot('summit');
      if (!top) return null;
      const from = new THREE.Vector3(her.x - top.x, 0, her.z - top.z).normalize();
      const at = top.clone().addScaledVector(from, 150);
      at.y = Math.max(world.heightAt(at.x, at.z) + 14, top.y * 0.55);
      return (position, target) => {
        t += clock.dt;
        position.copy(at).add(v.set(from.z, 0, -from.x).multiplyScalar(4 - 1.6 * t));
        target.copy(top).setY(top.y - 12);
        this.deps.camera.sharp = 0;
        return upright ? 52 : 40;
      };
    }
    if (what === 'over') {
      // From the last of the land on that side, or a little way past it.
      const at = new THREE.Vector3(her.x, 0, her.z);
      for (let wet = 0; wet < 4 && at.z < her.z + 600; at.z += 6) wet = world.heightAt(at.x, at.z) < -0.5 ? wet + 1 : 0;
      at.y = 5;
      return (position, target) => {
        t += clock.dt;
        position.copy(at);
        position.x += 0.5 * t;
        target.set(ACROSS.x, upright ? 60 : 95, ACROSS.z);
        this.deps.camera.sharp = 0;
        return (upright ? 40 : 24) - 0.3 * t;
      };
    }
    if (what === 'isle') {
      if (!game.offing) return null;
      return (position, target) => {
        t += clock.dt;
        target.copy(OFFING).setY(14);
        v.subVectors(target, her).setY(0).normalize();
        position.copy(her).addScaledVector(v, 1.2).setY(her.y + 1.7);
        this.deps.camera.sharp = 0;
        return (upright ? 26 : 16) - 0.5 * t;
      };
    }
    const homes = (world.object?.userData.ruins as { kind: string; position: { x: number; z: number }; yaw: number }[] | undefined)?.find((r) => r.kind === 'village');
    if (!homes) return null;
    const heart = new THREE.Vector3(homes.position.x, world.heightAt(homes.position.x, homes.position.z), homes.position.z);
    return (position, target) => {
      t += clock.dt;
      const a = homes.yaw + 0.5 - t * 0.03;
      position.set(heart.x + Math.sin(a) * 31, 0, heart.z + Math.cos(a) * 31);
      position.y = Math.max(world.heightAt(position.x, position.z), heart.y) + 5;
      target.copy(heart).setY(heart.y + 2.2);
      this.deps.camera.sharp = 0;
      return upright ? 54 : 42;
    };
  }
  /** Lines in a row on the one face, and where the picture is instead of on it. */
  private run = 0;
  private opens = false;
  private away: 'both' | 'listener' | null = null;
  /** Where the two of them are seen from the side, if there is nothing in the way there. */
  private readonly from = new THREE.Vector3();
  private beside(): boolean {
    const { state, world, colliders, life } = this.deps;
    if (this.round || state.lockup || state.inside || this.hearth || Math.abs(this.her.y - this.them.y) > 0.5) return false;
    const [mx, mz] = [(this.her.x + this.them.x) / 2, (this.her.z + this.them.z) / 2];
    const y = Math.min(this.her.y, this.them.y) - 0.12;
    // An upright screen is too narrow for two people side by side, so there it is from half behind her.
    const upright = innerWidth < innerHeight;
    const out = upright ? 3.7 : 2.15;
    v.subVectors(this.them, this.her).setY(0).normalize();
    const [s, b] = upright ? [0.62, -0.78] : [1, 0];
    const [dx, dz] = [this.side.x * s + v.x * b, this.side.z * s + v.z * b];
    for (let d = upright ? 1.1 : 0.5; d <= out + 0.3; d += 0.3) {
      const [x, z] = [mx + dx * d, mz + dz * d];
      if (this.walled(x, y, z, 0.3) || world.heightAt(x, z) > y - 0.45) return false;
      if ([...life.people!.list, ...(life.people!.guests ?? [])].some((p) => p.here && p.id !== this.voice && Math.hypot(p.position.x - x, p.position.z - z) < 0.75)) return false;
    }
    // Nor with a post coming down between them, on this side of them or just behind.
    const [fx, fz] = [mx + dx * out, mz + dz * out];
    for (let d = 0.6; d < out + 2.6; d += 0.12)
      for (let a = -0.19; a < 0.2; a += 0.13 / Math.max(d, 1))
        if (colliders.blocks(fx - (dx * Math.cos(a) - dz * Math.sin(a)) * d, y + 0.35, fz - (dz * Math.cos(a) + dx * Math.sin(a)) * d, 0.06)) return false;
    this.from.set(fx, y, fz);
    return true;
  }

  /** Puts her in front of them, on ground she can stand on, with room for the camera on one side. */
  private stand(at: THREE.Vector3, facing: number, apart = APART): void {
    const { state, world, colliders, game } = this.deps;
    const p = state.player.position;
    // As near as she can to where she came from, but where somebody sitting down can see her.
    const turn = Math.atan2(p.x - at.x, p.z - at.z) - facing;
    const from = facing + clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -0.55, 0.55);
    // Nor with somebody else standing between the two of them.
    const people = this.deps.life.people!;
    const others = [...people.list, ...(people.guests ?? [])].filter((o) => o.here && Math.hypot(o.position.x - at.x, o.position.z - at.z) > 0.3).map((o) => o.position);
    const crosses = (o: THREE.Vector3, x: number, z: number) => {
      const k = clamp(((o.x - at.x) * (x - at.x) + (o.z - at.z) * (z - at.z)) / (apart * apart), 0, 1);
      return Math.hypot(at.x + (x - at.x) * k - o.x, at.z + (z - at.z) * k - o.z) < 0.6;
    };
    // Nor a post.
    const parted = (x: number, y: number, z: number) => [0.35, 0.5, 0.65, 0.8].some((k) => colliders.blocks(at.x + (x - at.x) * k, y + 1.3, at.z + (z - at.z) * k, 0.12));
    // With room on one side or the other to see the two of them from.
    const open = (a: number, x: number, y: number, z: number) => [1, -1].some((hand) => {
      const [dx, dz] = [Math.cos(a) * hand, -Math.sin(a) * hand];
      return !this.walled(x + dx * 0.8, y + 1.5, z + dz * 0.8, 0.3) && [0.8, 1.5, 2.15].every((d) => !this.walled((x + at.x) / 2 + dx * d, y + 1.45, (z + at.z) / 2 + dz * d, 0.3));
    });
    let best = from;
    let least = Infinity;
    for (let i = 0; i < 16; i++) {
      const a = from + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 8);
      const x = at.x + Math.sin(a) * apart;
      const z = at.z + Math.cos(a) * apart;
      const y = world.heightAt(x, z);
      const worth = Math.abs(y - at.y) * 4 + Math.ceil(i / 2) * 0.2 + (colliders.blocks(x, y + 0.9, z, 0.38) || colliders.blocks(x, y + 0.6, z, 0.38) ? 50 : 0) + (parted(x, y, z) ? 25 : 0) + (others.some((o) => crosses(o, x, z)) ? 30 : 0) + (open(a, x, y, z) ? 0 : 2);
      if (worth < least) [least, best] = [worth, a];
    }
    const x = at.x + Math.sin(best) * apart;
    const z = at.z + Math.cos(best) * apart;
    // On a floor of planks or stone she stands on that, not on the ground under it.
    game.stage.place(new THREE.Vector3(x, Math.max(world.heightAt(x, z), Math.abs(at.y - world.heightAt(at.x, at.z)) > 0.15 ? at.y : -1e3), z), best + Math.PI);
    this.side.set(Math.cos(best), 0, -Math.sin(best));
    if (this.blocked(1) && !this.blocked(-1)) this.side.negate();
    if (!state.inside && !state.lockup) this.deps.life.ponies.makeWay?.(at);
  }
  /** In a crowd: the way round and how near to stand off somebody's face, so that nobody else is in the picture's way. */
  private openSide(face: THREE.Vector3, yaw: number, off: number, fire: THREE.Vector3 | null = null): { turn: number; far: number } {
    const { life, state } = this.deps;
    const others = [...life.people!.list, ...(life.people!.guests ?? [])].filter((p) => p.here).map((p) => p.position);
    others.push(state.player.position);
    // Round a fire the lens comes in between it and them, well to one side, or there is nothing to be seen but flame.
    if (fire) others.push(fire);
    let best = { turn: fire ? 0.85 : 0.24, far: 1 };
    let most = -Infinity;
    for (const far of [1, 0.8, 0.66]) {
      for (const turn of fire ? AROUND_FIRE : AROUND) {
        const x = Math.sin(yaw + turn) * off * far;
        const z = Math.cos(yaw + turn) * off * far;
        let room = fire ? 1 : 0.62;
        for (const p of others) {
          if (Math.hypot(p.x - face.x, p.z - face.z) < 0.3) continue;
          // How near they are to the line from the lens to the face, a little behind the lens too.
          const [dx, dz] = [p.x - face.x, p.z - face.z];
          const k = Math.min(1.15, Math.max(0.2, (dx * x + dz * z) / (x * x + z * z)));
          room = Math.min(room, Math.hypot(dx - x * k, dz - z * k));
        }
        // Nor a lamp post.
        if (!state.inside && !state.lockup && [0.3, 0.45, 0.6, 0.75, 0.9, 1].some((k) => this.deps.colliders.blocks(face.x + x * k, face.y, face.z + z * k, 0.1))) room -= 1;
        const worth = room - Math.abs(turn) * 0.05 - (1 - far) * 0.2;
        if (worth > most) [most, best] = [worth, { turn, far }];
      }
    }
    return best;
  }

  /** Whether something stands at the height of the lens, or so little under it that its top fills the picture. */
  private walled(x: number, y: number, z: number, r: number): boolean {
    const { colliders } = this.deps;
    return colliders.blocks(x, y, z, r) || colliders.blocks(x, y - 0.4, z, r);
  }

  private blocked(hand: number): boolean {
    const { state, world } = this.deps;
    const p = state.player.position;
    const x = p.x + this.side.x * hand * 0.8;
    const z = p.z + this.side.z * hand * 0.8;
    return this.walled(x, p.y + 1.5, z, 0.3) || world.heightAt(x, z) > p.y + 1;
  }

  private facing = false;
  /** Whoever is speaking has a fire in front of them, and is lit by it. */
  byFire = false;
  private readonly glow = new THREE.Vector3();
  /** Where a soft light on whoever is speaking belongs, while two people talk. */
  get fill(): THREE.Vector3 | null {
    return this.facing ? this.glow : this.lamplit ? this.lit : null;
  }
  /** The same, where the picture is not of two people talking. */
  private readonly lit = new THREE.Vector3();
  private lamplit = false;

  private seenOf: AnyId | 'her' | null = null;
  private slide = 0;
  /** How far to move the lens sideways so that no other head is right behind the face it is on. */
  private apart(lens: THREE.Vector3, face: THREE.Vector3): number {
    const { life, state } = this.deps;
    const people = life.people!;
    const heads: THREE.Vector3[] = [];
    for (const p of [...people.list, ...(people.guests ?? [])]) {
      const at = p.here && new THREE.Vector3();
      if (at && people.facing?.(at, p.id) && at.distanceTo(face) > 0.4 && Math.hypot(at.x - state.player.position.x, at.z - state.player.position.z) > 0.4) heads.push(at);
    }
    let best = 0;
    let most = -Infinity;
    // Hardly any the other way, or the hair of whoever is listening is in it.
    for (const by of [0, 0.12, -0.05, 0.24, 0.36, 0.48, 0.6]) {
      const [x, z] = [lens.x + this.side.x * by, lens.z + this.side.z * by];
      if (by && (this.walled(x, lens.y, z, 0.25) || this.crossed(new THREE.Vector3(x, lens.y, z), face))) continue;
      const way = Math.atan2(face.x - x, face.z - z);
      let room = 0.2;
      for (const h of heads) {
        const far = Math.hypot(h.x - x, h.z - z);
        if (far > 9 || far < 0.5) continue;
        const off = Math.atan2(h.x - x, h.z - z) - way;
        // Between their edges, not their middles: a head and its hat are some 15 cm either way.
        room = Math.min(room, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) - 0.15 / far - 0.13 / Math.hypot(face.x - x, face.z - z));
      }
      if (room - Math.abs(by) * 0.05 > most + 1e-3) [most, best] = [room - Math.abs(by) * 0.05, by];
    }
    return best;
  }

  private crowdOf: AnyId | 'her' | null = null;
  private crowdAt = new THREE.Vector3();
  private crowdTo = new THREE.Vector3();
  /** Somebody else's back is in the way of the face, over a shoulder, so it is seen from in front. */
  private crowded = false;
  private crossed(lens: THREE.Vector3, face: THREE.Vector3): boolean {
    const people = this.deps.life.people!;
    const far = Math.hypot(face.x - lens.x, face.z - lens.z);
    const [x, z] = [(face.x - lens.x) / far, (face.z - lens.z) / far];
    return [...people.list, ...(people.guests ?? [])].some((p) => {
      if (!p.here || p.id === this.voice || Math.hypot(p.position.x - face.x, p.position.z - face.z) < 0.4) return false;
      const [dx, dz] = [p.position.x - lens.x, p.position.z - lens.z];
      const along = dx * x + dz * z;
      return along > -0.3 && along < far - 0.5 && Math.abs(dx * z - dz * x) < 0.36 + 0.24 * Math.max(0, along);
    });
  }

  private gap = 0;
  private through: THREE.Vector3 | null = null;
  /** Moves the lens along the wall until the face is seen between two of the window's bars, and never behind one. */
  private between(lens: THREE.Vector3, face: THREE.Vector3, listener: THREE.Vector3): void {
    const { cell, window } = this.deps.world.sites.lockup!;
    const [s, c] = [Math.sin(cell.yaw), Math.cos(cell.yaw)];
    const along = (p: THREE.Vector3) => (p.x - window.x) * c - (p.z - window.z) * s;
    const out = (p: THREE.Vector3) => (p.x - window.x) * s + (p.z - window.z) * c;
    const share = (BARS.out - out(lens)) / (out(face) - out(lens));
    if (!(share > 0 && share < 0.9)) return;
    const at = along(lens) + (along(face) - along(lens)) * share;
    // One gap for as long as this face is looked at, so the picture never hops from one to the next.
    if (this.through !== listener) {
      this.through = listener;
      this.gap = clamp(Math.floor(at / BARS.apart), -2, 1);
    }
    const shift = ((this.gap + 0.5) * BARS.apart - at) / (1 - share);
    lens.x += shift * c;
    lens.z -= shift * s;
  }

  /** Over the shoulder of whoever listens, always from the same side of the two. */
  private shot = (t: number, position: THREE.Vector3, target: THREE.Vector3): number => {
    const { state, life, world } = this.deps;
    if (t < this.wide && this.hearth) {
      // First the whole of it: the fire, the people round it, and the land across the water.
      const p = state.player.position;
      const f = this.hearth;
      v.subVectors(f, p).setY(0).normalize();
      const out = 1.6 + t * 0.06;
      position.set(p.x - v.x * out - v.z * 3.2, f.y + 1.5, p.z - v.z * out + v.x * 3.2);
      target.copy(f).setY(f.y + 0.55);
      this.glow.copy(f).setY(f.y + 1);
      this.deps.camera.sharp = 0;
      return innerWidth < innerHeight ? 58 : 44;
    }
    this.byFire = false;
    this.tight = damp(this.tight, this.closer, 0.8, this.deps.game.clock.dt);
    this.offer = damp(this.offer, this.inHand, 2.2, this.deps.game.clock.dt);
    const seated = state.player.gesture === 'sit' || state.player.gesture === 'table';
    this.her.copy(state.player.position).setY(state.player.position.y + (state.player.gesture === 'stone' ? 1.02 : seated ? 1.2 : 1.56));
    if (!life.people!.facing?.(this.them, this.voice ?? undefined)) this.them.copy(this.her).addScaledVector(v.set(Math.sin(state.player.yaw), 0, Math.cos(state.player.yaw)), APART);
    // On whoever says it first, and then where they are looking.
    if (this.pointed && (this.glance += this.deps.game.clock.dt) > 1.2) {
      if (this.glance < this.until) return this.pointed(position, target);
      // And then what it does to whoever is being told.
      this.pointed = null;
      this.away = 'listener';
      this.kiosk?.object.removeFromParent();
    }
    state.overShoulder = false;
    if (this.away === 'both') {
      position.copy(this.from);
      target.lerpVectors(this.her, this.them, 0.5).setY(this.from.y - 0.06);
      this.deps.camera.sharp = position.distanceTo(target);
      this.glow.copy(target).addScaledVector(this.side, 1.1);
      this.glow.y += 0.5;
      return innerWidth < innerHeight ? 44 : 38;
    }
    const [near, far] = (this.speaker === 'them') !== (this.away === 'listener') ? [this.her, this.them] : [this.them, this.her];
    v.subVectors(far, near).setY(0).normalize();
    const narrow = clamp((1.2 - innerWidth / innerHeight) / 0.7);
    const fire = this.hearth && this.hearth.distanceTo(far) < 4 ? this.hearth : null;
    const whose = near === this.her ? this.voice : 'her';
    // Looked at again when either of them has been moved, as she is at the start, to somewhere she can stand.
    if (whose !== this.crowdOf || near.distanceToSquared(this.crowdAt) + far.distanceToSquared(this.crowdTo) > 0.06) [this.crowdOf, this.crowdAt, this.crowdTo, this.crowded] = [whose, this.crowdAt.copy(near), this.crowdTo.copy(far), !state.lockup && !fire && this.crossed(lens.copy(near).addScaledVector(v, -0.2).addScaledVector(this.side, 0.44), far)];
    if (this.round || fire || this.crowded) {
      const hers = this.speaker === 'her';
      state.overShoulder = !hers;
      const who = hers ? 'her' : this.voice!;
      const yaw = (hers ? state.player.yaw : this.body(this.voice!)?.yaw) ?? 0;
      // Whoever it is may still be turning. The lens stays where it had a clear view, and is not swung round into somebody's hat.
      if (this.seen !== who || Math.abs(wrapAngle(yaw - this.seenYaw)) > 0.45) [this.seen, this.seenYaw, this.slant] = [who, yaw, this.openSide(far, yaw, 1.6 + narrow * 0.12, fire)];
      const off = (1.62 + narrow * 0.12 - 0.1 * smooth(clamp(t / 14))) * this.slant.far + (this.raised ? 0.25 : 0);
      const a = this.seenYaw + this.slant.turn;
      position.set(far.x + Math.sin(a) * off, far.y + 0.04, far.z + Math.cos(a) * off);
      if (!state.lockup) position.y = Math.max(position.y, world.heightAt(position.x, position.z) + 0.5);
      target.copy(far);
      // Above a list of things to choose from, but with the top of the head still in.
      target.y -= (this.raised ? 0.13 + 0.14 * narrow : 0.1) + LOW * this.offer;
      this.deps.camera.sharp = position.distanceTo(far);
      this.glow.copy(far).add(v.set(Math.sin(yaw - 0.5) * 0.9, 0.45, Math.cos(yaw - 0.5) * 0.9));
      this.byFire = !!fire;
      // From the fire itself, and from under the chin.
      if (fire) this.glow.copy(far).lerp(fire, 0.5).setY(far.y - 0.25);
      return 34 - 6 * this.tight + narrow * 13 + 2 * this.offer;
    }
    if (state.lockup === 'cell') {
      // Through a window no wider than two faces: straight in at her, and straight out at them, or the wall has most of it.
      const hers = near === this.them;
      state.overShoulder = !hers;
      const drift = 0.05 * Math.sin(t * 0.22);
      position.copy(this.her).addScaledVector(v, hers ? -1.42 - narrow * 0.25 : 0.12 - narrow * 0.1).addScaledVector(this.side, (hers ? 0.1 : 0.14) + drift);
      position.y = hers ? this.her.y - 0.12 : near.y * 0.5 + far.y * 0.5 - 0.02;
      this.between(position, far, near);
      target.copy(far).addScaledVector(this.side, hers ? 0.04 : 0.05);
      // On a tall screen what is held up is shown along the top, so the face goes under it.
      target.y -= 0.1 + (LOW * (1 - narrow) - 0.13 * narrow) * this.offer;
      this.deps.camera.sharp = position.distanceTo(far);
      this.glow.copy(far).addScaledVector(v, hers ? -1.15 : -0.8).addScaledVector(this.side, 0.4);
      this.glow.y += 0.4;
      return (hers ? 36 : 34) * (1 - 0.15 * this.tight) + narrow * 6 + 2 * this.offer;
    }
    state.overShoulder = near === this.her;
    // Over somebody standing, down to somebody sitting: come round in front, or the coat fills the picture.
    const down = clamp((near.y - far.y - 0.15) / 0.3);
    const back = 0.2 + narrow * 0.6 - 0.12 * smooth(clamp(t / 14)) - down * 0.42;
    // On a tall picture it is further behind, so further out as well, or a coat sleeve takes up a corner of it.
    const over = (behind: number) => position.copy(near).addScaledVector(v, -behind).addScaledVector(this.side, 0.44 + 0.17 * narrow);
    over(back);
    // Somebody in a doorway has a wall at their back: the lens comes forward until it is out of it.
    if (!state.lockup) for (let b = back; b > -0.75 && this.walled(position.x, near.y, position.z, 0.2); ) over((b -= 0.15));
    // Somebody's hat above her own head, or a face at his ear: a step to the side and they are apart.
    if (whose !== this.seenOf) [this.seenOf, this.slide] = [whose, state.lockup ? 0 : this.apart(position, far)];
    position.addScaledVector(this.side, this.slide);
    position.y = near.y * 0.4 + far.y * 0.6 + 0.05;
    if (!state.lockup) position.y = Math.max(position.y, world.heightAt(position.x, position.z) + 0.5);
    target.copy(far).addScaledVector(this.side, 0.1).addScaledVector(v, -0.1);
    // This near, the top of the head would be out of it.
    target.y -= (this.raised ? 0.34 : 0.1 - 0.065 * this.tight) + LOW * (1 - 0.55 * down) * this.offer;
    this.deps.camera.sharp = position.distanceTo(far);
    // A little light from beside the lens, as if off a pale wall, so no face is lost against the sky.
    this.glow.copy(far).addScaledVector(v, -0.95).addScaledVector(this.side, 0.75);
    this.glow.y += 0.45;
    // Across a fire they are further off.
    return (seated ? 24 : 33) * (1 - 0.2 * this.tight) + narrow * 4 + (2 + 5 * down) * this.offer;
  };

  /* ---------------------------------------------------------------- games and scenes */

  private *game(step: Extract<Step, { do: 'play' }>, day: Chapter): Scene {
    const { game, ui } = this.deps;
    // The match is played on the pitch, where there is much else to do besides.
    const [id, how] = step.id === 'match' ? ['pitch', 'match'] : [step.id, undefined];
    const pastime = game.pastimes.find((p) => p.id === id);
    if (!pastime) return;
    let score: number | null = null;
    let told = false;
    if (step.how) this.deps.ui.say([{ text: step.how, hold: read({ text: step.how }) + 0.5, who: step.from && called(step.from) }]);
    const heard = (e: { id: string; score: number }) => {
      if (e.id === id) score = e.score;
    };
    const off = [this.ctx.events.on('sport:done', heard), this.ctx.events.on('sport:result', heard)];
    const lifeboat = id === 'callout' && !this.alone;
    if (lifeboat) {
      this.man(true);
      off.push(this.pulledIn());
    }
    let seen: ((out: THREE.Vector3) => number) | undefined;
    this.passing = false;
    this.playing = true;
    for (let tries = 0; score === null && tries < 3; tries++) {
      // The match can be taken up from anywhere on the pitch, or she would be offered a ball to kick about on her way to it.
      // Straight out of a scene that has gone dark, there is nothing to walk to.
      // Nor when the week is opened again here: the crew is already in the boat.
      if (step.near && !tries) yield* this.shorten(pastime.position, step.near);
      if (tries || (game.stage.dark < 1 && !lifeboat)) yield* this.reach(step.goal, () => pastime.position, how ? pastime.radius : Math.max(5, Math.min(pastime.radius, 14)), step.goal, [], () => pastime.sport.active || score !== null || this.passing);
      if (this.passing) score = 0;
      if (score !== null) break;
      // A storm belongs to the call-out alone.
      if (day.storm && id !== 'callout') game.weather.stormOverride = 0;
      // She may have gone back to it by the sign that is always there, just after she left it.
      if (!pastime.sport.active) yield* game.takeUp(id, how);
      // She may have left it again before the picture was even up, and then there is nothing to wait for.
      let idle = 0;
      yield () => pastime.sport.active || score !== null || (game.free && (idle += game.clock.dt) > 1.5);
      inTheDay.on = true;
      const round = (id === 'dance' || id === 'bodhran') && this.chapter === 'bignight' && pastime.sport.active;
      if (round) this.lookOn(id === 'bodhran');
      // Packie is at the pen to see it, and says what he thinks of it there.
      seen = id === 'trial' && step.from && pastime.sport.active ? pastime.sport.onlooker : undefined;
      if (seen) {
        const at = new THREE.Vector3();
        const yaw = seen.call(pastime.sport, at);
        this.bring([{ id: step.from!, at, yaw, pose: 'stand' }], true);
      }
      // The rod can be cast all day. One fish is enough for a supper.
      let landed = 0;
      yield () => {
        if (id === 'fish' && score !== null && (landed += game.clock.dt) > 4) pastime.sport.stop();
        return !pastime.sport.active;
      };
      inTheDay.on = false;
      if (round) {
        yield* game.stage.fade(1, 0.5);
        this.visitor?.set(this.kept.step < day.steps.findIndex((s) => s.do === 'play' && s.id === 'bodhran'));
        this.bring(this.revellers(this.kept.step + 1), true);
        // Whoever asked her has something to say about it, face to face.
        told = !!step.from && score !== null;
        if (!told) yield* game.stage.fade(0, 0.8);
      }
      if (this.passing) score ??= 0;
      yield 0.6;
      // Left twice: they have had enough of it, and the day goes on.
      if (score === null && tries > 0) score = 0;
    }
    this.passing = this.playing = false;
    off.forEach((f) => f());
    if (lifeboat) this.man(false);
    if (step.id === 'match') this.deps.world.leave?.('colours', true);
    yield () => game.free;
    // A fish on the rocks is a supper, whatever it weighs.
    const went = (score ?? 0) >= (id === 'fish' ? 1 : GOOD);
    this.kept.marks.push(`${step.id}:${went ? 'good' : 'poor'}`);
    const lines = went ? step.good : step.poor;
    if (!lines.length) {
      if (told) yield* game.stage.fade(0, 0.8);
      return;
    }
    const next = day.steps[this.kept.step + 1];
    if (lifeboat && step.from && next?.do === 'gather') {
      // Out of the sea and into the yard, where whoever sent her is counting them in.
      const { stage } = game;
      yield* stage.fade(1, 0.8);
      this.welcomed = next;
      this.gather(next, true);
      const at = this.due.get(step.from);
      if (at) this.setOnTheWay(at, 3);
      yield 0.3;
      game.director.run(stage.fade(0, 1));
      return yield* this.talk({ do: 'talk', to: step.from, goal: '', now: true, lines });
    }
    if (told) {
      const at = this.body(step.from!)?.position;
      if (at) this.setOnTheWay(at, 3);
      yield 0.3;
      game.director.run(game.stage.fade(0, 1));
      return yield* this.talk({ do: 'talk', to: step.from!, goal: '', now: true, lines });
    }
    ui.say(lines.map((l) => ({ ...l, who: l.who === HER ? undefined : l.who ?? (step.from && called(step.from)) })));
    yield () => !ui.speaking;
    if (seen) this.bring([]);
  }

  /* ---------------------------------------------------------------- the case */

  private has(clue: ClueId): boolean {
    return this.kept.marks.includes(`clue:${clue}`);
  }

  private note(id: ClueId): void {
    const clue = this.clues.find((c) => c.id === id);
    if (!clue || this.has(id)) return;
    this.kept.marks.push(`clue:${id}`);
    this.save();
    slip(this.deps.ui.root, clue);
    this.ctx.events.emit('case:clue', { id });
  }

  private get pages(): Clue[] {
    return this.clues.filter((c) => this.has(c.id));
  }

  /** Where a thing to be found is. */
  private findAt(at: string, find: Extract<Step, { do: 'search' }>['finds'][number], n: number): THREE.Vector3 | null {
    const { sites } = this.deps.world;
    if (find.spot) return sites.lockup?.[find.spot] ?? null;
    if (find.clue === 'keel') return sites.keel?.position ?? null;
    const his = sites.farField;
    if (his && (find.clue === 'raddle' || find.clue === 'docket')) {
      // On himself: the shoulder of his coat, and the hand he has outside it.
      const [hx, hz] = [Math.sin(his.lie), Math.cos(his.lie)];
      // His feet are the way he is turned, and his left side is away from the wall.
      const [up, left, high] = find.clue === 'raddle' ? [0.33, 0.165, 0.28] : [0.15, 0.45, 0.15];
      return new THREE.Vector3(his.body.x - hx * up + hz * left, his.body.y + high, his.body.z - hz * up - hx * left);
    }
    if (his?.lies && (find.clue === 'moss' || find.clue === 'stick')) return his.lies[find.clue];
    const there = sites.farField?.clues as Record<string, THREE.Vector3> | undefined;
    const spot = there?.[find.clue ?? ''];
    if (spot) return spot;
    const mid = this.deps.game.spot(at);
    return mid && new THREE.Vector3(mid.x + Math.sin(n * 1.9) * 4, this.deps.world.heightAt(mid.x + Math.sin(n * 1.9) * 4, mid.z + Math.cos(n * 1.9) * 4), mid.z + Math.cos(n * 1.9) * 4);
  }

  /** Everything there is to look at in a place, in whatever order she comes to it. */
  private *search(step: Extract<Step, { do: 'search' }>): Scene {
    const { game, state, ui, world } = this.deps;
    const key = (f: (typeof step.finds)[number]) => `seen:${f.clue ?? f.spot}`;
    const left = step.finds.map((find, n) => ({ find, at: this.findAt(step.at, find, n) })).filter(({ find, at }) => at && !this.kept.marks.includes(key(find)));
    if (step.at === 'farfield' || step.at === 'keel') world.farField?.('found');
    if (step.at === 'farfield') this.ctx.events.emit('case:turn', { to: 'found' });
    if (step.at === 'cell') this.kennel();
    const total = step.finds.length;
    let picked: (typeof left)[number] | null = null;
    const usables = left.map((one) => ({
      position: one.at!.clone(), radius: step.at === 'cell' ? 1.25 : 3, rank: -1, abroad: true,
      label: () => (game.free ? one.find.act : null),
      act: () => { picked = one; },
    }));
    usables.forEach((u) => game.offer(u));
    const nearest = () => {
      let best: THREE.Vector3 | null = null;
      let least = Infinity;
      for (const { at } of left) {
        const far = Math.hypot(at!.x - state.player.position.x, at!.z - state.player.position.z);
        if (far < least) [least, best] = [far, at];
      }
      return best;
    };
    while (left.length) {
      game.task = { text: total > 1 ? `${step.goal}, ${total - left.length} of ${total}` : step.goal, at: nearest };
      yield () => {
        game.goal = nearest();
        return !!picked;
      };
      const one = picked! as (typeof left)[number];
      picked = null;
      game.task = null;
      game.goal = null;
      left.splice(left.indexOf(one), 1);
      const n = usables.findIndex((u) => u.position.equals(one.at!));
      game.withdraw(usables[n]);
      usables.splice(n, 1);
      yield* step.at === 'cell' ? this.lookRound(one.find.spot!, one.find.lines) : this.look(one.at!, one.find.lines, true, one.find.clue);
      this.kept.marks.push(key(one.find));
      if (one.find.clue) {
        this.note(one.find.clue);
        if (one.find.clue in (world.sites.farField?.clues ?? {}) || one.find.clue === 'keel') world.taken?.(one.find.clue as 'keel');
      }
      this.save();
    }
    game.task = null;
    game.goal = null;
    if (step.done?.length) {
      yield 0.6;
      ui.say(step.done);
      yield () => !ui.speaking;
    }
  }

  /** In the cell's own measure: metres along the back wall from the middle of the house, and towards the front of it, and up from the floor. */
  private inCell(x: number, z: number, up = 0): THREE.Vector3 {
    const { cell } = this.deps.world.sites.lockup!;
    const [s, c] = [-Math.sin(cell.yaw), -Math.cos(cell.yaw)];
    const [dx, dz] = [x - 2.35, z - 0.15];
    return new THREE.Vector3(cell.position.x + dx * c + dz * s, cell.position.y + up, cell.position.z - dx * s + dz * c);
  }

  /** What Tadhg stands on to look in, or nothing. Nobody but whoever is on it can see it. */
  private box: Extract<Collider, { kind: 'box' }> | null = null;
  private boxUp(at: THREE.Vector3, high: number): void {
    if (!this.box) {
      if (!high) return;
      this.box = { kind: 'box', x: at.x, z: at.z, hx: 0.3, hz: 0.3, yaw: 0, y0: at.y - 1, y1: at.y - 0.5 };
      // Those who live here look for what is under their feet among the things of the island.
      this.deps.world.colliders.push(this.box);
    }
    if (high && !this.deps.colliders.near(at.x, at.z).includes(this.box)) this.deps.colliders.add([this.box]);
    this.box.y1 = high ? at.y + high : at.y - 0.5;
  }

  /** Whether Bosun was told to stay where he was. */
  private kennelled = false;

  /** Outside, where he can see the window. */
  private kennel(): void {
    const { life, world } = this.deps;
    if (!world.sites.lockup) return;
    const at = this.inCell(2.45, -6.2);
    at.y = world.heightAt(at.x, at.z);
    const to = this.inCell(2.45, -2);
    const yaw = Math.atan2(to.x - at.x, to.z - at.z);
    life.placeDog(at, yaw);
    life.command({ do: 'sit', at, yaw });
    this.kennelled = true;
  }

  /** One thing in the cell: where she stands for it, and where it is seen from. */
  private *lookRound(spot: string, lines: StoryLine[]): Scene {
    const { game, ui, input } = this.deps;
    const { stage } = game;
    const [her, eye, to, lens, upright] = ({
      wall: [[1.6, 1.25], [2.75, 0.3, 1.5], [2.56, 2.1, 1.1], 50, 72],
      bunk: [[2.45, 0.45], [2.85, -0.62, 1.22], [3.4, -0.2, 0.52], 34, 52],
      window: [[3.1, -1.2], [2.35, -1.72, 1.6], [2.45, -6.2, 0.2], 26, 40],
      door: [[1.55, 0.85], [3.3, 0.1, 1.55], [1.2, 0.85, 1.2], 44, 66],
    } as const)[spot as 'wall'] as unknown as [[number, number], [number, number, number], [number, number, number], number, number];
    game.asideHush();
    stage.cinematic(true);
    yield* stage.fade(1, 0.25);
    const at = this.inCell(her[0], her[1]);
    const thing = this.inCell(...to);
    if (spot === 'window') {
      this.kennel();
      const dog = this.inCell(2.45, -6.2);
      thing.y = this.deps.world.heightAt(dog.x, dog.z) + 0.42;
    }
    stage.place(at, Math.atan2(thing.x - at.x, thing.z - at.z));
    const from = this.inCell(...eye);
    stage.camera.play((t, position, target) => {
      position.lerpVectors(from, thing, 0.012 * Math.min(t, 9));
      target.copy(thing);
      stage.camera.sharp = position.distanceTo(thing);
      return innerWidth < innerHeight ? upright : lens;
    }, 0);
    yield* stage.fade(0, 0.35);
    ui.say(lines);
    input.clear();
    yield () => !ui.speaking;
    stage.camera.release(0.8);
    stage.cinematic(false);
  }

  /** Down beside something, with the camera over it, for as long as she has something to say about it. */
  private *look(at: THREE.Vector3, lines: StoryLine[], low: boolean, clue?: string): Scene {
    const { game, state, world, ui, input, colliders } = this.deps;
    const { stage } = game;
    game.asideHush();
    stage.cinematic(true);
    const p = state.player.position;
    let yaw = Math.hypot(at.x - p.x, at.z - p.z) > 0.25 ? Math.atan2(at.x - p.x, at.z - p.z) : state.player.yaw;
    // Too near, she would kneel on it with her back to the lens. An arm's length off, then, and never on him.
    let moved = false;
    const his = world.sites.farField;
    const onHim = (x: number, z: number) => {
      if (!his || (clue !== 'raddle' && clue !== 'docket')) return false;
      const [dx, dz] = [x - his.body.x, z - his.body.z];
      const [s, c] = [Math.sin(his.lie), Math.cos(his.lie)];
      return Math.abs(dx * s + dz * c) < 1.05 && Math.abs(dx * c - dz * s) < 0.42;
    };
    if (low && clue && clue !== 'keel' && clue !== 'stick' && (Math.hypot(at.x - p.x, at.z - p.z) < 0.6 || onHim(p.x, p.z) || onHim(at.x - Math.sin(yaw) * 0.72, at.z - Math.cos(yaw) * 0.72))) {
      moved = true;
      const came = yaw;
      for (const a of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.6, -2.6, Math.PI]) {
        const [x, z] = [at.x - Math.sin(came + a) * 0.78, at.z - Math.cos(came + a) * 0.78];
        if (onHim(x, z) || colliders.blocks(x, at.y + 0.6, z, 0.22)) continue;
        yaw = came + a;
        p.set(x, world.heightAt(x, z), z);
        break;
      }
    }
    state.player.yaw = yaw;
    // Near enough to reach it.
    if (low) {
      // By how far there is still to go: her own legs carry her as well.
      let steps = 1.6;
      let long = 0;
      yield () => {
        const left = Math.min(steps, Math.hypot(at.x - p.x, at.z - p.z) - 0.72);
        if (left <= 0.02 || (long += game.clock.dt) > 2.5) return true;
        const pace = Math.min(1.5, left / Math.max(game.clock.dt, 1e-3));
        steps -= pace * game.clock.dt;
        const [x, z] = [p.x + Math.sin(yaw) * 0.12, p.z + Math.cos(yaw) * 0.12];
        if (colliders.blocks(x, p.y + 0.7, z, 0.2)) return true;
        state.player.velocity.set(Math.sin(yaw) * pace, 0, Math.cos(yaw) * pace);
        return false;
      };
      state.player.velocity.set(0, 0, 0);
    }
    // The one that is lifted is lifted: up off the grass, and into her hands.
    if (low) state.player.gesture = clue === 'moss' ? 'stone' : 'kneel';
    if (clue === 'moss') world.taken?.('moss');
    // From the side of her that is open, near enough to read what is there.
    const up = low ? 1.15 : 1.55;
    const clear = (turn: number) => {
      const a = yaw + Math.PI + turn;
      let free = 0;
      for (const far of [0.6, 1, 1.4, 1.75]) {
        const [x, z] = [at.x + Math.sin(a) * far, at.z + Math.cos(a) * far];
        if (!colliders.blocks(x, at.y + (up * far) / 1.75, z, 0.28) && world.heightAt(x, z) < at.y + up - 0.35) free++;
      }
      return free;
    };
    const turns = [1.35, -1.35, 1.7, -1.7, 1.05, -1.05, 2.2, -2.2, 0.7, -0.7];
    const turn = turns.reduce((best, a) => (clear(a) > clear(best) ? a : best));
    const wide = (t: number, position: THREE.Vector3, target: THREE.Vector3) => {
      const a = yaw + Math.PI + turn + Math.sign(turn) * t * 0.012;
      const far = 1.75 - 0.04 * Math.min(t, 8);
      position.set(at.x + Math.sin(a) * far, 0, at.z + Math.cos(a) * far);
      position.y = Math.max(at.y + up, state.lockup ? at.y + up : world.heightAt(position.x, position.z) + 0.5);
      target.set(at.x, at.y + (low ? 0.18 : 1.35), at.z);
      if (innerWidth >= innerHeight) return 40;
      // Narrow: wide enough for the whole of what is there, and some of her.
      target.x += (p.x - at.x) * 0.14;
      target.z += (p.z - at.z) * 0.14;
      return 66;
    };
    stage.camera.play(wide, moved ? 0 : 0.9);
    yield 0.7;
    // His stick is as tall as the wall, and is seen well enough from there.
    if (low && lines.length > 1 && clue !== 'stick') {
      yield 0.5;
      const { keel } = world.sites;
      if (clue === 'keel' && keel) {
        // Beside it, and not on top of it.
        const [s, c] = [Math.sin(keel.yaw), Math.cos(keel.yaw)];
        const side = (p.x - at.x) * c - (p.z - at.z) * s > 0 ? 1 : -1;
        const [x, z] = [at.x + s * 0.9 + c * side * 0.85, at.z + c * 0.9 - s * side * 0.85];
        p.set(x, world.heightAt(x, z), z);
        state.player.yaw = keel.yaw - side * 1.9;
      }
      // Seen through her own eyes, so the rest of her keeps behind the lens, or her hand lies across the picture, cut off at the wrist.
      const kneels = p.clone();
      const eyes = clue === 'raddle' || clue === 'docket';
      if (eyes) p.set(p.x - Math.sin(yaw) * 0.6, p.y, p.z - Math.cos(yaw) * 0.6);
      // The thing itself, as she sees it: from in front of her face, and down at it.
      stage.camera.play((t, position, target) => {
        const a = yaw + Math.PI + Math.sign(turn) * 0.35;
        const far = 0.4 - 0.01 * Math.min(t, 6);
        if (clue === 'moss') {
          // From over the stone at her: the moss is on the far side of it from her.
          const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
          position.set(p.x + s * (1.3 - 0.02 * t) + c * 0.28, p.y + 1, p.z + c * (1.3 - 0.02 * t) - s * 0.28);
          target.set(p.x + s * 0.4, p.y + 0.72, p.z + c * 0.4);
          return innerWidth < innerHeight ? 50 : 36;
        }
        if (clue === 'keel' && keel) {
          // Down the length of it, and out to the sea it came from, with her on the far side.
          const [s, c] = [Math.sin(keel.yaw), Math.cos(keel.yaw)];
          const side = (p.x - at.x) * c - (p.z - at.z) * s > 0 ? -1 : 1;
          position.set(at.x - s * (2.9 - 0.06 * t) + c * side * 0.9, 0, at.z - c * (2.9 - 0.06 * t) - s * side * 0.9);
          position.y = world.heightAt(position.x, position.z) + 1.3;
          target.set(at.x + s * 0.7, at.y + 0.1, at.z + c * 0.7);
          return innerWidth < innerHeight ? 64 : 46;
        }
        position.set(at.x + Math.sin(a) * far, at.y + 0.62, at.z + Math.cos(a) * far);
        target.copy(at);
        return innerWidth < innerHeight ? 62 : 44;
      }, 0);
      ui.say(lines.slice(0, 1));
      input.clear();
      yield () => !ui.speaking;
      if (eyes) p.copy(kneels);
      stage.camera.play(wide, 0);
      lines = lines.slice(1);
    }
    ui.say(lines);
    input.clear();
    yield () => !ui.speaking;
    state.player.gesture = 'none';
    stage.camera.release(0.8);
    stage.cinematic(false);
    yield 0.5;
  }

  /** At the table. What she says weighs on her, and then eight people come in out of the rain and say it was them. */
  /** Down off the hill with his hand on her arm, and Bosun left behind. */
  private *ledAway(): Scene {
    const { game, life, world, state, colliders } = this.deps;
    const { stage, clock } = game;
    const { farField, lockup } = world.sites;
    const p = state.player;
    if (!farField || !lockup || !life.people?.escort || Math.hypot(p.position.x - farField.body.x, p.position.z - farField.body.z) > 25) return;
    yield* stage.fade(1, 0.35);
    // The easiest ten metres downhill, more or less towards the pier, with nothing in the way.
    const home = Math.atan2(lockup.position.x - p.position.x, lockup.position.z - p.position.z);
    const far = 10;
    let best = { yaw: home, from: p.position.clone() };
    let least = Infinity;
    for (const back of [0, 3, 6]) {
      for (let i = 0; i < 24; i++) {
        const yaw = home + ((i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI) / 12;
        const from = new THREE.Vector3(p.position.x + Math.sin(home + Math.PI / 2) * back, 0, p.position.z + Math.cos(home + Math.PI / 2) * back);
        let worth = Math.ceil(i / 2) * 0.35 + back * 0.1;
        let last = world.heightAt(from.x, from.z);
        for (let d = 0.5; d <= far + 4; d += 0.5) {
          const x = from.x + Math.sin(yaw) * d;
          const z = from.z + Math.cos(yaw) * d;
          const y = world.heightAt(x, z);
          worth += Math.max(0, Math.abs(y - last) - 0.12) * 14 + (d <= far && colliders.blocks(x, y + 0.7, z, 0.75) ? 8 : 0);
          last = y;
        }
        if (worth < least) [least, best] = [worth, { yaw, from }];
      }
    }
    const { yaw, from } = best;
    stage.place(from, yaw);
    p.gesture = 'led';
    life.people.escort('sergeant');
    let gone = 0;
    const walk = (dt: number) => {
      gone += dt * 1.12;
      p.position.set(from.x + Math.sin(yaw) * gone, 0, from.z + Math.cos(yaw) * gone);
      p.position.y = world.heightAt(p.position.x, p.position.z);
      p.velocity.set(Math.sin(yaw) * 1.12, 0, Math.cos(yaw) * 1.12);
      p.yaw = yaw;
    };
    const walked = (metres: number) => () => {
      walk(clock.dt);
      return gone > metres;
    };
    // Coming down towards us, and then from behind, with the whole island in front of them.
    const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
    const hand = colliders.blocks(from.x + fx * 7 + fz * 1.6, world.heightAt(from.x + fx * 7 + fz * 1.6, from.z + fz * 7 - fx * 1.6) + 1, from.z + fz * 7 - fx * 1.6, 0.4) ? -1 : 1;
    stage.camera.play((t, position, target) => {
      position.set(from.x + fx * 7.4 + fz * 1.5 * hand, 0, from.z + fz * 7.4 - fx * 1.5 * hand);
      position.y = Math.max(world.heightAt(position.x, position.z) + 0.75, p.position.y + 0.5);
      target.copy(p.position).setY(p.position.y + 1.2 - t * 0.02);
      return 38;
    });
    yield walked(0.6);
    game.director.run(stage.fade(0, 0.5));
    yield walked(5);
    const eye = new THREE.Vector3(p.position.x - fx * 4.2 + fz * 1.1 * hand, 0, p.position.z - fz * 4.2 - fx * 1.1 * hand);
    eye.y = Math.max(world.heightAt(eye.x, eye.z) + 0.6, p.position.y + 1.75);
    stage.camera.play((t, position, target) => {
      position.copy(eye);
      position.y += t * 0.12;
      target.set(p.position.x + fx * 3, p.position.y + 0.9, p.position.z + fz * 3);
      return 46;
    });
    yield walked(far - 0.4);
  }

  private *question(step: Extract<Step, { do: 'question' }>): Scene {
    const { game, life, ui, input, world, state } = this.deps;
    const { stage } = game;
    const { events } = this.ctx;
    const table = world.sites.lockup?.table ?? { position: game.spot('pub')!.clone(), yaw: 0 };
    stage.cinematic(true);
    events.emit('case:turn', { to: 'taken' });
    yield* this.ledAway();
    yield* stage.fade(1, 0.8);
    life.people?.escort?.(null);
    life.mourn?.(null);
    world.lockup?.(true, true);
    state.lockup = 'room';
    const { position: mid, yaw } = table;
    const side = (far: number, turn = 0, aside = 0) => new THREE.Vector3(mid.x + Math.sin(yaw + turn) * far + Math.cos(yaw) * aside, mid.y, mid.z + Math.cos(yaw + turn) * far - Math.sin(yaw) * aside);
    life.people?.gather?.([{ id: 'sergeant', at: side(-0.86), yaw, pose: 'write' }]);
    // The one lamp throws a shadow behind him too.
    const shadows = (world.object?.userData.hold as { figures?: { x: number; z: number; tall: number }[] } | undefined)?.figures;
    if (shadows) shadows.splice(0, 3, { x: side(-0.86).x, z: side(-0.86).z, tall: 1.4 });
    stage.place(side(0.86), yaw + Math.PI);
    state.player.gesture = 'table';
    this.side.set(Math.cos(yaw), 0, -Math.sin(yaw));
    this.speaker = 'them';
    this.voice = 'sergeant';
    this.wide = 0;
    this.facing = true;
    life.people?.talk('sergeant');
    stage.camera.play(this.shot);
    yield 0.4;
    yield* stage.fade(0, 1.2);
    yield* this.speak('sergeant', step.opening);
    const most = step.asks.length * 2;
    const meter = belief(ui.root, most);
    let weight = 0;
    for (const ask of step.asks) {
      yield* this.speak('sergeant', this.chosen(ask.lines));
      if (ask.clue) this.note(ask.clue);
      this.speaker = 'her';
      ui.root.classList.add('answering');
      const answer = answers(ui.root, input, ask.replies.map((r) => r.say), () => this.deps.click());
      yield () => answer() !== null;
      ui.root.classList.remove('answering');
      const reply = ask.replies[answer()!];
      if (reply.mark) this.kept.marks.push(reply.mark);
      weight += reply.weight;
      meter.set(most - weight);
      yield* this.speak('sergeant', [{ who: HER, text: reply.say }, ...reply.then]);
    }
    // More than a small lie to the question, and he has stopped writing.
    const straight = weight <= step.asks.length;
    this.kept.marks.push(straight ? 'honest' : 'crooked');
    yield* this.speak('sergeant', straight ? step.straight : step.crooked);
    meter.end();
    if (step.confess.length) {
      events.emit('case:turn', { to: 'confess' });
      life.people?.talk(null);
      this.facing = false;
      for (const { who, lines } of step.confess) {
        // Each stands at the end of the table, in the light of the one lamp.
        yield* stage.fade(1, 0.16);
        const at = side(0.25, 0, 1.25);
        life.people?.gather?.([{ id: 'sergeant', at: side(-0.86), yaw, pose: 'write' }, { id: who, at, yaw: yaw - Math.PI / 2 - 0.35, pose: 'confess' }]);
        const tall = who === 'tadhg' ? 1.05 : 1.42;
        const wider = 12 * clamp((1.2 - innerWidth / innerHeight) / 0.7);
        const them = (t: number, position: THREE.Vector3, target: THREE.Vector3) => {
          position.copy(side(-0.55, 0, -1.25 + t * 0.03));
          position.y = mid.y + 1.5;
          target.copy(at).setY(mid.y + tall);
          return 36 + wider;
        };
        // He looks up from the page at each of them, from down where they are standing.
        const him = (t: number, position: THREE.Vector3, target: THREE.Vector3) => {
          position.copy(side(0.62, 0, 0.72 - t * 0.02));
          position.y = mid.y + 1.42;
          target.copy(side(-0.86)).setY(mid.y + 1.14);
          return 36 + wider;
        };
        let on: typeof them | null = null;
        for (const l of lines) {
          const next = l.who === called('sergeant') ? him : them;
          if (next !== on) stage.camera.play((on = next));
          if (stage.dark > 0) {
            yield 0.1;
            yield* stage.fade(0, 0.16);
          }
          yield* this.speak(who, [l]);
        }
      }
      life.people?.gather?.([{ id: 'sergeant', at: side(-0.86), yaw, pose: 'write' }]);
      this.speaker = 'them';
      this.voice = 'sergeant';
      stage.camera.play(this.shot, 0.4);
      this.facing = true;
    }
    yield* this.speak('sergeant', step.last);
    this.facing = false;
    ui.say([]);
    events.emit('case:turn', { to: 'cell' });
    yield* stage.fade(1, 1.4);
    state.player.gesture = 'none';
    life.people?.talk(null);
    this.leaveRoom();
  }

  /** Out of the lock-up, in the dark. */
  private leaveRoom(): void {
    const { state, world, life, game } = this.deps;
    state.lockup = undefined;
    world.lockup?.(false);
    if (world.sites.lockup) this.boxUp(world.sites.lockup.under.position, 0);
    if (this.kennelled) life.command({ do: 'follow' });
    this.kennelled = false;
    life.people?.gather?.(null);
    this.due.clear();
    game.stage.camera.release(0);
  }

  /** Shut in for the night, or out through the door that sticks. */
  /** How she did, once it is over: whether she was straight with him, how often they had hold of her, and how sure she was at the end. */
  private *verdict(): Scene {
    const { game, ui, input } = this.deps;
    const { stage } = game;
    const { marks } = this.kept;
    const count = (m: string) => marks.filter((x) => x === m || x.startsWith(m)).length;
    stage.cinematic(true);
    yield* stage.fade(1, 1.2);
    const caught = marks.filter((m) => m.startsWith('caught')).length;
    const wrong = count('accused:');
    const shown = count('mistaken');
    const night = { honest: marks.includes('honest'), caught, wrong, shown };
    let paper: HTMLCanvasElement | null = null;
    void frontPage(this.photograph, night).then((p) => (paper = p));
    yield () => paper !== null;
    const done = closed(ui.root, input, [
      { what: 'With the sergeant', how: marks.includes('honest') ? 'You told him the truth, and it did you no good at all' : 'He has small marks beside some of it', good: marks.includes('honest') },
      { what: 'In the dark', how: caught ? `They had hold of you ${caught === 1 ? 'once' : caught === 2 ? 'twice' : `${caught} times`}` : 'Four guards, and not one of them saw you', good: !caught },
      { what: 'On the pier', how: wrong ? `You named ${wrong === 1 ? 'somebody' : `${wrong} people`} who had not done it` : shown ? `The right man, and ${shown === 1 ? 'one page' : `${shown} pages`} too many` : 'The right man, and the right page every time', good: !wrong && shown < 2 },
    ], this.alone ? 'Back to the title' : 'On to Friday', paper!, async () => {
      const blob = await new Promise<Blob | null>((yes) => paper!.toBlob(yes, 'image/jpeg', 0.9));
      return blob ? keep(blob, `skerrylight-front-page-${this.ctx.seed}.jpg`) : 'That one did not come out. Try again.';
    });
    yield done;
    input.clear();
    ui.root.querySelector('.closed')?.remove();
  }

  private *cell(out: boolean, from: THREE.Vector3 | null = null): Scene {
    const { game, state, world, life } = this.deps;
    const { stage } = game;
    const { lockup } = world.sites;
    stage.cinematic(true);
    if (stage.dark < 1) yield* stage.fade(1, 0.5);
    if (out || !lockup) {
      this.leaveRoom();
      if (from) stage.place(from.clone(), 0);
      else if (lockup) {
        // Along the wall, whichever way is nearer to where she is going: with her back to it the view behind her would be of the roof.
        const to = this.deps.game.spot('ingrid-door') ?? lockup.position;
        stage.place(lockup.position, lockup.yaw + Math.PI);
        const way = this.deps.game.wayTo(to);
        const near = (a: number) => Math.cos(lockup.yaw + Math.PI + a - way);
        stage.place(lockup.position, lockup.yaw + Math.PI + (near(1.4) > near(-1.4) ? 1.4 : -1.4));
      }
      this.ctx.events.emit('case:turn', { to: 'out' });
      state.hiding = true;
    } else {
      world.lockup?.(true, true);
      state.lockup = 'cell';
      stage.place(lockup.cell.position, lockup.cell.yaw);
      life.people?.gather?.([]);
      this.due.clear();
      this.ctx.events.emit('case:turn', { to: 'cell' });
      // From the window, by what light it lets in: her, and the shut door.
      const { cell, window } = lockup;
      const [fx, fz] = [Math.sin(cell.yaw), Math.cos(cell.yaw)];
      const eye = new THREE.Vector3(window.x - fz * 0.42, cell.position.y + 1.36, window.z + fx * 0.42);
      const head = cell.position.clone().setY(cell.position.y + 1.46);
      const wide = innerWidth < innerHeight ? 1.35 : 1;
      stage.camera.play((t, position, target) => {
        position.copy(eye).lerp(head, 0.016 * Math.min(t, 14));
        target.copy(head);
        stage.camera.sharp = position.distanceTo(head);
        return 44 * wide;
      });
      yield 1.7;
      yield* stage.fade(0, 2.2);
      this.deps.ui.say(shutIn);
      yield () => !this.deps.ui.speaking;
      yield 0.4;
      yield* stage.fade(1, 0.3);
    }
    stage.camera.release(0);
    stage.camera.behindPlayer();
    yield 0.3;
    stage.cinematic(false);
    yield* stage.fade(0, 1.6);
  }

  /** The two of them from the side, with his torch on her, wherever there is room to stand. */
  private nabbed(by: { x: number; y: number; z: number } | null): void {
    if (!by) return;
    const { game, state, world, colliders } = this.deps;
    const p = state.player.position;
    const from = Math.atan2(p.x - by.x, p.z - by.z);
    const [mx, mz] = [(p.x + by.x) / 2, (p.z + by.z) / 2];
    const free = (turn: number) => {
      let n = 0;
      for (const far of [0.9, 1.5, 2.1, 2.6]) {
        const [x, z] = [mx + Math.sin(from + turn) * far, mz + Math.cos(from + turn) * far];
        if (!colliders.blocks(x, p.y + 1.4, z, 0.3) && world.heightAt(x, z) < p.y + 1) n++;
      }
      return n;
    };
    // On a narrow screen from more behind one of them, so that they are closer together.
    const upright = innerWidth < innerHeight;
    const turn = (upright ? [0.7, -0.7, 0.5, -0.5, 1, -1] : [1.3, -1.3, 0.8, -0.8, 1.8, -1.8]).reduce((best, a) => (free(a) > free(best) ? a : best));
    game.stage.camera.play((t, position, target) => {
      const a = from + turn - Math.sign(turn) * Math.min(t, 6) * 0.03;
      const far = 2.5 - Math.min(t, 6) * 0.05;
      position.set(mx + Math.sin(a) * far, 0, mz + Math.cos(a) * far);
      position.y = Math.max(p.y + 1.5, world.heightAt(position.x, position.z) + 0.6);
      target.set(mx, (p.y + by.y) / 2 + 1.32, mz);
      return upright ? 54 : 40;
    }, 0.25);
  }

  private *chase(step: Extract<Step, { do: 'chase' }>): Scene {
    const { game, ui, chase, state } = this.deps;
    const { stage } = game;
    const to = game.spot(step.to);
    if (!to) return;
    ui.say([{ text: step.how, hold: read({ text: step.how }) + 1 }]);
    if (!chase) return yield* this.reach(step.goal, () => to, 9, null);
    const { heat } = step;
    let caught = 0;
    let spared = false;
    state.hiding = true;
    game.task = { text: step.goal, at: () => to };
    // Everybody else has been in bed for hours.
    this.deps.life.people?.hide?.(true);
    chase.start({ to, heat: step.heat, radius: 8 });
    try {
      while (chase.state !== 'there') {
        yield () => {
          game.goal = to;
          return chase.state !== 'running' || !!chase.turn || this.passing;
        };
        if (this.passing) {
          spared = true;
          stage.cinematic(true);
          yield* stage.fade(1, 0.6);
          chase.stop();
          this.nearby(to);
          stage.camera.release(0);
          stage.camera.behindPlayer();
          yield 0.2;
          stage.cinematic(false);
          yield* stage.fade(0, 0.8);
          break;
        }
        // The moment that each of the two nights has in it.
        if (chase.turn) {
          yield* chase.scene(stage, ui, game.clock);
          continue;
        }
        if (chase.state !== 'caught') continue;
        this.kept.marks.push(`caught${heat}`);
        const said = step.caught[Math.min(caught++, step.caught.length - 1)] ?? [];
        stage.cinematic(true);
        this.nabbed(chase.held);
        ui.say(said);
        yield 0.8;
        yield () => !ui.speaking;
        yield* stage.fade(1, 0.5);
        chase.again();
        stage.camera.release(0);
        stage.camera.behindPlayer();
        yield 0.2;
        stage.cinematic(false);
        yield* stage.fade(0, 0.7);
      }
    } finally {
      this.passing = false;
      chase.stop();
      this.deps.life.people?.hide?.(false);
      game.task = null;
      game.goal = null;
    }
    this.kept.marks.push(`chase${step.heat}:${spared ? 'spared' : caught ? 'caught' : 'clean'}`);
    const words = caught ? step.poor : step.good;
    ui.say(words);
    yield () => !ui.speaking;
  }

  /** Monday night, in the house with the blue door: somebody overhead, and then a light going off up the road. */
  private *roof(): Scene {
    const { game, life, world, follow, colliders, state } = this.deps;
    const { events } = this.ctx;
    const { stage } = game;
    const { una } = world.sites;
    const to = game.spot('farfield');
    if (!una || !follow || !to) return;
    stage.cinematic(true);
    yield* stage.fade(1, 1.2);
    game.openDay(LATE, 0);
    life.people?.hide?.(true);
    state.hiding = true;
    const { position: step, yaw } = una;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    stage.place(step.clone(), yaw);
    life.placeDog(new THREE.Vector3(step.x + c * 0.9, step.y, step.z - s * 0.9), yaw);
    // On the ridge of the thatch, where the ropes cross.
    const top = new THREE.Vector3(step.x - s * 4.1 + c * 1.7, 0, step.z - c * 4.1 - s * 1.7);
    top.y = Math.max(colliders.roofAt(top.x, top.z), step.y + 3.4);
    follow.plan(step, to);
    const lean = (out: number, up: number) => new THREE.Vector3(step.x + s * out + c * 2.4, step.y + up, step.z + c * out - s * 2.4);
    follow.perch(top, yaw + 1.1, lean(0.75, 0), lean(-0.35, 2.75));
    events.emit('peril:beat', { id: 'roof', beat: 'start' });
    yield 0.8;
    yield* this.speak('nora', roof.start.map((l) => ({ ...l, who: HER })));
    // From across the yard, with the sky behind whoever is up there, and high enough that no wall stands between.
    const yard = (near: number, position: THREE.Vector3): THREE.Vector3 => position.set(step.x + s * near + c * 4.4, 0, step.z + c * near - s * 4.4);
    const walled = (up: number, at = 1.3): boolean =>
      [11.5, 10.5, 9.5].some((near) => {
        const from = yard(near, new THREE.Vector3());
        from.y = world.heightAt(from.x, from.z) + up;
        for (let k = 0; k < 0.8; k += 0.04) if (colliders.blocks(lerp(from.x, step.x, k), lerp(from.y, step.y + at, k), lerp(from.z, step.z, k), 0.2)) return true;
        return false;
      });
    // Down to her feet if it can be, or the wall fills the bottom of an upright picture.
    const eye = [1.1, 1.5, 1.9, 2.3, 2.7, 3.1, 3.5].find((up) => !walled(up, 0.3)) ?? [1.1, 1.5, 1.9, 2.3, 2.7, 3.1].find((up) => !walled(up)) ?? 2.3;
    stage.camera.play((t, position, target) => {
      yard(11.5 - Math.min(t, 9) * 0.22, position);
      position.y = world.heightAt(position.x, position.z) + eye;
      target.set(step.x - s * 2, step.y + 2.7, step.z - c * 2);
      return innerWidth < innerHeight ? 58 : 40;
    });
    events.emit('peril:beat', { id: 'roof', beat: 'step', position: top });
    yield* stage.fade(0, 1);
    yield* this.speak('nora', roof.step.map((l) => ({ ...l, who: HER })));
    yield 0.8;
    yield* stage.fade(1, 0.5);
    // Out past whatever wall is in the way.
    follow.start(follow.inSight(step.clone().setY(step.y + 0.4), AHEAD));
    events.emit('peril:beat', { id: 'roof', beat: 'light' });
    let found = false;
    const stand = new THREE.Vector3();
    /** Whether he can be seen from `stand`. */
    const sees = (him: THREE.Vector3): boolean => {
      const far = Math.hypot(him.x - stand.x, him.z - stand.z);
      for (let d = 0; d < far - 1; d += 0.5) {
        const k = d / far;
        const [x, y, z] = [lerp(stand.x, him.x, k), lerp(stand.y, him.y + 0.9, k), lerp(stand.z, him.z, k)];
        if (y < world.heightAt(x, z) + 0.2 || (y < colliders.roofAt(x, z) + 0.2 && y > world.heightAt(x, z) + 2) || colliders.blocks(x, y, z, 0.12)) return false;
      }
      return true;
    };
    const watch = (him: THREE.Vector3): void => {
      // From out on the road behind him, wherever there is a clear view: from the step he is a spark in the grass.
      const back = Math.atan2(step.x - him.x, step.z - him.z);
      for (const far of [15, 12, 9]) for (const turn of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.3, -1.3]) {
        const [x, z] = [him.x + Math.sin(back + turn) * far, him.z + Math.cos(back + turn) * far];
        stand.set(x, world.heightAt(x, z) + 1.9, z);
        if (sees(him)) return;
      }
      // Or from the step, and from high enough to see over whatever wall is between.
      for (let rise = 0; rise < 2.5; rise += 0.35) {
        stand.set(step.x + s * 0.6 + c * 0.4, step.y + 1.7 + rise, step.z + c * 0.6 - s * 0.4);
        if (sees(him)) return;
      }
    };
    stage.camera.play((t, position, target) => {
      const him = follow.target;
      if (!t || !found) watch(him);
      found = true;
      position.copy(stand);
      target.set(him.x, him.y + 0.9, him.z);
      return 34 - Math.min(t, 8) * 0.8;
    });
    yield* stage.fade(0, 0.7);
    yield* this.speak('nora', roof.light.map((l) => ({ ...l, who: HER })));
    events.emit('peril:beat', { id: 'roof', beat: 'away' });
    // And back at the two of them on the step, by what light comes out past them.
    const out = this.clearTurn(step, yaw, 3.4, [0.35, -0.35, 0.6, -0.6, 0.1, -0.1]);
    this.lit.set(step.x + Math.sin(yaw + out + 0.4) * 1.9, step.y + 1.6, step.z + Math.cos(yaw + out + 0.4) * 1.9);
    this.lamplit = true;
    stage.camera.play((t, position, target) => {
      const a = yaw + out - 0.012 * t;
      const far = 3.3 - 0.07 * Math.min(t, 9);
      position.set(step.x + Math.sin(a) * far, 0, step.z + Math.cos(a) * far);
      position.y = Math.max(step.y + 1.15, world.heightAt(position.x, position.z) + 0.7);
      target.set(step.x + c * 0.3, step.y + 1.05, step.z - s * 0.3);
      return innerWidth < innerHeight ? 48 : 36;
    });
    yield* this.speak('nora', roof.away.map((l) => ({ ...l, who: HER })));
    yield* stage.fade(1, 0.5);
    this.lamplit = false;
    follow.stop();
  }

  /** Friday, before light. She is not the first on the strand, and whoever it is comes up into the grass to look for her. All she can do is lie there. */
  private *strand(): Scene {
    const { game, life, world, strand, ui, input, state } = this.deps;
    const { events } = this.ctx;
    const { stage } = game;
    const { keel } = world.sites;
    if (!strand || !keel) return;
    stage.cinematic(true);
    yield* stage.fade(1, 0.8);
    const { position: mark } = keel;
    const lair = strand.lair(keel);
    const down = Math.atan2(mark.x - lair.x, mark.z - lair.z);
    const [s, c] = [Math.sin(down), Math.cos(down)];
    // Bosun is on her left, and whoever it is comes up on her right.
    stage.place(lair.clone(), down);
    const dog = new THREE.Vector3(lair.x + c * 0.8 + s * 0.1, 0, lair.z - s * 0.8 + c * 0.1);
    dog.y = world.heightAt(dog.x, dog.z);
    life.placeDog(dog, down);
    life.command({ do: 'sit', at: dog, yaw: down });
    life.people?.hide?.(true);
    state.hiding = true;
    state.player.crouch = 1;
    const { flame } = state.player;
    state.player.flame = 0;
    strand.begin(keel);
    const him = new THREE.Vector3();
    const upright = innerWidth < innerHeight;
    // Down among the grass, just behind the two of them.
    const low = (back: number, across: number, high: number) => (position: THREE.Vector3) => {
      position.set(lair.x - s * back + c * across, 0, lair.z - c * back - s * across);
      position.y = Math.max(world.heightAt(position.x, position.z), lair.y) + high;
    };
    const above = low(2.7, upright ? -0.2 : -0.75, 1.3);
    const beside = low(1.9, upright ? -0.45 : -0.8, 0.7);
    const count = { moved: 0, still: 0, held: 0 };
    let hud: Hud | null = null;
    try {
      events.emit('peril:beat', { id: 'strand', beat: 'start' });
      stage.camera.play((t, position, target) => {
        above(position);
        him.lerp(strand.position, 0.05);
        target.copy(him).y += 0.75;
        return (upright ? 50 : 33) - Math.min(t, 16) * 0.35;
      });
      him.copy(strand.position);
      yield* stage.fade(0, 1);
      yield 1.8;
      yield* this.speak('nora', shore.start.slice(0, 1).map((l) => ({ ...l, who: HER })));
      // The one boot, and the mark going from under it.
      const { yaw: out } = keel;
      const [ks, kc] = [Math.sin(out), Math.cos(out)];
      stage.camera.play((t, position, target) => {
        const at = strand.position;
        position.set(at.x + ks * 1.15 - kc * 2, 0, at.z + kc * 1.15 + ks * 2);
        position.y = world.heightAt(position.x, position.z) + 0.42;
        target.set(at.x + ks * 0.3, at.y + 0.16, at.z + kc * 0.3);
        this.deps.camera.sharp = position.distanceTo(target);
        return (upright ? 46 : 34) - Math.min(t, 8) * 0.3;
      });
      yield* this.speak('nora', shore.start.slice(1).map((l) => ({ ...l, who: HER })));
      yield 0.8;
      stage.camera.play((t, position, target) => {
        above(position);
        him.copy(strand.position);
        target.copy(him).y += 0.75;
        return (upright ? 46 : 27) - Math.min(t, 16) * 0.2;
      });
      yield 0.7;
      strand.listen();
      events.emit('peril:beat', { id: 'strand', beat: 'covered', position: dog });
      yield 0.9;
      yield* this.speak('nora', shore.stop.map((l) => ({ ...l, who: HER })));
      ui.say(shore.call);
      events.emit('peril:beat', { id: 'strand', beat: 'call', position: strand.position });
      yield shore.call[0].hold ?? 3;
      hud = new Hud(ui.root);
      hud.show(true);
      game.task = { text: shore.stay.goal, at: () => lair };
      const close = (apart: number) => {
        const at = new THREE.Vector3(lair.x + s * apart - c * 0.7, 0, lair.z + c * apart + s * 0.7);
        at.y = world.heightAt(at.x, at.z);
        return at;
      };
      strand.approach(close(2.6));
      stage.camera.play((_, position, target) => {
        beside(position);
        him.lerp(strand.position, 0.06);
        target.copy(him).y += 1.05 + 0.35 * clamp(1 - him.distanceTo(lair) / 9);
        return upright ? 58 : 46;
      }, 2.2);
      // He comes on while he is still talking.
      yield () => !ui.speaking;
      ui.say([{ text: shore.stay.how, hold: read({ text: shore.stay.how }) }]);
      input.clear();
      let told = false;
      let sure = 0;
      yield () => {
        const { dt } = game.clock;
        const stirs = Math.hypot(input.move.x, input.move.y) > 0.35 || input.take('jump') || input.take('use') || input.take('whistle');
        count.held = stirs ? count.held + dt : 0;
        if (strand.position.distanceTo(lair) < 6 && !told) {
          told = true;
          events.emit('peril:beat', { id: 'strand', beat: 'edge', position: strand.position });
          if (!ui.speaking) ui.say(shore.near);
        }
        // A twitch is nothing. Anybody who goes on with it is heard.
        const heard = told && count.held > 0.25;
        sure = heard ? 1 : Math.max(0, sure - dt * 0.35);
        if (heard) {
          count.held = -1.5;
          count.still = 0;
          if (!count.moved++) {
            ui.say(shore.moved);
            events.emit('peril:beat', { id: 'strand', beat: 'call', position: strand.position });
            strand.approach(close(1.75));
          }
        }
        hud!.look(strand.near || told ? 'looking' : 'hidden', sure);
        if (strand.near) count.still += dt;
        return count.still > 6.5 && !ui.speaking;
      };
      hud.dispose();
      hud = null;
      game.task = null;
      strand.leave();
      events.emit('peril:beat', { id: 'strand', beat: 'away' });
      // The lights first, and then him against them.
      stage.camera.play((_, position, target) => {
        above(position);
        target.copy(strand.torch);
        return upright ? 40 : 26;
      });
      yield 2.4;
      stage.camera.play((_, position, target) => {
        above(position);
        him.lerp(strand.position, 0.08);
        target.copy(him).y += 1.1;
        return upright ? 54 : 40;
      });
      yield 1.2;
      yield* this.speak('nora', shore.away.map((l) => ({ ...l, who: HER })));
      yield* stage.fade(1, 0.8);
    } finally {
      hud?.dispose();
      strand.end();
      world.rubbed?.(1);
      delete state.player.crouch;
      state.player.flame = flame;
      state.hiding = false;
      game.task = null;
      life.people?.hide?.(false);
      life.command({ do: 'follow' });
    }
    this.kept.marks.push(`strand:${count.moved ? 'moved' : 'still'}`);
    stage.camera.release(0);
    stage.camera.behindPlayer();
    stage.cinematic(false);
    yield* stage.fade(0, 0.9);
  }

  /** Tuesday, first thing: what he was at. */
  private *morning(): Scene {
    const { game, world, follow, colliders } = this.deps;
    const { stage } = game;
    const { una } = world.sites;
    if (!una || !follow || !follow.knots.tie(ALONG)) return;
    const { at, out } = follow.knots.thatch;
    stage.cinematic(true);
    yield* stage.fade(1, 0.6);
    const { position: step, yaw } = una;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    // In the yard, looking up at it.
    const yard = new THREE.Vector3(step.x + s * 3 + c * 0.6, 0, step.z + c * 3 - s * 0.6);
    yard.y = world.heightAt(yard.x, yard.z);
    if (!colliders.blocks(yard.x, yard.y + 0.8, yard.z, 0.3)) stage.place(yard, yaw + Math.PI);
    stage.camera.play((t, position, target) => {
      const near = 6.6 - Math.min(t, 8) * 0.12;
      position.set(step.x + s * near + c * 3.6, 0, step.z + c * near - s * 3.6);
      position.y = world.heightAt(position.x, position.z) + 1.75;
      target.copy(at).y += 0.1;
      return innerWidth < innerHeight ? 58 : 40;
    });
    yield* stage.fade(0, 0.8);
    yield 1.1;
    yield* this.speak('nora', [{ ...roof.morning[0], who: HER }]);
    stage.camera.play((t, position, target) => {
      position.copy(at).addScaledVector(out, 0.62 - Math.min(t, 6) * 0.025);
      position.x += c * 0.12;
      position.z -= s * 0.12;
      position.y += 0.04;
      target.copy(at);
      stage.camera.sharp = position.distanceTo(at);
      return innerWidth < innerHeight ? 44 : 30;
    });
    yield* this.speak('nora', roof.morning.slice(1).map((l) => ({ ...l, who: HER })));
    yield* stage.fade(1, 0.6);
    stage.camera.release(0);
    stage.camera.behindPlayer();
    stage.cinematic(false);
    yield* stage.fade(0, 0.7);
  }

  /** Up the hill after the lantern. If it is a long way she is set down for the last of it further on. */
  private *follow(step: Extract<Step, { do: 'follow' }>): Scene {
    const { game, life, world, follow, ui, state } = this.deps;
    const { stage } = game;
    const { una } = world.sites;
    const to = game.spot(step.to);
    if (!una || !follow || !to) return;
    stage.cinematic(true);
    if (stage.dark < 1) yield* stage.fade(1, 0.8);
    if (Math.abs(game.weather.day - LATE) > 0.05) game.openDay(LATE, 0);
    life.people?.hide?.(true);
    const length = follow.plan(una.position, to);
    // The first of it out of the village, and the last of it to the wall.
    const legs = length > 330 ? [[0, 95], [length - 190, length]] : [[0, length]];
    const whole = legs.reduce((sum, [a, b]) => sum + b - a, 0);
    let walked = 0;
    let told = 0;
    let turns = 0;
    let covers = 0;
    const at = new THREE.Vector3();
    game.task = { text: step.goal, at: () => follow.target, back: () => follow.back };
    try {
      for (const [from, end] of legs) {
        // Out from under the eaves, so that there is a view.
        const yaw = follow.point(from || Math.min(9, end / 4), at);
        stage.place(at.clone(), yaw);
        life.placeDog(at.set(at.x + Math.cos(yaw), 0, at.z - Math.sin(yaw)).setY(world.heightAt(at.x, at.z)), yaw);
        follow.start(from + AHEAD);
        this.deps.camera.shoulder = true;
        stage.camera.release(0);
        stage.camera.behindPlayer();
        stage.cinematic(false);
        yield* stage.fade(0, 1);
        if (!from) ui.say([{ text: step.how, hold: read({ text: step.how }) + 0.5 }]);
        const over = () => this.passing || follow.state === 'there' || (end < length && follow.along >= end && follow.calm);
        const astray = () => follow.target.distanceTo(state.player.position) > ASTRAY;
        const watch = () => {
          game.goal = follow.target;
          const done = (walked + follow.along - from) / whole;
          if (follow.turns > turns) {
            const said = step.looks[Math.min(turns++, step.looks.length - 1)];
            if (said) ui.say(said);
          } else if (follow.seen > covers) ui.say([step.near[Math.min(covers++, step.near.length - 1)]]);
          else if (told < step.lines.length && done > (told + 0.6) / (step.lines.length + 0.4) && follow.calm && !ui.speaking) ui.say([step.lines[told++]]);
          return over() || astray();
        };
        yield watch;
        while (!over()) {
          // Lost altogether, or gone off another way. She picks him up again further along the road.
          stage.cinematic(true);
          yield* stage.fade(1, 0.7);
          const back = follow.point(Math.max(2, follow.along - AHEAD), at);
          stage.place(at.clone(), back);
          life.placeDog(at.set(at.x + Math.cos(back), 0, at.z - Math.sin(back)).setY(world.heightAt(at.x, at.z)), back);
          stage.camera.behindPlayer();
          stage.cinematic(false);
          yield* stage.fade(0, 0.8);
          yield watch;
        }
        walked += end - from;
        game.goal = null;
        stage.cinematic(true);
        if (this.passing) {
          yield* stage.fade(1, 0.6);
          follow.stop();
          const yaw = follow.point(Math.max(2, length - AHEAD), at);
          stage.place(at.clone(), yaw);
          stage.camera.release(0);
          stage.camera.behindPlayer();
          yield* stage.fade(0, 0.6);
          break;
        }
        if (end < length) {
          yield* stage.fade(1, 0.9);
          follow.stop();
        }
      }
      yield 0.6;
      yield* this.speak('nora', step.lost.map((l) => ({ ...l, who: HER })));
      yield* stage.fade(1, 1.4);
    } finally {
      this.passing = false;
      follow.stop();
      this.deps.camera.shoulder = false;
      game.task = null;
      game.goal = null;
      state.hiding = false;
      life.people?.hide?.(false);
    }
    this.kept.marks.push(`lantern:${follow.seen ? 'seen' : 'clean'}`);
  }

  private *tape(step: Extract<Step, { do: 'tape' }>): Scene {
    const { game, ui, input, life } = this.deps;
    const { stage } = game;
    stage.cinematic(true);
    const body = this.body('ingrid');
    if (body) {
      // The two of them with their heads over it, above the machine itself.
      life.people!.talk('ingrid');
      this.stand(body.position, body.yaw);
      this.voice = 'ingrid';
      this.speaker = 'them';
      this.tight = this.closer = this.run = this.offer = this.inHand = this.wide = 0;
      this.away = null;
      this.facing = true;
      this.shot(0, new THREE.Vector3(), new THREE.Vector3());
      const both = this.beside();
      stage.camera.play((t, position, target) => {
        if (!both) return this.shot(t, position, target);
        position.copy(this.from);
        target.lerpVectors(this.her, this.them, 0.5);
        // Nearer, the longer they listen.
        position.lerp(target, 0.012 * Math.min(t, 14));
        target.y = this.from.y - (innerWidth < innerHeight ? 0.55 : 0.4);
        this.deps.camera.sharp = position.distanceTo(target);
        this.glow.copy(target).addScaledVector(this.side, 1.1).setY(this.from.y + 0.4);
        return innerWidth < innerHeight ? 50 : 44;
      }, 0.7);
      this.raised = !both;
    }
    ui.root.classList.add('answering');
    const reel = recorder(ui.root, input, this.ctx.events, step.how);
    let done = false;
    while (!done) {
      let said: 'wrong' | 'quiet' | 'right' | null = null;
      yield () => (said = reel()) !== null;
      done = said === 'right';
      if (!done || !body) ui.say(done ? this.chosen(step.right) : said === 'quiet' ? step.quiet : step.wrong);
      if (done && !body) yield () => !ui.speaking;
    }
    ui.root.classList.remove('answering');
    this.raised = false;
    if (body) {
      stage.camera.play(this.shot, 0.5);
      yield* this.speak('ingrid', this.chosen(step.right));
      ui.say([]);
      this.facing = false;
      life.people!.talk(null);
      stage.camera.behindPlayer();
      stage.camera.release(0.9);
      this.deps.state.overShoulder = false;
    }
    this.note(step.clue);
    input.clear();
    stage.cinematic(false);
  }

  /** Torches all round. She says who, and then puts what she found in front of him, a page at a time. */
  private *accuse(step: Extract<Step, { do: 'accuse' }>): Scene {
    const { game, ui, input, life } = this.deps;
    const { stage } = game;
    const { events } = this.ctx;
    let waited = 0;
    yield () => this.come(step.to) || (waited += game.clock.dt) > 11;
    this.hurry(step.to);
    const body = this.body(step.to);
    if (!body) return;
    yield* this.reach(step.goal, () => body.position, 4.5, null);
    // All of them, before anybody chooses where to look from.
    waited = 0;
    yield () => [...this.due.keys()].every((id) => this.come(id)) || (waited += game.clock.dt) > 4;
    this.deps.state.hiding = false;
    game.asideHush();
    stage.cinematic(true);
    this.stand(body.position, body.yaw, 2.3);
    life.people?.talk(step.to);
    // He has kept them where they are since he came ashore.
    life.people?.palms?.(step.right, 'in');
    this.speaker = 'them';
    this.voice = step.to;
    this.tight = this.closer = 0;
    this.wide = 0;
    this.hearth = null;
    this.facing = true;
    this.round = true;
    // He turns to her before anybody chooses where to look at him from.
    yield 1.1;
    this.seen = null;
    stage.camera.play(this.shot, 0.7);
    yield* this.speak(step.to, step.opening);
    let slips = 0;
    const tried = new Set<string>();
    for (let named = false; !named;) {
      const left = step.suspects.filter((s) => !tried.has(s.id));
      this.speaker = 'her';
      ui.say([{ who: HER, text: step.ask, hold: 600 }]);
      ui.root.classList.add('answering');
      let at = -1;
      let stay = 1.8;
      // From face to face while she makes up her mind, and to whoever the player is thinking of.
      const face = (i: number) => {
        at = i;
        this.speaker = 'them';
        this.voice = left[i].id;
        this.tight = 0.4;
        this.closer = 1;
        ui.root.querySelectorAll('.answers button').forEach((b, k) => b.classList.toggle('looked', k === i));
      };
      const answer = answers(ui.root, input, left.map((s) => s.name), () => this.deps.click(), (i) => {
        if (i !== at) face(i);
        stay = 5;
      });
      this.raised = true;
      yield () => {
        if (answer() !== null) return true;
        if ((stay -= game.clock.dt) <= 0) {
          face((at + 1) % left.length);
          stay = 2.8;
        }
        return false;
      };
      this.raised = false;
      ui.root.classList.remove('answering');
      const who = left[answer()!];
      named = who.id === step.right;
      if (named) break;
      slips++;
      tried.add(who.id);
      this.kept.marks.push(`accused:${who.id}`);
      events.emit('case:turn', { to: 'wrong' });
      life.people?.flinch?.(who.id);
      yield* this.speak(who.id, who.wrong ?? []);
    }
    life.people?.flinch?.(step.right);
    yield* this.speak(step.right, step.named);
    for (const claim of step.claims) {
      // Nobody can be left standing there without the one page that answers him.
      if (!claim.proof.some((id) => this.has(id))) this.kept.marks.push(`clue:${claim.proof[0]}`);
      const spent = new Set<string>();
      for (let broken = false; !broken;) {
        yield* this.speak(step.right, claim.says);
        this.speaker = 'them';
        const last = claim.says[claim.says.length - 1];
        ui.say([{ ...last, who: last.who ?? called(step.right), hold: 90 }]);
        ui.root.classList.add('answering');
        this.raised = true;
        const page = notebook(ui.root, input, claim.lie, this.pages.filter((c) => !spent.has(c.id)), () => this.deps.click());
        yield () => page() !== null;
        ui.root.classList.remove('answering');
        this.raised = false;
        const shown = page()!;
        broken = claim.proof.includes(shown.id);
        events.emit('case:turn', { to: broken ? 'proof' : 'wrong' });
        if (broken) {
          life.people?.flinch?.(step.right);
          yield* this.speak(step.right, claim.broken);
        } else {
          slips++;
          this.kept.marks.push('mistaken');
          // What he has laughed off once is not offered to him again.
          spent.add(shown.id);
          yield* this.speak(step.right, claim.wrong[shown.id] ?? claim.otherwise);
        }
      }
    }
    life.people?.palms?.(step.right, null);
    this.kept.marks.push(slips === 0 ? 'case:clean' : slips < 4 ? 'case:good' : 'case:slow');
    events.emit('case:turn', { to: 'over' });
    const off = step.confess.findIndex((l) => l.who === 'Tadhg');
    yield* this.speak(step.right, off < 0 ? step.confess : step.confess.slice(0, off));
    if (off >= 0) yield* this.getaway(step.right, step.confess.slice(off));
    ui.say([]);
    this.round = false;
    this.facing = false;
    life.people?.talk(null);
    stage.camera.behindPlayer();
    stage.camera.release(stage.dark > 0.5 ? 0 : 0.9);
    stage.cinematic(false);
    if (stage.dark > 0) yield* stage.fade(0, 0.6);
  }

  /** Where each of those last brought together is to be. */
  private due = new Map<AnyId, THREE.Vector3>();

  private brought: Gathered[] = [];
  private bring(who: Gathered[], now = false): void {
    this.brought = who;
    this.due.clear();
    for (const w of who) if (w.pose !== 'away') this.due.set(w.id, w.at.clone());
    this.deps.life.people?.gather?.(who, now);
    this.deps.state.asleep = who.find((w) => w.pose === 'sleep')?.id ?? null;
  }

  /** Whether they are there, and not still at home while she looks at the place. */
  private come(id: AnyId): boolean {
    const body = this.body(id);
    const at = this.due.get(id);
    return !!body && (!at || Math.hypot(body.position.x - at.x, body.position.z - at.z) < 1.5);
  }

  /** She has been kept waiting long enough: whoever is still a good way off, on foot, is there now. Otherwise the talk is had with nobody in the picture. */
  private hurry(id: AnyId): void {
    const body = this.body(id);
    const at = this.due.get(id);
    if (body && at && Math.hypot(body.position.x - at.x, body.position.z - at.z) > 6) this.bring(this.brought, true);
  }

  /** He runs for his boat, and gets a little way out in it. Whoever is speaking says what is on the first line, then the rest. */
  private *getaway(who: AnyId, lines: StoryLine[]): Scene {
    const { life, world, state, game } = this.deps;
    const { stage, clock } = game;
    const { people } = life;
    const boat = (world.object?.userData.condy ?? null) as { object: THREE.Object3D; moored: THREE.Vector3; yaw: number; held: boolean; dry?: THREE.Object3D | null } | null;
    const body = this.body(who);
    if (!boat || !boat.object.visible || !body || !people) return yield* this.speak(who, lines);
    const { object: hull, moored } = boat;
    const from = body.position.clone();
    // Whichever end of her looks at open water is the end he goes out by.
    const depth = (yaw: number) => {
      let least = 9;
      for (let d = 4; d <= 24; d += 4) least = Math.min(least, state.tide - world.heightAt(moored.x + Math.sin(yaw) * d, moored.z + Math.cos(yaw) * d));
      return least;
    };
    const yaw = depth(boat.yaw + Math.PI) > depth(boat.yaw) + 0.3 ? boat.yaw + Math.PI : boat.yaw;
    const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
    // The edge of the pier beside her: the last step on the way there that is well above the water.
    const edge = from.clone();
    for (let k = 1; k <= 40; k++) {
      const x = from.x + ((moored.x - from.x) * k) / 40;
      const z = from.z + ((moored.z - from.z) * k) / 40;
      const y = world.heightAt(x, z);
      if (y < state.tide + 0.4) break;
      edge.set(x, y, z);
    }
    const speaking = this.speak(who, lines.slice(0, 1));
    this.speaker = 'them';
    this.voice = 'tadhg';
    const there = people.flee?.(who, edge) ?? null;
    this.ctx.events.emit('saga:shot', { of: 'flee' });
    stage.camera.play((t, position, target) => {
      // Over everybody's shoulders, down the pier to the boat.
      const bx = from.x - edge.x;
      const bz = from.z - edge.z;
      const far = Math.hypot(bx, bz) || 1;
      position.set(from.x + (bx / far) * 5.5 + (bz / far) * 1.6, from.y + 3.3, from.z + (bz / far) * 5.5 - (bx / far) * 1.6);
      target.set(edge.x, edge.y + 0.7, edge.z);
      return 40 - Math.min(t, 6) * 1.2;
    }, 0.35);
    yield* speaking;
    let waited = 0;
    yield () => (there ? there() : true) || (waited += clock.dt) > 9;
    yield* stage.fade(1, 0.18);
    boat.held = true;
    this.sunk = who;
    hull.rotation.set(0, yaw, 0);
    people.aboard?.(who, hull);
    if (!people.aboard) people.gather?.([{ id: who, at: edge, yaw, pose: 'away' }]);
    let way = 0;
    let speed = 0;
    let time = 0;
    let down = 0;
    // Her gunwales awash and the water about his chest, and no lower.
    const floor = (x: number, z: number) => Math.max(world.heightAt(x, z) + 0.3 - state.tide, -0.6);
    const sail = (dt: number) => {
      time += dt;
      // Forty horses, until the water reaches them.
      speed = time < 3 ? Math.min(speed + dt * 2.6, 5) : speed * Math.exp(-dt * 1.15);
      way += speed * dt;
      const x = moored.x + fx * way;
      const z = moored.z + fz * way;
      if (time > 2) down = Math.max(down - dt * (0.05 + Math.min(time - 2, 3) * 0.055), floor(x, z));
      if (boat.dry) boat.dry.visible = down > -0.12;
      const afloat = 1 + down / 0.6;
      hull.position.set(x, state.tide + down + Math.sin(time * 2.1) * 0.03 * afloat, z);
      hull.rotation.set(-0.06 * Math.min(speed / 3, 1) + Math.sin(time * 1.7) * 0.015 * afloat, yaw, Math.sin(time * 1.3) * 0.03 * afloat);
    };
    // Low on the water, off her side: he goes away from us, slower, and then not at all.
    const [sx, sz] = [fz, -fx];
    const side = state.tide - world.heightAt(moored.x + fx * 12 + sx * 7, moored.z + fz * 12 + sz * 7) > state.tide - world.heightAt(moored.x + fx * 12 - sx * 7, moored.z + fz * 12 - sz * 7) ? 1 : -1;
    stage.camera.play((t, position, target) => {
      const lag = Math.min(way, 9);
      position.set(moored.x + fx * (lag + 7.5) + sx * side * 6.2, state.tide + 1.55, moored.z + fz * (lag + 7.5) + sz * side * 6.2);
      target.set(hull.position.x, state.tide + 0.75, hull.position.z);
      return 44 - clamp(t - 4, 0, 5) * 3;
    });
    const until = (seconds: number) => () => {
      sail(clock.dt);
      return time > seconds;
    };
    this.ctx.events.emit('saga:shot', { of: 'boat' });
    yield* stage.fade(0, 0.2);
    yield until(5.2);
    for (const l of lines.slice(1)) {
      const talk = this.speak(who, [l]);
      for (let next = talk.next(); !next.done; next = talk.next()) {
        const wait = next.value;
        let left = typeof wait === 'number' ? wait : 0;
        yield () => {
          sail(clock.dt);
          return typeof wait === 'function' ? wait() : (left -= clock.dt) <= 0;
        };
      }
    }
    yield until(time + 1.6);
    // Somebody had a camera.
    this.photograph = copy(this.deps.view());
    yield* stage.fade(1, 0.4);
  }

  /** The picture for the paper, if she was there to see it this time. */
  private photograph: HTMLCanvasElement | null = null;

  /** Whoever went down with his boat, until the next time people are brought together. */
  private sunk: AnyId | null = null;

  private *scene(id: string, set?: () => void): Scene {
    const { game, ui, state, input, life, world } = this.deps;
    const { stage } = game;
    if (id === 'boat') {
      if (!game.offshore(70)) return this.wake();
      stage.camera.release(0);
      stage.camera.behindPlayer();
      stage.cinematic(false);
      const pier = () => game.spot('pier');
      game.task = { text: 'Row in to the pier', at: pier };
      // The island has its name over it first, and how to row to it comes after.
      game.title('Inis Fáin', 'Inishfan', 'the island your gran left');
      yield* stage.fade(0, 1.8);
      let time = 0;
      let shown = false;
      yield () => {
        time += game.clock.dt;
        if (!shown && time > 3.2) shown = (ui.hint('home'), true);
        if (ui.hintNow === 'home' && time > 13) ui.hint(null);
        return !state.player.boat && game.free;
      };
      ui.hint(null);
      game.task = null;
    }
    if (id === 'gale') {
      const { weather } = game;
      const from = weather.stormOverride ?? 0;
      const hour = weather.day;
      stage.cinematic(true);
      // Out over the water as it gets up, and back to the one person watching it.
      const pier = game.spot('pier');
      const nora = life.people?.list.find((p) => p.id === 'nora')?.position;
      if (pier && nora) {
        const out = this.seaward(pier);
        const [ox, oz] = [Math.sin(out), Math.cos(out)];
        const sea = (p: THREE.Vector3, far: number, aside: number, up: number) =>
          p.set(pier.x + ox * far + oz * aside, state.tide + up, pier.z + oz * far - ox * aside);
        yield* stage.fade(1, 0.5);
        this.ctx.events.emit('saga:shot', { of: 'sea' });
        stage.camera.play((t, position, target) => {
          sea(position, 46 + t * 5, -6, 3.4 - t * 0.12);
          sea(target, 160, 10, 5);
          return 52;
        });
        yield* stage.fade(0, 0.7);
        yield* tween(5.2, game.clock, (k) => {
          weather.stormOverride = from + (0.95 - from) * k;
          weather.day = hour + (0.79 - hour) * k;
        });
        // From whichever side has nothing standing between.
        const round = (p: THREE.Vector3, far: number, turn: number) =>
          p.set(nora.x + Math.sin(out + turn) * far, nora.y + 1.7, nora.z + Math.cos(out + turn) * far);
        const turn = this.clearTurn(nora, out, 9.5, [-0.7, 0.7, -1, 1, -0.4, 0.4, -1.4, 1.4]);
        // It is the sea she is watching. A little light off it, or she is only a shape.
        const apart: AnyId[] = ['colm', 'packie', 'ingrid'];
        this.bring([{ id: 'nora', at: nora.clone(), yaw: out, pose: 'stand' }, ...apart.map((who) => ({ id: who, at: nora.clone(), yaw: 0, pose: 'away' as const }))]);
        this.lit.set(nora.x + ox * 1.5, nora.y + 1.8, nora.z + oz * 1.5);
        this.lamplit = true;
        this.ctx.events.emit('saga:shot', { of: 'nora' });
        stage.camera.play((t, position, target) => {
          // All the way in to her face.
          round(position, 9.5 - 6.6 * smooth(clamp(t / 6.5)), turn - t * 0.02);
          target.set(nora.x, nora.y + 1.45, nora.z);
          return 34 - t * 0.8;
        });
        yield 6;
        yield* stage.fade(1, 0.5);
        this.lamplit = false;
        this.ctx.events.emit('saga:shot', { of: 'over' });
        stage.camera.release(0);
        stage.camera.behindPlayer();
        yield 0.2;
        yield* stage.fade(0, 0.8);
      }
      weather.stormOverride = 0.95;
      weather.day = 0.79;
      stage.cinematic(false);
    }
    if (id === 'adrift') {
      world.look?.('ember', 3);
      yield* this.ordeal(0.845);
    }
    if (id === 'fog' && this.deps.fog) yield* this.deps.fog();
    if (id === 'crew') yield* this.crew();
    if (id === 'roof') yield* this.roof();
    if (id === 'morning') yield* this.morning();
    if (id === 'strand') yield* this.strand();
    if (id === 'cell' || id === 'out') yield* this.cell(id === 'out');
    if (id === 'dawn') {
      world.look?.('pearl', 2);
      // Out of the door and round to the two of them, or on a narrow screen there is only the passage to be seen.
      yield* game.tombDawn(() => {
        const at = this.body('nora')?.position;
        if (at) this.setOnTheWay(at, 5);
      });
    }
    if (id === 'bignight') yield* this.bigNight();
    if (id === 'lamp') yield* this.lastLamp();
    if (id === 'slieveleague' || id === 'glengesh' || id === 'maghera') yield* this.setDown(id, set);
  }

  /** Whether anybody is in that seat, after the week they have had. */
  private sits(s: Seat): boolean {
    return !!s.taken && !(s.unless && this.kept.marks.includes(s.unless));
  }
  /** Everybody who is coming is in the boat, or all of them out of it again. More hands take her along faster. */
  private man(on: boolean): void {
    const { game, life } = this.deps;
    const boat = game.berth?.boat;
    if (!boat) return;
    let hands = 0;
    for (const s of crew.seats) {
      if (!this.sits(s)) continue;
      hands++;
      life.people?.aboard?.(s.who, on ? boat.hull : null, SEATS[s.who], s.who === 'sorcha' ? 'rail' : 'knee');
    }
    boat.vigour = on ? 1 + 0.05 * hands : 1;
    // Bosun and Sorcha have a side of the bow each.
    boat.afloat.bow.set(on ? -0.23 : 0, 0.29, on ? 1.6 : 1.72);
  }

  /** Saturday, at the slip: who gets into the boat with her, and whose places are empty. */
  private *crew(): Scene {
    const { game, life, state, world, colliders } = this.deps;
    const { stage, berth } = game;
    const { events } = this.ctx;
    if (!berth || !life.people?.aboard) return;
    const { boat, pier } = berth;
    const { hull } = boat;
    stage.cinematic(true);
    yield* stage.fade(1, 0.7);
    boat.moor();
    const [s, c] = [Math.sin(pier.yaw), Math.cos(pier.yaw)];
    // Which side of the pier she lies on, and along it from there.
    const by = boat.step.position;
    const across = Math.sign((boat.mooring.position.x - by.x) * c - (boat.mooring.position.z - by.z) * s) || 1;
    const on = (back: number, off: number) => {
      const out = new THREE.Vector3(by.x - s * back - c * across * off, 0, by.z - c * back + s * across * off);
      out.y = world.heightAt(out.x, out.z);
      return out;
    };
    const down = pier.yaw + (across * Math.PI) / 2;
    const waiting = crew.seats.filter((q) => q.who !== 'sorcha' && q.who !== 'manus' && (this.sits(q) || q.who === 'grainne'));
    // On the stones, clear of whatever is stacked there and of one another, nearest the boat first.
    const free: THREE.Vector3[] = [];
    for (let i = 0; i < 60 && free.length < 5; i++) {
      const p = on(-1.5 + (i % 15) * 0.9, 0.3 + Math.floor(i / 15) * 0.75);
      const above = colliders.roofAt(p.x, p.z);
      if (above > p.y + 0.12 || p.y < state.tide + 0.4 || colliders.blocks(p.x, p.y + 0.9, p.z, 0.35) || free.some((f) => f.distanceTo(p) < 0.85)) continue;
      free.push(p);
    }
    while (free.length < 5) free.push(on(3 + free.length, 1));
    const ids: AnyId[] = ['nora', 'tadhg', ...waiting.map((q) => q.who as AnyId)];
    this.bring(ids.map((id, i) => ({ id, at: free[i], yaw: down, pose: 'stand' as const })));
    stage.place(free[4], down);
    life.people.aboard('sorcha', hull, SEATS.sorcha, 'rail');
    /** A place in the boat, as she goes up and down. */
    const at = (p: THREE.Vector3, up: number, out: THREE.Vector3) => hull.localToWorld(out.set(p.x, p.y + up, p.z));
    const face = new THREE.Vector3();
    /** On one seat, from the far side of her: over it to whoever is standing on the pier. */
    const upon = (seat: THREE.Vector3, up: number, far: number) =>
      stage.camera.play((t, position, target) => {
        at(seat, up, face);
        const near = far - Math.min(t, 8) * 0.05;
        // From the edge of the pier, with the sea behind them that they are going out in.
        position.set(face.x + (s * 0.78 - c * across * 0.62) * near, 0, face.z + (c * 0.78 + s * across * 0.62) * near);
        position.y = Math.max(face.y + 0.42 * near * 0.5, state.tide + 1.25);
        target.copy(face);
        this.lit.copy(position).lerp(face, 0.35).y += 0.4;
        return innerWidth < innerHeight ? 52 : 38;
      });
    const { position: m } = boat.mooring;
    const wide = () =>
      stage.camera.play((t, position, target) => {
        // From off her bow, just over the water: the boat, and everybody on the stones over it.
        const near = 1 - Math.min(t, 10) * 0.012;
        position.set(m.x + (s * 6.2 + c * across * 2.6) * near, state.tide + 2.1, m.z + (c * 6.2 - s * across * 2.6) * near);
        target.set(m.x - c * across * 0.7, state.tide + 1.15, m.z + s * across * 0.7);
        this.lit.set(m.x + s * 2.2 + c * across * 1.2, state.tide + 2.4, m.z + c * 2.2 - s * across * 1.2);
        return innerWidth < innerHeight ? 60 : 44;
      });
    this.lamplit = true;
    wide();
    yield 0.5;
    events.emit('peril:beat', { id: 'crew', beat: 'start' });
    yield* stage.fade(0, 1);
    yield* this.speak('sorcha', crew.start);
    for (const seat of crew.seats) {
      const { who } = seat;
      const taken = this.sits(seat);
      if (taken) {
        if (who !== 'sorcha') {
          yield* stage.fade(1, 0.2);
          life.people.aboard(who, hull, SEATS[who]);
        }
        upon(SEATS[who], 0.78, 2.5);
        events.emit('peril:beat', { id: 'crew', beat: 'seat' });
        if (stage.dark) yield* stage.fade(0, 0.25);
        yield* this.speak(who, seat.taken!);
        continue;
      }
      if (who === 'grainne') {
        // She has come down to say why.
        const body = this.body('grainne');
        if (body)
          stage.camera.play((t, position, target) => {
            const { x, y, z } = body.position;
            const a = body.yaw + 0.35;
            const far = 1.9 - Math.min(t, 8) * 0.04;
            position.set(x + Math.sin(a) * far, y + 1.45, z + Math.cos(a) * far);
            target.set(x, y + 1.32, z);
            this.lit.copy(position).lerp(target, 0.4).y += 0.5;
            return innerWidth < innerHeight ? 48 : 36;
          });
      } else upon(SEATS[who], 0.12, innerWidth < innerHeight ? 3 : 2.1);
      events.emit('peril:beat', { id: 'crew', beat: 'empty' });
      yield 0.7;
      yield* this.speak(who === 'manus' ? 'sorcha' : who, seat.empty!);
      if (who === 'manus') yield 1.1;
    }
    const nora = this.body('nora');
    if (nora)
      stage.camera.play((t, position, target) => {
        const { x, y, z } = nora.position;
        const a = down + 0.2;
        const far = 3.1 - Math.min(t, 10) * 0.05;
        position.set(x + Math.sin(a) * far - s * 0.5, y + 1.5, z + Math.cos(a) * far - c * 0.5);
        target.set(x - s * 0.5, y + 1.22, z - c * 0.5);
        this.lit.copy(position).lerp(target, 0.5).y += 0.6;
        return innerWidth < innerHeight ? 56 : 42;
      });
    yield* this.speak('nora', crew.ashore);
    wide();
    events.emit('peril:beat', { id: 'crew', beat: 'away' });
    const empty = crew.seats.filter((q) => !this.sits(q)).length;
    yield* this.speak('sorcha', empty > 1 ? crew.away.short : crew.away.full);
    yield* stage.fade(1, 0.6);
    this.lamplit = false;
    // Straight out from here.
    const bell = game.pastimes.find((p) => p.id === 'callout');
    if (bell) stage.place(bell.position, pier.yaw);
    stage.camera.release(0);
    stage.camera.behindPlayer();
    stage.cinematic(false);
  }

  /** What is said on the way, over the rescue itself: about the empty place, and coming in. */
  private pulledIn(): () => void {
    const { game, ui } = this.deps;
    const { events } = this.ctx;
    let left = 3;
    const over = (lines: StoryLine[], after: number) =>
      game.director.run((function* (): Scene {
        yield after;
        ui.say(lines);
      })());
    // Whoever is in the bow has her by the coat while she has somebody by the hand. Once Packie has that seat, he does it.
    const people = this.deps.life.people;
    const hull = game.berth?.boat.hull;
    const astern = new THREE.Object3D();
    astern.rotation.y = Math.PI;
    hull?.add(astern);
    let packed = false;
    const beat = ({ what, side = 1 }: { what: string; side?: 1 | -1 }) => {
      if (!hull || packed) return;
      if (what === 'haul') people?.aboard?.('sorcha', astern, COAT.setX(-0.2 * side), 'coat');
      else if (what === 'in') people?.aboard?.('sorcha', hull, SEATS.sorcha, 'rail');
    };
    const one = (who: string | null) => {
      if (who === 'packie') over(crew.aboard.packie, 2.2);
      if (--left === 0) over(crew.home, who === 'packie' ? 10 : 4.5);
    };
    const off = [
      events.on('callout:beat', (e) => {
        beat(e);
        if (e.what === 'in' && e.who === 'packie') packed = true;
      }),
      events.on('callout:saved', ({ who }) => one(who)),
      events.on('callout:gone', () => one(null)),
      () => astern.removeFromParent(),
    ];
    return () => off.forEach((f) => f());
  }

  /** What the core hands over to something with its own controls, and what time it is when she has them back. */
  private *ordeal(hour: number): Scene {
    const { game } = this.deps;
    const { stage, ordeal } = game;
    stage.cinematic(true);
    if (stage.dark < 1) yield* stage.fade(1, 0.8);
    if (ordeal?.begin?.() === false || !ordeal?.active) return yield* stage.fade(0, 0.8);
    // Hers to hold from here, not the picture's.
    stage.cinematic(false);
    game.task = null;
    yield () => !ordeal.active;
    stage.cinematic(true);
    game.weather.day = hour;
    game.weather.stormOverride = 0.1;
    // Whoever is to be there next is there when she can see again.
    const next = this.chapters[this.kept.day]?.steps[this.kept.step + 1];
    if (next?.do === 'gather') this.gather(next, true);
    const by = next?.do === 'gather' ? game.spot(next.at) : null;
    if (by) this.nearby(by);
    else this.wake();
    yield 0.4;
    stage.camera.release(0);
    stage.camera.behindPlayer();
    stage.cinematic(false);
    yield* stage.fade(0, 1.4);
  }

  /** Sets her down at the cliffs, at the head of the glen or on the strand. */
  private *setDown(id: 'slieveleague' | 'glengesh' | 'maghera', set?: () => void): Scene {
    const { stage } = this.deps.game;
    stage.cinematic(true);
    if (stage.dark < 1) yield* stage.fade(1, 0.9);
    yield* this.deps.game.travel('mainland');
    const spot = this.deps.world.mainland?.sites[({ slieveleague: 'bunglass', glengesh: 'glenTop', maghera: 'strand' } as const)[id]];
    if (spot) stage.place(spot.position, spot.yaw);
    // The best of the path is the end of it. The whole of it is there from the title, for whoever wants to walk it.
    if (id === 'slieveleague') this.setOnTheClimb(335);
    set?.();
    yield* this.deps.game.sight(id);
    stage.camera.release(0);
    stage.camera.behindPlayer();
    yield 0.2;
    stage.cinematic(false);
    yield* stage.fade(0, 1.6);
  }

  /** Everybody in the yard with the band, and her with them. */
  /** From the dance until the last tune nobody is at their work: they are all in the yard with the band, but Nóra. */
  private keepParty(day: Chapter, now = false): void {
    const { game, life } = this.deps;
    const at = (test: (s: Step) => boolean) => day.steps.findIndex(test);
    const on = day.id === 'bignight' && this.kept.step >= at((s) => s.do === 'play' && s.id === 'dance') && this.kept.step < at((s) => s.do === 'scene');
    if (on !== game.party) game.party = on;
    if (on && (now || !this.reveled)) life.people?.gather?.(this.revellers(this.kept.step), now);
    this.reveled = on;
    const drum = at((s) => s.do === 'play' && s.id === 'bodhran');
    if (day.id === 'bignight') this.visitor ??= new Visitor(this.deps);
    this.visitor?.set(day.id === 'bignight' && this.kept.step <= drum);
    const past = (what: string) => { const i = at((s) => s.do === 'gather' && s.at === what); return i >= 0 && this.kept.step > i; };
    const of = on ? 'party' : day.id === 'match' && past('delia') ? 'supper' : day.id === 'gale' && past('pub') ? 'shelter' : null;
    if (of !== this.company) this.ctx.events.emit('saga:company', { of: (this.company = of) });
  }
  private company: GameEvents['saga:company']['of'] = null;
  private reveled = false;
  private visitor: Visitor | null = null;
  /** Where each of them is at the party, `step` steps into the day. */
  private revellers(step: number): Gathered[] {
    const { world, colliders } = this.deps;
    const { position: c, yaw } = world.sites.cottage ?? world.sites.landing;
    const out: Gathered[] = [];
    for (const [id, turn] of ROUND) {
      if (id === 'nora' && world.sites.nora) continue;
      find: for (const far of [5.1, 5.7, 6.3, 4.5]) for (const o of [0, 0.12, -0.12, 0.24, -0.24]) {
        const [x, z] = [c.x + Math.sin(yaw + turn + o) * far, c.z + Math.cos(yaw + turn + o) * far];
        const at = new THREE.Vector3(x, world.heightAt(x, z), z);
        if (Math.abs(at.y - c.y) > 0.9 || [0.4, 1].some((h) => colliders.blocks(x, at.y + h, z, 0.35)) || out.some((p) => p.at.distanceTo(at) < 1)) continue;
        out.push({ id, at, yaw: yaw + turn + o + Math.PI, pose: id === 'tadhg' || id === 'grainne' ? 'dance' : id === 'ingrid' ? 'bun' : 'stand' });
        break find;
      }
    }
    // She has her coat on, and has got as far as her own door.
    const { nora } = world.sites;
    if (nora) out.push({ id: 'nora', at: nora.position.clone(), yaw: nora.yaw, pose: 'stand' });
    const drum = this.chapters.find((d) => d.id === 'bignight')!.steps.findIndex((s) => s.do === 'play' && s.id === 'bodhran');
    const clerk = step > drum ? this.clerk() : null;
    if (clerk) out.push(clerk);
    // The two from the next island, who were told to come back on Sunday, behind everybody else and with something to eat.
    const { landing } = world.sites;
    const from = Math.atan2(landing.position.x - c.x, landing.position.z - c.z) - yaw;
    for (const id of ['rower1', 'rower2'] as const) {
      seek: for (const far of [6.9, 7.5, 6.3, 8.2]) for (const o of [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6, 0.85, -0.85, 1.1, -1.1]) {
        const turn = clamp(Math.atan2(Math.sin(from), Math.cos(from)), -0.9, 0.9) + o;
        const [x, z] = [c.x + Math.sin(yaw + turn) * far, c.z + Math.cos(yaw + turn) * far];
        const at = new THREE.Vector3(x, world.heightAt(x, z), z);
        // Side by side, but in nobody's way.
        const other = out.find((p) => p.id === 'rower1');
        if (other && at.distanceTo(other.at) > 1.5) continue;
        if (Math.abs(at.y - c.y) > 1.1 || [0.4, 1].some((h) => colliders.blocks(x, at.y + h, z, 0.35)) || out.some((p) => p.at.distanceTo(at) < 0.85)) continue;
        out.push({ id, at, yaw: yaw + turn + Math.PI, pose: id === 'rower1' ? 'bun' : 'stand' });
        break seek;
      }
    }
    return out;
  }

  /** The county man heard the music, and got out of his boat. At the edge of things, with a bun. */
  private clerk(): Gathered | null {
    const { world, colliders } = this.deps;
    const { position: c, yaw } = world.sites.cottage ?? world.sites.landing;
    for (const [turn, far] of [[1.5, 5.4], [1.3, 6], [-1.8, 5.4], [0.92, 6.2], [-0.98, 6.2], [0.58, 6.4]]) {
      const [x, z] = [c.x + Math.sin(yaw + turn) * far, c.z + Math.cos(yaw + turn) * far];
      const at = new THREE.Vector3(x, world.heightAt(x, z), z);
      if (Math.abs(at.y - c.y) < 0.9 && !colliders.blocks(x, at.y + 0.6, z, 0.4)) return { id: 'county', at, yaw: yaw + turn + Math.PI, pose: 'bun' };
    }
    return null;
  }
  /** Him, from between him and the band, and the light of the door on his face. */
  private clerkShot(): ((position: THREE.Vector3, target: THREE.Vector3) => number) | null {
    const him = this.body('county');
    if (!him) return null;
    const { world, game: { clock } } = this.deps;
    const upright = innerWidth < innerHeight;
    const { position: p, yaw } = him;
    const a = yaw + this.clearTurn(p, yaw, 2.8, [-0.42, -0.7, 0.42, 0.7, 0.15, 1, -1, 1.3, -1.3], [...EVERYBODY.map((id) => this.body(id)?.position), this.deps.state.player.position].filter((o) => !!o));
    let t = 0;
    return (position, target) => {
      t += clock.dt;
      // His face and the bun, and then a little of the rest of him, keeping time.
      const low = 0.4 * smooth(clamp((t - 2.4) / 2.4));
      const far = 2.3 + 0.75 * low;
      position.set(p.x + Math.sin(a) * far, 0, p.z + Math.cos(a) * far);
      position.y = Math.max(p.y + 1.5 - 0.65 * low, world.heightAt(position.x, position.z) + 0.3);
      target.copy(p).setY(p.y + 1.38 - 0.62 * low);
      this.glow.copy(this.lit.copy(position).setY(p.y + 1.9));
      this.deps.camera.sharp = position.distanceTo(target);
      return (upright ? 44 : 32) + (upright ? 14 : 12) * low;
    };
  }

  private horseshoe(): void {
    const { game, life, world } = this.deps;
    const yard = world.sites.cottage ?? world.sites.landing;
    const at = (turn: number) => {
      const x = yard.position.x + Math.sin(yard.yaw + turn) * 4.3;
      const z = yard.position.z + Math.cos(yard.yaw + turn) * 4.3;
      return new THREE.Vector3(x, world.heightAt(x, z), z);
    };
    const clerk = this.clerk();
    life.people?.gather?.([...ROUND.map(([id, turn]) => ({ id, at: at(turn), yaw: yard.yaw + turn + Math.PI, pose: 'stand' as const })), ...(clerk ? [clerk] : [])]);
    game.stage.place(at(0.14), yard.yaw + 0.14 + Math.PI);
    if (world.sites.cottage) life.session?.(world.sites.cottage, true);
  }

  /** Everybody in the yard. The tune goes round once more and stops where it always stops, and she knows what comes next. */
  private *bigNight(): Scene {
    const { game, ui, input, life, world } = this.deps;
    const { stage } = game;
    const { events } = this.ctx;
    const yard = world.sites.cottage ?? world.sites.landing;
    const c = yard.position;
    /** Out in front of the door, `turn` round from straight ahead and `far` metres off. */
    const at = (turn: number, far: number, up = 0) => {
      const x = c.x + Math.sin(yard.yaw + turn) * far;
      const z = c.z + Math.cos(yard.yaw + turn) * far;
      return new THREE.Vector3(x, world.heightAt(x, z) + up, z);
    };
    stage.cinematic(true);
    yield* stage.fade(1, 1);
    game.weather.day = 0.82;
    this.horseshoe();
    const round = ROUND;
    ui.quiet(true);
    let gap = false;
    let home = false;
    const off = [events.on('ending:gap', () => (gap = true)), events.on('ending:resolved', () => (home = true))];
    events.emit('ending:round', {});

    // Along the faces, one after another, and then the whole yard. Two of them do not fit side by side on an upright phone.
    const upright = innerWidth < innerHeight;
    const faces = upright ? [0, 1, 2, 3, 7, 4, 5, 6].map((a) => [a, a]) : [[1, 0], [3, 2], [7, 4], [5, 6]];
    const lasts = upright ? 3.6 : 6.4;
    // Not through a flagpole.
    const wide = this.clearTurn(c, yard.yaw, 7.4, [-0.7, 0.7, -0.45, 0.45, -0.95, 0.95]);
    const shots: ((t: number, position: THREE.Vector3, target: THREE.Vector3) => number)[] = [
      (t, position, target) => {
        position.copy(at(0.5 - t * 0.03, 8.5 - t * 0.15, 2.4));
        target.copy(c).setY(c.y + 1);
        return 46;
      },
      // In among the players, from just over the drum.
      (t, position, target) => {
        position.copy(at(0.42 - t * 0.03, 4, 1.45));
        target.copy(at(0.12, 1.2, 0.95));
        this.lit.copy(at(0.12, 2.5, 1.9));
        stage.camera.sharp = position.distanceTo(target);
        return upright ? 46 : 33;
      },
      // Along the row, one face and then the next one past it, with their eyes on the band.
      ...faces.map(([a, b]) => (t: number, position: THREE.Vector3, target: THREE.Vector3) => {
        const [near, next] = [round[a][1], round[b][1]];
        const side = a === b ? Math.sign(0.14 - near) : Math.sign(near - next);
        position.copy(at(near + side * (0.5 - 0.012 * t), 2.7, 1.5));
        const small = round[a][0] === 'tadhg';
        target.copy(at(near - side * (a === b ? 0 : 0.09), 4.3, small ? (a === b ? 1.12 : 1.3) : 1.45));
        this.lit.copy(at(near + side * 0.16, 3, 1.8));
        stage.camera.sharp = position.distanceTo(at(near, 4.3, 1.45));
        return upright ? 34 : 30;
      }),
      // And one that is not on the list.
      ...(this.clerk() ? [(t: number, position: THREE.Vector3, target: THREE.Vector3) => {
        clerk ??= this.clerkShot();
        return clerk?.(position, target) ?? shots[0](t, position, target);
      }] : []),
      (t, position, target) => {
        position.copy(at(wide - Math.sign(wide) * t * 0.03, 7.4, 3));
        target.copy(c).setY(c.y + 0.9);
        return 50;
      },
    ];
    let clerk: ReturnType<Saga['clerkShot']> = null;
    let shot = 0;
    let t = 0;
    let all = 0;
    stage.camera.play(shots[0]);
    yield* stage.fade(0, 1.8);
    yield () => {
      t += game.clock.dt;
      all += game.clock.dt;
      if (t > (!shot ? 7.5 : clerk ? 6.4 : lasts) && shot < shots.length - 1) {
        t = 0;
        stage.camera.sharp = 0;
        stage.camera.play(shots[++shot]);
        // Close to, by the light of the door.
        this.lamplit = this.byFire = shot < shots.length - 1;
      }
      return gap || all > 62;
    };
    this.byFire = false;
    stage.camera.sharp = 0;

    // Nobody on the island has ever known what goes here, but one.
    const her = at(0.14, 4.3);
    // Not by the lamp in her own hand, which is hard on a face this near.
    this.lamplit = true;
    const facing = yard.yaw + 0.14 + Math.PI;
    const from = facing + this.plainBehind(her, facing, [-0.18, 0.18, -0.4, 0.4, -0.6, 0.6]);
    stage.camera.play((time, position, target) => {
      const far = 2.05 - 0.25 * smooth(clamp(time / 12));
      const a = from + time * 0.008;
      position.set(her.x + Math.sin(a) * far, 0, her.z + Math.cos(a) * far);
      position.y = world.heightAt(position.x, position.z) + 1.62;
      target.copy(her).setY(her.y + 1.42);
      this.lit.copy(position).setY(position.y + 0.5);
      stage.camera.sharp = position.distanceTo(target);
      return innerWidth < innerHeight ? 38 : 31;
    });
    let whistled = false;
    off.push(events.on('player:whistle', () => (whistled = true)));
    input.clear();
    ui.hint('gap');
    let silent = 0;
    let told = 0;
    yield () => {
      silent += game.clock.dt;
      if (input.take('whistle') || input.take('confirm') || input.take('use')) game.whistle();
      // Somebody has to. After a while the smallest of them does it for her, badly.
      if (told < 1 && silent > 16) told = 1, ui.say([{ who: 'Nóra', text: 'Go on. You have it. Whistle.' }]);
      if (told < 2 && silent > 40) told = 2, ui.say([{ who: 'Tadhg', text: "I'll do it so." }]);
      if (silent > 43) game.whistle();
      return whistled || silent > 60;
    };
    ui.hint(null);
    // Her hands to her mouth, before the yard opens out again.
    if (whistled) yield 1.4;
    this.lamplit = false;
    stage.camera.sharp = 0;
    stage.camera.play((time, position, target) => {
      position.copy(at(0.3 + time * 0.02, 5 + smooth(clamp(time / 14)) * 9, 1.8 + smooth(clamp(time / 14)) * 4));
      target.copy(c).setY(c.y + 1.2);
      return 48;
    }, 1.6);
    let wait = 0;
    yield () => {
      wait += game.clock.dt;
      return wait > 13 || (home && wait > 9);
    };
    off.forEach((f) => f());
    // One of them has not said yet. She looks at the island for a while first, and then at you.
    const nora = this.body('nora');
    if (nora) {
      life.people?.feel?.('nora', 'grieving');
      const round = this.plainBehind(nora.position, nora.yaw, [0.42, -0.42, 0.62, -0.62, 0.22, -0.22, 0.85, -0.85]);
      stage.camera.sharp = 1.5;
      stage.camera.play((time, position, target) => {
        const k = smooth(clamp(time / 5));
        const a = nora.yaw + round * (1 - 0.24 * k);
        const { x, y, z } = nora.position;
        position.set(x + Math.sin(a) * (1.7 - 0.35 * k), y + 1.52, z + Math.cos(a) * (1.7 - 0.35 * k));
        target.set(x, y + 1.46, z);
        return 30;
      });
      yield 3;
      life.people?.feel?.('nora', 'warm');
      yield 2;
    } else {
      stage.camera.behindPlayer();
      stage.camera.release(1.5);
      stage.cinematic(false);
    }
    ui.quiet(false);
  }

  /** Everybody is in, and it is Sunday. Somebody has to light the lamp. */
  private *lastLamp(): Scene {
    const { game, life, world } = this.deps;
    const { una } = world.sites;
    if (una) {
      yield* this.shorten(una.position, 45);
      yield* this.reach('Light the lamp in your window', () => una.position, 4, 'Light the lamp');
    }
    game.asideHush();
    const { before, stay, go, after } = sunday;
    yield* lampInWindow({
      ...this.deps, scene: this.ctx.scene,
      beat: (of, position) => this.ctx.events.emit('saga:beat', { of, position }),
      nora: (at, yaw) => this.bring([{ id: 'nora', at, yaw, pose: 'stand' }], true),
      feel: (mood) => life.people?.feel?.('nora', mood),
      light: (at) => {
        this.lamplit = this.byFire = !!at;
        if (at) this.lit.copy(at);
      },
      room: (at) => !this.deps.colliders.blocks(at.x, at.y + 0.9, at.z, 0.3),
      seaward: (from) => this.seaward(from),
      spoken: (lines) => this.speak('nora', lines),
    }, { before, asked: this.kept.marks.includes('leaving') ? go : stay, after });
  }

  /** And in the morning. What she says over it depends on the box she ticked. */
  private *mornings(): Scene {
    const { game, ui, input, life, world, state } = this.deps;
    const { stage } = game;
    const yard = world.sites.cottage ?? world.sites.landing;
    const c = yard.position;
    stage.cinematic(true);
    yield* stage.fade(1, 1.6);
    ui.quiet(true);
    life.people?.gather?.(null);
    this.due.clear();
    if (world.sites.cottage) life.session?.(world.sites.cottage, false);
    game.weather.day = 0.295;
    // Smoke from every chimney there is, hers with them.
    world.leave?.('smoke', true);
    world.leave?.('music', true);
    const slip = game.spot('pier') ?? world.sites.landing.position;
    const from = Math.atan2(slip.x - c.x, slip.z - c.z);
    let round: number | null = null;
    const mornings: ((t: number, position: THREE.Vector3, target: THREE.Vector3) => number)[] = [
      (time, position, target) => {
        position.set(c.x + Math.sin(yard.yaw + 0.6) * (24 - time * 0.2), 0, c.z + Math.cos(yard.yaw + 0.6) * (24 - time * 0.2));
        position.y = Math.max(world.heightAt(position.x, position.z) + 3, c.y + 7);
        target.copy(c).setY(c.y + 2.5);
        return 46;
      },
      (time, position, target) => {
        const nora = this.body('nora');
        if (!nora) {
          position.set(slip.x + Math.sin(from + 0.9) * 15, slip.y + 3 + time * 0.05, slip.z + Math.cos(from + 0.9) * 15);
          position.y = Math.max(position.y, world.heightAt(position.x, position.z) + 1.5);
          target.set(slip.x, slip.y + 1, slip.z);
          return 44;
        }
        // At the net, with the water behind her.
        const { x, y, z } = nora.position;
        round ??= nora.yaw + this.clearTurn(nora.position, nora.yaw, 5, [0.6, -0.6, 0.9, -0.9, 0.3, -0.3, 1.3, -1.3]);
        const a = round - 0.02 * time;
        const far = 4.8 - 0.05 * time;
        position.set(x + Math.sin(a) * far, 0, z + Math.cos(a) * far);
        position.y = Math.max(y + 1.4, world.heightAt(position.x, position.z) + 0.9);
        const { aside } = this;
        target.set(x + Math.cos(a) * aside, y + 0.75, z - Math.sin(a) * aside);
        return 38;
      },
      (time, position, target) => {
        const k = smooth(clamp(time / 24));
        position.set(slip.x + Math.sin(from) * (60 + 190 * k), 10 + 26 * k, slip.z + Math.cos(from) * (60 + 190 * k));
        target.set(c.x, c.y + 18, c.z);
        return 50;
      },
    ];
    const leaving = this.kept.marks.includes('leaving');
    const lines = leaving ? this.endings.leaving : this.endings.staying;
    /** Which picture goes with each line. */
    let pictures = lines.map((_, i) => Math.floor((i / lines.length) * mornings.length));
    /** Whatever has to be in its place before a picture. */
    const before: (() => void)[] = [];
    let calling = -1;
    const names = leaving ? (['away', 'house', 'chimneys', 'wall', 'away'] as const) : (['house', 'chimneys', 'net', 'wall', 'door', 'away'] as const);
    if (lines.length === (leaving ? 9 : 8)) {
      const homes = (world.object?.userData.ruins as { kind: string; position: { x: number; z: number }; yaw: number }[] | undefined)?.find((r) => r.kind === 'village');
      const { farField } = world.sites;
      const [house, net, away] = mornings;
      const heart = homes ? new THREE.Vector3(homes.position.x, world.heightAt(homes.position.x, homes.position.z), homes.position.z) : null;
      const chimneys: (typeof mornings)[number] = (time, position, target) => {
        const a = homes!.yaw + 0.5 - time * 0.03;
        position.set(heart!.x + Math.sin(a) * 31, 0, heart!.z + Math.cos(a) * 31);
        position.y = Math.max(world.heightAt(position.x, position.z), heart!.y) + 5;
        target.copy(heart!).setY(heart!.y + 1.6);
        return 42;
      };
      let side: number | null = null;
      const wall: (typeof mornings)[number] = (time, position, target) => {
        const packie = this.body('packie');
        if (!packie) return house(time, position, target);
        const { x, y, z } = packie.position;
        side ??= packie.yaw + this.clearTurn(packie.position, packie.yaw, 4, [2.2, -2.2, 1.8, -1.8, 2.7, -2.7, 1.3, -1.3]);
        const a = side + 0.025 * time;
        const far = 3.7 - 0.06 * time;
        position.set(x + Math.sin(a) * far, 0, z + Math.cos(a) * far);
        position.y = Math.max(y + 1.45, world.heightAt(position.x, position.z) + 0.9);
        target.set(x, y + 1.05, z);
        return 38;
      };
      // From in front of her, near the house, with him beside her: she whistles, and they both listen.
      const door = new THREE.Vector3(c.x + Math.sin(yard.yaw) * 7.5, 0, c.z + Math.cos(yard.yaw) * 7.5);
      door.y = world.heightAt(door.x, door.z);
      // With the most sky behind her that still has the end of the house in it.
      const sky = [0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2].flatMap((t) => [t, -t]).map((turn) => {
        const a = yard.yaw + turn;
        let up = 0;
        // And no post growing out of her head.
        for (let d = 1.5; d < 14; d += 0.4) {
          const [x, z] = [door.x - Math.sin(a) * d, door.z - Math.cos(a) * d];
          if (this.deps.colliders.blocks(x, world.heightAt(x, z) + 1.4, z, 0.4 + d * 0.05)) up = 0.25;
        }
        for (const spread of [-0.35, 0, 0.35])
          for (let d = 12; d < 420; d *= 1.35) up = Math.max(up, (world.heightAt(door.x - Math.sin(a + spread) * d, door.z - Math.cos(a + spread) * d) - door.y) / d);
        return { a, cost: up + 0.08 * Math.abs(turn) };
      }).reduce((best, s) => (s.cost < best.cost ? s : best)).a;
      const listen: (typeof mornings)[number] = (time, position, target) => {
        const a = sky - time * 0.015;
        const far = 4.6 - 0.8 * smooth(clamp(time / 7));
        position.set(door.x + Math.sin(a) * far, 0, door.z + Math.cos(a) * far);
        position.y = Math.max(door.y + 0.85, world.heightAt(position.x, position.z) + 0.55);
        target.copy(door).setY(door.y + 1.08);
        stage.camera.sharp = far;
        return 38;
      };
      const [smoke, field] = [heart ? chimneys : house, farField ? wall : house];
      if (leaving) mornings.splice(0, 3, house, house, smoke, field, away);
      else mornings.splice(0, 3, house, smoke, net, field, listen, away);
      pictures = leaving ? [0, 0, 0, 1, 2, 3, 4, 4, 4] : [0, 0, 1, 2, 2, 3, 4, 5];
      calling = leaving ? 7 : 6;
      before[3] = () => {
        if (!farField) return;
        // At the wall that is between them, on the open side of it.
        const { body, position: gate } = farField;
        const [dx, dz] = [gate.x - body.x, gate.z - body.z];
        const by = Math.hypot(dx, dz) || 1;
        const at = new THREE.Vector3(body.x + (dx / by) * 0.5, 0, body.z + (dz / by) * 0.5);
        at.y = world.heightAt(at.x, at.z);
        life.people?.gather?.([{ id: 'packie', at, yaw: Math.atan2(-dx, -dz), pose: 'stand' }]);
      };
      if (!leaving) before[4] = () => {
        const yaw = sky - 0.25;
        stage.place(door, yaw);
        const near = innerWidth < innerHeight ? 0.58 : 0.8;
        life.placeDog(new THREE.Vector3(door.x + Math.cos(yaw) * near, door.y, door.z - Math.sin(yaw) * near), yaw + 0.2);
      };
    }
    if (leaving) {
      life.away?.(true);
      // From the boat: everybody at the end of the pier, and then the smoke, and then the island getting small.
      const out = this.seaward(slip);
      const [ox, oz] = [Math.sin(out), Math.cos(out)];
      // Where the stone ends, straight out from the steps.
      let edge = 0;
      while (edge < 14 && world.heightAt(slip.x + ox * edge, slip.z + oz * edge) > slip.y - 0.4) edge += 0.25;
      const end = new THREE.Vector3(slip.x + ox * edge, slip.y, slip.z + oz * edge);
      /** Room for one to stand, `aside` from the middle and `back` from the edge. */
      const room: { at: THREE.Vector3; cost: number }[] = [];
      for (const back of [0.7, 1.5, 2.3])
        for (let n = -7; n <= 7; n++) {
          const aside = (n + (back > 1 && back < 2 ? 0.5 : 0)) * 0.66;
          const x = end.x - ox * back + oz * aside;
          const z = end.z - oz * back - ox * aside;
          const y = world.heightAt(x, z);
          if (Math.abs(y - slip.y) < 0.4 && !this.deps.colliders.blocks(x, y + 0.6, z, 0.26)) room.push({ at: new THREE.Vector3(x, y, z), cost: Math.abs(aside) + back * 1.1 });
        }
      room.sort((a, b) => a.cost - b.cost);
      const all: PersonId[] = ['nora', 'tadhg', 'delia', 'packie', 'sorcha', 'colm', 'grainne', 'ingrid'];
      const waving = () => life.people?.gather?.(all.slice(0, room.length).map((id, n) => ({ id, at: room[n].at, yaw: out, pose: 'wave' as const })));
      waving();
      before[4] = waving;
      mornings[0] = (time, position, target) => {
        const far = 4.6 + 0.55 * time;
        position.set(end.x + ox * far + oz * 1.2, state.tide + 2.1 + 0.1 * Math.sin(time * 1.1), end.z + oz * far - ox * 1.2);
        target.set(end.x, end.y + 1.05, end.z);
        return 42;
      };
    }
    if (!leaving) {
      // The county man going down to his boat, with a loaf, and somebody else's cloth round him.
      const out = this.seaward(slip);
      const [ox, oz] = [Math.sin(out), Math.cos(out)];
      const spot = (along: number) => {
        const at = new THREE.Vector3(slip.x + ox * along, 0, slip.z + oz * along);
        return at.setY(Math.max(world.heightAt(at.x, at.z), slip.y - 0.3));
      };
      let end = 0;
      while (end < 14 && world.heightAt(slip.x + ox * end, slip.z + oz * end) > slip.y - 0.4) end += 0.5;
      const start = spot(end - 9);
      // Over nobody's upturned boat: from whichever side has the clearest way to all of his walk.
      const stop = spot(end - 1.2);
      const seat = (aside: number, up: number) => new THREE.Vector3(start.x - ox * 2.4 + oz * aside, start.y + up, start.z - oz * 2.4 - ox * aside);
      const cost = (from: THREE.Vector3) => {
        let hidden = 0;
        for (const to of [start, stop]) for (let k = 0.05; k < 0.95; k += 0.05)
          if (this.deps.colliders.blocks(from.x + (to.x - from.x) * k, from.y + (to.y + 0.9 - from.y) * k, from.z + (to.z - from.z) * k, 0.12)) hidden += 1;
        return hidden;
      };
      const eye = [[0.9, 1.5], [-0.9, 1.5], [0, 1.6], [1.8, 1.6], [-1.8, 1.6], [0.9, 2.3], [-0.9, 2.3], [0, 2.6]].map(([a, u]) => seat(a, u)).reduce((best, e) => (cost(e) < cost(best) ? e : best));
      const n = mornings.push((time, position, target) => {
        const him = this.body('county')?.position ?? start;
        // Behind him, and he is walking away from it.
        position.copy(eye).addScaledVector(v.set(ox, 0, oz), 0.12 * time);
        position.y = Math.max(eye.y, world.heightAt(position.x, position.z) + 0.6);
        target.copy(him).setY(him.y + 1.12);
        stage.camera.sharp = position.distanceTo(target);
        return innerWidth < innerHeight ? 46 : 36;
      }) - 1;
      before[n] = () => {
        life.people?.gather?.([{ id: 'county', at: start, yaw: out, pose: 'leaving' }]);
        life.people?.stroll?.('county', stop, 0.75);
      };
      pictures[0] = n;
      before[n]();
    }
    const first = pictures[0];
    stage.camera.play(mornings[first]);
    this.ctx.events.emit('saga:shot', { of: names[first] ?? 'house' });
    yield* stage.fade(0, 1.8);
    for (let i = 0; i < lines.length; i++) {
      const scene = pictures[i];
      const cut = i > 0 && scene !== pictures[i - 1];
      if (cut) {
        before[scene]?.();
        stage.camera.play(mornings[scene]);
        this.ctx.events.emit('saga:shot', { of: names[scene] ?? 'away' });
      }
      const calls = i === calling;
      if (calls) {
        yield leaving ? 0.2 : 0.9;
        game.whistle();
        yield 1.7;
      }
      ui.say([lines[i]]);
      this.hold(lines[i].show);
      input.clear();
      // And up the road, badly. Or from the pier, very small, all of them at once.
      const answered = leaving ? i === calling + 1 : calls;
      if (answered) this.ctx.events.emit('whistle:back', { position: new THREE.Vector3(c.x + Math.sin(yard.yaw) * 60, c.y, c.z + Math.cos(yard.yaw) * 60), all: leaving });
      const hold = read(lines[i]) + (leaving && answered ? 5 : calls ? 1.6 : 0.7);
      let left = hold;
      ui.onward();
      yield () => {
        left -= game.clock.dt;
        game.weather.day = Math.min(0.37, game.weather.day + game.clock.dt * 0.0022);
        return left <= 0 || (left < hold - 0.6 && (input.take('use') || input.take('confirm')));
      };
    }
    this.hold();
    yield 1.5;
    yield* stage.fade(1, 1.6);
    ui.quiet(false);
    ui.say([]);
    input.releaseMouse();
    const { list } = this.endings;
    if (list) {
      const said = (l: string | If) => (typeof l === 'string' ? l : this.chosen(l).map((x) => x.text).join(' '));
      yield ui.list(list.title, list.rows.map((r) => ({ house: r.house, line: said(r.line) })), list.end);
      input.clear();
      yield 0.5;
    }
    yield ui.card({ title: 'All in.', text: 'Inishfan, 1980.\n\nEight houses, and smoke from every one.\n\nThe island is yours to walk now, and so are its games. Everybody is at home.' } as Parameters<Ui['card']>[0], 'book');
    input.clear();
  }
}

/** What nobody has in their hands, though it is shown at the side. */
const FLAT = new Set<Exhibit>(['cups', 'plate', 'gap', 'statements', 'raining', 'sunday', 'shoe', 'ticket', 'noras', 'ticked']);
/** What needs no reading, so that seeing it held up is enough. */
const PLAIN = new Set<Exhibit>(['row', 'plan', 'lantern']);
/** How far the picture comes down, in metres, so that what is held is clear of the words. */
const LOW = 0.15;
const v = new THREE.Vector3();
const lens = new THREE.Vector3();
/** Round the band in a horseshoe on the last night, by how far round from the door each of them is. There is a place left for her. */
const ROUND: [PersonId, number][] = [['delia', -1.5], ['packie', -1.15], ['sorcha', -0.8], ['tadhg', -0.5], ['colm', 0.42], ['ingrid', 0.75], ['grainne', 1.1], ['nora', -0.16]];

/** The first look at each place on the mainland, which is the same for everybody: where the picture starts and ends, and what it is of. */
