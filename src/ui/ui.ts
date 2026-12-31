
import { ShellCard, shellRow } from './shells';
import { LiveKeys } from './keys';
import { PadMenu } from './pad';
import { COUNTIES, PRIZES } from '../game/colours';
import type { Device, Input } from '../core/input';
import type { Card, SightKind, StoryLine } from '../core/types';
import { KINDS, PAGES, type Album } from '../game/album';
import { FILMS, SKIES, type Film, type Sky } from '../game/studio';
import type { Settings } from '../game/save';
import { icons } from './icons';
import { settling } from './settle';
import { GUIDES, guideHtml, switchHtml, ringSwitch } from './howto';

/** Photographs taken in the game, one for each thing the title can go straight to. */
const PICTURES = import.meta.glob<string>('./doors/*.webp', { eager: true, import: 'default' });
export const picture = (id: string): string => {
  const src = PICTURES[`./doors/${id}.webp`];
  return src ? `<img src="${src}" alt="" width="320" height="200" draggable="false">` : '';
};
/** 'the road bowls' as it goes under its picture. */
const named = (label: string): string => {
  const s = label.replace(/^the /, '');
  return s[0].toUpperCase() + s.slice(1);
};

export type Hint =
  | 'whistle' | 'move' | 'walk' | 'faster' | 'follow' | 'fire' | 'shield' | 'relight' | 'lost' | 'shards' | 'carry' | 'aim' | 'leap' | 'glide' | 'rise' | 'launch' | 'chimes' | 'gather' | 'gap' | 'stay' | 'all' | 'ride' | 'snap' | 'session' | 'row' | 'home' | 'cave' | 'pub';

export interface EndingInfo {
  lines: string[];
  found: number;
  seconds: number;
  seed: string;
  link: string;
  saveChart(): Promise<string>;
}

export interface MenuActions {
  /** The instructions for what she is at, and the way to open them large. */
  guide: string;
  how(): void;
  resume(): void;
  settings: Settings;
  change(settings: Settings): void;
  restart(): void;
  /** How much is done, line by line and altogether. */
  sofar: { what: string; have: number; of: number; hint: string }[];
  share: number;
  /** Favours asked of her and not finished. */
  asked: string[];
  /** Not offered where she can't be seen properly. */
  dress?: () => void;
  unstick(): void;
  photo(): void;
  /** Not while she is off the chart. */
  chart?(): void;
  album(): void;
  /** Where she is in the week: the day, what comes next, and a way straight to it. */
  week: { day: string; sofar: string; task: string; go: (() => void) | null; /** What it is all for, as HTML. */ homes: string } | null;
  /** The game she is in the middle of. */
  game: { label: string; again: (() => void) | null; leave(): void } | null;
  /** Something in the story that she would sooner not play through. */
  pass: { label: string; go(): void } | null;
  yours(): void;
  /** Off to one of the island's pastimes, and back again. Empty when this is no time to leave. */
  outings: { id: string; label: string; go(): void }[];
  link: string;
  seed: string;
}

export interface TitleInfo {
  seed: string;
  tagline: string;
  /** What the main game is about, for somebody who has never heard of it. */
  premise: string;
  canContinue: boolean;
  lit: number;
  finished: boolean;
  /** The old story of the lamps. */
  begin(fresh: boolean): void;
  /** The main game: the day she is on, 'done', or null before the first. */
  week: { at: string | null; /** What has happened up to now, for somebody coming back. */ sofar: string; /** Where she was going. */ next: string; begin(fresh: boolean): void };
  /** Ways straight to one of the pleasures of the island, for those with only a few minutes. */
  doors: { id: string; label: string; /** How many of its three shells she has, or null if it has none to give. */ shells: number | null; go(): void }[];
  newIsland(): void;
  /** The day's games, on the day's island. */
  pattern(): void;
  /** Her days, taking them elsewhere, and the rest of it. */
  yours(): void;
  useSeed(seed: string): void;
}

export interface PhotoDials { day: number; storm: number; blur: number; sky: Sky; film: Film }

export interface PhotoInfo {
  day: number;
  storm: number;
  seed: string;
  /** Puts them on, and gives back what they had to become. */
  set(values: PhotoDials): PhotoDials;
  /** Round in front of her, or back to her own eyes. */
  face(on: boolean): void;
  save(): Promise<string>;
  take(): void;
  /** Some seconds of it as a video, where the browser can make one. */
  film?: { roll(): boolean; cut(): Promise<Blob | null>; keep(film: Blob): Promise<string> };
  album(): void;
  close(): void;
}

const options = (list: readonly [string, string][]) => list.map(([value, name]) => `<option value="${value}">${name}</option>`).join('');

type Keys = Record<Device, string>;
const key = (k: string) => `<kbd>${k}</kbd>`;
const KEY: Record<'use' | 'whistle' | 'jump' | 'shield' | 'run' | 'chart' | 'photo', Keys> = {
  chart: { keyboard: key('Tab'), gamepad: key('Up'), touch: '' },
  photo: { keyboard: key('P'), gamepad: key('Back'), touch: `<i class="ico">${icons.camera}</i>` },
  use: { keyboard: key('E'), gamepad: key('X'), touch: `<i class="ico">${icons.use}</i>` },
  whistle: { keyboard: key('Q'), gamepad: key('Y'), touch: `<i class="ico">${icons.whistle}</i>` },
  jump: { keyboard: key('Space'), gamepad: key('A'), touch: `<i class="ico">${icons.jump}</i>` },
  shield: { keyboard: `${key('C')} or right mouse`, gamepad: key('LT'), touch: `<i class="ico">${icons.shield}</i>` },
  run: { keyboard: key('Shift'), gamepad: key('RT'), touch: 'Push the stick further' },
};

const rowing = (d: Device): string =>
  d === 'touch' ? 'Left thumb rows. Push further to pull harder.'
    : d === 'gamepad' ? `Left stick rows. Hold ${KEY.run[d]} to pull harder.`
      : `${key('W')}${key('A')}${key('S')}${key('D')} row. Hold ${KEY.run[d]} to pull harder.`;

