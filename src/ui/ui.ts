import type { Job } from '../content/business';
import type { DogId } from '../content/dogs';
import { STRINGS as S } from '../content/strings';
import type { RunResult } from '../core/progression';
import type { SaveData } from '../core/save';
import type { PromptKey } from '../core/types';
import { h, keycap } from './dom';
import { levelTag } from './homeUi';

export interface UiActions {
  play(): void;
  startIntro(tutorial: boolean): void;
  startJob(job: Job): void;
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
      this.promptEl.classList.remove('show', 'alert');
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
    this.promptEl.classList.remove('alert');
    this.promptEl.replaceChildren(h('div', { class: 'prompt-keys' }, ...p.keys.map(keycap)), h('div', { class: 'prompt-text' }, p.text));
    this.promptEl.classList.add('show');
    window.clearTimeout(this.promptTimer);
    this.promptTimer = window.setTimeout(() => this.promptEl.classList.remove('show'), duration * 1000);
  }

  /** Urgent, red: the dog is about to bolt. Stays until cleared. */
  showAlert(keys: string[], text: string, sub: string): void {
    window.clearTimeout(this.promptTimer);
    this.promptEl.replaceChildren(
      h('div', { class: 'prompt-keys' }, ...keys.map(keycap)),
      h('div', { class: 'prompt-text' }, h('div', {}, text), h('div', { class: 'prompt-sub' }, sub)),
    );
    this.promptEl.classList.add('show', 'alert');
  }

  clearAlert(text?: string): void {
    if (!this.promptEl.classList.contains('alert')) return;
    this.promptEl.classList.remove('alert');
    if (text) {
      this.promptEl.replaceChildren(h('div', { class: 'prompt-text' }, text));
      this.promptTimer = window.setTimeout(() => this.promptEl.classList.remove('show'), 1200);
    } else this.promptEl.classList.remove('show');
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

  /** A client's one-line request before a job run. */
  briefing(job: Job): void {
    const lines = job.kind === 'trial' ? [...S.briefing.lines] : [job.line];
    const icon = job.dog === 'beagle' ? 'beagle' : 'mixed';
    const panel = h(
      'div',
      { class: 'panel briefing-panel' },
      h(
        'div',
        { class: 'owner' },
        h('div', { class: 'portrait', 'aria-hidden': 'true' }, h('span', { class: `dog-icon ${icon}` })),
        h('div', {}, h('h2', {}, job.client), h('p', { class: 'meta' }, job.title)),
      ),
      ...lines.map((l) => h('blockquote', {}, `“${l}”`)),
      h('p', { class: 'goal' }, S.home.jobs.goal(job.destination)),
      job.kind === 'delivery' || job.kind === 'paidWalk' ? levelTag(job.level ?? 1) : '',
      job.kind === 'delivery' || job.kind === 'paidWalk' ? h('p', { class: 'meta' }, `${S.home.jobs.levelHint} ${S.home.jobs.cleanTip}`) : '',
      h(
        'div',
        { class: 'menu row' },
        this.button(S.startWalk, () => this.actions.startJob(job), { primary: true, autofocus: true, id: 'btn-start-job' }),
        this.button(S.home.jobs.briefingBack, () => this.actions.toHub()),
      ),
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
    if (r.info.job && r.info.mode === 'job') notes.push(h('p', { class: `note ${r.jobSuccess ? 'good' : 'bad'}`, id: 'res-job' }, r.jobSuccess ? `${R.jobDone}: ${r.info.job.title}` : `${R.jobFailed}: ${r.info.job.title}`));
    if (r.outcome.darts) notes.push(h('p', { class: `note ${r.outcome.dartsHeld === r.outcome.darts ? 'good' : ''}`, id: 'res-held' }, R.heldBack(r.outcome.dartsHeld ?? 0, r.outcome.darts)));
    for (const m of r.shopMessages) if (!(r.info.mode === 'trial' && m.startsWith('Nadia'))) notes.push(h('p', { class: 'note' }, m));
    if (saveFailed) notes.push(h('p', { class: 'note bad' }, R.saveError));

    // Job runs used up their time slot: the way on is back to the shop.
    const canRetry = r.info.mode === 'free' || r.info.mode === 'intro';
    const back = this.button(R.backToShop, () => this.actions.toHub(), { id: 'btn-results-back', disabled: true, primary: !canRetry });
    const buttons = canRetry
      ? [this.button(S.retry, () => this.actions.retry(), { primary: true, autofocus: true, id: 'btn-retry', disabled: true }), back]
      : [back];
    const panel = h(
      'div',
      { class: `panel results-panel ${r.outcome.reason === 'finish' ? 'success' : ''}` },
      h('h2', { id: 'res-heading' }, R.headings[reason]),
      h('p', { class: 'reason' }, reasonText),
      stats,
      ...notes,
      h('div', { class: 'menu row' }, ...buttons),
      h('p', { class: 'meta hint' }, canRetry ? R.retryHint : R.continueHint),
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
    const b = (document.getElementById('btn-retry') ?? document.getElementById('btn-results-back')) as HTMLButtonElement | null;
    return !!b && !b.disabled;
  }
}
