/*
  Lee qué samples hay en el EP-40 y los hace sonar, con el mismo protocolo SysEx
  que usa la EP Sample Tool. LO ÚNICO QUE ESCRIBE es qué sample tiene un pad
  (writeSym), y sólo cuando la persona lo pide. Todo lo demás es leer, reproducir
  y detener. No agregar acá subidas ni borrados.

  El equipo atiende una sola sesión de archivos a la vez: dos a la par, aunque
  sean de lectura, pueden trabarlo. Por eso va un pedido por vez, y ante
  cualquier señal rara se corta en lugar de reintentar.
*/
const SOUNDS_NODE = 1000; // carpeta /sounds; el id de cada sample es su número
const PROJECTS_NODE = 2000; // carpeta /projects
const TE_ID = [0x00, 0x20, 0x76];
const CMD_FILE = 0x05;

// SysEx sólo admite bytes de 7 bits: cada grupo de 7 lleva delante uno con los bits altos.
function pack7(raw) {
  const out = [];
  for (let i = 0; i < raw.length; i += 7) {
    const group = raw.slice(i, i + 7);
    out.push(group.reduce((bits, b, k) => bits | ((b >> 7) << k), 0), ...group.map((b) => b & 0x7f));
  }
  return out;
}
function unpack7(data) {
  const out = [];
  for (let i = 0; i < data.length; i += 8) {
    for (let k = 1; k < 8 && i + k < data.length; k++) out.push(data[i + k] | (((data[i] >> (k - 1)) & 1) << 7));
  }
  return out;
}
const u16 = (n) => [(n >> 8) & 0xff, n & 0xff];
const textOf = (bytes) => new TextDecoder().decode(Uint8Array.from(bytes)).replace(/\0[\s\S]*$/, '');

class SampleError extends Error {}

