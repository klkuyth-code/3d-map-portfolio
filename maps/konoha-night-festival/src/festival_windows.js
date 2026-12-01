import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const RAD = Math.PI / 180;

export const WINDOW_APERTURES = {
  ichiraku_ramen: [
    [0, -.071, .704, .131, .105, 3, 3], [0, .081, .704, .127, .105, 3, 3],
    [90, .081, .70, .18, .104, 4, 3], [-90, -.098, .70, .17, .100, 4, 3],
  ],
  konoha_shop: [
    [0, -.067, .612, .107, .076, 2, 2], [0, .067, .612, .107, .076, 2, 2],
    [0, -.197, .197, .101, .108, 2, 2], [0, .196, .197, .102, .108, 2, 2],
    [90, .004, .198, .174, .096, 4, 2], [-90, -.004, .198, .170, .096, 4, 2],
  ],
  konoha_cylinder_apt: [
    ...[0, 126, 180, 234].map(angle => [angle, 0, .599, .081, .059, 2, 2]),
    ...[52, 126, 180, 234, 308].map(angle => [angle, 0, .371, .092, .067, 2, 2]),
    ...[126, 180, 234].map(angle => [angle, 0, .164, .070, .040, 2, 1]),
  ],
  hokage_mansion: [
    ...[-.545, -.415, .414, .544].map(x => [0, x, .231, .078, .041, 3, 2]),
    ...[-.412, .413].map(x => [0, x, .417, .094, .053, 3, 2]),
    ...[90, -90].flatMap(angle => [
      ...[-.46, -.277, -.097, .088, .278, .456].map(x => [angle, x, .230, .109, .041, 3, 2]),
      ...[-.376, -.162, .071, .287].map(x => [angle, x, .417, .13, .048, 4, 2]),
      ...[-.132, .137].map(x => [angle, x, .605, .142, .060, 4, 2]),
    ]),
  ],
};

function paperMap(columns, rows) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const paper = ctx.createRadialGradient(64, 62, 6, 64, 52, 86);
  paper.addColorStop(0, '#FFF6D8');
  paper.addColorStop(.38, '#FFD98E');
  paper.addColorStop(.78, '#E99B44');
  paper.addColorStop(1, '#B85F24');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 128, 96);
  // Subtle dark inner top shadow to simulate interior room depth behind shoji paper.
  const topShade = ctx.createLinearGradient(0, 0, 0, 30);
  topShade.addColorStop(0, '#3D1A1066');
  topShade.addColorStop(1, '#3D1A1000');
  ctx.fillStyle = topShade;
  ctx.fillRect(0, 0, 128, 30);
  ctx.fillStyle = '#2B1510';
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#1E0F0B';
  ctx.strokeRect(2, 2, 124, 92);
  for (let i = 1; i < columns; i++) ctx.fillRect(i * 128 / columns - 2.4, 0, 4.8, 96);
  for (let j = 1; j < rows; j++) ctx.fillRect(0, j * 96 / rows - 2.1, 128, 4.2);
  for (let i = 0; i < 64; i++) {
    ctx.fillStyle = i % 5 ? '#9A512214' : '#FFF7E228';
    ctx.fillRect((i * 111 + 3) % 127, 3, 1, 90);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function makeFestivalWindows(models) {
  const ray = new THREE.Raycaster();
  const vector = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const limits = new THREE.Vector3();
  const orientation = new THREE.Euler();
  const patterns = new Map();
  const physical = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const details = new Map();
  const hues = ['#FF9830', '#FFA84A', '#FF902C', '#FFB15C'];
  const intensity = [1.78, 1.52, 1.88, 1.32];

  function material(columns, rows, index) {
    const pattern = columns + '/' + rows;
    if (!patterns.has(pattern)) patterns.set(pattern, { map: paperMap(columns, rows), materials: [] });
    const spec = patterns.get(pattern);
    if (!spec.materials[index]) {
      const lamp = new THREE.MeshStandardMaterial({
        name: 'Amber lattice paper',
        color: index < 4 ? '#BF967D' : '#655C62', roughness: .96, map: spec.map,
        emissive: hues[index] ?? '#101B39', emissiveMap: spec.map, emissiveIntensity: intensity[index] ?? .04,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      });
      spec.materials[index] = lamp;
    }
    return spec.materials[index];
  }

  for (const [key, windows] of Object.entries(WINDOW_APERTURES)) {
    const sources = models.get(key).map(part => new THREE.Mesh(part.geometry, physical));
    const layers = windows.map(([angle, x, y, w, h, columns, rows]) => {
      const yaw = angle * RAD;
      normal.set(Math.sin(yaw), 0, Math.cos(yaw));
      vector.set(Math.cos(yaw) * x, y, -Math.sin(yaw) * x);
      ray.set(vector.clone().addScaledVector(normal, 2), normal.clone().negate());
      const hit = ray.intersectObjects(sources, false).find(point => Math.abs(point.normal?.dot(normal) ?? 0) > .35);
      if (!hit) return null;
      vector.copy(hit.point).addScaledVector(normal, .0015);
      const thickness = key === 'konoha_cylinder_apt' ? .055 : .077;
      limits.set(w, h, thickness);
      orientation.set(0, yaw, 0);
      const geometries = sources.map(mesh => new DecalGeometry(mesh, vector, orientation, limits))
        .filter(geometry => geometry.attributes.position.count > 0);
      if (!geometries.length) return null;
      return { geometry: geometries.length === 1 ? geometries[0] : mergeGeometries(geometries), columns, rows };
    }).filter(Boolean);
    details.set(key, layers);
  }

  const batches = new Map();
  return {
    add(group, site, index) {
      const layers = details.get(site.key);
      if (!layers) return 0;
      group.updateMatrix();
      let lit = 0;
      for (const [i, shape] of layers.entries()) {
        const phase = (i * 7 + index * 11) % 23;
        const style = phase > 19 && site.row !== 0 ? 4 : phase % 4;
        const matte = material(shape.columns, shape.rows, style);
        const key = [matte.id, Math.floor((site.position[0] + 10) / 25), Math.floor(site.position[2] / 25)].join('/');
        if (!batches.has(key)) batches.set(key, { matte, glowing: style < 4, panels: [] });
        batches.get(key).panels.push(shape.geometry.clone().applyMatrix4(group.matrix));
        if (style < 4) lit++;
      }
      return lit;
    },
    mount(scene) {
      for (const { matte, glowing, panels } of batches.values()) {
        const geometry = panels.length === 1 ? panels[0] : mergeGeometries(panels);
        if (panels.length > 1) panels.forEach(panel => panel.dispose());
        const mesh = new THREE.Mesh(geometry, matte);
        mesh.userData.bloom = glowing;
        mesh.userData.sign = true;
        mesh.renderOrder = 1;
        scene.add(mesh);
      }
    },
  };
}
