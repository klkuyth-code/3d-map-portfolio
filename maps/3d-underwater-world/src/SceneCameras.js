import { Euler, MathUtils, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { angleDifference } from './CharacterController.js';
import stage5 from './config/stage5.json';

const { clamp, damp } = MathUtils;
const roamViews = new Set(['follow', 'first']);
const shoulderAngles = [-1.0, 1.0, -1.78, 1.78];

export class SceneCameras {
  constructor(canvas, views, world, player, onView) {
    this.canvas = canvas;
    this.views = views;
    this.world = world;
    this.player = player;
    this.onView = onView;
    this.perspective = new PerspectiveCamera(60, 1, 0.025, stage5.seabedRadius + 170);
    this.ortho = new OrthographicCamera(-1, 1, 1, -1, 0.04, stage5.seabedRadius + 170);
    this.focus = new Vector3();
    this.desired = new Vector3();
    this.direction = new Vector3();
    this.orbitOffset = new Vector3();
    this.tunnelOrigin = new Euler(0, 0, 0, 'YXZ');
    this.goalYaw = this.yaw = player.yaw - 0.42;
    this.goalPitch = this.pitch = -0.15;
    this.goalDistance = this.distance = 2.42 * stage5.characterScale;
    this.clearDistance = this.distance;
    this.shoulder = this.shoulderGoal = 0;
    this.registerGaze();
  }

  get roaming() {
    return roamViews.has(this.view);
  }

  setView(name) {
    this.view = name;
    this.canvas.dataset.view = name;
    this.drag = null;
    this.controls?.dispose();
    this.controls = null;
    const config = this.views[name];
    this.camera = config.height ? this.ortho : this.perspective;
    this.camera.zoom = 1;
    if (config.height) this.camera.near = 0.04;
    this.camera.up.set(0, 1, 0);
    this.player.setVisible(name !== 'first');
    if (this.roaming) {
      this.pitch = this.goalPitch = name === 'first' ? 0 : -0.29;
      this.yaw = this.goalYaw;
      this.clearDistance = 0;
      this.shoulder = this.shoulderGoal = 0;
      this.update(1);
    } else {
      this.camera.position.fromArray(config.position);
      this.camera.lookAt(this.focus.fromArray(config.target));
      if (name === 'tunnel') {
        this.tunnelOrigin.setFromQuaternion(this.camera.quaternion, 'YXZ');
        this.camera.rotation.copy(this.tunnelOrigin);
        this.tunnelPitch = this.tunnelOrigin.x;
        this.tunnelYaw = this.tunnelOrigin.y;
      } else {
        this.controls = new OrbitControls(this.camera, this.canvas);
        this.controls.target.copy(this.focus);
        this.controls.enableDamping = true;
        this.controls.enableRotate = name === 'overview';
        this.controls.enablePan = name === 'plan';
        this.controls.minTargetRadius = 0;
        this.controls.maxTargetRadius = 34;
        this.controls.cursor.copy(this.focus);
        this.controls.minZoom = 0.55;
        this.controls.maxZoom = 2.7;
        if (name === 'overview') this.controls.maxPolarAngle = Math.PI * stage5.orbitPolarLimit;
        this.controls.update();
      }
    }
    this.resize();
    this.onView(name, config);
  }

  resize() {
    if (!this.camera) return;
    const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    const config = import.meta.env.DEV && this.view === 'inspection' ? this.inspection : this.views[this.view];
    if (config.height) {
      const half = config.height * Math.max(1, 1.43 / aspect) / 2;
      this.camera.left = -half * aspect;
      this.camera.right = half * aspect;
      this.camera.top = half;
      this.camera.bottom = -half;
      this.updateOrthoFrustum();
    } else {
      this.camera.fov = config.fov + Math.max(0, 1 - aspect) * 9;
      this.camera.aspect = aspect;
    }
    this.camera.updateProjectionMatrix();
  }

  registerGaze() {
    this.canvas.addEventListener('pointerdown', (event) => {
      if ((this.view !== 'tunnel' && !this.roaming) || event.button !== 0 || this.drag) return;
      this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (this.drag?.id !== event.pointerId) return;
      const dx = event.clientX - this.drag.x;
      const dy = event.clientY - this.drag.y;
      this.drag.x = event.clientX;
      this.drag.y = event.clientY;
      if (this.view === 'tunnel') {
        this.tunnelYaw = clamp(this.tunnelYaw - dx * 0.005,
          this.tunnelOrigin.y - 1.44, this.tunnelOrigin.y + 1.44);
        this.tunnelPitch = clamp(this.tunnelPitch - dy * 0.004,
          this.tunnelOrigin.x - 0.35, this.tunnelOrigin.x + 0.35);
      } else if (this.roaming) {
        this.goalYaw -= dx * 0.0055;
        const [low, high] = this.view === 'first' ? [-1.24, 1.24] : [-1.17, 0.59];
        this.goalPitch = clamp(this.goalPitch - dy * 0.0048, low, high);
      }
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.canvas.addEventListener(event, (e) => {
        if (this.drag?.id === e.pointerId) this.drag = null;
      });
    }
    this.canvas.addEventListener('wheel', (event) => {
      if (this.view !== 'follow') return;
      event.preventDefault();
      this.goalDistance = clamp(this.goalDistance * Math.exp(event.deltaY * 0.0015),
        1.35 * stage5.characterScale, 6.35 * stage5.characterScale);
    }, { passive: false });
  }

  update(dt) {
    if (import.meta.env.DEV && this.view === 'inspection') return;
    if (this.view === 'tunnel') {
      this.camera.rotation.y = damp(this.camera.rotation.y, this.tunnelYaw, 18, dt);
      this.camera.rotation.x = damp(this.camera.rotation.x, this.tunnelPitch, 18, dt);
    } else if (this.roaming) {
      this.updateRoaming(dt);
    } else {
      this.controls.update(dt);
      if (this.view === 'overview' && this.camera.position.y < stage5.orbitFloor) {
        this.camera.position.y = stage5.orbitFloor;
        this.camera.lookAt(this.controls.target);
      }
      this.updateOrthoFrustum();
    }
  }

  updateOrthoFrustum() {
    const { camera, controls } = this;
    const vertical = Math.max(0.01, this.orbitOffset.subVectors(camera.position, controls?.target ?? this.focus).normalize().y);
    const minZoom = Math.max(0.55, Math.hypot(camera.right, camera.top / vertical) / (stage5.seabedRadius * 0.50));
    if (controls) {
      controls.minZoom = minZoom;
      controls.maxZoom = Math.max(2.7, minZoom);
    }
    const zoom = controls ? clamp(camera.zoom, minZoom, controls.maxZoom) : camera.zoom;
    // At shallow angles the bottom of an orthographic near plane can slice into the dunes.
    const bottomY = camera.position.y - camera.top / zoom * Math.sqrt(Math.max(0, 1 - vertical * vertical));
    const near = Math.min(0.04, (bottomY - 9.6) / vertical);
    if (Math.abs(near - camera.near) < 0.0005 && zoom === camera.zoom) return;
    camera.near = near;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }

  updateRoaming(dt) {
    this.yaw += angleDifference(this.yaw, this.goalYaw) * (1 - Math.exp(-18 * dt));
    this.pitch = damp(this.pitch, this.goalPitch, 18, dt);
    this.distance = damp(this.distance, this.goalDistance, 12, dt);
    this.direction.set(Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    this.focus.copy(this.player.position);
    if (this.view === 'first') {
      this.focus.y += this.player.height * 0.87 + Math.sin(this.player.cadence) * 0.009 * this.player.stride;
      this.camera.position.copy(this.focus);
      this.camera.lookAt(this.desired.copy(this.focus).add(this.direction));
      return;
    }

    this.focus.y += this.player.height * 0.77;
    const clearance = this.followClearance(dt);
    this.clearDistance = clearance < this.clearDistance ? clearance : damp(this.clearDistance, clearance, 13, dt);
    this.camera.position.copy(this.focus).lerp(this.desired,
      clamp(this.clearDistance / this.focus.distanceTo(this.desired), 0, 1));
    this.camera.lookAt(this.focus);
  }

  aimFollow(offset) {
    const yaw = this.yaw + offset;
    const radius = Math.cos(this.pitch) * this.distance;
    this.desired.set(this.focus.x - Math.sin(yaw) * radius,
      Math.max(this.player.position.y + 0.22, this.focus.y - Math.sin(this.pitch) * this.distance),
      this.focus.z - Math.cos(yaw) * radius);
    return this.world.cameraClearance(this.focus, this.desired, 0.135);
  }

  followClearance(dt) {
    const center = this.aimFollow(0);
    if (center >= (this.shoulderGoal ? 1.00 : 0.64)) {
      this.shoulderGoal = 0;
    } else {
      let available = this.shoulderGoal ? this.aimFollow(this.shoulderGoal) + 0.19 : center + 0.10;
      for (const angle of shoulderAngles) {
        const clearance = this.aimFollow(angle) - 0.09 * Math.abs(angle);
        if (clearance <= available) continue;
        this.shoulderGoal = angle;
        available = clearance;
      }
    }
    this.shoulder = damp(this.shoulder, this.shoulderGoal, 15, dt);
    const clearance = this.aimFollow(this.shoulder);
    if (clearance >= 0.38 || !this.shoulderGoal) return clearance;
    if (this.aimFollow(this.shoulderGoal) > 0.53) {
      this.shoulder = this.shoulderGoal;
      this.clearDistance = Math.max(this.clearDistance, 0.50);
    }
    return this.aimFollow(this.shoulder);
  }
}

export function inspectSceneCamera(cameras, position, target, { fov = 53, height } = {}) {
  cameras.controls?.dispose();
  cameras.controls = null;
  cameras.drag = null;
  cameras.view = 'inspection';
  cameras.canvas.dataset.view = cameras.view;
  cameras.inspection = { fov, height };
  cameras.camera = height ? cameras.ortho : cameras.perspective;
  cameras.camera.up.set(0, 1, 0);
  cameras.camera.near = height ? 0.04 : 0.025;
  cameras.camera.zoom = 1;
  cameras.camera.position.fromArray(position);
  cameras.focus.fromArray(target);
  cameras.camera.lookAt(cameras.focus);
  cameras.player.setVisible(true);
  cameras.resize();
}
