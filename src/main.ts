import './style.css';
import { STRINGS } from './content/strings';
import { Game } from './game';
import { webglAvailable } from './render/renderer';

function fatal(message: string): void {
  const root = document.getElementById('app')!;
  root.replaceChildren();
  const panel = document.createElement('div');
  panel.className = 'screen open error';
  const box = document.createElement('div');
  box.className = 'panel error-panel';
  box.setAttribute('role', 'alert');
  const h = document.createElement('h2');
  h.textContent = STRINGS.title;
  const p = document.createElement('p');
  p.textContent = message;
  box.append(h, p);
  panel.append(box);
  root.append(panel);
}

function boot(): void {
  if (!webglAvailable()) {
    fatal(STRINGS.errors.webgl);
    return;
  }
  const root = document.getElementById('app')!;
  const viewport = document.getElementById('viewport')!;
  try {
    const game = new Game(root, viewport);
    // Read-only handle for debugging and automated browser checks.
    (window as unknown as { __leashLane: Game }).__leashLane = game;
  } catch (err) {
    console.error(err);
    const msg = String((err as Error)?.message ?? err);
    fatal(/webgl|context/i.test(msg) ? STRINGS.errors.webgl : STRINGS.errors.generic);
  }
}

boot();
