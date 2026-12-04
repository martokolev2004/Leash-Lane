import { TUNING } from '../config/tuning';
import type {
  InterestDef,
  ObstacleDef,
  OpeningDef,
  PromptDef,
  PropDef,
  SegmentData,
  SegmentTemplate,
  SegmentVariant,
  TreatDef,
  WallDef,
} from '../core/types';

/**
 * Neighborhood route segments.
 *
 * Cross-section (see TUNING.street): one-way traffic in the middle, a parking
 * strip with parked cars and trees on each side, sidewalks, then buildings.
 * The walker starts on the RIGHT sidewalk. Segments are authored with their
 * special feature on the side noted; `mirror` flips everything.
 *
 * To add a segment: write a template here, add it to SEGMENTS, then add it to
 * a layout or the Free Run pool in src/content/layouts.ts. The route
 * validation test (tests/routes.test.ts) drives a bot through every branch.
 */

const ST = TUNING.street;
/** Right sidewalk centre line. */
const SW = ST.sidewalkCenter; // 6.75
const CURB = ST.curb; // 5
const BL = ST.buildingLine; // 8.5
const PARK = (ST.curb + ST.parkingInner) / 2; // 4

function treatLine(s0: number, s1: number, x0: number, x1: number, n: number, y = 0.6): TreatDef[] {
  const out: TreatDef[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    out.push({ s: s0 + (s1 - s0) * t, x: x0 + (x1 - x0) * t, y });
  }
  return out;
}

/** Treats arching over a jump obstacle at s. */
function treatArc(s: number, x: number, n = 5): TreatDef[] {
  const out: TreatDef[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    out.push({ s: s - 2.2 + 4.4 * t, x, y: 0.7 + Math.sin(t * Math.PI) * 0.9 });
  }
  return out;
}

function empty(id: string, name: string, length: number, v: SegmentVariant, traffic: number, pedestrians: number, turn = 0): SegmentData {
  return {
    id,
    name,
    length,
    turn,
    walls: [],
    obstacles: [],
    treats: [],
    interests: [],
    prompts: [],
    props: [],
    openings: [],
    traffic: v.life ? traffic : 0,
    pedestrians: v.life ? pedestrians : 0,
  };
}

/**
 * Fill a parking strip with parked cars, tree pits and lamp posts. Gaps of
 * 7–11 m appear regularly so the street can be crossed; `clear` ranges stay
 * empty (crosswalks, gate approaches).
 */
function parkingStrip(d: SegmentData, side: 1 | -1, s0: number, s1: number, rand: () => number, clear: [number, number][] = []): void {
  const blocked = (a: number, b: number) => clear.some(([c0, c1]) => b > c0 && a < c1);
  let s = s0 + 2 + rand() * 4;
  let sinceGap = 0;
  while (s < s1 - 3) {
    const r = rand();
    if (sinceGap > 2 && r < 0.35) {
      s += 7 + rand() * 4; // crossing gap
      sinceGap = 0;
      continue;
    }
    if (r < 0.7) {
      const len = TUNING.traffic.carLength;
      if (s + len < s1 - 1 && !blocked(s, s + len)) {
        d.obstacles.push({ kind: 'car', s: s + len / 2, x: side * PARK });
        sinceGap++;
      }
      s += len + 1.2 + rand() * 1.5;
    } else if (r < 0.88) {
      if (!blocked(s - 0.5, s + 0.5)) d.obstacles.push({ kind: 'tree', s, x: side * PARK });
      s += 2.5 + rand() * 2;
    } else {
      if (!blocked(s - 0.3, s + 0.3)) d.obstacles.push({ kind: 'lamp', s, x: side * (CURB - 0.35) });
      s += 2 + rand() * 2;
    }
  }
}

/** A fire hydrant at the kerb edge of a sidewalk. Dogs want to sniff it. */
function hydrant(d: SegmentData, side: 1 | -1, s: number, interest = true): void {
  const x = side * (CURB + 0.55);
  d.obstacles.push({ kind: 'hydrant', s, x });
  if (interest) d.interests.push({ kind: 'marker', s: s - 0.5, x, strength: 1, label: 'fire hydrant' });
}

