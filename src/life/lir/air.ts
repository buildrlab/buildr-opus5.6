/** Feathers, mist, motes of light and rings on the water: set going once each, and moved by the graphics chip. */
import * as THREE from 'three';

export const FEATHER = 0;
export const MIST = 1;
export const MOTE = 2;
export const RING = 3;
export const POOL = 4;

export class Air {
  readonly mesh: THREE.Mesh;
  /** Daylight on the feathers and the mist. */
  readonly light = { value: new THREE.Color(1, 1, 1) };
  private geo = new THREE.InstancedBufferGeometry();
  private from: THREE.InstancedBufferAttribute;
  private going: THREE.InstancedBufferAttribute;
  private look: THREE.InstancedBufferAttribute;
  private mat: THREE.ShaderMaterial;
  private next = 0;
  private last = -10;
  private now = 0;

  constructor(
    private max: number,
    wind: { value: THREE.Vector3 },
  ) {
    const quad = new THREE.PlaneGeometry(2, 2, 1, 4);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.attributes.position);
    const make = (name: string) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      return a;
    };
    this.from = make('aFrom');
    this.going = make('aGoing');
    this.look = make('aLook');
    for (let i = 0; i < max; i++) this.from.setW(i, -100);
    this.geo.instanceCount = max;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uNow: { value: 0 }, uWind: wind, uLight: this.light },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    this.mesh.visible = false;
  }

  /** `more`: how brightly a feather glows, how thick mist is, how strong a ring or a light. */
  put(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, more: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.from.setXYZW(i, x, y, z, this.now);
    this.going.setXYZW(i, vx, vy, vz, life);
    this.look.setXYZW(i, kind, size, more, (i * 0.618) % 1);
    for (const a of [this.from, this.going, this.look]) {
      a.addUpdateRange(i * 4, 4);
      a.needsUpdate = true;
    }
    this.last = Math.max(this.last, this.now + life);
  }

  update(dt: number): void {
    this.now += dt;
    this.mat.uniforms.uNow.value = this.now;
    this.mesh.visible = this.now < this.last;
  }
  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

