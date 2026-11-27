import {
  AnimationMixer, CatmullRomCurve3, Color, DoubleSide, Float32BufferAttribute, Group, LatheGeometry,
  MathUtils, Matrix4, Mesh, MeshStandardMaterial, ShaderMaterial, SphereGeometry, TorusGeometry,
  TubeGeometry, Vector2, Vector3,
} from 'three';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { findFeature } from './TownFixtures.js';
import { scale as townScale, scaledPoint } from './StageFiveLayout.js';

const jellies = [
  [-14, 3.8, 12.7, 1.48, '#d0adff'], [2, 6.6, 8.9, 1.39, '#d1aaff'],
  [9.7, 4.9, 5.0, 1.23, '#eabfff'], [10.8, 4.6, -1.7, 1.11, '#a5d4ff'],
  [20.3, 5.3, -1.55, 1.38, '#eab1ff'], [2.0, 5.5, -18.7, 1.31, '#b8caff'],
  [9.0, 6.6, -27.8, 1.60, '#d3a4ff'], [-3.8, 4.9, -22.3, 1.25, '#e4b8ff'],
];

const courses = [
  { count: 5, points: [[-0.7, 3.3, 10.8], [2, 3.6, 8.9], [5, 3.35, 8.75], [8.05, 3, 10.25],
    [7.3, 3.1, 13.6], [3.4, 3.2, 15.6], [-0.75, 3.4, 14.2]] },
  { count: 5, points: [[3.8, 3.8, -0.2], [5.8, 2.8, 0.75], [8.4, 2.55, 0.65], [10.8, 2.9, -0.55],
    [9.0, 3.0, -2.5], [5.1, 3.5, -1.65]] },
  { count: 4, points: [[19.1, 2.4, 4.5], [18.8, 2.9, 0], [19.1, 2.4, -4.5], [22.3, 3.3, -6.8],
    [24.5, 4.1, 1.15], [22.6, 3.1, 7.0]] },
  { count: 4, points: [[-1.5, 5.0, -21.5], [4.3, 3.4, -20.4], [6, 4.3, -23.8], [6.8, 3.8, -28.5],
    [6.5, 3.7, -34], [-1, 4.1, -31.8], [-4.5, 4, -26.6]] },
];

const giants = [
  [-27.5, 18.0, -13.8, 8.2, '#eaa2ff', 5.8],
  [30.2, 20.6, -17.8, 9.1, '#86e7f9', 6.4],
  [-43.2, 24.0, -39.4, 7.6, '#dda5ff', 6.8],
  [12.6, 26.7, -64.4, 7.0, '#84dffc', 5.6],
];

const jellyVertex = `
  uniform float time;
  uniform float phase;
  uniform float limbs;
  uniform float growth;
  varying vec3 vNormal;
  varying vec3 vEye;
  varying vec3 vLocal;
  #include <fog_pars_vertex>
  void main() {
    vec3 p = position;
    float progress = max(0., -p.y - 0.025);
    float wave = time * mix(1.66, 0.91, growth) + phase + p.y * 5.1;
    p.x += limbs * sin(wave + p.z * 3.) * 0.21 * progress;
    p.z += limbs * cos(wave * 0.69 + p.x * 4.) * 0.16 * progress;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.);
    vLocal = position;
    vEye = -mvPosition.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const jellyFragment = `
  uniform vec3 tint;
  uniform float limbs;
  uniform float time;
  uniform float phase;
  uniform float growth;
  uniform float frequency;
  varying vec3 vNormal;
  varying vec3 vEye;
  varying vec3 vLocal;
  #include <fog_pars_fragment>
  void main() {
    vec3 facing = isOrthographic ? vec3(0., 0., 1.) : normalize(vEye);
    float fresnel = pow(1. - abs(dot(facing, normalize(vNormal))), 2.);
    float crest = exp(-10. * abs(vLocal.y + 0.03)) * 0.31;
    float pulse = 0.95 + 0.18 * sin(time * frequency + phase);
    float falloff = 1.0 - 0.63 * smoothstep(0.0, 1.12, -vLocal.y);
    float stripes = pow(0.5 + 0.5 * cos(11. * atan(vLocal.z, vLocal.x) + vLocal.y * 1.62), 12.);
    float tissue = stripes * smoothstep(0.14, 0.40, length(vLocal.xz)) * growth;
    float alpha = mix(0.136 + 0.55 * fresnel + crest + tissue * 0.21,
      falloff * (0.58 + 0.26 * fresnel), limbs);
    vec3 body = mix(tint * (0.61 + 1.1 * fresnel + crest), tint * 1.38, limbs);
    vec3 glimmer = tint * (fresnel * 0.49 + tissue * 0.52);
    vec3 shine = (body + glimmer) * pulse;
    gl_FragColor = vec4(shine, min(alpha, 0.79));
    #include <fog_fragment>
  }
