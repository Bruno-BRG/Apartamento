import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fabricTexture, woodTexture, rugTexture } from './textures.js';

// Todos os móveis são feitos com formas simples (caixas, cilindros).
// Origem: centro da base, no chão. Frente do móvel = +Z.

const matCache = new Map();
export function mat(color, kind = 'plain') {
  const key = color + '|' + kind;
  if (matCache.has(key)) return matCache.get(key);
  let m;
  const c = new THREE.Color(color);
  switch (kind) {
    case 'fabric':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, map: fabricTexture() });
      break;
    case 'wood':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, map: woodTexture() });
      break;
    case 'metal':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.8 });
      break;
    case 'gloss':
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.15, metalness: 0.05 });
      break;
    case 'glass':
      m = new THREE.MeshPhysicalMaterial({
        color: c, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.25, depthWrite: false,
      });
      break;
    case 'emissive':
      m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9 });
      break;
    case 'screen':
      m = new THREE.MeshStandardMaterial({ color: '#0d0f12', roughness: 0.2, metalness: 0.4 });
      break;
    default:
      m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
  }
  matCache.set(key, m);
  return m;
}

function add(g, mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
// caixa com base em y
function box(g, w, h, d, x, y, z, material, r = 0) {
  const geo = r > 0 ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y + h / 2, z);
  return add(g, mesh);
}
function cyl(g, rt, rb, h, x, y, z, material, seg = 24) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  mesh.position.set(x, y + h / 2, z);
  return add(g, mesh);
}
function sphere(g, r, x, y, z, material) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), material);
  mesh.position.set(x, y, z);
  return add(g, mesh);
}
function legs4(g, w, d, h, t, material, inset = 0.04) {
  const xs = w / 2 - inset - t / 2, zs = d / 2 - inset - t / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, t, h, t, sx * xs, 0, sz * zs, material);
}
function pillows(g, w, y, z, n, color, size = 0.5) {
  const pw = Math.min(size + 0.15, (w - 0.1) / n - 0.04);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (w / n) * (i + 0.5);
    const p = box(g, pw, 0.14, 0.38, x, y, z, mat(color, 'fabric'), 0.06);
    p.rotation.x = -0.25;
  }
}

// ---------- CONSTRUTORES ----------
const B = {};

B.cama_casal = B.cama_solteiro = (g, { w, d, h, c1, c2 }) => {
  const frame = mat(c2, 'wood');
  box(g, w, 0.3, d, 0, 0, 0, frame, 0.02);
  box(g, w - 0.04, 0.24, d - 0.06, 0, 0.3, 0.02, mat('#f4f1ea', 'fabric'), 0.05); // colchão
  box(g, w + 0.04, h, 0.08, 0, 0, -d / 2 - 0.02, mat(c2, 'fabric'), 0.03); // cabeceira
  box(g, w + 0.02, 0.06, d * 0.55, 0, 0.53, d * 0.2, mat(c1, 'fabric'), 0.03); // edredom
  box(g, w + 0.03, 0.03, 0.35, 0, 0.56, d * 0.38, mat(c1, 'fabric'), 0.015); // peseira
  pillows(g, w, 0.55, -d / 2 + 0.28, w > 1.2 ? 2 : 1, '#ffffff');
};

B.berco = (g, { w, d, h, c1 }) => {
  const m = mat(c1, 'wood');
  box(g, w, 0.12, d, 0, 0.3, 0, m);
  box(g, w - 0.06, 0.1, d - 0.06, 0, 0.42, 0, mat('#ffffff', 'fabric'), 0.03);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.05, h, 0.05, sx * (w / 2 - 0.025), 0, sz * (d / 2 - 0.025), m);
  for (const sz of [-1, 1]) for (let i = 0; i < 9; i++) box(g, 0.02, h - 0.45, 0.02, -w / 2 + 0.08 + i * ((w - 0.16) / 8), 0.42, sz * (d / 2 - 0.025), m);
  for (const sz of [-1, 1]) box(g, w, 0.04, 0.05, 0, h - 0.04, sz * (d / 2 - 0.025), m);
};

