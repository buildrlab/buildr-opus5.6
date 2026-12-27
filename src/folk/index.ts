/** The eight who come over once the lamps can be seen from the mainland: who says what, when, and the small favours they ask. */
import * as THREE from 'three';
import { dampAngle } from '../core/math';
import type { Ctx, GameState, Life, StoryLine, World } from '../core/types';
import { favours, type Favour } from '../story/favours';
import { occasion, onOccasion } from '../story/occasions';
import { newsFrom } from '../story/settled';
import { seen } from '../game/ledger';
import { rescued } from '../story/callout';
import { lir } from '../story/lir';
import { christmas, people, type Person, type PersonId } from '../story/people';

/** Asked of her, done but not told, told. */
type Step = 'asked' | 'done' | 'told';
interface Kept { met: PersonId[]; steps: Record<string, Step>; twist: string[]; turn: Record<string, number>; yule?: Record<string, number>; lir?: PersonId[]; /** How many of the things that have happened since the week each has told her, and on which morning the last of them was. */ news?: Partial<Record<PersonId, { told: number; on: number }>>; mornings?: number; /** Times she has pulled them out of the sea, and what they have still to say about the last time. */ sea?: Partial<Record<PersonId, { times: number; owes: 'aboard' | 'lifeboat' | null }>> }

export interface FolkDeps {
  world: World;
  life: Life;
  state: GameState;
  say(lines: StoryLine[]): void;
  /** On to the next line, for somebody who reads fast. */
  next(): void;
  speaking(): boolean;
  read(card: { title: string; text: string; from?: string }): void;
  toast(text: string): void;
  /** A thing E can do at a place. `near` moves the place. */
  offer(o: { position: THREE.Vector3; radius: number; rank: number; label(): string | null; act(): void; near?(): void; mounted?: boolean }): void;
  /** Whoever the camera should keep in view with her. */
  beside(who: THREE.Vector3 | null): void;
  /** True while she is free to be talked to. */
  free(): boolean;
  /** The story is over, and they can speak of it. */
  settled(): boolean;
  /** What she did and said in the week, if she has been through it. */
  marks?(): readonly string[];
  /** Whoever the story has something to say through next. They have no small talk until they have said it. */
  awaited?(): string | null;
  /** Everybody is in the yard with the band. */
  party?(): boolean;
}

const KEY = 'skerrylight:folk:';
/** How near she has to stand. */
const REACH = 3;
const NEAR_HOME = 11;

export class Folk {
  private kept: Kept;
  private talking: PersonId | null = null;
  private lit = -1;
  /** Seconds left before the race is called off, or 0. */
  private racing = 0;
  private leading = false;
  private strayedOut = false;
  private thorn: THREE.Vector3 | null;
  private bench: THREE.Vector3 | null;
  private wreck: THREE.Vector3 | null;
  private summit: THREE.Vector3;
  private village: THREE.Vector3 | null;
  private strayed = new THREE.Vector3();
  private dwell = 0;

  constructor(private ctx: Ctx, private deps: FolkDeps) {
    this.kept = load(ctx.seed);
    const { world } = deps;
    const data = world.object?.userData as { ruins?: { kind: string; position: { x: number; z: number } }[]; thorn?: { position: { x: number; z: number } } } | undefined;
    const on = (p?: { x: number; z: number }) => (p ? new THREE.Vector3(p.x, world.heightAt(p.x, p.z), p.z) : null);
    this.thorn = on(data?.thorn?.position);
    this.bench = on(data?.ruins?.find((r) => r.kind === 'bench')?.position);
    this.wreck = on(data?.ruins?.find((r) => r.kind === 'stern')?.position);
    this.village = on(data?.ruins?.find((r) => r.kind === 'village')?.position);
    this.summit = world.sites.lighthouses.find((l) => l.id === 'summit')!.base;
    if (!deps.life.people) return;
    this.offerTalk();
    this.offerErrands();
    this.listen();
  }

  /** Told, out of all there are. */
  get told(): [number, number] {
    return [this.possible.filter((f) => this.kept.steps[f.id] === 'told').length, this.possible.length];
  }

  /** What she has been asked and not yet done, for the menu. */
  get asked(): string[] {
    return this.possible.filter((f) => ['asked', 'done'].includes(this.kept.steps[f.id])).map((f) => (this.kept.steps[f.id] === 'done' ? `Go back and tell ${called(f.who)}` : (f.title.includes(called(f.who)) ? f.title : `${f.title}, for ${called(f.who)}`)));
  }

