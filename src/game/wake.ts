/** What a boat leaves on the water: a thin broken line of foam off the stern, a feathered line off each side, and a whirl where each oar came out. */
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
          float fresh = vWake.z, old = 1.0 - fresh, a, shade = 1.0;
          // Fine foam runs together into an even grey far off.
          float fine = 1.0 - smoothstep(14.0, 45.0, vFar);
          float cells = mix(0.42, max(net(vAt * 5.3), 0.85 * net(vAt * 11.7 + 4.0)), fine);
          float specks = mix(0.5, noise(vAt * 19.0), fine);
          if (vWake.w < 0.0) {
            // Where the blade came out the water goes round: a smooth dimple, two arms of light winding into it, and a little froth in its eye.
            vec2 q = vWake.xy + 0.28 * (vec2(noise(vAt * 2.3 + uTime * 0.25), noise(vAt * 2.3 + 17.0 - uTime * 0.2)) - 0.5) + 0.14 * (vec2(noise(vAt * 6.1), noise(vAt * 6.1 + 9.0)) - 0.5);
            float r = length(q), size = 0.34 + 0.50 * sqrt(old), in1 = 1.0 - smoothstep(size * 0.55, size, r);
            float turn = atan(q.y, q.x) * 2.0 + 5.5 * log(r + 0.10) + 6.0 * sqrt(old) + 1.0;
            float arm = sin(turn), far = 0.35 + 0.65 * fine;
            float light = in1 * smoothstep(0.35, 1.0, arm) * smoothstep(0.03, 0.14, r) * smoothstep(0.30, 0.75, noise(vAt * 3.7 + uTime * 0.3)) * 0.20 * fresh, dark = in1 * (0.45 + 0.55 * smoothstep(0.3, -0.9, arm)) * 0.17 * fresh;
            float froth = (1.0 - smoothstep(0.04, 0.10 + 0.22 * fresh, r)) * mix(0.4, max(net(q * 8.0), 0.7 * specks), fine) * fresh * fresh * 0.75;
            // and one low swell going away from it: round, soft, and lit on the one side of it only
            float r1 = length(vWake.xy) + 0.05 * (noise(vAt * 1.3 + 31.0) - 0.5), out1 = 0.30 + 0.72 * old, off1 = (r1 - out1) / (0.07 + 0.07 * old);
            float side = 0.5 + 0.5 * dot(vWake.xy / max(r, 0.05), vec2(0.6, 0.8)), swell = exp(-off1 * off1) * (1.0 - smoothstep(0.95, 1.12, r1)) * fresh;
            float ring = swell * side * side * 0.13; dark = max(dark, swell * (1.0 - side) * 0.12);
            light = max(max(light, froth), ring);
            a = -vWake.w * far * max(light, dark);
            shade = light >= dark ? 1.0 : 0.16;
          } else {
            float x = abs(vWake.x), wide = 0.15 + 0.42 * old;
            // Torn wider and thinner the older it is.
            float churn = 1.0 - smoothstep(0.30 * wide, wide, x + (0.10 + 0.25 * old) * (noise(vAt * 1.3) - 0.5));
            churn *= smoothstep(0.18 + 0.75 * old, 0.75 + 0.6 * old, cells * 0.55 + specks * 0.42 + 0.20 * fresh * fresh);
            // Off the bow: little waves lying across one another, each with a white lip.
            float line = 0.62 + 2.2 * old, off = (x - line) / (0.1 + 0.3 * old);
            float comb = smoothstep(0.35, 0.95, sin(vWake.y * 5.2 - x * 4.4 + 1.6 * noise(vAt * 0.9)));
            float lip = exp(-off * off) * comb * (0.35 + 0.65 * specks);
            a = vWake.w * (0.52 * churn * fresh * fresh * smoothstep(0.20, 0.55, noise(vAt * vec2(0.9) + 5.0) + 0.45 * fresh) + 0.22 * smoothstep(0.35, 0.75, noise(vAt * 0.7 + 3.0)) * lip * fresh * fresh);
          }
          if (a < 0.01) discard;
          gl_FragColor = vec4(uLight * shade, min(a, 0.8));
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
