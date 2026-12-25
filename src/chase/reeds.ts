/** Clumps of long grass by her way, waist high, thick enough to lie low in: where they grow, and how they look. */
import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import type { Clump, Ground, Point } from './hunt';

const BLADES = 900;
const HIGH = 1.18;

/** Somewhere to hide every so often, on one side of the way and then the other. */
export function clumps(route: Point[], ground: Ground, rng: () => number, soft: (x: number, z: number) => boolean): Clump[] {
  const out: Clump[] = [];
  let side = rng() < 0.5 ? 1 : -1;
  let gone = 12;
  for (let i = 2; i < route.length - 2; i++) {
    gone += Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z);
    if (gone < 15) continue;
    const dx = route[i + 2].x - route[i - 2].x;
    const dz = route[i + 2].z - route[i - 2].z;
    const d = Math.hypot(dx, dz) || 1;
    const r = 2.3 + rng() * 0.9;
    for (const s of [side, -side]) {
      let fits = false;
      for (const off of [r + 1.3, r + 3.5, r + 6]) {
        const x = route[i].x - (dz / d) * s * off;
        const z = route[i].z + (dx / d) * s * off;
        if (!grows(x, z, r, ground, soft) || out.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r + 2)) continue;
        out.push({ x, z, r });
        fits = true;
        break;
      }
      if (!fits) continue;
      side = -s;
      gone = 0;
      break;
    }
  }
  return out;
}

function grows(x: number, z: number, r: number, ground: Ground, soft: (x: number, z: number) => boolean): boolean {
  const h = ground.heightAt(x, z);
  if (h < ground.sea + 0.9 || !soft(x, z)) return false;
  for (let a = 0; a < 6; a++) {
    const px = x + Math.sin(a * 1.047) * r;
    const pz = z + Math.cos(a * 1.047) * r;
    if (Math.abs(ground.heightAt(px, pz) - h) > r * 0.55 || ground.roof(px, pz) > h + 0.3 || !soft(px, pz)) return false;
  }
  return ground.roof(x, z) < h + 0.3;
}

export class Reeds {
  readonly object = new THREE.Group();
  private uTime = { value: 0 };
  private uHer = { value: new THREE.Vector4(0, 0, 0, 0) };
  private uGlow = { value: 0 };
  private geometry = blade();
  private material: THREE.MeshLambertMaterial;
  private meshes: THREE.InstancedMesh[] = [];

  constructor(list: Clump[], ground: Ground, rng: () => number, low: boolean) {
    this.material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: 0xffffff });
    this.material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: this.uTime, uHer: this.uHer, uGlow: this.uGlow });
      s.vertexShader = 'uniform float uTime; uniform vec4 uHer; varying float vUp;\n' + s.vertexShader;
      s.vertexShader = s.vertexShader.replace(
        '#include <project_vertex>',
        /* glsl */ `
        vUp = position.y;
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        vec4 wp = modelMatrix * mvPosition;
        float up = position.y * position.y;
        float w = sin(uTime * 1.7 + wp.x * 0.35 + wp.z * 0.28) + 0.5 * sin(uTime * 3.9 + wp.x * 1.3 - wp.z * 0.9);
        wp.xz += vec2(0.085, 0.06) * w * up;
        // It parts round her, and shakes where she goes.
        vec2 from = wp.xz - uHer.xz;
        float d = length(from);
        float k = (1.0 - smoothstep(0.15, 1.0, d)) * up;
        wp.xz += from / max(d, 0.05) * k * 0.4;
        wp.xz += vec2(sin(uTime * 21.0 + wp.z * 3.0), cos(uTime * 19.0 + wp.x * 3.0)) * 0.05 * uHer.w * (1.0 - smoothstep(0.4, 1.7, d)) * up;
        mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;`,
      );
      s.fragmentShader = 'uniform float uGlow; varying float vUp;\n' + s.fragmentShader;
      s.fragmentShader = s.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n  diffuseColor.rgb *= mix(0.35, 1.25, vUp);',
      );
      // At first the tips catch a little more of the moon than they should, so that they are found.
      s.fragmentShader = s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vec3(0.03, 0.04, 0.036) * smoothstep(0.35, 1.0, vUp) * (0.55 + uGlow);',
      );
    };
    const n = low ? BLADES / 2 : BLADES;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const colour = new THREE.Color();
    for (const c of list) {
      const count = Math.round((n * c.r * c.r) / 7);
      const mesh = new THREE.InstancedMesh(this.geometry, this.material, count);
      mesh.position.set(c.x, ground.heightAt(c.x, c.z), c.z);
      for (let i = 0; i < count; i++) {
        const a = rng() * 6.2832;
        const out = Math.sqrt(rng());
        const x = Math.sin(a) * out * c.r;
        const z = Math.cos(a) * out * c.r;
        p.set(x, ground.heightAt(c.x + x, c.z + z) - mesh.position.y - 0.04, z);
        const tall = HIGH * (1 - 0.45 * out ** 5) * (0.8 + 0.4 * rng());
        s.set(1.1 + rng() * 0.7 + (low ? 0.9 : 0), tall, 1.1 + rng() * 0.7);
        mesh.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(up, rng() * 6.2832), s));
        mesh.setColorAt(i, colour.setHSL(0.13 + rng() * 0.08, 0.3 + rng() * 0.2, 0.15 + rng() * 0.13));
      }
      mesh.computeBoundingSphere();
      mesh.boundingSphere!.radius += 0.6;
      this.meshes.push(mesh);
      this.object.add(mesh);
    }
  }

  update(dt: number, time: number, x: number, z: number, speed: number, glow: number): void {
    this.uTime.value = time % 1000;
    this.uHer.value.set(x, 0, z, damp(this.uHer.value.w, clamp(speed / 2), 6, dt));
    this.uGlow.value = damp(this.uGlow.value, glow, 2, dt);
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const m of this.meshes) m.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Three leaning blades from one root, a metre high. */
function blade(): THREE.BufferGeometry {
  const at: number[] = [];
  const index: number[] = [];
  for (let b = 0; b < 3; b++) {
    const a = b * 2.1 + 0.4;
    const [fx, fz] = [Math.sin(a), Math.cos(a)];
    const o = at.length / 3;
    const w = 0.0115;
    const tall = 1 - b * 0.13;
    for (const [y, bend, wide] of [
      [0, 0.02, 1],
      [0.5, 0.07, 0.85],
    ]) {
      const x = fx * bend;
      const z = fz * bend;
      at.push(x - fz * w * wide, y * tall, z + fx * w * wide, x + fz * w * wide, y * tall, z - fx * w * wide);
    }
    at.push(fx * 0.22, tall, fz * 0.22);
    index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  // All facing the sky: one side of a blade as bright as the other.
  g.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      at.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  g.setIndex(index);
  return g;
}
