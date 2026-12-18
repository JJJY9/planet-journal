// “我的小书”聚合测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const books = require('../miniprogram/utils/books.js');
const districtUtil = require('../miniprogram/utils/districts.js');
const bookCover = require('../miniprogram/utils/bookcover.js');
const lastBook = require('../miniprogram/utils/lastbook.js');
const chinaUtil = require('../miniprogram/utils/china.js');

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
check('district ethnic short name matches', districtUtil.matchesDistrict('北川', '北川羌族自治县') && districtUtil.matchesDistrict('石柱', '石柱土家族自治县') && districtUtil.matchesDistrict('连山', '连山壮族瑶族自治县'));
check('district 神农架林区 short name matches', districtUtil.baseDistrict('神农架林区') === '神农架' && districtUtil.matchesDistrict('神农架', '神农架林区'));
check('district 万柏林区 keeps 林 in short name', districtUtil.baseDistrict('万柏林区') === '万柏林' && districtUtil.matchesDistrict('万柏林', '万柏林区'));
check('district 各族/民族名自治县 short names',
  districtUtil.baseDistrict('龙胜各族自治县') === '龙胜' &&
  districtUtil.baseDistrict('隆林各族自治县') === '隆林' &&
  districtUtil.baseDistrict('东乡族自治县') === '东乡' &&
  districtUtil.baseDistrict('鄂温克族自治旗') === '鄂温克' &&
  districtUtil.matchesDistrict('龙胜', '龙胜各族自治县') &&
  districtUtil.matchesDistrict('东乡', '东乡族自治县'),
  [districtUtil.baseDistrict('龙胜各族自治县'), districtUtil.baseDistrict('东乡族自治县'), districtUtil.baseDistrict('鄂温克族自治旗')].join(','));
check('visited districts match ethnic short name', districtUtil.visitedDistrictsFor(['北川'], ['北川羌族自治县', '江油市']).join(',') === '北川羌族自治县');
check('district unrelated does not match', !districtUtil.matchesDistrict('成都', '锦江区'));
check('visited districts prefer exact names', districtUtil.visitedDistrictsFor(['西湖区', '和田市'], ['西湖区', '和田市', '和田县']).join(',') === '西湖区,和田市');
check('visited districts do not guess ambiguous names', districtUtil.visitedDistrictsFor(['和田'], ['和田市', '和田县']).length === 0);
check('visited districts stay order-independent for ambiguous short names',
  districtUtil.visitedDistrictsFor(['伊宁市', '伊宁'], ['伊宁市', '伊宁县'], '伊犁哈萨克自治州').join(',') === '伊宁市' &&
  districtUtil.visitedDistrictsFor(['伊宁', '伊宁市'], ['伊宁市', '伊宁县'], '伊犁哈萨克自治州').join(',') === '伊宁市' &&
  districtUtil.visitedDistrictsFor(['和田市', '和田'], ['和田市', '和田县']).join(',') === '和田市',
  JSON.stringify([
    districtUtil.visitedDistrictsFor(['伊宁市', '伊宁'], ['伊宁市', '伊宁县'], '伊犁哈萨克自治州'),
    districtUtil.visitedDistrictsFor(['伊宁', '伊宁市'], ['伊宁市', '伊宁县'], '伊犁哈萨克自治州'),
    districtUtil.visitedDistrictsFor(['和田市', '和田'], ['和田市', '和田县'])
  ]));
check('visited districts duplicate names are not treated as ambiguous',
  districtUtil.visitedDistrictsFor(['西湖'], ['西湖区', '西湖区', '余杭区']).join(',') === '西湖区');
check('visited districts allow unique short name', districtUtil.visitedDistrictsFor(['西湖'], ['西湖区', '余杭区']).join(',') === '西湖区');
check('city-level place does not match same-named county district',
  !districtUtil.matchesDistrict('长沙', '长沙县', '长沙') &&
  !districtUtil.matchesDistrict('大理', '大理市', '大理') &&
  !districtUtil.matchesDistrict('喀什', '喀什市', '喀什') &&
  districtUtil.matchesDistrict('长沙县', '长沙县', '长沙') &&
  districtUtil.matchesDistrict('大理市', '大理市', '大理'),
  ['长沙', '大理', '喀什'].map((v) => v + ':' + districtUtil.matchesDistrict(v, v === '长沙' ? '长沙县' : v + '市', v)).join(','));
check('visited districts skip city-level place when city known',
  districtUtil.visitedDistrictsFor(['长沙'], ['芙蓉区', '长沙县', '浏阳市'], '长沙').length === 0 &&
  districtUtil.visitedDistrictsFor(['长沙', '长沙县'], ['芙蓉区', '长沙县', '浏阳市'], '长沙').join(',') === '长沙县');
check('city context keeps short district names working',
  districtUtil.matchesDistrict('西湖', '西湖区', '杭州') &&
  districtUtil.matchesDistrict('长沙县', '长沙县') &&
  districtUtil.matchesDistrict('长沙', '长沙县'));
check('prefecture lookup', books.prefectureOf('04', '昆山').name === '苏州');
const duplicateVisit = { countryId: '156', place: '市中区', provinceCode: '32', date: '2025-01-01', photos: ['z'], videos: [] };
const duplicateBook = books.buildBooks([duplicateVisit], () => 'cover')[0];
const duplicatePref = chinaUtil.prefectureForVisit(duplicateVisit);
check('ambiguous district book falls back to raw place when resolver declines to guess',
  duplicatePref === null && duplicateBook.name === '市中区' && duplicateBook.place === '市中区',
  duplicateBook.name + '/' + (duplicatePref && duplicatePref.name));