B.criado = (g, { w, d, h, c1, c2 }) => {
  box(g, w, h - 0.1, d, 0, 0.1, 0, mat(c1, 'wood'), 0.015);
  legs4(g, w, d, 0.1, 0.03, mat(c2));
  box(g, w - 0.04, 0.005, 0.01, 0, h * 0.55, d / 2, mat(c2));
  cyl(g, 0.07, 0.09, 0.2, -w * 0.15, h, -0.02, mat('#e9dcc2'));
  cyl(g, 0.13, 0.16, 0.18, -w * 0.15, h + 0.2, -0.02, mat('#fff5df', 'emissive'));
};

B.guarda_roupa = (g, { w, d, h, c1, c2 }) => {
  box(g, w, h, d, 0, 0, 0, mat(c1, 'wood'), 0.01);
  const n = Math.max(2, Math.round(w / 0.5));
  for (let i = 1; i < n; i++) box(g, 0.008, h - 0.04, 0.005, -w / 2 + (w / n) * i, 0.02, d / 2 + 0.001, mat(c2));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (w / n) * (i + (i % 2 ? 0.12 : 0.88));
    box(g, 0.015, 0.3, 0.02, x, h * 0.45, d / 2 + 0.01, mat(c2, 'metal'));
  }
};

B.comoda = (g, { w, d, h, c1, c2 }) => {
  box(g, w, h - 0.08, d, 0, 0.08, 0, mat(c1, 'wood'), 0.01);
  legs4(g, w, d, 0.08, 0.04, mat(c2));
  const n = 4;
  for (let i = 1; i < n; i++) box(g, w - 0.04, 0.006, 0.005, 0, 0.08 + ((h - 0.08) / n) * i, d / 2 + 0.001, mat(c2));
  for (let i = 0; i < n; i++) box(g, 0.2, 0.02, 0.02, 0, 0.08 + ((h - 0.08) / n) * (i + 0.5), d / 2 + 0.01, mat(c2, 'metal'));
};

B.escrivaninha = (g, { w, d, h, c1, c2 }) => {
  box(g, w, 0.03, d, 0, h - 0.03, 0, mat(c1, 'wood'));
  legs4(g, w, d, h - 0.03, 0.03, mat(c2, 'metal'), 0.02);
  box(g, 0.4, 0.02, 0.28, w * 0.1, h, -0.02, mat('#2a2d31', 'metal'));
  box(g, 0.4, 0.25, 0.01, w * 0.1, h + 0.02, -0.15, mat('#2a2d31', 'screen')).rotation.x = -0.3;
};

B.estante = (g, { w, d, h, c1, c2 }) => {
  const m = mat(c1, 'wood');
  const t = 0.025;
  box(g, t, h, d, -w / 2 + t / 2, 0, 0, m);
  box(g, t, h, d, w / 2 - t / 2, 0, 0, m);
  box(g, w, t, d, 0, h - t, 0, m);
  box(g, w, 0.008, d, 0, 0, -d / 2 + 0.004, m);
  const n = Math.max(2, Math.round(h / 0.38));
  const cols = ['#c0533b', '#2f5d7c', '#d7b56d', '#3f6b4e', '#6e4f7a', c2];
  for (let i = 0; i < n; i++) {
    const y = (h / n) * i;
    box(g, w - 2 * t, t, d, 0, y, 0, m);
    let x = -w / 2 + t + 0.02;
    let k = i * 3;
    while (x < w / 2 - 0.15 && i > 0) {
      const bw = 0.03 + ((k * 7) % 5) * 0.008;
      const bh = 0.2 + ((k * 13) % 7) * 0.015;
      box(g, bw, bh, d * 0.7, x + bw / 2, y + t, 0, mat(cols[k % cols.length]));
      x += bw + 0.004;
      k++;
      if (k % 9 === 0) x += 0.12;
    }
  }
};

