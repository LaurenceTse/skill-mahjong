// 一盘牌的完整流程。技能只能通过 SkillHooks 介入，引擎不认识具体技能编号。
import { canWin, chiOptions, compileRules, Compiled, Pattern, shanten, specialPengOptions } from './melds';
import { Rng } from './rng';
import { evaluateCandidates, finalize } from './scoring';
import type { SkillDef } from './skills';
import { N_PLAY, TOTAL_TILES, allTileIds, isFlowerKind, isWind, kindOf } from './tiles';
import type {
  Breakdown,
  ClaimOpt,
  HandResult,
  Meld,
  Payment,
  PlayerState,
  SelfOpt,
  WinCtx,
  WinRecord,
} from './types';

export type Question =
  | { type: 'pickDraw'; ids: number[] } // 返回下标
  | { type: 'wallIndex'; count: number } // 返回下标
  | { type: 'dye'; id: number; toKind: number } // 0/1
  | { type: 'redeal' } // 0 保留 / 1 重发
  | { type: 'swap'; max: number } // 返回 id[]
  | { type: 'cancelWin'; winner: number; tile: number; options: { skill: string; ids: number[] }[] }
  | { type: 'betray' }
  | { type: 'sacrifice'; winner: number }; // 0/1

export interface Controller {
  selfAction(g: Engine, seat: number, opts: SelfOpt[]): Promise<SelfOpt | null>;
  discard(g: Engine, seat: number, banned: Set<number>): Promise<number>;
  respond(g: Engine, seat: number, tile: number, from: number, opts: ClaimOpt[]): Promise<ClaimOpt | null>;
  ask(g: Engine, seat: number, q: Question): Promise<any>;
}

export type GameEvent =
  | { t: 'window'; from: number; id: number; seats: number[] }
  | { t: 'team'; teams: (number | null)[]; roles: (string | null)[] }
  | { t: 'cancel'; seat: number; winner: number; tile: number; skill: string; ids: number[] }
  | { t: 'betray'; seat: number }
  | { t: 'ting'; seat: number }
  | { t: 'qiao'; seat: number }
  | { t: 'snatch'; seat: number; losers: number[]; label: string; from: number }
  | { t: 'exit'; seat: number }
  | { t: 'rascal'; seat: number; rascal: number }
  | { t: 'deal' }
  | { t: 'turn'; seat: number }
  | { t: 'draw'; seat: number; id: number; source: 'top' | 'tail' | 'any'; public: boolean }
  | { t: 'flower'; seat: number; id: number }
  | { t: 'discard'; seat: number; id: number }
  | { t: 'call'; seat: number; meld: Meld; from: number | null; label: string }
  | { t: 'bao'; seat: number; by: number }
  | { t: 'dice'; seat: number; dice: [number, number]; ok: boolean; action: string }
  | { t: 'seal'; seat: number; id: number }
  | { t: 'win'; record: WinRecord; index: number }
  | { t: 'announce'; seat: number | null; text: string; sub?: string; tone?: 'gold' | 'red' | 'jade' }
  | { t: 'flip' }
  | { t: 'dye'; seat: number; id: number; kind: number }
  | { t: 'reveal'; seat: number; ids: number[] }
  | { t: 'exhaust' }
  | { t: 'update' };

export interface View {
  emit(e: GameEvent): Promise<void>;
}

export interface HandConfig {
  seed: number;
  dealer: number;
  skill: SkillDef | null;
  controllers: Controller[];
  view?: View;
  prevWinner?: number | null;
  handNo?: number;
}

interface Next {
  seat: number;
  draw: number;
  mode: 'normal' | 'call' | 'gang';
  calledFrom?: number;
}

const END = Symbol('end');
type TurnResult = Next | typeof END;

export class Engine {
  rng: Rng;
  wall: number[] = [];
  players: PlayerState[] = [];
  dealer: number;
  skill: SkillDef | null;
  ctrl: Controller[];
  view: View;
  cr: Compiled;
  dir = 1;
  over = false;
  wins: WinRecord[] = [];
  deltas = [0, 0, 0, 0];
  kindOverride = new Map<number, number>();
  anyCall = false;
  anyDiscard = false;
  current = 0;
  prevWinner: number | null;
  handNo: number;
  mem: Record<string, any> = {}; // 技能自用状态
  log: string[] = [];
  removed: number[] = []; // 移出牌局的牌（封牌、取消等）
  drawsTaken = [0, 0, 0, 0];
  exhausted = false;
  specialEnd: WinRecord | null = null;

  constructor(cfg: HandConfig) {
    this.rng = new Rng(cfg.seed);
    this.dealer = cfg.dealer;
    this.skill = cfg.skill;
    this.ctrl = cfg.controllers;
    this.view = cfg.view || { emit: async () => {} };
    this.cr = compileRules(cfg.skill?.hooks.meldRules || {});
    this.prevWinner = cfg.prevWinner ?? null;
    this.handNo = cfg.handNo ?? 0;
    for (let s = 0; s < 4; s++) {
      this.players.push({
        seat: s,
        qiao: false,
        qiaoWaits: [],
        role: null,
        hand: [],
        melds: [],
        flowers: [],
        discards: [],
        sealed: [],
        wins: 0,
        out: false,
        revealed: [],
        lockTarget: null,
        claimsFrom: [0, 0, 0, 0],
        countdown: null,
        noSevenPairs: false,
        noFlush: false,
        flowersVoid: false,
        uncalledDiscards: 0,
        callsMade: 0,
        extraDrawUsed: false,
      });
    }
  }

