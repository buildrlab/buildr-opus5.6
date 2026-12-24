/**
 * Something to race: a will-o'-the-wisp that goes round exactly as she did on her best run, or as a friend did on theirs.
 * A run is kept as one letter for every second, how far she got in it, which is short enough to travel in a link.
 */
import * as THREE from 'three';
import { clamp, lerp } from '../core/math';
import type { Ctx } from '../core/types';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** Metres to a step of the alphabet: 63 of them is quicker than any pony. */
const GRAIN = 0.25;
/** Four minutes. Nobody's best is longer. */
const LONGEST = 240;

export const isRun = (text: string): boolean => /^[A-Za-z0-9_-]{8,240}$/.test(text);

/** Metres along the course at each whole second. */
function unpack(text: string): number[] {
  const out = [0];
  for (const c of text) out.push(out[out.length - 1] + LETTERS.indexOf(c) * GRAIN);
  return out;
}

const FLAME = /* glsl */ `
  varying vec2 vAt; varying float vClear; uniform float uTime; uniform float uShow;
  void main() {
    vec2 p = vAt;
    float t = uTime * 1.7;
    p.x += sin(p.y * 5.0 - t * 3.1) * 0.09 * smoothstep(-0.3, 0.9, p.y) + sin(p.y * 11.0 - t * 5.3) * 0.03;
    float wide = 0.23 * smoothstep(-0.62, -0.28, p.y) * (1.0 - smoothstep(-0.25, 0.85, p.y));
    float body = smoothstep(wide + 0.05, wide * 0.25, abs(p.x)) * step(0.001, wide);
    float heart = exp(-dot((p + vec2(0.0, 0.26)) * vec2(1.4, 1.0), (p + vec2(0.0, 0.26)) * vec2(1.4, 1.0)) * 20.0);
    float halo = exp(-dot(vAt + vec2(0.0, 0.2), vAt + vec2(0.0, 0.2)) * 5.0) * smoothstep(1.0, 0.6, length(vAt));
    vec3 c = vec3(0.16, 0.62, 0.95) * halo * 0.55 + vec3(0.32, 0.85, 1.0) * body * 0.9 + vec3(0.9, 1.0, 1.0) * heart * 1.5;
    float show = uShow * vClear;
    gl_FragColor = vec4(c * show, clamp(max(body * 0.75, max(heart, halo * 0.35)), 0.0, 1.0) * show);
  }`;

export class Chase {
  readonly object: THREE.Mesh;
  /** A friend's, from a link, which is raced instead of her own. */
  dared: string | null = null;
  private run: number[] | null = null;
  private steps = '';
  private laid = 0;
  private uniforms;

  constructor(ctx: Ctx, private key: string) {
    this.uniforms = { uTime: ctx.uniforms.uTime, uShow: { value: 0 } };
    this.object = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      // Always upright, and always turned to whoever is looking.
      vertexShader: /* glsl */ `
        varying vec2 vAt; varying float vClear;
        void main() {
          vAt = position.xy;
          vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          // Never between the eye and herself.
          vClear = smoothstep(6.0, 11.0, -c.z);
          vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          c.xyz += vec3(1.0, 0.0, 0.0) * position.x * 1.15 + up * (position.y * 1.15 + 0.5);
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: FLAME, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.object.frustumCulled = false;
    this.object.renderOrder = 18;
    this.object.visible = false;
  }

  get on(): boolean {
    return this.run !== null;
  }

  /** At the line. */
  begin(): void {
    this.steps = '';
    this.laid = 0;
    let own: string | null = null;
    try {
      own = localStorage.getItem(this.key);
    } catch { /* storage is off */ }
    const text = this.dared ?? own;
    this.run = text && isRun(text) ? unpack(text) : null;
    this.uniforms.uShow.value = 0;
    this.object.visible = false;
  }

  /** Metres along the course after so many seconds. */
  at(time: number): number {
    const run = this.run!;
    const i = Math.min(Math.floor(time), run.length - 2);
    return lerp(run[i], run[i + 1], time - i);
  }

  /** Seconds she is behind it, or ahead if below 0. */
  gap(time: number, s: number): number {
    const run = this.run!;
    let i = 0;
    while (i < run.length - 2 && run[i + 1] <= s) i++;
    return time - (i + (s - run[i]) / Math.max(1, run[i + 1] - run[i]));
  }

  /** Every frame of the race. */
  track(time: number, s: number): void {
    if (this.steps.length >= LONGEST || Math.floor(time) <= this.steps.length) return;
    const n = clamp(Math.round((s - this.laid) / GRAIN), 0, 63);
    this.laid += n * GRAIN;
    this.steps += LETTERS[n];
  }

  /** Where it is now, and how plainly it shows: not at all when it would be in her face. */
  show(x: number, y: number, z: number, away: number): void {
    this.object.visible = true;
    this.object.position.set(x, y, z);
    this.uniforms.uShow.value = clamp((away - 1) / 4);
  }
  hide(): void {
    this.object.visible = false;
  }

  /** Over the line. The run, and it is kept if it was her best. */
  end(best: boolean): string {
    if (best) {
      try {
        localStorage.setItem(this.key, this.steps);
      } catch { /* storage is off */ }
    }
    return this.steps;
  }

  dispose(): void {
    this.object.geometry.dispose();
    (this.object.material as THREE.Material).dispose();
  }
}

/** For the clock: "1.2 behind your best". */
export function gapText(gap: number, theirs: boolean): string {
  const n = Math.abs(gap).toFixed(1);
  const whose = theirs ? 'your friend' : 'your best';
  return n === '0.0' ? `level with ${whose}` : `${n} ${gap > 0 ? 'behind' : 'ahead of'} ${whose}`;
}
