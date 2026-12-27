import type { Look } from '../world/looks';
import type { LirWords } from '../story/lir';
import type { Overheard } from '../story/overheard';
import type { AnyId, GuestId, PersonId } from '../story/people';
import type * as THREE from 'three';
import type { EventBus } from './events';
import type { Input } from './input';
import type { Rng } from './rng';
import type { Play } from '../gaa/play';
import type { Hold } from '../life/player/figure';
import type { Folk, FolkLook } from '../life/player/folk';
import type { Rig } from '../life/rig';

export type Quality = 'low' | 'medium' | 'high';
export type LightId = 'strand' | 'moor' | 'cliff' | 'tide' | 'summit';
export const LIGHT_IDS: readonly LightId[] = ['strand', 'moor', 'cliff', 'tide', 'summit'];

/** Uniform objects shared by reference. Put these exact objects in your materials; the core updates `.value`. */
export interface SharedUniforms {
  uTime: { value: number };
  /** xz direction times strength (0 calm .. ~1.5 gale), y = current gust 0..1 */
  uWind: { value: THREE.Vector3 };
  uStorm: { value: number };
  uPlayer: { value: THREE.Vector3 };
  uDog: { value: THREE.Vector3 };
  /** Sea level in metres. 0 normally, about -4 when the tide is drawn out. */
  uTide: { value: number };
  /** Lantern position, and strength in w (0 out .. 1 full). */
  uLantern: { value: THREE.Vector4 };
}

export interface Ctx {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  /** The island's seed, e.g. "wild-gannet-42". */
  seed: string;
  /** A named random stream. Same seed and name always give the same numbers. */
  rng(name: string): Rng;
  quality: Quality;
  events: EventBus;
  uniforms: SharedUniforms;
  /** Present once the world is built (life and audio are created after it). */
  world?: World;
}

export type PlayerMode = 'walk' | 'glide' | 'swim' | 'still';
export type PlayerGesture = 'none' | 'kindle' | 'pet' | 'read' | 'ring' | 'turn' | 'lookout' | 'whistle' | 'sit' | 'kneel' | 'crouch' | 'stone' | 'table' | 'led' | 'pull' | 'offer' | 'creep' | 'lift' | 'meet';

export interface GameState {
  time: number;
  /** 0 midnight, .25 sunrise, .5 noon, .75 sunset. Runs fast during the time-lapse after a light is lit. */
  dayTime: number;
  /** Storm where the player is, 0 clear .. 1 full gale. */
  storm: number;
  wind: THREE.Vector3;
  /** Current gust 0..1. Rises over about a second, holds, falls. */
  gust: number;
  /** How sheltered the player is from the wind, 0 open .. 1 full lee. */
  shelter: number;
  lit: number;
  total: number;
  /** Between Christmas Eve and the sixth of January, by the player's own calendar. */
  christmas?: boolean;
  /** The twenty-sixth of December: the wren boys are out. */
  wrenDay?: boolean;
  lights: Record<LightId, LightState>;
  /** Sea level in metres. */
  tide: number;
  /** 0..1 strength of the finale: aurora, beams joined, whales. */
  finale: number;
  /** The main game, a week in 1980, and not the old story of the lamps. */
  week?: boolean;
  /** Which day of it she is on: 0 on the road there, 1 to 7 on the island, 8 once it is over. Sound goes by it. Undefined for anybody not playing the week. */
  weekDay?: number;
  /** Somebody asleep, who is not to be talked to. */
  asleep?: AnyId | null;
  /** From the morning Manus is found until it is known who did it: no games, no small talk, and she makes no jokes about goats. */
  grave?: boolean;
  /** Manus is home, and lies in his own field. */
  buried?: boolean;
  /** 0..1 while the player holds a beam on what it should find. */
  catching: number;
  /** True while a camera scene plays or the title shows; hide nothing, but do not grab attention. */
  cinematic: boolean;
  /** Seen from over her shoulder: the lantern on her belt would be nothing but lit panes across whoever is talking. */
  overShoulder?: boolean;
  /** True while the title shows. */
  title?: boolean;
  /** In the lock-up near the pier: in the outer room, or behind the door. */
  lockup?: 'room' | 'cell';
  /** The guards are out after her, and the chase has its own signs. */
  hunted?: boolean;
  /** How loud whoever is asleep at the table is snoring, 0 to 1. Without a number they are awake. */
  snore?: number;
  /** She is being looked for, and has her lantern out. */
  hiding?: boolean;
  /** In the pub, out of the weather. */
  inside?: boolean;
  /** Under 1 while something is being shown again slowly: how fast the living move. */
  slow?: number;
  player: PlayerState;
  dog: DogState;
}

export interface LightState {
  /** 0 dark .. 1 fully lit; eased by the core. */
  lit: number;
  /** Beam direction. yaw 0 looks along +Z, yaw PI/2 along +X. pitch positive is up. */
  yaw: number;
  pitch: number;
  /** Beam strength 0..1, may be above 1 while the player is aiming it. */
  beam: number;
}

export interface PlayerState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  /** Facing. 0 looks along +Z, PI/2 along +X. */
  yaw: number;
  /** Banking while gliding, radians. */
  roll: number;
  grounded: boolean;
  mode: PlayerMode;
  /** On a pony's back. `mode` stays 'walk' and `position` is the pony's. */
  riding: boolean;
  gesture: PlayerGesture;
  /** Flame strength 0 out .. 1 full. */
  flame: number;
  /** 0..1, how far the player is shielding the flame with cloak and hand. */
  shield: number;
  /** 0..1, how far down she is, hiding. Set by the chase. */
  crouch?: number;
  /** As fast as she will go, in metres a second, where she cannot see her feet. Set by the fog. */
  pace?: number;
  /** What both her hands are on when the gesture is 'pull' or 'lift', in the world: the place between them, which way it runs, and how hard she is at it, 0..1. */
  grasp?: { at: THREE.Vector3; along: THREE.Vector3; strain: number } | null;
  /** Where her hands are and how far she leans when the gesture is 'meet': somebody else's hand is in one of them. In her own space. */
  meet?: { L: Hold; R: Hold; lean: number };
  /** What she will not take her eyes off, in the world. */
  eyes?: THREE.Vector3 | null;
  /** What she is doing with a ball. Set by the pitch, drawn by the life module. */
  play?: Play | null;
  /** The bodhrán, while she sits in with the band. Set by src/bodhran, drawn by the life module. */
  drum?: Drumming | null;
  /** True while the player holds up the camera. */
  camera?: boolean;
  /** Having her own picture taken: she waves to whoever holds the camera. */
  posing?: boolean;
  /** The currach, while she is out in it. `position` is then the boat's. */
  boat?: Afloat | null;
  /** The bicycle, while she is on it. `position` is then where its wheels are. */
  bike?: Cycling | null;
}

/** The bicycle under her. Everything after `jolt` is in its own frame: +Z the way it goes, +X her left, Y up from the road. */
export interface Cycling {
  position: THREE.Vector3;
  /** With its lean and the fall of the road in it. */
  quaternion: THREE.Quaternion;
  yaw: number;
  speed: number;
  /** Radians, positive to her right. */
  lean: number;
  /** Which way she looks, radians to the left. */
  look: number;
  /** How far down she looks, radians, where it is not the road she is watching. At a loom she sits as she does on a bicycle. */
  nod?: number;
  /** How hard she pedals and brakes, 0..1. */
  effort: number;
  brake: number;
  /** 1 with her left foot on the ground. */
  foot: number;
  /** A knock from the road, dying away from 1. */
  jolt: number;
  /** The top of the saddle, the grips, and the middle of each pedal. */
  seat: THREE.Vector3;
  handL: THREE.Vector3;
  handR: THREE.Vector3;
  pedalL: THREE.Vector3;
  pedalR: THREE.Vector3;
}

