import {
  BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, MathUtils, TubeGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;

function surface(values, rings, sides, positionAt, pigment, flip = false) {
  const positions = [], indices = [], colors = [];
  const row = [0, 0, 0, 0];
  for (let i = 0; i <= rings; i++) {
    const t = (values.length - 1) * i / rings;
    const k = Math.min(values.length - 2, Math.floor(t));
    const s = t - k;
    for (let channel = 0; channel < values[0].length; channel++) {
      const a = values[Math.max(0, k - 1)][channel], b = values[k][channel];
      const c = values[k + 1][channel], d = values[Math.min(values.length - 1, k + 2)][channel];
      row[channel] = b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * b - a - 3 * c + d)));
    }
    for (let j = 0; j < sides; j++) {
      const point = positionAt(row, TAU * j / sides);
      positions.push(...point);
      colors.push(...pigment(...point));
      if (i === rings) continue;
      const a = i * sides + j, b = i * sides + (j + 1) % sides;
      if (flip) indices.push(a, b, a + sides, b, b + sides, a + sides);
      else indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function body(profile, pigment, rings = 32, sides = 24) {
  return surface(profile, rings, sides, ([x, spine, tall, wide], angle) => [
    x, spine + Math.max(0.0001, tall) * Math.sin(angle), Math.max(0.0001, wide) * Math.cos(angle),
  ], pigment);
}

function blade(profile, side, pigment, rings = 13, sides = 10) {
  return surface(profile, rings, sides, ([span, leading, trailing, y, thick], angle) => [
    MathUtils.lerp(trailing, leading, 0.5 + 0.5 * Math.cos(angle)),
    y + Math.max(0.0001, thick) * Math.sin(angle), span * side,
  ], pigment, side > 0);
}

function tube(points, width, color, segments, sides = 6) {
  const path = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
  const geometry = new TubeGeometry(path, segments, width, sides, false);
  const rgb = new Color(color);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) rgb.toArray(colors, i * 3);
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

function coat(top, bottom, fade) {
  const a = new Color(top), b = new Color(bottom), c = new Color();
  return (x, y, z) => c.copy(a).lerp(b, MathUtils.clamp(fade(x, y, z), 0, 1));
}

function assemble(parts) {
  const result = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  result.computeBoundingSphere();
  return result;
}

export function whaleForm() {
  const skin = coat('#183953', '#5e91a6', (x, y, z) => {
    const belly = 1 - MathUtils.smoothstep(y + Math.abs(z) * 0.20, -0.074, -0.012);
    const stipple = 0.052 * Math.sin(65 * x + 41 * z) * Math.sin(95 * z - 151 * y);
    return belly * (0.81 - 0.39 * MathUtils.smoothstep(-x, 0.24, 0.49)) + stipple;
  });
  const wing = coat('#143b59', '#96c1c7', (x, y, z) =>
    0.14 + 0.65 * (1 - MathUtils.smoothstep(y, -0.067, -0.024)) + 0.16 * Math.sin(65 * x + 41 * z));
  const parts = [body([
    [-0.482, -0.011, 0.012, 0.012], [-0.365, -0.009, 0.025, 0.023], [-0.235, 0.003, 0.050, 0.037],
    [-0.085, 0.001, 0.079, 0.065], [0.063, -0.003, 0.088, 0.084], [0.205, 0.009, 0.080, 0.088],
    [0.313, 0.008, 0.066, 0.073], [0.406, 0.006, 0.047, 0.049], [0.474, 0.004, 0.024, 0.027],
    [0.505, 0.008, 0.001, 0.001],
  ], skin, 63, 36)];
  for (const side of [-1, 1]) {
    parts.push(blade([
      [0.052, 0.198, 0.030, -0.037, 0.017], [0.090, 0.158, 0.008, -0.053, 0.014],
      [0.14, 0.105, -0.026, -0.067, 0.012], [0.183, 0.054, -0.052, -0.077, 0.008],
      [0.221, 0.002, -0.067, -0.068, 0.006], [0.251, -0.061, -0.069, -0.063, 0.001],
    ], side, wing, 22));
    parts.push(blade([
      [0.0, -0.407, -0.517, -0.012, 0.013], [0.048, -0.427, -0.547, -0.015, 0.013],
      [0.091, -0.461, -0.558, -0.013, 0.011], [0.148, -0.489, -0.564, 0.002, 0.008],
      [0.186, -0.539, -0.558, 0.012, 0.002],
    ], side, wing, 20));
  }
  const dorsal = blade([[0.045, -0.13, -0.291, 0, 0.021], [0.073, -0.192, -0.28, 0, 0.011],
    [0.101, -0.246, -0.261, 0, 0.001]], 1, skin).rotateX(-Math.PI / 2);
  parts.push(dorsal);
  return assemble(parts);
}

export function rayForm() {
  const pigment = coat('#324f77', '#b8d8de', (x, y, z) =>
    (0.09 + 0.79 * (1 - MathUtils.smoothstep(y, -0.032, 0.020)))
      * (1 - 0.36 * MathUtils.smoothstep(Math.abs(z), 0.31, 0.5)));
  const parts = [body([[-0.25, -0.007, 0.011, 0.020], [-0.153, -0.005, 0.033, 0.052],
    [0, 0, 0.054, 0.084], [0.112, 0.009, 0.045, 0.071], [0.212, -0.003, 0.027, 0.057],
    [0.255, -0.006, 0.006, 0.044]], pigment, 33, 22)];
  for (const side of [-1, 1]) {
    parts.push(blade([[0.046, 0.193, -0.224, -0.006, 0.035], [0.115, 0.172, -0.218, -0.010, 0.030],
      [0.229, 0.095, -0.201, -0.018, 0.023], [0.346, -0.022, -0.209, 0.004, 0.016],
      [0.425, -0.128, -0.254, 0.022, 0.010], [0.5, -0.250, -0.252, 0.051, 0.001]], side, pigment, 26, 22));
    parts.push(tube([[0.211, -0.009, side * 0.060], [0.262, -0.022, side * 0.071],
      [0.298, -0.007, side * 0.080], [0.302, 0.014, side * 0.091]], 0.009, '#749bb3', 14, 7));
  }
  parts.push(tube([[-0.211, -0.010, 0], [-0.307, -0.016, 0.004], [-0.43, -0.007, 0.008],
    [-0.55, 0.015, 0.03]], 0.0048, '#273e63', 20));
  return assemble(parts);
}

export function turtleForm() {
  const amber = new Color('#d39051'), seam = new Color('#7b6242');
  const shell = (x, y, z) => {
    const angle = Math.atan2(z / 0.248, x / 0.350);
    const scute = Math.sin(13 * angle + 29 * Math.hypot(x, z)) * Math.sin(10 * angle - 20 * y);
    return seam.clone().lerp(amber, 0.42 + 0.51 * MathUtils.smoothstep(scute, -0.68, -0.13)
      + 0.06 * Math.sin(82 * z - 76 * x));
  };
  const hide = coat('#346556', '#c2c399', (x, y, z) =>
    0.18 + 0.50 * (1 - MathUtils.smoothstep(y, -0.05, 0.025)) + 0.18 * Math.sin(70 * z) * Math.cos(77 * x));
  const parts = [body([[-0.36, 0.014, 0.005, 0.014], [-0.27, 0.036, 0.091, 0.158],
    [-0.13, 0.059, 0.132, 0.235], [0.014, 0.061, 0.144, 0.245], [0.187, 0.045, 0.110, 0.185],
    [0.29, 0.038, 0.064, 0.109], [0.33, 0.026, 0.012, 0.010]], shell, 33, 26),
  body([[0.217, -0.020, 0.055, 0.067], [0.316, -0.009, 0.037, 0.043],
    [0.376, 0.004, 0.057, 0.060], [0.451, 0.012, 0.052, 0.052], [0.493, 0.005, 0.020, 0.025],
    [0.507, 0.010, 0.003, 0.005]], hide, 22, 20),
  body([[-0.42, -0.034, 0.002, 0.002], [-0.36, -0.025, 0.013, 0.017], [-0.30, -0.027, 0.023, 0.036]], hide, 12, 10)];
  for (const side of [-1, 1]) {
    parts.push(blade([[0.129, 0.255, 0.044, -0.042, 0.033], [0.254, 0.224, 0.035, -0.063, 0.026],
      [0.392, 0.117, -0.029, -0.089, 0.014], [0.495, 0.026, -0.070, -0.108, 0.010],
      [0.55, -0.094, -0.110, -0.102, 0.001]], side, hide, 19));
    parts.push(blade([[0.105, -0.211, -0.318, -0.033, 0.022], [0.223, -0.243, -0.398, -0.059, 0.019],
      [0.296, -0.346, -0.408, -0.082, 0.002]], side, hide, 13));
    const eye = body([[-0.019, 0, 0.001, 0.001], [0, 0, 0.016, 0.009],
      [0.019, 0, 0.001, 0.001]], coat('#183036', '#162633', () => 0), 8, 10);
    parts.push(eye.translate(0.418, 0.030, side * 0.052));
  }
  return assemble(parts);
}

export function tropicalForm(distant = false) {
  const blue = coat('#1269ba', '#78f0f7', (x, y) => 0.12 + 0.38 * MathUtils.smoothstep(y, -0.12, 0.08)
    + 0.42 * Math.exp(-Math.pow((y + Math.sin(6 * x) * 0.065) / 0.057, 2)));
  const gold = coat('#ffb32f', '#fff093', (x, y) => MathUtils.smoothstep(Math.abs(y), 0.004, 0.20));
  const parts = [body([[-0.36, 0, 0.024, 0.015], [-0.24, 0, 0.098, 0.026], [-0.08, 0, 0.163, 0.059],
    [0.10, 0.004, 0.125, 0.063], [0.244, -0.005, 0.069, 0.045], [0.338, -0.008, 0.013, 0.012]],
  blue, distant ? 6 : 11, distant ? 6 : 10)];
  for (const side of [-1, 1]) {
    parts.push(blade([[0, -0.31, -0.41, 0, 0.012], [0.08, -0.385, -0.520, 0, 0.009],
      [0.174, -0.47, -0.568, 0, 0.001]], side, gold, distant ? 2 : 5, distant ? 4 : 6).rotateX(Math.PI / 2));
  }
  parts.push(blade([[0.04, 0.13, -0.24, 0, 0.017], [0.142, 0.048, -0.234, 0, 0.009],
    [0.21, -0.073, -0.145, 0, 0.001]], 1, gold, distant ? 3 : 6, distant ? 4 : 6).rotateX(-Math.PI / 2));
  return assemble(parts);
}
