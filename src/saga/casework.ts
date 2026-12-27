/*
 * What the case is worked with: her notebook, a slip for each new page of it, the sergeant's patience, and Ingrid's recorder. Plain DOM over the picture.
 * Everything here can be done with a key, a tap or a gamepad, and nothing in it needs sound.
 */
import type { EventBus } from '../core/events';
import type { Input } from '../core/input';
import type { Clue } from './types';

const el = (cls: string, html = '') => {
  const e = document.createElement('div');
  e.className = cls;
  e.innerHTML = html;
  return e;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** A page torn out for a moment, so she sees what she has just learnt. */
export function slip(root: HTMLElement, clue: Clue): void {
  root.querySelector('.slip')?.remove();
  const box = el('slip', `<small>In your notebook</small><b>${esc(clue.name)}</b><p>${esc(clue.note)}</p>`);
  box.setAttribute('role', 'status');
  root.append(box);
  setTimeout(() => box.classList.add('off'), 6200);
  setTimeout(() => box.remove(), 7000);
}

/** The same pages in the pause menu, to be read over. */
export const casebook = (pages: readonly Clue[]): string =>
  `<details class="casebook"><summary>Your notebook: who killed Manus Friel?</summary>${pages.length ? `<ul>${pages.map((c) => `<li><b>${esc(c.name)}</b>${esc(c.note)}</li>`).join('')}</ul>` : '<p>Nothing in it yet.</p>'}</details>`;

/** Her notebook open at everything she has. The page she puts in front of him comes back. */
export function notebook(root: HTMLElement, input: Input, title: string, pages: readonly Clue[], picked: () => void): () => Clue | null {
  const box = el('notebook', `<h3>${esc(title)}</h3><div class="leaves">${pages.map((c, i) => `<button data-i="${i}"><b>${esc(c.name)}</b><span>${esc(c.note)}</span></button>`).join('')}</div>`);
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', title);
  let chosen: Clue | null = null;
  const buttons = Array.from(box.querySelectorAll('button'));
  const choose = (i: number) => {
    if (chosen || !pages[i]) return;
    chosen = pages[i];
    removeEventListener('keydown', key, true);
    box.remove();
    input.clear();
    picked();
  };
  const move = (dx: number, dy: number) => {
    const now = Math.max(0, buttons.indexOf(document.activeElement as HTMLButtonElement));
    // As many across as the first row holds.
    const across = Math.max(1, buttons.filter((b) => Math.abs(b.offsetTop - buttons[0].offsetTop) < 4).length);
    buttons[Math.min(buttons.length - 1, Math.max(0, now + dx + dy * across))].focus();
  };
  const key = (e: KeyboardEvent) => {
    if (root.querySelector('.menu')) return;
    const n = Number(e.key);
    if (n >= 1 && n <= buttons.length) choose(n - 1);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') move(1, 0);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') move(-1, 0);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') move(0, 1);
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') move(0, -1);
    else if (e.code === 'KeyE') choose(Math.max(0, buttons.indexOf(document.activeElement as HTMLButtonElement)));
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  buttons.forEach((b, i) => b.addEventListener('click', () => choose(i)));
  addEventListener('keydown', key, true);
  root.append(box);
  input.releaseMouse();
  input.clear();
  buttons[0]?.focus({ preventScroll: true });
  let held = false;
  return () => {
    if (input.device === 'gamepad' && !chosen) {
      const { x, y } = input.move;
      const on = Math.abs(x) > 0.5 || Math.abs(y) > 0.5;
      if (on && !held) Math.abs(x) > Math.abs(y) ? move(Math.sign(x), 0) : move(0, -Math.sign(y));
      held = on;
      if (input.take('jump') || input.take('use') || input.take('confirm')) choose(Math.max(0, buttons.indexOf(document.activeElement as HTMLButtonElement)));
    }
    return chosen;
  };
}

/** The case is closed: the front page of the paper, three lines about how it went, a mark for each that went well, and one way on. */
export function closed(root: HTMLElement, input: Input, rows: { what: string; how: string; good: boolean }[], on: string, paper: HTMLCanvasElement, keep: () => Promise<string>): () => boolean {
  const stars = rows.filter((r) => r.good).length;
  const box = el('closed', `<div class="told"><small>An Garda S\u00edoch\u00e1na</small><h2>Case closed</h2>
    <ul>${rows.map((r) => `<li class="${r.good ? 'good' : ''}"><b>${esc(r.what)}</b><span>${esc(r.how)}</span></li>`).join('')}</ul>
    <p>${['Condy Boyce, dealer, for the murder of Manus Friel. You got there.', 'Condy Boyce, dealer, for the murder of Manus Friel. A near thing.', 'Condy Boyce, dealer, for the murder of Manus Friel. A good piece of work.', 'Condy Boyce, dealer, for the murder of Manus Friel. If you ever want a job, the sergeant knows of one.'][stars]}</p>
    <div class="ways"><button class="main">${esc(on)}</button><button class="keep">Keep the front page</button></div></div>`);
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Case closed');
  paper.setAttribute('role', 'img');
  paper.setAttribute('aria-label', 'The front page of the paper');
  box.prepend(paper);
  const kept = box.querySelector<HTMLButtonElement>('.keep')!;
  kept.addEventListener('click', () => void keep().then((said) => (kept.textContent = said)));
  root.append(box);
  input.releaseMouse();
  input.clear();
  let gone = false;
  const button = box.querySelector<HTMLButtonElement>('.main')!;
  button.addEventListener('click', () => (gone = true));
  button.focus({ preventScroll: true });
  return () => {
    if (input.device === 'gamepad' && (input.take('jump') || input.take('use') || input.take('confirm'))) gone = true;
    return gone;
  };
}

/** How far he believes her: five small lamps that go out. */
export function belief(root: HTMLElement, of: number): { set(left: number): void; end(): void } {
  const box = el('belief', `<span>How far he believes you</span><i></i>`);
  box.setAttribute('role', 'meter');
  box.setAttribute('aria-valuemax', String(of));
  root.append(box);
  const set = (left: number) => {
    const k = Math.max(0, left);
    box.setAttribute('aria-valuenow', String(k));
    box.style.setProperty('--k', String(k / of));
    box.classList.toggle('weak', k / of < 0.4);
  };
  set(of);
  return { set, end: () => box.remove() };
}

/** Where on the night's tape the bird stops and the engine comes in. */
const WRONG = [0.615, 0.735] as const;
/** Nine in the evening to five in the morning, so that the engine comes in at ten past two. */
const FROM = 21;
const LONG = 8;

/** How loud it is at `at`: the bird goes on and on, two rasps at a time, until something puts it off. */
export function loud(at: number): number {
  const t = at * LONG * 3600;
  const sea = 0.1 + 0.035 * Math.sin(t / 47) + 0.025 * Math.sin(t / 13.7);
  const engine = Math.exp(-(((at - 0.672) / 0.026) ** 2)) * (0.62 + 0.13 * Math.sin(t / 3.1));
  const quiet = at > 0.628 && at < 0.8;
  const beat = (t / 52) % 1;
  const bird = quiet ? 0 : beat < 0.2 || (beat > 0.34 && beat < 0.54) ? 0.5 + 0.12 * Math.sin(t) : 0;
  return Math.min(1, sea + bird + engine);
}

/** Her thumb on the reel. Gives 'wrong' each time she stops it in the wrong place, 'quiet' where there is only the sea, and 'right' once. */
export function recorder(root: HTMLElement, input: Input, events: EventBus, how: string): () => 'wrong' | 'quiet' | 'right' | null {
  const box = el('recorder', `
    <p>${esc(how)}</p>
    <div class="deck"><i class="reel"></i><canvas width="720" height="130" aria-hidden="true"></canvas><i class="reel"></i></div>
    <div class="when"><b></b><span></span></div>
    <input type="range" min="0" max="1000" value="40" aria-label="Wind the tape through the night">
    <button class="main">Stop it here</button>`);
  root.append(box);
  const range = box.querySelector('input')!;
  const stop = box.querySelector('button')!;
  const canvas = box.querySelector('canvas')!;
  const g = canvas.getContext('2d')!;
  const [time, heard] = [box.querySelector('b')!, box.querySelector('.when span')!];
  let answer: 'wrong' | 'quiet' | 'right' | null = null;
  let over = false;
  const at = () => Number(range.value) / 1000;
  const draw = () => {
    const a = at();
    const { width: w, height: h } = canvas;
    g.clearRect(0, 0, w, h);
    const span = 0.09;
    for (let x = 0; x < w; x += 4) {
      const p = a + (x / w - 0.5) * span;
      if (p < 0 || p > 1) continue;
      const l = loud(p);
      const near = 1 - Math.abs(x / w - 0.5) * 1.5;
      g.fillStyle = `rgb(255 ${Math.round(214 - 60 * l)} ${Math.round(140 - 90 * l)} / ${0.25 + 0.75 * near})`;
      g.fillRect(x, h / 2 - (l * h) / 2.1, 2.6, (l * h) / 1.05);
    }
    g.fillStyle = '#fff6df';
    g.fillRect(w / 2 - 1, 0, 2, h);
    const minutes = Math.round((FROM + a * LONG) * 60) % 1440;
    time.textContent = `${Math.floor(minutes / 60) % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${minutes >= 720 ? 'at night' : 'in the morning'}`;
    // For anybody who can't hear it: what is on the tape here, in words.
    heard.textContent = a > 0.628 && a < 0.646 ? 'the bird has stopped' : a >= 0.646 && a < 0.705 ? 'an engine' : a >= 0.705 && a < 0.8 ? 'only the sea' : 'a corncrake, over the sea';
    box.style.setProperty('--turn', `${a * 5400}deg`);
    events.emit('tape:play', { at: a });
  };
  const settle = () => {
    if (over) return;
    const a = at();
    if (a > WRONG[0] && a < WRONG[1]) {
      over = true;
      answer = 'right';
      removeEventListener('keydown', key, true);
      events.emit('tape:stop', {});
      setTimeout(() => box.remove(), 500);
    } else answer = a > 0.628 && a < 0.8 ? 'quiet' : 'wrong';
  };
  const wind = (by: number) => {
    range.value = String(Number(range.value) + by);
    draw();
  };
  const key = (e: KeyboardEvent) => {
    if (root.querySelector('.menu')) return;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') wind(e.shiftKey ? 30 : 7);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') wind(e.shiftKey ? -30 : -7);
    else if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
      if (!e.repeat) settle();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  addEventListener('keydown', key, true);
  range.addEventListener('input', draw);
  stop.addEventListener('click', settle);
  input.releaseMouse();
  input.clear();
  draw();
  return () => {
    if (input.device === 'gamepad' && !over) {
      if (Math.abs(input.move.x) > 0.2) wind(input.move.x * 5);
      if (input.take('jump') || input.take('use') || input.take('confirm')) settle();
    }
    const said = answer;
    answer = null;
    return said;
  };
}
