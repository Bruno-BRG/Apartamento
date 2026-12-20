import * as THREE from 'three';

// Texturas feitas em canvas (sem arquivos externos).
// São quase brancas: a cor do material dá o tom final.

const cache = new Map();

function rnd(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

function planks(r) {
  const [c, g] = makeCanvas(512);
  const rows = 8; // 8 réguas por tile
  const h = 512 / rows;
  for (let i = 0; i < rows; i++) {
    let x = -r() * 512;
    while (x < 512) {
      const len = 220 + r() * 260;
      const v = 205 + r() * 40;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, i * h, len, h);
      // veios
      for (let k = 0; k < 14; k++) {
        const yy = i * h + r() * h;
        const a = 0.04 + r() * 0.08;
        g.strokeStyle = `rgba(60,40,20,${a})`;
        g.lineWidth = 0.6 + r() * 1.4;
        g.beginPath();
        g.moveTo(x, yy);
        g.bezierCurveTo(x + len * 0.3, yy + (r() - 0.5) * 6, x + len * 0.7, yy + (r() - 0.5) * 6, x + len, yy);
        g.stroke();
      }
      g.fillStyle = 'rgba(40,25,10,0.35)';
      g.fillRect(x, i * h, 2, h);
      x += len;
    }
    g.fillStyle = 'rgba(40,25,10,0.3)';
    g.fillRect(0, i * h, 512, 2);
  }
  return c;
}

function tiles(r, n, grout = 3, jitter = 10) {
  const [c, g] = makeCanvas(512);
  g.fillStyle = 'rgb(170,170,170)';
  g.fillRect(0, 0, 512, 512);
  const s = 512 / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const v = 238 - r() * jitter;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(i * s + grout / 2, j * s + grout / 2, s - grout, s - grout);
      for (let k = 0; k < 6; k++) {
        g.fillStyle = `rgba(120,120,120,${r() * 0.05})`;
        g.beginPath();
        g.arc(i * s + r() * s, j * s + r() * s, 10 + r() * 40, 0, 7);
        g.fill();
      }
    }
  return c;
}

function noise(r, base = 225, amp = 30, blobs = 900) {
  const [c, g] = makeCanvas(512);
  g.fillStyle = `rgb(${base},${base},${base})`;
  g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < blobs; k++) {
    const v = base - amp / 2 + r() * amp;
    g.fillStyle = `rgba(${v},${v},${v},0.25)`;
    g.beginPath();
    g.arc(r() * 512, r() * 512, 2 + r() * 26, 0, 7);
    g.fill();
  }
  return c;
}

