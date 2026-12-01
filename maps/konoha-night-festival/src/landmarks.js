import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { billboard } from './architecture.js';
import { ACADEMY, DISTRICT, HALL, RAMEN, getLandY, rng, smooth } from './blueprint.js';
import { Facade } from './kit.js';
import { makeFestivalWindows } from './festival_windows.js';
import { landmarkLayout, toWorld } from './scene_layout.js';

function box(kit, site, x, lower, upper, z, width, depth, props) {
  kit.block(toWorld(site, x, (lower + upper) / 2, z), [width, upper - lower, depth], site.yaw, props);
}

function plinth(kit, site) {
  const x = site.width * .465 + .14, z = site.depth * .440 + .16;
  const corners = [[-x, -z], [-x, z], [x, z], [x, -z]];
  const p = [], uv = [], indices = [];
  for (let edge = 0; edge < 4; edge++) {
    const a = corners[edge], b = corners[(edge + 1) % 4];
    const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) * 2);
    for (let j = 0; j < n; j++) {
      const slice = (step, inset) => {
        const u = THREE.MathUtils.lerp(a[0], b[0], step / n), v = THREE.MathUtils.lerp(a[1], b[1], step / n);
        return toWorld(site, u * inset, 0, v * inset);
      };
      const [x0, , z0] = slice(j, 1), [x1, , z1] = slice(j + 1, 1);
      const [ix0, , iz0] = slice(j, .87), [ix1, , iz1] = slice(j + 1, .87);
      const y0 = getLandY(x0, z0), y1 = getLandY(x1, z1);
      const base = p.length / 3;
      p.push(x0, y0 - .14, z0, x1, y1 - .14, z1, x1, y1 + .075, z1, x0, y0 + .075, z0,
        ix0, getLandY(ix0, iz0) + .061, iz0, ix1, getLandY(ix1, iz1) + .061, iz1);
      uv.push(j * .24, 0, (j + 1) * .24, 0, (j + 1) * .24, .18, j * .24, .18, j * .24, .52, (j + 1) * .24, .52);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3,
        base + 3, base + 2, base + 5, base + 3, base + 5, base + 4);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  kit.add('plinth', geometry, { shade: .94, name: site.id + '_plinth' });
}

function fillGate(kit, gate, info) {
  const left = info.passage.left * gate.scale[0];
  const right = info.passage.right * gate.scale[0];
  const half = gate.width / 2;
  const sides = [[-half, left], [right, half]];
  for (const [min, max] of sides) {
    box(kit, gate, (min + max) / 2, -.36, 8.4, -.43, max - min, gate.depth, { tag: 'gate_wall' });
  }
  box(kit, gate, (left + right) / 2, 6.78, gate.height, .35, right - left, gate.depth * .57, { tag: 'gate_lintel' });

  if (!kit.useBakedStage) {
    // Seal the hollow village-facing (-Z) rear arch spandrel and curved soffit of konoha_gate.glb
    // without protruding past the +Z front emblem fascia or the top roof crest.
    const [sx, sy, sz] = gate.scale;
    const [gx, gy, gz] = gate.position;
    const archSpan = .326;
    const archBottom = u => (Math.abs(u) < archSpan
      ? .490 + .162 * Math.sqrt(Math.max(0, 1 - (u / archSpan) ** 2))
      : .490);
    const roofUnder = u => .835 + .110 * Math.cos(Math.min(1, Math.abs(u) / .40) * Math.PI * .5) ** 1.4;
    const samples = 32;
    const coreShape = new THREE.Shape();
    for (let i = 0; i <= samples; i++) {
      const u = THREE.MathUtils.lerp(-.38, .38, i / samples);
      const x = u * sx, y = archBottom(u) * sy;
      if (i === 0) coreShape.moveTo(x, y);
      else coreShape.lineTo(x, y);
    }
    for (let i = samples; i >= 0; i--) {
      const u = THREE.MathUtils.lerp(-.38, .38, i / samples);
      coreShape.lineTo(u * sx, roofUnder(u) * sy);
    }
    coreShape.closePath();
    const zBack = -.090 * sz, zFront = .052 * sz;
    const coreGeo = new THREE.ExtrudeGeometry(coreShape, { depth: zFront - zBack, bevelEnabled: false, curveSegments: 1 });
    coreGeo.translate(gx, gy, gz + zBack);
    kit.add('gate', coreGeo, { cast: true, shade: .90, repeat: [1, 1], name: 'gate_rear_arch_core' });

    // Add a clean village-facing stone arch molding rim flush along the curved arch opening only.
    const trimShape = new THREE.Shape();
    for (let i = 0; i <= samples; i++) {
      const u = THREE.MathUtils.lerp(-archSpan, archSpan, i / samples);
      const x = u * sx, y = (archBottom(u) - .003) * sy;
      if (i === 0) trimShape.moveTo(x, y);
      else trimShape.lineTo(x, y);
    }
    for (let i = samples; i >= 0; i--) {
      const u = THREE.MathUtils.lerp(-archSpan, archSpan, i / samples);
      trimShape.lineTo(u * sx, (archBottom(u) + .034) * sy);
    }
    trimShape.closePath();
    const trimGeo = new THREE.ExtrudeGeometry(trimShape, { depth: .018 * sz, bevelEnabled: false, curveSegments: 1 });
    trimGeo.translate(gx, gy, gz - .098 * sz);
    kit.add('mortar', trimGeo, { cast: true, shade: .86, repeat: [1, 1], name: 'gate_rear_arch_trim' });
  }

  kit.marker('gate_anchor', gate.position,
    { width: gate.width, height: gate.height, depth: gate.depth,
      passage: right - left, passageEdges: [left, right] });
}

