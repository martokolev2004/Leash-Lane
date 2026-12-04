import { describe, expect, it } from 'vitest';
import { TUNING } from '../src/config/tuning';
import { DOGS } from '../src/content/dogs';
import { fixedLayoutSource, INTRO_LAYOUTS, TRIAL_LAYOUT } from '../src/content/layouts';
import { beginRun, commitRun, type RunInfo } from '../src/core/progression';
import { Route } from '../src/core/route';
import { defaultSave, SAVE_KEY, SaveStore, validateSave, type StorageLike } from '../src/core/save';
import { NO_INTENT, RunSim, segmentHitsRect, type RunIntent } from '../src/core/sim';
import type { SegmentData } from '../src/core/types';

const dt = TUNING.sim.step;

class MemStorage implements StorageLike {
  map = new Map<string, string>();
  fail = false;
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.fail) throw new Error('quota');
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

function seg(partial: Partial<SegmentData>): SegmentData {
  return { id: 'test', name: 'Test', length: 200, turn: 0, walls: [], obstacles: [], treats: [], interests: [], prompts: [], props: [], openings: [], traffic: 0, pedestrians: 0, ...partial };
}

function simOn(data: SegmentData, dog = DOGS.mixed) {
  let used = false;
  const route = new Route(() => (used ? null : ((used = true), data)));
  const sim = new RunSim({ route, dog, mode: 'intro', tutorial: false });
  // These rule tests run down the middle of an empty street.
  sim.human.x = 0;
  sim.dog.x = 0;
  return sim;
}

function run(sim: RunSim, seconds: number, intent: RunIntent | ((s: RunSim) => RunIntent) = NO_INTENT) {
  for (let t = 0; t < seconds && !sim.ended; t += dt) sim.step(dt, typeof intent === 'function' ? intent(sim) : intent);
}

describe('save validation', () => {
  it('recovers from missing and malformed data', () => {
    expect(validateSave(undefined).data).toEqual(defaultSave());
    const bad = validateSave({ version: 1, totalTreats: -5, unlockedDogs: ['beagle', 'wolf'], freeRunBests: { 'neighborhood:mixed': { distance: 'far' } } });
    expect(bad.repaired).toBe(true);
    expect(bad.data.totalTreats).toBe(0);
    expect(bad.data.unlockedDogs).toEqual(['mixed', 'beagle']);
    expect(bad.data.freeRunBests).toEqual({});
  });

  it('loads garbage JSON as a fresh save and keeps playing when writes fail', () => {
    const mem = new MemStorage();
    mem.map.set(SAVE_KEY, '{not json');
    const store = new SaveStore(mem);
    expect(store.loadRepaired).toBe(true);
    expect(store.data.totalTreats).toBe(0);
    mem.fail = true;
    expect(store.write()).toBe(false);
    expect(store.writeFailed).toBe(true);
  });
});

describe('run commit', () => {
  const info = (store: SaveStore, mode: RunInfo['mode'], dog: RunInfo['dog'] = 'mixed'): RunInfo => ({
    runId: beginRun(store),
    mode,
    dog,
    map: 'neighborhood',
    layoutId: 'x',
    seed: 1,
  });

  it('awards a run exactly once and survives reload', () => {
    const mem = new MemStorage();
    const store = new SaveStore(mem);
    const i = info(store, 'free');
    const r1 = commitRun(store, i, { reason: 'release', distance: 300, treats: 12 });
    const r2 = commitRun(store, i, { reason: 'release', distance: 300, treats: 12 });
    expect(r1.committed).toBe(true);
    expect(r1.newBest).toBe(true);
    expect(r2.committed).toBe(false);
    const reloaded = new SaveStore(mem);
    expect(reloaded.data.totalTreats).toBe(12);
    expect(reloaded.data.freeRunBests['neighborhood:mixed']).toEqual({ distance: 300, treats: 12 });
    // Re-committing after reload still grants nothing.
    expect(commitRun(reloaded, i, { reason: 'release', distance: 300, treats: 12 }).committed).toBe(false);
    expect(reloaded.data.totalTreats).toBe(12);
  });

  it('unlocks the trial after the first walk and the beagle only on trial success', () => {
    const store = new SaveStore(new MemStorage());
    const intro = commitRun(store, info(store, 'intro'), { reason: 'crash', label: 'a parked car', distance: 40, treats: 3 });
    expect(intro.unlockedTrial).toBe(true);
    expect(store.data.introPlayed).toBe(true);
    const fail = commitRun(store, info(store, 'trial', 'beagle'), { reason: 'lostGrip', distance: 100, treats: 7 });
    expect(fail.missionSuccess).toBe(false);
    expect(store.data.unlockedDogs).toEqual(['mixed']);
    expect(store.data.totalTreats).toBe(10); // treats are kept on failure
    const win = commitRun(store, info(store, 'trial', 'beagle'), { reason: 'finish', distance: 400, treats: 20 });
    expect(win.unlockedDog).toBe('beagle');
    expect(store.data.unlockedDogs).toContain('beagle');
    // Mission results do not touch Free Run records.
    expect(store.data.freeRunBests).toEqual({});
  });
});

