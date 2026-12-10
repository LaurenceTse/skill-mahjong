// 牌桌坐标（视觉稿 Spec「牌桌元素坐标」与 Pad 画板）。单位：舞台逻辑 pt。
// 座位：0 我（下）· 1 下家（右）· 2 对家（上）· 3 上家（左）
import type { StageGeo } from './stage';

export interface RiverBox { x: number; y: number; w: number; per: number; rows: number; align: 'l' | 'r'; hmax?: number }
export interface PlaqueBox { x: number; y: number; align: 'l' | 'r' }
export interface Layout {
  geo: StageGeo;
  W: number; H: number; S: number; B: number; cx: number; pad: boolean;
  tileHandMax: number; tileHandMin: number; river: number; riverCompact: number; wall: number; oppMeld: number; compass: number;
  band: { x: number; y: number; w: number; h: number };
  hud: { pillX: number; pillY: number; pillH: number; plaqueY: number; plaqueH: number; autoX: number; menuX: number; btnY: number; btnW: number; btnH: number };
  wallTop: { x: number; y: number; n: number };
  wallSide: { xL: number; xR: number; y: number; n: number; step: number; w: number };
  plaques: PlaqueBox[];
  rivers: RiverBox[];
  compassAt: { x: number; y: number };
  omeld: { x: number; y: number; align: 'l' | 'r' }[];
  ting: { x: number; y: number };
  actions: { right: number; cy: number };
  handBottom: number;
  handSide: number; // 手牌区左右各留
  skillPanel: { x: number; y: number; w: number } | null;
  fingerZone: { x0: number; x1: number; y0: number };
}

export function computeLayout(geo: StageGeo): Layout {
  const { W, H, S, B, pad } = geo;
  const cx = W / 2;
  if (!pad) {
    const river = 34;
    return {
      geo, W, H, S, B, cx, pad,
      tileHandMax: 52, tileHandMin: 44, river, riverCompact: 28, wall: 22, oppMeld: 21, compass: 84,
      band: { x: S, y: 40, w: W - 2 * S, h: H - 40 - 8 },
      hud: { pillX: S + 8, pillY: 8, pillH: 24, plaqueY: 3, plaqueH: 34, autoX: W - S - 104, menuX: W - S - 52, btnY: 6, btnW: 44, btnH: 28 },
      wallTop: { x: cx - 150, y: 50, n: 13 },
      wallSide: { xL: S + 13, xR: W - S - 13 - 20, y: 90, n: 12, step: 14, w: 20 },
      plaques: [
        { x: S + 45, y: 236, align: 'l' },
        { x: W - S - 45, y: 84, align: 'r' },
        { x: cx + 160, y: 50, align: 'l' },
        { x: S + 45, y: 84, align: 'l' },
      ],
      rivers: [
        // hmax：该家牌河可用的最大高度；牌多时在此范围内缩牌、压行
        // 与 2.1 相同的牌河位置/宽度（不侵入对家、上下家的明牌区）；hmax：牌多时只在本区域内纵向压行
        { x: cx - 106, y: 222, w: 212, per: 6, rows: 1, align: 'l', hmax: 80 },
        { x: cx + 48, y: 130, w: 106, per: 3, rows: 2, align: 'l', hmax: 88 },
        { x: cx - 106, y: 82, w: 212, per: 6, rows: 1, align: 'l', hmax: 50 },
        { x: cx - 155, y: 130, w: 106, per: 3, rows: 2, align: 'r', hmax: 88 },
      ],
      compassAt: { x: cx - 42, y: 134 },
      omeld: [
        { x: 0, y: 0, align: 'l' },
        { x: W - S - 45, y: 126, align: 'r' },
        { x: cx - 160, y: 50, align: 'r' },
        { x: S + 45, y: 126, align: 'l' },
      ],
      ting: { x: cx + 264, y: 240 },
      actions: { right: W - S - 8, cy: 180 },
      handBottom: H - Math.max(B, 8),
      handSide: S + 8,
      skillPanel: null,
      fingerZone: { x0: 0.2 * W, x1: 0.8 * W, y0: 234 },
    };
  }
  // Pad：p1 画板（1180×820）
  const river = 52;
  const top = 66;
  return {
    geo, W, H, S, B, cx, pad,
    tileHandMax: 64, tileHandMin: 52, river, riverCompact: 40, wall: 26, oppMeld: 31, compass: 162,
    band: { x: S + 14, y: top, w: W - 2 * S - 28, h: H - top - 14 },
    hud: { pillX: S + 21, pillY: 15, pillH: 32, plaqueY: 8, plaqueH: 48, autoX: W - S - 150, menuX: W - S - 86, btnY: 15, btnW: 54, btnH: 34 },
    wallTop: { x: cx - 175, y: 85, n: 13 },
    wallSide: { xL: S + 37, xR: W - S - 37 - 24, y: 128, n: 13, step: 17.5, w: 24 },
    plaques: [
      { x: S + 76, y: 622, align: 'l' },
      { x: W - S - 78, y: 146, align: 'r' },
      { x: cx + 197, y: 82, align: 'l' },
      { x: S + 79, y: 146, align: 'l' },
    ],
    rivers: [
      { x: cx - 157, y: 496, w: 320, per: 6, rows: 2, align: 'l' },
      { x: cx + 96, y: 324, w: 160, per: 3, rows: 3, align: 'l' },
      { x: cx - 157, y: 148, w: 320, per: 6, rows: 2, align: 'l' },
      { x: cx - 251, y: 324, w: 160, per: 3, rows: 3, align: 'r' },
    ],
    compassAt: { x: cx - 81, y: 321 },
    omeld: [
      { x: 0, y: 0, align: 'l' },
      { x: W - S - 78, y: 208, align: 'r' },
      { x: cx - 190, y: 85, align: 'r' },
      { x: S + 83, y: 208, align: 'l' },
    ],
    ting: { x: W - S - 47, y: 470 },
    actions: { right: W - S - 30, cy: 410 },
    handBottom: H - Math.max(B, 30),
    handSide: S + 100,
    skillPanel: { x: S + 34, y: 606, w: 196 },
    fingerZone: { x0: 0.2 * W, x1: 0.8 * W, y0: 0.6 * H },
  };
}