export interface Drumming {
  /** Top of her stool, 0.45 m above the ground. She faces the player's yaw. */
  seat: THREE.Vector3;
  /** Goes up by one at each stroke. The sound is already out, so the stick lands now. */
  strokes: number;
  /** 1 down, 2 up. */
  stick: 1 | 2;
  force: number;
  /** How well it is going, 0..1. */
  joy: number;
}

/** The currach under her. Everything but `position` and `quaternion` is in the boat's own frame: +Z the bow, Y up, 0 the waterline. */
export interface Afloat {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  yaw: number;
  /** Metres a second, forward. */
  speed: number;
  /** Where in the stroke the oars are: 0 the catch, 0..0.45 the pull, the rest the return. */
  phase: number;
  /** How hard she pulls, 0 resting .. 1. */
  effort: number;
  /** Where she sits, facing the stern. */
  seat: THREE.Vector3;
  feet: THREE.Vector3;
  /** The grips of the oars. Moved every step. `handL` is for her own left hand. */
  handL: THREE.Vector3;
  handR: THREE.Vector3;
  /** Bosun's place. */
  bow: THREE.Vector3;
  /** Which side she is bailing over, 1 for her left, while she is: her hand is off the oar and on the tin, and `scoop` is how far through a throw it is. */
  bail?: 0 | 1 | -1;
  scoop?: number;
  /** Somebody she has by the hand over the side: where the two hands are, in the boat's own space, and 0..1 how far she has hold. */
  reach?: { at: THREE.Vector3; side: 1 | -1; w: number };
}

export type DogMood = 'happy' | 'curious' | 'worried' | 'proud' | 'sleepy';

export interface DogState {
  /** Written by the life module. */
  position: THREE.Vector3;
  mood: DogMood;
}

