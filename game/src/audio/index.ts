import { drawCast, personas } from './cast';
import { Synth, type MusicState, type Sfx } from './synthesis';
export { drawCast, personas } from './cast';
export type { Persona } from './cast';
export type { MusicState, Sfx } from './synthesis';
export type VoiceEvent = 'discard'|'chi'|'peng'|'gang'|'hu'|'zimo'|'ting'|'flower'|'dealIn'|'beChi'|'bePeng'|'cancel'|'beCancelled'|'ally'|'betray'|'beBetrayed'|'concede'|'praise'|'gasp'|'start';
type Manifest = { personas: Record<string, Record<string, Record<string, string[]>>> };
const calls = new Set<string>(['discard', 'chi', 'peng', 'gang', 'hu', 'zimo', 'ting', 'flower']);
const clamp = (v: number) => Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
const voiceBase = () => `${(import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'}voices/`;
const db = (n: number) => 10 ** (n / 20);
class AudioEngine {
  ctx: AudioContext | null = null;
  readonly personas = personas;
  readonly drawCast = drawCast;
  private deciding = false;
  get humanDeciding(): boolean { return this.deciding; }
  set humanDeciding(value: boolean) { this.deciding = value; if (value && this.active?.reaction) this.stopVoice(); }
  private volumes = { music: 0.65, sfx: 0.8, voice: 1 };
  private musicBus?: GainNode;
  private sfxBus?: GainNode;
  private voiceBus?: GainNode;
  private duckBus?: GainNode;
  private effectsDuck?: GainNode;
  private synth?: Synth;
  private state: MusicState = 'off';
  private cast: (string | null)[] = [null, null, null, null];
  private manifest?: Promise<Manifest | null>;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private active?: { source: AudioBufferSourceNode; priority: number; reaction: boolean; finish: () => void };
  private lastCall: Promise<void> = Promise.resolve();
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
      this.applyVolumes(); this.synth.change(this.state);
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
  music(state: MusicState): void { this.state = state; this.synth?.change(state); }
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
    this.stopVoice(); this.hand++; this.lastReaction.clear();
    this.cast = Array.from({ length: 4 }, (_, i) => {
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
  say(seat: number, ev: VoiceEvent, tileKind?: number): Promise<void> {
    const speech = this.speak(seat, ev, tileKind, !calls.has(ev));
    if (calls.has(ev) || ['cancel', 'betray'].includes(ev)) this.lastCall = speech;
    return speech;
  }
  private async speak(seat: number, ev: string, tileKind: number | undefined, reaction: boolean): Promise<void> {
    const ctx = this.ctx, id = this.cast[seat];
    if (!ctx || ctx.state !== 'running' || !this.volumes.voice || !id) return;
    if (this.humanDeciding && seat !== 0 && ev !== 'discard') return;
    if (reaction && this.event - (this.lastReaction.get(id) ?? -100) < 3) return;
    if (ev === 'discard' && (!Number.isInteger(tileKind) || tileKind! < 0 || tileKind! > 41)) return;
    const priority = reaction ? 1 : seat === 0 ? 3 : calls.has(ev) ? 2 : 1;
    if (this.active && this.active.priority > priority) return;
    const token = ++this.request;
    const manifest = await this.getManifest();
    if (token !== this.request || !manifest) return;
    const group = manifest.personas[id]?.[ev];
    const files = group?.[ev === 'discard' || ev === 'flower' && tileKind !== undefined ? String(tileKind) : 'default'] ?? group?.default;
    if (!files?.length) return;
    const available = reaction ? files.filter(f => this.hand - (this.used.get(f) ?? -100) >= 5) : files;
    if (!available.length) return;
    const file = available[Math.floor(Math.random() * available.length)];
    const buffer = await this.load(id, file);
    if (!buffer || token !== this.request || !this.volumes.voice || ctx.state !== 'running' || (this.humanDeciding && seat !== 0 && ev !== 'discard')) return;
    if (this.active && this.active.priority > priority) return;
    this.active?.finish();
    if (reaction) { this.used.set(file, this.hand); this.lastReaction.set(id, this.event); }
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
  }
  async react(ev: VoiceEvent, roles: { initiator: number; target?: number }): Promise<void> {
    const hand = this.hand;
    this.event++;
    await this.lastCall;
    if (hand !== this.hand || this.humanDeciding || !this.volumes.voice) return;
    const others = [1, 2, 3].filter(s => s !== roles.initiator && s !== roles.target && this.cast[s]);
    const observer = () => others[Math.floor(Math.random() * others.length)];
    let seat: number | undefined, event: string | undefined;
    const r = Math.random();
    switch (ev) {
      case 'chi': if (r < .3) { seat = roles.initiator; event = 'chiReaction'; } break;
      case 'peng': if (r < .15) { seat = roles.target; event = 'bePeng'; } break;
      case 'gang':
        if (r < .6) { seat = roles.initiator; event = 'gangReaction'; }
        else if (r < .8) { seat = roles.target; event = 'gasp'; }
        else if (r < .9) { seat = observer(); event = 'gasp'; }
        break;
      case 'ting': if (r < .2) { seat = observer(); event = 'gasp'; } break;
      case 'zimo': if (r < .5) { seat = observer(); event = 'concede'; } break;
      case 'hu': seat = roles.target ?? (roles.initiator === 0 ? observer() : undefined); event = roles.target === undefined ? 'praise' : 'dealIn'; break;
      case 'cancel': seat = roles.target; event = 'beCancelled'; break;
      case 'betray': seat = roles.target; event = 'beBetrayed'; break;
      case 'ally': seat = roles.initiator; event = 'ally'; break;
      default: break;
    }
    const id = seat === undefined ? null : this.cast[seat];
    if (seat === undefined || seat === 0 || !id || !event || this.event - (this.lastReaction.get(id) ?? -100) < 3) return;
    await this.speak(seat, event, undefined, true);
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