function carpet(r) {
  const [c, g] = makeCanvas(256);
  const img = g.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 210 + r() * 45;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

function herringbone(r) {
  const [c, g] = makeCanvas(512);
  g.fillStyle = 'rgb(150,150,150)';
  g.fillRect(0, 0, 512, 512);
  const w = 32, l = 128;
  g.save();
  g.translate(256, 256);
  g.rotate(Math.PI / 4);
  for (let i = -16; i < 16; i++)
    for (let j = -16; j < 16; j++) {
      const v = 200 + r() * 45;
      g.fillStyle = `rgb(${v},${v},${v})`;
      const x = i * l + (j % 2) * (l / 2);
      const y = j * w;
      if ((i + j) % 2) g.fillRect(x + 1, y + 1, l - 2, w - 2);
      else g.fillRect(y + 1, x + 1, w - 2, l - 2);
    }
  g.restore();
  return c;
}

// tamanho (m) que 1 repetição da textura cobre
export const FLOORS = {
  laminado: { label: 'Laminado', size: 1.6, make: (r) => planks(r), rough: 0.6 },
  taco: { label: 'Taco espinha', size: 1.2, make: (r) => herringbone(r), rough: 0.55 },
  porcelanato: { label: 'Porcelanato 60x60', size: 2.4, make: (r) => tiles(r, 4, 3, 8), rough: 0.25 },
  ceramica: { label: 'Cerâmica 30x30', size: 1.2, make: (r) => tiles(r, 4, 4, 14), rough: 0.35 },
  cimento: { label: 'Cimento queimado', size: 3, make: (r) => noise(r, 220, 34), rough: 0.7 },
  marmore: { label: 'Mármore', size: 2.0, make: (r) => marble(r), rough: 0.15 },
  carpete: { label: 'Carpete', size: 0.6, make: (r) => carpet(r), rough: 1 },
  liso: { label: 'Liso', size: 2, make: () => solid(), rough: 0.5 },
};

function marble(r) {
  const [c, g] = makeCanvas(512);
  g.fillStyle = 'rgb(240,240,240)';
  g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 40; k++) {
    g.strokeStyle = `rgba(110,110,110,${0.05 + r() * 0.15})`;
    g.lineWidth = 0.5 + r() * 2.5;
    g.beginPath();
    let x = r() * 512, y = 0;
    g.moveTo(x, y);
    while (y < 512) {
      x += (r() - 0.5) * 60;
      y += 20 + r() * 30;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.fillStyle = 'rgba(150,150,150,0.5)';
  g.fillRect(0, 0, 512, 1);
  g.fillRect(0, 0, 1, 512);
  return c;
}

function solid() {
  const [c, g] = makeCanvas(8);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 8, 8);
  return c;
}

export function floorTexture(kind) {
  const key = 'floor:' + kind;
  if (cache.has(key)) return cache.get(key);
  const def = FLOORS[kind] || FLOORS.liso;
  const tex = new THREE.CanvasTexture(def.make(rnd(kind.length * 977)));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.repeat.set(1 / def.size, 1 / def.size);
  cache.set(key, tex);
  return tex;
}

export function fabricTexture() {
  if (cache.has('fabric')) return cache.get('fabric');
  const [c, g] = makeCanvas(128);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 128; i += 2) {
    g.fillStyle = 'rgba(0,0,0,0.05)';
    g.fillRect(i, 0, 1, 128);
    g.fillRect(0, i, 128, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set('fabric', tex);
  return tex;
}

export function woodTexture() {
  if (cache.has('wood')) return cache.get('wood');
  const r = rnd(42);
  const [c, g] = makeCanvas(256);
  g.fillStyle = 'rgb(235,235,235)';
  g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 60; k++) {
    g.strokeStyle = `rgba(70,45,20,${0.04 + r() * 0.1})`;
    g.lineWidth = 0.5 + r() * 2;
    const y = r() * 256;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(80, y + (r() - 0.5) * 10, 170, y + (r() - 0.5) * 10, 256, y);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set('wood', tex);
  return tex;
}

export function rugTexture(pattern) {
  const key = 'rug:' + pattern;
  if (cache.has(key)) return cache.get(key);
  const r = rnd(7);
  const [c, g] = makeCanvas(512);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 512, 512);
  const N = 512;
  if (pattern === 'geo') {
    // tapete de lã: moldura em duas faixas e losangos finos no meio (sem blocos soltos)
    g.strokeStyle = 'rgba(0,0,0,0.28)';
    g.lineWidth = 14;
    g.strokeRect(22, 22, N - 44, N - 44);
    g.lineWidth = 3;
    g.strokeRect(46, 46, N - 92, N - 92);
    g.save();
    g.beginPath();
    g.rect(58, 58, N - 116, N - 116);
    g.clip();
    g.strokeStyle = 'rgba(0,0,0,0.16)';
    g.lineWidth = 2.5;
    const step = 66;
    for (let k = -N; k < 2 * N; k += step) {
      g.beginPath();
      g.moveTo(k, 0);
      g.lineTo(k + N, N);
      g.moveTo(k, N);
      g.lineTo(k + N, 0);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 58 + step / 2; y < N; y += step / 2)
      for (let x = 58 + ((y / (step / 2)) % 2 ? step / 2 : 0); x < N; x += step) {
        g.beginPath();
        g.arc(x - 25, y - 25, 4, 0, Math.PI * 2);
        g.fill();
      }
    g.restore();
  } else {
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = 10;
    g.strokeRect(24, 24, 464, 464);
    g.lineWidth = 3;
    g.strokeRect(48, 48, 416, 416);
  }
  // fios: ruído fino da trama
  const img = g.getImageData(0, 0, N, N);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 0.9 + r() * 0.1;
    img.data[i] *= v;
    img.data[i + 1] *= v;
    img.data[i + 2] *= v;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.set(key, tex);
  return tex;
}

// ---------- PAREDES ----------
function paint(r) {
  // pintura acrílica: ruído bem leve
  const [c, g] = makeCanvas(512);
  g.fillStyle = 'rgb(236,236,236)';
  g.fillRect(0, 0, 512, 512);
  const img = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 236 + (r() - 0.5) * 10;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
  }
  g.putImageData(img, 0, 0);
  return c;
}
function grafiato(r) {
  const [c, g] = makeCanvas(512);
  g.fillStyle = 'rgb(225,225,225)';
  g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 2600; k++) {
    const x = r() * 512, y = r() * 512;
    const v = 200 + r() * 55;
    g.strokeStyle = `rgba(${v},${v},${v},0.5)`;
    g.lineWidth = 1 + r() * 2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 6, y + 6 + r() * 18);
    g.stroke();
  }
  return c;
}
function bricks(r) {
  const [c, g] = makeCanvas(512);
  g.fillStyle = 'rgb(205,200,195)';
  g.fillRect(0, 0, 512, 512);
  const rows = 16, h = 512 / rows, w = 512 / 4;
  for (let i = 0; i < rows; i++) {
    const off = (i % 2) * (w / 2);
    for (let x = -w; x < 512 + w; x += w) {
      const v = 175 + r() * 70;
      g.fillStyle = `rgb(${v},${v * 0.98},${v * 0.96})`;
      g.fillRect(x + off + 2, i * h + 2, w - 4, h - 4);
      for (let k = 0; k < 8; k++) {
        g.fillStyle = `rgba(80,60,50,${r() * 0.12})`;
        g.fillRect(x + off + r() * w, i * h + r() * h, 3 + r() * 10, 2 + r() * 4);
      }
    }
  }
  return c;
}
function slats(r) {
  // madeira ripada (ripas verticais)
  const [c, g] = makeCanvas(512);
  g.fillStyle = 'rgb(60,50,40)';
  g.fillRect(0, 0, 512, 512);
  const n = 16, w = 512 / n;
  for (let i = 0; i < n; i++) {
    const v = 200 + r() * 40;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(i * w + 3, 0, w - 6, 512);
    for (let k = 0; k < 10; k++) {
      g.strokeStyle = `rgba(70,45,20,${0.05 + r() * 0.1})`;
      g.lineWidth = 0.6 + r();
      const x = i * w + 4 + r() * (w - 8);
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + (r() - 0.5) * 4, 170, x + (r() - 0.5) * 4, 340, x, 512);
      g.stroke();
    }
  }
  return c;
}
function stone(r) {
  const [c, g] = makeCanvas(512);
  g.fillStyle = 'rgb(150,150,150)';
  g.fillRect(0, 0, 512, 512);
  let y = 0;
  while (y < 512) {
    const h = 30 + r() * 40;
    let x = -r() * 60;
    while (x < 512) {
      const w = 60 + r() * 120;
      const v = 180 + r() * 60;
      g.fillStyle = `rgb(${v},${v * 0.97},${v * 0.93})`;
      g.fillRect(x + 3, y + 3, w - 6, h - 6);
      x += w;
    }
    y += h;
  }
  return c;
}

