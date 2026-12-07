// 牌桌渲染 + 事件节奏 + 玩家输入
import { audio, vibrate } from '../audio/audio';
import type { Engine, GameEvent, View } from '../core/engine';
import { canWin } from '../core/melds';
import type { SkillDef } from '../core/skills';
import { N_PLAY, kindName, sortIds } from '../core/tiles';
import type { ClaimOpt, Meld, SelfOpt } from '../core/types';
import { $, SEAT_AVATAR, SEAT_LABEL, WIND, esc, h, sleep } from './dom';
import { fx } from './fx';
import { tileHTML } from './tiles';

export interface MatchInfo {
  handNo: number;
  totalHands: number;
  scores: number[];
  skill: SkillDef | null;
  streak: number;
}

type Resolver<T> = (v: T) => void;

export class TableUI implements View {
  g!: Engine;
  info!: MatchInfo;
  root: HTMLElement;
  layer: HTMLElement;
  speed = 1; // AI 节奏倍率
  stageW = 900;
  autoOn = false;
  toggleAuto?: () => void;
  private freshDiscard: number | null = null;
  private freshDraw: number | null = null;
  private selected: number | null = null;
  private discardResolve: Resolver<number> | null = null;
  private banned = new Set<number>();
  private selfResolve: Resolver<SelfOpt | null> | null = null;
  private pendingDiscard: number | null = null;
  private swapMode: { max: number; picked: Set<number>; resolve: Resolver<number[]> } | null = null;
  private selfPending: { opts: SelfOpt[] } | null = null;
  private respondPending: { tile: number; from: number; opts: ClaimOpt[]; resolve: Resolver<ClaimOpt | null> } | null = null;
  onWin?: (e: Extract<GameEvent, { t: 'win' }>, g: Engine) => Promise<void>;
  onMenu?: () => void;
  onSkillInfo?: () => void;

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = '<div class="tlayer"></div><div class="actions" id="actions"></div><div class="wait-hint" id="wait-hint"></div>';
    this.layer = root.firstElementChild as HTMLElement;
    root.addEventListener('click', (ev) => this.onClick(ev));
  }

  attach(g: Engine, info: MatchInfo) {
    this.g = g;
    this.info = info;
    this.freshDiscard = this.freshDraw = this.selected = null;
    this.pendingDiscard = null;
    this.render();
  }

  // ---------- View：事件节奏 ----------
  async emit(e: GameEvent) {
    const g = this.g;
    const T = (ms: number) => sleep(ms * this.speed);
    switch (e.t) {
      case 'deal':
        this.render();
        audio.clack(0.6);
        await T(500);
        break;
      case 'turn':
        this.render();
        break;
      case 'draw':
        this.freshDraw = e.seat === 0 ? e.id : null;
        if (e.seat === 0) audio.draw();
        this.render();
        if (e.public && e.seat !== 0) {
          fx.floatTile(this.seatAnchor(e.seat), g.k(e.id), '公开摸牌');
          await T(500);
        }
        await T(e.seat === 0 ? 120 : 60);
        break;
      case 'flower':
        this.render();
        audio.flower();
        fx.floatTile(this.seatAnchor(e.seat), g.k(e.id), '补花');
        await T(380);
        break;
      case 'discard':
        this.freshDiscard = e.id;
        this.freshDraw = null;
        this.selected = null;
        this.render();
        audio.clack();
        await T(e.seat === 0 ? 220 : 420);
        break;
      case 'call': {
        this.freshDiscard = null;
        this.render();
        audio.call(e.label);
        vibrate(30);
        fx.stamp(this.seatAnchor(e.seat), e.label + '！', e.label.includes('杠') ? 'gold' : 'jade');
        fx.shake(4);
        await T(700);
        break;
      }
      case 'dice': {
        audio.dice();
        await fx.dice(e.dice, e.ok, `${SEAT_LABEL[e.seat]} 想${e.action}`);
        if (!e.ok) audio.fail();
        await T(300);
        break;
      }
      case 'seal':
        this.render();
        audio.announce();
        fx.stamp(this.seatAnchor(e.seat), '封牌', 'jade');
        await T(900);
        break;
      case 'announce':
        audio.announce();
        await fx.banner(e.text, e.sub, e.tone, e.seat === null ? null : SEAT_LABEL[e.seat]);
        break;
      case 'flip':
        this.render();
        await T(500);
        break;
      case 'reveal':
      case 'dye':
        this.render();
        audio.flower();
        await T(500);
        break;
      case 'win':
        this.render(true);
        if (this.onWin) await this.onWin(e, g);
        this.render();
        break;
      case 'exhaust':
        this.render();
        await fx.banner('流局', '牌墙摸完，无人胡牌', 'jade');
        break;
      case 'update':
        this.render();
        break;
    }
    audio.setIntensity(g.wallLeft < 20 ? 1 : 0);
  }

  seatAnchor(seat: number): { x: number; y: number } {
    const el = $(`.seat-card[data-seat="${seat}"]`, this.root);
    const stage = $('#stage');
    if (!el) return { x: 400, y: 240 };
    const r = el.getBoundingClientRect();
    const s = stage.getBoundingClientRect();
    const scale = s.height / 480;
    return { x: (r.left + r.width / 2 - s.left) / scale, y: (r.top + r.height / 2 - s.top) / scale };
  }

  // ---------- 渲染 ----------
  render(showdown = false) {
    const g = this.g;
    if (!g) return;
    const info = this.info;
    const parts: string[] = [];
    // 顶栏
    const skill = info.skill;
    parts.push(`<div class="topbar">
      <div class="tb-left"><span class="pill">第 <b>${info.handNo + 1}</b>/${info.totalHands} 局</span>
      ${info.streak > 0 ? `<span class="pill hot">连庄 ×${info.streak}</span>` : ''}</div>
      <button class="skill-badge ${skill ? '' : 'none'}" data-act="skill">${skill ? `<i>${skill.code}</i>${esc(skill.name)}` : '无技能'}</button>
      <div class="tb-right"><button class="icon-btn" data-act="auto">${this.autoOn ? '托管中' : '托管'}</button><button class="icon-btn" data-act="menu">☰</button></div>
    </div>`);
    // 中央罗盘
    parts.push(this.compassHTML());
    // 牌河
    for (let s = 0; s < 4; s++) parts.push(this.riverHTML(s));
    // 对手
    for (let s = 1; s < 4; s++) parts.push(this.opponentHTML(s, showdown));
    // 座位卡
    for (let s = 0; s < 4; s++) parts.push(this.seatCardHTML(s));
    // 我的手牌
    parts.push(this.myHandHTML());
    this.layer.innerHTML = parts.join('');
    this.updateWaitHint();
  }

  private compassHTML() {
    const g = this.g;
    const segs = [0, 1, 2, 3]
      .map((s) => {
        const w = WIND[(s - g.dealer + 4) % 4];
        const on = g.current === s && !g.over ? 'on' : '';
        const out = g.players[s].out ? 'out' : '';
        return `<div class="cseg s${s} ${on} ${out} ${s === g.dealer ? 'dealer' : ''}">${w}</div>`;
      })
      .join('');
    const dirArrow = g.dir > 0 ? '⟲' : '⟳';
    return `<div class="compass">${segs}<div class="cmid"><b>${g.wallLeft}</b><small>余牌 ${dirArrow}</small></div></div>`;
  }

  private riverHTML(s: number) {
    const g = this.g;
    const p = g.players[s];
    const tiles = p.discards
      .map((d) => {
        const fresh = d.id === this.freshDiscard ? 'fresh' : '';
        if (d.flipped) return tileHTML(null, `rv ${fresh}`);
        return tileHTML(g.k(d.id), `rv ${fresh} ${g.kindOverride.has(d.id) ? 'dyed' : ''}`);
      })
      .join('');
    const sealed = p.sealed.map((id) => tileHTML(g.k(id), 'rv sealed')).join('');
    return `<div class="river r${s}">${tiles}${sealed}</div>`;
  }

  private meldHTML(m: Meld, cls: string) {
    const g = this.g;
    const ids = m.tiles;
    const parts = ids.map((id, i) => {
      if (m.type === 'agang' && (i === 0 || i === 3)) return tileHTML(null, cls);
      return tileHTML(g.k(id), `${cls} ${id === m.claimed ? 'claimed' : ''}`);
    });
    return `<div class="meld">${parts.join('')}</div>`;
  }

  private opponentHTML(s: number, showdown: boolean) {
    const g = this.g;
    const p = g.players[s];
    const reveal = showdown || g.over;
    const hand = sortIds(p.hand)
      .map((id) => (reveal || p.revealed.includes(id) ? tileHTML(g.k(id), 'opp face') : tileHTML(null, 'opp')))
      .join('');
    const melds = p.melds.map((m) => this.meldHTML(m, 'mini')).join('');
    return `<div class="opp-area o${s} ${p.out ? 'is-out' : ''}"><div class="opp-hand">${hand}</div><div class="opp-melds">${melds}</div></div>`;
  }

  private seatCardHTML(s: number) {
    const g = this.g;
    const p = g.players[s];
    const wind = WIND[(s - g.dealer + 4) % 4];
    const chips: string[] = [];
    if (s === g.dealer) chips.push('<i class="chip dealer">庄</i>');
    if (p.countdown) {
      const name = { huaxian: '花仙', duixian: '对仙', ranshi: '染师' }[p.countdown.type];
      chips.push(`<i class="chip ${p.countdown.failed ? 'dead' : 'hot'}">${name}${p.countdown.failed ? '·失效' : ` ${p.countdown.left}`}</i>`);
    }
    if (g.mem.tree === s) chips.push('<i class="chip gold">大树</i>');
    if (p.lockTarget !== null) chips.push(`<i class="chip">锁${SEAT_AVATAR[p.lockTarget]}</i>`);
    if (p.wins) chips.push(`<i class="chip gold">已胡${p.wins}</i>`);
    if (p.out) chips.push('<i class="chip dead">离场</i>');
    if (g.mem['sealed' + s]) chips.push('<i class="chip jade">已封</i>');
    const flowers = p.flowers.map((id) => tileHTML(g.k(id), `fl ${p.flowersVoid ? 'void' : ''}`)).join('');
    const score = this.info.scores[s] + g.deltas[s];
    return `<div class="seat-card c${s} ${g.current === s && !g.over ? 'turn' : ''}" data-seat="${s}">
      <div class="avatar">${SEAT_AVATAR[s]}<span class="wind">${wind}</span></div>
      <div class="sc-body"><div class="sc-name">${SEAT_LABEL[s]}</div><div class="sc-score ${score < 0 ? 'neg' : ''}">${score}</div></div>
      <div class="sc-chips">${chips.join('')}</div>
      <div class="sc-flowers">${flowers}</div>
    </div>`;
  }

  private myHandHTML() {
    const g = this.g;
    const p = g.players[0];
    let ids = sortIds(p.hand);
    const drawn = this.freshDraw !== null && ids.includes(this.freshDraw) && p.hand.length % 3 === 2 ? this.freshDraw : null;
    if (drawn !== null) ids = [...ids.filter((x) => x !== drawn), drawn];
    const n = ids.length + p.melds.reduce((a, m) => a + m.tiles.length * 0.74, 0);
    const avail = this.stageW - 40;
    const tw = Math.max(34, Math.min(56, Math.floor(avail / (n + 1))));
    const tiles = ids
      .map((id) => {
        const cls = [
          'hand',
          id === drawn ? 'drawn' : '',
          id === this.selected ? 'sel' : '',
          this.banned.has(id) && this.discardResolve ? 'banned' : '',
          this.swapMode?.picked.has(id) ? 'picked' : '',
          p.revealed.includes(id) ? 'shown' : '',
          g.kindOverride.has(id) ? 'dyed' : '',
        ].join(' ');
        return tileHTML(g.k(id), cls, `data-id="${id}"`);
      })
      .join('');
    const melds = p.melds.map((m) => this.meldHTML(m, 'mymeld')).join('');
    const active = this.discardResolve || this.selfResolve || this.swapMode ? 'active' : '';
    return `<div class="my-hand ${active}" style="--tw:${tw}px"><div class="mh-tiles">${tiles}</div><div class="mh-melds">${melds}</div></div>`;
  }

  // 选中一张牌时，提示打掉它后听哪些牌
  private updateWaitHint() {
    const el = $('#wait-hint', this.root);
    if (!el) return;
    const g = this.g;
    const p = g.players[0];
    if (this.selected === null || !p.hand.includes(this.selected) || p.hand.length % 3 !== 2) {
      el.innerHTML = '';
      return;
    }
    const rest = p.hand.filter((x) => x !== this.selected);
    const c = g.counts(rest);
    const vis = g.visibleCounts(0);
    const waits: string[] = [];
    for (let k = 0; k < N_PLAY; k++) {
      c[k]++;
      if (canWin(c, g.need(0), g.cr, g.sevenPairsOk(0))) waits.push(`${tileHTML(k, 'wt')}<em>${Math.max(0, 4 - vis[k] - (this.g.k(this.selected) === k ? 1 : 0))}</em>`);
      c[k]--;
    }
    el.innerHTML = waits.length ? `<span>听</span>${waits.join('')}` : '';
  }

  // ---------- 输入 ----------
  private onClick(ev: Event) {
    const target = ev.target as HTMLElement;
    const act = target.closest('[data-act]') as HTMLElement | null;
    if (act) {
      const a = act.dataset.act!;
      audio.tap();
      if (a === 'menu') this.onMenu?.();
      else if (a === 'skill') this.onSkillInfo?.();
      else if (a === 'auto') this.toggleAuto?.();
      return;
    }
    const tile = target.closest('.tile.hand') as HTMLElement | null;
    if (!tile) return;
    const id = Number(tile.dataset.id);
    if (this.swapMode) {
      const sm = this.swapMode;
      if (sm.picked.has(id)) sm.picked.delete(id);
      else if (sm.picked.size < sm.max) sm.picked.add(id);
      audio.select();
      this.render();
      this.renderSwapBar();
      return;
    }
    if (!this.discardResolve && !this.selfResolve) return;
    if (this.banned.has(id) && this.discardResolve) {
      fx.toast('这张本回合不能打');
      audio.fail();
      return;
    }
    if (this.selected === id) {
      this.confirmDiscard(id);
    } else {
      this.selected = id;
      audio.select();
      this.render();
    }
  }

  private confirmDiscard(id: number) {
    this.selected = null;
    if (this.selfResolve) {
      const r = this.selfResolve;
      this.selfResolve = null;
      this.pendingDiscard = id;
      this.clearActions();
      r(null);
      return;
    }
    if (this.discardResolve) {
      const r = this.discardResolve;
      this.discardResolve = null;
      this.banned.clear();
      r(id);
    }
  }

  clearActions() {
    const a = $('#actions', this.root);
    if (a) a.innerHTML = '';
  }

  private setActions(btns: { label: string; cls: string; tiles?: number[]; on: () => void }[]) {
    const a = $('#actions', this.root);
    a.innerHTML = '';
    for (const b of btns) {
      const el = h(`<button class="act ${b.cls}">${b.tiles ? `<span class="act-tiles">${b.tiles.map((k) => tileHTML(k, 'at')).join('')}</span>` : ''}<span>${b.label}</span></button>`);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.tap();
        b.on();
      });
      a.appendChild(el);
    }
  }

  // 人类：自身行动
  selfAction(opts: SelfOpt[]): Promise<SelfOpt | null> {
    return new Promise((resolve) => {
      this.selfResolve = resolve;
      this.selfPending = { opts };
      const done = (v: SelfOpt | null) => {
        this.selfResolve = null;
        this.selfPending = null;
        this.clearActions();
        resolve(v);
      };
      const btns = opts.map((o) => {
        if (o.type === 'zimo') return { label: '自摸', cls: 'hu', on: () => done(o) };
        if (o.type === 'angang') return { label: '暗杠', cls: 'gang', tiles: [o.kind], on: () => done(o) };
        if (o.type === 'bgang') return { label: '加杠', cls: 'gang', tiles: [this.g.k(o.id)], on: () => done(o) };
        return { label: o.what === 'duixian' ? '亮对·成为对仙' : `亮${['万', '筒', '条'][o.suit!]}·成为染师`, cls: 'skill', on: () => done(o) };
      });
      btns.push({ label: '过', cls: 'pass', on: () => done(null) } as any);
      this.setActions(btns);
      if (opts.some((o) => o.type === 'zimo')) vibrate([20, 40, 20]);
      this.render();
    });
  }

  discard(banned: Set<number>): Promise<number> {
    if (this.pendingDiscard !== null && this.g.players[0].hand.includes(this.pendingDiscard) && !banned.has(this.pendingDiscard)) {
      const id = this.pendingDiscard;
      this.pendingDiscard = null;
      return Promise.resolve(id);
    }
    this.pendingDiscard = null;
    return new Promise((resolve) => {
      this.banned = banned;
      this.discardResolve = resolve;
      this.render();
    });
  }

  respond(tile: number, from: number, opts: ClaimOpt[]): Promise<ClaimOpt | null> {
    return new Promise((resolve) => {
      const done = (v: ClaimOpt | null) => {
        this.respondPending = null;
        this.clearActions();
        resolve(v);
      };
      this.respondPending = { tile, from, opts, resolve: done };
      const k = this.g.k(tile);
      const btns = opts.map((o) => {
        if (o.type === 'hu') return { label: o.seal ? '封牌' : '胡', cls: 'hu', tiles: [k], on: () => done(o) };
        if (o.type === 'gang') return { label: '杠', cls: 'gang', tiles: [k, k, k, k], on: () => done(o) };
        if (o.type === 'peng') return { label: o.pattern.type === 'pung' ? '碰' : o.pattern.type === 'tri' ? '三色碰' : '归一碰', cls: 'peng', tiles: o.pattern.kinds, on: () => done(o) };
        return { label: '吃', cls: 'chi', tiles: o.pattern.kinds, on: () => done(o) };
      });
      btns.push({ label: '过', cls: 'pass', on: () => done(null) } as any);
      this.setActions(btns);
      if (opts.some((o) => o.type === 'hu')) vibrate([20, 40, 20]);
      fx.pointAt(this.freshDiscard);
    });
  }

  pickSwap(max: number): Promise<number[]> {
    return new Promise((resolve) => {
      this.swapMode = { max, picked: new Set(), resolve };
      this.render();
      this.renderSwapBar();
    });
  }
  private renderSwapBar() {
    const sm = this.swapMode!;
    this.setActions([
      {
        label: `洗回 ${sm.picked.size} 张`,
        cls: 'skill',
        on: () => {
          const ids = [...sm.picked];
          this.swapMode = null;
          this.clearActions();
          sm.resolve(ids);
          this.render();
        },
      },
      {
        label: '不换',
        cls: 'pass',
        on: () => {
          this.swapMode = null;
          this.clearActions();
          sm.resolve([]);
          this.render();
        },
      },
    ]);
    fx.toast(`局部整容：点选至多 ${sm.max} 张洗回牌墙`);
  }

  // 托管接管时取出所有等待中的输入，交给 AI 处理
  cancelPending() {
    const r = {
      self: this.selfResolve && this.selfPending ? { resolve: this.selfResolve, opts: this.selfPending.opts } : null,
      discard: this.discardResolve ? { resolve: this.discardResolve, banned: this.banned } : null,
      respond: this.respondPending,
      swap: this.swapMode ? { resolve: this.swapMode.resolve, max: this.swapMode.max } : null,
    };
    this.selfResolve = null;
    this.selfPending = null;
    this.discardResolve = null;
    this.respondPending = null;
    this.swapMode = null;
    this.selected = null;
    this.banned = new Set();
    this.clearActions();
    return r;
  }
}

export { kindName };
