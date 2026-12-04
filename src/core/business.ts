import {
  ADDRESSES,
  CUSTOMER_NAMES,
  CUSTOMER_REQUESTS,
  DAYCARE_CLIENTS,
  FLYERS_PER_CUSTOMER,
  ITEM_IDS,
  ITEMS,
  MAX_CUSTOMERS_PER_DAY,
  START,
  YARD,
  YARD_ITEMS,
  type ItemId,
  type Job,
  type JobKind,
  type JobLevel,
  type YardItemKind,
} from '../content/business';
import { isDogId, type DogId } from '../content/dogs';
import { makeRng } from './rng';

/**
 * The pet shop, the daycare yard and the day. Pure data and rules, no
 * rendering, so it can be tested and saved. Every run starts here: the job
 * board says why you go out, and the run result comes back through finishJob().
 */

export type Phase = 'morning' | 'day' | 'afternoon' | 'evening';
export const PHASES: Phase[] = ['morning', 'day', 'afternoon', 'evening'];

export interface YardItem {
  id: number;
  kind: YardItemKind;
  x: number;
  z: number;
  /** Quarter turns (0..3). */
  rot: number;
}

export interface DaycareDog {
  dog: DogId;
  owner: string;
  fee: number;
  trust: number;
  /** Fed today (trust can only grow once per day). */
  fedToday: boolean;
}

export interface Customer {
  name: string;
  line: string;
  wants: ItemId;
}

export interface BusinessState {
  seed: number;
  day: number;
  phase: Phase;
  cash: number;
  reputation: number;
  flyersTotal: number;
  flyersToday: number;
  /** Flyers that will turn into customers tomorrow. */
  flyersPending: number;
  stock: Record<ItemId, number>;
  /** Paid for, waiting at the supplier. A supply run brings it home. */
  pendingOrder: Record<ItemId, number> | null;
  jobs: Job[];
  doneJobs: string[];
  customer: Customer | null;
  customersLeft: number;
  yardExtensions: number;
  yard: YardItem[];
  /** Bought but not placed. */
  storage: Record<YardItemKind, number>;
  daycare: DaycareDog[];
  /** Trust per daycare dog, kept across days. */
  trust: Record<string, number>;
  trialDone: boolean;
  /** 0 = overgrown and full of junk .. YARD_TIDY_MAX = a proper daycare lawn. */
  yardCondition: number;
  nextItemId: number;
  /** Short English messages for the home screen. */
  log: string[];
}

export function yardWidth(b: BusinessState): number {
  return YARD.baseWidth + b.yardExtensions * YARD.extension;
}

export function yardCapacity(b: BusinessState): number {
  return YARD.baseCapacity + b.yardExtensions * YARD.dogsPerExtension;
}

export function newBusiness(seed: number): BusinessState {
  const b: BusinessState = {
    seed: seed >>> 0,
    day: 1,
    phase: 'morning',
    cash: START.cash,
    reputation: 0,
    flyersTotal: 0,
    flyersToday: 0,
    flyersPending: 0,
    stock: { ...START.stock },
    pendingOrder: null,
    jobs: [],
    doneJobs: [],
    customer: null,
    customersLeft: 1,
    yardExtensions: 0,
    yard: [{ id: 1, kind: 'doghouse', x: -3.2, z: -1.8, rot: 0 }],
    storage: { doghouse: 0, bowl: 0, tunnel: 0, fence: 0 },
    daycare: [],
    trust: {},
    trialDone: false,
    yardCondition: 0,
    nextItemId: 2,
    log: [],
  };
  b.jobs = generateJobs(b);
  return b;
}

function rngFor(b: BusinessState, salt: number): () => number {
  return makeRng((b.seed ^ (b.day * 7919) ^ (salt * 104729)) >>> 0);
}

