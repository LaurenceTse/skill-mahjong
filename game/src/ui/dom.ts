export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function h(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}

export const SEAT_LABEL = ['你', '金算盘', '老克勒', '小阿妹'];
export const SEAT_AVATAR = ['我', '金', '克', '妹'];
export const WIND = ['东', '南', '西', '北'];

export function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

// 跳过动画用：任意点击可加速
export class Skipper {
  skipping = false;
  wait(ms: number) {
    return this.skipping ? sleep(Math.min(ms, 30)) : sleep(ms);
  }
}

/** 带符号、千分位的分数：+12,480 / -8 */
export function fmt(n: number) {
  return (n > 0 ? '+' : n < 0 ? '-' : '') + Math.abs(n).toLocaleString('en-US');
}