  // ---------- 基础工具 ----------
  get hooks() {
    return this.skill?.hooks || {};
  }
  teamOf(seat: number): number | null {
    return this.hooks.teamOf?.(this, seat) ?? null;
  }
  allies(seat: number): number[] {
    const team = this.teamOf(seat);
    return team === null ? [] : [0, 1, 2, 3].filter(s => s !== seat && this.teamOf(s) === team);
  }
  async emitTeams() {
    await this.emit({ t: 'team', teams: this.players.map(p => this.teamOf(p.seat)), roles: this.players.map(p => p.role) });
  }
  k(id: number): number {
    return this.kindOverride.get(id) ?? kindOf(id);
  }
  counts(ids: number[]): number[] {
    const c = new Array(N_PLAY).fill(0);
    for (const id of ids) {
      const k = this.k(id);
      if (k < N_PLAY) c[k]++;
    }
    return c;
  }
  need(seat: number) {
    return 4 - this.players[seat].melds.length;
  }
  sevenPairsOk(seat: number) {
    const p = this.players[seat];
    return p.melds.length === 0 && !p.noSevenPairs;
  }
  active(seat: number) {
    return !this.players[seat].out;
  }
  activeSeats(): number[] {
    return [0, 1, 2, 3].filter((s) => this.active(s));
  }
  nextSeat(seat: number, dir = this.dir): number {
    let s = seat;
    for (let i = 0; i < 4; i++) {
      s = (s + dir + 4) % 4;
      if (this.active(s)) return s;
    }
    return seat;
  }
  // 从 seat 的下家开始的行动顺序
  orderFrom(seat: number): number[] {
    const res: number[] = [];
    let s = seat;
    for (let i = 0; i < 3; i++) {
      s = (s + this.dir + 4) % 4;
      if (this.active(s)) res.push(s);
    }
    return res;
  }
  get wallLeft() {
    return this.wall.length;
  }
  async emit(e: GameEvent) {
    await this.view.emit(e);
  }
  announce(text: string, sub?: string, seat: number | null = null, tone: 'gold' | 'red' | 'jade' = 'gold') {
    return this.emit({ t: 'announce', seat, text, sub, tone });
  }
  shantenOf(seat: number, ids = this.players[seat].hand): number {
    return shanten(this.counts(ids), this.need(seat), this.cr, this.sevenPairsOk(seat));
  }
  // 对某座位而言可见的牌种数量（用于 AI 估算剩余张数）
  visibleCounts(seat: number): number[] {
    const c = new Array(N_PLAY).fill(0);
    const add = (id: number) => {
      const k = this.k(id);
      if (k < N_PLAY) c[k]++;
    };
    for (const p of this.players) {
      for (const d of p.discards) if (!d.flipped) add(d.id);
      for (const m of p.melds) m.tiles.forEach(add);
      p.sealed.forEach(add);
      if (p.seat !== seat) p.revealed.forEach(add);
    }
    this.players[seat].hand.forEach(add);
    return c;
  }
  tileConservation(): number {
    let n = this.wall.length + this.removed.length;
    for (const p of this.players) {
      n += p.hand.length + p.flowers.length + p.discards.length + p.sealed.length;
      for (const m of p.melds) n += m.tiles.length;
    }
    return n + (this.mem.wonTiles?.length || 0);
  }