  /** Not every island has a wreck or an old bench. */
  private get possible(): Favour[] {
    const { people: folk } = this.deps.life;
    if (!folk) return [];
    return favours.filter(({ who, todo }) => folk.list.some((p) => p.id === who) && (
      todo.kind === 'visit' ? todo.place === 'summit' || !!this.bench
      : todo.kind === 'fetch' ? !!this.wreck
      : todo.kind === 'race' ? !!folk.race && !!this.thorn
      : todo.kind === 'lead' ? !!folk.ewe
      : todo.kind === 'goal' ? !!this.deps.world.sites.pitch
      : true));
  }

  /** She was asked for something in the wreck, and is down at the causeway or out past it: the sea goes out for her. */
  readonly onTheSands = (): boolean => {
    const { wreck, deps } = this;
    const at = deps.state.player.position;
    if (!wreck || !this.step('fetch')) return (this.ebbing = false);
    const from = deps.world.sites.causeway?.position;
    const out = (!!from && at.distanceTo(from) < 80) || (at.y < 0.6 && at.distanceTo(wreck) < 240);
    if (out && !this.ebbing && deps.state.tide > -1) deps.toast('The tide is going out');
    return (this.ebbing = out);
  };
  private ebbing = false;

  /** For the chart: who she has met and where they are, and where what they asked for is. */
  marks(): { people: { name: string; x: number; z: number }[]; errands: { x: number; z: number }[] } {
    const folk = this.deps.life.people;
    if (!folk) return { people: [], errands: [] };
    const { pitch } = this.deps.world.sites;
    const ringed = [
      this.step('fetch') && this.wreck, this.step('visit', 'bench') && this.bench, this.step('visit', 'summit') && this.summit,
      this.step('lead') && folk.ewe?.position, this.step('goal') && pitch?.position,
    ];
    return {
      people: folk.list.filter((p) => p.here && this.kept.met.includes(p.id)).map(({ id, position: { x, z } }) => ({ name: called(id), x, z })),
      errands: ringed.filter((p): p is THREE.Vector3 => !!p).map(({ x, z }) => ({ x, z })),
    };
  }

  /** Somebody has her, or has the dog. */
  get busy(): boolean {
    return !!this.talking || this.racing > 0 || this.leading;
  }

  private step(kind: Favour['todo']['kind'], place?: string): Favour | null {
    return favours.find((f) => f.todo.kind === kind && (!place || (f.todo as { place?: string }).place === place) && this.kept.steps[f.id] === 'asked') ?? null;
  }

  private offerTalk(): void {
    const { deps } = this;
    for (const body of deps.life.people!.list) {
      const who = people.find((p) => p.id === body.id)!;
      deps.offer({
        position: body.position, radius: REACH, rank: 0.5, mounted: true,
        label: () => (!body.here || deps.awaited?.() === body.id || deps.state.asleep === body.id || !deps.free() || this.racing > 0 || this.said(body.id) ? null : this.talking === body.id && deps.speaking() ? 'Go on' : this.fresh(who.id) ? `Hear ${who.called}’s news` : `Talk to ${who.called}`),
        act: () => {
          if (this.talking === body.id && deps.speaking()) deps.next();
          else this.talk(who);
        },
      });
    }
  }

  private saidAt = -99;
  /**
   * In the week, somebody who has just had their say is not to be asked for it again at once: a thumb that only taps
   * went round and round the same two lines, and never on with the day.
   */
  private said(id: PersonId): boolean {
    const { deps } = this;
    if (!deps.state.week || this.talking !== id) return false;
    if (deps.speaking()) {
      this.saidAt = deps.state.time;
      return false;
    }
    return deps.state.time - this.saidAt < 25;
  }

  /** The story has introduced them. */
  met(id: PersonId): void {
    if (this.kept.met.includes(id)) return;
    this.kept.met.push(id);
    this.kept.turn[id] = -1;
    save(this.ctx.seed, this.kept);
  }

