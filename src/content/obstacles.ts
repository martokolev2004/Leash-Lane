import type { ObstacleClass, ObstacleKind } from '../core/types';

export interface ObstacleSpec {
  cls: ObstacleClass;
  /** Default lateral width. */
  w: number;
  /** Default depth along the route. */
  d: number;
  /** low/block: top height. overhead: bottom (clearance) height. */
  h: number;
  /** light = stumble and keep the leash, heavy = run ends. */
  severity: 'light' | 'heavy';
  /** English noun used in result messages. */
  label: string;
  /** The dog walks around it rather than hopping over (hydrants). */
  dogAvoids?: boolean;
}

/**
 * Visible shapes in src/render/obstacleModels.ts are built from these same
 * numbers so the silhouette always matches the collision volume.
 */
export const OBSTACLES: Record<ObstacleKind, ObstacleSpec> = {
  crate: { cls: 'low', w: 1.6, d: 0.7, h: 0.5, severity: 'light', label: 'a stack of crates' },
  barrier: { cls: 'low', w: 1.8, d: 0.4, h: 0.55, severity: 'light', label: 'a road barrier' },
  lowFence: { cls: 'low', w: 4, d: 0.3, h: 0.55, severity: 'light', label: 'a low fence' },
  bar: { cls: 'overhead', w: 3, d: 0.3, h: 1.3, severity: 'light', label: 'a low bar' },
  scaffold: { cls: 'overhead', w: 12, d: 0.5, h: 1.3, severity: 'light', label: 'the scaffolding' },
  gateBar: { cls: 'overhead', w: 3, d: 0.4, h: 1.32, severity: 'light', label: 'the gate bar' },
  awning: { cls: 'overhead', w: 4, d: 1.0, h: 1.32, severity: 'light', label: 'the bakery awning' },
  branch: { cls: 'overhead', w: 4, d: 0.6, h: 1.3, severity: 'light', label: 'a low branch' },
  planter: { cls: 'block', w: 1.4, d: 1.4, h: 1.05, severity: 'light', label: 'a planter' },
  bin: { cls: 'block', w: 1.3, d: 1.0, h: 1.25, severity: 'light', label: 'a bin' },
  bench: { cls: 'block', w: 1.9, d: 0.7, h: 1.05, severity: 'light', label: 'a bench' },
  cafeTable: { cls: 'block', w: 1.3, d: 1.3, h: 1.05, severity: 'light', label: 'a café table' },
  stall: { cls: 'block', w: 2.6, d: 2.0, h: 2.2, severity: 'light', label: 'a market stall' },
  car: { cls: 'block', w: 1.9, d: 4.2, h: 1.45, severity: 'heavy', label: 'a parked car' },
  van: { cls: 'block', w: 2.1, d: 5.0, h: 2.2, severity: 'heavy', label: 'a delivery van' },
  hydrant: { cls: 'low', w: 0.45, d: 0.45, h: 0.62, severity: 'light', label: 'a fire hydrant', dogAvoids: true },
  tree: { cls: 'block', w: 1.0, d: 1.0, h: 3.0, severity: 'light', label: 'a tree' },
  lamp: { cls: 'block', w: 0.35, d: 0.35, h: 4.5, severity: 'light', label: 'a lamp post' },
};
