import * as THREE from 'three';
import { ATM, LAND } from './glsl';
import { shared } from './atmosphere';
import { CLOUDMAP, type CloudMap } from './clouds';

const frag = /* glsl */ `
${ATM}
${LAND}
${CLOUDMAP}
varying vec3 vDir;
float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 stars(vec3 d) {
  vec3 c = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float sc = k == 0 ? 90.0 : 170.0;
    vec3 p = d * sc, id = floor(p), f = fract(p) - 0.5;
    float r = h31(id + float(k) * 7.0);
    if (r > 0.965) {
      vec3 o = (vec3(h31(id + 3.1), h31(id + 5.7), h31(id + 9.2)) - 0.5) * 0.6;
      float s = exp(-dot(f - o, f - o) * (k == 0 ? 90.0 : 60.0));
      float tw = 0.75 + 0.25 * sin(aTime * (2.0 + r * 40.0) + r * 900.0);
      c += mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.86, 0.7), h31(id + 1.7)) * s * tw * (k == 0 ? 1.6 : 0.7) * (0.4 + 3.0 * fract(r * 311.0));
    }
  }
  // the Milky Way, a soft brushed band
  float bd = dot(d, normalize(vec3(0.55, 0.35, -0.76))) * 4.2, band = exp(-bd * bd);
  vec2 q = d.xz / (abs(d.y) + 0.4);
  float n = texture2D(tNoise, q * 0.35).r * texture2D(tNoise, q * 1.1 + 0.2).r;
  c += vec3(0.20, 0.27, 0.45) * band * smoothstep(0.10, 0.55, n) * 0.9;
  return c;
}
/** Cubic smoothing of a coarse level of the noise: no creases between its texels */
float soft(vec2 uv) {
  const float L = 3.0; const float N = TEX / 8.0;
  vec2 st = uv * N - 0.5, i = floor(st), f = st - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f), w1 = 4.0 - 6.0 * f2 + 3.0 * f3, w3 = f3, w2 = 6.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, a = (i - 0.5 + w1 / g0) / N, b = (i + 1.5 + w3 / g1) / N;
  return (g0.y * (g0.x * textureLod(tNoise, a, L).r + g1.x * textureLod(tNoise, vec2(b.x, a.y), L).r) + g1.y * (g0.x * textureLod(tNoise, vec2(a.x, b.y), L).r + g1.x * textureLod(tNoise, b, L).r)) / 36.0;
}
/** Light curtains, with fine rays standing in them. */
vec3 aurora(vec3 d) {
  vec3 sum = vec3(0.0);
  float t = aTime * 0.012, x0 = 0.0, inv = 1.0 / (d.y + 0.10);
  vec2 dp = d.xz * (1.65 / float(AURORA)) * inv, p = d.xz * 0.7 * inv - dp;
  // Low in the sky a step is a long way: each pixel starts at its own place in it, or the steps show as lines across the rays.
  float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * smoothstep(0.75, 0.35, d.y); p += dp * start;
  // how much of the noise one pixel covers
  float fine = log2(max(0.0011 * 0.7 * 1.7 * TEX * inv * inv * 0.5, 1.0)) + 1.0;
  for (int i = -1; i <= AURORA; i++) {
    float w = soft(p * 0.045 + vec2(t, -t * 0.6)) - 0.5;
    float x = (soft(vec2(p.x * 0.05 + w * 0.8 + t * 0.4, p.y * 0.11 + w * 1.3)) - 0.5) * 19.0;
    if (i >= 0) {
      // The stretch of this step that lies inside the curtain, sampled there alone: light and rays are summed
      // together, so the steps join up without ripples and the rays can be as fine as they like.
      float dx = x - x0, g = abs(dx) < 1e-3 ? 1e-3 : dx, s0 = (x - 1.7) / g, s1 = (x + 1.7) / g;
      float near = clamp(min(s0, s1), 0.0, 1.0), run = clamp(max(s0, s1), 0.0, 1.0) - near;
      if (run > 0.0) {
        vec2 mid = p - dp * (near + 0.5 * run);
        float broad = 0.35 + 1.1 * textureLod(tNoise, mid * 0.36 + t, max(0.0, fine - 2.0)).r;
        for (int k = 0; k < 4; k++) {
          float back = near + run * (float(k) + 0.5) * 0.25, u = (x - back * dx) / 1.7, e = clamp((float(i) + start - back) / float(AURORA), 0.0, 1.0);
          float thin = textureLod(tNoise, (p - dp * back) * 1.7 - t * 2.3, fine).r;
          u = 1.0 - min(1.0, u * u);
          // Some rays reach higher than their neighbours.
          float light = u * u * run * 0.25 * broad * (0.4 + 2.08 * thin * thin) * exp(-e * (3.9 - 2.4 * thin)) * smoothstep(0.0, 0.10, e);
          sum += light * mix(vec3(0.10, 1.0, 0.52), mix(vec3(0.16, 0.55, 1.0), vec3(0.85, 0.25, 0.9), smoothstep(0.5, 1.0, e)), smoothstep(0.15, 0.6, e));
        }
      }
    }
    x0 = x; p += dp;
  }
  return sum * (4.6 / float(AURORA)) * smoothstep(0.03, 0.30, d.y);
}
void main() {
  vec3 d = normalize(vDir);
  vec3 air = skAir(d);
  vec3 c = air;
  float clear = 1.0;
  if (d.y > -0.02) {
    // a full gale's lid hides the fair-weather clouds and the mares' tails: don't draw them behind it
    bool lid = aStorm > 0.78;
    vec4 cl = vec4(0.0);
    if (!lid && aLid < 0.99) cl = skCloudCrisp(d);
    if (aStorm > 0.02) {
      // the gale's own ceiling: low, torn, streaming downwind over a thin sick band of light
      vec2 w = normalize(aWindDir + 1e-3), across = vec2(-w.y, w.x);
      vec2 g = d.xz / (d.y + 0.16), gs = vec2(dot(g, w) * 0.80, dot(g, across)) + aCloudOff * vec2(2.4, 0.0);
      // each layer is bent by a smoothed copy of the noise: bending by its full detail curdles it into marbling
      float bend0 = textureLod(tNoise, gs * 0.09 + 0.2, 4.0).r * 0.22;
      float a = texture2D(tNoise, gs * 0.15).r, b = texture2D(tNoise, gs * 0.40 + bend0).r, e = texture2D(tNoise, gs * 1.05 - bend0).r, m = texture2D(tNoise, gs * 2.9 + bend0).g;
      float torn = a * 0.42 + b * 0.34 + e * 0.17 + m * 0.07;
      // the same a little nearer the light: where that is thinner this side of the fold is lit, where it is thicker it hangs in shade
      vec2 toward = vec2(-0.10, 0.16);
      float fold = torn - (texture2D(tNoise, (gs + toward) * 0.15).r * 0.42 + texture2D(tNoise, (gs + toward) * 0.40 + bend0).r * 0.34 + e * 0.17 + m * 0.07);
      // the light breaks low behind the island, to the north; everything above it is lid
      float back = 0.5 - 0.5 * normalize(d.xz + 1e-4).y; back *= back;
      float lum = dot(aHorizon, vec3(0.3, 0.5, 0.2)), warm = smoothstep(0.55, 0.18, abs(aDiscDir.y)) * max(1.0 - aNight, smoothstep(1.1, 1.8, aHorizonSun.r / max(aHorizonSun.b, 1e-3))); // before dawn the sky knows first
      vec3 band = (mix(mix(vec3(0.92, 0.94, 0.90), vec3(0.46, 0.62, 0.86), aNight), vec3(1.42, 0.84, 0.58), warm) * lum * mix(0.60, 0.75, warm) + aHorizonSun * 0.25 * warm) * mix(0.9, 2.6, back * mix(0.45, 1.0, warm)) * (0.55 + 0.75 * exp(-max(d.y, 0.0) * 8.0));
      band = mix(band, dot(band, vec3(0.3, 0.55, 0.15)) * vec3(1.00, 1.03, 0.80) * 0.82, aSick);
      float lift = d.y + (torn - 0.5) * 0.34;
      float open = smoothstep(mix(0.13, 0.25, back), mix(0.00, 0.06, back), lift);
      vec3 belly = mix(aCloudShade * 0.54, aCloudLit * 0.33, clamp(0.40 + (torn - 0.5) * 1.1 + fold * 3.4, 0.0, 1.0));
      // torn edges catch the light from under the lid
      belly += band * 0.22 * smoothstep(0.42, 0.05, d.y) * clamp(0.3 + fold * 6.0, 0.0, 1.0) * smoothstep(0.40, 0.58, torn);
      vec3 st = mix(belly, band, open);
      { // scud: dark rags far below the lid, racing, thinning out as they go
        vec2 g2 = d.xz / (d.y + 0.10), s2 = vec2(dot(g2, w) * 0.62, dot(g2, across)) + aCloudOff * vec2(6.5, 0.0);
        float r0 = texture2D(tNoise, s2 * 0.21 + 0.37).r, r1 = texture2D(tNoise, s2 * 0.62 + bend0).r, r2 = texture2D(tNoise, s2 * 1.9 - bend0).g;
        float rag = r0 * 0.50 + r1 * 0.32 + r2 * 0.18, sc = smoothstep(0.48, 0.80, rag) * smoothstep(0.02, 0.16, d.y) * 0.62;
        st = mix(st, mix(aCloudShade * 0.36, aCloudLit * 0.24, smoothstep(0.66, 0.54, rag)) + band * 0.10 * smoothstep(0.62, 0.53, rag) * smoothstep(0.35, 0.05, d.y), sc);
      }
      { // and far off, rain let down in curtains, slanting with the wind
        vec2 h = normalize(d.xz + 1e-4); float slant = d.y * 0.55 * (h.x * w.y - h.y * w.x);
        vec2 hs = h + vec2(-h.y, h.x) * slant;
        float veil = texture2D(tNoise, hs * 0.115 + aCloudOff * 0.06 + 0.13).r * 0.7 + texture2D(tNoise, hs * 0.31 + aCloudOff * 0.10).r * 0.3, line = texture2D(tNoise, hs * 1.7 + vec2(0.0, d.y * 0.10)).g;
        float fall = smoothstep(0.47, 0.62, veil) * smoothstep(0.30, 0.03, d.y) * (0.72 + 0.6 * (line - 0.4));
        st = mix(st, mix(aCloudShade * 0.62, aHorizon * 0.8, 0.30), clamp(fall, 0.0, 1.0) * 0.86);
      }
      float k = smoothstep(0.25, 0.78, aStorm);
      cl = mix(cl, vec4(st, 1.0), k);
    }
    if (aLid > 0.01) { // one ceiling, with hardly a fold in it, a little brighter where the sun would be
      vec2 g = d.xz / (d.y + 0.30); float fold = textureLod(tNoise, g * 0.11 + aCloudOff * 0.4, 2.0).r * 0.6 + textureLod(tNoise, g * 0.31 + aCloudOff * 0.5, 2.0).r * 0.4;
      cl = mix(cl, vec4(mix(aCloudShade, aCloudLit, clamp(0.55 + (fold - 0.5) * 0.9 + 0.35 * pow(max(dot(d, aDiscDir), 0.0), 3.0) - 0.25 * d.y, 0.0, 1.0)), 1.0), aLid * (1.0 - smoothstep(0.25, 0.78, aStorm) * 0.6));
    }
    if (aBank > 0.01 && d.y < 0.20) { // a long bank far out over the open sea to the north-west, its heads in the light and its foot in the haze
      vec2 dh = normalize(d.xz), sea0 = vec2(-0.71, -0.71); float s0 = dot(dh, vec2(sea0.y, -sea0.x)), out0 = smoothstep(0.05, 0.62, dot(dh, sea0) + (texture2D(tNoise, vec2(s0 * 0.4, 0.3)).r - 0.5) * 0.5);
      vec2 bp = vec2(s0 * 2.0 + aCloudOff.x * 0.05, d.y * 3.6); float r1 = texture2D(tNoise, vec2(bp.x * 0.30 + 0.1, 0.71)).r, r2 = texture2D(tNoise, bp * 1.5 + 0.2).r, r3 = texture2D(tNoise, bp * 4.3 + 0.5).r, r4 = texture2D(tNoise, bp * 11.0).r;
      float top0 = (0.022 + 0.100 * smoothstep(0.26, 0.76, r1)) * out0, lump = (r2 - 0.5) * 0.050 + (r3 - 0.5) * 0.024 + (r4 - 0.5) * 0.009, in0 = top0 + lump * out0 - d.y;
      // which way each head faces: the light comes round the upper side of it
      float up2 = texture2D(tNoise, (bp + vec2(0.015, 0.10)) * 1.5 + 0.2).r, up3 = texture2D(tNoise, (bp + vec2(0.006, 0.035)) * 4.3 + 0.5).r, face = clamp(0.88 + (r2 - up2) * 1.5 + (r3 - up3) * 0.8 - in0 * 8.5, 0.0, 1.0);
      vec3 bc = mix(mix(mix(aCloudShade, aCloudLit, 0.35), aCloudLit, smoothstep(0.0, 1.0, face)), air, 0.26 + 0.60 * smoothstep(0.045, 0.0, d.y));
      float ba = smoothstep(0.0, 0.009, in0) * smoothstep(0.0, 0.03, out0) * aBank * (1.0 - smoothstep(0.2, 0.7, aStorm)) * smoothstep(-0.005, 0.012, d.y); cl = vec4(cl.rgb + bc * ba * (1.0 - cl.a), cl.a + ba * (1.0 - cl.a));
    }
    // nothing stands in front of the last sunrise
    cl *= 1.0 - aFinale * smoothstep(0.80, 0.97, dot(d, aDiscDir)) * (1.0 - aNight);
    clear = 1.0 - cl.a;
    if (aNight > 0.02) c += stars(d) * aNight * (1.0 - smoothstep(0.2, 0.7, aStorm)) * smoothstep(0.0, 0.22, d.y);
    // high mares' tails
    if (!lid) {
      vec2 q = d.xz / (d.y + 0.22);
      float bend = texture2D(tNoise, q * 0.05 + 0.6).r - 0.5;
      vec2 cq = vec2(q.x * 0.9 + q.y * 0.44, q.y * 0.9 - q.x * 0.44) + bend * vec2(0.15, 0.5);
      float ci = texture2D(tNoise, cq * vec2(0.10, 0.17) + aCloudOff * 0.12).r * 1.15 * texture2D(tNoise, q * 0.12 + 0.3).r;
      float comb = texture2D(tNoise, cq * vec2(0.21, 0.62)).r * 0.60 + texture2D(tNoise, cq * vec2(0.55, 1.30) + 0.3).r * 0.28 + texture2D(tNoise, cq * vec2(1.9, 3.1)).r * 0.12;
      if (aTails > 0.01) { // a day of them: long hairs drawn out by the high wind, each sheaf hooked up at the end it came from
        vec2 tq = vec2(q.x * 0.94 - q.y * 0.34, q.y * 0.94 + q.x * 0.34) + aCloudOff * 0.15; float sway = texture2D(tNoise, tq * 0.045 + 0.2).r - 0.5;
        tq.y += sway * 0.55 + 0.045 * tq.x * tq.x * sign(tq.x + 0.3) * 0.5; float sheaf = texture2D(tNoise, tq * vec2(0.085, 0.19) + 0.45).r, hair = texture2D(tNoise, tq * vec2(0.13, 1.15)).r * 0.50 + texture2D(tNoise, tq * vec2(0.30, 2.9) + 0.4).r * 0.32 + texture2D(tNoise, tq * vec2(0.8, 6.5) + 0.7).r * 0.18;
        float veil0 = smoothstep(0.47, 0.70, sheaf); c = mix(c, aCloudLit * 0.92 + air * 0.08, aTails * veil0 * (0.06 + 0.62 * smoothstep(0.38, 0.68, hair + (sheaf - 0.5) * 0.35)) * smoothstep(0.03, 0.22, d.y) * (1.0 - aStorm));
      }
      c = mix(c, mix(aCloudLit, air, 0.35), smoothstep(0.18, 0.56, ci) * smoothstep(0.32, 0.86, comb) * 0.34 * smoothstep(0.02, 0.25, d.y) * (1.0 - aStorm));
    }
    float sd = dot(d, aDiscDir), md = dot(d, aMoonDir);
    c += aHorizonSun * smoothstep(0.99955, 0.99985, sd) * 16.0 * aDisc * smoothstep(-0.012, 0.0, d.y);
    c += vec3(0.85, 0.93, 1.0) * smoothstep(0.99962, 0.99978, md) * (1.5 + 1.2 * texture2D(tNoise, d.xy * 9.0).r) * aMoon;
    if (aAurora > 0.01) c += aurora(d) * aAurora;
    c = c * clear + cl.rgb;
    if (aVeil.y > 0.01 && d.y < 0.42) {
      // a shower standing off over the sea, slanting down out of its cloud
      vec2 h = normalize(d.xz + 1e-4), to = vec2(sin(aVeil.x), cos(aVeil.x));
      float side = h.x * to.y - h.y * to.x + d.y * 0.42, ahead = dot(h, to);
      float ragged = texture2D(tNoise, vec2(side * 0.9 + 0.2, 0.31)).r - 0.5;
      float streak = texture2D(tNoise, vec2(side * 3.6, d.y * 0.35 + aTime * 0.016)).g;
      float v = smoothstep(0.52, 0.16, abs(side) + ragged * 0.35) * step(0.0, ahead) * smoothstep(0.40, 0.14, d.y + ragged * 0.2) * (0.55 + 0.9 * (streak - 0.3));
      c = mix(c, mix(aCloudShade, aHorizon, 0.12) * 0.66, clamp(v, 0.0, 1.0) * aVeil.y * 0.80);
    }
    if (aShafts > 0.01 && d.y < 0.75) {
      // light let down through the holes: every line of it points back to the sun, and it shows where the air under the cloud is thick
      vec3 S = normalize(vec3(aDiscDir.x, max(aDiscDir.y, 0.22), aDiscDir.z)), U = normalize(cross(S, vec3(0.0, 1.0, 0.0))), V = cross(S, U);
      vec2 q = vec2(dot(d, U), dot(d, V)); float down = dot(d, S), off = length(q), a = atan(q.x, q.y);
      float slow = aCloudOff.x * 0.9 + aCloudOff.y * 0.7;
      float ray = textureLod(tNoise, vec2(a * 0.55 + slow, 0.37), 3.0).r * 0.50 + textureLod(tNoise, vec2(a * 1.45 - slow, 0.71), 3.0).r * 0.32 + textureLod(tNoise, vec2(a * 3.7 + slow, 0.13), 3.0).r * 0.18;
      float v = smoothstep(0.44, 0.66, ray) * smoothstep(-0.10, 0.45, down) * smoothstep(0.03, 0.22, off) * exp(-off * 0.9) * smoothstep(S.y - 0.02, S.y - 0.24, d.y) * smoothstep(-0.01, 0.10, d.y);
      c += (aHorizonSun * 0.42 + aSunCol * 0.03) * v * aShafts * aDisc;
    }
    // lightning inside the cloud, brightest where it struck
    if (aFlash > 0.0) {
      vec3 fd = normalize(aFlashPos - cameraPosition);
      float fl = pow(max(dot(normalize(d.xz + 1e-4), normalize(fd.xz + 1e-3)), 0.0), 5.0);
      float bl = texture2D(tNoise, d.xz / (d.y + 0.3) * 0.5).g;
      c += vec3(0.62, 0.74, 1.0) * aFlash * (0.10 + 1.7 * fl * bl) * cl.a;
    }
  }
  if (aMist.x > 1e-5) c = mix(c, skMistCol(d), 1.0 - exp(-skMist(cameraPosition, d, 20000.0)));
  if (aSquall.w > 1e-5 && d.y > -0.02) c = mix(c, skSquallCol(max(d.y, 0.0) * 900.0), 1.0 - exp(-skSquall(cameraPosition, d, 5000.0)));
  { // the lowest sky is seen through the same air as the farthest sea, so the two meet without a line; a full gale keeps its pale band
    float meet = exp(-max(d.y, 0.0) * mix(46.0, 20.0, aStorm)) * (1.0 - smoothstep(0.78, 0.95, aStorm)) * (1.0 - 0.9 * pow(max(dot(d, aDiscDir), 0.0), 40.0) * aDisc);
    if (meet > 0.01) { vec4 hz = skHaze(cameraPosition, cameraPosition + normalize(vec3(d.x, -0.012, d.z)) * max(6000.0, cameraPosition.y * 80.0)); c = mix(c, hz.rgb, meet * hz.w); }
  }
  // below the horizon the dome only ever shows through haze
  gl_FragColor = vec4(clamp(c, 0.0, 200.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky {
  readonly object: THREE.Mesh;
  constructor(clouds: CloudMap['uniforms'], aurora: number) {
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, ...clouds }, defines: { AURORA: aurora, TEX: `${(shared.tNoise.value!.image as { width: number }).width}.0` },
      vertexShader: /* glsl */ `varying vec3 vDir; void main() {
        vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.object = new THREE.Mesh(new THREE.IcosahedronGeometry(100, 4), m);
    this.object.frustumCulled = false;
    this.object.renderOrder = 5; // after solid things, so hidden sky costs nothing
    this.object.matrixAutoUpdate = false;
    this.object.name = 'sky';
  }
  dispose() { this.object.geometry.dispose(); (this.object.material as THREE.Material).dispose(); }
}
