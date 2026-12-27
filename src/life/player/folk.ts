/** Other keepers: the same bones as the hero, in jumpers, waistcoats and caps. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BLOWN, BREEZE } from '../breeze';
import { ease, share } from '../halfway';
import { Scalp } from './scalp';
import { Rig, clamp, lerp, smooth } from '../rig';
import { mirror, sculpt, smoothWeights, toGeometry, type Prim, type Sculpt, type V3 } from '../sculpt';
import { moonlit, settle, steady } from '../steady';
import type { Gaze, Morphs } from './eyes';
import { BLOOD, fabric, FLESH, indoors, lamplit, plainFlesh, type Stuff } from './fabric';
import { thinned } from '../thin';
import { CROPPED, growHair, type Hair, type HairLook } from './hair';
import { earShape } from './face';
import { DYE } from './dress';
import type { Skull } from './head';
import { Tailor, hangs, neckline, opening, type Garment, type Tag } from './wardrobe';
import { CHILD, PLAIN, makeVisage, type FaceLook } from './visage';
import { handShape } from './hand';
import { drapeOf } from './drape';
import { KNOT } from './necktie';
import { HEAD, KEEPER_BONES, SLOPE, bonesFor } from './model';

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
  shorts?: {
    below?: number;
    /** Football shorts, cut well above the knee, and socks pulled up to it. */ kit?: boolean;
  };
  socks?: number;
  boots?: number;
  /** Boots to the knee. */
  wellies?: boolean;
  gloves?: number;
  /** A hat of cloth, leather and metal, which shines where its materials are smooth. */
  hat?: (temp: <T extends { dispose(): void }>(t: T) => T, skull: Skull) => THREE.Object3D;
  /** Dye that has got into the skin of both hands, and will not come off. */
  stain?: number;
  /** Cloth that hangs from the waist: added to the body, and moved by the legs. */
  hem?: (skin: (name: string) => number) => THREE.BufferGeometry;
  /** Anything worn on the head, in the face's own space. */
  /** What that is made of, if it is cloth. */
  headCloth?: 'cotton' | 'wool';
  head?: (keep: <T extends { dispose(): void }>(t: T) => T, skull: Skull) => THREE.Object3D;
  /** Garments with a cut of their own, over all the rest, in the order they are put on. */
  wear?: Garment[];
  /** The strap of a bag goes across this one, so the cloth is drawn towards it. */
  strap?: boolean;
  /** What closes the body at the neck: a ribbed band, a high roll of wool, or nothing. */
  neck?: 'band' | 'roll' | 'none';
  /** Stitches of the knitting: 1 an Aran, 0.5 plain. */
  stitch?: number;
  /** Narrower across the shoulders, broader at the hip. */
  woman?: boolean;
}

export interface Folk {
  root: THREE.Group;
  rig: Rig;
  hair: Hair;
  gaze: Gaze;
  /** The lips: their first morph smiles and the second opens as they talk. */
  mouth: Morphs;
  /** The first morph lifts them and the second knits them. */
  brows: Morphs;
  /** What mood.ts does to it. */
  feel: Morphs;
  /** A tweed cap, for whoever wears one: hidden when it is in their hands. */
  cap?: THREE.Mesh;
}

const TAGS: readonly Tag[] = ['body', 'sleeve', 'collar', 'skin', 'scalp', 'leg', 'sock', 'boot'];

/** One body is sculpted and every keeper is cut from it. */
export class FolkPattern {
  private s: Sculpt;
  private geo: THREE.BufferGeometry;
  private tag: Uint8Array;
  private names = new Rig([...KEEPER_BONES, ...drapeOf(KEEPER_BONES), KNOT]);
  private fine: boolean;

