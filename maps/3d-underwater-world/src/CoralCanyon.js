import {
  BufferGeometry, CatmullRomCurve3, Color, DoubleSide, ExtrudeGeometry, Float32BufferAttribute,
  Group, InstancedMesh, LatheGeometry, MathUtils, Matrix4, MeshStandardMaterial, Object3D, Ray, Shape,
  SphereGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { scale as mapScale, tunnels, zones as townZones } from './StageFiveLayout.js';

const TAU = Math.PI * 2;
const { lerp, clamp, smoothstep } = MathUtils;

function randomSequence(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function joinParts(parts) {
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

function colorsByVertex(geometry, paint) {
  const positions = geometry.getAttribute('position');
  const color = new Float32BufferAttribute(new Float32Array(positions.count * 3), 3);
  for (let i = 0; i < positions.count; i++) {
    const tint = paint(positions.getX(i), positions.getY(i), positions.getZ(i), i);
    color.setXYZ(i, tint.r, tint.g, tint.b);
  }
  geometry.setAttribute('color', color);
  return geometry;
}

function stoneNoise(x, y, z) {
  return 0.60 * Math.sin(3.85 * x + 4.51 * y) * Math.cos(4.35 * z - 1.46 * y)
    + 0.28 * Math.sin(7.29 * x - 5.6 * z + 4.42 * y) + 0.12 * Math.cos(13.1 * z + 8.05 * x + 9.1 * y);
}

function paintRock(geometry, scale) {
  const normal = geometry.getAttribute('normal');
  const blueStone = new Color('#5c6d83');
  const lightStone = new Color('#bab6a1');
  const moss = new Color('#94b263');
  const algae = new Color('#48987c');
  const tint = new Color();
  return colorsByVertex(geometry, (x, y, z, i) => {
    const noise = stoneNoise(x * scale, y * scale, z * scale);
    const facing = normal.getY(i);
    const deposits = smoothstep(facing + 0.66 * noise, 0.27, 0.84);
    tint.copy(blueStone).lerp(lightStone, 0.22 + 0.21 * noise + 0.15 * Math.max(0, facing));
    return tint.lerp(noise > -0.11 ? moss : algae, deposits * (0.59 + 0.23 * noise));
  });
}

function wornBoulder() {
  const rock = new SphereGeometry(1, 18, 12);
  const points = rock.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const bedding = 0.038 * Math.sin(y * 15.4 + 1.5 * x - 2.5 * z);
    const wear = 1 + 0.23 * stoneNoise(x, y, z) + bedding;
    points.setXYZ(i, (x + 0.13 * y + 0.04 * z) * wear, Math.max(-0.64, y * wear), z * wear);
  }
  rock.computeVertexNormals();
  return paintRock(rock, 1.8);
}

function canyonSpur() {
  const geometry = new SphereGeometry(1, 21, 18);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const h = Math.max(-0.43, y);
    const strata = 0.086 * Math.sin(y * 38.5 + 2.2 * x - 1.4 * z)
      + 0.044 * Math.sin(y * 71.4 - 2.7 * z);
    const width = (1.21 - 0.37 * h) * (1 + strata + 0.16 * stoneNoise(x * 1.8, y * 1.5, z));
    position.setXYZ(i, x * width + 0.37 * h - 0.08 * Math.sin(6 * y), h * (1 + 0.04 * Math.cos(x * 4)),
      z * width + 0.18 * y * y);
  }
  geometry.computeVertexNormals();
  return paintRock(geometry, 3.25);
}

function reefArch() {
  const positions = [];
  const indices = [];
  const rings = 42, sides = 26;
  const center = (t) => {
    const a = Math.PI * t;
    return new Vector3(6.3 * Math.cos(a) + 0.46 * Math.sin(a * 2.2),
      5.68 * Math.pow(Math.max(0, Math.sin(a)), 0.81) + 0.34 * Math.sin(a * 3),
      0.71 * Math.sin(a * 1.9) - 0.34 * Math.sin(a * 4.3));
  };
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const origin = center(t);
    const tangent = center(Math.min(1, t + 0.01)).sub(center(Math.max(0, t - 0.01)));
    const across = new Vector3(tangent.y, -tangent.x, 0).normalize();
    const flared = Math.abs(2 * t - 1) ** 3.2;
    const width = 1.07 + 1.28 * flared + 0.19 * Math.sin(t * 25) + 0.15 * Math.sin(t * 42.2);
    const depth = 1.58 + 1.07 * flared + 0.29 * Math.sin(t * 15.2 + 0.88);
    for (let j = 0; j < sides; j++) {
      const angle = TAU * j / sides;
      const xz = across.clone().multiplyScalar(Math.cos(angle) * width);
      xz.z = Math.sin(angle) * depth;
      const bump = 1 + 0.15 * stoneNoise(t * 6, Math.cos(angle), Math.sin(angle))
        + 0.045 * Math.sin(origin.y * 7.3 + j * 0.4);
      const point = origin.clone().addScaledVector(xz, bump);
      point.y += 0.19 * Math.cos(angle * 3.0 + t * 17);
      positions.push(...point);
      if (i === rings) continue;
      const a = i * sides + j, b = i * sides + (j + 1) % sides;
      indices.push(a, a + sides, b + sides, a, b + sides, b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return paintRock(geometry, 0.56);
}

function taperedStem(points, radius, tip, sides = 5, segments = 5) {
  const path = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
  const tube = new TubeGeometry(path, segments, radius, sides);
  const pos = tube.getAttribute('position');
  const point = new Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const center = path.getPointAt(t);
    const width = lerp(1, tip / radius, t ** 0.78);
    for (let j = 0; j <= sides; j++) {
      const index = i * (sides + 1) + j;
      point.fromBufferAttribute(pos, index).sub(center).multiplyScalar(width).add(center);
      pos.setXYZ(index, point.x, point.y, point.z);
    }
  }
  return tube;
}

function staghorn(simplified = false) {
  const branches = [
    [[[0, 0, 0], [-0.02, 0.31, 0.03], [-0.16, 0.63, 0.04], [-0.14, 1.03, -0.07]], 0.088, 0.039],
    [[[-0.08, 0.28, 0.03], [-0.29, 0.5, -0.05], [-0.46, 0.69, -0.12], [-0.47, 0.91, -0.15]], 0.067, 0.030],
    [[[-0.35, 0.57, -0.09], [-0.53, 0.63, -0.07], [-0.61, 0.8, -0.09]], 0.046, 0.024],
    [[[-0.14, 0.71, 0.01], [-0.05, 0.92, 0.10], [-0.06, 1.14, 0.16]], 0.048, 0.026],
    [[[0, 0.16, 0], [0.21, 0.39, 0.01], [0.36, 0.65, 0.05], [0.4, 1.12, 0.04]], 0.073, 0.036],
    [[[0.27, 0.49, 0.03], [0.48, 0.62, 0.15], [0.58, 0.89, 0.18]], 0.052, 0.026],
    [[[0.38, 0.82, 0.06], [0.55, 0.99, -0.04], [0.57, 1.15, -0.074]], 0.041, 0.021],
    [[[0.02, 0.2, 0.01], [0.13, 0.58, -0.20], [0.04, 0.87, -0.30]], 0.064, 0.032],
    [[[0.11, 0.54, -0.17], [0.31, 0.71, -0.30], [0.34, 0.94, -0.32]], 0.044, 0.021],
    [[[0.02, 0.31, 0.01], [0.05, 0.60, 0.28], [-0.10, 0.84, 0.40]], 0.059, 0.031],
  ];
  const parts = [];
  for (const [index, [path, radius, tip]] of branches.entries()) {
    if (simplified && (index === 2 || index === 6 || index === 8)) continue;
    parts.push(taperedStem(path, radius, simplified ? 0.008 : tip, simplified ? 4 : 5, simplified ? 2 : 5));
    if (!simplified) parts.push(new SphereGeometry(tip, 6, 4).translate(...path.at(-1)));
  }
  const geometry = joinParts(parts);
  const bark = new Color('#903963'), growth = new Color('#ffb4bd'), tint = new Color();
  return colorsByVertex(geometry, (x, y, z) => tint.copy(bark).lerp(growth,
    0.14 + 0.74 * smoothstep(y + 0.04 * Math.sin(x * 27 + z * 12), 0, 1.12)));
}

function spongePipes(simplified = false) {
  const pipes = [
    [-0.23, 0.68, 0.17, 0.88], [0.19, 0.93, 0.049, 1.11], [0, 1.08, -0.16, 0.96],
    [0.28, 0.48, -0.21, 0.82], [-0.30, 0.45, -0.19, 0.72],
  ];
  const root = new Color('#713886'), rim = new Color('#ffb6f1'), inner = new Color('#4b2567'), tint = new Color();
  const parts = (simplified ? pipes.slice(0, 3) : pipes).map(([x, y, z, width], index) => {
    const fullProfile = [[0.055, 0], [0.11, 0.09], [0.13, 0.35], [0.155, 0.7],
      [0.173, 0.93], [0.164, 1], [0.133, 1.015], [0.105, 0.99], [0.099, 0.92],
      [0.088, 0.66], [0.057, 0.37], [0.029, 0.26], [0, 0.26]];
    const profile = simplified ? [0, 2, 4, 6, 7, 9, 12].map((i) => fullProfile[i]) : fullProfile;
    const geometry = new LatheGeometry(profile.map(([u, v]) => new Vector2(u, v)), simplified ? 6 : 13);
    colorsByVertex(geometry, (u, v, w, i) => {
      const part = i % profile.length;
      if (part >= (simplified ? 5 : 8)) return tint.copy(inner).lerp(root, 0.40 * v);
      const porous = 0.06 * Math.sin(51 * v + 31 * u) * Math.cos(41 * w - 61 * v);
      return tint.copy(root).lerp(rim, 0.08 + 0.85 * smoothstep(v, 0.25, 1.018) + porous);
    });
    const points = geometry.getAttribute('position');
    for (let j = 0; j < points.count; j++) {
      const u = points.getX(j), v = points.getY(j), w = points.getZ(j);
      const angle = Math.atan2(w, u);
      const irregular = 1 + 0.12 * Math.sin(angle * 3 + index + 1.4 * v) + 0.065 * Math.cos(angle * 5 - 7 * v);
      points.setXYZ(j, irregular * u + 0.041 * v * v, v + 0.033 * v ** 3 * Math.cos(angle * 3 - index),
        irregular * w + 0.046 * Math.sin(4 * v) * v);
    }
    geometry.computeVertexNormals();
    return geometry.scale(width, y, width).rotateX(z + index * 0.044).rotateZ(-x * 0.58).translate(x, 0, z);
  });
  return joinParts(parts);
}

function brainCoral(simplified = false) {
  const shape = new SphereGeometry(1, simplified ? 10 : 27, simplified ? 7 : 17);
  const points = shape.getAttribute('position');
  const groove = [];
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const ridge = 0.5 + 0.5 * Math.sin(x * 34 + 4 * Math.sin(z * 4 - y * 6)
      + 2.1 * Math.cos(z * 8.8 + x * 3.7));
    groove.push(ridge);
    const inflation = 0.87 + 0.092 * ridge + 0.052 * Math.sin(x * 8.9 - z * 9.7 + y * 5.2);
    points.setXYZ(i, x * 0.57 * inflation, 0.18 + Math.max(-0.4, y) * 0.46 * inflation, z * 0.53 * inflation);
  }
  shape.computeVertexNormals();
  const shade = new Color('#a76136'), crest = new Color('#ffe275'), tint = new Color();
  return colorsByVertex(shape, (x, y, z, index) => tint.copy(shade).lerp(crest,
    0.11 + Math.pow(groove[index], 0.70) * (0.42 + 0.37 * smoothstep(y, 0.09, 0.54))));
}

function tableCoral(simplified = false) {
  const positions = [], indices = [];
  const colors = [];
  const stem = new Color('#743e70'), rose = new Color('#dc77a9'), tip = new Color('#ffd2a7'), tint = new Color();
  const append = (x, y, z, shade) => {
    positions.push(x, y, z);
    colors.push(...shade);
  };
  const sides = simplified ? 9 : 32;
  for (const [tier, [x, y, z, width]] of [[0.03, 0.31, -0.06, 0.53], [-0.16, 0.55, 0.09, 0.42],
    [0.16, 0.76, -0.04, 0.35]].entries()) {
    const base = positions.length / 3;
    const layers = simplified ? [[0.09, -0.12], [1, 0], [0.83, 0.052], [0.016, 0.016]]
      : [[0.09, -0.12], [0.42, -0.068], [0.86, -0.029], [1, 0.0], [0.88, 0.061],
        [0.66, 0.051], [0.31, 0.025], [0.016, 0.016]];
    for (const [row, [r, rise]] of layers.entries()) {
      for (let i = 0; i < sides; i++) {
        const angle = i * TAU / sides;
        const wobble = Math.sin(angle * 5 + 1.8 * tier) * 0.105 + 0.075 * Math.cos(angle * 7 - tier);
        const scallop = 0.022 * Math.sin(13 * angle + r * 9) * r;
        const radius = width * r * (1 + wobble * r);
        tint.copy(stem).lerp(rose, 0.25 + 0.19 * tier + 0.32 * r)
          .lerp(tip, Math.max(0, (0.67 * r ** 2 + scallop * 4) * (1 - Math.abs(row - 3) * 0.19)));
        append(x + radius * Math.cos(angle), y + rise + wobble * 0.31 * r + scallop * 0.42,
          z + radius * Math.sin(angle) * 0.83, tint);
        if (row === layers.length - 1) continue;
        const a = base + row * sides + i, b = base + row * sides + (i + 1) % sides;
        indices.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
    const center = positions.length / 3;
    append(x, y + 0.016, z, tint.copy(stem).lerp(rose, 0.25 + 0.19 * tier));
    const crown = base + (layers.length - 1) * sides;
    for (let i = 0; i < sides; i++) indices.push(crown + i, center, crown + (i + 1) % sides);
  }
  const plates = new BufferGeometry();
  plates.setIndex(indices);
  plates.setAttribute('position', new Float32BufferAttribute(positions, 3));
  plates.setAttribute('color', new Float32BufferAttribute(colors, 3));
  plates.computeVertexNormals();
  const stalk = taperedStem([[0, -0.06, 0], [-0.046, 0.24, -0.08], [0.038, 0.55, -0.04], [0.144, 0.78, -0.04]],
    0.159, 0.04, simplified ? 5 : 8, simplified ? 3 : 5);
  stalk.deleteAttribute('uv');
  colorsByVertex(stalk, (x, y) => tint.copy(stem).lerp(rose, 0.43 * smoothstep(y, 0, 0.7)));
  return joinParts([plates, stalk]);
}

function seaStar(simplified = false) {
  const star = new Shape();
  const points = Array.from({ length: 20 }, (_, n) => {
    const a = n * TAU / 20, r = [0.57, 0.36, 0.20, 0.36][n % 4];
    return new Vector2(r * Math.cos(a), r * Math.sin(a));
  });
  const midpoint = (a, b) => new Vector2().addVectors(a, b).multiplyScalar(0.5);
  const start = midpoint(points.at(-1), points[0]);
  star.moveTo(start.x, start.y);
  for (let i = 0; i < points.length; i++) {
    const edge = midpoint(points[i], points[(i + 1) % points.length]);
    star.quadraticCurveTo(points[i].x, points[i].y, edge.x, edge.y);
  }
  const geometry = new ExtrudeGeometry(star, { depth: 0.043, bevelThickness: 0.07, bevelSize: 0.057,
    bevelSegments: 1, curveSegments: simplified ? 1 : 2, steps: 1 }).rotateX(-Math.PI / 2);
  const deep = new Color('#e76a52'), bright = new Color('#ffba6f'), tint = new Color();
  return colorsByVertex(geometry, (x, y, z) => tint.copy(deep).lerp(bright,
    0.25 + 0.51 * (1 - Math.hypot(x, z)) + 0.16 * Math.sin(x * 44) * Math.cos(z * 41)));
}

function kelpLeaves(simplified = false) {
  const positions = [], indices = [];
  const rows = simplified ? 4 : 9;
  for (let leaf = 0; leaf < (simplified ? 4 : 6); leaf++) {
    const yaw = 0.66 + leaf * 2.42;
    const ax = Math.sin(yaw), az = Math.cos(yaw);
    const tall = 0.68 + (leaf % 4) * 0.18 + (leaf === 5 ? 0.19 : 0);
    const base = positions.length / 3;
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      const bend = 0.10 * t + (0.34 + leaf * 0.025) * t * t;
      const width = 0.011 + (0.16 + leaf % 2 * 0.058) * Math.sin(Math.PI * t ** 0.75) ** 0.76;
      for (let lane = -1; lane <= 1; lane++) {
        const wave = Math.sin(t * 13 + leaf) * 0.03 * t;
        const rib = (1 - Math.abs(lane)) * 0.042 * Math.sin(Math.PI * t);
        positions.push(ax * (bend + rib) - az * (lane * width + wave),
          tall * t + lane * 0.014 * Math.sin(t * 22 + leaf),
          az * (bend + rib) + ax * (lane * width + wave));
      }
      if (row === rows) continue;
      const a = base + row * 3;
      indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const deep = new Color('#26634c'), tips = new Color('#b9e777'), tint = new Color();
  return colorsByVertex(geometry, (x, y, z, i) => tint.copy(deep).lerp(tips,
    0.12 + 0.60 * smoothstep(y, 0.1, 1.25) + ((i % 3) === 1 ? 0.22 : 0)));
}

function coralFinish(time, isKelp = false) {
  const material = new MeshStandardMaterial({
    name: isKelp ? 'Wide kelp ribbons' : 'Pigmented coral tips',
    roughness: isKelp ? 0.79 : 0.84, vertexColors: true,
  });
  if (isKelp) material.side = DoubleSide;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float reefRim = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.1);
        float oceanRim = smoothstep(-0.17, 0.73, inverseTransformDirection(normal, viewMatrix).y);
        outgoingLight += reefRim * (0.050 + 0.154 * oceanRim)
          * (diffuseColor.rgb * 1.14 + vec3(0.022, 0.107, 0.142));
        #include <opaque_fragment>`);
    if (!isKelp) return;
    shader.uniforms.uCurrent = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uCurrent;')
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'vec3 root = instanceMatrix[3].xyz;',
        'float phase = dot(root.xz, vec2(0.61, 0.39)) + uCurrent * 0.94 + position.y * 1.8;',
        'float movement = min(1.4, position.y * position.y);',
        'transformed.xz += vec2(sin(phase) * 0.19, cos(0.72 * phase + root.z) * 0.12) * movement;',
      ].join('\n'));
  };
  material.customProgramCacheKey = () => isKelp ? 'reef-wide-kelp' : 'reef-lit-pigment';
  return material;
}

