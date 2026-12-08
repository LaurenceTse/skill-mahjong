// 通用面子判定：面子由“模式表”生成，技能（Ⅲ 组）可以往表里加新的合法组合。
// 胡牌判定、拆解、向听数都走同一套回溯，AI 自动适配技能规则。
import { N_PLAY, isSuited, kindFrom, rankOf, suitOf } from './tiles';

export type MeldType = 'seq' | 'pung' | 'tri' | 'sum15';

export interface MeldRules {
  gapRun?: boolean; // Ⅲ-01 断桥可渡
  ringRun?: boolean; // Ⅲ-03 环形顺子
  triColor?: boolean; // Ⅲ-02 三色同刻
  sum15?: boolean; // Ⅲ-04 三门归一
}

export interface Pattern {
  kinds: number[]; // 升序
  type: MeldType;
}

export interface Compiled {
  key: string;
  patterns: Pattern[];
  byMin: Pattern[][]; // 以最小牌种为索引
  taatsuByMin: number[][]; // i -> 与 i 构成搭子的 j (j>i)
  // 吃/特殊碰判定用：含某牌种的非刻子模式
  containing: Pattern[][];
}

const cache = new Map<string, Compiled>();

export function compileRules(r: MeldRules = {}): Compiled {
  const key = `${+!!r.gapRun}${+!!r.ringRun}${+!!r.triColor}${+!!r.sum15}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const seen = new Set<string>();
  const patterns: Pattern[] = [];
  const add = (kinds: number[], type: MeldType) => {
    const ks = kinds.slice().sort((a, b) => a - b);
    const id = ks.join(',');
    if (seen.has(id)) return;
    seen.add(id);
    patterns.push({ kinds: ks, type });
  };
  for (let k = 0; k < N_PLAY; k++) add([k, k, k], 'pung');
  for (let s = 0; s < 3; s++) {
    for (let a = 1; a <= 7; a++) add([kindFrom(s, a), kindFrom(s, a + 1), kindFrom(s, a + 2)], 'seq');
    if (r.gapRun) {
      for (let a = 1; a <= 9; a++)
        for (let b = a + 1; b <= Math.min(9, a + 2); b++)
          for (let c = b + 1; c <= Math.min(9, b + 2); c++) add([kindFrom(s, a), kindFrom(s, b), kindFrom(s, c)], 'seq');
    }
    if (r.ringRun) {
      add([kindFrom(s, 8), kindFrom(s, 9), kindFrom(s, 1)], 'seq');
      add([kindFrom(s, 9), kindFrom(s, 1), kindFrom(s, 2)], 'seq');
    }
  }
  if (r.triColor) for (let a = 1; a <= 9; a++) add([kindFrom(0, a), kindFrom(1, a), kindFrom(2, a)], 'tri');
  if (r.sum15)
    for (let a = 1; a <= 9; a++)
      for (let b = 1; b <= 9; b++) {
        const c = 15 - a - b;
        if (c >= 1 && c <= 9) add([kindFrom(0, a), kindFrom(1, b), kindFrom(2, c)], 'sum15');
      }

  const byMin: Pattern[][] = Array.from({ length: N_PLAY }, () => []);
  const containing: Pattern[][] = Array.from({ length: N_PLAY }, () => []);
  const taatsu: Set<number>[] = Array.from({ length: N_PLAY }, () => new Set());
  for (const p of patterns) {
    byMin[p.kinds[0]].push(p);
    if (p.type === 'pung') continue;
    for (const k of new Set(p.kinds)) containing[k].push(p);
    for (let x = 0; x < 3; x++)
      for (let y = x + 1; y < 3; y++) {
        const [i, j] = [p.kinds[x], p.kinds[y]];
        if (i !== j) taatsu[i].add(j);
      }
  }
  const compiled: Compiled = {
    key,
    patterns,
    byMin,
    containing,
    taatsuByMin: taatsu.map((s) => [...s].sort((a, b) => a - b)),
  };
  cache.set(key, compiled);
  return compiled;
}

function takePattern(c: number[], p: Pattern): boolean {
  for (let i = 0; i < 3; i++) {
    if (c[p.kinds[i]] <= 0) {
      for (let j = 0; j < i; j++) c[p.kinds[j]]++;
      return false;
    }
    c[p.kinds[i]]--;
  }
  return true;
}
function putPattern(c: number[], p: Pattern) {
  for (const k of p.kinds) c[k]++;
}

function firstNonZero(c: number[], from: number): number {
  for (let i = from; i < N_PLAY; i++) if (c[i] > 0) return i;
  return N_PLAY;
}

// 只判断剩余牌能否全部拆成面子（无将）
function allMelds(c: number[], cr: Compiled, from: number): boolean {
  const i = firstNonZero(c, from);
  if (i === N_PLAY) return true;
  for (const p of cr.byMin[i]) {
    if (takePattern(c, p)) {
      const ok = allMelds(c, cr, i);
      putPattern(c, p);
      if (ok) return true;
    }
  }
  return false;
}

export function isSevenPairs(c: number[]): boolean {
  let pairs = 0;
  for (let k = 0; k < N_PLAY; k++) {
    if (c[k] % 2) return false;
    pairs += c[k] / 2;
  }
  return pairs === 7;
}

export function canWin(c: number[], needMelds: number, cr: Compiled, sevenPairs = true): boolean {
  const total = c.reduce((a, b) => a + b, 0);
  if (total !== needMelds * 3 + 2) return false;
  if (sevenPairs && needMelds === 4 && isSevenPairs(c)) return true;
  for (let k = 0; k < N_PLAY; k++) {
    if (c[k] >= 2) {
      c[k] -= 2;
      const ok = allMelds(c, cr, 0);
      c[k] += 2;
      if (ok) return true;
    }
  }
  return false;
}

export interface Decomp {
  melds: Pattern[];
  pair: number;
}

export function decompositions(c0: number[], needMelds: number, cr: Compiled, limit = 64): Decomp[] {
  const c = c0.slice();
  const out: Decomp[] = [];
  const stack: Pattern[] = [];
  const rec = (from: number, pair: number) => {
    if (out.length >= limit) return;
    const i = firstNonZero(c, from);
    if (i === N_PLAY) {
      out.push({ melds: stack.slice(), pair });
      return;
    }
    for (const p of cr.byMin[i]) {
      if (takePattern(c, p)) {
        stack.push(p);
        rec(i, pair);
        stack.pop();
        putPattern(c, p);
      }
    }
  };
  for (let k = 0; k < N_PLAY; k++) {
    if (c[k] >= 2) {
      c[k] -= 2;
      rec(0, k);
      c[k] += 2;
    }
  }
  return out;
}

// Bounded memoization shares exact hand evaluations across AI discard candidates.
const shantenCache = new Map<string, number>();

// 向听数：-1 = 已胡，0 = 听牌
export function shanten(c0: number[], needMelds: number, cr: Compiled, sevenPairs = true): number {
  const cacheKey = `${cr.key}:${needMelds}:${+sevenPairs}:${String.fromCharCode(...c0)}`;
  const cached = shantenCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const c = c0.slice();
  let best = needMelds * 2;
  const seen = new Set<string>();
  const rec = (from: number, m: number, t: number, p: number) => {
    const i = firstNonZero(c, from);
    if (best === -1) return;
    // 同一剩余牌 + 同一 (m,t,p) 的子树只搜一次
    const tt0 = Math.min(t, needMelds - m);
    const key = String.fromCharCode(...c) + m + tt0 + p;
    if (seen.has(key)) return;
    seen.add(key);
    // 乐观下界：剩余牌全部成面子/搭子也无法更优则剪枝
    let rest = 0;
    for (let x = i; x < N_PLAY; x++) rest += c[x];
    const addM = Math.min(needMelds - m, Math.floor(rest / 3));
    const left = rest - addM * 3;
    const lb = needMelds * 2 - (m + addM) * 2 - Math.min(t + Math.floor(left / 2), needMelds - m - addM) - (p || (left >= 2 ? 1 : 0));
    if (lb >= best) return;
    if (i === N_PLAY) {
      const tt = Math.min(t, needMelds - m);
      const s = needMelds * 2 - m * 2 - tt - p;
      if (s < best) best = s;
      return;
    }
    for (const pt of cr.byMin[i]) {
      if (m < needMelds && takePattern(c, pt)) {
        rec(i, m + 1, t, p);
        putPattern(c, pt);
      }
    }
    if (c[i] >= 2) {
      c[i] -= 2;
      if (p === 0) rec(i, m, t, 1);
      if (m + t < needMelds) rec(i, m, t + 1, p);
      c[i] += 2;
    }
    if (m + t < needMelds) {
      for (const j of cr.taatsuByMin[i]) {
        if (c[j] > 0) {
          c[i]--;
          c[j]--;
          rec(i, m, t + 1, p);
          c[i]++;
          c[j]++;
        }
      }
    }
    c[i]--;
    rec(i, m, t, p);
    c[i]++;
  };
  rec(0, 0, 0, 0);
  if (sevenPairs && needMelds === 4) {
    let pairs = 0,
      kinds = 0;
    for (let k = 0; k < N_PLAY; k++) {
      if (c0[k] > 0) kinds++;
      pairs += Math.floor(c0[k] / 2);
    }
    const sp = 6 - Math.min(pairs, 7) + Math.max(0, 7 - kinds);
    if (sp < best) best = sp;
  }
  if (shantenCache.size >= 200_000) shantenCache.clear();
  shantenCache.set(cacheKey, best);
  return best;
}

// 对某张打出的牌：能吃的组合（返回需要从手里拿出的两个牌种）
export function chiOptions(c: number[], k: number, cr: Compiled): { pattern: Pattern; use: number[] }[] {
  if (!isSuited(k)) return [];
  const res: { pattern: Pattern; use: number[] }[] = [];
  for (const p of cr.containing[k]) {
    if (p.type !== 'seq') continue;
    const rest = p.kinds.slice();
    rest.splice(rest.indexOf(k), 1);
    const need = new Map<number, number>();
    for (const r of rest) need.set(r, (need.get(r) || 0) + 1);
    if ([...need].every(([kk, n]) => c[kk] >= n)) res.push({ pattern: p, use: rest });
  }
  return res;
}

// 特殊刻子（三色同刻、三门归一）可以“碰”
export function specialPengOptions(c: number[], k: number, cr: Compiled): { pattern: Pattern; use: number[] }[] {
  if (!isSuited(k)) return [];
  const res: { pattern: Pattern; use: number[] }[] = [];
  for (const p of cr.containing[k]) {
    if (p.type !== 'tri' && p.type !== 'sum15') continue;
    const rest = p.kinds.slice();
    rest.splice(rest.indexOf(k), 1);
    if (rest.every((r) => c[r] >= 1)) res.push({ pattern: p, use: rest });
  }
  return res;
}

export function describePattern(p: Pattern): string {
  if (p.type === 'tri') return '三色同刻';
  if (p.type === 'sum15') return '三门归一';
  if (p.type === 'pung') return '刻子';
  const ranks = p.kinds.map(rankOf);
  if (ranks.includes(1) && ranks.includes(9)) return '环形顺';
  const [a, b, cc] = ranks;
  if (b - a === 1 && cc - b === 1) return '顺子';
  return '断桥顺';
}

export { suitOf };
