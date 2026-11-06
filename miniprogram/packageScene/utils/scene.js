// 国家 3D 场景的纯计算：经纬度映射、城市聚合、投影与拾取（可在 Node 中测试）
const DEG = Math.PI / 180;
const CITIES = require('../data/cities');
const landmarks = require('./landmarks');
const FALLBACK_CITIES = {
  XNC: [[33.32, 35.34, '尼科西亚']],
  XSO: [[44.06, 9.56, '哈尔格萨']],
  XKX: [[21.17, 42.66, '普里什蒂纳']]
};

const GENERIC_TYPES = ['tower', 'dome', 'skyscraper', 'pagoda', 'palace', 'castle', 'arch', 'bridge'];
const CN_GENERIC_TYPES = ['pagoda', 'palace', 'arch', 'pavilion', 'tower', 'temple', 'academy', 'bridge'];

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function genericLandmarkType(name, countryId) {
  const types = String(countryId) === '156' ? CN_GENERIC_TYPES : GENERIC_TYPES;
  return types[hashString(String(name || '')) % types.length];
}

// 城市数据是紧凑数组：[经度, 纬度, 显示名] 或 [经度, 纬度, 显示名, 地标名, 地标类型]
function readCity(rec, countryId) {
  let city;
  if (Array.isArray(rec)) {
    city = {
      lon: rec[0],
      lat: rec[1],
      name: rec[2] || '',
      landmark: rec[3] ? { z: rec[3], t: rec[4] || 'generic' } : null
    };
  } else {
    city = {
      lon: rec.lon,
      lat: rec.lat,
      name: rec.z || rec.n || '',
      landmark: rec.lm || null
    };
  }
  const rawLandmark = city.landmark;
  city.landmark = landmarks.landmarkFor(
    countryId,
    city.name,
    rawLandmark && rawLandmark.z,
    rawLandmark && rawLandmark.t
  );
  return city;
}

function ringBox(flat) {
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (let i = 0; i < flat.length; i += 2) {
    if (flat[i] < minX) minX = flat[i];
    if (flat[i] > maxX) maxX = flat[i];
    if (flat[i + 1] < minY) minY = flat[i + 1];
    if (flat[i + 1] > maxY) maxY = flat[i + 1];
  }
  return [minX, minY, maxX, maxY];
}

function boxArea(b) {
  const cosMid = Math.max(0.15, Math.cos(((b[1] + b[3]) / 2) * DEG));
  return (b[2] - b[0]) * cosMid * (b[3] - b[1]);
}

