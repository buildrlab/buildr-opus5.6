/**
 * What happens on the way round, so that no two parts of the race are the same water: the others have something to shout, dolphins come up at
 * her bow, one of them turns too wide at the buoy, gannets go down beside her on the way home, and then the shore can be heard. None of it
 * asks anything of her, and none of it stops her pulling.
 */
import * as THREE from 'three';
import type { Currach } from '../game/currach';
import type { Ctx, GameState, Life, StoryLine, World } from '../core/types';
import type { AnyId } from '../story/people';
import type { Course, Mark } from './course';

export interface Hands {
  ctx: Ctx;
  state: GameState;
  world: World;
  life: Life;
  course: Course;
  /** The other two, the one on the inside first. */
  rivals: readonly { boat: Currach; s: number }[];
  her: Currach;
  say(lines: StoryLine[]): void;
  /** Where those who are watching stand. */
  shore: THREE.Vector3;
}

type Line = readonly [who: AnyId | null, name: string, text: string];
interface Words {
  start: Line;
  /** The one on the inside to the one who is going wide, and what he gets for it. */
  wide: readonly [Line, Line];
  /** Where there is not the water for dolphins. */
  shallow: Line;
  behind: Line;
  ahead: Line;
}

const TADHG: Line = ['tadhg', 'Tadhg', "They're tired! I can see them being tired!"];
/** The week's race, against two from the mainland. */
const MAINLAND: Words = {
  start: ['rower1', 'The big one', 'Is that a boat, or did somebody tar a basket?'],
  wide: [
    ['rower1', 'The big one', "Keep in! You're going wide!"],
    ['rower2', 'The other one', "I'm not going wide. The buoy is."],
  ],
  shallow: ['rower2', 'The other one', 'How many has she in there with her?'],
  behind: ['rower2', 'The other one', "Don't look back. Don't look back."],
  ahead: ['rower1', 'The big one', 'Where did she come out of?'],
};
/** Any other day it is Sorcha and Colm. */
const HOME: Words = {
  start: ['colm', 'Colm', "I've letters to be home for. I won't be waiting."],
  wide: [
    ['sorcha', 'Sorcha', "Colm! You're going wide!"],
    ['colm', 'Colm', "I'm taking the scenic way."],
  ],
  shallow: ['sorcha', 'Sorcha', 'Long and easy, Colm. You are not chopping wood.'],
  behind: ['colm', 'Colm', "That's only the tide. That isn't us at all."],
  ahead: ['sorcha', 'Sorcha', 'You have that boat going better than I do.'],
};
/** Metres that the one on the outside swings out by. */
const WIDE = 4;
const read = (text: string) => 1.7 + text.length * 0.052;

export class Round {
  private done = new Set<string>();
  private queue: Line[] = [];
  private left = 0;
  private tried = 0;
  /** How far round she is when they are down among the fish. */
  private gannets = Infinity;
  private mark: Mark = { x: 0, z: 0, yaw: 0 };
  private at = new THREE.Vector3();

  constructor(private on: Hands) {}

  begin(): void {
    this.done.clear();
    this.queue.length = 0;
    this.left = this.tried = 0;
    this.gannets = Infinity;
  }

  private get words(): Words {
    return this.on.state.week ? MAINLAND : HOME;
  }
  /** Once in a race. */
  private once(what: string): boolean {
    if (this.done.has(what)) return false;
    this.done.add(what);
    return true;
  }

  private tell(...lines: Line[]): void {
    this.queue.push(...lines);
  }
  private speak(dt: number): void {
    this.left -= dt;
    if (this.left > 0 || !this.queue.length) return;
    const { say, life, ctx, rivals, shore, her } = this.on;
    const [who, name, text] = this.queue.shift()!;
    const hold = read(text);
    this.left = hold + 0.2;
    say([who ? { who: name, text, hold } : { text, hold }]);
    if (!who) return;
    const from = who === 'tadhg' ? shore : rivals[who === 'rower1' || who === 'sorcha' ? 0 : 1].boat.afloat.position;
    life.people?.speak(who, hold - 0.3);
    ctx.events.emit('folk:say', { who, text, position: from.distanceTo(her.afloat.position) > 1 ? from : shore });
  }

  /** `s` is how far round she is, and `ahead` whether nobody is in front of her. */
  update(dt: number, s: number, ahead: boolean): void {
    const { course, rivals, life, state, her, world, shore } = this.on;
    const { length, leg } = course;
    const { words } = this;
    this.speak(dt);
    if (s > length * 0.09 && this.once('start')) this.tell(words.start);

    if (s > length * 0.24 && s < length * 0.33 && !this.done.has('sea') && (this.tried -= dt) <= 0) {
      this.tried = 1;
      if (life.sea?.dolphins(her.afloat, state, 17)) {
        this.once('sea');
        this.tell([null, '', 'Dolphins. They think this is a race.']);
      }
    }

    if (s >= length * 0.33 && this.once('sea')) this.tell(words.shallow);

    if (rivals[1].s > leg - 3 && Math.abs(rivals[1].s - s) < 40 && this.once('wide')) this.tell(...words.wide);

    if (s > length * 0.53 && this.once('birds')) {
      // Well ahead, as they have to fly in and look first. Beside the way home and not in it, on the side where the water is deeper.
      const near = [13, -13].map((side) => {
        const { x, z } = course.at(Math.min(length - 5, s + 78), side, this.mark);
        return { x, z, y: world.heightAt(x, z) };
      });
      const { x, z } = near[near[0].y < near[1].y ? 0 : 1];
      if (life.sea?.gannets(this.at.set(x, state.tide, z), 26)) this.gannets = Math.min(length * 0.72, s + 34);
    }
    if (s > this.gannets) {
      this.gannets = Infinity;
      this.tell([null, '', 'Gannets. They come down like dropped knives.']);
    }

    if (s > length * 0.76 && this.once('shore')) this.tell(TADHG);
    if (s > length * 0.9 && this.once('last')) this.tell(ahead ? words.ahead : words.behind);
    // The nearer she gets the more of it there is.
    if (s > length * 0.72) {
      const level = Math.min(1, (s / length - 0.72) / 0.25);
      this.on.ctx.events.emit('crowd:tense', { position: shore, size: 0.2, level: 0.2 + 0.7 * level });
    }
  }

  /** How far the one on the outside is out of his lane, for the way he has gone. */
  swing(s: number): number {
    const { leg, length } = this.on.course;
    const bend = length - leg * 2;
    const k = (s - leg + 6) / (bend + 14);
    return k > 0 && k < 1 ? WIDE * Math.sin(Math.PI * k) : 0;
  }
}
