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

**The moment to get right** **[Shipped]**: you are running down the sidewalk of a residential street. The dog turns its head toward an open green gate in a recess of the building line. The leash tightens and pulls you sideways. You either follow into the courtyard or hold your line on the avenue. The courtyard has more treats and a low gate bar: the dog fits under it, you have to duck. Commit late and you clip the gatepost, stumble, and probably still make it through.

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

### 2.3 Why you are running: every run starts at the shop [Shipped]
The player never runs "somewhere" for no reason. Every outing is a job from the pet shop's job board:

| Job | Why you go out | Destination | Reward |
| --- | --- | --- | --- |
| Delivery | A customer ordered an item and can't come in | Their address (finish banner shows it) | Item price + €4 (+€5 per level above quiet), +1 reputation (+2 at rush hour); one unit leaves stock |
| Supply run | You paid the supplier; the boxes wait at the market | Market Square | The order goes onto the shelves |
| Paid walk | An owner is busy and pays for a walk | City Park | €12 (+€5 per level above quiet), +1 reputation |
| Trial walk | Nadia wants to see how you handle Milo | Market Square | Milo comes to daycare and can be walked |
| Evening walk (Free Run) | Just you and a dog | Nowhere: as far as you like | Flyers and personal bests |

Why run and not walk: the dog sets the pace (the game's premise), and the clock matters. Up to **two jobs fit in a day**, and every job run moves the day forward whatever the result. A failed job pays nothing but stays on the board while the day allows.

**Flyers.** What you pick up along the route are the shop's flyers, posted as you pass doors and letterboxes. Flyers are the link from running to the shop: every 15 flyers bring one more counter customer the next day (up to 4 a day), and every 30 add +1 reputation. Internally the pickup is still called a treat (`treats` in the simulation and save data).

### 2.4 Across the campaign [Planned]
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

### 4.2.1 Bolting for a cat or squirrel [Shipped]
Interests are the dog's plans. Cats and squirrels are its impulses, and they are the one time the dog drags you **into the street**.
- **Where:** cats and squirrels sit by the buildings on both sidewalks (`StreetLife.critters`). Only one **across the street** sets the dog off; one on your own side just runs away as you pass.
- **Spot (0.5 s):** about 17 m ahead the dog freezes, stares and barks. A red prompt shows the key that holds it back (for example **D →** when the cat is on the left).
- **Bolt:** the dog runs straight at the critter at 1.9× its sideways speed and pulls 1.8× as hard. It ignores traffic and squeezes between parked cars. A walker who does nothing is dragged off the kerb, into a parked car or a lane.
- **Hold back:** steer away from the critter while the leash is tight. The walker *braces*: heels dug in, barely moving sideways. The leash stops the dog instead of the walker, and the grip lasts twice as long. After 0.4 s (your dog) or 0.55 s (Milo, more stubborn) the dog gives up, trots straight back and stays calm for 2.5 s. Results show how many bolts you held back.
- **Otherwise:** the critter runs off when the dog gets close, or the bolt ends after 4 s. A dog left in the road comes home through the first short gap between parked cars. It doesn't cost you your grip while it waits calmly for that gap.
- **Per dog:** `chase.chance` (your dog 0.9, Milo 0.7) and `chase.hold` in `src/content/dogs.ts`. Timings are in `TUNING.critters`.

### 4.2.2 Difficulty [Shipped]
Runs have a difficulty from 0 to 1 (`TUNING.difficulty`). It adds up to +0.9 m/s pace and +70% traffic, more pedestrians, and brings cats and squirrels about twice as often (every 120 m → 55 m).
- **Jobs** have a level shown on the job board: *Quiet streets*, *Busy streets* and *Rush hour*. A higher level means a longer route (one more segment per level) and +€5 pay per level. Rush-hour deliveries also give +2 reputation.
- The first day is always quiet. Busier jobs start appearing from day 2, and rush hour from day 4. Each day in business adds a little difficulty too, up to +0.25.
- **Free Run** ramps from 0 to 1 over 1,400 m, on top of its pace ramp.
- **Clean-walk tip:** a paid job finished without a single stumble earns a tip of €2 + level.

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
| Low (dog walks around it) | Jump or steer around | Red fire hydrant at the kerb edge of the sidewalk |
| Block | Steer around | Planter, bin, bench, café table, market stall, tree pit, lamp post (light). Parked car, delivery van (heavy) |
| Wall / corridor | Choose a side | Building fronts, kiosk, courtyard wall, gateposts, park hedge |
| Moving | Time it | Oncoming cars in the road (heavy), pedestrians on the sidewalks (bump) |

Every overhead clearance is at least 0.3 m above the tallest dog. Every low obstacle is at least 0.3 m below the jump apex. Every block is taller than the jump apex. A test enforces all three.

### 6.2 Collisions
- **Light hit:** short stumble (1.3 s, pace drops to 70% and recovers). You keep the leash. Light blocks push you to their nearer side.
- **Second separate hit while still stumbling:** the run ends ("Run Ended").
- **Heavy hit** (parked car, van, or a moving car in the road): the run ends immediately with a fall reaction, and the dog stops and sits.
- **Pedestrian bump:** the walker wobbles sideways and slows for 0.6 s. It never counts as a hit and never ends the run. The pedestrian staggers, then walks on.
- **Overextension:** past the max offset the grip warning starts. Staying there for 0.8 s ends the run ("Lost Your Grip").
- **Voluntary release (E):** ends immediately and keeps the result ("Leash Released").
- Contact is entry-based. Sustained overlap with one object counts once and never counts as the second hit. Bumping the same object again while still stumbling also counts as the same collision.

### 6.3 Pickups
Treats sit on traversable lines, with arcs over jumps and low lines under bars. Optional clusters sit on the routes that ask for more skill. Each treat counts once. Collected treats are kept on every end reason, including a failed trial. Mission rewards (unlocks) are granted only when the objective is met.

### 6.4 Results
Headings: **Walk Complete**, **Leash Released**, **Lost Your Grip**, **Run Ended**, each with a one-line reason in plain English. The screen shows distance, treats and a personal best. Missions add their outcome and any unlock. Retry is on Enter. Buttons unlock after 0.6 s so a held Space can't press them by accident. Each run is committed exactly once.

Records: Free Run stores best **distance** per map and dog (treats are shown separately). Story walks store attempts, completion and best treats per walk, kept separate from Free Run.

---

## 7. Routes and replayability [Shipped for the Neighborhood]

Routes are chains of designed segments. Every segment declares walls (which create corridors), obstacles, treats, dog interests, tutorial prompts, decoration props, building-line openings, and traffic and pedestrian density. Connectivity is explicit: each segment starts where the previous one ended (position and heading). Segments can be **mirrored**, and shortcuts can be **open or closed** per attempt.

### 7.1 The street [Shipped]
Every street shares one cross-section (`TUNING.street`), measured from the centreline:

| x (m) | What | Gameplay |
| --- | --- | --- |
| 0 to 3 | Two traffic lanes, one-way, cars come **toward** the walker | You can cross. Being in a lane when a car arrives ends the run. |
| 3 to 5 | Parking strip: parked cars, tree pits, lamp posts, with gaps of 7–11 m | Heavy and light blocks. You cross through the gaps. |
| 5 to 8.5 | Sidewalk on a raised kerb (the kerb is visual only) | Where you normally walk. Hydrants, bins, crates, café tables, kiosk, pedestrians. |
| 8.5 to 12 | Building fronts | Solid, except where a segment opens them (courtyard recess, park). |

The walker starts on the right sidewalk and can walk on either one.

**Why one-way traffic toward you:** the camera looks forward, so every car that can hit you is visible well in advance (about 4 s at normal pace). Cars coming from behind would be unfair.

**Traffic rules (`src/core/traffic.ts`):**
- Cars spawn ahead at 6–9 m/s with a gap set by segment density.
- A car brakes hard for anything in its lane: the dog, the walker, a stopped car. It honks when it brakes for you or your dog, its tyres screech, and its brake lights show.
- You can still run into a stopped car, or step in front of a moving one closer than its braking distance.

**The dog and traffic:** on its own the dog is careful. The exception is a cat or squirrel across the street (§4.2.1).
- It only steps off the kerb when the whole crossing is clear: a gap in the near parking strip, no car reaching the lanes within 2.4 s, and a gap in the far strip where it will arrive.
- If a car comes while it is in a lane, it hurries out at 2.5× its usual sideways speed.
- It never walks through parked cars, hydrants, bins or people. It goes around them, or waits.

**Pedestrians:** they walk along both sidewalks, mostly toward you. They step around fixed obstacles and give you about half a step of room, so you still have to steer around them.

### Neighborhood segments (`src/content/segments.ts`)

| Segment | Decision |
| --- | --- |
| Apartment Street (`apartment_street`) | The dog pulls toward a fire hydrant on your sidewalk. A kiosk narrows the sidewalk further on. |
| Delivery Crates (`crates`) | Crates across the sidewalk with a van at the kerb: jump, or go out into the road |
| Scaffolding (`scaffold`) | A pipe across the sidewalk with a parked car beside it: duck |
| Green Gate (`green_gate`) | A recess in the building line with a green courtyard gate (duck under the bar, jump a crate, lots of treats), or stay on the sidewalk past a bin. The gate can be closed. |
| Bakery Corner (`bakery_corner`) | The bakery is **across the street**, with a zebra crossing on the way. A scent dog pulls you over. The bakery awning over that sidewalk needs a duck. The breed-contrast junction. |
| Corner Café (`cafe_turn`) | A 90° bend with café tables on the sidewalk |
| Park Edge (`park_edge`) | The buildings give way to a park: a path behind a low hedge with trees, a low fence and a low branch, or the sidewalk past a bench and a hydrant |
| Quiet Straight (`quiet_straight`) | A gentle bend, hydrants on both sidewalks, a planter |
| Market Square (`market_finish`) | The finish arch. Closed to traffic. |
| Market Entrance (`market_pass`) | Free Run: stalls to weave between, no traffic |

### Layouts (`src/content/layouts.ts`)
- **First Walk** rotates through three validated layouts (`intro-A` with the tutorial, `intro-B`, `intro-C`). Each attempt uses the next one. Landmarks (kiosk, green gate, bakery, market arch) recur in new orders and mirrored.
- **Milo's trial** (`trial-milo`): Apartment Street → Bakery Corner (bakery across the street) → Crates → Green Gate → Café (left) → Market Square.
- **Free Run** is endless and seeded. It always starts on Apartment Street, then draws weighted segments (never the same one twice in a row). Shortcuts are open 75% of the time, so a missed one comes back soon. Obstacle density grows with distance and pace rises slowly.
- The active layout id and seed appear in the debug overlay (`?debug=1` or F3).

### Validation
`tests/routes.test.ts` checks:
- every corridor is wide enough, and sidewalks never contain parked cars, trees or lamp posts;
- clearances are fair;
- with traffic off, for every fixed layout and both dogs, a scripted player (`src/core/autopilot.ts`) taking the **left**, **right**, **dog's** and **stay-on-the-sidewalk** branch reaches the finish with **zero hits**;
- with traffic and pedestrians on, the stay and follow-the-dog players finish every layout with both dogs on three seeds, with at most one light hit;
- Free Run seeds can be run for 160 s.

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
| Notice opening / scent / hydrant | 34 m / 16 m / 22 m | 22 m / 46 m / 18 m |
| Interest opening / scent / hydrant | 1.0 / 0.4 (glances at bakeries) / 0.9 | 0.55 / 1.0 / 0.7 |

**Shared-junction contrast [Shipped].** At Bakery Corner the bakery is across the street. Your dog only glances at it when it is about 16 m away. Milo notices the scent about 46 m out (7 s earlier), drops his nose, waits at the kerb for a gap, and pulls you across the road. He keeps pulling for 2.4 s even while you steer away. At the Green Gate, Milo smells the courtyard kitchen before he would notice the gate, so his pull starts earlier and is weaker.

**Fire hydrants [Shipped].** Every dog wants to sniff a hydrant (*marker* interest). Your dog cares more (weight 0.9, notices at 22 m) than Milo (0.7, 18 m). The dog walks around the hydrant; you have to steer around it or jump it.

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

## 11. Pet shop and currency [Partial: shop, stock, counter, supplier and jobs shipped; staff planned]

**Shipped in the demo (`src/core/business.ts`, `src/content/business.ts`, `src/render/home.ts`, `src/ui/homeUi.ts`):**
- After the first walk the player arrives at the late aunt's pet shop: a cut-away 3D shop (counter, open shelves that show the real stock, the shopkeeper, a customer at the counter) next to the fenced daycare yard.
- **Cash** (€, starts at €40) comes from jobs, counter sales and daycare pickups. **Reputation** comes from jobs and flyers and unlocks supplier listings and yard items.
- **Stock:** Small Harness (buy €8 / sell €15), Training Treats (€3 / €6), Rubber Ball (€2 / €5, reputation 2), Long Leash (€6 / €12, reputation 5).
- **Supplier:** choose quantities, pay up front; the order waits at Market Square until a supply run brings it home. One order at a time.
- **Counter:** a customer describes a need in one line ("She's bored all day. Anything she can chase?"); you hand over an item or say you don't have it. Right item = sale; wrong item or empty shelf = the customer leaves.
- **Job board:** see §2.3. Deliveries need the item in stock.

**Planned:**
- **Treats as supplier currency** were replaced by flyers (§2.3); supplier access now follows reputation.
- **Cash** comes from paid walks, shop sales and daycare. It pays for stock, salaries and improvements.
- **Example loop:** a run earns enough treats to unlock a supplier's harness listing. A paid walk gives you the cash to order three. One sells to a returning customer, one stays in stock, and you use one yourself. Items you take from stock reduce it just like a sale. Costs and counts are always shown plainly.
- **Counter:** a customer asks for an item or describes a need, and you pick from stock ("Small Harness", "Training Treats", "Rubber Ball"). Feedback is immediate and stock and cash update. There is no packing minigame. If an item is out of stock the sale is missed; take a paid walk and restock.
- **Economy target:** the next goal is always within reach. When cash runs low, a paying walk is the obvious answer.
- **Staff:** once regular sales cover a first shift, you post a job ad and choose between two applicants with visible differences. One sells more; the other can also handle daycare intake while you are away. Each shift has a fixed pay. Staffed shifts serve ordinary customers based on stock and demand, and the sales are summarized when you return. A later hire handles daycare.

## 12. Daycare park and the day [Partial: day, yard, placement and Milo's daycare shipped; staff intake planned]

**Shipped in the demo:**
- The day has four parts: **Morning** (drop-offs, the board), **Daytime** (jobs and customers), **Late afternoon** (owners collect and pay), **Evening** (your dog walks to its doghouse and lies down; jobs are closed; the evening walk is still available). A big button moves to the next part; job runs also move it. Lighting changes with the time of day.
- After Milo's trial, Nadia drops him off every morning (€15, plus €1 per trust level when she collects).
- **Views:** the shop screen has three cameras: **Outside** (the whole lot), **Inside the shop** (standing by the door, looking at the counter, the shelves with the real stock, the shopkeeper and the customer) and **Yard** (close over the daycare). Click the shop or the yard in the outside view to go closer; Esc steps back out. The Counter and Supplier tabs go inside, the Yard tab looks at the yard.
- **The yard starts neglected:** tall weeds along the fence, dandelions and thistles, a mud patch, an old tyre, split rubbish bags, a broken crate, a rusty bucket, a weathered fence with missing and hanging rails, and a crooked "DAYCARE · SOON" sign. **Tidy up the yard** (€5 for bags and grass seed, uses a part of the day like a job) takes it through four steps: weeds and tyre gone → junk gone and seed sown → fence fixed, mud filling in → painted fence and a thick lawn. Each step earns €1 more per daycare dog at pickup. Grass everywhere is patchy and textured, with instanced tufts that get thicker and greener as the yard improves.
- **Where the park grows:** the yard sits between the shop and two overgrown empty lots behind a rusty fence with a "FOR SALE · PARK LOT" sign. Each Fence Extension clears the next lot and the fence moves out to include it. A neighbouring block stands after the second lot, so the maximum size is visible from the start. Bigger expansions (a real public park) belong to the campaign finale (§13).
- **Yard:** 10 m × 7 m, extendable twice by 4 m (Fence Extension, €40, reputation 3; each adds room for one more daycare dog). Buy a Water Bowl (€10) or a Play Tunnel (€25, reputation 1); place, move (click it), rotate (R) and put away (Delete) with the mouse; placement checks bounds and overlaps. Dogs in the yard walk around, drink at bowls, run through tunnels and sit; your dog sleeps at the doghouse in the evening.
- **Trust:** "Give a treat" uses one Training Treats from shop stock (it leaves the shelf like a sale) and raises that dog's trust once per day.

**Design (full game):**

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
| Moving cars and pedestrians | `src/core/traffic.ts` |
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

1. ~~**Shop return flow**~~ and 2. ~~**Park**~~: shipped (job board, counter, supplier, flyers, yard, daycare, day phases).
3. **Staff hiring** (two applicants, shift pay, sales summary), more daycare clients and dog models, and the first referral to Old Town.
4. **Campaign maps,** more owners and dogs, the remaining mission types, breed collections, secret shortcuts.
5. **Late story** and the official park opening.

Each pass should leave a playable build and extend the same loop from run to progression.

### Known gaps and next tuning targets in the demo
- Missions are partly data-driven: jobs are data (`Job`), but the first walk and the trial still have dedicated code paths (§9.1).
- Only two dog models exist, so daycare has one client (Milo). More clients need more dog models.
- There is one walker model (a man); the woman model and the character choice are planned.
- Dog and walker animation is procedural. Hand-authored clips would improve the stumble and landing comedy.
- Feel has only been tuned with a scripted bot and software-rendered browser checks. Hands-on playtesting should tune notice distances, persistence and the grip window.
- Gamepad and touch controls are out of scope for the demo.
