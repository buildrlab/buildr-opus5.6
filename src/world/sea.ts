import * as THREE from 'three';
import { shared } from './atmosphere';
import { ATM, LAND, RINGS } from './glsl';
import { GRAIN } from './grain';
import { LANDTEX, type LandTextures } from './land';
import { STIR, stirs } from './cave';
import { CLOUDMAP, type CloudMap } from './clouds';

const WAVES = /* glsl */ `
const int NW = 6;
/** Rolling swell. xyz offset, and the slope for the normal. size fades waves too short for the mesh. */
vec3 skSwell(vec2 p, float mesh, float depth, out vec2 slope, out float crest) {
  vec3 o = vec3(0.0); slope = vec2(0.0); crest = 0.0;
  float st = aStorm, amp = mix(0.13, 0.86, st * st * 0.75 + st * 0.25);
  float len = 58.0, ang = 0.0, shore = smoothstep(-0.3, 9.0, depth);
  vec2 wd = normalize(aWindDir + 1e-3);
  for (int i = 0; i < NW; i++) {
    float a = ang * 0.62;
    vec2 d = mat2(cos(a), sin(a), -sin(a), cos(a)) * wd;
    float k = 6.2832 / len, w = sqrt(9.8 * k) * 0.82;
    float A = amp * len * 0.0165 * smoothstep(mesh * 1.6, mesh * 4.0, len) * mix(0.12, 1.0, shore);
    float ph = dot(d, p) * k - w * aTime + float(i) * 1.7;
    float c = cos(ph), s = sin(ph);
    o.xz += d * c * A * 0.75; o.y += s * A;
    slope += d * c * A * k;
    crest += s * A * k;
    len *= 0.64; ang = -ang + (ang > 0.0 ? -0.35 : 0.55) ;
  }
  return o;
}
`;

