// 舞台适配（视觉稿 SafeArea ⑤）：逻辑高 390；宽 = 屏宽 / 缩放，夹在 693–1000；
// 对称安全边 S = max(insetL, insetR, 12)，底边 B = max(insetB, 8)。宽高比 < 1.6 走 Pad 布局（逻辑高 820）。
import { SIZE } from '../design/tokens';
import { setLodBoost } from './tileart';

export type Device = 'phone' | 'pad' | 'tv';
/** 设备识别：电视（原生端标记 / UA）、平板（短边 ≥ 600 且可触摸）、手机 */
export function detectDevice(): Device {
  const ua = navigator.userAgent;
  if (document.documentElement.classList.contains('tv') || /Android TV|\bAFT|BRAVIA|SMART-TV|SmartTV|GoogleTV|HbbTV|MiTV|MIBOX/i.test(ua)) return 'tv';
  const short = Math.min(screen.width, screen.height);
  const touch = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
  if (touch && (short >= 600 || /iPad|Tablet/i.test(ua))) return 'pad';
  return 'phone';
}

export interface StageGeo {
  W: number;
  H: number;
  S: number;
  B: number;
  pad: boolean;
  scale: number;
}

let probe: HTMLElement | null = null;
/** 读取系统安全区（CSS px）。原生端由 MainActivity 写入 --sa-*，Web 端用 env(safe-area-inset-*) */
function insets() {
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
      'padding-left:max(var(--sa-l,0px),env(safe-area-inset-left,0px));padding-right:max(var(--sa-r,0px),env(safe-area-inset-right,0px));' +
      'padding-top:max(var(--sa-t,0px),env(safe-area-inset-top,0px));padding-bottom:max(var(--sa-b,0px),env(safe-area-inset-bottom,0px))';
    document.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe);
  return { l: parseFloat(cs.paddingLeft) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0 };
}

export function computeStage(vw = window.innerWidth, vh = window.innerHeight): StageGeo {
  const pad = vw / vh < 1.6;
  const H = pad ? SIZE['stage-pad-h'] : SIZE['stage-h'];
  let scale = vh / H;
  const minW = pad ? 1000 : SIZE['stage-w-min'];
  const maxW = pad ? 1400 : SIZE['stage-w-max'];
  let W = vw / scale;
  if (W < minW) {
    scale = vw / minW;
    W = minW;
  }
  W = Math.min(W, maxW);
  const ins = insets();
  const S = Math.max(ins.l / scale, ins.r / scale, SIZE['safe-side-min']);
  const B = Math.max(ins.b / scale, SIZE['safe-bottom-min']);
  return { W: Math.round(W), H, S: Math.round(S), B: Math.round(B), pad, scale };
}

export function applyStage(stage: HTMLElement): StageGeo {
  const geo = computeStage();
  stage.style.width = geo.W + 'px';
  stage.style.height = geo.H + 'px';
  stage.style.transform = `translate(-50%, -50%) scale(${geo.scale})`;
  stage.classList.toggle('pad', geo.pad);
  const r = document.documentElement.style;
  r.setProperty('--W', geo.W + 'px');
  r.setProperty('--H', geo.H + 'px');
  r.setProperty('--S', geo.S + 'px');
  r.setProperty('--B', geo.B + 'px');
  // Pad：结算 / 标题等覆盖层按手机画幅 844×390 设计，整体等比放大居中
  r.setProperty('--ps', String(Math.min(geo.W / 844, geo.H / 390)));
  // 设备标记 + 牌面细节档位：手机（约 3 倍屏）为基准 1，按舞台缩放 × 像素密度折算
  const dev = detectDevice();
  document.documentElement.dataset.device = dev;
  const boost = (geo.scale * (window.devicePixelRatio || 1)) / 2.75;
  setLodBoost(dev === 'tv' ? Math.min(1.4, boost) : boost); // 电视 GPU 弱：细节适度封顶
  return geo;
}
