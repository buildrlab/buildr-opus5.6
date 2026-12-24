import type { AsideId, Ctx, GameState, Story, StoryLine, World } from '../core/types';
import type { Rng } from '../core/rng';

/** What she says, once, about things met on the way. Never while the story has something to say. */
export class Asides {
  private said = new Set<AsideId>();
  private quiet = 0;
  private still = 0;
  private wet = 0;
  private soaring = 0;
  private waiting: { id: AsideId; until: number } | null = null;
  private wreck: { x: number; z: number } | null = null;

  constructor(
    ctx: Ctx,
    private state: GameState,
    private world: World,
    private story: Story,
    private rng: Rng,
    /** True while nothing else is being said, shown or asked. */
    private free: () => boolean,
    private say: (lines: StoryLine[]) => void,
  ) {
    const crossing = world.sites.paths.find((p) => p.from === 'chimes' && p.to === 'tide')?.points;
    if (crossing) {
      const [a, b] = [crossing[0], crossing[crossing.length - 1]];
      this.wreck = { x: a.x + (b.x - a.x) * 0.7, z: a.z + (b.z - a.z) * 0.7 };
    }
    const met: Record<string, AsideId> = { sheep: 'sheep', seal: 'seal', hare: 'hare', puffin: 'puffin', dolphin: 'dolphin', whale: 'whale' };
    ctx.events.on('wildlife:call', ({ kind, position }) => {
      const id = met[kind];
      if (!id) return;
      const reach = kind === 'whale' || kind === 'dolphin' ? 220 : 45;
      if (position.distanceTo(state.player.position) < reach) this.want(id);
    });
    ctx.events.on('brazier:lit', ({ index }) => index > 0 && this.want('fire'));
  }

  /** Something longer was said; leave a pause after it. */
  hush(seconds = 14): void {
    this.quiet = Math.max(this.quiet, seconds);
    this.waiting = null;
  }

  update(dt: number): void {
    const { state } = this;
    const p = state.player;
    this.quiet -= dt;
    if (!this.free()) {
      this.quiet = Math.max(this.quiet, 4);
      this.still = this.soaring = 0;
      return;
    }
    const speed = Math.hypot(p.velocity.x, p.velocity.z);
    this.still = p.mode === 'walk' && speed < 0.3 ? this.still + dt : 0;
    this.soaring = p.mode === 'glide' ? this.soaring + dt : 0;
    this.wet = state.storm > 0.45 && p.mode === 'walk' ? this.wet + dt : 0;

    if (this.still > 25) this.want('idle');
    if (this.soaring > 10) this.want('high');
    if (this.wet > 50) this.want('rain');
    if (p.mode === 'swim') this.want('swim');
    if (p.mode === 'walk' && p.grounded) {
      const { x, y, z } = p.position;
      if (this.wreck && state.tide < -2 && Math.hypot(x - this.wreck.x, z - this.wreck.z) < 6) this.want('wreck');
      const thorn = this.world.object?.userData.thorn?.position as { x: number; z: number } | undefined;
      if (thorn && Math.hypot(x - thorn.x, z - thorn.z) < 13) this.want('thorn');
      if (y > this.world.heightAt(x, z) + 0.6) this.want('wall');
      const biome = this.world.biomeAt(x, z);
      if (state.lit >= 1 && state.storm < 0.3 && biome === 'moor') this.want('heather');
      if (state.lit === 4 && y > 70) this.want('dusk');
    }

    if (this.waiting && this.quiet <= 0) {
      const { id, until } = this.waiting;
      this.waiting = null;
      if (state.time > until) return;
      const variants = this.story.asides?.[id];
      if (!variants?.length) return;
      this.said.add(id);
      this.quiet = 22;
      this.say(this.rng.pick(variants));
    }
  }

  private want(id: AsideId): void {
    if (this.said.has(id) || this.waiting) return;
    this.waiting = { id, until: this.state.time + 6 };
  }
}
