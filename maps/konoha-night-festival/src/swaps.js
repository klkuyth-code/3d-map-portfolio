import * as THREE from 'three';
import { heroFestivalWarmth } from './hero.js';
import { assetUrl } from './asset-url.js';

const NINJA_FILE = 'ninja_hero.glb';
const TRANSITION = .2;
const MOTION = { Idle: /idle|stand/i, Walk: /walk/i, Run: /run|sprint/i, Jump: /jump|air/i };
const HERO_COLOR_COOL = new THREE.Color('#DCE6F5');
const HERO_COLOR_WARM = new THREE.Color('#FFE4C2');
const HERO_EMISSIVE_COOL = new THREE.Color('#6E8BB8');
const HERO_EMISSIVE_WARM = new THREE.Color('#E29250');

function syncHeroTone(slot) {
  if (!slot.model || !slot.heroMaterials?.length) return;
  const w = heroFestivalWarmth(slot.anchor.position);
  for (const mat of slot.heroMaterials) {
    mat.color.copy(HERO_COLOR_COOL).lerp(HERO_COLOR_WARM, w);
    mat.emissive.copy(HERO_EMISSIVE_COOL).lerp(HERO_EMISSIVE_WARM, w);
    mat.emissiveIntensity = .15 + w * .13;
  }
}

function release(scene) {
  const geometries = new Set(), materials = new Set(), textures = new Set(), skeletons = new Set();
  scene.traverse(child => {
    if (!child.isMesh) return;
    geometries.add(child.geometry);
    if (child.isSkinnedMesh) skeletons.add(child.skeleton);
    for (const material of [].concat(child.material)) {
      materials.add(material);
      for (const [key, v] of Object.entries(material)) if (key !== 'envMap' && v?.isTexture) textures.add(v);
    }
  });
  geometries.forEach(g => g.dispose());
  materials.forEach(m => m.dispose());
  textures.forEach(t => t.dispose());
  skeletons.forEach(s => s.dispose());
}

