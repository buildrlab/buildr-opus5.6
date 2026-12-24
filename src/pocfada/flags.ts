/** Poles with pennants on little cairns, tall enough to be seen from the last one. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLOTH as WAVE, CLOTH_FACE } from '../core/cloth';
import type { Collider, SharedUniforms, World } from '../core/types';
import { fieldstone, stone } from '../game/stone';
import type { Course } from './course';

const TALL = 5.6;
const CLOTH: [number, number] = [2, 1.15];

export class Flags {
  readonly object = new THREE.Group();
  readonly colliders: Collider[] = [];
  /** The one she is making for, which flies bigger and brighter than the rest. */
  next = 1;
  private cloths: THREE.InstancedMesh;
  private poles: THREE.InstancedMesh;
  private stones: THREE.Mesh;
  private glow: THREE.InstancedBufferAttribute;
  private places: THREE.Vector3[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();

  constructor(
    course: Course,
    world: World,
    private uniforms: SharedUniforms,
  ) {
    const n = course.flags.length;
    const rocks: THREE.BufferGeometry[] = [];
    course.flags.forEach((f, i) => {
      // The first stands off to one side of the ball.
      const to = course.flags[i + 1] ?? course.flags[i - 1];
      const a = Math.atan2(to.x - f.x, to.z - f.z);
      const side = i ? 0 : 3.4;
      const x = f.x - Math.cos(a) * side;
      const z = f.z + Math.sin(a) * side;
      const y = world.heightAt(x, z);
      this.places.push(new THREE.Vector3(x, y, z));
      for (let k = 0; k < 9; k++) {
        const b = k * 2.4 + i;
        const top = k > 6;
        const r = (top ? 0.2 : 0.29) + 0.05 * Math.sin(k * 5 + i);
        const d = top ? 0.1 : 0.38;
        const g = stone(r, k + i * 9, 2);
        g.rotateY(b)
          .translate(x + Math.sin(b) * d, y + (top ? 0.42 : 0.12), z + Math.cos(b) * d);
        rocks.push(g);
      }
      this.colliders.push({ kind: 'cylinder', x, z, r: 0.5, y0: y - 1, y1: y + 0.55 });
    });
    this.stones = new THREE.Mesh(
      mergeGeometries(rocks),
      fieldstone(0x9b968a),
    );
    rocks.forEach((g) => g.dispose());
    this.stones.castShadow = this.stones.receiveShadow = true;
    this.poles = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.035, 0.05, TALL, 8).translate(0, TALL / 2, 0),
      new THREE.MeshStandardMaterial({ color: 0xf1ede1, roughness: 0.6 }),
      n,
    );
    this.poles.castShadow = true;

    const g = new THREE.PlaneGeometry(1, 1, 26, 10).translate(0.5, 0, 0);
    this.glow = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    g.setAttribute('aGlow', this.glow);
    const cloth = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
    cloth.onBeforeCompile = (s) => {
      s.uniforms.uTime = uniforms.uTime;
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float aGlow; uniform float uTime; varying vec2 vCloth; varying float vGlow;' + WAVE,
        )
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
          vec2 size = vec2(${CLOTH[0].toFixed(2)}, ${CLOTH[1].toFixed(2)});
          vec2 hung = position.xy * size;
          hung.y *= 1.0 - 0.72 * position.x;
          float beat = uTime * 7.0 + float(gl_InstanceID) * 2.0;
          // Made in metres, then put back in the flat square it is scaled up from.
          vec3 objectNormal = facing(hung, beat, 0.7) * vec3(size, 1.4);`,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `vCloth = position.xy; vGlow = aGlow;
          vec3 transformed = position;
          transformed.y *= 1.0 - 0.72 * position.x;
          transformed.z += billow(hung, beat, 0.7) / 1.4;
          transformed.y += sin(position.x * 5.0 - beat) * 0.03 * position.x - 0.10 * position.x * position.x;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vCloth; varying float vGlow;')
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          vec3 dye = mix(vec3(0.55, 0.05, 0.05), vec3(0.93, 0.88, 0.76), smoothstep(0.004, -0.004, abs(vCloth.y) - 0.17));
          diffuseColor.rgb = mix(dye * 0.8, dye, vGlow);
          { float u = vCloth.x, h = vCloth.y + 0.5; ${CLOTH_FACE} }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * 0.14;',
        );
    };
    cloth.customProgramCacheKey = () => 'pocfada-flag';
    this.cloths = new THREE.InstancedMesh(g, cloth, n);
    this.cloths.frustumCulled = this.poles.frustumCulled = false;
    this.object.add(this.stones, this.poles, this.cloths);
  }

  /** `eye` lets the next one stay big enough to see from far off. */
  update(playing: boolean, eye: THREE.Vector3 | null): void {
    const { m, q, s } = this;
    const { x, z } = this.uniforms.uWind.value;
    const way = Math.hypot(x, z) > 0.01 ? Math.atan2(-z, x) : 0.4;
    this.places.forEach((p, i) => {
      const on = playing && i === this.next;
      const far = on && eye ? Math.max(1, Math.min(2.4, eye.distanceTo(p) / 55)) : 1;
      this.poles.setMatrixAt(i, m.makeScale(far, 1 + (far - 1) * 0.35, far).setPosition(p));
      q.setFromAxisAngle(UP, way);
      s.set(CLOTH[0] * far, CLOTH[1] * far, 1.4 * far);
      this.cloths.setMatrixAt(i, m.compose(V.set(p.x, p.y + TALL * (1 + (far - 1) * 0.35) - 0.62 * far, p.z), q, s));
      this.glow.setX(i, on || !playing ? 1 : 0);
    });
    this.poles.instanceMatrix.needsUpdate = this.cloths.instanceMatrix.needsUpdate = this.glow.needsUpdate = true;
  }

  dispose(): void {
    for (const o of [this.stones, this.poles, this.cloths]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    this.poles.dispose();
    this.cloths.dispose();
  }
}
const UP = new THREE.Vector3(0, 1, 0);
const V = new THREE.Vector3();
