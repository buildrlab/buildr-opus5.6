export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};
export const smoothstep = (a: number, b: number, v: number) => smooth((v - a) / (b - a));
/** Frame-rate independent approach; `rate` is roughly how many times per second it closes the gap. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));
/** Signed shortest turn from a to b. */
export const angleTo = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
export const dampAngle = (a: number, b: number, rate: number, dt: number) =>
  a + angleTo(a, b) * (1 - Math.exp(-rate * dt));
