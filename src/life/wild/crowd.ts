/**
 * Many small skeletons in one draw call. Bone matrices for every animal go into
 * a texture that the vertex shader reads, so a flock of sheep costs the same
 * number of draw calls as one sheep.
 */
import * as THREE from 'three';
import type { BoneDef } from '../rig';
import { steady } from '../steady';

const head = `
attribute vec4 skinIndex;
attribute vec4 skinWeight;
uniform highp sampler2D uBones;
mat4 boneAt(float b) {
  int x = int(b + 0.5) * 3;
  vec4 r0 = texelFetch(uBones, ivec2(x, gl_InstanceID), 0);
  vec4 r1 = texelFetch(uBones, ivec2(x + 1, gl_InstanceID), 0);
  vec4 r2 = texelFetch(uBones, ivec2(x + 2, gl_InstanceID), 0);
  return transpose(mat4(r0, r1, r2, vec4(0.0, 0.0, 0.0, 1.0)));
}
mat4 crowdMatrix() {
  return boneAt(skinIndex.x) * skinWeight.x + boneAt(skinIndex.y) * skinWeight.y
    + boneAt(skinIndex.z) * skinWeight.z + boneAt(skinIndex.w) * skinWeight.w;
}
`;

/** Metres within which animals cast shadows. */
const NEAR = 24;

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const p = new THREE.Vector3();
const s = new THREE.Vector3();

export class Crowd {
  readonly mesh: THREE.Mesh;
  /** Euler angles of every bone of the animal being posed, x y z per bone. */
  readonly rot: Float32Array;
  /** Extra offset of every bone from its resting place. */
  readonly off: Float32Array;
  private world: THREE.Matrix4[];
  private data: Float32Array;
  private tex: THREE.DataTexture;
  private bones: number;
  private parent: number[];
  private rest: THREE.Vector3[];
  private geo: THREE.InstancedBufferGeometry;
  private depth: THREE.MeshDepthMaterial;
  /** Light from a bright sky catching wet edges. */
  readonly glow = { value: new THREE.Color(0, 0, 0) };
  count = 0;
  private close = 0;
  private frustum = new THREE.Frustum();
  private ball = new THREE.Sphere();

  private eye = new THREE.Vector3();
  constructor(
    defs: BoneDef[],
    base: THREE.BufferGeometry,
    private mat: THREE.MeshStandardMaterial,
    readonly max: number,
    shadow: boolean,
  ) {
    this.bones = defs.length;
    const names = defs.map((d) => d.name);
    this.parent = defs.map((d) => (d.parent === null ? -1 : names.indexOf(d.parent)));
    this.rest = defs.map((d) => new THREE.Vector3(...d.at));
    this.rot = new Float32Array(this.bones * 3);
    this.off = new Float32Array(this.bones * 3);
    this.world = defs.map(() => new THREE.Matrix4());
    this.data = new Float32Array(this.bones * 3 * 4 * max);
    this.tex = new THREE.DataTexture(this.data, this.bones * 3, max, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    const g = new THREE.InstancedBufferGeometry();
    for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k] as THREE.BufferAttribute);
    g.setIndex(base.index);
    g.instanceCount = 0;
    this.geo = g;
    const patch = (sh: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }) => {
      sh.fragmentShader = steady(sh.fragmentShader);
      sh.uniforms.uBones = { value: this.tex };
      sh.uniforms.uGlow = this.glow;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uGlow;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            float edge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
            float above = 0.35 + 0.65 * clamp(inverseTransformDirection(normal, viewMatrix).y * 0.5 + 0.5, 0.0, 1.0);
            totalEmissiveRadiance += uGlow * (diffuseColor.rgb * 0.4 + edge * edge * edge) * above;
          }`,
        );
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + head)
        .replace('#include <beginnormal_vertex>', 'mat4 cm = crowdMatrix(); vec3 objectNormal = mat3(cm) * normal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = (crowdMatrix() * vec4(position, 1.0)).xyz;');
    };
    mat.customProgramCacheKey = () => 'crowd';
    mat.onBeforeCompile = patch;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = shadow;
    this.mesh.castShadow = shadow;
    this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    this.depth.customProgramCacheKey = () => 'crowd-depth';
    this.depth.onBeforeCompile = patch;
    this.mesh.customDepthMaterial = this.depth;
    this.mesh.onBeforeShadow = () => (g.instanceCount = this.close);
    this.mesh.onAfterShadow = () => (g.instanceCount = this.count);
  }

  /** Is it worth drawing? Near animals always are, for their shadows. */
  seen(camera: THREE.Camera, at: THREE.Vector3, r: number): boolean {
    this.ball.center.copy(at);
    this.ball.radius = r;
    return at.distanceToSquared(camera.position) < NEAR * NEAR || this.frustum.intersectsSphere(this.ball);
  }
  begin(camera: THREE.Camera) {
    this.eye = camera.position;
    this.frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.close = 0;
    this.count = 0;
  }
  /** Add the animal described by `rot` and `off`, standing at `at`. */
  add(at: THREE.Vector3, yaw: number, pitch: number, roll: number, size: number) {
    if (this.count >= this.max) return;
    if (this.count === 0) (this.mesh.userData.at ??= new THREE.Vector3()).copy(at);
    const { rot, off, world, rest, parent, data } = this;
    const row = this.bones * 12;
    let o = this.count * row;
    if (at.distanceToSquared(this.eye) < NEAR * NEAR) {
      // Near ones go first, so the shadow pass can stop after them.
      data.copyWithin(o, this.close * row, this.close * row + row);
      o = this.close++ * row;
    }
    for (let b = 0; b < this.bones; b++) {
      const k = b * 3;
      e.set(rot[k], rot[k + 1], rot[k + 2], 'YXZ');
      q.setFromEuler(e);
      p.copy(rest[b]);
      if (parent[b] >= 0) p.sub(rest[parent[b]]);
      p.x += off[k];
      p.y += off[k + 1];
      p.z += off[k + 2];
      m.compose(p, q, s.setScalar(1));
      if (parent[b] >= 0) world[b].multiplyMatrices(world[parent[b]], m);
      else {
        e.set(-pitch, yaw, -roll, 'YXZ');
        world[b].compose(at, q.setFromEuler(e), s.setScalar(size)).multiply(m);
      }
    }
    for (let b = 0; b < this.bones; b++) {
      // Bones rest unrotated, so undoing the rest pose is only a shift.
      const w = world[b].elements;
      const r = rest[b];
      const tx = w[12] - (w[0] * r.x + w[4] * r.y + w[8] * r.z);
      const ty = w[13] - (w[1] * r.x + w[5] * r.y + w[9] * r.z);
      const tz = w[14] - (w[2] * r.x + w[6] * r.y + w[10] * r.z);
      data[o++] = w[0];
      data[o++] = w[4];
      data[o++] = w[8];
      data[o++] = tx;
      data[o++] = w[1];
      data[o++] = w[5];
      data[o++] = w[9];
      data[o++] = ty;
      data[o++] = w[2];
      data[o++] = w[6];
      data[o++] = w[10];
      data[o++] = tz;
    }
    this.count++;
  }
  end() {
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count > 0) this.tex.needsUpdate = true;
  }
  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.depth.dispose();
    this.tex.dispose();
  }
}
