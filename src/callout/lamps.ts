/** Lights seen a long way off over the water at night: flares and what falls from them, jackets a lamp has just swept, and the light on the pier. */
import * as THREE from 'three';
import type { SharedUniforms } from '../core/types';

const SPARKS = 90;

export interface Lamp { at: THREE.Vector3; color: THREE.Color; size: number; strength: number }

export class Lamps {
  readonly object: THREE.Points;
  readonly list: Lamp[];
  private position: THREE.BufferAttribute;
  private color: THREE.BufferAttribute;
  private size: THREE.BufferAttribute;
  private sparks = Array.from({ length: SPARKS }, () => ({ at: new THREE.Vector3(), v: new THREE.Vector3(), left: 0, life: 1, size: 1 }));
  private next = 0;
  private uniforms;

  constructor(uniforms: SharedUniforms, lamps: number) {
    const n = lamps + SPARKS;
    this.list = Array.from({ length: lamps }, () => ({ at: new THREE.Vector3(), color: new THREE.Color(1, 1, 1), size: 1, strength: 0 }));
    const g = new THREE.BufferGeometry();
    const attribute = (name: string, each: number) => {
      const a = new THREE.BufferAttribute(new Float32Array(n * each), each).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.position = attribute('position', 3);
    this.color = attribute('aColor', 3);
    this.size = attribute('aSize', 1);
    this.uniforms = { uTime: uniforms.uTime, uHeight: { value: 720 } };
    this.object = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aSize; uniform float uHeight; varying vec3 vColor;
        void main() {
          vec4 v = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * v;
          // Stood a little nearer than it is, or the ground in front of a lamp cuts the glow off in a straight line.
          vec4 near = projectionMatrix * vec4(v.xy, v.z + min(aSize * 0.6, -v.z * 0.4), 1.0);
          gl_Position.z = near.z / near.w * gl_Position.w;
          float px = aSize * projectionMatrix[1][1] * uHeight * 0.5 / max(0.5, -v.z);
          vColor = aColor;
          gl_PointSize = aSize > 0.0 ? clamp(px, uHeight * 0.012, uHeight * 0.6) : 0.0;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord * 2.0 - 1.0);
          float a = exp(-d * d * 60.0) * 2.4 + exp(-d * d * 9.0) * 0.42 + exp(-d * 3.4) * 0.12;
          gl_FragColor = vec4(vColor * a * smoothstep(1.0, 0.6, d), 1.0);
        }`,
    }));
    this.object.frustumCulled = false;
    this.object.renderOrder = 21;
  }

  /** A red spark off a flare. */
  spark(at: THREE.Vector3, spread: number, life: number, size: number): void {
    const s = this.sparks[this.next];
    this.next = (this.next + 1) % SPARKS;
    s.at.copy(at);
    s.v.set((Math.random() - 0.5) * spread, (Math.random() - 0.7) * spread, (Math.random() - 0.5) * spread);
    s.left = s.life = life;
    s.size = size;
  }

  clear(): void {
    for (const s of this.sparks) s.left = 0;
    for (const l of this.list) l.strength = 0;
  }

  update(dt: number, height: number, wind: THREE.Vector3): void {
    this.uniforms.uHeight.value = height;
    this.list.forEach((l, i) => {
      this.position.setXYZ(i, l.at.x, l.at.y, l.at.z);
      this.color.setXYZ(i, l.color.r * l.strength, l.color.g * l.strength, l.color.b * l.strength);
      this.size.setX(i, l.strength > 0.004 ? l.size : 0);
    });
    this.sparks.forEach((s, k) => {
      const i = this.list.length + k;
      if (s.left > 0) {
        s.left -= dt;
        s.v.y -= 2.2 * dt;
        s.v.x += wind.x * 1.5 * dt;
        s.v.z += wind.z * 1.5 * dt;
        s.at.addScaledVector(s.v, dt);
      }
      const f = Math.max(0, s.left / s.life);
      this.position.setXYZ(i, s.at.x, s.at.y, s.at.z);
      this.color.setXYZ(i, f, 0.2 * f * f, 0.1 * f * f);
      this.size.setX(i, f > 0 ? s.size : 0);
    });
    this.position.needsUpdate = this.color.needsUpdate = this.size.needsUpdate = true;
  }

  dispose(): void {
    this.object.geometry.dispose();
    (this.object.material as THREE.Material).dispose();
  }
}
