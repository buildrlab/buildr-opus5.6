import * as THREE from 'three';
import { damp } from '../core/math';
import type { SharedUniforms } from '../core/types';

export interface Glint {
  position: THREE.Vector3;
  /** 0..1 */
  strength: number;
  target: number;
}

/** Small star-shaped sparks over things worth finding. All drawn in one call. */
export class Glints {
  readonly object: THREE.Points;
  readonly items: Glint[] = [];
  private positions: THREE.BufferAttribute;
  private strengths: THREE.BufferAttribute;

  constructor(uniforms: SharedUniforms, private max = 24) {
    const geometry = new THREE.BufferGeometry();
    this.positions = new THREE.BufferAttribute(new Float32Array(max * 3), 3);
    this.strengths = new THREE.BufferAttribute(new Float32Array(max), 1);
    this.positions.setUsage(THREE.DynamicDrawUsage);
    this.strengths.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('aStrength', this.strengths);
    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: uniforms.uTime, uHeight: { value: 720 } },
      vertexShader: /* glsl */ `
        attribute float aStrength; uniform float uTime; uniform float uHeight;
        varying float vS; varying float vTurn;
        void main() {
          vec4 v = modelViewMatrix * vec4(position, 1.0);
          float beat = 0.72 + 0.28 * sin(uTime * 2.6 + position.x * 3.1 + position.z);
          vS = aStrength * beat * smoothstep(1.2, 3.0, -v.z);
          vTurn = uTime * 0.35 + position.x;
          gl_Position = projectionMatrix * v;
          float size = 1.15 * projectionMatrix[1][1] * uHeight * 0.5 / max(0.5, -v.z);
          gl_PointSize = aStrength > 0.01 ? clamp(size, uHeight * 0.022, uHeight * 0.2) : 0.0;
        }`,
      fragmentShader: /* glsl */ `
        varying float vS; varying float vTurn;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float d = length(p);
          float s = sin(vTurn * 0.4) * 0.3, c = cos(vTurn * 0.4);
          vec2 q = abs(mat2(c, s, -s, c) * p);
          float rays = exp(-q.x * 26.0) * exp(-q.y * 3.6) + exp(-q.y * 26.0) * exp(-q.x * 3.6);
          float core = exp(-d * d * 42.0) * 2.2 + exp(-d * d * 7.0) * 0.16;
          float a = (core + rays) * vS * smoothstep(1.0, 0.7, d);
          gl_FragColor = vec4(vec3(1.0, 0.8, 0.46) * a * 2.4, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.object = new THREE.Points(geometry, material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 20;
  }

  add(position: THREE.Vector3, strength = 0): Glint {
    const glint = { position: position.clone(), strength: 0, target: strength };
    this.items.push(glint);
    return glint;
  }

  update(dt: number, pixelHeight: number): void {
    (this.object.material as THREE.ShaderMaterial).uniforms.uHeight.value = pixelHeight;
    const n = Math.min(this.max, this.items.length);
    for (let i = 0; i < n; i++) {
      const g = this.items[i];
      g.strength = damp(g.strength, g.target, 3, dt);
      this.positions.setXYZ(i, g.position.x, g.position.y, g.position.z);
      this.strengths.setX(i, g.strength);
    }
    this.object.geometry.setDrawRange(0, n);
    this.positions.needsUpdate = this.strengths.needsUpdate = true;
  }
}
