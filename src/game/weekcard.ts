/** The week she had, on a card to keep or to send: a picture of the island, and what this player in particular did there. Nobody's secret is on it. */
type Line = readonly [mark: string, words: string];

/** Whichever of each list she has a mark for, the first of them. */
const TOLD: readonly (readonly Line[])[] = [
  [['fish:good', 'Caught the supper off the rocks'], ['fish:poor', 'Came home without a fish']],
  [['trial:good', 'Brought down Packie’s sheep'], ['trial:poor', 'Lost most of Packie’s sheep, and found them']],
  [['boat-una', 'Named the boat Una'], ['boat-dan', 'Named the boat Dan Coyle'], ['boat-late', 'Named the boat Better Late']],
  [['row:good', 'Won the race against the mainland men'], ['row:poor', 'Lost the race, and was cheered in']],
  [['case:clean', 'Was arrested for murder, and named the right man with not one mistake'], ['case:good', 'Was arrested for murder, and named the right man'], ['case:slow', 'Was arrested for murder, and got there in the end']],
  [['chase1:clean', 'Crossed the island at night with four guards after her'], ['chase1:caught', 'Was caught in the dark, and got away again']],
  [['match:good', 'Won the match for the island'], ['match:poor', 'Lost the match, but not the island']],
  [['callout:good', 'Rowed out into the gale and brought them home'], ['callout:poor', 'Rowed out into the gale']],
  [['bodhran:good', 'Kept time for the whole pub'], ['dance:good', 'Danced until the lamps went out'], ['dance:poor', 'Danced, after a fashion']],
];

export const weekLines = (marks: readonly string[]): string[] => TOLD.map((list) => list.find(([m]) => marks.includes(m))?.[1]).filter((w): w is string => !!w);

export function drawWeek(view: HTMLCanvasElement, seed: string, marks: readonly string[], done: boolean): HTMLCanvasElement {
  const [w, h] = [1080, 1350];
  const card = document.createElement('canvas');
  card.width = w;
  card.height = h;
  const g = card.getContext('2d')!;
  g.fillStyle = '#efe6cf';
  g.fillRect(0, 0, w, h);
  // As much of the picture as fits the frame, from the middle of it.
  const [fw, fh] = [w - 96, 560];
  const k = Math.max(fw / view.width, fh / view.height);
  const [sw, sh] = [fw / k, fh / k];
  g.imageSmoothingQuality = 'high';
  g.drawImage(view, (view.width - sw) / 2, (view.height - sh) / 2, sw, sh, 48, 48, fw, fh);
  g.fillStyle = '#22302f';
  g.textBaseline = 'alphabetic';
  g.font = "72px 'Fell', Georgia, serif";
  g.fillText(done ? 'My week on Inishfan' : 'My week on Inishfan, so far', 48, 700, fw);
  const lines = weekLines(marks);
  const size = lines.length > 7 ? 33 : 36;
  g.font = `italic ${size}px 'Fell', Georgia, serif`;
  let y = 700 + size * 1.9;
  for (const text of lines) {
    let row = '';
    g.fillRect(50, y - size * 0.36, 16, 3);
    for (const word of text.split(' ')) {
      if (row && g.measureText(`${row} ${word}`).width > fw - 40) {
        g.fillText(row, 84, y);
        y += size * 1.18;
        row = word;
      } else row = row ? `${row} ${word}` : word;
    }
    g.fillText(row, 84, y);
    y += size * 1.5;
  }
  if (done) {
    g.font = `${size}px 'Fell', Georgia, serif`;
    g.fillText(marks.includes('leaving') ? 'And went back to the boat on Monday.' : 'And stayed.', 48, y + 8);
  }
  g.font = "30px 'Alegreya Sans', sans-serif";
  g.fillStyle = '#5a5746';
  g.fillText(`Skerrylight, Donegal 1980. Island ${seed}`, 48, h - 74, fw);
  g.fillText('Free to play: buildrlab.github.io/buildr-opus5.6', 48, h - 36, fw);
  return card;
}
