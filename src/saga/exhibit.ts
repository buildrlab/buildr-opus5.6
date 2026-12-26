import type { Exhibit } from '../core/types';

/** Things held up to be looked at while somebody talks about them, so that nobody has to describe them. */

const hands = /* html */ `
  <div class="x-post"><i class="x-stamp"><b>éire</b></i><p>The Editor,<br>The Rosses Lantern,<br>Co. Donegal.</p><small>Manus Friel’s hand</small></div>
  <div class="x-docket"><p>...my share in the</p><p>far field, sold.</p><b>X</b><small>What was in his fist</small></div>`;

/** High water at two and at two, growing towards Wednesday night and falling after it. Each is [x, height]. */
const TIDES: [number, number][] = [[21, 44], [61, 47], [101, 52], [141, 56], [181, 60], [221, 66], [261, 92], [301, 66]];
const curve = TIDES.map(([x, h], i) => {
  const low = (a: number) => `${a} ${116 + (i % 2) * 2}`;
  return `${i ? '' : `M${low(x - 20)} `}C${x - 11} 116 ${x - 10} ${128 - h} ${x} ${128 - h}S${x + 11} 116 ${low(x + 20)}`;
}).join('');
const tides = /* html */ `
  <svg viewBox="0 0 340 158" role="img" aria-label="Ingrid’s tide chart. The highest tide of the month was on Wednesday night, at two in the morning.">
    <g class="x-grid">${[34, 64, 94].map((y) => `<path d="M10 ${y}H330"/>`).join('')}</g>
    ${['Mon', 'Tue', 'Wed', 'Thu'].map((d, i) => `<text x="${54 + i * 80}" y="149">${d}</text>${i ? `<path class="x-day" d="M${14 + i * 80} 24V134"/>` : ''}`).join('')}
    <path class="x-tide" d="${curve}"/>
    <ellipse class="x-ring" cx="261" cy="37" rx="19" ry="15"/><text class="x-red" x="286" y="28" text-anchor="start">2 a.m.</text>
  </svg>`;

const STATEMENTS: [string, string][] = [['Packie', '“What have you down?”'], ['Delia', 'a scone'], ['Tadhg (9)', 'very fast'], ['Sorcha', 'hammer, then stone'], ['Gráinne', 'a penalty, 1974'], ['Ingrid', 'a corncrake'], ['Colm', 'a letter'], ['Nóra', 'won’t sit down']];
const statements = /* html */ `<h4>Killed by</h4><ol>${STATEMENTS.map(([who, what], i) => `<li style="--i:${i}"><s>${who}</s> <span>${what}</span></li>`).join('')}</ol>`;

/** The photograph the county sends round. Every house the same, and one of them his. */
const HOUSES = [11, 12, 13, 14, 15, 16, 17];
const row = /* html */ `
  <svg viewBox="0 0 340 150" role="img" aria-label="A photograph of a row of small houses, all the same. Number fourteen has a ring round it.">
    <rect class="x-sky" width="340" height="104"/><rect class="x-road" y="122" width="340" height="28"/><rect class="x-lawn" y="104" width="340" height="18"/>
    ${HOUSES.map((n, i) => `<g transform="translate(${i * 49 - 1} 0)"><path class="x-roof" d="M0 58L24.5 36L49 58Z"/><path class="x-wall" d="M2 58H47V106H2Z"/><path class="x-pane" d="M7 68H19V80H7ZM30 68H42V80H30ZM7 88H19V99H7Z"/><path class="x-leaf" d="M29 86H42V106H29Z"/><path class="x-gate" d="M29 111V121M34 111V121M39 111V121M27 114H42"/><text x="24.5" y="54">${n}</text></g>`).join('')}
    <ellipse class="x-ring" cx="171" cy="78" rx="32" ry="50"/>
  </svg>`;

/** Four fingers of each, on wool. The blue will be seen again. */
const wool = Array.from({ length: 48 }, (_, i) => `<circle cx="${(i % 8) * 21 + ((i >> 3) % 2) * 10}" cy="${(i >> 3) * 21 + ((i * 5) % 7)}" r="${14 + ((i * 7) % 5)}"/>`).join('');
const mark = '<path d="M50 40l3 32M66 32l2 38M83 33l0 37M99 42l-3 30"/>';
const raddle = ['Packie', 'Boyce']
  .map((who, i) => /* html */ `<figure><svg viewBox="0 0 150 116" role="img" aria-label="${i ? 'Boyce’s mark, in blue' : 'Packie’s mark, in red'}"><g class="x-wool">${wool}</g><g class="${i ? 'x-blue' : 'x-rust'}">${mark}</g></svg><figcaption>${who}</figcaption></figure>`)
  .join('');

