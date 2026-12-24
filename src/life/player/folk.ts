/** Other keepers: the same bones as the hero, in jumpers, waistcoats and caps. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ease, share } from '../halfway';
import { Rig, clamp, smooth } from '../rig';
import { mirror, sculpt, smoothWeights, toGeometry, type Prim, type Sculpt, type V3 } from '../sculpt';
import { settle, steady } from '../steady';
import { Gaze, makeLids } from './eyes';
import { fabric, FLESH, type Stuff } from './fabric';
import { CROPPED, growHair, type Hair, type HairLook } from './hair';
import { browPair } from './face';
import { HEAD, KEEPER_BONES, makeFace, makeFingers, type FaceLook } from './model';

type Quality = 'low' | 'medium' | 'high';

export interface FolkLook {
  scale: number;
  /** 1 is slim; a stout man is about 1.25. */
  girth: number;
  face: FaceLook;
  hair: HairLook;
  body: number;
  sleeve: number;
  collar: number;
  trousers: number;
  /** Cable and rib knitting rather than cloth. */
  knit: boolean;
  /** Colour of a waistcoat over the shirt. */
  vest?: number;
  cap?: number;
  bun?: boolean;
  /** A coat over the jumper, open at the front, or a bib and braces. */
  over?: { kind: 'jacket' | 'bib'; colour: number };
  /** Legs below the shorts: bare, or this colour. */
  shorts?: { below?: number };
  socks?: number;
  boots?: number;
  /** Boots to the knee. */
  wellies?: boolean;
  gloves?: number;
  /** Cloth that hangs from the waist: added to the body, and moved by the legs. */
  hem?: (skin: (name: string) => number) => THREE.BufferGeometry;
  /** Anything worn on the head, in the face's own space. */
  head?: (keep: <T extends { dispose(): void }>(t: T) => T) => THREE.Object3D;
  /** Narrower across the shoulders, broader at the hip. */
  woman?: boolean;
}

export interface Folk {
  root: THREE.Group;
  rig: Rig;
  hair: Hair;
  gaze: Gaze;
  /** The lips: their first morph smiles and the second opens as they talk. */
  mouth: THREE.Mesh;
  /** The first morph lifts them and the second knits them. */
  brows: THREE.Mesh;
}

const TAGS = ['body', 'sleeve', 'collar', 'skin', 'scalp', 'leg', 'sock', 'boot'] as const;
type Tag = (typeof TAGS)[number];

/** One body is sculpted and every keeper is cut from it. */
export class FolkPattern {
  private s: Sculpt;
  private geo: THREE.BufferGeometry;
  private tag: Uint8Array;
  private names = new Rig(KEEPER_BONES);

