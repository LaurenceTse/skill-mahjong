// 牌的 DOM 表示：每种 牌种 × LOD × 变体 只生成一次 SVG，转成 Blob URL 复用（DOM 字符串短、解码图共享）。
import { TILE_RATIO, TileVariant, lodFor, tileSVG } from './tileart';

const urls = new Map<string, string>();
export function tileSrc(k: number | null, w: number, variant: TileVariant = 'face', level?: 1 | 2 | 3): string {
  const lv = level ?? lodFor(w);
  const key = `${k}|${lv}|${variant}`;
  let u = urls.get(key);
  if (!u) {
    const svg = tileSVG(k, lv, variant);
    try {
      u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    } catch {
      u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    urls.set(key, u);
  }
  return u;
}

export function tileH(w: number, variant: TileVariant = 'face') {
  return Math.round(w * (variant === 'laid' || variant === 'laidBack' ? TILE_RATIO.laid : variant === 'wallSide' ? TILE_RATIO.wallSide : TILE_RATIO.face));
}

/** <img> 牌；k = null 画牌背 */
export function tileHTML(k: number | null, w: number, cls = '', attrs = '', variant?: TileVariant, level?: 1 | 2 | 3): string {
  const v: TileVariant = variant ?? (k === null ? 'back' : 'face');
  return `<img class="tile ${cls}" src="${tileSrc(k, w, v, level)}" width="${w}" height="${tileH(w, v)}" draggable="false" alt="" ${attrs}>`;
}

/** 预热：开局前把常用尺寸的牌面先生成好，避免首帧卡顿 */
export function warmTiles(widths: number[]) {
  for (const w of widths) for (let k = 0; k < 42; k++) tileSrc(k, w);
  tileSrc(null, 22, 'back');
  tileSrc(null, 20, 'wallSide');
}
