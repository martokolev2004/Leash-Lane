import { TUNING } from '../config/tuning';
import type { DogProfile } from '../content/dogs';
import {
  distanceToInterval,
  intervalFor,
  type Interval,
  type Route,
  type RouteInterest,
  type RouteObstacle,
  type RouteWall,
} from './route';
import { StreetLife, type Critter, type CritterKind } from './traffic';
import type { PromptKey } from './types';

const H = TUNING.human;
const L = TUNING.leash;
const C = TUNING.collision;
const ST = TUNING.street;
const TR = TUNING.traffic;
const PD = TUNING.pedestrians;
const CR = TUNING.critters;
const DF = TUNING.difficulty;

/** Lateral bands between the sidewalks, in crossing order from right to left. */
const BANDS: { a: number; b: number; lane: number | null }[] = [
  { a: ST.parkingInner, b: ST.curb, lane: null },
  { a: 0, b: ST.parkingInner, lane: ST.laneCenters[1] },
  { a: -ST.parkingInner, b: 0, lane: ST.laneCenters[0] },
  { a: -ST.curb, b: -ST.parkingInner, lane: null },
];

/** Distance within which the dog trusts the walker to follow it into its chosen opening. */
const COMMIT_REACH = 1.4;
/** Fraction of its sideways speed a pulling dog uses when moving away from its interest. */
const DIG_IN = 0.5;

export type RunMode = 'intro' | 'trial' | 'free' | 'job';
export type EndReason = 'finish' | 'release' | 'lostGrip' | 'snag' | 'crash' | 'doubleHit';
export type LeashState = 'slack' | 'tension' | 'warning';
export type DogState = 'cruise' | 'notice' | 'pull' | 'yield';

/** Gameplay intent for one simulation step. jump/release are edge-triggered. */
export interface RunIntent {
  steer: number;
  jump: boolean;
  duck: boolean;
  release: boolean;
}

export const NO_INTENT: RunIntent = { steer: 0, jump: false, duck: false, release: false };

export type SimEvent =
  | { type: 'treat'; id: number }
  | { type: 'jump' }
  | { type: 'land' }
  | { type: 'hit'; severity: 'light' | 'heavy'; label: string; obstacleId?: number; cls?: string }
  | { type: 'notice'; label: string; glance: boolean }
  | { type: 'pull'; label: string }
  | { type: 'yield' }
  | { type: 'gripWarning' }
  | { type: 'prompt'; key: PromptKey }
  | { type: 'bump' }
  | { type: 'honk' }
  | { type: 'screech' }
  /** The dog spotted a critter across the street and is about to bolt. `away` is the steer direction that holds it back. */
  | { type: 'dartCue'; critter: CritterKind; away: number }
  | { type: 'dartGo' }
  /** The walker held the dog back. */
  | { type: 'dartHeld' }
  | { type: 'dartEnd' }
  | { type: 'end'; reason: EndReason };

export interface RunEnd {
  reason: EndReason;
  /** What was hit, for crash messages. */
  label?: string;
  distance: number;
  treats: number;
  time: number;
}

export interface SimOptions {
  route: Route;
  dog: DogProfile;
  mode: RunMode;
  tutorial: boolean;
  /** Seed for traffic and pedestrians. */
  seed?: number;
  /** 0..1: pace, traffic and critters. Free Run ramps it up with distance instead. */
  difficulty?: number;
}

/** A bolt toward a critter across the street. */
export interface Dart {
  critterId: number;
  phase: 'cue' | 'run';
  t: number;
  /** Seconds the walker has been holding the dog back. */
  holdT: number;
}

export class RunSim {
  readonly route: Route;
  readonly dogProfile: DogProfile;
  readonly mode: RunMode;
  readonly tutorial: boolean;

  time = 0;
  treats = 0;
  hits = 0;
  ended: RunEnd | null = null;
  outroT = 0;
  events: SimEvent[] = [];
  readonly collected = new Set<number>();
  /** Obstacles the walker is currently overlapping (entry-based collision). */
  private readonly contacts = new Set<number>();
  readonly knocked = new Set<number>();
  private readonly handledInterests = new Set<number>();
  private readonly shownPrompts = new Set<number>();
  /** Moving cars and pedestrians. */
  readonly life: StreetLife;
  private readonly pedContacts = new Set<number>();
  private lastHitId = -1;
  private readonly handledCritters = new Set<number>();
  /** Raw steer input of the current step (holding back counts even against a wall). */
  private steerInput = 0;
  readonly baseDifficulty: number;
  /** Bolts this run, and how many the walker held back. */
  darts = 0;
  dartsHeld = 0;
  private endSpeed = 0;
  private dogEndSpeed = 0;

  readonly human = {
    s: 0,
    x: 0,
    vxPlayer: 0,
    vxLeash: 0,
    y: 0,
    vy: 0,
    grounded: true,
    /** 0 standing .. 1 fully ducked. */
    duck: 0,
    duckHeld: false,
    stumbleT: 0,
    jumpBufferT: 0,
    slideTarget: null as number | null,
    speed: 0,
    /** Wobble after bumping into a pedestrian. */
    wobbleT: 0,
  };

  readonly dog = {
    s: 0,
    x: 0,
    vx: 0,
    y: 0,
    state: 'cruise' as DogState,
    interest: null as RouteInterest | null,
    glance: false,
    stateT: 0,
    resistT: 0,
    targetX: 0,
    /** 0..1 smoothed for body language. */
    attention: 0,
    pulling: 0,
    lookS: 0,
    lookX: 0,
    sniff: false,
    slideTarget: null as number | null,
    phase: 0,
    /** Hurrying out of a lane because a car is coming. */
    escape: false,
    /** Bolting for a cat or squirrel across the street. */
    dart: null as Dart | null,
    /** Seconds left of trotting back quickly after being held back. */
    returnT: 0,
    /** After a bolt the dog settles for a moment before it notices anything new. */
    calmT: 0,
    /** Waiting at the kerb or between parked cars for a gap (not pulling). */
    waiting: false,
  };