B.sofa = (g, { w, d, h, c1, c2 }) => {
  const f = mat(c1, 'fabric');
  legs4(g, w, d, 0.08, 0.04, mat(c2, 'wood'), 0.06);
  box(g, w, 0.25, d, 0, 0.08, 0, f, 0.05);
  box(g, w - 0.04, h - 0.1, 0.2, 0, 0.08, -d / 2 + 0.1, f, 0.08);
  box(g, 0.16, 0.35, d, -w / 2 + 0.08, 0.08, 0, f, 0.07);
  box(g, 0.16, 0.35, d, w / 2 - 0.08, 0.08, 0, f, 0.07);
  const n = Math.max(1, Math.round((w - 0.32) / 0.7));
  const cw = (w - 0.32) / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.16 + cw * (i + 0.5);
    box(g, cw - 0.02, 0.14, d - 0.26, x, 0.33, 0.06, f, 0.06);
    const b = box(g, cw - 0.06, 0.38, 0.15, x, 0.42, -d / 2 + 0.26, f, 0.07);
    b.rotation.x = -0.15;
  }
  box(g, 0.4, 0.4, 0.12, -w / 2 + 0.4, 0.45, -d / 2 + 0.38, mat(c2, 'fabric'), 0.05).rotation.z = 0.2;
};

B.sofa_l = (g, { w, d, h, c1, c2 }) => {
  const f = mat(c1, 'fabric');
  const sd = 0.9;
  box(g, w, 0.33, sd, 0, 0, -d / 2 + sd / 2, f, 0.05);
  box(g, sd, 0.33, d - sd, w / 2 - sd / 2, 0, sd / 2, f, 0.05);
  box(g, w, h - 0.05, 0.2, 0, 0, -d / 2 + 0.1, f, 0.08);
  box(g, 0.16, 0.55, sd, -w / 2 + 0.08, 0, -d / 2 + sd / 2, f, 0.07);
  for (let i = 0; i < 3; i++) box(g, (w - 0.2) / 3 - 0.03, 0.13, sd - 0.25, -w / 2 + 0.16 + ((w - 0.2) / 3) * (i + 0.5), 0.33, -d / 2 + sd / 2 + 0.08, f, 0.06);
  box(g, sd - 0.06, 0.13, d - sd - 0.05, w / 2 - sd / 2, 0.33, sd / 2, f, 0.06);
  box(g, 0.4, 0.4, 0.12, -w / 2 + 0.45, 0.45, -d / 2 + 0.3, mat(c2, 'fabric'), 0.05).rotation.z = 0.2;
};

B.poltrona = (g, { w, d, h, c1, c2 }) => {
  const f = mat(c1, 'fabric');
  legs4(g, w, d, 0.15, 0.035, mat(c2, 'wood'), 0.05);
  box(g, w, 0.18, d, 0, 0.15, 0, f, 0.05);
  box(g, w, h - 0.15, 0.16, 0, 0.15, -d / 2 + 0.08, f, 0.07).rotation.x = -0.1;
  box(g, 0.12, 0.25, d - 0.1, -w / 2 + 0.06, 0.33, 0.05, f, 0.05);
  box(g, 0.12, 0.25, d - 0.1, w / 2 - 0.06, 0.33, 0.05, f, 0.05);
};

B.puff = (g, { w, h, c1 }) => {
  cyl(g, w / 2, w / 2, h, 0, 0, 0, mat(c1, 'fabric'), 28);
};

B.mesa_centro = (g, { w, h, c1, c2 }) => {
  cyl(g, w / 2, w / 2, 0.035, 0, h - 0.035, 0, mat(c1, 'wood'), 40);
  cyl(g, 0.03, 0.05, h - 0.035, 0, 0, 0, mat(c2, 'wood'));
  cyl(g, w * 0.3, w * 0.3, 0.02, 0, 0, 0, mat(c2, 'wood'));
  sphere(g, 0.06, 0.05, h + 0.05, 0.02, mat('#d8c8b0'));
};

