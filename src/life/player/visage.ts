/** Skin and eyes put together into a face that can look, speak and feel. */
import * as THREE from 'three';
import { complexion, eyeballs, type Complexion } from './complexion';
import { Gaze, type Morphs } from './eyes';
import { MOVES, Skull, headShape, type Bones } from './head';
import { thinned } from '../thin';

type Quality = 'low' | 'medium' | 'high';
type Keep = <T extends { dispose(): void }>(t: T) => T;

export interface FaceLook extends Omit<Complexion, 'roots' | 'bones'> {
  /** Left out, it is an ordinary grown face, or a child's on a child. */
  bones?: Bones;
  /** Thickness of the eyebrows, 1 for an ordinary woman's. */
  bushy?: number;
}

export interface Visage {
  /** In the face's own space, its middle at 1.575 up and 0.034 ahead in the body's. */
  face: THREE.Group;
  skull: Skull;
  gaze: Gaze;
  /** Smile, open, round, and laughing out loud. */
  mouth: Morphs;
  /** Lifted, knitted. */
  brows: Morphs;
  /** For mood.ts: grieve, fall, press, draw, sneer, and how near to tears. */
  feel: Morphs;
}

/** A few of the skin's moves by themselves, under numbers of their own. */
function some(all: number[], names: readonly (typeof MOVES)[number][], changed?: () => void): Morphs {
  const own: number[] = [];
  names.forEach((name, i) => {
    const k = MOVES.indexOf(name);
    Object.defineProperty(own, i, {
      get: () => all[k],
      set: (v: number) => {
        all[k] = v;
        changed?.();
      },
    });
  });
  return { morphTargetInfluences: own };
}

export function makeVisage(
  keep: Keep,
  quality: Quality,
  look: Omit<FaceLook, 'bones'> & { roots: THREE.ColorRepresentation; bones: Bones },
  own: number,
  full = false,
): Visage {
  const low = quality === 'low';
  const skull = new Skull(look.bones);
  const feel = { value: new THREE.Vector4() };
  const skin = new THREE.Mesh(keep(headShape(skull, quality, look.bushy)), keep(complexion(look, skull, own, feel, low)));
  const balls = eyeballs(look.iris, look.bones.age, !low, feel, look.brim);
  const eyes = new THREE.Mesh(keep(balls.geometry), keep(balls.material));
  const face = new THREE.Group();
  face.add(skin, eyes);
  skin.castShadow = true;
  skin.receiveShadow = eyes.receiveShadow = !low;
  thinned(skin, { full, stray: [0.003, 0.009, 0.03] });
  const all = skin.morphTargetInfluences!;
  const [smile, lift, knit, grieve, laugh] = (['smile', 'lift', 'knit', 'grieve', 'laugh'] as const).map((n) => MOVES.indexOf(n));
  const felt = () => {
    feel.value.x = Math.min(1, all[lift] + 0.7 * all[grieve]);
    feel.value.y = Math.min(1, all[knit] + 0.4 * all[grieve]);
    feel.value.z = Math.min(1.4, all[smile] + 1.4 * all[laugh]);
  };
  const deep = some(all, ['grieve', 'fall', 'press', 'draw', 'sneer'], felt);
  // The last is for the colour alone.
  Object.defineProperty(deep.morphTargetInfluences!, 5, { get: () => feel.value.w, set: (v: number) => (feel.value.w = v) });
  return {
    face,
    skull,
    gaze: new Gaze(balls.look, some(all, ['blink', 'squint']), balls.lids),
    mouth: some(all, ['smile', 'open', 'round', 'laugh'], felt),
    brows: some(all, ['lift', 'knit'], felt),
    feel: deep,
  };
}

export const PLAIN: Bones = { age: 0.4 };
export const CHILD: Bones = {
  age: 0,
  long: 0.87,
  jaw: 0.95,
  full: 0.5,
  nose: { long: 0.72, wide: 0.9, up: 1 },
  eyes: 1.12,
  ridge: 0,
  lips: 0.9,
  chin: 0.85,
};
