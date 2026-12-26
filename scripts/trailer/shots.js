/**
 * The trailer's shots. Each one starts a fresh island at a given number of lit lamps, moves to where the
 * action is, and then says where the camera stands on every frame. Runs inside the game's page.
 */
(() => {
  const k = window.__sk;
  const { Vector3 } = k.THREE;
  const S = k.state;
  /** The scripted player's hands: test/bot.js is loaded first and leaves them here. */
  const script = window.__script ?? k.input.script;
  const ground = (x, z) => k.world.heightAt(x, z);
  const light = (id) => k.world.sites.lighthouses.find((l) => l.id === id);
  const ease = (t) => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;

  const step = (seconds, bot) => {
    k.input.script = bot ? script : null;
    for (let i = 0; i < seconds * 30; i++) {
      if (bot) window.__bot(1 / 30);
      k.step(1 / 30);
    }
  };
  const until = (test, most, bot = true) => {
    for (let i = 0; i < most && !test(); i++) step(1, bot);
  };
  const begin = () => {
    const button = document.querySelector('[data-a=continue]') ?? document.querySelector('.layer button');
    button.click();
    step(2, true);
    until(() => S.player.mode === 'walk' && !S.cinematic, 90);
  };
  const place = (x, z, yaw, dogX = 1.6, dogZ = 1.2) => {
    k.game.player.place(new Vector3(x, ground(x, z), z), yaw);
    k.life.placeDog(new Vector3(x + dogX, ground(x + dogX, z + dogZ), z + dogZ), yaw);
  };
  /** The path that ends nearest a lighthouse, as points. */
  const pathTo = (id) => {
    const b = light(id).base;
    const end = (p) => { const q = p.points.at(-1); return Math.hypot(q.x - b.x, q.z - b.z); };
    return [...k.world.sites.paths].sort((p, q) => end(p) - end(q))[0].points;
  };
  /** Behind the player at a fixed offset, turning with them slowly. */
  const follow = (back, up, side, look, fov, drift = 0) => {
    let yaw = null;
    const at = new Vector3();
    const p = S.player.position;
    return (t, position, target) => {
      if (yaw === null) { yaw = S.player.yaw; at.copy(p); }
      at.lerp(p, 0.16);
      let d = S.player.yaw - yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      yaw += d * 0.035;
      const a = yaw + drift * t;
      const x = at.x - Math.sin(a) * back + Math.cos(a) * side;
      const z = at.z - Math.cos(a) * back - Math.sin(a) * side;
      position.set(x, Math.max(at.y + up, ground(x, z) + 0.7), z);
      target.set(at.x + Math.sin(a) * look, at.y + 1.5, at.z + Math.cos(a) * look);
      return fov;
    };
  };
  /** Straight to one of the island's pastimes from the title. Returns the sport, if it is one. */
  const door = (id) => {
    k.game.visitDoor(id);
    for (let i = 0; i < 30 * 12; i++) { k.input.script = { x: 0, y: 0, run: false, jumpHeld: false, shield: false }; k.step(1 / 30); }
    return k.game.pastimes.find((p) => p.id === id)?.sport;
  };
  /** Lets the page catch its breath, which the crossing to the mainland needs. */
  // A message rather than a timer, which a page out of sight only runs once a second.
  const { port1, port2 } = new MessageChannel();
  const breathe = () => new Promise((done) => { port1.onmessage = done; port2.postMessage(0); });
  const still = () => { k.input.script = { x: 0, y: 0, run: false, jumpHeld: false, shield: false }; };
  /** Over to the mainland and down at one of its places, with her standing there. */
  const abroad = async (id) => {
    k.game.visitDoor(id);
    still();
    for (let i = 0; i < 60 || !k.game.task; i++) { for (let j = 0; j < 10; j++) k.step(1 / 30); await breathe(); }
    k.game.task = null;
    step(2, false);
    return k.world.mainland.sites;
  };
  /** A day of the week, at one of its steps: start the shot with `week` set to match. */
  const day = async () => {
    document.querySelector('[data-a=week]').click();
    still();
    for (let i = 0; i < 40; i++) { for (let j = 0; j < 10; j++) k.step(1 / 30); await breathe(); }
  };
  /** Saturday, up to one of the gale's own shots. */
  const shown = async (which) => {
    let there = false;
    k.ctx.events.on('saga:shot', ({ of }) => { there ||= of === which; });
    document.querySelector('[data-a=week]').click();
    still();
    for (let i = 0; i < 1500 && !there; i++) { k.step(1 / 30); if (i % 10 === 9) await breathe(); }
  };
  const finale = () => {
    begin();
    const g = k.game;
    g.director.stopAll();
    k.post.fade = 0;
    g.weather.advance(5, 1);
    S.lit = 5;
    g.aim = null;
    g.cinematic(true);
    S.player.mode = 'still';
    for (const id in S.lights) { S.lights[id].lit = true; S.lights[id].beam = 1; }
    step(3, false);
    g.director.run(g.finale());
  };

  window.__shots = {
    storm: { seed: 'blue-oar-88', lit: 0, seconds: 5, bot: false,
      setup() {
        document.querySelector('.layer button').click();
        step(7, false);
      },
      cue: { 28: () => k.world.object.userData.strike(), 34: () => k.world.object.userData.strike() } },
    path: { seed: 'blue-oar-88', lit: 0, seconds: 4.6, bot: true,
      setup() {
        document.querySelector('.layer button').click();
        step(2, true);
        until(() => S.player.mode === 'walk' && !S.cinematic, 90);
        until(() => S.player.flame > 0.5, 60);
        const path = pathTo('strand');
        until(() => path.some((q, i) => i > 3 && Math.hypot(q.x - S.player.position.x, q.z - S.player.position.z) < 4), 40);
        step(1.5, true);
        return follow(5.6, 2.1, 0.8, 8, 52, 0.03);
      } },
    lamp: { seed: 'blue-oar-88', lit: 0, seconds: 4, bot: true,
      setup() {
        document.querySelector('.layer button').click();
        step(2, true);
        for (let i = 0; i < 9000 && !(S.lights.strand.lit > 0.02); i++) { window.__bot(1 / 30); k.input.script = script; k.step(1 / 30); }
        const { lamp, base } = light('strand');
        const start = 0.6;
        return (t, position, target) => {
          // It stays dark until the music says so.
          S.lights.strand.lit = Math.min(S.lights.strand.lit, Math.max(0, (t - 1.4) * 2.5));
          const a = start + t * 0.06;
          position.set(lamp.x + Math.sin(a) * 58, base.y + 9 + t * 0.6, lamp.z + Math.cos(a) * 58);
          position.y = Math.max(position.y, ground(position.x, position.z) + 2);
          target.set(lamp.x, lamp.y - 3, lamp.z);
          return 50;
        };
      } },
    heather: { seed: 'salt-petrel-3', lit: 2, seconds: 4, bot: true,
      setup() {
        begin();
        step(9.4, true); // by now Bosun has run past the camera and trots ahead
        return follow(5.2, 1.15, -1.5, 7, 50, 0.05);
      } },
    glide: { seed: 'salt-petrel-3', lit: 2, seconds: 4, bot: false,
      setup() {
        begin();
        const from = light('strand').lamp;
        const to = light('moor').lamp;
        // In from the sea, past the first two lights, with the mountain beside them.
        const yaw = Math.atan2(to.x - from.x, to.z - from.z) - 0.12;
        const x = from.x - Math.sin(yaw) * 20 + Math.cos(yaw) * 26;
        const z = from.z - Math.cos(yaw) * 20 - Math.sin(yaw) * 26;
        const player = k.game.player;
        player.hasWing = true;
        player.place(new Vector3(x, from.y, z), yaw);
        S.player.position.y = from.y + 26;
        player.leap(yaw, 15);
        k.input.script = null;
        step(1.2, false);
        return follow(6.5, 1.9, 1.5, 10, 62, 0.06);
      } },
    winds: { seed: 'salt-petrel-3', lit: 3, seconds: 4, bot: true,
      setup() {
        begin();
        // Off the cliff light and on towards the second spiral, with the shore beyond it.
        const { base } = k.game.risers.items[1];
        const away = () => Math.hypot(base.x - S.player.position.x, base.z - S.player.position.z);
        for (let i = 0; i < 6000 && !(S.player.mode === 'glide' && away() < 27); i++) { window.__bot(1 / 30); k.input.script = script; k.step(1 / 30); }
        return follow(6.2, 0.9, 1.7, 11, 62, 0.03);
      } },
    seabed: { seed: 'salt-petrel-3', lit: 3, seconds: 4, bot: true,
      setup() {
        begin();
        until(() => S.tide < -2 && S.player.mode === 'walk' && !S.cinematic, 260);
        step(6, true);
        return follow(6.4, 2.0, 1.2, 9, 56, 0.05);
      } },
    climb: { seed: 'salt-petrel-3', lit: 4, seconds: 5, bot: true,
      setup() {
        begin();
        step(4, true);
        const e = k.world.object.userData.climb.eye;
        const path = pathTo('summit');
        let i = 0;
        path.forEach((q, n) => { if (Math.hypot(q.x - e.x, q.z - e.z) < Math.hypot(path[i].x - e.x, path[i].z - e.z)) i = n; });
        const q = path[i - 7];
        place(q.x, q.z, -1.6);
        step(1.6, true);
        return follow(6, 2.2, 0.9, 9, 54, 0);
      } },
    beams: { seed: 'salt-petrel-3', lit: 4, seconds: 3.8, bot: false,
      setup() { finale(); step(9.6 + 2, false); } },
    whale: { seed: 'salt-petrel-3', lit: 4, seconds: 4.4, bot: false,
      setup() { finale(); step(19 + 1.2, false); } },
    birds: { seed: 'salt-petrel-3', lit: 4, seconds: 3.2, bot: false,
      setup() { finale(); step(28.5 + 3, false); } },
    sunrise: { seed: 'salt-petrel-3', lit: 4, seconds: 5, bot: false,
      setup() {
        finale();
        step(66, false);
        for (let i = 0; i < 40 && !k.game.whistled; i++) { k.input.press('whistle'); step(0.5, false); }
        until(() => S.dayTime < 0.9 && k.world.sky.sunDirection.y > 0.05, 60, false);
      } },
    // ---- Life on the island, for the second trailer.
    evening: { seed: 'wild-gannet-7', lit: 0, seconds: 4.5, bot: false, setup() { step(3, false); k.post.fade = 0; } },
    rainbow: { seed: 'tern-9', lit: 1, seconds: 4.2, bot: true,
      setup() {
        begin();
        step(55, true);
        k.game.weather.day = 0.7;
        for (let i = 0; i < 6; i++) { k.game.rainbow.wet = 1; step(1, true); }
        const s = k.world.sky.sunDirection, p = S.player.position, at = p.clone();
        return (t, position, target) => {
          k.game.rainbow.wet = 1;
          at.lerp(p, 0.3);
          const a = Math.atan2(-s.x, -s.z) + t * 0.02, sin = Math.sin(a), cos = Math.cos(a);
          position.set(at.x - sin * 4.6 - cos * 1.2, 0, at.z - cos * 4.6 + sin * 1.2);
          position.y = Math.max(at.y + 1.5, ground(position.x, position.z) + 0.6);
          target.set(at.x + cos * 0.6, at.y + 2.3, at.z - sin * 0.6);
          return 64;
        };
      } },
    session: { seed: 'wild-gannet-7', lit: 0, seconds: 3.2, bot: false, hands: true,
      setup() {
        const pub = door('pub');
        const { room } = pub.deps;
        // Up on the settle, with the fire and the band in front of her.
        pub.sit(room.seats[0]);
        step(3, false);
        const from = room.view(new Vector3()) ?? new Vector3();
        room.view(from);
        const c = room.band.position;
        return (t, position, target) => {
          position.copy(from).lerp(c, 0.05 + t * 0.045);
          position.y = from.y - 0.25 - t * 0.05;
          target.set(c.x, c.y + 0.75, c.z);
          return 52;
        };
      } },
    drum: { seed: 'wild-gannet-7', lit: 0, seconds: 3, bot: false,
      setup() {
        door('bodhran');
        const { position: c, yaw } = k.world.sites.cottage;
        const sin = Math.sin(yaw), cos = Math.cos(yaw), unit = 60 / 116 / 3;
        let last = -1;
        return (t, position, target) => {
          // Down up down, down up down, as the jig goes.
          const n = Math.floor(t / unit), { drum } = S.player;
          if (drum && n !== last) Object.assign(drum, { strokes: drum.strokes + 1, stick: n % 3 === 1 ? 2 : 1, force: n % 3 ? 0.55 : 0.95, joy: 1 });
          last = n;
          const side = -0.95 + t * 0.12;
          position.set(c.x + sin * 0.15 + cos * side, c.y + 1.12, c.z + cos * 0.15 - sin * side);
          target.set(c.x + sin * 1.7, c.y + 0.98, c.z + cos * 1.7);
          return 44;
        };
      } },
    cave: { seed: 'sedge-17', lit: 0, seconds: 3, bot: false, hands: true,
      setup() {
        door('cave');
        const { beach } = k.world.sites.cave, b = k.game.currach.afloat, to = beach.position;
        const row = () => {
          k.rig.yaw = Math.atan2(to.x - b.position.x, to.z - b.position.z);
          k.input.script = { x: 0, y: 1, run: false, jumpHeld: false, shield: false };
        };
        for (let i = 0; i < 30 * 90 && Math.hypot(b.position.x - to.x, b.position.z - to.z) > 18.5; i++) { row(); k.step(1 / 30); }
        const at = b.position.clone(), sin = Math.sin(beach.yaw), cos = Math.cos(beach.yaw);
        return (t, position, target) => {
          row();
          at.lerp(b.position, 0.3);
          // Over her shoulder and up, towards the old boat on the wall.
          const back = 5.8 - t * 0.35, side = 2.9 - t * 0.2;
          position.set(at.x - sin * back + cos * side, 2.4, at.z - cos * back - sin * side);
          target.set(at.x + sin * 4.6 + cos * 0.2, 1.45, at.z + cos * 4.6 - sin * 0.2);
          return 56;
        };
      } },
    race: { seed: 'wild-gannet-7', lit: 0, seconds: 3.7, bot: false, hands: true,
      setup() {
        const sport = door('race');
        const m = { x: 0, z: 0, yaw: 0 };
        const ride = () => {
          const pony = k.game.player.ride;
          let x = 0;
          if (pony && sport.phase === 'race') {
            sport.course.at(sport.s + 9, 1, m);
            const w = Math.atan2(m.x - pony.position.x, m.z - pony.position.z) - sport.yaw;
            x = Math.max(-1, Math.min(1, -Math.atan2(Math.sin(w), Math.cos(w)) * 2.2));
          }
          k.input.script = { x, y: 0.9, run: sport.course.bend(sport.s + 6) > 16 && sport.wind > 0.2, jumpHeld: false, shield: false };
        };
        // Home for the first time, past everybody who came to watch.
        for (let i = 0; i < 30 * 120 && !(sport.phase === 'race' && sport.s > sport.course.length - 34); i++) { ride(); k.step(1 / 30); }
        const p = S.player.position, at = p.clone();
        let yaw = sport.yaw, side = null;
        return (t, position, target) => {
          ride();
          at.lerp(p, 0.4);
          yaw += Math.atan2(Math.sin(sport.yaw - yaw), Math.cos(sport.yaw - yaw)) * 0.06;
          // Ahead of them on the far side from the crowd, looking back across.
          const far = Math.atan2(at.x - sport.heart.x, at.z - sport.heart.z), turn = Math.atan2(Math.sin(far - yaw), Math.cos(far - yaw));
          side ??= Math.sign(turn);
          const a = yaw + side * (0.62 + t * 0.12), d = 7.4;
          position.set(at.x + Math.sin(a) * d, 0, at.z + Math.cos(a) * d);
          position.y = Math.max(at.y - 0.1, ground(position.x, position.z) + 0.9);
          target.set(at.x - Math.sin(yaw) * 1.5, at.y + 0.5, at.z - Math.cos(yaw) * 1.5);
          return 46;
        };
      } },
    trial: { seed: 'wild-gannet-7', lit: 0, seconds: 3.7, bot: false, hands: true,
      setup() {
        const sport = door('trial');
        const gate = { x: 0, z: 36 };
        const herd = () => {
          const { flock: f, dog: d, judge } = sport;
          let o = null;
          if (sport.phase === 'ready') o = 'left';
          else if (judge.part !== 'outrun') {
            const want = Math.atan2(f.x - gate.x, f.z - (gate.z - 4)), e = want - Math.atan2(d.x - f.x, d.z - f.z), w = Math.atan2(Math.sin(e), Math.cos(e));
            o = Math.abs(w) > 0.35 ? ((w > 0 ? 'away' : 'come by') === sport.left ? 'left' : 'right') : 'up';
          }
          const now = { left: sport.left, right: sport.right, up: 'walk up' }[o];
          k.input.script = { x: 0, y: 0, run: false, jumpHeld: false, shield: false };
          if (o && now !== sport.work.order) sport.obey(o);
        };
        for (let i = 0; i < 30 * 70 && sport.flock.z > gate.z + 4.5; i++) { if (i % 15 === 0) herd(); k.step(1 / 30); }
        const { frame } = sport, at = new Vector3(), look = new Vector3();
        let n = 0;
        return (t, position, target) => {
          if (n++ % 12 === 0) herd();
          frame.world(gate.x - 4.4 + t * 0.4, gate.z - 8.5, at);
          position.set(at.x, ground(at.x, at.z) + 1.0, at.z);
          frame.world(sport.flock.x, sport.flock.z + 1.5, look);
          target.set(look.x, ground(look.x, look.z) + 0.9, look.z);
          return 40;
        };
      } },
    puca: { seed: 'sedge-17', lit: 0, seconds: 3.7, bot: false, hands: true,
      setup() {
        const sport = door('puca');
        let n = 0;
        const ride = () => {
          const { gallop, run } = sport;
          const next = run.lights.find((l) => l.s > gallop.s + 4) ?? { side: 0 };
          k.input.script = { x: Math.max(-1, Math.min(1, (next.side - gallop.side) * 0.35)), y: 1, run: true, jumpHeld: n++ % 45 < 12, shield: false };
        };
        for (let i = 0; i < 30 * 5; i++) { ride(); k.step(1 / 30); }
        const { horse } = sport, at = new Vector3().copy(horse.at);
        return (t, position, target) => {
          ride();
          at.lerp(horse.at, 0.5);
          // Alongside and a little ahead, low in the grass, falling back until the lights are in front of them.
          const a = horse.yaw + mix(1.15, 2.5, ease(Math.min(1, t / 3.5)));
          position.set(at.x + Math.sin(a) * 6.4, 0, at.z + Math.cos(a) * 6.4);
          position.y = Math.max(at.y + 0.9, ground(position.x, position.z) + 0.7);
          target.set(at.x + Math.sin(horse.yaw) * 1.2, at.y + 1.5, at.z + Math.cos(horse.yaw) * 1.2);
          return 46;
        };
      } },
    tomb: { seed: 'sedge-17', lit: 0, seconds: 4.2, bot: false, hands: true,
      setup() {
        door('race').stop();
        const { chamber, yaw } = k.world.sites.tomb;
        k.game.player.place(chamber.clone().setY(ground(chamber.x, chamber.z)), yaw);
        k.input.script = { x: 0, y: 0, run: false, jumpHeld: false, shield: false };
        step(1, false);
        k.input.press('use');
        // The light is halfway down the wall by now, with the words gone.
        for (let i = 0; i < 30 * 13.4; i++) k.step(1 / 30);
        document.querySelector('.say')?.remove();
      } },
    goal: { seed: 'wild-gannet-7', lit: 0, seconds: 3.9, bot: false, hands: true,
      setup() {
        const sport = door('pitch');
        sport.choose('football', 2);
        const hold = (useHeld) => { k.input.script = { x: 0, y: 0, run: false, jumpHeld: false, shield: false, useHeld }; };
        hold(false);
        for (let i = 0; i < 90; i++) k.step(1 / 60);
        // Into the corner. Bosun goes for it, and today he doesn't get there.
        sport.aim -= 0.24;
        Object.defineProperty(sport, 'save', { get: () => null, set() {} });
        hold(true);
        for (let i = 0; i < 44; i++) k.step(1 / 60);
        hold(false);
      } },
    dolphins: { seed: 'wild-gannet-7', lit: 0, seconds: 3.7, bot: false, hands: true,
      setup() {
        door('sea');
        const b = k.game.currach.afloat;
        const pod = Object.values(k.life.internals.wild).find((w) => w && w.pod && w.pod[0].p).pod;
        const deep = (a) => { for (let r = 6; r < 70; r += 6) if (ground(b.position.x + Math.sin(a) * r, b.position.z + Math.cos(a) * r) > -1.2) return false; return true; };
        const row = () => {
          const out = Math.atan2(b.position.x, b.position.z), far = Math.hypot(b.position.x, b.position.z);
          let a = out + (far < 520 ? 0.3 : 1.5);
          for (let j = 0; j < 20 && !deep(a); j++) a += (j % 2 ? 1 : -1) * (j + 1) * 0.2;
          k.rig.yaw = a;
          k.input.script = { x: 0, y: 1, run: true, jumpHeld: false, shield: false };
        };
        const near = () => pod.some((d) => d.p.y > 0.2 && Math.hypot(d.p.x - b.position.x, d.p.z - b.position.z) < 11);
        for (let i = 0; i < 30 * 400 && !(i > 600 && near()); i++) { row(); k.step(1 / 30); }
        for (let i = 0; i < 40; i++) { row(); k.step(1 / 30); }
        return (t, position, target) => {
          row();
          const a = b.yaw + 0.62 - t * 0.05;
          position.set(b.position.x + Math.sin(a) * 9.5, Math.max(b.position.y + 1.5, 1.2), b.position.z + Math.cos(a) * 9.5);
          target.set(b.position.x + Math.sin(b.yaw) * 1.4, b.position.y + 0.7, b.position.z + Math.cos(b.yaw) * 1.4);
          return 48;
        };
      } },
    // ---- Donegal, for the third.
    cliffs: { seed: 'gannet-5', lit: 0, seconds: 4.5, bot: false,
      async setup() {
        const { bunglass, summit } = await abroad('cliffs');
        const p = S.player.position.clone(), yaw = Math.atan2(summit.position.x - p.x, summit.position.z - p.z), sin = Math.sin(yaw), cos = Math.cos(yaw);
        S.player.yaw = bunglass.yaw;
        return (t, position, target) => {
          // Up from the heather behind them, until the whole wall of it is there.
          const up = ease(Math.min(1, t / 4.4));
          position.set(p.x - sin * mix(5.5, 10, up) + cos * 0.8, p.y + mix(1.1, 7.5, up), p.z - cos * mix(5.5, 10, up) - sin * 0.8);
          target.set(p.x + sin * 60, p.y + mix(10, 5, up), p.z + cos * 60);
          return 56;
        };
      } },
    summit: { seed: 'gannet-5', lit: 0, seconds: 4.2, bot: false,
      async setup() {
        const { summit } = await abroad('cliffs');
        const { x, z } = summit.position, out = Math.atan2(-60 - x, -1650 - z);
        place(x, z, out);
        step(2, false);
        const p = S.player.position.clone(), sin = Math.sin(out), cos = Math.cos(out);
        return (t, position, target) => {
          const side = mix(-2.6, -1.1, ease(t / 4.2));
          position.set(p.x - sin * 5.2 + cos * side, p.y + 2.5, p.z - cos * 5.2 - sin * side);
          target.set(p.x + sin * 40, p.y - 3.4, p.z + cos * 40);
          return 40;
        };
      } },
    window: { seed: 'gannet-5', lit: 0, seconds: 4, bot: false, week: [0, 12],
      async setup() {
        await day();
        for (let i = 0; i < 300 && !k.game.task?.at; i++) { step(0.3, false); await breathe(); }
        const at = k.game.task.at();
        k.game.stage.place(new Vector3(at.x + 1, ground(at.x + 1, at.z), at.z), 0);
        step(1, false);
        k.input.press('use');
        const lamp = k.game.offing.window.material;
        let lit = false;
        k.ctx.events.on('saga:beat', ({ of }) => { lit ||= of === 'lamp'; });
        for (let i = 0; i < 30 * 90 && !lit; i++) {
          if (i % 45 === 44) k.input.press('use');
          k.step(1 / 30);
        }
        document.querySelector('.say')?.remove();
        // It is lit when the music says so.
        const from = S.time;
        Object.defineProperty(lamp, 'opacity', { get: () => Math.min(1, Math.max(0, (S.time - from - 1.43) * 4)), set() {} });
      } },
    maghera: { seed: 'gannet-5', lit: 0, seconds: 3, bot: false, hands: true,
      async setup() {
        await abroad('maghera');
        // In by the mouth of it, or she would be set down on the hill above.
        for (const x of [-212, -232, -246, -258]) {
          k.game.stage.place(new Vector3(x, ground(x, -549), -549), 1.6);
          step(0.5, false);
        }
        k.life.placeDog(new Vector3(-255, ground(-255, -550.5), -550.5), 1.6);
        const walk = () => { k.rig.yaw = 1.5; k.input.script = { x: 0, y: 1, run: false, jumpHeld: false, shield: false }; };
        for (let i = 0; i < 40; i++) { walk(); k.step(1 / 30); }
        const at = S.player.position.clone();
        return (t, position, target) => {
          walk();
          at.lerp(S.player.position, 0.2);
          position.set(at.x - 5.2, at.y + 1.3, at.z - 0.9);
          target.set(at.x + 12, at.y + 1.9, at.z + 0.6);
          return 58;
        };
      } },
    bike: { seed: 'gannet-5', lit: 0, seconds: 3.7, bot: false, hands: true,
      async setup() {
        k.game.visitDoor('bike');
        still();
        for (let i = 0; i < 80 || !k.game.sport; i++) { for (let j = 0; j < 5; j++) k.step(1 / 30); await breathe(); }
        const { ride: r } = k.game.sport, { road } = r, ahead = { x: 0, y: 0, z: 0, yaw: 0 };
        const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
        const ride = () => {
          road.at(r.s + 8 + r.speed * 0.9, -1.05, ahead);
          const off = turn(Math.atan2(ahead.x - r.x, ahead.z - r.z) - r.yaw);
          road.at(r.s + 14 + r.speed * 1.6, 0, ahead);
          k.input.script = { x: Math.max(-1, Math.min(1, -off * 3)), y: 0, run: false, jumpHeld: false, shield: false, useHeld: Math.abs(turn(ahead.yaw - r.yaw)) > 0.55 && r.speed > 5.5 };
        };
        for (let i = 0; i < 30 * 200 && r.s < 905; i++) { ride(); k.step(1 / 30); }
        const at = new Vector3(r.x, 0, r.z);
        return (t, position, target) => {
          ride();
          at.x += (r.x - at.x) * 0.4;
          at.z += (r.z - at.z) * 0.4;
          // Beside her and close to the road, dropping back until the houses and the sea are ahead.
          const a = r.yaw + mix(1.9, 2.75, ease(Math.min(1, t / 3.4)));
          position.set(at.x + Math.sin(a) * 5, 0, at.z + Math.cos(a) * 5);
          position.y = Math.max(ground(at.x, at.z) + 1.1, ground(position.x, position.z) + 0.6);
          target.set(at.x + Math.sin(r.yaw) * 3, ground(at.x, at.z) + 1.35, at.z + Math.cos(r.yaw) * 3);
          return 54;
        };
      } },
    // Saturday's gale, as the game itself shows it: out on the water with the lightning, and then Nóra beside the lamp.
    gale: { seed: 'gannet-5', lit: 0, seconds: 2.4, bot: false, week: [8, 2],
      async setup() { await shown('sea'); step(1.1, false); } },
    nora: { seed: 'gannet-5', lit: 0, seconds: 2.5, bot: false, week: [8, 2],
      async setup() {
        await shown('nora');
        // On to where she stops telling it as a story.
        for (let i = 0; i < 900 && !/I do know why/.test(document.querySelector('.say').textContent); i++) { step(1 / 30, false); if (i % 30 === 29) await breathe(); }
        step(0.9, false);
      } },
    talk: { seed: 'gannet-5', lit: 0, seconds: 2.4, bot: false, week: [1, 1],
      async setup() {
        await day();
        const { position: p, yaw } = k.life.people.list.find((o) => o.id === 'nora');
        k.game.stage.place(new Vector3(p.x + Math.sin(yaw) * 1.7, p.y, p.z + Math.cos(yaw) * 1.7), yaw + Math.PI);
        step(1, false);
        k.input.press('use');
        // The game's own camera for two people talking, with her on Nóra's first words.
        step(5.5, false);
      } },
  };

  /* ------------------------------------------------------------ the murder */

  const v = (x, y, z) => new Vector3(x, y, z);
  /** How far into Thursday's dead man's field, and across it, as a place in the world. */
  const field = (across, up, high = 0) => {
    const f = k.world.sites.farField;
    const x = f.body.x + Math.sin(f.lie) * across + Math.sin(f.yaw + Math.PI) * -up;
    const z = f.body.z + Math.cos(f.lie) * across + Math.cos(f.yaw + Math.PI) * -up;
    return v(x, ground(x, z) + high, z);
  };
  /** Over the island with four men after her, by the way the arrow tells. */
  const run = (hide = true) => {
    const h = k.chase.hunt;
    const p = S.player.position;
    const g = k.chase.guide();
    if (!h || !g) return still();
    const near = h.guards.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 24);
    const to = Math.atan2(g.next.x - p.x, g.next.z - p.z) - k.rig.yaw;
    k.rig.yaw += Math.atan2(Math.sin(to), Math.cos(to)) * 0.1;
    k.input.script = { x: 0, y: 1, run: !near || h.chased || !hide, jumpHeld: false, shield: hide && near && !h.chased };
  };
  /** Holds on to the cell door for as long as he can be heard. */
  const lift = () => { k.input.script = { x: 0, y: 0, run: false, jumpHeld: false, shield: false, useHeld: S.snore > 0.02 }; };
  /** From the cell, on towards the pier, until something is so. */
  const out = async (there) => {
    await day();
    for (let i = 0; i < 6000 && !there(); i++) {
      if (!S.cinematic && i % 30 === 0) k.input.press('use');
      lift();
      k.step(1 / 30);
      if (i % 200 === 0) await breathe();
    }
  };
  const chase = async () => {
    await day();
    for (let i = 0; i < 300 && (k.chase.state !== 'running' || S.cinematic); i++) k.step(1 / 30);
  };
  /** Puts one of the four somewhere, looking one way. */
  const guard = (i, x, z, yaw, mind) => {
    const g = k.chase.hunt.guards[i];
    Object.assign(g, { x, z, y: ground(x, z), yaw, torch: yaw });
    if (mind) g.mind = mind;
    return g;
  };

  Object.assign(window.__shots, {
    // Monday night, up the hill after somebody's lantern.
    // The last picture, under the title: the lantern far off over the dark fields, and nobody's face.
    cend: { seed: 'heron-3', lit: 0, seconds: 7.6, bot: false, hands: true, week: [1, 7], tick: () => window.__shots.clantern.tick(),
      async setup() {
        await window.__shots.clantern.setup();
        for (let i = 0; i < 3000 && k.follow.along < 75; i++) { this.tick(); k.step(1 / 30); }
        const l = k.follow.target;
        const y = k.follow.yaw ?? 0;
        const at = v(l.x - Math.sin(y + 0.5) * 24, 0, l.z - Math.cos(y + 0.5) * 24);
        at.y = ground(at.x, at.z) + 2.6;
        return (t, position, target) => {
          position.copy(at);
          position.y += t * 0.14;
          target.set(l.x, l.y + 4.2, l.z);
          return 40;
        };
      } },
    clantern: { seed: 'heron-3', lit: 0, seconds: 4, bot: false, hands: true, week: [1, 7],
      tick() {
        const f = k.follow;
        const p = S.player.position;
        const gone = Math.hypot(p.x - f.target.x, p.z - f.target.z);
        const at = new Vector3();
        let best = 0;
        let near = Infinity;
        for (let s = 0; s <= f.length; s += 3) {
          f.point(s, at);
          const d = Math.hypot(at.x - p.x, at.z - p.z);
          if (d < near) [near, best] = [d, s];
        }
        f.point(Math.min(best + 5, f.length), at);
        k.rig.yaw = Math.atan2(at.x - p.x, at.z - p.z);
        k.input.script = { x: 0, y: f.mind === 'walk' && gone > 18 ? 1 : 0, run: false, jumpHeld: false, shield: f.mind !== 'walk' };
      },
      async setup() {
        await day();
        for (let i = 0; i < 600 && (k.follow.state !== 'running' || S.cinematic); i++) k.step(1 / 30);
        for (let i = 0; i < 3000 && k.follow.along < 35; i++) { this.tick(); k.step(1 / 30); }
        const to = new Vector3();
        return (t, position, target) => {
          const p = S.player.position;
          to.copy(k.follow.target);
          const a = Math.atan2(to.x - p.x, to.z - p.z);
          const [x, z] = [Math.sin(a), Math.cos(a)];
          position.set(p.x - x * 2.7 - z * 1.3, 0, p.z - z * 2.7 + x * 1.3);
          position.y = Math.max(ground(position.x, position.z), p.y) + 1.2;
          target.set(p.x + (to.x - p.x) * 0.6, p.y + (to.y - p.y) * 0.6 + 0.9, p.z + (to.z - p.z) * 0.6);
          return 34;
        };
      } },
    cbody: { seed: 'heron-3', lit: 0, seconds: 3, bot: false, week: [4, 2],
      async setup() {
        await day();
        k.game.stage.place(field(6, 12), 0); // far enough off to be out of the picture, and near enough that he is drawn
        step(1, false);
        const at = field(2.7, -2.5, 0.75);
        const to = field(0.05, 0.1, 0.25);
        return (t, position, target) => { position.lerpVectors(at, to, 0.04 + t * 0.05); target.copy(to); return 36; };
      } },
    cled: { seed: 'heron-3', lit: 0, seconds: 3, bot: false, week: [4, 4],
      async setup() {
        await day();
        const at = field(0.5, 4);
        k.game.director.stopAll();
        k.game.stage.place(at, 0);
        k.game.cinematic(true);
        k.game.director.run(k.saga.ledAway());
        step(2.4, false);
      } },
    ctable: { seed: 'heron-3', lit: 0, seconds: 3, bot: false, week: [4, 5],
      async setup() {
        await day();
        for (let i = 0; i < 2400 && S.lockup !== 'room'; i++) k.step(1 / 30);
        step(3, false);
        const s = k.life.people.everybody.find((q) => q.id === 'sergeant').position.clone();
        const h = S.player.position.clone();
        const d = h.clone().sub(s).setY(0).normalize();
        return (t, position, target) => {
          position.set(s.x - d.x * 0.62 - d.z * 0.42, s.y + 1.5, s.z - d.z * 0.62 + d.x * 0.42).addScaledVector(d, t * 0.06);
          target.copy(h).setY(h.y + 1.16);
          return 33 - t * 0.6;
        };
      } },
    ccell: { seed: 'heron-3', lit: 0, seconds: 3.5, bot: false, week: [5, 1],
      async setup() {
        await day();
        const l = k.world.sites.lockup;
        const p = S.player.position;
        const from = l.wall.clone().setY(p.y + 1.35);
        const c = l.cell.position;
        const [wx, wz] = [l.window.x - c.x, l.window.z - c.z];
        const far = Math.hypot(wx, wz);
        k.game.stage.place(v(c.x + (wx / far) * (far - 0.75) - 0.25, p.y, c.z + (wz / far) * (far - 0.75)), Math.atan2(wx, wz));
        const y = p.y;
        return (t, position, target) => {
          position.set(c.x - (wx / far) * 0.55, y + 1.5, c.z - (wz / far) * 0.55);
          const u = ease(Math.min(1, t / 3.2));
          target.copy(from).lerp(v(l.window.x, y + 1.62, l.window.z), u);
          return 48;
        };
      } },
    // The cell door comes up off its hinge while he snores, and then he opens his eyes.
    cslip: { seed: 'heron-3', lit: 0, seconds: 4, bot: false, hands: true, week: [5, 6], tick: lift,
      async setup() {
        await out(() => Number(document.querySelector('.grip')?.style.getPropertyValue('--k')) > 0.6);
      } },
    cwake: { seed: 'heron-3', lit: 0, seconds: 3, bot: false, hands: true, week: [5, 6], tick: lift,
      async setup() {
        let woke = false;
        k.ctx.events.on('saga:beat', ({ of }) => { woke ||= of === 'wakes'; });
        await out(() => woke);
      } },
    // One of them on the wall that she is behind.
    cwall: { seed: 'heron-3', lit: 0, seconds: 4, bot: false, hands: true, week: [5, 8], tick: still,
      async setup() {
        let there = false;
        k.ctx.events.on('chase:turn', ({ of }) => { there ||= of === 'stir'; });
        await chase();
        const { hunt, wall } = k.chase;
        const r = hunt.at(wall.along - 5);
        k.game.stage.place(new Vector3(r.x, ground(r.x, r.z), r.z), 0);
        for (let i = 0; i < 1500 && !there; i++) k.step(1 / 30);
      } },
    cbeam: { seed: 'heron-3', lit: 0, seconds: 4, bot: false, hands: true, week: [5, 8], tick: run,
      async setup() {
        await chase();
        for (let i = 0; i < 1500 && !k.chase.hunt.chased; i++) { run(); k.step(1 / 30); }
        for (let i = 0; i < 12; i++) { run(); k.step(1 / 30); }
        return follow(5, 1.9, 0.9, 7, 50, 0.02);
      } },
    ctorch: { seed: 'heron-3', lit: 0, seconds: 2, bot: false, hands: true, week: [5, 8], tick: still,
      async setup() {
        await chase();
        step(4, false);
        const g = k.chase.hunt.guards[0];
        return (t, position, target) => {
          const a = g.torch + 0.16;
          position.set(g.x + Math.sin(a) * 6.5, 0, g.z + Math.cos(a) * 6.5);
          position.y = Math.max(ground(position.x, position.z) + 0.7, g.y + 1.2);
          target.set(g.x, g.y + 1.35, g.z);
          return 40;
        };
      } },
    cgrass: { seed: 'heron-3', lit: 0, seconds: 2.5, bot: false, hands: true, week: [5, 8],
      tick() { k.input.script = { x: 0, y: 0, run: false, jumpHeld: false, shield: true }; },
      async setup() {
        await chase();
        const h = k.chase.hunt;
        const p = S.player.position;
        const c = [...h.clumps].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[1];
        const yaw = Math.atan2(c.x - p.x, c.z - p.z);
        k.game.stage.place(v(c.x, ground(c.x, c.z), c.z), yaw);
        for (let i = 0; i < 30; i++) { this.tick(); k.step(1 / 30); }
        const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
        guard(0, c.x - fx * 6 + fz * 4.5, c.z - fz * 6 - fx * 4.5, Math.atan2(-fz, fx), 'search');
        return (t, position, target) => {
          position.set(c.x + fx * 1.9 + fz * 0.6, 0, c.z + fz * 1.9 - fx * 0.6);
          position.y = ground(position.x, position.z) + 1.45;
          target.set(c.x - fx * 0.6, ground(c.x, c.z) + 0.95, c.z - fz * 0.6);
          return 44;
        };
      } },
    crun: { seed: 'gannet-5', lit: 0, seconds: 2.5, bot: false, hands: true, week: [5, 12], tick: () => run(false),
      async setup() {
        await chase();
        for (let i = 0; i < 100; i++) { run(false); k.step(1 / 30); }
        const p = S.player.position;
        const a = S.player.yaw;
        [[5, -1.6], [6.5, 1.8], [8.5, -3.6], [9.5, 0.4]].forEach(([back, side], i) =>
          guard(i, p.x - Math.sin(a) * back + Math.cos(a) * side, p.z - Math.cos(a) * back - Math.sin(a) * side, a, 'run'));
        for (let i = 0; i < 10; i++) { run(false); k.step(1 / 30); }
        return (t, position, target) => {
          const y = S.player.yaw + 0.22;
          position.set(p.x + Math.sin(y) * 4.4, 0, p.z + Math.cos(y) * 4.4);
          position.y = Math.max(ground(position.x, position.z) + 0.6, p.y + 1.05);
          target.set(p.x, p.y + 1.25, p.z);
          return 46;
        };
      } },
    ccaught: { seed: 'heron-3', lit: 0, seconds: 2, bot: false, hands: true, week: [5, 8], tick: still,
      async setup() {
        await chase();
        for (let i = 0; i < 1500 && k.chase.state !== 'caught'; i++) { run(); k.step(1 / 30); }
        still();
        for (let i = 0; i < 18; i++) k.step(1 / 30);
      } },
    cpier: { seed: 'heron-3', lit: 0, seconds: 3, bot: false, week: [5, 16],
      async setup() {
        await day();
        const him = k.life.people.everybody.find((q) => q.id === 'condy');
        const c = him.position;
        const p = S.player.position;
        k.game.stage.place(v(c.x + (p.x - c.x) * 0.2, c.y, c.z + (p.z - c.z) * 0.2), 0);
        step(14, false);
        return (t, position, target) => {
          const a = him.yaw + 0.55 - t * 0.06;
          position.set(c.x + Math.sin(a) * (2.3 - t * 0.12), c.y + 1.62, c.z + Math.cos(a) * (2.3 - t * 0.12));
          target.set(c.x, c.y + 1.5, c.z);
          return 40;
        };
      } },
    cboat: { seed: 'salt-petrel-3', lit: 0, seconds: 7.6, bot: false, week: [5, 16],
      async setup() {
        await day();
        const at = k.game.task?.at();
        if (at) k.game.stage.place(v(at.x + 1.5, ground(at.x + 1.5, at.z + 1), at.z + 1), 0);
        step(8, false);
        const s = k.saga;
        const accuse = s.chapters.find((c) => c.id === 'run').steps.find((x) => x.do === 'accuse');
        k.game.director.stopAll();
        k.game.cinematic(true);
        k.game.director.run(s.getaway('condy', accuse.confess.slice(accuse.confess.findIndex((l) => l.who === 'Tadhg'))));
        const boat = k.world.object.userData.condy;
        for (let i = 0; i < 900 && !boat.held; i++) k.step(1 / 30);
        step(1.4, false);
      } },
  });

  /** Runs a step of the week on until one of its moments, and then `after` seconds more. */
  const beat = async (kind, of, after = 0) => {
    let there = false;
    const off = k.ctx.events.on(kind, (e) => { there ||= !of || e.of === of; });
    document.querySelector('[data-a=week]').click();
    still();
    for (let i = 0; i < 6000 && !there; i++) {
      // Words are read by pressing on, and a walk is taken as walked.
      if (i % 45 === 0) {
        const at = k.game.task?.at?.();
        const p = S.player.position;
        if (at && !there && Math.hypot(at.x - p.x, at.z - p.z) > 2.6) k.game.stage.place(v(at.x + 1.8, ground(at.x + 1.8, at.z + 0.8), at.z + 0.8), Math.PI);
        k.input.press('use');
      }
      k.step(1 / 30);
      if (i % 10 === 9) await breathe();
    }
    off();
    for (let i = 0; i < after * 30; i++) k.step(1 / 30);
    return there;
  };

  Object.assign(window.__shots, {
    // The last night: the band, and then the faces round it.
    band: { seed: 'gannet-5', lit: 0, seconds: 3, bot: false, week: [9, 11], async setup() { await beat('ending:round', null, 0.6); } },
    faces: { seed: 'gannet-5', lit: 0, seconds: 4.4, bot: false, week: [9, 11], async setup() { await beat('ending:round', null, 18.5); } },
    // Friday night: up on the black horse, and he rears under the northern lights.
    horse: { seed: 'sedge-17', lit: 0, seconds: 3.4, bot: false, week: [7, 8],
      async setup() {
        await day();
        const sport = k.game.pastimes.find((p) => p.id === 'puca').sport;
        for (let i = 0; i < 30 * 90 && !(sport.horse?.rear > 0); i++) {
          const at = k.game.task?.at?.();
          const p = S.player.position;
          if (i % 45 === 0 && !S.cinematic) {
            if (at && Math.hypot(at.x - p.x, at.z - p.z) > 2.6) k.game.stage.place(v(at.x + 1.6, ground(at.x + 1.6, at.z), at.z), -Math.PI / 2);
            k.input.press('use');
          }
          k.step(1 / 30);
          if (i % 10 === 9) await breathe();
        }
      } },
    // Saturday: the harbour lamp catches, with the two of them under it.
    harbour: { seed: 'gannet-5', lit: 0, seconds: 2.4, bot: false, week: [8, 4], async setup() { await beat('saga:beat', 'strike', 2.6); } },
    // The morning after it all: her own door, and the whistle.
    home: { seed: 'gannet-5', lit: 0, seconds: 4.7, bot: false, week: [9, 12], async setup() { await beat('saga:shot', 'door'); } },
  });

  /** Gets one shot ready. Afterwards each __frame(i) moves the game on by one frame and draws it. */
  window.__roll = async (name, fps = 24) => {
    const shot = window.__shots[name];
    // The run-up takes thousands of steps. Nothing is drawn meanwhile, which matters without a graphics card.
    const { render } = k.renderer;
    k.renderer.render = () => {};
    const camera = await shot.setup();
    k.renderer.render = render;
    // A jump in the weather makes the sky repaint its clouds in one go.
    for (const jump of [0.3, -0.3]) {
      S.storm += jump;
      k.world.update(1e-4, S);
    }
    if (camera) k.rig.play(camera, 0);
    k.rig.update(1 / 60, k.input);
    const half = 1 / fps / 2;
    let frame = 0;
    window.__frame = () => {
      shot.cue?.[frame++]?.();
      for (let n = 0; n < 2; n++) {
        if (shot.bot) { window.__bot(half); k.input.script = script; } else if (!shot.hands) k.input.script = null;
        shot.tick?.();
        k.step(half);
      }
      k.draw(1 / fps);
    };
    return Math.round(shot.seconds * fps);
  };
})();