const shortBook = books.buildBooks([{ countryId: '156', place: '白沙', provinceCode: '31', date: '2025-01-01', photos: ['s'], videos: [] }], () => 'cover');
check('short autonomous county groups into full prefecture', shortBook[0].name === '白沙黎族自治县', shortBook[0].name);
const foreignBooks = books.buildBooks([
  { countryId: '124', countryZh: '加拿大', place: '维多利亚', date: '2025-01-01', photos: ['a'], videos: [] },
  { countryId: '690', countryZh: '塞舌尔', place: '维多利亚', date: '2025-02-01', photos: ['b'], videos: [] }
], (visit) => visit.photos[0]);
check('same-named foreign cities do not merge', foreignBooks.length === 2, JSON.stringify(foreignBooks.map((b) => b.key)));
// 境外旅程缺 countryZh（或纯空白）的小书不再兜底成「中国」：优先英文国家名，再退「未知国家」
const fallbackCountryBooks = books.buildBooks([
  { countryId: '392', countryZh: '   ', countryEn: ' Japan ', place: '京都', date: '2025-01-01', photos: ['a'], videos: [] },
  { countryId: '392', place: '大阪', date: '2025-01-02', photos: ['b'], videos: [] },
  { countryId: '156', place: '厦门', date: '2025-01-03', photos: ['c'], videos: [] },
  { countryId: '158', place: '', date: '2025-01-04', photos: ['d'], videos: [] }
], () => 'cover');
const kyotoBook = fallbackCountryBooks.find((b) => b.name === '京都');
const osakaBook = fallbackCountryBooks.find((b) => b.name === '大阪');
const xiamenBook = fallbackCountryBooks.find((b) => b.name === '厦门');
const twFallbackBook = fallbackCountryBooks.find((b) => b.countryId === '158');
check('foreign book without countryZh does not fall back to 中国',
  kyotoBook && kyotoBook.countryZh === 'Japan' && kyotoBook.provinceName === 'Japan' &&
    osakaBook && osakaBook.countryZh === '未知国家' && osakaBook.provinceName === '未知国家',
  JSON.stringify([kyotoBook, osakaBook].map((b) => b && ({ zh: b.countryZh, pn: b.provinceName }))));
check('domestic and Taiwan books keep China fallback without countryZh',
  xiamenBook && xiamenBook.countryZh === '中国' && twFallbackBook && twFallbackBook.countryZh === '中国台湾省',
  JSON.stringify([xiamenBook, twFallbackBook].map((b) => b && ({ zh: b.countryZh, pn: b.provinceName }))));
check('stored prefecture groups district visit', (() => {
  const list = books.buildBooks([
    { countryId: '156', place: '市中区', provinceCode: '32', prefecture: '内江', date: '2025-01-01', photos: ['x'], videos: [] }
  ], () => 'cover');
  return list.length === 1 && list[0].name === '内江';
})(), 'expected 内江');
check('place cover key', bookCover.keyForPlace('32', '苏州') === '32|苏州');
check('book cover key matches place key for China', bookCover.keyForBook('156', '32', '苏州') === '32|苏州' && bookCover.keyForBook('158', 'TW', '台北') === 'TW|台北');
check('book cover key keeps foreign country prefix', bookCover.keyForBook('392', '', '东京') === '392||东京');
check('book keys agree with cover key helper',
  list.every((b) => b.key === bookCover.keyForBook(b.countryId, b.provinceCode, b.name)) &&
  foreignBooks.every((b) => b.key === bookCover.keyForBook(b.countryId, b.provinceCode, b.name)),
  list.concat(foreignBooks).map((b) => b.key).join(','));
check('foreign book cover key',
  foreignBooks.some((b) => b.key === '124||维多利亚') && foreignBooks.some((b) => b.key === '690||维多利亚'),
  foreignBooks.map((b) => b.key).join(','));
check('year cover key', bookCover.keyForYear(2025) === 'year|2025');
check('month cover key', bookCover.keyForMonth('2025-08') === 'month|2025-08');
const custom = books.buildBooks(visits, (visit) => 'cover-' + visit.place, (book) => {
  return book.photoPaths.indexOf('b') >= 0 && book.name === '苏州' ? 'custom-b' : '';
});
check('book cover override', custom.find((b) => b.name === '苏州').cover === 'custom-b', JSON.stringify(custom.find((b) => b.name === '苏州')));
check('photoPaths not exposed', custom.every((b) => b.photoPaths === undefined));
check('unmatched override keeps default', custom.find((b) => b.name === '成都').cover === 'cover-成都');
const sameDay = books.buildBooks([
  { id: 's1', countryId: '156', place: '成都', date: '2025-01-01', createdAt: 2, photos: ['x'], videos: [] },
  { id: 's2', countryId: '156', place: '成都', date: '2025-01-01', createdAt: 1, photos: ['y'], videos: [] }
], (visit) => 'cover-' + visit.photos[0]);
check('same-date cover uses newest createdAt', sameDay[0].cover === 'cover-x', sameDay[0].cover);
const chengduBook = custom.find((b) => b.name === '成都');
check('filter books by province', books.filterBooks(custom, chengduBook.provinceCode).length === 1, JSON.stringify(books.filterBooks(custom, chengduBook.provinceCode).map((b) => b.name)));
check('filter all returns everything', books.filterBooks(custom, 'all').length === custom.length);
const byMedia = books.sortBooks(custom, 'media');
check('sort by media keeps length', byMedia.length === custom.length && byMedia[0].name === '成都', byMedia.map((b) => b.name + ':' + b.mediaCount).join(','));
const byProvince = books.sortBooks(custom, 'province');
check('sort by province groups names', byProvince.length === custom.length && byProvince.every((b, i) => i === 0 || String(byProvince[i - 1].provinceName).localeCompare(String(b.provinceName), 'zh') <= 0));
const memory = {};
// 本机媒体文件存在性：missingFiles 里的完整路径模拟文件已丢失（恢复备份/清理缓存后原图不在）
const missingFiles = {};
globalThis.wx = {
  env: { USER_DATA_PATH: '/userdata' },
  getStorageSync(key) { return memory[key]; },
  setStorageSync(key, value) { memory[key] = value; },
  removeStorageSync(key) { delete memory[key]; },
  getFileSystemManager() {
    return {
      accessSync(full) {
        if (missingFiles[full]) throw new Error('no such file or directory');
      }
    };
  }
};
check('cover set/get', bookCover.set('22|北京', 'a.jpg') && bookCover.get('22|北京') === 'a.jpg');
check('cover clear', bookCover.set('22|北京', '') && bookCover.get('22|北京') === '');
check('cover clear removes all overrides', bookCover.set('22|北京', 'a.jpg') && bookCover.set('year|2025', 'y.jpg') &&
  bookCover.clear() === true && bookCover.get('22|北京') === '' && bookCover.get('year|2025') === '');
