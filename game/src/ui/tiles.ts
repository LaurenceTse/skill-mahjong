// 原创牌面：全部用 SVG 程序绘制（不依赖外部图片与系统麻将字形）
import { kindName, rankOf, suitOf } from '../core/tiles';

const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const INK = '#1d2a3a';
const RED = '#c0262d';
const GREEN = '#1b7a4b';
const BLUE = '#1f5fa8';
const FONT = `'Noto Serif SC','Songti SC','STKaiti','KaiTi','Noto Serif CJK SC',serif`;

const W = 60;
const H = 80;

function wrap(inner: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${inner}</svg>`;
}
function text(x: number, y: number, s: string, size: number, fill: string, weight = 700) {
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="middle" dominant-baseline="central">${s}</text>`;
}

// 万：数字 + 萬
function wan(r: number) {
  return wrap(text(30, 24, NUM[r - 1], 26, INK, 800) + text(30, 57, '萬', 28, RED, 800));
}

// 筒：圆点布局
const DOT_POS: Record<number, [number, number][]> = {
  1: [[30, 40]],
  2: [[30, 22], [30, 58]],
  3: [[16, 18], [30, 40], [44, 62]],
  4: [[18, 22], [42, 22], [18, 58], [42, 58]],
  5: [[18, 20], [42, 20], [30, 40], [18, 60], [42, 60]],
  6: [[19, 16], [41, 16], [19, 40], [41, 40], [19, 64], [41, 64]],
  7: [[15, 13], [30, 21], [45, 29], [19, 48], [41, 48], [19, 67], [41, 67]],
  8: [[19, 12], [41, 12], [19, 30], [41, 30], [19, 50], [41, 50], [19, 68], [41, 68]],
  9: [[15, 16], [30, 16], [45, 16], [15, 40], [30, 40], [45, 40], [15, 64], [30, 64], [45, 64]],
};
function dotColor(r: number, i: number) {
  if (r === 1) return RED;
  if (r === 2) return BLUE;
  if (r === 3) return [BLUE, RED, GREEN][i];
  if (r === 5 && i === 2) return RED;
  if (r === 7) return i < 3 ? GREEN : RED;
  if (r === 9) return [BLUE, RED, GREEN][Math.floor(i / 3)];
  return i % 2 === 0 ? BLUE : GREEN;
}
function tong(r: number) {
  const rad = r === 1 ? 19 : r <= 2 ? 11 : r <= 5 ? 9.5 : r <= 6 ? 8.5 : 7.6;
  let s = '';
  DOT_POS[r].forEach(([x, y], i) => {
    const c = dotColor(r, i);
    s += `<circle cx="${x}" cy="${y}" r="${rad}" fill="none" stroke="${c}" stroke-width="${rad * 0.28}"/>`;
    s += `<circle cx="${x}" cy="${y}" r="${rad * 0.48}" fill="${c}"/>`;
    s += `<circle cx="${x}" cy="${y}" r="${rad * 0.16}" fill="#fff"/>`;
    if (r === 1) s += `<circle cx="${x}" cy="${y}" r="${rad * 0.75}" fill="none" stroke="${GREEN}" stroke-width="1.6" stroke-dasharray="3 2.4"/>`;
  });
  return wrap(s);
}

// 条：竹节
const STICK_POS: Record<number, [number, number, string?][]> = {
  2: [[30, 22], [30, 58]],
  3: [[30, 22], [18, 58], [42, 58]],
  4: [[19, 22], [41, 22], [19, 58], [41, 58]],
  5: [[17, 22], [43, 22], [30, 40, RED], [17, 58], [43, 58]],
  6: [[15, 22], [30, 22], [45, 22], [15, 58], [30, 58], [45, 58]],
  7: [[30, 14, RED], [15, 40], [30, 40], [45, 40], [15, 66], [30, 66], [45, 66]],
  8: [[13, 22], [24, 22], [36, 22], [47, 22], [13, 58], [24, 58], [36, 58], [47, 58]],
  9: [[15, 14, RED], [30, 14], [45, 14, RED], [15, 40, RED], [30, 40], [45, 40, RED], [15, 66, RED], [30, 66], [45, 66, RED]],
};
function stick(x: number, y: number, h: number, c: string) {
  const w = 6.4;
  return (
    `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="3" fill="${c}"/>` +
    `<rect x="${x - w / 2 - 0.8}" y="${y - 1.2}" width="${w + 1.6}" height="2.4" rx="1.2" fill="${c}" opacity=".9"/>` +
    `<line x1="${x}" y1="${y - h / 2 + 2.5}" x2="${x}" y2="${y + h / 2 - 2.5}" stroke="#fff" stroke-width="1" opacity=".55"/>`
  );
}
function tiao(r: number) {
  if (r === 1) {
    // 一条：一枝竹 + 竹叶（原创图案）
    let s = stick(30, 42, 52, GREEN);
    s += `<path d="M31 24 q14 -10 20 -4 q-8 2 -20 8z" fill="${GREEN}"/>`;
    s += `<path d="M29 36 q-14 -10 -20 -3 q8 2 20 7z" fill="${GREEN}" opacity=".85"/>`;
    s += `<circle cx="30" cy="12" r="4.5" fill="${RED}"/>`;
    return wrap(s);
  }
  const h = r >= 7 ? 20 : 26;
  let s = '';
  for (const [x, y, c] of STICK_POS[r]) s += stick(x, y, h, c || GREEN);
  return wrap(s);
}

function honor(k: number) {
  const ch = kindName(k);
  if (k >= 27 && k <= 30) return wrap(text(30, 42, ['東', '南', '西', '北'][k - 27], 40, INK, 900));
  if (k === 31) return wrap(text(30, 42, '中', 44, RED, 900));
  if (k === 32) return wrap(text(30, 42, '發', 40, GREEN, 900));
  if (k === 33)
    return wrap(
      `<rect x="11" y="13" width="38" height="54" rx="4" fill="none" stroke="${BLUE}" stroke-width="3.5"/>` +
        `<rect x="17" y="19" width="26" height="42" rx="2" fill="none" stroke="${BLUE}" stroke-width="1.5"/>`,
    );
  // 花牌
  const idx = k - 34;
  const color = idx < 4 ? RED : [BLUE, GREEN, GREEN, '#b8860b'][idx - 4];
  const petals = Array.from({ length: 5 }, (_, i) => {
    const a = (i * 72 * Math.PI) / 180;
    return `<circle cx="${30 + Math.cos(a) * 6}" cy="${60 + Math.sin(a) * 6}" r="4" fill="${color}" opacity=".35"/>`;
  }).join('');
  return wrap(petals + text(30, 30, ch, 30, color, 900) + text(50, 70, String((idx % 4) + 1), 11, color, 700));
}

const cache = new Map<number, string>();
export function faceUri(k: number): string {
  let u = cache.get(k);
  if (!u) {
    let svg: string;
    if (k < 27) {
      const s = suitOf(k);
      const r = rankOf(k);
      svg = s === 0 ? wan(r) : s === 1 ? tong(r) : tiao(r);
    } else svg = honor(k);
    u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    cache.set(k, u);
  }
  return u;
}

export function tileHTML(k: number | null, cls = '', attrs = ''): string {
  if (k === null) return `<div class="tile back ${cls}" ${attrs}></div>`;
  return `<div class="tile ${cls}" ${attrs}><img src="${faceUri(k)}" alt="${kindName(k)}" draggable="false"></div>`;
}