function fillRamen(kit, ramen) {
  const { width, height, depth, scale } = ramen;
  const back = -depth / 2, front = depth / 2 + .35;
  const wallFront = scale[2] * .178;
  const eaveFront = scale[2] * .353;
  box(kit, ramen, 0, -.38, height * .33, (back + front) / 2, width, front - back,
    { tag: 'ichiraku_counter', noStand: true });
  box(kit, ramen, 0, -.38, height * .90, (back + wallFront) / 2, width * .94, wallFront - back,
    { tag: 'ichiraku_shell', roof: { shape: 'slope', axis: 'z', flip: true, rise: height * .10 } });
  box(kit, ramen, 0, height * .369, height * .387, (wallFront + eaveFront) / 2,
    width * .86, eaveFront - wallFront, { tag: 'ichiraku_awning', roof: { shape: 'slope', axis: 'z', flip: true, rise: height * .095 } });
  kit.marker('ichiraku_anchor', ramen.position, { width, height, depth, doorHeight: RAMEN.door, yRotation: ramen.yaw,
    front, collisionAdvance: .35 });
  const hero = toWorld(ramen, .06, 0, depth / 2 + 1.2);
  hero[1] = getLandY(hero[0], hero[2]);
  kit.ramenPose = { front, hero,
    stopTest: toWorld(ramen, 0, 0, front + 2.80), roofTest: toWorld(ramen, -.14, 0, eaveFront + 1.42) };
  kit.lamps.push({ kind: 'kitchen', position: toWorld(ramen, .035 * scale[0], .262 * height, .278 * scale[2]) });
  kit.lamps.push({ kind: 'ramen', position: toWorld(ramen, -.35 * scale[0], .309 * height, .331 * scale[2]) });
  for (const [x, z] of [[-.130, .305], [-.023, .310], [.145, .333]]) {
    kit.steamSources.push(toWorld(ramen, x * scale[0], .20 * height, z * scale[2]));
  }
}

function fillShop(kit, site) {
  const front = site.depth / 2;
  if (site.cylinder) {
    box(kit, site, 0, -.48, site.height, 0, site.width * .98, site.depth * .98,
      { cylinder: true, tag: site.id });
    return;
  }
  const wall = site.depth * .305;
  box(kit, site, 0, -.48, site.height * .754, (wall - front) / 2, site.width * .87, wall + front,
    { tag: site.id, roof: { shape: 'gable', rise: site.height * .244 } });
  box(kit, site, 0, site.height * .331, site.height * .349, (wall + front * .962) / 2, site.width * .81,
    front * .962 - wall, { tag: site.id + '_awning', roof: { shape: 'slope', axis: 'z', flip: true, rise: site.height * .066 } });
  const frontage = site.depth * .344;
  box(kit, site, 0, -.33, .36, frontage, site.width * .79, site.depth * .13,
    { tag: site.id + '_threshold' });
}