  constructor(quality: Quality) {
    this.fine = quality !== 'low';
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
    add('body', 'spine', [0, 1.05, -0.005], [0, 1.15, -0.007], 0.138, 0.148, 0.06, flat);
    add('body', 'chest', [0, 1.22, -0.01], [0, 1.3, -0.012], 0.156, 0.14, 0.06, flat);
    add('body', 'chest', [0.075, 1.345, -0.014], [-0.075, 1.345, -0.014], 0.06, 0.06, 0.06, { soft: 0.03 });
    // From the neck the shoulders slope.
    for (const e of [1, -1])
      add('body', 'chest', [0.02 * e, 1.418, -0.022], [0.128 * e, 1.362, -0.014], 0.038, 0.042, 0.04, { soft: 0.02 });
    add('leg', 'hips', [0.05, 0.9, -0.01], [-0.05, 0.9, -0.01], 0.115, 0.115, 0.03, { soft: 0.02 });
    add('skin', 'neck', [0, 1.4, -0.005], [0, 1.52, 0.004], 0.05, 0.05, 0.01);
    add('collar', 'chest', [0, 1.418, -0.008], [0, 1.428, -0.002], 0.074, 0.07, 0.01, { squash: [{ n: [0, 1, 0.25], s: 0.5 }] });
    add('scalp', 'head', [0, 1.6, -0.02], [0, 1.597, -0.016], 0.097, 0.097, 0.02, { squash: [{ n: [1, 0, 0], s: 0.85 }] });
    pair('sleeve', 'arm', [0.163, 1.343, -0.008], [0.287, 1.128, -0.018], 0.054, 0.045, 0.04, { soft: 0.02 });
    pair('sleeve', 'elbow', [0.292, 1.119, -0.02], [0.371, 0.927, 0.008], 0.045, 0.036, 0.03, { soft: 0.015 });
    pair('collar', 'elbow', [0.369, 0.932, 0.007], [0.376, 0.915, 0.0095], 0.039, 0.039, 0.008);
    // Only the wrist, and enough inside the hand to join them: the rest of it is in hand.ts.
    pair('skin', 'hand', [0.383, 0.897, 0.012], [0.389, 0.868, 0.018], 0.033, 0.016, 0.01, { squash: [{ n: [0.92, 0.38, 0], s: 0.62 }] });
    pair('leg', 'thigh', [0.086, 0.87, -0.006], [0.097, 0.5, 0.012], 0.089, 0.06, 0.02, { soft: 0.025 });
    pair('leg', 'knee', [0.098, 0.48, 0.011], [0.098, 0.27, -0.012], 0.057, 0.052, 0.03, { soft: 0.02 });
    pair('sock', 'knee', [0.098, 0.26, -0.012], [0.098, 0.15, -0.02], 0.049, 0.042, 0.004);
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

  /** The same for bones from `bonesFor`. Everything that hangs from the arms goes in and down with a woman's narrower shoulders, clothes and all. */
  cutFor(look: FolkLook): THREE.BufferGeometry {
    const g = this.cut(look);
    if (!look.woman) return g;
    const { position: p, skinIndex: at, skinWeight: w } = g.attributes;
    const side = new Map<number, number>();
    for (const n of ['arm', 'elbow', 'hand']) side.set(this.names.id(n + 'L'), 1).set(this.names.id(n + 'R'), -1);
    for (let i = 0; i < p.count; i++) {
      let [x, y] = [0, 0];
      for (let k = 0; k < 4; k++) {
        const e = side.get(at.getComponent(i, k));
        if (!e) continue;
        x -= e * SLOPE.in * w.getComponent(i, k);
        y -= SLOPE.down * w.getComponent(i, k);
      }
      if (x || y) p.setXY(i, p.getX(i) + x, p.getY(i) + y);
    }
    return g;
  }

  /** Cut and dyed to one person's look, on the shoulders that everybody is made with. */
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
    // With a shirt or nothing at the neck, the skin begins along a clean line, and `opening` covers the edge of it.
    const open = look.neck === 'none';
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
      if (look.woman && t === 'body') {
        const waist = Math.exp(-(((y - 1.1) / 0.075) ** 2));
        const bust = Math.exp(-(((y - 1.262) / 0.05) ** 2) - ((Math.abs(x) - 0.07) / 0.052) ** 2) * smooth(0.02, 0.07, z);
        p.setXYZ(
          i,
          p.getX(i) * lerp(1 - 0.1 * waist + 0.05 * clamp((1.02 - y) / 0.06), 0.93, smooth(1.1, 1.2, y)),
          y,
          p.getZ(i) * (1 - 0.05 * waist) + 0.024 * bust,
        );
      }
      if (look.woman && t === 'skin' && Math.abs(x) < 0.12) {
        const slim = smooth(1.385, 1.44, y);
        p.setXYZ(i, x * (1 - 0.15 * slim), y, z * (1 - 0.1 * slim) - 0.002 * slim);
      }
      if (look.face.bones?.man && t === 'skin' && Math.abs(x) < 0.12) {
        // Thicker, and thickest where it runs out into the shoulders.
        const thick = smooth(1.36, 1.42, y);
        p.setXYZ(i, x * (1 + 0.15 * thick), y, z * (1 + 0.1 * thick) - 0.002 * thick);
      }
      if (look.over?.kind === 'jacket' && (t === 'body' || t === 'sleeve')) {
        const f = t === 'body' ? 0.013 : 0.007;
        p.setXYZ(i, p.getX(i) + n.getX(i) * f, y + n.getY(i) * f * 0.4, p.getZ(i) + n.getZ(i) * f);
      }
      col.copy(dye[t]);
      if (t === 'skin' && Math.abs(x) > 0.3) col.copy(glove);
      const throat = open && Math.abs(x) < 0.15 && y > 1.36 && y < 1.5 && t !== 'scalp';
      const bareNeck = throat && y > neckline(z) - 0.004;
      if (throat) col.copy(bareNeck ? dye.skin : dye.body);
      else if (t === 'collar' && y > 1.3) col.copy(dye.body);
      // Short hair leaves the temples clear.
      if (t === 'scalp' && short) col.lerp(dye.skin, 0.9 * smooth(-0.01, 0.025, z));
      const high = look.shorts?.kit ? 0.07 : 0;
      if (high && t === 'leg' && y < 0.43) col.copy(y > 0.395 ? dye.collar : dye.sock);
      else if (look.shorts && t === 'leg' && y < 0.575 + high) {
        col.copy(below);
        // Shorts stand away from the leg.
      } else if (look.shorts && t === 'leg' && y < 0.66 + high) {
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
        bareNeck ||
        (t === 'scalp' && short) ||
        (t === 'skin' && !throat && !(Math.abs(x) > 0.3 && look.gloves)) ||
        (t === 'leg' && look.shorts && !look.shorts.below && y < 0.575 + high && !(high && y < 0.43));
      stuff[i * 2] = bare ? 1 : 0;
      stuff[i * 2 + 1] = t === 'boot' || (look.wellies && (t === 'sock' || (t === 'leg' && y < 0.36))) ? 1 : 0;
      knit[i] = look.knit && (t === 'body' || t === 'sleeve' || t === 'collar') ? (look.stitch ?? 1) : 0;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setAttribute('aKnit', new THREE.BufferAttribute(knit, 1));
    g.setAttribute('aStuff', new THREE.BufferAttribute(stuff, 2));
    if (look.wear) {
      const t = new Tailor(g, this.tags, this.fine, (k) => this.names.id(k));
      if (open) opening(look.body, look.knit ? 'knit' : 'plain')(t);
      for (const put of look.wear) put(t);
      t.under();
      if (t.parts.length) {
        const parts = [g, ...t.parts];
        for (const part of parts) for (const k of Object.keys(part.attributes)) if (!t.parts[0].attributes[k]) part.deleteAttribute(k);
        const all = mergeGeometries(parts.map((q) => evenBones(q)))!;
        for (const q of parts) q.dispose();
        const whole = look.hem ? this.hemmed(all, look.hem) : all;
        whole.userData.tied = t.tied;
        return whole;
      }
    }
    return look.hem ? this.hemmed(g, look.hem) : g;
  }

  private hemmed(g: THREE.BufferGeometry, make: NonNullable<FolkLook['hem']>): THREE.BufferGeometry {
    const hem = make((k) => this.names.id(k));
    if (!hem.attributes.aStuff)
      hem.setAttribute('aStuff', new THREE.BufferAttribute(new Float32Array(hem.attributes.position.count * 2), 2));
    hangs(hem);
    for (const k of Object.keys(g.attributes)) if (!hem.attributes[k]) g.deleteAttribute(k);
    const all = mergeGeometries([evenBones(g), evenBones(hem)])!;
    g.dispose();
    hem.dispose();
    return all;
  }

  dispose() {
    this.geo.dispose();
  }
}

/** Pieces made in different ways keep the numbers of their bones in the same kind of array, or they can't be joined. */
function evenBones(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const a = g.attributes.skinIndex.array;
  if (!(a instanceof Uint16Array)) g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(a), 4));
  return g;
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
    float jersey = step(0.1, vKnit) * step(vKnit, 0.4);
    if (cloth > 0.01) h += cloth * (vKnit < -3.5 && vKnit > -4.5 ? oilFolds(p) : bodyFolds(p) * (1.0 + 0.35 * jersey + 0.8 * step(0.4, knit) * step(knit, 0.6)));
    if (uStrap > 0.5 && vStuff.y < 0.5) h += strapFolds(p);
    if (jersey > 0.5) h += cloth * 0.0008 * stitch(threads(p)) * (1.0 - smoothstep(0.0006, 0.0017, cPx));
    else h += cloth * knit * (0.0011 * abs(sin(side * 310.0)) * (0.6 + 0.4 * sin(p.y * 620.0)) + 0.0007 * cNoise(p * 240.0));
    if (vStuff.y > 0.01) h += vStuff.y * 0.0022 * cRidge(p * vec3(14.0, 34.0, 14.0)) * smoothstep(0.02, 0.08, p.y);
    return h;`,
  look: `
    float bare = step(0.5, vStuff.x), hide = step(0.5, vStuff.y) * (1.0 - bare);
    float worn = cNoise(p * 9.0) * 0.6 + cNoise(p * 31.0) * 0.4;
    // White linen shows every shade, so on it the wear and the hollows are kept light, or they pass for stains.
    float pale = smoothstep(0.42, 0.72, min(diffuseColor.r, diffuseColor.b));
    bool oil = vKnit < -3.5 && vKnit > -4.5;
    diffuseColor.rgb *= oil ? 0.93 + 0.14 * worn : hide > 0.5 ? 0.86 + 0.28 * worn : mix(0.93 + 0.06 * worn, 1.0, max(bare, pale));
    // The folds are there for the light to find. Only the foot of one is a little darker.
    if (hide < 0.5 && !oil) cShade = mix(0.93, 1.0, smoothstep(0.0, 0.0018, cH));
    if (uStrap > 0.5 && hide < 0.5 && bare < 0.5) cShade *= mix(0.72, 1.0, smoothstep(0.0, 0.011, abs(strapAt(p).x) - 0.0155 + 0.2 * armAt(p).z));
    cFuzz = (1.0 - bare) * (1.0 - hide) * (oil ? 0.0 : 1.0);
    // Knees, elbows and the seat go pale before the rest does.
    float rub = (1.0 - bare) * (1.0 - hide) * (cBell(p.y - 0.48, 0.05) * step(0.02, p.z) * step(p.y, 0.8) + 0.6 * cBell(length(vec2(abs(p.x) - 0.29, p.y - 1.12)), 0.05)) * smoothstep(0.3, 0.7, worn);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.012, rub);
    float mud = smoothstep(0.17, 0.02, p.y + 0.06 * cNoise(p * 40.0)) * hide;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.066, 0.045), mud * 0.55);
    cShade = mix(cShade, 1.0, bare);
    if (bare > 0.5) diffuseColor.rgb *= ${BLOOD};
    // The chin keeps the light off the throat.
    cShade *= mix(1.0, mix(0.58, 1.0, smoothstep(1.478, 1.415, p.y + 0.35 * max(0.0, 0.02 - p.z))), bare * step(abs(p.x), 0.12) * step(1.36, p.y));
    cRough = mix(mix(0.92, 0.46 + 0.4 * mud, hide), 0.56, bare);
    if (bare < 0.5 && hide < 0.5 && !oil && (vKnit > -1.5 && vKnit < 0.4 || vKnit < -4.5)) {
      vec2 run = threads(p);
      if (vKnit > 0.1) {
        // Knitted plain: every stitch a small V, the columns standing out from the rows.
        float loop = stitch(run);
        diffuseColor.rgb *= mix(0.96, 0.8 + 0.34 * loop, 1.0 - smoothstep(0.0005, 0.0017, cPx));
        cRough = 0.98;
      } else if (vKnit < -4.5) {
        // Serge: a fine slanting rib, and wool that never takes the dye quite evenly.
        float rib = 0.5 + 0.5 * sin((run.x + run.y) * 2100.0);
        diffuseColor.rgb *= 1.0 + 0.3 * (rib - 0.5) * (1.0 - smoothstep(0.0006, 0.0015, cPx));
        diffuseColor.rgb *= 0.88 + 0.24 * cNoise(p * 620.0);
        cRough = 1.0;
      } else {
        // Linen and cotton: some threads are thicker than others, both ways.
        float warp = cNoise(vec3(run.x * 1000.0, run.y * 45.0, 1.0)), weft = cNoise(vec3(run.x * 45.0, run.y * 1000.0, 5.0));
        diffuseColor.rgb *= 1.0 + 0.26 * (warp + weft - 1.0) * (1.0 - smoothstep(0.0012, 0.003, cPx));
        cRough = 0.95;
      }
    }
    if (vKnit < -1.5 && vKnit > -4.5) {
      float across = threads(p).x;
      if (vKnit > -2.5) {
        // Tweed: a herringbone, and flecks of every colour the sheep went through.
        float col = across / 0.011;
        float leg = abs(fract(col) - 0.5) * 2.0;
        float bone = 0.5 + 0.5 * sin((p.y / 0.0032 + leg * 1.7) * 6.2832);
        float close = 1.0 - smoothstep(0.0005, 0.0016, cPx);
        diffuseColor.rgb *= 1.0 + (bone - 0.5) * 0.34 * close;
        float fleck = cNoise(p * 950.0), other = cNoise(p.zxy * 860.0 + 7.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.3, 0.13), 0.55 * smoothstep(0.72, 0.8, fleck) * (0.35 + 0.65 * close));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.13, 0.12), 0.5 * smoothstep(0.7, 0.78, other) * (0.35 + 0.65 * close));
        cRough = 0.95;
      } else if (vKnit > -3.5) {
        float twill = 0.5 + 0.5 * sin((across + p.y) * 2600.0);
        diffuseColor.rgb *= 0.92 + 0.16 * twill * (1.0 - smoothstep(0.0006, 0.0014, cPx));
        // Washed often: the threads that run down have gone pale unevenly.
        float faded = cNoise(vec3(across * 900.0, p.y * 38.0, 3.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.016, 0.6 * faded * (1.0 - smoothstep(0.0012, 0.003, cPx)) + 0.2 * worn);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.02, 0.35 * smoothstep(0.4, 0.8, worn) * smoothstep(0.35, 0.8, cH / 0.004));
        cRough = 0.9;
      } else {
        float high = smoothstep(0.5, 1.0, cH / 0.006);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.18 + 0.012, high * 0.5);
        diffuseColor.rgb *= 0.9 + 0.16 * cNoise(p * 13.0);
        cRough = 0.5 - 0.1 * high;
      }
    }`,
  thirst: 'bare > 0.5 ? 0.25 : hide > 0.5 ? 0.15 : 0.9',
};

/** The keeper's oilskin and jumper come in other colours once she has won them. */
const REDYE = /* glsl */ `{
  float dyeMain = uDyed * step(vKnit, -3.5), dyeTrim = uDyed * step(0.2, vKnit);
  diffuseColor.rgb = mix(diffuseColor.rgb, uMain * min(1.15, vColor.r / 0.55), dyeMain);
  diffuseColor.rgb = mix(diffuseColor.rgb, uTrim * min(1.15, vColor.r / 0.62), dyeTrim);
}`;

/**
 * Skirts, aprons and the tails of coats stand out and beat on the side away from the wind, and lie against the legs
 * on the other. How far below the waist each bit of them is comes in aStuff.x, below 0. On a lap it stays put.
 */
const SKIRTS = (lit: boolean) => /* glsl */ `
#ifdef USE_SKINNING
if (aStuff.x < 0.0 && uAir.z > 0.02) {
  float down = -aStuff.x;
  vec3 w = airIn();
  float lee = smoothstep(-0.35, 0.7, dot(normalize(position.xz + vec2(1e-5)), w.xz));
  vec4 up = bindMatrix * vec4(0.0, 1.0, 0.0, 0.0);
  up = boneMatX * up * skinWeight.x + boneMatY * up * skinWeight.y + boneMatZ * up * skinWeight.z + boneMatW * up * skinWeight.w;
  float hangs = smoothstep(0.55, 0.92, (bindMatrixInverse * up).y);
  float turn = min(0.62, uAir.z * (0.05 * smoothstep(0.15, 0.4, down) + 0.34 * lee));
  turn = (turn + airBeat(down, position) * (0.02 + 0.11 * lee) * min(uAir.z, 1.3)) * hangs;
  // Near the waist, and in a jacket, it is held in: hands rest there.
  turn *= mix(0.45, 1.0, smoothstep(0.12, 0.36, down));
  transformed += (w * sin(turn) + vec3(0.0, 0.9 * (1.0 - cos(turn)), 0.0)) * down;
  ${lit ? 'vNormal = normalize(vNormal + (viewMatrix * vec4(0.0, sin(turn) * dot(objectNormal, w), 0.0, 0.0)).xyz);' : ''}
}
#endif`;

