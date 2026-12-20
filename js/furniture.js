import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fabricTexture, woodTexture, rugTexture } from './textures.js';

// Móveis feitos com formas de código (sem arquivos de modelo).
// Origem: centro da base, no chão. Frente do móvel = +Z.

// ---------- MATERIAIS ----------
const matCache = new Map();
export function mat(color, kind = 'plain') {
  const key = color + '|' + kind;
  if (matCache.has(key)) return matCache.get(key);
  let m;
  const c = new THREE.Color(color);
  switch (kind) {
    case 'fabric': {
      const t = fabricTexture();
      m = new THREE.MeshPhysicalMaterial({
        color: c, roughness: 0.92, map: t,
        sheen: 0.6, sheenRoughness: 0.7, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.5),
      });
      break;
    }
    case 'leather':
      m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.48, clearcoat: 0.25, clearcoatRoughness: 0.5 });
      break;
    case 'wood': {
      const t = woodTexture();
      m = new THREE.MeshPhysicalMaterial({
        color: c, roughness: 0.55, map: t, clearcoat: 0.3, clearcoatRoughness: 0.45,
      });
      break;
    }
    case 'lacquer': // MDF pintado / laca
      m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.3 });
      break;
    case 'metal':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.32, metalness: 0.85 });
      break;
    case 'chrome':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.08, metalness: 1 });
      break;
    case 'gloss':
    case 'ceramic':
      m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
      break;
    case 'stone':
      m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.15 });
      break;
    case 'glass':
      m = new THREE.MeshPhysicalMaterial({
        color: c, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide,
      });
      break;
    case 'leaf':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, side: THREE.DoubleSide });
      break;
    case 'shade': // cúpula de tecido iluminada por dentro
      m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.1, roughness: 0.9, side: THREE.DoubleSide });
      break;
    case 'emissive':
      m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2.6 }); // forte: acende o bloom
      break;
    case 'screen':
      m = new THREE.MeshPhysicalMaterial({ color: '#07080a', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 });
      break;
    case 'matte':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 });
      break;
    default:
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
  }
  matCache.set(key, m);
  return m;
}

// ---------- NÍVEL DE DETALHE ----------
// multiplica o número de segmentos das formas curvas (definido pela qualidade)
let DET = 1;
export function setDetail(d) {
  if (d === DET) return false;
  DET = d;
  return true;
}
const sg = (n, min = 3) => Math.max(min, Math.round(n * DET));

// ---------- FORMAS BÁSICAS ----------
function add(g, mesh, shadow = true) {
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
function rbox(w, h, d, r, seg = 4) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  return r > 0.001 ? new RoundedBoxGeometry(w, h, d, sg(seg, 2), r) : new THREE.BoxGeometry(w, h, d);
}
// caixa com base em y
function box(g, w, h, d, x, y, z, material, r = 0) {
  const mesh = new THREE.Mesh(rbox(w, h, d, r), material);
  mesh.position.set(x, y + h / 2, z);
  return add(g, mesh);
}
function cyl(g, rt, rb, h, x, y, z, material, seg = 32) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, sg(seg, 6)), material);
  mesh.position.set(x, y + h / 2, z);
  return add(g, mesh);
}
function sphere(g, r, x, y, z, material, ws = 28, hs = 18) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, sg(ws * 1.3, 8), sg(hs * 1.3, 6)), material);
  mesh.position.set(x, y, z);
  return add(g, mesh);
}
// perfil suavizado: pontos extras entre os pontos dados (curva Catmull-Rom)
function smoothProfile(pts) {
  const v = pts.map(([r, h]) => new THREE.Vector2(Math.max(r, 0.0001), h));
  if (v.length < 4 || DET < 1.2) return v;
  const curve = new THREE.SplineCurve(v);
  return curve.getPoints(Math.round(v.length * 3 * DET)).map((p) => new THREE.Vector2(Math.max(p.x, 0.0001), p.y));
}
// perfil de revolução: pts = [[raio, altura], ...]
function lathe(g, pts, x, y, z, material, seg = 48) {
  const geo = new THREE.LatheGeometry(smoothProfile(pts), sg(seg * 1.25, 8));
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  return add(g, mesh);
}
// tubo por pontos [[x,y,z], ...]
function tube(g, pts, r, material, seg = 32, rs = 10) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  // peças muito finas não projetam sombra (viram pontos no shadow map)
  return add(g, new THREE.Mesh(new THREE.TubeGeometry(curve, sg(seg * 1.5, 6), r, sg(rs * 1.4, 5), false), material), r >= 0.012);
}
// barra reta entre dois pontos
const _up = new THREE.Vector3(0, 1, 0);
function rod(g, a, b, r, material, seg = 12) {
  seg = sg(seg, 5);
  const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b);
  const len = A.distanceTo(Bv);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), material);
  mesh.position.copy(A).add(Bv).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(_up, Bv.clone().sub(A).normalize());
  return add(g, mesh, r >= 0.012);
}
// almofada: caixa arredondada com o meio estufado e bordas mais finas
function puffy(w, h, d, r = h * 0.45, k = 0.35) {
  const geo = rbox(w, h, d, r, 6);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (w / 2), z = p.getZ(i) / (d / 2);
    const f = 1 - k * Math.pow(Math.max(Math.abs(x), Math.abs(z)), 3);
    p.setY(i, p.getY(i) * f);
  }
  geo.computeVertexNormals();
  return geo;
}
function cushion(g, w, h, d, x, y, z, material, r, k) {
  const mesh = new THREE.Mesh(puffy(w, h, d, r, k), material);
  mesh.position.set(x, y + h / 2, z);
  return add(g, mesh);
}
// curva no eixo Z (encosto anatômico)
function bend(geo, k) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + k * p.getX(i) * p.getX(i));
  geo.computeVertexNormals();
  return geo;
}
// pés torneados (cônicos)
function legs4(g, w, d, h, t, material, inset = 0.04, splay = 0) {
  const xs = w / 2 - inset - t / 2, zs = d / 2 - inset - t / 2;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const m = cyl(g, t / 2, t * 0.32, h, sx * xs, 0, sz * zs, material, 12);
      if (splay) m.rotation.set(-sz * splay, 0, sx * splay);
    }
}
function sqLegs4(g, w, d, h, t, material, inset = 0.04) {
  const xs = w / 2 - inset - t / 2, zs = d / 2 - inset - t / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, t, h, t, sx * xs, 0, sz * zs, material, 0.004);
}
// puxador tipo barra, com 2 suportes
function bar(g, x, y, z, len, vertical, material) {
  const r = 0.006, off = 0.025;
  if (vertical) {
    rod(g, [x, y - len / 2, z + off], [x, y + len / 2, z + off], r, material);
    rod(g, [x, y - len / 2 + 0.01, z], [x, y - len / 2 + 0.01, z + off], r * 0.8, material, 6);
    rod(g, [x, y + len / 2 - 0.01, z], [x, y + len / 2 - 0.01, z + off], r * 0.8, material, 6);
  } else {
    rod(g, [x - len / 2, y, z + off], [x + len / 2, y, z + off], r, material);
    rod(g, [x - len / 2 + 0.01, y, z], [x - len / 2 + 0.01, y, z + off], r * 0.8, material, 6);
    rod(g, [x + len / 2 - 0.01, y, z], [x + len / 2 - 0.01, y, z + off], r * 0.8, material, 6);
  }
}
function knob(g, x, y, z, material) {
  const m = sphere(g, 0.015, x, y, z + 0.02, material, 12, 8);
  m.scale.z = 0.7;
  rod(g, [x, y, z], [x, y, z + 0.012], 0.006, material, 6);
}
// frentes (portas/gavetas) com frestas de 3 mm
function fronts(g, x0, x1, y0, y1, z, cols, rows, material, opts = {}) {
  const gap = 0.003;
  const cw = (x1 - x0) / cols, rh = (y1 - y0) / rows;
  const out = [];
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const x = x0 + cw * (i + 0.5), y = y0 + rh * j;
      box(g, cw - gap, rh - gap, 0.018, x, y + gap / 2, z + 0.009, material, 0.003);
      out.push({ x, y, cw, rh, i, j });
    }
  return out;
}
function pillow(g, w, x, y, z, material, tilt = -0.35) {
  const p = cushion(g, w, 0.16, 0.4, x, y, z, material, 0.075, 0.55);
  p.rotation.x = tilt;
  return p;
}
function book(g, x, y, z, w, h, d, color) {
  box(g, w, h, d, x, y, z, mat(color, 'matte'), 0.003);
  box(g, w * 1.02, h * 0.97, d * 0.96, x, y + h * 0.015, z + d * 0.03, mat('#f3efe4', 'matte')); // páginas
}
function leafGeo(len, wid) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(wid, len * 0.4, 0, len);
  s.quadraticCurveTo(-wid, len * 0.4, 0, 0);
  const geo = new THREE.ShapeGeometry(s, sg(10, 4));
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / len;
    p.setZ(i, -0.35 * len * t * t + Math.abs(p.getX(i)) * 0.4); // curva para baixo + nervura
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------- CONSTRUTORES ----------
const B = {};

