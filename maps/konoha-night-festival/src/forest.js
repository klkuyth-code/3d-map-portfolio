import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getLandY, rng } from './blueprint.js';

const TAU = Math.PI * 2;

function cedar(variant) {
  const random = rng(326 + variant * 173);
  const levels = 5 + variant % 2;
  const positions = [], colors = [], indices = [];
  const dark = new THREE.Color('#0E2538'), lit = new THREE.Color('#538F8D');
  const color = new THREE.Color();
  function spray(y, angle, length, width, loft, tilt) {
    const offset = positions.length / 3, sides = 6;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    for (const [along, radius, elevation] of [[-.09,.36,.44], [.19,1,.74], [.57,.78,.58], [.89,.40,.29], [1.10,.04,.04]]) {
      const center = length * along;
      for (let j = 0; j < sides; j++) {
        const theta = TAU * j / sides;
        const lateral = Math.cos(theta) * radius * width * (.84 + random() * .30);
        const rise = Math.sin(theta) * loft * radius;
        positions.push(center * ca - sa * lateral, y + elevation * loft + rise + tilt * along + (random() - .5) * .026,
          center * sa + ca * lateral);
        const heightShade = THREE.MathUtils.clamp(.22 + y * .82, 0, 1);
        const light = THREE.MathUtils.clamp((.28 + .26 * Math.sin(theta) + .22 * elevation + (random() - .5) * .28) * heightShade, 0, 1);
        color.copy(dark).lerp(lit, light);
        colors.push(...color.toArray());
      }
    }
    for (let ring = 0; ring < 4; ring++) for (let j = 0; j < sides; j++) {
      const a = offset + ring * sides + j, b = offset + ring * sides + (j + 1) % sides;
      indices.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  for (let level = 0; level < levels; level++) {
    const f = level / levels;
    const y = .16 + f * .70;
    const length = (.39 - f * .315) * (.86 + random() * .28);
    const n = 7 - Math.floor(f * 3.5);
    const spin = random() * TAU;
    for (let branch = 0; branch < n; branch++) {
      const angle = spin + branch * TAU / n + (random() - .5) * .45;
      spray(y + (random() - .5) * .082, angle, length * (.74 + random() * .52),
        length * (.39 + random() * .28), .074 + (1 - f) * .048, (random() - .62) * .11);
    }
  }
  for (let j = 0; j < 3; j++) spray(.84 + j * .036, j * 2.6 + variant, .11 - j * .022, .055, .084, .037);

  const canopy = new THREE.BufferGeometry();
  canopy.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  canopy.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  canopy.setIndex(indices);
  canopy.computeVertexNormals();

  const trunk = new THREE.CylinderGeometry(.017, .045, .92, 6).translate(0, .418, 0);
  const wood = new THREE.Color('#1B1D28');
  const woodColors = Array.from({ length: trunk.attributes.position.count }, () => wood.toArray()).flat();
  trunk.setAttribute('color', new THREE.Float32BufferAttribute(woodColors, 3));
  trunk.deleteAttribute('uv');
  const geometry = mergeGeometries([trunk, canopy]);
  trunk.dispose();
  canopy.dispose();
  return geometry;
}

export function plantNightForest(kit) {
  const variants = Array.from({ length: 4 }, (_, i) => cedar(i));
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: .92, metalness: 0,
    emissive: '#1D466E', emissiveIntensity: .42,
  });
  const batches = new Map();
  for (const tree of kit.layout.pines) {
    const key = [tree.variant, Math.floor(tree.x / 37), Math.floor(tree.z / 37)].join('/');
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(tree);
  }
  const stamp = new THREE.Object3D();
  const tint = new THREE.Color();
  const deep = new THREE.Color('#6697AB'), pale = new THREE.Color('#D2ECE2');
  for (const sites of batches.values()) {
    const mesh = new THREE.InstancedMesh(variants[sites[0].variant], material, sites.length);
    mesh.name = 'Night cedar grove';
    sites.forEach(({ x, z, h, width, turn, tint: value }, i) => {
      stamp.position.set(x, getLandY(x, z) - .38, z);
      stamp.rotation.set(0, turn, (value - .5) * .16);
      stamp.scale.set(h * width, h, h * width);
      stamp.updateMatrix();
      mesh.setMatrixAt(i, stamp.matrix);
      mesh.setColorAt(i, tint.copy(deep).lerp(pale, value));
      if (Math.abs(x) < 36 && z >= -64 && z <= 67) {
        kit.block([x, stamp.position.y + h * .28, z], [h * .096, h * .57, h * .096], turn,
          { cylinder: true, tag: 'cedar_trunk' });
      }
    });
    mesh.computeBoundingSphere();
    kit.scene.add(mesh);
  }
}