`;

function jellyTendrils() {
  const tubes = [];
  for (let arm = 0; arm < 11; arm++) {
    const theta = arm * 2 * Math.PI / 11;
    const length = 0.42 + 0.52 * (arm % 4) / 3;
    const radius = 0.17 + (arm % 4) * 0.062;
    const knots = [];
    for (let row = 0; row <= 11; row++) {
      const t = row / 11;
      const bend = radius * (1 - 0.27 * t) + Math.sin(t * 11 + arm) * 0.045 * t;
      knots.push(new Vector3(Math.cos(theta) * bend, -0.09 - length * t,
        Math.sin(theta + 0.26 * t) * bend));
    }
    tubes.push(new TubeGeometry(new CatmullRomCurve3(knots), 15, arm % 3 ? 0.013 : 0.022, 5, false));
  }
  const result = mergeGeometries(tubes);
  tubes.forEach((tube) => tube.dispose());
  return result;
}

function jellyMaterial(time, tint, phase, limbs, frequency, growth) {
  return new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    fog: true,
    vertexShader: jellyVertex,
    fragmentShader: jellyFragment,
    uniforms: {
      time, tint: { value: new Color(tint) }, phase: { value: phase }, limbs: { value: Number(limbs) },
      frequency: { value: frequency }, growth: { value: Number(growth) },
      fogColor: { value: new Color() }, fogDensity: { value: 0.013 },
    },
  });
}

function makeJellies(scene, time, bloom) {
  const shape = [
    [0, -0.105], [0.21, -0.136], [0.33, -0.12], [0.425, -0.073], [0.463, -0.015],
    [0.452, 0.077], [0.420, 0.169], [0.352, 0.275], [0.249, 0.358], [0.133, 0.405], [0, 0.423],
  ].map(([x, y]) => new Vector2(x, y));
  const canopy = new LatheGeometry(shape, 40);
  const rim = new TorusGeometry(0.402, 0.024, 8, 40);
  const tendrils = jellyTendrils();
  const small = jellies.map(([x, y, z, size, color]) =>
    [...scaledPoint([x, y, z]), size * 1.25, color]);
  return [...small, ...giants].map(([x, y, z, size, color, period], index) => {
    const giant = !!period;
    const phase = index * 1.19;
    const frequency = giant ? 2 * Math.PI / period : 1.55;
    const group = new Group();
    group.name = `${giant ? 'GIANT_JELLY' : 'JELLYFISH'}_${index + 1}`;
    group.scale.setScalar(giant ? size / 0.926 : size);
    const bell = new Mesh(canopy, jellyMaterial(time, color, phase, false, frequency, giant));
    bell.renderOrder = 8;
    const arms = new Mesh(tendrils, jellyMaterial(time, color, phase, true, frequency, giant));
    arms.renderOrder = 7;
    const lip = new Mesh(rim, jellyMaterial(time, color, phase, false, frequency, giant));
    lip.rotation.x = -Math.PI / 2;
    lip.position.y = -0.071;
    lip.renderOrder = 9;
    bell.add(lip);
    group.add(bell, arms);
    scene.add(group);
    bloom.addSource(bell, color, giant ? 1.37 : 2.08, true);
    return { group, bell, arms, x, y, z, phase, giant, frequency, period, size };
  });
}

function clownfishModel() {
  const fish = new Group();
  const body = new SphereGeometry(1, 26, 16);
  const colors = [];
  const orange = new Color('#fa7525');
  const cream = new Color('#fff5dc');
  const ink = new Color('#432833');
  const shade = new Color();
  const position = body.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) + 0.08 * position.getY(i);
    const distance = Math.min(Math.abs(x - 0.4), Math.abs(x + 0.24), Math.abs(x + 0.80));
    shade.copy(orange).lerp(ink, 1 - MathUtils.smoothstep(distance, 0.13, 0.22));
    shade.lerp(cream, 1 - MathUtils.smoothstep(distance, 0.095, 0.139));
    colors.push(shade.r, shade.g, shade.b);
  }
  body.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const bodyMesh = new Mesh(body, new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }));
  bodyMesh.scale.set(0.192, 0.112, 0.072);
  bodyMesh.position.x = 0.052;
  fish.add(bodyMesh);

  const small = new SphereGeometry(1, 12, 9);
  const dark = new MeshStandardMaterial({ color: '#342933', roughness: 0.49 });
  const pale = new MeshStandardMaterial({ color: '#fff8e4', roughness: 0.55 });
  const fin = new MeshStandardMaterial({ color: '#f28a32', roughness: 0.74 });
  const detail = (material, parent, x, y, z, sx, sy, sz) => {
    const part = new Mesh(small, material);
    part.position.set(x, y, z);
    part.scale.set(sx, sy, sz);
    parent.add(part);
    return part;
  };
  for (const sign of [-1, 1]) {
    detail(pale, fish, 0.162, 0.026, sign * 0.058, 0.033, 0.032, 0.017);
    detail(dark, fish, 0.175, 0.026, sign * 0.069, 0.018, 0.021, 0.011);
    const wing = detail(fin, fish, -0.016, -0.023, sign * 0.067, 0.078, 0.032, 0.018);
    wing.rotation.y = sign * 0.62;
  }
  const crest = detail(fin, fish, -0.007, 0.096, 0, 0.092, 0.043, 0.021);
  crest.rotation.z = 0.21;
  const tail = new Group();
  tail.name = 'TAIL';
  tail.position.x = -0.11;
  fish.add(tail);
  detail(dark, tail, -0.101, 0, 0, 0.073, 0.085, 0.019);
  detail(fin, tail, -0.091, 0, 0, 0.061, 0.071, 0.022);
  return fish;
}

function bendUnriggedFish(frame, time, phase, width) {
  const materials = [];
  frame.updateMatrixWorld(true);
  frame.traverse((node) => {
    if (!node.isMesh) return;
    const fishSpace = node.matrixWorld.clone();
    const localSpace = new Matrix4().copy(fishSpace).invert();
    const bend = (source) => {
      const material = source.clone();
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uTailTime = time;
        shader.uniforms.uTailPhase = { value: phase };
        shader.uniforms.uTailWidth = { value: width };
        shader.uniforms.uFishSpace = { value: fishSpace };
        shader.uniforms.uLocalSpace = { value: localSpace };
        shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
          uniform float uTailTime;
          uniform float uTailPhase;
          uniform float uTailWidth;
          uniform mat4 uFishSpace;
          uniform mat4 uLocalSpace;`).replace('#include <skinning_vertex>', `#include <skinning_vertex>
          vec4 fishPoint = uFishSpace * vec4(transformed, 1.);
          float aft = clamp(-fishPoint.x / max(0.02, uTailWidth * 0.5), 0., 1.);
          fishPoint.z += aft * aft * uTailWidth * 0.13 * sin(uTailTime * 7.8 + uTailPhase - aft * 1.9);
          transformed = (uLocalSpace * fishPoint).xyz;`);
      };
      material.customProgramCacheKey = () => 'unrigged-fish-tail';
      materials.push(material);
      return material;
    };
    node.material = Array.isArray(node.material) ? node.material.map(bend) : bend(node.material);
  });
  return materials;
}

