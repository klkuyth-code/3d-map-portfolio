import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ACADEMY, CLIFF, GATE, HALL, getLandY, rng, streetCenter } from './blueprint.js';
import { billboard, crate } from './architecture.js';
import { Facade } from './kit.js';
import { toWorld } from './scene_layout.js';
import { registerStallColliders } from './festival_stalls.js';

const GOLD = '#FFA33C';
const TAU = Math.PI * 2;
const random = rng(4433);

function wall(kit, ax, az, bx, bz, height, tag) {
  const width = Math.hypot(bx - ax, bz - az);
  if (width < .43) return;
  const x = (ax + bx) / 2, z = (az + bz) / 2;
  const grade = Math.min(getLandY(ax, az), getLandY(bx, bz)) - .27;
  const f = new Facade(kit, x, grade, z, Math.atan2(az - bz, bx - ax));
  if (kit.useBakedStage) {
    kit.block(f.at(0, height * .5, 0), [width, height, .56], f.yaw, { tag });
    return;
  }
  f.box('plaster', [0, height * .5, 0], [width, height, .56], { cast: true, solid: true, name: tag });
  f.box('plinth', [0, .26, 0], [width + .12, .54, .69], { cast: true, name: tag });
  for (const side of [-1, 1]) {
    const pitch = Math.atan2(-side * .19, .42);
    const tile = new THREE.BoxGeometry(width + .16, .105, .48).rotateX(pitch).translate(0, height + .115, side * .20);
    f.geometry('tile', tile, { cast: true, repeat: [width, .48], name: tag });
    f.instPipe('blueTin', [-width / 2 - .07, height + .045, side * .429],
      [width / 2 + .07, height + .045, side * .429], .086, 7);
  }
  f.instPipe('tile', [-width / 2 - .11, height + .22, 0], [width / 2 + .11, height + .22, 0], .092, 8);
  for (let i = 0; i < width / .285; i++) {
    const u = -width / 2 + i * .285;
    f.instPipe('tile', [u, height + .05, -.43], [u, height + .22, 0], .048, 6);
    f.instPipe('tile', [u, height + .22, 0], [u, height + .05, .43], .048, 6);
  }
}

function planter(kit, x, z, size = 1, yaw = 0) {
  const y = getLandY(x, z);
  const f = new Facade(kit, x, y, z, yaw);
  f.box('wood', [0, .16, 0], [1.75 * size, .32, .67 * size], { cast: true, solid: true, name: 'planter', noCamera: true });
  f.box('soil', [0, .31, 0], [1.56 * size, .037, .51 * size]);
  const foliage = new THREE.Color('#54755C');
  for (let i = 0; i < 10; i++) {
    const u = (random() - .5) * 1.5 * size, v = (random() - .5) * .51 * size;
    const a = .19 + random() * .17;
    kit.instRock('leaves', f.at(u, .26 + a * .58, v), [a, a * .95, a], [0, random() * TAU, 0], foliage);
    if (i % 2) kit.instRock('flower', f.at(u, .44 + a * .64, v), [.115, .049, .084],
      [0, random() * TAU, 0], i % 3 ? 0xc28383 : 0xe1b474);
  }
}

function shrineLamp(kit, x, z) {
  const f = new Facade(kit, x, getLandY(x, z), z, .12);
  f.box('stone', [0, .098, 0], [.53,.2,.51], { cast: true });
  f.upright('stone', [0, .40, 0], .146, .53, { top: .109, sides: 8 });
  f.box('plinth', [0, .72, 0], [.40,.137,.39], { cast: true });
  f.box('shoji', [0, .862, 0], [.258,.166,.258]);
  for (const u of [-.135,.135]) for (const v of [-.135,.135]) f.box('stone', [u,.87,v], [.04,.22,.04]);
  f.upright('stone', [0,1.054,0], .33, .216, { top: .067, sides: 4, yaw: Math.PI / 4 });
  f.upright('stone', [0,1.19,0], .081, .093, { top: .044, sides: 7 });
  kit.block(f.at(0,.52,0), [.49,1.09,.49], f.yaw, { tag: 'stone_lantern', noCamera: true });
  kit.lamps.push({ kind: 'garden', position: f.at(0, .86, 0) });
}

