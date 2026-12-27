import * as THREE from 'three';
import type { Ctx, GameState } from '../core/types';
import { LIGHT_IDS } from '../core/types';
import { ATM, ATM_SLOTS, LAND } from './glsl';
import { clamp, lerp, smooth } from './noise';
import { Moods } from './moods';
import { Looks } from './looks';
import { Squalls } from './squall';

/** Uniforms every material in the scene receives, by reference. */
export const shared = {
  uAtm: { value: new Float32Array(ATM_SLOTS * 4) },
  tSunMap: { value: null as THREE.Texture | null },
  tNoise: { value: null as THREE.Texture | null },
  /** the ground's tiles (grain.ts) and its height, for whatever stands on it */
  tGrain: { value: null as THREE.Texture | null },
  tGrainN: { value: null as THREE.Texture | null },
  tHeight: { value: null as THREE.Texture | null },
};

/** The one room there is. While `on`, its fire, lamps and window light everything and the weather stays out. Set by snug.ts. */
export const room = {
  on: false, flicker: 1, centre: new THREE.Vector3(), half: new THREE.Vector3(),
  fire: new THREE.Vector3(), lamps: [new THREE.Vector3(), new THREE.Vector3()], window: new THREE.Vector3(),
};

/** The passage tomb's door and way in, set by tomb.ts, and what the sun is doing there, worked out below. */
export const tomb = {
  here: false, on: false, at: new THREE.Vector3(), s: 0, c: 1, glow: 0,
  /** metres aside and down the light moves for each metre in, and how strong it is */
  slew: 0, dip: 0, sun: 0,
};

let installed = false;
/**
 * Teach three's own materials about this world's air and light, once, so the dog, the player
 * and anything else drawn with a standard material sits in the same haze, mountain shadow,
 * cloud shadow and lighthouse beam as the land does.
 */
