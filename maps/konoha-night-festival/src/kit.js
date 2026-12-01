import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DISTRICT, getLandY } from './blueprint.js';

const Y = new THREE.Vector3(0, 1, 0);
const temp = new THREE.Object3D();
const neutral = new THREE.Color(0xffffff);
const boxUnit = new THREE.BoxGeometry(1, 1, 1);
const ballUnit = new THREE.IcosahedronGeometry(1, 0);
const rodUnits = new Map();
export const LIGHTMAP_SIZE = 3072;

function attachAttributes(geometry, shade, floor, crown) {
  const p = geometry.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const weather = new Float32Array(p.count * 2);
  const color = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    if (typeof shade === 'function') {
      shade(p.getX(i), p.getY(i), p.getZ(i), color);
    } else if (typeof shade === 'number' && shade <= 2) {
      color.copy(neutral).multiplyScalar(shade);
    } else color.set(shade ?? 0xffffff);
    color.toArray(colors, i * 3);
    weather[i * 2] = floor == null ? 4 : p.getY(i) - floor;
    weather[i * 2 + 1] = crown == null ? 4 : crown - p.getY(i);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('weather', new THREE.BufferAttribute(weather, 2));
}

function resizeUV(geometry, factor, offset = [0, 0]) {
  const uv = geometry.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * factor[0] + offset[0], uv.getY(i) * factor[1] + offset[1]);
  }
}

function compact(geometry) {
  const n = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const key of Object.keys(n.attributes)) {
    if (!['position', 'normal', 'uv', 'uv1', 'color', 'weather'].includes(key)) n.deleteAttribute(key);
  }
  n.clearGroups();
  return n;
}

export function pipeBetween(a, b, r, rt = r, sides = 8) {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b);
  const dir = q.clone().sub(p);
  const geometry = new THREE.CylinderGeometry(rt, r, dir.length(), sides);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, dir.normalize()));
  geometry.translate(...p.add(q).multiplyScalar(.5).toArray());
  return geometry;
}

function rodUnit(sides) {
  if (!rodUnits.has(sides)) rodUnits.set(sides, new THREE.CylinderGeometry(1, 1, 1, sides, 1, true));
  return rodUnits.get(sides);
}

export class Kit {
  constructor(scene, materialLibrary, { collectBake = false } = {}) {
    this.scene = scene;
    this.materialLibrary = materialLibrary;
    this.collectBake = collectBake;
    this.parts = [];
    this.casts = [];
    this.receivers = [];
    this.instances = new Map();
    this.named = new Map();
    this.blocks = [];
    this.screens = new Map();
    this.lamps = [];
    this.steamSources = [];
    this.lots = [];
  }

  add(key, geometry, opts = {}) {
    const units = this.materialLibrary.tile(key);
    if (opts.repeat) resizeUV(geometry, [opts.repeat[0] / units, opts.repeat[1] / units], opts.offset);
    attachAttributes(geometry, opts.shade, opts.floor, opts.crown);
    const record = { key, geometry, name: opts.name, receive: opts.receive, cast: opts.cast };
    if (opts.receive) this.receivers.push(record);
    if (this.collectBake && opts.cast && !opts.receive) this.casts.push(record);
    if (!opts.onlyCast) this.parts.push(record);
    return geometry;
  }

  mesh(key, geometry, opts = {}) {
    const mesh = new THREE.Mesh(geometry, this.materialLibrary.material(key, false, false, false));
    mesh.receiveShadow = true;
    if (opts.name) mesh.name = opts.name;
    if (opts.shade) mesh.material = mesh.material.clone(), mesh.material.color.multiplyScalar(opts.shade);
    if (opts.group) opts.group.add(mesh);
    else this.scene.add(mesh);
    return mesh;
  }

  box(key, p, size, yaw = 0, opts = {}) {
    const [w, h, d] = size;
    const g = new THREE.BoxGeometry(w, h, d, 1, Math.min(16, Math.ceil(h / 1.2)), 1);
    const tile = this.materialLibrary.tile(key);
    const uv = g.attributes.uv, normal = g.attributes.normal;
    const off = opts.offset ?? [0, 0];
    for (let i = 0; i < uv.count; i++) {
      const vertical = Math.abs(normal.getY(i)) < .1;
      const u = normal.getX(i) !== 0 ? d : w;
      const v = vertical ? h : d;
      uv.setXY(i, uv.getX(i) * u / tile + off[0], uv.getY(i) * v / tile + off[1]);
    }
    g.rotateY(yaw);
    g.translate(...p);
    this.add(key, g, opts);
    if (opts.solid) this.block(p, size, yaw, { roof: opts.roof, tag: opts.name, noCamera: opts.noCamera });
    return g;
  }

