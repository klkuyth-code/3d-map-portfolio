import * as THREE from 'three';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mountBakedTown } from './BakedTown.js';
import { CharacterController } from './CharacterController.js';
import { growCanyon } from './CoralCanyon.js';
import { ExternalAssetLoader } from './ExternalAssetLoader.js';
import { OceanLife } from './OceanLife.js';
import { OceanWonders } from './OceanWonders.js';
import { loadOceanPanorama } from './OceanPanorama.js';
import { inspectSceneCamera, SceneCameras } from './SceneCameras.js';
import { views } from './StageFiveLayout.js';
import { lightSeabed } from './Seabed.js';
import { TownFixtures } from './TownFixtures.js';
import { WalkableWorld } from './WalkableWorld.js';
import { batchStaticTown, prepareGardenDetail } from './staticTown.js';
import { makeWaterColumn } from './WaterColumn.js';
import { WaterRenderer } from './WaterRenderer.js';
import { applyPreviewGlass } from './previewGlass.js';
import { refineWallVines } from './WallVines.js';
import stage5 from './config/stage5.json';
import './style.css';

const preview = document.querySelector('#preview');
const canvas = document.querySelector('#viewport');
const status = document.querySelector('#status');
const description = document.querySelector('#view-description');
const hint = document.querySelector('#interaction-hint');
const qualitySelect = document.querySelector('#render-quality');
const buttons = [...document.querySelectorAll('[data-view]')];
const { grading, lighting } = stage5;
const waterColor = grading.waterColor;
const staticCaster = 1;
const playerCaster = 2;
const doorCaster = 3;
const minimumBufferScale = 0.70;
const qualityPresets = { auto: null, high: 1, balanced: 0.85, smooth: minimumBufferScale };
const qualityPreferenceKey = 'portorosso-render-quality';

function readQualityPreference() {
  try {
    const saved = localStorage.getItem(qualityPreferenceKey);
    if (Object.hasOwn(qualityPresets, saved)) return saved;
  } catch {
    // The setting still works when the browser blocks storage.
  }
  return 'auto';
}

function addSun(scene, intensity, layer, half, size, radius) {
  const key = lighting.sun;
  const sun = new THREE.DirectionalLight(key.color, intensity);
  sun.name = layer === staticCaster ? 'Town sunlight' : 'Local roaming sunlight';
  sun.position.fromArray(key.position);
  sun.target.position.fromArray(key.target);
  sun.castShadow = true;
  const shadow = sun.shadow;
  shadow.camera = new THREE.OrthographicCamera(-half, half, half, -half, 1, 192);
  shadow.camera.layers.enable(layer);
  shadow.camera.layers.disable(0);
  if (layer === playerCaster) shadow.camera.layers.enable(doorCaster);
  shadow.mapSize.set(size, size);
  shadow.bias = layer === staticCaster ? -0.00013 : -0.00024;
  shadow.normalBias = layer === staticCaster ? 0.019 : 0.010;
  shadow.radius = radius;
  shadow.intensity = 0.90;
  shadow.autoUpdate = false;
  shadow.needsUpdate = true;
  scene.add(sun, sun.target);
  return sun;
}

function townScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(waterColor);
  scene.fog = new THREE.FogExp2(waterColor, grading.fogOverview);
  scene.add(new THREE.HemisphereLight('#c7e5ea', '#ce935d', 0.53));
  const key = lighting.sun;
  const localPower = key.intensity * 0.21;
  const sun = addSun(scene, key.intensity - localPower, staticCaster, 64, 2048, 2.9);
  const roamingSun = addSun(scene, localPower, playerCaster, 2.57, 512, 2.65);
  return { scene, sun, roamingSun };
}

function makeRenderer() {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.90;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  return renderer;
}

