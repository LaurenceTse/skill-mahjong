// 技能 = 文案 + 钩子。引擎只调用钩子，不认识技能编号。
import type { Engine } from './engine';
import { shanten } from './melds';
import type { MeldRules } from './melds';
import { BASE_HUA, BASE_SETTLE } from './scoring';
import { SKILL_TEXT, SkillText } from './skilltext';
import { N_PLAY, isFlowerKind, isSuited, isWind, kindFrom, kindName, rankOf, suitName, suitOf } from './tiles';
import type { Breakdown, Features, Meld, Payment, ScoreStep, SelfOpt, WinCancellation, WinCtx } from './types';

export interface SkillHooks {
  meldRules?: MeldRules;
  teamOf?(g: Engine, seat: number): number | null;
  beforeNormalDraw?(g: Engine, seat: number): Promise<'replacement' | void>;
  normalDraw?(g: Engine, seat: number): Promise<number | null>;
  onContestedClaim?(g: Engine, claimer: number, losers: number[]): Promise<void>;
  cancelWin?(g: Engine, ctx: WinCtx, bd: Breakdown): Promise<WinCancellation | null>;
  setup?(g: Engine): Promise<void>;
  onFlowers?(g: Engine, seat: number): void;
  pickDraw?(g: Engine, seat: number): number;
  drawSource?(g: Engine, seat: number): 'top' | 'any' | undefined;
  publicDraw?(g: Engine, seat: number, normal: boolean): boolean;
  drawCount?(g: Engine, seat: number): number;
  afterNormalDraw?(g: Engine, seat: number, id: number): Promise<void>;
  afterNormalTurn?(g: Engine, seat: number): Promise<void>;
  onTurnStart?(g: Engine, seat: number): Promise<'end' | void>;
  bannedDiscards?(g: Engine, seat: number, fresh: Set<number>, banned: Set<number>): void;
  canHu?(g: Engine, seat: number, from: number | null): boolean;
  canCall?(g: Engine, seat: number): boolean;
  canChi?(g: Engine, seat: number, from: number): boolean;
  claimGate?(g: Engine, seat: number, label: string): Promise<boolean>;
  onClaim?(g: Engine, seat: number, from: number, meld: Meld): Promise<void> | void;
  afterCallDraw?(g: Engine, seat: number): number;
  afterCallTurn?(g: Engine, seat: number, calledFrom: number | null): number | undefined;
  callTurnHuOnly?(g: Engine, seat: number): boolean;
  onDiscardSettled?(g: Engine, seat: number, id: number): Promise<'end' | void>;
  declareOptions?(g: Engine, seat: number, normal: boolean): SelfOpt[];
  onDeclare?(g: Engine, seat: number, opt: SelfOpt): Promise<void | 'replacement'>;
  mustSeal?(g: Engine, seat: number): boolean;
  onSeal?(g: Engine, seat: number): void;
  scoreSteps?(g: Engine, ctx: WinCtx, f: Features, steps: ScoreStep[]): void;
  payments?(g: Engine, ctx: WinCtx, bd: Breakdown, pays: Payment[]): Payment[];
  onWin?(g: Engine, seat: number): void;
  afterWin?(g: Engine, seat: number): 'end' | 'exit' | 'stay';
  isOver?(g: Engine): boolean;
}

export interface SkillDef extends SkillText {
  implemented: boolean;
  hooks: SkillHooks;
  tag?: string; // 抽中时的短提示
}

const X2 = (label: string): ScoreStep => ({ kind: 'mult', label, value: 2, skill: true });

const nextDefault = (g: Engine, seat: number, from: number) => g.nextSeat(from) === seat;

// 倒计时类技能（Ⅴ-02/03/04）通用：激活期内正常摸牌后 -1，逾期未胡即失败
function countdownHooks(type: 'huaxian' | 'duixian' | 'ranshi', draws: number, failName: string, onFail: (g: Engine, seat: number) => void): Partial<SkillHooks> {
  return {
    drawCount(g, seat) {
      const cd = g.players[seat].countdown;
      return cd && cd.type === type && cd.left > 0 && !cd.failed ? draws : 1;
    },
    async onTurnStart(g, seat) {
      const cd = g.players[seat].countdown;
      g.mem['cdActive' + seat] = !!(cd && cd.left > 0 && !cd.failed);
    },
    async afterNormalTurn(g, seat) {
      const p = g.players[seat];
      const cd = p.countdown;
      if (!cd || !g.mem['cdActive' + seat] || cd.failed) return;
      cd.left--;
      if (cd.left <= 0) {
        cd.failed = true;
        onFail(g, seat);
        await g.announce('倒计时归零', failName, seat, 'red');
      }
    },
  };
}

