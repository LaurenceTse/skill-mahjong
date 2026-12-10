import assert from 'node:assert/strict';
import { Engine, type Controller, type GameEvent } from '../src/core/engine';
import { AIController } from '../src/core/ai';
import { allTileIds, kindOf } from '../src/core/tiles';
import { skillById } from '../src/core/skills';
import { CAP, finalize } from '../src/core/scoring';
import type { WinCtx } from '../src/core/types';

const ordinary = [0, 1, 2, 9, 10, 11, 18, 19, 20, 27, 27, 27, 28];
function fixture(kinds = ordinary) {
  const events: GameEvent[] = [];
  const controllers: Controller[] = Array.from({ length: 4 }, () => ({
    selfAction: async () => null,
    discard: async (g, s, banned) => g.players[s].hand.find(id => !banned.has(id))!,
    respond: async () => null, ask: async () => -1,
  }));
  const g = new Engine({ seed: 42, dealer: 0, skill: null, controllers, view: { emit: async e => { events.push(e); } } });
  g.wall = allTileIds();
  const tile = (k: number) => {
    const i = g.wall.findIndex(id => kindOf(id) === k);
    assert.ok(i >= 0);
    return g.wall.splice(i, 1)[0];
  };
  g.players[1].hand = kinds.map(tile);
  const ctx = (id: number, selfDraw = false): WinCtx => ({ seat: 1, tile: id, selfDraw, from: selfDraw ? null : 0, gangFlower: false, lastTile: false, robbing: false, heaven: false, earth: false });
  const internal = g as unknown as {
    turn(next: { seat: number; draw: number; mode: 'normal' | 'call' | 'gang' }): Promise<unknown>;
    responseWindow(from: number, id: number, huOnly: boolean): Promise<unknown>;
    robKong(seat: number, id: number): Promise<unknown>;
  };
  return { g, tile, ctx, controllers, events, internal };
}

