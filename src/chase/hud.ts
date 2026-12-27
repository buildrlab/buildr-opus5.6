/** What she needs to know, over the picture: whether she is seen, where they are, and what to press, shown on the thing itself. */
import * as THREE from 'three';
import type { Device } from '../core/input';
import { icons } from '../ui/icons';
import './chase.css';

export type Look = 'hidden' | 'clear' | 'near' | 'looking' | 'seen' | 'lost';
const WORDS: Record<Look, string> = {
  hidden: 'Hidden',
  clear: 'Not seen',
  near: 'One is close',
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

  /** Puts something over a place in the world. False when it is off the screen. */
  private over(e: HTMLElement, at: THREE.Vector3, camera: THREE.Camera, room = 42): boolean {
    const v = this.v.copy(at).project(camera);
    const on = v.z < 1 && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.94;
    if (on)
      e.style.transform = `translate(clamp(${room}px, ${((v.x + 1) * 50).toFixed(2)}cqw, 100cqw - ${room}px), ${((1 - v.y) * 50).toFixed(2)}cqh)`;
    return on;
  }

  spot(which: 'grass' | 'dog', at: THREE.Vector3 | null, camera: THREE.Camera, html = ''): void {
    const e = which === 'grass' ? this.grass : this.dog;
    if (html && e.dataset.was !== html) e.innerHTML = `<span>${(e.dataset.was = html)}</span>`;
    e.classList.toggle('on', !!at && this.over(e, at, camera, 84));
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
    if (!at) return;
    const seen = this.over(e, at, camera);
    e.classList.toggle('edge', !seen);
    e.dataset.mind = mind;
    if (!seen) {
      const x = Math.sin(turn);
      const y = -Math.cos(turn);
      // Round an oval that keeps clear of the thumbs and the words.
      e.style.transform = `translate(${(50 + x * 43).toFixed(2)}cqw, ${(46 + y * (y < 0 ? (innerWidth < innerHeight ? 15 : 30) : 20)).toFixed(2)}cqh)`;
      e.classList.toggle('under', y > 0.2);
      (e.lastElementChild as HTMLElement).style.rotate = `${turn.toFixed(3)}rad`;
    }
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
