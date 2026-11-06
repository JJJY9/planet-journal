// 从 GeoNames 城市坐标匹配省级行政区，生成省级足迹数据
// 数据来源：cities15000.txt + admin1CodesASCII.txt（CC BY 4.0）
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const CITIES = require('../miniprogram/packageScene/data/cities.js');

const PROVINCE_NAMES = {
  '22': '北京',
  '28': '天津',
  '10': '河北',
  '24': '山西',
  '20': '内蒙古',
  '19': '辽宁',
  '05': '吉林',
  '08': '黑龙江',
  '23': '上海',
  '04': '江苏',
  '02': '浙江',
  '01': '安徽',
  '07': '福建',
  '03': '江西',
  '25': '山东',
  '09': '河南',
  '12': '湖北',
  '11': '湖南',
  '30': '广东',
  '16': '广西',
  '31': '海南',
  '33': '重庆',
  '32': '四川',
  '18': '贵州',
  '29': '云南',
  '14': '西藏',
  '26': '陕西',
  '15': '甘肃',
  '06': '青海',
  '21': '宁夏',
  '13': '新疆'
};

const PROVINCE_ORDER = [
  '22', '28', '10', '24', '20', '19', '05', '08', '23', '04', '02', '01',
  '07', '03', '25', '09', '12', '11', '30', '16', '31', '33', '32', '18',
  '29', '14', '26', '15', '06', '21', '13'
];

// 坐标取整后无法匹配的两座城市，按实际所属省级行政区补正
const MANUAL_BY_NAME = {
  '崇明': '23',
  'Shenzhenwan': '30'
};

const raw = fs.readFileSync('.tmp/geonames/cities15000.txt', 'utf8').split('\n');
const byCoord = {};
for (let i = 0; i < raw.length; i++) {
  const c = raw[i].split('\t');
  if (c.length < 19 || c[6] !== 'P' || c[8] !== 'CN') continue;
  const key = Math.round(Number(c[5]) * 1000) + ',' + Math.round(Number(c[4]) * 1000);
  if (!byCoord[key]) byCoord[key] = c[10];
}

const cities = CITIES['156'] || [];
const cityProvince = {};
const counts = {};
const missing = [];

for (let i = 0; i < cities.length; i++) {
  const rec = cities[i];
  const name = rec[2];
  const key = Math.round(rec[0] * 1000) + ',' + Math.round(rec[1] * 1000);
  let code = byCoord[key] || MANUAL_BY_NAME[name];
  if (!code || !PROVINCE_NAMES[code]) {
    missing.push(name + ' @ ' + key);
    continue;
  }
  cityProvince[name] = code;
  counts[code] = (counts[code] || 0) + 1;
}

if (missing.length) {
  console.error('未匹配省级行政区的城市：');
  for (const item of missing) console.error('  ' + item);
  process.exitCode = 1;
}

const data = {
  order: PROVINCE_ORDER,
  names: PROVINCE_NAMES,
  cityProvince: cityProvince
};
const file = 'miniprogram/packageScene/data/cn-provinces.js';
fs.writeFileSync(file, 'module.exports=' + JSON.stringify(data) + ';\n');

// 省级页面只加载中国/台湾城市，避免冷启动解析 981KB 全量城市库
const compact = {
  '156': cities.map((rec) => [rec[0], rec[1], rec[2]]),
  '158': (CITIES['158'] || []).map((rec) => [rec[0], rec[1], rec[2]])
};
const compactFile = 'miniprogram/packageScene/data/cn-cities.js';
fs.writeFileSync(compactFile, 'module.exports=' + JSON.stringify(compact) + ';\n');
console.log('cities: ' + cities.length + ', mapped: ' + Object.keys(cityProvince).length + ', provinces: ' + PROVINCE_ORDER.length);
console.log('counts: ' + JSON.stringify(counts));
console.log('written: ' + file);
console.log('written: ' + compactFile);
