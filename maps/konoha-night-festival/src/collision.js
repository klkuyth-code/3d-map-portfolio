import * as THREE from 'three';
import { HERO, getLandY } from './blueprint.js';
import { groundMinimum } from './kit.js';

const PLAYER_RADIUS = .225;
const STEP = .24;
const local = (b, x, z) => [b.c * (x - b.x) - b.s * (z - b.z), b.s * (x - b.x) + b.c * (z - b.z)];

function inside(b, x, z, margin = 0) {
  const [u, v] = local(b, x, z);
  if (b.cylinder) return u ** 2 / (b.w * .5 + margin) ** 2 + v ** 2 / (b.d * .5 + margin) ** 2 < 1;
  return Math.abs(u) < b.w * .5 + margin && Math.abs(v) < b.d * .5 + margin;
}

function top(b, x, z) {
  if (!b.roof) return b.y + b.h / 2;
  const [u, v] = local(b, x, z);
  if (b.roof.shape === 'slope') {
    const zFraction = THREE.MathUtils.clamp(v / b.d + .5, 0, 1);
    return b.y + b.h / 2 + b.roof.rise * (b.roof.flip ? 1 - zFraction : zFraction);
  }
  if (b.roof.shape === 'gable') {
    return b.y + b.h / 2 + b.roof.rise * Math.max(0, 1 - Math.abs(u) / (b.w / 2));
  }
  const edge = Math.max(Math.abs(u) / (b.w / 2), Math.abs(v) / (b.d / 2));
  return b.y + b.h / 2 + b.roof.rise * Math.max(0, 1 - edge);
}

export function makeCollisions(blocks) {
  const ray = new THREE.Ray();
  const bounds = new THREE.Box3();
  const hit = new THREE.Vector3();
  const result = new THREE.Vector3();

  function standHeight(x, z, ceiling) {
    let floor = getLandY(x, z);
    for (const b of blocks) {
      if (b.cameraOnly || b.noStand || b.y + b.h / 2 > ceiling + 1 || !inside(b, x, z)) continue;
      const y = top(b, x, z);
      if (y <= ceiling && y > floor) floor = y;
    }
    return floor;
  }

  function barrier(x, y, z) {
    for (const b of blocks) {
      if (b.cameraOnly || y + HERO.height - .06 < b.y - b.h / 2 ||
          Math.abs(x - b.x) > b.w + b.d + PLAYER_RADIUS || Math.abs(z - b.z) > b.w + b.d + PLAYER_RADIUS) continue;
      if (y >= top(b, x, z) - STEP) continue;
      if (inside(b, x, z, PLAYER_RADIUS)) return b;
    }
    return null;
  }

  function validGround(x, y, z) {
    return Math.abs(x) < 30.6 && z > -63.2 && z < 69.1 && getLandY(x, z) <= y + .65;
  }

  function walkable(x, y, z) {
    return validGround(x, y, z) && !barrier(x, y, z);
  }

  function movePlayer(p, dx, dz) {
    if (dx === 0 && dz === 0) return;
    const x = p.x + dx, z = p.z + dz;
    const blocker = barrier(x, p.y, z);
    if (!blocker && validGround(x, p.y, z)) {
      p.x = x;
      p.z = z;
      return;
    }
    if (blocker?.cylinder) {
      const [u, v] = local(blocker, p.x, p.z);
      const nu = u / (blocker.w * .5 + PLAYER_RADIUS) ** 2;
      const nv = v / (blocker.d * .5 + PLAYER_RADIUS) ** 2;
      const length = Math.hypot(nu, nv);
      if (length > 1e-6) {
        const nx = (blocker.c * nu + blocker.s * nv) / length;
        const nz = (-blocker.s * nu + blocker.c * nv) / length;
        const into = Math.min(0, dx * nx + dz * nz);
        const sx = x - into * nx, sz = z - into * nz;
        if (walkable(sx, p.y, sz)) {
          p.x = sx;
          p.z = sz;
          return;
        }
      }
    }
    if (walkable(x, p.y, p.z)) p.x = x;
    if (walkable(p.x, p.y, z)) p.z = z;
  }

  function clearCamera(aim, desirable) {
    const direction = desirable.clone().sub(aim);
    const length = direction.length();
    if (length < .04) return result.copy(desirable);
    direction.divideScalar(length);
    let clear = length;
    const minDist = .46;
    for (const b of blocks) {
      if (b.noCamera || (!b.cameraOnly && Math.max(b.w, b.d) < .72)) continue;
      if (Math.abs(aim.x - b.x) > clear + b.w + b.d ||
          Math.abs(aim.z - b.z) > clear + b.w + b.d) continue;
      const [x, z] = local(b, aim.x, aim.z);
      ray.origin.set(x, aim.y - b.y, z);
      ray.direction.set(b.c * direction.x - b.s * direction.z, direction.y,
        b.s * direction.x + b.c * direction.z);
      const border = b.cameraOnly ? .33 : .21;
      const w = b.w / 2 + border, h = b.h / 2 + border, d = b.d / 2 + border;
      bounds.min.set(-w, -h, -d);
      bounds.max.set(w, h, d);
      if (bounds.containsPoint(ray.origin)) {
        const xClear = w - Math.abs(x), zClear = d - Math.abs(z);
        const towards = xClear < zClear ? x * ray.direction.x : z * ray.direction.z;
        if (towards < 0) clear = Math.min(clear, minDist);
        continue;
      }
      const point = ray.intersectBox(bounds, hit);
      if (point) clear = Math.min(clear, Math.max(minDist, point.distanceTo(ray.origin) - .13));
    }
    result.copy(aim).addScaledVector(direction, clear);
    result.y = Math.max(groundMinimum(result.x, result.z), result.y);
    return result;
  }
  function cameraBlockAt(p, margin = 0) {
    return blocks.find(b => !b.noCamera && Math.abs(p.y - b.y) < b.h / 2 + margin && inside(b, p.x, p.z, margin));
  }
  return { movePlayer, standHeight, clearCamera, cameraBlockAt };
}
