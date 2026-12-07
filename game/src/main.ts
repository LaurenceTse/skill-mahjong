import './style.css';
import { audio } from './audio/audio';
import { AIController } from './core/ai';
import { Controller, Engine, Question } from './core/engine';
import { IMPLEMENTED, SkillDef, skillById } from './core/skills';
import type { ClaimOpt, SelfOpt } from './core/types';
import { $, SEAT_LABEL } from './ui/dom';
import { fx } from './ui/fx';
import {
  MatchStats,
  Settings,
  choiceModal,
  codexScreen,
  finalSettlement,
  handSummary,
  lottery,
  menuScreen,
  rulesScreen,
  settingsScreen,
  skillInfo,
  titleScreen,
  wallPicker,
  winSequence,
} from './ui/screens';
import { TableUI } from './ui/table';
import { tileHTML } from './ui/tiles';

const TOTAL_HANDS = 8;
const SAVE_KEY = 'skill-mahjong-save-v1';
const SET_KEY = 'skill-mahjong-settings-v1';
const POOL_KEY = 'skill-mahjong-pool-v1';

// ---------- 舞台缩放：逻辑高度 480，宽度随屏幕比例 ----------
function fitStage() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const scale = vh / 480;
  let W = vw / scale;
  W = Math.max(760, Math.min(1120, W));
  const s = Math.min(scale, vw / W);
  const stage = $('#stage');
  stage.style.width = `${W}px`;
  stage.style.transform = `translate(-50%, -50%) scale(${s})`;
  document.documentElement.style.setProperty('--W', `${W}px`);
  table.stageW = W;
  $('#rotate-hint').style.display = vh > vw ? 'flex' : 'none';
}

// ---------- 存档 ----------
interface SaveState {
  handNo: number;
  dealer: number;
  scores: number[];
  prevWinner: number | null;
  streak: number;
  seed: number;
  stats: MatchStats;
}
const load = <T>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const store = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* 存储不可用时忽略 */
  }
};

let settings: Settings = load(SET_KEY, { music: true, sfx: true, speed: 1, noSkillChance: 0 });
let pool = new Set<string>(load<string[]>(POOL_KEY, IMPLEMENTED.map((s) => s.id)));

// ---------- 人类控制器 ----------
const table = new TableUI($('#table'));
const ai = new AIController(0);
let quitRequested = false;

class Human implements Controller {
  async selfAction(g: Engine, seat: number, opts: SelfOpt[]) {
    if (table.autoOn) return ai.selfAction(g, seat, opts);
    return table.selfAction(opts);
  }
  async discard(g: Engine, seat: number, banned: Set<number>) {
    if (table.autoOn) {
      await new Promise((r) => setTimeout(r, 300 * settings.speed));
      return ai.discard(g, seat, banned);
    }
    return table.discard(banned);
  }
  async respond(g: Engine, seat: number, tile: number, from: number, opts: ClaimOpt[]) {
    if (table.autoOn) return ai.respond(g, seat, tile, from, opts);
    return table.respond(tile, from, opts);
  }
  async ask(g: Engine, seat: number, q: Question): Promise<any> {
    if (table.autoOn) return ai.ask(g, seat, q);
    switch (q.type) {
      case 'pickDraw': {
        const v = await choiceModal(
          '三家围庄 · 庄家选牌',
          `<p>牌墙顶两张，选一张收入手牌：</p><div class="pick-row">${q.ids.map((id) => tileHTML(g.k(id), 'big')).join('')}</div>`,
          q.ids.map((id, i) => ({ v: String(i), label: `要第 ${i + 1} 张`, primary: i === 0 })),
        );
        return Number(v);
      }
      case 'wallIndex':
        return wallPicker(q.count);
      case 'dye': {
        const v = await choiceModal(
          '强行染色',
          `<div class="pick-row">${tileHTML(g.k(q.id), 'big')}<span class="arrow-big">→</span>${tileHTML(q.toKind, 'big dyed')}</div>`,
          [
            { v: '1', label: '染！', primary: true },
            { v: '0', label: '不染' },
          ],
        );
        return Number(v);
      }
      case 'redeal': {
        const hand = g.players[seat].hand.map((id) => tileHTML(g.k(id), 'mid')).join('');
        const v = await choiceModal('重新做人', `<p>要把整手牌洗回重发吗？</p><div class="pick-row wrap">${hand}</div>`, [
          { v: '0', label: '保留', primary: true },
          { v: '1', label: '重发！' },
        ]);
        return Number(v);
      }
      case 'swap':
        return table.pickSwap(q.max);
    }
  }
}
const human = new Human();

