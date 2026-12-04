/**
 * Gameplay tuning defaults for Leash Lane.
 *
 * Units: metres, seconds, metres/second. Positions use route space:
 *   s = distance along the route centreline (forward)
 *   x = lateral offset from the centreline (positive = right)
 *   y = height above the ground
 *
 * Every value here is a playtest default, not a fixed rule. Dog-specific
 * values (pace, turn response, pull, persistence, notice distances) live in
 * src/content/dogs.ts.
 */
export const TUNING = {
  sim: {
    /** Fixed simulation step. The renderer may run at any frame rate. */
    step: 1 / 120,
    /** Frame deltas above this are clamped (tab switches, debugger pauses). */
    maxFrameDelta: 0.1,
  },

  /**
   * Street cross-section (x, metres; mirrored on the left):
   *   0..3      one-way traffic lanes (cars come toward the walker), centres at ±1.5
   *   3..5      parking strip: parked cars, trees, lamp posts, with gaps
   *   5..8.5    sidewalk (raised kerb, visual only)
   *   8.5..12   building fronts, unless a segment opens them (courtyard, park)
   */
  street: {
    halfWidth: 12,
    buildingLine: 8.5,
    curb: 5,
    parkingInner: 3,
    laneCenters: [-1.5, 1.5],
    laneHalfWidth: 1.5,
    sidewalkCenter: 6.75,
    curbHeight: 0.15,
  },

  traffic: {
    /** Oncoming car speed range (m/s). */
    minSpeed: 6,
    maxSpeed: 9,
    /** Gap between spawned cars at density 1 and density 0 (metres). */
    denseGap: 28,
    sparseGap: 90,
    /** Cars spawn this far ahead of the walker. */
    spawnAhead: 210,
    brakeDecel: 11,
    accel: 3,
    /** Cars brake when something is in their lane closer than this + speed * brakeLookTime. */
    brakeMargin: 3,
    brakeLookTime: 1.1,
    /** The dog only enters a lane if no car will reach it within this many seconds. */
    dogSafeTime: 2.4,
    carLength: 4.3,
    carWidth: 1.9,
  },

  pedestrians: {
    walkSpeed: 1.3,
    /** Gap between spawned pedestrians at density 1 and density 0. */
    denseGap: 14,
    sparseGap: 60,
    spawnAhead: 110,
    radius: 0.3,
    /** A bump makes the walker wobble: sideways push and short slowdown. */
    bumpPush: 2.6,
    wobbleDuration: 0.6,
    wobbleSpeedFactor: 0.85,
  },

  /**
   * Cats and squirrels on the sidewalks. A dog that spots one across the
   * street bolts for it, straight through the parked cars and the traffic,
   * unless the walker holds it back (steer away while the leash is tight).
   */
  critters: {
    /** Gap between critters at difficulty 0 and 1 (metres). */
    sparseGap: 120,
    denseGap: 55,
    spawnAhead: 120,
    /** No critters before this distance into a run. */
    firstAt: 70,
    /** The dog spots a critter across the street this far ahead. */
    noticeAhead: 17,
    minAhead: 5,
    /** Seconds the dog freezes and barks before it bolts. */
    cue: 0.5,
    /** Sideways speed and pull multipliers while bolting. */
    dartSpeed: 1.9,
    dartPull: 1.8,
    /** A bolt gives up after this long. */
    maxDart: 4,
    /** The critter runs off when the dog gets this close sideways. */
    fleeReach: 3.2,
    fleeSpeed: 7,
  },

  /**
   * Run difficulty 0..1: harder jobs, later days and long free runs.
   * It adds pace and traffic and brings critters more often.
   */
  difficulty: {
    paceBonus: 0.9,
    /** Traffic density multiplier at difficulty 1 is 1 + trafficBonus. */
    trafficBonus: 0.7,
    pedestrianBonus: 0.4,
    /** Free Run reaches difficulty 1 after this many metres. */
    freeRunFull: 1400,
  },

  human: {
    radius: 0.32,
    /** Half depth of the walker's footprint along the route. */
    halfDepth: 0.25,
    standHeight: 1.78,
    duckHeight: 1.12,
    /** Lateral steering acceleration when a steer key is held. */
    steerAccel: 34,
    /** Lateral deceleration when no steer key is held. */
    steerDecel: 30,
    maxLateralSpeed: 5.6,
    jumpVelocity: 5.8,
    gravity: 17,
    /** Holding duck in the air pulls the walker down faster. */
    fastFallGravity: 38,
    /** A jump pressed this long before landing still fires on landing. */
    jumpBuffer: 0.14,
    /** Seconds to go from standing to fully ducked (and back). */
    duckTransition: 0.08,
  },

  leash: {
    /** Forward distance from the walker to the dog. */
    leadDistance: 2.9,
    /** Lateral offset (walker to dog) at which the leash starts to pull. */
    slackLateral: 1.1,
    /** Lateral offset at which the grip warning starts. */
    maxLateral: 2.6,
    /** Hard limit; beyond this the leash drags the walker and the dog together. */
    hardLateral: 3.3,
    /** Sideways acceleration on the walker per metre of excess tension. */
    pullAccel: 7.5,
    /** Damping of leash-driven sideways drift (per second). */
    driftDamping: 3,
    /** Seconds the walker can stay past maxLateral before losing grip. */
    recoveryWindow: 0.8,
    /** How fast the grip timer recovers once back inside maxLateral. */
    gripRecoveryRate: 2,
    /** Seconds the leash may be wrapped around solid geometry before slipping. */
    snagWindow: 0.25,
  },

  collision: {
    stumbleDuration: 1.3,
    /** Pace multiplier at the start of a stumble; recovers to 1. */
    stumbleSpeedFactor: 0.7,
    /** Lateral speed when bouncing off a post or planter. */
    slideSpeed: 7,
    /** Extra lead the dog gains while the walker stumbles. */
    stumbleLeadBonus: 1.2,
  },

  freeRun: {
    /** Pace increase per metre travelled in Free Run. */
    speedRampPerMetre: 0.0009,
    maxSpeedBonus: 1.8,
    /** How far ahead the endless route is generated. */
    generateAhead: 240,
  },

  pickups: {
    radius: 0.75,
    halfDepth: 0.6,
  },

  outro: {
    /** Seconds of end reaction before the results screen. */
    duration: 1.5,
  },

  camera: {
    distance: 7.6,
    height: 5.2,
    /** Look-at point ahead of the walker. */
    lookAhead: 9,
    lookHeight: 0.6,
    /** Route heading is sampled this far ahead so corners are visible early. */
    headingLookAhead: 7,
    followSharpness: 4.5,
    fov: 60,
  },

  tutorial: {
    promptDuration: 3.0,
  },
} as const;

export type Tuning = typeof TUNING;