const vert = /* glsl */ `
${ATM}
uniform vec2 uCentre;
attribute float aMesh;
varying vec3 vP; varying vec2 vSlope; varying float vCrest; varying float vMesh;
${LANDTEX}
${LAND}
${WAVES}
void main() {
  vec2 xz = position.xz + uCentre;
  vec2 e = abs(xz) - 760.0;
  float bed = max(e.x, e.y) > 0.0 ? -42.0 : skHeight(xz);
  if (aCaveOn.y > 0.5) { vec2 q = skCaveUW(xz); if (q.x > -2.0 && q.x < 44.0 && abs(q.y) < 14.0) bed = min(bed, skCaveBed(q)); } // under the cliff
  vec3 o = skSwell(xz, aMesh, aTide - bed, vSlope, vCrest);
  vP = vec3(xz.x + o.x, aTide + o.y, xz.y + o.z);
  vMesh = aMesh;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;

const frag = (taps: number) => /* glsl */ `
#define TAPS ${taps}
${ATM}
${LAND}
${LANDTEX}
${CLOUDMAP}
${STIR}
${GRAIN}
${RINGS}
varying vec3 vP; varying vec2 vSlope; varying float vCrest; varying float vMesh;
void main() {
  vec3 v = vP - cameraPosition;
  float L = length(v);
  v /= L;
  vec2 e = abs(vP.xz) - 760.0;
  float bed = max(e.x, e.y) > 0.0 ? -42.0 : skHeight(vP.xz);
  // under the cliff the water lies over the cave's own floor
  float rockAt = -9.0, cave = 0.0; vec2 cq = vec2(-99.0, 0.0);
  if (aCaveOn.y > 0.5) {
    cq = skCaveUW(vP.xz);
    if (cq.x > -8.0 && cq.x < 44.0 && abs(cq.y) < 14.0) { rockAt = skHollow(vec3(cq.x, vP.y, cq.y)); if (rockAt < 1.0) { bed = min(bed, skCaveBed(cq)); cave = skCaveIn(vP); } }
  }
  float depth = vP.y - bed;
  if (depth < -0.02) discard;

  // two scales of drifting ripple
  vec2 wd = normalize(aWindDir + 1e-3), q = vP.xz;
  float near = 1.0 / (1.0 + L * 0.012);
  vec2 a1 = q * 0.045 + wd * aTime * -0.016, a2 = q.yx * 0.13 + wd * aTime * 0.028;
  vec4 r1 = texture2D(tNoise, a1), r2 = texture2D(tNoise, a2);
  vec4 r1x = texture2D(tNoise, a1 + vec2(0.012, 0.0)), r1z = texture2D(tNoise, a1 + vec2(0.0, 0.012));
  vec2 rip = vec2(r1x.r - r1.r, r1z.r - r1.r) * 5.0 + (vec2(r2.r, r2.a) - 0.5) * 0.5 * near;
  float chop = mix(0.16, 0.42, aStorm), close = smoothstep(46.0, 6.0, L);
  if (close > 0.0) { // small wind ripples running over the swell, and rings when it rains
    vec2 s1 = q * 0.31 - wd * aTime * 0.075, s2 = q.yx * 0.83 + vec2(wd.y, wd.x) * aTime * -0.13;
    rip += (vec2(texture2D(tNoise, s1, 0.6).g, texture2D(tNoise, s1 + 0.43, 0.6).g) - 0.5) * 0.85 * close + (vec2(texture2D(tNoise, s2, 0.8).g, texture2D(tNoise, s2 + 0.57, 0.8).g) - 0.5) * 0.45 * smoothstep(16.0, 3.0, L);
    float wetAir = max(aStorm * 0.9, aRain); if (wetAir > 0.05) rip += skRings(q) * 3.2 * wetAir * smoothstep(26.0, 5.0, L);
  }
  vec3 n = normalize(vec3(-vSlope.x - rip.x * chop, 1.0, -vSlope.y - rip.y * chop));

  // colour of the water itself, laid down in painted steps
  float dn = depth + (r1.b - 0.5) * 1.6;
  vec3 shallow = mix(vec3(0.112, 0.218, 0.176), vec3(0.120, 0.205, 0.185), aStorm);
  vec3 mid = mix(vec3(0.028, 0.128, 0.132), vec3(0.050, 0.108, 0.110), aStorm);
  vec3 deep = mix(vec3(0.010, 0.058, 0.086), vec3(0.018, 0.045, 0.053), aStorm);
  vec3 body = mix(shallow, mid, smoothstep(0.6, 4.6, dn));
  body = mix(body, deep, smoothstep(4.0, 17.0, dn));
  float sun = skSunAt(vP);
  vec3 light = aAmbSky * 0.62 + aSunCol * sun * (0.16 + 0.30 * max(aSunDir.y, 0.0));
  vec3 c = body * light;
  // light through the back of a wave
  float thin = clamp(vCrest * 1.6 + 0.15, 0.0, 1.0) * pow(max(dot(v, aSunDir) * 0.5 + 0.5, 0.0), 3.0);
  c += vec3(0.05, 0.34, 0.27) * thin * aSunCol * sun * 0.35;

  // sky on the surface
  float nv = max(dot(n, -v), 0.0);
  float fr = 0.025 + 0.90 * pow(max(1.0 - nv, 0.0), 4.2);
  fr *= mix(1.0, 0.72, smoothstep(60.0, 900.0, L));
  vec3 r = reflect(v, n);
  r.y = abs(r.y) + 0.02;
  r = normalize(r);
  vec3 sky = skAir(r);
  { // clouds in the water: many small facets blur them, more so far off, so they tint it and never lie on it like a sheet
    vec4 cl = vec4(0.0);
    for (int k = 0; k < TAPS; k++) { float a = float(k) * 2.4; cl += skCloudAt(normalize(r + vec3(cos(a), 0.45, sin(a)) * 0.045 * float(k)), 0.0); }
    cl /= float(TAPS);
    cl *= mix(0.62, 0.45, smoothstep(20.0, 300.0, L)); sky = sky * (1.0 - cl.a) + cl.rgb; }
  c = mix(c, sky, fr);

  // the sun's (or moon's) road: broken into brush dabs
  float sp = max(dot(r, aSunDir), 0.0);
  float dab = texture2D(tNoise, q * vec2(0.10, 0.10) + wd * aTime * 0.03).a * 0.6 + r2.g * 0.4;
  float road = pow(sp, 90.0) * 1.1 + pow(sp, 14.0) * smoothstep(0.55, 0.68, dab) * 0.55;
  c += aSunCol * sun * road * (0.55 + 1.6 * smoothstep(0.52, 0.66, dab));

  // foam: lace at the edge, lines rolling in, whitecaps in the wind
  float lace = texture2D(tNoise, q * 0.12 + r1.ra * 0.12).g, fine = texture2D(tNoise, q * 0.41 - wd * aTime * 0.01).g;
  float web = lace * 0.6 + fine * 0.4;
  // threads of foam: rafts of bubbles pulled apart into a net with clear water in its holes, big holes and small
  vec2 fq = q + (vec2(lace, r1.g) - 0.5) * 1.6; vec2 fx = dFdx(q), fy = dFdy(q);
  float net = 0.0, froth = web;
  if (L < 160.0) {
    float h1 = textureGrad(tGrain, vec3(fq / 7.6, 4.0), fx / 7.6, fy / 7.6).a, h2 = textureGrad(tGrain, vec3(fq.yx / 2.9 + 0.3, 4.0), fx.yx / 2.9, fy.yx / 2.9).a;
    net = max(smoothstep(0.26, 0.06, h1), 0.8 * smoothstep(0.24, 0.05, h2)); froth = mix(web, 1.0 - h2, 0.30 * smoothstep(160.0, 30.0, L));
  }
  float vein = mix(0.30, net, smoothstep(160.0, 60.0, L)) * smoothstep(0.30, 0.62, web);
  // how far to the rock or the sand: the bed's fall tells it, and against a cliff the swell breaks all along the foot
  float reach = 99.0, slam = 0.0;
  if (depth < 16.0 && L < 700.0) {
    float hx = skHeight(vP.xz + vec2(3.0, 0.0)) - bed, hz0 = skHeight(vP.xz + vec2(0.0, 3.0)) - bed, hx2 = skHeight(vP.xz - vec2(3.0, 0.0)) - bed, hz2 = skHeight(vP.xz - vec2(0.0, 3.0)) - bed;
    float climb = max(max(hx, hx2), max(hz0, hz2)); reach = depth * 3.0 / max(climb, 0.06);
    float surge = 0.5 + 0.5 * sin(aTime * 0.8 + texture2D(tNoise, q * 0.011).r * 16.0);
    slam = smoothstep(1.2, 3.0, climb) * smoothstep(-0.6, 0.4, climb - depth) * (1.0 - cave) * smoothstep(1.6 + 2.6 * surge + 4.0 * aStorm, 0.2, reach + (web - 0.5) * 3.5);
  }
  float swash = 0.35 + 0.22 * sin(aTime * 0.55 + texture2D(tNoise, q * 0.017).r * 9.0);
  float edge = smoothstep(0.16 + 0.55 * swash, 0.0, depth);
  float roll = depth * 0.95 + aTime * 0.62 + (texture2D(tNoise, q * 0.013).r - 0.5) * 7.0;
  // each wave comes in with a bright broken front and leaves lace behind it
  float back = fract(roll / 6.28318), run = smoothstep(3.4 + aStorm * 6.0, 0.5, depth) * smoothstep(0.36, 0.58, texture2D(tNoise, q * 0.021 + 0.4).r + 0.12 * aStorm + 0.10);
  float front = smoothstep(0.0, 0.03, back) * smoothstep(0.13, 0.04, back) * run, trail = smoothstep(0.02, 0.08, back) * smoothstep(0.75, 0.10, back) * run;
  float cap = smoothstep(mix(0.62, 0.20, aStorm), mix(0.95, 0.62, aStorm), vCrest + (lace - 0.5) * 0.7) * smoothstep(0.05, 0.5, aStorm + 0.12);
  float streak = smoothstep(0.62, 0.80, texture2D(tNoise, vec2(dot(q, wd) * 0.006, dot(q, vec2(-wd.y, wd.x)) * 0.05) + aTime * 0.004).b) * aStorm * 0.5;
  float foam = max(edge * max(vein * 0.8, smoothstep(0.44, 0.78, froth + (net - 0.35) * 0.30 + edge * 0.26)), max(front * smoothstep(0.38, 0.60, froth + front * 0.10) * 0.85, trail * vein * 0.75));
  foam = max(foam, max(slam * smoothstep(0.75, 0.25, 1.0 - froth) * smoothstep(0.25, 0.7, slam), slam * vein * 0.9));
  foam = max(foam, max(cap * smoothstep(0.35, 0.75, web + cap * 0.3), streak * web));
  foam *= mix(1.0, 0.35, smoothstep(250.0, 1400.0, L));
  vec3 fl = vec3(0.80, 0.86, 0.86) * (aAmbSky * 0.75 + aSunCol * sun * 0.42 * (0.35 + max(aSunDir.y, 0.0)));
  c = mix(c, fl, clamp(foam, 0.0, 1.0) * 0.92);

  float dimly = 1.0;
  if (cave > 0.0) {
    vec3 day = (aAmbSky * 0.55 + aSunCol * 0.13) * mix(1.0, 0.16, aNight), up = vec3(0.0, 1.0, 0.0);
    // daylight that has come in under the water, green and brightest toward the mouth, and where the sun drops through the roof
    vec2 e = cq - vec2(25.5, -1.6) + aCaveRay.xy * 14.0; float web2 = smoothstep(0.09, 0.0, abs(lace + fine - 1.0));
    float pool = smoothstep(5.6, 0.4, length(e) + (r1.b - 0.5) * 3.0) * aCaveRay.z * mix(1.0, 0.35, aNight);
    vec3 in0 = vec3(0.020, 0.38, 0.29) * dot(day, vec3(0.4)) * (exp(-max(cq.x, 0.0) * 0.062) * 0.80 + 0.045) * smoothstep(-0.4, 3.4, -rockAt + 0.6) * (0.8 + 0.5 * web2) + vec3(0.06, 0.62, 0.50) * pool * dot(aSunCol, vec3(0.33)) * (0.16 + 0.16 * web2);
    in0 = mix(in0, vec3(0.16, 0.145, 0.12) * skCaveLight(vP, up), smoothstep(1.3, 0.1, depth) * 0.6); // the bank shows through
    // the rock and the bright mouth, upside down in it
    vec3 r0 = vec3(r.x * aCaveAt.z + r.z * aCaveAt.w, r.y, r.x * aCaveAt.w - r.z * aCaveAt.z), at = vec3(cq.x, vP.y + 0.05, cq.y); float t = 0.2, d = 0.0;
    for (int k = 0; k < 9; k++) { d = -skHollow(at + r0 * t); if (d < 0.12) break; t += d * 0.85; if (at.x + r0.x * t < -3.0) break; }
    vec3 hit = at + r0 * t, seen = sky;
    if (hit.x > 0.0 && hit.y < 18.0) { float st = texture2D(tNoise, vec2(hit.x + hit.z, hit.y * 1.7) * 0.07).b; seen = mix(vec3(0.07), vec3(0.24, 0.225, 0.205), st) * skCaveLight(vP + r * t, -r); if (hit.y < 1.3) seen *= vec3(0.5, 0.42, 0.25); }
    vec3 cc = mix(in0, seen, clamp(fr * 1.1 + 0.03, 0.0, 1.0));
    float lap = smoothstep(0.55 + 0.25 * swash, 0.0, -rockAt) * max(vein, 0.35 * web) + edge * vein;
    foam = mix(foam, clamp(lap, 0.0, 1.0) * 0.7, cave);
    cc = mix(cc, vec3(0.75, 0.80, 0.80) * skCaveLight(vP, up) * 0.8, foam * 0.8);
    { // a drip from the roof now and then
      vec2 g = q * 0.42, gi = floor(g); float h1 = fract(sin(dot(gi, vec2(127.1, 311.7))) * 43758.5), tt = aTime * 0.21 + h1 * 7.0; vec2 o = fract(sin(vec2(dot(gi + floor(tt), vec2(269.5, 183.3)), dot(gi + floor(tt), vec2(419.2, 371.9)))) * 43758.5) * 0.6 + 0.2;
      float a = fract(tt) * 4.7, w = length(fract(g) - o) / 0.42; cc += seen * 0.8 * sin((w - a * 0.55) * 24.0) * exp(-abs(w - a * 0.55) * 7.0) * exp(-a * 1.5); }
    float spark = texture2D(tNoise, q * 3.1 + aTime * 0.02).a, grain = smoothstep(0.40, 0.70, texture2D(tNoise, q * 0.83 - aTime * 0.008).a * 0.55 + fine * 0.45) + 1.3 * smoothstep(0.70, 0.80, spark), blue = skStir(vP.xz, grain);
    blue += uStirred * (0.05 * smoothstep(0.7, 0.0, -rockAt) + 0.012 * smoothstep(0.80, 0.86, texture2D(tNoise, q * 0.9 + sin(aTime * 0.1)).a));
    cc += vec3(0.02, 0.34, 1.0) * blue * 1.25 + vec3(0.35, 0.75, 0.9) * max(blue - 0.75, 0.0) * 0.6;
    c = mix(c, cc, cave); dimly = 1.0 - cave;
  }

  // lighthouse beams sweeping the water
  vec3 bm = skBeams(vP, n);
  c += dimly * bm * (0.055 + 0.30 * foam + 0.25 * smoothstep(0.5, 0.7, dab));
  c += vec3(0.6, 0.75, 1.0) * aFlash * (0.04 + 0.25 * fr) * mix(0.15, 1.0, dimly);

  float alpha = clamp(1.0 - exp(-depth * mix(0.62, 1.3, aStorm) / max(nv, 0.35) * 0.8), 0.0, 1.0);
  alpha = mix(alpha, max(alpha, smoothstep(0.0, 0.9, depth) * 0.92), cave);
  alpha = max(max(alpha, foam), fr) * smoothstep(-0.02, 0.10, depth);
  vec4 hz = skHaze(cameraPosition, vP);
  gl_FragColor = vec4(mix(c, hz.rgb, hz.w), mix(alpha, 1.0, hz.w));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sea {
  readonly object: THREE.Mesh;
  private centre = { value: new THREE.Vector2() };
  constructor(tex: LandTextures, clouds: CloudMap['uniforms'], quality: 'low' | 'medium' | 'high') {
    // rings that widen with distance, always centred on the camera
    const seg = { low: 72, medium: 120, high: 168 }[quality], first = { low: 1.4, medium: 0.9, high: 0.6 }[quality];
    const pos: number[] = [0, 0, 0], mesh: number[] = [first], idx: number[] = [];
    let r = first, ring = 0;
    const grow = 1 + (Math.PI * 2) / seg;
    while (r < 5200) {
      for (let i = 0; i < seg; i++) {
        const a = ((i + (ring % 2) * 0.5) / seg) * Math.PI * 2;
        pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
        mesh.push(Math.max(first, (r * Math.PI * 2) / seg));
      }
      const o = 1 + ring * seg, p = o - seg;
      for (let i = 0; i < seg; i++) {
        const j = (i + 1) % seg;
        if (ring === 0) idx.push(0, o + j, o + i);
        else if (ring % 2) idx.push(p + i, p + j, o + i, p + j, o + j, o + i);
        else idx.push(p + i, o + j, o + i, p + i, p + j, o + j);
      }
      ring++;
      r = Math.max(r * grow, r + first);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aMesh', new THREE.Float32BufferAttribute(mesh, 1));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, ...tex, ...clouds, ...stirs, uCentre: this.centre },
      vertexShader: vert, fragmentShader: frag({ low: 2, medium: 3, high: 5 }[quality]), transparent: true, side: THREE.DoubleSide,
    });
    this.object = new THREE.Mesh(g, m);
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
    this.object.name = 'sea';
  }
  update(cam: THREE.Vector3) { this.centre.value.set(Math.round(cam.x * 2) / 2, Math.round(cam.z * 2) / 2); }
  dispose() { this.object.geometry.dispose(); (this.object.material as THREE.Material).dispose(); }
}
