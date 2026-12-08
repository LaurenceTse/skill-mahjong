// AI：向听数 + 有效牌（与胡牌判定共用一套面子模式，技能改规则时 AI 自动适应）
import type { Controller, Engine, Question } from './engine';
import { BASE_SETTLE } from './scoring';
import { shanten } from './melds';
import { N_PLAY, isSuited, isWind, rankOf, suitOf } from './tiles';
import type { ClaimOpt, SelfOpt } from './types';

export class AIController implements Controller {
  constructor(public delay = 0) {}

  private async wait() {
    if (this.delay > 0) await new Promise((r) => setTimeout(r, this.delay));
  }

  // 估算：去掉某张后（向听，有效牌数）
  evalHand(g: Engine, seat: number, ids: number[], need: number): { s: number; uke: number } {
    const c = g.counts(ids);
    const sp = need === 4 && !g.players[seat].noSevenPairs;
    const s = shanten(c, need, g.cr, sp);
    const vis = g.visibleCounts(seat);
    let uke = 0;
    for (let k = 0; k < N_PLAY; k++) {
      const left = 4 - vis[k];
      if (left <= 0) continue;
      c[k]++;
      if (shanten(c, need, g.cr, sp) < s) uke += left;
      c[k]--;
    }
    return { s, uke };
  }

  bestDiscard(g: Engine, seat: number, banned: Set<number>, hand = g.players[seat].hand): { id: number; s: number; uke: number } {
    const p = g.players[seat];
    const need = 4 - p.melds.length;
    const seenKinds = new Map<number, number>();
    for (const id of hand) if (!banned.has(id) && !seenKinds.has(g.k(id))) seenKinds.set(g.k(id), id);
    // 先粗算向听
    const rows: { id: number; k: number; s: number; uke: number; score: number }[] = [];
    const c = g.counts(hand);
    const sp = need === 4 && !p.noSevenPairs;
    for (const [k, id] of seenKinds) {
      if (k < N_PLAY) c[k]--;
      const s = shanten(c, need, g.cr, sp);
      if (k < N_PLAY) c[k]++;
      rows.push({ id, k, s, uke: 0, score: 0 });
    }
    const minS = Math.min(...rows.map((r) => r.s));
    // 花色倾向：某门 ≥ 9 张时追清/混一色
    const per = [0, 0, 0];
    for (const id of [...hand, ...p.melds.flatMap((m) => m.tiles)]) if (isSuited(g.k(id))) per[suitOf(g.k(id))]++;
    const main = per.indexOf(Math.max(...per));
    const flushMode = per[main] >= 9 && !p.noFlush;
    const vis = g.visibleCounts(seat);
    for (const r of rows) {
      if (r.s > minS) {
        r.score = -1000 * r.s;
        continue;
      }
      const rest = hand.slice();
      rest.splice(rest.indexOf(r.id), 1);
      r.uke = this.evalHand(g, seat, rest, need).uke;
      let bias = 0;
      if (isWind(r.k)) bias += vis[r.k] >= 2 ? 1.5 : 0.6; // 风牌孤张先打（碰出有花，不急着打成对的）
      else if (r.k < N_PLAY) {
        const rk = rankOf(r.k);
        if (rk === 1 || rk === 9) bias += 0.4;
        if (flushMode && suitOf(r.k) !== main) bias += 3;
      }
      // 打别人刚打过的牌更安全
      bias += Math.min(vis[r.k], 3) * 0.15;
      r.score = -1000 * r.s + r.uke + bias;
    }
    rows.sort((a, b) => b.score - a.score);
    return rows[0];
  }

  async selfAction(g: Engine, seat: number, opts: SelfOpt[]): Promise<SelfOpt | null> {
    await this.wait();
    const zimo = opts.find((o) => o.type === 'zimo');
    if (zimo) return zimo;
    const p = g.players[seat];
    const cur = g.shantenOf(seat);
    for (const o of opts) {
      if (o.type === 'angang') {
        const rest = p.hand.filter((id) => g.k(id) !== o.kind);
        const s = shanten(g.counts(rest), 4 - p.melds.length - 1, g.cr, false);
        if (s <= cur) return o;
      }
      if (o.type === 'bgang') return o;
      if (o.type === 'declare') {
        if (o.what === 'ting' && (g.allies(seat).some(s => g.mem['ting' + s]) || g.rng.int(2) === 0)) return o;
        // Upgrading an existing pung without consuming a hand tile preserves shanten.
        if (o.what === 'kumu') return o;
        if (o.what === 'duixian') return o;
        if (o.what === 'ranshi') return o;
      }
    }
    return null;
  }

