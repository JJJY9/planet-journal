// 中国省级足迹共享数据与统计：首页、护照、统计页共用
const CITIES = require('../data/cn-cities');
const PROVINCES = require('../data/cn-provinces');
const provinceUtil = require('./provinces');

const CHINA = { id: '156', zh: '中国', en: 'China', lon: 104.35, lat: 36.9 };

// 直辖市的 GeoNames 数据包含大量区县，省级页面只保留主城
const MUNICIPALITIES = {
  '22': '北京',
  '28': '天津',
  '23': '上海',
  '33': '重庆'
};

const TAIWAN_CITIES = (CITIES['158'] || []).map((rec) => ({
  name: rec[2],
  lon: rec[0],
  lat: rec[1]
}));

const SPECIALS = [
  {
    code: 'HK',
    name: '香港',
    countryId: '156',
    countryZh: '中国',
    aliases: ['香港', 'Hong Kong', '香港特别行政区'],
    cities: [{ name: '香港', lon: 114.17, lat: 22.32, aliases: ['香港', 'Hong Kong', '香港特别行政区'] }]
  },
  {
    code: 'MO',
    name: '澳门',
    countryId: '156',
    countryZh: '中国',
    aliases: ['澳门', 'Macao', 'Macau', '澳门特别行政区'],
    cities: [{ name: '澳门', lon: 113.54, lat: 22.2, aliases: ['澳门', 'Macao', 'Macau', '澳门特别行政区'] }]
  },
  {
    code: 'TW',
    name: '台湾',
    countryId: '158',
    countryZh: '中国台湾省',
    cities: TAIWAN_CITIES
  }
];

const PROVINCE_TOTAL = PROVINCES.order.length + SPECIALS.length;

const cityByProvince = {};
const cn = CITIES['156'] || [];
for (let i = 0; i < cn.length; i++) {
  const rec = cn[i];
  const code = PROVINCES.cityProvince[rec[2]];
  if (!code) continue;
  if (MUNICIPALITIES[code] && rec[2] !== MUNICIPALITIES[code]) continue;
  if (!cityByProvince[code]) cityByProvince[code] = [];
  cityByProvince[code].push({ name: rec[2], lon: rec[0], lat: rec[1] });
}

const SPECIAL_BY_CODE = {};
for (let i = 0; i < SPECIALS.length; i++) SPECIAL_BY_CODE[SPECIALS[i].code] = SPECIALS[i];
const SPECIAL_BY_ALIAS = {};
for (let i = 0; i < SPECIALS.length; i++) {
  const aliases = SPECIALS[i].aliases || [];
  for (let j = 0; j < aliases.length; j++) SPECIAL_BY_ALIAS[aliases[j]] = SPECIALS[i];
}

function buildStats(visits) {
  return provinceUtil.buildStats(visits || [], {
    order: PROVINCES.order,
    names: PROVINCES.names,
    cityProvince: PROVINCES.cityProvince,
    citiesByProvince: cityByProvince,
    municipalities: MUNICIPALITIES,
    specials: SPECIALS
  });
}

// 把一条旅程归到省级行政区；港澳台作为特殊省份
function provinceForVisit(visit) {
  if (!visit) return null;
  const countryId = String(visit.countryId || '');
  const place = String(visit.place || '').trim();
  if (countryId === '158') return SPECIAL_BY_CODE.TW;
  if (countryId !== '156') return null;
  const code = PROVINCES.cityProvince[place];
  if (code) {
    return {
      code: code,
      name: PROVINCES.names[code] || place,
      countryId: '156',
      countryZh: '中国'
    };
  }
  return SPECIAL_BY_ALIAS[place] || null;
}

// 直辖市与特别行政区的展示名，避免“北京 · 北京”这类重复
const MUNICIPALITY_CODES = { '22': true, '28': true, '23': true, '33': true };

function regionLabel(province, place, fallback) {
  if (!province) return fallback || '';
  if (province.name !== place) return province.name;
  if (province.code === 'HK') return '香港特别行政区';
  if (province.code === 'MO') return '澳门特别行政区';
  if (MUNICIPALITY_CODES[province.code]) return '中国 · 直辖市';
  return province.name;
}

function stampList(visits) {
  const map = {};
  const list = visits || [];
  for (let i = 0; i < list.length; i++) {
    const p = provinceForVisit(list[i]);
    if (!p) continue;
    const year = String(list[i].date || '').slice(0, 4);
    if (!map[p.code]) map[p.code] = { code: p.code, name: p.name, year: year };
    else if (year > map[p.code].year) map[p.code].year = year;
  }
  const order = PROVINCES.order.concat(SPECIALS.map((s) => s.code));
  const out = [];
  for (let i = 0; i < order.length; i++) {
    if (map[order[i]]) out.push(map[order[i]]);
  }
  return out;
}

function unvisitedProvinces(stats) {
  const visited = {};
  for (let i = 0; i < (stats.provinces || []).length; i++) {
    if (stats.provinces[i].visited) visited[stats.provinces[i].code] = true;
  }
  const order = PROVINCES.order.concat(SPECIALS.map((s) => s.code));
  const names = Object.assign({}, PROVINCES.names);
  for (let i = 0; i < SPECIALS.length; i++) names[SPECIALS[i].code] = SPECIALS[i].name;
  const out = [];
  for (let i = 0; i < order.length; i++) {
    if (!visited[order[i]]) out.push({ code: order[i], name: names[order[i]] });
  }
  return out;
}

module.exports = {
  CHINA,
  PROVINCE_TOTAL,
  SPECIALS,
  buildStats,
  provinceForVisit,
  regionLabel,
  stampList,
  unvisitedProvinces
};
