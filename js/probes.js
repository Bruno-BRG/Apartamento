import * as THREE from 'three';

// =====================================================================
// GRADE DE SONDAS DE LUZ (irradiance volume) + SOMBRA SUAVE
// =====================================================================
// Como nos jogos: a luz rebatida é calculada antes ("assada") numa grade 3D
// de pontos. Cada ponto guarda a luz que chega de todas as direções em
// harmônicos esféricos (SH L1). Na hora de desenhar, cada pixel lê a grade
// (interpolação trilinear) — custa quase nada.

const half = (v) => THREE.DataUtils.toHalfFloat(v);

function emptyTex() {
  const t = new THREE.Data3DTexture(new Uint16Array(4).fill(0), 1, 1, 1);
  t.format = THREE.RGBAFormat;
  t.type = THREE.HalfFloatType;
  t.needsUpdate = true;
  return t;
}

// uniforms compartilhados por todos os materiais
export const PG = {
  pgR: { value: emptyTex() },
  pgG: { value: emptyTex() },
  pgB: { value: emptyTex() },
  pgMin: { value: new THREE.Vector3() },
  pgStep: { value: new THREE.Vector3(1, 1, 1) },
  pgDims: { value: new THREE.Vector3(1, 1, 1) },
  pgOn: { value: 0 }, // 0 = desligado; >0 = intensidade
  // sombra suave: x = nº de amostras (0 = PCF normal), y = uv por metro,
  // z = profundidade normalizada por metro, w = abertura da penumbra
  uSoft: { value: new THREE.Vector4(0, 1 / 18, 1 / 39, 0.035) },
};

const PARS = /* glsl */ `
uniform highp sampler3D pgR;
uniform highp sampler3D pgG;
uniform highp sampler3D pgB;
uniform vec3 pgMin;
uniform vec3 pgStep;
uniform vec3 pgDims;
uniform float pgOn;
uniform vec4 uSoft;
varying vec3 vPgPos;
vec3 pgIrradiance( vec3 p, vec3 n ) {
  // desloca um pouco na direção da normal: lê a sonda do lado certo da parede
  vec3 g = ( p + n * 0.14 - pgMin ) / pgStep;
  vec3 uvw = ( g + 0.5 ) / pgDims;
  vec4 r = texture( pgR, uvw ), gg = texture( pgG, uvw ), b = texture( pgB, uvw );
  vec4 basis = vec4( 0.886227, 1.023328 * n.y, 1.023328 * n.z, 1.023328 * n.x );
  return max( vec3( dot( r, basis ), dot( gg, basis ), dot( b, basis ) ), 0.0 );
}
`;

const APPLY = /* glsl */ `
#include <lights_fragment_maps>
#if defined( RE_IndirectDiffuse )
  if ( pgOn > 0.0 ) {
    vec3 pgN = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
    vec3 pgE = pgIrradiance( vPgPos, pgN ) * pgOn;
    irradiance += pgE / ( 1.0 + pgE * 0.8 ); // limite suave: lugares abertos não estouram
    #if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
      iblIrradiance *= 0.3; // o ambiente genérico quase some; fica a luz rebatida real
    #endif
  }
#endif
`;

