import { makeRng } from '../core/rng';
import type { SegmentData } from '../core/types';
import { buildSegment } from './segments';

/** One entry in a fixed layout. */
export interface LayoutStep {
  segment: string;
  mirror?: boolean;
  shortcutOpen?: boolean;
  /** Only takes effect when the run has tutorial prompts enabled. */
  tutorial?: boolean;
}

export interface FixedLayout {
  id: string;
  steps: LayoutStep[];
}

/**
 * Fixed layouts for the first walk. Attempts rotate through them so a retry
 * shows a validated variation. Layout A is always used for the tutorial.
 */
export const INTRO_LAYOUTS: FixedLayout[] = [
  {
    id: 'intro-A',
    steps: [
      { segment: 'apartment_street', tutorial: true },
      { segment: 'crates', tutorial: true },
      { segment: 'scaffold', tutorial: true },
      { segment: 'green_gate' },
      { segment: 'cafe_turn' },
      { segment: 'market_finish' },
    ],
  },
  {
    id: 'intro-B',
    steps: [
      { segment: 'apartment_street' },
      { segment: 'park_edge' },
      { segment: 'crates' },
      { segment: 'bakery_corner', mirror: true },
      { segment: 'cafe_turn', mirror: true },
      { segment: 'market_finish' },
    ],
  },
  {
    id: 'intro-C',
    steps: [
      { segment: 'apartment_street' },
      { segment: 'scaffold' },
      { segment: 'green_gate' },
      { segment: 'quiet_straight' },
      { segment: 'park_edge' },
      { segment: 'market_finish' },
    ],
  },
];

/** Milo's trial: the bakery across the street, then the green gate, to Market Square. */
export const TRIAL_LAYOUT: FixedLayout = {
  id: 'trial-milo',
  steps: [
    { segment: 'apartment_street' },
    { segment: 'bakery_corner' },
    { segment: 'crates' },
    { segment: 'green_gate' },
    { segment: 'cafe_turn', mirror: true },
    { segment: 'market_finish' },
  ],
};

/** Free Run draws compatible segments from this pool after the opening street. */
export const FREE_RUN_POOL: { segment: string; weight: number; canMirror: boolean; hasShortcut: boolean }[] = [
  { segment: 'green_gate', weight: 3, canMirror: true, hasShortcut: true },
  { segment: 'bakery_corner', weight: 3, canMirror: true, hasShortcut: false },
  { segment: 'park_edge', weight: 2, canMirror: true, hasShortcut: false },
  { segment: 'crates', weight: 2, canMirror: true, hasShortcut: false },
  { segment: 'scaffold', weight: 1.5, canMirror: true, hasShortcut: false },
  { segment: 'cafe_turn', weight: 2, canMirror: true, hasShortcut: false },
  { segment: 'quiet_straight', weight: 1.5, canMirror: true, hasShortcut: false },
  { segment: 'market_pass', weight: 1, canMirror: false, hasShortcut: false },
];

/** A source of segments for a route. Returns null when the route is complete. */
export type SegmentSource = (index: number) => SegmentData | null;

export function fixedLayoutSource(layout: FixedLayout, seed: number, tutorial: boolean, life = true): SegmentSource {
  const rand = makeRng(seed);
  return (index) => {
    const step = layout.steps[index];
    if (!step) return null;
    return buildSegment(step.segment, {
      mirror: !!step.mirror,
      shortcutOpen: step.shortcutOpen ?? true,
      tutorial: tutorial && !!step.tutorial,
      difficulty: 0,
      rand,
      life,
    });
  };
}

/**
 * Endless Free Run source. The first segment is always the familiar
 * apartment street; after that segments are drawn by weight, never repeating
 * the previous one. Shortcuts are open most of the time so a missed one comes back soon.
 */
export function freeRunSource(seed: number, life = true): SegmentSource {
  const rand = makeRng(seed);
  let last = 'apartment_street';
  return (index) => {
    if (index === 0) {
      return buildSegment('apartment_street', { mirror: false, shortcutOpen: true, tutorial: false, difficulty: 0, rand, life });
    }
    const options = FREE_RUN_POOL.filter((p) => p.segment !== last);
    const total = options.reduce((a, p) => a + p.weight, 0);
    let r = rand() * total;
    let pick = options[0];
    for (const p of options) {
      r -= p.weight;
      if (r <= 0) {
        pick = p;
        break;
      }
    }
    last = pick.segment;
    const difficulty = Math.min(1, index / 12);
    return buildSegment(pick.segment, {
      mirror: pick.canMirror && rand() < 0.5,
      shortcutOpen: !pick.hasShortcut || rand() < 0.75,
      tutorial: false,
      difficulty,
      rand,
      life,
    });
  };
}