B.cama_casal = B.cama_solteiro = (g, { w, d, h, c1, c2 }) => {
  const frame = mat(c2, 'wood');
  // base box com rodapé recuado
  box(g, w - 0.06, 0.08, d - 0.06, 0, 0, 0, mat('#2a2522', 'matte'));
  box(g, w, 0.24, d, 0, 0.08, 0, mat(c2, 'fabric'), 0.02);
  // colchão estufado
  cushion(g, w - 0.03, 0.24, d - 0.05, 0, 0.32, 0.01, mat('#f4f1ea', 'fabric'), 0.06, 0.12);
  // cabeceira estofada com gomos verticais
  box(g, w + 0.08, h, 0.06, 0, 0, -d / 2 - 0.03, frame, 0.01);
  const n = Math.max(3, Math.round(w / 0.22));
  const sw = (w + 0.02) / n;
  for (let i = 0; i < n; i++)
    cushion(g, sw - 0.008, h - 0.42, 0.07, -(w + 0.02) / 2 + sw * (i + 0.5), 0.4, -d / 2 + 0.03, mat(c2, 'fabric'), 0.03, 0.08);
  // edredom caindo pelas laterais e pé
  const duv = mat(c1, 'fabric');
  const dl = d * 0.72, dz = d / 2 - dl / 2 + 0.03;
  cushion(g, w + 0.05, 0.07, dl, 0, 0.53, dz, duv, 0.03, 0.15);
  box(g, 0.025, 0.24, dl, -w / 2 - 0.02, 0.35, dz, duv, 0.012);
  box(g, 0.025, 0.24, dl, w / 2 + 0.02, 0.35, dz, duv, 0.012);
  box(g, w + 0.07, 0.24, 0.025, 0, 0.35, d / 2 + 0.035, duv, 0.012);
  // dobra do lençol
  box(g, w + 0.05, 0.04, 0.16, 0, 0.57, dz - dl / 2 + 0.08, mat('#f7f4ee', 'fabric'), 0.02);
  // manta no pé
  box(g, w + 0.09, 0.03, 0.42, 0, 0.6, d * 0.3, mat(c2, 'fabric'), 0.015);
  // travesseiros
  const np = w > 1.2 ? 2 : 1;
  const pw = Math.min(0.68, (w - 0.1) / np - 0.04);
  for (let i = 0; i < np; i++) {
    const x = -w / 2 + (w / np) * (i + 0.5);
    pillow(g, pw, x, 0.56, -d / 2 + 0.3, mat('#ffffff', 'fabric'), -0.5);
    if (w > 1.2) pillow(g, pw * 0.75, x, 0.58, -d / 2 + 0.45, mat(c1, 'fabric'), -0.25);
  }
};

B.berco = (g, { w, d, h, c1 }) => {
  const m = mat(c1, 'lacquer');
  box(g, w, 0.03, d, 0, 0.32, 0, m);
  cushion(g, w - 0.06, 0.1, d - 0.06, 0, 0.35, 0, mat('#ffffff', 'fabric'), 0.04, 0.1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.045, h, 0.045, sx * (w / 2 - 0.025), 0, sz * (d / 2 - 0.025), m, 0.01);
  for (const sz of [-1, 1]) for (let i = 0; i < 9; i++) cyl(g, 0.01, 0.01, h - 0.4, -w / 2 + 0.08 + i * ((w - 0.16) / 8), 0.35, sz * (d / 2 - 0.025), m, 8);
  for (const sz of [-1, 1]) box(g, w, 0.04, 0.05, 0, h - 0.04, sz * (d / 2 - 0.025), m, 0.012);
  for (const sx of [-1, 1]) box(g, 0.05, 0.04, d, sx * (w / 2 - 0.025), h - 0.04, 0, m, 0.012);
  sphere(g, 0.07, w * 0.15, 0.52, -d * 0.25, mat('#d9b9a0', 'fabric')); // ursinho
  sphere(g, 0.05, w * 0.15, 0.62, -d * 0.25, mat('#d9b9a0', 'fabric'));
};

B.criado = (g, { w, d, h, c1, c2 }) => {
  const body = mat(c1, 'wood');
  sqLegs4(g, w, d, 0.12, 0.03, mat(c2, 'wood'), 0.02);
  box(g, w, 0.02, d, 0, h - 0.02, 0, body, 0.006);
  box(g, w, h - 0.14, 0.015, 0, 0.12, -d / 2 + 0.0075, body);
  box(g, 0.015, h - 0.14, d, -w / 2 + 0.0075, 0.12, 0, body);
  box(g, 0.015, h - 0.14, d, w / 2 - 0.0075, 0.12, 0, body);
  box(g, w, 0.015, d, 0, 0.12, 0, body);
  const dr = fronts(g, -w / 2 + 0.015, w / 2 - 0.015, h * 0.5, h - 0.02, d / 2 - 0.018, 1, 1, body);
  knob(g, 0, dr[0].y + dr[0].rh / 2, d / 2, mat('#b08a4f', 'metal'));
  // nicho aberto com livros
  book(g, -w * 0.15, 0.135, 0, 0.16, 0.035, 0.22, '#7a3b2e');
  book(g, -w * 0.13, 0.17, 0, 0.15, 0.03, 0.21, '#2f4f6e');
  // abajur
  lathe(g, [[0, 0], [0.06, 0], [0.065, 0.02], [0.04, 0.08], [0.055, 0.16], [0.02, 0.24], [0.008, 0.26], [0, 0.26]], w * 0.18, h, -0.03, mat('#e9dcc2', 'ceramic'));
  lathe(g, [[0.12, 0], [0.075, 0.17]], w * 0.18, h + 0.22, -0.03, mat('#fff1d6', 'shade'), 40);
  // livro e copo
  book(g, -w * 0.18, h, 0.04, 0.14, 0.025, 0.2, '#c2a35a');
};

B.guarda_roupa = (g, { w, d, h, c1, c2 }) => {
  const body = mat(c1, 'wood');
  box(g, w - 0.04, 0.08, d - 0.04, 0, 0, -0.02, mat('#2a2522', 'matte')); // rodapé
  box(g, w, h - 0.08, d - 0.02, 0, 0.08, -0.01, body, 0.004);
  const n = Math.max(2, Math.round(w / 0.5));
  const ds = fronts(g, -w / 2, w / 2, 0.08, h, d / 2 - 0.02, n, 1, body);
  for (const f of ds) {
    const side = f.i % 2 ? -1 : 1;
    bar(g, f.x + side * (f.cw / 2 - 0.05), h * 0.5, d / 2, 0.45, true, mat(c2, 'metal'));
  }
};

B.comoda = (g, { w, d, h, c1, c2 }) => {
  const body = mat(c1, 'wood');
  legs4(g, w, d, 0.12, 0.04, mat(c2, 'wood'), 0.04, 0.06);
  box(g, w, h - 0.12, d - 0.02, 0, 0.12, -0.01, body, 0.008);
  box(g, w + 0.01, 0.022, d + 0.01, 0, h - 0.022, 0, body, 0.006);
  const fr = fronts(g, -w / 2 + 0.01, w / 2 - 0.01, 0.13, h - 0.03, d / 2 - 0.02, 2, 3, body);
  for (const f of fr) bar(g, f.x, f.y + f.rh * 0.55, d / 2, 0.12, false, mat('#b08a4f', 'metal'));
  // decoração em cima
  lathe(g, [[0, 0], [0.05, 0], [0.07, 0.08], [0.05, 0.2], [0.025, 0.26], [0.03, 0.29], [0, 0.29]], -w * 0.3, h, 0, mat('#d8c5a6', 'ceramic'));
  book(g, w * 0.25, h, 0, 0.22, 0.03, 0.16, '#3d5a73');
  book(g, w * 0.25, h + 0.03, 0, 0.2, 0.03, 0.15, '#b7724b');
};

B.escrivaninha = (g, { w, d, h, c1, c2 }) => {
  const top = mat(c1, 'wood');
  const met = mat(c2, 'metal');
  box(g, w, 0.025, d, 0, h - 0.025, 0, top, 0.004);
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 - 0.05);
    box(g, 0.03, h - 0.025, 0.03, x, 0, d / 2 - 0.06, met, 0.004);
    box(g, 0.03, h - 0.025, 0.03, x, 0, -d / 2 + 0.06, met, 0.004);
    box(g, 0.03, 0.03, d - 0.1, x, 0.05, 0, met, 0.004);
  }
  box(g, w - 0.1, 0.03, 0.02, 0, h - 0.1, -d / 2 + 0.06, met);
  // notebook aberto
  const lx = w * 0.05;
  box(g, 0.34, 0.015, 0.24, lx, h, 0.02, mat('#b9bcc0', 'metal'), 0.006);
  const scr = new THREE.Group();
  scr.position.set(lx, h + 0.015, -0.1);
  scr.rotation.x = -0.25;
  g.add(scr);
  box(scr, 0.34, 0.23, 0.008, 0, 0, 0, mat('#b9bcc0', 'metal'), 0.004);
  const s = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.19), mat('#2b4a6a', 'emissive'));
  s.position.set(0, 0.12, 0.0045);
  scr.add(s);
  // luminária de mesa articulada
  const lm = mat('#2b2b2b', 'metal');
  const ax = -w / 2 + 0.15;
  cyl(g, 0.07, 0.075, 0.015, ax, h, -d / 2 + 0.12, lm);
  rod(g, [ax, h + 0.015, -d / 2 + 0.12], [ax + 0.05, h + 0.3, -d / 2 + 0.06], 0.007, lm);
  rod(g, [ax + 0.05, h + 0.3, -d / 2 + 0.06], [ax + 0.18, h + 0.38, -d / 2 + 0.16], 0.007, lm);
  const sh = lathe(g, [[0.005, 0.1], [0.03, 0.08], [0.07, 0]], ax + 0.2, h + 0.3, -d / 2 + 0.18, lm, 24);
  sphere(g, 0.02, ax + 0.2, h + 0.31, -d / 2 + 0.18, mat('#fff3d6', 'emissive'), 10, 8);
  // caneca
  lathe(g, [[0, 0], [0.035, 0], [0.04, 0.09], [0.036, 0.09], [0.031, 0.006], [0, 0.006]], w * 0.35, h, 0.05, mat('#e8e2d6', 'ceramic'), 20);
};

