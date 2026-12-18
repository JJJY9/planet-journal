// 旅行统计纯逻辑测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const insights = require('../miniprogram/utils/insights.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const visits = [
  { countryId: '392', countryZh: '日本', place: '京都', date: '2025-08-12', photos: ['a', 'b', 'c'], videos: [{ src: 'v' }] },
  { countryId: '392', countryZh: '日本', place: '东京', date: '2025-08-15', photos: ['d', 'e'] },
  { countryId: '250', countryZh: '法国', place: '巴黎', date: '2024-10-03', photos: [] },
  { countryId: '392', countryZh: '日本', place: '京都', date: '2024-02-11', photos: ['f', 'g', 'h', 'i'] },
  { countryId: '352', countryZh: '冰岛', place: '雷克雅未克', date: '2022-09-20', photos: ['j'] }
];

const stats = insights.buildInsights(visits);
check('journey and place counts', stats.journeys === 5 && stats.countries === 3 && stats.cities === 4, JSON.stringify(stats));
const mergedCountries = insights.buildInsights([
  { countryId: '156', countryZh: '中国', place: '北京', date: '2025-01-01' },
  { countryId: '158', countryZh: '中国台湾省', place: '台北', date: '2025-02-01' }
]);
check('China mainland/Taiwan group as provinces', mergedCountries.countries === 2 && mergedCountries.cities === 2, JSON.stringify(mergedCountries));
const chinaProvinces = insights.buildInsights([
  { countryId: '156', countryZh: '中国', place: '北京', date: '2025-01-01' },
  { countryId: '156', countryZh: '中国', place: '杭州', date: '2025-02-01' },
  { countryId: '158', countryZh: '中国台湾省', place: '台北', date: '2025-03-01' }
]);
const countyMerge = insights.buildInsights([
  { countryId: '156', countryZh: '中国', place: '昆山', date: '2024-01-01' },
  { countryId: '156', countryZh: '中国', place: '苏州', date: '2024-02-01' }
]);
check('county city groups into prefecture city', countyMerge.cities === 1 && countyMerge.topCities[0].name === '苏州', JSON.stringify(countyMerge.topCities));
const unknownPlace = insights.buildInsights([{ countryId: '156', countryZh: '中国', place: '我的家乡', date: '2025-01-01', photos: ['x'] }]);
check('unclassified Chinese place not counted as province/city', unknownPlace.journeys === 1 && unknownPlace.countries === 0 && unknownPlace.cities === 0 && unknownPlace.photos === 1, JSON.stringify(unknownPlace));
check('China trips group by province', chinaProvinces.countries === 3 && chinaProvinces.cities === 3, JSON.stringify(chinaProvinces));
const provinceOnly = insights.buildInsights([
  { countryId: '156', countryZh: '中国', place: '浙江', date: '2025-01-01', photos: ['a'] },
  { countryId: '156', countryZh: '中国', place: '浙江省', date: '2025-02-01' },
  { countryId: '156', countryZh: '中国', place: '海南', date: '2025-03-01' },
  { countryId: '158', countryZh: '中国台湾省', place: '台湾', date: '2025-04-01' }
]);
check('province-only Chinese places count as provinces but not cities',
  provinceOnly.journeys === 4 && provinceOnly.countries === 3 && provinceOnly.cities === 0 &&
    provinceOnly.topCities.length === 0 && provinceOnly.topCountries.length === 3 && provinceOnly.photos === 1,
  JSON.stringify({ countries: provinceOnly.countries, cities: provinceOnly.cities, top: provinceOnly.topCities }));
const foreignNoPlace = insights.buildInsights([
  { countryId: '392', countryZh: '日本', place: '京都', date: '2025-01-01' },
  { countryId: '392', countryZh: '日本', place: '', date: '2025-02-01' },
  { countryId: '250', countryZh: '法国', place: '   ', date: '2025-03-01' }
]);
check('foreign trips without place count as country only, not city',
  foreignNoPlace.countries === 2 && foreignNoPlace.cities === 1 &&
    foreignNoPlace.topCities.length === 1 && foreignNoPlace.topCities[0].name === '京都' && foreignNoPlace.topCities[0].journeys === 1,
  JSON.stringify(foreignNoPlace.topCities));
