/** How deep the fur of each wild animal is, in metres, at a point of its resting body. */
import { smooth } from '../rig';

type Pelt = (x: number, y: number, z: number) => number;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Summer deer are sleek, but for the neck and the pale rump. */
const deer: Pelt = (_x, y, z) => {
  if (y > 1.655) return 0;
  if (z > 0.76) return 0;
  let d = mix(0.004, 0.012, smooth(0.62, 0.85, y));
  d = mix(d, 0.02, smooth(1.05, 1.2, y) * smooth(0.25, 0.42, z));
  d = mix(d, 0.013, smooth(-0.42, -0.6, z) * smooth(0.8, 0.95, y));
  return mix(d, 0, smooth(0.66, 0.76, z));
};

const goat: Pelt = (x, y, z) => {
  if (y > 0.985 || z > 0.52 || (Math.abs(x) > 0.055 && y > 0.93)) return 0;
  const d = mix(0.006, 0.046, smooth(0.33, 0.52, y));
  return mix(mix(d, 0, smooth(0.41, 0.51, z)), 0.012, smooth(-0.38, -0.42, z));
};

const fox: Pelt = (_x, y, z) => {
  let d = mix(0.003, 0.014, smooth(0.17, 0.27, y));
  // The ruff, and then the brush.
  d = mix(d, 0.03, smooth(0.13, 0.2, z) * smooth(0.27, 0.32, y));
  d = mix(d, 0.042, smooth(-0.24, -0.36, z));
  return mix(d, 0, Math.max(smooth(0.26, 0.32, z), smooth(0.475, 0.49, y)));
};

const hare: Pelt = (_x, y, z) =>
  mix(mix(0.003, 0.012, smooth(0.07, 0.14, y)), 0.003, Math.max(smooth(0.32, 0.345, y), smooth(0.17, 0.22, z)));

/** None past the cheeks, where the whiskers and the fish are. */
const otter: Pelt = (_x, y, z) => (z > 0.4 ? 0 : 1) * mix(mix(0.002, 0.0075, smooth(0.02, 0.07, y)), 0.003, smooth(0.3, 0.37, z));

/** A donkey's is longest on the cheeks, the chest and the belly. None past the brow: its face has finer clay. */
const donkey: Pelt = (_x, y, z) => {
  if (y > 1.62) return 0;
  const d = mix(0.005, 0.02, smooth(0.45, 0.75, y));
  return mix(mix(d, 0.028, smooth(0.9, 0.7, y) * smooth(0.6, 0.72, y)), 0, smooth(0.85, 0.93, z) * smooth(1.1, 1.2, y));
};

export const PELTS = { donkey, deer, goat, fox, hare, otter };
