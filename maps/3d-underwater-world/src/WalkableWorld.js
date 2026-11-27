import { Box3, BufferGeometry, DoubleSide, Line3, Matrix4, Ray, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';

function positionGeometry(source) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', source.getAttribute('position').clone());
  if (source.index) geometry.setIndex(source.index.clone());
  return source.index ? geometry : geometry.setIndex(
    Array.from({ length: geometry.getAttribute('position').count }, (_, index) => index),
  );
}

function worldTree(meshes) {
  const parts = meshes.map((mesh) => positionGeometry(mesh.geometry).applyMatrix4(mesh.matrixWorld));
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return new MeshBVH(merged);
}

const down = new Vector3(0, -1, 0);
const up = new Vector3(0, 1, 0);
const cameraOffsets = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];

export class WalkableWorld {
  constructor(root) {
    root.updateMatrixWorld(true);
    const floors = [];
    const barriers = [];
    const canopies = [];
    this.doors = [];
    root.traverse((object) => {
      if (!object.isMesh) return;
      const name = object.userData.name ?? object.parent?.userData.name ?? object.name;
      if (/stitched canvas panels|rounded awning scallop/i.test(name)) canopies.push(object);
      switch (object.userData.colliderKind) {
        case 'walkable':
          floors.push(object);
          break;
        case 'barrier':
          barriers.push(object);
          break;
        case 'door':
          this.doors.push({
            object,
            tree: new MeshBVH(positionGeometry(object.geometry)),
            inverse: new Matrix4(),
            bounds: new Box3(),
          });
          break;
      }
    });
    this.floorTree = worldTree(floors);
    this.barrierTree = worldTree(barriers);
    this.canopyTree = canopies.length ? worldTree(canopies) : null;
    this.segment = new Line3();
    this.localSegment = new Line3();
    this.localBounds = new Box3();
    this.worldBounds = new Box3();
    this.onTriangle = new Vector3();
    this.onSegment = new Vector3();
    this.normal = new Vector3();
    this.push = new Vector3();
    this.ray = new Ray();
    this.localRay = new Ray();
    this.candidate = new Vector3();
    this.cameraDirection = new Vector3();
    this.cameraRight = new Vector3();
    this.cameraUp = new Vector3();
    this.syncDoors();
  }

  syncDoors() {
    for (const door of this.doors) {
      door.object.updateWorldMatrix(true, false);
      door.inverse.copy(door.object.matrixWorld).invert();
      door.scale = door.object.matrixWorld.getMaxScaleOnAxis();
      door.tree.getBoundingBox(door.bounds).applyMatrix4(door.object.matrixWorld);
    }
  }

  floorAt(x, z, ceiling = 0.28, depth = 3) {
    this.ray.origin.set(x, ceiling, z);
    this.ray.direction.copy(down);
    const floor = this.floorTree.raycastFirst(this.ray, DoubleSide, 0, depth);
    return floor?.point.y ?? null;
  }

  capsuleContact(foot, radius, height, onlyDoor) {
    this.segment.start.copy(foot).addScaledVector(up, radius);
    this.segment.end.copy(foot).addScaledVector(up, height - radius);
    this.worldBounds.setFromPoints([this.segment.start, this.segment.end]).expandByScalar(radius);
    let deepest = 0.00005;
    const cast = (tree, segment, bounds, matrix, scale = 1) => {
      tree.shapecast({
        intersectsBounds: (box) => box.intersectsBox(bounds),
        intersectsTriangle: (triangle) => {
          const distance = triangle.closestPointToSegment(segment, this.onTriangle, this.onSegment);
          const depth = radius - distance * scale;
          if (depth <= deepest) return false;
          if (distance > 0.00001) {
            this.normal.subVectors(this.onSegment, this.onTriangle).multiplyScalar(1 / distance);
          } else {
            triangle.getNormal(this.normal);
            if (this.normal.dot(segment.start) < this.normal.dot(triangle.a)) this.normal.negate();
          }
          if (matrix) this.normal.transformDirection(matrix);
          this.push.copy(this.normal);
          deepest = depth;
          return false;
        },
      });
    };
    if (!onlyDoor) cast(this.barrierTree, this.segment, this.worldBounds);
    for (const door of this.doors) {
      if (onlyDoor && onlyDoor !== door.object.parent) continue;
      if (!door.bounds.intersectsBox(this.worldBounds)) continue;
      this.localSegment.copy(this.segment);
      this.localSegment.start.applyMatrix4(door.inverse);
      this.localSegment.end.applyMatrix4(door.inverse);
      this.localBounds.copy(this.worldBounds).applyMatrix4(door.inverse);
      cast(door.tree, this.localSegment, this.localBounds, door.object.matrixWorld, door.scale);
    }
    return deepest > 0.00005 ? deepest : 0;
  }

