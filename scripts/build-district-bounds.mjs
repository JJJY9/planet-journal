// 生成地级市下辖区县边界，供城市页绘制区县分界。
// 已弃用：正式地图数据请用 scripts/build-tianditu-map.mjs（天地图官方数据，GS(2024)0650号）。
// 重跑本脚本会用 DataV 边界覆盖 district-bounds.js。
// 用法：node scripts/build-district-bounds.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'miniprogram', 'packageCity', 'data', 'district-bounds.js');
const prefData = require(path.join(ROOT, 'miniprogram', 'data', 'cn-prefectures.js'));
const MUNI = { '22': '110000', '28': '120000', '23': '310000', '33': '500000' };
const SPECIAL_ADCODE = { HK: '810000', MO: '820000' };
// DataV 个别区县用的是旧称/汇总名，与 cn-prefectures 的区县名对齐。
const FEATURE_NAME_ALIAS = { '海西蒙古族藏族自治州直辖': '大柴旦行政委员会' };
// 只重建指定省份（如 node scripts/build-district-bounds.mjs HK MO），其余保留现有数据。
const only = process.argv.slice(2).filter(Boolean);
const TOLERANCE = 0.012;
const MAX_POINTS = 30;

function distanceToSegment(point, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(point[0] - a[0], point[1] - a[1]);
  let t = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy);
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(point[0] - (a[0] + t * dx), point[1] - (a[1] + t * dy));
}

function simplify(points, tolerance) {
  if (points.length <= 2) return points;
  let maxDistance = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const distance = distanceToSegment(points[i], points[0], points[points.length - 1]);
    if (distance > maxDistance) {
      maxDistance = distance;
      index = i;
    }
  }
  if (maxDistance > tolerance) {
    const left = simplify(points.slice(0, index + 1), tolerance);
    const right = simplify(points.slice(index), tolerance);
    return left.slice(0, -1).concat(right);
  }
  return [points[0], points[points.length - 1]];
}

async function fetchJson(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      return await res.json();
    } catch (e) {
      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
  return null;
}

const tasks = [];
for (const provinceCode of Object.keys(prefData)) {
  if (provinceCode === 'TW') continue;
  if (only.length && only.indexOf(provinceCode) < 0) continue;
  const specialAdcode = SPECIAL_ADCODE[provinceCode];
  for (const pref of prefData[provinceCode]) {
    if (pref.direct) continue;
    if (!specialAdcode && (!pref.districts || !pref.districts.length)) continue;
    const adcode = specialAdcode || MUNI[provinceCode] || pref.adcode;
    if (adcode) tasks.push({ provinceCode, pref, adcode });
  }
}

let out = {};
if (only.length && fs.existsSync(OUT)) {
  out = JSON.parse(JSON.stringify(require(OUT)));
}
let done = 0;
let failed = 0;
async function build(task) {
  const data = await fetchJson('https://geo.datav.aliyun.com/areas_v3/bound/' + task.adcode + '_full.json');
  if (!data || !data.features) {
    failed++;
    console.log('missing district geometry', task.provinceCode, task.pref.name, task.adcode);
    return;
  }
  const list = [];
  for (const feature of data.features) {
    const rawName = feature.properties && feature.properties.name;
    const name = rawName && (FEATURE_NAME_ALIAS[rawName] || rawName);
    const geometry = feature.geometry;
    if (!name || !geometry) continue;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    if (!Array.isArray(polygons)) continue;
    const rings = [];
    for (const polygon of polygons) {
      for (const ring of polygon) {
        if (!ring || ring.length < 4) continue;
        let simplified = simplify(ring, TOLERANCE);
        if (simplified.length < 4) simplified = simplify(ring, TOLERANCE / 6);
        if (simplified.length > MAX_POINTS) simplified = simplify(ring, TOLERANCE * 2.5);
        if (simplified.length < 4) continue;
        const flat = [];
        for (const point of simplified) flat.push(Number(point[0].toFixed(2)), Number(point[1].toFixed(2)));
        rings.push(flat);
      }
    }
    if (rings.length) list.push({ name: name, rings: rings });
  }
  if (list.length) {
    if (!out[task.provinceCode]) out[task.provinceCode] = {};
    out[task.provinceCode][task.pref.name] = list;
  } else {
    console.log('empty district geometry', task.provinceCode, task.pref.name, task.adcode);
  }
  done++;
}

let cursor = 0;
async function worker() {
  while (cursor < tasks.length) {
    const task = tasks[cursor++];
    try {
      await build(task);
    } catch (e) {
      failed++;
    }
    if ((done + failed) % 40 === 0) console.log('progress', done, failed);
  }
}

console.log('district boundary tasks:', tasks.length);
await Promise.all(Array.from({ length: 8 }, worker));
const text = '// 地级市下辖区县边界（DataV GeoAtlas，简化后用于城市页示意，非标准地图）。\n' +
  '// 由 scripts/build-district-bounds.mjs 生成。\n' +
  'module.exports = ' + JSON.stringify(out) + ';\n';
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, text);
console.log('done', done, 'failed', failed, 'bytes', Buffer.byteLength(text), 'KB', (Buffer.byteLength(text) / 1024).toFixed(1));