  readonly leash = {
    dx: 0,
    excess: 0,
    /** 0 = slack, 1 = at warning limit, >1 overextended. */
    tension: 0,
    state: 'slack' as LeashState,
    gripT: 0,
    snagT: 0,
  };

  constructor(opts: SimOptions) {
    this.route = opts.route;
    this.dogProfile = opts.dog;
    this.mode = opts.mode;
    this.tutorial = opts.tutorial;
    this.dog.s = L.leadDistance;
    this.human.x = ST.sidewalkCenter;
    this.dog.x = ST.sidewalkCenter;
    this.dog.targetX = ST.sidewalkCenter;
    this.baseDifficulty = Math.max(0, Math.min(1, opts.difficulty ?? 0));
    this.life = new StreetLife(this.route, opts.seed ?? 1, 0, this.baseDifficulty);
    this.dog.phase = opts.dog.id === 'beagle' ? 1.7 : 0.3;
    this.human.speed = opts.dog.pace;
  }

  get distance(): number {
    return Math.max(0, this.human.s);
  }

  get humanHeight(): number {
    return H.standHeight + (H.duckHeight - H.standHeight) * this.human.duck;
  }

  get stumbleProgress(): number {
    return this.human.stumbleT > 0 ? 1 - this.human.stumbleT / C.stumbleDuration : 1;
  }

  /** Current difficulty 0..1. */
  get difficulty(): number {
    if (this.mode === 'free') return Math.max(this.baseDifficulty, Math.min(1, this.distance / DF.freeRunFull));
    return this.baseDifficulty;
  }

  /** The critter the dog is bolting for, if any. */
  get dartCritter(): Critter | null {
    const d = this.dog.dart;
    return d ? (this.life.critters.find((c) => c.id === d.critterId) ?? null) : null;
  }

  /** Which way the bolting dog is heading (+1 right, -1 left), 0 if not bolting. */
  get dartDir(): number {
    const c = this.dartCritter;
    return c ? Math.sign(c.x - this.human.x) || Math.sign(c.x) : 0;
  }

  /** Steering away from a bolting dog: the walker digs in instead of running sideways. */
  get bracing(): boolean {
    return this.dog.dart?.phase === 'run' && this.steerInput * this.dartDir < -0.5;
  }

  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  // -------------------------------------------------------------------------

  step(dt: number, intent: RunIntent): void {
    if (this.ended) {
      this.stepOutro(dt);
      return;
    }
    this.time += dt;
    const hu = this.human;

    if (intent.release) {
      this.end('release');
      return;
    }
    this.steerInput = intent.steer;
    this.life.difficulty = this.difficulty;

    // Pace: the dog sets it; a stumble slows the pair briefly.
    let pace = this.dogProfile.pace;
    if (this.mode === 'free') pace += Math.min(TUNING.freeRun.maxSpeedBonus, this.distance * TUNING.freeRun.speedRampPerMetre);
    else pace += DF.paceBonus * this.baseDifficulty;
    if (hu.stumbleT > 0) {
      hu.stumbleT = Math.max(0, hu.stumbleT - dt);
      const p = 1 - hu.stumbleT / C.stumbleDuration;
      pace *= C.stumbleSpeedFactor + (1 - C.stumbleSpeedFactor) * p;
    }
    if (hu.wobbleT > 0) {
      hu.wobbleT = Math.max(0, hu.wobbleT - dt);
      pace *= PD.wobbleSpeedFactor;
    }
    hu.speed = pace;

    this.stepVertical(dt, intent);
    this.stepDog(dt);
    this.stepHumanLateral(dt, intent);

    // Forward motion.
    const prevS = hu.s;
    const prevDogS = this.dog.s;
    hu.s += pace * dt;
    const lead = L.leadDistance + (hu.stumbleT > 0 ? C.stumbleLeadBonus * (hu.stumbleT / C.stumbleDuration) : 0);
    this.dog.s += pace * dt + (hu.s + lead - this.dog.s) * Math.min(1, dt * 3);

    const ev = { honk: false, screech: false };
    this.life.update(dt, hu.s, [
      { s: hu.s, x: hu.x, radius: H.radius },
      { s: this.dog.s, x: this.dog.x, radius: this.dogProfile.radius },
    ], ev);
    if (ev.honk) this.events.push({ type: 'honk' });
    if (ev.screech) this.events.push({ type: 'screech' });

    this.handleHumanWalls(prevS);
    if (this.ended) return;
    this.handleDogWalls(prevDogS);
    this.keepDogClear();
    this.applyLeash(dt);
    if (this.ended) return;
    this.checkObstacles();
    if (this.ended) return;
    this.checkCars();
    if (this.ended) return;
    this.checkPedestrians();
    this.collectTreats(prevS);
    this.checkPrompts(prevS);
    this.checkSnag(dt);
    if (this.ended) return;
    this.updateDogHop();

    if (this.route.finishS !== null && hu.s >= this.route.finishS) {
      this.end('finish');
      return;
    }
    if (!this.route.isFinite) this.route.ensure(hu.s + TUNING.freeRun.generateAhead);
  }

  // -------------------------------------------------------------------------