const mixedProvinceOnly = insights.buildInsights([
  { countryId: '156', countryZh: '中国', place: '浙江', date: '2025-01-01' },
  { countryId: '156', countryZh: '中国', place: '杭州', date: '2025-02-01' }
]);
check('province-only trip does not add a city next to prefecture trip',
  mixedProvinceOnly.countries === 1 && mixedProvinceOnly.cities === 1 &&
    mixedProvinceOnly.topCities[0].name === '杭州' && mixedProvinceOnly.topCities[0].journeys === 1,
  JSON.stringify(mixedProvinceOnly.topCities));
check('media counts', stats.photos === 10 && stats.videos === 1, stats.photos + '/' + stats.videos);
check('average photos', stats.averagePhotos === 2, stats.averagePhotos);
check('date range', stats.firstDate === '2022.09.20' && stats.lastDate === '2025.08.15', stats.firstDate + '—' + stats.lastDate);
check('span days', stats.spanDays > 1000, stats.spanDays);
check('active years and streak', stats.activeYears === 3 && stats.streak === 2, stats.activeYears + '/' + stats.streak);
check('busiest year', stats.busiestYear === 2025 && stats.busiestYearJourneys === 2, stats.busiestYear + '/' + stats.busiestYearJourneys);
check('peak month', stats.peakMonth === 8 && stats.peakMonthCount === 2, stats.peakMonth + '/' + stats.peakMonthCount);
check('all months rendered', stats.months.length === 12 && stats.months[7].count === 2 && stats.months[0].count === 0);

check('years sorted newest first', stats.years.map((y) => y.year).join(',') === '2025,2024,2022');
const y2025 = stats.years[0];
check('year country count', y2025.countryCount === 1 && y2025.journeys === 2 && y2025.photos === 5, JSON.stringify(y2025));
check('year month bars', y2025.monthBars[7].count === 2 && y2025.monthBars[0].count === 0);
check('year bar percent', y2025.barPercent === 100, y2025.barPercent);

check('top country first', stats.topCountries[0].name === '日本' && stats.topCountries[0].journeys === 3, JSON.stringify(stats.topCountries));
check('top country percent', stats.topCountries[0].percent === 100, stats.topCountries[0].percent);
check('tie broken by photos', stats.topCountries[1].name === '冰岛', JSON.stringify(stats.topCountries.map((c) => c.name)));
check('top city', stats.topCities[0].name === '京都' && stats.topCities[0].journeys === 2, JSON.stringify(stats.topCities));

const empty = insights.buildInsights([]);
check('empty insights safe', empty.journeys === 0 && empty.years.length === 0 && empty.months.length === 12 && empty.streak === 0);
const undated = insights.buildInsights([
  { countryId: '156', place: '杭州', date: 'abcd', photos: ['x'] },
  { countryId: '156', place: '苏州', date: '2025-02-30', photos: [] }
]);
check('undated visits keep stats but no year buckets or date range',
  undated.journeys === 2 && undated.photos === 1 && undated.activeYears === 0 &&
  undated.years.length === 0 && undated.firstDate === '' && undated.busiestYear === 0,
  JSON.stringify({ journeys: undated.journeys, activeYears: undated.activeYears, firstDate: undated.firstDate }));
check('empty date range', empty.firstDate === '' && empty.spanDays === 0);