/** Today's job board. Rebuilt when the day starts or when something changes it (an order, a trial). */
/** Later days bring busier streets. */
function rollLevel(rand: () => number, day: number): JobLevel {
  let level = 1;
  if (day >= 2 && rand() < Math.min(0.75, 0.3 + day * 0.08)) level++;
  if (day >= 4 && rand() < Math.min(0.6, (day - 3) * 0.15)) level++;
  return level as JobLevel;
}

/** Extra pay for a harder job. */
export function levelBonus(level: JobLevel | undefined): number {
  return ((level ?? 1) - 1) * 5;
}

/** Run difficulty 0..1 for a job: its level plus a little for every day in business. */
export function jobDifficulty(job: Job, day: number): number {
  if (job.kind === 'trial') return 0.1;
  const level = job.level ?? 1;
  return Math.min(1, ((level - 1) / 2) * 0.75 + Math.min(0.25, (day - 1) * 0.03));
}

export function generateJobs(b: BusinessState): Job[] {
  const rand = rngFor(b, 1);
  const levelRand = rngFor(b, 7);
  const jobs: Job[] = [];
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];
  if (!b.trialDone) {
    jobs.push({
      id: `${b.day}-trial`,
      kind: 'trial',
      title: 'Trial walk: Milo the Beagle',
      client: 'Nadia',
      line: 'Meet me at Market Square after you take him past the bakery.',
      destination: 'MARKET SQUARE',
      dog: 'beagle',
      cash: 10,
      rep: 2,
    });
  } else {
    const level = rollLevel(levelRand, b.day);
    jobs.push({
      id: `${b.day}-walk`,
      kind: 'paidWalk',
      title: 'Paid walk: Milo to the park',
      client: 'Nadia',
      line: level === 3 ? 'Rush hour, I know. He still needs his walk.' : 'Wear him out, please. I have a meeting at six.',
      destination: 'CITY PARK',
      dog: 'beagle',
      cash: 12 + levelBonus(level),
      rep: 1,
      level,
    });
  }
  const deliveries = 1 + Math.min(2, Math.floor(b.reputation / 4));
  const used = new Set<string>();
  for (let i = 0; i < deliveries; i++) {
    const item = pick(ITEM_IDS.filter((id) => ITEMS[id].unlockRep <= b.reputation));
    let address = pick(ADDRESSES);
    while (used.has(address)) address = pick(ADDRESSES);
    used.add(address);
    const client = pick(CUSTOMER_NAMES);
    const level = rollLevel(levelRand, b.day);
    jobs.push({
      id: `${b.day}-delivery-${i}`,
      kind: 'delivery',
      title: `Delivery: ${ITEMS[item].name}`,
      client,
      line: `Could you bring a ${ITEMS[item].name.toLowerCase()} to ${address}? I can’t leave the flat today.`,
      destination: address.toUpperCase(),
      dog: 'mixed',
      cash: ITEMS[item].sell + 4 + levelBonus(level),
      rep: level === 3 ? 2 : 1,
      item,
      level,
    });
  }
  if (b.pendingOrder) jobs.push(supplyJob(b));
  return jobs;
}

function supplyJob(b: BusinessState): Job {
  return {
    id: `${b.day}-supply`,
    kind: 'supply',
    title: 'Supply run: pick up your order',
    client: 'Market supplier',
    line: 'Your boxes are ready at the market stall. Come before we pack up.',
    destination: 'MARKET SQUARE',
    dog: 'mixed',
    cash: 0,
    rep: 0,
  };
}

export type JobBlock = null | 'done' | 'phase' | 'stock' | 'dog';

/** Why a job can't be started right now (null = it can). */
export function jobBlocked(b: BusinessState, job: Job, unlockedDogs: DogId[]): JobBlock {
  if (b.doneJobs.includes(job.id)) return 'done';
  if (b.phase !== 'morning' && b.phase !== 'day') return 'phase';
  if (job.kind === 'delivery' && job.item && b.stock[job.item] < 1) return 'stock';
  if (job.kind === 'paidWalk' && !unlockedDogs.includes(job.dog)) return 'dog';
  return null;
}

