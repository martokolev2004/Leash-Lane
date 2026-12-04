import { TUNING } from '../config/tuning';
import { makeRng } from './rng';
import { intervalFor, type Route } from './route';

const T = TUNING.traffic;
const P = TUNING.pedestrians;
const ST = TUNING.street;
const CR = TUNING.critters;
const DF = TUNING.difficulty;

/** An oncoming car. It moves toward -s (toward the walker). */
export interface Car {
  id: number;
  /** Centre of the car along the route. */
  s: number;
  x: number;
  /** Current speed (m/s, always >= 0). */
  v: number;
  cruise: number;
  length: number;
  width: number;
  color: number;
  braking: boolean;
  /** Seconds since the last horn. */
  honkT: number;
}

export interface Pedestrian {
  id: number;
  s: number;
  x: number;
  /** Signed speed along the route (negative = walking toward the walker). */
  v: number;
  /** Preferred line on the sidewalk. */
  lineX: number;
  bumpT: number;
  look: number;
}

export type CritterKind = 'cat' | 'squirrel';

/** A cat or squirrel by a building on a sidewalk. Runs off when a dog comes close. */
export interface Critter {
  id: number;
  kind: CritterKind;
  s: number;
  x: number;
  state: 'idle' | 'flee' | 'gone';
  fleeT: number;
  /** 0..1, compared with the dog's chase chance. */
  roll: number;
  look: number;
}

export interface Mover {
  s: number;
  x: number;
  radius: number;
}

export interface LifeEvents {
  honk: boolean;
  /** A car braked hard for the walker or the dog. */
  screech: boolean;
}

/** Sidewalk band on a side (+1 right, -1 left), as [inner, outer] absolute x. */
function sidewalk(side: number): [number, number] {
  return side > 0 ? [ST.curb + 0.4, ST.buildingLine - 0.4] : [-ST.buildingLine + 0.4, -ST.curb - 0.4];
}

/**
 * Moving cars and pedestrians. Deterministic for a given seed.
 * Cars brake for anything in their lane; pedestrians step aside a little
 * but still need to be steered around.
 */
export class StreetLife {
  readonly cars: Car[] = [];
  readonly peds: Pedestrian[] = [];
  readonly critters: Critter[] = [];
  /** 0..1: more cars, people and critters. Set by the run each step. */
  difficulty = 0;
  private readonly rand: () => number;
  /** Separate stream so critters never change where cars and people appear. */
  private readonly critterRand: () => number;
  private carCursor: number;
  private pedCursor: number;
  private critterCursor: number;
  private nextId = 1;

  constructor(
    private readonly route: Route,
    seed: number,
    startS: number,
    difficulty = 0,
  ) {
    this.rand = makeRng(seed ^ 0x5bd1e995);
    this.critterRand = makeRng(seed ^ 0x2c1b3c6d);
    this.carCursor = startS + 35;
    this.pedCursor = startS + 18;
    this.critterCursor = startS + CR.firstAt;
    this.difficulty = difficulty;
  }

  private density(s: number, key: 'traffic' | 'pedestrians'): number {
    if (this.route.isFinite && s > this.route.length - 2) return 0;
    this.route.ensure(s + 1);
    if (s > this.route.length) return 0;
    const d = this.route.segmentAt(s).data[key];
    if (d <= 0) return 0;
    const bonus = key === 'traffic' ? DF.trafficBonus : DF.pedestrianBonus;
    return Math.min(1.6, d * (1 + bonus * this.difficulty));
  }