  constructor(quality: Quality) {
    const rig = new Rig(KEEPER_BONES);
    const prims: Prim[] = [];
    const tags: Tag[] = [];
    const add = (tag: Tag, bone: string, a: V3, b: V3, ra: number, rb: number, k = 0.03, extra: Partial<Prim> = {}) => {
      prims.push({ bone: rig.id(bone), a, b, ra, rb, k, ...extra });
      tags.push(tag);
    };
    const pair = (tag: Tag, bone: string, a: V3, b: V3, ra: number, rb: number, k = 0.03, extra: Partial<Prim> = {}) => {
      const p: Prim = { bone: rig.id(bone + 'L'), a, b, ra, rb, k, ...extra };
      prims.push(p, mirror(p, rig.id(bone + 'R')));
      tags.push(tag, tag);
    };
    const flat = { squash: [{ n: [0, 0, 1] as V3, s: 0.72 }], soft: 0.05 };
    add('body', 'hips', [0, 0.95, -0.005], [0, 1.0, -0.005], 0.148, 0.146, 0.04, flat);
    add('body', 'spine', [0, 1.05, -0.005], [0, 1.15, -0.005], 0.14, 0.15, 0.06, flat);
    add('body', 'chest', [0, 1.22, -0.01], [0, 1.31, -0.01], 0.16, 0.15, 0.06, flat);
    add('body', 'chest', [0.08, 1.36, -0.012], [-0.08, 1.36, -0.012], 0.07, 0.07, 0.06, { soft: 0.03 });
    add('leg', 'hips', [0.05, 0.9, -0.01], [-0.05, 0.9, -0.01], 0.115, 0.115, 0.03, { soft: 0.02 });
    add('skin', 'neck', [0, 1.4, -0.005], [0, 1.52, 0.004], 0.05, 0.05, 0.01);
    add('collar', 'chest', [0, 1.418, -0.008], [0, 1.428, -0.002], 0.074, 0.07, 0.01, { squash: [{ n: [0, 1, 0.25], s: 0.5 }] });
    add('scalp', 'head', [0, 1.6, -0.004], [0, 1.588, -0.012], 0.1, 0.099, 0.02);
    pair('sleeve', 'arm', [0.158, 1.352, -0.005], [0.287, 1.128, -0.018], 0.066, 0.053, 0.05, { soft: 0.02 });
    pair('sleeve', 'elbow', [0.292, 1.119, -0.02], [0.371, 0.927, 0.008], 0.053, 0.043, 0.03, { soft: 0.015 });
    pair('collar', 'elbow', [0.369, 0.932, 0.007], [0.378, 0.911, 0.01], 0.0465, 0.0465, 0.008);
    pair('skin', 'hand', [0.383, 0.897, 0.012], [0.396, 0.862, 0.02], 0.034, 0.033, 0.01, { squash: [{ n: [0.92, 0.38, 0], s: 0.62 }] });
    pair('skin', 'hand', [0.385, 0.88, 0.034], [0.388, 0.846, 0.058], 0.0165, 0.014, 0.012);
    pair('leg', 'thigh', [0.088, 0.87, 0], [0.097, 0.5, 0.012], 0.094, 0.071, 0.02, { soft: 0.025 });
    pair('leg', 'knee', [0.098, 0.48, 0.013], [0.098, 0.27, -0.008], 0.07, 0.066, 0.03, { soft: 0.02 });
    pair('sock', 'knee', [0.098, 0.26, -0.008], [0.098, 0.15, -0.02], 0.052, 0.05, 0.004);
    pair('boot', 'knee', [0.098, 0.17, -0.018], [0.098, 0.11, -0.022], 0.056, 0.054, 0.012);
    pair('boot', 'ankle', [0.098, 0.085, -0.032], [0.1, 0.055, 0.06], 0.054, 0.049, 0.03);
    pair('boot', 'toe', [0.101, 0.05, 0.085], [0.103, 0.045, 0.13], 0.05, 0.044, 0.02, { squash: [{ n: [0, 1, 0], s: 0.85 }] });
    const cell = quality === 'high' ? 0.015 : quality === 'medium' ? 0.0175 : 0.025;
    this.s = sculpt(
      prims,
      {
        x: { from: -0.46, to: 0.46, cell: () => cell },
        y: { from: -0.02, to: 1.74, cell: () => cell },
        z: { from: -0.2, to: 0.22, cell: () => cell },
      },
      rig.parent,
      1,
    );
    smoothWeights(this.s, rig.bones.length, 2);
    this.geo = toGeometry(this.s);
    this.tag = tagOf(this.geo, prims, tags);
  }

  /** What a corner of the pattern is part of. */
  tags = (i: number): Tag => TAGS[this.tag[i]];

