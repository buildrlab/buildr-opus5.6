/** Flags as cloth: how far out of flat a point is, and which way it faces there, so that folds catch the light. For vertex shaders. */
export const CLOTH = /* glsl */ `
  // \`p\` is metres from the staff and up the hoist, \`t\` its own clock, \`blow\` 0 to 1.
  float billow(vec2 p, float t, float blow) {
    float free = max(p.x, 0.0);
    float a = t - free * 6.5 + p.y * 1.7;
    return free * (0.13 * sin(a) + 0.05 * sin(a * 2.3 + p.y * 3.0 + 1.0) + 0.022 * sin(a * 4.7 - p.y * 7.0)) * (0.55 + 0.45 * blow)
      + 0.02 * sin(p.y * 9.0 + t * 0.7) * smoothstep(0.0, 0.2, free);
  }
  vec3 facing(vec2 p, float t, float blow) {
    float at = billow(p, t, blow);
    return normalize(vec3(at - billow(p + vec2(0.02, 0.0), t, blow), at - billow(p + vec2(0.0, 0.02), t, blow), 0.02));
  }`;

/** Goes after the colour: a hem, a loose weave, and light coming through from behind. `u` and `h` are 0 to 1 across and up. */
export const CLOTH_FACE = /* glsl */ `
  {
    float edge = min(min(u * 1.5, (1.0 - u) * 1.5), min(h, 1.0 - h));
    diffuseColor.rgb *= 1.0 - 0.22 * smoothstep(0.012, 0.0, abs(edge - 0.045)) * step(0.0, edge);
    diffuseColor.rgb *= 0.93 + 0.07 * sin(u * 420.0) * sin(h * 280.0) * smoothstep(0.02, 0.004, fwidth(u));
  }`;
