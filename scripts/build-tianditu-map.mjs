// 用天地图官方行政区划 GeoJSON（审图号 GS(2024)0650号）重建三张地图的数据：
// - miniprogram/data/cn-map.js          省级边界 + 官方境界线
// - miniprogram/data/cn-prefectures.js  地级市边界 / 区县中心点 / 区县名称对齐
// - miniprogram/packageCity/data/district-bounds.js 区县边界
// 先运行 scripts/fetch-tianditu.mjs 拉取原始数据。
// 用法：node scripts/build-tianditu-map.mjs [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, 'data-src', 'tianditu', 'raw');
const DRY = process.argv.indexOf('--dry') >= 0;

const prefectures = JSON.parse(JSON.stringify(require(path.join(ROOT, 'miniprogram', 'data', 'cn-prefectures.js'))));
const provinces = require(path.join(ROOT, 'miniprogram', 'data', 'cn-provinces.js'));

const PROVINCE_GB = {
  '01': '340000', '02': '330000', '03': '360000', '04': '320000', '05': '220000',
  '06': '630000', '07': '350000', '08': '230000', '09': '410000', '10': '130000',
  '11': '430000', '12': '420000', '13': '650000', '14': '540000', '15': '620000',
  '16': '450000', '18': '520000', '19': '210000', '20': '150000', '21': '640000',
  '22': '110000', '23': '310000', '24': '140000', '25': '370000', '26': '610000',
  '28': '120000', '29': '530000', '30': '440000', '31': '460000', '32': '510000',
  '33': '500000', HK: '810000', MO: '820000', TW: '710000'
};
const ADCODE_TO_CODE = {};
for (const code of Object.keys(PROVINCE_GB)) ADCODE_TO_CODE[PROVINCE_GB[code]] = code;

const MUNICIPALITIES = { '22': true, '23': true, '28': true, '33': true };
const TW_CITY_GB = {
  '台北': '710009', '新北': '710012', '桃园': '710018', '台中': '710016',
  '台南': '710014', '高雄': '710001', '基隆': '710004', '新竹': '710019', '嘉义': '710005'
};
const FEATURE_NAME_ALIAS = { '海西蒙古族藏族自治州直辖': '大柴旦行政委员会' };
const ETHNIC = [
  '蒙古族', '蒙古', '回族', '藏族', '维吾尔族', '维吾尔', '苗族', '彝族', '壮族', '布依族',
  '侗族', '白族', '傣族', '景颇族', '傈僳族', '羌族', '土家族', '哈尼族', '朝鲜族',
  '柯尔克孜', '哈萨克族', '哈萨克', '黎族', '土族', '撒拉族', '东乡族', '裕固族', '纳西族',
  '拉祜族', '佤族', '水族', '仡佬族', '锡伯族', '达斡尔族', '鄂温克族', '鄂伦春族',
  '赫哲族', '门巴族', '珞巴族', '基诺族', '布朗族', '阿昌族', '普米族', '怒族', '德昂族',
  '独龙族', '保安族', '俄罗斯族', '塔吉克族', '塔塔尔族', '乌孜别克族', '瑶族', '畲族',
  '高山族', '仫佬族', '毛南族', '京族', '满族'
];

function normalizeName(name) {
  let value = String(name || '').trim();
  value = value.replace(/(特别行政区|维吾尔自治区|壮族自治区|回族自治区|自治区|省|市|地区|盟|林区|自治州|自治县|自治旗|县|区|旗)$/, '');
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < ETHNIC.length; i++) {
      const suffix = ETHNIC[i];
      if (value.length > suffix.length && value.endsWith(suffix)) {
        value = value.slice(0, -suffix.length);
        changed = true;
        break;
      }
    }
  }
  return value;
}

function load(key) {
  const file = path.join(RAW, key + '.json');
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function distanceToSegment(point, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(point[0] - a[0], point[1] - a[1]);
  let t = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy);
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(point[0] - (a[0] + t * dx), point[1] - (a[1] + t * dy));
}

