# Leash Lane — Game Design Document

> **A dog-walking runner where the dog sets the pace.**
> Tagline: *Hold on. He found a shortcut.*

This document is the reference for the full game and for later implementation passes. Each section is marked:

- **[Shipped]**: in the current playable demo.
- **[Partial]**: some of it is in the demo, the rest is planned.
- **[Planned]**: designed but not implemented yet.

All player-facing text is English. Team discussion can happen in any language, but strings go in `src/content/strings.ts`.

---

## 1. Identity

| | |
| --- | --- |
| Title | Leash Lane |
| Store line | A dog-walking runner where the dog sets the pace. |
| Tagline | Hold on. He found a shortcut. |
| Platform (demo) | Desktop browser, keyboard. TypeScript + Vite + Three.js. |
| Audience | Older players. Grounded and energetic, with no harsh language. |
| Art | Mature, stylized 3D (low-poly in the demo). Recognizable human and dog anatomy, natural colors, strong late-afternoon light, a lived-in neighborhood. |

**Core fantasy.** You are an adult dog walker. The dog runs ahead with its own pace, turning habits and distractions. You hold the leash and keep up. You choose a line, jump, duck, and read what the dog is about to do. The leash links your movement to the dog's. It warns you before the dog pulls and limits how far you can stray.

**The moment to get right** **[Shipped]**: you are running down a residential street. The dog turns its head toward an open green gate on the right. The leash tightens and pulls you sideways. You either follow into the courtyard or hold your line on the avenue. The courtyard has more treats and a low gate bar: the dog fits under it, you have to duck. Commit late and you clip the gatepost, stumble, and probably still make it through.

**Tone.** Most of the humor comes from the walker's body: catching their balance after clipping a crate, landing awkwardly, stumbling into a hedge. The dog is always safe. Dialogue is short, and owners talk like people who know their dogs.

**Setting.** A fictional neighborhood inspired by Bulgarian apartment districts: panel blocks with balconies, kiosks, courtyards behind green gates, small bakeries and cafés, parked cars and imperfect pavement. All place names are fictional and in English.

---

## 2. Loops

### 2.1 A single attempt [Shipped]
1. Choose a story walk or Free Run.
2. Choose a dog when the mode allows it.
3. For an owner's walk, read their goal in one short line.
4. Run through connected street segments. Make route choices, collect treats, handle obstacles.
5. The attempt ends at the finish, when you release the leash, or when you lose your grip after a mistake.
6. Read the result, then choose Retry (Enter), Free Run or Back.

### 2.2 Across attempts [Shipped]
- Try a shortcut you missed last time. Shortcuts and layouts rotate between attempts.
- Take another dog on a familiar map and feel how its habits change the timing.
- Beat your personal best for a dog on a map.

### 2.3 Across the campaign [Planned]
You inherit an old pet shop with a yard beside it, and you have very little money. Walking dogs and working the counter slowly bring in customers. The yard becomes a daycare park. Good walks lead to recommendations and invitations outside the neighborhood. Once the business can pay for a shift, you hire help and spend more time out on runs. The campaign ends with the official opening of the finished park, with familiar people and dogs returning for the event.

Shop and park activities are short and sit between runs. The way back into the next route is always one or two inputs away.

---

## 3. Controls and movement [Shipped]

| Action | Key |
| --- | --- |
| Steer | A / D or Left / Right |
| Jump | Space |
| Duck | Hold S or Down |
| Release the leash (ends the run) | E |
| Pause / resume | Esc |
| Retry from results | Enter |

- **Continuous steering.** The walker moves smoothly across the whole street width, including every point between obvious lines. There are no fixed lanes. Acceleration and deceleration give the walker some weight without input lag.
- **Four actions only:** steer, jump, duck, release. There is no brake and there are no dog commands. A light hit briefly slows the pair.
- **Jump:** a clear takeoff, airborne phase and landing. A jump pressed up to 0.14 s before landing is buffered. Holding duck in the air pulls the walker down faster.
- **Duck:** changes the walker's collision height, not just the animation (1.78 m standing, 1.12 m ducked). Standing up under a bar collides.
- **Focus.** Gameplay keys never scroll the page. Losing focus or hiding the tab pauses the run and clears held keys. Key-repeat events never count as presses, so a key held across a pause does nothing until it is pressed again.

---

## 4. The leash system [Shipped]

