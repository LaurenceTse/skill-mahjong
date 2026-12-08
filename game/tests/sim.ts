// 无界面全 AI 对局：检查牌数守恒、无死循环、每盘合法结束
import { AIController } from '../src/core/ai';
import { Engine } from '../src/core/engine';
import { SKILLS, SkillDef } from '../src/core/skills';
import { TOTAL_TILES } from '../src/core/tiles';

const hands = +(process.argv[2] || 30);
const only = process.argv[3];
const skills: (SkillDef | null)[] = only ? SKILLS.filter((s) => s.id === only) : [null, ...SKILLS];
if (skills.some(s => s && !s.implemented)) throw new Error('unimplemented skill');
let total = 0;
const t0 = Date.now();
for (const sk of skills) {
  let wins = 0, draws = 0, maxV = 0, sumDelta = 0;
  const titles = new Map<string, number>();
  for (let h = 0; h < hands; h++) {
    const ai = new AIController(0);
    const view = {
      emit: async () => {
        if (g.deltas.some(d => !Number.isSafeInteger(d)) || g.deltas.reduce((a, b) => a + b, 0) !== 0) throw new Error('event zero-sum broken');
        const ids = [...g.wall, ...g.removed, ...(g.mem.wonTiles || []), ...g.players.flatMap(p => [...p.hand, ...p.flowers, ...p.sealed, ...p.discards.map(d => d.id), ...p.melds.flatMap(m => m.tiles)])];
        if (new Set(ids).size !== TOTAL_TILES) throw new Error(`duplicate or missing tile skill=${sk?.id}`);
        if (g.tileConservation() !== TOTAL_TILES) throw new Error(`conservation ${g.tileConservation()} skill=${sk?.id}`);
      },
    };
    const g: Engine = new Engine({ seed: 1000 + h, dealer: h % 4, skill: sk, controllers: [ai, ai, ai, ai], view, prevWinner: h % 5 === 0 ? null : (h + 1) % 4 });
    const res = await g.run();
    if (g.tileConservation() !== TOTAL_TILES) throw new Error('conservation end');
    for (const p of g.players) if (!p.out && p.hand.length + p.melds.length * 3 < 13 && res.wins.length === 0) throw new Error(`bad hand size seat ${p.seat} ${p.hand.length}`);
    const sd = res.deltas.reduce((a, b) => a + b, 0);
    if (sd !== 0) throw new Error('zero-sum broken');
    sumDelta += Math.abs(sd);
    if (res.drawGame) draws++;
    wins += res.wins.length;
    for (const w of res.wins) { maxV = Math.max(maxV, w.breakdown.value); titles.set(w.breakdown.title, (titles.get(w.breakdown.title) || 0) + 1); }
    total++;
  }
  const top = [...titles].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k}:${v}`).join(' ');
  console.log(`${(sk?.code || 'BASE').padEnd(6)} ${(sk?.name || '无技能').padEnd(6)} wins=${wins} draws=${draws} maxV=${maxV} ${top}`);
}
console.log(`OK ${total} hands in ${Date.now() - t0}ms`);