const tailAxes = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };

export class OceanLife {
  constructor(stage, scene, time, bloom) {
    this.time = time;
    this.jellies = makeJellies(scene, time, bloom);
    this.fish = [];
    this.tangent = new Vector3();
    this.offset = new Vector3();
    this.fishTemplate = clownfishModel();
    for (const name of ['ANCHOR_FISH_CLOWN', 'ANCHOR_FISH_TROPICAL', 'ANCHOR_JELLYFISH']) {
      stage.getObjectByName(name).visible = false;
    }
    for (const [courseIndex, route] of courses.entries()) {
      const path = new CatmullRomCurve3(route.points.map((point) => new Vector3(...scaledPoint(point))), true);
      const length = path.getLength();
      for (let i = 0; i < route.count; i++) {
        const group = new Group();
        group.name = `CLOWNFISH_${courseIndex + 1}_${i + 1}`;
        const slot = new Group();
        const fallback = this.fishTemplate.clone();
        slot.add(fallback);
        group.add(slot);
        scene.add(group);
        this.fish.push({ group, slot, fallback, path, length, lead: i * 0.83 + courseIndex * 1.77,
          phase: i * 1.21 + courseIndex * 2.03, speed: (1.38 + courseIndex * 0.078) * Math.sqrt(townScale),
          lateral: i % 2 ? -0.46 : 0.29, size: 0.83 + (i % 4) * 0.12,
          fallbackTail: fallback.getObjectByName('TAIL') });
      }
    }
  }