B.estante = (g, { w, d, h, c1, c2 }) => {
  const m = mat(c1, 'wood');
  const t = 0.025;
  box(g, t, h, d, -w / 2 + t / 2, 0, 0, m, 0.004);
  box(g, t, h, d, w / 2 - t / 2, 0, 0, m, 0.004);
  box(g, w, t, d, 0, h - t, 0, m, 0.004);
  box(g, w - 2 * t, h, 0.006, 0, 0, -d / 2 + 0.003, m);
  const n = Math.max(2, Math.round(h / 0.38));
  const cols = ['#8e3b2e', '#2f4f6e', '#c9a85c', '#3f6b4e', '#5e4a6e', c2, '#e4dccb', '#2b2b2b'];
  for (let i = 0; i < n; i++) {
    const y = (h / n) * i;
    box(g, w - 2 * t, t, d, 0, y, 0, m, 0.003);
    if (i === 0) continue;
    let x = -w / 2 + t + 0.02;
    let k = i * 5;
    const sy = y + t;
    while (x < w / 2 - t - 0.06) {
      const r = (k * 7919) % 97;
      if (r % 11 === 0 && x < w / 2 - 0.2) {
        // vaso ou caixa decorativa
        if (r % 2) lathe(g, [[0, 0], [0.04, 0], [0.05, 0.06], [0.03, 0.14], [0.035, 0.16], [0, 0.16]], x + 0.06, sy, 0, mat('#d8c5a6', 'ceramic'), 20);
        else box(g, 0.12, 0.1, d * 0.6, x + 0.06, sy, 0, mat('#c7b299', 'fabric'), 0.01);
        x += 0.15;
      } else if (r % 13 === 1) {
        // livros deitados
        for (let j = 0; j < 3; j++) book(g, x + 0.1, sy + j * 0.035, 0, 0.2 - j * 0.02, 0.033, d * 0.7, cols[(k + j) % cols.length]);
        x += 0.22;
      } else {
        const bw = 0.025 + (r % 5) * 0.007;
        const bh = 0.19 + (r % 7) * 0.016;
        book(g, x + bw / 2, sy, 0, bw, Math.min(bh, h / n - t - 0.02), d * 0.72, cols[k % cols.length]);
        x += bw + 0.003;
      }
      k++;
    }
  }
};

function sofaArm(g, x, d, h, f) {
  box(g, 0.16, h, d, x, 0.1, 0, f, 0.07);
}

B.sofa = (g, { w, d, h, c1, c2 }) => {
  const f = mat(c1, 'fabric');
  legs4(g, w, d, 0.1, 0.045, mat(c2, 'wood'), 0.07, 0.05);
  box(g, w, 0.2, d, 0, 0.1, 0, f, 0.04);
  // encosto
  box(g, w - 0.02, h - 0.12, 0.18, 0, 0.12, -d / 2 + 0.09, f, 0.07);
  sofaArm(g, -w / 2 + 0.08, d, 0.5, f);
  sofaArm(g, w / 2 - 0.08, d, 0.5, f);
  const n = Math.max(1, Math.round((w - 0.32) / 0.7));
  const cw = (w - 0.32) / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.16 + cw * (i + 0.5);
    cushion(g, cw - 0.01, 0.15, d - 0.22, x, 0.29, 0.05, f, 0.06, 0.3);
    const b = cushion(g, cw - 0.03, 0.46, 0.17, x, 0.4, -d / 2 + 0.26, f, 0.07, 0.25);
    b.rotation.x = -0.18;
  }
  const p1 = pillow(g, 0.42, -w / 2 + 0.42, 0.5, -d / 2 + 0.36, mat(c2, 'fabric'), -0.4);
  p1.rotation.z = 0.15;
  const p2 = pillow(g, 0.4, w / 2 - 0.42, 0.5, -d / 2 + 0.36, mat('#e0c9a6', 'fabric'), -0.4);
  p2.rotation.z = -0.12;
};

B.sofa_l = (g, { w, d, h, c1, c2 }) => {
  const f = mat(c1, 'fabric');
  const sd = 0.9;
  const lg = mat('#2b2b2b', 'metal');
  legs4(g, w, sd, 0.1, 0.04, lg, 0.06);
  box(g, w, 0.2, sd, 0, 0.1, -d / 2 + sd / 2, f, 0.04);
  box(g, sd, 0.2, d - sd + 0.02, w / 2 - sd / 2, 0.1, sd / 2 - 0.01, f, 0.04);
  box(g, w, h - 0.12, 0.18, 0, 0.12, -d / 2 + 0.09, f, 0.07);
  box(g, 0.16, 0.5, sd, -w / 2 + 0.08, 0.1, -d / 2 + sd / 2, f, 0.07);
  const sw = (w - sd - 0.16) / 2;
  for (let i = 0; i < 2; i++) {
    const x = -w / 2 + 0.16 + sw * (i + 0.5);
    cushion(g, sw - 0.01, 0.15, sd - 0.2, x, 0.3, -d / 2 + sd / 2 + 0.09, f, 0.06, 0.3);
    cushion(g, sw - 0.03, 0.46, 0.17, x, 0.4, -d / 2 + 0.26, f, 0.07, 0.25).rotation.x = -0.18;
  }
  cushion(g, sd - 0.02, 0.15, d - 0.2, w / 2 - sd / 2, 0.3, 0.09, f, 0.06, 0.3);
  cushion(g, sd - 0.21, 0.46, 0.17, w / 2 - sd / 2 + 0.09, 0.4, -d / 2 + 0.26, f, 0.07, 0.25).rotation.x = -0.18;
  pillow(g, 0.42, -w / 2 + 0.45, 0.5, -d / 2 + 0.36, mat(c2, 'fabric'), -0.4).rotation.z = 0.15;
  pillow(g, 0.4, w / 2 - 0.5, 0.5, -d / 2 + 0.36, mat('#e0c9a6', 'fabric'), -0.4);
};

B.poltrona = (g, { w, d, h, c1, c2 }) => {
  const f = mat(c1, 'fabric');
  legs4(g, w, d, 0.18, 0.04, mat(c2, 'wood'), 0.06, 0.1);
  box(g, w, 0.12, d, 0, 0.18, 0, f, 0.05);
  cushion(g, w - 0.24, 0.12, d - 0.2, 0, 0.29, 0.05, f, 0.05, 0.3);
  const back = new THREE.Mesh(bend(rbox(w - 0.04, h - 0.25, 0.14, 0.06, 4), 0.35), f);
  back.position.set(0, 0.25 + (h - 0.25) / 2, -d / 2 + 0.09);
  back.rotation.x = -0.12;
  add(g, back);
  box(g, 0.1, 0.24, d - 0.12, -w / 2 + 0.06, 0.3, 0.04, f, 0.045);
  box(g, 0.1, 0.24, d - 0.12, w / 2 - 0.06, 0.3, 0.04, f, 0.045);
  pillow(g, 0.34, 0, 0.4, -d / 2 + 0.24, mat('#e8dcc8', 'fabric'), -0.3);
};

B.puff = (g, { w, h, c1 }) => {
  const r = w / 2;
  lathe(g, [[0, 0], [r - 0.03, 0], [r, 0.03], [r + 0.005, h * 0.5], [r, h - 0.04], [r - 0.04, h], [0, h + 0.01]], 0, 0, 0, mat(c1, 'fabric'), 40);
  // botão no centro
  sphere(g, 0.015, 0, h + 0.003, 0, mat(c1, 'fabric'), 10, 8);
};

B.mesa_centro = (g, { w, h, c1, c2 }) => {
  const r = w / 2;
  lathe(g, [[0, 0], [r - 0.01, 0], [r, 0.01], [r, 0.03], [r - 0.01, 0.04], [0, 0.04]], 0, h - 0.04, 0, mat(c1, 'wood'), 48);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    rod(g, [Math.cos(a) * r * 0.55, h - 0.04, Math.sin(a) * r * 0.55], [Math.cos(a) * r * 0.75, 0, Math.sin(a) * r * 0.75], 0.016, mat(c2, 'wood'));
  }
  // vaso e livros
  lathe(g, [[0, 0], [0.04, 0], [0.06, 0.04], [0.04, 0.1], [0.02, 0.14], [0.025, 0.16], [0, 0.16]], 0.06, h, 0.02, mat('#d8c8b0', 'ceramic'), 24);
  book(g, -r * 0.35, h, -0.02, 0.24, 0.03, 0.18, '#2f4f6e');
  book(g, -r * 0.35, h + 0.03, -0.02, 0.2, 0.025, 0.15, '#c9a85c');
};

B.rack = (g, { w, d, h, c1, c2 }) => {
  const body = mat(c1, 'wood');
  legs4(g, w, d, 0.14, 0.035, mat(c2, 'metal'), 0.06, 0.05);
  box(g, w, h - 0.14, d - 0.02, 0, 0.14, -0.01, body, 0.006);
  const fr = fronts(g, -w / 2 + 0.01, w / 2 - 0.01, 0.15, h - 0.01, d / 2 - 0.02, 3, 1, body);
  // porta central ripada
  const mid = fr[1];
  for (let i = 0; i < 12; i++) box(g, 0.014, mid.rh - 0.03, 0.012, mid.x - mid.cw / 2 + 0.03 + i * ((mid.cw - 0.06) / 11), mid.y + 0.015, d / 2 + 0.006, body, 0.003);
  // nicho aberto à esquerda com aparelho
  box(g, 0.3, 0.05, 0.22, fr[0].x, h, -0.02, mat('#1c1c1c', 'gloss'), 0.006);
  lathe(g, [[0, 0], [0.05, 0], [0.07, 0.05], [0.05, 0.14], [0.03, 0.2], [0.035, 0.22], [0, 0.22]], fr[2].x + 0.15, h, 0, mat('#cfc3ae', 'ceramic'));
};

