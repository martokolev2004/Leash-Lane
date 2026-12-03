import { TUNING } from '../config/tuning';
import { intervalFor, type Interval } from './route';
import type { RunIntent, RunSim } from './sim';

export type BranchPolicy = 'left' | 'right' | 'dog';

/**
 * A simple scripted player. Used by the route validation tests and by the
 * title-screen backdrop. It picks a corridor at every split, steers around
 * blocks, jumps low obstacles and ducks under bars.
 */
export class Bot {
  /** Corridors chosen per wall split (by wall s0), for assertions. */
  readonly choices = new Map<number, Interval>();
  private duckUntil = -1;

  constructor(readonly policy: BranchPolicy) {}

  intent(sim: RunSim): RunIntent {
    const hu = sim.human;
    const route = sim.route;
    const r = TUNING.human.radius;
    let target = hu.x;

    // Upcoming split: pick a corridor.
    const split = route.wallsNear(hu.s, hu.s + 30).filter((w) => w.s0 > hu.s).sort((a, b) => a.s0 - b.s0)[0];
    if (split) {
      let iv = this.choices.get(split.s0);
      if (!iv) {
        const ivs = route.freeIntervals(split.s0 + 0.01);
        iv =
          this.policy === 'left'
            ? ivs[0]
            : this.policy === 'right'
              ? ivs[ivs.length - 1]
              : intervalFor(ivs, sim.dog.interest ? sim.dog.interest.x : sim.dog.x);
        this.choices.set(split.s0, iv);
      }
      target = (iv.a + iv.b) / 2;
    } else {
      const iv = intervalFor(route.freeIntervals(hu.s), hu.x);
      target = Math.max(iv.a + r + 0.4, Math.min(iv.b - r - 0.4, hu.x));
    }

    // Steer around blocks ahead.
    for (const o of route.obstaclesNear(hu.s, hu.s + 16)) {
      if (o.spec.cls !== 'block' || o.s + o.d / 2 < hu.s - 0.3) continue;
      const half = o.w / 2 + r + 0.45;
      if (Math.abs(target - o.x) >= half) continue;
      const ivs = route.freeIntervals(o.s);
      const iv = intervalFor(ivs, hu.x);
      const left = o.x - half;
      const right = o.x + half;
      const okL = left - r >= iv.a;
      const okR = right + r <= iv.b;
      target = okL && (!okR || Math.abs(left - hu.x) < Math.abs(right - hu.x)) ? left : right;
    }

    // Jump / duck.
    let jump = false;
    let duck = false;
    for (const o of route.obstaclesNear(hu.s, hu.s + 8)) {
      if (Math.abs(o.x - hu.x) >= o.w / 2 + r + 0.2) continue;
      const front = o.s - o.d / 2 - TUNING.human.halfDepth - hu.s;
      if (o.spec.cls === 'low' && front > 0 && front <= hu.speed * 0.13 && hu.grounded) jump = true;
      if (o.spec.cls === 'overhead' && front < 4 && o.s + o.d / 2 + 0.5 > hu.s) this.duckUntil = o.s + o.d / 2 + 0.6;
    }
    if (hu.s < this.duckUntil) duck = true;

    const err = target - hu.x;
    const steer = Math.abs(err) < 0.08 ? 0 : Math.max(-1, Math.min(1, err * 1.6 - (hu.vxPlayer + hu.vxLeash) * 0.12));
    return { steer, jump, duck, release: false };
  }
}

export function runBot(sim: RunSim, bot: Bot, maxSeconds = 240): void {
  const dt = TUNING.sim.step;
  for (let t = 0; t < maxSeconds && !sim.ended; t += dt) sim.step(dt, bot.intent(sim));
}
