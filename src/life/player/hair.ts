/**
 * Hair the wind gets into. Each lock is a tapering ribbon of a few triangles, and the shader draws the strands in it:
 * the dark gaps between, the ragged ends, and the band of light that hair has and cloth has not.
 */
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../rig';
import { moonlit, steady } from '../steady';

const scatter = (i: number, k: number) => {
  const s = Math.sin(i * 91.7 + k * 47.3) * 43758.5453;
  return s - Math.floor(s);
};

export interface Hair {
  mesh: THREE.Mesh;
  /** Which way loose hair wants to go, in the head's own space: down, plus wind and speed. */
  pull: { value: THREE.Vector3 };
  time: { value: number };
}

/** The skull the hair lies on, in body space. */
const SKULL = new THREE.Vector3(0, 1.594, -0.006);
const SIZE = new THREE.Vector3(0.0985, 0.114, 0.108);

export interface HairLook {
  dark: number;
  mid: number;
  light: number;
  /** How far the locks fall below the head, 1 for the keeper's own. */
  long: number;
  fringe: boolean;
  /** Under a cap: hair starts at its band. */
  capped?: boolean;
  /** Length of a beard, 0 for none. */
  beard: number;
}
const COPPER: HairLook = { dark: 0x3f180b, mid: 0x86381a, light: 0xbf672f, long: 1, fringe: true, beard: 0 };

interface Lock {
  /** Where it grows and where it leaves the head, as directions from the middle of the skull. */
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Length below that point, and width, in metres. */
  tail: number;
  width: number;
  /** Height above the skull: where it grows, and at the fullest part. */
  lift: number;
  full: number;
  /** 0 dark .. 1 light. */
  shade: number;
  /** Outward turn of the end, and the size of the wave in it. */
  flick: number;
  wave: number;
  /** How far down the head it is held before the wind can move it, 0..1. */
  held?: number;
  seed: number;
}

const dir = (lon: number, lat: number) => new THREE.Vector3(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat));

/** Everything a lock's vertices need, gathered as they are laid. */
class Locks {
  private at: Record<'position' | 'normal' | 'color' | 'aRoot' | 'aLock' | 'aAlong', number[]> = {
    position: [],
    normal: [],
    color: [],
    aRoot: [],
    aLock: [],
    aAlong: [],
  };
  private index: number[] = [];
  private dark: THREE.Color;
  private mid: THREE.Color;
  private light: THREE.Color;

  constructor(
    look: HairLook,
    private rows: number,
  ) {
    this.dark = new THREE.Color(look.dark);
    this.mid = new THREE.Color(look.mid);
    this.light = new THREE.Color(look.light);
  }

