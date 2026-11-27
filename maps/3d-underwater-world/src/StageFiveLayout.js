import oldLayout from './config/stage25.json';
import stage5 from './config/stage5.json';

export const scale = stage5.mapScale;
export const scaledPoint = (point) => point.map((value) => value * scale);

export const zones = Object.fromEntries(Object.entries(oldLayout.zones).map(([name, zone]) => [name, {
  center: scaledPoint(zone.center), baseRadius: zone.baseRadius * scale, domeRadius: zone.domeRadius * scale,
}]));
export const tunnels = oldLayout.tunnels.map((tunnel) => ({ ...tunnel, bow: (tunnel.bow ?? 0) * scale }));
export const views = Object.fromEntries(Object.entries(oldLayout.views).map(([name, view]) => [name, view.position ? {
  ...view, position: scaledPoint(view.position), target: scaledPoint(view.target), height: view.height && view.height * scale,
} : view]));
views.overview = { ...views.overview, ...stage5.overview };
