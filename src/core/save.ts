import { DOG_IDS, isDogId, type DogId } from '../content/dogs';
import { generateJobs, newBusiness, validateBusiness, type BusinessState } from './business';

export const SAVE_KEY = 'leash-lane.save';
/** v2 added the pet shop and yard (business). v1 saves are migrated. */
export const SAVE_VERSION = 2;

export type MissionId = 'first_walk' | 'beagle_trial';
export const MISSION_IDS: MissionId[] = ['first_walk', 'beagle_trial'];

export interface MissionRecord {
  attempts: number;
  completed: boolean;
  bestTreats: number;
}

export interface FreeRunRecord {
  distance: number;
  treats: number;
}

export interface SaveData {
  version: number;
  totalTreats: number;
  /** The first walk has been played at least once (unlocks the beagle trial). */
  introPlayed: boolean;
  /** Tutorial prompts have been seen. */
  tutorialSeen: boolean;
  unlockedDogs: DogId[];
  missions: Record<MissionId, MissionRecord>;
  /** Keyed by `${mapId}:${dogId}`. */
  freeRunBests: Record<string, FreeRunRecord>;
  /** Monotonic run counter, also used to commit each run exactly once. */
  runCounter: number;
  lastCommittedRun: number;
  settings: { sound: boolean; reducedMotion: boolean };
  /** The pet shop, yard and day. Created after the first walk. */
  business: BusinessState | null;
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    totalTreats: 0,
    introPlayed: false,
    tutorialSeen: false,
    unlockedDogs: ['mixed'],
    missions: {
      first_walk: { attempts: 0, completed: false, bestTreats: 0 },
      beagle_trial: { attempts: 0, completed: false, bestTreats: 0 },
    },
    freeRunBests: {},
    runCounter: 0,
    lastCommittedRun: 0,
    settings: {
      sound: true,
      reducedMotion: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    },
    business: null,
  };
}

const int = (v: unknown, max = 1e9): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? Math.floor(v) : null;

/**
 * Validate an unknown parsed value into SaveData. Unknown or malformed fields
 * fall back to defaults; the result is always a complete, safe record.
 */
export function validateSave(raw: unknown): { data: SaveData; repaired: boolean } {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return { data: d, repaired: raw !== null && raw !== undefined };
  const r = raw as Record<string, unknown>;
  let repaired = false;
  const take = <T>(value: T | null, fallback: T): T => {
    if (value === null) {
      repaired = true;
      return fallback;
    }
    return value;
  };
  // v1 is migrated silently; anything else unexpected is reported.
  if (r.version !== SAVE_VERSION && r.version !== 1) repaired = true;

  d.totalTreats = take(int(r.totalTreats), 0);
  d.introPlayed = r.introPlayed === true;
  d.tutorialSeen = r.tutorialSeen === true;
  if (Array.isArray(r.unlockedDogs)) {
    const dogs = r.unlockedDogs.filter(isDogId);
    if (dogs.length !== r.unlockedDogs.length) repaired = true;
    d.unlockedDogs = DOG_IDS.filter((id) => id === 'mixed' || dogs.includes(id));
  } else repaired = true;

  const missions = (r.missions && typeof r.missions === 'object' ? r.missions : {}) as Record<string, unknown>;
  for (const id of MISSION_IDS) {
    const m = missions[id] as Record<string, unknown> | undefined;
    if (!m || typeof m !== 'object') {
      repaired = true;
      continue;
    }
    d.missions[id] = {
      attempts: take(int(m.attempts), 0),
      completed: m.completed === true,
      bestTreats: take(int(m.bestTreats), 0),
    };
  }
  // The beagle unlock is earned by the trial; keep the two consistent.
  if (d.missions.beagle_trial.completed && !d.unlockedDogs.includes('beagle')) d.unlockedDogs.push('beagle');

  if (r.freeRunBests && typeof r.freeRunBests === 'object') {
    for (const [key, val] of Object.entries(r.freeRunBests as Record<string, unknown>)) {
      const [map, dog] = key.split(':');
      const v = val as Record<string, unknown>;
      if (map !== 'neighborhood' || !isDogId(dog) || !v || typeof v !== 'object') {
        repaired = true;
        continue;
      }
      const distance = int(v.distance, 1e7);
      const treats = int(v.treats, 1e7);
      if (distance === null || treats === null) {
        repaired = true;
        continue;
      }
      d.freeRunBests[key] = { distance, treats };
    }
  }
  d.runCounter = take(int(r.runCounter), 0);
  d.lastCommittedRun = Math.min(take(int(r.lastCommittedRun), 0), d.runCounter);
  const s = (r.settings && typeof r.settings === 'object' ? r.settings : {}) as Record<string, unknown>;
  if (typeof s.sound === 'boolean') d.settings.sound = s.sound;
  if (typeof s.reducedMotion === 'boolean') d.settings.reducedMotion = s.reducedMotion;
  d.business = validateBusiness(r.business);
  if (r.business !== undefined && r.business !== null && !d.business) repaired = true;
  // v1 players who already played the first walk get a shop straight away.
  if (!d.business && d.introPlayed) {
    d.business = newBusiness((d.runCounter * 2654435761) >>> 0);
    d.business.phase = 'day';
    d.business.trialDone = d.missions.beagle_trial.completed;
    d.business.jobs = generateJobs(d.business);
  }
  return { data: d, repaired };
}

export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/** Loads and stores progression. Storage failures never stop play. */
export class SaveStore {
  data: SaveData;
  /** Set when the last write failed; the UI shows an English notice. */
  writeFailed = false;
  loadRepaired = false;

  constructor(private readonly storage: StorageLike | null) {
    this.data = defaultSave();
    if (!storage) {
      this.writeFailed = true;
      return;
    }
    try {
      const text = storage.getItem(SAVE_KEY);
      if (text) {
        const { data, repaired } = validateSave(JSON.parse(text));
        this.data = data;
        this.loadRepaired = repaired;
      }
    } catch {
      this.loadRepaired = true;
    }
  }

  write(): boolean {
    if (!this.storage) return false;
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.data));
      this.writeFailed = false;
      return true;
    } catch {
      this.writeFailed = true;
      return false;
    }
  }

  reset(): void {
    const settings = this.data.settings;
    this.data = defaultSave();
    this.data.settings = settings;
    try {
      this.storage?.removeItem(SAVE_KEY);
    } catch {
      /* ignored */
    }
    this.write();
  }
}

export function safeLocalStorage(): StorageLike | null {
  try {
    const s = window.localStorage;
    const probe = '__leash_lane_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}
