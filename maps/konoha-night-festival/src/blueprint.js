export const DISTRICT = Object.freeze({ terrainRadius: 290, walkRadius: 78, orbitFloor: 2.2, orbitPolar: Math.PI * .43 });
export const HERO = Object.freeze({ height: 1.65, walk: 2.4, run: 5.2, spawn: [1.8, 2, 12] });
export const GATE = Object.freeze({ x: 0, y: 0, z: 44 });
export const DOOR_HEIGHT = HERO.height * 1.45;
export const RAMEN = Object.freeze({ x: 3.25, y: getStreetY(7.5), z: 7.5, yaw: -.28, door: DOOR_HEIGHT });
export const ACADEMY = Object.freeze({
  x: -11, y: getStreetY(-14), z: -14, hallX: -17.3, hallZ: -15.2, treeX: -11.85, treeZ: -10.6,
});
export const HALL = Object.freeze({ x: .7, y: getStreetY(-46), z: -46, height: 20.2 });
export const CLIFF = Object.freeze({ x: 13.1, y: 24.0, z: -147, width: 115, height: 78, depth: 58 });
export const GATE_ROAD_END = 87;

export function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
export function smooth(x) { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); }

export function getStreetY(z) {
  return Math.max(0, Math.min(83, 44 - z)) * .064;
}

export function streetCenter(z) {
  return 1.55 * Math.exp(-(((z - 27) / 12) ** 2)) -
    2.35 * Math.exp(-(((z - 8.5) / 10.2) ** 2)) +
    .65 * Math.exp(-(((z + 28) / 16) ** 2));
}

export function gateRoadCenter(z) {
  return 3.4 * smooth((z - 46) / 33);
}

export function rng(seed) {
  return () => {
    seed |= 0;
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function hash(x, y) {
  let v = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x85ebca6b);
  v = Math.imul(v ^ v >>> 13, 0x85ebca6b);
  return ((v ^ v >>> 16) >>> 0) / 4294967295;
}

export function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const tx = smooth(x - ix), ty = smooth(y - iy);
  const a = hash(ix, iy) * (1 - tx) + hash(ix + 1, iy) * tx;
  const b = hash(ix, iy + 1) * (1 - tx) + hash(ix + 1, iy + 1) * tx;
  return a * (1 - ty) + b * ty;
}

function hill(x, z, cx, cz, sx, sz, y) {
  return y * Math.exp(-(((x - cx) / sx) ** 2 + ((z - cz) / sz) ** 2));
}

export function getLandY(x, z) {
  const side = Math.abs(x);
  const village = Math.max(smooth((side - 24) / 29), smooth((-z - 70) / 55), smooth((z - 56) / 58));
  const spine = hill(x, z, -75, -83, 39, 86, 49) + hill(x, z, 84, -88, 44, 85, 55) +
    hill(x, z, -105, -20, 43, 115, 31) + hill(x, z, 90, 34, 44, 47, 22) +
    hill(x, z, -87, 47, 39, 62, 21) + hill(x, z, 16, -178, 88, 64, 28) +
    hill(x, z, 8, 144, 96, 58, 24);
  const variation = (noise(x * .048, z * .044) - .42) * 6 + (noise(x * .093, z * .091) - .5) * 2.7;
  const apron = (noise(x * .23, z * .18) - .5) * .16 * smooth((side - 5.7) / 12);
  let height = getStreetY(z) + apron + village * (spine + variation);
  const lane = 1 - smooth((Math.abs(x - gateRoadCenter(z)) - 7) / 10);
  height *= 1 - lane * smooth((z - 46) / 11) * (1 - smooth((z - 87) / 18));
  // The rock beds into a wooded foothill. Keep the front rise below the carving band.
  const monument = 1 - smooth((Math.abs(x - CLIFF.x) - 39) / 20);
  const approach = smooth((-z - 58) / 73) * (1 - smooth((-z - 152) / 40));
  height += (9 + 10 * noise(x * .044, z * .051)) * monument * approach;
  const faceClearance = monument * smooth((-z - 98) / 30) * (1 - smooth((-z - 154) / 11));
  height = height * (1 - faceClearance) + Math.min(height, 27.5) * faceClearance;

  return height;
}

export const SUN = {
  night: { color: '#79A8FF', energy: 1.15, sky: '#2C4F8C', ground: '#4A3324', hemisphere: .65 },
};

export const INTERACTIONS = [
  { id: 'ichiraku', title: '一乐夜祭', x: 2.35, z: 11.1, radius: 2.8, video: 'videos/flow_ichiraku_real.mp4' },
  { id: 'swing', title: '夜樱秋千', x: -10.86, z: -13.45, radius: 2.8, video: 'videos/flow_swing_real.mp4' },
];

export const CAMERAS = [
  { id: 'ichiraku', title: '一乐夜祭', name: '01_opening_ichiraku_closeup', pos: [1.0, 3.12, 20.6],
    target: [2.85, 6.69, 7.5], fov: 51, hero: true, ref: 'night_01_ichiraku_closeup.jpg' },
  { id: 'panorama', title: '微缩全景', name: '02_diorama_panorama', pos: [4, 57, 109],
    target: [1.5, 15.5, -35], fov: 57, ref: 'night_02_diorama_panorama.jpg' },
  { id: 'gate', title: '木叶大门', name: '03_gate_night_festival', pos: [0, 2.68, 79.5],
    target: [0, 8.75, 43.9], fov: 45.5 },
  { id: 'street', name: '04_street_lantern_stroll', pos: [1.82, 2.7, 33.2],
    target: [-.7, 11.25, -22], fov: 57 },
  { id: 'swing', title: '夜樱秋千', name: '05_academy_night_sakura_swing', pos: [-4.6, 6.10, -14.22],
    target: [-15.25, 7.75, -13.27], fov: 67 },
];
