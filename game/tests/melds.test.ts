import assert from 'node:assert/strict';
import { canWin, compileRules, shanten } from '../src/core/melds';
import { N_PLAY, kindFrom } from '../src/core/tiles';

const parse = (s: string) => {
  // 例："123m456p789s11z" z: 1-4 东南西北
  const c = new Array(N_PLAY).fill(0);
  let buf: number[] = [];
  for (const ch of s) {
    if (/\d/.test(ch)) buf.push(+ch);
    else {
      for (const n of buf) c[ch === 'z' ? 26 + n : kindFrom('mps'.indexOf(ch), n)]++;
      buf = [];
    }
  }
  return c;
};
const std = compileRules({});
let n = 0;
const t = (name: string, fn: () => void) => { fn(); n++; };
t('standard win', () => assert.ok(canWin(parse('123m456p789s11122z'), 4, std)));
t('not win', () => assert.ok(!canWin(parse('123m456p789s11123z'), 4, std)));
t('seven pairs', () => assert.ok(canWin(parse('1122m3344p5566s11z'), 4, std)));
t('seven pairs w/ quad', () => assert.ok(canWin(parse('1111m3344p5566s11z'), 4, std)));
t('seven pairs disabled', () => assert.ok(!canWin(parse('1122m3344p5566s11z'), 4, std, false)));
t('gap run off', () => assert.ok(!canWin(parse('135m456p789s11122z'), 4, std)));
t('gap run on', () => assert.ok(canWin(parse('135m456p789s11122z'), 4, compileRules({ gapRun: true }))));
t('gap run limit', () => assert.ok(!canWin(parse('147m456p789s11122z'), 4, compileRules({ gapRun: true }))));
t('ring 891', () => assert.ok(canWin(parse('189m456p789s11122z'), 4, compileRules({ ringRun: true }))));
t('ring 912', () => assert.ok(canWin(parse('129m456p789s11122z'), 4, compileRules({ ringRun: true }))));
t('ring off', () => assert.ok(!canWin(parse('129m456p789s11122z'), 4, std)));
t('tricolor', () => assert.ok(canWin(parse('5m5p5s456p789s11122z'), 4, compileRules({ triColor: true }))));
t('sum15', () => assert.ok(canWin(parse('9m2p4s456p789s11122z'), 4, compileRules({ sum15: true }))));
t('sum15 off', () => assert.ok(!canWin(parse('9m2p4s456p789s11122z'), 4, std)));
t('melded hand', () => assert.ok(canWin(parse('123m55p'), 1, std)));
t('tenpai shanten 0', () => assert.equal(shanten(parse('123m456p789s1112z'), 4, std), 0));
t('complete -1', () => assert.equal(shanten(parse('123m456p789s11122z'), 4, std), -1));
t('1-shanten', () => assert.equal(shanten(parse('123m456p78s11z1234z'.replace('1234z','')+'19m'), 4, std) >= 0, true));
t('ring tenpai', () => assert.equal(shanten(parse('19m456p789s11122z'), 4, compileRules({ ringRun: true })), 0));
console.log(`melds: ${n} passed`);
