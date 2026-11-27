import {
  Box3, CatmullRomCurve3, Color, DynamicDrawUsage, Group, InstancedMesh, MathUtils, Mesh, Object3D, ShaderMaterial, Sphere, Vector3,
} from 'three';
import { zones } from './StageFiveLayout.js';
import { rayForm, tropicalForm, turtleForm, whaleForm } from './SwimForms.js';

const TAU = Math.PI * 2;
const domes = Object.values(zones);

const swimVertex = /* glsl */ `
  uniform float time;
  uniform float form;
  uniform float phase;
  varying vec3 vPigment;
  varying vec3 vWorldNormal;
  varying vec3 vEye;
  varying vec3 vLocal;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vec3 p = position;
    vec3 n = normal;
    float seconds = time + phase;
    if (form < 0.5) {
      float tail = pow(smoothstep(0.03, 0.56, -p.x), 1.6);
      p.y += 0.064 * sin(seconds * 0.54 + p.x * 4.7) * tail;
      p.z += 0.012 * sin(seconds * 0.39 - p.x * 5.3) * tail;
      p.y += smoothstep(0.09, 0.24, abs(p.z)) * sin(seconds * 0.45 + p.x * 6.0) * 0.022;
    } else {
      float span = max(0., abs(p.z) - (form < 1.5 ? 0.06 : 0.16));
      float wave = sin(seconds * (form < 1.5 ? 0.92 : 1.76) - span * 3.2 + p.x * 2.);
      float bend = wave * (form < 1.5 ? 0.79 : 0.67);
      n.z -= n.y * bend * sign(p.z);
      p.y += span * span * bend;
      p.x += span * sin(seconds * 0.91 + p.z * 0.7) * 0.033;
    }
    vec4 world = vec4(p, 1.);
    vec4 mvPosition = modelViewMatrix * world;
    vPigment = color;
    vWorldNormal = inverseTransformDirection(normalMatrix * n, viewMatrix);
    vEye = -mvPosition.xyz;
    vLocal = position;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const swimFragment = /* glsl */ `
  varying vec3 vPigment;
  varying vec3 vWorldNormal;
  varying vec3 vEye;
  varying vec3 vLocal;
  uniform vec3 sunlight;
  uniform float form;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 eye = inverseTransformDirection(isOrthographic ? vec3(0., 0., 1.) : normalize(vEye), viewMatrix);
    float grazing = pow(1. - abs(dot(n, eye)), 3.6);
    float lit = max(0., dot(n, sunlight));
    float upper = smoothstep(-0.18, 0.69, n.y);
    float shade = form < 0.5 ? 0.70 : 0.88;
    vec3 body = vPigment * (shade + lit * 0.66 + upper * 0.23);
    if (form < 0.5) {
      float throat = smoothstep(-0.10, 0.02, vLocal.x) * (1. - smoothstep(0.25, 0.40, vLocal.x))
        * (1. - smoothstep(-0.065, -0.025, vLocal.y)) * (1. - smoothstep(0.068, 0.092, abs(vLocal.z)));
      float groovePhase = 427. * vLocal.z + 7.1 * vLocal.x * vLocal.x;
      float groove = pow(.50 + .50 * cos(groovePhase), 4.) * (1. - smoothstep(1.2, 3.2, fwidth(groovePhase)));
      float jaw = exp(-42000. * pow(vLocal.y + 0.024 + 0.006 * sin(13. * vLocal.x), 2.))
        * smoothstep(0.19, 0.29, vLocal.x) * smoothstep(0.013, 0.036, abs(vLocal.z));
      body *= 1. - throat * groove * .19 - jaw * .43;
    } else if (form < 1.5) {
      float gills = smoothstep(0.035, 0.059, vLocal.x) * (1. - smoothstep(0.133, 0.155, vLocal.x))
        * smoothstep(0.015, 0.030, abs(vLocal.z)) * (1. - smoothstep(0.049, 0.074, abs(vLocal.z)));
      body *= 1. - 0.55 * gills * (1. - smoothstep(-.034, -.023, vLocal.y))
        * pow(.5 + .5 * cos(267. * (vLocal.x + .16 * abs(vLocal.z))), 5.);
    }
    vec3 halo = mix(vec3(0.012, 0.118, 0.213), vec3(0.22, 0.73, 0.74), upper * (0.46 + 0.54 * lit));
    gl_FragColor = vec4(body + halo * grazing * 0.64, 1.);
    #ifdef FOG_EXP2
      float d = max(0., vFogDepth);
      float density = fogDensity + (form < 1.5 ? 0.0026 : 0.0010);
      float water = 1. - exp(-density * density * d * d);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * vec3(0.58, 0.92, 1.06), water * 0.90);
    #endif
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const schoolVertex = /* glsl */ `
  uniform float time;
  uniform float phase;
  uniform vec3 sunlight;
  varying vec3 vPigment;
  #include <fog_pars_vertex>
  void main() {
    vec3 p = position;
    float tail = smoothstep(0.12, 0.57, -p.x);
    p.z += 0.136 * sin(time * 9.7 + phase + 0.61 * float(gl_InstanceID) + p.x * 9.1) * tail;
    vec3 n = normalize(mat3(instanceMatrix) * normal);
    float lit = max(0., dot(n, sunlight));
    vPigment = color * (0.91 + lit * 0.62 + 0.19 * max(0., n.y)) + vec3(0.008, 0.043, 0.053);
    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const schoolFragment = /* glsl */ `
  varying vec3 vPigment;
  #include <fog_pars_fragment>
  void main() {
    gl_FragColor = vec4(vPigment, 1.);
    #include <fog_fragment>
  }
