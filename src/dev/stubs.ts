import * as THREE from 'three';
import { dampAngle } from '../core/math';
import type { Audio, Ctx, DogCommand, GameState, Life } from '../core/types';

/** Plain stand-ins so the game can be played before the real animals and sound exist. */
export function createLife(ctx: Ctx): Life {
  const group = new THREE.Group();
  const coat = new THREE.MeshLambertMaterial({ color: 0xd8a02c });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.0, 4, 10).translate(0, 0.85, 0), coat);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.06, 1.3).translate(0, 2.2, 0), coat);
  const dog = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.8).translate(0, 0.4, 0), new THREE.MeshLambertMaterial({ color: 0x2b2522 }));
  body.add(wing);
  group.add(body, dog);
  ctx.scene.add(group);
  let command: DogCommand = { do: 'follow' };
  let timer = 0;
  let yaw = 0;
  const to = new THREE.Vector3();
  return {
    object: group,
    command(c) { command = c; timer = 0; },
    placeDog(p, y) { dog.position.copy(p); yaw = y; },
    lanternPosition: (out) => out.copy(body.position).add(new THREE.Vector3(0.4, 1, 0.3)),
    update(dt, state: GameState) {
      const p = state.player;
      body.position.copy(p.position);
      body.rotation.set(0, p.yaw, 0);
      wing.visible = p.mode === 'glide';
      const d = dog.position;
      let want: THREE.Vector3 | null = null;
      if (command.do === 'follow') want = to.copy(p.position);
      if (command.do === 'lead') want = d.distanceTo(p.position) < 14 ? to.copy(command.to) : null;
      if (command.do === 'dig') {
        want = to.copy(command.at);
        if (d.distanceTo(command.at) < 1.6 && (timer += dt) > 2) {
          ctx.events.emit('dog:dig', { position: d });
          command = { do: 'sit' };
        }
      }
      if (command.do === 'ride') d.copy(p.position);
      else if (want && d.distanceTo(want) > 1.8) {
        yaw = dampAngle(yaw, Math.atan2(want.x - d.x, want.z - d.z), 9, dt);
        d.x += Math.sin(yaw) * 9.5 * dt;
        d.z += Math.cos(yaw) * 9.5 * dt;
      }
      if (command.do !== 'ride') d.y = Math.max(ctx.world!.heightAt(d.x, d.z), state.tide - 0.3);
      if (d.distanceTo(p.position) > 45 && command.do === 'follow') d.copy(p.position);
      dog.rotation.y = yaw;
      state.dog.position.copy(d);
    },
    dispose() { ctx.scene.remove(group); },
  };
}

export function createAudio(ctx: Ctx): Audio {
  let round = -1;
  let gap = false;
  ctx.events.on('ending:round', () => (round = 0));
  ctx.events.on('player:whistle', () => gap && setTimeout(() => ctx.events.emit('ending:resolved', {}), 1500));
  return {
    async start() {},
    setVolume() {},
    playChime() {},
    setDuck() {},
    update(dt) {
      if (round >= 0 && !gap && (round += dt) > 24) {
        gap = true;
        ctx.events.emit('ending:gap', {});
      }
    },
    dispose() {},
  };
}