function fillMansion(kit, site) {
  const { height, scale } = site;
  box(kit, site, 0, -.75, height * .79, -.105 * scale[2], site.width * .968,
    1.11 * scale[2], { cylinder: true, tag: 'mansion_rotunda' });
  box(kit, site, 0, -.14, height * .448, .393 * scale[2], .397 * scale[0],
    .123 * scale[2], { tag: 'mansion_portico' });
  for (let i = 0; i < 17; i++) {
    const near = (.697 - i * .0137) * scale[2];
    const h = .10 + i * .157;
    box(kit, site, 0, -.16, h, near - .155, (i < 6 ? .432 : .406) * scale[0], .322,
      { tag: 'mansion_steps' });
  }
  kit.marker('hokage_hall_anchor', site.position, { width: site.width, height });
}

function addAcademyDetails(kit, academy, tree) {
  const f = new Facade(kit, ...academy.position, academy.yaw);
  const h = academy.height, fascia = h * .324;
  const plaqueY = h * .299;
  for (const x of [-.46, .46]) {
    f.box('wood', [x, plaqueY + .46, fascia - .046], [.066, .49, .08], { cast: true });
  }
  f.box('wood', [0, plaqueY, fascia], [1.78, 1.12, .105], { cast: true });
  f.pipe('woodLight', [0, plaqueY + .111, fascia + .054], [0, plaqueY + .111, fascia + .112],
    .37, .368, { sides: 30, cast: true });
  f.decal('shinobi', [0, plaqueY + .111, fascia + .122], [.59, .59]);
  f.plate('paper', [0, plaqueY - .393, fascia + .061], [1.65, .207], { shade: .90 });
  f.decal('academy', [0, plaqueY - .391, fascia + .070], [1.55, .194]);
  kit.marker('academy_anchor', [ACADEMY.x, ACADEMY.y, ACADEMY.z], { passage: 6 });

  const attachments = [[.145, .350, .021], [.213, .421, .021]]
    .map(([x, y, z]) => toWorld(tree, x * tree.scale[0], y * tree.scale[1], z * tree.scale[2]));
  const [a, b] = attachments.map(entry => new THREE.Vector3(...entry));
  const pivot = a.clone().add(b).multiplyScalar(.5);
  const swing = kit.marker('academy_swing', pivot.toArray());
  swing.rotation.y = tree.yaw;
  const seatY = getLandY(pivot.x, pivot.z) + .48;
  const offset = Math.hypot(b.x - a.x, b.z - a.z) / 2;
  for (const side of [-1, 1]) {
    const point = side < 0 ? a : b;
    const length = point.y - seatY;
    const rope = new THREE.CylinderGeometry(.021, .020, length, 10).translate(side * offset, point.y - pivot.y - length / 2, 0);
    kit.mesh('rope', rope, { group: swing, shade: .92 }).castShadow = true;
    const loop = new THREE.TorusGeometry(.067, .017, 6, 16).rotateY(Math.PI / 2);
    loop.translate(side * offset, point.y - pivot.y + .025, 0);
    kit.mesh('rope', loop, { group: swing, shade: .94 }).castShadow = true;
  }
  const seat = new THREE.BoxGeometry(1.42, .091, .39).translate(0, seatY - pivot.y, 0);
  kit.mesh('woodLight', seat, { group: swing, shade: .93 }).castShadow = true;
  kit.swing = { attachments, seat: [pivot.x, seatY, pivot.z] };
}

function bakedScreen(kit, f, id, x, y, z, w, h) {
  if (kit.collectBake) return;
  const screen = kit.mesh('kitchen', new THREE.PlaneGeometry(w, h), { name: id });
  screen.position.set(...f.at(x, y, z));
  screen.rotation.y = f.yaw;
  screen.visible = false;
  screen.userData.hiddenScreen = true;
  kit.screens.set(id, screen);
}

