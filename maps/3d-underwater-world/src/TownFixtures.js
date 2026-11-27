import { MathUtils, Quaternion, Vector3 } from 'three';

const up = new Vector3(0, 1, 0);
const axes = {
  x: new Vector3(1, 0, 0),
  y: up,
  z: new Vector3(0, 0, 1),
};
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const nodeKey = (name) => name.toLowerCase().replace(/[^a-z\d]/g, '');

export function findFeature(root, name, fallback) {
  const preferred = typeof name === 'string' ? nodeKey(name) : '';
  let exact;
  let approximate;
  root.traverse((node) => {
    const original = node.userData.name ?? node.name;
    if (preferred && nodeKey(original) === preferred) exact ??= node;
    else if (fallback.test(original)) approximate ??= node;
  });
  return exact ?? approximate;
}

export class TownFixtures {
  constructor(stage, world, lights) {
    this.world = world;
    this.rotation = new Quaternion();
    this.doors = [
      { name: 'DOOR_GELATO_SHOP', label: '冰淇淋铺', light: lights.get('PREVIEW_Gelateria display light') },
      { name: 'DOOR_POST_OFFICE', label: '贝壳邮局', light: lights.get('PREVIEW_Post office lantern glow') },
    ].map((door) => {
      const hinge = stage.getObjectByName(door.name);
      const side = hinge.userData.hingeSide === 'left' ? 1 : -1;
      const center = hinge.localToWorld(new Vector3(hinge.userData.clearWidth * 0.5 * side, 0, 0));
      return { ...door, hinge, center, closed: hinge.quaternion.clone(), amount: 0, timer: 0,
        baseLight: door.light?.intensity ?? 0 };
    });
    this.scooter = stage.getObjectByName('ANCHOR_SCOOTER');
    this.scooterCenter = this.scooter.getWorldPosition(new Vector3());
    this.scooterModel = stage.getObjectByName('FALLBACK_SCOOTER');
    this.fallbackPropeller = stage.getObjectByName('SCOOTER_PROPELLER');
    this.fallbackPropellerBase = this.fallbackPropeller.quaternion.clone();
    this.propellerAngle = 0;
    this.propellerSpeed = 0;
    this.scooterTimer = 0;
    this.scooterActive = false;
    this.seahorse = stage.getObjectByName('ANCHOR_SEAHORSE');
    this.seahorseModel = stage.getObjectByName('FALLBACK_SEAHORSE');
    const basin = stage.getObjectByName('PLAZA_FOUNTAIN_BASIN');
    this.fountainMedallion = basin.children.find((node) => node.userData.name === 'Anchor medallion at pool center');
  }

  setScooter(asset, spec) {
    this.scooterAsset = asset;
    this.scooterModel.visible = !asset;
    this.externalPropeller = asset && findFeature(asset.asset, spec.propellerNode, /propell?er|screw|thruster/i);
    this.externalPropellerBase = this.externalPropeller?.quaternion.clone();
    this.scooterSpec = spec;
  }

  setSeahorse(asset, spec) {
    this.seahorseAsset = asset;
    this.seahorseModel.visible = !asset;
    this.mouth = asset && findFeature(asset.asset, spec.mouthNode, /mouth|nozzle|spout/i);
    this.seahorseSpec = spec;
    if (this.fountainMedallion) {
      this.fountainMedallion.visible = true;
      asset?.asset.traverse((object) => {
        if (object.userData.integratedPlinth) this.fountainMedallion.visible = false;
      });
    }
  }

  update(dt, player, active, interact) {
    let nearby = null;
    let nearest = Infinity;
    let doorsMoved = false;
    for (const door of this.doors) {
      const range = distance(door.center, player.position);
      if (active && range < 2.35 && range < nearest) {
        nearest = range;
        nearby = door;
      }
      door.timer = Math.max(0, door.timer - dt);
      if (active && range < 1.66) door.timer = Math.max(door.timer, 0.72);
    }
    const scooterRange = distance(this.scooterCenter, player.position);
    if (active && scooterRange < 1.95 && scooterRange < nearest) nearby = 'scooter';
    if (interact && nearby && nearby !== 'scooter') nearby.timer = 2.7;
    if (active && scooterRange < 1.52) this.scooterTimer = Math.max(this.scooterTimer, 0.95);
    if (interact && nearby === 'scooter') this.scooterTimer = 2.35;

    for (const door of this.doors) {
      const desired = door.timer > 0 ? 1 : 0;
      let amount = MathUtils.damp(door.amount, desired, desired ? 12.0 : 6.5, dt);
      if (Math.abs(amount - desired) < 0.002) amount = desired;
      if (amount !== door.amount) {
        door.hinge.quaternion.copy(door.closed).multiply(this.rotation.setFromAxisAngle(up,
          door.hinge.userData.openAngleY * amount));
        this.world.syncDoors();
        if (this.world.capsuleContact(player.position, player.radius, player.height, door.hinge)) {
          door.hinge.quaternion.copy(door.closed).multiply(this.rotation.setFromAxisAngle(up,
            door.hinge.userData.openAngleY * door.amount));
          this.world.syncDoors();
        } else {
          door.amount = amount;
          doorsMoved = true;
        }
      }
      if (door.light) door.light.intensity = door.baseLight * (1 + 0.32 * door.amount);
    }

    this.scooterTimer = Math.max(0, this.scooterTimer - dt);
    this.scooterActive = this.scooterTimer > 0;
    this.propellerSpeed = MathUtils.damp(this.propellerSpeed, this.scooterActive ? 22 : 0.85, 6, dt);
    this.propellerAngle = (this.propellerAngle + this.propellerSpeed * dt) % (Math.PI * 2);
    if (!this.scooterAsset) {
      this.fallbackPropeller.quaternion.copy(this.fallbackPropellerBase).multiply(
        this.rotation.setFromAxisAngle(axes.x, this.propellerAngle));
    } else if (this.externalPropeller) {
      this.externalPropeller.quaternion.copy(this.externalPropellerBase).multiply(
        this.rotation.setFromAxisAngle(axes[this.scooterSpec.propellerAxis] ?? axes.x, this.propellerAngle));
    }
    const hint = nearby === 'scooter' ? 'E 启动气泡小摩托'
      : nearby ? `E 推开${nearby.label}的门` : '';
    return { hint, doorsMoved };
  }

  scooterNozzle(position, direction) {
    const nozzle = this.scooterAsset ? this.externalPropeller : this.fallbackPropeller;
    this.scooter.updateWorldMatrix(true, false);
    if (nozzle) nozzle.getWorldPosition(position);
    else this.scooter.localToWorld(position.fromArray(this.scooterSpec?.bubbleOffset ?? [0.90, 0.49, 0]));
    direction.fromArray(this.scooterSpec?.bubbleDirection ?? [1, 0.15, 0]).transformDirection(this.scooter.matrixWorld);
    position.addScaledVector(direction, 0.07);
  }

  fountainNozzle(position, direction) {
    this.seahorse.updateWorldMatrix(true, false);
    if (this.mouth) this.mouth.getWorldPosition(position);
    else this.seahorse.localToWorld(position.fromArray(this.seahorseAsset
      ? this.seahorseSpec?.mouthOffset ?? [0, 2.15, 0.60] : [0.60, 2.15, 0.018]));
    direction.fromArray(this.seahorseAsset
      ? this.seahorseSpec?.sprayDirection ?? [0, 0.36, 1] : [1, 0.13, 0]).transformDirection(this.seahorse.matrixWorld);
  }
}
