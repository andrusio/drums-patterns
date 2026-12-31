const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NAMES = Object.fromEntries(INSTRUMENTS);
const BRUSHES = [['o', 'Suave'], ['x', 'Normal'], ['X', 'Fuerte'], ['r', 'Redoble x2'], ['t', 'Redoble x3']];
const STORE = 'drums-patterns';

/* ---------- Estado ----------
   edits: estilos modificados o creados por el usuario, por id. Un estilo de
   fábrica editado tapa al original; restaurarlo es borrar su entrada. */
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* datos ilegibles: arranca de cero */ }
let edits = {};
for (const [id, s] of Object.entries(saved.edits || {})) {
  try { edits[id] = checkStyle(s); } catch { /* se ignora el estilo dañado */ }
}
const prefs = { volume: 0.8, loops: 0, showAll: false, brush: 'x', tempo: {}, style: 'house', pattern: 0, ...saved.prefs };
// maps: por grupo, qué instrumento suena en cada pad (mismo orden que PADS).
// skip: no mandar al EP-40 lo que no tiene sample; send: excepciones, por grupo.
prefs.midi = { group: 'A', pc: false, clock: false, maps: {}, skip: false, send: {}, ...prefs.midi };
const padMap = () => (prefs.midi.maps[prefs.midi.group] ??= INSTRUMENTS.map(([id]) => id));
const noteFor = (inst) => 36 + GROUPS.indexOf(prefs.midi.group) * 12 + padMap().indexOf(inst);
const undoStack = [];
const muted = new Set();
const soloed = new Set();

const library = () => [
  ...BUILTIN.map((s) => edits[s.id] || s),
  ...Object.values(edits).filter((s) => !isBuiltin(s.id)),
];
const isBuiltin = (id) => BUILTIN.some((s) => s.id === id);
const getStyle = (id) => edits[id] || BUILTIN.find((s) => s.id === id) || BUILTIN[0];
const current = () => getStyle(prefs.style);
const pattern = () => current().patterns[prefs.pattern];
// Tempo, swing y kit elegidos para escuchar un estilo; no cuentan como edición.
const tempo = (s) => ({ bpm: s.bpm, swing: s.swing, kit: s.kit, ...prefs.tempo[s.id] });
const audible = (inst) => (soloed.size ? soloed.has(inst) : !muted.has(inst));
const newId = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ edits, prefs })); }
  catch { toast('No se pudo guardar en este navegador'); }
}

// Toda edición pasa por acá: guarda el punto de deshacer y trabaja sobre una copia.
function snapshot(extra) {
  undoStack.push(JSON.stringify({ edits, style: prefs.style, pattern: prefs.pattern, ...extra }));
  if (undoStack.length > 100) undoStack.shift();
}
function edit(fn) {
  snapshot();
  edits[prefs.style] ??= structuredClone(current());
  fn(edits[prefs.style]);
}

function undo() {
  const last = undoStack.pop();
  if (!last) return;
  const s = JSON.parse(last);
  edits = s.edits;
  Object.assign(prefs, { style: s.style, pattern: s.pattern });
  if (s.tempo) prefs.tempo = s.tempo;
  save(); render();
}

function checkStyle(s) {
  const bad = () => { throw new Error('formato'); };
  if (!s || typeof s.id !== 'string' || typeof s.name !== 'string' || !Array.isArray(s.patterns) || !s.patterns.length) bad();
  const num = (v, lo, hi, def) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
  return {
    id: s.id, name: s.name, group: typeof s.group === 'string' ? s.group : 'Míos',
    bpm: num(s.bpm, 40, 220, 120), swing: num(s.swing, 50, 75, 50),
    kit: KITS[s.kit] ? s.kit : '909', mode: s.mode === 'var' ? 'var' : 'prog',
    patterns: s.patterns.map((p) => {
      if (!p || ![16, 32].includes(p.len) || !p.tracks) bad();
      const tracks = {};
      for (const [id] of INSTRUMENTS) {
        const t = p.tracks[id];
        if (t === undefined) continue;
        if (typeof t !== 'string' || t.length !== p.len || !/^[.oxXrt]+$/.test(t)) bad();
        tracks[id] = t;
      }
      return { name: String(p.name ?? ''), len: p.len, tracks };
    }),
  };
}

/* ---------- Comparación entre patterns ---------- */
const hasHits = (t) => !!t && /[^.]/.test(t);
const reference = (style, i) => (i === 0 ? null : style.patterns[style.mode === 'var' ? 0 : i - 1]);
const isNew = (ref, inst, step) => !!ref && (ref.tracks[inst]?.[step % ref.len] ?? '.') === '.';

function describe(style, i) {
  const p = style.patterns[i];
  const ref = reference(style, i);
  const used = INSTRUMENTS.filter(([id]) => hasHits(p.tracks[id]));
  if (!ref) return used.map(([, n]) => n).join(', ') || 'Vacío';
  const added = used.filter(([id]) => !hasHits(ref.tracks[id])).map(([, n]) => n);
  const gone = INSTRUMENTS.filter(([id]) => hasHits(ref.tracks[id]) && !hasHits(p.tracks[id])).map(([, n]) => n);
  const changed = used.filter(([id]) => hasHits(ref.tracks[id])
    && p.tracks[id] !== fit(ref.tracks[id], p.len)).map(([, n]) => n);
  return [
    added.length && '+ ' + added.join(', '),
    gone.length && '− ' + gone.join(', '),
    changed.length && 'Cambia ' + changed.join(', '),
  ].filter(Boolean).join(' · ') || 'Igual al de referencia';
}

/* ---------- Dibujo ---------- */
function render() {
  const s = current();
  prefs.pattern = Math.min(prefs.pattern, s.patterns.length - 1);
  renderStyles();
  const t = tempo(s);
  $('bpm').value = t.bpm;
  $('swing').value = t.swing;
  $('swingOut').textContent = t.swing + '%';
  $('kit').value = t.kit;
  $('styleName').value = s.name;
  $('mode').value = s.mode;
  $('undo').disabled = !undoStack.length;
  $('resetStyle').textContent = isBuiltin(s.id) ? 'Restaurar original' : 'Borrar estilo';
  $('resetStyle').hidden = !edits[s.id];
  Sound.load(t.kit);
  renderCards();
  renderGrid();
  renderSend();
}

function renderStyles() {
  const groups = Map.groupBy(library(), (s) => s.group);
  $('styles').innerHTML = [...groups].map(([g, list]) => `<h2>${esc(g)}</h2>` + list.map((s) =>
    `<button type="button" class="style" data-style="${esc(s.id)}" aria-current="${s.id === prefs.style}">${esc(s.name)} <small>${tempo(s).bpm}</small></button>`).join('')).join('');
}

function miniature(style, i) {
  const p = style.patterns[i];
  const ref = reference(style, i);
  const rows = visibleTracks(style, false);
  let out = '';
  rows.forEach(([id], y) => {
    for (let x = 0; x < p.len; x++) {
      const v = p.tracks[id]?.[x] ?? '.';
      const cls = v === '.' ? 'q' : isNew(ref, id, x) ? 'n' : 'h';
      out += `<rect class="${cls}" x="${x * 10 + 1}" y="${y * 10 + 1.5}" width="8" height="7"/>`;
    }
  });
  return `<svg viewBox="0 0 ${p.len * 10} ${rows.length * 10}" preserveAspectRatio="none" aria-hidden="true">${out}</svg>`;
}

