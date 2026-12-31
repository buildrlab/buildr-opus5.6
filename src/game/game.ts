import { hull } from '../core/swell';
import { Still } from '../pastime/kind';
import { ASKS, shellsFor } from './shells';
import { SIGHTS, type Sight } from './sights';
import { Currach } from './currach';
import { Pots } from './pots';
import type { create as createLife } from '../life';
import * as THREE from 'three';
import { KINDS, type Album } from './album';
import { Asides } from './asides';
import { Chart, type ChartNotes } from './chart';
import { saveChart } from './postcard';
import { shareLink } from './seed';
import type { CameraRig, Shot } from '../core/camera';
import { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { angleTo, clamp, damp, dampAngle, lerp, smooth, smoothstep } from '../core/math';
import { Player } from '../core/player';
import type { Post } from '../core/post';
import { Director, tween, type Scene } from '../core/script';
import {
  LIGHT_IDS, type Audio, type BeatId, type Card, type Ctx, type GameState, type Life, type LighthouseSite, type LightId,
  type Pastime, type SightKind, type Sport, type Spot, type Story, type VisitId, type World,
} from '../core/types';
import type { Hint, Ui } from '../ui/ui';
import { Glints, type Glint } from './glints';
import { Kick } from './kick';
import { ledger, see, seen, type Line } from './ledger';
import { CAVE_WORDS, carvingShot, windFrom } from './cave';
import { childrenOfLir } from './lir';
import { Offing } from './offing';
import { Places } from './places';
import { RISE, Risers } from './risers';
import { storeSave, type SaveData } from './save';
import { Rainbow } from './rainbow';
import { AutoWalk } from './autowalk';
import { DAY, Weather } from './weather';
import { MAG, magBed } from '../world/mainland/hollows';
import type { Stage } from '../nollaig/midnight';

/** A pastime's id, or one of the two that are part of the game itself. */
type Door = string;

type MainPlace = keyof NonNullable<World['mainland']>['sites'];
interface Stroll {
  from: MainPlace;
  hour: number;
  stops: { to: MainPlace; goal: string; words: string[] }[];
}
const TO_THE_CAVES: Stroll['stops'][number] = {
  to: 'caves', goal: 'Along the strand and into the cave',
  words: ['The Maghera caves. You can only see them when the tide is out.', 'They say a whole village hid in there once, and that one light gave them away.'],
};
/** The walks on the mainland that open from the title. */
const STROLLS: Readonly<Record<string, Stroll>> = {
  cliffs: {
    from: 'bunglass', hour: 0.45,
    stops: [
      { to: 'summit', goal: 'Up the path to the top of Slieve League', words: ['Six hundred metres, straight down to the sea.', 'That is Inishfan out there. The small one with the smoke.'] },
      { to: 'glenTop', goal: 'On to the top of Glengesh Pass', words: ['Glengesh. The road goes down in bends, because nothing else would hold on.'] },
      { to: 'strand', goal: 'Down the glen to Maghera strand', words: ['Maghera. The biggest strand I ever had to myself.'] },
      TO_THE_CAVES,
    ],
  },
  maghera: { from: 'strand', hour: 0.6, stops: [TO_THE_CAVES] },
};

/** When the session plays, and the hour the ending leaves the island at. */
const EVENING = 0.785;
/** The title's fine evening, and how long each of its views lasts. */
const TITLE_HOUR = 0.7;
const TITLE_SHOT = 13;
/** What the seven days leave behind them. */
const WEEK_LEAVES = ['smoke', 'flock', 'boats', 'colours', 'fire', 'light', 'music'] as const;
const MORNING = 0.275;

interface Usable {
  position: THREE.Vector3;
  radius: number;
  label: () => string | null;
  act: () => void;
  /** Lower goes first when two are in reach. */
  rank: number;
  /** Can be done from a pony's back. */
  mounted?: boolean;
  /** Moves the spot to where it is now, for things that are not fixed. */
  near?: () => void;
  /** Also there on the mainland. */
  abroad?: boolean;
  /** Somebody she does it with, who belongs in the picture more than the thing does. */
  beside?: () => THREE.Vector3 | undefined;
  /** One of the games. */
  pastime?: boolean;
}

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();

/** The story of one play-through, from the storm to the last line in the watch book. */
/** How far round the gallery from the way they face the two stand at the end, in radians. */
const LOOKOUT_SIDE = 1.35;

export class Game {
  readonly player: Player;
  readonly weather: Weather;
  readonly director = new Director();
  readonly clock = { dt: 0 };
  /** Where Bosun should lead when whistled for. */
  goal: THREE.Vector3 | null = null;
  finished = false;
  /** True once the player is free to move. */
  started = false;
  onFinished: () => void = () => {};
  /** Come for the pitch, not the story: nothing is saved over. */
  private visiting = false;

  private usables: Usable[] = [];
  private glints: Glints;
  private pageGlints: Glint[] = [];
  private risers: Risers;
  private kick: Kick;
  private places: Places;
  readonly rainbow: Rainbow;
  private pagesFound = new Set<string>();
  private litBraziers = new Set<number>();
  private seconds = 0;
  private respawn: THREE.Vector3 | null = null;
  private busy = false;
  private flameWasOut = false;
  private saidFlameLost = false;
  private leading = false;
  private whistleRest = 0;
  private tune: number[];
  private chimeGlow = [0, 0, 0, 0];
  private chimeSong = false;
  private shard: THREE.Mesh;
  private papers: THREE.InstancedMesh;
  private locked = new Set<LightId>();
  private aim: { site: LighthouseSite; yaw: number; pitch: number; wantYaw: number; wantPitch: number } | null = null;
  private heardGap = false;
  private heardHome = false;
  private heardAnswer = false;
  private whistled = false;
  private lastUse: Usable | null = null;

  constructor(
    private ctx: Ctx,
    private state: GameState,
    private world: World,
    private life: Life,
    private audio: Audio,
    private story: Story,
    private ui: Ui,
    private camera: CameraRig,
    private input: Input,
    private post: Post,
    private colliders: ColliderIndex,
    private album: Album,
  ) {
    this.player = new Player(world, colliders, state, ctx.events);
    const none: readonly { x: number; z: number; r: number }[] = [];
    this.player.also = () => this.life.people?.solid ?? none;
    this.player.pier = () => this.pierhead;
    this.autoWalk = new AutoWalk(input, camera, state.player);
    this.autoWalk.lost = () => ui.toast('There is something in her way. Walk her round it, and ask again', 5);
    this.weather = new Weather(state, world, colliders, ctx.rng('weather'));
    this.tune = story.tune(ctx.rng('tune'));
    this.glints = new Glints(ctx.uniforms);
    ctx.scene.add(this.glints.object);
    this.risers = new Risers(this.riserSpots(), ctx.uniforms, ctx.rng('risers'));
    ctx.scene.add(this.risers.object);
    this.kick = new Kick(ctx.uniforms, state, world, ctx.rng('kick'));
    ctx.scene.add(this.kick.object);

    this.shard = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0).scale(0.6, 1.3, 0.6),
      new THREE.MeshStandardMaterial({
        color: 0xbfe9f2, emissive: 0x7fd8ee, emissiveIntensity: 1.6, roughness: 0.08, metalness: 0.1, flatShading: true,
      }),
    );
    this.shard.visible = false;
    ctx.scene.add(this.shard);

    const sheet = new THREE.PlaneGeometry(0.34, 0.46, 3, 4).rotateX(-Math.PI / 2);
    const pos = sheet.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, Math.abs(pos.getX(i)) * 0.16 + Math.abs(pos.getZ(i)) * 0.1);
    sheet.computeVertexNormals();
    this.papers = new THREE.InstancedMesh(
      sheet,
      new THREE.MeshStandardMaterial({
        color: 0xf2e5c4, emissive: 0xffcf8a, emissiveIntensity: 0.22, roughness: 0.9, side: THREE.DoubleSide,
      }),
      world.sites.pages.length,
    );
    ctx.scene.add(this.papers);

    ctx.events.on('world:travel', ({ to }) => this.cross(to));
    this.places = new Places(world, story.lightNames, (irish, english) => {
      ui.place(irish, english);
      this.save();
      ctx.events.emit('place:named', { position: state.player.position });
    });
    this.placePages();
    this.placeBraziers();
    this.placeRisers();
    this.addPetting();
    this.addTomb();
    this.addLough();
    this.addCave();
    this.addPonies();
    this.addVisits();
    this.listen();
    this.chart = new Chart(world, ctx.rng('chart'));
    this.asides = new Asides(
      ctx, state, world, story, ctx.rng('asides'),
      () => this.started && !this.busy && !ui.reading && !ui.hintNow && !ui.promptNow && !ui.speaking && !state.grave && !state.hiding,
      (lines) => ui.say(lines),
      () => album.count === KINDS.length,
      () => this.rainbow.strength,
    );
    this.rainbow = new Rainbow(world.sky.sunDirection);
    ctx.scene.add(this.rainbow.object);
  }

  /* ---------------------------------------------------------------- set-up */

  /** Where each of them really lies, on the ground. */
  private pagesAt: THREE.Vector3[] = [];
  /** Nobody is left standing on one. */
  private clearPage(i: number): void {
    const at = this.pagesAt[i];
    const on = at && this.life.people?.list.find((p) => Math.abs(p.position.y - at.y) < 1 && Math.hypot(p.position.x - at.x, p.position.z - at.z) < 0.6);
    if (!on) return;
    const { x, z } = on.position;
    const away = Math.atan2(at.x - x, at.z - z);
    for (const turn of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
      const [nx, nz] = [x + Math.sin(away + turn) * 1.2, z + Math.cos(away + turn) * 1.2];
      const y = this.player.groundAt(nx, nz, at.y + 1) + 0.06;
      if (Math.abs(y - at.y) > 0.4 || this.colliders.blocks(nx, y + 0.4, nz, 0.3)) continue;
      at.set(nx, y, nz);
      this.papers.setMatrixAt(i, new THREE.Matrix4().makeRotationY(this.world.sites.pages[i].yaw + 0.3).setPosition(at));
      this.papers.instanceMatrix.needsUpdate = true;
      this.pageGlints[i].position.copy(at).y += 0.45;
      return;
    }
  }

  private placePages(): void {
    const m = new THREE.Matrix4();
    this.world.sites.pages.forEach((spot, i) => {
      const page = this.story.pages[i];
      if (!page) return;
      const at = spot.position.clone();
      at.y = this.player.groundAt(at.x, at.z, at.y + 1) + 0.06;
      m.makeRotationY(spot.yaw + 0.3).setPosition(at);
      this.papers.setMatrixAt(i, m);
      this.pagesAt[i] = at;
      this.pageGlints.push(this.glints.add(v1.copy(at).setY(at.y + 0.45)));
      this.usables.push({
        position: at, radius: 2.3, rank: 2,
        label: () => (this.pagesFound.has(page.id) ? null : 'Read'),
        act: () => this.director.run(this.readPage(i)),
      });
    });
    this.papers.instanceMatrix.needsUpdate = true;
    this.papers.computeBoundingSphere();
  }

  private placeBraziers(): void {
    this.world.sites.braziers.forEach((spot, i) => {
      this.usables.push({
        position: spot.position, radius: 2.8, rank: 1,
        label: () => {
          const flame = this.state.player.flame > 0;
          if (this.litBraziers.has(i)) return this.state.player.flame < 0.9 ? 'Light the lantern' : null;
          return flame ? 'Light the fire' : null;
        },
        act: () => {
          if (this.litBraziers.has(i)) this.kindle(spot.bowl);
          else this.lightBrazier(i);
        },
      });
    });
  }

  /** The lit fire she is nearest, if she is close enough to feel it. */
  hearth(reach: number): THREE.Vector3 | null {
    let near: THREE.Vector3 | null = null;
    for (const i of this.litBraziers) {
      const { bowl } = this.world.sites.braziers[i];
      const d = bowl.distanceTo(this.state.player.position);
      if (d < reach) [near, reach] = [bowl, d];
    }
    return near;
  }

  /** Three along the long way round from the cliff to the singing stones. */
  private riserSpots(): THREE.Vector3[] {
    const along = (from: string, to: string, k: number) => {
      const { points } = this.world.sites.paths.find((p) => p.from === from && p.to === to)!;
      const at = points[Math.round((points.length - 1) * k)].clone();
      at.y = this.world.heightAt(at.x, at.z);
      return at;
    };
    return [along('moor', 'launch', 0.42), along('moor', 'chimes', 0.2), along('moor', 'chimes', 0.62)];
  }

  private placeRisers(): void {
    this.risers.items.forEach(({ base }, i) => {
      this.usables.push({
        position: base, radius: 5, rank: 0,
        label: () => (this.risers.awake && this.player.hasWing && this.state.player.grounded ? 'Ride the wind' : null),
        act: () => {
          // Each looks to the next, round the foot of the mountain.
          const goal = this.state.lit === 3 ? this.risers.items[i + 1]?.base ?? this.goal : null;
          const p = this.state.player;
          const yaw = goal ? Math.atan2(goal.x - p.position.x, goal.z - p.position.z) : this.camera.yaw;
          this.camera.yaw = yaw;
          this.player.loft(base.y + RISE, yaw);
        },
      });
    });
  }

  /** Jumping in a rising wind, or flying through one, is enough to be carried up. */
  private updateRisers(dt: number): void {
    // In the week nobody sees the wind: it is there for her when she is up in it.
    this.risers.awake = this.state.lit >= 3 && (this.state.weekDay === undefined || this.state.player.mode === 'glide');
    this.risers.hidden = this.state.grave || !!this.ordeal?.active || (this.state.lit >= 4 && this.state.cinematic);
    this.risers.flying = this.state.player.mode === 'glide' || !!this.player.lofting;
    this.risers.update(dt);
    const p = this.state.player;
    if (this.busy || !this.player.hasWing || p.grounded || p.mode === 'swim' || this.player.lofting) return;
    const top = this.risers.topAt(p.position);
    if (top !== null && (p.mode === 'glide' || p.velocity.y > 1)) this.player.loft(top, this.camera.yaw);
  }

  /** She is on the mainland, and everything that belongs to the island is put away. */
  abroad = false;
  private stowed: THREE.Object3D[] = [];
  /** The island as it is seen from the mainland, once she has been there. */
  offing: Offing | null = null;

  /** Over to the mainland, or back to the island. To be run in the dark. */
  /** `meanwhile` plays while the other ground is being made. */
  *travel(to: 'island' | 'mainland', meanwhile?: Scene): Scene {
    const { world } = this;
    if (!world.travel || (world.where ?? 'island') === to) {
      if (meanwhile) yield* meanwhile;
      return;
    }
    if (to === 'mainland') {
      this.offing ??= new Offing(world);
      this.ctx.scene.add(this.offing.object);
    } else if (this.offing) this.ctx.scene.remove(this.offing.object);
    let there = false;
    void world.travel(to).then(() => (there = true));
    if (meanwhile) yield* meanwhile;
    yield () => there;
    this.ctx.events.emit('world:travel', { to });
  }

  private yule: { christmas?: boolean; wrenDay?: boolean } | null = null;

  private cross(to: 'island' | 'mainland'): void {
    const { scene } = this.ctx;
    const { world, colliders } = this;
    const { state } = this;
    this.abroad = to === 'mainland';
    this.walk.flow = null;
    // Christmas is the island's. Under snow, Slieve League has no colour in it.
    if (this.abroad) {
      this.yule = { christmas: state.christmas, wrenDay: state.wrenDay };
      state.christmas = state.wrenDay = false;
    } else if (this.yule) {
      Object.assign(state, this.yule);
      this.yule = null;
    }
    if (this.abroad) {
      const { glints, risers, kick, shard, papers, currach, pots } = this;
      const theirs = this.pastimes.filter((p) => !p.abroad).map((p) => p.sport.object);
      this.stowed = [glints.object, risers.object, kick.object, shard, papers, currach?.object, pots?.object, ...theirs].filter((o): o is THREE.Object3D => !!o && o.parent === scene);
      this.stowed.forEach((o) => scene.remove(o));
    } else if (this.stowed.length) {
      scene.add(...this.stowed);
      this.stowed = [];
    }
    colliders.clear();
    colliders.add(world.colliders);
    for (const p of this.pastimes) {
      if (this.abroad === !!p.abroad) colliders.add(p.sport.colliders);
      if (p.abroad && p.sport.object) p.sport.object.visible = this.abroad;
    }
    this.places.cross(this.abroad ? world.mainland! : null);
    this.goal = null;
  }
  /** The nearest place to stand on the mainland that is on the way to somewhere. */
  private nearestRoad(from: THREE.Vector3): THREE.Vector3 {
    const { sites, road } = this.world.mainland!;
    let best = sites.bunglass.position;
    for (const p of [...Object.values(sites).map((s) => s.position), ...(road ?? [])]) if (p.distanceToSquared(from) < best.distanceToSquared(from)) best = p;
    return best.clone();
  }

  private rode = false;
  private addPonies(): void {
    const at = new THREE.Vector3();
    this.usables.push({
      position: at, radius: 3.4, rank: 6,
      label: () => {
        const { grounded, position } = this.state.player;
        // Nobody gets up on a pony to cross a yard to somebody.
        const goal = this.task?.at();
        if (goal && Math.hypot(goal.x - position.x, goal.z - position.z) < 22) return null;
        return grounded && this.life.ponies.near(position) ? 'Ride the pony' : null;
      },
      act: () => {
        const pony = this.life.ponies.near(this.state.player.position);
        if (!pony) return;
        this.player.mount(this.life.ponies.mount(pony));
        this.ui.hint(null);
        this.director.run(this.ridingLesson());
      },
      near: () => at.copy(this.state.player.position),
    });
  }

  private *ridingLesson(): Scene {
    yield 1.1;
    if (!this.state.player.riding) return;
    this.ui.hint('ride');
    yield* this.dropHint(() => !this.state.player.riding, this.rode ? 4 : 11, 'ride');
    this.rode = true;
  }

  /** Things to do at the well, the ring fort and the pub. */
  private addVisits(): void {
    const { ruins } = this;
    const add = (kind: VisitId, position: THREE.Vector3, radius: number, label: string, scene: () => Scene) => this.usables.push({
      position, radius, rank: 4,
      label: () => (this.state.player.riding || this.ui.speaking || !this.story.visits?.[kind] ? null : label),
      act: () => this.director.run(this.visitPlace(kind, position, scene)),
    });
    /** A point of a building, from its middle: `x` along the front, `z` out of the door. */
    const at = (kind: string, x = 0, z = 0) => {
      const ruin = ruins?.find((r) => r.kind === kind);
      if (!ruin) return null;
      const c = Math.cos(ruin.yaw);
      const s = Math.sin(ruin.yaw);
      const point = new THREE.Vector3(ruin.position.x + x * c + z * s, 0, ruin.position.z - x * s + z * c);
      point.y = this.world.heightAt(point.x, point.z);
      return point;
    };
    const well = at('well');
    if (well) add('well', well, 3.6, 'Tie a rag and wish', () => this.pause(2.2));
    const stone = at('ringfort');
    if (stone) add('ogham', stone, 3, 'Read the stone', () => this.pause(2.4));
    const castle = at('towerhouse');
    if (castle) add('castle', castle, 3.4, 'Shout hello', () => this.pause(1.6));
    const pier = ruins?.find((r) => r.kind === 'pier');
    if (pier) this.addCurrach(pier);
    const bench = at('pub', 2.7, 3.3);
    const yaw = ruins?.find((r) => r.kind === 'pub')?.yaw ?? 0;
    if (bench) {
      this.bench = { position: bench, yaw };
      add('sit', bench, 1.9, 'Sit a while', () => this.sitAWhile(this.bench!));
    }
  }

  /* ---------------------------------------------------------------- the currach */

  private currach: Currach | null = null;
  /** For the race: her boat, and the pier it is tied to. */
  berth: { boat: Currach; pier: { position: THREE.Vector3; yaw: number } } | null = null;
  private pots: Pots | null = null;
  private sea = { out: 0, look: 0, told: false, far: false, barred: false };

  private addCurrach(pier: { position: THREE.Vector3; yaw: number }): void {
    const boat = (this.currach = new Currach(this.ctx, this.world, this.colliders, this.state, pier));
    this.life.sea?.clearOf(boat.afloat.position);
    this.berth = { boat, pier };
    this.pots = new Pots(this.ctx, this.world, this.colliders, pier.position, this.ctx.rng('pots'));
    this.ctx.scene.add(boat.object, this.pots.object);
    const from = boat.step.position.clone();
    this.usables.push({
      position: from, radius: 4.2, rank: 4,
      // Tied up, or pulled in wherever she last left it.
      near: () => from.copy(boat.afloat.position.distanceTo(boat.mooring.position) < 1 ? boat.step.position : boat.afloat.position),
      label: () => (boat.manned || this.state.player.riding || Math.abs(this.state.tide) > 0.5 || this.wantedHere(from) || this.between ? null : 'Take the currach out'),
      act: () => this.director.run(this.launch()),
    });
    this.ctx.events.on('boat:stroke', ({ effort }) => {
      for (const side of [1, -1] as const) this.kick.step(boat.tip(side, v1), 'water', 4 + effort * 5, 0.7);
    });
  }

  /** The week is on its way from one thing to the next. A press meant for the last line of a scene would otherwise put her out to sea. */
  private get between(): boolean {
    return !!this.state.week && this.state.weekDay !== 8 && !this.task;
  }

  /** The next thing to do is just here, and nothing else should be offered in its place. */
  private wantedHere(at: THREE.Vector3): boolean {
    const next = this.task?.at();
    return !!next && next.distanceTo(at) < 15;
  }

  private *launch(): Scene {
    const boat = this.currach!;
    const p = this.state.player;
    this.busy = true;
    this.player.enabled = false;
    p.velocity.set(0, 0, 0);
    yield* this.fade(1, 0.35);
    this.board();
    yield* this.fade(0, 0.5);
    this.firstRow();
    this.busy = false;
    this.player.enabled = true;
  }

  private firstRow(): void {
    if (this.sea.told) return;
    this.sea.told = true;
    if (this.story.boat) this.ui.say(this.story.boat.launch);
    this.ui.hint('row');
    this.director.run(this.dropHint(() => this.sea.out > 9 || !this.currach!.manned, 16, 'row'));
  }

  private board(): void {
    const boat = this.currach!;
    boat.manned = true;
    this.sea.out = 0;
    this.player.boat = boat;
    const p = this.state.player;
    p.boat = boat.afloat;
    p.position.copy(boat.afloat.position);
    p.yaw = boat.afloat.yaw;
    this.camera.behindPlayer();
    this.asides.hush();
    this.ctx.events.emit('boat:launch', { position: boat.afloat.position });
  }

  private *land(at: THREE.Vector3): Scene {
    const boat = this.currach!;
    const { afloat } = boat;
    this.busy = true;
    this.player.enabled = false;
    yield* this.fade(1, 0.35);
    const pier = at.distanceTo(boat.step.position) < 0.5;
    if (pier) boat.moor();
    boat.manned = false;
    afloat.speed = 0;
    const inland = pier ? boat.step.yaw + Math.PI : Math.atan2(at.x - afloat.position.x, at.z - afloat.position.z);
    this.player.place(at, inland);
    this.life.command({ do: 'follow' });
    this.camera.behindPlayer();
    this.ctx.events.emit('boat:land', { position: afloat.position });
    yield* this.fade(0, 0.5);
    this.busy = false;
    this.player.enabled = true;
  }

  /** Two towers are only to be reached the way the story goes, until they are lit. */
  private mayLand(at: THREE.Vector3): boolean {
    if ((this.world.inCave?.(at.x, at.z) ?? 0) > 0) return true;
    return this.world.sites.lighthouses.every((l) =>
      (l.id !== 'tide' && l.id !== 'cliff') || this.state.lights[l.id].lit > 0.5 || Math.hypot(l.base.x - at.x, l.base.z - at.z) > 120);
  }

  private landing = new THREE.Vector3();
  private updateCurrach(dt: number): void {
    const { currach: boat, pots, state, ui } = this;
    if (!boat || !pots) return;
    if (boat.manned && !state.player.boat) boat.manned = false;
    const { afloat } = boat;
    hull.x = afloat.position.x;
    hull.z = afloat.position.z;
    // Left somewhere far behind, it finds its own way home.
    if (!boat.manned && afloat.position.distanceTo(state.player.position) > 160 && afloat.position.distanceTo(boat.mooring.position) > 1) boat.moor();
    boat.update(dt);
    pots.update(state);
    if (!boat.manned) return;
    if (this.ordeal?.active) return;
    if (afloat.speed > 1) this.sea.out += dt;
    this.updateCave();
    this.adrift(dt, afloat.speed);
    if ((this.sea.look -= dt) < 0) {
      this.sea.look = 1;
      this.life.sights?.(this.alongside);
    }
    if (this.story.boat && !this.sea.far && !ui.speaking && Math.hypot(afloat.position.x, afloat.position.z) > 680) {
      this.sea.far = true;
      ui.say(this.story.boat.far);
    }
  }

  private oars = new Still();
  private nudged: 'row' | 'home' | 'cave' | null = null;
  /** How to row, again, for somebody who has sat a while without doing it. */
  private adrift(dt: number, speed: number): void {
    const { ui, input } = this;
    if (this.nudged && (Math.abs(speed) > 1.5 || ui.hintNow !== this.nudged)) {
      if (ui.hintNow === this.nudged) ui.hint(null);
      this.nudged = null;
    }
    if (this.busy || ui.speaking || Math.abs(speed) > 0.8 || this.pastimes.some((p) => p.sport.active)) return this.oars.reset();
    this.oars.update(dt, input);
    if (!this.oars.wondering || ui.hintNow) return;
    const { cave } = this.world.sites;
    const { position } = this.state.player;
    const near = !!cave && this.caved.told && !seen('cave') && Math.hypot(cave.mouth.position.x - position.x, cave.mouth.position.z - position.z) < 140;
    ui.hint((this.nudged = near ? 'cave' : this.task ? 'home' : 'row'));
  }

  /** The next game she might go to, for a while after she leaves one, and how much longer it is shown. */
  private next: Pastime | null = null;
  private nextFor = 0;
  private lastGame: Pastime | null = null;
  /** One thing to do and the way to it, in the corner. */
  private showGoal(dt: number): void {
    this.marked = false;
    this.sayGoal(dt);
    this.showMark(dt);
  }

  private marked = false;
  private readonly markAt = new THREE.Vector3();
  private readonly markNow = new THREE.Vector3();
  private markSeen = 0;
  /** The same goal out in the world: a small light over whoever or whatever it is, or over the next bend on the way there. */
  private showMark(dt: number): void {
    const { state, ui } = this;
    const { player } = state;
    const far = this.markAt.distanceTo(player.position);
    const on = this.marked && !state.hiding && !state.lockup && (!ui.promptNow || far > 8) && far > 3.4;
    if (on && (this.markSeen <= 0 || this.markNow.distanceTo(this.markAt) > 60)) this.markNow.copy(this.markAt);
    this.markNow.lerp(this.markAt, 1 - Math.exp(-5 * dt));
    this.markSeen = on ? 1 : 0;
    if (!on) return ui.mark(null);
    const lens = this.camera.camera;
    const seen = v1.copy(this.markNow).project(lens);
    if (seen.z > 1 || Math.abs(seen.x) > 0.94 || Math.abs(seen.y) > 0.9) return ui.mark(null);
    ui.mark(seen.x, seen.y, clamp(1.25 - far / 160, 0.55, 1));
  }

  private faced: object | null = null;
  private facedFor = 0;
  /**
   * With somewhere new to go, the first push of the stick should be the right one. So the view comes round to face the way,
   * once, after a moment to take in where she is.
   */
  private faceWay({ next, left }: { next: THREE.Vector3; left: number }, dt: number): void {
    const { camera, input } = this;
    const { player } = this.state;
    if (this.faced !== this.task) {
      this.faced = this.task;
      this.facedFor = 2.6;
    }
    const yaw = Math.atan2(next.x - player.position.x, next.z - player.position.z);
    const still = Math.hypot(player.velocity.x, player.velocity.z) < 0.4;
    if (this.facedFor > 0) {
      const pushed = Math.hypot(input.move.x, input.move.y) > 0.3;
      if (input.look.x || input.look.y || player.boat || player.riding || player.mode !== 'walk') this.facedFor = 0;
      else if ((this.facedFor -= dt) <= 0 || pushed) {
        this.facedFor = 0;
        const off = Math.abs(Math.atan2(Math.sin(yaw - camera.yaw), Math.cos(yaw - camera.yaw)));
        // With a wall right behind her that way, the view would climb over it and look down at the ground: as near to it as there is room for.
        const side = Math.sin(camera.yaw - yaw) > 0 ? 1 : -1;
        const to = [0, 0.4, 0.8, 1.2, 1.6].map((a) => yaw + side * a).find((a) => camera.room(a) > 3);
        if (left > 14 && off > 0.6 && to !== undefined && Math.cos(to - camera.yaw) < 0.95) camera.turnTo(to);
      }
    } else if (camera.turning && still) player.yaw = dampAngle(player.yaw, yaw, 3, dt);
  }

  /** The nearest she has been to the goal in hand, how long ago that was, and how often she has been helped with it. */
  private readonly astray = { task: null as object | null, best: Infinity, since: 0, told: 0 };
  /** Three quarters of a minute without getting any nearer: the view comes round to the way, and she is told what to look for. */
  private helpAlong({ next, left }: { next: THREE.Vector3; left: number }, dt: number): void {
    const { astray, ui, camera, input } = this;
    const { player } = this.state;
    if (astray.task !== this.task || left < astray.best - 5) {
      if (astray.task !== this.task) astray.told = 0;
      astray.task = this.task;
      astray.best = left;
      astray.since = 0;
      return;
    }
    if (this.state.hunted || ui.speaking || ui.promptNow || player.boat || player.riding || (astray.since += dt) < 45 || astray.told > 1) return;
    astray.since = 0;
    astray.told += 1;
    if (Math.hypot(player.velocity.x, player.velocity.z) < 0.4) camera.turnTo(Math.atan2(next.x - player.position.x, next.z - player.position.z));
    const skip = input.device === 'touch' ? 'tap “Skip the walk”' : input.device === 'keyboard' ? 'press G to skip the walk' : 'skip the walk from the menu';
    ui.toast(this.canSkip ? `Go towards the small light, or ${skip}` : left > 12 ? 'Go towards the small light' : 'It is just there, under the small light', 6);
  }
  /** She goes there by herself, if she is asked to. */
  readonly autoWalk: AutoWalk;
  /** Whether a way past the walk is being offered. */
  canSkip = false;

  private sayGoal(dt: number): void {
    const { state, ui, sport } = this;
    const { player } = state;
    this.camera.guide = this.player.rail = null;
    this.input.arrowsLook = player.mode === 'walk' && !player.boat && !player.riding && !sport?.active;
    if (sport?.active) {
      this.lastGame = this.pastimes.find((p) => p.sport === sport) ?? null;
      this.next = null;
    } else if (this.lastGame && !this.busy && !state.cinematic) {
      if ((this.visiting || this.finished) && !this.patternDay) this.next = this.another(this.lastGame);
      this.nextFor = 60;
      this.lastGame = null;
    }
    if (this.ordeal?.active || sport?.active || state.inside || !this.task) this.autoWalk.stop();
    else if (this.busy || state.cinematic) this.autoWalk.pause();
    if (this.ordeal?.active) return ui.goal(this.ordeal.goal, this.ordeal.turn);
    if (sport?.active && sport.quest) return ui.goal(sport.quest.text, sport.quest.turn);
    if (sport?.active || player.play || this.busy || state.cinematic || state.inside) return ui.goal(null);
    const at = this.task?.at();
    if (this.task && at) {
      const way = this.along(at);
      this.faceWay(way, dt);
      this.helpAlong(way, dt);
      if (way.left > 6 && !state.lockup) this.camera.guide = Math.atan2(way.next.x - player.position.x, way.next.z - player.position.z);
      const climb = this.abroad ? this.world.mainland?.climb : undefined;
      if (climb && climb[climb.length - 1].distanceTo(at) < 25) this.player.rail = climb;
      // In the cell it is all a step or two away, and there is no road to it but straight across.
      const cell = !!state.lockup;
      if (cell) (way.next.copy(at), (way.left = Math.hypot(at.x - player.position.x, at.z - player.position.z)));
      // Somebody else to talk to along the way is no reason to stop, unless there is no getting past.
      const mine = !this.lastUse || Math.hypot(this.lastUse.position.x - at.x, this.lastUse.position.z - at.z) < 3 || this.autoWalk.tries > 2;
      this.autoWalk.update(this.task, way, dt, way.left < (cell ? 0.35 : 1.5) || !!ui.reading, !!ui.promptNow && (player.boat ? true : mine && way.left < 7), this.task.back?.());
      this.marked = true;
      // Close to it the light is over the thing itself, unless there is a corner to go round first.
      const last = way.left < 48 && !way.round;
      this.markAt.copy(last ? at : way.next);
      this.markAt.y = Math.max(this.markAt.y, this.world.heightAt(this.markAt.x, this.markAt.z)) + (last ? 2.15 : 1.5);
      return this.point(way.left > 12 ? `${this.task.text}, ${Math.round(way.left / 10) * 10}\u00a0m` : this.task.text, way.next);
    }
    if (this.currach && this.showCave()) return;
    if (this.currach?.manned) return this.showPots();
    if (state.week || !this.next || (this.nextFor -= dt) < 0) return ui.goal(null);
    const { label, position, radius } = this.next;
    const far = Math.hypot(position.x - player.position.x, position.z - player.position.z);
    if (far < radius * 0.7) {
      this.next = null;
      return ui.goal(null);
    }
    this.point(`${label[0].toUpperCase()}${label.slice(1)}, ${Math.max(10, Math.round(far / 10) * 10)}\u00a0m`, position);
  }
  /** The one she has done least at, and of those the nearest. */
  private another(last: Pastime): Pastime | null {
    const { position } = this.state.player;
    const away = (p: Pastime) => Math.hypot(p.position.x - position.x, p.position.z - position.z);
    return this.pastimes
      .filter((p) => p !== last && this.abroad === !!p.abroad && p.id in ASKS && p.id !== 'wren' && away(p) > p.radius)
      .sort((a, b) => shellsFor(a.id) - shellsFor(b.id) || away(a) - away(b))[0] ?? null;
  }

  /** Near the cave, until she has found what is in it: in, to the back, and up to the wall. True if it has something to say. */
  private showCave(): boolean {
    const { cave } = this.world.sites;
    const { position } = this.state.player;
    if (!cave || !this.caved.told || seen('cave')) return false;
    const inside = (this.world.inCave?.(position.x, position.z) ?? 0) > 0.5;
    if (!this.currach!.manned) {
      if (!inside) return false;
      const { carving } = this.world.object!.userData.cave as { carving: THREE.Vector3 };
      this.point('Something is cut into the wall', carving);
    } else if (inside) this.point('There is a beach at the very back', cave.beach.position);
    else {
      const far = Math.hypot(cave.mouth.position.x - position.x, cave.mouth.position.z - position.z);
      if (far > 140) return false;
      this.point(`Into the sea cave, ${Math.max(10, Math.round(far / 10) * 10)}\u00a0m`, cave.mouth.position);
    }
    return true;
  }
  private way = { next: new THREE.Vector3(), left: 0, round: false };
  /** The way over the island to where she is going, as the islanders would walk it: by the paths, and not through the sea or a house. */
  private walk = { to: new THREE.Vector3(Infinity), flow: null as ReturnType<NonNullable<Life['way']>> | null, age: 0, next: new THREE.Vector3(), left: 0, known: false };
  /** True when she can walk straight there: no deep water, and nothing like the side of the pier to climb. */
  private plain(x: number, z: number, to: { x: number; z: number }): boolean {
    const n = Math.ceil(Math.hypot(to.x - x, to.z - z) / 0.6);
    let was = this.world.heightAt(x, z);
    for (let i = 1; i < n; i++) {
      const h = this.world.heightAt(x + ((to.x - x) * i) / n, z + ((to.z - z) * i) / n);
      if (h < this.state.tide - 0.4 || h - was > 0.5) return false;
      was = h;
    }
    return true;
  }
  /** True when no wall or house stands in the way, with `room` to spare on either side of her. What is right beside either end doesn't count. */
  private open(x: number, z: number, to: { x: number; z: number }, room: number): boolean {
    const far = Math.hypot(to.x - x, to.z - z);
    const y = this.state.player.position.y;
    for (let d = 1.2; d < far - 2; d += 0.7) {
      const [a, b] = [x + ((to.x - x) * d) / far, z + ((to.z - z) * d) / far];
      if (this.colliders.blocks(a, Math.max(this.world.heightAt(a, b), y - 6) + 0.9, b, room)) return false;
    }
    return true;
  }
  private overLand(at: THREE.Vector3, straight: number): boolean {
    const { walk, state } = this;
    const p = state.player;
    if (straight < 4 || p.boat || !this.life.way) return false;
    // Near enough to see, with nothing between: straight there.
    if (straight < 25 && this.plain(p.position.x, p.position.z, at) && this.open(p.position.x, p.position.z, at, 0.4)) return false;
    walk.age += this.clock.dt;
    // Somebody who is walking about is not looked up again at every step they take.
    const moved = walk.to.distanceTo(at);
    if (!walk.flow || moved > 40 || (moved > 6 && walk.age > 4)) {
      walk.to.copy(at);
      walk.flow = this.life.way(walk.to);
      walk.known = false;
      walk.age = 1;
    }
    if (!walk.flow.finished) walk.flow.grow(walk.known ? 1200 : 6000);
    if (walk.age % 0.4 < this.clock.dt) {
      const { x, z } = p.position;
      const path = walk.flow.path(x, z);
      walk.known = path.length > 0;
      walk.left = 0;
      walk.next.copy(at);
      let [a, b] = [x, z];
      // The furthest of it that she can walk straight to, with room to spare past any house or wall, or if not then with a little, or if not then brushing by. With something in the way of all of it, only the nearest: the furthest could be behind the house she is up against.
      let kind = -1;
      path.forEach((q, i) => {
        const far = Math.hypot(q.x - x, q.z - z);
        walk.left += Math.hypot(q.x - a, q.z - b);
        [a, b] = [q.x, q.z];
        if (far < 1.5 || walk.left > 24) return;
        // The middle of the square she is in is only for when there is nothing better: it may be behind her.
        const is = i === 0 || !this.plain(x, z, q) ? 0 : this.open(x, z, q, 1.1) ? 4 : this.open(x, z, q, 0.4) ? 3 : this.open(x, z, q, 0.1) ? 2 : 1;
        if (is < kind || (is < 2 && is === kind)) return;
        kind = is;
        walk.next.set(a, 0, b);
      });
      if (walk.left < 24 && this.plain(x, z, at) && this.open(x, z, at, 0.4)) walk.next.copy(at);
      walk.left = Math.max(straight, walk.left + Math.hypot(at.x - a, at.z - b));
    }
    return walk.known;
  }
  /** Somebody else knows the way for now: over the island in the dark. */
  guide: (() => { next: THREE.Vector3; left: number } | null) | null = null;
  /** Which way to go for `at`, and how far. Along the cliffs that is by the path, since straight on is over the edge. */
  private get pierhead(): { position: THREE.Vector3; yaw: number } | undefined {
    return this.ruins?.find((r) => r.kind === 'pier');
  }
  private readonly gate = new THREE.Vector3();
  /**
   * Where to go first when the side of the pier is between (x, z) and a place, and how far it is from there.
   * Null when nothing is, and -1 when they are both on the paving, or as good as.
   * `u` is metres out along the pier, and `v` metres to the side of its middle.
   */
  private quay(p: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, out: THREE.Vector3): number | null {
    const pier = this.pierhead;
    if (!pier) return null;
    const { position: o, yaw } = pier;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const [pu, pv] = [(p.x - o.x) * s + (p.z - o.z) * c, (p.x - o.x) * c - (p.z - o.z) * s];
    const [tu, tv] = [(to.x - o.x) * s + (to.z - o.z) * c, (to.x - o.x) * c - (to.z - o.z) * s];
    const side = 3.7;
    const on = (u: number, v: number) => u > 0 && u < 32 && Math.abs(v) < side;
    // She may be under the edge of it, in the water.
    const up = on(pu, pv) && p.y > o.y - 0.6;
    const there = on(tu, tv);
    if (up && there) return -1;
    if (!there && !up) {
      // Neither is on it. Is it between them?
      if (Math.sign(pv) === Math.sign(tv) || Math.max(pu, tu) < 0) return null;
      const u = pu + ((tu - pu) * Math.abs(pv)) / (Math.abs(pv) + Math.abs(tv));
      if (u < 0 || u > 32) return null;
    }
    // On to it or off it at the end, and round the corner of it from beside.
    let [u, v] = [-2.5, 0];
    if (up ? pu < 0.5 : Math.abs(pv) < 2.6 && pu < 0.5 && pu > -8) return there ? -1 : null;
    if (!up && pu > -2 && Math.abs(pv) > 2.6) [u, v] = [-3.5, Math.sign(pv) * 5];
    out.set(o.x + s * u + c * v, 0, o.z + c * u - s * v);
    out.y = this.world.heightAt(out.x, out.z);
    return Math.hypot(tu - u, tv - v);
  }

  private along(at: THREE.Vector3): { next: THREE.Vector3; left: number; round?: boolean } {
    const told = this.guide?.();
    if (told) return told;
    const { way } = this;
    const { position: p } = this.state.player;
    way.next.copy(at);
    way.left = Math.hypot(at.x - p.x, at.z - p.z);
    way.round = false;
    if (!this.abroad && !this.state.player.boat) {
      // The pier is a wall down both sides, and is walked on to from the land.
      const gate = this.quay(p, at, way.next);
      if (gate === -1) return way;
      if (gate !== null) {
        const near = Math.hypot(way.next.x - p.x, way.next.z - p.z);
        way.left = near + gate;
        way.round = true;
        if (near < 25) return way;
        at = this.gate.copy(way.next);
        if (this.overLand(at, near)) {
          way.next.copy(this.walk.next);
          way.left = this.walk.left + gate;
        }
        return way;
      }
      if (this.overLand(at, way.left)) {
        way.next.copy(this.walk.next);
        way.left = this.walk.left;
        // Not over the pier on the way from one side of it to the other.
        const over = this.quay(p, way.next, this.gate);
        if (over !== null && over >= 0) {
          way.next.copy(this.gate);
          way.round = true;
        }
        return way;
      }
    }
    const climb = this.abroad ? this.world.mainland?.climb : undefined;
    if (!climb || way.left < 40 || climb[climb.length - 1].distanceTo(at) > 25) {
      // Round the edge of the bay, and not out through it. The caves are under ground that the way would go over the top of.
      if (this.abroad && !this.under(at) && !this.under(p) && this.overLand(at, way.left)) {
        way.next.copy(this.walk.next);
        way.left = this.walk.left;
      }
      return way;
    }
    let near = 0;
    let least = Infinity;
    climb.forEach((c, i) => {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < least) [least, near] = [d, i];
    });
    let left = least;
    let ahead = -1;
    for (let i = near; i < climb.length - 1; i++) {
      left += climb[i].distanceTo(climb[i + 1]);
      if (ahead < 0 && left > least + 26) ahead = i + 1;
    }
    way.next.copy(climb[ahead < 0 ? climb.length - 1 : ahead]);
    way.left = left;
    return way;
  }
  private under({ x, y, z }: { x: number; y: number; z: number }): boolean {
    return (this.world.inCave?.(x, z) ?? 0) > 0 || this.world.heightAt(x, z) > y + 4;
  }
  /** How far it is to `at`, by the path where there is one to keep to. */
  /** Which way to set off for it, by the road she would take. */
  wayTo(at: THREE.Vector3): number {
    const { next } = this.along(at);
    const { position } = this.state.player;
    return Math.atan2(next.x - position.x, next.z - position.z);
  }
  metresTo(at: THREE.Vector3): number {
    return this.along(at).left;
  }
  private point(text: string, { x, z }: { x: number; z: number }): void {
    const { position } = this.state.player;
    this.ui.goal(text, this.camera.yaw - Math.atan2(x - position.x, z - position.z));
  }

  /** How many pots are up, and the way to the next. */
  private showPots(): void {
    const { pots, ui, state } = this;
    if (!pots || !this.sea.told) return ui.goal(null);
    const { position } = state.player;
    const pot = pots.next(position);
    if (!pot) return ui.goal(null);
    const far = Math.hypot(pot.position.x - position.x, pot.position.z - position.z);
    // Told in tens, so that it is not for ever changing.
    this.marked = true;
    this.markAt.copy(pot.position).setY(pot.position.y + 1.6);
    this.point(`Lobster pots ${pots.lifted} of ${pots.items.length}. Next, ${far < 12 ? 'right here' : `${Math.round(far / 10) * 10}\u00a0m`}`, pot.position);
  }

  /** Remarks on whatever has come up beside the boat. */
  private readonly alongside = (kind: SightKind, middle: THREE.Vector3): void => {
    const far = middle.distanceTo(this.state.player.position);
    if (kind === 'shark' && far < 16) this.asides.want('shark');
    if (kind === 'seal' && far < 18) this.asides.want('seals');
  };

  /** What she can do from where the boat lies. */
  private useAfloat(): void {
    const { currach: boat, pots, input, ui } = this;
    if (!boat || !pots || this.busy) return;
    const { afloat } = boat;
    const i = pots.nearest(afloat.position);
    const pot = pots.items[i];
    const near = Math.hypot(pot.position.x - afloat.position.x, pot.position.z - afloat.position.z);
    if (near < 6.5 && !pot.lifted) {
      ui.prompt('Lift the pot');
      if (input.take('use')) this.director.run(this.liftPot(i));
      return;
    }
    const shore = this.sea.out > 3 && Math.abs(afloat.speed) < 4.5 ? boat.shore(this.landing) : null;
    const ashore = shore && this.mayLand(shore);
    ui.prompt(ashore ? 'Step ashore' : null);
    if (shore && !ashore && !this.sea.barred) ui.toast('No way up from here');
    this.sea.barred = !!shore && !ashore;
    if (input.take('use') && ashore) this.director.run(this.land(shore.clone()));
  }

  private *liftPot(i: number): Scene {
    const boat = this.currach!;
    const pots = this.pots!;
    const pot = pots.items[i];
    const { afloat } = boat;
    this.busy = true;
    this.player.enabled = false;
    this.ui.prompt(null);
    const words = this.story.boat;
    const found = words?.pots[pots.lifted];
    // Up over whichever side it is on, just clear of the oar.
    const fx = Math.sin(afloat.yaw);
    const fz = Math.cos(afloat.yaw);
    const side = Math.sign((pot.position.x - afloat.position.x) * fz - (pot.position.z - afloat.position.z) * fx) || 1;
    const at = new THREE.Vector3();
    const beside = () => at.set(afloat.position.x + fz * side * 1.05 - fx * 0.95, afloat.position.y, afloat.position.z - fx * side * 1.05 - fz * 0.95);
    pots.show(beside(), found?.id ?? 'crab', i);
    pots.raise(0);
    this.camera.play((t, position, target) => {
      beside();
      const a = afloat.yaw + Math.PI - side * (0.95 - t * 0.04);
      position.set(at.x + Math.sin(a) * 2.3, at.y + 1 - t * 0.02, at.z + Math.cos(a) * 2.3);
      target.set(at.x - fz * side * 0.35 + fx * 0.3, at.y + 0.52, at.z + fx * side * 0.35 + fz * 0.3);
      return 42;
    }, 1.1);
    yield 0.8;
    let up = 0;
    let wet = false;
    yield () => {
      up += this.clock.dt / 1.9;
      pots.raise(up);
      if (!wet && up > 0.42) {
        wet = true;
        this.ctx.events.emit('boat:pot', { position: pot.position, index: i, found: true });
        for (let k = 0; k < 3; k++) this.kick.step(at, 'water', 9, 1.1);
      }
      return up >= 1;
    };
    pot.lifted = true;
    this.ctx.events.emit('sport:done', { id: 'sea', score: (100 * pots.lifted) / pots.items.length });
    if (found) {
      this.ui.say(found.lines);
      this.ui.toast(`${found.name}. ${['One', 'Two', 'Three', 'Four', 'All'][pots.lifted - 1]} ${pots.lifted < 5 ? 'of five pots' : 'five pots'}`);
      yield Math.min(9, found.lines.reduce((n, l) => n + (l.hold ?? 3.2), 0));
    } else yield 2;
    this.save();
    this.camera.release(1.2);
    let down = 1;
    yield () => {
      down -= this.clock.dt / 1.1;
      pots.raise(down);
      return down <= 0;
    };
    pots.show(null);
    if (words && pots.lifted === pots.items.length) this.ui.say(words.all);
    this.busy = false;
    this.player.enabled = true;
  }

  private bench: Spot | null = null;
  private *pause(seconds: number): Scene {
    this.gesture('kindle', seconds);
    yield seconds;
  }

  private visited: Partial<Record<VisitId, number>> = {};
  private *visitPlace(kind: VisitId, position: THREE.Vector3, scene: () => Scene): Scene {
    this.busy = true;
    this.player.enabled = false;
    const p = this.state.player;
    p.velocity.set(0, 0, 0);
    if (kind !== 'sit') p.yaw = Math.atan2(position.x - p.position.x, position.z - p.position.z);
    this.ctx.events.emit('place:used', { kind, position });
    const lines = this.story.visits?.[kind];
    const turn = this.visited[kind] ?? 0;
    if (lines?.length) this.ui.say(lines[turn % lines.length]);
    this.visited[kind] = turn + 1;
    this.asides.hush();
    yield* scene();
    this.gesture('none', 0);
    this.busy = false;
    this.player.enabled = true;
  }

  private session = { on: false, heard: 0 };
  /** The band plays on in the yard, however far off she goes. */
  party = false;
  private rambled = false;
  /** While there is music, a light on the players' barrel. */
  get candle(): THREE.Vector3 | null {
    const { cottage } = this.world.sites;
    if (!this.session.on || !cottage || this.state.player.gesture !== 'sit') return null;
    return this.candleAt.copy(cottage.position).setY(cottage.position.y + 1.55);
  }
  private candleAt = new THREE.Vector3();
  /** After the ending there is music in the evenings outside the pub. Walk up, and evening comes. */
  private updateSession(dt: number): void {
    const { cottage } = this.world.sites;
    const s = this.session;
    // Somebody has the drum in her hands, or is up on the half-door. In the week that is before anything is finished, and there is no waiting for the evening.
    const asked = this.party || this.pastimes.some(({ id, sport }) => sport.active && (id === 'bodhran' || id === 'dance'));
    if (!cottage || !this.life.session || !(this.finished || asked || s.on) || !this.started) return;
    if (this.state.inside) {
      s.on = true;
      s.heard += dt;
      return;
    }
    const away = this.state.player.position.distanceTo(cottage.position);
    // In the week she comes home to that very yard, in the morning: the evening waits until she has been somewhere and come back.
    if (this.inWeek && away > 90) this.rambled = true;
    if (s.on ? away > 130 && !this.party : (asked || away < (this.inWeek ? (this.rambled ? 24 : 0) : 75)) && !this.state.cinematic) {
      s.on = !s.on;
      const players = this.life.session(cottage, s.on);
      if (s.on) this.ctx.events.emit('session:start', { position: cottage.position, players: players ?? undefined });
      else {
        this.rambled = false;
        this.ctx.events.emit('session:stop', {});
      }
    }
    if (s.on && away < 14) s.heard += dt;
    // The story keeps its own hours.
    // After the week the mornings are for going round the houses, and a day that was over in half a minute was no use for that.
    if (!this.finished || this.state.weekDay === 8) return;
    // The hour runs on to dusk as they start, and round to morning again afterwards.
    const day = this.weather.day % 1;
    if (s.on && Math.abs(day - EVENING) > 0.02) this.weather.day = day + dt * 0.045;
    else if (!s.on && s.heard > 0 && Math.abs(day - MORNING) > 0.02) this.weather.day = day + dt * 0.03;
  }

  /** Settled on the bench. Cleared from outside, it gets her up. */
  private sitting = false;

  private get ruins(): { kind: string; position: THREE.Vector3; yaw: number }[] | undefined {
    return this.world.object?.userData.ruins;
  }

  /** The pub's front step, facing the yard. */
  /** How much of the island is done. The album is kept elsewhere. */
  ledger(album: [number, number], favours: [number, number], dug: [number, number]): Line[] {
    const { places, pots } = this;
    return ledger({
      days: this.days, lit: this.state.lit, pages: this.pagesFound.size, fires: [this.litBraziers.size, this.world.sites.braziers.length],
      places: [places.named.length, places.total], pots: [pots?.items.filter((p) => p.lifted).length ?? 0, pots?.items.length ?? 0], album, favours, dug,
      games: this.pastimes.map((p) => p.id).filter((id) => id in ASKS && id !== 'wren').concat(this.pots ? ['sea'] : []),
    });
  }

  private tombSeen = 0;
  /** In the middle of the passage tomb she can wait for the sun, which finds its way in once a day. */
  private addTomb(): void {
    const { tomb } = this.world.sites;
    if (!tomb) return;
    this.usables.push({
      position: tomb.chamber, radius: 2.6, rank: 2,
      label: () => (this.state.player.grounded && (this.finished || (this.state.lit > 0 && this.state.lit < 5)) ? 'Wait for the sunrise' : null),
      act: () => this.director.run(this.midwinter()),
    });
  }

  /** On the flat stone by the lough she can wait for the evening, and for who comes with it. */
  private addLough(): void {
    const { state, world, life } = this;
    const seat = (world.object?.userData.lough as { seat?: { x: number; y: number; z: number } } | undefined)?.seat;
    if (!world.sites.lough || !seat || !life.swans) return;
    this.usables.push({
      position: new THREE.Vector3(seat.x, seat.y, seat.z), radius: 3, rank: 2,
      label: () => (state.player.grounded && (this.finished || (state.lit > 0 && state.lit < 5)) ? 'Wait for the evening' : null),
      act: () => this.director.run(this.evening()),
    });
  }

  /** At the back of the sea cave, on the shingle. */
  private addCave(): void {
    const { cave } = this.world.sites;
    if (!cave) return;
    this.usables.push({
      position: cave.beach.position, radius: 4.5, rank: 2,
      label: () => (this.state.player.grounded && this.state.player.position.y < 6 ? 'Look at the carving' : null),
      act: () => this.director.run(this.lookAtCarving()),
    });
  }

  private carvingSeen = 0;
  private *lookAtCarving(): Scene {
    const { beach } = this.world.sites.cave!;
    const { player: p } = this.state;
    this.cinematic(true);
    this.asides.hush();
    p.velocity.set(0, 0, 0);
    p.flame = 1;
    const turn = beach.yaw - p.yaw;
    const from = p.yaw;
    this.camera.play(carvingShot(this.world, clamp((1.3 - innerWidth / innerHeight) / 0.7)), 1.4);
    const words = CAVE_WORDS.carving[this.carvingSeen++ % CAVE_WORDS.carving.length];
    this.ui.say(words);
    yield* tween(0.7, this.clock, (k) => (p.yaw = from + Math.atan2(Math.sin(turn), Math.cos(turn)) * k));
    let left = words.reduce((sum, w) => sum + (w.hold ?? 4), 0) + 1.5;
    yield () => (left -= this.clock.dt) <= 0 || (left < 9 && (this.input.take('use') || this.input.take('confirm')));
    if (see('cave')) this.ui.toast('New colours: sea fire');
    this.camera.behindPlayer();
    this.camera.release(1.2);
    this.cinematic(false);
  }

  /** Whether she has been told there is a cave, and has said what she thinks of it. */
  private caved = { told: seen('cave'), said: false };
  private updateCave(): void {
    const { cave } = this.world.sites;
    const { player: p, storm, dayTime } = this.state;
    // Not in the middle of a race, or a call.
    if (!cave || !p.boat || this.busy || this.ui.speaking || this.pastimes.some((s) => s.sport.active)) return;
    if (!this.caved.told && this.sea.out > 26 && storm < 0.4) {
      this.caved.told = true;
      this.ui.say(CAVE_WORDS.told(windFrom(p.position, cave.mouth.position)));
    }
    if (!this.caved.said && (this.world.inCave?.(p.position.x, p.position.z) ?? 0) > 0.75) {
      this.caved.said = this.caved.told = true;
      this.ui.say(dayTime % 1 > 0.27 && dayTime % 1 < 0.78 ? CAVE_WORDS.day : CAVE_WORDS.night);
    }
  }

  private evenings = seen('lir') ? 1 : 0;
  private *evening(): Scene {
    this.asides.hush();
    this.input.clear();
    this.whistleRest = 0;
    yield* childrenOfLir({
      ctx: this.ctx, state: this.state, world: this.world, life: this.life, story: this.story, camera: this.camera, weather: this.weather, clock: this.clock,
      fade: (to, seconds) => this.fade(to, seconds), cinematic: (on) => this.cinematic(on), place: (at, yaw) => this.player.place(at, yaw),
      gesture: (kind, seconds) => this.gesture(kind, seconds), say: (lines) => this.ui.say(lines), hint: (on) => this.ui.hint(on ? 'whistle' : null),
      whistled: () => this.input.take('whistle') || this.input.take('confirm') || this.input.take('use'), whistle: () => this.whistle(), before: this.evenings, finished: this.finished,
    });
    this.evenings += 1;
    if (see('lir')) this.ui.toast('New colours: the swan');
  }

  private *midwinter(after?: number, out?: () => void): Scene {
    const { tomb } = this.world.sites;
    const { chamber, yaw } = tomb!;
    const { weather, state } = this;
    const p = state.player;
    const was = { day: weather.day, storm: weather.stormOverride };
    const fin = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new THREE.Vector3(-fin.z, 0, fin.x);
    const floor = this.world.heightAt(chamber.x, chamber.z);
    /** Metres further in than the middle of the chamber, to the right, and up from its floor. */
    const put = (out: THREE.Vector3, along: number, side: number, up: number) => out.copy(chamber).setY(floor + up).addScaledVector(fin, along).addScaledVector(right, side);
    this.cinematic(true);
    yield* this.fade(1, 0.8);
    // Out of the light's way, against the wall.
    this.player.place(put(v1, 0.5, 1.45, 0), yaw - 0.35);
    this.life.placeDog(put(v2, 0.9, -1.25, 0), yaw + 0.3);
    this.life.command({ do: 'sit', at: v2.clone(), yaw: yaw + 0.3 });
    p.flame = 0;
    weather.stormOverride = 0;
    weather.day = 0.246;
    this.asides.hush();
    const from = weather.day;
    // First down the passage towards the door, and then round to the stone it falls on.
    this.camera.play((t, position, target) => {
      const k = smooth(clamp((t - 9.5) / 4));
      // Then in, slowly, to look at the carving.
      const near = smooth(clamp((t - 15) / 11));
      put(position, lerp(2.3, lerp(-3.1, 0.35, near), k), lerp(-0.35, -0.2 * (1 - near), k), lerp(1.15, 1.75, k));
      const turn = Math.PI * (1 - k);
      target.copy(position).addScaledVector(fin, Math.cos(turn) * 4).addScaledVector(right, Math.sin(turn) * 4);
      target.y = floor + lerp(1.75, 1.5, k) + near * 0.1;
      return 52;
    });
    this.ui.say([{ text: 'Somebody built this so that the morning could find its way in.', hold: 4.6 }]);
    yield* this.fade(0, 1.4);
    yield* tween(17, this.clock, (k) => (weather.day = lerp(from, 0.2622, k)));
    this.ui.say(this.tombSeen++ % 2
      ? [{ text: 'They carried every stone of it up here, for this.', hold: 4 }, { text: "It's never once been late.", hold: 3.6 }]
      : [{ text: 'Five thousand years.', hold: 3 }, { text: "And it's never once been late.", hold: 3.8 }]);
    yield 8;
    if (see('dawn')) this.ui.toast('New colours: the spiral');
    yield* this.fade(1, 1.2);
    weather.day = after ?? was.day;
    weather.stormOverride = was.storm;
    this.life.command({ do: 'follow' });
    this.player.place(put(v1, -0.6, 0, 0), yaw + Math.PI);
    this.camera.release(0);
    this.camera.behindPlayer();
    out?.();
    this.cinematic(false);
    yield* this.fade(0, 1);
  }

  get porch(): { position: THREE.Vector3; yaw: number } | null {
    const pub = this.ruins?.find((r) => r.kind === 'pub');
    if (!pub) return null;
    const { position: c, yaw } = pub;
    const position = new THREE.Vector3(c.x - 0.6 * Math.cos(yaw) + 3 * Math.sin(yaw), 0, c.z + 0.6 * Math.sin(yaw) + 3 * Math.cos(yaw));
    position.y = this.world.heightAt(position.x, position.z);
    return { position, yaw };
  }

  /** On the bench outside the pub, for as long as she likes. After the ending, the hours pass while she sits. */
  private *sitAWhile(bench: { position: THREE.Vector3; yaw: number }): Scene {
    const p = this.state.player;
    const { x, y, z } = bench.position;
    const dir = v1.set(Math.sin(bench.yaw), 0, Math.cos(bench.yaw)).clone();
    p.position.set(x, y, z);
    p.yaw = bench.yaw;
    this.gesture('sit', 9999);
    const beside = new THREE.Vector3(x + dir.x * 1.1 + dir.z * 1.1, y, z + dir.z * 1.1 - dir.x * 1.1);
    this.life.command({ do: 'sit', at: beside, yaw: bench.yaw });
    this.camera.play((t, position, target) => {
      const band = this.session.on && this.world.sites.cottage;
      if (band) {
        // Out in front of the musicians, going slowly round, with her on the bench behind them.
        const c = band.position;
        const a = band.yaw + 0.1 + Math.sin(t * 0.07) * 0.75;
        const r = 4.9 + Math.cos(t * 0.05) * 0.7;
        position.set(c.x + Math.sin(a) * r, c.y + 1.75 + Math.sin(t * 0.09) * 0.35, c.z + Math.cos(a) * r);
        target.set(c.x * 0.75 + x * 0.25, c.y + 0.95, c.z * 0.75 + z * 0.25);
        return 48;
      }
      // Kept to the side of the yard where nothing stands in the way.
      const a = bench.yaw - 0.3 + Math.cos(t * 0.06) * 0.6;
      const r = 5.2 + Math.sin(t * 0.06) * 0.8;
      position.set(x + Math.sin(a) * r, y + 1.5 + Math.sin(t * 0.05) * 0.4, z + Math.cos(a) * r);
      target.set(x, y + 1.05, z);
      return 46;
    }, 2);
    const day = this.weather.day;
    const start = this.state.time;
    yield 1.2;
    this.input.clear();
    this.sitting = true;
    yield () => {
      if (this.finished && !this.session.on) this.weather.day = day + Math.max(0, this.state.time - start - 3) * 0.008;
      const { move } = this.input;
      return !this.sitting || Math.hypot(move.x, move.y) > 0.4 || this.input.take('use') || this.input.take('jump');
    };
    this.sitting = false;
    this.weather.day %= 1;
    p.position.addScaledVector(dir, 0.6);
    p.position.y = this.player.groundAt(p.position.x, p.position.z, p.position.y + 0.5);
    this.life.command({ do: 'follow' });
    this.camera.behindPlayer();
    this.camera.release(1.2);
  }

  readonly pastimes: Pastime[] = [];
  /** In the week, where the game just over was. It is not offered again until she has been away from it, or a thumb still tapping starts it all again. */
  private played: THREE.Vector3 | null = null;
  /** The one they are playing at, if any. */
  private sport: Sport | null = null;
  /** Something the story makes a game of, that is nowhere on the island to be found. It takes the controls while it is active. */
  ordeal: (Sport & { readonly goal: string | null; readonly turn: number }) | null = null;

  /** Football, the race and the rest join once they are built. */
  addPastime(pastime: Pastime): void {
    const { sport, position, radius } = pastime;
    this.pastimes.push(pastime);
    this.usables.push({
      position, radius, rank: pastime.rank ?? 3, abroad: pastime.abroad, pastime: true,
      label: () => (this.state.player.grounded && (pastime.mounted || !this.state.player.riding) ? sport.prompt(this.state.player.position) : null),
      act: () => sport.use(),
    });
  }

  private updatePastimes(dt: number): void {
    const taken = this.ordeal?.active ? this.ordeal : (this.pastimes.find((p) => p.sport.active)?.sport ?? null);
    if (taken && taken !== this.sport) {
      this.sport = taken;
      this.ui.clearPlace();
      this.ui.sport(true);
      this.ui.prompt(null);
      this.ui.hint(null);
      this.asides.hush();
      this.state.player.velocity.set(0, 0, 0);
      let last = this.state.time;
      this.camera.play((_, position, target) => {
        const step = clamp(this.state.time - last, 0, 0.05);
        last = this.state.time;
        return taken.camera(step, position, target);
      }, 0.8);
    } else if (!taken && this.sport) {
      const over = this.pastimes.find((p) => p.sport === this.sport);
      this.played = this.inWeek && over ? over.position : null;
      this.sport = null;
      this.ui.sport(false);
      this.camera.behindPlayer();
      this.camera.release(0.8);
      this.input.clear();
      this.input.settle();
    }
    taken?.play(dt, this.input);
    this.ordeal?.update(dt, this.state);
    for (const p of this.pastimes) if (this.abroad === !!p.abroad) p.sport.update(dt, this.state);
    if (this.abroad) this.offing?.update(dt, this.ctx.camera.position, 1 - clamp((this.weather.day - 0.74) / 0.08));
  }

  /** What the title can take them straight to. */
  get doors(): { id: Door; label: string }[] {
    const all: { id: Door; label: string }[] = this.pastimes.map(({ id, label }) => ({ id, label }));
    // Inside or on the bench: one button for the pub is enough.
    if (this.life.session && this.bench && !this.pastimes.some(({ id }) => id === 'pub')) all.push({ id: 'music', label: 'the music at the pub' });
    if (this.currach) all.push({ id: 'sea', label: 'the currach' });
    if (this.currach && this.world.sites.cave) all.splice(Math.min(3, all.length), 0, { id: 'cave', label: 'the sea cave' });
    if (this.world.travel) {
      // The mainland together, in the order of the road.
      const ride = all.splice(all.findIndex(({ id }) => id === 'bike') >>> 0, 1);
      all.unshift({ id: 'cliffs', label: 'Slieve League' }, ...ride, { id: 'maghera', label: 'Maghera strand' });
    }
    // It comes but once a year.
    // What is only here for a few days goes in front: Christmas, and from the 26th the wren ahead of it.
    const early = (id: string): number => (id === 'wren' ? 2 : id === 'nollaig' ? 1 : 0);
    all.sort((a, b) => early(b.id) - early(a.id));
    return all;
  }

  /** Straight from the title to one of the island's pleasures, with the rest of it open to walk. */
  visitDoor(door: Door): void {
    this.visiting = true;
    this.litBraziers.add(0);
    this.world.setBrazier(0, true);
    this.director.run(this.visit(door));
  }

  private *visit(door: Door): Scene {
    this.leaving = true;
    yield* this.fade(1, 0.8);
    this.undress();
    // For the music it is the evening after the story, when everybody is home.
    const pastime = this.pastimes.find((p) => p.id === door);
    const lit = pastime?.lit ?? (door === 'music' ? 5 : 2);
    LIGHT_IDS.slice(0, lit).forEach((id) => Object.assign(this.state.lights[id], { lit: 1, beam: 1 }));
    this.state.lit = lit;
    this.ui.setLit(lit);
    this.weather.advance(2, 1);
    this.weather.day = pastime?.hour ?? STROLLS[door]?.hour ?? (door === 'music' ? EVENING : door === 'cave' ? 0.93 : 0.36);
    this.weather.stormOverride = this.state.storm = 0;
    this.player.hasWing = true;
    this.state.player.flame = 0;
    this.started = true;
    this.ui.hud(true);
    if (lit > 4) this.finished = true;
    if (door === 'music') this.state.player.flame = 1;
    if (pastime?.abroad || door in STROLLS) {
      yield* this.travel('mainland');
      // Nothing of the lamps over here: no lantern to carry and none to count.
      this.state.week = true;
      this.ui.root.classList.add('week');
    }
    if (door in STROLLS) yield* this.stroll(STROLLS[door]);
    else yield* this.setDown(door, pastime);
  }

  /** From the dark and back to it: one of the places people come from all over to see. A press moves it on. */
  *sight(id: Sight): Scene {
    const { from, to, at, on, seconds, lens, irish, english } = SIGHTS[id];
    // An upright picture of the cliffs from as far off as that would be mostly sky and water.
    const wide = innerWidth < innerHeight ? (id === 'slieveleague' ? 0.92 : 1.25) : 1;
    const { input, clock, ui, camera } = this;
    const { events } = this.ctx;
    camera.play((t, position, target) => {
      const k = smooth(clamp(t / seconds));
      position.lerpVectors(from, to, k);
      position.y = Math.max(position.y, this.state.tide + 2.5);
      target.lerpVectors(at, on, k);
      return lens * wide;
    });
    events.emit('saga:shot', { of: id });
    yield 0.2;
    ui.titled(true);
    this.title(irish, english, 'County Donegal');
    yield* this.fade(0, 1.2);
    input.clear();
    let left = seconds - 1.6;
    ui.onward();
    yield () => (left -= clock.dt) <= 0 || input.take('use') || input.take('confirm');
    yield* this.fade(1, 0.5);
    ui.titled(false);
    events.emit('saga:shot', { of: 'over' });
  }

  /** A walk over the mainland, from one place worth seeing to the next, with nothing to win. */
  private *stroll({ from, stops }: Stroll): Scene {
    const { ui } = this;
    const { sites } = this.world.mainland!;
    const { position: at } = sites[from];
    let { yaw } = sites[from];
    // The view from the green is out over the drop. She faces the way she is to go, so that the first push takes her there.
    const climb = from === 'bunglass' ? this.world.mainland!.climb : undefined;
    if (climb) {
      const near = climb.reduce((n, p, i) => (p.distanceToSquared(at) < climb[n].distanceToSquared(at) ? i : n), 0);
      const on = climb.slice(near).find((p) => Math.hypot(p.x - at.x, p.z - at.z) > 16);
      if (on) yaw = Math.atan2(on.x - at.x, on.z - at.z);
    }
    this.arrive(at.x, at.z, yaw);
    this.cinematic(true);
    yield* this.sight(from === 'bunglass' ? 'slieveleague' : 'maghera');
    this.camera.release(0);
    this.camera.behindPlayer();
    this.cinematic(false);
    yield* this.fade(0, 1.6);
    for (const { to, goal, words } of stops) {
      const spot = to === 'caves' ? this.spot('cave')! : sites[to].position;
      this.task = { text: goal, at: () => spot };
      yield () => !this.busy && Math.hypot(spot.x - this.state.player.position.x, spot.z - this.state.player.position.z) < (to === 'caves' ? 5 : 14);
      this.task = null;
      ui.say(words.map((text) => ({ text })));
      yield () => !ui.speaking;
      yield 3;
    }
  }


  /** In the dark: puts her where a pastime begins, starts it, and brings the light up. */
  private *setDown(door: Door, pastime?: Pastime, how?: string): Scene {
    if (pastime) {
      const { x, z, yaw } = pastime.start;
      this.arrive(x, z, yaw);
    } else if (door === 'music') {
      const { position, yaw } = this.bench!;
      this.arrive(position.x + Math.sin(yaw), position.z + Math.cos(yaw), yaw);
      yield 0.3;
    } else {
      this.currach!.moor();
      const { position, yaw } = this.currach!.step;
      this.arrive(position.x, position.z, yaw);
      const { cave } = this.world.sites;
      if (door === 'cave' && cave) {
        // Lying off the mouth of it, with the bow the right way round.
        const { afloat } = this.currach!;
        const { mouth } = cave;
        afloat.position.set(mouth.position.x - Math.sin(mouth.yaw) * 30, this.state.tide, mouth.position.z - Math.cos(mouth.yaw) * 30);
        afloat.yaw = mouth.yaw;
        this.state.player.flame = 1;
        this.sea.told = this.caved.told = true;
      }
      this.board();
    }
    this.camera.release(0);
    this.camera.behindPlayer();
    this.cinematic(false);
    pastime?.sport.begin?.(how);
    if (door === 'music') this.director.run(this.visitPlace('sit', this.bench!.position, () => this.sitAWhile(this.bench!)));
    if (door === 'sea') this.firstRow();
    if (door === 'cave') {
      this.ui.say(CAVE_WORDS.door);
      this.ui.hint('cave');
      this.director.run(this.dropHint(() => this.sea.out > 7 || !this.currach!.manned, 16, 'cave'));
    }
    yield* this.fade(0, 1.2);
  }

  /* ---------------------------------------------------------------- the week: src/saga */

  /** What she is to do next in the week, and where. */
  task: { text: string; at: () => THREE.Vector3 | null; /** metres she keeps behind it, if it must not hear her */ back?: () => number } | null = null;
  private inWeek = false;
  /** Days done, and how many there are. Null in the old story. */
  days: [number, number] | null = null;

  /** In the dark: a morning of the week. Everybody lives here, no lamp burns, and nothing of the old story is under way. */
  openDay(hour: number, storm: number): void {
    const { state, weather } = this;
    if (!this.inWeek) {
      this.inWeek = this.visiting = state.week = true;
      this.undress();
      this.litBraziers.add(0);
      this.world.setBrazier(0, true);
      this.player.hasWing = true;
      // The games and the people go by how many lamps are lit. Here it only means that the island is open.
      state.lit = LIGHT_IDS.length;
      this.ui.root.classList.add('week');
      weather.advance(2, 1);
      this.started = true;
      this.ui.hud(true);
      this.director.run(this.tides());
    }
    weather.day = hour;
    weather.stormOverride = state.storm = storm;
    state.player.flame = hour < 0.24 || hour > 0.79 ? 1 : 0;
  }

  /** Somewhere the week can send her, by name. Null when this island has no such place. */
  spot(name: string): THREE.Vector3 | null {
    const { sites } = this.world;
    const abroad = this.world.mainland?.sites;
    if (abroad && this.world.where === 'mainland') {
      const there = ({ 'cliffs-end': 'summit', 'glen-top': 'glenTop', strand: 'strand', cave: 'caves', boat: 'slip' } as const)[name];
      if (name === 'cave') return new THREE.Vector3(MAG.room.x, magBed(MAG.room.x, MAG.room.z), MAG.room.z);
      return there ? abroad[there].position : null;
    }
    const ruin = (kind: string) => {
      const at = this.ruins?.find((r) => r.kind === kind)?.position;
      return at ? new THREE.Vector3(at.x, this.world.heightAt(at.x, at.z), at.z) : null;
    };
    switch (name) {
      case 'fire': return sites.braziers[0].position;
      case 'landing': return sites.landing.position;
      case 'launch': return sites.launch.position;
      case 'pitch': return sites.pitch?.position ?? null;
      case 'tomb': return sites.tomb?.position ?? null;
      case 'lough': return sites.lough?.shore.position ?? null;
      // Sorcha's own boat, keel up beside her.
      case 'hull': return this.life.people?.object?.getObjectByName('boat')?.position ?? sites.landing.position;
      case 'pier': return this.currach?.step.position ?? null;
      case 'pub': return this.porch?.position ?? null;
      // Where she stood for the sheepdog trial.
      case 'pen': return this.pastimes.find((p) => p.id === 'trial')?.position ?? null;
      case 'bench': return this.bench?.position ?? null;
      // Outside the red door.
      case 'loom': {
        const loom = this.pastimes.find((p) => p.id === 'loom');
        return loom ? new THREE.Vector3(loom.start.x, this.world.heightAt(loom.start.x, loom.start.z), loom.start.z) : null;
      }
      case 'summit': return this.site('summit').position;
      case 'castle': return ruin('towerhouse');
      case 'farfield': return sites.farField?.position ?? ruin('towerhouse');
      case 'keel': return sites.keel?.position ?? sites.landing.position;
      case 'lockup': return sites.lockup?.position ?? null;
      case 'cell': return sites.lockup?.cell.position ?? null;
      case 'cell-door': return sites.lockup?.door ?? null;
      case 'cell-window': return sites.lockup?.window ?? null;
      case 'cell-under': return sites.lockup?.under.position ?? null;
      // On the cliff, where she is by day. Her light is out on its rock, and nobody walks to that.
      case 'ingrid-door': return sites.launch.position;
      default: return ruin(name);
    }
  }

  /** Puts her at one of the games and starts it. */
  *takeUp(id: string, how?: string): Scene {
    this.cinematic(true);
    yield* this.fade(1, 0.6);
    yield* this.setDown(id as Door, this.pastimes.find((p) => p.id === id), how);
  }

  /** In the dark: in the boat, `metres` off the end of the pier with the bow towards it. False if there is no boat here. */
  offshore(metres: number): boolean {
    const boat = this.currach;
    if (!boat) return false;
    boat.moor();
    const { position, yaw } = boat.mooring;
    boat.afloat.position.set(position.x + Math.sin(yaw) * metres, this.state.tide, position.z + Math.cos(yaw) * metres);
    boat.afloat.yaw = yaw + Math.PI;
    this.sea.told = true;
    this.board();
    return true;
  }

  /** The sun coming into the tomb. */
  tombDawn(out: () => void): Scene {
    // In the week she waited up for it, and comes out to the morning.
    return this.midwinter(0.272, out);
  }

  /** Pattern Day: the island on its best day, every lamp lit, and no story to be getting on with. */
  patternDay = false;
  *dayOut(id: string, hour: number): Scene {
    const pastime = this.pastimes.find((p) => p.id === id)!;
    this.cinematic(true);
    yield* this.fade(1, 0.7);
    if (!this.started) {
      this.leaving = true;
      this.visiting = this.patternDay = true;
      this.undress();
      this.litBraziers.add(0);
      this.world.setBrazier(0, true);
      LIGHT_IDS.forEach((l) => Object.assign(this.state.lights[l], { lit: 1, beam: 1 }));
      this.state.lit = LIGHT_IDS.length;
      this.ui.setLit(this.state.lit);
      this.weather.advance(2, 1);
      this.weather.stormOverride = this.state.storm = 0;
      this.player.hasWing = true;
      this.finished = this.started = true;
    }
    this.state.player.flame = 0;
    this.weather.day = hour;
    const { x, z, yaw } = pastime.start;
    this.arrive(x, z, yaw);
    this.camera.release(0);
    this.camera.behindPlayer();
    yield* this.fade(0, 1);
  }
  /** Between its games she stands where she is. */
  holdStill(on: boolean): void {
    this.cinematic(on);
    this.ui.hud(!on);
  }

  /** Where she was before the menu took her off to a pastime. */
  private left: { position: THREE.Vector3; yaw: number } | null = null;

  /** What the menu can take her to in the middle of the story, and the way back. */
  get outings(): { id: Door; label: string }[] {
    const { state } = this;
    if (this.abroad || this.patternDay || !this.started || (this.busy && !this.sitting) || state.lit < 1 || state.storm > 0.45 || state.player.mode !== 'walk') return [];
    const all = this.doors.filter(({ id }) => (id !== 'music' || this.finished) && !(id in STROLLS) && !this.pastimes.find((p) => p.id === id)?.abroad);
    if (this.left) all.push({ id: 'back', label: 'back where I was' });
    return all;
  }

  outing(door: Door): void {
    if (this.outings.some(({ id }) => id === door)) this.director.run(this.goOut(door));
  }

  private *goOut(door: Door): Scene {
    this.sitting = false;
    yield () => !this.busy;
    const { position, yaw } = this.state.player;
    const back = door === 'back' ? this.left : null;
    // The first outing marks the spot. One after another still leads back to it.
    if (back) this.left = null;
    else this.left ??= { position: position.clone(), yaw };
    this.cinematic(true);
    yield* this.fade(1, 0.6);
    if (back) {
      this.arrive(back.position.x, back.position.z, back.yaw);
      this.camera.release(0);
      this.camera.behindPlayer();
      this.cinematic(false);
      yield* this.fade(0, 1);
    } else yield* this.setDown(door, this.pastimes.find((p) => p.id === door));
  }

  private arrive(x: number, z: number, yaw: number): void {
    const at = new THREE.Vector3(x, this.world.heightAt(x, z), z);
    this.player.place(at, yaw);
    this.life.placeDog(at.clone().add(v2.set(1.6, 0, 0.6)), yaw);
    this.life.command({ do: 'follow' });
  }

  /** Another part of the game has something to do at a place. */
  offer(usable: Usable): void {
    this.usables.push(usable);
  }
  withdraw(usable: Usable): void {
    this.usables = this.usables.filter((u) => u !== usable);
  }
  asideHush(): void {
    this.asides.hush();
  }
  /** Bosun is taking her somewhere. */
  get guided(): boolean {
    return this.leading;
  }
  get playing(): boolean {
    return !!this.sport;
  }
  /** Nobody interrupts her. */
  get free(): boolean {
    return this.started && !this.busy && !this.sport && this.state.player.grounded;
  }
  /** The name of a place over the first look at it, which then need not be told again as she walks in. */
  title(irish: string, english: string, county: string): void {
    this.places.told(english);
    this.ui.place(irish, `${english}, ${county}`);
  }
  /** Opens a page to read, here and now. */
  show(card: Card): void {
    this.director.run(this.read(card, 'paper'));
  }

  private addPetting(): void {
    this.usables.push({
      position: this.state.dog.position, radius: 1.9, rank: 9,
      abroad: true, label: () => (this.state.player.grounded && !this.state.cinematic && !this.state.hiding && !this.state.lockup && !this.dogTaken() ? `Pet ${this.story.dogName}` : null),
      act: () => this.director.run(this.pet()),
    });
  }

  private listen(): void {
    const { events } = this.ctx;
    events.on('music:tune', ({ name, kind }) => this.started && !this.busy && this.ui.tune(name, kind));
    events.on('ending:gap', () => (this.heardGap = true));
    events.on('ending:resolved', () => (this.heardHome = true));
    events.on('player:step', (e) => this.kick.step(e.position, e.surface, e.speed, 1));
    events.on('pony:step', (e) => this.kick.step(e.position, e.surface, e.speed, 2.2));
    events.on('player:whistle', () => (this.whistled = true));
    events.on('whistle:answered', () => (this.heardAnswer = true));
    events.on('dog:arrived', () => (this.leading = false));
  }

  /* ---------------------------------------------------------------- helpers */

  private site(id: LightId): LighthouseSite {
    return this.world.sites.lighthouses.find((l) => l.id === id)!;
  }

  private say(beat: BeatId): void {
    this.ui.say(this.story.beats[beat]);
    this.asides.hush();
  }

  /** Seconds a beat needs on screen. */
  private *speak(beat: BeatId, share = 1): Scene {
    this.say(beat);
    yield this.story.beats[beat].reduce((sum, l) => sum + (l.hold ?? 3.5), 0) * share;
  }

  private *read(card: Card, kind: 'paper' | 'book'): Scene {
    this.input.releaseMouse();
    this.input.clear();
    const closed = this.ui.card(card, kind);
    yield closed;
    this.input.clear();
  }

  /** What somebody else's scene needs of the core. */
  get stage(): Stage {
    const { post } = this;
    return {
      camera: this.camera, weather: this.weather, clock: this.clock, get dark() { return post.fade; }, run: (scene) => void this.director.run(scene),
      fade: (to, seconds) => this.fade(to, seconds), cinematic: (on) => this.cinematic(on), place: (at, yaw) => this.player.place(at, yaw),
      gesture: (kind, seconds) => this.gesture(kind, seconds),
    };
  }

  private *fade(to: number, seconds: number): Scene {
    const from = this.post.fade;
    yield* tween(seconds, this.clock, (k) => (this.post.fade = lerp(from, to, k)));
  }

  private cinematic(on: boolean): void {
    this.state.cinematic = on;
    this.busy = on;
    this.player.enabled = !on;
    this.ui.letterbox(on);
    this.input.captureMouse = !on;
    if (on) {
      // A passing thought does not run on over the top of a scene.
      if (this.asides?.lately && this.ui.speaking) this.ui.say([]);
      if (this.state.player.riding) this.player.dismount();
      this.pastimes.forEach((p) => p.sport.active && p.sport.stop());
      this.state.player.velocity.set(0, 0, 0);
      this.ui.prompt(null);
    }
  }

  private kindle(from: THREE.Vector3): void {
    const p = this.state.player;
    p.flame = 1;
    this.flameWasOut = false;
    this.gesture('kindle', 0.9);
    this.ctx.events.emit('flame:lit', { position: from });
  }

  private lightBrazier(i: number): void {
    const spot = this.world.sites.braziers[i];
    this.litBraziers.add(i);
    this.world.setBrazier(i, true);
    this.state.player.flame = 1;
    this.gesture('kindle', 0.9);
    this.ctx.events.emit('brazier:lit', { index: i, position: spot.bowl });
    this.save();
  }

  private asides: Asides;
  private chart: Chart;
  private gestureLeft = 0;
  private gesture(kind: GameState['player']['gesture'], seconds: number): void {
    this.state.player.gesture = kind;
    this.gestureLeft = seconds;
  }

  private lead(): void {
    if (!this.goal) return;
    this.leading = true;
    this.life.command({ do: 'lead', to: this.goal });
  }

  /** True while he has a job to do and should be let at it. */
  dogTaken = (): boolean => false;

  /** Who and what the islanders add to the chart. */
  marks: () => Pick<ChartNotes, 'people' | 'errands' | 'dug'> = () => ({ people: [], errands: [], dug: [] });

  /** The chart as it stands, for looking at or keeping. */
  drawChart(): HTMLCanvasElement {
    const { sites } = this.world;
    // Indoors, the chart shows the pub's door.
    const p = this.state.inside && this.porch ? { ...this.state.player, ...this.porch } : this.state.player;
    const notes: ChartNotes = {
      seed: this.ctx.seed,
      names: this.story.lightNames,
      lit: new Set(LIGHT_IDS.slice(0, this.state.lit)),
      finds: sites.pages.flatMap((spot, i) => {
        const found = this.pagesFound.has(this.story.pages[i]?.id);
        return found || this.pageGlints[i]?.target >= 1 ? [{ x: spot.position.x, z: spot.position.z, found }] : [];
      }),
      places: [...this.places.named, ...(this.state.lit > 0 ? this.pastimes.flatMap((p) => (p.chart ? [{ irish: p.chart, x: p.position.x, z: p.position.z }] : [])) : [])],
      pots: this.sea.told || this.pots?.lifted ? this.pots?.items.map((q) => ({ x: q.position.x, z: q.position.z, found: q.lifted })) ?? [] : [],
      boat: this.currach ? { x: this.currach.afloat.position.x, z: this.currach.afloat.position.z, yaw: this.currach.afloat.yaw } : null,
      ...this.marks(),
      fires: [...this.litBraziers].map((i) => sites.braziers[i].position),
      you: { x: p.position.x, z: p.position.z, yaw: p.yaw },
    };
    return this.chart.draw(notes);
  }

  private nearestFire(): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null;
    let distance = Infinity;
    for (const i of this.litBraziers) {
      const at = this.world.sites.braziers[i].position;
      const d = at.distanceTo(this.state.player.position);
      if (d < distance) [best, distance] = [at, d];
    }
    return best;
  }

  whistle(): void {
    if (this.whistleRest > 0) return;
    this.whistleRest = 1.7;
    if (this.ui.hintNow === 'lost') this.ui.hint(null);
    this.gesture('whistle', 1.5);
    this.ctx.events.emit('player:whistle', { position: this.state.player.position });
    if (this.busy || !this.started) return;
    const fire = this.state.player.flame <= 0 && this.flameWasOut ? this.nearestFire() : null;
    const to = fire ?? this.goal;
    if (to && to.distanceTo(this.state.player.position) > 7) {
      this.leading = true;
      this.life.command({ do: 'lead', to });
    } else {
      this.leading = false;
      this.life.command({ do: 'follow' });
    }
  }

  save(): void {
    if (this.visiting) return;
    storeSave(this.ctx.seed, {
      v: 1, lit: this.state.lit, pages: [...this.pagesFound], braziers: [...this.litBraziers],
      seconds: Math.round(this.seconds), finished: this.finished,
      places: this.places.named.map((p) => p.irish),
      pots: this.pots ? this.pots.items.flatMap((p, i) => (p.lifted ? [i] : [])) : [],
    });
  }

  get found(): number {
    return this.pagesFound.size;
  }

  get playedSeconds(): number {
    return this.seconds;
  }

  /* ---------------------------------------------------------------- small scenes */

  private *readPage(i: number): Scene {
    const page = this.story.pages[i];
    if (this.pagesFound.has(page.id)) return;
    this.pagesFound.add(page.id);
    this.busy = true;
    this.player.enabled = false;
    this.state.player.velocity.set(0, 0, 0);
    this.gesture('read', 999);
    this.ctx.events.emit('story:found', { id: page.id, index: i, position: this.world.sites.pages[i].position });
    yield 0.45;
    yield* this.read(page, 'paper');
    this.pageGlints[i].target = 0;
    const m = new THREE.Matrix4().makeScale(0, 0, 0);
    this.papers.setMatrixAt(i, m);
    this.papers.instanceMatrix.needsUpdate = true;
    this.gesture('none', 0);
    this.busy = false;
    this.player.enabled = true;
    this.ui.setFound(this.pagesFound.size);
    this.save();
  }

  private *pet(): Scene {
    this.busy = true;
    this.player.enabled = false;
    const p = this.state.player;
    p.velocity.set(0, 0, 0);
    p.yaw = Math.atan2(this.state.dog.position.x - p.position.x, this.state.dog.position.z - p.position.z);
    this.life.command({ do: 'pet' });
    this.gesture('pet', 2.4);
    yield 2.4;
    this.busy = false;
    this.player.enabled = true;
    if (this.leading) this.lead();
    else this.life.command({ do: 'follow' });
  }

  /** For anyone who has got themselves into a corner: back to the nearest trail. */
  backToPath(): void {
    if (this.busy || !this.started) return;
    this.player.lastSafe.copy(this.state.player.position);
    this.director.run(this.washAshore());
  }

  private nearestPath(from: THREE.Vector3): THREE.Vector3 {
    let best = this.world.sites.landing.position;
    let distance = Infinity;
    for (const path of this.world.sites.paths) {
      for (const point of path.points) {
        const d = point.distanceTo(from);
        if (d < distance && point.y > this.state.tide + 0.6) [best, distance] = [point, d];
      }
    }
    return best;
  }

  /** The sea or a fall won. Wake up on dry land with a wet dog. */
  private *washAshore(): Scene {
    this.cinematic(true);
    this.player.stopGlide();
    yield* this.fade(1, 0.9);
    const to = this.abroad ? this.nearestRoad(this.player.lastSafe) : this.respawn ?? this.nearestPath(this.player.lastSafe);
    const yaw = this.goal ? Math.atan2(this.goal.x - to.x, this.goal.z - to.z) : this.state.player.yaw;
    this.player.place(to, yaw);
    this.life.placeDog(v1.set(to.x + Math.cos(yaw) * 1.6, to.y, to.z - Math.sin(yaw) * 1.6), yaw);
    this.life.command({ do: 'follow' });
    this.camera.behindPlayer();
    yield 0.6;
    if (this.respawn && !this.abroad) this.say('cliff-missed');
    this.cinematic(false);
    yield* this.fade(0, 1);
  }

  /* ---------------------------------------------------------------- title */

  /** Behind the title: the island as the week leaves it, with smoke from every chimney. */
  titleShot(): Shot {
    const { state } = this;
    this.weather.day = TITLE_HOUR;
    state.title = true;
    this.weather.stormOverride = state.storm = 0.04;
    WEEK_LEAVES.forEach((what) => this.world.leave?.(what, true));
    this.life.people?.home?.(true);
    const { cottage, landing } = this.world.sites;
    if (this.bench && cottage) {
      const { position, yaw } = this.bench;
      state.player.position.copy(position);
      state.player.yaw = yaw;
      state.player.gesture = 'sit';
      this.life.placeDog(new THREE.Vector3(position.x + Math.sin(yaw) * 1.1 + Math.cos(yaw) * 1.1, position.y, position.z + Math.cos(yaw) * 1.1 - Math.sin(yaw) * 1.1), yaw);
      this.seating = 1.6;
    }
    const lamp = this.site('strand').lamp;
    const out = v1.copy(landing.position).sub(lamp).setY(0).normalize().clone();
    const side = new THREE.Vector3(out.z, 0, -out.x);
    const shots: Shot[] = [
      (t, position, target) => {
        // In off the sea, low, with the words on the left and the island on the right.
        position.copy(landing.position).addScaledVector(out, 118 - t * 3.4).addScaledVector(side, -30 + t * 1.6);
        position.y = 3.2 + t * 0.35 + Math.sin(t * 0.5) * 0.4;
        target.copy(lamp).addScaledVector(side, 22);
        target.y = lamp.y + 2;
        return 46;
      },
    ];
    if (cottage) {
      const { position: c, yaw } = cottage;
      shots.push((t, position, target) => {
        const a = yaw - 0.55 + t * 0.05;
        const d = 8.6 - t * 0.16;
        position.set(c.x + Math.sin(a) * d, c.y + 2, c.z + Math.cos(a) * d);
        // The musicians to the right of the words.
        const aside = this.aspect * 1.5;
        target.set(c.x - Math.cos(a) * aside, c.y + 1.7, c.z + Math.sin(a) * aside);
        return 46;
      });
    }
    const homes = this.ruins?.find((r) => r.kind === 'village');
    if (homes) {
      const village = new THREE.Vector3(homes.position.x, 0, homes.position.z);
      village.y = this.world.heightAt(village.x, village.z);
      shots.push((t, position, target) => {
        // Up from the pier to the three houses, going by them slowly.
        const a = homes.yaw + 0.45 - t * 0.02;
        const x = village.x + Math.sin(a) * 33;
        const z = village.z + Math.cos(a) * 33;
        position.set(x, Math.max(this.world.heightAt(x, z), village.y) + 4.6, z);
        const aside = this.aspect * 9;
        target.set(village.x - Math.cos(a) * aside, village.y + 3, village.z + Math.sin(a) * aside);
        return 46;
      });
    }
    const nora = this.life.people?.list.find((p) => p.id === 'nora');
    if (nora) {
      shots.push((t, position, target) => {
        const a = nora.yaw + 0.62 - t * 0.012;
        const aside = this.aspect * 0.85;
        position.set(nora.position.x + Math.sin(a) * 3.4, nora.position.y + 1.35, nora.position.z + Math.cos(a) * 3.4);
        target.set(nora.position.x - Math.cos(a) * aside, nora.position.y + 0.85, nora.position.z + Math.sin(a) * aside);
        return 38;
      });
    }
    const summit = this.site('summit').lamp;
    const from = new THREE.Vector3().copy(landing.position).sub(summit).setY(0).normalize();
    shots.push((t, position, target) => {
      const a = Math.atan2(from.x, from.z) + 0.5 - t * 0.022;
      position.set(summit.x + Math.sin(a) * 235, summit.y + 26, summit.z + Math.cos(a) * 235);
      const aside = this.aspect * 34;
      target.set(summit.x - Math.cos(a) * aside, summit.y - 38, summit.z + Math.sin(a) * aside);
      return 50;
    });
    // The houses first, if there are any to show, and in off the sea later.
    if (homes) shots.unshift(...shots.splice(cottage ? 2 : 1, 1));
    let index = 0;
    let since = 0;
    let first = true;
    return (t, position, target) => {
      if (t - since > TITLE_SHOT) {
        since = t;
        index = (index + 1) % shots.length;
        first = false;
      }
      const k = t - since;
      // Dips to black between them. The first is brought up by the page itself.
      const dip = Math.max(first ? 0 : 1 - k / 0.7, 1 - (TITLE_SHOT - k) / 0.7, 0);
      if (!this.leaving && (dip > 0 || !first)) this.post.fade = dip;
      return shots[index](k, position, target);
    };
  }

  private leaving = false;
  /** The title's pictures go on turning until the first dark. From here on they leave the fading alone. */
  depart(): void {
    this.leaving = true;
  }
  get departed(): boolean {
    return this.leaving || this.started;
  }

  /** How wide the picture is for its height, less one: how much room there is beside the words. */
  private get aspect(): number {
    return clamp(this.ctx.camera.aspect - 0.6, 0, 1.3);
  }
  /** Away from the title: the light goes out of everything again. Call it in the dark. */
  private undress(): void {
    const { state } = this;
    state.title = false;
    this.world.leave?.('week', false);
    this.life.people?.home?.(false);
    LIGHT_IDS.forEach((id) => Object.assign(state.lights[id], { lit: 0, beam: 0 }));
    state.player.gesture = 'none';
    this.weather.stormOverride = null;
    this.weather.advance(0, 1);
    state.storm = 0.95;
    if (this.world.sites.cottage) this.life.session?.(this.world.sites.cottage, false);
  }

  begin(save: SaveData | null): void {
    if (save) {
      save.pages.forEach((id) => {
        this.pagesFound.add(id);
        const i = this.story.pages.findIndex((p) => p.id === id);
        if (i >= 0) this.papers.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
      });
      this.papers.instanceMatrix.needsUpdate = true;
      save.braziers.forEach((i) => {
        this.litBraziers.add(i);
        this.world.setBrazier(i, true);
        this.ctx.events.emit('brazier:lit', { index: i, position: this.world.sites.braziers[i].bowl, quiet: true });
      });
      this.seconds = save.seconds;
      this.places.recall(save.places ?? []);
      this.pots?.recall(save.pots ?? []);
      this.ui.setFound(this.pagesFound.size);
    }
    this.litBraziers.add(0);
    this.world.setBrazier(0, true);
    this.director.run(this.play(save && save.lit > 0 ? save.lit : 0, save?.finished ?? false));
  }

  private *play(from: number, finished: boolean): Scene {
    if (from === 0) yield* this.opening();
    else yield* this.resume(from, finished);
    // A saved voyage picks up at the top of the last light, with the beam in hand and the leap ahead.
    if (from > 0 && from < 5) yield* this.leapOff(LIGHT_IDS[from - 1], LIGHT_IDS[from], null);
    if (from < 1) yield* this.strand();
    if (from < 2) yield* this.moor();
    if (from < 3) yield* this.cliff();
    if (from < 4) yield* this.tideLight();
    if (from < 5) yield* this.summit();
    yield* this.afterwards();
  }

  /** Whether a page lies out on the sands, where only the ebb uncovers it. */
  private onSands = (i: number): boolean => this.world.heightAt(this.world.sites.pages[i].position.x, this.world.sites.pages[i].position.z) < 0;
  private ebb = false;
  /** Set by the islanders: something she was asked for lies out on the sands, and she has gone to look for it. */
  outOnTheSands: (() => boolean) | null = null;

  /** After the ending the sea is in, except while Bosun is taking them to the page on the sands, or she has an errand there. */
  private *tides(): Scene {
    yield () => {
      const s = this.state;
      // It never comes in on somebody who is still out there.
      const there = s.tide < -0.4 && s.player.mode === 'walk' && s.player.position.y < -0.1;
      const out = (!!this.outOnTheSands?.() || this.ebb || there) && !this.currach?.manned;
      if (!this.busy && !s.cinematic) s.tide = out ? Math.max(-4, s.tide - this.clock.dt * 0.1) : Math.min(0, s.tide + this.clock.dt * 0.05);
      return false;
    };
  }

  /** With the lights lit the island is theirs, and Bosun knows where the rest of the pages are. */
  private *afterwards(): Scene {
    const spots = this.world.sites.pages;
    this.director.run(this.tides());
    const { cottage } = this.world.sites;
    if (cottage && this.life.session) {
      yield 2;
      this.ui.hint('session');
      this.director.run(this.dropHint(() => this.busy || this.state.player.position.distanceTo(cottage.position) < 25, 14, 'session'));
      this.goal = cottage.position;
      yield () => this.session.heard > 25;
      this.goal = null;
      this.leading = false;
    }
    const missing = () => spots.map((_, i) => i).filter((i) => !this.pagesFound.has(this.story.pages[i].id));
    if (!missing().length) return;
    yield 2;
    this.ui.hint('stay');
    this.director.run(this.dropHint(() => this.busy, 14, 'stay'));
    // Once they have followed him to one page, he goes on to the next without being asked.
    let led = false;
    for (let left = missing(); left.length; left = missing()) {
      const at = this.state.player.position;
      // The one on the sands comes last, for the sea has to go out first.
      const far = (i: number) => spots[i].position.distanceTo(at) + (this.onSands(i) ? 1e5 : 0);
      const next = left.reduce((a, b) => (far(a) < far(b) ? a : b));
      this.ebb = this.onSands(next);
      this.pageGlints[next].target = 1;
      this.goal = spots[next].position;
      if (led) this.lead();
      led = false;
      const before = this.pagesFound.size;
      yield () => {
        led ||= this.leading;
        return this.pagesFound.size > before && !this.busy;
      };
      yield 1.5;
    }
    this.ebb = false;
    this.goal = null;
    this.leading = false;
    this.life.command({ do: 'follow' });
    this.ui.hint('all');
    this.director.run(this.dropHint(() => this.busy, 14, 'all'));
  }

  private *resume(lit: number, finished: boolean): Scene {
    this.leaving = true;
    yield* this.fade(1, 0.8);
    this.undress();
    LIGHT_IDS.slice(0, lit).forEach((id) => Object.assign(this.state.lights[id], { lit: 1, beam: 1 }));
    this.state.lit = lit;
    this.ui.setLit(lit);
    this.weather.advance(lit, 1);
    if (lit >= 4) this.state.tide = -4;
    this.player.hasWing = true;
    this.finished = finished;
    this.state.player.flame = 1;
    this.started = true;
    this.ui.hud(true);
    if (lit < 5) {
      this.cinematic(true);
      this.state.player.mode = 'still';
      this.state.player.position.copy(this.site(LIGHT_IDS[lit - 1]).gallery.position);
      yield 0.4;
      return;
    }
    const at = finished ? this.world.sites.landing : this.site('summit');
    this.player.place(at.position, at.yaw + (finished ? 0 : Math.PI));
    this.life.placeDog(v1.copy(at.position).add(v2.set(1.4, 0, 0)), at.yaw);
    this.camera.release(0);
    this.camera.behindPlayer();
    this.cinematic(false);
    this.weather.day = 0.32;
    if (finished) this.state.tide = 0;
    this.onFinished();
    yield* this.fade(0, 1.4);
  }

  /* ---------------------------------------------------------------- 0: the beach */

  private *opening(): Scene {
    const { landing } = this.world.sites;
    const p = this.state.player;
    this.cinematic(true);
    this.leaving = true;
    yield* this.fade(1, 1.1);
    this.undress();
    this.player.place(landing.position, landing.yaw);
    p.gesture = 'lookout';
    this.gestureLeft = 999;
    // Bosun is still out in the dark, somewhere along the strand.
    const ahead = v1.set(Math.sin(landing.yaw), 0, Math.cos(landing.yaw)).clone();
    const side = new THREE.Vector3(ahead.z, 0, -ahead.x);
    const dogAt = landing.position.clone().addScaledVector(side, 46).addScaledVector(ahead, 8);
    dogAt.y = this.world.heightAt(dogAt.x, dogAt.z);
    this.life.placeDog(dogAt, landing.yaw - Math.PI / 2);
    this.life.command({ do: 'sit', at: dogAt });

    const eye = landing.position.clone();
    const tower = this.site('strand').lamp;
    this.camera.play((t, position, target) => {
      const k = smooth(t / 15.5);
      // In from the sea, low over the breakers, to just behind the figure on the sand.
      position.copy(eye).addScaledVector(ahead, lerp(-74, -5.4, k)).addScaledVector(side, lerp(-20, -0.9, k));
      position.y = lerp(3.2, eye.y + 1.9, smooth(k * 1.1)) + Math.sin(t * 0.9) * 0.45 * (1 - k);
      target.copy(eye).addScaledVector(ahead, lerp(20, 9, k));
      target.y = lerp(tower.y * 0.75, eye.y + 2.2, k);
      return lerp(44, 56, k);
    });
    yield* this.fade(0, 2.2);
    yield* this.speak('opening');
    const fire = this.world.sites.braziers[0].position;
    const toFire = Math.atan2(fire.x - p.position.x, fire.z - p.position.z);
    const aside = Math.atan2(Math.sin(landing.yaw - toFire), Math.cos(landing.yaw - toFire));
    // On an upright phone the fire would be out of the picture, so look its way, a little to one side.
    this.camera.yaw = innerWidth < innerHeight ? toFire + clamp(aside, -0.16, 0.16) : landing.yaw;
    this.camera.pitch = -0.08;
    this.camera.release(1.6);
    this.gesture('none', 0);
    this.cinematic(false);
    this.started = true;
    this.ui.hud(true);
    this.goal = this.world.sites.braziers[0].position;

    this.say('whistle');
    this.whistled = false;
    this.ui.hint('whistle');
    yield () => this.whistled;
    this.ui.hint(null);
    yield 1.3;
    this.life.command({ do: 'follow' });
    const near = this.state.dog.position;
    let waited = 0;
    yield () => near.distanceTo(p.position) < 5 || (waited += this.clock.dt) > 9;
    yield* this.speak('dog-found', 0.7);
    this.lead();
  }

  /* ---------------------------------------------------------------- 1: the Landing Light */

  private *strand(): Scene {
    this.ui.hint('move');
    const fire = this.world.sites.braziers[0].position;
    const p = this.state.player;
    if (this.goal !== fire) this.goal = fire;
    yield () => p.flame > 0 || fire.distanceTo(p.position) < 3;
    this.ui.hint(p.flame > 0 ? null : 'fire');
    yield () => p.flame > 0;
    this.ui.hint(null);
    yield* this.speak('first-flame', 0.7);
    this.goal = this.site('strand').position;
    this.lead();
    this.ui.hint('follow');
    const from = p.position.clone();
    let shown = 0;
    yield () => (shown += this.clock.dt) > 4 && (from.distanceTo(p.position) > 14 || shown > 20);
    this.ui.hint('shield');
    let held = 0;
    this.director.run(this.dropHint(() => (held += p.shield > 0.5 ? this.clock.dt : 0) > 0.8, 26, 'shield'));
    yield* this.door('strand', 'strand-door');
    yield* this.lightUp('strand', 'strand-lit');
    this.player.hasWing = true;
    yield* this.leapOff('strand', 'moor', 'first-glide');
  }

  /** Takes a hint away after a while, or once it has done its work, unless another has replaced it. */
  private *dropHint(until: () => boolean, seconds: number, hint: Hint): Scene {
    let t = 0;
    yield () => until() || (t += this.clock.dt) > seconds;
    if (this.ui.hintNow === hint) this.ui.hint(null);
  }

  /** Waits for the player to reach a door with a living flame and use it. */
  private *door(id: LightId, beat: BeatId | null): Scene {
    const site = this.site(id);
    const p = this.state.player;
    this.goal = site.position;
    let opened = false;
    const usable: Usable = {
      position: site.position, radius: 3.2, rank: 0,
      label: () => (p.flame > 0 ? `Light ${this.story.lightNames[id]}` : null),
      act: () => (opened = true),
    };
    this.usables.push(usable);
    let spoken = false;
    yield () => {
      if (site.position.distanceTo(p.position) < 9) {
        if (!spoken) {
          spoken = true;
          if (beat) this.say(beat);
        }
        if (p.flame <= 0) this.ui.hint('relight');
      }
      return opened;
    };
    this.ui.hint(null);
    this.usables.splice(this.usables.indexOf(usable), 1);
  }

  /** The reward: the lamp catches, the day wheels round, the weather breaks. */
  private *lightUp(id: LightId, beat: BeatId | null): Scene {
    const site = this.site(id);
    const index = LIGHT_IDS.indexOf(id);
    const light = this.state.lights[id];
    const p = this.state.player;
    this.cinematic(true);
    this.goal = null;
    this.gesture('kindle', 2);
    yield* this.fade(1, 0.8);

    this.player.place(site.position, site.yaw);
    p.position.copy(site.gallery.position);
    p.yaw = site.gallery.yaw;
    p.mode = 'still';
    p.flame = 1;
    this.gesture('lookout', 999);
    this.life.command({ do: 'sit', at: site.position, yaw: site.yaw + Math.PI });

    const next = LIGHT_IDS[index + 1];
    const facing = next ? this.site(next).lamp : v1.set(0, 40, 0);
    light.yaw = Math.atan2(facing.x - site.lamp.x, facing.z - site.lamp.z) + 1.9;
    light.pitch = -0.03;

    const start = light.yaw;
    const lamp = site.lamp;
    this.camera.play((t, position, target) => {
      // First the lamp from close by, then back and round while the hours run.
      const k = smooth((t - 3.1) / 10);
      const a = start + 0.75 - k * 2.5;
      const r = lerp(9.5, 78, k);
      position.set(lamp.x + Math.sin(a) * r, lamp.y + lerp(-1.6, 26, k), lamp.z + Math.cos(a) * r);
      target.set(lamp.x, lamp.y - lerp(0, 7, k), lamp.z);
      return lerp(42, 60, k);
    });
    this.post.fade = 1;
    yield 0.25;
    yield* this.fade(0, 0.7);
    yield 0.5;

    this.ctx.events.emit('light:lit', { id, index, position: lamp });
    this.state.lit = index + 1;
    this.ui.setLit(this.state.lit);
    this.camera.shake = 0.5;
    const bright = this.camera.calm ? 0.25 : 1.1;
    this.post.flash = bright;
    yield* tween(1.5, this.clock, (k) => {
      light.lit = k;
      light.beam = k * 1.25;
      this.post.flash = bright * (1 - k);
    });

    if (beat && index === 0) this.say(beat);
    // The hours run while the beam goes round.
    yield* tween(9.5, this.clock, (k) => {
      this.weather.advance(this.state.lit, k);
      light.yaw = start - k * Math.PI * 2.25;
      light.beam = lerp(1.25, 1, k);
    });
    this.save();
    yield 0.8;

    const from = this.camera.camera.position.clone();
    const angle = Math.atan2(from.x - lamp.x, from.z - lamp.z);
    const radius = Math.hypot(from.x - lamp.x, from.z - lamp.z);
    const height = from.y;
    this.camera.play((t, position, target) => {
      const a = angle - t * 0.035;
      position.set(lamp.x + Math.sin(a) * radius, height, lamp.z + Math.cos(a) * radius);
      target.set(lamp.x, lamp.y - 7, lamp.z);
      return 60;
    });
    yield* this.read(this.story.keeperCards[id], 'paper');
    yield* this.read(this.story.watchCards[index], 'book');
    // From the second light on, what the player says is an answer to what they have just read.
    if (beat && index > 0) yield* this.speak(beat);
    if (index < 4) this.ui.chartToast();
  }

  /** Aim the beam by hand until it finds the next light, then jump. */
  private *leapOff(id: LightId, nextId: LightId, beat: BeatId | null): Scene {
    const site = this.site(id);
    const next = this.site(nextId);
    const light = this.state.lights[id];
    const p = this.state.player;
    const bearing = Math.atan2(next.lamp.x - site.lamp.x, next.lamp.z - site.lamp.z);
    const pitchTo = Math.atan2(next.lamp.y - site.lamp.y, Math.hypot(next.lamp.x - site.lamp.x, next.lamp.z - site.lamp.z));
    this.weather.eye.copy(next.position);

    yield* this.fade(1, 0.45);
    this.beginAim(site, bearing + 1.15, -0.05);
    yield 0.15;
    yield* this.fade(0, 0.7);
    this.ui.hint('aim');

    let held = 0;
    let looked = 0;
    yield () => {
      const dt = this.clock.dt;
      looked += dt;
      const off = Math.hypot(angleTo(light.yaw, bearing), (light.pitch - pitchTo) * 0.6);
      held = off < 0.075 ? held + dt : Math.max(0, held - dt * 2);
      this.catching(held / 1.2);
      // A slow tide in the hand, for anyone who has not found it after a while.
      if (looked > 22 && this.aim) {
        this.aim.wantYaw += angleTo(this.aim.wantYaw, bearing) * dt * 0.5;
        this.aim.wantPitch += (pitchTo - this.aim.wantPitch) * dt * 0.5;
      }
      return held >= 1.2;
    };
    this.catching(0);
    this.ui.hint(null);
    this.ctx.events.emit('beam:caught', { index: LIGHT_IDS.indexOf(id) });
    if (this.aim) Object.assign(this.aim, { wantYaw: bearing, wantPitch: pitchTo });
    this.locked.add(id);
    // Look down the beam at what it found.
    const from = site.lamp.clone();
    const dir = next.lamp.clone().sub(from).normalize();
    const reach = from.distanceTo(next.lamp);
    // High enough to clear whatever stands between: the mountain, on the way to the fourth.
    const end = from.clone().addScaledVector(dir, reach * 0.42);
    let climb = 13;
    for (let i = 1; i < 40; i++) {
      const s = i / 40;
      const x = lerp(end.x, next.lamp.x, s);
      const z = lerp(end.z, next.lamp.z, s);
      const over = this.world.heightAt(x, z) + 10;
      climb = Math.max(climb, (over - next.lamp.y * s) / (1 - s) - end.y);
      const k = s;
      const at = lerp(-7, reach * 0.42, k);
      const ground = this.world.heightAt(from.x + dir.x * at, from.z + dir.z * at) + 12;
      if (k > 0.2) climb = Math.max(climb, (ground - from.y - dir.y * at) / Math.sin((k * Math.PI) / 2));
    }
    this.camera.play((t, position, target) => {
      const k = smooth(t / 3.4);
      position.copy(from).addScaledVector(dir, lerp(-7, reach * 0.42, k));
      position.y += lerp(3, climb, Math.sin((k * Math.PI) / 2));
      target.copy(next.lamp);
      return lerp(58, 40, k);
    }, 0.9);
    yield 4.6;
    this.endAim();

    // To the fourth light the way is round the mountain, on the rising winds.
    const first = nextId === 'tide' ? this.risers.items[0].base : next.lamp;
    const way = Math.atan2(first.x - site.lamp.x, first.z - site.lamp.z);
    p.position.copy(site.gallery.position);
    p.yaw = way;
    // To one side of the lamp room, which would otherwise stand between the camera and the keeper.
    const edge = this.galleryAt(site, way + 1.3);
    p.position.copy(edge);
    const back = v1.set(-Math.sin(way), 0, -Math.cos(way)).clone();
    const aside = new THREE.Vector3(Math.cos(way), 0, -Math.sin(way));
    this.camera.play((t, position, target) => {
      position.copy(edge).addScaledVector(back, 5.6).addScaledVector(aside, 0.7);
      position.y += 2.6 + Math.sin(t * 0.7) * 0.05;
      target.copy(edge).addScaledVector(back, -14);
      target.y += 0.2;
      return 58;
    }, 1.8);
    yield 1.5;
    this.life.command({ do: 'ride' });
    this.ui.hint('leap');
    this.input.clear();
    yield () => this.input.take('jump') || this.input.take('confirm') || this.input.take('use');
    this.ui.hint(null);
    this.gesture('none', 0);
    this.cinematic(false);
    this.camera.yaw = way;
    this.camera.pitch = -0.2;
    p.position.y += 1.1;
    this.player.leap(way, 15);
    this.camera.release(1.1);
    if (beat) this.say(beat);
    const hint = nextId === 'tide' ? 'rise' : 'glide';
    this.ui.hint(hint);
    this.locked.delete(id);
    this.director.run(this.dropHint(() => p.mode !== 'glide', 12, hint));
    this.director.run(this.dogLands());
  }

  /** Whenever a glide ends, Bosun hops out and takes up where he left off. */
  private *dogLands(): Scene {
    yield 0.5;
    yield () => this.state.player.mode !== 'glide';
    this.life.command({ do: 'follow' });
    yield 1.6;
    if (!this.busy && this.goal) this.lead();
  }

  private galleryAt(site: LighthouseSite, yaw: number): THREE.Vector3 {
    const g = site.gallery.position;
    const r = Math.max(1.5, Math.hypot(g.x - site.lamp.x, g.z - site.lamp.z));
    return new THREE.Vector3(site.lamp.x + Math.sin(yaw) * r, g.y, site.lamp.z + Math.cos(yaw) * r);
  }

  private beginAim(site: LighthouseSite, yaw: number, pitch: number): void {
    this.aim = { site, yaw, pitch, wantYaw: yaw, wantPitch: pitch };
    this.locked.add(site.id);
    this.input.captureMouse = true;
    this.input.clear();
    this.gesture('turn', 999);
    const { lamp } = site;
    this.camera.play((_, position, target) => {
      const a = this.aim ?? { yaw, pitch };
      const s = Math.sin(a.yaw);
      const c = Math.cos(a.yaw);
      // Behind and to the right of the lantern room, so its roof does not hide what the beam finds.
      position.set(lamp.x - s * 11 - c * 4.2, lamp.y + 5, lamp.z - c * 11 + s * 4.2);
      target.set(lamp.x + s * 40, lamp.y + 3 + Math.sin(a.pitch) * 30, lamp.z + c * 40);
      return 58;
    });
  }

  private endAim(): void {
    this.aim = null;
    this.input.captureMouse = false;
  }

  private updateAim(dt: number): void {
    const a = this.aim;
    if (!a) return;
    a.wantYaw += this.input.look.x * 0.8 - this.input.move.x * 0.75 * dt;
    a.wantPitch = clamp(a.wantPitch + this.input.look.y * 0.5 + this.input.move.y * 0.25 * dt, -0.32, 0.3);
    a.yaw = damp(a.yaw, a.wantYaw, 3.4, dt);
    a.pitch = damp(a.pitch, a.wantPitch, 3.4, dt);
    const light = this.state.lights[a.site.id];
    light.yaw = a.yaw;
    light.pitch = a.pitch;
    light.beam = damp(light.beam, 1.6, 2, dt);
    const p = this.state.player;
    p.position.copy(this.galleryAt(a.site, a.yaw + 0.5));
    p.yaw = a.yaw;

    // Whatever the beam crosses is remembered: finds start to glint.
    const lamp = a.site.lamp;
    this.world.sites.pages.forEach((spot, i) => {
      if (!this.pageGlints[i] || this.pagesFound.has(this.story.pages[i].id)) return;
      const yaw = Math.atan2(spot.position.x - lamp.x, spot.position.z - lamp.z);
      if (Math.abs(angleTo(a.yaw, yaw)) < 0.07 && this.pageGlints[i].target < 1) {
        this.pageGlints[i].target = 1;
        this.ui.toast('The beam has found something');
      }
    });
  }

  /* ---------------------------------------------------------------- 2: the Blind Light */

  private *moor(): Scene {
    const site = this.site('moor');
    const p = this.state.player;
    this.goal = site.position;
    this.weather.eye.copy(site.position);
    this.lead();
    yield () => !this.busy && site.position.distanceTo(p.position) < 11 && p.grounded;
    yield* this.speak('moor-door', 0.8);

    const { shards } = this.world.sites;
    this.ui.hint('shards');
    this.director.run(this.dropHint(() => this.dug.size > 1, 14, 'shards'));
    for (let i = 0; i < 3; i++) {
      // Nearest first, so the walk never doubles back for nothing.
      const left = shards.filter((s) => !this.dug.has(s));
      left.sort((a, b) => a.position.distanceTo(p.position) - b.position.distanceTo(p.position));
      const spot = left[0];
      this.dug.add(spot);
      yield* this.digUp(spot.position, i);
    }
    this.ui.hint('carry');
    this.director.run(this.dropHint(() => this.busy, 9, 'carry'));
    yield* this.door('moor', null);
    yield* this.lightUp('moor', 'moor-lit');
    yield* this.leapOff('moor', 'cliff', null);
  }

  private dug = new Set<unknown>();

  private *digUp(at: THREE.Vector3, index: number): Scene {
    const p = this.state.player;
    this.goal = at;
    this.lead();
    yield () => !this.busy && at.distanceTo(p.position) < 14 && p.grounded;
    let dug = false;
    const off = this.ctx.events.on('dog:dig', () => (dug = true));
    this.leading = false;
    this.life.command({ do: 'dig', at });
    let t = 0;
    yield () => dug || (t += this.clock.dt) > 14;
    off();

    const ground = this.world.heightAt(at.x, at.z);
    this.shard.position.set(at.x, ground, at.z);
    this.shard.visible = true;
    const glint = this.glints.add(v1.set(at.x, ground + 0.95, at.z), 1);
    this.life.command({ do: 'sit' });
    let taken = false;
    const usable: Usable = {
      position: at, radius: 2.6, rank: 0, label: () => 'Take the piece of lens', act: () => (taken = true),
    };
    this.usables.push(usable);
    let rise = 0;
    yield () => {
      rise = Math.min(1, rise + this.clock.dt / 0.9);
      this.shard.position.y = ground + smooth(rise) * 0.95 + Math.sin(this.state.time * 2) * 0.05;
      this.shard.rotation.y += this.clock.dt * 1.4;
      return taken;
    };
    this.usables.splice(this.usables.indexOf(usable), 1);
    this.shard.visible = false;
    glint.target = 0;
    this.gesture('kindle', 0.7);
    this.ctx.events.emit('shard:found', { index, position: at });
    this.life.command({ do: 'follow' });
    yield* this.speak((['shard-1', 'shard-2', 'shard-3'] as const)[index], 0.7);
  }

  /* ---------------------------------------------------------------- 3: the Norwegian's Light */

  private *cliff(): Scene {
    const { launch } = this.world.sites;
    const site = this.site('cliff');
    const p = this.state.player;
    this.weather.eye.copy(launch.position);
    this.goal = launch.position;
    this.lead();
    yield () => !this.busy && launch.position.distanceTo(p.position) < 14 && p.grounded;
    this.say('cliff-launch');
    this.respawn = launch.position;
    this.ui.hint('launch');
    let told = 0;
    yield () => (told += this.clock.dt) > 9 || p.mode === 'glide';
    this.ui.hint(null);
    // The only way over is through the air, so until then Bosun leads back to the edge.
    this.director.run(this.leadToEdge(site));
    yield* this.door('cliff', 'cliff-door');
    this.respawn = null;
    yield* this.lightUp('cliff', 'cliff-lit');
    yield* this.leapOff('cliff', 'tide', null);
  }

  private *leadToEdge(site: LighthouseSite): Scene {
    const p = this.state.player.position;
    yield 0;
    yield () => {
      const across = Math.hypot(site.base.x - p.x, site.base.z - p.z) < 32;
      if (this.state.lit < 3) this.goal = across ? site.position : this.world.sites.launch.position;
      return this.state.lit >= 3 || (this.busy && this.state.cinematic && across);
    };
  }

  /* ---------------------------------------------------------------- 4: the Glass Light */

  private *tideLight(): Scene {
    const { chimes } = this.world.sites;
    const p = this.state.player;
    const centre = chimes.reduce((sum, c) => sum.add(c.position), new THREE.Vector3()).multiplyScalar(1 / chimes.length);
    centre.y = this.world.heightAt(centre.x, centre.z);
    this.weather.eye.copy(this.site('tide').position);
    this.goal = centre;
    this.lead();
    yield () => !this.busy && centre.distanceTo(p.position) < 16 && p.grounded;
    this.leading = false;
    this.life.command({ do: 'sit', at: centre });
    this.say('chimes-found');
    // From behind and above, so that all four stones are in the picture when they sing.
    const isle = this.site('tide').lamp;
    const out = new THREE.Vector3(isle.x - centre.x, 0, isle.z - centre.z).normalize();
    this.cinematic(true);
    this.camera.play((t, position, target) => {
      position.copy(centre).addScaledVector(out, -15 + t * 0.25);
      position.y = Math.max(centre.y + 6.4, this.world.heightAt(position.x, position.z) + 3);
      target.copy(centre).addScaledVector(out, 3).setY(centre.y + 1.6);
      return 58;
    }, 1.6);
    yield 2;
    yield* this.sing();
    this.camera.yaw = Math.atan2(out.x, out.z);
    this.camera.pitch = -0.2;
    this.camera.release(1.4);
    this.cinematic(false);
    yield* this.ringStones();
    yield* this.turnTide(centre);
    this.goal = this.site('tide').position;
    this.lead();
    yield* this.door('tide', 'tide-door');
    yield* this.lightUp('tide', 'tide-lit');
    yield* this.leapOff('tide', 'summit', null);
  }

  /** The island hums the four notes, and each stone glows as it sounds. */
  private *sing(): Scene {
    this.chimeSong = true;
    for (const stone of this.tune) {
      this.chimeGlow[stone] = 1;
      this.audio.playChime(stone, this.world.sites.chimes[stone].top);
      yield 0.85;
    }
    yield 0.3;
    this.chimeSong = false;
  }

  private *ringStones(): Scene {
    const { chimes } = this.world.sites;
    const p = this.state.player;
    let step = 0;
    let wrong = false;
    let quiet = 0;
    const usables = chimes.map((stone, i): Usable => ({
      position: stone.position, radius: 2.5, rank: 0,
      label: () => (this.chimeSong ? null : 'Ring the stone'),
      act: () => {
        const correct = this.tune[step] === i;
        quiet = 0;
        this.chimeGlow[i] = 1;
        this.gesture('ring', 0.6);
        this.audio.playChime(i, stone.top);
        this.ctx.events.emit('chime:rung', { index: i, position: stone.top, correct });
        if (correct) step += 1;
        // A wrong stone may still be the first of a new try.
        else {
          wrong = step > 0;
          step = this.tune[0] === i ? 1 : 0;
          if (!wrong && step === 0) wrong = true;
        }
      },
    }));
    this.usables.push(...usables);
    this.ui.hint('chimes');
    while (step < 4) {
      yield () => {
        quiet += this.clock.dt;
        return step >= 4 || wrong || (quiet > 14 && chimes[0].position.distanceTo(p.position) < 25);
      };
      if (step >= 4) break;
      if (wrong) this.say('chimes-wrong');
      wrong = false;
      quiet = 0;
      yield 1.3;
      if (step < 4) yield* this.sing();
    }
    this.ui.hint(null);
    usables.forEach((u) => this.usables.splice(this.usables.indexOf(u), 1));
  }

  private *turnTide(centre: THREE.Vector3): Scene {
    yield 1.1;
    this.cinematic(true);
    const to = this.site('tide').base;
    const along = to.clone().sub(centre).setY(0).normalize();
    const side = new THREE.Vector3(along.z, 0, -along.x);
    this.state.player.yaw = Math.atan2(along.x, along.z);
    this.gesture('lookout', 999);
    this.ctx.events.emit('tide:turned', { position: centre });
    this.camera.play((t, position, target) => {
      const k = smooth(t / 13);
      position.copy(centre).addScaledVector(along, lerp(-13, 34, k)).addScaledVector(side, lerp(5, 15, k));
      position.y = lerp(centre.y + 3.6, 13, k);
      target.copy(centre).lerp(to, lerp(0.35, 0.8, k));
      target.y = 1;
      return 58;
    }, 1.5);
    yield 1.2;
    this.say('tide-turned');
    const from = this.state.tide;
    yield* tween(11, this.clock, (k) => {
      this.state.tide = lerp(from, -4, k);
      for (let i = 0; i < 4; i++) this.chimeGlow[i] = Math.max(this.chimeGlow[i], 0.6);
    });
    yield 0.6;
    this.gesture('none', 0);
    this.camera.behindPlayer();
    this.camera.release(1.6);
    this.cinematic(false);
  }

  /* ---------------------------------------------------------------- 5: the Singing Light */

  private *summit(): Scene {
    const site = this.site('summit');
    const p = this.state.player;
    this.weather.eye.copy(site.position);
    this.goal = site.position;
    this.lead();
    this.director.run(this.nightFalls());
    yield () => !this.busy && p.grounded && p.position.y > lerp(0, site.base.y, 0.45);
    this.say('summit-climb');
    yield* this.door('summit', 'summit-door');
    yield* this.gather();
    yield* this.lightUp('summit', null);
    yield* this.finale();
  }

  /** Dusk turns to night over the climb, not by the clock. */
  private *nightFalls(): Scene {
    const site = this.site('summit');
    const p = this.state.player.position;
    const start = Math.max(60, site.position.distanceTo(p));
    let k = 0;
    yield () => {
      const near = 1 - clamp((site.position.distanceTo(p) - 12) / start);
      k = Math.max(k, damp(k, near, 0.5, this.clock.dt));
      if (this.state.lit === 4) this.weather.day = lerp(DAY[4], 0.93, k);
      return this.state.lit > 4;
    };
  }

  /** Turn the great lens to each of the four lights and hold it there until its beam comes in. */
  private *gather(): Scene {
    const site = this.site('summit');
    this.cinematic(true);
    this.gesture('kindle', 1);
    yield* this.fade(1, 0.8);
    this.state.player.mode = 'still';
    this.life.command({ do: 'sit', at: site.position });
    const others = LIGHT_IDS.slice(0, 4).map((id) => this.site(id));
    const bearings = others.map((o) => Math.atan2(o.lamp.x - site.lamp.x, o.lamp.z - site.lamp.z));
    this.beginAim(site, bearings[0] + 0.9, -0.12);
    this.state.lights.summit.lit = 0.12;
    yield 0.2;
    yield* this.fade(0, 0.8);
    this.say('summit-gather');
    this.ui.hint('gather');
    const caught = [false, false, false, false];
    let held = 0;
    let at = -1;
    let idle = 0;
    while (caught.includes(false)) {
      yield () => {
        const { dt } = this.clock;
        const yaw = this.aim!.yaw;
        const found = bearings.findIndex((b, i) => !caught[i] && Math.abs(angleTo(yaw, b)) < 0.1);
        idle += dt;
        if (idle > 20) {
          const i = caught.indexOf(false);
          this.aim!.wantYaw += angleTo(this.aim!.wantYaw, bearings[i]) * dt * 0.5;
        }
        held = found >= 0 && found === at ? held + dt : Math.max(0, held - dt * 3);
        at = found;
        // The beam leans towards the lens while it is being called.
        if (found >= 0) this.pointAtSummit(LIGHT_IDS[found], dt, 2.5);
        this.catching(held / 1.1);
        return held >= 1.1;
      };
      caught[at] = true;
      this.locked.add(LIGHT_IDS[at]);
      const n = caught.filter(Boolean).length;
      this.ctx.events.emit('beam:caught', { index: at });
      this.camera.shake = 0.35;
      this.post.flash = this.camera.calm ? 0.1 : 0.35;
      this.state.lights.summit.lit = 0.12 + n * 0.1;
      held = 0;
      idle = 0;
    }
    this.catching(0);
    this.ui.hint(null);
    yield 0.7;
    this.endAim();
  }

  private catching(k: number): void {
    this.state.catching = clamp(k);
    this.ui.catching(k);
  }

  private pointAtSummit(id: LightId, dt: number, rate: number): void {
    const from = this.site(id).lamp;
    const to = this.site('summit').lamp;
    const l = this.state.lights[id];
    l.yaw = dampAngle(l.yaw, Math.atan2(to.x - from.x, to.z - from.z), rate, dt);
    l.pitch = damp(l.pitch, Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z)), rate, dt);
  }

  private *finale(): Scene {
    const site = this.site('summit');
    const { lamp } = site;
    this.heardGap = this.heardHome = false;
    this.ctx.events.emit('finale:start', {});
    this.ctx.events.emit('ending:round', {});
    this.ui.quiet(true);
    this.locked.add('summit');
    this.director.run(
      tween(16, this.clock, (k) => {
        this.state.finale = k;
        this.state.lights.summit.pitch = lerp(this.state.lights.summit.pitch, Math.PI / 2, k * 0.2);
        this.state.lights.summit.beam = lerp(1, 1.8, k);
      }),
    );

    // The round plays; the camera goes to see who is listening.
    const shots = this.finaleShots(site);
    let i = 0;
    let t = 0;
    let total = 0;
    this.camera.play(shots[0]);
    yield () => {
      t += this.clock.dt;
      total += this.clock.dt;
      if (t > 9.5 && i < shots.length - 1) {
        t = 0;
        this.camera.play(shots[++i], 0);
      }
      return this.heardGap || total > 62;
    };

    // Silence. Nobody on the island but you knows what goes here.
    const p = this.state.player;
    this.lookOut(site, Math.atan2(this.site('strand').lamp.x - lamp.x, this.site('strand').lamp.z - lamp.z));
    // Up close the great lamp would burn them out.
    this.state.lights.summit.beam = 0.7;
    this.camera.play(this.overShoulder(site, 6.4, 4.4, 16));
    this.whistled = false;
    this.whistleRest = 0;
    this.input.clear();
    this.ui.hint('gap');
    let silent = 0;
    let said = false;
    yield () => {
      silent += this.clock.dt;
      if (silent > 4 && !said) {
        said = true;
        this.say('gap');
      }
      if (this.input.take('whistle') || this.input.take('confirm') || this.input.take('use')) this.whistle();
      return this.whistled;
    };
    this.ui.hint(null);
    this.ui.say([]);
    let wait = 0;
    yield () => this.heardHome || (wait += this.clock.dt) > 9;

    this.ctx.events.emit('finale:sunrise', {});
    this.life.command({ do: 'howl' });
    let home = 0;
    this.heardAnswer = false;
    this.director.run(tween(80, this.clock, () => (home += this.clock.dt)));
    const sun = () => this.world.sky.sunDirection;
    this.camera.play((time, position, target) => {
      const k = smooth(time / 24);
      const a = Math.atan2(sun().x, sun().z);
      const r = lerp(11, 42, k);
      position.set(lamp.x - Math.sin(a + 0.35) * r, lamp.y + lerp(1.5, 9, k), lamp.z - Math.cos(a + 0.35) * r);
      target.set(lamp.x + Math.sin(a) * 60, lamp.y - lerp(4, 10, k), lamp.z + Math.cos(a) * 60);
      return lerp(50, 58, k);
    }, 3);
    this.director.run(
      tween(26, this.clock, (k) => {
        this.weather.day = lerp(DAY[5], 1.275, k);
        this.state.finale = lerp(1, 0.25, smoothstep(0.35, 1, k));
      }),
    );
    yield 3;
    yield* this.speak('sunrise');
    // The full tune plays out over the island waking up, all the way down to the water.
    this.camera.play((time, position, target) => {
      const k = smooth(time / 20);
      const a = Math.atan2(sun().x, sun().z);
      const r = lerp(60, 330, k);
      position.set(lamp.x + Math.sin(a + 0.25) * r, lerp(lamp.y + 12, 26, k), lamp.z + Math.cos(a + 0.25) * r);
      target.set(position.x + Math.sin(a) * 100, position.y - lerp(22, 3, k), position.z + Math.cos(a) * 100);
      return 58;
    });
    yield () => home > 34;
    // Back up to the two of them, watching it.
    this.lookOut(site, Math.atan2(sun().x, sun().z));
    this.camera.play(this.overShoulder(site, 9, 4.6, 34));
    yield () => home > 49;
    yield* this.speak('after');
    // Far off, very small, somebody whistles from a gate. That is when the last line is written.
    yield () => this.heardAnswer || home > 78;
    yield 2.6;
    yield* this.read(this.story.lastCard, 'book');

    this.finished = true;
    this.weather.day = 0.275;
    this.save();
    const done = this.ui.ending({
      lines: this.story.ending, found: this.pagesFound.size, seconds: this.seconds, seed: this.ctx.seed,
      link: shareLink(this.ctx.seed),
      saveChart: () => saveChart(this.drawChart(), this.ctx.seed),
    });
    yield done;
    this.ui.quiet(false);
    this.state.finale = 0;
    this.locked.clear();
    this.state.lights.summit.pitch = -0.03;
    p.mode = 'walk';
    this.gesture('none', 0);
    this.player.place(site.position, site.yaw + Math.PI);
    this.life.placeDog(v1.copy(site.position).add(v2.set(1.4, 0, 0)), site.yaw);
    this.life.command({ do: 'follow' });
    this.camera.behindPlayer();
    this.camera.release(0);
    this.cinematic(false);
    this.onFinished();
  }

  /** Keeper and dog side by side on the gallery, clear of the lamp room, facing `yaw`. */
  private lookOut(site: LighthouseSite, yaw: number): void {
    const p = this.state.player;
    p.position.copy(this.galleryAt(site, yaw + LOOKOUT_SIDE));
    p.yaw = yaw;
    this.gesture('lookout', 999);
    const at = this.galleryAt(site, yaw + LOOKOUT_SIDE - 0.62);
    this.life.placeDog(at, yaw);
    this.life.command({ do: 'sit', at, yaw });
  }

  /** Behind the two of them, on the outer side so the lamp only warms the edge of the picture. */
  private overShoulder(site: LighthouseSite, from: number, to: number, seconds: number): Shot {
    const p = this.state.player;
    const s = Math.sin(p.yaw);
    const c = Math.cos(p.yaw);
    const out = v1.set(p.position.x - site.lamp.x, 0, p.position.z - site.lamp.z).normalize().clone();
    return (time, position, target) => {
      // An upright screen has no room to one side, so there the two of them stand near the middle.
      const upright = this.camera.camera.aspect < 1;
      const d = lerp(from, to, smooth(time / seconds)) * (upright ? 1.25 : 1);
      position.set(p.position.x - s * d, p.position.y + 1.75, p.position.z - c * d).addScaledVector(out, upright ? 0.55 : 1.5);
      target.set(p.position.x + s * 8, p.position.y + 1.9, p.position.z + c * 8).addScaledVector(out, upright ? 0.3 : 1.1);
      return 50;
    };
  }

  private get whales(): { first?: THREE.Vector3; breach(i?: number, yaw?: number): void } | undefined {
    return (this.life as Partial<ReturnType<typeof createLife>>).internals?.wild.whales;
  }

  private finaleShots(site: LighthouseSite): Shot[] {
    const { lamp } = site;
    const strand = this.site('strand').lamp;
    const tide = this.site('tide').lamp;
    const cliff = this.site('cliff').lamp;
    const toward = (a: THREE.Vector3, k: number, up: number, out: THREE.Vector3) => out.lerpVectors(a, lamp, k).setY(lerp(a.y, lamp.y, k) + up);
    const round = (radius: number, up: number, start: number, speed: number, look: number): Shot => (t, position, target) => {
      const a = start + t * speed;
      position.set(lamp.x + Math.sin(a) * radius, lamp.y + up, lamp.z + Math.cos(a) * radius);
      target.set(lamp.x, lamp.y + look, lamp.z);
      return 62;
    };
    const whale = new THREE.Vector3();
    let leapt = false;
    const seaward = Math.atan2(strand.x - lamp.x, strand.z - lamp.z);
    return [
      // Along the first beam, up to the lens.
      (t, position, target) => {
        toward(strand, smooth(t / 12) * 0.72, 9, position);
        target.copy(lamp);
        return 52;
      },
      // From the water, the whole island under the lights.
      (t, position, target) => {
        const a = seaward - 0.45 + t * 0.018;
        position.set(Math.sin(a) * 690, 7 + t * 0.5, Math.cos(a) * 690);
        target.set(lamp.x, lamp.y + 60, lamp.z);
        return 50;
      },
      // From out at sea, a whale answers with the island behind it.
      (t, position, target) => {
        if (!whale.lengthSq()) {
          const first = this.whales?.first;
          if (first) whale.copy(first);
          else whale.set(Math.sin(cliff.x) * 460, 0, Math.cos(cliff.z) * 460);
        }
        if (t > 1 && !leapt) {
          leapt = true;
          // Leaping across the view and a little away, his dark back to us.
          this.whales?.breach(0, Math.atan2(whale.x, whale.z) - Math.PI / 2 - 0.1);
        }
        // Low on the water and close: near enough to look up at him.
        const r = Math.hypot(whale.x, whale.z);
        const a = Math.atan2(whale.x, whale.z) + (15 + t * 0.9) / r;
        position.set(Math.sin(a) * (r + 30), 2.4 + t * 0.16, Math.cos(a) * (r + 30));
        target.copy(whale).setY(9);
        return 56;
      },
      round(46, -7, seaward + 2, 0.05, 7),
      (t, position, target) => {
        toward(tide, 0.05 + t * 0.012, 16, position);
        target.copy(lamp).setY(lamp.y + 40);
        return 56;
      },
      round(150, 48, seaward - 1, 0.04, -6),
      round(40, -5, seaward + 0.6, -0.06, 8),
    ];
  }

  /* ---------------------------------------------------------------- every frame */

  /** Seconds before the next piece of the band behind the title is made. They are not in the first picture, so the loading screen does not wait for them. */
  private seating = 0;
  private seatBand(dt: number): void {
    const { cottage } = this.world.sites;
    if (!this.state.title || !cottage) this.seating = 0;
    if (!this.seating || (this.seating -= dt) > 0) return;
    if (this.life.readySession?.() === false) this.seating = 0.2;
    else {
      this.seating = 0;
      this.life.session?.(cottage!, true);
    }
  }

  update(dt: number): void {
    this.seatBand(dt);
    this.clock.dt = dt;
    const s = this.state;
    const p = s.player;
    s.time += dt;
    if (this.started) this.seconds += dt;
    this.whistleRest -= dt;

    this.weather.update(dt);
    this.updateAim(dt);
    if (this.started && !this.busy && !this.sport?.active && this.input.take('whistle')) this.whistle();
    this.updatePastimes(dt);
    if (!this.abroad) {
      this.updateCurrach(dt);
      this.updateSession(dt);
      this.updateRisers(dt);
    }
    this.showGoal(dt);
    const playing = !!this.sport?.active;
    if (p.mode !== 'still' && !playing) this.player.update(dt, this.input, this.camera.yaw);
    if (!playing) this.updateUse();
    this.updateFlame(dt);
    this.updateLights(dt);
    this.updateGlow(dt);
    if (!playing && !this.abroad && !this.state.grave) this.asides.update(dt);
    // Not on a gallery either: the leap that follows needs a clear view.
    this.places.update(dt, p.position, this.started && this.post.fade < 0.5 && !this.busy && !playing && p.mode !== 'glide' && p.position.y < this.world.heightAt(p.position.x, p.position.z) + 5 && !this.ui.speaking && !this.state.grave);
    this.watchAnimals(dt);
    this.ui.afloat(!!this.state.player.boat);
    this.teachWalking(dt);
    this.watchLost(dt);
    this.checkSea();
    this.watchGlides();
    this.director.update(dt);
    // One the scene had no use for is not kept for when it ends.
    if (this.busy || this.ui.reading) this.input.take('use');

    if (this.gestureLeft > 0) {
      this.gestureLeft -= dt;
      if (this.gestureLeft <= 0) p.gesture = 'none';
    }
    this.ui.setFlame(p.flame, p.shield, s.gust * (1 - s.shelter), p.flame > 0 || this.flameWasOut);
  }

  drawGlints(dt: number, pixelHeight: number): void {
    this.glints.update(dt, pixelHeight);
    this.kick.update(pixelHeight);
  }

  private snap = { wait: 3, left: 0, gone: 0, look: 0, told: new Set<SightKind>(), kind: null as SightKind | null };

  /** Points out an animal in clear view that has no picture yet. */
  private watchAnimals(dt: number): void {
    const s = this.snap;
    const { ui, state } = this;
    if (ui.hintNow === 'snap' && ((s.left -= dt) <= 0 || this.busy || ui.promptNow)) ui.hint(null);
    if (ui.hintNow === 'snap' && (s.look -= dt) <= 0) {
      // Nothing is offered once there is nothing left to photograph, and it may be pointed out another time.
      s.look = 0.4;
      const still = this.album.focus(this.ctx.camera);
      s.gone = still && !still.far && s.kind === still.kind ? 0 : s.gone + 1;
      if (s.gone > 2) {
        ui.hint(null);
        if (s.kind) s.told.delete(s.kind);
        s.wait = 8;
      }
    }
    if ((s.wait -= dt) > 0) return;
    s.wait = 0.5;
    if (!this.started || this.busy || this.sport?.active || state.lit < 1 || ui.hintNow || this.feet.went < 2.2 || ui.promptNow || ui.speaking || state.player.mode !== 'walk') return;
    const seen = this.album.focus(this.ctx.camera);
    if (!seen || seen.far || seen.kind === 'dog' || this.album.shots[seen.kind] || s.told.has(seen.kind)) return;
    s.told.add((s.kind = seen.kind));
    s.left = 7;
    s.gone = 0;
    s.wait = 25;
    ui.hint('snap');
  }

  /** What the camera should turn to when it is raised, if the player was just told of an animal. */
  takeSubject(): THREE.Vector3 | null {
    if (this.ui.hintNow !== 'snap') return null;
    this.ui.hint(null);
    return this.album.focus(this.ctx.camera) ? this.album.subject : null;
  }

  private feet = { stood: 0, went: 0, ran: 0, left: 9 };

  /** Says how to walk, and stays until she has. Then, on a long road, how to run. */
  private teachWalking(dt: number): void {
    const f = this.feet;
    const { ui, input, state } = this;
    if (f.went > 2.2 && (f.ran > 1.2 || f.left <= 0)) return;
    if (ui.hintNow === 'move') f.went = 9;
    const can = this.started && !this.busy && !this.sport?.active && state.player.mode === 'walk' && !state.player.boat && !state.player.riding && this.post.fade < 0.3;
    const on = ui.hintNow === 'walk' || ui.hintNow === 'faster';
    if (!can) {
      if (on) ui.hint(null);
      return;
    }
    const push = Math.min(1, Math.hypot(input.move.x, input.move.y));
    f.went += push * dt;
    if (push > 0.3 && input.run) f.ran += dt;
    if (f.went <= 2.2) {
      f.stood += dt;
      if (f.stood > (state.weekDay ? 5 : 1) && (!ui.hintNow || ui.hintNow === 'snap') && !ui.promptNow) ui.hint('walk');
      return;
    }
    if (ui.hintNow === 'walk') ui.hint(null);
    const goal = this.goal;
    const far = !!goal && Math.hypot(goal.x - state.player.position.x, goal.z - state.player.position.z) > 60;
    if (far && !ui.hintNow && !ui.promptNow && f.ran <= 1.2) ui.hint('faster');
    if (ui.hintNow === 'faster' && ((f.left -= dt) <= 0 || f.ran > 1.2)) ui.hint(null);
  }

  private lost = { goal: null as THREE.Vector3 | null, best: 0, seconds: 0, told: 0 };

  /** A minute and a quarter without getting any nearer: remind the player who knows the way. */
  private watchLost(dt: number): void {
    const l = this.lost;
    const goal = this.goal;
    if (this.ui.hintNow === 'lost' && ((l.seconds += dt) > 10 || this.busy || !goal)) {
      this.ui.hint(null);
      l.seconds = 0;
    }
    if (!goal || !this.started || this.busy || this.ui.hintNow || this.state.player.boat || this.state.inside) return;
    const away = Math.hypot(goal.x - this.state.player.position.x, goal.z - this.state.player.position.z);
    if (goal !== l.goal) this.lost = { goal, best: away, seconds: 0, told: 0 };
    else if (away < l.best - 8 || away < 14) {
      l.best = Math.min(l.best, away);
      l.seconds = 0;
    } else if ((l.seconds += dt) > 75 && l.told < 3) {
      l.told += 1;
      l.seconds = 0;
      l.best = away;
      this.ui.hint('lost');
    }
  }

  /** The goal she has already stopped at. */
  private reached: object | null = null;
  private updateUse(): void {
    const p = this.state.player;
    if (this.sitting) {
      // The press belongs to the bench.
      this.ui.prompt('Get up');
      this.lastUse = null;
      return;
    }
    if (p.boat) {
      this.useAfloat();
      return;
    }
    let best: Usable | null = null;
    let bestScore = Infinity;
    if (this.played && (!this.inWeek || Math.hypot(this.played.x - p.position.x, this.played.z - p.position.z) > 90)) this.played = null;
    if (this.started && !this.busy && p.mode === 'walk') {
      const goal = this.task?.at();
      const there = !!goal && Math.hypot(goal.x - p.position.x, goal.z - p.position.z) < (this.inWeek ? 55 : 9);
      for (const u of this.usables) {
        if (this.abroad && !u.abroad) continue;
        if (u.pastime && u.position === this.played) continue;
        // With a man lying dead there is the business in hand, a pony if she wants one, and the dog.
        if (this.state.grave && u.rank > -1 && u.rank !== 6 && u.rank !== 9) continue;
        // A game beside whoever she has come to see, or on the way there, or as a day opens, would only be taken up by mistake.
        if ((u.rank === 3 || (u.pastime && !(goal && Math.hypot(goal.x - u.position.x, goal.z - u.position.z) < 0.5))) && (there || this.autoWalk.on || (this.inWeek && !this.task))) continue;
        u.near?.();
        const d = Math.hypot(u.position.x - p.position.x, u.position.z - p.position.z);
        // Two people side by side: the one she has come to see, and not the one she has just spoken to.
        const come = u.rank === 0.5 && !!goal && !this.ui.speaking && Math.hypot(goal.x - u.position.x, goal.z - u.position.z) < 0.7;
        // What she has been sent to is met from a little farther off, or somebody running goes by just outside it.
        const sent = come || (!!goal && !this.state.lockup && u.rank < 1 && Math.hypot(goal.x - u.position.x, goal.z - u.position.z) < 0.7);
        if (d > u.radius + (sent ? 1.5 : 0) || Math.abs(u.position.y - p.position.y) > 4) continue;
        const score = u.rank * 10 + d - (come ? 4 : 0);
        if (score < bestScore && u.label()) [best, bestScore] = [u, score];
      }
    }
    // Petting is always possible, but the prompt only shows when standing still.
    const label = best && !(best.rank === 9 && Math.hypot(p.velocity.x, p.velocity.z) > 1) ? best.label() : null;
    if (best !== this.lastUse || label !== null) this.ui.prompt(label);
    else if (!label) this.ui.prompt(null);
    this.lastUse = best;
    // Running, she would be past it before the button had been read. So she stops at what she was going to, once.
    const to = this.task?.at();
    if (label && best && to && this.task !== this.reached && Math.hypot(to.x - best.position.x, to.z - best.position.z) < 3) {
      this.reached = this.task!;
      if (!p.riding && Math.hypot(p.velocity.x, p.velocity.z) > 2) this.player.halt = 3;
    }
    if (best && label && best.rank < 1) this.standAside(best);
    else this.shown = null;
    if (p.riding && !(best?.mounted && label)) {
      // On the pony everything waits: climbing down comes first, and the prompt says so wherever there is something to do.
      const tap = this.input.device === 'touch' && Math.hypot(p.velocity.x, p.velocity.z) < 2.5;
      // No pony will go over the edge, so at the cliff the way on begins with getting off.
      const brink = this.respawn === this.world.sites.launch.position && this.respawn.distanceTo(p.position) < 16;
      this.ui.prompt((best && best.rank < 6) || tap || brink ? 'Climb down' : null);
      if (!this.busy && this.input.take('use')) this.player.dismount();
      return;
    }
    // In a scene the press belongs to the scene: it skips a line or closes a letter.
    if (this.busy || this.ui.reading) return;
    const used = this.input.take('use') || (!!label && this.input.take('confirm'));
    if (used && best) best.act();
  }

  /** Who the view has been brought round to since she came up to them. After that it stays where the player puts it. */
  private shown: Usable | null = null;
  /** She has stopped beside whoever she has come to. Straight in front of her, her own back hides them; and on a narrow screen they may be out of the picture altogether. */
  private standAside(who: Usable): void {
    const { camera } = this;
    const p = this.state.player;
    const at = who.beside?.() ?? who.position;
    const x = at.x - p.position.x;
    const z = at.z - p.position.z;
    if (camera.turning || camera.quiet < 0.8 || Math.hypot(p.velocity.x, p.velocity.z) > 0.4 || Math.hypot(x, z) < 0.8) return;
    const to = Math.atan2(x, z);
    const from = (yaw: number) => Math.atan2(Math.sin(yaw - camera.yaw), Math.cos(yaw - camera.yaw));
    const off = from(to);
    const { fov, aspect, position } = this.ctx.camera;
    const edge = Math.atan(Math.tan((fov * Math.PI) / 360) * aspect) * 0.8;
    // A house close behind her, and the view would climb over it to look down on them both: round to a side with room for it.
    if (camera.room(camera.yaw) < 2.6) {
      const near = off > 0 ? -1 : 1;
      const way = [0.34, 0.6, 0.85, 1.1].flatMap((a) => [near * a, -near * a]).sort((a, b) => Math.min(camera.room(to + b), 3.2) - Math.min(camera.room(to + a), 3.2))[0];
      if (camera.room(to + way) > camera.room(camera.yaw) + 0.6) {
        this.shown = who;
        return camera.turnTo(to + way);
      }
    }
    const seen = Math.abs(from(Math.atan2(at.x - position.x, at.z - position.z))) < edge;
    if (Math.abs(off) < 0.2 || (!seen && (this.shown !== who || camera.quiet > 3))) camera.turnTo(to + (off > 0 ? -0.34 : 0.34));
    this.shown = who;
  }

  private updateFlame(dt: number): void {
    const s = this.state;
    const p = s.player;
    if (this.inWeek) {
      // A storm lantern, lit when it gets dark. No wind puts it out. Hunted, she carries none.
      const hour = s.dayTime % 1;
      p.flame = damp(p.flame, p.mode !== 'swim' && !s.lockup && !s.hiding && p.crouch === undefined && (hour < 0.24 || hour > 0.79) ? 1 : 0, s.hiding || s.lockup ? 12 : 2, dt);
      if (p.flame < 0.01) p.flame = 0;
      return;
    }
    if (p.flame <= 0 || p.mode === 'still' || this.busy) return;
    const exposed = s.gust * (1 - s.shelter * 0.9) * (1 - p.shield * 0.94);
    if (p.mode === 'swim' && this.player.deepTime > 1.2) p.flame = 0;
    else if (exposed > 0.22 && p.mode !== 'glide') p.flame -= (exposed - 0.16) * 0.36 * dt;
    else p.flame = Math.min(1, p.flame + 0.14 * dt);
    if (p.flame <= 0.02) {
      p.flame = 0;
      this.flameWasOut = true;
      this.ctx.events.emit('flame:out', { position: p.position });
      if (!this.saidFlameLost) this.say('flame-lost');
      this.saidFlameLost = true;
      this.director.run(this.dropHint(() => p.flame > 0, 12, 'relight'));
      this.ui.hint('relight');
    }
  }

  private updateLights(dt: number): void {
    for (const id of LIGHT_IDS) {
      const l = this.state.lights[id];
      if (l.lit < 0.5) continue;
      if (this.state.finale > 0.01 && id !== 'summit') this.pointAtSummit(id, dt, 1.2);
      else if (!this.locked.has(id) && !this.state.cinematic) {
        l.yaw += 0.21 * dt;
        l.pitch = damp(l.pitch, -0.025, 1, dt);
        l.beam = damp(l.beam, 1, 1, dt);
      }
    }
  }

  private updateGlow(dt: number): void {
    for (let i = 0; i < 4; i++) {
      this.world.setChimeGlow(i, this.chimeGlow[i]);
      this.chimeGlow[i] = damp(this.chimeGlow[i], 0, 1.8, dt);
    }
    // Finds glint faintly from nearby even if no beam has crossed them.
    const p = this.state.player.position;
    this.world.sites.pages.forEach((spot, i) => {
      const g = this.pageGlints[i];
      if (!g || this.pagesFound.has(this.story.pages[i].id)) {
        if (g) g.target = 0;
        return;
      }
      const near = spot.position.distanceTo(p) < 34;
      if (g.target < 1) g.target = near ? 0.55 : 0;
      if (near) this.clearPage(i);
    });
  }

  private checkSea(): void {
    if (this.busy || !this.started || this.state.inside) return;
    const p = this.state.player;
    const missed = this.respawn && p.mode === 'swim';
    if (this.player.deepTime > (missed ? 1.3 : 7)) this.director.run(this.washAshore());
  }

  /** Bosun climbs into the satchel whenever a glide starts, wherever it starts from. */
  private wasGliding = false;
  private watchGlides(): void {
    const gliding = this.state.player.mode === 'glide';
    if (gliding && !this.wasGliding && !this.busy) {
      this.life.command({ do: 'ride' });
      this.director.run(this.dogLands());
    }
    this.wasGliding = gliding;
  }

}
