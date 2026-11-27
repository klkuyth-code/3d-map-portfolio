import {
  BufferGeometry, Color, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter,
  DoubleSide, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Ray, RedFormat, RepeatWrapping, UnsignedByteType, Vector3,
} from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import stage5 from './config/stage5.json';
import { panoramaSampling } from './OceanPanorama.js';

const TAU = Math.PI * 2;
const { lerp, smoothstep } = MathUtils;

function causticTexture() {
  const size = 288;
  const cells = 8;
  const data = new Uint8Array(size * size);
  const mod = (value) => ((value % cells) + cells) % cells;
  const noise = (x, z, offset) => {
    const n = Math.sin(137.91 * mod(x) + 91.77 * mod(z) + offset) * 4317.13;
    return n - Math.floor(n);
  };
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      const x = u * cells + 0.36 * Math.sin(TAU * v * 3 + 0.9 * Math.cos(TAU * u * 2));
      const z = v * cells + 0.32 * Math.cos(TAU * u * 3 + 1.1 * Math.sin(TAU * v * 2));
      const cellX = Math.floor(x);
      const cellZ = Math.floor(z);
      let nearest = Infinity;
      let next = Infinity;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = cellX + dx;
          const cz = cellZ + dz;
          const px = cx + 0.16 + 0.68 * noise(cx, cz, 4.8);
          const pz = cz + 0.16 + 0.68 * noise(cx, cz, 23.7);
          const squared = (px - x) ** 2 + (pz - z) ** 2;
          if (squared < nearest) {
            next = nearest;
            nearest = squared;
          } else {
            next = Math.min(next, squared);
          }
        }
      }
      const ridge = Math.sqrt(next) - Math.sqrt(nearest);
      data[j * size + i] = Math.round(255 * (0.73 * Math.exp(-345 * ridge * ridge)
        + 0.27 * Math.exp(-31 * ridge * ridge)));
    }
  }
  const texture = new DataTexture(data, size, size, RedFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function litMaterial(original, strength, pattern, time, { distant = false, panorama, sand = false } = {}) {
  const material = original.clone();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCausticPattern = { value: pattern };
    shader.uniforms.uCausticTime = time;
    shader.uniforms.uCausticPower = { value: strength };
    shader.uniforms.uDeepSeabed = { value: distant ? 1 : 0 };
    shader.uniforms.uAqueousSand = { value: Number(sand) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCausticWorld;
        varying vec3 vCausticNormal;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 causticPosition = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          causticPosition = instanceMatrix * causticPosition;
        #endif
        vCausticWorld = (modelMatrix * causticPosition).xyz;
        vCausticNormal = inverseTransformDirection(transformedNormal, viewMatrix);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCausticWorld;
        varying vec3 vCausticNormal;
        uniform sampler2D uCausticPattern;
        uniform float uCausticTime;
        uniform float uCausticPower;
        uniform float uDeepSeabed;
        uniform float uAqueousSand;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 sandUV = vCausticWorld.xz + vCausticWorld.y * vec2(0.33, -0.22);
        float tide = uCausticTime * 0.026;
        vec2 wave = 0.016 * sin(sandUV.yx * 0.63 + vec2(tide, -tide) * 5.);
        float broad = texture2D(uCausticPattern, sandUV * 0.125 + wave + vec2(tide, -0.57 * tide)).r;
        mat2 spin = mat2(0.74, 0.67, -0.67, 0.74);
        float detail = texture2D(uCausticPattern, spin * sandUV * 0.175 - wave * 0.73
          + vec2(-0.58 * tide, 0.92 * tide)).r;
        float firstLayer = smoothstep(0.24, 0.98, broad);
        float secondLayer = pow(detail, 2.33);
        float waveLight = firstLayer * (0.68 + 0.30 * secondLayer) + 0.43 * secondLayer;
        float angle = 0.22 + 0.78 * max(0.0, normalize(vCausticNormal).y);
        float distanceFalloff = 1.0 - uDeepSeabed * 0.98 * smoothstep(45., 124., length(vCausticWorld.xz));
        float heightFalloff = 1.0 - 0.70 * smoothstep(0.7, 4.8, vCausticWorld.y);
        float lightPool = 0.80 + 0.20 * sin(0.18 * sandUV.x + 0.21 * sandUV.y + 2.1 * tide);
        float shade = clamp(uCausticPower * 0.07, 0.025, 0.11);
        diffuseColor.rgb *= 1.0 - shade * (1.0 - smoothstep(0.05, 0.95, waveLight));
        float trough = 0.63 * sin(dot(sandUV, vec2(.138, -.192)) + .42 * sin(sandUV.y * .39))
          + .37 * cos(dot(sandUV, vec2(.299, .32)));
        float coolness = .62 + .30 * smoothstep(-.48, .55, trough)
          + .08 * smoothstep(19., 71., length(vCausticWorld.xz));
        vec3 immersed = diffuseColor.rgb * vec3(.22, .82, 1.29) + vec3(0., .041, .108);
        diffuseColor.rgb = mix(diffuseColor.rgb, immersed, coolness * uAqueousSand);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float directness = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
        float waterVisibility = mix(0.36, 1.0, smoothstep(0.035, 0.34, directness));
        totalEmissiveRadiance += vec3(1., 0.60, 0.145) * waveLight * angle * heightFalloff
          * distanceFalloff * lightPool * waterVisibility * uCausticPower;`);
    if (panorama) {
      Object.assign(shader.uniforms, panorama.uniforms);
      shader.uniforms.uSeabedRadius = { value: stage5.seabedRadius };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uSeabedRadius;
          ${panoramaSampling}`)
        .replace('#include <fog_fragment>', `#include <fog_fragment>
          float radius = length(vCausticWorld.xz);
          vec3 horizon = oceanPixel(gl_FragCoord.xy / uOceanViewport);
          float blueWater = smoothstep(48., 154., radius);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor * 0.82, horizon, 0.41), blueWater * 0.83);
          float upperWater = smoothstep(0.68, 1.05, gl_FragCoord.y / uOceanViewport.y);
          float gap = smoothstep(44., 113., radius);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, horizon, min(0.68, gap * upperWater)
            * (1. - step(1.6, uOceanOrtho)));
          vec3 sight = isOrthographic ? normalize(uOceanCamera[2].xyz) : normalize(cameraPosition - vCausticWorld);
          float grazing = dot(normalize(vCausticNormal), sight);
          float silhouette = 1. - smoothstep(0.07, 0.29, grazing);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, horizon, silhouette * smoothstep(61., 131., radius));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, horizon,
            smoothstep(uSeabedRadius * 0.55, uSeabedRadius * 0.968, radius));`);
    }
  };
  material.customProgramCacheKey = () => panorama ? 'dune-horizon-caustics' : 'world-gold-caustics';
  return material;
}

