import * as THREE from 'three';
import type { ColliderIndex } from './colliders';
import type { Input } from './input';
import { clamp, damp, dampAngle, lerp, smooth } from './math';
import { swellAt, type Swell } from './swell';
import type { GameState, World } from './types';

const swell: Swell = { height: 0, slopeX: 0, slopeZ: 0 };

/** Fills in where the camera is and what it looks at, t seconds into the shot. Returns the field of view, or nothing. */
export type Shot = (t: number, position: THREE.Vector3, target: THREE.Vector3) => number | void;

const BASE_FOV = 56;
const steadied = new THREE.Vector3();
const shoulder = new THREE.Vector3();

/** Follows the player, plays scenes, and moves smoothly from one to the other. */
export class CameraRig {
  yaw = 0;
  /** Which way the goal is, by the path. While she is pushed on in roughly that direction, the view bends with the path and she keeps to it. */
  guide: number | null = null;
  /** Somebody has turned to look or go another way, and is left to it until the way is ahead of them again. */
  private elsewhere = false;
  pitch = -0.12;
  /** Extra shake, decays by itself. */
  shake = 0;
  /** For whoever is made ill by it: no shaking or leaning, and the rise and fall of a boat or a step is taken out. */
  calm = false;
  private level = { eye: 0, at: 0 };
  distance = 4.4;
  /** How steeply the camera has to look down for the ground behind her not to hide her, as a slope. */
  private lift = -1;
  /** Whoever she is talking to: while she stands with them the view keeps both in it. */
  company: THREE.Vector3 | null = null;
  /** People are walking behind her: stand back and look over their heads. */
  crowd = false;
  /** Stand off to her right, so that she is not in front of whoever she is looking at. */
  shoulder = false;
  /** Metres to what a shot is about, and everything nearer or farther goes soft. A shot sets it as it runs. 0 is all of it sharp. */
  sharp = 0;
  private off = 0;
  private over = 0;

