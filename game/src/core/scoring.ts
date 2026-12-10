// 计分：花（基础分）× 倍（倍率）。参考上海敲麻，做了统一简化，规则页中有完整说明。
import { Compiled, decompositions, isSevenPairs, Pattern } from './melds';
import { N_PLAY, isWind, suitOf } from './tiles';
import type { Breakdown, Features, Meld, ScoreStep, WinCtx } from './types';

export const CAP = 200;
export const BASE_HUA = 1; // 底花（花数）
export const HUA_UNIT = 10; // 每 1 花计 10 分：花的部分全部 ×10，倍率不变
export const BASE_SETTLE = BASE_HUA * HUA_UNIT; // 基础结算（不含庄家）

export const RULE_TABLE = {
  hua: [
    ['底花', '每手胡牌固定 +10'],
    ['花牌', '春夏秋冬梅兰竹菊、中发白，每张 +10'],
    ['风牌刻子', '碰出 +10，暗刻 +20'],
    ['杠', '明杠 +10，暗杠 +20；风牌杠再 +20'],
  ],
  mult: [
    ['门清', '×2　没有吃、碰、明杠'],
    ['碰碰胡', '×2　全部是刻子'],
    ['混一色', '×2　一种数牌 + 风牌'],
    ['清一色', '×4　只有一种数牌'],
    ['字一色', '×8　全是风牌'],
    ['七对子', '×2'],
    ['大吊车', '×2　吃碰满四副，单吊胡牌'],
    ['无花果', '花直接按封顶 200 计，再乘倍　胡牌时有效花牌数为零'],
    ['杠上开花', '×2'],
    ['海底捞月', '×2　摸最后一张自摸'],
    ['抢杠胡', '×2'],
    ['天胡 / 地胡', '×8 / ×4'],
  ],
  pay: [
    ['敲', '听牌时宣告并锁手，胡牌须先敲（天胡、地胡除外）'],
    ['自摸', '其余每家各付 花×倍'],
    ['点炮', '点炮者一家付 花×倍'],
    ['单花', '只有一朵花只能自摸，特殊牌型除外'],
    ['封顶', '花（加法部分）最多 200，封顶之后照样乘倍'],
  ],
};

export interface WinInput {
  concealed: number[]; // 牌种（已包含胡的那张，长度 = 3n+2）
  melds: Meld[];
  meldKinds: number[][]; // 每副明牌的牌种（考虑染色）
  flowers: number[]; // 计花的花牌数量来源（id），flowersVoid 时为空
  flowerCount: number; // 花牌张数（可被技能改为 0）
  winKind: number;
  ctx: WinCtx;
  isDealer: boolean;
  cr: Compiled;
  sevenPairsAllowed: boolean;
  flushAllowed: boolean;
}

export interface Candidate {
  features: Features;
  steps: ScoreStep[];
  title: string;
}

function countArr(kinds: number[]): number[] {
  const c = new Array(N_PLAY).fill(0);
  for (const k of kinds) c[k]++;
  return c;
}

export function evaluateCandidates(w: WinInput): Candidate[] {
  const counts = countArr(w.concealed);
  const need = 4 - w.melds.length;
  const decs: { melds: Pattern[]; pair: number; seven: boolean }[] = decompositions(counts, need, w.cr).map((d) => ({
    ...d,
    seven: false,
  }));
  if (w.sevenPairsAllowed && need === 4 && isSevenPairs(counts)) decs.push({ melds: [], pair: -1, seven: true });
  const allKinds = [...w.concealed, ...w.meldKinds.flat()];
  const out: Candidate[] = [];
  for (const d of decs) out.push(buildCandidate(w, d, allKinds));
  return out;
}

