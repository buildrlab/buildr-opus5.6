/** What she needs to know, over the picture: whether she is seen, where they are, and what to press, shown on the thing itself. */
import * as THREE from 'three';
import type { Device } from '../core/input';
import { icons } from '../ui/icons';
import './chase.css';

export type Look = 'hidden' | 'clear' | 'near' | 'heard' | 'looking' | 'seen' | 'lost';
const WORDS: Record<Look, string> = {
  hidden: 'Hidden',
  clear: 'Not seen',
  near: 'One is close',
  heard: 'He will hear you',
  looking: 'He is looking',
  seen: 'Seen! Run',
  lost: 'They have lost you',
};
const key = (d: Device, k: string, pad: string, icon: string) =>
  d === 'touch' ? `<i class="ico">${icon}</i>` : `<kbd>${d === 'gamepad' ? pad : k}</kbd>`;
const HIDE = icons.hide;

export class Hud {
  private root = document.createElement('div');
  private eye: HTMLElement;
  private word: HTMLElement;
  private bar: HTMLElement;
  private tip: HTMLElement;
  private marks: HTMLElement[] = [];
  private grass: HTMLElement;
  private dog: HTMLElement;
  private quiet: HTMLElement;
  private wasLook: Look | null = null;
  private wasTip = '';
  private v = new THREE.Vector3();
  private button: HTMLElement | null;
  private buttonWas = '';

  constructor(private parent: HTMLElement) {
    this.root.className = 'chase';
    this.root.innerHTML = /* html */ `
      <div class="ch-eye" role="status"><svg viewBox="0 0 40 24" aria-hidden="true"><path class="lid" d="M2 12Q20-5 38 12 20 29 2 12Z"/><circle cx="20" cy="12" r="5.5"/><path class="shut" d="M3 11q17 14 34 0M9 16l-2 4M20 19v4M31 16l2 4"/></svg><b></b><i></i></div>
      ${'<div class="ch-mark"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="17"/><circle class="k" cx="22" cy="22" r="17" pathLength="1"/></svg><b></b><em></em><s></s></div>'.repeat(4)}
      <div class="ch-spot ch-grass"></div><div class="ch-spot ch-dog">Bosun</div>
      <div class="ch-hush"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle class="k" cx="22" cy="22" r="19" pathLength="1"/></svg><b></b><span>Hush</span></div>
      <p class="ch-tip" aria-live="polite"></p>`;
    parent.append(this.root);
    parent.classList.add('chased');
    const q = (s: string) => this.root.querySelector<HTMLElement>(s)!;
    this.eye = q('.ch-eye');
    this.word = q('.ch-eye b');
    this.bar = q('.ch-eye i');
    this.tip = q('.ch-tip');
    this.grass = q('.ch-grass');
    this.dog = q('.ch-dog');
    this.quiet = q('.ch-hush');
    this.marks = [...this.root.querySelectorAll<HTMLElement>('.ch-mark')];
    this.spots = this.marks.map(() => ({ x: -999, y: 0 }));
    this.button = parent.querySelector<HTMLElement>('.t-shield');
    if (this.button) {
      this.buttonWas = this.button.innerHTML;
      this.button.innerHTML = HIDE;
      this.button.setAttribute('aria-label', 'Get down');
    }
  }

  keys(d: Device): { hide: string; whistle: string } {
    return {
      hide: key(d, 'C', 'LT', HIDE),
      whistle: key(d, 'Q', 'Y', icons.whistle),
    };
  }

  /** The button stays lit while she is down, because a press will get her up again. */
  low(on: boolean): void {
    this.button?.classList.toggle('ducked', on);
  }

  show(on: boolean): void {
    this.root.classList.toggle('on', on);
  }

  look(state: Look, sure: number): void {
    if (state !== this.wasLook) {
      this.wasLook = state;
      this.eye.dataset.look = state;
      this.word.textContent = WORDS[state];
    }
    this.bar.style.scale = `${sure.toFixed(3)} 1`;
  }

  say(html: string): void {
    if (html === this.wasTip) return;
    this.wasTip = html;
    this.tip.classList.toggle('on', !!html);
    if (html) this.tip.innerHTML = html;
  }

  private x = 0;
  private y = 0;
  private age = 0;
  private readonly boxes: (DOMRect | null)[] = [null, null, null];
  private readonly spots: { x: number; y: number }[];

  /** Puts something over a place in the world. False when it is off the screen. */
  private over(e: HTMLElement, at: THREE.Vector3, camera: THREE.Camera, room = 42): boolean {
    const v = this.v.copy(at).project(camera);
    const on = v.z < 1 && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.94;
    if (on) {
      this.x = Math.min(Math.max((v.x + 1) * 0.5 * innerWidth, room), innerWidth - room);
      this.y = (1 - v.y) * 0.5 * innerHeight;
      this.put(e);
    }
    return on;
  }

