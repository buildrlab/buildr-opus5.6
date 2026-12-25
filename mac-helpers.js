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

// Plays the week by itself inside the page, between calls. week = {log, last, done, t}
globalThis.WEEKSRC = "({pick})=>{const k=__sk,s=k.input.script??(k.input.script={x:0,y:0});const R=k.renderer.render;k.renderer.render=()=>{};\n const M=window.__m??(window.__m={says:[],stuck:0,at:null});\n for(let i=0;i<60;i++){const S=k.state,P=S.player,g=k.game;s.x=s.y=0;s.run=false;s.jumpHeld=false;\n  const ans=document.querySelectorAll('.answers button');if(ans.length)ans[Math.min(+pick,ans.length-1)].click();const nb=document.querySelectorAll('.notebook button');if(nb.length)nb[(M.nb=(M.nb||0)+1)%nb.length].click();const rc=document.querySelector('.recorder input');if(rc&&i%30==0){rc.value=(M.rc=!M.rc)?100:675;rc.dispatchEvent(new Event('input'));document.querySelector('.recorder button').click()}\n  if(k.ui.hintNow==='gap'&&i==0)k.input.press('whistle');const card=document.querySelector('.card .turn');if(card)card.click();\n  const sp=g.pastimes.find(q=>q.sport.active);\n  if(k.chase.state==='running'&&!S.cinematic){const h=k.chase.hunt,q=k.chase.guide();M.ch=(M.ch||0)+1;if(q){const near=h.guards.some(u=>Math.hypot(u.x-P.position.x,u.z-P.position.z)<22);\n     if(M.ch%45==0){M.sd=M.cp&&s.wy&&Math.hypot(M.cp.x-P.position.x,M.cp.z-P.position.z)<.4?(Math.random()<.5?-1.5:1.5):0;M.cp={x:P.position.x,z:P.position.z}}k.rig.yaw=Math.atan2(q.next.x-P.position.x,q.next.z-P.position.z)+(M.sd||0);s.y=1;s.shield=near&&!h.chased;s.run=!s.shield;if(near&&M.ch%60==0)k.input.press('whistle');if(h.hidden&&near&&(M.hid=(M.hid||0)+1)<240)s.y=0;else if(!near)M.hid=0;s.wy=s.y;\n     if(q.left<14&&g.task){const a=g.task.at();k.rig.yaw=Math.atan2(a.x-P.position.x,a.z-P.position.z)}}}\n  else if(k.follow.state==='running'&&!S.cinematic){const f=k.follow,V=new k.THREE.Vector3(),far=Math.hypot(P.position.x-f.position.x,P.position.z-f.position.z);s.shield=f.mind!=='walk'&&f.mind!=='last';if(!s.shield&&far>(f.mind==='last'?9:18)){let bs=0,bd=1e9;for(let q=0;q<=f.length;q+=3){f.point(q,V);const d=Math.hypot(V.x-P.position.x,V.z-P.position.z);if(d<bd){bd=d;bs=q}}f.point(Math.min(bs+5,f.length),V);k.rig.yaw=Math.atan2(V.x-P.position.x,V.z-P.position.z);s.y=1}M.fo=[Math.round(f.length),f.turns,f.seen]}\n  else if((s.shield=false),sp){M.play=(M.play||0)+1;if(M.play>60){k.ctx.events.emit('sport:done',{id:sp.id,score:70});sp.sport.stop();M.play=0}}\n  else if(g.task&&!S.cinematic){const a=g.task.at();if(a){const d=P.boat?Math.hypot(a.x-P.position.x,a.z-P.position.z):g.metresTo(a),wy=P.boat||d<3?a:g.along(a).next,dx=wy.x-P.position.x,dz=wy.z-P.position.z;\n    k.rig.yaw=Math.atan2(dx,dz)+(M.side||0);s.y=1;s.run=true;if(d<(S.lockup?.75:2.6)&&!P.boat)s.y=0;if(S.lockup)s.run=false;\n    if(i%30==0){const u=k.ui.promptNow;if(u&&(P.boat?d<16:d<6||/^(Talk|Go|Catch|Gather|Find)/.test(u)))k.input.press('use')}\n    if(M.tk!==g.task){M.tk=g.task;M.best=1e9;M.w=0}if(d<M.best-3){M.best=d;M.w=0}else if(++M.w%150==0&&!P.boat){M.says.push('WALL '+[P.position.x,P.position.y,P.position.z,a.x,a.y,a.z].map(v=>v.toFixed(1)).join()+' d'+d.toFixed(1)+' '+k.ui.promptNow+' '+P.mode+' '+g.task.text)}if(M.w>900&&!P.boat){k.game.stage.place(new k.THREE.Vector3(a.x+1.6,Math.max(a.y,k.world.heightAt(a.x+1.6,a.z)),a.z),0);M.tele=(M.tele||0)+1;M.w=0}M.n=(M.n||0)+1;if(M.n%90==0){if(M.at&&Math.hypot(M.at.x-P.position.x,M.at.z-P.position.z)<4&&d>5){M.stuck++;M.side=(Math.random()-.5)*2.6;if(false){P.position.set(a.x+2,k.world.heightAt(a.x+2,a.z)+.5,a.z);M.tele=(M.tele||0)+1;M.stuck=0}}else{M.side=0}M.at={x:P.position.x,z:P.position.z}}}}\n  if(i%30==0)document.querySelector('.closed .main')?.click();k.step(1/30);const say=document.querySelector('.say.on')?.innerText;if(say&&say!==M.last){M.last=say;M.says.push(say.replace('\\n',': '))}}\n k.renderer.render=R;const o={prompt:k.ui.promptNow,pp:k.state.player.position.toArray().map(v=>+v.toFixed(1)),free:k.game.free,tp:k.game.task?.at()?.toArray().map(v=>+v.toFixed(1)),task:k.game.task?.text,done:k.game.finished&&!k.state.cinematic,day:document.querySelector('.day-card').innerText.replace(/\\n/g,' | '),says:M.says.splice(0),tele:M.tele||0,fo:M.fo?.join(),ch:k.chase.state==='running'?[k.chase.caught,k.chase.shouts,Math.round(k.chase.guide()?.left||0)].join():'',cin:k.state.cinematic,boat:!!k.state.player.boat,mode:k.state.player.mode,hr:k.state.dayTime.toFixed(2),st:k.state.storm.toFixed(2)};return o}";
globalThis.auto_ = async (seed, day, step, marks = [], pick = 0) => {
  await boot(seed, 640, 360);
  await T.page.evaluate(([s, d, t, m]) => { localStorage.setItem('skerrylight:how', '["*"]'); localStorage.setItem('skerrylight:week:' + s, JSON.stringify({ v: 2, day: d, step: t, marks: m, done: false })); }, [seed, day, step, marks]);
  await boot(seed, 640, 360);
  await T.page.evaluate(([src, pick]) => {
    [...document.querySelectorAll('.title button')].find((b) => /Continue|Go home|Begin|Start/.test(b.textContent)).click();
    __sk.renderer.setAnimationLoop?.(null);
    const run = (0, eval)('(' + src + ')'), W = window.__auto = { log: [], last: '', t: 0, n: 0, end: '', errs: [] }, ch = new MessageChannel();
    addEventListener('error', (e) => W.errs.push(String(e.message))); addEventListener('unhandledrejection', (e) => W.errs.push(String(e.reason)));
    ch.port1.onmessage = () => { try { const r = run({ pick }); W.t += 2; for (const x of r.says) if (x.startsWith('WALL')) W.log.push(W.t + ' ' + x);
      const l = r.day.split(' | ').slice(0, 2).join(' ') + ' > ' + (r.task || '').replace(/, \d+ m/, ''); if (l !== W.last) { W.last = l; W.n = 0; W.log.push(W.t + ' ' + l + ' tele' + r.tele); } else if (++W.n > 400) W.end = 'STUCK ' + JSON.stringify(r); if (r.done) W.end = 'END'; } catch (e) { W.end = 'ERR ' + e.stack; }
      if (!W.end && !W.errs.length) ch.port2.postMessage(0); }; ch.port2.postMessage(0);
  }, [WEEKSRC, pick]);
};
globalThis.poll_ = async () => console.log(await T.page.evaluate(() => { const W = __auto; return W.t + ' ' + W.end + ' errs ' + JSON.stringify(W.errs) + ' ' + JSON.stringify(window.__errs ?? null) + '\n' + W.log.splice(0).join('\n'); }));
