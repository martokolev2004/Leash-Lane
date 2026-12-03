import { describe, expect, it } from 'vitest';
import { TUNING } from '../src/config/tuning';
import { DOGS, type DogId } from '../src/content/dogs';
import { fixedLayoutSource, freeRunSource, INTRO_LAYOUTS, TRIAL_LAYOUT, type FixedLayout } from '../src/content/layouts';
import { OBSTACLES } from '../src/content/obstacles';
import { Route } from '../src/core/route';
import { RunSim } from '../src/core/sim';
import { Bot, runBot, type BranchPolicy } from '../src/core/autopilot';

const LAYOUTS: FixedLayout[] = [...INTRO_LAYOUTS, TRIAL_LAYOUT];

function play(layout: FixedLayout, dog: DogId, policy: BranchPolicy, tutorial = false) {
  const route = new Route(fixedLayoutSource(layout, 7, tutorial));
  const sim = new RunSim({ route, dog: DOGS[dog], mode: 'intro', tutorial });
  const bot = new Bot(policy);
  runBot(sim, bot);
  return { sim, bot, route };
}

describe('route geometry', () => {
  it('keeps every corridor wide enough for the walker', () => {
    const minWidth = 2 * TUNING.human.radius + 1.2;
    for (const layout of LAYOUTS) {
      const route = new Route(fixedLayoutSource(layout, 1, true));
      route.ensure(1e6);
      for (let s = 0; s < route.length; s += 0.25) {
        for (const iv of route.freeIntervals(s)) expect(iv.b - iv.a, `${layout.id} at s=${s}`).toBeGreaterThanOrEqual(minWidth);
      }
    }
  });

  it('gives obstacles fair clearances for jump and duck', () => {
    const H = TUNING.human;
    const apex = (H.jumpVelocity * H.jumpVelocity) / (2 * H.gravity);
    for (const spec of Object.values(OBSTACLES)) {
      if (spec.cls === 'low') expect(spec.h).toBeLessThan(apex - 0.3);
      if (spec.cls === 'overhead') {
        expect(spec.h).toBeGreaterThan(H.duckHeight + 0.1);
        expect(spec.h).toBeLessThan(H.standHeight - 0.2);
        expect(spec.h).toBeGreaterThan(DOGS.mixed.height + 0.3);
      }
      if (spec.cls === 'block') expect(spec.h).toBeGreaterThan(apex);
    }
  });
});

describe('every advertised branch is reachable', () => {
  for (const layout of LAYOUTS) {
    for (const dog of ['mixed', 'beagle'] as DogId[]) {
      for (const policy of ['left', 'right', 'dog'] as BranchPolicy[]) {
        it(`${layout.id} with ${dog}, taking the ${policy} branch`, () => {
          const { sim, bot } = play(layout, dog, policy);
          expect(sim.ended?.reason, `hits=${sim.hits} label=${sim.ended?.label}`).toBe('finish');
          expect(sim.hits).toBe(0);
          expect(bot.choices.size).toBeGreaterThan(0);
        });
      }
    }
  }

  it('the tutorial version of the first walk can be finished cleanly', () => {
    const { sim } = play(INTRO_LAYOUTS[0], 'mixed', 'dog', true);
    expect(sim.ended?.reason).toBe('finish');
    expect(sim.hits).toBe(0);
  });

  it('free run segments can be traversed for a long distance', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const policy of ['left', 'right'] as BranchPolicy[]) {
        const route = new Route(freeRunSource(seed));
        const sim = new RunSim({ route, dog: DOGS.mixed, mode: 'free', tutorial: false });
        runBot(sim, new Bot(policy), 160);
        expect(sim.ended, `seed ${seed} ${policy}: ${sim.ended?.reason} ${sim.ended?.label} at ${sim.distance}`).toBeNull();
        expect(sim.hits, `seed ${seed}`).toBe(0);
      }
    }
  });
});