B.tv = (g, { w, h, c1 }) => {
  box(g, w, h, 0.03, 0, 0, -0.01, mat(c1, 'metal'), 0.006);
  const s = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.016, h - 0.016), mat('#07080a', 'screen'));
  s.position.set(0, h / 2, 0.0055);
  g.add(s);
  box(g, 0.1, 0.012, 0.01, 0, 0.004, 0.006, mat('#333', 'metal')); // logo/sensor
};

B.mesa_jantar = (g, { w, d, h, c1, c2 }) => {
  const top = mat(c1, 'wood');
  box(g, w, 0.035, d, 0, h - 0.035, 0, top, 0.012);
  box(g, w - 0.2, 0.06, d - 0.2, 0, h - 0.095, 0, top, 0.006); // saia
  legs4(g, w, d, h - 0.035, 0.06, mat(c2, 'wood'), 0.09, 0.04);
  // centro de mesa: vaso com galhos
  lathe(g, [[0, 0], [0.05, 0], [0.08, 0.06], [0.06, 0.16], [0.03, 0.22], [0.035, 0.24], [0, 0.24]], 0, h, 0, mat('#e6dccb', 'ceramic'));
  const st = mat('#6b5641', 'matte');
  const lf = mat('#6f8f53', 'leaf');
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3;
    const tip = [Math.cos(a) * 0.12, h + 0.55 + (i % 2) * 0.08, Math.sin(a) * 0.08];
    tube(g, [[0, h + 0.2, 0], [tip[0] * 0.4, h + 0.4, tip[2] * 0.4], tip], 0.004, st, 12, 5);
    for (let j = 0; j < 4; j++) {
      const t = 0.45 + j * 0.15;
      const l = add(g, new THREE.Mesh(leafGeo(0.06, 0.025), lf), false);
      l.position.set(tip[0] * t, h + 0.2 + (tip[1] - h - 0.2) * t, tip[2] * t);
      l.rotation.set(-0.8, a + j * 2.1, 0.3);
    }
  }
  // jogos americanos
  const pm = mat('#cdbb9c', 'fabric');
  for (const sx of [-1, 1]) for (let i = 0; i < Math.max(1, Math.floor(w / 0.6)); i++) {
    const nx = Math.max(1, Math.floor(w / 0.6));
    const x = -w / 2 + (w / nx) * (i + 0.5);
    box(g, 0.4, 0.004, 0.28, x, h, sx * (d / 2 - 0.2), pm);
    lathe(g, [[0, 0], [0.09, 0], [0.12, 0.02], [0.13, 0.025], [0, 0.008]], x, h + 0.004, sx * (d / 2 - 0.2), mat('#f5f2ec', 'ceramic'), 32);
  }
};

B.mesa_redonda = (g, { w, h, c1, c2 }) => {
  const r = w / 2;
  lathe(g, [[0, 0], [r - 0.008, 0], [r, 0.01], [r, 0.022], [r - 0.008, 0.03], [0, 0.03]], 0, h - 0.03, 0, mat(c1, 'wood'), 48);
  lathe(g, [[0, 0], [0.2, 0], [0.22, 0.01], [0.18, 0.03], [0.035, 0.06], [0.028, h * 0.5], [0.035, h - 0.06], [0.08, h - 0.035], [0, h - 0.03]], 0, 0, 0, mat(c2, 'wood'), 32);
  lathe(g, [[0, 0], [0.035, 0], [0.04, 0.08], [0.02, 0.13], [0.022, 0.15], [0, 0.15]], 0.05, h, 0, mat('#efe6d6', 'ceramic'), 20);
};

B.cadeira = (g, { w, d, h, c1, c2 }) => {
  const legs = mat(c2, 'wood');
  const sh = 0.45;
  legs4(g, w, d, sh - 0.02, 0.034, legs, 0.025, 0.04);
  box(g, w - 0.03, 0.03, d - 0.03, 0, sh - 0.05, 0, legs, 0.01);
  cushion(g, w, 0.05, d, 0, sh - 0.025, 0, mat(c1, 'fabric'), 0.02, 0.25);
  // pés traseiros sobem até o encosto
  for (const sx of [-1, 1]) {
    const m = rod(g, [sx * (w / 2 - 0.04), sh - 0.03, -d / 2 + 0.04], [sx * (w / 2 - 0.045), h, -d / 2 + 0.01], 0.014, legs, 8);
    void m;
  }
  const back = new THREE.Mesh(bend(rbox(w - 0.04, 0.22, 0.03, 0.012, 3), 0.6), mat(c1, 'fabric'));
  back.position.set(0, h - 0.14, -d / 2 + 0.01);
  back.rotation.x = -0.12;
  add(g, back);
};

B.banqueta = (g, { w, h, c1, c2 }) => {
  const r = w / 2;
  lathe(g, [[0, 0], [r - 0.02, 0], [r, 0.02], [r, 0.04], [r - 0.03, 0.065], [0, 0.07]], 0, h - 0.06, 0, mat(c1, 'leather'), 32);
  const lg = mat(c2, 'wood');
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    rod(g, [Math.cos(a) * r * 0.55, h - 0.06, Math.sin(a) * r * 0.55], [Math.cos(a) * r * 0.85, 0, Math.sin(a) * r * 0.85], 0.015, lg, 8);
  }
  const fr = h * 0.33;
  const rr = r * (0.55 + 0.3 * (1 - fr / (h - 0.06)));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.008, sg(6), sg(32)), mat('#2b2b2b', 'metal'));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = fr;
  add(g, ring);
};

B.cadeira_escritorio = (g, { w, h, c1, c2 }) => {
  const m = mat(c2, 'metal');
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const x = Math.cos(a) * 0.3, z = Math.sin(a) * 0.3;
    rod(g, [0, 0.09, 0], [x, 0.06, z], 0.016, m, 8);
    const c = sphere(g, 0.028, x, 0.028, z, mat('#1a1a1a', 'gloss'), 12, 8);
    c.scale.x = 0.6;
    c.rotation.y = -a;
  }
  cyl(g, 0.04, 0.05, 0.06, 0, 0.06, 0, m);
  cyl(g, 0.022, 0.022, 0.32, 0, 0.1, 0, mat('#c9ccd0', 'chrome'));
  box(g, 0.22, 0.03, 0.22, 0, 0.41, 0, m);
  cushion(g, w, 0.08, w, 0, 0.43, 0.02, mat(c1, 'fabric'), 0.035, 0.25);
  const back = new THREE.Mesh(bend(rbox(w - 0.06, h - 0.6, 0.07, 0.03, 4), 0.5), mat(c1, 'fabric'));
  back.position.set(0, 0.55 + (h - 0.55) / 2, -w / 2 + 0.03);
  back.rotation.x = -0.1;
  add(g, back);
  rod(g, [0, 0.43, -w / 2 + 0.08], [0, 0.6, -w / 2 + 0.03], 0.02, m);
  for (const sx of [-1, 1]) {
    rod(g, [sx * (w / 2 - 0.03), 0.45, 0], [sx * (w / 2 - 0.03), 0.65, 0], 0.012, m);
    box(g, 0.06, 0.025, 0.25, sx * (w / 2 - 0.03), 0.65, 0, mat('#1a1a1a', 'matte'), 0.01);
  }
};

B.geladeira = (g, { w, d, h, c1 }) => {
  const body = mat(c1, 'metal');
  box(g, w, h - 0.03, d - 0.05, 0, 0.03, -0.025, body, 0.02);
  box(g, w - 0.06, 0.03, d - 0.1, 0, 0, -0.03, mat('#222', 'matte'));
  const split = h * 0.64;
  box(g, w - 0.004, h - split - 0.006, 0.05, 0, split + 0.003, d / 2 - 0.025, body, 0.018);
  box(g, w - 0.004, split - 0.036, 0.05, 0, 0.033, d / 2 - 0.025, body, 0.018);
  const hm = mat('#d5d8dc', 'chrome');
  bar(g, -w / 2 + 0.06, split + 0.22, d / 2, 0.32, true, hm);
  bar(g, -w / 2 + 0.06, split - 0.3, d / 2, 0.5, true, hm);
  box(g, 0.1, 0.05, 0.004, w * 0.22, split + 0.25, d / 2, mat('#1b1d20', 'screen'), 0.004); // painel
  // ímãs e bilhete
  box(g, 0.08, 0.1, 0.002, w * 0.1, split - 0.25, d / 2, mat('#f3e9a4', 'matte'));
};