// 异常存储里封面表是数组：不能当作封面表往数组上写字符串键（序列化后会丢失），应重置为普通对象
memory['pj_book_covers_v1'] = [];
check('cover storage as array is reset to an object',
  bookCover.get('22|北京') === '' && bookCover.set('22|北京', 'a.jpg') === true &&
    bookCover.get('22|北京') === 'a.jpg' && !Array.isArray(memory['pj_book_covers_v1']),
  JSON.stringify(memory['pj_book_covers_v1']));

// —— 清除示例时剩余旅程没有有效媒体不形成小书：示例书的旧封面照常清掉，有媒体的用户旅程仍保住封面 ——
const pruneRemovedVisit = { id: 'pr-1', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '11', prefecture: '杭州', date: '2025-01-01', photos: ['local://photos/pa.jpg'], videos: [] };
const pruneKey = books.bookKeyOf(pruneRemovedVisit);
const pruneTextOnlyVisit = { id: 'pr-2', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '11', prefecture: '杭州', date: '2025-02-01', photos: [], videos: [] };
bookCover.set(pruneKey, 'custom.jpg');
const clearedWithTextOnly = books.pruneCoversForRemoved([pruneRemovedVisit], [pruneTextOnlyVisit]);
check('pruneCoversForRemoved clears cover when remaining visit has no media',
  books.buildBooks([pruneRemovedVisit], () => '')[0].key === pruneKey && books.buildBooks([pruneTextOnlyVisit], () => '').length === 0 &&
    clearedWithTextOnly === 1 && bookCover.get(pruneKey) === '',
  JSON.stringify({ key: pruneKey, cleared: clearedWithTextOnly, cover: bookCover.get(pruneKey) }));
bookCover.set(pruneKey, 'custom.jpg');
const keptWithVideoOnly = books.pruneCoversForRemoved([pruneRemovedVisit], [
  Object.assign({}, pruneTextOnlyVisit, { videos: [{ src: 'local://videos/pv.mp4', thumb: 'local://videos/pv.jpg', duration: 8 }] })
]);
check('pruneCoversForRemoved keeps cover when remaining visit has only video',
  keptWithVideoOnly === 0 && bookCover.get(pruneKey) === 'custom.jpg',
  JSON.stringify({ kept: keptWithVideoOnly, cover: bookCover.get(pruneKey) }));
bookCover.set(pruneKey, '');
check('last book empty', lastBook.get() === null);
check('last book set/get', lastBook.set({ path: '/pages/flipbook/index?mode=year&year=2025', name: '2025 年', cover: 'c.jpg' }) &&
  lastBook.get().name === '2025 年' && lastBook.get().cover === 'c.jpg');
// 异常存储里 name/cover 可能是对象或数字：get() 只返回字符串字段，书架恢复卡片不显示 [object Object]
memory.pj_last_book_v1 = { path: '/pages/flipbook/index?place=%E6%9D%AD%E5%B7%9E', name: { bad: 1 }, cover: { bad: 1 } };
const dirtyResume = lastBook.get();
check('last book normalizes non-string name/cover',
  dirtyResume && dirtyResume.path === '/pages/flipbook/index?place=%E6%9D%AD%E5%B7%9E' &&
    dirtyResume.name === '' && dirtyResume.cover === '',
  JSON.stringify(dirtyResume));
memory.pj_last_book_v1 = { path: 123, name: 'x' };
check('last book rejects non-string path', lastBook.get() === null);
delete memory.pj_last_book_v1;
check('last book rejects invalid', lastBook.set({}) === false);
check('last book clear', lastBook.clear() && lastBook.get() === null);
const mediaVisit = { date: '2025-08-01', place: '成都', photos: ['x'], videos: [] };
check('resume year validation', lastBook.isValid({ path: '/pages/flipbook/index?mode=year&year=2025' }, [], [mediaVisit]) &&
  !lastBook.isValid({ path: '/pages/flipbook/index?mode=year&year=2024' }, [], [mediaVisit]));
check('resume year requires media', !lastBook.isValid({ path: '/pages/flipbook/index?mode=year&year=2025' }, [], [{ date: '2025-08-01', photos: [], videos: [] }]));
check('resume month validation', lastBook.isValid({ path: '/pages/flipbook/index?mode=month&month=2025-08' }, [], [mediaVisit]) &&
  !lastBook.isValid({ path: '/pages/flipbook/index?mode=month&month=2025-09' }, [], [mediaVisit]));
check('resume place validation', lastBook.isValid({ path: '/pages/flipbook/index?place=' + encodeURIComponent('成都') }, [{ name: '成都', mediaCount: 1 }], []) &&
  !lastBook.isValid({ path: '/pages/flipbook/index?place=' + encodeURIComponent('南京') }, [{ name: '成都', mediaCount: 1 }], []));
