import * as THREE from 'three';
import { clamp, rng, noise } from './blueprint.js';
import { Facade } from './kit.js';

const V = (p) => new THREE.Vector3(...p);
const white = new THREE.Color(1, 1, 1);
const CEMENT = new THREE.Color('#B9B09A');
const courseTile = (() => {
  const pos = [], uv = [], indices = [];
  for (let j = 0; j <= 1; j++) {
    for (let i = 0; i <= 3; i++) {
      const x = i / 3 - .5;
      pos.push(x, .17 * Math.cos(x * Math.PI) * (1 - j * .16), j - .5);
      uv.push(i / 3, j);
    }
  }
  for (let a = 0; a < 3; a++) {
    indices.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
})();

export function quad(a, b, c, d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

export function paletteShade(random, lo = .78, hi = 1.15) {
  return white.clone().multiplyScalar(lo + (hi - lo) * random());
}

export function rectangularWalls(f, w, depth, bottom, top, key, options = {}) {
  const h = top - bottom;
  const cy = (bottom + top) / 2;
  const y = f.origin[1] + bottom;
  const sides = [
    [[0, cy, depth / 2], [w, h], 0],
    [[0, cy, -depth / 2], [w, h], Math.PI],
    [[-w / 2, cy, 0], [depth, h], -Math.PI / 2],
    [[w / 2, cy, 0], [depth, h], Math.PI / 2],
  ];
  for (const [index, [p, size, yaw]] of sides.entries()) {
    if (index === 0 && options.open) continue;
    const lit = options.bake && (index === 0 || options.allSides);
    f.plate(key, p, size, { yaw, floor: bottom, crown: top, cast: options.cast ?? true,
      receive: lit ? [Math.ceil(size[0] * 18), Math.ceil(h * 18)] : null,
      offset: [index * .43 + (f.origin[2] % 7) * .34, .41 * index],
      shade: 1 - index * .035 });
  }
  if (options.open) {
    f.box(key, [0, cy, -depth / 2 + .092], [w - .024, h, .164], { floor: bottom });
    for (const side of [-1, 1]) {
      f.box(key, [side * (w / 2 - .087), cy, 0], [.152, h, depth - .020], { floor: bottom });
    }
  } else {
    f.box(key, [0, cy, 0], [w - .032, h - .026, depth - .032], { floor: bottom, shade: .93 });
  }
  if (options.solid) {
    f.kit.block(f.at(0, (bottom + top) / 2, 0), [w, top - bottom, depth], f.yaw,
      { roof: options.roof, tag: options.tag, base: y });
  }
}

export function windowUnit(f, x, y, z, w, h, options = {}) {
  const kit = f.kit;
  const frame = options.key ?? 'frame';
  const meshKey = options.screen ? 'shoji' : 'glass';
  const panes = options.panes ?? 3;
  f.box('frame', [x, y, z - .091], [w + .14, h + .16, .263], { shade: .81, cast: true });
  const face = z + .058;
  if (options.screen) {
    const mesh = kit.mesh(meshKey, new THREE.PlaneGeometry(w - .085, h - .105), { name: 'showa_window_screen' });
    mesh.position.set(...f.at(x, y, face));
    mesh.rotation.y = f.yaw;
    mesh.userData.screenId = options.screen;
    kit.screens.set(options.screen, mesh);
  } else {
    f.plate(meshKey, [x, y, face], [w - .08, h - .10],
      { shade: options.shade ?? .76, offset: [w * .42, x * .53] });
  }
  for (const sign of [-1, 1]) {
    f.instBox(frame, [x + sign * w * .5, y, z + .10], [.077, h + .14, .15]);
    f.instBox(frame, [x, y + sign * h * .5, z + .10], [w, .079, .15]);
  }
  for (let i = 1; i < panes; i++) {
    f.instBox(frame, [x - w / 2 + i * w / panes, y, z + .105], [.035, h, .06]);
  }
  for (let i = 1; i < (options.rows ?? 2); i++) {
    f.instBox(frame, [x, y - h / 2 + i * h / (options.rows ?? 2), z + .104], [w - .08, .038, .06]);
  }
  f.box(options.sill ?? 'stone', [x, y - h / 2 - .085, z + .12], [w + .25, .13, .28], { cast: Boolean(options.shadow) });
  if (options.hood) {
    const roof = new Facade(kit, ...f.at(x, y + h / 2 + .18, z + .09), f.yaw);
    canopy(roof, w + .32, .50, 'weatherTin', 0, .19, false);
  }
}

export function slidingDoor(f, x, y, z, width, height, options = {}) {
  const w = width / 2;
  f.box('dark', [x, y + height / 2, z - .146], [width + .19, height + .10, .422], { shade: .68 });
  for (const sign of [-1, 1]) {
    const dx = x + sign * width / 4;
    f.plate(options.panel ?? 'wood', [dx, y + height * .5, z + .068], [w - .035, height - .025],
      { floor: y, crown: y + height, shade: options.shade ?? .86, offset: [dx * .47, .24] });
    if (!options.plain) {
      windowUnit(f, dx, y + height * .66, z + .030, w - .17, height * .58,
        { panes: 4, rows: 2, sill: 'frame', shade: .47 });
      for (let n = 1; n <= 5; n++) {
        f.instBox('woodLight', [dx + (n - 3) * w * .14, y + height * .214, z + .10],
          [.024, height * .37, .026], 0, CEMENT);
      }
    }
    f.instBox('iron', [x + sign * .115, y + .98, z + .137], [.043, .19, .035]);
    f.box('frame', [x + sign * (width / 2 + .065), y + height / 2, z + .11], [.13, height + .12, .18]);
  }
  f.box('frame', [x, y + height + .074, z + .11], [width + .25, .148, .18]);
  f.box('stone', [x, y + .011, z + .15], [width + .15, .10, .33]);
}

function skirt(f, corners, ridges, key, scale, random, tileRows, cast, fascia) {
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length];
    const c = ridges[(i + 1) % corners.length], d = ridges[i];
    const av = V(a), bv = V(b), cv = V(c), dv = V(d);
    const along = bv.clone().sub(av);
    const up = dv.clone().add(cv).sub(av).sub(bv).multiplyScalar(.5);
    const n = along.clone().cross(up).normalize();
    const reverse = n.y < 0;
    let geo = reverse ? quad(b, a, d, c) : quad(a, b, c, d);
    f.geometry(key, geo, { repeat: [along.length(), up.length()], cast, floor: a[1] - .3,
      crown: c[1], offset: [random(), random()], shade: paletteShade(random, .83, 1.08) });
    f.pipe(fascia, a, b, .062, .061, { sides: 5 });
    const columns = Math.max(3, Math.round(along.length() / scale));
    if (tileRows) {
      const rows = Math.max(2, Math.ceil(up.length() / .34));
      const rx = along.clone().normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), f.yaw);
      const ny = (reverse ? n.negate() : n).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.yaw);
      const rz = rx.clone().cross(ny).normalize();
      const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(rx, ny, rz));
      for (let row = 0; row < rows; row++) {
        const t = (row + .42) / rows;
        const start = av.clone().lerp(dv, t);
        const end = bv.clone().lerp(cv, t);
        const faceWidth = start.distanceTo(end);
        const count = Math.max(1, Math.round(faceWidth / scale));
        for (let col = 0; col < count; col++) {
          const p = start.clone().lerp(end, (col + .5) / count);
          const color = paletteShade(random, .67, 1.15);
          const pos = f.at(p.x, p.y + .029, p.z);
          f.kit.stamp(key, 'roof-tile', courseTile, pos, [faceWidth / count * 1.01, .21, up.length() / rows * 1.22],
            rotation, color);
        }
      }
      f.instPipe('tile', d, c, .10, 7, paletteShade(random, .72, .98));
    } else {
      for (let j = 0; j <= columns; j++) {
        const t = j / columns, start = av.clone().lerp(bv, t), end = dv.clone().lerp(cv, t);
        start.y += .036;
        end.y += .036;
        const seamTone = (key === 'blueTin' ? .43 : .82) + .08 * random();
        f.instPipe(key, start.toArray(), end.toArray(), .026 + random() * .009, 5,
          paletteShade(random, seamTone, key === 'blueTin' ? .70 : 1.07));
      }
    }
    const braces = Math.ceil(along.length() / .48);
    for (let j = 0; j <= braces; j++) {
      const aa = av.clone().lerp(bv, j / braces), bb = aa.clone().addScaledVector(up, .22);
      aa.y -= .12;
      bb.y -= .15;
      f.instPipe('frame', aa.toArray(), bb.toArray(), .042, 4);
    }
  }
}