function shuffleBack(g: Engine, seat: number, ids: number[]) {
  const p = g.players[seat];
  p.hand = p.hand.filter((x) => !ids.includes(x));
  for (const id of ids) g.wall.splice(g.rng.int(g.wall.length + 1), 0, id);
  for (let i = 0; i < ids.length; i++) {
    let id = g.wall.shift()!;
    while (isFlowerKind(g.k(id))) {
      p.flowers.push(id);
      id = g.wall.pop()!;
    }
    p.hand.push(id);
  }
}

// Shared alliance policy; team membership survives retirement, but not betrayal.
function alliance(roles?: string[]): SkillHooks {
  return {
    async setup(g) {
      g.mem.teams = [0, 1, 0, 1];
      if (roles) for (let i = 0; i < 4; i++) g.players[(g.dealer + i * g.dir + 4) % 4].role = roles[i];
      await g.emitTeams();
    },
    teamOf: (g, seat) => g.mem.teams?.[seat] ?? null,
    canHu: (g, seat, from) => from === null || !g.allies(seat).includes(from),
    canChi: (g, seat, from) => g.allies(seat).includes(from) || nextDefault(g, seat, from),
    scoreSteps(g, ctx, f, steps) {
      if (g.teamOf(ctx.seat) !== null) steps.push(X2('结盟'));
    },
    payments(g, ctx, bd, pays) {
      const winners = [ctx.seat, ...g.allies(ctx.seat)];
      const opponents = [0, 1, 2, 3].filter(s => !winners.includes(s));
      const payers = ctx.selfDraw ? opponents : [ctx.from!];
      return payers.flatMap(from => {
        if (winners.includes(from)) return [];
        const amount = bd.value * (from === g.dealer && ctx.seat !== g.dealer ? 2 : 1) / winners.length;
        if (!Number.isSafeInteger(amount) || amount % 10) throw new Error('invalid alliance split');
        return winners.map(to => ({ from, to, amount, notes: ['赢队平分'] }));
      });
    },
  };
}

function cancelHooks(name: string, mode: 'same' | 'dragon' | 'run' | 'flowers'): SkillHooks {
  return {
    drawCount: (g, seat) => g.mem['skipDraw' + seat] ? 0 : 1,
    async afterNormalTurn(g, seat) { delete g.mem['skipDraw' + seat]; },
    async cancelWin(g, ctx) {
      if (mode === 'run' && ctx.selfDraw) return null;
      for (const seat of g.orderFrom(ctx.seat)) {
        if (g.allies(ctx.seat).includes(seat) || (mode !== 'run' && g.mem['cancelUsed' + seat])) continue;
        const p = g.players[seat];
        const options: { skill: string; ids: number[] }[] = [];
        if (mode === 'same') {
          for (const id of p.hand) if (g.k(id) === g.k(ctx.tile)) options.push({ skill: name, ids: [id] });
        } else if (mode === 'dragon') {
          for (const id of p.flowers) if (g.k(id) >= 31 && g.k(id) <= 33) options.push({ skill: name, ids: [id] });
        } else if (mode === 'flowers') {
          for (let i = 0; i < p.flowers.length; i++) for (let j = i + 1; j < p.flowers.length; j++) options.push({ skill: name, ids: [p.flowers[i], p.flowers[j]] });
        } else {
          const k = g.k(ctx.tile);
          if (isSuited(k)) for (let start = k - 2; start <= k; start++) {
            if (start < 0 || start + 2 >= 27 || suitOf(start) !== suitOf(start + 2)) continue;
            const ids = [start, start + 1, start + 2].filter(x => x !== k).map(x => p.hand.find(id => g.k(id) === x));
            if (ids.every((id): id is number => id !== undefined)) options.push({ skill: name, ids });
          }
        }
        if (!options.length) continue;
        const choice = await g.ctrl[seat].ask(g, seat, { type: 'cancelWin', winner: ctx.seat, tile: ctx.tile, options });
        if (!Number.isInteger(choice) || !options[choice]) continue;
        const ids = options[choice].ids;
        p.hand = p.hand.filter(id => !ids.includes(id));
        p.flowers = p.flowers.filter(id => !ids.includes(id));
        p.revealed = p.revealed.filter(id => !ids.includes(id));
        g.removed.push(...ids);
        if (mode !== 'run') g.mem['cancelUsed' + seat] = true;
        if (mode === 'dragon') g.mem['skipDraw' + seat] = true;
        if (mode === 'flowers') g.mem['cancelStacks' + ctx.seat] = (g.mem['cancelStacks' + ctx.seat] || 0) + 1;
        return { seat, skill: name, ids, draws: mode === 'same' || mode === 'run' ? ids.length : 0 };
      }
      return null;
    },
    scoreSteps(g, ctx, f, steps) {
      const n = g.mem['cancelStacks' + ctx.seat] || 0;
      if (n) steps.push({ kind: 'mult', label: name, value: 2 ** n, skill: true });
    },
    onWin(g, seat) { g.mem['cancelStacks' + seat] = 0; },
  };
}

