/** What a scene can wait for: a number of seconds, or a condition. */
export type Wait = number | (() => boolean);
export type Scene = Generator<Wait, void, void>;

interface Running {
  scene: Scene;
  wait: Wait;
  waited: number;
  done: boolean;
}

/** Runs scenes written as generators on game time, so pausing and testing need no special care. */
export class Director {
  private running: Running[] = [];

  run(scene: Scene): () => boolean {
    const r: Running = { scene, wait: 0, waited: 0, done: false };
    this.running.push(r);
    return () => r.done;
  }

  update(dt: number): void {
    for (const r of this.running.slice()) {
      r.waited += dt;
      const ready = typeof r.wait === 'number' ? r.waited >= r.wait : r.wait();
      if (!ready) continue;
      const next = r.scene.next();
      r.waited = 0;
      if (next.done) {
        r.done = true;
        this.running.splice(this.running.indexOf(r), 1);
      } else {
        r.wait = next.value;
      }
    }
  }

  stopAll(): void {
    this.running.length = 0;
  }
}

/** Calls `step` with eased progress 0..1 over `seconds`. Needs the frame's dt, read from `clock`. */
export function* tween(seconds: number, clock: { dt: number }, step: (k: number) => void): Scene {
  let t = 0;
  while (t < seconds) {
    t += clock.dt;
    const k = Math.min(1, t / seconds);
    step(k * k * (3 - 2 * k));
    yield 0;
  }
}
