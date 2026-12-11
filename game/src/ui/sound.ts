// 声音门面：UI 只认这一层。新音频引擎（配乐 / 音效 / 唱牌）就位后按新 API 转发，否则退回旧合成器。
import * as mod from '../audio/audio';

const A: any = (mod as any).audio;

export type Sfx =
  | 'tap' | 'select' | 'draw' | 'discard' | 'clack' | 'chi' | 'peng' | 'gang' | 'hu' | 'zimo' | 'flower' | 'tick'
  | 'claimOpen' | 'pass' | 'coin' | 'mult' | 'stamp' | 'cancel' | 'lose' | 'reveal' | 'shuffle' | 'dice' | 'lottery'
  | 'skill' | 'fanfare' | 'fail' | 'nailSwap' | 'huaAdd' | 'multHit' | 'sumHit';
export type { VoiceEvent } from '../audio/index';
import type { VoiceEvent, VoiceOptions, ReactionRoles } from '../audio/index';
export type MusicState = 'title' | 'table' | 'tense' | 'win' | 'lose' | 'settle' | 'off';
export interface Persona { id: string; name: string; gender: string; age: string; pitch: string; rare?: boolean }

const FALLBACK_PERSONAS: Persona[] = [
  { id: 'bailu', name: '白露', gender: 'f', age: 'young', pitch: 'high' },
  { id: 'shen', name: '沈先生', gender: 'm', age: 'mid', pitch: 'low' },
  { id: 'arong', name: '阿蓉', gender: 'f', age: 'mid', pitch: 'high' },
  { id: 'laozhou', name: '老周', gender: 'm', age: 'old', pitch: 'low' },
  { id: 'kiki', name: 'Kiki', gender: 'x', age: 'young', pitch: 'mid' },
  { id: 'hetai', name: '何太', gender: 'f', age: 'old', pitch: 'mid' },
  { id: 'xiaolin', name: '小林', gender: 'm', age: 'mid', pitch: 'high' },
  { id: 'lu', name: '陆小姐', gender: 'f', age: 'mid', pitch: 'low' },
  { id: 'pangge', name: '胖哥', gender: 'm', age: 'young', pitch: 'low' },
  { id: 'juan', name: '鹃', gender: 'f', age: 'mid', pitch: 'low', rare: true },
];

const OLD_SFX: Record<string, () => void> = {
  tap: () => A.tap?.(), select: () => A.select?.(), draw: () => A.draw?.(), discard: () => A.clack?.(), clack: () => A.clack?.(0.6),
  chi: () => A.call?.('吃'), peng: () => A.call?.('碰'), gang: () => A.call?.('杠'), hu: () => A.hu?.(true), zimo: () => A.hu?.(true),
  flower: () => A.flower?.(), tick: () => A.tick?.(0), coin: () => A.coin?.(0), mult: () => A.mult?.(0), stamp: () => A.slam?.(),
  cancel: () => A.slam?.(true), lose: () => A.lose?.(), reveal: () => A.reveal?.(), dice: () => A.dice?.(), lottery: () => A.rollTick?.(0),
  skill: () => A.announce?.(), fanfare: () => A.fanfare?.(), fail: () => A.fail?.(),
};

export const sound = {
  init() { A.init?.(); },
  suspend() { A.suspend ? A.suspend() : A.ctx?.suspend(); },
  resume() { A.resume ? A.resume() : A.ctx?.resume(); },
  setVolumes(v: { music?: number; sfx?: number; voice?: number }) {
    if (A.setVolumes) A.setVolumes(v);
    else {
      if (v.music !== undefined) A.setMusic?.(v.music > 0);
      if (v.sfx !== undefined) A.setSfx?.(v.sfx > 0);
    }
  },
  music(state: MusicState) {
    if (A.music) return A.music(state);
    if (state === 'off') A.stopMusic?.();
    else {
      A.startMusic?.();
      A.setIntensity?.(state === 'tense' ? 1 : 0);
    }
  },
  sfx(name: Sfx, opts?: { pan?: number; intensity?: number }) {
    if (A.sfx) A.sfx(name, opts);
    else OLD_SFX[name]?.();
  },
  say(seat: number, ev: VoiceEvent, tileKind?: number, opts?: VoiceOptions): Promise<void> {
    return A.say ? Promise.resolve(A.say(seat, ev, tileKind, opts)).catch(() => {}) : Promise.resolve();
  },
  react(ev: VoiceEvent, roles: ReactionRoles): Promise<void> {
    return A.react ? Promise.resolve(A.react(ev, roles)).catch(() => {}) : Promise.resolve();
  },
  settle(maxMs?: number): Promise<void> { return A.settle ? Promise.resolve(A.settle(maxMs)).catch(() => {}) : Promise.resolve(); },
  urge(seat = 0): Promise<void> { return A.urge ? Promise.resolve(A.urge(seat)).catch(() => {}) : Promise.resolve(); },
  set quiet(v: boolean) { if (A.say) A.quiet = v; },
  set humanDeciding(v: boolean) { if ('humanDeciding' in A || A.say) A.humanDeciding = v; },
  get personas(): Persona[] { return A.personas ?? FALLBACK_PERSONAS; },
  drawCast(history: string[][]): string[] {
    if (A.drawCast) return A.drawCast(history);
    const pool = FALLBACK_PERSONAS.filter((p) => !p.rare).map((p) => p.id);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 3);
  },
  setCast(seatPersona: (string | null)[]) { A.setCast?.(seatPersona); },
};

export function personaName(id: string | null | undefined): string {
  return sound.personas.find((p) => p.id === id)?.name ?? '';
}

export function vibrate(p: number | number[]) {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* 不支持震动 */
  }
}