function rimSamples(sand) {
  const segments = 192;
  const meridians = Array.from({ length: segments }, () => []);
  const pos = sand.geometry.getAttribute('position');
  const point = new Vector3();
  const meridian = new Uint16Array(pos.count);
  const radii = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    point.fromBufferAttribute(pos, i).applyMatrix4(sand.matrixWorld);
    radii[i] = Math.hypot(point.x, point.z);
    const turn = Math.round(Math.atan2(point.z, point.x) / TAU * segments);
    meridian[i] = (turn + segments) % segments;
    if (radii[i] > 27) meridians[meridian[i]].push(i);
  }
  const shades = sand.geometry.getAttribute('color');
  const normals = sand.geometry.getAttribute('normal');
  const rim = meridians.map((column) => {
    // Join an inner sand ring where the original slope is still continuous.
    const cutoff = Math.max(...column.map((index) => radii[index])) * (53 / 58);
    const at = column.reduce((a, b) => Math.abs(radii[a] - cutoff) < Math.abs(radii[b] - cutoff) ? a : b);
    const position = new Vector3().fromBufferAttribute(pos, at).applyMatrix4(sand.matrixWorld);
    const normal = new Vector3().fromBufferAttribute(normals, at).transformDirection(sand.matrixWorld);
    return { position, normal, radius: radii[at], direction: Math.atan2(position.z, position.x),
      color: new Color(shades.getX(at), shades.getY(at), shades.getZ(at)) };
  });
  const source = sand.geometry.index;
  const cut = (i) => radii[i] <= rim[meridian[i]].radius + 0.002;
  const interior = [];
  for (let i = 0; i < source.count; i += 3) {
    const a = source.getX(i), b = source.getX(i + 1), c = source.getX(i + 2);
    if (cut(a) && cut(b) && cut(c)) interior.push(a, b, c);
  }
  sand.geometry = sand.geometry.clone().setIndex(interior);
  return rim;
}