{
  const { g, tile, ctx } = fixture();
  g.players[1].flowers.push(tile(31), tile(32));
  const id = tile(28), c = ctx(id);
  const hand = [...g.players[1].hand, id];
  const bd = g.evaluate(c, hand);
  g.dealer = 1;
  assert.equal(g.evaluate(c, hand).value, bd.value);
  assert.ok(!bd.steps.some(s => s.label === '坐庄'));
  for (const dealer of [0, 1, 2, 3]) {
    g.dealer = dealer;
    assert.deepEqual(g.basicPayments(c, 40).map(p => p.amount), [40]);
    assert.deepEqual(g.basicPayments(ctx(id, true), 40).map(p => p.amount), [40, 40, 40]);
  }
}
{
  const { g, tile } = fixture();
  const p = g.players[1], id = tile(28);
  assert.equal(p.qiao, false); assert.deepEqual(p.qiaoWaits, []);
  assert.equal(g.canRon(1, 0, id), false);
  p.qiao = true; assert.equal(g.canRon(1, 0, id), true);
  p.hand.push(id); p.qiao = false;
  assert.ok(!g.selfOptions(1, true).some(o => o.type === 'zimo'));
  p.qiao = true; assert.ok(g.selfOptions(1, true).some(o => o.type === 'zimo'));
  p.qiao = false; g.drawsTaken[1] = 1;
  assert.ok(g.selfOptions(1, true).some(o => o.type === 'zimo')); // 地胡
  g.dealer = 1;
  assert.ok(g.selfOptions(1, true).some(o => o.type === 'zimo')); // 天胡
  g.anyCall = true;
  assert.ok(!g.selfOptions(1, true).some(o => o.type === 'zimo'));
}
for (const mode of ['normal', 'call'] as const) {
  const { g, tile, controllers, internal, events } = fixture();
  const p = g.players[1];
  const extra = tile(29); p.hand.push(extra);
  assert.ok(g.selfOptions(1, false).some(o => o.type === 'qiao'));
  assert.equal((await new AIController().selfAction(g, 1, g.selfOptions(1, false)))?.type, 'qiao');
  controllers[1].selfAction = async (_g, _s, opts) => opts.find(o => o.type === 'qiao') ?? null;
  controllers[1].discard = async (_g, _s, banned) => {
    assert.ok(!banned.has(extra));
    for (const id of p.hand) assert.equal(banned.has(id), g.shantenOf(1, p.hand.filter(x => x !== id)) !== 0);
    return extra;
  };
  await internal.turn({ seat: 1, draw: 0, mode });
  assert.equal(p.qiao, true); assert.deepEqual(p.qiaoWaits, [28]);
  assert.deepEqual(events.filter(e => e.t === 'qiao' || e.t === 'discard').map(e => e.t), ['qiao', 'discard']);
  const fresh = tile(5), flower = tile(31);
  // A flower is replaced from the tail; only its replacement may be discarded.
  g.wall = [flower, ...g.wall, fresh];
  controllers[1].discard = async (_g, _s, banned) => {
    assert.deepEqual(p.hand.filter(id => !banned.has(id)), [fresh]);
    return p.hand[0]; // Engine also enforces the lock against an invalid controller.
  };
  await internal.turn({ seat: 1, draw: 1, mode: 'normal' });
  assert.equal(p.discards.at(-1)?.id, fresh);
  assert.deepEqual(p.qiaoWaits, [28]);
  const fourth = tile(27);
  assert.ok(!g.claimOptions(1, 0, fourth, false).some(o => o.type !== 'hu'));
  p.hand.push(fourth);
  assert.ok(!g.selfOptions(1, true).some(o => o.type === 'angang' || o.type === 'bgang'));
}
// Extra draws must offer qiao at the final discard, without locking surplus tiles in hand.
{
  const { g, tile, controllers, internal } = fixture();
  g.skill = skillById('i-01');
  controllers[1].discard = (g, seat, banned) => new AIController().discard(g, seat, banned);
  const a = tile(4), b = tile(5);
  g.wall = [a, b, ...g.wall];
  controllers[1].selfAction = async (_g, _s, opts) => opts.find(o => o.type === 'qiao') ?? null;
  await internal.turn({ seat: 1, draw: 2, mode: 'normal' });
  assert.equal(g.players[1].qiao, true);
  assert.equal(g.players[1].hand.length, 13);
  assert.ok(g.players[1].qiaoWaits.length > 0);
  const drawn = [tile(6), tile(7)]; g.wall = [...drawn, ...g.wall];
  controllers[1].discard = async (_g, _s, banned) => {
    assert.ok(g.players[1].hand.filter(id => !banned.has(id)).every(id => drawn.includes(id)));
    return g.players[1].hand.find(id => !banned.has(id))!;
  };
  await internal.turn({ seat: 1, draw: 2, mode: 'normal' });
  assert.deepEqual(g.players[1].discards.slice(-2).map(d => d.id).sort(), drawn.sort());
}
{
  const { g, tile } = fixture([]);
  const p = g.players[1];
  const ids = [tile(0), tile(0), tile(0)];
  p.melds.push({ type: 'peng', pattern: { type: 'pung', kinds: [0, 0, 0] }, tiles: ids, from: 0, claimed: ids[0] });
  p.hand = [0, 1, 2, 3, 9, 10, 11, 18, 19, 20, 28].map(tile);
  assert.ok(g.selfOptions(1, true).some(o => o.type === 'bgang'));
  p.qiao = true;
  assert.ok(!g.selfOptions(1, true).some(o => o.type === 'bgang'));
}
for (const flowers of [0, 1, 2]) {
  const { g, tile, internal } = fixture();
  const p = g.players[1]; p.qiao = true;
  for (let i = 0; i < flowers; i++) p.flowers.push(tile(31 + i));
  const id = tile(28);
  assert.equal(g.canRon(1, 0, id), flowers !== 1);
  assert.equal(g.claimOptions(1, 0, id, false).some(o => o.type === 'hu'), flowers !== 1);
  if (flowers === 1) {
    g.players[0].hand.push(id);
    assert.equal(await internal.robKong(0, id), null);
    p.flowersVoid = true;
    assert.equal(g.canRon(1, 0, id), true);
    p.flowersVoid = false;
  }
  p.hand.push(id);
  assert.ok(g.selfOptions(1, true).some(o => o.type === 'zimo'));
}
{
  const { g, tile } = fixture([0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 0, 0, 8]);
  g.players[1].qiao = true; g.players[1].flowers.push(tile(31));
  assert.equal(g.canRon(1, 0, tile(8)), true); // 清一色
}
{
  const { g, tile, ctx } = fixture();
  const id = tile(28), hand = [...g.players[1].hand, id];
  const bd = g.evaluate(ctx(id), hand);
  assert.equal(bd.value, CAP * bd.mult); assert.equal(bd.hua, CAP); assert.equal(bd.capped, true);
  assert.ok(bd.steps.some(s => s.kind === 'mult' && s.label === '无花果'));
  g.players[1].flowers.push(tile(31)); g.players[1].flowersVoid = true;
  assert.equal(g.evaluate(ctx(id), hand).value, CAP * bd.mult);
  const features = { ...bd.features, noFlower: false };
  // 封顶只管花：30 花 ×16 = 480 不封顶；250 花 → 200 花再 ×2 = 400
  assert.equal(finalize([{ kind: 'hua', label: 'test', value: 3 }, { kind: 'mult', label: 'test', value: 16 }], 'test', features).value, 480);
  assert.equal(finalize([{ kind: 'hua', label: 'test', value: 3 }, { kind: 'mult', label: 'test', value: 16 }], 'test', features).capped, undefined);
  assert.equal(finalize([{ kind: 'hua', label: 'test', value: 25 }, { kind: 'mult', label: 'test', value: 2 }], 'test', features).value, 400);
  assert.equal(finalize([{ kind: 'hua', label: 'test', value: 25 }, { kind: 'mult', label: 'test', value: 2 }], 'test', features).capped, true);
  assert.equal(finalize([{ kind: 'hua', label: 'test', value: 3 }], 'test', features).capped, undefined);
  assert.equal(finalize([{ kind: 'hua', label: 'zero', value: 0 }], 'test', bd.features).value, CAP);
}
for (const hu of [false, true]) {
  const { g, tile, controllers, events, internal } = fixture(hu ? ordinary : []);
  const id = tile(hu ? 28 : 4), k = g.k(id);
  g.players[0].discards.push({ id, flipped: false });
  if (hu) g.players[1].qiao = true;
  else g.players[1].hand = [tile(k - 1), tile(k + 1)];
  g.players[2].hand = [tile(k), tile(k)];
  controllers[1].respond = async (_g, _s, _id, _from, opts) => opts.find(o => o.type === (hu ? 'hu' : 'chi')) ?? null;
  controllers[2].respond = async (_g, _s, _id, _from, opts) => opts.find(o => o.type === 'peng') ?? null;
  await internal.responseWindow(0, id, false);
  const snatch = events.find(e => e.t === 'snatch');
  assert.deepEqual(snatch, { t: 'snatch', seat: hu ? 1 : 2, losers: [hu ? 2 : 1], label: hu ? '胡' : '碰', from: 0 });
  assert.equal(events[events.indexOf(snatch!) - 1].t, hu ? 'win' : 'call');
}
// 敲后：摸到与碰过刻子同样的牌可加杠；暗杠只在不改听时出现
{
  const { g, tile } = fixture([0, 1, 2, 9, 10, 11, 18, 19, 20, 28]);
  const p = g.players[1];
  const pk = [tile(27), tile(27), tile(27)];
  p.melds.push({ type: 'peng', pattern: { kinds: [27, 27, 27], type: 'pung' }, tiles: pk, from: 0, claimed: pk[2] });
  p.qiao = true; p.qiaoWaits = [28];
  const d = tile(27); p.hand.push(d);
  const o = g.selfOptions(1, true, true, d);
  assert.ok(o.some(x => x.type === 'bgang'));
  p.hand.pop(); const other = tile(5); p.hand.push(other);
  assert.ok(!g.selfOptions(1, true, true, other).some(x => x.type === 'bgang' || x.type === 'angang'));
}
{
  // 已有暗刻、单骑听：摸到第四张暗杠不改听，可以杠
  const { g, tile } = fixture([0, 0, 0, 9, 10, 11, 18, 19, 20, 27, 27, 27, 28]);
  const p = g.players[1]; p.qiao = true; p.qiaoWaits = [28];
  const d = tile(0); p.hand.push(d);
  assert.ok(g.selfOptions(1, true, true, d).some(x => x.type === 'angang'));
}
// 包三口：B(2) 喂了 A(1) 三口 → A 要付的钱全部由 B 代付；付给 B 的免付
{
  const { g, tile } = fixture();
  const A = g.players[1];
  for (const k of [0, 9, 18]) { const t = [tile(k), tile(k), tile(k)]; A.melds.push({ type: 'peng', pattern: { kinds: [k, k, k], type: 'pung' }, tiles: t, from: 2, claimed: t[2] }); }
  assert.equal(g.baoBy(1), 2);
  const pays = g.redirectBao([{ from: 1, to: 3, amount: 50, notes: [] }, { from: 1, to: 2, amount: 50, notes: [] }, { from: 0, to: 3, amount: 50, notes: [] }]);
  assert.deepEqual(pays.map(p => [p.from, p.to, p.amount]), [[2, 3, 50], [1, 2, 0], [0, 3, 50]]);
  A.melds[2].from = 0; assert.equal(g.baoBy(1), null); assert.equal(g.baoNear(1), 2);
}
console.log('rules: dealer, qiao, flowers, caps and snatch passed');