/** The same cloth as the sun and the lamps see it, so that a shadow has the shape of what throws it. */
function shade(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.customProgramCacheKey = () => 'folk-shade';
  m.onBeforeCompile = (s) => {
    s.uniforms.uAir = BREEZE.air;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + BLOWN + '\nattribute vec2 aStuff;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>' + SKIRTS(false));
  };
  return m;
}

/** Wool, linen and leather in one material: knitting shows where the wearer has it. */
export function folkMaterial(
  vest?: number,
  over?: FolkLook['over'],
  plain = true,
  hers = false,
  strap = { value: hers ? 1 : 0 },
): THREE.MeshStandardMaterial {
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
  m.customProgramCacheKey = () =>
    'folk' + (over?.kind ?? (vest === undefined ? '' : 'vest')) + (plain ? '-plain' : '') + (hers ? '-hers' : '');
  m.onBeforeCompile = (s) => {
    s.uniforms.uCoat = dye;
    s.uniforms.uAir = BREEZE.air;
    s.uniforms.uStrap = strap;
    if (hers) Object.assign(s.uniforms, DYE);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\n' +
          BLOWN +
          '\nattribute float aKnit; attribute vec2 aStuff; varying float vKnit; varying vec2 vStuff; varying vec3 vCut;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKnit = aKnit; vStuff = aStuff; vCut = position;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>' + SKIRTS(true));
    s.fragmentShader = steady(s.fragmentShader)
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vKnit; varying vec2 vStuff; varying vec3 vCut; uniform vec3 uCoat, uMain, uTrim; uniform float uDyed; float cOver = 0.0, cFuzz = 0.0;\n' +
          '/** One stitch of plain knitting, 0..1, with v round and along in metres. */\n' +
          'float stitch(vec2 v) { float c = abs(fract(v.x / 0.0044) - 0.5); return (0.5 + 0.5 * cos(6.2832 * (v.y / 0.0036 - c * 1.3))) * smoothstep(0.5, 0.36, c) * smoothstep(0.0, 0.07, c); }',
      )
      .replace(
        '#include <alphamap_fragment>',
        `${hers ? REDYE : ''}{
          float side = abs(vCut.x) > 0.19 ? vCut.z : vCut.x;
          float fine = clamp(0.004 / (fwidth(side) + 1e-5), 0.0, 1.0);
          // Plaited cables with moss stitch between, and ribbing at waist and cuffs.
          float u = abs(fract(side / 0.075 + 0.5) - 0.5) * 0.075;
          float turn = sin(vCut.y * 110.0);
          float cable = smoothstep(0.017, 0.013, u) * (0.5 + 0.5 * sin(u * 330.0 * turn + vCut.y * 55.0));
          float moss = 0.5 + 0.5 * sin(side * 620.0) * sin(vCut.y * 620.0);
          float rib = 0.5 + 0.5 * sin(side * 420.0);
          float wool = vCut.y < 0.99 ? rib : mix(moss * 0.55, 0.35 + cable, smoothstep(0.019, 0.015, u) * smoothstep(0.6, 0.9, vKnit));
          diffuseColor.rgb *= mix(1.0, 0.66 + 0.46 * wool, step(0.4, vKnit) * vKnit * fine);
        }
        if (vKnit > -0.5) { ${worn.replace('smoothstep(-w, w, d));', 'smoothstep(-w, w, d));\ncOver = smoothstep(-w, w, d);')} }
        #include <alphamap_fragment>`,
      );
    if (plain) {
      // Where the hair begins at the nape it is part cloth by its numbers, and skin to look at.
      const bare = '(vStuff.x > 0.5 || vCut.y > 1.44 && vColor.r > vColor.b * 1.3)';
      // The neck and arms are lit as the face is, or the head looks borrowed.
      s.fragmentShader = s.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        if (${bare}) {
          ${FLESH}
          // The chin keeps the light off the throat.
          float under = 1.0 - 0.4 * smoothstep(1.4, 1.47, vCut.y) * smoothstep(0.09, 0.06, abs(vCut.x));
          reflectedLight.directDiffuse *= under;
          reflectedLight.indirectDiffuse *= under;
        }`,
      );
      lamplit(s, false, bare);
      return;
    }
    fabric(s, hers ? { ...WORN, body: 'keeper' } : WORN);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>\nif (vStuff.x > 0.5) {${FLESH}\n}
      // Wool and linen have no shine to speak of, only a nap that catches the light round the edge.
      reflectedLight.directSpecular *= 1.0 - 0.7 * cFuzz; reflectedLight.indirectSpecular *= 1.0 - 0.7 * cFuzz;
      reflectedLight.indirectDiffuse *= 1.0 + 0.5 * cFuzz * pow(1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), 3.0);`,
    );
    lamplit(s, false, 'vStuff.x > 0.5');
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
      const g = m.geometry.clone();
      g.setDrawRange(0, Infinity);
      if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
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