export function buildLandmarks(kit, manifest) {
  const layout = landmarkLayout(manifest);
  const { gate, ramen, academy, mansion, streets, swingTree } = layout;
  fillGate(kit, gate, manifest.konoha_gate);
  fillRamen(kit, ramen);
  fillMansion(kit, mansion);
  for (const site of [academy, ...streets]) {
    fillShop(kit, site);
    if (!kit.useBakedStage || (site.row ?? 0) > 0) plinth(kit, site);
  }
  if (!kit.useBakedStage) plinth(kit, ramen);
  addAcademyDetails(kit, academy, swingTree);
  const f = new Facade(kit, -11.22, HALL.y, -48.1, .10);
  billboard(f, 0, 1.46, .036, 2.74, 1.39, 'notice');
  for (const x of [-1.18, 1.18]) f.box('wood', [x, .79, 0], [.15, 1.62, .15], { cast: true });
  kit.block([-11.22, HALL.y + 1.05, -48.1], [2.75, 2.20, .26], .10, { tag: 'noticeboard', noCamera: true });
  const r = new Facade(kit, ...ramen.position, ramen.yaw);
  bakedScreen(kit, r, 'ichiraku_kitchen_screen', 0, ramen.height * .222, ramen.depth * .36, 2.55, .54);
  for (const site of layout.places.filter(p => p.key === 'anime_tree' && p.category !== 'slope' && p.category !== 'ridge')) {
    const ground = site.position[1];
    box(kit, site, 0, -.16, site.height * .50, 0, site.width * .165, site.depth * .164,
      { cylinder: true, tag: 'tree_trunk' });
    const radius = site.width * .47;
    box(kit, site, 0, site.height * .57, site.height, 0, radius * 2, site.depth * .88,
      { cameraOnly: true, tag: 'tree_crown' });
    site.canopy = [site.position[0], ground + site.height * .78, site.position[2], site.width * .48,
      site.height * .27, site.depth * .48];
  }
  for (const site of layout.slopes) {
    site.canopy = [site.position[0], site.position[1] + site.height * .76, site.position[2],
      site.width * .51, site.height * .28, site.depth * .51];
  }
  kit.layout = layout;
  return layout;
}