const HINTS: Record<Hint, (d: Device) => string> = {
  whistle: (d) => `${KEY.whistle[d]} Whistle`,
  move: (d) => d === 'touch'
    ? 'Left thumb walks, right thumb looks. Go to the fire.'
    : d === 'gamepad' ? 'Left stick walks, right stick looks. Go to the fire.'
      : `${key('W')}${key('A')}${key('S')}${key('D')} walk. To look, click and move the mouse, or swipe two fingers on a trackpad. Go to the fire.`,
  walk: (d) => d === 'touch'
    ? 'Put your left thumb down and push to walk. Drag on the right to look around.'
    : d === 'gamepad' ? 'Left stick walks, right stick looks.'
      : `${key('W')}${key('A')}${key('S')}${key('D')} or the arrows walk. To look about, swipe two fingers on a trackpad, or click and move the mouse.`,
  faster: (d) => (d === 'touch' ? 'Push further to run.' : `Hold ${KEY.run[d]} to run.`),
  follow: (d) => (d === 'touch' ? 'Push the stick further to run. Follow Bosun up the path.' : `Hold ${KEY.run[d]} to run. Follow Bosun up the path.`),
  fire: (d) => `${KEY.use[d]} Light the lantern at the driftwood fire`,
  shield: (d) => `When the grass flattens, a gust is coming. Hold ${KEY.shield[d]} to shield the flame, or get behind a wall.`,
  relight: (d) => `The lantern is out. ${KEY.whistle[d]} and Bosun will take you to the last fire.`,
  lost: (d) => `${KEY.whistle[d]} Whistle, and Bosun will show you the way`,
  shards: () => 'Three pieces of the lens are buried nearby. Follow Bosun.',
  carry: () => 'Take the pieces back to the lighthouse',
  aim: (d) => (d === 'touch' ? 'Drag to turn the light. Find the next lighthouse.' : 'Turn the light. Find the next lighthouse.'),
  leap: (d) => `${KEY.jump[d]} Leap`,
  glide: (d) => d === 'touch'
    ? 'Steer with your left thumb. Up dives, down climbs.'
    : d === 'gamepad' ? 'Left stick steers. Push up to dive, pull back to climb. Wind lifts you along the cliffs.'
    : `${key('A')}${key('D')} bank, ${key('W')} dive, ${key('S')} climb. Wind lifts you along the cliffs.`,
  rise: () => 'Steer into the spirals. Rising wind will carry you up.',
  launch: (d) => `Run off the edge and press ${KEY.jump[d]} in the air`,
  chimes: () => 'Four stones glow, one after another. Ring them in the same order.',
  gather: () => 'Turn the great lens to each light, and hold it there',
  gap: (d) => `${KEY.whistle[d]} Whistle`,
  stay: (d) => `The island is yours. ${KEY.whistle[d]} Whistle, and Bosun will lead you to a page of the watch book.`,
  ride: (d) => d === 'touch'
    ? `Push the stick further to gallop. ${KEY.jump[d]} jumps. Use the prompt to climb down.`
    : `Hold ${KEY.run[d]} to gallop. ${KEY.jump[d]} jumps, ${KEY.use[d]} climbs down.`,
  snap: (d) => `${KEY.photo[d]} Photograph it for the album`,
  session: (d) => `Somebody is playing music at the pub. ${KEY.whistle[d]} Whistle, and Bosun will take you.`,
  home: (d) => rowing(d),
  row: (d) => `${rowing(d)} Bright floats mark the lobster pots.`,
  cave: (d) => d === 'touch'
    ? 'Left thumb rows. Go in under the arch, right to the back.'
    : `${d === 'gamepad' ? 'Left stick rows.' : `${key('W')}${key('A')}${key('S')}${key('D')} row.`} Go in under the arch, right to the back.`,
  pub: () => 'Walk up to anything: the players, the slate, the shelf, the coats.',
  all: () => 'That is every page. All that is left is to wander.',
};

const LAMPS = 5;
/** Seconds in a film. */
const FILM = 8;

/** Everything drawn over the 3D view. Plain DOM, no framework. */
/** Himself, very fast, and Bosun behind him with his box ticked. */
const CRAYON = /* html */ `<svg class="scribble" viewBox="0 0 300 92" role="img" aria-label="A crayon drawing: a boy running, with a dog behind him, and the sun out.">
  <g class="c-green"><path d="M4 84C60 78 120 88 180 82S270 86 296 80M20 88C70 84 150 91 240 86"/></g>
  <g class="c-gold"><circle cx="270" cy="20" r="11"/><path d="M270 2V-4M254 10L248 5M250 24L242 26M286 32L292 37M270 38V45"/></g>
  <g class="c-red"><path d="M176 11C184 5 194 8 197 15M178 14L174 8M184 10L183 4M191 10L193 4"/></g>
  <g class="c-blue"><circle cx="187" cy="21" r="10"/><path d="M183 19V20M191 19V20M182 25Q187 29 192 24M185 31L178 56M183 38L200 44L208 36M182 39L166 37L160 46M178 56L196 64L190 80M178 56L164 68L148 66"/></g>
  <g class="c-ink"><path d="M62 52H102M62 52L52 38M63 55L50 78M69 56L72 78M95 56L88 78M101 55L116 74M102 52L110 42M108 34H122L132 42L122 48H110ZM110 34L107 26L115 33"/><path d="M116 39V40"/></g>
  <g class="c-red"><path d="M103 50L112 52M30 46H14M34 58H10M136 52H124"/></g></svg>`;
