import './design/tokens.css';
import './ui/base.css';
import './ui/table.css';
import './ui/screens.css';
import { patchAnimationFinished } from './ui/compat';
import { AIController } from './core/ai';
import { Controller, Engine, Question } from './core/engine';
import { IMPLEMENTED, SkillDef, skillById } from './core/skills';
import { sortIds } from './core/tiles';
import type { ClaimOpt, SelfOpt } from './core/types';
import { esc, h } from './ui/dom';
import {
  MatchStats,
  Settings,
  codexScreen,
  finalSettlement,
  handSummary,
  lottery,
  menuScreen,
  pickTiles,
  rulesScreen,
  setAutoAdvance,
  setSeatNames,
  settingsScreen,
  sheet,
  skillInfo,
  tilesRow,
  titleScreen,
  winSequence,
} from './ui/screens';
import { personaName, sound } from './ui/sound';
import { applyStage, detectDevice } from './ui/stage';
import { initFocus, isTvMode, setBackHandler, tvKey } from './ui/focus';
import { BotController, TableUI } from './ui/table';
import { warmTiles } from './ui/tiles';

patchAnimationFinished();

const TOTAL_HANDS = 8;
const SAVE_KEY = 'skill-mahjong-save-v2';
const SET_KEY = 'skill-mahjong-settings-v2';
const POOL_KEY = 'skill-mahjong-pool-v1';

// ---------- 存档 ----------
interface SaveState {
  handNo: number;
  dealer: number;
  scores: number[];
  prevWinner: number | null;
  streak: number;
  seed: number;
  stats: MatchStats;
  castHistory: string[][];
  currentSkill?: string;
  currentCast?: string[];
  /** 一轮（8 局）固定的三位对手，第一局抽定 */
  matchCast?: string[];
}
const load = <T>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? { ...d, ...(JSON.parse(v) as T) } : d;
  } catch {
    return d;
  }
};
const loadRaw = <T>(k: string): T | null => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const store = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* 存储不可用时忽略 */
  }
};

let settings: Settings = load<Settings>(SET_KEY, { music: 0.7, sfx: 0.8, voice: 0.9, speed: 1, noSkillChance: 0 });
// 技能池存的是数组：不能用 load（对象展开会把数组变成对象，导致启动白屏）
const savedPool = loadRaw<string[]>(POOL_KEY);
let pool = new Set<string>(Array.isArray(savedPool) && savedPool.length ? savedPool : IMPLEMENTED.map((s) => s.id));

// ---------- 美甲库（模块存在时挂载） ----------
interface NailsMod {
  NAIL_STYLES: { id: string; name: string }[];
  nailThumb(id: string, w: number, h: number): string;
  fingertips(o: { pose: 'table-left' | 'table-right' | 'tryon' | 'win' | 'title' | 'carry'; width: number; height: number }): SVGSVGElement;
  CARRY_TILE: { x: number; w: number; bottom: number };
  openNailLibrary(root: HTMLElement, onClose: () => void): void;
}
const nailLoaders = import.meta.glob<NailsMod>('./nails/index.ts');
let nails: NailsMod | null = null;
const nailsReady = (async () => {
  const l = nailLoaders['./nails/index.ts'];
  if (l) nails = await l();
  fit(); // 美甲模块就位后重挂桌面指尖
})();

// ---------- 舞台与牌桌 ----------
const stage = document.getElementById('stage')!;
const table = new TableUI(document.getElementById('table')!);
const ai = new AIController(0);
const bot = new BotController(table.dir);
let quitRequested = false;

function fit() {
  const geo = applyStage(stage);
  table.setGeo(geo);
}
window.addEventListener('resize', fit);
fit();

