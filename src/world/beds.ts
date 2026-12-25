import type { Island } from './island';

/** Half the length of the ridges and half the width of the patch, and from the middle of one ridge to the next, in metres */
export const BEDS = { long: 15, wide: 19, step: 2.3 };
export interface Bed { x: number; z: number; /** which way the ridges run: up and down the hill */ yaw: number }

/** Two old potato gardens above the road, dug before the famine and never levelled since. Found on open, gently sloping grass that nothing else stands on. */
export function findBeds(island: Island, solid: readonly { x: number; z: number }[] = []): Bed[] {
  const out: Bed[] = [], vil = island.ruins.find((q) => q.kind === 'village') ?? island.ruins.find((q) => q.kind === 'pub'); if (!vil) return out;
  const h = island.heightAt, S = island.sites, off = [...S.lighthouses.map((l) => l.base), ...S.braziers.map((b) => b.position ?? b), S.landing.position, S.launch.position] as { x: number; z: number }[];
  const tried: { x: number; z: number; yaw: number; v: number }[] = [];
  for (let dx = -240; dx <= 240; dx += 12) for (let dz = -240; dz <= 240; dz += 12) {
    const x = vil.position.x + dx, z = vil.position.z + dz, y = h(x, z), far = Math.hypot(dx, dz); if (y < 6 || y > 70 || far > 240) continue;
    const gx = (h(x + 12, z) - h(x - 12, z)) / 24, gz = (h(x, z + 12) - h(x, z - 12)) / 24, slope = Math.hypot(gx, gz); if (slope < 0.07 || slope > 0.42) continue;
    if (island.ruins.some((q) => Math.hypot(q.position.x - x, q.position.z - z) < q.radius + 23) || off.some((q) => Math.hypot(q.x - x, q.z - z) < 40)) continue;
    if (island.pitchAt(x, z) < 34 || island.fieldAt(x, z) < 26 || island.loughAt(x, z) < 34 || island.caveAt(x, z) < 34) continue;
    if (island.lough && [...island.lough.fall, ...island.lough.stream].some((q) => Math.hypot(q.x - x, q.z - z) < 27)) continue;
    let trees = 0; for (const q of solid) if (Math.abs(q.x - x) < 24 && Math.abs(q.z - z) < 24 && Math.hypot(q.x - x, q.z - z) < 22) trees++; if (trees > 3) continue;
    const yaw = Math.atan2(gx, gz), s = Math.sin(yaw), c = Math.cos(yaw); let bad = 0, near = 0, bend = 0;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const a = i * BEDS.wide / 2, f = j * BEDS.long / 2, X = x + a * c + f * s, Z = z - a * s + f * c;
      if (island.pathAt(X, Z) > 0.12 || island.heathAt(X, Z) > 0.5 || island.sandAt(X, Z) > 0.2) bad++;
      bend += Math.abs(h(X, Z) - y - slope * f);
    }
    if (bad > 1) continue;
    for (let k = 0; k < 16; k++) for (const d of [26, 38]) if (island.pathAt(x + Math.sin(k * 0.3927) * d, z + Math.cos(k * 0.3927) * d) > 0.4) near++;
    tried.push({ x, z, yaw, v: Math.min(near, 4) * 2.2 - trees * 1.5 - bend * 0.12 - far * 0.012 - Math.abs(slope - 0.2) * 8 });
  }
  for (const t of tried.sort((a, b) => b.v - a.v)) { if (out.length < 2 && out.every((q) => Math.hypot(q.x - t.x, q.z - t.z) > 60)) out.push({ x: t.x, z: t.z, yaw: t.yaw }); }
  return out;
}

/** How far a point lies inside a patch, 0 to 1, and where it is between ridge (1) and furrow (0) */
export const BEDS_GLSL = /* glsl */ `
vec3 skBeds(vec2 xz) { // cover, height of the ridge there, and its fall to one side
  for (int k = 0; k < 2; k++) {
    vec2 d = xz - uBeds[k].xy; if (dot(d, d) > 800.0) continue;
    vec2 q = vec2(d.x * uBeds[k].w - d.y * uBeds[k].z, dot(d, uBeds[k].zw));
    vec4 n = texture2D(tNoise, xz * 0.031); q.x += (n.r - 0.5) * 0.9;
    float u = q.x / ${BEDS.step.toFixed(2)}, w = (fract(u) - 0.5) * 2.0, a = abs(w);
    float c = smoothstep(${BEDS.wide.toFixed(1)}, ${(BEDS.wide - 3).toFixed(1)}, abs(q.x) + (n.g - 0.5) * 5.0) * smoothstep(${BEDS.long.toFixed(1)}, ${(BEDS.long - 2.5).toFixed(1)}, abs(q.y) + (n.b - 0.5) * 7.0 + 1.5 * sin(floor(u) * 2.7));
    return vec3(c, smoothstep(0.98, 0.52, a), -sign(w) * smoothstep(0.42, 0.62, a) * smoothstep(1.02, 0.84, a));
  }
  return vec3(0.0);
}
`;
export const bedsUniform = (b: readonly Bed[]) => [0, 1].map((k) => (b[k] ? [b[k].x, b[k].z, Math.sin(b[k].yaw), Math.cos(b[k].yaw)] : [9e3, 9e3, 0, 1]) as [number, number, number, number]);