function buildScene(country, visits) {
  const raw = country.p || [];
  if (!raw.length) {
    return { rings: [], cities: [], bbox: [0, 0, 0, 0], center: [0, 0] };
  }

  // 以最大陆块为焦点，排除过远的海外领地（法国圭亚那、美国阿拉斯加等）
  const boxes = raw.map(ringBox);
  let focusIndex = 0;
  let focusArea = -1;
  for (let i = 0; i < boxes.length; i++) {
    const area = boxArea(boxes[i]);
    if (area > focusArea) {
      focusArea = area;
      focusIndex = i;
    }
  }
  const fb = boxes[focusIndex];
  const fw = fb[2] - fb[0];
  const fh = fb[3] - fb[1];
  const ex0 = fb[0] - fw * 0.6;
  const ex1 = fb[2] + fw * 0.6;
  const ey0 = fb[1] - fh * 0.6;
  const ey1 = fb[3] + fh * 0.6;

  const kept = [];
  for (let i = 0; i < raw.length; i++) {
    const b = boxes[i];
    const near = b[0] <= ex1 && b[2] >= ex0 && b[1] <= ey1 && b[3] >= ey0;
    if (near || boxArea(b) >= focusArea * 0.25) kept.push(raw[i]);
  }

  let minLon = 1e9, maxLon = -1e9, minLat = 1e9, maxLat = -1e9;
  for (let i = 0; i < kept.length; i++) {
    const b = ringBox(kept[i]);
    if (b[0] < minLon) minLon = b[0];
    if (b[2] > maxLon) maxLon = b[2];
    if (b[1] < minLat) minLat = b[1];
    if (b[3] > maxLat) maxLat = b[3];
  }

  const centerLon = (minLon + maxLon) / 2;
  const centerLat = (minLat + maxLat) / 2;
  const cosMid = Math.max(0.15, Math.cos(centerLat * DEG));
  const span = Math.max((maxLon - minLon) * cosMid, maxLat - minLat, 0.4) * 1.35;

  function toLocal(lon, lat) {
    return [((lon - centerLon) * cosMid) / span, (lat - centerLat) / span];
  }

  const rings = [];
  for (let r = 0; r < kept.length; r++) {
    const flat = kept[r];
    const out = [];
    for (let i = 0; i < flat.length; i += 2) {
      const p = toLocal(flat[i], flat[i + 1]);
      out.push(p[0], p[1]);
    }
    rings.push(out);
  }

  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    for (let i = 0; i < ring.length; i += 2) {
      if (ring[i] < minX) minX = ring[i];
      if (ring[i] > maxX) maxX = ring[i];
      if (ring[i + 1] < minY) minY = ring[i + 1];
      if (ring[i + 1] > maxY) maxY = ring[i + 1];
    }
  }
  const padX = Math.max(0.04, (maxX - minX) * 0.12);
  const padY = Math.max(0.04, (maxY - minY) * 0.12);
  function insideFocus(x, y) {
    return x >= minX - padX && x <= maxX + padX && y >= minY - padY && y <= maxY + padY;
  }

  const dataset = [];
  const rawDataset = CITIES[country.id] || FALLBACK_CITIES[country.id] || [];
  for (let ci = 0; ci < rawDataset.length; ci++) {
    const c = readCity(rawDataset[ci], country.id);
    const p = toLocal(c.lon, c.lat);
    if (!insideFocus(p[0], p[1])) continue;
    c.x = p[0];
    c.y = p[1];
    dataset.push(c);
  }
  // 110m 简化地图可能漏掉小岛（如瓦努阿图首都所在岛）；至少把首都贴到国土边缘，避免空场景
  if (!dataset.length && rawDataset.length) {
    const c = readCity(rawDataset[0], country.id);
    const p = toLocal(c.lon, c.lat);
    c.x = Math.min(maxX, Math.max(minX, p[0]));
    c.y = Math.min(maxY, Math.max(minY, p[1]));
    dataset.push(c);
  }
  const matches = dataset.map(() => []);
  const unmatched = [];

  function nameMatches(v, c) {
    const p = (v.place || '').trim();
    if (!p) return false;
    return p === c.name || (c.name && p.toLowerCase() === String(c.name).toLowerCase());
  }

  for (let vi = 0; vi < visits.length; vi++) {
    const v = visits[vi];
    let idx = -1;
    if (v.place) {
      for (let ci = 0; ci < dataset.length; ci++) {
        if (nameMatches(v, dataset[ci])) {
          idx = ci;
          break;
        }
      }
    }
    if (idx < 0) {
      if (v.lon == null || v.lat == null) {
        unmatched.push(v);
        continue;
      }
      let bestD = 0.02;
      for (let ci = 0; ci < dataset.length; ci++) {
        const c = dataset[ci];
        const dLat = Math.abs(v.lat - c.lat);
        const dLon = Math.abs(v.lon - c.lon) * Math.cos((v.lat || 0) * DEG);
        const d = Math.max(dLat, dLon);
        if (d < bestD) {
          bestD = d;
          idx = ci;
        }
      }
    }
    if (idx >= 0) matches[idx].push(v);
    else unmatched.push(v);
  }

  const cities = [];
  for (let ci = 0; ci < dataset.length; ci++) {
    const c = dataset[ci];
    const matched = matches[ci];
    const p = toLocal(c.lon, c.lat);
    const photos = [];
    const previews = [];
    const videos = [];
    let date = '';
    for (let mi = 0; mi < matched.length; mi++) {
      const v = matched[mi];
      const list = v.photos || [];
      photos.push.apply(photos, list);
      const thumbs = v.photoThumbs || {};
      for (let pi = 0; pi < list.length; pi++) previews.push(thumbs[list[pi]] || list[pi]);
      videos.push.apply(videos, v.videos || []);
      if ((v.date || '') > date) date = v.date;
    }
    cities.push({
      place: matched.length && matched[0].place ? matched[0].place : c.name,
      nameEn: c.name,
      lon: c.lon,
      lat: c.lat,
      x: c.x,
      y: c.y,
      visits: matched.length,
      photos,
      previews,
      videos,
      date,
      lit: matched.length > 0,
      cap: ci === 0,
      landmark: c.landmark || { t: genericLandmarkType(c.name, country.id) },
      seed: hashString(country.id + '|' + c.name),
      photo: previews[0] || (videos[0] && videos[0].thumb) || ''
    });
  }

  for (let vi = 0; vi < unmatched.length; vi++) {
    const v = unmatched[vi];
    const p = toLocal(v.lon, v.lat);
    if (!insideFocus(p[0], p[1])) continue;
    const photos = (v.photos || []).slice();
    const thumbs = v.photoThumbs || {};
    const previews = photos.map((path) => thumbs[path] || path);
    const videos = (v.videos || []).slice();
    cities.push({
      place: v.place || '旅行足迹',
      nameEn: v.place || '',
      lon: v.lon,
      lat: v.lat,
      x: p[0],
      y: p[1],
      visits: 1,
      photos,
      previews,
      videos,
      date: v.date || '',
      lit: true,
      cap: false,
      landmark: { t: genericLandmarkType(v.place || 'visit', country.id) },
      seed: hashString(country.id + '|' + (v.place || 'visit')),
      photo: previews[0] || (videos[0] && videos[0].thumb) || ''
    });
  }

  return {
    rings,
    cities,
    bbox: [minX, minY, maxX, maxY],
    center: [centerLon, centerLat],
    geo: {
      minLon,
      minLat,
      maxLon,
      maxLat,
      centerLon,
      centerLat,
      cosMid,
      span
    }
  };
}

