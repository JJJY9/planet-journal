// 生成原型与小程序使用的世界地图数据
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const topo = require('world-atlas/countries-110m.json');
const { feature } = require('topojson-client');
const iso = require('i18n-iso-countries');
iso.registerLocale(require('i18n-iso-countries/langs/zh.json'));

const fc = feature(topo, topo.objects.countries);

function buildRings(geom, decimals, minPoints) {
  const polygons =
    geom.type === 'Polygon' ? [geom.coordinates] :
    geom.type === 'MultiPolygon' ? geom.coordinates : [];
  const factor = Math.pow(10, decimals);
  const rings = [];
  for (const poly of polygons) {
    for (const ring of poly) {
      const flat = [];
      let lastX = null, lastY = null;
      for (const [x, y] of ring) {
        const rx = Math.round(x * factor) / factor;
        const ry = Math.round(y * factor) / factor;
        if (rx === lastX && ry === lastY) continue;
        flat.push(rx, ry);
        lastX = rx; lastY = ry;
      }
      if (flat.length >= minPoints) rings.push(flat);
    }
  }
  return rings;
}

function bboxOf(rings) {
  let minLon = 180, maxLon = -180, minLat = 90, maxLat = -90;
  for (const flat of rings) {
    for (let i = 0; i < flat.length; i += 2) {
      const lon = flat[i], lat = flat[i + 1];
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  return [minLon, minLat, maxLon, maxLat];
}

function centerOfLargestRing(rings) {
  let best = null;
  let bestArea = -1;
  for (const flat of rings) {
    const bb = bboxOf([flat]);
    const area = Math.abs(bb[2] - bb[0]) * Math.abs(bb[3] - bb[1]);
    if (area > bestArea) { bestArea = area; best = bb; }
  }
  return best ? [(best[0] + best[2]) / 2, (best[1] + best[3]) / 2] : [0, 0];
}

const proto = [];
const mini = [];
const FALLBACK_IDS = {
  'N. Cyprus': 'XNC',
  Somaliland: 'XSO',
  Kosovo: 'XKX'
};
const FALLBACK_ZH = {
  'N. Cyprus': '北塞浦路斯',
  Somaliland: '索马里兰',
  Kosovo: '科索沃'
};

for (const f of fc.features) {
  const geom = f.geometry;
  if (!geom) continue;
  const name = (f.properties && f.properties.name) || '';
  let id = String(f.id == null ? '' : f.id);
  if (!id || id === '-99') {
    id = FALLBACK_IDS[name] || ('X' + String(100 + proto.length));
  }

  let nz = FALLBACK_ZH[name] || '';
  if (/^\d+$/.test(id)) {
    const alpha2 = iso.numericToAlpha2(id.padStart(3, '0'));
    if (alpha2) nz = iso.getName(alpha2, 'zh') || nz;
  }

  const protoRings = buildRings(geom, 2, 3);
  if (protoRings.length) proto.push({ id, n: name, p: protoRings });

  const miniRings = buildRings(geom, 1, 4);
  if (!miniRings.length) continue;
  const bb = bboxOf(miniRings);
  mini.push({
    id,
    n: name,
    nz: nz || name,
    p: miniRings,
    bb,
    c: centerOfLargestRing(miniRings)
  });
}

const protoJs = 'window.WORLD=' + JSON.stringify(proto) + ';';
fs.writeFileSync(new URL('../prototype/assets/world.js', import.meta.url), protoJs);

const miniDir = new URL('../miniprogram/data/', import.meta.url);
fs.mkdirSync(miniDir, { recursive: true });
const miniJs = 'module.exports=' + JSON.stringify(mini) + ';';
fs.writeFileSync(new URL('world.js', miniDir), miniJs);

console.log('prototype countries:', proto.length, Math.round(protoJs.length / 1024) + 'KB');
console.log('miniprogram countries:', mini.length, Math.round(miniJs.length / 1024) + 'KB');
console.log('zh sample:', mini.slice(0, 3).map(c => c.n + '→' + c.nz).join(', '));
console.log('jp:', mini.find(c => c.id === '392') && mini.find(c => c.id === '392').nz);