/** A ribbed neckband, so that cloth meets skin in a clean line; or a roll of wool that stands up the neck. */
export function neckband(temp: <T extends { dispose(): void }>(t: T) => T, look: FolkLook): THREE.BufferGeometry {
  const roll = look.neck === 'roll';
  const N = 96;
  const shape = roll
    ? [
        [0.052, 0.034],
        [0.056, 0.042],
        [0.063, 0.043],
        [0.0685, 0.036],
        [0.071, 0.02],
        [0.0735, 0.002],
        [0.074, -0.008],
        [0.068, -0.012],
      ]
    : [
        [0.057, 0.006],
        [0.0605, 0.0125],
        [0.0665, 0.013],
        [0.0715, 0.006],
        [0.0745, -0.006],
        [0.073, -0.014],
      ];
  const band = temp(new THREE.LatheGeometry(shape.map(([r, y]) => new THREE.Vector2(r, y)).reverse(), N));
  const p = band.attributes.position;
  const c = new Float32Array(p.count * 3);
  const base = new THREE.Color(look.collar);
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const rib = Math.cos(a * 48);
    const w = 1 + 0.011 * rib;
    // Closer about a woman's neck, and as wide as ever where it is sewn on.
    const close = look.woman ? 1 - 0.13 * smooth(-0.004, 0.026, p.getY(i)) : 1;
    p.setXYZ(i, p.getX(i) * w * close, p.getY(i), p.getZ(i) * w * 1.03 * close);
    base.toArray(c, i * 3);
    for (let k = 0; k < 3; k++) c[i * 3 + k] *= 0.82 + 0.16 * rib;
  }
  band.setAttribute('color', new THREE.BufferAttribute(c, 3));
  band.computeVertexNormals();
  const m = new THREE.Mesh(band, temp(new THREE.MeshStandardMaterial()));
  m.rotation.x = 0.2;
  const round = new THREE.Group();
  round.add(m);
  return bake(round);
}