// 桌面指尖：只放在手牌两侧的空隙里，绝不遮挡牌；空隙不足时不显示
let handObs: MutationObserver | null = null;
table.carryHand = (w, h) => {
  if (!nails) throw new Error('nails not ready');
  return { svg: nails.fingertips({ pose: 'carry', width: w, height: h }), tile: nails.CARRY_TILE };
};
nailsReady.then(() => { if (!nails) table.carryHand = null; });
table.decorate = (el, L) => {
  el.innerHTML = '';
  handObs?.disconnect();
  if (!nails) return;
  const hh = Math.round(L.H * (L.pad ? 0.2 : 0.3));
  const left = nails.fingertips({ pose: 'table-left', width: 10, height: hh });
  const right = nails.fingertips({ pose: 'table-right', width: 10, height: hh });
  left.style.cssText += `;position:absolute;left:${L.S - 6}px;bottom:0;height:${hh}px`;
  right.style.cssText += `;position:absolute;right:${L.S - 6}px;bottom:0;height:${hh}px`;
  el.append(left, right);
  const handEl = document.querySelector('#table .r-hand') as HTMLElement | null;
  const fitHands = () => {
    const tiles = handEl ? (Array.from(handEl.querySelectorAll('.ht, img')) as HTMLElement[]) : [];
    if (!tiles.length) return;
    const k = L.geo.scale || 1;
    const stageLeft = (document.getElementById('stage') as HTMLElement).getBoundingClientRect().left;
    const xs = tiles.map((t) => t.getBoundingClientRect()).filter((r) => r.width > 0);
    const minX = (Math.min(...xs.map((r) => r.left)) - stageLeft) / k;
    const maxX = (Math.max(...xs.map((r) => r.right)) - stageLeft) / k;
    const gl = minX - (L.S - 6) - 4, gr = L.W - (L.S - 6) - maxX - 4;
    for (const [svg, gap] of [[left, gl], [right, gr]] as const) {
      svg.style.display = gap < 34 ? 'none' : '';
      svg.style.width = Math.min(gap, Math.round(L.W * 0.22)) + 'px';
    }
  };
  if (handEl) {
    handObs = new MutationObserver(() => requestAnimationFrame(fitHands));
    handObs.observe(handEl, { childList: true, subtree: true });
  }
  requestAnimationFrame(fitHands);
};

const seatName = (s: number) => table.seatName(s);
const seatGlyph = (s: number) => {
  if (s === 0) return '我';
  const n = table.seatName(s);
  return /^[A-Za-z]/.test(n) ? n[0].toUpperCase() : n[0];
};
setSeatNames(seatName, seatGlyph);
setAutoAdvance(() => table.autoOn);

// ---------- 人类控制器 ----------
class Human implements Controller {
  async selfAction(g: Engine, seat: number, opts: SelfOpt[]) {
    if (table.autoOn) return ai.selfAction(g, seat, opts);
    return table.selfAction(opts);
  }
  async discard(g: Engine, seat: number, banned: Set<number>) {
    if (table.autoOn) {
      await table.dir.sleep(450);
      return ai.discard(g, seat, banned);
    }
    // 敲后手牌已锁定：只能打摸到的那张时自动打出（有节奏地亮一下）；胡不胡仍由玩家在 selfAction 里决定
    const p = g.players[seat];
    const legal = p.hand.filter((id) => !banned.has(id));
    if (p.qiao && legal.length === 1) return table.autoQiaoDiscard(legal[0]);
    return table.discard(banned);
  }
  async respond(g: Engine, seat: number, tile: number, from: number, opts: ClaimOpt[]) {
    if (table.autoOn) return ai.respond(g, seat, tile, from, opts);
    return table.respond(tile, from, opts);
  }
  async ask(g: Engine, seat: number, q: Question): Promise<any> {
    if (table.autoOn) return ai.ask(g, seat, q);
    const sk = table.info.skill?.name ?? '';
    switch (q.type) {
      case 'pickDraw':
        return pickTiles(sk, q.ids.map((id) => g.k(id)), 52);
      case 'wallIndex':
        return pickTiles(sk, Array.from({ length: q.count }, () => null), q.count > 24 ? 22 : 30);
      case 'dye':
        return Number(await sheet(sk, `<div class="dye">${tilesRow([g.k(q.id)], 52)}<i class="arrow"></i>${tilesRow([q.toKind], 52)}</div>`, [
          { v: '0', label: '过' },
          { v: '1', label: '染', primary: true },
        ]));
      case 'redeal':
        return Number(await sheet(sk, tilesRow(sortIds(g.players[seat].hand).map((id) => g.k(id)), 34), [
          { v: '0', label: '过' },
          { v: '1', label: '重发', primary: true },
        ]));
      case 'swap':
        return table.pickSwap(q.max);
      case 'cancelWin': {
        // 每个可取消的技能：牌组与按钮成对出现（只写技能名，不编号）
        const body = `<div class="cw-head"><span class="cw-who">${esc(seatName(q.winner))}</span>${tilesRow([g.k(q.tile)], 40, 'win')}</div>
          <div class="cw-opts">${q.options.map((o, i) => `<div class="cw-opt">${tilesRow(o.ids.map((id) => g.k(id)), 32)}<button class="btn primary" data-v="${i}">${esc(o.skill)}</button></div>`).join('')}</div>`;
        const v = await sheet(q.options.length === 1 ? q.options[0].skill : '', body, [{ v: '-1', label: '过' }]);
        return Number(v);
      }
      case 'betray':
        return Number(await sheet(sk, '', [
          { v: '0', label: '过' },
          { v: '1', label: '背刺', primary: true },
        ]));
      case 'sacrifice':
        return Number(await sheet(sk, `<div class="cw-who">${esc(seatName(q.winner))}</div>`, [
          { v: '0', label: '过' },
          { v: '1', label: '把命给你', primary: true },
        ]));
    }
  }
}
const human = new Human();

