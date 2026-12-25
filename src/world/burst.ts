import * as THREE from 'three';
import { ROLLERS } from '../core/swell';
import { shared } from './atmosphere';
import { ATM } from './glsl';
import { DECK } from './island';

const f = (x: number) => x.toFixed(4), R0 = ROLLERS[0], KK = 6.2832 / R0.length, W0 = Math.sqrt(9.8 * KK) * 0.82;

/** Seas that break against the end of the pier and come down across it. */
export class Burst {
  readonly object: THREE.Mesh;
  constructor(pier: { x: number; z: number; yaw: number } | null, quality: 'low' | 'medium' | 'high') {
    const n = { low: 60, medium: 130, high: 240 }[quality], plane = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(n * 4), edge = new Float32Array(n * 4);
    g.setAttribute('position', plane.getAttribute('position')); g.setIndex(plane.getIndex());
    const s = pier ? Math.sin(pier.yaw) : 0, c = pier ? Math.cos(pier.yaw) : 1;
    for (let i = 0; i < n; i++) {
      [0.7549, 0.5698, 0.8192, 0.6711].forEach((q, k) => { seed[i * 4 + k] = ((i + 1) * q) % 1; });
      // round the last third of it: most at the end, the rest up either side
      const a = ((i + 1) * 0.618) % 1, e = a < 0.5 ? 0 : a < 0.75 ? 1 : -1, t = ((i + 1) * 0.4143) % 1, u = e ? 20 + 10.5 * t : 30.9, w = e ? e * 3.5 : (t - 0.5) * 6.6, ou = e ? 0 : 1, ow = e;
      if (pier) edge.set([pier.x + s * u + c * w, pier.z + c * u - s * w, s * ou + c * ow, c * ou - s * ow], i * 4);
    }
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.setAttribute('aEdge', new THREE.InstancedBufferAttribute(edge, 4)); g.instanceCount = pier ? n : 0;
    this.object = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: shared, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `${ATM}
attribute vec4 aSeed, aEdge; varying vec2 vQ; varying float vA, vS, vDrop;
void main() {
  // each long wave as it gets here: which one it is, and how many seconds ago
  float at = (${f(W0)} * aTime - dot(aEdge.xy, vec2(${f(R0.x)}, ${f(R0.z)})) * ${f(KK)} - ${f(R0.start)} + 1.6) / 6.28318, n = floor(at), late = aSeed.w * 0.45;
  float t = fract(at) * ${f(6.2832 / W0)} - late, big = fract(sin(n * 12.9898) * 43758.5453);
  float gale = smoothstep(0.42, 0.85, aStorm), burst = gale * (0.30 + 0.70 * big * big);
  vDrop = step(0.70, aSeed.z);
  float up = (4.0 + 8.5 * aSeed.x) * sqrt(burst), life = 1.3 + 1.1 * aSeed.y, k = clamp(t / life, 0.0, 1.0);
  vec2 wd = normalize(aWindDir + 1e-3);
  vec3 p = vec3(aEdge.x, max(aTide, ${f(DECK)} - 1.3) , aEdge.y);
  p.xz += aEdge.zw * (0.25 + 0.7 * aSeed.y * t) + wd * t * t * (1.2 + 2.6 * aWindPow);
  p.y += up * t - 4.4 * t * t;
  float size = mix((1.0 + 3.6 * k) * (0.6 + 0.8 * aSeed.y) * (0.45 + 0.55 * burst), 0.05 + 0.06 * aSeed.y, vDrop);
  vA = step(0.0, t) * step(t, life) * smoothstep(0.0, 0.10, k) * (1.0 - k) * smoothstep(0.02, 0.2, burst) * smoothstep(0.9, 2.6, distance(p, cameraPosition));
  vQ = position.xy * 2.0; vS = aSeed.x * 9.0 + n * 0.37;
  vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), uv0 = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  p += rt * position.x * size + uv0 * position.y * size * mix(1.35, 2.2, vDrop);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, step(0.004, vA));
}`,
      fragmentShader: /* glsl */ `${ATM}
uniform sampler2D tNoise; varying vec2 vQ; varying float vA, vS, vDrop;
void main() {
  float r = length(vQ), n = texture2D(tNoise, vQ * 0.11 + vS).g * 0.55 + texture2D(tNoise, vQ * 0.31 - vS).g * 0.45;
  float a = vDrop > 0.5 ? smoothstep(1.0, 0.3, r) * 0.8 : smoothstep(1.0, 0.1, r) * smoothstep(0.26, 0.68, n + 0.16 * (1.0 - r)) * 0.74;
  if (a * vA < 0.004) discard;
  gl_FragColor = vec4(aAmbSky * 0.40 + aSunCol * 0.16 + aHorizon * 0.34 + vec3(0.6, 0.75, 1.0) * aFlash * 0.6, a * min(1.0, vA * 2.2));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }));
    this.object.frustumCulled = false; this.object.renderOrder = 13; this.object.visible = false; this.object.name = 'burst';
  }
  update(storm: number) { this.object.visible = storm > 0.45; }
  dispose() { this.object.geometry.dispose(); (this.object.material as THREE.Material).dispose(); }
}