export function hipRoof(f, w, depth, y, rise, key, random, options = {}) {
  const inset = options.inset ?? .67;
  const p = w / 2, q = depth / 2;
  const ridge = Math.max(.18, p - q * inset);
  const rq = Math.max(.15, q * (1 - inset) * .39);
  const corners = [[-p, y, q], [p, y, q], [p, y, -q], [-p, y, -q]];
  const top = [[-ridge, y + rise, rq], [ridge, y + rise, rq], [ridge, y + rise, -rq], [-ridge, y + rise, -rq]];
  skirt(f, corners, top, key, options.tile ? .275 : .40, random, options.tile, options.cast ?? true,
    options.fascia ?? 'wood');
  const under = corners.map(([x,y,z]) => [x,y-.075,z]);
  f.geometry(options.soffit ?? 'frame', quad(under[3], under[2], under[1], under[0]), { repeat: [w, depth], shade: .82 });
  f.geometry(key, quad(...top), { repeat: [ridge * 2, rq * 2], cast: options.cast ?? true, shade: .93 });
  f.pipe(options.tile ? 'tile' : 'rail', [-ridge - .15, y + rise + .03, 0], [ridge + .15, y + rise + .03, 0], .097, .097, { sides: 8 });
}

export function canopy(f, width, depth, key, y, rise, cast = true, trimStart = 0) {
  const right = width / 2, left = -right + trimStart;
  const span = right - left;
  const a = [left, y, depth], b = [right, y, depth], c = [right, y + rise, -.07], d = [left, y + rise, -.07];
  f.geometry(key, quad(a, b, c, d), { repeat: [span, depth], cast, shade: .86, floor: y, crown: y + rise });
  f.geometry('frame', quad(b, a, d, c).translate(0, -.042, 0), { repeat: [span, depth], shade: .76 });
  f.box('wood', [(left + right) / 2, y - .021, depth], [span, .148, .072], { shade: .85 });
  if (width > 2.6 && depth > .71) {
    f.kit.block(f.at(0, y + rise * .49 - .032, depth * .49), [width, Math.max(.16, rise * .77), depth],
      f.yaw, { tag: 'street_awning' });
  }
  f.pipe('frame', a, b, .046, .046, { sides: 5 });
  const ribs = Math.ceil(span / .24);
  const ribTint = key === 'blueTin' ? new THREE.Color().setScalar(.59) : white;
  for (let i = 0; i <= ribs; i++) {
    const px = left + span * i / ribs;
    f.instPipe(key, [px, y + .025, depth], [px, y + rise + .025, -.07], .022, 5, ribTint);
  }
  for (const edge of [left * .97 + right * .03, right * .97 + left * .03]) {
    f.instPipe('rust', [edge, y - .65, .015], [edge, y - .055, depth * .92], .031, 6);
  }
}

