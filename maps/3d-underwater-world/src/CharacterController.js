import {
  CapsuleGeometry, CircleGeometry, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial,
  Quaternion, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { CharacterAnimator } from './CharacterAnimator.js';
import stage5 from './config/stage5.json';

const { damp, lerp } = MathUtils;
const facing = new Vector3(0, 0, 1);
const vertical = new Vector3(0, 1, 0);
const gravity = 9.8;
const jumpSpeed = 3.04;
const flightTime = 2 * jumpSpeed / gravity;

export function angleDifference(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function capsuleMascot() {
  const group = new Group();
  group.name = 'ROAM_CAPSULE';
  const pearl = new MeshStandardMaterial({ color: '#fff1cb', roughness: 0.58 });
  const teal = new MeshStandardMaterial({ color: '#69c9bd', roughness: 0.5 });
  const dark = new MeshStandardMaterial({ color: '#284150', roughness: 0.53 });
  const orange = new MeshStandardMaterial({ color: '#eea64d', roughness: 0.6 });
  const ball = new SphereGeometry(1, 18, 13);
  const ellipsoid = (material, position, scale, parent = group) => {
    const mesh = new Mesh(ball, material);
    mesh.position.fromArray(position);
    mesh.scale.fromArray(scale);
    parent.add(mesh);
    return mesh;
  };
  const body = new Mesh(new CapsuleGeometry(0.235, 0.55, 9, 17), teal);
  body.position.y = 0.84;
  group.add(body);
  ellipsoid(pearl, [0, 1.04, 0.181], [0.192, 0.158, 0.094]);
  for (const side of [-1, 1]) {
    ellipsoid(dark, [side * 0.074, 1.058, 0.265], [0.023, 0.038, 0.016]);
    ellipsoid(pearl, [side * 0.074 + 0.006, 1.07, 0.277], [0.007, 0.010, 0.005]);
  }
  ellipsoid(orange, [0, 0.66, -0.216], [0.166, 0.228, 0.077]);
  ellipsoid(orange, [0, 0.70, 0.216], [0.099, 0.056, 0.023]);
  const feet = [];
  const arms = [];
  for (const side of [-1, 1]) {
    const arm = ellipsoid(teal, [side * 0.233, 0.65, 0], [0.068, 0.127, 0.068]);
    arm.rotation.z = side * 0.22;
    arms.push(arm);
    feet.push(ellipsoid(dark, [side * 0.105, 0.155, 0.04], [0.079, 0.155, 0.104]));
  }
  return { group, feet, arms };
}

function contactShadow() {
  const mesh = new Mesh(new CircleGeometry(0.48, 24), new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { strength: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform float strength;
      varying vec2 vUv;
      void main() {
        float falloff = 1. - smoothstep(0.12, 0.5, length(vUv - 0.5));
        gl_FragColor = vec4(0.06, 0.10, 0.13, strength * falloff * falloff);
      }
    `,
  }));
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.renderOrder = 1;
  return mesh;
}

function soleProbes(frame, anchor, height) {
  anchor.updateMatrixWorld(true);
  const fromWorld = new Matrix4().copy(anchor.matrixWorld).invert();
  const transform = new Matrix4();
  const point = new Vector3();
  const probes = [];
  frame.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    transform.multiplyMatrices(fromWorld, mesh.matrixWorld);
    const indices = [];
    const count = mesh.geometry.getAttribute('position').count;
    for (let index = 0; index < count; index++) {
      mesh.getVertexPosition(index, point).applyMatrix4(transform).sub(frame.position);
      if (point.y <= height * 0.089) indices.push(index);
    }
    if (indices.length) probes.push({ mesh, indices });
  });
  return probes;
}

export class CharacterController {
  constructor(stage, scene, world) {
    this.world = world;
    this.root = stage.getObjectByName('SPAWN_PLAYER');
    this.anchor = stage.getObjectByName('ANCHOR_PLAYER');
    this.radius = this.root.userData.playerRadius;
    this.height = this.root.userData.playerHeight;
    this.position = this.root.getWorldPosition(new Vector3());
    this.velocity = new Vector3();
    this.beforeMove = new Vector3();
    this.worldForward = facing.clone().applyQuaternion(this.root.getWorldQuaternion(new Quaternion()));
    this.yaw = Math.atan2(this.worldForward.x, this.worldForward.z);
    this.yVelocity = 0;
    this.grounded = true;
    this.speed = 0;
    this.stride = 0;
    this.cadence = 0;
    this.time = 0;
    this.jumpBuffer = 0;
    this.jump = null;
    this.mode = 'idle';
    this.parentPosition = new Vector3();
    this.targetRotation = new Quaternion();
    this.parentRotation = new Quaternion();
    this.previousYaw = this.yaw;
    this.solePoint = new Vector3();
    this.soles = [];
    this.shadowDirty = false;
    this.originalFallback = stage.getObjectByName('FALLBACK_PLAYER');
    this.originalFallback.visible = false;
    this.mascot = capsuleMascot();
    this.visualScale = this.height / 1.35;
    this.anchor.add(this.mascot.group);
    this.shadow = contactShadow();
    scene.add(this.shadow);
    this.animator = new CharacterAnimator();
  }

  setExternal(asset, spec) {
    this.mascot.group.visible = !asset;
    this.animator.bind(asset, spec);
    this.externalFrame = asset?.frame;
    this.modelHeightOffset = this.externalFrame?.position.y ?? 0;
    this.soles = this.externalFrame && this.animator.pace(false) ? soleProbes(this.externalFrame, this.anchor, this.height) : [];
    asset?.frame.traverse((object) => {
      if (object.isMesh) object.castShadow = true;
      if (object.isSkinnedMesh) object.frustumCulled = false;
    });
    this.shadowDirty = true;
  }

  get castsAnimatedShadow() {
    return !!this.externalFrame && this.anchor.visible;
  }

  advanceJump(dt) {
    if (!this.jump) return;
    this.jump.time += dt;
    if (this.jump.name === 'windup' && this.jump.time >= this.animator.windup) {
      this.jump = { name: 'air', time: 0 };
      this.yVelocity = jumpSpeed;
      this.grounded = false;
    } else if (this.jump.name === 'land' && this.jump.time >= this.animator.recovery) {
      this.jump = null;
    }
  }

  update(dt, input, cameraYaw) {
    this.time += dt;
    this.jumpBuffer = input.jump ? 0.14 : Math.max(0, this.jumpBuffer - dt);
    const magnitude = Math.hypot(input.x, input.z);
    if (this.jumpBuffer > 0 && this.grounded && this.jump?.name !== 'windup') {
      this.jumpBuffer = 0;
      this.jump = { name: 'windup', time: 0 };
    }
    const planting = (this.jump?.name === 'windup' && this.animator.windup > 0)
      || (this.jump?.name === 'land' && this.jump.time < this.animator.recovery * 0.5);
    const run = input.run || (!magnitude && this.mode === 'run');
    const rate = planting ? 32 : magnitude ? 17 : 20;
    const desiredPace = (this.animator.pace(run) ?? (run ? 4.25 : 2.35)) * stage5.movementScale;
    const pace = planting ? 0 : desiredPace / Math.max(1, magnitude);
    const sin = Math.sin(cameraYaw);
    const cos = Math.cos(cameraYaw);
    const vx = (input.z * sin - input.x * cos) * pace;
    const vz = (input.z * cos + input.x * sin) * pace;
    this.velocity.x = damp(this.velocity.x, vx, rate, dt);
    this.velocity.z = damp(this.velocity.z, vz, rate, dt);
    this.beforeMove.copy(this.position);
    const slices = Math.max(1, Math.ceil(dt * 90));
    const interval = dt / slices;
    for (let index = 0; index < slices; index++) {
      this.advanceJump(interval);
      this.world.moveOnFloor(this.position, this.velocity.x * interval, this.velocity.z * interval,
        this.radius, this.height, this.grounded);
      if (!this.grounded) this.moveVertically(interval);
    }
    const traveled = Math.hypot(this.position.x - this.beforeMove.x, this.position.z - this.beforeMove.z);
    this.speed = damp(this.speed, traveled / Math.max(dt, 0.00001), 18, dt);
    if (magnitude > 0.01 && !planting) {
      const heading = this.soles.length && traveled > 0.001
        ? Math.atan2(this.position.x - this.beforeMove.x, this.position.z - this.beforeMove.z) : Math.atan2(vx, vz);
      this.yaw += angleDifference(this.yaw, heading) * (1 - Math.exp(-(this.soles.length ? 20 : 13) * dt));
    }
    this.updateVisual(dt, traveled, run);
  }

  moveVertically(dt) {
    const before = this.position.y;
    this.position.y += (this.yVelocity - 0.5 * gravity * dt) * dt;
    this.yVelocity -= gravity * dt;
    const floor = this.world.floorAt(this.position.x, this.position.z, before + 0.06);
    if (floor !== null && this.yVelocity <= 0 && this.position.y <= floor) {
      this.position.y = floor;
      this.yVelocity = 0;
      this.grounded = true;
      this.jump = this.animator.recovery ? { name: 'land', time: 0 } : null;
    } else if (this.world.capsuleContact(this.position, this.radius, this.height)) {
      this.position.y = before;
      if (this.yVelocity > 0) this.yVelocity = 0;
    }
  }

  alignSoles() {
    if (!this.anchor.visible || !this.soles.length) return;
    const frame = this.externalFrame;
    frame.position.y = this.modelHeightOffset;
    this.root.updateWorldMatrix(true, false);
    this.anchor.updateMatrixWorld(true);
    let lowest = Infinity;
    for (const { mesh, indices } of this.soles) {
      for (const index of indices) {
        mesh.getVertexPosition(index, this.solePoint).applyMatrix4(mesh.matrixWorld);
        lowest = Math.min(lowest, this.solePoint.y);
      }
    }
    const alongY = this.anchor.matrixWorld.elements[5];
    const clearance = lowest - this.position.y - this.modelHeightOffset * alongY;
    const desired = this.mode === 'run' ? MathUtils.clamp(clearance, 0.001, 0.037 * this.visualScale) : 0.001;
    frame.position.y += (desired - clearance) / alongY;
  }

  updateVisual(dt, traveled, run) {
    this.mode = this.jump || !this.grounded ? 'jump' : this.speed > 0.11 ? (run ? 'run' : 'walk') : 'idle';
    const turn = angleDifference(this.previousYaw, this.yaw) / Math.max(dt, 0.0001);
    this.previousYaw = this.yaw;
    const amount = MathUtils.clamp(this.speed / 3.8, 0, 1);
    const tilt = this.soles.length ? 0.04 : 0.14;
    this.anchor.rotation.x = damp(this.anchor.rotation.x, this.soles.length ? 0 : -0.17 * amount, 12, dt);
    this.anchor.rotation.z = damp(this.anchor.rotation.z, -MathUtils.clamp(turn * 0.022, -tilt, tilt) * amount, 12, dt);
    this.targetRotation.setFromAxisAngle(vertical, this.yaw);
    this.root.parent.getWorldQuaternion(this.parentRotation).invert();
    this.root.quaternion.multiplyQuaternions(this.parentRotation, this.targetRotation);
    this.root.position.copy(this.root.parent.worldToLocal(this.parentPosition.copy(this.position)));

    this.stride = damp(this.stride, this.grounded ? Math.min(1, this.speed / 1.65) : 0, 12, dt);
    this.cadence += dt * (2.2 + this.speed * 2.5);
    const step = Math.sin(this.cadence) * this.stride;
    const breathe = Math.sin(this.time * 2.5) * 0.014 * (1 - this.stride);
    const bounce = Math.abs(Math.sin(this.cadence)) * 0.04 * this.stride;
    this.mascot.group.position.y = (breathe + bounce) * this.visualScale;
    this.mascot.group.scale.set(1 - bounce * 0.41, 1 + bounce * 0.65, 1 - bounce * 0.41).multiplyScalar(this.visualScale);
    this.mascot.feet.forEach((foot, index) => {
      const stride = step * (index ? -1 : 1);
      foot.position.z = 0.04 + stride * 0.14;
      foot.position.y = lerp(0.155 + Math.max(0, stride) * 0.09, 0.215, this.grounded ? 0 : 1);
      foot.rotation.x = stride * 0.45;
      this.mascot.arms[index].position.z = -stride * 0.07;
      this.mascot.arms[index].rotation.x = stride * 0.4 - (this.grounded ? 0 : 0.4);
    });
    this.animator.update(dt, this.mode, traveled, this.jump, flightTime);
    this.alignSoles();

    const floor = this.world.floorAt(this.position.x, this.position.z, this.position.y + 0.07) ?? 0;
    const elevation = this.position.y - floor;
    this.shadow.position.set(this.position.x, floor + 0.028, this.position.z);
    this.shadow.scale.setScalar(this.visualScale * (1 + elevation * 0.6));
    this.shadow.material.uniforms.strength.value = (this.externalFrame ? 0.23 : 0.32) * Math.exp(-6 * elevation);
  }

  setVisible(visible) {
    if (this.externalFrame && this.anchor.visible !== visible) this.shadowDirty = true;
    this.anchor.visible = visible;
    this.shadow.visible = visible;
  }
}