function simplifyRing(points, tolerance) {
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
  const left = simplifyRing(points.slice(0, index + 1), tolerance);
  const right = simplifyRing(points.slice(index), tolerance);
  return left.slice(0, -1).concat(right);
}

function ringSpan(ring) {
  let minX = 999, maxX = -999, minY = 999, maxY = -999;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  return Math.max(maxX - minX, maxY - minY);
}

function compactRing(ring, tolerance, maxPoints) {
  let simplified = simplifyRing(ring, tolerance);
  if (simplified.length > maxPoints) simplified = simplifyRing(ring, tolerance * 2.5);
  if (simplified.length < 3) return [];
  const span = ringSpan(simplified);
  const decimals = span < 0.15 ? 3 : 2;
  const flat = [];
  let lastX = null;
  let lastY = null;
  for (let i = 0; i < simplified.length; i++) {
    const x = Number(simplified[i][0].toFixed(decimals));
    const y = Number(simplified[i][1].toFixed(decimals));
    if (x === lastX && y === lastY) continue;
    flat.push(x, y);
    lastX = x;
    lastY = y;
  }
  return flat.length >= 6 ? flat : [];
}

function geometryRings(geometry, tolerance, maxPoints) {
  if (!geometry) return [];
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const rings = [];
  for (let p = 0; p < polygons.length; p++) {
    const polygon = polygons[p];
    if (!Array.isArray(polygon)) continue;
    for (let r = 0; r < polygon.length; r++) {
      const ring = polygon[r];
      if (!ring || ring.length < 4) continue;
      const compact = compactRing(ring, tolerance, maxPoints);
      if (compact.length) rings.push(compact);
    }
  }
  return rings;
}

function geometryLines(geometry, tolerance, maxPoints) {
  const lines = geometry.type === 'MultiLineString' ? geometry.coordinates : [geometry.coordinates];
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.length < 2) continue;
    let simplified = simplifyRing(line, tolerance);
    if (simplified.length > maxPoints) simplified = simplifyRing(line, tolerance * 2.5);
    if (simplified.length < 2) continue;
    out.push(simplified.map((p) => [Number(p[0].toFixed(3)), Number(p[1].toFixed(3))]));
  }
  return out;
}

function flatSpan(flat) {
  let minX = 999, maxX = -999, minY = 999, maxY = -999;
  for (let i = 0; i < flat.length; i += 2) {
    if (flat[i] < minX) minX = flat[i];
    if (flat[i] > maxX) maxX = flat[i];
    if (flat[i + 1] < minY) minY = flat[i + 1];
    if (flat[i + 1] > maxY) maxY = flat[i + 1];
  }
  return Math.max(maxX - minX, maxY - minY);
}

function geometrySpan(geometry) {
  if (!geometry) return 1;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let minX = 999, maxX = -999, minY = 999, maxY = -999;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (const p of ring) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
      }
    }
  }
  if (minX > maxX) return 1;
  return Math.max(maxX - minX, maxY - minY);
}

function centerOf(feature) {
  const props = (feature && feature.properties) || {};
  if (props.lng != null && props.lat != null && props.lng !== 1) {
    return [Number(props.lng.toFixed(3)), Number(props.lat.toFixed(3))];
  }
  return null;
}

function featureByCode(features, adcode) {
  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    if (!f || !f.properties || !f.properties.gb) continue;
    if (String(f.properties.gb).slice(3) === String(adcode)) return f;
  }
  return null;
}

function featureByName(features, name) {
  const target = normalizeName(name);
  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    if (!f || !f.properties) continue;
    if (normalizeName(FEATURE_NAME_ALIAS[f.properties.name] || f.properties.name) === target) return f;
  }
  return null;
}

// ---------- 省级地图 ----------
const national = load('national');
if (!national) {
  console.error('缺少 data-src/tianditu/raw/national.json，请先运行 node scripts/fetch-tianditu.mjs');
  process.exit(2);
}

