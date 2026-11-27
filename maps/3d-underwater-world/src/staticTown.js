import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Material, Matrix4, Mesh, Vector3 } from 'three';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const movingBranch = /^(ANCHOR_|COLLIDER|DOOR_|INTERACT_|SPAWN_)|clock.*(?:hand|pointer)/i;

function paintSignature(material) {
  if (!material.isMeshStandardMaterial || material.isMeshPhysicalMaterial || material.vertexColors
    || material.onBeforeCompile !== Material.prototype.onBeforeCompile || material.emissive.getHex() !== 0
    || Object.values(material).some((value) => value?.isTexture)) return null;
  const { metadata, uuid, name, color, ...shading } = material.toJSON();
  return JSON.stringify(shading);
}

function paintedGeometry(geometry, color) {
  const tints = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < tints.length; i += 3) color.toArray(tints, i);
  geometry.setAttribute('color', new Float32BufferAttribute(tints, 3));
  return geometry;
}

// Keep the Blender hierarchy for colliders, interaction targets and transparent draw orders.
export function batchStaticTown(stage, bloom) {
  const emitters = new Set(bloom.sources.map(({ source }) => source));
  const relative = new Matrix4();
  const center = new Vector3();
  const signatures = new Map();
  const paints = new Map();
  let batched = 0;
  let batches = 0;
  stage.updateMatrixWorld(true);
  for (const section of stage.children.filter(({ name }) => /^STAGE_[1-4]_/.test(name))) {
    const groups = new Map();
    const inverse = section.matrixWorld.clone().invert();
    function collect(object) {
      const name = object.userData.name ?? object.name;
      if (!object.visible || movingBranch.test(name)) return;
      if (object.isMesh && !object.children.length && !object.isSkinnedMesh && !object.isInstancedMesh
        && !emitters.has(object) && !Array.isArray(object.material) && !object.material.transparent
        && !Object.keys(object.geometry.morphAttributes).length && object.matrixWorld.determinant() > 0) {
        const geometry = object.geometry;
        geometry.computeBoundingBox();
        geometry.boundingBox.getCenter(center).applyMatrix4(object.matrixWorld);
        const cell = `${Math.floor(center.x / 12)}:${Math.floor(center.z / 12)}`;
        const attributes = Object.keys(geometry.attributes).sort().map((name) => {
          const attribute = geometry.attributes[name];
          return [name, attribute.array.constructor.name, attribute.itemSize, attribute.normalized].join(':');
        }).join('/');
        const material = object.material;
        if (!signatures.has(material)) signatures.set(material, paintSignature(material));
        const signature = !geometry.hasAttribute('color') && signatures.get(material);
        const key = [cell, signature || material.id, object.castShadow, object.receiveShadow,
          object.layers.mask, object.renderOrder, !!geometry.index, attributes].join('|');
        if (!groups.has(key)) groups.set(key, { meshes: [], signature });
        groups.get(key).meshes.push(object);
      }
      for (const child of object.children) collect(child);
    }
    collect(section);

    for (const { meshes, signature } of groups.values()) {
      if (meshes.length < 2) continue;
      const geometries = meshes.map((mesh) => {
        const geometry = mesh.geometry.clone().applyMatrix4(relative.multiplyMatrices(inverse, mesh.matrixWorld));
        return signature ? paintedGeometry(geometry, mesh.material.color) : geometry;
      });
      const merged = mergeGeometries(geometries);
      geometries.forEach((geometry) => geometry.dispose());
      if (!merged) continue;
      const source = meshes[0];
      let material = source.material;
      if (signature) {
        if (!paints.has(signature)) {
          const paint = material.clone();
          paint.color.set(0xffffff);
          paint.vertexColors = true;
          paints.set(signature, paint);
        }
        material = paints.get(signature);
      }
      const batch = new Mesh(merged, material);
      batch.name = 'Static ' + (signature ? 'painted architecture' : material.name);
      batch.castShadow = source.castShadow;
      batch.receiveShadow = source.receiveShadow;
      batch.renderOrder = source.renderOrder;
      batch.layers.mask = source.layers.mask;
      section.add(batch);
      meshes.forEach((mesh) => { mesh.visible = false; });
      batched += meshes.length;
      batches++;
    }
  }
  stage.updateMatrixWorld(true);
  function lockStaticTransforms(object) {
    if (movingBranch.test(object.userData.name ?? object.name)) return;
    object.matrixAutoUpdate = false;
    object.matrixWorldAutoUpdate = false;
    for (const child of object.children) lockStaticTransforms(child);
  }
  lockStaticTransforms(stage);
  return { batched, batches };
}

export async function prepareGardenDetail(stage) {
  if (!MeshoptSimplifier.supported) return null;
  await MeshoptSimplifier.ready;
  const beds = [];
  let nearTriangles = 0;
  let farTriangles = 0;
  stage.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.visible || !/^(Velvet petals|Hand-painted leaf|Plant stems)/.test(mesh.material.name)) return;
    const full = mesh.geometry;
    const index = full.index;
    const position = full.getAttribute('position');
    if (!index || index.count < 4800 || full.groups.length || !(position.array instanceof Float32Array)) return;
    const [indices] = MeshoptSimplifier.simplify(index.array, position.array, 3,
      Math.floor(index.count * 0.32 / 3) * 3, 0.015, ['ErrorAbsolute', 'Permissive']);
    if (!indices.length || indices.length >= index.count * 0.92) return;
    full.computeBoundingBox();
    full.computeBoundingSphere();
    const far = new BufferGeometry();
    for (const [name, attribute] of Object.entries(full.attributes)) far.setAttribute(name, attribute);
    far.setIndex(new BufferAttribute(indices, 1));
    far.boundingBox = full.boundingBox;
    far.boundingSphere = full.boundingSphere;
    beds.push({ mesh, full, far, worldBounds: full.boundingBox.clone().applyMatrix4(mesh.matrixWorld) });
    nearTriangles += index.count / 3;
    farTriangles += indices.length / 3;
  });
  return {
    nearTriangles, farTriangles,
    detailFor(camera) {
      for (const { mesh, full, far, worldBounds } of beds) {
        const near = camera.isOrthographicCamera ? camera.top / camera.zoom < 9
          : worldBounds.distanceToPoint(camera.position) < (mesh.geometry === full ? 11 : 9);
        mesh.geometry = near ? full : far;
      }
    },
  };
}