  // ---------- 开局 ----------
  async setup() {
    this.wall = this.rng.shuffle(allTileIds());
    for (let r = 0; r < 13; r++) for (let i = 0; i < 4; i++) this.players[(this.dealer + i) % 4].hand.push(this.wall.shift()!);
    this.players[this.dealer].hand.push(this.wall.shift()!);
    // 起手补花
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < 4; i++) {
        const p = this.players[(this.dealer + i) % 4];
        for (const id of p.hand.slice()) {
          if (isFlowerKind(this.k(id))) {
            p.hand.splice(p.hand.indexOf(id), 1);
            p.flowers.push(id);
            p.hand.push(this.wall.pop()!);
            changed = true;
          }
        }
      }
    }
    await this.emit({ t: 'deal' });
    if (this.hooks.setup) await this.hooks.setup(this);
    for (let s = 0; s < 4; s++) this.checkFlowerFairy(s);
  }

  // ---------- 摸牌 ----------
  private async takeFromWall(seat: number, source: 'top' | 'tail' | 'any'): Promise<number | null> {
    if (this.wall.length === 0) return null;
    if (source === 'tail') return this.wall.pop()!;
    if (source === 'any' && this.wall.length > 1) {
      const idx = await this.ctrl[seat].ask(this, seat, { type: 'wallIndex', count: this.wall.length });
      const i = Math.max(0, Math.min(this.wall.length - 1, idx | 0));
      return this.wall.splice(i, 1)[0];
    }
    return this.wall.shift()!;
  }

  // 摸到花牌自动补花（牌尾），返回最终入手的牌
  async drawResolved(seat: number, source: 'top' | 'tail' | 'any', normal: boolean, substitute = true): Promise<number | null> {
    const p = this.players[seat];
    let id: number | null;
    if (normal && substitute && this.hooks.normalDraw) return this.hooks.normalDraw(this, seat);
    if (normal && this.hooks.pickDraw && this.wall.length >= 2) {
      const n = this.hooks.pickDraw(this, seat);
      if (n > 1) {
        const ids = this.wall.slice(0, n);
        const idx = await this.ctrl[seat].ask(this, seat, { type: 'pickDraw', ids });
        const chosen = ids[Math.max(0, Math.min(ids.length - 1, idx | 0))];
        this.wall.splice(this.wall.indexOf(chosen), 1);
        id = chosen;
      } else id = await this.takeFromWall(seat, source);
    } else id = await this.takeFromWall(seat, source);
    let src = source;
    while (id !== null) {
      const pub = !!this.hooks.publicDraw?.(this, seat, normal);
      p.hand.push(id);
      await this.emit({ t: 'draw', seat, id, source: src, public: pub });
      if (!isFlowerKind(this.k(id))) return id;
      p.hand.splice(p.hand.indexOf(id), 1);
      p.flowers.push(id);
      await this.emit({ t: 'flower', seat, id });
      this.checkFlowerFairy(seat);
      src = 'tail';
      id = await this.takeFromWall(seat, 'tail');
    }
    return null;
  }

  checkFlowerFairy(seat: number) {
    this.hooks.onFlowers?.(this, seat);
  }

  // ---------- 主循环 ----------
  async run(): Promise<HandResult> {
    await this.setup();
    let next: TurnResult = { seat: this.dealer, draw: 0, mode: 'normal' };
    let guard = 0;
    while (!this.over && next !== END) {
      if (++guard > 2000) throw new Error('turn loop guard');
      next = await this.turn(next);
    }
    return this.result();
  }

  result(): HandResult {
    const first = this.wins[0];
    return {
      wins: this.wins,
      deltas: this.deltas,
      drawGame: this.wins.length === 0,
      dealerWon: !!first && (first.ctx.seat === this.dealer || this.allies(first.ctx.seat).includes(this.dealer)),
      firstWinner: first ? first.ctx.seat : null,
    };
  }

  private async exhaust(): Promise<TurnResult> {
    this.exhausted = true;
    this.over = true;
    await this.emit({ t: 'exhaust' });
    return END;
  }

  normalDrawCount(seat: number): number {
    return this.hooks.drawCount?.(this, seat) ?? 1;
  }

  private async turn(next: Next): Promise<TurnResult> {
    const seat = next.seat;
    const p = this.players[seat];
    this.current = seat;
    await this.emit({ t: 'turn', seat });
    const fresh = new Set<number>();
    let gangFlower = false;
    let lastDrawn: number | null = null;
    const isFirstDealerTurn = next.mode === 'normal' && next.draw === 0;

    if (next.mode === 'normal') {
      if (this.hooks.onTurnStart) {
        const r = await this.hooks.onTurnStart(this, seat);
        if (r === 'end') return END;
      }
      const replacement = !p.qiao && !isFirstDealerTurn && await this.hooks.beforeNormalDraw?.(this, seat) === 'replacement';
      const n = isFirstDealerTurn ? 0 : replacement ? 1 : this.normalDrawCount(seat);
      gangFlower = replacement;
      for (let i = 0; i < n; i++) {
        const id = await this.drawResolved(seat, replacement ? 'tail' : this.hooks.drawSource?.(this, seat) || 'top', !replacement);
        if (id === null) return this.exhaust();
        fresh.add(id);
        lastDrawn = id;
        if (this.hooks.afterNormalDraw) await this.hooks.afterNormalDraw(this, seat, id);
      }
      if (n > 0) this.drawsTaken[seat]++;
    } else if (next.mode === 'gang') {
      const id = await this.drawResolved(seat, 'tail', false);
      if (id === null) return this.exhaust();
      lastDrawn = id;
      gangFlower = true;
    } else if (next.draw > 0) {
      for (let i = 0; i < next.draw; i++) {
        const id = await this.drawResolved(seat, 'top', false);
        if (id === null) return this.exhaust();
        lastDrawn = id;
      }
    }
    if (lastDrawn === null && p.hand.length) lastDrawn = p.hand[p.hand.length - 1];

    let declaringQiao = false;
    let qiaoOffered = false;
    // 自身行动：自摸 / 暗杠 / 加杠 / 宣告
    for (let loop = 0; loop < 12; loop++) {
      const opts = this.selfOptions(seat, next.mode === 'normal' || next.mode === 'gang' || next.draw > 0, next.mode === 'normal', lastDrawn);
      if (opts.some(o => o.type === 'qiao')) qiaoOffered = true;
      if (!opts.length) break;
      const choice = await this.ctrl[seat].selfAction(this, seat, opts);
      if (!choice) break;
      if (choice.type === 'zimo') {
        const ctx: WinCtx = {
          seat,
          tile: lastDrawn ?? p.hand[p.hand.length - 1],
          selfDraw: true,
          from: null,
          gangFlower,
          lastTile: this.wall.length === 0,
          robbing: false,
          ...this.openingWin(seat),
        };
        const r = await this.declareWin(ctx);
        if (r === 'end') return END;
        if (r === 'sealed' || r === 'cancelled') {
          return this.afterTurnNext(seat, next);
        }
        // 续战：胡牌后继续
        if (p.out) return { seat: this.nextSeat(seat), draw: this.normalDrawCount(this.nextSeat(seat)), mode: 'normal' };
        break; // 留在场上：进入出牌阶段（若有多余牌）
      }
      if (choice.type === 'qiao') {
        declaringQiao = true;
        p.qiao = true;
        await this.emit({ t: 'qiao', seat });
        break;
      }
      if (choice.type === 'declare') {
        await this.hooks.onDeclare?.(this, seat, choice);
        continue;
      }
      if (choice.type === 'angang' || choice.type === 'bgang') {
        if (this.hooks.claimGate && !(await this.hooks.claimGate(this, seat, '杠'))) continue;
        if (choice.type === 'angang') {
          const ids = p.hand.filter((id) => this.k(id) === choice.kind).slice(0, 4);
          p.hand = p.hand.filter((id) => !ids.includes(id));
          const meld: Meld = { type: 'agang', pattern: { kinds: [choice.kind, choice.kind, choice.kind], type: 'pung' }, tiles: ids, from: null, claimed: null };
          p.melds.push(meld);
          await this.emit({ t: 'call', seat, meld, from: null, label: '暗杠' });
        } else {
          const meld = p.melds[choice.meldIndex];
          // 抢杠胡
          const robbed = await this.robKong(seat, choice.id);
          if (robbed) return robbed;
          p.hand.splice(p.hand.indexOf(choice.id), 1);
          meld.type = 'bgang';
          meld.tiles.push(choice.id);
          await this.emit({ t: 'call', seat, meld, from: meld.from, label: '加杠' });
        }
        const id = await this.drawResolved(seat, 'tail', false);
        if (id === null) return this.exhaust();
        lastDrawn = id;
        gangFlower = true;
        continue;
      }
    }

    // 出牌阶段
    const huOnly = next.mode !== 'normal' && !!this.hooks.callTurnHuOnly?.(this, seat);
    const discards: number[] = [];
    const full = 3 * this.need(seat) + 1;
    let count = p.hand.length - full;
    while (count-- > 0) {
      // Extra-draw skills may reach the declaration size only after surplus discards.
      if (!qiaoOffered && this.selfOptions(seat, false).some(o => o.type === 'qiao')) {
        qiaoOffered = true;
        const choice = await this.ctrl[seat].selfAction(this, seat, [{ type: 'qiao' }]);
        if (choice?.type === 'qiao') {
          declaringQiao = true;
          p.qiao = true;
          await this.emit({ t: 'qiao', seat });
        }
      }
      const banned = new Set<number>();
      if (next.mode === 'normal') this.hooks.bannedDiscards?.(this, seat, fresh, banned);
      if (banned.size >= p.hand.length) banned.clear();
      // Core qiao restrictions take precedence over skill discard preferences.
      if (declaringQiao) {
        banned.clear();
        for (const x of p.hand) if (this.shantenOf(seat, p.hand.filter(id => id !== x)) !== 0) banned.add(x);
      } else if (p.qiao) {
        banned.clear();
        for (const x of p.hand) if (x !== lastDrawn && !fresh.has(x)) banned.add(x);
      }
      let id = await this.ctrl[seat].discard(this, seat, banned);
      if (!p.hand.includes(id) || banned.has(id)) id = p.hand.find((x) => !banned.has(x))!;
      p.hand.splice(p.hand.indexOf(id), 1);
      fresh.delete(id);
      if (id === lastDrawn) lastDrawn = null;
      if (declaringQiao) {
        p.qiaoWaits = this.waitKinds(seat);
        declaringQiao = false;
      }
      p.discards.push({ id, flipped: false });
      p.revealed = p.revealed.filter((x) => x !== id);
      this.anyDiscard = true;
      discards.push(id);
      await this.emit({ t: 'discard', seat, id });
    }

    if (next.mode === 'normal' && this.hooks.afterNormalTurn) await this.hooks.afterNormalTurn(this, seat);

    // 响应窗口（多张弃牌依次）
    for (const id of discards) {
      const r = await this.responseWindow(seat, id, huOnly);
      if (r) return r;
    }
    for (const id of discards) {
      if (this.hooks.onDiscardSettled) {
        const r = await this.hooks.onDiscardSettled(this, seat, id);
        if (r === 'end') {
          this.over = true;
          return END;
        }
      }
    }
    return this.afterTurnNext(seat, next);
  }

  private afterTurnNext(seat: number, next: Next): Next {
    let ns: number | undefined;
    if (next.mode !== 'normal' && this.hooks.afterCallTurn) ns = this.hooks.afterCallTurn(this, seat, next.calledFrom ?? null);
    if (ns === undefined || !this.active(ns)) ns = this.nextSeat(seat);
    return { seat: ns, draw: this.normalDrawCount(ns), mode: 'normal' };
  }

  // 可自摸判断：允许手里多出 extra 张（多摸多打技能）
  winSubset(seat: number): number[] | null {
    const p = this.players[seat];
    const need = this.need(seat);
    const target = 3 * need + 2;
    const extra = p.hand.length - target;
    if (extra < 0) return null;
    const c = this.counts(p.hand);
    const sp = this.sevenPairsOk(seat);
    if (extra === 0) return canWin(c, need, this.cr, sp) ? p.hand.slice() : null;
    // 枚举移除 extra 张
    const kinds = [...new Set(p.hand.map((id) => this.k(id)))].sort((a, b) => a - b);
    const removed: number[] = [];
    const rec = (start: number, left: number): boolean => {
      if (left === 0) return canWin(c, need, this.cr, sp);
      for (let i = start; i < kinds.length; i++) {
        const k = kinds[i];
        if (c[k] === 0) continue;
        c[k]--;
        removed.push(k);
        if (rec(i, left - 1)) return true;
        removed.pop();
        c[k]++;
      }
      return false;
    };
    if (!rec(0, extra)) return null;
    const keep = p.hand.slice();
    for (const k of removed) {
      const idx = keep.findIndex((id) => this.k(id) === k);
      keep.splice(idx, 1);
    }
    return keep;
  }

  private openingWin(seat: number) {
    return {
      heaven: seat === this.dealer && !this.anyDiscard && !this.anyCall,
      earth: seat !== this.dealer && this.drawsTaken[seat] === 1 && !this.anyCall && this.players[seat].discards.length === 0,
    };
  }

  private waitKinds(seat: number): number[] {
    const c = this.counts(this.players[seat].hand);
    const waits: number[] = [];
    for (let k = 0; k < N_PLAY; k++) {
      if (c[k] >= 4) continue;
      c[k]++;
      if (canWin(c, this.need(seat), this.cr, this.sevenPairsOk(seat))) waits.push(k);
      c[k]--;
    }
    return waits;
  }

  selfOptions(seat: number, drew: boolean, normal = true, drawnId: number | null = null): SelfOpt[] {
    const p = this.players[seat];
    const opts: SelfOpt[] = [];
    const { heaven, earth } = this.openingWin(seat);
    if (drew && (p.qiao || heaven || earth) && this.winSubset(seat) && (this.hooks.canHu?.(this, seat, null) ?? true)) opts.push({ type: 'zimo' });
    if (!p.qiao && p.hand.length === 3 * this.need(seat) + 2 && p.hand.some(id => this.shantenOf(seat, p.hand.filter(x => x !== id)) === 0)) opts.push({ type: 'qiao' });
    const callsOk = !p.qiao && (this.hooks.canCall?.(this, seat) ?? true);
    if (callsOk && this.wall.length > 0 && p.hand.length >= 3 * this.need(seat) + 2) {
      const c = this.counts(p.hand);
      for (let k = 0; k < N_PLAY; k++) if (c[k] === 4) opts.push({ type: 'angang', kind: k });
      p.melds.forEach((m, i) => {
        if (m.type === 'peng' && m.pattern.type === 'pung') {
          const id = p.hand.find((x) => this.k(x) === m.pattern.kinds[0]);
          if (id !== undefined) opts.push({ type: 'bgang', meldIndex: i, id });
        }
      });
    }
    // 敲后：只用刚摸到的那张杠，且不改变听牌（碰过的刻子加杠总是不改听）
    if (p.qiao && drew && drawnId !== null && p.hand.includes(drawnId) && this.wall.length > 0) {
      const k = this.k(drawnId);
      const mi = p.melds.findIndex((m) => m.type === 'peng' && m.pattern.type === 'pung' && m.pattern.kinds[0] === k);
      if (mi >= 0) opts.push({ type: 'bgang', meldIndex: mi, id: drawnId });
      else if (k < N_PLAY && this.counts(p.hand)[k] === 4) {
        const hand = p.hand;
        p.hand = hand.filter((id) => this.k(id) !== k);
        p.melds.push({ type: 'agang', pattern: { kinds: [k, k, k], type: 'pung' }, tiles: [], from: null, claimed: null });
        const w = this.waitKinds(seat);
        p.melds.pop(); p.hand = hand;
        const same = w.length > 0 && w.length === p.qiaoWaits.length && w.every((x) => p.qiaoWaits.includes(x));
        if (same) opts.push({ type: 'angang', kind: k });
      }
    }
    if (!p.qiao && this.hooks.declareOptions && !this.hooks.beforeNormalDraw) opts.push(...this.hooks.declareOptions(this, seat, normal));
    return opts;
  }

  canRon(seat: number, from: number, id: number): boolean {
    const p = this.players[seat];
    if (p.out || !p.qiao) return false;
    if (!(this.hooks.canHu?.(this, seat, from) ?? true)) return false;
    const c = this.counts(p.hand);
    const k = this.k(id);
    if (k >= N_PLAY) return false;
    c[k]++;
    if (!canWin(c, this.need(seat), this.cr, this.sevenPairsOk(seat))) return false;
    if ((p.flowersVoid ? 0 : p.flowers.length) !== 1) return true;
    const ctx: WinCtx = { seat, tile: id, from, selfDraw: false, gangFlower: false, lastTile: false, robbing: false, heaven: false, earth: false };
    return evaluateCandidates({
      concealed: [...p.hand, id].map(x => this.k(x)), melds: p.melds,
      meldKinds: p.melds.map(m => m.tiles.map(x => this.k(x))),
      flowers: p.flowers, flowerCount: 1, winKind: k, ctx,
      isDealer: seat === this.dealer, cr: this.cr,
      sevenPairsAllowed: this.sevenPairsOk(seat), flushAllowed: !p.noFlush,
    }).some(({ features: f }) => f.qing || f.hun || f.ziyise || f.pengpeng || f.sevenPairs || f.diaoche);
  }

  claimOptions(seat: number, from: number, id: number, huOnly: boolean): ClaimOpt[] {
    const p = this.players[seat];
    if (p.out) return [];
    const opts: ClaimOpt[] = [];
    if (this.canRon(seat, from, id)) opts.push({ type: 'hu', seal: !!this.hooks.mustSeal?.(this, seat) });
    if (p.qiao || huOnly || this.wall.length === 0) return opts;
    if (!(this.hooks.canCall?.(this, seat) ?? true)) return opts;
    const c = this.counts(p.hand);
    const k = this.k(id);
    if (c[k] >= 3) opts.push({ type: 'gang' });
    if (c[k] >= 2) opts.push({ type: 'peng', use: [k, k], pattern: { kinds: [k, k, k], type: 'pung' } });
    for (const o of specialPengOptions(c, k, this.cr)) opts.push({ type: 'peng', use: o.use, pattern: o.pattern });
    const chiOk = this.hooks.canChi?.(this, seat, from) ?? seat === this.nextSeat(from);
    if (chiOk) for (const o of chiOptions(c, k, this.cr)) opts.push({ type: 'chi', use: o.use, pattern: o.pattern });
    return opts;
  }

  private async robKong(seat: number, id: number): Promise<TurnResult | null> {
    for (const s of this.orderFrom(seat)) {
      if (!this.canRon(s, seat, id)) continue;
      const choice = await this.ctrl[s].respond(this, s, id, seat, [{ type: 'hu' }]);
      if (choice?.type === 'hu') {
        const p = this.players[seat];
        p.hand.splice(p.hand.indexOf(id), 1);
        p.discards.push({ id, flipped: false });
        const r = await this.declareWin({
          seat: s,
          tile: id,
          selfDraw: false,
          from: seat,
          gangFlower: false,
          lastTile: false,
          robbing: true,
          heaven: false,
          earth: false,
        });
        if (r === 'end') return END;
        // 续战 / 封牌：加杠作废，从抢杠者下家继续
        const ns = this.nextSeat((r === 'sealed' || r === 'cancelled') ? seat : s);
        return { seat: ns, draw: this.normalDrawCount(ns), mode: 'normal' };
      }
    }
    return null;
  }

  private async responseWindow(from: number, id: number, huOnly: boolean): Promise<TurnResult | null> {
    const cands: { seat: number; opts: ClaimOpt[] }[] = [];
    for (const s of this.orderFrom(from)) {
      const opts = this.claimOptions(s, from, id, huOnly);
      if (opts.length) cands.push({ seat: s, opts });
    }
    await this.emit({ t: 'window', from, id, seats: cands.map(c => c.seat) });
    if (!cands.length) {
      this.players[from].uncalledDiscards++;
      return null;
    }
    const answers = await Promise.all(cands.map((c) => this.ctrl[c.seat].respond(this, c.seat, id, from, c.opts)));
    const pick = (pred: (a: ClaimOpt) => boolean) => {
      for (let i = 0; i < cands.length; i++) {
        const a = answers[i];
        if (a && pred(a)) return { seat: cands[i].seat, a };
      }
      return null;
    };
    const chosen =
      pick((a) => a.type === 'hu' && !a.seal) ||
      pick((a) => a.type === 'hu') ||
      pick((a) => a.type === 'gang' || a.type === 'peng') ||
      pick((a) => a.type === 'chi');
    if (!chosen) {
      this.players[from].uncalledDiscards++;
      return null;
    }
    const { seat, a } = chosen;
    const losers = cands.filter((c, i) => c.seat !== seat && answers[i] !== null).map(c => c.seat);
    const snatch = async (label: string) => {
      if (losers.length) await this.emit({ t: 'snatch', seat, losers, label, from });
    };
    const p = this.players[seat];
    const fp = this.players[from];
    if (a.type === 'hu') {
      const r = await this.declareWin({
        seat,
        tile: id,
        selfDraw: false,
        from,
        gangFlower: false,
        lastTile: this.wall.length === 0,
        robbing: false,
        heaven: false,
        earth: false,
      });
      if (r !== 'sealed' && r !== 'cancelled') await snatch('胡');
      if (r === 'end') return END;
      if (r === 'sealed' || r === 'cancelled') return { seat: this.nextSeat(from), draw: this.normalDrawCount(this.nextSeat(from)), mode: 'normal' };
      const ns = this.nextSeat(seat);
      return { seat: ns, draw: this.normalDrawCount(ns), mode: 'normal' };
    }
    // 吃碰杠
    const label = a.type === 'gang' ? '杠' : a.type === 'peng' ? (a.pattern.type === 'pung' ? '碰' : a.pattern.type === 'tri' ? '三色碰' : '归一碰') : '吃';
    if (this.hooks.claimGate && !(await this.hooks.claimGate(this, seat, label))) {
      fp.uncalledDiscards++;
      return null;
    }
    fp.discards = fp.discards.filter((d) => d.id !== id);
    const take = (kinds: number[]) => {
      const ids: number[] = [];
      for (const k of kinds) {
        const x = p.hand.find((h) => this.k(h) === k && !ids.includes(h))!;
        ids.push(x);
      }
      p.hand = p.hand.filter((h) => !ids.includes(h));
      return ids;
    };
    let meld: Meld;
    const k = this.k(id);
    if (a.type === 'gang') {
      const ids = take([k, k, k]);
      meld = { type: 'mgang', pattern: { kinds: [k, k, k], type: 'pung' }, tiles: [...ids, id], from, claimed: id };
    } else {
      const ids = take(a.use);
      meld = { type: a.type, pattern: a.pattern, tiles: [...ids, id], from, claimed: id };
    }
    const baoBefore = this.baoBy(seat);
    p.melds.push(meld);
    p.revealed = p.revealed.filter((x) => !meld.tiles.includes(x));
    p.claimsFrom[from]++;
    p.callsMade++;
    this.anyCall = true;
    await this.emit({ t: 'call', seat, meld, from, label });
    if (baoBefore === null && this.baoBy(seat) === from) await this.emit({ t: 'bao', seat, by: from });
    await snatch(label);
    if (this.hooks.onClaim) await this.hooks.onClaim(this, seat, from, meld);
    await this.hooks.onContestedClaim?.(this, seat, cands.filter((c, i) => c.seat !== seat && answers[i] && answers[i]!.type !== 'hu').map(c => c.seat));
    if (a.type === 'gang') return { seat, draw: 0, mode: 'gang', calledFrom: from };
    const extra = this.hooks.afterCallDraw?.(this, seat) ?? 0;
    return { seat, draw: extra, mode: 'call', calledFrom: from };
  }

  // ---------- 胡牌与结算 ----------
  evaluate(ctx: WinCtx, handIds: number[]): Breakdown {
    const p = this.players[ctx.seat];
    const flowersCount = p.flowersVoid ? 0 : p.flowers.length;
    const cands = evaluateCandidates({
      concealed: handIds.map((id) => this.k(id)),
      melds: p.melds,
      meldKinds: p.melds.map((m) => m.tiles.map((id) => this.k(id))),
      flowers: p.flowers,
      flowerCount: flowersCount,
      winKind: this.k(ctx.tile),
      ctx,
      isDealer: ctx.seat === this.dealer,
      cr: this.cr,
      sevenPairsAllowed: this.sevenPairsOk(ctx.seat),
      flushAllowed: !p.noFlush,
    });
    let best: Breakdown | null = null;
    for (const c of cands) {
      const steps = c.steps.slice();
      this.hooks.scoreSteps?.(this, ctx, c.features, steps);
      // 花在前、倍在后，保持动画节奏
      steps.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'hua' ? -1 : 1));
      const bd = finalize(steps, c.title, c.features);
      if (!best || bd.value > best.value) best = bd;
    }
    if (!best) throw new Error('evaluate: not a winning hand');
    return best;
  }

  basicPayments(ctx: WinCtx, value: number): Payment[] {
    const payers = ctx.selfDraw ? this.activeSeats().filter((s) => s !== ctx.seat) : [ctx.from!];
    return payers.map((s) => {
      const notes: string[] = [];
      const amount = value;
      if (!ctx.selfDraw) notes.unshift('点炮');
      return { from: s, to: ctx.seat, amount, notes };
    });
  }

  /** 包三口：seat 亮出的吃/碰/明杠里有 3 副来自同一家，返回那一家（承包人），否则 null */
  baoBy(seat: number): number | null {
    const n = [0, 0, 0, 0];
    for (const m of this.players[seat].melds) if (m.from !== null && m.from !== seat && m.type !== 'agang') n[m.from]++;
    const b = n.findIndex((x) => x >= 3);
    return b < 0 ? null : b;
  }
  /** 同一家已喂了 2 副（再喂一副就成包）的那一家 */
  baoNear(seat: number): number | null {
    if (this.baoBy(seat) !== null) return null;
    const n = [0, 0, 0, 0];
    for (const m of this.players[seat].melds) if (m.from !== null && m.from !== seat && m.type !== 'agang') n[m.from]++;
    const b = n.findIndex((x) => x === 2);
    return b < 0 ? null : b;
  }
  /** 被包的人要付的钱一律由承包人代付；付给承包人本人的就免了 */
  redirectBao(pays: Payment[]): Payment[] {
    return pays.map((pm) => {
      const b = this.baoBy(pm.from);
      if (b === null) return pm;
      if (b === pm.to) return { ...pm, amount: 0, notes: [...pm.notes, '包三口免付'], baoFor: pm.from };
      return { ...pm, from: b, notes: [...pm.notes, '包三口代付'], baoFor: pm.from };
    });
  }

  applyPayments(pays: Payment[]) {
    for (const pm of pays) {
      if (!Number.isSafeInteger(pm.amount)) throw new Error('non-integer payment');
      this.deltas[pm.from] -= pm.amount;
      this.deltas[pm.to] += pm.amount;
    }
  }

  async declareWin(ctx: WinCtx): Promise<'end' | 'sealed' | 'cancelled' | 'continue'> {
    const p = this.players[ctx.seat];
    // 镜花水月：第一次能胡必须封牌
    if (this.hooks.mustSeal?.(this, ctx.seat)) {
      if (ctx.selfDraw) {
        const sid = p.hand.includes(ctx.tile) ? ctx.tile : p.hand[p.hand.length - 1];
        p.hand.splice(p.hand.indexOf(sid), 1);
        p.sealed.push(sid);
        await this.emit({ t: 'seal', seat: ctx.seat, id: sid });
      } else {
        const fp = this.players[ctx.from!];
        fp.discards = fp.discards.filter((d) => d.id !== ctx.tile);
        p.sealed.push(ctx.tile);
        await this.emit({ t: 'seal', seat: ctx.seat, id: ctx.tile });
      }
      this.hooks.onSeal?.(this, ctx.seat);
      return 'sealed';
    }
    const handIds = ctx.selfDraw ? this.winSubset(ctx.seat)! : [...p.hand, ctx.tile];
    if (ctx.selfDraw && !handIds.includes(ctx.tile)) ctx.tile = handIds[handIds.length - 1];
    const breakdown = this.evaluate(ctx, handIds);
    const cancellation = await this.hooks.cancelWin?.(this, ctx, breakdown);
    if (cancellation) {
      if (ctx.selfDraw) {
        p.hand.splice(p.hand.indexOf(ctx.tile), 1);
        p.revealed = p.revealed.filter(id => id !== ctx.tile);
      } else {
        this.players[ctx.from!].discards = this.players[ctx.from!].discards.filter(d => d.id !== ctx.tile);
      }
      this.removed.push(ctx.tile);
      await this.emit({ t: 'cancel', seat: cancellation.seat, winner: ctx.seat, tile: ctx.tile, skill: cancellation.skill, ids: cancellation.ids });
      for (let i = 0; i < (cancellation.draws || 0); i++) await this.drawResolved(cancellation.seat, 'top', false);
      return 'cancelled';
    }
    if (!ctx.selfDraw) {
      this.players[ctx.from!].discards = this.players[ctx.from!].discards.filter(d => d.id !== ctx.tile);
      p.hand.push(ctx.tile);
    }
    let payments = this.basicPayments(ctx, breakdown.value);
    if (this.hooks.payments) payments = this.hooks.payments(this, ctx, breakdown, payments);
    payments = this.redirectBao(payments);
    const record: WinRecord = { ctx, breakdown, payments };
    this.wins.push(record);
    this.applyPayments(payments);
    p.wins++;
    if (p.countdown && !p.countdown.failed) p.countdown.left = 0;
    this.hooks.onWin?.(this, ctx.seat);
    await this.emit({ t: 'win', record, index: this.wins.length - 1 });

    const mode = this.hooks.afterWin?.(this, ctx.seat) ?? 'end';
    if (mode === 'end') {
      this.over = true;
      return 'end';
    }
    // 续战：胡的那张移到战利品区
    this.mem.wonTiles = this.mem.wonTiles || [];
    p.hand.splice(p.hand.indexOf(ctx.tile), 1);
    this.mem.wonTiles.push(ctx.tile);
    if (mode === 'exit') {
      p.out = true;
      await this.emit({ t: 'exit', seat: ctx.seat });
      await this.emitTeams();
    }
    if (this.activeSeats().length <= 1 || this.hooks.isOver?.(this)) {
      this.over = true;
      return 'end';
    }
    return 'continue';
  }

  // 特殊结算（例如庄家催命），直接记一条胜利记录
  async specialSettle(seat: number, label: string, hua: number, mult: number, payers: number[], note: string) {
    const steps = [
      { kind: 'hua' as const, label, value: hua },
      { kind: 'mult' as const, label, value: mult },
    ];
    const breakdown = finalize(steps, label, {
      sevenPairs: false,
      pengpeng: false,
      qing: false,
      hun: false,
      ziyise: false,
      menqing: false,
      diaoche: false,
      noFlower: false,
      triSets: 0,
      sum15Sets: 0,
      allKinds: [],
      meldPatterns: [],
      pair: -1,
    });
    const payments = this.redirectBao(payers.map((s) => ({ from: s, to: seat, amount: breakdown.value, notes: [note] })));
    const ctx: WinCtx = { seat, tile: -1, selfDraw: true, from: null, gangFlower: false, lastTile: false, robbing: false, heaven: false, earth: false };
    const record: WinRecord = { ctx, breakdown, payments, special: label };
    this.wins.push(record);
    this.applyPayments(payments);
    await this.emit({ t: 'win', record, index: this.wins.length - 1 });
    this.over = true;
  }
}

export { TOTAL_TILES, isWind };
export type { Pattern };