  private spawn(humanS: number): void {
    while (this.carCursor < humanS + T.spawnAhead) {
      const d = this.density(this.carCursor, 'traffic');
      if (this.route.isFinite && this.carCursor > this.route.length) break;
      if (d <= 0) {
        this.carCursor += 10;
        continue;
      }
      const lane = ST.laneCenters[this.rand() < 0.5 ? 0 : 1];
      const clear = this.cars.every((c) => Math.abs(c.x - lane) > 0.5 || Math.abs(c.s - this.carCursor) > T.carLength + 3);
      if (clear) {
        const cruise = T.minSpeed + this.rand() * (T.maxSpeed - T.minSpeed);
        this.cars.push({
          id: this.nextId++,
          s: this.carCursor,
          x: lane,
          v: cruise,
          cruise,
          length: T.carLength,
          width: T.carWidth,
          color: Math.floor(this.rand() * 8),
          braking: false,
          honkT: 9,
        });
      }
      const gap = Math.max(T.carLength + 8, T.sparseGap + (T.denseGap - T.sparseGap) * d);
      this.carCursor += gap * (0.6 + this.rand() * 0.8);
    }
    while (this.pedCursor < humanS + P.spawnAhead) {
      const d = this.density(this.pedCursor, 'pedestrians');
      if (this.route.isFinite && this.pedCursor > this.route.length) break;
      if (d <= 0) {
        this.pedCursor += 8;
        continue;
      }
      const side = this.rand() < 0.5 ? 1 : -1;
      const [a, b] = sidewalk(side);
      const x = a + (b - a) * this.rand();
      if (this.spotFree(this.pedCursor, x)) {
        const toward = this.rand() < 0.7;
        this.peds.push({
          id: this.nextId++,
          s: this.pedCursor,
          x,
          v: toward ? -P.walkSpeed * (0.85 + this.rand() * 0.3) : P.walkSpeed * 0.8,
          lineX: x,
          bumpT: 0,
          look: Math.floor(this.rand() * 6),
        });
      }
      const gap = Math.max(6, P.sparseGap + (P.denseGap - P.sparseGap) * d);
      this.pedCursor += gap * (0.6 + this.rand() * 0.8);
    }
    while (this.critterCursor < humanS + CR.spawnAhead) {
      const r = this.critterRand;
      if (this.route.isFinite && this.critterCursor > this.route.length - 30) break;
      // Critters live where people do: quiet test routes (no life) have none.
      if (this.density(this.critterCursor, 'pedestrians') <= 0) {
        this.critterCursor += 10;
        continue;
      }
      const side = r() < 0.5 ? 1 : -1;
      const x = side * (ST.buildingLine - 0.75);
      const kind: CritterKind = r() < 0.6 ? 'cat' : 'squirrel';
      const roll = r();
      const look = Math.floor(r() * 4);
      if (this.spotFree(this.critterCursor, x)) {
        this.critters.push({ id: this.nextId++, kind, s: this.critterCursor, x, state: 'idle', fleeT: 0, roll, look });
      }
      const gap = CR.sparseGap + (CR.denseGap - CR.sparseGap) * this.difficulty;
      this.critterCursor += gap * (0.7 + r() * 0.6);
    }
  }

  private spotFree(s: number, x: number): boolean {
    const iv = intervalFor(this.route.freeIntervals(s), x);
    if (x < iv.a + 0.4 || x > iv.b - 0.4) return false;
    return !this.route.obstaclesNear(s - 2, s + 2).some((o) => Math.abs(o.x - x) < o.w / 2 + 0.6 && Math.abs(o.s - s) < o.d / 2 + 1.5);
  }

  /** Is anything in this car's lane ahead of it, closer than its braking distance? */
  private blockedAhead(c: Car, things: Mover[]): { blocked: boolean; byWalker: boolean } {
    const front = c.s - c.length / 2;
    const reach = T.brakeMargin + c.v * T.brakeLookTime;
    let blocked = false;
    let byWalker = false;
    for (const o of this.cars) {
      if (o === c || Math.abs(o.x - c.x) > 1) continue;
      const rear = o.s + o.length / 2;
      if (rear <= front + 0.1 && front - rear < reach) blocked = true;
    }
    for (let i = 0; i < things.length; i++) {
      const t = things[i];
      if (Math.abs(t.x - c.x) > c.width / 2 + t.radius + 0.5) continue;
      if (t.s <= front + 0.5 && front - t.s < reach) {
        blocked = true;
        if (i < 2) byWalker = true;
      }
    }
    return { blocked, byWalker };
  }

