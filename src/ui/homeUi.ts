import { ITEM_IDS, ITEMS, YARD, YARD_ITEMS, type ItemId, type Job, type YardItemKind } from '../content/business';
import { DOGS, type DogId } from '../content/dogs';
import { STRINGS } from '../content/strings';
import { jobBlocked, orderCost, supplierListings, TIDY_COST, tidyBlocked, yardCapacity, yardWidth, type BusinessState } from '../core/business';
import type { SaveData } from '../core/save';
import type { HomeCamera } from '../render/home';
import { h } from './dom';

const S = STRINGS.home;

export type HomeTab = 'jobs' | 'counter' | 'supplier' | 'yard' | 'walk' | 'menu';

export interface HomeActions {
  takeJob(job: Job): void;
  serve(item: ItemId | null): void;
  order(order: Record<ItemId, number>): void;
  buyYard(kind: YardItemKind): void;
  placeYard(kind: YardItemKind): void;
  giveTreat(dog: DogId): void;
  nextPhase(): void;
  tidy(): void;
  setView(view: HomeCamera): void;
  startFree(dog: DogId): void;
  replayIntro(): void;
  controls(): void;
  settings(): void;
  title(): void;
}

/** The shop screen: a status bar on top and one panel on the left over the 3D scene. */
export class HomeUi {
  private readonly root: HTMLElement;
  tab: HomeTab = 'jobs';
  view: HomeCamera = 'outside';
  private order: Record<ItemId, number> = { harness: 0, treats: 0, ball: 0, leash: 0 };
  private dog: DogId = 'mixed';
  private hint = '';

  constructor(
    parent: HTMLElement,
    private readonly actions: HomeActions,
  ) {
    this.root = h('div', { class: 'home', id: 'home', hidden: true });
    parent.append(this.root);
  }

  show(on: boolean): void {
    this.root.hidden = !on;
  }

  setHint(text: string): void {
    this.hint = text;
    const el = this.root.querySelector('.home-hint');
    if (el) el.textContent = text;
  }

  private btn(label: string, onClick: () => void, opts: { primary?: boolean; disabled?: boolean; id?: string; small?: boolean } = {}): HTMLButtonElement {
    return h('button', { type: 'button', class: `btn${opts.primary ? ' primary' : ''}${opts.small ? ' small' : ''}`, disabled: opts.disabled, id: opts.id, onClick: () => onClick() }, label);
  }

  render(b: BusinessState, save: SaveData): void {
    const focusedId = (document.activeElement as HTMLElement | null)?.id;
    const bar = h(
      'header',
      { class: 'home-bar' },
      h('div', { class: 'home-day' }, h('strong', {}, S.day(b.day)), ' · ', S.phases[b.phase]),
      h('div', { class: 'home-stat', id: 'home-cash' }, S.cash(b.cash)),
      h('div', { class: 'home-stat' }, '★ ', S.rep(b.reputation)),
      h('div', { class: 'home-stat' }, h('span', { class: 'flyer-icon', 'aria-hidden': 'true' }), ' ', S.flyers(b.flyersTotal)),
      h('div', { class: 'home-next' }, this.btn(S.next[b.phase], () => this.actions.nextPhase(), { primary: true, id: 'btn-next-phase' }), h('span', { class: 'meta' }, S.nextHint[b.phase])),
    );
    const views: HomeCamera[] = ['outside', 'shop', 'yard'];
    const viewRow = h(
      'div',
      { class: 'home-views', role: 'group', 'aria-label': 'Camera' },
      ...views.map((v) =>
        h(
          'button',
          {
            type: 'button',
            id: `view-${v}`,
            class: `tab${this.view === v ? ' active' : ''}`,
            'aria-pressed': String(this.view === v),
            onClick: () => this.actions.setView(v),
          },
          S.views[v],
        ),
      ),
    );
    const tabs: HomeTab[] = ['jobs', 'counter', 'supplier', 'yard', 'walk', 'menu'];
    const tabRow = h(
      'nav',
      { class: 'home-tabs', role: 'tablist' },
      ...tabs.map((t) => {
        const badge = t === 'counter' && b.customer ? ' •' : t === 'jobs' ? ` (${b.jobs.filter((j) => !jobBlocked(b, j, save.unlockedDogs)).length})` : '';
        return h(
          'button',
          {
            type: 'button',
            role: 'tab',
            id: `tab-${t}`,
            class: `tab${this.tab === t ? ' active' : ''}${t === 'counter' && b.customer ? ' alert' : ''}`,
            'aria-selected': String(this.tab === t),
            onClick: () => {
              this.tab = t;
              // The counter and the supplier are inside; the yard tab looks at the yard.
              if (t === 'counter' || t === 'supplier') this.actions.setView('shop');
              else if (t === 'yard') this.actions.setView('yard');
              this.render(b, save);
              document.getElementById(`tab-${t}`)?.focus();
            },
          },
          S.tabs[t] + badge,
        );
      }),
    );
    const panel = h('section', { class: 'home-panel', role: 'tabpanel' }, this.panel(b, save));
    const news = h('aside', { class: 'home-news', 'aria-live': 'polite' }, h('h4', {}, S.news), ...b.log.slice(0, 4).map((l) => h('p', {}, l)));
    const hint = h('div', { class: 'home-hint', role: 'status' }, this.hint);
    this.root.replaceChildren(bar, viewRow, h('div', { class: 'home-side' }, tabRow, panel), b.log.length ? news : '', hint);
    if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
  }

