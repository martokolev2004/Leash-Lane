/** Shared route and gameplay types. All positions are in route space (s, x, y). */

/** opening = gate or lane, scent = food, marker = hydrant/tree/post a dog must sniff. */
export type InterestKind = 'opening' | 'scent' | 'marker';

export type ObstacleKind =
  | 'crate'
  | 'barrier'
  | 'lowFence'
  | 'bar'
  | 'scaffold'
  | 'gateBar'
  | 'awning'
  | 'branch'
  | 'planter'
  | 'bin'
  | 'bench'
  | 'cafeTable'
  | 'stall'
  | 'car'
  | 'van'
  | 'hydrant'
  | 'tree'
  | 'lamp';

/** low = jump over, overhead = duck under, block = steer around. */
export type ObstacleClass = 'low' | 'overhead' | 'block';

export type WallKind = 'courtyardWall' | 'gatePost' | 'kiosk' | 'hedge' | 'shopWall' | 'building';

export interface WallDef {
  s0: number;
  s1: number;
  x0: number;
  x1: number;
  kind: WallKind;
  height?: number;
}

export interface ObstacleDef {
  kind: ObstacleKind;
  s: number;
  x: number;
  /** Width override (lateral). */
  w?: number;
  /** Depth override (along route). */
  d?: number;
}

export interface TreatDef {
  s: number;
  x: number;
  y?: number;
}

export interface InterestDef {
  kind: InterestKind;
  /** Where the opening or scent source begins along the route. */
  s: number;
  /** Lateral position the dog wants to reach. */
  x: number;
  strength: number;
  /** Debug label, e.g. "green gate". */
  label: string;
}

export type PromptKey = 'steer' | 'jump' | 'duck';

export interface PromptDef {
  s: number;
  key: PromptKey;
}

/** Decoration hints for the renderer. They never affect gameplay. */
export type PropDef =
  | { type: 'sign'; s: number; x: number; text: string; side: 'left' | 'right' | 'over'; color?: string }
  | { type: 'gate'; s: number; x0: number; x1: number }
  | { type: 'archway'; s: number; x0: number; x1: number }
  | { type: 'finishArch'; s: number; text: string }
  | { type: 'courtyard'; s0: number; s1: number; x0: number; x1: number }
  | { type: 'lane'; s0: number; s1: number; x0: number; x1: number; surface: 'cobble' | 'path' | 'grass' }
  | { type: 'storefront'; s0: number; s1: number; side: 'left' | 'right'; text: string; color: string }
  | { type: 'trees'; s0: number; s1: number; side: 'left' | 'right' }
  | { type: 'noBuildings'; s0: number; s1: number; side: 'left' | 'right' }
  | { type: 'marketStalls'; s0: number; s1: number }
  | { type: 'scentPuff'; s: number; x: number }
  | { type: 'crosswalk'; s: number };

/** A stretch of building line that is open (courtyard recess, park). */
export interface OpeningDef {
  side: 'left' | 'right';
  s0: number;
  s1: number;
}

export interface SegmentData {
  /** Template id, e.g. "green_gate". */
  id: string;
  /** Player-facing place name used in debug and in the design doc. */
  name: string;
  length: number;
  /** Total heading change across the segment in radians (positive = right). */
  turn: number;
  walls: WallDef[];
  obstacles: ObstacleDef[];
  treats: TreatDef[];
  interests: InterestDef[];
  prompts: PromptDef[];
  props: PropDef[];
  /** Building-line gaps; everywhere else x beyond the building line is solid. */
  openings: OpeningDef[];
  /** 0..1 oncoming traffic density (0 = no moving cars). */
  traffic: number;
  /** 0..1 pedestrian density on the sidewalks. */
  pedestrians: number;
  /** Local s of the finish line, if this segment ends the walk. */
  finish?: number;
}

export interface SegmentVariant {
  mirror: boolean;
  /** Whether the segment's optional shortcut is open on this attempt. */
  shortcutOpen: boolean;
  tutorial: boolean;
  /** 0..1, used by Free Run to add obstacles. */
  difficulty: number;
  /** Seeded random value source for small variations. */
  rand: () => number;
  /** Moving cars and pedestrians (tests can turn them off). */
  life: boolean;
  /** Text on the finish banner (job destination). */
  finishText?: string;
}

export interface SegmentTemplate {
  id: string;
  name: string;
  build(v: SegmentVariant): SegmentData;
}
