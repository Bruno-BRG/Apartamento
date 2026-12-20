import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { defaultWalls, defaultRooms, defaultItems, bathItems, bedroomItems, officeItems, DEFAULTS, S as PX } from './plan.js';
import { CATALOG, CATALOG_BY_TYPE, buildItem, mat, setDetail } from './furniture.js';
import { fitItem } from './fit.js';
import { FLOORS, floorTexture, WALLS, wallTexture, woodTexture } from './textures.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ContactShadows } from './contact.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PG, patchObject, ProbeBaker } from './probes.js';

// =====================================================================
// ESTADO
// =====================================================================
const STORE_KEY = 'meu-ape-3d:v1';
const isTouch = matchMedia('(pointer: coarse)').matches;
const $ = (s) => document.querySelector(s);
const deg = THREE.MathUtils.degToRad;

let nextId = 1;
const newId = (p) => `${p}${Date.now().toString(36)}${(nextId++).toString(36)}`;

function mkItem(it, id) {
  const def = CATALOG_BY_TYPE[it.type];
  return { id, w: def.w, d: def.d, h: def.h, c1: def.c1, c2: def.c2, elev: def.elev ?? 0, ...it };
}
function freshState() {
  const items = defaultItems().map((it, i) => mkItem(it, 'i' + i));
  return {
    version: 4,
    walls: defaultWalls(),
    rooms: defaultRooms(),
    items,
    settings: {
      wallHeight: DEFAULTS.wallHeight,
      wallColor: DEFAULTS.wallColor,
      wallTex: 'pintura',
      quality: isTouch ? 'leve' : 'alto',
      bg: DEFAULTS.bg,
      night: false,
      cut: 'full', // full | low | none
      labels: true,
      snap: true,
      shadows: !isTouch,
    },
  };
}

// v1 -> v2: coloca a porta de entrada (no lugar da janela errada da fachada da sala)
function migrateV2(st) {
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05;
  const ref = defaultWalls().find((w) => w.openings.some((o) => o.entry));
  const w = ref && st.walls.find((x) => near(x.a, ref.a) && near(x.b, ref.b));
  if (w && !w.openings.some((o) => o.entry)) {
    const door = ref.openings.find((o) => o.entry);
    w.openings = w.openings.filter((o) => Math.abs(o.at - door.at) > 0.6);
    w.openings.push({ ...door, id: newId('o') });
  }
  st.version = 2;
}
// v3: portas abrindo para o lado certo, banheiros arrumados, suíte sem móveis encavalados
function migrateV3(st) {
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05;
  for (const ref of defaultWalls()) {
    const w = st.walls.find((x) => near(x.a, ref.a) && near(x.b, ref.b));
    if (!w) continue;
    for (const ro of ref.openings) {
      if (ro.type !== 'door') continue;
      let best = null, bd = 0.5;
      for (const o of w.openings) {
        if (o.type !== 'door') continue;
        const d = Math.abs(o.at - ro.at);
        if (d < bd) (bd = d), (best = o);
      }
      if (!best) continue;
      best.at = ro.at;
      best.flip = !!ro.flip;
      best.hinge = ro.hinge || 'a';
    }
  }
  // banheiros: troca os móveis dos dois WCs pelos novos
  const wc = st.rooms.filter((r) => r.id === 'r3' || r.id === 'r4');
  if (wc.length === 2) {
    st.items = st.items.filter((it) => !wc.some((r) => pointInPoly(it.x, it.z, r.poly)));
    bathItems().forEach((it) => st.items.push(mkItem(it, newId('i'))));
  }
  // suíte e quarto 02: só corrige os móveis que ainda estão na posição antiga
  const m = (px, o) => +((px - o) / PX).toFixed(3);
  const moves = [
    ['tapete', 235, 255, 255, 262],
    ['cama_casal', 230, 205, 255, 205],
    ['criado', 152, 118, 148, 118],
    ['criado', 310, 118, 362, 118],
    ['tapete_redondo', 555, 230, 610, 250, { w: 1.2, d: 1.2 }],
  ];
  for (const [type, ox, oy, nx, ny, extra] of moves) {
    const it = st.items.find((i) => i.type === type && Math.abs(i.x - m(ox, 112)) < 0.03 && Math.abs(i.z - m(oy, 17)) < 0.03);
    if (it) Object.assign(it, { x: m(nx, 112), z: m(ny, 17) }, extra || {});
  }
  st.version = 3;
}
// v4: grades de ventilação na laje técnica
function migrateV4(st) {
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05;
  for (const ref of defaultWalls()) {
    const ventRef = ref.openings.filter((o) => o.type === 'vent');
    if (!ventRef.length) continue;
    const w = st.walls.find((x) => near(x.a, ref.a) && near(x.b, ref.b));
    if (!w || w.openings.some((o) => o.type === 'vent')) continue;
    for (const v of ventRef) w.openings.push({ ...v, id: newId('o') });
  }
  st.version = 4;
}
function migrate(st) {
  if (!st.version || st.version === 1) migrateV2(st);
  if (st.version === 2) migrateV3(st);
  if (st.version === 3) migrateV4(st);
  return st.version === 4;
}

let state;
try {
  state = JSON.parse(localStorage.getItem(STORE_KEY)) || freshState();
  if (!migrate(state)) state = freshState();
} catch {
  state = freshState();
}

state.settings.wallTex ??= 'pintura';
state.settings.quality ??= isTouch ? 'leve' : 'alto';
const history = { list: [JSON.stringify(state)], i: 0 };
function commit(msg) {
  contactDirty();
  rtDirty();
  giDirty();
  history.list = history.list.slice(0, history.i + 1);
  history.list.push(JSON.stringify(state));
  if (history.list.length > 100) history.list.shift();
  history.i = history.list.length - 1;
  save();
  updateUndo();
  if (msg) toast(msg);
}
function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {}
}
function undo() {
  if (history.i <= 0) return;
  history.i--;
  restore();
}
function redo() {
  if (history.i >= history.list.length - 1) return;
  history.i++;
  restore();
}
function restore() {
  giDirty();
  state = JSON.parse(history.list[history.i]);
  const sel = selection;
  rebuildAll();
  // mantém a seleção se o objeto ainda existir
  if (sel && findSel(sel)) select(sel.kind, sel.id, sel.at);
  else clearSelection();
  save();
  updateUndo();
}
function updateUndo() {
  $('#undo').disabled = history.i <= 0;
  $('#redo').disabled = history.i >= history.list.length - 1;
}

// =====================================================================
// CENA
// =====================================================================
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 2 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// Desempenho: o mapa de sombra só é refeito quando algo muda (móvel, parede, porta, sol).
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
// Desempenho: só desenha quando algo muda (câmera, toque, animação). Parado = 0% de GPU.
let renderUntil = 0;
function invalidate(ms = 300) {
  renderUntil = Math.max(renderUntil, performance.now() + ms);
}
function shadowDirty() {
  renderer.shadowMap.needsUpdate = true;
  invalidate();
}
for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'keyup', 'input', 'change', 'click', 'touchmove'])
  window.addEventListener(ev, () => invalidate(ev === 'pointermove' ? 400 : 1200), { capture: true, passive: true });

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;

// limites do apê
function bounds() {
  const b = new THREE.Box2();
  for (const r of state.rooms) for (const [x, z] of r.poly) b.expandByPoint(new THREE.Vector2(x, z));
  for (const w of state.walls) {
    b.expandByPoint(new THREE.Vector2(...w.a));
    b.expandByPoint(new THREE.Vector2(...w.b));
  }
  return b;
}
let B = bounds();
const center = new THREE.Vector3();
function updateCenter() {
  B = bounds();
  const c = B.getCenter(new THREE.Vector2());
  center.set(c.x, 0, c.y);
}
updateCenter();

// Câmeras
const persp = new THREE.PerspectiveCamera(45, 1, 0.05, 200);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
ortho.up.set(0, 0, -1);
ortho.position.set(center.x, 40, center.z);
ortho.lookAt(center);
let camera = persp;
let view = '3d';

const controls3d = new OrbitControls(persp, canvas);
controls3d.target.copy(center);
controls3d.enableDamping = true;
controls3d.dampingFactor = 0.1;
controls3d.maxPolarAngle = deg(88);
controls3d.minDistance = 1.5;
controls3d.maxDistance = 40;
controls3d.screenSpacePanning = false;

// Na tela em pé (celular) a planta gira 90° para usar melhor o espaço.
const isPortrait = () => canvas.clientHeight > canvas.clientWidth * 1.1;
let planPortrait = null;
let controlsPlan = null;
function makePlanControls() {
  const portrait = isPortrait();
  if (controlsPlan && portrait === planPortrait) return;
  planPortrait = portrait;
  if (controlsPlan) controlsPlan.dispose();
  ortho.up.set(...(portrait ? [-1, 0, 0] : [0, 0, -1]));
  ortho.position.set(center.x, 40, center.z);
  ortho.lookAt(center);
  controlsPlan = new OrbitControls(ortho, canvas);
  controlsPlan.target.copy(center);
  controlsPlan.enableRotate = false;
  controlsPlan.enableDamping = true;
  controlsPlan.screenSpacePanning = true;
  controlsPlan.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  controlsPlan.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
  controlsPlan.minZoom = 0.3;
  controlsPlan.maxZoom = 8;
  controlsPlan.enabled = view === 'plan';
}
makePlanControls();

// Enquadra o apê inteiro na câmera 3D
function frame3D() {
  const size = B.getSize(new THREE.Vector2());
  const r = Math.hypot(size.x, size.y) / 2 + 0.3;
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  const vf = deg(persp.fov);
  const hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
  const f = Math.min(vf, hf);
  const d = (r / Math.sin(f / 2)) * 0.92;
  const dir = isPortrait() ? new THREE.Vector3(1, 1.15, 0.3) : new THREE.Vector3(-0.25, 1.0, 0.9);
  dir.normalize();
  persp.position.copy(center).addScaledVector(dir, d);
  controls3d.target.copy(center);
  persp.lookAt(center);
}

