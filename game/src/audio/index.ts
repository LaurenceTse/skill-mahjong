import { drawCast, personas } from './cast';
import { Synth, type MusicState, type Sfx } from './synthesis';
import { TrackPlayer } from './tracks';
export { drawCast, personas, me } from './cast';
export type { Persona } from './cast';
export type { MusicState, Sfx } from './synthesis';
export type VoiceEvent = 'discard'|'chi'|'peng'|'gang'|'hu'|'zimo'|'ting'|'flower'|'dealIn'|'beChi'|'bePeng'|'cancel'|'beCancelled'|'ally'|'betray'|'beBetrayed'|'concede'|'praise'|'gasp'|'start'|'qiao'|'beGang'|'snatch'|'beSnatched'|'qiaoReact'|'urge'|'urgeReply'|'bigSkill'|'winBig'|'loseBig'|'bao'|'baoPay';
export interface VoiceOptions { target?: number }
export interface ReactionRoles { initiator: number; target?: number }
export function relativeSeat(seat: number, target: number): 'shang' | 'dui' | 'xia' | undefined {
  if (![seat, target].every(s => Number.isInteger(s) && s >= 0 && s < 4)) return;
  return ({ 3: 'shang', 2: 'dui', 1: 'xia' } as const)[((target - seat + 4) % 4) as 1 | 2 | 3];
}
type Manifest = { personas: Record<string, Record<string, Record<string, string[]>>> };
const calls = new Set<string>(['discard', 'chi', 'peng', 'gang', 'hu', 'zimo', 'ting', 'qiao', 'flower']);
const clamp = (v: number) => Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
const voiceBase = () => `${(import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'}voices/`;
const db = (n: number) => 10 ** (n / 20);
class AudioEngine {
  ctx: AudioContext | null = null;
  readonly personas = personas;
  readonly drawCast = drawCast;
  private deciding = false;
  get humanDeciding(): boolean { return this.deciding; }
  set humanDeciding(value: boolean) {
    if (value !== this.deciding) { this.decision++; if (value) this.urgeCount = 0; }
    this.deciding = value;
    if (value && this.active?.reaction) this.stopVoice();
  }
  private decision = 0;
  private urgeCount = 0;
  private lastUrgeAt = -Infinity;
  private reactionAt = -Infinity;
  private pendingCalls = 0;
  private volumes = { music: 0.65, sfx: 0.8, voice: 1 };
  private musicBus?: GainNode;
  private sfxBus?: GainNode;
  private voiceBus?: GainNode;
  private duckBus?: GainNode;
  private effectsDuck?: GainNode;
  private synth?: Synth;
  private tracks?: TrackPlayer;
  private state: MusicState = 'off';
  private cast: (string | null)[] = ['me', null, null, null];
  private manifest?: Promise<Manifest | null>;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private active?: { source: AudioBufferSourceNode; priority: number; reaction: boolean; finish: () => void };
  private lastCall: Promise<void> = Promise.resolve();
  private inflight = new Set<Promise<unknown>>();
  /** 四家都敲后的快节奏：只留唱牌与吃碰杠胡，闲聊反应都不说 */
  quiet = false;
  private request = 0;
  private hand = 0;
  private event = 0;
  private lastReaction = new Map<string, number>();
  private used = new Map<string, number>();
  private duckUntil = 0;
  private priorityEffectUntil = 0;
  private huUntil = 0;
  init(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      const master = ctx.createGain(); master.gain.value = 0.85;
      const limiter = ctx.createDynamicsCompressor(); limiter.threshold.value = -8; limiter.knee.value = 8; limiter.ratio.value = 8; limiter.attack.value = 0.003; limiter.release.value = 0.18;
      const highpass = ctx.createBiquadFilter(); highpass.type = 'highpass'; highpass.frequency.value = 120; highpass.Q.value = 0.5;
      master.connect(highpass).connect(limiter).connect(ctx.destination);
      this.musicBus = ctx.createGain(); this.duckBus = ctx.createGain();
      this.sfxBus = ctx.createGain(); this.voiceBus = ctx.createGain(); this.effectsDuck = ctx.createGain();
      this.musicBus.connect(this.duckBus).connect(master);
      this.sfxBus.connect(this.effectsDuck).connect(master); this.voiceBus.connect(master);
      this.synth = new Synth(ctx, this.musicBus, this.sfxBus);
      this.tracks = new TrackPlayer(ctx, this.musicBus);
      void this.tracks.preload();
      this.applyVolumes(); this.music(this.state);
      this.preloadCast();
    }
    void this.ctx.resume().catch(() => {});
  }
  suspend(): void { this.stopVoice(); if (this.ctx) void this.ctx.suspend().catch(() => {}); }
  resume(): void { this.init(); }
  setVolumes(v: { music?: number; sfx?: number; voice?: number }): void {
    for (const key of ['music', 'sfx', 'voice'] as const) if (v[key] !== undefined) this.volumes[key] = clamp(v[key]!);
    if (!this.volumes.voice) this.stopVoice(); this.applyVolumes();
  }
  private applyVolumes() {
    if (!this.ctx) return;
    for (const [node, value] of [[this.musicBus, this.volumes.music * 0.46], [this.sfxBus, this.volumes.sfx], [this.voiceBus, this.volumes.voice]] as const) node?.gain.setTargetAtTime(value, this.ctx.currentTime, 0.015);
  }
  music(state: MusicState): void {
    this.state = state;
    if (!this.tracks) return void this.synth?.change(state);
    // 有生成曲目就播曲目，合成器静音；没有该状态的曲目才退回合成器
    void this.tracks.change(state).then((ok) => { if (this.state === state) this.synth?.change(ok ? 'off' : state); });
  }
  sfx(name: Sfx, opts: { pan?: number; intensity?: number } = {}): void {
    if (!this.synth || !this.volumes.sfx || this.ctx?.state !== 'running') return;
    const important = ['hu', 'zimo', 'peng', 'gang', 'cancel'].includes(name) && !opts.pan;
    if (important && this.active?.reaction) this.stopVoice();
    if (important) { this.priorityEffectUntil = this.ctx.currentTime + .7; this.effectsDuck?.gain.setTargetAtTime(1, this.ctx.currentTime, .005); }
    if (name === 'hu' || name === 'zimo') { this.huUntil = this.ctx.currentTime + 1.2; this.duck(9, 1.2); }
    // UI should call say as the tile leaves the hand. Contact is allowed to follow it by 80ms.
    const followsCall = ['discard', 'chi', 'peng', 'gang', 'hu', 'zimo'].includes(name);
    this.synth.effect(name, opts.pan, opts.intensity, followsCall ? 0.08 : 0);
  }
  private duck(amount: number, seconds: number) {
    if (!this.ctx || !this.duckBus) return;
    const now = this.ctx.currentTime, gain = this.duckBus.gain;
    if (now < this.huUntil) amount = Math.max(9, amount);
    this.duckUntil = Math.max(this.duckUntil, now + seconds);
    gain.cancelScheduledValues(now); gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(db(-amount), now + 0.04);
    gain.setValueAtTime(db(-amount), this.duckUntil);
    gain.linearRampToValueAtTime(1, this.duckUntil + 0.3);
  }
  setCast(seatPersona: (string | null)[]): void {
    this.stopVoice(); this.hand++; this.decision++; this.urgeCount = 0; this.lastReaction.clear();
    this.cast = Array.from({ length: 4 }, (_, i) => {
      if (i === 0) return 'me';
      const id = seatPersona[i]; return id === 'narrator' || personas.some(p => p.id === id) ? id! : null;
    });
    for (const [key, hand] of this.used) if (this.hand - hand > 5) this.used.delete(key);
    // Bound decoded memory to the current cast (network clips remain browser-cacheable).
    const current = new Set(this.cast.filter(Boolean));
    for (const key of this.buffers.keys()) if (!current.has(key.split('/')[0])) this.buffers.delete(key);
    this.preloadCast();
  }
  private getManifest(): Promise<Manifest | null> {
    if (!this.manifest) this.manifest = fetch(`${((import.meta as ImportMeta & {env?:{BASE_URL:string}}).env?.BASE_URL ?? '/')}voices/manifest.json`).then(r => r.ok ? r.json() as Promise<Manifest> : null).then(m => m && typeof m.personas === 'object' && m.personas !== null ? m : null).catch(() => null);
    return this.manifest;
  }
  private load(id: string, file: string): Promise<AudioBuffer | null> {
    const key = `${id}/${file}`;
    let task = this.buffers.get(key);
    if (!task) {
      task = fetch(`${((import.meta as ImportMeta & {env?:{BASE_URL:string}}).env?.BASE_URL ?? '/')}voices/${file}`).then(async r => {
        if (!r.ok || !this.ctx) return null;
        return this.ctx.decodeAudioData(await r.arrayBuffer());
      }).catch(() => { this.buffers.delete(key); return null; });
      this.buffers.set(key, task);
    }
    return task;
  }
  private preloadCast() {
    if (!this.ctx || typeof fetch === 'undefined') return;
    // 电视 / 小内存设备：不整批预解码（几十 MB PCM），用到再加载
    if (typeof document !== 'undefined' && (document.documentElement.dataset.device === 'tv' || ((navigator as any).deviceMemory ?? 8) <= 2)) return;
    const cast = [...new Set(this.cast.filter((id): id is string => !!id))];
    void this.getManifest().then(async manifest => {
      if (!manifest) return;
      const jobs = cast.flatMap(id => Object.values(manifest.personas[id] ?? {}).flatMap(group => Object.values(group ?? {}).flat().map(file => ({ id, file }))));
      // Six workers avoid a decode/network burst on Android.
      let next = 0;
      await Promise.all(Array.from({ length: 6 }, async () => {
        while (next < jobs.length) {
          const job = jobs[next++]; if (!this.cast.includes(job.id)) continue;
          await this.load(job.id, job.file);
        }
      }));
    });
  }
  private stopVoice() { this.request++; this.active?.finish(); }
  say(seat: number, ev: VoiceEvent, tileKind?: number, opts: VoiceOptions = {}): Promise<void> {
    const isCall = calls.has(ev) || ['cancel', 'betray'].includes(ev);
    if (isCall) this.pendingCalls++;
    const rel = opts.target === undefined ? undefined : relativeSeat(seat, opts.target);
    const targeted = rel && ['hu', 'gang', 'peng'].includes(ev) ? `${ev}_from_${rel}` : undefined;
    const speech = this.speak(seat, ev, tileKind, !isCall, targeted).then(() => {}).finally(() => { if (isCall) this.pendingCalls--; });
    if (isCall) this.lastCall = speech;
    return this.track(speech);
  }
  private track<T>(p: Promise<T>): Promise<T> {
    this.inflight.add(p);
    const done = () => { this.inflight.delete(p); };
    p.then(done, done);
    return p;
  }
  /** Resolves once every line already queued (calls, discards, reactions) has finished. The table waits on it before the next action. */
  async settle(maxMs = 4000): Promise<void> {
    const until = Date.now() + maxMs;
    while (this.inflight.size) {
      const left = until - Date.now(); if (left <= 0) return;
      await Promise.race([Promise.allSettled([...this.inflight]), new Promise(r => setTimeout(r, left))]);
    }
  }
  private async speak(seat: number, ev: string, tileKind: number | undefined, reaction: boolean, targeted?: string, urging = false): Promise<boolean> {
    const ctx = this.ctx, id = this.cast[seat];
    if (!ctx || ctx.state !== 'running' || !this.volumes.voice || !id) return false;
    if (this.humanDeciding && ev !== 'discard' && !urging && (reaction || seat !== 0)) return false;
    if (this.quiet && reaction) return false;
    if (reaction && (this.pendingCalls || this.active || (!urging && Date.now() - this.reactionAt < 2500))) return false;
    if (reaction && !urging && this.event - (this.lastReaction.get(id) ?? -100) < 3) return false;
    if (ev === 'discard' && (!Number.isInteger(tileKind) || tileKind! < 0 || tileKind! > 41)) return false;
    const priority = reaction ? 1 : seat === 0 ? 3 : calls.has(ev) ? 2 : 1;
    if (this.active && this.active.priority > priority) return false;
    const token = ++this.request;
    const manifest = await this.getManifest();
    if (token !== this.request || !manifest) return false;
    const groups = manifest.personas[id];
    const group = (targeted && groups?.[targeted]?.default?.length ? groups[targeted] : undefined) ?? groups?.[ev];
    const files = group?.[ev === 'discard' || ev === 'flower' && tileKind !== undefined ? String(tileKind) : 'default'] ?? group?.default;
    if (!files?.length) return false;
    const fresh = files.filter(f => this.hand - (this.used.get(f) ?? -100) >= 1);
    const available = reaction && fresh.length ? fresh : files;
    if (!available.length) return false;
    const file = available[Math.floor(Math.random() * available.length)];
    const buffer = await this.load(id, file);
    if (!buffer || token !== this.request || !this.volumes.voice || ctx.state !== 'running' || (this.humanDeciding && ev !== 'discard' && !urging && (reaction || seat !== 0))) return false;
    if (this.active && this.active.priority > priority) return false;
    if (reaction && (this.pendingCalls || this.active || (!urging && Date.now() - this.reactionAt < 2500))) return false;
    this.active?.finish();
    if (reaction) { this.reactionAt = Date.now(); this.used.set(file, this.hand); this.lastReaction.set(id, this.event); }
    const source = ctx.createBufferSource(); source.buffer = buffer;
    const pan = ctx.createStereoPanner(); pan.pan.value = [0, 0.3, 0, -0.3][seat] ?? 0;
    const distance = ctx.createGain(); distance.gain.value = seat === 2 ? 0.86 : 1;
    source.connect(pan).connect(distance).connect(this.voiceBus!);
    this.duck(ev === 'hu' || ev === 'zimo' ? 9 : 8, buffer.duration);
    // Lower-priority incidental effects sit behind speech; human calls keep their attack.
    this.effectsDuck?.gain.setTargetAtTime(ctx.currentTime < this.priorityEffectUntil ? 1 : priority === 3 ? 0.8 : 0.55, ctx.currentTime, 0.015);
    await new Promise<void>(resolve => {
      let ended = false;
      const finish = () => {
        if (ended) return; ended = true;
        source.onended = null; try { source.stop(); } catch { /* already stopped */ }
        source.disconnect(); pan.disconnect(); distance.disconnect();
        if (this.active?.source === source) this.active = undefined;
        this.effectsDuck?.gain.setTargetAtTime(1, ctx.currentTime, 0.08);
        // Cancel a long duck tail if speech is preempted.
        if (ctx.currentTime < this.huUntil) this.duck(9, this.huUntil - ctx.currentTime);
        else if (this.duckBus && ctx.currentTime < this.duckUntil) {
          const g = this.duckBus.gain; g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(g.value, ctx.currentTime); g.linearRampToValueAtTime(1, ctx.currentTime + 0.3); this.duckUntil = ctx.currentTime;
        }
        resolve();
      };
      this.active = { source, priority, reaction, finish }; source.onended = finish; source.start();
    });
    return true;
  }
  react(ev: VoiceEvent, roles: ReactionRoles): Promise<void> { return this.track(this.reactNow(ev, roles)); }
  private async reactNow(ev: VoiceEvent, roles: ReactionRoles): Promise<void> {
    const hand = this.hand;
    this.event++;
    await this.lastCall;
    if (hand !== this.hand || this.humanDeciding || !this.volumes.voice) return;
    const others = [0, 1, 2, 3].filter(s => s !== roles.initiator && s !== roles.target && this.cast[s]);
    const observer = () => others[Math.floor(Math.random() * others.length)];
    let seat: number | undefined, event: string | undefined;
    const r = Math.random();
    switch (ev) {
      case 'chi': if (r < .65) { seat = roles.target; event = 'beChi'; } break;
      case 'peng': if (r < .75) { seat = roles.target; event = 'bePeng'; } break;
      case 'gang': if (r < .85) { seat = roles.target ?? observer(); event = roles.target === undefined ? 'gasp' : 'beGang'; } break;
      case 'snatch': if (r < .9) { seat = roles.target; event = 'beSnatched'; } break;
      case 'qiao': if (r < .5) { seat = observer(); event = 'qiaoReact'; } break;
      case 'ting': if (r < .3) { seat = observer(); event = 'gasp'; } break;
      case 'zimo': if (r < .75) { seat = observer(); event = 'concede'; } break;
      case 'hu': seat = roles.target ?? observer(); event = roles.target === undefined ? 'praise' : 'dealIn'; break;
      case 'bigSkill': if (r < .8) { seat = roles.target ?? observer(); event = 'gasp'; } break;
      case 'winBig': seat = roles.initiator; event = 'winBig'; break;
      case 'loseBig': seat = roles.target ?? roles.initiator; event = 'loseBig'; break;
      case 'cancel': seat = roles.target; event = 'beCancelled'; break;
      case 'betray': seat = roles.target; event = 'beBetrayed'; break;
      case 'ally': seat = roles.initiator; event = 'ally'; break;
      case 'bao': {
        // 承包人先认一句，被包的人再接一句（两句都要说完，不受反应冷却限制）
        if (roles.target !== undefined && await this.speak(roles.target, 'beBao', undefined, true, undefined, true) && hand === this.hand) await this.speak(roles.initiator, 'baoGot', undefined, true, undefined, true);
        return;
      }
      case 'baoPay': seat = roles.initiator; event = 'baoPay'; break;
      default: break;
    }
    if (seat === undefined || !event) return;
    await this.speak(seat, event, undefined, true);
  }

  /** Call after eight seconds of a human decision. Toggle humanDeciding between decisions. */
  async urge(seat = 0): Promise<void> {
    if (seat !== 0 || !this.humanDeciding || this.urgeCount >= 2 || Date.now() - this.lastUrgeAt < 12000 ||
        !this.ctx || this.ctx.state !== 'running' || !this.volumes.voice || this.active || this.pendingCalls) return;
    const bots = [1, 2, 3].filter(s => this.cast[s]);
    if (!bots.length) return;
    this.lastUrgeAt = Date.now(); this.urgeCount++;
    const decision = this.decision, hand = this.hand;
    const request = this.request + 1;
    const spoken = await this.speak(bots[Math.floor(Math.random() * bots.length)], 'urge', undefined, true, undefined, true);
    if (!spoken || request !== this.request || Math.random() >= .5) return;
    await new Promise<void>(resolve => setTimeout(resolve, 1200));
    if (request !== this.request || decision !== this.decision || hand !== this.hand || !this.humanDeciding) return;
    await this.speak(0, 'urgeReply', undefined, true, undefined, true);
  }

  // Existing UI compatibility. New callers use music/sfx/setVolumes.
  setMusic(on: boolean) { this.setVolumes({ music: on ? 0.65 : 0 }); if (on && this.state === 'off') this.music('table'); }
  setSfx(on: boolean) { this.setVolumes({ sfx: on ? 0.8 : 0 }); }
  startMusic() { this.music('table'); }
  stopMusic() { this.music('off'); }
  setIntensity(x: number) { if (this.state !== 'off') this.music(x > 0 ? 'tense' : 'table'); }
  tap() { this.sfx('tap'); } select() { this.sfx('select'); } draw() { this.sfx('draw'); }
  clack(intensity = 1) { this.sfx('clack', { intensity }); }
  flower() { this.sfx('flower'); } dice() { this.sfx('dice'); } fail() { this.sfx('fail'); }
  announce() { this.sfx('claimOpen'); } tick(_i = 0) { this.sfx('tick'); }
  mult(i = 1) { this.sfx('mult', { intensity: i }); } slam(big = false) { this.sfx(big ? 'hu' : 'stamp'); }
  hu(big = false) { this.sfx(big ? 'zimo' : 'hu'); } coin(_i = 0) { this.sfx('coin'); }
  lose() { this.sfx('lose'); } rollTick(_i = 0) { this.sfx('tick'); }
  reveal() { this.sfx('reveal'); } fanfare() { this.sfx('fanfare'); }
  call(kind: string) { this.sfx(kind.includes('杠') ? 'gang' : kind === '吃' ? 'chi' : kind.includes('胡') ? 'hu' : 'peng'); }
}
export const audio = new AudioEngine();
export function vibrate(ms: number | number[]) { try { navigator.vibrate?.(ms); } catch { /* optional platform feature */ } }
