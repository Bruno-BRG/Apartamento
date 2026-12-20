// Planta do apartamento de 3 quartos (Tipo I, ~63 m²).
// As medidas foram tiradas da planta humanizada do folheto.
// Coordenadas em "px" da planta: 1 m = S px. Origem no canto superior esquerdo.
// x -> direita (eixo X do 3D), y -> baixo (eixo Z do 3D).

export const S = 103; // px por metro
const OX = 112, OY = 17;
const m = (px, o) => +((px - o) / S).toFixed(3);
const P = (x, y) => [m(x, OX), m(y, OY)];
const L = (px) => +(px / S).toFixed(3);

let uid = 1;
const id = (p) => `${p}${uid++}`;

// ---------- PAREDES ----------
// ext = parede externa (fachada). shaft = não pode ser removida.
function wall(a, b, opts = {}) {
  return {
    id: id('w'),
    a: P(...a),
    b: P(...b),
    t: opts.t ?? (opts.ext ? 0.15 : 0.1),
    ext: !!opts.ext,
    shaft: !!opts.shaft,
    glass: !!opts.glass,
    h: opts.h ?? null, // null = altura do pé-direito
    color: null, // null = cor padrão das paredes
    removed: false,
    openings: (opts.openings || []).map((o) => ({
      id: id('o'),
      type: o.type,
      at: L(o.at),
      w: L(o.w),
      sill: o.sill ?? (o.type === 'window' ? 1.0 : 0),
      oh: o.oh ?? (o.type === 'window' ? 1.2 : 2.1),
      ...(o.entry ? { entry: true } : {}),
      ...(o.flip ? { flip: true } : {}),
      ...(o.open === false ? { open: false } : {}),
    })),
  };
}

const win = (at, w, sill = 1.0, oh = 1.2) => ({ type: 'window', at, w, sill, oh });
const door = (at, w) => ({ type: 'door', at, w });
const slide = (at, w) => ({ type: 'slide', at, w, sill: 0, oh: 2.15 });
// porta de entrada do apartamento (abre para dentro, começa fechada)
const entry = (at, w) => ({ type: 'door', at, w, entry: true, flip: true, open: false });

export function defaultWalls() {
  uid = 1;
  return [
    // --- Fachadas ---
    wall([112, 88], [762, 88], { ext: true, openings: [win(188, 100), win(480, 100)] }),
    wall([115, 88], [115, 605], { ext: true }),
    wall([115, 605], [372, 605], { ext: true, openings: [win(62, 55, 1.6, 0.5), win(192, 55, 1.6, 0.5)] }),
    wall([300, 605], [300, 745], { ext: true }),
    wall([300, 745], [1045, 745], { ext: true, openings: [win(225, 115), entry(694, 80)] }), // porta de entrada
    wall([1045, 745], [1045, 600], { ext: true }),
    wall([1045, 600], [1155, 600], { ext: true }),
    wall([1155, 600], [1155, 17], { ext: true, openings: [win(470, 60, 1.2, 0.8)] }),
    wall([1155, 17], [762, 17], { ext: true, glass: true, h: 1.1 }),
    wall([762, 17], [762, 160], { ext: true }),
    // --- Internas ---
    wall([762, 160], [985, 160], { openings: [slide(113, 175)] }), // sala x varanda
    wall([985, 245], [1155, 245], { openings: [slide(50, 85)] }), // cozinha x serviço
    wall([985, 160], [985, 245]),
    wall([762, 88], [762, 375]), // quarto 2 x sala
    wall([475, 88], [475, 375]), // suíte x quarto 2
    wall([115, 375], [475, 375], { openings: [door(68, 70), door(315, 72)] }), // suíte x wc / circ.
    wall([475, 375], [762, 375], { openings: [door(48, 72)] }), // quarto 2 x circulação
    wall([245, 375], [245, 520]), // wc suíte x wc social
    wall([245, 520], [245, 605], { shaft: true, t: 0.3 }), // shaft
    wall([372, 375], [372, 605], { openings: [door(50, 70)] }), // wc social x circulação
    wall([372, 605], [372, 745]), // quarto 1 x laje técnica
    wall([372, 482], [728, 482], { openings: [door(245, 72)] }), // quarto 1 x circulação
    wall([728, 482], [728, 745]), // quarto 1 x sala
  ];
}

// ---------- CÔMODOS ----------
const rect = (x1, y1, x2, y2) => [P(x1, y1), P(x2, y1), P(x2, y2), P(x1, y2)];