function configureStage(stage, scene, bloom, time, panorama) {
  const lights = new Map();
  const tintedMaterials = new Set();
  stage.updateMatrixWorld(true);
  stage.traverse((node) => {
    const name = node.userData.name ?? node.name;
    if (node.name === 'COLLIDERS' || node.userData.colliderKind) node.visible = false;
    if (node.isMesh) {
      const { material } = node;
      node.castShadow = node.userData.bakedTown ? node.userData.castShadow : !material.transparent
        && !node.userData.colliderKind && !/dunes|cobbles|paving|blossoms|branching stems|curved petals|sculpted leaves|cable|hemp rope|trim pin/i.test(name);
      node.receiveShadow = !node.userData.colliderKind;
      if (!tintedMaterials.has(material)) {
        tintedMaterials.add(material);
        if (/^lamp(?:\.\d+)?$/.test(material.name)) {
          material.emissive.set('#ffb759');
          material.emissiveIntensity *= 1.27;
        } else if (/^window(?:\.\d+)?$/.test(material.name)) {
          material.emissive.set('#ffbb5c');
          material.emissiveIntensity *= 1.34;
        }
        const metal = /^(?:Aged brass|Polished brass edge|Cast bronze)(?:\.\d+)?$/.test(material.name);
        if (metal || /^Bridge and Platform Bases/.test(material.name)) {
          material.envMap = scene.environment;
          material.envMapRotation.copy(scene.environmentRotation);
          material.envMapIntensity = metal ? 0.91 : 1.04;
          if (metal) {
            material.emissive.set('#b46b37');
            material.emissiveIntensity = 0.10;
          }
        }
      }
      if (/^lamp(?:\.\d+)?$/.test(material.name) && /lantern|pendant|festoon|sconce|fairy light/i.test(
        `${name} ${node.parent?.userData.name ?? node.parent?.name}`)) {
        bloom.addSource(node, '#ffb65c', 3.30);
      }
      if (/^window(?:\.\d+)?$/.test(material.name) && /honey glass pane|amber fanlight/i.test(name)) {
        bloom.addSource(node, '#ffb359', 1.12);
      }
      if (/^(?:bottle_glow|jelly_glow)$/.test(material.name) && /bottle/i.test(node.parent?.name)) {
        bloom.addSource(node, material.emissive, 2.0);
      }
    }
    if (node.userData.warmPreview) {
      const shop = /Gelateria|Post office/i.test(name);
      const bridge = /Bridge/.test(name);
      const square = name === 'PREVIEW_Hill festoon amber pool';
      if (!shop && !bridge && !square) return;
      const light = new THREE.PointLight(shop ? '#ffb25d' : '#ffb46a',
        node.userData.warmPreview * (shop ? 1.23 : bridge ? 1.90 : 2.54), node.userData.warmRadius || 8.88);
      node.getWorldPosition(light.position);
      lights.set(name, light);
      scene.add(light);
    }
  });
  applyPreviewGlass(stage, time, panorama.reflection);
  return lights;
}

const directions = new Map([
  ['KeyW', [0, 1]], ['ArrowUp', [0, 1]], ['KeyS', [0, -1]], ['ArrowDown', [0, -1]],
  ['KeyA', [-1, 0]], ['ArrowLeft', [-1, 0]], ['KeyD', [1, 0]], ['ArrowRight', [1, 0]],
]);
const modifiers = new Set(['ShiftLeft', 'ShiftRight', 'Space', 'KeyE']);