export function encloseFestival(kit) {
  const gate = kit.layout.gate, swing = kit.layout.swingTree;
  const edge = gate.width / 2 - .7;
  for (const side of [-1, 1]) {
    const z = GATE.z, center = side * (edge + 8.9), total = 18.1;
    const height = 6.65;
    if (kit.useBakedStage) {
      kit.block([center, height * .5 - .15, z], [total, height, 2.28], 0, { tag: 'gate_extension' });
    } else {
      kit.box('gate', [center, height * .5 - .15, z], [total, height, 2.28], 0, { cast: true, solid: true, name: 'gate_extension' });
      kit.box('plinth', [center, .43, z], [total, .94, 2.55], 0, { cast: true, name: 'gate_extension' });
      kit.box('gate', [center, height - .02, z], [total + .18, .39, 2.61], 0, { cast: true, shade: 1.24, name: 'gate_extension' });
      for (const x of [side * (edge + 7.4), side * (edge + 16.25)]) {
        kit.box('mortar', [x, height * .5 - .18, z + .72], [.63, height + .18, 1.2], 0,
          { cast: true, shade: .94, name: 'gate_extension' });
      }
    }
    wall(kit, side * (edge + 17), z - .55, side * 33.5, -48, 2.75, 'outer_wall');
    for (const [x, dz, n] of [[8.3, 4.9, 1.34], [12.1, 3.85, 1.03], [21.3, 3.5, 1.25]]) {
      planter(kit, side * x, z + dz, n, .14 * side);
    }
  }
  const n = new Facade(kit, -6.30, getLandY(-6.30, 49.55), 49.55, .15);
  billboard(n, 0, 1.29, .045, 1.74, 1.06, 'notice');
  for (const x of [-.77, .77]) n.box('wood', [x, .87, 0], [.15, 1.77, .13], { cast: true });
  n.box('tile', [0, 1.93, -.01], [2.12,.16,.57], { cast: true });
  kit.block(n.at(0, .89, 0), [1.78, 1.78, .32], .15, { tag: 'gate_notice', noCamera: true });

  for (const sideRow of kit.layout.rows[0]) for (let i = 0; i < sideRow.length - 1; i++) {
    const a = sideRow[i], b = sideRow[i + 1];
    if (a.position[2] - b.position[2] > 14) continue;
    const side = a.side;
    const zA = a.position[2] + a.width * .045, zB = b.position[2] - b.width * .16;
    const xA = a.position[0] - side * a.depth * .133;
    const xB = b.position[0] - side * b.depth * .133;
    wall(kit, xA, zA, xB, zB, 2.25 + random() * .53, 'closed_alley');
    const x = (xA + xB) / 2 - side * .65;
    const z = (zA + zB) / 2;
    if (i % 3 === 1) {
      const facade = new Facade(kit, x, getLandY(x, z), z, -side * Math.PI / 2);
      for (let j = 0; j < 5; j++) facade.box(j % 2 ? 'wood' : 'woodGold',
        [(j - 2) * .21,.98,.015], [.158,1.9,.10], { cast: true });
      for (const y of [.29,1.69]) facade.box('dark', [0,y,.09], [1.26,.15,.13]);
      crate(facade, -.77, .021, .14, .48, .51, .53, -.08);
    } else planter(kit, x, z, .85, side * Math.PI / 2);
  }

  const school = kit.layout.academy;
  wall(kit, -20.0, -9.03, -7.4, -8.18, 2.16, 'academy_yard_wall');
  wall(kit, -20.0, -21.83, -6.65, -22.31, 2.50, 'academy_yard_wall');
  wall(kit, -21.7, -8.7, -21.7, -22.24, 2.62, 'academy_sealed_rear');
  for (const [x, z, yaw] of [[-14.6, -9.24, .25], [-14.95, -21, -.13], [-8.4, -21.13, -.08], [-8.37, -8.68, .05]]) {
    planter(kit, x, z, 1.15, yaw);
  }
  shrineLamp(kit, -12.55, -18.18);
  shrineLamp(kit, -8.41, -9.20);
  const bench = new Facade(kit, -13.9, getLandY(-13.9, -20.35), -20.35, .09);
  bench.box('wood', [0,.51,0], [2.15,.12,.41], { cast: true, solid: true, name: 'garden_bench', noCamera: true });
  for (const x of [-.78,.78]) bench.box('wood', [x,.24,0], [.16,.5,.4], { cast: true });
  kit.lamps.push({ kind: 'school', position: toWorld(school, 0, 2.4, school.depth * .47) });
  kit.lamps.push({ kind: 'sakura', position: [swing.position[0] + 2.5, swing.position[1] + 4.7, swing.position[2] + .5] });

  for (const z of [-5.1, 20.6, 36.9]) {
    for (const side of [-1, 1]) {
      const x = streetCenter(z) + side * 3.84, y = getLandY(x, z);
      const f = new Facade(kit, x, y, z, side * .08);
      f.box('wood', [0,1.54,0], [.17,3.14,.17], { cast: true, solid: true, name: 'street_light_post', noCamera: true });
      f.box('wood', [-side*.24,2.93,0], [.53,.13,.16], { cast: true });
      f.box('shoji', [-side*.43,2.64,0], [.29,.37,.29]);
      for (const h of [2.42,2.84]) f.box('wood', [-side*.43,h,0], [.362,.104,.362], { cast: true });
    }
  }

  // The gate still opens on the pedestrian axis. Return walls close the walkable stage beyond the framing trees.
  kit.block([0, 2.05, 69.3], [63, 7, .8], 0, { tag: 'woodland_boundary' });
  kit.block([0, 9.5, -63.2], [63, 12, .92], 0, { tag: 'monument_boundary' });
  if (kit.useBakedStage) registerStallColliders(kit);
}

