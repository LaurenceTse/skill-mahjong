// 电视遥控器 / 蓝牙手柄 / 键盘方向键：一个跟着走的选择框（焦点光标）。
// 原生端（MainActivity）把方向键、确认、返回、手柄 A/B/L1/R1 统一转成 window.__tvKey('up'|'down'|'left'|'right'|'ok'|'back')。
// 网页端（开发 / 浏览器）用键盘方向键 + Enter / Esc，和 Gamepad API 兜底。
// 默认落点：出牌时在手牌（刚摸的那张）；有吃碰杠胡时在「胡」，没胡就在「过」；结算等弹层在「继续 / 主按钮」。

export type TvKey = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back';
type Dir = 'up' | 'down' | 'left' | 'right';

let on = false; // 进入遥控模式（收到过方向键 / 手柄输入，或原生端判定为电视）
let cur: HTMLElement | null = null;
let curKey = ''; // 元素被重绘后，用它找回「同一个」目标
let curIdx = -1; // 手牌里的位置（打出后落在相邻的牌上）
let ring: HTMLElement | null = null;
let lastLayer = '';
let onBack: (() => boolean) | null = null;
let observer: MutationObserver | null = null;
let dirty = true;

const SEL = 'button:not([disabled]), [data-act], [data-v], .myhand .ht, .act-prev .ap, [data-focus]';

function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  if (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.pointerEvents !== 'none';
}

/** 当前该操作的层：最上面的弹层 > 牌桌的操作条 > 牌桌 */
function layer(): { root: HTMLElement; kind: 'screen' | 'actions' | 'table'; key: string } | null {
  const ov = document.getElementById('overlay');
  const screens = ov ? ([...ov.children] as HTMLElement[]).filter((e) => e.classList.contains('screen') && !e.classList.contains('leaving')) : [];
  if (screens.length) {
    const top = screens[screens.length - 1];
    return { root: top, kind: 'screen', key: 'screen:' + top.className + ':' + screens.length };
  }
  const table = document.getElementById('table');
  if (!table || !table.classList.contains('show')) return null;
  const acts = table.querySelectorAll('.r-actions .act');
  if (acts.length) return { root: table, kind: 'actions', key: 'actions:' + [...acts].map((a) => a.className).join('|') };
  // 轮到我出牌 / 摸到新牌：算作换层，框跳到刚摸的那张
  const hand = table.querySelector('.myhand');
  const drawn = (table.querySelector('.myhand .ht.drawn') as HTMLElement | null)?.dataset.id ?? '';
  return { root: table, kind: 'table', key: `table:${hand?.classList.contains('active') ? 'active' : 'idle'}:${drawn}` };
}

function items(L: NonNullable<ReturnType<typeof layer>>): HTMLElement[] {
  const all = ([...L.root.querySelectorAll(SEL)] as HTMLElement[]).filter(visible);
  // 有操作条时只在操作条（含吃法预览）和手牌里走，不跑到顶栏菜单上去
  if (L.kind === 'actions') return all.filter((e) => e.closest('.r-actions') || e.closest('.myhand'));
  return all;
}

function keyOf(el: HTMLElement) {
  if (el.dataset.id) return 'id:' + el.dataset.id;
  if (el.dataset.v) return 'v:' + el.dataset.v;
  if (el.dataset.act) return 'act:' + el.dataset.act;
  if (el.dataset.i && el.closest('.act')) return 'ap:' + el.closest('.act')!.className + ':' + el.dataset.i;
  return 'tx:' + el.className + ':' + (el.textContent || '').trim().slice(0, 12);
}

function defaultTarget(L: NonNullable<ReturnType<typeof layer>>, list: HTMLElement[]): HTMLElement | null {
  if (!list.length) return null;
  if (L.kind === 'actions') {
    const acts = list.filter((e) => e.classList.contains('act'));
    return acts.find((e) => e.classList.contains('hu')) ?? acts.find((e) => e.classList.contains('pass')) ?? acts[acts.length - 1] ?? list[0];
  }
  if (L.kind === 'table') {
    const hand = list.filter((e) => e.classList.contains('ht'));
    if (hand.length) {
      return (
        hand.find((e) => e.classList.contains('sel')) ??
        hand.find((e) => e.classList.contains('drawn')) ??
        (curIdx >= 0 ? hand[Math.min(curIdx, hand.length - 1)] : hand[hand.length - 1])
      );
    }
    return list.find((e) => e.dataset.act === 'skill') ?? list[0];
  }
  return (
    (L.root.querySelector('[data-v=next]') as HTMLElement | null) ??
    list.find((e) => e.classList.contains('primary')) ??
    list.find((e) => e.dataset.v === 'x' || e.dataset.v === 'ok') ??
    list[0]
  );
}