// Luzes
const hemi = new THREE.HemisphereLight('#eef3ff', '#a08566', 0.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffe9cc', 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(isTouch ? 2048 : 4096, isTouch ? 2048 : 4096);
sun.shadow.radius = 3; // borda da sombra mais suave
sun.shadow.camera.left = -9;
sun.shadow.camera.right = 9;
sun.shadow.camera.top = 9;
sun.shadow.camera.bottom = -9;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 40;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
function placeSun() {
  // na planta o sol fica quase a pino: menos sombra cobrindo os cômodos
  if (view === 'plan') sun.position.set(center.x + 1.2, 16, center.z + 1.8);
  else sun.position.set(center.x + 5, 14, center.z + 7);
  sun.target.position.copy(center);
  shadowDirty();
}
placeSun();
const nightLights = new THREE.Group();
scene.add(nightLights);

// Pós-processamento: oclusão de ambiente (GTAO) deixa cantos e contatos mais escuros,
// como na vida real. Só na câmera 3D em perspectiva.
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, persp);
const gtao = new GTAOPass(scene, persp, 1, 1);
gtao.output = GTAOPass.OUTPUT.Default;
gtao.blendIntensity = 1.0;
gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 2, scale: 1.6, samples: 16 });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
// bloom: brilho suave em volta de lâmpadas e reflexos fortes
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.5, 1.6);
composer.addPass(renderPass);
composer.addPass(gtao);
composer.addPass(bloom);
composer.addPass(new OutputPass());
// =====================================================================
// LUZ REBATIDA: GRADE DE SONDAS (como nos jogos)
// =====================================================================
// Calcula a luz que rebate em paredes, piso e móveis numa grade 3D de pontos.
// Recalcula sozinho (em segundo plano) quando algo muda.
const baker = new ProbeBaker(renderer, 16);
const gi = { active: false, dirty: true, at: 0, el: null };
const GI_GAIN = 2.4; // ganho artístico da luz rebatida (o olho se adapta ao interior)
function giDirty(delay = 700) {
  gi.dirty = true;
  gi.at = performance.now() + delay;
}
function giInfo(text) {
  if (!gi.el) {
    gi.el = document.createElement('div');
    gi.el.className = 'gi-info';
    document.body.appendChild(gi.el);
  }
  gi.el.textContent = text || '';
  gi.el.classList.toggle('show', !!text);
}
// cópia simplificada da cena, só para o cálculo: poucas malhas juntas por material
function buildProxy() {
  const px = new THREE.Scene();
  const byMat = new Map();
  const put = (geo, m, matrix) => {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.clearGroups();
    g.applyMatrix4(matrix);
    if (!byMat.has(m)) byMat.set(m, []);
    byMat.get(m).push(g);
  };
  const addMeshes = (root) => {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.transparent || m === glassMat || !m.visible) return;
      put(o.geometry, m, o.matrixWorld);
    });
  };
  // paredes sempre inteiras (mesmo com o corte "baixa" na tela)
  const cut = state.settings.cut;
  state.settings.cut = 'full';
  const savedPivots = doorPivots.slice();
  const tmpMats = [];
  for (const w of state.walls)
    if (!w.removed) {
      const g = buildWall(w);
      tmpMats.push(g.userData.mat);
      addMeshes(g);
    }
  px.userData.tmpMats = tmpMats;
  doorPivots.length = 0;
  doorPivots.push(...savedPivots);
  state.settings.cut = cut;
  addMeshes(floorGroup);
  const cv = ceilGroup.visible;
  ceilGroup.visible = true;
  addMeshes(ceilGroup);
  ceilGroup.visible = cv;
  addMeshes(ground);
  addMeshes(slab);
  for (const [m, list] of byMat) {
    const mesh = new THREE.Mesh(mergeGeometries(list, false), m);
    mesh.castShadow = mesh.receiveShadow = true;
    px.add(mesh);
    list.forEach((g) => g.dispose());
  }
  // móveis: uma caixa colorida por móvel (a cor é o que importa para a luz rebatida)
  const boxes = [];
  for (const it of state.items) {
    if (/tapete|pendente/.test(it.type)) continue;
    const g = new THREE.BoxGeometry(it.w, it.h, it.d).toNonIndexed();
    g.translate(0, (it.elev || 0) + it.h / 2, 0);
    g.rotateY(deg(it.rot || 0));
    g.translate(it.x, 0, it.z);
    const c = new THREE.Color(it.c1);
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    boxes.push(g);
  }
  if (boxes.length) {
    const im = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(mergeGeometries(boxes, false), im);
    mesh.castShadow = mesh.receiveShadow = true;
    px.add(mesh);
  }
  // céu (entra pelas janelas)
  const night = state.settings.night;
  const sky = new THREE.SphereGeometry(45, 24, 12);
  const sc = new Float32Array(sky.attributes.position.count * 3);
  const top = night ? new THREE.Color(0.006, 0.008, 0.016) : new THREE.Color(0.5, 0.72, 1.25);
  const hor = night ? new THREE.Color(0.01, 0.01, 0.015) : new THREE.Color(1.15, 1.12, 1.05);
  for (let i = 0; i < sky.attributes.position.count; i++) {
    const t = Math.max(0, sky.attributes.position.getY(i) / 45);
    const c = hor.clone().lerp(top, Math.pow(t, 0.6));
    sc.set([c.r, c.g, c.b], i * 3);
  }
  sky.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const skyMesh = new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false }));
  skyMesh.position.copy(center);
  px.add(skyMesh);
  // sol (com sombra própria) e lâmpadas
  const s2 = new THREE.DirectionalLight(sun.color, sun.intensity);
  s2.position.set(center.x + 5, 14, center.z + 7);
  s2.target.position.copy(center);
  s2.castShadow = true;
  s2.shadow.mapSize.set(2048, 2048);
  Object.assign(s2.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  s2.shadow.bias = sun.shadow.bias;
  s2.shadow.normalBias = sun.shadow.normalBias;
  px.add(s2, s2.target);
  if (night) nightLights.traverse((o) => {
    if (o.isPointLight) {
      const l = new THREE.PointLight(o.color, o.intensity, o.distance, o.decay);
      l.position.copy(o.position);
      px.add(l);
    }
  });
  patchObject(px);
  return px;
}
function disposeProxy(px) {
  (px.userData.tmpMats || []).forEach((m) => m.dispose());
  px.traverse((o) => {
    if (o.isMesh) o.geometry.dispose();
    if (o.isLight && o.shadow?.map) o.shadow.map.dispose();
  });
}
function probeValid(x, y, z) {
  if (!state.rooms.some((r) => pointInPoly(x, z, r.poly))) return false;
  for (const w of state.walls) {
    if (w.removed) continue;
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - w.a[0]) * dx + (z - w.a[1]) * dz) / len2));
    const d = Math.hypot(x - (w.a[0] + dx * t), z - (w.a[1] + dz * t));
    if (d < w.t / 2 + 0.06 && y < (w.h ?? state.settings.wallHeight)) return false;
  }
  for (const it of state.items) {
    if (/tapete|pendente/.test(it.type)) continue;
    const e = it.elev || 0;
    if (y < e - 0.05 || y > e + it.h + 0.05) continue;
    const a = deg(it.rot || 0), c = Math.cos(a), s = Math.sin(a);
    const lx = (x - it.x) * c - (z - it.z) * s, lz = (x - it.x) * s + (z - it.z) * c;
    if (Math.abs(lx) < it.w / 2 + 0.05 && Math.abs(lz) < it.d / 2 + 0.05) return false;
  }
  return true;
}
let giProxy = null;
function startBake() {
  gi.dirty = false;
  gi.night = state.settings.night;
  if (!baker.supported) return;
  const q = Q().gi;
  if (giProxy) disposeProxy(giProxy);
  giProxy = buildProxy();
  const H = state.settings.wallHeight;
  const sx = B.max.x - B.min.x, sz = B.max.y - B.min.y;
  const nx = Math.max(2, Math.round(sx / q.sp) + 1), nz = Math.max(2, Math.round(sz / q.sp) + 1), ny = 3;
  const min = new THREE.Vector3(B.min.x, 0.3, B.min.y);
  const step = new THREE.Vector3(sx / (nx - 1), (H - 0.6) / (ny - 1), sz / (nz - 1));
  const positions = [], valid = [];
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const p = [min.x + x * step.x, min.y + y * step.y, min.z + z * step.z];
        positions.push(p);
        valid.push(probeValid(p[0], p[1], p[2]) ? 1 : 0);
      }
  const t0 = performance.now();
  baker.start({
    scene: giProxy,
    min,
    step,
    dims: new THREE.Vector3(nx, ny, nz),
    positions,
    valid,
    bounces: q.bounces,
    batch: q.batch,
    onDone: () => {
      gi.ms = Math.round(performance.now() - t0);
      if (!gi.active) {
        gi.active = true;
        applyLighting();
      }
      PG.pgOn.value = GI_GAIN;
      disposeProxy(giProxy);
      giProxy = null;
      giInfo('');
    },
  });
}
function giFrame() {
  if (gi.dirty && performance.now() > gi.at && !drag.active && !rt.on) startBake();
  if (baker.busy) {
    baker.step();
    giInfo(`Calculando luz rebatida… ${Math.round(baker.progress * 100)}%`);
    if (!baker.busy) invalidate(); // terminou: mostra a luz nova
  }
}

// Níveis de qualidade: Leve (celular fraco) · Médio · Alto (GTAO em tempo real)
const QUALITY = {
  // gi = grade de sondas: espaço entre sondas (m), rebatidas, sondas por frame no cálculo
  // soft = amostras da sombra suave (0 = sombra normal)
  leve: { label: 'Leve', pr: 1, shadow: 1024, ao: false, bloom: false, soft: 0, det: 1, gi: { sp: 0.75, bounces: 1, batch: 12 } },
  medio: { label: 'Médio', pr: 1.5, shadow: 2048, ao: false, bloom: true, soft: 12, det: 1.25, gi: { sp: 0.6, bounces: 2, batch: 24 } },
  alto: { label: 'Alto', pr: 2, shadow: 4096, ao: true, bloom: true, soft: 20, det: 1.6, gi: { sp: 0.45, bounces: 2, batch: 40 } },
};
const Q = () => QUALITY[state.settings.quality] || QUALITY.medio;
setDetail(Q().det);
function applyQuality() {
  const q = Q();
  if (setDetail(q.det)) {
    buildItems(); // mais ou menos segmentos nas formas curvas
    rtDirty();
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr));
  gtao.enabled = q.ao;
  bloom.enabled = q.bloom;
  updateSoft();
  giDirty(0);
  shadowDirty();
  if (sun.shadow.mapSize.x !== q.shadow) {
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
  }
  resize();
}
function updateSoft() {
  const c = sun.shadow.camera;
  PG.uSoft.value.set(Q().soft, 1 / (c.right - c.left), 1 / (c.far - c.near), 0.035);
}
function renderFrame() {
  const q = Q();
  if ((q.ao || q.bloom) && camera === persp) composer.render();
  else renderer.render(scene, camera);
}

// Grupos
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(60, 64),
  new THREE.MeshStandardMaterial({ color: '#cbbfa8', roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.02;
ground.receiveShadow = true;
scene.add(ground);

const slab = new THREE.Mesh(new THREE.BoxGeometry(1, 0.2, 1), new THREE.MeshStandardMaterial({ color: '#8d857a', roughness: 0.9 }));
slab.receiveShadow = true;
scene.add(slab);

const floorGroup = new THREE.Group();
const ceilGroup = new THREE.Group();
const wallGroup = new THREE.Group();
const itemGroup = new THREE.Group();
const helperGroup = new THREE.Group();
scene.add(floorGroup, ceilGroup, wallGroup, itemGroup, helperGroup);
ceilGroup.visible = false;

const contact = new ContactShadows(renderer, scene, { res: isTouch ? 512 : 1024 });
let contactAt = 0;
function contactDirty() {
  contact.dirty = true;
  shadowDirty();
}
function updateContact() {
  if (!contact.dirty) return;
  // durante o arraste recalcula no máximo ~12x por segundo
  const now = performance.now();
  if (drag.active && now - contactAt < 80) return;
  contactAt = now;
  const hide = [floorGroup, ceilGroup, ground, slab, helperGroup, nightLights];
  for (const it of state.items) if (/tapete/.test(it.type)) hide.push(itemObjs.get(it.id));
  contact.update(hide.filter(Boolean));
}

// =====================================================================
// CONSTRUÇÃO: PISOS
// =====================================================================
const roomMeshes = new Map();
function polyArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    a += x1 * z2 - x2 * z1;
  }
  return Math.abs(a / 2);
}
function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function polyCentroid(poly) {
  // centro "visual": média ponderada simples, depois puxa para dentro se necessário
  let cx = 0, cz = 0, a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    const f = x1 * z2 - x2 * z1;
    cx += (x1 + x2) * f;
    cz += (z1 + z2) * f;
    a += f;
  }
  a /= 2;
  return [cx / (6 * a), cz / (6 * a)];
}

function buildFloors() {
  floorGroup.clear();
  ceilGroup.clear();
  roomMeshes.clear();
  for (const r of state.rooms) {
    const shape = new THREE.Shape(r.poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ShapeGeometry(shape);
    const def = FLOORS[r.floor] || FLOORS.liso;
    const m = new THREE.MeshStandardMaterial({ color: r.color, map: floorTexture(r.floor), roughness: def.rough, metalness: 0 });
    const mesh = new THREE.Mesh(geo, m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.002;
    mesh.receiveShadow = true;
    mesh.userData = { kind: 'room', id: r.id };
    mesh.userData.owner = mesh;
    floorGroup.add(mesh);
    roomMeshes.set(r.id, mesh);
    // teto (só no modo andar)
    const c = new THREE.Mesh(geo.clone(), new THREE.MeshStandardMaterial({ color: '#f7f4ee', side: THREE.BackSide, roughness: 1 }));
    c.rotation.x = -Math.PI / 2;
    c.position.y = state.settings.wallHeight;
    c.castShadow = true; // no modo Andar o sol só entra pelas janelas
    ceilGroup.add(c);
  }
  // laje: só embaixo dos cômodos (antes era um retângulo que sobrava para fora do apê)
  const parts = state.rooms.map((r) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(r.poly.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: 0.2, bevelEnabled: false });
    g.deleteAttribute('uv');
    return g;
  });
  slab.geometry.dispose();
  slab.geometry = mergeGeometries(parts, false) || new THREE.BoxGeometry(0.01, 0.01, 0.01);
  parts.forEach((g) => g.dispose());
  slab.rotation.x = -Math.PI / 2;
  slab.position.set(0, -0.201, 0);
}