function countertop(g, w, d, c1, c2, sink) {
  const body = mat(c1, 'lacquer');
  box(g, w - 0.04, 0.1, d - 0.1, 0, 0, -0.06, mat('#2a2a2a', 'matte')); // rodapé recuado
  box(g, w, 0.8, d - 0.04, 0, 0.1, -0.02, body, 0.003);
  const n = Math.max(1, Math.round(w / 0.45));
  const fr = fronts(g, -w / 2, w / 2, 0.1, 0.9, d / 2 - 0.04, n, 1, body);
  for (const f of fr) bar(g, f.x, 0.84, d / 2 - 0.022, Math.min(0.25, f.cw * 0.6), false, mat('#b8bcc0', 'metal'));
  const stone = mat(c2, 'stone');
  if (!sink) {
    box(g, w, 0.03, d, 0, 0.9, 0, stone, 0.004);
    return;
  }
  // tampo com recorte para a cuba
  const sw = 0.52, sd = 0.38, sz = 0.02;
  const lw = (w - sw) / 2;
  box(g, lw, 0.03, d, -w / 2 + lw / 2, 0.9, 0, stone, 0.003);
  box(g, lw, 0.03, d, w / 2 - lw / 2, 0.9, 0, stone, 0.003);
  const fd = d / 2 - (sz + sd / 2), bd = d - fd - sd;
  box(g, sw, 0.03, fd, 0, 0.9, d / 2 - fd / 2, stone);
  box(g, sw, 0.03, bd, 0, 0.9, -d / 2 + bd / 2, stone);
  // cuba inox
  const inox = mat('#c9ccd0', 'metal');
  const dep = 0.18, y0 = 0.93 - dep;
  box(g, sw, 0.006, sd, 0, y0, sz, inox, 0.003);
  box(g, sw, dep, 0.006, 0, y0, sz - sd / 2, inox);
  box(g, sw, dep, 0.006, 0, y0, sz + sd / 2, inox);
  box(g, 0.006, dep, sd, -sw / 2, y0, sz, inox);
  box(g, 0.006, dep, sd, sw / 2, y0, sz, inox);
  cyl(g, 0.03, 0.03, 0.004, 0, y0 + 0.006, sz, mat('#777', 'metal'), 16); // ralo
  // torneira gourmet
  const ch = mat('#d5d8dc', 'chrome');
  const tz = -d / 2 + 0.07;
  cyl(g, 0.025, 0.028, 0.03, 0, 0.93, tz, ch);
  tube(g, [[0, 0.95, tz], [0, 1.2, tz], [0, 1.3, tz + 0.06], [0, 1.27, tz + 0.17], [0, 1.18, tz + 0.2]], 0.012, ch, 40, 10);
  rod(g, [0.03, 1.0, tz], [0.09, 1.02, tz], 0.007, ch, 8);
}

B.bancada = (g, { w, d, c1, c2 }) => {
  countertop(g, w, d, c1, c2, false);
  // tábua e fruteira
  box(g, 0.36, 0.02, 0.24, -w * 0.2, 0.93, 0, mat('#b98a5a', 'wood'), 0.008);
  lathe(g, [[0, 0], [0.07, 0], [0.13, 0.06], [0.14, 0.07], [0.125, 0.07], [0.065, 0.012], [0, 0.012]], w * 0.25, 0.93, -0.05, mat('#e9e2d4', 'ceramic'));
  sphere(g, 0.038, w * 0.25 - 0.03, 0.98, -0.05, mat('#d9452b', 'gloss'), 14, 10);
  sphere(g, 0.036, w * 0.25 + 0.04, 0.98, -0.03, mat('#e3a12f', 'gloss'), 14, 10);
  sphere(g, 0.034, w * 0.25 + 0.005, 1.0, -0.1, mat('#8bb33a', 'gloss'), 14, 10);
};

B.bancada_pia = (g, { w, d, c1, c2 }) => countertop(g, w, d, c1, c2, true);

B.fogao = (g, { w, d, h, c1 }) => {
  const body = mat(c1, 'metal');
  box(g, w, h - 0.02, d - 0.02, 0, 0, -0.01, body, 0.008);
  box(g, w - 0.01, 0.012, d - 0.03, 0, h - 0.02, -0.005, mat('#121212', 'gloss'), 0.005);
  const gr = mat('#1e1e1e', 'metal');
  // grelhas
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) box(g, w * 0.42, 0.012, 0.012, sx * w * 0.23, h - 0.008, -d * 0.35 + i * d * 0.33, gr);
    for (let i = 0; i < 3; i++) box(g, 0.012, 0.012, d * 0.72, sx * w * 0.23 + (i - 1) * w * 0.2, h - 0.008, -0.02, gr);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    lathe(g, [[0, 0], [0.045, 0], [0.04, 0.015], [0.03, 0.02], [0, 0.02]], sx * w * 0.22, h - 0.012, sz * d * 0.2 - 0.02, mat('#2b2b2b', 'metal'), 20);
  }
  // painel de botões
  for (let i = 0; i < 5; i++) {
    const k = cyl(g, 0.018, 0.02, 0.025, -w * 0.36 + i * w * 0.18, h - 0.09, d / 2 + 0.002, mat('#1b1b1b', 'gloss'), 16);
    k.rotation.x = Math.PI / 2;
  }
  // porta do forno
  box(g, w - 0.06, h * 0.5, 0.012, 0, h * 0.18, d / 2 - 0.01, mat('#0b0b0b', 'screen'), 0.004);
  bar(g, 0, h * 0.72, d / 2, w - 0.12, false, mat('#d5d8dc', 'chrome'));
  box(g, w - 0.04, 0.12, 0.01, 0, 0.02, d / 2 - 0.012, mat('#1a1a1a', 'matte'), 0.002); // gaveta
};

B.armario_aereo = (g, { w, d, h, c1, c2 }) => {
  const body = mat(c1, 'lacquer');
  box(g, w, h, d - 0.02, 0, 0, -0.01, body, 0.003);
  const n = Math.max(1, Math.round(w / 0.45));
  const fr = fronts(g, -w / 2, w / 2, 0, h, d / 2 - 0.02, n, 1, body);
  for (const f of fr) bar(g, f.x + (f.i % 2 ? -1 : 1) * (f.cw / 2 - 0.04), 0.08, d / 2, 0.12, true, mat('#b8bcc0', 'metal'));
  // fita de LED embaixo
  const led = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, 0.012), mat('#fff3d6', 'emissive'));
  led.rotation.x = Math.PI / 2;
  led.position.set(0, -0.001, d / 2 - 0.06);
  g.add(led);
  void c2;
};

B.micro_ondas = (g, { w, d, h, c1 }) => {
  box(g, w, h, d, 0, 0, 0, mat(c1, 'metal'), 0.012);
  box(g, w * 0.7, h * 0.8, 0.008, -w * 0.12, h * 0.1, d / 2, mat('#0b0b0b', 'screen'), 0.004);
  box(g, w * 0.18, h * 0.8, 0.006, w * 0.36, h * 0.1, d / 2, mat('#1a1a1a', 'gloss'), 0.004);
  box(g, w * 0.12, 0.03, 0.004, w * 0.36, h * 0.72, d / 2 + 0.003, mat('#3fbf7f', 'emissive'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.012, 0.012, 0.01, sx * (w / 2 - 0.05), -0.01, sz * (d / 2 - 0.05), mat('#111', 'matte'), 8);
};

B.maquina_lavar = (g, { w, d, h, c1 }) => {
  const body = mat(c1, 'gloss');
  box(g, w, h, d, 0, 0, 0, body, 0.02);
  box(g, w - 0.02, 0.012, d - 0.02, 0, h - 0.004, 0, mat('#2a2a2a', 'gloss'), 0.006);
  // painel
  box(g, w - 0.04, 0.1, 0.01, 0, h - 0.13, d / 2, mat('#d9dcdf', 'gloss'), 0.004);
  const k = cyl(g, 0.03, 0.032, 0.025, w * 0.25, h - 0.08, d / 2 + 0.005, mat('#c9ccd0', 'chrome'), 24);
  k.rotation.x = Math.PI / 2;
  k.position.z = d / 2 + 0.015;
  box(g, 0.12, 0.04, 0.004, -w * 0.15, h - 0.1, d / 2 + 0.006, mat('#0b0b0b', 'screen'), 0.003);
  box(g, 0.08, 0.06, 0.006, -w / 2 + 0.07, h - 0.12, d / 2 + 0.004, mat('#bfc3c7', 'gloss'), 0.004); // gaveta sabão
  // porta redonda
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, sg(16), sg(48)), mat('#c9ccd0', 'chrome'));
  ring.position.set(0, h * 0.42, d / 2 + 0.02);
  add(g, ring);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.2, sg(32), sg(12), 0, Math.PI * 2, 0, 0.6), mat('#2a3540', 'glass'));
  glass.rotation.x = Math.PI / 2;
  glass.position.set(0, h * 0.42, d / 2 - 0.15);
  g.add(glass);
  const drum = new THREE.Mesh(new THREE.CircleGeometry(0.17, sg(32)), mat('#8d949b', 'metal'));
  drum.position.set(0, h * 0.42, d / 2 - 0.02);
  g.add(drum);
};

B.tanque = (g, { w, d, h, c1 }) => {
  const m = mat(c1, 'ceramic');
  const t = 0.03, bh = 0.26, y0 = h - bh;
  box(g, w, 0.04, d, 0, y0, 0, m, 0.015);
  box(g, w, bh, t, 0, y0, d / 2 - t / 2, m, 0.012);
  box(g, w, bh, t, 0, y0, -d / 2 + t / 2, m, 0.012);
  box(g, t, bh, d, -w / 2 + t / 2, y0, 0, m, 0.012);
  box(g, t, bh, d, w / 2 - t / 2, y0, 0, m, 0.012);
  // esfregador
  for (let i = 0; i < 6; i++) box(g, w - 0.1, 0.006, 0.012, 0, y0 + 0.04, -d * 0.1 + i * 0.03, m);
  lathe(g, [[0, 0], [0.12, 0], [0.09, 0.03], [0.07, y0 * 0.6], [0.1, y0], [0, y0]], 0, 0, -0.05, m, 28);
  const ch = mat('#d5d8dc', 'chrome');
  tube(g, [[0, h - 0.02, -d / 2 - 0.02], [0, h + 0.12, -d / 2 - 0.02], [0, h + 0.14, -d / 2 + 0.06], [0, h + 0.1, -d / 2 + 0.1]], 0.01, ch, 24, 8);
};