export function roofMaterial(base, style) {
  if (!base.map || !style || style === 'neutral') return base;
  const source = base.map.image;
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const r = pixels.data[i], g = pixels.data[i + 1], b = pixels.data[i + 2];
    const tintCylinder = style === 'ink' || style === 'copper' || style === 'jade' || style === 'plum';
    const mask = tintCylinder
      ? smooth((Math.min(g - r, b - r) - 5) / 21) * smooth((g - 40) / 52)
      : smooth((Math.min(b - r, g - r + 10) - 4) / 25) * smooth((b - 25) / 45);
    if (mask === 0) continue;
    if (style === 'terracotta') {
      const value = (.24 * r + .67 * g + .09 * b) / 96;
      pixels.data[i] = r + (175 * value - r) * mask;
      pixels.data[i + 1] = g + (96 * value - g) * mask;
      pixels.data[i + 2] = b + (72 * value - b) * mask;
    } else if (style === 'jade') {
      const value = (.22 * r + .65 * g + .13 * b) / 96;
      pixels.data[i] = r + (74 * value - r) * mask;
      pixels.data[i + 1] = g + (152 * value - g) * mask;
      pixels.data[i + 2] = b + (132 * value - b) * mask;
    } else if (style === 'plum') {
      const value = (.24 * r + .62 * g + .14 * b) / 96;
      pixels.data[i] = r + (138 * value - r) * mask;
      pixels.data[i + 1] = g + (88 * value - g) * mask;
      pixels.data[i + 2] = b + (128 * value - b) * mask;
    } else if (tintCylinder) {
      pixels.data[i] = r + mask * (style === 'ink' ? 8 : 28);
      pixels.data[i + 1] = g - mask * (style === 'ink' ? 12 : 22);
      pixels.data[i + 2] = b + mask * (style === 'ink' ? 11 : -8);
    } else {
      const sign = style === 'warm' ? 1 : -1;
      pixels.data[i] = r + sign * mask * 14;
      pixels.data[i + 1] = g + sign * mask * 5;
      pixels.data[i + 2] = b - sign * mask * 10;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const material = base.clone();
  const texture = material.map.clone();
  texture.source = new THREE.TextureSource(canvas);
  texture.needsUpdate = true;
  material.map = texture;
  return material;
}

function groundContact(kit) {
  const size = 48, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = Math.abs((x + .5) / size * 2 - 1), v = Math.abs((y + .5) / size * 2 - 1);
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = Math.round(255 * (1 - smooth((Math.hypot(u ** 3, v ** 3) - .22) / .73)));
  }
  const map = new THREE.DataTexture(data, size, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ map, color: '#455958', transparent: true, opacity: .41,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const patches = [];
  function patch(site, x0, z0, width, depth) {
    const mesh = new THREE.PlaneGeometry(width, depth, Math.ceil(width / 1.05), Math.ceil(depth / 1.05)).rotateX(-Math.PI / 2);
    const p = mesh.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, , z] = toWorld(site, x0 + p.getX(i), 0, z0 + p.getZ(i));
      p.setXYZ(i, x, getLandY(x, z) + .015, z);
    }
    patches.push(mesh);
  }
  for (const site of kit.layout.places) {
    if (site.terrain === false || site.category === 'ridge') continue;
    if (site.key === 'anime_tree') {
      patch(site, 0, 0, site.width * .33 + .43, site.depth * .33 + .38);
    } else if (site === kit.layout.gate) {
      for (const side of [-1, 1]) patch(site, side * site.width * .33, .23, site.width * .367, site.depth + 2.61);
    } else patch(site, 0, 0, site.width + 1.17, site.depth + 1.17);
  }
  const geometry = mergeGeometries(patches);
  for (const temp of patches) temp.dispose();
  const contact = new THREE.Mesh(geometry, material);
  contact.renderOrder = 1;
  contact.name = 'grounded_landmark_contact';
  kit.scene.add(contact);
}

function ramenLights(group, parts) {
  const sources = [
    { name: 'lantern', x: [-.394, -.317], y: [.24, .363], z: [.22, .40], intensity: 3.60 },
    { name: 'kitchen', x: [-.22, .235], y: [.188, .258], z: [.092, .259], intensity: 1.42 },
  ];
  for (const { geometry, material } of parts) for (const source of sources) {
    const positions = geometry.getAttribute('position');
    const indices = geometry.index;
    const triangles = [];
    const inside = (v, range) => v >= range[0] && v <= range[1];
    for (let i = 0; i < (indices?.count ?? positions.count); i += 3) {
      const a = indices?.getX(i) ?? i, b = indices?.getX(i + 1) ?? (i + 1), c = indices?.getX(i + 2) ?? (i + 2);
      const x = (positions.getX(a) + positions.getX(b) + positions.getX(c)) / 3;
      const y = (positions.getY(a) + positions.getY(b) + positions.getY(c)) / 3;
      const z = (positions.getZ(a) + positions.getZ(b) + positions.getZ(c)) / 3;
      if (inside(x, source.x) && inside(y, source.y) && inside(z, source.z)) triangles.push(a, b, c);
    }
    if (!triangles.length) continue;
    const glowGeometry = new THREE.BufferGeometry().setIndex(triangles);
    for (const [key, attribute] of Object.entries(geometry.attributes)) glowGeometry.setAttribute(key, attribute);
    const matte = material.clone();
    matte.name = source.name;
    matte.emissive.set(source.name === 'lantern' ? '#FFAA4C' : '#FFD17A');
    matte.emissiveMap = matte.map;
    matte.emissiveIntensity = source.intensity;
    matte.polygonOffset = true;
    matte.polygonOffsetFactor = -1.1;
    matte.polygonOffsetUnits = -1;
    const glow = new THREE.Mesh(glowGeometry, matte);
    glow.receiveShadow = true;
    glow.userData.sign = true;
    glow.userData.bloom = true;
    glow.renderOrder = 1;
    group.add(glow);
  }
}

