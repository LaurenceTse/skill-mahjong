import assert from 'node:assert/strict';
import { drawCast, personas, contrasting, me } from '../src/audio/personas.ts';
assert.equal(me.id, 'me');
assert(!personas.some(p => p.id === me.id), 'human is outside the AI casting pool');
assert(!me.rare);
let state = 0x12345678;
const rng = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
const history: string[][] = [];
for (let hand = 0; hand < 10000; hand++) {
  const before = JSON.stringify(history);
  const cast = drawCast(history, rng);
  assert.equal(JSON.stringify(history), before, 'history remains immutable');
  assert.equal(cast.length, 3);
  assert.equal(new Set(cast).size, 3);
  const people = cast.map(id => personas.find(p => p.id === id)!);
  for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) assert(contrasting(people[a], people[b]));
  const previous = history.at(-1);
  if (previous) assert.notEqual([...cast].sort().join(','), [...previous].sort().join(','));
  if (history.length >= 3) for (const id of cast) assert(!history.slice(-3).every(h => h.includes(id)), 'no fourth consecutive hand');
  history.push(cast);
  if (history.length > 8) history.shift();
}
// The rare chance is conditional on eligibility, independently of the number of legal trios.
let rare = 0;
for (let i = 0; i < 20000; i++) if (drawCast([], rng).includes('juan')) rare++;
assert(Math.abs(rare / 20000 - 0.05) < 0.008, `rare frequency ${rare / 20000}`);
assert.deepEqual(drawCast([], () => 0.42), drawCast([], () => 0.42));
assert(!drawCast([['juan','kiki','arong'], ['juan','shen','bailu'], ['juan','hetai','xiaolin']], () => 0).includes('juan'));
console.log('audio cast: 10,000 legal hands; deterministic RNG; 5% eligible rare draw passed');
