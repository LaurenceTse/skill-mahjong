// 与无剪枝暴力实现比对向听数
import assert from 'node:assert/strict';
import { compileRules, shanten } from '../src/core/melds';
import { Rng } from '../src/core/rng';
import { N_PLAY } from '../src/core/tiles';
function brute(c: number[], need: number, cr: any): number {
  let best = need * 2;
  const rec = (from: number, m: number, t: number, p: number) => {
    let i = from; while (i < N_PLAY && !c[i]) i++;
    if (i === N_PLAY) { best = Math.min(best, need * 2 - m * 2 - Math.min(t, need - m) - p); return; }
    for (const pt of cr.byMin[i]) { const ok = pt.kinds.every((k: number) => c[k] > 0) && (pt.kinds[0] !== pt.kinds[1] || c[i] >= 3);
      if (ok && m < need) { pt.kinds.forEach((k: number) => c[k]--); rec(i, m + 1, t, p); pt.kinds.forEach((k: number) => c[k]++); } }
    if (c[i] >= 2) { c[i] -= 2; if (!p) rec(i, m, t, 1); if (m + t < need) rec(i, m, t + 1, p); c[i] += 2; }
    if (m + t < need) for (const j of cr.taatsuByMin[i]) if (c[j]) { c[i]--; c[j]--; rec(i, m, t + 1, p); c[i]++; c[j]++; }
    c[i]--; rec(i, m, t, p); c[i]++;
  };
  rec(0, 0, 0, 0); return best;
}
const rng = new Rng(7);
for (const rules of [{}, { gapRun: true }, { ringRun: true, triColor: true }]) {
  const cr = compileRules(rules);
  for (let n = 0; n < 300; n++) {
    const pool: number[] = []; for (let k = 0; k < N_PLAY; k++) for (let x = 0; x < 4; x++) pool.push(k);
    rng.shuffle(pool); const c = new Array(N_PLAY).fill(0); pool.slice(0, 13).forEach((k) => c[k]++);
    assert.equal(shanten(c, 4, cr, false), brute(c.slice(), 4, cr), JSON.stringify(rules) + c.join(','));
  }
}
console.log('shanten matches brute force');
