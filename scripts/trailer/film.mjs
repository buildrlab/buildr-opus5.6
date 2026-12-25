// Films the trailer's shots, one JPEG per frame.
//   npm run build && node scripts/trailer/film.mjs <output folder> [shot ...]
// Start it several times with the same folder to use more cores: each copy takes the next shot nobody has claimed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const [out, ...only] = process.argv.slice(2);
if (!out) throw new Error('usage: film.mjs <output folder> [shot ...]');
const shots = fs.readFileSync(path.join(here, 'shots.js'), 'utf8'), bot = fs.readFileSync(path.join(root, 'test/bot.js'), 'utf8');
const all = [...shots.matchAll(/^\s*(\w+): \{ seed: '([^']+)', lit: (\d)(?:.*?week: \[(\d), (\d+)\])?/gm)]
  .map(([, name, seed, lit, day, step]) => ({ name, seed, lit: +lit, week: day && { v: 2, day: +day, step: +step, marks: +day > 4 ? ['stick', 'moss', 'raddle', 'docket'].map((c) => `clue:${c}`) : [], done: false } }));
fs.mkdirSync(out, { recursive: true });

for (const { name, seed, lit, week } of all.filter((s) => !only.length || only.includes(s.name))) {
  try { fs.mkdirSync(path.join(out, `claim-${name}`)); } catch { continue; }
  // Whatever an interrupted run left is kept: those frames are played through again, but not drawn.
  const have = fs.existsSync(path.join(out, name)) ? fs.readdirSync(path.join(out, name)).length : 0;
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.error(name, e.message));
  await page.addInitScript(([seed, lit, week]) => {
    if (week) localStorage.setItem(`skerrylight:week:${seed}`, JSON.stringify(week));
    if (lit) localStorage.setItem(`skerrylight:save:${seed}`, JSON.stringify({ v: 1, lit, pages: [], braziers: [], seconds: 0, finished: false }));
  }, [seed, lit, week]);
  await page.goto(`${pathToFileURL(path.join(root, 'dist/index.html'))}?still&quality=high&date=2026-10-10#${seed}`);
  await page.waitForFunction(() => window.__sk, null, { timeout: 400000 });
  await page.evaluate(bot);
  await page.evaluate(shots);
  const frames = await page.evaluate((n) => window.__roll(n), name);
  fs.mkdirSync(path.join(out, name), { recursive: true });
  for (let i = 0; i < frames; i++) {
    if (i < have - 1) {
      await page.evaluate((i) => { const r = window.__sk.renderer, { render } = r; r.render = () => {}; window.__frame(i); r.render = render; }, i);
      continue;
    }
    const url = await page.evaluate((i) => { window.__frame(i); return window.__sk.renderer.domElement.toDataURL('image/jpeg', 0.94); }, i);
    fs.writeFileSync(path.join(out, name, `${String(i).padStart(4, '0')}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log(name, frames, 'frames');
  await browser.close();
}
