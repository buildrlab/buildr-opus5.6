
## Pastimes

Things to take up on the island for their own sake: the pitch, the strand race, the sheepdog trial, the bodhrán. Each is a `Sport` (`src/core/types.ts`)
in a directory of its own, made by `create(ctx, { state, world, life, colliders, screen })`, and joined in `src/main.ts` as a `Pastime` with its place,
its prompts and a button on the title. While `active` is true the core stops walking, jumping, whistling and following, and calls `play(dt, input)` and
`camera(dt, position, target)`; set `active` to false to hand her back. `begin()` is called for someone who came straight from the title. Draw any
scores into `screen` with your own css file, as `src/gaa/hud.ts` does, and keep best results in localStorage under `skerrylight:`.
