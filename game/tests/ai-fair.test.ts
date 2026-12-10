import assert from 'node:assert/strict';
import { AIController } from '../src/core/ai';
import { Engine, type Controller, type Question } from '../src/core/engine';
import { SKILLS } from '../src/core/skills';
import type { ClaimOpt } from '../src/core/types';

// Guard the actual engine supplied to every controller entry point. Rule execution
// outside these calls can shuffle/deal/transfer hidden tiles as usual.
async function guarded<T>(g: Engine, seat: number, fn: () => Promise<T> | T): Promise<T> {
  const wall = g.wall;
  const descriptors: [object, string, PropertyDescriptor | undefined][] = [];
  const block = (obj: object, key: string) => {
    descriptors.push([obj, key, Object.getOwnPropertyDescriptor(obj, key)]);
    Object.defineProperty(obj, key, { configurable: true, get() { throw new Error(`hidden read: ${key}, seat ${seat}`); } });
  };
  g.wall = new Proxy(wall, { get(target, key) {
    if (key === 'length') return target.length; // Remaining count is public.
    throw new Error(`hidden wall read: ${String(key)}`);
  } });
  for (const p of g.players) if (p.seat !== seat) {
    block(p, 'hand'); block(p, 'qiaoWaits');
  }
  block(g.mem, 'pendingWinValue');
  try { return await fn(); }
  finally {
    g.wall = wall;
    for (const [obj, key, desc] of descriptors) {
      if (desc) Object.defineProperty(obj, key, desc);
      else Reflect.deleteProperty(obj, key);
    }
  }
}
const ai = new AIController();
// No delays in guards: responseWindow intentionally invokes controllers together.
// Each wrapper's awaited call is serialized so its temporary guards cannot overlap.
let queue = Promise.resolve();
function serial<T>(g: Engine, seat: number, fn: () => Promise<T>): Promise<T> {
  const next = queue.then(() => guarded(g, seat, fn));
  queue = next.then(() => {}, () => {});
  return next;
}
const controller: Controller = {
  discard: (g, s, b) => serial(g, s, () => ai.discard(g, s, b)),
  selfAction: (g, s, o) => serial(g, s, () => ai.selfAction(g, s, o)),
  respond: (g, s, t, f, o) => serial(g, s, () => ai.respond(g, s, t, f, o)),
  ask: (g, s, q) => serial(g, s, () => ai.ask(g, s, q)),
};
function fixture(seed = 42) {
  const g = new Engine({ seed, dealer: 0, skill: null, controllers: [controller, controller, controller, controller] });
  // Physical IDs are kind * 4 + copy index.
  const copies = new Map<number, number>();
  g.players[0].hand = [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 18, 27, 28, 29].map(k => {
    const n = copies.get(k) ?? 0; copies.set(k, n + 1); return k * 4 + n;
  });
  return g;
}
const g = fixture();
// Both visible-count implementations exclude concealed hands. Public reveals
// are counted once, even when also present in another public area.
await guarded(g, 0, () => { g.visibleCounts(0); ai.visibleCounts(g, 0); });
g.players[1].revealed = [120];
g.players[1].sealed = [120];
g.players[1].discards = [{ id: 116, flipped: true }];
g.players[1].melds = [{ type: 'bgang', pattern: { type: 'pung', kinds: [29, 29, 29] }, tiles: [116], faceDown: [116], from: 0, claimed: null }];
await guarded(g, 0, () => {
  const c = ai.visibleCounts(g, 0);
  assert.equal(c[30], 1); assert.equal(c[29], 1) // Only our own wind, never the flipped discard/surrogate.;
});
const questions: Question[] = [
  { type: 'pickDraw', ids: [24, 32] }, // 三家围庄 explicitly shows both candidates.
  { type: 'wallIndex', count: 70 }, { type: 'dye', id: g.players[0].hand[0], toKind: 9 },
  { type: 'redeal' }, { type: 'swap', max: 4 }, { type: 'betray' },
  { type: 'sacrifice', winner: 1 },
  { type: 'cancelWin', winner: 1, tile: 120, options: [{ skill: 'test', ids: [] }] },
];
g.mem.betrayBefore = 3;
for (const q of questions) await controller.ask(g, 0, q);
for (const o of [
  { type: 'zimo' }, { type: 'qiao' }, { type: 'angang', kind: 18 },
  { type: 'bgang', meldIndex: 0, id: 72 },
  { type: 'declare', what: 'kumu', meldIndex: 0 },
  { type: 'declare', what: 'duixian' }, { type: 'declare', what: 'ranshi', suit: 0 },
] as const) await controller.selfAction(g, 0, [o]);
const peng: ClaimOpt = { type: 'peng', use: [18, 18], pattern: { type: 'pung', kinds: [18, 18, 18] } };
await controller.respond(g, 0, 74, 3, [peng]);
await controller.respond(g, 0, 74, 3, [{ type: 'gang' }]);
assert.deepEqual(await controller.respond(g, 0, 74, 3, [{ type: 'hu' }, peng]), { type: 'hu' });
await controller.discard(g, 0, new Set());

// Noise must preserve minimum shanten, include alternatives, and replay by seed.
async function choices(seed: number) {
  const f = fixture(seed), out: number[] = [];
  const best = ai.bestDiscard(f, 0, new Set());
  for (let i = 0; i < 100; i++) {
    const id = await controller.discard(f, 0, new Set());
    assert.equal(f.shantenOf(0, f.players[0].hand.filter(x => x !== id)), best.s);
    out.push(id);
  }
  return out;
}
const choices1 = await choices(55);
assert.deepEqual(choices1, await choices(55));
assert.ok(new Set(choices1).size > 1);
const bestId = ai.bestDiscard(fixture(55), 0, new Set()).id;
const alternatives = choices1.filter(id => id !== bestId).length;
assert.ok(alternatives >= 20 && alternatives <= 50, `casual alternative rate: ${alternatives}%`);
const claimGame = fixture(88);
claimGame.players[0].hand.pop();
let claims = 0;
for (let i = 0; i < 200; i++) if (await controller.respond(claimGame, 0, 74, 3, [peng])) claims++;
assert.ok(claims >= 150 && claims <= 190, `casual claim rate: ${claims}/200`);
claimGame.players[0].qiao = true;
assert.equal(await controller.respond(claimGame, 0, 74, 3, [peng]), null);
await assert.rejects(guarded(g, 0, () => g.wall[0]), /hidden wall read/);
await assert.rejects(guarded(g, 0, () => g.players[1].hand), /hidden read/);

// Exercise every skill's real draw/claim/self/ask dispatch with guarded bots.
for (const skill of [null, ...SKILLS]) {
  const game = new Engine({ seed: 1001, dealer: 1, skill, controllers: [controller, controller, controller, controller], prevWinner: 0 });
  await game.run();
}
console.log('ai-fair: all decision types, reproducible casual choices, and 51 guarded skill games passed');