table.toggleAuto = () => {
  table.autoOn = !table.autoOn;
  fx.toast(table.autoOn ? '已托管：AI 代打' : '已取消托管');
  if (table.autoOn) {
    // 立即把正在等待的输入交给 AI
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
table.onSkillInfo = () => skillInfo(table.info.skill);
table.onWin = async (e, g) => {
  await winSequence(g, e.record);
};

async function openSettings() {
  settings = await settingsScreen(settings);
  store(SET_KEY, settings);
  applySettings();
}
function applySettings() {
  audio.setMusic(settings.music);
  audio.setSfx(settings.sfx);
  table.speed = settings.speed;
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
    stats: { wins: [0, 0, 0, 0], zimo: [0, 0, 0, 0], dealIn: [0, 0, 0, 0], best: null, skills: [] },
  };
}

function pickSkill(st: SaveState): SkillDef | null {
  const list = IMPLEMENTED.filter((s) => pool.has(s.id));
  if (!list.length) return null;
  // 避免同一轮重复
  const fresh = list.filter((s) => !st.stats.skills.includes(s.id));
  const from = fresh.length ? fresh : list;
  return from[Math.floor(Math.random() * from.length)];
}

async function playMatch(st: SaveState) {
  $('#table').classList.add('show');
  while (st.handNo < TOTAL_HANDS) {
    const saved = (st as any).currentSkill as string | undefined;
    const skill = saved !== undefined ? (saved ? skillById(saved) : null) : pickSkill(st);
    (st as any).currentSkill = skill ? skill.id : '';
    store(SAVE_KEY, st);
    const listForRoll = IMPLEMENTED.filter((s) => pool.has(s.id));
    if (skill) await lottery(listForRoll.length ? listForRoll : IMPLEMENTED, skill, st.handNo, TOTAL_HANDS);

    const g = new Engine({
      seed: st.seed + st.handNo * 7919,
      dealer: st.dealer,
      skill,
      controllers: [human, ai, ai, ai],
      view: table,
      prevWinner: st.prevWinner,
      handNo: st.handNo,
    });
    table.attach(g, { handNo: st.handNo, totalHands: TOTAL_HANDS, scores: st.scores, skill, streak: st.streak });
    if (skill) fx.toast(`本局技能：${skill.name}（点顶部可查看）`);
    const res = await g.run();
    if (quitRequested) return;

    // 统计
    for (let s = 0; s < 4; s++) st.scores[s] += res.deltas[s];
    for (const w of res.wins) {
      st.stats.wins[w.ctx.seat]++;
      if (w.ctx.selfDraw) st.stats.zimo[w.ctx.seat]++;
      else if (w.ctx.from !== null) st.stats.dealIn[w.ctx.from]++;
      if (!st.stats.best || w.breakdown.value > st.stats.best.value)
        st.stats.best = { seat: w.ctx.seat, value: w.breakdown.value, title: w.breakdown.title, skill: skill?.name || '无技能' };
    }
    if (skill) st.stats.skills.push(skill.id);
    // 庄家：庄家胡则连庄
    let nextDealer = st.dealer;
    if (res.dealerWon) st.streak++;
    else {
      nextDealer = (st.dealer + 1) % 4;
      st.streak = 0;
    }
    await handSummary(res, st.scores, st.handNo, TOTAL_HANDS, nextDealer, st.streak);
    st.dealer = nextDealer;
    st.prevWinner = res.firstWinner;
    st.handNo++;
    delete (st as any).currentSkill;
    store(SAVE_KEY, st);
  }
  $('#table').classList.remove('show');
  const v = await finalSettlement(st.scores, st.stats);
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
  if (v === 'again') return playMatch(newMatch());
}

async function home() {
  for (;;) {
    const save = load<SaveState | null>(SAVE_KEY, null);
    const v = await titleScreen(save ? `第 ${save.handNo + 1}/${TOTAL_HANDS} 局` : null);
    audio.init();
    if (settings.music) audio.startMusic();
    if (v === 'rules') await rulesScreen();
    else if (v === 'codex') {
      pool = await codexScreen(pool);
      store(POOL_KEY, [...pool]);
    } else if (v === 'settings') await openSettings();
    else if (v === 'continue' && save) {
      await playMatch(save);
    } else if (v === 'new') {
      await playMatch(newMatch());
    }
  }
}

// ---------- 启动 ----------
window.addEventListener('resize', fitStage);
fitStage();
applySettings();
// 首次触摸解锁音频
window.addEventListener(
  'pointerdown',
  () => {
    audio.init();
    if (settings.music) audio.startMusic();
  },
  { once: true },
);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) audio.ctx?.suspend();
  else audio.ctx?.resume();
});

// Android：返回键打开菜单而不是直接退出；锁横屏、全屏
(async () => {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    const { App } = await import('@capacitor/app');
    App.addListener('backButton', () => {
      const screens = document.querySelectorAll('#overlay .screen');
      const top = screens[screens.length - 1] as HTMLElement | undefined;
      if (top?.classList.contains('title')) App.exitApp();
      else if (top) (top.querySelector('[data-v=x], [data-v=resume]') as HTMLElement | null)?.click();
      else if ($('#table').classList.contains('show')) table.onMenu?.();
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
(window as any).__sm = { table, SEAT_LABEL };

home();