/** Drawn on a flour bag, by somebody who never needed to look at it. */
const plan = /* html */ `
  <svg viewBox="0 0 340 158" role="img" aria-label="Sorcha’s drawing of her boat: a frame of laths, then canvas over it, then tar.">
    <path class="x-pencil" d="M22 48C90 66 230 68 318 34C300 76 268 98 214 102H92C52 98 32 78 22 48Z"/>
    ${[56, 82, 108, 134, 160, 186].map((x) => `<path class="x-lath" d="M${x} ${54 + Math.sin(((x - 22) / 296) * Math.PI) * 6}Q${x - 5} 84 ${x + 5} 101"/>`).join('')}
    <path class="x-lath" d="M30 66C98 84 236 84 306 58M42 82C104 96 232 96 288 78"/>
    <path class="x-tar" d="M198 62.5C244 60 284 50 318 34C300 76 268 98 214 102H204Q196 82 198 62.5Z"/>
    <path class="x-pencil" d="M96 122V106M182 122V106M262 122V90"/>
    <text x="96" y="140">laths</text><text x="182" y="140">canvas</text><text x="262" y="140">tar</text>
    <text x="86" y="30">16 foot, about</text>
  </svg>`;

const order = /* html */ `<p>1 boat.</p><p>The same as that one.</p><p>Not smaller.</p><small>On the back of a cigarette box</small>`;

/** The county's own words, from the letter that came on Friday, and somebody's red pencil. */
const rule = /* html */ `<h4>To the Householder</h4><p>If the whole island stays, the boat, the nurse and the teacher stay with it. <mark>If any house goes, they go too.</mark></p>`;

const form = (name: string, stay: boolean, why: string, more = '') => /* html */ `<div class="x-form"><b>${name}</b><p><i></i>We would go.</p><p><i>${stay ? 'X' : ''}</i>We would stay.</p><p class="x-why">${why}</p>${more}</div>`;
const graph = '<svg viewBox="0 0 90 34" aria-hidden="true"><path d="M3 2V31H88"/><path class="x-up" d="M6 28L22 25L38 26L54 17L70 14L86 4"/></svg>';
const bundle = form('P. Gannon', true, 'Biddy, Nell, Big Nell, the Bishop, Mrs Kelly...') + form('D. Quill', true, 'Who would make the tea?') + form('I. Holm', true, '', graph);
const blank = form('N. Coyle', false, '');

/** The tune runs along, and stops, and there is room at the end of it for four notes. */
const TUNE = [62, 50, 56, 44, 38, 50, 44, 56, 62, 50];
const gap = /* html */ `
  <svg viewBox="0 0 340 112" role="img" aria-label="A line of a tune. It stops, and there is a gap at the end the length of four notes.">
    <g class="x-stave">${[32, 44, 56, 68, 80].map((y) => `<path d="M8 ${y}H332"/>`).join('')}</g>
    ${TUNE.map((y, i) => `<g class="x-note"><ellipse cx="${26 + i * 19}" cy="${y}" rx="6.5" ry="4.6" transform="rotate(-20 ${26 + i * 19} ${y})"/><path d="M${32 + i * 19} ${y - 2}V${y - 29}"/></g>`).join('')}
    <g class="x-empty">${[0, 1, 2, 3].map((i) => `<circle cx="${234 + i * 27}" cy="56" r="9"/>`).join('')}</g>
  </svg>`;

/** What the sergeant puts down in front of her, one after another. */
const whistle = /* html */ `
  <svg viewBox="0 0 340 92" role="img" aria-label="A tin whistle with a paper label tied to it: Found on her.">
    <path class="x-tin" d="M66 26H312V40H66Z"/><path class="x-shine" d="M66 29H312"/><path class="x-lip" d="M22 27Q22 24 26 24H70V42H34Q22 40 22 34Z"/><path class="x-slot" d="M80 27H89V34H80Z"/>
    ${[140, 163, 186, 215, 238, 261].map((x, i) => `<ellipse class="x-slot" cx="${x}" cy="33" rx="${i === 2 || i === 4 ? 5 : 4}" ry="4"/>`).join('')}
    <path class="x-string" d="M290 40C294 52 276 50 268 57"/><g transform="rotate(-4 206 68)"><path class="x-tag" d="M150 54H258L268 66L258 82H150Z"/><text x="158" y="73">Found on her</text></g>
  </svg>`;
