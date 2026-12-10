// 雀华 · 牌面渲染器。移植自 design-system/source/components/Tile/tiles.js，并按视觉稿 Spec 修订：
// · 不画数字角标；L3 小牌也画简化图案，不退化成数字
// · 条子：米白竹纸底 + 翡翠绿竹 + 金竹节（不用翡翠绿底）
// · laid 变体：俯视约 45° 的「躺牌」，带前侧厚度（象牙层 58% + 牌背色 42%）
// · 文字全部用烘焙好的字形路径（data-URI 图片里不能用网页字体）
// 每张 SVG 自带 defs，渲染成 data-URI 后按 牌种 × LOD × 变体 缓存。
import { GLYPHS, GLYPH_ASC, GLYPH_UPM } from '../design/glyphs';
import { COLOR } from '../design/tokens';

const C = {
  ivory: '#f3ead3', light: '#fffaf0', shade: '#d4c39c',
  red: '#a8231c', coral: '#e8513f', green: '#12634a', emerald: '#0f5a45', blue: '#1d3a8a', black: '#1d1a17',
  gilt: '#7a5714', giltHi: '#e6c878', giltLt: '#f7e2a0',
  peony: '#e9a3ae', peonyDeep: '#b8506a', back: COLOR['back'] ?? '#6e120d', peacock: '#1f6f6a',
  paperHi: COLOR['bamboo-paper-hi'] ?? '#fbf8ec', paperLo: COLOR['bamboo-paper-lo'] ?? '#d8dcc3',
  jadeDark: COLOR['bamboo-jade-dark'] ?? '#0a4a38', jadeLight: COLOR['bamboo-jade-light'] ?? '#2f9a74',
  laidHi: COLOR['laid-ivory-hi'] ?? '#f3ead3', laidLo: COLOR['laid-ivory-lo'] ?? '#c9b98f',
};
const CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WINDS = ['東', '南', '西', '北'];
const FLOWER = ['春', '夏', '秋', '冬', '梅', '兰', '竹', '菊'];
type Suit = 'lacq' | 'paper' | 'porc' | 'imp' | 'black';
type L = 1 | 2 | 3;
const DARK: Record<string, boolean> = { lacq: true, black: true };
const f1 = (n: number) => n.toFixed(1);

function lg(id: string, a: string, b: string, c?: string) {
  return `<linearGradient id="${id}" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stop-color="${a}"/>${c ? `<stop offset=".5" stop-color="${c}"/>` : ''}<stop offset="1" stop-color="${b}"/></linearGradient>`;
}
function pat(id: string, w: number, h: number, body: string) {
  return `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${body}</pattern>`;
}
const DEFS =
  '<defs>' +
  lg('gporc', C.light, '#e4d6b2', C.ivory) + lg('glacq', '#c0301f', '#5e0f0b', '#8e1b14') + lg('gpaper', C.paperHi, C.paperLo, '#f1f1e0') +
  lg('gimp', '#fbe7a6', '#dcaa3e', '#f0cd6a') + lg('gblack', '#332b26', '#070605', '#16120f') +
  '<linearGradient id="gilt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbe9b0"/><stop offset=".3" stop-color="#d9b35a"/><stop offset=".55" stop-color="#8a6419"/><stop offset=".8" stop-color="#f0d48a"/><stop offset="1" stop-color="#a8812f"/></linearGradient>' +
  `<linearGradient id="jade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.jadeDark}"/><stop offset=".38" stop-color="${C.jadeLight}"/><stop offset=".62" stop-color="#5cc096"/><stop offset="1" stop-color="${C.jadeDark}"/></linearGradient>` +
  '<linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
  '<linearGradient id="side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient>' +
  `<linearGradient id="laid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.laidHi}"/><stop offset="1" stop-color="${C.laidLo}"/></linearGradient>` +
  '<linearGradient id="edge" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset=".08" stop-color="#000" stop-opacity="0"/><stop offset=".92" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient>' +
  '<radialGradient id="plate" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e9e3d2"/></radialGradient>' +
  '<radialGradient id="mirror" cx=".3" cy=".25" r=".9"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#cfdade"/><stop offset="1" stop-color="#8c9ea5"/></radialGradient>' +
  pat('dporc', 10, 5, '<path d="M0 5a5 5 0 0 1 10 0M2.5 5a2.5 2.5 0 0 1 5 0" stroke="#1d3a8a" stroke-width=".45" fill="none" opacity=".2"/>') +
  pat('dlacq', 8, 8, '<path d="M0 0h8v8M0 4h4v4M4 0v2h2" stroke="#f0d48a" stroke-width=".55" fill="none" opacity=".22"/>') +
  pat('dpaper', 10, 5, `<path d="M0 5a5 5 0 0 1 10 0M2.5 5a2.5 2.5 0 0 1 5 0" stroke="${C.jadeDark}" stroke-width=".4" fill="none" opacity=".16"/>`) +
  pat('dimp', 7, 7, '<path d="M0 3.5h3.5v3.5M3.5 0v3.5h3.5" stroke="#a8231c" stroke-width=".45" fill="none" opacity=".3"/>') +
  pat('dblack', 12, 12, '<path d="M6 0l6 6-6 6-6-6z" stroke="#e6c878" stroke-width=".35" fill="none" opacity=".25"/><circle cx="6" cy="6" r=".8" fill="#e6c878" opacity=".3"/>') +
  pat('fret', 8, 8, '<rect width="8" height="8" fill="#0f5a45"/><path d="M0 0h8v8M0 4h4v4M4 0v2h2" stroke="#f0d48a" stroke-width=".8" fill="none"/>') +
  '<filter id="eng" x="-10%" y="-10%" width="120%" height="120%"><feOffset in="SourceAlpha" dx=".5" dy=".7" result="o"/><feFlood flood-color="#fffaf0" flood-opacity=".7"/><feComposite in2="o" operator="in" result="hl"/>' +
  '<feOffset in="SourceAlpha" dx="-.35" dy="-.45" result="o2"/><feFlood flood-color="#000" flood-opacity=".35"/><feComposite in2="o2" operator="in" result="sh"/>' +
  '<feMerge><feMergeNode in="sh"/><feMergeNode in="hl"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
  '</defs>';

