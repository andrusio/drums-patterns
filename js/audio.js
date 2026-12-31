/*
  Sonidos de previsualización. Todo está sintetizado: cada golpe se genera una
  vez por kit en un OfflineAudioContext y después se dispara como sample.
*/
const KITS = {
  909: {
    kick: { f0: 230, f1: 50, sweep: 0.035, decay: 0.38, click: 0.35, drive: 2.2 },
    snare: { tone: 195, toneDecay: 0.11, noise: 0.2, hp: 1400, mix: 0.75 },
    hat: { hp: 8200, decay: 0.05 }, ohat: { hp: 7600, decay: 0.32 },
    clap: { bp: 1300, decay: 0.2 }, tom: 105,
  },
  808: {
    kick: { f0: 130, f1: 44, sweep: 0.05, decay: 0.85, click: 0.08, drive: 1.5 },
    snare: { tone: 180, toneDecay: 0.16, noise: 0.14, hp: 2200, mix: 0.55 },
    hat: { hp: 9200, decay: 0.035 }, ohat: { hp: 8400, decay: 0.38 },
    clap: { bp: 1050, decay: 0.26 }, tom: 85,
  },
  'Acústico': {
    kick: { f0: 150, f1: 58, sweep: 0.025, decay: 0.24, click: 0.55, drive: 1.3 },
    snare: { tone: 225, toneDecay: 0.09, noise: 0.17, hp: 900, mix: 0.65 },
    hat: { hp: 6800, decay: 0.06 }, ohat: { hp: 6200, decay: 0.28 },
    clap: { bp: 1500, decay: 0.15 }, tom: 125,
  },
};

const LEVEL = {
  kick: 0.95, snare: 0.7, rim: 0.45, clap: 0.6, hat: 0.3, ohat: 0.3,
  ride: 0.24, shaker: 0.25, tom: 0.62, congaL: 0.5, congaH: 0.45, bell: 0.25,
};
const VELOCITY = { o: 0.38, x: 0.72, X: 1, r: 0.7, t: 0.65 };

const Sound = {
  ctx: null, master: null, bank: {}, live: new Set(), openHat: null,

  init() {
    if (this.ctx) return;
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    const comp = new DynamicsCompressorNode(this.ctx, { threshold: -10, ratio: 4, attack: 0.004, release: 0.12 });
    this.master = new GainNode(this.ctx, { gain: this.volume ?? 0.8 });
    this.master.connect(comp).connect(this.ctx.destination);
  },

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  },

  load(kit) {
    this.bank[kit] ??= Promise.all(INSTRUMENTS.map(async ([id]) => [id, await renderHit(id, KITS[kit])]))
      .then((list) => { this.bank[kit].ready = Object.fromEntries(list); });
    return this.bank[kit];
  },

  // step: carácter de la notación; dur: duración del paso, para repartir los redobles.
  hit(inst, char, time, dur, kit) {
    const n = char === 'r' ? 2 : char === 't' ? 3 : 1;
    for (let i = 0; i < n; i++) this.fire(inst, VELOCITY[char], time + (dur * i) / n, kit);
  },

  fire(inst, velocity, time, kit) {
    const buffer = this.bank[kit]?.ready?.[inst];
    if (!buffer) return;
    const src = new AudioBufferSourceNode(this.ctx, { buffer });
    const gain = new GainNode(this.ctx, { gain: LEVEL[inst] * velocity });
    src.connect(gain).connect(this.master);
    // El hi-hat cerrado corta al abierto, como en una batería real.
    if ((inst === 'hat' || inst === 'ohat') && this.openHat) {
      this.openHat.gain.setTargetAtTime(0, time, 0.008);
      this.openHat = null;
    }
    if (inst === 'ohat') this.openHat = gain;
    src.start(time);
    this.live.add(src);
    src.onended = () => this.live.delete(src);
  },

  silence() {
    for (const src of this.live) src.stop();
    this.live.clear();
    this.openHat = null;
  },
};

