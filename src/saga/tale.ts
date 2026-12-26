import type { Tale } from '../core/types';

/** The old story in shadows, in the light of the fire, for as long as it is told. Drawn on 800 by 600, with what matters in the middle. */

const water = (y: number, n = 4) => Array.from({ length: n }, (_, i) => {
  const at = y + i * (18 + i * 7);
  return `<path class="t-wave" style="--i:${i}" d="M-60 ${at}q25 ${-7 - i * 2} 50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0V620H-60Z"/>`;
}).join('');
const moon = (x: number, y: number, r: number) => `<circle class="t-lit t-moon" cx="${x}" cy="${y}" r="${r}"/>`;
/** Somebody in a cloak, `h` high, standing on x, y. */
const person = (x: number, y: number, h: number, more = '', cls = 't-near') => `<g class="${cls}" transform="translate(${x} ${y}) scale(${h / 100})"><path d="M-7 -82Q-10 -99 1 -100Q12 -99 10 -86L13 -83L9 -80Q8 -76 5 -75L6 -72Q19 -69 20 -56L17 -40Q23 -20 27 -3L18 -6L13 0L8 -5L3 1L-3 -5L-9 1L-14 -5L-25 -2Q-20 -22 -15 -42L-18 -56Q-17 -69 -5 -73Z"/>${more}</g>`;
const spear = '<path d="M27 4L31 -138L36 -118L31.5 -112L30 4Z"/><path d="M14 -62L34 -58L33 -50L13 -50Z"/>';
/** The best cow in Ireland, about 200 long, standing on x, y. */
const cow = (x: number, y: number, s: number, flip = 1) => /* html */ `<g class="t-near" transform="translate(${x} ${y}) scale(${s * flip} ${s})">
  <path d="M-86 -92Q-60 -102 -20 -96Q22 -98 58 -104Q70 -112 78 -124Q76 -138 68 -148Q80 -144 86 -132Q96 -135 104 -132Q112 -143 124 -145Q115 -135 113 -124Q124 -112 134 -96Q136 -86 126 -84Q112 -84 102 -92Q94 -74 84 -62Q80 -50 78 -42L76 0H64L62 -36Q58 -44 52 -44Q20 -36 -14 -40Q-22 -30 -34 -32Q-42 -36 -46 -44L-54 -34L-52 0H-64L-70 -34Q-82 -50 -84 -72Q-90 -60 -92 -36Q-94 -26 -98 -22Q-101 -30 -98 -44Q-96 -76 -86 -92Z"/>
  <path d="M42 -44L40 0H51L54 -42ZM-78 -40L-84 0H-73L-66 -36Z"/></g>`;
const boat = (x: number, y: number, s: number, load: string) => `<g transform="translate(${x} ${y}) scale(${s})"><g class="t-bob">${load}<path class="t-near" d="M-150 -34Q-120 -18 0 -16Q110 -18 168 -56Q150 8 96 18H-96Q-138 12 -150 -34Z"/></g></g>`;
const rower = '<g class="t-row"><g class="t-near"><circle cx="-62" cy="-92" r="16"/><path d="M-84 -14Q-92 -66 -70 -78Q-50 -80 -44 -58L-30 -50L8 -44L6 -34L-36 -38L-42 -14Z"/><path d="M4 -46L-118 34L-134 46L-128 30L2 -36Z"/></g></g>';
/** The tower on its rock, with a light in the one window, and whoever is looking out of it. */
const tower = (x: number, y: number, s: number) => /* html */ `<g transform="translate(${x} ${y}) scale(${s})"><path class="t-near" d="M-170 0L-140 -44L-118 -40L-96 -96L-70 -104L-52 -150H-44V-352L-52 -356V-378H-36V-366H-22V-378H-8V-366H8V-378H22V-366H36V-378H52V-356L44 -352V-150H56L72 -112L100 -92L112 -46L146 -34L172 0Z"/>
  <path class="t-lit t-flick" d="M-17 -262V-296Q0 -320 17 -296V-262Z"/><g class="t-near"><circle cx="0" cy="-287" r="6"/><path d="M-10 -262Q-10 -280 0 -281Q10 -280 10 -262Z"/></g></g>`;
