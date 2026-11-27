import {
  BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Matrix4,
  Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const up = new Vector3(0, 1, 0);
const localNormal = new Vector3(0, 0, 1);
const localHorizontal = new Vector3(1, 0, 0);

function stemRings(mesh, toPlant) {
  const position = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.index;
  const vertex = new Vector3();
  const groups = Int32Array.from({ length: position.count }, (_, i) => i);
  const welded = new Map();
  function root(i) {
    while (groups[i] !== i) {
      groups[i] = groups[groups[i]];
      i = groups[i];
    }
    return i;
  }
  function connect(a, b) {
    groups[root(a)] = root(b);
  }
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i);
    const key = vertex.toArray().map((value) => Math.round(value * 100000)).join('/');
    if (welded.has(key)) connect(i, welded.get(key));
    else welded.set(key, i);
  }
  for (let i = 0; i < index.count; i += 3) {
    connect(index.getX(i), index.getX(i + 1));
    connect(index.getX(i), index.getX(i + 2));
  }
  const pieces = new Map();
  for (const i of welded.values()) {
    const id = root(i);
    if (!pieces.has(id)) pieces.set(id, []);
    pieces.get(id).push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(toPlant));
  }
  const sorted = [...pieces.values()].map((piece) => {
    piece.sort((a, b) => a.y - b.y);
    return { piece, height: piece.at(-1).y - piece[0].y };
  }).sort((a, b) => b.height - a.height)[0]?.piece;
  if (!sorted?.length) return [];

  const rings = [];
  let previous = -Infinity;
  for (const point of sorted) {
    if (point.y - previous > 0.071) rings.push([]);
    rings.at(-1).push(point);
    previous = point.y;
  }
  return rings.map((ring) => ring.reduce((center, point) => center.add(point), new Vector3())
    .multiplyScalar(1 / ring.length));
}

function averagePositions(parts, inverse) {
  const total = new Vector3();
  const point = new Vector3();
  let count = 0;
  for (const part of parts) {
    const matrix = new Matrix4().multiplyMatrices(inverse, part.matrixWorld);
    const vertices = part.geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      total.add(point.fromBufferAttribute(vertices, i).applyMatrix4(matrix));
    }
    count += vertices.count;
  }
  return total.multiplyScalar(1 / Math.max(count, 1));
}

function plantBasis(rings, petals) {
  const mean = rings.reduce((result, point) => result.add(point), new Vector3()).multiplyScalar(1 / rings.length);
  let xx = 0;
  let zz = 0;
  let xz = 0;
  for (const point of rings) {
    const x = point.x - mean.x;
    const z = point.z - mean.z;
    xx += x * x;
    zz += z * z;
    xz += x * z;
  }
  const angle = 0.5 * Math.atan2(2 * xz, xx - zz);
  const across = new Vector3(Math.cos(angle), 0, Math.sin(angle));
  const outward = across.clone().cross(up);
  if (outward.dot(petals.sub(mean)) < 0) {
    across.negate();
    outward.negate();
  }
  return { across, outward, rotation: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(across, up, outward)) };
}

