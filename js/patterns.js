/*
  Biblioteca de patterns.

  Cada paso es una semicorchea (16 pasos = 1 compás). Los espacios se ignoran.
    .  silencio     o  suave     x  normal     X  fuerte
    r  redoble x2   t  redoble x3

  Cada pattern es [nombre, pistas, base]:
    sin base   -> empieza de cero
    '+'        -> hereda las pistas del pattern anterior
    un número  -> hereda las del pattern con ese número (el primero es 1)
  Una pista en null quita la heredada.

  mode: 'prog' = cada pattern suma sobre el anterior
        'var'  = el primero es la base y el resto son variaciones
*/

// 12 instrumentos: los mismos que pads tiene un grupo del EP-40.
const INSTRUMENTS = [
  ['kick', 'Bombo'], ['snare', 'Snare'], ['rim', 'Rim'], ['clap', 'Clap'],
  ['hat', 'Hi-hat'], ['ohat', 'Hat abierto'], ['ride', 'Ride'], ['shaker', 'Shaker'],
  ['tom', 'Tom'], ['congaL', 'Conga grave'], ['congaH', 'Conga aguda'], ['bell', 'Cencerro'],
];

const FOUR = 'X... X... X... X...';
const BACK = '.... X... .... X...';
const OFF = '..x. ..x. ..x. ..x.';
const EIGHTS = 'x.x. x.x. x.x. x.x.';

