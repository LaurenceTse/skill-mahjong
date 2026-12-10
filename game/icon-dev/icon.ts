// 应用图标合成（开发用）：法式中国风 · 浮夸阔太 —— 朱漆描金底 + 太阳金芒 + 發/中/梅 三张牌扇形 + 珠宝美甲指尖托举
import { tileUri } from '../src/ui/tileart';
import { fingertips, handSVG, HAND_ANCHOR } from '../src/nails';
const q = new URLSearchParams(location.search);
const layer = q.get('layer') ?? 'full'; // full | bg | fg
const root = document.getElementById('ic')!;
const G = (id: string) => `url(#${id})`;
const rays = Array.from({ length: 36 }, (_, i) => {
  const a = (i * 10) * Math.PI / 180, b = (i * 10 + 4.2) * Math.PI / 180, R = 900;
  return `<path d="M512 470 L${512 + R * Math.cos(a)} ${470 + R * Math.sin(a)} L${512 + R * Math.cos(b)} ${470 + R * Math.sin(b)}Z"/>`;
}).join('');
const fret = (() => { // 回纹格栅（中式窗棂）
  let s = ''; for (let y = 0; y < 1024; y += 64) for (let x = 0; x < 1024; x += 64)
    s += `<path d="M${x + 8} ${y + 8} h48 v48 h-36 v-24 h24 v12" />`; return s; })();