function extendSeabed(sand, scene, texture, time, panorama) {
  const rim = rimSamples(sand);
  const rings = [0, 0.6, 1.4, 2.5, 4, 6, 9, 12.5, 16, 20, 24.5, 29, 35, 41, 48, 55, 64, 75,
    87, 101, 117, 134, 154, 177, 200, Infinity];
  const positions = [];
  const colors = [];
  const indices = [];
  const lagoon = new Color('#e5c38b');
  const further = new Color('#6eafb1');
  const color = new Color();
  for (const offset of rings) {
    for (const sample of rim) {
      const { position, direction } = sample;
      const distance = Math.min(offset, stage5.seabedRadius - sample.radius);
      const blend = smoothstep(distance, 0, 24);
      const x = Math.cos(direction) * (sample.radius + distance);
      const z = Math.sin(direction) * (sample.radius + distance);
      const near = (1 - smoothstep(distance, 15, 58))
        * (0.44 * Math.sin(0.13 * x + 0.16 * z) + 0.34 * Math.cos(0.23 * z - 0.12 * x));
      const broad = 1.16 * Math.sin(x * 0.060 + z * 0.046 + 0.32 * Math.sin(z * 0.073));
      const swells = broad + 0.49 * Math.cos(0.064 * z - 0.048 * x);
      const drop = 7.4 * smoothstep(distance, 19, 199);
      const slope = -(sample.normal.x * Math.cos(direction) + sample.normal.z * Math.sin(direction)) / sample.normal.y;
      const y = lerp(position.y + MathUtils.clamp(slope, -0.26, 0.19) * Math.min(2, distance),
        -1.56 + near + swells * lerp(0.53, 1, blend) - drop, smoothstep(distance, 0, 14));
      positions.push(x, y, z);
      color.copy(lagoon).lerp(further, smoothstep(distance, 26, 110)).multiplyScalar(1 + 0.079 * near + 0.035 * swells);
      color.lerp(sample.color, 1 - blend);
      colors.push(color.r, color.g, color.b);
    }
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let a = 0; a < rim.length; a++) {
      const n = (a + 1) % rim.length;
      const start = r * rim.length;
      const next = start + rim.length;
      indices.push(start + a, next + n, next + a, start + a, start + n, next + n);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal');
  rim.forEach(({ normal: n }, i) => normal.setXYZ(i, n.x, n.y, n.z));
  const base = new MeshStandardMaterial({ color: '#fff0d4', roughness: 0.96, vertexColors: true });
  const bed = new Mesh(geometry, litMaterial(base, 0.43 * 2.2, texture, time, { distant: true, panorama, sand: true }));
  bed.name = 'OUTER_SEABED';
  bed.receiveShadow = true;
  scene.add(bed);
  base.dispose();
  return bed;
}

function warmSand(sand) {
  const colors = sand.geometry.getAttribute('color');
  const positions = sand.geometry.getAttribute('position');
  const dune = new Color('#e5c48e');
  const crest = new Color('#f7daa6');
  const color = new Color();
  for (let i = 0; i < colors.count; i++) {
    const swirls = Math.sin(positions.getX(i) * 0.53 + positions.getZ(i) * 0.29);
    const shade = 0.33 + 0.16 * swirls + 0.4 * smoothstep(positions.getY(i), -1.6, -0.64);
    color.copy(dune).lerp(crest, shade).multiplyScalar(0.92 + colors.getY(i) * 0.17);
    colors.setXYZ(i, color.r, color.g, color.b);
  }
  colors.needsUpdate = true;
}

function heightSampler(sand, extension) {
  const surfaces = [sand, extension].map((surface) => {
    surface.updateWorldMatrix(true, false);
    return { tree: new MeshBVH(surface.geometry), world: surface.matrixWorld,
      inverse: new Matrix4().copy(surface.matrixWorld).invert() };
  });
  const downward = new Ray(new Vector3(), new Vector3(0, -1, 0));
  const local = new Ray();
  return (x, z) => {
    downward.origin.set(x, 18, z);
    for (const { tree, world, inverse } of surfaces) {
      const hit = tree.raycastFirst(local.copy(downward).applyMatrix4(inverse), DoubleSide);
      if (hit) return hit.point.applyMatrix4(world).y;
    }
    return -2;
  };
}

export function lightSeabed(stage, scene, time, panorama) {
  const texture = causticTexture();
  const sand = stage.getObjectByName('TERRAIN_SAND_DUNES');
  warmSand(sand);
  const extension = extendSeabed(sand, scene, texture, time, panorama);
  const terrain = stage.getObjectByName('STAGE_1_TERRAIN');
  const seabedMeshes = new Set();
  terrain.traverse((node) => { if (node.isMesh) seabedMeshes.add(node); });
  const materials = new Map();
  stage.traverse((object) => {
    if (!object.isMesh || !object.material.isMeshStandardMaterial || object.userData.colliderKind) return;
    const material = object.material;
    const name = material.name;
    let weight = 0;
    if (/^(Pave_|Paving)/.test(name)) weight = material.userData.townBake ? 0.60 : 1.14;
    else if (/^(Base|Cast bronze|Polished brass edge)(?:\.\d+)?$|^Bridge and Platform Bases/.test(name)) weight = 0.40;
    else if (seabedMeshes.has(object) && /^(Sand|Reef|Stone)/.test(name)) weight = object === sand ? 0.62 : 0.48;
    if (!weight) return;
    const key = `${material.id}/${weight}`;
    if (!materials.has(key)) {
      const tuned = litMaterial(material, weight * 2.2, texture, time, { distant: object === sand, sand: object === sand });
      if (object === sand) tuned.color.set('#fff0d4');
      materials.set(key, tuned);
    }
    object.material = materials.get(key);
  });
  return { texture, extension, materials, heightAt: heightSampler(sand, extension),
    lightRocks: (material) => litMaterial(material, 0.77, texture, time, { distant: true }) };
}