const VERTEX = /* glsl */ `
attribute vec4 aFrom, aGoing, aLook;
uniform float uNow; uniform vec3 uWind;
varying vec2 vAt; varying vec4 vLook; varying float vAge; varying float vLit; varying float vHigh;
mat3 turn(vec3 a, float t) { float s = sin(t), c = cos(t), o = 1.0 - c;
  return mat3(o*a.x*a.x + c, o*a.x*a.y + a.z*s, o*a.z*a.x - a.y*s, o*a.x*a.y - a.z*s, o*a.y*a.y + c, o*a.y*a.z + a.x*s, o*a.z*a.x + a.y*s, o*a.y*a.z - a.x*s, o*a.z*a.z + c); }
void main() {
  float t = uNow - aFrom.w;
  float age = t / aGoing.w;
  vAt = position.xy; vLook = aLook; vAge = age; vLit = 1.0; vHigh = 1.0;
  if (age >= 1.0 || t < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 p = aFrom.xyz;
  float size = aLook.y, kind = aLook.x, seed = aLook.w * 6.283;
  vec4 view;
  if (kind < 0.5) {
    // Thrown up, slowed by the air at once, then down in long side-slips, rocking as it goes.
    p += aGoing.xyz * (1.0 - exp(-1.5 * t)) / 1.5;
    float fall = max(0.0, t - 0.9);
    p.y -= 0.34 * (fall - (1.0 - exp(-1.6 * fall)) / 1.6);
    float sway = t * 1.9 + seed;
    vec3 slip = vec3(cos(seed * 3.0), 0.0, sin(seed * 3.0));
    p += slip * sin(sway) * 0.2 * smoothstep(0.4, 2.0, t) + vec3(uWind.x, 0.0, uWind.z) * t * 0.12;
    vec3 q = vec3(position.x * 0.32, 0.0, position.y);
    q.y = 0.22 * position.y * position.y - 0.18 * abs(position.x);
    mat3 m = turn(normalize(vec3(slip.z, 0.0, -slip.x)), cos(sway) * 0.75 + 2.4 * exp(-1.2 * t)) * turn(vec3(0.0, 1.0, 0.0), seed * 2.0 + t * 0.5);
    vec3 n = m * vec3(-0.35 * sign(position.x), 1.0, 0.0);
    vLit = 0.62 + 0.38 * abs(normalize(n).y);
    view = viewMatrix * vec4(p + m * q * size * smoothstep(0.0, 0.05, age), 1.0);
  } else if (kind < 1.5) {
    // Mist lies on the water, spreads and turns over slowly.
    p += aGoing.xyz * (1.0 - exp(-0.9 * t)) / 0.9 + vec3(uWind.x, 0.0, uWind.z) * t * 0.1;
    size *= 0.5 + 1.1 * sqrt(age);
    float a = seed + t * (aLook.w - 0.5) * 0.5;
    view = viewMatrix * vec4(p, 1.0);
    view.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * size * vec2(1.0, 0.8);
    // Thins out to nothing where it meets the water, so that no edge shows.
    vHigh = (inverse(viewMatrix) * view).y - aGoing.y - (aFrom.y - 0.3);
  } else if (kind < 2.5) {
    p += aGoing.xyz * t + vec3(sin(t * 1.7 + seed), 0.0, cos(t * 1.4 + seed * 2.0)) * 0.14 * t;
    view = viewMatrix * vec4(p, 1.0);
    view.xy += position.xy * size * (0.75 + 0.25 * sin(t * 9.0 + seed));
  } else {
    if (kind < 3.5) size *= sqrt(age) + 0.08;
    view = viewMatrix * vec4(p + vec3(position.x, 0.0, position.y) * size, 1.0);
    view.xyz *= 0.997;
  }
  gl_Position = projectionMatrix * view;
}`;
const FRAGMENT = /* glsl */ `
varying vec2 vAt; varying vec4 vLook; varying float vAge; varying float vLit; varying float vHigh;
uniform vec3 uLight;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
const vec3 GOLD = vec3(1.0, 0.8, 0.5);
void main() {
  float r = length(vAt);
  if (vLook.x < 0.5) {
    // Down at the foot of the shaft, a clean vane above it.
    float y = vAt.y * 0.5 + 0.5;
    float wide = smoothstep(0.0, 0.3, y) * sqrt(max(0.0, 1.0 - pow(max(0.0, (y - 0.55) / 0.45), 2.4)));
    float x = abs(vAt.x);
    float barb = 0.5 + 0.5 * sin((y * 2.0 + x * 0.7) * 60.0);
    float soft = mix(0.45, 0.06, smoothstep(0.15, 0.5, y));
    float a = smoothstep(wide, wide - soft, x + 0.05 * barb);
    float shaft = smoothstep(0.09, 0.03, x) * step(0.02, y);
    a = max(a * 0.94, shaft * smoothstep(0.98, 0.7, y));
    a *= smoothstep(1.0, 0.85, vAge);
    if (a < 0.02) discard;
    vec3 c = uLight * vLit * mix(vec3(0.9, 0.93, 1.0), vec3(1.0), shaft) * (0.94 + 0.06 * barb);
    c += GOLD * vLook.z * exp(-vAge * 2.2) * 1.6;
    gl_FragColor = vec4(c * a, a);
  } else if (vLook.x < 1.5) {
    if (r > 1.0) discard;
    float n = n2(vAt * 1.7 + vLook.w * 40.0 + vAge * 0.7) * 0.6 + n2(vAt * 4.3 - vLook.w * 17.0) * 0.4;
    float a = smoothstep(1.0, 0.1, r + (n - 0.5) * 0.8) * smoothstep(0.0, 0.25, vAge) * smoothstep(1.0, 0.45, vAge) * smoothstep(0.15, 0.75, vHigh) * 0.17;
    vec3 c = uLight * (0.7 + 0.35 * n) + GOLD * vLook.z * (1.0 - r) * 0.55;
    gl_FragColor = vec4(c * a, a);
  } else if (vLook.x < 2.5) {
    if (r > 1.0) discard;
    float a = pow(1.0 - r, 2.5) * smoothstep(0.0, 0.15, vAge) * (1.0 - vAge);
    gl_FragColor = vec4(GOLD * a * 5.0 * vLook.z, 0.0);
  } else if (vLook.x < 3.5) {
    if (r > 1.0) discard;
    float w = 0.05 + 0.1 * (1.0 - vAge);
    float ring = smoothstep(w, 0.0, abs(r - 0.86)) + 0.5 * smoothstep(w, 0.0, abs(r - 0.58));
    float a = ring * vLook.z * pow(1.0 - vAge, 1.5) * 0.15;
    gl_FragColor = vec4(uLight * a, a * 0.5);
  } else {
    if (r > 1.0) discard;
    float a = pow(1.0 - r, 1.8) * sin(3.1416 * vAge);
    gl_FragColor = vec4(GOLD * a * 0.13 * vLook.z, 0.0);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