B.rack = (g, { w, d, h, c1, c2 }) => {
  box(g, w, h - 0.12, d, 0, 0.12, 0, mat(c1, 'wood'), 0.01);
  legs4(g, w, d, 0.12, 0.03, mat(c2, 'metal'), 0.05);
  const n = 3;
  for (let i = 1; i < n; i++) box(g, 0.006, h - 0.16, 0.005, -w / 2 + (w / n) * i, 0.14, d / 2 + 0.001, mat(c2));
  for (let i = 0; i < 8; i++) box(g, 0.012, h - 0.18, 0.012, -w / 2 + 0.1 + i * 0.05, 0.15, d / 2 + 0.006, mat(c1, 'wood'));
};

B.tv = (g, { w, h, c1 }) => {
  box(g, w, h, 0.05, 0, 0, 0, mat(c1, 'metal'), 0.01);
  const s = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.03, h - 0.03), mat('#0d0f12', 'screen'));
  s.position.set(0, h / 2, 0.026);
  g.add(s);
};

B.mesa_jantar = (g, { w, d, h, c1, c2 }) => {
  box(g, w, 0.04, d, 0, h - 0.04, 0, mat(c1, 'wood'), 0.01);
  legs4(g, w, d, h - 0.04, 0.055, mat(c2, 'wood'), 0.08);
  cyl(g, 0.07, 0.05, 0.16, 0, h, 0, mat('#e6dccb'));
  sphere(g, 0.08, 0, h + 0.22, 0, mat('#6f8f53', 'fabric'));
};

B.mesa_redonda = (g, { w, h, c1, c2 }) => {
  cyl(g, w / 2, w / 2, 0.03, 0, h - 0.03, 0, mat(c1, 'wood'), 40);
  cyl(g, 0.03, 0.03, h - 0.03, 0, 0, 0, mat(c2, 'wood'));
  cyl(g, 0.22, 0.25, 0.03, 0, 0, 0, mat(c2, 'wood'));
};

B.cadeira = (g, { w, d, h, c1, c2 }) => {
  const legs = mat(c2, 'wood');
  legs4(g, w, d, 0.45, 0.03, legs, 0.03);
  box(g, w, 0.05, d, 0, 0.45, 0, mat(c1, 'fabric'), 0.02);
  box(g, w - 0.04, h - 0.55, 0.04, 0, 0.55, -d / 2 + 0.03, mat(c1, 'fabric'), 0.02);
  box(g, 0.03, 0.1, 0.03, -w / 2 + 0.05, 0.47, -d / 2 + 0.03, legs);
  box(g, 0.03, 0.1, 0.03, w / 2 - 0.05, 0.47, -d / 2 + 0.03, legs);
};

B.banqueta = (g, { w, h, c1, c2 }) => {
  cyl(g, w / 2, w / 2, 0.05, 0, h - 0.05, 0, mat(c1, 'fabric'));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const l = box(g, 0.03, h - 0.05, 0.03, Math.cos(a) * w * 0.32, 0, Math.sin(a) * w * 0.32, mat(c2, 'wood'));
    l.rotation.set(Math.sin(a) * 0.1, 0, -Math.cos(a) * 0.1);
  }
};

B.cadeira_escritorio = (g, { w, h, c1, c2 }) => {
  const m = mat(c2, 'metal');
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = box(g, 0.3, 0.03, 0.04, Math.cos(a) * 0.15, 0.04, Math.sin(a) * 0.15, m);
    leg.rotation.y = -a;
  }
  cyl(g, 0.025, 0.025, 0.38, 0, 0.05, 0, m);
  box(g, w, 0.08, w, 0, 0.43, 0, mat(c1, 'fabric'), 0.03);
  box(g, w - 0.05, h - 0.55, 0.06, 0, 0.55, -w / 2 + 0.04, mat(c1, 'fabric'), 0.03).rotation.x = -0.1;
};

B.geladeira = (g, { w, d, h, c1 }) => {
  box(g, w, h, d, 0, 0, 0, mat(c1, 'metal'), 0.02);
  box(g, w - 0.02, 0.006, 0.01, 0, h * 0.62, d / 2 + 0.002, mat('#555'));
  box(g, 0.025, 0.4, 0.03, -w / 2 + 0.06, h * 0.68, d / 2 + 0.015, mat('#888', 'metal'));
  box(g, 0.025, 0.6, 0.03, -w / 2 + 0.06, h * 0.2, d / 2 + 0.015, mat('#888', 'metal'));
};