### 4.1 Actors
The dog and the walker have separate positions in route space (`s` along the street, `x` across it). The dog stays a lead distance ahead and follows its own lateral line. The walker moves forward with the dog's pace and sideways from player steering plus leash drift. The visible leash runs from a stable hand attachment to the dog's harness.

The simulation is deliberately lightweight. There is no rope physics. Leash behavior depends on the sideways offset `dx` between dog and walker:

| `dx` | State | What the player sees | What the player feels |
| --- | --- | --- | --- |
| below slack (1.1 m) | Slack | Curved, sagging leash, relaxed run | Full lateral control |
| dog notices something | Cue | Head turns toward the opening. Nose drops for a scent. Tail up, ears perk. | Time to read the choice |
| slack to max (2.6 m) | Tension | Straight leash, arm extends toward the dog, torso turns | A sideways nudge toward the dog |
| beyond max | About to lose grip | Leash trembles and turns orange, arm shakes, screen edges glow | 0.8 s to steer back |
| — | Released | Leash drops and trails behind the dog. The dog slows, sits and looks back. | The run ends immediately |

The shape of the leash (sag versus straight versus trembling) carries the information. Color and the screen-edge glow only reinforce it, and none of it needs sound.

### 4.2 Dog intention (cue → pull → decision → consequence)
1. **Notice.** A route *interest* (an opening or a scent) comes within the dog's notice distance for that kind of interest. The dog turns its head toward it.
2. **Cue time.** After a per-dog delay (0.5 to 0.7 s), the dog starts to pull. If the interest is weak for that dog (weight below 0.5), the dog only glances and doesn't pull.
3. **Pull.** The dog's target line moves toward the interest, limited to *slack + pull reach* from the walker. The tight leash nudges the walker sideways.
4. **Decision.** If the walker follows, the dog leads them into the opening. If the walker steers firmly away while the leash is tight, the dog *digs in*: it moves away from what it wants at only half speed, so steering hard against it can push the leash into the grip warning. After its *persistence* time the dog gives up and follows the walker's line. Holding a line against a stubborn dog takes modulation: steer away, and ease off when the leash starts to tremble.
5. **Commit.** A few metres before a wall splits the street, the dog picks a side. It keeps its own choice if the walker is within 1.4 m of that corridor; otherwise it follows the walker. Neither actor ever teleports.
6. **Consequence.** If you arrive at a wall front, kiosk or gatepost, you clip it: a light hit, a stumble, and a slide to the dog's side. If you and the dog end up on opposite sides of a wall, the leash snags and you lose your grip.

### 4.3 Tuning
All values are in `src/config/tuning.ts` (`leash`, `human`, `collision`, `camera`) and `src/content/dogs.ts` (per dog). Preview distance, leash response, dog pace and recovery window are independent. Starting values:

| Value | Default |
| --- | --- |
| Lead distance | 2.9 m |
| Slack / max / hard lateral offset | 1.1 / 2.6 / 3.3 m |
| Pull acceleration per metre of excess | 7.5 m/s² × dog pull strength |
| Grip recovery window | 0.8 s |
| Snag window (leash through a wall) | 0.25 s |
| Steering accel / decel / max speed | 34 / 30 m/s², 5.6 m/s |
| Jump velocity / gravity | 5.8 m/s / 17 m/s² (apex ≈ 0.99 m) |

---

## 5. Camera, HUD and onboarding [Shipped]

- **Camera:** raised trailing third person, 5.0 m up and 7.2 m back. It looks 9 m ahead, and its heading follows the route 7 m ahead, so a corner is already visible on its first frame. Heading and position are smoothed. The camera frames the dog, the leash, the walker and the next junction together. With reduced motion turned on there is no camera shake.
- **HUD:** only two persistent elements: treats collected this attempt and metres travelled. There is no objective or tension meter. Route guidance stays in the world.
- **Onboarding:** the first run starts already in motion, with the dog pulling toward the sidewalk past the kiosk. Three short prompts appear early enough to act on: "Steer with A / D", "Press Space to jump", "Hold S to duck". Retries are clean. The hub has a "Show control prompts" toggle to replay them on purpose. The full controls list is in the pause menu and on the Controls screen.

---

## 6. Obstacles, collisions and pickups [Shipped]

### 6.1 Obstacle vocabulary
The visible model is built from the same dimensions as the collision box (`src/content/obstacles.ts` and `src/render/obstacleModels.ts`).