table.toggleAuto = () => {
  table.autoOn = !table.autoOn;
  if (table.autoOn) {
    const g = table.g;
    const pend = table.cancelPending();
    if (pend.self) ai.selfAction(g, 0, pend.self.opts).then(pend.self.resolve);
    if (pend.discard) ai.discard(g, 0, pend.discard.banned).then(pend.discard.resolve);
    if (pend.respond) ai.respond(g, 0, pend.respond.tile, pend.respond.from, pend.respond.opts).then(pend.respond.resolve);
    if (pend.swap) ai.ask(g, 0, { type: 'swap', max: pend.swap.max }).then(pend.swap.resolve);
  }
  table.render();
};
table.onMenu = async () => {
  const v = await menuScreen();
  if (v === 'rules') await rulesScreen();
  if (v === 'settings') await openSettings();
  if (v === 'quit') {
    quitRequested = true;
    location.reload();
  }
};
table.onSkillInfo = () => skillInfo(table.info.skill, table.skillNow().lines);
table.onRiverRecord = () => {
  const el = h(`<div class="screen modal in river-pop">${table.riverRecordHTML()}</div>`);
  el.addEventListener('click', () => el.remove());
  document.getElementById('overlay')!.appendChild(el);
};
const mountWinHands = (el: HTMLElement) => {
  if (!nails || !el) return;
  const r = el.getBoundingClientRect();
  void r;
  el.appendChild(nails.fingertips({ pose: 'win', width: 300, height: 220 }));
};
table.onWin = async (e, g) => {
  await winSequence(g, e.record, mountWinHands);
};

async function openSettings() {
  settings = await settingsScreen(settings);
  store(SET_KEY, settings);
  applySettings();
}
function applySettings() {
  sound.setVolumes({ music: settings.music, sfx: settings.sfx, voice: settings.voice });
  table.dir.speed = settings.speed;
}

// ---------- 对局流程 ----------
function newMatch(): SaveState {
  return {
    handNo: 0,
    dealer: Math.floor(Math.random() * 4),
    scores: [0, 0, 0, 0],
    prevWinner: null,
    streak: 0,
    seed: (Math.random() * 1e9) | 0,
    stats: { wins: [0, 0, 0, 0], zimo: [0, 0, 0, 0], dealIn: [0, 0, 0, 0], best: null, myBest: null, skills: [] },
    castHistory: [],
  };
}