  cut(look: FolkLook): THREE.BufferGeometry {
    const g = this.geo.clone();
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const c = new Float32Array(p.count * 3);
    const knit = new Float32Array(p.count);
    // x skin, y rubber or leather; cloth is neither.
    const stuff = new Float32Array(p.count * 2);
    const short = look.hair.long < CROPPED;
    const dye: Record<Tag, THREE.Color> = {
      body: new THREE.Color(look.body),
      sleeve: new THREE.Color(look.sleeve),
      collar: new THREE.Color(look.collar),
      skin: new THREE.Color(look.face.skin),
      // What shows under and below the hair has to pass for more of it, in its shade.
      scalp: scalpOf(look),
      leg: new THREE.Color(look.trousers),
      sock: new THREE.Color(look.wellies ? (look.boots ?? 0x26322a) : (look.socks ?? 0xb9ae94)),
      boot: new THREE.Color(look.boots ?? 0x2a1d15),
    };
    const glove = new THREE.Color(look.gloves ?? look.face.skin);
    const below = new THREE.Color(look.shorts?.below ?? look.face.skin);
    const col = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const t = TAGS[this.tag[i]];
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      if (t === 'body' || (t === 'leg' && y > 0.8)) {
        // A belly, fullest at the front just above the waist.
        const w = (look.girth - 1) * Math.exp(-(((y - 1.07) / 0.17) ** 2));
        p.setXYZ(i, x * (1 + w * 0.7), y, z * (1 + w * (z > 0 ? 1.5 : 0.4)));
      }
      if (look.woman && t === 'body')
        p.setX(i, p.getX(i) * (y > 1.12 ? 0.92 : 1 - 0.1 * Math.exp(-(((y - 1.1) / 0.06) ** 2)) + 0.06 * clamp((1.02 - y) / 0.06)));
      if (look.over?.kind === 'jacket' && (t === 'body' || t === 'sleeve')) {
        const f = t === 'body' ? 0.013 : 0.007;
        p.setXYZ(i, p.getX(i) + n.getX(i) * f, y + n.getY(i) * f * 0.4, p.getZ(i) + n.getZ(i) * f);
      }
      col.copy(dye[t]);
      if (t === 'skin' && Math.abs(x) > 0.3) col.copy(glove);
      // Short hair leaves the temples clear.
      if (t === 'scalp' && short) col.lerp(dye.skin, 0.9 * smooth(-0.01, 0.025, z));
      if (look.shorts && t === 'leg' && y < 0.575) {
        col.copy(below);
        // Shorts stand away from the leg.
      } else if (look.shorts && t === 'leg' && y < 0.66) {
        const cx = Math.sign(x) * 0.095;
        p.setXYZ(i, cx + (x - cx) * 1.2, y, z * 1.2);
      }
      if (look.wellies && t === 'leg' && y < 0.36) {
        const cx = Math.sign(x) * 0.098;
        const w = y > 0.325 ? 1.17 : 1.08;
        p.setXYZ(i, cx + (x - cx) * w, y, z * w);
        col.copy(dye.sock);
      }
      // Under a waistcoat it is all shirt; the material draws the waistcoat on it.
      if (t === 'body' && look.vest !== undefined) col.copy(dye.sleeve);
      if (t === 'boot' && y < 0.022) col.multiplyScalar(0.5);
      col.multiplyScalar(0.84 + 0.16 * clamp(n.getY(i) * 0.6 + 0.6));
      col.toArray(c, i * 3);
      const bare =
        (t === 'scalp' && short) ||
        (t === 'skin' && !(Math.abs(x) > 0.3 && look.gloves)) ||
        (t === 'leg' && look.shorts && !look.shorts.below && y < 0.575);
      stuff[i * 2] = bare ? 1 : 0;
      stuff[i * 2 + 1] = t === 'boot' || (look.wellies && (t === 'sock' || (t === 'leg' && y < 0.36))) ? 1 : 0;
      knit[i] = look.knit && (t === 'body' || t === 'sleeve' || t === 'collar') ? 1 : 0;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setAttribute('aKnit', new THREE.BufferAttribute(knit, 1));
    g.setAttribute('aStuff', new THREE.BufferAttribute(stuff, 2));
    if (!look.hem) return g;
    const hem = look.hem((k) => this.names.id(k));
    if (!hem.attributes.aStuff)
      hem.setAttribute('aStuff', new THREE.BufferAttribute(new Float32Array(hem.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) if (!hem.attributes[k]) g.deleteAttribute(k);
    const all = mergeGeometries([g, hem])!;
    g.dispose();
    hem.dispose();
    return all;
  }

  dispose() {
    this.geo.dispose();
  }
}

function tagOf(g: THREE.BufferGeometry, prims: Prim[], tags: Tag[]): Uint8Array {
  const p = g.attributes.position;
  const out = new Uint8Array(p.count);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const q = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    let best = 9;
    for (let j = 0; j < prims.length; j++) {
      const r = prims[j];
      a.fromArray(r.a);
      b.fromArray(r.b).sub(a);
      q.fromBufferAttribute(p, i).sub(a);
      if (r.squash)
        for (const s of r.squash) {
          const l = Math.hypot(...s.n) || 1;
          const d = ((q.x * s.n[0] + q.y * s.n[1] + q.z * s.n[2]) / l) * (1 / s.s - 1);
          q.x += (s.n[0] / l) * d;
          q.y += (s.n[1] / l) * d;
          q.z += (s.n[2] / l) * d;
        }
      const t = clamp(q.dot(b) / Math.max(b.lengthSq(), 1e-9));
      const d = q.addScaledVector(b, -t).length() - (r.ra + (r.rb - r.ra) * t);
      if (d < best) {
        best = d;
        out[i] = TAGS.indexOf(tags[j]);
      }
    }
  }
  return out;
}

/** Drawn on in the resting pose, as a waistcoat is. */
const OVER = {
  jacket: `{
          float ax = abs(vCut.x);
          float ahead = vCut.z > -0.01 && ax < 0.16 ? 1.0 : -1.0;
          // Open down the front, wider at the throat where the lapels turn back.
          float gap = 0.028 + max(0.0, vCut.y - 1.12) * 0.24 + max(0.0, 1.04 - vCut.y) * 0.25;
          float d = ahead > 0.0 ? ax - gap : 1.0;
          d = min(d, 1.43 - vCut.y);
          d = min(d, max(vCut.y - 0.955, ax - 0.19));
          d = min(d, mix(1.0, vCut.y - 0.925, step(0.33, ax)));
          float w = fwidth(d) + 1e-5;
          vec3 cloth = uCoat * (0.9 + 0.16 * sin((vCut.x + vCut.y) * 620.0) * sin((vCut.x - vCut.y + vCut.z) * 620.0));
          if (ahead > 0.0) {
            float lapel = ax - gap - 0.045 * smoothstep(1.12, 1.3, vCut.y);
            cloth *= 1.0 - 0.4 * smoothstep(0.004, 0.0, abs(lapel)) * step(1.12, vCut.y);
            vec2 b = abs(vec2(ax - 0.1, vCut.y - 1.02)) - vec2(0.035, 0.0);
            cloth *= 1.0 - 0.45 * smoothstep(0.004, 0.0, max(b.x, b.y - 0.002));
          }
          cloth *= 1.0 - 0.35 * smoothstep(0.004, 0.0, abs(d - 0.01));
          diffuseColor.rgb = mix(diffuseColor.rgb, cloth, smoothstep(-w, w, d));
        }`,
  bib: `{
          float ax = abs(vCut.x);
          float bib = min(0.098 - ax, 1.285 - vCut.y);
          if (vCut.z < 0.0) bib = min(bib, 1.12 - vCut.y);
          float brace = vCut.y > 1.1 ? 0.017 - abs(ax - mix(0.082, 0.1, smoothstep(1.2, 1.4, vCut.y))) : -1.0;
          float d = ax < 0.175 ? max(max(bib, brace), 1.02 - vCut.y) : -1.0;
          float w = fwidth(d) + 1e-5;
          vec3 cloth = uCoat * (0.92 + 0.1 * sin((vCut.x + vCut.y) * 800.0));
          vec2 b = abs(vec2(vCut.x, vCut.y - 1.2)) - vec2(0.055, 0.045);
          if (vCut.z > 0.0) cloth *= 1.0 - 0.4 * smoothstep(0.004, 0.0, abs(max(b.x, b.y)));
          // Tar, where hands get wiped.
          vec2 q = vCut.xy + 0.012 * vec2(sin(vCut.y * 90.0 + 1.0), sin(vCut.x * 110.0)) + 0.006 * sin(vCut.yx * 260.0);
          float tar = sin(q.x * 31.0 + 2.0) * sin(q.y * 13.0 + 1.0) * sin(q.x * 11.0 - q.y * 9.0);
          cloth = mix(cloth, vec3(0.02), 0.85 * smoothstep(0.5, 0.56, tar));
          diffuseColor.rgb = mix(diffuseColor.rgb, cloth, smoothstep(-w, w, d));
        }`,
};

/** What everybody but the keeper wears. Knitting is thick and falls in few folds; a waistcoat or jacket lies smoother over it. */
const WORN: Stuff = {
  body: 'folk',
  height: `
    float cloth = 1.0 - clamp(vStuff.x + vStuff.y, 0.0, 1.0);
    float knit = clamp(vKnit, 0.0, 1.0) * (1.0 - cOver);
    float side = abs(p.x) > 0.19 ? p.z : p.x;
    float h = 0.0003 * cNoise(p * 150.0);
    if (cloth > 0.01) h += cloth * (bodyFolds(p) * mix(1.0, 0.75, knit) + knit * (0.0011 * abs(sin(side * 310.0)) * (0.6 + 0.4 * sin(p.y * 620.0)) + 0.0007 * cNoise(p * 240.0)));
    if (vStuff.y > 0.01) h += vStuff.y * 0.0022 * cRidge(p * vec3(14.0, 34.0, 14.0)) * smoothstep(0.02, 0.08, p.y);
    return h;`,
  look: `
    float bare = step(0.5, vStuff.x), hide = step(0.5, vStuff.y) * (1.0 - bare);
    float worn = cNoise(p * 9.0) * 0.6 + cNoise(p * 31.0) * 0.4;
    // White linen shows every shade, so on it the wear and the hollows are kept light, or they pass for stains.
    float pale = smoothstep(0.42, 0.72, min(diffuseColor.r, diffuseColor.b));
    diffuseColor.rgb *= mix(0.86 + 0.28 * worn, 1.0, max(bare, 0.85 * pale));
    cShade = mix(cShade, 1.0, 0.65 * pale);
    // Knees, elbows and the seat go pale before the rest does.
    float rub = (1.0 - bare) * (1.0 - hide) * (cBell(p.y - 0.48, 0.05) * step(0.02, p.z) * step(p.y, 0.8) + 0.6 * cBell(length(vec2(abs(p.x) - 0.29, p.y - 1.12)), 0.05)) * smoothstep(0.3, 0.7, worn);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.012, rub);
    float mud = smoothstep(0.17, 0.02, p.y + 0.06 * cNoise(p * 40.0)) * hide;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.066, 0.045), mud * 0.55);
    cShade = mix(cShade, 1.0, bare);
    cRough = mix(mix(0.92, 0.46 + 0.4 * mud, hide), 0.56, bare);`,
  thirst: 'bare > 0.5 ? 0.25 : hide > 0.5 ? 0.15 : 0.9',
};

/** Wool, linen and leather in one material: knitting shows where the wearer has it. */
export function folkMaterial(vest?: number, over?: FolkLook['over'], plain = true): THREE.MeshStandardMaterial {
  const dye = { value: new THREE.Color(over?.colour ?? vest) };
  // Drawn on in the resting pose: open at the throat, buttoned below, stitched along the edge.
  const worn =
    over !== undefined
      ? OVER[over.kind]
      : vest === undefined
        ? ''
        : `{
          float ax = abs(vCut.x);
          float neck = vCut.z > 0.0 ? max(0.0, vCut.y - 1.17) * 0.42 : -1.0;
          float arm = mix(0.142, 0.2, smoothstep(1.24, 1.1, vCut.y));
          float d = min(min(arm - ax, vCut.y - 0.965), 1.405 - vCut.y);
          if (vCut.z > 0.0 && vCut.y > 1.17) d = min(d, ax - neck);
          float w = fwidth(d) + 1e-5;
          vec3 tweed = uCoat * (0.86 + 0.2 * sin((vCut.x + vCut.y) * 700.0) * sin((vCut.x - vCut.y) * 700.0));
          tweed *= 1.0 - 0.45 * smoothstep(0.0025, 0.0, abs(d - 0.008));
          if (vCut.z > 0.0 && vCut.y < 1.17) {
            tweed *= 1.0 - 0.5 * smoothstep(0.0025, 0.0, ax);
            vec2 b = vec2(vCut.x - 0.012, (fract(vCut.y / 0.05) - 0.5) * 0.05);
            tweed = mix(tweed, vec3(0.75, 0.52, 0.2), smoothstep(0.0075, 0.0055, length(b)));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, tweed, smoothstep(-w, w, d));
        }`;
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
  });
  m.customProgramCacheKey = () => 'folk' + (over?.kind ?? (vest === undefined ? '' : 'vest')) + (plain ? '-plain' : '');
  m.onBeforeCompile = (s) => {
    s.uniforms.uCoat = dye;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aKnit; attribute vec2 aStuff; varying float vKnit; varying vec2 vStuff; varying vec3 vCut;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKnit = aKnit; vStuff = aStuff; vCut = position;');
    s.fragmentShader = steady(s.fragmentShader)
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vKnit; varying vec2 vStuff; varying vec3 vCut; uniform vec3 uCoat; float cOver = 0.0;',
      )
      .replace(
        '#include <alphamap_fragment>',
        `{
          float side = abs(vCut.x) > 0.19 ? vCut.z : vCut.x;
          float fine = clamp(0.004 / (fwidth(side) + 1e-5), 0.0, 1.0);
          // Plaited cables with moss stitch between, and ribbing at waist and cuffs.
          float u = abs(fract(side / 0.075 + 0.5) - 0.5) * 0.075;
          float turn = sin(vCut.y * 110.0);
          float cable = smoothstep(0.017, 0.013, u) * (0.5 + 0.5 * sin(u * 330.0 * turn + vCut.y * 55.0));
          float moss = 0.5 + 0.5 * sin(side * 620.0) * sin(vCut.y * 620.0);
          float rib = 0.5 + 0.5 * sin(side * 420.0);
          float wool = vCut.y < 0.99 ? rib : mix(moss * 0.55, 0.35 + cable, smoothstep(0.019, 0.015, u));
          diffuseColor.rgb *= mix(1.0, 0.66 + 0.46 * wool, max(vKnit, 0.0) * fine);
        }
        if (vKnit > -0.5) { ${worn.replace('smoothstep(-w, w, d));', 'smoothstep(-w, w, d));\ncOver = smoothstep(-w, w, d);')} }
        #include <alphamap_fragment>`,
      );
    if (plain) return;
    fabric(s, WORN);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>\nif (vStuff.x > 0.5) {${FLESH}\n}`,
    );
  };
  return m;
}

/** Many small coloured parts become one mesh, with their colours in the corners. */
export function bake(parts: THREE.Object3D, skip?: THREE.Object3D): THREE.BufferGeometry {
  parts.updateMatrixWorld(true);
  const inv = parts.matrixWorld.clone().invert();
  const out: THREE.BufferGeometry[] = [];
  const m4 = new THREE.Matrix4();
  const walk = (o: THREE.Object3D) => {
    if (o === skip) return;
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!g.attributes.color) {
        const c = new Float32Array(g.attributes.position.count * 3);
        for (let i = 0; i < c.length; i += 3) mat.color.toArray(c, i);
        g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      }
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
      g.morphAttributes = {};
      g.morphTargetsRelative = false;
      g.applyMatrix4(m4.multiplyMatrices(inv, m.matrixWorld));
      out.push(g);
    }
    for (const c of o.children) walk(c);
  };
  walk(parts);
  const g = mergeGeometries(out)!;
  for (const o of out) o.dispose();
  return g;
}

/** One hand's fingers in one mesh, closed, with a morph for each that opens it. */
export function fingered(keep: <T extends { dispose(): void }>(t: T) => T, skinM: THREE.Material, e: 1 | -1): THREE.BufferGeometry {
  const g = bake(makeFingers(keep, skinM, e));
  // Knuckles and finger ends are pinker than the rest.
  const { position: p, color: c } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const red = 0.2 * Math.exp(-(((p.getY(i) - 0.853) / 0.009) ** 2)) + 0.12 * clamp((0.818 - p.getY(i)) / 0.02);
    c.setXYZ(i, c.getX(i), c.getY(i) * (1 - red), c.getZ(i) * (1 - red));
  }
  g.morphAttributes = { position: [], normal: [] };
  for (let f = 0; f < 4; f++) {
    const open = bake(makeFingers(keep, skinM, e, f));
    g.morphAttributes.position!.push(open.attributes.position);
    g.morphAttributes.normal!.push(open.attributes.normal);
  }
  return g;
}

export interface FolkMaterials {
  cloth: THREE.Material;
  face: THREE.Material;
  eyes: THREE.Material;
  skin: THREE.Material;
}
/** Faces and hands: pores, and light that goes a little way in. A cap or a neckband baked into the same mesh is left as it is. */
function living(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  m.customProgramCacheKey = () => 'folk-living';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = position;');
    s.fragmentShader = steady(s.fragmentShader).replace('#include <common>', '#include <common>\nvarying vec3 vCut;');
    fabric(s, {
      height: 'return 0.0001 * cNoise(p * 420.0) + 0.00012 * cNoise(p * 150.0);',
      deep: 0.0003,
      look: `
        float bare = smoothstep(1.2, 1.5, vColor.r / max(vColor.b, 1e-3));
        cShade = mix(cShade, 1.0, bare);
        diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(1.03, 0.97, 0.955), vec3(0.98, 1.01, 1.0), cNoise(p * 48.0)), bare);
        cRough = mix(0.92, 0.5 + 0.14 * cNoise(p * 70.0), bare);`,
      thirst: '0.25',
    });
    s.fragmentShader = s.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>\nif (vColor.r > vColor.b * 1.3) {${FLESH}\n}`,
    );
  };
  return m;
}