  /**
   * Advance cars and pedestrians. `things[0]` is the walker and `things[1]`
   * the dog; cars brake for both.
   */
  update(dt: number, humanS: number, things: Mover[], events: LifeEvents): void {
    this.spawn(humanS);
    const walker = things[0];

    for (const c of this.cars) {
      const { blocked, byWalker } = this.blockedAhead(c, things);
      if (blocked && byWalker && !c.braking && c.v > 4 && c.s - humanS < 30) events.screech = true;
      c.braking = blocked;
      if (blocked) c.v = Math.max(0, c.v - T.brakeDecel * dt);
      else c.v = Math.min(c.cruise, c.v + T.accel * dt);
      c.honkT += dt;
      if (byWalker && c.honkT > 2.5 && c.s - humanS < 40) {
        c.honkT = 0;
        events.honk = true;
      }
      c.s -= c.v * dt;
    }
    for (let i = this.cars.length - 1; i >= 0; i--) if (this.cars[i].s + this.cars[i].length / 2 < humanS - 30) this.cars.splice(i, 1);

    for (const p of this.peds) {
      p.bumpT = Math.max(0, p.bumpT - dt);
      p.s += p.v * (p.bumpT > 0 ? 0.3 : 1) * dt;
      const dir = Math.sign(p.v) || -1;
      let target = p.lineX;
      // Walk around anything on the sidewalk ahead.
      for (const o of this.route.obstaclesNear(p.s - 4, p.s + 4)) {
        const ahead = (o.s - p.s) * dir;
        if (ahead < -o.d / 2 || ahead > 4 + o.d / 2) continue;
        const half = o.w / 2 + P.radius + 0.25;
        if (Math.abs(target - o.x) < half) target = Math.abs(o.x - half - p.x) < Math.abs(o.x + half - p.x) ? o.x - half : o.x + half;
      }
      // Give way to the walker a little: a half step aside, not a full dodge.
      const ahead = (walker.s - p.s) * dir;
      if (ahead > 0 && ahead < 7 && Math.abs(walker.x - p.x) < 0.9) target += walker.x > p.x ? -0.5 : 0.5;
      const iv = intervalFor(this.route.freeIntervals(p.s), p.x);
      target = Math.max(iv.a + P.radius, Math.min(iv.b - P.radius, target));
      const maxStep = 0.9 * dt;
      p.x += Math.max(-maxStep, Math.min(maxStep, target - p.x));
      p.x = Math.max(iv.a + P.radius, Math.min(iv.b - P.radius, p.x));
    }
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const p = this.peds[i];
      if (p.s < humanS - 25 || p.s > humanS + 200) this.peds.splice(i, 1);
    }

    // Critters bolt for the building line when the dog (or the walker) gets close.
    for (const c of this.critters) {
      if (c.state === 'idle') {
        for (const t of things) {
          if (Math.abs(t.s - c.s) < 5 && Math.abs(t.x - c.x) < CR.fleeReach) c.state = 'flee';
        }
      } else if (c.state === 'flee') {
        c.fleeT += dt;
        c.s += CR.fleeSpeed * 0.7 * dt;
        const out = Math.sign(c.x) * (ST.buildingLine + 0.4);
        c.x += Math.max(-CR.fleeSpeed * dt, Math.min(CR.fleeSpeed * dt, out - c.x));
        if (c.fleeT > 0.9) c.state = 'gone';
      }
    }
    for (let i = this.critters.length - 1; i >= 0; i--) {
      const c = this.critters[i];
      if (c.state === 'gone' || c.s < humanS - 20) this.critters.splice(i, 1);
    }
  }

  /**
   * Seconds until a car in the lane centred on `laneX` reaches `s`,
   * for something moving forward at `pace`. 0 if a car is already alongside.
   */
  timeToLane(laneX: number, s: number, pace: number): number {
    let best = Infinity;
    for (const c of this.cars) {
      if (Math.abs(c.x - laneX) > 1) continue;
      const front = c.s - c.length / 2;
      const rear = c.s + c.length / 2;
      if (rear < s - 1.2) continue; // already passed
      if (front <= s + 1.2) return 0; // alongside
      best = Math.min(best, (front - s) / Math.max(0.5, c.v + pace));
    }
    return best;
  }
}
