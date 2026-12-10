// 技能性能扫描：每个技能跑若干手全 AI 对局，统计 AI 决策与引擎两步之间同步计算的最长耗时（手机上 >50ms 就会感到卡）
import { AIController } from '../src/core/ai';
import { Engine, type Controller, type GameEvent } from '../src/core/engine';
import { SKILLS, type SkillDef } from '../src/core/skills';

const hands = +(process.argv[2] || 12);
const only = process.argv[3];
const list: (SkillDef | null)[] = only ? SKILLS.filter((s) => s.id === only || s.name === only) : [null, ...SKILLS];
const rows: [string, number, number, string][] = [];
for (const sk of list) {
  let maxAi = 0, maxGap = 0, worst = '';
  let mark = performance.now();
  const ai = new AIController(0);
  const wrap = (name: keyof Controller) => async (...a: any[]) => {
    const gap = performance.now() - mark; if (gap > maxGap) { maxGap = gap; worst = 'engine→' + name; }
    const t = performance.now(); const r = await (ai as any)[name](...a); const d = performance.now() - t;
    if (d > maxAi) { maxAi = d; if (d > maxGap) worst = 'ai.' + name; }
    mark = performance.now(); return r;
  };
  const ctrl: Controller = { selfAction: wrap('selfAction'), discard: wrap('discard'), respond: wrap('respond'), ask: wrap('ask') } as any;
  for (let h = 0; h < hands; h++) {
    const view = { emit: async (e: GameEvent) => { const gap = performance.now() - mark; if (gap > maxGap) { maxGap = gap; worst = 'engine→' + e.t; } mark = performance.now(); } };
    const g = new Engine({ seed: 500 + h, dealer: h % 4, skill: sk, controllers: [ctrl, ctrl, ctrl, ctrl], view, prevWinner: null });
    mark = performance.now();
    await g.run();
  }
  rows.push([sk ? `${sk.id} ${sk.name}` : 'BASE 无技能', maxAi, maxGap, worst]);
}
rows.sort((a, b) => Math.max(b[1], b[2]) - Math.max(a[1], a[2]));
for (const r of rows) console.log(`${r[0].padEnd(16)} ai=${r[1].toFixed(1)}ms gap=${r[2].toFixed(1)}ms ${r[3]}`);