async function renderHit(inst, kit) {
  const RATE = 44100;
  const ctx = new OfflineAudioContext(1, RATE * 1.3, RATE);

  const env = (peak, decay, at = 0) => {
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0008, at + decay);
    g.gain.linearRampToValueAtTime(0, at + decay + 0.01);
    return g;
  };
  const filter = (type, frequency, Q = 0.7) => new BiquadFilterNode(ctx, { type, frequency, Q });
  const chain = (...nodes) => { nodes.reduce((a, b) => a.connect(b)); nodes[0].start(); };
  const osc = (type, f0, f1 = f0, sweep = 0.05) => {
    const o = new OscillatorNode(ctx, { type, frequency: f0 });
    if (f1 !== f0) o.frequency.setTargetAtTime(f1, 0, sweep);
    return o;
  };
  const noise = () => {
    const buffer = new AudioBuffer({ length: RATE * 1.3, sampleRate: RATE });
    const d = buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return new AudioBufferSourceNode(ctx, { buffer });
  };
  // Seis cuadradas inarmónicas: el truco clásico para platillos analógicos.
  const metal = (hp, decay, peak) => {
    for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) {
      chain(osc('square', f * 1.6), filter('highpass', hp), env(peak, decay), ctx.destination);
    }
  };
  const out = ctx.destination;

  switch (inst) {
    case 'kick': {
      const k = kit.kick;
      const curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh((i / 256 - 1) * k.drive));
      chain(osc('sine', k.f0, k.f1, k.sweep), env(1, k.decay), new WaveShaperNode(ctx, { curve }), out);
      chain(noise(), filter('lowpass', 3500), env(k.click, 0.014), out);
      break;
    }
    case 'snare': {
      const s = kit.snare;
      chain(osc('triangle', s.tone * 1.5, s.tone, 0.012), env(0.7, s.toneDecay), out);
      chain(osc('sine', s.tone * 1.78), env(0.25, s.toneDecay * 0.7), out);
      chain(noise(), filter('highpass', s.hp), env(s.mix, s.noise), out);
      break;
    }
    case 'rim':
      chain(osc('triangle', 1700), env(0.7, 0.03), out);
      chain(osc('square', 480), filter('bandpass', 900, 2), env(0.8, 0.028), out);
      break;
    case 'clap':
      for (const at of [0, 0.011, 0.022]) {
        chain(noise(), filter('bandpass', kit.clap.bp, 1.4), env(0.8, 0.012, at), out);
      }
      chain(noise(), filter('bandpass', kit.clap.bp, 1.1), env(0.9, kit.clap.decay, 0.032), out);
      break;
    case 'hat':
    case 'ohat': {
      const h = kit[inst];
      metal(h.hp, h.decay, 0.16);
      chain(noise(), filter('highpass', h.hp), env(0.5, h.decay), out);
      break;
    }
    case 'ride':
      metal(6000, 0.7, 0.1);
      chain(osc('sine', 3150), env(0.16, 0.45), out);
      chain(noise(), filter('highpass', 9000), env(0.25, 0.09), out);
      break;
    case 'shaker': {
      const g = new GainNode(ctx, { gain: 0 });
      g.gain.linearRampToValueAtTime(0.8, 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, 0.085);
      g.gain.linearRampToValueAtTime(0, 0.095);
      chain(noise(), filter('bandpass', 6500, 1.1), g, out);
      break;
    }
    case 'tom':
      chain(osc('sine', kit.tom * 1.7, kit.tom, 0.05), env(1, 0.36), out);
      chain(noise(), filter('lowpass', 1200), env(0.2, 0.03), out);
      break;
    case 'congaL':
    case 'congaH': {
      const f = inst === 'congaL' ? 190 : 310;
      chain(osc('sine', f * 1.25, f, 0.012), env(1, inst === 'congaL' ? 0.26 : 0.17), out);
      chain(noise(), filter('bandpass', 1900, 1), env(0.35, 0.018), out);
      break;
    }
    case 'bell':
      for (const f of [562, 845]) {
        chain(osc('square', f), filter('bandpass', 1300, 0.8), env(0.5, 0.24), out);
      }
      break;
  }

  const buffer = await ctx.startRendering();
  const data = buffer.getChannelData(0);
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  if (peak) for (let i = 0; i < data.length; i++) data[i] /= peak;
  return buffer;
}