  /** How often each of them has been stopped on such a day. */
  private days: Record<string, number> = {};
  private talk(who: Person): void {
    const { kept, deps } = this;
    this.talking = who.id;
    deps.beside(deps.life.people!.list.find((p) => p.id === who.id)!.position);
    deps.life.people!.talk(who.id);
    const favour = this.possible.find((f) => f.who === who.id);
    const step = favour && kept.steps[favour.id];
    let lines: StoryLine[];
    let hers: StoryLine[] = [];
    let news: StoryLine[] | undefined;
    let after: (() => void) | undefined;
    const turn = (kept.turn[who.id] = (kept.turn[who.id] ?? -1) + 1);
    const day = deps.settled() ? null : occasion(deps.state, !!deps.party?.());
    const pulled = this.kept.sea?.[who.id]?.owes;
    // Nobody has to say who they are after a week of her.
    if (deps.state.weekDay === 8 && !kept.met.includes(who.id)) kept.met.push(who.id);
    if (day && !pulled) {
      // A day that has its own things to be said, and no favours asked.
      if (!kept.met.includes(who.id)) kept.met.push(who.id);
      const spoken = (this.days[`${day} ${who.id}`] = (this.days[`${day} ${who.id}`] ?? -1) + 1);
      lines = onOccasion(day, who.id, spoken);
    } else if (!kept.met.includes(who.id)) {
      kept.met.push(who.id);
      kept.turn[who.id] = -1;
      lines = who.first;
    } else if (!pulled && step !== 'done' && (news = this.news(who.id))) {
      lines = news;
    } else if (favour && step === 'done') {
      const odd = favour.twist && kept.twist.includes(favour.id);
      lines = odd ? favour.twist!.lines : favour.thanks;
      hers = favour.smile;
      kept.steps[favour.id] = 'told';
      after = () => {
        const [n, of] = this.told;
        deps.toast(n === of ? 'Every favour done' : `${n} of ${of} favours`);
      };
    } else if (favour && !step && deps.state.lit >= (favour.after ?? 0)) {
      lines = [...this.season(who), ...favour.ask];
      kept.steps[favour.id] = 'asked';
      after = () => this.begin(favour);
    } else if (favour && step === 'asked' && turn % 2 === 0) {
      after = () => this.begin(favour);
      lines = favour.twist?.when === 'saved' && kept.twist.includes(favour.id) ? favour.twist.lines : favour.nudge;
    } else lines = this.chat(who, turn);
    save(this.ctx.seed, kept);
    this.speak(who, lines, hers, after);
  }

  /** Pulled out of the sea, by her or by the lifeboat: they will have something to say about it. */
  private outOfTheSea(who: PersonId, how: 'aboard' | 'lifeboat'): void {
    const sea = ((this.kept.sea ??= {})[who] ??= { times: 0, owes: null });
    if (how === 'aboard') sea.times += 1;
    sea.owes = how;
    save(this.ctx.seed, this.kept);
  }

  /** One line for the twelve days, while they still have one. */
  private season(who: Person): StoryLine[] {
    if (!this.deps.state.christmas) return [];
    const said = (this.kept.yule ??= {});
    const line = christmas[who.id]?.[said[who.id] ?? 0];
    if (!line) return [];
    said[who.id] = (said[who.id] ?? 0) + 1;
    return [line];
  }

  /** One thing that has happened since the week, from each of them on each new morning. */
  private news(id: PersonId): StoryLine[] | undefined {
    const { kept } = this;
    const was = (kept.news ??= {})[id] ?? { told: 0, on: -1 };
    const lines = this.fresh(id);
    if (lines) kept.news[id] = { told: was.told + 1, on: kept.mornings ?? 0 };
    return lines;
  }
  /** What they have to tell her this morning, if she has not heard it yet. */
  private fresh(id: PersonId): StoryLine[] | undefined {
    const { kept, deps } = this;
    if (deps.state.weekDay !== 8) return undefined;
    const was = kept.news?.[id] ?? { told: 0, on: -1 };
    return was.on === (kept.mornings ?? 0) ? undefined : newsFrom(id, was.told, deps.marks?.() ?? []);
  }
  /** A new morning she has not been told about yet. */
  private woke = false;
  /** The hour when it was last looked at, once the week is over: it is another morning whenever the sun has come up, and whenever she comes back to the island. */
  private hour = -1;
  private morning(): void {
    if (this.deps.state.weekDay !== 8) return;
    const { hour } = this;
    this.hour = this.deps.state.dayTime % 1;
    if (hour >= 0 && !(hour < 0.25 && this.hour >= 0.25 && this.hour < 0.5)) return;
    this.kept.mornings = (this.kept.mornings ?? 0) + 1;
    this.woke = true;
    save(this.ctx.seed, this.kept);
  }