  moveOnFloor(foot, dx, dz, radius, height, grounded) {
    const length = Math.hypot(dx, dz);
    if (length < 0.00001) return;
    const pieces = Math.ceil(length / (radius * 0.32));
    const stepX = dx / pieces;
    const stepZ = dz / pieces;
    for (let step = 0; step < pieces; step++) {
      if (this.tryStep(foot, stepX, stepZ, radius, height, grounded)) continue;
      if (Math.abs(stepX) > 0.0001) this.tryStep(foot, stepX, 0, radius, height, grounded);
      if (Math.abs(stepZ) > 0.0001) this.tryStep(foot, 0, stepZ, radius, height, grounded);
    }
  }

  tryStep(foot, dx, dz, radius, height, grounded) {
    this.candidate.set(foot.x + dx, foot.y, foot.z + dz);
    const reach = Math.hypot(dx, dz) + 0.012;
    for (let attempt = 0; attempt < 4; attempt++) {
      const floor = this.floorAt(this.candidate.x, this.candidate.z, foot.y + 0.24);
      if (floor === null || floor > foot.y + 0.23) return false;
      this.candidate.y = grounded ? floor : Math.max(foot.y, floor);
      const contact = this.capsuleContact(this.candidate, radius, height);
      if (!contact) {
        foot.copy(this.candidate);
        return true;
      }
      const horizontal = this.push.x ** 2 + this.push.z ** 2;
      if (horizontal < 0.12) return false;
      const correction = (contact + 0.00035) / horizontal;
      this.candidate.x += this.push.x * correction;
      this.candidate.z += this.push.z * correction;
      if (Math.hypot(this.candidate.x - foot.x, this.candidate.z - foot.z) > reach) return false;
    }
    return false;
  }

  cameraClearance(focus, desired, padding = 0.18) {
    const direction = this.cameraDirection.subVectors(desired, focus);
    const length = direction.length();
    direction.multiplyScalar(1 / Math.max(length, 0.001));
    this.cameraRight.crossVectors(direction, up).normalize().multiplyScalar(padding);
    this.cameraUp.crossVectors(this.cameraRight, direction);
    let clearance = length;
    for (const [x, y] of cameraOffsets) {
      this.ray.origin.copy(focus).addScaledVector(this.cameraRight, x).addScaledVector(this.cameraUp, y);
      this.ray.direction.copy(direction);
      clearance = Math.min(clearance, this.cameraRay(this.ray, clearance));
    }
    return Math.max(0.12, clearance);
  }

  cameraRay(ray, distance) {
    const hit = this.barrierTree.raycastFirst(ray, DoubleSide, 0.035, distance);
    let nearest = hit ? Math.max(0.09, hit.distance - 0.17) : distance;
    const canopy = this.canopyTree?.raycastFirst(ray, DoubleSide, 0.035, nearest);
    if (canopy) nearest = Math.min(nearest, Math.max(0.09, canopy.distance - 0.21));
    for (const door of this.doors) {
      if (!ray.intersectsBox(door.bounds)) continue;
      const hitDoor = door.tree.raycastFirst(this.localRay.copy(ray).applyMatrix4(door.inverse), DoubleSide,
        0.035 / door.scale, nearest / door.scale);
      if (hitDoor) nearest = Math.min(nearest, Math.max(0.09, hitDoor.distance * door.scale - 0.17));
    }
    return nearest;
  }
}
