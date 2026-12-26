/**
 * The fog. The island's own haze is for looking across miles of, and would have to be prepared again to be this thick, so it is laid over
 * the finished picture: each point is put back in its place in the world and fades by how far it is from her. It drifts, and where a sound
 * came from it stirs.
 */
import * as THREE from 'three';
import type { Quality } from '../core/types';

const FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap; uniform sampler2D tDepth; uniform mat4 uBack; uniform vec3 uEye, uHer, uDrift, uCol, uSun, uSunCol, uCall;
  uniform float uThick, uSee, uTime, uStir;
  float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1)), f.x), f.y), f.z);
  }
  void main() {
    vec3 c = texture2D(tMap, vUv).rgb;
    vec4 q = uBack * vec4(vUv * 2.0 - 1.0, texture2D(tDepth, vUv).r * 2.0 - 1.0, 1.0);
    vec3 p = q.xyz / q.w, way = p - uEye;
    float far = length(way);
    way /= max(far, 1e-3);
    // The lens hangs back behind her: what lies between the two of them counts for very little.
    // Not once it has left her to look at somebody else: she would clear one side of the picture and not the other.
    float back = max(0.0, dot(uHer - uEye, way) - 0.6) * smoothstep(13.0, 8.0, distance(uHer, uEye)), d = max(0.0, far - back) + 0.12 * min(far, back);
    // Banks of it going by at a few distances, the nearer the bigger on the screen.
    float bank = 0.0;
    BANKS
    float thick = d / uSee * (0.72 + 0.62 * bank);
    float veil = (1.0 - exp(-pow(max(thick, 0.0), 1.7) * 1.9)) * uThick;
    vec3 col = uCol * (0.86 + 0.26 * bank) * (0.94 + 0.12 * smoothstep(-0.3, 0.6, way.y));
    float sun = max(0.0, dot(way, uSun));
    col += uSunCol * (0.10 * pow(sun, 5.0) + 0.14 * pow(sun, 40.0));
    // Somebody whistled over there: a ring of it opens out from where he is.
    if (uStir > 0.0 && uStir < 1.0) {
      float ang = acos(clamp(dot(way, uCall), -1.0, 1.0)) + 0.05 * (bank - 0.5);
      float r = 0.04 + 0.5 * uStir, wide = 0.022 + 0.05 * uStir, fade = (1.0 - uStir) * smoothstep(0.0, 0.06, uStir);
      float ring = exp(-pow((ang - r) / wide, 2.0)) + 0.7 * exp(-pow((ang - r * 0.62) / wide, 2.0)) + 0.45 * exp(-pow((ang - r * 0.3) / wide, 2.0));
      // Bright along the front of each, and a shade darker behind it, so that it shows on white.
      float hollow = exp(-pow((ang - r + wide * 1.9) / wide, 2.0)) + 0.7 * exp(-pow((ang - r * 0.62 + wide * 1.9) / wide, 2.0));
      col *= 1.0 + fade * (0.4 * ring - 0.3 * hollow);
    }
    gl_FragColor = vec4(mix(c, col, veil), 1.0);
  }
`;
const BANK = (at: string, size: string, share: string) =>
  `bank += ${share} * noise((uEye + way * min(far, ${at})) * ${size} + uDrift * ${size});`;

export class Veil {
  readonly material: THREE.ShaderMaterial;
  constructor(quality: Quality) {
    const banks = [BANK('5.0', '0.34', '0.4'), BANK('9.0', '0.2', '0.4'), BANK('3.0', '1.1', '0.2')];
    this.material = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: FRAGMENT.replace('BANKS', quality === 'low' ? BANK('7.0', '0.26', '1.0') : banks.join('\n')),
      uniforms: {
        tMap: { value: null },
        tDepth: { value: null },
        uBack: { value: new THREE.Matrix4() },
        uEye: { value: new THREE.Vector3() },
        uHer: { value: new THREE.Vector3() },
        uDrift: { value: new THREE.Vector3() },
        uCol: { value: new THREE.Color() },
        uSun: { value: new THREE.Vector3() },
        uSunCol: { value: new THREE.Color() },
        uCall: { value: new THREE.Vector3(0, 0, 1) },
        uThick: { value: 0 },
        uSee: { value: 9 },
        uTime: { value: 0 },
        uStir: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
  }
  look(camera: THREE.PerspectiveCamera, her: THREE.Vector3): void {
    const u = this.material.uniforms;
    camera.updateMatrixWorld();
    u.uBack.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    u.uHer.value.copy(her).y += 1.2;
  }
  dispose(): void {
    this.material.dispose();
  }
}