/** Mirror a segment across the centreline. */
export function mirrorSegment(d: SegmentData): SegmentData {
  const fx = (x: number) => -x;
  const side = (s: 'left' | 'right'): 'left' | 'right' => (s === 'left' ? 'right' : 'left');
  return {
    ...d,
    turn: -d.turn,
    walls: d.walls.map((w): WallDef => ({ ...w, x0: -w.x1, x1: -w.x0 })),
    obstacles: d.obstacles.map((o): ObstacleDef => ({ ...o, x: fx(o.x) })),
    treats: d.treats.map((t): TreatDef => ({ ...t, x: fx(t.x) })),
    interests: d.interests.map((i): InterestDef => ({ ...i, x: fx(i.x) })),
    prompts: d.prompts.map((p): PromptDef => ({ ...p })),
    openings: d.openings.map((o): OpeningDef => ({ ...o, side: side(o.side) })),
    props: d.props.map((p): PropDef => {
      switch (p.type) {
        case 'sign':
          return { ...p, x: fx(p.x), side: p.side === 'over' ? 'over' : side(p.side) };
        case 'gate':
        case 'archway':
        case 'courtyard':
        case 'lane':
          return { ...p, x0: -p.x1, x1: -p.x0 };
        case 'storefront':
        case 'trees':
        case 'noBuildings':
          return { ...p, side: side(p.side) };
        case 'scentPuff':
          return { ...p, x: fx(p.x) };
        default:
          return p;
      }
    }),
  };
}

// ---------------------------------------------------------------------------

/** Opening street. The dog spots a fire hydrant on your sidewalk; a kiosk narrows the way. */
const apartmentStreet: SegmentTemplate = {
  id: 'apartment_street',
  name: 'Apartment Street',
  build(v) {
    const d = empty(this.id, this.name, 90, v, v.tutorial ? 0.35 : 0.5, v.tutorial ? 0.3 : 0.5);
    if (v.tutorial) d.prompts.push({ s: 3, key: 'steer' });
    hydrant(d, 1, 30);
    d.treats.push(...treatLine(14, 26, SW, SW - 0.8, 4), ...treatLine(33, 40, 7.4, 7.4, 3));
    d.walls.push({ s0: 56, s1: 66, x0: 7.0, x1: BL, kind: 'kiosk', height: 2.8 });
    d.props.push({ type: 'sign', s: 56, x: 7.75, text: 'NEWS', side: 'over', color: '#2f6fb3' });
    d.treats.push(...treatLine(57, 65, 6.0, 6.0, 4));
    parkingStrip(d, 1, 0, 90, v.rand, [[26, 34]]);
    parkingStrip(d, -1, 0, 90, v.rand);
    hydrant(d, -1, 70, false);
    d.treats.push(...treatLine(74, 86, SW, SW, 3));
    return d;
  },
};

/** A delivery left crates across the sidewalk; the delivery van blocks the kerb. Tutorial: jump. */
const crates: SegmentTemplate = {
  id: 'crates',
  name: 'Delivery Crates',
  build(v) {
    const d = empty(this.id, this.name, 64, v, 0.5, 0.4);
    if (v.tutorial) d.prompts.push({ s: 8, key: 'jump' });
    for (const side of [1, -1] as const) {
      const full = v.tutorial || v.rand() < 0.6;
      const s = side > 0 ? 36 : 40;
      if (full) {
        d.obstacles.push({ kind: 'crate', s, x: side * 5.9, w: 1.8 }, { kind: 'crate', s, x: side * 7.65, w: 1.7 });
        d.treats.push(...treatArc(s, side * SW));
      } else {
        d.obstacles.push({ kind: 'crate', s, x: side * 7.65, w: 1.7 });
        d.treats.push(...treatLine(s - 3, s + 3, side * 5.8, side * 5.8, 3));
      }
      d.obstacles.push({ kind: 'van', s: s + 0.5, x: side * 3.95 });
      parkingStrip(d, side, 0, 64, v.rand, [[s - 4, s + 5]]);
    }
    d.props.push({ type: 'sign', s: 34, x: 8.6, text: 'DELIVERIES', side: 'right', color: '#8a5a2b' });
    d.treats.push(...treatLine(12, 24, SW, SW, 4));
    if (!v.tutorial && v.difficulty > 0.3) hydrant(d, v.rand() < 0.5 ? 1 : -1, 56);
    return d;
  },
};

