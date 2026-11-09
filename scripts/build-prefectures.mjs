// 生成“省级 → 地级市/自治州/盟/地区 → 区县/县级市”层级数据（名称/统计来源）。
// 地图边界已改用 scripts/build-tianditu-map.mjs 的天地图官方数据；重跑本脚本会用 DataV 边界覆盖它。
// 来源：modood/Administrative-divisions-of-China（WTFPL）；港澳台主要城市手工补充。
// 用法：node scripts/build-prefectures.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'miniprogram', 'data', 'cn-prefectures.js');
const SOURCE_URL = 'https://raw.githubusercontent.com/modood/Administrative-divisions-of-China/master/dist/pca-code.json';
const provinces = require(path.join(ROOT, 'miniprogram', 'data', 'cn-provinces.js'));
const compact = require(path.join(ROOT, 'miniprogram', 'data', 'cn-cities.js'));
const mapData = require(path.join(ROOT, 'miniprogram', 'data', 'cn-map.js'));

const cityByCode = {};
for (const code of ['156', '158']) {
  for (const rec of compact[code] || []) {
    cityByCode[rec[2]] = { name: rec[2], lon: rec[0], lat: rec[1] };
  }
}
cityByCode['香港'] = { name: '香港', lon: 114.17, lat: 22.32 };
cityByCode['澳门'] = { name: '澳门', lon: 113.54, lat: 22.2 };

const namesByCode = {};
for (const city of Object.keys(provinces.cityProvince)) {
  const code = provinces.cityProvince[city];
  if (!namesByCode[code]) namesByCode[code] = [];
  namesByCode[code].push(city);
}

const provinceCenter = {};
for (const feature of mapData.features) {
  if (feature.code !== 'JD') provinceCenter[feature.code] = feature.center;
}
for (const code of ['HK', 'MO']) provinceCenter[code] = code === 'HK' ? [114.17, 22.32] : [113.54, 22.2];
provinceCenter.TW = [121.0, 23.7];

// 省直辖县级市在 DataV 中心点中缺失时手工补坐标，避免回退到省中心。
const DIRECT_CENTER = {
  '新星': [93.746, 42.795],
  '白杨': [82.896, 46.725]
};

const ETHNIC = ['蒙古族', '蒙古', '回族', '藏族', '维吾尔族', '维吾尔', '苗族', '彝族', '壮族', '布依族', '侗族', '白族', '傣族', '景颇族', '傈僳族', '羌族', '土家族', '哈尼族', '朝鲜族', '柯尔克孜', '哈萨克族', '哈萨克'];

function normalizePrefecture(name) {
  let value = String(name || '').replace(/市$/, '').replace(/地区$/, '').replace(/盟$/, '');
  if (value.endsWith('自治州')) {
    value = value.slice(0, -3);
    let cut = value.length;
    for (const ethnic of ETHNIC) {
      const index = value.indexOf(ethnic);
      if (index > 0 && index < cut) cut = index;
    }
    value = value.slice(0, cut);
  }
  return value;
}

function stripSuffix(name) {
  return String(name || '').replace(/(自治县|自治旗|市辖区|市|县|区|旗)$/, '');
}

const SEAT_ALIAS = {
  '24|长治': 'Changzhi',
  '26|榆林': '楡林',
  '12|襄阳': '樊城',
  '20|兴安': '乌兰浩特',
  '20|锡林郭勒': '锡林浩特',
  '20|阿拉善': '巴彦浩特',
  '05|延边': '延吉',
  '05|白山': 'Baishan',
  '15|临夏': '临夏城关镇',
  '06|海北': '浩门镇',
  '13|昌吉': '昌吉',
  '13|和田': '和田',
  '13|阿勒泰': '阿勒泰'
};

function findSeat(display, districts, provinceCode) {
  const names = namesByCode[provinceCode] || [];
  if (names.indexOf(display) >= 0) return display;
  for (const name of names) {
    if (display.indexOf(name) === 0 && name.length >= 2) return name;
  }
  for (const district of districts) {
    const base = stripSuffix(district);
    if (names.indexOf(base) >= 0) return base;
    for (const name of names) {
      if (base.indexOf(name) === 0 && name.length >= 2) return name;
    }
  }
  const alias = SEAT_ALIAS[provinceCode + '|' + display];
  if (alias && names.indexOf(alias) >= 0) return alias;
  return '';
}

function aliasesFor(name, seat, districts) {
  const set = {};
  const add = (value) => {
    if (value) set[value] = true;
    const stripped = stripSuffix(value);
    if (stripped) set[stripped] = true;
  };
  add(name);
  add(seat);
  for (const d of districts) add(d);
  return Object.keys(set);
}