function renderCards() {
  const s = current();
  $('cards').innerHTML = s.patterns.map((p, i) =>
    `<button type="button" class="card" data-pattern="${i}" aria-current="${i === prefs.pattern}">
      <b><span>${i + 1}</span>${esc(p.name)}</b><em>${esc(describe(s, i))}</em>${miniature(s, i)}</button>`).join('')
    + '<button type="button" class="card add" data-add>Agregar pattern</button>';
  paintQueue();
}

// Las filas son las mismas en todo el estilo, para que no salten al cambiar de pattern.
function visibleTracks(style, all) {
  const list = INSTRUMENTS.filter(([id]) => all || style.patterns.some((p) => hasHits(p.tracks[id])));
  return list.length ? list : INSTRUMENTS;
}

let columns = [];
function renderGrid() {
  const s = current();
  const p = pattern();
  const ref = reference(s, prefs.pattern);
  $('patternName').value = p.name;
  $('remove').disabled = s.patterns.length < 2;
  for (const b of $('length').children) b.setAttribute('aria-pressed', +b.dataset.len === p.len);
  for (const b of $('brush').children) b.setAttribute('aria-pressed', b.dataset.brush === prefs.brush);
  $('legendText').textContent = !ref ? 'Marca lo nuevo a partir del pattern 2'
    : s.mode === 'var' ? 'Nuevo respecto de la base' : 'Nuevo respecto del pattern anterior';

  const steps = Array.from({ length: p.len }, (_, i) => i);
  const grid = $('grid');
  grid.style.setProperty('--len', p.len);
  grid.classList.toggle('long', p.len === 32);
  grid.innerHTML = `<div class="row ruler"><span></span>${steps.map((i) => `<span data-s="${i}">${i % 4 ? '' : (p.len > 16 ? Math.floor(i / 16) + 1 + '.' : '') + ((i % 16) / 4 + 1)}</span>`).join('')}</div>`
    + visibleTracks(s, prefs.showAll).map(([id, name]) => `<div class="row${audible(id) ? '' : ' off'}" data-row="${id}">
      <div class="track"><button type="button" class="name" data-hear="${id}" title="Escuchar">${name}</button>
        <button type="button" class="ms" data-mute="${id}" aria-pressed="${muted.has(id)}" aria-label="Silenciar ${name}" title="Silenciar">M</button>
        <button type="button" class="ms" data-solo="${id}" aria-pressed="${soloed.has(id)}" aria-label="Solo ${name}" title="Solo">S</button></div>
      ${steps.map((i) => {
        const v = p.tracks[id]?.[i] ?? '.';
        return `<button type="button" class="cell${Math.floor(i / 4) % 2 ? '' : ' beat'}${v !== '.' && isNew(ref, id, i) ? ' new' : ''}" data-inst="${id}" data-s="${i}" data-v="${v}" aria-label="${name}, paso ${i + 1}" aria-pressed="${v !== '.'}"></button>`;
      }).join('')}</div>`).join('');
  columns = steps.map((i) => grid.querySelectorAll(`[data-s="${i}"]`));
  lit = null;
}

let toastTimer;
function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2600);
}

/* ---------- Reproducción ----------
   Un reloj programa los golpes 120 ms por adelantado sobre el tiempo del
   AudioContext; la pantalla sigue una cola de eventos con esos tiempos. */
const player = { on: false, style: null, pattern: 0, step: 0, loops: 0, next: 0, queued: null, timer: 0, events: [], once: false, clock: false, ending: false };

// once: toca una sola vuelta, sin swing y con clock, para grabarla en el EP-40.
async function play(once = false) {
  if (player.on || player.starting) return;
  player.starting = true;
  try {
    Sound.init();
    await Sound.ctx.resume();
    await Sound.load(tempo(current()).kit);
    await Midi.sync();
  } finally { player.starting = false; }
  const clock = !!Midi.output && (once || prefs.midi.clock);
  Object.assign(player, {
    on: true, style: prefs.style, pattern: prefs.pattern, step: 0, loops: 0,
    next: Sound.ctx.currentTime + 0.06, queued: null, events: [], once, clock, ending: false,
    skip: once ? skipped() : null, // un envío no cambia a mitad de camino
  });
  if (clock) {
    // Un tiempo de clock antes de arrancar, para que el equipo tome el tempo.
    const tick = 60 / tempo(current()).bpm / 24;
    for (let i = 0; i < 24; i++) Midi.realtime(0xF8, player.next + tick * i);
    player.next += tick * 24;
    Midi.realtime(0xFA, player.next - 0.002);
  }
  document.body.classList.add('playing');
  $('play').querySelector('span').textContent = 'Stop';
  $('play').setAttribute('aria-label', 'Detener');
  player.timer = setInterval(schedule, 25);
  schedule();
  requestAnimationFrame(follow);
}

// La parada va después de todo lo que ya está programado.
function stopClock() {
  if (player.clock) Midi.realtime(0xFC, player.next);
  player.clock = false;
}

function stop() {
  if (!player.on) return;
  stopClock();
  player.on = false;
  clearInterval(player.timer);
  player.queued = null;
  Sound.silence();
  Midi.offsets = [];
  document.body.classList.remove('playing');
  $('play').querySelector('span').textContent = 'Play';
  $('play').setAttribute('aria-label', 'Reproducir');
  light(null);
  paintProgress(-1, 0);
  paintQueue();
  if (player.once) finishSend(player.ending);
}

// Un golpe va al EP-40, a la PC o a los dos.
function sound(inst, char, at, gap, kit, toEp = true) {
  // Con clock, las notas van apenas después del pulso para caer en el paso correcto.
  if (toEp) Midi.hit(noteFor(inst), char, at + (player.clock ? 0.002 : 0), gap);
  if (!Midi.output || prefs.midi.pc) Sound.hit(inst, char, at, gap, kit);
}

function schedule() {
  const now = Sound.ctx.currentTime;
  Midi.sample();
  if (player.ending) {
    if (now >= player.next) stop();
    return;
  }
  if (player.next < now) player.next = now + 0.02; // la pestaña estuvo frenada
  while (player.next < now + 0.12) {
    // Los cambios de pattern entran al empezar el compás siguiente.
    if (player.queued && !player.once && player.step % 16 === 0) {
      Object.assign(player, player.queued, { step: 0, loops: 0, queued: null });
    }
    const s = getStyle(player.style);
    player.pattern = Math.min(player.pattern, s.patterns.length - 1);
    const p = s.patterns[player.pattern];
    if (player.step >= p.len) player.step = 0;
    const t = tempo(s);
    if (player.once) t.swing = 50; // el swing lo pone el EP-40 al cuantizar
    const dur = 60 / t.bpm / 4;
    if (player.clock) for (let i = 0; i < 6; i++) Midi.realtime(0xF8, player.next + (dur * i) / 6);
    const at = player.next + (player.step % 2 ? dur * (t.swing / 50 - 1) : 0);
    // Con swing, los pasos pares duran más que los impares.
    const gap = dur * (player.step % 2 ? 2 - t.swing / 50 : t.swing / 50);
    const skip = player.skip ?? skipped();
    for (const [id] of INSTRUMENTS) {
      let v = p.tracks[id]?.[player.step] ?? '.';
      if (player.once && v === 't') v = 'r'; // el EP-40 cuantiza como mucho a 1/32
      if (v !== '.' && audible(id)) sound(id, v, at, gap, t.kit, !skip.has(id));
    }
    player.events.push({ at, style: player.style, pattern: player.pattern, step: player.step, len: p.len });
    player.next += dur;
    if (++player.step >= p.len && player.once) {
      player.ending = true;
      stopClock();
      return;
    }
    if (player.step >= p.len) {
      player.step = 0;
      player.loops++;
      if (prefs.loops && player.loops >= prefs.loops && !player.queued) {
        player.pattern = (player.pattern + 1) % s.patterns.length;
        player.loops = 0;
      }
    }
  }
}