  add(o: Lock) {
    const { rows } = this;
    const over = Math.max(2, Math.round(rows * clamp(1 - o.tail * 3.4, 0.36, 0.62)));
    const pts: THREE.Vector3[] = [];
    const out: THREE.Vector3[] = [];
    const turn = Math.acos(clamp(o.from.dot(o.to), -1, 1)) || 1e-3;
    const skin = (t: number) => {
      const d = new THREE.Vector3()
        .addScaledVector(o.from, Math.sin((1 - t) * turn) / Math.sin(turn))
        .addScaledVector(o.to, Math.sin(t * turn) / Math.sin(turn));
      const h = lerp(o.lift, o.full, Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5));
      return { d, p: new THREE.Vector3(d.x * (SIZE.x + h), d.y * (SIZE.y + h), d.z * (SIZE.z + h)).add(SKULL) };
    };
    for (let i = 0; i <= over; i++) {
      const { d, p } = skin(i / over);
      pts.push(p);
      out.push(d);
    }
    const away = new THREE.Vector3(o.to.x, 0, o.to.z).normalize();
    const side = new THREE.Vector3(away.z, 0, -away.x);
    const leave = pts[over];
    const phase = o.seed * 6.283;
    for (let i = 1; i <= rows - over; i++) {
      const t = i / (rows - over);
      const w = o.wave * t * Math.sin(phase + t * 5.2);
      const p = leave.clone();
      p.y -= o.tail * (t - 0.12 * t * t * o.flick);
      p.addScaledVector(away, o.tail * (0.16 * Math.sin(t * 2.6) + 0.42 * o.flick * t * t * t) + w * 0.6);
      p.addScaledVector(side, w);
      pts.push(p);
      out.push(new THREE.Vector3(away.x, 0.25 * (1 - t), away.z).normalize());
    }
    const root = pts[Math.round(over * (o.held ?? 0.8))];
    const first = this.at.position.length / 3;
    const along = new THREE.Vector3();
    const across = new THREE.Vector3();
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      along.subVectors(pts[Math.min(rows, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      across.crossVectors(along, out[i]).normalize();
      n.crossVectors(across, along).normalize();
      if (n.dot(out[i]) < 0) n.negate();
      // Hair is lit through, so its underside is never as dark as a solid's: a beard would show a black strap along the jaw.
      if (n.y < -0.15) n.setY(-0.15).normalize();
      const w = o.width * lerp(0.3, 1, smooth(0, 0.34, t)) * (1 - 0.72 * smooth(0.6, 1, t));
      const free = clamp((i - over * (o.held ?? 0.8)) / (rows - over * (o.held ?? 0.8)));
      // Dark where it grows, light at the ends.
      const s = clamp(o.shade * lerp(0.62, 1.15, smooth(0, 0.45, t)) + 0.3 * smooth(0.6, 1, t));
      if (s < 0.5) c.copy(this.dark).lerp(this.mid, s * 2);
      else c.copy(this.mid).lerp(this.light, (s - 0.5) * 2);
      for (let k = -1; k <= 1; k++) {
        const p = pts[i];
        const ridge = k ? 0 : w * 0.12;
        this.at.position.push(
          p.x + across.x * k * w * 0.5 + n.x * ridge,
          p.y + across.y * k * w * 0.5 + n.y * ridge,
          p.z + across.z * k * w * 0.5 + n.z * ridge,
        );
        const m = Math.hypot(1, k * 0.35);
        this.at.normal.push((n.x + across.x * k * 0.35) / m, (n.y + across.y * k * 0.35) / m, (n.z + across.z * k * 0.35) / m);
        this.at.color.push(c.r, c.g, c.b);
        this.at.aRoot.push(root.x, root.y, root.z);
        this.at.aLock.push(k, t, o.seed, free);
        this.at.aAlong.push(along.x, along.y, along.z);
      }
    }
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < 2; k++) {
        const a = first + i * 3 + k;
        this.index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [k, v] of Object.entries(this.at)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, k === 'aLock' ? 4 : 3));
    g.setIndex(this.index);
    return g;
  }
}

