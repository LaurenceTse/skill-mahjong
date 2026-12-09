// 配乐：播放预先生成的曲目（public/music/manifest.json），同一状态内随机换曲并交叉淡入淡出。
// 曲目缺失或加载失败时返回 false，由调用方退回合成器。
import type { MusicState } from './synthesis';

type TrackManifest = Partial<Record<Exclude<MusicState, 'off'>, string[]>>;
const FADE = 1.6;
const ONE_SHOT: MusicState[] = ['win', 'lose'];
const base = () => `${(import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'}music/`;

export class TrackPlayer {
  private manifest?: Promise<TrackManifest | null>;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private current?: { src: AudioBufferSourceNode; gain: GainNode; state: MusicState; file: string };
  private state: MusicState = 'off';
  private token = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private ctx: AudioContext, private out: AudioNode) {}

  private getManifest() {
    if (!this.manifest) {
      this.manifest = fetch(base() + 'manifest.json')
        .then((r) => (r.ok ? (r.json() as Promise<TrackManifest>) : null))
        .catch(() => null);
    }
    return this.manifest;
  }
  private load(file: string) {
    let t = this.buffers.get(file);
    if (!t) {
      t = fetch(base() + file)
        .then(async (r) => (r.ok ? this.ctx.decodeAudioData(await r.arrayBuffer()) : null))
        .catch(() => null);
      this.buffers.set(file, t);
    }
    return t;
  }
  /** 预热：先把标题与牌桌的曲目解码好 */
  async preload() {
    const m = await this.getManifest();
    if (!m) return;
    for (const s of ['title', 'table'] as const) for (const f of m[s] ?? []) void this.load(f);
  }
  /** 是否有该状态的曲目（无则调用方用合成器） */
  async has(state: MusicState) {
    if (state === 'off') return true;
    const m = await this.getManifest();
    return !!m?.[state]?.length;
  }
  private fadeOut(at = this.ctx.currentTime) {
    const c = this.current;
    if (!c) return;
    this.current = undefined;
    const g = c.gain.gain;
    g.cancelScheduledValues(at);
    g.setValueAtTime(g.value, at);
    g.linearRampToValueAtTime(0, at + FADE);
    try { c.src.stop(at + FADE + 0.05); } catch { /* already stopped */ }
    setTimeout(() => { try { c.src.disconnect(); c.gain.disconnect(); } catch { /* gone */ } }, (FADE + 0.3) * 1000);
  }
  async change(state: MusicState): Promise<boolean> {
    if (state === this.state && (this.current || state === 'off')) return true;
    this.state = state;
    const token = ++this.token;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (state === 'off') {
      this.fadeOut();
      return true;
    }
    const m = await this.getManifest();
    const list = m?.[state];
    if (!list?.length) {
      this.fadeOut();
      return false;
    }
    await this.play(state, list, token);
    return true;
  }
  private async play(state: MusicState, list: string[], token: number) {
    const prev = this.current?.file;
    const pool = list.length > 1 ? list.filter((f) => f !== prev) : list;
    const file = pool[Math.floor(Math.random() * pool.length)];
    const buf = await this.load(file);
    if (token !== this.token || !buf) return;
    const now = this.ctx.currentTime;
    this.fadeOut(now);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + (ONE_SHOT.includes(state) ? 0.05 : FADE));
    src.connect(gain).connect(this.out);
    src.start(now);
    this.current = { src, gain, state, file };
    if (ONE_SHOT.includes(state)) return;
    // 曲尾前交叉淡入下一首（同一状态内随机）
    const next = Math.max(4, buf.duration - FADE - 0.2) * 1000;
    this.timer = setTimeout(() => {
      if (token === this.token) void this.play(state, list, token);
    }, next);
  }
}
