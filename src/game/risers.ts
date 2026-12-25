import * as THREE from 'three';
import { damp } from '../core/math';
import type { SharedUniforms } from '../core/types';

/** How far up a riser carries the wing, and how wide it is. */
export const RISE = 46;
const REACH = 6;
const RIBBONS = 72;
const STEPS = 24;
const PETALS = 260;

interface Riser {
  base: THREE.Vector3;
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  petals: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  on: number;
}

/** Columns of rising wind, drawn as pale ribbons winding upwards with petals off the heather. Step in and ride. */
export class Risers {
  readonly object = new THREE.Group();
  readonly items: Riser[] = [];
  awake = false;
  /** On the wing the ribbons are what she steers by. On foot the petals are enough, and the ribbons only a hint in the air. */
  flying = false;
  private seen = 0.2;
  /** Out of sight while a scene plays on the summit. */
  hidden = false;

  constructor(spots: THREE.Vector3[], uniforms: SharedUniforms, rand: () => number) {
    const geometry = ribbons(rand);
    const loose = petals(rand);
    for (const base of spots) {
      const mesh = new THREE.Mesh(geometry, material(uniforms));
      mesh.position.copy(base);
      mesh.frustumCulled = false;
      mesh.renderOrder = 19;
      mesh.visible = false;
      const blown = new THREE.Points(loose, petalMaterial(uniforms));
      blown.position.copy(base);
      blown.frustumCulled = false;
      blown.renderOrder = 20;
      blown.visible = false;
      this.object.add(mesh, blown);
      this.items.push({ base: base.clone(), mesh, petals: blown, on: 0 });
    }
  }

  update(dt: number): void {
    this.seen = damp(this.seen, this.flying ? 1 : 0.2, 2.2, dt);
    for (const r of this.items) {
      r.on = damp(r.on, this.awake && !this.hidden ? 1 : 0, this.hidden ? 3 : 0.8, dt);
      r.mesh.visible = r.petals.visible = r.on > 0.01;
      r.petals.material.uniforms.uOn.value = r.on;
      r.mesh.material.uniforms.uOn.value = r.on * this.seen;
    }
  }

  /** The height a riser would lift someone at this place to, or null outside them all. */
  topAt(p: THREE.Vector3): number | null {
    if (!this.awake) return null;
    for (const { base } of this.items) {
      const top = base.y + RISE;
      if (Math.hypot(p.x - base.x, p.z - base.z) < REACH && p.y > base.y - 3 && p.y < top - 8) return top;
    }
    return null;
  }
}

function ribbons(rand: () => number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  const strip: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= STEPS; i++) {
    strip.push(i / STEPS, -1, 0, i / STEPS, 1, 0);
    if (i < STEPS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(strip, 3));
  g.setIndex(index);
  const seeds = new Float32Array(RIBBONS * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  g.instanceCount = RIBBONS;
  return g;
}

function material(uniforms: SharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: uniforms.uTime, uOn: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform float uTime; uniform float uOn;
      varying float vAlong; varying float vAcross; varying float vA;
      vec3 path(float h) {
        float k = h / ${RISE.toFixed(1)};
        float r = mix(1.6, 5.2, sqrt(aSeed.x)) * (0.55 + 0.75 * k);
        float a = aSeed.y * 6.2832 + uTime * 0.7 + h * (0.2 + 0.1 * aSeed.w) + 0.35 * sin(h * 0.31 + aSeed.x * 9.0);
        return vec3(cos(a) * r, h, sin(a) * r);
      }
      void main() {
        float t = fract(aSeed.z + uTime * (0.11 + 0.08 * aSeed.w));
        float tail = mix(5.0, 13.0, aSeed.x);
        float h = t * ${(RISE + 4).toFixed(1)} - position.x * tail;
        vec4 a = modelViewMatrix * vec4(path(h), 1.0);
        vec4 b = modelViewMatrix * vec4(path(h + 0.3), 1.0);
        vec2 dir = normalize(b.xy - a.xy + vec2(1e-4, 0.0));
        float wide = clamp(-a.z * 0.0045, 0.02, 0.05 + 0.07 * aSeed.w * aSeed.w + max(0.0, -a.z - 40.0) * 0.0045) * (0.25 + 0.75 * sin(3.1416 * clamp(position.x, 0.02, 0.98)));
        a.xy += vec2(-dir.y, dir.x) * wide * position.y;
        gl_Position = projectionMatrix * a;
        vAlong = position.x;
        vAcross = position.y;
        // In at the ground, out at the top, and never across the lens.
        vA = uOn * smoothstep(-1.0, 3.0, h) * smoothstep(1.0, 0.72, t) * smoothstep(4.0, 13.0, -a.z)
          * mix(0.85, 0.38, smoothstep(12.0, 80.0, -a.z)) * mix(1.0, 0.3, smoothstep(70.0, 200.0, -a.z)); // from far off, one soft column
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlong; varying float vAcross; varying float vA;
      void main() {
        float a = clamp(vA * (1.0 - vAcross * vAcross) * sin(3.1416 * clamp(vAlong, 0.0, 1.0)), 0.0, 1.0) * 0.5;
        gl_FragColor = vec4(1.0, 0.93, 0.8, a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}

/** Heather and whitethorn, carried round and up. */
function petals(rand: () => number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const seeds = new Float32Array(PETALS * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PETALS * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  return g;
}

function petalMaterial(uniforms: SharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: uniforms.uTime, uOn: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform float uTime; uniform float uOn;
      varying vec3 vCol; varying float vA; varying vec2 vTurn;
      void main() {
        float t = fract(aSeed.z + uTime * (0.045 + 0.05 * aSeed.w));
        float h = t * ${(RISE + 6).toFixed(1)};
        float r = mix(0.8, 6.0, sqrt(aSeed.x)) * (0.5 + 0.85 * t) + 0.5 * sin(uTime * 1.3 + aSeed.y * 40.0);
        float a = aSeed.y * 6.2832 + uTime * (0.9 + 0.5 * aSeed.w) + h * 0.16;
        vec4 p = modelViewMatrix * vec4(cos(a) * r, h + 0.3 * sin(uTime * 2.1 + aSeed.x * 30.0), sin(a) * r, 1.0);
        gl_Position = projectionMatrix * p;
        // It tumbles, so it is broad one moment and an edge the next.
        float spin = uTime * (2.0 + 3.0 * aSeed.w) + aSeed.z * 20.0;
        vTurn = vec2(cos(spin * 0.7), sin(spin * 0.7));
        gl_PointSize = clamp((0.10 + 0.10 * aSeed.w) * projectionMatrix[1][1] * 420.0 / -p.z, 1.6, 26.0);
        vCol = mix(vec3(0.62, 0.22, 0.50), vec3(1.0, 0.92, 0.88), step(0.55, aSeed.w)) * (0.75 + 0.35 * sin(spin));
        vA = uOn * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.8, t) * smoothstep(1.5, 5.0, -p.z) * mix(1.0, 0.5, smoothstep(60.0, 260.0, -p.z));
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vA; varying vec2 vTurn;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        q = vec2(q.x * vTurn.x - q.y * vTurn.y, q.x * vTurn.y + q.y * vTurn.x);
        q.y *= 1.9;
        float a = smoothstep(1.0, 0.7, length(q)) * vA;
        if (a < 0.02) discard;
        gl_FragColor = vec4(vCol, a);
      }`,
    transparent: true, depthWrite: false,
  });
}
