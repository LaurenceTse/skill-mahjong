// 全部音效与配乐用 WebAudio 实时合成，无外部音频文件。
const PENTA = [0, 2, 4, 7, 9]; // 宫商角徵羽

class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  sfxBus!: GainNode;
  musicBus!: GainNode;
  reverb!: ConvolverNode;
  sfxOn = true;
  musicOn = true;
  private musicTimer: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private intensity = 0; // 0 平静 / 1 紧张（牌墙将尽）
  private noiseBuf: AudioBuffer | null = null;

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    this.sfxBus = this.ctx.createGain();
    this.musicBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.sfxOn ? 0.8 : 0;
    this.musicBus.gain.value = this.musicOn ? 0.32 : 0;
    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.2);
    const wet = this.ctx.createGain();
    wet.gain.value = 0.25;
    this.reverb.connect(wet).connect(this.master);
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.master);
    this.musicBus.connect(this.reverb);
    this.sfxBus.connect(this.reverb);
    const n = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, n, n);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }

  private impulse(sec: number) {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * sec;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    return buf;
  }

  setSfx(on: boolean) {
    this.sfxOn = on;
    if (this.ctx) this.sfxBus.gain.value = on ? 0.8 : 0;
  }
  setMusic(on: boolean) {
    this.musicOn = on;
    if (this.ctx) this.musicBus.gain.value = on ? 0.32 : 0;
  }
  setIntensity(x: number) {
    this.intensity = x;
  }

  // ---------- 基础合成 ----------
  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  private tone(freq: number, t: number, dur: number, type: OscillatorType, vol: number, bus = this.sfxBus, attack = 0.005) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    this.env(g, t, attack, vol, dur);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
    return o;
  }
  private noise(t: number, dur: number, freq: number, q: number, vol: number, type: BiquadFilterType = 'bandpass', bus = this.sfxBus) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    this.env(g, t, 0.002, vol, dur);
    s.connect(f).connect(g).connect(bus);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }
  // 拨弦（古筝感）：Karplus-Strong 的简化版——三角波 + 快速衰减 + 微颤
  private pluck(freq: number, t: number, vol: number, bus = this.sfxBus, dur = 1.2) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq * 8, t);
    f.frequency.exponentialRampToValueAtTime(freq * 1.5, t + dur * 0.6);
    o.type = 'triangle';
    o2.type = 'sawtooth';
    o.frequency.value = freq;
    o2.frequency.value = freq * 1.002;
    const g2 = ctx.createGain();
    g2.gain.value = 0.25;
    this.env(g, t, 0.003, vol, dur);
    o.connect(f);
    o2.connect(g2).connect(f);
    f.connect(g).connect(bus);
    o.start(t);
    o2.start(t);
    o.stop(t + dur + 0.1);
    o2.stop(t + dur + 0.1);
  }
  private bell(freq: number, t: number, vol: number, dur = 1.6) {
    const ctx = this.ctx!;
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const mg = ctx.createGain();
    const g = ctx.createGain();
    car.frequency.value = freq;
    mod.frequency.value = freq * 3.5;
    mg.gain.setValueAtTime(freq * 2.5, t);
    mg.gain.exponentialRampToValueAtTime(1, t + dur);
    mod.connect(mg).connect(car.frequency);
    this.env(g, t, 0.004, vol, dur);
    car.connect(g).connect(this.sfxBus);
    car.start(t);
    mod.start(t);
    car.stop(t + dur + 0.1);
    mod.stop(t + dur + 0.1);
  }
  private now() {
    return this.ctx!.currentTime + 0.01;
  }
  private ok() {
    if (!this.ctx) this.init();
    return !!this.ctx;
  }
  private note(semi: number, base = 293.66) {
    return base * Math.pow(2, semi / 12);
  }
  pentaNote(i: number, base = 293.66) {
    const oct = Math.floor(i / 5);
    return this.note(PENTA[((i % 5) + 5) % 5] + oct * 12, base);
  }

  // ---------- 音效 ----------
  tap() {
    if (!this.ok()) return;
    const t = this.now();
    this.noise(t, 0.04, 3200, 4, 0.25);
  }
  select() {
    if (!this.ok()) return;
    const t = this.now();
    this.noise(t, 0.05, 2400, 6, 0.35);
    this.tone(880, t, 0.06, 'sine', 0.05);
  }
  clack(loud = 1) {
    if (!this.ok()) return;
    const t = this.now();
    this.noise(t, 0.05, 2000 + Math.random() * 600, 5, 0.55 * loud);
    this.noise(t + 0.018, 0.04, 3500, 7, 0.3 * loud);
    this.tone(180, t, 0.07, 'sine', 0.25 * loud);
  }
  draw() {
    if (!this.ok()) return;
    const t = this.now();
    this.noise(t, 0.08, 1400, 1.5, 0.12, 'bandpass');
  }
  flower() {
    if (!this.ok()) return;
    const t = this.now();
    [0, 2, 4].forEach((n, i) => this.pluck(this.pentaNote(10 + n), t + i * 0.06, 0.12));
  }
  call(kind: string) {
    if (!this.ok()) return;
    const t = this.now();
    this.noise(t, 0.12, 900, 1, 0.4, 'lowpass');
    const base = kind === '吃' ? 7 : kind.includes('杠') ? 2 : 4;
    this.bell(this.pentaNote(base, 220), t, 0.35);
    this.bell(this.pentaNote(base + 2, 220), t + 0.09, 0.25);
    this.tone(70, t, 0.25, 'sine', 0.5);
  }
  announce() {
    if (!this.ok()) return;
    const t = this.now();
    this.bell(this.pentaNote(7, 330), t, 0.2, 1.2);
    this.bell(this.pentaNote(9, 330), t + 0.12, 0.16, 1.2);
  }
  dice() {
    if (!this.ok()) return;
    const t = this.now();
    for (let i = 0; i < 9; i++) this.noise(t + i * 0.06 + Math.random() * 0.03, 0.03, 2500 + Math.random() * 2000, 8, 0.25);
  }
  fail() {
    if (!this.ok()) return;
    const t = this.now();
    const o = this.tone(300, t, 0.5, 'sawtooth', 0.12);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.5);
  }
  tick(i: number) {
    if (!this.ok()) return;
    const t = this.now();
    this.pluck(this.pentaNote(5 + i, 293.66), t, 0.22, this.sfxBus, 0.5);
    this.noise(t, 0.03, 5000, 3, 0.15);
  }
  // 倍率：低频冲击 + 上扬音，层数越高越高越猛
  mult(i: number) {
    if (!this.ok()) return;
    const t = this.now();
    const o = this.tone(60 + i * 10, t, 0.35, 'sawtooth', 0.35);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.35);
    this.noise(t, 0.25, 600, 0.7, 0.45, 'lowpass');
    this.bell(this.pentaNote(10 + i * 2, 293.66), t + 0.04, 0.3, 0.9);
    if (i >= 3) this.bell(this.pentaNote(14 + i * 2, 293.66), t + 0.1, 0.2, 0.9);
  }
  slam(big = false) {
    if (!this.ok()) return;
    const t = this.now();
    const o = this.tone(110, t, 0.8, 'sine', 0.7);
    o.frequency.exponentialRampToValueAtTime(35, t + 0.8);
    this.noise(t, 0.6, 400, 0.5, 0.6, 'lowpass');
    const chord = big ? [0, 4, 7, 9, 12, 14] : [0, 4, 7];
    chord.forEach((n, i) => this.pluck(this.pentaNote(n + 5), t + 0.03 * i, 0.18, this.sfxBus, 1.8));
  }
  hu(big = false) {
    if (!this.ok()) return;
    const t = this.now();
    this.noise(t, 0.6, 300, 0.4, 0.7, 'lowpass');
    this.tone(55, t, 1.2, 'sine', 0.7);
    this.bell(146.83, t, 0.5, 2.5);
    const run = big ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [0, 2, 4, 5, 7, 9];
    run.forEach((n, i) => this.pluck(this.pentaNote(n + 3), t + 0.15 + i * 0.055, 0.2, this.sfxBus, 1.4));
  }
  coin(i = 0) {
    if (!this.ok()) return;
    const t = this.now();
    this.tone(1800 + i * 60, t, 0.08, 'square', 0.04);
    this.tone(2400 + i * 60, t + 0.05, 0.15, 'square', 0.035);
  }
  lose() {
    if (!this.ok()) return;
    const t = this.now();
    [4, 2, 0, -3].forEach((n, i) => this.pluck(this.pentaNote(n + 5, 196), t + i * 0.16, 0.18, this.sfxBus, 1));
  }
  rollTick(i: number) {
    if (!this.ok()) return;
    const t = this.now();
    this.noise(t, 0.03, 1800 + (i % 5) * 300, 9, 0.3);
    this.tone(this.pentaNote(i % 10, 440), t, 0.05, 'triangle', 0.06);
  }
  reveal() {
    if (!this.ok()) return;
    const t = this.now();
    this.hu(false);
    this.bell(this.pentaNote(12, 330), t + 0.3, 0.25, 2);
  }
  fanfare() {
    if (!this.ok()) return;
    const t = this.now();
    const seq = [0, 2, 4, 7, 9, 12, 9, 12, 14];
    seq.forEach((n, i) => this.pluck(this.pentaNote(n + 2, 293.66), t + i * 0.12, 0.25, this.sfxBus, 1.5));
    this.bell(146.83, t, 0.4, 3);
    this.bell(220, t + 0.96, 0.4, 3);
  }

  // ---------- 配乐：五声音阶循环 ----------
  startMusic() {
    if (!this.ok() || this.musicTimer !== null) return;
    this.nextNoteTime = this.ctx!.currentTime + 0.1;
    this.step = 0;
    this.musicTimer = window.setInterval(() => this.schedule(), 60);
  }
  stopMusic() {
    if (this.musicTimer !== null) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }
  private melody: number[] = [];
  private schedule() {
    const ctx = this.ctx!;
    const bpm = 78 + this.intensity * 26;
    const s16 = 60 / bpm / 4;
    while (this.nextNoteTime < ctx.currentTime + 0.25) {
      const t = this.nextNoteTime;
      const st = this.step % 128;
      const bar = Math.floor(st / 16);
      const chordRoot = [0, -2, 3, 1, 0, 2, -1, 0][bar % 8];
      if (st % 64 === 0) this.melody = this.makePhrase();
      // 低音持续
      if (st % 16 === 0) {
        this.tone(this.pentaNote(chordRoot, 73.42), t, s16 * 15, 'sine', 0.22, this.musicBus, 0.3);
        this.tone(this.pentaNote(chordRoot + 3, 146.83), t, s16 * 14, 'triangle', 0.05, this.musicBus, 0.6);
      }
      // 古筝分解
      if (st % 4 === 2 || (this.intensity > 0.5 && st % 2 === 1)) {
        const n = chordRoot + [0, 2, 3, 5][(st >> 2) % 4];
        this.pluck(this.pentaNote(n + 5, 146.83), t, 0.07, this.musicBus, 0.9);
      }
      // 旋律
      const m = this.melody[st % 64];
      if (m !== undefined && m !== -99) this.pluck(this.pentaNote(m + chordRoot, 293.66), t, 0.11, this.musicBus, 1.4);
      // 木鱼
      if (st % 8 === 0) this.noise(t, 0.05, 900, 12, 0.12, 'bandpass', this.musicBus);
      if (this.intensity > 0.5 && st % 8 === 6) this.noise(t, 0.04, 1300, 12, 0.09, 'bandpass', this.musicBus);
      this.nextNoteTime += s16;
      this.step++;
    }
  }
  private makePhrase(): number[] {
    const out: number[] = new Array(64).fill(-99);
    let cur = 5;
    for (let i = 0; i < 64; i += Math.random() < 0.6 ? 4 : 2) {
      if (Math.random() < 0.28) continue;
      cur += [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)];
      cur = Math.max(2, Math.min(10, cur));
      out[i] = cur;
    }
    return out;
  }
}

export const audio = new AudioEngine();

export function vibrate(ms: number | number[]) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* 不支持震动时忽略 */
  }
}