export function folkMaterials(plain = false): FolkMaterials {
  const skin = plain ? settle : living;
  return {
    cloth: folkMaterial(undefined, undefined, plain),
    face: skin(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.7,
        emissive: 0x4a362d,
        emissiveIntensity: 0.5,
      }),
    ),
    eyes: settle(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.14,
        emissive: 0x24211f,
      }),
    ),
    skin: skin(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 })),
  };
}

export function makeFolk(
  look: FolkLook,
  pattern: FolkPattern,
  mats: FolkMaterials,
  quality: Quality,
  keep: <T extends { dispose(): void }>(t: T) => T,
): Folk {
  const rig = new Rig(KEEPER_BONES);
  ease(rig);
  const root = new THREE.Group();
  root.scale.setScalar(look.scale);
  root.add(rig.bones[0]);
  // A child's head is large for the body; a grown one's is not.
  if (look.scale > 0.85) rig.get('head').scale.setScalar(HEAD);
  const cloth = keep(pattern.cut(look));
  share(cloth, rig);
  const body = new THREE.SkinnedMesh(
    cloth,
    look.vest === undefined && !look.over ? mats.cloth : keep(folkMaterial(look.vest, look.over, quality === 'low')),
  );
  body.frustumCulled = false;
  body.bind(rig.skeleton, new THREE.Matrix4());
  root.add(body);
  keep(rig.skeleton);
  const hang = (bone: string, m: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const r = rig.rest[rig.id(bone)];
    m.position.set(x - r.x, y - r.y, z - r.z);
    rig.get(bone).add(m);
  };

  // Parts are made with their own materials, then baked together and thrown away.
  const scrap: { dispose(): void }[] = [];
  const temp = <T extends { dispose(): void }>(t: T) => (scrap.push(t), t);
  const {
    face,
    eyes,
    brows: still,
    pupils,
    lips,
  } = makeFace(temp, quality, { ...look.face, roots: scalpOf(look), ears: look.hair.long < CROPPED });
  // Lips move, so they are not baked in.
  face.remove(lips, still);
  if (look.cap !== undefined) face.add(flatCap(temp, look.cap));
  if (look.head) face.add(look.head(temp));
  if (look.bun) {
    const m = temp(new THREE.MeshStandardMaterial({ color: look.hair.mid }));
    const bun = new THREE.Mesh(temp(new THREE.SphereGeometry(0.052, 14, 10)), m);
    bun.scale.set(1.1, 0.9, 0.85);
    bun.position.set(0, 0.062, -0.152);
    face.add(bun);
  }
  // The irises move in the white and the lids move over both, so each is its own piece.
  const irises = new THREE.Group();
  face.add(irises);
  face.updateMatrixWorld(true);
  for (const p of pupils) irises.attach(p);
  const iris = new THREE.Mesh(keep(bake(irises)), mats.eyes);
  face.remove(irises);
  const lids = new THREE.Mesh(keep(makeLids(look.face.skin)), mats.face);
  const head = new THREE.Group();
  const brows = new THREE.Mesh(keep(browPair(look.face.brow)), mats.face);
  const mouth = new THREE.Mesh(keep(lips.geometry.clone()), mats.face);
  head.add(new THREE.Mesh(keep(bake(face)), mats.face), iris, lids, mouth, brows);
  hang('head', head, 0, 1.575, 0.034);
  const skinM = temp(new THREE.MeshStandardMaterial({ color: look.gloves ?? look.face.skin }));
  // A ribbed neckband, so that cloth meets skin in a clean line
  const band = temp(new THREE.TorusGeometry(0.0675, 0.0135, 10, 60));
  const bp = band.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const rib = 1 + 0.007 * Math.cos((i % 61) * Math.PI);
    bp.setXYZ(i, bp.getX(i) * rib, bp.getY(i) * rib, bp.getZ(i) * 1.25);
  }
  band.computeVertexNormals();
  const neck = new THREE.Mesh(band, temp(new THREE.MeshStandardMaterial({ color: look.collar })));
  neck.rotation.x = Math.PI / 2 + 0.12;
  const round = new THREE.Group();
  round.add(neck);
  hang('chest', new THREE.Mesh(keep(bake(round)), mats.skin), 0, 1.446, -0.003);
  for (const e of [1, -1] as const) {
    const hand = new THREE.Mesh(keep(fingered(temp, skinM, e)), mats.skin);
    const bone = e > 0 ? 'handL' : 'handR';
    hang(bone, hand);
    rig.get(bone).userData.fingers = hand;
  }
  for (const s of scrap) s.dispose();

  const hair = growHair(quality, look.hair);
  keep(hair.mesh.geometry);
  keep(hair.mesh.material as THREE.Material);
  keep(hair.mesh.customDepthMaterial!);
  hang('head', hair.mesh);
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    o.castShadow = true;
    o.receiveShadow = quality !== 'low';
  });
  for (const o of [brows, mouth, lids, iris]) o.castShadow = false;
  return { root, rig, hair, gaze: new Gaze([iris], lids), mouth, brows };
}

