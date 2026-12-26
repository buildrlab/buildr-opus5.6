const f = (v: number) => v.toFixed(5);

/**
 * Waves coming in over a beach. They reach the sand one after another, closer together and slower as it shoals: `still` is the depth
 * with no waves in it. x: how far through its wave this place is, 0 as the crest goes by; y: a number for that wave, there.
 */
export const SURF = /* glsl */ `
vec2 skSurf(vec2 p, float still) {
  // long crests that lie along the coast as a whole, and only partly bend to each hollow of the bed
  float wander = (textureLod(tNoise, p * 0.0060, 1.0).r - 0.5) * 1.5 + (textureLod(tNoise, p * 0.027 + 0.4, 1.0).g - 0.5) * 0.22;
  float at = length(p) * 0.060 + aTime * ${f(1 / 6.4)} + 0.95 * sqrt(max(still, 0.0)) + wander, n = floor(at);
  return vec2(at - n, fract(sin(n * 12.9898) * 43758.5453));
}
/** The height of those waves, metres */
float skBore(vec2 p, float still) {
  vec2 s = skSurf(p, still); float gap = 1.0 / (0.060 + 0.024 / sqrt(max(still, 0.05)));
  return (0.14 + 0.26 * s.y) * (1.0 + 0.7 * aStorm) * smoothstep(3.6, 1.6, still) * smoothstep(0.02, 0.5, still) * (smoothstep(gap * 0.55, 0.0, s.x * gap) * smoothstep(-0.02, 0.0, s.x) + smoothstep(1.3 + 1.5 * aStorm, 0.0, (1.0 - s.x) * gap));
}
/** How far the last of each wave carries the edge of the sea up the sand, in metres of height: up quickly, and slowly back */
float skRunUp(vec2 p, float still) {
  vec2 s = skSurf(p, 0.0); return (0.05 + 0.11 * s.y) * (1.0 + aStorm) * smoothstep(0.0, 0.28, s.x) * smoothstep(1.0, 0.34, s.x) * smoothstep(1.1, 0.1, still);
}
`;