export interface FolkMaterials {
  cloth: THREE.Material;
  /** What throws the shadow of clothes that blow about. */
  shade: THREE.Material;
  face: THREE.Material;
  eyes: THREE.Material;
  skin: THREE.Material;
  hat: THREE.Material;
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
        diffuseColor.rgb *= mix(vec3(1.0), ${BLOOD}, bare);
        cRough = mix(0.92, 0.5 + 0.14 * cNoise(p * 70.0), bare);`,
      thirst: '0.25',
    });
    s.fragmentShader = s.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>\nif (vColor.r > vColor.b * 1.3) {${FLESH}\n}`,
    );
    lamplit(s, false, 'vColor.r > vColor.b * 1.3');
  };
  return m;
}

/** Felt and serge, hard shiny peaks and badges, all in one: `aShine` says which. */
/** The two ends of a headscarf, from the knot down: aShine is as far below -2 as they are below it. The chest is behind them. */
const ENDS = /* glsl */ `
if (aShine < -2.001 && aShine > -2.5 && uAir.z > 0.02) {
  float down = -2.0 - aShine;
  vec3 w = airIn();
  w.z = max(w.z, 0.12);
  float turn = min(1.25, 1.0 * uAir.z) + 0.4 * min(uAir.z, 1.3) * airBeat(down * 5.0, position * 9.0);
  transformed += (w * sin(turn) + vec3(0.0, 1.0 - cos(turn), 0.0)) * down;
}`;

