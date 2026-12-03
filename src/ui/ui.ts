import { DOGS, type DogId } from '../content/dogs';
import { STRINGS as S } from '../content/strings';
import type { RunResult } from '../core/progression';
import type { SaveData } from '../core/save';
import type { PromptKey } from '../core/types';
import { h, keycap } from './dom';

export interface UiActions {
  play(): void;
  startIntro(tutorial: boolean): void;
  openBriefing(): void;
  startTrial(): void;
  startFree(dog: DogId): void;
  retry(): void;
  resultsFreeRun(): void;
  toHub(): void;
  toTitle(): void;
  resume(): void;
  restart(): void;
  showControls(back: () => void): void;
  showSettings(back: () => void): void;
  setSound(on: boolean): void;
  setReducedMotion(on: boolean): void;
  resetProgress(): void;
}

/** All DOM overlays: HUD, prompts and menu screens. */
export class Ui {
  private readonly screen: HTMLElement;
  private readonly hud: HTMLElement;
  private readonly treatsEl: HTMLElement;
  private readonly metresEl: HTMLElement;
  private readonly promptEl: HTMLElement;
  private readonly vignette: HTMLElement;
  private readonly toastEl: HTMLElement;
  readonly debugEl: HTMLElement;
  private promptTimer = 0;
  private toastTimer = 0;
  private selectedDog: DogId = 'mixed';
  private tutorialChoice: boolean | null = null;

  constructor(
    root: HTMLElement,
    private readonly actions: UiActions,
  ) {
    this.treatsEl = h('span', { class: 'hud-value', id: 'hud-treats' }, '0');
    this.metresEl = h('span', { class: 'hud-value', id: 'hud-metres' }, '0 m');
    this.hud = h(
      'div',
      { class: 'hud', id: 'hud', hidden: true, 'aria-live': 'off' },
      h('div', { class: 'hud-item' }, h('span', { class: 'bone', 'aria-hidden': 'true' }), h('span', { class: 'sr-only' }, S.hud.treatsLabel + ': '), this.treatsEl),
      h('div', { class: 'hud-item' }, this.metresEl),
    );
    this.promptEl = h('div', { class: 'prompt', id: 'prompt', role: 'status', 'aria-live': 'polite' });
    this.vignette = h('div', { class: 'vignette', 'aria-hidden': 'true' });
    this.screen = h('div', { class: 'screen', id: 'screen' });
    this.toastEl = h('div', { class: 'toast', role: 'alert', hidden: true });
    this.debugEl = h('pre', { class: 'debug', hidden: true });
    root.append(this.vignette, this.hud, this.promptEl, this.screen, this.toastEl, this.debugEl);
    this.screen.addEventListener('keydown', (e) => this.arrowNav(e));
  }

  // ---------------------------------------------------------------- HUD

  showHud(on: boolean): void {
    this.hud.hidden = !on;
    if (!on) {
      this.promptEl.classList.remove('show');
      this.vignette.classList.remove('warn');
    }
  }

  setHud(treats: number, metres: number): void {
    const t = String(treats);
    if (this.treatsEl.textContent !== t) {
      this.treatsEl.textContent = t;
      this.treatsEl.classList.remove('pop');
      void this.treatsEl.offsetWidth;
      this.treatsEl.classList.add('pop');
    }
    this.metresEl.textContent = S.hud.metres(metres);
  }

  setWarning(on: boolean): void {
    this.vignette.classList.toggle('warn', on);
  }

  showPrompt(key: PromptKey, duration: number): void {
    const p = S.prompts[key];
    this.promptEl.replaceChildren(h('div', { class: 'prompt-keys' }, ...p.keys.map(keycap)), h('div', { class: 'prompt-text' }, p.text));
    this.promptEl.classList.add('show');
    window.clearTimeout(this.promptTimer);
    this.promptTimer = window.setTimeout(() => this.promptEl.classList.remove('show'), duration * 1000);
  }

