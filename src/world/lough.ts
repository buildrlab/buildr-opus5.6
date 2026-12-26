import * as THREE from 'three';
import type { Collider, Ctx, GameState } from '../core/types';
import { shared } from './atmosphere';
import { Builder, Surf } from './build';
import { CLOUDMAP, type CloudMap } from './clouds';
import { ATM, LAND } from './glsl';
import type { Island, LoughPlan, P3 } from './island';
import { LANDTEX, TURF, type LandTextures } from './land';
import { clamp, lerp, smooth } from './noise';

/** What a surface out of doors is lit by, for the plain shaders below: sky from above, sun, and the lighthouse beams */
const LIT = /* glsl */ `
vec3 skLit(vec3 p, vec3 n) { return aAmbSky * (0.62 + 0.38 * n.y) * 0.86 + aSunCol * skSunAt(p) * max(dot(n, aSunDir), 0.0) * 0.36 + skBeams(p, n) * 0.4; }
`;

/**
 * A lough in a hollow high on the mountain, under a crag with a waterfall. The water is black with peat and mostly still,
 * so what it shows is the crag and the sky: each pixel of it looks along its reflected ray through the height map.
 */
export class Lough {
  readonly object = new THREE.Group();
  /** The flat stone on the shore, to sit on */
  readonly seat?: { x: number; y: number; z: number; yaw: number };
  readonly plan?: LoughPlan;
  private haze = { value: 0 };
  private trash: { dispose(): void }[] = [];
  private near: THREE.Object3D[] = [];
  private at = new THREE.Vector3(0, -1e6, 0);

  constructor(ctx: Ctx, island: Island, built: THREE.Material, colliders: Collider[], tex: LandTextures, clouds: CloudMap['uniforms']) {
    this.object.name = 'lough';
    const l = island.lough;
    if (!l) return;
    this.at.set(l.x, l.level, l.z);
    this.seat = { ...l.seat }; this.plan = l;
    const low = ctx.quality === 'low', r = ctx.rng('world/loughside');
    this.water(l, island, tex, clouds, ctx.quality);
    this.running(l, island);
    this.vapour(l, r, tex, low);
    this.reeds(l, island, r, low);
    // places from a stream of their own: what stands here must not depend on the quality
    this.stones(l, island, ctx.rng('world/loughstones'), ctx.rng('world/loughgrain'), low, built, colliders);
  }

