// 国家 3D 场景的纯计算：经纬度映射、城市聚合、投影与拾取（可在 Node 中测试）
const DEG = Math.PI / 180;
const CITIES = require('../data/cities');

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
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

  const dataset = CITIES[country.id] || [];
  const matches = dataset.map(() => []);
  const unmatched = [];

  function nameMatches(v, c) {
    const p = (v.place || '').trim();
    if (!p) return false;
    return p === c.z || p === c.n || (c.n && p.toLowerCase() === String(c.n).toLowerCase());
  }

  for (let vi = 0; vi < visits.length; vi++) {
    const v = visits[vi];
    if (v.lon == null || v.lat == null) continue;
    let idx = -1;
    for (let ci = 0; ci < dataset.length; ci++) {
      if (nameMatches(v, dataset[ci])) {
        idx = ci;
        break;
      }
    }
    if (idx < 0) {
      let bestD = 0.25;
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
    let date = '';
    for (let mi = 0; mi < matched.length; mi++) {
      const v = matched[mi];
      photos.push.apply(photos, v.photos || []);
      if ((v.date || '') > date) date = v.date;
    }
    cities.push({
      place: matched.length && matched[0].place ? matched[0].place : (c.z || c.n),
      nameEn: c.n,
      lon: c.lon,
      lat: c.lat,
      x: p[0],
      y: p[1],
      visits: matched.length,
      photos,
      date,
      lit: matched.length > 0,
      cap: !!c.cap,
      landmark: c.lm || { t: 'generic' },
      seed: hashString(country.id + '|' + c.n),
      photo: photos[0] || ''
    });
  }

  for (let vi = 0; vi < unmatched.length; vi++) {
    const v = unmatched[vi];
    const p = toLocal(v.lon, v.lat);
    const photos = (v.photos || []).slice();
    cities.push({
      place: v.place || '旅行足迹',
      nameEn: v.place || '',
      lon: v.lon,
      lat: v.lat,
      x: p[0],
      y: p[1],
      visits: 1,
      photos,
      date: v.date || '',
      lit: true,
      cap: false,
      landmark: { t: 'generic' },
      seed: hashString(country.id + '|' + (v.place || 'visit')),
      photo: photos[0] || ''
    });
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

module.exports = {
  DEG,
  hashString,
  buildScene,
  makeView,
  projectPoint,
  hitCity,
  lonLatToLocal
};
