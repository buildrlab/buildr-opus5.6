/** The room the loom is in: one window, one fire, and a great deal of wool. It takes the place that the inside of the pub has, since she is never in both. */
import * as THREE from 'three';
import type { Ctx, World } from '../core/types';
import { ATM } from '../world/glsl';
import { room, shared } from '../world/atmosphere';
import { Builder, makeBuiltMaterial, Surf } from '../world/build';
import { SNUG_FLOOR } from '../world/island';
import { YARNS } from './yarns';

const X = 2.9;
const Z = 2.2;
const EAVE = 2.3;
const RIDGE = 3.5;
/** Where the loom stands: its own +Z is the room's -Z, so the window is before her as she works. */
export const LOOM_Z = 0.5;
export const AT = new THREE.Vector3(SNUG_FLOOR.x, SNUG_FLOOR.y, SNUG_FLOOR.z);
/** Half the window, and its foot and head. */
const WIN = { half: 0.72, y0: 0.92, y1: 1.98 };
const FIRE = new THREE.Vector3(-X + 0.32, 0.36, 0.55);

export class Shed {
  readonly object = new THREE.Group();
  readonly built: THREE.Material;
  /** The line the finished cloth is hung on: the middle of its top edge, and the way it faces. */
  readonly line = { position: new THREE.Vector3(X - 0.3, 1.94, 0.25), yaw: -Math.PI / 2 };
  private hid: [THREE.Object3D, boolean][] = [];
  private kept: { centre: THREE.Vector3; half: THREE.Vector3; fire: THREE.Vector3; window: THREE.Vector3; lamps: THREE.Vector3[] } | null =
    null;
  private trash: { dispose(): void }[] = [];
  private flick = { value: 1 };
  private glow = { value: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0] };

  constructor(
    private ctx: Ctx,
    private world: World,
  ) {
    const r = ctx.rng('loom/shed');
    const mat = makeBuiltMaterial(this.glow, { value: [1, 1, 1, 1, 1] });
    this.built = mat;
    this.trash.push(mat);
    this.object.name = 'loom shed';
    this.object.position.copy(AT);
    this.object.visible = false;

    const S = new Builder(r).at(0, 0, 0);
    // Flags underfoot, swept but not lately.
    S.set(Surf.Wood, 0x14100c).quad([-X, -0.05, Z], [X, -0.05, Z], [X, -0.05, -Z], [-X, -0.05, -Z]);
    for (let z = -Z; z < Z - 0.05;) {
      const d = Math.min(0.6 + r() * 0.25, Z - z);
      for (let x = -X; x < X - 0.05;) {
        let w = 0.6 + r() * 0.5;
        if (X - x - w < 0.4) w = X - x;
        S.set(Surf.Stone, [0x77716a, 0x827a70, 0x6d6964, 0x8a8174][Math.floor(r() * 4)]);
        S.box(x + w / 2, -0.12, z + d / 2, w * 0.985, 0.12 + r() * 0.006, d * 0.98, { jit: 0.012, round: true, shade: 0.82 + r() * 0.3 });
        x += w;
      }
      z += d;
    }
    const LIME = 0xe6dcc6;
    const { half: H, y0, y1 } = WIN;
    const out = -Z - 0.5;
    S.set(Surf.Lime, LIME);
    S.quad([-X, 0, -Z], [-H, 0, -Z], [-H, EAVE, -Z], [-X, EAVE, -Z]);
    S.quad([H, 0, -Z], [X, 0, -Z], [X, EAVE, -Z], [H, EAVE, -Z]);
    S.quad([-H, 0, -Z], [H, 0, -Z], [H, y0, -Z], [-H, y0, -Z]);
    S.quad([-H, y1, -Z], [H, y1, -Z], [H, EAVE, -Z], [-H, EAVE, -Z]);
    S.quad([-H, y0, -Z], [-H, y1, -Z], [-H + 0.1, y1, out], [-H + 0.1, y0, out], 1.04);
    S.quad([H, y1, -Z], [H, y0, -Z], [H - 0.1, y0, out], [H - 0.1, y1, out], 1.04);
    S.quad([-H, y1, -Z], [H, y1, -Z], [H - 0.1, y1, out], [-H + 0.1, y1, out], 0.92);
    S.quad([X, 0, Z], [-X, 0, Z], [-X, EAVE, Z], [X, EAVE, Z]);
    for (const s of [-1, 1]) {
      S.quad([s * X, 0, s * Z], [s * X, 0, -s * Z], [s * X, EAVE, -s * Z], [s * X, EAVE, s * Z]);
      S.tri([s * X, EAVE, s * Z], [s * X, EAVE, -s * Z], [s * X, RIDGE, 0]);
    }
    // Sill, and a sash of six panes.
    S.set(Surf.Wood, 0x8d7450).box(0, y0 - 0.05, -Z - 0.2, H * 2 + 0.1, 0.06, 0.66, { jit: 0.008 });
    S.set(Surf.Paint, 0xa3271f);
    for (const x of [-H + 0.12, -0.21, 0.21, H - 0.12]) S.box(x, y0, out + 0.03, 0.045, y1 - y0, 0.045);
    for (const y of [y0 + 0.01, (y0 + y1) / 2, y1 - 0.06]) S.box(0, y, out + 0.03, H * 2 - 0.2, 0.045, 0.045);
    // Boards overhead, on rafters.
    for (const s of [-1, 1])
      for (let k = 0; k < 8; k++) {
        const P = (t: number, x: number) => [x, EAVE + (RIDGE - EAVE) * t + 0.04, s * Z * (1 - t)];
        S.set(Surf.Wood, [0x6a5033, 0x745839, 0x60482e][k % 3]);
        S.quad(P(k / 8, -X), P(k / 8, X), P((k + 1) / 8, X), P((k + 1) / 8, -X), 0.8 + r() * 0.35);
      }
    S.set(Surf.Wood, 0x4e3826);
    for (let k = 0; k <= 5; k++) {
      const x = -X + 0.2 + (k / 5) * (2 * X - 0.4);
      for (const s of [-1, 1]) S.bar([x, EAVE - 0.03, s * Z], [x, RIDGE - 0.03, 0], 0.05, 5);
      if (k % 2) S.bar([x, 2.85, -1.2], [x, 2.85, 1.2], 0.042, 5);
    }
    this.hearth(S, r);
    this.wool(S, r);
    // The line for finished cloth, on two pegs.
    const { line } = this;
    S.set(Surf.Wood, 0x7a5a38);
    S.bar(
      [line.position.x, line.position.y + 0.012, line.position.z - 0.62],
      [line.position.x, line.position.y + 0.012, line.position.z + 0.62],
      0.014,
      7,
    );
    for (const s of [-1, 1])
      S.bar(
        [line.position.x, line.position.y, line.position.z + s * 0.56],
        [X, line.position.y + 0.03, line.position.z + s * 0.56],
        0.016,
        6,
      );
    const shell = S.mesh(mat, false);
    this.trash.push(shell.geometry);
    this.object.add(shell);
    this.day();
    this.flames();
    world.object?.add(this.object);
  }

  private hearth(S: Builder, r: () => number): void {
    const { z } = FIRE;
    const front = -X + 0.62;
    const tone = () => S.set(Surf.Stone, [0x8b8177, 0x776f68, 0x978c7e][Math.floor(r() * 3)]);
    for (const s of [-1, 1])
      for (let k = 0; k < 4; k++) {
        tone();
        S.box((-X + front) / 2, k * 0.27, z + s * 0.62, 0.64, 0.272, 0.3, { jit: 0.03, round: true, shade: 0.85 + r() * 0.25 });
      }
    S.set(Surf.Wood, 0x50392a).box((-X + front) / 2 + 0.03, 1.08, z, 0.74, 0.12, 1.66, { jit: 0.012 });
    S.set(Surf.Lime, 0xdccfb4);
    S.quad([front, 1.2, z + 0.74], [front, 1.2, z - 0.74], [-X + 0.2, 2.9, z - 0.36], [-X + 0.2, 2.9, z + 0.36]);
    for (const s of [-1, 1])
      S.quad([-X, 1.2, z + s * 0.74], [front, 1.2, z + s * 0.74], [-X + 0.2, 2.9, z + s * 0.36], [-X, 2.9, z + s * 0.36]);
    S.set(Surf.Paint, 0x17110d).quad(
      [-X + 0.02, 0, z + 0.48],
      [-X + 0.02, 0, z - 0.48],
      [-X + 0.02, 1.08, z - 0.48],
      [-X + 0.02, 1.08, z + 0.48],
    );
    // Turf, stood on end against itself.
    for (let k = 0; k < 7; k++) {
      S.set(Surf.Wood, k % 2 ? 0x2a1c12 : 0x38261a);
      S.box(-X + 0.26 + r() * 0.12, 0.02, z - 0.27 + k * 0.09, 0.09, 0.2 + r() * 0.1, 0.07, { turn: r(), tilt: (r() - 0.5) * 0.5 });
    }
    // More of it in a creel by the wall, and a kettle keeping warm.
    S.set(Surf.Wood, 0x6d5536);
    S.lathe(
      -X + 0.42,
      z + 1.12,
      [
        [0.17, 0],
        [0.24, 0.34],
        [0.23, 0.36],
        [0.16, 0.05],
      ],
      14,
    );
    for (let k = 0; k < 6; k++) {
      S.set(Surf.Wood, k % 2 ? 0x2f2015 : 0x3b291c);
      S.box(-X + 0.42 + (r() - 0.5) * 0.24, 0.3, z + 1.12 + (r() - 0.5) * 0.24, 0.08, 0.12, 0.22, {
        turn: r() * 3,
        tilt: (r() - 0.5) * 0.6,
      });
    }
    S.set(Surf.Metal, 0x24211f);
    S.lathe(
      front - 0.12,
      z + 0.32,
      [
        [0.0, 0.02],
        [0.1, 0.02],
        [0.115, 0.08],
        [0.08, 0.16],
        [0.02, 0.19],
        [0, 0.2],
      ],
      14,
    );
  }

  /** Shelves of it, on cones, with a basket for what fell. */
  private wool(S: Builder, r: () => number): void {
    const cone = (x: number, y: number, z: number, hex: number, k = 1) => {
      S.set(Surf.Lime, hex);
      S.lathe(
        x,
        z,
        [
          [0.0, y],
          [0.078 * k, y],
          [0.082 * k, y + 0.03],
          [0.05 * k, y + 0.19 * k],
          [0.018, y + 0.2 * k],
          [0, y + 0.2 * k],
        ],
        14,
        {
          shade: (h, a) => 0.86 + 0.16 * Math.sin(h * 520 + a * 2),
        },
      );
    };
    for (const [n, y] of [0.72, 1.14, 1.56].entries()) {
      S.set(Surf.Wood, 0x7d6242).box(X - 0.17, y - 0.035, -1.32, 0.32, 0.035, 1.5, { jit: 0.006 });
      for (let i = 0; i < 7; i++) {
        if (r() < 0.1) continue;
        cone(
          X - 0.17 + (r() - 0.5) * 0.05,
          y,
          -1.95 + i * 0.205 + (r() - 0.5) * 0.02,
          YARNS[(i * 3 + n * 5) % YARNS.length].hex,
          0.92 + r() * 0.16,
        );
      }
    }
    for (const z of [-2.02, -0.62]) S.set(Surf.Wood, 0x6d5236).box(X - 0.05, 0.4, z, 0.06, 1.4, 0.05);
    // Two on the sill, where she can see the colour of them.
    cone(-0.5, WIN.y0 + 0.012, -Z - 0.12, YARNS[4].hex);
    cone(0.52, WIN.y0 + 0.012, -Z - 0.1, YARNS[3].hex, 0.9);
    S.set(Surf.Wood, 0x8a6d45).lathe(
      1.75,
      -1.55,
      [
        [0.2, 0],
        [0.27, 0.26],
        [0.255, 0.28],
        [0.19, 0.04],
      ],
      16,
    );
    for (let k = 0; k < 11; k++) {
      const a = r() * 6.28;
      const d = Math.sqrt(r()) * 0.17;
      S.set(Surf.Lime, YARNS[Math.floor(r() * YARNS.length)].hex);
      S.rock(1.75 + Math.cos(a) * d, 0.2 + r() * 0.1, -1.55 + Math.sin(a) * d, 0.12, 0.11, 0.12);
    }
    // A bolt or two of what was woven before, waiting for the boat.
    for (const [k, hex] of [0x5d5a4c, 0x7b4a35, 0x3d5a5e].entries())
      S.set(Surf.Lime, hex).bar(
        [-1.9, 0.12 + k * 0.17 - (k === 2 ? 0.0 : 0), -1.75 + (k % 2) * 0.06],
        [-0.98, 0.12 + k * 0.17, -1.75 + (k % 2) * 0.06],
        0.085,
        14,
      );
  }

  /** What is outside the window: sky, a line of hill, and the sea under it. */
  private day(): void {
    const g = new THREE.PlaneGeometry(WIN.half * 2 - 0.16, WIN.y1 - WIN.y0);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared },
      vertexShader:
        'varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `${ATM}\nuniform sampler2D tNoise; varying vec3 vP;
        void main() {
          vec3 d = normalize(vP - cameraPosition); d.z = min(d.z, -0.05); d = normalize(d);
          // Seen from above the loom one looks down through it, so the ground goes a long way up the glass.
          float up = d.y + 0.20, side = d.x / -d.z;
          vec3 c = skAir(normalize(vec3(d.x, max(up, 0.02), d.z)));
          float n = texture2D(tNoise, vec2(side, up) * 0.32 + aCloudOff).r;
          c = mix(c, mix(aCloudShade, aCloudLit, 0.65), smoothstep(0.52, 0.78, n) * smoothstep(0.02, 0.16, up) * 0.85);
          float light = 0.10 + 1.0 * (1.0 - aNight) * (1.0 - 0.5 * aStorm);
          float hill = 0.05 + 0.10 * texture2D(tNoise, vec2(side * 0.10 + 0.37, 0.6)).r;
          vec3 far = mix(vec3(0.13, 0.17, 0.16), c, 0.45) * light, sea = mix(aHorizon, aMid, 0.6) * 0.6;
          c = mix(c, far, smoothstep(0.005, -0.005, up - hill));
          c = mix(c, sea, smoothstep(0.004, -0.004, up - 0.035));
          float lea = -0.04 + 0.05 * texture2D(tNoise, vec2(side * 0.16, 0.2)).r, g = texture2D(tNoise, vec2(side, up) * 1.7).a;
          c = mix(c, mix(vec3(0.10, 0.19, 0.045), vec3(0.20, 0.27, 0.08), g) * light, smoothstep(0.006, -0.006, up - lea));
          gl_FragColor = vec4(c * 0.95, 1.0);
        }`,
    });
    const pane = new THREE.Mesh(g, m);
    pane.position.set(0, (WIN.y0 + WIN.y1) / 2, -Z - 0.5);
    this.object.add(pane);
    this.trash.push(g, m);
  }

  private flames(): void {
    const pos: number[] = [];
    const at: number[] = [];
    const ix: number[] = [];
    [
      [0, 0, 0.42],
      [0.04, 0.12, 0.32],
      [-0.05, -0.14, 0.3],
      [0.07, 0.02, 0.24],
    ].forEach(([x, z, tall], k) => {
      for (const [a, q] of [
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, 1],
      ]) {
        pos.push(a, q, 0);
        at.push(FIRE.x + x, 0.12, FIRE.z + z, tall);
      }
      const o = k * 4;
      ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aFoot', new THREE.Float32BufferAttribute(at, 4));
    g.setIndex(ix);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, uFlick: this.flick },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aFoot; varying vec2 vQ; varying float vS;
        void main() {
          vec3 f = (modelMatrix * vec4(aFoot.xyz, 1.0)).xyz, r = normalize(vec3(cameraPosition.z - f.z, 0.0, f.x - cameraPosition.x));
          vQ = position.xy; vS = aFoot.x * 3.7 + aFoot.z * 5.1;
          gl_Position = projectionMatrix * viewMatrix * vec4(f + r * position.x * aFoot.w * 0.42 + vec3(0.0, position.y * aFoot.w, 0.0), 1.0);
        }`,
      fragmentShader: /* glsl */ `${ATM}\nuniform sampler2D tNoise; uniform float uFlick; varying vec2 vQ; varying float vS;
        void main() {
          vec2 q = vec2(vQ.x * 0.13 + vS, vQ.y * 0.15 - aTime * 0.30);
          float n = texture2D(tNoise, q).r * 0.6 + texture2D(tNoise, q * 2.3 + 0.3).g * 0.4, x = vQ.x + (n - 0.5) * 1.2 * vQ.y;
          float w = mix(0.62, 0.05, pow(max(vQ.y, 0.0), 0.8)) * smoothstep(0.0, 0.14, vQ.y + 0.05) * (0.6 + 0.8 * n);
          float f = smoothstep(w, w * 0.3, abs(x)) * smoothstep(1.0, 0.7, vQ.y), core = smoothstep(w * 0.55, 0.0, abs(x)) * smoothstep(0.75, 0.05, vQ.y);
          vec3 c = mix(mix(vec3(1.3, 0.2, 0.03), vec3(3.0, 1.26, 0.24), f), vec3(5.0, 3.9, 2.0), core);
          gl_FragColor = vec4(c * f * uFlick, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 28;
    this.object.add(mesh);
    this.trash.push(g, m);
  }

  /** Puts the island away and lights the room, or the other way about. */
  inside(on: boolean): void {
    if (on === !!this.kept) return;
    const { camera } = this.ctx;
    this.object.visible = on;
    if (on) {
      const { centre, half, fire, window, lamps } = room;
      this.kept = {
        centre: centre.clone(),
        half: half.clone(),
        fire: fire.clone(),
        window: window.clone(),
        lamps: lamps.map((l) => l.clone()),
      };
      centre.copy(AT);
      half.set(X, EAVE, Z);
      fire.copy(FIRE).add(AT);
      window.set(0, (WIN.y0 + WIN.y1) / 2, -Z - 0.05).add(AT);
      // An oil lamp over the loom, and another by the shelves.
      lamps[0].set(0.75, 2.05, 0.35).add(AT);
      lamps[1].set(0.7, 2.2, 1.5).add(AT);
      room.on = true;
      this.far = camera.far;
      camera.far = 40;
      const lightish = (o: THREE.Object3D) =>
        (o as THREE.Light).isLight || o === this.object || /target/i.test(o.name) || (o.type === 'Object3D' && !o.children.length);
      for (const o of this.world.object?.children ?? []) if (!lightish(o)) this.hid.push([o, o.visible]);
      this.update(0);
    } else {
      const { kept } = this;
      room.on = false;
      room.centre.copy(kept!.centre);
      room.half.copy(kept!.half);
      room.fire.copy(kept!.fire);
      room.window.copy(kept!.window);
      room.lamps.forEach((l, i) => l.copy(kept!.lamps[i]));
      room.flicker = 1;
      this.kept = null;
      camera.far = this.far;
      for (const [o, v] of this.hid) o.visible = v;
      this.hid.length = 0;
    }
    camera.updateProjectionMatrix();
  }
  private far = 0;

  update(t: number): void {
    if (!this.kept) return;
    // The island's own upkeep turns some of it back on.
    for (const [o] of this.hid) o.visible = false;
    room.flicker = this.flick.value =
      0.86 + 0.09 * Math.sin(t * 9.1) * Math.sin(t * 5.3) + 0.06 * Math.sin(t * 13.7 + 1) * Math.sin(t * 3.1);
  }

  dispose(): void {
    this.inside(false);
    this.object.removeFromParent();
    this.trash.forEach((q) => q.dispose());
  }
}
