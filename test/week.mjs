// Plays the week in Donegal without drawing it: walks to each goal, talks, answers, and lets each game and chase go by.
// Fails if a day can't be finished, or if anything goes wrong in the page.
// npm run build && node test/week.mjs [day ...]     days are 0 (Sunday) to 9 (the big night); all of them if none is given
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const page0 = fileURLToPath(new URL('../dist/index.html', import.meta.url));
const SEED = process.env.SEED ?? 'wild-gannet-7';
/** Longest that a day may take, in the game's own seconds. */
const LONGEST = 1500;
const CLUES = ['clue:moss', 'clue:raddle', 'clue:docket', 'clue:stick'];

/** Runs in the page: `secs` of play. Says where the week has got to. */
function play(secs) {
  const k = __sk;
  const { game, saga, ui, input, rig, state } = k;
  // Nothing is drawn: a machine without a graphics card would spend all its time on that.
  k.renderer.render = () => {};
  const P = state.player;
  const me = (window.__me ??= { task: null, best: Infinity, since: 0, side: 0, went: 0, n: 0 });
  const stick = (input.script ??= { x: 0, y: 0 });
  for (let i = 0; i < secs * 30; i++) {
    stick.y = 0;
    stick.run = false;
    if (me.n++ % 15 === 0) {
      document.querySelector('.answers button')?.click();
      // Whose doing it was, and what proves it: each page in turn, until one is right.
      const pages = document.querySelectorAll('.notebook button');
      if (pages.length) pages[(me.page = (me.page ?? 0) + 1) % pages.length].click();
      document.querySelector('.card .turn, .closed .main')?.click();
      const dial = document.querySelector('.recorder input');
      if (dial) {
        dial.value = (me.dial = !me.dial) ? 100 : 675;
        dial.dispatchEvent(new Event('input'));
        document.querySelector('.recorder button').click();
      }
      if (!state.cinematic) {
        if (k.fog.state === 'running') k.fog.pass();
        else if (saga.passable) saga.pass();
      }
      if (ui.hintNow === 'gap') input.press('whistle');
    }
    const goal = game.task?.at();
    if (goal && !state.cinematic && !game.pastimes.some((p) => p.sport.active)) {
      const far = P.boat ? Math.hypot(goal.x - P.position.x, goal.z - P.position.z) : game.metresTo(goal);
      const to = P.boat || far < 3 ? goal : game.along(goal).next;
      if (me.task !== game.task) Object.assign(me, { task: game.task, best: Infinity, since: 0, side: 0 });
      if (far < me.best - 3) Object.assign(me, { best: far, since: 0, side: 0 });
      // Held up by something: a step to the side.
      else if (++me.since % 150 === 0) me.side = (Math.random() - 0.5) * 2.6;
      rig.yaw = Math.atan2(to.x - P.position.x, to.z - P.position.z) + me.side;
      stick.y = P.boat || far > (state.lockup ? 0.75 : 2.6) ? 1 : 0;
      stick.run = !state.lockup;
      if (me.n % 30 === 0 && ui.promptNow && far < (P.boat ? 16 : 6)) input.press('use');
    }
    k.step(1 / 30);
  }
  const { day, step, done } = saga.kept;
  const at = P.position;
  return { day, step, done, task: game.task?.text ?? '', prompt: ui.promptNow, at: [at.x, at.y, at.z].map(Math.round), notebook: !!document.querySelector('.notebook'), away: me.best === Infinity ? null : Math.round(me.best) };
}

async function playDay(day) {
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack ?? String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(([seed, week]) => {
    localStorage.setItem('skerrylight:how', '["*"]');
    localStorage.setItem(`skerrylight:week:${seed}`, week);
  }, [SEED, JSON.stringify({ v: 2, day, step: 0, marks: day > 4 ? CLUES : [], done: false })]);
  await page.goto(`file://${page0}?still&quality=low#${SEED}`, { timeout: 120000 });
  await page.waitForFunction(() => window.__sk, null, { timeout: 120000 });
  await page.evaluate(() => document.querySelector('[data-a=week]').click());
  let now = null;
  let steps = 0;
  let time = 0;
  while (time < LONGEST && !errors.length) {
    const was = now;
    now = await page.evaluate(play, 10);
    time += 10;
    if (was && now.step !== was.step) steps++;
    if (process.env.V) console.log(time, JSON.stringify(now));
    if (now.day !== day || now.done) break;
  }
  await browser.close();
  const over = now && (now.day !== day || now.done);
  console.log(`day ${day}: ${over ? `finished in ${Math.round(time / 60)} min of the game` : `NOT FINISHED ${JSON.stringify(now)}`}, ${steps} steps seen, ${errors.length} errors`);
  for (const e of errors.slice(0, 5)) console.log('  ', e);
  return over && !errors.length;
}

const days = process.argv.slice(2).map(Number);
if (!days.length) days.push(0, 1, 2, 3, 4, 5, 6, 7, 8, 9);
let good = true;
for (const day of days) good = (await playDay(day)) && good;
process.exit(good ? 0 : 1);