export interface GameEvents {
  'light:lit': { id: LightId; index: number; position: THREE.Vector3 };
  /** `quiet` when a saved game puts back a fire that was already burning. */
  'brazier:lit': { index: number; position: THREE.Vector3; quiet?: boolean };
  'story:found': { id: string; index: number; position: THREE.Vector3 };
  'shard:found': { index: number; position: THREE.Vector3 };
  'chime:rung': { index: number; position: THREE.Vector3; correct: boolean };
  'tide:turned': { position: THREE.Vector3 };
  'beam:caught': { index: number };
  'flame:lit': { position: THREE.Vector3 };
  'flame:out': { position: THREE.Vector3 };
  'dog:bark': { position: THREE.Vector3; kind: 'alert' | 'happy' | 'whine' | 'howl' };
  'dog:dig': { position: THREE.Vector3 };
  'dog:pickup': { position: THREE.Vector3 };
  'dog:drop': { position: THREE.Vector3 };
  'dog:arrived': { position: THREE.Vector3 };
  'dog:petted': { position: THREE.Vector3 };
  'player:step': { position: THREE.Vector3; surface: Surface; speed: number };
  'player:jump': { position: THREE.Vector3 };
  'player:land': { position: THREE.Vector3; surface: Surface; speed: number };
  'player:glide': { on: boolean };
  /** A rising wind has taken the wing. */
  'player:loft': { position: THREE.Vector3 };
  'pony:mount': { position: THREE.Vector3 };
  'pony:dismount': { position: THREE.Vector3 };
  'pony:jump': { position: THREE.Vector3 };
  /** One footfall of the ridden pony. `speed` is the pony's. */
  'pony:step': { position: THREE.Vector3; surface: Surface; speed: number };
  /** The Gaelic pitch. `power` 0..1, `speed` the ball's in metres a second. */
  'gaa:kick': { position: THREE.Vector3; power: number; from: 'ground' | 'hands' };
  'gaa:puck': { position: THREE.Vector3; power: number };
  'gaa:bounce': { position: THREE.Vector3; speed: number; ball: 'football' | 'sliotar' };
  'gaa:catch': { position: THREE.Vector3 };
  'gaa:solo': { position: THREE.Vector3 };
  'gaa:post': { position: THREE.Vector3; speed: number };
  'gaa:net': { position: THREE.Vector3; speed: number };
  'gaa:whistle': { position: THREE.Vector3 };
  /** How the people at the wall are taking it: chatting, holding their breath, or following the ball. Sent when it changes; null when they have gone home. */
  'gaa:crowd': { position: THREE.Vector3; hush: 'easy' | 'still' | 'watch' | null };
  /** `theirs`: an islander took it and she was in goal. */
  'gaa:score': { position: THREE.Vector3; kind: 'point' | 'two' | 'goal' | 'wide' | 'saved'; theirs?: boolean };
  /** Road bowling: the iron leaves her hand, hits the road, runs on it (every tenth of a second while it does) and stops. */
  'bowls:throw': { position: THREE.Vector3; power: number };
  'bowls:bounce': { position: THREE.Vector3; speed: number };
  'bowls:roll': { position: THREE.Vector3; speed: number; road: boolean };
  'bowls:home': { position: THREE.Vector3; throws: number; record: boolean };
  /** Step dancing: a hard shoe on the half-door, when a step lands, and the end of a dance, 0..1. */
  'dance:tap': { position: THREE.Vector3; step: 1 | 2 | 3 | 4; true: boolean };
  'dance:done': { position: THREE.Vector3; share: number; best: boolean };
  /** One of the people who came back says a line. The sound of it is made to fit the text; `position` may go on moving. */
  /** Ingrid's tape, wound to `at`, 0..1 through the night, and left off. */
  'tape:play': { at: number };
  'tape:stop': Record<string, never>;
  /** A new page in her notebook, and how the case stands: found, taken in for it, in the cell, out of it, named him, and it is over. */
  'case:clue': { id: string };
  'case:turn': { to: 'found' | 'taken' | 'confess' | 'cell' | 'out' | 'dawn' | 'proof' | 'wrong' | 'over' };
  /** The fog on Tuesday, the tide race on Wednesday and the seats in the boat on Saturday, as each part of them happens. The words are in src/story/perils.ts. */
  'peril:beat': {
    id: 'fog' | 'adrift' | 'crew' | 'roof' | 'strand';
    beat: 'start' | 'whistle' | 'call' | 'edge' | 'found' | 'home' | 'out' | 'turn' | 'oar' | 'wave' | 'slip' | 'step' | 'covered' | 'bail' | 'light' | 'throw' | 'tow' | 'seat' | 'empty' | 'away';
    /** Where a whistle is. */
    position?: THREE.Vector3;
  };
  /** 0..1, how near they are to having her, and a shout when she is seen. */
  'chase:alert': { level: number };
  'chase:shout': { position: THREE.Vector3 };
  /** One of them has her by the coat. */
  'chase:held': { position: THREE.Vector3 };
  /** In the water: both her hands have swept round, at this many metres a second. */
  'player:stroke': { speed: number };
  /** The two moments in a chase that are staged. On the way to Ingrid's a guard sits down on her wall: he comes, sits, strikes a match, and Bosun stirs,
   *  is hushed or is not, and he gets up to look, and in the end says good night and goes. On the way to the strand she is seen, runs for it, and Bosun leads them off. */
  'chase:turn': { of: 'comes' | 'sits' | 'match' | 'draw' | 'stir' | 'hush' | 'missed' | 'settles' | 'goes' | 'seen' | 'run' | 'away'; position: THREE.Vector3 };
  /** What happens along the way in a chase while she has her own feet under her (src/chase/beats.ts): `alarm:found`, `pass:stops`, `sheep:up`, `hare:barks`, `door:knocks` and so on, and `race:cut` when one of them tries to get in front. */
  'chase:beat': { of: string; position: THREE.Vector3 };
  'folk:say': { who: AnyId; text: string; position: THREE.Vector3 };
  /** Said to one another and not to her: heard, if she is close enough. `hushed` is under their breath. A line of the same talk waits for the one before it. */
  'folk:murmur': { who: PersonId; text: string; position: THREE.Vector3; hushed?: boolean };
  /** At what somebody has just said to them. */
  'folk:laugh': { who: PersonId; position: THREE.Vector3 };
  /** Sea fishing. `out` is line being taken, otherwise she is winding it in; sent about eight times a second. */
  'fish:cast': { position: THREE.Vector3; power: number };
  'fish:plop': { position: THREE.Vector3; size: number };
  'fish:nibble': { position: THREE.Vector3 };
  'fish:bite': { position: THREE.Vector3 };
  'fish:hook': { position: THREE.Vector3 };
  /** The currach race: a press in time with the stroke (1 is perfect), a bad miss, and home. */
  'row:catch': { position: THREE.Vector3; quality: number };
  'row:crab': { position: THREE.Vector3 };
  'row:finish': { position: THREE.Vector3; won: boolean };
  /** The Pattern Day board has come up, with this many games done. */
  'pattern:board': { done: number; total: number };
  /** Bosun has dug something up. */
  'find:up': { position: THREE.Vector3 };
  'fish:reel': { position: THREE.Vector3; out: boolean; tension: number };
  'fish:lost': { position: THREE.Vector3; snapped: boolean };
  'fish:land': { position: THREE.Vector3; kind: string; kg: number; record: boolean };
  /** The Púca's ride: taken hold of, a fairy light ridden through or missed, thrown, and back where it began. */
  'puca:take': { position: THREE.Vector3 };
  'puca:light': { position: THREE.Vector3; index: number; clean: boolean; streak: number };
  'puca:miss': { position: THREE.Vector3 };
  'puca:thrown': { position: THREE.Vector3; wet: boolean };
  'puca:home': { position: THREE.Vector3; best: boolean };
  /** A place's Irish name has come up in big letters. */
  'place:named': { position: THREE.Vector3 };
  /** The shutter. `kind` is the animal that went into the album, if any; `first` when its page was empty. */
  'photo:taken': { kind: SightKind | null; first: boolean };
  /** Handball: off the open hand, off a wall, and off the floor. */
  'alley:hit': { position: THREE.Vector3; power: number; clean: boolean };
  'alley:wall': { position: THREE.Vector3; speed: number };
  'alley:floor': { position: THREE.Vector3; speed: number };
  /** Any of the games has been played to its end: what it was worth out of 100, and how it is told. */
  /** Played to its end the ordinary way, where 'sport:result' is kept for the short game of Pattern Day. For the shells only. */
  'sport:done': { id: string; score: number };
  /** Shells have been laid down for a finished game: 0..3, and how many are new. */
  'shells:laid': { count: number; fresh: number };
  'sport:result': { id: string; score: number; note: string; /** How a race was run, for a friend to race against: src/race/chase.ts. */ run?: string };
  /** Something worth a film begins and ends. `label` is the button that keeps it. */
  'film:roll': Record<string, never>;
  'film:cut': { what: string; label: string };
  /** Everybody watching at once: a cheer or a groan from a crowd of `size` (0 a few, 1 some hundreds) round about `position`. */
  'crowd:roar': { position: THREE.Vector3; size: number; mood: 'joy' | 'woe' };
  /** A close finish, sent every frame while it lasts: one steady noise from the crowd, that rises and falls with `level`, 0..1. It settles by itself once this stops coming. */
  'crowd:tense': { position: THREE.Vector3; size: number; level: number };
  /** A shot has left, or somebody is at the line: they breathe in, and there is not a sound out of them until the roar, or for a couple of seconds. */
  'crowd:breath': { position: THREE.Vector3; size: number };
  /** She crosses the line at the end of the pony race. */
  'race:finish': { position: THREE.Vector3; won: boolean };
  /** Three, two, one before a start, and 0 for away. */
  'sport:count': { position: THREE.Vector3; left: number };
  /** Something went right in the middle of a game, or did not: a gate, a point. */
  'sport:mark': { position: THREE.Vector3; good: boolean };
  /** A shepherd's whistle from the handler. */
  'trial:whistle': { command: 'come by' | 'away' | 'walk up' | 'lie down' | 'home'; position: THREE.Vector3 };
  /** The background session starts a tune, such as The Kesh, a jig. */
  'music:tune': { name: string; kind: string };
  /** Something at a place was used: a rag tied at the well, a knock at the pub. */
  'place:used': { kind: VisitId; position: THREE.Vector3 };
  /** The keepers' session outside the pub, after the last lamp. */
  'session:start': { position: THREE.Vector3; players?: SessionPlayers };
  'session:stop': Record<string, never>;
  /** The pub door, as she takes hold of it. */
  'pub:in': { position: THREE.Vector3 };
  'pub:out': { position: THREE.Vector3 };
  /** Audio: each beat of the session, for feet and bows. `strength` 0..1, strongest at the start of a bar. */
  'music:beat': { bar: number; beat: number; strength: number; playing?: readonly string[] };
  /** The currach. `stroke` is each time the blades bite; `effort` 0..1. */
  /** The call-out: the bell on the pier, a flare going up, a whistle blown by somebody in the water, one of them hauled in, and back at the pier. */
  /** Midnight on Christmas Eve: one small bell, over the water. */
  'nollaig:bell': { position: THREE.Vector3 };
  'callout:bell': { position: THREE.Vector3 };
  'callout:flare': { position: THREE.Vector3 };
  'callout:whistle': { position: THREE.Vector3 };
  'callout:saved': { position: THREE.Vector3; who: string };
  /** The lifeboat has got to one of them first. */
  'callout:gone': { position: THREE.Vector3; who: string };
  /** The big moments of a call-out: a hand taken over the side (`side` 1 for the boat's left) or slipped, the great sea seen, taken on the bow or shipped, one tin of it thrown out, the last of them alone in the dark, and the way home. */
  'callout:beat': { what: 'haul' | 'slip' | 'in' | 'sea' | 'over' | 'filled' | 'bail' | 'dry' | 'quiet' | 'relief'; position: THREE.Vector3; side?: 1 | -1; who?: string };
  'callout:home': { position: THREE.Vector3; saved: number };
  /** Wren Day, at a door. While `on`, the tune has stopped dead. */
  'wren:hush': { on: boolean };
  /** Saturday's gale is shown from far away: out on the water, then Nóra on the pier, then back with the player. Each place on the mainland opens on a view of it,
   *  and the last morning is told in pictures: her house, the chimneys, Nóra at the net, Packie at the wall, her own door, and away over the water. */
  /** Who is gathered round the pub while she comes and goes: the big night, the supper after the match, or everybody indoors out of the gale. Sent when it changes. */
  'saga:company': { of: 'party' | 'supper' | 'shelter' | null };
  /** A picture of the old story has come up in the smoke, or the last of them has gone. */
  'saga:tale': { of: Tale | null };
  'saga:shot': { of: 'knot' | 'him' | 'kneel' | 'hers' | 'flee' | 'boat' | 'sea' | 'nora' | 'over' | 'slieveleague' | 'glengesh' | 'maghera' | 'house' | 'chimneys' | 'net' | 'wall' | 'door' | 'away' };
  /** A moment inside a filmed scene that ought to be heard. The harbour lamp: struck, blown out, lit, and then seen from out at sea. The black horse: there, her hand on its nose,
   *  and up on its hind legs. The sheep at her window. The call from the kiosk, 5.2 s before he hangs up. The first Sunday: the dark, and the one lamp in it. */
  'saga:beat': { of: 'strike' | 'blown' | 'lit' | 'offshore' | 'horse' | 'hand' | 'rear' | 'sheep' | 'call' | 'dark' | 'lamp' | 'creak' | 'plank' | 'hearth' | 'snore' | 'squeal' | 'stirs' | 'latch' | 'wakes' | 'tick' | 'eight' | 'hill' | 'men' | 'stick' | 'calls' | 'shore' | 'engine' | 'engine-stops' | 'bird-stops'; position?: THREE.Vector3 };
  'wren:knock': { position: THREE.Vector3 };
  'wren:cheer': { position: THREE.Vector3; size: number };
  'wren:caught': { position: THREE.Vector3 };
  'boat:launch': { position: THREE.Vector3 };
  'boat:stroke': { position: THREE.Vector3; effort: number };
  'boat:land': { position: THREE.Vector3 };
  /** A lobster pot has come up. `found` is false if it was lifted before. */
  'boat:pot': { position: THREE.Vector3; index: number; found: boolean };
  'player:splash': { position: THREE.Vector3 };
  'weather:change': { storm: number };
  'weather:lightning': { position: THREE.Vector3; strength: number };
  'wildlife:call': { kind: string; position: THREE.Vector3 };
  'finale:start': Record<string, never>;
  'finale:sunrise': Record<string, never>;
  /** She has gone over to the mainland, or come home. Sent in the dark, once the ground is there. */
  'world:travel': { to: 'island' | 'mainland' };
  /** The bicycle (src/bike): the bell, a knock, the tyres letting go, and letters lost over the side. */
  'bike:bell': { position: THREE.Vector3 };
  'bike:knock': { position: THREE.Vector3; force: number };
  'bike:skid': { position: THREE.Vector3; force: number };
  'bike:letters': { position: THREE.Vector3; count: number };
  /** Every frame of a ride: what the wheels, the brakes and the wind in her ears are doing. `on` false at the end. */
  'bike:roll': { position: THREE.Vector3; speed: number; brake: number; grass: number; pedal: number; on: boolean; /** Where the tractor is, while there is one. */ tractor?: THREE.Vector3 };
  /** Delia's loom (src/loom): yarn off the shelf, the shuttle away and home, the batten, the pedals, and whatever goes wrong. `side` is 1 at her left. */
  'loom:yarn': { position: THREE.Vector3 };
  'loom:throw': { position: THREE.Vector3; side: number };
  'loom:land': { position: THREE.Vector3; side: number };
  'loom:beat': { position: THREE.Vector3; force: number; ease: number };
  'loom:tread': { position: THREE.Vector3 };
  'loom:tap': { position: THREE.Vector3 };
  'loom:caught': { position: THREE.Vector3 };
  'loom:part': { position: THREE.Vector3 };
  'loom:cut': { position: THREE.Vector3 };
  'ui:click': Record<string, never>;
  /** The swans on the lough: they start to sing, she whistles and is answered, they turn, and the bell that turns them back. */
  'lir:song': { position: THREE.Vector3; stage: 'call' | 'gather' | 'turn' | 'after' };
  /** The player whistles the three notes. Calls the dog. Audio plays it. */
  'player:whistle': { position: THREE.Vector3 };
  /** Somebody up the road who is only learning tries the same three notes, or with `all`, everybody does. Audio plays it. */
  'whistle:back': { position: THREE.Vector3; all: boolean };
  /** Audio: a whistle landed in the tune's three empty beats before the ending. The island answers. */
  'whistle:answered': Record<string, never>;
  /** Core: all five are lit, cards read. Audio brings the whole round in, then emits ending:gap at the silence. */
  'ending:round': Record<string, never>;
  'ending:gap': Record<string, never>;
  /** Audio: the player has whistled into the gap and the tune has come home. */
  'ending:resolved': Record<string, never>;
}