const SPECIAL = {
  HK: [
    { name: '香港', seat: '香港', districts: ['中西区', '湾仔区', '东区', '南区', '油尖旺区', '深水埗区', '九龙城区', '黄大仙区', '观塘区', '荃湾区', '屯门区', '元朗区', '北区', '大埔区', '沙田区', '西贡区', '葵青区', '离岛区'] }
  ],
  MO: [
    { name: '澳门', seat: '澳门', districts: ['花地玛堂区', '花王堂区', '望德堂区', '大堂区', '风顺堂区', '嘉模堂区', '路凼填海区', '圣方济各堂区'] }
  ],
  TW: [
    { name: '台北', seat: '台北', districts: ['中正区', '大同区', '中山区', '松山区', '大安区', '万华区', '信义区', '士林区', '北投区', '内湖区', '南港区', '文山区'] },
    { name: '新北', seat: '新北', districts: ['板桥区', '三重区', '中和区', '永和区', '新庄区', '新店区', '土城区', '淡水区', '汐止区', '树林区', '芦洲区', '三峡区', '莺歌区', '泰山区', '五股区', '瑞芳区', '深坑区', '石碇区', '坪林区', '三芝区', '石门区', '八里区', '平溪区', '双溪区', '贡寮区', '金山区', '万里区', '乌来区', '林口区'] },
    { name: '桃园', seat: '桃园', districts: ['桃园区', '中坜区', '大溪区', '杨梅区', '芦竹区', '大园区', '龟山区', '八德区', '龙潭区', '平镇区', '新屋区', '观音区', '复兴区'] },
    { name: '台中', seat: '台中', districts: ['中区', '东区', '南区', '西区', '北区', '北屯区', '西屯区', '南屯区', '太平区', '大里区', '雾峰区', '乌日区', '丰原区', '后里区', '石冈区', '东势区', '和平区', '新社区', '潭子区', '大雅区', '神冈区', '大肚区', '沙鹿区', '龙井区', '梧栖区', '清水区', '大甲区', '外埔区', '大安区'] },
    { name: '台南', seat: '台南', districts: ['中西区', '东区', '南区', '北区', '安平区', '安南区', '永康区', '归仁区', '新化区', '左镇区', '玉井区', '楠西区', '南化区', '仁德区', '关庙区', '龙崎区', '官田区', '麻豆区', '佳里区', '西港区', '七股区', '将军区', '学甲区', '北门区', '新营区', '后壁区', '白河区', '东山区', '六甲区', '下营区', '柳营区', '盐水区', '善化区', '大内区', '山上区', '新市区', '安定区'] },
    { name: '高雄', seat: '高雄', districts: ['新兴区', '前金区', '苓雅区', '盐埕区', '鼓山区', '旗津区', '前镇区', '三民区', '楠梓区', '小港区', '左营区', '仁武区', '大社区', '冈山区', '路竹区', '阿莲区', '田寮区', '燕巢区', '桥头区', '梓官区', '弥陀区', '永安区', '湖内区', '凤山区', '大寮区', '林园区', '鸟松区', '大树区', '旗山区', '美浓区', '六龟区', '内门区', '杉林区', '甲仙区', '桃源区', '那玛夏区', '茂林区', '茄萣区'] },
    { name: '基隆', seat: '基隆', districts: ['仁爱区', '信义区', '中正区', '中山区', '安乐区', '暖暖区', '七堵区'] },
    { name: '新竹', seat: '新竹', districts: ['东区', '北区', '香山区'] },
    { name: '嘉义', seat: '嘉义', districts: ['东区', '西区'] }
  ]
};

async function load() {
  const arg = process.argv[2];
  if (arg) return JSON.parse(fs.readFileSync(path.resolve(process.cwd(), arg), 'utf8'));
  const res = await fetch(SOURCE_URL);
  if (!res.ok) throw new Error('区划数据下载失败 ' + res.status);
  return res.json();
}

async function fetchJson(url) {
  let data = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      data = await res.json();
      break;
    } catch (e) {
      data = null;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  return data;
}

