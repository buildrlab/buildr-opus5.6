/** The front page of the paper on the Friday, set from how she did. It names nobody, as a paper wouldn't, so it can be shown to people who have not played. */
export interface Night {
  /** Straight with the sergeant. */
  honest: boolean;
  /** How often the guards had hold of her. */
  caught: number;
  /** How many people she named who had not done it. */
  wrong: number;
  /** How many pages she put down that proved nothing. */
  shown: number;
}

const NAME = 'The Rosses Lantern';
const WIDTH = 1200;
const HEIGHT = 1640;
const INK = '#1d1a17';
const EDGE = 58;
const times = (n: number) => ['no times', 'once', 'twice', 'three times', 'four times', 'five times'][n] ?? `${n} times`;

export function headline({ honest, caught, wrong, shown }: Night): string {
  if (honest && !caught && !wrong && !shown) return 'She was telling the truth';
  if (wrong) return wrong === 1 ? 'Right man, at the second attempt' : 'Right man, in the end';
  if (!caught) return 'Four guards, and no sign of her';
  if (caught > 1) return `Caught ${times(caught)}, and cleared`;
  return 'Out all night, and cleared by morning';
}

function report(n: Night): string[] {
  return [
    'A young woman held on Thursday for the killing of the island farmer Manus Friel (68) was let go at first light this morning, on the pier, in front of everybody who lives there. There are eight of them.',
    'On Wednesday evening Mr Friel had rowed out by himself to the tide race and brought in a boat with two women in it. She was one of the two. He told nobody about it. The islanders told us.',
    'A dealer from the mainland has been charged. He was taken out of the water twenty metres from the slip, with his hat on. His boat had no bung in it. Nobody could say where the bung was. Several people said it without being asked.',
    n.caught
      ? `The woman had left the lock-up in the night by a door that sticks. The guards had hold of her ${times(n.caught)}, and lost her ${times(n.caught)}. "It was very dark," one of them said, "and there was a dog."`
      : 'The woman had left the lock-up in the night by a door that sticks. Four guards with torches looked for her until dawn and did not find her. One of them is understood to have said good night to a gatepost.',
    n.honest
      ? 'She is said to have told the truth from the start. The sergeant says that it was no help to her at all, and that he noticed.'
      : 'Parts of her statement will need to be written again. The sergeant says that he has started a new page.',
    n.wrong
      ? `She put the matter to ${n.wrong === 1 ? 'one other person' : `${['no', 'one', 'two', 'three'][n.wrong] ?? 'several'} other people`} first, and has since apologised, and been given tea.`
      : 'She named the right man at the first time of asking.',
    'Before that, all eight islanders had confessed to it, one after another. Their statements do not agree. The youngest, who is nine, has asked for his back, as he has thought of more.',
  ];
}

/** Lines that fit, and the last of a paragraph marked, so it isn't stretched. */
function set(g: CanvasRenderingContext2D, text: string, wide: number): { words: string[]; last: boolean }[] {
  const rows: { words: string[]; last: boolean }[] = [];
  let row: string[] = [];
  for (const word of text.split(' ')) {
    if (row.length && g.measureText([...row, word].join(' ')).width > wide) {
      rows.push({ words: row, last: false });
      row = [];
    }
    row.push(word);
  }
  rows.push({ words: row, last: true });
  return rows;
}

/** A photograph as a press would have had it: grey, pushed to where it can be read, and in dots. */
function press(view: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const k = Math.max(w / view.width, h / view.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(view, (w - view.width * k) / 2, (h - view.height * k) / 2, view.width * k, view.height * k);
  const image = g.getImageData(0, 0, w, h);
  const { data } = image;
  const count = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const l = (data[i] * 0.35 + data[i + 1] * 0.5 + data[i + 2] * 0.15) | 0;
    data[i] = l;
    count[l]++;
  }
  // From the darkest hundredth to the lightest, whatever the hour was.
  const find = (part: number) => {
    let sum = 0;
    for (let i = 0; i < 256; i++) if ((sum += count[i]) > w * h * part) return i;
    return 255;
  };
  const low = find(0.01);
  const high = Math.max(find(0.99), low + 24);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const l = Math.min(1, Math.max(0, (data[i] - low) / (high - low))) ** 0.8;
      const dot = (Math.sin((x + y) * 1.1) + Math.sin((x - y) * 1.1)) * 0.055;
      const v = Math.min(1, Math.max(0, l + dot));
      data[i] = 34 + v * 188;
      data[i + 1] = 31 + v * 182;
      data[i + 2] = 28 + v * 160;
    }
  g.putImageData(image, 0, 0);
  return c;
}