function advanceAfterJob(b: BusinessState): void {
  if (b.phase === 'morning') b.phase = 'day';
  else if (b.phase === 'day') enterAfternoon(b);
}

export interface JobOutcome {
  success: boolean;
  flyers: number;
  /** Stumbles on the way; a clean walk earns a tip. */
  stumbles?: number;
}

/** Tip for finishing a paid job without a single stumble. */
export function cleanTip(job: Job): number {
  return job.cash > 0 ? 2 + (job.level ?? 1) : 0;
}

/** Apply a finished job run. Time moves on whatever the result. */
export function finishJob(b: BusinessState, jobId: string, out: JobOutcome): string[] {
  const job = b.jobs.find((j) => j.id === jobId);
  const msgs: string[] = [];
  addFlyers(b, out.flyers);
  if (!job) return msgs;
  if (out.success) {
    b.doneJobs.push(job.id);
    b.cash += job.cash;
    b.reputation += job.rep;
    if (job.kind === 'delivery' && job.item) {
      b.stock[job.item] = Math.max(0, b.stock[job.item] - 1);
      msgs.push(`${job.client} got the ${ITEMS[job.item].name}. +€${job.cash}`);
    } else if (job.kind === 'supply' && b.pendingOrder) {
      for (const id of ITEM_IDS) b.stock[id] += b.pendingOrder[id];
      b.pendingOrder = null;
      msgs.push('Your order is on the shelves.');
    } else if (job.kind === 'trial') {
      b.trialDone = true;
      msgs.push('Nadia trusts you with Milo. He’ll come to daycare from tomorrow.');
    } else {
      msgs.push(`${job.client} paid €${job.cash} for the walk.`);
    }
    const tip = cleanTip(job);
    if (out.stumbles === 0 && tip > 0) {
      b.cash += tip;
      msgs.push(`Not a single stumble: ${job.client} adds a €${tip} tip.`);
    }
  } else {
    msgs.push(job.kind === 'delivery' ? 'The delivery didn’t arrive. The item is back on the shelf.' : 'That didn’t go to plan. You can try again later.');
  }
  advanceAfterJob(b);
  if (job.kind === 'trial' && out.success) b.jobs = b.jobs.filter((j) => j.kind !== 'trial');
  if (out.flyers > 0) msgs.push(`${out.flyers} flyers posted around the neighborhood.`);
  b.log = msgs.slice();
  callNextCustomer(b);
  return msgs;
}

/** Flyers from any run, including the evening walk. */
export function addFlyers(b: BusinessState, n: number): void {
  if (n <= 0) return;
  const before = Math.floor(b.flyersTotal / (FLYERS_PER_CUSTOMER * 2));
  b.flyersTotal += n;
  b.flyersToday += n;
  b.flyersPending += n;
  const after = Math.floor(b.flyersTotal / (FLYERS_PER_CUSTOMER * 2));
  if (after > before) b.reputation += after - before;
}

/** If the shop is open and nobody is at the counter, the next customer walks in. */
export function callNextCustomer(b: BusinessState): void {
  if (b.customer || b.customersLeft <= 0 || b.phase === 'evening') return;
  const rand = rngFor(b, 100 + b.customersLeft);
  const offered = ITEM_IDS.filter((id) => ITEMS[id].unlockRep <= b.reputation + 2);
  const reqs = CUSTOMER_REQUESTS.filter((r) => offered.includes(r.wants));
  const req = reqs[Math.floor(rand() * reqs.length)];
  b.customer = { name: CUSTOMER_NAMES[Math.floor(rand() * CUSTOMER_NAMES.length)], line: req.line, wants: req.wants };
  b.customersLeft -= 1;
}

export interface SaleResult {
  sold: boolean;
  message: string;
}