function lanternPaper() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const paper = ctx.createLinearGradient(0, 0, 0, 96);
  paper.addColorStop(0, '#8A281A');
  paper.addColorStop(.18, '#D96B2B');
  paper.addColorStop(.45, '#FFE8A8');
  paper.addColorStop(.58, '#FFF0C2');
  paper.addColorStop(.82, '#DF762E');
  paper.addColorStop(1, '#842619');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 128, 96);
  for (let y = 5; y < 96; y += 8) {
    ctx.fillStyle = '#5C221866';
    ctx.fillRect(0, y, 128, 1.35);
  }
  ctx.fillStyle = '#6A1914';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px "Yu Mincho", serif';
  for (const x of [31, 95]) ctx.fillText('祭', x, 50);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function catenary(a, b, sag, t) {
  const p = a.clone().lerp(b, t);
  const k = 1.53;
  p.y -= sag * (Math.cosh(k) - Math.cosh(k * (2 * t - 1))) / (Math.cosh(k) - 1);
  return p;
}

export function computeLanternSpecs() {
  const random = rng(91271);
  const count = 11;
  const strings = [];
  for (let i = 0; i < count; i++) {
    const z = 38.8 - i * 6.70;
    const center = streetCenter(z);
    const x0 = center - 4.21;
    const x1 = z > .8 && z < 16 ? Math.max(6.81, center + 4.54) : center + 4.54;
    const dz = Math.sin(i * 1.83) * 1.38;
    const left = new THREE.Vector3(x0, getLandY(x0, z + dz) + 4.55 + random() * .64, z + dz);
    const right = new THREE.Vector3(x1, getLandY(x1, z - dz) + 4.72 + random() * .54, z - dz);
    const sag = .64 + .28 * random();
    for (let j = 0; j < 9; j++) {
      if (i === 4 && j >= 5 && j <= 7) continue;
      const p = catenary(left, right, sag, .07 + j * .1075);
      const scale = .78 + random() * .40;
      const length = .11 + random() * .12;
      const radius = scale * .182;
      const style = (i + j) % 4 === 0 || (i + j) % 4 === 3 ? 0 : 1;
      strings.push({ position: [p.x, p.y - length - radius * 1.2, p.z], style });
    }
  }
  return strings;
}