function instanceCells(root, name, geometry, material, placements, { castShadow = false, simplified, details } = {}) {
  const cells = new Map();
  for (const placement of placements) {
    const { x, z } = placement;
    const cell = (Math.floor((x + 13) / 26)) + ':' + (Math.floor((z + 13) / 26));
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push(placement);
  }
  const transform = new Object3D();
  const color = new Color();
  for (const [key, items] of cells) {
    const mesh = new InstancedMesh(geometry, material, items.length);
    mesh.name = name + ' ' + key;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    items.forEach(({ x, y, z, sx, sy, sz, yaw, lean = 0, tint }, index) => {
      transform.position.set(x, y, z);
      transform.rotation.set(lean, yaw, 0, 'YXZ');
      transform.scale.set(sx, sy, sz);
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
      mesh.setColorAt(index, color.set(tint));
    });
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius += 0.7;
    if (simplified) details.push({ mesh, geometry, simplified });
    root.add(mesh);
  }
  return cells.size;
}

function topsOf(geometry) {
  const tree = new MeshBVH(geometry);
  const pose = new Object3D();
  const inverse = new Matrix4();
  const ray = new Ray(new Vector3(), new Vector3(0, -1, 0));
  return ({ x, y, z, sx, sy, sz, yaw }, offsetX, offsetZ) => {
    pose.position.set(x, y, z);
    pose.scale.set(sx, sy, sz);
    pose.rotation.y = yaw;
    pose.updateMatrix();
    ray.origin.set(x + offsetX, 67, z + offsetZ);
    ray.direction.set(0, -1, 0);
    ray.applyMatrix4(inverse.copy(pose.matrix).invert());
    const top = tree.raycastFirst(ray, DoubleSide);
    return top?.point.applyMatrix4(pose.matrix).y;
  };
}