  private stepVertical(dt: number, intent: RunIntent): void {
    const hu = this.human;
    hu.jumpBufferT = intent.jump ? H.jumpBuffer : Math.max(0, hu.jumpBufferT - dt);
    if (hu.grounded && hu.jumpBufferT > 0) {
      hu.vy = H.jumpVelocity;
      hu.grounded = false;
      hu.jumpBufferT = 0;
      this.events.push({ type: 'jump' });
    }
    if (!hu.grounded) {
      const g = intent.duck && hu.vy < 2 ? H.fastFallGravity : H.gravity;
      hu.vy -= g * dt;
      hu.y += hu.vy * dt;
      if (hu.y <= 0) {
        hu.y = 0;
        hu.vy = 0;
        hu.grounded = true;
        this.events.push({ type: 'land' });
      }
    }
    hu.duckHeld = intent.duck;
    const target = intent.duck ? 1 : 0;
    const rate = dt / H.duckTransition;
    hu.duck += Math.max(-rate, Math.min(rate, target - hu.duck));
  }

  private stepHumanLateral(dt: number, intent: RunIntent): void {
    const hu = this.human;
    if (hu.slideTarget !== null) {
      const d = hu.slideTarget - hu.x;
      const m = C.slideSpeed * dt;
      if (Math.abs(d) <= m) {
        hu.x = hu.slideTarget;
        hu.slideTarget = null;
      } else hu.x += Math.sign(d) * m;
      hu.vxPlayer = 0;
      hu.vxLeash = 0;
      return;
    }
    const steer = Math.max(-1, Math.min(1, intent.steer));
    const bracing = this.bracing;
    // Bracing: heels dug in, the walker barely moves sideways.
    const target = bracing ? 0 : steer * H.maxLateralSpeed;
    const reversing = steer !== 0 && Math.sign(target) !== Math.sign(hu.vxPlayer) && hu.vxPlayer !== 0;
    const accel = steer === 0 ? H.steerDecel : reversing ? H.steerAccel + H.steerDecel : H.steerAccel;
    const dv = target - hu.vxPlayer;
    hu.vxPlayer += Math.max(-accel * dt, Math.min(accel * dt, dv));

    // Leash tension nudges the walker toward the dog.
    const lz = this.leash;
    const bolting = this.dog.dart?.phase === 'run' ? (bracing ? 0.35 : CR.dartPull) : 1;
    // A dog trotting back after being held back is not pulling.
    if (lz.excess > 0 && this.dog.returnT <= 0) hu.vxLeash += Math.sign(lz.dx) * L.pullAccel * lz.excess * this.dogProfile.pullStrength * bolting * dt;
    hu.vxLeash *= Math.exp(-L.driftDamping * dt);
    hu.x += (hu.vxPlayer + hu.vxLeash) * dt;
  }

  // -------------------------------------------------------------------------
  // Dog behaviour: cue -> pull -> (walker follows | dog yields)

  private stepDog(dt: number): void {
    const dog = this.dog;
    const P = this.dogProfile;
    const hu = this.human;

    if (dog.calmT > 0) dog.calmT = Math.max(0, dog.calmT - dt);
    if (dog.dart) this.stepDart(dt);
    else if (dog.state === 'cruise' && dog.calmT <= 0 && !dog.waiting) {
      this.lookForCritter();
      if (!dog.dart) this.lookForInterest();
    }

    switch (dog.state) {
      case 'notice': {
        dog.stateT += dt;
        const need = P.cueTime * (dog.glance ? 1.6 : 1);
        if (dog.stateT >= need) {
          if (dog.glance) {
            dog.state = 'cruise';
            dog.interest = null;
          } else {
            dog.state = 'pull';
            dog.stateT = 0;
            dog.resistT = 0;
            this.events.push({ type: 'pull', label: dog.interest!.label });
          }
        }
        break;
      }
      case 'pull': {
        dog.stateT += dt;
        const it = dog.interest!;
        if (dog.s >= it.s + 1.5) {
          dog.state = 'cruise';
          dog.interest = null;
          break;
        }
        // Resisting = the leash is tight and the walker is actively steering away from the dog.
        const away = this.human.vxPlayer * Math.sign(this.leash.dx) < -0.8;
        const resisting = this.leash.excess > 0.3 && away && Math.abs(it.x - dog.x) > 0.5;
        dog.resistT = resisting ? dog.resistT + dt : Math.max(0, dog.resistT - dt * 0.5);
        if (dog.resistT >= P.persistence) {
          dog.state = 'yield';
          this.events.push({ type: 'yield' });
        }
        break;
      }
      case 'yield':
        if (!dog.interest || dog.s >= dog.interest.s + 1.5) {
          dog.state = 'cruise';
          dog.interest = null;
        }
        break;
      default:
        break;
    }

    // Target line.
    const humanVx = hu.vxPlayer + hu.vxLeash;
    const humanX = hu.x + humanVx * 0.25;
    let target = humanX + Math.sin(this.time * 0.9 + dog.phase) * P.wander;
    if (dog.state === 'pull' && dog.interest) {
      const reach = L.slackLateral + P.pullReach;
      target = Math.max(humanX - reach, Math.min(humanX + reach, dog.interest.x));
    }

    const dart = dog.dart;
    if (dart) {
      // Bolting: straight for the critter, through parked cars' gaps and traffic.
      // While it crouches and barks it stays put.
      const c = this.dartCritter;
      target = dart.phase === 'cue' || !c ? dog.x : c.x;
      target = this.commitAtWalls(target, humanX);
      dog.escape = false;
    } else {
      target = this.commitAtWalls(target, humanX);
      target = this.avoidBlocks(target, humanX);
      target = this.avoidPedestrians(target, humanX);
      const wanted = target;
      target = this.safeCrossing(target);
      dog.waiting = Math.abs(target - wanted) > 0.05 && Math.abs(target - humanX) > Math.abs(wanted - humanX);
    }
    if (dart) dog.waiting = false;

    const rd = P.radius;
    const iv = intervalFor(this.route.freeIntervals(dog.s), dog.x);
    target = Math.max(iv.a + rd, Math.min(iv.b - rd, target));
    dog.targetX = target;

    if (dog.slideTarget !== null) {
      const d = dog.slideTarget - dog.x;
      const m = 9 * dt;
      if (Math.abs(d) <= m) {
        dog.x = dog.slideTarget;
        dog.slideTarget = null;
      } else dog.x += Math.sign(d) * m;
      dog.vx = 0;
    } else {
      if (dog.returnT > 0) dog.returnT = Math.max(0, dog.returnT - dt);
      let maxV = dog.escape || dog.returnT > 0 ? P.lateralSpeed * 2.5 : dart?.phase === 'run' ? P.lateralSpeed * CR.dartSpeed : P.lateralSpeed;
      // Digging in: while pulling, the dog only reluctantly moves away from what it wants.
      if (dog.state === 'pull' && dog.interest && Math.sign(target - dog.x) !== Math.sign(dog.interest.x - dog.x)) maxV *= DIG_IN;
      const desired = Math.max(-maxV, Math.min(maxV, (target - dog.x) * 4));
      const a = 14 * dt;
      dog.vx += Math.max(-a, Math.min(a, desired - dog.vx));
      dog.x += dog.vx * dt;
    }

    // Body language.
    const engaged = dog.state === 'notice' || dog.state === 'pull' || dart !== null;
    const k = Math.min(1, dt * (dart ? 12 : 6));
    dog.attention += ((engaged ? 1 : 0) - dog.attention) * k;
    dog.pulling += ((dog.state === 'pull' || dart?.phase === 'run' ? 1 : 0) - dog.pulling) * k;
    const critter = dart ? this.dartCritter : null;
    if (critter) {
      dog.lookS = critter.s;
      dog.lookX = critter.x;
    } else if (engaged && dog.interest) {
      dog.lookS = dog.interest.s;
      dog.lookX = dog.interest.x;
    }
    dog.sniff = engaged && !dart && dog.interest?.kind === 'scent';
  }