  private panel(b: BusinessState, save: SaveData): HTMLElement {
    switch (this.tab) {
      case 'jobs':
        return this.jobsPanel(b, save);
      case 'counter':
        return this.counterPanel(b);
      case 'supplier':
        return this.supplierPanel(b, save);
      case 'yard':
        return this.yardPanel(b, save);
      case 'walk':
        return this.walkPanel(save);
      default:
        return this.menuPanel();
    }
  }

  private jobsPanel(b: BusinessState, save: SaveData): HTMLElement {
    const open = b.jobs.filter((j) => !b.doneJobs.includes(j.id));
    if (!open.length) return h('div', {}, h('h3', {}, S.jobs.heading), h('p', { class: 'meta' }, S.jobs.empty));
    return h(
      'div',
      {},
      h('h3', {}, S.jobs.heading),
      ...open.map((j, i) => {
        const block = jobBlocked(b, j, save.unlockedDogs);
        return h(
          'article',
          { class: `job job-${j.kind}` },
          h('h4', {}, j.title),
          h('p', { class: 'quote' }, `“${j.line}” — ${j.client}`),
          h('p', { class: 'meta' }, `${S.jobs.to(j.destination)} · ${S.jobs.withDog(DOGS[j.dog].name)} · ${S.jobs.reward(j.cash, j.rep)}`),
          j.kind === 'trial' || j.kind === 'supply' ? '' : levelTag(j.level ?? 1),
          block ? h('p', { class: 'note bad' }, S.jobs.blocked[block]) : '',
          this.btn(S.jobs.start, () => this.actions.takeJob(j), { disabled: !!block, primary: !block && i === 0, id: `job-${j.id}`, small: true }),
        );
      }),
    );
  }

  private counterPanel(b: BusinessState): HTMLElement {
    const head = h('h3', {}, S.counter.heading);
    if (b.phase === 'evening') return h('div', {}, head, h('p', { class: 'meta' }, S.counter.closed));
    if (!b.customer) return h('div', {}, head, h('p', { class: 'meta' }, b.customersLeft > 0 ? S.counter.empty : S.counter.noneLeft));
    const c = b.customer;
    return h(
      'div',
      {},
      head,
      h('p', { class: 'meta' }, S.counter.say(c.name)),
      h('blockquote', { id: 'customer-line' }, `“${c.line}”`),
      h(
        'div',
        { class: 'item-grid' },
        ...ITEM_IDS.filter((id) => ITEMS[id].unlockRep <= b.reputation + 2).map((id) =>
          this.btn(S.counter.give(ITEMS[id].name, b.stock[id]), () => this.actions.serve(id), { disabled: b.stock[id] < 1, id: `give-${id}`, small: true }),
        ),
      ),
      this.btn(S.counter.out, () => this.actions.serve(null), { small: true, id: 'give-none' }),
    );
  }

