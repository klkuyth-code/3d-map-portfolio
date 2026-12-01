import { ACADEMY, CLIFF, GATE, HALL, RAMEN, getLandY, rng, smooth, streetCenter } from './blueprint.js';

export const LANDMARK_FILES = [
  'konoha_gate', 'ichiraku_ramen', 'hokage_mansion', 'konoha_shop', 'konoha_cylinder_apt', 'anime_tree',
];
export const RAMEN_EAVE_RATIO = .378;
const TAU = Math.PI * 2;

export function toWorld(site, x, y, z) {
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  return [site.position[0] + c * x + s * z, site.position[1] + y, site.position[2] - s * x + c * z];
}

export function fitsFootprint(site, x, z, padding = 0) {
  const dx = x - site.position[0], dz = z - site.position[2];
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  return Math.abs(dx * c - dz * s) < site.width / 2 + padding &&
    Math.abs(dx * s + dz * c) < site.depth / 2 + padding;
}

export function landmarkLayout(manifest) {
  const random = rng(172101);
  const places = [], streets = [], slopes = [], rows = [], pines = [];
  function place(key, id, position, scale, options = {}) {
    const { bounds } = manifest[key];
    const site = {
      key, id, position, scale, yaw: 0, cast: true, terrain: true, ...options,
      width: (bounds[1][0] - bounds[0][0]) * Math.abs(scale[0]),
      height: (bounds[1][1] - bounds[0][1]) * scale[1],
      depth: (bounds[1][2] - bounds[0][2]) * scale[2],
    };
    places.push(site);
    return site;
  }

  const gate = place('konoha_gate', 'village_gate', [GATE.x, GATE.y, GATE.z], [15, 12, 13.3]);
  const ramenHeight = RAMEN.door / RAMEN_EAVE_RATIO;
  const ramen = place('ichiraku_ramen', 'ichiraku', [RAMEN.x, RAMEN.y, RAMEN.z],
    [ramenHeight, ramenHeight, ramenHeight], { yaw: RAMEN.yaw });
  const mansion = place('hokage_mansion', 'hokage_mansion', [HALL.x, HALL.y, HALL.z], [18.8, HALL.height, 17.2]);
  const academy = place('konoha_shop', 'academy', [ACADEMY.hallX, ACADEMY.y - .28, ACADEMY.hallZ],
    [10.0, 8.65, 9.15], { yaw: Math.PI / 2 - .05, roof: 'terracotta', sink: .28 });

  const front = [
    [37.2, 29.0, 20.8, 12.65, 4.75, -3.3, -24.65, -32.55],
    [36.65, 28.55, 20.4, 12.05, 2.8, -5.15, -13.15, -21.2, -29.15, -36.9],
  ];
  const back = [
    [36.2, 27.6, 17.5, 7.6, -1.6, -24.4, -32.8, -43.4],
    [35.4, 26.5, 17.8, 8.9, 0.6, -8.4, -17.0, -25.8, -34.2, -43.2],
  ];
  const upper = [
    [35.8, 26.8, 17.8, 8.4, -0.4, -9.8, -19.2, -28.6, -37.8, -46.8],
    [33.8, 24.4, 15.6, 6.4, -2.8, -12.0, -21.2, -30.5, -39.6, -48.5],
  ];
  for (const [row, bothSides] of [front, back, upper].entries()) {
    const layer = [];
    let index = 0;
    for (const [i, list] of bothSides.entries()) {
      const side = i === 0 ? -1 : 1, sideRow = [];
      for (const z of list) {
        const cylinder = (index++ + row * 3) % 2 === 0;
        const key = cylinder ? 'konoha_cylinder_apt' : 'konoha_shop';
        const factor = (row === 2 ? .96 : row === 1 ? .90 : .85) + random() * .44;
        const depth = 6.2 + random() * 1.60;
        const frontage = 6.65 + random() * 1.32;
        const height = (cylinder ? 9.15 : 7.75) * factor;
        const variation = (random() - .5) * (row ? 2.8 : .63);
        // Fan out outer rows toward the Hokage Plaza (north) and tuck gently behind the gate wall (south)
        // to break the rectangular box silhouette into an organic mountain-valley village.
        const fan = row === 0 ? 0 : row === 1
          ? smooth((-z + 10) / 56) * 2.8 - smooth((z - 22) / 18) * 1.6
          : smooth((-z + 14) / 62) * 5.8 - smooth((z - 20) / 18) * 3.1;
        const offset = [7.55, 14.9, 22.6][row] + fan + variation;
        let x = streetCenter(z) + side * offset;
        // Widen the entrance bend around the freestanding ramen counter and Hokage plaza.
        if (side > 0 && row === 0 && z > 1 && z < 15) x = Math.max(x, z > 8 ? 9.05 : 8.1);
        if (z < -31 && row === 0) x += side * 1.7;
        if (z < -37) x += side * 1.9;
        const sink = .36 + random() * .19;
        const { bounds } = manifest[key];
        const scale = [frontage / (bounds[1][0] - bounds[0][0]), height, depth / (bounds[1][2] - bounds[0][2])];
        const yaw = -side * Math.PI / 2 + (random() - .5) * (row === 0 ? .18 : .72);
        const roofs = cylinder ? ['jade', 'ink', 'copper', 'plum'] : ['cool', 'warm', 'terracotta', 'cool'];
        const site = place(key, 'row_' + row + '_' + side + '_' + sideRow.length,
          [x, getLandY(x, z) - sink, z], scale, {
            yaw, cylinder, roof: roofs[(sideRow.length + row * 2) % roofs.length], row, side, sink, cast: row < 2,
          });
        streets.push(site);
        sideRow.push(site);
      }
      layer.push(sideRow);
    }
    rows.push(layer);
  }

  const buildings = places.slice();
  const colors = ['#9CAFC0', '#8DAEB0', '#8195B3', '#9DB9B5', '#AEC3CD'];
  function tree(x, z, h, options = {}) {
    const yaw = options.yaw ?? random() * TAU;
    let rootY = getLandY(x, z) - .10;
    if (options.category !== 'academy') {
      for (let i = 0; i < 6; i++) {
        const a = yaw + i * TAU / 6;
        rootY = Math.min(rootY, getLandY(x + Math.cos(a) * h * .16, z + Math.sin(a) * h * .16) + .035);
      }
    }
    return place('anime_tree', 'tree_' + places.length, [x, options.plantedHeight ?? rootY, z], [h, h, h],
      { yaw, tint: colors[Math.floor(random() * colors.length)], ...options });
  }

  const swingTree = tree(ACADEMY.treeX, ACADEMY.treeZ, 10.25, { yaw: 1.32, category: 'academy' });
  const shade = [[-4.27, 15.1, 6.55], [5.95, 17.25, 5.2], [-6.35, 1.65, 5.9], [4.7, -18.7, 5.1],
    [-4.2, -28.5, 6.9], [6.75, -31.0, 7.2], [-11.35, -37, 5.9], [10.5, 36.5, 6.25],
    [-10.8, 49.25, 10.9], [10.7, 52.1, 10.8], [-17.3, 51.9, 12.4], [17.6, 48.8, 12.7],
    [-23.5, 55.2, 11.6], [23.8, 54.6, 11.2], [-14.2, 60.4, 9.8], [15.4, 61.8, 10.2],
    [-7.8, 57.2, 8.0], [10.0, 59.25, 7.85], [-23.7, 39.6, 10.1], [25.9, 45.1, 9.4],
    [-28.5, 14.0, 9.6], [29.2, 12.5, 9.8], [-31.0, -14.5, 10.5], [31.5, -18.0, 10.2],
    [-26.5, -38.5, 11.2], [27.5, -37.5, 11.0]];
  for (const [x, z, h] of shade) {
    if (!buildings.some(site => fitsFootprint(site, x, z, .10))) tree(x, z, h, { category: 'street' });
  }

  for (let i = 0; i < 47; i++) for (let j = 0; j < 43; j++) {
    const z = -221 + i * 6.7 + (random() - .5) * 5.4;
    const x = (j - 21) * 6.55 + (i % 2) * 2.85 + (random() - .5) * 5.5;
    const side = Math.abs(x);
    const village = z > -56 && z < 52 && side < 36.5;
    const gateForeground = z >= 34 && z < 74 && side < 32.0;
    const approach = z >= 43 && z < 92 && x > -13.5 && x < 14.5;
    const monument = z < CLIFF.z + 22 && z > CLIFF.z - 28 && Math.abs(x - CLIFF.x) < 52;
    if (village || gateForeground || approach || monument || (side < 38 && z > -58 && z < 54 &&
        buildings.some(site => fitsFootprint(site, x, z, 2.5)))) continue;
    if (Math.hypot(x * .91, (z + 54) * .76) > 173 + random() * 14) continue;
    const fringe = side < 48 && z > -69 && z < 76;
    const h = (fringe ? 6.4 : 8.3) + random() * (fringe ? 4.65 : 7.9);
    if (random() < (fringe ? .42 : .08)) {
      slopes.push(tree(x, z, h * 1.04, { cast: false, category: 'slope' }));
    } else {
      pines.push({ x, z, h, turn: random() * TAU, width: .74 + random() * .53, tint: random(), variant: (i + 2 * j) % 4 });
    }
  }
  for (const [x, z, height] of [[-7.2, 85.2, 9.8], [-3.7, 87.8, 10.8], [1.65, 91.1, 11.1],
    [6.7, 87.9, 11.4], [10.0, 86.9, 9.3], [-12, 86.2, 11.05]]) {
    tree(x, z, height, { cast: false, category: 'approach' });
  }
  for (const [index, [x, y, z, height]] of (manifest.hokage_rock.nativeForestSites ?? []).entries()) {
    if (index % 8 !== 2) continue;
    tree(CLIFF.x + x, CLIFF.z + z, height * .78, {
      plantedHeight: CLIFF.y + y - .17, cast: false, category: 'ridge', terrain: false,
    });
  }

  return { places, streets, buildings, slopes, rows, pines, gate, ramen, mansion, academy, swingTree };
}