// =====================================================================
// CONSTRUÇÃO: PAREDES
// =====================================================================
const wallObjs = new Map();
const topMat = new THREE.MeshStandardMaterial({ color: '#3b3631', roughness: 0.9 });
const frameMat = new THREE.MeshStandardMaterial({ color: '#2b2b2b', roughness: 0.5, metalness: 0.4 });
const ventMat = new THREE.MeshStandardMaterial({ color: '#1d1d1f', roughness: 0.8 });
const ventSlatMat = new THREE.MeshStandardMaterial({ color: '#e9e6df', roughness: 0.6, metalness: 0.1 });
const glassMat = new THREE.MeshPhysicalMaterial({ color: '#cfe6f0', roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false });
const doorLeafMat = new THREE.MeshPhysicalMaterial({ color: '#f4f1ea', roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.35 });
const doorLeafEntry = new THREE.MeshPhysicalMaterial({ color: '#8a5d3b', roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4, map: woodTexture() });
const doorGroove = new THREE.MeshStandardMaterial({ color: '#4a3220', roughness: 0.8 });
const doorFrame = new THREE.MeshStandardMaterial({ color: '#f1ede6', roughness: 0.45 });
const doorFrameEntry = new THREE.MeshStandardMaterial({ color: '#6e4a2f', roughness: 0.55 });
const handleMat = new THREE.MeshStandardMaterial({ color: '#d0d3d6', roughness: 0.15, metalness: 1 });
const doorPivots = [];

function wallLen(w) {
  return Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
}
function displayH(full) {
  const c = state.settings.cut;
  if (c === 'low') return Math.min(full, 1.05);
  if (c === 'none') return Math.min(full, 0.12);
  return full;
}

// UV em metros (igual em todas as peças), para a textura não esticar
function wallUV(geo, cx, cy) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) + cx, py = pos.getY(i) + cy, pz = pos.getZ(i);
    if (Math.abs(nor.getZ(i)) > 0.5) uv.setXY(i, nor.getZ(i) > 0 ? px : -px, py);
    else if (Math.abs(nor.getX(i)) > 0.5) uv.setXY(i, pz, py);
    else uv.setXY(i, px, pz);
  }
  uv.needsUpdate = true;
}
const skirtMat = new THREE.MeshStandardMaterial({ color: '#f5f2ec', roughness: 0.5 });
const wallTexOf = (w) => w.tex || state.settings.wallTex || 'pintura';

function buildWall(w) {
  const len = wallLen(w);
  const g = new THREE.Group();
  g.position.set(w.a[0], 0, w.a[1]);
  g.rotation.y = Math.atan2(-(w.b[1] - w.a[1]), w.b[0] - w.a[0]);
  g.userData = { kind: 'wall', id: w.id };
  const H = w.h ?? state.settings.wallHeight;
  const DH = displayH(H);
  const ext = w.t / 2; // estende para fechar cantos
  const color = w.color || state.settings.wallColor;
  const tdef = WALLS[wallTexOf(w)] || WALLS.pintura;
  const sideMat = new THREE.MeshStandardMaterial({ color, roughness: tdef.rough, map: wallTexture(wallTexOf(w)) });
  const mats = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];
  g.userData.mat = sideMat;

  const piece = (x0, x1, y0, y1) => {
    y1 = Math.min(y1, DH);
    if (x1 - x0 < 0.005 || y1 - y0 < 0.005) return;
    // 1 mm de sobra em cada lado: sem frestas entre as peças da parede
    const geo = new THREE.BoxGeometry(x1 - x0 + 0.002, y1 - y0 + (y0 > 0 ? 0.002 : 0), w.t);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    wallUV(geo, cx, cy);
    const mesh = new THREE.Mesh(geo, w.glass ? glassMat : mats);
    mesh.position.set(cx, cy, 0);
    mesh.castShadow = !w.glass;
    mesh.receiveShadow = true;
    g.add(mesh);
    // rodapé
    if (!w.glass && y0 === 0 && x1 - x0 > 0.05 && !w.shaft) {
      const sk = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.07, w.t + 0.024), skirtMat);
      sk.position.set(cx, 0.035, 0);
      sk.receiveShadow = true;
      g.add(sk);
    }
  };

  if (w.glass) {
    // guarda-corpo de vidro
    piece(-ext, len + ext, 0, H - 0.05);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(len + 2 * ext, 0.05, w.t + 0.02), frameMat);
    bar.position.set(len / 2, Math.min(H, DH) - 0.025, 0);
    g.add(bar);
    const base = new THREE.Mesh(new THREE.BoxGeometry(len + 2 * ext, 0.06, w.t + 0.02), frameMat);
    base.position.set(len / 2, 0.03, 0);
    g.add(base);
  } else {
    const ops = [...w.openings].sort((a, b) => a.at - b.at);
    let x = -ext;
    for (const o of ops) {
      const x0 = Math.max(x, o.at - o.w / 2);
      const x1 = Math.min(len + ext, o.at + o.w / 2);
      piece(x, x0, 0, H);
      const top = Math.min(H, o.sill + o.oh);
      if (o.sill > 0) piece(x0, x1, 0, o.sill);
      piece(x0, x1, top, H);
      addOpeningDetail(g, o, x0, x1, top, w.t, DH);
      x = x1;
    }
    piece(x, len + ext, 0, H);
  }
  g.traverse((o) => {
    if (o.isMesh) o.userData.owner = g;
  });
  return g;
}

function addOpeningDetail(g, o, x0, x1, top, t, DH) {
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  const fr = (fw, fh, fd, x, y) => {
    if (y - fh / 2 > DH) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fd), frameMat);
    m.position.set(x, y, 0);
    m.castShadow = true;
    g.add(m);
  };
  if (o.type === 'vent') {
    // grade de ventilação: caixa escura com lâminas inclinadas
    const y0 = o.sill, y1 = top;
    const vis1 = Math.min(y1, DH);
    if (vis1 > y0 + 0.02) {
      const back = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, vis1 - y0 - 0.02, 0.01), ventMat);
      back.position.set(cx, (y0 + vis1) / 2, -t * 0.2);
      g.add(back);
      const n = Math.max(3, Math.round((vis1 - y0) / 0.07));
      for (let i = 0; i < n; i++) {
        const y = y0 + ((i + 0.5) * (vis1 - y0)) / n;
        const slat = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.012, t * 0.5), ventSlatMat);
        slat.position.set(cx, y, 0);
        slat.rotation.x = -0.45;
        g.add(slat);
      }
    }
    const ft = 0.03;
    fr(w, ft, t * 0.7, cx, y0 + ft / 2);
    fr(w, ft, t * 0.7, cx, y1 - ft / 2);
    fr(ft, y1 - y0, t * 0.7, x0 + ft / 2, (y0 + y1) / 2);
    fr(ft, y1 - y0, t * 0.7, x1 - ft / 2, (y0 + y1) / 2);
  } else if (o.type === 'window' || o.type === 'slide') {
    const y0 = o.sill, y1 = top;
    const vis1 = Math.min(y1, DH);
    if (vis1 > y0 + 0.02) {
      const gl = new THREE.Mesh(new THREE.BoxGeometry(w, vis1 - y0, 0.012), glassMat);
      gl.position.set(cx, (y0 + vis1) / 2, 0);
      g.add(gl);
    }
    const ft = 0.04;
    fr(w, ft, t * 0.6, cx, y0 + ft / 2);
    fr(w, ft, t * 0.6, cx, y1 - ft / 2);
    fr(ft, y1 - y0, t * 0.6, x0 + ft / 2, (y0 + y1) / 2);
    fr(ft, y1 - y0, t * 0.6, x1 - ft / 2, (y0 + y1) / 2);
    fr(ft * 0.7, y1 - y0, t * 0.6, cx, (y0 + y1) / 2);
    if (o.type === 'slide' && w > 1.2) {
      fr(ft * 0.7, y1 - y0, t * 0.6, x0 + w / 4, (y0 + y1) / 2);
      fr(ft * 0.7, y1 - y0, t * 0.6, x1 - w / 4, (y0 + y1) / 2);
    }
  } else if (o.type === 'door') {
    const ft = 0.035;
    const jamb = o.entry ? doorFrameEntry : doorFrame;
    const frm = (fw, fh, fd, x, y) => {
      if (y - fh / 2 > DH) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fd), jamb);
      m.position.set(x, y, 0);
      m.castShadow = true;
      g.add(m);
    };
    // batente e guarnição dos dois lados
    frm(ft, top, t + 0.03, x0 + ft / 2, top / 2);
    frm(ft, top, t + 0.03, x1 - ft / 2, top / 2);
    frm(w, ft, t + 0.03, cx, top - ft / 2);
    const leafH = Math.min(top - ft - 0.01, DH);
    if (leafH > 0.05) {
      const side = o.flip ? -1 : 1; // lado para onde a porta abre
      const hs = o.hinge === 'b' ? -1 : 1; // lado das dobradiças (a = início da parede, b = fim)
      const lw = w - 2 * ft - 0.006;
      const lt = o.entry ? 0.045 : 0.035;
      const pivot = new THREE.Group();
      pivot.position.set(hs > 0 ? x0 + ft + 0.003 : x1 - ft - 0.003, 0.016, side * (t / 2 - lt / 2 - 0.005));
      const leafG = new THREE.Group();
      leafG.position.set((hs * lw) / 2, 0, 0);
      pivot.add(leafG);
      const tag = { door: { wallId: g.userData.id, oid: o.id } };
      const part = (geo, m, x, y, z) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { ...tag };
        leafG.add(mesh);
        return mesh;
      };
      const lm = o.entry ? doorLeafEntry : doorLeafMat;
      part(new RoundedBoxGeometry(lw, leafH, lt, 2, 0.004), lm, 0, leafH / 2, 0);
      // frisos (relevo) nos dois lados
      const n = o.entry ? 4 : 2;
      for (const sz of [-1, 1])
        for (let i = 0; i < n; i++) {
          const ph = (leafH - 0.25) / n;
          if (o.entry) part(new THREE.BoxGeometry(lw - 0.16, 0.012, 0.004), doorGroove, 0, 0.15 + ph * (i + 0.5) + ph / 2 - 0.006, sz * (lt / 2 + 0.001));
          else part(new THREE.BoxGeometry(lw - 0.2, ph - 0.1, 0.006), lm, 0, 0.12 + ph * i + ph / 2, sz * (lt / 2 + 0.002));
        }
      // maçaneta de alavanca, nos dois lados, do lado oposto às dobradiças
      const hx = hs * (lw / 2 - 0.07);
      for (const sz of [-1, 1]) {
        const rose = part(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 24), handleMat, hx, 1.02, sz * (lt / 2 + 0.005));
        rose.rotation.x = Math.PI / 2;
        const neck = part(new THREE.CylinderGeometry(0.009, 0.009, 0.05, 12), handleMat, hx, 1.02, sz * (lt / 2 + 0.03));
        neck.rotation.x = Math.PI / 2;
        const lever = part(new RoundedBoxGeometry(0.13, 0.018, 0.022, 2, 0.008), handleMat, hx - hs * 0.06, 1.02, sz * (lt / 2 + 0.055));
        void lever;
        if (o.entry && sz === side) {
          // olho mágico e fechadura
          const key = part(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 20), handleMat, hx, 0.88, sz * (lt / 2 + 0.006));
          key.rotation.x = Math.PI / 2;
        }
      }
      if (o.entry) {
        const eye = part(new THREE.CylinderGeometry(0.012, 0.012, lt + 0.01, 16), handleMat, 0, 1.55, 0);
        eye.rotation.x = Math.PI / 2;
      }
      // dobradiças
      for (const hy of [0.2, leafH / 2, leafH - 0.2]) {
        const h = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 12), handleMat);
        h.position.set(-hs * 0.002, hy, side * (lt / 2));
        pivot.add(h);
      }
      const openA = -hs * side * Math.PI * 0.49;
      const target = o.open === false ? 0 : openA;
      pivot.rotation.y = target;
      pivot.userData = { opening: o, openA };
      g.add(pivot);
      doorPivots.push(pivot);
    }
  }
}