  private supplierPanel(b: BusinessState, save: SaveData): HTMLElement {
    const listed = supplierListings(b);
    const rows = ITEM_IDS.map((id) => {
      const it = ITEMS[id];
      const ok = listed.includes(id);
      const qty = h('span', { class: 'qty', id: `qty-${id}` }, String(this.order[id]));
      const change = (dq: number) => {
        this.order[id] = Math.max(0, Math.min(20, this.order[id] + dq));
        this.render(b, save);
      };
      return h(
        'div',
        { class: `order-row${ok ? '' : ' locked'}` },
        h('span', { class: 'swatch', style: `background:#${it.color.toString(16).padStart(6, '0')}` }),
        h('span', { class: 'name' }, it.name, h('small', {}, ` ${S.supplier.price(it.buy)} · in stock ${b.stock[id]}`)),
        ok
          ? h('span', { class: 'stepper' }, this.btn('−', () => change(-1), { small: true, id: `minus-${id}` }), qty, this.btn('+', () => change(1), { small: true, id: `plus-${id}` }))
          : h('span', { class: 'meta' }, S.supplier.locked(it.unlockRep)),
      );
    });
    const cost = orderCost(this.order);
    return h(
      'div',
      {},
      h('h3', {}, S.supplier.heading),
      h('p', { class: 'meta' }, S.supplier.intro),
      ...rows,
      b.pendingOrder
        ? h('p', { class: 'note' }, S.supplier.pending)
        : h(
            'div',
            { class: 'order-total' },
            h('strong', {}, S.supplier.total(cost)),
            this.btn(
              S.supplier.order,
              () => {
                this.actions.order({ ...this.order });
                this.order = { harness: 0, treats: 0, ball: 0, leash: 0 };
              },
              { primary: true, disabled: cost <= 0 || cost > b.cash, id: 'btn-order' },
            ),
          ),
    );
  }

  private yardPanel(b: BusinessState, _save: SaveData): HTMLElement {
    const kinds: YardItemKind[] = ['bowl', 'tunnel', 'fence'];
    const rows = kinds.map((k) => {
      const def = YARD_ITEMS[k];
      const locked = def.unlockRep > b.reputation;
      const maxed = k === 'fence' && b.yardExtensions >= YARD.maxExtensions;
      return h(
        'div',
        { class: `order-row${locked ? ' locked' : ''}` },
        h('span', { class: 'name' }, def.name, h('small', {}, ` ${def.blurb}`)),
        h(
          'span',
          { class: 'stepper' },
          locked ? h('span', { class: 'meta' }, S.supplier.locked(def.unlockRep)) : this.btn(maxed ? S.yard.owned : S.yard.buy(def.cost), () => this.actions.buyYard(k), { small: true, disabled: maxed || b.cash < def.cost, id: `buy-${k}` }),
          def.placeable && b.storage[k] > 0 ? this.btn(S.yard.place(b.storage[k]), () => this.actions.placeYard(k), { small: true, primary: true, id: `place-${k}` }) : '',
        ),
      );
    });
    const dogs = b.daycare.length
      ? b.daycare.map((d) =>
          h(
            'div',
            { class: 'order-row' },
            h('span', { class: `dog-icon ${d.dog} tiny`, 'aria-hidden': 'true' }),
            h('span', { class: 'name' }, DOGS[d.dog].name, h('small', {}, ` ${d.owner}’s dog · ${S.yard.trust(d.trust)}`)),
            this.btn(S.yard.treat, () => this.actions.giveTreat(d.dog), { small: true, disabled: b.stock.treats < 1, id: `treat-${d.dog}` }),
          ),
        )
      : [h('p', { class: 'meta' }, S.yard.noDogs)];
    return h(
      'div',
      {},
      h('h3', {}, S.yard.heading),
      h('p', { class: 'meta' }, S.yard.size(yardWidth(b), yardCapacity(b))),
      h('div', { class: 'condition' }, ...S.yard.condition.slice(1).map((_, i) => h('span', { class: `pip${i < b.yardCondition ? ' on' : ''}` })), h('strong', {}, ' ', S.yard.condition[b.yardCondition])),
      ...(() => {
        const block = tidyBlocked(b);
        return block === 'done'
          ? [h('p', { class: 'note good' }, S.yard.tidyBlocked.done)]
          : [
              this.btn(S.yard.tidy(TIDY_COST), () => this.actions.tidy(), { primary: !block && b.yardCondition < 2, disabled: !!block, id: 'btn-tidy', small: true }),
              block ? h('p', { class: 'note bad' }, S.yard.tidyBlocked[block]) : h('p', { class: 'meta' }, S.yard.conditionNote),
            ];
      })(),
      ...rows,
      h('p', { class: 'meta' }, S.yard.help),
      b.yardExtensions < YARD.maxExtensions ? h('p', { class: 'meta' }, S.lotHint) : '',
      h('h4', {}, S.yard.daycare),
      ...dogs,
    );
  }