// sombra suave com penumbra variável (perto do objeto: nítida; longe: borrada)
const SOFT = /* glsl */ `
		float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			if ( uSoft.x < 0.5 ) return getShadowPCF( shadowMap, shadowMapSize, shadowIntensity, shadowBias, shadowRadius, shadowCoord );
			vec4 sc = shadowCoord;
			sc.xyz /= sc.w;
			sc.z += shadowBias;
			if ( sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || sc.z > 1.0 ) return 1.0;
			float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
			vec2 texel = 1.0 / shadowMapSize;
			// 1) procura bloqueadores perto e estima a distância até eles
			float searchR = max( uSoft.y * 0.06, texel.x * 3.0 );
			float occ = 0.0;
			float dist = 0.0;
			for ( int i = 0; i < 8; i ++ ) {
				vec2 uv = sc.xy + vogelDiskSample( i, 8, phi ) * searchR;
				if ( texture( shadowMap, vec3( uv, sc.z ) ) < 0.5 ) {
					occ += 1.0;
					float d = 0.03;
					for ( int k = 0; k < 4; k ++ ) {
						if ( texture( shadowMap, vec3( uv, sc.z - d * uSoft.z ) ) < 0.5 ) d *= 2.5;
						else break;
					}
					dist += d;
				}
			}
			if ( occ < 0.5 ) return 1.0;
			dist /= occ;
			// 2) filtro do tamanho da penumbra
			float pen = max( dist * uSoft.w * uSoft.y, texel.x * 1.5 );
			int n = int( uSoft.x );
			float s = 0.0;
			for ( int i = 0; i < 32; i ++ ) {
				if ( i >= n ) break;
				s += texture( shadowMap, vec3( sc.xy + vogelDiskSample( i, n, phi ) * pen, sc.z ) );
			}
			s /= float( n );
			return mix( 1.0, s, shadowIntensity );
		}
`;

let shadowChunk = null;
function softShadowChunk() {
  if (shadowChunk) return shadowChunk;
  let c = THREE.ShaderChunk.shadowmap_pars_fragment;
  const a = 'float getShadow( sampler2DShadow shadowMap,';
  const b = '\t#elif defined( SHADOWMAP_TYPE_VSM )';
  if (c.includes(a) && c.includes(b)) {
    c = c.replace(a, 'float getShadowPCF( sampler2DShadow shadowMap,');
    c = c.replace(b, SOFT + b);
  }
  shadowChunk = c;
  return c;
}

const PATCHABLE = (m) => m && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial);

export function patchMaterial(m) {
  if (!PATCHABLE(m) || m.userData.pg) return;
  m.userData.pg = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    if (prev) prev(shader, r);
    for (const k in PG) shader.uniforms[k] = PG[k];
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPgPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPgPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS)
      .replace('#include <shadowmap_pars_fragment>', softShadowChunk())
      .replace('#include <lights_fragment_maps>', APPLY);
  };
  const prevKey = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => prevKey() + '|pg2';
  m.needsUpdate = true;
}

export function patchObject(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material.forEach(patchMaterial);
    else patchMaterial(o.material);
  });
}

// ---------- BAKE ----------
const FACES = [
  [[1, 0, 0], [0, 1, 0]],
  [[-1, 0, 0], [0, 1, 0]],
  [[0, 1, 0], [0, 0, -1]],
  [[0, -1, 0], [0, 0, 1]],
  [[0, 0, 1], [0, 1, 0]],
  [[0, 0, -1], [0, 1, 0]],
];

export class ProbeBaker {
  constructor(renderer, R = 16) {
    this.renderer = renderer;
    this.R = R;
    this.cam = new THREE.PerspectiveCamera(90, 1, 0.02, 60);
    this.job = null;
    this.jobId = 0;
    this.supported = renderer.extensions.has('EXT_color_buffer_float');
    // orientação de cada face e peso SH de cada pixel
    this.faceQ = [];
    this.coef = [];
    const c = this.cam;
    for (const [dir, up] of FACES) {
      c.position.set(0, 0, 0);
      c.up.set(...up);
      c.lookAt(...dir);
      c.updateMatrixWorld(true);
      this.faceQ.push(c.quaternion.clone());
      const e = c.matrixWorld.elements;
      const X = new THREE.Vector3(e[0], e[1], e[2]), Y = new THREE.Vector3(e[4], e[5], e[6]), Z = new THREE.Vector3(e[8], e[9], e[10]);
      const arr = new Float32Array(R * R * 4);
      for (let j = 0; j < R; j++)
        for (let i = 0; i < R; i++) {
          const u = (2 * (i + 0.5)) / R - 1, v = (2 * (j + 0.5)) / R - 1;
          const d = Z.clone().negate().addScaledVector(X, u).addScaledVector(Y, v).normalize();
          const w = 4 / (R * R) / Math.pow(1 + u * u + v * v, 1.5);
          const k = (j * R + i) * 4;
          arr[k] = w * 0.282095;
          arr[k + 1] = w * 0.488603 * d.y;
          arr[k + 2] = w * 0.488603 * d.z;
          arr[k + 3] = w * 0.488603 * d.x;
        }
      this.coef.push(arr);
    }
  }

