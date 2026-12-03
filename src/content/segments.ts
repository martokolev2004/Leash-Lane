import type {
  InterestDef,
  ObstacleDef,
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
 * Each template is authored with the shortcut on the RIGHT (positive x) or as
 * noted. `mirror` flips everything to the other side so a familiar landmark
 * can appear in a new arrangement. Walkable width is x in [-6, 6].
 *
 * To add a segment: write a template here, add it to SEGMENTS, then add it to
 * a layout or the Free Run pool in src/content/layouts.ts. The route
 * validation test (tests/routes.test.ts) drives a bot through every branch.
 */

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

function empty(id: string, name: string, length: number, turn = 0): SegmentData {
  return { id, name, length, turn, walls: [], obstacles: [], treats: [], interests: [], prompts: [], props: [] };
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
    props: d.props.map((p): PropDef => {
      switch (p.type) {
        case 'sign':
          return { ...p, x: fx(p.x), side: p.side === 'over' ? 'over' : side(p.side) };
        case 'gate':
        case 'archway':
          return { ...p, x0: -p.x1, x1: -p.x0 };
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

/** Opening street. A kiosk splits the street; the dog pulls toward the right-hand sidewalk. */
const kioskStart: SegmentTemplate = {
  id: 'kiosk_start',
  name: 'Apartment Street',
  build(v) {
    const d = empty(this.id, this.name, 80);
    if (v.tutorial) d.prompts.push({ s: 3, key: 'steer' });
    d.walls.push({ s0: 36, s1: 48, x0: -0.6, x1: 1.6, kind: 'kiosk', height: 2.8 });
    d.interests.push({ kind: 'opening', s: 36, x: 3.8, strength: 1, label: 'sidewalk past the kiosk' });
    d.treats.push(...treatLine(22, 34, 0.5, 3.8, 4), ...treatLine(37, 47, 3.8, 3.8, 6));
    d.treats.push(...treatLine(38, 46, -3.4, -3.4, 2));
    d.obstacles.push({ kind: 'planter', s: 60, x: v.rand() < 0.5 ? -3.5 : 3.5 });
    d.obstacles.push({ kind: 'car', s: 18, x: -5.0 });
    d.props.push({ type: 'sign', s: 36, x: 0.5, text: 'KIOSK', side: 'over', color: '#2f6fb3' });
    return d;
  },
};

/** A delivery left crates across the street. Tutorial: full-width row, jump required. */
const crates: SegmentTemplate = {
  id: 'crates',
  name: 'Delivery Crates',
  build(v) {
    const d = empty(this.id, this.name, 60);
    if (v.tutorial) d.prompts.push({ s: 8, key: 'jump' });
    const full = v.tutorial || v.rand() < 0.5;
    if (full) {
      for (const x of [-5.2, -3.6, -2.0, -0.4, 1.2, 2.8, 4.4]) d.obstacles.push({ kind: 'crate', s: 34, x });
      d.treats.push(...treatArc(34, 0.4), ...treatArc(34, 3.4));
    } else {
      // Leave a gap on one side: jump through the treats or steer around.
      for (const x of [-4.4, -2.8, -1.2, 0.4, 2.0]) d.obstacles.push({ kind: 'crate', s: 34, x });
      d.treats.push(...treatArc(34, -1.2));
      d.treats.push(...treatLine(30, 38, 4.6, 4.6, 3));
    }
    if (!v.tutorial && v.difficulty > 0.3) d.obstacles.push({ kind: 'barrier', s: 52, x: v.rand() < 0.5 ? -2.5 : 2.5 });
    d.treats.push(...treatLine(12, 22, 0, 0, 4));
    d.props.push({ type: 'sign', s: 30, x: 6.4, text: 'DELIVERIES', side: 'right', color: '#8a5a2b' });
    return d;
  },
};

/** Scaffolding over the whole street. Tutorial: duck. */
const scaffold: SegmentTemplate = {
  id: 'scaffold',
  name: 'Scaffolding',
  build(v) {
    const d = empty(this.id, this.name, 60);
    if (v.tutorial) d.prompts.push({ s: 10, key: 'duck' });
    d.obstacles.push({ kind: 'scaffold', s: 36, x: 0, w: 12 });
    d.treats.push(...treatLine(33, 39, -1.5, -1.5, 4, 0.45), ...treatLine(33, 39, 2, 2, 4, 0.45));
    if (!v.tutorial && v.difficulty > 0.2) d.obstacles.push({ kind: 'bin', s: 52, x: v.rand() < 0.5 ? -4.2 : 4.2 });
    return d;
  },
};

/**
 * The signature junction. A green courtyard gate on the right with a low
 * gate bar (duck) and extra treats; the wide avenue on the left has a parked car.
 */
const greenGate: SegmentTemplate = {
  id: 'green_gate',
  name: 'Green Gate',
  build(v) {
    const d = empty(this.id, this.name, 110);
    const G = 30; // gate line
    const E = 92; // courtyard exit
    d.walls.push({ s0: G, s1: E, x0: 1.4, x1: 2.0, kind: 'courtyardWall', height: 2.4 });
    if (v.shortcutOpen) {
      d.walls.push({ s0: G, s1: G + 0.6, x0: 2.0, x1: 2.6, kind: 'gatePost', height: 2.8 });
      d.walls.push({ s0: G, s1: G + 0.6, x0: 5.6, x1: 6.0, kind: 'gatePost', height: 2.8 });
      d.obstacles.push({ kind: 'gateBar', s: G + 0.3, x: 4.1, w: 3.0 });
      d.interests.push({ kind: 'opening', s: G, x: 4.1, strength: 1, label: 'green gate' });
      d.props.push({ type: 'gate', s: G, x0: 2.6, x1: 5.6 });
      d.props.push({ type: 'courtyard', s0: G, s1: E, x0: 2.0, x1: 6.0 });
      d.props.push({ type: 'archway', s: E, x0: 2.0, x1: 6.0 });
      d.props.push({ type: 'noBuildings', s0: G - 1, s1: E + 1, side: 'right' });
      d.treats.push(...treatLine(G + 3, G + 26, 4.1, 3.4, 8), ...treatLine(G + 30, E - 4, 3.4, 4.4, 8));
      d.obstacles.push({ kind: 'crate', s: G + 40, x: 4.6, w: 1.6 });
      d.treats.push(...treatArc(G + 40, 4.6, 3));
      // The courtyard has a kitchen window; the beagle smells it too.
      d.interests.push({ kind: 'scent', s: G + 0.5, x: 4.1, strength: 0.6, label: 'courtyard kitchen' });
    } else {
      // Gate closed: the courtyard wall reaches the curb.
      d.walls.push({ s0: G, s1: E, x0: 2.0, x1: 6.0, kind: 'courtyardWall', height: 2.4 });
      d.props.push({ type: 'gate', s: G, x0: 2.6, x1: 5.6 });
    }
    d.obstacles.push({ kind: 'car', s: G + 28, x: -2.2 });
    d.treats.push(...treatLine(G + 5, G + 20, -1, -1, 4), ...treatLine(G + 36, G + 50, -2.2, -2.2, 4));
    d.treats.push(...treatLine(14, 26, 0, 2.5, 4));
    if (v.difficulty > 0.4) d.obstacles.push({ kind: 'planter', s: G + 46, x: 0.2 });
    return d;
  },
};

/** Shared breed-contrast junction: a bakery lane on the left with an awning to duck under. */
const bakeryCorner: SegmentTemplate = {
  id: 'bakery_corner',
  name: 'Bakery Corner',
  build(v) {
    const d = empty(this.id, this.name, 100);
    const L = 46; // lane entrance
    const E = 82;
    d.walls.push({ s0: L, s1: E, x0: -2.0, x1: -1.4, kind: 'shopWall', height: 1.1 });
    d.obstacles.push({ kind: 'awning', s: L + 4, x: -4.0, w: 4.0 });
    d.interests.push({ kind: 'scent', s: L, x: -3.9, strength: 1, label: 'bakery' });
    d.props.push({ type: 'storefront', s0: L - 6, s1: L + 14, side: 'left', text: 'BAKERY', color: '#c0702f' });
    d.props.push({ type: 'lane', s0: L, s1: E, x0: -6, x1: -2.0, surface: 'cobble' });
    d.props.push({ type: 'scentPuff', s: L + 2, x: -5.2 });
    d.treats.push(...treatLine(L + 1, L + 7, -4.0, -4.0, 3, 0.45), ...treatLine(L + 10, E - 4, -4.2, -3.6, 7));
    d.obstacles.push({ kind: 'bin', s: L + 14, x: 1.0 });
    d.obstacles.push({ kind: 'van', s: L + 26, x: 4.2 });
    d.treats.push(...treatLine(L + 4, L + 10, 1.0, 1.0, 2), ...treatLine(L + 18, L + 30, 0.5, 0.5, 3));
    d.treats.push(...treatLine(18, 32, 0, 0, 4));
    if (v.difficulty > 0.3) d.obstacles.push({ kind: 'barrier', s: 20, x: v.rand() < 0.5 ? 3 : -3 });
    return d;
  },
};

/** Right-hand bend past café tables. */
const cafeTurn: SegmentTemplate = {
  id: 'cafe_turn',
  name: 'Corner Café',
  build(v) {
    const d = empty(this.id, this.name, 70, Math.PI / 2);
    for (const s of [18, 28, 38]) d.obstacles.push({ kind: 'cafeTable', s, x: -4.4 });
    d.props.push({ type: 'storefront', s0: 14, s1: 44, side: 'left', text: 'CAFÉ', color: '#3c7d5a' });
    d.treats.push(...treatLine(14, 44, 1.5, 1.5, 7));
    d.obstacles.push({ kind: 'barrier', s: 54, x: v.rand() < 0.5 ? -1.5 : 1.8 });
    d.treats.push(...treatArc(54, -1.5, 3));
    return d;
  },
};

/** Low fence opening on the left (jump) or a sidewalk route with a delivery van. */
const deliveryLane: SegmentTemplate = {
  id: 'delivery_lane',
  name: 'Delivery Lane',
  build(v) {
    const d = empty(this.id, this.name, 100);
    const F = 30;
    const E = 82;
    d.walls.push({ s0: F, s1: E, x0: -1.0, x1: -0.4, kind: 'hedge', height: 1.0 });
    if (v.shortcutOpen) {
      d.obstacles.push({ kind: 'lowFence', s: F + 0.5, x: -3.5, w: 5.0 });
      d.interests.push({ kind: 'opening', s: F, x: -3.5, strength: 0.85, label: 'fence opening' });
      d.obstacles.push({ kind: 'crate', s: F + 26, x: -3.5, w: 1.6 });
      d.treats.push(...treatArc(F + 0.5, -3.5, 5), ...treatLine(F + 6, F + 20, -3.5, -3.5, 6), ...treatArc(F + 26, -3.5, 3));
      d.props.push({ type: 'lane', s0: F, s1: E, x0: -6, x1: -1.0, surface: 'path' });
    } else {
      d.walls.push({ s0: F, s1: E, x0: -6, x1: -1.0, kind: 'hedge', height: 1.0 });
    }
    d.obstacles.push({ kind: 'van', s: F + 22, x: 3.6 });
    d.obstacles.push({ kind: 'bin', s: F + 40, x: 0.6 });
    d.treats.push(...treatLine(F + 4, F + 14, 2.5, 2.5, 3), ...treatLine(F + 30, F + 36, 1.5, 3.5, 3));
    d.treats.push(...treatLine(10, 24, 0, -2, 4));
    return d;
  },
};

/** Trees along the park edge, a low branch and benches. */
const parkEdge: SegmentTemplate = {
  id: 'park_edge',
  name: 'Park Edge',
  build(v) {
    const d = empty(this.id, this.name, 90);
    d.props.push({ type: 'trees', s0: 0, s1: 90, side: 'right' }, { type: 'noBuildings', s0: 0, s1: 90, side: 'right' });
    d.obstacles.push({ kind: 'branch', s: 30, x: 4.0, w: 4.0 });
    d.treats.push(...treatLine(27, 33, 4.0, 4.0, 3, 0.45));
    d.obstacles.push({ kind: 'bench', s: 50, x: -4.6 });
    d.obstacles.push({ kind: 'barrier', s: 68, x: 1.5 });
    d.treats.push(...treatArc(68, 1.5, 3), ...treatLine(40, 60, -1, -3, 5));
    if (v.difficulty > 0.5) d.obstacles.push({ kind: 'planter', s: 82, x: -2.5 });
    return d;
  },
};

/** A calm stretch with a gentle bend. */
const quietStraight: SegmentTemplate = {
  id: 'quiet_straight',
  name: 'Quiet Straight',
  build(v) {
    const d = empty(this.id, this.name, 64, -0.35);
    d.treats.push(...treatLine(10, 50, -2, 2, 8));
    d.obstacles.push({ kind: 'planter', s: 30, x: v.rand() < 0.5 ? 0 : 3 });
    if (v.difficulty > 0.35) d.obstacles.push({ kind: 'bin', s: 50, x: -3.5 });
    return d;
  },
};

/** End of a walk: the Market Square arch. */
const marketFinish: SegmentTemplate = {
  id: 'market_finish',
  name: 'Market Square',
  build() {
    const d = empty(this.id, this.name, 60);
    d.finish = 30;
    d.props.push({ type: 'finishArch', s: 30, text: 'MARKET SQUARE' }, { type: 'marketStalls', s0: 34, s1: 60 });
    d.treats.push(...treatLine(8, 26, 0, 0, 5));
    return d;
  },
};

/** Free Run version of the market: stalls to weave between, no finish. */
const marketPass: SegmentTemplate = {
  id: 'market_pass',
  name: 'Market Entrance',
  build(v) {
    const d = empty(this.id, this.name, 80);
    d.props.push({ type: 'sign', s: 10, x: 0, text: 'MARKET', side: 'over', color: '#9a3b2f' });
    const left = v.rand() < 0.5;
    d.obstacles.push({ kind: 'stall', s: 26, x: left ? -3.8 : 3.8 });
    d.obstacles.push({ kind: 'stall', s: 44, x: left ? 3.8 : -3.8 });
    d.obstacles.push({ kind: 'stall', s: 62, x: 0 });
    d.obstacles.push({ kind: 'bar', s: 36, x: left ? 3.8 : -3.8, w: 4.2 });
    d.treats.push(...treatLine(20, 32, left ? 1.5 : -1.5, left ? 1.5 : -1.5, 4), ...treatLine(56, 68, -3.5, -3.5, 4));
    d.treats.push(...treatLine(33, 39, left ? 3.8 : -3.8, left ? 3.8 : -3.8, 3, 0.45));
    return d;
  },
};

export const SEGMENTS: Record<string, SegmentTemplate> = Object.fromEntries(
  [kioskStart, crates, scaffold, greenGate, bakeryCorner, cafeTurn, deliveryLane, parkEdge, quietStraight, marketFinish, marketPass].map(
    (t) => [t.id, t],
  ),
);

export function buildSegment(id: string, v: SegmentVariant): SegmentData {
  const t = SEGMENTS[id];
  if (!t) throw new Error(`Unknown segment ${id}`);
  const d = t.build(v);
  return v.mirror ? mirrorSegment(d) : d;
}