function ramenLettering(group, parts, library) {
  const canvasSize = 256;
  function project(name, material, position, size) {
    for (const part of parts) {
      const source = new THREE.Mesh(part.geometry, part.material);
      const geo = new DecalGeometry(source, new THREE.Vector3(...position), new THREE.Euler(), new THREE.Vector3(...size));
      const sign = new THREE.Mesh(geo, material);
      sign.name = name;
      sign.userData.sign = true;
      sign.receiveShadow = true;
      sign.renderOrder = 2;
      group.add(sign);
    }
  }
  for (const [index, x] of [-.207, -.105, .002, .107, .215].entries()) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = canvasSize;
    const ctx = canvas.getContext('2d');
    const fabric = ctx.createLinearGradient(0, 0, canvasSize, canvasSize);
    fabric.addColorStop(0, '#DAD3C0');
    fabric.addColorStop(.46, '#EFEBDB');
    fabric.addColorStop(1, '#DCD4BE');
    ctx.fillStyle = fabric;
    ctx.fillRect(0, 0, canvasSize, canvasSize);
    const ink = library.textures.get('sign_ichiraku_' + index + '.png').image;
    ctx.drawImage(ink, 2, 0, canvasSize - 4, canvasSize);
    ctx.globalCompositeOperation = 'destination-in';
    const feather = ctx.createLinearGradient(0, 0, canvasSize, 0);
    feather.addColorStop(0, 'transparent');
    feather.addColorStop(.05, '#fff');
    feather.addColorStop(.95, '#fff');
    feather.addColorStop(1, 'transparent');
    ctx.fillStyle = feather;
    ctx.fillRect(0, 0, canvasSize, canvasSize);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({ map, roughness: .95, transparent: true,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      side: THREE.DoubleSide });
    project('weathered_noren_letter', material, [x, .289, .357], [.104, .126, .021]);
  }
  const gas = library.material('sign_gas').clone();
  gas.side = THREE.DoubleSide;
  gas.polygonOffsetFactor = -3;
  project('gas_cylinder_lettering', gas, [.359, .112, .265], [.050, .082, .051]);
}

function lightFireEmblem(group, parts) {
  for (const { geometry, material } of parts) {
    const p = geometry.attributes.position;
    const indices = [];
    for (let i = 0; i < geometry.index.count; i += 3) {
      const a = geometry.index.getX(i), b = geometry.index.getX(i + 1), c = geometry.index.getX(i + 2);
      const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3;
      const y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3;
      const z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
      if (Math.hypot(x, y - .548) < .117 && z > .42 && z < .67) indices.push(a, b, c);
    }
    if (!indices.length) continue;
    const geometryPatch = new THREE.BufferGeometry().setIndex(indices);
    for (const [name, attribute] of Object.entries(geometry.attributes)) geometryPatch.setAttribute(name, attribute);
    const badge = material.clone();
    badge.emissive.set('#FFB65B');
    badge.emissiveMap = badge.map;
    badge.emissiveIntensity = .65;
    badge.polygonOffset = true;
    badge.polygonOffsetFactor = -3;
    badge.polygonOffsetUnits = -3;
    const mesh = new THREE.Mesh(geometryPatch, badge);
    mesh.userData.sign = true;
    group.add(mesh);
  }
}

function sakuraMaterial(existing) {
  const canvas = document.createElement('canvas');
  canvas.width = existing.map.image.width;
  canvas.height = existing.map.image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(existing.map.image, 0, 0);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const emission = ctx.createImageData(canvas.width, canvas.height);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const leaf = smooth((g - r - 5) / 21) * smooth((g - b - 3) / 17);
    const tip = smooth((g - 25) / 158);
    data[i] += leaf * (85 + .28 * g - r + tip * 105);
    data[i + 1] += leaf * (48 + .72 * g - g + tip * 22);
    data[i + 2] += leaf * (70 + .44 * g - b + tip * 41);
    const glow = Math.round(leaf * (28 + tip * 130));
    emission.data[i] = glow;
    emission.data[i + 1] = glow;
    emission.data[i + 2] = glow;
    emission.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = canvas.width;
  glowCanvas.height = canvas.height;
  glowCanvas.getContext('2d').putImageData(emission, 0, 0);
  const material = existing.clone();
  material.map = existing.map.clone();
  material.map.source = new THREE.TextureSource(canvas);
  material.map.needsUpdate = true;
  material.emissiveMap = existing.map.clone();
  material.emissiveMap.source = new THREE.TextureSource(glowCanvas);
  material.emissiveMap.needsUpdate = true;
  material.emissive.set('#FFA3D2');
  material.emissiveIntensity = .58;
  return material;
}