function hatter(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  m.customProgramCacheKey = () => 'folk-hat';
  m.onBeforeCompile = (s) => {
    s.uniforms.uAir = BREEZE.air;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + BLOWN + '\nattribute float aShine; varying float vShine; varying vec3 vCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = position; vShine = aShine;' + ENDS);
    s.fragmentShader = steady(s.fragmentShader).replace('#include <common>', '#include <common>\nvarying float vShine; varying vec3 vCut;');
    fabric(s, {
      height: `
        if (vShine > -0.5) return (1.0 - vShine) * (0.00022 * cNoise(p * 900.0) + 0.0003 * cNoise(p * 60.0));
        if (vShine < -2.5) {
          // The bobble is cut ends, not stitches.
          if (p.y > 0.136) return 0.0016 * cNoise(p * 330.0);
          // Knitted: each stitch a pair of slanting loops, in columns round the head.
          float round = atan(p.x, p.z + 0.034) * 19.1, up = p.y / 0.0046;
          float loop = abs(fract(round) - 0.5);
          return 0.0011 * abs(sin((up + 1.1 * loop) * 3.1416)) * smoothstep(0.5, 0.36, loop) + 0.0004 * cNoise(p * 420.0);
        }
        // Washed cotton: a fine plain weave, and the soft creases of having been folded in a drawer.
        if (vShine < -1.5) return 0.00009 * (sin(p.x * 5200.0 + p.z * 3000.0) + sin(p.y * 6000.0)) * (1.0 - smoothstep(0.0002, 0.0006, cPx)) + 0.0011 * cNoise(p * vec3(60.0, 34.0, 60.0)) + 0.0005 * cRidge(p * 75.0);
        // A tweed cap: a seam from front to back, rows of stitching round the peak, and the slack in the crown.
        return 0.0003 * cNoise(p * 700.0) + 0.0012 * cNoise(p * vec3(34.0, 50.0, 26.0)) - 0.0009 * cBell(p.x, 0.0014) * step(p.z, 0.075);`,
      deep: 0.0005,
      look: `
        float shine = max(vShine, 0.0);
        cShade = mix(cShade, 1.0, shine);
        diffuseColor.rgb *= mix(0.9 + 0.2 * cNoise(p * 700.0), 1.0, shine);
        cRough = mix(0.95, 0.2, shine);
        if (vShine < -1.5) {
          cShade = mix(0.72, 1.06, cShade) * (vShine > -2.5 ? 1.4 : 1.0);
          cRough = 0.95;
        } else if (vShine < -0.5) {
          cShade = mix(0.9, 1.0, cShade);
          float close = 1.0 - smoothstep(0.0005, 0.0016, cPx);
          float leg = abs(fract(p.x / 0.0095) - 0.5) * 2.0;
          diffuseColor.rgb *= 1.0 + 0.32 * sin((p.z / 0.0034 + leg * 1.6) * 6.2832) * 0.5 * close;
          float fleck = cNoise(p * 900.0), other = cNoise(p.zxy * 820.0 + 7.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.7 + vec3(0.05, 0.035, 0.015), 0.5 * smoothstep(0.74, 0.84, fleck) * (0.35 + 0.65 * close));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45, 0.5 * smoothstep(0.7, 0.8, other) * (0.35 + 0.65 * close));
          cRough = 1.0;
        }`,
      thirst: 'vShine > 0.1 ? 0.0 : 0.8',
    });
    indoors(s);
    moonlit(s);
  };
  return m;
}

export function folkMaterials(plain = false): FolkMaterials {
  const skin = plain ? (m: THREE.MeshStandardMaterial) => plainFlesh(m, 'vColor.r > vColor.b * 1.3') : living;
  return {
    cloth: folkMaterial(undefined, undefined, plain),
    shade: shade(),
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
    hat: hatter(new THREE.MeshStandardMaterial({ vertexColors: true })),
  };
}