describe('collisions', () => {
  it('counts sustained overlap with one object as a single hit', () => {
    const sim = simOn(seg({ obstacles: [{ kind: 'scaffold', s: 20, x: 0, w: 12 }] }));
    run(sim, 6);
    expect(sim.hits).toBe(1);
    expect(sim.ended).toBeNull();
  });

  it('a jump clears a low obstacle and a duck clears an overhead bar', () => {
    const jump = simOn(seg({ obstacles: [{ kind: 'crate', s: 20, x: 0, w: 12 }] }));
    run(jump, 6, (s) => ({ ...NO_INTENT, jump: 20 - s.human.s < 2.4 && 20 - s.human.s > 1.6 }));
    expect(jump.hits).toBe(0);
    const duck = simOn(seg({ obstacles: [{ kind: 'bar', s: 20, x: 0, w: 12 }] }));
    run(duck, 6, (s) => ({ ...NO_INTENT, duck: Math.abs(20 - s.human.s) < 3 }));
    expect(duck.hits).toBe(0);
    // Standing up under the bar is a hit.
    const early = simOn(seg({ obstacles: [{ kind: 'scaffold', s: 20, x: 0, w: 12, d: 3 }] }));
    run(early, 6, (s) => ({ ...NO_INTENT, duck: s.human.s > 15 && s.human.s < 19.4 }));
    expect(early.hits).toBe(1);
  });

  it('a second separate hit while stumbling ends the run; a heavy hit ends it at once', () => {
    const two = simOn(seg({ obstacles: [{ kind: 'crate', s: 20, x: 0, w: 12 }, { kind: 'crate', s: 24, x: 0, w: 12 }] }));
    run(two, 8);
    expect(two.ended?.reason).toBe('doubleHit');
    const heavy = simOn(seg({ obstacles: [{ kind: 'car', s: 20, x: 0 }] }), DOGS.mixed);
    // Walk straight into the car (the dog goes around it).
    run(heavy, 6, () => ({ ...NO_INTENT }));
    expect(heavy.ended?.reason).toBe('crash');
    expect(heavy.ended?.label).toBe('a parked car');
  });

  it('release keeps collected treats', () => {
    const sim = simOn(seg({ treats: [{ s: 5, x: 0 }, { s: 8, x: 0 }] }));
    run(sim, 2);
    run(sim, 0.1, { ...NO_INTENT, release: true });
    expect(sim.ended?.reason).toBe('release');
    expect(sim.ended?.treats).toBe(2);
  });
});

describe('leash', () => {
  it('pulls the walker toward a dog that wants an opening', () => {
    const sim = simOn(seg({ interests: [{ kind: 'opening', s: 40, x: 4.5, strength: 1, label: 'gate' }] }));
    run(sim, 3.5);
    expect(sim.dog.state).toBe('pull');
    expect(sim.human.x).toBeGreaterThan(0.8);
  });

  it('warns, then ends the run when the walker keeps overextending against a stubborn dog', () => {
    const stubborn = { ...DOGS.beagle, persistence: 99, lateralSpeed: 1.2 };
    const sim = simOn(seg({ interests: [{ kind: 'scent', s: 30, x: 5.5, strength: 1, label: 'bakery' }] }), stubborn);
    const events: string[] = [];
    run(sim, 1.5);
    expect(sim.dog.state).toBe('pull');
    run(sim, 4, (s) => {
      for (const e of s.drainEvents()) events.push(e.type);
      return { ...NO_INTENT, steer: -1 };
    });
    expect(events).toContain('gripWarning');
    expect(sim.ended?.reason).toBe('lostGrip');
  });

  it('recovers from the grip warning when the walker eases off', () => {
    const stubborn = { ...DOGS.beagle, persistence: 99, lateralSpeed: 1.2 };
    const sim = simOn(seg({ interests: [{ kind: 'scent', s: 40, x: 5.5, strength: 1, label: 'bakery' }] }), stubborn);
    run(sim, 1.5);
    // Steer away only while the leash is not trembling.
    run(sim, 3, (s) => ({ ...NO_INTENT, steer: s.leash.state === 'warning' ? 0 : -1 }));
    expect(sim.ended).toBeNull();
  });

  it('the dog gives up when the walker firmly holds the other line', () => {
    const sim = simOn(seg({ interests: [{ kind: 'opening', s: 60, x: 5, strength: 1, label: 'gate' }] }));
    run(sim, 8, (s) => ({ ...NO_INTENT, steer: s.human.x > -3 ? -1 : 0 }));
    expect(sim.ended).toBeNull();
    expect(['yield', 'cruise']).toContain(sim.dog.state);
  });

  it('the beagle reacts to the bakery much earlier than the mixed breed', () => {
    const noticeAt = (dog: typeof DOGS.mixed) => {
      const route = new Route(fixedLayoutSource(TRIAL_LAYOUT, 1, false, false));
      const sim = new RunSim({ route, dog, mode: 'trial', tutorial: false });
      let at: number | null = null;
      for (let t = 0; t < 60 && at === null && !sim.ended; t += dt) {
        sim.step(dt, { ...NO_INTENT, steer: Math.max(-1, Math.min(1, (6.75 - sim.human.x) * 2)) });
        for (const e of sim.drainEvents()) if (e.type === 'notice' && e.label === 'bakery') at = sim.human.s;
      }
      return at;
    };
    const beagle = noticeAt(DOGS.beagle)!;
    const mixed = noticeAt(DOGS.mixed)!;
    expect(beagle).not.toBeNull();
    expect(mixed).not.toBeNull();
    expect(mixed - beagle).toBeGreaterThan(20);
  });

  it('segment/rect test detects a leash through a wall', () => {
    expect(segmentHitsRect(0, -2, 3, 3, 1, 5, 0, 1)).toBe(true);
    expect(segmentHitsRect(0, 2, 3, 3, 1, 5, 0, 1)).toBe(false);
  });
});