export function ringRoof(f, y, r, endRadius, rise, key, random, options = {}) {
  const segments = options.segments ?? 64;
  const n = 6;
  const vertices = [], uvs = [], index = [];
  const radius = t => THREE.MathUtils.lerp(r, endRadius, t);
  const profile = t => y + rise * (1 - (1 - t) ** 1.55);
  for (let j = 0; j <= n; j++) {
    const t = j / n;
    for (let i = 0; i <= segments; i++) {
      const a = i / segments * Math.PI * 2, rr = radius(t);
      vertices.push(Math.sin(a) * rr, profile(t), Math.cos(a) * rr);
      uvs.push(i / segments, t);
      if (i < segments && j < n) {
        const e = j * (segments + 1) + i;
        index.push(e, e + 1, e + segments + 1, e + 1, e + segments + 2, e + segments + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  f.geometry(key, g, { repeat: [2 * Math.PI * r, Math.hypot(r - endRadius, rise)],
    cast: options.cast ?? true, floor: y - 1, crown: y + rise, offset: [random(), random()] });
  f.upright('frame', [0, y - .055, 0], r + .025, .12, { sides: segments, open: true, shade: .76 });
  const seams = options.seams ?? Math.round(segments * .82);
  if (options.detail !== false) {
    for (let i = 0; i < seams; i++) {
      const a = i / seams * Math.PI * 2;
      const shade = paletteShade(random, .65, 1.07);
      for (let j = 0; j < 3; j++) {
        const t0 = j / 3, t1 = (j + 1) / 3;
        const point = t => [Math.sin(a) * radius(t), profile(t) + .045, Math.cos(a) * radius(t)];
        f.instPipe(key, point(t0), point(t1), options.seamRadius ?? .026, 5, shade);
      }
      if (!(i % 2)) {
        f.instPipe('frame', [Math.sin(a) * (r - .29), y - .19, Math.cos(a) * (r - .29)],
          [Math.sin(a) * (r + .08), y - .08, Math.cos(a) * (r + .08)], .052, 5, shade);
      }
    }
  }
}

export function ringRail(f, y, r, height, color = 'rail', count = 24, floor = true) {
  const angle = i => i / count * Math.PI * 2;
  const p = (i, h) => [Math.sin(angle(i)) * r, h, Math.cos(angle(i)) * r];
  for (let i = 0; i < count; i++) {
    f.instPipe(color, p(i, y), p(i, y + height), .029, 5);
    f.instPipe(color, p(i, y + height), p(i + 1, y + height), .027, 5);
    f.instPipe(color, p(i, y + height * .54), p(i + 1, y + height * .54), .021, 5);
    if (floor) f.instBox('iron', p(i, y + .04), [.09, .08, .09], 0);
  }
}

export function crate(f, x, y, z, w, h, d, yaw = 0) {
  const c = new Facade(f.kit, ...f.at(x, y, z), f.yaw + yaw);
  c.box('woodLight', [0, h / 2, 0], [w, h, d], { cast: true, shade: .91 });
  for (const sign of [-1, 1]) {
    for (let i = 0; i <= 3; i++) {
      c.instBox('wood', [0, h * (.10 + .26 * i), sign * (d / 2 + .015)], [w + .025, .045, .045]);
    }
    c.instBox('frame', [sign * w * .43, h / 2, d / 2 + .033], [.063, h, .044]);
  }
}

export function drainagePipe(f, x, fromY, toY, z, key = 'rust') {
  f.pipe(key, [x, fromY, z], [x, toY + .09, z], .051, .051, { sides: 9, cast: true });
  f.pipe(key, [x, toY + .09, z], [x, toY + .02, z + .18], .052, .052, { sides: 9 });
  for (let y = toY + .6; y < fromY; y += 1.38) {
    f.upright('rail', [x, y, z], .067, .092, { sides: 8 });
  }
}

export function ticketHut(f, w = 1.95, h = 2.44, kind = 'will') {
  const d = .92;
  const random = rng(kind === 'will' ? 87 : 129);
  for (const x of [-w / 2, w / 2]) {
    for (const z of [-d / 2, d / 2]) {
      f.box('stone', [x, .10, z], [.30, .20, .29], { cast: true });
      f.box('wood', [x, h * .49, z], [.16, h * .98, .16], { cast: true });
    }
    f.box('wood', [x, h * .80, 0], [.13, .14, d + .25]);
  }
  f.box('wood', [0, h * .67, -.18], [w + .02, h * .60, .20], { cast: true, floor: 0 });
  f.plate('woodLight', [0, h * .67, -.071], [w - .25, h * .54], {
    floor: h * .29, crown: h, receive: [54, 57],
  });
  if (kind === 'will') {
    f.plate('paper', [0, h * .68, -.06], [.53, 1.19], { shade: .83 });
    f.decal('will', [0, h * .68, -.043], [.45, 1.08]);
  } else {
    f.plate('paper', [0, 1.88, -.059], [w * .85, .39]);
    f.decal('notice', [0, 1.88, -.047], [w * .79, .36]);
    for (const x of [-.47, .05, .55]) {
      f.plate('paper', [x, 1.30, -.057], [.39, .48], { shade: .76 + .28 * random() });
      f.decal('poster', [x, 1.30, -.049], [.36, .44]);
    }
  }
  hipRoof(f, w + .50, d + .58, h, .38, 'tile', random, { tile: true });
  f.kit.block(f.at(0, h / 2, 0), [w + .17, h, d + .20], f.yaw);
}

export function handrail(f, x1, x2, z, y = 0) {
  const count = Math.max(2, Math.round((x2 - x1) / 1.8));
  for (let i = 0; i <= count; i++) {
    const x = THREE.MathUtils.lerp(x1, x2, i / count);
    f.box('stone', [x, y + .39, z], [.30, .78, .34], { cast: true, floor: y });
    f.box('stone', [x, y + .805, z], [.39, .12, .46], { shade: .91 });
  }
  f.box('mortar', [(x1 + x2) / 2, y + .41, z], [x2 - x1, .14, .20], { cast: true });
  f.box('stone', [(x1 + x2) / 2, y + .662, z], [x2 - x1, .17, .22], { cast: true });
}

export function breezeblock(f, x1, x2, z, y, h = .74) {
  const width = x2 - x1;
  f.box('mortar', [(x1 + x2) * .5, y + h / 2, z], [width, h, .21], { floor: y, cast: true });
  const columns = Math.ceil(width / .29);
  const dx = width / columns;
  for (let i = 0; i <= columns; i++) {
    f.instBox('stone', [x1 + i * dx, y + h + .165, z], [.08, .33, .22]);
    if (i < columns) {
      const x = x1 + (i + .5) * dx;
      f.instPipe('mortar', [x - dx / 2, y + h + .04, z], [x + dx / 2, y + h + .29, z], .035, 4);
      f.instPipe('mortar', [x - dx / 2, y + h + .29, z], [x + dx / 2, y + h + .04, z], .035, 4);
    }
  }
  f.box('stone', [(x1 + x2) * .5, y + h + .34, z], [width + .12, .087, .28], { cast: true });
}

export function fabric(width, height, phase = 0) {
  const g = new THREE.PlaneGeometry(width, height, 14, 12);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), t = clamp(.5 - y / height, 0, 1);
    const v = .022 * Math.sin(x * 32 + phase) * t + .026 * Math.sin(x * 12 + y + phase) * t;
    p.setXYZ(i, x + .019 * t * Math.cos(x * 6 + phase), y + .031 * t * Math.cos(x * 13), v);
  }
  g.computeVertexNormals();
  return g;
}

export function lantern(f, p, radius, height, kind, inscribed = false) {
  const [x, y, z] = p;
  const points = [];
  for (let j = 0; j <= 24; j++) {
    const t = j / 24;
    points.push(new THREE.Vector2(radius * (.64 + .36 * Math.sin(Math.PI * t)) * (1 + .040 * Math.cos(Math.PI * 24 * t)),
      (t - .5) * height));
  }
  const g = new THREE.LatheGeometry(points, 22);
  g.translate(x, y, z);
  f.geometry(kind === 'ramen' ? 'lantern' : 'streetlamp', g, { repeat: [.85, 1.04] });
  for (const sign of [-1, 1]) {
    f.upright('rail', [x, y + sign * (height * .5 + .019), z], radius * .69, .044, { sides: 18 });
  }
  if (inscribed) {
    const ink = new THREE.LatheGeometry(points.slice(2, -2).map(p => new THREE.Vector2(p.x + .004, p.y)),
      18, -.56, 1.25);
    const mesh = f.kit.mesh('sign_ramen_lantern', ink);
    mesh.position.set(...f.at(x, y, z));
    mesh.rotation.y = f.yaw + .82;
  }
  f.instPipe('wire', [x, y + height * .5, z], [x, y + height * .5 + .36, z], .013, 5);
  if (kind !== 'academy') f.kit.lamps.push({ position: f.at(x, y, z + .14), kind });
}

export function billboard(f, x, y, z, w, h, name, key = 'woodLight') {
  f.box(key, [x, y, z], [w, h, .085], { cast: true, floor: y - h / 2, shade: .85 });
  f.decal(name, [x, y, z + .046], [w * .86, h * .89]);
  for (const s of [-1, 1]) f.instBox('frame', [x, y + s * h / 2, z + .007], [w + .05, .038, .10]);
}
