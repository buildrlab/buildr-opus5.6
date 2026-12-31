import * as THREE from 'three';
import type { Ctx, GameState } from '../core/types';
import { shared, type Atmosphere } from './atmosphere';
import { ATM, LAND } from './glsl';
import type { Island } from './island';
import { LANDTEX, type LandTextures } from './land';
import type { Rand } from './noise';

const BEAM_LENGTH = 1150, BEAM_SPREAD = 0.03, BEAM_START = 0.7;

/** The lighthouse beams: cones of lit mist, marched so that hills cut them and drizzle thickens them. */
export class Beams {
  readonly object = new THREE.Group();
  private meshes: THREE.Mesh[] = [];
  private d = new THREE.Vector3();
  private m = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(tex: LandTextures, steps: number) {
    const L = BEAM_LENGTH, geo = new THREE.CylinderGeometry(BEAM_START + BEAM_SPREAD * L * 1.25, BEAM_START, L, 20, 1, false).translate(0, L / 2, 0);
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...shared, ...tex }, defines: { BEAM: i },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
        vertexShader: 'varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: /* glsl */ `${ATM}\n${LAND}\n${LANDTEX}
          varying vec3 vP;
          float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
          void main() {
            vec4 b = aBeamPos(BEAM), q = aBeamDir(BEAM);
            vec3 o = cameraPosition, v = normalize(vP - o);
            float k = ${BEAM_SPREAD}, r0 = ${BEAM_START}, c2 = 1.0 / (1.0 + k * k * 1.6);
            vec3 m = o - (b.xyz - q.xyz * (r0 / k));
            float dv = dot(v, q.xyz), dm = dot(m, q.xyz);
            float A = dv * dv - c2, B = dv * dm - c2 * dot(v, m), C = dm * dm - c2 * dot(m, m);
            float t0 = gl_FrontFacing ? distance(vP, o) : 0.0, t1 = t0 + 700.0;
            float disc = B * B - A * C;
            if (disc > 0.0 && abs(A) > 1e-7) {
              float s = sqrt(disc), x1 = (-B - s) / A, x2 = (-B + s) / A, near = min(x1, x2), far = max(x1, x2);
              if (A < 0.0) { t0 = max(t0, near); t1 = min(t1, far); }
              else if (dv > 0.0) { t0 = max(t0, far); t1 = max(t1, t0 + 500.0); }
              else if (near > 0.0) t1 = min(t1, near);
            }
            t1 = min(t1, t0 + 900.0);
            t1 = max(t1, t0);
            // samples crowd toward the near end, where the light is densest
            float n = float(${steps}), len = t1 - t0, jt = ign(gl_FragCoord.xy), sum = 0.0;
            for (int i = 0; i < ${steps}; i++) {
              float u = (float(i) + jt) / n, t = t0 + len * u * u, dt = len * 2.0 * u / n;
              vec3 p = o + v * t, w = p - b.xyz;
              float s = dot(w, q.xyz);
              if (s > 0.0 && s < ${BEAM_LENGTH}.0) {
                float R = r0 + s * k, e = length(w - q.xyz * s) / R;
                float body = exp(-e * e * 2.6) + 0.9 * exp(-e * e * 18.0);
                vec2 mq = p.xz * 0.012 + vec2(aTime * 0.02, p.y * 0.02);
                float mist = 0.45 + 1.1 * texture2D(tNoise, mq).r * texture2D(tNoise, mq * 3.1 + 0.3).g;
                float open = max(abs(p.x), abs(p.z)) > 750.0 ? 1.0 : smoothstep(-0.5, 1.5, p.y - skHeight(p.xz));
                if (open <= 0.0 || p.y < aTide) break;
                // squeezed light near the lamp is dense, and thins as the cone widens
                sum += body * mist * open * dt / (R + 2.0) * exp(-s * 0.0016) * smoothstep(${BEAM_LENGTH}.0, 700.0, s);
              }
            }
            float hz = skHaze(o, o + v * min(t0, 1200.0)).w;
            float pw = b.w * (0.20 + 0.30 * aStorm) * (1.0 - hz * 0.75);
            // looking straight down the beam it would pile up into a blunt disc
            pw *= mix(0.12, 1.0, smoothstep(0.02, 0.30, sqrt(max(0.0, 1.0 - dv * dv))));
            vec3 c = vec3(1.0, 0.80, 0.50) * sum * pw;
            gl_FragColor = vec4(c / (1.0 + 0.16 * max(c.r, c.g)), 1.0);
          }`,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 20 + i;
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.meshes.push(mesh);
      this.object.add(mesh);
    }
    this.object.name = 'beams';
  }

  update(cam: THREE.Vector3) {
    const A = shared.uAtm.value;
    for (let i = 0; i < 5; i++) {
      const p = (11 + i) * 4, q = (16 + i) * 4, mesh = this.meshes[i], mat = mesh.material as THREE.ShaderMaterial;
      mesh.visible = A[p + 3] > 0.01;
      if (!mesh.visible) continue;
      this.d.set(A[q], A[q + 1], A[q + 2]);
      mesh.position.set(A[p], A[p + 1], A[p + 2]);
      mesh.quaternion.setFromUnitVectors(this.up, this.d);
      // inside the cone only its far wall can be drawn
      const s = this.m.copy(cam).sub(mesh.position).dot(this.d), off = this.m.addScaledVector(this.d, -s).length();
      const inside = s > -1 && s < BEAM_LENGTH && off < (BEAM_START + s * BEAM_SPREAD) * 1.3 + 0.4;
      mat.side = inside ? THREE.BackSide : THREE.FrontSide;
      mat.depthTest = !inside;
    }
  }
  dispose() { this.meshes.forEach((m) => (m.material as THREE.Material).dispose()); this.meshes[0].geometry.dispose(); }
}

/** Lenses, halos, fires and the singing stones' glow: everything that shines. */
export class Shine {
  readonly object = new THREE.Group();
  private power = { value: [0, 0, 0, 0, 0] };
  private glow: THREE.InstancedBufferAttribute;
  private at: { x: number; y: number; z: number; size: number }[];
  private flame: THREE.InstancedBufferAttribute;
  private fires: Float32Array;
  private lit: boolean[];
  private stones = [0, 0, 0, 0];
  private mats: THREE.ShaderMaterial[] = [];
  private nF: number; private own: number;

  /** `more` are fires of no brazier: they burn by `setFire`. A small one gives light and no flame. */
  constructor(private ctx: Ctx, island: Island, more: { x: number; y: number; z: number; size: number }[] = []) {
    const s = island.sites, bowls = [...s.braziers.map((b) => ({ ...b.bowl, size: b.plain ? 1.35 : 1 })), ...more], F = bowls.length, n = 5 + F + 4;
    this.at = bowls;
    this.own = s.braziers.length;
    this.nF = F;
    this.fires = new Float32Array(F);
    this.lit = bowls.map(() => false);
    // --- the lenses: stacked prisms of glass round a flame
    const geos: number[] = [], nor: number[] = [], id: number[] = [], at: number[] = [];
    s.lighthouses.forEach((l, i) => {
      const R = i === 4 ? 1.15 : i === 3 ? 1.0 : 0.82, Hh = i === 4 ? 1.35 : 0.95, seg = 20, rows = 15;
      const P = (a: number, k: number) => {
        const t = k / rows, u = t * 2 - 1, ridge = k % 2 ? 0.075 : 0;
        const rad = R * (Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 3.2) * 0.72)) * 0.78 + 0.12 + ridge);
        return [l.lamp.x + Math.sin(a) * rad, l.lamp.y + 0.25 + u * Hh, l.lamp.z + Math.cos(a) * rad];
      };
      for (let k = 0; k < rows; k++) for (let j = 0; j < seg; j++) {
        const a = (j / seg) * 6.28318, b = ((j + 1) / seg) * 6.28318, p = P(a, k), q = P(b, k), u = P(b, k + 1), v = P(a, k + 1);
        const tilt = k % 2 ? -0.7 : 0.7;
        [p, q, u, p, u, v].forEach((w, c) => { const v0 = c === 1 || c === 2 || c === 4 ? b : a; geos.push(...w); nor.push(Math.sin(v0), -tilt, Math.cos(v0)); id.push(i); at.push((c === 1 || c === 2 || c === 4 ? j + 1 : j) / seg, c === 2 || c > 3 ? k + 1 : k); });
      }
    });
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(geos, 3));
    lg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    lg.setAttribute('aId', new THREE.Float32BufferAttribute(id, 1));
    lg.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2));
    const lens = new THREE.ShaderMaterial({
      transparent: true, premultipliedAlpha: true, depthWrite: false,
      uniforms: { ...shared, uPower: this.power }, side: THREE.DoubleSide,
      vertexShader: 'attribute float aId; attribute vec2 aAt; varying float vId; varying vec2 vAt; varying vec3 vP, vN; void main() { vId = aId; vAt = aAt; vP = position; vN = normalize(normal); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `${ATM}\nuniform float uPower[5]; varying float vId; varying vec2 vAt; varying vec3 vP, vN;
        void main() {
          float pw = 0.0; for (int i = 0; i < 5; i++) if (abs(vId - float(i)) < 0.5) pw = uPower[i];
          vec3 v = normalize(vP - cameraPosition), n = normalize(vN);
          float f = pow(max(1.0 - abs(dot(v, n)), 0.0), 3.0);
          // four bull's-eyes round the waist, prism rings above and below
          vec2 e = vec2((fract(vAt.x * 4.0) - 0.5) * 7.6, vAt.y - 7.5);
          float rr = length(e), eye = smoothstep(3.7, 3.5, rr);
          float wave = mix(vAt.y * 0.5 + 0.5, rr * 0.85, eye), w = fwidth(wave);
          float line = abs(fract(wave) - 0.5) * 2.0;
          float edge = smoothstep(1.0 - max(0.16, w * 2.5), 1.0, line) * min(1.0, 0.16 / max(w * 2.0, 1e-3) + 0.25);
          float rim = smoothstep(0.35, 0.0, abs(rr - 3.6)) * 0.6;
          vec3 up = skAir(normalize(reflect(v, n) * vec3(1.0, 0.6, 1.0) + vec3(0.0, 0.35, 0.0)));
          vec3 c = up * (0.05 + 0.40 * f + 0.55 * max(edge, rim));
          c += aSunCol * pow(max(dot(reflect(v, n), aSunDir), 0.0), 60.0) * 1.2;
          float a = clamp(0.07 + 0.30 * f + 0.42 * max(edge, rim), 0.0, 0.85);
          float near = mix(0.45, 1.0, smoothstep(5.0, 45.0, distance(vP, cameraPosition)));
          vec3 warm = vec3(1.0, 0.62, 0.25);
          c += warm * pw * near * (0.30 + 1.1 * max(edge, rim) + 3.4 * exp(-rr * rr * 0.55) + 0.5 * (1.0 - f));
          a = clamp(a + pw * 0.28 * near, 0.0, 0.92);
          float hz = skHaze(cameraPosition, vP).w * (1.0 - 0.7 * min(pw, 1.0));
          gl_FragColor = vec4(c * (1.0 - hz), a * (1.0 - hz));
        }`,
    });
    this.mats.push(lens);
    const lm = new THREE.Mesh(lg, lens);
    lm.renderOrder = 19;
    this.object.add(lm);

    // --- halos
    const quad = new THREE.PlaneGeometry(2, 2);
    const inst = (pos: { x: number; y: number; z: number }[], kind: number[]) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', quad.getAttribute('position'));
      g.setIndex(quad.getIndex());
      g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(pos.flatMap((p) => [p.x, p.y, p.z])), 3));
      g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kind), 1));
      const a = new THREE.InstancedBufferAttribute(new Float32Array(pos.length), 1);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aOn', a);
      g.instanceCount = pos.length;
      return { g, a };
    };
    const H = inst([...s.lighthouses.map((l) => ({ ...l.lamp, y: l.lamp.y + 0.2 })), ...bowls.map((b) => ({ x: b.x, y: b.y + (b.size > 0.1 ? 0.45 : 0), z: b.z })), ...s.chimes.map((c) => ({ ...c.top, y: c.top.y - 0.9 }))],
      [...Array(5).fill(0), ...bowls.map((b) => (b.size > 0.1 ? 1 : 1.4)), 2, 2.1, 2.2, 2.3]);
    this.glow = H.a;
    const halo = new THREE.ShaderMaterial({
      uniforms: { ...shared }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `${ATM}\nattribute vec3 aPos; attribute float aKind, aOn; varying vec2 vQ; varying vec3 vC; varying float vK, vUp;
        void main() {
          vQ = position.xy;
          float d = distance(aPos, cameraPosition);
          // from the foot of a tower its gallery hides the lamp itself, and only the glow shows
          vK = aKind < 0.5 ? smoothstep(0.72, 0.42, (aPos.y - cameraPosition.y) / d) : 1.0;
          float size = aKind < 0.5 ? max(7.5, d * 0.028) : aKind < 1.5 ? max(3.4, d * 0.013) : 2.6;
          vec4 mv = viewMatrix * vec4(aPos, 1.0);
          mv.xyz += normalize(-mv.xyz) * min(aKind < 0.5 ? 5.0 : size * 0.35, d * 0.4);
          mv.xy += position.xy * size * step(0.004, aOn);
          float hz = skHaze(cameraPosition, aPos).w, dark = 0.35 + 0.65 * max(aNight, aStorm);
          if (aKind < 0.5) dark *= mix(0.30, 1.0, smoothstep(6.0, 45.0, d));
          vec3 sc = aKind < 2.05 ? vec3(1.0, 0.62, 0.20) : aKind < 2.15 ? vec3(0.16, 0.95, 0.80) : aKind < 2.25 ? vec3(0.62, 0.40, 1.0) : vec3(1.0, 0.34, 0.52);
          vK *= aKind > 0.5 && aKind < 1.2 ? 0.28 : 1.0;
          vC = (aKind < 0.5 ? vec3(1.0, 0.76, 0.44) * 2.2 : aKind < 1.5 ? vec3(1.0, 0.45, 0.14) * 0.85 : sc * 0.7) * aOn * (1.0 - hz * 0.6) * dark;
          vUp = aKind > 0.5 && aKind < 1.5 ? position.y * size + (aKind < 1.2 ? 0.45 : 0.3) : 9.0; // over the ground: a fire's card goes down into it, and must be gone by then
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying vec2 vQ; varying vec3 vC; varying float vK, vUp; void main() { float r = length(vQ); if (r > 1.0) discard; float e = 1.0 - r; gl_FragColor = vec4(vC * (0.10 * e * e + 0.9 * vK * pow(e, 7.0)) * smoothstep(0.02, 0.85, vUp), 1.0); }',
    });
    this.mats.push(halo);
    const hm = new THREE.Mesh(H.g, halo);
    hm.frustumCulled = false; hm.renderOrder = 30;
    this.object.add(hm);

    // --- flames: a few sheets of tongues behind each card, one in front of the other, so it has a near side and a far side and
    // changes as you go round it. Each sheet is smooth by itself: stepping through one thin skin of fire left it speckled.
    const X = inst(bowls, bowls.map((b) => b.size));
    this.flame = X.a;
    const sheets = this.ctx.quality === 'low' ? 5 : this.ctx.quality === 'medium' ? 6 : 8;
    const fire = new THREE.ShaderMaterial({
      uniforms: { ...shared }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // it glows, and it also hides a little of what is behind: against a bright sky a flame is still orange
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `${ATM}\nattribute vec3 aPos; attribute float aKind, aOn; varying vec2 vQ; varying vec3 vP; varying vec4 vFoot; varying float vOn;
        void main() {
          vQ = vec2(position.x, position.y * 0.5 + 0.5); vOn = aOn; vFoot = vec4(aPos, aKind);
          vec3 r = normalize(vec3(cameraPosition.z - aPos.z, 0.0, aPos.x - cameraPosition.x));
          float h = 2.9 * aKind;
          vP = aPos + r * position.x * 0.95 * aKind + vec3(0.0, vQ.y * h - 0.2, 0.0);
          vP.xz += aWindDir * vQ.y * vQ.y * h * (0.10 + 0.34 * aWindPow);
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, step(0.01, aOn));
        }`,
      fragmentShader: /* glsl */ `${ATM}\nuniform sampler2D tNoise; varying vec2 vQ; varying vec3 vP; varying vec4 vFoot; varying float vOn;
        float dice(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        vec2 lean(float y) { float q = clamp((y * vFoot.w + 0.2) / (2.9 * vFoot.w), 0.0, 1.0); return aWindDir * q * q * 2.9 * (0.10 + 0.34 * aWindPow); }
        void main() {
          float t = aTime, seed = fract((vFoot.x + vFoot.z) * 0.173), k = vFoot.w;
          vec3 ro = (cameraPosition - vFoot.xyz) / k, rd = normalize(vP - cameraPosition);
          float flat0 = max(length(rd.xz), 0.30), y1 = (vP.y - vFoot.y) / k;
          float mid = -dot(ro.xz - lean(y1), rd.xz) / (flat0 * flat0);
          vec3 sum = vec3(0.0); float hide = 0.0, tall = (0.35 + 0.65 * vOn) * (1.02 + 0.10 * sin(t * 2.1 + seed * 9.0) * sin(t * 3.7));
          for (int i = 0; i < ${sheets}; i++) {
            float at = (float(i) + 0.5) / ${sheets}.0 - 0.5;
            vec3 p = ro + rd * (mid + at * 0.60 / flat0); float y = p.y + 0.02;
            if (y < 0.0 || y > 1.75) continue;
            p.xz -= lean(p.y);
            // hot gas rolls as it rises
            float n1 = texture2D(tNoise, vec2(p.x * 0.30 + seed, y * 0.22 - t * 0.42)).r, n2 = texture2D(tNoise, vec2(p.z * 0.30 + 0.37, y * 0.22 - t * 0.47 + seed)).r;
            p.xz += (vec2(n1, n2) - 0.5) * 0.80 * min(y, 1.0);
            // and tears into tongues, with finer ones licking up between them
            float u = p.x * 0.8 + p.z * 0.6, v = p.z * 0.8 - p.x * 0.6;
            float a = texture2D(tNoise, vec2(u * 1.35 + seed + at, y * 0.34 - t * 0.66)).r, b = texture2D(tNoise, vec2(v * 1.35 + 0.5 - at, y * 0.36 - t * 0.74)).r;
            float lick = texture2D(tNoise, vec2((u + v) * 2.9 + at * 3.0, y * 0.62 - t * 1.25)).r;
            float r = length(p.xz) / mix(0.37, 0.13, smoothstep(0.0, 1.25, y));
            float f = 0.80 - 1.15 * r * r - y / (1.12 * tall) - 1.2 * smoothstep(0.80, 1.5, y) + (a + b - 1.0) * (1.1 + 2.1 * y) + (lick - 0.5) * (0.5 + 1.1 * y);
            if (f < 0.0) continue;
            // red where it meets the air, and yellow at the heart of it
            float thick = smoothstep(0.0, 0.20, f), heart = smoothstep(0.25, 1.05, f) * (1.0 - 0.45 * y), root = smoothstep(0.0, 0.22, y);
            vec3 c = mix(vec3(0.75, 0.10, 0.009), vec3(1.35, 0.324, 0.038), smoothstep(0.0, 0.40, f));
            c = mix(c, vec3(2.6, 1.09, 0.22), heart * heart) * mix(0.55, 1.3, lick) * mix(0.35, 1.0, root);
            sum += c * thick * (1.0 - hide * 0.75);
            hide += (1.0 - hide) * thick * mix(0.45, 0.80, heart) * mix(0.5, 1.0, root) * ${(2.75 / sheets).toFixed(3)};
          }
          vec3 col = sum * ${(2.15 / sheets).toFixed(3)};
          // a little smoke above, seen only by day
          { float up = smoothstep(0.42, 0.62, vQ.y) * smoothstep(1.0, 0.72, vQ.y), w = vQ.x / (0.30 + 0.55 * vQ.y);
            float sm = texture2D(tNoise, vec2(vQ.x * 0.16 + seed, vQ.y * 0.30 - t * 0.10)).r * 0.6 + texture2D(tNoise, vec2(vQ.x * 0.42 + seed, vQ.y * 0.62 - t * 0.21)).r * 0.4;
            float m = 0.42 * up * smoothstep(1.0, 0.2, abs(w)) * smoothstep(0.42, 0.66, sm) * (1.0 - hide);
            col += (aAmbSky * 0.55 + aSunCol * 0.10) * 0.55 * m; hide += m; }
          // sparks go up in ones and twos, wander, and die
          for (int q = 0; q < 2; q++) {
            float sc = 5.0 + 3.0 * float(q);
            vec2 g = vec2((vQ.x + 0.22 * sin(vQ.y * 5.0 + t * 1.3 + float(q) * 2.0) * vQ.y) * sc, vQ.y * sc * 1.5 - t * (1.5 + 0.8 * float(q)));
            float rn = dice(floor(g) + 17.0 * float(q) + 3.0 + floor(seed * 50.0));
            vec2 at = fract(g) - 0.5 - 0.3 * vec2(rn * 11.0 - floor(rn * 11.0) - 0.5, 0.0);
            col += vec3(1.0, 0.42, 0.10) * 5.0 * step(0.90, rn) * smoothstep(0.045, 0.010, length(at * vec2(1.0, 0.45))) * smoothstep(1.0, 0.45, vQ.y) * smoothstep(0.95, 0.5, abs(vQ.x));
          }
          gl_FragColor = vec4(col, hide) * vOn * smoothstep(1.0, 0.86, abs(vQ.x));
        }`,
    });
    this.mats.push(fire);
    const fm = new THREE.Mesh(X.g, fire);
    fm.frustumCulled = false; fm.renderOrder = 28;
    this.object.add(fm);
    this.object.name = 'shine';
    void n;
  }
  setBrazier(i: number, on: boolean) { if (i < this.own) this.lit[i] = on; }
  /** The fires of no brazier, in the order they were given */
  setFire(i: number, on: boolean) { if (this.own + i < this.nF) this.lit[this.own + i] = on; }
  /** Every fire with a flame to it that is burning, for the sound of them */
  burning() { return this.at.filter((f, i) => this.lit[i] && f.size > 0.1 && f.y > -100); }
  /** The nearest fire that is burning, for the ground round it */
  near(eye: THREE.Vector3, out: THREE.Vector4) {
    const p = this.at, g = this.glow.array as Float32Array; let best = 60 * 60; out.w = 0;
    for (let i = 0; i < this.nF; i++) { const d = (p[i].x - eye.x) ** 2 + (p[i].z - eye.z) ** 2; if (this.fires[i] > 0.01 && d < best) { best = d; out.set(p[i].x, p[i].y + 0.55, p[i].z, g[5 + i] * (p[i].size > 0.1 ? 4.2 : 1.2)); } }
  }
  setChime(i: number, v: number) { this.stones[i] = v; }
  chime(i: number) { return this.stones[i]; }
  /** Glow of the lit fires, for the built things round them */
  update(dt: number, atm: Atmosphere, t: number) {
    const g = this.glow.array as Float32Array, f = this.flame.array as Float32Array;
    for (let i = 0; i < 5; i++) { this.power.value[i] = atm.lampPower[i]; g[i] = atm.lampPower[i]; }
    for (let i = 0; i < this.nF; i++) {
      this.fires[i] += ((this.lit[i] ? 1 : 0) - this.fires[i]) * Math.min(1, dt * 3);
      f[i] = this.fires[i];
      g[5 + i] = this.fires[i] * (0.85 + 0.15 * Math.sin(t * 9 + i * 2) * Math.sin(t * 5.3 + i));
    }
    for (let i = 0; i < 4; i++) g[5 + this.nF + i] = this.stones[i];
    this.glow.needsUpdate = this.flame.needsUpdate = true;
    void this.ctx;
  }
  dispose() { this.mats.forEach((m) => m.dispose()); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}

