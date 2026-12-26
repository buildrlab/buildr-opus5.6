/** The alley itself: three weathered walls and a floor, grass where the concrete has cracked, faded paint, a bench, and what happens to the ball. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from '../core/math';
import type { Collider, SharedUniforms } from '../core/types';
import { BACK, FRONT, HALF, R, TALL, sideTop, type V3 } from './ball';

/** The floor stands this much proud of the gravel. */
export const SLAB = 0.07;
const THICK = 0.42;
const WIDE = HALF * 2;
const LONG = FRONT - BACK;
const PUFFS = 40;
const MARKS = 14;
const TAIL = 14;

type Rng = () => number;
type Draw = CanvasRenderingContext2D;

/** Bare concrete, poured a lift at a time, with a hundred winters on it. */
function concrete(c: Draw, w: number, h: number, m: number, rng: Rng, base: [number, number, number]): void {
  c.fillStyle = `rgb(${base})`;
  c.fillRect(0, 0, w, h);
  const blot = (x: number, y: number, rx: number, ry: number, colour: string) => {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, colour);
    g.addColorStop(1, colour.replace(/[\d.]+\)$/, '0)'));
    c.save();
    c.translate(x, y);
    c.scale(rx, ry);
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  };
  for (let i = 0; i < 150; i++) {
    const s = (0.2 + rng() * rng() * 1.6) * m;
    const dark = rng() < 0.55;
    blot(
      rng() * w,
      rng() * h,
      s * (0.6 + rng()),
      s,
      dark ? `rgba(58,60,56,${0.05 + rng() * 0.12})` : `rgba(226,221,205,${0.05 + rng() * 0.13})`,
    );
  }
  // Grit.
  for (let i = 0; i < 5200; i++) {
    c.fillStyle = rng() < 0.5 ? `rgba(40,42,40,${rng() * 0.22})` : `rgba(240,236,224,${rng() * 0.2})`;
    const s = 1 + rng() * 2;
    c.fillRect(rng() * w, rng() * h, s, s);
  }
}

function crack(c: Draw, x: number, y: number, dx: number, dy: number, steps: number, m: number, rng: Rng): [number, number][] {
  const at: [number, number][] = [[x, y]];
  for (let i = 0; i < steps; i++) {
    x += (dx + (rng() - 0.5) * 0.9) * 0.22 * m;
    y += (dy + (rng() - 0.5) * 0.9) * 0.22 * m;
    at.push([x, y]);
  }
  for (const [wide, colour] of [
    [0.05, 'rgba(38,38,34,0.35)'],
    [0.02, 'rgba(24,24,22,0.9)'],
  ] as const) {
    c.strokeStyle = colour;
    c.lineWidth = wide * m;
    c.lineJoin = 'round';
    c.beginPath();
    at.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)));
    c.stroke();
  }
  return at;
}

/** Paint that has mostly gone: laid on, then rubbed away in patches. */
function paint(c: Draw, x: number, y: number, w: number, h: number, colour: string, rng: Rng, left = 0.55): void {
  const step = 3;
  c.fillStyle = colour;
  for (let j = 0; j < h; j += step)
    for (let i = 0; i < w; i += step) {
      const wear = 0.5 + 0.3 * Math.sin((x + i) * 0.021 + (y + j) * 0.013) + 0.2 * Math.sin((x + i) * 0.007 - (y + j) * 0.03 + 2);
      c.globalAlpha = clamp(left * (0.45 + wear) * (0.6 + 0.5 * rng()));
      c.fillRect(x + i, y + j, Math.min(step, w - i), Math.min(step, h - j));
    }
  c.globalAlpha = 1;
}

