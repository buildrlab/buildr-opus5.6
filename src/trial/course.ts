/** The lie of the course, in the field's own frame: the post at the origin, +Z up the field, +X to the handler's left. Metres. */

export interface Rail {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}
export interface Gate {
  x: number;
  z: number;
  /** The way through it. */
  nx: number;
  nz: number;
  /** Half the opening. */
  half: number;
}

/** Where the sheep are let out, 62 m up the field. */
export const SET = { x: 0, z: 62 };
export const GATES: Gate[] = [
  { x: 0, z: 36, nx: 0, nz: -1, half: 3.5 },
  { x: 14, z: 17, nx: 1, nz: 0, half: 3.2 },
];
const PEN_YAW = 1.12;
/** Middle of the pen's mouth; `n` points into it. */
export const PEN = { x: -8.5, z: 9.5, nx: -Math.sin(PEN_YAW), nz: -Math.cos(PEN_YAW), half: 1.55, deep: 3.6 };
/** Half the width of the field, and how far it runs behind the post and up. */
export const FIELD = { half: 25, back: -6, far: 74 };
export const EWES = 5;

const rail = (x1: number, z1: number, x2: number, z2: number): Rail => ({ x1, z1, x2, z2 });
/** A hurdle to each side of an opening. */
const WING = 2.7;
export function wings(g: Gate): Rail[] {
  const tx = -g.nz;
  const tz = g.nx;
  return [1, -1].map((s) =>
    rail(g.x + tx * s * g.half, g.z + tz * s * g.half, g.x + tx * s * (g.half + WING), g.z + tz * s * (g.half + WING)),
  );
}
/** Across the pen from its middle line, and along it from the mouth. */
export function pen(across: number, along: number): { x: number; z: number } {
  return { x: PEN.x - PEN.nz * across + PEN.nx * along, z: PEN.z + PEN.nx * across + PEN.nz * along };
}
const side = (a: [number, number], b: [number, number]) => {
  const p = pen(...a);
  const q = pen(...b);
  return rail(p.x, p.z, q.x, q.z);
};
export const PEN_RAILS: Rail[] = [
  side([PEN.half, 0], [PEN.half, PEN.deep]),
  side([-PEN.half, 0], [-PEN.half, PEN.deep]),
  side([-PEN.half, PEN.deep], [PEN.half, PEN.deep]),
];
/** The pen's gate hangs on one side: 0 shut, 1 swung out as a wing to turn them in. */
export function penGate(open: number): Rail {
  const a = open * 2.05;
  const w = PEN.half * 2;
  return side([PEN.half, 0], [PEN.half - Math.cos(a) * w, -Math.sin(a) * w]);
}
export const FIXED: Rail[] = [...GATES.flatMap(wings), ...PEN_RAILS];

export const inPen = (x: number, z: number): boolean => {
  const dx = x - PEN.x;
  const dz = z - PEN.z;
  const along = dx * PEN.nx + dz * PEN.nz;
  const across = -dx * PEN.nz + dz * PEN.nx;
  return along > 0.25 && along < PEN.deep && Math.abs(across) < PEN.half;
};
/** Where she stands to hold the pen's gate open, and to have it shut. */
export const HOLD = pen(PEN.half + 1.75, -2.95);
