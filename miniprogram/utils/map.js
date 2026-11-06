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
  hitCity
};
