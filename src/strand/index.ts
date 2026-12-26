/**
 * Before light on Friday, over the mark of the keel: somebody has got there ahead of her. src/saga says when each part of it happens, and this is his body.
 *
 *   lair(site)      where she can lie in the grass above the mark
 *   begin(site)     he is at it already, going backwards up the strand with one boot dragging, and the mark goes with it
 *   listen()        he stops, and looks round
 *   approach(to)    up into the grass; `near` once he is there
 *   leave()         torches at the far end, and he walks off the other way
 *   end()
 *
 * She is not to know who it is, so there is nothing of him but a shape: no face, and his hands put away.
 */
import * as THREE from 'three';
import { Lamps } from '../callout/lamps';
import type { ColliderIndex } from '../core/colliders';
import { clamp, damp, dampAngle, smoothstep } from '../core/math';
import type { Borrowed, Ctx, GameState, Life, World } from '../core/types';
import { dancer, type Playing, type Runner } from '../gaa/crowd';
import { Hold } from '../life/player/figure';

interface Deps {
  world: World;
  life: Life;
  state: GameState;
  colliders: ColliderIndex;
}
interface Site { position: THREE.Vector3; yaw: number }

/** Where he starts and leaves off, in metres down the mark from its middle. Half of it is still there afterwards. */
const FROM = 6;
const TO = 0.5;
/** Seconds for one pull of the boot. */
const PULL = 1.25;
/** What they are called on the head in src/life/player/folk.ts. Anybody would know him by it. */
const HATS = new Set(['hat', 'cap']);
const TORCH = new THREE.Color(1, 0.93, 0.74);

export class Strand {
  readonly object: THREE.Object3D;
  readonly position = new THREE.Vector3();
  mind: 'off' | 'rub' | 'listen' | 'come' | 'near' | 'leave' = 'off';
  private lamps: Lamps;
  private dark = night();
  private lent: Borrowed | null = null;
  private playing: Playing | null = null;
  private was: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
  private hold = new Hold();
  private run: Runner = { x: 0, z: 0, yaw: 0, speed: 0, ash: false, move: 'run', t: 0, carrying: false, solo: -1, eyes: new THREE.Vector3() };
  private site: Site = { position: new THREE.Vector3(), yaw: 0 };
  private to = new THREE.Vector3();
  private yaw = 0;
  private away = 0;
  private speed = 0;
  private down = FROM;
  private pull = 0;
  private time = 0;
  private t = 0;

  constructor(private ctx: Ctx, private deps: Deps) {
    this.lamps = new Lamps(ctx.uniforms, 3);
    this.object = this.lamps.object;
    this.object.visible = false;
  }

  get near(): boolean {
    return this.mind === 'near';
  }

  /** Where the first of the torches is. */
  get torch(): THREE.Vector3 {
    return this.lamps.list[0].at;
  }

  /** In the nearest long grass above the mark that has a clear view down to it. */
  lair({ position: p, yaw }: Site): THREE.Vector3 {
    const { world, colliders } = this.deps;
    const at = new THREE.Vector3();
    let best = -Infinity;
    const out = new THREE.Vector3();
    for (let d = 11; d <= 24; d += 1.5)
      for (let turn = -0.6; turn <= 0.61; turn += 0.2) {
        const a = yaw + Math.PI + turn;
        at.set(p.x + Math.sin(a) * d, 0, p.z + Math.cos(a) * d);
        at.y = world.heightAt(at.x, at.z);
        let worth = (world.surfaceAt(at.x, at.z) === 'grass' ? 6 : 0) + (world.coverAt?.(at.x, at.z) ?? 0) * 5 - Math.abs(d - 14) * 0.25 - Math.abs(turn);
        for (let k = 0; k < 1; k += 0.1) {
          const x = at.x + (p.x - at.x) * k;
          const z = at.z + (p.z - at.z) * k;
          const eye = at.y + 0.9 + (p.y + 0.6 - at.y - 0.9) * k;
          if (world.heightAt(x, z) > eye || colliders.blocks(x, world.heightAt(x, z) + 0.7, z, 0.4)) worth -= 8;
        }
        if (worth > best) {
          best = worth;
          out.copy(at);
        }
      }
    return out;
  }