B.vaso = (g, { w, d, h, c1 }) => {
  const m = mat(c1, 'ceramic');
  const bowl = lathe(g, [[0, 0], [w * 0.3, 0], [w * 0.32, 0.02], [w * 0.36, 0.2], [w * 0.5, 0.38], [w * 0.5, 0.4], [0, 0.4]], 0, 0, 0.04, m, 40);
  bowl.scale.z = (d * 0.72) / w;
  // assento e tampa
  const seat = new THREE.Mesh(new THREE.TorusGeometry(w * 0.36, 0.025, sg(10), sg(40)), m);
  seat.rotation.x = Math.PI / 2;
  seat.scale.y = (d * 0.72) / w;
  seat.position.set(0, 0.415, 0.04);
  add(g, seat);
  const lid = lathe(g, [[0, 0.01], [w * 0.45, 0], [w * 0.47, 0.012], [0, 0.02]], 0, 0.43, 0.04, m, 40);
  lid.scale.z = (d * 0.72) / w;
  // caixa acoplada
  box(g, w * 0.92, 0.3, 0.16, 0, 0.36, -d / 2 + 0.08, m, 0.03);
  box(g, w * 0.96, 0.025, 0.18, 0, 0.66, -d / 2 + 0.08, m, 0.01);
  cyl(g, 0.02, 0.02, 0.008, 0, 0.685, -d / 2 + 0.08, mat('#d5d8dc', 'chrome'), 16);
  void h;
};

B.pia_banheiro = (g, { w, d, h, c1, c2 }) => {
  const body = mat(c2, 'wood');
  box(g, w, h - 0.22, d - 0.02, 0, 0.2, -0.01, body, 0.005);
  fronts(g, -w / 2, w / 2, 0.2, h - 0.04, d / 2 - 0.02, w > 0.7 ? 2 : 1, 1, body);
  bar(g, 0, h - 0.1, d / 2, Math.min(0.3, w * 0.4), false, mat('#c9ccd0', 'metal'));
  box(g, w, 0.025, d, 0, h - 0.025, 0, mat(c1, 'stone'), 0.006);
  // cuba de apoio
  const cm = mat('#ffffff', 'ceramic');
  const cuba = lathe(g, [[0, 0], [0.12, 0], [0.18, 0.04], [0.2, 0.12], [0.19, 0.125], [0.17, 0.05], [0.11, 0.015], [0, 0.015]], 0, h, 0.03, cm, 40);
  cuba.scale.z = 0.75;
  const ch = mat('#d5d8dc', 'chrome');
  cyl(g, 0.02, 0.022, 0.22, 0, h, -d / 2 + 0.06, ch, 16);
  rod(g, [0, h + 0.2, -d / 2 + 0.06], [0, h + 0.2, -d / 2 + 0.18], 0.01, ch, 8);
  // espelho com moldura
  box(g, w * 0.8, 0.7, 0.02, 0, h + 0.28, -d / 2 + 0.01, mat('#2b2b2b', 'metal'), 0.01);
  const mir = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8 - 0.03, 0.67), mat('#dfe9ee', 'chrome'));
  mir.position.set(0, h + 0.28 + 0.35, -d / 2 + 0.021);
  g.add(mir);
  // sabonete
  box(g, 0.08, 0.025, 0.05, w * 0.32, h, 0.0, mat('#e8d6b8', 'ceramic'), 0.01);
};

B.box = (g, { w, d, h, c1 }) => {
  const tray = mat('#f1f1f1', 'ceramic');
  box(g, w, 0.05, d, 0, 0, 0, tray, 0.01);
  box(g, w - 0.06, 0.004, d - 0.06, 0, 0.05, 0, mat('#e5e5e5', 'matte'));
  const gl = mat(c1, 'glass');
  const fr = mat('#c9ccd0', 'metal');
  const front = box(g, w - 0.02, h, 0.008, 0, 0.05, d / 2 - 0.01, gl);
  front.castShadow = false;
  box(g, w, 0.025, 0.03, 0, h + 0.05, d / 2 - 0.01, fr, 0.005);
  box(g, 0.02, h, 0.03, -w / 2 + 0.01, 0.05, d / 2 - 0.01, fr);
  box(g, 0.02, h, 0.03, w / 2 - 0.01, 0.05, d / 2 - 0.01, fr);
  bar(g, w * 0.15, 1.1, d / 2 - 0.005, 0.3, true, fr);
  // chuveiro de teto e registro
  const ch = mat('#d5d8dc', 'chrome');
  rod(g, [-w / 2 + 0.06, 2.1, -d / 2 + 0.02], [-w / 2 + 0.06, 2.1, -d / 2 + 0.25], 0.01, ch);
  lathe(g, [[0, 0], [0.1, 0], [0.1, 0.01], [0.015, 0.03]], -w / 2 + 0.06, 2.06, -d / 2 + 0.28, ch, 32);
  cyl(g, 0.03, 0.03, 0.02, -w / 2 + 0.06, 1.1, -d / 2 + 0.01, ch, 20).rotation.x = Math.PI / 2;
  // nicho com frascos
  cyl(g, 0.025, 0.025, 0.18, w / 2 - 0.12, 1.0, -d / 2 + 0.05, mat('#3f6b8e', 'gloss'), 12);
  cyl(g, 0.025, 0.025, 0.15, w / 2 - 0.06, 1.0, -d / 2 + 0.05, mat('#e7d5b8', 'gloss'), 12);
};

B.banheira = (g, { w, d, h, c1 }) => {
  const m = mat(c1, 'ceramic');
  const t = 0.06;
  box(g, w, 0.04, d, 0, 0, 0, m, 0.02);
  box(g, w, h, t, 0, 0, d / 2 - t / 2, m, 0.03);
  box(g, w, h, t, 0, 0, -d / 2 + t / 2, m, 0.03);
  box(g, t, h, d, -w / 2 + t / 2, 0, 0, m, 0.03);
  box(g, t, h, d, w / 2 - t / 2, 0, 0, m, 0.03);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * t, d - 2 * t), mat('#9fd0dc', 'glass'));
  water.rotation.x = -Math.PI / 2;
  water.position.y = h * 0.6;
  g.add(water);
  const ch = mat('#d5d8dc', 'chrome');
  tube(g, [[0, h, -d / 2 + 0.03], [0, h + 0.15, -d / 2 + 0.03], [0, h + 0.17, -d / 2 + 0.12], [0, h + 0.12, -d / 2 + 0.15]], 0.012, ch, 24, 8);
  // toalha dobrada
  box(g, 0.3, 0.05, 0.2, w / 2 - 0.15, h, -d / 2 + 0.2, mat('#d7e3e8', 'fabric'), 0.02);
};

B.tapete = (g, { w, d, c1, c2 }) => {
  const m = new THREE.MeshStandardMaterial({ color: c1, roughness: 1, map: rugTexture('geo') });
  // tapete fica 3 mm acima do piso (sem brigar com o piso e a sombra de contato)
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.02, d - 0.02), m);
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.013;
  top.receiveShadow = true;
  g.add(top);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(w, 0.01, d), mat(c2, 'fabric'));
  edge.position.y = 0.0075;
  edge.receiveShadow = true;
  g.add(edge);
};

B.tapete_redondo = (g, { w, c1 }) => {
  const r = w / 2;
  const t = lathe(g, [[0, 0.003], [r - 0.01, 0.003], [r, 0.008], [r - 0.01, 0.013], [0, 0.013]], 0, 0, 0, mat(c1, 'fabric'), 64);
  t.castShadow = false;
};

B.planta = (g, { w, h, c1, c2 }) => {
  const ph = h * 0.32, pr = w * 0.3;
  lathe(g, [[0, 0], [pr * 0.75, 0], [pr * 0.8, 0.02], [pr, ph * 0.9], [pr * 1.05, ph], [pr * 0.95, ph], [pr * 0.9, ph * 0.92], [0, ph * 0.92]], 0, 0, 0, mat(c2, 'ceramic'), 32);
  cyl(g, pr * 0.9, pr * 0.9, 0.01, 0, ph * 0.9, 0, mat('#3b2a1f', 'matte'), 24);
  const leaf = mat(c1, 'leaf');
  const leaf2 = mat(new THREE.Color(c1).offsetHSL(0.02, 0, 0.08).getStyle(), 'leaf');
  const st = mat(new THREE.Color(c1).offsetHSL(0, -0.1, -0.08).getStyle(), 'matte');
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996; // ângulo de ouro
    const t = (i + 1) / n;
    const len = (h - ph) * (0.45 + 0.55 * (1 - Math.abs(t - 0.55)));
    const out = w * 0.1 + w * 0.32 * t;
    const top = [Math.cos(a) * out, ph + len, Math.sin(a) * out];
    tube(g, [[0, ph * 0.9, 0], [top[0] * 0.3, ph + len * 0.6, top[2] * 0.3], top], 0.006, st, 10, 5);
    const lf = add(g, new THREE.Mesh(leafGeo(w * 0.45, w * 0.2), i % 2 ? leaf : leaf2));
    lf.position.set(...top);
    lf.rotation.order = 'YXZ';
    lf.rotation.set(-0.9 + t * 0.5, -a + Math.PI / 2, 0);
  }
};

B.luminaria = (g, { w, h, c1, c2 }) => {
  const m = mat(c2, 'metal');
  lathe(g, [[0, 0], [w * 0.4, 0], [w * 0.42, 0.01], [w * 0.38, 0.03], [0.02, 0.04], [0, 0.04]], 0, 0, 0, m, 40);
  cyl(g, 0.011, 0.011, h - 0.34, 0, 0.04, 0, m, 10);
  // cúpula de tecido aberta
  lathe(g, [[w / 2, 0], [w * 0.36, 0.32]], 0, h - 0.33, 0, mat(c1, 'shade'), 48);
  lathe(g, [[w / 2 + 0.003, -0.003], [w / 2 + 0.003, 0.006]], 0, h - 0.33, 0, m, 48);
  sphere(g, 0.045, 0, h - 0.2, 0, mat('#fff3d6', 'emissive'), 14, 10);
};