export function defaultRooms() {
  return [
    { id: 'r1', name: 'Suíte', poly: rect(115, 88, 475, 375), floor: 'laminado', color: '#c9a27a' },
    { id: 'r2', name: 'Quarto 02', poly: rect(475, 88, 762, 375), floor: 'laminado', color: '#c9a27a' },
    { id: 'r3', name: 'WC Suíte', poly: rect(115, 375, 245, 605), floor: 'ceramica', color: '#e9e6e1' },
    { id: 'r4', name: 'WC Social', poly: rect(245, 375, 372, 605), floor: 'ceramica', color: '#e9e6e1' },
    { id: 'r5', name: 'Circulação', poly: rect(372, 375, 728, 482), floor: 'laminado', color: '#c9a27a' },
    { id: 'r6', name: 'Quarto 01', poly: rect(372, 482, 728, 745), floor: 'laminado', color: '#c9a27a' },
    {
      id: 'r7',
      name: 'Sala Estar/Jantar',
      poly: [P(762, 160), P(985, 160), P(985, 600), P(1045, 600), P(1045, 745), P(728, 745), P(728, 375), P(762, 375)],
      floor: 'laminado',
      color: '#c9a27a',
    },
    { id: 'r8', name: 'Cozinha', poly: rect(985, 245, 1155, 600), floor: 'porcelanato', color: '#ece9e4' },
    { id: 'r9', name: 'Varanda', poly: rect(762, 17, 985, 160), floor: 'porcelanato', color: '#e6e2dc' },
    { id: 'r10', name: 'Área de Serviço', poly: rect(985, 17, 1155, 245), floor: 'porcelanato', color: '#e6e2dc' },
    { id: 'r11', name: 'Laje Técnica', poly: rect(300, 605, 372, 745), floor: 'cimento', color: '#b9b5ae' },
  ];
}

// ---------- MÓVEIS ----------
// rot em graus. A frente do móvel aponta para +Z quando rot = 0.
const I = (type, x, y, rot = 0, extra = {}) => ({ type, x: m(x, OX), z: m(y, OY), rot, ...extra });

export function defaultItems() {
  return [
    // Suíte
    I('tapete', 235, 255, 0, { w: 2.2, d: 1.8 }),
    I('cama_casal', 230, 205, 0),
    I('criado', 152, 118, 0),
    I('criado', 310, 118, 0),
    I('guarda_roupa', 448, 190, -90, { w: 1.8, d: 0.5 }),
    // Quarto 02
    I('tapete_redondo', 555, 230, 0),
    I('cama_solteiro', 660, 200, -90),
    I('criado', 735, 118, 0, { w: 0.4 }),
    I('guarda_roupa', 665, 345, 180, { w: 1.6, d: 0.5 }),
    I('escrivaninha', 505, 200, 90, { w: 1.0, d: 0.45 }),
    // Quarto 01
    I('cama_solteiro', 482, 525, 90),
    I('cama_solteiro', 482, 692, 90),
    I('criado', 398, 608, 90, { w: 0.4 }),
    I('guarda_roupa', 698, 612, -90, { w: 2.4, d: 0.5 }),
    // Sala
    I('tapete', 850, 280, 90, { w: 2.0, d: 1.6, c1: '#b98b5e', c2: '#6b4a32' }),
    I('sofa', 935, 282, -90, { w: 2.1 }),
    I('mesa_centro', 865, 330, 0),
    I('rack', 780, 268, 90, { w: 1.8 }),
    I('tv', 772, 268, 90, { elev: 1.0 }),
    I('mesa_jantar', 852, 610, 90, { w: 1.6, d: 0.9 }),
    I('cadeira', 810, 565, 90),
    I('cadeira', 810, 655, 90),
    I('cadeira', 895, 565, -90),
    I('cadeira', 895, 655, -90),
    I('cadeira', 852, 527, 0),
    I('cadeira', 852, 695, 180),
    I('planta', 750, 720, 0),
    I('luminaria', 965, 180, 0),
    // Cozinha
    I('fogao', 1122, 292, -90),
    I('bancada_pia', 1122, 395, -90, { w: 1.2 }),
    I('bancada', 1122, 485, -90, { w: 0.6 }),
    I('geladeira', 1118, 555, -90),
    I('armario_aereo', 1137, 410, -90, { w: 2.0, elev: 1.5 }),
    // Área de serviço
    I('maquina_lavar', 1112, 200, -90),
    I('tanque', 1122, 112, -90),
    I('planta', 1110, 50, 0),
    // Varanda
    I('mesa_redonda', 870, 80, 0),
    I('banqueta', 815, 80, 0),
    I('banqueta', 925, 80, 0),
    // WC Suíte
    I('pia_banheiro', 180, 400, 0),
    I('vaso', 140, 468, 90),
    I('box', 175, 560, 0, { w: 1.0, d: 0.8 }),
    // WC Social
    I('pia_banheiro', 309, 400, 0),
    I('vaso', 347, 468, -90),
    I('box', 314, 560, 0, { w: 0.98, d: 0.8 }),
  ];
}

export const DEFAULTS = {
  wallHeight: 2.5,
  wallColor: '#efe9df',
  bg: '#d9cdb8',
};