function lonLatToLocal(geo, lon, lat) {
  return [
    ((lon - geo.centerLon) * geo.cosMid) / geo.span,
    (lat - geo.centerLat) / geo.span
  ];
}

function makeView(width, height, scene, opts) {
  opts = opts || {};
  const bb = scene.bbox;
  const bw = Math.max(0.02, bb[2] - bb[0]);
  const bh = Math.max(0.02, bb[3] - bb[1]);
  const pitch = (opts.pitchDeg == null ? 52 : opts.pitchDeg) * DEG;
  const yaw = (opts.yawDeg == null ? -20 : opts.yawDeg) * DEG;
  const zoom = opts.zoom == null ? 1 : opts.zoom;
  const scaleX = (width * 0.82) / bw;
  const scaleY = (height * 0.46) / Math.max(0.08, bh * Math.sin(pitch));
  const baseScale = Math.min(scaleX, scaleY);
  return {
    yaw,
    pitch,
    zoom,
    scale: baseScale * zoom,
    baseScale,
    cx: width / 2,
    cy: height * (opts.cyRatio == null ? 0.54 : opts.cyRatio),
    thickness: 0.06
  };
}

function projectPoint(x, y, z, view) {
  const cyaw = Math.cos(view.yaw);
  const syaw = Math.sin(view.yaw);
  const xr = x * cyaw - y * syaw;
  const yr = x * syaw + y * cyaw;
  const sx = view.cx + xr * view.scale;
  const sy = view.cy - (yr * Math.sin(view.pitch) + z * Math.cos(view.pitch)) * view.scale;
  return [sx, sy, yr];
}