export type Surface = 'sand' | 'grass' | 'rock' | 'wood' | 'water' | 'heather' | 'shingle';

export interface Module {
  object?: THREE.Object3D;
  update(dt: number, state: GameState): void;
  dispose(): void;
}

/* ---------- world ---------- */

export type Collider =
  | { kind: 'cylinder'; x: number; z: number; r: number; y0: number; y1: number }
  | { kind: 'box'; x: number; z: number; hx: number; hz: number; yaw: number; y0: number; y1: number };

/** `position` is where the player stands to use the thing; `yaw` is the way they then face. */
export interface Spot {
  position: THREE.Vector3;
  yaw: number;
}

export interface LighthouseSite extends Spot {
  id: LightId;
  /** Centre of the tower at ground level. */
  base: THREE.Vector3;
  /** Centre of the lamp. */
  lamp: THREE.Vector3;
  /** Outside the lamp room; the player stands here when they leap off to glide. */
  gallery: Spot;
  /** Tower radius at the ground, metres. */
  radius: number;
}

export interface Sites {
  /** Beach where the game opens, facing inland. */
  landing: Spot;
  /** In play order: strand, moor, cliff, tide, summit. */
  lighthouses: LighthouseSite[];
  /** Stone fire bowls. [0] is the driftwood fire at the landing. `bowl` is where the flame sits. */
  braziers: (Spot & { bowl: THREE.Vector3; /** A driftwood fire on the shore, with a log beside it to sit on. */ plain?: boolean })[];
  /** Ten places where a small find rests, in the order a player tends to meet them. */
  pages: Spot[];
  /** Three buried lens shards on the moor. Bare turf; the dog digs here. */
  shards: Spot[];
  /** Four singing stones in a ring on the shore facing the tide light. `top` is the ringing part. */
  chimes: (Spot & { top: THREE.Vector3 })[];
  /** Headland edge from which the player glides across to the cliff light. */
  launch: Spot;
  /** Walkable routes: landing > strand > moor > launch, moor > chimes, chimes > tide (seabed), chimes > summit. */
  paths: { from: string; to: string; points: THREE.Vector3[] }[];
  /** The middle of the yard in front of the pub, facing away from its door. */
  cottage?: Spot;
  /** Basalt columns running out to sea: where the trail arrives, `yaw` outwards, the last dry one, and the top of the stack. */
  causeway?: Spot & { tip: THREE.Vector3; crag: THREE.Vector3 };
  /** The passage tomb: before its door, `yaw` inwards, and the middle of its chamber. The sun just risen reaches it. */
  tomb?: Spot & { chamber: THREE.Vector3 };
  /** A lough in the mountain: `radius` is open water every way from `centre`, `shore` where the trail comes down to it, `fall` the foot of its waterfall. */
  lough?: { centre: THREE.Vector3; radius: number; level: number; shore: Spot; fall: THREE.Vector3 };
  /** A cave in the sea cliff, only to be rowed into: the middle of its mouth at the waterline (`yaw` the way in), the middle of its chamber, and where she steps out, facing the carving. Its floor is in `heightAt` only while she is near it and low down, so nothing should measure it at the start. */
  cave?: { mouth: Spot; middle: THREE.Vector3; beach: Spot; radius: number; level: number };
  /** The Gaelic pitch: middle of the field, `yaw` along its length towards the main goal. Level, short grass, nothing growing on it. */
  pitch?: Spot & { length: number; width: number };
  /** The old handball alley: the middle of its floor, `yaw` toward the front wall. Level gravel from 12 m behind to 7 m ahead and 4.6 m each side. */
  alley?: Spot;
  /** Manus Friel's field on the north side. The spot is where she comes in to it, facing him. He lies at `body`, turned `lie`, along the foot of the wall between
   *  his land and Packie's. Each clue is where she has to stand near to look at it, all within 14 m of him and at least 2.5 m apart. */
  farField?: Spot & { body: THREE.Vector3; lie: number; clues: Record<'stick' | 'moss' | 'raddle' | 'docket', THREE.Vector3>; /** The things themselves, where `clues` is where to stand for them */ lies?: { stick: THREE.Vector3; moss: THREE.Vector3 }; /** Where one stands at his grave, facing the cross, once he is `buried` */ grave?: { position: THREE.Vector3; yaw: number } };
  /** The old coastguard lock-up near the pier: outside its door, `yaw` in to it. `cell` is where she stands inside, with the door shut; `table` the middle of the table in the outer room,
   *  she sits on the side at `yaw`. The spots inside are where she has to stand. */
  lockup?: Spot & { cell: Spot; door: THREE.Vector3; window: THREE.Vector3; /** Outside the window, where somebody can stand and be seen from the cell. */ under: Spot; wall: THREE.Vector3; bunk: THREE.Vector3; table: Spot };
  /** The blue door in the village: the house that was Una's. The spot is on its step, facing out. */
  una?: Spot;
  /** The yellow door beside it, which is Nóra's. */
  nora?: Spot;
  /** On open strand, above the weed: the mark of Condy's keel, and `yaw` out to sea. 60 m or more from the pier. */
  keel?: Spot;
}

