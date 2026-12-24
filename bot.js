/* Runs inside the page: plays Skerrylight the way a person would, from the beach to the last card. */
(() => {
  const k = window.__sk;
  const { state, world, game, input, ui } = k;
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  // A walking map of the whole island, 4 m to a square: where can a person get to on foot?
  const CELL = 4;
  const N = 330;
  const HALF = (N * CELL) / 2;
  const heights = new Float32Array(N * N);
  const blocked = new Uint8Array(N * N);
  const centre = (i) => -HALF + (i + 0.5) * CELL;
  const cell = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + HALF) / CELL)));
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = centre(i);
      const z = centre(j);
      heights[j * N + i] = world.heightAt(x, z);
      const y = heights[j * N + i];
      for (const [dx, dz] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) {
        if (game.colliders.blocks(x + dx, y + 0.8, z + dz, 0.3)) blocked[j * N + i] = 1;
      }
    }
  }
  const onPath = new Uint8Array(N * N);
  for (const path of world.sites.paths) for (const p of path.points) onPath[cell(p.z) * N + cell(p.x)] = 1;

  function route(from, to) {
    const a = cell(from.z) * N + cell(from.x);
    const b = cell(to.z) * N + cell(to.x);
    const cost = new Float64Array(N * N).fill(Infinity);
    const prev = new Int32Array(N * N).fill(-1);
    const heap = [[0, a]];
    cost[a] = 0;
    const push = (item) => {
      let i = heap.push(item) - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heap[up][0] <= heap[i][0]) break;
        [heap[up], heap[i]] = [heap[i], heap[up]];
        i = up;
      }
    };
    const pop = () => {
      const top = heap[0];
      const end = heap.pop();
      if (heap.length) {
        heap[0] = end;
        for (let i = 0; ;) {
          let c = i * 2 + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c += 1;
          if (heap[c][0] >= heap[i][0]) break;
          [heap[c], heap[i]] = [heap[i], heap[c]];
          i = c;
        }
      }
      return top;
    };
    while (heap.length) {
      const [c, k] = pop();
      if (k === b) break;
      if (c > cost[k]) continue;
      const i = k % N;
      const j = (k - i) / N;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const x = i + di;
          const z = j + dj;
          if (x < 0 || z < 0 || x >= N || z >= N) continue;
          const n = z * N + x;
          const run = Math.hypot(di, dj) * CELL;
          const slope = (heights[n] - heights[k]) / run;
          if (slope > 0.72 || slope < -1.1 || (blocked[n] && n !== b) || heights[n] < state.tide - 0.9) continue;
          const next = c + run * (onPath[n] ? 0.6 : 1 + Math.abs(slope) * 2 + (shunned.get(n) ?? 0));
          if (next < cost[n]) {
            cost[n] = next;
            prev[n] = k;
            push([next, n]);
          }
        }
      }
    }
    if (cost[b] === Infinity) window.__noWay = `${Math.round(from.x)},${Math.round(from.z)} to ${Math.round(to.x)},${Math.round(to.z)}`;
    const out = [];
    for (let k = b; k >= 0; k = prev[k]) out.unshift({ x: centre(k % N), z: centre(Math.floor(k / N)) });
    out.shift();
    out.pop();
    out.push(to);
    return out;
  }

  /** Squares the player failed to cross cost more the next time. */
  const shunned = new Map();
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
  let alone = 0;
  const lead = new k.THREE.Vector3();
  k.ctx.events.on('chime:rung', (e) => (rung = e.correct ? rung + 1 : 0));

  function head(to) {
    k.rig.yaw = Math.atan2(to.x - state.player.position.x, to.z - state.player.position.z);
    script.x = 0;
    script.y = 1;
  }

  let visit = 0;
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
    game.risers.items.forEach((r, i) => { if (flat(r.base, p.position) < 9) window.__bot.rode = i + 1; });
    if (p.mode === 'glide') {
      const overEdge = p.offEdge ? world.sites.lighthouses[2].position : null;
      // On the long way round, from one rising wind to the next.
      const round = state.lit === 3 ? game.risers.items.find((r, i) => i > (window.__bot.rode ?? 0) - 1)?.base : null;
      const to = overEdge ?? round ?? game.goal ?? world.sites.lighthouses[Math.min(4, state.lit)].position;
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
    // On the pitch: go in once, stand a while, and walk away again.
    if (game.sport?.active) {
      if ((visit += dt) > 4) game.sport.stop();
      return;
    }
    // A pony will not go over the cliff, so she stays off them there.
    const brink = label === 'Ride the pony' && state.lit === 2 && game.respawn;
    if (label && !brink && !(visit > 4 && /^Kick|^Take up|^Race|^Bowl|^Run|^Go in/.test(label)) && !/^Bowl|^Pet|^Read|^Kick a|^Take up|^Take the currach/.test(label) && !/Ring/.test(label) && wait <= 0) {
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
    const edge = world.sites.launch.position;
    if (state.lit === 2 && goal === edge && game.respawn) {
      if (flat(p.position, edge) < 2.5 || p.offEdge) {
        p.offEdge = true;
        head(cliff.position);
        script.run = true;
        script.jumpHeld = true;
        if (!p.grounded && wait <= 0) { input.press('jump'); wait = 0.2; }
        return;
      }
    }
    p.offEdge = false;
    // Go where Bosun would take them, as long as that works.
    alone -= dt;
    const flow = k.life.internals.mind.flow;
    if (alone <= 0 && flow?.finished && Math.hypot(flow.goal.x - goal.x, flow.goal.z - goal.z) < 3 && flat(goal, p.position) > 6
      && flow.along(p.position.x, p.position.z, 4, lead)) {
      planFor = null;
      head(lead);
      script.run = true;
    } else if (planFor !== goal || !plan.length) {
      plan = route(p.position, goal);
      planFor = goal;
    }
    if (planFor) {
    while (plan.length > 1 && flat(plan[0], p.position) < 2.4) plan.shift();
    if (plan.length === 1 && flat(plan[0], p.position) < 1.2) return;
    head(plan[0]);
    script.run = flat(plan[0], p.position) > 3;
    }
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
        for (const dj of [-1, 0, 1]) for (const di of [-1, 0, 1]) {
          const n = (cell(p.position.z) + dj) * N + cell(p.position.x) + di;
          shunned.set(n, (shunned.get(n) ?? 0) + 6);
        }
        window.__bot.stuck = (window.__bot.stuck ?? 0) + 1;
        planFor = null;
        alone = alone > -30 ? 25 : 0;
        stuck = 0;
      }
    }
  };
})();
