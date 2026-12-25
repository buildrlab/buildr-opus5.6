/** Soft puffs: a whale's breath, foam where something breaks the surface. */
import * as THREE from 'three';

export class Spray {
  readonly mesh: THREE.InstancedMesh;
  private a: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private vel: Float32Array;
  private c: THREE.InstancedBufferAttribute;
  private next = 0;
  private quiet = 0;
  private mat: THREE.ShaderMaterial;
  private geo = new THREE.PlaneGeometry(1, 1);
  /** `n` puffs at most at a time; `fall` is how fast they come down, below 0 for warm air that rises. */
  constructor(
    private rand: () => number,
    private n = 900,
    private fall = 5,
  ) {
    this.vel = new Float32Array(n * 3);
    // a: position, size. b: age, life, flatness, opacity.
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) this.b.setXYZW(i, 1, 1, 0, 0);
    this.geo.setAttribute('aA', this.a);
    this.geo.setAttribute('aB', this.b);
    // Speed, for drawing fast water as streaks.
    this.c = new THREE.InstancedBufferAttribute(this.vel, 3).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aV', this.c);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uLight: { value: new THREE.Color(0.85, 0.9, 0.95) } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide, // foam lying on the water faces up
      vertexShader: `attribute vec4 aA; attribute vec4 aB; attribute vec3 aV; varying vec2 vUv; varying float vA; varying float vS; varying float vF; varying vec3 vK;
        void main(){ vUv = uv * 2.0 - 1.0; vK = vec3(aB.z, clamp(aB.x / aB.y, 0.0, 1.0), smoothstep(0.7, 1.6, aA.w)); vF = step(aA.w, 0.045); float t = aB.x / aB.y; vS = fract(aA.x * 3.7 + aA.z * 1.3);
          vA = t >= 1.0 ? 0.0 : aB.w * smoothstep(0.0, 0.08, t) * pow(1.0 - t, 1.4);
          float s = t >= 1.0 ? 0.0 : aA.w * mix(0.35 + 1.1 * sqrt(t), 0.8, vF);
          vec4 c;
          if (aB.z > 0.5) { c = viewMatrix * vec4(aA.xyz + vec3(vUv.x, 0.0, vUv.y) * s, 1.0);
            if (aA.w > 1.5) c.xyz *= 0.9; } // same place on screen, but in front of the wave tops
          else { c = viewMatrix * vec4(aA.xyz, 1.0);
            vec2 v = (viewMatrix * vec4(aV, 0.0)).xy; float l = length(v); vec2 d = l > 0.01 ? v / l : vec2(0.0, 1.0);
            float k = min(l * 0.09, 1.1) + vF * l * 0.75;
            c.xy += (d * vUv.y * (1.0 + k) + vec2(d.y, -d.x) * vUv.x * (1.0 - 0.38 * min(k, 1.1))) * s; }
          gl_Position = projectionMatrix * c; }`,
      fragmentShader: `varying vec2 vUv; varying float vA; varying float vS; varying float vF; varying vec3 vK; uniform vec3 uLight;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
        void main(){ float d = length(vUv); vec2 q = vUv * 2.2 + vS * 60.0;
          float w = n(q) * 0.55 + n(q * 2.3) * 0.3 + n(q * 5.1) * 0.15;
          float a = smoothstep(1.0, 0.1, d) * smoothstep(0.22, 0.72, w + 0.28 * (1.0 - d)) * vA;
          // big water tears into rags as it falls, and broad foam opens into lace
          float t = vK.y * vK.z, up = 1.0 - vK.x;
          a *= mix(1.0, smoothstep(0.30 + 0.22 * t, 0.50 + 0.22 * t, w + 0.22 * (1.0 - d)), vK.z * up);
          vec2 g = vUv * 5.0 + vS * 40.0; g += 1.3 * vec2(n(g * 0.6), n(g * 0.6 + 9.0));
          float lace = 1.0 - min(1.0, 2.6 * min(abs(n(g) - 0.5), abs(n(g * 2.1 + 4.0) - 0.5) + 0.10 * t));
          a = mix(a, smoothstep(1.0, 0.35, d + 0.5 * (n(g * 0.5) - 0.5)) * vA * mix(0.55 + 0.45 * lace, lace * lace, smoothstep(0.0, 0.5, t + 0.35 * d)), vK.z * vK.x);
          a = mix(a, smoothstep(1.0, 0.3, d) * vA * 0.85, vF); if (a < 0.004) discard;
          gl_FragColor = vec4(uLight * (0.72 + 0.5 * w), a); }`,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 14; // after the sea, which would paint over it
  }
  /** How high the sea stands at a place, for foam to lie on. */
  sea: ((x: number, z: number) => number) | null = null;
  /** Brightness of the daylight on the water. */
  light(v: number, aurora = 0) {
    this.mat.uniforms.uLight.value.setRGB(0.92 * v + 0.16 * aurora, 0.97 * v + 0.42 * aurora, 1.03 * v + 0.42 * aurora);
  }
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, opacity: number, flat = false) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.a.setXYZW(i, x, y, z, size);
    this.b.setXYZW(i, 0, life, flat ? 1 : 0, opacity);
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.quiet = Math.max(this.quiet, life);
  }
  /** A breath: a thin fast column, gone in a second and a half. */
  blow(x: number, y: number, z: number, height: number) {
    const r = this.rand;
    for (let k = 0; k < 20; k++) {
      const u = k / 19;
      // Thrown at a speed that just reaches its own share of the height.
      const v = Math.sqrt(2 * 5 * height * (0.25 + 0.75 * u)) * 1.15;
      this.puff(
        x + (r() - 0.5) * 0.2,
        y,
        z + (r() - 0.5) * 0.2,
        (r() - 0.5) * 1.1 * u,
        v,
        (r() - 0.5) * 1.1 * u,
        0.22 + 0.42 * u + r() * 0.15,
        0.9 + r() * 0.6,
        0.34,
      );
    }
  }
  /** Something of `size` metres breaks the surface. */
  splash(at: THREE.Vector3, sea: number, size: number) {
    const r = this.rand;
    this.puff(at.x, sea + (size > 4 ? 0.3 : 0.06), at.z, 0, 0, 0, size * 1.5, 2.6, 0.75, true);
    if (size > 4) this.puff(at.x, sea + 0.36, at.z, 0, 0, 0, size * 0.8, 4.5, 0.55, true);
    // Out of the middle of a great splash go jets, far and fast.
    if (size > 8)
      for (let i = 0; i < 80; i++) {
        const a = r() * 6.28,
          v = Math.sqrt(size) * (2.6 + r() * 2.4),
          lean = 0.35 + r() * 0.75;
        this.puff(
          at.x + Math.sin(a) * size * 0.2,
          sea + 0.2,
          at.z + Math.cos(a) * size * 0.2,
          Math.sin(a) * v * lean,
          v,
          Math.cos(a) * v * lean,
          0.08 + r() * r() * 0.3,
          1.6 + r() * 1.2,
          0.8,
        );
      }
    // A smaller one leaves a crown of bright drops.
    if (size >= 1 && size <= 4)
      for (let i = 0; i < 22; i++) {
        const a = r() * 6.28,
          v = Math.sqrt(size) * (1.6 + r() * 2.2),
          lean = 0.2 + r() * 0.6;
        this.puff(
          at.x + Math.sin(a) * size * 0.16,
          sea + 0.05,
          at.z + Math.cos(a) * size * 0.16,
          Math.sin(a) * v * lean,
          v,
          Math.cos(a) * v * lean,
          0.02 + r() * 0.024,
          0.7 + r() * 0.5,
          0.95,
        );
      }
    const n = size > 4 ? 46 : size >= 1 ? 13 : 7;
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28;
      const k = (0.35 + r() * 0.65) * size * 0.3;
      const out = size * (0.12 + r() * 0.34);
      const up = Math.sqrt(size) * (1.4 + r() * r() * 2.6);
      this.puff(
        at.x + Math.sin(a) * k,
        sea + 0.1,
        at.z + Math.cos(a) * k,
        Math.sin(a) * out,
        up,
        Math.cos(a) * out,
        size * (0.05 + r() * 0.11),
        0.8 + Math.sqrt(size) * 0.2 + r() * 0.5,
        0.62,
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
    for (let i = 0; i < this.n; i++) {
      if (b[i * 4] >= b[i * 4 + 1]) continue;
      b[i * 4] += dt;
      const flat = b[i * 4 + 2] > 0.5;
      const k = i * 3;
      this.vel[k + 1] -= flat ? 0 : this.fall * dt;
      const drag = Math.exp(-1.3 * dt);
      this.vel[k] = this.vel[k] * drag + wx * dt * (flat ? 0 : 1.5);
      this.vel[k + 2] = this.vel[k + 2] * drag + wz * dt * (flat ? 0 : 1.5);
      a[i * 4] += this.vel[k] * dt;
      a[i * 4 + 1] += this.vel[k + 1] * dt;
      a[i * 4 + 2] += this.vel[k + 2] * dt;
      if (flat && this.sea) {
        const y = this.sea(a[i * 4], a[i * 4 + 2]) + 0.05;
        // The lough is up the hill, and has no part in this.
        if (Math.abs(y - a[i * 4 + 1]) < 3) a[i * 4 + 1] = y;
      }
    }
    this.a.needsUpdate = true;
    this.b.needsUpdate = true;
    this.c.needsUpdate = true;
  }
  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.dispose();
  }
}