export function hangLanterns(kit) {
  const count = 11;
  const strings = [];
  const pylon = new THREE.CylinderGeometry(.074,.119,1,8);
  const hanger = new THREE.CylinderGeometry(.012,.012,1,5);
  const paper = new THREE.SphereGeometry(1, 18, 14);
  const shade = new THREE.MeshStandardMaterial({ color: '#381E1E', roughness: .89 });
  const lanternMap = lanternPaper();
  const gilded = new THREE.MeshStandardMaterial({ color: '#FFB14A', map: lanternMap, roughness: .88,
    emissive: '#FF9E36', emissiveMap: lanternMap, emissiveIntensity: 1.62 });
  const scarlet = gilded.clone();
  scarlet.color.set('#F24B2C');
  scarlet.emissive.set('#F25B34');
  scarlet.emissiveIntensity = 1.56;
  const glow = [new THREE.InstancedMesh(paper, scarlet, 66), new THREE.InstancedMesh(paper, gilded, 66)];
  glow.forEach((mesh, i) => {
    mesh.name = i ? 'Amber festival lanterns' : 'Vermilion festival lanterns';
    mesh.userData.bloom = true;
    mesh.frustumCulled = false;
    kit.scene.add(mesh);
  });
  const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(1,.94,1,12), shade, 264);
  caps.frustumCulled = false;
  kit.scene.add(caps);
  const cables = [], supports = [];
  const m = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const z = 38.8 - i * 6.70;
    const center = streetCenter(z);
    const x0 = center - 4.21;
    const x1 = z > .8 && z < 16 ? Math.max(6.81, center + 4.54) : center + 4.54;
    const dz = Math.sin(i * 1.83) * 1.38;
    const left = new THREE.Vector3(x0, getLandY(x0, z + dz) + 4.55 + random() * .64, z + dz);
    const right = new THREE.Vector3(x1, getLandY(x1, z - dz) + 4.72 + random() * .54, z - dz);
    const sag = .64 + .28 * random();
    const points = Array.from({ length: 17 }, (_, n) => catenary(left, right, sag, n / 16));
    cables.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 22, .016, 5, false));
    for (const p of [left, right]) {
      const y = getLandY(p.x, p.z), h = p.y - y;
      supports.push(pylon.clone().scale(1, h, 1).translate(p.x, y + h / 2, p.z));
      kit.block([p.x, y + h / 2, p.z], [.23,h,.23], 0, { tag: 'festival_pole', noCamera: true });
    }
    for (let j = 0; j < 9; j++) {
      if (i === 4 && j >= 5 && j <= 7) continue;
      const p = catenary(left, right, sag, .07 + j * .1075);
      const scale = .78 + random() * .40;
      const length = .11 + random() * .12;
      const radius = scale * .182;
      const style = (i + j) % 4 === 0 || (i + j) % 4 === 3 ? 0 : 1;
      strings.push({ p, scale, radius, length, style, phase: random() * TAU });
      supports.push(hanger.clone().scale(1, length, 1).translate(p.x, p.y - length / 2, p.z));
    }
  }
  const wires = new THREE.Mesh(mergeGeometries(cables), new THREE.MeshStandardMaterial({ color: '#201C29' }));
  wires.name = 'Festival catenary spans';
  kit.scene.add(wires, new THREE.Mesh(mergeGeometries(supports), shade));
  [...cables, ...supports, pylon, hanger].forEach(geometry => geometry.dispose());
  function animate(time) {
    const written = [0, 0];
    strings.forEach(({ p, radius, length, style, phase }, i) => {
      const a = time * 1.08 + phase;
      const dx = .084 * Math.sin(a), dz = .054 * Math.cos(a * .91 + p.x);
      const fy = p.y - length - radius * 1.2;
      m.rotation.set(dz * 1.85, phase, -dx * 1.9);
      m.position.set(p.x + dx, fy, p.z + dz);
      m.scale.set(radius, radius * 1.28, radius);
      m.updateMatrix();
      glow[style].setMatrixAt(written[style]++, m.matrix);
      for (const d of [-1, 1]) {
        m.position.set(p.x + dx * (1 + d * .37), fy + d * radius * 1.16, p.z + dz * (1 + d * .46));
        m.scale.set(radius * .47, .055, radius * .47);
        m.updateMatrix();
        caps.setMatrixAt(i * 2 + (d > 0 ? 1 : 0), m.matrix);
      }
    });
    glow.forEach((mesh, i) => { mesh.count = written[i]; mesh.instanceMatrix.needsUpdate = true; });
    caps.count = strings.length * 2;
    caps.instanceMatrix.needsUpdate = true;
  }
  animate(0);
  return { update: animate, count, lanterns: strings.length };
}