  async discard(g: Engine, seat: number, banned: Set<number>): Promise<number> {
    await this.wait();
    return this.bestDiscard(g, seat, banned).id;
  }

  async respond(g: Engine, seat: number, tile: number, from: number, opts: ClaimOpt[]): Promise<ClaimOpt | null> {
    await this.wait();
    const hu = opts.find((o) => o.type === 'hu');
    if (hu) return hu;
    const p = g.players[seat];
    const need = 4 - p.melds.length;
    const cur = g.shantenOf(seat);
    let best: { o: ClaimOpt; s: number; uke: number } | null = null;
    for (const o of opts) {
      if (o.type === 'hu') continue;
      const use = o.type === 'gang' ? [g.k(tile), g.k(tile), g.k(tile)] : o.use;
      const rest = p.hand.slice();
      for (const k of use) rest.splice(rest.findIndex((id) => g.k(id) === k), 1);
      if (o.type === 'gang') {
        const s = shanten(g.counts(rest), need - 1, g.cr, false);
        if (s <= cur) return o;
        continue;
      }
      // 吃碰后还要打一张：取最优打法后的向听
      const fake = { ...p, melds: [...p.melds, { type: 'peng' as const, pattern: o.pattern, tiles: [], from, claimed: tile }] };
      const saved = g.players[seat];
      g.players[seat] = fake;
      const bd = this.bestDiscard(g, seat, new Set(), rest);
      g.players[seat] = saved;
      const windBonus = o.type === 'peng' && isWind(g.k(tile));
      const improves = bd.s < cur || (windBonus && bd.s <= cur);
      if (improves && (!best || bd.s < best.s || (bd.s === best.s && bd.uke > best.uke))) best = { o, s: bd.s, uke: bd.uke };
    }
    return best ? best.o : null;
  }

  async ask(g: Engine, seat: number, q: Question): Promise<any> {
    await this.wait();
    switch (q.type) {
      case 'cancelWin':
        return g.allies(seat).includes(q.winner) ? -1 : 0;
      case 'sacrifice':
        return !g.allies(seat).includes(q.winner) && g.mem.pendingWinValue >= 2 * BASE_SETTLE ? 1 : 0;
      case 'betray': {
        const p = g.players[seat];
        const s = p.hand.length > g.need(seat) * 3 + 1 ? this.bestDiscard(g, seat, new Set()).s : g.shantenOf(seat);
        return s <= 1 && s < g.mem.betrayBefore ? 1 : 0;
      }
      case 'pickDraw': {
        let bi = 0,
          bs = Infinity;
        q.ids.forEach((id, i) => {
          const s = g.shantenOf(seat, [...g.players[seat].hand, id]);
          if (s < bs) {
            bs = s;
            bi = i;
          }
        });
        return bi;
      }
      case 'wallIndex':
        return g.rng.int(q.count);
      case 'dye': {
        const hand = g.players[seat].hand;
        const before = g.shantenOf(seat);
        const prev = g.kindOverride.get(q.id);
        g.kindOverride.set(q.id, q.toKind);
        const after = g.shantenOf(seat, hand);
        if (prev === undefined) g.kindOverride.delete(q.id);
        else g.kindOverride.set(q.id, prev);
        return after <= before ? 1 : 0;
      }
      case 'redeal':
        return g.shantenOf(seat) >= 4 ? 1 : 0;
      case 'swap': {
        const hand = g.players[seat].hand.slice();
        const out: number[] = [];
        const s0 = g.shantenOf(seat);
        if (s0 <= 2) return [];
        for (let i = 0; i < Math.min(q.max, 2); i++) {
          const d = this.bestDiscard(g, seat, new Set(), hand);
          out.push(d.id);
          hand.splice(hand.indexOf(d.id), 1);
        }
        return out;
      }
    }
  }
}