export function installAtmosphere() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk as Record<string, string>;
  // A flame is not a point: right beside it the light levels off instead of growing without end, and the further it
  // carries, the bigger it is taken to be. Without this a lantern burns its own bearer white.
  const point = '1.0 / max( pow( lightDistance, decayExponent ), 0.01 )';
  if (!C.lights_pars_begin.includes(point)) throw new Error('three: distance falloff has changed');
  C.lights_pars_begin = C.lights_pars_begin.replace(point, '1.0 / max( length( vec2( pow( lightDistance, decayExponent ), 0.13 * min( cutoffDistance, 26.0 ) ) ), 0.01 )');
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth;\n varying vec3 vFogView;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vFogDepth = -mvPosition.z;\n vFogView = mvPosition.xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogView;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear; uniform float fogFar;
    #endif
    ${ATM}
  #endif`;
  C.fog_fragment = `#ifdef USE_FOG
    { vec3 skP = cameraPosition + (vec4(vFogView, 0.0) * viewMatrix).xyz;
      vec4 skF = skHaze(cameraPosition, skP);
      #ifdef SK_ADDITIVE
        gl_FragColor.rgb *= 1.0 - skF.w;
      #else
        gl_FragColor.rgb = mix(gl_FragColor.rgb, skF.rgb, skF.w);
      #endif
    }
  #endif`;
  C.lights_pars_begin += `\n${ATM}\n${LAND}\n`;
  C.lights_fragment_begin = C.lights_fragment_begin
    .replace('vec3 geometryPosition = - vViewPosition;', `vec3 geometryPosition = - vViewPosition;
      vec3 skWorld = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
      vec3 skIn = skTomb(skWorld);
      float skSun = skSunAt(skWorld) * (1.0 - skIn.z);
      float skWarm = 0.0; // where a lantern reaches, the eye sees colours again: grey ground in an orange light and a blue sky came out pink
      #if NUM_POINT_LIGHTS > 0
        if (aSilver > 0.0) { vec3 skL = pointLights[ 0 ].position - geometryPosition; skWarm = min(1.0, pointLights[ 0 ].color.r) * exp(-dot(skL, skL) * 0.022); }
      #endif
      if (aSilver > 0.0) material.diffuseColor = mix(mix(material.diffuseColor, vec3(dot(material.diffuseColor, vec3(0.28, 0.58, 0.14))) * vec3(0.94, 1.0, 1.06), aSilver * (1.0 - skIn.z)), material.diffuseColor * vec3(0.92, 1.16, 0.86), skWarm);`)
    .replace('getDirectionalLightInfo( directionalLight, directLight );',
      'getDirectionalLightInfo( directionalLight, directLight );\n directLight.color *= skSun;');
  // The ground under a lantern gives its light back, up under a coat and round to the side that is turned away.
  const ambient = 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );';
  if (!C.lights_fragment_begin.includes(ambient)) throw new Error('three: ambient light has changed');
  C.lights_fragment_begin = C.lights_fragment_begin.replace(ambient, `${ambient}
    #if defined( STANDARD ) && ( NUM_POINT_LIGHTS > 0 )
      { vec3 skB = pointLights[ 0 ].position - ( viewMatrix * vec4( 0.0, 0.8, 0.0, 0.0 ) ).xyz - geometryPosition;
        float skD = dot( skB, skB );
        irradiance += pointLights[ 0 ].color * vec3( 0.95, 1.0, 0.8 ) * 0.11 * ( 0.55 + 0.45 * dot( skB, geometryNormal ) * inversesqrt( skD + 1e-4 ) ) / ( 1.0 + 1.1 * skD ); }
    #endif`);
  C.lights_fragment_end += `
    { vec3 skN = (vec4(geometryNormal, 0.0) * viewMatrix).xyz;
      // lightning lights one side of things, and leaves the other black
      if (aFlash > 0.0 && aRoom.w < 0.5) reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.62, 0.76, 1.0) * aFlash * (1.0 - skIn.z) * 2.6 * max(dot(skN, normalize(aFlashPos + vec3(0.0, 160.0, 0.0) - skWorld)), 0.0);
      if (aRoom.w > 0.5) { reflectedLight.indirectDiffuse *= skRoomAO(skWorld); reflectedLight.directDiffuse += diffuseColor.rgb * skRoom(skWorld, skN) * (0.35 + 0.65 * skRoomAO(skWorld)); }
      else if (aHold.w > 0.5 && skIn.z > 0.5 && skHoldIn(skHoldAt(skWorld))) { // by the moon alone, behind the shut door of the cell, there is hardly any colour left in things
        float moonlit = smoothstep(0.62, 0.78, skHoldAt(skWorld).x) * mix(0.45, 1.0, aHoldWay.z);
        vec3 own = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.28, 0.58, 0.14))) * vec3(0.98, 1.0, 1.02), 0.16 * moonlit);
        reflectedLight.indirectDiffuse *= skIn.x; reflectedLight.directDiffuse += own * skHold(skWorld, skN, cameraPosition); }
      else if (aCaveOn.y > 0.5 && skIn.z > 0.0) {
        reflectedLight.indirectDiffuse *= skIn.x;
        reflectedLight.directDiffuse += diffuseColor.rgb * mix(skBeams(skWorld, skN), aCaveOn.y > 1.5 ? skMagLight(skWorld, skN) : skCaveLight(skWorld, skN), skIn.z);
      } else if (skIn.z > 0.5) {
        // the roof lets in what it lets in: no shadow map is fine enough for a slot of light seventeen metres long
        vec3 away = aTomb.xyz + vec3(aTombWay.x * 15.4, 1.62, aTombWay.y * 15.4) - skWorld; float ad = dot(away, away);
        reflectedLight.indirectDiffuse *= skIn.x;
        reflectedLight.directDiffuse += diffuseColor.rgb * (vec3(1.0, 0.68, 0.34) * aTombLean.z * skIn.y * (0.25 + 0.75 * max(dot(skN, aSunDir), 0.0)) * 3.0
          + vec3(1.0, 0.60, 0.26) * aTombWay.z * (0.25 + 0.75 * max(dot(skN, away) * inversesqrt(ad + 1e-3), 0.0)) * 1.5 / (0.8 + ad * 0.16)
          + vec3(1.0, 0.72, 0.42) * aTombLean.z * 0.085);
      } else reflectedLight.directDiffuse += diffuseColor.rgb * skBeams(skWorld, skN); }`;

  // Hand the uniforms to every program. An accessor keeps materials that set their own
  // onBeforeCompile working too.
  const mine = new WeakMap<THREE.Material, (s: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => void>();
  Object.defineProperty(THREE.Material.prototype, 'onBeforeCompile', {
    configurable: true,
    get(this: THREE.Material) {
      const own = mine.get(this);
      return (s: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => {
        Object.assign(s.uniforms, shared);
        own?.call(this, s, r);
      };
    },
    set(this: THREE.Material, f) { mine.set(this, f); },
  });
  THREE.Material.prototype.customProgramCacheKey = function (this: THREE.Material) {
    return mine.get(this)?.toString() ?? '';
  };
}

// ------------------------------------------------------------------ colour through the day

interface Key {
  t: number; zen: number; mid: number; hor: number; horS: number;
  sun: number; sunI: number; amb: number; gnd: number; ambI: number; lit: number; shade: number; fog: number;
}
const K = (t: number, zen: number, mid: number, hor: number, horS: number, sun: number, sunI: number,
  amb: number, gnd: number, ambI: number, lit: number, shade: number, fog: number): Key =>
  ({ t, zen, mid, hor, horS, sun, sunI, amb, gnd, ambI, lit, shade, fog });
const NIGHT = [0x0a1638, 0x16305f, 0x2b4a7c, 0x34568a, 0xa9c2ff, 1.05, 0x4a6cb4, 0x232d4c, 1.15, 0x48659a, 0x14203f, 0.00042] as const;
const DAY: Key[] = [
  K(0.0, ...NIGHT), K(0.15, ...NIGHT),
  K(0.21, 0x18294f, 0x3c557f, 0x8390a4, 0xd79a78, 0xa9c2ff, 0.25, 0x6680b4, 0x343a50, 1.1, 0x8d8fa8, 0x2c3658, 0.0006),
  K(0.25, 0x2f5590, 0x7f9cc8, 0xe6b09c, 0xff9a55, 0xff9a52, 2.0, 0x8ba2cb, 0x5d4d4a, 1.1, 0xffc79c, 0x6a7092, 0.0007),
  K(0.29, 0x3a72ac, 0x86b2d6, 0xf0cfae, 0xffbf78, 0xffcd94, 2.8, 0x9dbbdc, 0x66604c, 1.15, 0xffe6c8, 0x8c9db4, 0.0006),
  K(0.36, 0x44749f, 0x92b2c8, 0xdce4e4, 0xfaf0dc, 0xffeed0, 3.5, 0xa9c0d6, 0x6c6c4e, 1.15, 0xfffaf0, 0x9cb3c6, 0.00052),
  K(0.5, 0x3a6da0, 0x7ea8c6, 0xd2e0e6, 0xeaf0ec, 0xfff6e6, 3.9, 0xa8c0d8, 0x6f7050, 1.15, 0xffffff, 0x9fb8cc, 0.00042),
  K(0.6, 0x3a709e, 0x8aafc4, 0xe2e6d8, 0xfaeccb, 0xffe6b8, 3.7, 0xa8bfd2, 0x7c7840, 1.12, 0xfffaea, 0x9db0ba, 0.00045),
  K(0.69, 0x32689f, 0x9fb0c6, 0xf3cdaa, 0xffcb86, 0xffc06a, 3.2, 0x9fb2cc, 0x86694a, 1.4, 0xffe2bc, 0x928fae, 0.00055),
  K(0.735, 0x35478a, 0xb5758c, 0xf29a6c, 0xffa93c, 0xff8a3c, 3.0, 0x9088bc, 0x7c4a44, 1.3, 0xff9f60, 0x6c4b7c, 0.0006),
  K(0.765, 0x25346f, 0x71609a, 0xcf7f7e, 0xff7c44, 0xff6230, 0.9, 0x7a80c0, 0x54385a, 1.15, 0xe8786a, 0x453a6c, 0.0006),
  K(0.8, 0x142b60, 0x315a97, 0x7898c0, 0xdc9c84, 0xa9c2ff, 0.35, 0x648bd0, 0x38406a, 1.25, 0x8794c0, 0x26376a, 0.0005),
  K(0.88, ...NIGHT), K(1.0, ...NIGHT),
];
/** What the same sky turns into under a full gale, at midday brightness. */
const GALE = K(0, 0x1a2c4c, 0x2b4766, 0x5f86a0, 0xb2ada2, 0xc4d4e4, 0.55, 0x7ba2d2, 0x3f4c60, 1.12, 0x86a0bc, 0x1b2b45, 0.0034);

const cols = ['zen', 'mid', 'hor', 'horS', 'sun', 'amb', 'gnd', 'lit', 'shade'] as const;
type Palette = Record<(typeof cols)[number], THREE.Color> & { sunI: number; ambI: number; fog: number };
const blank = (): Palette => ({
  ...(Object.fromEntries(cols.map((c) => [c, new THREE.Color()])) as Record<(typeof cols)[number], THREE.Color>), sunI: 0, ambI: 0, fog: 0,
});
const KEYS = DAY.map((k) => {
  const p = blank() as Palette & { t: number };
  for (const c of cols) p[c].setHex(k[c]);
  p.sunI = k.sunI; p.ambI = k.ambI; p.fog = k.fog; p.t = k.t;
  return p;
});
const GALEP = blank();
for (const c of cols) GALEP[c].setHex(GALE[c]);

export class Atmosphere {
  readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  readonly sky = { sunDirection: new THREE.Vector3(0, 1, 0), sunColor: new THREE.Color(), fogColor: new THREE.Color() };
  /** Lamp brightness of each tower this frame, flash pattern included */
  readonly lampPower = new Float32Array(5);
  readonly moods: Moods;
  /** A sky for a day of the story, over whatever the hour and the storm make of it */
  readonly looks = new Looks();
  readonly squalls = new Squalls();
  /** How thickly snow is falling, 0 to 1 */
  flakes = 0;
  private lying = -1;
  private p = blank();
  private disc = new THREE.Vector3();
  private moon = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private flash = 0;
  private flashPos = new THREE.Vector3();
  private cloudX = 3.1; private cloudZ = 1.7; private gust = 0; private lastDay = -1; private time = 0;

  constructor(private ctx: Ctx, private lamps: THREE.Vector3[]) {
    installAtmosphere();
    this.moods = new Moods(ctx);
    const s = this.sun;
    s.castShadow = true;
    const r = ctx.quality === 'high' ? 62 : ctx.quality === 'medium' ? 46 : 22, m = ctx.quality === 'high' ? 3072 : ctx.quality === 'medium' ? 1536 : 1024;
    s.shadow.mapSize.set(m, m);
    const c = s.shadow.camera;
    c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 420;
    // the bias is a share of the whole 420 m: any more than this and nothing below the knee throws a shadow
    s.shadow.bias = -0.00005;
    s.shadow.normalBias = ctx.quality === 'high' ? 0.04 : 0.06;
    s.shadow.radius = ctx.quality === 'low' ? 1.1 : 1.8;
    this.shadowR = r;
    this.least = ctx.quality === 'high' ? 0.76 : 0.8;
    ctx.scene.fog = new THREE.FogExp2(0xffffff, 0.001); // switches the haze on; values come from uAtm
  }
  /** Haze under the cliffs, 0 to 1 */
  gulf = 0;
  private shadowR = 60; private least = 0.3;
  private wasIn = false;
  /** Metres up where the mist of a white morning lies: the far field is under it, and the ridges stand out of it */
  hollow = 14;
  /** Thinner, down to half, where the village lies far down in it: from its street the houses should still be seen */
  thin = 1;
  private mistDir = new THREE.Vector2(-1, 0); private mistWas = 0; private veil = 0;

  strike(pos: THREE.Vector3, strength: number) {
    this.flash = Math.max(this.flash, strength);
    this.flashPos.copy(pos);
  }

  update(dt: number, state: GameState) {
    const t = ((state.dayTime % 1) + 1) % 1, storm = clamp(state.storm, 0, 1), p = this.p;
    this.time += dt;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].t <= t) i++;
    const a = KEYS[i], b = KEYS[i + 1], u = smooth(0, 1, (t - a.t) / (b.t - a.t));
    for (const c of cols) p[c].lerpColors(a[c], b[c], u);
    p.sunI = lerp(a.sunI, b.sunI, u); p.ambI = lerp(a.ambI, b.ambI, u); p.fog = lerp(a.fog, b.fog, u);

    // sun and moon: rise in the east (+X), high in the south (+Z), summer sunset west-north-west
    const sa = (t - 0.25) * Math.PI * 2;
    this.disc.set(Math.cos(sa), Math.sin(sa) * 0.85, -0.26 + 0.85 * Math.max(0, Math.sin(sa))).normalize();
    const ma = (t - 0.765) * Math.PI * 2;
    this.moon.set(Math.cos(ma) * 0.9, Math.sin(ma) * 0.7, 0.55 - 0.2 * Math.sin(ma)).normalize();
    const day = smooth(-0.1, 0.12, this.disc.y);
    const useSun = this.disc.y > -0.035;
    const dir = this.sky.sunDirection;
    dir.copy(useSun ? this.disc : this.moon);
    const swap = useSun ? smooth(-0.035, 0.02, this.disc.y) : smooth(-0.035, -0.12, this.disc.y) * smooth(0.0, 0.2, this.moon.y);
    if (dir.y < 0.045) { dir.y = 0.045; dir.normalize(); }

    // storm: drain the colour, but keep the hour's own brightness
    const lum = lerp(0.42, 1, smooth(-0.22, 0.45, this.disc.y));
    const k = smooth(0.05, 0.9, storm);
    for (const c of cols) {
      const g = GALEP[c], q = p[c], m = c === 'sun' ? 1 : c === 'amb' || c === 'gnd' ? lerp(0.62, 1, lum) : c === 'horS' ? Math.max(lum, 0.3) : lum;
      const keep = c === 'horS' ? 0.35 : 0.16; // a little of the true sky shows through at the horizon
      // under a gale a sunset goes grey, and the sea with it: only the low band by the sun keeps some of its warmth
      const grey = q.r * 0.3 + q.g * 0.55 + q.b * 0.15, dull = k * (c === 'horS' ? 0.4 : c === 'sun' ? 0.45 : 0.75);
      q.r = lerp(q.r, grey * 0.97, dull); q.g = lerp(q.g, grey, dull); q.b = lerp(q.b, grey * 1.08, dull);
      q.r = lerp(q.r, lerp(g.r * m, q.r, keep), k); q.g = lerp(q.g, lerp(g.g * m, q.g, keep), k); q.b = lerp(q.b, lerp(g.b * m, q.b, keep), k);
    }
    p.sunI = lerp(p.sunI, Math.min(p.sunI, 0.75), k);
    p.fog = lerp(p.fog, 0.0030, k * k) * lerp(1, 0.45, clamp(state.finale, 0, 1));

    const mood = this.moods, look = this.looks;
    mood.quiet = look.now !== null;
    mood.update(dt, state); look.update(dt, state);
    if (look.on) look.paint(p);
    // The eye opens in the dark, and a phone is looked at in a lit room: ground in the shade never gets less light off the sky than this.
    // Out under a running moon the dark is where she hides, so there it stays dark.
    { const least = this.least * (1 - look.dark) * (1 - look.strand * smooth(13, 6, this.ctx.camera.position.y)), has = p.ambI * (p.amb.r * 0.3 + p.amb.g * 0.55 + p.amb.b * 0.15);
      if (has > 1e-3 && has < least * 2) p.ambI *= Math.pow(1 + Math.pow(least / has, 4), 0.25); }
    const sq = this.squalls; sq.update(dt, look.squalls * smooth(0.35, 0.6, storm), state);
    if (sq.hit > 0) { p.sunI *= 1 - 0.5 * sq.hit; p.ambI *= 1 - 0.28 * sq.hit; }
    p.fog *= 1 + 1.6 * mood.shower + 2.4 * mood.snow; p.sunI *= 1 - 0.3 * mood.snow;

    // clouds move with the wind, and race when the core runs the clock fast
    const dd = this.lastDay < 0 ? 0 : Math.abs(state.dayTime - this.lastDay);
    this.lastDay = state.dayTime;
    const w = state.wind, wl = Math.hypot(w.x, w.z), wx = wl > 0.01 ? w.x / wl : 1, wz = wl > 0.01 ? w.z / wl : 0;
    const drift = dt * (0.0012 + 0.0045 * storm) * look.race + dd * 2.2;
    this.cloudX -= wx * drift; this.cloudZ -= wz * drift;
    this.gust += dt * (5 + 11 * Math.min(1.5, wl));
    this.flash *= Math.exp(-dt * 7);
    if (this.flash < 0.004) this.flash = 0;
    const flick = this.flash * (0.6 + 0.4 * Math.sin(this.time * 71));

    const A = shared.uAtm.value;
    const set = (s: number, x: number, y: number, z: number, q: number) => { const o = s * 4; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = q; };
    const col = (s: number, c: THREE.Color, q: number) => set(s, c.r, c.g, c.b, q);
    const night = 1 - day, sunI = p.sunI * swap;
    set(0, dir.x, dir.y, dir.z, night);
    set(1, p.sun.r * sunI, p.sun.g * sunI, p.sun.b * sunI, storm);
    col(2, p.hor, p.fog);
    col(3, p.horS, lerp(1 / 85, 1 / 240, k));
    col(4, p.mid, state.time);
    col(5, p.zen, state.tide);
    col(6, p.lit, lerp(look.cover(lerp(0.36, 0.22, night)), 1, k));
    col(7, p.shade, flick);
    set(8, this.cloudX, this.cloudZ, this.gust, Math.max(state.finale, 0, mood.aurora * 0.8, look.aurora * (1 - k)) * smooth(0.1, 0.0, day));
    set(9, this.disc.x, this.disc.y, this.disc.z, smooth(-0.12, 0.0, this.disc.y));
    set(10, this.moon.x, this.moon.y, this.moon.z, night * smooth(-0.02, 0.1, this.moon.y));
    for (let q = 0; q < 5; q++) {
      const l = state.lights[LIGHT_IDS[q]], L = this.lamps[q], cp = Math.cos(l.pitch), pw = flashPattern(q, state.time) * l.lit;
      this.lampPower[q] = pw * lerp(0.2, 1, Math.max(night, storm * 0.8));
      set(11 + q, L.x, L.y, L.z, l.beam * pw * lerp(0.3, 1, Math.max(night, storm * 0.8)));
      set(16 + q, Math.sin(l.yaw) * cp, Math.sin(l.pitch), Math.cos(l.yaw) * cp, 0.03);
    }
    set(21, this.flashPos.x, this.flashPos.y, this.flashPos.z, Math.max(state.finale, 0));
    col(22, p.amb, p.ambI);
    set(23, wx, wz, Math.min(1.35, state.gust + look.wind * 0.5 + 0.8 * sq.hit), wl + look.wind + 0.7 * sq.hit);
    { const h = LIGHT_IDS.reduce((s, id) => s + state.lights[id].lit, 0) / 5; set(24, h, 0, 0, 0); }

    // three's own lights
    this.sun.color.copy(p.sun);
    this.sun.intensity = sunI + flick * 0.8;
    this.hemi.color.copy(p.amb);
    this.hemi.groundColor.copy(p.gnd);
    // shade by day is lit by a whole bright sky; dusk and night keep their depth
    const noon = smooth(0.12, 0.42, this.disc.y) * (1 - 0.6 * storm);
    this.hemi.intensity = p.ambI * (1.12 + 0.18 * noon + 0.55 * k) + flick * 1.1;
    this.sky.sunColor.copy(p.sun).multiplyScalar(sunI);
    this.sky.fogColor.copy(p.hor);

    if (room.on !== this.wasIn) {
      this.wasIn = room.on;
      const c = this.sun.shadow.camera, q = room.on ? 5.4 : this.shadowR;
      c.left = c.bottom = -q; c.right = c.top = q; c.updateProjectionMatrix();
    }
    if (tomb.here) {
      // in the tomb the sun swings by at a third of its pace, or it would be gone before she had walked in
      const d = this.disc, over = d.x * -tomb.s + d.z * -tomb.c, side = d.x * tomb.c - d.z * tomb.s;
      tomb.sun = over > 0.2 ? smooth(-0.01, 0.03, d.y) * smooth(0.34, 0.20, d.y) * (1 - 0.92 * storm) : 0;
      tomb.slew = over > 0.2 ? (-side / over) * 0.36 : 0;
      tomb.dip = Math.max(0.045, over > 0.2 ? lerp(0.066, d.y / over, 0.5) : 0.066);
    }
    set(39, tomb.at.x, tomb.at.y, tomb.at.z, tomb.here && tomb.on ? 1 : 0);
    set(40, tomb.s, tomb.c, tomb.glow, 0);
    set(41, tomb.slew, tomb.dip, tomb.sun, 0);
    // the mist comes up from the sea with the wind behind it, lies a while with the hills standing out of it, then sinks and breaks up
    if (mood.mist > 0 && this.mistWas === 0) this.mistDir.set(-wx, -wz);
    this.mistWas = mood.mist;
    const m = this.mistDir, burn = mood.burn;
    // up on the cliffs of the mainland there is always a little haze lying on the water, which is what tells how far down it is
    const gulf = this.gulf * smooth(70, 150, this.ctx.camera.position.y) * (1 - k);
    if (gulf > 0.004 && look.mist < gulf && mood.mist < gulf) { set(42, 0.0145 * gulf, 70, 34, 9); set(43, m.x, m.y, -1050, 0); }
    else if (look.mist > 0.004 && mood.mist < 0.01) { set(42, 0.0145 * look.mist * this.thin, this.hollow + look.mistTop, 14, 6); set(43, m.x, m.y, -1050, 0); }
    else { set(42, 0.0145 * mood.mist * (1 - 0.7 * burn), lerp(36, 6, burn), lerp(25, 6, burn), lerp(6, 11, burn)); set(43, m.x, m.y, lerp(900, -1050, mood.come), 0); }
    // the shower is seen coming upwind, and going away downwind
    const veil = mood.now === 'shower' ? Math.min(1, mood.shower * 3) : 0;
    this.veil += (veil - this.veil) * Math.min(1, dt * 0.35);
    set(44, mood.shower, Math.max(mood.wet, look.wet), Math.atan2(mood.going ? wx : -wx, mood.going ? wz : -wz), this.veil * (1 - 0.6 * mood.shower) * (1 - night));
    { const c = this.ctx.camera.position; set(57, sq.dir.x, sq.dir.y, sq.front(c.x, c.z), 0.026 * sq.power); set(58, sq.mid, sq.wide, look.silver * night, 0); }
    set(56, look.shafts, look.pools, look.lid, look.sick); set(59, look.tails, look.bank, 0, 0);
    // twelve days of it, by the player's own calendar
    const yule = state.christmas ? 1 : 0;
    if (this.lying < 0) this.lying = 0.7;
    this.lying += ((mood.snow > 0.2 ? 1 : 0.55) - this.lying) * Math.min(1, dt / 45);
    this.flakes = yule && storm < 0.42 ? mood.snow : 0;
    set(45, yule, yule * this.lying * (1 - 0.55 * smooth(0.3, 0.8, storm)), this.flakes, yule * mood.deep);
    set(31, room.centre.x, room.centre.y, room.centre.z, room.on ? 1 : 0);
    if (room.on) {
      const f = room.fire, w = room.window, day2 = (1 - night) * (1 - 0.45 * storm);
      set(32, room.half.x, room.half.y, room.half.z, 0);
      set(33, f.x, f.y, f.z, 2.6 * room.flicker);
      for (let q = 0; q < 2; q++) set(34 + q, room.lamps[q].x, room.lamps[q].y, room.lamps[q].z, 1.55);
      set(36, w.x, w.y, w.z, 0);
      set(37, (p.mid.r * 1.6 + p.hor.r) * (0.16 + 1.5 * day2), (p.mid.g * 1.6 + p.hor.g) * (0.16 + 1.5 * day2), (p.mid.b * 1.6 + p.hor.b) * (0.16 + 1.5 * day2), 0);
      // the shadowed light comes low out of the hearth
      this.sun.color.setRGB(1, 0.42, 0.13);
      this.sun.intensity = 1.5;
      this.hemi.color.setRGB(0.50, 0.34, 0.21);
      this.hemi.groundColor.setRGB(0.46, 0.27, 0.14);
      this.hemi.intensity = 0.95;
      this.sky.sunColor.setRGB(0, 0, 0);
      this.sun.target.position.copy(room.centre);
      this.sun.position.copy(room.centre).add(this.tmp.set(-190, 85, 0));
      return;
    }

    // shadow box ahead of the player, snapped to whole texels so edges do not crawl
    const cam = this.ctx.camera, f = this.tmp;
    cam.getWorldDirection(f);
    f.y = 0;
    if (f.lengthSq() > 1e-4) f.normalize();
    const tg = this.sun.target.position.copy(state.player.position).addScaledVector(f, this.shadowR * 0.45);
    const texel = (2 * this.shadowR) / this.sun.shadow.mapSize.x * 4;
    tg.set(Math.round(tg.x / texel) * texel, Math.round(tg.y / 2) * 2, Math.round(tg.z / texel) * texel);
    this.sun.position.copy(tg).addScaledVector(dir, 210);
  }
}

/** Each keeper's flash, as brightness that never drops below about 45%. */
export function flashPattern(i: number, t: number): number {
  const bump = (at: number, w: number, period: number) => {
    let d = (((t - at) % period) + period) % period;
    if (d > period / 2) d -= period;
    return Math.exp(-(d * d) / (w * w));
  };
  let v = 0;
  if (i === 0) v = bump(1, 1.1, 6);
  else if (i === 1) v = bump(1, 0.35, 8) + bump(2.1, 0.35, 8);
  else if (i === 2) v = bump(2, 2.2, 10);
  else if (i === 3) v = bump(1, 0.32, 9) + bump(2, 0.32, 9) + bump(3, 0.32, 9);
  else v = bump(1.2, 1.0, 8) + bump(3.4, 0.35, 8);
  return 0.5 + 0.6 * Math.min(1, v);
}