/** The eye, and the lid of it. */
const eye = (cls = '') => /* html */ `<g class="t-eye ${cls}"><path class="t-lit" d="M292 236Q400 142 508 236Q400 306 292 236Z"/><circle class="t-iris" cx="400" cy="226" r="42"/><circle class="t-near" cx="400" cy="226" r="17"/><path class="t-skin t-lid" d="M284 238Q400 126 516 238Q400 312 284 238Z"/></g>`;
const spikes = (n: number, from: number, to: number, rx: number, ry: number, long: number) => Array.from({ length: n }, (_, i) => {
  const a = from + ((to - from) * (i + 0.5)) / n;
  const out = long * (0.75 + ((i * 7) % 5) * 0.13);
  const at = (t: number, k: number) => `${(400 + Math.cos(t) * (rx + k)).toFixed(0)} ${(264 + Math.sin(t) * (ry + k)).toFixed(0)}`;
  const w = (to - from) / n;
  return `M${at(a - w, -26)}L${at(a + w * 0.7, out)}L${at(a + w, -26)}Z`;
}).join('');
const giant = `<path class="t-skin" d="${spikes(26, Math.PI * 0.93, Math.PI * 2.07, 206, 204, 44)}"/>` + '<path class="t-skin" d="M196 430C172 262 232 66 400 60C568 66 628 262 604 430Q700 462 792 620H8Q100 462 196 430Z"/><path class="t-crease" d="M268 196Q400 92 532 196M288 168Q400 82 512 168M336 388Q400 366 464 388M388 268Q372 330 352 338Q400 356 448 338Q428 330 412 268"/>';
const sparks = (x: number, y: number, n = 14) => Array.from({ length: n }, (_, i) => `<circle class="t-spark" style="--i:${i};--x:${((i * 53) % 97) * 3 - 145}px;--y:${-60 - ((i * 37) % 71) * 2}px" cx="${x}" cy="${y}" r="${2 + (i % 3)}"/>`).join('');
const rain = Array.from({ length: 34 }, (_, i) => `<path class="t-rain" style="--i:${i}" d="M${(i * 71) % 800} -40l-14 62"/>`).join('');

/** Seas a good deal higher than the boat. */
const gale = (y: number) => [0, 1, 2].map((i) => `<path class="t-wave t-high" style="--i:${i}" d="M-260 ${y + i * 46}${Array.from({ length: 6 }, () => `q60 ${-78 + i * 8} 120 -${30 - i * 6}q-6 36 80 ${30 - i * 6}`).join('')}V700H-260Z"/>`).join('');
const child = '<g class="t-near"><circle cx="58" cy="-62" r="12"/><path d="M42 -14Q40 -48 58 -51Q76 -48 76 -14Z"/><path d="M96 -14Q92 -34 102 -42L100 -52L108 -48L118 -46L116 -40L110 -37Q116 -26 114 -14Z"/></g>';

