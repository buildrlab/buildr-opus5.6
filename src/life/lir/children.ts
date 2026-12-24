/** Who the swans were: Fionnuala and her three brothers, in long pale tunics, seen by their own light. */
import * as THREE from 'three';
import type { FolkLook, FolkShop } from '../player/folk';
import type { HairLook } from '../player/hair';
import { Body } from '../people/body';
import { hem } from '../people/looks';
import { LIGHT, NOISE } from './swan';

const LINEN = 0xe9e2d0;
const child = (
  scale: number,
  hair: HairLook,
  brow: number,
  iris: number,
  trim: number,
  woman = false,
  cloak?: [colour: number, to: number],
): FolkLook => ({
  scale,
  girth: 0.96,
  woman,
  face: { skin: 0xf2cdb2, brow, iris },
  hair,
  body: LINEN,
  sleeve: LINEN,
  collar: trim,
  trousers: LINEN,
  socks: 0xf2cdb2,
  boots: 0xe8c2a6,
  knit: false,
  hem: hem([
    { colour: LINEN, from: 1.04, to: 0.13, wide: [0.16, 0.262], round: Math.PI, trim },
    { colour: trim, from: 1.035, to: 1.0, wide: [0.171, 0.174], round: Math.PI },
    // A cloak from the shoulders, open in front.
    ...(cloak
      ? [{ colour: cloak[0], from: 1.405, to: cloak[1], wide: [0.2, 0.33] as [number, number], round: -(Math.PI - 0.95), trim }]
      : []),
  ]),
});
const locks = (dark: number, mid: number, light: number, long: number): HairLook => ({ dark, mid, light, long, fringe: true, beard: 0 });

/** In the order they stand: Aodh, Fionnuala, Fiachra, Conn. */
export const LOOKS: FolkLook[] = [
  child(0.77, locks(0x5a2a12, 0xa85a26, 0xe09a56, 0.35), 0x7a4420, 0x4c7f96, 0x7d96b4, false, [0xb9a888, 0.62]),
  child(0.9, locks(0x8a6a34, 0xd2ad66, 0xf6e3ae, 1.0), 0xa98548, 0x5a8aa8, 0xc7a85a, true, [0xa9bccb, 0.2]),
  child(0.69, locks(0x6a4a22, 0xb98c4c, 0xecd08e, 0.4), 0x8f6c38, 0x6d8f6a, 0x8fae8a),
  child(0.67, locks(0x2c1a10, 0x5a3a22, 0x94683c, 0.3), 0x3e2817, 0x54728c, 0xb48a86, false, [0xb9a0a0, 0.95]),
];

interface Light {
  /** 0 not there .. 1 standing there. */
  uHere: { value: number };
  uGlow: { value: number };
  uFoot: { value: number };
}

/** The same material, but it can come out of the light and go back into it. */
function lit(m: THREE.Material, u: Light): THREE.Material {
  const out = m.clone();
  const key = m.customProgramCacheKey();
  out.customProgramCacheKey = () => 'lir' + key;
  out.onBeforeCompile = (s, r) => {
    m.onBeforeCompile(s, r);
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLir;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLir = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLir; uniform float uHere, uGlow, uFoot;\n${NOISE}`)
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        float lirK = (vLir.y - uFoot) / 1.6 * 0.72 + 0.28 * lirN(vLir * 21.0);
        float lirLeft = uHere * 1.02 - lirK;
        if (lirLeft < 0.0) discard;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        {
          float edgeOn = 1.0 - abs(dot(normal, normalize(vViewPosition)));
          vec3 lamp = ${LIGHT};
          gl_FragColor.rgb = gl_FragColor.rgb * 0.6 + diffuseColor.rgb * lamp * uGlow * (0.42 + 0.9 * edgeOn * edgeOn);
          gl_FragColor.rgb += lamp * smoothstep(0.1, 0.0, lirLeft) * (1.0 - uHere * uHere) * 3.0;
        }`,
      );
  };
  return out;
}

export class Child {
  readonly body: Body;
  readonly light: Light = { uHere: { value: 0 }, uGlow: { value: 0 }, uFoot: { value: 0 } };
  private trash: { dispose(): void }[] = [];

  constructor(
    shop: FolkShop,
    readonly n: number,
    floor: (x: number, z: number, y: number) => number,
  ) {
    const look = LOOKS[n];
    const keep = <T extends { dispose(): void }>(t: T) => (this.trash.push(t), t);
    const folk = shop.make(look, keep);
    const made = new Map<THREE.Material, THREE.Material>();
    folk.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const old = m.material as THREE.Material;
      if (!made.has(old)) made.set(old, keep(lit(old, this.light)));
      m.material = made.get(old)!;
      m.castShadow = false;
    });
    this.body = new Body(folk, look.scale, floor, 0.17 + n * 0.23);
    this.body.glad = 0.55;
    folk.root.visible = false;
  }

  /** Arms at their sides, but the eldest has a hand for the shoulder on each side of her. */
  stand(apart: [number, number] | null): void {
    const { want } = this.body;
    want.stand();
    if (!apart) return;
    const k = 1 / this.body.scale;
    for (const S of [1, -1] as const) {
      const h = want.hand(S);
      const reach = Math.min(0.56, apart[S > 0 ? 0 : 1] * k - 0.1);
      h.at.set(S * reach, (S > 0 ? 1.0 : 1.1) * k, -0.02);
      h.fingers.set(0.8 * S, -0.35, 0.35);
      h.palm.set(-0.1 * S, -1, 0);
      h.pole.set(0.3 * S, -0.7, -0.7);
    }
  }

  dispose() {
    for (const t of this.trash) t.dispose();
  }
}