const IMPL: Record<string, SkillHooks> = {
  // ---------- Ⅰ 摸打乱套 ----------
  'i-01': { drawCount: () => 2 },
  'i-02': { afterCallDraw: () => 1 },
  'i-03': {
    bannedDiscards(g, seat, fresh, banned) {
      fresh.forEach((id) => banned.add(id));
    },
  },
  'i-04': { drawSource: () => 'any' },
  'i-05': {
    async setup(g) {
      for (let i = 0; i < 4; i++) {
        const s = (g.dealer + i) % 4;
        const ids: number[] = (await g.ctrl[s].ask(g, s, { type: 'swap', max: 4 })) || [];
        const valid = ids.filter((id) => g.players[s].hand.includes(id)).slice(0, 4);
        if (valid.length) {
          shuffleBack(g, s, valid);
          await g.announce(`局部整容 ${valid.length} 张`, undefined, s, 'jade');
        }
      }
      await g.emit({ t: 'update' });
    },
  },
  'i-06': {
    async setup(g) {
      for (let i = 0; i < 4; i++) {
        const s = (g.dealer + i) % 4;
        const yes = await g.ctrl[s].ask(g, s, { type: 'redeal' });
        if (yes) {
          shuffleBack(g, s, g.players[s].hand.slice());
          await g.announce('重新做人！', '整手洗回重发', s, 'jade');
        }
      }
      await g.emit({ t: 'update' });
    },
  },
  'i-07': {
    async claimGate(g, seat, label) {
      const dice = g.rng.dice();
      const ok = dice[0] + dice[1] >= 7;
      await g.emit({ t: 'dice', seat, dice, ok, action: label });
      return ok;
    },
  },
  'i-08': { canChi: () => true },
  'i-09': {
    afterCallTurn(g) {
      g.dir = -g.dir;
      g.announce('反复横跳', g.dir > 0 ? '恢复逆时针' : '行牌方向反转', null, 'jade');
      return undefined;
    },
  },
  'i-10': {
    afterCallTurn(g, seat, from) {
      return from ?? undefined;
    },
    callTurnHuOnly: () => true,
  },

  'i-11': {
    canChi: (g, seat, from) => !!g.mem['rascals' + seat]?.includes(from) || nextDefault(g, seat, from),
    async onContestedClaim(g, claimer, losers) {
      for (const seat of losers) {
        const key = 'rascals' + seat;
        g.mem[key] = g.mem[key] || [];
        if (!g.mem[key].includes(claimer)) {
          g.mem[key].push(claimer);
          await g.emit({ t: 'rascal', seat, rascal: claimer });
        }
      }
    },
  },
  'i-12': {
    async beforeNormalDraw(g, seat) {
      const opts = g.hooks.declareOptions!(g, seat, true);
      if (!opts.length) return;
      const choice = await g.ctrl[seat].selfAction(g, seat, opts);
      if (choice && opts.some(o => o.type === 'declare' && choice.type === 'declare' && o.meldIndex === choice.meldIndex)) return g.hooks.onDeclare!(g, seat, choice);
    },
    declareOptions(g, seat, normal) {
      if (!normal || g.wall.length < 2) return [];
      const opts: SelfOpt[] = [];
      g.players[seat].melds.forEach((m, meldIndex) => {
        if (m.type === 'peng' && m.pattern.type === 'pung' && g.players.some(p => p.discards.some(d => !d.flipped && g.k(d.id) === m.pattern.kinds[0]))) opts.push({ type: 'declare', what: 'kumu', meldIndex });
      });
      return opts;
    },
    async onDeclare(g, seat, opt) {
      if (opt.type !== 'declare' || opt.what !== 'kumu') return;
      const meld = g.players[seat].melds[opt.meldIndex!];
      meld.type = 'bgang';
      // Keep its physical identity; score the face-down surrogate as the pung's fourth tile.
      const id = g.wall.pop()!;
      g.kindOverride.set(id, meld.pattern.kinds[0]);
      meld.tiles.push(id);
      meld.faceDown = [id];
      await g.emit({ t: 'call', seat, meld, from: meld.from, label: '枯木逢春' });
      return 'replacement';
    },
  },

  // ---------- Ⅱ 明牌暗战 ----------
  'ii-01': { publicDraw: () => true },
  'ii-02': {
    async onTurnStart(g, seat) {
      if (seat !== g.dealer) return;
      if (!g.mem.amnesiaStarted) {
        g.mem.amnesiaStarted = true;
        return;
      }
      let n = 0;
      for (const p of g.players)
        for (const d of p.discards)
          if (!d.flipped) {
            d.flipped = true;
            n++;
          }
      if (n) {
        await g.emit({ t: 'flip' });
        await g.announce('都市失忆', `${n} 张弃牌翻面`, null, 'jade');
      }
    },
  },

  // ---------- Ⅲ 胡法越界 ----------
  'iii-01': { meldRules: { gapRun: true } },
  'iii-02': {
    meldRules: { triColor: true },
    scoreSteps(g, ctx, f, steps) {
      if (f.triSets) steps.push({ kind: 'hua', label: `三色同刻 ×${f.triSets}`, value: 2 * f.triSets, skill: true });
    },
  },
  'iii-03': { meldRules: { ringRun: true } },
  'iii-04': {
    meldRules: { sum15: true },
    scoreSteps(g, ctx, f, steps) {
      if (f.sum15Sets) steps.push({ kind: 'hua', label: `三门归一 ×${f.sum15Sets}`, value: 3 * f.sum15Sets, skill: true });
    },
  },

  // ---------- Ⅳ 身价膨胀 ----------
  'iv-01': {
    async setup(g) {
      const id = g.rng.pick(g.wall.filter((x) => isSuited(g.k(x))));
      g.mem.richSuit = suitOf(g.k(id));
      await g.announce(`一门暴富：${suitName(g.mem.richSuit)}`, '纯该花色的每组面子 +2 花', null, 'gold');
    },
    scoreSteps(g, ctx, f, steps) {
      const s = g.mem.richSuit;
      const n = f.meldPatterns.filter((p) => p.kinds.every((k) => isSuited(k) && suitOf(k) === s)).length;
      if (n) steps.push({ kind: 'hua', label: `一门暴富 ${n} 组`, value: 2 * n, skill: true });
    },
  },
  'iv-02': {
    async setup(g) {
      const id = g.rng.pick(g.wall.filter((x) => isSuited(g.k(x))));
      g.mem.luckyRank = rankOf(g.k(id));
      await g.announce(`撞号生财：${g.mem.luckyRank} 点`, '每张同点数数牌 +1 花', null, 'gold');
    },
    scoreSteps(g, ctx, f, steps) {
      const n = f.allKinds.filter((k) => isSuited(k) && rankOf(k) === g.mem.luckyRank).length;
      if (n) steps.push({ kind: 'hua', label: `撞号 ${g.mem.luckyRank} ×${n}`, value: n, skill: true });
    },
  },
  'iv-03': {
    scoreSteps(g, ctx, f, steps) {
      const n = f.allKinds.filter(isWind).length;
      if (n) steps.push({ kind: 'hua', label: `见风起价 ×${n}`, value: n, skill: true });
    },
  },
  'iv-04': { scoreSteps: (g, c, f, s) => void (f.pengpeng && s.push(X2('碰就完事'))) },
  'iv-05': { scoreSteps: (g, c, f, s) => void (f.qing && s.push(X2('颜色专一'))) },
  'iv-06': { scoreSteps: (g, c, f, s) => void (f.menqing && s.push(X2('自闭赢家'))) },
  'iv-07': { scoreSteps: (g, c, f, s) => void (f.diaoche && s.push(X2('单吊到底'))) },
  'iv-08': { scoreSteps: (g, c, f, s) => void (f.hun && s.push(X2('混得挺好'))) },
  'iv-09': {
    scoreSteps(g, ctx, f, steps) {
      const p = g.players[ctx.seat];
      const n = p.flowersVoid ? 0 : p.flowers.length;
      if (n) steps.push({ kind: 'hua', label: `花里胡哨 +${n}`, value: n, skill: true });
    },
  },
  'iv-10': {
    payments(g, ctx, bd, pays) {
      const w = g.players[ctx.seat];
      const out: Payment[] = [];
      for (const pm of pays) {
        const payer = g.players[pm.from];
        const qing = payer.claimsFrom[ctx.seat];
        const hen = w.claimsFrom[pm.from];
        const factor = bd.mult + qing - hen;
        let amount = bd.hua * factor * (pm.from === g.dealer && ctx.seat !== g.dealer ? 2 : 1);
        const notes = [...pm.notes, `情天${qing} 恨海${hen} → ×${factor}`];
        if (amount >= 0) out.push({ ...pm, amount, notes });
        else out.push({ from: ctx.seat, to: pm.from, amount: -amount, notes: [...notes, '倒贴'] });
      }
      return out;
    },
  },

  // ---------- Ⅴ 限时上头 ----------
  'v-01': {
    async setup(g) {
      await g.announce('庄家催命', '庄家只能摸打；第 6 张无人响应的弃牌落地即结算', g.dealer, 'red');
    },
    canHu: (g, seat) => seat !== g.dealer,
    canCall: (g, seat) => seat !== g.dealer,
    async onDiscardSettled(g, seat) {
      if (seat !== g.dealer || g.mem.doomFired) return;
      const n = g.players[seat].uncalledDiscards;
      if (n >= 6) {
        g.mem.doomFired = true;
        await g.specialSettle(seat, '庄家催命', BASE_HUA, 2, g.activeSeats().filter((s) => s !== seat), '催命');
        return 'end';
      }
    },
  },
  'v-02': {
    ...countdownHooks('huaxian', 4, '花仙凋谢：花牌本盘不计花', (g, s) => (g.players[s].flowersVoid = true)),
    onFlowers(g, seat) {
      if (g.mem.fairy !== undefined) return;
      if (g.players[seat].flowers.length >= 4) {
        g.mem.fairy = seat;
        g.players[seat].countdown = { type: 'huaxian', left: 3, failed: false };
        g.announce('花仙降临！', '之后 3 次摸 4 打 4', seat, 'gold');
      }
    },
  },
  'v-03': {
    ...countdownHooks('duixian', 3, '对仙失势：不能再胡七对', (g, s) => (g.players[s].noSevenPairs = true)),
    declareOptions(g, seat) {
      const p = g.players[seat];
      if (g.mem.duixian !== undefined || p.melds.length) return [];
      const c = g.counts(p.hand);
      const pairs = c.reduce((a, n) => a + Math.floor(n / 2), 0);
      return pairs >= 5 ? [{ type: 'declare', what: 'duixian' }] : [];
    },
    async onDeclare(g, seat) {
      const p = g.players[seat];
      g.mem.duixian = seat;
      const c = g.counts(p.hand);
      const shown: number[] = [];
      for (let k = 0; k < N_PLAY && shown.length < 10; k++)
        if (c[k] >= 2) shown.push(...p.hand.filter((id) => g.k(id) === k).slice(0, 2));
      p.revealed = [...new Set([...p.revealed, ...shown.slice(0, 10)])];
      p.countdown = { type: 'duixian', left: 3, failed: false };
      await g.emit({ t: 'reveal', seat, ids: shown.slice(0, 10) });
      await g.announce('对仙现身！', '之后 3 次摸 3 打 3', seat, 'gold');
    },
  },
  'v-04': {
    ...countdownHooks('ranshi', 1, '染师褪色：不计清一色、混一色', (g, s) => (g.players[s].noFlush = true)),
    declareOptions(g, seat) {
      const p = g.players[seat];
      if (g.mem.ranshi !== undefined) return [];
      const ids = [...p.hand, ...p.melds.flatMap((m) => m.tiles)];
      const per = [0, 0, 0];
      for (const id of ids) if (isSuited(g.k(id))) per[suitOf(g.k(id))]++;
      const res: SelfOpt[] = [];
      per.forEach((n, s) => n >= 9 && res.push({ type: 'declare', what: 'ranshi', suit: s }));
      return res;
    },
    async onDeclare(g, seat, opt) {
      if (opt.type !== 'declare') return;
      const p = g.players[seat];
      g.mem.ranshi = seat;
      const shown = p.hand.filter((id) => isSuited(g.k(id)) && suitOf(g.k(id)) === opt.suit);
      p.revealed = [...new Set([...p.revealed, ...shown])];
      p.countdown = { type: 'ranshi', left: 3, failed: false, suit: opt.suit };
      await g.emit({ t: 'reveal', seat, ids: shown });
      await g.announce(`染师登场：${suitName(opt.suit!)}`, '之后 3 次摸牌可染色', seat, 'gold');
    },
    async afterNormalDraw(g, seat, id) {
      const cd = g.players[seat].countdown;
      if (!cd || cd.type !== 'ranshi' || cd.failed || cd.left <= 0) return;
      const k = g.k(id);
      if (!isSuited(k) || suitOf(k) === cd.suit) return;
      const to = kindFrom(cd.suit!, rankOf(k));
      const yes = await g.ctrl[seat].ask(g, seat, { type: 'dye', id, toKind: to });
      if (yes) {
        g.kindOverride.set(id, to);
        await g.emit({ t: 'dye', seat, id, kind: to });
      }
    },
  },

  // ---------- Ⅵ 关系复杂 ----------
  'vi-01': {
    pickDraw: (g, seat) => (seat === g.dealer ? 2 : 1),
    canChi: (g, seat, from) => seat === g.dealer || nextDefault(g, seat, from),
    scoreSteps(g, ctx, f, steps) {
      if (ctx.seat === g.dealer) steps.push(X2('三家围庄'));
    },
    payments(g, ctx, bd, pays) {
      if (ctx.seat === g.dealer) return pays;
      return [{ from: g.dealer, to: ctx.seat, amount: bd.value * 4, notes: ['庄家独付 ×4'] }];
    },
  },
  'vi-02': {
    canChi: (g, seat, from) => seat === g.dealer || nextDefault(g, seat, from),
    afterCallDraw(g, seat) {
      if (seat !== g.dealer || g.mem.dealerExtra) return 0;
      g.mem.dealerExtra = true;
      return 1;
    },
    payments(g, ctx, bd, pays) {
      if (ctx.seat === g.dealer) return pays;
      const fed = ctx.from === g.dealer;
      return [...pays, { from: g.dealer, to: ctx.seat, amount: BASE_SETTLE * 2 * (fed ? 2 : 1), notes: [fed ? '庄家买单（点炮×2）' : '庄家买单'] }];
    },
  },
  'vi-03': {
    async setup(g) {
      const t = g.prevWinner;
      g.mem.tree = t ?? -1;
      if (t === null || t === undefined) {
        await g.announce('树大招风', '上一盘无人胡牌，本盘没有大树', null, 'jade');
        return;
      }
      const p = g.players[t];
      const ids = g.rng.shuffle(p.hand.slice()).slice(0, 3);
      p.revealed = ids;
      await g.emit({ t: 'reveal', seat: t, ids });
      await g.announce('大树在此！', '手牌公开 3 张，摸牌公开，不能吃', t, 'gold');
    },
    publicDraw: (g, seat) => seat === g.mem.tree,
    canChi: (g, seat, from) => seat !== g.mem.tree && nextDefault(g, seat, from),
    scoreSteps(g, ctx, f, steps) {
      if (ctx.seat === g.mem.tree) steps.push(X2('大树再胡'));
    },
  },

  'vi-04': alliance(),
  'vi-05': {
    ...alliance(),
    async onClaim(g, seat, from, meld) {
      if (!g.allies(seat).includes(from)) return;
      const p = g.players[seat];
      const before = [...p.hand, ...meld.tiles.filter(id => id !== meld.claimed)];
      g.mem.betrayBefore = shanten(g.counts(before), g.need(seat) + 1, g.cr, p.melds.length === 1 && !p.noSevenPairs);
      if (await g.ctrl[seat].ask(g, seat, { type: 'betray' }) !== 1) return;
      g.mem.teams[seat] = null;
      g.mem.teams[from] = null;
      g.mem.backstabbers = [...(g.mem.backstabbers || []), seat];
      p.role = '背刺者';
      await g.emit({ t: 'betray', seat });
      await g.emitTeams();
    },
    scoreSteps(g, ctx, f, steps) {
      alliance().scoreSteps!(g, ctx, f, steps);
      if (g.mem.backstabbers?.includes(ctx.seat)) steps.push({ kind: 'mult', label: '背刺者', value: 3, skill: true });
    },
    payments(g, ctx, bd, pays) {
      const result = alliance().payments!(g, ctx, bd, pays);
      const winners = [ctx.seat, ...g.allies(ctx.seat)];
      for (const from of g.mem.backstabbers || []) if (!winners.includes(from)) for (const to of winners) result.push({ from, to, amount: 4 * BASE_SETTLE / winners.length, notes: ['背刺代价'] });
      return result;
    },
  },
  'vi-06': {
    ...alliance(),
    async cancelWin(g, ctx, bd) {
      g.mem.pendingWinValue = bd.value;
      for (const seat of g.orderFrom(ctx.seat)) {
        const allies = g.allies(seat);
        if (g.allies(ctx.seat).includes(seat) || allies.length !== 1 || !g.active(allies[0])) continue;
        if (await g.ctrl[seat].ask(g, seat, { type: 'sacrifice', winner: ctx.seat }) !== 1) continue;
        g.players[seat].out = true;
        g.mem.sacrificedAgainst = [...(g.mem.sacrificedAgainst || []), g.teamOf(ctx.seat)];
        await g.emit({ t: 'exit', seat });
        await g.emitTeams();
        return { seat, skill: '把命给你', ids: [] };
      }
      return null;
    },
    scoreSteps(g, ctx, f, steps) {
      alliance().scoreSteps!(g, ctx, f, steps);
      if (g.mem.sacrificedAgainst?.includes(g.teamOf(ctx.seat))) steps.push(X2('把命给你'));
    },
  },
  'vi-07': {
    ...alliance(['于公', '于私', '于私', '于公']),
    canChi: (g, seat, from) => g.players[seat].role === '于公' || g.allies(seat).includes(from) || nextDefault(g, seat, from),
    publicDraw: (g, seat, normal) => normal && g.players[seat].role === '于公',
    async normalDraw(g, seat) {
      if (g.players[seat].role !== '于私') {
        return g.drawResolved(seat, 'top', true, false);
      }
      const ally = g.players[g.allies(seat)[0]];
      if (!ally.hand.length || !g.wall.length) return null;
      const id = ally.hand.splice(g.rng.int(ally.hand.length), 1)[0];
      ally.revealed = ally.revealed.filter(x => x !== id);
      g.players[seat].hand.push(id);
      await g.emit({ t: 'draw', seat, id, source: 'any', public: false });
      await g.drawResolved(ally.seat, 'top', false);
      return id;
    },
  },
  'vi-08': {
    ...alliance(['于情', '于理', '于理', '于情']),
    scoreSteps(g, ctx, f, steps) {
      alliance().scoreSteps!(g, ctx, f, steps);
      const p = g.players[ctx.seat], ally = g.players[g.allies(ctx.seat)[0]];
      if (p.role === '于情') steps.push({ kind: 'hua', label: '于情', value: ally.claimsFrom[ctx.seat], skill: true });
      else {
        const n = p.claimsFrom[ally.seat];
        const hua = steps.filter(s => s.kind === 'hua').reduce((a, s) => a + s.value, 0);
        if (n) steps.push({ kind: 'hua', label: '于理', value: -Math.min(hua, n), skill: true });
        else steps.push(X2('于理'));
      }
    },
  },
  'vi-09': {
    ...alliance(),
    canHu(g, seat, from) {
      return (from === null || !g.allies(seat).includes(from)) && (!g.mem['ting' + seat] || g.allies(seat).every(s => g.mem['ting' + s]));
    },
    canCall: (g, seat) => !g.mem['ting' + seat],
    declareOptions(g, seat, normal) {
      const p = g.players[seat];
      return normal && !g.mem['ting' + seat] && p.hand.some(id => g.shantenOf(seat, p.hand.filter(x => x !== id)) === 0) ? [{ type: 'declare', what: 'ting' }] : [];
    },
    async onDeclare(g, seat) {
      const p = g.players[seat];
      const banned = new Set(p.hand.filter(id => g.shantenOf(seat, p.hand.filter(x => x !== id)) !== 0));
      let id = await g.ctrl[seat].discard(g, seat, banned);
      if (!p.hand.includes(id) || banned.has(id)) id = p.hand.find(x => !banned.has(x))!;
      g.mem['tingDiscard' + seat] = id;
      g.mem['ting' + seat] = true;
      await g.emit({ t: 'ting', seat });
    },
    bannedDiscards(g, seat, fresh, banned) {
      if (!g.mem['ting' + seat]) return;
      const drawn = [...fresh];
      const id = g.mem['tingDiscard' + seat] ?? drawn[drawn.length - 1];
      for (const x of g.players[seat].hand) if (x !== id) banned.add(x);
    },
    async afterNormalTurn(g, seat) { delete g.mem['tingDiscard' + seat]; },
    scoreSteps(g, ctx, f, steps) {
      alliance().scoreSteps!(g, ctx, f, steps);
      if (g.mem['ting' + ctx.seat] && g.allies(ctx.seat).every(s => g.mem['ting' + s])) steps.push(X2('姐姐等你'));
    },
  },

  // ---------- Ⅶ 胡了再说 ----------
  'vii-01': {
    afterWin: () => 'exit',
    isOver: (g) => g.wins.length >= 3,
  },
  'vii-02': { afterWin: () => 'stay' },
  'vii-03': { afterWin: (g, seat) => (g.players[seat].wins >= 3 ? 'exit' : 'stay') },
  'vii-04': cancelHooks('同牌相斥', 'same'),
  'vii-05': cancelHooks('三元镇煞', 'dragon'),
  'vii-06': cancelHooks('断桥截胡', 'run'),
  'vii-07': cancelHooks('花牌替死', 'flowers'),
  'vii-08': {
    mustSeal: (g, seat) => !g.mem['sealed' + seat],
    onSeal(g, seat) {
      g.mem['sealed' + seat] = true;
      g.announce('镜花水月', '第一次能胡，封牌！', seat, 'jade');
    },
    scoreSteps(g, ctx, f, steps) {
      if (g.mem['sealed' + ctx.seat]) steps.push(X2('镜花水月'));
    },
  },
  'vii-09': {
    onClaim(g, seat, from) {
      const p = g.players[seat];
      if (p.lockTarget === null) {
        p.lockTarget = from;
        g.announce('画地为牢', `只能荣和 ${SEAT_NAMES[from]} 的牌`, seat, 'jade');
      }
    },
    canHu(g, seat, from) {
      const lt = g.players[seat].lockTarget;
      return from === null || lt === null || lt === from;
    },
    scoreSteps(g, ctx, f, steps) {
      if (g.players[ctx.seat].lockTarget !== null) steps.push(X2('画地为牢'));
    },
  },
};

export const SEAT_NAMES = ['你', '下家', '对家', '上家'];

export const SKILLS: SkillDef[] = SKILL_TEXT.map((t) => ({
  ...t,
  implemented: !!IMPL[t.id],
  hooks: IMPL[t.id] || {},
}));

export const IMPLEMENTED = SKILLS.filter((s) => s.implemented);
export const skillById = (id: string) => SKILLS.find((s) => s.id === id) || null;
export { kindName };