/** Hand the customer an item, or tell them you're out (item = null). */
export function serveCustomer(b: BusinessState, item: ItemId | null): SaleResult {
  const c = b.customer;
  if (!c) return { sold: false, message: '' };
  b.customer = null;
  let res: SaleResult;
  if (item === null) {
    res = { sold: false, message: `${c.name} leaves empty-handed. Maybe next time.` };
  } else if (b.stock[item] < 1) {
    res = { sold: false, message: `You’re out of ${ITEMS[item].name}.` };
  } else if (item !== c.wants) {
    res = { sold: false, message: `“That’s not really what I need.” ${c.name} leaves.` };
  } else {
    b.stock[item] -= 1;
    b.cash += ITEMS[item].sell;
    res = { sold: true, message: `Sold a ${ITEMS[item].name} to ${c.name}. +€${ITEMS[item].sell}` };
  }
  b.log = [res.message];
  callNextCustomer(b);
  return res;
}

/** Items the supplier lists at the current reputation. */
export function supplierListings(b: BusinessState): ItemId[] {
  return ITEM_IDS.filter((id) => ITEMS[id].unlockRep <= b.reputation);
}

export function orderCost(order: Partial<Record<ItemId, number>>): number {
  return ITEM_IDS.reduce((sum, id) => sum + (order[id] ?? 0) * ITEMS[id].buy, 0);
}

/** Pay now; a supply run brings the boxes home. */
export function placeOrder(b: BusinessState, order: Partial<Record<ItemId, number>>): string | null {
  const listed = supplierListings(b);
  const clean = Object.fromEntries(ITEM_IDS.map((id) => [id, listed.includes(id) ? Math.max(0, Math.floor(order[id] ?? 0)) : 0])) as Record<ItemId, number>;
  const cost = orderCost(clean);
  if (cost <= 0) return 'Choose at least one item.';
  if (cost > b.cash) return 'Not enough cash for that order.';
  if (b.pendingOrder) return 'You already have an order waiting at the market.';
  b.cash -= cost;
  b.pendingOrder = clean;
  if (!b.jobs.some((j) => j.kind === 'supply' && !b.doneJobs.includes(j.id))) b.jobs.push(supplyJob(b));
  b.log = [`Order placed for €${cost}. Pick it up at Market Square.`];
  return null;
}

export function buyYardItem(b: BusinessState, kind: YardItemKind): string | null {
  const def = YARD_ITEMS[kind];
  if (def.unlockRep > b.reputation) return 'Not available yet.';
  if (b.cash < def.cost) return 'Not enough cash.';
  if (kind === 'fence') {
    if (b.yardExtensions >= YARD.maxExtensions) return 'The yard can’t get any bigger.';
    b.cash -= def.cost;
    b.yardExtensions += 1;
    b.log = ['The yard is bigger now.'];
    return null;
  }
  b.cash -= def.cost;
  b.storage[kind] += 1;
  b.log = [`Bought a ${def.name}. Place it in the yard.`];
  return null;
}

/** Footprint of an item after rotation. */
export function footprint(kind: YardItemKind, rot: number): { w: number; d: number } {
  const def = YARD_ITEMS[kind];
  return rot % 2 === 0 ? { w: def.w, d: def.d } : { w: def.d, d: def.w };
}

/** Yard coordinates: x across (−w/2..w/2), z from the shop wall (−depth/2..depth/2). */
export function placementValid(b: BusinessState, kind: YardItemKind, x: number, z: number, rot: number, ignoreId = -1): boolean {
  const f = footprint(kind, rot);
  const W = yardWidth(b) / 2 - 0.2;
  const D = YARD.depth / 2 - 0.2;
  if (x - f.w / 2 < -W || x + f.w / 2 > W || z - f.d / 2 < -D || z + f.d / 2 > D) return false;
  for (const it of b.yard) {
    if (it.id === ignoreId) continue;
    const g = footprint(it.kind, it.rot);
    if (Math.abs(it.x - x) < (f.w + g.w) / 2 + 0.25 && Math.abs(it.z - z) < (f.d + g.d) / 2 + 0.25) return false;
  }
  return true;
}

