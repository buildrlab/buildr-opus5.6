/* Runs inside the page: plays Skerrylight the way a person would, from the beach to the last card. */
(() => {
  const k = window.__sk;
  const { state, world, game, input, ui } = k;
  const points = [];
  const links = [];
  for (const path of world.sites.paths) {
    let before = -1;
    for (const p of path.points) {
      points.push(p);
      links.push([]);
      const i = points.length - 1;
      if (before >= 0) {
        links[i].push(before);
        links[before].push(i);
      }
      before = i;
    }
  }
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  for (let i = 0; i < points.length; i++) {
    for (let j = 0; j < i; j++) {
      if (flat(points[i], points[j]) < 7 && Math.abs(points[i].y - points[j].y) < flat(points[i], points[j]) * 0.5) {
        links[i].push(j);
        links[j].push(i);
      }
    }
  }
  // Points the player failed to walk to are tried again only once everything nearer has failed too.
  const shunned = new Map();
  const far = (p, i) => flat(p, points[i]) + (shunned.get(i) ?? 0);
  const nearest = (p) => points.reduce((b, _, i) => (far(p, i) < far(p, b) ? i : b), 0);

  function route(from, to) {
    const a = nearest(from);
    const b = nearest(to);
    const cost = new Array(points.length).fill(Infinity);
    const prev = new Array(points.length).fill(-1);
    const open = new Set([a]);
    cost[a] = 0;
    while (open.size) {
      let i = -1;
      for (const j of open) if (i < 0 || cost[j] < cost[i]) i = j;
      open.delete(i);
      if (i === b) break;
      for (const j of links[i]) {
        const c = cost[i] + flat(points[i], points[j]) + 0.01;
        if (c < cost[j]) {
          cost[j] = c;
          prev[j] = i;
          open.add(j);
        }
      }
    }
    const out = [];
    for (let i = b; i >= 0; i = prev[i]) out.unshift(points[i]);
    out.push(to);
    return out;
  }

  const script = { x: 0, y: 0, run: false, jumpHeld: false, shield: false };
  input.script = script;
  let plan = [];
  let planFor = null;
  let stuck = 0;
  let last = { x: 0, z: 0 };
  let mark = { x: 0, z: 0 };
  let since = 0;
  let rung = 0;
  let wait = 0;
  k.ctx.events.on('chime:rung', (e) => (rung = e.correct ? rung + 1 : 0));

  function head(to) {
    k.rig.yaw = Math.atan2(to.x - state.player.position.x, to.z - state.player.position.z);
    script.x = 0;
    script.y = 1;
  }

  window.__bot = function bot(dt) {
    const p = state.player;
    Object.assign(script, { x: 0, y: 0, run: false, jumpHeld: false, shield: false });
    wait -= dt;
    if (ui.reading) {
      if (wait <= 0) { input.press('confirm'); wait = 0.3; }
      return;
    }
    const hint = ui.hintNow;
    if ((hint === 'leap' || hint === 'whistle' || hint === 'gap') && wait <= 0) {
      input.press(hint === 'leap' ? 'jump' : 'whistle');
      wait = 1;
      return;
    }
    if (game.aim) {
      const from = game.aim.site;
      const order = world.sites.lighthouses;
      const to = from.id === 'summit'
        ? order.slice(0, 4).find((l) => !game.locked.has(l.id))
        : order[order.indexOf(from) + 1];
      if (to) {
        game.aim.wantYaw = Math.atan2(to.lamp.x - from.lamp.x, to.lamp.z - from.lamp.z);
        game.aim.wantPitch = Math.atan2(to.lamp.y - from.lamp.y, flat(to.lamp, from.lamp));
      }
      return;
    }
    if (state.cinematic || !game.started || !game.player.enabled) return;
    if (p.mode === 'glide') {
      const to = game.goal ?? world.sites.lighthouses[Math.min(4, state.lit)].position;
      let off = (Math.atan2(to.x - p.position.x, to.z - p.position.z) - p.yaw) % (Math.PI * 2);
      if (off > Math.PI) off -= Math.PI * 2;
      if (off < -Math.PI) off += Math.PI * 2;
      script.x = Math.max(-1, Math.min(1, -off * 2));
      const steep = (p.position.y - to.y) / Math.max(1, flat(to, p.position));
      script.y = steep > 0.35 ? 1 : 0;
      planFor = null;
      return;
    }
    script.shield = state.gust * (1 - state.shelter) > 0.25 && p.flame > 0;
    const label = ui.promptNow;
    if (label && !/^Pet|^Read/.test(label) && !/Ring/.test(label) && wait <= 0) {
      input.press('use');
      wait = 0.6;
    }
    if (hint === 'chimes') {
      const stone = world.sites.chimes[game.tune[Math.min(3, rung)]];
      if (flat(stone.position, p.position) > 1) head(stone.position);
      else if (!game.chimeSong && /Ring/.test(label ?? '') && wait <= 0) { input.press('use'); wait = 1; }
      return;
    }
    let goal = game.goal;
    if (p.flame <= 0 && game.flameWasOut) goal = game.nearestFire() ?? goal;
    if (!goal) return;
    const cliff = world.sites.lighthouses[2];
    if (goal === cliff.position && flat(p.position, cliff.position) > 40) {
      const edge = world.sites.launch.position;
      if (flat(p.position, edge) < 2.5 || p.offEdge) {
        p.offEdge = true;
        head(cliff.position);
        script.run = true;
        script.jumpHeld = true;
        if (!p.grounded && wait <= 0) { input.press('jump'); wait = 0.2; }
        return;
      }
      goal = edge;
    }
    p.offEdge = false;
    if (planFor !== goal || !plan.length) {
      plan = route(p.position, goal);
      planFor = goal;
    }
    while (plan.length > 1 && flat(plan[0], p.position) < 2.4) plan.shift();
    if (plan.length === 1 && flat(plan[0], p.position) < 1.2) return;
    head(plan[0]);
    script.run = flat(plan[0], p.position) > 3;
    stuck = Math.hypot(p.position.x - last.x, p.position.z - last.z) < 0.4 * dt ? stuck + dt : 0;
    last = { x: p.position.x, z: p.position.z };
    // Going nowhere over a longer stretch counts as well: sliding down and climbing again.
    if ((since += dt) > 9) {
      if (Math.hypot(p.position.x - mark.x, p.position.z - mark.z) < 5) stuck = 5;
      mark = { x: p.position.x, z: p.position.z };
      since = 0;
    }
    if (stuck > 1.5) {
      input.press('jump');
      script.x = Math.sin(state.time) > 0 ? 0.8 : -0.8;
      if (stuck > 4) {
        const i = points.indexOf(plan[0]);
        for (let j = 0; j < points.length; j++) if (i >= 0 && flat(points[i], points[j]) < 14) shunned.set(j, (shunned.get(j) ?? 0) + 40);
        planFor = null;
        stuck = 0;
      }
    }
  };
})();