// ---- abrir / fechar portas ----
function findOpening(wallId, oid) {
  const w = state.walls.find((x) => x.id === wallId);
  return w && w.openings.find((o) => o.id === oid);
}
function toggleDoor(tag) {
  const o = findOpening(tag.wallId, tag.oid);
  if (!o) return;
  o.open = o.open === false;
  save();
  history.list[history.i] = JSON.stringify(state); // não vira um passo de desfazer
  toast(o.open ? 'Porta aberta' : 'Porta fechada');
}
function animateDoors(dt) {
  let moving = false;
  for (const p of doorPivots) {
    const o = p.userData.opening;
    const target = o.open === false ? 0 : p.userData.openA;
    const d = target - p.rotation.y;
    if (Math.abs(d) < 0.002) {
      if (p.userData.moving) {
        p.rotation.y = target;
        p.userData.moving = false;
        contactDirty();
        rtDirty();
        giDirty();
      }
      continue;
    }
    p.userData.moving = moving = true;
    p.rotation.y += d * Math.min(1, dt * 7);
    shadowDirty();
  }
  return moving;
}
// porta na frente da câmera (modo andar)
function doorAhead() {
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  raycaster.far = 2.6;
  const hits = raycaster.intersectObjects([wallGroup], true);
  raycaster.far = Infinity;
  for (const h of hits) if (h.object.userData.door) return h.object.userData.door;
  // também acha a porta quando o usuário está no vão (folha ao lado)
  let best = null, bd = 1.6;
  const wp = new THREE.Vector3();
  for (const p of doorPivots) {
    p.getWorldPosition(wp);
    const d = Math.hypot(wp.x - camera.position.x, wp.z - camera.position.z);
    if (d < bd) {
      bd = d;
      best = { wallId: p.parent.userData.id, oid: p.userData.opening.id };
    }
  }
  return best;
}

function buildWalls() {
  contactDirty();
  doorPivots.length = 0;
  wallGroup.children.forEach(disposeGeo);
  wallGroup.clear();
  wallObjs.clear();
  for (const w of state.walls) {
    if (w.removed) continue;
    const g = buildWall(w);
    wallGroup.add(g);
    wallObjs.set(w.id, g);
  }
}

// =====================================================================
// CONSTRUÇÃO: MÓVEIS
// =====================================================================
const itemObjs = new Map();
// libera a memória de vídeo das malhas que saem da cena
function disposeGeo(o) {
  o?.traverse((m) => m.geometry?.dispose());
}
function buildItems() {
  contactDirty();
  itemGroup.children.forEach(disposeGeo);
  itemGroup.clear();
  itemObjs.clear();
  for (const it of state.items) addItemObj(it);
}
function addItemObj(it) {
  fitItem(it, state.walls, state.settings.wallHeight);
  const g = buildItem(it);
  itemGroup.add(g);
  itemObjs.set(it.id, g);
  return g;
}
function refreshItem(it) {
  contactDirty();
  const old = itemObjs.get(it.id);
  if (old) itemGroup.remove(old);
  disposeGeo(old);
  addItemObj(it);
  if (selection?.kind === 'item' && selection.id === it.id) updateSelBox();
}

// =====================================================================
// NOITE / LUZ
// =====================================================================
// uma lâmpada quente no teto de cada cômodo
function roomLights(k) {
  for (const r of state.rooms) {
    if (/laje/i.test(r.name)) continue;
    const [x, z] = polyCentroid(r.poly);
    const a = polyArea(r.poly);
    const l = new THREE.PointLight('#ffd29a', (1.2 + a * 0.35) * k, 0, 1.6);
    l.position.set(x, state.settings.wallHeight - 0.25, z);
    nightLights.add(l);
    if (view === 'walk') {
      // plafon no teto
      const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 24), mat('#fff4dc', 'emissive'));
      pl.position.set(x, state.settings.wallHeight - 0.015, z);
      nightLights.add(pl);
    }
  }
}
function applyLighting() {
  const night = state.settings.night;
  nightLights.clear();
  if (night) {
    scene.background = new THREE.Color('#1b2030');
    ground.material.color.set('#3a3a3f');
    hemi.intensity = 0.35;
    hemi.color.set('#9fb0ff');
    sun.intensity = 0.25;
    sun.color.set('#9fb0ff');
    scene.environmentIntensity = 0.12;
    roomLights(1);
  } else {
    scene.background = new THREE.Color(state.settings.bg);
    ground.material.color.set(new THREE.Color(state.settings.bg).multiplyScalar(0.92));
    hemi.intensity = 0.55;
    hemi.color.set('#eef3ff');
    sun.intensity = 3.4;
    sun.color.set('#ffe6c4');
    scene.environmentIntensity = 0.42;
    if (view === 'walk') roomLights(0.55); // lâmpadas acesas, mais fracas de dia
  }
  if (rt.on) {
    rtSky();
    hemi.intensity = 0; // o céu do path tracer já faz esse papel
    if (!night) sun.intensity = 4.2;
  } else if (rt.savedEnv) {
    scene.environment = rt.savedEnv;
    scene.backgroundIntensity = 1;
  }
  if (gi.active) {
    // a luz rebatida vem da grade de sondas: a luz "chapada" quase some
    hemi.intensity *= 0.18;
  }
  rtDirty();
  if (gi.night !== night) giDirty(); // só dia/noite muda a luz rebatida
  renderer.shadowMap.enabled = state.settings.shadows;
  sun.castShadow = state.settings.shadows;
  shadowDirty();
  scene.traverse((o) => {
    if (o.material) o.material.needsUpdate = true;
  });
  const nb = $('#night');
  nb.querySelector('i').textContent = night ? '🌙' : '☀️';
  nb.querySelector('span').textContent = night ? 'Noite' : 'Dia';
}

function rebuildAll() {
  rtDirty();
  updateCenter();
  const sz = B.getSize(new THREE.Vector2());
  contact.setArea(center.x, center.z, sz.x + 1.2, sz.y + 1.2);
  buildFloors();
  buildWalls();
  buildItems();
  applyLighting();
  buildLabels();
  syncCutBtn();
  if (selection) updateSelVisual();
}

// =====================================================================
// ETIQUETAS (HTML sobre o 3D)
// =====================================================================
const labelsEl = $('#labels');
let roomLabels = [];
let dimLabel = null;
let measureLabel = null;
function buildLabels() {
  labelsEl.querySelectorAll('.lbl.room').forEach((e) => e.remove());
  roomLabels = state.rooms.map((r) => {
    const el = document.createElement('div');
    el.className = 'lbl room';
    const [x, z] = polyCentroid(r.poly);
    el.innerHTML = `${esc(r.name)}<small>${polyArea(r.poly).toFixed(2).replace('.', ',')} m²</small>`;
    labelsEl.appendChild(el);
    return { el, pos: new THREE.Vector3(x, 0, z) };
  });
}
function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}
const tmpV = new THREE.Vector3();
function placeLabel(el, pos) {
  tmpV.copy(pos).project(camera);
  if (tmpV.z > 1 || tmpV.z < -1) {
    el.style.display = 'none';
    return;
  }
  el.style.display = '';
  const x = (tmpV.x * 0.5 + 0.5) * canvas.clientWidth;
  const y = (-tmpV.y * 0.5 + 0.5) * canvas.clientHeight;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
}
function updateLabels() {
  const show = state.settings.labels && view !== 'walk';
  // no 3D a etiqueta fica no topo das paredes, para não cair no cômodo da frente
  const ly = view === '3d' ? displayH(state.settings.wallHeight) + 0.05 : 0.05;
  for (const l of roomLabels) {
    l.pos.y = ly;
    if (!show) l.el.style.display = 'none';
    else placeLabel(l.el, l.pos);
  }
  if (dimLabel) {
    if (view === 'walk') dimLabel.el.style.display = 'none';
    else placeLabel(dimLabel.el, dimLabel.pos);
  }
  if (measureLabel) placeLabel(measureLabel.el, measureLabel.pos);
}

// =====================================================================
// VISÕES
// =====================================================================
const walk = { yaw: 0, pitch: 0, pos: new THREE.Vector3(), keys: new Set(), joy: new THREE.Vector2(), saved: null };

function setView(v) {
  if (v === view) return;
  shadowDirty();
  const prev = view;
  view = v;
  document.querySelectorAll('#views button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  document.body.classList.toggle('walk', v === 'walk');
  controls3d.enabled = v === '3d';
  controlsPlan.enabled = v === 'plan';
  ceilGroup.visible = v === 'walk';
  placeSun();
  if (v === 'walk' || prev === 'walk') applyLighting();
  rtDirty();
  if (v === 'plan') {
    camera = ortho;
    makePlanControls();
    controlsPlan.enabled = true;
    controlsPlan.target.set(center.x, 0, center.z);
    ortho.position.set(center.x, 40, center.z);
    ortho.zoom = 1;
    fitOrtho();
  } else if (v === '3d') {
    camera = persp;
    persp.fov = 45;
    if (prev === 'walk' && walk.saved) {
      persp.position.copy(walk.saved.pos);
      controls3d.target.copy(walk.saved.target);
    }
    persp.updateProjectionMatrix();
  } else if (v === 'walk') {
    camera = persp;
    walk.saved = { pos: persp.position.clone(), target: controls3d.target.clone() };
    const sala = state.rooms.find((r) => /sala/i.test(r.name)) || state.rooms[0];
    const [x, z] = sala ? polyCentroid(sala.poly) : [center.x, center.z];
    walk.pos.set(x, 1.6, z + 0.6);
    walk.yaw = 0; // olhando para a varanda
    walk.pitch = -0.08;
    persp.fov = 70;
    persp.updateProjectionMatrix();
    clearSelection();
    if (state.settings.cut !== 'full') {
      state.settings.cut = 'full';
      buildWalls();
      syncCutBtn();
    }
  }
  if (v === 'walk' && tool !== 'select') setTool('select');
  resize();
}
function fitOrtho() {
  const size = B.getSize(new THREE.Vector2());
  if (planPortrait) [size.x, size.y] = [size.y, size.x];
  const aspect = canvas.clientWidth / canvas.clientHeight;
  const pad = isPortrait() ? 1.12 : 1.25;
  let hh = (size.y * pad) / 2;
  let hw = hh * aspect;
  if (hw < (size.x * pad) / 2) {
    hw = (size.x * pad) / 2;
    hh = hw / aspect;
  }
  ortho.left = -hw;
  ortho.right = hw;
  ortho.top = hh;
  ortho.bottom = -hh;
  ortho.updateProjectionMatrix();
}

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  persp.aspect = w / h;
  persp.updateProjectionMatrix();
  if (view === 'plan' && isPortrait() !== planPortrait) {
    makePlanControls();
    controlsPlan.target.set(center.x, 0, center.z);
    ortho.zoom = 1;
    fitOrtho();
  } else if (view === 'plan') {
    const hh = (ortho.top - ortho.bottom) / 2;
    ortho.left = -hh * (w / h);
    ortho.right = hh * (w / h);
    ortho.updateProjectionMatrix();
  } else fitOrtho();
}
addEventListener('resize', resize);

// ---------- andar ----------
function walkStep(dt) {
  const f = new THREE.Vector2(0, 0);
  const k = walk.keys;
  if (k.has('KeyW') || k.has('ArrowUp')) f.y += 1;
  if (k.has('KeyS') || k.has('ArrowDown')) f.y -= 1;
  if (k.has('KeyA')) f.x -= 1;
  if (k.has('KeyD')) f.x += 1;
  if (k.has('ArrowLeft')) walk.yaw += dt * 1.8;
  if (k.has('ArrowRight')) walk.yaw -= dt * 1.8;
  f.x += walk.joy.x;
  f.y += walk.joy.y;
  if (f.lengthSq() > 1) f.normalize();
  const speed = 1.6 * (k.has('ShiftLeft') ? 2 : 1);
  const fwd = new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw));
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  walk.pos.addScaledVector(fwd, f.y * speed * dt).addScaledVector(right, f.x * speed * dt);
  collide(walk.pos, 0.22);
  persp.position.copy(walk.pos);
  const look = new THREE.Euler(walk.pitch, walk.yaw, 0, 'YXZ');
  persp.quaternion.setFromEuler(look);
}
function collide(p, r) {
  for (let pass = 0; pass < 2; pass++)
    for (const w of state.walls) {
      if (w.removed) continue;
      const ax = w.a[0], az = w.a[1], bx = w.b[0], bz = w.b[1];
      const dx = bx - ax, dz = bz - az;
      const len2 = dx * dx + dz * dz;
      if (len2 < 1e-6) continue;
      let t = ((p.x - ax) * dx + (p.z - az) * dz) / len2;
      t = Math.max(0, Math.min(1, t));
      const len = Math.sqrt(len2);
      const along = t * len;
      const inDoor = w.openings.some(
        (o) => (o.type === 'slide' || (o.type === 'door' && o.open !== false)) && along > o.at - o.w / 2 + 0.05 && along < o.at + o.w / 2 - 0.05
      );
      if (inDoor) continue;
      const cx = ax + dx * t, cz = az + dz * t;
      let ox = p.x - cx, oz = p.z - cz;
      const d = Math.hypot(ox, oz);
      const min = r + w.t / 2;
      if (d < min) {
        if (d < 1e-5) {
          ox = -dz / len;
          oz = dx / len;
        } else {
          ox /= d;
          oz /= d;
        }
        p.x = cx + ox * min;
        p.z = cz + oz * min;
      }
    }
}

