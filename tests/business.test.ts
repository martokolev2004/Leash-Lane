import { describe, expect, it } from 'vitest';
import { ITEMS } from '../src/content/business';
import {
  TIDY_COST,
  tidyBlocked,
  tidyYard,
  buyYardItem,
  cleanTip,
  finishJob,
  generateJobs,
  jobDifficulty,
  giveTreat,
  jobBlocked,
  newBusiness,
  nextPhase,
  placementValid,
  placeOrder,
  placeYardItem,
  serveCustomer,
  startDay,
  storeYardItem,
  validateBusiness,
} from '../src/core/business';
import { beginRun, commitRun } from '../src/core/progression';
import { SAVE_KEY, SaveStore, validateSave, type StorageLike } from '../src/core/save';

class Mem implements StorageLike {
  map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

describe('job board', () => {
  it('starts with the trial and a delivery; deliveries need stock', () => {
    const b = newBusiness(1);
    expect(b.jobs.some((j) => j.kind === 'trial')).toBe(true);
    const delivery = b.jobs.find((j) => j.kind === 'delivery')!;
    expect(delivery).toBeTruthy();
    expect(jobBlocked(b, delivery, ['mixed'])).toBe(b.stock[delivery.item!] > 0 ? null : 'stock');
    b.stock[delivery.item!] = 0;
    expect(jobBlocked(b, delivery, ['mixed'])).toBe('stock');
  });

  it('a successful delivery pays, uses one item and moves the day on', () => {
    const b = newBusiness(2);
    const job = b.jobs.find((j) => j.kind === 'delivery')!;
    b.stock[job.item!] = 2;
    const cash = b.cash;
    finishJob(b, job.id, { success: true, flyers: 5 });
    expect(b.cash).toBe(cash + job.cash);
    expect(b.stock[job.item!]).toBe(1);
    expect(b.phase).toBe('day');
    expect(b.doneJobs).toContain(job.id);
    expect(b.flyersTotal).toBe(5);
    expect(jobBlocked(b, job, ['mixed'])).toBe('done');
  });

  it('a failed job pays nothing and keeps the item; time still passes', () => {
    const b = newBusiness(3);
    const job = b.jobs.find((j) => j.kind === 'delivery')!;
    b.stock[job.item!] = 1;
    const cash = b.cash;
    finishJob(b, job.id, { success: false, flyers: 2 });
    expect(b.cash).toBe(cash);
    expect(b.stock[job.item!]).toBe(1);
    expect(b.phase).toBe('day');
    expect(b.doneJobs).not.toContain(job.id);
  });

  it('only two job runs fit in a day', () => {
    const b = newBusiness(4);
    const [j1, j2] = b.jobs;
    b.stock = { harness: 5, treats: 5, ball: 5, leash: 5 };
    finishJob(b, j1.id, { success: true, flyers: 0 });
    finishJob(b, j2.id, { success: false, flyers: 0 });
    expect(b.phase).toBe('afternoon');
    for (const j of b.jobs) expect(jobBlocked(b, j, ['mixed', 'beagle'])).not.toBe(null);
  });
});

describe('stock and counter', () => {
  it('an order is paid up front and arrives with the supply run', () => {
    const b = newBusiness(5);
    b.cash = 50;
    expect(placeOrder(b, { harness: 2, treats: 3 })).toBeNull();
    expect(b.cash).toBe(50 - 2 * ITEMS.harness.buy - 3 * ITEMS.treats.buy);
    const supply = b.jobs.find((j) => j.kind === 'supply')!;
    expect(supply).toBeTruthy();
    expect(placeOrder(b, { harness: 1 })).toMatch(/already/);
    const before = b.stock.harness;
    finishJob(b, supply.id, { success: true, flyers: 0 });
    expect(b.stock.harness).toBe(before + 2);
    expect(b.pendingOrder).toBeNull();
  });

  it('refuses orders that cost too much or list locked items', () => {
    const b = newBusiness(6);
    b.cash = 5;
    expect(placeOrder(b, { harness: 1 })).toMatch(/Not enough/);
    b.cash = 100;
    expect(placeOrder(b, { leash: 3 })).toMatch(/Choose/); // Long Leash needs reputation
  });

  it('serving the right item sells it; the wrong one or an empty shelf does not', () => {
    const b = newBusiness(7);
    b.customer = { name: 'Elena', line: '…', wants: 'harness' };
    b.stock.harness = 1;
    const cash = b.cash;
    expect(serveCustomer(b, 'harness').sold).toBe(true);
    expect(b.cash).toBe(cash + ITEMS.harness.sell);
    expect(b.stock.harness).toBe(0);
    b.customer = { name: 'Ivan', line: '…', wants: 'harness' };
    expect(serveCustomer(b, 'harness').sold).toBe(false); // out of stock
    b.customer = { name: 'Ivan', line: '…', wants: 'ball' };
    b.stock.treats = 1;
    expect(serveCustomer(b, 'treats').sold).toBe(false);
    expect(b.stock.treats).toBe(1);
  });

  it('flyers bring more customers the next day', () => {
    const b = newBusiness(8);
    finishJob(b, b.jobs[0].id, { success: false, flyers: 30 });
    startDay(b);
    expect(b.customersLeft + (b.customer ? 1 : 0)).toBe(3);
  });
});

describe('yard and daycare', () => {
  it('places items inside the yard without overlaps', () => {
    const b = newBusiness(9);
    b.cash = 100;
    expect(buyYardItem(b, 'bowl')).toBeNull();
    expect(placementValid(b, 'bowl', 20, 0, 0)).toBe(false);
    expect(placementValid(b, 'bowl', -3.2, -1.8, 0)).toBe(false); // on the doghouse
    expect(placeYardItem(b, 'bowl', 2, 1, 0)).toBe(true);
    expect(b.storage.bowl).toBe(0);
    const bowl = b.yard.find((i) => i.kind === 'bowl')!;
    expect(storeYardItem(b, bowl.id)).toBe(true);
    expect(storeYardItem(b, b.yard[0].id)).toBe(false); // the doghouse stays
  });

  it('Milo comes to daycare after the trial and pays on pickup, with a tip for trust', () => {
    const b = newBusiness(10);
    const trial = b.jobs.find((j) => j.kind === 'trial')!;
    finishJob(b, trial.id, { success: true, flyers: 0 });
    expect(b.trialDone).toBe(true);
    nextPhase(b); // -> afternoon
    nextPhase(b); // -> evening
    nextPhase(b); // -> next morning
    expect(b.day).toBe(2);
    expect(b.daycare.map((d) => d.dog)).toEqual(['beagle']);
    expect(b.jobs.some((j) => j.kind === 'paidWalk')).toBe(true);
    b.stock.treats = 2;
    expect(giveTreat(b, 'beagle')).toBeNull();
    expect(b.daycare[0].trust).toBe(1);
    const cash = b.cash;
    nextPhase(b); // day
    nextPhase(b); // afternoon: pickup
    expect(b.cash).toBe(cash + 15 + 1);
    expect(b.daycare).toHaveLength(0);
  });
});

describe('saving the shop', () => {
  it('round-trips through validation', () => {
    const b = newBusiness(11);
    b.cash = 77;
    b.stock.ball = 3;
    const copy = validateBusiness(JSON.parse(JSON.stringify(b)))!;
    expect(copy.cash).toBe(77);
    expect(copy.stock.ball).toBe(3);
    expect(copy.jobs.map((j) => j.id)).toEqual(b.jobs.map((j) => j.id));
    expect(validateBusiness({ seed: 'x' })).toBeNull();
  });

  it('migrates a v1 save that already played the first walk', () => {
    const { data, repaired } = validateSave({ version: 1, totalTreats: 12, introPlayed: true, missions: { beagle_trial: { attempts: 1, completed: true, bestTreats: 4 } }, unlockedDogs: ['mixed', 'beagle'] });
    expect(repaired).toBe(true); // first_walk record missing, repaired
    expect(data.business).not.toBeNull();
    expect(data.business!.trialDone).toBe(true);
    expect(data.business!.jobs.some((j) => j.kind === 'paidWalk')).toBe(true);
  });

  it('a job run is committed once and reaches the shop', () => {
    const mem = new Mem();
    const store = new SaveStore(mem);
    const intro = { runId: beginRun(store), mode: 'intro' as const, dog: 'mixed' as const, map: 'neighborhood' as const, layoutId: 'a', seed: 1 };
    commitRun(store, intro, { reason: 'finish', distance: 400, treats: 9 });
    const b = store.data.business!;
    expect(b.phase).toBe('day');
    expect(b.flyersTotal).toBe(9);
    const job = b.jobs.find((j) => j.kind === 'delivery')!;
    b.stock[job.item!] = 1;
    const info = { runId: beginRun(store), mode: 'job' as const, dog: 'mixed' as const, map: 'neighborhood' as const, layoutId: 'b', seed: 2, job };
    const r = commitRun(store, info, { reason: 'finish', distance: 380, treats: 3 });
    expect(r.jobSuccess).toBe(true);
    const cash = store.data.business!.cash;
    commitRun(store, info, { reason: 'finish', distance: 380, treats: 3 });
    expect(store.data.business!.cash).toBe(cash);
    const reloaded = new SaveStore(mem);
    expect(reloaded.data.business!.cash).toBe(cash);
    expect(JSON.parse(mem.map.get(SAVE_KEY)!).version).toBe(2);
  });
});

describe('tidying the yard', () => {
  it('starts overgrown, costs a little and a part of the day per step', () => {
    const b = newBusiness(12);
    expect(b.yardCondition).toBe(0);
    const cash = b.cash;
    expect(tidyYard(b)).toBeNull();
    expect(b.yardCondition).toBe(1);
    expect(b.cash).toBe(cash - TIDY_COST);
    expect(b.phase).toBe('day');
    expect(tidyYard(b)).toBeNull();
    expect(b.phase).toBe('afternoon');
    expect(tidyBlocked(b)).toBe('phase');
  });

  it('a tidier yard earns more at pickup', () => {
    const b = newBusiness(13);
    b.yardCondition = 3;
    b.daycare = [{ dog: 'beagle', owner: 'Nadia', fee: 15, trust: 0, fedToday: false }];
    b.phase = 'day';
    const cash = b.cash;
    nextPhase(b);
    expect(b.cash).toBe(cash + 15 + 3);
  });
});

describe('harder jobs', () => {
  it('the first day is quiet; later days bring busier, better-paid jobs', () => {
    const b = newBusiness(11);
    expect(b.jobs.every((j) => (j.level ?? 1) === 1)).toBe(true);
    const levels: number[] = [];
    for (let day = 2; day <= 12; day++) {
      b.day = day;
      for (const j of generateJobs(b)) if (j.kind === 'delivery') levels.push(j.level ?? 1);
    }
    expect(Math.max(...levels)).toBe(3);
    const easy = { ...b.jobs[0], kind: 'delivery' as const, level: 1 as const };
    const hard = { ...easy, level: 3 as const };
    expect(jobDifficulty(hard, 5)).toBeGreaterThan(jobDifficulty(easy, 5) + 0.5);
    expect(jobDifficulty(hard, 30)).toBeLessThanOrEqual(1);
  });

  it('a walk without a stumble earns a tip', () => {
    const b = newBusiness(3);
    const job = b.jobs.find((j) => j.kind === 'delivery')!;
    b.stock[job.item!] = 5;
    const cash = b.cash;
    const msgs = finishJob(b, job.id, { success: true, flyers: 0, stumbles: 0 });
    expect(b.cash).toBe(cash + job.cash + cleanTip(job));
    expect(msgs.some((m) => m.includes('tip'))).toBe(true);

    const b2 = newBusiness(3);
    b2.stock[job.item!] = 5;
    finishJob(b2, job.id, { success: true, flyers: 0, stumbles: 1 });
    expect(b2.cash).toBe(cash + job.cash);
  });

  it('keeps job levels in saves and rejects bad ones', () => {
    const b = newBusiness(5);
    b.jobs[0].level = 3;
    const ok = validateBusiness(JSON.parse(JSON.stringify(b)));
    expect(ok?.jobs[0].level).toBe(3);
    const bad = JSON.parse(JSON.stringify(b));
    bad.jobs[0].level = 9;
    expect(validateBusiness(bad)?.jobs.every((j) => (j.level as number | undefined) !== 9)).toBe(true);
  });
});
