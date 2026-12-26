/** The way round: a line of flags over the open ground from near the pitch, as high and as wild as this island lets it be. */
import type { World } from '../core/types';

export interface Flag {
  x: number;
  y: number;
  z: number;
}

export interface Course {
  /** The first is the line she starts from, the last is the end of it. */
  flags: Flag[];
  /** Metres from the start to each flag, by way of the others. */
  along: number[];
  length: number;
}

const LONG = [105, 125, 150, 178];
const TURNS = 24;
/** How many part-made courses are kept going at once. */
const WIDTH = 36;
const STEP = 9;
/** Dry at the top of the tide, with room to spare. */
const SHORE = 3;
/** The course stays inside this much of the map. */
const EDGE = 700;

interface Zone {
  x: number;
  z: number;
  r: number;
}
interface Part {
  flags: Flag[];
  yaw: number;
  score: number;
}

/** What a ball or a pair of boots would make of a place: 0 for no use at all, 1 for grass, more for the wild bits. */
function survey(world: World): (x: number, z: number) => number {
  const { sites } = world;
  const keep: Zone[] = [];
  const clear = (p: { x: number; z: number } | undefined, r: number) => p && keep.push({ x: p.x, z: p.z, r });
  sites.lighthouses.forEach((l) => clear(l.base, 34));
  sites.braziers.forEach((b) => clear(b.position, 14));
  clear(sites.pitch?.position, sites.pitch ? Math.hypot(sites.pitch.length, sites.pitch.width) / 2 + 9 : 0);
  clear(sites.cottage?.position, 34);
  clear(sites.alley?.position, 24);
  clear(sites.tomb?.position, 34);
  clear(sites.causeway?.position, 30);
  clear(sites.lough?.centre, (sites.lough?.radius ?? 0) + 40);
  sites.chimes.forEach((c) => clear(c.position, 16));
  for (const q of (world.object?.userData.ruins ?? []) as { position: Zone; radius: number }[]) clear(q.position, q.radius + 8);
  for (const g of (world.object?.userData.groves ?? []) as Zone[]) clear(g, g.r + 6);
  const seen = new Map<number, number>();
  return (x, z) => {
    const i = Math.round(x / 6);
    const j = Math.round(z / 6);
    const key = (i + 512) * 1024 + j + 512;
    let worth = seen.get(key);
    if (worth === undefined) {
      const [a, b] = [i * 6, j * 6];
      const kind = world.biomeAt(a, b);
      worth = kind === 'moor' ? 1.8 : kind === 'rock' ? 1.25 : kind === 'summit' ? 1.2 : kind === 'meadow' ? 1 : 0;
      if (worth && (world.heightAt(a, b) < SHORE || keep.some((q) => Math.hypot(q.x - a, q.z - b) < q.r))) worth = 0;
      if (worth) {
        // A ball that comes down on a steep place does not stay there.
        const lean =
          Math.hypot(world.heightAt(a + 5, b) - world.heightAt(a - 5, b), world.heightAt(a, b + 5) - world.heightAt(a, b - 5)) / 10;
        worth = lean > 0.36 ? 0 : worth * (1.25 - lean * 2.4);
      }
      seen.set(key, worth);
    }
    return worth;
  };
}

/** Safe ground all round each flag if the island has it, and something wilder if it has not. */
export function findCourse(world: World): Course | null {
  const worth = survey(world);
  for (const [legs, open] of [
    [5, 12],
    [5, 9],
    [4, 12],
    [4, 9],
    [4, 6],
    [3, 5],
  ]) {
    const course = search(world, worth, legs, open);
    if (course) return course;
  }
  return null;
}