  /**
   * A cat or squirrel on the far sidewalk: the dog freezes, barks and bolts
   * for it, ignoring traffic. Only from a sidewalk, and only for critters
   * across the street (same-side ones just run off).
   */
  private lookForCritter(): void {
    const dog = this.dog;
    const P = this.dogProfile;
    // Only from the sidewalk proper (not from a courtyard or the park), with the walker on it too.
    const onSidewalk = (x: number) => Math.abs(x) >= ST.curb - P.radius && Math.abs(x) <= ST.buildingLine;
    const ready = onSidewalk(dog.x) && onSidewalk(this.human.x) && Math.sign(dog.x) === Math.sign(this.human.x);
    for (const c of this.life.critters) {
      if (this.handledCritters.has(c.id) || c.state !== 'idle') continue;
      const ahead = c.s - dog.s;
      if (ahead < CR.minAhead || ahead > CR.noticeAhead) continue;
      this.handledCritters.add(c.id);
      if (!ready || Math.sign(c.x) === Math.sign(dog.x) || c.roll >= P.chase.chance) continue;
      dog.state = 'cruise';
      dog.interest = null;
      dog.dart = { critterId: c.id, phase: 'cue', t: 0, holdT: 0 };
      this.darts++;
      this.events.push({ type: 'dartCue', critter: c.kind, away: -this.dartDir });
      return;
    }
  }

  private stepDart(dt: number): void {
    const dog = this.dog;
    const d = dog.dart!;
    const c = this.dartCritter;
    d.t += dt;
    if (d.phase === 'cue') {
      if (d.t >= CR.cue) {
        d.phase = 'run';
        d.t = 0;
        this.events.push({ type: 'dartGo' });
      }
      return;
    }
    // Holding back: the leash is tight and the walker braces against the pull.
    if (this.leash.excess > 0.15 && this.bracing) d.holdT += dt;
    else d.holdT = Math.max(0, d.holdT - dt * 0.5);
    if (d.holdT >= this.dogProfile.chase.hold) {
      this.dartsHeld++;
      this.events.push({ type: 'dartHeld' });
      this.endDart();
      dog.returnT = 0.8;
      this.leash.gripT = 0;
      this.human.vxLeash = 0;
      return;
    }
    const gone = !c || c.state === 'gone' || (c.state === 'flee' && c.fleeT > 0.5);
    if (gone || (c && c.s < dog.s - 3) || d.t > CR.maxDart) this.endDart();
  }

  private endDart(): void {
    this.dog.dart = null;
    this.dog.calmT = 2.5;
    this.dog.vx *= 0.3;
    this.events.push({ type: 'dartEnd' });
  }

  private lookForInterest(): void {
    const dog = this.dog;
    const P = this.dogProfile;
    const maxNotice = Math.max(P.noticeDistance.opening, P.noticeDistance.scent);
    let best: RouteInterest | null = null;
    let bestEff = 0.25;
    for (const it of this.route.interestsNear(dog.s, dog.s + maxNotice)) {
      if (this.handledInterests.has(it.id) || it.s <= dog.s) continue;
      if (it.s - dog.s > P.noticeDistance[it.kind]) continue;
      const eff = it.strength * P.interest[it.kind];
      if (eff >= bestEff) {
        bestEff = eff;
        best = it;
      }
    }
    if (!best) return;
    // Interests at the same spot are one decision.
    for (const it of this.route.interestsNear(best.s - 2, best.s + 2)) this.handledInterests.add(it.id);
    dog.state = 'notice';
    dog.interest = best;
    dog.glance = bestEff < 0.5;
    dog.stateT = 0;
    this.events.push({ type: 'notice', label: best.label, glance: dog.glance });
  }

