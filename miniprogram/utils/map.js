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

function firstTouch(e) {
  if (!e) return null;
  return (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || null;
}

// 记录一次触摸的关键字段，供 touchstart/touchend 使用同一份 rect 换算起止点
function snapshotTouch(e) {
  const touch = firstTouch(e);
  if (!touch) return null;
  return {
    x: touch.x,
    y: touch.y,
    clientX: touch.clientX != null ? touch.clientX : touch.pageX,
    clientY: touch.clientY != null ? touch.clientY : touch.pageY
  };
}

// 从触摸快照换算相对画布的坐标；缺少 x/y 时按 clientX/pageX 与画布 rect 换算
function touchPointOf(touch, rect) {
  if (!touch) return null;
  let x = touch.x;
  let y = touch.y;
  if ((x == null || y == null) && rect) {
    const clientX = touch.clientX;
    const clientY = touch.clientY;
    if (clientX != null && clientY != null) {
      x = clientX - rect.left;
      y = clientY - rect.top;
    }
  }
  if (x == null || y == null) return null;
  return { x: x, y: y };
}

function touchPoint(e, rect) {
  return touchPointOf(snapshotTouch(e), rect);
}

// 点按起止点换算。原生事件带画布相对 x/y 时同步返回；只有 clientX/clientY 时必须现测画布 rect：
// 初始化时测的 rect.top 会随页面滚动变化，旧 rect 会把落点整体偏移。现测为异步，结果通过 cb 回调，
// 起止两点都用新 rect 换算，位移差不受页面滚动影响。缺少查询能力（测试替身）时退回缓存的 rect。
function resolveTap(component, selector, startTouch, endTouch, cb) {
  const end = snapshotTouch(endTouch) || endTouch;
  if (!end) return null;
  const needRect = end.x == null || end.y == null || (startTouch && (startTouch.x == null || startTouch.y == null));
  if (!needRect || !component || typeof component.createSelectorQuery !== 'function') {
    const rect = component ? component.rect : null;
    return {
      start: touchPointOf(startTouch, rect),
      end: touchPointOf(end, rect)
    };
  }
  component.createSelectorQuery()
    .select(selector)
    .boundingClientRect((rect) => {
      if (component.disposed || !rect) return;
      component.rect = rect;
      cb(touchPointOf(startTouch, rect), touchPointOf(end, rect));
    })
    .exec();
  return null;
}

// 地级市中心点偶尔共用同一个官方坐标（如 双河市 与 博尔塔拉州 都是 82.221,44.708）：
// 全国/省级地图上两个光点完全重叠，点按只能命中排在前面那个，省级地图后一个城市的标签
// 也会因重叠被跳过。只把与已落点几乎完全重合的光点按固定方向轻微错开，不影响本来就近但不同的城市。
const OVERLAP_EPS = 0.25;

function spreadOverlap(points, minDist) {
  const gap = minDist == null ? 6 : minDist;
  const offsets = [
    [0, 0], [gap, 0], [-gap, 0], [0, gap], [0, -gap],
    [gap, gap], [-gap, gap], [gap, -gap], [-gap, -gap],
    [gap * 2, 0], [-gap * 2, 0], [0, gap * 2], [0, -gap * 2]
  ];
  const list = points || [];
  const placed = [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const point = list[i];
    if (!point) continue;
    let pos = null;
    for (let k = 0; k < offsets.length; k++) {
      const x = point.x + offsets[k][0];
      const y = point.y + offsets[k][1];
      let taken = false;
      for (let j = 0; j < placed.length; j++) {
        if (Math.abs(placed[j].x - x) < OVERLAP_EPS && Math.abs(placed[j].y - y) < OVERLAP_EPS) {
          taken = true;
          break;
        }
      }
      if (!taken) {
        pos = { x: x, y: y };
        break;
      }
    }
    // 偏移槽用尽时（同一点重合超过 13 个）保留原位，不能把 null 放进 placed 弄坏后续点
    if (!pos) pos = { x: point.x, y: point.y };
    placed.push(pos);
    out.push(Object.assign({}, point, pos));
  }
  return out;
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
  snapshotTouch,
  touchPoint,
  touchPointOf,
  resolveTap,
  spreadOverlap,
  isTap,
  DIRECTIONS,
  DIRECTION_CENTER,
  directionOf
};
