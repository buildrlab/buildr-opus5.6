/**
 * A throng: people who came to watch, without bones, so that a few hundred of them cost one draw call,
 * and their flags another. They jump for a score, put their hands on their heads for a miss, wave as she
 * goes by, and wear her colours.
 */
import * as THREE from 'three';
import { CLOTH, CLOTH_FACE } from '../core/cloth';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { damp } from '../core/math';
import { closeUp, JOINTS } from './near';
import { person } from './person';
import type { Ctx } from '../core/types';
import { COUNTIES, PRIZES, worn } from '../game/colours';

/** Even, repeatable scatter. */
export const pick = (i: number, k: number) => {
  const s = Math.sin(i * 91.7 + k * 47.3) * 24634.63;
  return s - Math.floor(s);
};
const COATS = [0x31465c, 0x5a4634, 0x3c4a35, 0x6b2f2c, 0x2b2d33, 0x7b6a4a, 0x4b3f5e, 0x8a8577, 0x24505a, 0x94552a, 0xc9bfa6, 0x9c2f2a, 0x2f6f63, 0x4a4d52, 0xb98a2e, 0x5c2740];
const HAIRS = [0x2a1a12, 0x4c2c18, 0x8a4a1f, 0xb9b1a6, 0x15110f, 0xc79a55, 0x6f6a64];
const SKINS = [0xeebf9f, 0xe0a583, 0xd2946f, 0x9a6244, 0xf3cbb0, 0x6d432e];

/** Who somebody is to the one beside them. */
const [ALONE, KID, RIDER, BEARER] = [0, 0.5, 1, 2];
/** Moments of where the ball was that are kept, and seconds between them: nobody's head follows at quite the same time. */
const MOMENTS = 7;
const MOMENT = 0.09;

const v3 = (v: readonly number[]) => `vec3(${v.map((x) => x.toFixed(4)).join(', ')})`;
/** How somebody holds themselves, and what it does to a corner of them. */
const POSED = `mat2 turned(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
          #ifdef CLOSE
            attribute float aFore; attribute vec4 aTint; attribute vec3 aGlad; varying vec4 vTint;
            const vec3 SHOULDER = ${v3(JOINTS.shoulder)}, ELBOW = ${v3(JOINTS.elbow)};
          #else
            const vec3 SHOULDER = vec3(0.185, 1.39, 0.0), ELBOW = vec3(0.24, 1.12, -0.005);
          #endif
          attribute float aWho;
          // About the elbow, the shoulder, the waist and the neck, in radians. \`fold\` brings a forearm in across the body.
          float elbow, fold, lift, arm, twist, look, nod, stoop, hip, astride;
          // \`side\` is how much of it is arm, + for the left. A sleeve grows out of the shoulder, so there it is some of each.
          vec3 posed(vec3 v, vec3 at, float side, float point) {
            float limb = abs(side), hand = side < 0.0 ? -1.0 : 1.0;
            if (limb > 0.0) {
              #ifdef CLOSE
                float fore = aFore;
              #else
                float fore = 1.0 - smoothstep(1.05, 1.17, at.y);
              #endif
              vec3 u = v, o = ELBOW * vec3(hand, 1.0, 1.0) * point;
              u.zy = o.zy + turned(-elbow * fore) * (u.zy - o.zy);
              u.xz = o.xz + turned(-fold * fore * hand) * (u.xz - o.xz);
              o = SHOULDER * vec3(hand, 1.0, 1.0) * point;
              u.zy = o.zy + turned(-lift) * (u.zy - o.zy);
              u.xy = o.xy + turned(-arm) * (u.xy - o.xy);
              v = mix(v, u, limb);
            }
            if (astride > 0.0) {
              // Up on somebody's shoulders: thighs forward, shins hanging.
              float leg = 1.0 - limb;
              vec2 knee = vec2(0.012, 0.5) * point, seat = vec2(0.0, 0.93) * point;
              v.zy = knee + turned(1.25 * leg * (1.0 - smoothstep(0.44, 0.56, at.y))) * (v.zy - knee);
              v.zy = seat + turned(-1.4 * leg * (1.0 - smoothstep(0.82, 0.92, at.y))) * (v.zy - seat);
            }
            // The weight on one hip, the other knee a little bent, and the shoulders the other way to balance.
            float high = max(limb, smoothstep(0.98, 1.4, at.y));
            v.x += point * hip * (smoothstep(0.0, 0.95, at.y) - 1.25 * high);
            v.z += point * 0.06 * smoothstep(0.02, 0.05, -at.x * sign(hip)) * smoothstep(0.08, 0.5, at.y) * (1.0 - smoothstep(0.55, 0.9, at.y)) * (1.0 - limb);
            v.zy = vec2(0.0, 0.95) * point + turned(-stoop * high) * (v.zy - vec2(0.0, 0.95) * point);
            float skull = (1.0 - limb) * smoothstep(1.47, 1.56, at.y);
            v.zy = vec2(0.0, 1.5) * point + turned(nod * skull) * (v.zy - vec2(0.0, 1.5) * point);
            float a = twist * max(limb, smoothstep(0.88, 1.36, at.y)) + look * skull;
            v.xz = turned(-a) * v.xz;
            return v;
          }`;

const BODY = `
          attribute vec2 aPart; attribute vec3 aCoat, aHairC, aSkinC; attribute vec4 aOwn;
          uniform float uTime, uUp, uWoe, uSince, uTick, uKeen; uniform vec3 uBy, uFrom, uBall[7];
          varying vec3 vP, vCoat, vHair, vSkin; varying vec4 vWho; varying float vGlad;
          ${POSED}`;
