import * as THREE from 'three';
import { clamp, type Rand } from './noise';

/**
 * Four painted leaf masks in one texture: pine sprays, small round leaves, gorse with flowers, and a
 * bracken frond. R: shape, G: light and dark from leaf to leaf, B: where the flowers are.
 */
export const enum Leaf { Pine = 0, Round = 1, Gorse = 2, Frond = 3 }

export function makeLeafTexture(r: Rand): THREE.DataTexture {
  const S = 512, W = S * 2, px = new Uint8Array(W * W * 4);
  const tile = (t: Leaf, draw: (line: (x0: number, y0: number, x1: number, y1: number, w: number, shade: number, tip?: number) => void, oval: (cx: number, cy: number, a: number, len: number, wid: number, shade: number, fl?: number) => void) => void) => {
    const ox = (t & 1) * S, oy = (t >> 1) * S;
    const put = (x: number, y: number, a: number, shade: number, fl: number) => {
      // each mask keeps clear of its edge so neighbours never bleed in from afar
      if (x < 6 || y < 6 || x > S - 7 || y > S - 7 || a <= 0) return;
      const o = ((oy + y) * W + ox + x) * 4, k = clamp(a, 0, 1);
      px[o] = Math.max(px[o], k * 255);
      px[o + 1] = px[o + 1] * (1 - k) + shade * 255 * k;
      px[o + 2] = px[o + 2] * (1 - k) + fl * 255 * k;
    };
    /** Tapering stroke from a to b */
    const line = (x0: number, y0: number, x1: number, y1: number, w: number, shade: number, tip = 0.25) => {
      const m = w + 1.5, dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
      for (let y = Math.floor(Math.min(y0, y1) - m); y <= Math.max(y0, y1) + m; y++) for (let x = Math.floor(Math.min(x0, x1) - m); x <= Math.max(x0, x1) + m; x++) {
        const u = clamp(((x - x0) * dx + (y - y0) * dy) / l2, 0, 1), d = Math.hypot(x - x0 - dx * u, y - y0 - dy * u);
        put(x, y, w * (1 - u * (1 - tip)) - d + 0.5, shade * (0.8 + 0.3 * u), 0);
      }
    };
    /** A leaf or petal: oval, lighter along one side */
    const oval = (cx: number, cy: number, a: number, len: number, wid: number, shade: number, fl = 0) => {
      const c = Math.cos(a), s = Math.sin(a), m = Math.max(len, wid) + 1;
      for (let y = Math.floor(cy - m); y <= cy + m; y++) for (let x = Math.floor(cx - m); x <= cx + m; x++) {
        const u = ((x - cx) * c + (y - cy) * s) / len, v = (-(x - cx) * s + (y - cy) * c) / (wid * (1 - 0.35 * u));
        const d = u * u + v * v;
        if (d < 1.2) put(x, y, (1 - d) * Math.min(len, wid) * 0.5 + 0.4, shade * (v > 0 ? 1.12 : 0.88), fl);
      }
    };
    draw(line, oval);
  };
  const C = S / 2;
  tile(Leaf.Pine, (line) => {
    // tufts at the ends of twigs, needles fanned out and up from each, with gaps for the sky
    for (let k = 0; k < 58; k++) {
      const a = k * 2.4 + r() * 0.7, q = Math.sqrt((k + 0.3) / 58) * 188, x = C + Math.cos(a) * q, y = C + Math.sin(a) * q * 0.86;
      if (k % 3 === 0) line(C + Math.cos(a) * q * 0.25, C + Math.sin(a) * q * 0.25 + 14, x, y, 2.4, 0.16);
      const sh = 0.24 + 0.62 * (k % 7) / 6 + 0.12 * r(), L = 40 + r() * 20, aim = Math.PI / 2 + (r() - 0.5) * 1.1 - (x - C) * 0.0032;
      for (let n = 0; n < 15; n++) { const b = aim + (n / 14 - 0.5) * 3.0 + (r() - 0.5) * 0.3, l = L * (0.62 + r() * 0.5) * (1 - 0.22 * Math.abs(n / 7 - 1)); line(x, y, x + Math.cos(b) * l, y - Math.sin(b) * l, 2.3, sh * (0.72 + 0.5 * Math.max(0, Math.sin(b)) + 0.14 * r()), 0.35); }
    }
  });
  tile(Leaf.Round, (line, oval) => {
    // twigs that fork, and on them small leaves cut into three lobes, a few together at each spur
    const spurs: [number, number, number][] = [];
    for (let k = 0; k < 13; k++) {
      let a = k * 0.4833 + (r() - 0.5) * 0.3, x = C, y = C;
      const n = 5 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const X = x + Math.cos(a) * 34, Y = y + Math.sin(a) * 34; line(x, y, X, Y, 2.6 - i * 0.3, 0.14, 0.8);
        for (let j = 0; j < 3; j++) { const b = a + (j - 1) * 0.95 + (r() - 0.5) * 0.4, l = j === 1 ? 6 : 14 + r() * 20; spurs.push([X + Math.cos(b) * l, Y + Math.sin(b) * l, b]); if (j !== 1) line(X, Y, X + Math.cos(b) * l, Y + Math.sin(b) * l, 1.3, 0.16, 0.7); }
        x = X; y = Y; a += (r() - 0.5) * 0.62;
      }
    }
    const leaves = spurs.flatMap(([x, y, b]) => Array.from({ length: 3 }, () => [x + (r() - 0.5) * 17, y + (r() - 0.5) * 17, b + (r() - 0.5) * 2.2, r()]));
    leaves.forEach(([x, y, b, q], i) => {
      const l = 7.5 + q * 3.5, sh = 0.18 + 0.60 * (i * 0.618 % 1) + 0.16 * r();
      for (const [t, m] of [[-0.75, 0.68], [0.75, 0.68], [0, 1]]) oval(x + Math.cos(b + t) * l * 0.55, y + Math.sin(b + t) * l * 0.55, b + t, l * m, l * 0.42, sh);
    });
    for (let k = 0; k < 34; k++) { const [x, y] = spurs[Math.floor(r() * spurs.length)]; for (let j = 0; j < 4; j++) { const X = x + (r() - 0.5) * 20, Y = y + (r() - 0.5) * 20; for (let n = 0; n < 5; n++) oval(X + Math.cos(n * 1.257) * 3.0, Y + Math.sin(n * 1.257) * 3.0, n * 1.257, 3.0, 2.3, 0.82 + 0.18 * r(), 1); } }
  });
  tile(Leaf.Gorse, (line, oval) => {
    // dark spikes, spine upon spine, and the pea flowers crowded along the ends of them
    const ends: [number, number, number, number, number][] = [];
    for (let k = 0; k < 84; k++) {
      const a = r() * 6.283, q = Math.sqrt(r()) * 128, x = C + Math.cos(a) * q, y = C + Math.sin(a) * q, b = -Math.PI / 2 + (x - C) * 0.007 + (r() - 0.5) * 1.3, L = 58 + r() * 40, sh = 0.16 + 0.60 * (k / 84);
      line(x, y, x + Math.cos(b) * L, y + Math.sin(b) * L, 2.6, sh * 0.8);
      for (let n = 1; n < 19; n++) { const u = n / 19, sx = x + Math.cos(b) * L * u, sy = y + Math.sin(b) * L * u, c = b + (n & 1 ? 0.8 : -0.8) + (r() - 0.5) * 0.3, l = 17 * (1 - 0.45 * u); line(sx, sy, sx + Math.cos(c) * l, sy + Math.sin(c) * l, 1.5, sh * (0.85 + 0.45 * u), 0.3); }
      ends.push([x, y, b, L, k]);
    }
    for (const [x, y, b, L, k] of ends) if (k % 5 > 1) for (let n = 0; n < 4; n++) {
      const u = 0.42 + 0.58 * r(), sd = r() < 0.5 ? -1 : 1, X = x + Math.cos(b) * L * u - Math.sin(b) * sd * 5, Y = y + Math.sin(b) * L * u + Math.cos(b) * sd * 5, c = b + sd * (0.5 + r() * 0.5), l = 5.2 + r() * 2.6, sh = 0.62 + 0.3 * r();
      oval(X, Y, c, l, l * 0.62, sh, 1); oval(X + Math.cos(c - 0.9) * l * 0.7, Y + Math.sin(c - 0.9) * l * 0.7, c - 0.9, l * 0.62, l * 0.42, sh * 1.12, 1);
    }
  });
  tile(Leaf.Frond, (pen) => {
    const S = 256, C = 128, line = (a: number, b: number, c: number, d: number, w: number, sh: number, tip?: number) => pen(a * 2, b * 2, c * 2, d * 2, w * 2, sh, tip);
    // a long triangle: side fronds in pairs with sky between them, each toothed and drawn out to a point
    line(C, S - 8, C, 12, 3.0, 0.34, 0.3);
    for (let n = 0; n < 15; n++) {
      const u = n / 15, y = S - 52 - (1 - Math.pow(1 - u, 1.25)) * (S - 72), L = 112 * Math.pow(1 - u, 1.1) * Math.min(1, 0.8 + u * 3) + 5;
      for (const sd of [-1, 1]) {
        const rise = L * 0.42, y0 = y + (sd > 0 ? 0 : -4), sh = 0.55 + 0.4 * r();
        line(C, y0, C + sd * L, y0 - rise, 1.2 + 2.6 * (1 - u), sh, 0.2);
        const m = Math.floor(L / 9);
        for (let q = 1; q <= m; q++) { const v = q / (m + 0.6), bx = C + sd * L * v, by = y0 - rise * v, l = (1 - v) * 7 * (1 - u * 0.6) + 2; line(bx, by, bx + sd * l * 0.75, by - l * 0.75, 1.7, sh * 1.12, 0.4); line(bx, by, bx + sd * l * 0.9, by + l * 0.42, 1.7, sh * 0.85, 0.4); }
      }
    }
  });
  // colour carries on under the clear parts, so distant mips do not darken at the rim
  for (let i = 0; i < W * W; i++) if (!px[i * 4]) px[i * 4 + 1] = 140;
  const t = new THREE.DataTexture(px, W, W, THREE.RGBAFormat);
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