export type Biome = 'sea' | 'beach' | 'meadow' | 'moor' | 'rock' | 'cliff' | 'summit' | 'seabed';

export interface World extends Module {
  sites: Sites;
  colliders: Collider[];
  /** Ground height in metres, matching the drawn mesh within 5 cm. Must be cheap: called hundreds of times a frame. */
  heightAt(x: number, z: number): number;
  biomeAt(x: number, z: number): Biome;
  surfaceAt(x: number, z: number): Surface;
  /** How far into the sea cave a place is, 0 outside .. 1. */
  inCave?(x: number, z: number): number;
  /** What a day of the week leaves behind on the island: see src/saga/types.ts. */
  /** One of the named skies in world/looks.ts, or null for the day's own, over so many seconds. Gives back the one it takes the place of. */
  look?(name: Look | null, seconds?: number): Look | null;
  leave?(what: 'boards' | 'smoke' | 'flock' | 'boats' | 'colours' | 'fire' | 'light' | 'music' | 'week', on: boolean): void;
  /** The far field, by stage of the case. `before`: his field as he kept it. `found`: the clues are lying in it, and the keel mark is on the strand. `after`: only the field,
   *  with both sides of the wall mended and his cap on it. Null hides what belongs to the case. */
  farField?(stage: 'before' | 'found' | 'after' | 'buried' | null): void;
  /** Inside the lock-up: draws the room, the lamp and the rain, and hides what is overhead. The door of the cell shut or open. */
  lockup?(inside: boolean, shut?: boolean): void;
  /** The cell door on its way: how far open, 0 to 1, and how far up off its hinges, in metres. `lockup` puts it back. */
  cellDoor?(open: number, up: number): void;
  /** The dealer's boat, at the pier or not. To sail it, see `world.object.userData.condy`. */
  condy?(on: boolean): void;
  /** How well she is hidden crouching at a place, 0 in the open .. 1. */
  coverAt?(x: number, z: number): number;
  /** One clue, once she has it: taken away, or left as it was. */
  taken?(clue: 'stick' | 'moss' | 'raddle' | 'docket' | 'keel'): void;
  /** How much of the mark of the keel somebody has rubbed out with his boot, 0..1, from the sea up. Half of it is always left. */
  rubbed?(k: number): void;
  /** The mainland takes its turn where the island stands, so ask `where` before using an island position. */
  readonly where?: 'island' | 'mainland';
  /** To be called in the dark. The ground, the colliders and the paths are the other ones once it resolves. */
  travel?(to: 'island' | 'mainland'): Promise<void>;
  /** South-west Donegal, squeezed: from the cliffs of Slieve League over Glengesh Pass to Maghera strand. */
  mainland?: { sites: Record<'quay' | 'slip' | 'strand' | 'caves' | 'glenFoot' | 'glenTop' | 'bunglass' | 'summit', Spot>; road?: THREE.Vector3[]; /** The stream down Glengesh and out to the strand, from its top. */ burn?: { x: number; y: number; z: number }[]; /** The path up along the cliffs, ending at `summit`. */ climb?: THREE.Vector3[]; /** Doorsteps of the thatched houses, facing out. */ doors?: Spot[] };
  /** Where a brazier has been lit. */
  setBrazier(index: number, lit: boolean): void;
  /** Make a singing stone glow, 0..1 (the core animates it). */
  setChimeGlow(index: number, glow: number): void;
  /** Direction of the sun or moon and its colour, for the core's light shafts. */
  sky: { sunDirection: THREE.Vector3; sunColor: THREE.Color; fogColor: THREE.Color };
}

/* ---------- the Gaelic pitch (src/gaa) ---------- */

/** Football and hurling practice. The core calls it, and hands over the player and the camera while `active`. */
export interface Sport extends Module {
  /** Where somebody can stand and look on without being in the way: puts it in `out`, and returns which way they face. */
  onlooker?(out: THREE.Vector3): number;
  /** Whatever stands about for it, which stops walkers too. */
  colliders: Collider[];
  /** True from taking it up until it ends. The core stops walking, jumping and following. */
  active: boolean;
  /** Which of the instructions in ui/howto.ts fit what is being played now, when it is not the ones under its id. */
  readonly manual?: string;
  /** What there is to do, for the top of the screen, and which way it is: 0 is up the picture, clockwise. */
  readonly quest?: { text: string; turn: number } | null;
  /** Starts at once, for someone who came straight from the title. `how` is a short way of playing it, on Pattern Day. */
  begin?(how?: string): void | boolean;
  /** Race against this run from now on, or against her own best again. */
  chase?(run: string | null): void;
  /** What E would do here, or null. Asked every frame while not active. */
  prompt(position: THREE.Vector3): string | null;
  /** E was pressed while `prompt` gave a label. */
  use(): void;
  /** Called every frame while active, before update. It reads the input, moves state.player and ends itself. */
  play(dt: number, input: Input): void;
  /** Camera while active: fills both and returns the field of view. */
  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number;
  /** Anything else, such as leaving through a menu or a scene starting. */
  stop(): void;
  /** Leaves what it is played with standing at a place, for the story, and puts it back. The bicycle does. */
  prop?: { stand(at: { x: number; z: number }, yaw: number): void; stow(): void };
}

/** The pitch and its goals. */
export type Gaa = Sport;

/** Something to take up on the island for its own sake, with a place, a prompt and a button on the title. */
export interface Pastime {
  /** Also the title button's id. */
  id: string;
  /** The title button, after "Or go straight to". */
  label: string;
  sport: Sport;
  position: THREE.Vector3;
  /** How far from `position` its prompts can show. */
  radius: number;
  /** Where the title sets her down. */
  start: { x: number; z: number; yaw: number };
  /** The hour when they come straight from the title, 0..1, and how many lamps are lit by then. */
  hour: number;
  lit?: number;
  /** Prompts with a higher rank win. The pitch is 3, a place to sit 2. */
  rank?: number;
  /** Its name on the chart, unless the chart draws it already. */
  chart?: string;
  /** It is over on the mainland. */
  abroad?: boolean;
  /** Its prompts also show to someone on a pony. */
  mounted?: boolean;
}

