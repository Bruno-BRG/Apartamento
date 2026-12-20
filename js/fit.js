// Empurra um móvel para fora das paredes (sem atravessar).
// Teste de separação nos eixos da parede e do móvel (retângulos girados).

const EPS = 0.004;

function corners(it) {
  const a = ((it.rot || 0) * Math.PI) / 180;
  // rotação em Y do three.js: x' = x cos + z sin, z' = -x sin + z cos
  const c = Math.cos(a), s = Math.sin(a);
  const hw = it.w / 2, hd = it.d / 2;
  return [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([x, z]) => [it.x + x * c + z * s, it.z - x * s + z * c]);
}

function proj(pts, ax) {
  let mn = Infinity, mx = -Infinity;
  for (const p of pts) {
    const v = p[0] * ax[0] + p[1] * ax[1];
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  return [mn, mx];
}

// menor vetor que separa o móvel da parede (ou null se não encosta)
function separation(it, w) {
  const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return null;
  const u = [dx / len, dz / len], n = [-u[1], u[0]];
  const ext = w.t / 2;
  const wa = [w.a[0] - u[0] * ext, w.a[1] - u[1] * ext], wb = [w.b[0] + u[0] * ext, w.b[1] + u[1] * ext];
  const wp = [
    [wa[0] + n[0] * ext, wa[1] + n[1] * ext],
    [wb[0] + n[0] * ext, wb[1] + n[1] * ext],
    [wb[0] - n[0] * ext, wb[1] - n[1] * ext],
    [wa[0] - n[0] * ext, wa[1] - n[1] * ext],
  ];
  const ip = corners(it);
  const a = ((it.rot || 0) * Math.PI) / 180;
  const axes = [u, n, [Math.cos(a), -Math.sin(a)], [Math.sin(a), Math.cos(a)]];
  let best = null;
  for (const ax of axes) {
    const [i0, i1] = proj(ip, ax), [w0, w1] = proj(wp, ax);
    const o = Math.min(i1, w1) - Math.max(i0, w0);
    if (o <= EPS) return null; // eixo separador: não encosta
    // empurra para o lado onde está o centro do móvel
    const ic = (i0 + i1) / 2, wc = (w0 + w1) / 2;
    const dir = ic >= wc ? 1 : -1;
    const depth = dir > 0 ? w1 - i0 : i1 - w0;
    if (!best || depth < best.depth) best = { depth, ax, dir };
  }
  return [best.ax[0] * best.dir * (best.depth + EPS), best.ax[1] * best.dir * (best.depth + EPS)];
}

// itens que podem ficar sobre/através de paredes
const SKIP = new Set(['pendente']);

export function fitItem(it, walls, wallHeight) {
  if (SKIP.has(it.type)) return false;
  let moved = false;
  for (let pass = 0; pass < 6; pass++) {
    let any = false;
    for (const w of walls) {
      if (w.removed) continue;
      const wh = w.h ?? wallHeight;
      if ((it.elev || 0) >= wh - 0.01) continue; // acima da parede (ex.: guarda-corpo baixo)
      const v = separation(it, w);
      if (!v) continue;
      it.x = +(it.x + v[0]).toFixed(3);
      it.z = +(it.z + v[1]).toFixed(3);
      any = moved = true;
    }
    if (!any) break;
  }
  return moved;
}
