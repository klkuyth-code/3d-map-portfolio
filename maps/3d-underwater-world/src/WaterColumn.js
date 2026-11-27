import {
  AdditiveBlending, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute,
  Matrix4, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector3,
} from 'three';
import { scale as townScale } from './StageFiveLayout.js';
import stage5 from './config/stage5.json';

const fogVertex = `
  varying vec3 vWorld;
  varying vec2 vUv;
  #include <fog_pars_vertex>
  void main() {
    vUv = uv;
    vWorld = (modelMatrix * vec4(position, 1.)).xyz;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

function lightShafts(scene, time) {
  const origins = [
    [-36.5, 62, -26, 24.5, 0.25], [-28.5, 59, 15, 23.8, 0.24],
    [8.5, 62, -26.5, 21.5, 0.26], [-51, 58, 42, 23.2, 0.20],
    [10.4, 53, 23, 25.2, 0.18],
  ];
  const geometry = new PlaneGeometry(1, 1);
  const basis = new Matrix4();
  const eye = new Vector3();
  const across = new Vector3();
  const forward = new Vector3();
  const sun = scene.children.find((object) => object.isDirectionalLight);
  const heading = sun.target.position.clone().sub(sun.position).normalize();
  const shafts = origins.map(([x, y, z, width, strength], index) => {
    const top = new Vector3(x, y, z);
    const direction = heading.clone();
    direction.x += (index - 2) * 0.019;
    direction.z -= (index - 2) * 0.013;
    direction.normalize();
    const length = (y + 4) / -direction.y;
    const material = new ShaderMaterial({
      side: DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
      transparent: true,
      blending: AdditiveBlending,
      fog: true,
      vertexShader: fogVertex,
      uniforms: {
        time, strength: { value: strength * 0.69 }, phase: { value: index * 1.29 },
        fogDensity: { value: 0.013 }, fogColor: { value: new Color() },
      },
      fragmentShader: `
        varying vec2 vUv;
        varying vec3 vWorld;
        uniform float time;
        uniform float strength;
        uniform float phase;
        #include <fog_pars_fragment>
        void main() {
          float distanceDown = clamp(1. - vUv.y, 0., 1.);
          float drift = 0.052 * sin(time * 0.21 + phase) * distanceDown;
          float spread = mix(0.211, 0.47, pow(distanceDown, 0.76));
          float x = (vUv.x - 0.5 - drift) / spread;
          float edge = exp(-2.7 * x * x) * (1. - smoothstep(0.57, 1.03, abs(x)));
          edge *= smoothstep(0., 0.15, vUv.x) * (1. - smoothstep(0.85, 1., vUv.x));
          float filaments = 0.76 + 0.17 * sin(x * 13. + time * 0.27 + phase)
            + 0.07 * sin(x * 29. - time * 0.18 + phase * 3.);
          float volume = 0.86 + 0.14 * sin(dot(vWorld.xz, vec2(0.27, -0.20)) + phase);
          float falloff = smoothstep(0.008, 0.16, distanceDown) * pow(max(0., 1. - distanceDown), 1.21);
          float breath = 0.90 + 0.10 * sin(time * 0.27 + phase);
          float fog = 1.;
          #ifdef FOG_EXP2
            fog = exp(-0.5 * fogDensity * fogDensity * vFogDepth * vFogDepth);
          #endif
          vec3 tint = mix(vec3(0.94, 0.98, 0.77), vec3(0.39, 0.85, 0.86), distanceDown);
          gl_FragColor = vec4(tint, strength * edge * filaments * volume * falloff * breath * fog);
        }
      `,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = `GOD_RAY_${index + 1}`;
    mesh.renderOrder = 7;
    mesh.scale.set(width, length, 1);
    mesh.position.copy(top).addScaledVector(direction, length * 0.5);
    scene.add(mesh);
    return { mesh, upward: direction.negate() };
  });
  return (camera) => {
    for (const { mesh, upward } of shafts) {
      if (camera.isOrthographicCamera) camera.getWorldDirection(eye).negate();
      else eye.subVectors(camera.position, mesh.position).normalize();
      across.crossVectors(upward, eye);
      if (across.lengthSq() < 0.00001) across.set(1, 0, 0);
      across.normalize();
      forward.crossVectors(across, upward).normalize();
      mesh.quaternion.setFromRotationMatrix(basis.makeBasis(across, upward, forward));
    }
  };
}

class WaterPoints {
  constructor(count, scene, tint, kind, order = 7) {
    this.count = count;
    this.position = new Float32BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
    this.size = new Float32BufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage);
    this.opacity = new Float32BufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('aSize', this.size);
    geometry.setAttribute('aOpacity', this.opacity);
    this.material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: {
        tint: { value: new Color(tint) }, viewport: { value: 800 }, kind: { value: kind },
        fogDensity: { value: 0.013 }, fogColor: { value: new Color() },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aOpacity;
        uniform float viewport;
        varying float vAlpha;
        #include <fog_pars_vertex>
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
          gl_Position = projectionMatrix * mvPosition;
          float depth = isOrthographic ? 1. : max(0.28, -mvPosition.z);
          gl_PointSize = clamp(aSize * viewport * projectionMatrix[1][1] * 0.5 / depth, 1., 34.);
          vAlpha = aOpacity;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform vec3 tint;
        uniform float kind;
        varying float vAlpha;
        #include <fog_pars_fragment>
        void main() {
          vec2 uv = gl_PointCoord * 2. - 1.;
          float r = length(uv);
          float silhouette = 1. - smoothstep(0.83, 1., r);
          float ring = silhouette * (0.11 + 0.80 * smoothstep(0.48, 0.94, r));
          float glint = exp(-32. * dot(uv - vec2(-0.31, -0.37), uv - vec2(-0.31, -0.37)));
          float drop = 1. - smoothstep(0.12, 1., r);
          float display = mix(ring + glint * 0.61, drop * drop, kind);
          float obscurity = 1.;
          #ifdef FOG_EXP2
            obscurity = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #endif
          gl_FragColor = vec4(tint * (1.1 + glint * 0.9), vAlpha * display * obscurity);
        }
      `,
    });
    this.points = new Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = order;
    scene.add(this.points);
  }

  set(index, x, y, z, size, opacity) {
    this.position.setXYZ(index, x, y, z);
    this.size.setX(index, size);
    this.opacity.setX(index, opacity);
  }

  upload() {
    this.position.needsUpdate = this.size.needsUpdate = this.opacity.needsUpdate = true;
  }
}