/** A tweed cap: a flat crown pulled forward over a stiff peak. In the face's own space. */
/** What is seen between the locks: more hair in the shade, and where it is cut short some of the skin as well. */
function scalpOf({ hair, face }: { hair: HairLook; face: FaceLook }): THREE.Color {
  const c = new THREE.Color(hair.dark).lerp(new THREE.Color(hair.mid), 0.7).multiplyScalar(1.6);
  return hair.long < CROPPED ? c.lerp(new THREE.Color(face.skin), 0.55) : c;
}

function flatCap(keep: <T extends { dispose(): void }>(t: T) => T, colour: number): THREE.Group {
  const g = new THREE.Group();
  const crown = keep(new THREE.SphereGeometry(1, 40, 20));
  const p = crown.attributes.position;
  const c = new Float32Array(p.count * 3);
  const base = new THREE.Color(colour);
  const col = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    let y = p.getY(i);
    const z = p.getZ(i);
    const fleck = Math.sin(x * 47) * Math.sin(z * 41);
    const pane = Math.max(Math.cos(x * 24), Math.cos(z * 24)) > 0.96 ? 0.72 : 1;
    y = y > 0 ? y * (0.72 - 0.34 * z) : y * 0.28;
    p.setXYZ(i, x * 0.126, y * 0.082, z * 0.14);
    col.copy(base).multiplyScalar((0.94 + 0.1 * fleck) * pane);
    col.toArray(c, i * 3);
  }
  crown.setAttribute('color', new THREE.BufferAttribute(c, 3));
  crown.computeVertexNormals();
  const m = keep(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(colour).multiplyScalar(0.8),
    }),
  );
  const peak = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 28, 10)), m);
  peak.scale.set(0.088, 0.009, 0.07);
  peak.position.set(0, 0.052, 0.098);
  peak.rotation.x = 0.28;
  const top = new THREE.Mesh(crown, m);
  top.position.set(0, 0.076, -0.03);
  top.rotation.x = 0.1;
  g.add(top, peak);
  return g;
}

/** One pattern and one set of materials between everybody, made when the first of them is. */
export class FolkShop {
  private cutFrom: FolkPattern | null = null;
  private mats: FolkMaterials | null = null;
  constructor(private quality: Quality) {}
  get pattern(): FolkPattern {
    return (this.cutFrom ??= new FolkPattern(this.quality));
  }
  make(look: FolkLook, keep: <T extends { dispose(): void }>(t: T) => T): Folk {
    this.mats ??= folkMaterials(this.quality === 'low');
    return makeFolk(look, this.pattern, this.mats, this.quality, keep);
  }
  dispose() {
    this.cutFrom?.dispose();
    for (const m of Object.values(this.mats ?? {})) m.dispose();
  }
}