/** 以字形路径写一个汉字：x 为中心，y 为基线，size 为字号 */
function txt(x: number, y: number, size: number, fill: string, ch: string, extra = '') {
  const g = GLYPHS[ch];
  if (!g) return '';
  const s = size / GLYPH_UPM;
  const tx = x - (g.w * s) / 2, ty = y - GLYPH_ASC * s;
  return `<path d="${g.d}" transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})" fill="${fill}"${extra}/>`;
}
/** 描边版本：stroke 宽度按字号换算回字形坐标 */
function txtStroke(x: number, y: number, size: number, fill: string, ch: string, stroke: string, sw: number) {
  return txt(x, y, size, fill, ch, ` stroke="${stroke}" stroke-width="${((sw * GLYPH_UPM) / size).toFixed(0)}" paint-order="stroke" stroke-linejoin="round"`);
}

/* ---------- 筒：青花瓷盘 ---------- */
function plate(cx: number, cy: number, r: number, col: string, lv: L) {
  let s = `<circle cx="${cx}" cy="${f1(cy + r * 0.12)}" r="${r}" fill="#000" opacity=".18"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}"/>`;
  if (lv === 3) return s + `<circle cx="${cx}" cy="${cy}" r="${f1(r * 0.55)}" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="${f1(r * 0.26)}" fill="${col === C.red ? C.blue : C.red}"/>`;
  s += `<circle cx="${cx}" cy="${cy}" r="${f1(r * 0.78)}" fill="url(#plate)"/>`;
  if (lv === 1) {
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      s += `<circle cx="${f1(cx + Math.cos(a) * r * 0.89)}" cy="${f1(cy + Math.sin(a) * r * 0.89)}" r="${f1(r * 0.07)}" fill="#fff" opacity=".7"/>`;
    }
    s += `<circle cx="${cx}" cy="${cy}" r="${f1(r * 0.78)}" fill="url(#dporc)"/>`;
    for (let j = 0; j < 8; j++) {
      const b = (j * Math.PI) / 4, px = cx + Math.cos(b) * r * 0.5, py = cy + Math.sin(b) * r * 0.5;
      s += `<ellipse cx="${f1(px)}" cy="${f1(py)}" rx="${f1(r * 0.17)}" ry="${f1(r * 0.09)}" transform="rotate(${j * 45} ${f1(px)} ${f1(py)})" fill="${col}"/>`;
    }
    s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="url(#gilt)" stroke-width="${Math.max(0.7, r * 0.08).toFixed(2)}"/>`;
  }
  return s + `<circle cx="${cx}" cy="${cy}" r="${f1(r * 0.24)}" fill="${col === C.red ? C.blue : C.red}"/>`;
}
const DOT_LAYOUT: Record<number, number[][]> = {
  2: [[27, 20, 13], [27, 56, 13]], 3: [[12, 13, 10], [27, 38, 10], [42, 63, 10]],
  4: [[15, 21, 10.5], [39, 21, 10.5], [15, 55, 10.5], [39, 55, 10.5]],
  5: [[13, 15, 9.5], [41, 15, 9.5], [27, 38, 9.5], [13, 61, 9.5], [41, 61, 9.5]],
  6: [[15, 13, 9.5], [39, 13, 9.5], [15, 38, 9.5], [39, 38, 9.5], [15, 63, 9.5], [39, 63, 9.5]],
  7: [[9, 9, 7.5], [27, 17, 7.5], [45, 25, 7.5], [16, 45, 8.5], [38, 45, 8.5], [16, 64, 8.5], [38, 64, 8.5]],
  8: [[15, 10, 8], [39, 10, 8], [15, 29, 8], [39, 29, 8], [15, 48, 8], [39, 48, 8], [15, 67, 8], [39, 67, 8]],
  9: [[10, 13, 8.2], [27, 13, 8.2], [44, 13, 8.2], [10, 38, 8.2], [27, 38, 8.2], [44, 38, 8.2], [10, 63, 8.2], [27, 63, 8.2], [44, 63, 8.2]],
};
const DOT_COL: Record<number, number[]> = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 2, 2, 0], 5: [0, 2, 1, 2, 0], 6: [2, 2, 1, 1, 1, 1], 7: [2, 2, 2, 1, 1, 1, 1], 8: [0, 0, 0, 0, 0, 0, 0, 0], 9: [0, 0, 0, 1, 1, 1, 2, 2, 2] };
function dots(n: number, lv: L) {
  if (n === 1) {
    let s = '';
    if (lv === 1)
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        s += `<path d="M27 38 L${f1(27 + Math.cos(a - 0.09) * 26)} ${f1(38 + Math.sin(a - 0.09) * 26)} L${f1(27 + Math.cos(a + 0.09) * 26)} ${f1(38 + Math.sin(a + 0.09) * 26)}Z" fill="${i % 2 ? C.red : C.blue}" opacity=".55"/>`;
      }
    s += plate(27, 38, lv === 3 ? 23 : 21, C.blue, lv);
    if (lv === 1) {
      let d = '';
      for (let j = 0; j <= 56; j++) {
        const t = (j / 56) * Math.PI * 1.85 - 1.2, rr = 12.5 + Math.sin(j * 1.15) * 1.7;
        d += (j ? 'L' : 'M') + f1(27 + Math.cos(t) * rr) + ' ' + f1(38 + Math.sin(t) * rr);
      }
      s += `<path d="${d}" stroke="url(#gilt)" stroke-width="3" fill="none" stroke-linecap="round"/>` +
        `<circle cx="${f1(27 + Math.cos(-1.2) * 12.5)}" cy="${f1(38 + Math.sin(-1.2) * 12.5)}" r="3" fill="${C.green}" stroke="${C.giltHi}" stroke-width=".7"/>` +
        `<circle cx="27" cy="38" r="4" fill="${C.red}" stroke="${C.giltHi}" stroke-width=".9"/>`;
    }
    return s;
  }
  const rows = [C.blue, C.red, C.green];
  return DOT_LAYOUT[n].map((p, i) => plate(p[0], p[1], lv === 3 ? p[2] * 1.12 : p[2], rows[DOT_COL[n][i]], lv)).join('');
}

/* ---------- 条：米白竹纸上的翡翠绿竹 ---------- */
function stalk(cx: number, cy: number, h: number, special: number, lv: L, rot = 0) {
  const w = lv === 3 ? 8 : 6.6, x = cx - w / 2, y = cy - h / 2;
  const fill = special ? C.coral : 'url(#jade)', node = special ? C.giltLt : 'url(#gilt)';
  let g = `<g${rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : ''}>` +
    `<rect x="${f1(x + 0.8)}" y="${f1(y + 1.2)}" width="${w}" height="${h}" rx="${w / 2}" fill="#000" opacity=".22"/>` +
    `<rect x="${f1(x)}" y="${f1(y)}" width="${w}" height="${h}" rx="${w / 2}" fill="${fill}"/>` +
    `<rect x="${f1(x - 0.7)}" y="${f1(cy - 1.1)}" width="${f1(w + 1.4)}" height="2.2" rx="1" fill="${node}"/>`;
  if (lv === 1)
    g += `<rect x="${f1(x - 0.5)}" y="${f1(y + 1.3)}" width="${f1(w + 1)}" height="1.7" rx=".8" fill="${node}"/>` +
      `<rect x="${f1(x - 0.5)}" y="${f1(y + h - 3)}" width="${f1(w + 1)}" height="1.7" rx=".8" fill="${node}"/>` +
      `<rect x="${f1(x + 1.4)}" y="${f1(y + 3)}" width="1.1" height="${f1(h - 6)}" rx=".55" fill="#fff" opacity=".5"/>`;
  return g + '</g>';
}
const BAM_LAYOUT: Record<number, number[][]> = {
  2: [[27, 20, 28, 0], [27, 56, 28, 0]], 3: [[27, 20, 28, 0], [18, 56, 28, 0], [36, 56, 28, 0]],
  4: [[18, 20, 28, 0], [36, 20, 28, 0], [18, 56, 28, 0], [36, 56, 28, 0]],
  5: [[12, 20, 28, 0], [42, 20, 28, 0], [27, 38, 28, 1], [12, 56, 28, 0], [42, 56, 28, 0]],
  6: [[12, 20, 28, 0], [27, 20, 28, 0], [42, 20, 28, 0], [12, 56, 28, 0], [27, 56, 28, 0], [42, 56, 28, 0]],
  7: [[27, 12, 20, 1], [12, 38, 20, 0], [27, 38, 20, 0], [42, 38, 20, 0], [12, 63, 20, 0], [27, 63, 20, 0], [42, 63, 20, 0]],
  8: [[9, 20, 28, 0, 0], [21, 20, 28, 0, 22], [33, 20, 28, 0, -22], [45, 20, 28, 0, 0], [9, 56, 28, 0, 0], [21, 56, 28, 0, -22], [33, 56, 28, 0, 22], [45, 56, 28, 0, 0]],
  9: [[12, 13, 21, 0], [27, 13, 21, 1], [42, 13, 21, 0], [12, 38, 21, 0], [27, 38, 21, 1], [42, 38, 21, 0], [12, 63, 21, 0], [27, 63, 21, 1], [42, 63, 21, 0]],
};
function bamboo(n: number, lv: L) {
  if (n === 1) return nightjar(lv);
  let s = BAM_LAYOUT[n].map((p) => stalk(p[0], p[1], p[2], p[3], lv, p[4] || 0)).join('');
  if (lv === 1 && n <= 6)
    for (const p of BAM_LAYOUT[n]) {
      if (p[1] > 30) continue;
      const x = p[0] + 3, y = p[1] - p[2] / 2 + 4;
      s += `<path d="M${x} ${y} q6 -5 10 -3 q-5 3 -10 3z M${x - 6} ${y + 2} q-4 -5 -8 -4 q4 3 8 4z" fill="${C.jadeLight}"/>`;
    }
  return s;
}
/** 一条：夜鹃栖于金枝 */
function nightjar(lv: L) {
  let s = '<path d="M0 66 C14 58 30 56 54 42" stroke="url(#gilt)" stroke-width="3" fill="none" stroke-linecap="round"/>';
  if (lv < 3) s += '<path d="M30 55 C34 60 38 62 46 62" stroke="url(#gilt)" stroke-width="1.8" fill="none" stroke-linecap="round"/>';
  s += `<path d="M20 46 C12 56 8 64 3 75" stroke="${C.coral}" stroke-width="3.2" fill="none" stroke-linecap="round"/>` +
    `<path d="M22 47 C17 58 15 66 13 76" stroke="#6f93e6" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
  if (lv === 1)
    s += `<path d="M18 45 C9 52 5 58 0 63" stroke="${C.giltLt}" stroke-width="2.2" fill="none" stroke-linecap="round"/>` +
      `<path d="M24 47 C22 58 23 66 24 76" stroke="${C.peony}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  s += `<ellipse cx="28" cy="38" rx="13.5" ry="9.5" transform="rotate(-28 28 38)" fill="${C.ivory}"/>` +
    `<ellipse cx="25" cy="37" rx="10" ry="6" transform="rotate(-28 25 37)" fill="#6f93e6"/>` +
    `<ellipse cx="32" cy="42" rx="7" ry="5.5" transform="rotate(-28 32 42)" fill="${C.coral}"/>` +
    `<circle cx="37" cy="26" r="6.8" fill="${C.blue}"/><path d="M43 24.5 L50 25.5 L43 28 Z" fill="${C.giltHi}"/>` +
    `<circle cx="39" cy="25" r="1.9" fill="${C.light}"/><circle cx="39.4" cy="25" r="1" fill="${C.black}"/>`;
  if (lv === 1)
    s += `<path d="M33 20 C33 13 38 10 43 11 C39 14 38 17 37 20" fill="${C.coral}"/><path d="M35 19 C36 14 40 12 44 14" stroke="${C.giltLt}" stroke-width=".7" fill="none"/>` +
      `<path d="M16 34 q4 -3 8 0 M18 38 q4 -3 8 0 M20 42 q4 -3 7 0" stroke="${C.giltLt}" stroke-width="1" fill="none"/>` +
      `<g fill="${C.peony}"><circle cx="47" cy="57" r="4.4"/><circle cx="51" cy="61" r="3.6"/><circle cx="45" cy="63" r="3.4"/></g><circle cx="48" cy="60" r="1.8" fill="${C.giltLt}"/>` +
      `<g fill="${C.jadeLight}"><path d="M8 58 q3 -6 8 -6 q-3 4 -8 6z"/><path d="M50 40 q2 -6 6 -7 q-2 5 -6 7z"/></g>`;
  return s;
}

/* ---------- 万：朱漆底 · 象牙金数字 · 黑漆描金徽框 ---------- */
function wan(n: number, lv: L) {
  let s = '';
  if (lv === 1)
    s += `<path d="M7 27 c-4 -2 -4 -8 1 -8 c3 0 3 4 0 4 M47 27 c4 -2 4 -8 -1 -8 c-3 0 -3 4 0 4" stroke="${C.giltHi}" stroke-width="1.1" fill="none" stroke-linecap="round"/>` +
      `<path d="M13 9 H41" stroke="${C.giltHi}" stroke-width=".6"/><circle cx="27" cy="9" r="1.4" fill="${C.giltHi}"/>`;
  const sz = lv === 3 ? 30 : n === 1 ? 27 : 25;
  s += lv === 1 ? txtStroke(27, 33, sz, C.light, CN[n], C.gilt, 0.8) : txt(27, lv === 3 ? 35 : 33, sz, C.light, CN[n]);
  s += `<path d="M6 47 Q6 39 14 39 Q19 34 27 37 Q35 34 40 39 Q48 39 48 47 V63 Q48 72 39 72 H15 Q6 72 6 63 Z" fill="url(#gblack)" stroke="url(#gilt)" stroke-width="${lv === 1 ? 1.6 : 1.2}"/>`;
  if (lv === 1)
    s += `<path d="M9 45 Q9 41 14 41 Q19 37 27 39.5 Q35 37 40 41 Q45 41 45 45" stroke="${C.giltHi}" stroke-width=".5" fill="none"/>` +
      `<path d="M3 71 v3 M51 71 v3" stroke="${C.giltHi}" stroke-width=".6"/><circle cx="3" cy="75.5" r="1.8" fill="url(#gilt)"/><circle cx="51" cy="75.5" r="1.8" fill="url(#gilt)"/>`;
  return s + txt(27, 66, 22, 'url(#gilt)', '萬');
}
/* ---------- 风：明黄底 · 孔雀绿回纹月洞窗 ---------- */
function wind(i: number, lv: L) {
  let s = '';
  if (lv === 1) {
    s += '<circle cx="27" cy="38" r="25" fill="url(#fret)"/><circle cx="27" cy="38" r="25" fill="none" stroke="url(#gilt)" stroke-width="1.6"/>' +
      `<circle cx="27" cy="38" r="19" fill="${C.light}" stroke="url(#gilt)" stroke-width="1.2"/>`;
    const p = [[52, 38], [27, 63], [2, 38], [27, 13]][i];
    s += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${C.red}" stroke="${C.giltHi}" stroke-width="1"/>`;
  }
  return s + txt(27, lv === 1 ? 49 : 52, lv === 1 ? 27 : 36, C.black, WINDS[i]);
}
/* ---------- 中：明黄底 · 金芒 · 朱字 ---------- */
function zhong(lv: L) {
  let s = '';
  if (lv === 1) {
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16, r2 = i % 2 ? 28 : 22;
      s += `<path d="M27 38 L${f1(27 + Math.cos(a - 0.05) * r2)} ${f1(38 + Math.sin(a - 0.05) * r2)} L${f1(27 + Math.cos(a + 0.05) * r2)} ${f1(38 + Math.sin(a + 0.05) * r2)}Z" fill="${i % 2 ? '#c0301f' : C.gilt}" opacity="${i % 2 ? 0.35 : 0.6}"/>`;
    }
    s += `<circle cx="27" cy="38" r="15" fill="${C.light}" stroke="url(#gilt)" stroke-width="1.4"/>`;
  }
  return s + txt(27, lv === 1 ? 49 : 53, lv === 1 ? 28 : 40, C.red, '中');
}
/* ---------- 發：明黄底 · 牡丹太湖石 ---------- */
function fa(lv: L) {
  let s = '';
  if (lv === 1)
    s += '<path d="M0 76 C-2 64 4 58 2 50 C10 44 18 52 15 60 C22 57 26 66 23 76 Z" fill="#7a95a6"/><path d="M5 58 q3 2 2 6 M11 63 q2 3 0 6 M16 66 q2 2 1 6" stroke="#3e5563" stroke-width=".8" fill="none"/>' +
      `<g><circle cx="42" cy="60" r="10" fill="${C.peony}"/><circle cx="36" cy="64" r="7" fill="${C.peony}"/><circle cx="47" cy="67" r="6" fill="${C.peonyDeep}"/>` +
      `<circle cx="41" cy="61" r="4.6" fill="${C.peonyDeep}"/><circle cx="41" cy="61" r="1.8" fill="${C.giltLt}"/></g>` +
      `<path d="M30 66 q-6 -2 -9 2 q5 0 9 -2z M52 54 q4 -6 2 -10 q-3 4 -2 10z" fill="${C.green}"/>` +
      `<path d="M6 18 q6 -10 16 -6 q-8 2 -10 10 z M48 14 q-4 -8 -12 -6 q6 2 8 8z" fill="${C.green}" opacity=".8"/>`;
  return s + (lv === 1 ? txtStroke(27, 48, 32, C.green, '發', C.light, 2) : txt(27, 52, 38, C.green, '發'));
}
/* ---------- 白：明黄底 · 巴洛克金镜框 ---------- */
function bai(lv: L) {
  let s = '<rect x="7" y="10" width="40" height="58" rx="2" fill="url(#mirror)"/>' +
    `<rect x="7" y="10" width="40" height="58" rx="2" fill="none" stroke="${C.blue}" stroke-width="${lv === 1 ? 1.4 : 3}"/>` +
    `<rect x="4.5" y="7.5" width="45" height="63" rx="3" fill="none" stroke="url(#gilt)" stroke-width="${lv === 1 ? 3 : 2}"/>`;
  if (lv === 1) {
    for (const p of [[4.5, 7.5], [49.5, 7.5], [4.5, 70.5], [49.5, 70.5]]) s += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="url(#gilt)"/><circle cx="${p[0]}" cy="${p[1]}" r="1.5" fill="${C.red}"/>`;
    s += '<path d="M11 6 Q19 5 22 0 H32 Q35 5 43 6 Q35 8.5 27 8 Q19 8.5 11 6Z" fill="url(#gilt)"/>' +
      '<path d="M27 76 q-5 -4 0 -6 q5 2 0 6" fill="url(#gilt)"/><path d="M14 52 L32 18 M20 58 L37 26" stroke="#fff" stroke-width="1.6" opacity=".85"/>';
  }
  return s;
}
/* ---------- 花：黑漆描金 · 春夏秋冬梅兰竹菊 ---------- */
function blossom(x: number, y: number, r: number, col: string) {
  let s = '';
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    s += `<circle cx="${f1(x + Math.cos(a) * r * 1.15)}" cy="${f1(y + Math.sin(a) * r * 1.15)}" r="${r}" fill="${col}"/>`;
  }
  return s + `<circle cx="${x}" cy="${y}" r="${f1(r * 0.5)}" fill="${C.giltLt}"/>`;
}
function flower(n: number, lv: L) {
  let s = '<path d="M0 76 C8 70 20 72 30 68 C40 64 48 70 54 66 V76Z" fill="url(#gilt)" opacity=".55"/>';
  const G = C.giltHi;
  switch (n) {
    case 0: // 春：垂柳 + 桃花 + 燕
      s += '<path d="M6 4 C14 20 16 40 12 70 M6 4 C22 16 28 36 30 62 M6 4 C30 10 42 26 48 48" stroke="url(#gilt)" stroke-width="1.6" fill="none" stroke-linecap="round"/>';
      for (const [x, y] of [[13, 30], [15, 48], [26, 36], [29, 52], [40, 30], [46, 44]]) s += `<ellipse cx="${x}" cy="${y}" rx="1.6" ry="3.6" transform="rotate(${x > 25 ? -20 : 10} ${x} ${y})" fill="${C.jadeLight}"/>`;
      s += blossom(36, 60, 2.6, C.peony) + blossom(20, 64, 2.2, C.peony);
      s += `<path d="M30 18 q8 -6 18 -2 q-6 1 -9 4 q6 2 12 8 q-10 -3 -15 -3 q-4 2 -6 -7z" fill="#22305e" stroke="${G}" stroke-width=".6"/>`;
      break;
    case 1: // 夏：荷
      s += '<path d="M27 72 C27 60 26 52 27 44 M18 72 C18 64 14 58 10 54" stroke="url(#gilt)" stroke-width="2" fill="none"/>' +
        `<ellipse cx="12" cy="52" rx="11" ry="4.5" fill="${C.green}" stroke="${G}" stroke-width=".8"/>` +
        `<path d="M27 44 C18 40 16 30 20 22 C23 30 25 34 27 36 C29 34 31 30 34 22 C38 30 36 40 27 44Z" fill="${C.peony}" stroke="${G}" stroke-width=".8"/>` +
        `<path d="M27 44 C22 34 24 22 27 14 C30 22 32 34 27 44Z" fill="${C.peonyDeep}" stroke="${G}" stroke-width=".7"/>` +
        `<circle cx="44" cy="60" r="4" fill="${C.giltLt}" opacity=".7"/>`;
      break;
    case 2: // 秋：月 + 枫
      s += `<circle cx="38" cy="18" r="10" fill="${C.giltLt}" opacity=".9"/><circle cx="42" cy="15" r="9" fill="url(#gblack)" opacity=".35"/>` +
        '<path d="M6 72 C14 58 22 50 34 44" stroke="url(#gilt)" stroke-width="2.2" fill="none" stroke-linecap="round"/>';
      for (const [x, y, c] of [[16, 50, C.coral], [30, 40, '#e98a3a'], [24, 60, C.red], [40, 52, C.coral]] as [number, number, string][])
        s += `<path transform="translate(${x} ${y})" d="M0 -7 L2 -2 L7 -3 L3 1 L5 6 L0 3 L-5 6 L-3 1 L-7 -3 L-2 -2Z" fill="${c}" stroke="${G}" stroke-width=".5"/>`;
      break;
    case 3: // 冬：松 + 雪
      s += '<path d="M8 74 C12 60 20 52 30 46 C38 42 44 34 48 24" stroke="url(#gilt)" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
      for (const [x, y] of [[20, 52], [34, 42], [46, 26], [14, 62]])
        for (let i = 0; i < 7; i++) {
          const a = -Math.PI + (i * Math.PI) / 6;
          s += `<path d="M${x} ${y} L${f1(x + Math.cos(a) * 8)} ${f1(y + Math.sin(a) * 8)}" stroke="${C.jadeLight}" stroke-width="1.2"/>`;
        }
      for (const [x, y] of [[10, 14], [24, 22], [40, 10], [48, 52], [30, 62]]) s += `<circle cx="${x}" cy="${y}" r="1.4" fill="#fff" opacity=".85"/>`;
      break;
    case 4: // 梅
      s += '<path d="M4 72 C12 52 20 44 42 22 M22 46 C28 44 34 46 46 52 M30 36 C34 30 40 28 48 30" stroke="url(#gilt)" stroke-width="2.4" fill="none" stroke-linecap="round"/>';
      [[42, 22], [30, 34], [46, 52], [18, 52], [36, 47], [48, 30], [24, 40]].forEach((p, j) => (s += blossom(p[0], p[1], 2.3, j % 2 ? C.peony : C.light)));
      break;
    case 5: // 兰
      s += '<path d="M24 72 C20 50 8 36 4 20 M26 72 C28 50 40 36 52 30 M25 72 C26 56 30 44 28 24 M24 72 C18 60 12 56 6 54" stroke="url(#gilt)" stroke-width="1.9" fill="none" stroke-linecap="round"/>';
      for (const p of [[29, 22], [8, 30], [44, 32]])
        s += `<g fill="${C.peony}"><ellipse cx="${p[0] + 2}" cy="${p[1]}" rx="5" ry="2.4" transform="rotate(-30 ${p[0] + 2} ${p[1]})"/><ellipse cx="${p[0] - 2}" cy="${p[1] - 2}" rx="5" ry="2.4" transform="rotate(40 ${p[0] - 2} ${p[1] - 2})"/></g><circle cx="${p[0]}" cy="${p[1]}" r="1.4" fill="${C.coral}"/>`;
      break;
    case 6: // 竹
      [14, 27, 40].forEach((x, i) => (s += `<rect x="${x - 3}" y="${15 + i * 4}" width="6" height="54" rx="3" fill="url(#gilt)"/><rect x="${x - 3.6}" y="${40 + i * 2}" width="7.2" height="2" fill="${C.jadeDark}"/>`));
      s += `<g fill="${G}"><path d="M27 20 q12 -6 24 -4 q-12 4 -24 4z"/><path d="M14 28 q-10 -6 -14 -2 q8 2 14 2z"/><path d="M40 34 q10 0 14 6 q-10 -2 -14 -6z"/></g>`;
      break;
    default: // 菊
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12, x = 27 + Math.cos(a) * 10, y = 34 + Math.sin(a) * 10;
        s += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="7.5" ry="2.1" transform="rotate(${i * 15} ${f1(x)} ${f1(y)})" fill="${i % 2 ? C.giltLt : '#e98a3a'}"/>`;
      }
      s += `<circle cx="27" cy="34" r="5.5" fill="${C.coral}" stroke="${G}" stroke-width=".8"/><path d="M27 46 C26 56 22 64 16 72 M24 58 q-6 -2 -10 2 q6 0 10 -2z" stroke="url(#gilt)" stroke-width="2" fill="none"/>`;
  }
  if (lv === 1) s += `<rect x="42" y="2" width="11" height="11" rx="1" fill="${C.red}"/>` + txt(47.5, 11.4, 8.5, C.light, FLOWER[n]);
  else if (lv === 3) s = `<g opacity=".55">${s}</g>` + txt(27, 50, 34, C.giltLt, FLOWER[n]);
  return s;
}

