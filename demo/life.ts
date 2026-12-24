/** The living things on their own. ?world=1 uses the real island, otherwise a small stand-in hill. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EventBus } from '../src/core/events';
import { makeRng } from '../src/core/rng';
import { LIGHT_IDS, type Biome, type Ctx, type GameState, type LighthouseSite, type Spot, type World } from '../src/core/types';
import { create } from '../src/life/index';

const Q = new URLSearchParams(location.search);
const manual = Q.has('manual');
const W = +(Q.get('w') ?? innerWidth);
const H = +(Q.get('h') ?? innerHeight);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: manual });
renderer.setSize(W, H);
renderer.setPixelRatio(manual ? 1 : Math.min(2, devicePixelRatio));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(+(Q.get('fov') ?? 45), W / H, 0.05, 2500);
const uniforms = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector3() },
  uStorm: { value: 0 },
  uPlayer: { value: new THREE.Vector3() },
  uDog: { value: new THREE.Vector3() },
  uTide: { value: 0 },
  uLantern: { value: new THREE.Vector4() },
};
const seed = Q.get('seed') ?? 'wild-gannet-42';
const ctx: Ctx = {
  scene,
  camera,
  renderer,
  seed,
  rng: (n) => makeRng(seed, n),
  quality: (Q.get('q') as 'high') ?? 'high',
  events: new EventBus(),
  uniforms,
};

function standIn(): World {
  const heightAt = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    const base = 9 * (1 - (r / 150) ** 2);
    return base + Math.sin(x * 0.11) * 0.9 + Math.sin(z * 0.13 + 1) * 0.9 + Math.sin(x * 0.45 + z * 0.3) * 0.16;
  };
  const at = (x: number, z: number, yaw = 0): Spot => ({ position: new THREE.Vector3(x, heightAt(x, z), z), yaw });
  const biomeAt = (x: number, z: number): Biome => (heightAt(x, z) < 0 ? 'sea' : heightAt(x, z) < 2.5 ? 'beach' : 'meadow');
  const g = new THREE.PlaneGeometry(420, 420, 260, 260).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const col: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    p.setY(i, heightAt(x, z));
    c.setHex(biomeAt(x, z) === 'meadow' ? 0x7d9152 : 0xd8c79c).multiplyScalar(0.9 + 0.1 * Math.sin(x * 2) * Math.sin(z * 2));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const land = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  land.receiveShadow = true;
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x2d6070, roughness: 0.25, transparent: true, opacity: 0.86 }),
  );
  const box = { kind: 'box' as const, x: 9, z: 30, hx: 4, hz: 0.35, yaw: 0.4, y0: heightAt(9, 30) - 1, y1: heightAt(9, 30) + 1.1 };
  const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 2.1, 0.7), new THREE.MeshStandardMaterial({ color: 0x8b8b84 }));
  wall.position.set(9, box.y1 - 1.05, 30);
  wall.rotation.y = 0.4;
  const object = new THREE.Group();
  object.add(land, sea, wall);
  scene.add(object);
  const path = Array.from({ length: 12 }, (_, i) => at(Math.sin(i * 0.5) * 22, -110 + i * 15).position);
  const lights = LIGHT_IDS.map((id, i): LighthouseSite => {
    const s = at(Math.sin(i * 1.25 + 3) * 90, Math.cos(i * 1.25 + 3) * 90);
    return { ...s, id, base: s.position, lamp: s.position.clone().setY(20), gallery: s, radius: 4 };
  });
  return {
    object,
    heightAt,
    biomeAt,
    surfaceAt: (x, z) => (heightAt(x, z) < 2.5 ? 'sand' : 'grass'),
    colliders: [box],
    sites: {
      landing: at(0, -108, 0),
      lighthouses: lights,
      braziers: [],
      pages: [],
      shards: [at(12, -60), at(-20, -30), at(30, 0)],
      chimes: [],
      launch: at(60, 60),
      paths: [{ from: 'landing', to: 'strand', points: path }],
    },
    setBrazier() {},
    setChimeGlow() {},
    update() {},
    dispose() {},
    sky: { sunDirection: new THREE.Vector3(0.5, 0.6, 0.5), sunColor: new THREE.Color(1, 1, 1), fogColor: new THREE.Color(0.7, 0.8, 0.85) },
  };
}

const state: GameState = {
  time: 0,
  dayTime: 0.42,
  storm: 0,
  wind: new THREE.Vector3(0.3, 0, 0.1),
  gust: 0,
  shelter: 0,
  lit: +(Q.get('lit') ?? 0),
  total: 5,
  lights: Object.fromEntries(LIGHT_IDS.map((i) => [i, { lit: 0, yaw: 0, pitch: 0, beam: 0 }])) as GameState['lights'],
  tide: 0,
  finale: 0,
  cinematic: false,
  catching: 0,
  player: {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    yaw: 0,
    roll: 0,
    grounded: true,
    mode: 'walk',
    gesture: 'none',
    flame: 1,
    shield: 0,
  },
  dog: { position: new THREE.Vector3(), mood: 'happy' },
};

async function main() {
  if (Q.has('world')) ctx.world = await (await import('../src/world/index')).create(ctx);
  else {
    ctx.world = standIn();
    scene.background = new THREE.Color(0xa9c4d2);
    scene.fog = new THREE.Fog(0xa9c4d2, 60, 420);
    const sun = new THREE.DirectionalLight(0xffe4bd, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -9;
    sc.right = sc.top = 9;
    sc.far = 60;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xbcd6ea, 0x6a6a4a, 1.3));
    ctx.world.update = () => {
      sun.target.position.copy(state.player.position);
      sun.position.copy(state.player.position).add(new THREE.Vector3(14, 22, 10));
    };
  }
  const world = ctx.world;
  if (!scene.children.includes(world.object!)) scene.add(world.object!);
  const t0 = performance.now();
  const life = create(ctx);
  const born = performance.now() - t0;
  const pl = state.player;
  pl.position.copy(world.sites.landing.position);
  pl.yaw = world.sites.landing.yaw;
  life.placeDog(pl.position.clone().add(new THREE.Vector3(1.2, 0, 1.5)), pl.yaw);
  camera.position.copy(pl.position).add(new THREE.Vector3(3.2, 1.8, -3.4));

  let wantV = 0;
  let turn = 0;
  let vy = 0;
  const log: string[] = [];
  ctx.events.on('dog:bark', (e) => log.push(`${state.time.toFixed(1)} bark ${e.kind}`));
  ctx.events.on('dog:arrived', () => log.push(`${state.time.toFixed(1)} arrived`));
  ctx.events.on('dog:dig', () => log.push(`${state.time.toFixed(1)} dug`));
  ctx.events.on('dog:petted', () => log.push(`${state.time.toFixed(1)} petted`));
  const step = (dt: number) => {
    state.time += dt;
    uniforms.uTime.value = state.time;
    state.gust = Math.max(0, Math.sin(state.time * 0.9)) * state.storm;
    const s = Math.hypot(pl.velocity.x, pl.velocity.z);
    const v = s + (wantV - s) * (1 - Math.exp(-11 * dt));
    pl.yaw += turn * dt;
    pl.velocity.x = Math.sin(pl.yaw) * v;
    pl.velocity.z = Math.cos(pl.yaw) * v;
    pl.position.x += pl.velocity.x * dt;
    pl.position.z += pl.velocity.z * dt;
    const h = world.heightAt(pl.position.x, pl.position.z);
    if (pl.mode === 'glide') pl.position.y -= 1.2 * dt;
    else if (pl.mode === 'swim') pl.position.y = state.tide - 1.18;
    else if (!pl.grounded) {
      vy -= 21 * dt;
      pl.position.y += vy * dt;
      if (pl.position.y < h) {
        pl.position.y = h;
        pl.grounded = true;
        vy = 0;
      }
    } else pl.position.y = h;
    pl.velocity.y = pl.mode === 'glide' ? -1.2 : vy;
    uniforms.uPlayer.value.copy(pl.position);
    world.update(dt, state);
    life.update(dt, state);
  };
  const api = {
    ctx,
    state,
    life,
    world,
    step,
    log,
    born,
    drive(v: number, t = 0) {
      wantV = v;
      turn = t;
    },
    jump() {
      pl.grounded = false;
      vy = 7.6;
    },
    run(sec: number) {
      for (let i = 0; i < Math.round(sec * 60); i++) step(1 / 60);
    },
    /** Camera round the player ('p') or the dog ('d'); angle is relative to the way they face. */
    shot(who: 'p' | 'd' | THREE.Vector3 = 'p', yaw = Math.PI, pitch = 0.2, dist = 5, up = 1.1) {
      const dog = life.internals.dog;
      const at = who === 'p' ? pl.position : who === 'd' ? dog.position : who;
      const y = yaw + (who === 'p' ? pl.yaw : who === 'd' ? dog.yaw : 0);
      camera.position.set(
        at.x + Math.sin(y) * Math.cos(pitch) * dist,
        at.y + up + Math.sin(pitch) * dist,
        at.z + Math.cos(y) * Math.cos(pitch) * dist,
      );
      camera.lookAt(at.x, at.y + up, at.z);
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/jpeg', 0.9);
    },
    info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, born: Math.round(born) }),
  };
  (window as any).L = api;
  (window as any).__demo = api;
  if (manual) return;

  // Drive about: arrows or WASD, space jumps, E whistles, P pets, L leads to the next light.
  const keys = new Set<string>();
  addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'Space') api.jump();
    if (e.code === 'KeyE') ctx.events.emit('player:whistle', { position: pl.position });
    if (e.code === 'KeyL') life.command({ do: 'lead', to: world.sites.lighthouses[state.lit % 5].position });
    if (e.code === 'KeyF') life.command({ do: 'follow' });
    if (e.code === 'KeyP') {
      pl.gesture = pl.gesture === 'pet' ? 'none' : 'pet';
      if (pl.gesture === 'pet') life.command({ do: 'pet' });
    }
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  const orbit = new OrbitControls(camera, renderer.domElement);
  const last = pl.position.clone();
  renderer.setAnimationLoop(() => {
    api.drive(
      keys.has('KeyW') || keys.has('ArrowUp') ? (keys.has('ShiftLeft') ? 8.8 : 5.4) : 0,
      (keys.has('KeyA') || keys.has('ArrowLeft') ? 2 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 2 : 0),
    );
    step(1 / 60);
    camera.position.add(pl.position).sub(last);
    last.copy(pl.position);
    orbit.target.copy(pl.position).y += 1;
    orbit.update();
    renderer.render(scene, camera);
  });
}
main();
