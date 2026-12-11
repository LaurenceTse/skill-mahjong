// 牌桌：分区渲染（签名比对，只重绘变化的区域）+ 节奏导演 + 机器人节拍 + 玩家输入。
// 规则：出牌与吃碰杠胡不出文字，只靠唱牌语音、音效、座位匾 glow 与弃牌 catchup-glow。
import { AIController } from '../core/ai';
import type { Controller, Engine, GameEvent, Question, View } from '../core/engine';
import { canWin } from '../core/melds';
import type { SkillDef } from '../core/skills';
import { N_PLAY, sortIds, suitName } from '../core/tiles';
import type { ClaimOpt, Meld, SelfOpt } from '../core/types';
import { DUR } from '../design/tokens';
import { amt, esc, sleep } from './dom';
import { Layout, computeLayout } from './layout';
import { personaName, sound, vibrate, VoiceEvent } from './sound';

/** 不触发动作的事件：不用等语音 */
const SILENT = new Set<GameEvent['t']>(['turn', 'window', 'update', 'team', 'ting']);
import type { StageGeo } from './stage';
import { tileH, tileHTML, tileSrc } from './tiles';

export interface MatchInfo {
  handNo: number;
  totalHands: number;
  scores: number[];
  skill: SkillDef | null;
  streak: number;
  cast: (string | null)[]; // 座位 → 角色 id（0 号位为玩家）
}

const WIND = ['东', '南', '西', '北'];
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const PAN = [0, 0.3, 0, -0.3];

/** 节奏导演：所有表演等待都走这里，点按跳过当前一拍，长按快进 */
export class Director {
  speed = 1;
  ff = false;
  /** 四家都敲了：摸打提速 */
  rush = false;
  get pace() { return this.speed * (this.rush ? 0.55 : 1); }
  private cur: (() => void) | null = null;
  sleep(ms: number): Promise<void> {
    const t = ms * this.pace * (this.ff ? 0.25 : 1);
    if (t <= 0) return Promise.resolve();
    return new Promise((res) => {
      const done = () => {
        clearTimeout(timer);
        if (this.cur === done) this.cur = null;
        res();
      };
      const timer = setTimeout(done, t);
      this.cur = done;
    });
  }
  skip() {
    this.cur?.();
  }
}

/** 机器人：思考 600–1200ms 只放在出牌前；认领一律零延迟（等待由 400ms 固定窗口统一承担，不泄露信息） */
export class BotController implements Controller {
  private ai = new AIController(0);
  constructor(private dir: Director) {}
  selfAction(g: Engine, seat: number, opts: SelfOpt[]) {
    return this.ai.selfAction(g, seat, opts);
  }
  async discard(g: Engine, seat: number, banned: Set<number>) {
    await this.dir.sleep(rand(DUR['bot-think-min'], DUR['bot-think-max']));
    return this.ai.discard(g, seat, banned);
  }
  respond(g: Engine, seat: number, tile: number, from: number, opts: ClaimOpt[]) {
    return this.ai.respond(g, seat, tile, from, opts);
  }
  ask(g: Engine, seat: number, q: Question) {
    return this.ai.ask(g, seat, q);
  }
}

type Resolver<T> = (v: T) => void;
interface Btn { kind: 'chi' | 'peng' | 'gang' | 'hu' | 'skill' | 'pass' | 'qiao'; label: string; on: () => void; ring?: boolean; sub?: number[][]; prev?: number[][]; prevHTML?: string[]; hot?: number; pick?: (i: number) => void }

const callKind = (label: string): 'chi' | 'peng' | 'gang' | null =>
  label.includes('杠') ? 'gang' : label.includes('碰') ? 'peng' : label.includes('吃') ? 'chi' : null;