function shape(petal) {
  const vertices = [];
  const colors = [];
  const faces = [];
  const rows = 8;
  const columns = 5;
  for (let row = 0; row < rows; row++) {
    const t = row / (rows - 1);
    const width = 0.045 + (petal
      ? Math.sin(t ** 1.33 * Math.PI) ** 0.55
      : Math.sin(t * Math.PI) ** 0.8 * (1.12 - 0.23 * t));
    for (let column = 0; column < columns; column++) {
      const across = column / (columns - 1) * 2 - 1;
      const arch = Math.sin(t * Math.PI);
      const fold = petal ? 0.42 * across ** 2 * arch + 0.74 * t ** 2
        : (0.30 * (1 - Math.abs(across)) - 0.14 * across) * arch + 0.41 * t ** 2;
      vertices.push(across * width + 0.075 * t * t, t, fold);
      const vein = petal ? 0.69 + 0.31 * t : 0.75 + 0.12 * (1 - Math.abs(across)) + 0.13 * t;
      colors.push(vein, vein, vein);
      if (row && column) {
        const a = row * columns + column;
        faces.push(a - columns - 1, a - columns, a, a - columns - 1, a, a - 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function instances(group, geometry, material, items) {
  const mesh = new InstancedMesh(geometry, material, items.length);
  mesh.name = material.name;
  const matrix = new Matrix4();
  items.forEach(({ point, rotation, scale, color }, index) => {
    mesh.setMatrixAt(index, matrix.compose(point, rotation, scale));
    mesh.setColorAt(index, color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
}

const foliage = ['#2b664a', '#397c4c', '#509352', '#699e51', '#3b865f', '#6b9e60'].map((hex) => new Color(hex));
const flowers = ['#df638a', '#f18da3', '#be4383', '#e87c75', '#f5b4ac'].map((hex) => new Color(hex));
const pollen = new Color('#ffd086');

function plantDetails(curve, basis, random) {
  const { across, outward, rotation } = basis;
  const twigs = [];
  const leaves = [];
  const petals = [];
  const centers = [];
  const roll = new Quaternion();
  const tilt = new Quaternion();
  const pick = (palette) => palette[Math.floor(random() * palette.length)];
  const orient = (angle, lift) => rotation.clone()
    .multiply(roll.setFromAxisAngle(localNormal, angle))
    .multiply(tilt.setFromAxisAngle(localHorizontal, lift));
  const count = Math.ceil(curve.getLength() / 0.169);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.22 + random() * 0.57) / count;
    const stem = curve.getPointAt(t);
    const side = i % 2 ? -1 : 1;
    const twig = stem.clone().addScaledVector(across, side * (0.075 + random() * 0.054))
      .addScaledVector(outward, 0.024 + random() * 0.04).addScaledVector(up, random() * 0.05);
    twigs.push(new TubeGeometry(new CatmullRomCurve3([stem, stem.clone().lerp(twig, 0.57), twig]), 4, 0.0045, 4, false));
    const sprays = 3 + Math.floor(random() * 3);
    for (let j = 0; j < sprays; j++) {
      const leafSide = j === 0 ? -side : side;
      const origin = (j === 0 ? stem : twig).clone().addScaledVector(up, (j - 1) * 0.022)
        .addScaledVector(outward, 0.015 + random() * 0.044);
      const length = 0.073 + random() * 0.074;
      leaves.push({
        point: origin, rotation: orient(-leafSide * (0.52 + random() * 1.38) + (j - 1.5) * 0.32, random() * 0.75 - 0.16),
        scale: new Vector3(length * (0.21 + random() * 0.11), length, length * 0.40), color: pick(foliage),
      });
    }
    if (random() < 0.40 && i % 3 !== 0) continue;
    const blossoms = 1 + Math.floor(random() * 3);
    const cluster = pick(flowers);
    for (let j = 0; j < blossoms; j++) {
      const hub = twig.clone().addScaledVector(across, side * (0.018 + (j - 0.6) * 0.045))
        .addScaledVector(outward, 0.026 + random() * 0.026).addScaledVector(up, (j - 0.8) * 0.049);
      const size = 0.029 + random() * 0.018;
      const start = random() * 6.283;
      const lobes = j % 2 ? 5 : 6;
      for (let lobe = 0; lobe < lobes; lobe++) {
        const length = size * (0.74 + random() * 0.4);
        petals.push({
          point: hub,
          rotation: orient(start + lobe * Math.PI * 2 / lobes, random() * 0.48 - 0.16),
          scale: new Vector3(length * 0.51, length, length * 0.52),
          color: cluster.clone().lerp(pick(flowers), random() * 0.24),
        });
      }
      centers.push({ point: hub.clone().addScaledVector(outward, 0.009), rotation,
        scale: new Vector3(size * 0.23, size * 0.23, size * 0.22), color: pollen });
    }
  }
  return { twigs, leaves, petals, centers };
}

export function refineWallVines(stage) {
  const originals = [];
  stage.updateMatrixWorld(true);
  stage.traverse((object) => {
    if (/^Flowering creeper(?:\.|$)/.test(object.userData.name ?? '')) originals.push(object);
  });
  const leaf = shape(false);
  const petal = shape(true);
  const bead = new SphereGeometry(1, 8, 5);
  const foliageMaterial = new MeshStandardMaterial({ name: 'Curved vine leaves', side: DoubleSide, vertexColors: true, roughness: 0.69 });
  const flowerMaterial = new MeshStandardMaterial({ name: 'Layered small petals', side: DoubleSide, vertexColors: true, roughness: 0.83 });
  const pollenMaterial = new MeshStandardMaterial({ name: 'Amber flower centers', roughness: 0.71 });
  const bark = new MeshStandardMaterial({ name: 'Slender vine stems', color: '#34583d', roughness: 0.86 });
  const stats = { walls: 0, leaves: 0, blossoms: 0 };
  for (const [index, original] of originals.entries()) {
    const inverse = original.matrixWorld.clone().invert();
    const mesh = original.children.find((part) => /^Leaf(?:\.|$)/.test(part.material?.name));
    if (!mesh?.geometry.index) continue;
    const rings = stemRings(mesh, new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld));
    if (rings.length < 3) continue;
    const pink = original.children.filter((part) => /^Flower(?:_|\.|$)/.test(part.material?.name));
    const basis = plantBasis(rings, averagePositions(pink, inverse));
    const curve = new CatmullRomCurve3(rings);
    const detail = plantDetails(curve, basis, seeded(32717 + index * 3943));
    const group = new Group();
    group.name = 'WALL_VINE_DETAIL_' + (index + 1);
    group.matrix.copy(original.matrix);
    group.matrixAutoUpdate = false;
    const stem = new TubeGeometry(curve, 35, 0.011, 6, false);
    group.add(new Mesh(mergeGeometries([stem, ...detail.twigs]), bark));
    stem.dispose();
    detail.twigs.forEach((geometry) => geometry.dispose());
    instances(group, leaf, foliageMaterial, detail.leaves);
    instances(group, petal, flowerMaterial, detail.petals);
    instances(group, bead, pollenMaterial, detail.centers);
    original.parent.add(group);
    original.visible = false;
    stats.walls++;
    stats.leaves += detail.leaves.length;
    stats.blossoms += detail.centers.length;
  }
  return stats;
}