const provinceFeatures = {};
const officialProvinceByCode = {};
for (const feature of national.features) {
  const gb = feature.properties && feature.properties.gb;
  if (!gb || String(gb).length < 9) continue;
  const adcode = String(gb).slice(3);
  const code = ADCODE_TO_CODE[adcode];
  if (!code) continue;
  if (!feature.geometry || feature.geometry.type.indexOf('Polygon') < 0) continue;
  officialProvinceByCode[code] = feature;
  provinceFeatures[code] = {
    code: code,
    name: provinces.names[code] || (feature.properties && feature.properties.name) || code,
    center: centerOf(feature) || undefined,
    rings: geometryRings(feature.geometry, 0.02, 80)
  };
}
// 港澳台补充名称
for (const code of ['HK', 'MO', 'TW']) {
  if (provinceFeatures[code]) provinceFeatures[code].name = code === 'HK' ? '香港' : (code === 'MO' ? '澳门' : '台湾');
}

const lineFeatures = [];
for (const feature of national.features) {
  if (!feature.geometry || feature.geometry.type !== 'MultiLineString') continue;
  lineFeatures.push({
    code: String(feature.properties.gb).slice(3),
    name: feature.properties.name || '境界线',
    lines: geometryLines(feature.geometry, 0.01, 400)
  });
}

const seaFeature = (() => {
  const hainan = provinceFeatures['31'];
  if (!hainan) return null;
  const rings = hainan.rings.filter((ring) => flatSpan(ring) < 1.0);
  return { rings: rings };
})();

// ---------- 地级市与区县 ----------
const stats = {
  prefectures: 0,
  withBoundary: 0,
  missingBoundary: [],
  districts: 0,
  matchedDistricts: 0,
  unmatchedDistricts: [],
  points: 0
};
const districtBounds = {};

function districtFeaturesFor(code, pref, provFeatures) {
  if (code === 'MO') return [];
  if (MUNICIPALITIES[code]) return provFeatures;
  if (code === 'HK') return provFeatures;
  if (code === 'TW') {
    const gb = TW_CITY_GB[pref.name];
    const data = gb ? load('twcity-' + gb) : null;
    return (data && data.features) || [];
  }
  if (!pref.adcode) return [];
  const data = load('city-' + pref.adcode);
  return (data && data.features) || [];
}

for (const code of Object.keys(prefectures)) {
  const list = prefectures[code];
  const provData = load('prov-' + code);
  const provFeatures = (provData && provData.features) || [];
  const nationalFeature = officialProvinceByCode[code] || null;

  for (const pref of list) {
    stats.prefectures++;
    let cityFeature = null;
    if (code === 'TW') {
      cityFeature = featureByName(provFeatures, pref.name);
    } else if (MUNICIPALITIES[code] || code === 'HK' || code === 'MO') {
      cityFeature = nationalFeature;
    } else if (pref.adcode) {
      cityFeature = featureByCode(provFeatures, pref.adcode);
    }
    if (!cityFeature && pref.name) cityFeature = featureByName(provFeatures, pref.name);

    const citySpan = cityFeature ? geometrySpan(cityFeature.geometry) : 1;
    const tolerance = citySpan < 0.5 ? 0.005 : (citySpan < 2 ? 0.012 : 0.02);

    if (cityFeature && cityFeature.geometry) {
      pref.boundary = geometryRings(cityFeature.geometry, tolerance, 70);
      const center = centerOf(cityFeature);
      if (center) {
        pref.lon = center[0];
        pref.lat = center[1];
      }
    } else {
      pref.boundary = [];
      stats.missingBoundary.push(code + '|' + pref.name);
    }
    if (pref.boundary && pref.boundary.length) stats.withBoundary++;

    const districtFeatures = districtFeaturesFor(code, pref, provFeatures).filter((f) => f.geometry && f.geometry.type && f.geometry.type.indexOf('Polygon') >= 0);
    const byName = {};
    for (const f of districtFeatures) {
      const officialName = f.properties && f.properties.name;
      if (!officialName || officialName === '境界线') continue;
      const aliasName = FEATURE_NAME_ALIAS[officialName] || officialName;
      const key = normalizeName(aliasName);
      if (!byName[key]) byName[key] = [];
      byName[key].push({ feature: f, name: aliasName });
    }

    const points = [];
    const bounds = [];
    for (let i = 0; i < (pref.districts || []).length; i++) {
      const district = pref.districts[i];
      stats.districts++;
      const candidates = byName[normalizeName(district)] || [];
      let matched = null;
      for (let c = 0; c < candidates.length; c++) {
        if (candidates[c].name === district) { matched = candidates[c]; break; }
      }
      if (!matched && candidates.length === 1) matched = candidates[0];
      if (!matched) {
        points.push(null);
        stats.unmatchedDistricts.push(code + '|' + pref.name + '|' + district);
        continue;
      }
      stats.matchedDistricts++;
      const center = centerOf(matched.feature);
      points.push(center || null);
      if (center) stats.points++;
      const districtSpan = geometrySpan(matched.feature.geometry);
      const rings = geometryRings(matched.feature.geometry, districtSpan < 0.5 ? 0.004 : 0.02, 45);
      if (rings.length) bounds.push({ name: district, rings: rings });
    }
    pref.points = points;
    if (bounds.length) {
      if (!districtBounds[code]) districtBounds[code] = {};
      districtBounds[code][pref.name] = bounds;
    }
  }
}

