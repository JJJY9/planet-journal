// “我的小书”聚合测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const books = require('../miniprogram/utils/books.js');
const districtUtil = require('../miniprogram/utils/districts.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const visits = [
  { countryId: '156', countryZh: '中国', place: '成都', date: '2024-02-11', photos: ['a'], videos: [] },
  { countryId: '156', countryZh: '中国', place: '昆山', date: '2024-10-01', photos: ['b', 'c'], videos: [] },
  { countryId: '156', countryZh: '中国', place: '成都', date: '2025-01-01', photos: ['d'], videos: [] },
  { countryId: '156', countryZh: '中国', place: '北京', date: '2023-01-01', photos: [], videos: [] },
  { countryId: '158', countryZh: '中国台湾省', place: '台北', date: '2023-06-01', photos: ['e'], videos: [] },
  { countryId: '156', countryZh: '中国', place: '杭州', date: '2024-09-20', photos: [], videos: [{ src: 'v', thumb: 'vt', duration: 12 }] }
];
const list = books.buildBooks(visits, (visit) => 'cover-' + visit.place);
check('books group by prefecture', list.length === 4, list.map((b) => b.name).join(','));
check('empty-photo visit skipped', !list.some((b) => b.name === '北京'));
const chengdu = list.find((b) => b.name === '成都');
check('Chengdu book merges two visits', chengdu && chengdu.photoCount === 2 && chengdu.provinceName === '四川', JSON.stringify(chengdu));
check('Chengdu date range', chengdu && chengdu.dateRange === '2024.02.11 — 2025.01.01', chengdu && chengdu.dateRange);
check('Chengdu cover', chengdu && chengdu.cover === 'cover-成都', chengdu && chengdu.cover);
const suzhou = list.find((b) => b.name === '苏州');
check('Kunshan merges into Suzhou', suzhou && suzhou.photoCount === 2 && suzhou.provinceName === '江苏', JSON.stringify(suzhou));
check('Taipei book', list.find((b) => b.name === '台北') && list.find((b) => b.name === '台北').provinceCode === 'TW');
const hangzhou = list.find((b) => b.name === '杭州');
check('video-only book included', hangzhou && hangzhou.videoCount === 1 && hangzhou.mediaCount === 1 && hangzhou.photoCount === 0, JSON.stringify(hangzhou));
check('newest book first', list[0].name === '成都', list[0].name);
check('district full name matches', districtUtil.matchesDistrict('锦江区', '锦江区'));
check('district short name matches', districtUtil.matchesDistrict('锦江', '锦江区'));
check('district unrelated does not match', !districtUtil.matchesDistrict('成都', '锦江区'));
check('prefecture lookup', books.prefectureOf('04', '昆山').name === '苏州');

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
