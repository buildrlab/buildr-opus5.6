/**
 * Joints that keep their shape. A mesh tied straight to two bones pinches where
 * they meet once the bend is large: arms held overhead leave the shoulders as
 * thin as string. A bone between the two that turns half as far fills it out,
 * and it looks after itself, whoever is moving the joint.
 */
import * as THREE from 'three';
import type { Rig } from './rig';

const turned = new THREE.Vector3();
const swing = new THREE.Quaternion();
const twist = new THREE.Quaternion();
const NONE = new THREE.Quaternion();

class Halfway extends THREE.Bone {
  /** Which way the joint's own bone points at rest. */
  private along = new THREE.Vector3();
  private seat = new THREE.Vector3();

  constructor(
    private joint: THREE.Bone,
    along: THREE.Vector3,
    /** Where the joint goes as it swings up, as a shoulder does. */
    private lift: THREE.Vector3 | null,
  ) {
    super();
    this.along.copy(along).normalize();
    this.position.copy(joint.position);
  }

  override updateMatrixWorld(force?: boolean) {
    const { along, joint } = this;
    turned.copy(along).applyQuaternion(joint.quaternion);
    const up = (1 - turned.dot(along)) / 2;
    swing.setFromUnitVectors(along, turned);
    twist.copy(swing).invert().multiply(joint.quaternion);
    // Half the swing goes by way of the direction between, and half the twist goes with it.
    turned.add(along);
    if (turned.lengthSq() > 1e-3) swing.setFromUnitVectors(along, turned.normalize());
    this.quaternion.copy(swing).multiply(twist.slerp(NONE, 0.5));
    this.position.copy(joint.position);
    if (this.lift) this.position.add(this.seat.copy(this.lift).multiplyScalar(up));
    // Muscle bunches where the bend is.
    this.scale.setScalar(1 + 0.2 * up);
    super.updateMatrixWorld(force);
  }
}

const JOINTS = [
  ['chest', 'arm', 'elbow'],
  ['arm', 'elbow', 'hand'],
  ['thigh', 'knee', 'ankle'],
] as const;

/** Adds the halfway bones to a rig, before anything is bound to it. */
export function ease(rig: Rig): void {
  const bones = [...rig.skeleton.bones];
  const rests = [...rig.skeleton.boneInverses];
  for (const [up, mid, end] of JOINTS)
    for (const s of ['L', 'R']) {
      const over = rig.get(up === 'chest' ? up : up + s);
      const at = rig.rest[rig.id(mid + s)];
      const e = s === 'L' ? 1 : -1;
      const b = new Halfway(
        rig.get(mid + s),
        new THREE.Vector3().subVectors(rig.rest[rig.id(end + s)], at),
        up === 'chest' ? new THREE.Vector3(-0.012 * e, 0.045, 0) : null,
      );
      b.name = mid + 'Half' + s;
      over.add(b);
      bones.push(b);
      rests.push(new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z));
    }
  rig.skeleton = new THREE.Skeleton(bones, rests);
}

/** Moves the weight that two neighbours share on to the bone between them. */
export function share(g: THREE.BufferGeometry, rig: Rig): void {
  const [index, weight] = [g.attributes.skinIndex, g.attributes.skinWeight];
  const w = new Float32Array(rig.skeleton.bones.length);
  const first = rig.bones.length;
  const joints: [number, number, number][] = [];
  for (const [up, mid] of JOINTS)
    for (const s of ['L', 'R']) joints.push([rig.id(up === 'chest' ? up : up + s), rig.id(mid + s), first + joints.length]);
  const seen: number[] = [];
  for (let i = 0; i < index.count; i++) {
    seen.length = 0;
    for (let k = 0; k < 4; k++) {
      const b = index.getComponent(i, k);
      const q = weight.getComponent(i, k);
      if (q <= 0) continue;
      if (!seen.includes(b)) seen.push(b);
      w[b] += q;
    }
    for (const [a, b, half] of joints) {
      if (!w[a] || !w[b]) continue;
      const all = w[a] + w[b];
      const t = (w[b] / all) * 2 - 1;
      w[a] = all * Math.max(0, -t);
      w[b] = all * Math.max(0, t);
      w[half] = all * (1 - Math.abs(t));
      seen.push(half);
    }
    seen.sort((a, b) => w[b] - w[a]);
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += k < seen.length ? w[seen[k]] : 0;
    for (let k = 0; k < 4; k++) {
      index.setComponent(i, k, k < seen.length ? seen[k] : 0);
      weight.setComponent(i, k, k < seen.length ? w[seen[k]] / sum : 0);
    }
    for (const b of seen) w[b] = 0;
  }
}
