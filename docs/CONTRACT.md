# Skerrylight: contract between the areas

Final name: **Skerrylight**. The types in `src/core/types.ts` are the contract; this file explains them. Read both.
If something here gets in your way, message the lead thread ("Build a shareable 3D island adventure"). Additions are easy, renames are not.

## The game (20 to 30 minutes)
You wash up on a drowned-looking island in a gale. A dog finds you. You carry a flame in a lantern from light to light. Each light you kindle lets you turn its beam by hand from the top, burn a hole in the storm, then leap off the gallery and glide away with the dog in your satchel. The dog is the only compass: ask, and it runs ahead.

| # | Light | What makes it different | After it is lit |
|---|---|---|---|
| 1 | strand | Learn: light the lantern at the driftwood fire, climb a short path | Black dawn storm breaks into a silver morning |
| 2 | moor | The dog sniffs out and digs up three buried lens shards | Golden-green afternoon, grass and heather in full colour |
| 3 | cliff | Gusts steal the flame; cross to the sea stack by gliding from the headland | Huge red-gold sunset |
| 4 | tide | Ring four singing stones in the order the island hums; the sea draws back and you walk the seabed | Blue dusk, first stars |
| 5 | summit | Climb at night, turn the great lens to catch all four beams one by one | Aurora, whales, ships' lamps on the horizon, then sunrise |

Skies matter: dayTime runs roughly .22 (opening storm) > .36 > .60 > .735 > .80 > .95 > 1.25 (sunrise). The core speeds time up for about 8 seconds after each light, so clouds and shadows racing across the island must look good.

## Build
- `npm i && npm run dev`. Copy the mount to a local folder and work there. three is pinned at 0.188.0. No other runtime dependencies.
- Published as one HTML file under 16 MB. **No requests at all**: no fetch, CDN, font, texture or sound file. Workers only from blob URLs (avoid them unless they really pay).
- Put a stand-alone page for your area in `demo/<area>.html` + `demo/<area>.ts` with orbit controls, so you can look at your work without the rest. Expose `window.__demo` to jump to views for screenshots.
- Copy finished source back into your own folder on the mount often. Working beats finished: land a complete rough version early, then improve it.

## Entry points
```ts
// src/world/index.ts
export function create(ctx: Ctx, progress?: (p: number) => void): Promise<World>
// src/life/index.ts   (ctx.world is set)
export function create(ctx: Ctx): Life
// src/audio/index.ts  (ctx.world is set; makes no sound until start())
export function create(ctx: Ctx): Audio
// src/story/index.ts
export const story: Story
```
Order each frame: core moves player and state > world.update > life.update > audio.update > render.
dt is clamped to 0.05. Never allocate in update.

## Coordinates
Metres, +Y up, sea at y = 0. Island about 1,200 m across, centred on the origin. yaw 0 faces +Z, yaw PI/2 faces +X: forward = (sin yaw, 0, cos yaw).

## Look
Painterly and stylised, not photoreal: strong silhouettes, clean colour, soft gradients, rich light. Think illustrated travel poster of the west of Ireland. The core renders to a half-float target, then applies bloom, light shafts, a filmic tone curve and colour grade. So:
- Use linear HDR values. Things that glow go above 1 (flame 4 to 8, lamp 10 or more); ordinary surfaces stay below 1. Keep `toneMapped` alone.
- Nights must still be playable: blue and readable, never black.

## Lights in the scene (fixed, so shaders never recompile in play)
- world: one DirectionalLight (sun or moon, the only shadow caster, follows the player) and one HemisphereLight.
- core: one PointLight at the lantern.
- Nobody adds others. Braziers, lamps and beams glow through emissive materials, sprites and shader terms.

## Budget (total frame; high / low)
- Triangles 1.2 M / 250 k; draw calls 250 / 100. World gets 80% of it, life 20%.
- Start-up on a laptop under 4 s in all. Yield to the browser between steps so the loading screen moves.
- low has no shadows, little grass, no reflections; it is for phones and must still look lovely.

