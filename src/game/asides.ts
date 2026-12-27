import * as THREE from 'three';
import type { AsideId, Ctx, GameState, Story, StoryLine, World } from '../core/types';
import type { Rng } from '../core/rng';

/** What she says, once, about things met on the way. Never while the story has something to say. */
const dire = (s: GameState) => !!s.week && s.storm > 0.6;

export class Asides {
  private said = new Set<AsideId>();
  private rowed = 0;
  private quiet = 0;
  private still = 0;
  private wet = 0;
  private soaring = 0;
  private galloping = 0;
  private waiting: { id: AsideId; until: number } | null = null;
  private wreck: { x: number; z: number } | null = null;

  /** The animal she is waiting to speak of, where it is now. */
  private beast: THREE.Vector3 | null = null;
  private eye: THREE.PerspectiveCamera;
  private kept: string;

  constructor(
    ctx: Ctx,
    private state: GameState,
    private world: World,
    private story: Story,
    private rng: Rng,
    /** True while nothing else is being said, shown or asked. */
    private free: () => boolean,
    private say: (lines: StoryLine[]) => void,
    /** Has every page of the album got its picture? */
    private full: () => boolean,
    /** How plainly a rainbow can be seen, 0..1. */
    private rainbow: () => number,
  ) {
    this.eye = ctx.camera;
    this.kept = `skerrylight:said:${ctx.seed}`;
    try {
      // Kept for as long as one week lasts; the next one starts afresh.
      const week = JSON.parse(localStorage.getItem(`skerrylight:week:${ctx.seed}`) ?? 'null');
      if (week && (week.day || week.step)) for (const id of JSON.parse(localStorage.getItem(this.kept) ?? '[]')) this.said.add(id);
    } catch { /* she may say it twice */ }
    // The wreck lies some seven tenths of the way over the part of the crossing that the sea covers.
    const walk = world.sites.paths.find((p) => p.to === 'tide')?.points.filter((p) => p.y < -1.1);
    if (walk?.length) {
      const span = Math.hypot(walk[walk.length - 1].x - walk[0].x, walk[walk.length - 1].z - walk[0].z);
      this.wreck = walk[Math.round((walk.length - 1) * Math.min(1, 0.63 + 11.75 / Math.max(30, span)))];
    }
    const met: Record<string, AsideId> = { sheep: 'sheep', seal: 'seal', hare: 'hare', puffin: 'puffin', dolphin: 'dolphin', whale: 'whale',
      pony: 'pony', stag: 'stag', deer: 'deer', goat: 'goat', fox: 'fox', eagle: 'eagle', owl: 'owl', otter: 'otter', swallow: 'swallow',
    };
    ctx.events.on('wildlife:call', ({ kind, position }) => {
      const id = met[kind];
      if (!id) return;
      const reach = kind === 'whale' || kind === 'dolphin' ? 220 : kind === 'eagle' || kind === 'stag' ? 110 : kind === 'sheep' || kind === 'deer' ? 60 : 45;
      if (kind === 'pony' && state.player.riding) return;
      // On the bare seabed the wreck comes first.
      if (state.tide < -2 && !this.said.has('wreck')) return;
      if (position.distanceTo(state.player.position) >= reach || this.waiting || this.said.has(id)) return;
      this.want(id, 14);
      // An owl or a stag may be heard first; what is said of any but the owl is about the look of it.
      if (this.waiting && kind !== 'owl') this.beast = position;
    });
    ctx.events.on('photo:taken', ({ first }) => first && this.want(this.full() ? 'albumFull' : 'album', 90));
    ctx.events.on('gaa:score', ({ kind, theirs }) => !theirs && this.want(kind));
    ctx.events.on('brazier:lit', ({ index }) => index > 0 && this.want('fire'));
  }

  private spoke = -99;
  /** Whether what is on the screen, if anything is, is one of these. */
  get lately(): boolean {
    return this.state.time - this.spoke < 5.5;
  }

  /** Something longer was said; leave a pause after it. */
  hush(seconds = 14): void {
    this.quiet = Math.max(this.quiet, seconds);
    this.waiting = this.beast = null;
  }