  plate(key, p, size, yaw = 0, opts = {}) {
    const [w, h] = size;
    const g = new THREE.PlaneGeometry(w, h, 1, Math.min(16, Math.ceil(h / .8)));
    g.rotateY(yaw);
    g.translate(...p);
    return this.add(key, g, { ...opts, repeat: opts.fullMap ? null : size });
  }

  upright(key, p, radius, height, opts = {}) {
    const g = new THREE.CylinderGeometry(opts.top ?? radius, radius, height, opts.sides ?? 32,
      Math.min(18, Math.ceil(height / .65)), opts.open ?? false);
    if (opts.receive && !opts.open) throw new Error('Use a separate cap for lightmapped cylinders');
    g.rotateY(opts.yaw ?? 0);
    g.translate(...p);
    this.add(key, g, { ...opts, repeat: [Math.PI * 2 * radius, height] });
    if (opts.open && (opts.solid || opts.cap)) {
      for (const direction of [-1, 1]) {
        const capRadius = direction === 1 ? opts.top ?? radius : radius;
        const cap = new THREE.CircleGeometry(capRadius, opts.sides ?? 32);
        cap.rotateX(-direction * Math.PI / 2);
        cap.translate(p[0], p[1] + direction * height / 2, p[2]);
        this.add(key, cap, { cast: opts.cast ?? true, repeat: [capRadius * 2, capRadius * 2], shade: .90 });
      }
    }
    if (opts.solid) this.block(p, [radius * 2, height, radius * 2], 0, { cylinder: true, tag: opts.name, noCamera: opts.noCamera });
    return g;
  }

  pipe(key, a, b, r, rt = r, opts = {}) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    return this.add(key, pipeBetween(a, b, r, rt, opts.sides ?? 8),
      { ...opts, repeat: [Math.PI * 2 * r, len] });
  }

  decal(key, p, size, yaw = 0, group = null) {
    const mesh = this.mesh('sign_' + key, new THREE.PlaneGeometry(...size), { group });
    mesh.position.set(...p);
    mesh.rotation.y = yaw;
    return mesh;
  }

  name(name, object) {
    object.name = name;
    this.named.set(name, object);
    return object;
  }

  block(p, size, yaw = 0, opts = {}) {
    const [x, y, z] = p;
    const [w, h, d] = size;
    this.blocks.push({ x, y, z, w, h, d, yaw, c: Math.cos(yaw), s: Math.sin(yaw), ...opts });
  }

  stamp(key, pattern, geo, p, scale, rotation, color = neutral, opts = {}) {
    const cx = Math.floor(p[0] / (opts.cell ?? 105)), cz = Math.floor(p[2] / (opts.cell ?? 105));
    const cast = Boolean(opts.cast);
    const id = key + '|' + pattern + '|' + cx + '|' + cz + '|' + cast;
    if (!this.instances.has(id)) {
      this.instances.set(id, { key, geometry: geo, cast, matrices: [], colors: [], bakeIndices: [] });
    }
    const batch = this.instances.get(id);
    temp.position.set(...p);
    temp.scale.set(...scale);
    if (rotation?.isQuaternion) temp.quaternion.copy(rotation);
    else temp.rotation.set(...(rotation ?? [0, 0, 0]), 'YXZ');
    temp.updateMatrix();
    if (this.collectBake && cast) batch.bakeIndices.push(batch.matrices.length);
    batch.matrices.push(temp.matrix.clone());
    batch.colors.push(color.isColor ? color.clone() : new THREE.Color(color));
  }

  instBox(key, p, size, yaw, shade = neutral, opts) {
    this.stamp(key, 'box', boxUnit, p, size, [0, yaw, 0], shade, opts);
  }

  instRock(key, p, size, rotation, shade, opts) {
    this.stamp(key, 'fragment', ballUnit, p, size, rotation, shade, opts);
  }

  instPipe(key, a, b, radius, sides = 6, color = neutral, opts) {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b);
    const direction = q.clone().sub(p);
    const len = direction.length();
    const orientation = new THREE.Quaternion().setFromUnitVectors(Y, direction.normalize());
    this.stamp(key, 'rod' + sides, rodUnit(sides), p.add(q).multiplyScalar(.5).toArray(),
      [radius, len, radius], orientation, color, opts);
  }

  marker(name, coordinates, values) {
    const group = new THREE.Group();
    group.position.set(...coordinates);
    if (values) group.userData = values;
    this.scene.add(this.name(name, group));
    return group;
  }

  finish() {
    const layout = this.receivers.map(r => {
      const [width, height, explicitUV] = r.receive;
      return { r, w: width + 12, h: height + 12, explicitUV };
    }).sort((a, b) => b.h - a.h);
    let x = 0, y = 0, row = 0;
    for (const { r, w, h, explicitUV } of layout) {
      if (x + w > LIGHTMAP_SIZE) { x = 0; y += row; row = 0; }
      if (y + h > LIGHTMAP_SIZE) throw new Error('Lightmap atlas exceeded by ' + r.name);
      const g = r.geometry;
      const local = explicitUV ?? g.attributes.uv;
      const ranges = new THREE.Box2();
      const point = new THREE.Vector2();
      for (let i = 0; i < local.count; i++) ranges.expandByPoint(point.set(local.getX(i), local.getY(i)));
      const size = ranges.getSize(point);
      const atlas = new Float32Array(local.count * 2);
      for (let i = 0; i < local.count; i++) {
        const u = (local.getX(i) - ranges.min.x) / Math.max(1e-9, size.x);
        const v = (local.getY(i) - ranges.min.y) / Math.max(1e-9, size.y);
        atlas[i * 2] = (x + 6 + (w - 12) * u) / LIGHTMAP_SIZE;
        atlas[i * 2 + 1] = (y + 6 + (h - 12) * v) / LIGHTMAP_SIZE;
      }
      g.setAttribute('uv1', new THREE.BufferAttribute(atlas, 2));
      x += w;
      row = Math.max(row, h);
    }

    const batches = new Map();
    for (const part of this.parts) {
      const baked = Boolean(part.receive);
      part.geometry.computeBoundingBox();
      const center = part.geometry.boundingBox.getCenter(new THREE.Vector3());
      const cx = part.key === "forest" ? Math.floor(center.x / 90) : 0;
      const cz = Math.floor((center.z + 13) / (part.key === "forest" ? 96 : 85));
      const id = part.key + '|' + baked + '|' + cx + '|' + cz;
      if (!batches.has(id)) batches.set(id, { part, baked, cast: false, geos: [] });
      const batch = batches.get(id);
      batch.cast ||= Boolean(part.cast) && part.key !== 'forest' && part.key !== 'soil';
      batch.geos.push(compact(part.geometry));
    }
    for (const { part, baked, cast, geos } of batches.values()) {
      const geometry = geos.length === 1 ? geos[0] : mergeGeometries(geos);
      if (!geometry) throw new Error('Incompatible mesh batch: ' + part.key);
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, this.materialLibrary.material(part.key, baked));
      mesh.name = part.key + (baked ? ' · Cycles' : '');
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }

    for (const batch of this.instances.values()) {
      const mat = this.materialLibrary.material(batch.key, false, true);
      const mesh = new THREE.InstancedMesh(batch.geometry, mat, batch.matrices.length);
      mesh.name = batch.key + ' · instances';
      mesh.castShadow = batch.cast;
      mesh.receiveShadow = !mat.isShaderMaterial;
      batch.matrices.forEach((matrix, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, batch.colors[i]);
      });
      mesh.computeBoundingSphere();
      this.scene.add(mesh);
    }
    return this;
  }
}

