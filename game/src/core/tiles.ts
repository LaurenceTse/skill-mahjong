// 牌种编号（kind）：
//   0-8   万 1-9
//   9-17  筒 1-9
//   18-26 条 1-9
//   27-30 东南西北
//   31-33 中发白（上海规则：进花牌区）
//   34-41 春夏秋冬梅兰竹菊
// 每张实体牌有唯一 id（0-143），kindOf(id) 得到牌种。

export const N_KINDS = 42;
export const N_PLAY = 31; // 可组成面子的牌种：数牌 + 风牌
export const TOTAL_TILES = 144;

export type Suit = 0 | 1 | 2; // 万 筒 条

const KIND_OF: number[] = [];
for (let k = 0; k < 34; k++) for (let c = 0; c < 4; c++) KIND_OF.push(k);
for (let k = 34; k < 42; k++) KIND_OF.push(k);

export function kindOf(id: number): number {
  return KIND_OF[id];
}

export const isSuited = (k: number) => k < 27;
export const isWind = (k: number) => k >= 27 && k <= 30;
export const isDragon = (k: number) => k >= 31 && k <= 33;
export const isFlowerKind = (k: number) => k >= 31;
export const suitOf = (k: number): Suit => Math.floor(k / 9) as Suit;
export const rankOf = (k: number) => (k % 9) + 1;
export const kindFrom = (suit: number, rank: number) => suit * 9 + rank - 1;

const SUIT_NAMES = ['万', '筒', '条'];
const NUM_CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const HONOR_NAMES = ['东', '南', '西', '北', '中', '发', '白', '春', '夏', '秋', '冬', '梅', '兰', '竹', '菊'];

export function kindName(k: number): string {
  if (k < 27) return NUM_CN[k % 9] + SUIT_NAMES[suitOf(k)];
  return HONOR_NAMES[k - 27];
}
export const suitName = (s: number) => SUIT_NAMES[s];

export function allTileIds(): number[] {
  return Array.from({ length: TOTAL_TILES }, (_, i) => i);
}

export function countsOf(ids: number[]): number[] {
  const c = new Array(N_PLAY).fill(0);
  for (const id of ids) {
    const k = kindOf(id);
    if (k < N_PLAY) c[k]++;
  }
  return c;
}

export function sortIds(ids: number[]): number[] {
  return ids.slice().sort((a, b) => kindOf(a) - kindOf(b) || a - b);
}
