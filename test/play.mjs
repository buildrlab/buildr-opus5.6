// Plays the whole game without drawing it, on one or more islands, and reports how long each part took.
// npm run build && node test/play.mjs [seed ...]
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const page0 = new URL('../dist/index.html', import.meta.url);
const bot = readFileSync(new URL('./bot.js', import.meta.url), 'utf8');
const seeds = process.argv.slice(2);
if (!seeds.length) seeds.push('wild-gannet-7');

let failed = 0;

async function play(seed) {
  // A browser each: islands sharing one would also share its single drawing process.
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`file://${fileURLToPath(page0)}?still&quality=low#${seed}`);
  await page.waitForFunction(() => window.__sk, null, { timeout: 120000 });
  await page.evaluate(() => { __sk.stop(); document.querySelector('[data-a=fresh]').click(); });
  await page.evaluate(bot);
  const log = [];
  let lit = -1;
  let time = 0;
  const limit = 2400;
  while (time < limit) {
    const r = await page.evaluate(() => {
      const dt = 1 / 20;
      for (let i = 0; i < 200; i++) { __bot(dt); __sk.step(dt); }
      const { state, game, ui } = __sk;
      const p = state.player.position;
      return {
        time: state.time, lit: state.lit, finished: game.finished, played: Math.round(game.playedSeconds), hint: ui.hintNow,
        at: [p.x, p.y, p.z].map(Math.round), mode: state.player.mode, flame: +state.player.flame.toFixed(2), storm: +state.storm.toFixed(2),
      };
    });
    time = r.time;
    if (r.lit !== lit) {
      lit = r.lit;
      log.push(`${Math.round(time)}s lit ${lit}`);
    }
    if (process.env.VERBOSE) console.log(JSON.stringify(r));
    if (r.finished) break;
    if (errors.length) break;
    if (time + 10 >= limit) log.push(`gave up at ${JSON.stringify(r)}`);
  }
  const done = await page.evaluate(() => __sk.game.finished);
  if (!done || errors.length) failed += 1;
  console.log(`${done ? 'done ' : 'STUCK'} ${seed}: ${log.join(', ')}, total ${Math.round(time)}s ${[...errors.slice(0, 3), await page.evaluate(() => (window.__noWay ? `no way on foot from ${window.__noWay}` : ''))].join(' | ')}`);
  await browser.close();
}

// Four islands at a time.
const waiting = [...seeds];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (waiting.length) await play(waiting.shift());
}));
process.exit(failed ? 1 : 0);