function countertop(g, w, d, c1, c2) {
  box(g, w, 0.82, d - 0.02, 0, 0.08, -0.01, mat(c1, 'wood'), 0.005);
  box(g, w - 0.04, 0.08, d - 0.08, 0, 0, -0.04, mat('#2a2a2a'));
  box(g, w, 0.04, d, 0, 0.9, 0, mat(c2, 'gloss'));
  const n = Math.max(1, Math.round(w / 0.45));
  for (let i = 1; i < n; i++) box(g, 0.006, 0.76, 0.005, -w / 2 + (w / n) * i, 0.11, d / 2 - 0.01, mat('#333'));
  for (let i = 0; i < n; i++) box(g, 0.14, 0.015, 0.02, -w / 2 + (w / n) * (i + 0.5), 0.84, d / 2, mat('#999', 'metal'));
}

B.bancada = (g, { w, d, c1, c2 }) => countertop(g, w, d, c1, c2);

B.bancada_pia = (g, { w, d, c1, c2 }) => {
  countertop(g, w, d, c1, c2);
  box(g, 0.5, 0.02, 0.38, 0, 0.935, 0.02, mat('#c9ccd0', 'metal'));
  const t = cyl(g, 0.015, 0.015, 0.3, 0, 0.94, -d / 2 + 0.08, mat('#c9ccd0', 'metal'));
  const bico = box(g, 0.02, 0.02, 0.18, 0, 1.22, -d / 2 + 0.16, mat('#c9ccd0', 'metal'));
  void t; void bico;
};

B.fogao = (g, { w, d, h, c1 }) => {
  box(g, w, h, d, 0, 0, 0, mat(c1, 'metal'), 0.01);
  box(g, w - 0.02, 0.01, d - 0.04, 0, h, 0, mat('#121212', 'gloss'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.06, 0.07, 0.025, sx * w * 0.22, h, sz * d * 0.2, mat('#2b2b2b', 'metal'));
  box(g, w - 0.08, h * 0.45, 0.01, 0, h * 0.2, d / 2 + 0.001, mat('#111', 'glass'));
  box(g, w - 0.1, 0.02, 0.03, 0, h * 0.72, d / 2 + 0.02, mat('#aaa', 'metal'));
};

B.armario_aereo = (g, { w, d, h, c1, c2 }) => {
  box(g, w, h, d, 0, 0, 0, mat(c1, 'wood'), 0.008);
  const n = Math.max(1, Math.round(w / 0.45));
  for (let i = 1; i < n; i++) box(g, 0.006, h - 0.02, 0.005, -w / 2 + (w / n) * i, 0.01, d / 2 + 0.001, mat(c2));
  for (let i = 0; i < n; i++) box(g, 0.12, 0.015, 0.02, -w / 2 + (w / n) * (i + 0.5), 0.03, d / 2 + 0.01, mat('#999', 'metal'));
};

B.micro_ondas = (g, { w, d, h, c1 }) => {
  box(g, w, h, d, 0, 0, 0, mat(c1, 'metal'), 0.01);
  box(g, w * 0.65, h * 0.75, 0.01, -w * 0.12, h * 0.12, d / 2 + 0.001, mat('#111', 'gloss'));
};

B.maquina_lavar = (g, { w, d, h, c1 }) => {
  box(g, w, h, d, 0, 0, 0, mat(c1, 'gloss'), 0.02);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.03, 12, 32), mat('#9aa0a6', 'metal'));
  ring.position.set(0, h * 0.45, d / 2 + 0.01);
  add(g, ring);
  const door = new THREE.Mesh(new THREE.CircleGeometry(0.16, 32), mat('#223', 'glass'));
  door.position.set(0, h * 0.45, d / 2 + 0.012);
  g.add(door);
  box(g, w - 0.06, 0.08, 0.01, 0, h - 0.12, d / 2 + 0.001, mat('#333'));
};