const protoCountry = insights.buildInsights([
  { countryId: '__proto__', countryZh: '原型国', place: '原型城', date: '2025-01-01', photos: [] }
]);
check(
  'prototype-key country id counted',
  protoCountry.countries === 1 && protoCountry.cities === 1 && protoCountry.years[0].countryCount === 1,
  JSON.stringify({ countries: protoCountry.countries, cities: protoCountry.cities, yearCountry: protoCountry.years[0].countryCount })
);
check('streak with gap', insights.longestStreak([2019, 2020, 2021, 2023]) === 3);
check('streak empty', insights.longestStreak([]) === 0);
check('streak single', insights.longestStreak([2020]) === 1);
check('same day span is one day', insights.daysBetween('2024-01-01', '2024-01-01') === 1);
check('reversed span is zero', insights.daysBetween('2024-02-01', '2024-01-01') === 0);

const messyDates = insights.buildInsights([
  { countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', photos: ['a'] },
  { countryId: '156', countryZh: '中国', place: '北京', date: 'abcd', photos: ['b'] },
  { countryId: '156', countryZh: '中国', place: '成都', date: '202x-01-01', photos: [] },
  { countryId: '156', countryZh: '中国', place: '西安', date: '1899-01-01', photos: [] },
  { countryId: '156', countryZh: '中国', place: '南京', date: '2025-99-01', photos: [] }
]);
check(
  'invalid dates ignored in range and year buckets',
  messyDates.firstDate === '2025.08.12' && messyDates.lastDate === '2025.08.12' &&
    messyDates.years.length === 1 && messyDates.years[0].year === 2025 && messyDates.years[0].journeys === 1,
  JSON.stringify({ first: messyDates.firstDate, last: messyDates.lastDate, years: messyDates.years.map((y) => y.year) })
);
check('journeys with invalid dates still count media',
  messyDates.journeys === 5 && messyDates.photos === 2 && messyDates.spanDays === 1,
  JSON.stringify({ journeys: messyDates.journeys, photos: messyDates.photos, span: messyDates.spanDays }));

// —— 异常存储里 photos/videos 不是数组：按空列表计，统计不再出现 NaN 或按字符数虚计 ——
const oddMedia = insights.buildInsights([
  { countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', photos: {}, videos: 'abc' },
  { countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-13', photos: ['a'], videos: [] }
]);
check('non-array photos/videos count as empty without NaN',
  oddMedia.photos === 1 && oddMedia.videos === 0 && oddMedia.averagePhotos === 0.5 &&
    oddMedia.years.length === 1 && oddMedia.years[0].photos === 1 && oddMedia.years[0].videos === 0,
  JSON.stringify({ photos: oddMedia.photos, videos: oddMedia.videos, avg: oddMedia.averagePhotos, years: oddMedia.years }));

// —— 数组里混入脏条目：只计有效媒体元素 ——
const dirtyElementInsights = insights.buildInsights([
  { countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', photos: [null, '', 'a', 3], videos: [{ src: 'v' }, { thumb: 't' }, null, 'bad'] }
]);
check('dirty media elements ignored in insights counts',
  dirtyElementInsights.photos === 1 && dirtyElementInsights.videos === 1 &&
    dirtyElementInsights.years.length === 1 && dirtyElementInsights.years[0].photos === 1 && dirtyElementInsights.years[0].videos === 1,
  JSON.stringify({ photos: dirtyElementInsights.photos, videos: dirtyElementInsights.videos, years: dirtyElementInsights.years }));

// —— 异常存储里境外国家/地点名称不是字符串：统计榜不出现 [object Object]，脏地点不算城市 ——
const dirtyNames = insights.buildInsights([
  { countryId: '250', countryZh: { zh: '法国' }, countryEn: 42, place: { p: 1 }, date: '2025-05-01', photos: ['a'] },
  { countryId: '392', countryZh: { bad: 1 }, countryEn: 'Japan', place: ['京都'], date: '2025-05-02', photos: ['b'] },
  { countryId: 392, countryZh: '日本', countryEn: 'Japan', place: ' 大阪 ', date: '2025-05-03', photos: [] }
]);
const dirtyCountryNames = dirtyNames.topCountries.map((c) => c.name);
const dirtyCityNames = dirtyNames.topCities.map((c) => c.name);
check('non-string country/place names fall back instead of [object Object]',
  dirtyNames.countries === 2 && dirtyNames.cities === 1 &&
    dirtyCountryNames.indexOf('未知国家') >= 0 && dirtyCountryNames.indexOf('日本') >= 0 &&
    dirtyCityNames.length === 1 && dirtyCityNames[0] === '大阪' &&
    dirtyCountryNames.concat(dirtyCityNames).every((name) => typeof name === 'string' && name.indexOf('[object') < 0),
  JSON.stringify({ countries: dirtyNames.topCountries, cities: dirtyNames.topCities }));
check('numeric countryId merges with string countryId in year buckets',
  dirtyNames.years.length === 1 && dirtyNames.years[0].countryCount === 2,
  JSON.stringify(dirtyNames.years.map((y) => ({ year: y.year, countryCount: y.countryCount }))));

// —— 缺失 countryId 的旧旅程按国内口径：不混进境外榜单，也不把未识别地点算成「未知国家」 ——
const blankCountryInsights = insights.buildInsights([
  { place: '杭州', date: '2025-01-01', photos: ['a'] },
  { place: '未知小镇', date: '2025-01-02', photos: [] }
]);
check('missing countryId treated as domestic in insights',
  blankCountryInsights.countries === 1 && blankCountryInsights.cities === 1 &&
    blankCountryInsights.topCountries.length === 1 && blankCountryInsights.topCountries[0].name === '浙江' &&
    blankCountryInsights.topCities.length === 1 && blankCountryInsights.topCities[0].name === '杭州' &&
    blankCountryInsights.years.length === 1 && blankCountryInsights.years[0].countryCount === 1,
  JSON.stringify({ countries: blankCountryInsights.topCountries, cities: blankCountryInsights.topCities, years: blankCountryInsights.years }));

// —— 境外国家编码与国内省份编码相同时（如异常备份里澳大利亚写成两位 '03'，与江西 '03' 相同）：
// 国内省份与境外国家分开计数，不能合并成一项 ——
const codeCollide = insights.buildInsights([
  { countryId: '156', countryZh: '中国', place: '南昌', date: '2025-08-12', photos: ['a'] },
  { countryId: '03', countryZh: '澳大利亚', place: '悉尼', date: '2025-08-13', photos: ['b'] }
]);
check('foreign countryId equal to a province code stays separate from the province',
  codeCollide.countries === 2 && codeCollide.cities === 2 &&
    codeCollide.topCountries.length === 2 &&
    codeCollide.years.length === 1 && codeCollide.years[0].countryCount === 2 &&
    codeCollide.topCountries.map((c) => c.name).sort().join(',') === '江西,澳大利亚',
  JSON.stringify({ countries: codeCollide.topCountries, year: codeCollide.years[0] && codeCollide.years[0].countryCount }));

// —— 省份与境外国家分开计数：省份数只算国内省份，境外国家单独成数，年度桶同样拆开 ——
check('mixed province and foreign country counts split on stats and year buckets',
  codeCollide.provinces === 1 && codeCollide.foreignCountries === 1 && codeCollide.countries === 2 &&
    codeCollide.years[0].provinceCount === 1 && codeCollide.years[0].foreignCount === 1 && codeCollide.years[0].countryCount === 2,
  JSON.stringify({ p: codeCollide.provinces, f: codeCollide.foreignCountries, year: codeCollide.years[0] }));
check('foreign-only stats report zero provinces',
  stats.provinces === 0 && stats.foreignCountries === 3 && stats.countries === 3 &&
    stats.years.every((y) => y.provinceCount === 0 && y.foreignCount === y.countryCount && y.countryCount > 0),
  JSON.stringify({ p: stats.provinces, f: stats.foreignCountries, years: stats.years.map((y) => [y.year, y.provinceCount, y.foreignCount]) }));
check('domestic-only stats report zero foreign countries',
  chinaProvinces.provinces === 3 && chinaProvinces.foreignCountries === 0 && chinaProvinces.countries === 3 &&
    chinaProvinces.years[0].provinceCount === 3 && chinaProvinces.years[0].foreignCount === 0,
  JSON.stringify({ p: chinaProvinces.provinces, f: chinaProvinces.foreignCountries, year: chinaProvinces.years[0] }));
check('unclassified domestic trips count as neither province nor country',
  unknownPlace.provinces === 0 && unknownPlace.foreignCountries === 0 && unknownPlace.countries === 0 &&
    unknownPlace.years[0].provinceCount === 0 && unknownPlace.years[0].foreignCount === 0,
  JSON.stringify({ p: unknownPlace.provinces, f: unknownPlace.foreignCountries, year: unknownPlace.years[0] }));

// —— 重复照片路径只计一次；数值 0/NaN/'0' 国家编码不当作境外国家 ——
const dupPhotoInsights = insights.buildInsights([
  { id: 'dup-1', countryId: '156', place: '杭州', date: '2025-01-01', photos: ['local://photos/dup.jpg', 'local://photos/dup.jpg'] }
]);
check('insights counts duplicated photo path once',
  dupPhotoInsights.photos === 1 && dupPhotoInsights.topCities[0].photos === 1 && dupPhotoInsights.topCountries[0].photos === 1,
  JSON.stringify({ photos: dupPhotoInsights.photos, city: dupPhotoInsights.topCities[0] }));
const zeroCountryInsights = insights.buildInsights([
  { place: '未知小镇', countryId: 0, date: '2025-09-01', photos: [] },
  { place: '某地', countryId: '0', date: '2025-09-02', photos: [] },
  { place: '某镇', countryId: NaN, date: '2025-09-03', photos: [] }
]);
check('numeric 0/NaN/string 0 countryId is not treated as foreign in insights',
  zeroCountryInsights.countries === 0 && zeroCountryInsights.cities === 0 &&
    zeroCountryInsights.years.length === 1 && zeroCountryInsights.years[0].countryCount === 0,
  JSON.stringify({ countries: zeroCountryInsights.countries, top: zeroCountryInsights.topCountries, years: zeroCountryInsights.years }));

// —— 统计榜单跳转信息：省份行带省份编码，境外国家行带国家编码，城市行带归属与地级市坐标 ——
check('foreign country top entries carry country kind and code',
  stats.topCountries.every((c) => c.kind === 'country') &&
    stats.topCountries.find((c) => c.name === '日本').code === '392' &&
    stats.topCountries.find((c) => c.name === '冰岛').code === '352',
  JSON.stringify(stats.topCountries));
const domesticTop = chinaProvinces.topCountries;
check('domestic country top entries carry province kind and code',
  domesticTop.every((c) => c.kind === 'province') &&
    domesticTop.find((c) => c.name === '浙江').code === '02' &&
    domesticTop.find((c) => c.name === '北京').code === '22' &&
    domesticTop.find((c) => c.name === '台湾').code === 'TW',
  JSON.stringify(domesticTop));
const suzhouCity = countyMerge.topCities[0];
check('domestic city top entry carries province/prefecture and finite prefecture coords',
  suzhouCity.kind === 'city' && suzhouCity.countryId === '156' && suzhouCity.countryZh === '中国' &&
    suzhouCity.place === '苏州' && suzhouCity.provinceCode === '04' && suzhouCity.prefecture === '苏州' &&
    typeof suzhouCity.lon === 'number' && isFinite(suzhouCity.lon) &&
    typeof suzhouCity.lat === 'number' && isFinite(suzhouCity.lat),
  JSON.stringify(suzhouCity));
const kyotoCity = stats.topCities[0];
check('foreign city top entry carries country id/name and place without coords',
  kyotoCity.kind === 'city' && kyotoCity.countryId === '392' && kyotoCity.countryZh === '日本' &&
    kyotoCity.place === '京都' && kyotoCity.provinceCode === '' && kyotoCity.prefecture === '' &&
    kyotoCity.lon === null && kyotoCity.lat === null,
  JSON.stringify(kyotoCity));
const collideCountries = codeCollide.topCountries;
check('same-code province and foreign country keep distinct navigation kinds',
  collideCountries.find((c) => c.name === '江西').kind === 'province' &&
    collideCountries.find((c) => c.name === '江西').code === '03' &&
    collideCountries.find((c) => c.name === '澳大利亚').kind === 'country' &&
    collideCountries.find((c) => c.name === '澳大利亚').code === '03',
  JSON.stringify(collideCountries));
check('unknown-country top entry keeps country kind for journeys fallback',
  dirtyNames.topCountries.every((c) => c.kind === 'country') &&
    dirtyNames.topCountries.find((c) => c.name === '未知国家').code === '250' &&
    dirtyNames.topCities[0].countryId === '392' && dirtyNames.topCities[0].countryZh === '日本',
  JSON.stringify({ countries: dirtyNames.topCountries, city: dirtyNames.topCities[0] }));

// 台湾城市榜单条目与省份页口径一致：countryId 158、countryZh 中国台湾省；大陆城市保持 156 / 中国
const taiwanCityNav = insights.buildInsights([
  { countryId: '158', countryZh: '中国台湾省', place: '台北', date: '2025-02-01' },
  { countryId: '156', countryZh: '中国', place: '杭州', date: '2025-02-02' }
]);
const tpeRank = taiwanCityNav.topCities.find((c) => c.name === '台北');
const hzRank = taiwanCityNav.topCities.find((c) => c.name === '杭州');
check('Taiwan city top entry carries Taiwan country id/name like province page',
  !!tpeRank && tpeRank.countryId === '158' && tpeRank.countryZh === '中国台湾省' && tpeRank.provinceCode === 'TW' &&
    !!hzRank && hzRank.countryId === '156' && hzRank.countryZh === '中国',
  JSON.stringify(taiwanCityNav.topCities));

// 境外国家名 countryZh 是纯空白时回退到 countryEn，两者都空/空白才显示「未知国家」
const blankCountryZh = insights.buildInsights([
  { countryId: '392', countryZh: '  ', countryEn: ' Japan ', place: '东京', date: '2025-05-01' },
  { countryId: '250', countryZh: ' ', countryEn: '   ', place: '巴黎', date: '2025-05-02' }
]);
check('foreign country name ignores whitespace-only countryZh',
  blankCountryZh.topCountries.find((c) => c.code === '392').name === 'Japan' &&
    blankCountryZh.topCountries.find((c) => c.code === '250').name === '未知国家' &&
    blankCountryZh.topCities.find((c) => c.name === '东京').countryZh === 'Japan',
  JSON.stringify(blankCountryZh.topCountries));

// 媒体数量文案只列实际存在的类别：年度行与榜单行（省份/国家、城市）在只有视频或没有媒体时
// 不再输出「0 张照片」
const mediaRows = insights.buildInsights([
  { countryId: '392', countryZh: '日本', place: '京都', date: '2025-01-01', photos: ['a'], videos: [{ src: 'v1' }, { src: 'v2' }] },
  { countryId: '392', countryZh: '日本', place: '东京', date: '2024-01-01', photos: [], videos: [{ src: 'v3' }] },
  { countryId: '392', countryZh: '日本', place: '大阪', date: '2023-01-01', photos: [], videos: [] }
]);
const row2025 = mediaRows.years.find((y) => y.year === 2025) || {};
const row2024 = mediaRows.years.find((y) => y.year === 2024) || {};
const row2023 = mediaRows.years.find((y) => y.year === 2023) || {};
check('year rows only list existing media kinds',
  row2025.mediaText === '1 张照片、2 段视频' && row2024.mediaText === '1 段视频' && row2023.mediaText === '',
  JSON.stringify({ y2025: row2025.mediaText, y2024: row2024.mediaText, y2023: row2023.mediaText }));
const kyotoRank = mediaRows.topCities.find((c) => c.name === '京都') || {};
const tokyoRank = mediaRows.topCities.find((c) => c.name === '东京') || {};
const osakaRank = mediaRows.topCities.find((c) => c.name === '大阪') || {};
check('city rank rows only list existing media kinds',
  kyotoRank.mediaText === '1 张照片、2 段视频' && tokyoRank.mediaText === '1 段视频' && osakaRank.mediaText === '',
  JSON.stringify({ kyoto: kyotoRank.mediaText, tokyo: tokyoRank.mediaText, osaka: osakaRank.mediaText }));
const japanRank = mediaRows.topCountries.find((c) => c.name === '日本') || {};
const videoOnlyProvince = insights.buildInsights([
  { countryId: '156', countryZh: '中国', place: '杭州', date: '2022-06-01', photos: [], videos: [{ src: 'pv1' }] }
]);
const provinceRank = videoOnlyProvince.topCountries.find((c) => c.name === '浙江') || {};
check('country/province rank rows only list existing media kinds',
  japanRank.mediaText === '1 张照片、3 段视频' && provinceRank.mediaText === '1 段视频',
  JSON.stringify({ japan: japanRank.mediaText, zhejiang: provinceRank.mediaText }));

// 境外国家/城市名不固定首次命中值：同一国家先遇到缺名旅程生成「未知国家」/英文名后，
// 后续带中文国家名的旅程把榜单名与城市条目 countryZh 一起升级
const upgradedNames = insights.buildInsights([
  { countryId: '392', place: '京都', date: '2025-05-01', photos: ['a'] },
  { countryId: '392', place: '大阪', date: '2025-05-02', photos: ['b'] },
  { countryId: '392', countryZh: '日本', place: '东京', date: '2025-05-03', photos: [] },
  { countryId: '250', countryEn: 'France', place: '巴黎', date: '2025-05-04', photos: [] },
  { countryId: '250', countryZh: ' 法国 ', place: '巴黎', date: '2025-05-05', photos: [] }
]);
check('foreign country name upgrades when a later visit carries one',
  upgradedNames.topCountries.find((c) => c.code === '392').name === '日本' &&
    upgradedNames.topCountries.find((c) => c.code === '250').name === '法国',
  JSON.stringify(upgradedNames.topCountries));
check('foreign city entries follow upgraded country name',
  upgradedNames.topCities.find((c) => c.name === '京都').countryZh === '日本' &&
    upgradedNames.topCities.find((c) => c.name === '大阪').countryZh === '日本' &&
    upgradedNames.topCities.find((c) => c.name === '东京').countryZh === '日本' &&
    upgradedNames.topCities.find((c) => c.name === '巴黎').countryZh === '法国',
  JSON.stringify(upgradedNames.topCities.map((c) => ({ name: c.name, zh: c.countryZh }))));
// 反过来先中文后缺名：后续旅程不能把已有中文国家名降级成未知
const keptZhNames = insights.buildInsights([
  { countryId: '392', countryZh: '日本', place: '东京', date: '2025-05-01', photos: [] },
  { countryId: '392', place: '京都', date: '2025-05-02', photos: [] },
  { countryId: '392', countryEn: 'Japan', place: '大阪', date: '2025-05-03', photos: [] }
]);
check('later unnamed visits do not downgrade foreign country name',
  keptZhNames.topCountries.find((c) => c.code === '392').name === '日本' &&
    keptZhNames.topCities.every((c) => c.countryZh === '日本'),
  JSON.stringify({ countries: keptZhNames.topCountries, cities: keptZhNames.topCities.map((c) => c.countryZh) }));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
