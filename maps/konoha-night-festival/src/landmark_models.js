import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetUrl } from './asset-url.js';
import { LANDMARK_FILES } from './scene_layout.js';

export function createModelLoader() {
  const draco = new DRACOLoader().setDecoderPath(assetUrl('decoders/draco/'));
  draco.setWorkerLimit(3);
  return new GLTFLoader().setDRACOLoader(draco);
}

function refinePaint(map) {
  if (!map) return;
  const canvas = document.createElement('canvas');
  canvas.width = map.image.width;
  canvas.height = map.image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(map.image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    // Deepen washed dark crevices slightly and preserve crisp painterly wood/plaster contrast.
    for (let c = 0; c < 3; c++) {
      const v = data[i + c] / 255;
      const curved = v < .42 ? v * (.92 + .19 * (v / .42)) : Math.min(1, .42 + (v - .42) * 1.04);
      data[i + c] = Math.max(0, Math.min(255, Math.round(curved * 255)));
    }
  }
  ctx.putImageData(pixels, 0, 0);
  map.source = new THREE.TextureSource(canvas);
  map.needsUpdate = true;
}

function staticParts(gltf) {
  const parts = [], corrected = new Set();
  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene, true);
  gltf.scene.traverse(object => {
    if (!object.isMesh) return;
    const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld);
    const material = object.material;
    material.transparent = false;
    material.opacity = 1;
    material.depthWrite = true;
    material.alphaMap = null;
    material.alphaTest = 0;
    material.side = THREE.DoubleSide;
    material.shadowSide = THREE.FrontSide;
    material.metalness = 0;
    material.roughness = .84;
    if (material.isMeshPhysicalMaterial) material.specularIntensity = .22;
    if (material.map && !corrected.has(material.map)) {
      corrected.add(material.map);
      refinePaint(material.map);
    }
    parts.push({ geometry, material });
  });
  if (!parts.length) throw new Error('Landmark GLB contains no mesh');
  return { parts, bounds: [box.min.toArray(), box.max.toArray()] };
}

async function loadCyclesTexture(loader, url, isGI) {
  const tex = await loader.loadAsync(url);
  tex.flipY = false;
  tex.channel = 1;
  tex.colorSpace = isGI ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function attenuateBakedRealtime(mat, directScale, indirectScale) {
  mat.customProgramCacheKey = () => `baked_rt_${directScale}_${indirectScale}`;
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_maps>',
      `reflectedLight.directDiffuse *= ${directScale.toFixed(3)};\n`
      + `reflectedLight.directSpecular *= ${directScale.toFixed(3)};\n`
      + `irradiance *= ${indirectScale.toFixed(3)};\n`
      + '#include <lights_fragment_maps>',
    );
  };
}

