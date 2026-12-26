/** Where the water meets a boat: her own dark in it close in, and a broken white lip against the planks that grows as she moves. */
import * as THREE from 'three';

/** Rows of points outwards from the hull, in metres. */
const ROWS = [-0.05, 0.12, 0.6];

export class Waterline {
  readonly mesh: THREE.Mesh;
  private way = { value: 0 };
  private light = new THREE.Color(1, 1, 1);

  /** `outline` goes all the way round her as she sits: x across, y along, from one side of the stern to the other. */
  constructor(time: { value: number }, private outline: THREE.Vector2[]) {
    const n = outline.length;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * ROWS.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const edge = new Float32Array(n * ROWS.length * 2);
    const index: number[] = [];
    let run = 0;
    outline.forEach((p, i) => {
      run += i ? p.distanceTo(outline[i - 1]) : 0;
      ROWS.forEach((off, k) => {
        edge.set([Math.max(0, off), run], (i * ROWS.length + k) * 2);
        if (!i || !k) return;
        const a = (i - 1) * ROWS.length + k - 1;
        index.push(a, a + 1, a + ROWS.length, a + 1, a + ROWS.length + 1, a + ROWS.length);
      });
    });
    g.setAttribute('aEdge', new THREE.BufferAttribute(edge, 2));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: time, uLight: { value: this.light }, uWay: this.way },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec2 aEdge; varying vec2 vEdge;
        void main() { vEdge = aEdge; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uWay; uniform vec3 uLight; varying vec2 vEdge;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          float out1 = vEdge.x, run = vEdge.y;
          // The lip runs aft along her, and comes and goes.
          float lap = noise(vec2(run * 1.7 + uTime * 0.5, uTime * 0.45)), fleck = noise(vec2(run * 11.0 + uTime * (0.8 + uWay), out1 * 30.0));
          float wide = (0.03 + 0.1 * uWay) * (0.1 + 1.6 * lap * lap);
          float foam = (1.0 - smoothstep(wide * 0.4, wide, out1)) * smoothstep(0.35, 0.8, fleck * 0.7 + lap * 0.45 + 0.12 * uWay) * (0.3 + 0.4 * uWay);
          float shiver = 0.16 * (noise(vec2(run * 3.1, uTime * 0.9)) - 0.5);
          float dark = 0.42 * (1.0 - smoothstep(0.0, 0.5 + shiver, out1));
          float a = foam + dark * (1.0 - foam);
          if (a < 0.01) discard;
          gl_FragColor = vec4(uLight * mix(0.05, 1.0, foam / a), a);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  /** `way` is 0 lying still and 1 at a race. `level` is how high the water stands at a place. */
  update(x: number, z: number, yaw: number, way: number, level: (x: number, z: number) => number, light: THREE.Color): void {
    const { outline } = this;
    const at = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const n = outline.length;
    for (let i = 0; i < n; i++) {
      const p = outline[i];
      const a = outline[Math.max(0, i - 1)];
      const b = outline[Math.min(n - 1, i + 1)];
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ox = (b.y - a.y) / d;
      const oy = -(b.x - a.x) / d;
      for (let k = 0; k < ROWS.length; k++) {
        const across = p.x + ox * ROWS[k];
        const along = p.y + oy * ROWS[k];
        const px = x + s * along + c * across;
        const pz = z + c * along - s * across;
        at.setXYZ(i * ROWS.length + k, px, level(px, pz) + 0.03, pz);
      }
    }
    at.needsUpdate = true;
    this.way.value = way;
    this.light.copy(light);
  }
}