export function placeYardItem(b: BusinessState, kind: YardItemKind, x: number, z: number, rot: number): boolean {
  if (b.storage[kind] < 1 || !YARD_ITEMS[kind].placeable) return false;
  if (!placementValid(b, kind, x, z, rot)) return false;
  b.storage[kind] -= 1;
  b.yard.push({ id: b.nextItemId++, kind, x, z, rot: ((rot % 4) + 4) % 4 });
  return true;
}

export function moveYardItem(b: BusinessState, id: number, x: number, z: number, rot: number): boolean {
  const it = b.yard.find((i) => i.id === id);
  if (!it || !placementValid(b, it.kind, x, z, rot, id)) return false;
  it.x = x;
  it.z = z;
  it.rot = ((rot % 4) + 4) % 4;
  return true;
}

/** Put an item back in storage (the doghouse always stays). */
export function storeYardItem(b: BusinessState, id: number): boolean {
  const it = b.yard.find((i) => i.id === id);
  if (!it || it.kind === 'doghouse') return false;
  b.yard = b.yard.filter((i) => i !== it);
  b.storage[it.kind] += 1;
  return true;
}

/** Give a daycare dog a treat from shop stock. Builds trust once per day. */
export const YARD_TIDY_MAX = 4;
/** Rubbish bags, grass seed, a tin of paint. */
export const TIDY_COST = 5;

const TIDY_LINES = [
  'You pulled out the worst of the weeds and rolled the old tyre out to the bins.',
  'The broken crate and the rubbish bags are gone. You scattered grass seed on the bare patches.',
  'You fixed the fence: new rails, straight posts. The mud patch is filling in with grass.',
  'Fresh paint on the fence, the lawn is thick and even. It finally looks like a daycare.',
];

/** Why the yard can't be tidied right now (null = it can). */
export function tidyBlocked(b: BusinessState): null | 'done' | 'phase' | 'cash' {
  if (b.yardCondition >= YARD_TIDY_MAX) return 'done';
  if (b.phase !== 'morning' && b.phase !== 'day') return 'phase';
  if (b.cash < TIDY_COST) return 'cash';
  return null;
}

/** Spend a part of the day working on the yard. Uses a job slot. */
export function tidyYard(b: BusinessState): string | null {
  const block = tidyBlocked(b);
  if (block) return block;
  b.cash -= TIDY_COST;
  const line = TIDY_LINES[b.yardCondition];
  b.yardCondition += 1;
  const wasDay = b.phase === 'day';
  advanceAfterJob(b);
  // Going into the afternoon adds the pickup news; keep the tidy-up line first.
  b.log = wasDay ? [line, ...b.log] : [line];
  callNextCustomer(b);
  return null;
}

export function giveTreat(b: BusinessState, dog: DogId): string | null {
  const d = b.daycare.find((x) => x.dog === dog);
  if (!d) return 'That dog isn’t here today.';
  if (b.stock.treats < 1) return 'No Training Treats left on the shelf.';
  b.stock.treats -= 1;
  if (!d.fedToday) {
    d.fedToday = true;
    d.trust += 1;
    b.trust[dog] = d.trust;
  }
  b.log = [`${dog === 'beagle' ? 'Milo' : 'The dog'} wolfs it down and leans against your leg.`];
  return null;
}

function enterAfternoon(b: BusinessState): void {
  b.phase = 'afternoon';
  const msgs: string[] = [];
  for (const d of b.daycare) {
    const def = DAYCARE_CLIENTS.find((c) => c.dog === d.dog);
    // Trust earns a tip; a tidier yard lets you charge a little more.
    const tip = (def ? def.tipPerTrust * d.trust : 0) + b.yardCondition;
    b.cash += d.fee + tip;
    msgs.push(`${d.owner} picked up ${d.dog === 'beagle' ? 'Milo' : 'her dog'}: +€${d.fee}${tip ? ` (+€${tip} extra)` : ''}. “${def?.pickUpLine ?? 'Thanks!'}”`);
  }
  b.daycare = [];
  b.log = msgs;
}