  /**
   * Shortly before a wall splits the street, the dog picks a side. It keeps
   * its own choice when the walker is close enough to follow; otherwise it
   * follows the walker. This keeps both on the same branch without teleporting.
   */
  private commitAtWalls(target: number, humanX: number): number {
    const dog = this.dog;
    const rd = this.dogProfile.radius;
    for (const w of this.route.wallsNear(dog.s, dog.s + 11)) {
      if (w.s0 <= dog.s || w.s0 > dog.s + 11) continue;
      // Splits are decided late (5 m); a wall closing the dog's own line is seen early (11 m).
      const closesLine = dog.x > w.x0 - rd - 0.3 && dog.x < w.x1 + rd + 0.3;
      if (w.s0 > dog.s + 5 && !closesLine) continue;
      const ivs = this.route.freeIntervals(w.s0 + 0.01);
      const chosen = this.chooseCorridor(ivs, target, humanX);
      const m = rd + 0.3;
      return Math.max(chosen.a + m, Math.min(chosen.b - m, target));
    }
    return target;
  }

  private chooseCorridor(ivs: Interval[], target: number, humanX: number): Interval {
    const intended = intervalFor(ivs, target);
    if (distanceToInterval(intended, humanX) <= COMMIT_REACH) return intended;
    return intervalFor(ivs, humanX);
  }

  private avoidBlocks(target: number, humanX: number): number {
    const dog = this.dog;
    const rd = this.dogProfile.radius;
    for (const o of this.route.obstaclesNear(dog.s, dog.s + 9)) {
      if ((o.spec.cls !== 'block' && !o.spec.dogAvoids) || o.s < dog.s - o.d / 2) continue;
      const half = o.w / 2 + rd + 0.35;
      if (Math.abs(target - o.x) >= half) continue;
      const left = o.x - half;
      const right = o.x + half;
      const ivs = this.route.freeIntervals(o.s);
      const okL = ivs.some((iv) => left - rd >= iv.a && left + rd <= iv.b);
      const okR = ivs.some((iv) => right - rd >= iv.a && right + rd <= iv.b);
      const preferLeft = Math.abs(left - humanX) < Math.abs(right - humanX);
      if (okL && (preferLeft || !okR)) target = left;
      else if (okR) target = right;
    }
    return target;
  }

  private avoidPedestrians(target: number, humanX: number): number {
    const dog = this.dog;
    const half = PD.radius + this.dogProfile.radius + 0.3;
    for (const p of this.life.peds) {
      if (p.s < dog.s - 0.6 || p.s > dog.s + 7) continue;
      if (Math.abs(target - p.x) >= half) continue;
      const left = p.x - half;
      const right = p.x + half;
      target = Math.abs(left - humanX) < Math.abs(right - humanX) ? left : right;
    }
    return target;
  }

  /**
   * The dog never walks into traffic. Its sideways path to `target` crosses
   * the parking strip and the lanes in order; it stops before the first one
   * that is not clear and waits for a gap. If a car comes while it is in a
   * lane, it hurries out.
   */
  private safeCrossing(target: number): number {
    const dog = this.dog;
    const rd = this.dogProfile.radius;
    dog.escape = false;
    // Already in a lane with a car coming: get out, preferably toward the target.
    for (const band of BANDS) {
      if (band.lane === null || dog.x <= band.a - rd || dog.x >= band.b + rd) continue;
      if (this.life.timeToLane(band.lane, dog.s, this.human.speed) < 1.1) {
        dog.escape = true;
        const toA = band.a - rd - 0.3;
        const toB = band.b + rd + 0.3;
        const preferB = target > dog.x;
        const nearB = Math.abs(toB - dog.x) < Math.abs(toA - dog.x);
        return preferB || nearB ? toB : toA;
      }
    }
    // From a sidewalk, only step off the kerb for a crossing that is clear all
    // the way: gap in this parking strip, no car coming, a gap on the far side.
    const onSidewalk = Math.abs(dog.x) >= ST.curb - rd;
    if (onSidewalk && Math.abs(target) < ST.curb + rd) {
      const here = Math.sign(dog.x);
      const across = Math.sign(target) === -here && Math.abs(target) > ST.parkingInner;
      if (!across || !this.crossingClear(here)) return here * (ST.curb + rd + 0.1);
    }
    const dir = Math.sign(target - dog.x);
    if (dir === 0) return target;
    // Out in the road and heading back toward the walker: slip through any short gap, quickly.
    const inRoad = Math.abs(dog.x) < ST.curb - rd;
    const homeward = inRoad && dog.state === 'cruise' && Math.sign(this.human.x - dog.x) === dir;
    if (homeward) dog.escape = true;
    const ordered = dir > 0 ? [...BANDS].reverse() : BANDS;
    const lo = Math.min(dog.x, target);
    const hi = Math.max(dog.x, target);
    for (const band of ordered) {
      if (band.b <= lo - rd || band.a >= hi + rd) continue;
      const inside = dog.x > band.a - rd && dog.x < band.b + rd;
      if (inside) continue;
      if (!this.bandClear(band, homeward)) return dir > 0 ? band.a - rd - 0.15 : band.b + rd + 0.15;
    }
    return target;
  }

