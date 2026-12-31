import { allShells, ASKS, earn, shellsFor } from './game/shells';
import { ENOUGH_SHELLS, shellCoat } from './game/ledger';
import * as THREE from 'three';
import { create as createBowls } from './bowls';
import { create as createPocFada } from './pocfada';
import { create as createAlley } from './alley';
import { create as createAudio } from './audio';
import { create as createBodhran } from './bodhran';
import { create as createDance } from './dance';
import { Fetch } from './fetch';
import { create as createChristmasEve } from './nollaig';
import { create as createCallOut } from './callout';
import { Currach } from './game/currach';
import { create as createRowing } from './row';
import { create as createFishing } from './fish';
import { CameraRig } from './core/camera';
import { see, seen } from './ui/howto';
import { PREMISE } from './saga/houses';
import { Saga } from './saga';
import { TideRace } from './adrift';
import { Chase } from './chase';
import { Fog } from './fog';
import { fogScene } from './fog/scene';
import { Follow } from './follow';
import { Strand } from './strand';
import { clues } from './story/case';
import { adrift as adriftWords, boardsOff, chapters, forms, formsEnd, formsTitle, leaving, staying } from './story/saga';
import { ColliderIndex } from './core/colliders';
import { EventBus } from './core/events';
import { aloud, listenEarly, takeEarly } from './core/aloud';
import { Input } from './core/input';
import { clamp, damp, smoothstep } from './core/math';
import { Post } from './core/post';
import { makeRng } from './core/rng';
import { LIGHT_IDS, type Ctx, type GameState, type LightId, type LightState, type Pastime, type Quality } from './core/types';
import { create as createGaa } from './gaa';
import { create as createWren } from './wren';
import { Keepsake, Reel } from './film';
import { create as createPub } from './pub';
import { create as createRace } from './race';
import { create as createBike } from './bike';
import { create as createLoom } from './loom';
import { create as createTrial } from './trial';
import { Album, KINDS, PAGES } from './game/album';
import { distanceAhead, filmFor, type Sky } from './game/studio';
import { putOn, worn } from './game/colours';
import { Game } from './game/game';
import { share as shareOf } from './game/ledger';
import { keep, saveChart, savePostcard } from './game/postcard';
import { drawWeek } from './game/weekcard';
import { reach, unpack } from './saga/carry';
import { loadWeek, storeWeek } from './saga';
import { installer, settleIn } from './ui/install';
import { openYours } from './ui/yours';
import { setCalm } from './pastime/feel';
import { lastSeed, loadSave, loadSettings, storeSave, storeSettings } from './game/save';
import { carryLink, FIRST_ISLAND, newSeed, seedFromAddress, shareLink } from './game/seed';
import { create as createLife } from './life';
import { PatternDay } from './pattern';
import { Board } from './pattern/board';
import { Challenge, challengeFromAddress, Dare } from './pattern/challenge';
import { christmas, islandOf, isPattern, PATTERN, today } from './pattern/days';
import { create as createPuca } from './puca';
import { Finds, rebury } from './finds';
import { Folk, forget } from './folk';
import { story } from './story';
import { picture, Ui, type PhotoDials } from './ui/ui';
import './ui/style.css';
import { create as createWorld } from './world';
import { makeSnug } from './world/snug';

listenEarly();

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const boot = document.querySelector<HTMLElement>('#boot')!;
const bar = boot.querySelector<HTMLElement>('i')!;

const LEARNED = 'skerrylight:tier';

function graphicsName(renderer: THREE.WebGLRenderer): string {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
}

/** The tier a timed frame once settled on for this graphics chip, or else a guess from its name. */
const OPEN = 'skerrylight:open';
const learn = (tier: Quality, chip: string): boolean => {
  try {
    localStorage.setItem(LEARNED, `${tier}|${chip}|${Date.now()}`);
    return !!localStorage.getItem(LEARNED);
  } catch {
    return false; // storage is off
  }
};

/**
 * A phone that runs out of memory shuts the page without a word and opens it again. A mark is kept while the page is being looked at,
 * and one that is still there when the page opens means that is what happened: from then on this phone is given the lightest picture.
 */
function watchForLoss(chip: string): void {
  const mark = () => {
    try {
      document.hidden ? localStorage.removeItem(OPEN) : localStorage.setItem(OPEN, chip);
    } catch { /* storage is off */ }
  };
  const clear = () => {
    try {
      localStorage.removeItem(OPEN);
    } catch { /* storage is off */ }
  };
  mark();
  document.addEventListener('visibilitychange', mark);
  addEventListener('pagehide', clear);
  addEventListener('pageshow', mark);
}

function chooseQuality(name: string): Quality {
  const coarse = matchMedia('(pointer: coarse)').matches;
  try {
    if (localStorage.getItem(OPEN) === name) {
      localStorage.removeItem(OPEN);
      learn('low', name);
    }
    const [tier, chip, when] = (localStorage.getItem(LEARNED) ?? '').split('|');
    // Asked again after a week, in case the machine was only busy that day.
    if (chip === name && (tier === 'low' || tier === 'medium') && Date.now() - Number(when) < 6048e5) return tier;
  } catch { /* storage is off */ }
  if (/swiftshader|llvmpipe|software/i.test(name)) return 'low';
  if (coarse) {
    const [narrow, long] = [screen.width, screen.height].sort((a, b) => a - b);
    // Every iPhone gives the same name for its chip, so they are told apart by their screens: those from the 12 on, bar the small ones.
    const apple = /Apple GPU/i.test(name) && (narrow > 700 || (devicePixelRatio >= 3 && narrow >= 390 && !(narrow === 414 && long === 896)));
    const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
    return apple || (/Adreno \(TM\) (7[3-9]|8\d)\d|Mali-G7[1-9]\d|Mali-G[89]|Immortalis/i.test(name) && memory >= 6) ? 'medium' : 'low';
  }
  if (/Intel/i.test(name) && !/Arc|Iris/i.test(name)) return 'medium';
  return 'high';
}

function newState(): GameState {
  const light = (): LightState => ({ lit: 0, yaw: 0, pitch: 0, beam: 0 });
  return {
    time: 0, dayTime: 0.222, storm: 0.95, wind: new THREE.Vector3(), gust: 0, shelter: 0, lit: 0, total: 5, ...christmas(),
    lights: Object.fromEntries(LIGHT_IDS.map((id) => [id, light()])) as Record<LightId, LightState>,
    tide: 0, finale: 0, catching: 0, cinematic: true,
    player: {
      position: new THREE.Vector3(), velocity: new THREE.Vector3(), yaw: 0, roll: 0, grounded: true, mode: 'walk',
      gesture: 'none', riding: false, flame: 0, shield: 0,
    },
    dog: { position: new THREE.Vector3(), mood: 'happy' },
  };
}

function sailTo(seed: string): void {
  location.hash = seed;
  try {
    if (!isPattern(seed)) localStorage.setItem('skerrylight:last', JSON.stringify(seed));
  } catch { /* the address carries it */ }
  location.reload();
}

