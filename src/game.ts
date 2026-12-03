import { Sfx } from './audio/audio';
import { TUNING } from './config/tuning';
import { DOGS, type DogId } from './content/dogs';
import { fixedLayoutSource, freeRunSource, INTRO_LAYOUTS, TRIAL_LAYOUT, type SegmentSource } from './content/layouts';
import { STRINGS } from './content/strings';
import { Bot, type BranchPolicy } from './core/autopilot';
import { Input } from './core/input';
import { beginRun, commitRun, type RunInfo, type RunResult } from './core/progression';
import { Route } from './core/route';
import { safeLocalStorage, SaveStore } from './core/save';
import { NO_INTENT, RunSim, type RunMode } from './core/sim';
import { GameRenderer } from './render/renderer';
import { Ui } from './ui/ui';

/** Title, menus, briefing, playing, pause, end reaction and results. */
export type GameState = 'title' | 'hub' | 'briefing' | 'menu' | 'playing' | 'paused' | 'outro' | 'results';

interface RunRequest {
  mode: RunMode;
  dog: DogId;
  tutorial: boolean;
}

export class Game {
  state: GameState = 'title';
  readonly store: SaveStore;
  private readonly input: Input;
  private readonly sfx = new Sfx();
  private readonly renderer: GameRenderer;
  private readonly ui: Ui;
  sim: RunSim | null = null;
  runInfo: RunInfo | null = null;
  result: RunResult | null = null;
  private lastRequest: RunRequest | null = null;
  private backdropBot: Bot | null = null;
  private acc = 0;
  private lastTime = 0;
  private debug = false;
  /** Debug builds only (?debug=1): let the autopilot drive the current run. */
  private debugBot: Bot | null = null;
  /** Debug only: simulation speed multiplier for automated checks. */
  timeScale = 1;
  private fps = 60;