  setFish(asset, spec) {
    this.externalFish = asset;
    for (const fish of this.fish) {
      fish.mixer?.stopAllAction();
      if (fish.external) {
        fish.mixer?.uncacheRoot(fish.external);
        fish.external.removeFromParent();
        fish.external.traverse((node) => node.skeleton?.dispose());
        fish.materials?.forEach((material) => material.dispose());
      }
      fish.fallback.visible = !asset;
      fish.external = fish.tail = fish.mixer = fish.materials = null;
      if (!asset) continue;
      const frame = cloneRig(asset.frame);
      frame.traverse((node) => { if (node.isMesh) node.castShadow = false; });
      fish.tail = findFeature(frame, spec.tailNode, /(?:^|[:_ .])tail(?:\b|\d)|caudal/i);
      fish.tailBase = fish.tail?.quaternion.clone();
      fish.tailAxis = tailAxes[spec.tailAxis] ?? tailAxes.y;
      fish.tailRotation = fish.tailBase?.clone();
      const swim = asset.animations.find((clip) => /swim|tail/i.test(clip.name));
      if (swim) {
        fish.mixer = new AnimationMixer(frame);
        fish.mixer.clipAction(swim).play();
        fish.mixer.setTime(swim.duration ? fish.phase % swim.duration : 0);
      }
      if (!fish.tail && !swim) {
        fish.materials = bendUnriggedFish(frame, this.time, fish.phase, spec.size * (spec.scale ?? 1));
      }
      fish.slot.add(frame);
      fish.external = frame;
    }
  }

  update(dt) {
    const now = this.time.value;
    for (const jelly of this.jellies) {
      const wave = now * (jelly.giant ? 0.23 : 0.78) + jelly.phase;
      const drift = jelly.giant ? 1.63 : 1;
      jelly.group.position.set(jelly.x + 0.64 * drift * Math.sin(wave * 0.48),
        jelly.y + 0.49 * drift * Math.sin(wave), jelly.z + 0.48 * drift * Math.cos(wave * 0.73));
      jelly.group.rotation.z = (jelly.giant ? 0.092 : 0.21) * Math.sin(wave * 0.81);
      jelly.group.rotation.x = (jelly.giant ? 0.08 : 0.16) * Math.cos(wave * 0.72);
      const pulse = Math.sin(now * jelly.frequency + jelly.phase);
      const spread = jelly.giant ? 0.066 : 0.075;
      jelly.bell.scale.set(1 + pulse * spread, 1 - pulse * 0.13, 1 + pulse * spread);
      jelly.arms.scale.set(1 + pulse * 0.04, (jelly.giant ? 1.23 : 1) + pulse * 0.09, 1 + pulse * 0.04);
    }
    for (const fish of this.fish) {
      const t = ((now * fish.speed + fish.lead) / fish.length) % 1;
      fish.path.getPointAt(t, fish.group.position);
      fish.path.getTangentAt(t, this.tangent);
      this.offset.set(-this.tangent.z, 0, this.tangent.x).normalize();
      fish.group.position.addScaledVector(this.offset, fish.lateral + Math.sin(now * 1.47 + fish.phase) * 0.1);
      fish.group.position.y += Math.sin(now * 2.01 + fish.phase) * 0.13;
      fish.group.rotation.set(0, Math.atan2(-this.tangent.z, this.tangent.x), Math.asin(this.tangent.y), 'YXZ');
      fish.group.scale.setScalar(fish.size);
      const wag = Math.sin(now * 7.8 + fish.phase);
      fish.slot.rotation.y = 0.055 * wag;
      fish.fallbackTail.rotation.y = 0.43 * wag;
      fish.mixer?.update(dt);
      if (fish.tail) fish.tail.quaternion.copy(fish.tailBase).multiply(fish.tailRotation.setFromAxisAngle(fish.tailAxis, wag * 0.38));
    }
  }
}
