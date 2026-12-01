import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputShader } from 'three/addons/shaders/OutputShader.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SUN } from './blueprint.js';
import { WarmBloom } from './warm_bloom.js';

const Film = {
  name: 'Color Grading ShaderPass',
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    warmBloom: { value: null },
    resolution: { value: new THREE.Vector2(1280, 720) },
    cameraNear: { value: .18 },
    cameraFar: { value: 680 },
    toneMappingExposure: { value: 1.16 },
    saturation: { value: 1.16 },
    contrast: { value: 1.02 },
    inkStrength: { value: .42 },
    aoStrength: { value: .10 },
    vignette: { value: .09 },
  },
  vertexShader: OutputShader.vertexShader,
  fragmentShader: [
    'precision highp float;',
    'uniform sampler2D tDiffuse;',
    'uniform sampler2D tDepth;',
    'uniform sampler2D warmBloom;',
    'uniform vec2 resolution;',
    'uniform float cameraNear;',
    'uniform float cameraFar;',
    '#include <tonemapping_pars_fragment>',
    '#include <colorspace_pars_fragment>',
    'uniform float saturation; uniform float contrast;',
    'uniform float inkStrength; uniform float aoStrength; uniform float vignette;',
    'varying vec2 vUv;',
    'float linearDepth(vec2 uv) {',
    '  float z = texture2D(tDepth, clamp(uv, 0.001, 0.999)).r;',
    '  float zn = z * 2.0 - 1.0;',
    '  return (2.0 * cameraNear * cameraFar) / (cameraFar + cameraNear - zn * (cameraFar - cameraNear));',
    '}',
    'float aoTap(float d0, vec2 uv, float range) {',
    '  float diff = d0 - linearDepth(uv);',
    '  return smoothstep(0.035, 0.34 * range, diff) * (1.0 - smoothstep(0.45 * range, 1.45 * range, diff));',
    '}',
    'void main() {',
    '  const vec3 luma = vec3(.2126,.7152,.0722);',
    '  vec2 texel = 1.0 / max(resolution, vec2(1.0));',
    '  vec3 base = texture2D(tDiffuse, vUv).rgb;',
    '  vec3 bloom = texture2D(warmBloom, vUv).rgb;',
    '  float d0 = linearDepth(vUv);',
    '  float isGeo = 1.0 - smoothstep(480.0, 560.0, d0);',
    '  float emissiveMask = 1.0 - smoothstep(0.68, 1.45, dot(base, luma));',
    '  // 1. Depth-Laplacian anime silhouette ink line (zero false lines on flat road).',
    '  float dL = linearDepth(vUv - vec2(texel.x, 0.0));',
    '  float dR = linearDepth(vUv + vec2(texel.x, 0.0));',
    '  float dU = linearDepth(vUv + vec2(0.0, texel.y));',
    '  float dD = linearDepth(vUv - vec2(0.0, texel.y));',
    '  float lap = (max(0.0, dL + dR - 2.0 * d0) + max(0.0, dU + dD - 2.0 * d0)) / max(d0, 1.0);',
    '  float silEdge = smoothstep(0.048, 0.165, lap);',
    '  // Subtle close-range structural luminance crease for wood eaves and roof tiles.',
    '  float lL = dot(texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb, luma);',
    '  float lR = dot(texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb, luma);',
    '  float lU = dot(texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb, luma);',
    '  float lD = dot(texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb, luma);',
    '  float lumEdge = smoothstep(0.09, 0.28, length(vec2(lL - lR, lU - lD)));',
    '  float closeFade = 1.0 - smoothstep(22.0, 56.0, d0);',
    '  float farFade = 1.0 - smoothstep(55.0, 145.0, d0);',
    '  float ink = clamp(silEdge * farFade + lumEdge * closeFade * 0.28, 0.0, 1.0) * isGeo * emissiveMask;',
    '  // 2. Lightweight screen-space crevice / contact AO.',
    '  float ao = 0.0;',
    '  if (d0 < 95.0) {',
    '    float range = clamp(d0 * 0.045, 0.14, 1.8);',
    '    vec2 o1 = texel * 2.5;',
    '    vec2 o2 = texel * 5.2;',
    '    ao += aoTap(d0, vUv + vec2( o1.x,  o1.y), range);',
    '    ao += aoTap(d0, vUv + vec2(-o1.x,  o1.y), range);',
    '    ao += aoTap(d0, vUv + vec2( o1.x, -o1.y), range);',
    '    ao += aoTap(d0, vUv + vec2(-o1.x, -o1.y), range);',
    '    ao += aoTap(d0, vUv + vec2( o2.x,  0.0), range);',
    '    ao += aoTap(d0, vUv + vec2(-o2.x,  0.0), range);',
    '    ao += aoTap(d0, vUv + vec2( 0.0,  o2.y), range);',
    '    ao += aoTap(d0, vUv + vec2( 0.0, -o2.y), range);',
    '    ao = clamp(ao * 0.145, 0.0, 1.0) * (1.0 - smoothstep(45.0, 92.0, d0)) * emissiveMask;',
    '  }',
    '  vec3 inkTint = vec3(0.008, 0.015, 0.042);',
    '  vec3 lit = base * (1.0 - ao * aoStrength);',
    '  lit = mix(lit, inkTint, ink * inkStrength);',
    '  // 3. Soft moonlit valley aerial perspective haze on distant mountains/trees.',
    '  float aerial = smoothstep(72.0, 230.0, d0) * isGeo * 0.24;',
    '  lit = mix(lit, vec3(0.036, 0.074, 0.165), aerial);',
    '  vec3 hdr = lit + bloom;',
    '  vec3 c = sRGBTransferOETF(vec4(ACESFilmicToneMapping(hdr), 1.0)).rgb;',
    '  float v = dot(c, luma);',
    '  c = mix(vec3(v), c, saturation);',
    '  c = (c - 0.5) * contrast + 0.5;',
    '  // Subtle cool indigo shadow richness without lifting blacks chalky.',
    '  c += (1.0 - smoothstep(0.02, 0.30, v)) * vec3(0.014, 0.028, 0.062);',
    '  // Cinematic gentle corner vignette.',
    '  vec2 vigUv = (vUv - 0.5) * vec2(1.18, 1.0);',
    '  float vig = 1.0 - vignette * smoothstep(0.32, 0.92, dot(vigUv, vigUv) * 1.45);',
    '  c *= vig;',
    '  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);',
    '}',
  ].join('\n'),
};

