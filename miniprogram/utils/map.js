// 中国省级地图的投影与命中测试（纯逻辑，便于测试）
const MAP = require('../data/cn-map');

const BOUNDS = { lonMin: 73, lonMax: 135.5, latMin: 17.5, latMax: 54 };
const INSET_BOUNDS = { lonMin: 105, lonMax: 125, latMin: 2, latMax: 25 };

function makeView(bounds, width, height, padding) {
  const midLat = ((bounds.latMin + bounds.latMax) / 2) * Math.PI / 180;
  const cosLat = Math.cos(midLat);
  const worldW = (bounds.lonMax - bounds.lonMin) * cosLat;
  const worldH = bounds.latMax - bounds.latMin;
  const scale = Math.min((width - padding * 2) / worldW, (height - padding * 2) / worldH);
  return {
    bounds: bounds,
    cosLat: cosLat,
    scale: scale,
    offsetX: (width - worldW * scale) / 2,
    offsetY: (height - worldH * scale) / 2
  };
}

function project(lon, lat, view) {
  return [
    view.offsetX + (lon - view.bounds.lonMin) * view.cosLat * view.scale,
    view.offsetY + (view.bounds.latMax - lat) * view.scale
  ];
}

function pathsFor(feature, view) {
  const out = [];
  for (let i = 0; i < feature.rings.length; i++) {
    const flat = feature.rings[i];
    const path = [];
    for (let j = 0; j < flat.length; j += 2) {
      path.push(project(flat[j], flat[j + 1], view));
    }
    if (path.length >= 3) out.push(path);
  }
  return out;
}

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPaths(x, y, paths) {
  for (let i = 0; i < paths.length; i++) {
    if (pointInRing(x, y, paths[i])) return true;
  }
  return false;
}

// 优先命中港澳等极小区域，再按省份多边形命中；返回 code 或 null
function hitArea(areas, x, y) {
  const list = areas || [];
  for (let i = 0; i < list.length; i++) {
    const area = list[i];
    if (!area.tiny || !area.center) continue;
    const dx = x - area.center[0];
    const dy = y - area.center[1];
    if (dx * dx + dy * dy <= area.tiny * area.tiny) return area.code;
  }
  for (let i = 0; i < list.length; i++) {
    if (pointInPaths(x, y, list[i].paths || [])) return list[i].code;
  }
  return null;
}

const DIRECTIONS = [
  { id: 'north', name: '北部', short: '北', angle: 90 },
  { id: 'northeast', name: '东北部', short: '东北', angle: 45 },
  { id: 'east', name: '东部', short: '东', angle: 0 },
  { id: 'southeast', name: '东南部', short: '东南', angle: -45 },
  { id: 'south', name: '南部', short: '南', angle: -90 },
  { id: 'southwest', name: '西南部', short: '西南', angle: -135 },
  { id: 'west', name: '西部', short: '西', angle: 180 },
  { id: 'northwest', name: '西北部', short: '西北', angle: 135 }
];
const DIRECTION_CENTER = { id: 'center', name: '中部', short: '中', angle: 0 };

function normalizeAngle(angle) {
  let value = angle;
  while (value > 180) value -= 360;
  while (value <= -180) value += 360;
  return value;
}

function directionOf(lon, lat, centerLon, centerLat) {
  if (lon == null || lat == null || centerLon == null || centerLat == null) return DIRECTION_CENTER;
  const dLon = (lon - centerLon) * Math.cos(centerLat * Math.PI / 180);
  const dLat = lat - centerLat;
  if (Math.sqrt(dLon * dLon + dLat * dLat) < 0.25) return DIRECTION_CENTER;
  const angle = Math.atan2(dLat, dLon) * 180 / Math.PI;
  let best = DIRECTIONS[0];
  let bestDiff = 999;
  for (let i = 0; i < DIRECTIONS.length; i++) {
    const diff = Math.abs(normalizeAngle(angle - DIRECTIONS[i].angle));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = DIRECTIONS[i];
    }
  }
  return best;
}

function hitCity(areas, x, y) {
  const list = areas || [];
  let best = null;
  let bestDistance = Infinity;
  for (let i = 0; i < list.length; i++) {
    const area = list[i];
    const dx = x - area.x;
    const dy = y - area.y;
    const distance = dx * dx + dy * dy;
    if (distance < area.radius * area.radius && distance < bestDistance) {
      best = area;
      bestDistance = distance;
    }
  }
  return best ? best.city : null;
}

module.exports = {
  MAP,
  BOUNDS,
  INSET_BOUNDS,
  makeView,
  project,
  pathsFor,
  pointInRing,
  pointInPaths,
  hitArea,
  hitCity,
  DIRECTIONS,
  DIRECTION_CENTER,
  directionOf
};