export function lightFestival(kit) {
  const { scene, lamps } = kit;
  function point(color, intensity, range, position) {
    const light = new THREE.PointLight(color, intensity, range, 2);
    light.position.fromArray(position);
    scene.add(light);
  }
  const scale = kit.useBakedStage ? .78 : 1;
  const kitchen = lamps.find(lamp => lamp.kind === 'kitchen');
  if (kitchen) point('#FFAC44', 19.5 * scale, 7.2, kitchen.position);
  const lantern = lamps.find(lamp => lamp.kind === 'ramen');
  if (lantern) point('#FF8E45', 6.5 * scale, 4.4, lantern.position);
  const hero = kit.ramenPose.hero;
  point('#FFD6A6', kit.useBakedStage ? 12.5 : 13.5, 6.8, [hero[0] - .55, hero[1] + 2.15, hero[2] + 2.45]);
  point(GOLD, 44 * scale, 14.5, [0, 4.15, 42.1]);
  point('#A8C8F2', 48 * scale, 20, [0, 6.4, 50.8]);
  point('#D0DCF0', 24 * scale, 13, [0, 2.9, 48.8]);
  point('#FFA95A', 54 * scale, 15.8, [HALL.x, HALL.y + 4.5, HALL.z + 13]);
  for (const z of [-16, 3, 27.3]) point('#FFB25C', 36 * scale, 13.0, [streetCenter(z) + .65, getLandY(0, z) + 3.85, z]);
  for (const lamp of lamps.filter(l => ['sakura', 'school', 'garden'].includes(l.kind))) {
    const color = lamp.kind === 'sakura' ? '#DFA8F5' : '#FFC688';
    point(color, (lamp.kind === 'garden' ? 4.8 : lamp.kind === 'sakura' ? 42 : 14.5) * scale,
      lamp.kind === 'garden' ? 4.5 : lamp.kind === 'sakura' ? 12.5 : 10.5, lamp.position);
  }
  for (const [x, y, z, color, power] of [[-27, 32, -108, '#A9C8F2', 2900], [41, 29, -108, '#D5E2F5', 1450]]) {
    const light = new THREE.SpotLight(color, power, 145, .63, .98, 2);
    light.position.set(x, y, z);
    light.target.position.set(CLIFF.x + x * .52, 54, CLIFF.z + 25);
    scene.add(light, light.target);
  }

  if (kit.useBakedStage) return;

  const uniforms = { tint: { value: new THREE.Color('#FF9B3E') } };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: 'varying vec2 coords; void main(){coords=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 tint; varying vec2 coords; void main(){float r=length(2.*coords-1.);float f=max(0.,1.-r*r);gl_FragColor=vec4(tint,.072*f*f*f);}',
  });
  function pool(x, z, rx, rz, strength = 1) {
    const geometry = new THREE.PlaneGeometry(rx * 2, rz * 2, 13, 15).rotateX(-Math.PI / 2);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = x + p.getX(i), v = z + p.getZ(i);
      p.setXYZ(i, u, getLandY(u, v) + .024, v);
    }
    const light = material.clone();
    light.uniforms.tint.value.multiplyScalar(strength);
    const pool = new THREE.Mesh(geometry, light);
    pool.name = 'Lantern spill on paving';
    pool.renderOrder = 0;
    scene.add(pool);
  }
  for (let i = 0; i < 11; i++) {
    const z = 38.8 - i * 6.70;
    pool(streetCenter(z), z, 4.7, 3.85, .78);
  }
  pool(hero[0], hero[2], 3.7, 3.6, 1.18);
  pool(.18, 43.9, 4.5, 4.0, .92);
  pool(ACADEMY.treeX + .4, ACADEMY.treeZ - 2.75, 3.8, 4.0, .66);
  pool(HALL.x, HALL.z + 14.5, 7.6, 4.2, .72);
}

