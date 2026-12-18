// 中国省级足迹数据与统计测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const data = require('../miniprogram/data/cn-provinces.js');
const compact = require('../miniprogram/data/cn-cities.js');
const util = require('../miniprogram/utils/provinces.js');

const cnCities = compact['156'] || [];
const compactNames = {};
for (let i = 0; i < cnCities.length; i++) compactNames[cnCities[i][2]] = true;
const codes = Object.keys(data.names);
check('31 mainland provinces', data.order.length === 31 && codes.length === 31, data.order.length + '/' + codes.length);
check('province order matches names', data.order.every((code) => !!data.names[code]));
check('all city names mapped', Object.keys(data.cityProvince).length === cnCities.length, Object.keys(data.cityProvince).length + '/' + cnCities.length);
check('every mapped city belongs to China', cnCities.every((rec) => !!data.cityProvince[rec[2]]));
check('every mapping has a province', Object.keys(data.cityProvince).every((name) => !!data.names[data.cityProvince[name]]));
check('every mapped city exists in compact data', Object.keys(data.cityProvince).every((name) => !!compactNames[name]));
check('Beijing is 22', data.cityProvince['北京'] === '22');
check('Shanghai is 23', data.cityProvince['上海'] === '23');
check('Guangdong is 30', data.cityProvince['广州'] === '30');
check('manual Chongming mapping', data.cityProvince['崇明'] === '23');
check('manual Shenzhenwan mapping', data.cityProvince['Shenzhenwan'] === '30');
const counts = {};
for (const name of Object.keys(data.cityProvince)) {
  const code = data.cityProvince[name];
  counts[code] = (counts[code] || 0) + 1;
}
const countSum = Object.keys(counts).reduce((sum, code) => sum + counts[code], 0);
check('city counts sum to all cities', countSum === cnCities.length, countSum);
check('compact CN city data present', cnCities.length === 2035, cnCities.length);
check('compact TW city data present', (compact['158'] || []).length > 50, (compact['158'] || []).length);

const options = {
  order: ['22', '02'],
  names: { '22': '北京', '02': '浙江' },
  cityProvince: { '北京': '22', '杭州': '02', '门头沟': '22' },
  citiesByProvince: {
    '22': [{ name: '北京', lon: 116.407, lat: 39.904 }],
    '02': [{ name: '杭州', lon: 120.155, lat: 30.274 }]
  },
  municipalities: { '22': '北京' },
  specials: [
    {
      code: 'HK',
      name: '香港',
      countryId: '156',
      countryZh: '中国',
      aliases: ['香港', 'Hong Kong'],
      cities: [{ name: '香港', lon: 114.17, lat: 22.32, aliases: ['香港', 'Hong Kong'] }]
    },
    {
      code: 'TW',
      name: '台湾',
      countryId: '158',
      countryZh: '中国台湾省',
      cities: [{ name: '台北', lon: 121.5, lat: 25.0 }]
    }
  ]
};

const stats = util.buildStats([
  { countryId: '156', place: '北京' },
  { countryId: '156', place: '北京' },
  { countryId: '156', place: '杭州' },
  { countryId: '156', place: '香港' },
  { countryId: '158', place: '台北' },
  { countryId: '156', place: '未知城' }
], options);

check('stats includes all provinces and specials', stats.provinces.length === 4);
check('unique visited provinces', stats.visitedProvinceCount === 4, stats.visitedProvinceCount);
check('unique visited cities', stats.visitedCityCount === 4, stats.visitedCityCount);
check('Beijing visited once', stats.provinces[0].visited === 1 && stats.provinces[0].total === 1);
check('Zhejiang visited', stats.provinces[1].visited === 1);
check('Hong Kong visited', stats.provinces[2].visited === 1);
check('Taiwan visited', stats.provinces[3].visited === 1);
check('unknown city reported', stats.unknownCities.length === 1 && stats.unknownCities[0] === '未知城', JSON.stringify(stats.unknownCities));
check('progress is 1 for fully visited', stats.provinces[0].progress === 1);
check('city carries country for navigation', stats.provinces[3].cities[0].countryId === '158' && stats.provinces[3].cities[0].countryZh === '中国台湾省');

const empty = util.buildStats([], options);
check('empty stats safe', empty.provinces.length === 4 && empty.visitedProvinceCount === 0 && empty.visitedCityCount === 0);
check('empty unknown safe', empty.unknownCities.length === 0);

const district = util.buildStats([{ countryId: '156', place: '门头沟' }], options);
check('municipality district lights main city', district.provinces[0].visited === 1 && district.provinces[0].cities[0].visited === true);
check('municipality district counts one province', district.visitedProvinceCount === 1 && district.visitedCityCount === 1);

