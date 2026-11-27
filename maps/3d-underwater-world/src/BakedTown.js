export function mountBakedTown(stage, baked) {
  const existing = new Map();
  stage.traverse((node) => {
    const name = node.userData.name ?? node.name;
    if (name && !existing.has(name)) existing.set(name, node);
  });

  const patches = [];
  const originals = new Set();
  baked.traverse((node) => {
    if (!node.isMesh || !node.userData.bakedTown) return;
    const material = node.material;
    if (!material.isMeshStandardMaterial || !material.map || !material.normalMap || !material.aoMap || !material.emissiveMap) {
      throw Error(`Missing Cycles textures: ${node.name}`);
    }
    for (const name of node.userData.sourceNodes) {
      const original = existing.get(name);
      if (!original || original.userData.colliderKind || /^(?:ANCHOR_|COLLIDER|DOOR_|SPAWN_)/.test(name)) {
        throw Error(`Invalid baked town source: ${name}`);
      }
      originals.add(original);
    }
    material.lightMap = material.emissiveMap;
    const plaster = /^Facades/.test(material.name);
    material.lightMapIntensity = plaster ? 1.49 : 1.21;
    if (plaster) {
      const tint = material.color;
      tint.setRGB(tint.r * 1.12, tint.g * 0.94, tint.b * 0.90);
    }
    material.emissiveMap = null;
    material.emissive.set(0);
    material.aoMapIntensity = 0.75;
    material.userData.townBake = true;
    patches.push(node);
  });
  if (!patches.length || !originals.size) throw Error('No baked static town surfaces');
  for (const original of originals) original.visible = false;
  baked.name = 'BAKED_STATIC_TOWN';
  stage.add(baked);
  return { patches: patches.length, replaced: originals.size };
}
