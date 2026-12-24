// Goes from one pastime to the next through the pause menu's outings, in the real built game, and says what is still sounding after each jump.
// node demo/audio.jumps.mjs [seed] [the outings, in order, by id] [seconds at each]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const H = new URL('..', import.meta.url).pathname;
const [seed = 'wild-gannet-7', list = 'music,bodhran,race,trial,pitch,sea,bodhran,pitch,race,music,trial,back', secs = '14'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const p = await b.newPage({ viewport: { width: 96, height: 54 } });
p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 300)));
p.on('console', (m) => m.text().startsWith('~') && console.log(m.text().slice(1)));
await p.addInitScript((s) => localStorage.setItem('skerrylight:save:' + s, JSON.stringify({ v: 1, lit: 5, pages: [], braziers: [], seconds: 900, finished: true })), seed);
await p.goto(`file://${H}dist/index.html?still&quality=low#${seed}`);
await p.waitForFunction(() => window.__sk?.audio.ready(), null, { timeout: 200000 });
await p.evaluate(async ([list, secs]) => {
  const k = __sk, { state: s, game, ui, input } = k, total = (list.length + 1.5) * secs;
  k.stop();
  let ac;
  const live = new Set();
  window.AudioContext = class {
    constructor() {
      ac = new OfflineAudioContext(2, total * 22050, 22050);
      const make = ac.createBufferSource.bind(ac);
      ac.createBufferSource = () => {
        const n = make(), start = n.start.bind(n);
        n.start = (at = 0, ...rest) => { n.at = at; n.until = n.loop ? Infinity : at + n.buffer.duration / n.playbackRate.value; live.add(n); start(at, ...rest); };
        const stop = n.stop.bind(n);
        n.stop = (at = 0) => { n.until = Math.min(n.until, at); stop(at); };
        return n;
      };
      return ac;
    }
  };
  let tune = '';
  k.ctx.events.on('music:tune', (e) => (tune = e.name));
  document.querySelector('[data-a=continue]').click();
  await new Promise((r) => setTimeout(r, 200));
  const music = () => k.audio.internals().music;
  let old = null, jumped = 0, step = 0, told = true;
  const frame = () => {
    const t = ac.currentTime;
    for (const n of live) if (t > n.until) live.delete(n);
    if (ui.reading && t % 1 < 0.05) input.press('confirm');
    // Up off the bench first, as anybody would have to.
    input.script = { x: 0, y: t % secs > secs - 2 && s.player.gesture === 'sit' && !s.player.drum ? 1 : 0, run: false, jumpHeld: false, shield: false };
    if (step < list.length && t > (step + 1) * secs) {
      const id = list[step];
      const boat = s.player.boat;
      if (!game.outings.some((o) => o.id === id)) { console.log(`~${t.toFixed(0)} ${id}: not offered (gesture ${s.player.gesture}, reading ${ui.reading}, cinematic ${s.cinematic}, mode ${s.player.mode}, boat ${!!boat}, busy ${game.busy}, offered ${game.outings.map((o) => o.id)})`); step++; return; }
      old = music().take; jumped = t; told = false; step++;
      game.outing(id);
    }
    if (!told && t > jumped + 5) {
      told = true;
      const m = music(), now = m.take;
      console.log(`~${t.toFixed(0)} ${list[step - 1]}: mood ${m.mood}, playing ${now ? (now.piece.session ?? 'keepers') + ' ' + tune : 'nothing'}${now && now === old ? '  STILL THE OLD ONE' : ''}, guest ${!!m.guest}, galloping ${m.galloping}, active ${game.pastimes.filter((x) => x.sport.active).map((x) => x.id)}, riding ${s.player.riding}, boat ${!!s.player.boat}, drum ${!!s.player.drum}, loops ${[...live].filter((n) => n.loop).length}, long sounds ${[...live].filter((n) => !n.loop && n.until - t > 4).length}`);
    }
    k.step(0.05);
  };
  for (let t = 0.05; t < total - 0.05; t += 0.05) void ac.suspend(t).then(() => { try { frame(); } catch (e) { console.log('~frame ' + e.message); } void ac.resume(); });
  await ac.startRendering();
}, [list.split(','), +secs]);
await b.close();