const china = require('../miniprogram/utils/china.js');
check('province total is 34', china.PROVINCE_TOTAL === 34, china.PROVINCE_TOTAL);
check('eight region palettes', china.REGIONS.length === 8, china.REGIONS.length);
const regionCodes = china.REGIONS.reduce((sum, region) => sum.concat(region.codes), []);
check('region codes cover all 34 units', new Set(regionCodes).size === 34, new Set(regionCodes).size);
check('no region code duplication', regionCodes.length === 34, regionCodes.length);
check('every region has a hex color', china.REGIONS.every((r) => /^#[0-9A-F]{6}$/i.test(r.color) && /^#[0-9A-F]{6}$/i.test(r.soft)), china.REGIONS.map((r) => r.color).join(','));
check('Beijing is north', china.regionOf('22').name === '华北', china.regionOf('22').name);
check('Shanghai is east', china.regionOf('23').name === '华东', china.regionOf('23').name);
check('Guangdong is south', china.regionOf('30').name === '华南', china.regionOf('30').name);
check('Sichuan is southwest', china.regionOf('32').name === '西南', china.regionOf('32').name);
check('Xinjiang is northwest', china.regionOf('13').name === '西北', china.regionOf('13').name);
check('Taiwan is special', china.regionOf('TW').name === '港澳台', china.regionOf('TW').name);
const beijing = china.provinceForVisit({ countryId: '156', place: '北京' });
check('municipality maps to province', beijing && beijing.name === '北京', JSON.stringify(beijing));
check('municipality label avoids duplicate', china.regionLabel(beijing, '北京', '中国') === '中国 · 直辖市', china.regionLabel(beijing, '北京', '中国'));
const zhejiang = china.provinceForVisit({ countryId: '156', place: '杭州' });
check('normal province label', china.regionLabel(zhejiang, '杭州', '中国') === '浙江', china.regionLabel(zhejiang, '杭州', '中国'));
const hk = china.provinceForVisit({ countryId: '156', place: '香港' });
check('Hong Kong label', china.regionLabel(hk, '香港', '中国') === '香港特别行政区', china.regionLabel(hk, '香港', '中国'));
const tw = china.provinceForVisit({ countryId: '158', place: '台北' });
check('Taiwan province label', china.regionLabel(tw, '台北', '中国台湾省') === '台湾', china.regionLabel(tw, '台北', '中国台湾省'));
check('unknown region falls back', china.regionLabel(null, '未知', '中国') === '中国');
const gannan = china.provinceForVisit({ countryId: '156', place: '甘南' });
check('Gannan resolves to Gansu', gannan && gannan.name === '甘肃', JSON.stringify(gannan));
const xingan = china.provinceForVisit({ countryId: '156', place: '兴安' });
check('Xingan resolves to Inner Mongolia', xingan && xingan.name === '内蒙古', JSON.stringify(xingan));
const shuanghe = china.provinceForVisit({ countryId: '156', place: '双河' });
check('Shuanghe resolves to Xinjiang', shuanghe && shuanghe.name === '新疆', JSON.stringify(shuanghe));
const huzhou = china.provinceForVisit({ countryId: '156', place: '湖州' });
check('Huzhou resolves to Zhejiang', huzhou && huzhou.name === '浙江', JSON.stringify(huzhou));
check('ambiguous district not guessed', china.provinceForVisit({ countryId: '156', place: '朝阳区' }) === null);
// 跨省同名区县简称（西湖、江北）已被地级别名表标成歧义，不能再被旧的省市映射表猜成重庆
check('ambiguous district short name not guessed by old city map',
  china.provinceForVisit({ countryId: '156', place: '西湖' }) === null &&
    china.provinceForVisit({ countryId: '156', place: '江北' }) === null);
check('explicit province still disambiguates district short name',
  (() => { const p = china.provinceForVisit({ countryId: '156', place: '西湖', provinceCode: '02' }); return p && p.code === '02'; })());
// 歧义简称被判为未归类后，buildStats 要把它列进 unknownCities（首页「未归类」提示），不能在统计里凭空消失
const ambiguousStats = china.buildStats([
  { countryId: '156', place: '西湖' },
  { countryId: '156', place: '江北' }
]);
check('ambiguous district short names are reported as unknown cities',
  ambiguousStats.visitedProvinceCount === 0 && ambiguousStats.visitedCityCount === 0 &&
    ambiguousStats.unknownCities.indexOf('西湖') >= 0 && ambiguousStats.unknownCities.indexOf('江北') >= 0,
  JSON.stringify({ prov: ambiguousStats.visitedProvinceCount, unknown: ambiguousStats.unknownCities }));
const disambiguatedStats = china.buildStats([{ countryId: '156', place: '西湖', provinceCode: '02' }]);
check('disambiguated district short name resolves and is not listed as unknown',
  disambiguatedStats.visitedProvinceCount === 1 && disambiguatedStats.unknownCities.length === 0 &&
    disambiguatedStats.provinces.find((p) => p.code === '02').touched,
  JSON.stringify({ prov: disambiguatedStats.visitedProvinceCount, unknown: disambiguatedStats.unknownCities }));
// 只填省级名称的台湾旅程只点亮省份，不能借主城兜底把台北点亮（与 prefectureStats 口径一致）
const twOnlyStats = china.buildStats([{ countryId: '158', place: '台湾' }]);
const twOnlyProv = twOnlyStats.provinces.find((p) => p.code === 'TW');
check('province-only Taiwan visit lights province but no city',
  twOnlyStats.visitedProvinceCount === 1 && twOnlyStats.visitedCityCount === 0 &&
    twOnlyProv.touched === true && twOnlyProv.visited === 0 && twOnlyProv.cities.every((c) => !c.visited) &&
    china.prefectureStats([{ countryId: '158', place: '台湾' }]).visitedCityCount === 0,
  JSON.stringify({ prov: twOnlyStats.visitedProvinceCount, city: twOnlyStats.visitedCityCount, tw: twOnlyProv.visited }));
const twFullStats = china.buildStats([{ countryId: '156', place: '台湾省' }]);
check('Taiwan province full name also lights no city',
  twFullStats.visitedProvinceCount === 1 && twFullStats.visitedCityCount === 0 &&
    twFullStats.provinces.find((p) => p.code === 'TW').visited === 0,
  JSON.stringify({ prov: twFullStats.visitedProvinceCount, city: twFullStats.visitedCityCount }));
const hainan = china.provinceForVisit({ countryId: '156', place: '海南' });
check('province name wins over same-name prefecture', hainan && hainan.name === '海南', JSON.stringify(hainan));
const hainanPref = china.provinceForVisit({ countryId: '156', place: '海南', provinceCode: '06' });
check('explicit province disambiguates Hainan prefecture', hainanPref && hainanPref.name === '青海', JSON.stringify(hainanPref));
check('province name corrects stale code', china.provinceForVisit({ countryId: '156', place: '上海', provinceCode: '22' }).name === '上海');
check('province name ignores wrong stale code', china.provinceForVisit({ countryId: '156', place: '海南', provinceCode: '22' }).name === '海南');
const samePlace = china.buildStats([
  { countryId: '156', place: '海南', provinceCode: '31' },
  { countryId: '156', place: '海南', provinceCode: '06', prefecture: '海南' }
]);
check('same place can touch two provinces', samePlace.visitedProvinceCount === 2 && samePlace.provinces.filter((p) => p.touched).length === 2, JSON.stringify(samePlace.provinces.filter((p) => p.touched).map((p) => p.code)));
const staleHuzhou = china.provinceForVisit({ countryId: '156', place: '湖州', provinceCode: '31' });
check('prefecture name corrects stale province', staleHuzhou && staleHuzhou.name === '浙江', JSON.stringify(staleHuzhou));
const tq = china.provinceForVisit({ countryId: '156', place: '台北' });
check('156 Taipei normalizes to Taiwan', tq && tq.code === 'TW', JSON.stringify(tq));
const tqPref = china.prefectureForVisit({ countryId: '156', place: '台北' });
check('156 Taipei prefecture', tqPref && tqPref.name === '台北', JSON.stringify(tqPref));
const ambiguous = china.prefectureForVisit({ countryId: '156', provinceCode: '32', place: '市中区' });
check('ambiguous district within province is not guessed', ambiguous === null, JSON.stringify(ambiguous));
const ambiguousMore = [
  ['10', '桥西区', '石家庄', '张家口'],
  ['25', '市中区', '济南', '枣庄'],
  ['TW', '中正区', '台北', '基隆'],
  ['TW', '大安区', '台北', '台中']
];
const ambiguousBad = [];
for (const [code, place, a, b] of ambiguousMore) {
  const visit = code === 'TW' ? { countryId: '158', provinceCode: 'TW', place } : { countryId: '156', provinceCode: code, place };
  const pref = china.prefectureForVisit(visit);
  if (pref !== null) ambiguousBad.push([code, place, pref && pref.name]);
  for (const name of [a, b]) {
    const withCtx = china.prefectureForVisit(Object.assign({}, visit, { prefecture: name }));
    if (!withCtx || withCtx.name !== name) ambiguousBad.push([code, place, name, withCtx && withCtx.name]);
  }
}
check('ambiguous district aliases resolve only with stored prefecture context', ambiguousBad.length === 0, JSON.stringify(ambiguousBad));
const twCountyStats = china.buildStats([{ countryId: '158', place: '花莲县', provinceCode: 'TW' }]);
const twCountyProv = twCountyStats.provinces.find((p) => p.code === 'TW');
check('unmatched Taiwan county lights province but not Taipei',
  twCountyProv.touched && twCountyProv.visited === 0 &&
    twCountyStats.visitedProvinceCount === 1 && twCountyStats.visitedCityCount === 0 &&
    china.prefectureStats([{ countryId: '158', place: '花莲县', provinceCode: 'TW' }]).visitedCityCount === 0,
  JSON.stringify({ touched: twCountyProv.touched, visited: twCountyProv.visited, cityCount: twCountyStats.visitedCityCount }));
const twDistrictStats = china.buildStats([{ countryId: '158', place: '中正区', provinceCode: 'TW', prefecture: '台北' }]);
const twDistrictProv = twDistrictStats.provinces.find((p) => p.code === 'TW');
check('Taiwan district lights its stored prefecture city',
  twDistrictProv.visited === 1 && twDistrictProv.cities.find((c) => c.name === '台北').visited === true &&
    twDistrictProv.cities.filter((c) => c.visited).length === 1,
  JSON.stringify(twDistrictProv.cities.filter((c) => c.visited).map((c) => c.name)));
const storedPref = china.prefectureForVisit({ countryId: '156', provinceCode: '32', place: '市中区', prefecture: '内江' });
check('stored prefecture disambiguates', storedPref && storedPref.name === '内江', JSON.stringify(storedPref));
const prefStats = china.prefectureStats([{ countryId: '156', provinceCode: '32', place: '市中区', prefecture: '内江' }]);
check('prefecture stats honor stored prefecture', !!prefStats.visited['32|内江'] && !prefStats.visited['32|乐山'], JSON.stringify(Object.keys(prefStats.visited)));
const cityDots = china.visitedPrefectures([
  { countryId: '156', place: '成都', provinceCode: '32' },
  { countryId: '156', place: '昆山', provinceCode: '04' },
  { countryId: '156', place: '成都', provinceCode: '32' },
  { countryId: '156', place: '台北', provinceCode: 'TW' }
]);
check('visited city dots dedupe and resolve prefectures', cityDots.length === 3 && cityDots.some((c) => c.name === '苏州') && cityDots.every((c) => c.color), JSON.stringify(cityDots.map((c) => c.name)));
check('Taiwan city dot carries country', cityDots.find((c) => c.name === '台北').countryId === '158');
const route = china.visitedRoute([
  { countryId: '156', place: '北京', date: '2024-01-01' },
  { countryId: '156', place: '杭州', date: '2024-03-01' },
  { countryId: '156', place: '杭州', date: '2024-04-01' },
  { countryId: '156', place: '成都', date: '2024-02-01' }
]);
check('visitedRoute sorts by date and drops consecutive repeats', route.map((item) => item.name).join(',') === '北京,成都,杭州', JSON.stringify(route.map((item) => item.name)));
check('visitedRoute carries coordinates and color', route.every((item) => item.lon != null && item.lat != null && item.color));
const routeBad = china.visitedRoute([
  { countryId: '156', place: '杭州', date: '2024-03-01', createdAt: 1 },
  { countryId: '156', place: '北京', date: 'abcd', createdAt: 20 },
  { countryId: '156', place: '成都', date: '2024-02-01', createdAt: 2 },
  { countryId: '156', place: '西安', date: '', createdAt: 10 },
  { countryId: '156', place: '厦门', date: '2025-02-30', createdAt: 30 }
]);
check('visitedRoute puts malformed or missing dates last',
  routeBad.map((item) => item.name).join(',') === '成都,杭州,西安,北京,厦门',
  JSON.stringify(routeBad.map((item) => item.name)));
check('visitedRoute drops malformed date text',
  routeBad[0].date === '2024-02-01' && routeBad.filter((item) => !item.date).length === 3,
  JSON.stringify(routeBad.map((item) => item.date)));
const statsNew = china.buildStats([
  { countryId: '156', place: '湖州' },
  { countryId: '156', place: '台北' }
]);
check('prefecture-only province counted', statsNew.visitedProvinceCount === 2, statsNew.visitedProvinceCount);
check('prefecture-only visit not unknown', statsNew.unknownCities.length === 0, JSON.stringify(statsNew.unknownCities));
const twStat = statsNew.provinces.find((p) => p.code === 'TW');
check('156 Taipei lights Taiwan stamp', twStat && twStat.visited === 1, twStat && JSON.stringify(twStat.visited));
// 旧城市表只认简称：杭州市、西湖区、恩施市等已能归到地级市的地名，城市点亮与 prefectureStats 对齐
const fullNameVisits = [
  { countryId: '156', place: '杭州市' },
  { countryId: '156', place: '苏州市' },
  { countryId: '156', place: '西湖区', provinceCode: '02' },
  { countryId: '156', place: '恩施市' }
];
const fullNameStats = china.buildStats(fullNameVisits);
const fullNamePref = china.prefectureStats(fullNameVisits);
check('full-name places light cities like prefectureStats',
  fullNameStats.visitedCityCount === 3 && fullNameStats.visitedCityCount === fullNamePref.visitedCityCount,
  JSON.stringify([fullNameStats.visitedCityCount, fullNamePref.visitedCityCount]));
check('full-name place lights its own province cities',
  fullNameStats.provinces.find((p) => p.code === '02').visited === 1 &&
  fullNameStats.provinces.find((p) => p.code === '04').visited === 1 &&
  fullNameStats.provinces.find((p) => p.code === '12').visited === 1,
  JSON.stringify(fullNameStats.provinces.filter((p) => ['02', '04', '12'].includes(p.code)).map((p) => [p.code, p.visited])));
const gannanStats = china.buildStats([{ countryId: '156', place: '甘南' }]);
const gansuStat = gannanStats.provinces.find((p) => p.name === '甘肃');
const heilongjiangStat = gannanStats.provinces.find((p) => p.name === '黑龙江');
check('Gannan counts Gansu', gannanStats.visitedProvinceCount === 1 && gansuStat.touched && heilongjiangStat.visited === 0 && !heilongjiangStat.touched, JSON.stringify([gansuStat, heilongjiangStat]));
const shuangheStats = china.buildStats([{ countryId: '156', place: '双河' }]);
check('Shuanghe counts Xinjiang', shuangheStats.provinces.find((p) => p.name === '新疆').touched && shuangheStats.provinces.find((p) => p.name === '重庆').visited === 0);
const explicitAliases = [
  ['朝阳', '22', '北京', '北京'],
  ['资阳', '11', '益阳', '湖南'],
  ['中山', '19', '大连', '辽宁'],
  ['西安', '05', '辽源', '吉林'],
  ['新北', '04', '常州', '江苏']
];
const aliasBad = [];
for (const [place, code, pref, expected] of explicitAliases) {
  const visit = { countryId: '156', place: place, provinceCode: code, prefecture: pref };
  const province = china.provinceForVisit(visit);
  const prefecture = china.prefectureForVisit(visit);
  if (!province || province.name !== expected || !prefecture || prefecture.name !== pref) {
    aliasBad.push([place, province && province.name, prefecture && prefecture.name]);
  }
}
check('stored prefecture disambiguates short aliases', aliasBad.length === 0, JSON.stringify(aliasBad));
check('foreign country with Chinese place is ignored', china.provinceForVisit({ countryId: '392', place: '海南' }) === null);
for (const name of ['彰化', '板桥', '台湾']) {
  const tw = china.provinceForVisit({ countryId: '156', place: name });
  check('legacy Taiwan alias ' + name, tw && tw.code === 'TW', JSON.stringify(tw));
}
check('mainland prefecture wins over Taiwan alias', china.provinceForVisit({ countryId: '156', place: '晋城' }).name === '山西');
const mainlandAliases = [['永康', '浙江', '金华'], ['凤山', '广西', '河池'], ['溪湖', '辽宁', '本溪'], ['竹山', '湖北', '十堰'], ['永靖', '甘肃', '临夏']];
const aliasConflicts = [];
for (const [place, provinceName, prefName] of mainlandAliases) {
  const province = china.provinceForVisit({ countryId: '156', place });
  const pref = province ? china.prefectureForVisit({ countryId: '156', place, provinceCode: province.code }) : null;
  if (!province || province.name !== provinceName || !pref || pref.name !== prefName) {
    aliasConflicts.push([place, province && province.name, pref && pref.name]);
  }
}
check('mainland district aliases beat Taiwan aliases', aliasConflicts.length === 0, JSON.stringify(aliasConflicts));
const bjVisit = { countryId: '156', place: '北京', provinceCode: '22', prefecture: '北京' };
const cyVisit = { countryId: '156', place: '朝阳', provinceCode: '19', prefecture: '朝阳' };
const twVisit = { countryId: '158', place: '中山区', provinceCode: 'TW', prefecture: '台北' };
check('prefecture scope rejects other province', !china.visitInPrefecture(cyVisit, '22', '北京') && china.visitInPrefecture(bjVisit, '22', '北京'));
check('prefecture scope rejects Taiwan spillover', !china.visitInPrefecture(twVisit, '22', '北京'));
check('prefecture scope accepts stored prefecture', china.visitInPrefecture({ countryId: '156', place: '朝阳', provinceCode: '22', prefecture: '北京' }, '22', '北京'));
const twContext = china.provinceForVisit({ countryId: '156', place: '中山', provinceCode: 'TW', prefecture: '台北' });
check('explicit Taiwan context wins for duplicate name', twContext && twContext.code === 'TW', JSON.stringify(twContext));
const shortDistricts = [
  ['大通', '06', '西宁', '青海', '西宁'],
  ['连山', '30', '清远', '广东', '清远'],
  ['神农架', '12', '神农架林区', '湖北', '神农架林区'],
  ['白沙', '31', '白沙黎族自治县', '海南', '白沙黎族自治县']
];
const shortBad = [];
for (const [place, code, pref, provinceName, prefName] of shortDistricts) {
  const visit = { countryId: '156', place, provinceCode: code, prefecture: pref, date: '2025-01-01' };
  const province = china.provinceForVisit(visit);
  const prefecture = china.prefectureForVisit(visit);
  if (!province || province.name !== provinceName || !prefecture || prefecture.name !== prefName) {
    shortBad.push([place, province && province.name, prefecture && prefecture.name]);
  }
}
check('autonomous county short names with context', shortBad.length === 0, JSON.stringify(shortBad));
// 龙胜、隆林、东乡、鄂温克：去掉「各族」/民族称谓后的规范简称也能归到原地级市。
const ethnicShortCases = [
  ['龙胜', '16', '桂林'],
  ['隆林', '16', '百色'],
  ['东乡', '15', '临夏'],
  ['鄂温克', '20', '呼伦贝尔']
];
const ethnicShortBad = [];
for (const [place, code, pref] of ethnicShortCases) {
  const visit = { countryId: '156', place, provinceCode: code, prefecture: pref, date: '2025-01-01' };
  const province = china.provinceForVisit(visit);
  const prefecture = china.prefectureForVisit(visit);
  if (!province || province.code !== code || !prefecture || prefecture.name !== pref) {
    ethnicShortBad.push([place, province && province.code, prefecture && prefecture.name]);
  }
}
check('ethnic autonomous district short names resolve with context', ethnicShortBad.length === 0, JSON.stringify(ethnicShortBad));
check('ethnic district short name resolves from home add without context',
  (china.provinceForVisit({ countryId: '156', place: '龙胜' }) || {}).code === '16' &&
  (china.prefectureForVisit({ countryId: '156', place: '龙胜' }) || {}).name === '桂林');
const directPref = china.prefectureStats([{ countryId: '156', place: '仙桃', provinceCode: '12' }]);
check('direct-admin county counted in province totals', directPref.visitedCityCount === 1 && directPref.byProvince['12'].visited === 1 && directPref.byProvince['12'].total > 13, JSON.stringify(directPref.byProvince['12']));
const directStats = china.buildStats([{ countryId: '156', place: '仙桃', provinceCode: '12' }]);
check('direct-admin county lights province', directStats.visitedProvinceCount === 1 && directStats.provinces.find((p) => p.code === '12').touched);
const specialDistrict = china.buildStats([{ countryId: '158', place: '中正区', provinceCode: 'TW', prefecture: '台北' }]);
const specialTw = specialDistrict.provinces.find((p) => p.code === 'TW');
check('special district lights province', specialDistrict.visitedProvinceCount === 1 && specialTw.visited === 1 && specialTw.touched, JSON.stringify(specialTw));
const unvisited = china.unvisitedProvinces(china.buildStats([{ countryId: '156', place: '湖州' }]));
check('touched prefecture-only province is not ghost', !unvisited.some((p) => p.code === '02'), JSON.stringify(unvisited.slice(0, 3)));
const prefectures = require('../miniprogram/data/cn-prefectures.js');
const xinjiang = prefectures['13'] || [];
const xinxing = xinjiang.find((p) => p.name === '新星');
const baiyang = xinjiang.find((p) => p.name === '白杨');
const nearCenter = (a, b) => Math.abs(Number(a) - b) <= 0.01;
check('direct city centers patched', xinxing && baiyang && nearCenter(xinxing.lon, 93.746) && nearCenter(baiyang.lon, 82.896), JSON.stringify([xinxing, baiyang].map((p) => p && [p.lon, p.lat])));
check('direct city centers distinct', xinxing && baiyang && (xinxing.lon !== baiyang.lon || xinxing.lat !== baiyang.lat));
let unresolvedPrefs = [];
for (const code of Object.keys(prefectures)) {
  for (const pref of prefectures[code]) {
    const visit = { countryId: '156', place: pref.name, provinceCode: code, prefecture: pref.name, date: '2025-01-01' };
    const stat = china.buildStats([visit]);
    const resolved = china.prefectureForVisit(visit);
    const provinceStat = stat.provinces.find((p) => p.code === code);
    if (stat.visitedProvinceCount !== 1 || stat.unknownCities.length || !resolved || resolved.name !== pref.name ||
      !provinceStat || !provinceStat.touched) {
      unresolvedPrefs.push([code, pref.name, stat.visitedProvinceCount, stat.unknownCities, resolved && resolved.name, provinceStat && provinceStat.touched]);
    }
  }
}
check('all prefecture units resolve and count', unresolvedPrefs.length === 0, JSON.stringify(unresolvedPrefs.slice(0, 5)));
let unresolvedDistricts = [];
for (const code of Object.keys(prefectures)) {
  for (const pref of prefectures[code]) {
    const districts = pref.districts || [];
    for (let i = 0; i < districts.length; i++) {
      const visit = { countryId: '156', place: districts[i], provinceCode: code, prefecture: pref.name };
      const resolved = china.prefectureForVisit(visit);
      if (!resolved || resolved.name !== pref.name) unresolvedDistricts.push([code, pref.name, districts[i], resolved && resolved.name]);
    }
  }
}
check('all districts resolve with stored prefecture', unresolvedDistricts.length === 0, JSON.stringify(unresolvedDistricts.slice(0, 5)));
const badProvinceNames = [];
for (const code of data.order) {
  const name = data.names[code];
  const resolved = china.provinceForVisit({ countryId: '156', place: name });
  if (!resolved || resolved.code !== code) badProvinceNames.push([name, resolved && resolved.code]);
}
check('all province names resolve', badProvinceNames.length === 0, JSON.stringify(badProvinceNames));

// 旅程里存的是全称（杭州市、湘西土家族苗族自治州、阿拉善盟），也要归到地级市。
const fullNameCases = [
  ['02', '杭州市', '杭州'],
  ['11', '湘西土家族苗族自治州', '湘西'],
  ['20', '阿拉善盟', '阿拉善'],
  ['05', '延边朝鲜族自治州', '延边'],
  ['08', '大兴安岭地区', '大兴安岭'],
  ['31', '白沙黎族自治县', '白沙黎族自治县'],
  ['TW', '台北市', '台北']
];
const fullNameBad = [];
for (const [code, place, expected] of fullNameCases) {
  const visit = { countryId: code === 'TW' ? '158' : '156', place, date: '2025-01-01' };
  const province = china.provinceForVisit(visit);
  const pref = china.prefectureForVisit(visit);
  if (!province || province.code !== code || !pref || pref.name !== expected) {
    fullNameBad.push([code, place, province && province.code, pref && pref.name]);
  }
}
check('full place names resolve to prefectures', fullNameBad.length === 0, JSON.stringify(fullNameBad));

// 自治州常见简称「恩施州」「延边州」「海南州」也要归位到对应省份与地级市。
const stateShortCases = [
  ['12', '恩施州', '恩施'],
  ['05', '延边州', '延边'],
  ['32', '凉山州', '凉山'],
  ['32', '甘孜州', '甘孜'],
  ['29', '大理州', '大理'],
  ['13', '伊犁州', '伊犁'],
  ['06', '海南州', '海南'],
  ['06', '海西州', '海西'],
  ['11', '湘西州', '湘西']
];
const stateShortBad = [];
for (const [code, place, expected] of stateShortCases) {
  const visit = { countryId: '156', place, date: '2025-01-01' };
  const province = china.provinceForVisit(visit);
  const pref = china.prefectureForVisit(visit);
  if (!province || province.code !== code || !pref || pref.name !== expected) {
    stateShortBad.push([code, place, province && province.code, pref && pref.name]);
  }
}
check('autonomous prefecture short names resolve', stateShortBad.length === 0, JSON.stringify(stateShortBad));
check('prefectureForPlace resolves 恩施州', (china.prefectureForPlace('恩施州') || {}).code === '12');
check('海南州 resolves to Qinghai while 海南 stays Hainan',
  (china.provinceForVisit({ countryId: '156', place: '海南' }) || {}).code === '31' &&
  (china.provinceForVisit({ countryId: '156', place: '海南州' }) || {}).name === data.names['06']);

// 同名区县（朝阳区）不能被前缀匹配误判成朝阳市。
const chaoyang = china.provinceForVisit({ countryId: '156', place: '朝阳区' });
check('ambiguous district stays unresolved', chaoyang === null, chaoyang && chaoyang.code);
check('prefectureForPlace rejects ambiguous districts',
  china.prefectureForPlace('朝阳区') === null && china.prefectureForPlace('西安区') === null);
check('prefectureForPlace keeps full city names', (china.prefectureForPlace('杭州市') || {}).code === '02');
const taiwanDistrict = china.provinceForVisit({ countryId: '156', place: '文山区' });
check('Taiwan district names are not misattributed', taiwanDistrict === null, taiwanDistrict && taiwanDistrict.code);

// 省级行政区全称（浙江省、内蒙古自治区、北京市等）也能归位到简称省份。
const fullProvinceCases = [
  ['浙江省', '02'], ['广东省', '30'], ['内蒙古自治区', '20'], ['广西壮族自治区', '16'],
  ['新疆维吾尔自治区', '13'], ['宁夏回族自治区', '21'], ['西藏自治区', '14'],
  ['北京市', '22'], ['上海市', '23'], ['天津市', '28'], ['重庆市', '33'], ['黑龙江省', '08']
];
const badFullProvinces = [];
for (const [place, code] of fullProvinceCases) {
  const p = china.provinceForVisit({ countryId: '156', place });
  if (!p || p.code !== code || p.name !== data.names[code]) badFullProvinces.push([place, p && p.code, p && p.name]);
}
check('province full names resolve to short names', badFullProvinces.length === 0, JSON.stringify(badFullProvinces));
// 编辑旅程把地点改成省份名/全称时，地名要压过编辑前的旧省份编码。
const staleProvinceCases = [
  ['上海市', '04', '23'],
  ['浙江省', '04', '02'],
  ['河北', '22', '10'],
  ['吉林', '22', '05']
];
const staleProvinceBad = [];
for (const [place, stale, expected] of staleProvinceCases) {
  const p = china.provinceForVisit({ countryId: '156', place, provinceCode: stale });
  if (!p || p.code !== expected) staleProvinceBad.push([place, stale, p && p.code]);
}
check('province place name overrides stale province code', staleProvinceBad.length === 0, JSON.stringify(staleProvinceBad));
let staleAttr = china.resolveVisitAttribution({ countryId: '156', place: '上海市', provinceCode: '04', prefecture: '南京', lon: 118.79, lat: 32.06 });
check('attribution: province full name clears stale city and coords',
  staleAttr.provinceCode === '23' && staleAttr.prefecture === '上海' && staleAttr.lon === null && staleAttr.lat === null,
  JSON.stringify(staleAttr));

// 按最终地点校准归属：换城市更新地级市并丢弃旧坐标，同名区县沿用已有上下文。
const attr = (input) => china.resolveVisitAttribution(input);
let a = attr({ countryId: '156', place: '苏州', provinceCode: '04', prefecture: '南京', lon: 118.79, lat: 32.06 });
check('attribution: changed city updates prefecture and drops stale coords',
  a.provinceCode === '04' && a.prefecture === '苏州' && a.lon === null && a.lat === null, JSON.stringify(a));
a = attr({ countryId: '156', place: '宁波', provinceCode: '02', prefecture: '杭州', lon: 120.15, lat: 30.27 });
check('attribution: same-province city change updates prefecture',
  a.provinceCode === '02' && a.prefecture === '宁波' && a.lon === null && a.lat === null, JSON.stringify(a));
a = attr({ countryId: '156', place: '西湖区', provinceCode: '02', prefecture: '杭州', lon: 120.15, lat: 30.27 });
check('attribution: same-name district keeps context province/prefecture/coords',
  a.provinceCode === '02' && a.prefecture === '杭州' && a.lon === 120.15 && a.lat === 30.27, JSON.stringify(a));
a = attr({ countryId: '156', place: '朝阳区', provinceCode: '22', prefecture: '北京', lon: 116.4, lat: 39.9 });
check('attribution: Beijing district keeps Beijing context',
  a.provinceCode === '22' && a.prefecture === '北京' && a.lon === 116.4 && a.lat === 39.9, JSON.stringify(a));
a = attr({ countryId: '156', place: '上海', provinceCode: '04', prefecture: '南京', lon: 118.79, lat: 32.06 });
check('attribution: cross-province change resolves municipality and drops coords',
  a.provinceCode === '23' && a.prefecture === '上海' && a.lon === null && a.lat === null, JSON.stringify(a));
a = attr({ countryId: '156', place: '浙江省', provinceCode: '02', prefecture: '杭州', lon: 120.15, lat: 30.27 });
check('attribution: province-only place clears prefecture and stale coords',
  a.provinceCode === '02' && a.prefecture === '' && a.lon === null && a.lat === null, JSON.stringify(a));
a = attr({ countryId: '156', place: '海南', provinceCode: '06', prefecture: '海南' });
check('attribution: Hainan prefecture context keeps Qinghai',
  a.provinceCode === '06' && a.prefecture === '海南', JSON.stringify(a));
a = attr({ countryId: '156', place: '西湖区' });
check('attribution: ambiguous district without context stays unassigned',
  a.provinceCode === '' && a.prefecture === '' && a.lon === null && a.lat === null, JSON.stringify(a));
a = attr({ countryId: '156', place: '苏州' });
check('attribution: home add resolves province and prefecture',
  a.provinceCode === '04' && a.prefecture === '苏州', JSON.stringify(a));
a = attr({ countryId: '156', place: '灵隐寺', provinceCode: '02', prefecture: '杭州', lon: 120.15, lat: 30.27 });
check('attribution: custom place in same city keeps context',
  a.provinceCode === '02' && a.prefecture === '杭州' && a.lon === 120.15, JSON.stringify(a));
a = attr({ countryId: '156', place: '延边州', provinceCode: '22', prefecture: '北京', lon: 116.4, lat: 39.9 });
check('attribution: autonomous prefecture short name overrides stale context',
  a.provinceCode === '05' && a.prefecture === '延边' && a.lon === null && a.lat === null, JSON.stringify(a));
a = attr({ countryId: '158', place: '台北市', provinceCode: 'TW', prefecture: '台北', lon: 121.5, lat: 25.0 });
check('attribution: Taiwan city keeps TW context',
  a.provinceCode === 'TW' && a.prefecture === '台北' && a.lon === 121.5, JSON.stringify(a));

// 原型键地名/省份编码不能命中 Object 继承属性，也不能污染 Object.prototype。
const protoKeys = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'];
const badProto = protoKeys.filter((k) => china.provinceForVisit({ countryId: '156', place: k }) !== null);
check('prototype-key places stay unresolved', badProto.length === 0, badProto.join(','));
check('prototype-key provinceCode is ignored',
  china.provinceForVisit({ countryId: '156', place: '杭州', provinceCode: 'constructor', prefecture: '杭州' }).name === '浙江');
check('prototype-key prefecture does not crash',
  china.prefectureForVisit({ countryId: '156', place: 'constructor', provinceCode: '02' }) === null);
check('prototype-key alias lookup returns null', china.prefectureByName('02', 'constructor') === null);
const protoStats = china.buildStats([{ countryId: '156', place: '__proto__' }, { countryId: '156', place: 'constructor' }]);
check('prototype-key places counted as unknown',
  protoStats.unknownCities.indexOf('__proto__') >= 0 && protoStats.unknownCities.indexOf('constructor') >= 0,
  JSON.stringify(protoStats.unknownCities));
check('Object.prototype not polluted', !Object.prototype.hasOwnProperty.call(Object.prototype, '[object Object]'));
const attrProto = china.resolveVisitAttribution({ countryId: '156', place: 'constructor' });
check('prototype-key attribution stays empty',
  attrProto.provinceCode === '' && attrProto.prefecture === '' && attrProto.lon === null,
  JSON.stringify(attrProto));
const plainStats = util.buildStats([{ countryId: '156', place: '__proto__' }, { countryId: '156', place: 'constructor' }], options);
check('plain options stats ignore prototype keys',
  plainStats.unknownCities.length === 2 && plainStats.visitedProvinceCount === 0,
  JSON.stringify(plainStats.unknownCities));

// 年份提取只认 1900–2100 的四位年份，恢复备份里的异常日期不能混进年度报告与护照。
const yearCases = [
  ['2024-05-01', '2024'],
  ['2024-05-01T08:30:00', '2024'],
  [2024, '2024'],
  ['2025', '2025'],
  ['2100-01-01', '2100'],
  ['1899-12-31', ''],
  ['202', ''],
  ['abcd', ''],
  ['202x-01-01', ''],
  ['2025x-01-01', ''],
  ['2024-02-30', ''],
  ['2024-13-01', ''],
  ['2024-05', ''],
  ['', ''],
  [null, '']
];
const badYearCases = yearCases.filter(([input, expected]) => china.validYear(input) !== expected);
check('validYear accepts only 4-digit 1900-2100 years', badYearCases.length === 0, JSON.stringify(badYearCases.map(([input]) => [input, china.validYear(input)])));
const messyYears = china.visitYears([
  { date: '2024-05-01' },
  { date: 'abcd' },
  { date: '2023-12-01' },
  { date: '2024-01-01' },
  { date: '202202-01-01' },
  { date: '2022x-01-01' },
  { date: '2022-02-30' },
  { date: '2021-13-01' },
  { date: '1899-01-01' },
  { date: '' },
  null
]);
check('visitYears filters invalid dates and sorts descending', messyYears.join(',') === '2024,2023', JSON.stringify(messyYears));
check('visitYears tolerates non-array input', china.visitYears(null).length === 0);
const badStampYears = china.stampList([
  { countryId: '156', place: '北京', date: '2024-02-30' },
  { countryId: '156', place: '杭州', date: '2023x-01-01' }
]);
const badStampYearsText = badStampYears.map((s) => s.code + ':' + s.year).join(',');
check('stampList ignores malformed dates as stamp year',
  badStampYears.length === 2 && badStampYears.every((s) => s.year === ''),
  badStampYearsText);
const messyStamps = china.stampList([
  { countryId: '156', place: '北京', date: 'abcd' },
  { countryId: '156', place: '北京', date: '2024-05-01' },
  { countryId: '156', place: '杭州', date: '202x-01-01' }
]);
const bjStamp = messyStamps.find((s) => s.name === '北京');
const hzStamp = messyStamps.find((s) => s.name === '浙江');
check('stampList ignores invalid year when picking latest', bjStamp && bjStamp.year === '2024', JSON.stringify(bjStamp));
check('stampList leaves year empty when only invalid dates', hzStamp && hzStamp.year === '', JSON.stringify(hzStamp));
// 存储日期里的裸年份（"2025"）不是完整日期，与日历/统计保持一致，不产生年份或印章年份
const bareYearYears = china.visitYears([{ date: '2025' }, { date: '2024-05-01' }, { date: 2023 }]);
check('visitYears ignores bare-year stored dates', bareYearYears.join(',') === '2024', JSON.stringify(bareYearYears));
const bareYearStamps = china.stampList([{ countryId: '156', place: '北京', date: '2025' }]);
check('stampList ignores bare-year stored dates', bareYearStamps.length === 1 && bareYearStamps[0].year === '', JSON.stringify(bareYearStamps));

// 省份简称/全称优先于旧地级市的区县别名：天津河北区改成「河北」应归河北省，而不是留在天津
const hebeiFromTianjin = china.provinceForVisit({ countryId: '156', place: '河北', provinceCode: '28', prefecture: '天津' });
check('province name beats stale prefecture district alias',
  hebeiFromTianjin && hebeiFromTianjin.code === '10' && hebeiFromTianjin.name === '河北',
  JSON.stringify(hebeiFromTianjin));
const hebeiAttr = china.resolveVisitAttribution({
  countryId: '156', place: '河北', provinceCode: '28', prefecture: '天津', lon: 117.2, lat: 39.1
});
check('stale prefecture alias no longer keeps old province or coords',
  hebeiAttr.provinceCode === '10' && hebeiAttr.prefecture === '' && hebeiAttr.lon === null && hebeiAttr.lat === null,
  JSON.stringify(hebeiAttr));

// 完整日期严格校验：异常月份、不存在的日期、紧贴的非法尾字符都拒绝
const dateCases = [
  ['2025-08-12', '2025-08-12'],
  ['2024-02-29', '2024-02-29'],
  ['2025-02-29', ''],
  ['2025-13-01', ''],
  ['2025-00-10', ''],
  ['2025-08-32', ''],
  ['2025x-01-01', ''],
  ['202x-01-01', ''],
  ['1899-12-31', ''],
  ['abcd', ''],
  ['2025-08', ''],
  ['2025-08-123', ''],
  ['2025-08-12T10:30:00', '2025-08-12'],
  ['2025-08-12 10:30', '2025-08-12'],
  [20250812, ''],
  [null, '']
];
const badDateCases = dateCases.filter(([input, expected]) => china.validDate(input) !== expected);
check('validDate accepts only strict calendar dates', badDateCases.length === 0, JSON.stringify(badDateCases.map(([input]) => [input, china.validDate(input)])));

check('validProvinceCode accepts only real code shapes', [
  ['31', '31'], ['HK', 'HK'], ['TW', 'TW'], ['01', '01'],
  ['constructor', ''], ['__proto__', ''], ['toString', ''], ['3', ''], ['310', ''], ['31a', ''], [null, '']
].every(([input, expected]) => china.validProvinceCode(input) === expected));
// 形状对但数据里不存在的省码（99、ZZ）同样按缺失处理，过期的分享/深链参数不再把书/海报过滤成空
check('validProvinceCode rejects unknown numeric and letter codes',
  [['99', ''], ['00', ''], ['ZZ', ''], ['aa', ''], ['A1', ''], ['11', '11'], ['13', '13'], ['MO', 'MO']]
    .every(([input, expected]) => china.validProvinceCode(input) === expected),
  JSON.stringify(['99', 'ZZ', 'aa', '13'].map((c) => [c, china.validProvinceCode(c)])));

// 编辑旅程把地点改成地级市全称/区县/自治州全称/台北市：以新地名为准，旧城市与旧坐标丢弃
const crossProvinceCases = [
  ['苏州市', '04', '苏州', '02', '杭州'],
  ['天河区', '30', '广州', '02', '杭州'],
  ['湘西土家族苗族自治州', '11', '湘西', '02', '杭州'],
  ['台北市', 'TW', '台北', '02', '杭州']
];
const crossProvinceBad = [];
for (const [place, code, pref, staleCode, stalePref] of crossProvinceCases) {
  const a = attr({ countryId: '156', place, provinceCode: staleCode, prefecture: stalePref, lon: 120.15, lat: 30.27 });
  if (a.provinceCode !== code || a.prefecture !== pref || a.lon !== null || a.lat !== null) {
    crossProvinceBad.push([place, a]);
  }
}
check('cross-province full place names override stale context and drop coords',
  crossProvinceBad.length === 0, JSON.stringify(crossProvinceBad));

// 手填「地级市全称 + 区县全称」也能归属到省份与地级市
const compoundPlaces = [
  ['杭州市西湖区', '02', '杭州'],
  ['北京市朝阳区', '22', '北京'],
  ['上海市浦东新区', '23', '上海'],
  ['湘西土家族苗族自治州吉首市', '11', '湘西'],
  ['恩施土家族苗族自治州恩施市', '12', '恩施']
];
const compoundBad = [];
for (const [place, code, pref] of compoundPlaces) {
  const p = china.provinceForVisit({ countryId: '156', place });
  const f = china.prefectureForVisit({ countryId: '156', place });
  if (!p || p.code !== code || !f || f.name !== pref) compoundBad.push([place, p && p.code, f && f.name]);
}
check('city-plus-district full names resolve to province and prefecture',
  compoundBad.length === 0, JSON.stringify(compoundBad));
check('bare district names still do not match prefecture names',
  china.provinceForVisit({ countryId: '156', place: '朝阳区' }) === null &&
  china.provinceForVisit({ countryId: '156', place: '文山区' }) === null);

// 区县筛选识别「地市前缀 + 区县全称」，但不会把海城区当成城区
const districtUtil = require('../miniprogram/utils/districts.js');
check('district match accepts city-prefixed full district names',
  districtUtil.matchesDistrict('杭州市西湖区', '西湖区') &&
  districtUtil.matchesDistrict('北京市朝阳区', '朝阳区') &&
  districtUtil.matchesDistrict('湘西土家族苗族自治州吉首市', '吉首市') &&
  !districtUtil.matchesDistrict('海城区', '城区') &&
  !districtUtil.matchesDistrict('杭州市西湖', '西湖区'));

// 浦东新区 / 六枝特区 / 滨海新区：简称去掉「新区」「特区」两个字；清新区这种三字区名仍只去一个「区」
check('district base name strips 新区/特区 as a whole',
  districtUtil.baseDistrict('浦东新区') === '浦东' &&
  districtUtil.baseDistrict('滨海新区') === '滨海' &&
  districtUtil.baseDistrict('沈北新区') === '沈北' &&
  districtUtil.baseDistrict('北戴河新区') === '北戴河' &&
  districtUtil.baseDistrict('六枝特区') === '六枝' &&
  districtUtil.baseDistrict('清新区') === '清新' &&
  districtUtil.baseDistrict('神农架林区') === '神农架',
  ['浦东新区', '滨海新区', '沈北新区', '北戴河新区', '六枝特区', '清新区'].map(districtUtil.baseDistrict).join(','));
check('short names of 新区/特区 districts match their full names',
  districtUtil.matchesDistrict('浦东', '浦东新区', '上海') &&
  districtUtil.matchesDistrict('沈北', '沈北新区', '沈阳') &&
  districtUtil.matchesDistrict('六枝', '六枝特区', '六盘水') &&
  districtUtil.matchesDistrict('滨海', '滨海新区', '天津') &&
  !districtUtil.matchesDistrict('浦东新', '浦东新区', '上海'));
check('visitedDistrictsFor resolves 浦东/六枝 to 新区/特区 districts',
  JSON.stringify(districtUtil.visitedDistrictsFor(['浦东', '西湖区'], ['浦东新区', '黄浦区'], '上海')) === '["浦东新区"]' &&
  JSON.stringify(districtUtil.visitedDistrictsFor(['六枝'], ['钟山区', '六枝特区'], '六盘水')) === '["六枝特区"]',
  JSON.stringify(districtUtil.visitedDistrictsFor(['浦东', '西湖区'], ['浦东新区', '黄浦区'], '上海')));
check('place short names of 新区/特区 districts resolve to province and prefecture',
  china.provinceForVisit({ countryId: '156', place: '浦东' }).code === '23' &&
  china.prefectureForVisit({ countryId: '156', place: '浦东' }).name === '上海' &&
  china.prefectureForVisit({ countryId: '156', place: '六枝' }).name === '六盘水' &&
  china.prefectureForVisit({ countryId: '156', place: '沈北' }).name === '沈阳' &&
  china.prefectureByName('28', '滨海').name === '天津',
  JSON.stringify({
    pd: china.prefectureForVisit({ countryId: '156', place: '浦东' }),
    lz: china.prefectureForVisit({ countryId: '156', place: '六枝' }),
    sb: china.prefectureForVisit({ countryId: '156', place: '沈北' })
  }));
// 滨海既是江苏盐城的滨海县也是天津的滨海新区，不跨省猜测；有省份上下文时按省份解析（地级层仍是天津）
check('ambiguous 滨海 alias is not guessed across provinces without context',
  china.provinceForVisit({ countryId: '156', place: '滨海' }) === null &&
  china.resolveVisitAttribution({ countryId: '156', place: '滨海', provinceCode: '28' }).prefecture === '天津' &&
  districtUtil.matchesDistrict('滨海', '滨海新区', '天津') &&
  districtUtil.matchesDistrict('滨海', '滨海县', '盐城'));

// 全部旅程搜索文本：正常保存的旅程只存地级市简称，搜「杭州市」「恩施州」「阿里地区」等全称也要命中
const searchFull = china.searchPlaceText({ countryId: '156', place: '西湖区', provinceCode: '02', prefecture: '杭州' });
check('searchPlaceText adds city full name for stored short prefecture',
  searchFull.indexOf('杭州') >= 0 && searchFull.indexOf('杭州市') >= 0, searchFull);
const searchZhou = china.searchPlaceText({ countryId: '156', place: '恩施', provinceCode: '12', prefecture: '恩施' });
check('searchPlaceText adds X州 alias for stored autonomous prefecture short name',
  searchZhou.indexOf('恩施州') >= 0, searchZhou);
const searchRegion = china.searchPlaceText({ countryId: '156', place: '阿里', provinceCode: '14', prefecture: '阿里' });
check('searchPlaceText adds 地区/盟 aliases',
  searchRegion.indexOf('阿里地区') >= 0, searchRegion);
const searchHk = china.searchPlaceText({ countryId: '156', place: '香港', provinceCode: 'HK', prefecture: '香港' });
check('searchPlaceText does not invent city suffixes for HK/MO',
  searchHk.indexOf('香港市') < 0 && searchHk.indexOf('香港特别行政区') >= 0, searchHk);
// 只填省名（浙江）的旅程即使旧记录残留 prefecture 字段，搜索文本也不能带上那座地级市
const searchProvinceOnly = china.searchPlaceText({ countryId: '156', place: '浙江', provinceCode: '02', prefecture: '杭州' });
check('searchPlaceText ignores stale prefecture for province-only visit',
  searchProvinceOnly.indexOf('杭州') < 0 && searchProvinceOnly.indexOf('浙江') >= 0, searchProvinceOnly);
// 旧记录残留的已存地级市与地名解析结果不一致（苏州旅程残留「南京」）：搜索「南京」不能误中苏州旅程
const searchStalePref = china.searchPlaceText({ countryId: '156', place: '苏州', provinceCode: '04', prefecture: '南京' });
check('searchPlaceText ignores stored prefecture that disagrees with resolved city',
  searchStalePref.indexOf('南京') < 0 && searchStalePref.indexOf('苏州') >= 0 && searchStalePref.indexOf('苏州市') >= 0,
  searchStalePref);
// 归不到省份的旧记录仍保留已存地级市字段供搜索（无省码的「灵隐寺 + 杭州」）
const searchNoProvincePref = china.searchPlaceText({ countryId: '156', place: '灵隐寺', prefecture: '杭州' });
check('searchPlaceText keeps stored prefecture for visits without a resolvable province',
  searchNoProvincePref.indexOf('杭州') >= 0 && searchNoProvincePref.indexOf('灵隐寺') >= 0, searchNoProvincePref);

// 已存地级市写成全称/别名（旧数据、手改备份）：与地名同一套 prefectureByName 解析并归一到简称
const storedFullPref = china.prefectureForVisit({ countryId: '156', place: '灵隐寺', provinceCode: '02', prefecture: '杭州市' });
const storedZhouPref = china.prefectureForVisit({ countryId: '156', place: '女儿城', provinceCode: '12', prefecture: '恩施州' });
check('prefectureForVisit resolves stored full-name prefecture to the canonical short name',
  storedFullPref && storedFullPref.name === '杭州' && storedFullPref.code === '02' &&
    storedZhouPref && storedZhouPref.name === '恩施' && storedZhouPref.code === '12',
  JSON.stringify({ hangzhou: storedFullPref && storedFullPref.name, enshi: storedZhouPref && storedZhouPref.name }));
const storedFullAttr = china.resolveVisitAttribution({
  countryId: '156', place: '灵隐寺', provinceCode: '02', prefecture: '杭州市', lon: 120.1, lat: 30.2
});
check('resolveVisitAttribution canonicalizes stored full-name prefecture and keeps same-city coordinates',
  storedFullAttr.provinceCode === '02' && storedFullAttr.prefecture === '杭州' &&
    storedFullAttr.lon === 120.1 && storedFullAttr.lat === 30.2,
  JSON.stringify(storedFullAttr));
const storedFullCityVisit = { countryId: '156', place: '灵隐寺', provinceCode: '02', prefecture: '杭州市', date: '2025-05-01' };
check('stored full-name prefecture lights the city in stats and prefecture stats',
  china.prefectureStats([storedFullCityVisit]).visitedCityCount === 1 &&
    china.prefectureStats([storedFullCityVisit]).visited['02|杭州'] === true &&
    china.visitInPrefecture(storedFullCityVisit, '02', '杭州') === true,
  JSON.stringify(china.prefectureStats([storedFullCityVisit]).byProvince['02']));

// 港澳全称与英文别名也要归到城市，不能只归到省级
const hkMoCases = [
  ['香港特别行政区', 'HK', '香港'],
  ['Hong Kong', 'HK', '香港'],
  ['澳门特别行政区', 'MO', '澳门'],
  ['Macao', 'MO', '澳门'],
  ['Macau', 'MO', '澳门']
];
const hkMoBad = [];
for (const [place, code, pref] of hkMoCases) {
  const a = china.resolveVisitAttribution({ countryId: '156', place });
  const f = china.prefectureForVisit({ countryId: '156', place });
  if (a.provinceCode !== code || a.prefecture !== pref || !f || f.name !== pref) {
    hkMoBad.push([place, a.provinceCode, a.prefecture, f && f.name]);
  }
}
check('HK/MO full names and English aliases resolve to their city prefecture',
  hkMoBad.length === 0, JSON.stringify(hkMoBad));

// 只填省名的旅程编辑后旧记录里可能残留地级市：不能借残留字段把省份旅程算成城市
const staleTw = { countryId: '158', place: '台湾', provinceCode: 'TW', prefecture: '台北' };
check('province-only Taiwan ignores stale stored prefecture',
  china.prefectureForVisit(staleTw) === null &&
    china.resolveVisitAttribution(staleTw).prefecture === '' &&
    china.prefectureStats([staleTw]).visitedCityCount === 0 &&
    china.buildStats([staleTw]).visitedCityCount === 0 &&
    china.prefectureForVisit({ countryId: '156', place: '台湾', prefecture: '台北' }) === null,
  JSON.stringify({ pref: china.prefectureForVisit(staleTw), attr: china.resolveVisitAttribution(staleTw) }));
const staleZhejiang = { countryId: '156', place: '浙江', provinceCode: '02', prefecture: '杭州', date: '2025-05-01' };
check('province-only mainland visit ignores stale stored prefecture',
  china.prefectureForVisit(staleZhejiang) === null && china.resolveVisitAttribution(staleZhejiang).prefecture === '' &&
    china.prefectureStats([staleZhejiang]).visitedCityCount === 0,
  JSON.stringify(china.resolveVisitAttribution(staleZhejiang)));
check('municipality and city-named provinces still count as city',
  china.prefectureForVisit({ countryId: '156', place: '北京', provinceCode: '22', prefecture: '北京' }).name === '北京' &&
    china.prefectureForVisit({ countryId: '156', place: '北京市', provinceCode: '22' }).name === '北京' &&
    china.prefectureForVisit({ countryId: '156', place: '香港', provinceCode: 'HK', prefecture: '香港' }).name === '香港' &&
    china.prefectureForVisit({ countryId: '156', place: '吉林' }).name === '吉林' &&
    china.prefectureForVisit({ countryId: '158', place: '台北', prefecture: '台北' }).name === '台北');

check('isProvinceOnlyPlace exported for pages and books to share',
  china.isProvinceOnlyPlace(china.provinceForVisit(staleZhejiang), '浙江') === true &&
    china.isProvinceOnlyPlace(china.provinceForVisit(staleTw), '台湾省') === true &&
    china.isProvinceOnlyPlace(china.provinceForVisit({ countryId: '156', place: '香港', provinceCode: 'HK' }), '香港') === false &&
    china.isProvinceOnlyPlace(china.provinceForVisit({ countryId: '156', place: '北京' }), '北京') === false,
  JSON.stringify({
    zj: china.isProvinceOnlyPlace(china.provinceForVisit(staleZhejiang), '浙江'),
    hk: china.isProvinceOnlyPlace(china.provinceForVisit({ countryId: '156', place: '香港', provinceCode: 'HK' }), '香港'),
    bj: china.isProvinceOnlyPlace(china.provinceForVisit({ countryId: '156', place: '北京' }), '北京')
  }));

// 旧数据只有地点没有省份编码：青海海南州（共和）改写为地级市短名「海南」后不能被算成海南省
const hainanPrefOld = [
  { countryId: '156', place: '共和', date: '2025-08-12' },
  { countryId: '156', place: '三亚', provinceCode: '31', prefecture: '三亚', date: '2025-09-01' }
];
const hainanPrefStats = china.buildStats(hainanPrefOld);
const qinghaiCard = hainanPrefStats.provinces.find((p) => p.code === '06');
const hainanCard = hainanPrefStats.provinces.find((p) => p.code === '31');
check('same-name prefecture visit keeps original province in buildStats',
  hainanPrefStats.visitedProvinceCount === 2 &&
    qinghaiCard && qinghaiCard.touched === true &&
    hainanCard && hainanCard.touched === true &&
    hainanPrefStats.visitedProvinceCount === china.stampList(hainanPrefOld).length,
  JSON.stringify({ count: hainanPrefStats.visitedProvinceCount, qh: qinghaiCard && qinghaiCard.touched, hn: hainanCard && hainanCard.touched }));
const hainanPrefOnly = china.buildStats([{ countryId: '156', place: '共和', date: '2025-08-12' }]);
check('single same-name prefecture visit touches only its own province',
  hainanPrefOnly.visitedProvinceCount === 1 &&
    hainanPrefOnly.provinces.filter((p) => p.touched).map((p) => p.code).join(',') === '06',
  JSON.stringify(hainanPrefOnly.provinces.filter((p) => p.touched).map((p) => p.code)));

// —— 地点为空的港澳台旅程：省份应点亮（与印章/旅行统计口径一致），但不能凭空点亮城市 ——
const emptyTw = china.buildStats([{ countryId: '158', place: '' }]);
const emptyTwProv = emptyTw.provinces.find((p) => p.code === 'TW');
check('empty-place Taiwan visit lights province but no city',
  emptyTw.visitedProvinceCount === 1 && emptyTw.visitedCityCount === 0 &&
    emptyTwProv.touched === true && emptyTwProv.visited === 0 && emptyTwProv.cities.every((c) => !c.visited) &&
    emptyTw.visitedProvinceCount === china.stampList([{ countryId: '158', place: '' }]).length,
  JSON.stringify({ prov: emptyTw.visitedProvinceCount, city: emptyTw.visitedCityCount, tw: emptyTwProv.visited }));
const emptyHk = china.buildStats([{ countryId: '156', place: '', provinceCode: 'HK' }]);
const emptyMo = china.buildStats([{ countryId: '156', place: '', provinceCode: 'MO' }]);
check('empty-place Hong Kong / Macau visits light their province only',
  emptyHk.visitedProvinceCount === 1 && emptyHk.visitedCityCount === 0 &&
    emptyHk.provinces.find((p) => p.code === 'HK').touched === true &&
    emptyMo.visitedProvinceCount === 1 && emptyMo.visitedCityCount === 0 &&
    emptyMo.provinces.find((p) => p.code === 'MO').touched === true,
  JSON.stringify({
    hk: emptyHk.provinces.find((p) => p.code === 'HK'),
    mo: emptyMo.provinces.find((p) => p.code === 'MO')
  }));

// 异常存储里的省份编码/地级市是对象或原型键：归属计算只认合法省码与字符串，不把脏值写回归属结果
const dirtyAttrVisit = china.resolveVisitAttribution({ countryId: '156', place: '未知小镇', provinceCode: { bad: 1 }, prefecture: { bad: 1 }, lon: '120.1', lat: '30.2' });
const protoAttrVisit = china.resolveVisitAttribution({ countryId: '156', place: '未知小镇', provinceCode: 'constructor' });
check('resolveVisitAttribution ignores dirty stored provinceCode and prefecture',
  dirtyAttrVisit.provinceCode === '' && dirtyAttrVisit.prefecture === '' && dirtyAttrVisit.lon === null && dirtyAttrVisit.lat === null &&
    protoAttrVisit.provinceCode === '' && protoAttrVisit.prefecture === '' && protoAttrVisit.lon === null,
  JSON.stringify({ dirtyAttrVisit, protoAttrVisit }));

const blankCountryPlace = china.provinceForVisit({ place: '门头沟' });
check('missing countryId falls back to domestic province map',
  blankCountryPlace && blankCountryPlace.code === '22', JSON.stringify(blankCountryPlace));
const blankCountryStats = china.buildStats([{ place: '杭州' }, { place: '未知小镇' }]);
check('missing countryId counts as domestic in buildStats',
  blankCountryStats.visitedProvinceCount === 1 && blankCountryStats.visitedCityCount === 1 &&
    blankCountryStats.visitedCityCount === china.prefectureStats([{ place: '杭州' }]).visitedCityCount &&
    blankCountryStats.unknownCities.indexOf('未知小镇') >= 0 && blankCountryStats.unknownCities.indexOf('杭州') < 0,
  JSON.stringify({ prov: blankCountryStats.visitedProvinceCount, city: blankCountryStats.visitedCityCount, unknown: blankCountryStats.unknownCities }));

// —— 异常国家编码与地点字段：0/NaN/'0' 按国内 156，非字符串地点不计入未归类城市 ——
const zeroCountryStats = china.buildStats([
  { countryId: 0, place: '杭州', date: '2025-01-01' },
  { countryId: '0', place: '苏州', date: '2025-01-02' },
  { countryId: NaN, place: '成都', date: '2025-01-03' }
]);
check('numeric 0/NaN and string 0 countryId fall back to domestic 156',
  china.countryCode(0) === '' && china.countryCode('0') === '' && china.countryCode(NaN) === '' &&
    china.countryCode(' 392 ') === '392' && china.countryCode('158') === '158' &&
    china.provinceForVisit({ countryId: '0', place: '杭州' }).code === '02' &&
    china.provinceForVisit({ countryId: NaN, place: '成都' }).code === '32' &&
    zeroCountryStats.visitedProvinceCount === 3 &&
    china.buildStats([{ countryId: '392', place: '京都' }]).visitedProvinceCount === 0,
  JSON.stringify({ prov: zeroCountryStats.visitedProvinceCount, zero: china.provinceForVisit({ countryId: '0', place: '杭州' }) }));
const badPlaceStats = china.buildStats([
  { countryId: '156', place: { bad: 1 }, date: '2025-01-01' },
  { countryId: '156', place: 123, date: '2025-01-02' }
]);
check('non-string place names are not counted as unknown cities',
  badPlaceStats.unknownCities.length === 0 && badPlaceStats.visitedProvinceCount === 0,
  JSON.stringify({ unknown: badPlaceStats.unknownCities, prov: badPlaceStats.visitedProvinceCount }));

// —— 归属解析口径：地名优先于残留 prefecture、港澳台显式省码不被大陆同名区县抢走、上下文与坐标容错 ——
const stalePrefCity = china.prefectureForVisit({ countryId: '156', place: '苏州', provinceCode: '04', prefecture: '南京' });
check('place-derived prefecture beats stale stored prefecture',
  !!stalePrefCity && stalePrefCity.name === '苏州',
  JSON.stringify(stalePrefCity));
const resolvedCtx = china.attributionContext({ countryId: '156', place: '杭州', provinceCode: '32', prefecture: '' });
const stalePrefCtx = china.attributionContext({ countryId: '156', place: '苏州', provinceCode: '04', prefecture: '南京' });
check('attributionContext prefers resolved province/prefecture over stale stored fields',
  resolvedCtx.provinceCode === '02' && resolvedCtx.prefecture === '杭州' &&
    stalePrefCtx.provinceCode === '04' && stalePrefCtx.prefecture === '苏州',
  JSON.stringify({ resolvedCtx, stalePrefCtx }));
const specialExplicit = [
  { countryId: '156', place: '东区', provinceCode: 'HK' },
  { countryId: '156', place: '大同区', provinceCode: 'TW' },
  { countryId: '156', place: '中山区', provinceCode: 'TW' },
  { countryId: '156', place: '松山区', provinceCode: 'TW' }
];
const specialBad = [];
for (const visit of specialExplicit) {
  const p = china.provinceForVisit(visit);
  if (!p || p.code !== visit.provinceCode) specialBad.push([visit.place, p && p.code]);
}
check('HK/TW explicit province code beats mainland district aliases',
  specialBad.length === 0 &&
    china.prefectureForVisit({ countryId: '156', place: '大同区', provinceCode: 'TW' }).name === '台北' &&
    china.prefectureForVisit({ countryId: '156', place: '东区', provinceCode: 'HK' }).name === '香港',
  JSON.stringify(specialBad));
const objCountryVisits = [
  { countryId: { bad: 1 }, place: '杭州', date: '2025-01-01' },
  { countryId: true, place: '杭州', date: '2025-01-02' },
  { countryId: ['392'], place: '杭州', date: '2025-01-03' }
];
const objCountryCity = util.buildStats(objCountryVisits, options);
const objCountryPrefecture = china.prefectureStats(objCountryVisits);
check('object/boolean/array countryId counted as domestic in both stats paths',
  objCountryCity.visitedCityCount === 1 && objCountryPrefecture.visitedCityCount === 1 &&
    china.buildStats(objCountryVisits).visitedCityCount === 1,
  JSON.stringify({ plainCities: objCountryCity.visitedCityCount, prefCities: objCountryPrefecture.visitedCityCount }));
const dirtyCoordsAttr = china.resolveVisitAttribution({ countryId: '156', place: '杭州', provinceCode: '02', prefecture: '杭州', lon: '  ', lat: [] });
const boolCoordsAttr = china.resolveVisitAttribution({ countryId: '156', place: '杭州', provinceCode: '02', prefecture: '杭州', lon: true, lat: true });
const numStrCoordsAttr = china.resolveVisitAttribution({ countryId: '156', place: '杭州', provinceCode: '02', prefecture: '杭州', lon: '120.1', lat: ' 30.2 ' });
check('resolveVisitAttribution rejects blank/array/boolean coords but keeps numeric strings',
  dirtyCoordsAttr.lon === null && dirtyCoordsAttr.lat === null &&
    boolCoordsAttr.lon === null && boolCoordsAttr.lat === null &&
    numStrCoordsAttr.lon === 120.1 && numStrCoordsAttr.lat === 30.2,
  JSON.stringify({ dirtyCoordsAttr, boolCoordsAttr, numStrCoordsAttr }));

// 跨省同名简称（平山、开平…）在 provinceForVisit 里是未归类：buildStats 不能再经旧城市表点亮某个省/城市，
// 否则护照页会显示已点亮 N 个省份却没有对应印章
const unclassifiedPlaces = ['平山', '开平', '龙山', '襄城', '沙湾', '安宁', '城中', '海城', '东兴', '海州', '连山', '龙港', '新城', '河口', '河东', '新兴', '梨树'];
const unclassifiedBad = [];
for (let i = 0; i < unclassifiedPlaces.length; i++) {
  const name = unclassifiedPlaces[i];
  const visits = [{ id: 'amb-' + i, countryId: '156', place: name, date: '2025-01-01' }];
  const stats = china.buildStats(visits);
  const stamps = china.stampList(visits);
  if (stats.visitedProvinceCount !== 0 || stamps.length !== 0 || stats.visitedCityCount !== 0 ||
      stats.unknownCities.indexOf(name) < 0) {
    unclassifiedBad.push([name, stats.visitedProvinceCount, stamps.length, stats.visitedCityCount]);
  }
}
check('ambiguous short place names stay unclassified in stats and stamps',
  unclassifiedBad.length === 0, JSON.stringify(unclassifiedBad));
const ambiguousExplicit = [{ id: 'amb-x', countryId: '156', place: '平山', provinceCode: '03', date: '2025-01-01' }];
const ambiguousExplicitStats = china.buildStats(ambiguousExplicit);
check('ambiguous place with explicit province code still lights that province',
  ambiguousExplicitStats.visitedProvinceCount === 1 && ambiguousExplicitStats.visitedCityCount === 0 &&
    china.stampList(ambiguousExplicit).length === 1 &&
    ambiguousExplicitStats.provinces.filter((p) => p.touched).map((p) => p.code).join(',') === '03',
  JSON.stringify({ prov: ambiguousExplicitStats.visitedProvinceCount, city: ambiguousExplicitStats.visitedCityCount }));
const dirtySpecialVisits = [
  { id: 'sp-1', countryId: '156', place: 123, provinceCode: 'HK', date: '2025-01-01' },
  { id: 'sp-2', countryId: '156', place: { bad: 1 }, provinceCode: 'MO', date: '2025-01-02' },
  { id: 'sp-3', countryId: '156', place: '香港', date: '2025-01-03' }
];
const dirtySpecialStats = china.buildStats(dirtySpecialVisits);
const hkStat = dirtySpecialStats.provinces.find((p) => p.code === 'HK');
const moStat = dirtySpecialStats.provinces.find((p) => p.code === 'MO');
check('non-string places do not count as special-region city names',
  dirtySpecialStats.visitedProvinceCount === 2 && hkStat.visited === 1 && moStat.visited === 0 &&
    hkStat.cities.every((c) => c.name !== '[object Object]' && c.name !== '123'),
  JSON.stringify({ prov: dirtySpecialStats.visitedProvinceCount, hk: hkStat.visited, mo: moStat.visited }));

// —— 港澳常用片区简称（九龙、氹仔等）留在本特别行政区，不被大陆同名区县别名（九龙→四川甘孜）抢走 ——
const hkKowloon = china.provinceForVisit({ countryId: '156', place: '九龙', provinceCode: 'HK', prefecture: '香港' });
const moTaipa = china.provinceForVisit({ countryId: '156', place: '氹仔', provinceCode: 'MO', prefecture: '澳门' });
const mainlandKowloon = china.provinceForVisit({ countryId: '156', place: '九龙' });
check('HK/MO area shorthand stays in the SAR',
  hkKowloon && hkKowloon.code === 'HK' && moTaipa && moTaipa.code === 'MO' && mainlandKowloon && mainlandKowloon.code === '32',
  JSON.stringify({ hk: hkKowloon && hkKowloon.code, mo: moTaipa && moTaipa.code, mainland: mainlandKowloon && mainlandKowloon.code }));
const hkKowloonAttr = china.resolveVisitAttribution({ countryId: '156', place: '九龙', provinceCode: 'HK', prefecture: '香港', lon: 114.17, lat: 22.32 });
check('editing HK journey to Kowloon keeps HK, city and coords',
  hkKowloonAttr.provinceCode === 'HK' && hkKowloonAttr.prefecture === '香港' &&
    hkKowloonAttr.lon === 114.17 && hkKowloonAttr.lat === 22.32,
  JSON.stringify(hkKowloonAttr));
// 台湾旅程改成未收录县市（花莲县）：不再沿用旧城市台北与台北坐标
const twHualienAttr = china.resolveVisitAttribution({ countryId: '156', place: '花莲县', provinceCode: 'TW', prefecture: '台北', lon: 121.5, lat: 25 });
check('TW unlisted county drops stale city and coords',
  twHualienAttr.provinceCode === 'TW' && twHualienAttr.prefecture === '' && twHualienAttr.lon === null && twHualienAttr.lat === null,
  JSON.stringify(twHualienAttr));
const twDistrictAttr = china.resolveVisitAttribution({ countryId: '156', place: '信义区', provinceCode: 'TW', prefecture: '台北', lon: 121.5, lat: 25 });
check('TW district inside stored city keeps city and coords',
  twDistrictAttr.provinceCode === 'TW' && twDistrictAttr.prefecture === '台北' && twDistrictAttr.lon === 121.5 && twDistrictAttr.lat === 25,
  JSON.stringify(twDistrictAttr));
const twTaichungAttr = china.resolveVisitAttribution({ countryId: '156', place: '台中', provinceCode: 'TW', prefecture: '台北', lon: 121.5, lat: 25 });
check('TW city change updates city and clears coords',
  twTaichungAttr.provinceCode === 'TW' && twTaichungAttr.prefecture === '台中' && twTaichungAttr.lon === null && twTaichungAttr.lat === null,
  JSON.stringify(twTaichungAttr));

// —— 省份名称本身作为地点：旅程列表与回忆卡片不再重复拼接省份（「北京市 · 北京」），下级地名照常带省份 ——
const selfChecks = [
  ['北京市', '156', true], ['北京', '156', true], ['浙江省', '156', true],
  ['香港特别行政区', '156', true], ['澳门特别行政区', '156', true], ['台湾省', '158', true],
  ['中国台湾省', '156', true], ['台北', '158', false], ['杭州市', '156', false]
];
const selfResults = selfChecks.map(([place, countryId]) =>
  china.isProvinceSelfPlace(china.provinceForVisit({ countryId, place }), place));
const hkWanChai = china.provinceForVisit({ countryId: '156', place: '铜锣湾', provinceCode: 'HK' });
check('isProvinceSelfPlace recognizes province short/full names but not lower-level places',
  selfResults.every((value, index) => value === selfChecks[index][2]) &&
    china.isProvinceSelfPlace(null, '北京市') === false &&
    china.isProvinceSelfPlace(hkWanChai, '铜锣湾') === false &&
    china.isProvinceSelfPlace(china.provinceForVisit({ place: '北京' }), ' 北京 ') === true,
  JSON.stringify(selfChecks.map(([place], index) => place + ':' + selfResults[index])));

// —— 港澳单城市兜底：从省份页直接添加（只有省码、没有 prefecture）的特区内地名也归唯一城市条目 ——
const hkCwbVisit = { id: 'hk-cwb', countryId: '156', countryZh: '中国', place: '铜锣湾', provinceCode: 'HK', date: '2025-08-12', photos: ['local://photos/hkcwb.jpg'], photoThumbs: {}, videos: [], createdAt: 1 };
const moTaipaVisit = { id: 'mo-taipa', countryId: '156', countryZh: '中国', place: '氹仔', provinceCode: 'MO', date: '2025-08-13', photos: [], videos: [], createdAt: 2 };
const hkCwbPref = china.prefectureForVisit(hkCwbVisit);
const moTaipaPref = china.prefectureForVisit(moTaipaVisit);
const hkCwbAttr = china.resolveVisitAttribution({ countryId: '156', place: '铜锣湾', provinceCode: 'HK', lon: 114.18, lat: 22.28 });
const moTaipaAttr = china.resolveVisitAttribution({ countryId: '156', place: '氹仔', provinceCode: 'MO' });
const hkCwbPrefStats = china.prefectureStats([hkCwbVisit]);
const hkCwbInsights = require('../miniprogram/utils/insights.js').buildInsights([hkCwbVisit]);
const hkBooks = require('../miniprogram/utils/books.js');
const hkCwbBookKey = hkBooks.bookKeyOf(hkCwbVisit);
const hkNamedBookKey = hkBooks.bookKeyOf(Object.assign({}, hkCwbVisit, { id: 'hk-named', place: '香港', prefecture: '香港' }));
check('HK/MO places without stored prefecture fall back to the single SAR city',
  !!hkCwbPref && hkCwbPref.name === '香港' && !!moTaipaPref && moTaipaPref.name === '澳门' &&
    hkCwbAttr.provinceCode === 'HK' && hkCwbAttr.prefecture === '香港' &&
    hkCwbAttr.lon === 114.18 && hkCwbAttr.lat === 22.28 &&
    moTaipaAttr.provinceCode === 'MO' && moTaipaAttr.prefecture === '澳门',
  JSON.stringify({ hk: hkCwbPref && hkCwbPref.name, mo: moTaipaPref && moTaipaPref.name, hkAttr: hkCwbAttr, moAttr: moTaipaAttr }));
check('HK/MO single-city fallback keeps city stats, insights and books consistent',
  hkCwbPrefStats.visitedCityCount === 1 && hkCwbPrefStats.byProvince.HK.visited === 1 &&
    hkCwbInsights.cities === 1 && hkCwbInsights.provinces === 1 &&
    hkCwbInsights.topCities.length === 1 && hkCwbInsights.topCities[0].name === '香港' &&
    hkBooks.bookKeyOf(hkCwbVisit) === hkNamedBookKey && hkCwbBookKey === 'HK|香港',
  JSON.stringify({ pref: hkCwbPrefStats.visitedCityCount, ins: { cities: hkCwbInsights.cities, top: hkCwbInsights.topCities.map((c) => c.name) }, book: hkCwbBookKey }));
check('HK/MO fallback still ignores empty, dirty and unlisted TW places',
  china.prefectureForVisit({ countryId: '156', place: '', provinceCode: 'HK' }) === null &&
    china.prefectureForVisit({ countryId: '156', place: 123, provinceCode: 'MO' }) === null &&
    china.prefectureForVisit({ countryId: '156', place: { bad: 1 }, provinceCode: 'HK' }) === null &&
    china.resolveVisitAttribution({ countryId: '156', place: '', provinceCode: 'HK' }).prefecture === '' &&
    china.resolveVisitAttribution({ countryId: '156', place: { bad: 1 }, provinceCode: 'HK' }).prefecture === '' &&
    china.prefectureForVisit({ countryId: '158', place: '花莲县', provinceCode: 'TW' }) === null &&
    china.resolveVisitAttribution({ countryId: '158', place: '花莲县', provinceCode: 'TW', prefecture: '台北' }).prefecture === '',
  JSON.stringify({
    emptyHk: china.resolveVisitAttribution({ countryId: '156', place: '', provinceCode: 'HK' }),
    dirtyHk: china.resolveVisitAttribution({ countryId: '156', place: { bad: 1 }, provinceCode: 'HK' }),
    tw: china.prefectureForVisit({ countryId: '158', place: '花莲县', provinceCode: 'TW' })
  }));

// —— 搜索文本包含英文国家名：旅行统计按 countryEn 显示的国家榜单行点击后能搜到对应旅程；脏值不再混入 ——
const searchEn = china.searchPlaceText({ countryId: '392', place: '东京', countryZh: { bad: 1 }, countryEn: 'Japan' });
const searchDirty = china.searchPlaceText({ countryId: '156', place: 123, prefecture: 456, countryZh: null, countryEn: ['Japan'] });
check('searchPlaceText includes countryEn and ignores non-string fields',
  searchEn.indexOf('Japan') >= 0 && searchEn.indexOf('[object Object]') < 0 &&
    searchDirty === '',
  JSON.stringify({ searchEn, searchDirty }));

// —— 地区名与地点同名 / 只差行政后缀的判断：全部旅程、日历、那年今日、城市页与海报共用 ——
check('sameRegionName suppresses identical or suffix-only region names',
  china.sameRegionName('日本', '日本') === true &&
    china.sameRegionName(' 新加坡 ', '新加坡') === true &&
    china.sameRegionName('浙江省', '浙江') === true &&
    china.sameRegionName('浙江', '浙江省') === true &&
    china.sameRegionName('香港特别行政区', '香港') === true &&
    china.sameRegionName('新疆维吾尔自治区', '新疆维吾尔自治区') === true &&
    china.sameRegionName('日本', '东京') === false &&
    china.sameRegionName('中国', '杭州') === false &&
    china.sameRegionName('', '日本') === false &&
    china.sameRegionName('日本', '') === false &&
    china.sameRegionName(null, undefined) === false,
  JSON.stringify({
    same: china.sameRegionName('日本', '日本'),
    diff: china.sameRegionName('日本', '东京'),
    empty: china.sameRegionName('', '日本')
  }));

// —— 数值省码/地级市转成链接文本：字符串原样保留，数值去 0/NaN，对象/数组等脏值按空串 ——
check('codeText keeps strings, converts finite non-zero numbers and drops dirty values',
  china.codeText('33') === '33' && china.codeText('TW') === 'TW' &&
    china.codeText(33) === '33' && china.codeText('') === '' &&
    china.codeText(0) === '' && china.codeText(NaN) === '' && china.codeText(Infinity) === '' &&
    china.codeText({ bad: 1 }) === '' && china.codeText([33]) === '' &&
    china.codeText(null) === '' && china.codeText(undefined) === '',
  JSON.stringify({
    str: china.codeText('33'),
    num: china.codeText(33),
    zero: china.codeText(0),
    obj: china.codeText({ bad: 1 })
  }));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