B.pendente = (g, { w, h, c1 }) => {
  // h = comprimento do fio; fica preso no teto (use "Altura do chão")
  cyl(g, 0.003, 0.003, h, 0, 0, 0, mat('#222', 'matte'), 6);
  cyl(g, 0.05, 0.05, 0.015, 0, h - 0.015, 0, mat('#222', 'metal'), 20);
  const r = w / 2;
  const m = mat(c1, 'metal').clone();
  m.side = THREE.DoubleSide;
  lathe(g, [[r, 0], [r * 0.98, 0.04], [r * 0.85, 0.1], [r * 0.55, 0.16], [0.03, 0.18], [0.02, 0.2]], 0, -0.06, 0, m, 48);
  sphere(g, 0.05, 0, 0.0, 0, mat('#fff3d6', 'emissive'), 14, 10);
};

B.quadro = (g, { w, h, c1, c2 }) => {
  box(g, w, h, 0.03, 0, 0, 0, mat(c2, 'wood'), 0.004);
  box(g, w - 0.04, h - 0.04, 0.006, 0, 0.02, 0.015, mat('#f3efe6', 'matte')); // passe-partout
  const art = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.16, h - 0.16), new THREE.MeshStandardMaterial({ color: c1, map: rugTexture('geo'), roughness: 0.8 }));
  art.position.set(0, h / 2, 0.0185);
  g.add(art);
};

B.espelho = (g, { w, h, c2 }) => {
  box(g, w, h, 0.025, 0, 0, 0, mat(c2, 'wood'), 0.01);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.05, h - 0.05), mat('#dfe9ee', 'chrome'));
  glass.position.set(0, h / 2, 0.0135);
  g.add(glass);
};

B.prateleira = (g, { w, d, h, c1, c2 }) => {
  box(g, w, h, d, 0, 0, 0, mat(c1, 'wood'), 0.004);
  lathe(g, [[0, 0], [0.04, 0], [0.06, 0.05], [0.04, 0.14], [0.02, 0.18], [0.025, 0.2], [0, 0.2]], -w / 2 + 0.15, h, 0, mat(c2, 'ceramic'), 24);
  for (let i = 0; i < 4; i++) book(g, -w * 0.05 + i * 0.035, h, 0, 0.03, 0.2 + (i % 3) * 0.02, d * 0.8, ['#2f4f6e', '#c9a85c', '#8e3b2e', '#e4dccb'][i]);
  // vaso com planta pendente
  lathe(g, [[0, 0], [0.05, 0], [0.06, 0.1], [0, 0.1]], w / 2 - 0.12, h, 0, mat('#e8e1d4', 'ceramic'), 20);
  const lf = mat('#4f7a3a', 'leaf');
  for (let i = 0; i < 6; i++) {
    const l = add(g, new THREE.Mesh(leafGeo(0.07, 0.03), lf), false);
    l.position.set(w / 2 - 0.12 + Math.cos(i) * 0.05, h + 0.1 - i * 0.04, Math.sin(i) * 0.05 + 0.04);
    l.rotation.set(-2.2 + (i % 2) * 0.4, i * 1.2, 0);
  }
};

B.ar_condicionado = (g, { w, d, h, c1 }) => {
  const m = mat(c1, 'gloss');
  box(g, w, h, d, 0, 0, 0, m, 0.04);
  for (let i = 0; i < 3; i++) box(g, w - 0.12, 0.008, 0.02, 0, 0.03 + i * 0.015, d / 2 - 0.03, mat('#d5d5d5', 'matte'));
  box(g, 0.05, 0.01, 0.002, w / 2 - 0.1, h * 0.6, d / 2, mat('#68b0ff', 'emissive'));
};

B.cortina = (g, { w, h, c1 }) => {
  const segs = Math.max(24, Math.round(w * 30));
  const geo = new THREE.PlaneGeometry(w, h, segs, 8);
  const p = geo.attributes.position;
  const folds = Math.max(4, Math.round(w / 0.12));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const amp = 0.035 * (1 + 0.25 * (0.5 - y / h));
    p.setZ(i, Math.sin(((x + w / 2) / w) * folds * Math.PI * 2) * amp);
  }
  geo.computeVertexNormals();
  const m = mat(c1, 'fabric').clone();
  m.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.y = h / 2;
  add(g, mesh);
  rod(g, [-w / 2 - 0.08, h + 0.03, 0], [w / 2 + 0.08, h + 0.03, 0], 0.012, mat('#333', 'metal'));
  for (const sx of [-1, 1]) sphere(g, 0.022, sx * (w / 2 + 0.09), h + 0.03, 0, mat('#333', 'metal'), 10, 8);
};

B.bicicleta = (g, { c1 }) => {
  const m = mat(c1, 'gloss');
  const tire = mat('#1a1a1a', 'matte');
  const sp = mat('#c9ccd0', 'chrome');
  const R = 0.33;
  const wheels = [-0.52, 0.52];
  for (const z of wheels) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(R, 0.022, sg(10), sg(40)), tire);
    t.rotation.y = Math.PI / 2;
    t.position.set(0, R + 0.02, z);
    add(g, t);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.025, 0.008, sg(6), sg(40)), sp);
    rim.rotation.y = Math.PI / 2;
    rim.position.set(0, R + 0.02, z);
    add(g, rim);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      rod(g, [0, R + 0.02, z], [0, R + 0.02 + Math.sin(a) * (R - 0.03), z + Math.cos(a) * (R - 0.03)], 0.0015, sp, 4);
    }
    cyl(g, 0.02, 0.02, 0.05, 0, R + 0.02, z, sp, 10).rotation.z = Math.PI / 2;
  }
  const hub = [0, R + 0.02, 0.52], bb = [0, 0.3, 0.02], seat = [0, 0.78, 0.12], head = [0, 0.8, -0.4], rear = [0, R + 0.02, 0.52], front = [0, R + 0.02, -0.52];
  rod(g, bb, seat, 0.016, m);
  rod(g, bb, head, 0.018, m);
  rod(g, [0, 0.74, 0.1], head, 0.016, m);
  rod(g, bb, rear, 0.011, m);
  rod(g, seat, hub, 0.01, m);
  rod(g, head, front, 0.014, m);
  rod(g, head, [0, 0.95, -0.38], 0.013, sp);
  rod(g, [-0.24, 0.96, -0.36], [0.24, 0.96, -0.36], 0.011, sp);
  for (const sx of [-1, 1]) cyl(g, 0.016, 0.016, 0.1, sx * 0.2, 0.96, -0.36, tire, 10).rotation.z = Math.PI / 2;
  rod(g, seat, [0, 0.86, 0.14], 0.011, sp);
  const sd = box(g, 0.11, 0.04, 0.24, 0, 0.86, 0.12, mat('#1a1a1a', 'leather'), 0.018);
  sd.scale.x = 1;
  // pedivela
  cyl(g, 0.07, 0.07, 0.01, 0.04, 0.3, 0.02, sp, 24).rotation.z = Math.PI / 2;
  rod(g, [0.05, 0.3, 0.02], [0.05, 0.14, 0.06], 0.008, sp);
  rod(g, [-0.05, 0.3, 0.02], [-0.05, 0.46, -0.02], 0.008, sp);
  box(g, 0.08, 0.015, 0.05, 0.08, 0.13, 0.06, tire);
  box(g, 0.08, 0.015, 0.05, -0.08, 0.45, -0.02, tire);
};