/** Move to the next part of the day (the player's "Next" button). */
export function nextPhase(b: BusinessState): void {
  b.customer = null;
  if (b.phase === 'morning') b.phase = 'day';
  else if (b.phase === 'day') enterAfternoon(b);
  else if (b.phase === 'afternoon') {
    b.phase = 'evening';
    b.log = ['The street goes quiet. Your dog heads for the doghouse.'];
  } else {
    startDay(b);
    return;
  }
  callNextCustomer(b);
}

/** Start the next morning: drop-offs, a new job board, today's customers. */
export function startDay(b: BusinessState): void {
  b.day += 1;
  b.phase = 'morning';
  b.doneJobs = [];
  b.customer = null;
  b.customersLeft = Math.min(MAX_CUSTOMERS_PER_DAY, 1 + Math.floor(b.flyersPending / FLYERS_PER_CUSTOMER));
  b.flyersPending = b.flyersPending % FLYERS_PER_CUSTOMER;
  b.flyersToday = 0;
  b.daycare = [];
  const msgs: string[] = [`Day ${b.day}.`];
  if (b.trialDone) {
    for (const c of DAYCARE_CLIENTS.slice(0, yardCapacity(b))) {
      b.daycare.push({ dog: c.dog, owner: c.owner, fee: c.fee, trust: b.trust[c.dog] ?? 0, fedToday: false });
      msgs.push(`${c.owner} dropped off ${c.dog === 'beagle' ? 'Milo' : 'her dog'}. “${c.dropOffLine}”`);
    }
  }
  if (b.customersLeft > 1) msgs.push(`Your flyers worked: ${b.customersLeft} customers are coming today.`);
  b.jobs = generateJobs(b);
  b.log = msgs;
  callNextCustomer(b);
}

/** The first walk was the morning: the shop opens straight after it. */
export function afterIntro(b: BusinessState, flyers: number): void {
  addFlyers(b, flyers);
  if (b.day === 1 && b.phase === 'morning') b.phase = 'day';
  b.log = ['Your late aunt’s pet shop. Dusty shelves, an empty till, a yard full of weeds. It’s yours now.'];
  callNextCustomer(b);
}

// ---------------------------------------------------------------------------
// Save validation

const num = (v: unknown, min = 0, max = 1e9): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const int = (v: unknown, min = 0, max = 1e9): number | null => {
  const n = num(v, min, max);
  return n === null ? null : Math.floor(n);
};

function itemRecord(v: unknown): Record<ItemId, number> | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const out = {} as Record<ItemId, number>;
  for (const id of ITEM_IDS) {
    const n = int(r[id], 0, 9999);
    if (n === null) return null;
    out[id] = n;
  }
  return out;
}

function validJob(v: unknown): Job | null {
  if (!v || typeof v !== 'object') return null;
  const j = v as Record<string, unknown>;
  const kinds: JobKind[] = ['delivery', 'supply', 'paidWalk', 'trial'];
  if (typeof j.id !== 'string' || !kinds.includes(j.kind as JobKind) || !isDogId(j.dog)) return null;
  for (const k of ['title', 'client', 'line', 'destination']) if (typeof j[k] !== 'string') return null;
  const cash = int(j.cash, 0, 10000);
  const rep = int(j.rep, 0, 100);
  if (cash === null || rep === null) return null;
  if (j.item !== undefined && !ITEM_IDS.includes(j.item as ItemId)) return null;
  if (j.level !== undefined && j.level !== 1 && j.level !== 2 && j.level !== 3) return null;
  return j as unknown as Job;
}