  private put(e: HTMLElement): void {
    e.style.transform = `translate(${this.x.toFixed(1)}px, ${this.y.toFixed(1)}px)`;
  }

  /** Below any box of words that a sign would otherwise lie on. The boxes are measured now and then, not at every picture. */
  private clear(): void {
    if (this.age-- <= 0) {
      this.age = 12;
      this.boxes[0] = this.tip.classList.contains('on') ? this.tip.getBoundingClientRect() : null;
      this.boxes[1] = this.parent.querySelector('.waypoint.on')?.getBoundingClientRect() ?? null;
      this.boxes[2] = this.eye.getBoundingClientRect();
    }
    for (let twice = 0; twice < 2; twice++)
      for (const b of this.boxes) {
        if (!b || !b.width || this.x + 72 < b.left || this.x - 72 > b.right || this.y + 26 < b.top || this.y - 62 > b.bottom) continue;
        // A box at the foot of the screen has no room under it.
        this.y = b.bottom + 90 > innerHeight ? b.top - 28 : b.bottom + 64;
      }
    for (const o of this.spots) if (Math.abs(this.x - o.x) < 86 && Math.abs(this.y - 18 - o.y) < 58) this.y = o.y + 80;
  }

  spot(which: 'grass' | 'dog', at: THREE.Vector3 | null, camera: THREE.Camera, html = ''): void {
    const e = which === 'grass' ? this.grass : this.dog;
    if (html && e.dataset.was !== html) e.innerHTML = `<span>${(e.dataset.was = html)}</span>`;
    const on = !!at && this.over(e, at, camera, 84);
    if (on) {
      this.clear();
      this.put(e);
    }
    e.classList.toggle('on', on);
  }

  /** Guard `i`: over his head, or at the edge of the screen on his side. `turn` is his way from where she looks, radians to the right. */
  mark(
    i: number,
    at: THREE.Vector3 | null,
    metres: number,
    sure: number,
    mind: 'calm' | 'curious' | 'after',
    turn: number,
    camera: THREE.Camera,
  ): void {
    const e = this.marks[i];
    e.classList.toggle('on', !!at);
    const mine = this.spots[i];
    mine.x = -999;
    if (!at) return;
    const seen = this.over(e, at, camera);
    e.classList.toggle('edge', !seen);
    e.dataset.mind = mind;
    if (!seen) {
      const x = Math.sin(turn);
      const y = -Math.cos(turn);
      // Round an oval that keeps clear of the thumbs and the words.
      this.x = (0.5 + x * 0.43) * innerWidth;
      this.y = (0.46 + y * (y < 0 ? (innerWidth < innerHeight ? 0.15 : 0.3) : 0.2)) * innerHeight;
      e.classList.toggle('under', y > 0.2);
      (e.lastElementChild as HTMLElement).style.rotate = `${turn.toFixed(3)}rad`;
    }
    // Two guards the same way stand side by side, not one on the other.
    const way = this.x > innerWidth / 2 ? -50 : 50;
    for (let j = 0, moved = 0; j < i; j++) {
      const o = this.spots[j];
      if (Math.abs(this.x - o.x) >= 48 || Math.abs(this.y - o.y) >= 60) continue;
      this.x = o.x + way;
      // Moved on to another, perhaps: look at them all again.
      if (++moved < 4) j = -1;
    }
    mine.x = this.x;
    mine.y = this.y;
    this.put(e);
    e.style.setProperty('--sure', (1 - sure).toFixed(3));
    const text = mind === 'after' ? '!' : mind === 'curious' ? '?' : '';
    if (e.dataset.text !== text) e.querySelector('b')!.textContent = e.dataset.text = text;
    const m = `${Math.round(metres)}\u00a0m`;
    const em = e.querySelector('em')!;
    if (em.textContent !== m) em.textContent = m;
  }

  /** A scene has the picture, and this has something to say in it. */
  turn(on: boolean): void {
    this.root.classList.toggle('turn', on);
    if (!on) this.say('');
  }

  /** The thing to press, over Bosun himself, and how long is left to press it. */
  hush(at: THREE.Vector3 | null, camera: THREE.Camera, left: number, d: Device): void {
    const e = this.quiet;
    e.classList.toggle('on', !!at);
    if (!at) return;
    this.over(e, at, camera, 60);
    e.style.setProperty('--left', left.toFixed(3));
    const what = d === 'touch' ? icons.use : d === 'gamepad' ? 'X' : 'E';
    if (e.dataset.was !== what) e.querySelector('b')!.innerHTML = e.dataset.was = what;
  }

  dispose(): void {
    this.root.remove();
    this.parent.classList.remove('chased');
    if (this.button) {
      this.low(false);
      this.button.innerHTML = this.buttonWas;
      this.button.setAttribute('aria-label', 'Shield');
    }
  }
}
