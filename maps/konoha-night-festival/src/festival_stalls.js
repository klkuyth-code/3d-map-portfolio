import { ACADEMY, CLIFF, getLandY, streetCenter } from './blueprint.js';

// Six curbside festival yatai stalls placed cleanly clear of utility poles,
// festival poles, building facades, and the 20s opening flight corridor.
const STALL_SPECS = [
  { id: 'stall_takoyaki', title: 'たこ焼', z: 29.0, side: -1, offset: 3.65, style: 'crimson', signKey: 'stall_takoyaki' },
  { id: 'stall_masks', title: 'お面', z: 8.2, side: -1, offset: 3.65, style: 'amber', signKey: 'stall_masks' },
  { id: 'stall_dango', title: 'だんご', z: 0.2, side: -1, offset: 3.65, style: 'indigo', signKey: 'stall_dango' },
  { id: 'stall_oden', title: 'おでん', z: 27.6, side: 1, offset: 3.65, style: 'amber', signKey: 'stall_oden' },
  { id: 'stall_yakisoba', title: 'やきそば', z: -2.5, side: 1, offset: 3.65, style: 'crimson', signKey: 'stall_yakisoba' },
  { id: 'stall_kakigori', title: 'かき氷', z: -22.5, side: 1, offset: 3.65, style: 'sky', signKey: 'stall_kakigori' },
];

export const STALL_DIMENSIONS = Object.freeze({ width: 2.25, depth: 1.24, height: 2.38 });

export function getFestivalStalls() {
  return STALL_SPECS.map(spec => {
    const cx0 = streetCenter(spec.z - .6);
    const cx1 = streetCenter(spec.z + .6);
    const x = streetCenter(spec.z) + spec.side * spec.offset;
    const slopeYaw = Math.atan2(cx1 - cx0, 1.2);
    // Face toward the street center: left side (-1) local +Z points +X (yaw = +PI/2), right side (+1) points -X (yaw = -PI/2).
    const yaw = -spec.side * Math.PI / 2 - slopeYaw;
    const y = getLandY(x, spec.z);
    return { ...spec, x, y, yaw };
  });
}

// Eight vertical illuminated shop signs mounted high above street-facing facades.
const SIGN_SPECS = [
  { id: 'sign_udon_b', key: 'shop_sign_udon', rowId: 'row_0_1_1', side: 1, yOffset: 3.15, zOffset: 1.1 },
  { id: 'sign_kanmi', key: 'shop_sign_kanmi', rowId: 'row_0_-1_1', side: -1, yOffset: 3.25, zOffset: -1.1 },
  { id: 'sign_ningu', key: 'shop_sign_ningu', rowId: 'row_0_1_2', side: 1, yOffset: 3.45, zOffset: .8 },
  { id: 'sign_chaya', key: 'shop_sign_chaya', rowId: 'row_0_-1_2', side: -1, yOffset: 3.35, zOffset: .9 },
  { id: 'sign_izakaya', key: 'shop_sign_izakaya', rowId: 'row_0_1_4', side: 1, yOffset: 3.40, zOffset: -.7 },
  { id: 'sign_dango_s', key: 'shop_sign_dango', rowId: 'row_0_-1_5', side: -1, yOffset: 3.20, zOffset: 1.0 },
  { id: 'sign_matsuri', key: 'shop_sign_matsuri', rowId: 'row_0_1_6', side: 1, yOffset: 3.30, zOffset: .8 },
  { id: 'sign_konoha', key: 'shop_sign_konoha', rowId: 'row_0_-1_6', side: -1, yOffset: 3.35, zOffset: -.9 },
];

export function getShopSigns(places) {
  const byId = new Map(places.map(site => [site.id, site]));
  const signs = [];
  for (const spec of SIGN_SPECS) {
    const host = byId.get(spec.rowId);
    if (!host) continue;
    const c = Math.cos(host.yaw), s = Math.sin(host.yaw);
    // Project slightly forward from host front wall so the glowing sign hangs over the curb edge.
    const localX = spec.zOffset;
    const localZ = host.depth * (host.cylinder ? .495 : .395) + .26;
    const x = host.position[0] + c * localX + s * localZ;
    const z = host.position[2] - s * localX + c * localZ;
    const y = host.position[1] + spec.yOffset;
    signs.push({ id: spec.id, textureKey: spec.key, x, y, z, yaw: host.yaw, side: spec.side });
  }
  return signs;
}

export const ACADEMY_WALLS = Object.freeze([
  { id: 'academy_yard_wall_south', ax: -20.0, az: -9.03, bx: -7.4, bz: -8.18, height: 2.16 },
  { id: 'academy_yard_wall_north', ax: -20.0, az: -21.83, bx: -6.65, bz: -22.31, height: 2.50 },
  { id: 'academy_sealed_rear', ax: -21.7, az: -8.7, bx: -21.7, bz: -22.24, height: 2.62 },
]);

export const CLIFF_SHOULDERS = Object.freeze([]);

export function registerStallColliders(kit) {
  const { width, depth, height } = STALL_DIMENSIONS;
  for (const stall of getFestivalStalls()) {
    // Rotate [width, depth] in local space where yaw points local +Z toward street center.
    kit.block([stall.x, stall.y + height * .5, stall.z], [width, height, depth], stall.yaw, {
      tag: stall.id,
      noCamera: false,
    });
  }
}

export function academySteppingStones() {
  const stones = [];
  const base = [
    [-10.45, -17.8], [-13.3, -18.25], [-13.35, -11.2],
  ];
  for (const [cx, cz] of base) {
    stones.push({ cx, cz, x: cx, z: cz, y: getLandY(cx, cz) });
  }
  return { stones, tree: [ACADEMY.treeX, ACADEMY.treeZ] };
}
