import { TUNING } from '../config/tuning';
import { intervalFor, type Interval } from './route';
import type { RunIntent, RunSim } from './sim';

/**
 * left / right: at every split take the left-most / right-most corridor.
 * dog: follow the dog wherever it leads (across the street included).
 * stay: keep to the current sidewalk and ignore the dog's ideas.
 */
export type BranchPolicy = 'left' | 'right' | 'dog' | 'stay';

const ST = TUNING.street;

/**
 * A simple scripted player. Used by the route validation tests and by the
 * title-screen backdrop. It picks a corridor at every split, keeps to a
 * sidewalk, steers around blocks and people, waits for traffic before
 * stepping into a lane, jumps low obstacles and ducks under bars.
 */
export class Bot {
  /** Corridors chosen per wall split (by wall s0), for assertions. */
  readonly choices = new Map<number, Interval>();
  private duckUntil = -1;

  /** holdsBack: when the dog bolts for a critter, steer away until it gives up. */
  constructor(
    readonly policy: BranchPolicy,
    readonly holdsBack = true,
  ) {}

  intent(sim: RunSim): RunIntent {
    const hu = sim.human;
    const route = sim.route;
    const r = TUNING.human.radius;
    const side = hu.x >= 0 ? 1 : -1;
    let target = side * ST.sidewalkCenter;

    // Upcoming split (courtyard divider, kiosk, hedge): pick a corridor.
    const split = route
      .wallsNear(hu.s, hu.s + 30)
      .filter((w) => w.s0 > hu.s && w.kind !== 'building')
      .sort((a, b) => a.s0 - b.s0)[0];
    let corridor: Interval | null = null;
    if (split && this.policy !== 'stay' && this.policy !== 'dog') {
      corridor = this.choices.get(split.s0) ?? null;
      if (!corridor) {
        const ivs = route.freeIntervals(split.s0 + 0.01).filter((iv) => iv.b - iv.a > 1.8);
        corridor = this.policy === 'left' ? ivs[0] : ivs[ivs.length - 1];
        this.choices.set(split.s0, corridor);
      }
    }
    if (corridor) {
      target = Math.max(corridor.a, Math.min(corridor.b, target));
      if (target === corridor.a || target === corridor.b) target = (corridor.a + corridor.b) / 2;
    } else if (this.policy === 'dog') {
      // Follow the dog's choices, but not a dog that bolted into the road and is coming back.
      const stray = Math.abs(sim.dog.x) < ST.curb && sim.dog.state !== 'pull';
      if (!stray) target = sim.dog.x;
    }

    // If a wall or hedge separates us from the dog, stay within easy leash reach.
    const between = route
      .wallsAt(hu.s)
      .some((w) => w.kind !== 'building' && w.x0 > Math.min(hu.x, sim.dog.x) && w.x1 < Math.max(hu.x, sim.dog.x));
    if (between) target = Math.max(sim.dog.x - 2.0, Math.min(sim.dog.x + 2.0, target));

    target = this.throughGaps(sim, target);
    target = this.bestLine(sim, target, corridor !== null || this.policy === 'dog' ? 2.5 : this.policy === 'stay' ? 3 : 1);

    // Jump / duck.
    let jump = false;
    for (const o of route.obstaclesNear(hu.s, hu.s + 8)) {
      if (Math.abs(o.x - hu.x) >= o.w / 2 + r + 0.2) continue;
      const front = o.s - o.d / 2 - TUNING.human.halfDepth - hu.s;
      if (o.spec.cls === 'low' && front > 0 && front <= hu.speed * 0.13 && hu.grounded) jump = true;
      if (o.spec.cls === 'overhead' && front < 4 && o.s + o.d / 2 + 0.5 > hu.s) this.duckUntil = o.s + o.d / 2 + 0.6;
    }
    const duck = hu.s < this.duckUntil;

    const err = target - hu.x;
    const v = hu.vxPlayer + hu.vxLeash;
    let steer = Math.abs(err) < 0.08 && Math.abs(v) < 0.5 ? 0 : Math.max(-1, Math.min(1, err * 2.2 - v * 0.42));
    const dart = sim.dog.dart;
    if (dart) {
      if (!this.holdsBack) steer = 0;
      else if (dart.phase === 'run') steer = -sim.dartDir;
    }
    return { steer, jump, duck, release: false };
  }

