// 生成中国省级足迹地图的紧凑边界数据。
// 已弃用：正式地图数据请用 scripts/build-tianditu-map.mjs（天地图官方数据，GS(2024)0650号）。
// 重跑本脚本会用 DataV 数据覆盖 cn-map.js。
// 用法：node scripts/build-china-map.mjs [本地 GeoJSON 路径]
// 默认从 DataV GeoAtlas 下载；生成结果提交到 miniprogram/data/cn-map.js。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_URL = 'https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json';
const OUT = path.join(ROOT, 'miniprogram', 'data', 'cn-map.js');

const SHORT = {
  '北京市': '北京',
  '天津市': '天津',
  '河北省': '河北',
  '山西省': '山西',
  '内蒙古自治区': '内蒙古',
  '辽宁省': '辽宁',
  '吉林省': '吉林',
  '黑龙江省': '黑龙江',
  '上海市': '上海',
  '江苏省': '江苏',
  '浙江省': '浙江',
  '安徽省': '安徽',
  '福建省': '福建',
  '江西省': '江西',
  '山东省': '山东',
  '河南省': '河南',
  '湖北省': '湖北',
  '湖南省': '湖南',
  '广东省': '广东',
  '广西壮族自治区': '广西',
  '海南省': '海南',
  '重庆市': '重庆',
  '四川省': '四川',
  '贵州省': '贵州',
  '云南省': '云南',
  '西藏自治区': '西藏',
  '陕西省': '陕西',
  '甘肃省': '甘肃',
  '青海省': '青海',
  '宁夏回族自治区': '宁夏',
  '新疆维吾尔自治区': '新疆',
  '台湾省': '台湾',
  '香港特别行政区': '香港',
  '澳门特别行政区': '澳门'
};

const SPECIAL_CODES = { '台湾': 'TW', '香港': 'HK', '澳门': 'MO' };
const provinces = require(path.join(ROOT, 'miniprogram', 'data', 'cn-provinces.js'));
const CODE_BY_NAME = {};
for (const code of provinces.order) CODE_BY_NAME[provinces.names[code]] = code;

function distanceToSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function simplify(points, tolerance) {
  if (points.length <= 2) return points;
  let maxDistance = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = distanceToSegment(points[i], points[0], points[points.length - 1]);
    if (d > maxDistance) {
      maxDistance = d;
      index = i;
    }
  }
  if (maxDistance <= tolerance) return [points[0], points[points.length - 1]];
  const left = simplify(points.slice(0, index + 1), tolerance);
  const right = simplify(points.slice(index), tolerance);
  return left.slice(0, -1).concat(right);
}

function ringArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(area / 2);
}

function compactRing(ring, tolerance, minArea, keepTiny) {
  if (ring.length < 4) return null;
  if (!keepTiny && ringArea(ring) < minArea) return null;
  const simplified = simplify(ring, tolerance);
  if (simplified.length < 3) return null;
  const flat = [];
  for (const point of simplified) {
    flat.push(Number(point[0].toFixed(2)), Number(point[1].toFixed(2)));
  }
  return flat.length >= 6 ? flat : null;
}

async function loadSource() {
  const arg = process.argv[2];
  if (arg) return JSON.parse(fs.readFileSync(path.resolve(process.cwd(), arg), 'utf8'));
  const res = await fetch(SOURCE_URL);
  if (!res.ok) throw new Error('GeoJSON 下载失败：' + res.status);
  return res.json();
}

const geo = await loadSource();
const features = [];
for (const feature of geo.features) {
  const fullName = (feature.properties && feature.properties.name) || '';
  const shortName = SHORT[fullName] || '';
  const isSea = !fullName;
  const code = isSea ? 'JD' : (CODE_BY_NAME[shortName] || SPECIAL_CODES[shortName] || '');
  if (!code) continue;
  const rings = [];
  const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  for (const polygon of polygons) {
    const outer = polygon[0];
    const flat = compactRing(outer, 0.04, 0.001, isSea);
    if (flat) rings.push(flat);
  }
  if (!rings.length) continue;
  const center = feature.properties.centroid || feature.properties.center || null;
  features.push({
    code,
    name: shortName,
    center: center ? [Number(center[0].toFixed(2)), Number(center[1].toFixed(2))] : null,
    rings
  });
}

features.sort((a, b) => {
  if (a.code === 'JD') return 1;
  if (b.code === 'JD') return -1;
  return a.code.localeCompare(b.code);
});

const text = '// 中国省级边界数据，由 scripts/build-china-map.mjs 生成。\n' +
  '// 开发占位数据，来源 DataV GeoAtlas，正式提审前必须替换为标准地图并完成审图。\n' +
  'module.exports = ' + JSON.stringify({ source: SOURCE_URL, features }) + ';\n';
fs.writeFileSync(OUT, text);
console.log('features', features.length, 'bytes', Buffer.byteLength(text), 'KB', (Buffer.byteLength(text) / 1024).toFixed(1));
console.log('codes', features.map((f) => f.code).join(','));
