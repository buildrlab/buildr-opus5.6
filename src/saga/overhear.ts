/** The islanders among themselves: what there is for them to say, and their words over their heads when she is near enough to make them out. */
import * as THREE from 'three';
import type { Ctx, GameState, Gossip } from '../core/types';
import { EARSHOT, toOverhear, WORDS, type Overheard } from '../story/overheard';
import type { AnyId, PersonId } from '../story/people';
import type { Chapter } from './types';

export interface Listening {
  root: HTMLElement;
  state: GameState;
  camera: THREE.PerspectiveCamera;
  called(id: AnyId): string;
  /** The day she is on, with the step and what has happened, or null when it is no time for talk. */
  now(): { day: Chapter; step: number; marks: string[] } | null;
  /** Nothing else is being said, or played that matters. */
  idle(): boolean;
  /** Something is up on the screen that has to be read. */
  taken(): boolean;
  goal(): THREE.Vector3 | null;
  kept(): void;
}

const at = new THREE.Vector3();
/** Metres past which words that are up already are let go. */
const GONE = WORDS + 3;

export class Overhear implements Gossip {
  readonly earshot = EARSHOT;
  private el = document.createElement('p');
  private left = 0;
  private from: THREE.Vector3 | null = null;
  private wide = 0;

  constructor(ctx: Ctx, private d: Listening) {
    this.el.className = 'heard';
    this.el.setAttribute('aria-live', 'polite');
    d.root.append(this.el);
    ctx.events.on('folk:murmur', ({ who, text, position }) => {
      if (d.taken() || position.distanceTo(d.state.player.position) > WORDS) return this.hide();
      this.write(who, text, position);
    });
    // What they say to her when they are caught at it is written up the same way. Anything else said out loud has its own words.
    ctx.events.on('folk:say', ({ who, text, position }) => (text === this.last?.shy?.text && !d.taken() ? this.write(who, text, position) : this.hide()));
  }

  private write(who: AnyId, text: string, position: THREE.Vector3): void {
    const name = document.createElement('b');
    name.textContent = this.d.called(who);
    this.el.replaceChildren(name, text);
    this.from = position;
    this.left = 1.1 + text.length * 0.052;
    this.wide = this.el.offsetWidth;
    this.place();
    this.el.classList.add('on');
  }

  /** The last talk that was handed out. */
  private last: Overheard | null = null;

  /** What two or three of those who `can` might say next. */
  next(can: (id: PersonId) => boolean): Overheard | null {
    const now = this.open ? this.d.now() : null;
    const found = (now && toOverhear(now.day, now.step, now.marks).find((o) => [...o.lines, ...(o.shy ? [o.shy] : [])].every((l) => can(l.who)))) ?? null;
    if (found) this.last = found;
    return found;
  }

  begun(o: Overheard): void {
    const marks = this.d.now()?.marks;
    if (!marks || marks.includes(`heard:${o.id}`)) return;
    marks.push(`heard:${o.id}`);
    this.d.kept();
  }

  get open(): boolean {
    return !!this.d.now() && this.d.idle() && !this.d.taken();
  }

  get goal(): THREE.Vector3 | null {
    return this.d.goal();
  }

  private hide(): void {
    this.left = 0;
    this.el.classList.remove('on');
  }

  /** Over the head of whoever says it, and never off the side of the picture. */
  private place(): boolean {
    at.copy(this.from!);
    at.y += 2.05;
    at.project(this.d.camera);
    if (at.z > 1 || Math.abs(at.x) > 1.15 || Math.abs(at.y) > 1) return false;
    const room = this.wide / 2 + 12;
    const x = Math.min(innerWidth - room, Math.max(room, ((at.x + 1) / 2) * innerWidth));
    const y = Math.max(innerHeight * 0.24, ((1 - at.y) / 2) * innerHeight);
    this.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    return true;
  }

  update(dt: number): void {
    if (this.left <= 0) return;
    this.left -= dt;
    if (this.left <= 0 || this.d.taken() || this.from!.distanceTo(this.d.state.player.position) > GONE || !this.place()) this.hide();
  }
}