  /** Only cut through a parking strip where there is a gap right now. */
  private throughGaps(sim: RunSim, desired: number): number {
    const hu = sim.human;
    const r = TUNING.human.radius;
    for (const side of [1, -1]) {
      const a = side > 0 ? ST.parkingInner : -ST.curb;
      const b = side > 0 ? ST.curb : -ST.parkingInner;
      const lo = Math.min(hu.x, desired);
      const hi = Math.max(hu.x, desired);
      if (b <= lo || a >= hi) continue;
      if (hu.x > a - r && hu.x < b + r) continue; // already in the strip
      const blocked = sim.route
        .obstaclesNear(hu.s - 1, hu.s + 6)
        .some((o) => o.spec.cls === 'block' && o.x + o.w / 2 > a && o.x - o.w / 2 < b && o.s + o.d / 2 > hu.s - 0.8 && o.s - o.d / 2 < hu.s + 5.5);
      if (blocked) return hu.x > b ? Math.max(desired, b + r + 0.45) : Math.min(desired, a - r - 0.45);
    }
    return desired;
  }

  /**
   * Score candidate lines across the free space ahead and pick the cheapest:
   * close to the desired line, clear of blocks, people and traffic.
   */
  private bestLine(sim: RunSim, desired: number, pullWeight: number): number {
    const hu = sim.human;
    const route = sim.route;
    const r = TUNING.human.radius;
    const near = intervalFor(route.freeIntervals(hu.s + 0.5), hu.x);
    const ahead = intervalFor(route.freeIntervals(hu.s + 3), Math.max(near.a, Math.min(near.b, desired)));
    const lo = Math.max(near.a, Math.min(ahead.a, near.b - 1)) + r + 0.15;
    const hi = Math.min(near.b, Math.max(ahead.b, near.a + 1)) - r - 0.15;
    const obstacles = route.obstaclesNear(hu.s - 0.5, hu.s + 15).filter((o) => o.spec.cls !== 'overhead' && o.s + o.d / 2 > hu.s - 0.4);
    const peds = sim.life.peds.filter((p) => p.s > hu.s - 0.6 && p.s < hu.s + 12);
    let best = hu.x;
    let bestCost = Infinity;
    for (let x = lo; x <= hi + 1e-6; x += 0.2) {
      let cost = Math.abs(x - desired) * pullWeight + Math.abs(x - hu.x) * 0.3;
      for (const o of obstacles) {
        const heavy = o.spec.severity === 'heavy';
        if (Math.abs(x - o.x) >= o.w / 2 + r + (heavy ? 0.5 : 0.15)) continue;
        cost += o.spec.cls === 'low' ? 6 : heavy ? 400 : 120;
      }
      for (const p of peds) if (Math.abs(x - p.x) < TUNING.pedestrians.radius + r + 0.5) cost += 4;
      for (const lane of ST.laneCenters) {
        if (Math.abs(x - lane) >= ST.laneHalfWidth + r) continue;
        cost += this.policy === 'dog' ? 2 : 8;
        if (sim.life.timeToLane(lane, hu.s, hu.speed) < 2.0) cost += 300;
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = x;
      }
    }
    return best;
  }
}

export function runBot(sim: RunSim, bot: Bot, maxSeconds = 240): void {
  const dt = TUNING.sim.step;
  for (let t = 0; t < maxSeconds && !sim.ended; t += dt) sim.step(dt, bot.intent(sim));
}