export class TableUI implements View {
  /** 出牌时托牌的指尖（美甲库提供）；返回 SVG 与牌在 viewBox 中的位置 */
  carryHand: ((w: number, h: number) => { svg: SVGSVGElement; tile: { x: number; w: number; bottom: number } }) | null = null;
  g!: Engine;
  info!: MatchInfo;
  L!: Layout;
  dir = new Director();
  autoOn = false;
  root: HTMLElement;
  private regions = new Map<string, HTMLElement>();
  private sigs = new Map<string, string>();
  private wall0 = 1;
  private lastDiscard: { seat: number; id: number } | null = null;
  private drawn: number | null = null;
  private selected: number | null = null;
  private banned = new Set<number>();
  /** 敲：各家敲牌时打出的那张（牌河里横放） */
  private qiaoAt = new Map<number, number>();
  private urgeTimer: number | null = null;
  private discardResolve: Resolver<number> | null = null;
  private selfResolve: Resolver<SelfOpt | null> | null = null;
  private selfOpts: SelfOpt[] | null = null;
  private pendingDiscard: number | null = null;
  private respondPending: { tile: number; from: number; opts: ClaimOpt[]; resolve: Resolver<ClaimOpt | null> } | null = null;
  private swapMode: { max: number; picked: Set<number>; resolve: Resolver<number[]> } | null = null;
  private claimTimer: number | null = null;
  private glowSeat: number | null = null;
  onWin?: (e: Extract<GameEvent, { t: 'win' }>, g: Engine) => Promise<void>;
  onMenu?: () => void;
  onSkillInfo?: () => void;
  toggleAuto?: () => void;
  onRiverRecord?: () => void;
  decorate?: (root: HTMLElement, L: Layout) => void; // 手部层等装饰挂载点

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = `<div class="fence"></div><div class="band"><div class="felt"></div></div>
      <div class="r-walls"></div><div class="r-rivers"></div><div class="r-compass"></div><div class="r-omelds"></div>
      <div class="r-plaques"></div><div class="r-hud"></div><div class="r-skillpanel"></div><div class="r-hand"></div>
      <div class="r-hands"></div><div class="r-ting"></div><div class="r-scrim"></div><div class="r-actions"></div><div class="r-fx"></div>`;
    for (const el of Array.from(root.children) as HTMLElement[]) {
      const c = [...el.classList].find((x) => x.startsWith('r-'));
      if (c) this.regions.set(c.slice(2), el);
    }
    this.bindInput();
  }

  setGeo(geo: StageGeo) {
    this.L = computeLayout(geo);
    const { band } = this.L;
    const b = this.root.querySelector('.band') as HTMLElement;
    Object.assign(b.style, { left: band.x + 'px', top: band.y + 'px', width: band.w + 'px', height: band.h + 'px' });
    this.sigs.clear();
    if (this.g) this.render();
    this.decorate?.(this.region('hands'), this.L);
  }

  attach(g: Engine, info: MatchInfo) {
    this.g = g;
    this.info = info;
    this.lastDiscard = null;
    this.drawn = this.selected = this.pendingDiscard = null;
    this.glowSeat = null;
    this.sigs.clear();
    sound.setCast(info.cast);
    this.render();
  }

  private region(k: string) {
    return this.regions.get(k)!;
  }
  /** 仅在签名变化时重绘区域 */
  private paint(k: string, sig: string, html: () => string) {
    if (this.sigs.get(k) === sig) return false;
    this.sigs.set(k, sig);
    this.region(k).innerHTML = html();
    return true;
  }

  seatName(s: number) {
    return s === 0 ? '你' : personaName(this.info?.cast[s] ?? null) || ['你', '下家', '对家', '上家'][s];
  }
  private seatGlyph(s: number) {
    if (s === 0) return '我';
    const n = this.seatName(s);
    return /^[A-Za-z]/.test(n) ? n[0].toUpperCase() : n[0];
  }

  // ================= 渲染 =================
  render() {
    if (!this.g || !this.L) return;
    this.renderHud();
    this.renderWalls();
    this.renderCompass();
    this.renderRivers();
    this.renderPlaques();
    this.renderOppMelds();
    this.renderHand();
    this.renderTing();
    this.renderSkillPanel();
  }

  private renderHud() {
    const { hud } = this.L;
    const sk = this.info.skill;
    const now = this.skillNow().tag;
    this.paint('hud', `${this.info.handNo}|${sk?.id}|${this.autoOn}|${this.L.W}|${now}|${this.sortByRank}`, () =>
      `<div class="round-pill" style="left:${hud.pillX}px;top:${hud.pillY}px;height:${hud.pillH}px">第 <b>${this.info.handNo + 1}</b> / ${this.info.totalHands} 局</div>
       <button class="skill-plaque ${sk ? '' : 'none'}" data-act="skill" style="top:${hud.plaqueY}px;height:${hud.plaqueH}px">${sk ? esc(sk.name) : '素局'}${now ? `<small class="sk-now">${esc(now)}</small>` : ''}</button>
       ${this.rankSortSkill() ? `<button class="hud-btn sort" data-act="sort" style="left:${hud.autoX - hud.btnW - 8}px;top:${hud.btnY}px;width:${hud.btnW}px;height:${hud.btnH}px">${this.sortByRank ? '按色' : '按点'}</button>` : ''}
       <button class="hud-btn ${this.autoOn ? 'on' : ''}" data-act="auto" style="left:${hud.autoX}px;top:${hud.btnY}px;width:${hud.btnW}px;height:${hud.btnH}px">托管</button>
       <button class="hud-btn menu" data-act="menu" style="left:${hud.menuX}px;top:${hud.btnY}px;width:${hud.btnW}px;height:${hud.btnH}px"><i></i><i></i><i></i></button>`);
  }

  private renderWalls() {
    const L = this.L, g = this.g;
    const f = Math.max(0, Math.min(1, g.wallLeft / this.wall0));
    const nTop = Math.round(L.wallTop.n * f), nSide = Math.round(L.wallSide.n * f);
    this.paint('walls', `${nTop}|${nSide}|${L.W}`, () => {
      const ws = L.wallSide;
      const top = Array.from({ length: nTop }, (_, i) => `<span style="left:${L.wallTop.x + i * (L.wall + 0.5)}px;top:${L.wallTop.y}px">${tileHTML(null, L.wall, '', '', 'back')}</span>`).join('');
      // 上下家牌墙：和对家同一款牌背，只是转 90°（不再用侧看的立体剖面）
      const tw = Math.max(8, ws.step - 0.5), th = tileH(tw, 'back');
      const side = (x: number, rot: number) =>
        Array.from({ length: nSide }, (_, i) => `<span class="ws" style="left:${x + (ws.w - th) / 2}px;top:${ws.y + i * ws.step}px;width:${th}px;height:${tw}px">${tileHTML(null, tw, '', `style="position:absolute;left:${(th - tw) / 2}px;top:${(tw - th) / 2}px;transform:rotate(${rot}deg)"`, 'back')}</span>`).join('');
      return `<div class="wall">${top}${side(ws.xL, 90)}${side(ws.xR, -90)}</div>`;
    });
  }

  private renderCompass() {
    const L = this.L, g = this.g;
    const cur = g.over ? -1 : g.current;
    const low = g.wallLeft <= 8;
    this.paint('compass', `${g.wallLeft}|${cur}|${g.dealer}|${g.dir}|${L.W}`, () => {
      // 方位盘：下=我，右=下家，上=对家，左=上家；写本局门风
      const pos = ['s', 'e', 'n', 'w'];
      const segs = [0, 1, 2, 3]
        .map((s) => `<i class="cw ${pos[s]} ${s === cur ? 'on' : ''}">${WIND[(s - g.dealer + 4) % 4]}</i>`)
        .join('');
      return `<div class="compass ${low ? 'low' : ''}" style="left:${L.compassAt.x}px;top:${L.compassAt.y}px;width:${L.compass}px;height:${L.compass}px">
        <div class="ring"></div>${segs}<div class="hub"><b>${g.wallLeft}</b><small>余牌</small></div></div>`;
    });
  }

  /** 弃牌河三档：34 → 全桌降到 28 → 旧行垫底（露 3px，最多 3 层）+N 计数 */
  /** 牌河自适应：牌多时先缩牌、加列，再让行与行压叠——每张牌至少露出上半张（看得出是什么牌），绝不整张盖住 */
  private riverFit() {
    const L = this.L, g = this.g;
    const base = L.river;
    const fitFor = (s: number, tw: number) => {
      const box = L.rivers[s];
      const n = g.players[s].discards.length + g.players[s].sealed.length;
      const th = tileH(tw);
      const per = Math.max(box.per, Math.floor((box.w + 1) / (tw + 1)));
      const R = Math.max(1, Math.ceil(n / per));
      const Hbox = box.hmax ?? (box.rows - 1) * Math.round(base * 0.86) + tileH(base);
      const natural = Math.round(tw * 0.86);
      const step = R > 1 ? Math.min(natural, Math.floor((Hbox - th) / (R - 1))) : natural;
      return { per, step, ok: R === 1 || step >= th * 0.5 };
    };
    // 牌宽只取几档（不逐像素缩），一局最多换几次尺寸，避免整桌河牌反复重新栅格化
    const minW = Math.max(18, Math.round(base * 0.6));
    const steps = [base, Math.round(base * 0.88), Math.round(base * 0.76), minW].filter((w, i, a) => w >= minW && a.indexOf(w) === i);
    let tw = steps[steps.length - 1];
    for (const w of steps) if ([0, 1, 2, 3].every((s) => fitFor(s, w).ok)) { tw = w; break; }
    return { tw, seats: [0, 1, 2, 3].map((s) => fitFor(s, tw)) };
  }
  /** 牌河：每家一块 <canvas>，只在那家的河变化时重画一次。
   *  以前每张牌是一个 <img>（矢量 SVG），牌越多，每帧的分层 / 栅格化成本越高（中后盘卡、耗电）；
   *  画成位图后，无论河里多少张，合成器只当它是一张贴图。 */
  private riverPos = new Map<number, { x: number; y: number; w: number; h: number }>();
  private riverHide = new Set<number>();
  private renderRivers() {
    const g = this.g, L = this.L;
    const fit = this.riverFit();
    const last = this.lastDiscard?.id ?? -1;
    const host = this.region('rivers');
    const k = Math.min(4, Math.max(1, (L.geo.scale || 1) * (window.devicePixelRatio || 1)));
    if (this.sigs.get('rivers-host') !== `${L.W}|${k}`) { this.sigs.set('rivers-host', `${L.W}|${k}`); host.innerHTML = ''; for (let s = 0; s < 4; s++) this.sigs.delete('river' + s); }
    for (let s = 0; s < 4; s++) {
      const p = g.players[s];
      const mineLast = p.discards.some((d) => d.id === last) || p.sealed.includes(last) ? last : -1;
      const hide = [...this.riverHide].filter((id) => p.discards.some((d) => d.id === id) || p.sealed.includes(id)).join('.');
      const sig = p.discards.map((d) => d.id + (d.flipped ? 'f' : '') + (g.kindOverride.has(d.id) ? 'd' + g.k(d.id) : '')).join(',') + '/' + p.sealed.join(',') + `|${mineLast}|${fit.tw}|${fit.seats[s].per}|${fit.seats[s].step}|${this.qiaoAt.get(s) ?? ''}|${hide}`;
      if (this.sigs.get('river' + s) === sig) continue;
      this.sigs.set('river' + s, sig);
      this.drawRiver(host, s, fit.tw, fit.seats[s].per, fit.seats[s].step, k, mineLast);
    }
  }
  private riverImgs = new Map<string, HTMLImageElement>();
  private riverImg(src: string, redraw: () => void) {
    let im = this.riverImgs.get(src);
    if (!im) {
      im = new Image();
      im.decoding = 'async';
      im.src = src;
      this.riverImgs.set(src, im);
    }
    if (!im.complete || !im.naturalWidth) { im.addEventListener('load', redraw, { once: true }); return null; }
    return im;
  }
  private drawRiver(host: HTMLElement, s: number, tw: number, per: number, rowStep: number, k: number, fresh: number) {
    const g = this.g, L = this.L, box = L.rivers[s], p = g.players[s];
    const items = [...p.discards.map((d) => ({ id: d.id, k: d.flipped ? null : g.k(d.id), sealed: false })), ...p.sealed.map((id) => ({ id, k: g.k(id), sealed: true }))];
    const gap = 1, th = tileH(tw);
    const qiaoId = this.qiaoAt.has(s) ? p.discards[this.qiaoAt.get(s)!]?.id : undefined;
    const R = Math.max(1, Math.ceil(items.length / per));
    const H = (R - 1) * rowStep + th;
    const xOf = (i: number, n: number) => (box.align === 'r' ? box.w - (n - i) * (tw + gap) : i * (tw + gap));
    let el = host.querySelector(`.river[data-river="${s}"]`) as HTMLElement | null;
    if (!el) {
      el = document.createElement('div');
      el.className = `river s${s}`;
      el.dataset.river = String(s);
      el.innerHTML = '<canvas></canvas>';
      host.appendChild(el);
    }
    el.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${H}px`;
    const cv = el.querySelector('canvas')!;
    const pw = Math.ceil((box.w + 4) * k), ph = Math.ceil((H + 6) * k);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    cv.style.cssText = `position:absolute;left:0;top:0;width:${box.w + 4}px;height:${H + 6}px`;
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    let pending = false;
    const redraw = () => { if (pending) return; pending = true; requestAnimationFrame(() => { this.sigs.delete('river' + s); this.renderRivers(); }); };
    for (const [id] of this.riverPos) if (items.every((it) => it.id !== id) && this.riverPosSeat.get(id) === s) { this.riverPos.delete(id); this.riverPosSeat.delete(id); }
    let freshAt: { x: number; y: number } | null = null;
    items.forEach((it, i) => {
      const r = Math.floor(i / per), c = i % per;
      const n = Math.min(per, items.length - r * per);
      const x = xOf(c, box.align === 'r' ? n : per), y = r * rowStep;
      this.riverPos.set(it.id, { x: box.x + x, y: box.y + y, w: tw, h: th });
      this.riverPosSeat.set(it.id, s);
      if (this.riverHide.has(it.id)) return;
      if (it.id === fresh) freshAt = { x, y };
      const im = this.riverImg(tileSrc(it.k, tw, it.k === null ? 'back' : 'face'), redraw);
      if (!im) return;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowOffsetY = 2 * k; ctx.shadowBlur = 1.5 * k;
      if (it.sealed) ctx.filter = 'saturate(.35) brightness(.9) hue-rotate(110deg)';
      ctx.drawImage(im, x, y, tw, th);
      ctx.restore();
      if (it.id === qiaoId) {
        // 敲：朱砂短杠 + 细框
        ctx.save();
        ctx.fillStyle = '#c23a2e'; ctx.shadowColor = 'rgba(194,58,46,.9)'; ctx.shadowBlur = 5 * k;
        ctx.fillRect(x + tw * 0.18, y - 3, tw * 0.64, 3);
        ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(194,58,46,.85)'; ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, tw - 1, th - 1);
        ctx.restore();
      }
    });
    // 刚打出的那张：单独一层光晕（只动 opacity，走合成器，不触发牌河重画）
    let glow = el.querySelector('.rv-fresh') as HTMLElement | null;
    if (freshAt) {
      const fa = freshAt as { x: number; y: number };
      if (!glow) { glow = document.createElement('i'); glow.className = 'rv-fresh'; el.appendChild(glow); }
      const key = `${fresh}`;
      glow.style.cssText = `left:${fa.x}px;top:${fa.y}px;width:${tw}px;height:${th}px`;
      if (glow.dataset.id !== key) { glow.dataset.id = key; glow.classList.remove('go'); void glow.offsetWidth; glow.classList.add('go'); }
    } else glow?.remove();
  }
  private riverPosSeat = new Map<number, number>();
  /** 牌河里某张牌的位置（舞台坐标）；不在河里返回 null */
  private riverRect(id: number) { return this.riverPos.get(id) ?? null; }

  private renderPlaques() {
    const g = this.g, L = this.L;
    const teams = g.mem.teams as (number | null)[] | undefined;
    const sig = [0, 1, 2, 3]
      .map((s) => {
        const p = g.players[s];
        return [this.info.scores[s] + g.deltas[s], g.current === s && !g.over, g.dealer, p.flowers.join('.'), p.flowersVoid, p.out, p.countdown?.left, p.countdown?.failed, p.role, teams?.[s], p.wins, g.mem.tree === s, g.mem['sealed' + s], p.qiao, this.glowSeat, p.melds.map((m) => m.from).join('.')].join(',');
      })
      .join('|') + this.info.cast.join(',') + L.W;
    this.paint('plaques', sig, () => [0, 1, 2, 3].map((s) => this.plaqueHTML(s)).join(''));
  }
  private plaqueHTML(s: number) {
    const g = this.g, L = this.L, p = g.players[s], box = L.plaques[s];
    const score = this.info.scores[s] + g.deltas[s];
    const teams = g.mem.teams as (number | null)[] | undefined;
    const chips: string[] = [];
    if (teams && teams[s] !== null && teams[s] !== undefined) chips.push(`<i class="chip team t${teams[s]}"></i>`);
    if (p.role) chips.push(`<i class="chip">${esc(p.role)}</i>`);
    if (p.countdown) chips.push(`<i class="chip ${p.countdown.failed ? 'dead' : 'hot'}">${{ huaxian: '花仙', duixian: '对仙', ranshi: '染师' }[p.countdown.type]}${p.countdown.failed ? '' : ' ' + p.countdown.left}</i>`);
    if (g.mem.tree === s) chips.push('<i class="chip">大树</i>');
    if (p.wins) chips.push(`<i class="chip">胡 ${p.wins}</i>`);
    // 包三口：承包人 / 被包者常驻小印；差一口成包时淡色预警
    const by = g.baoBy(s);
    if (by !== null) chips.push(`<i class="chip bao">${esc(this.seatGlyph(by))}包</i>`);
    for (const t of [0, 1, 2, 3]) if (t !== s && g.baoBy(t) === s) chips.push(`<i class="chip bao giver">包${esc(this.seatGlyph(t))}</i>`);
    const near = g.baoNear(s);
    if (near !== null) chips.push(`<i class="chip bao near">${esc(this.seatGlyph(near))}·2口</i>`);
    // 花牌逐张亮出（不只是数字）：小牌横排，最新一张在外侧
    const fw = L.pad ? 21 : 15;
    const flowers = p.flowers.length
      ? `<span class="fl ${p.flowersVoid ? 'void' : ''}">${p.flowers.map((id) => tileHTML(g.k(id), fw, '', '', 'face', 2)).join('')}</span>`
      : '';
    const on = g.current === s && !g.over;
    const style = box.align === 'r' ? `right:${L.W - box.x}px;top:${box.y}px` : `left:${box.x}px;top:${box.y}px`;
    return `<div class="plaque ${box.align} ${on ? 'on' : ''} ${p.qiao ? 'qiao' : ''} ${this.glowSeat === s ? 'glow' : ''} ${p.out ? 'out' : ''} ${L.pad ? 'pad' : ''}" data-seat="${s}" style="${style}">
      <div class="av"><span>${esc(this.seatGlyph(s))}</span><i>${WIND[(s - g.dealer + 4) % 4]}</i></div>
      <div class="pb"><div class="nm">${esc(this.seatName(s))}${s === g.dealer ? '<em>庄</em>' : ''}</div><div class="sc">${amt(score)}</div></div>
      ${p.qiao ? '<i class="qiao-seal"><b>敲</b></i>' : ''}${chips.length ? `<div class="chips">${chips.join('')}</div>` : ''}${flowers}</div>`;
  }

  /** 副露来源：小字标出是从谁那里吃碰杠来的 */
  private meldSrc(seat: number, m: Meld) {
    if (m.from === null || m.from === seat || m.type === 'agang') return '';
    return `<i class="msrc">${esc(this.seatGlyph(m.from))}</i>`;
  }
  private meldTiles(m: Meld, w: number, cls: string) {
    const g = this.g;
    return m.tiles
      .map((id, i) => {
        const down = (m.type === 'agang' && (i === 0 || i === 3)) || m.faceDown?.includes(id);
        return tileHTML(down ? null : g.k(id), w, `${cls} ${id === m.claimed ? 'claimed' : ''}`);
      })
      .join('');
  }
  private renderOppMelds() {
    const g = this.g, L = this.L;
    const sig = [1, 2, 3].map((s) => g.players[s].melds.map((m) => m.tiles.join('.') + m.type).join(';') + '/' + g.players[s].revealed.join('.')).join('|') + L.W;
    this.paint('omelds', sig, () =>
      [1, 2, 3]
        .map((s) => {
          const p = g.players[s], box = L.omeld[s];
          const melds = p.melds.map((m) => `<span class="om">${this.meldTiles(m, L.oppMeld, '')}${this.meldSrc(s, m)}</span>`).join('');
          const shown = p.revealed.filter((id) => p.hand.includes(id)).map((id) => tileHTML(g.k(id), L.oppMeld, 'shown')).join('');
          if (!melds && !shown) return '';
          const style = box.align === 'r' ? `right:${L.W - box.x}px;top:${box.y}px` : `left:${box.x}px;top:${box.y}px`;
          return `<div class="omeld ${box.align} s${s}" style="${style}">${melds}${shown ? `<span class="om">${shown}</span>` : ''}</div>`;
        })
        .join(''),
    );
  }

  /** 按点数理牌：三色同刻 / 三门归一 / 撞号生财 这类「跨花色看点数」的技能里提供切换 */
  sortByRank = localStorage.getItem('skill-mahjong-sort-v1') === 'rank';
  private rankSortSkill() { return ['iii-02', 'iii-04', 'iv-02'].includes(this.info?.skill?.id ?? ''); }
  private toggleSort() {
    this.sortByRank = !this.sortByRank;
    try { localStorage.setItem('skill-mahjong-sort-v1', this.sortByRank ? 'rank' : 'suit'); } catch { /* 无痕模式 */ }
    this.renderHud();
    this.tidyHand();
  }
  private handTiles() {
    const p = this.g.players[0], g = this.g;
    let ids = sortIds(p.hand);
    if (this.sortByRank && this.rankSortSkill()) {
      // 数牌按 点数 → 花色，字牌排在最后
      const key = (id: number) => { const k = g.k(id); return k < 27 ? (k % 9) * 3 + Math.floor(k / 9) : 100 + k; };
      ids = p.hand.slice().sort((a, b) => key(a) - key(b) || a - b);
    }
    // 同一种牌之间的先后沿用上次的摆放（handOrder），这样补进来的牌能落在指定的那一格，其余同种牌不动
    const pos = new Map(this.handOrder.map((x, i) => [x, i] as [number, number]));
    for (let i = 0; i < ids.length; ) {
      let j = i + 1;
      while (j < ids.length && g.k(ids[j]) === g.k(ids[i])) j++;
      if (j - i > 1) {
        const run = ids.slice(i, j).sort((a, b) => (pos.get(a) ?? 1e6 + a) - (pos.get(b) ?? 1e6 + b));
        ids.splice(i, j - i, ...run);
      }
      i = j;
    }
    const drawn = this.drawn !== null && ids.includes(this.drawn) && p.hand.length % 3 === 2 ? this.drawn : null;
    if (drawn !== null) ids = [...ids.filter((x) => x !== drawn), drawn];
    return { ids, drawn };
  }
  private handWidth() {
    const L = this.L, p = this.g.players[0];
    const n = p.hand.length + p.melds.reduce((a, m) => a + m.tiles.length * 0.77, 0) + 0.6;
    return Math.max(L.tileHandMin, Math.min(L.tileHandMax, Math.floor((L.W - 2 * L.handSide - 16 - p.melds.length * 8) / n)));
  }
  /** 出牌飞行期间冻结手牌：被打出的位置先空着，落桌后再整理 */
  private handFreeze = false;
  /** 上一次手牌的显示顺序（决定同种牌之间谁在前） */
  private handOrder: number[] = [];
  /** 手牌整理动画（FLIP）：记下旧位置 → 重画 → 每张牌从旧位置滑到新位置 */
  private tidyHand(ms = 220, arrive: number | null = null) {
    const old = new Map<string, number>();
    this.root.querySelectorAll<HTMLElement>('.myhand .ht').forEach((el) => old.set(el.dataset.id!, this.rectIn(el).x));
    this.handFreeze = false;
    this.renderHand();
    const dur = Math.round(ms * this.dir.pace);
    this.root.querySelectorAll<HTMLElement>('.myhand .ht').forEach((el) => {
      const was = old.get(el.dataset.id!);
      if (was === undefined) return;
      const dx = was - this.rectIn(el).x;
      if (Math.abs(dx) < 0.5) return;
      if (arrive !== null && el.dataset.id === String(arrive)) {
        // 新摸的牌：从其他牌的前面抬过去、落进空位（不从牌后面穿过）
        const lift = Math.round(this.rectIn(el).h * 0.16);
        el.style.zIndex = '3';
        const a = el.animate(
          [
            { transform: `translate(${dx}px, 0) scale(1)` },
            { transform: `translate(${dx * 0.85}px, ${-lift}px) scale(1.04)`, offset: 0.22 },
            { transform: `translate(${dx * 0.08}px, ${-lift}px) scale(1.04)`, offset: 0.78 },
            { transform: 'translate(0, 0) scale(1)' },
          ],
          { duration: Math.round(dur * 1.15), easing: 'cubic-bezier(.4,0,.25,1)' },
        );
        void a.finished.catch(() => {}).then(() => { el.style.zIndex = ''; });
        return;
      }
      // 轻推靠拢：起步柔、收尾稳，像手指把牌拢过去
      el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }], { duration: dur, easing: 'cubic-bezier(.33,0,.2,1)' });
    });
  }
  renderHand() {
    if (this.handFreeze) return;
    const g = this.g, L = this.L, p = g.players[0];
    const { ids, drawn } = this.handTiles();
    const tw = this.handWidth();
    const active = !!(this.discardResolve || this.selfResolve || this.swapMode);
    const sig = `${ids.join(',')}|${drawn}|${this.selected}|${[...this.banned].join(',')}|${active}|${this.swapMode ? [...this.swapMode.picked].join(',') : ''}|${p.melds.map((m) => m.tiles.join('.')).join(';')}|${p.revealed.join(',')}|${tw}|${L.W}|${[...g.kindOverride.keys()].filter((id) => p.hand.includes(id)).join(',')}`;
    this.handOrder = ids;
    this.paint('hand', sig, () => {
      const mw = Math.round(tw * 0.77);
      const tiles = ids
        .map((id) => {
          const cls = [
            'ht',
            id === drawn ? 'drawn' : '',
            id === this.selected ? 'sel' : '',
            active && this.banned.has(id) && this.discardResolve ? 'banned' : '',
            this.swapMode?.picked.has(id) ? 'picked' : '',
            p.revealed.includes(id) ? 'shown' : '',
          ].join(' ');
          return `<span class="${cls}" data-id="${id}">${tileHTML(g.k(id), tw)}</span>`;
        })
        .join('');
      const melds = p.melds.map((m) => `<span class="mm">${this.meldTiles(m, mw, '')}${this.meldSrc(0, m)}</span>`).join('');
      return `<div class="myhand ${active ? 'active' : ''} ${p.qiao && !g.over ? 'qlock' : ''}" style="bottom:${L.H - L.handBottom}px;--tw:${tw}px">
        <div class="hts">${tiles}</div>${melds ? `<div class="mms">${melds}</div>` : ''}</div>`;
    });
  }

  /** 听牌提示：选中一张时显示打掉它后的听张；13 张时显示当前听张。数字 = 场上未现张数 */
  /** 敲的方案：打掉哪张能听牌、听哪些、各剩几张（按剩余总数排序，最多 5 行） */
  private qiaoPlans() {
    const g = this.g, p = g.players[0];
    const vis = g.visibleCounts(0);
    const seen = new Set<number>();
    const plans: { id: number; waits: [number, number][]; left: number }[] = [];
    for (const id of p.hand) {
      const kd = g.k(id);
      if (seen.has(kd)) continue;
      seen.add(kd);
      const c = g.counts(p.hand.filter((x) => x !== id));
      const waits: [number, number][] = [];
      for (let k = 0; k < N_PLAY; k++) {
        if (c[k] >= 4) continue;
        c[k]++;
        if (canWin(c, g.need(0), g.cr, g.sevenPairsOk(0))) waits.push([k, Math.max(0, 4 - vis[k])]);
        c[k]--;
      }
      if (waits.length) plans.push({ id, waits: waits.slice(0, 6), left: waits.reduce((a, w) => a + w[1], 0) });
    }
    return plans.sort((a, b) => b.left - a.left).slice(0, 5);
  }
  private renderTing() {
    const g = this.g, L = this.L, p = g.players[0];
    let rest: number[] | null = null;
    if (p.hand.length % 3 === 2 && this.selected !== null && p.hand.includes(this.selected)) rest = p.hand.filter((x) => x !== this.selected);
    else if (p.hand.length % 3 === 1) rest = p.hand;
    let waits: number[][] = [];
    if (rest && !g.over && !p.out) {
      const c = g.counts(rest);
      const vis = g.visibleCounts(0);
      for (let k = 0; k < N_PLAY; k++) {
        c[k]++;
        if (canWin(c, g.need(0), g.cr, g.sevenPairsOk(0))) waits.push([k, Math.max(0, 4 - vis[k] - (this.selected !== null && g.k(this.selected) === k ? 1 : 0))]);
        c[k]--;
      }
    }
    if (waits.length > 6) waits = waits.slice(0, 6);
    const locked = p.qiao && !g.over && !p.out;
    this.paint('ting', JSON.stringify(waits) + L.W + locked, () => {
      if (!waits.length) return '';
      const w = L.pad ? 34 : 22;
      // 敲后：显示「敲 · 自动摸打」，提示已进入自动出牌（胡不胡仍由玩家决定）
      return `<div class="ting ${L.pad ? 'pad' : ''} ${locked ? 'locked' : ''}" style="right:${L.W - L.ting.x}px;top:${L.ting.y}px">${locked ? '<i class="tl-seal">敲</i><small class="tl-auto">自动摸打</small>' : '<b>听</b>'}${waits.map(([k, n]) => `<span>${tileHTML(k, w, '', '', 'face', 2)}<em>${n}</em></span>`).join('')}</div>`;
    });
  }

  /** 本局技能的「开局选定 / 本局状态」：tag 常驻在技能名牌上，lines 放进技能窗 */
  skillNow(): { tag: string; lines: string[] } {
    const g = this.g, sk = this.info?.skill;
    if (!g || !sk) return { tag: '', lines: [] };
    const tags: string[] = [], lines: string[] = [];
    const nm = (s: number) => this.seatName(s);
    if (g.mem.richSuit !== undefined) { tags.push(`${suitName(g.mem.richSuit)}`); lines.push(`本局暴富花色：${suitName(g.mem.richSuit)}。纯${suitName(g.mem.richSuit)}的每组面子 +2 花。`); }
    if (g.mem.luckyRank !== undefined) { tags.push(`${g.mem.luckyRank} 点`); lines.push(`本局幸运点数：${g.mem.luckyRank} 点。每张 ${g.mem.luckyRank} 点数牌 +1 花。`); }
    const teams = g.mem.teams as (number | null)[] | undefined;
    if (teams && teams[0] !== null && teams[0] !== undefined) {
      const ally = [1, 2, 3].find((t) => teams[t] === teams[0]);
      if (ally !== undefined) { tags.push(`盟友${nm(ally)}`); lines.push(`你的盟友：${nm(ally)}${g.players[0].role ? `；你是「${g.players[0].role}」` : ''}${g.players[ally].role ? `，${nm(ally)}是「${g.players[ally].role}」` : ''}。`); }
    }
    if (g.mem.tree !== undefined && g.mem.tree !== null) { tags.push(`大树${nm(g.mem.tree)}`); lines.push(`本局大树：${nm(g.mem.tree)}。`); }
    g.players.forEach((p, s) => {
      if (p.countdown?.type === 'ranshi' && p.countdown.suit !== undefined) { tags.push(`染${suitName(p.countdown.suit)}`); lines.push(`染师：${nm(s)}，染${suitName(p.countdown.suit)}${p.countdown.failed ? '（已失败）' : `，还剩 ${p.countdown.left} 次`}。`); }
      if (p.lockTarget !== null && p.lockTarget !== undefined) { if (s === 0) tags.push(`只胡${nm(p.lockTarget)}`); lines.push(`${nm(s)}只能荣和${p.lockTarget === 0 ? '你' : nm(p.lockTarget)}的牌。`); }
    });
    return { tag: tags.slice(0, 2).join(' · '), lines };
  }
  private renderSkillPanel() {
    const L = this.L, sk = this.info.skill;
    const now = this.skillNow().lines;
    this.paint('skillpanel', `${sk?.id}|${L.W}|${L.pad}|${now.join('/')}`, () => {
      if (!L.skillPanel || !sk) return '';
      return `<div class="skillpanel" data-act="skill" style="left:${L.skillPanel.x}px;bottom:${L.H - L.skillPanel.y}px;width:${L.skillPanel.w + 24}px"><small>本局技能</small><h4>${esc(sk.name)}</h4><p>${esc(sk.rule)}</p>${now.length ? `<p class="sk-now-lines">${now.map(esc).join('<br>')}</p>` : ''}</div>`;
    });
  }

  // ================= 动效 =================
  private rectIn(el: Element) {
    const r = el.getBoundingClientRect(), s = this.root.getBoundingClientRect();
    const k = s.width / this.L.W;
    return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
  }
  seatAnchor(seat: number) {
    const el = this.root.querySelector(`.plaque[data-seat="${seat}"]`);
    if (!el) return { x: this.L.cx, y: this.L.H / 2, w: 0, h: 0 };
    return this.rectIn(el);
  }
  /** 出牌飞行：从手牌 / 座位匾飞向弃牌河槽位 */
  private async flyDiscard(seat: number, id: number, from: { x: number; y: number; w: number } | null, onLift?: () => void) {
    const to = this.riverRect(id);
    if (!to) return;
    const src = from ?? (() => { const a = this.seatAnchor(seat); return { x: a.x + a.w / 2 - to.w / 2, y: a.y + a.h / 2 - to.h / 2, w: to.w }; })();
    const fly = document.createElement('div');
    fly.className = 'flyer';
    const riverFace = tileHTML(this.g.players[seat].discards.find((d) => d.id === id)?.flipped ? null : this.g.k(id), to.w);
    // 从自己手里拿起的牌：起手时和手牌一模一样（同尺寸同清晰度），送出途中才渐渐变成桌面牌的样子
    fly.innerHTML = from && seat === 0
      ? `<div class="fl-hand" style="width:${from.w}px;transform:scale(${to.w / from.w})">${tileHTML(this.g.k(id), from.w)}</div><div class="fl-river">${riverFace}</div>`
      : riverFace;
    fly.style.cssText = `left:${to.x}px;top:${to.y}px;width:${to.w}px`;
    const land = () => { this.riverHide.delete(id); this.renderRivers(); };
    this.region('fx').appendChild(fly);
    const sc = src.w / to.w;
    if (seat === 0 && from && this.carryHand) {
      await this.carryDiscard(fly, to, src, sc, onLift);
      land();
      fly.remove();
      return;
    }
    if (onLift) window.setTimeout(onLift, 80 * this.dir.pace);
    this.morphFlyer(fly, DUR['dur-discard'] * this.dir.pace);
    const anim = fly.animate(
      [
        { transform: `translate(${src.x - to.x}px, ${src.y - to.y}px) scale(${sc})`, opacity: seat === 0 ? 1 : 0.2 },
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
      ],
      { duration: DUR['dur-discard'] * this.dir.pace, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' },
    );
    await anim.finished.catch(() => {});
    land();
    fly.remove();
  }
  /** 手牌样 → 桌面牌样：拿起时不变，送出途中（约 30%–75%）交叉淡化，只动 opacity */
  private morphFlyer(fly: HTMLElement, dur: number) {
    const h = fly.querySelector<HTMLElement>('.fl-hand'), r = fly.querySelector<HTMLElement>('.fl-river');
    if (!h || !r) return;
    const o = { duration: dur, easing: 'linear', fill: 'forwards' as FillMode };
    h.animate([{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.75 }, { opacity: 0 }], o);
    r.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.75 }, { opacity: 1 }], o);
  }
  /** 自己出牌：指尖从下方伸入扣住牌下沿 → 托着沿弧线送到牌河 → 落下、手指收回（美甲朝向玩家） */
  private async carryDiscard(fly: HTMLElement, to: { x: number; y: number; w: number; h: number }, src: { x: number; y: number; w: number }, sc: number, onLift?: () => void) {
    const tw = to.w, th = to.h;
    const { svg, tile } = this.carryHand!(1, 1);
    const k = tw / tile.w; // viewBox → 牌河牌像素
    const vbH = 230, vbW = 300;
    const top = tile.bottom - tile.w * (th / tw);
    svg.setAttribute('width', String(vbW * k));
    svg.setAttribute('height', String(vbH * k));
    svg.classList.add('carry');
    svg.style.cssText = `position:absolute;left:${-tile.x * k}px;top:${-top * k}px;overflow:visible;pointer-events:none;transform-origin:${(tile.x + tile.w / 2) * k}px ${tile.bottom * k}px`;
    fly.style.overflow = 'visible';
    fly.appendChild(svg);
    const sp = this.dir.pace;
    const dx = src.x - to.x, dy = src.y - to.y;
    // 1) 手指伸入、扣住（牌在手牌位置，轻微抬起）
    const reach = svg.animate([{ transform: `translateY(${70 * k}px)`, opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], { duration: 170 * sp, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
    fly.style.transform = `translate(${dx}px, ${dy}px) scale(${sc})`;
    await reach.finished.catch(() => {});
    // 牌一离开手牌那一排，空位就开始合拢——和送牌同时进行
    if (onLift) window.setTimeout(onLift, 90 * sp);
    // 2) 托起 → 弧线送出（先抬后落，略带倾斜）
    const mx = dx * 0.45, my = Math.min(dy, 0) * 0.55 - 26;
    this.morphFlyer(fly, 460 * sp);
    const travel = fly.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${sc}) rotate(0deg)` },
        { transform: `translate(${dx}px, ${dy - 14}px) scale(${sc * 1.02}) rotate(-2deg)`, offset: 0.16 },
        { transform: `translate(${mx}px, ${my}px) scale(${(sc + 1) / 2}) rotate(${dx > 0 ? -4 : 4}deg)`, offset: 0.62 },
        { transform: 'translate(0, -6px) scale(1.02) rotate(0deg)', offset: 0.9 },
        { transform: 'translate(0, 0) scale(1) rotate(0deg)' },
      ],
      { duration: 460 * sp, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'forwards' },
    );
    await travel.finished.catch(() => {});
    fly.style.transform = '';
    sound.sfx('clack', { pan: 0, intensity: 0.7 });
    // 3) 放下：指尖略压一下再收回，牌留在河里
    const release = svg.animate(
      [{ transform: 'translateY(0)', opacity: 1 }, { transform: `translateY(${4 * k}px)`, opacity: 1, offset: 0.25 }, { transform: `translateY(${60 * k}px)`, opacity: 0 }],
      { duration: 240 * sp, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' },
    );
    await release.finished.catch(() => {});
    travel.cancel();
  }
  /** 敲：朱漆印从空中压下、桌面一震，随后收进座位匾成为常驻印记 */
  private async qiaoFx(seat: number) {
    const a = this.seatAnchor(seat);
    const L = this.L;
    const size = L.pad ? 120 : 84;
    const cx = seat === 0 ? L.cx : a.x + a.w / 2;
    const cy = seat === 0 ? L.H * 0.56 : seat === 2 ? a.y + a.h + size * 0.75 : a.y + a.h / 2 + size * 0.2;
    const x = Math.max(size / 2 + 6, Math.min(L.W - size / 2 - 6, seat === 1 ? cx - size * 0.9 : seat === 3 ? cx + size * 0.9 : cx));
    const el = document.createElement('div');
    el.className = 'qiao-fx';
    el.style.cssText = `left:${x - size / 2}px;top:${cy - size / 2}px;width:${size}px;height:${size}px`;
    el.innerHTML = '<i class="qf-ring"></i><div class="qf-seal"><b>敲</b></div>';
    this.region('fx').appendChild(el);
    const sp = this.dir.pace;
    const seal = el.querySelector('.qf-seal') as HTMLElement;
    const drop = seal.animate(
      [
        { transform: 'perspective(500px) translateZ(260px) rotateX(48deg) rotateZ(-14deg)', opacity: 0 },
        { transform: 'perspective(500px) translateZ(120px) rotateX(30deg) rotateZ(-8deg)', opacity: 1, offset: 0.55 },
        { transform: 'perspective(500px) translateZ(0) rotateX(0) rotateZ(-4deg)', opacity: 1 },
      ],
      { duration: 300 * sp, easing: 'cubic-bezier(.6,0,.9,.3)', fill: 'forwards' },
    );
    await drop.finished.catch(() => {});
    sound.sfx('stamp');
    setTimeout(() => sound.sfx('clack', { intensity: 0.9 }), 110 * sp);
    vibrate([18, 60, 18]);
    el.classList.add('hit');
    this.root.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(0,3px)' }, { transform: 'translate(0,-1px)' }, { transform: 'translate(0,0)' }], { duration: 180 });
    await this.dir.sleep(520);
    const b = this.seatAnchor(seat);
    const tx = (seat === 0 || seat === 1 || seat === 2 ? b.x + 8 : b.x + b.w - 8) - (x);
    const ty = b.y + 4 - cy;
    const fly = seal.animate(
      [{ transform: 'translate(0,0) rotateZ(-4deg) scale(1)', opacity: 1 }, { transform: `translate(${tx}px, ${ty}px) rotateZ(-4deg) scale(.22)`, opacity: 0.2 }],
      { duration: 380 * sp, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' },
    );
    await fly.finished.catch(() => {});
    el.remove();
  }
  /** 胡牌亮相：那张胡的牌在原处弹起放光（光芒、冲击环、金屑）+ 闪白 + 震屏 + 音效与喊声，再进结算 */
  private async huMoment(rec: { ctx: { seat: number; tile: number; selfDraw: boolean; from: number | null }; breakdown: { value: number } }) {
    const g = this.g, L = this.L;
    const { seat, tile, selfDraw } = rec.ctx;
    const from = !selfDraw && rec.ctx.from !== null && rec.ctx.from !== seat ? rec.ctx.from : null;
    // 渲染前先找到那张牌的位置（点炮的牌即将被从河里拿走）
    const pickHand = this.root.querySelector(`.myhand .ht[data-id="${tile}"]`);
    const inRiver = this.riverRect(tile);
    let at: { x: number; y: number; w: number; h: number };
    if (inRiver) at = { ...inRiver };
    else if (pickHand) at = this.rectIn(pickHand);
    else {
      const a = this.seatAnchor(seat);
      const w = L.river;
      at = { x: a.x + a.w / 2 - w / 2, y: a.y + a.h / 2 - tileH(w) / 2, w, h: tileH(w) };
    }
    this.render();
    const tw = Math.round(Math.max(at.w, 30) * 1.15);
    const cx = Math.max(tw * 1.4, Math.min(L.W - tw * 1.4, at.x + at.w / 2));
    const cy = Math.max(tileH(tw) * 1.3, Math.min(L.H - tileH(tw) * 1.1, at.y + at.h / 2));
    const fx = document.createElement('div');
    fx.className = `hu-fx ${selfDraw ? 'zimo' : 'ron'}`;
    fx.style.cssText = `left:${cx}px;top:${cy}px`;
    const sparks = Array.from({ length: 14 }, (_, i) => `<i class="hs" style="--a:${(i * 360) / 14 + (i % 2) * 9}deg;--d:${60 + (i % 3) * 26}px"></i>`).join('');
    fx.innerHTML = `<i class="hf-rays"></i><i class="hf-ring"></i><i class="hf-ring r2"></i>${sparks}<div class="hf-tile">${tileHTML(g.k(tile), tw)}</div>`;
    const flash = document.createElement('div');
    flash.className = 'hu-flash';
    // 顿帧：先静一拍
    await this.dir.sleep(DUR['hitstop-hu'] ?? 180);
    this.region('fx').appendChild(fx);
    this.region('fx').appendChild(flash);
    sound.sfx(selfDraw ? 'zimo' : 'hu');
    void sound.say(seat, selfDraw ? 'zimo' : 'hu', undefined, { target: from ?? undefined });
    vibrate(selfDraw ? [30, 40, 60] : [50, 30, 30]);
    this.root.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-3px,2px)' }, { transform: 'translate(3px,-2px)' }, { transform: 'translate(-1px,1px)' }, { transform: 'translate(0,0)' }], { duration: 260 });
    this.glowSeat = seat;
    this.pulseSeat(seat, 1800);
    this.render();
    if (from !== null) this.root.querySelector(`.plaque[data-seat="${from}"]`)?.classList.add('dealt');
    await this.dir.sleep(1500);
    fx.classList.add('out');
    await this.dir.sleep(260);
    fx.remove();
    flash.remove();
    this.glowSeat = null;
  }
  /** 人类长考：8 秒后由 AI 催一下（音频层自带节流） */
  private armUrge() {
    this.disarmUrge();
    if (this.autoOn) return;
    const t0 = performance.now();
    this.urgeTimer = window.setInterval(() => {
      if (performance.now() - t0 > 8000) void sound.urge();
    }, 2000);
  }
  private disarmUrge() {
    if (this.urgeTimer !== null) clearInterval(this.urgeTimer);
    this.urgeTimer = null;
  }
  private pulseSeat(seat: number, ms: number) {
    this.glowSeat = seat;
    this.renderPlaques();
    setTimeout(() => {
      if (this.glowSeat === seat) {
        this.glowSeat = null;
        this.renderPlaques();
      }
    }, ms);
  }
  /** 技能 / 流局等事件匾（只写名称） */
  private async burst(text: string, tone = 'gold', ms = 1100) {
    const el = document.createElement('div');
    el.className = `burst ${tone}`;
    el.innerHTML = `<span>${esc(text)}</span>`;
    this.region('fx').appendChild(el);
    await this.dir.sleep(ms);
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }
  private async dice(d: [number, number], ok: boolean) {
    const el = document.createElement('div');
    el.className = 'dice';
    const face = (n: number) => `<i class="die">${Array.from({ length: n }, () => '<b></b>').join('')}</i>`;
    el.innerHTML = face(1 + Math.floor(Math.random() * 6)) + face(1 + Math.floor(Math.random() * 6));
    this.region('fx').appendChild(el);
    sound.sfx('dice');
    for (let i = 0; i < 6; i++) {
      await this.dir.sleep(80);
      el.innerHTML = face(1 + Math.floor(Math.random() * 6)) + face(1 + Math.floor(Math.random() * 6));
    }
    el.innerHTML = face(d[0]) + face(d[1]);
    el.classList.add(ok ? 'ok' : 'fail');
    if (!ok) sound.sfx('fail');
    await this.dir.sleep(DUR.beat * 2);
    el.remove();
  }

  // ================= View：事件节奏 =================

  async emit(e: GameEvent) {
    const g = this.g;
    const T = (ms: number) => this.dir.sleep(ms);
    // 四家都敲了：全局提速，只留唱牌和吃碰杠胡
    const rush = !g.over && e.t !== 'win' && e.t !== 'exhaust' && g.activeSeats().length > 1 && g.activeSeats().every((s) => g.players[s].qiao);
    if (rush !== this.dir.rush) { this.dir.rush = rush; sound.quiet = rush; }
    // 语音与动作同步：上一句说完，才进行下一个动作
    if (!SILENT.has(e.t)) await sound.settle(rush ? 1500 : 4000);
    switch (e.t) {
      case 'deal':
        this.qiaoAt.clear();
        this.dir.rush = false; sound.quiet = false;
        this.wall0 = Math.max(1, g.wallLeft);
        this.render();
        sound.sfx('shuffle');
        await T(500);
        break;
      case 'turn':
        this.renderPlaques();
        this.renderCompass();
        break;
      case 'draw':
        if (e.seat === 0) {
          this.drawn = e.id;
          sound.sfx('draw');
        }
        this.render();
        if (e.public && e.seat !== 0) {
          const a = this.seatAnchor(e.seat);
          const el = document.createElement('div');
          el.className = 'peek';
          el.style.cssText = `left:${a.x + a.w / 2 - 17}px;top:${a.y + a.h + 4}px`;
          el.innerHTML = tileHTML(g.k(e.id), 34);
          this.region('fx').appendChild(el);
          await T(600);
          el.remove();
        }
        break;
      case 'flower':
        this.render();
        sound.sfx('flower', { pan: PAN[e.seat] });
        sound.say(e.seat, 'flower', g.k(e.id));
        await T(380);
        break;
      case 'discard': {
        const handEl = e.seat === 0 ? this.root.querySelector(`.myhand .ht[data-id="${e.id}"]`) : null;
        const from = handEl ? this.rectIn(handEl) : null;
        this.lastDiscard = { seat: e.seat, id: e.id };
        let arrive: number | null = null;
        if (e.seat === 0) {
          // 新摸的那张要补进空位：在显示顺序里把它放到被打出那张的位置，同种牌里它就排在离空位最近的一格
          if (handEl && this.drawn !== null && this.drawn !== e.id) {
            arrive = this.drawn;
            const o = this.handOrder.filter((x) => x !== arrive);
            const gi = o.indexOf(e.id);
            if (gi >= 0) { o[gi] = arrive; this.handOrder = o; }
          }
          this.drawn = null;
          this.selected = null;
        }
        sound.say(e.seat, 'discard', g.k(e.id));
        this.riverHide.add(e.id); // 飞到之前河里先空着
        // 自己出牌：手牌先不重排，拿走的那张留出空位；牌落到桌上后再整理
        if (handEl) { this.handFreeze = true; (handEl as HTMLElement).style.visibility = 'hidden'; }
        this.render();
        sound.sfx('discard', { pan: PAN[e.seat] });
        // 物理上：牌被拿起离开那一排时，左右的牌就开始靠拢补位，同时这张牌在往桌上送——两件事并行
        const lift = () => { if (this.handFreeze) this.tidyHand(380, arrive); };
        try { await this.flyDiscard(e.seat, e.id, from, handEl ? lift : undefined); }
        finally { lift(); }
        break;
      }
      case 'window':
        // 无论有无人可认领，只要玩家不在可操作名单里，固定等 400ms，不泄露信息
        if (!e.seats.includes(0) || this.autoOn) await T(DUR['claim-pass']);
        break;
      case 'call': {
        if (e.from !== null && this.lastDiscard && e.meld.claimed === this.lastDiscard.id) this.lastDiscard = null;
        if (e.seat === 0) this.drawn = null;
        this.render();
        const k = callKind(e.label);
        vibrate(k === 'gang' ? 40 : 25);
        sound.sfx(k ?? 'skill', { pan: PAN[e.seat] });
        sound.say(e.seat, (k ?? 'gang') as VoiceEvent, undefined, { target: e.from ?? undefined });
        if (k) sound.react(k, { initiator: e.seat, target: e.from !== null && e.from !== e.seat ? e.from : undefined });
        this.pulseSeat(e.seat, 1200);
        if (!k) this.burst(e.label, 'jade');
        await T(k === 'gang' ? DUR['dur-gang'] : k === 'peng' ? DUR['dur-peng'] : DUR['dur-chi']);
        break;
      }
      case 'dice':
        await this.dice(e.dice, e.ok);
        break;
      case 'seal':
        this.render();
        sound.sfx('stamp');
        this.pulseSeat(e.seat, 900);
        await T(700);
        break;
      case 'announce':
        sound.sfx('skill');
        if (e.seat !== null) {
          this.pulseSeat(e.seat, 1200);
          void sound.react('bigSkill', { initiator: e.seat });
        }
        await this.burst(e.text, e.tone ?? 'gold');
        break;
      case 'cancel': {
        this.render();
        sound.sfx('cancel');
        sound.say(e.seat, 'cancel');
        sound.react('cancel', { initiator: e.seat, target: e.winner });
        this.pulseSeat(e.seat, 1400);
        await this.burst(e.skill, 'red', DUR['dur-cancel'] + 400);
        break;
      }
      case 'betray':
        sound.say(e.seat, 'betray');
        this.pulseSeat(e.seat, 1200);
        this.render();
        await this.burst('背刺', 'red');
        break;
      case 'bao':
        this.render();
        sound.sfx('stamp');
        vibrate(30);
        this.pulseSeat(e.by, 1400);
        void sound.react('bao', { initiator: e.seat, target: e.by });
        await this.burst('包三口', 'red', 1300);
        break;
      case 'team':
        this.render();
        break;
      case 'ting':
        this.render();
        break;
      case 'qiao':
        this.qiaoAt.set(e.seat, this.g.players[e.seat].discards.length);
        sound.say(e.seat, 'qiao');
        sound.react('qiao', { initiator: e.seat });
        this.pulseSeat(e.seat, 1400);
        await this.qiaoFx(e.seat);
        this.render();
        break;
      case 'snatch': {
        const loser = e.losers[Math.floor(Math.random() * e.losers.length)];
        sound.react('snatch', { initiator: e.seat, target: loser });
        break;
      }
      case 'exit':
      case 'rascal':
      case 'flip':
      case 'reveal':
      case 'dye':
        this.render();
        if (e.t !== 'exit' && e.t !== 'rascal') sound.sfx('reveal');
        await T(450);
        break;
      case 'win':
        await this.huMoment(e.record);
        if (this.onWin) await this.onWin(e, g);
        this.sigs.clear();
        this.render();
        break;
      case 'exhaust':
        this.render();
        await this.burst('流局', 'jade', 1400);
        break;
      case 'update':
        this.render();
        break;
    }
    sound.music(g.wallLeft < 16 ? 'tense' : 'table');
  }

  // ================= 输入 =================
  private bindInput() {
    let pressT = 0, timer: number | null = null, startY = 0, startId: number | null = null;
    this.root.addEventListener('pointerdown', (ev) => {
      const t = ev.target as HTMLElement;
      const ht = t.closest('.myhand .ht') as HTMLElement | null;
      if (ht) {
        startY = ev.clientY;
        startId = Number(ht.dataset.id);
        return;
      }
      if (t.closest('button,[data-act],.actions,.river,.sheet')) return;
      pressT = performance.now();
      timer = window.setTimeout(() => (this.dir.ff = true), 350);
    });
    const end = (ev: PointerEvent) => {
      if (startId !== null) {
        const id = startId;
        startId = null;
        // 上滑直接出牌
        if (startY - ev.clientY > 30 * (this.root.getBoundingClientRect().height / this.L.H)) this.tryDiscard(id, true);
        return;
      }
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
        if (this.dir.ff) this.dir.ff = false;
        else if (performance.now() - pressT < 350) this.dir.skip();
      }
    };
    this.root.addEventListener('pointerup', end);
    this.root.addEventListener('pointercancel', () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      this.dir.ff = false;
      startId = null;
    });
    this.root.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement;
      const act = t.closest('[data-act]') as HTMLElement | null;
      if (act) {
        sound.sfx('tap');
        const a = act.dataset.act;
        if (a === 'menu') this.onMenu?.();
        else if (a === 'skill') this.onSkillInfo?.();
        else if (a === 'auto') this.toggleAuto?.();
        else if (a === 'sort') this.toggleSort();
        return;
      }
      if (t.closest('.river')) {
        this.onRiverRecord?.();
        return;
      }
      const ht = t.closest('.myhand .ht') as HTMLElement | null;
      if (ht) this.tapTile(Number(ht.dataset.id));
    });
  }

  private tapTile(id: number) {
    if (this.swapMode) {
      const sm = this.swapMode;
      if (sm.picked.has(id)) sm.picked.delete(id);
      else if (sm.picked.size < sm.max) sm.picked.add(id);
      sound.sfx('select');
      this.renderHand();
      this.showSwapBar();
      return;
    }
    if (!this.discardResolve && !this.selfResolve) return;
    if (this.selected === id) this.tryDiscard(id, false);
    else {
      this.selected = id;
      sound.sfx('select');
      this.renderHand();
      this.renderTing();
    }
  }
  private tryDiscard(id: number, swipe: boolean) {
    if (!this.discardResolve && !this.selfResolve) return;
    if (this.discardResolve && this.banned.has(id)) {
      sound.sfx('fail');
      const el = this.root.querySelector(`.myhand .ht[data-id="${id}"]`);
      el?.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }], { duration: 220 });
      return;
    }
    if (swipe) this.selected = id;
    this.confirmDiscard(id);
  }
  private confirmDiscard(id: number) {
    if (this.selfResolve) {
      const r = this.selfResolve;
      this.selfResolve = null;
      this.selfOpts = null;
      this.pendingDiscard = id;
      this.clearActions();
      r(null);
      return;
    }
    if (this.discardResolve) {
      const r = this.discardResolve;
      this.discardResolve = null;
      this.banned = new Set();
      this.disarmUrge();
      sound.humanDeciding = false;
      r(id);
    }
  }

  clearActions() {
    this.disarmUrge();
    if (this.claimTimer !== null) clearTimeout(this.claimTimer);
    this.claimTimer = null;
    this.region('actions').innerHTML = '';
    this.region('scrim').innerHTML = '';
    sound.humanDeciding = false;
  }

  /** ActionBar：右对齐到安全边，纵向居中于 y 130–230；「过」永远最右 */
  private setActions(btns: Btn[], scrim: boolean, timeoutMs = 0, onTimeout?: () => void) {
    const L = this.L;
    const bar = this.region('actions');
    bar.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = `actions ${L.pad ? 'pad' : ''}`;
    wrap.style.cssText = `right:${L.W - L.actions.right}px;top:${L.actions.cy}px`;
    const order = [...btns.filter((b) => b.kind !== 'pass' && b.kind !== 'hu'), ...btns.filter((b) => b.kind === 'hu'), ...btns.filter((b) => b.kind === 'pass')];
    for (const b of order) {
      const el = document.createElement('button');
      el.className = `act ${b.kind} ${b.ring ? 'ring' : ''}`;
      el.innerHTML = b.kind === 'hu' ? `<svg class="rim" viewBox="0 0 120 120"><circle cx="60" cy="60" r="56"/></svg><span>${esc(b.label)}</span>` : `<span>${esc(b.label)}</span>`;
      // 预览：吃 / 碰 / 杠之后桌面上那一组牌，多种吃法各一行，可直接点选
      if (b.prev?.length || b.prevHTML?.length) {
        const pw = L.pad ? 30 : 21;
        const pv = document.createElement('span');
        pv.className = `act-prev ${b.prevHTML ? 'rich' : ''}`;
        pv.innerHTML = b.prevHTML ? b.prevHTML.map((h, i) => `<i class="ap" data-i="${i}">${h}</i>`).join('') : (b.prev ?? []).map((ks, i) => `<i class="ap" data-i="${i}">${ks.map((k, j) => tileHTML(k, pw, k === b.hot && j === ks.indexOf(b.hot!) ? 'hot' : '', '', 'face', 2)).join('')}</i>`).join('');
        pv.addEventListener('click', (ev) => {
          const i = (ev.target as HTMLElement).closest('.ap') as HTMLElement | null;
          if (!i) return;
          ev.stopPropagation();
          sound.sfx('tap');
          el.classList.add('pressed');
          if (b.pick) b.pick(Number(i.dataset.i));
          else b.on();
        });
        el.appendChild(pv);
      }
      if (b.ring && timeoutMs) el.style.setProperty('--ring', timeoutMs + 'ms');
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        sound.sfx(b.kind === 'pass' ? 'pass' : 'tap');
        if (b.kind !== 'pass') {
          el.classList.add('pressed');
          const r = el.getBoundingClientRect();
          void r;
        }
        if (b.sub && b.sub.length > 1 && !b.prev) return this.showSubChoices(el, b);
        b.on();
      });
      wrap.appendChild(el);
    }
    bar.appendChild(wrap);
    if (scrim) this.region('scrim').innerHTML = '<div class="scrim"></div>';
    if (timeoutMs && onTimeout) this.claimTimer = window.setTimeout(onTimeout, timeoutMs);
  }
  /** 多种吃法 / 杠法：二级浮层只显示牌 */
  private showSubChoices(anchor: HTMLElement, b: Btn) {
    const old = this.region('actions').querySelector('.subpick');
    old?.remove();
    const pop = document.createElement('div');
    pop.className = 'subpick';
    const w = this.L.pad ? 40 : 30;
    pop.innerHTML = b.sub!.map((ks, i) => `<button data-i="${i}">${ks.map((k) => tileHTML(k, w, '', '', 'face', 2)).join('')}</button>`).join('');
    pop.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const i = (ev.target as HTMLElement).closest('button')?.dataset.i;
      if (i === undefined) return;
      sound.sfx('tap');
      (b as any).pick(Number(i));
    });
    const a = this.rectIn(anchor);
    pop.style.cssText = `right:${this.L.W - a.x - a.w}px;top:${a.y - 8}px`;
    this.region('actions').appendChild(pop);
  }

  // ================= 人类控制器接口 =================
  selfAction(opts: SelfOpt[]): Promise<SelfOpt | null> {
    return new Promise((resolve) => {
      const done = (v: SelfOpt | null) => {
        this.selfResolve = null;
        this.selfOpts = null;
        this.clearActions();
        resolve(v);
        this.renderHand();
      };
      this.selfResolve = resolve;
      this.selfOpts = opts;
      const btns: Btn[] = [];
      const zimo = opts.find((o) => o.type === 'zimo');
      if (zimo) btns.push({ kind: 'hu', label: '胡', on: () => done(zimo) });
      const qiao = opts.find((o) => o.type === 'qiao');
      if (qiao) {
        // 敲一步到位：每行 = 打哪张 → 胡哪几张（右下角是场上还剩几张），点一行即敲并打出那张
        const plans = this.qiaoPlans();
        const pw = this.L.pad ? 30 : 21;
        const go = (id: number | null) => {
          if (id !== null) this.pendingDiscard = id;
          done(qiao);
        };
        btns.push({
          kind: 'qiao', label: '敲', on: () => go(plans.length === 1 ? plans[0].id : null),
          prevHTML: plans.map((pl) => `<b class="ql">打</b>${tileHTML(this.g.k(pl.id), pw, 'out', '', 'face', 2)}<b class="ql">胡</b>${pl.waits.map(([k, n]) => `<span class="qw">${tileHTML(k, pw, '', '', 'face', 2)}<em>${n}</em></span>`).join('')}`),
          pick: (i) => go(plans[i].id),
        });
      }
      const gangs = opts.filter((o) => o.type === 'angang' || o.type === 'bgang');
      if (gangs.length) {
        const ks = gangs.map((o) => { const k = o.type === 'angang' ? o.kind : this.g.k((o as any).id); return [k, k, k, k]; });
        btns.push({ kind: 'gang', label: '杠', on: () => done(gangs[0]), prev: ks, pick: (i) => done(gangs[i]) });
      }
      for (const o of opts) {
        if (o.type !== 'declare') continue;
        const label = o.what === 'duixian' ? '对仙' : o.what === 'ranshi' ? `染${['万', '筒', '条'][o.suit!]}` : '枯木逢春';
        btns.push({ kind: 'skill', label, on: () => done(o) });
      }
      if (!btns.length) return done(null);
      btns.push({ kind: 'pass', label: '过', on: () => done(null) });
      if (zimo) vibrate([20, 40, 20]);
      this.setActions(btns, false);
      this.renderHand();
    });
  }

  /** 敲后自动摸打：亮出摸到的牌停一拍，再自动打出（不让玩家看不清就飞走） */
  async autoQiaoDiscard(id: number): Promise<number> {
    this.selected = id;
    this.renderHand();
    this.root.querySelector(`.myhand .ht[data-id="${id}"]`)?.classList.add('auto-pick');
    await this.dir.sleep(950);
    this.selected = null;
    return id;
  }
  discard(banned: Set<number>): Promise<number> {
    if (this.pendingDiscard !== null && this.g.players[0].hand.includes(this.pendingDiscard) && !banned.has(this.pendingDiscard)) {
      const id = this.pendingDiscard;
      this.pendingDiscard = null;
      return Promise.resolve(id);
    }
    this.pendingDiscard = null;
    return new Promise((resolve) => {
      this.banned = banned;
      this.discardResolve = resolve;
      sound.humanDeciding = true;
      this.armUrge();
      if (this.selected !== null && banned.has(this.selected)) this.selected = null;
      this.renderHand();
    });
  }

  /** 认领窗口：scrim 28%，胡印外环 5s 倒计时；超时 = 过 */
  respond(tile: number, from: number, opts: ClaimOpt[]): Promise<ClaimOpt | null> {
    return new Promise((resolve) => {
      sound.humanDeciding = true;
      this.armUrge();
      const done = (v: ClaimOpt | null) => {
        if (!this.respondPending) return;
        this.respondPending = null;
        this.clearActions();
        resolve(v);
      };
      this.respondPending = { tile, from, opts, resolve: done };
      const btns: Btn[] = [];
      const hu = opts.find((o) => o.type === 'hu');
      if (hu) btns.push({ kind: 'hu', label: hu.type === 'hu' && hu.seal ? '封' : '胡', on: () => done(hu) });
      const tk = this.g.k(tile);
      const gang = opts.find((o) => o.type === 'gang');
      if (gang) btns.push({ kind: 'gang', label: '杠', on: () => done(gang), prev: [[tk, tk, tk, tk]], hot: tk });
      const pengs = opts.filter((o) => o.type === 'peng') as Extract<ClaimOpt, { type: 'peng' }>[];
      for (const p of pengs) btns.push({ kind: 'peng', label: p.pattern.type === 'pung' ? '碰' : p.pattern.type === 'tri' ? '三色' : '归一', on: () => done(p), prev: [p.pattern.kinds.slice()], hot: tk });
      const chis = opts.filter((o) => o.type === 'chi') as Extract<ClaimOpt, { type: 'chi' }>[];
      if (chis.length) btns.push({ kind: 'chi', label: '吃', on: () => done(chis[0]), prev: chis.map((c) => c.pattern.kinds.slice().sort((a, b) => a - b)), hot: tk, pick: (i) => done(chis[i]) });
      if (!hu && btns.length) btns[btns.length - 1].ring = true;
      btns.push({ kind: 'pass', label: '过', on: () => done(null) });
      if (hu) vibrate([20, 40, 20]);
      sound.sfx('claimOpen');
      this.setActions(btns, true); // 吃碰杠胡不限时：玩家不操作就一直等
    });
  }

  pickSwap(max: number): Promise<number[]> {
    return new Promise((resolve) => {
      this.swapMode = { max, picked: new Set(), resolve };
      this.renderHand();
      this.showSwapBar();
    });
  }
  private showSwapBar() {
    const sm = this.swapMode!;
    const finish = (ids: number[]) => {
      this.swapMode = null;
      this.clearActions();
      sm.resolve(ids);
      this.renderHand();
    };
    this.setActions(
      [
        { kind: 'skill', label: sm.picked.size ? `换 ${sm.picked.size}` : '换', on: () => finish([...sm.picked]) },
        { kind: 'pass', label: '过', on: () => finish([]) },
      ],
      false,
    );
  }

  /** 托管接管时取出所有等待中的输入，交给 AI */
  cancelPending() {
    const r = {
      self: this.selfResolve && this.selfOpts ? { resolve: this.selfResolve, opts: this.selfOpts } : null,
      discard: this.discardResolve ? { resolve: this.discardResolve, banned: this.banned } : null,
      respond: this.respondPending,
      swap: this.swapMode ? { resolve: this.swapMode.resolve, max: this.swapMode.max } : null,
    };
    this.selfResolve = null;
    this.selfOpts = null;
    this.discardResolve = null;
    this.respondPending = null;
    this.swapMode = null;
    this.selected = null;
    this.banned = new Set();
    this.clearActions();
    this.renderHand();
    return r;
  }

  /** 河牌记录（x3）：四行按座次，最后打出的那张 catchup-glow；点浮层外关闭 */
  riverRecordHTML(): string {
    const g = this.g;
    const order = [2, 1, 0, 3];
    const w = this.L.pad ? 30 : 22;
    const rows = order
      .map((s) => {
        const p = g.players[s];
        const tiles = p.discards.map((d) => tileHTML(d.flipped ? null : g.k(d.id), w, d.id === this.lastDiscard?.id ? 'fresh' : '', '', undefined, 2)).join('');
        return `<div class="rr"><div class="av sm"><span>${esc(this.seatGlyph(s))}</span></div><b>${WIND[(s - g.dealer + 4) % 4]}</b><div class="rt">${tiles}</div></div>`;
      })
      .join('');
    return `<div class="sheet riverrec"><header><h3>河牌</h3><span>余牌 <b>${g.wallLeft}</b></span></header>${rows}</div>`;
  }
}