// joystick
(() => {
  const joy = $('#joy');
  const knob = joy.querySelector('.knob');
  let pid = null;
  const R = 50;
  const move = (e) => {
    const rect = joy.getBoundingClientRect();
    let x = e.clientX - (rect.left + rect.width / 2);
    let y = e.clientY - (rect.top + rect.height / 2);
    const d = Math.hypot(x, y);
    if (d > R) {
      x = (x / d) * R;
      y = (y / d) * R;
    }
    knob.style.transform = `translate(${x}px, ${y}px)`;
    walk.joy.set(x / R, -y / R);
  };
  joy.addEventListener('pointerdown', (e) => {
    pid = e.pointerId;
    joy.setPointerCapture(pid);
    move(e);
    e.stopPropagation();
  });
  joy.addEventListener('pointermove', (e) => e.pointerId === pid && move(e));
  const end = (e) => {
    if (e.pointerId !== pid) return;
    pid = null;
    knob.style.transform = '';
    walk.joy.set(0, 0);
  };
  joy.addEventListener('pointerup', end);
  joy.addEventListener('pointercancel', end);
})();

// =====================================================================
// FERRAMENTAS E INTERAÇÃO
// =====================================================================
let tool = 'select';
let selection = null; // {kind, id, at?}
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function setNDC(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
}
function groundPoint(e) {
  setNDC(e);
  const p = new THREE.Vector3();
  return raycaster.ray.intersectPlane(groundPlane, p) ? p : null;
}
function pick(e, groups) {
  setNDC(e);
  const hits = raycaster.intersectObjects(groups, true);
  for (const h of hits) {
    const owner = h.object.userData.owner;
    if (owner) return { owner, point: h.point, object: h.object };
  }
  return null;
}

function setTool(t) {
  if (t === 'add') {
    openCatalog();
    return;
  }
  tool = t;
  document.querySelectorAll('#tools [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  draw.start = null;
  clearPreview();
  if (t !== 'measure') clearMeasure();
  if (t === 'wall') {
    clearSelection();
    showHint('Toque no ponto inicial da parede', true);
  } else if (t === 'measure') {
    clearSelection();
    showHint('Toque em 2 pontos para medir', true);
  } else hideHint();
}

// ---- seleção ----
let selBox = null;
function findSel(sel) {
  if (sel.kind === 'item') return state.items.find((i) => i.id === sel.id);
  if (sel.kind === 'wall') return state.walls.find((w) => w.id === sel.id && !w.removed);
  if (sel.kind === 'room') return state.rooms.find((r) => r.id === sel.id);
}
function select(kind, id, at) {
  clearSelVisual();
  selection = { kind, id, at };
  updateSelVisual();
  openPanelFor();
}
function clearSelection() {
  clearSelVisual();
  selection = null;
  closePanel();
}
function clearSelVisual() {
  if (selBox) {
    helperGroup.remove(selBox);
    selBox.geometry.dispose();
    selBox = null;
  }
  if (dimLabel) {
    dimLabel.el.remove();
    dimLabel = null;
  }
  for (const g of wallObjs.values()) g.userData.mat.emissive.set(0x000000);
  for (const m of roomMeshes.values()) m.material.emissive.set(0x000000);
}
function updateSelVisual() {
  clearSelVisual();
  if (!selection) return;
  const obj = findSel(selection);
  if (!obj) return;
  if (selection.kind === 'item') {
    updateSelBox();
  } else if (selection.kind === 'wall') {
    const g = wallObjs.get(selection.id);
    if (g) g.userData.mat.emissive.set('#5a2a10');
  } else if (selection.kind === 'room') {
    const m = roomMeshes.get(selection.id);
    if (m) m.material.emissive.set('#3a1a05');
  }
}
function updateSelBox() {
  const g = itemObjs.get(selection?.id);
  if (!g) return;
  if (!selBox) {
    selBox = new THREE.BoxHelper(g, 0xe8622a);
    selBox.material.depthTest = false;
    selBox.material.transparent = true;
    selBox.renderOrder = 999;
    helperGroup.add(selBox);
  }
  selBox.setFromObject(g);
  const it = state.items.find((i) => i.id === selection.id);
  if (!dimLabel) {
    const el = document.createElement('div');
    el.className = 'lbl dim';
    labelsEl.appendChild(el);
    dimLabel = { el, pos: new THREE.Vector3() };
  }
  dimLabel.el.textContent = `${fmt(it.w)} × ${fmt(it.d)} × ${fmt(it.h)} m`;
  const box = new THREE.Box3().setFromObject(g);
  dimLabel.pos.set((box.min.x + box.max.x) / 2, box.max.y + 0.25, (box.min.z + box.max.z) / 2);
}
const fmt = (n) => (+n).toFixed(2).replace('.', ',');

// ---- arrastar móveis ----
const drag = { active: false, id: null, off: new THREE.Vector3(), moved: false };
const pointers = new Map();
let down = null;

// Escuta na fase de captura do #app: roda antes do OrbitControls e pode
// impedir que a câmera gire quando o usuário arrasta um móvel.
$('#app').addEventListener('pointerdown', (e) => {
  if (e.target !== canvas) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size > 1) {
    // gesto com 2 dedos: cancela arraste
    if (drag.active) endDrag(false);
    down = null;
    return;
  }
  down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
  if (view === 'walk') {
    walk.look = { x: e.clientX, y: e.clientY, yaw: walk.yaw, pitch: walk.pitch };
    canvas.setPointerCapture(e.pointerId);
    return;
  }
  if (tool === 'select' && e.button === 0) {
    const hit = pick(e, [itemGroup]);
    if (hit) {
      const id = hit.owner.userData.id;
      const allowed = e.pointerType === 'mouse' || (selection?.kind === 'item' && selection.id === id);
      if (allowed) {
        const it = state.items.find((i) => i.id === id);
        const p = groundPoint(e);
        if (it && p) {
          drag.active = true;
          drag.id = id;
          drag.moved = false;
          drag.off.set(it.x - p.x, 0, it.z - p.z);
          controls3d.enabled = false;
          controlsPlan.enabled = false;
          canvas.setPointerCapture(e.pointerId);
          e.stopPropagation();
          if (!(selection?.kind === 'item' && selection.id === id)) select('item', id);
        }
      }
    }
  }
}, { capture: true });

canvas.addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (view === 'walk' && walk.look && pointers.size === 1) {
    const s = isTouch ? 0.006 : 0.004;
    walk.yaw = walk.look.yaw + (e.clientX - walk.look.x) * s;
    walk.pitch = THREE.MathUtils.clamp(walk.look.pitch + (e.clientY - walk.look.y) * s, -1.3, 1.3);
    return;
  }
  if (drag.active) {
    const p = groundPoint(e);
    if (!p) return;
    const it = state.items.find((i) => i.id === drag.id);
    let x = p.x + drag.off.x, z = p.z + drag.off.z;
    if (state.settings.snap) {
      x = Math.round(x / 0.05) * 0.05;
      z = Math.round(z / 0.05) * 0.05;
    }
    it.x = +x.toFixed(3);
    it.z = +z.toFixed(3);
    fitItem(it, state.walls, state.settings.wallHeight); // não entra na parede
    const g = itemObjs.get(it.id);
    g.position.x = it.x;
    g.position.z = it.z;
    drag.moved = true;
    contactDirty();
    updateSelBox();
    return;
  }
  if ((tool === 'wall' || tool === 'measure') && draw.start) {
    const p = snapPoint(groundPoint(e), draw.start);
    if (p) showPreview(draw.start, p);
  }
});

function endDrag(commitIt = true) {
  drag.active = false;
  controls3d.enabled = view === '3d';
  controlsPlan.enabled = view === 'plan';
  if (commitIt && drag.moved) {
    commit();
    if (panelKind === 'item') openPanelFor();
  }
}

canvas.addEventListener('pointerup', (e) => {
  pointers.delete(e.pointerId);
  if (view === 'walk') {
    walk.look = null;
    // toque rápido numa porta perto: abre/fecha
    if (down && down.id === e.pointerId && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8 && performance.now() - down.t < 400) {
      setNDC(e);
      raycaster.far = 3;
      const hits = raycaster.intersectObjects([wallGroup], true);
      raycaster.far = Infinity;
      const h = hits.find((x) => x.object.visible);
      if (h && h.object.userData.door) toggleDoor(h.object.userData.door);
    }
    down = null;
    return;
  }
  if (drag.active) {
    const wasMoved = drag.moved;
    endDrag(true);
    if (wasMoved) {
      down = null;
      return;
    }
  }
  if (!down || down.id !== e.pointerId) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const dt = performance.now() - down.t;
  down = null;
  if (moved > 8 || dt > 600) return;
  onTap(e);
});
canvas.addEventListener('pointercancel', (e) => {
  pointers.delete(e.pointerId);
  if (drag.active) endDrag(true);
  down = null;
  walk.look = null;
});

function onTap(e) {
  if (tool === 'wall') return wallTap(e);
  if (tool === 'measure') return measureTap(e);
  // selecionar
  const hit = pick(e, [itemGroup, wallGroup, floorGroup]);
  if (!hit) return clearSelection();
  if (hit.object.userData.door) return toggleDoor(hit.object.userData.door); // toque na porta abre/fecha
  const u = hit.owner.userData;
  if (u.kind === 'item') select('item', u.id);
  else if (u.kind === 'wall') {
    const w = state.walls.find((x) => x.id === u.id);
    select('wall', u.id, projectOnWall(w, hit.point));
  } else if (u.kind === 'room') select('room', u.id);
}
function projectOnWall(w, p) {
  const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
  const len = Math.hypot(dx, dz);
  return THREE.MathUtils.clamp(((p.x - w.a[0]) * dx + (p.z - w.a[1]) * dz) / len, 0, len);
}

