/** A little brass lamp hung from his neckerchief, under his chin, so that he can be followed through the dark. */
import * as THREE from 'three';
import type { GameState } from '../../core/types';
import type { FurUniforms } from '../fur';
import { Spring, clamp, damp, smooth } from '../rig';
import { settle } from '../steady';

const glass = new THREE.Color(1.0, 0.66, 0.27);

/** How much a lamp is wanted: at night, and under a storm. */
function gloom(st: GameState): number {
  const t = ((st.dayTime % 1) + 1) % 1;
  const day = smooth(0.23, 0.31, t) * smooth(0.78, 0.71, t);
  return Math.max(1 - day, smooth(0.4, 0.8, st.storm) * 0.85);
}

/** How far off the cloth beneath it leans at the least. */
const REST = 0.08;
const down = new THREE.Vector3();
const turn = new THREE.Quaternion();

export class CollarLamp {
  /** Its middle is where it hangs from. */
  readonly object = new THREE.Group();
  private body = new THREE.Group();
  private swingX = new Spring(0, 2.1, 0.16);
  private swingZ = new Spring(0, 2.1, 0.16);
  private bead: THREE.MeshBasicMaterial;
  private halo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private trash: { dispose(): void }[] = [];
  private glow = 0;
  private time = 0;

  constructor(private fur: FurUniforms) {
    const keep = <T extends { dispose(): void }>(t: T) => (this.trash.push(t), t);
    const brass = keep(
      settle(
        new THREE.MeshStandardMaterial({
          color: 0xd7a84a,
          roughness: 0.3,
          metalness: 0.65,
        }),
      ),
    );
    const V = (x: number, y: number) => new THREE.Vector2(x, y);
    // A bell for a roof, a foot, and a ring to hang it by.
    const roof = [V(0.0225, 0.013), V(0.0205, 0.0165), V(0.014, 0.023), V(0.0095, 0.031), V(0.004, 0.034), V(0, 0.0345)];
    const foot = [V(0, -0.02), V(0.0195, -0.02), V(0.0205, -0.016), V(0.015, -0.012), V(0, -0.012)];
    this.body.add(
      new THREE.Mesh(keep(new THREE.LatheGeometry(roof, 14)), brass),
      new THREE.Mesh(keep(new THREE.LatheGeometry(foot, 14)), brass),
    );
    const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(0.0075, 0.0018, 6, 14)), brass);
    ring.position.y = 0.041;
    this.body.add(ring);
    const bar = keep(new THREE.CylinderGeometry(0.0014, 0.0014, 0.028, 5));
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(bar, brass);
      const a = (i + 0.5) * (Math.PI / 2);
      m.position.set(Math.sin(a) * 0.0165, 0, Math.cos(a) * 0.0165);
      this.body.add(m);
    }
    this.bead = keep(new THREE.MeshBasicMaterial({ color: glass }));
    this.body.add(new THREE.Mesh(keep(new THREE.SphereGeometry(0.0125, 12, 10)), this.bead));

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
              // It hangs on his chest, and still has to be seen from behind him.
              c.z += min(0.15, far * 0.1) + 0.7 * smoothstep(2.5, 7.0, far);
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
    this.body.position.y = -0.0485;
    this.object.add(this.body);
    this.body.add(this.halo);
  }

  /**
   * Lets it hang. `holder` is the bone it is tied to, `acc` how the head is being thrown about, in m/s², and `out`
   * points away from the bib it lies on, in the world: it can swing off the cloth but not through it.
   */
  hang(dt: number, holder: THREE.Object3D, acc: THREE.Vector3, out: THREE.Vector3): void {
    // Thrown about by his head, but never over the top.
    down.copy(acc).multiplyScalar(-0.3).clampLength(0, 7).y -= 9.8;
    down.normalize();
    const into = REST - down.dot(out);
    if (into > 0) down.addScaledVector(out, into).normalize();
    down.applyQuaternion(holder.getWorldQuaternion(turn).invert());
    // Two small angles about where it hangs in the bone's space.
    const nod = Math.atan2(-down.z, -down.y);
    // The short way round, for when he rolls on his back.
    const x = this.swingX.step(nod + Math.round((this.swingX.x - nod) / (Math.PI * 2)) * Math.PI * 2, dt);
    const z = this.swingZ.step(Math.atan2(down.x, Math.hypot(down.y, down.z)), dt);
    this.object.rotation.set(x, 0, z);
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
    this.body.updateWorldMatrix(true, false);
    const e = this.body.matrixWorld.elements;
    lamp.set(e[12], e[13], e[14], g);
  }

  dispose() {
    for (const t of this.trash) t.dispose();
  }
}
