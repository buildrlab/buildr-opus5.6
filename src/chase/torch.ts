/**
 * Torchlight. Real lights would make every surface on the island be prepared again, so the finished picture is lit
 * instead: each point on screen is put back in its place in the world, and brightened where a beam falls on it.
 * The beam hanging in the damp air is added up along each line of sight, so grass and walls cut into it.
 */
import * as THREE from 'three';
import type { Quality } from '../core/types';

export const TORCHES = 4;
/** How far each part of a beam gets before a wall stops it: this many slices across it. */
export const SLICES = 9;

const FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap; uniform sampler2D tDepth; uniform mat4 uBack; uniform vec3 uEye;
  uniform vec3 uAt[${TORCHES}]; uniform vec3 uDir[${TORCHES}]; uniform float uOn[${TORCHES}]; uniform vec3 uTint[${TORCHES}]; uniform float uGlass[${TORCHES}];
  uniform float uStop[${TORCHES * SLICES}]; uniform float uRange; uniform float uHalf; uniform vec4 uBounce;
  float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  vec3 place(vec2 uv, float d) { vec4 p = uBack * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  // How much of the light from torch i gets to p, before it thins out with distance.
  float cone(int i, vec3 to, float far) {
    float k = dot(to, uDir[i]) / max(far, 0.001);
    float edge = cos(uHalf * 1.25);
    if (k < edge) return 0.0;
    float spot = smoothstep(edge, cos(uHalf * 0.75), k) * (0.75 + 0.25 * smoothstep(cos(uHalf * 0.45), cos(uHalf * 0.2), k));
    // Which slice of the beam, and whether a wall has stopped it already.
    float round = (to.x * uDir[i].z - to.z * uDir[i].x) / max(0.001, length(to.xz) * length(uDir[i].xz));
    float s = clamp(round / (uHalf * 1.25) * 0.5 + 0.5, 0.0, 1.0) * ${(SLICES - 1).toFixed(1)};
    int a = int(floor(s));
    float stop = min(uStop[i * ${SLICES} + a], uStop[i * ${SLICES} + min(a + 1, ${SLICES - 1})]);
    return spot * (1.0 - smoothstep(stop, stop + 0.7, length(to.xz)));
  }
  void main() {
    vec3 c = texture2D(tMap, vUv).rgb;
    float d = texture2D(tDepth, vUv).r;
    vec3 p = place(vUv, d);
    vec3 way = p - uEye;
    float far = length(way);
    way /= far;
    vec3 n = normalize(cross(dFdx(p), dFdy(p)));
    vec3 lit = vec3(0.0), air = vec3(0.0);
    float jump = hash(gl_FragCoord.xy);
    for (int i = 0; i < ${TORCHES}; i++) {
      if (uOn[i] < 0.01) continue;
      vec3 to = p - uAt[i];
      float m = length(to);
      if (m < uRange * 1.7 && d < 1.0) {
        float fall = 1.0 / (1.0 + m * m * 0.012) * (1.0 - smoothstep(uRange * 0.95, uRange * 1.5, m));
        // Ground seen at a slant takes less, but never nothing: grass stands up in it.
        float face = 0.4 + 0.6 * abs(dot(n, to / m));
        lit += uTint[i] * cone(i, to, m) * fall * face * uOn[i];
      }
      // A match lights a face, and has no beam.
      if (uGlass[i] < 0.5) continue;
      // Steps along the line of sight, close together where it passes nearest the torch: that is where the light changes fast.
      vec3 e = uAt[i] - uEye;
      float mid = dot(e, way), off = max(0.25, length(e - way * mid));
      float a = max(0.3, mid - uRange), b = min(far, mid + uRange);
      // Only where that line is inside the beam, so that every step of it counts.
      vec3 o = uEye - uAt[i];
      float cc = cos(uHalf * 1.25); cc *= cc;
      float wd = dot(way, uDir[i]), od = dot(o, uDir[i]);
      float qa = wd * wd - cc, qb = wd * od + cc * mid, qc = od * od - cc * dot(o, o);
      float disc = qb * qb - qa * qc;
      if (disc > 0.0 && abs(qa) > 1e-5) {
        float root = sqrt(disc), t0 = (-qb - root) / qa, t1 = (-qb + root) / qa;
        if (t0 > t1) { float s = t0; t0 = t1; t1 = s; }
        if (qa < 0.0) { if (od + wd * (t0 + t1) * 0.5 > 0.0) { a = max(a, t0); b = min(b, t1); } else b = a; }
        else if (wd > 0.0) a = max(a, t1);
        else b = min(b, t0);
      } else if (qa < 0.0) b = a;
      if (b > a) {
      float k0 = atan((a - mid) / off), k1 = atan((b - mid) / off), size = (k1 - k0) / float(STEPS), sum = 0.0;
      for (int j = 0; j < STEPS; j++) {
        float turn = k0 + (float(j) + jump) * size, u = tan(turn);
        vec3 q = way * (mid + off * u) - e;
        float r = length(q);
        sum += cone(i, q, r) / (0.35 + r * r * 0.05) * (1.0 - smoothstep(uRange * 0.4, uRange, r)) * off * (1.0 + u * u)
          // Not the air right in front of us, or being caught in it would be all grey.
          * (0.12 + 0.88 * smoothstep(1.0, 9.0, mid + off * u));
      }
      // Looking into the light it glares, across it it only shows.
      float into = max(0.0, dot(uDir[i], -way));
      air += uTint[i] * sum * size * mix(0.085, 0.05, into) * uOn[i];
      }
      // The glass itself.
      float t = mid;
      off = length(e - way * t);
      if (t > 0.0 && t < far + 0.25) {
        float glare = smoothstep(0.75, 1.0, dot(uDir[i], -normalize(e)));
        air += uTint[i] * uOn[i] * (smoothstep(0.055, 0.03, off) * (0.6 + 9.0 * glare) + glare * 0.05 / (0.02 + off * off * 9.0));
      }
    }
    // What comes back off her coat, on to whoever is standing over her.
    if (uBounce.w > 0.01) {
      vec3 to = p - uBounce.xyz;
      float m = length(to);
      vec3 up = dot(n, way) > 0.0 ? -n : n;
      lit += vec3(1.0, 0.8, 0.42) * uBounce.w * (0.3 + 0.7 * max(0.0, dot(up, -to / max(m, 0.01)))) * (1.0 - smoothstep(0.25, 1.5, m));
    }
    // Night has taken nearly all the colour: what is there is brought up, with a floor for the blackest of it.
    float l = dot(c, vec3(0.3, 0.6, 0.1));
    vec3 own = mix(vec3(l), c, 0.85) * 13.0 + vec3(0.035, 0.034, 0.026);
    c += min(own, vec3(1.1)) * lit + air;
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class Torchlight {
  readonly material: THREE.ShaderMaterial;
  readonly at = Array.from({ length: TORCHES }, () => new THREE.Vector3(0, -999, 0));
  readonly dir = Array.from({ length: TORCHES }, () => new THREE.Vector3(0, 0, 1));
  readonly tint = Array.from({ length: TORCHES }, () => new THREE.Color(1.0, 0.86, 0.6));
  /** 1 for a torch, 0 while it is only a match. */
  readonly glass = new Float32Array(TORCHES).fill(1);
  readonly on = new Float32Array(TORCHES);
  readonly stop = new Float32Array(TORCHES * SLICES).fill(99);

  /** A little light off whoever is in the beam: where, and how strong. */
  readonly bounce = new THREE.Vector4();

  constructor(quality: Quality, half: number) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: FRAGMENT.replaceAll('STEPS', quality === 'high' ? '16' : quality === 'medium' ? '11' : '7'),
      uniforms: {
        tMap: { value: null },
        tDepth: { value: null },
        uBack: { value: new THREE.Matrix4() },
        uEye: { value: new THREE.Vector3() },
        uAt: { value: this.at },
        uDir: { value: this.dir },
        uOn: { value: this.on },
        uTint: { value: this.tint },
        uGlass: { value: this.glass },
        uStop: { value: this.stop },
        uRange: { value: 24 },
        uBounce: { value: this.bounce },
        uHalf: { value: half },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
  }

  /** From where the picture is taken. */
  look(camera: THREE.PerspectiveCamera, range: number): void {
    const u = this.material.uniforms;
    camera.updateMatrixWorld();
    u.uBack.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    u.uRange.value = range;
  }

  dispose(): void {
    this.material.dispose();
  }
}