/** Scaffolding over the sidewalk. Tutorial: duck. */
const scaffold: SegmentTemplate = {
  id: 'scaffold',
  name: 'Scaffolding',
  build(v) {
    const d = empty(this.id, this.name, 64, v, 0.5, 0.4);
    if (v.tutorial) d.prompts.push({ s: 10, key: 'duck' });
    d.obstacles.push({ kind: 'scaffold', s: 38, x: SW, w: BL - CURB });
    d.treats.push(...treatLine(35, 41, SW, SW, 4, 0.45));
    parkingStrip(d, 1, 0, 64, v.rand, [[34, 42]]);
    d.obstacles.push({ kind: 'car', s: 38, x: PARK + 0.0, d: 4.3 });
    parkingStrip(d, -1, 0, 64, v.rand);
    if (!v.tutorial && v.difficulty > 0.2) d.obstacles.push({ kind: 'bin', s: 56, x: 7.7 });
    return d;
  },
};

/**
 * The signature junction: a recess in the building line with a green
 * courtyard gate. Duck under the gate bar for the courtyard treats, or stay
 * on the sidewalk past a bin.
 */
const greenGate: SegmentTemplate = {
  id: 'green_gate',
  name: 'Green Gate',
  build(v) {
    const d = empty(this.id, this.name, 120, v, 0.5, 0.5);
    const G = 40; // gate line
    const E = 96; // courtyard exit
    if (v.shortcutOpen) {
      d.openings.push({ side: 'right', s0: G - 12, s1: E + 14 });
      d.walls.push({ s0: G, s1: E, x0: BL, x1: 9.2, kind: 'courtyardWall', height: 2.4 });
      d.walls.push({ s0: G, s1: G + 0.6, x0: 9.2, x1: 9.6, kind: 'gatePost', height: 2.8 });
      d.walls.push({ s0: G, s1: G + 0.6, x0: 11.6, x1: 12, kind: 'gatePost', height: 2.8 });
      d.obstacles.push({ kind: 'gateBar', s: G + 0.3, x: 10.6, w: 2.0 });
      d.interests.push({ kind: 'opening', s: G, x: 10.6, strength: 1, label: 'green gate' });
      d.interests.push({ kind: 'scent', s: G + 0.5, x: 10.6, strength: 0.6, label: 'courtyard kitchen' });
      d.props.push({ type: 'gate', s: G, x0: 9.6, x1: 11.6 });
      d.props.push({ type: 'courtyard', s0: G - 12, s1: E + 14, x0: BL, x1: 12 });
      d.treats.push(...treatLine(G - 8, G - 1, 8.0, 10.6, 3), ...treatLine(G + 3, G + 22, 10.6, 10.6, 7), ...treatLine(G + 32, E - 2, 10.6, 10.6, 7));
      d.obstacles.push({ kind: 'crate', s: G + 27, x: 10.6, w: 2.8 });
      d.treats.push(...treatArc(G + 27, 10.6, 3));
      d.treats.push(...treatLine(E + 2, E + 10, 10, 7.2, 3));
    }
    d.obstacles.push({ kind: 'bin', s: G + 22, x: 7.7 });
    hydrant(d, 1, G + 48, false);
    d.treats.push(...treatLine(G + 4, G + 18, 6.2, 6.2, 4), ...treatLine(G + 30, G + 44, 6.4, 6.4, 3));
    parkingStrip(d, 1, 0, 120, v.rand);
    parkingStrip(d, -1, 0, 120, v.rand);
    if (v.difficulty > 0.4) d.obstacles.push({ kind: 'planter', s: G + 60, x: -7.6 });
    return d;
  },
};

/**
 * Shared breed-contrast junction: the bakery is ACROSS the street (left).
 * A scent dog pulls you over the crossing; cross on the zebra when the road is clear.
 */