`;

function swimMaterial(time, sun, form, phase) {
  return new ShaderMaterial({
    name: ['Humpback flank and sunlit outline', 'Manta ventral countershading', 'Green turtle shell', 'Electric blue and lemon tang'][form],
    vertexColors: true,
    fog: true,
    vertexShader: form === 3 ? schoolVertex : swimVertex,
    fragmentShader: form === 3 ? schoolFragment : swimFragment,
    uniforms: {
      time, sunlight: { value: sun }, form: { value: form }, phase: { value: phase },
      fogColor: { value: new Color() }, fogDensity: { value: 0 },
    },
  });
}

function swimmer(root, geometry, time, sun, name, form, size, phase, data) {
  const object = new Group();
  object.name = name;
  const mesh = new Mesh(geometry, swimMaterial(time, sun, form, phase));
  mesh.scale.setScalar(size);
  object.add(mesh);
  root.add(object);
  return { object, mesh, size, ...data };
}

function swimmers(root, time, sun, gates) {
  const whaleModel = whaleForm();
  const ray = rayForm();
  const model = turtleForm();
  for (const geometry of [whaleModel, ray, model]) geometry.boundingSphere.radius += 0.18;
  const whale = swimmer(root, whaleModel, time, sun, 'GIANT_HUMPBACK', 0, 49.8, 0.4,
    { x: -4, y: 48.5, z: -78, rx: 89, rz: 48, seed: 1.62, pace: 0.0114, lift: 2.24, length: 53.24 });
  const rays = [
    [7.6, 29.3, -50, 32, 34, 1.07, 0.046, 18.7, 1.8],
    [-48, 24.5, -44, 23, 31, 0.91, 0.053, 16.4, 1.48],
    [46, 32.0, -89, 37, 48, 2.07, 0.038, 19.0, 1.45],
  ];
  const mantas = rays.map(([x, y, z, rx, rz, seed, pace, span, lift], i) =>
    swimmer(root, ray, time, sun, 'GIANT_MANTA_' + (i + 1), 1, span, 3.7 * i,
      { x, y, z, rx, rz, seed, pace, lift }));
  const turtles = Array.from({ length: 5 }, (_, i) => {
    const gate = gates[i % gates.length];
    return swimmer(root, model, time, sun, 'GREEN_TURTLE_' + (i + 1), 2,
      1.72 + (i % 3) * 0.25, i * 6.3, {
        x: gate.x, z: gate.z, y: 6.0 + (i % 3) * 1.58,
        rx: gate.sx * 8.3 + 5, rz: gate.sz * 2.3 + 8 + i % 2 * 2.8, orientation: gate.yaw,
        seed: 1.14 + i * 1.38, pace: 0.058 + (i % 3) * 0.012, lift: 1.28,
      });
  });
  return { whale, mantas, turtles };
}

function placeSwimmer(actor, seconds, rate) {
  const { x, y, z, rx, rz, seed, pace, lift, object, orientation = 0 } = actor;
  const a = seed + seconds * pace;
  const slope = Math.cos(a * 1.8 + seed);
  const cos = Math.cos(orientation), sin = Math.sin(orientation);
  const px = rx * Math.cos(a), pz = rz * Math.sin(a);
  const dx = -rx * Math.sin(a), dz = rz * Math.cos(a);
  object.position.set(x + px * cos + pz * sin, y + lift * Math.sin(a * 1.8 + seed), z + pz * cos - px * sin);
  object.rotation.set(0.07 * rate * Math.sin(a + seed), Math.atan2(-dz, dx) + orientation,
    0.072 * slope * rate, 'YXZ');
}

const routes = [
  { count: 78, yaw: 0.48, points: [[-12, 9, 24], [-2, 9.5, 19], [10, 10, 14], [19, 11.4, 4],
    [13, 10.8, -7], [2, 11, -7], [-6, 10.8, 6]] },
  { count: 82, yaw: 0.11, points: [[25, 10.2, -14], [36, 10.5, -4], [37, 11.1, 10], [33, 10.9, 21],
    [28, 10.1, 27], [18, 11.4, 24], [15, 11.5, 13], [17, 11.6, -4]] },
  { count: 76, yaw: 0.86, points: [[-31, 12.8, 2], [-26, 14.5, -13], [-16, 17.0, -29], [-2, 15.5, -26],
    [0, 14.3, -16], [-10, 14.2, -11], [-18, 16.4, 0]] },
];

function ribbon(seed) {
  const goldenAngle = 2.3999632297;
  const radius = 0.36 + Math.sqrt((seed + 0.5) / 84) * 2.2;
  return [Math.cos(seed * goldenAngle) * radius, Math.sin(seed * goldenAngle) * radius * 0.56,
    0.58 + 0.43 * (0.5 + 0.5 * Math.cos(seed * 13.16))];
}

function makeSchools(root, sun, time) {
  const model = tropicalForm();
  const distant = tropicalForm(true);
  return routes.map((data, i) => {
    const path = new CatmullRomCurve3(data.points.map((p) => new Vector3(...p)), true);
    const fish = new InstancedMesh(distant, swimMaterial(time, sun, 3, 27 * i), data.count);
    fish.name = 'ELECTRIC_TANG_SCHOOL_' + (i + 1);
    fish.boundingSphere = new Sphere();
    fish.instanceMatrix.setUsage(DynamicDrawUsage);
    root.add(fish);
    const length = path.getLength();
    return { ...data, path, fish, length, model, distant, members: Array.from({ length: data.count }, (_, j) => ribbon(j)),
      positions: Array.from({ length: 13 }, () => ({ center: new Vector3(), heading: new Vector3(), right: new Vector3() })) };
  });
}

function outsideBubbles(position) {
  for (const { center, domeRadius } of domes) {
    const dx = position.x - center[0], dz = position.z - center[2];
    const radius = domeRadius + 0.72;
    const remaining = radius * radius - dx * dx - dz * dz;
    if (remaining > 0) position.y = Math.max(position.y, Math.sqrt(remaining));
  }
}

export class OceanWonders {
  constructor(scene, time, sunlight, gates) {
    this.time = time;
    this.root = new Group();
    this.root.name = 'HIGH_WATER_WONDERS';
    scene.add(this.root);
    Object.assign(this, swimmers(this.root, time, sunlight, gates));
    this.schools = makeSchools(this.root, sunlight, time);
    this.pose = new Object3D();
    this.bounds = new Box3();
    this.up = new Vector3(0, 1, 0);
  }

  update() {
    const seconds = this.time.value;
    placeSwimmer(this.whale, seconds, 0.45);
    for (const actor of this.mantas) placeSwimmer(actor, seconds, 1.0);
    for (const actor of this.turtles) placeSwimmer(actor, seconds, 0.91);
    for (const [index, school] of this.schools.entries()) {
      const { path, fish, length, yaw, members, positions } = school;
      const head = yaw + seconds * (1.54 + index * 0.21) / length;
      positions.forEach(({ center, heading, right }, i) => {
        const t = MathUtils.euclideanModulo(head - i * 0.44 / length, 1);
        path.getPointAt(t, center);
        path.getTangentAt(t, heading);
        right.crossVectors(heading, this.up).normalize();
      });
      this.bounds.makeEmpty();
      for (let i = 0; i < members.length; i++) {
        const [x, y, size] = members[i];
        const { center, heading, right } = positions[i % 13];
        const pulse = 1 + 0.21 * Math.sin(seconds * 1.13 - 0.19 * i);
        this.pose.position.copy(center).addScaledVector(right, x * pulse);
        this.pose.position.y += y + 0.36 * Math.sin(seconds * 1.7 + i * 0.77);
        outsideBubbles(this.pose.position);
        this.bounds.expandByPoint(this.pose.position);
        this.pose.rotation.set(0, Math.atan2(-heading.z, heading.x) + 0.12 * Math.sin(seconds * 1.3 + i),
          Math.asin(heading.y) + 0.055 * Math.sin(seconds * 2.3 + i), 'YXZ');
        this.pose.scale.setScalar(size);
        this.pose.updateMatrix();
        fish.setMatrixAt(i, this.pose.matrix);
      }
      this.bounds.getBoundingSphere(fish.boundingSphere).radius += 0.74;
      fish.instanceMatrix.needsUpdate = true;
    }
  }

  detailFor(camera) {
    for (const { fish, model, distant } of this.schools) {
      const { center, radius } = fish.boundingSphere;
      const boundary = radius + (fish.geometry === model ? 16 : 12);
      const near = camera.isOrthographicCamera ? camera.top / camera.zoom < 12
        : camera.position.distanceToSquared(center) < boundary * boundary;
      fish.geometry = near ? model : distant;
    }
  }
}