const will = /* html */ `<p>I leave the far field to the people of Una, that was taken from this island as a child.</p><p class="x-sign">Manus Friel</p><small>In the dead man’s pocket</small>`;
const sworn = /* html */ `<h4>Statement</h4><p>I, <b>Condy Boyce</b>, dealer, saw that woman above the far field at two in the morning, with a light.</p><p class="x-sign">C. Boyce</p>`;

/** Left on the slip to bring them home. Whoever carried it down has had his hands in red raddle. */
const lantern = /* html */ `
  <svg viewBox="0 0 220 218" role="img" aria-label="A storm lantern, lit. There are red finger marks on its handle.">
    <defs><radialGradient id="x-glow"><stop offset="0" stop-color="#ffe9b0"/><stop offset=".45" stop-color="#ffb84e" stop-opacity=".75"/><stop offset="1" stop-color="#ff9c2e" stop-opacity="0"/></radialGradient></defs>
    <circle class="x-halo" cx="110" cy="130" r="100" fill="url(#x-glow)"/>
    <path class="x-bail" d="M58 92C44 10 176 10 162 92"/>
    <g class="x-prints"><path d="M88 26l3 9M99 22l2 10M110 21l1 10M121 22l-1 10"/></g>
    <path class="x-frame" d="M66 176C48 150 50 104 78 78M154 176C172 150 170 104 142 78"/>
    <path class="x-iron" d="M84 62H136L142 80H78ZM94 50H126V62H94ZM70 176H150L156 206H64Z"/><path class="x-iron x-dark" d="M80 80H140V88H80ZM78 166H142V176H78Z"/>
    <path class="x-globe" d="M84 88H136C152 112 152 144 138 166H82C68 144 68 112 84 88Z"/>
    <path class="x-flame" d="M110 104C124 126 124 142 110 158C96 142 96 126 110 104Z"/><path class="x-heart" d="M110 126C117 138 117 147 110 155C103 147 103 138 110 126Z"/>
    <path class="x-guard" d="M72 128H148"/>
  </svg><small>Left on the slip</small>`;

/** Folded in four, to go in the palm of a glove. */
const dublin = /* html */ `<div class="x-sheet"><h4>Canal Gaels</h4><small>Ladies’ Football, Dublin</small><p>Dear Gráinne,</p><p>Nobody here can stop a penalty.</p><p>There is a job as well, in the bank.</p><p>We would need to know by <u>Sunday</u>.</p></div>`;

/** The county thought of everybody who owns a house. */
const nobox = /* html */ `<div class="x-form"><b>Householder: <s>Tadhg</s></b><p><i></i>We would go.</p><p><i></i>We would stay.</p><small>Heads of household only</small></div>`;

/** The last of them to be filled in. The box is ticked while it is being looked at. */
const hers = (tick: string) => /* html */ `<div class="x-form"><b>N. Coyle</b><p><i></i>We would go.</p><p><i>${tick}</i>We would stay.</p><small>Donegal County Council</small></div>`;
const noras = hers('');
const ticked = hers('<svg viewBox="0 0 40 34" role="img" aria-label="Ticked"><path class="x-tick" pathLength="1" d="M5 18C9 20 12 25 14 30C18 18 25 9 37 3"/></svg>');

/** Set for somebody who will not be in. */
const plate = /* html */ `<svg viewBox="0 0 300 150" role="img" aria-label="A blue plate with a bun on it, and a knife and fork beside it, not touched.">
    <path class="x-cloth" d="M34 14H266L292 146H8Z"/><path class="x-check" d="M27 46H273M17 100H283M88 14L70 146M212 14L230 146"/>
    <ellipse class="x-saucer" cx="150" cy="88" rx="72" ry="36"/><ellipse class="x-willow" cx="150" cy="87" rx="64" ry="31"/><ellipse class="x-well" cx="150" cy="88" rx="44" ry="20"/>
    <path class="x-bun" d="M122 86C120 62 180 62 178 86C176 96 124 96 122 86Z"/><path class="x-currant" d="M138 76v.1M152 71v.1M164 78v.1M147 84v.1M170 86v.1M131 85v.1"/>
    <path class="x-tines" d="M62 118V84M56 62V76Q62 88 68 76V62M62 62V84M238 118V62Q250 72 246 92H238"/>
  </svg>`;