// size = metros que 1 repetição cobre
export const WALLS = {
  pintura: { label: 'Pintura lisa', size: 2, make: paint, rough: 0.92 },
  grafiato: { label: 'Grafiato', size: 1.2, make: grafiato, rough: 1 },
  azulejo: { label: 'Azulejo', size: 1.2, make: (r) => tiles(r, 6, 4, 8), rough: 0.25 },
  metro: { label: 'Metrô branco', size: 0.9, make: (r) => subway(r), rough: 0.2 },
  tijolinho: { label: 'Tijolinho', size: 1.0, make: bricks, rough: 0.95 },
  ripado: { label: 'Ripado de madeira', size: 1.2, make: slats, rough: 0.6 },
  cimento: { label: 'Cimento queimado', size: 3, make: (r) => noise(r, 220, 34), rough: 0.8 },
  pedra: { label: 'Pedra', size: 1.6, make: stone, rough: 0.95 },
  marmore: { label: 'Mármore', size: 2.0, make: marble, rough: 0.15 },
};
function subway(r) {
  const [c, g] = makeCanvas(512);
  g.fillStyle = 'rgb(175,175,175)';
  g.fillRect(0, 0, 512, 512);
  const rows = 12, h = 512 / rows, w = 512 / 4;
  for (let i = 0; i < rows; i++) {
    const off = (i % 2) * (w / 2);
    for (let x = -w; x < 512 + w; x += w) {
      const v = 240 - r() * 8;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x + off + 2, i * h + 2, w - 4, h - 4);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillRect(x + off + 4, i * h + 4, w - 8, 3);
    }
  }
  return c;
}

export function wallTexture(kind) {
  const key = 'wall:' + kind;
  if (cache.has(key)) return cache.get(key);
  const def = WALLS[kind] || WALLS.pintura;
  const tex = new THREE.CanvasTexture(def.make(rnd(kind.length * 131 + 7)));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.repeat.set(1 / def.size, 1 / def.size);
  cache.set(key, tex);
  return tex;
}
