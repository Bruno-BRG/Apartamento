import * as THREE from 'three';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

// Sombra de contato "assada" (baked).
// Uma câmera olha o apê de baixo para cima e grava o que está perto do chão.
// O resultado é borrado e vira uma textura escura sobre o piso.
// Só é recalculada quando algo muda: depois disso o custo é desenhar 1 plano.
export class ContactShadows {
  constructor(renderer, scene, { res = 1024, height = 1.1, darkness = 1.6, blur = 2.2, opacity = 0.85 } = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.height = height;
    this.darkness = darkness;
    this.blur = blur;
    this.group = new THREE.Group();
    this.group.name = 'contactShadows';
    scene.add(this.group);

    this.rt = new THREE.WebGLRenderTarget(res, res);
    this.rt.texture.generateMipmaps = false;
    this.rtBlur = new THREE.WebGLRenderTarget(res, res);
    this.rtBlur.texture.generateMipmaps = false;

    this.planeMat = new THREE.MeshBasicMaterial({
      map: this.rt.texture,
      opacity,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.planeMat);
    this.plane.renderOrder = 1;
    // virado para cima; a textura é gerada vista de baixo, então espelha no eixo Y
    this.plane.rotation.x = -Math.PI / 2;
    this.plane.scale.y = -1;
    this.group.add(this.plane);

    this.blurPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    this.blurPlane.rotation.x = Math.PI / 2; // de frente para a câmera de baixo
    this.blurPlane.visible = false;
    this.group.add(this.blurPlane);

    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, height);
    this.cam.rotation.x = Math.PI / 2; // olha para cima
    this.group.add(this.cam);

    const self = this;
    this.depthMat = new THREE.MeshDepthMaterial();
    this.depthMat.userData.darkness = { value: darkness };
    this.depthMat.onBeforeCompile = (shader) => {
      shader.uniforms.darkness = self.depthMat.userData.darkness;
      shader.fragmentShader = /* glsl */ `
        uniform float darkness;
        ${shader.fragmentShader.replace(
          'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
          'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );'
        )}
      `;
    };
    // a superfície mais perto do chão vence (é a que mais escurece)
    this.depthMat.depthTest = true;
    this.depthMat.depthWrite = true;
    this.depthMat.side = THREE.DoubleSide;

    this.hBlur = new THREE.ShaderMaterial(HorizontalBlurShader);
    this.hBlur.depthTest = false;
    this.vBlur = new THREE.ShaderMaterial(VerticalBlurShader);
    this.vBlur.depthTest = false;
    this.dirty = true;
  }

  // área coberta (centro e tamanho em metros)
  setArea(cx, cz, w, d) {
    this.group.position.set(cx, 0.018, cz); // acima dos tapetes (topo em 0.013)
    this.plane.scale.set(w, -d, 1);
    this.blurPlane.scale.set(w, d, 1);
    this.cam.left = -w / 2;
    this.cam.right = w / 2;
    this.cam.top = d / 2;
    this.cam.bottom = -d / 2;
    this.cam.updateProjectionMatrix();
    this.dirty = true;
  }

  blurPass(amount) {
    const r = this.renderer;
    const bp = this.blurPlane;
    bp.visible = true;
    bp.material = this.hBlur;
    bp.material.uniforms.tDiffuse.value = this.rt.texture;
    this.hBlur.uniforms.h.value = amount / 256;
    r.setRenderTarget(this.rtBlur);
    r.render(bp, this.cam);
    bp.material = this.vBlur;
    bp.material.uniforms.tDiffuse.value = this.rtBlur.texture;
    this.vBlur.uniforms.v.value = amount / 256;
    r.setRenderTarget(this.rt);
    r.render(bp, this.cam);
    bp.visible = false;
  }

  // hide: objetos que não devem fazer sombra (piso, chão, tetos...)
  update(hide = []) {
    if (!this.dirty) return;
    this.dirty = false;
    const r = this.renderer;
    const scene = this.scene;
    const prevBg = scene.background;
    const prevOverride = scene.overrideMaterial;
    const prevTarget = r.getRenderTarget();
    const prevClear = r.getClearAlpha();
    const prevAuto = r.shadowMap.autoUpdate;
    const prevNeeds = r.shadowMap.needsUpdate; // não gasta a atualização pendente da sombra da cena
    r.shadowMap.needsUpdate = false;
    const vis = hide.map((o) => o.visible);
    hide.forEach((o) => (o.visible = false));
    this.plane.visible = false;
    scene.background = null;
    scene.overrideMaterial = this.depthMat;
    r.shadowMap.autoUpdate = false;
    r.setClearAlpha(0);
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(scene, this.cam);
    scene.overrideMaterial = prevOverride;
    // 2 passadas: borrão largo + borrão fino (sombra macia perto do contato)
    this.blurPass(this.blur);
    this.blurPass(this.blur * 0.4);
    r.setRenderTarget(prevTarget);
    r.setClearAlpha(prevClear);
    r.shadowMap.autoUpdate = prevAuto;
    r.shadowMap.needsUpdate = prevNeeds;
    scene.background = prevBg;
    hide.forEach((o, i) => (o.visible = vis[i]));
    this.plane.visible = true;
  }
}