export class Facade {
  constructor(kit, x, y, z, yaw) {
    this.kit = kit;
    this.origin = [x, y, z];
    this.yaw = yaw;
    this.c = Math.cos(yaw);
    this.s = Math.sin(yaw);
  }

  at(x, y, z) {
    const [bx, by, bz] = this.origin;
    return [bx + x * this.c + z * this.s, by + y, bz - x * this.s + z * this.c];
  }

  base(opts) {
    return { ...opts,
      floor: opts.floor == null ? undefined : this.origin[1] + opts.floor,
      crown: opts.crown == null ? undefined : this.origin[1] + opts.crown,
    };
  }

  box(key, p, size, opts = {}) {
    return this.kit.box(key, this.at(...p), size, this.yaw + (opts.yaw ?? 0), this.base(opts));
  }

  plate(key, p, size, opts = {}) {
    return this.kit.plate(key, this.at(...p), size, this.yaw + (opts.yaw ?? 0), this.base(opts));
  }

  decal(key, p, size, yaw = 0) {
    return this.kit.decal(key, this.at(...p), size, this.yaw + yaw);
  }

  upright(key, p, r, h, opts = {}) {
    return this.kit.upright(key, this.at(...p), r, h, this.base({ ...opts, yaw: this.yaw + (opts.yaw ?? 0) }));
  }

  pipe(key, a, b, r, rt = r, opts = {}) {
    return this.kit.pipe(key, this.at(...a), this.at(...b), r, rt, this.base(opts));
  }

  instPipe(key, a, b, r, sides, color, opts) {
    this.kit.instPipe(key, this.at(...a), this.at(...b), r, sides, color, opts);
  }

  instBox(key, p, size, yaw = 0, shade, opts) {
    this.kit.instBox(key, this.at(...p), size, this.yaw + yaw, shade, opts);
  }

  geometry(key, geometry, opts = {}) {
    geometry.rotateY(this.yaw).translate(...this.origin);
    return this.kit.add(key, geometry, this.base(opts));
  }
}

export function groundMinimum(x, z) {
  return Math.max(DISTRICT.orbitFloor, getLandY(x, z) + .30);
}
