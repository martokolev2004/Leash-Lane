import type { DogId } from '../content/dogs';
import type { MissionId, SaveStore } from './save';
import type { EndReason, RunMode } from './sim';

export interface RunInfo {
  /** Unique run number from SaveStore.beginRun(). */
  runId: number;
  mode: RunMode;
  dog: DogId;
  map: 'neighborhood';
  layoutId: string;
  seed: number;
}

export interface RunOutcome {
  reason: EndReason;
  label?: string;
  distance: number;
  treats: number;
}

/** What the results screen shows. Produced exactly once per run. */
export interface RunResult {
  info: RunInfo;
  outcome: RunOutcome;
  missionId: MissionId | null;
  missionSuccess: boolean | null;
  /** Free Run: best distance for this map+dog after the run. */
  bestDistance: number;
  newBest: boolean;
  /** Missions: best treat count on this walk. */
  bestTreats: number;
  unlockedDog: DogId | null;
  unlockedTrial: boolean;
  firstIntro: boolean;
  saved: boolean;
  /** False if this run had already been committed (no rewards granted again). */
  committed: boolean;
}

export function missionFor(mode: RunMode): MissionId | null {
  return mode === 'intro' ? 'first_walk' : mode === 'trial' ? 'beagle_trial' : null;
}

/** Reserve a run id before the run starts. Not written to storage until the run is committed. */
export function beginRun(store: SaveStore): number {
  store.data.runCounter += 1;
  return store.data.runCounter;
}

/**
 * The single place that converts an attempt into saved progress.
 * Calling it twice for the same run grants nothing the second time.
 */
export function commitRun(store: SaveStore, info: RunInfo, outcome: RunOutcome): RunResult {
  const d = store.data;
  const missionId = missionFor(info.mode);
  const already = info.runId <= d.lastCommittedRun;
  const key = `${info.map}:${info.dog}`;
  const result: RunResult = {
    info,
    outcome,
    missionId,
    missionSuccess: missionId ? outcome.reason === 'finish' : null,
    bestDistance: d.freeRunBests[key]?.distance ?? 0,
    newBest: false,
    bestTreats: missionId ? d.missions[missionId].bestTreats : 0,
    unlockedDog: null,
    unlockedTrial: false,
    firstIntro: false,
    saved: !store.writeFailed,
    committed: false,
  };
  if (already) return result;

  d.lastCommittedRun = info.runId;
  // Treats are kept on every end reason.
  d.totalTreats += outcome.treats;

  if (info.mode === 'free') {
    const prev = d.freeRunBests[key];
    if (!prev || outcome.distance > prev.distance) {
      result.newBest = outcome.distance > 0;
      d.freeRunBests[key] = { distance: outcome.distance, treats: outcome.treats };
    }
    result.bestDistance = d.freeRunBests[key].distance;
  } else if (missionId) {
    const m = d.missions[missionId];
    m.attempts += 1;
    if (outcome.treats > m.bestTreats) m.bestTreats = outcome.treats;
    result.bestTreats = m.bestTreats;
    if (outcome.reason === 'finish') m.completed = true;
  }

  if (info.mode === 'intro') {
    result.firstIntro = !d.introPlayed;
    if (!d.introPlayed) {
      d.introPlayed = true;
      result.unlockedTrial = true;
    }
    d.tutorialSeen = true;
  }

  // Mission rewards only when the stated objective is satisfied.
  if (info.mode === 'trial' && outcome.reason === 'finish' && !d.unlockedDogs.includes('beagle')) {
    d.unlockedDogs.push('beagle');
    result.unlockedDog = 'beagle';
  }

  result.committed = true;
  result.saved = store.write();
  return result;
}