/* ---------- life ---------- */

export type DogCommand =
  | { do: 'follow' }
  /** Run ahead in stages toward `to`, waiting and looking back so the player can keep up. */
  | { do: 'lead'; to: THREE.Vector3 }
  /** Go to `at`, sniff, dig for about two seconds, then emit dog:dig. */
  | { do: 'dig'; at: THREE.Vector3 }
  /** `look` is what he keeps his eyes on, in place of her. */
  | { do: 'sit'; at?: THREE.Vector3; yaw?: number; look?: THREE.Vector3 }
  | { do: 'howl' }
  /** Keep goal: stand at `at` facing `yaw` and shuffle across to stay in line with `ball`, which the caller keeps up to date. */
  | { do: 'guard'; at: THREE.Vector3; yaw: number; ball: THREE.Vector3 }
  /** Spring so that his chest reaches `at` in `seconds`, then land, get up and go back on guard. */
  | { do: 'dive'; at: THREE.Vector3; seconds: number }
  /** Run after `ball`, pick it up and bring it to `to`, both kept up to date by the caller. Emits dog:pickup and dog:drop. */
  | { do: 'fetch'; ball: THREE.Vector3; to: THREE.Vector3 }
  | { do: 'pet' }
  /** Working sheep: go to `at` with his eye on `eye`, at `pace` metres a second, 0 to lie down. The caller keeps all three up to date. */
  | { do: 'herd'; at: THREE.Vector3; eye: THREE.Vector3; pace: number }
  /** Curled in the player's satchel while gliding. */
  | { do: 'ride' };

export interface Pony {
  readonly position: THREE.Vector3;
  yaw: number;
}

/** A pony with the keeper on its back. The core writes where it goes before each life.update; life animates the rest. */
export interface Ride {
  readonly position: THREE.Vector3;
  yaw: number;
  /** Metres a second along yaw; negative backs up. */
  speed: number;
  grounded: boolean;
  velocityY: number;
  /** Where the keeper sits. Read only. */
  readonly seat: THREE.Vector3;
  /** Climb down. Returns a clear spot beside the pony. */
  dismount(): THREE.Vector3;
}

export interface Ponies {
  /** The rideable pony within reach, if any. */
  near(position: THREE.Vector3, reach?: number): Pony | null;
  /** Climbs on, over about 0.9 seconds. */
  mount(pony: Pony): Ride;
  /** Sends any animal grazing at `at` off a little way, where two people have stopped to talk. */
  makeWay?(at: THREE.Vector3): void;
}

export interface Life extends Module {
  readonly ponies: Ponies;
  readonly people?: People;
  /** A rower in each of the two other boats of the currach race. Nobody is made until the first `set`. */
  crews?: { set(i: 0 | 1 | GuestId, boat: Afloat): void; clear(): void };
  /** What the sea has to show somebody in a boat, when it is asked. Each says whether it could. */
  readonly sea?: {
    /** Dolphins at her bow, for so many seconds. */
    dolphins(boat: Afloat, state: GameState, seconds: number): boolean;
    /** A boat that swimming seals are to keep clear of, wherever it goes. */
    clearOf(boat: THREE.Vector3): void;
    /** Gannets, diving on a shoal at `at`. */
    gannets(at: THREE.Vector3, seconds: number): boolean;
  };
  /** A stick or a ball to throw for him, in her left hand until it is thrown. */
  readonly toy?: {
    /** Live. */
    readonly position: THREE.Vector3;
    readonly state: 'none' | 'hand' | 'air' | 'ground' | 'water' | 'mouth';
    readonly kind: 'stick' | 'sliotar';
    /** 0..1 how far back her arm is. */
    charge: number;
    /** Seconds since the arm came over, or -1. */
    readonly tossed: number;
    take(kind?: 'stick' | 'sliotar'): void;
    throw(yaw: number, power: number): void;
    /** He finds one a few metres off and brings it. False if there is no good ground. */
    offer(state: GameState): boolean;
    /** Lying within reach, and he has finished with it. */
    near(at: THREE.Vector3): boolean;
    clear(): void;
  };
  /** The way to a place from anywhere, over ground that can be walked. It has to be grown until it is finished. */
  way?(goal: THREE.Vector3): { finished: boolean; grow(steps: number): void; from(x: number, z: number): number; path(x: number, z: number): { x: number; z: number }[]; clear(way: { x: number; z: number }[]): { x: number; z: number }[]; along(x: number, z: number, ahead: number, out: THREE.Vector3): boolean };
  command(command: DogCommand): void;
  /** Neither of them is to be seen, for pictures of the island after she has left it. */
  away?(on: boolean): void;
  /** He goes to whoever is lying at `at`, nudges him, and lies down beside him with his chin on his paws, whatever else he is told, until null. */
  mourn?(at: THREE.Vector3 | null): void;
  /** He pricks up his ears and looks round at something heard. */
  hark?(at: THREE.Vector3): void;
  /** Put the dog somewhere at once, for the opening and for scenes. */
  placeDog(position: THREE.Vector3, yaw: number): void;
  /** Makes somebody new, dressed like that, for a game to place and pose. `keep` is told of all there is to throw away after. */
  folk?(look: FolkLook, keep: <T extends { dispose(): void }>(t: T) => T): Folk;
  /** Puts her in other clothes for a game, with a number to go on her back. Null puts her coat back on. */
  change?(look: FolkLook | null, badge?: THREE.Object3D): void;
  /** The five keepers playing outside the pub. `spot` is the middle of the yard, facing away from the door. */
  session?(spot: Spot, on: boolean): SessionPlayers | null;
  /** Makes one more piece of them ahead of time. True when they are all there, and can be seated without a wait. */
  readySession?(): boolean;
  /** Where a ball sits in his mouth. */
  dogMouth?(out: THREE.Vector3): THREE.Vector3;
  /** The top of her left (1) or right (-1) shoulder, on the coat, as she stands now. */
  shoulder?(side: 1 | -1, out: THREE.Vector3): THREE.Vector3;
  /** The sheep of the trial, moved by it. `graze` 0..1 is how far down their heads are. */
  flock?: { set(i: number, x: number, z: number, yaw: number, speed: number, graze: number): void; clear(): void };
  /** Three ponies with riders up, for the race on the strand. Nothing is made until the first `set`. */
  racers?: { set(i: number, x: number, z: number, yaw: number, speed: number): void; clear(): void; reach?(i: number, at: THREE.Vector3 | null, how: 'clap' | 'cap'): void };
  /**
   * Calls back for every animal that can be seen now, near enough to matter (about 150 m; whales 400 m).
   * `middle` is the middle of its body and is reused, `size` its largest dimension in metres. Used by the camera and its album.
   */
  sights?(each: (kind: SightKind, middle: THREE.Vector3, size: number) => void): void;
  /** The four on the lough. `list` holds live positions. */
  swans?: {
    readonly list: readonly { position: THREE.Vector3; yaw: number }[];
    /** Necks up, bills open. */
    sing(on: boolean): void;
    /** They fly in and settle close round this point on the water, facing the shore. Null lets them go. */
    come(to: THREE.Vector3 | null): void;
    /** 0 swans, 1 four children standing in the water. The core moves it. */
    turned: number;
  };
  /** World position of the lantern's flame; the core puts the light there. */
  lanternPosition(out: THREE.Vector3): THREE.Vector3;
  /** She says this: her lips, face and free hand go with the words. Nothing is heard. */
  say?(text: string): void;
  /** Her own face, the same way. */
  feel?(mood: Mood, strength?: number): void;
}