/** What each of them is doing with themselves. */
const STAND = `
          // Nobody is quite as quick on their feet as the next one, and word of it runs along the bank.
          float near = 1.0 - smoothstep(7.0, 24.0, distance(instanceMatrix[3].xz, uBy.xz));
          float late = 0.04 + 0.42 * fract(aOwn.x * 23.7) + 0.022 * distance(instanceMatrix[3].xz, uFrom.xz);
          float told = smoothstep(late, late + 0.28, uSince);
          float up = max(smoothstep(aOwn.x * 0.55, aOwn.x * 0.55 + 0.4, uUp) * told, smoothstep(aOwn.x * 0.55, aOwn.x * 0.55 + 0.4, near));
          float t = uTime * (5.4 + 1.8 * aOwn.y) + aOwn.x * 40.0;
          float side = aPart.y < 0.0 ? -1.0 : 1.0;
          bool kid = aOwn.w > 0.25 && aOwn.w < 1.5, bearer = aOwn.w > 1.5;
          astride = aOwn.w > 0.75 && aOwn.w < 1.5 ? 1.0 : 0.0;
          // One in nine has a flag to mind, in the one hand, and somebody with a child up has none to spare.
          float bears = float((int(abs(aWho) + 0.5) - 1) % 9 == 4);
          float holds = bears * step(0.0, aPart.y);
          float idle = bearer ? 0.0 : 1.0 - bears;
          // Right up or not at all: nobody stands with them straight out.
          float hands = smoothstep(0.38, 0.72, up) * idle;
          // Some throw up both, some the one, some shake a fist, and some clap.
          float way = fract(aOwn.x * 9.17), first = step(0.0, side * (aOwn.y - 0.5));
          float claps = step(0.62, way) * hands * (1.0 - astride);
          float raise = hands * (way < 0.26 || astride > 0.5 ? 1.0 : way < 0.44 ? first * 1.08 : 0.0);
          float fist = hands * step(0.44, way) * step(way, 0.62) * first * (1.0 - astride);
          // For a miss: hands on the head, hands out to ask how, a hand over the eyes, or only the head going down.
          float sad = uWoe * (1.0 - up) * told, rue = fract(aOwn.y * 3.91);
          float grief = sad * step(rue, 0.34) * idle, ask = sad * step(0.34, rue) * step(rue, 0.58) * idle, hide = sad * step(0.58, rue) * step(rue, 0.72) * first * idle;
          float beat = sin(uTime * (15.0 + 5.0 * aOwn.y) + aOwn.x * 40.0);
          // At rest: hanging, in the pockets, folded, a hand on the hip, or a hand going while they talk.
          float pose = fract(aOwn.y * 5.71 + aOwn.x * 3.3);
          float chat = step(0.01, abs(aOwn.z)) * (1.0 - 0.75 * uKeen);
          // Those in a pair take it in turns to do the talking.
          float says = chat * smoothstep(-0.1, 0.3, sin(uTime * 0.7 + abs(aOwn.z) * 40.0) * sign(aOwn.z));
          arm = 0.1 + 0.05 * sin(t * 0.17); elbow = 0.12 + 0.1 * aOwn.x; fold = 0.0; lift = 0.0;
          vec4 rest = vec4(arm, elbow, fold, lift);
          if (kid) { if (pose > 0.6) rest = vec4(0.12, 1.75, 0.95, 0.35); }
          else if (pose < 0.3) rest = vec4(0.27, 0.72, 0.78, -0.3);
          else if (pose < 0.56) rest = vec4(0.05, 1.5 + 0.12 * side, 1.12, 0.36);
          else if (pose < 0.68) rest = first > 0.5 ? vec4(0.6, 1.13, 1.45, 0.0) : vec4(0.12, 0.2, 0.0, 0.0);
          else if (pose < 0.78) rest = first > 0.5 ? vec4(0.27, 0.72, 0.78, -0.3) : rest;
          else if (pose < 0.86) rest = vec4(0.08, 0.62, 0.72, 0.3);
          rest = mix(rest, vec4(0.16, 1.35 + 0.3 * sin(t * 0.9) + 0.15 * sin(t * 2.1), 0.35 + 0.3 * sin(t * 0.63), 0.3 + 0.12 * sin(t * 0.8)), says * step(0.0, side * sign(aOwn.z)) * (kid ? 0.0 : 1.0));
          // Now and then somebody has advice to give, through their hands.
          float cup = smoothstep(0.955, 0.985, sin(uTime * 0.31 + aOwn.x * 71.0)) * (1.0 - chat) * (kid ? 0.0 : 1.0);
          rest = mix(rest, vec4(0.2, 2.05, 0.62, 1.05), cup);
          if (astride > 0.5) rest = vec4(0.1, 1.25, 0.5, 0.45);
          if (bearer) rest = vec4(0.16, 2.0 + 0.05 * sin(t * 0.3), 0.42, 0.52);
          rest = mix(rest, vec4(2.45 + 0.28 * sin(t * 1.3), 0.42 + 0.25 * sin(t * 1.3 + 1.0), 0.0, 0.0), raise);
          rest = mix(rest, vec4(0.3, 1.95 + 0.3 * beat, 0.1, 1.0 + 0.45 * sin(t * 1.9)), fist);
          rest = mix(rest, vec4(0.1, 1.4, 0.0, 0.55 + 0.1 * aOwn.y), claps);
          rest = mix(rest, vec4(2.3, 0.82, 0.0, 0.0), grief);
          rest = mix(rest, vec4(0.42, 1.35, -0.75, 0.2), ask);
          rest = mix(rest, vec4(0.2, 2.35, 0.75, 1.15), hide);
          rest = mix(rest, vec4(0.0, 1.22, 0.0, 0.6), holds);
          arm = side * rest.x; elbow = rest.y; fold = rest.z; lift = rest.w;
          // Their heads go round after the ball, some sooner than others.
          float age = 1.0 + 3.9 * fract(aOwn.y * 17.3) - uTick + 1.0;
          int back = int(age);
          vec3 ball = mix(uBall[back], uBall[back + 1], fract(age));
          vec3 to = transpose(mat3(instanceMatrix)) * (ball - instanceMatrix[3].xyz);
          to /= dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz);
          float away = length(to.xz);
          float mind = uKeen * step(-0.35 * away, to.z) * (1.0 - smoothstep(70.0, 110.0, away));
          float eyes = clamp(atan(to.x, to.z), -1.5, 1.5) * mind;
          float drift = 0.5 * sin(uTime * 0.23 + aOwn.x * 50.0) * sin(uTime * 0.11 + aOwn.y * 30.0);
          float pal = clamp(aOwn.z, -1.5, 1.5) * chat * (1.0 - up) * (1.0 - sad);
          twist = (mix(eyes * 0.38, pal * 0.5, chat) + 0.3 * (fract(aOwn.x * 3.31) - 0.5) + 0.05 * sin(t * 0.21)) * (1.0 - bears);
          look = mix(eyes * 0.55 + drift * (1.0 - mind), pal * 0.5 + 0.1 * sin(t * 0.33), chat) * (1.0 - 0.6 * grief);
          nod = clamp(atan(to.y - 1.5, away), -0.25, 0.75) * mind * 0.8 * (1.0 - chat) - sad * (rue > 0.72 ? 0.5 : 0.22) + says * 0.06 * sin(t * 1.4) + 0.1 * up;
          // Grey heads stoop a little.
          float grey = step(0.12, aHairC.b) * (kid ? 0.0 : 1.0);
          stoop = 0.03 + 0.1 * fract(aOwn.x * 11.3) * (1.0 - up) + 0.09 * grey + 0.16 * sad + 0.07 * claps + 0.12 * cup;
          // The weight goes over from one leg to the other, each in their own time.
          float lean = sin(uTime * (0.16 + 0.1 * aOwn.x) + aOwn.y * 60.0);
          hip = clamp(lean * 6.0, -1.0, 1.0) * (0.035 + 0.045 * fract(aOwn.x * 17.1)) * (1.0 - 0.6 * up);
          if (abs(hip) < 1e-4) hip = 1e-4;
          if (bears > 0.5) { hip *= 0.2; stoop = 0.0; }
          if (bearer || astride > 0.5) { hip *= 0.15; stoop = 0.02; twist *= 0.4; }
          objectNormal = posed(objectNormal, position, aPart.y, 0.0);`;
