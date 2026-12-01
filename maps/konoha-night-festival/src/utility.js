import * as THREE from 'three';
import { getLandY, rng, streetCenter } from './blueprint.js';
import { Facade } from './kit.js';
import { crate, lantern, paletteShade } from './architecture.js';

const white = new THREE.Color(1, 1, 1);
const S = Math.PI * 2;

function catenary(kit, a, b, sag, gauge) {
  const segments = Math.max(12, Math.ceil(Math.hypot(...a.map((v, i) => v - b[i])) * 1.7));
  const A = 1.52, edge = Math.cosh(A) - 1;
  const p = t => [
    THREE.MathUtils.lerp(a[0], b[0], t),
    THREE.MathUtils.lerp(a[1], b[1], t) - sag * (Math.cosh(A) - Math.cosh(A * (2 * t - 1))) / edge,
    THREE.MathUtils.lerp(a[2], b[2], t),
  ];
  for (let i = 0; i < segments; i++) kit.instPipe('wire', p(i / segments), p((i + 1) / segments), gauge, 5, white);
}

export function buildUtility(kit) {
  const random = rng(654439);
  const poles = [-1, 1].map(side => {
    const row = [];
    for (let z = 38, i = 0; z >= -33; z -= 14, i++) {
      const curb = streetCenter(z) + 4.9 * side;
      const x = side > 0 && z > 4 && z < 16 ? Math.max(curb, 6.9) : curb;
      const y = getLandY(x, z);
      const h = 7.78 + .86 * random() + (i % 2) * .51 + (i === 2 ? 1.08 : 0);
      const g = new Facade(kit, x, y, z, (random() - .5) * .29);
      const tip = random() * .22 - .11;
      const material = (i + side + 2) % 3 === 0 ? 'mortar' : 'wood';
      g.pipe(material, [0, -.1, 0], [tip, h, .09], .152, .102, { sides: 13, cast: true, floor: 0, crown: h });
      g.box('iron', [0, .48, 0], [.316, .89, .304], { floor: 0, shade: .77 });
      g.box('wood', [tip, h - .26, .08], [.16, .107, 1.81], { cast: true, shade: .74 });
      g.box('rail', [tip, h - .87, .06], [.14, .071, 1.17], { shade: .84 });
      for (const d of [-.78, -.46, -.13, .20, .49, .81]) {
        g.upright('ceramic', [tip, h - .11, d], .069, .178, { sides: 11, shade: .70 + random() * .23 });
        g.upright('rail', [tip, h - .109, d], .081, .032, { sides: 12 });
      }
      if (i % 2 === 0) {
        g.upright('iron', [side * .24, h - 1.06, -.15], .208, .58, { sides: 16, shade: .74 });
        g.instPipe('wire', [side * .23, h - 1.3, -.11], [0, h - 3.22, .07], .022, 6);
      }
      for (const a of [1.46, 2.77, 5.14, h - 1.49]) g.upright('rail', [tip * .35, a, .03], .159 - a * .004, .076, { sides: 12, shade: .74 });
      if (i % 2 === 0) {
        g.pipe('rust', [0, 3.62, 0], [-side * .77, 3.98, 0], .036, .035, { sides: 8 });
        lantern(g, [-side * .69, 3.44, .018], .146, .433, 'street');
      }
      kit.block([x, y + h / 2, z], [.33, h, .34], 0, { tag: 'utility_pole', noCamera: true });
      row.push(g.at(tip, h, .09));
    }
    return row;
  });
  for (const row of poles) for (let i = 1; i < row.length; i++) {
    for (let n = 0; n < 7; n++) {
      const offset = (n - 3) * .116;
      const height = i >= 3 ? 1.97 : 0;
      // The middle span descends below the vista; both roadside cable runs stay connected.
      const vistaDrop = i === 3 ? 2.25 : 0;
      const a = row[i - 1].map((v, j) => v + (j === 0 ? offset : j === 1 ? -.11 - .185 * n - height - vistaDrop : -.126 + offset));
      const b = row[i].map((v, j) => v + (j === 0 ? offset * .71 : j === 1 ? -.11 - .185 * n - height : -.126 - offset * .27));
      catenary(kit, a, b, .34 + .39 * random() + .085 * n, n % 3 === 0 ? .016 : .0105);
    }
  }
  for (let i = 0; i < poles[0].length - 1; i++) {
    for (let n = 0; n < 3; n++) {
      const k = n < 2 || i === 2 ? i : i + 1;
      const left = poles[0][i], right = poles[1][k];
      const drop = i >= 3 ? 2.94 : 0;
      const a = [left[0], left[1] - .085 - (n % 4) * .20 - drop, left[2] + (n - 3) * .21];
      const b = [right[0], right[1] - .12 - ((n + 1) % 4) * .19 - drop, right[2] + (3 - n) * .17];
      const sag = .42 + random() * .78;
      catenary(kit, a, b, i === 2 ? sag * .41 : sag, n % 4 === 0 ? .014 : .0089);
    }
  }
}