  /** What fits the hour or the company now and then, and otherwise the next thing they have not said. */
  private chat(who: Person, turn: number): StoryLine[] {
    const sea = this.kept.sea?.[who.id];
    if (sea?.owes) {
      const words = rescued[who.id as keyof typeof rescued];
      const lines = sea.owes === 'lifeboat' ? words.lifeboat : words.aboard[(sea.times - 1) % words.aboard.length];
      sea.owes = null;
      return lines;
    }
    const season = this.season(who);
    if (season.length) return season;
    const heard = lir.others[who.id];
    if (heard && seen('lir') && !this.kept.lir?.includes(who.id)) {
      (this.kept.lir ??= []).push(who.id);
      return heard;
    }
    const { state } = this.deps;
    const { when } = who;
    const day = state.dayTime % 1;
    const fits = [
      state.storm > 0.45 && when.storm, state.player.riding && when.pony, (day > 0.82 || day < 0.22) && when.night,
      !!localStorageGet('skerrylight:colours') && when.colours,
      state.dog.position.distanceTo(state.player.position) < 5 && when.dog,
    ].filter((x): x is StoryLine[] => !!x);
    if (fits.length && turn % 3 === 1) return fits[Math.floor(turn / 3) % fits.length];
    const all = this.deps.settled() ? [...who.after, ...who.says] : [...who.says, ...(who.week ?? [])];
    return all[Math.max(0, turn - Math.floor((turn + 1) / 3)) % all.length];
  }

  private speak(who: Person, theirs: StoryLine[], hers: StoryLine[] = [], after?: () => void): void {
    const { deps, ctx } = this;
    const body = deps.life.people!.list.find((p) => p.id === who.id)!;
    const lines: StoryLine[] = theirs.map((l) => ({
      ...l, who: who.called,
      shown: () => {
        deps.life.people!.speak(who.id, l.hold ?? 3.5);
        ctx.events.emit('folk:say', { who: who.id, text: l.text, position: body.position });
      },
    }));
    // The last word is hers, once they have gone back to what they were at.
    hers.forEach((l, i) =>
      lines.push({
        ...l,
        shown: () => {
          if (!i) deps.life.people!.talk(null);
          deps.life.say?.(l.text);
        },
      }));
    if (after) lines[theirs.length - 1].gone = after;
    deps.say(lines);
  }

  private begin(f: Favour): void {
    const { deps } = this;
    if (f.todo.kind === 'race') this.race(f);
    if (f.todo.kind === 'lead' && !this.strayedOut) this.stray();
  }

  private done(f: Favour): void {
    this.kept.steps[f.id] = 'done';
    save(this.ctx.seed, this.kept);
    this.deps.toast(`Tell ${called(f.who)}`);
  }

  private race(f: Favour): void {
    const { people: folk } = this.deps.life;
    this.racing = 90;
    folk!.race!(this.thorn!, () => {
      if (!this.racing) return;
      this.racing = 0;
      this.done(f);
    });
  }

  /** Somewhere on the moor out of sight of him, where a ewe could have got to. */
  private stray(): void {
    const { deps, strayed } = this;
    const { world, life } = deps;
    const home = life.people!.list.find((p) => p.id === 'packie')!.position;
    const rng = this.ctx.rng('folk/ewe');
    for (let i = 0; i < 60; i++) {
      const a = rng() * Math.PI * 2;
      const d = 55 + rng() * 45;
      strayed.set(home.x + Math.sin(a) * d, 0, home.z + Math.cos(a) * d);
      strayed.y = world.heightAt(strayed.x, strayed.z);
      const slope = Math.abs(world.heightAt(strayed.x + 2, strayed.z) - strayed.y) + Math.abs(world.heightAt(strayed.x, strayed.z + 2) - strayed.y);
      if (['moor', 'meadow'].includes(world.biomeAt(strayed.x, strayed.z)) && slope < 1.2) break;
    }
    this.leading = false;
    this.strayedOut = true;
    life.people!.ewe!.stray(strayed.clone());
  }

  private offerErrands(): void {
    const { deps, bench, wreck, summit } = this;
    const { ewe } = deps.life.people!;
    if (wreck) deps.offer({
      position: wreck, radius: 5, rank: 0.8,
      label: () => (this.step('fetch') ? 'Take the thole pin' : null),
      act: () => this.finish(this.step('fetch')!),
    });
    if (bench) deps.offer({
      position: bench, radius: 3.4, rank: 0.8,
      label: () => (this.step('visit', 'bench') ? 'Look for the line' : null),
      act: () => this.finish(this.step('visit', 'bench')!),
    });
    deps.offer({
      position: summit, radius: 9, rank: 0.8,
      label: () => (this.step('visit', 'summit') ? 'Read out the letter' : null),
      act: () => this.finish(this.step('visit', 'summit')!),
    });
    if (ewe) deps.offer({
      position: ewe.position, radius: 8, rank: 0.8,
      label: () => (this.step('lead') && !this.leading ? 'Send Bosun round her' : null),
      act: () => {
        this.leading = true;
        ewe.lead(true);
      },
    });
  }