B.tanque = (g, { w, d, h, c1 }) => {
  const m = mat(c1, 'gloss');
  box(g, w, 0.28, d, 0, h - 0.28, 0, m, 0.03);
  box(g, w - 0.08, 0.02, d - 0.1, 0, h - 0.015, 0.02, mat('#d9dde0'));
  cyl(g, 0.08, 0.1, h - 0.28, 0, 0, -0.05, m);
  cyl(g, 0.012, 0.012, 0.18, 0, h, -d / 2 + 0.05, mat('#c9ccd0', 'metal'));
};

B.vaso = (g, { w, d, h, c1 }) => {
  const m = mat(c1, 'gloss');
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w * 0.35, 0.4, 24), m);
  bowl.scale.z = (d * 0.75) / w;
  bowl.position.set(0, 0.2, 0.05);
  add(g, bowl);
  box(g, w * 0.95, 0.03, d * 0.7, 0, 0.4, 0.06, m, 0.01);
  box(g, w * 0.9, h - 0.4, 0.17, 0, 0.4, -d / 2 + 0.085, m, 0.02);
};

B.pia_banheiro = (g, { w, d, h, c1, c2 }) => {
  box(g, w, h - 0.2, d - 0.02, 0, 0.2, -0.01, mat(c2, 'wood'), 0.01);
  box(g, w, 0.04, d, 0, h - 0.04, 0, mat(c1, 'gloss'), 0.01);
  const cuba = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.12, 24), mat('#ffffff', 'gloss'));
  cuba.scale.z = 0.8;
  cuba.position.set(0, h + 0.06, 0.02);
  add(g, cuba);
  cyl(g, 0.012, 0.012, 0.2, 0, h, -d / 2 + 0.05, mat('#c9ccd0', 'metal'));
  box(g, w * 0.8, 0.6, 0.02, 0, h + 0.3, -d / 2 + 0.01, mat('#cfe3ea', 'gloss'));
};

B.box = (g, { w, d, h, c1 }) => {
  box(g, w, 0.05, d, 0, 0, 0, mat('#f1f1f1', 'gloss'));
  const gl = mat(c1, 'glass');
  const front = box(g, w * 0.98, h, 0.012, 0, 0.05, d / 2 - 0.01, gl);
  front.castShadow = false;
  box(g, w * 0.98, 0.025, 0.03, 0, h + 0.05, d / 2 - 0.01, mat('#bbb', 'metal'));
  cyl(g, 0.012, 0.012, 1.9, -w / 2 + 0.08, 0.05, -d / 2 + 0.05, mat('#c9ccd0', 'metal'));
  cyl(g, 0.1, 0.1, 0.02, -w / 2 + 0.08, 1.95, -d / 2 + 0.12, mat('#c9ccd0', 'metal'));
};

B.banheira = (g, { w, d, h, c1 }) => {
  box(g, w, h, d, 0, 0, 0, mat(c1, 'gloss'), 0.06);
  box(g, w - 0.14, 0.02, d - 0.14, 0, h - 0.06, 0, mat('#bfe0ea', 'gloss'));
};

B.tapete = (g, { w, d, c1, c2 }) => {
  const m = new THREE.MeshStandardMaterial({ color: c1, roughness: 1, map: rugTexture('geo') });
  const t = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), [mat(c2), mat(c2), m, mat(c2), mat(c2), mat(c2)]);
  t.position.y = 0.006;
  t.receiveShadow = true;
  g.add(t);
};

B.tapete_redondo = (g, { w, c1 }) => {
  const t = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.012, 48), mat(c1, 'fabric'));
  t.position.y = 0.006;
  t.receiveShadow = true;
  g.add(t);
};

B.planta = (g, { w, h, c1, c2 }) => {
  cyl(g, w * 0.32, w * 0.24, h * 0.3, 0, 0, 0, mat(c2));
  const leaf = mat(c1, 'fabric');
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = w * 0.25;
    const s = sphere(g, w * 0.28, Math.cos(a) * r, h * (0.55 + (i % 3) * 0.13), Math.sin(a) * r, leaf);
    s.scale.set(1, 1.4, 1);
  }
  sphere(g, w * 0.3, 0, h * 0.85, 0, leaf);
};

