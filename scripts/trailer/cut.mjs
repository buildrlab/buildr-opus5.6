// Cuts the filmed shots to the score and adds the title.
//   node scripts/trailer/cut.mjs <folder from film.mjs> <score> <trailer.mp4> [case]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [film, score, out, which = 'week'] = process.argv.slice(2);
if (!out) throw new Error('usage: cut.mjs <film folder> <score> <trailer.mp4> [case]');

// Where each shot starts, in seconds. These sit on the music: the lamp in the window catches at 9.62, the ball leaves the boot at 24.87 and finds the net at 25.82,
// the dolphins land at 29.63 and 30.58, and the whistle is at 43.35.
const week = {
  cuts: [['cliffs', 0], ['summit', 4.375], ['window', 8.19], ['band', 12], ['maghera', 14.86], ['bike', 17.72], ['horse', 21.05], ['goal', 24.39], ['trial', 26.5],
    ['dolphins', 28.2], ['talk', 31.54], ['nora', 33.87], ['harbour', 36.25], ['faces', 38.29], ['home', 42.5], ['end', 47]],
  cards: {}, title: 43.1, right: true, ink: '#33213c', glow: 'rgb(255 236 205/.75)', say: 'Play it free in your browser',
};
// The murder. The cards are black, and each comes in on a blow in the score. The last shot must not show who did it.
const murder = {
  cuts: [['card-0', 0], ['clantern', 2], ['card-1', 6], ['cbody', 8], ['card-2', 11], ['cled', 13], ['ctable', 16], ['ccell', 19], ['cslip', 20.75], ['card-3', 22.5], ['ctorch', 24.5], ['cwall', 26.5],
    ['cgrass', 30.5], ['crun', 33], ['ccaught', 35.5], ['cpier', 37.5], ['cend', 40.5], ['end', 48]],
  cards: { 'card-0': 'Donegal, 1980.', 'card-1': 'Somebody killed Manus Friel.', 'card-2': 'They think it was you.', 'card-3': 'You have until morning.' },
  title: 44, ink: '#fff4dc', glow: 'rgb(0 0 0/.8)', say: 'A murder on a small island. Play it free in your browser',
};
const { cuts, cards, title: TITLE, right, ink, glow, say } = which === 'case' ? murder : week;
const FPS = 24, END = cuts[cuts.length - 1][1];

const font = (style) => fs.readFileSync(path.join(root, `node_modules/@fontsource/im-fell-dw-pica/files/im-fell-dw-pica-latin-400-${style}.woff2`)).toString('base64');
const faces = `@font-face{font-family:F;src:url(data:font/woff2;base64,${font('normal')})}
@font-face{font-family:F;font-style:italic;src:url(data:font/woff2;base64,${font('italic')})}`;
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
for (const [name, words] of Object.entries(cards)) {
  await page.setContent(`<style>${faces}body{margin:0;height:720px;display:grid;place-items:center;background:#05080a;color:#f3ead8;font:400 68px F}</style><p>${words}</p>`);
  await page.evaluate(() => document.fonts.ready);
  fs.mkdirSync(path.join(film, name), { recursive: true });
  await page.screenshot({ path: path.join(film, name, '0000.jpg'), type: 'jpeg', quality: 95 });
}

const list = [];
for (let c = 0; c < cuts.length - 1; c++) {
  const [name, from] = cuts[c], count = Math.round(cuts[c + 1][1] * FPS) - Math.round(from * FPS);
  const have = fs.readdirSync(path.join(film, name)).filter((f) => f.endsWith('.jpg')).length;
  if (!cards[name] && have < count - 1) throw new Error(`${name} has ${have} frames and needs ${count}`);
  for (let i = 0; i < count; i++) list.push(path.join(film, name, `${String(Math.min(i, have - 1)).padStart(4, '0')}.jpg`));
}
const listFile = path.join(film, 'frames.txt');
fs.writeFileSync(listFile, list.map((f) => `file '${path.resolve(f)}'\nduration ${1 / FPS}`).join('\n'));

await page.setContent(`<style>${faces}
body{margin:0 72px;text-align:${right ? 'right' : 'left'};font-family:F;color:${ink};text-shadow:0 0 28px ${glow}}
h1{margin:84px 0 0 -6px;font-weight:400;font-size:148px;line-height:1}
p{margin:16px 0 0;font-style:italic;font-size:35px}
</style><h1>Skerrylight</h1><p>${say}</p>`);
await page.evaluate(() => document.fonts.ready);
const title = path.join(film, 'title.png');
await page.screenshot({ path: title, omitBackground: true });
await browser.close();

execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-loop', '1', '-framerate', String(FPS), '-i', title, '-i', score,
  '-filter_complex', `[0:v]fps=${FPS},fade=in:st=0:d=0.5[a];[1:v]format=rgba,fade=in:st=${TITLE}:d=0.9:alpha=1[t];[a][t]overlay=shortest=1,fade=out:st=${END - 0.7}:d=0.7,format=yuv420p[v]`,
  '-map', '[v]', '-map', '2:a', '-t', String(END), '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-maxrate', '4M', '-bufsize', '8M', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { stdio: 'inherit' });
console.log(out, `${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
