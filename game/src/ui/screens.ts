import { audio, vibrate } from '../audio/audio';
import type { Engine } from '../core/engine';
import { RULE_TABLE } from '../core/scoring';
import { SKILLS, SkillDef } from '../core/skills';
import { sortIds } from '../core/tiles';
import type { HandResult, WinRecord } from '../core/types';
import { $, SEAT_AVATAR, SEAT_LABEL, Skipper, esc, fmt, h, sleep } from './dom';
import { fx } from './fx';
import { tileHTML } from './tiles';

const overlay = () => $('#overlay');
const SPECIAL_HANDS = ['清一色', '字一色', '碰碰胡', '混一色', '七对子', '大吊车', '杠上开花', '海底捞月', '抢杠胡', '天胡', '地胡'];
const BIG_VALUE = 240;
const HUGE_VALUE = 960;

function open(html: string, cls = ''): HTMLElement {
  const el = h(`<div class="screen ${cls}">${html}</div>`);
  overlay().appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  return el;
}
async function close(el: HTMLElement) {
  el.classList.remove('in');
  el.classList.add('leaving');
  await sleep(220);
  el.remove();
}
function waitClick(el: HTMLElement, sel: string): Promise<string> {
  return new Promise((resolve) => {
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest(sel) as HTMLElement | null;
      if (b) {
        audio.tap();
        resolve(b.dataset.v || '');
      }
    });
  });
}

// ---------- 标题 ----------
export async function titleScreen(canContinue: string | null): Promise<string> {
  const el = open(
    `<div class="title-wrap">
      <div class="logo"><span class="logo-sub">SKILL · MAHJONG</span><h1>技能麻将</h1><p>上海敲麻 × 每局一个离谱技能</p></div>
      <div class="title-tiles">${[0, 13, 22, 27, 31, 32, 34].map((k, i) => tileHTML(k, 'deco', `style="--i:${i}"`)).join('')}</div>
      <div class="menu-col">
        ${canContinue ? `<button class="btn primary" data-v="continue">继续 · ${esc(canContinue)}</button>` : ''}
        <button class="btn ${canContinue ? '' : 'primary'}" data-v="new">开始新一轮（8 局）</button>
        <div class="row"><button class="btn small" data-v="rules">规则与计分</button><button class="btn small" data-v="codex">技能图鉴</button><button class="btn small" data-v="settings">设置</button></div>
      </div>
    </div>`,
    'title',
  );
  const v = await waitClick(el, '[data-v]');
  await close(el);
  return v;
}

// ---------- 技能抽取 ----------
export async function lottery(pool: SkillDef[], chosen: SkillDef, handNo: number, total: number): Promise<void> {
  const el = open(
    `<div class="lot-wrap">
      <div class="lot-head">第 ${handNo + 1} / ${total} 局 · 本局技能</div>
      <div class="lot-card rolling"><div class="lot-code"></div><div class="lot-name"></div><div class="lot-group"></div><div class="lot-rule"></div></div>
      <button class="btn primary lot-go" data-v="go" disabled>开局</button>
      <div class="lot-tip">点击任意处加速</div>
    </div>`,
    'lottery',
  );
  const card = $('.lot-card', el);
  const code = $('.lot-code', el);
  const name = $('.lot-name', el);
  const group = $('.lot-group', el);
  let fast = false;
  el.addEventListener('click', () => (fast = true));
  const steps = 26;
  for (let i = 0; i < steps; i++) {
    const s = i === steps - 1 ? chosen : pool[Math.floor(Math.random() * pool.length)];
    code.textContent = s.code;
    name.textContent = s.name;
    group.textContent = s.group;
    audio.rollTick(i);
    card.classList.remove('tick');
    void card.offsetWidth;
    card.classList.add('tick');
    await sleep(fast ? 12 : 40 + Math.pow(i / steps, 3) * 260);
  }
  card.classList.remove('rolling');
  card.classList.add('landed');
  $('.lot-rule', el).innerHTML = `<p>${esc(chosen.rule).replace(/\n+/g, '<br>')}</p>${chosen.details ? `<small>${esc(chosen.details).replace(/\n+/g, '<br>')}</small>` : ''}`;
  audio.reveal();
  vibrate(40);
  fx.burst(el.offsetWidth / 2, 200, 30);
  fx.shake(5);
  const go = $('.lot-go', el) as HTMLButtonElement;
  go.disabled = false;
  await waitClick(el, '[data-v=go]');
  await close(el);
}

