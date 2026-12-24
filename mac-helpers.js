// For browser_repl on the Mac. Paste after the desktop app restarts, then set SHA (a commit of the preview branch).
// Sets globals only, and never lets the page make a sound.
globalThis.Q = '&quality=high&date=2027-02-02';
globalThis.boot = async (seed, w = 1280, h = 720) => {
  const { page } = T;
  await page.setViewportSize({ width: w, height: h });
  // The live page, stopped and replaced in place. A file from memory (blob:) would raise a save dialog.
  await page.goto('about:blank');
  await page.goto(`https://buildrlab.github.io/buildr-opus5.6/?still&quality=low#${seed}`, { waitUntil: 'commit' });
  await page.evaluate(async ([sha, q, seed]) => {
    const html = await (await fetch(`https://raw.githubusercontent.com/buildrlab/buildr-opus5.6/${sha}/index.html`)).text();
    if (window.__sk) { __sk.stop(); __sk.renderer.dispose(); }
    window.stop();
    delete window.__sk;
    localStorage.removeItem('skerrylight:lost');
    history.replaceState(null, '', `/buildr-opus5.6/?still${q}#${seed}`);
    const hush = `<script>window.__errs=[];addEventListener('error',e=>__errs.push(e.message));addEventListener('unhandledrejection',e=>__errs.push(String(e.reason)));
      for(const t of ['blur','visibilitychange','pagehide'])for(const o of [window,document])o.addEventListener(t,e=>e.stopImmediatePropagation(),true);
      {const A=AudioContext;window.AudioContext=window.webkitAudioContext=class extends A{constructor(...a){super(...a);super.suspend()}resume(){return Promise.resolve()}}}</scr` + `ipt>`;
    document.open(); document.write(html.replace(/<head[^>]*>/, (m) => m + hush)); document.close();
  }, [SHA, Q, seed]);
  await page.waitForFunction(() => window.__sk && document.querySelector('.layer button'), null, { timeout: 30000 });
  await page.evaluate(() => {
    window.run = (secs, x = 0, y = 0, run = false) => { const k = __sk; k.input.script = { x, y, run }; for (let i = 0; i < secs * 60; i++) k.step(1 / 60); };
    window.go2 = (secs, x, y, r) => { window.run(secs, x, y, r); __sk.draw(1 / 60); __sk.draw(1 / 60); };
  });
};
globalThis.snap = async (scale = 0.6) => { await T.page.evaluate(() => { __sk.draw(1 / 60); __sk.draw(1 / 60); }); await T.page.waitForTimeout(400); await T.screenshot({ scale }); };
globalThis.door = async (id, w, h, seed) => {
  await boot(seed ?? 'merlin-4', w, h);
  return T.page.evaluate((id) => { const b = document.querySelector(`[data-a=${id}]`); if (!b) return 'no such door'; b.click(); return 'ok'; }, id);
};
globalThis.eyes = async (id, secs, x = 0, y = 0, run = false, seed = 'merlin-4', scale = 0.6) => {
  const r = await door(id, 1280, 720, seed); if (r !== 'ok') return console.log(id, r);
  await T.page.evaluate(() => go2(1.5, 0, 0));
  for (const s of secs) { await T.page.evaluate((a) => go2(...a), [s, x, y, run]); if (scale > 0.15) await snap(scale); }
};
globalThis.cam = async (d, h, angle, ly, fov, scale = 0.8) => { await T.page.evaluate(([d, h, a, ly, fov]) => { const k = __sk, c = k.ctx.camera, p = k.state.player.position, y = k.state.player.yaw + a; c.position.set(p.x + Math.sin(y) * d, p.y + h, p.z + Math.cos(y) * d); c.fov = fov; c.lookAt(p.x, p.y + ly, p.z); c.updateProjectionMatrix(); c.updateMatrixWorld(); k.draw(1 / 60); }, [d, h, angle, ly, fov]); await T.page.waitForTimeout(250); await T.screenshot({ scale }); };
globalThis.face = async (i, dist = 1.6, side = 0.3, scale = 0.8) => { console.log(await T.page.evaluate(([i, dist, side]) => { const k = __sk, V = k.THREE.Vector3, p = k.life.people?.list?.[i] ?? k.life.internals?.people?.list?.[i]; if (!p) return 'no people: ' + Object.keys(k.life.internals ?? k.life); const at = p.position ?? p.at ?? p.body?.position; const P = k.state.player.position; P.set(at.x + 9, k.world.heightAt(at.x + 9, at.z), at.z); window.run(1.2); const yaw = p.yaw ?? p.body?.yaw ?? 0, c = k.ctx.camera, a = yaw + side; let head = null; (p.body?.folk?.rig ?? p.body?.rig)?.get && (head = (p.body.folk?.rig ?? p.body.rig).get('head').getWorldPosition(new V())); head ??= new V(at.x, at.y + 1.5, at.z); c.position.set(head.x + Math.sin(a) * dist, head.y + 0.1, head.z + Math.cos(a) * dist); c.fov = 32; c.lookAt(head); c.updateProjectionMatrix(); c.updateMatrixWorld(); k.draw(1 / 60); return p.id ?? i; }, [i, dist, side])); await T.page.waitForTimeout(250); await T.screenshot({ scale }); };
globalThis.newcomer = async (w, h, seed) => {
  await boot(seed, w, h);
  await T.page.evaluate(async (sha) => { for (const key of Object.keys(localStorage)) if (key.startsWith('skerrylight:') && key.includes(location.hash.slice(1))) localStorage.removeItem(key); (0, eval)(await (await fetch(`https://raw.githubusercontent.com/buildrlab/buildr-opus5.6/${sha}/bot.js`)).text()); (document.querySelector('[data-a=fresh]') ?? document.querySelector('.layer button')).click(); window.__s ??= __sk.input.script; }, SHA);
};
globalThis.look = async (secs, scale = 0.6) => { for (const s of secs) { console.log(await T.page.evaluate((s) => { const k = __sk; k.input.script = window.__s ?? k.input.script; for (let i = 0; i < s * 30; i++) { __bot(1 / 30); k.step(1 / 30); } const p = k.state.player; return `lit ${k.state.lit} ${p.mode} ${p.position.toArray().map(Math.round)}`; }, s)); if (scale > 0.15) await snap(scale); } };
globalThis.see = look;
globalThis.prevDoors = async (ids, seed) => { for (const id of ids) { const r = await door(id, 640, 360, seed); console.log(id, r, await T.page.evaluate(() => { go2(3, 0, 0); const k = __sk, gl = k.renderer.getContext(), b = new Uint8Array(4 * 64); k.draw(1 / 60); gl.readPixels(0, 120, 64, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return `errors ${__errs.length} ${__errs.slice(0, 2)} game ${!!k.game.sport} fade ${k.post.fade.toFixed(2)} lost ${gl.isContextLost()} light ${b.reduce((a, c) => a + c, 0) > 64 * 255 + 200}`; })); } };
globalThis.cost = () => T.page.evaluate(() => { const k = __sk, gl = k.renderer.getContext(), px = new Uint8Array(4), t = []; for (let i = 0; i < 40; i++) { const a = performance.now(); k.step(1 / 60); k.draw(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); } t.sort((a, b) => a - b); return `median ${t[20].toFixed(1)} ms, slow ${t[36].toFixed(1)} ms, ${(k.renderer.info.render.triangles / 1e6).toFixed(2)}M, ${k.renderer.info.render.calls} calls`; });
globalThis.live = async (hash) => { await T.page.goto('https://buildrlab.github.io/buildr-opus5.6/cover.jpg'); return T.page.evaluate(async () => { const b = await (await fetch('/buildr-opus5.6/index.html?' + Date.now(), { cache: 'no-store' })).arrayBuffer(); return [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 6).map((x) => x.toString(16).padStart(2, '0')).join(''); }); };
