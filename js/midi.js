/*
  Salida MIDI hacia el EP-40: notas por el canal 1 y, si se pide, clock con
  arranque y parada. No escribe en la memoria: sólo queda guardado lo que el
  usuario ponga a grabar en el equipo.

  Mapa de notas del manual (sección 14.2): cada grupo tiene 12 notas seguidas
  desde 36 (A), 48 (B), 60 (C) y 72 (D), en el orden de PADS.
*/
const PADS = ['.', '0', 'ENTER', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const PAD_LAYOUT = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'ENTER'];
const GROUPS = ['A', 'B', 'C', 'D'];

const Midi = {
  access: null, output: null, onchange: () => {},

  get supported() { return !!navigator.requestMIDIAccess; },
  get outputs() { return this.access ? [...this.access.outputs.values()].filter((o) => o.state === 'connected') : []; },

  // wanted: nombre del último puerto usado; '' si el usuario eligió no usar ninguno.
  async connect(wanted) {
    if (!this.access) {
      this.access = await navigator.requestMIDIAccess();
      this.access.onstatechange = () => this.refresh();
    }
    this.wanted = wanted;
    await this.refresh();
  },

  // Vuelve a tomar el equipo si se desenchufa y se enchufa de nuevo.
  async refresh() {
    const list = this.outputs;
    if (this.output && !list.includes(this.output)) this.output = null;
    if (!this.output && this.wanted !== '') {
      const port = list.find((o) => o.name === this.wanted)
        || (this.wanted == null && list.find((o) => /\bEP[-– ]?\d+|riddim/i.test(o.name)));
      if (port) await this.select(port.id).catch(() => { /* ocupado: queda sin elegir */ });
    }
    this.onchange();
  },

  async select(id) {
    const port = this.outputs.find((o) => o.id === id) || null;
    this.output = null;
    if (port) await port.open(); // falla si otro programa tiene tomado el puerto
    this.output = port;
    this.wanted = port ? port.name : '';
  },

  /* El reloj de audio avanza de a bloques de varios ms y siempre atrasa respecto
     del real. El menor desfase de las últimas lecturas es el verdadero. */
  offsets: [],
  sample() {
    this.offsets.push(performance.now() - Sound.ctx.currentTime * 1000);
    if (this.offsets.length > 200) this.offsets.shift();
  },
  async sync() {
    this.offsets = [];
    for (let i = 0; i < 12; i++) {
      this.sample();
      await new Promise((r) => setTimeout(r, 3));
    }
  },

  stamp(at) {
    return at * 1000 + (this.offsets.length ? Math.min(...this.offsets) : performance.now() - Sound.ctx.currentTime * 1000);
  },

  // Mensajes de tiempo: 0xF8 clock, 0xFA arranque, 0xFC parada.
  realtime(status, at) {
    if (!this.output) return;
    try { this.output.send([status], this.stamp(at)); } catch { this.refresh(); }
  },

  // at y gap en segundos del AudioContext; gap: tiempo hasta el paso siguiente.
  hit(note, char, at, gap) {
    if (!this.output) return;
    const base = this.stamp(at);
    const n = char === 'r' ? 2 : char === 't' ? 3 : 1;
    const slot = (gap * 1000) / n;
    const velocity = Math.round(VELOCITY[char] * 127);
    try {
      for (let i = 0; i < n; i++) {
        this.output.send([0x90, note, velocity], base + slot * i);
        // Soltar a mitad de camino evita notas colgadas y pisar el golpe siguiente.
        this.output.send([0x80, note, 0], base + slot * (i + 0.5));
      }
    } catch { this.refresh(); }
  },
};
