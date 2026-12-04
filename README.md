# Leash Lane

**A dog-walking runner where the dog sets the pace.** *Hold on. He found a shortcut.*

Leash Lane is a stylized 3D runner for the desktop browser. Your dog runs ahead with its own pace and habits; you hold the leash, steer, jump, duck, and read what the dog is about to do. The first playable demo covers a neighborhood run with your own mixed-breed dog and a trial walk with Milo the beagle.

The full design — campaign, shop, daycare park, staff, dog collection and story — is in [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md).

## Run it

Requirements: Node.js 20+ and npm.

```bash
npm install
```

```bash
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173). For a production build:

```bash
npm run build
```

```bash
npm run preview
```

Other scripts: `npm test` (route validation and rule tests), `npm run typecheck`.

## Controls

| Action | Key |
| --- | --- |
| Steer | A / D or Left / Right |
| Jump | Space |
| Duck | Hold S or Down |
| Release the leash (ends the run) | E |
| Pause / resume | Esc |
| Retry from results | Enter |

Menus work with Tab / arrow keys and Enter.

## Demo progression

1. **Play** on a fresh profile drops you straight into **First Walk**, already moving along the sidewalk with your dog. Three short prompts teach steering, jumping and ducking. Cars come toward you in the road: you can cross, but a car (or a parked one) ends the run. Bumping into a pedestrian only makes you wobble. The pickups on the route are the shop's flyers.
   - **Cats and squirrels:** when your dog spots one across the street, it freezes and barks, then bolts straight into the road and drags you along. When the red prompt appears, steer **away** from the animal (the key it shows) to brace and hold the dog back.
2. After the walk you arrive at your late aunt's **pet shop** with the daycare yard next to it. This is home base between runs:
   - **Job board:** every run has a reason — a delivery to an address, a supply run to Market Square, a paid walk to the park, or Nadia's trial walk with Milo. Up to two jobs fit in a day. From day 2 jobs come as *Busy streets* or *Rush hour*: faster pace, more traffic and more cats, a longer route and better pay. Finish a paid job without stumbling for a tip.
   - **Counter:** a customer describes what they need; hand over the right item from stock.
   - **Supplier:** order stock with cash, then pick it up with a supply run.
   - **Yard:** it starts overgrown and full of junk. **Tidy up the yard** (€5, takes part of the day) step by step; a tidier yard earns more from daycare. Buy a water bowl, a play tunnel or a fence extension; place, move (click), rotate (R) and put away (Delete) with the mouse.
   - **Views:** Outside / Inside the shop / Yard buttons at the top, or click the shop or the yard. Esc steps back out. The empty lots to the right of the yard are where the park grows.
   - **Next part of the day:** morning → daytime → late afternoon (owners collect their dogs and pay) → evening (your dog goes to its doghouse) → next morning.
   - **Evening walk:** a Free Run with any unlocked dog.
3. Finish **Milo's trial** from the job board and he comes to daycare every morning; you can also take him on paid walks and evening walks. He smells the bakery across the street about 7 seconds before your own dog would notice it, waits for a gap in the traffic and pulls you over the road.
4. Flyers bring more customers the next day; reputation unlocks more stock and yard items.

## Where to tune things

| What | Where |
| --- | --- |
| Leash slack/limits, grip window, pull strength, walker steering, jump, duck, stumble, camera, cats and squirrels, difficulty | `src/config/tuning.ts` |
| Dog pace, turn speed, pull, persistence, notice distances, interests, chasing | `src/content/dogs.ts` |
| Obstacle sizes and severities (collision and models share these) | `src/content/obstacles.ts` |
| Route segments (walls, obstacles, flyers, dog interests, prompts) | `src/content/segments.ts` |
| Shop items, prices, yard items, jobs, customers, daycare clients | `src/content/business.ts` |
| Day, jobs, stock, counter, yard rules | `src/core/business.ts` |
| Layouts, Free Run pool and rotation | `src/content/layouts.ts` |
| All English text | `src/content/strings.ts` |

**Adding a route segment:** write a template in `segments.ts` (authored with its shortcut on one side; `mirror` flips it), register it in `SEGMENTS`, then add it to a layout or `FREE_RUN_POOL`. Run `npm test`: the route tests drive a scripted player down the left, right and dog-chosen branch of every fixed layout with both dogs and fail on any hit or unfinished run.

## Debugging

- Add `?debug=1` to the URL (or press **F3**) for an overlay with FPS, layout id, seed, segment, walker/dog positions, dog state and leash state.
- With `?debug=1`, the browser console exposes `__leashLane`:
  - `__leashLane.setAutopilot('left' | 'right' | 'dog' | null)` lets the scripted player drive the current run.
  - `__leashLane.setTimeScale(3)` speeds up the simulation.

## Resetting local progress

Use **Settings → Reset progress** in the game, or run this in the browser console:

```js
localStorage.removeItem('leash-lane.save')
```

Progress is a versioned, validated `localStorage` record (`leash-lane.save`). If it is missing or malformed the game starts a fresh save; if storage is unavailable, play continues and an English notice explains that progress can’t be saved.

## Project layout

```
src/
  main.ts            boot + WebGL check
  game.ts            state machine (title, hub, briefing, playing, pause, results) and loop
  config/tuning.ts   gameplay defaults
  content/           dogs, obstacles, segments, layouts, strings
  core/              simulation (sim.ts), route model, input, save, progression, autopilot
  render/            Three.js scene, characters, leash, world streaming, obstacle models
  ui/                DOM overlays (HUD, prompts, menus)
  audio/             synthesized sound effects
tests/               vitest: route validation, save validation, collision and commit rules
docs/GAME_DESIGN.md  full game design document
```