  /** Whole-street crossing check from the sidewalk on side `here` (+1 right, -1 left). */
  private crossingClear(here: number): boolean {
    const dog = this.dog;
    const pace = this.human.speed;
    const lat = this.dogProfile.lateralSpeed;
    const near = BANDS.find((b) => b.lane === null && Math.sign(b.a + b.b) === here)!;
    if (!this.bandClear(near)) return false;
    for (const lane of ST.laneCenters) {
      const reachT = (Math.abs(dog.x - lane) + ST.laneHalfWidth) / lat;
      if (this.life.timeToLane(lane, dog.s + pace * reachT, pace) < TR.dogSafeTime) return false;
    }
    const far = BANDS.find((b) => b.lane === null && Math.sign(b.a + b.b) === -here)!;
    const arriveS = dog.s + pace * ((Math.abs(dog.x) + ST.parkingInner) / lat);
    for (const o of this.route.obstaclesNear(arriveS - 4, arriveS + 6)) {
      if (o.spec.cls !== 'block') continue;
      if (o.x + o.w / 2 <= far.a || o.x - o.w / 2 >= far.b) continue;
      if (o.s + o.d / 2 > arriveS - 2.5 && o.s - o.d / 2 < arriveS + 4.5) return false;
    }
    return true;
  }

  private bandClear(band: { a: number; b: number; lane: number | null }, short = false): boolean {
    const dog = this.dog;
    if (band.lane !== null) return this.life.timeToLane(band.lane, dog.s, this.human.speed) > (short ? 1.0 : TR.dogSafeTime);
    const ahead = short ? 1.3 : 3.5;
    for (const o of this.route.obstaclesNear(dog.s - 1, dog.s + 4)) {
      if (o.spec.cls !== 'block') continue;
      if (o.x + o.w / 2 <= band.a || o.x - o.w / 2 >= band.b) continue;
      if (o.s + o.d / 2 > dog.s - (short ? 0.3 : 0.6) && o.s - o.d / 2 < dog.s + ahead) return false;
    }
    return true;
  }

  /** The dog is solid: it never overlaps blocks, hydrants, cars or people. */
  private keepDogClear(): void {
    const dog = this.dog;
    const rd = this.dogProfile.radius;
    const push = (cx: number, halfW: number) => {
      const left = cx - halfW;
      const right = cx + halfW;
      const iv = intervalFor(this.route.freeIntervals(dog.s), dog.x);
      const okL = left - rd >= iv.a - 0.01;
      const okR = right + rd <= iv.b + 0.01;
      // Step around on the walker's side when both are free (never into the road away from the walker).
      const goLeft = okL && (!okR || this.human.x < cx);
      dog.x = goLeft ? left : right;
      dog.vx = 0;
    };
    for (const o of this.route.obstaclesNear(dog.s - 3, dog.s + 3)) {
      if (o.spec.cls !== 'block' && !o.spec.dogAvoids) continue;
      if (Math.abs(dog.s - o.s) >= o.d / 2 + 0.3) continue;
      const half = o.w / 2 + rd;
      if (Math.abs(dog.x - o.x) < half) push(o.x, half + 0.02);
    }
    for (const c of this.life.cars) {
      if (Math.abs(dog.s - c.s) >= c.length / 2 + 0.3) continue;
      const half = c.width / 2 + rd;
      if (Math.abs(dog.x - c.x) < half) push(c.x, half + 0.02);
    }
    for (const p of this.life.peds) {
      if (Math.abs(dog.s - p.s) >= 0.5) continue;
      const half = PD.radius + rd;
      if (Math.abs(dog.x - p.x) < half) push(p.x, half + 0.02);
    }
  }

  /** Moving cars: running into one (or stepping in front of one) ends the run. */
  private checkCars(): void {
    const hu = this.human;
    for (const c of this.life.cars) {
      if (Math.abs(hu.s - c.s) >= c.length / 2 + H.halfDepth) continue;
      if (Math.abs(hu.x - c.x) >= c.width / 2 + H.radius) continue;
      if (hu.y > 1.4) continue;
      this.events.push({ type: 'hit', severity: 'heavy', label: 'a car' });
      this.end('crash', c.v > 1 ? 'an oncoming car' : 'a stopped car');
      return;
    }
  }

  /** Bumping a pedestrian makes the walker wobble; it never ends the run. */
  private checkPedestrians(): void {
    const hu = this.human;
    const reach = H.radius + PD.radius;
    for (const p of this.life.peds) {
      const touching = Math.abs(hu.s - p.s) < 0.55 && Math.abs(hu.x - p.x) < reach && hu.y < 1.0;
      if (!touching) {
        this.pedContacts.delete(p.id);
        continue;
      }
      if (this.pedContacts.has(p.id)) continue;
      this.pedContacts.add(p.id);
      const away = hu.x >= p.x ? 1 : -1;
      hu.vxLeash += away * PD.bumpPush;
      hu.wobbleT = PD.wobbleDuration;
      p.bumpT = 1.0;
      p.x -= away * 0.35;
      this.events.push({ type: 'bump' });
    }
  }

  // -------------------------------------------------------------------------
  // Walls and corridors

  private handleHumanWalls(prevS: number): void {
    const hu = this.human;
    const r = H.radius;
    for (const w of this.route.wallsNear(prevS, hu.s)) {
      if (!(w.s0 > prevS && w.s0 <= hu.s)) continue;
      if (hu.x > w.x0 - r && hu.x < w.x1 + r && hu.slideTarget === null) {
        // Clipped the front of a wall or gatepost: stumble and slide to the dog's side.
        const ivs = this.route.freeIntervals(w.s0 + 0.01);
        const dogIv = intervalFor(ivs, this.dog.x);
        const near = intervalFor(ivs, hu.x);
        const iv = distanceToInterval(dogIv, hu.x) <= 1.4 ? dogIv : near;
        hu.slideTarget = Math.max(iv.a + r + 0.02, Math.min(iv.b - r - 0.02, hu.x));
        this.hit('light', wallLabel(w));
        if (this.ended) return;
      }
    }
    if (hu.slideTarget === null) this.clampHuman();
  }