  private shot: Shot | null = null;
  private shotTime = 0;
  private blend = 1;
  private blendTime = 1;
  private fromPosition = new THREE.Vector3();
  private fromTarget = new THREE.Vector3();
  private fromFov = BASE_FOV;
  private position = new THREE.Vector3();
  private target = new THREE.Vector3();
  private fov = BASE_FOV;
  private focus = new THREE.Vector3();
  private aside = 0;
  private together = 0;
  private hand = 1;
  private other = new THREE.Vector3();
  private mounted = 0;
  private afloat = 0;
  private focusReady = false;
  private idleLook = 0;
  private reach = 5.2;
  private wantPosition = new THREE.Vector3();
  private wantTarget = new THREE.Vector3();

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private world: World,
    private colliders: ColliderIndex,
    private state: GameState,
  ) {}

  /** Start a scene. `blend` is how many seconds to move there from the current view. */
  play(shot: Shot, blend = 0): void {
    this.shot = shot;
    this.shotTime = 0;
    this.sharp = 0;
    this.startBlend(blend);
  }

  /** Go back to following the player. */
  release(blend = 1.4): void {
    if (!this.shot) return;
    this.shot = null;
    this.sharp = 0;
    this.focusReady = false;
    this.startBlend(blend);
  }

  get inShot(): boolean {
    return this.shot !== null;
  }

  behindPlayer(pitch = -0.12): void {
    this.yaw = this.state.player.yaw;
    this.pitch = pitch;
  }

  /** Swings gently round to `yaw`, unless whoever is playing would sooner look somewhere else. */
  turnTo(yaw: number): void {
    this.wanted = yaw;
    this.turnFor = 3;
  }
  /** Seconds since the player last moved the view. */
  get quiet(): number {
    return this.idleLook;
  }
  get turning(): boolean {
    return this.wanted !== null;
  }
  private wanted: number | null = null;
  private turnFor = 0;

  private startBlend(seconds: number): void {
    this.fromPosition.copy(this.position);
    this.fromTarget.copy(this.target);
    this.fromFov = this.fov;
    this.blend = seconds > 0 ? 0 : 1;
    this.blendTime = Math.max(0.001, seconds);
  }

  update(dt: number, input: Input): void {
    const wantFov = this.shot ? this.runShot(dt) : this.follow(dt, input);
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendTime);
      const k = smooth(this.blend);
      this.position.lerpVectors(this.fromPosition, this.wantPosition, k);
      this.target.lerpVectors(this.fromTarget, this.wantTarget, k);
      this.fov = lerp(this.fromFov, wantFov, k);
      // The straight line between two views may pass through a hill.
      this.position.y = Math.max(this.position.y, this.floor(this.position.x, this.position.z) + 0.5);
    } else {
      this.position.copy(this.wantPosition);
      this.target.copy(this.wantTarget);
      this.fov = this.shot ? wantFov : damp(this.fov, wantFov, 3, dt);
    }

    const c = this.camera;
    c.position.copy(this.position);
    if (this.calm) this.steady(dt);
    if (this.shake > 0.001 && !this.calm) {
      const t = this.state.time * 31;
      c.position.x += Math.sin(t * 1.1) * this.shake * 0.12;
      c.position.y += Math.sin(t * 1.7 + 1) * this.shake * 0.12;
      this.shake *= Math.exp(-3.2 * dt);
    }
    c.lookAt(this.calm ? steadied : this.target);
    if (!this.calm && !this.shot && this.state.player.mode === 'glide') c.rotateZ(-this.state.player.roll * 0.22);
    // Phones held upright need a taller view to see the same island.
    const portrait = c.aspect < 1 ? lerp(1.28, 1, c.aspect) : 1;
    const fov = this.fov * portrait;
    if (Math.abs(c.fov - fov) > 0.01) {
      c.fov = fov;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }

  /** What is small and quick goes. What is large, a hill or a new view, is followed at once. */
  private steady(dt: number): void {
    const { level, position, target, camera } = this;
    // At sea the boat goes up and down in the picture, and the picture stays where it is.
    const [slack, haste] = this.state.player.boat ? [1.3, 0.55] : [0.55, 1.6];
    level.eye = damp(level.eye, position.y, haste, dt);
    level.at = damp(level.at, target.y, haste, dt);
    level.eye = Math.min(position.y + slack, Math.max(position.y - slack, level.eye));
    level.at = Math.min(target.y + slack, Math.max(target.y - slack, level.at));
    camera.position.y = Math.max(level.eye, this.floor(position.x, position.z) + 0.35);
    steadied.copy(target).setY(level.at);
  }

  /** Over her shoulder at whoever she is talking to, from the side with more room. */
  private talk(dt: number, speed: number): void {
    const { company, state, other, colliders } = this;
    const from = state.player.position;
    const on = !!company && speed < 0.6 && this.idleLook > 0.6 && from.distanceToSquared(company) < 30;
    this.together = damp(this.together, on ? 1 : 0, on ? 3.2 : 5, dt);
    if (this.together < 0.002) {
      this.together = 0;
      return;
    }
    if (company) other.copy(company);
    const yaw = Math.atan2(other.x - from.x, other.z - from.z);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    // To her right is (-cos, sin). On a narrow screen stand further back.
    const back = this.camera.aspect < 1 ? 2.5 : 1.75;
    const place = (hand: number) => {
      shoulder.set(from.x - fx * back - fz * 1.15 * hand, from.y + 1.75, from.z - fz * back + fx * 1.15 * hand);
      return !colliders.blocks(shoulder.x, shoulder.y, shoulder.z, 0.25) && this.world.heightAt(shoulder.x, shoulder.z) < shoulder.y - 0.7;
    };
    if (this.together < 0.05) {
      const near = -(this.position.x - from.x) * fz + (this.position.z - from.z) * fx > 0 ? 1 : -1;
      this.hand = place(near) || !place(-near) ? near : -near;
    }
    if (!place(this.hand)) {
      shoulder.set(from.x - fx * 0.2 - fz * 0.6 * this.hand, from.y + 1.7, from.z - fz * 0.2 + fx * 0.6 * this.hand);
    }
    this.wantPosition.lerp(shoulder, this.together);
    shoulder.set(lerp(from.x, other.x, 0.72), Math.max(from.y, other.y) + 1.12, lerp(from.z, other.z, 0.72));
    this.wantTarget.lerp(shoulder, this.together);
    // So that she walks off the way the view already faces.
    if (on) this.yaw = dampAngle(this.yaw, yaw, 3, dt);
  }

  private runShot(dt: number): number {
    this.shotTime += dt;
    const fov = this.shot!(this.shotTime, this.wantPosition, this.wantTarget) ?? BASE_FOV;
    this.wantPosition.y = Math.max(this.wantPosition.y, this.floor(this.wantPosition.x, this.wantPosition.z) + 0.4);
    return fov;
  }

  private floor(x: number, z: number): number {
    const { state } = this;
    const ground = this.world.heightAt(x, z);
    return ground > state.tide ? ground : Math.max(ground, state.tide + swellAt(x, z, state.tide - ground, state, swell).height);
  }

  private follow(dt: number, input: Input): number {
    const p = this.state.player;
    const speed = Math.hypot(p.velocity.x, p.velocity.z);
    const gliding = p.mode === 'glide';

    if (input.look.x || input.look.y) {
      this.idleLook = 0;
      this.wanted = null;
      this.yaw += input.look.x;
      this.pitch = clamp(this.pitch + input.look.y, -1.25, 0.75);
      this.elsewhere = true;
    } else {
      this.idleLook += dt;
    }
    if (input.zoom) {
      this.distance = clamp(this.distance * (1 + input.zoom * 0.12), 2.6, 11);
      input.zoom = 0;
    }
    if (this.wanted !== null) {
      this.yaw = dampAngle(this.yaw, this.wanted, 2.4, dt);
      const off = this.yaw - this.wanted;
      if ((this.turnFor -= dt) < 0 || Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.05) this.wanted = null;
    }
    // Drift back behind the player once they have stopped steering the view.
    if (gliding && this.idleLook > 0.5) {
      this.yaw = dampAngle(this.yaw, p.yaw, 2.2, dt);
      this.pitch = damp(this.pitch, -0.2, 0.8, dt);
    } else if (p.boat && this.idleLook > 1.2 && speed > 1.2) {
      this.yaw = dampAngle(this.yaw, p.yaw, 0.6, dt);
      this.pitch = damp(this.pitch, -0.17, 0.5, dt);
    } else if (p.riding && this.idleLook > 0.9 && speed > 2.5) {
      this.yaw = dampAngle(this.yaw, p.yaw, 1.15, dt);
    } else if (this.idleLook > 1.6 && speed > 2 && input.move.y > -0.2) {
      // Whoever leaves the mouse alone is playing on the keys, and should never need it to see where they are going.
      // Pushed straight to one side she goes round in a wide ring, and not on the spot.
      const ring = 0.4 + 0.6 * clamp(input.move.y / (Math.abs(input.move.x) || 1));
      const turn = input.device === 'touch' ? 1.3 * ring : lerp(0.55, 1.25, clamp((this.idleLook - 4) / 3));
      const off = this.guide === null || this.wanted !== null || p.mode !== 'walk' || p.boat || p.riding ? Infinity : this.guide - this.yaw;
      const wide = off === Infinity ? off : Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
      if (wide < 0.4) this.elsewhere = false;
      const along = !this.elsewhere && input.move.y > 0.35 && Math.abs(input.move.x) < input.move.y && wide < 1.3;
      if (along) this.yaw = dampAngle(this.yaw, this.guide!, 0.9, dt);
      else this.yaw = dampAngle(this.yaw, p.yaw, turn * Math.abs(input.move.x) + 0.12, dt);
    }

    // The focus point lags a touch, more in height so steps and hops do not jolt.
    if (!this.focusReady) {
      this.focus.copy(p.position);
      this.focusReady = true;
    }
    const follow = gliding ? 9 : 14;
    this.focus.x = damp(this.focus.x, p.position.x, follow, dt);
    this.focus.z = damp(this.focus.z, p.position.z, follow, dt);
    this.focus.y = damp(this.focus.y, p.position.y, gliding ? 7 : 9, dt);
    if (this.focus.distanceToSquared(p.position) > 100) this.focus.copy(p.position);

    // A narrow screen needs more room round the figure.
    const narrow = this.camera.aspect < 1;
    const room = narrow ? 1.3 : 1;
    const riding = p.riding || !!p.boat;
    this.mounted = damp(this.mounted, riding ? 1 : 0, 2.4, dt);
    this.afloat = damp(this.afloat, p.boat ? 1 : 0, 2.4, dt);
    this.over = damp(this.over, this.crowd && !riding && !gliding ? 1 : 0, 1.6, dt);
    const wanted = this.distance * room * (1 + this.over * 0.75) * (gliding ? 1.45 : 1 + this.afloat * 0.12 + this.mounted * (0.22 + clamp((speed - 6) / 9) * 0.12));
    const ox = this.focus.x;
    const oy = this.focus.y + (gliding ? 1.5 : 1.55 + this.mounted * 0.85 - this.afloat * 1.2) + this.over * 1.9;
    const oz = this.focus.z;

    const chest = this.focus.y + 0.95;
    const open = !gliding && !p.boat;
    // Under a roof there is no looking over the wall.
    const upright = narrow && open && this.roofless();
    // A wall close behind her: a narrow screen has no side to show her on, so it looks down over the wall.
    let tilt = 0;
    if (upright) {
      const enough = Math.min(wanted, 2.6);
      let most = 0;
      for (let t = 0; t < 1.2 && most < enough; t += 0.33) {
        const { free } = this.back(ox, oy, oz, this.pitch - t, wanted, chest, true);
        if (free > most + 0.2) [most, tilt] = [free, t];
      }
    }
    this.tilt = damp(this.tilt, tilt, tilt > this.tilt ? 9 : 2.5, dt);
    const pitch = Math.max(this.pitch - this.tilt, -1.25);
    const cy = Math.cos(pitch);
    const dx = -Math.sin(this.yaw) * cy;
    const dy = -Math.sin(pitch);
    const dz = -Math.cos(this.yaw) * cy;
    const { free, lift } = this.back(ox, oy, oz, pitch, wanted, chest, open);
    this.lift = damp(this.lift, lift, lift > this.lift ? 12 : 3, dt);
    this.reach = free < this.reach ? damp(this.reach, free, 18, dt) : damp(this.reach, free, 3, dt);
    this.wantPosition.set(ox + dx * this.reach, oy + dy * this.reach, oz + dz * this.reach);
    // With a wall close behind there is no room to stand back, so look over the keeper's shoulder instead.
    let aside = gliding ? 0 : clamp((2.4 - this.reach) / 1.7) * (narrow && open ? 0.3 : 1);
    const sx = -Math.cos(this.yaw) * 0.55;
    const sz = Math.sin(this.yaw) * 0.55;
    if (aside > 0 && this.colliders.blocks(this.wantPosition.x + sx, this.wantPosition.y + 0.3, this.wantPosition.z + sz, 0.2)) aside = 0;
    this.aside = damp(this.aside, aside, 7, dt);
    // Only half as far on a narrow screen, or she is out of the picture.
    const off = this.shoulder && !riding && !gliding ? (narrow ? 0.5 : 1.15) : 0;
    const clear = !off || !this.colliders.blocks(this.wantPosition.x + sx * 2, this.wantPosition.y, this.wantPosition.z + sz * 2, 0.25);
    this.off = damp(this.off, clear ? off : 0, 3, dt);
    const across = this.aside + this.off / 0.55;
    this.wantPosition.x += sx * across;
    this.wantPosition.y += 0.3 * this.aside;
    this.wantPosition.z += sz * across;
    const floor = this.floor(this.wantPosition.x, this.wantPosition.z) + 0.45;
    this.wantPosition.y = Math.max(this.wantPosition.y, floor, chest + this.lift * this.reach);

    // Look a little ahead and over the shoulder, so the player sits left of centre.
    const side = gliding ? 0 : 0.42 + this.aside * 0.5 + this.mounted * 0.35 + this.afloat * 0.35 + this.off;
    // Close to her on a narrow screen, look at her and not past her.
    const close = narrow && open ? clamp((2.8 - this.reach) / 1.2) : 0;
    const ahead = 2 * (1 - close);
    this.wantTarget.set(
      ox + Math.sin(this.yaw) * ahead - Math.cos(this.yaw) * side * (1 - close),
      oy + Math.sin(pitch) * ahead + 0.12 - this.over * 1.5 - close * 0.45,
      oz + Math.cos(this.yaw) * ahead + Math.sin(this.yaw) * side * (1 - close),
    );
    this.talk(dt, speed);
    // A cell three metres across, on a narrow screen: a wider lens, or there is only wall to be seen.
    const cramped = narrow && this.state.lockup ? 13 * (1 - this.together) : 0;
    return BASE_FOV + cramped - this.together * 9 + clamp((speed - 5) / (gliding ? 16 : 10)) * (gliding ? 15 : 13);
  }

  /** How far back it could stand if it looked this way, before it met a wall or a house. */
  room(yaw: number): number {
    const was = this.yaw;
    this.yaw = yaw;
    const { x, y, z } = this.focus;
    const { free } = this.back(x, y + 1.55, z, this.pitch, this.distance, y + 0.95, true);
    this.yaw = was;
    return free;
  }
  /** Is there only sky over her? */
  private roofless(): boolean {
    const { state, world } = this;
    if (state.inside || state.lockup) return false;
    const { x, z } = this.focus;
    if ((world.inCave?.(x, z) ?? 0) > 0) return false;
    const { tomb } = world.sites;
    if (!tomb || world.where === 'mainland') return true;
    const { position: a, chamber: b } = tomb;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz));
    return Math.hypot(x - a.x - dx * t, z - a.z - dz * t) > 4;
  }
  private tilt = 0;
  private readonly found = { free: 0, lift: 0 };
  /** Walks outwards behind her until something is in the way: how far that is, and how steep the ground behind her climbs. */
  private back(ox: number, oy: number, oz: number, pitch: number, wanted: number, chest: number, open: boolean) {
    const cy = Math.cos(pitch);
    const dx = -Math.sin(this.yaw) * cy;
    const dy = -Math.sin(pitch);
    const dz = -Math.cos(this.yaw) * cy;
    const { found } = this;
    found.free = wanted;
    found.lift = -1;
    for (let d = 0.6; d <= wanted; d += 0.4) {
      const x = ox + dx * d;
      const y = oy + dy * d;
      const z = oz + dz * d;
      // The ground behind her can stand between them. A bank is looked over, and a face of rock is a wall.
      const rise = open ? (this.floor(x, z) + 0.3 - chest) / d : -1;
      if (this.colliders.blocks(x, y, z, 0.25) || rise > 1.15) {
        found.free = Math.max(0.7, d - 0.4);
        break;
      }
      found.lift = Math.max(found.lift, rise);
    }
    return found;
  }
}