function setCur(el: HTMLElement | null) {
  cur = el;
  if (el) {
    curKey = keyOf(el);
    if (el.classList.contains('ht')) curIdx = [...(el.parentElement?.children ?? [])].indexOf(el);
  }
  place();
}

function ensure(): HTMLElement | null {
  const L = layer();
  if (!L) { setCur(null); return null; }
  const list = items(L);
  const layerChanged = L.key !== lastLayer;
  lastLayer = L.key;
  // 换层（弹出结算、出现吃碰杠胡）：直接跳到默认落点
  if (layerChanged) { setCur(defaultTarget(L, list)); return cur; }
  if (cur && cur.isConnected && list.includes(cur)) { place(); return cur; }
  // 同一层里被重绘了：按 key 找回
  const again = list.find((e) => keyOf(e) === curKey);
  setCur(again ?? defaultTarget(L, list));
  return cur;
}

function center(r: DOMRect) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

function move(d: Dir) {
  const L = layer();
  if (!L) return;
  const list = items(L);
  const from = ensure();
  if (!from) return;
  // 手牌左右：按顺序一张张走，不受抬起高度影响
  if (from.classList.contains('ht') && (d === 'left' || d === 'right')) {
    const hand = list.filter((e) => e.classList.contains('ht'));
    const i = hand.indexOf(from);
    const j = i + (d === 'left' ? -1 : 1);
    if (j >= 0 && j < hand.length) { setCur(hand[j]); return; }
  }
  const a = center(from.getBoundingClientRect());
  let best: HTMLElement | null = null, bestScore = Infinity;
  for (const el of list) {
    if (el === from || el.contains(from) || from.contains(el)) continue;
    const b = center(el.getBoundingClientRect());
    const dx = b.x - a.x, dy = b.y - a.y;
    const main = d === 'left' ? -dx : d === 'right' ? dx : d === 'up' ? -dy : dy;
    const side = d === 'left' || d === 'right' ? Math.abs(dy) : Math.abs(dx);
    if (main <= 4) continue;
    const score = main + side * 2.2;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) setCur(best);
}

function press() {
  const el = ensure();
  const L = layer();
  if (!el) {
    // 没有可选的东西（例如抽技能后「点一下开始」）：点一下当前层
    const root = L?.root;
    if (root) {
      const o = { bubbles: true, clientX: innerWidth / 2, clientY: innerHeight / 2 };
      root.dispatchEvent(new PointerEvent('pointerdown', o));
      root.dispatchEvent(new PointerEvent('pointerup', o));
      root.dispatchEvent(new MouseEvent('click', o));
    }
    return;
  }
  el.classList.add('tv-press');
  setTimeout(() => el.classList.remove('tv-press'), 160);
  el.click();
  // 点完多半会重绘（选中 / 打出 / 关窗）：下一帧重新定位
  requestAnimationFrame(() => requestAnimationFrame(() => ensure()));
}

function back() {
  if (onBack?.()) return;
  const L = layer();
  if (!L) return;
  const list = items(L);
  const pass = list.find((e) => e.classList.contains('act') && e.classList.contains('pass'));
  if (pass) { pass.click(); return; }
  if (L.kind === 'table') {
    // 取消选中：把框留在原地
    const sel = list.find((e) => e.classList.contains('ht') && e.classList.contains('sel'));
    if (sel) { setCur(sel); return; }
    const menu = list.find((e) => e.dataset.act === 'menu');
    menu?.click();
    return;
  }
  const close = list.find((e) => ['x', 'close', 'back', 'cancel', 'no'].includes(e.dataset.v ?? '')) ?? list.find((e) => /返回|关闭|取消|知道了/.test(e.textContent || ''));
  close?.click();
}

