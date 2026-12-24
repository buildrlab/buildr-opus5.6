/**
 * The soft dark patch where something touches the ground. The sun's shadow starts a
 * few centimetres late, which leaves anything as small as a hare looking as if it hovers.
 */
import * as THREE from 'three';
import type { World } from '../core/types';
import { clamp } from './rig';

const MAX = 72;
const REACH = 26;
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const turn = new THREE.Quaternion();
const n = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const s = new THREE.Vector3();
const p = new THREE.Vector3();

export class Shades {
  readonly mesh: THREE.InstancedMesh;
  private dark: THREE.InstancedBufferAttribute;
  private i = 0;
  constructor(private world: World) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.dark = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aDark', this.dark);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      vertexShader: `attribute float aDark; varying vec2 vAt; varying float vDark;
        void main() { vAt = position.xz; vDark = aDark; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vAt; varying float vDark;
        void main() { float r = clamp(1.0 - dot(vAt, vAt), 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, r * sqrt(r) * vDark); }`,
    });
    this.mesh = new THREE.InstancedMesh(g, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = 'shades';
  }
  begin() {
    this.i = 0;
  }
  /** `floor` is what it stands on, `lift` how far above that it is; both in metres. */
  put(eye: THREE.Vector3, x: number, floor: number, z: number, yaw: number, wide: number, long: number, dark: number, lift = 0) {
    if (this.i >= MAX) return;
    const d = Math.hypot(eye.x - x, eye.y - floor, eye.z - z);
    const k = dark * clamp((REACH - d) / 8) * clamp(1 - lift / (0.5 * (wide + long) + 0.1));
    if (k < 0.02) return;
    const h = this.world.heightAt;
    const g = h(x, z);
    if (Math.abs(g - floor) < 0.12) n.set(h(x - 0.2, z) - h(x + 0.2, z), 0.4, h(x, z - 0.2) - h(x, z + 0.2)).normalize();
    else n.copy(up);
    q.setFromUnitVectors(up, n).multiply(turn.setFromAxisAngle(up, yaw));
    const grow = 1 + lift * 1.5;
    this.mesh.setMatrixAt(this.i, m.compose(p.set(x, floor + 0.02, z), q, s.set(wide * grow, 1, long * grow)));
    this.dark.setX(this.i++, k);
  }
  end() {
    this.mesh.count = this.i;
    this.mesh.visible = this.i > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.dark.needsUpdate = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