// 本机文件已丢失（恢复备份/清理缓存）的旅程不算「有媒体」：元数据还在但原图不在，继续翻看卡片不该再出现
const goneVisit = { id: 'gone', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '11', date: '2025-03-01', photos: ['local://photos/gone.jpg'], videos: [] };
missingFiles['/userdata/photos/gone.jpg'] = true;
const goneBooks = books.buildBooks([goneVisit], () => '');
check('book metadata still counts missing local photo',
  goneBooks.length === 1 && goneBooks[0].mediaCount === 1, JSON.stringify(goneBooks[0] && goneBooks[0].mediaCount));
check('resume place rejects book whose local files are all missing',
  lastBook.isValid({ path: '/pages/flipbook/index?countryId=156&place=' + encodeURIComponent('杭州') }, goneBooks, [goneVisit]) === false);
check('resume year/month ignore visits whose local files are all missing',
  lastBook.isValid({ path: '/pages/flipbook/index?mode=year&year=2025' }, [], [goneVisit]) === false &&
  lastBook.isValid({ path: '/pages/flipbook/index?mode=month&month=2025-03' }, [], [goneVisit]) === false);
const videoGoneVisit = { id: 'vg', countryId: '156', place: '杭州', provinceCode: '11', date: '2025-03-02', photos: [], videos: [{ src: 'local://videos/vgone.mp4', thumb: 'local://videos/vgone.jpg' }] };
missingFiles['/userdata/videos/vgone.mp4'] = true;
check('resume rejects video-only visit whose video file is missing',
  lastBook.isValid({ path: '/pages/flipbook/index?mode=year&year=2025' }, [], [videoGoneVisit]) === false);
const mixedGoneVisit = { id: 'mg', countryId: '156', place: '杭州', provinceCode: '11', date: '2025-03-03', photos: ['local://photos/gone.jpg', 'local://photos/alive.jpg'], videos: [] };
const mixedGoneBooks = books.buildBooks([mixedGoneVisit], () => '');
check('resume keeps book when at least one local photo still exists',
  lastBook.isValid({ path: '/pages/flipbook/index?countryId=156&place=' + encodeURIComponent('杭州') }, mixedGoneBooks, [mixedGoneVisit]) === true &&
  lastBook.isValid({ path: '/pages/flipbook/index?mode=year&year=2025' }, [], [mixedGoneVisit]) === true);
delete missingFiles['/userdata/photos/gone.jpg'];
delete missingFiles['/userdata/videos/vgone.mp4'];
check('resume filter year requires matching media', !lastBook.isValid({ path: '/pages/flipbook/index?place=' + encodeURIComponent('成都') + '&filterYear=2023' }, [{ name: '成都', mediaCount: 1 }], [mediaVisit]) &&
  lastBook.isValid({ path: '/pages/flipbook/index?place=' + encodeURIComponent('成都') + '&filterYear=2025' }, [{ name: '成都', mediaCount: 1 }], [mediaVisit]));
const badDateVisit = { date: '2025x-08-01', place: '成都', photos: ['x'], videos: [] };
check('resume ignores malformed dates', !lastBook.isValid({ path: '/pages/flipbook/index?mode=year&year=2025' }, [], [badDateVisit]) &&
  !lastBook.isValid({ path: '/pages/flipbook/index?mode=month&month=2025-08' }, [], [badDateVisit]) &&
  !lastBook.isValid({ path: '/pages/flipbook/index?place=' + encodeURIComponent('成都') + '&filterYear=2025' }, [{ name: '成都', mediaCount: 1 }], [badDateVisit]));
check('resume rejects malformed year/month path',
  !lastBook.isValid({ path: '/pages/flipbook/index?mode=year&year=' }, [], [mediaVisit]) &&
  !lastBook.isValid({ path: '/pages/flipbook/index?mode=month&month=2025-8' }, [], [mediaVisit]));
check('resume rejects another country same-name book', !lastBook.isValid(
  { path: '/pages/flipbook/index?countryId=124&place=' + encodeURIComponent('维多利亚') },
  [{ name: '维多利亚', mediaCount: 1, countryId: '690' }],
  [{ countryId: '690', place: '维多利亚', date: '2025-01-01', photos: ['x'], videos: [] }]
));
check('display name falls back for dirty resume name',
  lastBook.displayName({ path: '/pages/flipbook/index?place=' + encodeURIComponent('成都'), name: '' }) === '成都' &&
  lastBook.displayName({ path: '/pages/flipbook/index?mode=year&year=2025', name: '' }) === '2025 年' &&
  lastBook.displayName({ path: '/pages/flipbook/index?mode=month&month=2025-08', name: '' }) === '2025 年 8 月' &&
  lastBook.displayName({ path: '/pages/flipbook/index?mode=place&place=', name: '' }) === '上次翻看的手账' &&
  lastBook.displayName({ path: '/pages/flipbook/index?place=x', name: '书名' }) === '书名');

const messyBooks = books.buildBooks([
  { countryId: '156', place: '杭州', date: '2025-08-12', photos: ['a'], videos: [] },
  { countryId: '156', place: '北京', date: 'abcd', photos: ['b'], videos: [] },
  { countryId: '156', place: '成都', date: '202x-01-01', photos: ['c'], videos: [] }
], () => 'cover');
check('invalid dates do not sort books first', messyBooks.length === 3 && messyBooks[0].name === '杭州', messyBooks.map((b) => b.name + ':' + b.latest).join(','));
check('books with only invalid dates have empty date range',
  messyBooks[1].dateRange === '' && messyBooks[2].dateRange === '',
  JSON.stringify(messyBooks.slice(1).map((b) => b.dateRange)));
check('invalid date visit still counted in book', messyBooks[1].photoCount === 1 && messyBooks[1].mediaCount === 1);

