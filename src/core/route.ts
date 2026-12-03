import { TUNING } from '../config/tuning';
import { OBSTACLES, type ObstacleSpec } from '../content/obstacles';
import type { SegmentSource } from '../content/layouts';
import type { InterestDef, ObstacleDef, PromptDef, PropDef, SegmentData, TreatDef, WallDef } from './types';

export interface Pose {
  /** World x/z of the centreline point. */
  px: number;
  pz: number;
  /** Heading in radians. 0 faces -Z, positive turns right. */
  heading: number;
}

export interface RouteObstacle extends ObstacleDef {
  id: number;
  spec: ObstacleSpec;
  w: number;
  d: number;
  segIndex: number;
}
export interface RouteWall extends WallDef {
  id: number;
  segIndex: number;
}
export interface RouteTreat extends TreatDef {
  id: number;
  y: number;
  segIndex: number;
}
export interface RouteInterest extends InterestDef {
  id: number;
  segIndex: number;
}
export interface RoutePrompt extends PromptDef {
  id: number;
}

export interface PlacedSegment {
  index: number;
  data: SegmentData;
  /** Global s where this segment starts. */
  s0: number;
  start: Pose;
  walls: RouteWall[];
  obstacles: RouteObstacle[];
  treats: RouteTreat[];
  interests: RouteInterest[];
  prompts: RoutePrompt[];
  /** Props with global s values. */
  props: PropDef[];
}

export interface Interval {
  a: number;
  b: number;
}

/**
 * A route is a chain of placed segments. Gameplay queries use global route
 * coordinates; pose() maps them to world space for rendering.
 */
export class Route {
  readonly segments: PlacedSegment[] = [];
  readonly halfWidth = TUNING.street.halfWidth;
  /** Global s of the finish line, if any. */
  finishS: number | null = null;
  private nextId = 1;
  private exhausted = false;
  private end: { s: number; pose: Pose } = { s: 0, pose: { px: 0, pz: 0, heading: 0 } };

  constructor(private readonly source: SegmentSource) {
    this.ensure(1);
  }

  get length(): number {
    return this.end.s;
  }

  get isFinite(): boolean {
    return this.exhausted;
  }

  /** Generate segments until the route reaches s (or the layout ends). */
  ensure(s: number): void {
    while (!this.exhausted && this.end.s < s) {
      const data = this.source(this.segments.length);
      if (!data) {
        this.exhausted = true;
        break;
      }
      this.place(data);
    }
  }

  private place(data: SegmentData): void {
    const index = this.segments.length;
    const s0 = this.end.s;
    const start = this.end.pose;
    const id = () => this.nextId++;
    const g = (s: number) => s + s0;
    const seg: PlacedSegment = {
      index,
      data,
      s0,
      start,
      walls: [...data.walls, ...buildingWalls(data)].map((w) => ({ ...w, s0: g(w.s0), s1: g(w.s1), id: id(), segIndex: index })),
      obstacles: data.obstacles.map((o) => {
        const spec = OBSTACLES[o.kind];
        return { ...o, s: g(o.s), id: id(), spec, w: o.w ?? spec.w, d: o.d ?? spec.d, segIndex: index };
      }),
      treats: data.treats.map((t) => ({ ...t, s: g(t.s), y: t.y ?? 0.6, id: id(), segIndex: index })),
      interests: data.interests.map((i) => ({ ...i, s: g(i.s), id: id(), segIndex: index })),
      prompts: data.prompts.map((p) => ({ ...p, s: g(p.s), id: id() })),
      props: data.props.map((p) => shiftProp(p, s0)),
    };
    this.segments.push(seg);
    if (data.finish !== undefined) this.finishS = g(data.finish);
    const endPose = poseInSegment(start, data.length, data.turn, data.length);
    this.end = { s: s0 + data.length, pose: endPose };
  }

  segmentAt(s: number): PlacedSegment {
    const segs = this.segments;
    // Segments are few and sorted; a backwards scan finds recent ones fastest.
    for (let i = segs.length - 1; i >= 0; i--) if (s >= segs[i].s0) return segs[i];
    return segs[0];
  }

  pose(s: number): Pose {
    const seg = this.segmentAt(s);
    const local = Math.min(Math.max(s - seg.s0, 0), seg.data.length + 50);
    return poseInSegment(seg.start, seg.data.length, seg.data.turn, local);
  }

  /** World position of a route-space point. */
  toWorld(s: number, x: number, y = 0): { x: number; y: number; z: number; heading: number } {
    const p = this.pose(s);
    return { x: p.px + Math.cos(p.heading) * x, y, z: p.pz + Math.sin(p.heading) * x, heading: p.heading };
  }

  /** Segments overlapping [s0, s1]. */
  segmentsIn(s0: number, s1: number): PlacedSegment[] {
    return this.segments.filter((g) => g.s0 <= s1 && g.s0 + g.data.length >= s0);
  }

