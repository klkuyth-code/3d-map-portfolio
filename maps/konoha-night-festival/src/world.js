import { Kit } from './kit.js';
import { buildLandmarks, mountLandmarks } from './landmarks.js';
import { buildUtility } from './utility.js';
import { buildCliff, buildGround, buildGroundDetails } from './landscape.js';
import { plantNightForest } from './forest.js';
import { addWoodlandMist, buildFestivalBanners, encloseFestival, hangLanterns, lightFestival } from './festival.js';

export function buildWorld(scene, materials, options) {
  const kit = new Kit(scene, materials, options);
  kit.useBakedStage = Boolean(options.baked);
  buildGround(kit);
  buildLandmarks(kit, options.manifest);
  buildUtility(kit);
  encloseFestival(kit);
  kit.cliff = buildCliff(kit);
  buildGroundDetails(kit);
  kit.finish();
  if (options.models) {
    mountLandmarks(kit, options.models, options.baked);
    plantNightForest(kit);
    kit.festival = hangLanterns(kit);
    kit.waveBanners = buildFestivalBanners(scene);
    lightFestival(kit);
    addWoodlandMist(scene);
  }
  return kit;
}