  update(dt: number): void {
    const { state } = this;
    const p = state.player;
    this.quiet -= dt;
    this.soaring = p.mode === 'glide' ? this.soaring + dt : 0;
    if (!this.free()) {
      this.quiet = Math.max(this.quiet, 4);
      this.still = 0;
      return;
    }
    const speed = Math.hypot(p.velocity.x, p.velocity.z);
    this.still = p.mode === 'walk' && speed < 0.3 ? this.still + dt : 0;
    this.wet = state.storm > 0.45 && p.mode === 'walk' ? this.wet + dt : 0;

    this.galloping = p.riding && speed > 9 ? this.galloping + dt : 0;

    if (this.galloping > 3) this.want('gallop');
    else if (p.riding && speed > 1.5) this.want('ride');
    if (this.still > 25) this.want('idle');
    if (this.soaring > 10) this.want('high');
    if (this.wet > 50) this.want('rain');
    if (this.rainbow() > 0.6) this.want('rainbow');
    if (p.mode === 'swim') this.want('swim');
    this.rowed = p.boat ? this.rowed + dt : 0;
    if (this.rowed > 55) this.want('afloat');
    if (this.rowed > 90 && Math.hypot(p.position.x, p.position.z) > 600) this.want('offshore');
    if (p.mode === 'walk' && p.grounded && !p.riding) {
      const { x, y, z } = p.position;
      if (this.wreck && state.tide < -2 && Math.hypot(x - this.wreck.x, z - this.wreck.z) < 9) this.want('wreck');
      const thorn = this.world.object?.userData.thorn?.position as { x: number; z: number } | undefined;
      if (thorn && Math.hypot(x - thorn.x, z - thorn.z) < 13) this.want('thorn');
      const lies = this.state.buried ? this.world.sites.farField?.grave?.position : null;
      if (lies && Math.hypot(x - lies.x, z - lies.z) < 7) this.want('grave');
      const pitch = this.world.sites.pitch;
      if (pitch && Math.hypot(x - pitch.position.x, z - pitch.position.z) < pitch.width * 0.6) this.want('pitch');
      const groves = this.world.object?.userData.groves as { x: number; z: number; r: number }[] | undefined;
      if (groves?.some((g) => Math.hypot(x - g.x, z - g.z) < g.r)) this.want('grove');
      const { week, spots } = (this.world.object?.userData ?? {}) as { week?: { object: { visible: boolean }; marks: { name: string; x: number; z: number }[] }; spots?: { tower?: { x: number; z: number } } };
      const mark = week?.object.visible && week.marks.find((m) => Math.hypot(x - m.x, z - m.z) < (m.name === 'tau' ? 6 : 10));
      if (mark) this.want(mark.name === 'tau' ? 'tau' : 'turf');
      if (spots?.tower && Math.hypot(x - spots.tower.x, z - spots.tower.z) < 7) this.want('tower');
      const { lough } = this.world.sites;
      if (lough && state.lit > 0 && Math.hypot(x - lough.centre.x, z - lough.centre.z) < lough.radius + 12) this.want('lough', 14);
      if (!state.player.boat && y > this.world.heightAt(x, z) + 0.6) this.want('wall');
      const biome = this.world.biomeAt(x, z);
      if (!state.week && state.lit >= 1 && state.storm < 0.3 && biome === 'moor') this.want('heather');
      if (state.lit === 4 && y > 70) this.want('dusk');
    }

    if (this.waiting && this.quiet <= 0) {
      const { id, until } = this.waiting;
      if (state.time <= until && this.beast && !this.seen(this.beast)) return;
      this.waiting = this.beast = null;
      if (state.time > until) return;
      const { lir } = this.story;
      const variants = id === 'lough' ? lir && [lir.found] : (state.week && this.story.weekly?.[id]) || this.story.asides?.[id];
      if (!variants?.length) return;
      this.said.add(id);
      try {
        localStorage.setItem(this.kept, JSON.stringify([...this.said]));
      } catch { /* only for this visit, then */ }
      this.quiet = 22;
      this.spoke = state.time;
      this.say(this.rng.pick(variants));
    }
  }

  /** Whether whoever is playing can see it: on the screen, near enough, and no hill in the way. */
  private seen(at: THREE.Vector3): boolean {
    const { eye, spot } = this;
    if (at.distanceTo(eye.position) > 130) return false;
    spot.copy(at).project(eye);
    if (spot.z > 1 || Math.abs(spot.x) > 0.85 || Math.abs(spot.y) > 0.85) return false;
    for (let i = 1; i < 10; i++) {
      spot.lerpVectors(eye.position, at, i / 10);
      if (this.world.heightAt(spot.x, spot.z) > spot.y + 0.3) return false;
    }
    return true;
  }
  private spot = new THREE.Vector3();

  want(id: AsideId, patience = id === 'wreck' ? 14 : 6): void {
    // Nobody makes jokes with the boats out in that.
    if (dire(this.state) && id !== 'rain') return;
    if (this.said.has(id) || (this.waiting && id !== 'wreck')) return;
    if (this.waiting?.id === id) return;
    this.beast = null;
    this.waiting = { id, until: this.state.time + patience };
  }
}
