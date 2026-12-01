import * as THREE from 'three';
import { HERO } from './blueprint.js';

/** Returns 0..1 warmth weight for Naruto inside the lantern-lit village street vs outside the gate. */
export function heroFestivalWarmth(pos) {
  const south = 1 - THREE.MathUtils.smoothstep(pos.z, 43, 46);
  const north = THREE.MathUtils.smoothstep(pos.z, -44, -38);
  const side = 1 - THREE.MathUtils.smoothstep(Math.abs(pos.x), 18, 24);
  return south * north * side;
}

export function buildHero(scene, materials) {
  const root = new THREE.Group();
  root.name = 'hero_anchor';
  root.position.set(...HERO.spawn);
  root.userData.height = HERO.height;
  scene.add(root);

  const warmFill = new THREE.PointLight('#FFB25E', 0, 4.8, 2);
  scene.add(warmFill);

  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1.12, .98), new THREE.MeshBasicMaterial({
    map: materials.textures.get('contact.png'), transparent: true, depthWrite: false, opacity: .56,
  }));
  contact.rotation.x = -Math.PI / 2;
  scene.add(contact);

  function updateContact(floor) {
    const { x, y, z } = root.position;
    contact.position.set(x, floor + .013, z);
    contact.rotation.x = -Math.PI / 2 - (z < 50 && z > -38 ? .0798 : 0);
    contact.material.opacity = .56 / (1 + Math.max(0, y - floor) * 3.1);
    contact.visible = root.visible;
    const w = heroFestivalWarmth(root.position);
    warmFill.position.set(x + .35, y + 2.25, z + .65);
    warmFill.intensity = root.visible ? 3.2 * w : 0;
  }

  return { root, updateContact };
}
