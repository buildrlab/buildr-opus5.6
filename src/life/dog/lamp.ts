/** A little brass lamp on the back of his collar, so that he can be followed through the dark. */
import * as THREE from 'three';
import type { GameState } from '../../core/types';
import type { FurUniforms } from '../fur';
import { clamp, damp, smooth } from '../rig';
import { settle } from '../steady';

const glass = new THREE.Color(1.0, 0.66, 0.27);

/** How much a lamp is wanted: at night, and under a storm. */
function gloom(st: GameState): number {
  const t = ((st.dayTime % 1) + 1) % 1;
  const day = smooth(0.23, 0.31, t) * smooth(0.78, 0.71, t);
  return Math.max(1 - day, smooth(0.4, 0.8, st.storm) * 0.85);
}

export class CollarLamp {
  readonly object = new THREE.Group();
  private bead: THREE.MeshBasicMaterial;
  private halo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private trash: { dispose(): void }[] = [];
  private glow = 0;
  private time = 0;

  constructor(private fur: FurUniforms) {
    const keep = <T extends { dispose(): void }>(t: T) => (this.trash.push(t), t);
    const brass = keep(settle(new THREE.MeshStandardMaterial({ color: 0xd7a84a, roughness: 0.3, metalness: 0.65 })));
    const V = (x: number, y: number) => new THREE.Vector2(x, y);
    // A bell for a roof, a foot, and a ring to hang it by.
    const roof = [V(0.0225, 0.013), V(0.0205, 0.0165), V(0.014, 0.023), V(0.0095, 0.031), V(0.004, 0.034), V(0, 0.0345)];
    const foot = [V(0, -0.02), V(0.0195, -0.02), V(0.0205, -0.016), V(0.015, -0.012), V(0, -0.012)];
    this.object.add(
      new THREE.Mesh(keep(new THREE.LatheGeometry(roof, 14)), brass),
      new THREE.Mesh(keep(new THREE.LatheGeometry(foot, 14)), brass),
    );
    const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(0.0075, 0.0018, 6, 14)), brass);
    ring.position.y = 0.041;
    this.object.add(ring);
    const bar = keep(new THREE.CylinderGeometry(0.0014, 0.0014, 0.028, 5));
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(bar, brass);
      const a = (i + 0.5) * (Math.PI / 2);
      m.position.set(Math.sin(a) * 0.0165, 0, Math.cos(a) * 0.0165);
      this.object.add(m);
    }
    this.bead = keep(new THREE.MeshBasicMaterial({ color: glass }));
    this.object.add(new THREE.Mesh(keep(new THREE.SphereGeometry(0.0125, 12, 10)), this.bead));

    this.halo = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(2, 2)),
      keep(
        new THREE.ShaderMaterial({
          uniforms: { uGlow: { value: 0 } },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          // Never smaller on the screen than something you can pick out, however far ahead he is.
          vertexShader: `varying vec2 vAt; varying float vNear;
            void main() {
              vAt = position.xy;
              vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
              float far = max(0.0, -c.z);
              // Close to, the lamp itself is there to see.
              vNear = mix(0.3, 1.0, smoothstep(3.0, 14.0, far));
              c.xy += vAt * (0.27 + 0.05 * min(far, 60.0));
              c.z += min(0.15, far * 0.1);
              gl_Position = projectionMatrix * c;
            }`,
          fragmentShader: `varying vec2 vAt; varying float vNear; uniform float uGlow;
            void main() {
              float d = length(vAt);
              float g = pow(max(0.0, 1.0 - d), 3.0) * 0.5 + exp(-d * d * 90.0) * 1.1;
              gl_FragColor = vec4(vec3(1.0, 0.58, 0.2) * g * uGlow * vNear, 1.0);
            }`,
        }),
      ),
    );
    this.halo.frustumCulled = false;
    this.halo.renderOrder = 12;
    this.object.add(this.halo);
  }

  /** `bright` is how much light there is about him already, 0..1. */
  update(dt: number, st: GameState, bright = 0) {
    this.time += dt;
    this.glow = damp(this.glow, gloom(st) * (1 - 0.6 * bright), 1.2, dt);
    const g = this.glow < 0.01 ? 0 : clamp(this.glow) * (0.95 + 0.05 * Math.sin(this.time * 11) * Math.sin(this.time * 4.3));
    this.bead.color.copy(glass).multiplyScalar(0.35 + 3.2 * g);
    this.halo.visible = g > 0;
    this.halo.material.uniforms.uGlow.value = g;
    const lamp = this.fur.uLamp.value;
    this.object.updateWorldMatrix(true, false);
    const e = this.object.matrixWorld.elements;
    lamp.set(e[12], e[13], e[14], g);
  }

  dispose() {
    for (const t of this.trash) t.dispose();
  }
}
