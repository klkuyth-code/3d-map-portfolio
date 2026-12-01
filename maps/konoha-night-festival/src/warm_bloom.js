import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

export class WarmBloom extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.needsSwap = false;
    this.threshold = .88;
    this.strength = .34;
    this.radius = .36;
    this.mask = new THREE.Scene();
    this.mask.background = new THREE.Color(0);
    this.maskTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.pass = new UnrealBloomPass(new THREE.Vector2(1, 1), this.strength, this.radius, this.threshold);
    this.sources = [];
    this.extract = new THREE.ShaderMaterial({
      name: 'Festival glow extraction',
      side: THREE.DoubleSide,
      depthWrite: false, depthTest: false,
      uniforms: { colorBuffer: { value: null }, depthBuffer: { value: null },
        texel: { value: new THREE.Vector2() }, pointScale: { value: 1 } },
      vertexShader:
        'uniform float pointScale;\n' +
        '#ifdef BLOOM_PARTICLES\nattribute float diameter;\n#endif\n' +
        'void main() {\n' +
        '  vec4 point = vec4(position,1.);\n' +
        '  #ifdef USE_INSTANCING\n  point=instanceMatrix*point;\n  #endif\n' +
        '  vec4 view = modelViewMatrix * point;\n' +
        '  gl_Position = projectionMatrix * view;\n' +
        '  #ifdef BLOOM_PARTICLES\n  gl_PointSize=clamp(diameter*pointScale/max(.35,-view.z),1.,35.);\n  #endif\n' +
        '}',
      fragmentShader:
        'uniform sampler2D colorBuffer; uniform sampler2D depthBuffer; uniform vec2 texel;\n' +
        'void main() {\n' +
        '  vec2 uv = gl_FragCoord.xy * texel;\n' +
        '  if (gl_FragCoord.z > texture2D(depthBuffer,uv).r + .000045) discard;\n' +
        '  #ifdef BLOOM_PARTICLES\n  if (length(gl_PointCoord-.5)>.44) discard;\n  #endif\n' +
        '  vec3 color = texture2D(colorBuffer,uv).rgb;\n' +
        '  vec3 soft = min(color, vec3(2.8)) * 0.96;\n' +
        '  gl_FragColor = vec4(soft,1.);\n' +
        '}',
    });
    this.particles = this.extract.clone();
    this.particles.defines = { BLOOM_PARTICLES: 1 };
    this.particles.uniforms = this.extract.uniforms;
  }

  get texture() { return this.pass.renderTargetsHorizontal[0].texture; }

  captureSources(scene) {
    this.mask.clear();
    this.sources.length = 0;
    scene.updateMatrixWorld(true);
    scene.traverse(object => {
      if ((!object.isMesh && !object.isPoints) || !object.visible || !object.userData.bloom) return;
      const proxy = object.isPoints ? new THREE.Points(object.geometry, this.particles)
        : object.isInstancedMesh ? new THREE.InstancedMesh(object.geometry, this.extract, object.instanceMatrix.count)
        : new THREE.Mesh(object.geometry, this.extract);
      if (object.isInstancedMesh) {
        proxy.instanceMatrix = object.instanceMatrix;
        proxy.count = object.count;
      }
      proxy.frustumCulled = object.frustumCulled;
      proxy.matrix.copy(object.matrixWorld);
      proxy.matrixAutoUpdate = false;
      this.mask.add(proxy);
      this.sources.push(object);
    });
  }

  setSize(width, height) {
    const w = Math.max(1, Math.round(width * .5)), h = Math.max(1, Math.round(height * .5));
    this.maskTarget.setSize(w, h);
    this.pass.setSize(w, h);
    this.extract.uniforms.texel.value.set(1 / w, 1 / h);
    this.extract.uniforms.pointScale.value = h * 1.13;
  }

  render(renderer, _writeBuffer, input, delta) {
    this.extract.uniforms.colorBuffer.value = input.texture;
    this.extract.uniforms.depthBuffer.value = input.depthTexture;
    renderer.setRenderTarget(this.maskTarget);
    renderer.render(this.mask, this.camera);
    this.pass.render(renderer, null, this.maskTarget, delta, false);
  }

  dispose() {
    this.extract.dispose();
    this.particles.dispose();
    this.maskTarget.dispose();
    this.pass.dispose();
  }
}