function summerSky(scene) {
  const material = new THREE.ShaderMaterial({
    name: 'Deep blue summer star field', side: THREE.BackSide, depthTest: true, depthWrite: false,
    uniforms: {
      time: { value: 0 },
      zenith: { value: new THREE.Color('#050D26') },
      midSky: { value: new THREE.Color('#0D204C') },
      horizon: { value: new THREE.Color('#1A3A70') },
      cloudDark: { value: new THREE.Color('#1D3260') },
      cloudMid: { value: new THREE.Color('#5A668C') },
      cloudRim: { value: new THREE.Color('#C4B3AC') },
    },
    vertexShader: 'varying vec3 sky; void main(){sky=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: [
      'uniform vec3 zenith; uniform vec3 midSky; uniform vec3 horizon;',
      'uniform vec3 cloudDark; uniform vec3 cloudMid; uniform vec3 cloudRim;',
      'uniform float time; varying vec3 sky;',
      'float hash2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}',
      'float hash3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}',
      'float noise3(vec3 p){',
      '  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);',
      '  return mix(',
      '    mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),',
      '    mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),',
      '    f.z);',
      '}',
      'float cloudFbm(vec3 p){',
      '  return .52*noise3(p)+.26*noise3(p*2.13+vec3(5.2,1.3,3.7))+.14*noise3(p*4.41+vec3(1.9,7.4,2.1))+.08*noise3(p*8.3+vec3(3.1,2.7,6.4));',
      '}',
      'void main(){',
      '  vec3 d = normalize(sky);',
      '  float h = d.y;',
      '  vec3 c = mix(horizon, midSky, smoothstep(-.08, .26, h));',
      '  c = mix(c, zenith, smoothstep(.20, .78, h));',
      '  vec3 moonDir = normalize(vec3(-.40, .67, -.49));',
      '  float gleam = pow(max(0., dot(d, moonDir)), 6.);',
      '  float moonHalo = pow(max(0., dot(d, moonDir)), 24.);',
      '  // Seamless 360-degree azimuth star grid (exact integer wrap eliminates +-PI seam).',
      '  float az = atan(d.x, -d.z);',
      '  const float STAR_COLS = 1520.0;',
      '  vec2 tile = vec2((az / 6.2831853 + 0.5) * STAR_COLS, h * 236.0);',
      '  vec2 cell = vec2(mod(floor(tile.x), STAR_COLS), floor(tile.y));',
      '  float n = hash2(cell);',
      '  vec2 location = .24 + .52 * vec2(hash2(cell + 11.3), hash2(cell - 8.7));',
      '  float size = .045 + .115 * pow(n, 4.0);',
      '  float star = 1.0 - smoothstep(.022, size + .075, length(fract(tile) - location));',
      '  star *= step(.902, n) * smoothstep(.03, .30, h) * (.58 + .42 * sin(time * (.42 + n * .55) + 64.0 * n));',
      '  vec3 starTint = mix(vec3(.58, .74, 1.0), vec3(1.0, .88, .72), step(.972, n));',
      '  // Seamless 3D painterly anime night clouds with crisp silhouettes and moonlit top rims.',
      '  float drift = time * .0020;',
      '  float cs = cos(drift), sn = sin(drift);',
      '  vec2 rotXZ = vec2(d.x * cs - d.z * sn, d.x * sn + d.z * cs);',
      '  vec3 air = vec3(rotXZ.x * 5.6, h * 12.6 + 1.45, rotXZ.y * 5.6);',
      '  float baseDensity = cloudFbm(air);',
      '  float litDensity = cloudFbm(air + vec3(moonDir.x * .22, .22, moonDir.z * .22));',
      '  float band = smoothstep(.06, .18, h) * (1.0 - smoothstep(.39, .60, h));',
      '  float cloudShape = smoothstep(.558, .628, baseDensity) * band;',
      '  float rimLight = clamp((baseDensity - litDensity) * 3.8 + .30 + .42 * gleam, 0.0, 1.0);',
      '  float topShade = smoothstep(.10, .38, h);',
      '  vec3 cloudCol = mix(cloudDark, cloudMid, smoothstep(.24, .66, rimLight));',
      '  cloudCol = mix(cloudCol, cloudRim, smoothstep(.60, .92, rimLight) * (.50 + .50 * topShade));',
      '  c += starTint * star * (.14 + .48 * step(.994, n)) * (1.0 - cloudShape * .88);',
      '  c = mix(c, cloudCol, cloudShape * .76);',
      '  c += vec3(.018, .038, .095) * gleam + vec3(.045, .072, .135) * moonHalo;',
      '  gl_FragColor = vec4(c, 1.0);',
      '}',
    ].join('\n'),
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(545, 36, 22), material);
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  scene.add(sky);
  return (camera, time) => {
    sky.position.copy(camera.position);
    material.uniforms.time.value = time;
  };
}