// ---- desenhar parede / trena ----
const draw = { start: null, preview: null, marker: null };
function snapPoint(p, from) {
  if (!p) return null;
  let x = p.x, z = p.z;
  // ímã nas pontas das paredes
  let best = 0.25;
  for (const w of state.walls) {
    if (w.removed) continue;
    for (const q of [w.a, w.b]) {
      const d = Math.hypot(q[0] - x, q[1] - z);
      if (d < best) {
        best = d;
        x = q[0];
        z = q[1];
      }
    }
  }
  if (best === 0.25) {
    x = Math.round(x / 0.05) * 0.05;
    z = Math.round(z / 0.05) * 0.05;
    if (from) {
      // trava reta (horizontal / vertical)
      const dx = x - from.x, dz = z - from.z;
      const ang = Math.abs(Math.atan2(dz, dx));
      const tol = deg(9);
      if (ang < tol || Math.abs(ang - Math.PI) < tol) z = from.z;
      else if (Math.abs(ang - Math.PI / 2) < tol) x = from.x;
    }
  }
  return new THREE.Vector3(+x.toFixed(3), 0, +z.toFixed(3));
}
function showPreview(a, b) {
  clearPreview(true);
  const len = a.distanceTo(b);
  const isWall = tool === 'wall';
  const geo = new THREE.BoxGeometry(Math.max(len, 0.01), isWall ? 0.6 : 0.03, isWall ? 0.1 : 0.03);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xe8622a, transparent: true, opacity: 0.7, depthTest: false }));
  m.renderOrder = 998;
  m.position.set((a.x + b.x) / 2, isWall ? 0.3 : 0.05, (a.z + b.z) / 2);
  m.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
  helperGroup.add(m);
  draw.preview = m;
  if (!measureLabel) {
    const el = document.createElement('div');
    el.className = 'lbl measure';
    labelsEl.appendChild(el);
    measureLabel = { el, pos: new THREE.Vector3() };
  }
  measureLabel.el.textContent = fmt(len) + ' m';
  measureLabel.pos.set((a.x + b.x) / 2, 0.7, (a.z + b.z) / 2);
}
function clearPreview(keepMarker) {
  if (draw.preview) {
    helperGroup.remove(draw.preview);
    draw.preview = null;
  }
  if (!keepMarker && draw.marker) {
    helperGroup.remove(draw.marker);
    draw.marker = null;
  }
  if (!keepMarker && measureLabel && tool !== 'measure') {
    measureLabel.el.remove();
    measureLabel = null;
  }
}
function clearMeasure() {
  if (measureLabel) {
    measureLabel.el.remove();
    measureLabel = null;
  }
  clearPreview();
}
function setMarker(p) {
  if (draw.marker) helperGroup.remove(draw.marker);
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 10), new THREE.MeshBasicMaterial({ color: 0xe8622a, depthTest: false }));
  m.renderOrder = 999;
  m.position.set(p.x, 0.05, p.z);
  helperGroup.add(m);
  draw.marker = m;
}
function wallTap(e) {
  const p = snapPoint(groundPoint(e), draw.start);
  if (!p) return;
  if (!draw.start) {
    draw.start = p;
    setMarker(p);
    showHint('Toque no ponto final', true);
    return;
  }
  if (p.distanceTo(draw.start) < 0.1) return;
  const w = {
    id: newId('w'),
    a: [draw.start.x, draw.start.z],
    b: [p.x, p.z],
    t: 0.1,
    ext: false,
    shaft: false,
    glass: false,
    h: null,
    color: null,
    removed: false,
    openings: [],
  };
  state.walls.push(w);
  buildWalls();
  commit('Parede criada');
  clearPreview(true);
  if (measureLabel) {
    measureLabel.el.remove();
    measureLabel = null;
  }
  draw.start = p;
  setMarker(p);
  showHint('Continue a parede ou toque em Concluir', true);
}
function measureTap(e) {
  const p = snapPoint(groundPoint(e), draw.start);
  if (!p) return;
  if (!draw.start || draw.preview?.userData.done) {
    clearMeasure();
    draw.start = p;
    setMarker(p);
    showHint('Toque no segundo ponto', true);
    return;
  }
  showPreview(draw.start, p);
  draw.preview.userData.done = true;
  draw.start = null;
  showHint('Toque de novo para outra medida', true);
}

// ---- dica ----
function showHint(text, withDone) {
  const h = $('#hint');
  h.innerHTML = '';
  const s = document.createElement('span');
  s.textContent = text;
  h.appendChild(s);
  if (withDone) {
    const b = document.createElement('button');
    b.textContent = 'Concluir';
    b.onclick = () => setTool('select');
    h.appendChild(b);
  }
  h.classList.add('show');
}
function hideHint() {
  $('#hint').classList.remove('show');
}
let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 1800);
}

// =====================================================================
// PAINEL
// =====================================================================
const panel = $('#panel');
const pbody = $('#pbody');
let panelKind = null;
function openPanel(title, kind, tall = false) {
  $('#ptitle').textContent = title;
  panelKind = kind;
  pbody.innerHTML = '';
  panel.classList.add('open');
  panel.classList.toggle('tall', tall);
  return pbody;
}
function closePanel() {
  panel.classList.remove('open');
  panelKind = null;
}
$('#pclose').onclick = () => {
  if (panelKind === 'item' || panelKind === 'wall' || panelKind === 'room') clearSelection();
  else closePanel();
};

// helpers de UI
function el(tag, props = {}, kids = []) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  for (const k of [].concat(kids)) if (k != null) e.append(k);
  return e;
}
function sec(t) {
  return el('div', { className: 'sec', textContent: t });
}
function btn(text, onclick, cls = '', title = '') {
  return el('button', { className: 'btn ' + cls, textContent: text, onclick, ...(title ? { title, ariaLabel: title } : {}) });
}
function btns(...b) {
  return el('div', { className: 'btns' }, b);
}
function slider(label, value, min, max, step, onInput, onChange, unit = 'm') {
  const val = el('span', { className: 'val' });
  const show = (v) => (val.textContent = unit === '°' ? `${Math.round(v)}°` : `${fmt(v)} ${unit}`);
  const inp = el('input', { type: 'range', min, max, step, value });
  show(value);
  inp.oninput = () => {
    show(+inp.value);
    onInput(+inp.value);
  };
  inp.onchange = () => onChange && onChange(+inp.value);
  return el('div', { className: 'row' }, [el('label', { textContent: label }), inp, val]);
}
const PALETTE = ['#ffffff', '#efe9df', '#e6d5bf', '#d9c7a8', '#c9a27a', '#a0704b', '#6b4a32', '#3b2f28', '#2b2b2b', '#7d8a8f', '#9fc3c7', '#2f4f7f', '#6f7259', '#4f7a3a', '#c4622d', '#e8622a', '#d8b25c', '#c0533b', '#e7b7b0', '#8a6fa8'];
function colorRow(label, value, onPick) {
  const inp = el('input', { type: 'color', value: toHex(value) });
  inp.oninput = () => onPick(inp.value, false);
  inp.onchange = () => onPick(inp.value, true);
  const sw = el(
    'div',
    { className: 'swatches' },
    PALETTE.map((c) => {
      const b = el('button', { className: 'sw', title: c, ariaLabel: 'Cor ' + c });
      b.style.background = c;
      b.onclick = () => {
        inp.value = c;
        onPick(c, true);
      };
      return b;
    })
  );
  return el('div', {}, [el('div', { className: 'row' }, [el('label', { textContent: label }), inp]), sw]);
}
function toHex(c) {
  return '#' + new THREE.Color(c).getHexString();
}

function openPanelFor() {
  if (!selection) return closePanel();
  const obj = findSel(selection);
  if (!obj) return clearSelection();
  if (selection.kind === 'item') itemPanel(obj);
  else if (selection.kind === 'wall') wallPanel(obj);
  else roomPanel(obj);
}

// ---- painel do móvel ----
function itemPanel(it) {
  const def = CATALOG_BY_TYPE[it.type];
  const b = openPanel(`${def.icon} ${def.label}`, 'item');
  const live = () => refreshItem(it);
  const rot = (d) => {
    it.rot = (((it.rot || 0) + d) % 360 + 360) % 360;
    itemObjs.get(it.id).rotation.y = deg(it.rot);
    updateSelBox();
    commit();
    itemPanel(it);
  };
  b.append(
    btns(btn('⟲ 90°', () => rot(90)), btn('⟲ 15°', () => rot(15)), btn('⟳ 15°', () => rot(-15)), btn('⟳ 90°', () => rot(-90))),
    btns(
      btn('Duplicar', () => duplicateItem(it), 'grow'),
      btn('Excluir', () => deleteItem(it), 'danger grow')
    ),
    sec('Tamanho'),
    slider('Largura', it.w, 0.1, Math.max(4, def.w * 2), 0.01, (v) => ((it.w = v), live()), () => commit()),
    slider('Profundidade', it.d, 0.02, Math.max(3, def.d * 2), 0.01, (v) => ((it.d = v), live()), () => commit()),
    slider('Altura', it.h, 0.01, Math.max(3, def.h * 2), 0.01, (v) => ((it.h = v), live()), () => commit()),
    slider('Altura do chão', it.elev || 0, 0, 2.6, 0.01, (v) => {
      it.elev = v;
      itemObjs.get(it.id).position.y = v;
      updateSelBox();
    }, () => commit()),
    slider('Rotação', it.rot || 0, 0, 359, 1, (v) => {
      it.rot = v;
      itemObjs.get(it.id).rotation.y = deg(v);
      updateSelBox();
    }, () => commit(), '°'),
    sec('Cores'),
    colorRow('Cor principal', it.c1, (c, done) => {
      it.c1 = c;
      live();
      if (done) commit();
    }),
    colorRow('Cor secundária', it.c2, (c, done) => {
      it.c2 = c;
      live();
      if (done) commit();
    }),
    btns(btn('Tamanho e cor originais', () => {
      Object.assign(it, { w: def.w, d: def.d, h: def.h, c1: def.c1, c2: def.c2 });
      live();
      commit();
      itemPanel(it);
    })),
    el('p', { className: 'note', textContent: isTouch ? 'Dica: com o móvel selecionado, arraste ele com 1 dedo.' : 'Dica: arraste o móvel com o mouse. Atalhos: R gira, Delete exclui, Ctrl+D duplica.' })
  );
}
function duplicateItem(it) {
  const c = { ...it, id: newId('i'), x: it.x + 0.3, z: it.z + 0.3 };
  state.items.push(c);
  addItemObj(c);
  commit('Duplicado');
  select('item', c.id);
}
function deleteItem(it) {
  state.items = state.items.filter((i) => i.id !== it.id);
  const g = itemObjs.get(it.id);
  if (g) itemGroup.remove(g);
  disposeGeo(g);
  itemObjs.delete(it.id);
  clearSelection();
  commit('Móvel excluído');
}

// ---- painel da parede ----
function wallPanel(w) {
  const len = wallLen(w);
  const b = openPanel(w.shaft ? 'Shaft (tubulação)' : w.ext ? 'Parede externa' : 'Parede', 'wall');
  const H = w.h ?? state.settings.wallHeight;
  const rebuild = () => {
    buildWalls();
    updateSelVisual();
  };
  b.append(el('div', { className: 'info' }, ['Comprimento: ', el('b', { textContent: fmt(len) + ' m' }), ' · Espessura: ', el('b', { textContent: fmt(w.t) + ' m' })]));
  if (w.shaft) {
    b.append(el('p', { className: 'note', textContent: 'O shaft leva canos do prédio. Ele não pode sair.' }));
  } else {
    b.append(
      btns(btn('🔨 Derrubar parede', () => {
        w.removed = true;
        clearSelection();
        buildWalls();
        commit('Parede derrubada. Use ↶ para voltar.');
      }, 'danger grow'))
    );
  }
  if (!w.glass) {
    b.append(
      sec('Aparência'),
      colorRow('Cor', w.color || state.settings.wallColor, (c, done) => {
        w.color = c;
        wallObjs.get(w.id).userData.mat.color.set(c);
        if (done) commit();
      }),
      sec('Textura'),
      texButtons(wallTexOf(w), (k) => {
        w.tex = k;
        rebuild();
        commit();
        wallPanel(w);
      }),
      btns(btn('Usar cor e textura em todas as paredes', () => {
        state.settings.wallColor = w.color || state.settings.wallColor;
        state.settings.wallTex = wallTexOf(w);
        for (const x of state.walls) {
          x.color = null;
          x.tex = null;
        }
        rebuild();
        commit('Aplicado em todas');
      })),
      sec('Altura'),
      btns(
        btn('Inteira', () => ((w.h = null), rebuild(), commit(), wallPanel(w)), w.h == null ? 'on' : ''),
        btn('Meia parede', () => ((w.h = 1.1), rebuild(), commit(), wallPanel(w)), w.h === 1.1 ? 'on' : '')
      ),
      slider('Altura', H, 0.2, state.settings.wallHeight, 0.05, (v) => ((w.h = v), rebuild()), () => commit()),
      slider('Espessura', w.t, 0.05, 0.4, 0.01, (v) => ((w.t = v), rebuild()), () => commit())
    );
    if (!w.shaft) {
      const at = THREE.MathUtils.clamp(selection.at ?? len / 2, 0.45, Math.max(0.45, len - 0.45));
      b.append(
        sec('Portas e janelas'),
        el('p', { className: 'note', textContent: 'A porta ou janela entra no ponto onde você tocou na parede.' }),
        btns(
          btn('+ Porta', () => addOpening(w, 'door', at), 'grow'),
          btn('+ Janela', () => addOpening(w, 'window', at), 'grow'),
          btn('+ Porta de vidro', () => addOpening(w, 'slide', at), 'grow'),
          btn('+ Grade de ventilação', () => addOpening(w, 'vent', at), 'grow')
        )
      );
      for (const o of w.openings) {
        const name = { door: '🚪 Porta', window: '🪟 Janela', slide: '🔲 Porta de vidro', vent: '▤ Grade de ventilação' }[o.type];
        b.append(
          el('div', { className: 'list-item' }, [
            el('span', { textContent: `${name} · ${fmt(o.w)} m` }),
            o.type === 'door' ? btn('↔', () => ((o.flip = !o.flip), rebuild(), commit()), '', 'Abrir para o outro lado') : null,
            o.type === 'door' ? btn('⇆', () => ((o.hinge = o.hinge === 'b' ? 'a' : 'b'), rebuild(), commit()), '', 'Trocar o lado da dobradiça') : null,
            btn('✕', () => {
              w.openings = w.openings.filter((x) => x !== o);
              rebuild();
              commit();
              wallPanel(w);
            }, 'danger'),
          ]),
          slider('Largura', o.w, 0.4, Math.min(3.5, len), 0.05, (v) => ((o.w = v), rebuild()), () => commit()),
          slider('Posição', o.at, o.w / 2, len - o.w / 2, 0.01, (v) => ((o.at = v), rebuild()), () => commit())
        );
        if (o.type === 'window' || o.type === 'vent')
          b.append(
            slider('Peitoril', o.sill, 0, 2, 0.05, (v) => ((o.sill = v), rebuild()), () => commit()),
            slider('Altura janela', o.oh, 0.3, 2.4, 0.05, (v) => ((o.oh = v), rebuild()), () => commit())
          );
      }
    }
  } else {
    b.append(el('p', { className: 'note', textContent: 'Guarda-corpo de vidro da varanda.' }));
  }
  if (w.ext && !w.shaft) b.append(el('p', { className: 'note', textContent: 'Atenção: no prédio real as paredes são de concreto e o memorial não permite reforma. Aqui é só para simular.' }));
}
function texButtons(current, onPick) {
  return el(
    'div',
    { className: 'floors' },
    Object.entries(WALLS).map(([k, t]) => btn(t.label, () => onPick(k), current === k ? 'on' : ''))
  );
}
function addOpening(w, type, at) {
  const len = wallLen(w);
  const width = type === 'door' ? 0.8 : type === 'window' ? 1.2 : type === 'vent' ? 0.6 : 1.6;
  const ww = Math.min(width, len - 0.1);
  const o = {
    id: newId('o'),
    type,
    at: THREE.MathUtils.clamp(at, ww / 2 + 0.05, len - ww / 2 - 0.05),
    w: ww,
    sill: type === 'window' ? 1.0 : type === 'vent' ? 0.3 : 0,
    oh: type === 'window' ? 1.2 : type === 'vent' ? 0.9 : type === 'slide' ? 2.15 : 2.1,
  };
  w.openings.push(o);
  buildWalls();
  updateSelVisual();
  commit({ window: 'Janela adicionada', vent: 'Grade adicionada' }[type] || 'Porta adicionada');
  wallPanel(w);
}