/** Rain stains from the top, damp and moss at the foot. */
function weather(c: Draw, w: number, h: number, m: number, rng: Rng, top: (x: number) => number): void {
  for (let i = 0; i < 70; i++) {
    const x = rng() * w;
    const y = top(x);
    const long = (0.4 + rng() * rng() * 3.6) * m;
    const g = c.createLinearGradient(0, y, 0, y + long);
    const a = 0.08 + rng() * 0.2;
    g.addColorStop(0, `rgba(34,38,34,${a})`);
    g.addColorStop(1, 'rgba(34,38,34,0)');
    c.fillStyle = g;
    c.fillRect(x, y, (0.02 + rng() * 0.16) * m, long);
  }
  const foot = c.createLinearGradient(0, h - 0.55 * m, 0, h);
  foot.addColorStop(0, 'rgba(64,78,44,0)');
  foot.addColorStop(1, 'rgba(58,72,40,0.6)');
  c.fillStyle = foot;
  c.fillRect(0, h - 0.55 * m, w, 0.55 * m);
  // Lichen, orange and grey.
  for (let i = 0; i < 60; i++) {
    const x = rng() * w;
    const r = (0.015 + rng() * 0.07) * m;
    c.fillStyle = rng() < 0.4 ? `rgba(196,148,58,${0.2 + rng() * 0.3})` : `rgba(206,208,188,${0.2 + rng() * 0.3})`;
    c.beginPath();
    c.arc(x, top(x) + rng() * rng() * h * 0.7, r, 0, 7);
    c.fill();
  }
}