const random = (seed) => {
  const hash = Math.sin(seed * 74.736 + 17.13) * 9213.2771;
  return hash - Math.floor(hash);
};

export function makeWaterColumn(scene, time, seabed) {
  const aimShafts = lightShafts(scene, time);
  const bubbles = new WaterPoints(485, scene, '#d3fafa', 0);
  const fountain = new WaterPoints(72, scene, '#82e7ff', 0.94, 6);
  const scooter = new WaterPoints(38, scene, '#bcf1f7', 0.1, 6);
  const vents = [[-22.6, 14.8], [-22, -25.4], [5.7, 22.2], [23.5, 24.9],
    [31.2, 1.3], [10.1, -27.7], [-11.1, -44], [49.5, -26]];
  const seeds = Array.from({ length: bubbles.count }, (_, index) => {
    const vent = index >= 293 ? vents[(index - 293) % vents.length] : null;
    const local = index < 156;
    const angle = random(index + 11) * Math.PI * 2;
    const radius = Math.sqrt(random(index + 26)) * (vent ? 0.55 : (local ? 26 : 43) * townScale);
    const x = (vent?.[0] ?? 0) + radius * Math.cos(angle);
    const z = (vent?.[1] ?? 0) + radius * Math.sin(angle);
    const rise = vent ? 23 + random(index + 17) * 9 : 30.2;
    return {
      x, z, y: seabed.heightAt(x, z) + 0.09, rise,
      offset: random(index + 66) * rise, speed: 0.31 + 0.49 * random(index + 33),
      size: 0.028 + 0.091 * random(index + 102) ** 2, alpha: (vent ? 0.42 : 0.28) + 0.32 * random(index + 226),
    };
  });
  const nozzlePosition = new Vector3();
  const nozzleDirection = new Vector3();
  let scooterEmission = 0;

  return {
    bubbles,
    fountain,
    scooter,
    setHeight(height) {
      for (const cloud of [bubbles, fountain, scooter]) cloud.material.uniforms.viewport.value = height;
    },
    update(camera, dt, fixtures) {
      aimShafts(camera);
      const seconds = time.value;
      seeds.forEach((seed, i) => {
        const y = (seed.offset + seconds * seed.speed) % seed.rise;
        const opacity = seed.alpha * Math.min(1, y * 1.8, (seed.rise - y) * 0.59);
        bubbles.set(i, seed.x + Math.sin(seconds * 0.46 + i) * 0.19, seed.y + y,
          seed.z + Math.cos(seconds * 0.33 + i) * 0.16, seed.size, opacity);
      });
      bubbles.upload();

      fixtures.fountainNozzle(nozzlePosition, nozzleDirection);
      for (let i = 0; i < fountain.count; i++) {
        const life = (0.69 + 0.27 * random(i + 120)) * Math.sqrt(stage5.seahorseScale);
        const age = (seconds * (0.93 + 0.16 * random(i + 31)) + i * 0.023) % life;
        const speed = 0.80 + random(i + 57) * 0.37;
        const spread = random(i + 802) * 0.29 - 0.145;
        fountain.set(i,
          nozzlePosition.x + (nozzleDirection.x * speed + spread * nozzleDirection.z) * age,
          nozzlePosition.y + (1.23 + nozzleDirection.y * speed + random(i + 301) * 0.19) * age - 3.9 * age * age,
          nozzlePosition.z + (nozzleDirection.z * speed - spread * nozzleDirection.x) * age,
          0.028 + 0.040 * random(i + 914), Math.min(0.95, 2.4 * (1 - age / life)));
      }
      fountain.upload();

      scooterEmission += (Number(fixtures.scooterActive) - scooterEmission) * (1 - Math.exp(-6 * dt));
      scooter.points.visible = scooterEmission > 0.013;
      if (!scooter.points.visible) return;
      fixtures.scooterNozzle(nozzlePosition, nozzleDirection);
      for (let i = 0; i < scooter.count; i++) {
        const age = (seconds * (1.1 + random(i + 222) * 0.39) + i * 0.061) % 1.34;
        const drift = random(i + 971) - 0.5;
        scooter.set(i, nozzlePosition.x + (nozzleDirection.x * 0.55 + drift * nozzleDirection.z) * age,
          nozzlePosition.y + 0.68 * age + Math.sin(i + age * 9) * 0.06,
          nozzlePosition.z + (nozzleDirection.z * 0.55 - drift * nozzleDirection.x) * age,
          0.027 + random(i + 19) * 0.075 + 0.042 * age, scooterEmission * (0.8 - 0.44 * age));
      }
      scooter.upload();
    },
  };
}