const PICTURES: Record<Tale, string> = {
  tory: `${moon(236, 176, 44)}<path class="t-far" d="M70 372L140 350L250 346L330 340L404 330L424 286L440 322L470 268L486 236L500 288L524 254L540 200L556 178L574 246L588 318L650 354L730 372Z"/><path class="t-lit t-flick" d="M352 332h7v7h-7zM296 338h6v6h-6z"/>${water(372)}`,
  eye: `${giant}${eye('t-opens')}<path class="t-beam" d="M330 262L470 262L690 620H110Z"/>`,
  foretold: `<g class="t-grows">${person(470, 566, 480, spear, 't-far')}</g>${person(318, 566, 92, spear)}<path class="t-near" d="M-20 562Q200 548 400 560T820 556V620H-20Z"/>`,
  tower: `${moon(570, 160, 52)}${tower(390, 492, 1.12)}<path class="t-bird" d="M200 210q14-14 26 0q12-14 26 0"/><path class="t-bird" style="--i:3" d="M610 280q10-10 19 0q9-10 19 0"/>${water(484)}`,
  robbed: `${moon(400, 236, 104)}${boat(400, 440, 1.25, `${rower}${cow(66, -18, 0.62)}`)}${water(448)}`,
  over: `${tower(588, 470, 0.82)}<path class="t-path" d="M578 470L596 470L520 610H300Z"/><g class="t-nears">${boat(236, 470, 0.62, rower)}</g>${water(470)}`,
  forge: /* html */ `<path class="t-near" d="M520 600V300L474 262V90H800V600Z"/><path class="t-lit t-flick" d="M552 470Q560 400 588 372Q596 402 612 384Q626 340 652 322Q650 372 676 394Q700 420 700 470Z"/>
    <path class="t-near" d="M300 470H440Q462 470 484 456V482Q450 498 420 500V536H448V562H316V536H342V500Q306 500 300 470Z"/>${person(238, 562, 270)}<g class="t-hammer"><path class="t-near" d="M250 366L352 318L360 332L262 402Z"/><path class="t-near" d="M338 278L372 262L396 316L362 332Z"/></g><path class="t-lit" d="M352 456H520V468H352Z"/>${sparks(392, 456)}<path class="t-near" d="M-20 560H820V620H-20Z"/>`,
  stranger: /* html */ `${rain}<path class="t-lit" d="M258 562V150Q400 86 542 150V562Z" opacity=".55"/><g class="t-comes">${person(404, 566, 424, '<path class="t-cloth" d="M-8.5 -95L10.5 -91L10.5 -86L-8 -90Z"/><path d="M-27 3L-24 -92L-19 -94L-22 3Z"/><path d="M-16 -66L-27 -62L-25 -54L-12 -56Z"/>')}</g><path class="t-near" d="M-20 -20H262V600H-20ZM538 -20H820V600H538ZM240 -20H560V120Q400 70 240 150Z"/><path class="t-near" d="M-20 560H820V620H-20Z"/><path class="t-glint" d="M150 552L196 270M178 552L212 250M206 552L228 284"/>`,
  iron: `${giant}${eye('t-shuts')}<path class="t-iron" d="M-120 372L384 226L392 240L-112 398Z"/>${sparks(400, 232, 20)}`,
  afraid: `${moon(400, 250, 120)}<path class="t-near" d="M-20 470Q160 420 300 446L330 520L470 520L500 446Q640 420 820 470V620H-20Z"/><g transform="translate(428 0) scale(-1 1)">${person(214, 456, 260)}</g>${person(588, 452, 96, spear)}`,
  dan: `${rain}<path class="t-far" d="M-20 -20H820V150Q640 210 520 150T260 170T-20 130Z"/><g class="t-tossed">${boat(400, 372, 1.15, `${rower}${child}`)}</g>${gale(400)}`,
  boards: `${moon(400, 356, 70)}<path class="t-far" d="M-20 356H820V620H-20Z"/>${water(372, 2)}<path class="t-near" d="M-20 470Q200 430 420 462T820 440V620H-20Z"/><path class="t-near" d="M452 470L470 384L482 386L468 474ZM486 474L580 396L590 404L506 482ZM560 474L604 330L616 334L580 476Z"/>${person(262, 458, 170)}`,
  turned: `<path class="t-far" d="M-20 -20H820V130Q600 190 400 140T-20 160Z"/><path class="t-near" d="M640 420V330H648V300H664V330H672V420Z"/><circle class="t-lit t-flick t-harbour" cx="656" cy="312" r="9"/><path class="t-path t-flick" d="M650 424H662L560 620H400Z"/><path class="t-near" d="M600 424Q680 396 820 400V430H600Z"/><g class="t-nears">${boat(250, 414, 0.62, `<g transform="translate(-20 0)">${rower}</g>`)}</g>${water(420)}`,
  home: `${moon(560, 300, 92)}<path class="t-far" d="M-20 420Q200 300 420 372T820 330V620H-20Z"/><path class="t-near" d="M-20 520Q240 430 480 486T820 470V620H-20Z"/><path class="t-near" d="M596 470V412L584 414L640 366L700 414L690 412V470Z"/><path class="t-lit t-flick" d="M632 430h16v18h-16z"/><g class="t-walks">${cow(300, 484, 0.95)}</g>`,
};

/** Puts one up, or changes to it, or takes it down. */
export class TaleGlass {
  private readonly glass = document.createElement('div');
  private on: Tale | null = null;

  constructor(private readonly root: HTMLElement, private readonly changed: (what: Tale | null) => void) {
    this.glass.className = 'tale';
    this.glass.setAttribute('aria-hidden', 'true');
  }

  show(what: Tale | null): void {
    if (what === this.on) return;
    this.changed(what);
    this.on = what;
    if (!this.glass.isConnected) this.root.prepend(this.glass);
    this.glass.getBoundingClientRect();
    this.glass.classList.toggle('on', !!what);
    // The one before fades as this one comes, as pictures in smoke do.
    for (const old of this.glass.children) {
      old.classList.remove('up');
      setTimeout(() => old.remove(), 1300);
    }
    if (!what) return;
    const svg = document.createElement('div');
    svg.className = `t-pic t-${what}`;
    svg.innerHTML = `<svg viewBox="0 0 800 600">${PICTURES[what]}</svg>`;
    this.glass.append(svg);
    svg.getBoundingClientRect();
    svg.classList.add('up');
  }
}