| Class | Response | Demo examples |
| --- | --- | --- |
| Low (top ≤ 0.6 m) | Jump | Delivery crates, striped road barrier, low fence |
| Overhead (clearance 1.30 to 1.32 m) | Duck | Scaffolding pipe, green gate bar, bakery awning, low branch, market bar |
| Block | Steer around | Planter, bin, bench, café table, market stall (light). Parked car, delivery van (heavy) |
| Wall / corridor | Choose a side | Kiosk, courtyard wall, gateposts, hedge, bakery-lane wall |

Every overhead clearance is at least 0.3 m above the tallest dog. Every low obstacle is at least 0.3 m below the jump apex. Every block is taller than the jump apex. A test enforces all three.

### 6.2 Collisions
- **Light hit:** short stumble (1.3 s, pace drops to 70% and recovers). You keep the leash. Light blocks push you to their nearer side.
- **Second separate hit while still stumbling:** the run ends ("Run Ended").
- **Heavy hit** (car, van): the run ends immediately with a fall reaction.
- **Overextension:** past the max offset the grip warning starts. Staying there for 0.8 s ends the run ("Lost Your Grip").
- **Voluntary release (E):** ends immediately and keeps the result ("Leash Released").
- Contact is entry-based. Sustained overlap with one object counts once and never counts as the second hit.

### 6.3 Pickups
Treats sit on traversable lines, with arcs over jumps and low lines under bars. Optional clusters sit on the routes that ask for more skill. Each treat counts once. Collected treats are kept on every end reason, including a failed trial. Mission rewards (unlocks) are granted only when the objective is met.

### 6.4 Results
Headings: **Walk Complete**, **Leash Released**, **Lost Your Grip**, **Run Ended**, each with a one-line reason in plain English. The screen shows distance, treats and a personal best. Missions add their outcome and any unlock. Retry is on Enter. Buttons unlock after 0.6 s so a held Space can't press them by accident. Each run is committed exactly once.

Records: Free Run stores best **distance** per map and dog (treats are shown separately). Story walks store attempts, completion and best treats per walk, kept separate from Free Run.

---

## 7. Routes and replayability [Shipped for the Neighborhood]

Routes are chains of designed segments. Every segment declares walls (which create corridors), obstacles, treats, dog interests, tutorial prompts and decoration props. Connectivity is explicit: each segment starts where the previous one ended (position and heading), and all segments share a 12 m walkable width. Segments can be **mirrored**, and shortcuts can be **open or closed** per attempt.

### Neighborhood segments (`src/content/segments.ts`)

| Segment | Decision |
| --- | --- |
| Apartment Street (`kiosk_start`) | A kiosk splits the street. The dog pulls toward the right-hand sidewalk, which has treats. |
| Delivery Crates (`crates`) | A full row of crates (jump), or a row with a gap |
| Scaffolding (`scaffold`) | A full-width pipe (duck) |
| Green Gate (`green_gate`) | Courtyard shortcut (gate bar to duck under, crate, many treats) or the avenue past a parked car. The gate can be closed. |
| Bakery Corner (`bakery_corner`) | Bakery lane (awning to duck under, treats) or the main road past a bin and a van. The scent cue for the breed contrast. |
| Corner Café (`cafe_turn`) | A 90° bend past café tables, with a barrier on exit |
| Delivery Lane (`delivery_lane`) | Low-fence path (jump) or sidewalk with a delivery van. Can be closed. |
| Park Edge (`park_edge`) | Low branch, bench, barrier. Trees on one side. |
| Quiet Straight (`quiet_straight`) | A gentle bend and a planter |
| Market Square (`market_finish`) | The finish arch |
| Market Entrance (`market_pass`) | Free Run: stalls and a bar |

### Layouts (`src/content/layouts.ts`)
- **First Walk** rotates through three validated layouts (`intro-A` with the tutorial, `intro-B`, `intro-C`). Each attempt uses the next one. Landmarks (kiosk, green gate, bakery, market arch) recur in new orders and mirrored.
- **Milo's trial** (`trial-milo`): Apartment Street → Bakery Corner → Crates → Green Gate → Café (left) → Market Square.
- **Free Run** is endless and seeded. It always starts on Apartment Street, then draws weighted segments (never the same one twice in a row). Shortcuts are open 75% of the time, so a missed one comes back soon. Obstacle density grows with distance and pace rises slowly.
- The active layout id and seed appear in the debug overlay (`?debug=1` or F3).

