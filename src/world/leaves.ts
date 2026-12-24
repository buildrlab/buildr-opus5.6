import * as THREE from 'three';
import { clamp, type Rand } from './noise';

/**
 * Four painted leaf masks in one texture: pine sprays, small round leaves, gorse with flowers, and a
 * bracken frond. R: shape, G: light and dark from leaf to leaf, B: where the flowers are.
 */
export const enum Leaf { Pine = 0, Round = 1, Gorse = 2, Frond = 3 }

export function makeLeafTexture(r: Rand): THREE.DataTexture {
  const S = 256, W = S * 2, px = new Uint8Array(W * W * 4);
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
    for (let k = 0; k < 36; k++) {
      const a = k * 2.4 + r() * 0.6, q = Math.sqrt((k + 0.4) / 36) * 92, x = C + Math.cos(a) * q, y = C + Math.sin(a) * q * 0.8, sh = 0.36 + 0.5 * (k % 5) / 4 + 0.12 * r(), L = 15 + r() * 9;
      if (k % 2) line(C, C + 10, x, y, 1.8, 0.28);
      for (let n = 0; n < 15; n++) { const b = Math.PI / 2 + (n / 14 - 0.5) * 3.7 + (r() - 0.5) * 0.25, l = L * (0.75 + r() * 0.35); line(x, y, x + Math.cos(b) * l, y - Math.sin(b) * l, 1.5, sh * (0.8 + 0.4 * Math.sin(b)), 0.4); }
    }
  });
  tile(Leaf.Round, (line, oval) => {
    for (let k = 0; k < 9; k++) { const a = r() * 6.283; line(C, C, C + Math.cos(a) * 88, C + Math.sin(a) * 88, 2.2, 0.25); }
    for (let k = 0; k < 150; k++) {
      // sprays reaching out along the twigs, with sky between them
      const g = k % 9, a = g * 0.698 + 0.3 * Math.sin(g * 5) + (r() - 0.5) * 0.62, q = Math.pow(r(), 0.7) * (84 + 24 * Math.sin(g * 2.3)), l = 7.5 + r() * 5.5;
      oval(C + Math.cos(a) * q, C + Math.sin(a) * q, a + (r() - 0.5) * 2.4, l, l * 0.58, 0.30 + 0.62 * (k / 150) + 0.12 * r());
    }
    for (let k = 0; k < 26; k++) { const a = r() * 6.283, q = Math.sqrt(r()) * 90, x = C + Math.cos(a) * q, y = C + Math.sin(a) * q; for (let n = 0; n < 5; n++) oval(x + Math.cos(n * 1.257) * 3.6, y + Math.sin(n * 1.257) * 3.6, n * 1.257, 3.6, 2.7, 0.9 + 0.1 * r(), 1); }
  });
  tile(Leaf.Gorse, (line, oval) => {
    for (let k = 0; k < 40; k++) {
      const a = r() * 6.283, q = Math.sqrt(r()) * 58, x = C + Math.cos(a) * q, y = C + Math.sin(a) * q, b = a + (r() - 0.5) * 1.2, L = 28 + r() * 20, sh = 0.35 + 0.55 * (k / 58);
      line(x, y, x + Math.cos(b) * L, y + Math.sin(b) * L, 2.4, sh);
      for (let n = 1; n < 9; n++) { const u = n / 9, sx = x + Math.cos(b) * L * u, sy = y + Math.sin(b) * L * u, c = b + (n & 1 ? 0.85 : -0.85); line(sx, sy, sx + Math.cos(c) * 12, sy + Math.sin(c) * 12, 1.6, sh * 1.1); }
    }
    for (let k = 0; k < 88; k++) { const a = r() * 6.283, q = Math.sqrt(r()) * 90, l = 3.6 + r() * 2.2; oval(C + Math.cos(a) * q, C + Math.sin(a) * q, r() * 6.283, l, l * 0.72, 0.62 + 0.38 * r(), 1); }
  });
  tile(Leaf.Frond, (line) => {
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