export function buildFestivalBanners(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#673531';
  ctx.fillRect(0, 0, 128, 176);
  ctx.strokeStyle = '#D8A678';
  ctx.lineWidth = 2;
  ctx.strokeRect(9, 11, 110, 151);
  ctx.fillStyle = '#EAC7A2';
  ctx.font = 'bold 61px "Yu Mincho", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('祭', 64, 85);
  for (let i = 0; i < 128; i += 4) {
    ctx.fillStyle = i % 3 ? '#E8B58B10' : '#07224A13';
    ctx.fillRect(i, 1, 2, 174);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const cloth = new THREE.MeshStandardMaterial({ map, roughness: .93, side: THREE.DoubleSide });
  const wood = new THREE.MeshStandardMaterial({ color: '#302321', roughness: .92 });
  const flags = [];
  for (const [z, side] of [[38, -1], [24, 1], [10, -1], [-4, 1], [-18, 1], [-32, -1]]) {
    const poleX = streetCenter(z) + side * 4.9;
    const x = poleX - side * .38;
    const y = getLandY(poleX, z) + 3.44;
    const flag = new THREE.Group();
    flag.position.set(x, y, z);
    flag.rotation.y = side * .14;
    const panel = new THREE.PlaneGeometry(.67, .97, 9, 8).translate(0, -.50, 0);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(.028,.028,1.04,9).rotateZ(Math.PI / 2), wood);
    flag.add(bar, new THREE.Mesh(panel, cloth));
    scene.add(flag);
    flags.push(panel);
  }
  return time => {
    flags.forEach((flag, index) => {
      const p = flag.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        p.setZ(i, -y * (.054 * Math.sin(x * 9.6 + time * 1.72 + index) +
          .032 * Math.sin(y * 13.2 - time * 2.25 + index)));
      }
      p.needsUpdate = true;
      flag.computeVertexNormals();
    });
  };
}

export function addWoodlandMist(scene) {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / (size - 1), v = y / (size - 1);
    const bend = .10 * Math.sin(u * 9.4) + .051 * Math.cos(u * 21);
    const roll = Math.max(0, 1 - Math.hypot((u - .5) * 2, (v - .46 + bend) * 2));
    const smoke = roll ** 2.2 * (.62 + .19 * Math.sin(u * 24.0 + v * 3.7) + .10 * Math.cos(u * 55.0 + v * 10.9));
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = Math.round(smoke * 250);
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  for (const [x,z,width,height,alpha] of [
    [-59,-54,82,16,.44], [62,-61,76,15,.46], [-86,-101,78,16,.40], [103,-113,74,17,.38],
    [-61,-134,88,20,.48], [79,-155,76,20,.44], [-34,-103,68,15,.36], [40,-111,64,15,.35],
    [-59,22,74,14,.34], [57,31,74,15,.34], [-46,72,72,14,.32], [48,74,72,14,.32],
    [10,-122,92,16,.30],
  ]) {
    const material = new THREE.SpriteMaterial({ map: texture, color: '#4B7BB3', transparent: true,
      opacity: alpha, depthWrite: false, fog: true });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(x, getLandY(x,z) + height * .67, z);
    sprite.scale.set(width,height,1);
    scene.add(sprite);
  }
}