function follow() {
  if (!player.on) return;
  const now = Sound.ctx.currentTime;
  let e = null;
  while (player.events.length && player.events[0].at <= now) e = player.events.shift();
  if (e) {
    const waiting = document.querySelector('.card.queued');
    // Al recorrer, la vista acompaña al audio salvo que se esté dibujando o haya un cambio pedido.
    if (prefs.loops && !player.once && !player.queued && !paint && e.style === prefs.style && e.pattern !== prefs.pattern && !player.events.some((x) => x.pattern === prefs.pattern)) {
      prefs.pattern = e.pattern;
      save(); renderCards(); renderGrid();
    } else if (waiting && !player.queued) paintQueue();
    const seen = e.style === prefs.style;
    light(seen && e.pattern === prefs.pattern ? e.step : null);
    paintProgress(seen ? e.pattern : -1, ((e.step + 1) / e.len) * 100);
  }
  requestAnimationFrame(follow);
}

let lit = null;
function light(step) {
  if (lit !== null) columns[lit]?.forEach((c) => c.classList.remove('now'));
  if (step !== null) columns[step]?.forEach((c) => c.classList.add('now'));
  lit = step;
}
function paintProgress(index, pct) {
  document.querySelectorAll('.card[data-pattern]').forEach((c, i) => c.style.setProperty('--p', i === index ? pct + '%' : '0%'));
}
function paintQueue() {
  const q = player.queued;
  document.querySelectorAll('.card[data-pattern]').forEach((c, i) =>
    c.classList.toggle('queued', !!q && q.style === prefs.style && q.pattern === i));
}