  toast(text: string, seconds = 6): void {
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toastEl.hidden = true), seconds * 1000);
  }

  // ---------------------------------------------------------------- screens

  clear(): void {
    this.screen.replaceChildren();
    this.screen.className = 'screen';
  }

  private mount(panel: HTMLElement, cls = ''): void {
    this.screen.className = `screen open ${cls}`;
    this.screen.replaceChildren(panel);
    const first = panel.querySelector<HTMLElement>('[data-autofocus]:not([disabled])') ?? panel.querySelector<HTMLElement>('button:not([disabled])');
    first?.focus({ preventScroll: true });
  }

  /** Up/Down arrows move between buttons on menu screens. */
  private arrowNav(e: KeyboardEvent): void {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...this.screen.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
    next.focus();
    e.preventDefault();
  }

  private button(label: string, onClick: () => void, opts: { primary?: boolean; autofocus?: boolean; disabled?: boolean; id?: string } = {}): HTMLButtonElement {
    return h(
      'button',
      {
        class: `btn${opts.primary ? ' primary' : ''}`,
        type: 'button',
        id: opts.id,
        'data-autofocus': opts.autofocus,
        disabled: opts.disabled,
        onClick: () => onClick(),
      },
      label,
    );
  }

  title(save: SaveData): void {
    const panel = h(
      'div',
      { class: 'panel title-panel' },
      h('h1', { class: 'logo' }, S.title),
      h('p', { class: 'tagline' }, S.tagline),
      h('p', { class: 'subtagline' }, S.subTagline),
      h(
        'div',
        { class: 'menu' },
        this.button(save.introPlayed ? S.continue : S.play, () => this.actions.play(), { primary: true, autofocus: true, id: 'btn-play' }),
        this.button(S.controls, () => this.actions.showControls(() => this.title(save))),
        this.button(S.settings, () => this.actions.showSettings(() => this.title(save))),
      ),
    );
    this.mount(panel, 'title');
  }

  hub(save: SaveData): void {
    const tutorial = this.tutorialChoice ?? !save.tutorialSeen;
    const first = save.missions.first_walk;
    const trial = save.missions.beagle_trial;
    if (!save.unlockedDogs.includes(this.selectedDog)) this.selectedDog = 'mixed';

    const tutorialBox = h('input', {
      type: 'checkbox',
      id: 'tutorial-toggle',
      checked: tutorial,
      onChange: (e: Event) => (this.tutorialChoice = (e.target as HTMLInputElement).checked),
    });

    const introCard = h(
      'section',
      { class: 'card' },
      h('h3', {}, S.hub.firstWalk.title),
      h('p', {}, S.hub.firstWalk.body),
      h('p', { class: 'meta' }, first.completed ? `${S.hub.firstWalk.completed} · ${S.hub.firstWalk.best(first.bestTreats)}` : first.attempts ? S.hub.firstWalk.best(first.bestTreats) : ''),
      h('label', { class: 'check' }, tutorialBox, ' ', S.hub.firstWalk.tutorialToggle),
      this.button(S.start, () => this.actions.startIntro(tutorialBox.checked), { id: 'btn-intro' }),
    );

    const trialCard = h(
      'section',
      { class: `card${save.introPlayed ? '' : ' locked'}` },
      h('h3', {}, S.hub.trial.title),
      h('p', {}, save.introPlayed ? S.hub.trial.body : S.hub.trial.lockedBody),
      h('p', { class: 'meta' }, trial.completed ? `✓ ${S.hub.trial.done}` : ''),
      this.button(save.introPlayed ? S.start : S.locked, () => this.actions.openBriefing(), {
        disabled: !save.introPlayed,
        primary: save.introPlayed && !trial.completed,
        autofocus: save.introPlayed && !trial.completed,
        id: 'btn-trial',
      }),
    );

    const dogButtons = (['mixed', 'beagle'] as DogId[]).map((id) => {
      const unlocked = save.unlockedDogs.includes(id);
      const best = save.freeRunBests[`neighborhood:${id}`]?.distance ?? 0;
      const btn = h(
        'button',
        {
          type: 'button',
          class: `dog-choice${this.selectedDog === id ? ' selected' : ''}`,
          'aria-pressed': String(this.selectedDog === id),
          disabled: !unlocked,
          id: `dog-${id}`,
          onClick: () => {
            this.selectedDog = id;
            this.hub(save);
            document.getElementById(`dog-${id}`)?.focus();
          },
        },
        h('span', { class: `dog-icon ${id}`, 'aria-hidden': 'true' }),
        h('strong', {}, S.dogNames[id]),
        h('span', { class: 'dog-breed' }, DOGS[id].breed),
        h('span', { class: 'dog-habit' }, unlocked ? DOGS[id].habit : S.hub.free.lockedDog),
        h('span', { class: 'meta' }, unlocked ? S.hub.free.best(best) : S.locked),
      );
      return btn;
    });

    const freeCard = h(
      'section',
      { class: 'card wide' },
      h('h3', {}, S.hub.free.title),
      h('p', {}, S.hub.free.body),
      h('div', { class: 'dog-row', role: 'group', 'aria-label': S.hub.free.chooseDog }, ...dogButtons),
      this.button(`${S.freeRun}: ${S.dogNames[this.selectedDog]}`, () => this.actions.startFree(this.selectedDog), {
        primary: trial.completed,
        autofocus: trial.completed,
        id: 'btn-free',
      }),
    );

    const panel = h(
      'div',
      { class: 'panel hub-panel' },
      h('header', { class: 'hub-head' }, h('h2', {}, S.hub.heading), h('p', {}, S.hub.subheading), h('p', { class: 'treat-total' }, h('span', { class: 'bone' }), ' ', S.hub.treatsTotal(save.totalTreats))),
      h('div', { class: 'cards' }, introCard, trialCard, freeCard),
      h(
        'div',
        { class: 'menu row' },
        this.button(S.controls, () => this.actions.showControls(() => this.hub(save))),
        this.button(S.settings, () => this.actions.showSettings(() => this.hub(save))),
        this.button(S.back, () => this.actions.toTitle()),
      ),
    );
    this.mount(panel, 'hub');
  }

  briefing(): void {
    const B = S.briefing;
    const panel = h(
      'div',
      { class: 'panel briefing-panel' },
      h(
        'div',
        { class: 'owner' },
        h('div', { class: 'portrait', 'aria-hidden': 'true' }, h('span', { class: 'dog-icon beagle' })),
        h('div', {}, h('h2', {}, B.ownerName), h('p', { class: 'meta' }, B.ownerRole)),
      ),
      ...B.lines.map((l) => h('blockquote', {}, `“${l}”`)),
      h('p', { class: 'goal' }, B.goal),
      h('div', { class: 'menu row' }, this.button(S.startWalk, () => this.actions.startTrial(), { primary: true, autofocus: true, id: 'btn-start-trial' }), this.button(S.back, () => this.actions.toHub())),
    );
    this.mount(panel, 'briefing');
  }

  pause(): void {
    const panel = h(
      'div',
      { class: 'panel pause-panel' },
      h('h2', {}, S.pause.heading),
      h('p', { class: 'meta' }, S.pause.hint),
      h(
        'div',
        { class: 'menu' },
        this.button(S.resume, () => this.actions.resume(), { primary: true, autofocus: true, id: 'btn-resume' }),
        this.button(S.restart, () => this.actions.restart()),
        this.button(S.quitToMenu, () => this.actions.toHub()),
      ),
      this.controlsTable(),
    );
    this.mount(panel, 'pause');
  }

  private controlsTable(): HTMLElement {
    return h(
      'div',
      { class: 'controls' },
      h('table', {}, h('tbody', {}, ...S.controlsList.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v))))),
      ...S.controlsNotes.map((n) => h('p', { class: 'note' }, n)),
    );
  }

  controls(back: () => void): void {
    const panel = h('div', { class: 'panel' }, h('h2', {}, S.controls), this.controlsTable(), h('div', { class: 'menu' }, this.button(S.back, back, { autofocus: true })));
    this.mount(panel);
  }

  settings(save: SaveData, back: () => void): void {
    const sound = h('input', { type: 'checkbox', id: 'set-sound', checked: save.settings.sound, onChange: (e: Event) => this.actions.setSound((e.target as HTMLInputElement).checked) });
    const motion = h('input', {
      type: 'checkbox',
      id: 'set-motion',
      checked: save.settings.reducedMotion,
      onChange: (e: Event) => this.actions.setReducedMotion((e.target as HTMLInputElement).checked),
    });
    const panel = h(
      'div',
      { class: 'panel' },
      h('h2', {}, S.settings),
      h('label', { class: 'check' }, sound, ' ', S.settingsScreen.sound),
      h('label', { class: 'check' }, motion, ' ', S.settingsScreen.reducedMotion),
      h(
        'div',
        { class: 'menu' },
        this.button(S.settingsScreen.reset, () => {
          if (window.confirm(S.settingsScreen.resetConfirm)) {
            this.actions.resetProgress();
            this.tutorialChoice = null;
            this.toast(S.settingsScreen.resetDone, 3);
          }
        }),
        this.button(S.back, back, { autofocus: true }),
      ),
    );
    this.mount(panel);
  }

  results(r: RunResult, saveFailed: boolean): void {
    const R = S.results;
    const reason = r.outcome.reason;
    const what = r.outcome.label ?? 'something';
    const reasonText =
      reason === 'crash' ? R.reasons.crash(what) : reason === 'doubleHit' ? R.reasons.doubleHit(what) : R.reasons[reason as 'finish' | 'release' | 'lostGrip' | 'snag'];
    const isFree = r.info.mode === 'free';
    const stats = h(
      'dl',
      { class: 'stats' },
      h('div', {}, h('dt', {}, R.distance), h('dd', { id: 'res-distance' }, `${r.outcome.distance} m`)),
      h('div', {}, h('dt', {}, R.treats), h('dd', { id: 'res-treats' }, String(r.outcome.treats))),
      isFree
        ? h('div', {}, h('dt', {}, R.personalBest), h('dd', { id: 'res-best' }, `${r.bestDistance} m`))
        : h('div', {}, h('dt', {}, R.bestTreats), h('dd', { id: 'res-best' }, String(r.bestTreats))),
    );
    const notes: HTMLElement[] = [];
    if (r.newBest) notes.push(h('p', { class: 'note good' }, R.newBest));
    if (r.info.mode === 'trial') {
      if (r.missionSuccess) {
        notes.push(h('p', { class: 'note good' }, R.trialSuccess), h('blockquote', {}, R.trialOwnerThanks));
        if (r.unlockedDog) notes.push(h('p', { class: 'note unlock', id: 'res-unlock' }, R.trialUnlock));
      } else notes.push(h('p', { class: 'note bad' }, R.trialFail));
    }
    if (r.unlockedTrial) {
      notes.push(h('p', { class: 'note story' }, R.introStory));
      notes.push(h('p', { class: 'note unlock', id: 'res-unlock' }, R.introUnlock));
    }
    if (saveFailed) notes.push(h('p', { class: 'note bad' }, R.saveError));

    const buttons = [
      this.button(S.retry, () => this.actions.retry(), { primary: true, autofocus: true, id: 'btn-retry', disabled: true }),
      this.button(S.freeRun, () => this.actions.resultsFreeRun(), { id: 'btn-results-free', disabled: true }),
      this.button(S.back, () => this.actions.toHub(), { id: 'btn-results-back', disabled: true }),
    ];
    const panel = h(
      'div',
      { class: `panel results-panel ${r.outcome.reason === 'finish' ? 'success' : ''}` },
      h('h2', { id: 'res-heading' }, R.headings[reason]),
      h('p', { class: 'reason' }, reasonText),
      stats,
      ...notes,
      h('div', { class: 'menu row' }, ...buttons),
      h('p', { class: 'meta hint' }, R.retryHint),
    );
    this.mount(panel, 'results');
    // Guard against a held Space/Enter from gameplay activating a button.
    window.setTimeout(() => {
      buttons.forEach((b) => (b.disabled = false));
      if (document.activeElement === document.body || !document.activeElement) buttons[0].focus({ preventScroll: true });
    }, 600);
  }

  error(message: string): void {
    this.mount(h('div', { class: 'panel error-panel', role: 'alert' }, h('h2', {}, S.title), h('p', {}, message)), 'error');
  }

  get resultsReady(): boolean {
    const b = document.getElementById('btn-retry') as HTMLButtonElement | null;
    return !!b && !b.disabled;
  }
}