## World
- Regions that must exist, in this order round the island: a south beach (landing, strand light on a knoll 150 to 200 m away, visible from the landing), inland moor with sheep walls and ruins, high western or northern cliffs, a tidal islet about 120 to 160 m offshore, and a summit of about 150 m near the centre.
- **launch to cliff light**: the launch edge is 50 to 70 m from the stack edge and at least 14 m higher; deep water between. The stack's flat top is at least 26 m across. A brazier stands by the launch and another on the stack.
- **chimes to tide light**: the sea floor on that route lies between -1.5 and -3.2 m, is 14 m or wider, and is dressed (wrack, pools, an old wreck). The sea follows `state.tide`, reaching -4.
- Every `paths` route is walkable: slope under 32 degrees, width 3 m or more, drawn on the ground as a worn trail. Points every 4 to 8 m. Players climb up to 42 degrees and slide off anything steeper.
- Braziers: 9 to 11, about every 130 m of route, each beside something that gives shelter (wall, ruin, boulders). Pages: 10, spread over all five regions, a few off the path at places with a great view. Leave a clear 2 m around every spot.
- The core reads `colliders` for buildings, walls and big boulders, for walking, for shelter from the wind, and for keeping the camera out of walls. The player can stand on their tops. Skip things smaller than 0.6 m.
- You draw lamps, beams, brazier fires and stone glow from `state.lights`, `setBrazier` and `setChimeGlow`. Beams are the star of the game: volumetric-looking, catching rain and mist, sweeping over land and lighting it (a shader term in terrain, sea and plants). When `state.finale` rises, the four beams already point at the summit lamp; the summit light then goes straight up and feeds the aurora.
- Emit `weather:lightning` from the storm.

## Life
- The core owns where the player is; you draw them from `state.player`: walk, run, jump, swim, glide under a patched sailcloth wing, shield the lantern, and the gestures. The figure is about 1.7 m tall, hooded oilskin coat, seen mostly from behind at 4 to 7 m. No detailed face needed.
- You own the dog completely: movement, collisions, footing, moods. It must feel alive when nothing is happening. Never let it block the player or get lost: past 45 m, bring it back out of sight.
- Write `state.dog.position` and `mood` every frame. Emit `dog:bark`, `dog:dig`, `dog:arrived`, `dog:petted`.
- Wildlife returns with each light: 0 a few gulls riding the storm; 1 seals on the beach, waders; 2 sheep, hares, butterflies, larks; 3 puffins and gannets on the cliffs; 4 bioluminescence, dolphins; finale whales. It should be noticeable each time.

## Audio
- Everything is synthesised with WebAudio. Music builds one part per light and must be worth listening to for half an hour. The finale is the full arrangement.
- `playChime` notes come from the main tune, so the puzzle teaches the theme. The four tones must be easy to tell apart.
- Position sounds relative to `ctx.camera`. Thunder follows lightning by distance.
- Page turns, UI taps, flame catching and going out, chimes, digging, footsteps per surface, glide wind, splash: you listen for the events, the core does not call you for each.

## Story
- Warm, spare, a little funny, never twee. Short sentences, readable at a glance while moving: beats of 1 to 4 lines, under 90 characters each; pages of 35 to 70 words.
- Must make sense to someone who skips every page, and reward someone who finds all ten. The last beat should land emotionally.
- Everyone gets the same story and the same tune on an island always called Inishfan ("no two charts of it agree"); the seed changes the land. `tune()` returns the stones' order for this seed.

## Core gives you
`ctx.uniforms` (shared by reference), `ctx.rng(name)`, `ctx.events`. Never call Math.random.

## Story spine (adopted from src/story/OUTLINE.md, read it)
- The dog is **Bosun**. The island is **Inishfan** on every seed.
- The player has a **whistle** (three notes) from the first seconds. It emits `player:whistle`; the dog answers from wherever he is and comes, or shows the way.
- The order of lights is fixed. Keepers and flash patterns:

| id | Name | Keeper | Part | Flash |
|---|---|---|---|---|
| strand | The Landing Light | Josie Breen | concertina | one long every 6 s |
| moor | The Blind Light | Peg Gannon | harp | two quick every 8 s |
| cliff | The Norwegian's Light | Matthias Holm | cello | one slow every 10 s |
| tide | The Glass Light | Fintan Moy | tuned lamp glasses | three quick every 9 s |
| summit | The Singing Light | Brid Lacey | her voice | long, short every 8 s |

- World draws the flash pattern as a pulse in lamp and beam brightness (never below about 45%, so beams stay visible) and gives each tower its own character to suit the keeper.
- Ending: summit lit > `light:lit` > cards > core emits `ending:round` and `finale:start` > audio plays the whole round and emits `ending:gap` at the silence > everything holds its breath, only the whistle key shows > `player:whistle` > audio emits `ending:resolved` > core emits `finale:sunrise`, the island answers, last card.
- `whistle:answered`: if the player happens to whistle in the gap earlier, grass bows, birds lift, the dog sits up.