/** A week that has come in the address, from another phone. Each is taken once, and never over one that is further on. */
function takeUp(seed: string): void {
  const query = new URLSearchParams(location.search);
  const code = query.get('carry');
  if (!code) return;
  query.delete('carry');
  history.replaceState(null, '', `${location.pathname}${query.size ? `?${query}` : ''}${location.hash}`);
  try {
    if (localStorage.getItem('skerrylight:carried') === code) return;
    localStorage.setItem('skerrylight:carried', code);
  } catch {
    return;
  }
  const week = unpack(code, chapters.length);
  const own = loadWeek(seed);
  if (week && (!own || reach(week) > reach(own))) storeWeek(seed, week);
}

async function start(): Promise<void> {
  boot.classList.remove('early');
  bar.style.width = '24%';
  const settings = loadSettings();
  const input = new Input(canvas);
  input.sensitivity = settings.sensitivity;
  input.invertY = settings.invertY;
  const events = new EventBus();
  const ui = new Ui(document.body, input, () => events.emit('ui:click', {}));
  ui.root.classList.toggle('big', settings.big);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  } catch {
    boot.remove();
    canvas.style.display = 'none';
    let lost = 0;
    try { lost = Number(sessionStorage.getItem('skerrylight:lost') ?? 0); } catch { /* nothing kept */ }
    if (Date.now() - lost < 300000) {
      // It could until a moment ago. After its graphics have been reset a browser refuses the page for two minutes.
      ui.trouble('The graphics on this device stopped for a moment. Your place is saved, and the island will come back by itself in two minutes.');
      setTimeout(() => location.reload(), 130000);
      return;
    }
    ui.trouble('This browser cannot draw in 3D. Try another browser, or turn on hardware acceleration in its settings.');
    return;
  }

  // Phones take the 3D context away from pages left in the background, and the baked island goes with it.
  // Progress is saved, so load the page again. Twice in a minute means the graphics chip can't cope.
  canvas.addEventListener('webglcontextlost', () => {
    const again = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', again);
      const last = Number(sessionStorage.getItem('skerrylight:lost') ?? 0);
      if (Date.now() - last < 60000) {
        canvas.style.display = 'none';
        ui.trouble('This device keeps running out of graphics memory. Close other tabs, then reload the page.');
        return;
      }
      sessionStorage.setItem('skerrylight:lost', String(Date.now()));
      location.reload();
    };
    document.addEventListener('visibilitychange', again);
    again();
  });

  const address = seedFromAddress();
  /** The date, when they have come for the day's games. */
  const holiday = isPattern(address) ? today() : null;
  const seed = holiday ? islandOf(holiday) : address ?? lastSeed() ?? FIRST_ISLAND;
  takeUp(seed);
  settleIn();
  const forced = new URLSearchParams(location.search).get('quality') as Quality | null;
  const chip = graphicsName(renderer);
  const quality = forced ?? (settings.quality === 'auto' ? chooseQuality(chip) : settings.quality);
  const handheld = matchMedia('(pointer: coarse)').matches;
  /** The picture was picked for this phone, and may be too much for it. */
  const onTrial = handheld && !forced && settings.quality === 'auto' && quality !== 'low';
  if (onTrial) watchForLoss(chip);
  // on the lightest setting only people and animals throw one
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const lens = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.25, 4200);
  const state = newState();
  const ctx: Ctx = {
    scene, camera: lens, renderer, seed, quality, events,
    rng: (name) => makeRng(seed, name),
    uniforms: {
      uTime: { value: 0 }, uWind: { value: new THREE.Vector3() }, uStorm: { value: 0.95 }, uPlayer: { value: new THREE.Vector3() },
      uDog: { value: new THREE.Vector3() }, uTide: { value: 0 }, uLantern: { value: new THREE.Vector4() },
    },
  };

  const world = await createWorld(ctx, (p) => (bar.style.width = `${24 + Math.round(p * 58)}%`));
  ctx.world = world;
  const life = createLife(ctx);
  bar.style.width = '92%';
  await new Promise((r) => setTimeout(r, 0));
  const audio = createAudio(ctx);
  const colliders = new ColliderIndex(world.colliders);
  const rig = new CameraRig(lens, world, colliders, state);
  const post = new Post(renderer, quality);
  const album = new Album(life, world, () => state.tide);
  const game = new Game(ctx, state, world, life, audio, story, ui, rig, input, post, colliders, album);

  const parts = { state, world, life, colliders, screen: ui.root };
  const join = (pastime: Pastime | null) => {
    if (!pastime) return;
    colliders.add(pastime.sport.colliders);
    if (pastime.sport.object) scene.add(pastime.sport.object);
    game.addPastime(pastime);
  };
  const { pitch } = world.sites;
  if (pitch) {
    const { position, yaw, length, width } = pitch;
    // The title sets her down on the field, a kick away from the main goal.
    const back = length * 0.5 - 24;
    join({
      id: 'pitch', label: 'the Gaelic pitch', sport: createGaa(ctx, parts), position, radius: Math.hypot(length, width) * 0.6 + 6,
      start: { x: position.x + Math.sin(yaw) * back, z: position.z + Math.cos(yaw) * back, yaw }, hour: 0.4,
    });
  }
  join(createRace(ctx, { ...parts, player: game.player, say: (lines) => ui.say(lines), words: story.race }));
  join(createTrial(ctx, { ...parts, say: (lines) => ui.say(lines), words: story.trial }));
  join(createBike(ctx, { ...parts, player: game.player, say: (lines) => ui.say(lines) }));
  join(createPuca(ctx, { ...parts, life, say: (lines) => ui.say(lines), weather: game.weather }));

  const bowls = createBowls(ctx, { ...parts, say: (lines) => ui.say(lines) });
  join(bowls);
  const pocfada = createPocFada(ctx, { ...parts, say: (lines) => ui.say(lines) });
  join(pocfada);
  join(createAlley(ctx, { ...parts, say: (lines) => ui.say(lines) }));
  join(createFishing(ctx, { ...parts, say: (lines) => ui.say(lines) }));

  if (game.berth) {
    const { berth } = game;
    join(createRowing(ctx, { ...parts, ...berth, player: game.player, say: (lines) => ui.say(lines) }));
    join(createCallOut(ctx, {
      ...parts, ...berth, player: game.player, weather: game.weather, say: (lines) => ui.say(lines), veil: (k) => (post.fade = k), jolt: (k) => (rig.shake = Math.max(rig.shake, k)),
      spare: () => new Currach(ctx, world, colliders, state, berth.pier, true),
    }));
  }

  const adrift = game.berth && new TideRace(ctx, {
    ...parts, ...game.berth, life, player: game.player, weather: game.weather, say: (lines) => ui.say(lines), veil: (k) => (post.fade = k), jolt: (k) => (rig.shake = Math.max(rig.shake, k)),
    spare: () => new Currach(ctx, world, colliders, state, game.berth!.pier, true),
  }, adriftWords);
  if (adrift) {
    game.ordeal = adrift;
    scene.add(adrift.object);
  }

  const porch = game.porch;
  const room = porch && story.pub ? makeSnug(ctx, world) : null;
  if (porch && room) {
    join(createPub(ctx, {
      ...parts, room, words: story.pub!, say: (lines) => ui.say(lines), prompt: (label) => ui.prompt(label), toast: (text) => ui.toast(text), dress: (done) => dressInside(done), hint: (on) => ui.hint(on ? 'pub' : null),
      veil: (k) => (post.fade = k), finished: () => game.finished, par: { bowls: bowls?.par ?? 7, pocfada: pocfada?.par ?? 9 },
    }, porch));
  }

  join(createLoom(ctx, { ...parts, player: game.player, say: (lines) => ui.say(lines), veil: (k) => (post.fade = k) }));

  const { cottage } = world.sites;
  if (cottage && life.session) {
    const { position, yaw } = cottage;
    join({
      id: 'bodhran', label: 'the bodhrán', sport: createBodhran(ctx, parts), position, radius: 4.2,
      start: { x: position.x + Math.sin(yaw) * 3, z: position.z + Math.cos(yaw) * 3, yaw: yaw + Math.PI }, hour: 0.785, lit: 5,
    });
    join(createDance(ctx, parts));
  }

  join(createChristmasEve(ctx, { ...parts, stage: game.stage, say: (lines) => ui.say(lines), toast: (text) => ui.toast(text) }));
  join(createWren(ctx, { ...parts, life, weather: game.weather, led: (on) => { rig.crowd = on; }, say: (lines) => ui.say(lines) }));

  const board = new Board({ input, open: (name, html) => ui.ask(name, html), close: () => ui.closeLayer(), picture, click: () => events.emit('ui:click', {}) });
  /** What the Pattern and a challenge both need to take her from game to game. */
  const outing = {
    events, board, pastimes: game.pastimes,
    goTo: (id: string, hour: number) => game.dayOut(id, hour), hold: (on: boolean) => game.holdStill(on),
    settle: () => {
      game.patternDay = false;
      game.holdStill(false);
    },
  };
  const theirs = challengeFromAddress();
  const challenge = theirs && !holiday ? new Challenge({ ...outing, link: shareLink(seed) }, theirs) : null;
  const pattern = holiday ? new PatternDay({ ...outing, day: holiday, link: shareLink(PATTERN), say: (lines) => ui.say(lines) }) : null;
  const dares = new Dare(ui.root, events, input, shareLink(seed), () => !pattern?.on && !challenge?.on, () => game.playing);

  const folk = new Folk(ctx, {
    world, life, state, say: (lines) => ui.say(lines), next: () => ui.nextLine(), speaking: () => ui.speaking,
    read: (card) => game.show(card), toast: (text) => ui.toast(text), offer: (o) => game.offer(o), free: () => game.free, settled: () => game.finished, party: () => game.party, marks: () => saga.marks, awaited: () => saga.awaited,
    beside: (who) => { rig.company = who; },
  });
  game.outOnTheSands = folk.onTheSands;
  const chase = new Chase(ctx, {
    world, life, state, input, colliders, post, parent: ui.root, whistle: () => game.whistle(), free: () => !state.cinematic && !game.playing, speaking: () => ui.speaking, say: (lines) => ui.say(lines),
    place: (at, yaw) => game.stage.place(at, yaw), enable: (on) => (game.player.enabled = on),
  });
  game.guide = chase.guide;
  const fog = new Fog(ctx, {
    world, life, state, input, colliders, post, parent: ui.root, free: () => !state.cinematic && !game.playing, speaking: () => ui.speaking, say: (lines) => ui.say(lines),
    place: (at, yaw) => game.stage.place(at, yaw), enable: (on) => (game.player.enabled = on), offer: (o) => game.offer(o), withdraw: (o) => game.withdraw(o), behind: () => rig.behindPlayer(),
  });
  const inFog = () => fogScene(fog, { ctx, game, ui, life, world, state, input });
  const follow = new Follow(ctx, { world, life, state, input, colliders, parent: ui.root, free: () => !state.cinematic && !game.playing, speaking: () => ui.speaking });
  scene.add(follow.object, follow.knots.object);
  const strand = new Strand(ctx, { world, life, state, colliders });
  scene.add(strand.object);
  /** As much movement in the picture as whoever is playing can put up with. */
  const steady = () => {
    setCalm(settings.calm);
    rig.calm = settings.calm;
    (world.object?.userData.steady as ((on: boolean) => void) | undefined)?.(settings.calm);
  };
  steady();
  const saga = new Saga(ctx, { game, ui, life, world, state, camera: rig, colliders, input, chase, follow, strand, fog: inFog, click: () => events.emit('ui:click', {}), met: (id) => folk.met(id), view: () => (draw(0), canvas), quiet: () => audio.idle() }, chapters, { staying, boards: boardsOff, leaving, list: { title: formsTitle, rows: forms, end: formsEnd } }, clues);


  game.dogTaken = () => fog.state === 'running' || folk.busy || finds.atWork || life.toy?.state === 'mouth';
  game.marks = () => ({ ...folk.marks(), dug: finds.marks() });

  const moods = (world.object?.userData as { moods?: { hold: boolean; readonly shower: number; pose(m: Exclude<Sky, 'as'>): void; ask(m: null): void } } | undefined)?.moods;
  const finds = new Finds(ctx, {
    world, life, state, offer: (o) => game.offer(o), read: (card) => game.show(card), say: (lines) => ui.say(lines), toast: (text) => ui.toast(text),
    free: () => game.free && !folk.busy && !game.guided && (life.toy?.state ?? 'none') === 'none',
  });

  const stick = new Fetch(ctx, {
    life, state, input, toast: (text) => ui.toast(text), offer: (o) => game.offer(o), yaw: () => rig.yaw,
    free: () => game.free && !folk.busy && !game.guided && !finds.busy,
  });

  putOn(worn(), false);

  const lantern = new THREE.PointLight(0xff9a48, 0, 22, 1.7);
  scene.add(lantern);

  /* ------------------------------------------------ size and speed */

  const cap = { low: 1.25, medium: handheld ? 2 : 1.5, high: 2 }[quality];
  const resize = () => {
    lens.aspect = innerWidth / Math.max(1, innerHeight);
    lens.updateProjectionMatrix();
    post.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, cap));
  };
  // The picture is made again only right before it is drawn, or there would be nothing on the screen in between.
  let resized = false;
  addEventListener('resize', () => (resized = true));
  resize();

  // Hold the frame rate by drawing fewer pixels when a machine cannot keep up.
  let average = 1 / 60;
  let sinceChange = 0;
  let grew = false;
  let ceiling = 1;
  let struggling = 0;
  let gaveUp = false;
  const adapt = (real: number) => {
    if (real > 0.25) return;
    average = damp(average, real, 1.2, real);
    sinceChange += real;
    // As few pixels as there can be, and still slow after half a minute: next time it starts lighter.
    struggling = onTrial && post.scale <= 0.5 && average > 1 / 34 ? struggling + real : 0;
    if (struggling > 30 && !gaveUp) gaveUp = learn('low', chip);
    if (sinceChange < 2.5) return;
    const slow = average > 1 / 42;
    const fast = average < 1 / 57;
    if (slow && post.rougher()) {
      sinceChange = 0;
      return;
    }
    if (slow && post.scale > 0.5) {
      // A step up that did not hold is not tried again.
      if (grew) ceiling = post.scale / 1.08;
      grew = false;
      post.scale = Math.max(0.5, post.scale * (average > 1 / 28 ? 0.76 : 0.88));
    } else if (fast && post.scale * 1.08 <= ceiling && sinceChange > 14) {
      grew = true;
      post.scale *= 1.08;
    } else return;
    sinceChange = 0;
    resized = true;
  };

  /**
   * Times a few real frames behind the loading screen, so that play starts at a resolution this machine can hold.
   * The title view costs about what walking does. Returns true when the page is loading again in a lighter tier.
   */
  const calibrate = (): boolean => {
    const gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    const time = (scale: number): number => {
      post.scale = scale;
      resize();
      let best = Infinity;
      for (let i = 0; i < 4; i++) {
        const from = performance.now();
        step(0.001);
        draw(0.001);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits for the graphics chip
        const took = performance.now() - from;
        // The first frame at a new size also pays for new buffers.
        if (i > 0) best = Math.min(best, took);
        if (took > (i > 0 ? 250 : 2000)) return took;
      }
      return best;
    };
    const small = time(0.5);
    const full = small > 60 ? small * 4 : time(1);
    const million = (innerWidth * innerHeight * Math.min(devicePixelRatio, cap) ** 2) / 1e6;
    const perMillion = Math.max(0.01, (full - small) / (million * 0.75));
    const fixed = Math.max(0, small - perMillion * million * 0.25);
    const lighter: Quality | null = quality === 'high' ? 'medium' : quality === 'medium' ? 'low' : null;
    // Sharp enough to look right in this tier, and still quick?
    if (lighter && !forced && settings.quality === 'auto' && fixed + perMillion * Math.min(million, quality === 'high' ? 0.9 : 0.6) > (quality === 'high' ? 14 : handheld ? 12 : 16) && learn(lighter, chip)) {
      location.reload();
      return true;
    }
    const within = (ms: number) => Math.sqrt(Math.max(0, (ms - fixed) / perMillion / million));
    // Sixty frames a second if the picture stays fairly sharp; otherwise nearer forty-five, rather than a blur.
    post.scale = clamp(Math.max(within(13), Math.min(0.75, within(20))), 0.5, 1);
    // An ordinary screen on a machine with plenty to spare: drawn larger than it is shown, so grass and hair come out fine instead of ragged.
    if (quality === 'high' && devicePixelRatio < 1.5) post.scale = ceiling = Math.max(post.scale, Math.min(1.4, within(8)));
    ceiling = Math.max(1, ceiling);
    resize();
    return false;
  };

  /* ------------------------------------------------ one frame */

  let paused = false;
  const flame = new THREE.Vector3();
  const hearth = new THREE.Vector3();
  const u = ctx.uniforms;

  const share = (dt: number) => {
    u.uTime.value = state.time;
    u.uWind.value.copy(state.wind);
    u.uStorm.value = state.storm;
    u.uPlayer.value.copy(state.player.position);
    u.uDog.value.copy(state.dog.position);
    u.uTide.value = state.tide;
    life.lanternPosition(flame);
    const flicker = 1 + Math.sin(state.time * 13) * 0.05 + Math.sin(state.time * 31.7) * 0.04 - state.gust * (1 - state.shelter) * 0.25;
    const strength = state.player.flame * flicker;
    u.uLantern.value.set(flame.x, flame.y, flame.z, strength);
    const candle = game.candle;
    lantern.position.copy(candle ?? flame);
    // Beside a fire it is the fire that lights her, and it is never still.
    const fire = candle ? null : game.hearth(9);
    const warmth = fire ? 1 - smoothstep(2.5, 9, fire.distanceTo(state.player.position)) : 0;
    if (fire && warmth) {
      const t = state.time;
      hearth.set(fire.x + 0.12 * Math.sin(t * 7.3), fire.y + 0.75 + 0.1 * Math.sin(t * 9.1), fire.z + 0.12 * Math.sin(t * 6.1 + 2));
      lantern.position.lerp(hearth, 0.8 * warmth);
    }
    const blaze = Math.max(strength, 0) * (1 - warmth) + warmth * (1.5 + 0.22 * Math.sin(state.time * 11) * Math.sin(state.time * 6.7) + 0.12 * Math.sin(state.time * 23));
    // By daylight a flame hardly shows on the ground; in the dark it is all there is.
    const height = Math.sin((state.dayTime - 0.25) * Math.PI * 2);
    const cave = world.inCave?.(flame.x, flame.z) ?? 0;
    const dark = Math.max(clamp(0.16 - height * 2.6 + state.storm * 0.4, 0.05, 1), cave);
    // Eyes get used to it in there, and rock on all sides gives the light back.
    // And across a table with one lamp on it, a face is lost if the lamp is not turned down.
    post.exposure = damp(post.exposure, state.lockup === 'room' ? 0.64 : 1 + cave * (height > 0 ? 0.3 : 0.75), state.lockup === 'room' ? 6 : 1.6, dt);
    lantern.distance = 22 + 18 * cave;
    // The pub has its own lights.
    if (saga.fill && !state.lockup) {
      lantern.position.copy(saga.fill);
      lantern.color.set(0xffe2c4);
      // Full until the sun is well down: against an evening sky a face needs it most.
      lantern.intensity = 1.7 * Math.max(0.4, Math.min(1, height * 4 + 1.2));
      lantern.distance = 5;
      if (saga.byFire) {
        lantern.color.set(0xff8a3c);
        lantern.intensity = 2.9 * blaze;
      }
      return;
    }
    lantern.color.set(0xff9a48);
    if (follow.lit > 0) {
      // Only one real light goes about at night, and on Monday he has it.
      lantern.position.copy(follow.glow);
      lantern.distance = 16;
      lantern.intensity = 15 * follow.lit;
      return;
    }
    lantern.intensity = state.inside || state.lockup ? 0 : damp(lantern.intensity, (candle ? 0.95 : blaze) * 26 * dark * (state.player.boat ? 1 + 0.4 * cave : 1 - 0.25 * cave), 14, dt);
  };

  const step = (dt: number) => {
    input.update(dt);
    chase.update(dt);
    fog.update(dt);
    follow.update(dt);
    strand.update(dt);
    game.update(dt);
    folk.update(dt);
    saga.update();
    stick.update(dt);
    finds.update(dt);
    dares.update(dt);
    keepsake?.update(dt);
    // Mist and showers keep off the games, where she has to see what she is doing.
    if (moods) moods.hold = game.playing || !!state.player.boat;
    rig.update(dt, input);
    share(dt);
    world.update(dt, state);
    game.rainbow.update(dt, state, lens.position, moods?.shower);
    life.update(dt * (state.slow ?? 1), state);
    audio.update(dt, state);
    chase.draw(dt);
    fog.draw(dt);
    follow.draw(dt);
    strand.draw(dt);
    ui.update(dt);
  };

  /** Behind somebody who is talking everything goes a little soft. It is too much to ask of a phone. */
  const talkLens = (dt: number) => {
    const { lens: glass } = post;
    glass.taps = photographing ? 72 : 36;
    if (photographing || quality === 'low') return;
    glass.focus = glass.blur < 0.03 ? rig.sharp : damp(glass.focus, rig.sharp || glass.focus, 8, dt);
    glass.blur = damp(glass.blur, rig.sharp ? 0.42 : 0, rig.sharp ? 5 : 9, dt);
  };
  const draw = (dt: number) => {
    game.drawGlints(dt, innerHeight * renderer.getPixelRatio() * post.scale);
    talkLens(dt);
    post.render(scene, lens, state, world, dt);
    reel.frame();
  };
  const reel = new Reel(canvas, seed, () => audio.stream());
  const keepsake = quality === 'low' ? null : new Keepsake(ui.root, events, reel);

  /* ------------------------------------------------ pause and photographs */

  const pause = (on: boolean) => {
    paused = on;
    audio.setDuck(on ? 0.75 : 0);
    if (!on) {
      ui.closeLayer();
      input.clear();
      input.captureMouse = !state.cinematic;
    }
  };

  /** Which instructions fit what she is at now. */
  const guide = (): string => {
    const at = game.pastimes.find((p) => p.sport.active);
    if (at) return at.sport.manual ?? at.id;
    if (adrift?.active) return 'adrift';
    if (chase.state === 'running') return 'chase';
    if (strand.near) return 'strand';
    if (follow.state === 'running') return 'follow';
    if (fog.state === 'running') return 'fog';
    const { player } = state;
    if (player.boat) return 'sea';
    if (player.mode === 'glide') return 'glide';
    if (player.riding) return 'ride';
    return saga.now ? 'week' : game.abroad ? 'cliffs' : state.lit > 0 && state.lit < 5 ? 'lamps' : 'free';
  };
  /** These explain themselves on the way in, or are over before there is time to read. */
  const QUIET = new Set(['pub', 'strand', 'sea', 'glide', 'ride', 'week', 'cliffs', 'lamps', 'free']);
  const shown = seen();
  let helping: (() => void) | null = null;
  const openHow = (first = false, back = () => pause(false)) => {
    const id = guide();
    const locked = input.mouseLocked;
    input.captureMouse = false;
    input.releaseMouse();
    pause(true);
    see(id);
    shown.add(id);
    helping = () => {
      helping = null;
      back();
      // The mouse goes back to looking about by itself.
      if (locked && !paused && input.captureMouse) input.lockMouse();
    };
    ui.how(id, { first, about: id === 'week' ? saga.where : undefined, close: () => helping?.(), never: () => {
      see('*');
      shown.add('*');
    } });
  };

  const openMenu = () => {
    input.releaseMouse();
    input.captureMouse = false;
    pause(true);
    const sofar = game.ledger([album.count, KINDS.length], folk.told, finds.count);
    const now = game.pastimes.find((p) => p.sport.active);
    const { outings } = game;
    const pass = saga.passable ?? (fog.state === 'running' ? 'Find Packie for me' : null);
    ui.menu({
      yours: () => openMine(openMenu),
      pass: pass ? { label: pass, go: () => {
        pause(false);
        if (fog.state === 'running') fog.pass();
        else saga.pass();
      } } : null,
      guide: guide(), how: () => openHow(false, openMenu),
      game: now ? {
        label: now.label,
        again: outings.some(({ id }) => id === now.id) ? () => {
          pause(false);
          game.outing(now.id);
        } : null,
        leave: () => {
          pause(false);
          now.sport.stop();
        },
      } : null,
      sofar, share: shareOf(sofar), asked: folk.asked,
      week: saga.now && { ...saga.now, go: saga.now.go && (() => {
        pause(false);
        saga.now?.go?.();
      }) },
      seed, settings, link: shareLink(seed),
      resume: () => pause(false),
      change: (s) => {
        Object.assign(settings, s);
        storeSettings(settings);
        input.sensitivity = settings.sensitivity;
        input.invertY = settings.invertY;
        ui.root.classList.toggle('big', settings.big);
        steady();
        audio.setVolume(1, settings.music, settings.effects);
      },
      restart: () => {
        saga.forget();
        storeSave(seed, { v: 1, lit: 0, pages: [], braziers: [], seconds: 0, finished: false });
        forget(seed);
        rebury(seed);
        location.reload();
      },
      outings: outings.filter(({ id }) => id !== now?.id).map(({ id, label }) => ({
        id, label,
        go: () => {
          pause(false);
          game.outing(id);
        },
      })),
      photo: openPhoto,
      chart: game.abroad ? undefined : openChart,
      album: () => openAlbum(() => pause(false)),
      dress: canDress() ? openWardrobe : undefined,
      unstick: () => {
        pause(false);
        game.backToPath();
      },
    });
  };

  /** Whatever went wrong last in this visit, for a report. */
  let trouble = '';
  addEventListener('error', (e) => (trouble = String(e.message).slice(0, 200)));
  addEventListener('unhandledrejection', (e) => (trouble = String(e.reason).slice(0, 200)));
  const details = () => {
    const week = loadWeek(seed);
    return [
      `Skerrylight pass ${__PASS__}, island ${seed}`,
      `Week: ${week ? (week.done ? 'finished' : `day ${week.day}, step ${week.step}`) : 'not begun'}${game.started ? `, at ${guide()}` : ''}`,
      `Picture: ${quality}, ${innerWidth} x ${innerHeight} at ${devicePixelRatio}, ${input.device}`,
      `Sound: ${audio.ready() ? 'on' : 'not begun'}, music ${settings.music}`,
      `Browser: ${navigator.userAgent}`,
      ...(trouble ? [`Last error: ${trouble}`] : []),
    ].join('\n');
  };
  const openMine = (back: () => void) => {
    const { code } = saga;
    const link = code ? carryLink(seed, code) : null;
    const { href } = location;
    // An iPhone puts the address as it stands on the home screen, and keeps nothing else for it.
    if (link && installer() === 'apple') history.replaceState(null, '', link.slice(link.indexOf('?')));
    openYours((name, html) => ui.ask(name, html), {
      days: saga.daysSeen, further: saga.further, link, details, issues: 'https://github.com/buildrlab/buildr-opus5.6/issues/new',
      goBack: (day) => {
        saga.goBack(day);
        location.replace(shareLink(seed));
        location.reload();
      },
      card: saga.at ? async () => {
        draw(0);
        const card = drawWeek(canvas, seed, saga.marks, saga.at === 'done');
        const blob = await new Promise<Blob | null>((done) => card.toBlob(done, 'image/jpeg', 0.92));
        return blob ? keep(blob, `skerrylight-week-${seed}.jpg`) : 'That one did not come out. Try again.';
      } : null,
      click: () => events.emit('ui:click', {}),
      close: () => {
        history.replaceState(null, '', href);
        ui.closeLayer();
        back();
      },
    });
  };

  let charting = false;
  const closeChart = () => {
    charting = input.tabOpensChart = false;
    pause(false);
  };
  const openChart = () => {
    if (game.abroad) return void ui.toast('The chart only has the island on it');
    input.releaseMouse();
    input.captureMouse = false;
    pause(true);
    charting = input.tabOpensChart = true;
    const picture = game.drawChart();
    ui.chart(picture, { save: () => saveChart(picture, seed), close: closeChart });
  };

  /* She turns to the camera to be looked at. Only on her own two feet, out of doors. */
  let closeWardrobe: (() => void) | null = null;
  const showWardrobe = () => ui.wardrobe(worn(), shareOf(game.ledger([album.count, KINDS.length], folk.told, finds.count)), putOn, () => closeWardrobe?.());
  const canDress = () => {
    const p = state.player;
    return game.started && !state.cinematic && !state.inside && !p.riding && !p.boat && !p.play && p.mode === 'walk' && p.grounded && p.gesture === 'none' && !rig.inShot;
  };
  /** At the pegs in the pub, where the room has its own camera. */
  function dressInside(done: () => void): void {
    input.releaseMouse();
    input.captureMouse = false;
    closeWardrobe = () => {
      closeWardrobe = null;
      done();
      pause(false);
    };
    showWardrobe();
  }
  const openWardrobe = () => {
    paused = false;
    const p = state.player;
    p.velocity.set(0, 0, 0);
    game.player.enabled = false;
    // From whichever side is lit, and with nothing in the way: no wall, and the ground no higher than her knees.
    const { sunDirection } = world.sky;
    const lit = Math.atan2(sunDirection.x, sunDirection.z);
    let from = p.yaw;
    let least = Infinity;
    for (let i = 0; i < 16; i++) {
      const a = p.yaw + (i / 16) * Math.PI * 2;
      let cost = Math.abs(Math.atan2(Math.sin(a - lit), Math.cos(a - lit))) * 0.35;
      for (const d of [0.8, 1.6, 2.4, 3.2, 4, 4.8]) cost += Math.max(0, world.heightAt(p.position.x + Math.sin(a) * d, p.position.z + Math.cos(a) * d) - p.position.y - 0.15) * 3;
      for (const c of world.colliders) {
        const [x, z] = [c.x - p.position.x, c.z - p.position.z];
        const ahead = x * Math.sin(a) + z * Math.cos(a);
        if (c.y1 > p.position.y + 0.5 && ahead > 0 && ahead < 5 && Math.abs(x * Math.cos(a) - z * Math.sin(a)) < 0.6 + (c.kind === 'box' ? Math.hypot(c.hx, c.hz) : c.r)) cost += 4;
      }
      if (cost < least) [least, from] = [cost, a];
    }
    // She turns to whoever is looking.
    p.yaw = from;
    rig.play((t, position, target) => {
      const turn = from + 0.3 * Math.sin(t * 0.35);
      const wide = innerWidth > innerHeight;
      const far = wide ? 3.5 : 4.4;
      position.set(p.position.x + Math.sin(turn) * far, 0, p.position.z + Math.cos(turn) * far);
      position.y = Math.max(p.position.y + 1.25, world.heightAt(position.x, position.z) + 0.4);
      // The list has the left of a wide screen and the foot of a tall one.
      const aside = wide ? 0.85 : 0;
      target.set(p.position.x - Math.cos(turn) * -aside * -1, p.position.y + (wide ? 0.88 : 0.35), p.position.z + Math.sin(turn) * -aside * -1);
      return 42;
    }, 0.7);
    closeWardrobe = () => {
      closeWardrobe = null;
      rig.release(0.7);
      game.player.enabled = true;
      pause(false);
    };
    showWardrobe();
  };

  let closeAlbum: (() => void) | null = null;
  const openAlbum = (then: () => void) => {
    input.releaseMouse();
    input.captureMouse = false;
    pause(true);
    closeAlbum = () => {
      closeAlbum = null;
      then();
    };
    ui.album(album, () => closeAlbum?.());
  };

  let photographing = false;
  let closePhoto = () => {};
  let takePhoto = () => {};
  const openPhoto = () => {
    photographing = state.player.camera = true;
    paused = false;
    audio.setDuck(0.3);
    ui.root.classList.add('photographing');
    game.player.enabled = false;
    state.player.velocity.set(0, 0, 0);
    const day = game.weather.day;
    // Held up to her eye.
    const at = state.player.position.clone();
    at.y += state.player.riding ? 2.3 : 1.55;
    const ahead = new THREE.Vector3();
    const subject = game.takeSubject();
    lens.getWorldDirection(ahead);
    at.addScaledVector(ahead, 0.6);
    let yaw = Math.atan2(ahead.x, ahead.z);
    let pitch = Math.asin(clamp(ahead.y, -1, 1));
    // Coming from the hint, the camera is already on the animal.
    if (subject) {
      ahead.copy(subject).sub(at).normalize();
      yaw = Math.atan2(ahead.x, ahead.z);
      pitch = Math.asin(clamp(ahead.y, -1, 1));
    }
    let fov = 45;
    let last = state.time;
    let blur = 0;
    let sky: Sky = 'as';
    /** Left alone while it films, the camera goes round her, or slowly on ahead. */
    const drift = (dt: number) => {
      const eased = clamp(reel.seconds / 1.2) * dt;
      if (Math.hypot(input.move.x, input.move.y) > 0.1 || Math.abs(input.look.x) + Math.abs(input.look.y) > 1e-4) return;
      if (state.player.posing) {
        const p = state.player.position;
        const [x, z] = [at.x - p.x, at.z - p.z];
        const a = 0.17 * eased;
        at.x = p.x + x * Math.cos(a) + z * Math.sin(a);
        at.z = p.z + z * Math.cos(a) - x * Math.sin(a);
        yaw += a;
      } else at.addScaledVector(ahead, 1.5 * eased);
    };
    const print = filmFor(post);
    const bodies = [state.player.position, state.dog.position, ...(life.people?.list.map((p) => p.position) ?? [])];
    /** Steps round in front of her, and she waves. Or back to her own eyes. */
    const face = (on: boolean) => {
      state.player.posing = on;
      state.player.camera = !on;
      const p = state.player.position;
      const { yaw: hers } = state.player;
      const high = state.player.riding ? 1.1 : 0;
      const off = on ? 0.32 : 0;
      at.copy(p).setY(p.y + (on ? 1.42 : 1.55) + high);
      if (on) at.x += Math.sin(hers + off) * (2.9 + high), at.z += Math.cos(hers + off) * (2.9 + high);
      yaw = on ? hers + off + Math.PI : hers;
      // The panel is along the bottom, so the two of them go above it.
      pitch = on ? -0.19 : 0;
      fov = 45;
    };
    input.captureMouse = true;
    rig.play((_, position, target) => {
      const dt = clamp(state.time - last, 0, 0.05);
      last = state.time;
      yaw += input.look.x;
      pitch = clamp(pitch + input.look.y, -1.4, 1.4);
      if (reel.rolling) drift(dt);
      if (input.zoom) {
        const was = fov;
        fov = clamp(fov + input.zoom * 2, 18, 80);
        // Closing in on a portrait closes in on her face, not on her belt.
        if (state.player.posing && fov < was) {
          const p = state.player.position;
          const x = p.x - at.x, y = p.y + 1.47 + (state.player.riding ? 1.1 : 0) - at.y, z = p.z - at.z;
          const near = (was - fov) / (was - 16);
          const turn = Math.atan2(x, z) - yaw;
          yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * near;
          pitch += (Math.atan2(y, Math.hypot(x, z)) - pitch) * near;
        }
        input.zoom = 0;
      }
      const speed = (input.run ? 34 : 11) * dt;
      const c = Math.cos(pitch);
      ahead.set(Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c);
      at.addScaledVector(ahead, input.move.y * speed);
      at.x -= Math.cos(yaw) * input.move.x * speed;
      at.z += Math.sin(yaw) * input.move.x * speed;
      if (at.length() > 1100) at.setLength(1100);
      at.y = Math.max(at.y, Math.max(world.heightAt(at.x, at.z), state.tide) + 0.4);
      position.copy(at);
      target.copy(at).add(ahead);
      post.lens.blur = blur;
      if (blur) post.lens.focus = damp(post.lens.focus, distanceAhead(at, ahead, state.player.posing ? bodies : bodies.slice(1), world.heightAt, state.tide), 7, dt);
      const seen = album.focus(lens);
      ui.focus(state.player.posing ? null : seen?.kind ?? null, seen?.far ?? false, !!seen && !!album.shots[seen.kind]);
      return fov;
    });
    closePhoto = () => {
      if (reel.rolling) void reel.cut();
      photographing = state.player.camera = state.player.posing = false;
      post.lens.blur = 0;
      print('as');
      if (sky !== 'as') moods?.ask(null);
      game.weather.day = day;
      game.weather.stormOverride = null;
      ui.root.classList.remove('photographing');
      rig.release(0.8);
      game.player.enabled = true;
      input.releaseMouse();
      pause(false);
    };
    takePhoto = () => {
      const seen = album.focus(lens);
      const kind = seen && !seen.far ? seen.kind : null;
      draw(0);
      const first = !!kind && album.add(kind, canvas, seed);
      ctx.events.emit('photo:taken', { kind, first });
      if (!kind) ui.snapped(seen ? 'Too far away for the album' : 'A fine view, but nobody in it');
      else if (first && album.count === KINDS.length) ui.snapped('The last page. The album is full.');
      else ui.snapped(first ? `${PAGES[kind].irish}. ${album.count} of ${KINDS.length} in the album` : `A new picture of the ${kind === 'dog' ? 'dog' : PAGES[kind].english}`);
    };
    const tools = {
      day, storm: state.storm, seed,
      set: (v: PhotoDials) => {
        if (v.sky !== sky) {
          sky = v.sky;
          if (sky === 'as') moods?.ask(null);
          else moods?.pose(sky);
          // Some of it only comes at its own hour, and none of it in a gale.
          if (sky !== 'as') v.storm = 0;
          if (sky === 'aurora' && v.day > 0.15 && v.day < 0.85) v.day = 0.94;
          if (sky === 'mist' && (v.day < 0.26 || v.day > 0.4)) v.day = 0.29;
          if (sky === 'shower' && (v.day < 0.3 || v.day > 0.72)) v.day = 0.62;
        }
        game.weather.day = v.day;
        game.weather.stormOverride = v.storm;
        blur = v.blur;
        print(v.film);
        return v;
      },
      face,
      save: () => {
        draw(0);
        return savePostcard(canvas, seed, state.christmas ? 'Nollaig shona, from Inishfan' : undefined);
      },
      take: takePhoto,
      film: reel.possible ? {
        roll: () => reel.roll(),
        cut: () => reel.cut(),
        keep: (blob: Blob) => reel.keep(blob),
      } : undefined,
      album: () => openAlbum(() => {
        paused = false;
        audio.setDuck(0.3);
        input.clear();
        input.captureMouse = true;
        ui.photo(tools);
      }),
      close: closePhoto,
    };
    ui.photo(tools);
  };

  /* ------------------------------------------------ the loop */

  const lay = ({ id, score }: { id: string; score: number }) => {
    const got = earn(id, score);
    // Out in the boat only when there is a new one.
    if (!got || (id === 'sea' && !got.fresh)) return;
    const before = allShells() - got.fresh;
    // After the shout, so that the two are not read at once.
    setTimeout(() => {
      ui.earned.show(got);
      ctx.events.emit('shells:laid', { count: got.count, fresh: got.fresh });
      if (before < ENOUGH_SHELLS && shellCoat()) ui.toast('New colours: mother of pearl');
    }, 900);
  };
  ctx.events.on('sport:result', lay);
  ctx.events.on('sport:done', lay);

  /** These show no way out of their own while they are on. */
  const NO_WAY_OUT = ['bowls', 'race', 'row', 'puca', 'callout', 'bike', 'loom'];
  ui.onQuit = () => game.pastimes.find((p) => p.sport.active)?.sport.stop();

  let before = performance.now();
  let looping = true;
  const loop = (now: number) => {
    if (!looping) return;
    requestAnimationFrame(loop);
    const real = (now - before) / 1000;
    before = now;
    frame(real);
  };
  const frame = (real: number) => {
    if (resized) {
      resized = false;
      resize();
      // Behind a menu nothing else would draw it.
      if (paused) draw(0);
    }
    ui.updatePad(real);
    const busyWith = game.pastimes.find((p) => p.sport.active);
    ui.quit(busyWith && NO_WAY_OUT.includes(busyWith.id) ? input.device : null);
    if (!busyWith && !state.player.boat) ui.earned.hide();
    const free = game.started && !state.cinematic && !ui.reading && !closeWardrobe;
    const how = helping ? null : ui.root.querySelector<HTMLElement>('.how-layer.on [data-a=close]');
    if (how && (input.take('pause') || input.take('help'))) how.click();
    if (input.take('pause')) {
      if (helping) helping();
      else if (closeAlbum) closeAlbum();
      else if (closeWardrobe) closeWardrobe();
      else if (photographing) closePhoto();
      else if (charting) closeChart();
      else if (paused) pause(false);
      else if (game.started && !ui.reading) openMenu();
    }
    if (input.take('help')) {
      if (helping) helping();
      else if (free && !paused && !photographing) openHow();
      // From the title or the menu it is the same as pressing the button there.
      else ui.root.querySelector<HTMLElement>('.layer.on [data-a=how]')?.click();
    }
    if (helping && (input.take('use') || input.take('confirm') || input.take('jump'))) helping();
    if (input.take('chart')) {
      if (charting) closeChart();
      else if (free && !paused && !photographing) openChart();
    }
    if (input.take('album')) {
      if (closeAlbum) closeAlbum();
      else if (free && !paused && !photographing) openAlbum(() => pause(false));
    }
    if (photographing && !paused && (input.take('use') || input.take('confirm'))) takePhoto();
    if (input.take('photo') && free && !paused && !photographing) openPhoto();
    if (free && !paused && !photographing && post.fade < 0.2 && !shown.has('*')) {
      const id = guide();
      if (!QUIET.has(id) && !shown.has(id)) openHow(true);
    }
    if (paused) return;
    const dt = Math.min(0.05, real);
    step(dt);
    draw(dt);
    adapt(real);
  };

  // In a scene there are no buttons on the screen: a tap or a click anywhere hurries it along.
  let touched = 0;
  canvas.addEventListener('pointerdown', () => (touched = performance.now()));
  canvas.addEventListener('pointerup', () => {
    if (state.cinematic && !paused && !photographing && performance.now() - touched < 350) input.press('confirm');
  });

  // Leaving the captured mouse with Escape means the player wants the menu.
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && input.captureMouse && game.started && !paused && !photographing && !state.cinematic) openMenu();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.started && !paused && !state.cinematic && !ui.reading && !photographing) openMenu();
    before = performance.now();
  });

  /* ------------------------------------------------ title */

  const save = loadSave(seed);
  const landing = world.sites.landing;
  state.player.position.copy(landing.position);
  state.player.yaw = landing.yaw;
  life.placeDog(landing.position.clone().add(new THREE.Vector3(60, 0, 0)), 0);
  life.command({ do: 'sit' });
  rig.play(game.titleShot());

  // Compile and draw once behind the loading screen, so the first seconds do not stutter.
  step(0.016);
  // Only what the title shows: what is still hidden makes up most of the shaders, and is made ready a little at a time once the title is up.
  const batch = (list: THREE.Object3D[]) => renderer.compileAsync({ traverse: (f: (o: THREE.Object3D) => void) => list.forEach(f), traverseVisible() {} } as unknown as THREE.Object3D, lens, scene).catch(() => {});
  const titled = new Set<THREE.Object3D>(), known = new Set<unknown>();
  scene.traverseVisible((o) => titled.add(o));
  await batch([...titled]);
  draw(0.016);
  if (!new URLSearchParams(location.search).has('still') && calibrate()) return;
  bar.style.width = '100%';
  void (async () => {
    const later: THREE.Object3D[] = [];
    scene.traverse((o) => { if (!titled.has(o) && (o as THREE.Mesh).material) later.push(o); });
    titled.clear();
    // By material, so that one shared by many is asked for once.
    const heads = later.filter((o) => { const m = (o as THREE.Mesh).material, k = `${Array.isArray(m) ? m.map((x) => x.id) : m.id} ${o.type} ${(o as THREE.InstancedMesh).isInstancedMesh} ${o.receiveShadow} ${Object.keys((o as THREE.Mesh).geometry?.morphAttributes ?? {}).length}`; return known.has(k) ? false : known.add(k); });
    for (let i = 0; i < heads.length; i += 4) await batch(heads.slice(i, i + 4));
  })();

  // A browser stays silent until the first press, so the music begins with that, wherever it lands.
  let woken = false;
  const wake = (begun?: AudioContext | null) => {
    aloud();
    woken = true;
    void audio.start(begun).then(() => audio.setVolume(1, settings.music, settings.effects));
  };
  // Which of these counts as a press differs between browsers. After a call, or another app, a phone keeps it silent until it is touched again.
  const rouse = () => (woken ? void audio.start() : wake());
  for (const kind of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(kind, rouse, { capture: true, passive: true });

  const begun = takeEarly();
  if (begun) wake(begun);

  // Two thumbs on the glass are never a pinch, and a phone should not go dark in the middle of a conversation.
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  let lit: WakeLockSentinel | null = null;
  const keepLit = () => {
    if (document.hidden || (lit && !lit.released) || input.device !== 'touch') return;
    navigator.wakeLock?.request('screen').then((l) => (lit = l), () => {});
  };
  addEventListener('pointerup', keepLit);

  const title = () => ui.title({
    seed, tagline: saga.at === 'done' ? 'Donegal, 1980. Eight houses, and smoke from every one.' : story.tagline,
    premise: saga.at === 'done' ? 'The week is over, and the island stayed. It is yours to walk, and all its games with it.' : PREMISE,
    week: { at: saga.at, ...saga.sofar, begin: (fresh) => {
      wake();
      canvas.focus({ preventScroll: true });
      saga.begin(fresh);
    } },
    canContinue: !!save && save.lit > 0, lit: save?.lit ?? 0, finished: save?.finished ?? false,
    begin: (fresh) => {
      wake();
      canvas.focus({ preventScroll: true });
      game.begin(fresh ? null : save);
    },
    newIsland: () => sailTo(newSeed()),
    doors: [{ id: 'case', label: 'a murder to solve', shells: null, go: () => {
      wake();
      canvas.focus({ preventScroll: true });
      saga.solve();
    } }, ...game.doors.map(({ id, label }) => ({
      id, label, shells: id in ASKS ? shellsFor(id) : null,
      go: () => {
        wake();
        canvas.focus({ preventScroll: true });
        game.visitDoor(id);
      },
    }))],
    useSeed: sailTo,
    pattern: () => (pattern ? void openPattern() : sailTo(PATTERN)),
    yours: () => openMine(title),
  });
  const openPattern = async () => {
    const play = await pattern!.open();
    if (!play) return sailTo(lastSeed() ?? FIRST_ISLAND);
    wake();
    canvas.focus({ preventScroll: true });
    game.director.run(pattern!.run());
  };
  const openChallenge = async () => {
    const play = await challenge!.open();
    if (!play) return title();
    wake();
    canvas.focus({ preventScroll: true });
    game.director.run(challenge!.run());
  };
  if (pattern) void openPattern();
  else if (challenge?.possible) void openChallenge();
  else title();
  addEventListener('hashchange', () => {
    const next = seedFromAddress();
    if (next && next !== seed && !(holiday && isPattern(next))) sailTo(next);
  });

  // The picture at the top of the page gives way to the same view, alive.
  if (!game.departed) post.fade = 0;
  boot.classList.add('gone');
  setTimeout(() => boot.remove(), 1400);

  const tools = {
    THREE, ctx, chase, follow, strand, fog, inFog, saga, state, world, life, audio, game, rig, post, input, ui, step, draw, frame, album, folk, finds, renderer,
    stop: () => (looping = false),
  };
  (window as unknown as { __sk: typeof tools }).__sk = tools;
  if (!new URLSearchParams(location.search).has('still')) requestAnimationFrame(loop);
}

start().catch((error) => {
  console.error(error);
  boot.innerHTML = '<p>The chart would not draw. Reload the page to try again.</p>';
});
