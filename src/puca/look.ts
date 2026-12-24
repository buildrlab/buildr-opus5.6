/** What the run looks like: fairy lights to ride through, a trail of motes between them, stone banks that come up out of the ground, and bog. */
import * as THREE from 'three';
import { clamp, damp, smooth } from '../core/math';
import type { Ctx, World } from '../core/types';
import { BANK_HIGH, BANK_WIDE, POOL_WIDE } from './gallop';
import type { Mark, Run } from './run';

const MAX_LIGHTS = 32;
const MOTES = 9;
/** How far ahead the banks start to rise. */
const RISE = 135;

const NOISE = /* glsl */ `
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }`;

interface Bank {
  mesh: THREE.InstancedMesh;
  s: number;
  up: number;
}

/** A field stone, a metre each way: a block with its corners worn off. */
function stone(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3);
  const a = g.attributes.position;
  const v = new THREE.Vector3();
  const n = g.attributes.normal;
  for (let i = 0; i < a.count; i++) {
    v.fromBufferAttribute(a, i).multiplyScalar(2);
    const k = (v.x ** 6 + v.y ** 6 + v.z ** 6) ** (1 / 6);
    const worn = 1 + 0.07 * Math.sin(v.x * 3.1 + v.z * 2.3) * Math.cos(v.y * 2.7 + v.x);
    v.multiplyScalar((0.5 * worn) / k);
    a.setXYZ(i, v.x, v.y, v.z);
    // Rounded at the corners, flat across the face.
    v.set(v.x ** 5, v.y ** 5, v.z ** 5).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

export class Look {
  readonly object = new THREE.Group();
  private lights: { value: THREE.Vector4[] };
  /** x: seconds since it was taken, or -1. y: 1 next, 0 later. z: 1 once missed. w: 1 if taken clean. */
  private states: { value: THREE.Vector4[] };
  private shine = { value: 0 };
  private rider = { value: new THREE.Vector3() };
  private banks: Bank[] = [];
  private trash: { dispose(): void }[] = [];
  private on = false;

  constructor(
    private ctx: Ctx,
    private world: World,
    private run: Run,
  ) {
    this.lights = {
      value: Array.from({ length: MAX_LIGHTS }, (_, i) => new THREE.Vector4(run.lights[i]?.x, run.lights[i]?.y, run.lights[i]?.z, 1)),
    };
    this.states = { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4(-1, 0, 0, 0)) };
    this.object.name = 'puca-run';
    this.object.visible = false;
    this.object.add(this.sparkle(), this.pools(), ...this.stones());
  }

  private keep = <T extends { dispose(): void }>(t: T): T => (this.trash.push(t), t);

  /** Every point of light, in one draw call. */
  private sparkle(): THREE.Mesh {
    const { run, world, ctx } = this;
    const rng = ctx.rng('puca-motes');
    const low = ctx.quality === 'low';
    const at: number[] = [];
    const look: number[] = [];
    const m: Mark = { x: 0, z: 0, yaw: 0 };
    run.lights.forEach((l, i) => {
      // Its heart, the ring round it, its light on the ground, and the motes that go round.
      at.push(l.x, l.y, l.z, i);
      look.push(0, 1.7, 0, 0);
      run.at(l.s, l.side, m);
      at.push(l.x, l.y, l.z, i);
      look.push(1, 2.1, m.yaw, 0);
      at.push(l.x, world.heightAt(l.x, l.z) + 0.12, l.z, i);
      // Laid along the slope it falls on.
      look.push(
        2,
        3.4,
        (world.heightAt(l.x + 1, l.z) - world.heightAt(l.x - 1, l.z)) / 2,
        (world.heightAt(l.x, l.z + 1) - world.heightAt(l.x, l.z - 1)) / 2,
      );
      for (let k = 0; k < (low ? 5 : MOTES); k++) {
        at.push(l.x, l.y, l.z, i);
        look.push(3, 0.05 + 0.05 * rng(), rng(), rng());
      }
    });
    // The trail: a scatter of sparks low over the grass, thicker towards the middle of its road.
    const gap = low ? 3.2 : 1.7;
    for (let s = 6; s < run.length - 6; s += gap * (0.5 + rng())) {
      run.at(s, (rng() + rng() - 1) * 4.5, m);
      const y = Math.max(world.heightAt(m.x, m.z), 0) + 0.25 + rng() * rng() * 1.6;
      at.push(m.x, y, m.z, -1);
      look.push(4, 0.03 + 0.035 * rng(), rng(), rng());
    }
    // Blossom along the top of each bank, so that it can be seen coming.
    run.hazards.forEach((h) => {
      if (h.kind !== 'bank') return;
      for (let k = 0; k < 46; k++) {
        run.at(h.s + (rng() - 0.5) * 0.7, (rng() * 2 - 1) * (BANK_WIDE - 0.2), m);
        at.push(m.x, world.heightAt(m.x, m.z) + BANK_HIGH + rng() * 0.5, m.z, -1);
        look.push(5, 0.05 + 0.05 * rng(), rng(), rng());
      }
    });
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = this.keep(new THREE.InstancedBufferGeometry());
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
    g.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(look), 4));
    g.instanceCount = at.length / 4;
    const mat = this.keep(
      new THREE.ShaderMaterial({
        uniforms: { uL: this.lights, uS: this.states, uTime: ctx.uniforms.uTime, uShine: this.shine, uRider: this.rider },
        vertexShader: /* glsl */ `
attribute vec4 aAt, aLook;
uniform vec4 uL[${MAX_LIGHTS}]; uniform vec4 uS[${MAX_LIGHTS}];
uniform float uTime, uShine; uniform vec3 uRider;
varying vec2 vAt; varying vec4 vGlow; varying float vKind;
void main() {
  vAt = position.xy; vKind = aLook.x;
  vec3 p = aAt.xyz;
  float size = aLook.y;
  vec3 cold = vec3(0.5, 0.95, 0.85), gold = vec3(1.0, 0.72, 0.32);
  float far = distance(cameraPosition, p);
  float bright = uShine;
  vec3 colour = cold;
  float taken = -1.0;
  if (aAt.w >= 0.0) {
    int i = int(aAt.w + 0.5);
    vec4 s = uS[i];
    taken = s.x;
    // The next one burns gold and beats like a heart; those after it wait, pale.
    float beat = 0.5 + 0.5 * sin(uTime * 5.0);
    colour = mix(cold, gold, s.y);
    bright *= mix(0.4, 1.0 + 0.25 * beat, s.y) * (1.0 - s.z) * smoothstep(420.0, 260.0, far);
    p.y += aLook.x == 2.0 ? 0.0 : 0.18 * sin(uTime * 1.3 + aAt.w * 2.0);
    if (taken >= 0.0) {
      float t = taken;
      bright = uShine * exp(-t * (aLook.x == 3.0 ? 1.8 : 5.0)) * (1.6 + s.w);
      size *= 1.0 + t * (aLook.x == 1.0 ? 9.0 : aLook.x == 3.0 ? 0.0 : 3.0);
      colour = mix(gold, vec3(1.0, 0.35, 0.08), clamp(t, 0.0, 1.0));
      // The heart bursts right in front of the camera, so it must not fill it.
      if (aLook.x == 0.0) bright *= 0.12;
      // Its motes go after her.
      if (aLook.x == 3.0) p = mix(p, uRider, 1.0 - exp(-t * (1.2 + 3.0 * aLook.z)));
    }
  }
  vec4 view;
  if (aLook.x == 1.0) {
    // The ring stands across the way: ride through the middle of it.
    vec3 side = vec3(-cos(aLook.z), 0.0, sin(aLook.z));
    p += side * position.x * size + vec3(0.0, 1.0, 0.0) * position.y * size;
    view = viewMatrix * vec4(p, 1.0);
    bright *= 0.9 * smoothstep(150.0, 60.0, far);
  } else if (aLook.x == 2.0) {
    p += vec3(position.x, dot(position.xy, aLook.zw), position.y) * size;
    view = viewMatrix * vec4(p, 1.0);
    view.xyz *= 0.985;
    bright *= 0.16 * smoothstep(120.0, 60.0, far);
  } else {
    if (aLook.x == 3.0) {
      float a = uTime * (0.8 + 1.6 * aLook.z) * (aLook.w > 0.5 ? 1.0 : -1.0) + aLook.z * 40.0;
      float r = (0.7 + 1.2 * aLook.w) * (taken >= 0.0 ? exp(-taken * 2.0) + taken * 0.6 : 1.0);
      p += vec3(sin(a) * r, sin(a * 1.7 + aLook.w * 9.0) * 0.8 * r, cos(a) * r);
    } else if (aLook.x >= 4.0) {
      float w = uTime * (0.6 + aLook.z);
      p += 0.25 * vec3(sin(w + aLook.w * 30.0), 0.6 * sin(w * 1.3), cos(w * 0.8 + aLook.z * 20.0));
      bright *= (aLook.x == 4.0 ? smoothstep(100.0, 25.0, far) * 0.75 : smoothstep(130.0, 70.0, far) * 1.1) * (0.35 + 0.65 * abs(sin(w * 2.1 + aLook.w * 12.0)));
      if (aLook.x == 5.0) colour = vec3(0.95, 0.92, 1.0);
      // They scatter as it goes by.
      vec3 d = p - uRider;
      float near = smoothstep(3.0, 0.5, length(d));
      p += normalize(d + 0.001) * near * 1.6;
    }
    view = viewMatrix * vec4(p, 1.0);
    // Far off it is still a spark, never less than a pixel or so.
    size = max(size, far * (aLook.x == 0.0 ? 0.012 : 0.0011));
    view.xy += position.xy * size;
  }
  // The light on the ground is so wide that its corners must fade together, or half of it is missing.
  if (aLook.x == 2.0) bright *= smoothstep(4.0, 9.0, far);
  else if (aLook.x != 1.0) bright *= smoothstep(0.8, 6.0, -view.z);
  vGlow = vec4(colour, bright);
  gl_Position = bright < 0.002 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * view;
  if (aLook.x == 2.0) {
    // Light lies on whatever is there, so a hump in the ground must not cut it.
    vec4 fore = projectionMatrix * vec4(view.xyz * 0.86, 1.0);
    gl_Position.z = fore.z / fore.w * gl_Position.w;
  }
}`,
        fragmentShader: /* glsl */ `
varying vec2 vAt; varying vec4 vGlow; varying float vKind; uniform float uTime;
${NOISE}
void main() {
  float r = length(vAt);
  if (r > 1.0) discard;
  float a;
  vec3 c = vGlow.rgb;
  if (vKind < 0.5) {
    float core = exp(-r * r * 90.0) * 7.0;
    a = core + exp(-r * 5.5) * 0.55 * (1.0 - r);
    c = mix(c, vec3(1.0), clamp(core * 0.2, 0.0, 0.7));
  } else if (vKind < 1.5) {
    // Threads of light wound into a ring.
    float t = atan(vAt.y, vAt.x);
    float wob = 0.05 * sin(t * 5.0 + uTime * 2.0) + 0.035 * sin(t * 9.0 - uTime * 3.1);
    a = smoothstep(0.028, 0.0, abs(r - 0.86 - wob)) * 1.3 + smoothstep(0.02, 0.0, abs(r - 0.84 + wob * 0.8)) * 0.9 + exp(-abs(r - 0.85) * 16.0) * 0.16;
    a *= (0.45 + 0.55 * n2(vec2(t * 3.0, uTime * 1.5))) * smoothstep(1.0, 0.94, r);
  } else if (vKind < 2.5) a = pow(1.0 - r, 2.0);
  else a = (1.0 - r) * (1.0 - r) * 5.0;
  gl_FragColor = vec4(c * a * vGlow.a, 0.0);
}`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
      }),
    );
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 13;
    return mesh;
  }

  /** Bog lying in the way, black and level, with a cold light at its edge. */
  private pools(): THREE.Mesh {
    const { run, world, ctx } = this;
    const pos: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const m: Mark = { x: 0, z: 0, yaw: 0 };
    run.hazards.forEach((h, id) => {
      if (h.kind !== 'pool') return;
      const wide = POOL_WIDE + 1.6;
      const long = h.long / 2 + 1.4;
      const nx = 10;
      const nz = 14;
      const base = pos.length / 3;
      for (let j = 0; j <= nz; j++)
        for (let i = 0; i <= nx; i++) {
          const a = (i / nx) * 2 - 1;
          const b = (j / nz) * 2 - 1;
          run.at(h.s + b * long, a * wide, m);
          // As level as the ground lets it be.
          pos.push(m.x, world.heightAt(m.x, m.z) + 0.16, m.z);
          uv.push(a * wide + id * 50, b * long);
          uv.push(a, b);
        }
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const a = base + j * (nx + 1) + i;
          index.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
        }
    });
    const g = this.keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aBog', new THREE.Float32BufferAttribute(uv, 4));
    g.setIndex(index);
    const mat = this.keep(
      new THREE.ShaderMaterial({
        uniforms: { uTime: ctx.uniforms.uTime, uShine: this.shine },
        vertexShader:
          'attribute vec4 aBog; varying vec4 vBog; varying vec3 vPos; void main() { vBog = aBog; vPos = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
varying vec4 vBog; varying vec3 vPos; uniform float uTime, uShine;
${NOISE}
void main() {
  float shore = n2(vBog.xy * 0.55) * 0.5 + n2(vBog.xy * 1.7) * 0.22;
  vec2 e = abs(vBog.zw);
  float d = pow(pow(e.x, 5.0) + pow(e.y, 5.0), 0.2) + (shore - 0.36) * 0.34;
  float in1 = smoothstep(0.97, 0.9, d);
  if (in1 <= 0.0) discard;
  float t = uTime * 0.35;
  vec2 q = vBog.xy * 1.6;
  vec2 slope = vec2(n2(q + vec2(t, 0.0)) - n2(q + vec2(0.3 + t, 0.0)), n2(q + vec2(0.0, t)) - n2(q + vec2(0.0, 0.3 + t)));
  vec3 N = normalize(vec3(slope.x * 0.5, 1.0, slope.y * 0.5));
  vec3 V = normalize(cameraPosition - vPos);
  float f = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 c = mix(vec3(0.004, 0.006, 0.007), vec3(0.03, 0.05, 0.085), f);
  float mist = n2(vBog.xy * 0.35 + vec2(uTime * 0.12, uTime * 0.05)) * n2(vBog.xy * 0.8 - uTime * 0.1);
  c += vec3(0.05, 0.085, 0.09) * mist * 0.7;
  float rim = smoothstep(0.84, 0.94, d) * (0.3 + 0.7 * smoothstep(3.0, 16.0, distance(cameraPosition, vPos))) * (0.45 + 0.55 * n2(vBog.xy * 2.4 + uTime * 0.6));
  c += vec3(0.1, 0.62, 0.5) * rim * 0.55;
  gl_FragColor = vec4(c, in1 * 0.97 * uShine);
}`,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        side: THREE.DoubleSide,
      }),
    );
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    return mesh;
  }

  /** Dry stone banks, laid course on course. They lie under the grass until it is nearly on them. */
  private stones(): THREE.Object3D[] {
    const { run, world, ctx } = this;
    const rng = ctx.rng('puca-stones');
    const g = this.keep(stone());
    const mat = this.keep(new THREE.MeshStandardMaterial({ color: 0x83827c, roughness: 0.95 }));
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vStone; varying float vTop;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvStone = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; vTop = normalize(mat3(instanceMatrix) * normal).y;',
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vStone; varying float vTop;' + NOISE)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float grain = n2(vStone.xz * 9.0 + vStone.y * 13.0) * 0.6 + n2(vStone.zy * 31.0 + vStone.x * 27.0) * 0.4;
          float moss = smoothstep(0.35, 0.85, vTop * 0.7 + n2(vStone.xz * 2.7 + vStone.y * 3.0) * 0.6);
          float lichen = smoothstep(0.7, 0.78, n2(vStone.xy * 6.0 + vStone.z * 5.0));
          diffuseColor.rgb *= 0.55 + 0.75 * grain;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.42, 0.36), lichen * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.085, 0.022) * (0.6 + grain), moss * 0.85);`,
        );
    };
    const m: Mark = { x: 0, z: 0, yaw: 0 };
    const one = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const size = new THREE.Vector3();
    const c = new THREE.Color();
    for (const h of run.hazards) {
      if (h.kind !== 'bank') continue;
      const list: THREE.Matrix4[] = [];
      const lay = (side: number, y: number, along: number, tall: number, deep: number, tilt: number) => {
        run.at(h.s + (rng() - 0.5) * 0.12, side, m);
        at.set(m.x, world.heightAt(m.x, m.z) + y, m.z);
        e.set((rng() - 0.5) * 0.12, m.yaw + (rng() - 0.5) * 0.22, tilt, 'YXZ');
        list.push(one.compose(at, q.setFromEuler(e), size.set(along, tall, deep)).clone());
      };
      // Lower at the ends, and never quite even.
      const top = (side: number) => BANK_HIGH * (1 - 0.55 * smooth((Math.abs(side) - BANK_WIDE + 2) / 2));
      const rows = [0.08, 0.33, 0.56, 0.77];
      rows.forEach((y, row) => {
        for (let side = -BANK_WIDE - rng() * 0.3; side < BANK_WIDE; ) {
          const along = 0.34 + rng() * rng() * 0.62;
          const mid = side + along / 2;
          if (y < top(mid) - 0.26)
            lay(mid, y + (rng() - 0.5) * 0.05, along * 1.08, 0.27 + rng() * 0.05, 0.74 - row * 0.09 + rng() * 0.1, (rng() - 0.5) * 0.14);
          side += along;
        }
      });
      // A row stood on edge along the top, leaning on one another, as they are built here.
      for (let side = -BANK_WIDE + 0.1; side < BANK_WIDE; side += 0.17 + rng() * 0.07)
        lay(side, top(side) - 0.17, 0.15 + rng() * 0.06, 0.36 + rng() * 0.16, 0.46 + rng() * 0.12, 0.24 + (rng() - 0.5) * 0.24);
      const mesh = this.keep(new THREE.InstancedMesh(g, mat, list.length));
      list.forEach((o, i) => {
        mesh.setMatrixAt(i, o);
        mesh.setColorAt(i, c.setRGB(1, 0.97 + rng() * 0.05, 0.92 + rng() * 0.12).multiplyScalar(0.6 + rng() * 0.6));
      });
      mesh.castShadow = ctx.quality !== 'low';
      mesh.receiveShadow = ctx.quality !== 'low';
      mesh.frustumCulled = false;
      mesh.position.y = -2;
      mesh.visible = false;
      this.banks.push({ mesh, s: h.s, up: 0 });
    }
    return this.banks.map((b) => b.mesh);
  }

  show(on: boolean): void {
    this.on = on;
    if (on) this.reset();
  }
  reset(): void {
    for (const s of this.states.value) s.set(-1, 0, 0, 0);
    for (const b of this.banks) b.up = 0;
  }
  take(i: number, clean: boolean): void {
    this.states.value[i].set(0, 1, 0, clean ? 1 : 0);
  }
  miss(i: number): void {
    this.states.value[i].z = Math.max(0.01, this.states.value[i].z);
  }

  /** `s` is how far round the horse is, `next` the light it is making for. */
  update(dt: number, s: number, next: number, rider: THREE.Vector3): void {
    this.shine.value = damp(this.shine.value, this.on ? 1 : 0, 1.6, dt);
    this.object.visible = this.shine.value > 0.01;
    if (!this.object.visible) return;
    this.rider.value.copy(rider).y += 1.5;
    this.states.value.forEach((v, i) => {
      if (v.x >= 0) v.x += dt;
      else {
        v.y = damp(v.y, i === next ? 1 : 0, 6, dt);
        if (v.z > 0) v.z = Math.min(1, v.z + dt * 2);
      }
    });
    for (const b of this.banks) {
      const far = b.s - s;
      b.up = clamp(b.up + (this.on && far < RISE && far > -45 ? dt * 0.8 : -dt * 0.8));
      b.mesh.visible = b.up > 0.01;
      // It comes up hard and settles.
      const k = b.up;
      b.mesh.position.y = (1 - (1 - (1 - k) ** 3)) * -1.8 + Math.sin(k * Math.PI) * 0.12;
    }
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}