// ---- painel do cômodo ----
function roomPanel(r) {
  const b = openPanel('Cômodo', 'room');
  const name = el('input', { type: 'text', value: r.name });
  name.onchange = () => {
    r.name = name.value.trim() || r.name;
    buildLabels();
    commit();
  };
  const mesh = roomMeshes.get(r.id);
  b.append(
    el('div', { className: 'row' }, [el('label', { textContent: 'Nome' }), name]),
    el('div', { className: 'info' }, ['Área: ', el('b', { textContent: fmt(polyArea(r.poly)) + ' m²' })]),
    sec('Piso'),
    el(
      'div',
      { className: 'floors' },
      Object.entries(FLOORS).map(([k, f]) =>
        btn(f.label, () => {
          r.floor = k;
          buildFloors();
          updateSelVisual();
          commit();
          roomPanel(r);
        }, r.floor === k ? 'on' : '')
      )
    ),
    colorRow('Cor do piso', r.color, (c, done) => {
      r.color = c;
      mesh.material.color.set(c);
      if (done) commit();
    }),
    btns(btn('Usar este piso em todo o apê', () => {
      for (const x of state.rooms) if (!/laje/i.test(x.name)) Object.assign(x, { floor: r.floor, color: r.color });
      buildFloors();
      updateSelVisual();
      commit('Piso aplicado');
    })),
    sec('Paredes do cômodo'),
    colorRow('Pintar paredes', state.settings.wallColor, (c, done) => {
      for (const w of wallsOfRoom(r)) {
        w.color = c;
        wallObjs.get(w.id)?.userData.mat.color.set(c);
      }
      if (done) commit();
    }),
    texButtons(null, (k) => {
      for (const w of wallsOfRoom(r)) w.tex = k;
      buildWalls();
      updateSelVisual();
      commit('Textura aplicada');
    }),
    el('p', { className: 'note', textContent: 'Muda as paredes em volta deste cômodo (os dois lados da parede).' })
  );
  if (officeItems(r.id).length) {
    b.append(
      sec('Uso do cômodo'),
      btns(btn(r.office ? '🛏️ Voltar a ser quarto' : '💼 Transformar em escritório', () => setOffice(r, !r.office), 'grow')),
      el('p', { className: 'note', textContent: r.office ? 'Volta a cama e o guarda-roupa. Os móveis do escritório saem.' : 'Troca os móveis por mesa, cadeira, estante e sofá-cama. Os móveis do quarto saem.' })
    );
  }
}
const ROOM_NAMES = Object.fromEntries(defaultRooms().map((r) => [r.id, r.name]));
function setOffice(r, on) {
  state.items = state.items.filter((it) => !pointInPoly(it.x, it.z, r.poly));
  const list = on ? officeItems(r.id) : bedroomItems(r.id);
  for (const it of list) state.items.push(mkItem(it, newId('i')));
  r.office = on;
  if (on) {
    r.bedName = r.name;
    r.name = 'Escritório';
  } else r.name = r.bedName || ROOM_NAMES[r.id] || r.name;
  buildItems();
  buildLabels();
  contactDirty();
  commit(on ? 'Agora é escritório' : 'Agora é quarto');
  roomPanel(r);
}
function wallsOfRoom(r) {
  const res = [];
  const n = r.poly.length;
  for (const w of state.walls) {
    if (w.removed || w.glass) continue;
    const mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2;
    for (let i = 0; i < n; i++) {
      const [x1, z1] = r.poly[i];
      const [x2, z2] = r.poly[(i + 1) % n];
      const dx = x2 - x1, dz = z2 - z1;
      const len2 = dx * dx + dz * dz;
      let t = ((mx - x1) * dx + (mz - z1) * dz) / len2;
      if (t < -0.02 || t > 1.02) continue;
      const d = Math.hypot(mx - (x1 + dx * t), mz - (z1 + dz * t));
      // paralela e próxima
      const wdx = w.b[0] - w.a[0], wdz = w.b[1] - w.a[1];
      const cross = Math.abs(wdx * dz - wdz * dx) / (Math.hypot(wdx, wdz) * Math.sqrt(len2));
      if (d < 0.2 && cross < 0.1) {
        res.push(w);
        break;
      }
    }
  }
  return res;
}

// ---- catálogo ----
let catTab = CATALOG[0].cat;
function openCatalog() {
  clearSelVisual();
  selection = null;
  const b = openPanel('Adicionar móvel', 'catalog', true);
  const cats = [...new Set(CATALOG.map((c) => c.cat))];
  const tabs = el(
    'div',
    { className: 'tabs' },
    cats.map((c) => {
      const t = btn(c, () => {
        catTab = c;
        openCatalog();
      });
      if (c === catTab) t.classList.add('on');
      return t;
    })
  );
  const grid = el(
    'div',
    { className: 'grid' },
    CATALOG.filter((c) => c.cat === catTab).map((c) =>
      el('button', { className: 'cat-item', onclick: () => addFromCatalog(c) }, [el('i', { textContent: c.icon }), el('span', { textContent: c.label })])
    )
  );
  b.append(tabs, grid, el('p', { className: 'note', textContent: 'O móvel aparece no meio da tela. Depois é só arrastar.' }));
}
function addFromCatalog(c) {
  // ponto no chão no centro da tela
  raycaster.setFromCamera(new THREE.Vector2(0, view === 'walk' ? -0.3 : 0), camera);
  const p = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, p) || !B.containsPoint(new THREE.Vector2(p.x, p.z))) p.copy(center);
  // põe no meio do cômodo que está no centro da tela
  const room = state.rooms.find((r) => pointInPoly(p.x, p.z, r.poly));
  if (room && view !== 'walk') {
    const [cx, cz] = polyCentroid(room.poly);
    if (pointInPoly(cx, cz, room.poly)) p.set(cx, 0, cz);
  }
  const it = {
    id: newId('i'),
    type: c.type,
    x: +p.x.toFixed(2),
    z: +p.z.toFixed(2),
    rot: 0,
    w: c.w,
    d: c.d,
    h: c.h,
    c1: c.c1 ?? '#cccccc',
    c2: c.c2 ?? '#555555',
    elev: c.elev ?? 0,
  };
  state.items.push(it);
  addItemObj(it);
  commit(`${c.label} adicionado`);
  if (tool !== 'select') setTool('select');
  select('item', it.id);
}

// ---- ajustes ----
function settingsPanel() {
  clearSelVisual();
  selection = null;
  const s = state.settings;
  const b = openPanel('Ajustes', 'settings', true);
  const removed = state.walls.filter((w) => w.removed).length;
  b.append(
    sec('Projeto'),
    btns(
      btn('💾 Baixar projeto', exportJSON, 'grow'),
      btn('📂 Abrir projeto', () => $('#file').click(), 'grow')
    ),
    btns(btn('📷 Foto da tela', screenshot, 'grow')),
    sec('Paredes'),
    colorRow('Cor padrão', s.wallColor, (c, done) => {
      s.wallColor = c;
      for (const [id, g] of wallObjs) {
        const w = state.walls.find((x) => x.id === id);
        if (!w.color) g.userData.mat.color.set(c);
      }
      if (done) commit();
    }),
    sec('Textura das paredes'),
    texButtons(s.wallTex, (k) => {
      s.wallTex = k;
      for (const w of state.walls) w.tex = null;
      buildWalls();
      commit();
      settingsPanel();
    }),
    slider('Pé-direito', s.wallHeight, 2.2, 3.5, 0.05, (v) => {
      s.wallHeight = v;
      buildWalls();
    }, () => {
      buildFloors();
      applyLighting();
      commit();
    }),
    btns(
      btn(`Levantar paredes derrubadas (${removed})`, () => {
        state.walls.forEach((w) => (w.removed = false));
        buildWalls();
        commit('Paredes de volta');
        settingsPanel();
      }, 'grow')
    ),
    sec('Qualidade da imagem'),
    btns(
      ...Object.entries(QUALITY).map(([k, q]) =>
        btn(q.label, () => {
          s.quality = k;
          applyQuality();
          commit();
          settingsPanel();
        }, (s.quality === k ? 'on ' : '') + 'grow')
      )
    ),
    el('p', {
      className: 'note',
      textContent: 'Leve: para celular simples, com sombra de contato pré-calculada. Alto: adiciona sombra de contato em tempo real (GTAO). ✨ Realista: path tracing, só para computador com boa placa de vídeo.',
    }),
    sec('Visual'),
    colorRow('Cor do fundo', s.bg, (c, done) => {
      s.bg = c;
      applyLighting();
      if (done) commit();
    }),
    btns(
      btn(s.shadows ? 'Sombras: ligadas' : 'Sombras: desligadas', () => {
        s.shadows = !s.shadows;
        applyLighting();
        commit();
        settingsPanel();
      }, s.shadows ? 'on' : ''),
      btn(s.snap ? 'Ímã de 5 cm: ligado' : 'Ímã de 5 cm: desligado', () => {
        s.snap = !s.snap;
        commit();
        settingsPanel();
      }, s.snap ? 'on' : '')
    ),
    sec('Começar de novo'),
    btns(
      btn('Tirar todos os móveis', () => {
        state.items = [];
        buildItems();
        commit('Apê vazio');
      }, 'grow'),
      btn('Voltar ao original', () => {
        if (!confirm('Voltar ao apê original? Você pode desfazer com ↶.')) return;
        const keep = state.settings;
        state = freshState();
        state.settings.shadows = keep.shadows;
        rebuildAll();
        commit('Apê original');
        settingsPanel();
      }, 'danger grow')
    ),
    el('p', {
      className: 'note',
      innerHTML:
        'Tudo fica salvo neste aparelho. Use <b>Baixar projeto</b> para levar para outro aparelho.<br><br>' +
        '<b>Atalhos:</b> 1/2/3 visões · V mover · A móveis · W parede · M trena · C altura das paredes · N noite · R girar · Delete excluir · Ctrl+D duplicar · Ctrl+Z desfazer · Esc cancelar.<br><br>' +
        'Planta baseada no folheto (tipo 3 quartos, ~63 m²). Medidas aproximadas.',
    })
  );
}
function exportJSON() {
  const blob = new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: 'meu-ape-3d.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('#file').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const s = JSON.parse(await f.text());
    if (!s.walls || !s.rooms || !s.items) throw new Error('arquivo inválido');
    state = s;
    state.version ??= 1;
    if (!migrate(state)) throw new Error('versão desconhecida');
    rebuildAll();
    commit('Projeto aberto');
    clearSelection();
  } catch (err) {
    toast('Não deu para abrir: ' + err.message);
  }
  e.target.value = '';
};
function screenshot() {
  labelsEl.style.display = 'none';
  const vis = helperGroup.visible;
  helperGroup.visible = false;
  renderFrame();
  const url = canvas.toDataURL('image/png');
  helperGroup.visible = vis;
  labelsEl.style.display = '';
  el('a', { href: url, download: 'meu-ape-3d.png' }).click();
  toast('Foto salva');
}