const SOURCE = [
  /* ---------- Electrónica ---------- */
  {
    id: 'house', name: 'House', group: 'Electrónica', bpm: 124, swing: 54, kit: '909', mode: 'prog',
    patterns: [
      ['Solo bombo', { kick: FOUR }],
      ['Entra el clap', { clap: BACK }, '+'],
      ['Hat abierto a contratiempo', { ohat: OFF }, '+'],
      ['Hi-hat cerrado', { hat: 'xo.o oo.o xo.o oo.x' }, '+'],
      ['Shaker y rim', { shaker: 'ooxo ooxo ooxo ooxo', rim: '...x ..x. ...x ..x.' }, '+'],
      ['Congas', { congaL: '.... ..x. .... ..xx', congaH: '..x. .x.. ..x. .x..' }, '+'],
      ['Bombo extra y fantasmas', { kick: 'X... X... X... X.x.', snare: '.... ...o .o.. ...o' }, '+'],
      ['Sin bombo', { kick: null, hat: null, snare: null }, '+'],
      ['Corte', { kick: 'X... X... X... ....', snare: '.... .... ..x. x.xX' }, 7],
    ],
  },
  {
    id: 'deep-house', name: 'Deep house', group: 'Electrónica', bpm: 120, swing: 58, kit: '909', mode: 'prog',
    patterns: [
      ['Solo bombo', { kick: 'x... x... x... x...' }],
      ['Rim en dos y cuatro', { rim: BACK }, '+'],
      ['Shaker', { shaker: 'o.xo o.xo o.xo o.xo' }, '+'],
      ['Hat abierto', { ohat: '..o. ..x. ..o. ..x.' }, '+'],
      ['Congas', { congaL: '...x .... ..x. ....', congaH: '.... .xo. .... .x.o' }, '+'],
      ['Clap y ride', { clap: '.... x... .... x..o', ride: 'x.o. x.o. x.o. x.o.' }, '+'],
      ['Sin bombo', { kick: null, ride: null }, '+'],
      ['Corte', { kick: 'x... x... x... ..x.', rim: '.... X... ...x X.xx' }, 6],
    ],
  },
  {
    id: 'progressive', name: 'Progressive house', group: 'Electrónica', bpm: 124, swing: 50, kit: '909', mode: 'prog',
    patterns: [
      ['Solo bombo', { kick: FOUR }],
      ['Hat abierto a contratiempo', { ohat: OFF }, '+'],
      ['Shaker continuo', { shaker: 'ooxo ooxo ooxo ooxo' }, '+'],
      ['Clap', { clap: BACK }, '+'],
      ['Rim sincopado', { rim: '...x ..x. ..x. .x..' }, '+'],
      ['Tom de fondo', { tom: '..x. ...x ..o. ....' }, '+'],
      ['Ride, punto más alto', { ride: 'x.X. x.X. x.X. x.X.' }, '+'],
      ['Bajada sin bombo', { kick: null, clap: null, ride: null, ohat: null }, '+'],
      ['Subida de dos compases', {
        snare: 'o... o... o... o... o.o. x.x. xxxx XXXX',
        clap: '.... .... .... .... .... x... x... x.x.',
      }, '+'],
    ],
  },
  {
    id: 'afro-house', name: 'Afro house', group: 'Electrónica', bpm: 122, swing: 54, kit: '909', mode: 'prog',
    patterns: [
      ['Solo bombo', { kick: FOUR }],
      ['Shaker', { shaker: 'xoxo xoxo xoxo xoxo' }, '+'],
      ['Rim en clave', { rim: 'x..x ..x. ..x. x...' }, '+'],
      ['Congas', { congaL: 'x... ..x. x... ..x.', congaH: '..xo .x.. ..xo .x.x' }, '+'],
      ['Tom', { tom: '.... ...x .... ..xx' }, '+'],
      ['Cencerro y hat abierto', { bell: 'x.x. .x.x .x.x .x..', ohat: OFF }, '+'],
      ['Corte de percusión', { kick: 'X... .... .... ....', ohat: null, tom: '.... x..x ..x. xxXX' }, '+'],
    ],
  },
  {
    id: 'techno', name: 'Techno', group: 'Electrónica', bpm: 134, swing: 50, kit: '909', mode: 'prog',
    patterns: [
      ['Solo bombo', { kick: FOUR }],
      ['Tom en semicorcheas', { tom: '.oox .oox .oox .oox' }, '+'],
      ['Hat abierto', { ohat: OFF }, '+'],
      ['Hi-hat continuo', { hat: 'xoxo xoxo xoxo xoxo' }, '+'],
      ['Clap', { clap: BACK }, '+'],
      ['Ride', { ride: 'x.X. x.X. x.X. x.X.' }, '+'],
      ['Rim sincopado', { rim: '...x ..x. .x.. x..x' }, '+'],
      ['Sin bombo', { kick: null, clap: null, ride: null }, '+'],
      ['Corte', { kick: 'X... X... .... ....', ride: null, snare: '.... .... xoxo xxXX' }, 7],
    ],
  },
  {
    id: 'disco', name: 'Disco', group: 'Electrónica', bpm: 116, swing: 50, kit: 'Acústico', mode: 'prog',
    patterns: [
      ['Solo bombo', { kick: FOUR }],
      ['Snare', { snare: BACK }, '+'],
      ['Hat abierto', { ohat: OFF }, '+'],
      ['Hi-hat cerrado', { hat: 'xx.x xx.x xx.x xx.x' }, '+'],
      ['Congas', { congaL: '.... ..xx .... ..xx', congaH: 'x.ox .... x.ox ....' }, '+'],
      ['Cencerro y clap', { bell: 'x.x. x.xx .x.x x.x.', clap: BACK }, '+'],
      ['Relleno de toms', { snare: '.... X... X.xx X...', tom: '.... .... .... .xXX' }, '+'],
    ],
  },
  {
    id: 'uk-garage', name: 'UK garage', group: 'Electrónica', bpm: 132, swing: 62, kit: '909', mode: 'prog',
    patterns: [
      ['Bombo 2-step', { kick: 'X... .... ..x. ....' }],
      ['Snare', { snare: BACK }, '+'],
      ['Hi-hat', { hat: 'x.xo .xx. x.xo .xx.' }, '+'],
      ['Rim', { rim: '.... ...x .x.. ...x' }, '+'],
      ['Hat abierto y shaker', { ohat: '..x. .... .... ..x.', shaker: 'oxox oxox oxox oxox' }, '+'],
      ['Bombo movido', { kick: 'X..x .... ..x. ...x' }, '+'],
      ['Cuatro al piso', { kick: FOUR }, '+'],
    ],
  },
  {
    id: 'electro', name: 'Electro', group: 'Electrónica', bpm: 126, swing: 50, kit: '808', mode: 'prog',
    patterns: [
      ['Bombo sincopado', { kick: 'X... ..X. ..X. ....' }],
      ['Snare', { snare: BACK }, '+'],
      ['Hi-hat', { hat: 'xxox xxox xxox xxox' }, '+'],
      ['Cencerro', { bell: 'x.x. .xx. x.x. .x.x' }, '+'],
      ['Clap y hat abierto', { clap: BACK, ohat: '.... .... .... ..x.' }, '+'],
      ['Toms', { tom: '...x .... ...x ..xx' }, '+'],
    ],
  },
  {
    id: 'dnb', name: 'Drum & bass', group: 'Electrónica', bpm: 174, swing: 50, kit: 'Acústico', mode: 'var',
    patterns: [
      ['2-step', { kick: 'X... .... ..X. ....', snare: BACK, hat: EIGHTS }],
      ['Con fantasmas', { snare: '.... X..o .o.. X..o', hat: 'x.xo x.x. xox. x.xo' }, 1],
      ['Rodado con ride', { kick: 'X.x. .... ..X. ....', ride: EIGHTS, hat: null }, 2],
      ['Medio tiempo', { kick: 'X... .... .... ..x.', snare: '.... .... X... ....' }, 1],
      ['Dos compases con cierre', {
        kick: 'X... .... ..X. .... X... .... ..X. ..x.',
        snare: '.... X..o .o.. X... .... X..o .oxo X.xr',
      }, 1],
    ],
  },
  {
    id: 'breakbeat', name: 'Breakbeat', group: 'Electrónica', bpm: 136, swing: 52, kit: 'Acústico', mode: 'var',
    patterns: [
      ['Break básico', { kick: 'X.x. .... ..xx ....', snare: '.... X..o .o.. X..o', ride: EIGHTS }],
      ['Snare corrido', { kick: 'X.x. .... ..x. ....', snare: '.... X..o .o.. ..X.' }, 1],
      ['Big beat', { kick: 'X..x ..x. ..x. ....', snare: BACK, hat: EIGHTS, ohat: '.... .... .... ..x.' }],
      ['Break de dos compases', {
        kick: 'X.x. .... ..xx .... ..xx .... ..x. ....',
        snare: '.... X..o .o.. X..o .o.. X..o .o.. ..X.',
      }, 1],
    ],
  },

  /* ---------- Hip hop ---------- */
  {
    id: 'boom-bap', name: 'Boom bap', group: 'Hip hop', bpm: 90, swing: 60, kit: 'Acústico', mode: 'var',
    patterns: [
      ['Base', { kick: 'X... ...x ..x. ....', snare: BACK, hat: 'x.o. x.o. x.o. x.o.' }],
      ['Snares fantasma', { snare: '.... X..o .o.. X...', kick: 'X..x ...x ..x. ....' }, 1],
      ['Cierre abierto', {
        kick: 'X... ...x ..x. .... X.x. ...x ..xx ....',
        ohat: '.... .... .... .... .... .... .... ..x.',
        hat: 'x.o. x.o. x.o. x.o. x.o. x.o. x.oo x...',
      }, 1],
      ['Bombo sincopado', { kick: 'X.x. .... ..x. .x..', snare: '.... X... .... X..o' }, 1],
      ['Corte', { kick: 'X... .... .... ....', snare: '.... X... .... X.xx', hat: 'x.o. x.o. .... ....' }, 1],
      ['Relleno de snare', { snare: '.... X..o .o.. XoxX' }, 1],
      ['Relleno de toms', { kick: 'X... ...x .... ....', snare: '.... X... ..xx ....', tom: '.... .... .... x.xX', hat: 'x.o. x.o. x... ....' }, 1],
      ['Sin bombo', { kick: null, rim: '.... ...o .o.. ...o' }, 1],
      ['Silencio en el cuatro', { snare: '.... X... .... ....', hat: 'x.o. x.o. x.o. ....', ohat: '.... .... .... X...' }, 1],
    ],
  },
  {
    id: 'lofi', name: 'Lo-fi', group: 'Hip hop', bpm: 78, swing: 62, kit: 'Acústico', mode: 'var',
    patterns: [
      ['Base', { kick: 'x... ..x. .x.. ....', snare: '.... x... .... x...', hat: 'x.o. x.o. x.o. x.o.' }],
      ['Con rim', { snare: null, rim: '.... x... .... x..o', shaker: '..o. ..o. ..o. ..o.' }, 1],
      ['Bombo arrastrado', { kick: 'x..o ..x. .xx. ...o', ohat: '.... .... .... ..o.' }, 1],
      ['Relleno suave', { snare: '.... x... ..o. x...', tom: '.... .... .... ..ox' }, 1],
      ['Sin bombo', { kick: null, shaker: '..o. ..o. ..o. ..o.' }, 1],
      ['Corte', { kick: 'x... .... .... ....', snare: '.... x... .... ....', hat: 'x.o. x.o. x... ....', rim: '.... .... ..o. x..o' }, 1],
    ],
  },
  {
    id: 'trap', name: 'Trap', group: 'Hip hop', bpm: 142, swing: 50, kit: '808', mode: 'var',
    patterns: [
      ['Base', { kick: 'X... ..x. ..x. ....', clap: '.... .... X... ....', hat: EIGHTS }],
      ['Hats con redobles', { hat: 'x.x. x.xr x.x. t.xx' }, 1],
      ['Dos compases', {
        kick: 'X... ..x. ..x. .... X..x .... ..x. ..x.',
        hat: 'x.x. x.xr x.x. x.x. x.xx x.t. x.x. rrtt',
        ohat: '.... .... .... ..x. .... .... .... ....',
        rim: '.... .... .... ...x .... ..x. .... ....',
      }, 1],
      ['Hats en tresillo', { hat: 'x..x ..x. x..x ..xx', kick: 'X..x .... ..x. ....' }, 1],
      ['Corte sin bombo', { kick: 'X... .... .... ....', hat: 'x.x. x.x. x... ..rr' }, 1],
      ['Relleno de snare', { kick: 'X... ..x. .... ....', snare: '.... .... .... x.xX' }, 1],
      ['Relleno de toms', { hat: 'x.x. x.x. x.x. ....', tom: '.... .... .... xxXX' }, 1],
      ['Silencio al final', { hat: 'x.x. x.x. x... ....', ohat: '.... .... ..X. ....' }, 1],
      ['Subida de dos compases', {
        kick: 'X... .... .... .... .... .... .... ....',
        clap: null,
        snare: 'o... o... x... x... x.x. x.x. xxxx XXXX',
      }, 1],
    ],
  },
  {
    id: 'drill', name: 'Drill', group: 'Hip hop', bpm: 142, swing: 50, kit: '808', mode: 'var',
    patterns: [
      ['Base', {
        kick: 'X... .... ..x. .... X..x .... .... ....',
        snare: '.... .... X... .... .... .... .... X...',
        hat: 'x..x ..x. x..x ..x. x..x ..x. x..x ..x.',
      }],
      ['Con redobles', { hat: 'x..x ..x. x..x ..t. x..x ..x. x..r ..x.', rim: '.... ..x. .... .x.. .... ..x. ..x. ....' }, 1],
      ['Bombo denso', { kick: 'X..x .... ..x. ..x. X..x ..x. ..x. ...x' }, 2],
    ],
  },

  /* ---------- Rock ---------- */
  {
    id: 'rock', name: 'Rock', group: 'Rock', bpm: 118, swing: 50, kit: 'Acústico', mode: 'var',
    patterns: [
      ['Base', { kick: 'X... .... X... ....', snare: BACK, hat: 'X.x. X.x. X.x. X.x.' }],
      ['Bombo doble', { kick: 'X... .... X.x. ....' }, 1],
      ['Bombo sincopado', { kick: 'X.x. ...x ..X. ....' }, 1],
      ['Estribillo con ride', { kick: 'X.x. .... X.x. ....', hat: null, ride: 'X.x. X.x. X.x. X.x.' }, 1],
      ['Hat abierto en negras', { kick: 'X... ..x. X... ..x.', hat: null, ohat: 'X... X... X... X...' }, 1],
      ['Medio tiempo', { kick: 'X... ..x. .... ..x.', snare: '.... .... X... ....' }, 1],
      ['Punk a doble tiempo', { kick: FOUR, snare: '..X. ..X. ..X. ..X.' }, 1],
      ['Relleno de toms', { kick: 'X... .... X... ....', snare: '.... X... xxxx ....', hat: 'X.x. X.x. .... ....', tom: '.... .... .... xxXX' }, 1],
      ['Relleno corto de snare', { snare: '.... X... .... XxxX' }, 1],
      ['Dos compases con relleno', {
        kick: 'X... .... X.x. .... X... .... X... ....',
        snare: '.... X... .... X... .... X... xxX. ....',
        tom: '.... .... .... .... .... .... ...x xxXX',
        hat: 'X.x. X.x. X.x. X.x. X.x. X.x. .... ....',
      }, 1],
      ['Corte de banda', { kick: 'X..X ..X. .... ....', snare: 'X..X ..X. .... x.xX', hat: null, ohat: 'X..X ..X. .... ....' }, 1],
      ['Ritmo de toms', { kick: 'X... X... X... X...', hat: null, tom: 'x.xx x.xx x.xx x.XX' }, 1],
    ],
  },

  /* ---------- Jamaica ---------- */
  {
    id: 'reggae', name: 'Reggae', group: 'Jamaica', bpm: 74, swing: 58, kit: 'Acústico', mode: 'var',
    patterns: [
      ['One drop', { kick: BACK, rim: BACK, hat: 'x.X. x.X. x.X. x.X.' }],
      ['One drop con adornos', { hat: 'x.Xo x.X. xoX. x.Xo', rim: '.... X..o ..o. X...' }, 1],
      ['Rockers', { kick: 'X... X..x X... X...' }, 1],
      ['Steppers', { kick: 'X.X. X.X. X.X. X.X.' }, 1],
      ['Relleno de entrada', { kick: '.... X... .... ....', rim: '.... X... .... ....', snare: '.... .... X.xx ....', tom: '.... .... .... xxXX' }, 1],
    ],
  },
  {
    id: 'dub', name: 'Dub steppers', group: 'Jamaica', bpm: 140, swing: 50, kit: '808', mode: 'prog',
    patterns: [
      ['Solo bombo', { kick: FOUR }],
      ['Snare en el tres', { snare: '.... .... X... ....' }, '+'],
      ['Hi-hat', { hat: 'x.xx x.xx x.xx x.xx' }, '+'],
      ['Hat abierto', { ohat: '.... ..x. .... ..x.' }, '+'],
      ['Rim sincopado', { rim: '...x ..x. .... ..x.' }, '+'],
      ['Congas', { congaL: '.... .... ..x. ...x', congaH: '..x. ...x .... .x..' }, '+'],
      ['Caída', { kick: null, hat: null, ohat: null }, '+'],
    ],
  },
  {
    id: 'dancehall', name: 'Dancehall', group: 'Jamaica', bpm: 98, swing: 50, kit: '808', mode: 'var',
    patterns: [
      ['Base', { kick: 'X..x .... X..x ....', snare: '.... ..X. .... ..X.' }],
      ['Con hats', { hat: EIGHTS, rim: '.... .... ...x ....' }, 1],
      ['Percusión', { shaker: 'xoxo xoxo xoxo xoxo', congaH: '..x. .... ..x. .x..', tom: '.... .... .... ...x' }, 2],
      ['Corte', { kick: 'X..x .... .... ....', snare: '.... ..X. ..X. xxXr' }, 2],
    ],
  },

  /* ---------- Latino y afro ---------- */
  {
    id: 'reggaeton', name: 'Reggaetón', group: 'Latino y afro', bpm: 94, swing: 50, kit: '808', mode: 'var',
    patterns: [
      ['Dembow', { kick: FOUR, snare: '...x ..X. ...x ..X.' }],
      ['Con hats', { hat: EIGHTS }, 1],
      ['Con rim y shaker', { rim: '...x ..x. ...x ..x.', shaker: 'oxox oxox oxox oxox' }, 2],
      ['Corte', { kick: 'X... X... X... ....', snare: '...x ..X. ...x xxXr' }, 2],
    ],
  },
  {
    id: 'cumbia', name: 'Cumbia', group: 'Latino y afro', bpm: 92, swing: 50, kit: 'Acústico', mode: 'prog',
    patterns: [
      ['Shaker', { shaker: 'X.xx X.xx X.xx X.xx' }],
      ['Bombo', { kick: 'X... X... X... X...' }, '+'],
      ['Cencerro', { bell: 'x... x... x... x...' }, '+'],
      ['Congas', { congaH: '..x. .... ..x. ....', congaL: '.... ..xx .... ..xx' }, '+'],
      ['Rim', { rim: '..x. ..x. ..x. ..x.' }, '+'],
      ['Repique', { tom: '.... .... .... x.xx', snare: '.... .... ..xx X...' }, '+'],
    ],
  },
  {
    id: 'afrobeat', name: 'Afrobeat', group: 'Latino y afro', bpm: 108, swing: 54, kit: 'Acústico', mode: 'prog',
    patterns: [
      ['Shaker', { shaker: 'x.xo x.xo x.xo x.xo' }],
      ['Bombo', { kick: 'X... ..x. X... ..x.' }, '+'],
      ['Hi-hat', { hat: 'x.xx x.xx x.xx x.xx' }, '+'],
      ['Snare sincopado', { snare: '...o X..o .o.. X..x' }, '+'],
      ['Cencerro en clave', { bell: 'x..x ..x. ..x. x...' }, '+'],
      ['Congas', { congaL: 'x... ...x x... ...x', congaH: '..xx .x.. ..xx .x..' }, '+'],
    ],
  },
];

const clean = (s) => s.replace(/\s/g, '');
// Lleva una pista a otro largo repitiéndola o cortándola.
const fit = (s, len) => s.repeat(Math.ceil(len / s.length)).slice(0, len);

function expandStyle(src) {
  const patterns = [];
  for (const [name, tracks, base] of src.patterns) {
    const from = base === '+' ? patterns.at(-1) : base ? patterns[base - 1] : null;
    const merged = { ...(from ? from.tracks : {}) };
    for (const [inst, str] of Object.entries(tracks)) {
      if (str === null) delete merged[inst];
      else merged[inst] = clean(str);
    }
    const len = Math.max(16, ...Object.values(merged).map((s) => s.length));
    for (const inst in merged) merged[inst] = fit(merged[inst], len);
    patterns.push({ name, len, tracks: merged });
  }
  return { ...src, patterns };
}

const BUILTIN = SOURCE.map(expandStyle);