const BEGIN = `vec3 transformed = position;
          // Everybody is cut from the one cloth, so a few things are let out, taken in or left off.
          vec3 head = vec3(0.0, 1.62, -0.02);
          float hat = step(0.54, aOwn.y), let = step(0.5, fract(aOwn.x * 7.31)), old = fract(aOwn.y * 13.7);
          // A tweed cap instead of a woolly one: flat, forward, with a peak, and no bobble.
          if (aPart.x > 5.5 && aPart.x < 6.5) {
            if (old > 0.5 && !kid) {
              float peak = smoothstep(0.05, 0.12, position.z) * (1.0 - smoothstep(1.675, 1.71, position.y));
              transformed.y = position.y > 1.82 ? 1.72 : 1.69 + (position.y - 1.69) * 0.52 + 0.012 * smoothstep(-0.05, 0.1, position.z);
              transformed.xz *= 1.0 + 0.1 * smoothstep(1.67, 1.71, position.y) * (1.0 - smoothstep(1.74, 1.8, position.y));
              transformed.z += 0.052 * peak + 0.012;
              transformed.y -= 0.014 * peak;
            } else if (position.y > 1.815 && old < 0.16) transformed = vec3(0.0, 1.79, 0.0);
          }
          #ifdef CLOSE
            int bit = int(aPart.x + 0.5);
            if ((bit == 5 && let < 0.5) || (bit == 8 && let > 0.5) || (bit == 9 && (let > 0.5 || old < 0.62)) || (bit == 6 && hat < 0.5) || (bit == 4 && fract(aOwn.x * 5.13) < 0.55)) transformed = vec3(0.0, 1.6, 0.0);
            transformed += aGlad * (0.25 + 0.75 * max(max(up, cup), says * (0.3 + 0.3 * sin(t * 3.1))));
            vTint = aTint;
          #else
          if (aPart.x > 4.5 && aPart.x < 5.5 && let < 0.5) transformed = head;
          if (aPart.x > 5.5 && aPart.x < 6.5 && hat < 0.5) transformed = head;
          // Not everybody has a scarf, whatever about a jersey.
          if (aPart.x > 3.5 && aPart.x < 4.5 && fract(aOwn.x * 5.13) < 0.55) transformed = vec3(0.0, transformed.y - position.y + 1.4, 0.0);
          #endif
          // Trousers stay inside the coat.
          if (aPart.x > 2.5 && aPart.x < 3.5) transformed.xz *= 1.0 - vec2(0.05, 0.2) * smoothstep(0.68, 0.8, position.y);
          // Long coats and short jackets.
          if (aPart.x < 0.5 && abs(aPart.y) < 0.5) {
            float hem = 1.0 - smoothstep(0.8, 1.08, position.y);
            #ifdef CLOSE
              hem *= aTint.w;
            #endif
            float drop = astride > 0.5 || aOwn.x < 0.3 ? -0.05 : let > 0.5 && old > 0.35 ? 0.34 : old > 0.8 ? 0.2 : -0.04 + 0.05 * old;
            transformed.y -= hem * drop;
            transformed.xz *= 1.0 + hem * max(0.0, drop) * 0.6;
            // Room for the knee that is bent.
            transformed.z += hem * max(0.0, drop) * 0.2 * smoothstep(-0.05, 0.08, position.z);
            // Some eat well.
            transformed.z += (kid ? 0.0 : 0.075) * smoothstep(0.5, 1.0, fract(aOwn.x * 3.77)) * smoothstep(0.82, 1.04, position.y) * (1.0 - smoothstep(1.04, 1.3, position.y)) * max(0.0, normal.z);
          }
          // A child's head is nearly the size of anybody's.
          if (kid && aPart.y == 0.0) transformed = mix(transformed, vec3(0.0, 1.47, 0.0) + (transformed - vec3(0.0, 1.47, 0.0)) * 1.24, smoothstep(1.44, 1.52, position.y));
          // Hands that meet when they clap, or on top of the head for a miss.
          if (aPart.y != 0.0) {
            float hand = 1.0 - smoothstep(0.78, 1.2, position.y);
            transformed.x -= aPart.y * hand * (claps * (0.15 + 0.07 * beat));
          }
          transformed = posed(transformed, position, aPart.y, 1.0);
          if (aPart.y != 0.0) transformed.x = mix(transformed.x, transformed.x * 0.55, abs(aPart.y) * grief * smoothstep(1.4, 1.7, transformed.y));
          // Up on their toes for it, or clean off the ground.
          if (bears < 0.5) {
            float hop = up * abs(sin(t)) * (0.04 + (bearer || astride > 0.5 ? 0.0 : (kid ? 0.3 : 0.22) * aOwn.y * step(way, 0.62)));
            transformed.y += hop * (astride > 0.5 ? 1.45 : 1.0);
            if (!bearer && astride < 0.5) transformed.x += 0.015 * sin(t * 0.21) * transformed.y;
          }
          #ifndef CLOSE
            // Drawn with a face instead.
            if (aWho < 0.0) transformed = vec3(0.0, -50.0, 0.0);
          #endif
          vP = position; vCoat = aCoat; vHair = aHairC; vSkin = aSkinC; vWho = vec4(aPart, aOwn.xy); vGlad = up;`;