  get busy() {
    return !!this.job;
  }
  get progress() {
    const j = this.job;
    if (!j) return 1;
    return (j.bounce + j.next / j.positions.length) / j.bounces;
  }

  cancel() {
    if (this.job) this.dispose(this.job);
    this.job = null;
  }

  // positions: [[x,y,z],...] na ordem x mais rápido, depois y, depois z
  start({ scene, min, step, dims, positions, valid, bounces = 2, batch = 32, onDone }) {
    this.cancel();
    if (!this.supported) return false;
    const R = this.R;
    const rt = new THREE.WebGLRenderTarget(R * 6, R * batch, { type: THREE.FloatType, depthBuffer: true });
    this.job = {
      id: ++this.jobId,
      scene, min, step, dims, positions, valid, bounces, batch, onDone, rt,
      bounce: 0,
      next: 0,
      pending: false,
      first: true,
      sh: new Float32Array(positions.length * 12),
      buf: new Float32Array(R * 6 * R * batch * 4),
      prev: null,
    };
    return true;
  }

  dispose(job) {
    job.rt.dispose();
    if (job.prev) job.prev.forEach((t) => t.dispose());
  }

  // chamar 1x por frame; renderiza um lote de sondas
  step() {
    const job = this.job;
    if (!job || job.pending) return;
    const { renderer, cam, R } = this;
    const n = Math.min(job.batch, job.positions.length - job.next);
    const k0 = job.next;

    // uniforms do bake (salva os de exibição)
    const saved = { r: PG.pgR.value, g: PG.pgG.value, b: PG.pgB.value, min: PG.pgMin.value.clone(), st: PG.pgStep.value.clone(), dm: PG.pgDims.value.clone(), on: PG.pgOn.value, soft: PG.uSoft.value.x };
    if (job.prev) {
      [PG.pgR.value, PG.pgG.value, PG.pgB.value] = job.prev;
      PG.pgMin.value.copy(job.min);
      PG.pgStep.value.copy(job.step);
      PG.pgDims.value.copy(job.dims);
      PG.pgOn.value = 1;
    } else PG.pgOn.value = 0;
    PG.uSoft.value.x = 0;

    const prevRT = renderer.getRenderTarget();
    const prevAuto = renderer.shadowMap.autoUpdate;
    const prevNeeds = renderer.shadowMap.needsUpdate;
    const prevShadowEnabled = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = job.first;
    job.first = false;
    const rt = job.rt;
    rt.scissorTest = true;
    for (let k = 0; k < n; k++) {
      const p = job.positions[k0 + k];
      cam.position.set(p[0], p[1], p[2]);
      for (let f = 0; f < 6; f++) {
        cam.quaternion.copy(this.faceQ[f]);
        cam.updateMatrixWorld(true);
        rt.viewport.set(f * R, k * R, R, R);
        rt.scissor.set(f * R, k * R, R, R);
        renderer.setRenderTarget(rt);
        renderer.render(job.scene, cam);
      }
    }
    rt.scissorTest = false;
    renderer.setRenderTarget(prevRT);
    renderer.shadowMap.autoUpdate = prevAuto;
    renderer.shadowMap.needsUpdate = prevNeeds;
    renderer.shadowMap.enabled = prevShadowEnabled;
    PG.pgR.value = saved.r;
    PG.pgG.value = saved.g;
    PG.pgB.value = saved.b;
    PG.pgMin.value.copy(saved.min);
    PG.pgStep.value.copy(saved.st);
    PG.pgDims.value.copy(saved.dm);
    PG.pgOn.value = saved.on;
    PG.uSoft.value.x = saved.soft;

    job.pending = true;
    const id = job.id;
    renderer
      .readRenderTargetPixelsAsync(rt, 0, 0, R * 6, R * n, job.buf)
      .then(() => {
        if (!this.job || this.job.id !== id) return;
        this.project(job, k0, n);
        job.next += n;
        job.pending = false;
        if (job.next >= job.positions.length) this.finishBounce(job);
      })
      .catch((e) => {
        console.warn('probe bake', e);
        this.cancel();
      });
  }

