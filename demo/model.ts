/** Turntable for looking at a single figure at rest. */
import * as THREE from 'three';
import { buildDog } from '../src/life/dog/model';

const q = new URLSearchParams(location.search);
const W = +(q.get('w') ?? 640);
const H = +(q.get('h') ?? 480);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(W, H);
r.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(r.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb4bf);
const sun = new THREE.DirectionalLight(0xffe2b8, 3);
sun.position.set(2, 3, 2.5);
scene.add(sun, new THREE.HemisphereLight(0xbcd6ea, 0x6a6a4a, 1.3));
const cam = new THREE.PerspectiveCamera(30, W / H, 0.01, 50);
const t0 = performance.now();
const m = buildDog((q.get('q') as 'high') ?? 'high');
const ms = performance.now() - t0;
scene.add(m.root);
(window as any).__shot = (yaw: number, pitch: number, dist: number, tx = 0, ty = 0.42, tz = 0) => {
  cam.position.set(tx + Math.sin(yaw) * Math.cos(pitch) * dist, ty + Math.sin(pitch) * dist, tz + Math.cos(yaw) * Math.cos(pitch) * dist);
  cam.lookAt(tx, ty, tz);
  r.render(scene, cam);
  return r.domElement.toDataURL('image/jpeg', 0.92);
};
(window as any).__info = { ms, tris: m.triangles };
