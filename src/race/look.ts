/** What stands on the strand for the race: a start line with bunting over it, and flags down the course. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CLOTH, CLOTH_FACE } from '../core/cloth';
import type { Ctx, World } from '../core/types';
import type { Course, Mark } from './course';

const COLOURS = [0x2f9e57, 0xf4efe2, 0xf08a2c, 0xd9423c, 0x2f6fb5, 0xf2c23e];
/** The line runs from one pole to the other: metres to the left and right of the racing line. */
export const GATE = [-7.5, 3.7];
const TALL = 4.4;

function tint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const a = new Float32Array(out.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}
const pole = (r: number, h: number) => tint(new THREE.CylinderGeometry(r * 0.8, r, h + 0.8, 7).translate(0, h / 2 - 0.4, 0), 0xe8e2d2);

/** A cloth on a pole at the origin, flying along +X, with how far it is from the pole in `sway`. */
function cloth(wide: number, high: number, top: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(wide, high, 16, 6).translate(wide / 2, top - high / 2, 0);
  return g;
}

export function dress(ctx: Ctx, world: World, course: Course): THREE.Group {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const flying = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  const time = ctx.uniforms.uTime;
  flying.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; varying vec2 vHung;${CLOTH}`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        float phase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.9;
        vec2 hung = position.xy;
        vHung = uv;
        vec3 objectNormal = facing(hung, uTime * 7.0 + phase, 0.6);`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec3 transformed = position;
        float out_ = max(0.0, position.x);
        transformed.z += billow(hung, uTime * 7.0 + phase, 0.6);
        transformed.y -= out_ * out_ * 0.08 * (1.0 + 0.5 * sin(uTime * 1.3 + phase));`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHung;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ float u = vHung.x, h = vHung.y; ${CLOTH_FACE} }`);
  };
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const at = new THREE.Vector3();
  const mark: Mark = { x: 0, z: 0, yaw: 0 };
  const windward = Math.PI * 0.12;

  // Flags down the outside of the course, about every thirty metres.
  const posts: { x: number; z: number; color: number }[] = [];
  const many = Math.round(course.lap / 30);
  for (let i = 0; i < many; i++) {
    course.at(((i + 0.5) / many) * course.lap, 3.5, mark);
    posts.push({ x: mark.x, z: mark.z, color: COLOURS[i % COLOURS.length] });
  }
  const poles = new THREE.InstancedMesh(pole(0.035, 2.3), wood, posts.length);
  const flags = new THREE.InstancedMesh(cloth(0.85, 0.52, 2.28), flying, posts.length + course.flags.length);
  posts.forEach((p, i) => {
    at.set(p.x, world.heightAt(p.x, p.z), p.z);
    poles.setMatrixAt(i, m.compose(at, q.identity(), one));
    flags.setMatrixAt(i, m.compose(at, q.setFromAxisAngle(up, windward), one));
    flags.setColorAt(i, new THREE.Color(p.color));
  });
  // The two to go round are twice the size, and red.
  const big = new THREE.Vector3(2.1, 2.1, 2.1);
  course.flags.forEach((f, i) => {
    at.set(f.x, world.heightAt(f.x, f.z), f.z);
    flags.setMatrixAt(posts.length + i, m.compose(at, q.setFromAxisAngle(up, windward), big));
    flags.setColorAt(posts.length + i, new THREE.Color(0xd9423c));
    const mast = new THREE.Mesh(pole(0.075, 4.9), wood);
    mast.position.copy(at);
    mast.castShadow = true;
    group.add(mast);
  });
  poles.castShadow = flags.castShadow = true;
  poles.computeBoundingSphere();
  flags.computeBoundingSphere();

  // The line itself, with bunting from pole to pole. It is the finish too.
  course.at(0, 0, mark);
  const gate = new THREE.Group();
  gate.position.set(mark.x, 0, mark.z);
  gate.rotation.y = mark.yaw;
  const ground = (x: number) => world.heightAt(mark.x + Math.cos(mark.yaw) * x, mark.z - Math.sin(mark.yaw) * x);
  // Its own X runs to the left.
  const [l, w] = [-GATE[1], -GATE[0]];
  const left = ground(l);
  const right = ground(w);
  const parts = [pole(0.08, TALL).translate(l, left, 0), pole(0.08, TALL).translate(w, right, 0)];
  const rope: THREE.Vector3[] = [];
  const count = 21;
  for (let i = 0; i <= count; i++) {
    const k = i / count;
    rope.push(new THREE.Vector3(l + (w - l) * k, left + (right - left) * k + TALL - 0.1 - Math.sin(k * Math.PI) * 0.75, 0));
  }
  parts.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rope), 40, 0.012, 4), 0xe8e2d2));
  for (let i = 1; i < count; i++) {
    const tri = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.2, 0, 0), new THREE.Vector3(0.2, 0, 0), new THREE.Vector3(0, -0.46, 0.05)]);
    tri.computeVertexNormals();
    parts.push(tint(tri.translate(rope[i].x, rope[i].y, rope[i].z), COLOURS[i % COLOURS.length]));
  }
  const both = wood.clone();
  both.side = THREE.DoubleSide;
  const line = new THREE.Mesh(mergeGeometries(parts), both);
  line.castShadow = true;
  gate.add(line);

  group.add(poles, flags, gate);
  return group;
}
