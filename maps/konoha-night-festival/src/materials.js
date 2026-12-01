import * as THREE from 'three';
import palette from './palette.json';
import { assetUrl } from './asset-url.js';
const SIGN_KEYS = ['gate_a', 'gate_n', 'shinobi', 'shinobi_white', 'fire', 'fire_white', 'academy', 'ichiraku_0', 'ichiraku_1',
  'ichiraku_2', 'ichiraku_3', 'ichiraku_4', 'ramen_lantern', 'gas', 'udon', 'yamaya', 'will', 'notice', 'poster', 'leaf'];
const THIN_SURFACES = new Set(['tile', 'tileRed', 'weatherTin', 'greenTin', 'blueTin', 'noren', 'navyCloth', 'flag']);
const ATLAS_FILES = ['surface_albedo.png', 'light_day.png', 'light_dusk.png', 'light_ao.png'];
const CYCLES_ENCODED_RANGE = 2.25;
const BAKED_LIGHT_SCALE = { day: .27, dusk: .32 };
const DETAIL_MAPS = new Set(['soil', 'school']);

function nativeOptions() {
  return { transparent: false, opacity: 1, depthWrite: true, alphaMap: null };
}

export class MaterialLibrary {
  constructor(renderer, samples) {
    this.textures = new Map();
    this.materials = new Map();
    this.dynamic = [];
    this.baked = [];
    this.msaa = samples > 1;
    this.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }

  tile(key) { return palette[key]?.tile ?? 1; }

  async prepare() {
    const loader = new THREE.TextureLoader();
    const requirements = new Map();
    for (const spec of Object.values(palette)) {
      if (spec.map) requirements.set(spec.map + '_diff.jpg', true);
      if (spec.normal) requirements.set(spec.map + '_nor_gl.jpg', false);
      if (spec.file) requirements.set(spec.file, true);
    }
    SIGN_KEYS.forEach(key => requirements.set('sign_' + key + '.png', true));
    requirements.set('contact.png', true);
    requirements.set('anime_steam.png', true);
    await Promise.all([...requirements].map(async ([name, rgb]) => {
      const tex = await loader.loadAsync(assetUrl('textures/' + name));
      tex.name = name;
      tex.colorSpace = rgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (ATLAS_FILES.includes(name)) {
        tex.channel = 1;
        tex.minFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
      } else if (!name.endsWith('.png')) {
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = this.anisotropy;
      }
      this.textures.set(name, tex);
    }));
    this.day = this.textures.get('light_day.png');
    this.dusk = this.textures.get('light_dusk.png');
    this.ao = this.textures.get('light_ao.png');
    this.albedo = this.textures.get('surface_albedo.png');
    this.mode = 'night';
    this.setMode('night');
  }

  material(key, baked = false, instanced = false, vertexColors = true) {
    const id = key + '|' + baked + '|' + instanced + '|' + vertexColors;
    if (this.materials.has(id)) return this.materials.get(id);
    let material;
    if (key.startsWith('sign_')) {
      material = new THREE.MeshStandardMaterial({
        ...nativeOptions(),
        name: key, map: this.textures.get(key + '.png'),
        roughness: .94, alphaTest: .28, alphaToCoverage: this.msaa,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
    } else {
      const spec = palette[key];
      if (!spec) throw new Error('Missing material ' + key);
      const map = this.textures.get(spec.file ?? (spec.map + '_diff.jpg')) ?? null;
      const normalMap = spec.normal ? this.textures.get(spec.map + '_nor_gl.jpg') : null;
      const atlasColor = baked && !DETAIL_MAPS.has(key);
      const options = {
        ...nativeOptions(),
        name: key,
        color: atlasColor ? '#FFFFFF' : spec.color,
        map: atlasColor ? this.albedo : map,
        alphaTest: spec.alphaTest ?? 0,
        side: spec.doubleSide || THIN_SURFACES.has(key) ? THREE.DoubleSide : THREE.FrontSide,
        vertexColors: !atlasColor && vertexColors && !instanced,
      };
      if (spec.lambert) {
        material = new THREE.MeshLambertMaterial(options);
      } else {
        material = new THREE.MeshStandardMaterial({
          ...options,
          roughness: spec.roughness,
          metalness: spec.metalness ?? 0,
          normalMap,
          normalScale: new THREE.Vector2(spec.normal ?? 1, spec.normal ?? 1),
        });
      }
      if (spec.emissive) {
        material.emissive.set(spec.emissive);
        material.emissiveIntensity = spec.emission ?? 0;
        if (spec.duskEmission) {
          material.emissiveMap = map;
          this.dynamic.push({ material, spec });
          if (this.mode === 'night') material.emissiveIntensity = ({ shoji: 1.16, streetlamp: .73, lantern: 1.38 }[key] ?? spec.duskEmission);
        }
      }
      if (baked) {
        material.lightMap = this[this.mode];
        material.lightMapIntensity = Math.PI * CYCLES_ENCODED_RANGE * BAKED_LIGHT_SCALE[this.mode];
        material.aoMap = this.ao;
        material.aoMapIntensity = .32;
        this.baked.push(material);
      }
    }
    this.materials.set(id, material);
    return material;
  }

  setMode(mode) {
    this.mode = mode;
    for (const material of this.baked) {
      material.lightMap = this[mode];
      material.lightMapIntensity = Math.PI * CYCLES_ENCODED_RANGE * BAKED_LIGHT_SCALE[mode];
    }
    for (const { material, spec } of this.dynamic) {
      material.emissiveIntensity = mode === 'night' ? ({ shoji: 1.16, streetlamp: .73, lantern: 1.38 }[material.name] ?? spec.duskEmission) : spec.emission;
    }
  }
}