function search(world: World, worth: (x: number, z: number) => number, legs: number, safe: number): Course | null {
  const from = world.sites.pitch?.position ?? world.sites.landing.position;
  // Black peat is fine to walk over. Nobody puts a ball down on it by choice.
  const black = new Set<number>();
  const square = (x: number, z: number) => (Math.round(x / 6) + 512) * 1024 + Math.round(z / 6) + 512;
  for (const p of (world.object?.userData.peat ?? []) as { x: number; z: number }[]) black.add(square(p.x, p.z));
  const bare = (x: number, z: number): number => {
    let n = 0;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (black.has(square(x + i * 6, z + j * 6))) n++;
    return n / 9;
  };
  const flag = (x: number, z: number): Flag => ({ x, y: world.heightAt(x, z), z });
  /** Somewhere to stand a flag or put a ball down: open all round, and not on the side of a hill. */
  const room = (x: number, z: number): boolean => {
    if (Math.max(Math.abs(x), Math.abs(z)) > EDGE) return false;
    const y = world.heightAt(x, z);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const [p, q] = [x + Math.sin(a) * 11, z + Math.cos(a) * 11];
      if (!worth(p, q) || Math.abs(world.heightAt(p, q) - y) > 3.4) return false;
    }
    // And no long drop just past it, for one that is struck too well.
    let open = 0;
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      const d = k % 2 ? 34 : 56;
      if (worth(x + Math.sin(a) * d, z + Math.cos(a) * d)) open++;
    }
    return open >= safe && worth(x, z) > 0;
  };

  let parts: Part[] = [];
  for (const out of [70, 95, 125, 160, 200, 250]) {
    for (let k = 0; k < 20; k++) {
      const a = (k * Math.PI) / 10;
      const x = from.x + Math.sin(a) * out;
      const z = from.z + Math.cos(a) * out;
      if (room(x, z)) parts.push({ flags: [flag(x, z)], yaw: NaN, score: -out * 0.004 - bare(x, z) * 2 });
    }
  }
  for (let leg = 0; leg < legs; leg++) {
    const next: Part[] = [];
    for (const part of parts) {
      const at = part.flags[part.flags.length - 1];
      for (let k = 0; k < TURNS; k++) {
        const yaw = (k * Math.PI * 2) / TURNS;
        const turn = Number.isNaN(part.yaw) ? 0 : Math.abs(Math.atan2(Math.sin(yaw - part.yaw), Math.cos(yaw - part.yaw)));
        if (turn > 1.2) continue;
        for (const long of LONG) {
          const x = at.x + Math.sin(yaw) * long;
          const z = at.z + Math.cos(yaw) * long;
          if (!room(x, z)) continue;
          let score = 0;
          let shut = 0;
          let most = 0;
          const n = Math.floor(long / STEP);
          for (let i = 1; i <= n; i++) {
            const d = (i * long) / n;
            const good = worth(at.x + Math.sin(yaw) * d, at.z + Math.cos(yaw) * d);
            // A gap to clear is part of it. A long one is not.
            shut = good ? 0 : shut + long / n;
            most = Math.max(most, shut);
            score += good ? good : -0.8;
            for (const side of [-30, 30])
              if (!worth(at.x + Math.sin(yaw) * d + Math.cos(yaw) * side, at.z + Math.cos(yaw) * d - Math.sin(yaw) * side)) score -= 0.55;
          }
          if (most > 34) continue;
          const to = flag(x, z);
          // Uphill to begin with, and down again to finish, on a line that bends a little.
          const rise = (to.y - at.y) / long;
          score =
            score / n +
            long * 0.004 +
            (leg < legs / 2 ? rise : -rise * 0.6) * 1.6 -
            Math.max(0, Math.abs(rise) - 0.2) * 6 +
            (turn > 0.2 && turn < 0.9 ? 0.12 : 0) -
            bare(x, z) * 0.6;
          // Not back over ground already covered.
          if (part.flags.some((f) => f !== at && Math.hypot(f.x - x, f.z - z) < 95)) continue;
          next.push({ flags: [...part.flags, to], yaw, score: part.score + score });
        }
      }
    }
    next.sort((a, b) => b.score - a.score);
    // Not thirty-six ways of saying the same thing.
    parts = [];
    for (const p of next) {
      const end = p.flags[p.flags.length - 1];
      if (parts.filter((q) => Math.hypot(q.flags[q.flags.length - 1].x - end.x, q.flags[q.flags.length - 1].z - end.z) < 30).length < 2)
        parts.push(p);
      if (parts.length === WIDTH) break;
    }
    if (!parts.length) return null;
  }
  const { flags } = parts[0];
  const along = [0];
  for (let i = 1; i < flags.length; i++) along.push(along[i - 1] + Math.hypot(flags[i].x - flags[i - 1].x, flags[i].z - flags[i - 1].z));
  return { flags, along, length: along[along.length - 1] };
}