  wallsNear(s0: number, s1: number): RouteWall[] {
    const out: RouteWall[] = [];
    for (const g of this.segmentsIn(s0 - 120, s1)) for (const w of g.walls) if (w.s1 >= s0 && w.s0 <= s1) out.push(w);
    return out;
  }

  /** Walls active at s (s0 <= s < s1). */
  wallsAt(s: number): RouteWall[] {
    return this.wallsNear(s, s).filter((w) => s >= w.s0 && s < w.s1);
  }

  obstaclesNear(s0: number, s1: number): RouteObstacle[] {
    const out: RouteObstacle[] = [];
    for (const g of this.segmentsIn(s0 - 5, s1 + 5))
      for (const o of g.obstacles) if (o.s + o.d / 2 >= s0 && o.s - o.d / 2 <= s1) out.push(o);
    return out;
  }

  treatsNear(s0: number, s1: number): RouteTreat[] {
    const out: RouteTreat[] = [];
    for (const g of this.segmentsIn(s0 - 2, s1 + 2)) for (const t of g.treats) if (t.s >= s0 && t.s <= s1) out.push(t);
    return out;
  }

  interestsNear(s0: number, s1: number): RouteInterest[] {
    const out: RouteInterest[] = [];
    for (const g of this.segmentsIn(s0, s1)) for (const i of g.interests) if (i.s >= s0 && i.s <= s1) out.push(i);
    return out;
  }

  promptsNear(s0: number, s1: number): RoutePrompt[] {
    const out: RoutePrompt[] = [];
    for (const g of this.segmentsIn(s0, s1)) for (const p of g.prompts) if (p.s >= s0 && p.s <= s1) out.push(p);
    return out;
  }

  /** Free lateral intervals at s, given the street edges and active walls. */
  freeIntervals(s: number): Interval[] {
    return subtractWalls(-this.halfWidth, this.halfWidth, this.wallsAt(s));
  }
}

/** Solid building fronts on both sides, except where the segment opens the building line. */
export function buildingWalls(d: SegmentData): WallDef[] {
  const out: WallDef[] = [];
  const BL = TUNING.street.buildingLine;
  const HW = TUNING.street.halfWidth;
  for (const side of ['left', 'right'] as const) {
    const gaps = d.openings.filter((o) => o.side === side).sort((a, b) => a.s0 - b.s0);
    let s = 0;
    const push = (a: number, b: number) => {
      if (b - a > 0.01) out.push({ s0: a, s1: b, x0: side === 'right' ? BL : -HW, x1: side === 'right' ? HW : -BL, kind: 'building' });
    };
    for (const g of gaps) {
      push(s, Math.max(s, g.s0));
      s = Math.max(s, g.s1);
    }
    push(s, d.length);
  }
  return out;
}

export function subtractWalls(lo: number, hi: number, walls: { x0: number; x1: number }[]): Interval[] {
  let ivs: Interval[] = [{ a: lo, b: hi }];
  for (const w of walls) {
    const next: Interval[] = [];
    for (const iv of ivs) {
      if (w.x1 <= iv.a || w.x0 >= iv.b) {
        next.push(iv);
        continue;
      }
      if (w.x0 > iv.a) next.push({ a: iv.a, b: w.x0 });
      if (w.x1 < iv.b) next.push({ a: w.x1, b: iv.b });
    }
    ivs = next;
  }
  return ivs.sort((p, q) => p.a - q.a);
}

/** Interval containing x, or the nearest one. */
export function intervalFor(ivs: Interval[], x: number): Interval {
  let best = ivs[0];
  let bestD = Infinity;
  for (const iv of ivs) {
    const d = x < iv.a ? iv.a - x : x > iv.b ? x - iv.b : 0;
    if (d < bestD) {
      bestD = d;
      best = iv;
    }
  }
  return best;
}

export function distanceToInterval(iv: Interval, x: number): number {
  return x < iv.a ? iv.a - x : x > iv.b ? x - iv.b : 0;
}

export function poseInSegment(start: Pose, length: number, turn: number, s: number): Pose {
  const k = turn / length;
  const h0 = start.heading;
  if (Math.abs(k) < 1e-6) {
    return { px: start.px + Math.sin(h0) * s, pz: start.pz - Math.cos(h0) * s, heading: h0 };
  }
  const h = h0 + k * s;
  return {
    px: start.px + (Math.cos(h0) - Math.cos(h)) / k,
    pz: start.pz - (Math.sin(h) - Math.sin(h0)) / k,
    heading: h,
  };
}

function shiftProp(p: PropDef, s0: number): PropDef {
  switch (p.type) {
    case 'sign':
    case 'gate':
    case 'archway':
    case 'finishArch':
    case 'scentPuff':
    case 'crosswalk':
      return { ...p, s: p.s + s0 };
    default:
      return { ...p, s0: p.s0 + s0, s1: p.s1 + s0 } as PropDef;
  }
}