function bindInput(cameras) {
  const keys = new Set();
  const input = { x: 0, z: 0, run: false, jump: false, interact: false };
  window.addEventListener('keydown', (event) => {
    const adjustingQuality = event.target === qualitySelect;
    const editing = !adjustingQuality && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName);
    if (event.ctrlKey || event.altKey || event.metaKey || event.target?.isContentEditable || editing) return;
    if (!event.repeat && /^Digit[1-5]$/.test(event.code)) {
      if (adjustingQuality) qualitySelect.blur();
      cameras.setView(buttons[Number(event.code.slice(-1)) - 1].dataset.view);
    }
    if (!event.repeat && event.code === 'KeyH') preview.classList.toggle('recording');
    if (adjustingQuality && (event.code.startsWith('Arrow') || event.code === 'Space')) return;
    if (!cameras.roaming || (!directions.has(event.code) && !modifiers.has(event.code))) return;
    if (adjustingQuality && directions.has(event.code)) qualitySelect.blur();
    event.preventDefault();
    keys.add(event.code);
    if (!event.repeat && event.code === 'Space') input.jump = true;
    if (!event.repeat && event.code === 'KeyE') input.interact = true;
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => {
    keys.clear();
    input.jump = input.interact = false;
  });
  return {
    read() {
      input.x = input.z = 0;
      if (cameras.roaming) {
        for (const key of keys) {
          const dir = directions.get(key);
          if (dir) {
            input.x += dir[0];
            input.z += dir[1];
          }
        }
      }
      input.x = Math.sign(input.x);
      input.z = Math.sign(input.z);
      input.run = cameras.roaming && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
      return input;
    },
    clearActions() {
      input.jump = input.interact = false;
    },
  };
}

function gltfLoader() {
  const draco = new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG);
  return new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
}