/** The eight who come over once the lamps can be seen from the mainland (src/story/people.ts). They work, walk and wave by themselves. */
export interface People {
  /** Everybody, and what stands beside them: Sorcha's boat, Delia's table. */
  readonly object?: THREE.Object3D;
  /** Rounds on the ground that push her away: people, and their things. */
  readonly solid?: readonly { x: number; z: number; r: number }[];
  /** Everyone, in the order of the story. `here` once they have come and can be met; `position` is theirs, and moves. */
  readonly list: readonly { id: PersonId; position: THREE.Vector3; yaw: number; here: boolean }[];
  /** Those who are not of the eight. `here` only while `gather` has put them somewhere, and never found by folk or for the count of eight. */
  readonly guests?: readonly { id: GuestId; position: THREE.Vector3; yaw: number; here: boolean }[];
  /** How many lamps are lit, at the start and whenever it changes. Who has come depends on it. Nobody pops in where she can see. */
  lit(count: number): void;
  /** Leaves off work and turns to her, until somebody else or nobody (null) is being talked to. */
  talk(id: AnyId | null): void;
  /** The eyes of whoever she is talking to, in `out`. False when it is nobody. */
  facing?(out: THREE.Vector3, id?: AnyId): boolean;
  /** Puts some of them somewhere for a scene, to stay and be talked to there. Null sends everybody home. With `now` they are there at once, for while the picture is dark. */
  gather?(places: Gathered[] | null, now?: boolean): void;
  /** Sorcha keeps her brush to this place along the boat, in metres from the middle of it, or goes back to where she likes with null. */
  tar?(along: number | null): void;
  /** Two or three of them stand and talk along her way, and this is what about. Null leaves them to themselves. */
  gossip?(g: Gossip | null): void;
  /** Metres to those who are about to be overheard, or are being, or infinity when there is nobody. */
  aside?(): number;
  /** Who she is on her way to for the story. They stay where they work, and nobody calls on them. Null once she has been. */
  keep?(id: AnyId | null): void;
  /** With true, all eight live on the island whatever is lit. */
  home?(all: boolean): void;
  /** Hands and head, for as long as a line of theirs is up. */
  speak(id: AnyId, seconds: number): void;
  /** A step back and a turned head, from somebody who has been named. */
  flinch?(id: AnyId): void;
  /** Their face goes to this, over half a second or so, and stays there until it is told otherwise. Strength is 0 to 1. */
  feel?(id: AnyId, mood: Mood, strength?: number): void;
  /** One of them walks at her right side with a hand on her arm, wherever she goes, until null; then they stay where they are. Goes with her gesture `led`. */
  escort?(id: AnyId | null): void;
  /** The eight of them are indoors for now, or out again */
  hide?(on: boolean): void;
  /** Turns from everybody and runs flat out to a place. What it returns says whether they are there yet. */
  flee?(id: AnyId, to: THREE.Vector3): () => boolean;
  /** Takes the real thing out and holds it up to be seen, looking at it and at her, for as long as it is talked about. Null puts it away. Nothing happens for what nobody could hold (cups, plate, gap, statements). */
  show?(id: AnyId, what: Exhibit | null): void;
  /** Both hands down in their pockets whatever they are saying, then out for everybody to see, slowly. Null leaves their hands to them again. */
  palms?(id: AnyId, how: 'in' | 'out' | null): void;
  /** Gráinne has Nóra's good scarf on, or has not. */
  scarf?(on: boolean): void;
  /** Walks somebody `gather` has put somewhere to another place, round walls, at `pace` metres a second (0.8 if not given), still in the same pose. They stay there until they are gathered elsewhere; null stops them where they are. What it returns says whether they are there yet. */
  stroll?(id: AnyId, to: THREE.Vector3 | null, pace?: number): () => boolean;
  /** Sits them on the middle thwart of a boat, to go wherever it goes, down included. Null gives them back. */
  aboard?(id: AnyId, boat: THREE.Object3D | null, at?: THREE.Vector3, hold?: 'knee' | 'rail' | 'oar' | 'coat'): void;
  /** Hands one of them over, to be placed and posed by somebody else until `back`. Null if they have not come, or are busy. */
  borrow?(id: AnyId): Borrowed | null;
  /** Tadhg against Bosun, on foot. `done` when both are there. */
  race?(to: THREE.Vector3, done: () => void): void;
  /** The ewe Packie is short of: where she strayed to, and whether she is coming along behind the dog. Null `at` puts her away. */
  ewe?: { position: THREE.Vector3; stray(at: THREE.Vector3 | null, yaw?: number): void; lead(on: boolean): void };
}

/** What the eight have to say to each other in the week, for whoever stands them together. src/saga/overhear.ts has it. */
export interface Gossip {
  /** The next talk whose speakers `can` all be there, or null when there is none or it is no time for it. */
  next(can: (id: PersonId) => boolean): Overheard | null;
  /** The first line of it has been said: it will not come round again. */
  begun(o: Overheard): void;
  /** False means leave off: the story is talking, or a scene is on. */
  readonly open: boolean;
  /** Where she is bound for, so that they can be standing somewhere on her way. */
  readonly goal: THREE.Vector3 | null;
  /** Metres within which it is murmured at all. */
  readonly earshot: number;
}

/** `away` is nowhere to be found. `write` is the sergeant at the table in the lock-up; `confess` is standing in front of it, each in their own way. `grip` is standing over somebody who sits, with a hand on their shoulder. `lie` is Manus on his back under his own coat, for good. `bun` and `leaving` are the county man's: eating at the edge of the band, and stood with his case and a loaf, which he keeps when `stroll` walks him off. */
export interface Gathered { id: AnyId; at: THREE.Vector3; yaw: number; pose: 'stand' | 'sit' | 'sleep' | 'dance' | 'wave' | 'away' | 'lie' | 'write' | 'doze' | 'confess' | 'grip' | 'bun' | 'leaving' }

export interface Borrowed {
  readonly rig: Rig;
  /** Against the keeper's own height. */
  readonly tall: number;
  /** Every frame: where they stand now, once the bones are set. */
  stand(at: THREE.Vector3, yaw: number, dt: number): void;
  back(): void;
}

/** The animals the album has a page for. */
export type SightKind =
  | 'dog' | 'sheep' | 'pony' | 'donkey' | 'deer' | 'goat' | 'fox' | 'hare' | 'seal' | 'crab'
  | 'puffin' | 'gannet' | 'gull' | 'eagle' | 'owl' | 'dolphin' | 'whale' | 'shark' | 'otter' | 'swallow' | 'swan';

/* ---------- audio ---------- */

export interface Audio extends Module {
  /** Call from a click or tap. */
  /** Call from a press. `begun` is what an earlier press already started, before there was anything to play. */
  start(begun?: AudioContext | null): Promise<void>;
  setVolume(master: number, music: number, effects: number): void;
  /** The four stones' notes, also used when the island sings the tune. index 0..3. */
  playChime(index: number, position: THREE.Vector3): void;
  /** Duck everything for a scene, 0 normal .. 1 silent. */
  setDuck(amount: number): void;
  /** Nobody is talking to her, and no music is playing that a scene or a game depends on: people may talk among themselves. Always true before the first press. */
  idle(): boolean;
  /** Everything she can hear, as a stream to record. Null before the first press. */
  stream(): MediaStream | null;
}