function hitCity(points, x, y, maxDist) {
  let best = null;
  let bestD = maxDist == null ? 34 : maxDist;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const dx = p.sx - x;
    const dy = p.sy - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// 在当前视图下把城市铺到屏幕上：按优先级逐个放，和已放地标保持最小像素间距。
// 点亮过的城市必定保留，其余城市能放多少放多少。
function layoutCities(scene, view, opts) {
  opts = opts || {};
  const minDist = opts.minDist == null ? 18 : opts.minDist;
  const width = opts.width || 402;
  const height = opts.height || 656;
  const pad = opts.pad == null ? minDist : opts.pad;
  const selectedPlace = opts.selectedPlace || '';
  const cities = (scene && scene.cities) || [];
  if (!cities.length) return [];

  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  const rings = (scene && scene.rings) || [];
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    for (let i = 0; i < ring.length; i += 2) {
      const p = projectPoint(ring[i], ring[i + 1], 0, view);
      if (!isFinite(p[0]) || !isFinite(p[1])) continue;
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
  }
  if (!isFinite(minX) || minX > maxX || minY > maxY) {
    minX = -pad;
    maxX = width + pad;
    minY = -pad;
    maxY = height + pad;
  }
  const bx0 = Math.max(-pad, minX - pad);
  const bx1 = Math.min(width + pad, maxX + pad);
  const by0 = Math.max(-pad, minY - pad);
  const by1 = Math.min(height + pad, maxY + pad);

  const points = [];
  for (let i = 0; i < cities.length; i++) {
    const city = cities[i];
    const p = projectPoint(city.x, city.y, 0, view);
    if (!isFinite(p[0]) || !isFinite(p[1])) continue;
    if (p[0] < bx0 || p[0] > bx1 || p[1] < by0 || p[1] > by1) continue;
    if (p[0] < -pad || p[0] > width + pad || p[1] < -pad || p[1] > height + pad) continue;
    points.push({ city, sx: p[0], sy: p[1], index: i });
  }

  points.sort((a, b) => {
    const ta = a.city.place === selectedPlace ? 0 : a.city.lit ? 1 : (a.city.cap || (a.city.landmark && a.city.landmark.z)) ? 2 : 3;
    const tb = b.city.place === selectedPlace ? 0 : b.city.lit ? 1 : (b.city.cap || (b.city.landmark && b.city.landmark.z)) ? 2 : 3;
    if (ta !== tb) return ta - tb;
    return a.index - b.index;
  });

  const cell = minDist;
  const grid = new Map();
  const accepted = [];
  const seen = new Set();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (seen.has(p.city)) continue;
    const gx = Math.floor(p.sx / cell);
    const gy = Math.floor(p.sy / cell);
    const keepAlways = p.city.place === selectedPlace || p.city.lit || p.city.cap || (p.city.landmark && p.city.landmark.z);
    let clash = false;
    if (!keepAlways) {
      for (let ix = gx - 1; ix <= gx + 1 && !clash; ix++) {
        for (let iy = gy - 1; iy <= gy + 1 && !clash; iy++) {
          const bucket = grid.get(ix + ',' + iy);
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const dx = bucket[k][0] - p.sx;
            const dy = bucket[k][1] - p.sy;
            if (dx * dx + dy * dy < minDist * minDist) {
              clash = true;
              break;
            }
          }
        }
      }
    }
    if (clash) continue;
    seen.add(p.city);
    const key = gx + ',' + gy;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push([p.sx, p.sy]);
    accepted.push(p.city);
  }
  return accepted;
}

module.exports = {
  DEG,
  hashString,
  buildScene,
  makeView,
  projectPoint,
  hitCity,
  layoutCities,
  genericLandmarkType,
  lonLatToLocal
};