/** Three of them, going cold. */
const cup = (x: number, d: number, who: string) => `<g transform="translate(${x} 0)"><path class="x-steam" style="--d:${d}s" d="M30 58C22 48 38 42 30 31S36 16 30 6"/><ellipse class="x-saucer" cx="30" cy="104" rx="35" ry="8"/><path class="x-cup" d="M8 66H52C52 88 45 102 30 102S8 88 8 66Z"/><path class="x-ear" d="M51 72C66 68 66 90 47 90"/><ellipse class="x-tea" cx="30" cy="67" rx="21" ry="5"/><path class="x-band" d="M9 76Q30 84 51 76"/><text x="30" y="132">${who}</text></g>`;
const cups = /* html */ `<svg viewBox="0 0 300 140" role="img" aria-label="Three cups of tea, poured, with nobody at them: Colm, Packie and Ingrid.">${cup(12, 0, 'Colm')}${cup(114, 0.7, 'Packie')}${cup(216, 1.4, 'Ingrid')}</svg>`;

/** What came in the post afterwards. */
const note = (day: string, words: string[], by: string) => /* html */ `<p class="x-day-of">${day}</p>${words.map((w) => `<p>${w}</p>`).join('')}<p class="x-sign">${by}</p>`;
const raining = note('Friday', ['It is raining.', 'It was raining on Thursday as well, but I kept that for this one.'], 'Colm');
const sunday = note('Lifford, Tuesday', ['I seem to have come away with your cloth. I will bring it back myself, some Sunday.', 'Would there be buns?'], 'The county man');

/** Hers, that went away in a boat with only the one on. */
const bootee = '<path class="x-sole" d="M30 101C28 110 34 113 48 113H132C148 113 152 106 148 97Z"/><path class="x-hide" d="M32 34C46 28 62 28 76 34C78 52 86 62 104 68C130 74 148 82 148 98C120 106 60 106 30 102C28 78 36 56 32 34Z"/><path class="x-tongue" d="M66 32C76 26 86 34 84 52L78 48Z"/><path class="x-lace" d="M68 46L88 52M70 56L94 60M78 66L103 67M88 50C100 38 112 46 98 55M88 50C104 52 108 64 95 60"/><path class="x-stitch" d="M36 92C70 97 110 97 146 92"/>';
const shoe = /* html */ `<svg viewBox="0 0 180 124" role="img" aria-label="A child’s shoe, brown, very worn, with the lace still tied.">${bootee}</svg><small>Una’s</small>`;
const ticket = /* html */ `<svg viewBox="0 0 320 130" role="img" aria-label="A boat ticket, there and back, beside a child’s shoe.">
    <g transform="rotate(-5 90 70)"><path class="x-stub" d="M10 34H176V108H10Z"/><path class="x-perf" d="M136 34V108"/><text x="22" y="56">Burtonport to</text><text class="x-big" x="22" y="78">INISHFAN</text><text x="22" y="98">July. 1 adult, 1 dog</text><text class="x-side" x="156" y="71" transform="rotate(-90 156 71)">RETURN</text></g>
    <g transform="translate(182 24) scale(0.82)">${bootee}</g>
  </svg>`;

/** Sixty years in a drawer: addressed, sealed, and never stamped. */
const unsent = /* html */ `<div class="x-post x-old"><i class="x-unstamped"></i><p>To Dan Coyle’s people,<br>Inishfan.</p><small>Never posted</small></div>`;

const DRAWN: Record<Exhibit, string> = { unsent, raining, sunday, shoe, ticket, hands, tides, statements, row, raddle, plan, order, rule, bundle, blank, gap, whistle, will, sworn, lantern, dublin, nobox, noras, ticked, cups, plate };

export function exhibit(root: HTMLElement, what: Exhibit): () => void {
  const el = document.createElement('div');
  el.className = `exhibit x-${what}`;
  el.innerHTML = DRAWN[what];
  root.append(el);
  void el.offsetWidth;
  el.classList.add('on');
  return () => {
    el.classList.remove('on');
    setTimeout(() => el.remove(), 400);
  };
}
