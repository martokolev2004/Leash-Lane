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

  street: {
    /** Walkable half-width of every street segment. */
    halfWidth: 6,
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
    distance: 7.2,
    height: 5.0,
    /** Look-at point ahead of the walker. */
    lookAhead: 9,
    lookHeight: 0.6,
    /** Route heading is sampled this far ahead so corners are visible early. */
    headingLookAhead: 7,
    followSharpness: 4.5,
    fov: 58,
  },

  tutorial: {
    promptDuration: 3.0,
  },
} as const;

export type Tuning = typeof TUNING;
