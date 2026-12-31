/*
  Propone qué instrumento va en cada pad según el nombre de su sample y, en
  menor medida, el banco. Son pistas, no certezas: el resultado se muestra
  para confirmar y nunca se aplica solo.
*/
const NAME_CLUES = [
  [/\b(kicks?|bd|bass ?drum|bombo|kik|kck)\b/, { kick: 4 }],
  [/\b(rims?|rim ?shots?|side ?stick|cross ?stick|aro)\b/, { rim: 5 }],
  [/\b(snares?|sd|snr|caja|redoblante)\b/, { snare: 4 }],
  [/\b(claps?|cp|clp|palmas?|snaps?)\b/, { clap: 4 }],
  [/\b(hi ?hats?|hats?|hh|ch|chh)\b/, { hat: 4 }],
  [/\b(oh|ohh|ohat)\b|\b(open|op|abierto)\b.*\b(hats?|hh)\b|\b(hats?|hh)\b.*\b(open|op|abierto)\b/, { ohat: 6 }],
  [/\brides?\b/, { ride: 5 }],
  [/\b(crash|cymbals?|platillos?)\b/, { ride: 2 }],
  [/\b(shakers?|shk|maracas?|cabasa|shekere)\b/, { shaker: 4 }],
  [/\b(tamb|tambourine|pandereta)\b/, { shaker: 2 }],
  [/\b(toms?|timbales?|floor ?tom)\b/, { tom: 4 }],
  [/\b(congas?|bongos?|tumba)\b/, { congaL: 4, congaH: 4 }],
  [/\b(congas?|bongos?)\b.*\b(lo|low|grave)\b|\b(lo|low)\b.*\b(congas?|bongos?)\b|\btumba\b/, { congaL: 6 }],
  [/\b(congas?|bongos?)\b.*\b(hi|high|aguda|slap)\b|\b(hi|high)\b.*\b(congas?|bongos?)\b/, { congaH: 6 }],
  [/\b(cow ?bells?|bells?|cencerro|agogo)\b/, { bell: 4 }],
];
const BANK_CLUES = { 0: 'kick', 1: 'snare', 2: 'hat' };

function clues(slot, name) {
  const scores = {};
  if (!slot) return scores;
  // "KickDub_01" -> "kick dub": sin acentos, números ni signos.
  const text = String(name ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  // Un loop trae varios instrumentos juntos: no sirve como golpe suelto.
  if ((slot >= 800 && slot <= 899) || /\bloops?\b/.test(text)) return scores;
  for (const [re, found] of NAME_CLUES) {
    if (re.test(text)) for (const [inst, n] of Object.entries(found)) scores[inst] = Math.max(scores[inst] ?? 0, n);
  }
  const byBank = BANK_CLUES[Math.floor(slot / 100)];
  if (byBank && (scores[byBank] || !Object.keys(scores).length)) scores[byBank] = (scores[byBank] ?? 0) + 1;
  return scores;
}

/* pads: [{slot, name, inst}] con el instrumento actual de cada uno (12 pads,
   12 instrumentos, sin repetir). Devuelve { insts, matched, missing }:
   el instrumento propuesto por pad, si salió de una pista, y los
   instrumentos para los que no hay ningún sample reconocible. */
function suggestPads(pads) {
  const options = pads.flatMap((p, i) => Object.entries(clues(p.slot, p.name))
    .map(([inst, score]) => ({ i, inst, score, now: p.inst === inst })));
  // Gana la pista más clara; si empatan, lo que ya estaba.
  options.sort((a, b) => b.score - a.score || b.now - a.now || a.i - b.i);
  const insts = Array(pads.length).fill(null);
  const used = new Set();
  const take = (i, inst) => { insts[i] = inst; used.add(inst); };
  for (const o of options) if (!insts[o.i] && !used.has(o.inst)) take(o.i, o.inst);
  const matched = insts.map(Boolean);
  const missing = pads.map((p) => p.inst).filter((inst) => !used.has(inst));
  // Los pads sin pista conservan lo suyo si sigue libre; los demás reciben lo que sobra.
  pads.forEach((p, i) => { if (!insts[i] && !used.has(p.inst)) take(i, p.inst); });
  const rest = pads.map((p) => p.inst).filter((inst) => !used.has(inst));
  insts.forEach((inst, i) => { if (!inst) take(i, rest.shift()); });
  return { insts, matched, missing };
}