export async function frontPage(view: HTMLCanvasElement | null, night: Night): Promise<HTMLCanvasElement> {
  // Written on a canvas, a face that nothing on the page has used yet would not be there.
  await Promise.all(["20px 'Fell'", "italic 20px 'Fell'", "20px 'Uncial'"].map((f) => document.fonts.load(f).catch(() => [])));
  const page = document.createElement('canvas');
  page.width = WIDTH;
  page.height = HEIGHT;
  const g = page.getContext('2d')!;
  const inner = WIDTH - EDGE * 2;
  g.fillStyle = '#e8dfc8';
  g.fillRect(0, 0, WIDTH, HEIGHT);
  // It has been folded in four, and carried over on a boat.
  for (const [x0, y0, x1, y1] of [[WIDTH / 2 - 14, 0, WIDTH / 2 + 14, 0], [0, HEIGHT / 2 - 14, 0, HEIGHT / 2 + 14]]) {
    const fold = g.createLinearGradient(x0, y0, x1, y1);
    fold.addColorStop(0, 'rgb(90 70 40 / 0)');
    fold.addColorStop(0.5, 'rgb(90 70 40 / 0.16)');
    fold.addColorStop(0.55, 'rgb(255 250 235 / 0.3)');
    fold.addColorStop(1, 'rgb(255 250 235 / 0)');
    g.fillStyle = fold;
    g.fillRect(0, 0, WIDTH, HEIGHT);
  }
  g.fillStyle = g.strokeStyle = INK;
  const rule = (y: number, thick = 2, from = EDGE, to = WIDTH - EDGE) => g.fillRect(from, y, to - from, thick);
  const middle = (text: string, font: string, y: number, most = inner) => {
    g.textAlign = 'center';
    g.font = font.replace('#', '100');
    const size = Math.min(100, (100 * most) / g.measureText(text).width);
    g.font = font.replace('#', String(Math.floor(size * 100) / 100));
    g.fillText(text, WIDTH / 2, y);
    return size;
  };
  middle(NAME, "#px 'Uncial', Georgia, serif", 122, 880);
  rule(150, 2);
  g.font = "italic 26px 'Fell', Georgia, serif";
  g.textAlign = 'left';
  g.fillText('Friday', EDGE, 183);
  g.textAlign = 'center';
  g.fillText('Evening edition, 1980', WIDTH / 2, 183);
  g.textAlign = 'right';
  g.fillText('18p', WIDTH - EDGE, 183);
  rule(196, 5);
  const size = middle(headline(night), "#px 'Fell', Georgia, serif", 292);
  const under = 292 + (100 - size) * -0.3;
  middle('Island woman held for the killing of a farmer is let go, and a man is charged', "italic #px 'Fell', Georgia, serif", under + 58, 960);
  let y = under + 82;
  const tall = 560;
  if (view) {
    g.drawImage(press(view, inner, tall), EDGE, y);
    g.strokeRect(EDGE, y, inner, tall);
    g.textAlign = 'left';
    g.font = "italic 25px 'Fell', Georgia, serif";
    g.fillText('The sea off the island pier, this morning. The boat was not insured.', EDGE, y + tall + 32);
    y += tall + 62;
  }
  // The report, in three columns, the last of them shorter, in the largest letters that fit.
  const gap = 30;
  const wide = (inner - gap * 2) / 3;
  const foot = HEIGHT - EDGE;
  const box = foot - 196;
  const text = report(night);
  g.textAlign = 'left';
  let rows: { words: string[]; last: boolean; x: number; y: number }[] = [];
  for (let size = 40; size >= 20; size -= 0.5) {
    const line = size * 1.2;
    g.font = `${size}px 'Fell', Georgia, serif`;
    let column = 0;
    let at = y + 24;
    rows = text.flatMap((p) => set(g, p, wide)).map(({ words, last }) => {
      if (at > foot && column < 2) {
        column++;
        at = y + 24;
      }
      const row = { words, last, x: EDGE + column * (wide + gap), y: at };
      at += line + (last ? size * 0.3 : 0);
      return row;
    });
    if (column < 2 || at - line < box - 24) break;
  }
  for (const { words, last, x, y: at } of rows) {
    const loose = last ? g.measureText(' ').width * (words.length - 1) : wide - words.reduce((sum, w) => sum + g.measureText(w).width, 0);
    let pen = x;
    for (const w of words) {
      g.fillText(w, pen, at);
      pen += g.measureText(w).width + loose / Math.max(1, words.length - 1);
    }
  }
  for (let c = 1; c < 3; c++) g.fillRect(EDGE + c * (wide + gap) - gap / 2, y + 4, 1, foot - y + 4);
  // He had written to them once about a comma, and they had fixed it.
  const x = EDGE + 2 * (wide + gap);
  rule(box - 6, 3, x, x + wide);
  g.textAlign = 'center';
  g.font = "30px 'Fell', Georgia, serif";
  g.fillText('A correction', x + wide / 2, box + 34);
  g.font = "italic 24px 'Fell', Georgia, serif";
  set(g, 'There may be a comma out of place in the report above. The man who would have written to tell us is the man it is about. We are sorry for both.', wide - 12)
    .forEach(({ words }, i) => g.fillText(words.join(' '), x + wide / 2, box + 68 + i * 27));
  g.textAlign = 'left';
  return page;
}
