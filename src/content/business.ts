import type { DogId } from './dogs';

/**
 * Shop, yard and job content. Prices are in euros and are playtest defaults.
 * All player-facing text is English.
 */

export type ItemId = 'harness' | 'treats' | 'ball' | 'leash';
export const ITEM_IDS: ItemId[] = ['harness', 'treats', 'ball', 'leash'];

export interface ItemDef {
  id: ItemId;
  name: string;
  /** What the supplier charges per unit. */
  buy: number;
  /** What a customer pays. */
  sell: number;
  /** Reputation needed before the supplier lists it. */
  unlockRep: number;
  color: number;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  harness: { id: 'harness', name: 'Small Harness', buy: 8, sell: 15, unlockRep: 0, color: 0xc8372d },
  treats: { id: 'treats', name: 'Training Treats', buy: 3, sell: 6, unlockRep: 0, color: 0xf0c27a },
  ball: { id: 'ball', name: 'Rubber Ball', buy: 2, sell: 5, unlockRep: 2, color: 0x3aa0d8 },
  leash: { id: 'leash', name: 'Long Leash', buy: 6, sell: 12, unlockRep: 5, color: 0x2f9a4a },
};

export type YardItemKind = 'doghouse' | 'bowl' | 'tunnel' | 'fence';

export interface YardItemDef {
  kind: YardItemKind;
  name: string;
  cost: number;
  unlockRep: number;
  /** Footprint in metres (width along x, depth along z) before rotation. */
  w: number;
  d: number;
  /** Fence extensions are not placed; they widen the yard. */
  placeable: boolean;
  blurb: string;
}

export const YARD_ITEMS: Record<YardItemKind, YardItemDef> = {
  doghouse: { kind: 'doghouse', name: 'Doghouse', cost: 30, unlockRep: 99, w: 1.4, d: 1.6, placeable: true, blurb: 'Where your dog sleeps at night.' },
  bowl: { kind: 'bowl', name: 'Water Bowl', cost: 10, unlockRep: 0, w: 0.7, d: 0.7, placeable: true, blurb: 'Dogs stop here to drink.' },
  tunnel: { kind: 'tunnel', name: 'Play Tunnel', cost: 25, unlockRep: 1, w: 0.9, d: 2.6, placeable: true, blurb: 'Dogs run through it.' },
  fence: { kind: 'fence', name: 'Fence Extension', cost: 40, unlockRep: 3, w: 0, d: 0, placeable: false, blurb: 'Makes the yard 4 m wider: room for one more daycare dog.' },
};

/** Yard size in metres. The yard grows along x with fence extensions. */
export const YARD = { baseWidth: 10, extension: 4, maxExtensions: 2, depth: 7, dogsPerExtension: 1, baseCapacity: 1 };

export interface CustomerRequest {
  line: string;
  wants: ItemId;
}

/** Counter requests. The customer describes a need; the player picks the item. */
export const CUSTOMER_REQUESTS: CustomerRequest[] = [
  { line: 'My puppy pulls like a train. Something better than a collar?', wants: 'harness' },
  { line: 'His old harness snapped this morning. Small dog, about this big.', wants: 'harness' },
  { line: 'I’m teaching her to sit. Something small to reward her with?', wants: 'treats' },
  { line: 'He only listens when there’s food involved. You know what I mean.', wants: 'treats' },
  { line: 'She’s bored all day. Anything she can chase?', wants: 'ball' },
  { line: 'Something to throw in the park? He chewed the last one to pieces.', wants: 'ball' },
  { line: 'We hike on weekends. I need more length than this.', wants: 'leash' },
  { line: 'Our garden is big. Something so she can roam a bit on walks?', wants: 'leash' },
];

export const CUSTOMER_NAMES = ['Mr. Petrov', 'Elena', 'Mrs. Dimitrova', 'Georgi', 'Vesela', 'Mr. Kolev', 'Teodora', 'Ivan', 'Mrs. Stoyanova', 'Kalin'];

/** Addresses for deliveries. Fictional streets. */
export const ADDRESSES = ['Linden St. 14', 'Rose St. 3', 'Vitosha Blvd. 41', 'Chestnut St. 9', 'Old Mill St. 22', 'Station Sq. 5'];

export type JobKind = 'delivery' | 'supply' | 'paidWalk' | 'trial';

export interface Job {
  id: string;
  kind: JobKind;
  title: string;
  client: string;
  /** One short line from the client. */
  line: string;
  /** Shown on the finish banner. */
  destination: string;
  dog: DogId;
  cash: number;
  rep: number;
  /** Delivery: one unit leaves stock on success. */
  item?: ItemId;
  /** 1 quiet streets .. 3 rush hour: faster pace, more traffic, more cats. Longer route, better pay. */
  level?: JobLevel;
}

export type JobLevel = 1 | 2 | 3;

/** Daycare clients. Their dogs stay in the yard and are collected in the afternoon. */
export interface DaycareClientDef {
  dog: DogId;
  owner: string;
  fee: number;
  /** Extra euros per trust level when the owner collects. */
  tipPerTrust: number;
  dropOffLine: string;
  pickUpLine: string;
}

export const DAYCARE_CLIENTS: DaycareClientDef[] = [
  {
    dog: 'beagle',
    owner: 'Nadia',
    fee: 15,
    tipPerTrust: 1,
    dropOffLine: 'Milo’s been up since five. He’s all yours.',
    pickUpLine: 'Did he behave? Don’t answer that. Thank you!',
  },
];

export const START = { cash: 40, stock: { harness: 1, treats: 2, ball: 0, leash: 0 } as Record<ItemId, number> };

/** Every this many flyers posted brings one more customer and +1 reputation. */
export const FLYERS_PER_CUSTOMER = 15;
export const MAX_CUSTOMERS_PER_DAY = 4;
