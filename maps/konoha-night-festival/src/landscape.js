import * as THREE from 'three';
import { CLIFF, DISTRICT, GATE_ROAD_END, gateRoadCenter, getLandY, noise, rng, smooth, streetCenter } from './blueprint.js';

const FOREST_LOW = new THREE.Color('#173354');
const FOREST_HIGH = new THREE.Color('#285473');
const PLASTER_DUST = new THREE.Color('#5A606B');

function grid(x0, x1, z0, z1, step, lift, line = u => u) {
  const columns = Math.ceil((x1 - x0) / step);
  const rows = Math.ceil((z1 - z0) / step);
  const positions = [], uvs = [], indices = [];
  for (let j = 0; j <= rows; j++) {
    const z = THREE.MathUtils.lerp(z0, z1, j / rows);
    for (let i = 0; i <= columns; i++) {
      const x = line(THREE.MathUtils.lerp(x0, x1, i / columns), z);
      positions.push(x, getLandY(x, z) + lift, z);
      uvs.push(x / 3.2, -z / 3.2);
      if (i < columns && j < rows) {
        const a = j * (columns + 1) + i, b = a + columns + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

function avenueX(x, z) {
  const center = z >= 44 ? gateRoadCenter(z) : streetCenter(z);
  const plaza = 1 + 1.20 * smooth((-z - 28) / 13);
  const taper = 1 - .27 * smooth((z - 64) / 26);
  return center + x * plaza * taper;
}

export function buildGround(kit) {
  const radius = DISTRICT.terrainRadius;
  const xs = [-radius, -172, -104, -58, -34, -24, 0, 24, 34, 58, 104, 172, radius];
  const zs = [-radius - 38, -218, -155, -95, -51, -20, 14, 45, 70, 122, 196, radius - 38];
  for (let row = 1; row < zs.length; row++) for (let col = 1; col < xs.length; col++) {
    const x0 = xs[col - 1], x1 = xs[col], z0 = zs[row - 1], z1 = zs[row];
    const inTown = Math.max(Math.abs(x0), Math.abs(x1)) <= 34 && z0 > -95 && z1 < 122;
    kit.add('forest', grid(x0, x1, z0, z1, inTown ? .92 : 4.2, -.052), { shade(x, y, z, c) {
      const shift = .25 + noise(x * .024, z * .034) * .69;
      c.copy(FOREST_LOW).lerp(FOREST_HIGH, shift);
      const fringe = (1 - smooth((Math.abs(x) - 22) / 8)) * smooth((z + 56) / 10) * (1 - smooth((z - 41) / 16));
      c.lerp(PLASTER_DUST, fringe * .87);
    } });
  }
  function paved(name, area, center = undefined, lift = -.011) {
    kit.add('soil', grid(...area, .43, lift, center), {
      name, shade: (x, y, z, color) => {
        const macro = noise(x * .28, z * .11), grain = noise(x * 1.15, z * 1.05);
        const lateral = Math.abs(x - (z > 44 ? gateRoadCenter(z) : streetCenter(z)));
        const track = Math.exp(-(((lateral - 1.15) * 3.4) ** 2));
        const curbAO = 1 - .24 * smooth((lateral - 3.0) / 1.85);
        color.setRGB(.94, .92, .91).multiplyScalar((.78 + .17 * macro + .11 * grain - .06 * track) * curbAO);
        if (z > 46) {
          const edgeBlend = smooth((lateral - 3.4) / 1.55) * smooth((z - 46) / 6);
          const endBlend = smooth((z - 64) / 21);
          color.lerp(FOREST_LOW, Math.min(.96, Math.max(edgeBlend * .78, endBlend * .96)));
        }
      },
    });
  }
  if (!kit.useBakedStage) {
    paved('curved_festival_lane', [-5.05, 5.05, -45, GATE_ROAD_END + 5], avenueX);
    paved('academy_stone_yard', [-16.0, -5.05, -21.35, -7.75], undefined, -.006);
    paved('ichiraku_forecourt', [1.5, 7.9, 5.65, 13.15], undefined, -.005);
  }
}

const STONE_PALETTE = [0xb0a394, 0xbcb0a3, 0x998e85, 0xc2b5a3, 0x8d8c87];

export function buildGroundDetails(kit) {
  const random = rng(49034);
  for (let z = -31.0; z < 59; z += .72) for (const side of [-1, 1]) {
    const x = avenueX(side * (4.54 + random() * .30), z);
    const innerCorner = side > 0 && z > 5.6 && z < 13.5;
    const courtyard = side < 0 && z > -21.5 && z < -8.2;
    if (innerCorner || courtyard || Math.abs(z - 44) < 2.9) continue;
    kit.instBox('plinth', [x, getLandY(x, z) + .035, z],
      [.49 + random() * .1, .125, .63 + random() * .07], (random() - .5) * .14, STONE_PALETTE[Math.floor(random() * 5)]);
  }
  for (let i = 0; i < 215; i++) {
    const z = 57 - random() * 89, x = avenueX((random() - .5) * 9.5, z);
    const size = .029 + random() ** 4 * .124;
    kit.instRock('stone', [x, getLandY(x, z) + .002, z],
      [1.3 * size, size * .28, size], [0, random() * 6, 0], STONE_PALETTE[i % 5]);
  }
  for (const [cx, cz] of [[-10.45, -17.8], [-13.3, -18.25], [-13.35, -11.2], [4.4, -33.35], [-4.7, -33.75]]) {
    for (let k = 0; k < 4; k++) for (let j = 0; j < 7; j++) {
      const x = cx + j * .37 + (k % 2) * .18, z = cz + k * .32;
      if (random() < .13) continue;
      const y = getLandY(x, z), size = .80 + random() * .19;
      kit.instBox('stone', [x, y + .016, z], [.35 * size, .061, .29 * size], (random() - .5) * .21,
        STONE_PALETTE[Math.floor(random() * 5)]);
    }
  }
}

export function buildCliff(kit) {
  const anchor = kit.marker('hokage_rock_anchor', [CLIFF.x, CLIFF.y, CLIFF.z],
    { width: CLIFF.width, height: CLIFF.height, faceBand: [40, 68] });
  kit.block([CLIFF.x, CLIFF.y + 36, CLIFF.z], [104, 71, 42], 0, { tag: 'cliff' });
  return { anchor };
}
