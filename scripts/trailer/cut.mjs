// Cuts the filmed shots to the score and adds the title.
//   node scripts/trailer/cut.mjs <folder from film.mjs> <score.wav> <trailer.mp4>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [film, score, out] = process.argv.slice(2);
if (!out) throw new Error('usage: cut.mjs <film folder> <score.wav> <trailer.mp4>');

// Where each shot starts, in seconds. These sit on the music: the lamp catches at 9.6, the whale lands at 36.67, the tune comes home at 42.34.
const cuts = [['storm', 0], ['path', 5], ['lamp', 9.6], ['heather', 13], ['winds', 17], ['seabed', 21], ['climb', 25], ['beams', 30], ['whale', 33.69], ['birds', 37.9], ['sunrise', 41], ['end', 46]];
const FPS = 24, TITLE = 42.3;

const list = [];
for (let c = 0; c < cuts.length - 1; c++) {
  const [name, from] = cuts[c], count = Math.round(cuts[c + 1][1] * FPS) - Math.round(from * FPS);
  const have = fs.readdirSync(path.join(film, name)).filter((f) => f.endsWith('.jpg')).length;
  if (have < count - 1) throw new Error(`${name} has ${have} frames and needs ${count}`);
  for (let i = 0; i < count; i++) list.push(path.join(film, name, `${String(Math.min(i, have - 1)).padStart(4, '0')}.jpg`));
}
const listFile = path.join(film, 'frames.txt');
fs.writeFileSync(listFile, list.map((f) => `file '${path.resolve(f)}'\nduration ${1 / FPS}`).join('\n'));

const font = (style) => fs.readFileSync(path.join(root, `node_modules/@fontsource/im-fell-dw-pica/files/im-fell-dw-pica-latin-400-${style}.woff2`)).toString('base64');
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.setContent(`<style>
@font-face{font-family:F;src:url(data:font/woff2;base64,${font('normal')})}
@font-face{font-family:F;font-style:italic;src:url(data:font/woff2;base64,${font('italic')})}
body{margin:0 0 0 72px;font-family:F;color:#33213c;text-shadow:0 0 28px rgb(255 236 205/.75)}
h1{margin:84px 0 0 -6px;font-weight:400;font-size:148px;line-height:1}
p{margin:16px 0 0;font-style:italic;font-size:35px}
</style><h1>Skerrylight</h1><p>Play it free in your browser</p>`);
await page.evaluate(() => document.fonts.ready);
const title = path.join(film, 'title.png');
await page.screenshot({ path: title, omitBackground: true });
await browser.close();

execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-loop', '1', '-framerate', String(FPS), '-i', title, '-i', score,
  '-filter_complex', `[0:v]fps=${FPS},fade=in:st=0:d=0.5[a];[1:v]format=rgba,fade=in:st=${TITLE}:d=0.9:alpha=1[t];[a][t]overlay=shortest=1,fade=out:st=45.3:d=0.7,format=yuv420p[v]`,
  '-map', '[v]', '-map', '2:a', '-t', '46', '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-maxrate', '4M', '-bufsize', '8M', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { stdio: 'inherit' });
console.log(out, `${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
