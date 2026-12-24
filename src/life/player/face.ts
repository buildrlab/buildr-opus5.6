/** The front of a head: one skin over bone and nose, with lips and brows laid on it. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, smooth } from '../rig';
import { moonlit, steady } from '../steady';
import { FLESH } from './fabric';

const RX = 0.0795;
const RY = 0.1035;
const RZ = 0.0845;
/** Where the lips meet, below the middle of the face. */
const MOUTH = -0.0475;

const bump = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);
const narrow = (y0: number) => 1 - smooth(0.05, -0.95, y0) * 0.3;

/** What stands out from the plain round of the head at x, y. */
function features(x: number, y: number): number {
  const a = Math.abs(x);
  return (
    0.0185 * bump(x, y, 0, -0.0165, 0.0096, 0.0105) + // the tip of the nose
    0.008 * bump(a, y, 0.0112, -0.0225, 0.0056, 0.0062) + // its wings
    0.0128 * bump(x, y, 0, 0.0005, 0.0066, 0.0165) + // its bridge
    0.0062 * bump(a, y, 0.045, -0.015, 0.019, 0.0165) - // cheekbones
    0.0032 * bump(a, y, 0.045, -0.053, 0.014, 0.017) + // and the hollow below them
    0.0098 * bump(x, y, 0, -0.083, 0.017, 0.0125) + // chin
    0.0055 * bump(x, y, 0, MOUTH, 0.023, 0.0145) - // the mouth stands on the teeth
    0.0042 * bump(x, y, 0, -0.0645, 0.016, 0.0052) - // and the hollow under it
    0.0017 * bump(x, y, 0, -0.0365, 0.0032, 0.0052) - // the groove under the nose
    0.0098 * bump(a, y, 0.0305, 0.012, 0.0165, 0.0125) + // eye sockets
    0.0052 * bump(a, y, 0.028, 0.0345, 0.021, 0.0078) // the bone of the brow
  );
}

/** How far out the skin stands at x, y on the front of the face. */
export function skinAt(x: number, y: number): number {
  const y0 = clamp(y / RY, -0.99, 0.99);
  const x0 = x / (RX * narrow(y0));
  return RZ * Math.sqrt(Math.max(0.02, 1 - x0 * x0 - y0 * y0)) + features(x, y);
}

/** The skin at a turn from straight ahead and a height, all the way round to the ears. */
export function skinRound(lon: number, y: number, out: THREE.Vector3): THREE.Vector3 {
  const y0 = clamp(y / RY, -0.99, 0.99);
  const ring = Math.sqrt(1 - y0 * y0);
  const x = Math.sin(lon) * ring * RX * narrow(y0);
  const z = Math.cos(lon) * ring * RZ;
  return out.set(x, y, z + features(x, y) * smooth(0, 0.02, z));
}