const bakeryCorner: SegmentTemplate = {
  id: 'bakery_corner',
  name: 'Bakery Corner',
  build(v) {
    const d = empty(this.id, this.name, 110, v, 0.55, 0.5);
    const L = 62; // bakery front
    const Z = 40; // zebra crossing
    d.props.push({ type: 'crosswalk', s: Z });
    d.props.push({ type: 'storefront', s0: L - 4, s1: L + 14, side: 'left', text: 'BAKERY', color: '#c0702f' });
    d.props.push({ type: 'scentPuff', s: L + 2, x: -8.2 });
    d.obstacles.push({ kind: 'awning', s: L + 5, x: -SW, w: BL - CURB });
    d.interests.push({ kind: 'scent', s: L, x: -SW, strength: 1, label: 'bakery' });
    d.treats.push(...treatLine(Z - 1, Z + 2, 2, -2, 3), ...treatLine(L + 2, L + 8, -SW, -SW, 3, 0.45), ...treatLine(L + 12, L + 30, -6.4, -6.4, 6));
    parkingStrip(d, 1, 0, 110, v.rand, [[Z - 5, Z + 5]]);
    parkingStrip(d, -1, 0, 110, v.rand, [[Z - 5, Z + 5], [L + 2, L + 8]]);
    d.obstacles.push({ kind: 'car', s: L + 5, x: -PARK });
    d.obstacles.push({ kind: 'bin', s: L + 14, x: 7.7 });
    hydrant(d, 1, 22, false);
    d.treats.push(...treatLine(26, 36, SW, SW, 3), ...treatLine(L, L + 24, 6.5, 6.5, 4));
    if (v.difficulty > 0.3) d.obstacles.push({ kind: 'barrier', s: 88, x: 7.0 });
    return d;
  },
};

/** Right-hand bend past café tables on the sidewalk. */
const cafeTurn: SegmentTemplate = {
  id: 'cafe_turn',
  name: 'Corner Café',
  build(v) {
    const d = empty(this.id, this.name, 80, v, 0.4, 0.6, Math.PI / 2);
    for (const s of [20, 30, 40]) d.obstacles.push({ kind: 'cafeTable', s, x: 7.65 });
    d.props.push({ type: 'storefront', s0: 16, s1: 46, side: 'right', text: 'CAFÉ', color: '#3c7d5a' });
    d.treats.push(...treatLine(16, 46, 5.9, 5.9, 6));
    parkingStrip(d, 1, 0, 80, v.rand);
    parkingStrip(d, -1, 0, 80, v.rand);
    hydrant(d, -1, 30);
    d.obstacles.push({ kind: 'barrier', s: 62, x: v.rand() < 0.5 ? 6.2 : -6.2 });
    d.treats.push(...treatArc(62, 6.2, 3));
    return d;
  },
};

/** The park replaces the buildings on the right: a path behind a hedge, with trees and a low fence. */
const parkEdge: SegmentTemplate = {
  id: 'park_edge',
  name: 'Park Edge',
  build(v) {
    const d = empty(this.id, this.name, 96, v, 0.4, 0.5);
    d.openings.push({ side: 'right', s0: 0, s1: 96 });
    d.walls.push({ s0: 14, s1: 84, x0: BL, x1: 9.0, kind: 'hedge', height: 1.0 });
    d.props.push({ type: 'trees', s0: 0, s1: 96, side: 'right' }, { type: 'lane', s0: 0, s1: 96, x0: BL, x1: 12, surface: 'path' });
    d.interests.push({ kind: 'opening', s: 14, x: 10.5, strength: 0.85, label: 'park path' });
    d.obstacles.push({ kind: 'tree', s: 30, x: 11.2 }, { kind: 'tree', s: 52, x: 9.8 }, { kind: 'tree', s: 76, x: 11.3 });
    d.obstacles.push({ kind: 'lowFence', s: 40, x: 10.5, w: 3.0 });
    d.obstacles.push({ kind: 'branch', s: 64, x: 10.5, w: 3.0 });
    d.treats.push(...treatArc(40, 10.5, 5), ...treatLine(44, 58, 10.5, 10.5, 5), ...treatLine(61, 67, 10.5, 10.5, 3, 0.45));
    d.obstacles.push({ kind: 'bench', s: 50, x: 6.0 });
    hydrant(d, 1, 70);
    d.treats.push(...treatLine(20, 34, 6.2, 6.2, 3));
    parkingStrip(d, 1, 0, 96, v.rand);
    parkingStrip(d, -1, 0, 96, v.rand);
    return d;
  },
};