  private finish(f: Favour): void {
    if (f.card) this.deps.read(f.card);
    if (f.done) this.deps.say(f.done);
    this.done(f);
  }

  private listen(): void {
    const { events } = this.ctx;
    events.on('callout:saved', ({ who }) => this.outOfTheSea(who as PersonId, 'aboard'));
    events.on('callout:gone', ({ who }) => this.outOfTheSea(who as PersonId, 'lifeboat'));
    events.on('gaa:score', ({ kind, theirs }) => {
      if (theirs) return;
      const f = this.step('goal');
      if (!f) return;
      if (kind === 'saved' && !this.kept.twist.includes(f.id)) this.kept.twist.push(f.id);
      if (kind !== 'goal') return;
      // Beaten in the end, however many were stopped first.
      this.kept.twist = this.kept.twist.filter((id) => id !== f.id);
      this.done(f);
    });
    events.on('photo:taken', ({ kind }) => {
      const f = this.step('photo');
      if (f && kind === 'eagle') this.done(f);
    });
    events.on('fish:land', ({ kind }) => {
      const f = this.step('fish');
      if (!f) return;
      if (kind === 'boot') this.kept.twist.push(f.id);
      this.done(f);
    });
  }

  update(dt: number): void {
    const { deps } = this;
    const folk = deps.life.people;
    if (!folk) return;
    const { state } = deps;
    this.morning();
    if (this.woke && deps.free()) {
      this.woke = false;
      if (folk.list.some((p) => this.fresh(p.id))) deps.toast('A new morning. Your neighbours have news');
    }
    if (state.lit !== this.lit) {
      this.lit = state.lit;
      folk.lit(state.lit);
      // Asked on another day: she is still out there.
      if (this.step('lead') && folk.ewe) this.stray();
    }
    this.racing = Math.max(0, this.racing - dt);
    if (this.village && state.weekDay === undefined && state.lit > 4 && deps.free() && !deps.speaking() && !this.kept.twist.includes('village') && this.village.distanceTo(state.player.position) < 34) {
      this.kept.twist.push('village');
      save(this.ctx.seed, this.kept);
      deps.say([
        { text: 'Roofs. There were no roofs here before.', hold: 3.6 },
        { text: "Somebody's washing is out. Somebody has washing.", hold: 4 },
      ]);
    }
    if (this.talking) {
      const body = folk.list.find((p) => p.id === this.talking)!;
      this.dwell = deps.speaking() ? 0 : this.dwell + dt;
      const { position, velocity, riding } = state.player;
      if (!riding && Math.hypot(velocity.x, velocity.z) < 0.5) {
        state.player.yaw = dampAngle(state.player.yaw, Math.atan2(body.position.x - position.x, body.position.z - position.z), 5, dt);
      }
      if (this.dwell > 0.6) deps.beside(null);
      if (this.dwell > 2.5 || body.position.distanceTo(state.player.position) > 9) {
        this.talking = null;
        this.dwell = 0;
        deps.beside(null);
        folk.talk(null);
      }
    }
    if (this.leading && folk.ewe) {
      const f = this.step('lead');
      const home = folk.list.find((p) => p.id === 'packie')!.position;
      if (!f) this.leading = false;
      else if (folk.ewe.position.distanceTo(home) < NEAR_HOME) {
        this.leading = false;
        folk.ewe.lead(false);
        this.finish(f);
      }
    }
  }
}

const called = (id: PersonId): string => people.find((p) => p.id === id)!.called;

function localStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function load(seed: string): Kept {
  const fresh: Kept = { met: [], steps: {}, twist: [], turn: {} };
  try {
    return { ...fresh, ...(JSON.parse(localStorageGet(KEY + seed) ?? '{}') as Partial<Kept>) };
  } catch {
    return fresh;
  }
}
function save(seed: string, kept: Kept): void {
  try {
    localStorage.setItem(KEY + seed, JSON.stringify(kept));
  } catch { /* storage is off: they will ask again tomorrow */ }
}
/** Starting again: nobody has met her yet. */
export function forget(seed: string): void {
  try {
    localStorage.removeItem(KEY + seed);
  } catch { /* storage is off: there is nothing to forget */ }
}
