import type { RunIntent } from './sim';

const LEFT = new Set(['KeyA', 'ArrowLeft']);
const RIGHT = new Set(['KeyD', 'ArrowRight']);
const DUCK = new Set(['KeyS', 'ArrowDown']);
const JUMP = new Set(['Space']);
const RELEASE = new Set(['KeyE']);
/** Keys that would otherwise scroll the page or press focused buttons during play. */
const GAME_KEYS = new Set([...LEFT, ...RIGHT, ...DUCK, ...JUMP, ...RELEASE, 'ArrowUp', 'KeyW']);

/**
 * Translates keyboard state into gameplay intent.
 * Held keys are cleared on blur/pause; key-repeat events never count as new
 * presses, so a key held across a pause does nothing until pressed again.
 */
export class Input {
  private readonly held = new Set<string>();
  private jumpQueued = false;
  private releaseQueued = false;
  /** Only true while a run is active; menus use normal browser behaviour. */
  active = false;

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => this.onDown(e), { capture: true });
    target.addEventListener('keyup', (e) => this.onUp(e), { capture: true });
  }

  private onDown(e: KeyboardEvent): void {
    if (!this.active) return;
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    this.held.add(e.code);
    if (JUMP.has(e.code)) this.jumpQueued = true;
    if (RELEASE.has(e.code)) this.releaseQueued = true;
  }

  private onUp(e: KeyboardEvent): void {
    if (this.active && GAME_KEYS.has(e.code)) e.preventDefault();
    this.held.delete(e.code);
  }

  clear(): void {
    this.held.clear();
    this.jumpQueued = false;
    this.releaseQueued = false;
  }

  private any(set: Set<string>): boolean {
    for (const k of set) if (this.held.has(k)) return true;
    return false;
  }

  /** Intent for the next simulation step. Edge-triggered actions are consumed. */
  consume(): RunIntent {
    const steer = (this.any(RIGHT) ? 1 : 0) - (this.any(LEFT) ? 1 : 0);
    const intent: RunIntent = { steer, jump: this.jumpQueued, duck: this.any(DUCK), release: this.releaseQueued };
    this.jumpQueued = false;
    this.releaseQueued = false;
    return intent;
  }
}