/** A head of hair, parted a little to one side, swept back from the face and thick behind. */
export function growHair(quality: 'low' | 'medium' | 'high', look: HairLook = COPPER): Hair {
  const low = quality === 'low';
  const locks = new Locks(look, low ? 6 : 12);
  const wide = low ? 2.4 : quality === 'medium' ? 1.3 : 1;
  /** Along the parting, 0 at the hairline .. 1 at the crown. */
  const parting = (q: number, side: number) => {
    const a = lerp(0.98, 2.15, q);
    return new THREE.Vector3(0.17 * (1 - 0.5 * q) + side * 0.05, Math.sin(a), Math.cos(a)).normalize();
  };
  const long = look.long;
  const n = low ? 38 : quality === 'medium' ? 120 : 190;
  // An under layer, close and dark, that no skull shows through; then the locks that are seen, of all widths.
  for (let layer = 0; layer < 2; layer++) {
    const m = layer ? n : Math.round(n * (low ? 0.7 : 0.4));
    for (let i = 0; i < m; i++) {
      const id = i + layer * 100;
      const u = (i + 0.8 * scatter(id, 1)) / m;
      const lon = 1.12 + u * (Math.PI * 2 - 2.24);
      const back = 0.5 - 0.5 * Math.cos(lon);
      const side = Math.sin(lon) > 0 ? 1 : -1;
      const from = look.capped
        ? dir(lon, 0.5 - layer * 0.05)
        : parting(clamp(smooth(0.12, 0.62, back) * 0.9 + (scatter(id, 2) - 0.4) * 0.45), side);
      const thick = scatter(id, 3) ** 2;
      const width = (layer ? lerp(0.009, 0.026, thick) : low ? 0.022 : 0.046) * wide;
      locks.add({
        from,
        to: dir(lon + (scatter(id, 4) - 0.5) * 0.3, -0.1 - 0.38 * back - 0.16 * scatter(id, 5)),
        tail: (layer ? 0.07 + 0.06 * back + 0.075 * scatter(id, 6) : 0.085 + 0.05 * back) * long,
        width,
        lift: 0.002 + layer * (0.003 + 0.005 * ((i * 0.618) % 1)),
        full: look.capped ? 0.006 + layer * 0.006 : 0.007 + layer * (0.007 + 0.014 * ((i * 0.618) % 1)) * (0.45 + 0.55 * Math.min(1, long)),
        shade: layer ? 0.4 + 0.3 * scatter(id, 9) : 0.16,
        flick: layer ? lerp(-0.25, 1.1, scatter(id, 10)) : 0,
        wave: (layer ? 0.007 + 0.012 * scatter(id, 11) : 0.006) * Math.min(1, long),
        seed: scatter(id, 12),
      });
    }
  }
  // A fringe swept across from the parting.
  const f = look.fringe ? (low ? 15 : 36) : 0;
  for (let i = 0; i < f; i++) {
    const u = i / (f - 1);
    const id = i + 200;
    const lon = lerp(-1.12, 1.05, u);
    locks.add({
      from: look.capped ? dir(lon * 0.8, 0.95) : parting(0.02 + 0.3 * scatter(id, 1), lon > 0.2 ? 1 : -1),
      to: dir(lon + (lon > 0.2 ? 0.1 : -0.16), 0.5 - 0.2 * Math.abs(u - 0.6) - 0.1 * scatter(id, 2)),
      tail: 0.012 + 0.04 * scatter(id, 3) + 0.026 * smooth(0.35, 0.5, Math.abs(u - 0.5)) * Math.min(1, long),
      width: low ? lerp(0.026, 0.046, scatter(id, 4)) : lerp(0.009, 0.019, scatter(id, 4)),
      lift: 0.006,
      full: 0.014 + 0.006 * scatter(id, 5),
      shade: 0.33 + 0.24 * scatter(id, 6),
      flick: 0.7,
      wave: 0.004,
      seed: scatter(id, 7),
    });
  }
  // Loose strands that got away.
  const stray = look.capped || long < 0.5 ? 0 : low ? 0 : 8;
  for (let i = 0; i < stray; i++) {
    const id = i + 300;
    const lon = 1.35 + ((i + scatter(id, 1)) / stray) * (Math.PI * 2 - 2.7);
    locks.add({
      from: parting(0.3 + 0.7 * scatter(id, 2), Math.sin(lon) > 0 ? 1 : -1),
      to: dir(lon, 0.15 - 0.5 * scatter(id, 3)),
      tail: 0.07 + 0.08 * scatter(id, 4),
      width: 0.0075,
      lift: 0.004,
      full: 0.02 + 0.01 * scatter(id, 5),
      shade: 0.5 + 0.25 * scatter(id, 6),
      flick: 0.6,
      wave: 0.012,
      held: 0.6,
      seed: 1 + scatter(id, 7),
    });
  }
  // A beard from ear to ear, and a moustache parted under the nose.
  if (look.beard > 0) {
    const b = low ? 16 : 30;
    const whisker = (
      from: THREE.Vector3,
      to: THREE.Vector3,
      tail: number,
      width: number,
      full: number,
      shade: number,
      id: number,
      lift = full,
    ) => locks.add({ from, to, tail, width, lift, full, shade, flick: -0.3, wave: 0.003, seed: scatter(id, 27) });
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < b; i++) {
        const id = 400 + row * 50 + i;
        const lon = -1.35 + (2.7 * (i + 0.6 * scatter(id, 20))) / b;
        const front = Math.cos(lon);
        whisker(
          dir(lon, -0.5 - 0.17 * row - 0.12 * front + 0.32 * (1 - front) + 0.12 * (scatter(id, 21) - 0.5)),
          dir(lon * 0.92, -0.86 - 0.08 * row),
          (0.028 + 0.03 * front + 0.02 * scatter(id, 23)) * look.beard,
          0.024,
          0.012 + 0.018 * front - 0.003 * row,
          0.35 + 0.6 * scatter(id, 26),
          id,
        );
      }
    for (const e of [1, -1])
      for (let i = 0; i < 6; i++)
        whisker(
          dir(e * (0.02 + 0.03 * i), -0.3 - 0.012 * i),
          dir(e * (0.3 + 0.045 * i), -0.46 - 0.035 * i),
          0.008,
          0.012,
          0.017,
          0.5 + 0.07 * i,
          600 + i,
          0.03,
        );
  }

  const pull = { value: new THREE.Vector3(0, -1, 0) };
  const time = { value: 0 };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
  const move = (s: THREE.WebGLProgramParametersWithUniforms) => {
    s.uniforms.uPull = pull;
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SWAY}`).replace(
      '#include <begin_vertex>',
      `vec3 swayed = normal;
      vec3 running = aAlong;
      vec3 transformed = sway(position, swayed, running);
      vAlong = normalize(normalMatrix * running);
      vLock = aLock;`,
    );
  };
  m.onBeforeCompile = (s) => {
    move(s);
    s.vertexShader = s.vertexShader.replace(
      '#include <beginnormal_vertex>',
      'vec3 objectNormal = normal;\nvec3 runs = aAlong;\nsway(position, objectNormal, runs);',
    );
    s.fragmentShader = steady(s.fragmentShader)
      .replace('#include <common>', `#include <common>\n${low ? '#define PLAIN' : ''}\n${STRANDS}`)
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\nstrands(diffuseColor.rgb);')
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize(vNormal + vec3(0.0, 1e-5, 0.0));\nnormal = comb(normal);',
      )
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${SHEEN}`);
    moonlit(s, 0.25);
  };
  m.customProgramCacheKey = () => 'keeper-hair' + (low ? '-plain' : '');
  const mesh = new THREE.Mesh(locks.geometry(), m);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = move;
  depth.customProgramCacheKey = () => 'keeper-hair-depth';
  mesh.customDepthMaterial = depth;
  mesh.castShadow = !low;
  mesh.frustumCulled = false;
  return { mesh, pull, time };
}

/** Swings the loose part of a lock about the point where it leaves the head, more towards its end, and turns the normal with it. */
const SWAY = /* glsl */ `
attribute vec3 aRoot, aAlong; attribute vec4 aLock;
uniform vec3 uPull; uniform float uTime;
varying vec4 vLock; varying vec3 vAlong;
vec3 clear(vec3 q, vec3 middle, vec3 size) {
  vec3 e = (q - middle) / size;
  float r = length(e);
  return r < 1.0 ? middle + e / max(r, 0.15) * size : q;
}
vec3 turned(vec3 v, vec3 axis, float c) { return v * c + cross(axis, v) + axis * dot(axis, v) / (1.0 + max(c, -0.9)); }
vec3 sway(vec3 p, inout vec3 n, inout vec3 along) {
  float free = aLock.w;
  if (free <= 0.0) return p;
  vec3 d = p - aRoot;
  float len = length(d) + 1e-5;
  d /= len;
  float f = aLock.z * 40.0;
  float s = length(uPull);
  vec3 lean = uPull - vec3(0.0, -1.0, 0.0);
  // Locks beside the face blow back and out, never across her mouth.
  float front = smoothstep(-0.02, 0.05, aRoot.z);
  lean.z -= front * max(lean.z, 0.0);
  if (lean.x * aRoot.x < 0.0) lean.x *= 1.0 - 0.9 * front;
  float give = 0.75 + 0.5 * fract(aLock.z * 7.3);
  // A ripple runs down each lock, faster and wider in more wind.
  float beat = uTime * (4.0 + 3.0 * s) - free * 4.0 + f;
  float loose = 0.04 + 0.13 * clamp(length(lean), 0.0, 1.6);
  vec3 o = normalize(d + lean * free * (1.75 - 0.45 * free) * give
    + loose * free * vec3(sin(beat), 0.7 * sin(beat * 1.31 + f), cos(beat * 0.87 + f * 2.0)));
  vec3 axis = cross(d, o);
  float c = dot(d, o);
  n = turned(n, axis, c);
  along = turned(along, axis, c);
  vec3 q = aRoot + o * len;
  // Never through the head, and over the collar and the hood, not into them.
  q = clear(q, vec3(0.0, 1.594, -0.006), vec3(0.103, 0.119, 0.113));
  return clear(q, vec3(0.0, 1.35, -0.045), vec3(0.2, 0.115, 0.165));
}`;

const STRANDS = /* glsl */ `
varying vec4 vLock; varying vec3 vAlong;
float hairHash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float hairNoise(float x) { float i = floor(x); float f = fract(x); return mix(hairHash(i), hairHash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
float hairStrand;
void strands(inout vec3 colour) {
  float x = vLock.x * 0.5 + 0.5;
  float id = floor(vLock.z * 977.0);
  float bend = x + 0.05 * sin(vLock.y * 9.0 + id);
  // Fades to an even tone as strands become finer than the pixels.
  float fine = clamp(1.6 - fwidth(bend) * 13.0, 0.0, 1.0);
  float thick = hairNoise(bend * 6.0 + id);
  float thin = hairNoise(bend * 17.0 + id * 1.7);
  hairStrand = mix(0.5, thick * 0.45 + thin * 0.55, fine);
  float edge = abs(vLock.x);
  colour *= mix(0.58, 1.3, hairStrand) * (1.0 - 0.38 * edge * edge * (1.0 - vLock.w * 0.6));
  #ifndef PLAIN
  // Ragged ends, and edges that come apart where the lock hangs free.
  // A single loose strand (seed over 1) stays whole.
  if (vLock.z < 1.0) {
  if (vLock.y > 0.7 + 0.36 * hairNoise(bend * 9.0 + id * 2.3)) discard;
  if (edge > 1.0 - 0.45 * vLock.w * hairNoise(vLock.y * 7.0 + id + vLock.x)) discard;
  }
#endif
}
vec3 comb(vec3 n) {
  vec3 side = cross(n, vAlong);
  return normalize(n + side * (hairStrand - 0.5) * 0.5);
}`;

/** Light along the strands instead of off a surface, and red light coming through the edges against the sun. */
const SHEEN = /* glsl */ `
#if !defined( PLAIN ) && NUM_DIR_LIGHTS > 0
{
  if (dot(vAlong, vAlong) > 0.01) {
    vec3 T = normalize(normalize(vAlong) + normal * (hairStrand - 0.5) * 0.45);
    vec3 L = directionalLights[0].direction;
    vec3 lit = directionalLights[0].color;
    vec3 H = normalize(L + geometryViewDir);
    float th = dot(T, H);
    // As much of it as the light that reached the hair at all, so that none shines in the shade.
    float reach = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / (dot(lit * material.diffuseColor, vec3(0.32)) + 1e-4), 0.0, 1.0);
    float band = pow(max(0.0, 1.0 - th * th), 38.0);
    reflectedLight.directSpecular += lit * (material.diffuseColor * 0.55 + 0.012) * band * reach * (0.3 + hairStrand);
    float rim = pow(max(0.0, dot(-L, geometryViewDir)), 3.0) * (0.25 + 0.75 * vLock.w);
    reflectedLight.directDiffuse += lit * material.diffuseColor * vec3(1.0, 0.7, 0.45) * rim * 0.3;
  }
}
#endif`;