// 跨轮的抽取记录：最近抽到的降权，从没抽到过的加权，让 50 个技能轮着出现
const SKILL_LOG_KEY = 'skill-mahjong-skill-log-v1';
type SkillLog = { recent: string[]; count: Record<string, number> };
function loadSkillLog(): SkillLog {
  const l = loadRaw<SkillLog>(SKILL_LOG_KEY);
  return l && Array.isArray(l.recent) && l.count && typeof l.count === 'object' ? l : { recent: [], count: {} };
}
function skillWeight(id: string, log: SkillLog, poolSize: number): number {
  const window = Math.max(1, Math.min(40, Math.floor(poolSize * 0.8)));
  const age = log.recent.indexOf(id); // 0 = 上一次
  let w = age < 0 || age >= window ? 1 : 0.01 + 0.99 * ((age + 1) / (window + 1)) ** 3;
  const counts = Object.values(log.count);
  const avg = counts.length ? counts.reduce((a, b) => a + b, 0) / Math.max(poolSize, counts.length) : 0;
  const c = log.count[id] ?? 0;
  if (c < avg) w *= 1 + Math.min(1.5, (avg - c) * 0.5); // 出现次数偏少的补一点
  return w;
}
function pickSkill(st: SaveState): SkillDef | null {
  const list = IMPLEMENTED.filter((s) => pool.has(s.id));
  if (!list.length) return null;
  const fresh = list.filter((s) => !st.stats.skills.includes(s.id));
  const from = fresh.length ? fresh : list;
  const log = loadSkillLog();
  const ws = from.map((s) => skillWeight(s.id, log, list.length));
  let r = Math.random() * ws.reduce((a, b) => a + b, 0);
  let pick = from[from.length - 1];
  for (let i = 0; i < from.length; i++) { r -= ws[i]; if (r < 0) { pick = from[i]; break; } }
  log.recent = [pick.id, ...log.recent.filter((id) => id !== pick.id)].slice(0, 60);
  log.count[pick.id] = (log.count[pick.id] ?? 0) + 1;
  store(SKILL_LOG_KEY, log);
  return pick;
}

async function playMatch(st: SaveState) {
  st.castHistory ??= [];
  while (st.handNo < TOTAL_HANDS) {
    const saved = st.currentSkill;
    const skill = saved !== undefined ? (saved ? skillById(saved) : null) : pickSkill(st);
    st.currentSkill = skill ? skill.id : '';
    // 同一轮 8 局对手固定：沿用第一局抽到的三位
    const cast = st.matchCast ?? st.currentCast ?? sound.drawCast(st.castHistory);
    st.matchCast = cast;
    st.currentCast = cast;
    store(SAVE_KEY, st);
    const listForRoll = IMPLEMENTED.filter((s) => pool.has(s.id));
    sound.music('title');
    if (skill) await lottery(listForRoll.length ? listForRoll : IMPLEMENTED, skill, st.handNo, TOTAL_HANDS);

    const g = new Engine({
      seed: st.seed + st.handNo * 7919,
      dealer: st.dealer,
      skill,
      controllers: [human, bot, bot, bot],
      view: table,
      prevWinner: st.prevWinner,
      handNo: st.handNo,
    });
    table.attach(g, { handNo: st.handNo, totalHands: TOTAL_HANDS, scores: st.scores, skill, streak: st.streak, cast: [null, ...cast] });
    document.getElementById('table')!.classList.add('show');
    sound.music('table');
    sound.react('start', { initiator: 1 + Math.floor(Math.random() * 3) });
    const res = await g.run();
    if (quitRequested) return;

    for (let s = 0; s < 4; s++) st.scores[s] += res.deltas[s];
    for (const w of res.wins) {
      st.stats.wins[w.ctx.seat]++;
      if (w.ctx.selfDraw) st.stats.zimo[w.ctx.seat]++;
      else if (w.ctx.from !== null) st.stats.dealIn[w.ctx.from]++;
      if (!st.stats.best || w.breakdown.value > st.stats.best.value)
        st.stats.best = { seat: w.ctx.seat, value: w.breakdown.value, title: w.breakdown.title, skill: skill?.name || '素局' };
      if (w.ctx.seat === 0 && (!st.stats.myBest || w.breakdown.value > st.stats.myBest.value)) {
        const p = g.players[0];
        const kinds = [...sortIds(p.hand.filter((id) => id !== w.ctx.tile)).map((id) => g.k(id)), ...p.melds.flatMap((m) => m.tiles.map((id) => g.k(id))), g.k(w.ctx.tile)];
        st.stats.myBest = { value: w.breakdown.value, title: w.breakdown.title, kinds, handNo: st.handNo };
      }
    }
    if (skill) st.stats.skills.push(skill.id);
    st.castHistory = [...st.castHistory, cast].slice(-6);
    // 赢家坐庄：上一局谁先胡谁做庄；流局庄家不变
    const nextDealer = res.firstWinner ?? st.dealer;
    if (res.firstWinner !== null && res.firstWinner === st.dealer) st.streak++;
    else if (res.firstWinner !== null) st.streak = 0;
    await handSummary(res, st.scores, st.handNo, TOTAL_HANDS, nextDealer, st.streak, skill?.name ?? null);
    st.dealer = nextDealer;
    st.prevWinner = res.firstWinner;
    st.handNo++;
    delete st.currentSkill;
    delete st.currentCast;
    store(SAVE_KEY, st);
  }
  document.getElementById('table')!.classList.remove('show');
  const v = await finalSettlement(st.scores, st.stats, mountWinHands);
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
  if (v === 'again') return playMatch(newMatch());
}