/** A calm stretch with a gentle bend. */
const quietStraight: SegmentTemplate = {
  id: 'quiet_straight',
  name: 'Quiet Straight',
  build(v) {
    const d = empty(this.id, this.name, 70, v, 0.3, 0.4, -0.35);
    d.treats.push(...treatLine(10, 50, 6.0, 7.4, 8));
    hydrant(d, 1, 28);
    hydrant(d, -1, 46);
    d.obstacles.push({ kind: 'planter', s: 56, x: v.rand() < 0.5 ? 7.6 : -7.6 });
    parkingStrip(d, 1, 0, 70, v.rand);
    parkingStrip(d, -1, 0, 70, v.rand);
    return d;
  },
};

/** End of a walk: the Market Square arch. The square is closed to traffic. */
const marketFinish: SegmentTemplate = {
  id: 'market_finish',
  name: 'Market Square',
  build(v) {
    const d = empty(this.id, this.name, 64, v, 0, 0.6);
    d.finish = 30;
    d.props.push({ type: 'finishArch', s: 30, text: v.finishText ?? 'MARKET SQUARE' }, { type: 'marketStalls', s0: 36, s1: 64 });
    d.treats.push(...treatLine(8, 26, SW, SW, 5), ...treatLine(8, 26, -SW, -SW, 5));
    d.obstacles.push({ kind: 'planter', s: 18, x: 4.0 }, { kind: 'planter', s: 18, x: -4.0 });
    return d;
  },
};

/** End of a delivery or walk at an address or the park gate: a banner over the sidewalk. */
const doorstep: SegmentTemplate = {
  id: 'doorstep',
  name: 'Destination',
  build(v) {
    const d = empty(this.id, this.name, 60, v, 0.4, 0.4);
    d.finish = 30;
    d.props.push({ type: 'finishArch', s: 30, text: v.finishText ?? 'HOME' });
    d.treats.push(...treatLine(8, 26, SW, SW, 5));
    parkingStrip(d, 1, 0, 60, v.rand, [[26, 34]]);
    parkingStrip(d, -1, 0, 60, v.rand, [[26, 34]]);
    return d;
  },
};

/** Free Run version of the market: stalls to weave between, no finish. */
const marketPass: SegmentTemplate = {
  id: 'market_pass',
  name: 'Market Entrance',
  build(v) {
    const d = empty(this.id, this.name, 80, v, 0, 0.8);
    d.props.push({ type: 'sign', s: 10, x: 0, text: 'MARKET', side: 'over', color: '#9a3b2f' });
    const flip = v.rand() < 0.5 ? 1 : -1;
    d.obstacles.push({ kind: 'stall', s: 26, x: flip * 6.6 }, { kind: 'stall', s: 44, x: -flip * 6.6 }, { kind: 'stall', s: 62, x: flip * 6.6 });
    d.obstacles.push({ kind: 'stall', s: 34, x: 0 }, { kind: 'stall', s: 56, x: 0 });
    d.obstacles.push({ kind: 'bar', s: 44, x: flip * 6.6, w: 3.4 });
    d.treats.push(...treatLine(20, 32, flip * 3.5, flip * 3.5, 4), ...treatLine(41, 47, flip * 6.6, flip * 6.6, 3, 0.45));
    d.treats.push(...treatLine(52, 68, -flip * 3.5, -flip * 3.5, 4));
    return d;
  },
};

export const SEGMENTS: Record<string, SegmentTemplate> = Object.fromEntries(
  [apartmentStreet, crates, scaffold, greenGate, bakeryCorner, cafeTurn, parkEdge, quietStraight, marketFinish, doorstep, marketPass].map((t) => [t.id, t]),
);

export function buildSegment(id: string, v: SegmentVariant): SegmentData {
  const t = SEGMENTS[id];
  if (!t) throw new Error(`Unknown segment ${id}`);
  const d = t.build(v);
  return v.mirror ? mirrorSegment(d) : d;
}
