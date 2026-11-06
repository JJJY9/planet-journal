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

const data = require('../miniprogram/packageScene/data/cn-provinces.js');
const cities = require('../miniprogram/packageScene/data/cities.js');
const compact = require('../miniprogram/packageScene/data/cn-cities.js');
const util = require('../miniprogram/packageScene/utils/provinces.js');

const cnCities = cities['156'] || [];
const codes = Object.keys(data.names);
check('31 mainland provinces', data.order.length === 31 && codes.length === 31, data.order.length + '/' + codes.length);
check('province order matches names', data.order.every((code) => !!data.names[code]));
check('all city names mapped', Object.keys(data.cityProvince).length === cnCities.length, Object.keys(data.cityProvince).length + '/' + cnCities.length);
check('every mapped city belongs to China', cnCities.every((rec) => !!data.cityProvince[rec[2]]));
check('every mapping has a province', Object.keys(data.cityProvince).every((name) => !!data.names[data.cityProvince[name]]));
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
check('compact CN city data matches', (compact['156'] || []).length === cnCities.length);
check('compact TW city data present', (compact['158'] || []).length === (cities['158'] || []).length);
check(
  'compact city names match',
  (compact['156'] || []).every((rec, i) => rec[2] === cnCities[i][2] && rec[0] === cnCities[i][0] && rec[1] === cnCities[i][1])
);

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

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
