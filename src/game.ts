import { Sfx } from './audio/audio';
import { TUNING } from './config/tuning';
import type { Job } from './content/business';
import { DOGS, type DogId } from './content/dogs';
import { fixedLayoutSource, freeRunSource, INTRO_LAYOUTS, jobLayoutSource, type SegmentSource } from './content/layouts';
import { STRINGS } from './content/strings';
import { Bot, type BranchPolicy } from './core/autopilot';
import {
  buyYardItem,
  giveTreat,
  jobDifficulty,
  moveYardItem,
  nextPhase,
  placeOrder,
  placeYardItem,
  serveCustomer,
  storeYardItem,
  tidyYard,
  type BusinessState,
} from './core/business';
import { Input } from './core/input';
import { beginRun, commitRun, type RunInfo, type RunResult } from './core/progression';
import { Route } from './core/route';
import { safeLocalStorage, SaveStore } from './core/save';
import { NO_INTENT, RunSim, type RunMode } from './core/sim';
import { HomeView } from './render/home';
import { GameRenderer } from './render/renderer';
import { HomeUi } from './ui/homeUi';
import { Ui } from './ui/ui';

/** Title, the shop (home), briefing, playing, pause, end reaction and results. */
export type GameState = 'title' | 'home' | 'briefing' | 'menu' | 'playing' | 'paused' | 'outro' | 'results';

interface RunRequest {
  mode: RunMode;
  dog: DogId;
  tutorial: boolean;
  job?: Job;
}

export class Game {
  state: GameState = 'title';
  readonly store: SaveStore;
  private readonly input: Input;
  private readonly sfx = new Sfx();
  private readonly renderer: GameRenderer;
  private readonly ui: Ui;
  private readonly home: HomeView;
  private readonly homeUi: HomeUi;
  /** Which 3D scene is on screen. */
  private view: 'street' | 'home' = 'street';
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