// =====================================================================
// BOTÕES
// =====================================================================
document.querySelectorAll('#views button').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
document.querySelectorAll('#tools [data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
$('#undo').onclick = undo;
$('#redo').onclick = redo;
$('#settings').onclick = () => (panelKind === 'settings' ? closePanel() : settingsPanel());

const CUTS = { full: ['Inteira', 'low'], low: ['Baixa', 'none'], none: ['Sem', 'full'] };
function syncCutBtn() {
  $('#cut span').textContent = CUTS[state.settings.cut][0];
}
$('#cut').onclick = () => {
  if (view === 'walk') return;
  state.settings.cut = CUTS[state.settings.cut][1];
  buildWalls();
  updateSelVisual();
  syncCutBtn();
  save();
};
$('#night').onclick = () => {
  state.settings.night = !state.settings.night;
  applyLighting();
  save();
};
$('#labelsBtn').onclick = () => {
  state.settings.labels = !state.settings.labels;
  $('#labelsBtn').classList.toggle('on', state.settings.labels);
  save();
};

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const k = e.code;
  if (view === 'walk') walk.keys.add(k);
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && k === 'KeyZ') {
    e.preventDefault();
    e.shiftKey ? redo() : undo();
    return;
  }
  if (ctrl && k === 'KeyY') {
    e.preventDefault();
    redo();
    return;
  }
  const it = selection?.kind === 'item' ? findSel(selection) : null;
  if (ctrl && k === 'KeyD' && it) {
    e.preventDefault();
    duplicateItem(it);
    return;
  }
  if (ctrl) return;
  if (k === 'Escape') {
    if (tool !== 'select') setTool('select');
    else clearSelection();
  } else if ((k === 'Delete' || k === 'Backspace') && it) deleteItem(it);
  else if (k === 'KeyR' && it) {
    it.rot = ((it.rot || 0) + (e.shiftKey ? -90 : 90) + 360) % 360;
    itemObjs.get(it.id).rotation.y = deg(it.rot);
    updateSelBox();
    commit();
    itemPanel(it);
  } else if (view === 'walk') return;
  else if (k === 'Digit1') setView('3d');
  else if (k === 'Digit2') setView('plan');
  else if (k === 'Digit3') setView('walk');
  else if (k === 'KeyV') setTool('select');
  else if (k === 'KeyA') setTool('add');
  else if (k === 'KeyW') setTool('wall');
  else if (k === 'KeyM') setTool('measure');
  else if (k === 'KeyC') $('#cut').click();
  else if (k === 'KeyN') $('#night').click();
  else if (k === 'KeyP') toggleRealistic();
  else if (k === 'KeyL') $('#labelsBtn').click();
});
addEventListener('keyup', (e) => walk.keys.delete(e.code));
addEventListener('keydown', (e) => {
  if (view === 'walk' && e.code === 'Escape') setView('3d');
  if (view === 'walk' && e.code === 'KeyP') toggleRealistic();
  if (view === 'walk' && e.code === 'KeyE') {
    const d = doorAhead();
    if (d) toggleDoor(d);
  }
  if (view === 'walk' && e.code === 'Digit1') setView('3d');
  if (view === 'walk' && e.code === 'Digit2') setView('plan');
});

// =====================================================================
// MODO REALISTA (path tracing na GPU do aparelho)
// =====================================================================
// A imagem é calculada com raios de luz que quicam nas superfícies:
// luz indireta, sombras suaves, reflexos. Fica mais limpa a cada amostra.
const rt = { on: false, pt: null, loading: false, dirty: true, changedAt: 0, lastCam: new THREE.Matrix4(), sky: null, savedBg: null, savedEnv: null };
function rtDirty() {
  contactDirty();
  rt.dirty = true;
  rt.changedAt = performance.now();
}
async function toggleRealistic() {
  if (rt.loading) return;
  if (rt.on) {
    rt.on = false;
    scene.environment = rt.savedEnv;
    applyLighting();
    syncRtBtn();
    return;
  }
  if (view === 'plan') setView('3d');
  if (isTouch && !confirm('O modo Realista (path tracing) é pesado e pode travar celular ou tablet. Ligar mesmo assim?')) return;
  rt.loading = true;
  syncRtBtn();
  try {
    if (!rt.pt) {
      const { WebGLPathTracer, GradientEquirectTexture } = await import('../vendor/pathtracer.js');
      rt.pt = new WebGLPathTracer(renderer);
      rt.pt.bounces = isTouch ? 4 : 6;
      rt.pt.transmissiveBounces = 6;
      rt.pt.filterGlossyFactor = 0.5;
      rt.pt.minSamples = 2;
      rt.pt.renderDelay = 60;
      rt.pt.fadeDuration = 400;
      rt.pt.dynamicLowRes = true;
      rt.pt.lowResScale = 0.3;
      rt.pt.renderScale = isTouch ? 0.6 : 1;
      rt.pt.tiles.set(isTouch ? 3 : 2, isTouch ? 3 : 2);
      rt.sky = new GradientEquirectTexture();
      rt.savedEnv = scene.environment;
    }
    rt.on = true;
    applyLighting();
    rtDirty();
    rt.changedAt = 0;
  } catch (err) {
    console.error(err);
    toast('Este aparelho não aguenta o modo realista');
  }
  rt.loading = false;
  syncRtBtn();
}
function rtSky() {
  // céu em degradê: ilumina pelas janelas como luz natural
  const night = state.settings.night;
  rt.sky.topColor.set(night ? '#0b1020' : '#bcd6ff');
  rt.sky.bottomColor.set(night ? '#1a1a1f' : new THREE.Color(state.settings.bg).multiplyScalar(0.9));
  rt.sky.exponent = 2;
  rt.sky.update();
  scene.environment = rt.sky;
  scene.background = rt.sky;
  scene.environmentIntensity = night ? 0.15 : 1.0;
  scene.backgroundIntensity = night ? 0.4 : 1.0;
}
function syncRtBtn() {
  const b = $('#rtBtn');
  b.classList.toggle('on', rt.on);
  b.querySelector('span').textContent = rt.loading ? 'Carregando' : 'Realista';
  $('#rtInfo').classList.toggle('show', rt.on);
}
function rtFrame() {
  if (!rt.on || !rt.pt || camera !== persp || drag.active) return false;
  const now = performance.now();
  if (rt.dirty) {
    // espera o usuário parar de mexer antes de recalcular a cena
    if (now - rt.changedAt < 300) return false;
    helperGroup.visible = false;
    contact.group.visible = false; // o path tracer calcula a sombra de verdade
    scene.updateMatrixWorld(true);
    // o path tracer só entende 1 material por malha: divide as malhas com
    // vários materiais (paredes, tapete) em partes, só durante a leitura
    const multi = [];
    scene.traverseVisible((o) => {
      if (o.isMesh && Array.isArray(o.material)) multi.push(o);
    });
    const parts = [];
    for (const o of multi) {
      const src = o.geometry;
      for (const gr of src.groups) {
        const m = o.material[gr.materialIndex];
        if (!m || !m.visible) continue;
        const geo = new THREE.BufferGeometry();
        for (const k in src.attributes) geo.setAttribute(k, src.attributes[k]);
        const end = Math.min(gr.start + gr.count, src.index ? src.index.count : src.attributes.position.count);
        const idx = new Uint32Array(Math.max(0, end - gr.start));
        for (let i = 0; i < idx.length; i++) idx[i] = src.index ? src.index.getX(gr.start + i) : gr.start + i;
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        const part = new THREE.Mesh(geo, m);
        part.matrixAutoUpdate = false;
        part.matrix.copy(o.matrixWorld);
        part.matrixWorld.copy(o.matrixWorld);
        scene.add(part);
        parts.push(part);
      }
      o.visible = false;
    }
    rt.pt.setScene(scene, camera);
    for (const o of multi) o.visible = true;
    for (const p of parts) {
      scene.remove(p);
      p.geometry.setIndex(null);
    }
    helperGroup.visible = true;
    contact.group.visible = true;
    rt.dirty = false;
    rt.lastCam.copy(camera.matrixWorld);
  }
  camera.updateMatrixWorld();
  if (!rt.lastCam.equals(camera.matrixWorld)) {
    rt.pt.updateCamera();
    rt.lastCam.copy(camera.matrixWorld);
  }
  rt.pt.renderSample();
  const n = Math.floor(rt.pt.samples);
  $('#rtInfo').textContent = n < 2 ? 'Calculando luz…' : `Luz realista · ${n} amostras${n < 60 ? ' · fique parado para melhorar' : ''}`;
  return true;
}
$('#rtBtn').onclick = toggleRealistic;

// =====================================================================
// LOOP
// =====================================================================
const timer = new THREE.Timer();
const lastView = new THREE.Matrix4(), lastProj = new THREE.Matrix4();
let lastCam = null, lastW = 0, lastH = 0, drawnFrames = 0;
function loop() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  if (view === 'walk') walkStep(dt);
  else if (view === '3d') controls3d.update();
  if (animateDoors(dt)) rtDirty();
  else controlsPlan.update();
  if (contact.dirty) invalidate();
  updateContact();
  patchObject(scene);
  giFrame();
  if (rt.on && rt.pt && !rt.dirty) contact.group.visible = camera !== persp;
  // só desenha se a câmera mexeu, se houve toque/tecla há pouco, ou se algo anima
  camera.updateMatrixWorld();
  const camMoved = camera !== lastCam || !lastView.equals(camera.matrixWorld) || !lastProj.equals(camera.projectionMatrix) || canvas.width !== lastW || canvas.height !== lastH;
  if (camMoved) invalidate(150);
  if (rt.on || view === 'walk' || drag.active || performance.now() < renderUntil) {
    if (!rtFrame()) renderFrame();
    updateLabels();
    drawnFrames++;
    lastCam = camera;
    lastView.copy(camera.matrixWorld);
    lastProj.copy(camera.projectionMatrix);
    lastW = canvas.width;
    lastH = canvas.height;
  }
  requestAnimationFrame(loop);
}

rebuildAll();
applyQuality();
frame3D();
$('.brand').onclick = () => {
  if (view === '3d') frame3D();
  else if (view === 'plan') {
    controlsPlan.target.set(center.x, 0, center.z);
    ortho.position.set(center.x, 40, center.z);
    ortho.zoom = 1;
    fitOrtho();
  } else setView('3d');
};
$('#labelsBtn').classList.toggle('on', state.settings.labels);
updateUndo();
resize();
loop();
if (!localStorage.getItem(STORE_KEY + ':seen')) {
  toast(isTouch ? 'Toque num móvel, parede ou piso para editar' : 'Clique num móvel, parede ou piso para editar');
  localStorage.setItem(STORE_KEY + ':seen', '1');
}
window.__scene = scene;
window.__dbg = { sun, hemi, contact, floorGroup, itemGroup, PG, gi, baker, renderer, invalidate, get drawn() { return drawnFrames; } };
window.__app = { get state() { return state; }, setView, setTool, select, walk, controls3d, persp };
// usado nos testes automáticos: posição na tela de um ponto do chão
window.__proj = (x, z) => {
  const v = new THREE.Vector3(x, 0, z).project(camera);
  const r = canvas.getBoundingClientRect();
  return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
};
