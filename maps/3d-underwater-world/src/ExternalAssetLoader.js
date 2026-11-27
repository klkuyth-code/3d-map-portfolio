import { Box3, Group, MathUtils, Vector3 } from 'three';

function inspectGlb(bytes) {
  if (bytes.byteLength < 20) throw new Error('Incomplete GLB');
  const data = new DataView(bytes);
  if (data.getUint32(0, true) !== 0x46546c67 || data.getUint32(4, true) !== 2
    || data.getUint32(8, true) !== bytes.byteLength || data.getUint32(16, true) !== 0x4e4f534a) {
    throw new Error('Invalid GLB header');
  }
  const jsonSize = data.getUint32(12, true);
  const metadata = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonSize)));
  const binHeader = 20 + jsonSize;
  const hasBin = binHeader + 8 <= bytes.byteLength && data.getUint32(binHeader + 4, true) === 0x004e4942;
  const binSize = hasBin ? data.getUint32(binHeader, true) : 0;
  const hasLocalImages = (metadata.images ?? []).every((image) => image.uri === undefined
    || /^data:image\/(png|jpeg|webp|avif);base64,/i.test(image.uri));
  const hasExternalBuffer = (metadata.buffers ?? []).some((buffer, index) => {
    if (buffer.uri !== undefined) return true;
    if (index === 0) return buffer.byteLength > binSize;
    return !buffer.extensions?.EXT_meshopt_compression?.fallback
      && !buffer.extensions?.KHR_meshopt_compression?.fallback;
  });
  if (metadata.asset?.version !== '2.0' || !metadata.meshes?.length || !hasLocalImages
    || metadata.extensionsRequired?.includes('KHR_texture_basisu')
    || binHeader + (hasBin ? 8 + binSize : 0) > bytes.byteLength
    || hasExternalBuffer) {
    throw new Error('Asset must be a self-contained glTF 2.0 binary');
  }
  return { metadata, binStart: binHeader + 8, binSize };
}

async function validateImages(bytes, { metadata, binStart, binSize }) {
  // GLTFLoader logs texture decode failures. Check embedded bytes before handing the package to it.
  for (const image of metadata.images ?? []) {
    let blob;
    if (image.uri) {
      blob = await (await fetch(image.uri)).blob();
    } else {
      const view = metadata.bufferViews?.[image.bufferView];
      const offset = view?.byteOffset ?? 0;
      if (!view || view.buffer !== 0 || offset + view.byteLength > binSize) throw new Error('Invalid image buffer');
      blob = new Blob([new Uint8Array(bytes, binStart + offset, view.byteLength)], { type: image.mimeType });
    }
    const bitmap = await createImageBitmap(blob);
    bitmap.close();
  }
}

function fitAsset(gltf, spec) {
  const asset = gltf.scene;
  if (!asset) return null;
  const rotation = new Group();
  rotation.rotation.y = MathUtils.degToRad(spec.yawDegrees ?? 0);
  rotation.add(asset);
  const bounds = new Box3().setFromObject(rotation, true);
  const span = bounds.getSize(new Vector3())[spec.axis];
  const scale = spec.size / span * (spec.scale ?? 1);
  if (bounds.isEmpty() || !Number.isFinite(scale) || !(scale > 0)) return null;

  const center = bounds.getCenter(new Vector3());
  if (spec.origin !== 'center') center.y = bounds.min.y;
  const frame = new Group();
  frame.name = spec.anchor.replace('ANCHOR_', 'EXTERNAL_');
  frame.position.fromArray(spec.offset ?? [0, 0, 0]);
  frame.scale.setScalar(scale);
  rotation.position.copy(center).negate();
  frame.add(rotation);
  asset.traverse((object) => {
    if (object.isMesh) object.castShadow = object.receiveShadow = true;
  });
  return { frame, asset, animations: gltf.animations };
}

function disposeAsset(root) {
  if (!root) return;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse((object) => {
    if (!object.isMesh) return;
    geometries.add(object.geometry);
    for (const material of [object.material].flat()) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
    object.skeleton?.dispose();
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  const images = new Set();
  textures.forEach((texture) => {
    images.add(texture.source?.data);
    texture.dispose();
  });
  images.forEach((image) => image?.close?.());
}

function validSpec(spec) {
  if (!spec || typeof spec.file !== 'string' || typeof spec.anchor !== 'string'
    || !['x', 'y', 'z'].includes(spec.axis) || !Number.isFinite(spec.size) || spec.size <= 0) return false;
  if (spec.scale !== undefined && (!Number.isFinite(spec.scale) || spec.scale <= 0)) return false;
  if (spec.yawDegrees !== undefined && !Number.isFinite(spec.yawDegrees)) return false;
  return ['offset', 'mouthOffset', 'sprayDirection', 'bubbleOffset', 'bubbleDirection'].every((field) => {
    const value = spec[field];
    return value === undefined || (Array.isArray(value) && value.length === 3 && value.every(Number.isFinite));
  });
}

export class ExternalAssetLoader {
  constructor(loader, rootUrl, mounts, onChange) {
    this.loader = loader;
    this.directory = new URL('assets/external/', rootUrl);
    this.mounts = mounts;
    this.onChange = onChange;
    this.active = new Map();
    this.revisions = new Map();
  }

  start() {
    const poll = async () => {
      try {
        await this.refresh();
      } finally {
        window.setTimeout(poll, 1500);
      }
    };
    return poll();
  }

  async refresh() {
    let manifest;
    let files;
    try {
      const responses = await Promise.all(['assetsManifest.json', 'catalog.json'].map((name) =>
        fetch(new URL(name, this.directory), { cache: 'no-store' })));
      if (responses.some((response) => !response.ok)) return;
      const [specs, catalog] = await Promise.all(responses.map((response) => response.json()));
      manifest = specs;
      files = catalog.files;
      if (!manifest || !files || typeof files !== 'object') return;
    } catch {
      return;
    }

    await Promise.all(Object.entries(this.mounts).map(async ([key, mount]) => {
      const spec = manifest[key];
      const aliases = Array.isArray(spec?.aliases) ? spec.aliases : [];
      const file = validSpec(spec) && [spec.file, ...aliases].find((name) =>
        typeof name === 'string' && Object.hasOwn(files, name));
      const revision = file ? JSON.stringify([file, files[file], spec]) : '';
      if ((this.revisions.get(key) ?? '') === revision) return;

      let model = file ? await this.load(file, files[file], spec) : null;
      const previous = this.active.get(key);
      try {
        mount(model, spec);
      } catch {
        model?.frame.removeFromParent();
        disposeAsset(model?.frame);
        model = null;
        mount(null, spec);
      }
      if (previous) {
        previous.frame.removeFromParent();
        disposeAsset(previous.frame);
      }
      if (model) this.active.set(key, model);
      else this.active.delete(key);
      this.revisions.set(key, revision);
      this.onChange(this.active);
    }));
  }

  async load(file, revision, spec) {
    let gltf;
    try {
      const url = new URL(encodeURIComponent(file), this.directory);
      url.searchParams.set('v', revision);
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok || response.status === 204) return null;
      const bytes = await response.arrayBuffer();
      await validateImages(bytes, inspectGlb(bytes));
      gltf = await this.loader.parseAsync(bytes, this.directory.href);
      const normalized = fitAsset(gltf, spec);
      if (normalized) return normalized;
    } catch {
      // A file may still be copying, or it may contain a broken mesh or texture.
    }
    disposeAsset(gltf?.scene);
    return null;
  }
}