// ---------- 输出统计 ----------
const mapOut = { source: '国家地理信息公共服务平台（天地图），审图号 GS(2024)0650号', features: Object.keys(provinceFeatures).map((code) => provinceFeatures[code]), lines: lineFeatures, sea: seaFeature };
const prefText = JSON.stringify(prefectures);
const mapText = JSON.stringify(mapOut);
const boundsText = JSON.stringify(districtBounds);
console.log('provinces', mapOut.features.length, 'lines', lineFeatures.length, 'sea rings', seaFeature ? seaFeature.rings.length : 0);
console.log('prefectures', stats.prefectures, 'with boundary', stats.withBoundary, 'missing', stats.missingBoundary.length, stats.missingBoundary.slice(0, 20));
console.log('districts', stats.districts, 'matched', stats.matchedDistricts, 'points', stats.points, 'unmatched', stats.unmatchedDistricts.length);
console.log('unmatched sample', stats.unmatchedDistricts.slice(0, 40));
if (DRY) fs.writeFileSync(path.join(ROOT, '.tmp', 'tianditu-unmatched.json'), JSON.stringify(stats.unmatchedDistricts, null, 2));
console.log('sizes KB: map', (Buffer.byteLength(mapText) / 1024).toFixed(1), 'prefectures', (Buffer.byteLength(prefText) / 1024).toFixed(1), 'district-bounds', (Buffer.byteLength(boundsText) / 1024).toFixed(1));

if (!DRY) {
  const mapHeader = '// 中国省级边界与官方境界线，由 scripts/build-tianditu-map.mjs 生成。\n' +
    '// 来源：国家地理信息公共服务平台（天地图），审图号 GS(2024)0650号。\n';
  fs.writeFileSync(path.join(ROOT, 'miniprogram', 'data', 'cn-map.js'), mapHeader + 'module.exports = ' + mapText + ';\n');
  const prefHeader = '// 省级 → 地级市/自治州/盟/地区 → 区县/县级市层级数据。\n' +
    '// 边界来源：国家地理信息公共服务平台（天地图），审图号 GS(2024)0650号；名称与统计沿用原有数据。\n' +
    '// 由 scripts/build-tianditu-map.mjs 生成。\n';
  fs.writeFileSync(path.join(ROOT, 'miniprogram', 'data', 'cn-prefectures.js'), prefHeader + 'module.exports = ' + prefText + ';\n');
  const boundsHeader = '// 地级市下辖区县边界（天地图官方数据，审图号 GS(2024)0650号）。\n' +
    '// 由 scripts/build-tianditu-map.mjs 生成。\n';
  fs.writeFileSync(path.join(ROOT, 'miniprogram', 'packageCity', 'data', 'district-bounds.js'), boundsHeader + 'module.exports = ' + boundsText + ';\n');
  console.log('written');
}
