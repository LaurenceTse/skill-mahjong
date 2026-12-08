import assert from 'node:assert/strict';
import { AIController } from '../src/core/ai';
import { Engine, type Controller, type GameEvent } from '../src/core/engine';
import { SKILLS, skillById } from '../src/core/skills';
import { allTileIds, kindOf } from '../src/core/tiles';
import { BASE_SETTLE } from '../src/core/scoring';
import type { ScoreStep, WinCtx } from '../src/core/types';

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn(); passed++; console.log(`skills: ${name}`);
}
const passive = (): Controller => ({
  selfAction: async () => null,
  discard: async (g, seat, banned) => g.players[seat].hand.find(id => !banned.has(id))!,
  respond: async () => null,
  ask: async () => -1,
});
function fixture(skill: string, dealer = 0) {
  const events: GameEvent[] = [];
  const controllers = Array.from({ length: 4 }, passive);
  const g = new Engine({ seed: 42, dealer, skill: skillById(skill), controllers,
    view: { emit: async e => { events.push(e); conservation(g); if (e.t === 'cancel') assert.ok(g.removed.includes(e.tile)); } } });
  g.wall = allTileIds();
  const tile = (k: number) => {
    const i = g.wall.findIndex(id => kindOf(id) === k);
    assert.ok(i >= 0, `no tile kind ${k}`);
    return g.wall.splice(i, 1)[0];
  };
  return { g, events, controllers, tile };
}
function conservation(g: Engine) {
  const ids = [...g.wall, ...g.removed, ...(g.mem.wonTiles || []), ...g.players.flatMap(p => [...p.hand, ...p.flowers, ...p.discards.map(d => d.id), ...p.sealed, ...p.melds.flatMap(m => m.tiles)])];
  assert.equal(ids.length, 144);
  assert.equal(new Set(ids).size, 144);
  assert.equal(g.tileConservation(), 144);
  assert.equal(g.deltas.reduce((a, b) => a + b), 0);
}
function winning(skill: string, selfDraw = false, dealer = 0, seat = 0) {
  const f = fixture(skill, dealer);
  const { g, tile } = f;
  g.players[seat].hand = [0, 1, 2, 9, 10, 11, 18, 19, 20, 27, 27, 27, 28].map(tile);
  const id = tile(28);
  const from = (seat + 1) % 4;
  if (selfDraw) g.players[seat].hand.push(id);
  else g.players[from].discards.push({ id, flipped: false });
  const ctx: WinCtx = { seat, tile: id, selfDraw, from: selfDraw ? null : from, gangFlower: false, lastTile: false, robbing: false, heaven: false, earth: false };
  return { ...f, ctx };
}
function fill(g: Engine, seat: number, tile: (k: number) => number) {
  while (g.players[seat].hand.length < 13) {
    const id = g.wall.find(id => kindOf(id) < 27)!;
    g.players[seat].hand.push(tile(kindOf(id)));
  }
}
const internals = (g: Engine) => g as unknown as {
  responseWindow(from: number, id: number, huOnly: boolean): Promise<any>;
  turn(next: { seat: number; draw: number; mode: 'normal' | 'call' | 'gang' }): Promise<any>;
};
await test('all fifty skills implemented', () => {
  assert.equal(SKILLS.length, 50); assert.ok(SKILLS.every(s => s.implemented));
});
await test('team settlement: all dealers, winners and draw types; zero sum and equal split', async () => {
  for (let dealer = 0; dealer < 4; dealer++) for (let seat = 0; seat < 4; seat++) for (const self of [false, true]) {
    const { g, ctx } = winning('vi-04', self, dealer, seat);
    await g.hooks.setup!(g);
    const ally = (seat + 2) % 4;
    assert.equal(g.teamOf(ally), g.teamOf(seat));
    assert.ok(!g.canRon(seat, ally, ctx.tile));
    assert.ok(!g.claimOptions(seat, ally, ctx.tile, false).some(o => o.type === 'hu'));
    await g.declareWin(ctx);
    const record = g.wins[0];
    assert.ok(record.breakdown.steps.some(s => s.kind === 'mult' && s.value === 2 && s.skill));
    assert.equal(g.result().dealerWon, dealer === seat || dealer === ally);
    assert.equal(g.deltas[seat], g.deltas[ally]);
    assert.ok(g.deltas[seat] > 0);
    assert.ok(record.payments.every(p => p.from !== ally && p.from !== seat && p.amount % 10 === 0));
    assert.equal(new Set(record.payments.map(p => p.from)).size, self ? 2 : 1);
    conservation(g);
  }
});
await test('retired ally still receives half and pays opponent wins', async () => {
  const { g, ctx } = winning('vi-04', true);
  await g.hooks.setup!(g); g.players[2].out = true;
  await g.declareWin(ctx);
  assert.equal(g.deltas[0], g.deltas[2]);
  const f = winning('vi-04', true, 0, 1);
  await f.g.hooks.setup!(f.g); f.g.players[2].out = true;
  await f.g.declareWin(f.ctx);
  assert.ok(f.g.deltas[2] < 0);
});
for (const skill of ['vii-04', 'vii-05', 'vii-06', 'vii-07']) for (const self of [false, true]) {
  await test(`${skill} ${self ? 'self draw' : 'ron'} cancellation and tile counts`, async () => {
    const { g, ctx, tile, controllers, events } = winning(skill, self);
    const p = g.players[1];
    if (skill === 'vii-04') p.hand.push(tile(28));
    if (skill === 'vii-05') p.flowers.push(tile(31));
    if (skill === 'vii-06') {
      // Use a suited winning pair so a standard run can block it.
      const old = g.players[0].hand.find(id => g.k(id) === 28)!;
      g.players[0].hand.splice(g.players[0].hand.indexOf(old), 1); g.wall.push(old);
      if (self) g.players[0].hand.splice(g.players[0].hand.indexOf(ctx.tile), 1);
      else p.discards = [];
      g.wall.push(ctx.tile);
      g.players[0].hand.push(tile(4)); ctx.tile = tile(4);
      if (self) g.players[0].hand.push(ctx.tile); else p.discards.push({ id: ctx.tile, flipped: false });
      p.hand.push(tile(3), tile(5));
    }
    if (skill === 'vii-07') p.flowers.push(tile(31), tile(34));
    fill(g, 1, tile);
    controllers[1].ask = async (_g, _s, q) => q.type === 'cancelWin' ? 0 : -1;
    const before = p.hand.length;
    const result = await g.declareWin(ctx);
    if (skill === 'vii-06' && self) { assert.equal(result, 'end'); return; }
    assert.equal(result, 'cancelled'); assert.equal(g.wins.length, 0);
    assert.ok(g.removed.includes(ctx.tile));
    assert.equal(g.players[0].hand.length, 13);
    assert.equal(p.hand.length, before);
    assert.ok(events.some(e => e.t === 'cancel'));
    if (skill === 'vii-05') {
      assert.equal(g.normalDrawCount(1), 0);
      await g.hooks.afterNormalTurn!(g, 1); assert.equal(g.normalDrawCount(1), 1);
    }
    if (skill === 'vii-07') assert.equal(g.mem.cancelStacks0, 1);
    conservation(g);
  });
}
await test('cancel uses nearest consenting seat and only one canceller', async () => {
  const { g, ctx, tile, controllers, events } = winning('vii-04');
  for (const seat of [1, 2]) { g.players[seat].hand.push(tile(28)); fill(g, seat, tile); controllers[seat].ask = async () => 0; }
  await g.declareWin(ctx);
  assert.deepEqual(events.filter(e => e.t === 'cancel').map(e => e.seat), [1]);
  assert.equal(g.mem.cancelUsed2, undefined);
});
await test('flower cancellation stacks multiply next successful win and reset', async () => {
  const { g, ctx } = winning('vii-07');
  const base = g.evaluate(ctx, [...g.players[0].hand, ctx.tile]).value;
  g.mem.cancelStacks0 = 3;
  await g.declareWin(ctx);
  assert.equal(g.wins[0].breakdown.value, base * 8); assert.equal(g.mem.cancelStacks0, 0);
});
await test('sacrifice: first yes retires, cancels, and doubles eventual opponent win', async () => {
  const { g, ctx, controllers, tile, events } = winning('vi-06');
  await g.hooks.setup!(g); controllers[1].ask = async () => 1; controllers[3].ask = async () => 1;
  const value = g.evaluate(ctx, [...g.players[0].hand, ctx.tile]).value;
  assert.equal(await g.declareWin(ctx), 'cancelled');
  assert.ok(g.players[1].out); assert.ok(!g.players[3].out);
  assert.ok(events.some(e => e.t === 'exit' && e.seat === 1));
  ctx.tile = tile(28); ctx.from = 3; g.players[3].discards.push({ id: ctx.tile, flipped: false });
  await g.declareWin(ctx);
  assert.equal(g.wins[0].breakdown.value, 2 * value);
  assert.equal(g.deltas[0], g.deltas[2]);
});
await test('betrayal dissolves only that pair and imposes extra payment to winning team', async () => {
  const { g, ctx, controllers, tile } = winning('vi-05', false, 0, 1);
  await g.hooks.setup!(g); controllers[0].ask = async () => 1;
  const ids = [tile(6), tile(6), tile(6)];
  const meld = { type: 'peng' as const, pattern: { kinds: [6, 6, 6], type: 'pung' as const }, tiles: ids, from: 2, claimed: ids[2] };
  g.players[0].melds.push(meld);
  await g.hooks.onClaim!(g, 0, 2, meld);
  assert.equal(g.teamOf(0), null); assert.equal(g.teamOf(2), null);
  assert.equal(g.teamOf(1), 1); assert.equal(g.players[0].role, '背刺者');
  await g.declareWin(ctx);
  assert.equal(g.wins[0].payments.filter(p => p.notes.includes('背刺代价')).reduce((a, p) => a + p.amount, 0), 4 * BASE_SETTLE);
  conservation(g);
});
await test('rascal records losing actual claimants; later chi ignores position', async () => {
  const { g, tile, controllers, events } = fixture('i-11');
  const id = tile(0); g.players[0].discards.push({ id, flipped: false });
  g.players[1].hand.push(tile(1), tile(2));
  g.players[2].hand.push(tile(0), tile(0));
  controllers[1].respond = async (_g, _s, _t, _f, opts) => opts.find(o => o.type === 'chi')!;
  controllers[2].respond = async (_g, _s, _t, _f, opts) => opts.find(o => o.type === 'peng')!;
  await internals(g).responseWindow(0, id, false);
  assert.deepEqual(g.mem.rascals1, [2]); assert.equal(g.mem.rascals3, undefined);
  assert.ok(events.some(e => e.t === 'rascal' && e.seat === 1 && e.rascal === 2));
  const next = tile(0); g.players[2].discards.push({ id: next, flipped: false });
  assert.ok(g.claimOptions(1, 2, next, false).some(o => o.type === 'chi'));
});
await test('response window emitted even when nobody can respond', async () => {
  const { g, tile, events } = fixture('i-11');
  const id = tile(30); g.players[0].discards.push({ id, flipped: false });
  await internals(g).responseWindow(0, id, false);
  assert.deepEqual(events[0], { t: 'window', from: 0, id, seats: [] });
});
await test('kumu replaces normal draw, uses hidden tail as kong, final replacement wins with both bonuses', async () => {
  const { g, tile, controllers, events } = fixture('i-12');
  const p = g.players[1];
  p.hand = [0, 1, 2, 9, 10, 11, 18, 19, 20, 28].map(tile);
  const ids = [tile(27), tile(27), tile(27)];
  p.melds.push({ type: 'peng', pattern: { kinds: [27, 27, 27], type: 'pung' }, tiles: ids, from: 0, claimed: ids[0] });
  const fourth = tile(27); g.players[0].discards.push({ id: fourth, flipped: true });
  assert.equal(g.hooks.declareOptions!(g, 1, true).length, 0);
  g.players[0].discards[0].flipped = false;
  assert.equal(g.hooks.declareOptions!(g, 1, false).length, 0);
  const replacement = tile(28), surrogate = tile(34);
  g.removed.push(...g.wall); g.wall = [replacement, surrogate];
  controllers[1].selfAction = async (_g, _s, opts) => opts.find(o => o.type === 'declare' && o.what === 'kumu') || opts.find(o => o.type === 'zimo') || null;
  await internals(g).turn({ seat: 1, mode: 'normal', draw: 1 });
  assert.equal(p.melds[0].type, 'bgang'); assert.ok(p.melds[0].tiles.includes(surrogate));
  assert.equal(g.wins.length, 1); assert.equal(p.hand.length, 11);
  assert.equal(g.wins[0].ctx.tile, replacement);
  assert.ok(g.wins[0].ctx.gangFlower); assert.ok(g.wins[0].ctx.lastTile);
  assert.deepEqual(p.melds[0].faceDown, [surrogate]);
  assert.ok(events.some(e => e.t === 'call' && e.label === '枯木逢春'));
  assert.ok(!events.some(e => e.t === 'flower' && e.id === surrogate));
  conservation(g);
});
await test('private draw transfers ally tile then replaces ally from top (with flower replacement)', async () => {
  const { g, tile, events } = fixture('vi-07', 1);
  await g.hooks.setup!(g);
  assert.deepEqual(g.players.map(p => p.role), ['于公', '于公', '于私', '于私']);
  const id = tile(4); g.players[0].hand.push(id);
  const flower = tile(31), replacement = tile(5);
  g.wall = [flower, ...g.wall, replacement];
  assert.equal(await g.drawResolved(2, 'top', true), id);
  assert.deepEqual(g.players[0].hand, [replacement]);
  assert.deepEqual(g.players[0].flowers, [flower]);
  assert.ok(events.some(e => e.t === 'draw' && e.seat === 2 && !e.public));
  await g.drawResolved(1, 'top', true);
  assert.ok(events.some(e => e.t === 'draw' && e.seat === 1 && e.public));
});
await test('emotion/reason scoring counts directional claims and clamps hua to zero', async () => {
  for (const seat of [0, 1]) {
    const { g, ctx } = winning('vi-08', false, 0, seat);
    await g.hooks.setup!(g);
    const ally = (seat + 2) % 4;
    const hand = [...g.players[seat].hand, ctx.tile];
    const before = g.evaluate(ctx, hand);
    if (seat === 0) {
      g.players[ally].claimsFrom[seat] = 3;
      assert.equal(g.evaluate(ctx, hand).hua, before.hua + 30);
    } else {
      assert.ok(before.steps.some(s => s.label === '于理' && s.kind === 'mult'));
      g.players[seat].claimsFrom[ally] = 100;
      assert.equal(g.evaluate(ctx, hand).hua, 0);
    }
  }
});
await test('ting locks discard, blocks claims and wins until partner declares', async () => {
  const { g, tile, events } = fixture('vi-09');
  await g.hooks.setup!(g);
  const p = g.players[0];
  p.hand = [0, 1, 2, 9, 10, 11, 18, 19, 20, 27, 27, 27, 28, 29].map(tile);
  assert.ok(g.selfOptions(0, true).some(o => o.type === 'declare' && o.what === 'ting'));
  await g.hooks.onDeclare!(g, 0, { type: 'declare', what: 'ting' });
  const chosen = g.mem.tingDiscard0;
  const banned = new Set<number>(); g.hooks.bannedDiscards!(g, 0, new Set([p.hand[p.hand.length - 1]]), banned);
  assert.deepEqual(p.hand.filter(id => !banned.has(id)), [chosen]);
  assert.equal(g.hooks.canHu!(g, 0, null), false); assert.equal(g.hooks.canCall!(g, 0), false);
  p.hand.splice(p.hand.indexOf(chosen), 1); p.discards.push({ id: chosen, flipped: false });
  await g.hooks.afterNormalTurn!(g, 0);
  const fresh = tile(3); p.hand.push(fresh);
  banned.clear(); g.hooks.bannedDiscards!(g, 0, new Set([fresh]), banned);
  assert.deepEqual(p.hand.filter(id => !banned.has(id)), [fresh]);
  g.mem.ting2 = true;
  assert.equal(g.hooks.canHu!(g, 0, null), true); assert.equal(g.hooks.canHu!(g, 0, 2), false);
  assert.ok(events.some(e => e.t === 'ting'));
});
await test('AI never cancels partner; cancel, sacrifice, betrayal, ting and kumu decisions', async () => {
  const { g } = fixture('vi-04'); await g.hooks.setup!(g);
  const ai = new AIController();
  const options = [{ skill: 'test', ids: [] }];
  assert.equal(await ai.ask(g, 0, { type: 'cancelWin', winner: 2, tile: 0, options }), -1);
  assert.equal(await ai.ask(g, 0, { type: 'cancelWin', winner: 1, tile: 0, options }), 0);
  g.mem.pendingWinValue = BASE_SETTLE * 2;
  assert.equal(await ai.ask(g, 0, { type: 'sacrifice', winner: 1 }), 1);
  g.mem.pendingWinValue--;
  assert.equal(await ai.ask(g, 0, { type: 'sacrifice', winner: 1 }), 0);
  g.mem.ting2 = true;
  assert.deepEqual(await ai.selfAction(g, 0, [{ type: 'declare', what: 'ting' }]), { type: 'declare', what: 'ting' });
});
await test('same-tile cancel is once per hand and replacement flowers go to flower area', async () => {
  const { g, ctx, tile, controllers, events } = winning('vii-04');
  g.players[1].hand.push(tile(28)); fill(g, 1, tile);
  const flower = tile(31), replacement = tile(3);
  g.wall = [flower, ...g.wall, replacement];
  controllers[1].ask = async () => 0;
  await g.declareWin(ctx);
  assert.ok(g.players[1].flowers.includes(flower));
  assert.ok(g.players[1].hand.includes(replacement));
  assert.equal(g.players[1].hand.length, 13);
  assert.ok(events.some(e => e.t === 'flower' && e.id === flower));
  // Reassign two no-longer-needed physical tiles to a fresh winning pair.
  const oldPair = g.players[0].hand.find(id => g.k(id) === 28)!;
  g.players[0].hand.splice(g.players[0].hand.indexOf(oldPair), 1); g.wall.push(oldPair);
  g.players[0].hand.push(tile(7)); ctx.tile = tile(7);
  g.players[1].discards.push({ id: ctx.tile, flipped: false });
  const old = g.players[1].hand.pop()!; g.wall.push(old); g.players[1].hand.push(tile(7));
  assert.equal(await g.declareWin(ctx), 'end');
  assert.equal(events.filter(e => e.t === 'cancel').length, 1);
  conservation(g);
});
await test('cancelled ron resumes after discarder; cancelled self draw resumes after winner', async () => {
  const f = winning('vii-04', false, 0, 2);
  f.g.players[0].hand.push(f.tile(28)); fill(f.g, 0, f.tile);
  f.controllers[0].ask = async () => 0;
  f.controllers[2].respond = async (_g, _s, _t, _from, opts) => opts.find(o => o.type === 'hu') || null;
  const next = await internals(f.g).responseWindow(3, f.ctx.tile, false);
  assert.equal(next.seat, 0);
  const h = winning('vii-04', true);
  h.g.players[1].hand.push(h.tile(28)); fill(h.g, 1, h.tile);
  h.controllers[1].ask = async () => 0;
  h.controllers[0].selfAction = async (_g, _s, opts) => opts.find(o => o.type === 'zimo') || null;
  const nextSelf = await internals(h.g).turn({ seat: 0, draw: 0, mode: 'normal' });
  assert.equal(nextSelf.seat, 1); assert.equal(h.g.players[0].hand.length, 13);
});
await test('AI betrayal requires improved shanten at most one', async () => {
  const { g, tile } = fixture('vi-05'); await g.hooks.setup!(g);
  g.players[0].hand = [0, 1, 2, 9, 10, 11, 18, 19, 20, 27, 27, 27, 28].map(tile);
  const ai = new AIController();
  g.mem.betrayBefore = 1;
  assert.equal(await ai.ask(g, 0, { type: 'betray' }), 1);
  g.mem.betrayBefore = 0;
  assert.equal(await ai.ask(g, 0, { type: 'betray' }), 0);
});
await test('both teams can sacrifice; each eventual opponent multiplier is retained', async () => {
  const { g, ctx, controllers } = winning('vi-06');
  await g.hooks.setup!(g);
  controllers[1].ask = async () => 1;
  await g.declareWin(ctx); // Seat 1 retires to stop team A.
  assert.ok(g.players[1].out);
  controllers[0].ask = async () => 1;
  const other: WinCtx = { ...ctx, seat: 3, from: 2 };
  const bd = g.evaluate(ctx, [...g.players[0].hand, ctx.tile]);
  const cancelled = await g.hooks.cancelWin!(g, other, bd);
  assert.ok(cancelled); assert.ok(g.players[0].out);
  assert.deepEqual(g.mem.sacrificedAgainst, [0, 1]);
  // The first team's original exposure survives the second sacrifice.
  const steps: ScoreStep[] = [];
  g.hooks.scoreSteps!(g, ctx, bd.features, steps);
  assert.deepEqual(steps.map(s => s.label), ['结盟', '把命给你']);
  conservation(g);
});
console.log(`skills: ${passed} passed`);
