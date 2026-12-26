/** What Sorcha's boat is called, in white paint, and how far the tar has got along her. Shared by the boat on the trestles and the one on the water. */
import * as THREE from 'three';

/** Metres along her from the middle: at BARE the brush is half way, and at DONE it is off the end. */
export const BARE = 0.55;
export const DONE = 3.3;
export const tarred = { value: BARE };
export const painted = { value: null as THREE.Texture | null };
/** 0 while she has no name, 1 once she has. */
export const shows = { value: 0 };

let canvas: HTMLCanvasElement | null = null;
let now = '';

/** Paints a name on her bows, or takes it off with ''. */
export function christen(name: string): void {
  shows.value = name ? 1 : 0;
  if (!name || name === now) return;
  now = name;
  canvas ??= Object.assign(document.createElement('canvas'), { width: 1024, height: 192 });
  const c = canvas.getContext('2d')!;
  c.clearRect(0, 0, 1024, 192);
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  // Painted by hand with a house brush: every letter a little off the line.
  c.font = '700 150px Fell, Georgia, serif';
  const letters = [...name.toUpperCase()];
  const gap = 12;
  const wide = letters.map((l) => c.measureText(l).width + gap);
  const all = wide.reduce((a, b) => a + b, 0);
  const k = Math.min(1, 990 / all);
  let x = 512 - (all * k) / 2;
  letters.forEach((l, i) => {
    c.save();
    c.translate(x + (wide[i] * k) / 2, 100 + 5 * Math.sin(i * 2.3));
    c.rotate(0.035 * Math.sin(i * 4.1 + 1));
    c.scale(k, 1);
    c.fillText(l, 0, 0);
    c.restore();
    x += wide[i] * k;
  });
  const t = (painted.value ??= new THREE.CanvasTexture(canvas));
  t.anisotropy = 8;
  t.needsUpdate = true;
}

export const LETTERS = /* glsl */ `uniform sampler2D uName; uniform float uShows;
  float lettered(vec2 at) {
    // Read everywhere and cut off after, or the edge of it is drawn as a line.
    vec2 in01 = step(vec2(0.0), at) * step(at, vec2(1.0));
    return uShows * texture2D(uName, at).a * in01.x * in01.y;
  }`;