export function createRenderSystem(container) {
  const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', antialias: false });
  const qa = new URLSearchParams(location.search).has('qa');
  const basePixelRatio = qa ? 1 : Math.min(window.devicePixelRatio, 1.75);
  const forcedScale = Number(new URLSearchParams(location.search).get('scale')) || 1;
  let scale = qa ? forcedScale : 1;
  renderer.setPixelRatio(basePixelRatio * scale);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  container.append(renderer.domElement);
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', '木叶村夜祭实景');
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#0B1838', .0036);
  const camera = new THREE.PerspectiveCamera(51, 1, .18, 680);
  const hemisphere = new THREE.HemisphereLight('#4E7FD4', '#4A3426', .78);
  const moon = new THREE.DirectionalLight('#9CC6FF', 1.08);
  moon.position.set(-48, 96, -42);
  moon.target.position.set(0, 7, -17);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -57, right: 57, top: 66, bottom: -65, near: 1, far: 191 });
  moon.shadow.camera.updateProjectionMatrix();
  moon.shadow.bias = -.00024;
  moon.shadow.normalBias = .055;
  moon.shadow.radius = 2.1;

  const fill = new THREE.DirectionalLight('#92B8F0', .42);
  fill.position.set(34, 49, 49);
  const air = new THREE.AmbientLight('#3A5B94', .36);
  scene.add(hemisphere, moon, moon.target, fill, air);
  const sky = summerSky(scene);
  const gl = renderer.getContext();
  const available = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
  const samples = available.find(value => value <= 4) ?? 0;
  const buffer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(1, 1) });
  const pipeline = new EffectComposer(renderer, buffer);
  const bloom = new WarmBloom(camera);
  const film = new ShaderPass(new THREE.RawShaderMaterial(Film));
  film.uniforms.warmBloom.value = bloom.texture;
  film.uniforms.tDepth.value = buffer.depthTexture;
  film.uniforms.cameraNear.value = camera.near;
  film.uniforms.cameraFar.value = camera.far;
  pipeline.addPass(new RenderPass(scene, camera));
  pipeline.addPass(bloom);
  pipeline.addPass(film);
  let lastFrame = 0, budget = 0, measured = 0;
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    const pr = renderer.getPixelRatio();
    renderer.setSize(w, h, false);
    pipeline.setSize(w, h);
    film.uniforms.resolution.value.set(Math.max(1, w * pr), Math.max(1, h * pr));
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  function render(now, time) {
    const frame = now - lastFrame;
    lastFrame = now;
    if (!qa && frame > 0 && frame < 100) {
      budget += frame;
      measured++;
      if (measured === 90) {
        const average = budget / measured;
        const next = average > 21 ? Math.max(.66, scale * .89) : average < 11 ? Math.min(1, scale * 1.07) : scale;
        if (next !== scale) {
          scale = next;
          renderer.setPixelRatio(basePixelRatio * scale);
          pipeline.setPixelRatio(basePixelRatio * scale);
          resize();
        }
        measured = budget = 0;
      }
    }
    sky(camera, time);
    renderer.info.reset();
    pipeline.render();
  }
  resize();
  window.addEventListener('resize', resize);
  function lightingInfo() {
    return {
      moonlight: moon.intensity, hemisphere: hemisphere.intensity, exposure: renderer.toneMappingExposure,
      saturation: film.uniforms.saturation.value, contrast: film.uniforms.contrast.value,
      shadowMap: moon.shadow.mapSize.toArray(),
      bloom: { threshold: bloom.threshold, strength: bloom.strength, radius: bloom.radius, sources: bloom.sources.length },
    };
  }
  return { renderer, scene, camera, samples, bloom, render, lightingInfo };
}