// 异常日期旅程不能顶掉合法日期旅程成为默认封面（无论传入顺序）
const coverA = { id: 'ca', countryId: '156', place: '杭州', date: '2025-01-01', createdAt: 1, photos: ['b'], videos: [] };
const coverB = { id: 'cb', countryId: '156', place: '杭州', date: 'abcd', createdAt: 100, photos: ['a'], videos: [] };
const coverOrder1 = books.buildBooks([coverA, coverB], (visit) => 'cover-' + visit.photos[0])[0];
const coverOrder2 = books.buildBooks([coverB, coverA], (visit) => 'cover-' + visit.photos[0])[0];
check('valid date cover beats malformed date cover in any order',
  coverOrder1.cover === 'cover-b' && coverOrder2.cover === 'cover-b',
  JSON.stringify([coverOrder1.cover, coverOrder2.cover]));
const onlyBad = books.buildBooks([
  { id: 'ob1', countryId: '156', place: '杭州', date: 'abcd', createdAt: 1, photos: ['old'], videos: [] },
  { id: 'ob2', countryId: '156', place: '杭州', date: '2025-13-01', createdAt: 9, photos: ['new'], videos: [] }
], (visit) => 'cover-' + visit.photos[0])[0];
check('books with only malformed dates fall back to newest createdAt cover',
  onlyBad.cover === 'cover-new', onlyBad.cover);

// 境外书名去掉首尾空白：封面键、翻页手账查询与最近翻看校验都按同一书名比对
const foreignBook = books.buildBooks([
  { countryId: '392', countryZh: '日本', place: ' 东京 ', date: '2025-05-01', photos: ['a'], videos: [] }
], () => 'cover')[0];
check('foreign book name trimmed', foreignBook.name === '东京', foreignBook.name);
check('foreign book key uses trimmed name', foreignBook.key === bookCover.keyForBook('392', '', '东京'), foreignBook.key);
const blankNameBook = books.buildBooks([
  { countryId: '392', countryZh: '日本', place: '   ', photos: ['a'], videos: [] }
], () => 'cover')[0];
check('blank place book falls back to 旅行', blankNameBook.name === '旅行', blankNameBook.name);
check('blank place book keeps raw empty place for opening', blankNameBook.place === '', JSON.stringify(blankNameBook.place));
check('resume matches blank place book by raw place',
  lastBook.isValid(
    { path: '/pages/flipbook/index?countryId=392&place=&countryZh=' + encodeURIComponent('日本') },
    [blankNameBook],
    [{ countryId: '392', countryZh: '日本', place: '   ', date: '2025-05-01', photos: ['a'], videos: [] }]
  ));
check('resume matches trimmed foreign book with filter year',
  lastBook.isValid(
    { path: '/pages/flipbook/index?countryId=392&place=' + encodeURIComponent('东京') + '&filterYear=2025' },
    [foreignBook],
    [{ countryId: '392', place: ' 东京 ', date: '2025-05-01', photos: ['a'], videos: [] }]
  ));
check('resume path with padded place still matches trimmed book',
  lastBook.isValid(
    { path: '/pages/flipbook/index?countryId=392&place=' + encodeURIComponent(' 东京 ') + '&filterYear=2025' },
    [foreignBook],
    [{ countryId: '392', place: ' 东京 ', date: '2025-05-01', photos: ['a'], videos: [] }]
  ));

// —— 空地点小书的 key 按原始地点算：不与手填地点「旅行」的旅程合并，台湾与大陆空地点小书也各是一本 ——
const blankAndTravelBooks = books.buildBooks([
  { countryId: '392', countryZh: '日本', place: '   ', date: '2025-05-01', photos: ['a'], videos: [] },
  { countryId: '392', countryZh: '日本', place: '旅行', date: '2025-05-02', photos: ['b'], videos: [] }
], () => 'cover');
check('blank place book stays separate from literal 旅行 place book',
  blankAndTravelBooks.length === 2 &&
    blankAndTravelBooks.some((b) => b.place === '' && b.name === '旅行' && b.key === bookCover.keyForBook('392', '', '')) &&
    blankAndTravelBooks.some((b) => b.place === '旅行' && b.key === bookCover.keyForBook('392', '', '旅行')),
  JSON.stringify(blankAndTravelBooks.map((b) => ({ key: b.key, place: b.place }))));
const blankTwVisit = { countryId: '158', countryZh: '中国台湾省', provinceCode: 'TW', place: '', date: '2025-05-01', photos: ['t'], videos: [] };
const blankCnVisit = { countryId: '156', countryZh: '中国', place: '  ', date: '2025-05-02', photos: ['c'], videos: [] };
const blankRegionBooks = books.buildBooks([blankTwVisit, blankCnVisit], () => 'cover');
check('blank place books in Taiwan and mainland stay separate',
  blankRegionBooks.length === 2 &&
    blankRegionBooks.some((b) => b.key === bookCover.keyForBook('158', 'TW', '') && b.place === '') &&
    blankRegionBooks.some((b) => b.key === bookCover.keyForBook('156', '', '') && b.place === ''),
  JSON.stringify(blankRegionBooks.map((b) => b.key)));
const twBlankResume = { path: '/pages/flipbook/index?countryId=158&place=&provinceCode=TW&filterYear=2025' };
const cnBlankResume = { path: '/pages/flipbook/index?countryId=156&place=&filterYear=2025' };
check('Taiwan blank place resume does not count mainland blank visit',
  lastBook.isValid(twBlankResume, blankRegionBooks, [blankCnVisit]) === false &&
    lastBook.isValid(twBlankResume, blankRegionBooks, [blankTwVisit]) === true);
check('mainland blank place resume does not count Taiwan blank visit',
  lastBook.isValid(cnBlankResume, blankRegionBooks, [blankTwVisit]) === false &&
    lastBook.isValid(cnBlankResume, blankRegionBooks, [blankCnVisit]) === true);