export function makeSwaps(kit, hero, loader) {
  const screens = kit.screens;
  const originalMaterials = new Map([...screens].map(([k, m]) => [k, m.material]));
  const videos = new Map();
  const pendingVideos = new Map();
  const roles = new Map([['hero', { anchor: hero.root, isHero: true }],
    ['hokage_rock', { anchor: kit.cliff.anchor }]]);
  let activeModelRevision = 0;

  function applyModel(slot, model, entry) {
    if (slot.model) {
      slot.mixer?.stopAllAction();
      slot.mixer?.uncacheRoot(slot.model);
      slot.model.removeFromParent();
      release(slot.model);
    }
    slot.model = model?.scene ?? null;
    slot.tag = entry?.revision ?? null;
    slot.mixer = null;
    slot.actions = new Map();
    slot.active = null;
    slot.held = false;
    slot.lastJumps = 0;
    slot.skinned = [];
    slot.heroMaterials = [];
    if (slot.model) {
      slot.anchor.add(slot.model);
      slot.model.traverse(object => {
        if (!object.isMesh) return;
        object.receiveShadow = true;
        if (!slot.isHero && entry.file === 'hokage_rock.glb' && object.material.map) {
          object.material.color.set('#B8CEF0');
          object.material.roughness = .92;
          object.material.emissive.set('#587BA8');
          object.material.emissiveMap = object.material.map;
          object.material.emissiveIntensity = .34;
        }
        if (slot.isHero) {
          object.castShadow = true;
          object.material.roughness = .88;
          object.material.metalness = 0;
          if (object.material.specularColor) object.material.specularColor.set('#FFE0B8');
          if ('specularIntensity' in object.material) object.material.specularIntensity = .12;
          object.material.emissiveMap = object.material.map;
          if (!slot.heroMaterials.includes(object.material)) slot.heroMaterials.push(object.material);
          if (object.isSkinnedMesh) {
            object.frustumCulled = false;
            slot.skinned.push(object);
          }
        }
      });
      if (slot.isHero) syncHeroTone(slot);
      if (model.animations.length) {
        slot.mixer = new THREE.AnimationMixer(slot.model);
        const idle = model.animations.find(clip => MOTION.Idle.test(clip.name)) ?? model.animations[0];
        for (const [name, pattern] of Object.entries(MOTION)) {
          const clip = model.animations.find(clip => pattern.test(clip.name)) ?? idle;
          const action = slot.mixer.clipAction(clip);
          action.timeScale = entry.playback?.[name] ?? 1;
          if (name === 'Jump' && clip !== idle) {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
          }
          slot.actions.set(name, action);
        }
      }
    }
  }

  async function reloadModels() {
    const current = ++activeModelRevision;
    const response = await fetch(assetUrl('models/manifest.json'), { cache: 'no-store' });
    if (!response.ok) throw new Error('Model manifest unavailable: ' + response.status);
    const assets = await response.json();
    const applied = [];
    for (const [role, slot] of roles) {
      const entry = assets[role];
      if (slot.tag === (entry?.revision ?? null)) continue;
      if (entry) {
        const allowed = [role + '-' + entry.revision + '.glb', role + '.glb'];
        if (role === 'hero') allowed.push(NINJA_FILE);
        if (!allowed.includes(entry.file) || !/^[a-f0-9]{16}$/.test(entry.revision)) {
          throw new Error('Unexpected model filename for ' + role);
        }
      }
      const model = entry ? await loader.loadAsync(assetUrl('models/' + entry.file + '?v=' + encodeURIComponent(entry.revision))) : null;
      if (current !== activeModelRevision) {
        if (model) release(model.scene);
        return applied;
      }
      if (entry?.file === NINJA_FILE) {
        let texturedSkin = false;
        model.scene.traverse(object => {
          if (object.isSkinnedMesh && object.material.map && object.material.normalMap) texturedSkin = true;
        });
        const clips = new Set(model.animations.map(clip => clip.name));
        if (!texturedSkin || Object.keys(MOTION).some(name => !clips.has(name))) {
          release(model.scene);
          throw new Error('Ninja model is missing skin, color, normal map or a required clip.');
        }
      }
      applyModel(slot, model, entry);
      applied.push(role);
    }
    return applied;
  }

  function clearVideo(id) {
    const previous = videos.get(id);
    if (!previous) return;
    if (previous.owned) previous.video.pause();
    previous.material.map.dispose();
    previous.material.dispose();
    videos.delete(id);
  }

  async function bindVideo(id, source) {
    const screen = screens.get(id);
    if (!screen) throw new RangeError('Unknown video slot ' + id);
    const revision = Symbol(id);
    pendingVideos.set(id, revision);
    if (source == null) {
      screen.material = originalMaterials.get(id);
      screen.visible = !screen.userData.hiddenScreen;
      clearVideo(id);
      return;
    }
    const owned = !(source instanceof HTMLVideoElement);
    const video = owned ? document.createElement('video') : source;
    if (owned) {
      video.src = source;
      video.loop = true;
      video.playsInline = true;
      video.muted = true;
    }
    await video.play();
    if (pendingVideos.get(id) !== revision) {
      if (owned) video.pause();
      return;
    }
    const texture = new THREE.VideoTexture(video);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map: texture, fog: true, toneMapped: true });
    clearVideo(id);
    screen.material = material;
    screen.visible = true;
    videos.set(id, { video, material, owned });
  }

  function animate(dt, state, freeze) {
    const slot = roles.get('hero');
    syncHeroTone(slot);
    if (!slot.mixer) return;
    if (state.mode === 'qa' && freeze) {
      if (!slot.held) {
        slot.mixer.stopAllAction();
        slot.active = slot.actions.get('Idle').reset().setEffectiveWeight(1).play();
        slot.mixer.update(0);
        slot.held = true;
      }
      return;
    }
    slot.held = false;
    const label = state.mode !== 'walk' ? 'Idle'
      : !state.grounded ? 'Jump' : state.speed > 3.4 ? 'Run' : state.speed > .25 ? 'Walk' : 'Idle';
    const action = slot.actions.get(label);
    if (action !== slot.active) {
      action.reset().setEffectiveWeight(1).play();
      slot.active?.crossFadeTo(action, TRANSITION, false);
      slot.active = action;
    } else if (label === 'Jump' && state.jumps > slot.lastJumps) {
      action.reset().play();
    }
    slot.lastJumps = state.jumps;
    slot.mixer.update(dt);
  }

  function setHeroPose(clipName, clipTime = 0) {
    const slot = roles.get('hero');
    syncHeroTone(slot);
    if (!slot.mixer || !slot.actions.size) return;
    const action = slot.actions.get(clipName) ?? slot.actions.get('Idle');
    if (!action) return;
    slot.mixer.stopAllAction();
    slot.mixer.setTime(0);
    action.reset().setEffectiveWeight(1).play();
    const dur = action.getClip().duration || 1;
    action.time = clipName === 'Jump'
      ? Math.min(Math.max(0, clipTime), Math.max(0, dur - 1e-4))
      : ((clipTime % dur) + dur) % dur;
    slot.active = action;
    slot.held = true;
    slot.mixer.update(0);
    slot.model?.updateMatrixWorld(true);
  }

  function heroInfo() {
    const slot = roles.get('hero');
    if (!slot.model) return null;
    return {
      revision: slot.tag, clip: slot.active?.getClip().name ?? null, time: slot.active?.time ?? null,
      clips: [...slot.actions.keys()], transition: TRANSITION,
      skins: slot.skinned.length, bones: slot.skinned[0]?.skeleton.bones.length ?? 0,
      textured: slot.skinned.some(mesh => Boolean(mesh.material.map && mesh.material.normalMap)),
      casts: slot.skinned.every(mesh => mesh.castShadow), receives: slot.skinned.every(mesh => mesh.receiveShadow),
    };
  }
  function elbows() {
    const { model } = roles.get('hero');
    model.updateWorldMatrix(true, true);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    return Object.fromEntries(['Left', 'Right'].map(side => {
      model.getObjectByName('mixamorig' + side + 'Arm').getWorldPosition(a);
      model.getObjectByName('mixamorig' + side + 'ForeArm').getWorldPosition(b);
      model.getObjectByName('mixamorig' + side + 'Hand').getWorldPosition(c);
      return [side, THREE.MathUtils.radToDeg(a.sub(b).angleTo(c.sub(b)))];
    }));
  }

  function cliffInfo() {
    const { model, tag } = roles.get('hokage_rock');
    if (!model) return null;
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    return { revision: tag, base: [center.x, box.min.y, center.z],
      size: box.getSize(new THREE.Vector3()).toArray(),
      trees: kit.layout.places.filter(site => site.category === 'ridge').length };
  }

  return { reloadModels, bindVideo, animate, setHeroPose, heroInfo, cliffInfo, elbows, screenIds: [...screens.keys()] };
}
