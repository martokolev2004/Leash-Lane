import { describe, expect, it } from 'vitest';
import { TUNING } from '../src/config/tuning';
import { DOGS, type DogId } from '../src/content/dogs';
import { fixedLayoutSource, freeRunSource, INTRO_LAYOUTS, jobLayoutSource, TRIAL_LAYOUT, type FixedLayout } from '../src/content/layouts';
import { jobDifficulty, newBusiness } from '../src/core/business';
import { OBSTACLES } from '../src/content/obstacles';
import { Route } from '../src/core/route';
import { RunSim } from '../src/core/sim';
import { Bot, runBot, type BranchPolicy } from '../src/core/autopilot';

const LAYOUTS: FixedLayout[] = [...INTRO_LAYOUTS, TRIAL_LAYOUT];

function play(layout: FixedLayout, dog: DogId, policy: BranchPolicy, tutorial = false, life = false, seed = 7) {
  const route = new Route(fixedLayoutSource(layout, seed, tutorial, life));
  const sim = new RunSim({ route, dog: DOGS[dog], mode: 'intro', tutorial, seed });
  const bot = new Bot(policy);
  runBot(sim, bot);
  return { sim, bot, route };
}

describe('route geometry', () => {
  it('keeps every corridor wide enough for the walker', () => {
    const minWidth = 2 * TUNING.human.radius + 1.2;
    for (const layout of LAYOUTS) {
      const route = new Route(fixedLayoutSource(layout, 1, true, false));
      route.ensure(1e6);
      for (let s = 0; s < route.length; s += 0.25) {
        for (const iv of route.freeIntervals(s)) expect(iv.b - iv.a, `${layout.id} at s=${s}`).toBeGreaterThanOrEqual(minWidth);
      }
      // Sidewalks never contain parked cars, trees or lamp posts.
      for (const seg of route.segments)
        for (const o of seg.obstacles)
          if (o.kind === 'car' || o.kind === 'tree' || o.kind === 'lamp') {
            if (seg.data.openings.length && Math.abs(o.x) > 8.5) continue;
            expect(Math.abs(o.x) + o.w / 2, `${layout.id} ${o.kind} at ${o.s}`).toBeLessThanOrEqual(5.05);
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
      for (const policy of ['left', 'right', 'dog', 'stay'] as BranchPolicy[]) {
        it(`${layout.id} with ${dog}, taking the ${policy} branch`, () => {
          const { sim } = play(layout, dog, policy);
          expect(sim.ended?.reason, `hits=${sim.hits} label=${sim.ended?.label} at ${sim.distance.toFixed(0)}`).toBe('finish');
          expect(sim.hits, `at ${sim.distance}`).toBe(0);
        });
      }
      for (const policy of ['stay', 'dog'] as BranchPolicy[]) {
        it(`${layout.id} with ${dog} in traffic (${policy})`, () => {
          for (const seed of [3, 11, 29]) {
            const { sim } = play(layout, dog, policy, false, true, seed);
            expect(sim.ended?.reason, `seed ${seed}: ${sim.ended?.label} at ${sim.distance.toFixed(0)}`).toBe('finish');
            expect(sim.hits, `seed ${seed}`).toBeLessThanOrEqual(1);
          }
        });
      }
    }
  }

  it('the tutorial version of the first walk can be finished cleanly', () => {
    const { sim } = play(INTRO_LAYOUTS[0], 'mixed', 'dog', true, true);
    expect(sim.ended?.reason).toBe('finish');
    expect(sim.hits).toBe(0);
  });

  it('free run segments can be traversed for a long distance', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const policy of ['stay', 'dog'] as BranchPolicy[]) {
        const route = new Route(freeRunSource(seed));
        const sim = new RunSim({ route, dog: DOGS.mixed, mode: 'free', tutorial: false, seed });
        runBot(sim, new Bot(policy), 160);
        expect(sim.ended, `seed ${seed} ${policy}: ${sim.ended?.reason} ${sim.ended?.label} at ${sim.distance}`).toBeNull();
        expect(sim.hits, `seed ${seed}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('job routes reach their destination', () => {
    const b = newBusiness(3);
    b.trialDone = true;
    const jobs = [
      { ...b.jobs[0], kind: 'paidWalk' as const, dog: 'beagle' as const, destination: 'CITY PARK' },
      { ...b.jobs[0], kind: 'delivery' as const, dog: 'mixed' as const, destination: 'ROSE ST. 3' },
      { ...b.jobs[0], kind: 'supply' as const, dog: 'mixed' as const, destination: 'MARKET SQUARE' },
    ];
    for (const base of jobs)
      for (const seed of [1, 2, 3, 4])
        for (const policy of ['stay', 'dog'] as BranchPolicy[]) {
          // Every level: rush hour is faster with more traffic and cats, but still fair.
          const job = { ...base, level: ((seed % 3) + 1) as 1 | 2 | 3 };
          const { source } = jobLayoutSource(job, seed, true);
          const route = new Route(source);
          const sim = new RunSim({ route, dog: DOGS[job.dog], mode: 'job', tutorial: false, seed, difficulty: jobDifficulty(job, 6) });
          runBot(sim, new Bot(policy));
          expect(sim.ended?.reason, `${job.kind} seed ${seed} ${policy}: ${sim.ended?.label} at ${sim.distance.toFixed(0)}`).toBe('finish');
          const finishProps = route.segments.flatMap((g) => g.props).filter((p) => p.type === 'finishArch');
          expect(finishProps.map((p) => (p as { text: string }).text)).toEqual([job.destination]);
        }
  });
});
