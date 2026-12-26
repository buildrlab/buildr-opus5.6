/** The one clue he leaves: new rope over her thatch, and the same small, tidy knot on his own gate. */
import * as THREE from 'three';
import type { Sites, World } from '../core/types';
import { bound, handled, knot, roped } from './things';

const down = new THREE.Vector3(0, -1, 0);

export class Knots {
  readonly object = new THREE.Group();
  /** Where the one on the thatch is, and which way it faces, once it has been tied. */
  readonly thatch = { at: new THREE.Vector3(), out: new THREE.Vector3() };
  /** And the one on his gate. */
  readonly his = { at: new THREE.Vector3(), out: new THREE.Vector3() };
  private over: THREE.Group | null = null;
  private post: THREE.Group | null = null;

  constructor(private world: World) {}

  /** Over the roof of the blue-door house, `aside` metres along from its door. */
  tie(aside: number): boolean {
    if (this.over) {
      this.over.visible = true;
      return true;
    }
    const { una } = this.world.sites;
    if (!una) return false;
    const { position: step, yaw } = una;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const ray = new THREE.Raycaster();
    ray.far = 7;
    const hits: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
    const near = this.solids(step);
    for (let k = 0; k <= 26; k++) {
      const back = -0.9 + k * 0.35;
      ray.set(new THREE.Vector3(step.x - s * back + c * aside, step.y + 7.4, step.z - c * back - s * aside), down);
      const hit = ray.intersectObjects(near, false).find((h) => (h.face?.normal.y ?? 0) > 0.1);
      // Only the thatch: not the ground in front of it, and not what is behind.
      if (hit && hit.point.y > step.y + 1.7) hits.push({ p: hit.point.clone().addScaledVector(hit.face!.normal, 0.012), n: hit.face!.normal.clone() });
      else if (hits.length) break;
    }
    if (hits.length < 5) return false;
    this.over = new THREE.Group();
    const a = hits[1];
    const b = hits[2];
    if (!a || !b) return false;
    const up = b.p.clone().sub(a.p).normalize();
    const at = a.p.clone().lerp(b.p, 0.4);
    const out = a.n.clone().addScaledVector(up, -a.n.dot(up)).normalize();
    const tied = knot();
    tied.position.copy(at).addScaledVector(out, 0.012);
    tied.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(up, out.clone().cross(up), out));
    // The rope itself, up to the knot from below, and on over the ridge from the other side of it.
    this.over.add(handled([hits[0].p, a.p, at.clone().addScaledVector(up, -0.12)], 0.011));
    const [c0, d, ...rest] = hits.slice(2).map((h) => h.p);
    this.over.add(handled([at.clone().addScaledVector(up, 0.12), c0, d], 0.011));
    if (rest.length) this.over.add(roped([d, ...rest], 0.011));
    this.over.add(tied);
    this.thatch.at.copy(at);
    this.thatch.out.copy(out);
    this.object.add(this.over);
    return true;
  }

  /** Round the stone at the gap in his wall. */
  gate(on: boolean): void {
    const far: Sites['farField'] = this.world.sites.farField;
    if (!far) return;
    if (on && !this.post) {
      const [s, c] = [-Math.sin(far.yaw), -Math.cos(far.yaw)];
      const y = 0.98;
      const x = far.position.x + s * 0.9 + c * 1.36;
      const z = far.position.z + c * 0.9 - s * 1.36;
      const ground = this.world.heightAt(x, z);
      const post = new THREE.Group();
      post.position.set(x, ground, z);
      post.rotation.y = Math.atan2(s, c);
      // Feel for the stone from all round, since no two were ever cut alike.
      const near = this.solids(new THREE.Vector3(x, ground + y, z), 1.5);
      const ray = new THREE.Raycaster();
      ray.far = 0.8;
      const reaches: number[] = [];
      let front = 0.18;
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2;
        const [u, v] = [Math.sin(a), Math.cos(a)];
        const out = new THREE.Vector3(u * c + v * s, 0, v * c - u * s);
        ray.set(new THREE.Vector3(x, ground + y, z).addScaledVector(out, 0.7), out.clone().negate());
        const hit = ray.intersectObjects(near, false)[0];
        const reach = Math.min(0.34, hit ? 0.7 - hit.distance : 0.2) + 0.008;
        if (!k) front = reach;
        reaches.push(reach);
      }
      // The wall is built up to one side of it: go by the far side, not by a stone of the wall.
      const touches = reaches.map((reach, k) => {
        const a = (k / 48) * Math.PI * 2;
        const own = Math.min(reach, reaches[(k + 24) % 48] * 1.12);
        return new THREE.Vector2(Math.sin(a) * own, Math.cos(a) * own);
      });
      post.add(bound(touches, y));
      const tied = knot();
      tied.position.set(0, y, front + 0.004);
      post.add(tied);
      this.his.at.set(x + s * front, ground + y, z + c * front);
      this.his.out.set(s, 0, c);
      this.object.add(post);
      this.post = post;
    }
    if (this.post) this.post.visible = on;
  }

  /** Meshes that could be the house. */
  private solids(at: THREE.Vector3, within = 6): THREE.Mesh[] {
    const found: THREE.Mesh[] = [];
    const sphere = new THREE.Sphere();
    this.world.object?.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (o as THREE.InstancedMesh).isInstancedMesh || !mesh.visible) return;
      mesh.geometry.computeBoundingSphere();
      sphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);
      if (sphere.distanceToPoint(at) < within && sphere.radius < 220) found.push(mesh);
    });
    return found;
  }
}
