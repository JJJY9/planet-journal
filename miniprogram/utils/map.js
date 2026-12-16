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

// 港澳等极小区域靠容差圈（area.tiny 像素）方便点按，但在地图宽约 325px 时香港与澳门中心只隔约 3px，
// 7–8px 的容差圈会把澳门和珠三角城市（广州、东莞、佛山等）一起吞掉：
// 落在其他省份多边形内时容差圈只放宽到内核半径，落在海面等其他区域时才用完整容差圈。
const TINY_POLYGON_CORE = 3;

// 优先命中港澳等极小区域，再按省份多边形命中；返回 code 或 null
function hitArea(areas, x, y) {
  const list = areas || [];
  let poly = null;
  for (let i = 0; i < list.length; i++) {
    const area = list[i];
    if (area.tiny) continue;
    if (pointInPaths(x, y, area.paths || [])) {
      poly = area.code;
      break;
    }
  }
  // 点进极小区域自身的边界内按精确多边形命中，不受内核半径限制
  for (let i = 0; i < list.length; i++) {
    const area = list[i];
    if (area.tiny && area.center && pointInPaths(x, y, area.paths || [])) return area.code;
  }
  // 容差圈重叠时按中心最近者优先，而不是按列表顺序（香港排在澳门前面，会把澳门整块抢走）
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < list.length; i++) {
    const area = list[i];
    if (!area.tiny || !area.center) continue;
    const dx = x - area.center[0];
    const dy = y - area.center[1];
    const dist = dx * dx + dy * dy;
    const radius = poly ? Math.min(area.tiny, TINY_POLYGON_CORE) : area.tiny;
    if (dist <= radius * radius && dist < bestDist) {
      best = area;
      bestDist = dist;
    }
  }
  if (best) return best.code;
  return poly;
}

// 城市地图取景：按城市/区县轮廓自适应跨度，并限制在可展示的经纬度范围内。
// 南界放宽到南海诸岛底界（INSET_BOUNDS.latMin）：三沙市管辖范围一直到约 4°N，
// 若按全国主图的 17.5°N 裁剪，南沙区会被整块裁掉、西沙/南沙中心点也落在画布外。
const CITY_BOUNDS = { lonMin: BOUNDS.lonMin, lonMax: BOUNDS.lonMax, latMin: INSET_BOUNDS.latMin, latMax: BOUNDS.latMax };

function cityBoundsOf(points) {
  let minLon = 999;
  let maxLon = -999;
  let minLat = 999;
  let maxLat = -999;
  for (const point of points) {
    if (!point || point.length < 2) continue;
    if (point[0] < minLon) minLon = point[0];
    if (point[0] > maxLon) maxLon = point[0];
    if (point[1] < minLat) minLat = point[1];
    if (point[1] > maxLat) maxLat = point[1];
  }
  if (minLon > maxLon) return null;
  // 小城市（澳门、香港）用固定 0.5° 取景会缩成一个点，按自身跨度自适应。
  const rawMinSpan = Math.min(maxLon - minLon, maxLat - minLat);
  const pad = Math.min(0.12, Math.max(0.006, rawMinSpan * 0.06 + 0.006));
  minLon -= pad;
  maxLon += pad;
  minLat -= pad;
  maxLat += pad;
  const minSpan = Math.min(0.5, Math.max(0.12, rawMinSpan * 1.8));
  const cx = (minLon + maxLon) / 2;
  const cy = (minLat + maxLat) / 2;
  if (maxLon - minLon < minSpan) {
    minLon = cx - minSpan / 2;
    maxLon = cx + minSpan / 2;
  }
  if (maxLat - minLat < minSpan) {
    minLat = cy - minSpan / 2;
    maxLat = cy + minSpan / 2;
  }
  return {
    lonMin: Math.max(CITY_BOUNDS.lonMin, minLon),
    lonMax: Math.min(CITY_BOUNDS.lonMax, maxLon),
    latMin: Math.max(CITY_BOUNDS.latMin, minLat),
    latMax: Math.min(CITY_BOUNDS.latMax, maxLat)
  };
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

// 首页地图点按后的城市光点命中：
// - 落点在某个省份多边形内（code 非空）：只认该省的光点（14px），港澳容差圈附近则比较光点与港澳中心谁更近；
// - 落点不在任何省份多边形内（code 为空）：厦门、东方、三沙等海岛城市的光点画在省界外，
//   点在光点附近 9px 内仍应打开城市。
const CITY_TAP_RADIUS = 14;
const ANY_CITY_TAP_RADIUS = 9;

function pickCityOnTap(points, code, x, y, tinyDist) {
  const list = points || [];
  let nearestAny = null;
  let bestAny = ANY_CITY_TAP_RADIUS * ANY_CITY_TAP_RADIUS;
  let nearestCode = null;
  let bestCode = CITY_TAP_RADIUS * CITY_TAP_RADIUS;
  for (let i = 0; i < list.length; i++) {
    const point = list[i];
    const dx = point.x - x;
    const dy = point.y - y;
    const dist = dx * dx + dy * dy;
    if (dist < bestAny) {
      bestAny = dist;
      nearestAny = point;
    }
    if (code && point.code === code && dist < bestCode) {
      bestCode = dist;
      nearestCode = point;
    }
  }
  if (!code) return nearestAny;
  let city = nearestCode;
  if ((code === 'HK' || code === 'MO') && nearestAny && nearestAny.code !== code) {
    if (tinyDist == null || bestAny <= tinyDist) city = nearestAny;
  }
  return city;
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

// 从触摸事件提取相对画布的坐标；缺少 x/y 时按 clientX/pageX 与画布 rect 换算
function touchPoint(e, rect) {
  if (!e) return null;
  const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
  if (!touch) return null;
  let x = touch.x;
  let y = touch.y;
  if ((x == null || y == null) && rect) {
    const clientX = touch.clientX != null ? touch.clientX : touch.pageX;
    const clientY = touch.clientY != null ? touch.clientY : touch.pageY;
    if (clientX != null && clientY != null) {
      x = clientX - rect.left;
      y = clientY - rect.top;
    }
  }
  if (x == null || y == null) return null;
  return { x: x, y: y };
}

// 轻点判定：起止位移不超过阈值才算点按，避免页面滚动或拖动时误触地图跳转
function isTap(start, end, maxDistance) {
  if (!start || !end) return false;
  const limit = maxDistance == null ? 10 : maxDistance;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  return dx * dx + dy * dy <= limit * limit;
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
  cityBoundsOf,
  pickCityOnTap,
  hitCity,
  touchPoint,
  isTap,
  DIRECTIONS,
  DIRECTION_CENTER,
  directionOf
};
