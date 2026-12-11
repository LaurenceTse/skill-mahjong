// 全屏画面与弹层（视觉稿 s3–s11、w1、w2）。只写名称与数字，不用文字教操作。
import type { Engine } from '../core/engine';
import { RULE_TABLE } from '../core/scoring';
import { SKILLS, SkillDef } from '../core/skills';
import { sortIds } from '../core/tiles';
import type { Breakdown, HandResult, WinRecord } from '../core/types';
import { DUR } from '../design/tokens';
import { amt, esc, h, sleep } from './dom';
import { sound } from './sound';
import { tileHTML } from './tiles';

const overlay = () => document.getElementById('overlay')!;
/** 托管 / 自动演示时，结算按钮自动继续 */
let autoFn: () => boolean = () => false;
export function setAutoAdvance(fn: () => boolean) {
  autoFn = fn;
}
/** 角色名查询（由 main 注入：座位 → 名称 / 头像字） */
let nameOf: (s: number) => string = (s) => ['你', '下家', '对家', '上家'][s];
let glyphOf: (s: number) => string = (s) => ['我', '下', '对', '上'][s];
export function setSeatNames(n: (s: number) => string, gl: (s: number) => string) {
  nameOf = n;
  glyphOf = gl;
}

function open(html: string, cls = ''): HTMLElement {
  const el = h(`<div class="screen ${cls}">${html}</div>`);
  overlay().appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  return el;
}
async function close(el: HTMLElement) {
  el.classList.remove('in');
  el.classList.add('leaving');
  await sleep(200);
  el.remove();
}
function waitClick(el: HTMLElement, sel: string, autoAfter = 0, autoValue?: string): Promise<string> {
  return new Promise((resolve) => {
    let done = false;
    const fin = (v: string) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest(sel) as HTMLElement | null;
      if (b && !b.hasAttribute('disabled')) {
        sound.sfx('tap');
        fin(b.dataset.v ?? '');
      }
    });
    if (autoAfter && autoValue !== undefined) {
      const tick = () => {
        if (done) return;
        if (autoFn()) fin(autoValue);
        else setTimeout(tick, 400);
      };
      setTimeout(tick, autoAfter);
    }
  });
}
const avatar = (s: number, cls = '') => `<span class="av sm ${cls}"><span>${esc(glyphOf(s))}</span></span>`;
const corners = '<i class="cn tl"></i><i class="cn br"></i>';

// ================= 标题（s9） =================
export async function titleScreen(canContinue: string | null, nailPreview: () => string, mountHands?: (el: HTMLElement) => void): Promise<string> {
  const el = open(
    `<div class="frame title-frame">
      <section class="t-left">
        <div class="eyebrow">一局一技 · 指尖生花</div>
        <h1 class="t-hero-title">技能麻将</h1>
        <div class="t-sub">上海敲麻 × 每局一条离谱技能</div>
        ${canContinue ? `<button class="btn primary big" data-v="continue">继续 · ${esc(canContinue)}</button>` : ''}
        <button class="btn ghost big" data-v="new">开始新一轮（8 局）</button>
        <div class="t-row"><button class="btn ghost" data-v="rules">规则</button><button class="btn ghost" data-v="codex">技能图鉴</button><button class="btn ghost" data-v="settings">设置</button></div>
      </section>
      <section class="t-right">
        <div class="moon"><div class="moon-felt"><div class="moon-tiles">${'<i></i>'.repeat(5)}</div><div class="moon-hands"></div></div></div>
        <div class="t-band"></div>
        <button class="nail-pill" data-v="nails"><span>美甲库</span><span class="np-thumbs">${nailPreview()}</span></button>
      </section>
    </div>`,
    'title',
  );
  mountHands?.(el.querySelector('.moon-hands') as HTMLElement);
  const v = await waitClick(el, '[data-v]');
  await close(el);
  return v;
}