/* ---------- story ---------- */

/** What there is to say in O'Boyle's. */
export interface PubWords {
  first: StoryLine[];
  again: StoryLine[];
  leave: StoryLine[];
  map: StoryLine[];
  dresser: StoryLine[];
  fire: StoryLine[];
  /** Before the ending, and after it. */
  bar: { before: StoryLine[]; after: StoryLine[] };
  sit: StoryLine[];
  /** In the order of the state's lights: before that lamp is lit, and after. */
  portraits: { name: string; before: StoryLine[]; after: StoryLine[] }[];
  /** Other ways of saying each, for the second visit and the tenth. `After` is after the ending. */
  more?: PubMore;
}

export interface PubMore {
  /** Coming in before any lamp is lit, when there was no music on the road. */
  early: StoryLine[][];
  again: StoryLine[][];
  enterAfter: StoryLine[][];
  leaveEarly: StoryLine[][];
  leave: StoryLine[][];
  leaveAfter: StoryLine[][];
  map: StoryLine[][];
  dresser: StoryLine[][];
  fire: StoryLine[][];
  barBefore: StoryLine[][];
  barAfter: StoryLine[][];
  sit: StoryLine[][];
  sitAfter: StoryLine[][];
  /** A sixth nail on the wall, lower than the rest. Nothing hangs on it until the end. */
  nail: { before: StoryLine[]; after: StoryLine[] };
}

/** What is on a face while something is said. */
export type Mood = 'calm' | 'warm' | 'worried' | 'afraid' | 'angry' | 'grieving' | 'lying' | 'shut';

/** Things held up to be looked at while they are talked about: drawn in src/saga/exhibit.ts. */
export type Exhibit = 'hands' | 'unsent' | 'tides' | 'statements' | 'row' | 'raddle' | 'plan' | 'order' | 'rule' | 'bundle' | 'blank' | 'gap' | 'whistle' | 'will' | 'sworn' | 'lantern' | 'dublin' | 'nobox' | 'noras' | 'ticked' | 'cups' | 'plate' | 'raining' | 'sunday' | 'shoe' | 'ticket';

export type Tale = 'tory' | 'eye' | 'foretold' | 'tower' | 'robbed' | 'over' | 'forge' | 'stranger' | 'iron' | 'afraid' | 'home' | 'dan' | 'boards' | 'turned';
export interface StoryLine {
  text: string;
  /** Held up for as long as this line is on. The same one on the next line stays up. */
  show?: Exhibit;
  /** Something they point at or talk about, which the picture goes to for this line. */
  view?: 'dog' | 'homes' | 'isle' | 'name' | 'hill' | 'over' | 'cave' | 'lit' | 'dark' | 'inside' | 'asleep' | 'awake' | 'call' | 'grief' | 'county' | 'seat' | 'ewe' | 'palms';
  /** One picture of the old story, in the smoke over the fire. The same one on the next line stays up. */
  tale?: Tale;
  /** Something to be heard from when this line comes up, a little ahead of the words about it. Nothing is seen. */
  hear?: 'engine' | 'engine-stops';
  /** How they look as they say it, and until they say something else. */
  mood?: Mood;
  /** Seconds on screen. */
  hold?: number;
  /** Whose it is, when it isn't hers. Goes in front of it. */
  who?: string;
  /** As it comes up, and as it goes. */
  shown?: () => void;
  gone?: () => void;
}

export type BeatId =
  | 'opening' | 'whistle' | 'dog-found' | 'first-flame' | 'flame-lost'
  | 'strand-door' | 'strand-lit' | 'first-glide'
  | 'moor-door' | 'shard-1' | 'shard-2' | 'shard-3' | 'moor-lit'
  | 'cliff-launch' | 'cliff-missed' | 'cliff-door' | 'cliff-lit'
  | 'chimes-found' | 'chimes-wrong' | 'tide-turned' | 'tide-door' | 'tide-lit'
  | 'summit-climb' | 'summit-door' | 'summit-gather' | 'gap' | 'sunrise' | 'after';

/** Small things she remarks on, once each, when she meets them. */
export type AsideId =
  | 'wreck' | 'sheep' | 'seal' | 'hare' | 'puffin' | 'dolphin' | 'whale' | 'heather' | 'high' | 'swim' | 'rain' | 'idle' | 'dusk' | 'wall' | 'fire' | 'thorn'
  | 'pitch' | 'point' | 'two' | 'goal' | 'wide' | 'saved'
  | 'ride' | 'gallop' | 'pony' | 'stag' | 'deer' | 'goat' | 'fox' | 'eagle' | 'owl' | 'grove' | 'otter' | 'swallow' | 'lough'
  | 'tau' | 'turf' | 'tower' | 'grave'
  | 'album' | 'albumFull' | 'afloat' | 'offshore' | 'shark' | 'seals' | 'rainbow';

/** Where each instrument of the session is. */
export interface SessionPlayers {
  fiddle: THREE.Vector3;
  flute: THREE.Vector3;
  concertina: THREE.Vector3;
  bodhran: THREE.Vector3;
  pipes: THREE.Vector3;
}

export type VisitId = 'well' | 'ogham' | 'pub' | 'sit' | 'castle' | 'currach';

export interface Card {
  title: string;
  text: string;
  /** Strokes of an SVG on a 120 by 90 sheet, drawn in ink above the words. Ours only: it is not escaped. */
  art?: string;
  /** Who wrote it and when, e.g. "Peg Gannon, the Blind Light". */
  from?: string;
}

/** Words for the currach and the five lobster pots round the coast. */
export interface BoatWords {
  /** The first time out. */
  launch: StoryLine[];
  /** Exactly five, in the order she lifts them, wherever she starts. */
  pots: { id: PotId; name: string; lines: StoryLine[] }[];
  all: StoryLine[];
  /** A long way out. */
  far: StoryLine[];
}
export type PotId = 'crab' | 'boot' | 'sliotar' | 'lobster' | 'bottle';

export interface Story {
  tagline: string;
  lightNames: Record<LightId, string>;
  dogName: string;
  /** Optional finds: exactly ten, in the order of `sites.pages`. */
  pages: (Card & { id: string })[];
  /** Shown when a light is lit: the keeper's own page, then the watch book page for that count. */
  keeperCards: Record<LightId, Card>;
  /** Exactly five, by how many lights are lit (1st..5th). */
  watchCards: Card[];
  /** The line the player writes at the very end: "All in." */
  lastCard: Card;
  beats: Record<BeatId, StoryLine[]>;
  /** One to three ways of saying each. */
  asides?: Partial<Record<AsideId, StoryLine[][]>>;
  /** What she says of the same things during the week, where it differs. */
  weekly?: Partial<Record<AsideId, StoryLine[][]>>;
  /** What she says when she does something at a place. Several variants each. */
  visits?: Partial<Record<VisitId, StoryLine[][]>>;
  boat?: BoatWords;
  /** The race on the strand: at the line, and coming home first or not. */
  race?: { ready: StoryLine[]; won: StoryLine[]; lost: StoryLine[] };
  /** The sheepdog trial: all five in the pen, or the time gone. */
  trial?: { penned: StoryLine[]; late: StoryLine[] };
  lir?: LirWords;
  /** Inside the pub. */
  pub?: PubWords;
  /** The four-note tune as stone indexes, for this seed. */
  tune(rng: Rng): number[];
  /** Short lines for the end card. */
  ending: string[];
}
