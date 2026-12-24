/** What a boat leaves on the water: churned foam behind the stern, a feathered line off each side, and a ring where each oar came out. */
import * as THREE from 'three';
import { clamp } from '../core/math';

const POINTS = 56;
/** Across the wake: foam, water, and the line down each side. */
const ACROSS = 7;
/** Half its width in metres, all of which is used only once it has spread. */
const HALF = 3.1;
const RINGS = 12;
/** Seconds before it has gone. */
const LASTS = 7;
const RING_LASTS = 4.5;

interface Point { x: number; z: number; yaw: number; born: number; strong: number; run: number }

export class Wake {
  readonly mesh: THREE.Mesh;
  private points: Point[] = [];
  private rings: { x: number; z: number; born: number; strong: number }[] = [];
  private next = 0;
  private last = 0;
  private light = new THREE.Color(1, 1, 1);

  constructor(time: { value: number }) {
    const g = new THREE.BufferGeometry();
    const n = POINTS * ACROSS + RINGS * 4;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    // Metres across and along; how fresh; how strong, below nothing for a ring.
    g.setAttribute('aWake', new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < POINTS - 1; i++)
      for (let k = 0; k < ACROSS - 1; k++) {
        const a = i * ACROSS + k;
        index.push(a, a + 1, a + ACROSS, a + 1, a + ACROSS + 1, a + ACROSS);
      }
    for (let i = 0; i < RINGS; i++) {
      const a = POINTS * ACROSS + i * 4;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: time, uLight: { value: this.light } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aWake; varying vec4 vWake; varying vec2 vAt; varying float vFar;
        void main() {
          vWake = aWake; vAt = position.xz;
          vec4 seen = viewMatrix * vec4(position, 1.0);
          vFar = -seen.z;
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uLight; varying vec4 vWake; varying vec2 vAt; varying float vFar;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        // The walls between bubbles, wandering a little.
        float net(vec2 p) { p += 0.35 * vec2(noise(p * 1.7 + uTime * 0.15), noise(p * 1.7 + 9.0)); return 1.0 - smoothstep(0.0, 0.2, abs(noise(p) - 0.5)); }
        void main() {
          float fresh = vWake.z, old = 1.0 - fresh, a;
          // Fine foam runs together into an even grey far off.
          float fine = 1.0 - smoothstep(14.0, 45.0, vFar);
          float cells = mix(0.42, max(net(vAt * 3.1), 0.8 * net(vAt * 7.3 + 4.0)), fine);
          float specks = mix(0.5, noise(vAt * 19.0), fine);
          if (vWake.w < 0.0) {
            // Pushed about by the chop, and broken where a wave crosses it, so that it never looks drawn.
            float push = noise(vAt * 2.3 + uTime * 0.25);
            float r = length(vWake.xy) + 0.24 * (push - 0.5) + 0.10 * (noise(vAt * 5.1 - uTime * 0.2) - 0.5), size = 0.2 + 0.72 * (1.0 - fresh * fresh), wide = 0.05 + 0.09 * old;
            float broken = smoothstep(0.36, 0.72, noise(vAt * 1.7 + 31.0));
            float ring = (1.0 - smoothstep(0.0, wide, abs(r - size))) + 0.5 * (1.0 - smoothstep(0.0, wide, abs(r - size * 0.62)));
            // Where the blade came out: a small whirl of froth, wound tighter toward its middle.
            float turn = 1.3 * (1.0 - smoothstep(0.0, 0.5, r)) + 1.5 * old, cs = cos(turn), sn = sin(turn);
            vec2 q = mat2(cs, sn, -sn, cs) * vWake.xy;
            float froth = mix(0.4, max(net(q * 6.5 + vAt.x * 0.01), 0.75 * net(q * 13.0 + 7.0)) * (0.55 + 0.45 * specks), fine);
            float puddle = (1.0 - smoothstep(0.12, 0.30 + 0.30 * old, r)) * smoothstep(0.15, 0.85, froth) * fresh;
            a = -vWake.w * fresh * (0.13 * ring * broken * (0.4 + 0.6 * specks) + 0.55 * puddle);
          } else {
            float x = abs(vWake.x), wide = 0.34 + 1.05 * old;
            // Torn wider and thinner the older it is.
            float churn = 1.0 - smoothstep(0.35 * wide, wide, x + 0.24 * (noise(vAt * 1.3) - 0.5));
            churn *= smoothstep(0.18 + 0.75 * old, 0.75 + 0.6 * old, cells * 0.75 + specks * 0.3 + 0.35 * fresh * fresh);
            // Off the bow: little waves lying across one another, each with a white lip.
            float line = 0.62 + 2.2 * old, off = (x - line) / (0.1 + 0.3 * old);
            float comb = smoothstep(0.35, 0.95, sin(vWake.y * 5.2 - x * 4.4 + 1.6 * noise(vAt * 0.9)));
            float lip = exp(-off * off) * comb * (0.35 + 0.65 * specks);
            a = vWake.w * (0.85 * churn * fresh + 0.5 * lip * fresh * fresh);
          }
          if (a < 0.01) discard;
          gl_FragColor = vec4(uLight, min(a, 0.8));
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
    for (let i = 0; i < POINTS; i++) this.points.push({ x: 0, z: 0, yaw: 0, born: -100, strong: 0, run: 0 });
    for (let i = 0; i < RINGS; i++) this.rings.push({ x: 0, z: 0, born: -100, strong: 0 });
  }

  /** An oar has just come out of the water here. */
  stroke(x: number, z: number, now: number, strong: number): void {
    const r = this.rings[(this.next = (this.next + 1) % RINGS)];
    r.x = x;
    r.z = z;
    r.born = now;
    r.strong = strong;
  }

  /** `x` and `z` are where the wake begins, and `level` is how high the water stands at a place. False when there is nothing to see. */
  update(x: number, z: number, yaw: number, now: number, strong: number, level: (x: number, z: number) => number, light: THREE.Color): boolean {
    const { points, rings } = this;
    if (now - this.last > LASTS / POINTS) {
      this.last = now;
      const spare = points.pop()!;
      const before = points[0];
      spare.run = before.run;
      points.unshift(spare);
    }
    const front = points[0];
    const behind = points[1];
    front.x = x;
    front.z = z;
    front.yaw = yaw;
    front.born = now;
    front.strong = strong;
    // Laid somewhere else since: no foam across the bay between the two.
    const gap = Math.hypot(x - behind.x, z - behind.z);
    if (gap > 6) behind.strong = front.strong = 0;
    front.run = behind.run + Math.min(gap, 6);
    const at = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const wake = this.mesh.geometry.attributes.aWake as THREE.BufferAttribute;
    let any = false;
    for (let i = 0; i < POINTS; i++) {
      const p = points[i];
      const life = clamp(1 - (now - p.born) / LASTS);
      const nx = Math.cos(p.yaw);
      const nz = -Math.sin(p.yaw);
      const seen = p.strong * life > 0.01;
      any ||= seen;
      for (let k = 0; k < ACROSS; k++) {
        const off = ((k / (ACROSS - 1)) * 2 - 1) * HALF;
        const px = p.x + nx * off;
        const pz = p.z + nz * off;
        at.setXYZ(i * ACROSS + k, px, seen ? level(px, pz) + 0.035 : -50, pz);
        wake.setXYZW(i * ACROSS + k, off, p.run, life, p.strong);
      }
    }
    for (let i = 0; i < RINGS; i++) {
      const r = rings[i];
      const life = clamp(1 - (now - r.born) / RING_LASTS);
      const y = r.strong * life > 0.01 ? level(r.x, r.z) + 0.045 : -50;
      any ||= y > -50;
      for (let k = 0; k < 4; k++) {
        const dx = k % 2 ? 1.15 : -1.15;
        const dz = k > 1 ? 1.15 : -1.15;
        at.setXYZ(POINTS * ACROSS + i * 4 + k, r.x + dx, y, r.z + dz);
        wake.setXYZW(POINTS * ACROSS + i * 4 + k, dx, dz, life, -r.strong - 1e-4);
      }
    }
    this.mesh.visible = any;
    this.light.copy(light);
    at.needsUpdate = wake.needsUpdate = any;
    return any;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