/** Somebody of nine wrote this, pressing hard: no two letters the same size, or on the same line. */
const scrawl = (all: NodeListOf<HTMLElement>): void => {
  let n = 7;
  const next = () => (n = (n * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5;
  all.forEach((el) => {
    const words = el.textContent!;
    el.setAttribute('aria-label', words);
    [...el.childNodes].filter((c) => c.nodeType === Node.TEXT_NODE).forEach((c) => {
      const line = document.createElement('span');
      line.setAttribute('aria-hidden', 'true');
      line.innerHTML = c.textContent!.trim().split(' ').map((w) => `<span>${[...w].map((l) => `<i style="rotate:${(next() * 16).toFixed(1)}deg;translate:0 ${(next() * 5).toFixed(1)}px;font-size:${(1 + next() * 0.24).toFixed(2)}em">${escape(l)}</i>`).join('')}</span>`).join(' ');
      c.replaceWith(line);
    });
  });
};

export class Ui {
  readonly root: HTMLElement;
  private el: Record<string, HTMLElement> = {};
  private device: Device;
  hintNow: Hint | null = null;
  promptNow: string | null = null;
  private lines: StoryLine[] = [];
  private lineLeft = 0;
  private lineGap = 0;
  private toastLeft = 0;
  private closeCard: (() => void) | null = null;
  private flameDraw = -1;
  private focusMark = '';

  constructor(parent: HTMLElement, private input: Input, private sound: () => void) {
    this.device = input.device;
    this.root = document.createElement('div');
    this.root.id = 'ui';
    this.root.innerHTML = /* html */ `
      <div class="mark" data-el="mark"><svg viewBox="0 0 24 24"><path d="M12 21 4.5 10.5 12 3l7.5 7.5Z"/></svg></div>
      <div class="bars" data-el="bars"><b></b><b></b></div>
      <div class="hud" data-el="hud">
        <div class="lamps" data-el="lamps" role="img" aria-label="Lighthouses lit: 0 of 5">${'<i></i>'.repeat(LAMPS)}</div>
        <button class="round" data-el="menuButton" aria-label="Menu">${icons.menu}</button>
        <button class="round ask" data-el="askButton" aria-label="How to play" title="How to play (H)">?</button>
        <button class="quit" data-el="quit"></button>
        <p class="waypoint" data-el="goal"><i>${icons.way}</i><span></span></p>
        <div class="flame" data-el="flame" role="img" aria-label="Lantern flame">
          <svg viewBox="0 0 48 64"><path class="glass" d="M14 16h20l5 34H9Z"/><path class="frame" d="M14 16h20l5 34H9ZM17 16c0-8 14-8 14 0M24 4v4M8 56h32"/>
          <path class="fire" data-el="fire" d="M24 48c-6 0-8.5-3.8-8.5-7.7 0-5.5 5.6-7.8 6.3-14.3 5.6 2.8 10.7 7.6 10.7 14.3C32.5 44.2 30 48 24 48Z"/></svg>
        </div>
        <div class="found" data-el="found"></div>
      </div>
      <div class="ring" data-el="ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44"/><circle class="k" data-el="ringK" cx="50" cy="50" r="44" pathLength="1"/></svg></div>
      <div class="tune" data-el="tune"></div>
      <div class="place" data-el="place"><b lang="ga"></b><span></span></div>
      <div class="toast" data-el="toast" role="status"></div>
      <div class="low">
        <p class="say" data-el="say" aria-live="polite"></p>
        <p class="hint" data-el="hint"></p>
        <button class="prompt" data-el="prompt"></button>
      </div>
      <div class="touch" data-el="touch">
        <div class="stick" data-el="stick"><b></b></div>
        <button class="t-shield" data-t="shield" aria-label="Shield">${icons.shield}</button>
        <button class="t-whistle" data-t="whistle" aria-label="Whistle">${icons.whistle}</button>
        <button class="t-use" data-t="use" aria-label="Kick or strike">${icons.use}</button>
        <button class="t-jump" data-t="jump" aria-label="Jump">${icons.jump}</button>
      </div>
      <p class="onward" data-el="onward"></p>
      <div class="layer" data-el="layer"></div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-el]').forEach((e) => (this.el[e.dataset.el!] = e));

    this.el.prompt.addEventListener('click', () => input.press('use'));
    this.el.hint.addEventListener('click', () => {
      if (this.hintNow === 'leap') input.press('jump');
      if (this.hintNow === 'snap') input.press('photo');
      if (this.hintNow === 'whistle' || this.hintNow === 'lost' || this.hintNow === 'gap' || this.hintNow === 'stay' || this.hintNow === 'session') input.press('whistle');
    });
    this.el.menuButton.addEventListener('click', () => input.press('pause'));
    this.el.askButton.addEventListener('click', () => input.press('help'));
    this.el.quit.addEventListener('click', () => this.onQuit());
    new LiveKeys(this.root);
    this.earned = new ShellCard(this.root);
    this.wireTouch();
    this.pad = new PadMenu(this.el.layer, input);
    input.onDevice = (d) => this.setDevice(d);
    this.setDevice(input.device);
  }

  earned!: ShellCard;

  private wireTouch(): void {
    this.root.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => {
      const kind = b.dataset.t!;
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        b.classList.add('on');
        if (kind === 'shield') this.input.setTouchShield(true);
        if (kind === 'jump') this.input.setTouchJump(true);
        if (kind === 'whistle') this.input.press('whistle');
        if (kind === 'use') this.input.setTouchUse(true);
      });
      const up = () => {
        b.classList.remove('on');
        if (kind === 'shield') this.input.setTouchShield(false);
        if (kind === 'jump') this.input.setTouchJump(false);
        if (kind === 'use') this.input.setTouchUse(false);
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
    });
  }

  private setDevice(d: Device): void {
    this.device = d;
    this.root.dataset.device = d;
    if (this.hintNow) this.showHint(this.hintNow);
    const p = this.promptNow;
    this.promptNow = null;
    this.prompt(p);
  }

  /* ------------------------------------------------------------ in play */

  update(dt: number): void {
    if (this.named) {
      this.named.left -= dt;
      if (this.named.left <= 0) this.named = null;
      else if (!this.speaking) this.place(this.named.irish, this.named.english);
    }
    if (this.lineLeft > 0) {
      this.lineLeft -= dt;
      if (this.lineLeft <= 0) {
        this.el.say.classList.remove('on');
        this.lineGap = 0.35;
        const { gone } = this.lineNow ?? {};
        this.lineNow = null;
        gone?.();
      }
    } else if (this.lines.length && !this.crying()) {
      this.lineGap -= dt;
      if (this.lineGap <= 0) {
        const line = this.lines.shift()!;
        this.el.say.textContent = line.text;
        if (line.who) {
          const name = document.createElement('b');
          name.textContent = line.who;
          this.el.say.prepend(name);
        }
        this.lineNow = line;
        line.shown?.();
        this.el.say.classList.add('on');
        this.said = this.el.say.getBoundingClientRect();
        this.el.place.classList.remove('on');
        this.lineLeft = (line.hold ?? 3.5) - 0.35;
      }
    }
    if (this.onwardLeft > 0) {
      this.onwardLeft -= dt;
      this.el.onward.classList.toggle('on', this.onwardLeft > 0 && this.onwardLeft < 1.9);
    }
    if (this.toastLeft > 0) {
      // It shares its place with the talk and the big calls, so it keeps its time until they are done.
      const wait = this.speaking || this.crying();
      this.el.toast.classList.toggle('on', !wait);
      if (!wait && (this.toastLeft -= dt) <= 0) this.el.toast.classList.remove('on');
    }

    const s = this.input.stick;
    this.el.stick.classList.toggle('on', !!s);
    // Drawn where the thumb should go, until it goes there.
    const show = !s && this.hintNow === 'walk' && this.device === 'touch';
    this.el.stick.classList.toggle('show', show);
    if (show) {
      this.el.stick.style.transform = `translate(92px, ${innerHeight - 112}px)`;
      (this.el.stick.firstElementChild as HTMLElement).style.transform = '';
    }
    if (s) {
      const d = Math.hypot(s.x - s.x0, s.y - s.y0);
      const k = Math.min(1, 52 / Math.max(d, 1));
      this.el.stick.style.transform = `translate(${s.x0}px, ${s.y0}px)`;
      (this.el.stick.firstElementChild as HTMLElement).style.transform =
        `translate(${(s.x - s.x0) * k}px, ${(s.y - s.y0) * k}px)`;
    }
  }

  /** Is a race's result written across the picture? */
  private crying(): boolean {
    return !!this.root.querySelector('.race.on:not(.over) .r-shout.on:not(.small)');
  }

  /** Replaces whatever is being said. */
  say(lines: StoryLine[]): void {
    this.lines = lines.slice();
    this.lineLeft = 0;
    this.lineGap = 0.2;
    this.el.say.classList.remove('on');
  }

  private lineNow: StoryLine | null = null;
  /** Has read it, and wants the next one. */
  nextLine(): void {
    if (this.lineLeft > 0) this.lineLeft = 0.01;
    this.lineGap = Math.min(this.lineGap, 0.15);
  }

  prompt(label: string | null): void {
    if (label === this.promptNow) return;
    this.promptNow = label;
    if (label) this.el.prompt.innerHTML = `${KEY.use[this.device]} ${label}`;
    this.el.prompt.classList.toggle('on', !!label);
  }

  hint(hint: Hint | null): void {
    if (hint === this.hintNow) return;
    this.hintNow = hint;
    if (hint) this.showHint(hint);
    this.el.hint.classList.toggle('on', !!hint);
  }

  private showHint(hint: Hint): void {
    this.el.hint.innerHTML = HINTS[hint](this.device);
    this.el.hint.dataset.hint = hint;
  }

  toast(text: string, seconds = 2.6): void {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('on');
    this.toastLeft = seconds;
  }

  /** What the session is playing, small, in the corner. */
  tune(name: string, kind: string): void {
    const e = this.el.tune;
    e.textContent = `${name}, ${kind === 'air' ? 'an air' : `a ${kind}`}`;
    e.classList.remove('on');
    void e.offsetWidth;
    e.classList.add('on');
  }

  /** Out of the game in hand. */
  onQuit: () => void = () => {};
  /** The way out, for the games that have no button of their own for it. */
  quit(device: Device | null): void {
    const { quit } = this.el;
    const html = !device ? '' : `${device === 'touch' ? '' : `<kbd>${device === 'gamepad' ? 'B' : 'X'}</kbd> `}Leave`;
    if (quit.innerHTML !== html) quit.innerHTML = html;
  }

  private aimed = '';
  /** What there is to do out here, how far it is, and an arrow `turn` radians round to the right from straight ahead. */
  /** A light over the goal itself, at -1..1 across and up the screen. */
  mark(x: number | null, y = 0, size = 1): void {
    const { mark } = this.el;
    mark.classList.toggle('on', x !== null);
    if (x === null) return;
    const across = ((x + 1) / 2) * innerWidth;
    const down = ((1 - y) / 2) * innerHeight;
    mark.style.transform = `translate(${across.toFixed(1)}px, ${down.toFixed(1)}px) scale(${size.toFixed(2)})`;
    const { said } = this;
    mark.classList.toggle('behind', this.lineLeft > 0 && !!said && across > said.left - 12 && across < said.right + 12 && down > said.top - 6 && down < said.bottom + 32);
  }
  /** Where the line being spoken is on the screen, so that the light keeps out of the words. */
  private said: DOMRect | null = null;

  goal(text: string | null, turn = 0): void {
    const { goal } = this.el;
    if (text !== this.aimed) {
      this.aimed = text ?? '';
      goal.classList.toggle('on', !!text);
      if (text) goal.lastElementChild!.textContent = text;
    }
    if (text) (goal.firstElementChild as HTMLElement).style.transform = `rotate(${turn.toFixed(2)}rad)`;
  }

  /** A place's name may lie over a filmed view of it. Otherwise names keep out of scenes. */
  titled(on: boolean): void {
    this.root.classList.toggle('titled', on);
  }

  /** A place's name, large, for a few seconds. */
  place(irish: string, english: string): void {
    // They share the top of the screen. Whoever is talking finishes first.
    if (this.speaking) {
      this.named = { irish, english, left: 12 };
      return;
    }
    this.named = null;
    const box = this.el.place;
    box.firstElementChild!.textContent = irish;
    box.lastElementChild!.textContent = english;
    box.classList.remove('on');
    void box.offsetWidth;
    box.classList.add('on');
  }
  private named: { irish: string; english: string; left: number } | null = null;
  /** She has started something else before it faded. */
  clearPlace(): void {
    this.named = null;
    this.el.place.classList.remove('on');
  }

  hud(on: boolean): void {
    this.root.classList.toggle('playing', on);
  }

  /** On the pitch the thumb has one big button. */
  sport(on: boolean): void {
    this.root.classList.toggle('sport', on);
  }
  /** There is nothing to jump over in a boat, and no flame to shield. */
  afloat(on: boolean): void {
    this.root.classList.toggle('afloat', on);
  }

  /** Finale: nothing on screen but the words. */
  quiet(on: boolean): void {
    this.root.classList.toggle('quiet', on);
  }

  letterbox(on: boolean): void {
    this.root.classList.toggle('scene', on);
  }

  setLit(n: number): void {
    [...this.el.lamps.children].forEach((e, i) => e.classList.toggle('on', i < n));
    this.el.lamps.setAttribute('aria-label', `Lighthouses lit: ${n} of ${LAMPS}`);
  }

  setFound(n: number): void {
    this.el.found.textContent = n ? `${n} of 10 finds` : '';
  }

  setFlame(flame: number, shield: number, gust: number, show: boolean): void {
    this.el.flame.classList.toggle('on', show);
    this.el.flame.classList.toggle('gust', gust > 0.25 && flame > 0);
    this.el.flame.classList.toggle('held', shield > 0.5);
    const v = Math.round(flame * 40) / 40;
    if (v === this.flameDraw) return;
    this.flameDraw = v;
    this.el.fire.style.transform = `scale(${v > 0 ? 0.45 + v * 0.55 : 0}, ${v > 0 ? 0.3 + v * 0.7 : 0})`;
    this.el.flame.classList.toggle('dim', v > 0 && v < 0.45);
  }

  catching(k: number): void {
    this.el.ring.classList.toggle('on', k > 0.02);
    this.el.ringK.style.strokeDashoffset = String(1 - Math.min(1, k));
  }

  private onwards = 0;
  private onwardLeft = 0;
  /** A line is being said that a press will hurry along. The first few of a sitting say so. */
  onward(): void {
    if (++this.onwards > 8) return;
    this.el.onward.innerHTML = this.device === 'touch' ? 'Tap to go on' : `${key(this.device === 'gamepad' ? 'A' : 'Space')} to go on`;
    this.onwardLeft = 2.6;
  }

  /* ------------------------------------------------------------ cards */

  /** Shows a page to read. Returns a function that turns true once it has been put away. */
  /** The county man's list: what was printed is typed, and what he filled in is in his own hand, a house at a time. */
  list(title: string, rows: { house: string; line: string }[], end: string): () => boolean {
    return this.card({ title, text: end, rows } as Card & { rows: typeof rows }, 'form');
  }

  card(card: Card & { rows?: { house: string; line: string }[]; look?: 'crayon' }, kind: 'paper' | 'book' | 'form'): () => boolean {
    let done = false;
    let age = 0;
    const box = this.layer(`card-layer`, /* html */ `
      <article class="card ${kind} ${card.look ?? ''}" role="dialog" aria-label="${escape(card.title)}">
        ${card.art ? `<svg class="ink" viewBox="0 0 120 90" aria-hidden="true">${card.art}</svg>` : ''}
        <h2>${escape(card.title)}</h2>
        ${card.rows ? `<ol>${card.rows.map((r, i) => `<li style="--i:${i}"><b>${escape(r.house)}</b><span>${escape(r.line)}</span></li>`).join('')}</ol>` : ''}
        ${card.text.split('\n\n').map((p) => `<p>${escape(p).replace(/\n/g, '<br>').replace(/^\[ X \]\s*/, '<i class="box" role="img" aria-label="A box, ticked"></i>')}</p>`).join('')}
        ${card.look ? CRAYON : ''}
        ${card.from ? `<footer>${escape(card.from)}</footer>` : ''}
        <button class="turn">${card.art ? 'Keep it' : card.rows ? 'Give it back to him' : 'Put it back'}</button>
      </article>`);
    if (card.look) scrawl(box.querySelectorAll('h2, p'));
    const button = box.querySelector('button')!;
    const opened = performance.now();
    const close = () => {
      if (done) return;
      done = true;
      this.closeCard = null;
      this.clearLayer();
      this.sound();
    };
    this.closeCard = close;
    button.addEventListener('click', close);
    box.addEventListener('click', (e) => {
      // A tap outside also puts it away, but not one left over from what came before.
      if (e.target === box && performance.now() - opened > 700) close();
    });
    button.focus({ preventScroll: true });
    return () => {
      age += 1;
      // Somebody skipping through the last words should not skip the form as well.
      const early = card.rows ? 40 : 12;
      if (age > early && (this.input.take('confirm') || this.input.take('use') || this.input.take('jump'))) close();
      else if (age <= early) this.input.clear();
      return done;
    };
  }

  get speaking(): boolean {
    return this.lineLeft > 0 || this.lines.length > 0;
  }

  get reading(): boolean {
    return this.closeCard !== null || this.asking;
  }

  /* ------------------------------------------------------------ title, menu, ending, photo */

  title(info: TitleInfo): void {
    const { at } = info.week;
    const start = at
      ? `<button class="main" data-a="week">${at === 'done' ? 'Go back to the island' : `Continue, ${at}`}</button>
         <button data-a="new-week">Start the week again</button><button data-a="yours">Your week</button>`
      : '<button class="main" data-a="week">Start the week</button>';
    const lamps = info.canContinue
      ? `<button class="small" data-a="continue">${info.finished ? 'the island after the lamps' : `the five lamps, ${info.lit} lit`}</button>`
      : '<button class="small" data-a="fresh">the old story of the five lamps</button>';
    const box = this.layer('title-layer', /* html */ `
      <div class="title">
        <h1><span>Skerrylight</span></h1>
        <p class="tag">${escape(info.tagline)}</p>
        <p class="premise-line">${escape(at && at !== 'done' && info.week.sofar || info.premise)}${at && at !== 'done' && info.week.next ? `<span class="next"><b>Next</b> ${escape(info.week.next)}</span>` : ''}</p>
        <div class="row">${start}<button data-a="today">Today’s five games</button><button data-a="how">How to play</button>${at ? '' : '<button data-a="yours">On your phone</button>'}</div>
        ${info.doors.length ? `<div class="straight"><span>Or go straight to</span><button type="button" class="small turn" data-turn="-1" aria-label="Earlier games">‹</button><button type="button" class="small turn" data-turn="1" aria-label="More games">›</button></div><div class="gallery">${info.doors.map((d) => `<button data-a="${d.id}">${picture(d.id)}${d.shells === null ? '' : shellRow(d.shells)}<span>${named(d.label)}</span></button>`).join('')}</div>` : ''}
        <form class="chart">
          <span class="old">Or play</span>${lamps.replace('<button ', '<button type="button" ')}
          <label for="seed">Your island</label>
          <input id="seed" value="${escape(info.seed)}" spellcheck="false" autocapitalize="none" autocomplete="off" maxlength="40">
          <button type="submit" class="small" data-a="go" hidden>Sail there</button>
          <button type="button" class="small" data-a="new">Try another</button>
        </form>
        <p class="note">Every name makes a different island. Share the link and a friend lands on the same one. Best with sound${ringSwitch() ? ', so turn the volume up' : ''}.</p>
      </div>`);
    const seed = box.querySelector<HTMLInputElement>('#seed')!;
    const go = box.querySelector<HTMLButtonElement>('[data-a=go]')!;
    const clean = () => seed.value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    seed.addEventListener('input', () => (go.hidden = clean().length < 2 || clean() === info.seed));
    box.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      if (clean().length > 1 && clean() !== info.seed) info.useSeed(clean());
    });
    const on = (a: string, f: () => void) => box.querySelector(`[data-a=${a}]`)?.addEventListener('click', f);
    on('week', () => this.leaveTitle(() => info.week.begin(false)));
    // one careless tap should not cost somebody their week
    on('new-week', () => {
      const button = box.querySelector<HTMLButtonElement>('[data-a=new-week]')!;
      if (button.classList.contains('sure') || at === 'done') return this.leaveTitle(() => info.week.begin(true));
      button.classList.add('sure');
      button.textContent = 'Yes, lose my place and start again';
    });
    on('continue', () => this.leaveTitle(() => info.begin(false)));
    on('fresh', () => this.leaveTitle(() => info.begin(true)));
    on('new', () => info.newIsland());
    on('today', () => info.pattern());
    on('yours', () => info.yours());
    on('how', () => {
      const guide = info.canContinue || info.week.at === 'done' ? 'free' : 'week';
      this.how(guide, { about: info.premise, close: () => this.title(info) });
    });
    info.doors.forEach((d) => on(d.id, () => this.leaveTitle(d.go)));
    const strip = box.querySelector<HTMLElement>('.gallery');
    if (!strip) return;
    const turns = box.querySelectorAll<HTMLButtonElement>('[data-turn]');
    const ends = () => {
      turns[0].disabled = strip.scrollLeft < 8;
      turns[1].disabled = strip.scrollLeft > strip.scrollWidth - strip.clientWidth - 8;
    };
    turns.forEach((b) => b.addEventListener('click', () => strip.scrollBy({ left: +b.dataset.turn! * strip.clientWidth * 0.8, behavior: 'smooth' })));
    strip.addEventListener('scroll', ends, { passive: true });
    ends();
  }

  private leaveTitle(then: () => void): void {
    this.sound();
    this.clearLayer();
    this.input.clear();
    then();
  }

  /**
   * How to play whatever she is at, for the hands that are playing it. The first time it is a card before a game begins,
   * and after that it opens whenever it is asked for.
   */
  how(id: string, opts: { first?: boolean; about?: string; close(): void; never?(): void }): void {
    const guide = GUIDES[id] ?? GUIDES.free;
    const { first } = opts;
    const draw = (hands: Device) => {
      const box = this.layer('how-layer', /* html */ `
        <div class="how-card how" role="dialog" aria-label="How to play">
          <h2><small>${first ? 'First time here' : 'How to play'}</small>${guide.title}</h2>
          <div class="how-body">
            ${opts.about ? `<p class="how-about">${escape(opts.about)}</p>` : ''}
            ${guideHtml(guide, hands)}
          </div>
          <div class="how-foot">${first ? '' : switchHtml(hands)}
          <div class="row"><button class="main" data-a="close">${first ? 'Play' : opts.about ? 'Got it' : 'Back to it'}</button>${first ? '<button class="small" data-a="never">Don’t show these</button>' : ''}</div></div>
          <p class="how-again">${first ? `${this.device === 'touch' ? 'Tap <b>?</b> at the top' : this.device === 'gamepad' ? 'Open the menu' : `Press ${key('H')}`} to see this again.` : ''}</p>
        </div>`);
      box.querySelectorAll<HTMLButtonElement>('[data-hands]').forEach((b) => b.addEventListener('click', () => draw(b.dataset.hands as Device)));
      const close = box.querySelector<HTMLButtonElement>('[data-a=close]')!;
      const early = settling();
      const mistaken = settling(Infinity);
      close.addEventListener('click', (e) => {
        if (first && early(e)) return;
        this.sound();
        opts.close();
      });
      box.querySelector<HTMLElement>('[data-a=never]')?.addEventListener('click', (e) => {
        if (mistaken(e)) return;
        opts.never?.();
        opts.close();
      });
      close.focus({ preventScroll: true });
    };
    draw(this.device);
  }

  menu(m: MenuActions): void {
    const s = m.settings;
    const slider = (name: 'music' | 'effects' | 'sensitivity', label: string, min: number, max: number) =>
      `<label for="s-${name}">${label}</label><input id="s-${name}" type="range" min="${min}" max="${max}" step="0.05" value="${s[name]}">`;
    const d = this.device;
    const box = this.layer('menu-layer', /* html */ `
      <div class="menu" role="dialog" aria-label="Paused">
        <h2>Paused</h2>
        ${m.week && !m.game ? `<p class="now"><b>${escape(m.week.day)}</b> ${escape(m.week.task)}${m.week.go ? ' <button class="small" data-a="there">Skip the walk</button>' : ''}</p>${m.week.sofar ? `<p class="was">${escape(m.week.sofar)}</p>` : ''}${m.week.homes}` : ''}
        <div class="row"><button class="main" data-a="resume">Back to ${m.game?.label ?? 'the island'}</button><button data-a="how">How to play</button>${m.pass ? `<button data-a="pass">${m.pass.label}</button>` : ''}${m.game ? `${m.game.again ? '<button data-a="again">Start it over</button>' : ''}<button data-a="leave">Leave it</button>` : m.chart ? '<button data-a="chart">Unroll the chart</button>' : ''}${document.fullscreenEnabled ? `<button data-a="fill">${document.fullscreenElement ? 'Leave full screen' : 'Fill the screen'}</button>` : ''}<button data-a="photo">Take a photograph</button><button data-a="album">Open the album</button>${m.dress ? '<button data-a="dress">Change her colours</button>' : ''}${m.game ? '' : '<button data-a="unstick">I\'m stuck, back to the path</button>'}</div>
        ${m.outings.length ? `<div class="row doors"><span>Or go off to</span>${m.outings.map((d) => `<button class="small" data-a="${d.id}">${d.label}</button>`).join('')}</div>` : ''}
        <section class="sofar" aria-label="The island so far"><p><b>${m.share}%</b> of the island</p><ul>${m.sofar.map((l) => `<li${l.have >= l.of ? ' class="full"' : ''} title="${l.hint}"><span>${l.what}</span><b>${l.have}/${l.of}</b><i style="--k:${Math.min(1, l.have / l.of)}"></i></li>`).join('')}</ul>${m.asked.length ? `<p class="asked"><b>Promised</b> ${m.asked.map(escape).join('. ')}</p>` : ''}</section>
        <div class="cols">
          <section class="grid">
            ${slider('music', 'Music', 0, 1)}${slider('effects', 'Sea, wind and dog', 0, 1)}${slider('sensitivity', 'Look speed', 0.3, 2.5)}
            <label for="s-invert">Invert look</label><input id="s-invert" type="checkbox" ${s.invertY ? 'checked' : ''}>
            <label for="s-big">Bigger words</label><input id="s-big" type="checkbox" ${s.big ? 'checked' : ''}>
            <label for="s-calm">Steadier picture</label><input id="s-calm" type="checkbox" ${s.calm ? 'checked' : ''} aria-describedby="s-calm" title="Less shaking, rocking and flashing">
            <label for="s-quality">Picture</label>
            <select id="s-quality">${(['auto', 'low', 'medium', 'high'] as const).map((q) => `<option value="${q}" ${q === s.quality ? 'selected' : ''}>${{ auto: 'Automatic', low: 'Light', medium: 'Balanced', high: 'Full' }[q]}</option>`).join('')}</select>
          </section>
          <section class="keys how" aria-label="Controls">${guideHtml(GUIDES[m.guide], d)}</section>
        </div>
        <div class="share"><span>Chart <b>${escape(m.seed)}</b></span><button class="small" data-a="copy">Copy a link to this island</button><button class="small" data-a="yours">${m.week ? 'Your week' : 'Your phone, and reports'}</button><button class="small" data-a="restart">Start again</button></div>
      </div>`);
    const read = () => {
      const v = (id: string) => box.querySelector<HTMLInputElement>(`#s-${id}`)!;
      m.change({
        music: +v('music').value, effects: +v('effects').value, sensitivity: +v('sensitivity').value,
        invertY: v('invert').checked, big: v('big').checked, calm: v('calm').checked, quality: v('quality').value as Settings['quality'],
      });
    };
    box.addEventListener('input', read);
    const on = (a: string, f: (b: HTMLButtonElement) => void) => {
      const b = box.querySelector<HTMLButtonElement>(`[data-a=${a}]`)!;
      b.addEventListener('click', () => {
        this.sound();
        f(b);
      });
    };
    on('resume', () => m.resume());
    on('how', () => m.how());
    on('yours', () => m.yours());
    if (m.pass) on('pass', m.pass.go);
    if (document.fullscreenEnabled) on('fill', () => {
      (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
      m.resume();
    });
    if (m.week?.go && !m.game) on('there', m.week.go);
    if (m.game) {
      if (m.game.again) on('again', m.game.again);
      on('leave', () => m.game!.leave());
    } else {
      if (m.chart) on('chart', m.chart);
      on('unstick', () => m.unstick());
    }
    on('photo', () => m.photo());
    on('album', () => m.album());
    if (m.dress) on('dress', m.dress);
    m.outings.forEach((d) => on(d.id, () => d.go()));
    on('copy', (b) => this.copy(m.link, b));
    on('restart', (b) => {
      if (b.dataset.sure) m.restart();
      else {
        b.dataset.sure = '1';
        b.textContent = 'Lose this voyage and start again?';
      }
    });
    box.querySelector<HTMLButtonElement>('[data-a=resume]')!.focus({ preventScroll: true });
  }

  /** The island's chart, filling the screen. */
  chart(picture: HTMLCanvasElement, info: { save(): Promise<string>; close(): void }): void {
    const box = this.layer('chart-layer', /* html */ `
      <div class="map" role="dialog" aria-label="Chart of Inishfan">
        <div class="sheet"></div>
        <div class="row"><button class="main" data-a="close">Roll it up</button><button data-a="save">Keep a copy</button></div>
      </div>`);
    picture.setAttribute('role', 'img');
    picture.setAttribute('aria-label', 'An ink chart of the island, with the lights you have lit and where you are');
    box.querySelector('.sheet')!.append(picture);
    box.querySelector('[data-a=close]')!.addEventListener('click', () => {
      this.sound();
      info.close();
    });
    const save = box.querySelector<HTMLButtonElement>('[data-a=save]')!;
    save.addEventListener('click', async () => {
      this.sound();
      save.textContent = await info.save();
    });
    this.sound();
    box.querySelector<HTMLButtonElement>('[data-a=close]')!.focus({ preventScroll: true });
  }

  /** Says once, in passing, that the chart has changed. */
  chartToast(): void {
    this.toast(this.device === 'touch' ? 'Marked on your chart' : `Marked on your chart: ${{ keyboard: 'Tab', gamepad: 'Up' }[this.device]}`);
  }

  ending(info: EndingInfo): () => boolean {
    let done = false;
    const minutes = Math.max(1, Math.round(info.seconds / 60));
    const box = this.layer('ending-layer', /* html */ `
      <div class="ending">
        <h1><span>Skerrylight</span></h1>
        <p class="lines">${info.lines.map(escape).join('<br>')}</p>
        <p class="note">${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ashore, ${info.found} of 10 finds, chart ${escape(info.seed)}</p>
        <div class="row"><button class="main" data-a="stay">Stay a while</button><button data-a="share">Share this island</button><button data-a="chart">Keep your chart</button></div>
        <p class="note">Every hill, wave, note and hair on the dog was made by code, written by Claude Opus 5.6.</p>
      </div>`);
    const share = box.querySelector<HTMLButtonElement>('[data-a=share]')!;
    share.addEventListener('click', () => {
      this.sound();
      this.share(info.link, share);
    });
    const chart = box.querySelector<HTMLButtonElement>('[data-a=chart]')!;
    chart.addEventListener('click', async () => {
      this.sound();
      chart.textContent = await info.saveChart();
    });
    box.querySelector('[data-a=stay]')!.addEventListener('click', () => {
      this.sound();
      this.clearLayer();
      done = true;
    });
    return () => done;
  }

  photo(info: PhotoInfo): void {
    const box = this.layer('photo-layer', /* html */ `
      <div class="finder" data-a="finder"><i></i><i></i><i></i><i></i><p data-a="focus"></p></div>
      <div class="flash" data-a="flash"></div>
      <div class="photo" role="dialog" aria-label="Photograph">
        <div class="dials" id="p-dials">
          <label for="p-day">Hour<input id="p-day" type="range" min="0" max="1" step="0.002" value="${info.day % 1}"></label>
          <label for="p-storm">Storm<input id="p-storm" type="range" min="0" max="1" step="0.02" value="${info.storm}"></label>
          <label for="p-blur">Soft focus<input id="p-blur" type="range" min="0" max="1" step="0.02" value="0"></label>
          <label for="p-sky">Sky<select id="p-sky">${options(SKIES)}</select></label>
          <label for="p-film">Film<select id="p-film">${options(FILMS)}</select></label>
        </div>
        <button class="main" data-a="take">Take it</button><button data-a="face" aria-pressed="false">Turn it on her</button><button data-a="save">${this.device === 'touch' ? 'Send a postcard' : 'Save a postcard'}</button>${info.film ? '<button data-a="film">Film it</button>' : ''}<button data-a="album">Album</button><button class="more" data-a="more" aria-expanded="false" aria-controls="p-dials">Light and film</button><button data-a="close">Done</button>
        <p class="note" data-a="note">${this.device === 'touch' ? 'Left thumb flies, right thumb looks.' : `${key('W')}${key('A')}${key('S')}${key('D')} fly. ${this.device === 'gamepad' ? '' : 'Scroll to zoom. '}${KEY.use[this.device]} takes it.`}</p>
      </div>`);
    this.focusMark = '';
    const field = (id: string) => box.querySelector<HTMLInputElement>(`#p-${id}`)!;
    const v = (id: string) => +field(id).value;
    box.addEventListener('input', () => {
      const now = info.set({ day: v('day'), storm: v('storm'), blur: v('blur'), sky: field('sky').value as Sky, film: field('film').value as Film });
      field('day').value = String(now.day);
      field('storm').value = String(now.storm);
    });
    const face = box.querySelector<HTMLElement>('[data-a=face]')!;
    face.addEventListener('click', () => {
      const on = face.getAttribute('aria-pressed') !== 'true';
      face.setAttribute('aria-pressed', String(on));
      face.textContent = on ? 'Turn it round' : 'Turn it on her';
      face.blur();
      info.face(on);
      // A portrait starts out looking like one.
      if (on && !v('blur')) {
        field('blur').value = '0.4';
        field('blur').dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    const more = box.querySelector<HTMLElement>('[data-a=more]')!;
    more.addEventListener('click', () => more.setAttribute('aria-expanded', String(box.querySelector('.photo')!.classList.toggle('open'))));
    // Let go of the slider, so that the keys fly the camera again.
    box.addEventListener('change', () => (document.activeElement as HTMLElement | null)?.blur());
    const note = box.querySelector<HTMLElement>('[data-a=note]')!;
    box.querySelector('[data-a=save]')!.addEventListener('click', async () => {
      note.textContent = 'Developing';
      note.textContent = await info.save();
    });
    box.querySelector('[data-a=take]')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      info.take();
    });
    const film = box.querySelector<HTMLButtonElement>('[data-a=film]');
    let kept: Blob | null = null;
    film?.addEventListener('click', async () => {
      film.blur();
      if (kept) {
        const mine = kept;
        kept = null;
        note.textContent = await info.film!.keep(mine);
        film.textContent = 'Film it';
        return;
      }
      if (!info.film!.roll()) return;
      film.disabled = true;
      box.classList.add('filming');
      for (let left = FILM; left > 0 && film.isConnected; left--) {
        film.textContent = `Filming ${left}`;
        await new Promise((done) => setTimeout(done, 1000));
      }
      kept = await info.film!.cut();
      box.classList.remove('filming');
      film.disabled = false;
      film.textContent = !kept ? 'Film it' : this.device === 'touch' ? 'Send the film' : 'Save the film';
      note.textContent = kept ? `${FILM} seconds of it, with the sound.` : 'That one did not come out. Try again.';
    });
    box.querySelector('[data-a=album]')!.addEventListener('click', () => info.album());
    box.querySelector('[data-a=close]')!.addEventListener('click', () => {
      this.sound();
      info.close();
    });
  }

  /** What the camera has in its sights. */
  focus(kind: SightKind | null, far: boolean, taken: boolean): void {
    const mark = kind ? `${kind}${far}${taken}` : '';
    if (mark === this.focusMark) return;
    this.focusMark = mark;
    const finder = this.el.layer.querySelector<HTMLElement>('[data-a=finder]');
    if (!finder) return;
    finder.classList.toggle('on', !!kind && !far);
    const words = finder.querySelector('p')!;
    if (!kind) words.textContent = '';
    else {
      const { irish, english } = PAGES[kind];
      words.innerHTML = `<b lang="ga">${irish}</b> ${far ? `${english}, closer` : taken ? `${english}, in the album` : english}`;
    }
  }

  /** The shutter. */
  snapped(text: string): void {
    const flash = this.el.layer.querySelector<HTMLElement>('[data-a=flash]');
    flash?.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
    this.focusMark = '';
    this.toast(text);
  }

  /** The book of animals. */
  album(album: Album, close: () => void): void {
    const pages = KINDS.map((kind, i) => {
      const { irish, english, where } = PAGES[kind];
      const shot = album.shots[kind];
      return shot
        ? `<figure style="--turn:${(((i * 37) % 9) - 4) * 0.45}deg"><img src="${escape(shot.picture)}" alt="${english}"><figcaption><b lang="ga">${irish}</b>${english}</figcaption></figure>`
        : `<figure class="empty"><span>${where}</span><figcaption><b lang="ga">${irish}</b>${english}</figcaption></figure>`;
    }).join('');
    const box = this.layer('album-layer', /* html */ `
      <div class="album" role="dialog" aria-label="Album">
        <h2>The animals of Inishfan</h2>
        <p class="note">${album.count === KINDS.length ? 'Every page is full.' : `${album.count} of ${KINDS.length}. Photograph the rest.`}</p>
        <div class="pages">${pages}</div>
        <div class="row"><button class="main" data-a="close">Close the album</button>${album.count ? '<button data-a="save">Keep a copy</button>' : ''}</div>
      </div>`);
    box.querySelector('[data-a=close]')!.addEventListener('click', () => {
      this.sound();
      close();
    });
    const save = box.querySelector<HTMLButtonElement>('[data-a=save]');
    save?.addEventListener('click', async () => {
      this.sound();
      save.textContent = await album.save();
    });
    this.sound();
    box.querySelector<HTMLButtonElement>('[data-a=close]')!.focus({ preventScroll: true });
  }

  /** County colours down one side, with her in the rest of the picture. `pick` puts them on at once. */
  wardrobe(now: string | null, share: number, pick: (id: string | null) => void, close: () => void): void {
    const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
    const swatch = (id: string, name: string, main: number, trim: number) =>
      `<button class="kit${id === (now ?? '') ? ' on' : ''}" data-id="${id}"><i style="background:linear-gradient(115deg, ${hex(main)} 58%, ${hex(trim)} 58%)"></i>${name}</button>`;
    const box = this.layer('dress-layer', /* html */ `
      <div class="dress" role="dialog" aria-label="Her colours">
        <h2>Her colours</h2>
        <div class="kits">${swatch('', 'Oilskin', 0xf2ab0c, 0x14666b)}${COUNTIES.map((c) => swatch(c.id, c.name, c.main, c.trim)).join('')}
          ${PRIZES.map((c) => (c.won(share) ? swatch(c.id, c.name, c.main, c.trim) : `<p class="kit locked"><i>?</i><span>${c.name}<small>${c.how}</small></span></p>`)).join('')}</div>
        <div class="row"><button class="main" data-a="close">That's the one</button></div>
      </div>`);
    for (const b of box.querySelectorAll<HTMLButtonElement>('button.kit')) {
      b.addEventListener('click', () => {
        this.sound();
        box.querySelector('.kit.on')?.classList.remove('on');
        b.classList.add('on');
        pick(b.dataset.id || null);
      });
    }
    box.querySelector('[data-a=close]')!.addEventListener('click', () => {
      this.sound();
      close();
    });
    this.sound();
    box.querySelector<HTMLButtonElement>('.kit.on')?.focus();
  }

  /** Shown in place of the game when it cannot run. */
  trouble(text: string): void {
    this.layer('title-layer', `<div class="title"><h1><span>Skerrylight</span></h1><p class="tag">${escape(text)}</p></div>`);
  }

  private async copy(text: string, button: HTMLButtonElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Link copied';
    } catch {
      button.textContent = text;
    }
  }

  /** The phone's own share sheet where there is one, otherwise the link on the clipboard. */
  private async share(link: string, button: HTMLButtonElement): Promise<void> {
    if (this.device !== 'touch' || !navigator.share) return this.copy(link, button);
    try {
      await navigator.share({ title: 'Skerrylight', text: 'I lit the five lights of Inishfan. This is my island.', url: link });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') await this.copy(link, button);
    }
  }

  /** Title, menus and the rest, worked with a gamepad. Called every frame, paused or not. */
  private pad: PadMenu;
  updatePad(dt: number): void {
    this.pad.update(dt);
  }

  closeLayer(): void {
    this.clearLayer();
  }

  /** Something that must be answered before play goes on, laid over it. */
  private asking = false;
  ask(name: string, html: string): HTMLElement {
    this.asking = true;
    return this.layer(name, html);
  }

  private layer(name: string, html: string): HTMLElement {
    const l = this.el.layer;
    l.className = `layer on ${name}`;
    l.innerHTML = html;
    return l;
  }

  private clearLayer(): void {
    this.asking = false;
    this.el.layer.className = 'layer';
    this.el.layer.innerHTML = '';
    (document.activeElement as HTMLElement | null)?.blur?.();
  }
}

const escape = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
