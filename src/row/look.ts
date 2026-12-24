/** What floats on the water for the race: the big buoy to go round, and two with flags for the line. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { swellAt, type Swell } from '../core/swell';
import type { Ctx, GameState, World } from '../core/types';
import type { Course, Mark } from './course';

function tint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const a = new Float32Array(out.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}

function flagged(cloth: number): THREE.BufferGeometry {
  const flag = new THREE.BufferGeometry().setFromPoints([
    [0, 2.7, 0], [0, 2.1, 0], [0.85, 2.4, 0.06], [0, 2.7, 0], [0.85, 2.4, 0.06], [0, 2.1, 0],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  flag.computeVertexNormals();
  return mergeGeometries([
    tint(new THREE.SphereGeometry(0.42, 16, 12).scale(1, 0.8, 1), 0xf4efe2),
    tint(new THREE.TorusGeometry(0.42, 0.05, 6, 20).rotateX(Math.PI / 2), cloth),
    tint(new THREE.CylinderGeometry(0.025, 0.035, 2.8, 7).translate(0, 1.35, 0), 0xe8e2d2),
    tint(flag, cloth),
  ]);
}
function great(): THREE.BufferGeometry {
  const orange = 0xf0702a;
  return mergeGeometries([
    tint(new THREE.CylinderGeometry(1.05, 1.2, 0.8, 22), orange),
    tint(new THREE.TorusGeometry(1.14, 0.12, 8, 26).rotateX(Math.PI / 2).translate(0, 0.1, 0), 0x2b2f33),
    tint(new THREE.CylinderGeometry(0.3, 0.95, 1.7, 22).translate(0, 1.2, 0), orange),
    tint(new THREE.CylinderGeometry(0.52, 0.66, 0.42, 22).translate(0, 1.35, 0), 0xf4efe2),
    tint(new THREE.CylinderGeometry(0.05, 0.05, 1, 8).translate(0, 2.4, 0), 0x2b2f33),
    tint(new THREE.OctahedronGeometry(0.34).translate(0, 3, 0), 0xf6c23e),
  ]);
}

const swell: Swell = { height: 0, slopeX: 0, slopeZ: 0 };
const up = new THREE.Vector3(0, 1, 0);
const lean = new THREE.Vector3();

export class Buoys {
  readonly object = new THREE.Group();
  private floats: THREE.Mesh[] = [];

  constructor(ctx: Ctx, private world: World, private state: GameState, course: Course) {
    const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
    const m: Mark = { x: 0, z: 0, yaw: 0 };
    const add = (g: THREE.BufferGeometry, x: number, z: number, yaw: number) => {
      const mesh = new THREE.Mesh(g, wood);
      mesh.position.set(x, 0, z);
      mesh.userData.yaw = yaw;
      mesh.castShadow = ctx.quality !== 'low';
      this.floats.push(mesh);
      this.object.add(mesh);
    };
    add(great(), course.buoy.x, course.buoy.z, 0);
    const green = flagged(0x2f9e57);
    const red = flagged(0xd9423c);
    for (const [s, side, g] of [[0, 7.5, green], [0, -6, green], [course.length, 7.5, red]] as const) {
      const { x, z, yaw } = course.at(s, side, m);
      add(g, x, z, yaw);
    }
    this.object.visible = false;
  }

  update(near: THREE.Vector3): void {
    const { floats, object, state, world } = this;
    const first = floats[0].position;
    object.visible = Math.hypot(first.x - near.x, first.z - near.z) < 420;
    if (!object.visible) return;
    for (const f of floats) {
      const { x, z } = f.position;
      swellAt(x, z, state.tide - world.heightAt(x, z), state, swell);
      f.position.y = state.tide + swell.height * 0.9 - 0.05;
      f.quaternion.setFromUnitVectors(up, lean.set(-swell.slopeX * 1.6 + Math.sin(state.time * 0.9 + x) * 0.05, 1, -swell.slopeZ * 1.6).normalize());
      f.rotateY(f.userData.yaw as number);
    }
  }
}