  private walkPanel(save: SaveData): HTMLElement {
    if (!save.unlockedDogs.includes(this.dog)) this.dog = 'mixed';
    const choices = (['mixed', 'beagle'] as DogId[]).map((id) => {
      const unlocked = save.unlockedDogs.includes(id);
      const best = save.freeRunBests[`neighborhood:${id}`]?.distance ?? 0;
      return h(
        'button',
        {
          type: 'button',
          class: `dog-choice${this.dog === id ? ' selected' : ''}`,
          disabled: !unlocked,
          'aria-pressed': String(this.dog === id),
          id: `dog-${id}`,
          onClick: () => {
            this.dog = id;
            this.render(this.lastB!, save);
          },
        },
        h('span', { class: `dog-icon ${id}`, 'aria-hidden': 'true' }),
        h('strong', {}, STRINGS.dogNames[id]),
        h('span', { class: 'dog-breed' }, DOGS[id].breed),
        h('span', { class: 'dog-habit' }, unlocked ? DOGS[id].habit : STRINGS.hub.free.lockedDog),
        h('span', { class: 'meta' }, unlocked ? STRINGS.hub.free.best(best) : STRINGS.locked),
      );
    });
    return h(
      'div',
      {},
      h('h3', {}, S.walk.heading),
      h('p', { class: 'meta' }, S.walk.body),
      h('div', { class: 'dog-row single' }, ...choices),
      this.btn(`${STRINGS.freeRun}: ${STRINGS.dogNames[this.dog]}`, () => this.actions.startFree(this.dog), { primary: true, id: 'btn-free' }),
    );
  }

  private menuPanel(): HTMLElement {
    return h(
      'div',
      { class: 'menu' },
      h('h3', {}, S.menu.heading),
      this.btn(S.menu.replayIntro, () => this.actions.replayIntro(), { id: 'btn-intro' }),
      this.btn(STRINGS.controls, () => this.actions.controls()),
      this.btn(STRINGS.settings, () => this.actions.settings()),
      this.btn(S.menu.title, () => this.actions.title()),
    );
  }

  private lastB: BusinessState | null = null;

  /** Render and remember the state (for local re-renders). */
  update(b: BusinessState, save: SaveData): void {
    this.lastB = b;
    this.render(b, save);
  }
}

/** Three dots and a name for how busy the streets are on a job. */
export function levelTag(level: 1 | 2 | 3): HTMLElement {
  return h(
    'p',
    { class: `level level-${level}`, title: S.jobs.levelHint },
    h('span', { class: 'level-dots', 'aria-hidden': 'true' }, ...[1, 2, 3].map((i) => h('span', { class: i <= level ? 'on' : '' }))),
    S.jobs.levels[level - 1],
  );
}