async function start() {
  const { scene, sun, roamingSun } = townScene();
  const renderer = makeRenderer();
  const bloom = new WaterRenderer(renderer);
  const time = { value: 0 };
  const rootUrl = new URL(import.meta.env.BASE_URL, location.href);
  const loader = gltfLoader();
  const [{ scene: stage }, { scene: baked }, panorama] = await Promise.all([
    loader.loadAsync(new URL('assets/portorosso_stage5.glb', rootUrl).href),
    loader.loadAsync(new URL('assets/portorosso_stage5_baked.glb', rootUrl).href),
    loadOceanPanorama(renderer, scene, new URL('assets/textures/undersea_skybox_2k.jpg', rootUrl).href, lighting.oceanYaw),
  ]);
  bloom.panorama = panorama;
  const townBake = mountBakedTown(stage, baked);
  scene.add(stage);
  const vineDetails = refineWallVines(stage);
  const lights = configureStage(stage, scene, bloom, time, panorama);
  const world = new WalkableWorld(stage);
  const player = new CharacterController(stage, scene, world);
  const fixtures = new TownFixtures(stage, world, lights);
  const seabed = lightSeabed(stage, scene, time, panorama);
  const staticGeometry = batchStaticTown(stage, bloom);
  const garden = await prepareGardenDetail(stage);
  const column = makeWaterColumn(scene, time, seabed);
  const ocean = new OceanLife(stage, scene, time, bloom);
  const canyon = growCanyon(scene, seabed, time, ocean);
  const sunDirection = sun.position.clone().sub(sun.target.position);
  const wonders = new OceanWonders(scene, time, sunDirection.clone().normalize(), canyon.gates);
  const doorMeshes = new Set();
  for (const { hinge } of fixtures.doors) hinge.traverse((object) => doorMeshes.add(object));
  scene.traverse((node) => {
    if (node.isMesh && node.castShadow) node.layers.enable(doorMeshes.has(node) ? doorCaster : staticCaster);
  });
  const loop = stage.getObjectByName('REVIEW_LOOP');
  let fogGoal = grading.fogOverview;
  const cameras = new SceneCameras(canvas, views, world, player, (name, view) => {
    loop.visible = name === 'plan';
    fogGoal = name === 'plan' ? grading.fogPlan : name === 'overview' ? grading.fogOverview : grading.fogStreet;
    buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.view === name)));
    description.textContent = `${view.description} · H 隐藏界面`;
  });
  const input = bindInput(cameras);
  const external = new ExternalAssetLoader(loader, rootUrl, {
    character(asset, spec) {
      if (asset) {
        asset.frame.traverse((node) => { if (node.isMesh) node.layers.enable(playerCaster); });
        player.anchor.add(asset.frame);
      }
      player.setExternal(asset, spec);
    },
    scooter(asset, spec) {
      if (asset) {
        asset.frame.traverse((node) => { if (node.isMesh) node.layers.enable(staticCaster); });
        fixtures.scooter.add(asset.frame);
      }
      fixtures.setScooter(asset, spec);
      sun.shadow.needsUpdate = renderer.shadowMap.needsUpdate = true;
    },
    seahorse(asset, spec) {
      if (asset) {
        asset.frame.traverse((node) => { if (node.isMesh) node.layers.enable(staticCaster); });
        fixtures.seahorse.add(asset.frame);
      }
      fixtures.setSeahorse(asset, spec);
      sun.shadow.needsUpdate = renderer.shadowMap.needsUpdate = true;
    },
    clownfish: (asset, spec) => ocean.setFish(asset, spec),
  }, (active) => {
    canvas.dataset.externalModels = String(active.size);
  });
  let qualityMode = readQualityPreference();
  let bufferScale = qualityPresets[qualityMode] ?? 1;
  let samplingTime = 0;
  let samplingFrames = 0;
  let fastWindows = 0;
  function resizeWater(width = canvas.clientWidth, height = canvas.clientHeight) {
    if (!width || !height) return;
    const quality = (bufferScale - minimumBufferScale) / (1 - minimumBufferScale);
    const defaultRatio = Math.min(window.devicePixelRatio, 1.6);
    // Scale the grading pass too on large displays when the GPU is the bottleneck.
    const nativePixels = width * height * defaultRatio * defaultRatio;
    const pixelBudget = THREE.MathUtils.lerp(1280 * 720, nativePixels, quality);
    renderer.setPixelRatio(Math.min(defaultRatio, Math.sqrt(pixelBudget / (width * height))));
    renderer.setSize(width, height, false);
    bloom.setSize(width, height, bufferScale);
    column.setHeight(bloom.base.height);
  }
  function updateQualityLabel() {
    qualitySelect.options[0].textContent = qualityMode === 'auto'
      ? `自动 · ${Math.round(bufferScale * 100)}%` : '自动';
  }
  function setBufferScale(scale) {
    if (bufferScale !== scale) {
      bufferScale = scale;
      resizeWater();
    }
    updateQualityLabel();
  }
  function updateAdaptiveQuality(dt) {
    if (qualityMode !== 'auto' || document.hidden || dt >= 0.10) return;
    samplingTime += dt;
    samplingFrames++;
    if (samplingTime < 1.35) return;
    // Use a sustained sample to avoid switching quality during isolated hitches.
    const average = samplingTime / samplingFrames;
    fastWindows = average < 1 / 67 ? fastWindows + 1 : 0;
    const nextScale = average > 1 / 59 ? Math.max(minimumBufferScale, bufferScale - 0.08)
      : fastWindows >= 3 ? Math.min(1, bufferScale + 0.04) : bufferScale;
    if (nextScale !== bufferScale) {
      setBufferScale(nextScale);
      fastWindows = 0;
    }
    samplingTime = samplingFrames = 0;
  }
  qualitySelect.value = qualityMode;
  updateQualityLabel();
  qualitySelect.addEventListener('change', () => {
    qualityMode = qualitySelect.value;
    samplingTime = samplingFrames = fastWindows = 0;
    setBufferScale(qualityPresets[qualityMode] ?? 1);
    try {
      localStorage.setItem(qualityPreferenceKey, qualityMode);
    } catch {
      // Keep the in-session choice when preferences cannot be saved.
    }
    if (!qualitySelect.matches(':focus-visible')) qualitySelect.blur();
  });
  qualitySelect.disabled = false;
  const resize = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    cameras.resize();
    resizeWater(width, height);
  };
  cameras.setView('overview');
  resize();
  new ResizeObserver(resize).observe(canvas);
  buttons.forEach((button) => button.addEventListener('click', () => cameras.setView(button.dataset.view)));

  const visibleFrustum = new THREE.Frustum();
  const cameraProjection = new THREE.Matrix4();
  const actorShadow = new THREE.Sphere(new THREE.Vector3(), 2.1);
  const shadowPosition = new THREE.Vector3(Infinity, 0, 0);
  let dynamicShadow = false;
  function frame(dt, render = true, overrideInput) {
    time.value += dt;
    const action = overrideInput ?? input.read();
    player.update(dt, action, cameras.yaw);
    const nearby = fixtures.update(dt, player, cameras.roaming, action.interact);
    if (nearby.doorsMoved) player.shadowDirty = true;
    if (nearby.hint !== hint.textContent) {
      hint.textContent = nearby.hint;
      hint.hidden = !nearby.hint;
    }
    input.clearActions();
    cameras.update(dt);
    ocean.update(dt);
    wonders.update();
    scene.fog.density = THREE.MathUtils.damp(scene.fog.density, fogGoal, 9, dt);
    if (!render) return;
    column.update(cameras.camera, dt, fixtures);
    garden?.detailFor(cameras.camera);
    canyon.detailFor(cameras.camera);
    wonders.detailFor(cameras.camera);
    cameras.camera.updateMatrixWorld();
    cameraProjection.multiplyMatrices(cameras.camera.projectionMatrix, cameras.camera.matrixWorldInverse);
    visibleFrustum.setFromProjectionMatrix(cameraProjection);
    actorShadow.center.copy(player.position);
    const shadowVisible = player.castsAnimatedShadow && visibleFrustum.intersectsSphere(actorShadow);
    const needsLocal = player.shadowDirty || shadowVisible !== dynamicShadow
      || (shadowVisible && (player.mode !== 'idle' || shadowPosition.distanceToSquared(player.position) > 0.00001));
    if (needsLocal) {
      const center = roamingSun.target.position.copy(player.position);
      roamingSun.position.copy(center).add(sunDirection);
      // Only the moving actor and nearby door enter this small shadow map.
      roamingSun.shadow.needsUpdate = renderer.shadowMap.needsUpdate = true;
      shadowPosition.copy(player.position);
      dynamicShadow = shadowVisible;
      player.shadowDirty = false;
    }
    bloom.render(scene, cameras.camera);
  }
  renderer.shadowMap.needsUpdate = true;
  frame(1 / 60);
  let previous = null;
  renderer.setAnimationLoop((now) => {
    const dt = previous === null ? 1 / 60 : THREE.MathUtils.clamp((now - previous) / 1000, 0.001, 0.12);
    previous = now;
    updateAdaptiveQuality(dt);
    frame(dt);
  });
  canvas.dataset.externalModels = '0';
  external.start();
  canvas.dataset.ready = 'true';
  canvas.dataset.bakedSurfaces = String(townBake.patches);
  status.hidden = true;
  if (import.meta.env.DEV) {
    window.__qaMoveCamera = (position, target, options = {}) => {
      const valid = (point) => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite);
      if (!valid(position) || !valid(target)) throw new TypeError('Camera requires two finite [x, y, z] points.');
      inspectSceneCamera(cameras, position, target, options);
      loop.visible = false;
      fogGoal = options.fog ?? (options.height ? grading.fogOverview : grading.fogStreet);
      scene.fog.density = fogGoal;
      frame(0.001);
    };
    const qa = new URLSearchParams(location.search).get('qa');
    if (qa === 'stage3' || qa === 'stage5') {
      window[qa] = { THREE, scene, stage, cameras, player, world, fixtures, ocean, wonders, external, seabed, canyon, column, bloom,
        staticGeometry, garden, vineDetails, townBake, time, frame, pause: () => renderer.setAnimationLoop(null) };
    }
  }
}

start().catch((error) => {
  console.error(error);
  status.textContent = '场景载入失败。请检查本地开发服务器和浏览器的 WebGL 2 支持。';
});