function suitOfKind(k: number): Suit {
  if (k < 9) return 'lacq';
  if (k < 18) return 'porc';
  if (k < 27) return 'paper';
  if (k < 34) return 'imp';
  return 'black';
}
function art(k: number, lv: L) {
  if (k < 9) return wan(k + 1, lv);
  if (k < 18) return dots(k - 8, lv);
  if (k < 27) return bamboo(k - 17, lv);
  if (k < 31) return wind(k - 27, lv);
  if (k === 31) return zhong(lv);
  if (k === 32) return fa(lv);
  if (k === 33) return bai(lv);
  return flower(k - 34, lv);
}
/** 极繁框：材质满底 + 底纹 + 描金斜角框 + 四角卷草 + 内细线 */
function ornate(suit: Suit, lv: L) {
  let s = `<rect x="2" y="2" width="60" height="82" rx="8" fill="url(#g${suit})"/><rect x="5" y="5" width="54" height="76" rx="5" fill="url(#d${suit})"/>`;
  if (lv === 3) return s + `<rect x="3.5" y="3.5" width="57" height="79" rx="6.5" fill="none" stroke="url(#gilt)" stroke-width="2"/>`;
  s += `<rect x="4.2" y="4.2" width="55.6" height="77.6" rx="5.5" fill="none" stroke="url(#gilt)" stroke-width="${lv === 1 ? 1.8 : 2.2}"/>`;
  if (lv === 1) {
    s += `<rect x="6.8" y="6.8" width="50.4" height="72.4" rx="3.5" fill="none" stroke="${DARK[suit] ? C.giltHi : suit === 'paper' ? C.jadeLight : C.red}" stroke-width=".45"/>`;
    const corner = 'M0 8 C0 2 2 0 8 0 C6 2 4.5 3.5 4.5 5.5 C2.5 5.5 2 6.5 2 8 Z';
    for (const c of [[4, 4, 0], [60, 4, 90], [60, 82, 180], [4, 82, 270]])
      s += `<g transform="translate(${c[0]} ${c[1]}) rotate(${c[2]})"><path d="${corner}" fill="url(#gilt)"/><circle cx="3.4" cy="3.4" r="1.1" fill="${suit === 'lacq' ? C.emerald : C.red}"/></g>`;
    s += '<circle cx="32" cy="4.2" r="1.6" fill="url(#gilt)"/><circle cx="32" cy="81.8" r="1.6" fill="url(#gilt)"/>';
  }
  return s;
}
/** 牌面本身（64×86 坐标，顶面 y 2..84） */
function faceBody(k: number, lv: L) {
  const suit = suitOfKind(k);
  return ornate(suit, lv) +
    `<path d="M6 80 V10 Q6 6 10 6 H54" stroke="#fff" stroke-opacity="${DARK[suit] ? 0.3 : 0.9}" stroke-width="1.3" fill="none"/>` +
    '<path d="M58 8 V76 Q58 80 54 80 H10" stroke="#000" stroke-opacity=".25" stroke-width="1.1" fill="none"/>' +
    `<g transform="translate(5 5)"${lv === 3 ? '' : ' filter="url(#eng)"'}>${art(k, lv)}</g>` +
    (lv < 3 ? '<path d="M8 6 H56 Q60 6 60 12 V24 Q32 30 4 22 V12 Q4 6 8 6Z" fill="url(#gloss)" opacity=".45"/>' : '');
}
function backBody(lv: L) {
  let face = '';
  if (lv === 3) face = '<rect x="7" y="7" width="50" height="72" rx="5" fill="none" stroke="url(#gilt)" stroke-width="2.6"/><rect x="25" y="36" width="14" height="14" transform="rotate(45 32 43)" fill="url(#gilt)"/>';
  else
    face = '<rect x="5" y="5" width="54" height="76" rx="5" fill="url(#dlacq)"/>' +
      '<rect x="7" y="7" width="50" height="72" rx="5" fill="none" stroke="url(#gilt)" stroke-width="1.8"/>' +
      '<rect x="10" y="10" width="44" height="66" rx="3" fill="none" stroke="#f0d48a" stroke-width=".5"/>' +
      '<g fill="none" stroke="url(#gilt)" stroke-width="1.6"><circle cx="32" cy="33" r="9"/><circle cx="32" cy="53" r="9"/><circle cx="22" cy="43" r="9"/><circle cx="42" cy="43" r="9"/></g>' +
      `<rect x="27" y="38" width="10" height="10" transform="rotate(45 32 43)" fill="url(#gilt)"/><circle cx="32" cy="43" r="2.2" fill="${C.emerald}"/>` +
      '<path d="M10 10 q9 0 9 9 M54 10 q-9 0 -9 9 M10 76 q9 0 9 -9 M54 76 q-9 0 -9 -9" stroke="url(#gilt)" stroke-width="1.4" fill="none"/>' +
      '<circle cx="32" cy="15" r="2" fill="url(#gilt)"/><circle cx="32" cy="71" r="2" fill="url(#gilt)"/>';
  return '<rect x="2" y="2" width="60" height="82" rx="8" fill="url(#glacq)"/>' +
    '<path d="M6 80 V10 Q6 6 10 6 H54" stroke="#fff" stroke-opacity=".25" stroke-width="1.3" fill="none"/>' + face +
    '<path d="M8 6 H56 Q60 6 60 12 V24 Q32 30 4 22 V12 Q4 6 8 6Z" fill="url(#gloss)" opacity=".3"/>';
}