// 异常空记录（迁移/恢复遗留的 null、undefined）不参与聚合，也不会让书架崩溃
let dirtyBooks = null;
try {
  dirtyBooks = books.buildBooks([
    null,
    undefined,
    { countryId: '156', countryZh: '中国', place: '成都', date: '2024-02-11', photos: ['a'], videos: [] }
  ], () => 'cover');
} catch (e) {
  dirtyBooks = null;
}
check('buildBooks skips null entries without crashing',
  Array.isArray(dirtyBooks) && dirtyBooks.length === 1 && dirtyBooks[0].name === '成都',
  JSON.stringify(dirtyBooks && dirtyBooks.map((b) => b.name)));

// 只填省名的旅程即使旧记录残留地级市字段，也不能在城市小书里造出一本打开后是空的书
const provinceOnlyBooks = books.buildBooks([
  { id: 'pv1', countryId: '156', countryZh: '中国', place: '浙江', provinceCode: '02', prefecture: '杭州', date: '2025-08-12', photos: ['p'], videos: [] },
  { id: 'pv2', countryId: '158', countryZh: '中国台湾省', place: '台湾省', provinceCode: 'TW', prefecture: '台北', date: '2025-08-13', photos: ['q'], videos: [] }
], (visit) => 'cover-' + visit.id);
check('province-only visits with stale prefecture stay out of city books',
  provinceOnlyBooks.length === 2 &&
    provinceOnlyBooks.some((b) => b.name === '浙江' && b.provinceCode === '02') &&
    provinceOnlyBooks.some((b) => b.name === '台湾省' && b.provinceCode === 'TW') &&
    !provinceOnlyBooks.some((b) => b.name === '杭州' || b.name === '台北'),
  JSON.stringify(provinceOnlyBooks.map((b) => b.name)));
check('books prefecture agrees with prefectureForVisit',
  provinceOnlyBooks.every((b) => chinaUtil.prefectureForVisit(
    b.name === '浙江' ? { countryId: '156', place: '浙江', provinceCode: '02', prefecture: '杭州' }
      : { countryId: '158', place: '台湾省', provinceCode: 'TW', prefecture: '台北' }
  ) === null));