/** Metres from the eye at which somebody is drawn with a face and fingers, and how many of them at once. */
const CLOSE = 15;
const DYED = ['aCoat', 'aHairC', 'aSkinC', 'aOwn'] as const;
const MANY = { high: 22, medium: 9, low: 0 };

export interface Seat { at: THREE.Vector3; yaw: number }

export class Throng {
  readonly object = new THREE.Group();
  private trash: { dispose(): void }[] = [];
  private crowd: THREE.InstancedMesh;
  private flags: THREE.InstancedMesh;
  private shade: THREE.InstancedMesh;
  /** The ones near enough to have a face. */
  private close: THREE.InstancedMesh | null = null;
  private who: THREE.InstancedBufferAttribute;
  private picked: Int32Array;
  private far: Float32Array;
  /** How far up they are before anything has happened, 0 to 1. */
  rouse = 0;
  private wait = 0;
  private eye = new THREE.Vector3();
  private home = { main: { value: new THREE.Color() }, trim: { value: new THREE.Color() } };
  private u = {
    uTime: { value: 0 },
    uUp: { value: 0 },
    uWoe: { value: 0 },
    /** Seconds since the last thing to shout about, and where word of it starts from. */
    uSince: { value: 99 },
    uFrom: { value: new THREE.Vector3() },
    uBy: { value: new THREE.Vector3(1e6, 0, 0) },
    /** Where the ball is and was, how far on it is to the next moment, and how much they care, 0 to 1. */
    uBall: { value: Array.from({ length: MOMENTS }, () => new THREE.Vector3()) },
    uTick: { value: 0 },
    uKeen: { value: 0 },
  };
  private moved = false;
  private own: THREE.InstancedBufferAttribute;
  /** Pairs that go together: a child and whose shoulders it is on, or two who are talking, each with the way to the other. */
  private rides: [child: number, on: number][] = [];
  private chats: [a: number, b: number, toB: number, toA: number][] = [];

  private keep = <T extends { dispose(): void }>(t: T): T => (this.trash.push(t), t);

