import { AIController } from '../src/core/ai';
import { Engine } from '../src/core/engine';
import { IMPLEMENTED } from '../src/core/skills';
console.log('implemented', IMPLEMENTED.length, 'missing', (await import('../src/core/skills')).SKILLS.filter(s=>!s.implemented).map(s=>s.code).join(' '));
const vals: number[] = []; const mults: number[] = []; let special = 0, n = 0;
const SPECIAL = ['清一色','字一色','碰碰胡','混一色','七对子','大吊车','杠上开花','海底捞月','抢杠胡','天胡','地胡'];
const skills = [null, ...IMPLEMENTED.filter(s => s.id !== 'iii-04')];
for (let h = 0; h < 160; h++) {
  const ai = new AIController(0);
  const sk = skills[h % skills.length];
  const g = new Engine({ seed: 5000 + h, dealer: h % 4, skill: sk, controllers: [ai, ai, ai, ai] });
  const r = await g.run();
  for (const w of r.wins) { n++; vals.push(w.breakdown.value); mults.push(w.breakdown.mult); if (w.breakdown.steps.some(s => s.kind === 'mult' && (SPECIAL.includes(s.label) || s.skill))) special++; }
}
vals.sort((a, b) => a - b); mults.sort((a, b) => a - b);
const pct = (a: number[], p: number) => a[Math.floor(a.length * p)];
console.log('wins', n, 'special%', (100 * special / n).toFixed(1), 'value p50/p75/p85/p90', pct(vals, .5), pct(vals, .75), pct(vals, .85), pct(vals, .9), 'mult p85', pct(mults, .85));