const Samples = {
  reading: false,
  keep: false,   // con el modal abierto la conexión queda lista, para que cada toque suene enseguida
  halted: false, // el equipo mandó un aviso de falla: no se le habla más hasta recargar
  next: null,    // último sample pedido que todavía no sonó
  last: null,    // último que sonó
  tail: Promise.resolve(),

  // Encola las tareas: nunca hay dos hablando con el equipo a la vez.
  run(task) {
    const job = this.tail.then(async () => {
      if (this.halted) throw new SampleError('El EP-40 avisó de una falla. Apagalo y prendelo, y recargá esta página antes de seguir.');
      try { return await task(); }
      catch (err) { this.next = null; if (!err.rejected) this.close(); throw err; }
      finally { if (!this.keep) this.close(); }
    });
    this.tail = job.catch(() => {});
    return job;
  },

  /* wanted: nombre del puerto preferido. shouldStop: se consulta entre pedidos.
     onList recibe [{slot, file}]; onName, cada nombre a medida que llega. */
  async read({ wanted, first, shouldStop, onList, onName, onPlayError }) {
    if (this.reading) return;
    this.reading = true;
    try {
      await this.run(async () => {
        await this.open(wanted);
        const list = await this.list();
        onList(list);
        // Primero el banco que se está mirando.
        list.sort((a, b) => first(b.slot) - first(a.slot) || a.slot - b.slot);
        for (const item of list) {
          if (shouldStop()) throw new SampleError('Se cortó la lectura porque empezó a sonar un pattern. Detenelo y actualizá.');
          onName(item.slot, (await this.nameOf(item.slot)) || item.file.replace(/\.pcm$/i, ''));
          // Se puede escuchar mientras lee: el toque entra entre un nombre y otro.
          try { await this.flush(); } catch (err) { if (!err.rejected) throw err; onPlayError(err); }
        }
      });
    } finally { this.reading = false; }
  },

  // ms: cuánto suena; 0 es el sample entero. Si se toca rápido, vale el último pedido.
  async play(slot, ms, wanted) {
    this.next = { slot, ms };
    if (!this.reading) await this.run(async () => { if (this.next) { await this.open(wanted); await this.flush(); } });
  },
  async flush() {
    while (this.next) {
      const { slot, ms } = this.next;
      this.next = null;
      await this.request([0x05, 0x01, ...u16(slot), 0, 0, 0, 0, 0, 0, ...u16(ms)]);
      this.last = slot;
    }
  },
  async stop() {
    this.next = null;
    if (this.last === null) return;
    await this.run(async () => {
      const slot = this.last;
      this.last = null;
      if (slot !== null && this.output) await this.request([0x05, 0x02, ...u16(slot), 0, 0, 0, 0, 0, 0, 0, 0]);
    });
  },
  // Al cerrar el modal: corta lo que suene y libera el puerto.
  async release() {
    this.keep = false;
    try { await this.stop(); } catch { /* ya no hay nada que cortar */ }
    await this.run(() => {}).catch(() => {});
  },
  async open(wanted) {
    if (this.output?.state === 'connected' && this.input?.state === 'connected') return;
    this.close();
    let access;
    try { access = await navigator.requestMIDIAccess({ sysex: true }); }
    catch { throw new SampleError('Falta el permiso para leer el equipo. Habilitá MIDI para esta página, incluido “controlar y reprogramar”.'); }
    const isEp = (p) => p.state === 'connected' && (p.name === wanted || /\bEP[-– ]?\d+|riddim/i.test(p.name));
    const pick = (map) => {
      const ports = [...map.values()].filter(isEp);
      return ports.find((p) => p.name === wanted) || ports[0];
    };
    this.output = pick(access.outputs);
    this.input = pick(access.inputs);
    if (!this.output || !this.input) throw new SampleError('No aparece el EP-40. Revisá el cable USB y que esté prendido.');
    try { await Promise.all([this.output.open(), this.input.open()]); }
    catch { throw new SampleError('El puerto está ocupado. Cerrá la EP Sample Tool y probá de nuevo.'); }
    this.requestId = Math.floor(Math.random() * 4096);
    this.input.onmidimessage = (e) => this.receive(e.data);
    // Identificación MIDI estándar: confirma que es de Teenage Engineering y da su número de producto.
    this.product = await this.wait('identity', () => this.output.send([0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7]));
    await this.request([0x01, 0x00, 0x00, 0x40, 0x00, 0x00]); // sesión de lectura
  },

  close() {
    if (this.input) this.input.onmidimessage = null;
    this.input?.close();
    this.output?.close();
    this.input = this.output = this.pending = this.last = null;
  },

  wait(id, send) {
    return new Promise((resolve, reject) => {
      const settle = (fn) => (value) => { clearTimeout(this.pending?.timer); this.pending = null; fn(value); };
      const expire = () => settle(reject)(new SampleError('El EP-40 no contestó. Fijate que la EP Sample Tool esté cerrada y probá de nuevo.'));
      this.pending = { id, expire, timer: setTimeout(expire, 4000), resolve: settle(resolve), reject: settle(reject) };
      try { send(); } catch { this.pending.reject(new SampleError('Se perdió la conexión con el EP-40. Revisá el cable USB.')); }
    });
  },

  receive(m) {
    if (m[0] !== 0xf0 || !this.pending) return;
    if (m[1] === 0x7e && m[3] === 0x06 && m[4] === 0x02 && TE_ID.every((b, i) => m[5 + i] === b)) {
      if (this.pending.id === 'identity') this.pending.resolve(m[2]);
      return;
    }
    if (!TE_ID.every((b, i) => m[1 + i] === b)) return;
    if (m[5] === 0x33) {
      this.halted = true;
      this.pending.reject(new SampleError('El EP-40 avisó de una falla y dejé de leer. Apagalo y prendelo antes de seguir usándolo.'));
      return;
    }
    // Sólo respuestas (bit 0x40 apagado) con número de pedido.
    if (m[5] !== 0x40 || m[6] & 0x40 || !(m[6] & 0x20)) return;
    const id = ((m[6] & 0x1f) << 7) | m[7];
    if (id !== this.pending.id) {
      this.pending.reject(new SampleError('Otro programa está leyendo el EP-40. Cerrá la EP Sample Tool y probá de nuevo.'));
      return;
    }
    const status = m[9];
    if (status === 0x40) { // en curso: la respuesta definitiva viene después
      clearTimeout(this.pending.timer);
      this.pending.timer = setTimeout(this.pending.expire, 4000);
      return;
    }
    const body = unpack7([...m.slice(10, -1)]);
    if (status === 0) this.pending.resolve(body);
    else this.pending.reject(Object.assign(new SampleError(`El EP-40 rechazó el pedido: ${textOf(body) || status}.`), { rejected: true }));
  },

  request(payload) {
    const id = (this.requestId = (this.requestId + 1) % 4096);
    return this.wait(id, () => this.output.send(
      [0xf0, ...TE_ID, this.product, 0x40, 0x60 | (id >> 7), id & 0x7f, CMD_FILE, ...pack7(payload), 0xf7]));
  },

  // Junta las páginas de una respuesta; cada una empieza con su número en dos bytes.
  async pages(payloadFor, isLast) {
    const out = [];
    for (let page = 0; page < 500; page++) {
      const body = await this.request(payloadFor(page));
      if (body.length <= 2) return out;
      if (((body[0] << 8) | body[1]) !== page) throw new SampleError('El EP-40 contestó algo inesperado. Probá de nuevo.');
      out.push(...body.slice(2));
      if (isLast(body)) return out;
    }
    throw new SampleError('La lista del EP-40 es más larga de lo esperado.');
  },

  // Contenido de una carpeta: número (2), tipo (1), tamaño (4) y nombre terminado en 0.
  async entries(node) {
    const b = await this.pages((page) => [0x04, ...u16(page), ...u16(node)], () => false);
    const items = [];
    for (let i = 0; i + 7 < b.length;) {
      let end = b.indexOf(0, i + 7);
      if (end < 0) end = b.length;
      items.push({ id: (b[i] << 8) | b[i + 1], name: textOf(b.slice(i + 7, end)) });
      i = end + 1;
    }
    return items;
  },

  async list() {
    return (await this.entries(SOUNDS_NODE)).filter(({ id }) => id >= 1 && id <= 999)
      .map(({ id, name }) => ({ slot: id, file: name }));
  },

  // Un elemento sin metadatos legibles devuelve {}; una falla de comunicación sí corta.
  async meta(node) {
    try {
      const b = await this.pages((page) => [0x07, 0x02, ...u16(node), ...u16(page)], (body) => body.at(-1) === 0);
      return JSON.parse(textOf(b)) ?? {};
    } catch (err) {
      if (err instanceof SyntaxError || err.rejected) return {};
      throw err;
    }
  },

  async nameOf(slot) {
    const { name } = await this.meta(slot);
    return typeof name === 'string' ? name.trim() : '';
  },

  async child(node, name) {
    const found = (await this.entries(node)).find((e) => e.name.toLowerCase() === name.toLowerCase());
    if (!found) throw new SampleError('No encontré los pads del proyecto activo en el EP-40.');
    return found.id;
  },
  async activeProject() {
    const active = Number((await this.meta(PROJECTS_NODE)).active);
    const project = (await this.entries(PROJECTS_NODE)).find((e) => e.id === active);
    if (!project) throw new SampleError('El EP-40 no informó cuál es el proyecto activo.');
    return { id: project.id, label: Number(project.name) || project.name };
  },

  // Carpeta de un grupo, sólo si el equipo sigue en el proyecto que se ve en la app.
  async groupFolder(project, group) {
    const active = await this.activeProject();
    if (active.label !== project) throw new SampleError(`En el EP-40 está abierto el proyecto ${active.label}, y acá se ve el ${project}. No cambié nada: actualizá los pads y probá de nuevo.`);
    return this.child(await this.child(active.id, 'groups'), group);
  },
  padNode(folder, pad) { return this.child(folder, String(pad).padStart(2, '0')); },
  async symOf(node) { return Number((await this.meta(node)).sym) || 0; },
  // Nombre del sample; corta si ya no está en el equipo.
  async existingName(slot) {
    const sample = await this.meta(slot);
    if (!Object.keys(sample).length) throw new SampleError(`El sample ${slot} ya no está en el EP-40. No cambié nada: actualizá la lista.`);
    return typeof sample.name === 'string' ? sample.name.trim() : '';
  },
  // ESCRIBE el sample de un pad y lo relee para confirmar; nunca repite la escritura.
  async writeSym(node, slot) {
    const text = [...new TextEncoder().encode(JSON.stringify({ sym: slot }))];
    try { await this.request([0x07, 0x01, ...u16(node), ...text, 0]); }
    catch (err) {
      if (err.rejected || this.halted) throw err;
      throw new SampleError('Se cortó la comunicación al asignar y no sé si quedó hecho. Actualizá los pads para ver cómo están.');
    }
    let now = await this.symOf(node);
    if (now !== slot) { await new Promise((r) => setTimeout(r, 200)); now = await this.symOf(node); }
    if (now !== slot) throw new SampleError('El EP-40 no confirmó el cambio. Actualizá los pads para ver cómo están.');
  },

  /* Asigna un sample a un pad del proyecto activo. pad: 1 a 12 en el orden de
     los archivos (1 es el pad 7). Devuelve { previous, name }. */
  async assign({ wanted, project, group, pad, slot }) {
    return this.run(async () => {
      await this.open(wanted);
      const folder = await this.groupFolder(project, group);
      const name = await this.existingName(slot);
      const node = await this.padNode(folder, pad);
      const previous = await this.symOf(node);
      await this.writeSym(node, slot);
      return { previous, name };
    });
  },

  /* Intercambia los samples de dos pads. pads: [{pad, slot}, {pad, slot}] con lo
     que se ve en la app; si en el equipo hay otra cosa, no se toca nada.
     onWrite avisa cada pad ya confirmado, por si se corta por la mitad. */
  async swap({ wanted, project, group, pads, onWrite }) {
    return this.run(async () => {
      await this.open(wanted);
      const folder = await this.groupFolder(project, group);
      const nodes = [];
      for (const { pad, slot } of pads) {
        const node = await this.padNode(folder, pad);
        if (await this.symOf(node) !== slot) throw new SampleError('Los pads cambiaron en el EP-40 desde la última lectura. No cambié nada: actualizá los pads y probá de nuevo.');
        await this.existingName(slot);
        nodes.push(node);
      }
      await this.writeSym(nodes[0], pads[1].slot);
      onWrite(pads[0].pad, pads[1].slot);
      try { await this.writeSym(nodes[1], pads[0].slot); }
      catch (err) { throw new SampleError(`El intercambio quedó a medias: el primer pad cambió y el segundo no se confirmó. ${err.message}`); }
      onWrite(pads[1].pad, pads[0].slot);
    });
  },

  /* Samples asignados a los pads del proyecto activo. Devuelve
     { project, groups: {A: [12 números]}, names: {número: nombre} }.
     Los archivos 01 a 12 de cada grupo van de arriba hacia abajo (01 es el
     pad 7), al revés que las notas MIDI. Un 0 es "el equipo no informa sample". */
  async readPads({ wanted, shouldStop, onProgress }) {
    if (this.reading) return null;
    this.reading = true;
    const check = () => {
      if (shouldStop()) throw new SampleError('Se cortó la lectura porque empezó a sonar un pattern. Detenelo y volvé a leer.');
    };
    try {
      return await this.run(async () => {
        await this.open(wanted);
        const project = await this.activeProject();
        const root = await this.child(project.id, 'groups');
        const groups = {};
        const names = {};
        let done = 0;
        for (const g of ['A', 'B', 'C', 'D']) {
          groups[g] = Array(12).fill(0);
          for (const pad of await this.entries(await this.child(root, g))) {
            const n = Number(pad.name);
            if (!(n >= 1 && n <= 12)) continue;
            check();
            const slot = Number((await this.meta(pad.id)).sym);
            if (slot >= 1 && slot <= 999) {
              groups[g][n - 1] = slot;
              names[slot] ??= await this.nameOf(slot);
            }
            onProgress(++done);
          }
        }
        return { project: project.label, groups, names };
      });
    } finally { this.reading = false; }
  },
};