function bicycle(kit, x, z, yaw, color = 'rail') {
  const f = new Facade(kit, x, getLandY(x, z) + .025, z, yaw);
  const r = .311, axle = .344;
  for (const px of [-.61, .61]) {
    for (const [material, radius, tube] of [['dark', r, .028], ['iron', r - .032, .013]]) {
      const ring = new THREE.TorusGeometry(radius, tube, 6, 28);
      ring.translate(px, axle, 0);
      f.geometry(material, ring, { cast: material === 'dark', shade: .84 });
    }
    for (let j = 0; j < 14; j++) {
      const a = j * S / 14;
      f.instPipe('iron', [px, axle, 0], [px + Math.cos(a) * (r - .025), axle + Math.sin(a) * (r - .025), .003], .006, 5);
    }
  }
  const points = [[-.61, axle, 0], [-.17, .87, 0], [-.02, .376, 0], [.46, .815, 0], [.61, axle, 0]];
  for (const [a, b] of [[0,1],[0,2],[1,2],[1,3],[2,3],[3,4]]) f.instPipe(color, points[a], points[b], .023, 8);
  f.instPipe('iron', points[1], [-.20, .961, 0], .023, 8);
  f.box('stool', [-.23, .967, 0], [.258, .049, .17], { shade: .65 });
  f.instPipe('iron', points[3], [.43, 1.022, 0], .023, 8);
  f.instPipe('iron', [.43, 1.022, -.21], [.43, 1.022, .21], .017, 6);
  for (const s of [-1, 1]) f.box('dark', [.437, 1.024, s * .179], [.046, .045, .139]);
  f.instPipe('rail', [-.1, .38, .03], [-.24, .013, .164], .013, 6);
}

function postbox(kit, x, z, yaw) {
  const f = new Facade(kit, x, getLandY(x, z), z, yaw);
  f.upright('postbox', [0, .79, 0], .295, 1.55, { sides: 24, cast: true, floor: 0, crown: 1.55 });
  f.upright('postbox', [0, 1.59, 0], .309, .128, { sides: 26, cast: true, shade: .90 });
  f.upright('rust', [0, .12, 0], .316, .224, { sides: 23, cast: true });
  f.box('postbox', [0, 1.25, .271], [.392, .22, .111], { cast: true, shade: .81 });
  f.box('dark', [0, 1.28, .334], [.296, .057, .035], { shade: .75 });
  f.box('paper', [0, 1.122, .297], [.157, .078, .013], { shade: .67 });
  kit.block(f.at(0, .78, 0), [.65, 1.58, .65], yaw, { cylinder: true, tag: 'postbox', noCamera: true });
}

export function roadsideProps(kit) {
  const random = rng(1557);
  for (const side of [-1, 1]) for (let z = 45; z >= -36; z -= .88) {
    const x = side * (4.5 + .24 + random() * .032);
    if ((z > 5 && z < 10 && side > 0) || (side < 0 && z > -17.3 && z < -10.4)) continue;
    const y = getLandY(x, z) + .027;
    if (random() < .55) kit.instBox('stone', [x, y, z], [.39, .076, .80], (random() - .5) * .062, paletteShade(random, .61, .96));
    else {
      kit.instBox('dark', [x, y - .015, z], [.39, .050, .81], 0, paletteShade(random, .67, .89));
      for (let n = -3; n <= 3; n++) kit.instBox('rail', [x, y + .021, z + n * .106], [.36, .028, .063], 0, paletteShade(random, .65, 1.06));
    }
  }
  postbox(kit, -5.14, 12.05, Math.PI * .29);
  postbox(kit, 9.93, -41.3, .14);
  bicycle(kit, -5.45, 29.04, Math.PI * .55);
  bicycle(kit, 5.27, -3.63, -Math.PI * .51, 'greenTin');
  bicycle(kit, 8.61, 37.0, .26, 'rust');
  const positions = [[-5.47, 37.15, 1.48], [5.21, 20.27, -1.50], [-5.44, -4.53, 1.66],
    [6.07, -20.36, -1.52], [12.8, -43.0, -.26], [-13.0, -51.72, .24], [-7.78, 60.35, .15]];
  positions.forEach(([x, z, yaw], i) => {
    const f = new Facade(kit, x, getLandY(x, z), z, yaw);
    crate(f, .14, .028, .14, .67, .61, .55, (random() - .5) * .30);
    crate(f, -.36, .024, .04, .56, .394, .44, -.17);
    if (i % 3 === 0) crate(f, .10, .631, .16, .43, .33, .37, .096);
  });
}