function configureBakedStage(gltf, giTex, aoTex) {
  const group = gltf.scene;
  group.name = 'konoha_stage_baked';
  const seen = new Set();
  group.traverse(object => {
    if (!object.isMesh) return;
    const isLantern = object.name.endsWith('_lanterns');
    const isSign = object.name.endsWith('_face');
    const mats = [].concat(object.material);
    for (const mat of mats) {
      if (seen.has(mat)) continue;
      seen.add(mat);
      mat.transparent = false;
      mat.opacity = 1;
      mat.depthWrite = true;
      mat.alphaMap = null;
      mat.side = THREE.DoubleSide;
      mat.shadowSide = THREE.FrontSide;
      mat.metalness = 0;
      if (isLantern) {
        mat.emissive.set('#FF8E34');
        mat.emissiveIntensity = 1.75;
        mat.roughness = .85;
      } else if (isSign) {
        mat.emissive.set('#FFD48A');
        mat.emissiveMap = mat.map;
        mat.emissiveIntensity = 1.45;
        mat.roughness = .78;
      } else {
        mat.roughness = Math.max(.80, mat.roughness ?? .88);
        mat.lightMap = giTex;
        mat.aoMap = aoTex;
        mat.aoMapIntensity = .30;
        if (mat.name === 'stage_soil') {
          mat.lightMapIntensity = Math.PI * 3.0 * .62;
          mat.color.r *= .82;
          mat.color.g *= .78;
          mat.color.b *= .72;
          attenuateBakedRealtime(mat, .26, .22);
        } else {
          mat.lightMapIntensity = Math.PI * 3.0 * .65;
          if (mat.name === 'stage_gate' || mat.name === 'stage_plaster') {
            mat.color.multiplyScalar(.84);
          }
          attenuateBakedRealtime(mat, .58, .52);
        }
      }
      mat.needsUpdate = true;
    }
    if (isLantern || isSign) {
      object.userData.bloom = true;
      object.userData.sign = true;
      object.castShadow = false;
      object.receiveShadow = false;
    } else {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  return group;
}

function configureBakedHero(gltf, giTex, aoTex) {
  const group = gltf.scene;
  group.name = 'konoha_hero_baked';
  group.userData.landmark = 'konoha_hero_baked';
  const seen = new Set();
  group.traverse(object => {
    if (!object.isMesh) return;
    const mats = [].concat(object.material);
    for (const mat of mats) {
      if (seen.has(mat)) continue;
      seen.add(mat);
      mat.transparent = false;
      mat.opacity = 1;
      mat.depthWrite = true;
      mat.alphaMap = null;
      mat.alphaTest = 0;
      mat.side = THREE.DoubleSide;
      mat.shadowSide = THREE.FrontSide;
      mat.metalness = 0;
      mat.roughness = .84;
      mat.lightMap = giTex;
      mat.lightMapIntensity = Math.PI * 3.0 * .78;
      mat.aoMap = aoTex;
      mat.aoMapIntensity = .28;
      attenuateBakedRealtime(mat, .72, .68);
      mat.needsUpdate = true;
    }
    object.castShadow = true;
    object.receiveShadow = true;
  });
  return group;
}

export async function loadLandmarkModels(loader) {
  const response = await fetch(assetUrl('models/manifest.json'), { cache: 'no-store' });
  if (!response.ok) throw new Error('Unable to read landmark manifest');
  const manifest = await response.json();
  const texLoader = new THREE.TextureLoader();
  const [entries, stageGltf, heroGltf, stageGI, stageAO, heroGI, heroAO] = await Promise.all([
    Promise.all(LANDMARK_FILES.map(async key => {
      const info = manifest[key];
      if (info?.file !== key + '.glb' || !/^[a-f0-9]{16}$/.test(info.revision)) {
        throw new Error('Required landmark missing from manifest: ' + key);
      }
      const gltf = await loader.loadAsync(assetUrl('models/' + info.file + '?v=' + info.revision));
      const model = staticParts(gltf);
      if (model.bounds.flat().some((v, i) => Math.abs(v - info.bounds.flat()[i]) > .001)) {
        throw new Error('Landmark bounds mismatch: ' + key + ' ' + JSON.stringify(model.bounds) + ' vs ' + JSON.stringify(info.bounds));
      }
      return [key, model.parts];
    })),
    loader.loadAsync(assetUrl('models/konoha_stage_baked.glb')),
    loader.loadAsync(assetUrl('models/konoha_hero_baked.glb')),
    loadCyclesTexture(texLoader, assetUrl('textures/cycles_night_stage.jpg'), true),
    loadCyclesTexture(texLoader, assetUrl('textures/cycles_ao_stage.jpg'), false),
    loadCyclesTexture(texLoader, assetUrl('textures/cycles_night_buildings.jpg'), true),
    loadCyclesTexture(texLoader, assetUrl('textures/cycles_ao_buildings.jpg'), false),
  ]);
  const models = new Map(entries);
  const stage = configureBakedStage(stageGltf, stageGI, stageAO);
  const hero = configureBakedHero(heroGltf, heroGI, heroAO);
  return { manifest, models, baked: { stage, hero } };
}