function movingNoren(targets) {
  const surfaces = [];
  for (const mesh of targets) {
    if (!mesh.isMesh) continue;
    if (mesh.userData.sign && mesh.name !== 'weathered_noren_letter') continue;
    const p = mesh.geometry.attributes.position;
    const samples = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y < .221 || y > .348 || z < .344 || z > .380 || x < -.258 || x > .268) continue;
      const edge = Math.min(1, (y - .22) * 72) * (1 - smooth((y - .317) / .031));
      samples.push({ i, x, z, edge });
    }
    if (samples.length) surfaces.push({ p, samples });
  }
  return time => {
    for (const { p, samples } of surfaces) {
      for (const { i, x, z, edge } of samples) {
        p.setZ(i, z + edge * (.0019 * Math.sin(time * 2.13 + x * 29) + .00135 * Math.cos(time * 3.36 + x * 61)));
      }
      p.needsUpdate = true;
    }
  };
}

function addBlossoms(scene, site, geometry, map) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(map.image, 0, 0, 256, 256);
  const pixels = ctx.getImageData(0, 0, 256, 256).data;
  const { position, normal, uv } = geometry.attributes;
  const random = rng(1705);
  const anchors = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let sample = 0; sample < position.count * 2 && anchors.length < 106; sample++) {
    const i = Math.floor(random() * position.count);
    if (position.getY(i) < .49) continue;
    const col = Math.min(255, Math.max(0, Math.floor(uv.getX(i) * 256)));
    const row = Math.min(255, Math.max(0, Math.floor(uv.getY(i) * 256)));
    const index = (row * 256 + col) * 4;
    if (pixels[index + 1] < Math.max(pixels[index], pixels[index + 2]) + 14) continue;
    p.fromBufferAttribute(position, i);
    if (anchors.some(a => a.distanceToSquared(p) < .00148)) continue;
    n.fromBufferAttribute(normal, i);
    anchors.push(p.clone().addScaledVector(n, .010));
  }
  const lobe = new THREE.IcosahedronGeometry(1, 1);
  const blossoms = new THREE.InstancedMesh(lobe, new THREE.MeshStandardMaterial({
    roughness: .97, emissive: '#DE7D9D', emissiveIntensity: .15,
  }), anchors.length * 5);
  const stamp = new THREE.Object3D();
  const colors = ['#D887A4','#ECA6BC','#C97599','#EFC0CE','#E4A2BC'].map(c => new THREE.Color(c));
  anchors.forEach((a, i) => {
    const [x,y,z] = toWorld(site, a.x * site.scale[0], a.y * site.scale[1], a.z * site.scale[2]);
    for (let j = 0; j < 5; j++) {
      const angle = j * Math.PI * .4 + random() * .37, radius = .065 + random() * .066;
      stamp.position.set(x + Math.cos(angle) * radius, y + (random() - .43) * .22, z + Math.sin(angle) * radius);
      stamp.rotation.set(random() * 2, angle, random());
      stamp.scale.set(radius * 1.25, radius * .46, radius * .84);
      stamp.updateMatrix();
      blossoms.setMatrixAt(i * 5 + j, stamp.matrix);
      blossoms.setColorAt(i * 5 + j, colors[(i + j) % colors.length]);
    }
  });
  blossoms.computeBoundingSphere();
  blossoms.name = 'Moonlit cherry blossoms';
  scene.add(blossoms);
}