export class Court {
  readonly object = new THREE.Group();
  readonly colliders: Collider[] = [];
  private kept: { dispose(): void }[] = [];
  private ball: THREE.Mesh;
  private shade: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private tail: THREE.InstancedMesh;
  private trail: V3[] = [];
  private ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private bull: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private spot: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private dust: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private puffs = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 9, life: 1, size: 0.1 }));
  private smudges: THREE.InstancedMesh;
  private nextPuff = 0;
  private nextMark = 0;
  private squash = 0;
  private flat = new THREE.Vector3(0, 0, 1);
  private bat = new THREE.Quaternion();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(
    at: THREE.Vector3,
    yaw: number,
    private rng: Rng,
    fine: boolean,
    uniforms: SharedUniforms,
  ) {
    const { object } = this;
    object.position.copy(at);
    object.rotation.y = yaw;
    const px = fine ? 128 : 64;
    this.walls(px);
    this.floor(px, uniforms);
    this.bench();
    this.solid(at, yaw);

    const rubber = this.keep(
      new THREE.MeshStandardMaterial({ color: 0xd8432a, roughness: 0.55, emissive: 0x5a1206, emissiveIntensity: 0.6 }),
    );
    this.ball = new THREE.Mesh(this.keep(new THREE.SphereGeometry(1, 20, 14)), rubber);
    this.ball.castShadow = true;
    const clear = (o: THREE.MeshBasicMaterialParameters) =>
      this.keep(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, ...o }));
    this.shade = new THREE.Mesh(this.keep(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2)), clear({ color: 0x0a0c0c, opacity: 0.5 }));
    this.tail = new THREE.InstancedMesh(this.keep(new THREE.SphereGeometry(1, 8, 6)), clear({ color: 0xffa27a, opacity: 0.2 }), TAIL);
    this.ring = new THREE.Mesh(this.keep(new THREE.RingGeometry(0.93, 1, 48)), clear({ depthTest: false }));
    this.bull = new THREE.Mesh(this.keep(new THREE.RingGeometry(0.9, 1, 40)), clear({ depthTest: false, opacity: 0.85 }));
    this.spot = new THREE.Mesh(this.keep(new THREE.RingGeometry(0.72, 1, 32).rotateY(Math.PI)), clear({ opacity: 0.8 }));
    this.dust = new THREE.InstancedMesh(this.keep(new THREE.PlaneGeometry(1, 1)), clear({ map: this.puff(), opacity: 0.38 }), PUFFS);
    this.smudges = new THREE.InstancedMesh(
      this.keep(new THREE.CircleGeometry(1, 14)),
      clear({ color: 0x2e2a26, opacity: 0.26, side: THREE.DoubleSide }),
      MARKS,
    );
    this.smudges.count = 0;
    for (const o of [this.ring, this.bull, this.spot]) o.renderOrder = 6;
    for (const o of [this.tail, this.dust, this.smudges]) o.frustumCulled = false;
    object.add(this.ball, this.shade, this.tail, this.ring, this.bull, this.spot, this.dust, this.smudges);
    this.playing(false);
  }

  private keep<T extends { dispose(): void }>(o: T): T {
    this.kept.push(o);
    return o;
  }
  private canvas(w: number, h: number, draw: (c: Draw) => void): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w);
    canvas.height = Math.round(h);
    draw(canvas.getContext('2d')!);
    const t = this.keep(new THREE.CanvasTexture(canvas));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }
  private puff(): THREE.CanvasTexture {
    return this.canvas(32, 32, (c) => {
      const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, 'rgba(232,226,210,1)');
      g.addColorStop(1, 'rgba(232,226,210,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 32, 32);
    });
  }

  private walls(px: number): void {
    const { rng, object } = this;
    const bare = this.keep(new THREE.MeshStandardMaterial({ color: 0x8d8b80, roughness: 0.96 }));
    const lifts = (c: Draw, w: number, h: number) => {
      // The lines the boards left, a lift at a time.
      for (let y = h; y > 0; y -= 0.87 * px) {
        c.fillStyle = 'rgba(46,46,42,0.22)';
        c.fillRect(0, y - 2, w, 2);
        c.fillStyle = 'rgba(240,236,222,0.12)';
        c.fillRect(0, y, w, 2);
      }
    };
    const front = this.canvas(WIDE * px, TALL * px, (c) => {
      const [w, h] = [WIDE * px, TALL * px];
      concrete(c, w, h, px, rng, [168, 165, 153]);
      lifts(c, w, h);
      // The parish colours once, to the height of a man, and the butt marked in white along the foot.
      paint(c, 0, h - 1.8 * px, w, 1.8 * px, '#2f6a55', rng, 0.6);
      paint(c, 0, h - 1.86 * px, w, 0.07 * px, '#efe9d6', rng, 0.8);
      paint(c, 0, h - 0.2 * px, w, 0.2 * px, '#efe9d6', rng, 0.72);
      c.save();
      c.textAlign = 'center';
      c.fillStyle = 'rgba(240,234,214,0.8)';
      c.font = `600 ${0.5 * px}px 'Alegreya Sans', sans-serif`;
      c.fillText('PINNI\u00daR', w / 2, 1.5 * px);
      c.font = `500 ${0.27 * px}px 'Alegreya Sans', sans-serif`;
      c.fillText('1931', w / 2, 1.92 * px);
      c.restore();
      // Where a ball has met it, ten thousand times.
      for (let i = 0; i < 240; i++) {
        c.fillStyle = `rgba(44,40,36,${0.05 + rng() * 0.12})`;
        c.beginPath();
        c.arc(w * (0.5 + (rng() + rng() - 1) * 0.48), h * (0.97 - rng() * rng() * 0.75), (0.02 + rng() * 0.03) * px, 0, 7);
        c.fill();
      }
      crack(c, w * 0.79, 0, -0.25, 1, 17, px, rng);
      weather(c, w, h, px, rng, () => 0);
    });
    const face = this.keep(new THREE.MeshStandardMaterial({ map: front, roughness: 0.93 }));
    const wall = new THREE.Mesh(this.keep(new THREE.BoxGeometry(WIDE + 2 * THICK, TALL + 0.4, THICK)), bare);
    wall.position.set(0, (TALL - 0.4) / 2 + SLAB, FRONT + THICK / 2 + 0.002);
    const skin = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(WIDE, TALL).rotateY(Math.PI)), face);
    skin.position.set(0, TALL / 2 + SLAB, FRONT - 0.004);
    object.add(wall, skin);

    // The long walls come down in a slope to the open end.
    const side = this.canvas((LONG * px) / 2, (TALL * px) / 2, (c) => {
      const m = px / 2;
      const [w, h] = [LONG * m, TALL * m];
      concrete(c, w, h, m, rng, [160, 158, 148]);
      lifts(c, w, h);
      paint(c, 0, h - 0.95 * m, w, 0.06 * m, '#efe9d6', rng, 0.5);
      crack(c, w * 0.34, h * 0.1, 0.15, 1, 21, m, rng);
      crack(c, w * 0.7, h, 0.4, -1, 9, m, rng);
      // A score somebody kept, and nobody has rubbed out.
      c.strokeStyle = 'rgba(244,240,226,0.75)';
      c.lineWidth = Math.max(1, 0.022 * m);
      for (let g = 0; g < 5; g++) {
        const [x, y] = [w * 0.4 + g * 0.42 * m, h - 1.55 * m];
        for (let i = 0; i < 4; i++) {
          c.beginPath();
          c.moveTo(x + i * 0.07 * m, y);
          c.lineTo(x + i * 0.07 * m + 1, y + 0.24 * m);
          c.stroke();
        }
        if (g === 4) break;
        c.beginPath();
        c.moveTo(x - 0.05 * m, y + 0.2 * m);
        c.lineTo(x + 0.27 * m, y + 0.04 * m);
        c.stroke();
      }
      weather(c, w, h, m, rng, (x) => (TALL - sideTop(BACK + x / m)) * m);
    });
    side.repeat.set(1 / LONG, 1 / TALL);
    side.wrapS = THREE.RepeatWrapping;
    side.offset.set(-BACK / LONG, 0);
    const long = this.keep(new THREE.MeshStandardMaterial({ map: side, roughness: 0.94 }));
    const shape = new THREE.Shape();
    shape.moveTo(BACK, -0.4);
    shape.lineTo(FRONT + THICK, -0.4);
    shape.lineTo(FRONT + THICK, TALL);
    shape.lineTo(1, TALL);
    shape.lineTo(BACK, sideTop(BACK));
    shape.closePath();
    // The outline is drawn along the wall, then stood up and turned to run down it.
    const slab = this.keep(new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false }).rotateY(-Math.PI / 2));
    for (const s of [1, -1]) {
      const w = new THREE.Mesh(slab, long);
      w.position.set(s > 0 ? HALF + THICK : -HALF, SLAB, 0);
      object.add(w);
    }
    // Two buttresses against the west wind.
    const prop = new THREE.Shape([new THREE.Vector2(0, -0.4), new THREE.Vector2(0.95, -0.4), new THREE.Vector2(0, 3.6)]);
    const props = [-1.7, 1.7].map((x) =>
      new THREE.ExtrudeGeometry(prop, { depth: 0.4, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(x, 0, FRONT + THICK),
    );
    object.add(new THREE.Mesh(this.keep(mergeGeometries(props)), bare));
    props.forEach((g) => g.dispose());
    object.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
  }

  private floor(px: number, uniforms: SharedUniforms): void {
    const { rng, object } = this;
    let line: [number, number][] = [];
    const m = px * 0.75;
    const map = this.canvas(WIDE * m, LONG * m, (c) => {
      const [w, h] = [WIDE * m, LONG * m];
      concrete(c, w, h, m, rng, [150, 148, 138]);
      for (const y of [0.25, 0.5, 0.75]) {
        c.fillStyle = 'rgba(40,42,38,0.5)';
        c.fillRect(0, h * y - 1.5, w, 3);
      }
      const across = (z: number, wide: number) => paint(c, 0, (FRONT - z) * m - wide * 0.5 * m, w, wide * m, '#f2ecd8', rng, 0.95);
      across(0, 0.06);
      across(1.5, 0.06);
      line = crack(c, w * 0.12, h * 0.94, 0.62, -0.86, 27, m, rng);
      crack(c, w * 0.86, h * 0.2, 0.4, 0.7, 6, m, rng);
      // Damp in the corners, and where the walls keep the sun off.
      for (const x of [0, w]) {
        const g = c.createLinearGradient(x, 0, x ? w - 0.5 * m : 0.5 * m, 0);
        g.addColorStop(0, 'rgba(52,62,38,0.55)');
        g.addColorStop(1, 'rgba(52,62,38,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }
    });
    const slab = new THREE.Mesh(
      this.keep(new THREE.BoxGeometry(WIDE + 0.02, 0.4, LONG)),
      this.keep(new THREE.MeshStandardMaterial({ map, roughness: 0.95 })),
    );
    // Seen from above with the front wall at the top.
    const uv = slab.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const at = slab.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 - at.getX(i) / WIDE, 0.5 + at.getZ(i) / LONG);
    slab.position.set(0, SLAB - 0.2, 0);
    slab.receiveShadow = true;
    object.add(slab);

    // Grass and a dandelion or two, where it has cracked and along the foot of the walls.
    const roots: [number, number, number][] = [];
    // In clumps, with long bare stretches where it is swept or walked on.
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const thick = Math.max(0, 0.5 + 0.8 * Math.sin(i * 0.83 + 1.1) * Math.sin(i * 0.31) + (rng() - 0.5) * 0.7);
      for (let k = 0, n = Math.round(thick * 11); k < n; k++) {
        const t = (rng() + rng()) / 2;
        const tall = 0.14 + thick * 0.5 * rng() * rng() + (rng() < 0.05 ? 0.5 : 0);
        roots.push([HALF - (a[0] + (b[0] - a[0]) * t) / m + (rng() - 0.5) * 0.025, FRONT - (a[1] + (b[1] - a[1]) * t) / m + (rng() - 0.5) * 0.04, tall]);
      }
    }
    for (const s of [1, -1])
      for (let i = 0; i < 34; i++) roots.push([s * (HALF - 0.03 - rng() * 0.05), BACK + rng() * rng() * LONG, 0.5 + rng() * 0.8]);
    for (const s of [1, -1])
      for (let i = 0; i < 90; i++) roots.push([s * (HALF + THICK + 0.05 + rng() * 0.25), BACK + rng() * LONG, 0.9 + rng() * 1.5]);
    for (let i = 0; i < 46; i++) roots.push([(rng() - 0.5) * WIDE, BACK - 0.02 - rng() * 0.12, 0.6 + rng() * 0.9]);
    const blade = this.keep(new THREE.ConeGeometry(0.011, 0.2, 3, 3).translate(0, 0.1, 0));
    const green = this.keep(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }));
    green.onBeforeCompile = (s) => {
      s.uniforms.uTime = uniforms.uTime;
      s.uniforms.uWind = uniforms.uWind;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec3 uWind;').replace(
        '#include <begin_vertex>',
        /* glsl */ `vec3 transformed = position;
        float up = position.y * position.y * 25.0;
        transformed.x += up * (0.03 + 0.035 * sin(uTime * 2.6 + float(gl_InstanceID)) * (0.4 + length(uWind.xz)));`,
      );
    };
    green.customProgramCacheKey = () => 'alley-grass';
    const each = 4;
    const grass = new THREE.InstancedMesh(blade, green, roots.length * each);
    const colour = new THREE.Color();
    roots.forEach(([x, z, tall], i) => {
      for (let k = 0; k < each; k++) {
        this.q.setFromEuler(new THREE.Euler((rng() - 0.5) * 0.7, rng() * 6.3, (rng() - 0.5) * 0.7));
        const y = Math.abs(x) > HALF || z < BACK ? -0.02 : SLAB;
        this.m.compose(
          this.p.set(x + (rng() - 0.5) * 0.05, y, z + (rng() - 0.5) * 0.05),
          this.q,
          this.s.set(1.1, tall * (0.6 + rng() * 0.6), 1.1),
        );
        grass.setMatrixAt(i * each + k, this.m);
        grass.setColorAt(i * each + k, colour.setHSL(0.2 + rng() * 0.07, 0.42, 0.24 + rng() * 0.14));
      }
    });
    grass.receiveShadow = true;
    object.add(grass);
  }

  /** Two blocks and a plank, a satchel, and somebody's cap. */
  private bench(): void {
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, turn = 0) => {
      const g = new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y, z);
      const n = g.getAttribute('position').count;
      const c = new THREE.Color(hex);
      g.setAttribute(
        'color',
        new THREE.Float32BufferAttribute(
          Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]),
          3,
        ),
      );
      return g;
    };
    const [x, z] = [HALF + 0.55, BACK - 1.7];
    const parts = [
      box(0.34, 0.5, 0.3, x, 0.17, z - 0.75, 0x9a978b),
      box(0.34, 0.5, 0.3, x, 0.17, z + 0.75, 0x918e83),
      box(0.4, 0.07, 2.1, x, 0.455, z, 0x7b6a53),
      // The post, until he has finished.
      box(0.13, 0.27, 0.38, x + 0.02, 0.625, z + 0.55, 0x6b4226, 0.2),
      box(0.15, 0.13, 0.4, x - 0.005, 0.69, z + 0.55, 0x7d4f2e, 0.2),
      box(0.012, 0.1, 0.16, x - 0.075, 0.8, z + 0.5, 0xf0ead8, 0.2),
    ];
    const seat = new THREE.Mesh(
      this.keep(mergeGeometries(parts)),
      this.keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })),
    );
    parts.forEach((g) => g.dispose());
    seat.castShadow = seat.receiveShadow = true;
    this.object.add(seat);
  }

  /** What stops a walker, in the world. */
  private solid(at: THREE.Vector3, yaw: number): void {
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const box = (x: number, z: number, hx: number, hz: number, y0: number, y1: number) =>
      this.colliders.push({ kind: 'box', x: at.x + x * c + z * s, z: at.z - x * s + z * c, hx, hz, yaw, y0: at.y + y0, y1: at.y + y1 });
    box(0, 0, HALF, FRONT, -0.5, SLAB);
    box(0, FRONT + THICK / 2, HALF + THICK, THICK / 2, -0.5, TALL + SLAB);
    for (const side of [1, -1]) {
      const x = side * (HALF + THICK / 2);
      box(x, 3.5, THICK / 2, 2.6, -0.5, TALL + SLAB);
      box(x, -1, THICK / 2, 2, -0.5, sideTop(-1) + SLAB);
      box(x, -4.55, THICK / 2, 1.55, -0.5, sideTop(-4.5) + SLAB);
      box(side * 1.7, FRONT + THICK + 0.35, 0.2, 0.35, -0.5, 1.6);
    }
    box(HALF + 0.55, BACK - 1.7, 0.2, 1.05, -0.5, 0.49);
  }

  playing(on: boolean): void {
    for (const o of [this.ball, this.shade, this.tail, this.dust]) o.visible = on;
    if (on) return;
    this.hint(null);
    this.aim(null);
    this.smudges.count = this.nextMark = 0;
  }

  /** It has met something: `nx, ny, nz` is the way that faces. */
  strike(at: V3, nx: number, ny: number, nz: number, speed: number): void {
    const { rng } = this;
    const hard = clamp((speed - 3) / 15);
    this.squash = Math.max(this.squash, 0.25 + 0.75 * hard);
    this.flat.set(nx, ny, nz);
    const n = Math.round(2 + 9 * hard);
    for (let i = 0; i < n; i++) {
      const f = this.puffs[(this.nextPuff = (this.nextPuff + 1) % PUFFS)];
      const out = 0.3 + rng() * 1.4 * hard;
      const s = 1.5 * hard + 0.3;
      Object.assign(f, { x: at.x, y: at.y, z: at.z, t: 0, life: 0.35 + rng() * 0.5, size: 0.05 + 0.12 * hard * rng() });
      f.vx = nx * out + (rng() - 0.5) * s * (1 - Math.abs(nx));
      f.vy = ny * out + (rng() - 0.35) * s * (1 - Math.abs(ny));
      f.vz = nz * out + (rng() - 0.5) * s * (1 - Math.abs(nz));
    }
    if (!nz || hard < 0.2) return;
    // A mark on the wall, for a while.
    this.q.identity();
    const w = 0.05 + 0.035 * hard;
    this.m.compose(this.p.set(at.x, at.y + SLAB, FRONT - 0.012), this.q, this.s.set(w, w * 0.9, 1));
    this.smudges.setMatrixAt(this.nextMark, this.m);
    this.nextMark = (this.nextMark + 1) % MARKS;
    this.smudges.count = Math.max(this.smudges.count, this.nextMark);
    this.smudges.instanceMatrix.needsUpdate = true;
  }

  clearTrail(): void {
    this.trail.length = 0;
  }

  /** The ring that closes on the ball: `t` seconds before it is to be struck. `glow` is 1 when now is the time. */
  hint(at: V3 | null, t = 0, glow = 0): void {
    this.ring.visible = this.bull.visible = at !== null;
    if (!at) return;
    for (const o of [this.ring, this.bull]) o.position.set(at.x, at.y + SLAB, at.z);
    this.bull.scale.setScalar(0.17);
    this.ring.scale.setScalar(0.17 + Math.max(0, t) * 1.05);
    const c = glow > 0.5 ? 0x8dffa9 : t < 0 ? 0xff8a66 : 0xfff6dc;
    this.ring.material.color.setHex(c);
    this.bull.material.color.setHex(c);
    this.ring.material.opacity = clamp((0.95 - t) * 3) * 0.95;
    this.bull.material.opacity = clamp((0.95 - t) * 3) * (glow > 0.5 ? 1 : 0.7);
  }

  /** Where on the front wall it will go, as she is aiming now. */
  aim(at: V3 | null, butt = false): void {
    this.spot.visible = at !== null;
    if (!at) return;
    this.spot.position.set(at.x, Math.max(0.14, at.y) + SLAB, FRONT - 0.02);
    this.spot.scale.setScalar(butt ? 0.14 : 0.2);
    this.spot.material.color.setHex(butt ? 0xffd34a : 0xfff6dc);
  }

  update(dt: number, at: V3, speed: number, eye: THREE.Vector3, least = 0.0068): void {
    const { ball, shade, tail, trail, dust, puffs, m, p, s, q } = this;
    // Never too small to follow, however far off the view is.
    p.copy(eye);
    this.object.worldToLocal(p);
    const far = Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z);
    const r = Math.max(R, far * least);
    this.squash *= Math.exp(-17 * dt);
    const k = this.squash * 0.5;
    ball.position.set(at.x, Math.max(at.y, r) + SLAB, at.z);
    ball.quaternion.setFromUnitVectors(UP, this.flat);
    ball.scale.set(r * (1 + k * 0.6), r * (1 - k), r * (1 + k * 0.6));
    shade.position.set(at.x, SLAB + 0.012, at.z);
    shade.scale.setScalar(r * (1.25 + at.y * 0.28));
    shade.material.opacity = 0.55 / (1 + at.y * 0.55);
    if (dt > 0) {
      trail.unshift({ x: at.x, y: Math.max(at.y, r), z: at.z });
      if (trail.length > TAIL) trail.length = TAIL;
    }
    q.identity();
    const go = clamp((speed - 5) / 8);
    for (let i = 0; i < TAIL; i++) {
      const o = trail[i] ?? at;
      m.compose(p.set(o.x, o.y + SLAB, o.z), q, s.setScalar(r * 0.92 * (1 - (i + 1) / (TAIL + 1)) * go));
      tail.setMatrixAt(i, m);
    }
    tail.instanceMatrix.needsUpdate = true;
    // The dust, turned to be looked at.
    this.bat.copy(this.object.quaternion).invert();
    this.bat.multiply(this.facing(eye));
    puffs.forEach((f, i) => {
      f.t += dt;
      const u = f.t / f.life;
      if (u < 1) {
        const slow = Math.exp(-3.5 * dt);
        f.vx *= slow;
        f.vy = f.vy * slow - 0.5 * dt;
        f.vz *= slow;
        f.x += f.vx * dt;
        f.y = Math.max(0.02, f.y + f.vy * dt);
        f.z += f.vz * dt;
      }
      m.compose(
        p.set(f.x, f.y + SLAB, Math.min(f.z, FRONT - 0.04)),
        this.bat,
        s.setScalar(u < 1 ? f.size * (1 + 2.6 * u) * Math.min(1, (1 - u) * 2) : 0),
      );
      dust.setMatrixAt(i, m);
    });
    dust.instanceMatrix.needsUpdate = true;
    for (const o of [this.ring, this.bull]) o.quaternion.copy(this.bat);
  }
  private facing(eye: THREE.Vector3): THREE.Quaternion {
    const { x, z } = this.object.position;
    return TURN.setFromAxisAngle(UP, Math.atan2(eye.x - x, eye.z - z));
  }

  dispose(): void {
    for (const o of this.kept) o.dispose();
  }
}
const UP = new THREE.Vector3(0, 1, 0);
const TURN = new THREE.Quaternion();