  constructor(private ctx: Ctx, seats: Seat[]) {
    const fine = ctx.quality === 'high';
    const n = seats.length;
    const g = this.keep(person(fine));
    const mat = this.keep(new THREE.MeshStandardMaterial({ roughness: 0.82 }));
    const dye = (name: string) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      g.setAttribute(name, a);
      return a;
    };
    const [coat, hair, skin] = [dye('aCoat'), dye('aHairC'), dye('aSkinC')];
    const own = (this.own = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute('aOwn', own);
    // Counted from one, and below nothing while somebody is drawn close up instead.
    const who = (this.who = new THREE.InstancedBufferAttribute(new Float32Array(n).map((_, i) => i + 1), 1));
    who.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aWho', who);
    this.dress(mat, false);
    const crowd = (this.crowd = new THREE.InstancedMesh(g, mat, n));
    const c = new THREE.Color();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const child = (i: number) => pick(i, 9) < 0.16;
    const size = (i: number) => (child(i) ? 0.64 + 0.14 * pick(i, 8) : 0.91 + 0.19 * pick(i, 8));
    this.meet(seats, child);
    const on = new Map(this.rides);
    for (let i = 0; i < n; i++) {
      let { at, yaw } = seats[i];
      const under = on.get(i);
      if (under !== undefined) {
        // Behind the head, with a leg down either side of it.
        const seat = seats[under];
        yaw = seat.yaw;
        at = seat.at.clone();
        at.y += 1.47 * size(under) - 0.86 * size(i);
        at.x -= 0.075 * Math.sin(yaw);
        at.z -= 0.075 * Math.cos(yaw);
      }
      const k = size(i);
      crowd.setMatrixAt(i, m.compose(at, q.setFromAxisAngle(up, yaw), s.set(k * (0.92 + 0.24 * pick(i, 7) ** 1.5), k, k)));
      const shade = 0.75 + 0.5 * pick(i, 6);
      c.set(COATS[Math.floor(pick(i, 5) * COATS.length)]).multiplyScalar(shade).toArray(coat.array, i * 3);
      // No child is grey.
      const grown = child(i) ? [0, 1, 2, 5] : null;
      c.set(HAIRS[grown ? grown[Math.floor(pick(i, 10) * 4)] : Math.floor(pick(i, 10) * HAIRS.length)]).toArray(hair.array, i * 3);
      c.set(SKINS[Math.floor(pick(i, 11) ** 1.6 * SKINS.length)]).toArray(skin.array, i * 3);
      // The two of them move as one.
      const who = under ?? i;
      own.setXYZW(i, pick(who, 12), pick(who, 13), 0, child(i) ? KID : ALONE);
    }
    this.u.uFrom.value.copy(seats[0]?.at ?? up);
    crowd.frustumCulled = false;

    // The dark patch under each of them, without which they would be floating.
    const patch = this.keep(new THREE.CircleGeometry(0.46, 14).rotateX(-Math.PI / 2).translate(0, 0.035, 0.02));
    const under = this.keep(new THREE.MeshBasicMaterial({ color: 0x0c1210, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    under.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aOwn; varying vec2 vOut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut = position.xz / 0.46; if (aOwn.w > 0.75 && aOwn.w < 1.5) transformed *= 0.0;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vOut;')
        .replace('#include <color_fragment>', 'float far = min(1.0, dot(vOut, vOut)); diffuseColor.a = 0.62 * (1.0 - far) * (1.0 - far);');
    };
    under.customProgramCacheKey = () => 'gaa-gate-under-2';
    // Nobody up on shoulders has the ground under them.
    patch.setAttribute('aOwn', own);
    const shade = (this.shade = new THREE.InstancedMesh(patch, under, n));
    shade.instanceMatrix = crowd.instanceMatrix;
    shade.frustumCulled = false;
    shade.renderOrder = 1;
    crowd.receiveShadow = fine;

    // One in every nine brought a flag.
    const cloth = new THREE.PlaneGeometry(1.15, 0.75, 18, 7).translate(0.6, 2.75, 0).toNonIndexed();
    const pole = new THREE.CylinderGeometry(0.014, 0.018, 2.3, 6, 1, true).translate(0, 2, 0).toNonIndexed();
    const sheet = this.keep(mergeGeometries([cloth, pole])!);
    cloth.dispose();
    pole.dispose();
    const fm = this.keep(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }));
    fm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u, { uHome: this.home.main, uTrim: this.home.trim });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime, uUp; varying vec3 vAt; varying float vWhich;${CLOTH}`)
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          vec2 hung = vec2(position.x - 0.03, position.y - 2.375);
          float gust = uTime * (5.0 + 4.0 * uUp) + float(gl_InstanceID) * 2.4;
          if (position.x > 0.02) objectNormal = facing(hung, gust, uUp);`,
        )
        .replace(
          '#include <begin_vertex>',
          `vAt = position;
          vWhich = float(gl_InstanceID % 3);
          vec3 transformed = position;
          float id = float(gl_InstanceID) * 2.4;
          float free = max(0.0, position.x - 0.03);
          if (position.x > 0.02) transformed.z += billow(hung, gust, uUp);
          transformed.y -= free * free * 0.12;
          // Swung from side to side, and wildly for a goal.
          float a = (0.1 + 0.5 * uUp) * sin(uTime * (1.3 + 3.2 * uUp) + id);
          transformed.xy = vec2(0.0, 1.3) + mat2(cos(a), -sin(a), sin(a), cos(a)) * (transformed.xy - vec2(0.0, 1.3));
          // In the bearer's hand, not over their head.
          transformed.xz += vec2(0.245, 0.43);`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uHome, uTrim; varying vec3 vAt; varying float vWhich;')
        .replace(
          '#include <color_fragment>',
          `float u = (vAt.x - 0.025) / 1.15;
          float h = (vAt.y - 2.375) / 0.75;
          float on = vWhich < 0.5 ? step(0.5, h) : vWhich < 1.5 ? step(0.5, u) : step(0.5, fract(floor(u * 4.0) * 0.5 + floor(h * 3.0) * 0.5));
          diffuseColor.rgb = vAt.x < 0.02 ? vec3(0.22, 0.15, 0.08) : mix(uTrim, uHome, on);
          if (vAt.x > 0.02) ${CLOTH_FACE}`,
        );
    };
    fm.customProgramCacheKey = () => 'gaa-gate-flag-2';
    const k = Math.floor(n / 9);
    const flags = (this.flags = new THREE.InstancedMesh(sheet, fm, k));
    for (let i = 0; i < k; i++) {
      crowd.getMatrixAt(i * 9 + 4, m);
      flags.setMatrixAt(i, m);
    }
    flags.frustumCulled = false;
    this.object.add(crowd, shade, flags);
    const many = Math.min(n, MANY[ctx.quality]);
    this.picked = new Int32Array(many).fill(-1);
    this.far = new Float32Array(many);
    if (many) this.object.add((this.close = this.faces(many, fine)));
    this.fill(1);
  }

  /** Room for `many` people with faces, who are whoever `choose` says they are. */
  private faces(many: number, shadows: boolean): THREE.InstancedMesh {
    const from = closeUp();
    const g = this.keep(new THREE.BufferGeometry());
    g.setIndex(from.index);
    for (const [k, a] of Object.entries(from.attributes)) g.setAttribute(k, a);
    for (const [k, size] of [['aCoat', 3], ['aHairC', 3], ['aSkinC', 3], ['aOwn', 4], ['aWho', 1]] as const)
      g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(many * size), size).setUsage(THREE.DynamicDrawUsage));
    const mat = this.keep(new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide }));
    this.dress(mat, true);
    const mesh = new THREE.InstancedMesh(g, mat, many);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = mesh.castShadow = shadows;
    if (shadows) {
      const depth = this.keep(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
      depth.defines = { CLOSE: '' };
      depth.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, this.u);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>${BODY}`)
          .replace('#include <begin_vertex>', `vec3 objectNormal = normal;${STAND}\n${BEGIN}`);
      };
      depth.customProgramCacheKey = () => 'gaa-gate-close-shadow-2';
      mesh.customDepthMaterial = depth;
    }
    return mesh;
  }

  /** Gives faces to whoever is nearest the camera, and takes them back from whoever is not. */
  private choose(): void {
    const { close, crowd, picked, far, who, eye } = this;
    if (!close) return;
    this.object.updateWorldMatrix(true, false);
    this.object.worldToLocal(eye.setFromMatrixPosition(this.ctx.camera.matrixWorld));
    const m = crowd.instanceMatrix.array;
    let n = 0;
    for (let i = 0; i < crowd.count; i++) {
      const [dx, dy, dz] = [m[i * 16 + 12] - eye.x, m[i * 16 + 13] - eye.y, m[i * 16 + 14] - eye.z];
      const d = dx * dx + dy * dy + dz * dz;
      if (d > CLOSE * CLOSE || (n === picked.length && d >= far[n - 1])) continue;
      let k = n < picked.length ? n++ : n - 1;
      for (; k > 0 && far[k - 1] > d; k--) {
        far[k] = far[k - 1];
        picked[k] = picked[k - 1];
      }
      far[k] = d;
      picked[k] = i;
    }
    const w = who.array;
    let changed = n !== close.count;
    for (let i = 0; i < w.length; i++) if (w[i] < 0) w[i] = -w[i];
    const { attributes: to } = close.geometry;
    for (let k = 0; k < n; k++) {
      const i = picked[k];
      w[i] = -w[i];
      if (to.aWho.array[k] === i + 1) continue;
      changed = true;
      to.aWho.array[k] = i + 1;
      for (let j = 0; j < 16; j++) close.instanceMatrix.array[k * 16 + j] = m[i * 16 + j];
      for (const name of DYED) {
        const [a, b] = [crowd.geometry.attributes[name], to[name]];
        for (let j = 0; j < b.itemSize; j++) b.array[k * b.itemSize + j] = a.array[i * b.itemSize + j];
        b.needsUpdate = true;
      }
    }
    if (!changed) return;
    close.count = n;
    to.aWho.needsUpdate = close.instanceMatrix.needsUpdate = who.needsUpdate = true;
  }

  /** Dyes and moves everybody. `close` is for the ones who have a face. */
  private dress(mat: THREE.Material, close: boolean): void {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u, { uHome: this.home.main, uTrim: this.home.trim });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>${BODY}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>${STAND}`)
        .replace('#include <begin_vertex>', BEGIN);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vP, vCoat, vHair, vSkin; varying vec4 vWho; varying float vGlad;
          #ifdef CLOSE
            varying vec4 vTint;
          #endif
          uniform vec3 uHome, uTrim; float fold;
          float blot(vec2 p, vec2 at, vec2 r) { vec2 d = (p - at) / r; return 1.0 - smoothstep(0.6, 1.15, dot(d, d)); }`)
        .replace('#include <color_fragment>', `
          int part = int(vWho.x + 0.5);
          vec2 own = vWho.zw;
          bool sleeve = abs(vWho.y) > 0.5;
          vec3 mark = own.y > 0.5 ? uHome : uTrim;
          float old = fract(own.y * 13.7);
          vec3 c;
          float ax = abs(vP.x);
          if (part == 0) {
            bool jersey = own.x < 0.3;
            // One or two are there to mind the rest.
            bool maor = fract(own.x * 37.3 + own.y * 11.0) > 0.982;
            c = vCoat;
            if (maor) {
              c = sleeve ? vCoat * 0.6 : vec3(0.95, 0.27, 0.02);
              if (!sleeve && abs(vP.y - 1.12) < 0.028) c = vec3(0.72);
            } else if (jersey) {
              c = uHome * (0.7 + 0.24 * old);
              if (!sleeve && vP.y > 1.17 && vP.y < 1.27) c = uTrim;
              if (sleeve && vP.y < 0.925) c = uTrim;
              #ifdef CLOSE
                if (!sleeve && vP.y > 1.462) c = uTrim;
              #else
                if (vP.y > 1.43) c = uTrim;
              #endif
            } else {
              // A zip or buttons, a collar, a pocket and a hem.
              if (!sleeve && vP.z > 0.0) {
                c *= 1.0 - 0.45 * (1.0 - smoothstep(0.004, 0.009, ax));
                c *= 1.0 - 0.35 * (1.0 - smoothstep(0.002, 0.006, abs(vP.y - 0.97 - 0.5 * (ax - 0.1)))) * step(0.075, ax) * step(ax, 0.135);
              }
              if (vP.y > 1.42) c *= 0.7;
              if (sleeve && vP.y < 0.92) c *= 0.72;
              // Wool, wax or tweed.
              float weave = fract(own.y * 29.1);
              // Hoops on a jumper, or a yoke of another shade on an anorak.
              if (weave < 0.16) c = mix(c, c * 0.45 + 0.12, step(0.5, fract(vP.y * 9.0)));
              else if (weave < 0.36 && vP.y > 1.3) c = c * 0.45;
              if (old > 0.6) c *= 0.86 + 0.28 * step(0.5, fract((vP.x + vP.y) * 34.0)) * step(0.5, fract((vP.y - vP.x) * 34.0));
            }
            // Folds, where the cloth hangs and where it is pulled in.
            fold = sin(vP.y * 37.0 + ax * 34.0 + own.x * 60.0 + 1.5 * sin(vP.x * 19.0 + own.y * 30.0)) * (0.35 + 0.65 * smoothstep(-0.3, 0.8, sin(vP.y * 11.0 - vP.x * 14.0 + own.y * 40.0)));
            if (sleeve) fold = sin(vP.y * 58.0 + vP.z * 40.0 + own.x * 50.0) * (0.25 + 0.75 * (1.0 - smoothstep(0.05, 0.14, abs(vP.y - 1.12))));
            c *= 0.9 + 0.1 * fold;
            c *= 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.5, abs(vWho.y))) * smoothstep(0.13, 0.19, ax) * (1.0 - smoothstep(1.3, 1.4, vP.y));
          } else if (part == 1) {
            c = vSkin;
            #ifdef CLOSE
              c = vSkin * vTint.rgb;
              // Knuckles and noses are redder than the rest, out in this wind.
              c *= mix(vec3(1.0), vec3(1.06, 0.86, 0.82), sleeve ? 0.5 : 0.35 * smoothstep(0.1, 0.13, vP.z));
              c *= sleeve ? 1.0 : 0.62 + 0.38 * smoothstep(1.47, 1.54, vP.y + 0.6 * vP.z);
            #else
            if (!sleeve && vP.y > 1.48) {
              vec2 f = vec2(ax, vP.y);
              float front = step(0.02, vP.z);
              c = mix(c, c * vec3(1.12, 0.72, 0.66), 0.32 * blot(f, vec2(0.05, 1.586), vec2(0.026, 0.02)) * front);
              float eye = blot(f, vec2(0.033, 1.627), vec2(0.0155, 0.0085)) * front;
              c = mix(c, c * 0.72, 0.8 * blot(f, vec2(0.033, 1.634), vec2(0.026, 0.018)) * front);
              c = mix(c, vec3(0.52, 0.49, 0.46), eye);
              c = mix(c, vec3(0.07, 0.06, 0.06), blot(f, vec2(0.032, 1.627), vec2(0.0075, 0.0085)) * front);
              c = mix(c, vHair * 0.6, 0.85 * blot(f, vec2(0.036, 1.652 + 0.1 * (ax - 0.036)), vec2(0.024, 0.0055)) * front);
              // Most are smiling, and they shout when it goes over.
              vec2 lip = vec2(vP.x, vP.y - (0.35 + old) * 6.0 * ax * ax);
              c = mix(c, vec3(0.45, 0.13, 0.11) * (0.5 + vSkin), 0.75 * blot(lip, vec2(0.0, 1.545), vec2(0.029, 0.006 + 0.01 * vGlad)) * front);
              c = mix(c, vec3(0.1, 0.02, 0.02), blot(lip, vec2(0.0, 1.545), vec2(0.022, 0.0125)) * smoothstep(0.3, 0.8, vGlad) * front);
              // A beard on some of those with their hair short.
              if (fract(own.x * 7.31) < 0.5 && old > 0.62) {
                float chin = (1.0 - smoothstep(1.545, 1.585, vP.y + 0.35 * (0.09 - ax))) * step(0.0, vP.z);
                c = mix(c, vHair * 0.85, chin * 0.85 * (1.0 - blot(vP.xy, vec2(0.0, 1.546), vec2(0.026, 0.008))));
              }
              c *= 0.72 + 0.28 * smoothstep(1.48, 1.53, vP.y);
            } else if (!sleeve) c *= 0.6;
            #endif
          #ifdef CLOSE
          } else if (part == 10) {
            c = vTint.rgb;
          } else if (part == 5 || part == 8 || part == 9) {
            // Strands along each lock, with ragged ends.
            float strand = sin(vTint.y * 9.0 + vTint.w * 80.0 + 0.8 * sin(vTint.z * 9.0)) * 0.6 + sin(vTint.y * 23.0 + vTint.w * 170.0) * 0.4;
            if (vTint.z > 0.86 + 0.13 * strand) discard;
            c = vHair * vTint.x * (1.12 + 0.34 * strand);
          } else if (part == 2) {
            c = vHair * vTint.x;
          #endif
          } else if (part == 2 || part == 5) {
            c = vHair * (0.78 + 0.34 * sin(vP.x * 210.0 + vP.y * 26.0 + own.x * 9.0) * 0.5 + 0.12);
            if (part == 5) c *= 0.7 + 0.3 * smoothstep(1.25, 1.6, vP.y);
          } else if (part == 6) {
            float strong = fract(own.x * 41.0);
            if (old > 0.5) c = mix(vec3(0.13, 0.115, 0.09), vCoat * 0.5 + 0.03, 0.35) * (0.8 + 0.4 * step(0.5, fract((vP.x + vP.z) * 40.0)) * step(0.5, fract((vP.x - vP.z) * 40.0)));
            else c = strong > 0.8 ? vCoat * 0.6 : strong > 0.5 ? uHome : mix(uTrim, uHome, step(0.5, fract(vP.y * 19.0)));
            if (old <= 0.5 && vP.y > 1.815) c = uTrim;
            c *= 0.9 + 0.1 * sin(atan(vP.x, vP.z) * 40.0);
          } else if (part == 3) {
            // Jeans, or whatever else was clean.
            c = own.x > 0.5 ? vec3(0.05, 0.085, 0.16) * (0.7 + old) : vCoat * 0.3 + 0.015;
            // Creased behind the knee and where they land on the boot, and hardly anywhere else.
            float crease = (1.0 - smoothstep(0.03, 0.15, abs(vP.y - 0.5))) + 0.8 * (1.0 - smoothstep(0.08, 0.24, vP.y));
            fold = 0.6 * sin(vP.y * 74.0 + vP.x * 46.0 + 2.6 * sin(vP.z * 31.0 + own.y * 40.0) + own.x * 30.0) * crease;
            c *= 1.0 + 0.05 * fold;
          } else if (part == 7) {
            c = own.y > 0.6 ? vec3(0.035, 0.05, 0.03) : vec3(0.05, 0.032, 0.022);
            if (vP.y < 0.016) c = own.x > 0.7 ? vec3(0.5) : vec3(0.02);
          } else {
            c = mix(uHome, uTrim, step(0.5, fract(vP.y * 11.0)));
            fold = sin(vP.y * 90.0 + vP.x * 60.0) * 0.5;
          }
          // Wool and brushed cotton catch the light along their edges.
          if (part == 0 || part == 3 || part == 4 || part == 6) {
            float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
            c = c * (0.94 + 0.5 * edge * edge * edge) + 0.02 * edge * edge * edge;
          }
          // Darker towards the ground, where they stand in each other's light.
          diffuseColor.rgb = c * (0.5 + 0.5 * smoothstep(0.1, 1.2, vP.y));`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          #ifdef CLOSE
            roughnessFactor = part == 10 ? 0.12 : part == 1 ? 0.56 : part == 7 ? 0.5 : part == 5 || part == 8 || part == 9 ? 0.6 : 0.88;
          #endif`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          #ifdef CLOSE
            if (part == 5 || part == 8 || part == 9) normal = normalize(vNormal);
          #endif
          {
            // The folds stand up from the cloth, as far off as they can still be made out.
            float h = fold * 0.0055;
            vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition);
            vec3 r1 = cross(py, normal), r2 = cross(normal, px);
            float det = dot(px, r1);
            vec3 bent = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * -1.0);
            normal = normalize(mix(normal, bent, 1.0 - smoothstep(12.0, 26.0, length(vViewPosition))));
          }`);
    };
    mat.customProgramCacheKey = () => (close ? 'gaa-gate-close-2' : 'gaa-gate-8');
    if (close) mat.defines = { ...mat.defines, CLOSE: '' };
  }

  /** Puts some of the children up on somebody's shoulders, and finds others somebody to talk to. */
  private meet(seats: Seat[], child: (i: number) => boolean): void {
    const n = seats.length;
    const taken = new Uint8Array(n);
    // Those with a flag have their hands full.
    for (let i = 4; i < n; i += 9) taken[i] = 1;
    const nearest = (i: number, reach: number) => {
      let [best, far] = [-1, reach];
      for (let j = 0; j < i; j++) {
        if (taken[j] || child(j)) continue;
        const [a, b] = [seats[i].at, seats[j].at];
        const d = Math.hypot(a.x - b.x, 2 * (a.y - b.y), a.z - b.z);
        if (d < far) [best, far] = [j, d];
      }
      return best;
    };
    // Always to somebody who was there first, so that nobody is left up in the air when only some of them come.
    for (let i = 1; i < n; i++) {
      if (taken[i] || !child(i) || pick(i, 14) > 0.4) continue;
      const j = nearest(i, 4);
      if (j < 0) continue;
      taken[i] = taken[j] = 1;
      this.rides.push([i, j]);
    }
    for (let i = 1; i < n; i++) {
      if (taken[i] || child(i) || pick(i, 15) > 0.45) continue;
      const j = nearest(i, 0.95);
      if (j < 0) continue;
      const way = (a: number, b: number) => {
        const [p, q] = [seats[a], seats[b]];
        const turn = Math.atan2(q.at.x - p.at.x, q.at.z - p.at.z) - p.yaw;
        return Math.atan2(Math.sin(turn), Math.cos(turn));
      };
      const [to, from] = [way(i, j), way(j, i)];
      // One to the left and one to the right, or they would both be talking at once.
      if (to * from >= 0 || Math.abs(to) > 2.1 || Math.abs(from) > 2.1) continue;
      taken[i] = taken[j] = 1;
      this.chats.push([i, j, to, from]);
    }
  }

  get count(): number {
    return this.crowd.count;
  }

  /** How full it is, 0 to 1, from the front of the list. Their colours are whatever she has on now, or the parish's own green and gold. */
  fill(share: number): void {
    const mine = COUNTIES.find((c) => c.id === worn()) ?? PRIZES.find((c) => c.id === worn());
    this.home.main.value.set(mine?.main ?? 0x1d6a37);
    this.home.trim.value.set(mine?.trim ?? 0xe0ac1c);
    this.crowd.count = Math.round(this.crowd.instanceMatrix.count * share);
    this.shade.count = this.crowd.count;
    this.flags.count = Math.round(this.flags.instanceMatrix.count * share);
    // Nobody talks to somebody who stayed at home, or holds up a child who did.
    const { own, crowd } = this;
    for (const [child, on] of this.rides) {
      own.setW(child, RIDER);
      own.setW(on, child < crowd.count ? BEARER : ALONE);
    }
    for (const [a, b, to, from] of this.chats) {
      const both = a < crowd.count;
      own.setZ(a, both ? to : 0);
      own.setZ(b, both ? from : 0);
    }
    own.needsUpdate = true;
    if (this.close) (this.close.geometry.attributes.aWho.array as Float32Array).fill(0);
  }

  /** `joy` and `woe` are 0 to 1. Anybody within a few metres of `by`, in the throng's own space, waves at it; they all watch `ball`. */
  update(dt: number, joy: number, woe: number, by?: THREE.Vector3, ball = by): void {
    const { uTime, uUp, uWoe, uBy, uSince, uBall, uTick, uKeen } = this.u;
    const stirred = joy > 0 || woe > 0;
    uSince.value = stirred && !this.moved ? 0 : uSince.value + dt;
    this.moved = stirred;
    const seen = !!ball && Math.abs(ball.x) < 1e5;
    uKeen.value = damp(uKeen.value, seen ? 1 : 0, 2.5, dt);
    if (seen) {
      const at = uBall.value;
      if (uKeen.value < 0.05) for (const b of at) b.copy(ball);
      uTick.value += dt / MOMENT;
      for (; uTick.value >= 1; uTick.value--) {
        at.unshift(at.pop()!);
        at[0].copy(ball);
      }
    }
    uTime.value += dt;
    const up = Math.max(joy, woe > 0 ? 0 : this.rouse);
    uUp.value = damp(uUp.value, up, up > uUp.value ? (joy ? 5 : 1.5) : 1.1, dt);
    uWoe.value = damp(uWoe.value, woe, 4, dt);
    if (by) uBy.value.copy(by);
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.12;
    this.choose();
  }

  dispose(): void {
    this.crowd.dispose();
    this.close?.dispose();
    this.shade.dispose();
    this.flags.dispose();
    for (const t of this.trash) t.dispose();
  }
}