// ---------- CATÁLOGO ----------
// dims padrão em metros
export const CATALOG = [
  // Quarto
  { type: 'cama_casal', label: 'Cama casal', cat: 'Quarto', icon: '🛏️', w: 1.6, d: 2.0, h: 1.05, c1: '#2f4f7f', c2: '#a88d74' },
  { type: 'cama_solteiro', label: 'Cama solteiro', cat: 'Quarto', icon: '🛏️', w: 0.9, d: 1.95, h: 0.95, c1: '#9fc3c7', c2: '#8b7d6b' },
  { type: 'berco', label: 'Berço', cat: 'Quarto', icon: '👶', w: 0.7, d: 1.3, h: 0.95, c1: '#f2ede4' },
  { type: 'criado', label: 'Criado-mudo', cat: 'Quarto', icon: '🗄️', w: 0.45, d: 0.4, h: 0.55, c1: '#c89f73', c2: '#4b3b2f' },
  { type: 'guarda_roupa', label: 'Guarda-roupa', cat: 'Quarto', icon: '🚪', w: 1.8, d: 0.55, h: 2.3, c1: '#d8c3a5', c2: '#6c5a49' },
  { type: 'comoda', label: 'Cômoda', cat: 'Quarto', icon: '🗃️', w: 1.0, d: 0.45, h: 0.85, c1: '#c89f73', c2: '#4b3b2f' },
  { type: 'escrivaninha', label: 'Escrivaninha', cat: 'Quarto', icon: '💻', w: 1.2, d: 0.55, h: 0.75, c1: '#c89f73', c2: '#2b2b2b' },
  { type: 'cadeira_escritorio', label: 'Cadeira escritório', cat: 'Quarto', icon: '🪑', w: 0.55, d: 0.55, h: 1.0, c1: '#3a3f47', c2: '#222222' },
  { type: 'estante', label: 'Estante', cat: 'Quarto', icon: '📚', w: 0.9, d: 0.35, h: 1.8, c1: '#c89f73', c2: '#8a5a44' },
  // Sala
  { type: 'sofa', label: 'Sofá', cat: 'Sala', icon: '🛋️', w: 2.0, d: 0.9, h: 0.85, c1: '#e7e0d3', c2: '#6b4a32' },
  { type: 'sofa_l', label: 'Sofá em L', cat: 'Sala', icon: '🛋️', w: 2.4, d: 1.6, h: 0.85, c1: '#bfb5a6', c2: '#c4622d' },
  { type: 'poltrona', label: 'Poltrona', cat: 'Sala', icon: '💺', w: 0.75, d: 0.8, h: 0.85, c1: '#c4622d', c2: '#6b4a32' },
  { type: 'puff', label: 'Puff', cat: 'Sala', icon: '⚪', w: 0.5, d: 0.5, h: 0.42, c1: '#d8b25c' },
  { type: 'mesa_centro', label: 'Mesa de centro', cat: 'Sala', icon: '⭕', w: 0.6, d: 0.6, h: 0.45, c1: '#8a5a3c', c2: '#5c3b28' },
  { type: 'rack', label: 'Rack', cat: 'Sala', icon: '📺', w: 1.8, d: 0.4, h: 0.5, c1: '#a0704b', c2: '#222222' },
  { type: 'tv', label: 'TV 55"', cat: 'Sala', icon: '📺', w: 1.23, d: 0.06, h: 0.72, c1: '#1a1a1a', elev: 1.0 },
  { type: 'tapete', label: 'Tapete', cat: 'Sala', icon: '🟫', w: 2.0, d: 1.5, h: 0.012, c1: '#d9c7a8', c2: '#7a5a3a' },
  { type: 'tapete_redondo', label: 'Tapete redondo', cat: 'Sala', icon: '🟤', w: 1.4, d: 1.4, h: 0.012, c1: '#8c8f93' },
  { type: 'estante', label: 'Estante', cat: 'Sala', icon: '📚', w: 1.2, d: 0.35, h: 2.0, c1: '#a0704b', c2: '#c4622d' },
  // Jantar
  { type: 'mesa_jantar', label: 'Mesa de jantar', cat: 'Jantar', icon: '🍽️', w: 1.6, d: 0.9, h: 0.76, c1: '#b07d52', c2: '#8a5d3b' },
  { type: 'mesa_redonda', label: 'Mesa redonda', cat: 'Jantar', icon: '⭕', w: 0.7, d: 0.7, h: 0.75, c1: '#c89f73', c2: '#6b4a32' },
  { type: 'cadeira', label: 'Cadeira', cat: 'Jantar', icon: '🪑', w: 0.45, d: 0.5, h: 0.85, c1: '#eee6d8', c2: '#a8774d' },
  { type: 'banqueta', label: 'Banqueta', cat: 'Jantar', icon: '🪑', w: 0.38, d: 0.38, h: 0.65, c1: '#7a4b35', c2: '#b88a5a' },
  // Cozinha
  { type: 'geladeira', label: 'Geladeira', cat: 'Cozinha', icon: '🧊', w: 0.7, d: 0.7, h: 1.85, c1: '#b9bec4' },
  { type: 'fogao', label: 'Fogão', cat: 'Cozinha', icon: '🔥', w: 0.6, d: 0.6, h: 0.88, c1: '#c9ccd0' },
  { type: 'bancada_pia', label: 'Bancada c/ pia', cat: 'Cozinha', icon: '🚰', w: 1.2, d: 0.6, h: 0.94, c1: '#6f7259', c2: '#e8e4dc' },
  { type: 'bancada', label: 'Bancada / armário', cat: 'Cozinha', icon: '🗄️', w: 0.8, d: 0.6, h: 0.94, c1: '#6f7259', c2: '#e8e4dc' },
  { type: 'armario_aereo', label: 'Armário aéreo', cat: 'Cozinha', icon: '🗄️', w: 1.2, d: 0.35, h: 0.7, c1: '#9a6a45', c2: '#5a3d28', elev: 1.5 },
  { type: 'micro_ondas', label: 'Micro-ondas', cat: 'Cozinha', icon: '📦', w: 0.5, d: 0.38, h: 0.3, c1: '#2b2b2b', elev: 0.94 },
  // Serviço
  { type: 'maquina_lavar', label: 'Máquina de lavar', cat: 'Serviço', icon: '🧺', w: 0.6, d: 0.62, h: 0.85, c1: '#3a3d42' },
  { type: 'tanque', label: 'Tanque', cat: 'Serviço', icon: '🪣', w: 0.55, d: 0.48, h: 0.85, c1: '#f2f2f2' },
  // Banheiro
  { type: 'vaso', label: 'Vaso sanitário', cat: 'Banheiro', icon: '🚽', w: 0.38, d: 0.65, h: 0.78, c1: '#fafafa' },
  { type: 'pia_banheiro', label: 'Pia c/ gabinete', cat: 'Banheiro', icon: '🚰', w: 0.6, d: 0.45, h: 0.82, c1: '#f5f5f5', c2: '#b08a64' },
  { type: 'box', label: 'Box chuveiro', cat: 'Banheiro', icon: '🚿', w: 0.9, d: 0.9, h: 1.9, c1: '#cfe6ea' },
  { type: 'banheira', label: 'Banheira', cat: 'Banheiro', icon: '🛁', w: 0.75, d: 1.6, h: 0.55, c1: '#fafafa' },
  // Decoração
  { type: 'planta', label: 'Planta', cat: 'Decoração', icon: '🪴', w: 0.5, d: 0.5, h: 1.1, c1: '#4f7a3a', c2: '#d9cbb3' },
  { type: 'luminaria', label: 'Luminária de piso', cat: 'Decoração', icon: '💡', w: 0.4, d: 0.4, h: 1.6, c1: '#fff1d0', c2: '#2b2b2b' },
  { type: 'pendente', label: 'Pendente', cat: 'Decoração', icon: '💡', w: 0.45, d: 0.45, h: 0.9, c1: '#c08a4e', elev: 1.6 },
  { type: 'quadro', label: 'Quadro', cat: 'Decoração', icon: '🖼️', w: 0.8, d: 0.03, h: 1.0, c1: '#d7b49a', c2: '#5a3d28', elev: 1.2 },
  { type: 'espelho', label: 'Espelho', cat: 'Decoração', icon: '🪞', w: 0.6, d: 0.03, h: 1.6, c2: '#b8895d', elev: 0.3 },
  { type: 'prateleira', label: 'Prateleira', cat: 'Decoração', icon: '➖', w: 1.0, d: 0.25, h: 0.03, c1: '#a0704b', c2: '#c4622d', elev: 1.5 },
  { type: 'cortina', label: 'Cortina', cat: 'Decoração', icon: '🪟', w: 1.6, d: 0.1, h: 2.4, c1: '#e8dcc8' },
  { type: 'ar_condicionado', label: 'Ar-condicionado', cat: 'Decoração', icon: '❄️', w: 0.85, d: 0.22, h: 0.3, c1: '#f7f7f7', elev: 2.1 },
  { type: 'bicicleta', label: 'Bicicleta', cat: 'Decoração', icon: '🚲', w: 0.6, d: 1.7, h: 1.0, c1: '#e0662a' },
].filter((c) => !c.hidden);

export const CATALOG_BY_TYPE = Object.fromEntries(CATALOG.map((c) => [c.type, c]));

export function buildItem(item) {
  const def = CATALOG_BY_TYPE[item.type];
  const p = {
    w: item.w ?? def.w,
    d: item.d ?? def.d,
    h: item.h ?? def.h,
    c1: item.c1 ?? def.c1 ?? '#cccccc',
    c2: item.c2 ?? def.c2 ?? '#555555',
  };
  const g = new THREE.Group();
  const inner = new THREE.Group();
  (B[item.type] || B.criado)(inner, p);
  mergeByMaterial(inner);
  g.add(inner);
  g.userData = { kind: 'item', id: item.id, dims: p };
  g.position.set(item.x, item.elev ?? def.elev ?? 0, item.z);
  g.rotation.y = THREE.MathUtils.degToRad(item.rot || 0);
  g.traverse((o) => {
    if (o.isMesh) o.userData.owner = g;
  });
  return g;
}

// Junta as peças de um móvel que usam o mesmo material numa malha só.
// Menos "draw calls" = muito mais FPS (de ~650 para ~150 no apê inteiro).
const _inv = new THREE.Matrix4();
const _rel = new THREE.Matrix4();
function mergeByMaterial(root) {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const groups = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.userData.keep) return;
    if (o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length) return;
    _rel.multiplyMatrices(_inv, o.matrixWorld);
    if (_rel.determinant() < 0) return; // espelhado: inverteria as faces
    const k = o.material.uuid + (o.castShadow ? '|c' : '|-') + (o.receiveShadow ? 'r' : '-');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ o, m: _rel.clone() });
  });
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const mtl = list[0].o.material;
    const geos = [];
    for (const { o, m } of list) {
      let g = o.geometry.clone();
      for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a);
      if (!g.attributes.normal) g.computeVertexNormals();
      const n = g.attributes.position.count;
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
      if (mtl.vertexColors) {
        if (!g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      } else if (g.attributes.color) g.deleteAttribute('color');
      if (g.attributes.color && g.attributes.color.itemSize !== 3) g.deleteAttribute('color');
      if (!g.index) {
        const idx = new Uint32Array(n);
        for (let i = 0; i < n; i++) idx[i] = i;
        g.setIndex(new THREE.BufferAttribute(idx, 1));
      }
      g.clearGroups();
      g.applyMatrix4(m);
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    for (const { o } of list) {
      o.parent.remove(o);
      o.geometry.dispose();
    }
    const mesh = new THREE.Mesh(merged, mtl);
    mesh.castShadow = list[0].o.castShadow;
    mesh.receiveShadow = list[0].o.receiveShadow;
    root.add(mesh);
  }
}