  constructor(root: HTMLElement, private readonly viewport: HTMLElement) {
    this.store = new SaveStore(safeLocalStorage());
    this.input = new Input(window);
    this.renderer = new GameRenderer(viewport);
    this.home = new HomeView();
    this.ui = new Ui(root, {
      play: () => this.onPlay(),
      startIntro: (tutorial) => this.startRun({ mode: 'intro', dog: 'mixed', tutorial }),
      startJob: (job) => this.startRun({ mode: job.kind === 'trial' ? 'trial' : 'job', dog: job.dog, tutorial: false, job }),
      startFree: (dog) => this.startRun({ mode: 'free', dog, tutorial: false }),
      retry: () => this.retry(),
      resultsFreeRun: () => this.startRun({ mode: 'free', dog: 'mixed', tutorial: false }),
      toHub: () => this.showHome(),
      toTitle: () => this.showTitle(),
      resume: () => this.resume(),
      restart: () => this.retry(),
      showControls: (back) => {
        if (this.state !== 'title') this.state = 'menu';
        this.homeUi.show(false);
        this.ui.controls(back);
      },
      showSettings: (back) => {
        if (this.state !== 'title') this.state = 'menu';
        this.homeUi.show(false);
        this.ui.settings(this.store.data, back);
      },
      setSound: (on) => {
        this.store.data.settings.sound = on;
        this.sfx.enabled = on;
        this.persist();
      },
      setReducedMotion: (on) => {
        this.store.data.settings.reducedMotion = on;
        this.renderer.reducedMotion = on;
        this.home.reducedMotion = on;
        this.persist();
      },
      resetProgress: () => this.store.reset(),
    });
    this.homeUi = new HomeUi(root, {
      takeJob: (job) => {
        this.state = 'briefing';
        this.homeUi.show(false);
        this.ui.briefing(job);
      },
      serve: (item) => this.shopAction((b) => {
        const r = serveCustomer(b, item);
        if (r.sold) this.sfx.treat();
        else this.sfx.click();
      }),
      order: (order) => this.shopAction((b) => {
        const err = placeOrder(b, order);
        if (err) this.homeUi.setHint(err);
      }),
      buyYard: (kind) => this.shopAction((b) => {
        const err = buyYardItem(b, kind);
        if (err) this.homeUi.setHint(err);
      }),
      placeYard: (kind) => {
        this.home.startPlacement(kind);
        this.homeUi.setHint(STRINGS.home.yard.placing);
      },
      giveTreat: (dog) => this.shopAction((b) => {
        const err = giveTreat(b, dog);
        if (err) this.homeUi.setHint(err);
        else this.sfx.bark(dog === 'beagle');
      }),
      setView: (v) => this.setHomeView(v),
      tidy: () => this.shopAction((b) => {
        const err = tidyYard(b);
        if (!err) this.sfx.land();
      }),
      nextPhase: () => this.shopAction((b) => {
        this.home.cancelPlacement();
        nextPhase(b);
      }),
      startFree: (dog) => this.startRun({ mode: 'free', dog, tutorial: false }),
      replayIntro: () => this.startRun({ mode: 'intro', dog: 'mixed', tutorial: true }),
      controls: () => {
        this.enterMenu();
        this.ui.controls(() => this.showHome());
      },
      settings: () => {
        this.enterMenu();
        this.ui.settings(this.store.data, () => this.showHome());
      },
      title: () => this.showTitle(),
    });
    this.sfx.enabled = this.store.data.settings.sound;
    this.renderer.reducedMotion = this.store.data.settings.reducedMotion;
    this.home.reducedMotion = this.store.data.settings.reducedMotion;
    this.debug = new URLSearchParams(location.search).has('debug');
    if (this.store.loadRepaired) this.ui.toast(STRINGS.errors.storageLoad);

    this.bindGlobalKeys();
    this.bindPointer();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('blur', () => this.autoPause());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.autoPause();
    });

    this.resize();
    this.startBackdrop();
    this.showTitle();
    requestAnimationFrame((t) => this.frame(t));
  }

  get business(): BusinessState | null {
    return this.store.data.business;
  }

  private resize(): void {
    this.renderer.resize();
    this.home.resize(this.viewport.clientWidth || window.innerWidth, this.viewport.clientHeight || window.innerHeight);
  }

  // ------------------------------------------------------------------ flow

  private onPlay(): void {
    this.sfx.unlock();
    if (!this.store.data.introPlayed || !this.business) this.startRun({ mode: 'intro', dog: 'mixed', tutorial: true });
    else this.showHome();
  }

  showTitle(): void {
    this.leaveRun();
    this.homeUi.show(false);
    this.home.cancelPlacement();
    this.view = 'street';
    if (!this.backdropBot) this.startBackdrop();
    this.state = 'title';
    this.ui.title(this.store.data);
  }

  /** The pet shop and yard between runs. */
  showHome(): void {
    const b = this.business;
    if (!b) return this.showTitle();
    this.sfx.unlock();
    this.leaveRun();
    this.backdropBot = null;
    this.view = 'home';
    this.state = 'home';
    this.ui.clear();
    this.homeUi.show(true);
    this.homeUi.setHint(STRINGS.home.viewHint);
    this.homeUi.update(b, this.store.data);
  }

  private setHomeView(v: 'outside' | 'shop' | 'yard'): void {
    if (v !== 'yard') this.home.cancelPlacement();
    this.home.setView(v);
    this.homeUi.view = v;
    const b = this.business;
    if (b) this.homeUi.update(b, this.store.data);
  }

  private enterMenu(): void {
    this.state = 'menu';
    this.homeUi.show(false);
  }

  /** Apply a shop action, save, and redraw the shop screen. */
  private shopAction(fn: (b: BusinessState) => void): void {
    const b = this.business;
    if (!b) return;
    this.homeUi.setHint('');
    fn(b);
    this.persist();
    this.homeUi.update(b, this.store.data);
  }

  private leaveRun(): void {
    this.input.active = false;
    this.input.clear();
    this.ui.showHud(false);
  }

  /** A live autopilot run behind the title screen. */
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
    this.home.cancelPlacement();
    this.homeUi.show(false);
    const runId = beginRun(this.store);
    let source: SegmentSource;
    let layoutId: string;
    let seed = runId;
    if (req.job) {
      seed = ((runId * 2654435761) ^ (this.business?.day ?? 1)) >>> 0;
      const jl = jobLayoutSource(req.job, seed);
      source = jl.source;
      layoutId = jl.id;
    } else if (req.mode === 'intro') {
      const layout = req.tutorial ? INTRO_LAYOUTS[0] : INTRO_LAYOUTS[this.store.data.missions.first_walk.attempts % INTRO_LAYOUTS.length];
      layoutId = layout.id;
      source = fixedLayoutSource(layout, seed, req.tutorial);
    } else {
      seed = ((Date.now() & 0xffffff) ^ (runId * 2654435761)) >>> 0;
      layoutId = `free-${seed}`;
      source = freeRunSource(seed);
    }
    const route = new Route(source);
    const difficulty = req.job && this.business ? jobDifficulty(req.job, this.business.day) : 0;
    this.sim = new RunSim({ route, dog: DOGS[req.dog], mode: req.mode, tutorial: req.tutorial, seed, difficulty });
    this.runInfo = { runId, mode: req.mode, dog: req.dog, map: 'neighborhood', layoutId, seed, job: req.job };
    if (this.debugBot) this.debugBot = new Bot(this.debugBot.policy);
    this.result = null;
    this.backdropBot = null;
    this.view = 'street';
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

  /** Debug hook for automated playthroughs: setAutopilot('left' | 'right' | 'dog' | 'stay' | null). */
  setAutopilot(policy: BranchPolicy | null): void {
    if (!new URLSearchParams(location.search).has('debug')) return;
    this.debugBot = policy ? new Bot(policy) : null;
  }

  setTimeScale(k: number): void {
    if (new URLSearchParams(location.search).has('debug')) this.timeScale = Math.max(0.1, Math.min(8, k));
  }

  /** Retry is only offered for free runs and the first walk; a job's time slot is spent. */
  private retry(): void {
    const req = this.lastRequest;
    if (!req || req.job) return this.showHome();
    this.startRun({ ...req, tutorial: false });
  }

  private pause(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.active = false;
    this.input.clear();
    this.ui.setWarning(false);
    this.ui.clearAlert();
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

  private persist(): void {
    if (!this.store.write()) this.ui.toast(STRINGS.results.saveError);
  }

  private bindGlobalKeys(): void {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        if (e.repeat) return;
        if (this.state === 'playing') this.pause();
        else if (this.state === 'paused') this.resume();
        else if (this.state === 'briefing') this.showHome();
        else if (this.state === 'home' && this.home.placing) {
          this.home.cancelPlacement();
          this.homeUi.setHint('');
        } else if (this.state === 'home' && this.home.view !== 'outside') this.setHomeView('outside');
        return;
      }
      if (this.state === 'home' && this.home.placing) {
        if (e.code === 'KeyR') {
          this.home.rotatePlacement();
          e.preventDefault();
        } else if (e.code === 'Delete' || e.code === 'Backspace') {
          const id = this.home.placing.moveId;
          this.home.cancelPlacement();
          if (id >= 0) this.shopAction((b) => storeYardItem(b, id));
          e.preventDefault();
        }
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

  /** Mouse placement in the yard. */
  private bindPointer(): void {
    const ndc = (e: PointerEvent): [number, number] => {
      const r = this.viewport.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1];
    };
    this.viewport.addEventListener('pointermove', (e) => {
      if (this.state !== 'home' || !this.home.placing) return;
      this.home.pointerMove(...ndc(e));
    });
    this.viewport.addEventListener('pointerdown', (e) => {
      if (this.state !== 'home') return;
      const [x, y] = ndc(e);
      const p = this.home.placing;
      if (e.button === 2 && p) {
        this.home.cancelPlacement();
        return;
      }
      if (p) {
        this.home.pointerMove(x, y);
        if (!p.valid) {
          this.homeUi.setHint(STRINGS.home.yard.invalid);
          return;
        }
        const { kind, moveId, rot } = p;
        const px = p.x;
        const pz = p.z;
        this.home.cancelPlacement();
        this.shopAction((b) => (moveId >= 0 ? moveYardItem(b, moveId, px, pz, rot) : placeYardItem(b, kind, px, pz, rot)));
        this.sfx.click();
        return;
      }
      const b = this.business;
      if (!b) return;
      const id = this.home.view === 'shop' ? -1 : this.home.pickItem(x, y);
      const item = b.yard.find((i) => i.id === id);
      if (!item && this.home.view === 'outside') {
        const area = this.home.pickArea(x, y);
        if (area) {
          this.homeUi.tab = area === 'shop' ? 'counter' : 'yard';
          this.setHomeView(area);
        }
        return;
      }
      if (item) {
        this.home.startPlacement(item.kind, item.id, item.rot);
        this.home.pointerMove(x, y);
        this.homeUi.tab = 'yard';
        this.homeUi.update(b, this.store.data);
        this.homeUi.setHint(STRINGS.home.yard.help);
      }
    });
    this.viewport.addEventListener('contextmenu', (e) => {
      if (this.state === 'home') e.preventDefault();
    });
  }

  // ------------------------------------------------------------------ loop

  private frame(t: number): void {
    requestAnimationFrame((n) => this.frame(n));
    const raw = this.lastTime ? (t - this.lastTime) / 1000 : 0;
    this.lastTime = t;
    const dt = Math.min(raw, TUNING.sim.maxFrameDelta);
    if (raw > 0) this.fps += (1 / raw - this.fps) * 0.05;

    if (this.view === 'home' && this.business) {
      this.home.update(dt, this.business);
      this.renderer.renderer.render(this.home.scene, this.home.camera);
    } else {
      const sim = this.sim;
      if (sim) {
        if (this.backdropBot) this.stepBackdrop(sim, dt);
        else if (this.state === 'playing' || this.state === 'outro') this.stepRun(sim, dt);
        this.renderer.update(this.state === 'paused' ? 0 : dt);
      }
      this.renderer.render();
    }
    if (this.debug && this.view === 'street') this.drawDebug();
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
        case 'screech':
          this.sfx.screech();
          break;
        case 'dartCue':
          this.sfx.bark(sim.dogProfile.id === 'beagle', true);
          this.ui.showAlert(e.away > 0 ? ['D', '→'] : ['A', '←'], STRINGS.dart.cue(e.critter), STRINGS.dart.hold);
          break;
        case 'dartGo':
          this.sfx.bark(sim.dogProfile.id === 'beagle', true);
          break;
        case 'dartHeld':
          this.sfx.good();
          this.ui.clearAlert(STRINGS.dart.held);
          break;
        case 'dartEnd':
          this.ui.clearAlert();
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
      hits: sim.hits,
      darts: sim.darts,
      dartsHeld: sim.dartsHeld,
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
      `layout ${this.runInfo?.layoutId ?? 'backdrop'}  seed ${this.runInfo?.seed ?? '-'}${this.runInfo?.job ? `  job ${this.runInfo.job.id}` : ''}`,
      `segment #${seg.index} ${seg.data.id}${seg.data.turn ? ' (turn)' : ''}`,
      `walker s ${s.human.s.toFixed(1)} x ${s.human.x.toFixed(2)} y ${s.human.y.toFixed(2)} duck ${s.human.duck.toFixed(2)}`,
      `dog ${s.dogProfile.id} x ${s.dog.x.toFixed(2)} state ${s.dog.state}${s.dog.interest ? ` → ${s.dog.interest.label}` : ''}`,
      `leash ${s.leash.state} dx ${s.leash.dx.toFixed(2)} grip ${s.leash.gripT.toFixed(2)} snag ${s.leash.snagT.toFixed(2)}`,
      `hits ${s.hits} stumble ${s.human.stumbleT.toFixed(2)} flyers ${s.treats}`,
    ].join('\n');
  }
}