### Validation
`tests/routes.test.ts` checks:
- every corridor is wide enough;
- clearances are fair;
- for every fixed layout and both dogs, a scripted player (`src/core/autopilot.ts`) taking the **left**, **right** and **dog's** branch reaches the finish with **zero hits**;
- Free Run seeds can be run for 160 s without a hit.

---

## 8. Dogs

### 8.1 Profiles [Shipped for the demo dogs]
Each dog is a movement profile plus one recognizable habit (`src/content/dogs.ts`). These are not magic abilities.

| Field | Your dog (mixed breed) | Milo (beagle) |
| --- | --- | --- |
| Relationship | Lives with you, always available | Nadia's dog, a local customer |
| Look | Medium, scruffy tufts, one ear up and one folded, red harness | Compact tricolor, long floppy ears, white-tipped tail, blue harness |
| Pace | 7.0 m/s | 6.6 m/s |
| Turn speed | 3.4 m/s | 3.0 m/s |
| Pull strength / reach | 1.0 / 1.0 m | 1.25 / 1.35 m |
| Persistence | 0.9 s | 2.4 s |
| Notice opening / scent | 34 m / 16 m | 22 m / 46 m |
| Interest opening / scent | 1.0 / 0.4 (glances at bakeries) | 0.55 / 1.0 |

**Shared-junction contrast [Shipped].** At Bakery Corner, your dog only glances at the bakery when it is about 16 m away. Milo notices the scent about 46 m out (7 s earlier), drops his nose, and pulls hard. He keeps pulling for 2.4 s even while you steer away. At the Green Gate, Milo smells the courtyard kitchen before he would notice the gate, so his pull starts earlier and is weaker.

### 8.2 Getting access to dogs [Partial]
Other dogs have owners. Unlocking a dog means you have permission to take it on future walks. The pattern is always the same: meet the owner, or learn why the walk is available, try the dog in a run, then earn access. The ways a dog can enter the game:

