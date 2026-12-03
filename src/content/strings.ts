/**
 * Every player-facing English string in the demo lives here so wording can
 * be edited without touching gameplay code.
 */
export const STRINGS = {
  title: 'Leash Lane',
  tagline: 'A dog-walking runner where the dog sets the pace.',
  subTagline: 'Hold on. He found a shortcut.',
  play: 'Play',
  continue: 'Continue',
  controls: 'Controls',
  settings: 'Settings',
  back: 'Back',
  resume: 'Resume',
  restart: 'Restart Walk',
  quitToMenu: 'Back to Walks',
  retry: 'Retry',
  freeRun: 'Free Run',
  start: 'Start',
  startWalk: 'Start Walk',
  locked: 'Locked',

  hud: {
    treatsLabel: 'Treats',
    metres: (m: number) => `${m} m`,
  },

  prompts: {
    steer: { keys: ['A', 'D'], text: 'Steer with A / D' },
    jump: { keys: ['Space'], text: 'Press Space to jump' },
    duck: { keys: ['S'], text: 'Hold S to duck' },
  },

  hub: {
    heading: 'Neighborhood',
    subheading: 'Apartment blocks, open gates and a bakery that every dog knows about.',
    treatsTotal: (n: number) => `${n} treats saved`,
    firstWalk: {
      title: 'First Walk',
      body: 'Your dog knows the way to Market Square. Mostly.',
      tutorialToggle: 'Show control prompts',
      best: (t: number) => `Best: ${t} treats`,
      completed: 'Completed',
    },
    trial: {
      title: 'Trial Walk: Milo the Beagle',
      lockedBody: 'Finish your first walk to meet Milo’s owner.',
      body: 'Nadia needs someone to walk her beagle. Earn her trust.',
      done: 'Milo is available for walks.',
    },
    free: {
      title: 'Free Run',
      body: 'Endless streets. Shortcuts open and close between runs.',
      chooseDog: 'Choose a dog',
      best: (m: number) => (m > 0 ? `Best: ${m} m` : 'No runs yet'),
      lockedDog: 'Complete Milo’s trial walk to take him on free runs.',
    },
  },

  briefing: {
    ownerName: 'Nadia',
    ownerRole: 'Milo’s owner',
    lines: ['He knows the way to the square. He’ll still try every bakery on the way.', 'Meet me at Market Square after you take him past the bakery.'],
    goal: 'Goal: reach Market Square with Milo.',
  },

  results: {
    headings: {
      finish: 'Walk Complete',
      release: 'Leash Released',
      lostGrip: 'Lost Your Grip',
      snag: 'Lost Your Grip',
      crash: 'Run Ended',
      doubleHit: 'Run Ended',
    },
    reasons: {
      finish: 'You reached Market Square together.',
      release: 'You let go of the leash and ended the walk.',
      lostGrip: 'The leash pulled too far for too long and slipped out of your hand.',
      snag: 'You and the dog went different ways around a wall, and the leash pulled free.',
      crash: (what: string) => `You ran into ${what}.`,
      doubleHit: (what: string) => `You hit ${what} before you got your balance back.`,
    },
    distance: 'Distance',
    treats: 'Treats',
    personalBest: 'Personal best',
    newBest: 'New personal best!',
    bestTreats: 'Best on this walk',
    trialSuccess: 'Milo made it to Market Square.',
    trialOwnerThanks: '“He came back happy. Milo’s yours to walk whenever you like.” — Nadia',
    trialUnlock: 'New dog available in Free Run: Milo the Beagle.',
    trialFail: 'Milo didn’t reach Market Square. The trial walk is still open. Try again.',
    introUnlock: 'New walk available: Milo’s trial walk.',
    introStory:
      'Back at the old pet shop your aunt left you, the till is nearly empty and the shelves are half stocked. A note by the register says: “Nadia’s beagle needs walking.”',
    saveError: 'Your progress could not be saved. You can keep playing, but changes will be lost when you close this page.',
    retryHint: 'Press Enter to retry',
  },

  pause: {
    heading: 'Paused',
    hint: 'Press Esc to resume',
  },

  controlsList: [
    ['A / D or Left / Right', 'Steer left or right'],
    ['Space', 'Jump'],
    ['Hold S or Down', 'Duck'],
    ['E', 'Release the leash and end the run'],
    ['Esc', 'Pause or resume'],
    ['Enter', 'Retry from the results screen'],
  ] as [string, string][],
  controlsNotes: [
    'Your dog sets the pace. Watch its head and the leash: when it turns toward an opening, it is about to pull.',
    'A tight, straight leash means the dog is pulling. If the leash starts trembling, steer back toward the dog or you will lose your grip.',
  ],

  settingsScreen: {
    sound: 'Sound',
    reducedMotion: 'Reduce motion (less camera shake)',
    on: 'On',
    off: 'Off',
    reset: 'Reset progress',
    resetConfirm: 'Reset all treats, unlocks and personal bests? This cannot be undone.',
    resetDone: 'Progress reset.',
  },

  dogNames: {
    mixed: 'Your dog',
    beagle: 'Milo',
  },

  errors: {
    webgl: 'Leash Lane needs WebGL to run. Try a recent version of Chrome, Firefox or Edge, and make sure hardware acceleration is turned on.',
    generic: 'Something went wrong while starting the game. Please reload the page.',
    storageLoad: 'Saved progress could not be read, so a fresh save was started.',
  },
} as const;
