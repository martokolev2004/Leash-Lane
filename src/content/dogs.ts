import type { InterestKind } from '../core/types';

export type DogId = 'mixed' | 'beagle';

/**
 * A dog's movement profile plus one recognizable habit.
 * Habits are expressed through notice distance, interest weight and
 * persistence, never through special abilities.
 */
export interface DogProfile {
  id: DogId;
  /** Shown in menus ("Your dog", "Milo"). */
  name: string;
  breed: string;
  /** Short line shown in dog select. */
  habit: string;
  /** Forward pace in m/s. */
  pace: number;
  /** Max sideways speed of the dog. */
  lateralSpeed: number;
  /** How hard the dog pulls the walker (multiplies leash pull). */
  pullStrength: number;
  /** Extra lateral reach beyond leash slack the dog will try for while pulling. */
  pullReach: number;
  /** Seconds the dog keeps pulling against a resisting walker before giving up. */
  persistence: number;
  /** Seconds between the first head turn and the pull. */
  cueTime: number;
  /** Distance ahead at which the dog notices each kind of interest. */
  noticeDistance: Record<InterestKind, number>;
  /** Interest weight per kind. Below 0.5 the dog only glances. */
  interest: Record<InterestKind, number>;
  /** Chasing cats and squirrels across the street. */
  chase: {
    /** Chance (0..1) that the dog bolts for a critter it spots across the street. */
    chance: number;
    /** Seconds of holding back (tight leash, steering away) that stop a bolt. */
    hold: number;
  };
  /** Idle sideways wander amplitude (metres). */
  wander: number;
  /** Body radius for clamping against walls. */
  radius: number;
  /** Shoulder height, used for overhead clearance checks in validation. */
  height: number;
}

export const DOGS: Record<DogId, DogProfile> = {
  mixed: {
    id: 'mixed',
    name: 'Your dog',
    breed: 'Mixed breed',
    habit: 'Spots open gates, every fire hydrant and every cat. Pulls hard, but gives up quickly if you hold your line.',
    pace: 7.0,
    lateralSpeed: 3.4,
    pullStrength: 1.0,
    pullReach: 1.0,
    persistence: 0.9,
    cueTime: 0.7,
    noticeDistance: { opening: 34, scent: 16, marker: 22 },
    interest: { opening: 1.0, scent: 0.4, marker: 0.9 },
    chase: { chance: 0.9, hold: 0.4 },
    wander: 0.45,
    radius: 0.25,
    height: 0.62,
  },
  beagle: {
    id: 'beagle',
    name: 'Milo',
    breed: 'Beagle',
    habit: 'Smells a bakery across the street long before you see it, and keeps pulling toward it.',
    pace: 6.6,
    lateralSpeed: 3.0,
    pullStrength: 1.25,
    pullReach: 1.35,
    persistence: 2.4,
    cueTime: 0.5,
    noticeDistance: { opening: 22, scent: 46, marker: 18 },
    interest: { opening: 0.55, scent: 1.0, marker: 0.7 },
    chase: { chance: 0.7, hold: 0.55 },
    wander: 0.3,
    radius: 0.2,
    height: 0.42,
  },
};

export const DOG_IDS: DogId[] = ['mixed', 'beagle'];

export function isDogId(v: unknown): v is DogId {
  return typeof v === 'string' && (DOG_IDS as string[]).includes(v);
}