/** Rain in the air, drops bursting on the ground, and lightning. */
export class Weather {
  readonly object = new THREE.Group();
  private rain: THREE.Mesh;
  private splash: THREE.Mesh;
  private bolt: THREE.Mesh;
  private boltU = { uOn: { value: 0 } };
  private rate = { value: 0 };
  private r: Rand;
  private next = 4;
  private age = 0;
  private was = true;
  private life = 0;
  private again = 0;
  private hit = new THREE.Vector3();
  private f = new THREE.Vector3();
  private pos: Float32Array;

  constructor(private ctx: Ctx, tex: LandTextures, private atm: Atmosphere, private heightAt: (x: number, z: number) => number) {
    const r = (this.r = ctx.rng('world/weather')), q = ctx.quality, n = q === 'high' ? 5200 : q === 'medium' ? 2800 : 1000;
    const make = (count: number, v: string, f: string) => {
      const p = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(), s = new Float32Array(count * 4);
      g.setAttribute('position', p.getAttribute('position')); g.setIndex(p.getIndex());
      for (let i = 0; i < s.length; i++) s[i] = r();
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4));
      g.instanceCount = count;
      const m = new THREE.ShaderMaterial({ uniforms: { ...shared, ...tex, uRate: this.rate }, vertexShader: v, fragmentShader: f, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const o = new THREE.Mesh(g, m);
      o.frustumCulled = false; o.visible = false;
      this.object.add(o);
      return o;
    };
    this.rain = make(n, /* glsl */ `${ATM}\n${LANDTEX}\nattribute vec4 aSeed; uniform float uRate; varying float vA, vS; varying vec2 vQ;
      void main() {
        bool barred = aHold.w > 0.5; // seen from the cell through one small window, the same drops fall closer together
        vec3 box = barred ? vec3(13.0, 13.0, 13.0) : vec3(34.0, 20.0, 34.0);
        bool snow = aFlakes > 0.0;
        float sp = snow ? 0.75 + aSeed.w * 0.55 : 19.0 + aSeed.w * 6.0, drift = snow ? 1.5 : 9.0;
        vec3 fall = vec3(aWindDir.x * aWindPow * drift, -sp, aWindDir.y * aWindPow * drift);
        vec3 look = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
        vec3 c = cameraPosition + look * (barred ? 7.5 : 12.0);
        vec3 p = aSeed.xyz * box + fall * aTime;
        p += floor((c - p) / box + 0.5) * box;
        if (snow) p.xz += vec2(sin(aTime * 0.9 + aSeed.x * 40.0), cos(aTime * 0.7 + aSeed.y * 40.0)) * (0.25 + 0.35 * aSeed.z);
        float d = distance(p, cameraPosition);
        vec3 dir = normalize(fall), side = normalize(cross(dir, p - cameraPosition));
        float len = 0.75 + 0.5 * aSeed.w;
        float g = max(max(abs(p.x), abs(p.z)) > 750.0 ? -40.0 : skHeight(p.xz), aTide);
        vA = step(aSeed.w, uRate) * smoothstep(1.2, 3.5, d) * smoothstep(17.0, 9.0, d) * step(g, p.y);
        if (aHold.w > 0.5) { vec3 hq = skHoldAt(p); if (abs(hq.x) < 4.7 && abs(hq.z) < 2.9 && hq.y < 9.0) vA = 0.0; } // not under the lock-up's roof
        vQ = position.xy; vS = max(dot(normalize(p - cameraPosition), aSunDir), 0.0);
        if (snow) {
          float size = 0.022 + 0.030 * fract(aSeed.x * 7.3) + d * 0.0011;
          p += (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * size;
        } else p += dir * position.y * len + side * position.x * (0.0035 + d * 0.0009);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, step(0.001, vA));
      }`, /* glsl */ `${ATM}\nvarying float vA, vS; varying vec2 vQ;
      void main() {
        float a = vA * (1.0 - abs(vQ.y) * 2.0) * (1.0 - abs(vQ.x) * 1.6) * 0.30;
        if (aFlakes > 0.0) { gl_FragColor = vec4(aAmbSky * 0.85 + aSunCol * 0.16 + aHorizon * 0.25 + 0.03, vA * smoothstep(0.5, 0.12, length(vQ)) * 0.85); } else
        // in a sun shower every drop is lit, and those toward the sun blaze
        gl_FragColor = vec4(aHorizon * 1.15 + aAmbSky * 0.2 + aFlash * 0.8 + aSunCol * aRain * (0.10 + 0.9 * vS * vS * vS), a * (1.0 + aRain * (0.3 + vS)));
        if (aHold.w > 0.5 && aFlakes <= 0.0) { gl_FragColor.rgb += vec3(0.20, 0.25, 0.32); gl_FragColor.a *= 1.7; } // the moon on it, against dark ground
      }`);
    this.splash = make(Math.round(n / 7), /* glsl */ `${ATM}\n${LANDTEX}\nattribute vec4 aSeed; uniform float uRate; varying float vA, vT; varying vec2 vQ;
      void main() {
        float per = 0.45 + aSeed.z * 0.3, cyc = aTime / per + aSeed.w * 9.0, k = floor(cyc);
        vT = fract(cyc);
        vec2 rnd = fract(sin(vec2(k * 12.98 + aSeed.x * 91.0, k * 78.23 + aSeed.y * 57.0)) * 43758.5);
        vec3 look = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
        vec2 xz = cameraPosition.xz + look.xz * 9.0 + (rnd - 0.5) * 22.0;
        float g = max(max(abs(xz.x), abs(xz.y)) > 750.0 ? -40.0 : skHeight(xz), aTide);
        vec3 p = vec3(xz.x, g + 0.03, xz.y);
        vA = step(aSeed.w, uRate) * smoothstep(16.0, 6.0, distance(p, cameraPosition)) * step(aTide + 0.02, g); // the sea draws its own rings
        if (aHold.w > 0.5) { vec3 hq = skHoldAt(p); if (abs(hq.x) < 4.7 && abs(hq.z) < 2.9) vA = 0.0; }
        vQ = position.xy * 2.0;
        p.xyz += (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(0.0, position.y + 0.5, 0.0) * (1.0 - vT)) * (0.05 + 0.07 * sqrt(vT)); p.y += 0.01;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, step(0.001, vA));
      }`, /* glsl */ `${ATM}\nvarying float vA, vT; varying vec2 vQ;
      void main() {
        float crown = smoothstep(1.0, 0.0, length(vQ * vec2(1.0, 1.5) + vec2(0.0, 0.5))) * (0.55 + 0.45 * sin(vQ.x * 9.0 + vA * 40.0));
        gl_FragColor = vec4(aHorizon * 1.6 + aAmbSky * 0.3, crown * vA * (1.0 - vT) * (1.0 - vT) * 0.45);
      }`);
    this.rain.renderOrder = 40; this.splash.renderOrder = 39;

    this.pos = new Float32Array(120 * 6 * 3 * 2);
    const g = new THREE.BufferGeometry();
    const pa = new THREE.BufferAttribute(this.pos, 3), sa = new THREE.BufferAttribute(new Float32Array(this.pos.length / 3), 1);
    pa.setUsage(THREE.DynamicDrawUsage); sa.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', pa); g.setAttribute('aSide', sa);
    this.bolt = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.boltU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'attribute float aSide; varying float vS; void main() { vS = aSide; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uOn; varying float vS; void main() { float e = 1.0 - abs(vS); gl_FragColor = vec4((vec3(0.45, 0.6, 1.0) * e * e * 2.0 + vec3(9.0) * pow(e, 9.0)) * uOn, 1.0); }',
    }));
    this.bolt.frustumCulled = false; this.bolt.visible = false; this.bolt.renderOrder = 12;
    this.object.add(this.bolt);
    this.object.name = 'weather';
    // The one shot of the open sea has to have its lightning, early enough for the thunder to follow.
    this.ctx.events.on('saga:shot', ({ of }) => { if (of === 'sea') this.next = this.age + 1.6; });
    // and the great sea of the call-out comes with it behind
    this.ctx.events.on('callout:beat', ({ what }) => { if (what === 'sea') this.next = this.age + 2.2; });
  }

  /** Fork from cloud to ground, somewhere in front of the camera. */
  private strike(storm: number) {
    const r = this.r, cam = this.ctx.camera, f = this.f;
    cam.getWorldDirection(f);
    // to the right of the middle, where the title leaves room
    const a = Math.atan2(f.x, f.z) - (0.05 + r() * 0.42), d = 850 + r() * 900;
    const x = cam.position.x + Math.sin(a) * d, z = cam.position.z + Math.cos(a) * d, y0 = Math.max(0, this.heightAt(x, z)), y1 = 560;
    this.hit.set(x, y0 + 120, z);
    const rx = Math.cos(a), rz = -Math.sin(a), side = (this.bolt.geometry.getAttribute('aSide') as THREE.BufferAttribute), P = this.pos, S = side.array as Float32Array;
    let o = 0;
    const seg = (ax: number, ay: number, bx: number, by: number, w: number) => {
      if (o + 6 > P.length / 3) return;
      const l = Math.hypot(bx - ax, by - ay) || 1, nx = (-(by - ay) / l) * w, ny = ((bx - ax) / l) * w;
      const V = (u: number, v: number, s: number) => { P[o * 3] = x + rx * u; P[o * 3 + 1] = v; P[o * 3 + 2] = z + rz * u; S[o++] = s; };
      V(ax - nx, ay - ny, -1); V(ax + nx, ay + ny, 1); V(bx + nx, by + ny, 1); V(ax - nx, ay - ny, -1); V(bx + nx, by + ny, 1); V(bx - nx, by - ny, -1);
    };
    const run = (u: number, v: number, end: number, w: number, drift: number, depth: number) => {
      while (v > end) {
        const nu = u + (r() - 0.5) * 38 + drift, nv = v - (12 + r() * 26);
        seg(u, v, nu, Math.max(nv, end), w * d * 0.0011);
        if (depth < 2 && r() < 0.17) run(nu, nv, Math.max(end, nv - 60 - r() * 170), w * 0.45, (r() < 0.5 ? -1 : 1) * (9 + r() * 12), depth + 1);
        u = nu; v = nv;
      }
    };
    run((r() - 0.5) * 120, y1, y0, 5, 0, 0);
    this.bolt.geometry.setDrawRange(0, o);
    this.bolt.geometry.getAttribute('position').needsUpdate = true;
    side.needsUpdate = true;
    const strength = 0.6 + 0.4 * storm;
    this.life = 0.42; this.again = 0.13;
    this.atm.strike(this.hit, this.calm ? strength * 0.22 : strength);
    this.ctx.events.emit('weather:lightning', { position: this.hit.clone(), strength });
  }

  update(dt: number, state: GameState) {
    const s = state.storm;
    const flakes = this.atm.flakes;
    this.rate.value = flakes > 0 ? flakes : Math.min(1, Math.max(0, (s - 0.42) / 0.43, 0.62 * this.atm.moods.shower, this.atm.looks.rain));
    { const q = this.atm.looks.squalls; if (q > 0) this.rate.value *= 1 - q * 0.62 * (1 - this.atm.squalls.hit); } // hard while a squall is over her, and a lull after it
    this.rain.visible = this.rate.value > 0.01;
    this.splash.visible = this.rain.visible && flakes <= 0;
    this.age += dt;
    // one bolt early in the title, one soon after play begins
    if (this.was && !state.cinematic) this.next = Math.min(this.next, this.age + 5);
    this.was = state.cinematic;
    if (this.age > this.next) {
      if (s > 0.5) this.strike(s);
      this.next = this.age + 6 + this.r() * 6;
    }
    if (this.life > 0) {
      this.life -= dt;
      if (this.again > 0 && (this.again -= dt) <= 0 && !this.calm) this.atm.strike(this.hit, 0.8);
      const k = Math.max(0, this.life / 0.42);
      this.boltU.uOn.value = k * (0.55 + 0.45 * Math.sin(this.age * 95));
      this.bolt.visible = this.life > 0;
    } else this.bolt.visible = false;
  }
  /** For stills */
  strikeNow() { this.strike(1); }
  /** Lightning is a glow behind the cloud, and does not flicker. */
  calm = false;
  dispose() { this.object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); }
}