export function makeFolk(
  look: FolkLook,
  pattern: FolkPattern,
  mats: FolkMaterials,
  quality: Quality,
  keep: <T extends { dispose(): void }>(t: T) => T,
): Folk {
  const bones = bonesFor(look);
  const cloth = keep(pattern.cutFor(look));
  const tied = cloth.userData.tied === true;
  const rig = new Rig(tied ? [...bones, ...drapeOf(bones), KNOT] : look.hem ? [...bones, ...drapeOf(bones)] : bones);
  ease(rig);
  const root = new THREE.Group();
  root.scale.setScalar(look.scale);
  root.add(rig.bones[0]);
  // A child's head is large for the body; a grown one's is not.
  if (look.scale > 0.85) rig.get('head').scale.setScalar(HEAD);
  share(cloth, rig);
  const body = new THREE.SkinnedMesh(
    cloth,
    look.vest === undefined && !look.over && !look.strap
      ? mats.cloth
      : keep(
          folkMaterial(look.vest, look.over, quality === 'low', false, {
            value: look.strap ? 1 : 0,
          }),
        ),
  );
  if (look.hem) body.customDepthMaterial = mats.shade;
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
  const woman = !!look.woman;
  const visage = makeVisage(
    keep,
    quality,
    {
      ...look.face,
      bones: look.face.bones ?? {
        ...(look.scale > 0.85 ? PLAIN : CHILD),
        calm: 0.7,
        man: !woman && look.scale > 0.85,
      },
      roots: scalpOf(look),
      back: look.hair.back,
    },
    (look.scale * 977 + look.girth * 131) % 7,
  );
  // What is worn on the head, and the ears where they show, are baked into one piece.
  const face = new THREE.Group();
  if ((look.hair.long < CROPPED && look.hair.style !== 'swept') || (!look.hair.capped && /bun|tail/.test(look.hair.style ?? ''))) {
    const m = temp(new THREE.MeshStandardMaterial());
    for (const e of [1, -1] as const) {
      const ear = new THREE.Mesh(temp(earShape(e, look.face.skin, quality !== 'low')), m);
      // Smaller on a woman, and closer to the head.
      const small = look.woman ? 0.86 : 1;
      ear.scale.setScalar(small);
      ear.position.set((0.1025 * (1 - small) - 0.0225 - (look.woman ? 0.002 : 0)) * e, -0.008 * (1 - small), 0.004 - 0.03 * (1 - small));
      face.add(ear);
    }
  }
  const head = new THREE.Group();
  head.add(visage.face);
  if (look.head && look.headCloth) {
    const g = new THREE.Group();
    g.add(look.head(temp, visage.skull));
    const all = marked(bake(g), look.headCloth === 'cotton' ? -2 : -3);
    const { knot } = g.children[0].userData as { knot?: { y: number; z: number } };
    if (knot) {
      const { position: at, aShine } = all.attributes;
      for (let i = 0; i < at.count; i++)
        if (at.getZ(i) > knot.z - 0.004 && at.getY(i) < knot.y - 0.006) aShine.setX(i, -2 - (knot.y - at.getY(i)));
    }
    const over = new THREE.Mesh(keep(all), mats.hat);
    over.name = look.headCloth;
    head.add(over);
  } else if (look.head) face.add(look.head(temp, visage.skull));
  const worn = face.children.length ? new THREE.Mesh(keep(bake(face)), mats.face) : null;
  if (worn) head.add(worn);
  // By itself, so that it can come off.
  let cap: THREE.Mesh | undefined;
  if (look.cap !== undefined) {
    const g = new THREE.Group();
    g.add(flatCap(temp, look.cap, visage.skull));
    cap = new THREE.Mesh(keep(tweed(bake(g))), mats.hat);
    cap.name = 'cap';
    head.add(cap);
  }
  if (look.hat) {
    const hat = new THREE.Group();
    hat.add(look.hat(temp, visage.skull));
    const g = keep(bake(hat));
    const shine: number[] = [];
    hat.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const n = 1 - (o.material as THREE.MeshStandardMaterial).roughness;
      for (let i = 0; i < o.geometry.attributes.position.count; i++) shine.push(n);
    });
    g.setAttribute('aShine', new THREE.Float32BufferAttribute(shine, 1));
    const felt = new THREE.Mesh(g, mats.hat);
    felt.name = 'hat';
    head.add(felt);
  }
  hang('head', head, 0, 1.575, 0.034);
  const skinM = temp(new THREE.MeshStandardMaterial({ color: look.gloves ?? look.face.skin }));
  if (look.neck !== 'none') hang('chest', new THREE.Mesh(keep(neckband(temp, look)), mats.skin), 0, 1.446, -0.003);
  for (const e of [1, -1] as const) {
    const hand = new THREE.Mesh(
      keep(
        handShape(e, {
          skin: skinM.color,
          glove: look.gloves !== undefined,
          stain: look.stain,
        }),
      ),
      mats.skin,
    );
    const bone = e > 0 ? 'handL' : 'handR';
    hang(bone, hand, woman ? -SLOPE.in * e : 0, woman ? -SLOPE.down : 0);
    rig.get(bone).userData.fingers = hand;
  }
  for (const s of scrap) s.dispose();

  const hair = growHair(quality, { ...look.hair, style: look.hair.style ?? (look.bun ? 'bun' : undefined) }, visage.skull);
  keep(hair.mesh.geometry);
  keep(hair.mesh.material as THREE.Material);
  keep(hair.mesh.customDepthMaterial!);
  hang('head', hair.mesh);
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    o.castShadow = true;
    o.receiveShadow = quality !== 'low';
  });
  const at = rig.get('chest');
  thinned(body, { at });
  thinned(hair.mesh, { at, locks: hair.mesh.geometry.userData.strips });
  if (worn) thinned(worn, { at });
  if (cap) thinned(cap, { at });
  for (const bone of ['handL', 'handR']) thinned(rig.get(bone).userData.fingers, { at });
  return {
    root,
    rig,
    hair,
    gaze: visage.gaze,
    mouth: visage.mouth,
    brows: visage.brows,
    feel: visage.feel,
    cap,
  };
}

/** What is seen between the locks: more hair in the shade, and where it is cut short some of the skin as well. */
function scalpOf({ hair, face }: { hair: HairLook; face: FaceLook }): THREE.Color {
  const c = new THREE.Color(hair.dark).lerp(new THREE.Color(hair.mid), 0.7).multiplyScalar(1.3);
  return hair.long < CROPPED && hair.style !== 'mop' ? c.lerp(new THREE.Color(face.skin), 0.1) : c;
}