  constructor(root: HTMLElement, viewport: HTMLElement) {
    this.store = new SaveStore(safeLocalStorage());
    this.input = new Input(window);
    this.renderer = new GameRenderer(viewport);
    this.ui = new Ui(root, {
      play: () => this.onPlay(),
      startIntro: (tutorial) => this.startRun({ mode: 'intro', dog: 'mixed', tutorial }),
      openBriefing: () => this.showBriefing(),
      startTrial: () => this.startRun({ mode: 'trial', dog: 'beagle', tutorial: false }),
      startFree: (dog) => this.startRun({ mode: 'free', dog, tutorial: false }),
      retry: () => this.retry(),
      resultsFreeRun: () => {
        const last = this.lastRequest?.dog ?? 'mixed';
        const dog = this.store.data.unlockedDogs.includes(last) ? last : 'mixed';
        this.startRun({ mode: 'free', dog, tutorial: false });
      },
      toHub: () => this.showHub(),
      toTitle: () => this.showTitle(),
      resume: () => this.resume(),
      restart: () => this.retry(),
      showControls: (back) => {
        this.state = this.state === 'title' || this.state === 'hub' ? this.state : 'menu';
        this.ui.controls(back);
      },
      showSettings: (back) => this.ui.settings(this.store.data, back),
      setSound: (on) => {
        this.store.data.settings.sound = on;
        this.sfx.enabled = on;
        this.persistSettings();
      },
      setReducedMotion: (on) => {
        this.store.data.settings.reducedMotion = on;
        this.renderer.reducedMotion = on;
        this.persistSettings();
      },
      resetProgress: () => this.store.reset(),
    });
    this.sfx.enabled = this.store.data.settings.sound;
    this.renderer.reducedMotion = this.store.data.settings.reducedMotion;
    this.debug = new URLSearchParams(location.search).has('debug');
    if (this.store.loadRepaired) this.ui.toast(STRINGS.errors.storageLoad);

    this.bindGlobalKeys();
    window.addEventListener('resize', () => this.renderer.resize());
    window.addEventListener('blur', () => this.autoPause());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.autoPause();
    });

    this.startBackdrop();
    this.showTitle();
    requestAnimationFrame((t) => this.frame(t));
  }

  // ------------------------------------------------------------------ flow

  private onPlay(): void {
    this.sfx.unlock();
    if (!this.store.data.introPlayed) this.startRun({ mode: 'intro', dog: 'mixed', tutorial: true });
    else this.showHub();
  }

  showTitle(): void {
    this.leaveRun();
    this.state = 'title';
    this.ui.title(this.store.data);
  }

  showHub(): void {
    this.sfx.unlock();
    this.leaveRun();
    this.state = 'hub';
    this.ui.hub(this.store.data);
  }

  private showBriefing(): void {
    this.state = 'briefing';
    this.ui.briefing();
  }

  /** Stop any active run and return to the menu backdrop. */
  private leaveRun(): void {
    if (this.state === 'playing' || this.state === 'paused' || this.state === 'outro' || this.state === 'results' || !this.backdropBot) {
      this.input.active = false;
      this.input.clear();
      this.ui.showHud(false);
      if (!this.backdropBot) this.startBackdrop();
    }
  }

  /** A live autopilot run behind the menus. */
  private startBackdrop(): void {
    const seed = (Math.random() * 1e9) >>> 0;
    const route = new Route(freeRunSource(seed));
    this.sim = new RunSim({ route, dog: DOGS.mixed, mode: 'free', tutorial: false, seed });
    this.backdropBot = new Bot('stay');
    this.runInfo = null;
    this.renderer.attach(this.sim, 'mixed');
  }

  startRun(req: RunRequest): void {
    this.sfx.unlock();
    this.lastRequest = req;
    const runId = beginRun(this.store);
    let source: SegmentSource;
    let layoutId: string;
    let seed = runId;
    if (req.mode === 'intro') {
      const layout = req.tutorial ? INTRO_LAYOUTS[0] : INTRO_LAYOUTS[this.store.data.missions.first_walk.attempts % INTRO_LAYOUTS.length];
      layoutId = layout.id;
      source = fixedLayoutSource(layout, seed, req.tutorial);
    } else if (req.mode === 'trial') {
      layoutId = TRIAL_LAYOUT.id;
      source = fixedLayoutSource(TRIAL_LAYOUT, seed, false);
    } else {
      seed = ((Date.now() & 0xffffff) ^ (runId * 2654435761)) >>> 0;
      layoutId = `free-${seed}`;
      source = freeRunSource(seed);
    }
    const route = new Route(source);
    this.sim = new RunSim({ route, dog: DOGS[req.dog], mode: req.mode, tutorial: req.tutorial, seed });
    this.runInfo = { runId, mode: req.mode, dog: req.dog, map: 'neighborhood', layoutId, seed };
    if (this.debugBot) this.debugBot = new Bot(this.debugBot.policy);
    this.result = null;
    this.backdropBot = null;
    this.renderer.attach(this.sim, req.dog);
    this.ui.clear();
    this.ui.showHud(true);
    this.ui.setHud(0, 0);
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.input.clear();
    this.input.active = true;
    this.acc = 0;
    this.state = 'playing';
  }

  /** Debug hook for automated playthroughs: setAutopilot('left' | 'right' | 'dog' | null). */
  setAutopilot(policy: BranchPolicy | null): void {
    if (!new URLSearchParams(location.search).has('debug')) return;
    this.debugBot = policy ? new Bot(policy) : null;
  }

  setTimeScale(k: number): void {
    if (new URLSearchParams(location.search).has('debug')) this.timeScale = Math.max(0.1, Math.min(8, k));
  }

  private retry(): void {
    if (!this.lastRequest) return this.showHub();
    // A retry is a clean run: no tutorial prompts.
    this.startRun({ ...this.lastRequest, tutorial: false });
  }

  private pause(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.active = false;
    this.input.clear();
    this.ui.setWarning(false);
    this.ui.pause();
  }

  private autoPause(): void {
    this.input.clear();
    if (this.state === 'playing') this.pause();
  }

  private resume(): void {
    if (this.state !== 'paused') return;
    this.ui.clear();
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.input.clear();
    this.input.active = true;
    this.lastTime = performance.now();
    this.acc = 0;
    this.state = 'playing';
  }

  private persistSettings(): void {
    if (!this.store.write()) this.ui.toast(STRINGS.results.saveError);
  }

  private bindGlobalKeys(): void {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        if (e.repeat) return;
        if (this.state === 'playing') this.pause();
        else if (this.state === 'paused') this.resume();
        else if (this.state === 'briefing') this.showHub();
        return;
      }
      if (e.code === 'F3' || (e.code === 'Backquote' && e.shiftKey)) {
        this.debug = !this.debug;
        e.preventDefault();
        return;
      }
      if (this.state === 'outro' && (e.code === 'Enter' || e.code === 'Escape')) {
        e.preventDefault();
        this.showResults();
        return;
      }
      if (this.state === 'results' && e.code === 'Enter' && !e.repeat) {
        const el = document.activeElement as HTMLElement | null;
        const onControl = !!el && el !== document.body && (el.tagName === 'BUTTON' || el.tagName === 'INPUT');
        if (!onControl && this.ui.resultsReady) {
          e.preventDefault();
          this.retry();
        }
      }
    });
  }

  // ------------------------------------------------------------------ loop

  private frame(t: number): void {
    requestAnimationFrame((n) => this.frame(n));
    const raw = this.lastTime ? (t - this.lastTime) / 1000 : 0;
    this.lastTime = t;
    const dt = Math.min(raw, TUNING.sim.maxFrameDelta);
    if (raw > 0) this.fps += (1 / raw - this.fps) * 0.05;

    const sim = this.sim;
    if (sim) {
      if (this.backdropBot) this.stepBackdrop(sim, dt);
      else if (this.state === 'playing' || this.state === 'outro') this.stepRun(sim, dt);
      this.renderer.update(this.state === 'paused' ? 0 : dt);
    }
    this.renderer.render();
    if (this.debug) this.drawDebug();
    else this.ui.debugEl.hidden = true;
  }

  private stepBackdrop(sim: RunSim, dt: number): void {
    const step = TUNING.sim.step;
    this.acc += dt;
    while (this.acc >= step) {
      sim.step(step, this.backdropBot!.intent(sim));
      this.acc -= step;
    }
    for (const e of sim.drainEvents()) if (e.type === 'treat') this.renderer.onTreat(e.id);
    if (sim.ended && sim.outroT > 1.5) this.startBackdrop();
  }

  private stepRun(sim: RunSim, dt: number): void {
    const step = TUNING.sim.step;
    this.acc += dt * this.timeScale;
    let first = true;
    const intent = this.state === 'playing' ? this.input.consume() : NO_INTENT;
    while (this.acc >= step) {
      const i = this.debugBot && this.state === 'playing' && !sim.ended ? { ...this.debugBot.intent(sim), release: first && intent.release } : intent;
      sim.step(step, first ? i : { ...i, jump: this.debugBot ? i.jump : false, release: false });
      first = false;
      this.acc -= step;
    }
    // A jump press between steps is not lost.
    if (first && intent.jump) sim.step(0, intent);
    this.handleEvents(sim);
    this.ui.setHud(sim.treats, Math.floor(sim.distance));
    this.ui.setWarning(this.state === 'playing' && sim.leash.state === 'warning');
    if (this.state === 'playing' && sim.leash.state === 'warning') this.sfx.creak();
    if (this.state === 'outro' && sim.outroT >= TUNING.outro.duration) this.showResults();
  }

  private handleEvents(sim: RunSim): void {
    for (const e of sim.drainEvents()) {
      switch (e.type) {
        case 'treat':
          this.renderer.onTreat(e.id);
          this.sfx.treat();
          break;
        case 'jump':
          this.sfx.jump();
          break;
        case 'land':
          this.sfx.land();
          break;
        case 'hit':
          this.renderer.onHit(e.obstacleId, e.severity === 'heavy');
          this.sfx.hit(e.severity === 'heavy');
          break;
        case 'pull':
          this.sfx.bark(sim.dogProfile.id === 'beagle');
          break;
        case 'bump':
          this.sfx.bump();
          break;
        case 'honk':
          this.sfx.honk();
          break;
        case 'prompt':
          this.ui.showPrompt(e.key, TUNING.tutorial.promptDuration);
          break;
        case 'end':
          this.onRunEnd(sim);
          break;
        default:
          break;
      }
    }
  }

  private onRunEnd(sim: RunSim): void {
    if (!this.runInfo || !sim.ended || this.result) return;
    this.input.active = false;
    this.input.clear();
    this.ui.setWarning(false);
    // Commit immediately so closing the tab during the end reaction keeps progress.
    this.result = commitRun(this.store, this.runInfo, {
      reason: sim.ended.reason,
      label: sim.ended.label,
      distance: sim.ended.distance,
      treats: sim.ended.treats,
    });
    if (sim.ended.reason === 'finish') this.sfx.finish();
    else if (sim.ended.reason !== 'release') this.sfx.fail();
    this.state = 'outro';
  }

  private showResults(): void {
    if (this.state !== 'outro' || !this.result) return;
    this.state = 'results';
    this.ui.showHud(false);
    this.ui.results(this.result, !this.result.saved);
  }

  private drawDebug(): void {
    const s = this.sim;
    if (!s) return;
    const el = this.ui.debugEl;
    el.hidden = false;
    const seg = s.route.segmentAt(s.human.s);
    el.textContent = [
      `fps ${this.fps.toFixed(0)}  state ${this.state}`,
      `layout ${this.runInfo?.layoutId ?? 'backdrop'}  seed ${this.runInfo?.seed ?? '-'}`,
      `segment #${seg.index} ${seg.data.id}${seg.data.turn ? ' (turn)' : ''}`,
      `walker s ${s.human.s.toFixed(1)} x ${s.human.x.toFixed(2)} y ${s.human.y.toFixed(2)} duck ${s.human.duck.toFixed(2)}`,
      `dog ${s.dogProfile.id} x ${s.dog.x.toFixed(2)} state ${s.dog.state}${s.dog.interest ? ` → ${s.dog.interest.label}` : ''}`,
      `leash ${s.leash.state} dx ${s.leash.dx.toFixed(2)} grip ${s.leash.gripT.toFixed(2)} snag ${s.leash.snagT.toFixed(2)}`,
      `hits ${s.hits} stumble ${s.human.stumbleT.toFixed(2)} treats ${s.treats}`,
    ].join('\n');
  }
}