  private water(l: LoughPlan, island: Island, tex: LandTextures, clouds: CloudMap['uniforms'], quality: Ctx['quality']) {
    const pos = [0, 0, 0], idx: number[] = [], S = 72;
    for (let i = 0; i < S; i++) {
      const a = (i / S) * Math.PI * 2; let d = l.r * 0.8;
      while (island.loughAt(l.x + Math.cos(a) * d, l.z + Math.sin(a) * d) < 1.6) d += 0.4;
      pos.push(Math.cos(a) * d, 0, Math.sin(a) * d); idx.push(0, 1 + ((i + 1) % S), 1 + i);
    }
    const g = new THREE.BufferGeometry(), foot = l.fall[l.fall.length - 1];
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const steps = { low: 13, medium: 20, high: 28 }[quality];
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, ...tex, ...clouds, uFoot: { value: new THREE.Vector4(foot.x, foot.z, l.x, l.z) }, uFall: { value: l.fall.filter((_, k) => k >= l.fall.length - 13).slice(0, 13).map((p) => new THREE.Vector3(p.x, p.y, p.z)) } },
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `
#define STEPS ${steps}
${ATM}\n${LAND}\n${LANDTEX}\n${CLOUDMAP}\n${TURF}\n${LIT}
varying vec3 vP; uniform vec4 uFoot; uniform vec3 uFall[13];
void main() {
  float depth = vP.y - skHeight(vP.xz);
  if (depth < -0.01) discard;
  vec3 v = vP - cameraPosition; float L = length(v); v /= L;
  vec2 q = vP.xz;
  // cat's paws: patches where the wind just touches it, and glass between them
  float paw = smoothstep(0.50, 0.72, texture2D(tNoise, q * 0.011 + aWindDir * aTime * -0.0035).r * 0.65 + texture2D(tNoise, q * 0.027 - aTime * 0.0012).b * 0.35 + 0.10 * aWindPow);
  float amp = (0.006 + 0.030 * paw + 0.05 * aStorm) / (1.0 + L * 0.010);
  vec2 w1 = q * 0.21 + aWindDir * aTime * -0.022, w2 = q.yx * 0.56 + aTime * 0.017;
  vec2 rip = vec2(texture2D(tNoise, w1).a - 0.5, texture2D(tNoise, w1 + 0.37).a - 0.5) + 0.7 * vec2(texture2D(tNoise, w2).a - 0.5, texture2D(tNoise, w2 + 0.61).a - 0.5);
  // rings running out from the foot of the fall
  vec2 fd = q - uFoot.xy; float fl = length(fd) + 1e-3, near = exp(-fl * 0.16);
  rip += (fd / fl) * sin(fl * 3.4 - aTime * 5.2 + rip.x * 3.0) * near * 3.2 / (1.0 + amp * 40.0);
  float wet = max(aStorm * 0.9, aRain);
  if (wet > 0.05) for (int k = 0; k < 2; k++) { // drops
    vec2 g = q * (k == 0 ? 2.1 : 3.3) + float(k) * 7.3, gi = floor(g); float t = aTime * 1.4 + fract(sin(dot(gi, vec2(127.1, 311.7))) * 43758.5);
    vec2 o = fract(sin(vec2(dot(gi + floor(t), vec2(269.5, 183.3)), dot(gi + floor(t), vec2(419.2, 371.9)))) * 43758.5) * 0.6 + 0.2, e = fract(g) - o;
    float d = length(e) + 1e-3, a = fract(t); rip += (e / d) * smoothstep(0.07, 0.0, abs(d - a * 0.4)) * (1.0 - a) * 6.0 * wet / (1.0 + L * 0.06);
  }
  vec3 n = normalize(vec3(-rip.x * amp, 1.0, -rip.y * amp));
  vec3 rd = reflect(v, n); rd.y = max(rd.y, 0.012); rd = normalize(rd);

  // along the reflected ray until it meets the hill
  float t = 0.7, t0 = 0.0; bool hit = false;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = vP + rd * t;
    if (p.y < skHeight(p.xz)) { hit = true; break; }
    t0 = t; t = t * ${(Math.pow(170 / 0.7, 1 / steps)).toFixed(4)} + 0.02;
  }
  vec3 sky;
  if (hit) {
    for (int i = 0; i < 8; i++) { float m = 0.5 * (t0 + t); vec3 p = vP + rd * m; if (p.y < skHeight(p.xz)) t = m; else t0 = m; }
    vec3 p = vP + rd * t, hn = skNormal(p.xz); vec4 sp = texture2D(tSplat, skTexM(p.xz)); float cav = texture2D(tGround, skTex(p.xz)).b;
    float bed = texture2D(tNoise, vec2(dot(p.xz, vec2(0.024, -0.018)), p.y * 0.17), 2.2).b; bed = mix(0.46, bed, 0.50);
    vec3 rock = mix(vec3(0.105, 0.105, 0.112), vec3(0.285, 0.265, 0.235), smoothstep(0.28, 0.66, bed));
    vec3 land = mix(skTurf(p.xz, sp.g, p.y), rock, smoothstep(0.86, 0.72, hn.y));
    land = mix(land, vec3(0.30, 0.24, 0.16), sp.r * 0.7);
    if (aSnow > 0.01) land = mix(land, vec3(0.66, 0.71, 0.78), aSnow * 0.75 * smoothstep(0.60, 0.88, hn.y));
    land *= mix(0.55, 1.25, smoothstep(0.22, 0.80, cav));
    float torn = smoothstep(0.34, 0.62, texture2D(tNoise, vec2(dot(p.xz, vec2(0.21, 0.17)) + rip.x * 0.05, p.y * 0.045 + aTime * 0.09)).g + rip.y * 0.10);
    for (int i = 0; i < 12; i++) { // the fall stands in it as a pale streak, torn by the ripples
      vec3 a = uFall[i], b = uFall[i + 1] - a; float s = clamp(dot(p - a, b) / dot(b, b), 0.0, 1.0);
      land = mix(land, vec3(0.46, 0.50, 0.52), (0.18 + 0.62 * torn) * smoothstep(1.35, 0.25, length((p - a - b * s) * vec3(1.0, 0.5, 1.0))));
    }
    sky = land * skLit(p, hn);
    vec4 hz = skHaze(vP, p); sky = mix(sky, hz.rgb, hz.w);
  } else {
    sky = skAir(rd); vec4 cl = skCloudAt(rd, 0.0); sky = sky * (1.0 - cl.a) + cl.rgb;
    sky += aSunCol * pow(max(dot(rd, aSunDir), 0.0), 900.0) * 5.0 * skSunAt(vP);
  }
  float fr = 0.045 + 0.955 * pow(1.0 - max(dot(n, -v), 0.0), 4.0);
  // brown as stout over the shallows, black further out
  float out0 = length(q - uFoot.zw), dark = smoothstep(0.05, 0.50, depth);
  vec3 light = aAmbSky * 0.55 + aSunCol * skSunAt(vP) * (0.05 + 0.16 * max(aSunDir.y, 0.0));
  vec3 c = mix(vec3(0.115, 0.066, 0.026), vec3(0.010, 0.012, 0.013), dark) * light;
  c = mix(c, sky, clamp(fr * 1.12 + 0.10, 0.0, 1.0));
  float alpha = max(smoothstep(-0.01, 0.40, depth) * 0.97, fr * smoothstep(0.0, 0.05, depth));
  // froth where the fall comes in, drifting off in flecks
  float lace = texture2D(tNoise, q * 0.33 + fd / fl * aTime * -0.02).g, fine = texture2D(tNoise, q * 1.1 - fd / fl * aTime * 0.05).a;
  float froth = smoothstep(0.62, 0.30, fl * 0.20 - 0.10 + lace * 0.35 + fine * 0.30) + 0.35 * smoothstep(0.045, 0.0, abs(lace - 0.5)) * exp(-fl * 0.13);
  // a line of ice along the edge in the cold
  float ice = aSnow * smoothstep(0.40, 0.18, depth + (lace - 0.5) * 0.34);
  c = mix(c, vec3(0.62, 0.70, 0.76) * light * 1.5 + sky * 0.25, ice * 0.6); alpha = max(alpha, ice * 0.75);
  froth = clamp(froth, 0.0, 1.0); c = mix(c, vec3(0.84, 0.88, 0.88) * skLit(vP, vec3(0.0, 1.0, 0.0)) * 1.15, froth * 0.85); alpha = max(alpha, froth * 0.9);
  c += skBeams(vP, n) * 0.05;
  vec4 hz = skHaze(cameraPosition, vP);
  gl_FragColor = vec4(mix(c, hz.rgb, hz.w), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(l.x, l.level, l.z); mesh.renderOrder = 9; mesh.name = 'loughwater';
    this.object.add(mesh); this.trash.push(g, m);
  }

  /** The fall, the beck above it and the stream below, as ribbons lying on the ground */
  private running(l: LoughPlan, island: Island) {
    const pos: number[] = [], nor: number[] = [], inf: number[] = [], idx: number[] = [];
    const ribbon = (raw: P3[], wide: (k: number) => number, last: boolean) => {
      if (raw.length < 3) return;
      // finer than the ground it lies on, and never under it
      const pts: P3[] = [];
      for (let k = 0; k < raw.length - 1; k++) for (let e = 0; e < 3; e++) { const t = e / 3, a = raw[k], b = raw[k + 1]; pts.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) }); }
      pts.push(raw[raw.length - 1]);
      let s = 0; const base = pos.length / 3, n = pts.length;
      for (let k = 0; k < n; k++) {
        const p = pts[k], a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, h = Math.hypot(dx, dz) || 1, len = Math.hypot(h, dy);
        if (k) s += Math.hypot(p.x - pts[k - 1].x, p.y - pts[k - 1].y, p.z - pts[k - 1].z);
        const drop = clamp(-dy / len, 0, 1), W = wide(k / (n - 1)) * (1 + 2.5 * smooth(0.5, 0.95, drop)), sx = -dz / h, sz = dx / h;
        // steep water stands off the rock a little
        const nx = (dx / h) * drop, ny = h / len, nz = (dz / h) * drop, off = 0.05 + 0.35 * smooth(0.45, 0.9, drop);
        for (const u of [-1, -0.33, 0.33, 1]) {
          const x = p.x + sx * u * W + nx * off, z = p.z + sz * u * W + nz * off;
          const y = Math.max(p.y + 0.10 + ny * off * 0.4, drop < 0.5 && Math.abs(u) < 1 ? island.heightAt(x, z) + 0.04 : -99) - (Math.abs(u) === 1 ? 0.10 : 0);
          pos.push(x, y, z); nor.push(nx, ny, nz); inf.push(u * W, s, drop, u);
        }
        if (k) for (let u = 0; u < 3; u++) { const o = base + (k - 1) * 4 + u; idx.push(o, o + 1, o + 4, o + 1, o + 5, o + 4); }
      }
      // springs out of the ground, and is lost in it again
      for (let k = 0; k < n; k++) for (let u = 0; u < 4; u++) { const e = Math.min(smooth(0, 5, k), last ? smooth(n - 1, n - 7, k) : 1); if (e < 1) inf[(base + k * 4 + u) * 4 + 3] = Math.sign(inf[(base + k * 4 + u) * 4 + 3]) * lerp(1, Math.abs(inf[(base + k * 4 + u) * 4 + 3]), e); }
    };
    ribbon(l.fall, (t) => lerp(0.55, 1.15, smooth(0, 0.6, t)), false);
    ribbon(l.stream, (t) => lerp(0.8, 1.05, t), true);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aRun', new THREE.Float32BufferAttribute(inf, 4)); g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, uFoot: { value: l.level } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `${ATM}\nattribute vec4 aRun; varying vec4 vR; varying vec3 vW, vN;
        void main() {
          vR = aRun; vW = position; vN = normal;
          float d = distance(position, cameraPosition), steep = smoothstep(0.45, 0.85, aRun.z);
          // far off the ground is drawn more roughly: come forward of it, and keep the white line wide enough to see
          vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), position - cameraPosition));
          vec4 c = projectionMatrix * viewMatrix * vec4(position + side * aRun.w * steep * max(0.0, d * 0.0042 - 0.6) * sign(dot(side, vec3(1.0))), 1.0);
          vec4 f = projectionMatrix * viewMatrix * vec4(position + normalize(cameraPosition - position) * min(d * 0.4, 0.05 + d * 0.022), 1.0);
          c.z = f.z / f.w * c.w; gl_Position = c;
        }`,
      fragmentShader: /* glsl */ `${ATM}\n${LAND}\n${LIT}\nuniform float uFoot; varying vec4 vR; varying vec3 vW, vN;
        void main() {
          float steep = smoothstep(0.30, 0.80, vR.z), d = distance(vW, cameraPosition), e = abs(vR.w);
          // Falling water: a main rope and two lesser ones, each finding its own way down the rock, with thin veils between.
          // Every couple of metres a ledge breaks it, and it goes on wider and whiter below. All of it drops at six or seven metres a second.
          float x = vR.x, run = vR.y, low = smoothstep(9.0, 0.0, vW.y - uFoot);
          float a = texture2D(tNoise, vec2(x * 0.90, run * 0.045 - aTime * 0.30)).a, mid = texture2D(tNoise, vec2(x * 0.26 + 0.3, run * 0.018 - aTime * 0.125)).a, surge = texture2D(tNoise, vec2(x * 0.10 + 0.6, run * 0.030 - aTime * 0.19)).r;
          float lv = run * 0.42 + 0.30 * sin(x * 1.7 + run * 0.3) + 0.2 * mid, hit = fract(sin(floor(lv) * 12.99) * 43758.5), burst = exp(-fract(lv) * 4.5) * smoothstep(0.25, 0.8, hit);
          vec3 at = (vec3(texture2D(tNoise, vec2(0.13, run * 0.040)).r, texture2D(tNoise, vec2(0.57, run * 0.033)).r, texture2D(tNoise, vec2(0.81, run * 0.047)).r) - 0.5) * vec3(1.6, 2.6, 2.6) * mix(1.0, 0.30, low) + vec3(0.0, 0.62, -0.58) * (0.35 + 0.65 * low); // it comes down on the middle of the pool
          vec3 wide = vec3(0.40, 0.19, 0.17) * (1.0 + 0.9 * burst + 0.7 * low), g3 = (vec3(x) - at) / wide;
          float dens = dot(exp(-g3 * g3), vec3(1.0, 0.72, 0.60)) + 0.15 * smoothstep(1.7 + 0.5 * low, 0.3, abs(x)) * (0.4 + burst);
          float th = a * 0.55 + mid * 0.45, fallA = smoothstep(0.06, 1.20, dens * (0.34 + 1.30 * smoothstep(0.34, 0.72, th) + 0.55 * burst * smoothstep(0.30, 0.55, a)) * (0.40 + 1.0 * surge)) * smoothstep(1.0, 0.8, e);
          float seep = texture2D(tNoise, vec2(x * 0.33 + 0.2, run * 0.022)).r * 0.6 + texture2D(tNoise, vec2(x * 1.1, run * 0.05)).g * 0.4; // it finds its way down in long dark tongues
          float wet = 0.64 * smoothstep(1.0, 0.50, e + (seep - 0.5) * 1.1); // the rock round it is black with spray
          // on the flat: brown water over stones, broken by riffles
          float rf = texture2D(tNoise, vec2(vR.x * 0.30, vR.y * 0.11 - aTime * 0.10)).g * 0.6 + texture2D(tNoise, vec2(vR.x * 0.8, vR.y * 0.32 - aTime * 0.21)).a * 0.4;
          float broken = smoothstep(0.60 - 0.22 * smoothstep(0.08, 0.4, vR.z), 0.74, rf);
          vec3 v = normalize(vW - cameraPosition), n = normalize(vec3((rf - 0.5) * 0.5, 1.0, (a - 0.5) * 0.5)), lit = skLit(vW, normalize(vN + vec3(0.0, 0.6, 0.0)));
          float fr = 0.06 + 0.8 * pow(1.0 - max(dot(-v, n), 0.0), 3.0);
          vec3 r = reflect(v, n); r.y = abs(r.y);
          vec3 beck = mix(vec3(0.045, 0.030, 0.016) * lit, skAir(normalize(r)) * 0.8, fr) + aSunCol * skSunAt(vW) * pow(max(dot(r, aSunDir), 0.0), 60.0) * 0.8;
          vec3 foam = vec3(0.82, 0.88, 0.90) * lit * 1.12;
          vec3 col = mix(mix(beck, foam, broken * 0.75), mix(foam * vec3(0.30, 0.36, 0.40), foam * 0.98, smoothstep(0.20, 0.95, fallA) * (0.35 + 0.85 * smoothstep(0.38, 0.68, th))) * mix(0.03, 1.0, smoothstep(0.0, 0.22, fallA)), steep);
          float alpha = mix(smoothstep(1.0, 0.72, e + (rf - 0.5) * 0.35) * 0.86, max(fallA * 0.96, wet * (1.0 - fallA)), steep);
          // from far off: the same ropes and ledges, drawn broadly enough to be seen, with the black rock on either side
          float away = smoothstep(55.0, 140.0, d);
          if (away > 0.0) {
            float knot = texture2D(tNoise, vec2(x * 0.05 + 0.2, run * 0.021 - aTime * 0.09)).r * 0.6 + texture2D(tNoise, vec2(x * 0.16, run * 0.055 - aTime * 0.21)).g * 0.4;
            vec2 rope = (vec2(x) - at.xy) / (vec2(0.62, 0.36) * (1.0 + 0.6 * burst + 0.8 * low)); float farA = clamp(dot(exp(-rope * rope), vec2(1.0, 0.75)), 0.0, 1.0) * smoothstep(0.34, 0.60, knot + 0.16 * burst + 0.06 * low);
            // farther still the gaps close: one thin uneven thread from the lip to the pool, over the gentler steps as well
            float join = smoothstep(60.0, 130.0, d), lane = (x - at.x * (1.0 - 0.4 * join)) / (0.22 + 0.62 * smoothstep(0.32, 0.66, knot) + 0.30 * low + 0.25 * burst + max(0.0, d - 130.0) * 0.0016);
            farA = max(farA, join * exp(-lane * lane) * (0.55 + 0.50 * smoothstep(0.35, 0.62, knot)));
            steep = mix(steep, max(steep, smoothstep(0.06, 0.28, vR.z)), join);
            col = mix(col, mix(col, mix(vec3(0.012) * lit, foam * 0.92, smoothstep(0.05, 0.7, farA)), steep), away);
            alpha = mix(alpha, mix(smoothstep(1.0, 0.5, e) * 0.35, max(farA, wet * 0.9), steep), away);
          }
          vec4 hz = skHaze(cameraPosition, vW);
          gl_FragColor = vec4(mix(col, hz.rgb, hz.w), clamp(alpha, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 10; mesh.name = 'fall';
    this.object.add(mesh); this.trash.push(g, m);
  }

  /** Spray at the foot of the fall, and the mist that lies on the water at either end of the day */
  private vapour(l: LoughPlan, r: () => number, tex: LandTextures, low: boolean) {
    const at: number[] = [], how: number[] = [], foot = l.fall[l.fall.length - 1];
    // thin and wide and low, lying either side of where the water lands and drifting along the foot of the rock
    const ax = l.x - foot.x, az = l.z - foot.z, al = Math.hypot(ax, az) || 1, out = [ax / al, az / al];
    for (let k = 0; k < (low ? 4 : 11); k++) { const side = ((k % 2 ? 1 : -1) * (k >> 1)) / (low ? 1 : 5) * 3.6 + (r() - 0.5) * 0.7, o = 0.4 + r() * 1.5, near = 1 - Math.abs(side) / 4.6; at.push(foot.x - out[1] * side + out[0] * o, l.level + 0.15 + 0.75 * near * r(), foot.z + out[0] * side + out[1] * o, 1.7 + r() * 1.5); how.push(r(), 0.34 + 0.30 * near, 0.45 + 0.55 * near); }
    const N = low ? 12 : 26;
    for (let k = 0; k < N; k++) { const a = k * 2.4, d = l.r * 0.92 * Math.sqrt((k + 0.5) / N); at.push(l.x + Math.cos(a) * d, l.level + 0.45 + r() * 0.5, l.z + Math.sin(a) * d, 6.5 + r() * 4.5); how.push(r(), 0.16 + r() * 0.06, 0); }
    const quad = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', quad.getAttribute('position')); g.setIndex(quad.getIndex());
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); g.setAttribute('aHow', new THREE.InstancedBufferAttribute(new Float32Array(how), 3));
    g.instanceCount = at.length / 4;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, tHeight: tex.tHeight, tGround: tex.tGround, tSplat: tex.tSplat, uMist: this.haze }, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `${ATM}\nattribute vec4 aAt; attribute vec3 aHow; uniform float uMist; varying vec2 vQ; varying vec3 vW; varying float vA, vSeed;
        void main() {
          vQ = position.xy; vSeed = aHow.x;
          vec3 p = aAt.xyz; float t = aTime * 0.03 + aHow.x * 6.28;
          if (aHow.z < 0.3) p.xz += vec2(sin(t), cos(t * 0.8)) * 3.0 - aWindDir * 2.0 * aWindPow; else p.y += 0.25 * sin(aTime * 1.3 + aHow.x * 40.0);
          vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(0.0, 1.0, 0.0);
          vW = p + (rt * position.x + up * position.y * aHow.y) * aAt.w;
          vA = aHow.z > 0.3 ? 0.34 * aHow.z : uMist * 0.42;
          { vec3 e = cameraPosition - p; float d = length(e); vA *= smoothstep(1.0, 5.0, d) * (1.0 - (1.0 - step(0.3, aHow.z)) * smoothstep(0.10, 0.42, e.y / d)); } // seen from above it would be all edges
          gl_Position = projectionMatrix * viewMatrix * vec4(vW, step(0.003, vA));
        }`,
      fragmentShader: /* glsl */ `${ATM}\n${LAND}\n${LANDTEX}\n${LIT}\nvarying vec2 vQ; varying vec3 vW; varying float vA, vSeed;
        void main() {
          float e = 1.0 - dot(vQ, vQ); if (e < 0.0) discard;
          float w = texture2D(tNoise, vQ * 0.16 + vSeed * 7.0 + vec2(aTime * 0.012, aTime * -0.007)).r * 0.6 + texture2D(tNoise, vQ * 0.42 - vSeed * 3.0 - aTime * 0.013).r * 0.4;
          float lie = vW.y - skHeight(vW.xz); // it does not cut into the bank
          float a = vA * e * e * smoothstep(0.28, 0.66, w) * smoothstep(0.0, 0.8, lie);
          vec3 v = normalize(vW - cameraPosition);
          vec3 c = mix(skMistCol(v), vec3(0.85) * skLit(vW, vec3(0.0, 1.0, 0.0)), 0.45);
          vec4 hz = skHaze(cameraPosition, vW);
          gl_FragColor = vec4(mix(c, hz.rgb, hz.w), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 12; mesh.name = 'loughmist';
    this.object.add(mesh); this.near.push(mesh); this.trash.push(g, m, quad);
  }

  /** Reeds and bulrushes standing in the shallows, and water lilies beyond them */
  private reeds(l: LoughPlan, island: Island, r: () => number, low: boolean) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], sway: number[] = [];
    const turn = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), foot = l.fall[l.fall.length - 1];
    const v = (p: number[], n: number[], c: number[], s: number) => { pos.push(...p); nor.push(...n); col.push(...c); sway.push(s, p[0] * 0.7 + p[2] * 0.5); };
    const blade = (x: number, y: number, z: number, h: number, w: number, a: number, bend: number, c: number[]) => {
      const cs = Math.cos(a), sn = Math.sin(a), K = low ? 1 : 3, n = [sn * 0.5, 0.8, -cs * 0.5];
      const P = (t: number, e: number) => [x + cs * w * e * (1 - t * t) + sn * bend * t * t, y + h * t * (1 - 0.12 * bend * t), z + sn * w * e * (1 - t * t) - cs * bend * t * t];
      const C = (t: number) => c.map((q, i) => q * (0.42 + 0.72 * t) * (t > 0.8 ? [1.25, 1.05, 0.8][i] : 1));
      for (let k = 0; k < K; k++) {
        const t0 = k / K, t1 = (k + 1) / K;
        v(P(t0, -1), n, C(t0), t0 * t0 * h); v(P(t0, 1), n, C(t0), t0 * t0 * h); v(P(t1, 1), n, C(t1), t1 * t1 * h);
        if (k < K - 1) { v(P(t0, -1), n, C(t0), t0 * t0 * h); v(P(t1, 1), n, C(t1), t1 * t1 * h); v(P(t1, -1), n, C(t1), t1 * t1 * h); }
      }
    };
    const beds: { a: number; w: number }[] = [];
    for (let t = 0; t < 80 && beds.length < 6; t++) { const a = r() * 6.283; if (turn(a - l.beach) < 0.62 || turn(a - l.up) < 0.75 || turn(a - l.out) < 0.22 || beds.some((b) => turn(b.a - a) < 0.5)) continue; beds.push({ a, w: 0.16 + r() * 0.2 }); }
    for (const bed of beds) {
      const n = Math.round((low ? 46 : 150) * (0.5 + bed.w * 3)), bul = r() < 0.6;
      for (let k = 0; k < n; k++) {
        const e = (r() + r() - 1), a = bed.a + e * bed.w; let d = l.r - 5;
        while (island.loughAt(l.x + Math.cos(a) * d, l.z + Math.sin(a) * d) < 0) d += 0.3;
        d += 0.5 - Math.pow(r(), 1.3) * 4.4 * (1 - e * e * 0.7);
        const x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d, y = Math.min(island.heightAt(x, z), l.level) - 0.05;
        if (Math.hypot(x - foot.x, z - foot.z) < 6) continue;
        const H = (1.35 + r() * 0.95) * (1 - 0.35 * Math.abs(e)), tone = 0.8 + r() * 0.5, c = r() < 0.24 ? [0.36 * tone, 0.29 * tone, 0.13 * tone] : [0.105 * tone, 0.185 * tone, 0.050 * tone];
        const m = low ? 2 : 3;
        for (let q = 0; q < m; q++) blade(x + (r() - 0.5) * 0.16, y, z + (r() - 0.5) * 0.16, H * (0.7 + r() * 0.4), 0.016 + r() * 0.012, r() * 6.283, 0.10 + r() * 0.42, c);
        if (bul && k % 5 === 0) { // the brown velvet head on its stalk
          const h = H * 1.12, R = 0.030, B = [0.115, 0.055, 0.022], g = [0.13, 0.18, 0.06], s0 = h * h * 0.6;
          for (let i = 0; i < 5; i++) {
            const a0 = (i / 5) * 6.283, a1 = ((i + 1) / 5) * 6.283, S = (w: number, u: number, rad: number) => [x + Math.cos(w) * rad, y + u, z + Math.sin(w) * rad], N = (w: number) => [Math.cos(w), 0.25, Math.sin(w)];
            for (const [u0, u1, r0, r1, C] of [[0, h - 0.30, 0.006, 0.006, g], [h - 0.30, h - 0.27, 0.006, R, B], [h - 0.27, h - 0.06, R, R, B], [h - 0.06, h - 0.03, R, 0.004, B], [h - 0.03, h + 0.13, 0.004, 0.002, g]] as [number, number, number, number, number[]][]) {
              if (r0 < 0.01 && r1 < 0.01 && i % 2) continue;
              const q0 = s0 * (u0 / h) ** 2, q1 = s0 * (u1 / h) ** 2;
              v(S(a0, u0, r0), N(a0), C, q0); v(S(a0, u1, r1), N(a0), C, q1); v(S(a1, u1, r1), N(a1), C, q1); v(S(a0, u0, r0), N(a0), C, q0); v(S(a1, u1, r1), N(a1), C, q1); v(S(a1, u0, r0), N(a1), C, q0);
            }
          }
        }
      }
      // lilies in the lee of the reeds
      for (let k = 0; k < (low ? 7 : 20); k++) {
        const a = bed.a + (r() - 0.5) * bed.w * 2.4, d = l.r - 5.2 - r() * 4.6, x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d, R = 0.13 + r() * 0.13, y = l.level + 0.012 + r() * 0.008, o = r() * 6.283, t = 0.8 + r() * 0.5;
        if (island.loughAt(x, z) > -1.6 || Math.hypot(x - foot.x, z - foot.z) < 9) continue;
        const c = r() < 0.15 ? [0.20 * t, 0.12 * t, 0.05 * t] : [0.060 * t, 0.135 * t, 0.045 * t], S = low ? 6 : 10;
        for (let i = 0; i < S; i++) { const a0 = o + 0.18 + (i / S) * 5.92, a1 = o + 0.18 + ((i + 1) / S) * 5.92; v([x, y, z], [0, 1, 0], c.map((q) => q * 1.25), 0); v([x + Math.cos(a1) * R, y, z + Math.sin(a1) * R], [0, 1, 0], c, 0); v([x + Math.cos(a0) * R, y, z + Math.sin(a0) * R], [0, 1, 0], c, 0); }
        if (r() < 0.3) for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 7; i++) { // a white cup of petals round a yellow heart
          const w = o + (i + ring * 0.5) * 0.898, e = 0.085 - ring * 0.03, u = 0.045 + ring * 0.035, C = [0.80, 0.80, 0.76], sx = Math.cos(w), sz = Math.sin(w), cx = x + Math.cos(o) * R * 0.9, cz = z + Math.sin(o) * R * 0.9;
          v([cx, y + 0.01, cz], [0, 1, 0], [0.80, 0.55, 0.08], 0); v([cx + sx * e * 0.6 - sz * 0.022, y + u * 0.7, cz + sz * e * 0.6 + sx * 0.022], [sx * 0.4, 0.9, sz * 0.4], C, 0); v([cx + sx * e, y + u, cz + sz * e], [sx * 0.4, 0.9, sz * 0.4], C, 0);
          v([cx, y + 0.01, cz], [0, 1, 0], [0.80, 0.55, 0.08], 0); v([cx + sx * e, y + u, cz + sz * e], [sx * 0.4, 0.9, sz * 0.4], C, 0); v([cx + sx * e * 0.6 + sz * 0.022, y + u * 0.7, cz + sz * e * 0.6 - sx * 0.022], [sx * 0.4, 0.9, sz * 0.4], C, 0);
        }
      }
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 2));
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    m.customProgramCacheKey = () => 'reeds';
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${ATM}\nattribute vec2 aSway;`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          { float k = min(aSway.x, 3.0) * 0.045, w = min(aWindPow, 1.5); transformed.xz += (aWindDir * (0.5 + 1.8 * aGust * w) + vec2(sin(aTime * 1.7 + aSway.y), cos(aTime * 1.3 + aSway.y * 1.4)) * 0.55) * k * (0.4 + w); }`);
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n if (aSnow > 0.01) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.40, 0.34) * (0.3 + dot(diffuseColor.rgb, vec3(1.6))), aSnow * 0.5);')
        .replace('#include <opaque_fragment>', /* glsl */ `
          { vec3 tv = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);
            outgoingLight += diffuseColor.rgb * vec3(1.4, 1.2, 0.5) * aSunCol * skSun * pow(max(dot(tv, aSunDir), 0.0), 3.0) * 0.9; }
          #include <opaque_fragment>`);
    };
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = !low; mesh.castShadow = !low; mesh.name = 'reeds';
    this.object.add(mesh); this.near.push(mesh); this.trash.push(g, m);
    // and the same again upside down, faintly, for the water to show
    if (!low) {
      const m2 = m.clone(); m2.transparent = true; m2.opacity = 0.42; m2.depthWrite = false; m2.onBeforeCompile = m.onBeforeCompile; m2.customProgramCacheKey = m.customProgramCacheKey;
      const under = new THREE.Mesh(g, m2); under.scale.y = -1; under.position.y = 2 * l.level; under.renderOrder = 11; under.name = 'reedsinwater';
      this.object.add(under); this.near.push(under); this.trash.push(m2);
    }
  }

  private stones(l: LoughPlan, island: Island, r: () => number, grain: () => number, low: boolean, built: THREE.Material, colliders: Collider[]) {
    const h = island.heightAt, b = new Builder(grain, low), turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), foot = l.fall[l.fall.length - 1];
    b.at(0, 0, 0, 0);
    const edge = (a: number, off: number): [number, number] => { let d = l.r - 5; while (island.loughAt(l.x + Math.cos(a) * d, l.z + Math.sin(a) * d) < 0) d += 0.2; return [l.x + Math.cos(a) * (d + off), l.z + Math.sin(a) * (d + off)]; };
    const rock = (x: number, z: number, w: number, k = 0.6) => {
      const y = Math.max(h(x, z), l.level - 0.45);
      b.set(Surf.Stone, [0x7d7a74, 0x6d6b66, 0x8d8981][Math.floor(r() * 3)]); b.rock(x, y - 0.22 * w, z, w, w * k * 1.15, w * (0.7 + r() * 0.4));
      if (w > 0.95) colliders.push({ kind: 'cylinder', x, z, r: w * 0.46, y0: y - 1, y1: y + w * k * 0.82 });
    };
    // fallen from the crag, biggest at its foot, some of them standing in the water
    for (let k = 0; k < 46; k++) {
      const a = l.up + (r() + r() - 1) * 1.05, [x, z] = edge(a, 2.6 - Math.pow(r(), 0.7) * 5);
      if (Math.hypot(x - foot.x, z - foot.z) < 1.9 || h(x, z) > l.level + 1.4) continue;
      rock(x, z, 0.45 + r() * r() * 2.4, 0.5 + r() * 0.45);
    }
    // two that part the water at the foot of the fall
    for (const s of [-1, 1]) { const a = Math.atan2(foot.z - l.z, foot.x - l.x), x = foot.x - Math.sin(a) * s * 2.4, z = foot.z + Math.cos(a) * s * 2.4; rock(x, z, 1.7 + r() * 0.6, 0.7); }
    // a few round the open shore, kept off the beach
    for (let k = 0; k < 26; k++) { const a = r() * 6.283; if (Math.abs(turn(a - l.beach)) < 0.4 || Math.abs(turn(a - l.up)) < 1) continue; const [x, z] = edge(a, (r() - 0.45) * 2.6); rock(x, z, 0.35 + r() * r() * 1.1); }
    // down the banks of the stream and the beck
    for (const line of [l.stream, l.fall.slice(0, -3)]) for (let k = 2; k < line.length - 1; k++) for (const s of [-1, 1]) {
      if (r() > 0.42) continue;
      const p = line[k], q = line[k + 1], e = Math.hypot(q.x - p.x, q.z - p.z) || 1, d = 1.15 + r() * 0.6, x = p.x - ((q.z - p.z) / e) * d * s, z = p.z + ((q.x - p.x) / e) * d * s;
      if (island.pathAt(x, z) < 0.1 || island.loughAt(x, z) < 3) rock(x, z, 0.28 + r() * r() * 0.75);
    }
    // blocks split off the ledges above, square still, lying as they fell; too low to stop anyone, and drawn from dice of their own
    let dn = 0.713; const dice = () => (dn = (dn * 89.17 + 0.41421) % 1);
    for (let k = 0; k < (low ? 26 : 70); k++) {
      const a = l.up + (dice() + dice() - 1) * 1.25, [x, z] = edge(a, 2.9 - Math.pow(dice(), 0.6) * 3.4), y = h(x, z), w = 0.22 + dice() * dice() * 0.62;
      if (Math.hypot(x - foot.x, z - foot.z) < 1.7 || y > l.level + 0.9 || y < l.level - 0.5) continue;
      b.at(x, y, z, dice() * 6.283); b.set(Surf.Stone, [0x7d7a74, 0x6d6b66, 0x8d8981][Math.floor(dice() * 3)]);
      b.box(0, -0.12, 0, w * (1.1 + dice() * 0.7), 0.12 + w * (0.45 + dice() * 0.35), w, { round: true, jit: 0.09, worn: true });
    }
    // the flat stone by the beach, worn by sitting
    const s = l.seat, y = h(s.x, s.z);
    b.at(s.x, y, s.z, s.yaw); b.set(Surf.Stone, 0x9a968d);
    b.box(0, -0.25, 0, 1.75, 0.67, 0.78, { round: true, jit: 0.05, worn: true });
    colliders.push({ kind: 'box', x: s.x, z: s.z, hx: 0.87, hz: 0.38, yaw: s.yaw, y0: y - 1, y1: y + 0.42 });
    b.at(0, 0, 0, 0);
    const mesh = b.mesh(built, !low); mesh.name = 'loughstones';
    this.object.add(mesh); this.near.push(mesh);
  }

  update(state: GameState, eye: THREE.Vector3) {
    const t = state.dayTime - Math.floor(state.dayTime), bell = (c: number, w: number) => Math.exp(-(((t - c) / w) ** 2));
    this.haze.value = Math.min(1, bell(0.262, 0.04) * 1.1 + bell(0.762, 0.038) + 0.3 * (smooth(0.8, 0.88, t) + smooth(0.2, 0.12, t))) * (1 - smooth(0.25, 0.6, state.storm));
    const d = eye.distanceTo(this.at), on = d < 240;
    for (const o of this.near) o.visible = on;
  }
  dispose() { this.trash.forEach((t) => t.dispose()); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
