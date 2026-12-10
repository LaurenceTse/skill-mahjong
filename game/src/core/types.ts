import type { Pattern } from './melds';

export type MeldKind = 'chi' | 'peng' | 'mgang' | 'agang' | 'bgang';

export interface Meld {
  type: MeldKind;
  pattern: Pattern;
  tiles: number[]; // 实体牌 id
  from: number | null; // 被吃碰杠的座位
  claimed: number | null; // 接来的那张牌 id
  faceDown?: number[]; // 枯木逢春的实体替代牌，背面朝上
}

export interface DiscardEntry {
  id: number;
  flipped: boolean; // 都市失忆：翻面
  sealedBy?: number;
}

export type CountdownType = 'huaxian' | 'duixian' | 'ranshi';
export interface Countdown {
  type: CountdownType;
  left: number;
  suit?: number;
  failed: boolean;
}

export interface PlayerState {
  seat: number;
  qiao: boolean;
  qiaoWaits: number[];
  role: string | null;
  hand: number[];
  melds: Meld[];
  flowers: number[];
  discards: DiscardEntry[];
  sealed: number[]; // 镜花水月封存
  wins: number; // 本盘胡牌次数（续战模式）
  out: boolean; // 已退出本盘
  revealed: number[]; // 公开的手牌（树大招风）
  lockTarget: number | null; // 画地为牢
  claimsFrom: number[]; // claimsFrom[x]：我吃碰杠过 x 的弃牌次数
  countdown: Countdown | null;
  noSevenPairs: boolean;
  noFlush: boolean;
  flowersVoid: boolean;
  uncalledDiscards: number;
  callsMade: number;
  extraDrawUsed: boolean;
}

export type SelfOpt =
  | { type: 'zimo' }
  | { type: 'qiao' }
  | { type: 'angang'; kind: number }
  | { type: 'bgang'; meldIndex: number; id: number }
  | { type: 'declare'; what: 'duixian' | 'ranshi'; suit?: number; meldIndex?: never }
  | { type: 'declare'; what: 'kumu'; meldIndex: number; suit?: never };

export type ClaimOpt =
  | { type: 'hu'; seal?: boolean }
  | { type: 'gang' }
  | { type: 'peng'; use: number[]; pattern: Pattern }
  | { type: 'chi'; use: number[]; pattern: Pattern };

export interface ScoreStep {
  kind: 'hua' | 'mult';
  label: string;
  value: number; // 花：加多少；倍：乘多少
  skill?: boolean;
  tiles?: number[]; // 相关牌种（可选，用于高亮）
}

export interface Features {
  sevenPairs: boolean;
  pengpeng: boolean;
  qing: boolean;
  hun: boolean;
  ziyise: boolean;
  menqing: boolean;
  diaoche: boolean;
  noFlower: boolean;
  triSets: number;
  sum15Sets: number;
  allKinds: number[]; // 手牌+明牌的所有牌种（含重复）
  meldPatterns: Pattern[]; // 全部面子（明+暗）
  pair: number;
}

export interface Breakdown {
  capped?: boolean;
  steps: ScoreStep[];
  hua: number;
  mult: number;
  value: number;
  title: string; // 主牌型名
  features: Features;
}

export interface WinCtx {
  seat: number;
  tile: number; // 胡的那张牌 id
  selfDraw: boolean;
  from: number | null;
  gangFlower: boolean;
  lastTile: boolean;
  robbing: boolean;
  heaven: boolean;
  earth: boolean;
}

export interface WinCancellation {
  seat: number;
  skill: string;
  ids: number[];
  draws?: number;
}

export interface Payment {
  from: number;
  to: number;
  amount: number;
  notes: string[];
  /** 包三口：原本该付钱的被包者 */
  baoFor?: number;
}

export interface WinRecord {
  ctx: WinCtx;
  breakdown: Breakdown;
  payments: Payment[];
  special?: string; // 特殊结算说明（如庄家催命）
}

export interface HandResult {
  wins: WinRecord[];
  deltas: number[];
  drawGame: boolean;
  dealerWon: boolean;
  firstWinner: number | null;
}