// ---------- 胡牌结算演出（核心爽感） ----------
export async function winSequence(g: Engine, rec: WinRecord): Promise<void> {
  const seat = rec.ctx.seat;
  const p = g.players[seat];
  const bd = rec.breakdown;
  const skip = new Skipper();
  const handTiles = rec.special
    ? ''
    : sortIds(p.hand)
        .map((id) => tileHTML(g.k(id), `wh ${id === rec.ctx.tile ? 'win-tile' : ''}`))
        .join('') +
      '<span class="gap"></span>' +
      p.melds.map((m) => `<span class="wmeld">${m.tiles.map((id) => tileHTML(g.k(id), 'wh small')).join('')}</span>`).join('');
  const flowers = p.flowers.map((id) => tileHTML(g.k(id), 'wf')).join('');
  const who = seat === 0 ? '你' : SEAT_LABEL[seat];
  const how = rec.special ? rec.special : rec.ctx.selfDraw ? '自摸' : `胡 · ${SEAT_LABEL[rec.ctx.from!]}点炮`;
  const el = open(
    `<div class="win-wrap ${seat === 0 ? 'mine' : 'theirs'}">
      <div class="win-title"><small>${esc(who)}</small><b>${esc(how)}</b></div>
      <div class="win-hand">${handTiles}</div>
      <div class="win-flowers">${flowers}</div>
      <div class="score-row">
        <div class="steps"></div>
        <div class="calc">
          <div class="box hua"><small>花</small><b>0</b></div>
          <div class="times">×</div>
          <div class="box mult"><small>倍</small><b>1</b><div class="flames"></div></div>
        </div>
      </div>
      <div class="total"><small>牌值</small><b>0</b><em class="hand-title"></em></div>
      <div class="pays"></div>
      <button class="btn primary win-next" data-v="next" style="visibility:hidden">继续</button>
    </div>`,
    'win',
  );
  el.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('[data-v]')) skip.skipping = true;
  });
  // 特殊牌型 / 技能加倍：先盖一个大章
  const specials = bd.steps.filter((s) => s.kind === 'mult' && (SPECIAL_HANDS.includes(s.label) || s.skill)).map((s) => s.label);
  audio.hu(specials.length > 0 || bd.value >= BIG_VALUE);
  vibrate([30, 60, 60]);
  fx.flash();
  fx.shake(8, 420);
  await skip.wait(700);
  if (specials.length) {
    const cx = el.offsetWidth / 2;
    for (let i = 0; i < Math.min(specials.length, 3); i++) {
      fx.stamp({ x: cx + (i - (Math.min(specials.length, 3) - 1) / 2) * 170, y: 200 }, specials[i] + '！', i === 0 ? 'red' : 'gold');
      audio.mult(i + 2);
      fx.shake(6 + i * 3, 300);
      vibrate(30);
      await skip.wait(420);
    }
    await skip.wait(500);
  }

  const stepsEl = $('.steps', el);
  const huaB = $('.box.hua b', el);
  const multB = $('.box.mult b', el);
  const huaBox = $('.box.hua', el);
  const multBox = $('.box.mult', el);
  let hua = 0;
  let mult = 1;
  let ti = 0;
  let mi = 0;
  for (const s of bd.steps) {
    const row = h(`<div class="step ${s.kind} ${s.skill ? 'skill' : ''}"><span>${esc(s.label)}</span><b>${s.kind === 'hua' ? '+' + s.value : '×' + s.value}</b></div>`);
    stepsEl.appendChild(row);
    stepsEl.scrollTop = stepsEl.scrollHeight;
    if (s.kind === 'hua') {
      const from = hua;
      hua += s.value;
      const n = Math.min(s.value, 8);
      for (let i = 1; i <= n; i++) {
        huaB.textContent = String(Math.round(from + ((hua - from) * i) / n));
        audio.tick(ti++);
        await skip.wait(55);
      }
      bump(huaBox);
      await skip.wait(220);
    } else {
      mult *= s.value;
      multB.textContent = String(mult);
      mi++;
      audio.mult(mi);
      bump(multBox, 1.25 + Math.min(mi, 6) * 0.06);
      multBox.style.setProperty('--heat', String(Math.min(1, mi / 5)));
      el.style.setProperty('--heat', String(Math.min(1, Math.log2(mult) / 6)));
      const r = multBox.getBoundingClientRect();
      const st = $('#stage').getBoundingClientRect();
      const sc = st.height / 480;
      fx.burst((r.left + r.width / 2 - st.left) / sc, (r.top + r.height / 2 - st.top) / sc, 10 + mi * 6, '#ff7a4d', 0.6 + mi * 0.15);
      fx.shake(3 + mi * 2.5, 260);
      if (mi >= 3) vibrate(25);
      await skip.wait(420 + mi * 40);
    }
  }
  // 最终相乘
  await skip.wait(250);
  const totalB = $('.total b', el);
  const target = bd.value;
  // 档位按模拟分布校准：中位数约 80，前 10% 约 ≥ 240
  const big = target >= BIG_VALUE || mult >= 8;
  const huge = target >= HUGE_VALUE || mult >= 32;
  const dur = Math.min(1200, 300 + target * 6);
  const t0 = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / (skip.skipping ? 1 : dur));
      totalB.textContent = String(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(tick);
      else resolve();
    };
    tick();
  });
  $('.total', el).classList.add('slam');
  $('.hand-title', el).textContent = bd.title;
  audio.slam(big);
  fx.shake(big ? 14 : 8, 500);
  fx.flash(big ? 'rgba(255,120,60,.45)' : 'rgba(255,220,140,.35)');
  const tb = $('.total', el).getBoundingClientRect();
  const st = $('#stage').getBoundingClientRect();
  const sc = st.height / 480;
  fx.burst((tb.left + tb.width / 2 - st.left) / sc, (tb.top + tb.height / 2 - st.top) / sc, big ? 70 : 34, '#f3d27a', big ? 2 : 1.2);
  if (big) {
    fx.confetti(60);
    vibrate([60, 40, 120]);
    await skip.wait(250);
    fx.stamp({ x: el.offsetWidth / 2, y: 170 }, huge ? '天崩地裂！' : '大牌！', 'red');
    if (huge) {
      await skip.wait(300);
      fx.confetti(120);
      audio.fanfare();
      fx.shake(18, 600);
    }
  }
  await skip.wait(600);
  // 付款
  const pays = $('.pays', el);
  let ci = 0;
  for (const pm of rec.payments) {
    const row = h(
      `<div class="pay"><span class="pa">${SEAT_AVATAR[pm.from]}</span><span class="arrow">→</span><span class="pa">${SEAT_AVATAR[pm.to]}</span><b>${pm.amount}</b><small>${esc(pm.notes.join(' · '))}</small></div>`,
    );
    pays.appendChild(row);
    audio.coin(ci++);
    await skip.wait(260);
  }
  if (seat !== 0 && rec.payments.some((p) => p.from === 0)) audio.lose();
  const next = $('.win-next', el);
  next.style.visibility = 'visible';
  await waitClick(el, '[data-v=next]');
  await close(el);
}