export type TileVariant = 'face' | 'laid' | 'back' | 'laidBack' | 'wallSide';
const wrap = (vb: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${DEFS}${body}</svg>`;

/** 竖立的牌（手牌、弃牌、副露）：64×96，上 84 为牌面，下方露出侧面 */
function standing(body: string, sideCol: string) {
  return wrap('0 0 64 96',
    '<ellipse cx="32" cy="92" rx="30" ry="3.6" fill="#000" opacity=".45"/>' +
    `<rect x="2" y="10" width="60" height="82" rx="8" fill="${sideCol}"/><rect x="2" y="10" width="60" height="82" rx="8" fill="url(#side)"/>` +
    `<rect x="2" y="7.5" width="60" height="80" rx="8" fill="${sideCol === C.back ? C.shade : C.ivory}"/>` + body);
}
/** 躺牌：牌面纵向压到 0.74，前侧厚度 = 牌宽 × 0.34（上 58% 象牙 + 下 42% 牌背色） */
const LAID_FACE = 0.74, LAID_DEPTH = 64 * 0.34;
function laid(body: string) {
  const top = 84 * LAID_FACE, d = LAID_DEPTH, iv = d * 0.58;
  return wrap(`0 0 64 ${f1(top + d + 5)}`,
    `<ellipse cx="32" cy="${f1(top + d + 1.5)}" rx="31" ry="3.4" fill="#000" opacity=".5"/>` +
    `<rect x="2" y="${f1(top - 8)}" width="60" height="${f1(d + 8)}" rx="7" fill="${C.back}"/>` +
    `<rect x="2" y="${f1(top - 8)}" width="60" height="${f1(iv + 8)}" rx="7" fill="url(#laid)"/>` +
    `<rect x="2" y="${f1(top + iv - 1)}" width="60" height="1.2" fill="#000" opacity=".25"/>` +
    `<rect x="2" y="${f1(top - 8)}" width="60" height="${f1(d + 8)}" rx="7" fill="url(#edge)"/>` +
    `<g transform="scale(1 ${LAID_FACE})">${body}</g>` +
    `<path d="M7 ${f1(top - 0.2)} H57" stroke="#fff" stroke-opacity=".75" stroke-width="1"/>`);
}
/** 上下家牌墙：侧看的一墩牌（44×30）：顶面朱漆 + 金边 + 菱形，下沿象牙夹层与牌背 */
function wallSide() {
  return wrap('0 0 44 30',
    '<rect x="1" y="6" width="42" height="23" rx="4" fill="' + C.back + '"/><rect x="1" y="16" width="42" height="5" fill="' + C.ivory + '" opacity=".85"/>' +
    '<rect x="1" y="1" width="42" height="17" rx="4" fill="url(#glacq)"/><rect x="3" y="3" width="38" height="13" rx="2.5" fill="none" stroke="url(#gilt)" stroke-width="1.3"/>' +
    '<path d="M18 11 L22 7 L26 11 L22 15Z" fill="url(#gilt)"/><path d="M5 3.5 H39" stroke="#fff" stroke-opacity=".3" stroke-width="1"/>');
}

export function tileSVG(k: number | null, level: L, variant: TileVariant): string {
  if (variant === 'wallSide') return wallSide();
  if (k === null || variant === 'back') return standing(backBody(level), C.ivory);
  if (variant === 'laidBack') return laid(backBody(level));
  return variant === 'laid' ? laid(faceBody(k, level)) : standing(faceBody(k, level), C.back);
}

const cache = new Map<string, string>();
export function tileUri(k: number | null, level: L = 1, variant: TileVariant = 'face'): string {
  const key = `${k}|${level}|${variant}`;
  let u = cache.get(key);
  if (!u) {
    u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(tileSVG(k, level, variant));
    cache.set(key, u);
  }
  return u;
}
/** 按像素宽度自动选择 LOD（L1 ≥ 46，L2 ≥ 30，否则 L3） */
/** 细节档位按「实际物理像素」选：大屏 / 高清电视上同样的逻辑宽度画得更细 */
let lodBoost = 1;
export function setLodBoost(k: number) { lodBoost = Math.max(0.8, Math.min(2.5, k)); }
export const lodFor = (w: number): L => { const x = w * lodBoost; return x >= 46 ? 1 : x >= 30 ? 2 : 3; };
/** 牌的高宽比（含厚度） */
export const TILE_RATIO = { face: 96 / 64, laid: (84 * LAID_FACE + LAID_DEPTH + 5) / 64, wallSide: 30 / 44 };