/** Validate saved business data; null means "start a fresh business". */
export function validateBusiness(raw: unknown): BusinessState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const seed = int(r.seed, 0, 2 ** 32);
  const day = int(r.day, 1, 100000);
  if (seed === null || day === null || !PHASES.includes(r.phase as Phase)) return null;
  const b = newBusiness(seed);
  b.day = day;
  b.phase = r.phase as Phase;
  b.cash = int(r.cash, 0, 1e7) ?? b.cash;
  b.reputation = int(r.reputation, 0, 1e5) ?? 0;
  b.flyersTotal = int(r.flyersTotal, 0, 1e7) ?? 0;
  b.flyersToday = int(r.flyersToday, 0, 1e7) ?? 0;
  b.flyersPending = int(r.flyersPending, 0, 1e7) ?? 0;
  b.stock = itemRecord(r.stock) ?? b.stock;
  b.pendingOrder = r.pendingOrder === null ? null : itemRecord(r.pendingOrder);
  const jobs = Array.isArray(r.jobs) ? r.jobs.map(validJob) : null;
  b.jobs = jobs && jobs.every((j) => j) ? (jobs as Job[]) : generateJobs(b);
  b.doneJobs = Array.isArray(r.doneJobs) ? r.doneJobs.filter((x): x is string => typeof x === 'string') : [];
  const c = r.customer as Record<string, unknown> | null;
  b.customer =
    c && typeof c === 'object' && typeof c.name === 'string' && typeof c.line === 'string' && ITEM_IDS.includes(c.wants as ItemId)
      ? { name: c.name, line: c.line, wants: c.wants as ItemId }
      : null;
  b.customersLeft = int(r.customersLeft, 0, 50) ?? 0;
  b.yardExtensions = int(r.yardExtensions, 0, YARD.maxExtensions) ?? 0;
  const kinds: YardItemKind[] = ['doghouse', 'bowl', 'tunnel', 'fence'];
  const storage = r.storage as Record<string, unknown> | undefined;
  for (const k of kinds) b.storage[k] = int(storage?.[k], 0, 99) ?? 0;
  b.yard = [];
  b.nextItemId = 1;
  if (Array.isArray(r.yard)) {
    for (const v of r.yard) {
      const it = v as Record<string, unknown>;
      const x = num(it?.x, -50, 50);
      const z = num(it?.z, -50, 50);
      const rot = int(it?.rot, 0, 3);
      if (!kinds.includes(it?.kind as YardItemKind) || it.kind === 'fence' || x === null || z === null || rot === null) continue;
      if (!placementValid(b, it.kind as YardItemKind, x, z, rot)) {
        b.storage[it.kind as YardItemKind] += 1;
        continue;
      }
      b.yard.push({ id: b.nextItemId++, kind: it.kind as YardItemKind, x, z, rot });
    }
  }
  if (!b.yard.some((i) => i.kind === 'doghouse')) {
    b.storage.doghouse = 0;
    b.yard.push({ id: b.nextItemId++, kind: 'doghouse', x: -3.2, z: -1.8, rot: 0 });
  }
  b.daycare = [];
  if (Array.isArray(r.daycare)) {
    for (const v of r.daycare) {
      const d = v as Record<string, unknown>;
      if (!isDogId(d?.dog) || typeof d.owner !== 'string') continue;
      b.daycare.push({ dog: d.dog, owner: d.owner, fee: int(d.fee, 0, 1000) ?? 0, trust: int(d.trust, 0, 999) ?? 0, fedToday: d.fedToday === true });
    }
  }
  b.trust = {};
  if (r.trust && typeof r.trust === 'object') for (const [k, v] of Object.entries(r.trust)) if (isDogId(k)) b.trust[k] = int(v, 0, 999) ?? 0;
  b.trialDone = r.trialDone === true;
  b.yardCondition = int(r.yardCondition, 0, YARD_TIDY_MAX) ?? 0;
  b.log = Array.isArray(r.log) ? r.log.filter((x): x is string => typeof x === 'string').slice(0, 6) : [];
  return b;
}
