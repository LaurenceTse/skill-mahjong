export type MusicState = 'title' | 'table' | 'tense' | 'win' | 'lose' | 'settle' | 'off';
export type Sfx = 'tap'|'select'|'draw'|'discard'|'clack'|'chi'|'peng'|'gang'|'hu'|'zimo'|'flower'|'tick'|'claimOpen'|'pass'|'coin'|'mult'|'stamp'|'cancel'|'lose'|'reveal'|'shuffle'|'dice'|'lottery'|'skill'|'fanfare'|'fail'|'nailSwap'|'huaAdd'|'multHit'|'sumHit';
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
// Rootless, voice-led Dm9–G13–Cmaj9, then a relative-minor turnaround.
const HARMONY = [
  { bass: 38, notes: [53, 57, 60, 64] }, { bass: 43, notes: [53, 57, 59, 64] },
  { bass: 36, notes: [52, 55, 59, 62] }, { bass: 36, notes: [52, 57, 59, 62] },
  { bass: 41, notes: [52, 57, 60, 67] }, { bass: 47, notes: [53, 57, 62, 65] },
  { bass: 40, notes: [56, 59, 62, 65] }, { bass: 45, notes: [55, 59, 60, 64] },
];
// Four composed motifs, with space at the ends of phrases. Each harmony gets its own contour.
const MOTIFS = [[0, 2, 1, 3, 2, 1], [3, 2, 0, 1, 2, 0], [1, 0, 2, 3, 1, 0], [2, 3, 2, 0, 1, 0]];
export class Synth {
  private noise: AudioBuffer;
  private timer: ReturnType<typeof setInterval> | undefined;
  private next = 0;
  private step = 0;
  private layers = new Map<MusicState, GainNode>();
  private state: MusicState = 'off';
  private reverb: ConvolverNode;
  private wet: GainNode;
  constructor(private ctx: AudioContext, private music: GainNode, private effects: GainNode) {
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.reverb = ctx.createConvolver();
    const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.35), ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / ctx.sampleRate * 5) * 0.35;
    }
    this.reverb.buffer = impulse;
    this.wet = ctx.createGain(); this.wet.gain.value = 0.16;
    const warm = ctx.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 6200;
    this.reverb.connect(warm).connect(this.wet).connect(music);
  }
  private envelope(bus: AudioNode, t: number, duration: number, level: number, attack = 0.006): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.00001, t + duration);
    g.connect(bus); return g;
  }
  tone(midi: number, t: number, duration: number, level: number, bus: AudioNode, color: 'ep'|'sparkle'|'bass' = 'ep') {
    // Additive sine EP: soft fundamental, tine harmonics with independent decay; no square/saw oscillators.
    const partials = color === 'ep' ? [[1, 1, 1], [2, 0.19, 0.45], [3, 0.08, 0.2], [7, 0.025, 0.12]] : color === 'sparkle' ? [[1, 1, 1], [2.01, 0.17, 0.5], [3.99, 0.045, 0.23]] : [[1, 1, 1], [2, 0.25, 0.6], [3, 0.06, 0.35]];
    for (const [ratio, gain, decay] of partials) {
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = hz(midi) * ratio;
      const e = this.envelope(bus, t, duration * decay, level * gain, color === 'bass' ? 0.018 : 0.009);
      o.connect(e); o.start(t); o.stop(t + duration * decay + 0.025);
      o.onended = () => { o.disconnect(); e.disconnect(); };
    }
  }
  noiseAt(t: number, duration: number, freq: number, level: number, bus: AudioNode, q = 0.7) {
    const source = this.ctx.createBufferSource(); source.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = q;
    const g = this.envelope(bus, t, duration, level, 0.002);
    source.connect(filter).connect(g); source.start(t, Math.random()); source.stop(t + duration + 0.02);
    source.onended = () => { source.disconnect(); filter.disconnect(); g.disconnect(); };
  }
  private tile(t: number, bus: AudioNode, level: number, soft = false) {
    // Resin/stone contact: broadband attack and two short, inharmonic body resonances.
    this.noiseAt(t, soft ? 0.055 : 0.032, soft ? 1450 : 2900, level * 0.68, bus, 0.8);
    this.noiseAt(t + 0.008, 0.024, 4300, level * 0.2, bus, 1.4);
    this.tone(58 + Math.random() * 2, t, 0.075, level * 0.42, bus, 'bass');
    this.tone(83.3, t + 0.002, 0.027, level * 0.12, bus);
  }
  effect(name: Sfx, pan = 0, intensity = 1, delay = 0) {
    const t = this.ctx.currentTime + 0.008 + delay;
    const bus = this.ctx.createStereoPanner(); bus.pan.value = Math.max(-1, Math.min(1, pan)); bus.connect(this.effects);
    const v = 0.26 * Math.max(0, Math.min(2, intensity));
    const sparkle = (notes: number[], spacing = 0.085) => notes.forEach((n, i) => this.tone(n, t + i * spacing, 0.55, v * 0.45, bus, 'sparkle'));
    switch (name) {
      case 'tap': case 'select': case 'clack': case 'discard': this.tile(t, bus, v * (name === 'tap' ? 0.45 : 1), name === 'discard'); break;
      case 'draw': case 'pass': case 'nailSwap': this.noiseAt(t, 0.1, 1900, v * 0.35, bus); if (name === 'nailSwap') this.tile(t + 0.03, bus, v * 0.5); break;
      case 'shuffle': case 'dice': for (let i = 0; i < (name === 'shuffle' ? 18 : 9); i++) this.tile(t + i * 0.045 + Math.random() * 0.018, bus, v * (1 - i / 24) * 0.7); break;
      case 'chi': this.tile(t, bus, v * 0.7); sparkle([72, 76]); break;
      case 'peng': this.tile(t, bus, v * 1.25); sparkle([67, 74], 0.045); break;
      case 'gang': for (let i = 0; i < 4; i++) this.tile(t + i * 0.055, bus, v); this.noiseAt(t + 0.18, 0.22, 6000, v * 0.3, bus); break;
      case 'hu': case 'zimo': case 'reveal': case 'fanfare': this.tile(t, bus, v); this.tile(t + 0.23, bus, v * 1.2, true); sparkle([60, 64, 67, 71, 74, 79], 0.085); break;
      case 'stamp': this.tile(t, bus, v * 1.5, true); this.noiseAt(t, 0.15, 500, v * 0.4, bus); break;
      case 'cancel': this.noiseAt(t, 0.15, 1700, v, bus, 2); this.tile(t + 0.17, bus, v * 1.3); sparkle([86, 81, 75], 0.035); break;
      case 'fail': case 'lose': sparkle([64, 62, 59, 57], 0.13); this.noiseAt(t, 0.22, 900, v * 0.25, bus); break;
      case 'flower': sparkle([76, 79, 83]); break;
      case 'coin': sparkle([88, 95], 0.045); break;
      case 'mult': sparkle([76 + Math.min(12, intensity * 2), 83 + Math.min(12, intensity * 2)], 0.075); break;
      case 'tick': this.tile(t, bus, v * 0.3); break;
      // 结算：加花一格一格往上走；乘倍是一记重锤 + 越来越高、越来越满的和弦
      case 'huaAdd': { const lv = 0.26; this.tile(t, bus, lv * 0.45); this.tone(72 + Math.min(14, intensity * 2), t + 0.01, 0.3, lv * 0.4, bus, 'sparkle'); break; }
      case 'sumHit': { const lv = 0.26; this.tile(t, bus, lv * 1.1, true); [67, 72, 76, 79].forEach((n, i) => this.tone(n, t + i * 0.03, 0.7, lv * 0.32, bus, 'sparkle')); break; }
      case 'multHit': {
        const lv = 0.3, n = Math.max(1, Math.min(6, Math.round(intensity)));
        const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.28);
        const e = this.envelope(bus, t, 0.32, lv * (0.9 + n * 0.08), 0.004); o.connect(e); o.start(t); o.stop(t + 0.36); o.onended = () => { o.disconnect(); e.disconnect(); };
        this.noiseAt(t, 0.16, 380, lv * 0.55, bus, 0.6);
        this.tile(t + 0.005, bus, lv * 1.4, true);
        const base = 60 + n * 2, chord = [0, 7, 12, 16, 19, 24, 28].slice(0, 3 + n);
        chord.forEach((d, i) => this.tone(base + d, t + 0.06 + i * 0.028, 0.9, lv * 0.3, bus, 'sparkle'));
        if (n >= 3) this.noiseAt(t + 0.08, 0.5, 7000, lv * 0.18 * (n - 2), bus, 0.5);
        break;
      }
      case 'claimOpen': sparkle([74, 79], 0.1); break;
      case 'lottery': sparkle([64, 67, 71, 74, 76, 79, 83, 86], 0.055); break;
      case 'skill': sparkle([67, 71, 76, 78, 83], 0.07); break;
    }
    // Disconnect all per-event routing after the longest possible effect.
    setTimeout(() => bus.disconnect(), 3500);
  }
  change(state: MusicState) {
    if (state === this.state) return;
    this.state = state;
    const t = this.ctx.currentTime;
    if (state !== 'off' && !this.layers.has(state)) {
      const gain = this.ctx.createGain(); gain.gain.value = 0;
      const warm = this.ctx.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = state === 'tense' ? 5800 : 4200;
      gain.connect(warm).connect(this.music); gain.connect(this.reverb); this.layers.set(state, gain);
    }
    for (const [s, g] of this.layers) {
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(s === state ? 1 : 0, t + 1.5);
    }
    if (state !== 'off' && !this.timer) {
      this.next = t + 0.045; this.timer = setInterval(() => this.schedule(), 25); this.schedule();
    }
    if (state === 'off' && this.timer) { clearInterval(this.timer); this.timer = undefined; }
  }
  private schedule() {
    const ctx = this.ctx;
    if (ctx.state !== 'running') return;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.025;
    while (this.next < ctx.currentTime + 0.16) {
      const step = this.step % 16, bar = Math.floor(this.step / 16), phrase = Math.floor(bar / 8);
      const chord = HARMONY[bar % 8];
      const section = Math.floor(bar / 16) % 8; // 256-second arrangement cycle, new phrases/fills each pass.
      for (const [state, bus] of this.layers) {
        if (state !== this.state && bus.gain.value < 0.001) continue;
        const tense = state === 'tense';
        const sparse = state === 'title' || state === 'settle' || state === 'lose';
        const energy = state === 'lose' ? 0.65 : state === 'win' ? 1.12 : 1;
        const t = this.next + (step % 2 ? 0.018 : 0) + Math.random() * 0.006;
        const velocity = (0.9 + Math.random() * 0.2) * energy;
        if (step === 0 || (!sparse && step === 10)) {
          chord.notes.forEach((n, i) => this.tone(n, t + i * 0.007, step === 0 ? 1.5 : 0.65, 0.052 * velocity, bus));
        }
        if ([0, 6, 8, 14].includes(step) && (!sparse || step % 8 === 0)) {
          const note = chord.bass + (step === 6 ? 7 : step === 14 ? (bar % 8 === 7 ? -1 : 12) : 0);
          this.tone(note, t, 0.32, 0.13 * velocity, bus, 'bass');
        }
        if ((tense && step % 4 === 0) || (!sparse && step % 8 === 0)) {
          const o = ctx.createOscillator(); o.frequency.setValueAtTime(125, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
          const g = this.envelope(bus, t, 0.17, (tense ? 0.19 : 0.085) * velocity); o.connect(g); o.start(t); o.stop(t + 0.19); o.onended = () => { o.disconnect(); g.disconnect(); };
        }
        if (step === 4 || step === 12) this.noiseAt(t, 0.17, 2400, (tense ? 0.09 : 0.045) * velocity, bus);
        if (step % 2 === 0 && (!sparse || section % 2 === 1)) this.noiseAt(t + (step % 4 ? 0.022 : 0), 0.045, 7200, 0.025 * velocity * (step % 4 ? 0.65 : 1), bus);
        // Motif selection, register, orchestration, rests and cadences vary over >2 min.
        const motif = MOTIFS[phrase % MOTIFS.length];
        const slots = [2, 5, 8, 10, 13, 14];
        const index = slots.indexOf(step);
        if (index >= 0 && bar % 4 !== 3 && (section !== 2 && section !== 6 || bar % 2 === 0) && !(sparse && index % 2 === 1)) {
          const n = chord.notes[motif[index]] + 12 + (section === 5 ? 12 : 0);
          this.tone(n, t, 0.6 + Math.random() * 0.25, 0.035 * velocity, bus, (phrase + section) % 3 === 0 ? 'ep' : 'sparkle');
        }
        if (bar % 4 === 3 && step >= 13 && !sparse) this.noiseAt(t, 0.045, 3300 + step * 100, 0.024 * velocity, bus);
      }
      this.next += 0.125; this.step++;
    }
  }
}