  private clampHuman(): void {
    const hu = this.human;
    const r = H.radius;
    const iv = intervalFor(this.route.freeIntervals(hu.s), hu.x);
    if (hu.x < iv.a + r) {
      hu.x = iv.a + r;
      if (hu.vxPlayer < 0) hu.vxPlayer = 0;
      if (hu.vxLeash < 0) hu.vxLeash = 0;
    } else if (hu.x > iv.b - r) {
      hu.x = iv.b - r;
      if (hu.vxPlayer > 0) hu.vxPlayer = 0;
      if (hu.vxLeash > 0) hu.vxLeash = 0;
    }
  }

  private handleDogWalls(prevDogS: number): void {
    const dog = this.dog;
    const rd = this.dogProfile.radius;
    for (const w of this.route.wallsNear(prevDogS, dog.s)) {
      if (!(w.s0 > prevDogS && w.s0 <= dog.s)) continue;
      if (dog.x > w.x0 - rd && dog.x < w.x1 + rd) {
        const ivs = this.route.freeIntervals(w.s0 + 0.01);
        const iv = this.chooseCorridor(ivs, dog.targetX, this.human.x);
        dog.slideTarget = Math.max(iv.a + rd + 0.05, Math.min(iv.b - rd - 0.05, dog.x));
      }
    }
    if (dog.slideTarget === null) this.clampDog();
  }

  private clampDog(): void {
    const dog = this.dog;
    const rd = this.dogProfile.radius;
    const iv = intervalFor(this.route.freeIntervals(dog.s), dog.x);
    if (dog.x < iv.a + rd) {
      dog.x = iv.a + rd;
      if (dog.vx < 0) dog.vx = 0;
    } else if (dog.x > iv.b - rd) {
      dog.x = iv.b - rd;
      if (dog.vx > 0) dog.vx = 0;
    }
  }

  // -------------------------------------------------------------------------
  // Leash

  private applyLeash(dt: number): void {
    const hu = this.human;
    const dog = this.dog;
    const lz = this.leash;
    let dx = dog.x - hu.x;
    if (Math.abs(dx) > L.hardLateral && hu.slideTarget === null) {
      // The leash is at its hard limit: it drags the dog and the walker together.
      const sign = Math.sign(dx);
      const over = Math.abs(dx) - L.hardLateral;
      if (dog.slideTarget === null) {
        // A pulling dog drags the walker; otherwise (or against a braced walker) the walker is the anchor.
        const dogPulls = (dog.state === 'pull' || dog.dart?.phase === 'run') && !this.bracing;
        dog.x -= sign * over * (dogPulls ? 0.4 : 0.9);
        this.clampDog();
      }
      dx = dog.x - hu.x;
      const rest = Math.abs(dx) - L.hardLateral;
      if (rest > 0) {
        hu.x += sign * rest;
        if (hu.vxPlayer * sign < 0) hu.vxPlayer = 0;
        this.clampHuman();
      }
      dx = dog.x - hu.x;
    }
    const adx = Math.abs(dx);
    lz.dx = dx;
    lz.excess = Math.max(0, adx - L.slackLateral);
    lz.tension = lz.excess / (L.maxLateral - L.slackLateral);
    const prevState = lz.state;
    lz.state = adx > L.maxLateral ? 'warning' : lz.excess > 0.05 ? 'tension' : 'slack';
    if (lz.state === 'warning') {
      if (prevState !== 'warning') this.events.push({ type: 'gripWarning' });
      // Bracing against a bolting dog, the walker holds on longer. A dog
      // calmly waiting for a gap between parked cars is not pulling.
      const calmWait = dog.waiting && dog.state === 'cruise' && !dog.dart;
      lz.gripT += calmWait ? 0 : this.bracing ? dt * 0.5 : dt;
      if (lz.gripT >= L.recoveryWindow) this.end('lostGrip');
    } else {
      lz.gripT = Math.max(0, lz.gripT - L.gripRecoveryRate * dt);
    }
  }

  /** The leash may not pass through solid walls for long. */
  private checkSnag(dt: number): void {
    const hu = this.human;
    const lz = this.leash;
    if (hu.slideTarget !== null || this.dog.slideTarget !== null) {
      lz.snagT = 0;
      return;
    }
    let snag = false;
    for (const w of this.route.wallsNear(hu.s, this.dog.s)) {
      // Only walls the walker is already alongside: the leash slides around corners ahead.
      if (w.s0 > hu.s - 0.5) continue;
      // A leash passes over a low hedge or wall.
      if ((w.height ?? 2.5) <= 1.2) continue;
      if (segmentHitsRect(hu.s, hu.x, this.dog.s, this.dog.x, w.s0 + 0.05, w.s1 - 0.05, w.x0 + 0.05, w.x1 - 0.05)) {
        snag = true;
        break;
      }
    }
    lz.snagT = snag ? lz.snagT + dt : 0;
    if (lz.snagT >= L.snagWindow) this.end('snag');
  }

  // -------------------------------------------------------------------------
  // Obstacles, treats, prompts