/** With `n` round the head; the morph is a smile lifting the cheeks. Towards the hair the skin takes some of its colour, as the roots begin. */
export function faceShape(n: number, skinColour: THREE.ColorRepresentation, hair: THREE.ColorRepresentation): THREE.BufferGeometry {
  const skin = new THREE.Color(skinColour);
  const g = new THREE.SphereGeometry(1, n, Math.round(n * 0.85));
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  const glad = new Float32Array(p.count * 3);
  const col = new THREE.Color();
  const roots = new THREE.Color(hair);
  const rosy = new THREE.Color(0xd4705a);
  const deep = skin.clone().multiply(col.setRGB(0.3, 0.16, 0.13));
  for (let i = 0; i < p.count; i++) {
    // Rows and columns crowd together over the nose and mouth, where there is something to shape.
    const across = Math.atan2(p.getX(i), p.getZ(i));
    const tight = Math.abs(across) < Math.PI / 2 ? across - 0.3 * Math.sin(2 * across) : across;
    const y0 = p.getY(i);
    const ring = Math.sqrt(Math.max(0, 1 - y0 * y0));
    const x = Math.sin(tight) * ring * RX * narrow(y0);
    const y = y0 * RY;
    let z = Math.cos(tight) * ring * RZ;
    const a = Math.abs(x);
    col.copy(skin);
    if (z > 0) {
      const front = smooth(0, 0.02, z);
      z += features(x, y) * front;
      col.lerp(rosy, bump(a, y, 0.044, -0.022, 0.021, 0.016) * 0.3 + bump(x, y, 0, -0.018, 0.012, 0.01) * 0.28);
      col.lerp(deep, clamp(bump(a, y, 0.0062, -0.0302, 0.0032, 0.0022) * 0.3, 0, 0.3));
      const up = bump(a, y, 0.043, -0.027, 0.018, 0.016) * front;
      const fold = bump(a, y, 0.0335, -0.045, 0.004, 0.011) * front;
      glad[i * 3] = Math.sign(x) * 0.002 * up;
      glad[i * 3 + 1] = 0.0045 * up;
      glad[i * 3 + 2] = 0.0048 * up - 0.0024 * fold;
    }
    // How far it stands out of the skull that the hair grows on.
    const out = Math.hypot(x, y - clamp(y, 0.013, 0.025), z + 0.038) - 0.0995;
    col.lerp(roots, 0.85 * smooth(0.012, 0, out) * smooth(-0.075, -0.03, y));
    p.setXYZ(i, x, y, z);
    col.toArray(c, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.computeVertexNormals();
  g.morphAttributes.position = [new THREE.BufferAttribute(glad, 3)];
  g.morphTargetsRelative = true;
  return g;
}

/** Both lips, laid on the skin. The first morph is a smile, the second lets them part. */
export function lipShape(skinColour: THREE.ColorRepresentation, red: THREE.ColorRepresentation, much: number): THREE.BufferGeometry {
  const ALONG = 26;
  const DOWN = 14;
  const skin = new THREE.Color(skinColour);
  const lip = skin.clone().lerp(new THREE.Color(red), much);
  const seam = lip.clone().multiply(new THREE.Color(0.3, 0.16, 0.16));
  const col = new THREE.Color();
  const colour: number[] = [];
  const index: number[] = [];
  // The seam is there twice, so that parted lips have dark between them.
  const SEAM = DOWN / 2;
  const row = (j: number) => ((j > SEAM ? j - 1 : j) / DOWN) * 2 - 1;
  const shape = (smile: number, open: number, round = 0) => {
    const out: number[] = [];
    const half = 0.0225 + 0.0045 * smile - 0.0068 * round;
    for (let i = 0; i <= ALONG; i++) {
      const u = (i / ALONG) * 2 - 1;
      const thin = Math.sqrt(Math.max(0, 1 - u * u));
      const x = u * half;
      // Corners a touch up even at rest: she is amused more often than not.
      const line = MOUTH + (0.0034 + 0.005 * smile) * u * u - 0.0009 * Math.exp(-((u / 0.16) ** 2)) - 0.0012 * smile;
      const bow =
        0.0056 *
        (1 - 0.2 * smile) *
        Math.pow(thin, 1.15) *
        (1 - 0.24 * Math.exp(-((u / 0.13) ** 2)) + 0.12 * Math.exp(-(((Math.abs(u) - 0.24) / 0.14) ** 2)));
      const full = 0.0072 * (1 - 0.16 * smile) * Math.pow(thin, 0.9);
      for (let j = 0; j <= DOWN + 1; j++) {
        const v = row(j); // the upper edge, the seam, the lower edge
        const drop = j > SEAM ? -open * 0.0125 * thin : 0;
        const y = (v <= 0 ? line - v * bow : line - v * full) + drop;
        const round = Math.sqrt(Math.max(0, 1 - (2 * Math.abs(v) - 0.92) ** 2));
        const puff = (v <= 0 ? 0.0027 : 0.0038) * thin * round * (1 - 0.25 * smile);
        out.push(x, y, skinAt(x, y) + 0.0002 + 0.0009 * thin + puff - 0.0012 * smile * u * u + 0.0042 * round * thin);
      }
    }
    return out;
  };
  for (let i = 0; i <= ALONG; i++) {
    const u = (i / ALONG) * 2 - 1;
    for (let j = 0; j <= DOWN + 1; j++) {
      const v = row(j);
      const edge = smooth(1, 0.8, Math.abs(v)) * smooth(1, 0.86, Math.abs(u));
      // A little shade where they meet the face: their edges turn up and catch the sky.
      col
        .copy(skin)
        .multiplyScalar(0.7 + 0.3 * edge)
        .lerp(lip, edge);
      if (v < 0) col.multiplyScalar(1 - 0.08 * edge);
      col.lerp(seam, Math.max(smooth(0.16, 0.0, Math.abs(v)), 0.35 * smooth(0.9, 1, Math.abs(u)) * smooth(0.6, 0, Math.abs(v))));
      colour.push(col.r, col.g, col.b);
      if (i && j) {
        const b = i * (DOWN + 2) + j;
        const a = b - DOWN - 2;
        index.push(a - 1, a, b - 1, a, b, b - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(shape(0, 0), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Their edges lie down into the face, so they take the light as it does and make no pale line round the mouth.
  const n = g.attributes.normal;
  const q = new THREE.Vector3();
  for (let k = 0; k < n.count; k++) {
    const u = (Math.floor(k / (DOWN + 2)) / ALONG) * 2 - 1;
    const flat = Math.max(smooth(0.6, 0.95, Math.abs(row(k % (DOWN + 2)))), smooth(0.75, 0.95, Math.abs(u)));
    q.fromBufferAttribute(n, k)
      .lerp(new THREE.Vector3(u * 0.25, -0.12, 0.96), flat * 0.85)
      .normalize();
    n.setXYZ(k, q.x, q.y, q.z);
  }
  g.morphAttributes.position = [
    new THREE.Float32BufferAttribute(shape(1, 0), 3),
    new THREE.Float32BufferAttribute(shape(0, 1), 3),
    new THREE.Float32BufferAttribute(shape(0, 0.55, 1), 3),
  ];
  return g;
}

/** One eyebrow, full by the nose and drawn out to a point, combed from one end to the other. */
export function browShape(e: 1 | -1, colour: THREE.ColorRepresentation): THREE.BufferGeometry {
  const g = browAt(e, colour, 0, 0);
  g.morphAttributes.position = [browAt(e, colour, 1, 0).attributes.position, browAt(e, colour, 0, 1).attributes.position];
  return g;
}

/** Both together. The first morph lifts them and the second knits them. */
export function browPair(colour: THREE.ColorRepresentation): THREE.BufferGeometry {
  const both = [browShape(1, colour), browShape(-1, colour)];
  const g = mergeGeometries(both)!;
  for (const b of both) b.dispose();
  return g;
}

function browAt(e: 1 | -1, colour: THREE.ColorRepresentation, up: number, knit: number): THREE.BufferGeometry {
  const ALONG = 22;
  const OVER = 6;
  const base = new THREE.Color(colour);
  const col = new THREE.Color();
  const at: number[] = [];
  const tint: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= ALONG; i++) {
    const t = i / ALONG;
    const x = 0.0135 + 0.0365 * t - 0.0028 * knit * (1 - t);
    const y =
      0.0318 +
      0.0056 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.8)) -
      0.0042 * t * t +
      up * (0.0052 + 0.002 * Math.sin(Math.PI * t)) +
      knit * (0.0008 - 0.0046 * (1 - t) ** 2);
    const tall = 0.0036 * Math.pow(Math.min(1, t * 7 + 0.25), 0.6) * (1 - 0.82 * t * t);
    for (let j = 0; j <= OVER; j++) {
      const v = (j / OVER) * 2 - 1;
      const strand = 0.5 + 0.5 * Math.sin(i * 2.6 + j * 1.9);
      const yy = y + v * tall + (Math.abs(v) === 1 ? 0.0006 * (strand - 0.5) : 0);
      at.push(x * e, yy, skinAt(x, yy) - 0.0004 + 0.0021 * Math.sqrt(1 - v * v) * (1 - 0.4 * t) + 0.0003 * strand);
      col.copy(base).multiplyScalar(0.8 + 0.5 * strand);
      tint.push(col.r, col.g, col.b);
      if (i && j) {
        const b = i * (OVER + 1) + j;
        const a = b - OVER - 1;
        if (e > 0) index.push(a - 1, b - 1, a, a, b - 1, b);
        else index.push(a - 1, a, b - 1, a, b, b - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Skin that lets a little light through where it turns from the sun, with freckles too fine to hang on corners. */
export function freckled<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = position;');
    s.fragmentShader = steady(s.fragmentShader).replace(
      '#include <common>',
      `#include <common>
      varying vec3 vFace;
      vec2 speck(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
      float freckles(vec2 p, float cell) {
        vec2 i = floor(p / cell), f = p / cell - i;
        vec2 r = speck(i), q = speck(i + 17.0);
        float size = 0.1 + 0.17 * q.x;
        float d = length(f - (0.28 + 0.44 * r));
        float soft = max(fwidth(d), 0.05);
        return step(0.42, q.y) * (0.45 + 0.55 * r.x) * (1.0 - smoothstep(size - soft, size + soft, d));
      }`,
    );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      if (vFace.z > 0.02) {
        float across = abs(vFace.x);
        // Over the nose and cheeks, thinning out towards the jaw and temples.
        float where = exp(-pow((vFace.y + 0.017) / 0.017, 2.0)) * smoothstep(0.066, 0.03, across);
        float spots = max(freckles(vFace.xy, 0.0052), 0.8 * freckles(vFace.xy * mat2(0.8, 0.6, -0.6, 0.8) + 0.013, 0.0038));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.68, 0.5, 0.4), spots * where * 0.8);
        vec2 nostril = (vec2(across, vFace.y) - vec2(0.0066, -0.0298)) / vec2(0.0034, 0.0018);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.3, 0.17, 0.14), 0.7 * smoothstep(1.4, 0.5, length(nostril)));
        roughnessFactor -= 0.16 * exp(-pow(vFace.x / 0.007, 2.0) - pow((vFace.y + 0.008) / 0.02, 2.0));
      }`,
    );
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FLESH}`);
    moonlit(s);
  };
  m.customProgramCacheKey = () => 'life-freckled';
  return m;
}

/** An ear for those whose hair doesn't hide it: a rolled rim, the fold inside it, a hollow and a lobe. */
export function earShape(e: 1 | -1, skin: THREE.ColorRepresentation, fine: boolean): THREE.BufferGeometry {
  const [rings, segs] = fine ? [12, 30] : [7, 16];
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const base = new THREE.Color(skin);
  const c = new THREE.Color();
  const bell = (v: number, at: number, w: number) => Math.exp(-(((v - at) / w) ** 2));
  const flare = 0.32;
  for (let i = 0; i <= rings; i++)
    for (let j = 0; j <= segs; j++) {
      const r = i / rings;
      // 0 at the top, going round by the back.
      const a = (j / segs) * Math.PI * 2;
      const up = Math.cos(a);
      const back = Math.sin(a);
      const low = clamp(-up);
      const wide = (0.0178 + 0.0035 * up) * (1 - 0.3 * low * low);
      const f = -back * r * wide + 0.004 * low * r;
      const u = up * r * 0.031;
      const lobe = smooth(-0.008, -0.022, u);
      const front = smooth(-0.35, 0.75, -back);
      const rim = bell(r, 0.86, 0.13) * 0.0052 * (1 - lobe) * (1 - 0.75 * front);
      const fold = bell(r, 0.52, 0.13) * 0.0038 * (1 - lobe) * (1 - front) * smooth(0.9, 0.2, up);
      const hollow = bell(Math.hypot(f - 0.003, (u + 0.003) * 0.75), 0, 0.0075);
      const flap = bell(Math.hypot(f - 0.0125, u + 0.004), 0, 0.005);
      // The edge goes back to the head, so there is no seeing behind it.
      const h = 0.004 + rim + fold + lobe * 0.003 - 0.0075 * hollow + 0.0035 * flap - 0.028 * smooth(0.9, 1, r);
      pos.push(e * (0.1025 + h * Math.cos(flare) - f * Math.sin(flare)), -0.008 + u, -0.03 + f * Math.cos(flare) + h * Math.sin(flare));
      const deep = clamp(0.75 * hollow + 0.35 * bell(r, 0.69, 0.08) * (1 - lobe) * (1 - front));
      c.copy(base).multiply(new THREE.Color(1 - 0.45 * deep, 0.84 - 0.45 * deep, 0.8 - 0.42 * deep));
      col.push(c.r, c.g, c.b);
      if (i && j) {
        const k = i * (segs + 1) + j;
        const o = k - segs - 1;
        if (e > 0) index.push(o, k, k - 1, o, k - 1, o - 1);
        else index.push(o, k - 1, k, o, o - 1, k - 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