// ================= 抽技能（s3a / s3b）：全自动转动、落定、展示后自动开局（轻点可提前） =================
export async function lottery(pool: SkillDef[], chosen: SkillDef, handNo: number, total: number): Promise<void> {
  const names = pool.map((s) => s.name);
  const el = open(
    `<div class="frame lottery">
      <div class="round-label">第 ${handNo + 1} / ${total} 局</div>
      <div class="moon big"><div class="moon-felt">
        <div class="reel"><div class="strip"></div><div class="win-band"><i class="tri l"></i><i class="tri r"></i></div></div>
      </div><div class="reveal-card">${corners}<h2>${esc(chosen.name)}</h2><i class="rc-rule"></i><p>${ruleHTML(chosen.rule)}</p></div></div>
    </div>`,
    'lottery-screen',
  );
  const strip = el.querySelector('.strip') as HTMLElement;
  const ROW = 62;
  // 一次性铺好整条卷轴（随机名 → 落点技能 → 尾部垫几格），只动 transform，避免逐帧重排造成卡顿
  const rnd = () => names[Math.floor(Math.random() * names.length)];
  const SPIN = 34;
  // 相邻格（以及屏上同时可见的 3 格内）不重复：按洗牌顺序循环取名，并避开落点技能附近的重名
  const cells: string[] = [];
  const near = (i: number, n: string) => cells.slice(Math.max(0, i - 2), i).includes(n);
  const LEN = SPIN + 4;
  for (let i = 0; i < LEN; i++) {
    if (i === SPIN) { cells.push(chosen.name); continue; }
    let n = rnd(), tries = 0;
    while ((near(i, n) || (Math.abs(i - SPIN) <= 2 && n === chosen.name)) && tries++ < 40) n = rnd();
    cells.push(n);
  }
  // 落点前两格回头校验（落点是固定写入的）
  for (const i of [SPIN + 1, SPIN + 2]) if (cells[i] === chosen.name || cells[i] === cells[i - 1]) cells[i] = names.find((n) => n !== chosen.name && n !== cells[i - 1] && n !== cells[i + 1]) ?? cells[i];
  void rnd;
  strip.innerHTML = cells.map((n, i) => `<div class="cell${i === SPIN ? ' hit' : ''}">${esc(n)}</div>`).join('');
  strip.style.willChange = 'transform';
  const from = 3, to = SPIN;
  const T = 3300;
  const pos = (u: number) => from + (to - from) * (1 - Math.pow(1 - u, 3.2)); // 先快后慢的匀减速
  await new Promise<void>((done) => {
    const t0 = performance.now();
    let lastRow = from, lastTick = 0;
    const step = (now: number) => {
      const u = Math.min(1, (now - t0) / T);
      const y = pos(u);
      strip.style.transform = `translate3d(0, ${(-y * ROW).toFixed(2)}px, 0)`;
      const row = Math.floor(y + 0.5);
      if (row !== lastRow && now - lastTick > 55) {
        sound.sfx('lottery');
        lastTick = now;
      }
      lastRow = row;
      if (u < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });
  strip.animate([{ transform: `translate3d(0, ${-to * ROW}px, 0)` }, { transform: `translate3d(0, ${-to * ROW - 9}px, 0)` }, { transform: `translate3d(0, ${-to * ROW}px, 0)` }], { duration: 360, easing: 'ease-out' });
  strip.querySelector('.hit')?.classList.add('on');
  await sleep(480);
  sound.sfx('skill');
  el.classList.add('revealed');
  // 读完技能，轻点屏幕再开局（不设倒计时、不加文字提示）
  await sleep(450);
  await new Promise<void>((r) => el.addEventListener('pointerdown', () => r(), { once: true }));
  await close(el);
}
/** 规则里的 ×N 用数字字体 */
function ruleHTML(s: string) {
  return esc(s)
    .replace(/×\s?(\d+)/g, '<span class="x">×<b>$1</b></span>')
    .replace(/\n+/g, '<br>');
}

// ================= 技能卡（s4） =================
export async function skillInfo(skill: SkillDef | null, now: string[] = []) {
  const el = open(
    `<div class="card skill-card">${corners}
      <span class="chip-label">本局技能</span>
      <h2>${skill ? esc(skill.name) : '素局'}</h2>
      ${skill ? `<p class="rule">${ruleHTML(skill.rule)}</p>` : ''}
      ${now.length ? `<div class="sk-now-box"><h5>本局</h5>${now.map((l) => `<p>${esc(l)}</p>`).join('')}</div>` : ''}
      ${skill?.details ? `<hr><h5>细则</h5><p class="details">${ruleHTML(skill.details)}</p>` : ''}
      <div class="row end"><button class="btn primary" data-v="x">知道了</button></div>
    </div>`,
    'modal',
  );
  await waitClick(el, '[data-v]');
  await close(el);
}

// ================= 胡牌演出（s6 他人 / w1 自己） =================
function laidRow(g: Engine, rec: WinRecord, w: number) {
  const p = g.players[rec.ctx.seat];
  const win = rec.ctx.tile;
  const hand = sortIds(p.hand.filter((id) => id !== win));
  const melds = p.melds.map((m) => `<span class="lg">${m.tiles.map((id, i) => tileHTML((m.type === 'agang' && (i === 0 || i === 3)) || m.faceDown?.includes(id) ? null : g.k(id), Math.round(w * 0.86), '', '', (m.type === 'agang' && (i === 0 || i === 3)) || m.faceDown?.includes(id) ? 'back' : 'face')).join('')}</span>`).join('');
  const flowers = p.flowers.map((id) => tileHTML(g.k(id), Math.round(w * 0.72), '', '', 'face')).join('');
  return `<div class="laid-row">
    <span class="lg">${hand.map((id) => tileHTML(g.k(id), w, '', '', 'face')).join('')}</span>
    ${melds}
    <span class="lg win">${p.hand.includes(win) || true ? tileHTML(g.k(win), w, 'win-tile', '', 'face') : ''}</span>
    ${flowers ? `<span class="lg fl">${flowers}</span>` : ''}
  </div>`;
}
const huSeal = (cls = '') => `<div class="hu-seal ${cls}"><span>胡</span></div>`;
const inkDots = () => Array.from({ length: 5 }, (_, i) => `<i class="ink d${i}"></i>`).join('');

export async function winSequence(g: Engine, rec: WinRecord, mountHands?: (el: HTMLElement) => void): Promise<void> {
  const seat = rec.ctx.seat;
  const bd = rec.breakdown;
  const mine = seat === 0;
  const how = rec.special ? rec.special : rec.ctx.selfDraw ? '自摸' : '胡';
  const huaSteps = bd.steps.filter((s) => s.kind === 'hua');
  const multSteps = bd.steps.filter((s) => s.kind === 'mult');
  const payers = new Map<number, number>();
  for (const p of rec.payments) payers.set(p.from, (payers.get(p.from) ?? 0) + p.amount);
  const stepRows = huaSteps.map((s) => `<li class="t-hua" data-v="${s.value}"><span>${esc(s.label)}</span><b>${s.value < 0 ? s.value : `+${s.value}`}</b></li>`).join('')
    + multSteps.filter((s) => s.value !== 1).map((s) => `<li class="t-mult" data-x="${s.value}"><span>${esc(s.label)}</span><b>×${s.value}</b></li>`).join('');
  const multNote = multSteps.map((s) => esc(s.label) + (s.value !== 2 && s.value !== 1 ? ` ×${s.value}` : '')).join(' · ');
  // 封顶 200（无花果直接封顶）：算式改为显示「封顶」
  const formula = `${bd.capped ? (bd.features.noFlower ? '无花果 · ' : '') + '封顶 ' : ''}${bd.hua} 花 × ${bd.mult}`;
  const payList = [...payers.entries()].map(([s, v]) => {
    const mineP = rec.payments.filter((p) => p.from === s);
    const dai = [...new Set(mineP.filter((p) => p.baoFor !== undefined && p.amount > 0).map((p) => p.baoFor!))];
    const free = mineP.length > 0 && v === 0 && mineP.some((p) => p.notes.includes('包三口免付'));
    const tag = dai.length ? `<em class="bao-tag">包 · 代${esc(dai.map(nameOf).join('、'))}</em>` : '';
    return `<li><span>${esc(nameOf(s))}${tag}</span>${free ? '<b class="bao-free">包三口 · 免付</b>' : `<b>${amt(-v)}</b>`}</li>`;
  }).join('');
  const sameAll = new Set(payers.values()).size === 1 && payers.size === 3;
  // 平铺牌宽：按牌数自适应（他人 ≤40，自己 ≤32，留出右侧倍率卡）
  const pl = g.players[seat];
  const units = pl.hand.filter((id) => id !== rec.ctx.tile).length + 1 + pl.melds.reduce((a, m) => a + m.tiles.length, 0) * 0.86 + pl.flowers.length * 0.72 + 1;
  const st = document.getElementById('stage')!;
  const stageW = st.classList.contains('pad') ? 844 : parseFloat(getComputedStyle(st).getPropertyValue('--W')) || 844;
  const avail = stageW * 0.62;
  const W = Math.max(22, Math.min(32, Math.floor(avail / units)));
  sound.music(mine ? 'win' : 'settle');
  // 两种结算共用右侧倍率卡（不再用扇形：扇形在矮屏上会把分数压住 / 裁掉）
  const fromTxt = rec.ctx.from !== null && !rec.ctx.selfDraw ? ` · ${esc(nameOf(rec.ctx.from))}点炮` : '';
  const card = `<aside class="card mult-card">${corners}
            <div class="mc-top"><div class="mult-big"><span>×</span><b>${bd.mult}</b></div><div class="mc-note">${multNote}</div></div>
            <ul class="steps">${stepRows}</ul>
            <div class="mc-total ${bd.capped ? 'capped' : ''}"><span>${formula}</span><b>${(bd.value).toLocaleString('en-US')}</b></div>
            <div class="mc-pay">${sameAll ? `三家各付 <b>${amt(-[...payers.values()][0])}</b>` : `<ul>${payList}</ul>`}</div>
          </aside>`;
  const el = open(
    `<div class="win-felt ${mine ? 'mine' : 'theirs'}">
          ${huSeal('tl')}${inkDots()}
          <div class="win-who"><small>${mine ? '你' : esc(nameOf(seat))} · ${esc(how)}${mine ? '' : fromTxt}</small><h2>${esc(bd.title || '胡')}</h2></div>
          ${laidRow(g, rec, W)}
          ${mine ? '<div class="win-hands"></div>' : ''}
          ${card}
          <button class="btn primary br" data-v="next">继续</button>
        </div>`,
    'win-screen',
  );
  if (mine) mountHands?.(el.querySelector('.win-hands') as HTMLElement);
  // 胡的音效与喊声已在牌桌「胡牌亮相」时播出
  const fromSeat = rec.ctx.from !== null && !rec.ctx.selfDraw ? rec.ctx.from : undefined;
  void sleep(900).then(() => {
    // 大牌：赢家得意一句，或付得多的人（含玩家自己）心疼一句
    const big = bd.value >= 120;
    const biggest = [...payers.entries()].sort((a, b) => b[1] - a[1])[0];
    if (big && Math.random() < 0.5) void sound.react('winBig', { initiator: seat });
    else if (big && biggest) void sound.react('loseBig', { initiator: biggest[0], target: biggest[0] });
  });
  const baoPayer = rec.payments.find((p) => p.baoFor !== undefined && p.amount > 0)?.from;
  if (baoPayer !== undefined) void sound.react('baoPay', { initiator: baoPayer, target: baoPayer });
  else if (rec.ctx.selfDraw) void sound.react('zimo', { initiator: seat });
  else void sound.react('hu', { initiator: seat, target: fromSeat });
  // 逐项累加：底分 → 花 → 倍 → 倍 → 总分（点一下屏幕可跳过）
  await tally(el, bd, { mine, big: rec.ctx.selfDraw || bd.value >= 120 || bd.capped === true, selfDraw: rec.ctx.selfDraw });
  await waitClick(el, '[data-v=next]', 1600, 'next');
  await close(el);
}


// ================= 结算逐项累加 =================
async function tally(el: HTMLElement, bd: Breakdown, o: { mine: boolean; big: boolean; selfDraw: boolean }) {
  el.classList.add('tallying');
  const rows = [...el.querySelectorAll<HTMLElement>('.steps li')];
  const huaRows = rows.filter((r) => r.classList.contains('t-hua'));
  const multRows = rows.filter((r) => r.classList.contains('t-mult'));
  const hero = el.querySelector<HTMLElement>('.mc-total b');
  const label = el.querySelector<HTMLElement>('.mc-total span');
  const multBox = el.querySelector<HTMLElement>('.mult-big');
  const multB = el.querySelector<HTMLElement>('.mult-big b');
  const felt = el.querySelector<HTMLElement>('.win-felt') ?? el;
  const finalLabel = label?.textContent ?? '';
  let skipped = false;
  const onSkip = (e: Event) => { if (!(e.target as HTMLElement).closest('[data-v]')) skipped = true; };
  el.addEventListener('pointerdown', onSkip);
  const wait = (ms: number) => (skipped ? Promise.resolve() : sleep(ms));
  const pop = (n: HTMLElement | null, cls = 'pop') => { if (!n) return; n.classList.remove(cls); void n.offsetWidth; n.classList.add(cls); };
  const shake = (lvl: 1 | 2 | 3) => { felt.classList.remove('shk1', 'shk2', 'shk3'); void felt.offsetWidth; felt.classList.add('shk' + lvl); };
  const fmt = (v: number) => Math.round(v).toLocaleString('en-US');
  /** 数字滚动 */
  const roll = (from: number, to: number, ms: number) => new Promise<void>((res) => {
    const t0 = performance.now(), dur = skipped ? 0 : ms;
    const step = () => {
      const k = dur ? Math.min(1, (performance.now() - t0) / dur) : 1;
      if (hero) hero.textContent = fmt(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1 && !skipped) requestAnimationFrame(step); else { if (hero) hero.textContent = fmt(to); res(); }
    };
    step();
  });
  /** 总分随倍数一级级放大，可以冲出卡片（甚至屏幕）边界 */
  const grow = (sc: number) => { if (hero) (hero.style as any).scale = sc.toFixed(2); };
  if (hero) hero.textContent = '0';
  multBox?.classList.add('off');
  if (label) label.textContent = '底分 + 花';

  // ① 加法：底分、花一行行加上去，总数往上跳
  let hua = 0;
  const gap = Math.max(200, Math.min(340, 1600 / Math.max(1, huaRows.length)));
  for (const [i, r] of huaRows.entries()) {
    await wait(i ? gap : 450);
    r.classList.add('in');
    const v = Number(r.dataset.v ?? 0);
    const before = hua;
    hua += v;
    void roll(before, Math.max(0, hua), 160);
    pop(hero);
    if (!skipped) sound.sfx('huaAdd', { intensity: i + 1 });
  }
  hua = bd.hua; // 封顶 / 夹到 0 以引擎为准
  // ② 小计：落定一下，放大一拍
  await wait(380);
  if (hero) hero.textContent = fmt(hua);
  if (label) label.textContent = bd.capped ? `封顶 ${hua} 花` : `${hua} 花`;
  pop(hero, 'slam');
  if (!skipped) { sound.sfx('sumHit'); shake(1); }

  // ③ 乘法：一条一条乘，每乘一次总分当场翻上去，越放越大、震得越凶
  let mult = 1, run = hua;
  const maxScale = o.mine ? 2.7 : 1.9;
  for (const [i, r] of multRows.entries()) {
    await wait(i ? 620 : 700);
    r.classList.add('in');
    pop(r, 'slam');
    mult *= Number(r.dataset.x) || 1;
    multBox?.classList.remove('off');
    if (multB) { multB.textContent = String(mult); pop(multB, 'slam'); }
    if (label) label.textContent = `${hua} 花 × ${mult}`;
    const next = hua * mult;
    const sc = Math.min(maxScale, 1 + (i + 1) * (o.mine ? 0.32 : 0.18));
    grow(sc);
    if (!skipped) {
      sound.sfx('multHit', { intensity: i + 1 });
      shake(i >= 2 || mult >= 8 ? 3 : i >= 1 ? 2 : 1);
      if (o.mine && i >= 2) { felt.classList.remove('flash'); void felt.offsetWidth; felt.classList.add('flash'); }
    }
    await roll(run, next, 300);
    run = next;
  }

  // ④ 终值（技能结算等可能再改总分），炸开，再收回到能看清的大小
  await wait(multRows.length ? 520 : 300);
  if (label) label.textContent = finalLabel;
  if (run !== bd.value) await roll(run, bd.value, 420);
  if (hero) hero.textContent = fmt(bd.value);
  pop(hero, 'boom');
  sound.sfx(o.big ? 'fanfare' : 'coin');
  if (!skipped) shake(o.big ? 3 : 2);
  fireworks(el, hero, o.big ? (o.selfDraw ? 3 : 2) : 1, o.mine);
  await wait(650);
  if (hero) { hero.style.transition = 'scale .5s cubic-bezier(.2,.9,.3,1)'; grow(1); }
  el.querySelectorAll('.mc-pay').forEach((n) => n.classList.add('in'));
  el.classList.remove('tallying');
  el.classList.add('tallied');
  el.removeEventListener('pointerdown', onSkip);
}

/** 金色烟花：从总分处炸开；自摸/大牌多放几簇、满屏闪一下 */
function fireworks(host: HTMLElement, at: HTMLElement | null, level: 1 | 2 | 3, mine: boolean) {
  const layer = document.createElement('div');
  layer.className = 'fw-layer';
  host.appendChild(layer);
  const hr = host.getBoundingClientRect();
  const st = document.getElementById('stage');
  const k = st ? hr.width / (st.offsetWidth || hr.width) : 1;
  const origin = at?.getBoundingClientRect();
  const ox = origin ? (origin.left + origin.width / 2 - hr.left) / k : hr.width / 2 / k;
  const oy = origin ? (origin.top + origin.height / 2 - hr.top) / k : hr.height / 2 / k;
  const W = hr.width / k, H = hr.height / k;
  const colors = ['#ffe9a8', '#e9c66f', '#fff6dc', '#e8604f', '#f3b0c0', '#9fe3c8'];
  const burst = (x: number, y: number, n: number, spread: number, delay: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const d = spread * (0.55 + Math.random() * 0.6);
      const p = document.createElement('i');
      p.className = 'fw';
      p.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d + 30}px;--c:${colors[(Math.random() * colors.length) | 0]};animation-delay:${delay}ms;--s:${0.6 + Math.random() * 0.9}`;
      layer.appendChild(p);
    }
  };
  burst(ox, oy, 18 + level * 8, 70 + level * 30, 0);
  if (level >= 2) for (let j = 0; j < (level === 3 ? 5 : 3); j++) burst(W * (0.15 + Math.random() * 0.7), H * (0.15 + Math.random() * 0.4), 22, 80 + Math.random() * 40, 220 + j * 260);
  if (level === 3 || (level === 2 && mine)) { const fl = document.createElement('i'); fl.className = 'fw-flash'; layer.appendChild(fl); }
  setTimeout(() => layer.remove(), 2600);
}

// ================= 每局小结（s10） =================
export async function handSummary(res: HandResult, scores: number[], handNo: number, total: number, dealerNext: number, streak: number, skillName: string | null): Promise<void> {
  const winners = [...new Set(res.wins.map((w) => w.ctx.seat))];
  const title = res.drawGame
    ? '流局'
    : winners.length > 1
      ? winners.map((s) => nameOf(s)).join(' · ') + ' 胡'
      : `${nameOf(winners[0])} ${res.wins[0].ctx.selfDraw ? '自摸' : '胡'}`;
  const rows = [0, 1, 2, 3]
    .map((s) => {
      const d = res.deltas[s];
      return `<div class="sr ${winners.includes(s) ? 'hi' : ''}">${avatar(s)}<span class="nm">${esc(nameOf(s))}</span><b>${amt(d)}</b><em>${amt(scores[s])}</em></div>`;
    })
    .join('');
  const last = handNo + 1 >= total;
  const el = open(
    `<div class="card summary">${corners}
      <div class="eyebrow">第 ${handNo + 1} / ${total} 局${skillName ? ` · ${esc(skillName)}` : ''}</div>
      <h2>${esc(title)}</h2>
      <div class="sh"><span></span><span>本局</span><span>累计</span></div>${rows}
      <div class="sf"><span>${last ? '' : `下一局庄家：${esc(nameOf(dealerNext))}${streak > 0 ? `（连庄 ×${streak}）` : ''}`}</span><button class="btn primary" data-v="next">${last ? '大结算' : '下一局'}</button></div>
    </div>`,
    'modal dim',
  );
  if (res.deltas[0] > 0) sound.sfx('coin');
  await waitClick(el, '[data-v=next]', 2200, 'next');
  await close(el);
}

// ================= 八局大结算（s11 / w2） =================
export interface MatchStats {
  wins: number[];
  zimo: number[];
  dealIn: number[];
  best: { seat: number; value: number; title: string; skill: string; hand?: number[]; handNo?: number } | null;
  myBest?: { value: number; title: string; kinds: number[]; handNo: number } | null;
  skills: string[];
}
export async function finalSettlement(scores: number[], stats: MatchStats, mountHands?: (el: HTMLElement) => void): Promise<string> {
  const order = [0, 1, 2, 3].sort((a, b) => scores[b] - scores[a]);
  const champ = order[0] === 0;
  const titles = (s: number) => {
    const t: string[] = [];
    if (order[0] === s) t.push('雀神');
    if (stats.zimo[s] > 0 && stats.zimo[s] === Math.max(...stats.zimo)) t.push('自摸狂魔');
    if (stats.best?.seat === s && order[0] !== s) t.push('一手封神');
    if (stats.dealIn[s] > 0 && stats.dealIn[s] === Math.max(...stats.dealIn) && !t.length) t.push('散财童子');
    if (order[3] === s && !t.length) t.push('明天再来');
    return t.slice(0, 2);
  };
  const rows = order
    .map((s, i) => `<div class="fr ${i === 0 ? 'first' : ''}"><b class="rank">${i + 1}</b>${avatar(s)}<span class="nm">${esc(nameOf(s))}</span>${titles(s).map((t) => `<em>${t}</em>`).join('')}
      ${champ ? '' : `<span class="st">胡 ${stats.wins[s]} · 自摸 ${stats.zimo[s]} · 点炮 ${stats.dealIn[s]}</span>`}<b class="sc">${amt(scores[s])}</b></div>`)
    .join('');
  const best = stats.best ? `本轮最大一手：<b>${esc(nameOf(stats.best.seat))}</b> ${esc(stats.best.title)} <b class="num">${stats.best.value.toLocaleString('en-US')}</b>（${esc(stats.best.skill)}）` : '';
  const btns = `<div class="row end"><button class="btn ghost" data-v="title">回到标题</button><button class="btn primary" data-v="again">再来一轮</button></div>`;
  const mb = stats.myBest;
  const el = champ
    ? open(
        `<div class="frame final champ">
          <section class="champ-felt"><h1>冠 军</h1><small>八局大结算</small>
            ${mb ? `<div class="laid-row">${mb.kinds.map((k, i) => tileHTML(k, mb.kinds.length > 14 ? 24 : 27, i === mb.kinds.length - 1 ? 'win-tile' : '', '', 'face')).join('')}</div>` : ''}
            <div class="champ-hands"></div>
            <div class="champ-meta">${mb ? `<small>你的最大一手 · 第 ${mb.handNo + 1} 局</small><h3>${esc(mb.title)} <b>${mb.value.toLocaleString('en-US')}</b></h3>` : ''}<small>八局总分</small><b class="total">${amt(scores[0])}</b></div>
          </section>
          <section class="champ-side"><div class="card ranks">${corners}${rows}</div><div class="mystat">胡 ${stats.wins[0]} · 自摸 ${stats.zimo[0]} · 点炮 ${stats.dealIn[0]}</div>${btns}</section>
        </div>`,
        'final-screen',
      )
    : open(
        `<div class="frame final"><h1>冠 军</h1><small class="sub">八局大结算</small>
          <div class="card ranks">${corners}${rows}</div><div class="best">${best}</div>${btns}</div>`,
        'final-screen',
      );
  if (champ) mountHands?.(el.querySelector('.champ-hands') as HTMLElement);
  sound.music(champ ? 'win' : 'settle');
  sound.sfx('fanfare');
  const v = await waitClick(el, '[data-v]', 6000, 'again');
  await close(el);
  return v;
}

// ================= 菜单 / 规则 / 图鉴 / 设置 =================
export async function menuScreen(): Promise<string> {
  const el = open(
    `<div class="card menu-card">${corners}<h2>暂停</h2>
      <button class="btn primary" data-v="resume">继续</button><button class="btn ghost" data-v="rules">规则</button>
      <button class="btn ghost" data-v="settings">设置</button><button class="btn ghost" data-v="quit">回到标题</button></div>`,
    'modal',
  );
  const v = await waitClick(el, '[data-v]');
  await close(el);
  return v;
}

export async function rulesScreen() {
  const tbl = (rows: string[][]) => rows.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join('');
  const el = open(
    `<div class="card doc">${corners}<h2>规则</h2><div class="doc-body">
      <p>上海敲麻：144 张牌，中、發、白与春夏秋冬梅兰竹菊都是花牌。四副面子加一对将，或七对子，即可胡牌。每局抽取一条技能改变规则，八局为一轮。</p>
      <h4>花</h4><table>${tbl(RULE_TABLE.hua)}</table>
      <h4>倍</h4><table>${tbl(RULE_TABLE.mult)}</table>
      <h4>付分</h4><table>${tbl(RULE_TABLE.pay)}</table>
      <p class="muted">牌值 = 花 × 倍，每花 10 分。</p></div>
      <div class="row end"><button class="btn primary" data-v="x">返回</button></div></div>`,
    'modal wide',
  );
  await waitClick(el, '[data-v]');
  await close(el);
}

/** 技能图鉴：列表，每行技能名 + 详情；点整行切换是否进入抽取池 */
export async function codexScreen(enabled: Set<string>): Promise<Set<string>> {
  const list = SKILLS.filter((s) => s.implemented);
  const on = new Set([...enabled].filter((id) => list.some((s) => s.id === id)));
  const el = open(
    `<div class="card doc codex">${corners}<header><h2>技能图鉴</h2><span class="cnt"><b>${on.size}</b> / ${list.length}</span></header>
      <div class="cx-list">${list
        .map(
          (s) => `<button class="cx ${on.has(s.id) ? 'on' : ''}" data-id="${s.id}"><i class="cx-seal"></i><span class="cx-text"><b class="cx-name">${esc(s.name)}</b><span class="cx-rule">${ruleHTML(s.rule)}</span>${s.details ? `<span class="cx-det">${ruleHTML(s.details)}</span>` : ''}</span></button>`,
        )
        .join('')}</div>
      <div class="row end"><button class="btn ghost" data-v="all">全选</button><button class="btn primary" data-v="x">完成</button></div></div>`,
    'modal wide',
  );
  const cnt = el.querySelector('.cnt b') as HTMLElement;
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('.cx') as HTMLElement | null;
    if (!b) return;
    const id = b.dataset.id!;
    if (on.has(id) && on.size > 1) on.delete(id);
    else on.add(id);
    b.classList.toggle('on', on.has(id));
    cnt.textContent = String(on.size);
    sound.sfx('select');
  });
  for (;;) {
    const v = await waitClick(el, '[data-v]');
    if (v === 'all') {
      list.forEach((s) => on.add(s.id));
      el.querySelectorAll('.cx').forEach((b) => b.classList.add('on'));
      cnt.textContent = String(on.size);
    } else break;
  }
  await close(el);
  return on;
}

export interface Settings {
  music: number;
  sfx: number;
  voice: number;
  speed: number; // 1.4 慢 / 1 标准 / 0.6 快
  noSkillChance: number;
}
export async function settingsScreen(s: Settings): Promise<Settings> {
  const out = { ...s };
  const slider = (k: 'music' | 'sfx' | 'voice', label: string) =>
    `<label class="set"><span>${label}</span><input type="range" min="0" max="100" value="${Math.round(out[k] * 100)}" data-k="${k}"></label>`;
  const sp = (v: number, l: string) => `<button class="seg ${Math.abs(out.speed - v) < 0.01 ? 'on' : ''}" data-sp="${v}">${l}</button>`;
  const el = open(
    `<div class="card settings">${corners}<h2>设置</h2>
      ${slider('music', '配乐')}${slider('voice', '唱牌')}${slider('sfx', '音效')}
      <div class="set"><span>节奏</span><div class="segs">${sp(1.4, '慢')}${sp(1, '标准')}${sp(0.6, '快')}</div></div>
      <div class="row end"><button class="btn primary" data-v="x">完成</button></div></div>`,
    'modal',
  );
  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    const k = t.dataset.k as 'music' | 'sfx' | 'voice';
    if (k) {
      out[k] = Number(t.value) / 100;
      sound.setVolumes({ [k]: out[k] });
    }
  });
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-sp]') as HTMLElement | null;
    if (!b) return;
    out.speed = Number(b.dataset.sp);
    el.querySelectorAll('[data-sp]').forEach((x) => x.classList.toggle('on', x === b));
    sound.sfx('select');
  });
  await waitClick(el, '[data-v]');
  await close(el);
  return out;
}

// ================= 技能提问（只放牌、技能名与按钮） =================
export async function sheet(title: string, body: string, options: { v: string; label: string; primary?: boolean }[], autoValue?: string): Promise<string> {
  const el = open(
    `<div class="card ask">${corners}${title ? `<h3>${esc(title)}</h3>` : ''}<div class="ask-body">${body}</div>
      <div class="row end">${options.map((o) => `<button class="btn ${o.primary ? 'primary' : 'ghost'}" data-v="${o.v}">${esc(o.label)}</button>`).join('')}</div></div>`,
    'modal',
  );
  const v = await waitClick(el, '[data-v]', autoValue !== undefined ? 1500 : 0, autoValue);
  await close(el);
  return v;
}
/** 牌可点选的提问：返回所点牌的下标 */
export async function pickTiles(title: string, ks: (number | null)[], w = 44): Promise<number> {
  const el = open(
    `<div class="card ask">${corners}${title ? `<h3>${esc(title)}</h3>` : ''}<div class="ask-body pick">${ks.map((k, i) => `<button class="pt" data-v="${i}">${tileHTML(k, w)}</button>`).join('')}</div></div>`,
    'modal',
  );
  const v = await waitClick(el, '[data-v]', 1500, '0');
  await close(el);
  return Number(v);
}
export const tilesRow = (ks: (number | null)[], w = 36, cls = '') => `<div class="tiles-row ${cls}">${ks.map((k) => tileHTML(k, w)).join('')}</div>`;
