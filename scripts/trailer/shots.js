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
    lamp: { seed: 'blue-oar-88', lit: 0, seconds: 3.4, bot: true,
      setup() {
        document.querySelector('.layer button').click();
        step(2, true);
        for (let i = 0; i < 9000 && !(S.lights.strand.lit > 0.02); i++) { window.__bot(1 / 30); k.input.script = script; k.step(1 / 30); }
        const { lamp, base } = light('strand');
        const start = 0.6;
        return (t, position, target) => {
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
  };

  /** Gets one shot ready. Afterwards each __frame(i) moves the game on by one frame and draws it. */
  window.__roll = (name, fps = 24) => {
    const shot = window.__shots[name];
    // The run-up takes thousands of steps. Nothing is drawn meanwhile, which matters without a graphics card.
    const { render } = k.renderer;
    k.renderer.render = () => {};
    const camera = shot.setup();
    k.renderer.render = render;
    // A jump in the weather makes the sky repaint its clouds in one go.
    for (const jump of [0.3, -0.3]) {
      S.storm += jump;
      k.world.update(1e-4, S);
    }
    if (camera) k.rig.play(camera, 0);
    k.rig.update(1 / 60);
    const half = 1 / fps / 2;
    let frame = 0;
    window.__frame = () => {
      shot.cue?.[frame++]?.();
      for (let n = 0; n < 2; n++) {
        if (shot.bot) { window.__bot(half); k.input.script = script; } else k.input.script = null;
        k.step(half);
      }
      k.draw(1 / fps);
    };
    return Math.round(shot.seconds * fps);
  };
})();
