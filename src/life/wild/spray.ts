/** Soft puffs: a whale's breath, foam where something breaks the surface. */
import * as THREE from 'three';

const N = 220;

export class Spray {
  readonly mesh: THREE.InstancedMesh;
  private a: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private vel = new Float32Array(N * 3);
  private next = 0;
  private quiet = 0;
  private mat: THREE.ShaderMaterial;
  private geo = new THREE.PlaneGeometry(1, 1);
  constructor(private rand: () => number) {
    // a: position, size. b: age, life, flatness, opacity.
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < N; i++) this.b.setXYZW(i, 1, 1, 0, 0);
    this.geo.setAttribute('aA', this.a);
    this.geo.setAttribute('aB', this.b);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uLight: { value: new THREE.Color(0.85, 0.9, 0.95) } },
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec4 aA; attribute vec4 aB; varying vec2 vUv; varying float vA; varying float vS;
        void main(){ vUv = uv * 2.0 - 1.0; float t = aB.x / aB.y; vS = fract(aA.x * 3.7 + aA.z * 1.3);
          vA = t >= 1.0 ? 0.0 : aB.w * smoothstep(0.0, 0.08, t) * pow(1.0 - t, 1.4);
          float s = t >= 1.0 ? 0.0 : aA.w * (0.35 + 1.1 * sqrt(t));
          vec4 c;
          if (aB.z > 0.5) c = viewMatrix * vec4(aA.xyz + vec3(vUv.x, 0.0, vUv.y) * s, 1.0);
          else { c = viewMatrix * vec4(aA.xyz, 1.0); c.xy += vUv * s; }
          gl_Position = projectionMatrix * c; }`,
      fragmentShader: `varying vec2 vUv; varying float vA; varying float vS; uniform vec3 uLight;
        void main(){ float d = length(vUv); float w = sin(vUv.x * 5.0 + vS * 40.0) * sin(vUv.y * 6.0 + vS * 17.0);
          float a = smoothstep(1.0, 0.15, d + 0.16 * w) * vA; if (a < 0.004) discard; gl_FragColor = vec4(uLight, a); }`,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, N);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
  }
  /** Brightness of the daylight on the water. */
  light(v: number) {
    this.mat.uniforms.uLight.value.setRGB(0.92 * v, 0.97 * v, 1.03 * v);
  }
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, opacity: number, flat = false) {
    const i = this.next;
    this.next = (this.next + 1) % N;
    this.a.setXYZW(i, x, y, z, size);
    this.b.setXYZW(i, 0, life, flat ? 1 : 0, opacity);
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.quiet = Math.max(this.quiet, life);
  }
  /** Something of `size` metres breaks the surface. */
  splash(at: THREE.Vector3, sea: number, size: number) {
    const r = this.rand;
    this.puff(at.x, sea + 0.06, at.z, 0, 0, 0, size * 1.5, 2.6, 0.75, true);
    const n = size > 4 ? 16 : 6;
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28;
      const k = r() * size * 0.5;
      this.puff(
        at.x + Math.sin(a) * k,
        sea + size * 0.1,
        at.z + Math.cos(a) * k,
        Math.sin(a) * size * 0.45,
        size * (0.5 + r() * 0.8),
        Math.cos(a) * size * 0.45,
        size * (0.25 + r() * 0.35),
        0.8 + size * 0.1 + r() * 0.5,
        0.7,
      );
    }
  }
  update(dt: number, wx: number, wz: number) {
    if (this.quiet <= 0) {
      this.mesh.visible = false;
      return;
    }
    this.quiet -= dt;
    this.mesh.visible = true;
    const a = this.a.array as Float32Array;
    const b = this.b.array as Float32Array;
    for (let i = 0; i < N; i++) {
      if (b[i * 4] >= b[i * 4 + 1]) continue;
      b[i * 4] += dt;
      const flat = b[i * 4 + 2] > 0.5;
      const k = i * 3;
      this.vel[k + 1] -= flat ? 0 : 5 * dt;
      const drag = Math.exp(-1.3 * dt);
      this.vel[k] = this.vel[k] * drag + wx * dt * (flat ? 0 : 1.5);
      this.vel[k + 2] = this.vel[k + 2] * drag + wz * dt * (flat ? 0 : 1.5);
      a[i * 4] += this.vel[k] * dt;
      a[i * 4 + 1] += this.vel[k + 1] * dt;
      a[i * 4 + 2] += this.vel[k + 2] * dt;
    }
    this.a.needsUpdate = true;
    this.b.needsUpdate = true;
  }
  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.dispose();
  }
}