  begin(site: Site): void {
    this.end();
    this.site = site;
    this.lent = this.deps.life.people?.borrow?.('condy') ?? null;
    if (this.lent) {
      this.playing = dancer(this.lent.rig, this.lent.tall, 31);
      let top: THREE.Object3D = this.lent.rig.bones[0];
      while (top.parent && top.parent.name !== 'people') top = top.parent;
      top.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        this.was.push([m, m.material]);
        m.material = this.dark;
        if (HATS.has(m.name)) m.visible = false;
      });
    }
    Object.assign(this, { mind: 'rub', down: FROM, pull: 0, time: 0, t: 0, speed: 0, yaw: site.yaw });
    this.along(FROM);
    this.object.visible = true;
  }

  listen(): void {
    this.go('listen');
  }

  approach(to: THREE.Vector3): void {
    this.to.copy(to);
    this.go('come');
  }

  leave(): void {
    this.away = this.flattest();
    this.go('leave');
  }

  /** The way along the strand with the least of a hill in it, one way or the other. The torches are at the other end. */
  private flattest(): number {
    const { world, state, colliders } = this.deps;
    const { position: p, site } = this;
    let best = Infinity;
    let way = site.yaw - Math.PI / 2;
    for (const side of [-1, 1])
      for (let turn = -0.5; turn <= 0.51; turn += 0.25) {
        const a = site.yaw + side * (Math.PI / 2 + turn);
        let cost = Math.abs(turn);
        let last = p.y;
        for (let d = 2; d <= 24; d += 2) {
          const x = p.x + Math.sin(a) * d;
          const z = p.z + Math.cos(a) * d;
          const y = world.heightAt(x, z);
          cost += Math.abs(y - last) + (y < state.tide + 0.25 ? 4 : 0) + (colliders.blocks(x, y + 0.9, z, 0.3) ? 6 : 0);
          last = y;
        }
        if (cost < best) [best, way] = [cost, a];
      }
    return way;
  }

  end(): void {
    for (const [mesh, material] of this.was) {
      mesh.material = material;
      if (HATS.has(mesh.name)) mesh.visible = true;
    }
    this.was = [];
    this.lent?.back();
    this.lent = this.playing = null;
    this.lamps.clear();
    this.object.visible = false;
    this.mind = 'off';
  }

  private go(mind: Strand['mind']): void {
    this.mind = mind;
    this.t = 0;
  }

  /** Beside the mark, `down` metres towards the sea from the middle of it. */
  private along(down: number): void {
    const { position: p, yaw } = this.site;
    this.position.set(p.x + Math.sin(yaw) * down + Math.cos(yaw) * 0.12, 0, p.z + Math.cos(yaw) * down - Math.sin(yaw) * 0.12);
  }

  update(dt: number): void {
    if (this.mind === 'off') return;
    const { deps, position, site } = this;
    const her = deps.state.player.position;
    this.time += dt;
    this.t += dt;
    let face = this.yaw;
    if (this.mind === 'rub') {
      // Facing the sea, and going backwards: a step, and then the other boot dragged after it.
      this.pull += dt / PULL;
      if (this.pull >= 1 && this.down > TO) {
        this.pull -= 1;
        this.ctx.events.emit('peril:beat', { id: 'strand', beat: 'step', position });
      }
      this.speed = this.down > TO ? 0.75 * Math.sin(Math.min(1, this.pull) * Math.PI) ** 2 : 0;
      this.down = Math.max(TO, this.down - this.speed * dt);
      this.along(this.down);
      deps.world.rubbed?.((FROM - this.down) / (FROM - TO));
      face = site.yaw;
    } else if (this.mind === 'come') {
      const dx = this.to.x - position.x;
      const dz = this.to.z - position.z;
      const left = Math.hypot(dx, dz);
      this.speed = damp(this.speed, clamp(left * 1.2, 0.25, 1.25), 3, dt);
      face = Math.atan2(dx, dz);
      const step = Math.min(left, this.speed * dt);
      if (left > 0.05) position.addScaledVector(v.set(dx / left, 0, dz / left), step);
      else this.go('near');
    } else if (this.mind === 'near') {
      this.speed = damp(this.speed, 0, 6, dt);
      // Looking about over her head. He knows that there is somebody, and not where.
      face = Math.atan2(her.x - position.x, her.z - position.z) + 0.75 * Math.sin(this.t * 0.7 + 0.6);
    } else if (this.mind === 'leave') {
      // A look at the lights, and then off along the strand the other way with his back to them.
      const { away } = this;
      if (this.t > 2.2) {
        face = away;
        this.speed = damp(this.speed, 1.35, 2.5, dt);
        position.addScaledVector(v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), this.speed * dt);
      } else face = away + Math.PI;
    } else {
      this.speed = damp(this.speed, 0, 9, dt);
      // Straightens first, and it is a moment before he turns.
      if (this.t > 1.1) face = Math.atan2(her.x - position.x, her.z - position.z);
    }
    this.yaw = dampAngle(this.yaw, face, this.mind === 'near' ? 1.6 : 2.6, dt);
    position.y = deps.world.heightAt(position.x, position.z);
  }

  /** One boot steps back and takes his weight. The other stays behind on the mark, and is dragged up after it with its side to the sand. */
  private scuff(playing: Playing): void {
    const p = clamp(this.pull);
    // How far he goes at one pull: `update` has the speed of it.
    const far = 0.375 * PULL;
    const gone = p - Math.sin(p * 2 * Math.PI) / (2 * Math.PI);
    const step = smoothstep(0, 0.32, p);
    const drag = smoothstep(0.22, 1, p);
    this.sole(playing, 1, 0.13, 0.2 + far * (gone - step), 0.07 * Math.sin(Math.PI * step), 0.12, 0.15);
    this.sole(playing, -1, 0.17 + 0.09 * Math.sin(Math.PI * drag), 0.16 + far * (gone - drag), 0, -0.1, 0.75);
  }

  private sole(playing: Playing, S: 1 | -1, across: number, ahead: number, up: number, tip: number, out: number): void {
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const { position: at } = this;
    const lie = this.deps.world.heightAt(at.x + s * ahead + c * across * S, at.z + c * ahead - s * across * S) - at.y;
    playing.foot(S, v.set(across * S, 0.095 + up + lie, ahead).divideScalar(this.lent?.tall ?? 1), tip, out);
  }

  draw(dt: number): void {
    if (this.mind === 'off') return;
    const { playing, lent, run, position, hold, lamps, ctx, site, deps } = this;
    if (playing && lent) {
      const rubbing = this.mind === 'rub';
      Object.assign(run, { x: position.x, z: position.z, yaw: this.yaw, speed: rubbing ? -this.speed : this.speed });
      const ahead = rubbing ? 0.9 : 8;
      run.eyes.set(position.x + Math.sin(this.yaw) * ahead, rubbing ? 0 : 1.5, position.z + Math.cos(this.yaw) * ahead);
      playing.play(dt, this.time, run);
      if (rubbing) this.scuff(playing);
      for (const s of [1, -1] as const) {
        hold.at.set(0.215 * s, 0.93, 0.06);
        hold.fingers.set(0, -1, 0.25);
        hold.palm.set(-s, 0, 0);
        hold.pole.set(0.8 * s, -0.4, -0.8);
        hold.spread(0.02);
        playing.hand(s, hold);
      }
      const { position: at, rotation } = playing.root;
      at.y += position.y;
      lent.stand(at, rotation.y, dt);
    }
    // Along the strand from the end he does not go to, swinging as they are carried.
    const lit = this.mind === 'leave' ? smoothstep(0, 1.2, this.t) : 0;
    lamps.list.forEach((lamp, i) => {
      const far = 74 + i * 7 - (this.mind === 'leave' ? this.t * 1.5 : 0);
      const a = site.yaw - Math.sign(Math.sin(this.away - site.yaw)) * (Math.PI / 2) + (i - 1) * 0.05;
      const { at } = lamp;
      at.set(site.position.x + Math.sin(a) * far, 0, site.position.z + Math.cos(a) * far);
      at.y = Math.max(deps.world.heightAt(at.x, at.z), deps.state.tide) + 1.3 + 0.12 * Math.sin(this.time * 4.4 + i * 2);
      lamp.color.copy(TORCH);
      lamp.size = 3.4;
      // Brighter as it swings round this way.
      lamp.strength = lit * (0.55 + 0.45 * Math.sin(this.time * (1.1 + i * 0.23) + i * 1.9) ** 2);
    });
    lamps.update(dt, ctx.renderer.domElement.height, deps.state.wind);
  }
}
const v = new THREE.Vector3();

/** Black, with as much of the sky along its edges as shows there is somebody in it. */
function night(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ color: 0x11141b });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
      totalEmissiveRadiance += vec3(0.010, 0.015, 0.027) * (0.25 + pow(edge, 2.5) * (1.0 + 0.8 * normalize(vNormal).y));`,
    );
  };
  return m;
}
