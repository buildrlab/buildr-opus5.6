import { waterAt } from '../core/water';
import * as THREE from 'three';
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import type { GameState, SharedUniforms, Surface, World } from '../core/types';

const COUNT = 600;

interface Dirt { color: [number, number, number]; bits: number; size: number; up: number; soft: number }

/** What each kind of ground throws up. */
const DIRT: Record<Surface, Dirt> = {
  sand: { color: [0.62, 0.52, 0.38], bits: 3, size: 0.3, up: 0.9, soft: 1 },
  shingle: { color: [0.42, 0.41, 0.4], bits: 3, size: 0.05, up: 1.8, soft: 0 },
  rock: { color: [0.44, 0.42, 0.4], bits: 2, size: 0.22, up: 0.6, soft: 1 },
  grass: { color: [0.2, 0.3, 0.08], bits: 4, size: 0.03, up: 2, soft: 0 },
  heather: { color: [0.5, 0.2, 0.44], bits: 5, size: 0.026, up: 2, soft: 0 },
  wood: { color: [0.4, 0.34, 0.26], bits: 0, size: 0.1, up: 0.5, soft: 1 },
  water: { color: [0.5, 0.6, 0.68], bits: 20, size: 0.034, up: 2.9, soft: 0.25 },
};

/** Water, dust, grass and petals thrown up by running feet and hooves. The graphics card moves them. */
export class Kick {
  readonly object: THREE.Points;
  private from: THREE.BufferAttribute;
  private velocity: THREE.BufferAttribute;
  private look: THREE.BufferAttribute;
  private shape: THREE.BufferAttribute;
  private next = 0;
  private uniforms: Record<string, THREE.IUniform>;

  constructor(shared: SharedUniforms, private state: GameState, private world: World, private rng: Rng) {
    const geometry = new THREE.BufferGeometry();
    const add = (name: string, size: number) => {
      const a = new THREE.BufferAttribute(new Float32Array(COUNT * size), size).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      return a;
    };
    this.from = add('position', 3);
    this.velocity = add('aVelocity', 4);
    this.look = add('aLook', 4);
    this.shape = add('aShape', 2);
    // Born long ago, so nothing shows yet.
    for (let i = 0; i < COUNT; i++) this.velocity.setW(i, -100);
    this.uniforms = { uTime: shared.uTime, uWind: shared.uWind, uHeight: { value: 720 }, uLight: { value: new THREE.Color() } };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aVelocity; attribute vec4 aLook; attribute vec2 aShape;
        uniform float uTime; uniform vec3 uWind; uniform float uHeight;
        varying vec4 vColor; varying float vSoft;
        void main() {
          float age = uTime - aVelocity.w, k = age / aShape.x;
          float soft = aShape.y;
          float heavy = 1.0 - soft;
          float slow = (1.0 - exp(-age * 2.4)) / 2.4;
          vec3 p = position + aVelocity.xyz * mix(age, slow, 0.35 + 0.65 * soft);
          p.y -= 4.9 * age * age * heavy;
          p.xz += uWind.xz * age * age * 0.7;
          vec4 v = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * v;
          float size = aLook.w * mix(1.0, 0.5 + 1.6 * sqrt(max(k, 0.0)), soft);
          bool gone = k < 0.0 || k >= 1.0;
          gl_PointSize = gone ? 0.0 : max(size * projectionMatrix[1][1] * uHeight * 0.5 / max(0.3, -v.z), 1.4);
          if (gone) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          float fade = mix(0.75 - 0.75 * smoothstep(0.5, 1.0, k), 0.38 * (1.0 - k) * (1.0 - k), step(0.9, soft));
          vColor = vec4(aLook.rgb, fade * smoothstep(0.5, 1.4, -v.z)); vSoft = soft;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight; varying vec4 vColor; varying float vSoft;
        void main() {
          float d = length(gl_PointCoord * 2.0 - 1.0);
          float a = mix(smoothstep(1.0, 0.7, d), exp(-d * d * 3.2) * smoothstep(1.0, 0.6, d), vSoft);
          gl_FragColor = vec4(vColor.rgb * uLight, vColor.a * a);
          if (gl_FragColor.a < 0.004) discard;
        }`,
    });
    this.object = new THREE.Points(geometry, material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 15;
  }

  /** One foot or hoof comes down. `weight` is about 1 for the keeper and 2 for a pony. */
  step(at: THREE.Vector3, surface: Surface, speed: number, weight: number): void {
    if (speed < 3) return;
    const { state, rng } = this;
    const wet = clamp(state.storm * 1.4 + 0.25);
    // Paths hold puddles for as long as there is rain about.
    const splashes = surface === 'water' || (surface === 'shingle' && rng() < wet * 0.6);
    const dirt = DIRT[splashes ? 'water' : surface];
    if (dirt.soft === 1 && state.storm > 0.55) return;
    const push = clamp(speed / 13) * weight;
    const n = Math.round(dirt.bits * (0.5 + push) * (splashes ? 1.7 : 1));
    const p = state.player;
    const now = this.uniforms.uTime.value as number;
    const back = splashes ? 0.25 : -0.12;
    for (let i = 0; i < n; i++) {
      const j = this.next;
      this.next = (this.next + 1) % COUNT;
      const turn = rng() * Math.PI * 2;
      const out = (0.4 + rng()) * (0.5 + push * 0.8) * (dirt.soft === 1 ? 0.5 : 1);
      const x = at.x + Math.sin(turn) * 0.12 * weight;
      const z = at.z + Math.cos(turn) * 0.12 * weight;
      const ground = surface === 'water' ? Math.max(waterAt(this.world, state.tide, x, z), this.world.heightAt(x, z)) : at.y;
      this.from.setXYZ(j, x, ground + 0.04, z);
      this.velocity.setXYZW(j,
        Math.sin(turn) * out + p.velocity.x * back, dirt.up * (0.45 + rng() * 0.8) * (0.7 + push * 0.45), Math.cos(turn) * out + p.velocity.z * back,
        now);
      const shade = 0.75 + rng() * 0.5;
      this.look.setXYZW(j, dirt.color[0] * shade, dirt.color[1] * shade, dirt.color[2] * shade,
        dirt.size * (splashes ? 0.22 + 1.05 * rng() ** 4 : 0.6 + rng() * 0.8) * (0.8 + weight * 0.2)); // water breaks up small, with a few fat drops
      this.shape.setXY(j, dirt.soft === 1 ? 0.9 + rng() * 0.7 : 0.45 + rng() * 0.35, dirt.soft);
    }
    if (n === 0) return;
    for (const a of [this.from, this.velocity, this.look, this.shape]) a.needsUpdate = true;
  }

  update(pixelHeight: number): void {
    this.uniforms.uHeight.value = pixelHeight;
    const day = this.state.dayTime % 1;
    const sun = clamp(Math.sin((day - 0.2) * Math.PI * 1.66)) * (day > 0.2 && day < 0.8 ? 1 : 0);
    const { sunColor } = this.world.sky;
    const c = this.uniforms.uLight.value as THREE.Color;
    const top = Math.max(sunColor.r, sunColor.g, sunColor.b, 0.001);
    const bright = 0.16 + sun * (1.05 - this.state.storm * 0.5) + this.state.player.flame * 0.35 * (1 - sun);
    c.setRGB(bright * (0.4 + 0.6 * sunColor.r / top), bright * (0.4 + 0.6 * sunColor.g / top), bright * (0.4 + 0.6 * sunColor.b / top));
  }
}