  private checkObstacles(): void {
    const hu = this.human;
    const height = this.humanHeight;
    for (const o of this.route.obstaclesNear(hu.s - 3, hu.s + 3)) {
      const overlapS = Math.abs(hu.s - o.s) < o.d / 2 + H.halfDepth;
      const overlapX = Math.abs(hu.x - o.x) < o.w / 2 + H.radius;
      if (!overlapS || !overlapX) {
        this.contacts.delete(o.id);
        continue;
      }
      if (this.contacts.has(o.id)) continue;
      // Bumping the same object again while still stumbling is the same collision.
      if (this.human.stumbleT > 0 && this.lastHitId === o.id) continue;
      let blocked: boolean;
      if (o.spec.cls === 'overhead') blocked = hu.y + height > o.spec.h;
      else blocked = hu.y < o.spec.h - 0.02;
      if (!blocked) continue;
      this.contacts.add(o.id);
      this.knocked.add(o.id);
      this.lastHitId = o.id;
      this.onObstacle(o);
      if (this.ended) return;
    }
  }

  private onObstacle(o: RouteObstacle): void {
    const hu = this.human;
    if (o.spec.cls === 'block' && o.spec.severity === 'light') {
      // Bounce off to the nearer side.
      const half = o.w / 2 + H.radius + 0.05;
      const ivs = this.route.freeIntervals(o.s);
      const left = o.x - half;
      const right = o.x + half;
      const fits = (x: number) => ivs.some((iv) => x - H.radius >= iv.a - 1e-6 && x + H.radius <= iv.b + 1e-6);
      const preferLeft = hu.x < o.x;
      hu.slideTarget = (preferLeft && fits(left)) || !fits(right) ? left : right;
    }
    this.hit(o.spec.severity, o.spec.label, o.id, o.spec.cls);
  }

  private hit(severity: 'light' | 'heavy', label: string, obstacleId?: number, cls?: string): void {
    this.events.push({ type: 'hit', severity, label, obstacleId, cls });
    if (severity === 'heavy') {
      this.end('crash', label);
      return;
    }
    if (this.human.stumbleT > 0) {
      this.end('doubleHit', label);
      return;
    }
    this.hits++;
    this.human.stumbleT = C.stumbleDuration;
  }

  private collectTreats(prevS: number): void {
    const hu = this.human;
    const P = TUNING.pickups;
    const top = hu.y + this.humanHeight + 0.3;
    for (const t of this.route.treatsNear(prevS - P.halfDepth, hu.s + P.halfDepth)) {
      if (this.collected.has(t.id)) continue;
      if (Math.abs(t.x - hu.x) > P.radius) continue;
      if (t.y < hu.y - 0.3 || t.y > top) continue;
      this.collected.add(t.id);
      this.treats++;
      this.events.push({ type: 'treat', id: t.id });
    }
  }

  private checkPrompts(prevS: number): void {
    if (!this.tutorial) return;
    for (const p of this.route.promptsNear(prevS - 0.01, this.human.s)) {
      if (this.shownPrompts.has(p.id)) continue;
      this.shownPrompts.add(p.id);
      this.events.push({ type: 'prompt', key: p.key });
    }
  }

  private updateDogHop(): void {
    const dog = this.dog;
    let y = 0;
    for (const o of this.route.obstaclesNear(dog.s - 1.3, dog.s + 1.3)) {
      if (o.spec.cls !== 'low') continue;
      if (Math.abs(o.x - dog.x) > o.w / 2 + this.dogProfile.radius) continue;
      const u = Math.abs(o.s - dog.s) / 1.3;
      if (u < 1) y = Math.max(y, (1 - u * u) * (o.spec.h + 0.2));
    }
    dog.y = y;
  }

  // -------------------------------------------------------------------------

  private end(reason: EndReason, label?: string): void {
    if (this.ended) return;
    this.ended = { reason, label, distance: Math.floor(this.distance), treats: this.treats, time: this.time };
    this.endSpeed = this.human.speed;
    this.dogEndSpeed = this.human.speed;
    this.events.push({ type: 'end', reason });
  }

  /** Brief end reaction: the pair slows down; a released dog trots on and looks back. */
  private stepOutro(dt: number): void {
    this.outroT += dt;
    const reason = this.ended!.reason;
    const hu = this.human;
    const dog = this.dog;
    const humanStop = reason === 'crash' || reason === 'doubleHit' ? 0.35 : 0.9;
    const humanV = this.endSpeed * Math.max(0, 1 - this.outroT / humanStop);
    hu.s += humanV * dt;
    if (!hu.grounded) {
      hu.vy -= H.gravity * dt;
      hu.y = Math.max(0, hu.y + hu.vy * dt);
      if (hu.y === 0) hu.grounded = true;
    }
    const free = reason === 'release' || reason === 'lostGrip' || reason === 'snag';
    const dogStop = free ? 1.2 : reason === 'finish' ? 1.0 : 0.6;
    const dogV = this.dogEndSpeed * Math.max(0, 1 - this.outroT / dogStop);
    dog.s += dogV * dt;
    dog.y = 0;
    dog.pulling = Math.max(0, dog.pulling - dt * 3);
    dog.attention = Math.max(0, dog.attention - dt * 3);
  }
}

function wallLabel(w: RouteWall): string {
  switch (w.kind) {
    case 'gatePost':
    case 'courtyardWall':
      return 'the gatepost';
    case 'kiosk':
      return 'the kiosk';
    case 'hedge':
      return 'the hedge';
    case 'building':
      return 'the corner of a building';
    default:
      return 'the corner';
  }
}

/** Liang–Barsky segment vs axis-aligned rectangle test in (s, x) space. */
export function segmentHitsRect(
  s0: number,
  x0: number,
  s1: number,
  x1: number,
  rs0: number,
  rs1: number,
  rx0: number,
  rx1: number,
): boolean {
  if (rs1 <= rs0 || rx1 <= rx0) return false;
  let t0 = 0;
  let t1 = 1;
  const ds = s1 - s0;
  const dx = x1 - x0;
  const p = [-ds, ds, -dx, dx];
  const q = [s0 - rs0, rs1 - s0, x0 - rx0, rx1 - x0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}
