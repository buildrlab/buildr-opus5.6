/** Steps the dog through poses and gaits without a brain, for frame-by-frame checks. */
import * as THREE from 'three';
import { buildDog } from '../src/life/dog/model';
import { DogMotion, REST_POSE } from '../src/life/dog/motion';
import { makeRng } from '../src/core/rng';

const q = new URLSearchParams(location.search);
const W = +(q.get('w') ?? 480);
const H = +(q.get('h') ?? 360);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(W, H);
r.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(r.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb4bf);
const sun = new THREE.DirectionalLight(0xffe2b8, 3);
sun.position.set(2, 3, 2.5);
scene.add(sun, new THREE.HemisphereLight(0xbcd6ea, 0x6a6a4a, 1.3));
const hill = +(q.get('hill') ?? 0);
const ground = (x: number, z: number) => hill * (Math.sin(z * 0.9) * 0.45 + Math.sin(x * 1.3 + 1) * 0.12);
const g = new THREE.PlaneGeometry(40, 160, 160, 640);
g.rotateX(-Math.PI / 2);
g.translate(0, 0, 70);
const gp = g.attributes.position;
const col: number[] = [];
for (let i = 0; i < gp.count; i++) {
  gp.setY(i, ground(gp.getX(i), gp.getZ(i)));
  const c = (Math.floor(gp.getX(i) / 0.4) + Math.floor(gp.getZ(i) / 0.4)) & 1 ? 0.42 : 0.5;
  col.push(c, c + 0.04, c - 0.12);
}
g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
g.computeVertexNormals();
scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
const cam = new THREE.PerspectiveCamera(30, W / H, 0.01, 90);
const rng = makeRng('x', 'pose');
const m = buildDog((q.get('q') as 'high') ?? 'medium');
scene.add(m.root, m.bibMesh);
const d = new DogMotion(m, ground, rng);
d.place(new THREE.Vector3(), 0);
let slipMax = 0;
let floatMax = -9;
let sinkMax = 9;
const prev = d.feet.map(() => new THREE.Vector3());
const paw = new THREE.Vector3();
const api = {
  d,
  REST: REST_POSE,
  pose(o: object) {
    Object.assign(d.want, REST_POSE, o);
  },
  run(sec: number, speed = 0, yawRate = 0, each?: string) {
    const f = each ? (new Function('d', 't', each) as (d: DogMotion, t: number) => void) : null;
    slipMax = 0;
    floatMax = -9;
    sinkMax = 9;
    const n = Math.round(sec * 60);
    for (let i = 0; i < n; i++) {
      d.speed += (speed - d.speed) * 0.06;
      d.yawRate = yawRate;
      d.yaw += yawRate / 60;
      d.position.x += (Math.sin(d.yaw) * d.speed) / 60;
      d.position.z += (Math.cos(d.yaw) * d.speed) / 60;
      f?.(d, i / 60);
      d.update(1 / 60);
      m.root.updateMatrixWorld(true);
      d.feet.forEach((ft, k) => {
        ft.bones.paw.getWorldPosition(paw);
        if (ft.t < 0 && ft.holdW < 0.01) {
          if (prev[k].lengthSq()) slipMax = Math.max(slipMax, Math.hypot(paw.x - prev[k].x, paw.z - prev[k].z));
          const h = paw.y - 0.03 - ground(paw.x, paw.z);
          floatMax = Math.max(floatMax, h);
          sinkMax = Math.min(sinkMax, h);
          prev[k].copy(paw);
        } else prev[k].set(0, 0, 0);
      });
    }
    return { slip: +slipMax.toFixed(4), float: +floatMax.toFixed(3), sink: +sinkMax.toFixed(3) };
  },
  shot(yaw = 1.57, pitch = 0.08, dist = 2.7, ty = 0.36) {
    const p = d.position;
    const y = d.yaw + yaw;
    cam.position.set(
      p.x + Math.sin(y) * Math.cos(pitch) * dist,
      p.y + ty + Math.sin(pitch) * dist,
      p.z + Math.cos(y) * Math.cos(pitch) * dist,
    );
    cam.lookAt(p.x, p.y + ty, p.z);
    r.render(scene, cam);
    return r.domElement.toDataURL('image/jpeg', 0.9);
  },
};
(window as any).L = api;
