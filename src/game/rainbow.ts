/** A rainbow, opposite the sun, for a while after the rain goes over. */
import * as THREE from 'three';
import { clamp, damp, smooth } from '../core/math';
import type { GameState } from '../core/types';

/** Degrees from the point opposite the sun: the first bow, and the second, fainter and the other way up. */
const INNER = 38;
const OUTER = 56;
/** It hangs in the shower, so near hills hide it and far ones stand behind it. */
const AWAY = 420;

export class Rainbow {
  readonly object: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** 0..1 how plainly it can be seen. */
  strength = 0;
  /** Rain in the air: up at once with a storm, and slow to dry. */
  private wet = 0;

  constructor(private sun: THREE.Vector3) {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uStrength: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float degrees;
        varying float vDegrees;
        varying float vHeight;
        void main() {
          vDegrees = degrees;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vHeight = world.y - cameraPosition.y;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uStrength;
        varying float vDegrees;
        varying float vHeight;
        // Red at 1, violet at 0.
        vec3 bow(float t) {
          vec3 c = exp(-pow((vec3(t) - vec3(0.8, 0.53, 0.24)) / vec3(0.17, 0.17, 0.18), vec3(2.0)));
          c.r += 0.28 * exp(-pow((t - 0.08) / 0.09, 2.0));
          return c * smoothstep(-0.05, 0.12, t) * smoothstep(1.12, 0.92, t);
        }
        void main() {
          vec3 c = bow((vDegrees - 40.3) / 2.3) + 0.17 * bow((54.0 - vDegrees) / 3.2);
          // The sky inside the bow is lighter than the sky outside it.
          c += vec3(0.055, 0.06, 0.066) * smoothstep(42.0, 40.4, vDegrees) * smoothstep(38.0, 40.6, vDegrees);
          // It fades where the shower thins toward the ground, but touches it.
          gl_FragColor = vec4(c * uStrength * mix(0.55, 1.0, smoothstep(-20.0, 130.0, vHeight)), 1.0);
        }`,
    });
    this.object = new THREE.Mesh(arc(), material);
    this.object.visible = this.object.frustumCulled = false;
    this.object.renderOrder = 12;
  }

  /** `shower` is rain in full sun, 0..1. */
  update(dt: number, state: GameState, eye: THREE.Vector3, shower = 0): void {
    this.wet = Math.max(state.storm, shower, this.wet - dt / 95);
    const { y } = this.sun;
    // It needs a sun well up but not high, drops still falling, and a gap in the cloud.
    const light = smooth(clamp((y - 0.03) / 0.12)) * smooth(clamp((0.66 - y) / 0.1));
    const day = state.dayTime % 1;
    const want = (day > 0.24 && day < 0.76 ? 1 : 0) * light * smooth(clamp((this.wet - 0.3) / 0.35)) * smooth(clamp((0.5 - state.storm) / 0.25));
    this.strength = damp(this.strength, want, 0.5, dt);
    this.object.visible = this.strength > 0.01;
    if (!this.object.visible) return;
    this.object.material.uniforms.uStrength.value = this.strength * 0.42;
    this.object.position.copy(eye);
    this.at.copy(eye).addScaledVector(this.sun, -1);
    this.object.lookAt(this.at);
  }
  private at = new THREE.Vector3();
}

/** A shallow cone round +Z, wide enough for both bows, all of it the same way off. */
function arc(): THREE.BufferGeometry {
  const around = 128;
  const across = 6;
  const position: number[] = [];
  const degrees: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= around; i++) {
    const a = (i / around) * Math.PI * 2;
    for (let j = 0; j <= across; j++) {
      const d = INNER + ((OUTER - INNER) * j) / across;
      const r = Math.tan((d * Math.PI) / 180) * AWAY * 0.72;
      position.push(Math.cos(a) * r, Math.sin(a) * r, AWAY * 0.72);
      degrees.push(d);
      if (i < around && j < across) {
        const k = i * (across + 1) + j;
        index.push(k, k + 1, k + across + 1, k + 1, k + across + 2, k + across + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('degrees', new THREE.Float32BufferAttribute(degrees, 1));
  g.setIndex(index);
  return g;
}
