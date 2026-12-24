import * as THREE from 'three';
import { shared } from './atmosphere';
import { ATM, LAND } from './glsl';
import { LANDTEX, type LandTextures } from './land';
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
${WAVES}
void main() {
  vec2 xz = position.xz + uCentre;
  vec2 e = abs(xz) - 760.0;
  float bed = max(e.x, e.y) > 0.0 ? -42.0 : skHeight(xz);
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
varying vec3 vP; varying vec2 vSlope; varying float vCrest; varying float vMesh;
void main() {
  vec3 v = vP - cameraPosition;
  float L = length(v);
  v /= L;
  vec2 e = abs(vP.xz) - 760.0;
  float bed = max(e.x, e.y) > 0.0 ? -42.0 : skHeight(vP.xz);
  float depth = vP.y - bed;
  if (depth < -0.02) discard;

  // two scales of drifting ripple
  vec2 wd = normalize(aWindDir + 1e-3), q = vP.xz;
  float near = 1.0 / (1.0 + L * 0.012);
  vec2 a1 = q * 0.045 + wd * aTime * -0.016, a2 = q.yx * 0.13 + wd * aTime * 0.028;
  vec4 r1 = texture2D(tNoise, a1), r2 = texture2D(tNoise, a2);
  vec4 r1x = texture2D(tNoise, a1 + vec2(0.012, 0.0)), r1z = texture2D(tNoise, a1 + vec2(0.0, 0.012));
  vec2 rip = vec2(r1x.r - r1.r, r1z.r - r1.r) * 5.0 + (vec2(r2.r, r2.a) - 0.5) * 0.5 * near;
  float chop = mix(0.16, 0.42, aStorm);
  vec3 n = normalize(vec3(-vSlope.x - rip.x * chop, 1.0, -vSlope.y - rip.y * chop));

  // colour of the water itself, laid down in painted steps
  float dn = depth + (r1.b - 0.5) * 1.6;
  vec3 shallow = mix(vec3(0.150, 0.420, 0.360), vec3(0.120, 0.230, 0.215), aStorm);
  vec3 mid = mix(vec3(0.030, 0.205, 0.235), vec3(0.055, 0.125, 0.130), aStorm);
  vec3 deep = mix(vec3(0.010, 0.072, 0.122), vec3(0.020, 0.050, 0.060), aStorm);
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
  // threads of foam: the thin lines between patches of clear water
  float vein = max(smoothstep(0.075, 0.012, abs(lace - 0.5)), 0.85 * smoothstep(0.095, 0.02, abs(fine - 0.48)));
  float swash = 0.35 + 0.22 * sin(aTime * 0.55 + texture2D(tNoise, q * 0.017).r * 9.0);
  float edge = smoothstep(0.16 + 0.55 * swash, 0.0, depth);
  float roll = depth * 0.95 + aTime * 0.62 + (texture2D(tNoise, q * 0.013).r - 0.5) * 7.0;
  // each wave comes in with a bright broken front and leaves lace behind it
  float back = fract(roll / 6.28318), run = smoothstep(3.4 + aStorm * 6.0, 0.5, depth) * smoothstep(0.36, 0.58, texture2D(tNoise, q * 0.021 + 0.4).r + 0.12 * aStorm + 0.10);
  float front = smoothstep(0.0, 0.03, back) * smoothstep(0.13, 0.04, back) * run, trail = smoothstep(0.02, 0.08, back) * smoothstep(0.75, 0.10, back) * run;
  float cap = smoothstep(mix(0.62, 0.20, aStorm), mix(0.95, 0.62, aStorm), vCrest + (lace - 0.5) * 0.7) * smoothstep(0.05, 0.5, aStorm + 0.12);
  float streak = smoothstep(0.62, 0.80, texture2D(tNoise, vec2(dot(q, wd) * 0.006, dot(q, vec2(-wd.y, wd.x)) * 0.05) + aTime * 0.004).b) * aStorm * 0.5;
  float foam = max(edge * max(vein * 0.8, smoothstep(0.35, 0.75, web + edge * 0.40)), max(front * smoothstep(0.38, 0.56, web + front * 0.10) * 0.85, trail * vein * 0.55));
  foam = max(foam, max(cap * smoothstep(0.35, 0.75, web + cap * 0.3), streak * web));
  foam *= mix(1.0, 0.35, smoothstep(250.0, 1400.0, L));
  vec3 fl = vec3(0.80, 0.86, 0.86) * (aAmbSky * 0.75 + aSunCol * sun * 0.42 * (0.35 + max(aSunDir.y, 0.0)));
  c = mix(c, fl, clamp(foam, 0.0, 1.0) * 0.92);

  // lighthouse beams sweeping the water
  vec3 bm = skBeams(vP, n);
  c += bm * (0.055 + 0.30 * foam + 0.25 * smoothstep(0.5, 0.7, dab));
  c += vec3(0.6, 0.75, 1.0) * aFlash * (0.04 + 0.25 * fr);

  float alpha = clamp(1.0 - exp(-depth * mix(0.55, 1.3, aStorm)), 0.0, 1.0);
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
      uniforms: { ...shared, ...tex, ...clouds, uCentre: this.centre },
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