/** Marks a baked shape as tweed, for the hat material. */
export const tweed = (g: THREE.BufferGeometry): THREE.BufferGeometry => marked(g, -1);
/** The same for whichever cloth it is: -1 tweed, -2 cotton, -3 knitted wool. */
function marked(g: THREE.BufferGeometry, cloth: number): THREE.BufferGeometry {
  return g.setAttribute('aShine', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(cloth), 1));
}

/** A tweed cap: a flat crown pulled forward over a stiff peak. In the face's own space. */
export function flatCap(keep: <T extends { dispose(): void }>(t: T) => T, colour: number, skull?: Skull): THREE.Group {
  const g = new THREE.Group();
  const crown = keep(new THREE.SphereGeometry(1, 40, 20));
  const p = crown.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    let y = p.getY(i);
    const z = p.getZ(i);
    // Full above, and drawn in below to a band that grips the head.
    const under = Math.max(0, -y);
    y = y > 0 ? y * (0.78 - 0.24 * z) : y * 0.42;
    const grip = 1 - 0.14 * smooth(0, 0.8, under);
    // The cloth is slack, and no two sides of it hang alike.
    const slack = 1 + 0.018 * Math.sin(Math.atan2(x, z) * 3 + 0.7) + 0.012 * Math.sin(Math.atan2(x, z) * 7);
    p.setXYZ(i, x * 0.0935 * grip * slack, y * 0.076, z * 0.121 * grip * slack);
  }
  crown.rotateX(0.13).translate(0, 0.066, -0.03);
  if (skull) new Scalp(skull).clear(crown, (y) => 0.005 + 0.006 * smooth(0.04, 0.07, y));
  crown.computeVertexNormals();
  const m = keep(
    new THREE.MeshStandardMaterial({
      // Undyed wool goes into it with the rest.
      color: new THREE.Color(colour).lerp(new THREE.Color(0x5a5348), 0.35),
    }),
  );
  const peak = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 28, 10)), m);
  peak.scale.set(0.069, 0.0065, 0.056);
  peak.position.set(0, 0.0445, 0.084);
  peak.rotation.x = 0.34;
  const top = new THREE.Mesh(crown, m);
  g.add(top, peak);
  return g;
}

/** The same cap off, and upside down: the crown squashed under it, a leather band inside the edge, and a dark lining. It lies on y = 0. */
export function droppedCap(keep: <T extends { dispose(): void }>(t: T) => T, colour: number): THREE.BufferGeometry {
  const cloth = new THREE.Color(colour).lerp(new THREE.Color(0x5a5348), 0.35);
  const ROUND = 48;
  /** Rows from one middle out over the edge: how far out, 0..1, how high, and what colour. */
  const bowl = (rows: readonly (readonly [number, number, THREE.Color])[]) => {
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    for (const [j, [r, y, c]] of rows.entries())
      for (let i = 0; i <= ROUND; i++) {
        const a = (i / ROUND) * Math.PI * 2;
        // Slack cloth, fallen in on one side.
        const slack = 1 + 0.03 * Math.sin(a * 3 + 0.7) + 0.018 * Math.sin(a * 7);
        const dent = 1 - 0.13 * Math.exp(-(((a - 3.9) / 0.6) ** 2));
        const x = Math.sin(a) * 0.0965 * r * slack * dent;
        const z = Math.cos(a) * 0.123 * r * slack * dent;
        pos.push(x, y * (1 + 0.16 * Math.sin(a * 2 + 1) * r), z);
        c.toArray(col, col.length);
        if (!j || !i) continue;
        const k = j * (ROUND + 1) + i;
        const o = k - ROUND - 1;
        idx.push(o - 1, o, k - 1, o, k, k - 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return keep(g);
  };
  const band = new THREE.Color(0x5e3a22);
  const lining = new THREE.Color(0x6b5238);
  const deep = lining.clone().multiplyScalar(0.55);
  const edge = cloth.clone().multiplyScalar(0.75);
  const outer = new THREE.Group();
  const m = keep(new THREE.MeshStandardMaterial({ color: cloth }));
  outer.add(
    new THREE.Mesh(
      bowl([
        [0.001, 0, cloth],
        [0.45, 0.001, cloth],
        [0.75, 0.006, cloth],
        [0.94, 0.018, cloth],
        [1, 0.032, cloth],
        [0.97, 0.045, cloth],
        [0.9, 0.055, cloth],
        [0.86, 0.0585, edge],
        [0.845, 0.0575, edge],
      ]),
      m,
    ),
  );
  const peak = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 28, 10)), m);
  peak.scale.set(0.078, 0.0055, 0.05);
  peak.position.set(0, 0.0655, 0.13);
  peak.rotation.x = -0.32;
  outer.add(peak);
  const inner = new THREE.Group();
  inner.add(
    new THREE.Mesh(
      bowl([
        [0.848, 0.0575, band],
        [0.84, 0.054, band],
        [0.85, 0.036, band],
        [0.853, 0.0345, lining],
        [0.86, 0.026, lining],
        [0.72, 0.014, deep],
        [0.4, 0.009, deep],
        [0.001, 0.008, lining],
      ]),
      m,
    ),
  );
  const parts = [marked(bake(outer), -1), marked(bake(inner), 0.18)];
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}

/** One pattern and one set of materials between everybody, made when the first of them is. */
export class FolkShop {
  private cutFrom: FolkPattern | null = null;
  private made: FolkMaterials | null = null;
  constructor(readonly quality: Quality) {}
  get mats(): FolkMaterials {
    return (this.made ??= folkMaterials(this.quality === 'low'));
  }
  get pattern(): FolkPattern {
    return (this.cutFrom ??= new FolkPattern(this.quality));
  }
  make(look: FolkLook, keep: <T extends { dispose(): void }>(t: T) => T): Folk {
    return makeFolk(look, this.pattern, this.mats, this.quality, keep);
  }
  dispose() {
    this.cutFrom?.dispose();
    for (const m of Object.values(this.made ?? {})) m.dispose();
  }
}
