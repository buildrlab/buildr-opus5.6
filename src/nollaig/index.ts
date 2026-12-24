/**
 * Christmas Eve. A candle goes in the window of every house, so that nobody out in the dark is without somewhere to go. Three houses in the
 * village are waiting for theirs, and she goes round with the lantern. It is there from the 24th of December to the 6th of January. She walks
 * about as she always does, so this never becomes `active`.
 */
import * as THREE from 'three';
import { damp } from '../core/math';
import type { Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import { see } from '../game/ledger';
import { sills } from '../world/build';
import { midnight, snowIn, type Stage } from './midnight';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  stage: Stage;
  say(lines: StoryLine[]): void;
  toast(text: string): void;
}
interface Step { x: number; y: number; z: number; yaw: number }

const KEY = 'skerrylight:candles';
/** From the doorstep back to the middle of the house. */
const DEPTH = 4.3;
/** Under a window or at the door, on either side of the house: metres from the middle of it, out and along. */
const NEAR = [2.4, 5.2];
const ALONG = 4;
const WORDS = [
  'One for anybody still out at sea.',
  'One for anybody on the road.',
  "And one for nobody in particular. Nóra says that's who it's for.",
];

/** The Christmas this is, by the year it began in. */
function thisYear(): number {
  const now = new Date();
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

export function create(ctx: Ctx, deps: Deps): Pastime | null {
  const steps = (deps.world.object?.userData.spots as { steps?: Step[] } | undefined)?.steps ?? [];
  if (!deps.state.christmas || steps.length < 3) return null;
  const sport = new ChristmasEve(ctx, deps, steps.slice(0, 3));
  const [middle] = steps;
  const s = Math.sin(middle.yaw);
  const c = Math.cos(middle.yaw);
  return {
    id: 'nollaig', label: 'Christmas Eve', sport, position: new THREE.Vector3(middle.x, middle.y, middle.z), radius: 24, rank: 0.3,
    start: { x: middle.x + s * 8.5, z: middle.z + c * 8.5, yaw: middle.yaw + Math.PI }, hour: 0.785, lit: 5,
  };
}

class ChristmasEve implements Sport {
  readonly object = new THREE.Group();
  readonly colliders: Collider[] = [];
  readonly active = false;
  private lit: boolean[];
  private shine = [0, 0, 0];
  private pools: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];

  constructor(private ctx: Ctx, private deps: Deps, private steps: Step[]) {
    let last = 0;
    try {
      last = Number(localStorage.getItem(KEY)) || 0;
    } catch { /* Nothing kept: they can all be lit again. */ }
    this.lit = steps.map(() => last === thisYear());
    this.pools = steps.map((s) => pool(s, deps.world));
    this.object.add(...this.pools);
  }

  private at(position: THREE.Vector3): number {
    if (this.deps.state.lit < 5) return -1;
    return this.steps.findIndex((s, i) => {
      if (this.lit[i]) return false;
      const sin = Math.sin(s.yaw);
      const cos = Math.cos(s.yaw);
      const x = position.x - s.x + sin * DEPTH;
      const z = position.z - s.z + cos * DEPTH;
      const out = Math.abs(x * sin + z * cos);
      return out > NEAR[0] && out < NEAR[1] && Math.abs(x * cos - z * sin) < ALONG;
    });
  }
  prompt(position: THREE.Vector3): string | null {
    return this.at(position) < 0 ? null : 'Light the candle in the window';
  }
  use(): void {
    const { deps, ctx, lit } = this;
    const i = this.at(deps.state.player.position);
    if (i < 0) return;
    lit[i] = true;
    const { x, y, z } = this.steps[i];
    deps.stage.gesture('kindle', 0.9);
    ctx.events.emit('flame:lit', { position: new THREE.Vector3(x, y + 1.3, z) });
    const count = lit.filter(Boolean).length;
    deps.say([{ text: WORDS[count - 1], hold: 4 }]);
    if (count === lit.length) deps.stage.run(this.night());
  }
  /** Straight from the title: tonight, whatever was lit before. */
  begin(): void {
    this.lit.fill(false);
    this.shine.fill(0);
    snowIn(this.deps.world);
    this.deps.say([
      { text: 'Christmas Eve. Three dark windows.', hold: 3.4 },
      { text: 'You put a candle in every one, so nobody is left out in the dark.', hold: 4.4 },
    ]);
  }
  play(): void {}
  camera(): number {
    return 50;
  }
  stop(): void {}

  private *night() {
    const { ctx, deps, steps } = this;
    yield 4.4;
    yield* midnight({ ctx, ...deps, step: steps[0] });
    try {
      localStorage.setItem(KEY, String(thisYear()));
    } catch { /* She will be asked again. */ }
    if (see('eve')) deps.toast('New colours: the Christmas jumper');
  }

  update(dt: number, state: GameState): void {
    const night = Math.max(0, Math.min(1, state.dayTime < 0.5 ? (0.24 - state.dayTime) / 0.04 : (state.dayTime - 0.74) / 0.05));
    this.steps.forEach((s, i) => {
      // Before the last lamp nobody lives here, and there is nothing to light.
      this.shine[i] = damp(this.shine[i], this.lit[i] ? 1 : 0, 1.8, dt);
      sills.value[i].set(s.x - Math.sin(s.yaw) * DEPTH, s.z - Math.cos(s.yaw) * DEPTH, this.shine[i]);
      const { material } = this.pools[i];
      material.uniforms.uK.value = this.shine[i] * night;
      this.pools[i].visible = state.lit >= 5 && material.uniforms.uK.value > 0.01;
    });
  }
  dispose(): void {
    for (const p of this.pools) {
      p.geometry.dispose();
      p.material.dispose();
    }
  }
}

/** The light that falls out of the window on to the snow. */
function pool(s: Step, world: World): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const N = 14;
  const [w, d] = [6.4, 4.6];
  const g = new THREE.PlaneGeometry(1, 1, N, N);
  const p = g.attributes.position;
  const sin = Math.sin(s.yaw);
  const cos = Math.cos(s.yaw);
  for (let i = 0; i < p.count; i++) {
    const side = p.getX(i) * w;
    const along = (p.getY(i) + 0.5) * d - 1.1;
    const x = s.x + sin * along + cos * side;
    const z = s.z + cos * along - sin * side;
    p.setXYZ(i, x, world.heightAt(x, z) + 0.05, z);
  }
  g.computeBoundingSphere();
  const m = new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uK;
      void main() {
        float a = 0.0;
        for (int i = 0; i < 2; i++) { // one pane to either side of the door
          float x = (vUv.x - (i == 0 ? 0.2 : 0.8)) / (0.10 + 0.24 * vUv.y);
          a += exp(-x * x) * smoothstep(0.0, 0.12, vUv.y) * pow(max(1.0 - vUv.y, 0.0), 1.6);
        }
        a *= smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        gl_FragColor = vec4(vec3(1.0, 0.50, 0.17) * a * uK * 0.34, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 4;
  mesh.visible = false;
  return mesh;
}
