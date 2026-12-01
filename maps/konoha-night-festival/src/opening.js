import * as THREE from 'three';
import { CAMERAS, getLandY, smooth, streetCenter } from './blueprint.js';

const DURATION = 20;
const close = CAMERAS.find(shot => shot.id === 'ichiraku');
const panorama = CAMERAS.find(shot => shot.id === 'panorama');
const start = new THREE.Vector3(...close.pos);
const last = new THREE.Vector3(...panorama.pos);
const closeLook = new THREE.Vector3(...close.target);
const highLook = new THREE.Vector3(...panorama.target);
const streetLook = new THREE.Vector3(.45, 13.5, -32);
const valleyLook = new THREE.Vector3(1, 18.6, -43);
const exitZ = 51.7;
const exitX = streetCenter(exitZ) * .62;
const exit = new THREE.Vector3(exitX, 2.82, exitZ);

export function makeOpening() {
  return {
    duration: DURATION,
    apply(camera, seconds, aim) {
      if (seconds <= 5) {
        const push = smooth(seconds / 5);
        camera.position.copy(start).addScaledVector(new THREE.Vector3(.12, -.045, -.49), push);
        aim.copy(closeLook);
      } else if (seconds <= 13) {
        const t = smooth((seconds - 5) / 8);
        const z = THREE.MathUtils.lerp(start.z - .49, exitZ, t);
        const lead = 1 - smooth((z - 21) / 7);
        const x = (start.x + .12) * lead + streetCenter(z) * .62 * (1 - lead);
        const y = getLandY(x, z) + (start.y - .045 - getLandY(start.x + .12, start.z - .49)) * (1 - t) + 2.82 * t;
        camera.position.set(x, y, z);
        aim.copy(closeLook).lerp(streetLook, smooth((t - .13) / .76));
      } else {
        const t = (seconds - 13) / 7;
        const travel = smooth(t);
        camera.position.copy(exit).lerp(last, travel);
        aim.copy(streetLook).lerp(valleyLook, smooth(t * 2.25)).lerp(highLook, smooth((t - .21) / .79));
      }
      camera.fov = THREE.MathUtils.lerp(close.fov, panorama.fov, smooth((seconds - 12.8) / 7.2));
      camera.updateProjectionMatrix();
      camera.lookAt(aim);
    },
  };
}