export function mountLandmarks(kit, models, baked) {
  const variants = new Map(), batches = new Map();
  const windowsFor = makeFestivalWindows(models);
  let litWindows = 0;
  const treeKey = 'anime_tree';
  const heroIds = new Set(['village_gate', 'ichiraku', 'academy', 'hokage_mansion']);
  if (baked) {
    kit.scene.add(baked.stage, baked.hero);
  }
  for (const [siteIndex, site] of kit.layout.places.entries()) {
    if (site.key === treeKey) {
      const [x, , z] = site.position;
      const cell = [Math.floor(x / 36), Math.floor(z / 36), site.cast, site.category].join('_');
      if (!batches.has(cell)) batches.set(cell, []);
      batches.get(cell).push(site);
      continue;
    }
    const isBakedHero = Boolean(baked && (heroIds.has(site.id) || site.row === 0));
    const group = new THREE.Group();
    group.name = site.id + '_glb';
    group.position.fromArray(site.position);
    group.rotation.y = site.yaw;
    group.scale.fromArray(site.scale);
    if (!isBakedHero) {
      group.userData.landmark = site.key;
      for (const [index, { geometry, material }] of models.get(site.key).entries()) {
        const key = [site.key, index, site.roof].join('/');
        if (!variants.has(key)) variants.set(key, roofMaterial(material, site.roof));
        const mesh = new THREE.Mesh(geometry, variants.get(key));
        mesh.castShadow = site.cast;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
    litWindows += windowsFor.add(group, site, siteIndex);
    if (site.key === 'hokage_mansion') lightFireEmblem(group, models.get(site.key));
    if (site.key === 'ichiraku_ramen') {
      ramenLights(group, models.get(site.key));
      ramenLettering(group, models.get(site.key), kit.materialLibrary);
      const norenTargets = isBakedHero
        ? [baked.hero.getObjectByName('ichiraku'), ...group.children].filter(Boolean)
        : group.children;
      kit.waveNoren = movingNoren(norenTargets);
    }
    kit.scene.add(group);
  }
  windowsFor.mount(kit.scene);
  kit.litWindows = litWindows;
  const transform = new THREE.Object3D();
  let foliageMaterial = null;
  for (const group of batches.values()) for (const { geometry, material } of models.get(treeKey)) {
    const category = group[0].category;
    if (!foliageMaterial && category !== 'academy') {
      foliageMaterial = material.clone();
      foliageMaterial.emissive.set('#14352A');
      foliageMaterial.emissiveMap = foliageMaterial.map;
      foliageMaterial.emissiveIntensity = .24;
    }
    const treeMaterial = category === 'academy' ? sakuraMaterial(material) : foliageMaterial;
    const batch = new THREE.InstancedMesh(geometry, treeMaterial, group.length);
    batch.name = category === 'academy' ? 'Night sakura tree' : 'Anime tree instances';
    const hillside = category === 'slope';
    batch.castShadow = !hillside && group[0].cast;
    batch.receiveShadow = !hillside;
    group.forEach((site, index) => {
      transform.position.fromArray(site.position);
      transform.rotation.y = site.yaw;
      transform.scale.fromArray(site.scale);
      transform.updateMatrix();
      batch.setMatrixAt(index, transform.matrix);
      batch.setColorAt(index, new THREE.Color(category === 'academy' ? '#FFD5E0' : site.tint));
    });
    batch.computeBoundingSphere();
    kit.scene.add(batch);
    if (category === 'academy') addBlossoms(kit.scene, group[0], geometry, material.map);
  }
  groundContact(kit);
}

export function landmarkInfo(kit, manifest) {
  const { places, streets, slopes } = kit.layout;
  return {
    assets: [...new Set(places.map(site => site.key))].map(key => ({ key, ...manifest[key] })),
    rows: kit.layout.rows.map(row => row.flat().length),
    storefronts: streets.length,
    cylinders: streets.filter(site => site.cylinder).length,
    shops: streets.filter(site => !site.cylinder).length,
    forest: slopes.length + kit.layout.pines.length,
    slopeTrees: slopes.length,
    pines: kit.layout.pines.length,
    litWindows: kit.litWindows,
    trees: places.filter(site => site.key === 'anime_tree').length,
    terrainRadius: DISTRICT.terrainRadius,
    ramen: kit.ramenPose,
    swing: kit.swing,
  };
}