function buildCandidate(w: WinInput, d: { melds: Pattern[]; pair: number; seven: boolean }, allKinds: number[]): Candidate {
  const steps: ScoreStep[] = [];
  steps.push({ kind: 'hua', label: '底花', value: BASE_HUA });
  if (w.flowerCount > 0) steps.push({ kind: 'hua', label: `花牌 ×${w.flowerCount}`, value: w.flowerCount });

  // 风刻 / 杠
  for (let i = 0; i < w.melds.length; i++) {
    const m = w.melds[i];
    const k = w.meldKinds[i][0];
    const wind = isWind(k) && m.pattern.type === 'pung';
    if (m.type === 'peng' && wind) steps.push({ kind: 'hua', label: '风牌碰', value: 1 });
    if (m.type === 'mgang' || m.type === 'bgang') steps.push({ kind: 'hua', label: wind ? '风牌明杠' : '明杠', value: wind ? 3 : 1 });
    if (m.type === 'agang') steps.push({ kind: 'hua', label: wind ? '风牌暗杠' : '暗杠', value: wind ? 4 : 2 });
  }
  if (!d.seven) {
    for (const p of d.melds) {
      if (p.type === 'pung' && isWind(p.kinds[0])) {
        const open = !w.ctx.selfDraw && p.kinds[0] === w.winKind;
        steps.push({ kind: 'hua', label: open ? '风牌刻子' : '风牌暗刻', value: open ? 1 : 2 });
      }
    }
  }

  const meldPatterns = [...w.melds.map((m) => m.pattern), ...d.melds];
  const triSets = meldPatterns.filter((p) => p.type === 'tri').length;
  const sum15Sets = meldPatterns.filter((p) => p.type === 'sum15').length;

  const suits = new Set<number>();
  let hasWind = false;
  for (const k of allKinds) {
    if (isWind(k)) hasWind = true;
    else suits.add(suitOf(k));
  }
  const ziyise = suits.size === 0;
  const qing = w.flushAllowed && suits.size === 1 && !hasWind;
  const hun = w.flushAllowed && suits.size === 1 && hasWind;
  const pengpeng = !d.seven && meldPatterns.every((p) => p.type !== 'seq');
  const menqing = w.melds.every((m) => m.type === 'agang');
  const diaoche = w.melds.length === 4;
  const noFlower = w.flowerCount === 0;

  const features: Features = {
    sevenPairs: d.seven,
    pengpeng,
    qing,
    hun,
    ziyise,
    menqing,
    diaoche,
    noFlower,
    triSets,
    sum15Sets,
    allKinds,
    meldPatterns,
    pair: d.pair,
  };

  const names: string[] = [];
  const mult = (label: string, value: number) => {
    steps.push({ kind: 'mult', label, value });
    names.push(label);
  };
  if (w.ctx.heaven) mult('天胡', 8);
  else if (w.ctx.earth) mult('地胡', 4);
  if (ziyise) mult('字一色', 8);
  if (qing) mult('清一色', 4);
  if (hun) mult('混一色', 2);
  if (pengpeng) mult('碰碰胡', 2);
  if (d.seven) mult('七对子', 2);
  if (menqing) mult('门清', 2);
  if (diaoche) mult('大吊车', 2);
  if (noFlower) names.push('无花果');
  if (w.ctx.gangFlower) mult('杠上开花', 2);
  if (w.ctx.lastTile && w.ctx.selfDraw) mult('海底捞月', 2);
  if (w.ctx.robbing) mult('抢杠胡', 2);

  const title = names.length ? names.slice(0, 3).join(' · ') : w.ctx.selfDraw ? '自摸' : '平胡';
  return { features, steps, title };
}

export function finalize(rawSteps: ScoreStep[], title: string, features: Features): Breakdown {
  const steps = rawSteps.map((s) => (s.kind === 'hua' ? { ...s, value: s.value * HUA_UNIT } : s));
  let hua = 0;
  let mult = 1;
  for (const s of steps) {
    if (s.kind === 'hua') hua += s.value;
    else mult *= s.value;
  }
  hua = Math.max(0, hua);
  // 封顶只管加法：花最多 200；之后照样乘倍（无花果直接按 200 花再乘）
  if (features.noFlower) {
    steps.push({ kind: 'mult', label: '无花果', value: 1 });
    return { steps, hua: CAP, mult, value: CAP * mult, capped: true, title, features };
  }
  const capped = hua > CAP;
  hua = Math.min(CAP, hua);
  return { steps, hua, mult, value: hua * mult, ...(capped ? { capped: true } : {}), title, features };
}