B.luminaria = (g, { w, h, c1, c2 }) => {
  cyl(g, w * 0.4, w * 0.45, 0.03, 0, 0, 0, mat(c2, 'metal'));
  cyl(g, 0.012, 0.012, h - 0.3, 0, 0.03, 0, mat(c2, 'metal'));
  cyl(g, w * 0.3, w / 2, 0.3, 0, h - 0.3, 0, mat(c1, 'emissive'));
};

B.pendente = (g, { w, h, c1 }) => {
  // h = comprimento do fio; fica preso no teto (use "Altura do chão")
  cyl(g, 0.004, 0.004, h, 0, 0, 0, mat('#222'));
  const m = new THREE.MeshStandardMaterial({ color: c1, roughness: 0.6, side: THREE.DoubleSide });
  const s = new THREE.Mesh(new THREE.SphereGeometry(w / 2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), m);
  s.scale.y = 0.5;
  add(g, s);
  sphere(g, 0.05, 0, 0.03, 0, mat('#fff3d6', 'emissive'));
};

B.quadro = (g, { w, h, c1, c2 }) => {
  box(g, w, h, 0.03, 0, 0, 0, mat(c2, 'wood'));
  const art = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, h - 0.06), new THREE.MeshStandardMaterial({ color: c1, map: rugTexture('geo') }));
  art.position.set(0, h / 2, 0.016);
  g.add(art);
};

B.espelho = (g, { w, h, c2 }) => {
  box(g, w, h, 0.025, 0, 0, 0, mat(c2, 'wood'), 0.01);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.05, h - 0.05), new THREE.MeshStandardMaterial({ color: '#dfe9ee', metalness: 0.9, roughness: 0.05 }));
  glass.position.set(0, h / 2, 0.014);
  g.add(glass);
};

B.prateleira = (g, { w, d, h, c1, c2 }) => {
  box(g, w, h, d, 0, 0, 0, mat(c1, 'wood'));
  for (let i = 0; i < 3; i++) cyl(g, 0.05, 0.06, 0.12 + i * 0.03, -w / 2 + 0.15 + i * 0.2, h, 0, mat(i % 2 ? c2 : '#e8e1d4'));
};

B.ar_condicionado = (g, { w, d, h, c1 }) => {
  box(g, w, h, d, 0, 0, 0, mat(c1, 'gloss'), 0.04);
  box(g, w - 0.1, 0.02, 0.01, 0, 0.05, d / 2, mat('#bbb'));
};

B.cortina = (g, { w, h, c1 }) => {
  const m = mat(c1, 'fabric');
  const n = Math.max(4, Math.round(w / 0.12));
  for (let i = 0; i < n; i++) cyl(g, 0.05, 0.05, h, -w / 2 + (w / n) * (i + 0.5), 0, (i % 2) * 0.04, m, 10);
  cyl(g, 0.012, 0.012, w + 0.1, 0, h, 0, mat('#333', 'metal')).rotation.z = Math.PI / 2;
};

B.bicicleta = (g, { c1 }) => {
  const m = mat(c1, 'gloss');
  for (const z of [-0.5, 0.5]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.025, 10, 32), mat('#222'));
    t.rotation.y = Math.PI / 2;
    t.position.set(0, 0.35, z);
    add(g, t);
  }
  const f1 = box(g, 0.04, 0.04, 0.8, 0, 0.6, -0.4, m);
  f1.rotation.x = 0.0;
  box(g, 0.04, 0.45, 0.04, 0, 0.35, 0.15, m);
  box(g, 0.1, 0.04, 0.25, 0, 0.82, 0.18, mat('#222'));
  box(g, 0.5, 0.03, 0.03, 0, 0.95, -0.45, mat('#222'));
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
  g.add(inner);
  g.userData = { kind: 'item', id: item.id, dims: p };
  g.position.set(item.x, item.elev ?? def.elev ?? 0, item.z);
  g.rotation.y = THREE.MathUtils.degToRad(item.rot || 0);
  g.traverse((o) => {
    if (o.isMesh) o.userData.owner = g;
  });
  return g;
}