describe('layout variation', () => {
  it('first-walk layouts differ between attempts', () => {
    const ids = INTRO_LAYOUTS.map((l) => l.steps.map((s) => `${s.segment}${s.mirror ? '*' : ''}`).join(','));
    expect(new Set(ids).size).toBe(INTRO_LAYOUTS.length);
  });
});

describe('cats and squirrels', () => {
  /** A quiet street with one cat on the far (left) sidewalk; the walker starts on the right sidewalk. */
  function withCat(dog = DOGS.mixed) {
    let used = false;
    const data = seg({});
    const route = new Route(() => (used ? null : ((used = true), data)));
    const sim = new RunSim({ route, dog, mode: 'intro', tutorial: false });
    sim.life.critters.push({ id: 999, kind: 'cat', s: 30, x: -7.75, state: 'idle', fleeT: 0, roll: 0, look: 0 });
    return sim;
  }

  it('the dog bolts across the street and drags a walker who does nothing', () => {
    const sim = withCat();
    const events: string[] = [];
    let minHumanX = Infinity;
    run(sim, 4, (s) => {
      for (const e of s.drainEvents()) events.push(e.type);
      minHumanX = Math.min(minHumanX, s.human.x);
      return NO_INTENT;
    });
    expect(events).toContain('dartCue');
    expect(events).toContain('dartGo');
    expect(events).not.toContain('dartHeld');
    // Pulled off the kerb into the road.
    expect(minHumanX).toBeLessThan(TUNING.street.curb);
  });

  it('holding back (steering away once it bolts) stops the dog and keeps the walker on the sidewalk', () => {
    const sim = withCat();
    const events: string[] = [];
    let minHumanX = Infinity;
    run(sim, 4, (s) => {
      for (const e of s.drainEvents()) events.push(e.type);
      minHumanX = Math.min(minHumanX, s.human.x);
      return { ...NO_INTENT, steer: s.dog.dart?.phase === 'run' ? -s.dartDir : 0 };
    });
    expect(events).toContain('dartHeld');
    expect(sim.dartsHeld).toBe(1);
    expect(sim.ended).toBeNull();
    expect(minHumanX).toBeGreaterThan(TUNING.street.curb);
    expect(sim.dog.dart).toBeNull();
  });

  it('a dog that does not chase (roll above its chance) ignores the cat', () => {
    const sim = withCat({ ...DOGS.mixed, chase: { chance: 0, hold: 0.4 } });
    run(sim, 3);
    expect(sim.darts).toBe(0);
  });

  it('harder runs are faster', () => {
    const route = () => new Route(fixedLayoutSource(INTRO_LAYOUTS[0], 1, false, false));
    const easy = new RunSim({ route: route(), dog: DOGS.mixed, mode: 'job', tutorial: false, difficulty: 0 });
    const hard = new RunSim({ route: route(), dog: DOGS.mixed, mode: 'job', tutorial: false, difficulty: 1 });
    run(easy, 2);
    run(hard, 2);
    expect(hard.human.s).toBeGreaterThan(easy.human.s + 1);
  });
});