let lastSig = '';
let frame = 0;
function place() {
  if (!on) return;
  if (!ring) {
    ring = document.createElement('div');
    ring.className = 'tv-ring';
    document.body.appendChild(ring);
  }
  if (!cur || !cur.isConnected) { ring.style.opacity = '0'; return; }
  const r = cur.getBoundingClientRect();
  const pad = Math.max(3, Math.min(8, r.height * 0.08));
  // 只在位置真的变了才写样式（避免每帧重绘光晕）
  const sig = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)},${cur.classList.contains('act')}`;
  if (sig === lastSig && ring.style.opacity === '1') return;
  lastSig = sig;
  ring.style.opacity = '1';
  ring.style.transform = `translate(${r.left - pad}px, ${r.top - pad}px)`;
  ring.style.width = r.width + pad * 2 + 'px';
  ring.style.height = r.height + pad * 2 + 'px';
  ring.classList.toggle('round', cur.classList.contains('act'));
}

function enable() {
  if (on) return;
  on = true;
  document.documentElement.classList.add('kbd');
  lastLayer = '';
  ensure();
  // 牌桌和弹层在变：DOM 一变就重算（换层跳默认落点）；每帧只挪框的位置（动画中的元素）
  dirty = true;
  if (!observer) {
    observer = new MutationObserver(() => { dirty = true; });
    const stage = document.getElementById('stage') ?? document.body;
    observer.observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    addEventListener('resize', () => { dirty = true; });
  }
  const tick = () => {
    if (!on) return;
    if (dirty) { dirty = false; ensure(); } else if (++frame % 3 === 0) place(); // 跟随动画 20 次/秒足够
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function tvKey(k: TvKey) {
  if (!on) { enable(); if (k !== 'back') return; } // 第一下只是把框叫出来
  if (k === 'ok') press();
  else if (k === 'back') back();
  else move(k);
}

/** 返回键的额外处理（例如标题页退出应用）；返回 true 表示已处理 */
export function setBackHandler(fn: () => boolean) { onBack = fn; }
export function isTvMode() { return on; }

export function initFocus() {
  (window as any).__tvKey = (k: TvKey) => tvKey(k);
  (window as any).__tvMode = () => { document.documentElement.classList.add('tv'); enable(); };
  if (/[?&]tv=1/.test(location.search)) (window as any).__tvMode();
  addEventListener('keydown', (e) => {
    const map: Record<string, TvKey> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', NumpadEnter: 'ok', ' ': 'ok', Escape: 'back', Backspace: 'back', GoBack: 'back', BrowserBack: 'back' };
    const k = map[e.key];
    if (!k) return;
    if ((e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
    e.preventDefault();
    tvKey(k);
  });
  // 摸屏 / 鼠标：收起选择框（再按方向键又出来）
  addEventListener('pointerdown', (e) => {
    if (!on || document.documentElement.classList.contains('tv') || e.pointerType === '') return;
    on = false;
    document.documentElement.classList.remove('kbd');
    if (ring) ring.style.opacity = '0';
  }, true);
  // 浏览器里的手柄（安卓 App 由原生端转按键，这里只是兜底）
  let pads = false;
  // 原生 App 里手柄由 MainActivity 转发，网页再轮询会重复触发
  if ((window as any).Capacitor?.isNativePlatform?.()) return;
  addEventListener('gamepadconnected', () => {
    if (pads) return;
    pads = true;
    const held: Record<string, number> = {};
    const poll = () => {
      const gp = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
      if (gp) {
        const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0;
        const st: Record<TvKey, boolean> = {
          up: !!gp.buttons[12]?.pressed || ay < -0.6,
          down: !!gp.buttons[13]?.pressed || ay > 0.6,
          left: !!gp.buttons[14]?.pressed || !!gp.buttons[4]?.pressed || ax < -0.6,
          right: !!gp.buttons[15]?.pressed || !!gp.buttons[5]?.pressed || ax > 0.6,
          ok: !!gp.buttons[0]?.pressed || !!gp.buttons[9]?.pressed,
          back: !!gp.buttons[1]?.pressed,
        };
        const now = performance.now();
        for (const k of Object.keys(st) as TvKey[]) {
          if (!st[k]) { delete held[k]; continue; }
          if (held[k] === undefined) { held[k] = now + 380; tvKey(k); }
          else if (now > held[k] && k !== 'ok' && k !== 'back') { held[k] = now + 130; tvKey(k); }
        }
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  });
}