// 异常存储里 photos/videos 不是数组（对象、字符串）时不能把 mediaCount 算成 NaN 或字符数、连带丢掉整本书
const dirtyMediaBooks = books.buildBooks([
  { id: 'm1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-05-01', photos: { x: 1 }, videos: [{ src: 'v', thumb: '', duration: 1 }] },
  { id: 'm2', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-05-02', photos: ['ok'], videos: [] }
], () => 'cover');
check('non-array photos does not drop book or produce NaN counts',
  dirtyMediaBooks.length === 1 && dirtyMediaBooks[0].name === '杭州' &&
    dirtyMediaBooks[0].mediaCount === 2 && dirtyMediaBooks[0].photoCount === 1 && dirtyMediaBooks[0].videoCount === 1,
  JSON.stringify(dirtyMediaBooks.map((b) => ({ name: b.name, media: b.mediaCount, photos: b.photoCount, videos: b.videoCount }))));
const stringMediaBooks = books.buildBooks([
  { id: 'm3', countryId: '156', countryZh: '中国', place: '成都', date: '2025-05-03', photos: 'abc', videos: 'de' }
], () => 'cover');
check('string photos/videos are not counted with string length', stringMediaBooks.length === 0, JSON.stringify(stringMediaBooks.map((b) => b.mediaCount)));

// 数组里混入脏条目（null、空字符串、数字、无 src 的视频对象）：只按有效媒体元素计数，纯脏旅程不生成小书
const dirtyElementBooks = books.buildBooks([
  { id: 'e1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-05-01', photos: [null, '', 42, 'ok'], videos: [{ thumb: 'no-src' }, null, 'bad', { src: 'v' }] },
  { id: 'e2', countryId: '156', countryZh: '中国', place: '成都', date: '2025-05-04', photos: [null, 3, ''], videos: [{ thumb: 'x' }] }
], () => 'cover');
check('dirty media elements are ignored in book counts',
  dirtyElementBooks.length === 1 && dirtyElementBooks[0].name === '杭州' &&
    dirtyElementBooks[0].photoCount === 1 && dirtyElementBooks[0].videoCount === 1 && dirtyElementBooks[0].mediaCount === 2,
  JSON.stringify(dirtyElementBooks.map((b) => ({ name: b.name, media: b.mediaCount, photos: b.photoCount, videos: b.videoCount }))));
check('resume year ignores visits with only dirty media elements',
  lastBook.isValid(
    { path: '/pages/flipbook/index?mode=year&year=2025' },
    [],
    [{ date: '2025-08-01', place: '成都', photos: [null, ''], videos: [{ thumb: 'x' }, 'bad'] }]
  ) === false);

// 同国同名不同省的「海南」：青海海南州（06）与海南省（31）的小书与最近翻看按省码区分
const hainanVisits = [
  { id: 'hn-qh', countryId: '156', countryZh: '中国', place: '共和', provinceCode: '06', prefecture: '海南', date: '2025-07-01', photos: ['qh'], videos: [] },
  { id: 'hn-hi', countryId: '156', countryZh: '中国', place: '海南', provinceCode: '31', date: '2025-08-01', photos: ['hi'], videos: [] }
];
const hainanBooks = books.buildBooks(hainanVisits, () => 'cover');
const qhBook = hainanBooks.find((b) => b.name === '海南' && b.provinceCode === '06');
const hiBook = hainanBooks.find((b) => b.name === '海南' && b.provinceCode === '31');
check('same-name books across provinces stay separate',
  hainanBooks.length === 2 && !!qhBook && !!hiBook,
  JSON.stringify(hainanBooks.map((b) => b.name + ':' + b.provinceCode)));
const resumeQh = { path: '/pages/flipbook/index?countryId=156&place=' + encodeURIComponent('海南') + '&provinceCode=06' };
const resumeQhYear = { path: resumeQh.path + '&filterYear=2025' };
check('resume does not borrow another province book with same name',
  lastBook.isValid(resumeQh, [hiBook], [hainanVisits[1]]) === false &&
    lastBook.isValid(resumeQhYear, [hiBook], [hainanVisits[1]]) === false);
check('resume matches same-name book in its own province',
  lastBook.isValid(resumeQh, hainanBooks, hainanVisits) === true &&
    lastBook.isValid(resumeQhYear, hainanBooks, hainanVisits) === true);
check('filtered resume rejects visits from the other same-name province',
  lastBook.isValid(resumeQhYear, hainanBooks, [hainanVisits[1]]) === false);
check('legacy resume path without provinceCode keeps matching by name',
  lastBook.isValid(
    { path: '/pages/flipbook/index?countryId=156&place=' + encodeURIComponent('海南') + '&filterYear=2025' },
    [hiBook],
    [hainanVisits[1]]
  ) === true);

// 异常存储里地点/国家名称不是字符串、坐标是脏值：小书用字符串兜底，不出现 [object Object] 或 NaN
const dirtyFieldBooks = books.buildBooks([
  { id: 'b-odd-1', countryId: '124', countryZh: { bad: 1 }, place: { bad: 1 }, date: '2025-01-01', photos: ['a'], videos: [], lon: 'abc', lat: 'def' },
  { id: 'b-odd-2', countryId: '124', countryZh: '加拿大', place: '维多利亚', date: '2025-01-02', photos: ['b'], videos: [], lon: '123.4', lat: '48.4' }
], () => 'cover');
const dirtyForeign = dirtyFieldBooks.find((b) => b.name === '旅行');
const numericCoords = dirtyFieldBooks.find((b) => b.name === '维多利亚');
check('books fall back to unknown country instead of China for dirty foreign fields',
  dirtyFieldBooks.length === 2 && !!dirtyForeign && dirtyForeign.place === '' &&
    dirtyForeign.countryZh === '未知国家' && dirtyForeign.provinceName === '未知国家' &&
    dirtyForeign.lon === null && dirtyForeign.lat === null && dirtyForeign.countryId === '124',
  JSON.stringify(dirtyForeign));
check('books keep finite numeric string coords as numbers',
  !!numericCoords && numericCoords.lon === 123.4 && numericCoords.lat === 48.4,
  JSON.stringify(numericCoords));
// 同一本境外小书的旅程先后缺国家名：后续带中文/英文国家名的旅程补全国家名，不被首次「未知国家」固定；
// 反过来已有中文名的小书不会被后续缺名旅程降级
const upgradedForeignBooks = books.buildBooks([
  { id: 'up-1', countryId: '392', place: '京都', date: '2025-01-01', photos: ['a'], videos: [] },
  { id: 'up-2', countryId: '392', place: '京都', date: '2025-01-02', photos: ['b'], videos: [] },
  { id: 'up-3', countryId: '392', countryZh: '日本', place: '京都', date: '2025-01-03', photos: ['c'], videos: [] }
], () => 'cover');
const upgradedKyoto = upgradedForeignBooks.find((b) => b.name === '京都');
check('foreign book country name upgrades from later named visit',
  upgradedKyoto && upgradedKyoto.countryZh === '日本' && upgradedKyoto.provinceName === '日本' &&
    upgradedKyoto.nameRank === undefined,
  JSON.stringify(upgradedKyoto && { zh: upgradedKyoto.countryZh, pn: upgradedKyoto.provinceName, rank: upgradedKyoto.nameRank }));
const upgradedFromEn = books.buildBooks([
  { id: 'ue-1', countryId: '250', countryEn: 'France', place: '巴黎', date: '2025-01-01', photos: ['a'], videos: [] },
  { id: 'ue-2', countryId: '250', countryZh: ' 法国 ', place: '巴黎', date: '2025-01-02', photos: ['b'], videos: [] }
], () => 'cover');
check('foreign book Chinese name beats earlier English name',
  upgradedFromEn.length === 1 && upgradedFromEn[0].countryZh === '法国' && upgradedFromEn[0].provinceName === '法国',
  JSON.stringify(upgradedFromEn.map((b) => ({ zh: b.countryZh, pn: b.provinceName }))));
const keptNamedForeign = books.buildBooks([
  { id: 'kn-1', countryId: '392', countryZh: '日本', place: '东京', date: '2025-01-01', photos: ['a'], videos: [] },
  { id: 'kn-2', countryId: '392', place: '东京', date: '2025-01-02', photos: ['b'], videos: [] },
  { id: 'kn-3', countryId: '392', countryEn: 'Japan', place: '东京', date: '2025-01-03', photos: ['c'], videos: [] }
], () => 'cover');
check('later unnamed visit does not downgrade foreign book name',
  keptNamedForeign.length === 1 && keptNamedForeign[0].countryZh === '日本' && keptNamedForeign[0].provinceName === '日本',
  JSON.stringify(keptNamedForeign.map((b) => ({ zh: b.countryZh, pn: b.provinceName }))));
const domesticUpgrade = books.buildBooks([
  { id: 'du-1', countryId: '156', place: '成都', date: '2025-01-01', photos: ['a'], videos: [] },
  { id: 'du-2', countryId: '156', countryZh: '中国', place: '成都', date: '2025-01-02', photos: ['b'], videos: [] }
], () => 'cover');
check('domestic book keeps province name after later named visit',
  domesticUpgrade.length === 1 && domesticUpgrade[0].countryZh === '中国' && domesticUpgrade[0].provinceName === '四川',
  JSON.stringify(domesticUpgrade.map((b) => ({ zh: b.countryZh, pn: b.provinceName }))));
const numericCountryBooks = books.buildBooks([
  { id: 'b-num-country', countryId: 156, countryZh: '中国', place: '成都', date: '2025-01-01', photos: ['n'], videos: [] }
], () => '');
check('books normalize numeric countryId to string',
  numericCountryBooks.length === 1 && numericCountryBooks[0].countryId === '156',
  JSON.stringify(numericCountryBooks[0] && numericCountryBooks[0].countryId));

check('lastbook and bookcover treat 0/NaN/string 0 countryId as domestic 156',
  bookCover.keyForBook(0, '02', '杭州') === bookCover.keyForBook('156', '02', '杭州') &&
    bookCover.keyForBook('0', '02', '杭州') === bookCover.keyForBook('158', '02', '杭州') &&
    bookCover.keyForBook('392', '02', '京都') === '392|02|京都' &&
    lastBook.isValid(
      { path: '/pages/flipbook/index?countryId=156&place=' + encodeURIComponent('杭州'), name: '杭州' },
      books.buildBooks([{ id: 'lb-0', countryId: 0, countryZh: '中国', place: '杭州', date: '2025-01-01', photos: ['local://photos/lb.jpg'], videos: [] }], () => ''),
      [{ id: 'lb-0', countryId: 0, countryZh: '中国', place: '杭州', date: '2025-01-01', photos: ['local://photos/lb.jpg'], videos: [] }]
    ),
  JSON.stringify([bookCover.keyForBook(0, '02', '杭州'), bookCover.keyForBook('392', '02', '京都')]));
const dupPhotoBooks = books.buildBooks([
  { id: 'b-dup', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01', photos: ['local://photos/x.jpg', 'local://photos/x.jpg'], videos: [] }
], () => '');
check('books count duplicated photo path once',
  dupPhotoBooks.length === 1 && dupPhotoBooks[0].photoCount === 1 && dupPhotoBooks[0].mediaCount === 1,
  JSON.stringify(dupPhotoBooks[0] && { photoCount: dupPhotoBooks[0].photoCount, mediaCount: dupPhotoBooks[0].mediaCount }));

// —— 无省份编码的地点小书只收归不到省的旅程：福州鼓楼区不混进未归类的「鼓楼区」小书 ——
const gulouBooks = books.buildBooks([
  { id: 'gl-u', countryId: '156', countryZh: '中国', place: '鼓楼区', date: '2025-03-01', photos: ['u'], videos: [] },
  { id: 'gl-f', countryId: '156', countryZh: '中国', place: '鼓楼区', provinceCode: '07', prefecture: '福州', date: '2025-04-01', photos: ['f'], videos: [] }
], () => 'cover');
check('unresolved same-name place book stays separate from province book',
  gulouBooks.length === 2 &&
    gulouBooks.some((b) => b.provinceCode === '' && b.place === '鼓楼区') &&
    gulouBooks.some((b) => b.provinceCode === '07' && b.name === '福州'),
  JSON.stringify(gulouBooks.map((b) => ({ key: b.key, name: b.name, provinceCode: b.provinceCode }))));
const gulouUnresolvedBook = gulouBooks.find((b) => b.provinceCode === '');
const gulouResume = { path: '/pages/flipbook/index?countryId=156&place=' + encodeURIComponent('鼓楼区') + '&filterYear=2025' };
const fuzhouGulouVisit = { id: 'gl-f', countryId: '156', countryZh: '中国', place: '鼓楼区', provinceCode: '07', prefecture: '福州', date: '2025-04-01', photos: ['f'], videos: [] };
const unresolvedGulouVisit = { id: 'gl-u', countryId: '156', countryZh: '中国', place: '鼓楼区', date: '2025-03-01', photos: ['u'], videos: [] };
check('resume for unresolved place book ignores visits resolved to a province',
  lastBook.isValid(gulouResume, [gulouUnresolvedBook], [fuzhouGulouVisit]) === false &&
    lastBook.isValid(gulouResume, [gulouUnresolvedBook], [unresolvedGulouVisit]) === true);
check('bookKeyOf matches buildBooks key',
  books.bookKeyOf({ id: 'bk-1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01', photos: ['x'], videos: [] }) ===
    books.buildBooks([{ id: 'bk-1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01', photos: ['x'], videos: [] }], () => '')[0].key &&
    books.bookKeyOf(null) === '' && books.bookKeyOf({ countryId: '392', place: ' 东京 ', photos: ['x'] }) === bookCover.keyForBook('392', '', '东京'),
  books.bookKeyOf({ countryId: '392', place: ' 东京 ', photos: ['x'] }));

// —— 旧最近翻看路径缺少 countryId：按国内 156 校验，不匹配境外同名小书 ——
check('legacy resume path without countryId rejects foreign same-name book',
  lastBook.isValid(
    { path: '/pages/flipbook/index?place=' + encodeURIComponent('东京') + '&filterYear=2025' },
    [{ name: '东京', place: '东京', countryId: '392', provinceCode: '', mediaCount: 1 }],
    [{ countryId: '392', place: '东京', date: '2025-05-01', photos: ['a'], videos: [] }]
  ) === false &&
  lastBook.isValid(
    { path: '/pages/flipbook/index?place=' + encodeURIComponent('成都') + '&filterYear=2025' },
    [{ name: '成都', place: '成都', countryId: '156', provinceCode: '32', mediaCount: 1 }],
    [{ countryId: '156', place: '成都', date: '2025-05-01', photos: ['a'], videos: [] }]
  ) === true);
// 最近翻看校验会按 pathExists 检查本机文件，wx mock 需保留到所有小书测试结束再清理
delete globalThis.wx;

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