async function home() {
  await nailsReady;
  for (;;) {
    const save = loadRaw<SaveState>(SAVE_KEY);
    sound.music('title');
    const v = await titleScreen(
      save ? `第 ${save.handNo + 1} / ${TOTAL_HANDS} 局` : null,
      () => (nails ? nails.NAIL_STYLES.slice(0, 4).map((s) => `<i>${nails!.nailThumb(s.id, 18, 24)}</i>`).join('') : ''),
      (el) => {
        if (nails && el) el.appendChild(nails.fingertips({ pose: 'tryon', width: 224, height: 172 }));
      },
    );
    sound.init();
    if (v === 'rules') await rulesScreen();
    else if (v === 'codex') {
      pool = await codexScreen(pool);
      store(POOL_KEY, [...pool]);
    } else if (v === 'settings') await openSettings();
    else if (v === 'nails' && nails) await new Promise<void>((res) => nails!.openNailLibrary(document.getElementById('overlay')!, res));
    else if (v === 'continue' && save) await playMatch(save);
    else if (v === 'new') await playMatch(newMatch());
  }
}

// ---------- 启动 ----------
initFocus();
// 电视（UA 识别；安卓 App 由原生端标记）：一进来就打开遥控选择框
if (detectDevice() === 'tv') (window as any).__tvMode?.();
applySettings();
warmTiles([52, 34, 21]);
window.addEventListener('pointerdown', () => sound.init(), { once: true });
document.addEventListener('visibilitychange', () => (document.hidden ? sound.suspend() : sound.resume()));

// Android：返回键打开菜单；锁横屏、隐藏状态栏
(async () => {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    const { App } = await import('@capacitor/app');
    setBackHandler(() => {
      const top = [...document.querySelectorAll('#overlay .screen')].pop() as HTMLElement | undefined;
      if (top?.classList.contains('title')) { void App.exitApp(); return true; }
      return false;
    });
    App.addListener('backButton', () => {
      // 电视遥控器 / 手柄模式：返回键走选择框逻辑（操作条上 = 过，弹层 = 关闭）
      if (isTvMode()) { tvKey('back'); return; }
      const screens = document.querySelectorAll('#overlay .screen');
      const top = screens[screens.length - 1] as HTMLElement | undefined;
      if (top?.classList.contains('title')) App.exitApp();
      else if (top) (top.querySelector('[data-v=x], [data-v=resume], [data-v="0"], [data-v="-1"]') as HTMLElement | null)?.click() ?? top.click();
      else if (document.getElementById('table')!.classList.contains('show')) table.onMenu?.();
    });
    const { StatusBar } = await import('@capacitor/status-bar');
    await StatusBar.hide().catch(() => {});
    const { ScreenOrientation } = await import('@capacitor/screen-orientation');
    await ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => {});
  } catch {
    /* Web 环境 */
  }
})();

// 开发调试：?auto=1 让玩家席也由 AI 代打
if (new URLSearchParams(location.search).get('auto') === '1') table.autoOn = true;
if (import.meta.env.DEV) (window as any).__sm = { table, sound, personaName, winSequence, finalSettlement, mountWinHands, Human };

home();
// 首屏已挂上：撤掉启动诊断层
requestAnimationFrame(() => (window as any).__bootDone?.());
