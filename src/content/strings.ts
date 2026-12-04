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
    treatsLabel: 'Flyers posted',
    metres: (m: number) => `${m} m`,
  },

  /** The dog bolts for a cat or squirrel across the street. */
  dart: {
    cue: (critter: 'cat' | 'squirrel') => (critter === 'cat' ? 'A cat across the street!' : 'A squirrel across the street!'),
    hold: 'Hold him back: steer away',
    held: 'Held back. Good dog.',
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
    treats: 'Flyers posted',
    personalBest: 'Personal best',
    newBest: 'New personal best!',
    bestTreats: 'Most flyers on this walk',
    trialSuccess: 'Milo made it to Market Square.',
    trialOwnerThanks: '“He came back happy. Milo’s yours to walk whenever you like.” — Nadia',
    trialUnlock: 'New dog available in Free Run: Milo the Beagle.',
    trialFail: 'Milo didn’t reach Market Square. The trial walk is still open. Try again.',
    introUnlock: 'The shop is open. Nadia’s trial walk is on the job board.',
    introStory:
      'Back at the old pet shop your aunt left you, the till is nearly empty and the shelves are half stocked. A note by the register says: “Nadia’s beagle needs walking.”',
    saveError: 'Your progress could not be saved. You can keep playing, but changes will be lost when you close this page.',
    retryHint: 'Press Enter to retry',
    continueHint: 'Press Enter to go back to the shop',
    backToShop: 'Back to the shop',
    heldBack: (held: number, total: number) => `Held the dog back ${held} of ${total} ${total === 1 ? 'time' : 'times'} when it bolted for a cat or squirrel.`,
    jobDone: 'Job done',
    jobFailed: 'Job not done',
    jobReasons: {
      finish: (dest: string) => `You made it to ${dest}.`,
    },
  },

  home: {
    phases: { morning: 'Morning', day: 'Daytime', afternoon: 'Late afternoon', evening: 'Evening' },
    day: (n: number) => `Day ${n}`,
    cash: (n: number) => `€${n}`,
    rep: (n: number) => `Reputation ${n}`,
    flyers: (n: number) => `${n} flyers posted`,
    next: { morning: 'Open the shop', day: 'Skip to late afternoon', afternoon: 'Close up for the night', evening: 'Sleep: next morning' },
    nextHint: {
      morning: 'Owners drop off their dogs. Pick a job from the board.',
      day: 'Up to two jobs a day. Customers come in between.',
      afternoon: 'Owners collect their dogs and pay.',
      evening: 'Your dog heads for the doghouse. A walk is still possible.',
    },
    tabs: { jobs: 'Job board', counter: 'Counter', supplier: 'Supplier', yard: 'Yard', walk: 'Evening walk', menu: 'Menu' },
    jobs: {
      heading: 'Job board',
      empty: 'No jobs left today.',
      reward: (cash: number, rep: number) => `${cash ? `€${cash}` : 'No pay'}${rep ? ` · +${rep} reputation` : ''}`,
      to: (dest: string) => `To: ${dest}`,
      levels: ['Quiet streets', 'Busy streets', 'Rush hour'] as const,
      levelHint: 'Busier streets: faster pace, more traffic and more cats. Longer route, better pay.',
      cleanTip: 'No stumbles: the client adds a tip.',
      withDog: (name: string) => `With: ${name}`,
      start: 'Take this job',
      blocked: {
        done: 'Done',
        phase: 'Jobs are taken in the morning and daytime.',
        stock: 'Out of stock: order more from the supplier.',
        dog: 'You can’t walk this dog yet.',
      },
      goal: (dest: string) => `Goal: reach ${dest}.`,
      briefingBack: 'Not now',
    },
    counter: {
      heading: 'Counter',
      empty: 'Nobody at the counter right now.',
      closed: 'The shop is closed for the night.',
      noneLeft: 'No more customers today. Flyers bring more tomorrow.',
      say: (name: string) => `${name} says:`,
      give: (item: string, n: number) => `${item} (${n})`,
      out: 'Sorry, we don’t have that',
    },
    supplier: {
      heading: 'Supplier',
      intro: 'Pay now, then pick the boxes up at Market Square (a supply run).',
      locked: (rep: number) => `Needs reputation ${rep}`,
      price: (n: number) => `€${n} each`,
      total: (n: number) => `Total: €${n}`,
      order: 'Place order',
      pending: 'Your order is waiting at Market Square. Take the supply run.',
    },
    yard: {
      heading: 'Yard',
      buy: (cost: number) => `Buy €${cost}`,
      place: (n: number) => `Place (${n})`,
      owned: 'Bought',
      help: 'Click an item in the yard to move it. R rotates. Delete puts it away. Esc cancels.',
      placing: 'Click in the yard to place it. R rotates. Esc cancels.',
      invalid: 'It doesn’t fit there.',
      daycare: 'Dogs in daycare today',
      noDogs: 'No daycare dogs today.',
      treat: 'Give a treat',
      trust: (n: number) => `Trust ${n}`,
      size: (w: number, cap: number) => `Yard ${w} m wide · room for ${cap} daycare dog${cap === 1 ? '' : 's'}`,
      condition: ['Overgrown and full of junk', 'Weeded, but still a mess', 'Clean, the fence is fixed', 'A decent lawn', 'A proper daycare lawn'],
      conditionNote: 'A tidier yard earns €1 more per daycare dog for each step.',
      tidy: (cost: number) => `Tidy up the yard (€${cost}, takes part of the day)`,
      tidyBlocked: {
        done: 'The yard is in great shape.',
        phase: 'Yard work is done in the morning and daytime.',
        cash: 'Not enough cash for bags and grass seed.',
      },
    },
    walk: {
      heading: 'Evening walk',
      body: 'Just you and a dog. No job, no clock. Flyers still count.',
    },
    menu: {
      heading: 'Menu',
      replayIntro: 'Replay the first walk',
      title: 'Title screen',
    },
    news: 'Shop news',
    views: { outside: 'Outside', shop: 'Inside the shop', yard: 'Yard' },
    viewHint: 'Click the shop or the yard to look closer. Esc steps back out.',
    lotHint: 'The overgrown lots to the right of the yard can become part of the park: buy a Fence Extension.',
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
