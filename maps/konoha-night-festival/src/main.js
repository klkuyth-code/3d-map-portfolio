import './style.css';
import * as THREE from 'three';
import { createRenderSystem } from './rendering.js';
import { MaterialLibrary } from './materials.js';
import { buildWorld } from './world.js';
import { makeControls } from './controls.js';
import { buildHero } from './hero.js';
import { buildMotion } from './motion.js';
import { makeSwaps } from './swaps.js';
import { createModelLoader, loadLandmarkModels } from './landmark_models.js';
import { landmarkInfo } from './landmarks.js';
import { makeFestivalVideo } from './festival_video.js';
import { CAMERAS, CLIFF, DISTRICT, DOOR_HEIGHT, HERO, RAMEN, getLandY, getStreetY } from './blueprint.js';

const $ = id => document.getElementById(id);

async function main() {
  const qa = new URLSearchParams(location.search).has('qa');
  const loader = createModelLoader();
  const { scene, renderer, camera, samples, bloom, lightingInfo, render } = createRenderSystem($('world'));
  const canvas = renderer.domElement;
  const materials = new MaterialLibrary(renderer, samples);
  const [{ manifest, models, baked }] = await Promise.all([loadLandmarkModels(loader), materials.prepare()]);
  const kit = buildWorld(scene, materials, { manifest, models, baked });
  const hero = buildHero(scene, materials);
  const motion = buildMotion(scene, materials, kit);
  const video = makeFestivalVideo($('movie'), $('movie-player'), $('movie-close'), () => canvas.focus({ preventScroll: true }));
  const swaps = makeSwaps(kit, hero, loader);
  await swaps.reloadModels();
  if (!swaps.heroInfo() || !swaps.cliffInfo()) throw new Error('主角或火影岩模型未加载');
  bloom.captureSources(scene);

  const buttons = [...$('shots').querySelectorAll('button')];
  const ui = {
    place: $('place'),
    prompt: $('prompt'),
    toggleHidden: () => document.body.classList.toggle('clean'),
    update(mode, selected) {
      const walk = mode === 'walk';
      $('mode').setAttribute('aria-pressed', String(walk));
      $('mode-label').textContent = walk ? '手动漫步' : '电影赏景';
      $('mode').querySelector('.switch').textContent = walk ? '切换赏景' : '切换漫步';
      $('controls').hidden = !walk;
      $('shots').hidden = walk;
      for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.shot === selected));
    },
  };

  const controls = makeControls(canvas, camera, kit, hero, ui, video);
  $('replay').addEventListener('click', () => controls.startOpening());
  $('mode').addEventListener('click', () => controls.toggleMode());
  buttons.forEach(button => button.addEventListener('click',
    () => controls.shotFlight(CAMERAS.find(shot => shot.id === button.dataset.shot))));
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const frames = [];
  const buildingAudit = { opaque: 0, invalid: [] };
  scene.traverse(object => {
    if (!object.isMesh || !object.parent?.userData.landmark || object.userData.sign) return;
    const mats = [].concat(object.material);
    if (mats.every(material => material.isMeshStandardMaterial && !material.transparent &&
        material.depthWrite && material.opacity === 1 && material.alphaMap === null && material.map)) {
      buildingAudit.opaque += object.userData.buildingCount ?? 1;
    } else buildingAudit.invalid.push(object.parent.name);
  });
  const assetReport = landmarkInfo(kit, manifest);
  const geometry = {
    landmarks: assetReport, opaque: buildingAudit, colliders: kit.blocks.length,
    gate: kit.named.get('gate_anchor').userData, strings: kit.festival.count, lanterns: kit.festival.lanterns,
    terrain: DISTRICT, rock: CLIFF, hero: HERO, door: DOOR_HEIGHT,
  };
  let last = performance.now(), time = 0, ready = false, frozenTime = null, hold = false;
  function stats() {
    const total = frames.reduce((a, b) => a + b, 0);
    const sorted = frames.slice().sort((a, b) => a - b);
    const p95 = sorted[Math.floor((sorted.length - 1) * .95)];
    return {
      gpu, count: frames.length, fps: total ? Math.round(frames.length * 100000 / total) / 100 : 0,
      frameP95Ms: p95 == null ? null : Number(p95.toFixed(2)), drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles, samples, viewport: [canvas.width, canvas.height],
    };
  }
  function inspect(withBounds = false) {
    const bounds = withBounds && hero.root.visible ? new THREE.Box3().setFromObject(hero.root, true) : null;
    return {
      geometry, stats: stats(), motion: controls.state(), video: video.state(), lighting: lightingInfo(),
      heroModel: swaps.heroInfo(), cliffModel: swaps.cliffInfo(),
      heroBounds: bounds?.getSize(new THREE.Vector3()).toArray() ?? null, heroFeet: bounds?.min.y ?? null,
      fog: { color: '#' + scene.fog.color.getHexString().toUpperCase(), density: scene.fog.density },
    };
  }

  function draw(now) {
    motion(frozenTime ?? time, canvas.height);
    render(now, frozenTime ?? time);
  }
  function update(now) {
    const ms = Math.max(0, now - last);
    const dt = THREE.MathUtils.clamp(ms / 1000, .0001, .085);
    last = now;
    if (ready && ms > 0) {
      frames.push(ms);
      if (frames.length > 720) frames.shift();
    }
    time += dt;
    if (!hold) {
      controls.tick(dt, Math.min(ms / 1000, .25));
      swaps.animate(dt, controls.state(), frozenTime !== null);
    }
    draw(now);
    if (!ready) {
      ready = true;
      window.__qaReady = true;
      $('loading').hidden = true;
    }
    requestAnimationFrame(update);
  }

  function seedShot(id) {
    if (id !== 'ichiraku' && id !== 'swing') throw new RangeError('Unknown seed ' + id);
    return CAMERAS.find(camera => camera.id === id);
  }
  async function captureSeed(id) {
    const shot = seedShot(id);
    controls.qaCamera(shot);
    ui.update('orbit', id);
    swaps.animate(0, controls.state(), true);
    await new Promise(resolve => requestAnimationFrame(resolve));
    draw(performance.now());
    const image = canvas.toDataURL('image/png');
    return image;
  }

  window.__konoha = {
    replayOpening: controls.startOpening, bindFestivalVideo: video.bind, captureSeed,
    reloadModels: swaps.reloadModels, bindVideo: swaps.bindVideo, paintInfo: inspect,
  };
  if (qa) {
    window.__konoha.qa = {
      cameras: CAMERAS, getStreetY, getLandY, ramen: RAMEN, geometry,
      beginTiming: () => { frames.length = 0; },
      freeze: value => { frozenTime = value; },
      hold: value => { hold = value; },
      shot: controls.qaCamera, teleport: controls.teleport, runView: controls.enableRunView,
      elbows: swaps.elbows,
      seedShot: id => { document.body.classList.add('clean'); controls.qaCamera(seedShot(id)); },
      trailerFrame(spec) {
        hold = true;
        $('loading').hidden = true;
        document.body.classList.add('clean');
        camera.position.fromArray(spec.pos);
        camera.fov = spec.fov;
        camera.updateProjectionMatrix();
        camera.lookAt(...spec.target);
        if (spec.roll) camera.rotateZ(spec.roll);
        hero.root.visible = Boolean(spec.hero);
        if (spec.hero) {
          const { x, z, jumpY = 0, yaw = 0, clip = 'Idle', clipTime = 0 } = spec.hero;
          const floorY = getLandY(x, z);
          hero.root.position.set(x, floorY + jumpY, z);
          hero.root.rotation.set(0, yaw, 0);
          hero.root.updateMatrixWorld(true);
          hero.updateContact(floorY);
          swaps.setHeroPose(clip, clipTime);
        }
        const worldTime = spec.worldTime ?? 0;
        motion(worldTime, canvas.height);
        render(worldTime * 1000, worldTime);
      },
    };
  }
  controls.startOpening();
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    $('loading').textContent = '图形上下文已中断。刷新页面重新载入。';
    $('loading').hidden = false;
  });
  requestAnimationFrame(update);
}

main().catch(error => {
  $('loading').textContent = '街区载入失败。请查看控制台。';
  $('loading').hidden = false;
  console.error(error);
});