function go(style, index) {
  prefs.style = style;
  prefs.pattern = index;
  if (player.on) {
    player.queued = { style, pattern: index };
    Sound.load(tempo(getStyle(style)).kit);
  }
  save(); render();
  document.querySelector('.style[aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

async function audition(inst, char = 'x') {
  Sound.init();
  const { kit, bpm } = tempo(current());
  await Promise.all([Sound.ctx.resume(), Sound.load(kit)]);
  sound(inst, char, Sound.ctx.currentTime, 15 / bpm, kit);
}

/* ---------- Dibujar en la grilla ---------- */
let paint = null; // valor que se está pintando mientras se arrastra
function setCell(cell, v) {
  const { inst, s } = cell.dataset;
  const p = pattern();
  const track = p.tracks[inst] ?? '.'.repeat(p.len);
  if (track[s] === v) return;
  p.tracks[inst] = track.slice(0, +s) + v + track.slice(+s + 1);
  if (!hasHits(p.tracks[inst])) delete p.tracks[inst];
  cell.dataset.v = v;
  cell.setAttribute('aria-pressed', v !== '.');
  cell.classList.toggle('new', v !== '.' && isNew(reference(current(), prefs.pattern), inst, +s));
  if (v !== '.' && !player.on) audition(inst, v);
}
function beginPaint(cell) {
  const v = cell.dataset.v === prefs.brush ? '.' : prefs.brush;
  edit(() => {});
  setCell(cell, v);
  return v;
}
function endPaint() {
  paint = null;
  save();
  const focus = document.activeElement?.closest?.('.cell');
  render();
  if (focus) document.querySelector(`.cell[data-inst="${focus.dataset.inst}"][data-s="${focus.dataset.s}"]`)?.focus({ preventScroll: true });
}
let lastPointer = '';
$('grid').addEventListener('pointerdown', (e) => {
  lastPointer = e.pointerType;
  const cell = e.target.closest('.cell');
  if (cell && e.button === 0 && e.pointerType !== 'touch') paint = beginPaint(cell);
});
$('grid').addEventListener('pointerover', (e) => {
  const cell = e.target.closest('.cell');
  if (paint && cell) setCell(cell, paint);
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { if (paint) endPaint(); });
$('grid').addEventListener('click', (e) => {
  const cell = e.target.closest('.cell');
  // Con el dedo se dibuja de a un toque, así arrastrar desplaza la grilla. detail 0 = teclado.
  if (cell && (lastPointer === 'touch' || e.detail === 0)) { beginPaint(cell); endPaint(); }
  const { hear, mute, solo } = e.target.dataset;
  if (hear) audition(hear);
  for (const [id, set] of [[mute, muted], [solo, soloed]]) {
    if (!id) continue;
    if (!set.delete(id)) set.add(id);
    renderGrid();
  }
});

/* ---------- Controles ---------- */
$('kit').innerHTML = Object.keys(KITS).map((k) => `<option>${k}</option>`).join('');
$('brush').innerHTML = BRUSHES.map(([v, n]) => `<button type="button" data-brush="${v}">${n}</button>`).join('');
$('volume').value = prefs.volume;
$('loops').value = prefs.loops;
$('showAll').checked = prefs.showAll;
Sound.setVolume(prefs.volume);

const on = (id, type, fn) => $(id).addEventListener(type, fn);
function setTempo(change) {
  prefs.tempo[prefs.style] = { ...prefs.tempo[prefs.style], ...change };
  save();
  const t = tempo(current());
  $('bpm').value = t.bpm;
  $('swingOut').textContent = t.swing + '%';
  renderStyles();
  renderSend();
}
const setBpm = (v) => setTempo({ bpm: Math.min(220, Math.max(40, Math.round(v) || current().bpm)) });

on('play', 'click', () => (player.on ? stop() : play()));
on('bpm', 'change', (e) => setBpm(+e.target.value));
document.querySelectorAll('[data-bpm]').forEach((b) => b.addEventListener('click', () => setBpm(tempo(current()).bpm + +b.dataset.bpm)));
on('swing', 'input', (e) => setTempo({ swing: +e.target.value }));
on('kit', 'change', async (e) => { const kit = e.target.value; const id = prefs.style; await Sound.load(kit); if (id === prefs.style) setTempo({ kit }); });
on('volume', 'input', (e) => { prefs.volume = +e.target.value; Sound.setVolume(prefs.volume); save(); });
on('loops', 'change', (e) => { prefs.loops = +e.target.value; player.loops = 0; save(); });
on('showAll', 'change', (e) => { prefs.showAll = e.target.checked; save(); renderGrid(); });
on('brush', 'click', (e) => { if (e.target.dataset.brush) { prefs.brush = e.target.dataset.brush; save(); renderGrid(); } });

on('styles', 'click', (e) => {
  const b = e.target.closest('[data-style]');
  if (b) go(b.dataset.style, 0);
});
on('cards', 'click', (e) => {
  const card = e.target.closest('.card');
  if (!card) return;
  if ('add' in card.dataset) {
    edit((s) => { s.patterns.push({ ...structuredClone(s.patterns.at(-1)), name: `Pattern ${s.patterns.length + 1}` }); });
    go(prefs.style, current().patterns.length - 1);
  } else go(prefs.style, +card.dataset.pattern);
});

on('undo', 'click', undo);
on('mode', 'change', (e) => { edit((s) => { s.mode = e.target.value; }); save(); render(); });
on('styleName', 'change', (e) => {
  const name = e.target.value.trim();
  if (name) { edit((s) => { s.name = name; }); save(); }
  render();
});
on('patternName', 'change', (e) => {
  const name = e.target.value.trim();
  if (name) { edit((s) => { s.patterns[prefs.pattern].name = name; }); save(); }
  render();
});
on('length', 'click', (e) => {
  const len = +e.target.dataset.len;
  if (!len || len === pattern().len) return;
  edit((s) => {
    const p = s.patterns[prefs.pattern];
    p.len = len;
    for (const id in p.tracks) p.tracks[id] = fit(p.tracks[id], len);
  });
  save(); render();
});
on('duplicate', 'click', () => {
  edit((s) => {
    const copy = structuredClone(s.patterns[prefs.pattern]);
    copy.name += ' (copia)';
    s.patterns.splice(prefs.pattern + 1, 0, copy);
  });
  go(prefs.style, prefs.pattern + 1);
});
on('clear', 'click', () => { edit((s) => { s.patterns[prefs.pattern].tracks = {}; }); save(); render(); });
on('remove', 'click', () => {
  if (current().patterns.length < 2) return;
  edit((s) => { s.patterns.splice(prefs.pattern, 1); });
  go(prefs.style, Math.max(0, prefs.pattern - 1));
  toast('Pattern borrado. Podés deshacerlo.');
});
on('resetStyle', 'click', () => {
  const id = prefs.style;
  snapshot({ tempo: prefs.tempo });
  delete edits[id];
  delete prefs.tempo[id];
  go(isBuiltin(id) ? id : BUILTIN[0].id, 0);
  toast(isBuiltin(id) ? 'Estilo restaurado. Podés deshacerlo.' : 'Estilo borrado. Podés deshacerlo.');
});
on('newStyle', 'click', () => {
  snapshot();
  const id = newId();
  edits[id] = {
    id, name: 'Estilo nuevo', group: 'Míos', bpm: 120, swing: 50, kit: '909', mode: 'prog',
    patterns: [{ name: 'Solo bombo', len: 16, tracks: { kick: 'X...X...X...X...' } }],
  };
  go(id, 0);
  $('styleName').select();
});

on('export', 'click', () => {
  // Se exporta la biblioteca completa, con el tempo y el kit elegidos para cada estilo.
  const data = { app: STORE, version: 1, styles: library().map((s) => ({ ...s, ...tempo(s) })) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'biblioteca-patterns.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
on('import', 'click', () => $('importFile').click());
on('importFile', 'change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== STORE || !Array.isArray(data.styles)) throw new Error('formato');
    const styles = data.styles.map(checkStyle);
    snapshot({ tempo: prefs.tempo });
    let count = 0;
    for (const s of styles) {
      const original = BUILTIN.find((b) => b.id === s.id);
      delete edits[s.id];
      prefs.tempo[s.id] = { bpm: s.bpm, swing: s.swing, kit: s.kit };
      // Los de fábrica sin cambios no se guardan como edición.
      if (original && JSON.stringify([original.name, original.mode, checkStyle(original).patterns]) === JSON.stringify([s.name, s.mode, s.patterns])) continue;
      edits[s.id] = s;
      count++;
    }
    save(); render();
    toast(`Biblioteca importada: ${count} estilos propios o editados`);
  } catch { toast('Ese archivo no es una biblioteca de patterns válida'); }
});

/* ---------- Conexión con el EP-40 ---------- */
let midiError = '';
async function connectMidi() {
  midiError = '';
  try {
    await Midi.connect(prefs.midi.port);
    prefs.midi.on = true;
    prefs.midi.port = Midi.wanted;
    save();
  } catch (err) {
    midiError = err.name === 'NotAllowedError' || err.name === 'SecurityError'
      ? 'El navegador no tiene permiso para usar MIDI. Habilitalo desde el ícono a la izquierda de la dirección.'
      : 'No se pudo iniciar MIDI en este navegador.';
  }
  renderMidi();
}

function renderMidi() {
  const { group, pc } = prefs.midi;
  $('midiOpen').textContent = Midi.output ? `Conectado, grupo ${group}` : 'Sin conectar';
  $('midiOpen').classList.toggle('linked', !!Midi.output);
  const list = Midi.outputs;
  $('midiStatus').textContent = !Midi.supported ? 'Este navegador no tiene MIDI. Usá Chrome o Edge.'
    : midiError || (!Midi.access ? 'Enchufá el EP-40 por USB, prendelo y conectá.'
      : Midi.output ? `Enviando a ${Midi.output.name}.`
        : list.length ? 'Elegí el puerto del EP-40.' : 'No aparece ningún equipo MIDI. Revisá el cable USB y que esté prendido.');
  $('midiConnect').hidden = !Midi.supported || !!Midi.access;
  $('midiSetup').hidden = !Midi.access;
  $('midiPort').innerHTML = '<option value="">Ninguno</option>'
    + list.map((o) => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('');
  $('midiPort').value = Midi.output?.id ?? '';
  for (const b of document.querySelectorAll('.group-seg button')) b.setAttribute('aria-pressed', b.dataset.group === group);
  $('midiPc').checked = pc;
  $('midiClock').checked = prefs.midi.clock;
  renderSend();
  const map = padMap();
  $('pads').innerHTML = PAD_LAYOUT.map((label) => {
    const inst = map[PADS.indexOf(label)];
    return `<div class="pad"><button type="button" data-hear="${inst}" aria-label="Probar pad ${label}">${label}</button>
      <select data-pad="${label}" aria-label="Instrumento del pad ${label}">${INSTRUMENTS.map(([id, n]) =>
        `<option value="${id}"${id === inst ? ' selected' : ''}>${n}</option>`).join('')}</select><small data-sample></small></div>`;
  }).join('');
  renderPadSamples();
}

/* Envío guiado de un estilo: el EP-40 no cambia de pattern por MIDI, así que
   entre uno y otro la app dice qué tocar en el equipo. */
const sent = new Map(); // "estilo|grupo|pattern" -> contenido enviado
const sentKey = (i) => `${prefs.style}|${prefs.midi.group}|${i}`;
const content = (p) => {
  const skip = skipped();
  return JSON.stringify([p.len, Object.entries(p.tracks).filter(([id]) => !skip.has(id))]);
};
// Si el pattern se editó después de enviarlo, vuelve a figurar como pendiente.
const isSent = (i) => sent.get(sentKey(i)) === content(current().patterns[i]);
const hasRolls = (p) => /[rt]/.test(Object.values(p.tracks).join(''));

function renderSend() {
  const s = current();
  const i = prefs.pattern;
  const p = pattern();
  const t = tempo(s);
  const { group } = prefs.midi;
  const done = s.patterns.filter((_, n) => isSent(n)).length;
  $('sendWhat').textContent = `${s.name}: ${done} de ${s.patterns.length} enviados al grupo ${group}`;
  $('sendList').innerHTML = s.patterns.map((q, n) =>
    `<button type="button" data-send="${n}" class="${isSent(n) ? 'sent' : ''}" aria-current="${n === i}" title="${esc(q.name)}" aria-label="${n + 1}, ${esc(q.name)}${isSent(n) ? ', enviado' : ''}">${n + 1}</button>`).join('');
  const steps = [
    `Apretá <b>SHIFT + ${group}</b> para ir al próximo pattern vacío.`,
    p.len === 32 && 'Mantené <b>RECORD</b> y tocá <b>+</b> hasta que marque <b>2 compases</b>.',
    // El timing sólo se menciona cuando hay que cambiarlo.
    hasRolls(p) ? 'Mantené <b>TIMING</b> y girá la perilla <b>X</b> hasta <b>1/32</b>, porque tiene redobles.'
      : i > 0 && hasRolls(s.patterns[i - 1]) && 'Mantené <b>TIMING</b> y girá la perilla <b>X</b> para volver a <b>1/16</b>.',
    'Apretá <b>RECORD</b>, fijate que quede encendido y enviá.',
  ].filter(Boolean);
  $('sendSteps').innerHTML = steps.map((x) => `<li>${x}</li>`).join('');
  $('sendSetup').textContent = `Una sola vez: clock MIDI en “in” (ajuste 101), timing 1/16 y swing ${t.swing}% (TIMING y perillas X e Y). El tempo, ${t.bpm} BPM, lo manda la app.`;
  $('midiSend').textContent = player.on && player.once ? 'Cancelar' : `Enviar ${i + 1}: ${p.name}`;
  const skip = skipped();
  const used = INSTRUMENTS.filter(([id]) => hasHits(p.tracks[id] ?? ''));
  const out = used.filter(([id]) => skip.has(id)).map(([, n]) => n);
  const empty = used.length > 0 && out.length === used.length;
  $('sendSkip').hidden = !out.length;
  $('sendSkip').textContent = empty ? 'Este pattern no tiene nada para enviar: todos sus instrumentos están silenciados por no tener sample.'
    : `No se envía, por no tener sample: ${out.join(', ')}.`;
  $('midiSend').disabled = !Midi.output || (empty && !(player.on && player.once));
}
function sendState(msg) { $('sendStatus').textContent = msg; }

function finishSend(complete) {
  if (!complete) { sendState('Envío cancelado. Vaciá ese pattern en el EP-40 antes de repetirlo.'); renderSend(); return; }
  const count = current().patterns.length;
  const i = prefs.pattern;
  // Si durante el envío se eligió otro pattern, se marca el que sonó y no se avanza.
  if (player.style !== prefs.style || player.pattern !== i) {
    sent.set(`${player.style}|${prefs.midi.group}|${player.pattern}`, player.sending);
    sendState('Enviado.'); renderSend(); return;
  }
  sent.set(sentKey(i), player.sending);
  const next = Array.from({ length: count }, (_, n) => (i + 1 + n) % count).find((n) => !isSent(n));
  if (next === undefined) { sendState('Estilo completo.'); renderSend(); return; }
  go(prefs.style, next);
  sendState(`Listo el ${i + 1}. Sigue el ${next + 1}.`);
}

on('midiSend', 'click', async () => {
  if (player.on && player.once) { stop(); return; }
  stop();
  sendState('Enviando…');
  player.sending = content(pattern());
  await play(true);
  renderSend();
});
on('sendList', 'click', (e) => {
  if (e.target.dataset.send && !(player.on && player.once)) { sendState(''); go(prefs.style, +e.target.dataset.send); }
});
on('midiClock', 'change', (e) => { prefs.midi.clock = e.target.checked; save(); });

Midi.onchange = renderMidi;
$('midiGroup').innerHTML = $('padGroup').innerHTML = GROUPS.map((g) => `<button type="button" data-group="${g}">${g}</button>`).join('');
on('midiOpen', 'click', () => { renderMidi(); $('midi').showModal(); });
on('midiClose', 'click', () => $('midi').close());
on('midiPads', 'click', () => { $('midi').close(); openHelp(); });
on('midiConnect', 'click', connectMidi);
on('midiPort', 'change', async (e) => {
  midiError = '';
  try {
    await Midi.select(e.target.value);
    prefs.midi.port = Midi.wanted;
    save();
  } catch { midiError = 'Ese puerto está ocupado. Cerrá la EP Sample Tool u otro programa que lo use y volvé a elegirlo.'; }
  renderMidi();
});
for (const id of ['midiGroup', 'padGroup']) on(id, 'click', (e) => {
  if (!e.target.dataset.group || (player.on && player.once)) return;
  prefs.midi.group = e.target.dataset.group;
  save(); renderMidi();
});
on('midiPc', 'change', (e) => { prefs.midi.pc = e.target.checked; save(); });
on('pads', 'click', (e) => { if (e.target.dataset.hear) audition(e.target.dataset.hear); });
on('pads', 'change', (e) => {
  // Si el instrumento ya estaba en otro pad, los dos se intercambian.
  const map = padMap();
  const to = PADS.indexOf(e.target.dataset.pad);
  const from = map.indexOf(e.target.value);
  [map[to], map[from]] = [map[from], map[to]];
  suggestion = replaced = null;
  save(); renderMidi();
  $('pads').querySelector(`[data-pad="${PADS[to]}"]`).focus();
});
/* Qué sample tiene cada pad en el proyecto activo del EP-40. Se guarda la
   última lectura; si en el equipo se cambia algo, hay que volver a leer. */
const PAD_STORE = STORE + '-pads';
let padData = null;
try {
  const d = JSON.parse(localStorage.getItem(PAD_STORE));
  if (d?.names && GROUPS.every((g) => Array.isArray(d.groups?.[g]))) padData = d;
} catch { /* sin lectura previa */ }

/* Instrumentos cuyo pad no tiene un sample que les corresponda. La clave de
   cada excepción incluye el sample: si el pad cambia, la excepción caduca. */
function unmatched() {
  const slots = padData?.groups[prefs.midi.group];
  if (!slots?.some(Boolean)) return []; // sin lectura del grupo no se puede saber
  const map = padMap();
  return INSTRUMENTS.map(([id]) => ({ id, slot: slots[PAD_LAYOUT.indexOf(PADS[map.indexOf(id)])] }))
    .filter(({ id, slot }) => !clues(slot, padData.names[slot])[id])
    .map(({ id, slot }) => ({ id, key: `${id}:${slot}`, send: !!prefs.midi.send[prefs.midi.group]?.includes(`${id}:${slot}`) }));
}
const skipped = () => new Set(prefs.midi.skip ? unmatched().filter((x) => !x.send).map((x) => x.id) : []);

function renderSkip() {
  const list = unmatched();
  $('skipBox').hidden = !list.length;
  $('skipMissing').checked = prefs.midi.skip;
  $('skipDetail').hidden = !prefs.midi.skip;
  $('skipList').innerHTML = list.map(({ id, key, send }) =>
    `<button type="button" data-key="${key}" aria-pressed="${!send}">${instName(id)}</button>`).join('');
}
on('skipMissing', 'change', (e) => { prefs.midi.skip = e.target.checked; save(); renderMidi(); });
on('skipList', 'click', (e) => {
  const { key } = e.target.dataset;
  if (!key) return;
  const list = (prefs.midi.send[prefs.midi.group] ??= []);
  if (list.includes(key)) list.splice(list.indexOf(key), 1); else list.push(key);
  save(); renderMidi();
  $('skipList').querySelector(`[data-key="${key}"]`)?.focus();
});

/* Botón de leer del equipo: con texto la primera vez y, cuando ya hay datos,
   un ícono de sincronizar que gira mientras lee. */
function syncButton(b, update, first) {
  const busy = Samples.reading;
  const label = busy ? 'Leyendo…' : update || first;
  b.disabled = busy;
  b.classList.toggle('sync', !!update);
  b.classList.toggle('busy', busy);
  b.title = update ? label : '';
  if (!update) { b.removeAttribute('aria-label'); b.textContent = label; return; }
  b.setAttribute('aria-label', label);
  // Sin redibujarlo si ya está, para no cortar el giro.
  if (!b.querySelector('svg')) {
    b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11A8 8 0 0 0 5.6 6.8L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.4 4.2L20 15.5M20 20v-4.5h-4.5"/></svg>`;
  }
}

function renderPadSamples() {
  const skip = skipped();
  const map = padMap();
  // PAD_LAYOUT va en el mismo orden que los archivos del equipo: 7, 8, 9, 4…
  [...$('pads').querySelectorAll('[data-sample]')].forEach((el, i) => {
    const slot = padData?.groups[prefs.midi.group][i];
    const text = !padData ? '' : slot ? `${String(slot).padStart(3, '0')} ${padData.names[slot] || ''}`.trim() : 'Sin dato';
    el.textContent = text + (skip.has(map[PADS.indexOf(PAD_LAYOUT[i])]) ? ' (no se envía)' : '');
    el.title = text;
    el.hidden = !padData;
    el.parentElement.firstElementChild.draggable = !!slot; // sin sample no hay qué llevar
  });
  syncButton($('readPads'), padData ? 'Actualizar samples de los pads' : '', 'Ver qué sample tiene cada pad');
  const back = assigned?.group === prefs.midi.group && assigned.project === padData?.project;
  $('undoAssign').hidden = !back;
  if (back) $('undoAssign').textContent = !assigned.slot ? `Deshacer el cambio entre ${PAD_LAYOUT[assigned.i]} y ${PAD_LAYOUT[assigned.swap]}` : `Devolver el ${String(assigned.slot).padStart(3, '0')} al pad ${PAD_LAYOUT[assigned.i]}`;
  renderSuggestion();
  renderSkip();
}
/* Sugerencia de instrumentos: se muestra y recién cambia algo si se acepta. */
let suggestion = null; // { group, map, changes, missing }
let replaced = null;   // { group, map }: cómo estaba antes de aplicar
const instName = (id) => INSTRUMENTS.find(([i]) => i === id)[1];
function renderSuggestion() {
  const { group } = prefs.midi;
  if (suggestion?.group !== group) suggestion = null;
  if (replaced?.group !== group) replaced = null;
  $('suggestPads').hidden = !padData?.groups[group].some(Boolean) || !!suggestion;
  $('undoPads').hidden = !replaced;
  $('suggestion').hidden = !suggestion;
  if (!suggestion) return;
  const { changes, missing } = suggestion;
  $('suggestTitle').textContent = changes.length ? `Cambios propuestos para el grupo ${group}` : `El grupo ${group} ya está bien asignado`;
  $('suggestList').innerHTML = changes.map((c) => `<li><b>${c.pad}</b><span>${instName(c.from)} → <strong>${instName(c.to)}</strong>
    <small>${c.matched ? esc(c.sample) : 'Cambia de lugar con otro pad'}</small></span></li>`).join('');
  $('suggestMissing').textContent = missing.length
    ? `No reconocí ningún sample para: ${missing.map(instName).join(', ')}. En los patterns van a sonar con lo que tenga su pad.` : '';
  $('suggestApply').hidden = !changes.length;
  $('suggestCancel').textContent = changes.length ? 'Descartar' : 'Entendido';
}
on('suggestPads', 'click', () => {
  const { group } = prefs.midi;
  const map = padMap();
  const pads = PAD_LAYOUT.map((label, i) => {
    const slot = padData.groups[group][i];
    return { label, slot, name: padData.names[slot], inst: map[PADS.indexOf(label)] };
  });
  const { insts, matched, missing } = suggestPads(pads);
  suggestion = {
    group,
    missing,
    map: PADS.map((label) => insts[PAD_LAYOUT.indexOf(label)]),
    changes: pads.map((p, i) => ({ pad: p.label, from: p.inst, to: insts[i], matched: matched[i], sample: `${String(p.slot).padStart(3, '0')} ${p.name || ''}` }))
      .filter((c) => c.from !== c.to),
  };
  replaced = null;
  renderSuggestion();
  $(suggestion.changes.length ? 'suggestApply' : 'suggestCancel').focus();
});
on('suggestApply', 'click', () => {
  replaced = { group: suggestion.group, map: [...padMap()] };
  prefs.midi.maps[suggestion.group] = suggestion.map;
  suggestion = null;
  save(); renderMidi();
  $('undoPads').focus();
});
on('suggestCancel', 'click', () => { suggestion = null; renderSuggestion(); $('suggestPads').focus(); });
on('undoPads', 'click', () => {
  prefs.midi.maps[replaced.group] = replaced.map;
  replaced = null;
  save(); renderMidi();
  $('suggestPads').focus();
});
function padState(msg) { $('padStatus').textContent = msg; }
function padIdle() {
  if (Samples.reading) return;
  const none = padData && !GROUPS.some((g) => padData.groups[g].some(Boolean));
  padState(!padData ? 'Antes de leer, cerrá la EP Sample Tool.'
    : none ? `El EP-40 no informó samples en los pads del proyecto ${padData.project}.`
      : `Proyecto ${padData.project}, leído el ${new Date(padData.date).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}. Si cambiás de proyecto o de sonidos, actualizá.`);
}
on('readPads', 'click', async () => {
  if (Samples.reading || writing) return;
  if (player.on || player.starting) { padState('Detené la reproducción antes de leer.'); return; }
  try {
    const job = Samples.readPads({
      wanted: prefs.midi.port,
      shouldStop: () => player.on || player.starting,
      onProgress: (n) => padState(`Leyendo pads: ${n} de 48`),
    });
    padState('Conectando…');
    renderPadSamples();
    const data = await job;
    padData = { ...data, date: Date.now() };
    suggestion = assigned = null;
    try { localStorage.setItem(PAD_STORE, JSON.stringify(padData)); } catch { /* queda sólo en memoria */ }
    padIdle();
  } catch (err) {
    padState(err instanceof SampleError ? err.message : 'No se pudo leer el EP-40.');
    if (!(err instanceof SampleError)) console.error(err);
  }
  renderPadSamples();
  renderSend();
  renderBanks();
});
/* Arrastrar un sample de la librería a un pad lo asigna en el EP-40, y arrastrar
   un pad sobre otro intercambia sus samples. Siempre en el proyecto activo: es
   lo único que la app escribe en el equipo. */
let dragged = null;   // { slot } desde la librería o { pad } desde otro pad
let assigned = null;  // último cambio, para poder volver atrás
const padIndex = (el) => [...$('pads').children].indexOf(el);
function padFrom(e) {
  const pad = dragged && e.target.closest?.('.pad');
  return pad && padIndex(pad) !== dragged.pad ? pad : null;
}
function startDrag(e, what, text) {
  dragged = what;
  e.dataTransfer.setData('text/plain', text);
  e.dataTransfer.effectAllowed = 'copyMove';
  $('pads').classList.add('dropping');
}
const markDrop = (pad) => { for (const p of $('pads').children) p.classList.toggle('drop', p === pad); };
on('bankList', 'dragstart', (e) => {
  const b = e.target.closest?.('[data-play]');
  if (b) startDrag(e, { slot: +b.dataset.play }, b.textContent);
});
on('pads', 'dragstart', (e) => {
  const b = e.target.closest?.('[data-hear]');
  if (b) startDrag(e, { pad: padIndex(b.parentElement) }, b.parentElement.querySelector('[data-sample]').title);
});
for (const id of ['bankList', 'pads']) on(id, 'dragend', () => { dragged = null; markDrop(null); $('pads').classList.remove('dropping'); });
on('pads', 'dragover', (e) => {
  const pad = padFrom(e);
  markDrop(pad);
  if (pad) { e.preventDefault(); e.dataTransfer.dropEffect = dragged.slot ? 'copy' : 'move'; }
});
on('pads', 'dragleave', (e) => { if (!$('pads').contains(e.relatedTarget)) markDrop(null); });
on('pads', 'drop', (e) => {
  const pad = padFrom(e);
  if (!pad) return;
  e.preventDefault();
  markDrop(null);
  if (dragged.slot) assignSample(padIndex(pad), dragged.slot);
  else swapPads(dragged.pad, padIndex(pad));
});

let writing = false; // un cambio por vez
// Motivo por el que ahora no se puede escribir en el equipo, o vacío.
const writeBlock = () => (!Midi.supported ? 'Este navegador no tiene MIDI. Usá Chrome o Edge.'
  : !padData ? 'Primero tocá “Ver qué sample tiene cada pad”, para saber en qué proyecto estás.'
    : Samples.reading ? 'Esperá a que termine la lectura para asignar.'
      : writing ? 'Esperá a que termine el cambio anterior y repetí este.'
        : player.on || player.starting ? 'Detené la reproducción antes de asignar.' : '');
const slotCode = (slot) => String(slot).padStart(3, '0');
function savePads() {
  try { localStorage.setItem(PAD_STORE, JSON.stringify(padData)); } catch { /* queda sólo en memoria */ }
}
function writeFailed(err) {
  padState(err instanceof SampleError ? err.message : 'No se pudo asignar el sample.');
  if (!(err instanceof SampleError)) console.error(err);
}

async function swapPads(i, j, undoing = false) {
  const { group } = prefs.midi;
  const block = writeBlock();
  if (block) { padState(block); return; }
  const { project, names } = padData;
  const slots = padData.groups[group];
  const [a, b] = [slots[i], slots[j]];
  const [la, lb] = [PAD_LAYOUT[i], PAD_LAYOUT[j]];
  if (!a || !b) { padState(`El pad ${a ? lb : la} no tiene un sample informado, así que no hay con qué intercambiar. Arrastrale uno desde los bancos.`); return; }
  if (a === b) { padState(`Los pads ${la} y ${lb} ya tienen el mismo sample.`); return; }
  padState(`Intercambiando los pads ${la} y ${lb} del grupo ${group}…`);
  assigned = null;
  writing = true;
  try {
    await Samples.swap({
      wanted: prefs.midi.port, project, group,
      pads: [{ pad: i + 1, slot: a }, { pad: j + 1, slot: b }],
      onWrite(pad, slot) { slots[pad - 1] = slot; savePads(); },
    });
    if (!undoing) assigned = { project, group, i, swap: j };
    padState(`Listo: el pad ${la} tiene ${slotCode(b)} ${names[b]} y el ${lb} tiene ${slotCode(a)} ${names[a]}.`);
  } catch (err) { writeFailed(err); }
  writing = false;
  suggestion = null;
  renderMidi();
}

async function assignSample(i, slot, undoing = false) {
  const { group } = prefs.midi;
  const label = PAD_LAYOUT[i];
  const block = writeBlock();
  if (block) { padState(block); return; }
  const { project } = padData;
  writing = true;
  padState(`Asignando ${slotCode(slot)} al pad ${label} del grupo ${group}…`);
  try {
    const { previous, name } = await Samples.assign({ wanted: prefs.midi.port, project, group, pad: i + 1, slot });
    padData.groups[group][i] = slot;
    padData.names[slot] = name || sampleData?.names[slot] || '';
    savePads();
    assigned = !undoing && previous && previous !== slot ? { project, group, i, slot: previous } : null;
    suggestion = null;
    padState(`Listo: el pad ${label} del grupo ${group} tiene ${String(slot).padStart(3, '0')} ${padData.names[slot]}.`);
  } catch (err) { writeFailed(err); }
  writing = false;
  renderMidi();
}
on('undoAssign', 'click', () => {
  if (assigned?.slot) assignSample(assigned.i, assigned.slot, true);
  else if (assigned) swapPads(assigned.i, assigned.swap, true);
});

// Si ya se conectó antes y el permiso sigue vigente, se reconecta sin preguntar.
if (prefs.midi.on && Midi.supported) {
  navigator.permissions?.query({ name: 'midi' }).then((p) => { if (p.state === 'granted') connectMidi(); }).catch(() => {});
}

/* ---------- Ayuda: bancos de sonidos del EP-40 ---------- */
const BANKS = ['Kicks', 'Snares', 'Cymbals', 'Perc', 'Bass', 'Leads', 'Skanks', 'Vox & FX', 'Loops', 'User']
  .map((name, i) => ({ name, from: i * 100 || 1, to: i * 100 + 99 }));
const SAMPLE_STORE = STORE + '-samples';
// Última lectura del equipo: queda guardada para consultarla sin tenerlo enchufado.
// names: número -> nombre, o null si todavía no se leyó.
let sampleData = null;
try {
  const d = JSON.parse(localStorage.getItem(SAMPLE_STORE));
  if (d && typeof d.names === 'object' && d.names) sampleData = { date: +d.date || 0, names: d.names };
} catch { /* sin lectura previa */ }
let bank = null; // banco abierto, o null si se ven todos

const samplesIn = ({ from, to }) => Object.keys(sampleData?.names ?? {}).map(Number)
  .filter((n) => n >= from && n <= to).sort((x, y) => x - y);

// Sin mayúsculas ni acentos, para que "bombo" encuentre "Bómbo".
const plain = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const searchWords = () => plain($('sampleSearch').value).split(/\s+/).filter(Boolean);
let heard = null; // último sample que se hizo sonar
const sampleRow = (n, extra = '') =>
  `<li><button type="button" draggable="true" data-play="${n}"${n === heard ? ' class="on"' : ''}><b>${String(n).padStart(3, '0')}</b><span>${esc(sampleData.names[n] ?? '…')}</span>${extra}</button></li>`;

function renderBanks() {
  const focused = document.activeElement?.dataset?.play;
  const words = sampleData ? searchWords() : [];
  const searching = words.length > 0;
  $('sampleSearch').hidden = !sampleData;
  $('bankTitle').textContent = searching ? 'Buscar samples' : bank ? bank.name : 'Bancos de sonidos';
  $('bankTable').hidden = !!bank || searching;
  $('bankView').hidden = !bank && !searching;
  if (searching) {
    // Tienen que estar todas las palabras, en cualquier orden; también sirve el número.
    const found = BANKS.flatMap((b) => samplesIn(b).filter((n) => {
      const text = `${String(n).padStart(3, '0')} ${plain(sampleData.names[n] ?? '')}`;
      return words.every((w) => text.includes(w));
    }).map((n) => [n, b]));
    $('bankInfo').textContent = found.length ? `${found.length} ${found.length === 1 ? 'resultado' : 'resultados'} en todos los bancos.` : 'Ningún sample coincide.';
    $('bankList').innerHTML = found.map(([n, b]) => sampleRow(n, `<em>${esc(b.name)}</em>`)).join('');
  } else if (bank) {
    const slots = samplesIn(bank);
    const range = `Del ${bank.from} al ${bank.to}`;
    $('bankInfo').textContent = !sampleData ? `${range}. Todavía no leí los samples de tu EP-40.`
      : slots.length ? `${range}: ${slots.length} ${slots.length === 1 ? 'sample' : 'samples'}.` : `${range}: este banco está vacío.`;
    $('bankList').innerHTML = slots.map((n) => sampleRow(n)).join('');
  } else {
    $('banks').innerHTML = BANKS.map((b, i) => `<tr><th scope="row"><button type="button" data-bank="${i}">${esc(b.name)}</button></th>
      <td>${b.from} – ${b.to}</td><td>${sampleData ? samplesIn(b).length : ''}</td></tr>`).join('');
  }
  if (focused) $('bankList').querySelector(`[data-play="${focused}"]`)?.focus({ preventScroll: true });
  $('stopSample').hidden = heard === null;
  syncButton($('readSamples'), sampleData ? 'Actualizar desde el EP-40' : '', 'Leer samples del EP-40');
}
function readState(msg) { $('readStatus').textContent = msg; }
function readIdle() {
  readState((sampleData ? `Leído el ${new Date(sampleData.date).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' })}. ` : '')
    + 'Antes de leer o escuchar, cerrá la EP Sample Tool.');
}

// brief: un segundo, para recorrer la lista con las flechas; si no, el sample entero.
async function hearSample(slot, brief = false) {
  if (!Midi.supported) { readState('Este navegador no tiene MIDI. Usá Chrome o Edge.'); return; }
  if (player.on || player.starting) { readState('Detené el pattern para escuchar samples.'); return; }
  heard = slot;
  for (const b of $('bankList').querySelectorAll('[data-play]')) b.classList.toggle('on', +b.dataset.play === slot);
  $('stopSample').hidden = false;
  if (!Samples.reading) readState('');
  try { await Samples.play(slot, brief ? 1000 : 0, prefs.midi.port); }
  catch (err) { sampleFailed(err); }
}
function sampleFailed(err) {
  readState(err instanceof SampleError ? err.message : 'No se pudo hablar con el EP-40.');
  if (!(err instanceof SampleError)) console.error(err);
}
on('bankList', 'click', (e) => {
  const b = e.target.closest('[data-play]');
  if (b) hearSample(+b.dataset.play);
});
on('bankList', 'keydown', (e) => {
  const b = e.target.closest('[data-play]');
  if (!b || !['ArrowDown', 'ArrowUp', ' '].includes(e.key)) return;
  // Dentro de la lista estas teclas son para los samples, no para los patterns.
  e.preventDefault();
  e.stopPropagation();
  if (e.key === ' ') { if (!e.repeat) hearSample(+b.dataset.play); return; }
  const row = e.key === 'ArrowDown' ? b.parentElement.nextElementSibling : b.parentElement.previousElementSibling;
  if (!row) return;
  row.firstElementChild.focus();
  hearSample(+row.firstElementChild.dataset.play, true);
});
on('stopSample', 'click', () => Samples.stop().catch(sampleFailed));
function closeHelp() {
  $('help').close();
  Samples.release();
}
on('help', 'cancel', () => Samples.release()); // Esc
// El aviso de cierre llega con demora: si ya se volvió a abrir, se ignora.
on('help', 'close', () => { if (!$('help').open) Samples.release(); });

async function readSamples() {
  if (Samples.reading) return;
  if (!Midi.supported) { readState('Este navegador no tiene MIDI. Usá Chrome o Edge.'); return; }
  if (player.on || player.starting) { readState('Detené la reproducción antes de leer.'); return; }
  const previous = sampleData;
  let total = 0;
  let done = 0;
  try {
    const job = Samples.read({
      wanted: prefs.midi.port,
      first: (n) => !!bank && n >= bank.from && n <= bank.to,
      shouldStop: () => player.on || player.starting,
      onPlayError: sampleFailed,
      onList(list) {
        total = list.length;
        // Mientras llegan los nombres nuevos se muestran los que ya se conocían.
        sampleData = { date: Date.now(), names: Object.fromEntries(list.map(({ slot }) => [slot, previous?.names[slot] ?? null])) };
        renderBanks();
      },
      onName(slot, name) {
        sampleData.names[slot] = name;
        readState(`Leyendo nombres: ${++done} de ${total}`);
        if (searchWords().length || (bank && slot >= bank.from && slot <= bank.to)) renderBanks();
      },
    });
    readState('Conectando…');
    renderBanks();
    await job;
    readState(`Listo: ${total} samples.`);
  } catch (err) {
    sampleFailed(err);
  }
  if (sampleData) {
    try { localStorage.setItem(SAMPLE_STORE, JSON.stringify(sampleData)); } catch { /* queda sólo en memoria */ }
  }
  renderBanks();
  renderPadSamples();
}

function openHelp() {
  bank = null;
  $('sampleSearch').value = '';
  heard = null;
  Samples.keep = true;
  renderMidi();
  padIdle();
  renderBanks();
  if (!Samples.reading) readIdle();
  $('help').showModal();
  // Con mouse y teclado se puede escribir directo; en el celular abriría el teclado.
  if (sampleData && matchMedia('(pointer: fine)').matches) $('sampleSearch').focus();
}
on('banks', 'click', (e) => {
  const row = e.target.closest('tr');
  if (!row) return;
  bank = BANKS[row.querySelector('[data-bank]').dataset.bank];
  renderBanks();
  $('bankList').scrollTop = 0;
  $('bankBack').focus();
});
on('sampleSearch', 'input', () => { renderBanks(); $('bankList').scrollTop = 0; });
on('bankBack', 'click', () => {
  const i = Math.max(0, BANKS.indexOf(bank));
  bank = null;
  $('sampleSearch').value = '';
  renderBanks();
  $('banks').querySelector(`[data-bank="${i}"]`).focus();
});
on('readSamples', 'click', readSamples);
on('helpOpen', 'click', openHelp);
on('helpClose', 'click', () => closeHelp());
// Un clic fuera del cuadro también lo cierra.
on('help', 'click', (e) => {
  const r = $('help').getBoundingClientRect();
  if (e.target === $('help') && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) closeHelp();
});

addEventListener('keydown', (e) => {
  if (e.target.matches('input:not([type=range],[type=checkbox])')) {
    if (e.key === 'Enter') e.target.blur();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Space' && !e.target.matches('select,[type=checkbox]')) {
    e.preventDefault();
    if (!e.repeat) player.on ? stop() : play();
    return;
  }
  if (e.key === '?') {
    if ($('help').open) closeHelp();
    else if (!document.querySelector('dialog[open]')) openHelp();
    return;
  }
  if (e.target.matches('select,[type=range]')) return;
  const count = current().patterns.length;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    go(prefs.style, (prefs.pattern + (e.key === 'ArrowRight' ? 1 : -1) + count) % count);
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const list = [...Map.groupBy(library(), (s) => s.group).values()].flat();
    const i = list.findIndex((s) => s.id === prefs.style);
    go(list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].id, 0);
  } else if (/^[1-9]$/.test(e.key) && +e.key <= count) go(prefs.style, +e.key - 1);
});
// La barra espaciadora también "suelta" el botón enfocado; acá solo es play.
addEventListener('keyup', (e) => { if (e.code === 'Space' && e.target.matches('button')) e.preventDefault(); });

if (!library().some((s) => s.id === prefs.style)) Object.assign(prefs, { style: 'house', pattern: 0 });
render();
renderMidi();
