import * as THREE from 'three';
import type { World } from '../core/types';

/** Where the island lies as seen from the mainland: past the last of the land, off Maghera. */
export const OFFING = new THREE.Vector3(-60, 0, -1650);
/** Half the width of the island that is copied, in metres. */
const REACH = 560;
const CELLS = 72;
/** How much smaller the copy is, so it looks as far off as it should. */
const SCALE = 0.36;

const GRASS = new THREE.Color(0x5d7440);
const HEATH = new THREE.Color(0x6b5b4a);
const ROCK = new THREE.Color(0x77716a);
const SAND = new THREE.Color(0xc9b892);

/**
 * The island in the distance, copied from the real one, so that its hill and its low end are in the right places.
 * It has to be made while she is still on the island, since that is when the ground is the island's.
 */
export class Offing {
  readonly object = new THREE.Group();
  readonly window: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private land: THREE.MeshLambertMaterial;
  private smoke: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(world: World) {
    const side = CELLS + 1;
    const positions = new Float32Array(side * side * 3);
    const colours = new Float32Array(side * side * 3);
    const tint = new THREE.Color();
    for (let j = 0, o = 0; j < side; j++) {
      for (let i = 0; i < side; i++, o += 3) {
        const x = (i / CELLS - 0.5) * 2 * REACH;
        const z = (j / CELLS - 0.5) * 2 * REACH;
        const y = world.heightAt(x, z);
        positions.set([x * SCALE, Math.max(-6, y) * SCALE, z * SCALE], o);
        const steep = Math.hypot(world.heightAt(x + 6, z) - y, world.heightAt(x, z + 6) - y) / 6;
        tint.copy(GRASS).lerp(HEATH, THREE.MathUtils.smoothstep(y, 45, 100)).lerp(SAND, 1 - THREE.MathUtils.smoothstep(y, 1.5, 4)).lerp(ROCK, THREE.MathUtils.smoothstep(steep, 0.6, 1.2));
        tint.toArray(colours, o);
      }
    }
    const index: number[] = [];
    for (let j = 0; j < CELLS; j++) {
      for (let i = 0; i < CELLS; i++) {
        const a = j * side + i;
        index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
      }
    }
    const land = new THREE.BufferGeometry();
    land.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    land.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    land.setIndex(index);
    land.computeVertexNormals();
    this.land = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.object.add(new THREE.Mesh(land, this.land));

    const house = world.sites.cottage?.position ?? new THREE.Vector3();
    const at = house.clone().multiplyScalar(SCALE);
    this.smoke = new THREE.Mesh(
      new THREE.PlaneGeometry(58, 62).translate(20, 31, 0),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 }, uAmount: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec2 vUv;
          uniform float uTime, uAmount;
          void main() {
            float h = vUv.y;
            float middle = 0.12 + 0.62 * pow(h, 1.4) + 0.07 * sin(h * 11.0 - uTime * 0.5) * h;
            float width = 0.035 + 0.24 * h;
            float a = smoothstep(width, 0.0, abs(vUv.x - middle)) * smoothstep(0.95, 0.05, h) * smoothstep(0.0, 0.05, h);
            gl_FragColor = vec4(vec3(0.86, 0.89, 0.93), a * 0.85 * uAmount);
          }`,
      }),
    );
    this.smoke.position.copy(at);
    // One lamp, the glow about it, and what the water makes of it as far as the shore.
    this.window = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 180),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: this.smoke.material.uniforms.uTime, uAmount: { value: 0 }, uSea: { value: at.y + 3 } },
        vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec2 vAt;
          uniform float uTime, uAmount, uSea;
          void main() {
            float d = length(vAt);
            float flame = 0.93 + 0.07 * sin(uTime * 7.0) * sin(uTime * 4.3);
            float lamp = smoothstep(3.4, 1.8, d) + 0.5 * exp(-d * 0.11) * smoothstep(45.0, 20.0, d);
            float down = -vAt.y - uSea;
            float wave = 0.5 + 0.5 * sin(down * 1.7 - uTime * 1.6 + 1.5 * sin(down * 0.6 + uTime * 0.7));
            float wide = 3.4 + down * 0.09 + 1.6 * sin(down * 0.9 + uTime * 1.1);
            float sea = step(0.0, down) * (1.0 - smoothstep(wide * 0.3, wide + 1.5, abs(vAt.x))) * wave * (1.0 - smoothstep(5.0, 85.0, down)) * 0.8;
            gl_FragColor = vec4(vec3(1.0, 0.72, 0.36) * (lamp + sea) * flame * uAmount, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.window.position.copy(at).y += 3;
    // After the sea, or its path on the water is lost under it.
    this.window.renderOrder = 60;
    this.object.add(this.smoke, this.window);
    this.object.position.copy(OFFING);
    this.object.name = 'offing';
    this.lamp = 0;
    this.object.traverse((o) => (o.castShadow = o.receiveShadow = false));
  }

  /** How far the night has taken it: at 1 there is nothing out there. */
  set gone(k: number) {
    this.land.transparent = k > 0;
    this.land.opacity = 1 - k;
    this.land.needsUpdate = true;
  }

  /** How bright the lamp in its window is. */
  set lamp(k: number) {
    this.window.material.uniforms.uAmount.value = k;
    this.window.visible = k > 0;
  }

  /** Turns the smoke and the window to whoever is looking. `daylight` 1 by day, 0 at night. */
  update(dt: number, eye: THREE.Vector3, daylight: number): void {
    const turn = Math.atan2(eye.x - OFFING.x, eye.z - OFFING.z);
    this.smoke.rotation.y = this.window.rotation.y = turn;
    this.smoke.material.uniforms.uTime.value += dt;
    this.smoke.material.uniforms.uAmount.value = daylight;
  }
}