const blossom = (x: number, y: number, r: number, rot = 0) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${r})">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-9" rx="7" ry="9.5" transform="rotate(${a})" fill="url(#pearl)" stroke="${G('gilt')}" stroke-width="1.2"/>`).join('')}<circle r="4" fill="${G('gilt')}"/>${[0, 60, 120, 180, 240, 300].map((a) => `<circle r="1.3" cx="0" cy="-6" transform="rotate(${a})" fill="#fff6d8"/>`).join('')}</g>`;
// 洛可可 C 形卷草：沿椭圆框四角、上下各一组，金漆描边 + 珍珠点缀
const scroll = (x: number, y: number, rot: number, sc: number) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${sc})" fill="none" stroke="url(#gilt)" stroke-linecap="round"><path d="M0 0 C-40 -10 -70 -50 -50 -85 C-35 -110 0 -105 5 -80 C10 -60 -10 -50 -22 -60" stroke-width="10"/><path d="M0 0 C40 -10 70 -50 50 -85 C35 -110 0 -105 -5 -80 C-10 -60 10 -50 22 -60" stroke-width="10"/><path d="M-60 10 C-20 30 20 30 60 10" stroke-width="8"/><path d="M0 -20 L-14 -40 L0 -62 L14 -40Z" fill="url(#gilt)" stroke-width="2"/><circle cx="0" cy="22" r="11" fill="url(#pearl)" stroke="#9c7a45" stroke-width="2"/></g>`;
const cartouche = scroll(512, 182, 0, 1) + scroll(196, 470, -90, .9) + scroll(828, 470, 90, .9);
const bg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024" style="position:absolute;inset:0">
<defs>
 <radialGradient id="lac" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#c2271b"/><stop offset=".45" stop-color="#7e0d10"/><stop offset="1" stop-color="#2a0306"/></radialGradient>
 <linearGradient id="gilt" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff1b8"/><stop offset=".35" stop-color="#e2b44f"/><stop offset=".6" stop-color="#8a5a17"/><stop offset=".8" stop-color="#f3d27a"/><stop offset="1" stop-color="#7a4b12"/></linearGradient>
 <radialGradient id="pearl" cx="35%" cy="30%"><stop stop-color="#fffdf6"/><stop offset=".6" stop-color="#f1e3cf"/><stop offset="1" stop-color="#bfa98c"/></radialGradient>
 <radialGradient id="glow" cx="50%" cy="46%" r="40%"><stop stop-color="#ffe9a8" stop-opacity=".75"/><stop offset="1" stop-color="#ffcf6a" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1024" height="1024" fill="url(#lac)"/>
<g fill="none" stroke="#e7b75a" stroke-opacity=".07" stroke-width="5">${fret}</g>
<g fill="none" stroke="url(#gilt)" stroke-width="7" opacity=".95">
  <ellipse cx="512" cy="470" rx="330" ry="300"/></g>
<g fill="none" stroke="url(#gilt)" stroke-width="2.5" opacity=".8"><ellipse cx="512" cy="470" rx="312" ry="282"/></g>
${cartouche}
<rect width="1024" height="1024" fill="url(#glow)"/>
${blossom(140, 170, 2.4, 10)}${blossom(890, 200, 1.9, -20)}${blossom(180, 860, 1.7, 30)}${blossom(870, 840, 2.2, 5)}${blossom(90, 520, 1.2)}${blossom(940, 560, 1.3, 40)}
</svg>`;
if (layer !== 'fg') root.insertAdjacentHTML('beforeend', bg);
if (layer !== 'bg') {
  const fg = document.createElement('div');
  fg.style.cssText = 'position:absolute;inset:0';
  const tile = (k: number, w: number, x: number, y: number, rot: number, z: number, glow = '') =>
    `<img src="${tileUri(k, 1, 'face')}" style="position:absolute;left:${x - w / 2}px;top:${y - w * 0.75}px;width:${w}px;height:${w * 1.5}px;transform:rotate(${rot}deg);transform-origin:50% 95%;z-index:${z};filter:drop-shadow(0 18px 22px rgba(20,0,0,.6))${glow}">`;
  fg.innerHTML =
    tile(31, Number(q.get('sw') ?? 250), 512 - Number(q.get('dx') ?? 132), Number(q.get('sy') ?? 420), -17, 3) + tile(38, Number(q.get('sw') ?? 250), 512 + Number(q.get('dx') ?? 132), Number(q.get('sy') ?? 420), 17, 3) +
    tile(32, Number(q.get('cw') ?? 295), 512, Number(q.get('cy') ?? 400), 0, 4, ' drop-shadow(0 0 30px rgba(255,214,120,.9))') +
    // 珍珠链：从左上垂到右上，挂在牌扇前
    `<svg viewBox="0 0 1024 1024" width="1024" height="1024" style="position:absolute;inset:0;z-index:2">${Array.from({ length: 64 }, (_, i) => { const a = i / 64 * Math.PI * 2, x = 512 + 312 * Math.cos(a), y = 470 + 282 * Math.sin(a); return `<circle cx="${x}" cy="${y}" r="${i % 4 === 0 ? 11 : 7.5}" fill="url(#pearl2)" stroke="#a88a5c" stroke-width="1.2"/>`; }).join('')}<defs><radialGradient id="pearl2" cx="35%" cy="30%"><stop stop-color="#fffdf6"/><stop offset=".6" stop-color="#f0e1cc"/><stop offset="1" stop-color="#b59c7d"/></radialGradient></defs></svg>`;
  root.appendChild(fg);
  const look = { mode: 'same', styles: [q.get('nail') ?? 'faberge'], perFinger: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], shape: 'stiletto', length: 'l', skin: 1 } as any;
  const HW = Number(q.get('hw') ?? 1000);
  const hands = fingertips({ pose: 'tryon', width: HW, height: HW * 0.508, look });
  hands.style.cssText = `position:absolute;left:${(1024 - HW) / 2 + Number(q.get('hx') ?? -12)}px;top:${Number(q.get('hy') ?? 470)}px;z-index:5;`+'filter:drop-shadow(0 -10px 30px rgba(30,0,0,.55))';
  if (q.get('pose') === 'pinch') {
    // 单手捏牌：拇指与食指钳住中间的「發」，手掌在右下画外
    const K = Number(q.get('k') ?? 5.0), cxp = 512, cyp = 360;
    const h = handSVG({ look, pose: 'pinch', width: 340 * K, height: 360 * K });
    h.style.cssText = `position:absolute;left:${cxp - HAND_ANCHOR.x * K}px;top:${cyp - HAND_ANCHOR.y * K}px;z-index:5;filter:drop-shadow(-6px 14px 24px rgba(30,0,0,.55))`;
    root.appendChild(h);
  } else root.appendChild(hands);
}
(window as any).__ready = true;