async function cityDistrictCenters(adcode) {
  const data = await fetchJson('https://geo.datav.aliyun.com/areas_v3/bound/' + adcode + '_full.json');
  const map = {};
  for (const feature of (data && data.features) || []) {
    const props = feature.properties || {};
    if (props.name && props.center) map[props.name] = props.center;
  }
  return map;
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

function compactBoundary(geometry, tolerance) {
  const tol = tolerance == null ? 0.06 : tolerance;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const rings = [];
  for (const polygon of polygons) {
    const simplified = simplifyRing(polygon[0], tol);
    if (simplified.length < 3) continue;
    const flat = [];
    for (const point of simplified) flat.push(Number(point[0].toFixed(2)), Number(point[1].toFixed(2)));
    if (flat.length >= 6) rings.push(flat);
  }
  return rings;
}

async function cityBoundary(adcode, tolerance) {
  const data = await fetchJson('https://geo.datav.aliyun.com/areas_v3/bound/' + adcode + '.json');
  const feature = data && data.features && data.features[0];
  return feature && feature.geometry ? compactBoundary(feature.geometry, tolerance) : [];
}

async function runLimited(tasks, limit) {
  let index = 0;
  async function worker() {
    while (index < tasks.length) {
      const task = tasks[index++];
      await task();
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
}

const pca = await load();
const centers = {};
const provinceDistrictCenters = {};
const provinceFeatureBoundary = {};
for (const province of pca) {
  let ourCode = null;
  for (const code of provinces.order) {
    if (province.name.indexOf(provinces.names[code]) === 0) {
      ourCode = code;
      break;
    }
  }
  if (!ourCode) continue;
  const adcode = String(province.code || '').padStart(2, '0') + '0000';
  if (!/^\d{6}$/.test(adcode)) continue;
  const url = 'https://geo.datav.aliyun.com/areas_v3/bound/' + adcode + '_full.json';
  let data = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      data = await res.json();
      break;
    } catch (e) {
      data = null;
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }
  if (!data) {
    console.log('center fetch failed', province.name, adcode);
    continue;
  }
  const districtMap = {};
  for (const feature of data.features || []) {
    const props = feature.properties || {};
    if (!props.name || !props.center) continue;
    districtMap[props.name] = props.center;
    centers[ourCode + '|' + normalizePrefecture(props.name)] = props.center;
    if (feature.geometry) provinceFeatureBoundary[ourCode + '|' + normalizePrefecture(props.name)] = compactBoundary(feature.geometry);
  }
  provinceDistrictCenters[ourCode] = districtMap;
}
console.log('dataV center provinces', Object.keys(centers).length);
const out = {};

for (const province of pca) {
  let pcode = null;
  for (const code of provinces.order) {
    if (province.name.indexOf(provinces.names[code]) === 0) {
      pcode = code;
      break;
    }
  }
  if (!pcode) continue;
  const entries = [];
  let municipality = null;
  for (const city of province.children || []) {
    if (city.name === '市辖区' || city.name === '县') {
      if (!municipality) {
        municipality = {
          name: provinces.names[pcode],
          seat: provinces.names[pcode],
          districts: [],
          municipality: true
        };
        entries.push(municipality);
      }
      for (const child of city.children || []) {
        if (municipality.districts.indexOf(child.name) < 0) municipality.districts.push(child.name);
      }
      continue;
    }
    if (city.name === '省直辖县级行政区划' || city.name === '自治区直辖县级行政区划') {
      for (const child of city.children || []) {
        const name = normalizePrefecture(child.name);
        if (!name) continue;
        const rawCode = String(child.code || '');
        const adcode = /^\d{6}$/.test(rawCode) ? rawCode : '';
        entries.push({ name: name, seat: findSeat(name, [], pcode), districts: [], direct: true, adcode: adcode });
      }
      continue;
    }
    const name = normalizePrefecture(city.name);
    const districts = (city.children || []).map((child) => child.name).filter(Boolean);
    entries.push({ name: name, seat: findSeat(name, districts, pcode), districts: districts, direct: false, adcode: String(city.code || '') + '00' });
  }
  for (const entry of entries) {
    const datav = centers[pcode + '|' + entry.name];
    const seat = entry.seat && cityByCode[entry.seat] ? cityByCode[entry.seat] : null;
    const directCenter = entry.direct ? DIRECT_CENTER[entry.name] : null;
    const center = directCenter
      ? { lon: directCenter[0], lat: directCenter[1] }
      : (datav ? { lon: datav[0], lat: datav[1] } : (seat || (provinceCenter[pcode] ? { lon: provinceCenter[pcode][0], lat: provinceCenter[pcode][1] } : { lon: 104.35, lat: 36.9 })));
    entry.lon = Number(center.lon.toFixed(3));
    entry.lat = Number(center.lat.toFixed(3));
    entry.aliases = aliasesFor(entry.name, entry.seat, entry.districts);
  }
  out[pcode] = entries;
}

// 三沙市 2020 年起设西沙区、南沙区：先改区划名再取中心点，避免 points 与 districts 错位。
const DISTRICT_OVERRIDE = {
  '31|三沙': {
    districts: ['西沙区', '南沙区'],
    aliases: ['西沙群岛', '南沙群岛', '中沙群岛的岛礁及其海域', '中沙群岛']
  }
};
for (const key of Object.keys(DISTRICT_OVERRIDE)) {
  const split = key.split('|');
  const entry = (out[split[0]] || []).find((item) => item.name === split[1]);
  if (!entry) continue;
  const override = DISTRICT_OVERRIDE[key];
  entry.districts = override.districts.slice();
  const aliases = aliasesFor(entry.name, entry.seat, entry.districts);
  for (let i = 0; i < (override.aliases || []).length; i++) {
    if (aliases.indexOf(override.aliases[i]) < 0) aliases.push(override.aliases[i]);
  }
  entry.aliases = aliases;
}

const pointTasks = [];
for (const code of Object.keys(out)) {
  for (const entry of out[code]) {
    if (entry.direct) {
      entry.points = [];
      entry.boundary = provinceFeatureBoundary[code + '|' + entry.name] || [];
      // 省直辖县级市在省级数据里只是粗略轮廓，用自身 adcode 取更细的边界。
      if (entry.adcode) {
        pointTasks.push(async () => {
          const boundary = await cityBoundary(entry.adcode, 0.02);
          if (boundary && boundary.length) entry.boundary = boundary;
        });
      }
      continue;
    }
    if (entry.municipality) {
      const map = provinceDistrictCenters[code] || {};
      entry.points = entry.districts.map((name) => (map[name] ? [Number(map[name][0].toFixed(2)), Number(map[name][1].toFixed(2))] : null));
      const feature = mapData.features.find((f) => f.code === code);
      entry.boundary = feature ? feature.rings : [];
      continue;
    }
    if (!entry.adcode) {
      entry.points = [];
      entry.boundary = [];
      continue;
    }
    const adcode = entry.adcode;
    pointTasks.push(async () => {
      const [map, boundary] = await Promise.all([cityDistrictCenters(adcode), cityBoundary(adcode)]);
      entry.points = entry.districts.map((name) => (map[name] ? [Number(map[name][0].toFixed(2)), Number(map[name][1].toFixed(2))] : null));
      entry.boundary = boundary;
    });
  }
}
console.log('fetching city district centers…', pointTasks.length);
await runLimited(pointTasks, 8);

// DataV 偶尔漏抓的州：用明确的 adcode 补一次，避免城市页只剩没有边界的卡片。
const BOUNDARY_FALLBACK = { '06|玉树': '632700', '06|海南': '632500' };
for (const key of Object.keys(BOUNDARY_FALLBACK)) {
  const split = key.split('|');
  const entry = (out[split[0]] || []).find((item) => item.name === split[1]);
  if (entry && (!entry.boundary || !entry.boundary.length)) {
    entry.boundary = await cityBoundary(BOUNDARY_FALLBACK[key]);
    console.log('boundary fallback', key, entry.boundary.length);
  }
}

// 港澳与内地一样有区级中心点：省份图与城市图都要区名标签。
const SPECIAL_CITY_ADCODE = { HK: '810000', MO: '820000' };

for (const code of Object.keys(SPECIAL)) {
  const centerMap = SPECIAL_CITY_ADCODE[code] ? await cityDistrictCenters(SPECIAL_CITY_ADCODE[code]) : null;
  out[code] = SPECIAL[code].map((entry) => {
    const seat = cityByCode[entry.seat] || { lon: provinceCenter[code][0], lat: provinceCenter[code][1] };
    return {
      name: entry.name,
      seat: entry.seat,
      lon: Number(seat.lon.toFixed(3)),
      lat: Number(seat.lat.toFixed(3)),
      districts: entry.districts,
      direct: false,
      points: centerMap ? entry.districts.map((name) => (centerMap[name] ? [Number(centerMap[name][0].toFixed(2)), Number(centerMap[name][1].toFixed(2))] : null)) : [],
      boundary: code === 'TW' ? [] : ((mapData.features.find((f) => f.code === code) || {}).rings || []),
      aliases: aliasesFor(entry.name, entry.seat, entry.districts)
    };
  });
}

const text = '// 省级 → 地级市/自治州/盟/地区 → 区县/县级市层级数据。\n' +
  '// 来源 modood/Administrative-divisions-of-China（WTFPL）；台湾/香港/澳门为手工补充。\n' +
  '// 由 scripts/build-prefectures.mjs 生成。\n' +
  'module.exports = ' + JSON.stringify(out) + ';\n';
fs.writeFileSync(OUT, text);

let cityCount = 0;
let districtCount = 0;
for (const code of Object.keys(out)) {
  cityCount += out[code].length;
  for (const entry of out[code]) districtCount += entry.districts.length;
}
console.log('provinces', Object.keys(out).length, 'prefectures', cityCount, 'districts/counties', districtCount);
console.log('bytes', Buffer.byteLength(text), 'KB', (Buffer.byteLength(text) / 1024).toFixed(1));
console.log('sample Jiangsu', out['04'].map((x) => x.name + '(' + x.districts.length + ')').join(' '));
console.log('sample Sichuan', out['32'].map((x) => x.name + '(' + x.districts.length + ')').join(' '));