  project(job, k0, n) {
    const R = this.R, W = R * 6, buf = job.buf, sh = job.sh;
    for (let k = 0; k < n; k++) {
      const c = new Float64Array(12);
      for (let f = 0; f < 6; f++) {
        const co = this.coef[f];
        for (let j = 0; j < R; j++)
          for (let i = 0; i < R; i++) {
            const px = ((k * R + j) * W + f * R + i) * 4;
            const q = (j * R + i) * 4;
            const r = buf[px], g = buf[px + 1], b = buf[px + 2];
            for (let t = 0; t < 4; t++) {
              const w = co[q + t];
              c[t] += r * w;
              c[4 + t] += g * w;
              c[8 + t] += b * w;
            }
          }
      }
      sh.set(c, (k0 + k) * 12);
    }
  }

  finishBounce(job) {
    const { dims, valid, sh } = job;
    const nx = dims.x, ny = dims.y, nz = dims.z;
    const N = nx * ny * nz;
    // sondas inválidas (dentro de parede/móvel/fora do apê): média das vizinhas
    const ok = Uint8Array.from(valid);
    const idx = (x, y, z) => (z * ny + y) * nx + x;
    for (let it = 0; it < 12; it++) {
      const add = [];
      for (let z = 0; z < nz; z++)
        for (let y = 0; y < ny; y++)
          for (let x = 0; x < nx; x++) {
            const i = idx(x, y, z);
            if (ok[i]) continue;
            const acc = new Float64Array(12);
            let cnt = 0;
            for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
              const X = x + dx, Y = y + dy, Z = z + dz;
              if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
              const j = idx(X, Y, Z);
              if (!ok[j]) continue;
              for (let t = 0; t < 12; t++) acc[t] += sh[j * 12 + t];
              cnt++;
            }
            if (cnt) {
              for (let t = 0; t < 12; t++) acc[t] /= cnt;
              add.push([i, acc]);
            }
          }
      if (!add.length) break;
      for (const [i, acc] of add) {
        sh.set(acc, i * 12);
        ok[i] = 1;
      }
    }
    const texs = [0, 1, 2].map((ch) => {
      const data = new Uint16Array(N * 4);
      for (let i = 0; i < N; i++)
        for (let t = 0; t < 4; t++) data[i * 4 + t] = half(ok[i] ? sh[i * 12 + ch * 4 + t] : 0);
      const tex = new THREE.Data3DTexture(data, nx, ny, nz);
      tex.format = THREE.RGBAFormat;
      tex.type = THREE.HalfFloatType;
      tex.minFilter = tex.magFilter = THREE.LinearFilter;
      tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
      tex.unpackAlignment = 1;
      tex.needsUpdate = true;
      return tex;
    });
    if (job.prev) job.prev.forEach((t) => t.dispose());
    job.prev = texs;
    job.bounce++;
    if (job.bounce < job.bounces) {
      job.next = 0;
      return;
    }
    // pronto: vira a luz exibida
    const old = [PG.pgR.value, PG.pgG.value, PG.pgB.value];
    [PG.pgR.value, PG.pgG.value, PG.pgB.value] = texs;
    PG.pgMin.value.copy(job.min);
    PG.pgStep.value.copy(job.step);
    PG.pgDims.value.copy(job.dims);
    job.prev = null;
    job.rt.dispose();
    this.job = null;
    old.forEach((t) => t.dispose());
    job.onDone && job.onDone();
  }
}
