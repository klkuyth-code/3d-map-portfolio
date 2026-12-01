import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CAMERAS, DISTRICT, GATE, HERO, INTERACTIONS, RAMEN, getLandY, smooth } from './blueprint.js';
import { groundMinimum } from './kit.js';
import { makeCollisions } from './collision.js';
import { makeOpening } from './opening.js';

const GRAVITY = 17.2;
const TAU = Math.PI * 2;
const WALK_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space',
  'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']);

export function makeControls(canvas, camera, kit, hero, ui, video) {
  const collision = makeCollisions(kit.blocks);
  const opening = makeOpening();
  const { root } = hero;
  const keys = new Set();
  const pointer = { id: null, x: 0, y: 0 };
  const orbit = new OrbitControls(camera, canvas);
  orbit.enabled = false;
  orbit.enableDamping = true;
  orbit.dampingFactor = .085;
  orbit.enablePan = false;
  orbit.minDistance = 3.4;
  orbit.maxDistance = 181;
  orbit.minPolarAngle = .045;
  orbit.maxPolarAngle = DISTRICT.orbitPolar;
  orbit.zoomSpeed = .74;

  let mode = 'orbit', yaw = 0, pitch = .27, distance = 4.45;
  let vy = 0, floor = 0, jumps = 0, grounded = true, speed = 0;
  let openingTime = 0, openingGroundGap = Infinity, openingBlocked = null;
  let flight = null, currentSpot = null, selected = 'ichiraku', noticeTime = 0;
  let cameraLength = null, qaRunView = 0;
  const aim = new THREE.Vector3();
  const focus = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const motion = new THREE.Vector3();
  const movement = new THREE.Vector3();
  const previous = new THREE.Vector3();
  const walkAim = new THREE.Vector3();
  const spring = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const focusTemp = new THREE.Vector3();

  function locationLabel() {
    if (mode !== 'walk') return CAMERAS.find(shot => shot.id === selected)?.title ?? '夏夜祭典';
    const { x, z } = root.position;
    if (z > GATE.z + 2) return '木叶大门';
    if (Math.abs(z - RAMEN.z) < 5.2 && x > .4) return '一乐夜祭';
    if (x < -6.25 && z > -22 && z < -8.0) return '夜樱秋千';
    return z < -30.5 ? '火影广场' : '祭典老街';
  }

  function syncUI() {
    const walking = mode === 'walk';
    const label = locationLabel();
    if (ui.place.textContent !== label) ui.place.textContent = label;
    const prompt = ui.prompt;
    let spot = null;
    if (walking) {
      spot = INTERACTIONS.find(({ x, z, radius }) => Math.hypot(root.position.x - x, root.position.z - z) <= radius) ?? null;
    }
    if (spot?.id !== currentSpot?.id) {
      noticeTime = 0;
      currentSpot = spot;
      if (spot) {
        const key = document.createElement('kbd');
        key.textContent = 'E';
        prompt.replaceChildren(key, ' 破次元壁 · 真人电影');
      }
    }
    const hidden = !spot || video.active();
    if (prompt.hidden !== hidden) prompt.hidden = hidden;
  }

  function showNotice(message) {
    ui.prompt.textContent = message;
    noticeTime = 2.45;
  }

  function setMode(next) {
    mode = next;
    orbit.enabled = false;
    keys.clear();
    pointer.id = null;
    motion.set(0, 0, 0);
    speed = 0;
    flight = null;
    qaRunView = 0;
    ui.update(next, selected);
    syncUI();
  }

  function aimOrbit() {
    const look = camera.getWorldDirection(direction);
    const range = THREE.MathUtils.clamp(camera.position.distanceTo(aim), 5.3, 164);
    const horizontal = Math.hypot(look.x, look.z);
    const low = Math.cos(orbit.maxPolarAngle);
    if (look.y > -low && horizontal > .0001) {
      const side = Math.sqrt(1 - low * low);
      look.set(look.x * side / horizontal, -low, look.z * side / horizontal);
    }
    orbit.target.copy(camera.position).addScaledVector(look, range);
    orbit.cursor.copy(orbit.target);
    orbit.enabled = true;
    orbit.update();
    aim.copy(orbit.target);
  }

  function placeHero(x, z, heading) {
    const p = root.position;
    floor = getLandY(x, z);
    p.set(x, floor, z);
    root.rotation.y = heading;
    root.visible = true;
    vy = 0;
    speed = 0;
    jumps = 0;
    grounded = true;
    motion.set(0, 0, 0);
    cameraLength = null;
    hero.updateContact(floor);
  }

  function heroAtRamen(cameraPosition = CAMERAS[0].pos) {
    const [x, , z] = kit.ramenPose.hero;
    placeHero(x, z, Math.atan2(cameraPosition[0] - x, cameraPosition[2] - z));
  }

  function startOpening() {
    selected = 'ichiraku';
    heroAtRamen();
    openingTime = 0;
    openingGroundGap = Infinity;
    openingBlocked = null;
    setMode('opening');
    opening.apply(camera, 0, aim);
  }

  function endOpening(engage = false) {
    selected = openingTime >= 17 ? 'panorama' : selected;
    setMode('orbit');
    if (engage) aimOrbit();
  }

  function shotFlight(shot) {
    focusTemp.copy(camera.position);
    const oldAim = aim.clone();
    selected = shot.id;
    if (mode === 'walk') root.rotation.y = Math.atan2(root.position.x - .3, 1);
    if (shot.hero) heroAtRamen(shot.pos);
    setMode('orbit');
    const end = new THREE.Vector3(...shot.pos);
    const length = end.distanceTo(camera.position);
    flight = {
      from: focusTemp.clone(), to: end, lookFrom: oldAim, lookTo: new THREE.Vector3(...shot.target),
      fovFrom: camera.fov, fovTo: shot.fov, arc: camera.position.y > 24 || end.y > 24
        ? Math.min(24, length * .20) : Math.min(20, length * .45),
      time: 0, duration: THREE.MathUtils.clamp(.70 + length * .0088, .87, 1.72),
    };
    syncUI();
  }

  function setWalk(animate = true) {
    const from = camera.position.clone(), lookFrom = aim.clone(), fovFrom = camera.fov;
    setMode('walk');
    yaw = root.rotation.y - Math.PI;
    pitch = .255;
    distance = 4.45;
    cameraLength = null;
    if (animate) {
      flight = { from, lookFrom, fovFrom, time: 0, duration: from.distanceTo(root.position) > 24 ? 1.52 : .88 };
    } else {
      camera.fov = 55;
      camera.updateProjectionMatrix();
    }
    canvas.focus({ preventScroll: true });
  }

  function toggleMode() {
    if (video.active()) return;
    if (mode === 'walk') shotFlight(CAMERAS.find(shot => shot.id === 'panorama'));
    else setWalk();
  }

  function jump() {
    if (grounded) {
      jumps = 1;
      vy = 4.9;
      grounded = false;
    } else if (jumps < 2) {
      jumps = 2;
      vy = 4.5;
    }
  }

  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { code } = event;
    if (code === 'KeyH' && !event.repeat) { ui.toggleHidden(); return; }
    if (video.active()) {
      if (code === 'Escape') video.close();
      return;
    }
    if (code === 'KeyR' && !event.repeat) { startOpening(); return; }
    if (code === 'KeyM' && !event.repeat) { toggleMode(); return; }
    if (code === 'Escape' && mode === 'opening') { endOpening(true); return; }
    if (mode !== 'walk' || (!WALK_KEYS.has(code) && code !== 'KeyE') ||
        (code === 'Space' && event.target?.matches?.('button:focus'))) return;
    event.preventDefault();
    if (code === 'KeyE') {
      if (!event.repeat && currentSpot) {
        keys.clear();
        video.play(currentSpot, showNotice);
      }
      return;
    }
    keys.add(code);
    if (!event.repeat && code === 'Space') jump();
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur', () => { keys.clear(); pointer.id = null; });
  canvas.addEventListener('pointerdown', event => {
    if (video.active() || event.button !== 0) return;
    if (mode === 'opening') endOpening(true);
    if (mode === 'orbit' && !orbit.enabled) {
      flight = null;
      aimOrbit();
    }
    if (mode !== 'walk') return;
    pointer.id = event.pointerId;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    canvas.setPointerCapture(pointer.id);
    canvas.focus({ preventScroll: true });
  }, { capture: true });
  canvas.addEventListener('pointermove', event => {
    if (mode !== 'walk' || video.active() || pointer.id !== event.pointerId) return;
    yaw -= (event.clientX - pointer.x) * .006;
    pitch = THREE.MathUtils.clamp(pitch + (event.clientY - pointer.y) * .00495, -.32, .86);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, () => { pointer.id = null; });
  }
  canvas.addEventListener('wheel', event => {
    if (video.active()) return;
    if (mode === 'opening') endOpening(true);
    if (mode === 'orbit' && !orbit.enabled) {
      flight = null;
      aimOrbit();
    }
    if (mode !== 'walk') return;
    event.preventDefault();
    distance = THREE.MathUtils.clamp(distance + event.deltaY * .006, 2.05, 7.1);
  }, { passive: false, capture: true });

  function step(dt) {
    const turn = Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'));
    yaw += turn * dt * 1.9;
    const f = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
    const r = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    movement.set(-Math.sin(yaw) * f + Math.cos(yaw) * r, 0, -Math.cos(yaw) * f - Math.sin(yaw) * r);
    if (movement.lengthSq()) movement.normalize().multiplyScalar(run ? HERO.run : HERO.walk);
    motion.lerp(movement, 1 - Math.exp(-dt * (grounded ? 14 : 6.8)));
    const p = root.position;
    previous.copy(p);
    collision.movePlayer(p, motion.x * dt, motion.z * dt);
    floor = collision.standHeight(p.x, p.z, p.y + (grounded ? .245 : .04));
    if (grounded && floor < p.y - .19) { grounded = false; jumps = 1; }
    if (grounded) p.y = floor;
    else {
      const old = p.y;
      vy -= GRAVITY * dt;
      p.y += vy * dt;
      floor = collision.standHeight(p.x, p.z, old + .11);
      if (vy <= 0 && p.y <= floor) { p.y = floor; vy = 0; grounded = true; jumps = 0; }
    }
    speed = Math.hypot(p.x - previous.x, p.z - previous.z) / Math.max(1e-6, dt);
    if (speed > .08) {
      const heading = Math.atan2(p.x - previous.x, p.z - previous.z);
      const delta = THREE.MathUtils.euclideanModulo(heading - root.rotation.y + Math.PI, TAU) - Math.PI;
      root.rotation.y += delta * (1 - Math.exp(-dt * 13));
    }
  }

  function follow(dt) {
    const p = root.position;
    focus.set(p.x, p.y + 1.27, p.z);
    const flat = Math.cos(pitch) * distance;
    desired.set(p.x + Math.sin(yaw) * flat, focus.y + Math.sin(pitch) * distance, p.z + Math.cos(yaw) * flat);
    spring.copy(collision.clearCamera(focus, desired));
    const free = spring.distanceTo(focus);
    cameraLength = cameraLength === null || free < cameraLength ? free
      : THREE.MathUtils.lerp(cameraLength, free, 1 - Math.exp(-dt * 8.6));
    desired.copy(focus).addScaledVector(direction.copy(spring).sub(focus).normalize(), cameraLength);
    desired.copy(collision.clearCamera(focus, desired));
    walkAim.set(p.x - Math.sin(yaw) * .66, p.y + 1.42 + Math.sin(pitch) * .42, p.z - Math.cos(yaw) * .66);
  }

  function animateFlight(dt, to, lookTo, fovTo) {
    const f = flight;
    f.time += dt;
    const t = Math.min(1, f.time / f.duration);
    const progress = smooth(t);
    camera.position.copy(f.from).lerp(to, progress);
    const length = f.from.distanceTo(to);
    camera.position.y += Math.sin(Math.PI * progress) ** 2 * (f.arc ?? Math.min(26, length * .30));
    camera.position.y = Math.max(camera.position.y, groundMinimum(camera.position.x, camera.position.z));
    aim.copy(f.lookFrom).lerp(lookTo, progress);
    camera.fov = THREE.MathUtils.lerp(f.fovFrom, fovTo, progress);
    camera.updateProjectionMatrix();
    camera.lookAt(aim);
    if (t === 1) flight = null;
  }

  function tick(dt, elapsed) {
    if (mode === 'qa') {
      hero.updateContact(floor);
      return;
    }
    if (mode === 'opening') {
      openingTime = Math.min(opening.duration, openingTime + elapsed);
      opening.apply(camera, openingTime, aim);
      const { x, y, z } = camera.position;
      openingGroundGap = Math.min(openingGroundGap, y - getLandY(x, z));
      openingBlocked ??= collision.cameraBlockAt(camera.position, .16)?.tag ?? null;
      hero.updateContact(floor);
      if (openingTime === opening.duration) endOpening(true);
      return;
    }
    if (mode === 'orbit') {
      if (flight) animateFlight(dt, flight.to, flight.lookTo, flight.fovTo);
      else if (orbit.enabled) {
        orbit.update();
        camera.position.y = Math.max(groundMinimum(camera.position.x, camera.position.z), camera.position.y);
        aim.copy(orbit.target);
        camera.lookAt(aim);
      }
      hero.updateContact(floor);
      return;
    }
    if (video.active()) {
      speed = 0;
      syncUI();
      return;
    }
    if (noticeTime > 0) {
      noticeTime -= dt;
      if (noticeTime <= 0) currentSpot = null;
    }
    const segments = Math.max(1, Math.ceil(dt / .013));
    for (let i = 0; i < segments; i++) step(dt / segments);
    hero.updateContact(floor);
    follow(dt);
    if (qaRunView) {
      direction.set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y));
      focusTemp.set(direction.z, 0, -direction.x);
      camera.position.copy(root.position).addScaledVector(direction, 3.06).addScaledVector(focusTemp, qaRunView);
      camera.position.y += 1.40;
      aim.copy(root.position).y += .91;
      camera.fov = 34;
      camera.updateProjectionMatrix();
      camera.lookAt(aim);
    } else if (flight) animateFlight(dt, desired, walkAim, 55);
    else {
      camera.position.copy(desired);
      aim.copy(walkAim);
      camera.lookAt(aim);
    }
    syncUI();
  }

  function qaCamera(shot) {
    setMode('qa');
    root.visible = Boolean(shot.hero);
    if (shot.hero) heroAtRamen(shot.pos);
    camera.position.fromArray(shot.pos);
    aim.fromArray(shot.target);
    camera.fov = shot.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(aim);
  }

  function teleport(x, z, heading = 0) {
    if (![x, z, heading].every(Number.isFinite)) throw new TypeError('Expected finite position and heading');
    placeHero(x, z, heading + Math.PI);
    setWalk(false);
  }

  return {
    tick, startOpening, toggleMode, shotFlight, qaCamera, teleport,
    enableRunView: value => { qaRunView = value === true ? 1.33 : Number(value); },
    state: () => ({
      mode, selected, hero: root.position.toArray(), camera: camera.position.toArray(), target: aim.toArray(),
      heroHeading: root.rotation.y, jumps, grounded, floor, speed, near: currentSpot?.id ?? null,
      flight: Boolean(flight), cameraLength, orbitEnabled: orbit.enabled,
      orbitPolar: orbit.getPolarAngle(), orbitMaxPolar: orbit.maxPolarAngle,
      opening: { time: openingTime, duration: opening.duration, minGroundClearance: openingGroundGap, blocker: openingBlocked },
    }),
  };
}