const zones = Object.values(townZones);
const passages = tunnels.map(({ from, to, bow }) => {
  const start = townZones[from].center;
  const end = townZones[to].center;
  const dx = end[0] - start[0], dz = end[2] - start[2];
  return { start, end, dx, dz, length: Math.hypot(dx, dz), bow: bow ?? 0 };
});

function roomInWater(x, z, radius) {
  if (zones.some(({ center, baseRadius }) => Math.hypot(x - center[0], z - center[2]) < baseRadius + 0.54 + radius)) {
    return false;
  }
  for (const { start, dx, dz, length, bow } of passages) {
    const t = clamp(((x - start[0]) * dx + (z - start[2]) * dz) / (length * length), 0, 1);
    const carve = 2.12 * mapScale + bow + radius;
    if (Math.hypot(x - (start[0] + t * dx), z - (start[2] + t * dz)) < carve) return false;
  }
  return true;
}

export function growCanyon(scene, seabed, time, ocean) {
  const reef = new Group();
  reef.name = 'CORAL_CANYON';
  scene.add(reef);
  const random = randomSequence(318402);
  const range = (min, max) => lerp(min, max, random());
  const pick = (items) => items[Math.floor(random() * items.length)];
  const fishRoutes = [...new Set(ocean.fish.map(({ path }) => path))].flatMap((path) => path.getSpacedPoints(56));
  const swimmersClear = (x, z, radius, top) => !fishRoutes.some((point) =>
    point.y - 0.56 <= top && Math.hypot(x - point.x, z - point.z) < radius + 0.60);
  const rock = [];
  const arch = [];
  const cliffs = [];
  const reefStone = wornBoulder();
  const reefGate = reefArch();
  const boulderTop = topsOf(reefStone);
  const archTop = topsOf(reefGate);
  const plants = { staghorn: [], sponge: [], brain: [], star: [], kelp: [], table: [] };
  const palette = {
    staghorn: ['#ff587a', '#ff8f9e', '#ff638f', '#fa64a2', '#ffb081', '#ffa1b3'],
    sponge: ['#c586ff', '#e0abff', '#bba2ff', '#fc97ec'],
    brain: ['#ffe29f', '#fff4a9', '#ffc85d'],
    star: ['#ffa25c', '#ff856d', '#ffc47d'],
    kelp: ['#9aeb9d', '#d0ff91', '#a5efa6', '#bcf36e', '#82dd95'],
    table: ['#f593cf', '#ffbca4', '#fbb9e8', '#ffb37f'],
  };
  const shadowSand = seabed.heightAt;
  function boulder(x, z, sx, sy, sz, buried = 0.24) {
    const r = Math.max(sx, sz) * 1.15;
    const y = shadowSand(x, z) + sy * (0.32 - buried);
    if (!roomInWater(x, z, r) || !swimmersClear(x, z, r, y + sy * 1.1)) return;
    const item = { x, y, z, sx, sy, sz, yaw: range(-Math.PI, Math.PI), tint: pick(['#d9eeeb', '#f3e8d7', '#e9f5f2', '#ffffff']) };
    rock.push(item);
    return item;
  }
  function plant(kind, x, z, size, floor = shadowSand(x, z)) {
    const width = kind === 'kelp' ? 0.75 : kind === 'star' ? 0.44 : kind === 'table' ? 0.62 : 0.58;
    if (!roomInWater(x, z, size * width)
      || !swimmersClear(x, z, size * width, floor + size * (kind === 'kelp' ? 1.34 : 1.18))) return;
    plants[kind].push({
      x, y: floor - 0.028 - 0.014 * size, z, sx: size * range(0.83, 1.04), sy: size * range(0.82, 1.16),
      sz: size * range(0.83, 1.06), yaw: range(0, TAU), lean: range(-0.10, 0.10), tint: pick(palette[kind]),
    });
  }
  const mixtures = ['staghorn', 'staghorn', 'sponge', 'brain', 'star', 'kelp', 'kelp', 'table'];
  function garden(x, z, radius, count, scale) {
    for (let i = 0; i < count; i++) {
      const a = range(0, TAU), d = radius * Math.sqrt(random());
      plant(pick(mixtures), x + Math.cos(a) * d, z + Math.sin(a) * d, scale * range(0.64, 1.29));
    }
  }

  // Thick rock banks frame the town with clear approaches to all three glass corridors.
  const banks = [
    [-21.2, 14.5, 1], [-31, 6, 1.2], [-30, -8, 1.3], [-24, -18.5, 1.2], [-14.5, -24, 1.25],
    [-5.2, -25, 0.74], [10.5, -25, 1.13], [20.9, -22.4, 1.18], [28, -15.2, 1.13],
    [33.3, -4.4, 1.03], [30.2, 9.6, 1.04], [25.7, 18.5, 1.02], [14, 21.5, 1.02],
    [4.9, 20.7, 0.78], [-7.8, 20.2, 0.82], [-18, 23.1, 1.24], [37.5, 23.5, 1.30],
    [-26.6, -36.4, 1.35], [-17.5, -44, 1.5], [12.0, -45.5, 1.37], [27.8, -34, 1.32],
  ];
  for (const [x, z, size] of banks.map(([x, z, size]) => [x * mapScale, z * mapScale, size * 1.40])) {
    const base = boulder(x, z, size * range(2.35, 3.40), size * range(1.08, 2.25), size * range(2.22, 3.14));
    for (let i = 0; i < 4; i++) {
      const a = range(0, TAU), d = size * range(1.6, 3.0);
      const shiftX = x + Math.cos(a) * d, shiftZ = z + Math.sin(a) * d;
      boulder(shiftX, shiftZ, size * range(1.14, 2.36), size * range(0.38, 1.27), size * range(0.91, 2.1));
    }
    garden(x, z, size * 5.5, 14, 1.21);
    if (!base) continue;
    for (let n = 0; n < 5; n++) {
      const angle = range(0, TAU), r = range(0.12, 0.62);
      const dx = Math.cos(angle) * r * base.sx, dz = Math.sin(angle) * r * base.sz;
      const elevation = boulderTop(base, dx, dz);
      if (elevation !== undefined) plant(pick(mixtures), x + dx, z + dz, range(0.60, 1.10), elevation);
    }
  }
  for (const [x, z, scale] of [[-15.6, 15.4, 2.1], [-21, 7.9, 1.8], [-17.4, -13.8, 1.8],
    [1.4, 18.8, 2.3], [20.4, 19.5, 2.0], [23, 9.7, 2.0], [24, -12.7, 2.1], [16.5, -17.6, 1.85]]
    .map(([x, z, size]) => [x * mapScale, z * mapScale, size * 1.37])) {
    plant('staghorn', x, z, scale);
    plant('sponge', x + 1.2, z - 0.32, scale * 0.91);
    plant('kelp', x - 1, z + 0.54, scale * 1.12);
    plant('brain', x + 0.43, z + 0.98, scale * 0.58);
    plant('table', x - 1.29, z + 0.96, scale * 0.81);
  }
  plant('staghorn', 26.4, 24.0, 2.6);
  plant('table', 27.7, 26.55, 2.37);
  plant('sponge', 24.25, 25.26, 2.43);
  plant('brain', 29.1, 24.05, 1.70);

  const gates = [
    { x: -2.0, z: -53, sx: 2.18, sy: 3.45, sz: 2.1, yaw: 0.10, tint: '#eefbdf' },
    { x: -64.7, z: 14.3, sx: 2.03, sy: 3.84, sz: 2.15, yaw: 1.29, tint: '#d0ede3' },
    { x: 61.0, z: -49.3, sx: 2.46, sy: 4.18, sz: 2.24, yaw: -0.64, tint: '#e0f4e5' },
  ];
  for (const gate of gates) {
    const { x, z, sx, yaw } = gate;
    const dx = Math.cos(yaw) * sx * 6.2, dz = -Math.sin(yaw) * sx * 6.2;
    const left = shadowSand(x - dx, z - dz), right = shadowSand(x + dx, z + dz);
    // Align both portals with the sloping sand and let adjoining ledges bury the feet.
    const y = Math.min(left, right) - 1.20;
    const placed = { ...gate, y };
    arch.push(placed);
    for (let i = 0; i < 12; i++) {
      const t = range(-0.81, 0.81), across = range(-1.02, 1.02);
      const offsetX = t * dx + across * Math.sin(yaw);
      const offsetZ = t * dz + across * Math.cos(yaw);
      const elevation = archTop(placed, offsetX, offsetZ);
      if (elevation !== undefined) {
        plant(pick(mixtures), x + offsetX, z + offsetZ, range(0.5, 0.97), elevation);
      }
    }
    for (const sign of [-1, 1]) {
      const fx = x + dx * sign, fz = z + dz * sign;
      boulder(fx, fz, sx * 2.25, gate.sy * 1.78, gate.sz * 2.40, 0.10);
      for (let i = 0; i < 6; i++) {
        const a = range(0, TAU), d = range(4.5, 8.7);
        boulder(fx + Math.cos(a) * d, fz + Math.sin(a) * d,
          range(1.65, 3.75), range(0.75, 3.7), range(1.48, 3.12));
      }
      garden(fx, fz, 6.3, 14, 1.35);
    }
  }
  for (const [x, z, high] of [[-51, -43, 17], [-40, -59, 23.2], [-27, -66, 25.2], [-66, -25, 28.3],
    [17, -76, 25.7], [30, -70, 29.3], [49, -58, 21.4], [74, -41, 25.5], [77, -25, 22.0],
    [-74, 4, 22], [-66, 34, 18.1], [68, 15, 22.2], [74, 24, 27], [60, 41, 19.0]]) {
    for (let rank = 0; rank < 3; rank++) {
      const ox = x + (rank ? range(-9, 9) : 0);
      const oz = z + (rank ? range(-8, 8) : 0);
      const sy = high * (rank ? range(.38, .68) : 1);
      if (!roomInWater(ox, oz, 8.9)) continue;
      cliffs.push({ x: ox, z: oz, y: shadowSand(ox, oz) - sy * 0.045, sx: range(5.4, 8.6),
        sy, sz: range(5.2, 8.9), yaw: range(0, TAU), tint: pick(['#d4e8ed', '#d1e1ec', '#f5efcf']) });
      garden(ox, oz, 7.8, 6, range(1.14, 1.55));
    }
  }

  for (const { start, end, dx, dz, length } of passages) {
    const from = zones.find(({ center }) => center === start);
    const to = zones.find(({ center }) => center === end);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 10; i++) {
        const s = lerp(from.baseRadius + 0.35, length - to.baseRadius - 0.35, (i + 0.45) / 10);
        const margin = side * range(3.15, 5.25) * mapScale;
        const x = start[0] + (dx * s - dz * margin) / length;
        const z = start[2] + (dz * s + dx * margin) / length;
        if (i % 2 === 0) boulder(x, z, range(0.71, 1.29), range(0.29, 0.74), range(0.76, 1.23));
        garden(x, z, 1.25, 5, range(0.63, 1.10));
      }
    }
  }
  for (const { center, baseRadius } of zones) {
    for (let i = 0; i < 19; i++) {
      const a = (i + random() * 0.42) * TAU / 19, d = baseRadius + range(1.4, 3.55);
      const x = center[0] + Math.cos(a) * d, z = center[2] + Math.sin(a) * d;
      garden(x, z, 1.42, 5, range(0.79, 1.17));
    }
  }
  const stone = new MeshStandardMaterial({ name: 'Sea-worn stone and moss', vertexColors: true, roughness: 0.94 });
  const rockMaterial = seabed.lightRocks(stone);
  stone.dispose();
  let cells = instanceCells(reef, 'Reef boulders', reefStone, rockMaterial, rock, { castShadow: true });
  cells += instanceCells(reef, 'Natural stone arch', reefGate, rockMaterial, arch, { castShadow: true });
  cells += instanceCells(reef, 'Stratified canyon cliff', canyonSpur(), rockMaterial, cliffs, { castShadow: true });
  const shapes = { staghorn, sponge: spongePipes, brain: brainCoral, star: seaStar, kelp: kelpLeaves, table: tableCoral };
  const coralMaterial = coralFinish(time);
  const details = [];
  for (const [kind, shape] of Object.entries(shapes)) {
    cells += instanceCells(reef, kind, shape(), kind === 'kelp' ? coralFinish(time, true) : coralMaterial, plants[kind],
      { castShadow: ['staghorn', 'sponge', 'table'].includes(kind), simplified: shape(true), details });
  }
  reef.updateMatrixWorld(true);
  reef.traverse((node) => {
    node.matrixAutoUpdate = false;
    node.matrixWorldAutoUpdate = false;
  });
  const plantCounts = Object.fromEntries(Object.entries(plants).map(([kind, list]) => [kind, list.length]));
  function detailFor(camera) {
    for (const { mesh, geometry, simplified } of details) {
      const { center, radius } = mesh.boundingSphere;
      const boundary = radius * 0.65 + (mesh.geometry === geometry ? 14 : 11);
      const detailed = camera.isOrthographicCamera ? camera.top / camera.zoom < 10
        : camera.position.distanceToSquared(center) < boundary * boundary;
      mesh.geometry = detailed ? geometry : simplified;
    }
  }
  return { root: reef, cells, detailFor, boulders: rock.length, arches: arch.length, cliffs: cliffs.length, gates: arch, plantCounts,
    plants: Object.values(plantCounts).reduce((a, b) => a + b, 0) };
}