function bump(el: HTMLElement, s = 1.2) {
  el.style.setProperty('--bump', String(s));
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

// ---------- 本局小结 ----------
export async function handSummary(res: HandResult, scores: number[], handNo: number, total: number, dealerNext: number, streak: number): Promise<void> {
  const rows = [0, 1, 2, 3]
    .map((s) => {
      const d = res.deltas[s];
      return `<div class="sum-row ${s === 0 ? 'me' : ''}"><span class="pa">${SEAT_AVATAR[s]}</span><span class="nm">${SEAT_LABEL[s]}</span><b class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${fmt(d)}</b><em>${scores[s]}</em></div>`;
    })
    .join('');
  const title = res.drawGame ? '流局' : res.wins.length > 1 ? `本局共胡 ${res.wins.length} 次` : `${SEAT_LABEL[res.wins[0].ctx.seat]} 胡了`;
  const last = handNo + 1 >= total;
  const el = open(
    `<div class="sum-wrap"><div class="sum-title">第 ${handNo + 1} 局 · ${esc(title)}</div>
    <div class="sum-head"><span></span><span></span><span>本局</span><span>累计</span></div>${rows}
    <div class="sum-foot">${last ? '八局已满，进入大结算' : `下一局庄家：${SEAT_LABEL[dealerNext]}${streak > 0 ? `（连庄 ×${streak}）` : ''}`}</div>
    <button class="btn primary" data-v="next">${last ? '大结算' : '下一局'}</button></div>`,
    'summary',
  );
  if (res.deltas[0] > 0) audio.coin(3);
  await waitClick(el, '[data-v=next]');
  await close(el);
}

// ---------- 八局大结算 ----------
export interface MatchStats {
  wins: number[];
  zimo: number[];
  dealIn: number[];
  best: { seat: number; value: number; title: string; skill: string } | null;
  skills: string[];
}

export async function finalSettlement(scores: number[], stats: MatchStats): Promise<string> {
  const order = [0, 1, 2, 3].sort((a, b) => scores[b] - scores[a]);
  const myRank = order.indexOf(0);
  const titles = (s: number) => {
    const t: string[] = [];
    if (order[0] === s) t.push('雀神');
    if (stats.dealIn[s] === Math.max(...stats.dealIn) && stats.dealIn[s] > 0) t.push('散财童子');
    if (stats.zimo[s] === Math.max(...stats.zimo) && stats.zimo[s] > 0) t.push('自摸狂魔');
    if (stats.best && stats.best.seat === s) t.push('一手封神');
    if (order[3] === s) t.push('明天再来');
    return t;
  };
  const rows = order
    .map(
      (s, i) => `<div class="fin-row rank${i + 1} ${s === 0 ? 'me' : ''}" style="--d:${i}">
      <span class="rk">${i + 1}</span><span class="pa">${SEAT_AVATAR[s]}</span><span class="nm">${SEAT_LABEL[s]}<small>${titles(s)
        .map((t) => `<i>${t}</i>`)
        .join('')}</small></span>
      <span class="st">胡 ${stats.wins[s]} · 自摸 ${stats.zimo[s]} · 点炮 ${stats.dealIn[s]}</span>
      <b data-to="${scores[s]}">0</b></div>`,
    )
    .join('');
  const best = stats.best
    ? `<div class="fin-best">本轮最大一手：<b>${SEAT_LABEL[stats.best.seat]}</b> ${esc(stats.best.title)} <em>${stats.best.value}</em> <small>（${esc(stats.best.skill)}）</small></div>`
    : '';
  const el = open(
    `<div class="fin-wrap"><div class="fin-title">${['冠 军', '第 二', '第 三', '垫 底'][myRank]}</div><div class="fin-sub">八局大结算</div>
    <div class="fin-list">${rows}</div>${best}
    <div class="row"><button class="btn primary" data-v="again">再来一轮</button><button class="btn" data-v="home">回到标题</button></div></div>`,
    'final',
  );
  await sleep(300);
  if (myRank === 0) {
    audio.fanfare();
    fx.confetti(140);
  } else audio.slam(false);
  for (const b of Array.from(el.querySelectorAll('.fin-row b')) as HTMLElement[]) {
    const to = Number(b.dataset.to);
    for (let i = 1; i <= 20; i++) {
      b.textContent = String(Math.round((to * i) / 20));
      await sleep(18);
    }
    audio.coin();
  }
  const v = await waitClick(el, '[data-v]');
  await close(el);
  return v;
}

// ---------- 规则 / 图鉴 / 设置 / 菜单 ----------
export async function rulesScreen() {
  const tbl = (rows: string[][]) => rows.map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('');
  const el = open(
    `<div class="doc"><h2>规则与计分</h2>
    <p>以上海敲麻为基础：144 张牌（含春夏秋冬梅兰竹菊 8 张花），<b>中、发、白</b>也算花牌，摸到即放入花牌区并从牌尾补牌。可吃、碰、杠；四副面子 + 一对将，或七对子即可胡牌。</p>
    <p>每局开局前抽取 1 个技能，改变本局规则。<b>8 局为一轮</b>，结束后大结算。庄家胡牌连庄，否则下家坐庄。</p>
    <h3>花（基础分）</h3><table>${tbl(RULE_TABLE.hua)}</table>
    <h3>倍（全部相乘）</h3><table>${tbl(RULE_TABLE.mult)}</table>
    <h3>付分</h3><table>${tbl(RULE_TABLE.pay)}</table>
    <p class="muted">牌值 = 花 × 倍。技能带来的加花、加倍会在胡牌演出中单独亮出。</p>
    <p class="muted">基础结算 = 底花 20 × 庄家 2 = 40（部分技能会用到）。每 1 花计 10 分，倍率不变。</p>
    <button class="btn primary" data-v="x">返回</button></div>`,
    'doc-screen',
  );
  await waitClick(el, '[data-v]');
  await close(el);
}

export async function codexScreen(enabled: Set<string>): Promise<Set<string>> {
  const groups = [...new Set(SKILLS.map((s) => s.group))];
  const el = open(
    `<div class="doc codex"><h2>技能图鉴 <small>勾选的技能进入抽取池</small></h2>
    ${groups
      .map(
        (gname) => `<h3>${gname}</h3><div class="cx-grid">${SKILLS.filter((s) => s.group === gname)
          .map(
            (s) => `<label class="cx ${s.implemented ? '' : 'soon'}"><input type="checkbox" data-id="${s.id}" ${enabled.has(s.id) && s.implemented ? 'checked' : ''} ${s.implemented ? '' : 'disabled'}>
          <div><b><i>${s.code}</i>${esc(s.name)}${s.implemented ? '' : '<em>即将开放</em>'}</b><p>${esc(s.rule).replace(/\n+/g, ' ')}</p></div></label>`,
          )
          .join('')}</div>`,
      )
      .join('')}
    <div class="row sticky"><button class="btn small" data-v="all">全选</button><button class="btn small" data-v="none">全不选</button><button class="btn primary" data-v="x">保存并返回</button></div></div>`,
    'doc-screen',
  );
  const boxes = () => Array.from(el.querySelectorAll('input[type=checkbox]:not([disabled])')) as HTMLInputElement[];
  for (;;) {
    const v = await waitClick(el, '[data-v]');
    if (v === 'all') boxes().forEach((b) => (b.checked = true));
    else if (v === 'none') boxes().forEach((b) => (b.checked = false));
    else break;
  }
  const res = new Set(boxes().filter((b) => b.checked).map((b) => b.dataset.id!));
  await close(el);
  return res;
}

export interface Settings {
  music: boolean;
  sfx: boolean;
  speed: number; // 1 正常 0.5 快
  noSkillChance: number;
}

export async function settingsScreen(s: Settings): Promise<Settings> {
  const el = open(
    `<div class="doc settings"><h2>设置</h2>
    <label class="set"><span>背景音乐</span><input type="checkbox" data-k="music" ${s.music ? 'checked' : ''}></label>
    <label class="set"><span>音效</span><input type="checkbox" data-k="sfx" ${s.sfx ? 'checked' : ''}></label>
    <label class="set"><span>AI 出牌速度</span><select data-k="speed"><option value="1.4" ${s.speed > 1 ? 'selected' : ''}>慢</option><option value="1" ${s.speed === 1 ? 'selected' : ''}>正常</option><option value="0.5" ${s.speed < 1 ? 'selected' : ''}>快</option></select></label>
    <button class="btn primary" data-v="x">完成</button></div>`,
    'doc-screen',
  );
  await waitClick(el, '[data-v]');
  const out: Settings = {
    ...s,
    music: ($('[data-k=music]', el) as HTMLInputElement).checked,
    sfx: ($('[data-k=sfx]', el) as HTMLInputElement).checked,
    speed: Number(($('[data-k=speed]', el) as HTMLSelectElement).value),
  };
  await close(el);
  return out;
}

export async function skillInfo(skill: SkillDef | null) {
  const el = open(
    `<div class="doc skill-info">${
      skill
        ? `<div class="si-code">${skill.code} · ${esc(skill.group)}</div><h2>${esc(skill.name)}</h2><p>${esc(skill.rule).replace(/\n+/g, '<br>')}</p>${skill.details ? `<p class="muted">${esc(skill.details).replace(/\n+/g, '<br>')}</p>` : ''}`
        : '<h2>无技能局</h2><p>本局按标准规则进行。</p>'
    }<button class="btn primary" data-v="x">知道了</button></div>`,
    'doc-screen modal',
  );
  await waitClick(el, '[data-v]');
  await close(el);
}

export async function menuScreen(): Promise<string> {
  const el = open(
    `<div class="doc menu"><h2>暂停</h2><div class="menu-col">
    <button class="btn primary" data-v="resume">继续游戏</button>
    <button class="btn" data-v="rules">规则与计分</button>
    <button class="btn" data-v="settings">设置</button>
    <button class="btn danger" data-v="quit">回到标题（本局进度保留到局首）</button></div></div>`,
    'doc-screen modal',
  );
  const v = await waitClick(el, '[data-v]');
  await close(el);
  return v;
}

// ---------- 技能提问弹窗 ----------
export async function choiceModal(title: string, body: string, options: { v: string; label: string; primary?: boolean }[]): Promise<string> {
  const el = open(
    `<div class="doc modal-box"><h2>${esc(title)}</h2><div class="mb-body">${body}</div><div class="row">${options
      .map((o) => `<button class="btn ${o.primary ? 'primary' : ''}" data-v="${o.v}">${esc(o.label)}</button>`)
      .join('')}</div></div>`,
    'doc-screen modal',
  );
  const v = await waitClick(el, '[data-v]');
  await close(el);
  return v;
}

export async function wallPicker(count: number): Promise<number> {
  const el = open(
    `<div class="doc modal-box"><h2>到处乱摸 <small>从 ${count} 张里随手摸一张</small></h2><div class="wall-grid">${Array.from({ length: count }, (_, i) => `<button class="wb" data-v="${i}"></button>`).join('')}</div></div>`,
    'doc-screen modal',
  );
  const v = await waitClick(el, '[data-v]');
  await close(el);
  return Number(v);
}