- a scheduled walk from a shop customer or a local recommendation [Shipped: Milo's trial];
- a daycare visit that leads to a request for a trial walk [Planned];
- a story encounter at a new location [Planned];
- a special encounter reached through a secret shortcut [Planned].

During the story some dogs are only around at certain times. In Free Run every unlocked dog can always be selected.

### 8.3 Full roster and secret dogs [Planned]
- Use real breeds, including local breeds where they fit the setting, for example the Bulgarian shepherd for the farm or mountain maps. Each dog gets a movement profile and one habit. Examples: a collie makes broad line changes around moving livestock; a large dog needs extra room in sharp turns; a terrier cuts tight lines and is easily distracted by cats.
- Each map lists the regular breeds that count toward its **collection milestone**. Once they have all been discovered, a **secret shortcut** opens on that map. You find its entrance through visible world cues and the dog's reactions. It leads to a special owner encounter or trial walk. Winning that owner's trust unlocks the special dog.
- A secret dog is never required to open the shortcut that leads to it.
- A special dog stands out through its habit and the story of finding it. It gives you a reason to revisit familiar maps.

---

## 9. Missions

### 9.1 Structure [Partial]
Mission data has these fields: ID, map, fixed dog, owner and briefing, objective, route constraints, completion condition, failure condition, reward and unlock effect. The demo hard-codes two missions (`first_walk`, `beagle_trial`) in `RunMode` and `progression.ts`. **Next step:** move them into a `src/content/missions.ts` table.

The full game supports two structures:
1. A short, goal-driven route with a clear finish, about 1 to 3 minutes [Shipped].
2. An objective inside a Free Run attempt. Once it's complete you can keep going for treats or a record [Planned].

### 9.2 Mission types [Planned unless noted]
All of these use the ordinary controls. The mission is expressed through events and layout.

| Type | Example | Completion |
| --- | --- | --- |
| Reach the destination | Milo's trial [Shipped] | Reach Market Square |
| Cat distraction | A cat crosses the lane and the dog veers after it | Manage the detour and reach the endpoint |
| Herd guiding | A farm dog takes wide lines to turn a scattered group | Guide the animals through the right gate |
| Follow a scent | The dog signals a turn before the destination is visible | Read the dog and reach the place |
| Make a delivery | Carry a shop order across the neighborhood | Reach the correct customer |
| Race another walker | Two walkers on different lines | Finish ahead or beat a target time |
| Route constraint | A client wants an uneventful walk | Reach the goal under a hit or route limit |
| Hidden shortcut | An opening is visible for only part of the run | Spot it, commit, and get through |

### 9.3 Demo missions [Shipped]
- **First Walk** (your dog). It starts in motion, with tutorial prompts the first time. Finishing at Market Square shows "Walk Complete". Any outcome of the first attempt unlocks Milo's trial and shows a short story beat about the inherited pet shop.
- **Trial Walk: Milo the Beagle.** Briefing from Nadia: *"He knows the way to the square. He'll still try every bakery on the way."* and *"Meet me at Market Square after you take him past the bakery."* Success: *"He came back happy. Milo's yours to walk whenever you like."* Milo is then available in Free Run. Failure: the trial stays open and Milo stays locked.

---

## 10. Campaign maps [Planned except the Neighborhood]

You unlock the next location by finishing the current location's final mission. The campaign moves forward through customers, referrals and invitations. The breed collection is an optional path to secret content.

| Map | Teaches / tests | Route ideas | Example final assignment |
| --- | --- | --- | --- |
| Neighborhood [Shipped slice] | Basic leash control, line choice, jump, duck, visual cues | Apartment streets, open gates, sidewalks, cafés | A regular client's walk across the neighborhood that earns a referral |
| Old Town | Tight corners, earlier positioning, narrow shortcuts | Stone lanes, market alleys, arches, small squares | Take a scent-driven dog through the market district to its owner |
| Farm | Reading a working dog's wide lines and changing targets | Barn aisles, farm lanes, field gates, livestock paths | Guide scattered animals back through a field gate |
| Beach | Moving gaps; safe open routes versus narrow cuts | Promenade, boardwalk, café terraces, beach access | Deliver an order along the waterfront, or a timed public route |
| Mountain | Sharper turns, less recovery room | Trail junctions, low branches, rocks, scenic paths | A multi-section route with safe and technical lines |

Habits change how the same geometry plays: a big dog needs a wider entry into a gate; a small dog fits through gaps you can't; a scent dog reacts earlier on a bakery approach.

---

## 11. Pet shop and currency [Planned]

- **Home base:** an inherited pet shop next to the daycare yard. It starts with a modest stock, little money and a few regulars. Signs of use and history show around the shop, and short story beats mark each improvement.
- **Treats** (earned in runs; the demo already saves the total) unlock supplier listings, park equipment and cosmetics.
- **Cash** comes from paid walks, shop sales and daycare. It pays for stock, salaries and improvements.
- **Example loop:** a run earns enough treats to unlock a supplier's harness listing. A paid walk gives you the cash to order three. One sells to a returning customer, one stays in stock, and you use one yourself. Items you take from stock reduce it just like a sale. Costs and counts are always shown plainly.
- **Counter:** a customer asks for an item or describes a need, and you pick from stock ("Small Harness", "Training Treats", "Rubber Ball"). Feedback is immediate and stock and cash update. There is no packing minigame. If an item is out of stock the sale is missed; take a paid walk and restock.
- **Economy target:** the next goal is always within reach. When cash runs low, a paying walk is the obvious answer.
- **Staff:** once regular sales cover a first shift, you post a job ad and choose between two applicants with visible differences. One sells more; the other can also handle daycare intake while you are away. Each shift has a fixed pay. Staffed shifts serve ordinary customers based on stock and demand, and the sales are summarized when you return. A later hire handles daycare.

## 12. Daycare park and the day [Planned]

- The yard next to the shop becomes a daycare. Owners drop off in the morning and collect in the late afternoon or evening. You pay on collection. At first you handle intake yourself; later the staff member with intake duty helps.
- Your mixed breed goes home with you and settles in its doghouse at dusk. Visiting dogs always go back to their owners.

| Time | What happens | Opportunities |
| --- | --- | --- |
| Morning | Drop-offs, requests | Accept a walk, meet a dog, run with your own dog |
| Daytime | Dogs use the yard, customers come to the shop | Missions, serve customers, restock, move equipment, spend time with a dog |
| Late afternoon | Pick-ups | Payments, feedback, recommendations |
| Evening | The park quiets down, your dog goes to its doghouse | Check the day, Free Run, advance to the next morning |

- Time moves forward through actions or a deliberate "next phase" control, never by waiting in real time. A quick run is always one input away. Free Run access doesn't depend on the daycare schedule.
- **Placement:** you unlock yard space gradually. Objects can be placed, rotated and moved freely within unlocked bounds, with simple validity checks. Starter objects are ones dogs visibly use: a bowl (drink or eat), a tunnel (walk through), a doghouse (your dog settles there), and fencing or extensions that add daycare space. Placement stays short and optional.
- **Trust:** feeding and playing with visitors builds trust, which shows as warmer greetings, a relaxed posture or a short scene. Skipping optional care is never punished.

## 13. Story [Partial]

- **Opening [Shipped as a short beat]:** in motion, with your dog pulling toward a shortcut. After the first walk, a short line reveals the inherited pet shop and the empty till, and points to Nadia's beagle.
- **Early:** first regular customer, first paid walk, first daycare arrival, first beagle trial [trial Shipped].
- **Middle:** the first referral opens Old Town. New owners bring new kinds of routes. The shop grows enough to hire a shift worker. The farm and later maps add variety.
- **Late:** regular clients, a lived-in yard, and dogs and owners from earlier maps coming back.
- **Finale:** the official park opening. The change shows through activity, dogs using the yard and familiar people returning. The closing scenes are brief.
- Key moments use **short comic panels**.
- Rescue and shelter ideas are possible side content and are kept out of the core loop. Access to other dogs always comes from meeting owners and earning their trust.
- The player chooses a man or a woman as the walker in the full game. The demo ships one man. Walker models share the same gameplay dimensions, so they can be swapped (`WalkerModel` in `src/render/characters.ts`).
- The full game lets you name your dog and choose its collar, leash and bandana or harness.

---

## 14. Architecture (demo)

| Area | File(s) |
| --- | --- |
| Game state (title, hub, briefing, playing, pause, outro, results) | `src/game.ts` |
| Keyboard → intent | `src/core/input.ts` |
| Dog profiles | `src/content/dogs.ts` |
| Walker movement, dog AI, leash, collisions, pickups | `src/core/sim.ts` |
| Route model (segments, poses, corridors) | `src/core/route.ts` |
| Segment templates / layouts | `src/content/segments.ts`, `src/content/layouts.ts` |
| Obstacle specs (shared by collision and models) | `src/content/obstacles.ts` |
| Mission rules, unlocks, result commit | `src/core/progression.ts` |
| Persistence (versioned, validated localStorage) | `src/core/save.ts` |
| Rendering (scene, camera, models, leash, world streaming) | `src/render/*` |
| English strings | `src/content/strings.ts` |
| Tuning | `src/config/tuning.ts` |
| Synth sound effects | `src/audio/audio.ts` |

Principles:
- The simulation is pure TypeScript with no rendering. It runs on a fixed 1/120 s step, and frame deltas are clamped to 0.1 s.
- The renderer only reads simulation state; visual smoothing never changes gameplay.
- `commitRun()` is the only place an attempt becomes saved progress. It is guarded by a run id, so a run can't be rewarded twice.
- The save record is versioned (`version: 1`, key `leash-lane.save`). Every field is validated on load, and a malformed save falls back to safe defaults. If writing fails, the game keeps playing and shows an English notice.

---

## 15. Roadmap (implementation passes)

1. **Shop return flow:** one customer, one stock item, one paid walk. Connect treats to supplier access and cash to inventory.
2. **Park:** adjacent yard, one daycare visitor, freely placed starter equipment, the evening doghouse moment.
3. **Day progression,** staff hiring, the first referral to Old Town.
4. **Campaign maps,** more owners and dogs, the remaining mission types, breed collections, secret shortcuts.
5. **Late story** and the official park opening.

Each pass should leave a playable build and extend the same loop from run to progression.

### Known gaps and next tuning targets in the demo
- Missions are hard-coded rather than data-driven (§9.1).
- There is one walker model (a man); the woman model and the character choice are planned.
- Dog and walker animation is procedural. Hand-authored clips would improve the stumble and landing comedy.
- Feel has only been tuned with a scripted bot and software-rendered browser checks. Hands-on playtesting should tune notice distances, persistence and the grip window.
- Gamepad and touch controls are out of scope for the demo.
