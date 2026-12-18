// 页面级回归：补充旅程入口解码 visitId、批量删图在原型键旅程 id 下的健壮性
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const storage = {};
const toasts = [];
const modals = [];
const navUrls = [];
const backNavs = [];
const navTitles = [];
globalThis.wx = {
  env: { USER_DATA_PATH: '/userdata' },
  getStorageSync(key) {
    return storage[key] === undefined ? '' : JSON.parse(JSON.stringify(storage[key]));
  },
  setStorageSync(key, value) {
    storage[key] = JSON.parse(JSON.stringify(value));
  },
  removeStorageSync(key) {
    delete storage[key];
  },
  getAppBaseInfo() {
    return { SDKVersion: '3.0.0' };
  },
  getFileSystemManager() {
    return {
      accessSync() {},
      statSync() {
        return { size: 0, isDirectory: false };
      },
      readdirSync() {
        return [];
      },
      unlink(opts) {
        if (opts && opts.success) opts.success();
      },
      rmdirSync() {}
    };
  },
  showModal(opts) {
    modals.push(opts);
    if (opts && opts.success) opts.success({ confirm: true, content: opts.editable ? '  ' : '' });
  },
  showToast(opts) {
    toasts.push(opts);
  },
  showLoading() {},
  hideLoading() {},
  setNavigationBarTitle(opts) {
    if (opts && opts.title !== undefined) navTitles.push(opts.title);
  },
  navigateTo(opts) {
    if (opts && opts.url) navUrls.push(opts.url);
  },
  navigateBack(opts) {
    backNavs.push(opts || {});
  },
  switchTab() {},
  getWindowInfo() {
    return { windowWidth: 375, pixelRatio: 2 };
  }
};

const capturedPages = [];
globalThis.Page = function (config) {
  capturedPages.push(config);
};

const store = require('../miniprogram/utils/store.js');
const photoUtil = require('../miniprogram/utils/photo.js');
require('../miniprogram/pages/add/index.js');
const addConfig = capturedPages.pop();
require('../miniprogram/packageCity/pages/city/index.js');
const cityConfig = capturedPages.pop();
require('../miniprogram/pages/backup/index.js');
const backupConfig = capturedPages.pop();

function instantiate(config) {
  const page = {};
  Object.keys(config).forEach((key) => {
    if (key === 'data') page.data = JSON.parse(JSON.stringify(config.data));
    else page[key] = config[key];
  });
  page.setData = function (patch, cb) {
    Object.keys(patch).forEach((key) => {
      const parts = key.replace(/\[(\d+)\]/g, '.$1').split('.');
      let target = this.data;
      for (let i = 0; i < parts.length - 1; i++) {
        target = target == null ? null : target[parts[i]];
      }
      if (target == null) throw new Error('unsupported setData path: ' + key);
      target[parts[parts.length - 1]] = patch[key];
    });
    if (cb) cb();
  };
  return page;
}

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

// —— 补充旅程：城市页用 encodeURIComponent 传 visitId，添加页需要解码后再查找 ——
const specialId = '备份·2025 1';
const rawPercentId = 'visit%-raw';
storage[store.KEY] = [
  {
    id: specialId,
    countryId: '156',
    countryZh: '中国',
    place: '杭州',
    date: '2025-08-12',
    note: '西湖',
    photos: ['local://photos/a.jpg'],
    videos: [],
    createdAt: 2
  },
  {
    id: rawPercentId,
    countryId: '156',
    countryZh: '中国',
    place: '苏州',
    date: '2025-08-10',
    photos: [],
    videos: [],
    createdAt: 1
  }
];

const appendPage = instantiate(addConfig);
appendPage.onLoad({ visitId: encodeURIComponent(specialId) });
check('encoded visitId finds existing visit',
  appendPage.data.appendMode === true && appendPage.data.place === '杭州' && appendPage.data.pageTitle === '补充这段旅程',
  JSON.stringify({ appendMode: appendPage.data.appendMode, place: appendPage.data.place, pageTitle: appendPage.data.pageTitle }));
check('encoded visitId prefills existing media counts',
  appendPage.data.existingPhotoCount === 1 && appendPage.data.existingVideoCount === 0,
  appendPage.data.existingPhotoCount + '/' + appendPage.data.existingVideoCount);

const malformedPage = instantiate(addConfig);
malformedPage.onLoad({ visitId: rawPercentId });
check('malformed percent escape falls back to raw visitId',
  malformedPage.data.appendMode === true && malformedPage.data.place === '苏州',
  JSON.stringify({ appendMode: malformedPage.data.appendMode, place: malformedPage.data.place }));

const unknownPage = instantiate(addConfig);
const unknownVisitsBefore = (storage[store.KEY] || []).length;
unknownPage.onLoad({ visitId: encodeURIComponent('不存在') });
unknownPage.setData({ place: '幽灵城市' });
unknownPage.save();
const unknownSaveToast = toasts[toasts.length - 1];
check('unknown visitId reports missing visit and never creates a new journey',
  unknownPage.missingAppend === true && unknownPage.data.appendMode === false &&
    unknownSaveToast && unknownSaveToast.title === '旅程不存在' &&
    (storage[store.KEY] || []).length === unknownVisitsBefore,
  JSON.stringify({ missing: unknownPage.missingAppend, appendMode: unknownPage.data.appendMode,
    toast: unknownSaveToast && unknownSaveToast.title, count: (storage[store.KEY] || []).length }));
unknownPage.onUnload();

// —— 异常日期不进入添加页日期字段：补充恢复备份带来的异常日期旅程 / ?date= 非法日期 ——
storage[store.KEY].push({
  id: 'bad-date-visit',
  countryId: '156',
  countryZh: '中国',
  place: '西安',
  date: '2025-02-30',
  photos: [],
  videos: [],
  createdAt: 0
});
const badDateAppend = instantiate(addConfig);
badDateAppend.onLoad({ visitId: encodeURIComponent('bad-date-visit') });
check('append mode ignores malformed stored date',
  badDateAppend.data.appendMode === true && badDateAppend.data.place === '西安' &&
    /^\d{4}-\d{2}-\d{2}$/.test(badDateAppend.data.date) && badDateAppend.data.date !== '2025-02-30',
  badDateAppend.data.date);

const badDateOption = instantiate(addConfig);
badDateOption.onLoad({ date: '2025-02-30' });
check('add page ignores impossible date option',
  badDateOption.data.date !== '2025-02-30' && /^\d{4}-\d{2}-\d{2}$/.test(badDateOption.data.date),
  badDateOption.data.date);

const goodDateOption = instantiate(addConfig);
goodDateOption.onLoad({ date: '2025-05-01' });
check('add page keeps valid date option', goodDateOption.data.date === '2025-05-01', goodDateOption.data.date);

// 默认日期在每次打开页面时现取今天：页面模板 data 里残留的旧日期（模块加载时算好的）不能沿用
const staleDefaultAdd = instantiate(addConfig);
staleDefaultAdd.data.date = '2000-01-01';
staleDefaultAdd.onLoad({});
const nowDate = new Date();
const todayText = nowDate.getFullYear() + '-' + String(nowDate.getMonth() + 1).padStart(2, '0') + '-' + String(nowDate.getDate()).padStart(2, '0');
check('add page default date is computed fresh on load',
  staleDefaultAdd.data.date === todayText, staleDefaultAdd.data.date + ' vs ' + todayText);

// —— 城市页批量删图：恢复备份后可能出现原型键旅程 id / 照片路径 ——
storage[store.KEY] = [
  {
    id: '__proto__',
    countryId: '156',
    countryZh: '中国',
    place: '杭州',
    date: '2025-08-12',
    photos: ['local://photos/a.jpg', 'local://photos/b.jpg'],
    photoNotes: {},
    photoThumbs: {},
    favorites: [],
    videos: [],
    createdAt: 2
  },
  {
    id: 'constructor',
    countryId: '156',
    countryZh: '中国',
    place: '杭州',
    date: '2025-08-11',
    photos: ['__proto__', 'constructor', 'local://photos/c.jpg'],
    photoNotes: {},
    photoThumbs: {},
    favorites: [],
    videos: [],
    createdAt: 1
  }
];

const cityPage = instantiate(cityConfig);
cityPage.data.visits = [
  { id: '__proto__', photos: [{ path: 'local://photos/a.jpg', selected: true }] },
  {
    id: 'constructor',
    photos: [
      { path: '__proto__', selected: true },
      { path: 'constructor', selected: false },
      { path: 'local://photos/c.jpg', selected: true }
    ]
  }
];
let thrown = null;
try {
  cityPage.deleteSelected();
} catch (e) {
  thrown = e;
}
check('deleteSelected handles prototype-key visit ids', !thrown, thrown && thrown.message);
const saved = storage[store.KEY] || [];
const first = saved.find((v) => v.id === '__proto__');
const second = saved.find((v) => v.id === 'constructor');
check('selected photo removed from prototype-key visit',
  first && first.photos.length === 1 && first.photos[0] === 'local://photos/b.jpg',
  first && JSON.stringify(first.photos));
check('prototype-key photo path removed by path map',
  second && second.photos.length === 1 && second.photos[0] === 'constructor',
  second && JSON.stringify(second.photos));
check('delete toast reports removed count',
  toasts.some((t) => t.title === '已删除 3 张'),
  JSON.stringify(toasts.map((t) => t.title)));

require('../miniprogram/pages/me/index.js');
const meConfig = capturedPages.pop();

// —— 我的页年度报告：恢复备份带进来的异常日期不能变成年份选项或默认年份 ——
storage[store.KEY] = [
  { id: 'y1', countryId: '156', countryZh: '中国', place: '杭州', date: '2024-05-01', photos: [], videos: [], createdAt: 4 },
  { id: 'y2', countryId: '156', countryZh: '中国', place: '北京', date: 'abcd', photos: [], videos: [], createdAt: 3 },
  { id: 'y3', countryId: '156', countryZh: '中国', place: '成都', date: '2023-12-01', photos: [], videos: [], createdAt: 2 },
  { id: 'y4', countryId: '156', countryZh: '中国', place: '西安', date: '202x-01-01', photos: [], videos: [], createdAt: 1 },
  { id: 'y5', countryId: '156', countryZh: '中国', place: '南京', date: '1899-01-01', photos: [], videos: [], createdAt: 0 },
  { id: 'y6', countryId: '156', countryZh: '中国', place: '苏州', date: '2025-02-30', photos: [], videos: [], createdAt: 5 },
  { id: 'y7', countryId: '156', countryZh: '中国', place: '无锡', date: '2025x-01-01', photos: [], videos: [], createdAt: 6 },
  { id: 'y8', countryId: '156', countryZh: '中国', place: '常州', date: '2025-13-01', photos: [], videos: [], createdAt: 7 }
];
const mePage = instantiate(meConfig);
mePage.onShow();
check('me reportYears ignores invalid dates',
  JSON.stringify(mePage.data.reportYears) === JSON.stringify(['2024', '2023']),
  JSON.stringify(mePage.data.reportYears));
check('me reportYear defaults to latest valid year', mePage.data.reportYear === '2024', mePage.data.reportYear);
// —— 我的页备份提示：脏时间戳不再显示天量天数，超过一年提示很久没备份 ——
storage[store.KEY] = [
  { id: 'bk1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-05-01', photos: [], videos: [], createdAt: 1 }
];
storage['pj_last_backup'] = true;
const meDirtyBackup = instantiate(meConfig);
meDirtyBackup.onShow();
const dirtyHint = { text: meDirtyBackup.data.backupHint, warn: meDirtyBackup.data.backupWarn };
storage['pj_last_backup'] = 1700000000;
const meSecondsBackup = instantiate(meConfig);
meSecondsBackup.onShow();
const secondsHint = { text: meSecondsBackup.data.backupHint, warn: meSecondsBackup.data.backupWarn };
storage['pj_last_backup'] = Date.now() - 400 * 86400000;
const meOldBackup = instantiate(meConfig);
meOldBackup.onShow();
const oldHint = { text: meOldBackup.data.backupHint, warn: meOldBackup.data.backupWarn };
storage['pj_last_backup'] = Date.now() - 45 * 86400000;
const meMonthBackup = instantiate(meConfig);
meMonthBackup.onShow();
const monthHint = { text: meMonthBackup.data.backupHint, warn: meMonthBackup.data.backupWarn };
storage['pj_last_backup'] = Date.now() - 3 * 86400000;
const meRecentBackup = instantiate(meConfig);
meRecentBackup.onShow();
const recentHint = { text: meRecentBackup.data.backupHint, warn: meRecentBackup.data.backupWarn };
delete storage['pj_last_backup'];
check('me backup hint treats implausible timestamps as due',
  dirtyHint.text === '该备份了' && dirtyHint.warn === true &&
    secondsHint.text === '该备份了' && secondsHint.warn === true,
  JSON.stringify({ dirtyHint, secondsHint }));
check('me backup hint caps very old backups and keeps recent wording',
  oldHint.text === '很久没备份了' && oldHint.warn === true &&
    monthHint.text === '45 天前备份' && monthHint.warn === true &&
    recentHint.text === '3 天前备份' && recentHint.warn === false,
  JSON.stringify({ oldHint, monthHint, recentHint }));
// 旅程全是没有合法日期的记录时，点「年度旅行报告」给出说明并引导去旅程列表，不打开 0 数据的空白海报
storage[store.KEY] = [
  { id: 'bad1', countryId: '156', countryZh: '中国', place: '杭州', date: 'abcd', photos: [], videos: [], createdAt: 2 },
  { id: 'bad2', countryId: '156', countryZh: '中国', place: '北京', date: '2025-02-30', photos: [], videos: [], createdAt: 1 }
];
const meBadDates = instantiate(meConfig);
meBadDates.onShow();
const navBeforeYearReport = navUrls.length;
const modalBeforeYearReport = modals.length;
meBadDates.openYearReport();
check('me year report without any valid date explains instead of empty poster',
  navUrls.length === navBeforeYearReport + 1 &&
    navUrls[navUrls.length - 1].indexOf('/pages/journeys/index') === 0 &&
    !navUrls.slice(navBeforeYearReport).some((url) => url.indexOf('/pages/poster/index') === 0) &&
    modals.length === modalBeforeYearReport + 1 &&
    modals[modals.length - 1].title === '还没有年度报告',
  JSON.stringify({ nav: navUrls.slice(navBeforeYearReport), modal: modals[modals.length - 1] && modals[modals.length - 1].title }));

// —— 我的页年度报告：年份超过 6 个时分页选择，较早的年份也能选到 ——
const manyYearVisits = [];
for (let i = 0; i < 8; i++) {
  manyYearVisits.push({ id: 'ry' + i, countryId: '156', countryZh: '中国', place: '杭州', date: (2016 + i) + '-05-01', photos: [], videos: [], createdAt: i });
}
storage[store.KEY] = manyYearVisits;
const meManyYears = instantiate(meConfig);
meManyYears.onShow();
const reportSheets = [];
let latestReportSheet = null;
const origReportActionSheet = wx.showActionSheet;
wx.showActionSheet = (opts) => { reportSheets.push(opts.itemList); latestReportSheet = opts.success; };
const navBeforeManyYears = navUrls.length;
meManyYears.openYearReport();
check('me year report pages years beyond action sheet limit',
  reportSheets.length === 1 &&
    JSON.stringify(reportSheets[0]) === JSON.stringify(['2023 年', '2022 年', '2021 年', '2020 年', '2019 年', '更早的年份']),
  JSON.stringify(reportSheets));
latestReportSheet({ tapIndex: 5 });
check('me year report second page lists older years',
  reportSheets.length === 2 && JSON.stringify(reportSheets[1]) === JSON.stringify(['2018 年', '2017 年', '2016 年']),
  JSON.stringify(reportSheets));
latestReportSheet({ tapIndex: 2 });
check('me year report opens the oldest year poster',
  navUrls.length === navBeforeManyYears + 1 && /\/pages\/poster\/index\?year=2016$/.test(navUrls[navUrls.length - 1] || ''),
  navUrls[navUrls.length - 1]);
wx.showActionSheet = origReportActionSheet;

// —— 旅程列表：异常日期不再按字典序排到最前，「未标日期」年份排在最后 ——
require('../miniprogram/pages/journeys/index.js');
const journeysConfig = capturedPages.pop();
storage[store.KEY] = [
  { id: 'j1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', photos: [], videos: [], createdAt: 1 },
  { id: 'j2', countryId: '156', countryZh: '中国', place: '北京', date: 'abcd', photos: [], videos: [], createdAt: 5 },
  { id: 'j3', countryId: '156', countryZh: '中国', place: '成都', date: '2024-03-01', photos: [], videos: [], createdAt: 2 },
  { id: 'j4', countryId: '156', countryZh: '中国', place: '西安', date: '2025x-01-01', photos: [], videos: [], createdAt: 6 }
];
const journeysPage = instantiate(journeysConfig);
journeysPage.onShow();
check('journeys year tabs put undated last',
  JSON.stringify(journeysPage.data.years) === JSON.stringify(['2025', '2024', '未标日期']),
  JSON.stringify(journeysPage.data.years));
const journeyItems = journeysPage.data.groups.reduce((acc, g) => acc.concat(g.items), []);
check('journeys sort valid dates first, invalid by createdAt',
  journeyItems.map((item) => item.id).join(',') === 'j1,j3,j4,j2',
  journeyItems.map((item) => item.id + ':' + item.date).join(','));
check('journeys hide malformed date text',
  journeyItems[0].date === '2025.08.12' && journeyItems[2].date === '' && journeyItems[3].date === '',
  JSON.stringify(journeyItems.map((item) => item.date)));
// 异常存储里 videos 不是数组、note 不是字符串：视频总数不出现 NaN 或按字符数虚计
storage[store.KEY] = [
  { id: 'jodd', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', photos: [], videos: 'abc', note: { bad: true }, createdAt: 1 }
];
const oddJourneys = instantiate(journeysConfig);
oddJourneys.onShow();
check('journeys tolerates non-array videos and note without NaN',
  oddJourneys.data.totalVideos === 0 && (oddJourneys.entries || [])[0].videoCount === 0 &&
    (oddJourneys.entries || [])[0].note === '',
  JSON.stringify({ videos: oddJourneys.data.totalVideos, entry: (oddJourneys.entries || [])[0] }));
// 异常存储里地点、国家名称不是字符串：显示与跳转参数不能出现 [object Object]
storage[store.KEY] = [
  { id: 'jweird', countryId: '392', countryZh: { bad: 1 }, place: { bad: 1 }, date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const weirdJourneys = instantiate(journeysConfig);
weirdJourneys.onShow();
const weirdEntry = (weirdJourneys.entries || [])[0] || {};
check('journeys tolerates non-string place and countryZh',
  weirdEntry.place === '旅行足迹' && weirdEntry.rawPlace === '' && weirdEntry.countryZh === '' &&
    weirdEntry.region === '' && weirdEntry.countryId === '392',
  JSON.stringify(weirdEntry));
// 异常存储里坐标是脏字符串/空值：列表条目只保留有限坐标，城市页链接不带 lon/lat
storage[store.KEY] = [
  { id: 'jcoords-bad', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', photos: [], videos: [], lon: 'abc', lat: 'def', createdAt: 2 },
  { id: 'jcoords-empty', countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-11', photos: [], videos: [], lon: '', lat: null, createdAt: 1 },
  { id: 'jcoords-ok', countryId: '156', countryZh: '中国', place: '成都', date: '2025-08-10', photos: [], videos: [], lon: 104.0665, lat: 30.5728, createdAt: 0 }
];
const coordsJourneys = instantiate(journeysConfig);
coordsJourneys.onShow();
const coordsEntries = coordsJourneys.entries || [];
const coordsNavBefore = navUrls.length;
coordsJourneys.openVisit({ currentTarget: { dataset: {
  country: '156', place: '杭州', countryZh: '中国', provinceCode: '02', prefecture: '杭州', lon: 'abc', lat: 'def' } } });
const dirtyCoordsUrl = navUrls[navUrls.length - 1] || '';
coordsJourneys.openVisit({ currentTarget: { dataset: {
  country: '156', place: '北京', countryZh: '中国', provinceCode: '01', prefecture: '北京', lon: '', lat: '' } } });
const emptyCoordsUrl = navUrls[navUrls.length - 1] || '';
coordsJourneys.openVisit({ currentTarget: { dataset: {
  country: '156', place: '成都', countryZh: '中国', provinceCode: '51', prefecture: '成都', lon: coordsEntries[2].lon, lat: coordsEntries[2].lat } } });
const okCoordsUrl = navUrls[navUrls.length - 1] || '';
check('journeys entries drop non-finite coords but keep finite ones',
  coordsEntries.length === 3 &&
    coordsEntries[0].lon === null && coordsEntries[0].lat === null &&
    coordsEntries[1].lon === null && coordsEntries[1].lat === null &&
    coordsEntries[2].lon === 104.0665 && coordsEntries[2].lat === 30.5728,
  JSON.stringify(coordsEntries.map((e) => ({ id: e.id, lon: e.lon, lat: e.lat }))));
check('journeys city link omits non-finite or empty coords and keeps finite ones',
  navUrls.length === coordsNavBefore + 3 &&
    dirtyCoordsUrl.indexOf('lon=') < 0 && dirtyCoordsUrl.indexOf('lat=') < 0 &&
    emptyCoordsUrl.indexOf('lon=') < 0 && emptyCoordsUrl.indexOf('lat=') < 0 &&
    okCoordsUrl.indexOf('&lon=104.0665&lat=30.5728') >= 0,
  JSON.stringify({ dirty: dirtyCoordsUrl, empty: emptyCoordsUrl, ok: okCoordsUrl }));

// —— 旅程列表地区标签：省份全称作为地点（北京市、浙江省、香港特别行政区）时不再重复拼接省份名 ——
storage[store.KEY] = [
  { id: 'jr-bj', countryId: '156', countryZh: '中国', place: '北京市', date: '2025-08-12', photos: [], videos: [], createdAt: 6 },
  { id: 'jr-zj', countryId: '156', countryZh: '中国', place: '浙江省', date: '2025-08-11', photos: [], videos: [], createdAt: 5 },
  { id: 'jr-hk', countryId: '156', countryZh: '中国', place: '香港特别行政区', date: '2025-08-10', photos: [], videos: [], createdAt: 4 },
  { id: 'jr-tpe', countryId: '158', countryZh: '中国台湾省', place: '台北', date: '2025-08-09', photos: [], videos: [], createdAt: 3 },
  { id: 'jr-hz', countryId: '156', countryZh: '中国', place: '杭州市', date: '2025-08-08', photos: [], videos: [], createdAt: 2 }
];
const regionJourneys = instantiate(journeysConfig);
regionJourneys.onShow();
const regionById = {};
(regionJourneys.entries || []).forEach((item) => { regionById[item.id] = item; });
check('journeys omit repeated province name for province full-name places',
  regionById['jr-bj'].region === '' && regionById['jr-zj'].region === '' &&
    regionById['jr-hk'].region === '' && regionById['jr-tpe'].region === '台湾' &&
    regionById['jr-hz'].region === '浙江',
  JSON.stringify((regionJourneys.entries || []).map((item) => item.id + ':' + item.place + '|' + item.region)));
// 境外旅程地点与国家同名（日本 · 日本）或只差行政后缀时不再重复国家名；普通境外城市仍带国家名
storage[store.KEY] = [
  { id: 'jf-jp', countryId: '392', countryZh: '日本', place: '日本', date: '2025-08-12', photos: [], videos: [], createdAt: 4 },
  { id: 'jf-sg', countryId: '702', countryZh: '新加坡', place: '新加坡', date: '2025-08-11', photos: [], videos: [], createdAt: 3 },
  { id: 'jf-tyo', countryId: '392', countryZh: '日本', place: '东京', date: '2025-08-10', photos: [], videos: [], createdAt: 2 },
  { id: 'jf-tw', countryId: '158', countryZh: '中国台湾省', place: '台湾省', date: '2025-08-09', photos: [], videos: [], createdAt: 1 }
];
const foreignRegionJourneys = instantiate(journeysConfig);
foreignRegionJourneys.onShow();
const foreignRegionById = {};
(foreignRegionJourneys.entries || []).forEach((item) => { foreignRegionById[item.id] = item; });
check('journeys omit repeated country name for foreign places matching the country',
  foreignRegionById['jf-jp'].region === '' && foreignRegionById['jf-sg'].region === '' &&
    foreignRegionById['jf-tyo'].region === '日本' && foreignRegionById['jf-tw'].region === '',
  JSON.stringify((foreignRegionJourneys.entries || []).map((item) => item.id + ':' + item.place + '|' + item.region)));

// —— 旅程列表编辑入口：异常存储里数字 id 0 的旅程也能打开编辑页（不能用 !id 拦截）——
storage[store.KEY] = [
  { id: 0, countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const zeroIdJourneys = instantiate(journeysConfig);
zeroIdJourneys.onShow();
const zeroNavBefore = navUrls.length;
zeroIdJourneys.editTrip({ currentTarget: { dataset: { id: 0 } } });
check('journeys edit opens edit page for numeric id 0',
  navUrls.length === zeroNavBefore + 1 && navUrls[navUrls.length - 1] === '/pages/edit/index?visitId=0',
  navUrls[navUrls.length - 1]);
const emptyIdToastsBefore = toasts.length;
zeroIdJourneys.editTrip({ currentTarget: { dataset: { id: '' } } });
zeroIdJourneys.editTrip({ currentTarget: { dataset: {} } });
zeroIdJourneys.editTrip({ currentTarget: { dataset: { id: { bad: 1 } } } });
check('journeys edit ignores empty dataset id',
  navUrls.length === zeroNavBefore + 1, navUrls[navUrls.length - 1]);
check('journeys edit with missing or dirty id shows a toast instead of doing nothing',
  toasts.length === emptyIdToastsBefore + 3 &&
    toasts.slice(emptyIdToastsBefore).every((t) => t.title === '这条旅程缺少编号，无法编辑' && t.icon === 'none'),
  JSON.stringify(toasts.slice(emptyIdToastsBefore)));

// 全部旅程搜索：单张照片备注也能搜到所在旅程；异常 photoNotes（数组/非字符串）不混入搜索文本
storage[store.KEY] = [
  {
    id: 'j-photonote', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: ['local://photos/a.jpg'], photoNotes: { 'local://photos/a.jpg': '西湖日落' }, videos: [], createdAt: 1
  },
  {
    id: 'j-photonote-bad', countryId: '156', countryZh: '中国', place: '苏州', date: '2025-08-10',
    photos: ['local://photos/b.jpg'], photoNotes: JSON.parse('{"__proto__":"平江路夜景","local://photos/b.jpg":{"bad":1},"x":123}'),
    videos: [], createdAt: 0
  }
];
const noteJourneys = instantiate(journeysConfig);
noteJourneys.onShow();
noteJourneys.setData({ query: '西湖日落' });
noteJourneys.render();
const noteHits = noteJourneys.data.groups.reduce((acc, g) => acc.concat(g.items), []);
check('journeys search matches per-photo notes',
  noteJourneys.data.total === 1 && noteHits.length === 1 && noteHits[0].id === 'j-photonote',
  JSON.stringify(noteHits.map((item) => item.id)));
noteJourneys.setData({ query: '平江路夜景' });
noteJourneys.render();
const protoNoteHits = noteJourneys.data.groups.reduce((acc, g) => acc.concat(g.items), []);
check('journeys search tolerates photoNotes with prototype key and dirty values',
  noteJourneys.data.total === 1 && protoNoteHits.length === 1 && protoNoteHits[0].id === 'j-photonote-bad',
  JSON.stringify({ total: noteJourneys.data.total, hits: protoNoteHits.map((item) => item.id) }));

// —— 访客从分享打开护照：不播种示例、不改动本地存储；离开访客页后不再停留访客视图 ——
require('../miniprogram/pages/passport/index.js');
const passportConfig = capturedPages.pop();
delete storage[store.KEY];
const guestPassport = instantiate(passportConfig);
guestPassport.onLoad({ from: 'share' });
guestPassport.onShow();
check('guest passport does not seed local storage',
  storage[store.KEY] === undefined && guestPassport.data.guest === true,
  JSON.stringify({ stored: storage[store.KEY], guest: guestPassport.data.guest }));
guestPassport.goChina();
check('leaving guest clears share flag', guestPassport.fromShare === false);
guestPassport.onShow();
check('passport after leaving guest shows normal view', guestPassport.data.guest === false, String(guestPassport.data.guest));
// 点印章/幽灵章走的 openStamp：直达对应省份足迹页，离开访客视图后也要像 goChina 一样复位访客标记，
// 否则 tab 常驻实例一直停在分享口径；缺编码的异常印章回退首页，跳转失败恢复访客态并提示
delete storage[store.KEY];
const stampPassport = instantiate(passportConfig);
stampPassport.onLoad({ from: 'share' });
stampPassport.onShow();
const stampNavBefore = navUrls.length;
stampPassport.openStamp({ currentTarget: { dataset: { code: '02' } } });
check('tapping stamp on shared passport opens that province page and clears share flag',
  stampPassport.fromShare === false && navUrls.length === stampNavBefore + 1 &&
    navUrls[navUrls.length - 1] === '/pages/province/index?code=02&from=share',
  JSON.stringify({ fromShare: stampPassport.fromShare, url: navUrls[navUrls.length - 1] }));
storage[store.KEY] = [
  { id: 'st-1', countryId: '156', countryZh: '中国', place: '成都', date: '2025-05-01', photos: [], videos: [], createdAt: 1 }
];
const normalStampPassport = instantiate(passportConfig);
normalStampPassport.onLoad({});
normalStampPassport.onShow();
const normalStampNavBefore = navUrls.length;
normalStampPassport.openStamp({ currentTarget: { dataset: { code: '32' } } });
check('tapping stamp on normal passport opens province page without share flag',
  normalStampPassport.fromShare === false && normalStampPassport.data.stamps.length === 1 &&
    normalStampPassport.data.stamps[0].code === '32' && navUrls.length === normalStampNavBefore + 1 &&
    navUrls[navUrls.length - 1] === '/pages/province/index?code=32',
  JSON.stringify({ url: navUrls[navUrls.length - 1], stamps: normalStampPassport.data.stamps.map((s) => s.code) }));
const noCodeStampPassport = instantiate(passportConfig);
noCodeStampPassport.onLoad({ from: 'share' });
noCodeStampPassport.onShow();
noCodeStampPassport.openStamp({ currentTarget: { dataset: {} } });
check('stamp without code falls back to China home and clears share flag',
  noCodeStampPassport.fromShare === false, String(noCodeStampPassport.fromShare));
const failStampPassport = instantiate(passportConfig);
failStampPassport.onLoad({ from: 'share' });
failStampPassport.onShow();
const origStampNavigateTo = wx.navigateTo;
wx.navigateTo = (opts) => { if (opts && opts.fail) opts.fail({ errMsg: 'navigateTo:fail' }); };
const toastsBeforeStampFail = toasts.length;
failStampPassport.openStamp({ currentTarget: { dataset: { code: '32' } } });
wx.navigateTo = origStampNavigateTo;
check('failed stamp navigation restores guest state and shows toast',
  failStampPassport.fromShare === true && toasts.length === toastsBeforeStampFail + 1,
  JSON.stringify({ fromShare: failStampPassport.fromShare, toasts: toasts.slice(toastsBeforeStampFail) }));
storage[store.KEY] = [
  { id: 'py1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-02-30', photos: [], videos: [], createdAt: 3 },
  { id: 'py2', countryId: '156', countryZh: '中国', place: '北京', date: '2025x-01-01', photos: [], videos: [], createdAt: 2 },
  { id: 'py3', countryId: '156', countryZh: '中国', place: '成都', date: '2023-11-05', photos: [], videos: [], createdAt: 1 }
];
const passportBadYear = instantiate(passportConfig);
passportBadYear.onLoad({});
passportBadYear.onShow();
check('passport sinceYear ignores malformed dates',
  passportBadYear.data.sinceYear === '2023' &&
    passportBadYear.data.stamps.every((s) => s.year === '—' || s.year === '2023'),
  JSON.stringify({ sinceYear: passportBadYear.data.sinceYear, stamps: passportBadYear.data.stamps.map((s) => s.code + ':' + s.year) }));
// 跳转首页失败时恢复访客态并提示，不再悄悄退出访客视图
const failPassport = instantiate(passportConfig);
failPassport.onLoad({ from: 'share' });
failPassport.onShow();
const origSwitchTabPassport = wx.switchTab;
wx.switchTab = (opts) => { if (opts && opts.fail) opts.fail({ errMsg: 'switchTab:fail' }); };
const toastsBeforePassportFail = toasts.length;
failPassport.goChina();
wx.switchTab = origSwitchTabPassport;
check('failed goChina keeps guest passport state and shows toast',
  failPassport.fromShare === true && toasts.length === toastsBeforePassportFail + 1,
  JSON.stringify({ fromShare: failPassport.fromShare, toasts: toasts.slice(toastsBeforePassportFail) }));

// —— 欢迎页「先看看示例」：选过「从空白开始」后应恢复示例，又不覆盖用户自己的旅程 ——
require('../miniprogram/pages/welcome/index.js');
const welcomeConfig = capturedPages.pop();
storage[store.KEY] = [];
const welcomePage = instantiate(welcomeConfig);
welcomePage.seeDemo();
const restored = storage[store.KEY] || [];
check('seeDemo restores seed journeys after starting fresh',
  restored.length === 10 && String(restored[0].id).indexOf('seed-') === 0,
  JSON.stringify(restored.map((v) => v.id)));
storage[store.KEY] = [{ id: 'mine', countryId: '156', place: '杭州', date: '2025-01-01', photos: [], videos: [] }];
const welcomeAgain = instantiate(welcomeConfig);
welcomeAgain.seeDemo();
const afterSeeDemoOwn = storage[store.KEY] || [];
check('seeDemo restores missing demo journeys without dropping own journeys',
  afterSeeDemoOwn.length === 11 && afterSeeDemoOwn.some((v) => v.id === 'mine') &&
    afterSeeDemoOwn.filter((v) => store.isUntouchedSeed(v)).length === 10,
  JSON.stringify(afterSeeDemoOwn.map((v) => v.id)));
// 本地存储写失败时「先看看示例」要如实提示，不能标记已看过引导并跳去空首页
delete storage['pj_welcomed_v1'];
storage[store.KEY] = [];
const origWelcomeSetStorage = wx.setStorageSync;
wx.setStorageSync = () => { throw new Error('storage full'); };
const modalsBeforeSeeDemo = modals.length;
const welcomeFull = instantiate(welcomeConfig);
welcomeFull.seeDemo();
wx.setStorageSync = origWelcomeSetStorage;
check('seeDemo reports reset write failure without leaving empty home',
  modals.length === modalsBeforeSeeDemo + 1 &&
  modals[modals.length - 1].title === '示例加载失败' &&
  Array.isArray(storage[store.KEY]) && storage[store.KEY].length === 0 &&
  storage['pj_welcomed_v1'] !== true,
  JSON.stringify({ modal: modals[modals.length - 1] && modals[modals.length - 1].title,
    stored: storage[store.KEY], welcomed: storage['pj_welcomed_v1'] }));

// —— 异常日期残留：翻页手账、精选、海报、编辑页不再原样显示或按字典序混排 ——
const datedVisits = [
  { id: 'd-valid', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', note: '西湖', photos: ['local://photos/a.jpg'], favorites: ['local://photos/a.jpg'], photoThumbs: {}, videos: [], createdAt: 1 },
  { id: 'd-x', countryId: '156', countryZh: '中国', place: '杭州', date: '2025x-01-01', note: '坏年份', photos: ['local://photos/b.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'd-abc', countryId: '156', countryZh: '中国', place: '杭州', date: 'abcd', note: '坏日期', photos: ['local://photos/c.jpg'], favorites: ['local://photos/c.jpg'], photoThumbs: {}, videos: [], createdAt: 3 }
];

require('../miniprogram/pages/flipbook/index.js');
const flipbookConfig = capturedPages.pop();
storage[store.KEY] = JSON.parse(JSON.stringify(datedVisits));
const flipPage = instantiate(flipbookConfig);
flipPage.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const flipPhotos = flipPage.data.pages.filter((p) => p.type !== 'cover' && p.type !== 'end');
check('flipbook sorts valid dates first and hides malformed dates',
  flipPhotos.length === 3 && flipPhotos[0].date === '2025.08.12' && flipPhotos[1].date === '' && flipPhotos[2].date === '',
  JSON.stringify(flipPhotos.map((p) => p.date)));
const flipFiltered = instantiate(flipbookConfig);
flipFiltered.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', filterYear: '2025' });
const filteredPhotos = flipFiltered.data.pages.filter((p) => p.type !== 'cover' && p.type !== 'end');
check('flipbook filterYear ignores malformed dates',
  filteredPhotos.length === 1 && filteredPhotos[0].date === '2025.08.12',
  JSON.stringify(filteredPhotos.map((p) => p.date)));
check('flipbook cover prefers valid-date visit over later malformed dates',
  flipPage.data.pages[0].type === 'cover' &&
    flipPage.data.pages[0].cover === flipPhotos[0].src &&
    flipPage.data.pages[0].dateRange === '2025.08.12',
  JSON.stringify({ cover: flipPage.data.pages[0].cover, first: flipPhotos[0].src, range: flipPage.data.pages[0].dateRange }));
storage[store.KEY] = [
  { id: 'only-bad-date', countryId: '156', countryZh: '中国', place: '杭州', date: 'abcd', note: '', photos: ['local://photos/only.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const flipOnlyBad = instantiate(flipbookConfig);
flipOnlyBad.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const flipOnlyBadEnd = flipOnlyBad.data.pages[flipOnlyBad.data.pages.length - 1];
check('flipbook with only malformed dates keeps fallback cover and empty date range',
  flipOnlyBad.data.pages[0].cover !== '' && flipOnlyBadEnd.type === 'end' && flipOnlyBadEnd.dateRange === '',
  JSON.stringify({ cover: flipOnlyBad.data.pages[0].cover, end: flipOnlyBadEnd }));

// 带首尾空白的遗留地名：翻页手账按 trim 后的地名写最近翻看路径，最近翻看校验才能对得上书架
storage[store.KEY] = [
  { id: 'trim-1', countryId: '392', countryZh: '日本', place: ' 东京 ', date: '2025-05-01', note: '', photos: ['local://photos/tyo.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const flipTrim = instantiate(flipbookConfig);
flipTrim.onLoad({ countryId: '392', place: encodeURIComponent(' 东京 '), countryZh: encodeURIComponent('日本') });
const trimLastBook = storage['pj_last_book_v1'];
check('flipbook trims padded place in display and resume path',
  flipTrim.data.place === '东京' && flipTrim.data.pages[1] && flipTrim.data.pages[1].place === '东京' &&
    trimLastBook && trimLastBook.path.indexOf('place=' + encodeURIComponent('东京')) >= 0 &&
    trimLastBook.path.indexOf(encodeURIComponent(' 东京 ')) < 0,
  JSON.stringify({ place: flipTrim.data.place, pagePlace: flipTrim.data.pages[1] && flipTrim.data.pages[1].place,
    path: trimLastBook && trimLastBook.path }));
// 纯空白地点：书页地名与封面/结束页同口径回退「旅行手账」，不再在照片页标题渲染空白
storage[store.KEY] = [
  { id: 'blank-place-page', countryId: '156', countryZh: '中国', place: '   ', date: '2025-05-03', note: '', photos: ['local://photos/blank-place.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const flipBlankPlace = instantiate(flipbookConfig);
flipBlankPlace.onLoad({ countryId: '156', place: '', countryZh: encodeURIComponent('中国') });
check('flipbook photo pages fall back to book place when visit place is whitespace',
  flipBlankPlace.data.pages.length === 3 && flipBlankPlace.data.pages[1].place === '旅行手账',
  JSON.stringify(flipBlankPlace.data.pages.map((p) => p.place)));
// 全称链接打开地级市小书：纯空白地点的书页地名与封面/结束页同一口径，用解析出的地级市简称（杭州），不是链接里的全称（杭州市）
storage[store.KEY] = [
  { id: 'blank-pref-page', countryId: '156', countryZh: '中国', place: '   ', provinceCode: '02', prefecture: '杭州', date: '2025-05-04', note: '', photos: ['local://photos/blank-pref.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const flipBlankPref = instantiate(flipbookConfig);
flipBlankPref.onLoad({ countryId: '156', place: encodeURIComponent('杭州市'), countryZh: encodeURIComponent('中国'), provinceCode: '02' });
check('flipbook page place uses resolved prefecture short name for blank-place visits',
  flipBlankPref.data.pages.length === 3 && flipBlankPref.data.place === '杭州' &&
    flipBlankPref.data.pages[0].place === '杭州' && flipBlankPref.data.pages[1].place === '杭州' &&
    flipBlankPref.data.pages[flipBlankPref.data.pages.length - 1].place === '杭州',
  JSON.stringify({ place: flipBlankPref.data.place, pages: flipBlankPref.data.pages.map((p) => p.place) }));

// 分享/深链里写着过期或错写的省份编码时，与城市页一致以地名解析结果为准，不能把有照片的小书过滤成空书
storage[store.KEY] = [
  { id: 'hz-code', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', note: '', photos: ['local://photos/hz.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const flipStaleCode = instantiate(flipbookConfig);
flipStaleCode.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '99' });
check('flipbook resolves place over stale province code',
  flipStaleCode.data.pages.length === 3 && flipStaleCode.data.place === '杭州' && flipStaleCode.query.provinceCode === '02',
  JSON.stringify({ pages: flipStaleCode.data.pages.length, place: flipStaleCode.data.place, code: flipStaleCode.query.provinceCode }));
// 数据里不存在的省码（99）按缺失处理：空地点小书仍按未归类口径打开，不再被过期省码过滤成空书
storage[store.KEY] = [
  { id: 'unclassified-blank', countryId: '156', countryZh: '中国', place: '   ', date: '2025-08-12', note: '', photos: ['local://photos/unclassified.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const flipUnknownCode = instantiate(flipbookConfig);
flipUnknownCode.onLoad({ countryId: '156', place: '', countryZh: encodeURIComponent('中国'), provinceCode: '99' });
check('flipbook drops unknown province code instead of emptying unclassified book',
  flipUnknownCode.data.pages.length === 3 && flipUnknownCode.query.provinceCode === '',
  JSON.stringify({ pages: flipUnknownCode.data.pages.length, code: flipUnknownCode.query.provinceCode }));

// 分享/深链里坐标不是数字时按没有坐标处理，不把 NaN 带进匹配与转发链接；异常存储里非字符串备注不显示
storage[store.KEY] = [
  { id: 'flip-bad-coords', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', note: { bad: 1 }, photos: ['local://photos/flip.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const flipBadCoords = instantiate(flipbookConfig);
flipBadCoords.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02', lon: 'abc', lat: 'def' });
const flipBadPhotos = flipBadCoords.data.pages.filter((p) => p.type === 'photo');
check('flipbook ignores non-finite coordinates and non-string note',
  flipBadCoords.query.lon === null && flipBadCoords.query.lat === null &&
    flipBadCoords.bookPath().indexOf('NaN') < 0 && flipBadCoords.shareQuery().indexOf('NaN') < 0 &&
    flipBadPhotos.length === 1 && flipBadPhotos[0].note === '',
  JSON.stringify({ query: flipBadCoords.query, path: flipBadCoords.bookPath(), note: flipBadPhotos[0] && flipBadPhotos[0].note }));
// 异常存储里地点不是字符串：能按地级市归属进书，页面用书名兜底而不是展示 [object Object]
storage[store.KEY] = [
  { id: 'flip-odd-place', countryId: '156', countryZh: '中国', place: { bad: 1 }, provinceCode: '02', prefecture: '杭州', date: '2025-08-12', note: '', photos: ['local://photos/flip2.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const flipOddPlace = instantiate(flipbookConfig);
flipOddPlace.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02' });
const flipOddPhotos = flipOddPlace.data.pages.filter((p) => p.type === 'photo');
check('flipbook falls back to book place when visit place is not a string',
  flipOddPhotos.length === 1 && flipOddPhotos[0].place === '杭州',
  JSON.stringify(flipOddPhotos.map((p) => p.place)));

// 同一段旅程重复登记的视频条目与脏视频条目：翻页手账与书架/统计/城市页同口径只翻一页有效视频
storage[store.KEY] = [
  {
    id: 'flip-dup-video', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', note: '',
    photos: [], favorites: [], photoThumbs: {},
    videos: [
      { src: 'local://videos/v1.mp4', thumb: 'local://videos/v1.jpg', duration: 36 },
      { src: 'local://videos/v1.mp4', thumb: 'local://videos/v1.jpg', duration: 36 },
      { src: 123, thumb: 'x' },
      null,
      { src: 'local://videos/v2.mp4', thumb: '', duration: 12 }
    ],
    createdAt: 1
  }
];
const flipDupVideo = instantiate(flipbookConfig);
flipDupVideo.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02' });
const dupVideoPages = flipDupVideo.data.pages.filter((p) => p.type === 'video');
check('flipbook dedupes repeated video entries like effectiveVideos',
  dupVideoPages.length === 2 &&
    dupVideoPages[0].src === '/userdata/videos/v1.mp4' &&
    dupVideoPages[1].src === '/userdata/videos/v2.mp4' &&
    flipDupVideo.data.totalVideos === 2 && flipDupVideo.data.pages.length === 4,
  JSON.stringify({ pages: dupVideoPages.map((p) => p.src), total: flipDupVideo.data.totalVideos, count: flipDupVideo.data.pages.length }));

// 旧世界版境外小书的空状态「记录我的旅程」与城市页一致拦截，不能把境外地点静默存成中国旅程
storage[store.KEY] = [];
const flipForeignAdd = instantiate(flipbookConfig);
flipForeignAdd.onLoad({ countryId: '392', place: encodeURIComponent('东京'), countryZh: encodeURIComponent('日本') });
const toastsBeforeForeignAdd = toasts.length;
const navBeforeForeignAdd = navUrls.length;
flipForeignAdd.goAdd();
check('flipbook goAdd blocks legacy foreign book without navigating',
  toasts.length === toastsBeforeForeignAdd + 1 &&
    toasts[toasts.length - 1].title === '当前版本只记录中国旅程' &&
    navUrls.length === navBeforeForeignAdd,
  JSON.stringify({ toast: toasts[toasts.length - 1], nav: navUrls[navUrls.length - 1] }));

require('../miniprogram/pages/highlights/index.js');
const highlightsConfig = capturedPages.pop();
storage[store.KEY] = JSON.parse(JSON.stringify(datedVisits));
const highlightsPage = instantiate(highlightsConfig);
highlightsPage.onShow();
const highlightItems = highlightsPage.data.groups.reduce((acc, g) => acc.concat(g.items), []);
const validHighlight = highlightItems.find((item) => item.visitId === 'd-valid');
const badHighlight = highlightItems.find((item) => item.visitId === 'd-abc');
check('highlights hide malformed date text',
  highlightItems.length === 2 && validHighlight.dateText === '2025.08.12' && badHighlight.dateText === '',
  JSON.stringify(highlightItems.map((item) => item.visitId + ':' + item.dateText)));
storage[store.KEY] = [
  { id: 'hy1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025x-01-01', photos: ['local://photos/h1.jpg'], favorites: ['local://photos/h1.jpg'], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'hy2', countryId: '156', countryZh: '中国', place: '北京', date: '2024-02-30', photos: ['local://photos/h2.jpg'], favorites: ['local://photos/h2.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const highlightsBadYear = instantiate(highlightsConfig);
highlightsBadYear.onShow();
check('highlights groups malformed dates under undated year',
  highlightsBadYear.data.groups.length === 1 &&
    highlightsBadYear.data.groups[0].year === '未记录年份' &&
    highlightsBadYear.data.groups[0].count === 2,
  JSON.stringify(highlightsBadYear.data.groups.map((g) => g.year + ':' + g.count)));

// 裸年份存储日期（恢复备份带来的 date: "2025"）在精选与城市页也不被当作记录年份
storage[store.KEY] = [
  { id: 'hy-bare', countryId: '156', countryZh: '中国', place: '杭州', date: '2025', photos: ['local://photos/bare.jpg'], favorites: ['local://photos/bare.jpg'], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'hy-year', countryId: '156', countryZh: '中国', place: '北京', date: '2024-05-01', photos: ['local://photos/year.jpg'], favorites: ['local://photos/year.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const highlightsBareYear = instantiate(highlightsConfig);
highlightsBareYear.onShow();
check('highlights groups bare-year stored dates under undated year',
  highlightsBareYear.data.groups.map((g) => g.year).join(',') === '2024,未记录年份',
  JSON.stringify(highlightsBareYear.data.groups.map((g) => g.year)));

// 同一张照片被两段旅程共用（示例占位图、恢复备份后的同一路径）时，精选列表的 wx:key 不能重复
storage[store.KEY] = [
  { id: 'hk1', countryId: '156', countryZh: '中国', place: '厦门', date: '2025-05-01', photos: ['local://photos/shared.jpg'], favorites: ['local://photos/shared.jpg'], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'hk2', countryId: '156', countryZh: '中国', place: '青岛', date: '2025-06-01', photos: ['local://photos/shared.jpg'], favorites: ['local://photos/shared.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const highlightsShared = instantiate(highlightsConfig);
highlightsShared.onShow();
const sharedItems = highlightsShared.data.groups.reduce((acc, g) => acc.concat(g.items), []);
const sharedKeys = sharedItems.map((item) => item.key);
check('highlights list keys stay unique when two journeys share one favorite photo path',
  sharedItems.length === 2 && new Set(sharedKeys).size === 2 &&
    sharedItems.every((item) => item.key === String(item.visitId) + '|' + item.path),
  JSON.stringify(sharedKeys));
const previewCalls = [];
wx.previewImage = (opts) => { previewCalls.push(opts); };
highlightsShared.preview({ currentTarget: { dataset: { index: 1 } } });
const sharedPreview = previewCalls[previewCalls.length - 1];
check('highlights preview urls dedupe shared photo paths',
  sharedPreview && sharedPreview.urls.length === 1 &&
    sharedPreview.current === sharedItems[1].src && sharedPreview.current === sharedPreview.urls[0],
  JSON.stringify(sharedPreview));

// —— 我的页精选数：与精选页同口径，本机文件已丢失的精选不计入，重复路径只算一次 ——
storage[store.KEY] = [{
  id: 'me-hl', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/ok.jpg', 'local://photos/missing.jpg', 'local://photos/ok.jpg'],
  favorites: ['local://photos/ok.jpg', 'local://photos/ok.jpg', 'local://photos/missing.jpg', 'local://photos/not-in-photos.jpg'],
  photoThumbs: {}, videos: [], createdAt: 1
}];
const origPathExistsMeHl = photoUtil.pathExists;
photoUtil.pathExists = (p) => p !== 'local://photos/missing.jpg';
const meHlCount = instantiate(meConfig);
meHlCount.onShow();
const hlPair = instantiate(highlightsConfig);
hlPair.onShow();
photoUtil.pathExists = origPathExistsMeHl;
check('me highlight count matches highlights page and skips missing local files',
  meHlCount.data.highlightCount === 1 && hlPair.data.total === 1,
  JSON.stringify({ me: meHlCount.data.highlightCount, highlights: hlPair.data.total }));

// —— 城市页精选筛选与精选页/我的页同口径：本机文件已丢失的精选不计入精选数、不展示，也不单独成行 ——
storage[store.KEY] = [
  {
    id: 'city-fav-ok', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-08-12',
    photos: ['local://photos/ok.jpg', 'local://photos/missing.jpg'],
    favorites: ['local://photos/ok.jpg', 'local://photos/missing.jpg'],
    photoThumbs: {}, videos: [], createdAt: 2
  },
  {
    id: 'city-fav-gone', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-07-01',
    photos: ['local://photos/missing2.jpg'], favorites: ['local://photos/missing2.jpg'],
    photoThumbs: {}, videos: [], createdAt: 1
  }
];
const origPathExistsCityFav = photoUtil.pathExists;
photoUtil.pathExists = (p) => p !== 'local://photos/missing.jpg' && p !== 'local://photos/missing2.jpg';
const cityFavAll = instantiate(cityConfig);
cityFavAll.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02' });
cityFavAll.onShow();
const cityFavOnly = instantiate(cityConfig);
cityFavOnly.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02', filter: 'favorites' });
cityFavOnly.onShow();
photoUtil.pathExists = origPathExistsCityFav;
check('city favorite count matches highlights page and skips missing local files',
  cityFavAll.data.favoriteCount === 1 && cityFavAll.data.visits.length === 2,
  JSON.stringify({ count: cityFavAll.data.favoriteCount, visits: cityFavAll.data.visits.length }));
check('city favorites filter hides missing favorites and visits without existing favorites',
  cityFavOnly.data.activeFilter === 'favorites' && cityFavOnly.data.visits.length === 1 &&
    cityFavOnly.data.visits[0].id === 'city-fav-ok' &&
    cityFavOnly.data.visits[0].photos.length === 1 &&
    cityFavOnly.data.visits[0].photos[0].path === 'local://photos/ok.jpg',
  JSON.stringify(cityFavOnly.data.visits.map((v) => ({ id: v.id, photos: v.photos.map((p) => p.path) }))));
// 所有精选文件都已丢失时，精选筛选回退到全部照片，不留一个空筛选页
storage[store.KEY] = [{
  id: 'city-fav-none', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-07-01',
  photos: ['local://photos/missing2.jpg'], favorites: ['local://photos/missing2.jpg'],
  photoThumbs: {}, videos: [], createdAt: 1
}];
const origPathExistsCityFav2 = photoUtil.pathExists;
photoUtil.pathExists = (p) => p !== 'local://photos/missing2.jpg';
const cityFavFallback = instantiate(cityConfig);
cityFavFallback.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02', filter: 'favorites' });
cityFavFallback.onShow();
photoUtil.pathExists = origPathExistsCityFav2;
check('city favorites filter falls back to all when every favorite file is missing',
  cityFavFallback.data.favoriteCount === 0 && cityFavFallback.data.activeFilter === 'all' &&
    cityFavFallback.data.visits.length === 1,
  JSON.stringify({ count: cityFavFallback.data.favoriteCount, filter: cityFavFallback.data.activeFilter, visits: cityFavFallback.data.visits.length }));

// 重新进入精选页开始新的导出时，旧页面链上晚到的回调不能收起新导出的加载框
const hlSaveQueue = [];
wx.saveImageToPhotosAlbum = (opts) => { hlSaveQueue.push(opts); };
let hlHideCount = 0;
const savedHlHideLoading2 = wx.hideLoading;
wx.hideLoading = () => { hlHideCount++; };
const hlOld = instantiate(highlightsConfig);
hlOld.onShow();
hlOld.exportAll();
await new Promise((resolve) => setTimeout(resolve, 20));
const hlStaleSave = hlSaveQueue[0];
hlOld.onUnload();
const hlNew = instantiate(highlightsConfig);
hlNew.onShow();
hlNew.exportAll();
await new Promise((resolve) => setTimeout(resolve, 20));
const hlHideBeforeStale = hlHideCount;
if (hlStaleSave && hlStaleSave.success) hlStaleSave.success();
await new Promise((resolve) => setTimeout(resolve, 20));
check('stale highlights export does not hide restarted export loading',
  !!hlStaleSave && hlSaveQueue.length === 2 && hlHideBeforeStale === 0 &&
    hlHideCount === 0 && hlNew.exporting === true,
  JSON.stringify({ hlStaleSave: !!hlStaleSave, pending: hlSaveQueue.length, hlHideBeforeStale, hlHideCount, exporting: hlNew.exporting }));
hlNew.onUnload();
if (hlSaveQueue[1] && hlSaveQueue[1].fail) hlSaveQueue[1].fail({ errMsg: 'saveImageToPhotosAlbum:fail cancel' });
await new Promise((resolve) => setTimeout(resolve, 10));
wx.hideLoading = savedHlHideLoading2;
delete wx.saveImageToPhotosAlbum;

storage[store.KEY] = [
  { id: 'cy-bare', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025', photos: [], videos: [], createdAt: 3 },
  { id: 'cy-ok', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2023-06-01', photos: [], videos: [], createdAt: 2 }
];
const cityBareYear = instantiate(cityConfig);
cityBareYear.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
cityBareYear.onShow();
check('city year tabs ignore bare-year stored dates',
  JSON.stringify(cityBareYear.data.years) === JSON.stringify(['2023']) && cityBareYear.data.visits.length === 2,
  JSON.stringify({ years: cityBareYear.data.years, visits: cityBareYear.data.visits.length }));
cityBareYear.setData({ activeYear: '2025' });
cityBareYear.load(true);
check('city year filter ignores bare-year stored dates', cityBareYear.data.activeYear === 'all',
  JSON.stringify(cityBareYear.data.activeYear));

// 异常省码（如 provinceCode=constructor）不能命中原型属性写进页面与转发链接
const cityGarbageCode = instantiate(cityConfig);
cityGarbageCode.onLoad({ countryId: '392', place: encodeURIComponent('东京'), countryZh: encodeURIComponent('日本'), provinceCode: 'constructor' });
check('city ignores malformed provinceCode link param',
  cityGarbageCode.data.provinceCode === '' && cityGarbageCode.data.place === '东京' && cityGarbageCode.data.region === '日本',
  JSON.stringify({ code: cityGarbageCode.data.provinceCode, place: cityGarbageCode.data.place, region: cityGarbageCode.data.region }));
// 异常存储里备注、国家名称不是字符串：页面不显示 [object Object]
storage[store.KEY] = [
  { id: 'city-odd-fields', countryId: '156', countryZh: { bad: 1 }, place: '杭州', note: { bad: 1 }, date: '2025-08-12', photos: ['local://photos/odd.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const cityOddFields = instantiate(cityConfig);
cityOddFields.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), provinceCode: '02' });
cityOddFields.onShow();
check('city tolerates non-string note and countryZh',
  cityOddFields.data.visits.length === 1 && cityOddFields.data.visits[0].note === '' && cityOddFields.data.countryZh === '',
  JSON.stringify({ visits: cityOddFields.data.visits.length, note: cityOddFields.data.visits[0] && cityOddFields.data.visits[0].note, countryZh: cityOddFields.data.countryZh }));

require('../miniprogram/pages/poster/index.js');
const posterConfig = capturedPages.pop();
storage[store.KEY] = JSON.parse(JSON.stringify(datedVisits));
const posterPage = instantiate(posterConfig);
posterPage.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
check('poster date range ignores malformed dates',
  posterPage.data.dateText === '2025.08' && posterPage.data.tripCount === 3,
  JSON.stringify({ dateText: posterPage.data.dateText, tripCount: posterPage.data.tripCount }));
// 直辖市全称分享链接（北京市）与短名（北京）副标题口径一致，都显示「中国」
storage[store.KEY] = [
  { id: 'bj-poster', countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-12', photos: ['local://photos/bj.jpg'], videos: [], createdAt: 1 }
];
const posterBeijingFull = instantiate(posterConfig);
posterBeijingFull.onLoad({ countryId: '156', place: '北京市', provinceCode: '22' });
check('poster municipality full name keeps 中国 subtitle',
  posterBeijingFull.data.place === '北京' && posterBeijingFull.data.countryZh === '中国' && posterBeijingFull.data.tripCount === 1,
  JSON.stringify({ place: posterBeijingFull.data.place, countryZh: posterBeijingFull.data.countryZh, tripCount: posterBeijingFull.data.tripCount }));
// 地点本身是省份名 / 港澳名时，副标题不能跟着直辖市规则写成「中国」
storage[store.KEY] = [
  { id: 'zj-poster', countryId: '156', countryZh: '中国', place: '浙江', provinceCode: '02', date: '2025-05-01', photos: [], videos: [], createdAt: 2 },
  { id: 'hk-poster', countryId: '156', countryZh: '中国', place: '香港', provinceCode: 'HK', date: '2025-05-02', photos: [], videos: [], createdAt: 1 }
];
const posterZhejiang = instantiate(posterConfig);
posterZhejiang.onLoad({ countryId: '156', place: '浙江', provinceCode: '02' });
const posterHongKong = instantiate(posterConfig);
posterHongKong.onLoad({ countryId: '156', place: '香港', provinceCode: 'HK' });
check('poster province-name and HK places keep province subtitle',
  posterZhejiang.data.countryZh === '浙江' && posterHongKong.data.countryZh === '香港特别行政区',
  JSON.stringify({ zj: posterZhejiang.data.countryZh, hk: posterHongKong.data.countryZh }));
// 境外地点与国家同名（日本 · 日本）时副标题省略国家名；普通境外城市仍显示国家名
storage[store.KEY] = [
  { id: 'jp-self-poster', countryId: '392', countryZh: '日本', place: '日本', date: '2025-05-01', photos: [], videos: [], createdAt: 2 },
  { id: 'tyo-poster', countryId: '392', countryZh: '日本', place: '东京', date: '2025-05-02', photos: [], videos: [], createdAt: 1 }
];
const posterJapanSelf = instantiate(posterConfig);
posterJapanSelf.onLoad({ countryId: '392', place: encodeURIComponent('日本'), countryZh: encodeURIComponent('日本') });
const posterTokyoForeign = instantiate(posterConfig);
posterTokyoForeign.onLoad({ countryId: '392', place: encodeURIComponent('东京'), countryZh: encodeURIComponent('日本') });
check('poster omits country subtitle when foreign place equals country name',
  posterJapanSelf.data.countryZh === '' && posterTokyoForeign.data.countryZh === '日本' &&
    posterTokyoForeign.data.tripCount === 1,
  JSON.stringify({ jpSelf: posterJapanSelf.data.countryZh, tokyo: posterTokyoForeign.data.countryZh, trips: posterTokyoForeign.data.tripCount }));
// 分享/深链里坐标不是数字时按没有坐标处理，不把 NaN 带进转发链接；非字符串备注不写进海报
storage[store.KEY] = [
  { id: 'poster-bad-coords', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', note: { bad: 1 }, photos: ['local://photos/poster-odd.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const posterBadCoords = instantiate(posterConfig);
posterBadCoords.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), provinceCode: '02', lon: 'abc', lat: 'def' });
const posterBadShare = posterBadCoords.onShareAppMessage();
check('poster ignores non-finite coordinates and non-string note',
  posterBadCoords.query.lon === null && posterBadCoords.query.lat === null &&
    posterBadShare.path.indexOf('NaN') < 0 && posterBadCoords.data.note === '',
  JSON.stringify({ query: posterBadCoords.query, path: posterBadShare.path, note: posterBadCoords.data.note }));
// 年度海报地名汇总：异常存储里地点不是字符串时不能把 [object Object] 当成城市计数
storage[store.KEY] = [
  { id: 'poster-odd-place', countryId: '392', countryZh: '日本', place: { bad: 1 }, date: '2025-04-01', photos: ['local://photos/tokyo.jpg'], videos: [], createdAt: 1 }
];
const posterOddPlace = instantiate(posterConfig);
posterOddPlace.onLoad({ year: '2025' });
check('year poster ignores non-string place in city summary',
  posterOddPlace.data.dateText === '1 个国家 · 0 座城市' && posterOddPlace.data.note === '这一年，去过的地方都会发光。',
  JSON.stringify({ dateText: posterOddPlace.data.dateText, note: posterOddPlace.data.note }));
// 本机文件已丢失的照片（恢复备份、清理缓存后）不参与海报拼贴：丢失的封面/精选/视频封面占用主图位会让海报主图留空，
// 后续可用照片跳过丢失项补位（与精选页、城市页精选的 pathExists 口径一致）
storage[store.KEY] = [
  {
    id: 'poster-missing-a', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-06-02',
    photos: ['local://photos/missing.jpg', 'local://photos/kept.jpg'], favorites: ['local://photos/missing.jpg'],
    cover: 'local://photos/missing.jpg', photoThumbs: {}, videos: [], createdAt: 2
  },
  {
    id: 'poster-missing-b', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-06-01',
    photos: ['local://photos/kept2.jpg'], favorites: ['local://photos/missing-fav.jpg'], photoThumbs: {},
    videos: [{ src: 'local://videos/missing.mp4', thumb: 'local://photos/missing-thumb.jpg', duration: 3, size: 10 }], createdAt: 1
  }
];
const origPathExistsPoster = photoUtil.pathExists;
photoUtil.pathExists = (p) => p !== 'local://photos/missing.jpg' && p !== 'local://photos/missing-fav.jpg' &&
  p !== 'local://photos/missing-thumb.jpg' && p !== 'local://videos/missing.mp4';
const posterMissing = instantiate(posterConfig);
posterMissing.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), provinceCode: '02' });
photoUtil.pathExists = origPathExistsPoster;
check('poster skips missing local photos and backfills with available ones',
  JSON.stringify(posterMissing.photoUrls) === JSON.stringify(['/userdata/photos/kept.jpg', '/userdata/photos/kept2.jpg']),
  JSON.stringify(posterMissing.photoUrls));
// 精选里混有丢失文件时不能先按 3 张截断：丢失的精选占满名额会把仍在的精选挤出海报
storage[store.KEY] = [
  {
    id: 'poster-fav-missing', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-06-02',
    photos: ['local://photos/gone1.jpg', 'local://photos/gone2.jpg', 'local://photos/gone3.jpg',
      'local://photos/live1.jpg', 'local://photos/live2.jpg', 'local://photos/live3.jpg'],
    favorites: ['local://photos/gone1.jpg', 'local://photos/gone2.jpg', 'local://photos/gone3.jpg'],
    photoThumbs: {}, videos: [], createdAt: 2
  },
  {
    id: 'poster-fav-live', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-06-01',
    photos: ['local://photos/live-fav.jpg'], favorites: ['local://photos/live-fav.jpg'],
    photoThumbs: {}, videos: [], createdAt: 1
  }
];
const origPathExistsPosterFav = photoUtil.pathExists;
photoUtil.pathExists = (p) => p.indexOf('gone') < 0;
const posterFavMissing = instantiate(posterConfig);
posterFavMissing.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), provinceCode: '02' });
photoUtil.pathExists = origPathExistsPosterFav;
check('poster missing favorites do not crowd out existing favorites',
  JSON.stringify(posterFavMissing.photoUrls) ===
    JSON.stringify(['/userdata/photos/live-fav.jpg', '/userdata/photos/live1.jpg', '/userdata/photos/live2.jpg']),
  JSON.stringify(posterFavMissing.photoUrls));

// —— 访客从分享打开城市页/翻页手账/海报：只读本机已存数据，不在对方设备播种示例 ——
delete storage[store.KEY];
const guestCity = instantiate(cityConfig);
guestCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', from: 'share' });
guestCity.onShow();
check('guest city page does not seed local storage',
  storage[store.KEY] === undefined && guestCity.data.guest === true,
  JSON.stringify({ stored: storage[store.KEY], guest: guestCity.data.guest }));
const guestFlip = instantiate(flipbookConfig);
guestFlip.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', from: 'share' });
check('guest flipbook does not seed local storage',
  storage[store.KEY] === undefined && guestFlip.data.pages.length === 0 && guestFlip.data.fromShare === true,
  JSON.stringify({ stored: storage[store.KEY], pages: guestFlip.data.pages.length, fromShare: guestFlip.data.fromShare }));
const guestPosterCity = instantiate(posterConfig);
guestPosterCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', from: 'share' });
check('guest city poster does not seed local storage',
  storage[store.KEY] === undefined && guestPosterCity.data.guest === true && guestPosterCity.data.guestFromShare === true,
  JSON.stringify({ stored: storage[store.KEY], guest: guestPosterCity.data.guest }));
const guestPosterYear = instantiate(posterConfig);
guestPosterYear.onLoad({ year: '2025', from: 'share' });
check('guest year poster does not seed local storage',
  storage[store.KEY] === undefined && guestPosterYear.data.guest === true && guestPosterYear.data.guestFromShare === true,
  JSON.stringify({ stored: storage[store.KEY], guest: guestPosterYear.data.guest }));
const guestPosterMonth = instantiate(posterConfig);
guestPosterMonth.onLoad({ month: '2025-08', from: 'share' });
check('guest month poster does not seed local storage',
  storage[store.KEY] === undefined && guestPosterMonth.data.guest === true && guestPosterMonth.data.guestFromShare === true,
  JSON.stringify({ stored: storage[store.KEY], guest: guestPosterMonth.data.guest }));

require('../miniprogram/pages/edit/index.js');
const editConfig = capturedPages.pop();
storage[store.KEY] = JSON.parse(JSON.stringify(datedVisits));
const editBad = instantiate(editConfig);
editBad.onLoad({ visitId: 'd-abc' });
check('edit page hides malformed date', editBad.data.date === '', editBad.data.date);
const editOk = instantiate(editConfig);
editOk.onLoad({ visitId: 'd-valid' });
check('edit page keeps valid date', editOk.data.date === '2025-08-12', editOk.data.date);

// 异常存储里地点/备注不是字符串：编辑页不崩溃、不把 [object Object] 写回资料
storage[store.KEY] = [
  { id: 'dirty-fields', countryId: '156', countryZh: '中国', place: 123, note: { bad: true }, date: '2025-08-12', photos: {}, videos: 'abc', createdAt: 1 }
];
const editDirty = instantiate(editConfig);
editDirty.onLoad({ visitId: 'dirty-fields' });
check('edit page coerces dirty place/note/media fields',
  editDirty.data.place === '' && editDirty.data.note === '' && editDirty.data.photoCount === 0 && editDirty.data.videoCount === 0,
  JSON.stringify({ place: editDirty.data.place, note: editDirty.data.note, photos: editDirty.data.photoCount, videos: editDirty.data.videoCount }));
let editDirtyThrew = false;
try {
  editDirty.setData({ place: '  成都  ', note: '  火锅  ' });
  editDirty.save();
} catch (e) {
  editDirtyThrew = true;
}
const editDirtySaved = storage[store.KEY].find((v) => v.id === 'dirty-fields');
check('edit page saves dirty stored record without crashing',
  !editDirtyThrew && editDirtySaved && editDirtySaved.place === '成都' && editDirtySaved.note === '火锅',
  JSON.stringify({ threw: editDirtyThrew, saved: editDirtySaved && { place: editDirtySaved.place, note: editDirtySaved.note } }));
editDirty.onUnload();
// 编辑页副标题：境外旅程的国家名为纯空白时按缺失处理，不渲染孤立的「 · 」
storage[store.KEY] = [
  { id: 'edit-ws-country', countryId: '392', countryZh: '   ', place: '京都', date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const editBlankCountry = instantiate(editConfig);
editBlankCountry.onLoad({ visitId: 'edit-ws-country' });
check('edit page treats whitespace-only countryZh as missing region',
  editBlankCountry.data.region === '',
  JSON.stringify({ region: editBlankCountry.data.region }));
editBlankCountry.onUnload();

// —— 恢复备份带来的原型键照片路径：备注/缩略图查表不能命中 Object 原型 ——
storage[store.KEY] = [
  {
    id: 'proto-photo',
    countryId: '156',
    countryZh: '中国',
    place: '杭州',
    date: '2025-08-12',
    photos: ['constructor'],
    photoNotes: {},
    photoThumbs: {},
    favorites: [],
    videos: [],
    createdAt: 1
  }
];
const protoCity = instantiate(cityConfig);
protoCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国' });
protoCity.onShow();
const protoCityVisit = protoCity.data.visits && protoCity.data.visits[0];
const protoCityPhoto = protoCityVisit && protoCityVisit.photos && protoCityVisit.photos[0];
check('city page keeps prototype-key photo path without leaking prototype note/thumb',
  protoCityPhoto && protoCityPhoto.path === 'constructor' && protoCityPhoto.note === '' && protoCityPhoto.thumb === '' &&
    typeof protoCityPhoto.note === 'string' && typeof protoCityPhoto.thumb === 'string',
  JSON.stringify(protoCityPhoto && { path: protoCityPhoto.path, note: typeof protoCityPhoto.note, thumb: typeof protoCityPhoto.thumb }));

const protoJourneys = instantiate(journeysConfig);
protoJourneys.onShow();
const protoTrip = (protoJourneys.data.groups || []).reduce((acc, g) => acc.concat(g.items), [])
  .find((item) => item.id === 'proto-photo');
check('journeys cover falls back to photo path when thumb map is empty',
  protoTrip && protoTrip.cover === 'constructor' && protoTrip.photoCount === 1,
  JSON.stringify(protoTrip && { cover: protoTrip.cover, photoCount: protoTrip.photoCount }));

storage[store.KEY][0].favorites = ['constructor'];
const protoHighlights = instantiate(highlightsConfig);
protoHighlights.onShow();
const protoHighlight = (protoHighlights.data.groups || []).reduce((acc, g) => acc.concat(g.items), [])
  .find((item) => item.visitId === 'proto-photo');
check('highlights note stays empty string for prototype-key photo path',
  protoHighlight && protoHighlight.path === 'constructor' && protoHighlight.note === '' && typeof protoHighlight.note === 'string',
  JSON.stringify(protoHighlight && { path: protoHighlight.path, note: typeof protoHighlight.note }));

// 旅程列表的视频封面：首段视频没有缩略图时继续往后找，与省份页/小书口径一致
storage[store.KEY] = [
  {
    id: 'multi-video',
    countryId: '156',
    countryZh: '中国',
    place: '杭州',
    date: '2025-08-12',
    photos: [],
    photoNotes: {},
    photoThumbs: {},
    favorites: [],
    videos: [
      { src: 'local://videos/a.mp4', thumb: '', duration: 3 },
      { src: 'local://videos/b.mp4', thumb: 'local://videos/b_thumb.jpg', duration: 4 }
    ],
    createdAt: 1
  }
];
const multiVideoJourneys = instantiate(journeysConfig);
multiVideoJourneys.onShow();
const multiVideoTrip = (multiVideoJourneys.data.groups || []).reduce((acc, g) => acc.concat(g.items), [])
  .find((item) => item.id === 'multi-video');
check('journeys video cover skips empty first thumb',
  multiVideoTrip && multiVideoTrip.cover === '/userdata/videos/b_thumb.jpg',
  JSON.stringify(multiVideoTrip && { cover: multiVideoTrip.cover }));

// —— 访客从足迹地图分享进入省份页：不播种示例，不把示例显示成已点亮；访客身份沿导航传递 ——
require('../miniprogram/pages/province/index.js');
const provinceConfig = capturedPages.pop();
require('../miniprogram/pages/china/index.js');
const chinaConfig = capturedPages.pop();
delete storage[store.KEY];
const guestProvince = instantiate(provinceConfig);
guestProvince.onLoad({ code: '02', from: 'share' });
guestProvince.onShow();
check('guest province page does not seed local storage',
  storage[store.KEY] === undefined && guestProvince.fromShare === true && guestProvince.data.ready === true &&
    guestProvince.data.visitedCityCount === 0,
  JSON.stringify({ stored: storage[store.KEY], fromShare: guestProvince.fromShare, visited: guestProvince.data.visitedCityCount }));
const provinceShare = guestProvince.onShareAppMessage();
const provinceTimeline = guestProvince.onShareTimeline();
check('province share carries visitor mode',
  provinceShare.path.indexOf('from=share') >= 0 && provinceTimeline.query.indexOf('from=share') >= 0,
  JSON.stringify({ path: provinceShare.path, query: provinceTimeline.query }));
const beforeCityNav = navUrls.length;
guestProvince.openCityFor({ countryId: '156', countryZh: '中国', name: '杭州', lon: 120.1551, lat: 30.2741 });
check('guest province opens city page in visitor mode',
  navUrls.length === beforeCityNav + 1 && navUrls[navUrls.length - 1].indexOf('from=share') >= 0,
  navUrls[navUrls.length - 1]);
storage[store.KEY] = [
  { id: 'zp1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const ownProvince = instantiate(provinceConfig);
ownProvince.onLoad({ code: '02', from: 'share' });
ownProvince.onShow();
check('guest province page still reads visits already on device',
  ownProvince.data.visitedCityCount === 1 && storage[store.KEY].length === 1,
  JSON.stringify({ visited: ownProvince.data.visitedCityCount, stored: storage[store.KEY].length }));

delete storage[store.KEY];
const guestChina = instantiate(chinaConfig);
guestChina.onLoad({ from: 'share' });
guestChina.onShow();
check('guest china page does not seed local storage',
  storage[store.KEY] === undefined && guestChina.data.guestMap === true,
  JSON.stringify({ stored: storage[store.KEY], guestMap: guestChina.data.guestMap }));
const beforeProvinceNav = navUrls.length;
guestChina.openProvince({ currentTarget: { dataset: { index: 0 } } });
check('guest china page opens province page in visitor mode',
  navUrls.length === beforeProvinceNav + 1 && navUrls[navUrls.length - 1].indexOf('from=share') >= 0,
  navUrls[navUrls.length - 1]);

// 访客点了「记录第一段旅程」在本机保存自己的旅程后，再回首页不再停留在访客视图，
// 示例旅程与统计照常显示，与护照/我的页口径一致
const joinedChina = instantiate(chinaConfig);
joinedChina.onLoad({ from: 'share' });
joinedChina.onShow();
check('guest china page starts in visitor mode before own journey',
  joinedChina.fromShare === true && joinedChina.data.guestMap === true && storage[store.KEY] === undefined,
  JSON.stringify({ fromShare: joinedChina.fromShare, guestMap: joinedChina.data.guestMap }));
store.add({
  id: 'visit-guest-joined', countryId: '156', countryZh: '中国', place: '南京',
  provinceCode: '32', prefecture: '南京', date: '2025-09-01', note: '',
  photos: [], videos: [], createdAt: 1
});
joinedChina.onShow();
check('guest china page leaves visitor mode after recording own journey',
  joinedChina.fromShare === false && joinedChina.data.guestMap === false &&
    joinedChina.data.demoCount === 10 && joinedChina.data.demoOnly === false &&
    joinedChina.data.visitedProvinceCount === 11,
  JSON.stringify({
    fromShare: joinedChina.fromShare, guestMap: joinedChina.data.guestMap,
    demoCount: joinedChina.data.demoCount, demoOnly: joinedChina.data.demoOnly,
    visitedProvinceCount: joinedChina.data.visitedProvinceCount
  }));
delete storage[store.KEY];

// —— 访客从分享打开小书/日历/统计/全部旅程：不播种示例，只读本机数据，访客身份沿导航传递 ——
require('../miniprogram/pages/books/index.js');
const booksConfig = capturedPages.pop();
require('../miniprogram/pages/calendar/index.js');
const calendarConfig = capturedPages.pop();
require('../miniprogram/pages/insights/index.js');
const insightsConfig = capturedPages.pop();

delete storage[store.KEY];
storage['pj_last_book_v1'] = { path: '/pages/flipbook/index?countryId=156&place=杭州', name: '杭州', cover: '', at: 1 };
const guestBooks = instantiate(booksConfig);
guestBooks.onLoad({ from: 'share' });
guestBooks.onShow();
check('guest books page does not seed local storage',
  storage[store.KEY] === undefined && guestBooks.data.guest === true && guestBooks.data.books.length === 0,
  JSON.stringify({ stored: storage[store.KEY], guest: guestBooks.data.guest, books: guestBooks.data.books.length }));
check('guest books page does not clear saved resume book',
  !!storage['pj_last_book_v1'],
  JSON.stringify(storage['pj_last_book_v1']));
const booksShare = guestBooks.onShareAppMessage();
const booksTimeline = guestBooks.onShareTimeline();
check('books share carries visitor mode',
  booksShare.path.indexOf('from=share') >= 0 && booksTimeline.query.indexOf('from=share') >= 0,
  JSON.stringify({ path: booksShare.path, query: booksTimeline.query }));

const guestCalendar = instantiate(calendarConfig);
guestCalendar.onLoad({ from: 'share' });
guestCalendar.onShow();
check('guest calendar page does not seed local storage',
  storage[store.KEY] === undefined && guestCalendar.data.guest === true &&
    guestCalendar.data.hasData === false && guestCalendar.data.years.length === 0,
  JSON.stringify({ stored: storage[store.KEY], guest: guestCalendar.data.guest, years: guestCalendar.data.years }));
const calendarShare = guestCalendar.onShareAppMessage();
const calendarTimeline = guestCalendar.onShareTimeline();
check('calendar share carries visitor mode',
  calendarShare.path.indexOf('from=share') >= 0 && calendarTimeline.query.indexOf('from=share') >= 0,
  JSON.stringify({ path: calendarShare.path, query: calendarTimeline.query }));
const modalsBeforeGuestDay = modals.length;
guestCalendar.openDay({ currentTarget: { dataset: { date: '2025-08-12' } } });
check('guest calendar empty day does not offer adding from shared view',
  modals.length === modalsBeforeGuestDay && toasts[toasts.length - 1] &&
    toasts[toasts.length - 1].title === '这一天还没有旅程',
  JSON.stringify(toasts[toasts.length - 1]));

const guestInsights = instantiate(insightsConfig);
guestInsights.onLoad({ from: 'share' });
guestInsights.onShow();
check('guest insights page does not seed local storage',
  storage[store.KEY] === undefined && guestInsights.data.guest === true && guestInsights.data.hasData === false,
  JSON.stringify({ stored: storage[store.KEY], guest: guestInsights.data.guest, hasData: guestInsights.data.hasData }));
const insightsShare = guestInsights.onShareAppMessage();
const insightsTimeline = guestInsights.onShareTimeline();
check('insights share carries visitor mode',
  insightsShare.path.indexOf('from=share') >= 0 && insightsTimeline.query.indexOf('from=share') >= 0,
  JSON.stringify({ path: insightsShare.path, query: insightsTimeline.query }));
const beforeInsightsNav = navUrls.length;
guestInsights.openJourneys();
guestInsights.openCalendar();
check('guest insights opens journeys and calendar in visitor mode',
  navUrls.length === beforeInsightsNav + 2 &&
    navUrls[navUrls.length - 2].indexOf('from=share') >= 0 &&
    navUrls[navUrls.length - 1].indexOf('from=share') >= 0,
  JSON.stringify(navUrls.slice(beforeInsightsNav)));

const guestJourneys = instantiate(journeysConfig);
guestJourneys.onLoad({ from: 'share' });
guestJourneys.onShow();
check('guest journeys page does not seed local storage',
  storage[store.KEY] === undefined && guestJourneys.data.guest === true &&
    guestJourneys.data.readOnly === true && guestJourneys.data.groups.length === 0,
  JSON.stringify({ stored: storage[store.KEY], guest: guestJourneys.data.guest, groups: guestJourneys.data.groups.length }));
const journeysShare = guestJourneys.onShareAppMessage();
const journeysTimeline = guestJourneys.onShareTimeline();
check('journeys share carries visitor mode',
  journeysShare.path.indexOf('from=share') >= 0 && journeysTimeline.query.indexOf('from=share') >= 0,
  JSON.stringify({ path: journeysShare.path, query: journeysTimeline.query }));

// 访客设备已有自己的旅程时，分享页只读展示本机数据，并把访客身份传到下一级页面
const guestOwnVisit = { id: 'own-1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/a.jpg'], videos: [], photoThumbs: {}, createdAt: 1 };
storage[store.KEY] = [guestOwnVisit];
const ownBooks = instantiate(booksConfig);
ownBooks.onLoad({ from: 'share' });
ownBooks.onShow();
check('guest books page reads visits already on device',
  ownBooks.data.books.length === 1 && ownBooks.data.guest === false,
  JSON.stringify({ books: ownBooks.data.books.length, guest: ownBooks.data.guest }));
const beforeBookNav = navUrls.length;
ownBooks.openBook({ currentTarget: { dataset: { index: 0 } } });
check('guest books page opens flipbook in visitor mode',
  navUrls.length === beforeBookNav + 1 && navUrls[navUrls.length - 1].indexOf('from=share') >= 0,
  navUrls[navUrls.length - 1]);

const ownCalendar = instantiate(calendarConfig);
ownCalendar.onLoad({ from: 'share' });
ownCalendar.onShow();
check('guest calendar page reads visits already on device',
  ownCalendar.data.hasData === true && ownCalendar.data.guest === false && ownCalendar.data.activeYear === 2025,
  JSON.stringify({ hasData: ownCalendar.data.hasData, guest: ownCalendar.data.guest, year: ownCalendar.data.activeYear }));
const beforeCalendarNav = navUrls.length;
ownCalendar.openMonthPoster({ currentTarget: { dataset: { month: 8 } } });
ownCalendar.openMonthBook({ currentTarget: { dataset: { month: 8 } } });
ownCalendar.openDay({ currentTarget: { dataset: { date: '2025-08-12' } } });
check('guest calendar opens poster, flipbook and city in visitor mode',
  navUrls.length === beforeCalendarNav + 3 &&
    navUrls[navUrls.length - 3].indexOf('month=2025-08') >= 0 && navUrls[navUrls.length - 3].indexOf('from=share') >= 0 &&
    navUrls[navUrls.length - 2].indexOf('mode=month') >= 0 && navUrls[navUrls.length - 2].indexOf('from=share') >= 0 &&
    navUrls[navUrls.length - 1].indexOf('/packageCity/pages/city/index') >= 0 && navUrls[navUrls.length - 1].indexOf('from=share') >= 0,
  JSON.stringify(navUrls.slice(beforeCalendarNav)));
const beforeCalendarYearNav = navUrls.length;
ownCalendar.openYearBook();
ownCalendar.openYearPoster();
check('guest calendar opens year book and poster in visitor mode',
  navUrls.length === beforeCalendarYearNav + 2 &&
    navUrls[navUrls.length - 2] === '/pages/flipbook/index?mode=year&year=2025&from=share' &&
    navUrls[navUrls.length - 1] === '/pages/poster/index?year=2025&from=share',
  JSON.stringify(navUrls.slice(beforeCalendarYearNav)));
const plainCalendar = instantiate(calendarConfig);
plainCalendar.onLoad({});
plainCalendar.onShow();
const beforePlainCalNav = navUrls.length;
plainCalendar.openYearBook();
plainCalendar.openYearPoster();
check('calendar year links work without visitor mode',
  navUrls.length === beforePlainCalNav + 2 &&
    navUrls[navUrls.length - 2] === '/pages/flipbook/index?mode=year&year=2025' &&
    navUrls[navUrls.length - 1] === '/pages/poster/index?year=2025',
  JSON.stringify(navUrls.slice(beforePlainCalNav)));

const ownInsights = instantiate(insightsConfig);
ownInsights.onLoad({ from: 'share' });
ownInsights.onShow();
const beforeOwnInsightsNav = navUrls.length;
ownInsights.openYearBook({ currentTarget: { dataset: { year: 2025 } } });
check('guest insights opens year flipbook in visitor mode',
  ownInsights.data.hasData === true && ownInsights.data.guest === false &&
    navUrls.length === beforeOwnInsightsNav + 1 &&
    navUrls[navUrls.length - 1].indexOf('mode=year&year=2025') >= 0 &&
    navUrls[navUrls.length - 1].indexOf('from=share') >= 0,
  JSON.stringify({ hasData: ownInsights.data.hasData, url: navUrls[navUrls.length - 1] }));
const beforeInsightsPosterNav = navUrls.length;
ownInsights.openYearPoster({ currentTarget: { dataset: { year: 2025 } } });
check('guest insights opens year poster in visitor mode',
  navUrls.length === beforeInsightsPosterNav + 1 &&
    navUrls[navUrls.length - 1] === '/pages/poster/index?year=2025&from=share',
  JSON.stringify(navUrls.slice(beforeInsightsPosterNav)));
// 没有媒体或年份不合法的年度行不跳海报，避免打开空白年度海报
ownInsights.openYearPoster({ currentTarget: { dataset: { year: 2024 } } });
ownInsights.openYearPoster({ currentTarget: { dataset: { year: 'abcd' } } });
ownInsights.openYearPoster({ currentTarget: { dataset: { year: 2025.5 } } });
check('insights year poster ignores years without media or invalid years',
  navUrls.length === beforeInsightsPosterNav + 1,
  JSON.stringify(navUrls.slice(beforeInsightsPosterNav)));
const plainInsights = instantiate(insightsConfig);
plainInsights.onLoad({});
plainInsights.onShow();
const beforePlainInsightsPosterNav = navUrls.length;
plainInsights.openYearPoster({ currentTarget: { dataset: { year: 2025 } } });
check('insights year poster works without visitor mode',
  navUrls.length === beforePlainInsightsPosterNav + 1 &&
    navUrls[navUrls.length - 1] === '/pages/poster/index?year=2025',
  JSON.stringify(navUrls.slice(beforePlainInsightsPosterNav)));
check('domestic-only insights keeps province title and zero foreign countries',
  ownInsights.data.stats.provinces === 1 && ownInsights.data.stats.foreignCountries === 0 &&
    ownInsights.data.topCountriesTitle === '去得最多的省份',
  JSON.stringify({ p: ownInsights.data.stats.provinces, f: ownInsights.data.stats.foreignCountries, title: ownInsights.data.topCountriesTitle }));

const ownJourneys = instantiate(journeysConfig);
ownJourneys.onLoad({ from: 'share' });
ownJourneys.onShow();
const beforeOwnJourneysNav = navUrls.length;
ownJourneys.openVisit({ currentTarget: { dataset: {
  country: '156', place: '杭州', countryZh: '中国', provinceCode: '02', prefecture: '杭州', lon: 120.1551, lat: 30.2741 } } });
check('guest journeys opens city page in visitor mode',
  ownJourneys.data.readOnly === true && ownJourneys.data.guest === false &&
    navUrls.length === beforeOwnJourneysNav + 1 && navUrls[navUrls.length - 1].indexOf('from=share') >= 0,
  navUrls[navUrls.length - 1]);
const toastsBeforeEdit = toasts.length;
ownJourneys.editTrip({ currentTarget: { dataset: { id: 'own-1' } } });
check('guest journeys refuses edit',
  navUrls.length === beforeOwnJourneysNav + 1 && toasts.length === toastsBeforeEdit + 1 &&
    toasts[toasts.length - 1].title.indexOf('只读') >= 0,
  JSON.stringify(toasts[toasts.length - 1]));

// —— 旅行统计榜单跳转：省份 → 省份页、城市 → 城市相册、境外国家 → 按国家名搜索旅程列表；访客透传 from=share ——
storage[store.KEY] = [
  { id: 'rk-1', countryId: '156', countryZh: '中国', place: '杭州市', provinceCode: '02', date: '2025-08-12', photos: ['local://photos/a.jpg'], videos: [], createdAt: 3 },
  { id: 'rk-2', countryId: '392', countryZh: '日本', place: '东京', date: '2025-08-15', photos: ['local://photos/b.jpg'], videos: [], createdAt: 2 },
  { id: 'rk-3', countryId: '392', countryZh: '日本', place: '京都', date: '2025-08-16', photos: [], videos: [], createdAt: 1 }
];
const rankInsights = instantiate(insightsConfig);
rankInsights.onLoad({});
rankInsights.onShow();
const rankCountry = (rankInsights.data.stats.topCountries || []).find((c) => c.name === '浙江');
const rankCity = (rankInsights.data.stats.topCities || []).find((c) => c.name === '东京');
const rankPref = (rankInsights.data.stats.topCities || []).find((c) => c.name === '杭州');
check('insights rankings carry navigation fields',
  !!rankCountry && rankCountry.kind === 'province' && rankCountry.code === '02' &&
    !!rankPref && rankPref.kind === 'city' && rankPref.provinceCode === '02' && rankPref.countryId === '156' &&
    !!rankCity && rankCity.kind === 'city' && rankCity.countryId === '392' &&
    (rankInsights.data.stats.topCountries || []).find((c) => c.name === '日本').kind === 'country',
  JSON.stringify({ country: rankCountry, pref: rankPref, city: rankCity }));
check('mixed insights splits province and foreign counts and widens ranking title',
  rankInsights.data.stats.provinces === 1 && rankInsights.data.stats.foreignCountries === 1 &&
    rankInsights.data.stats.countries === 2 &&
    rankInsights.data.stats.years[0].provinceCount === 1 && rankInsights.data.stats.years[0].foreignCount === 1 &&
    rankInsights.data.topCountriesTitle === '去得最多的省份 / 国家',
  JSON.stringify({ p: rankInsights.data.stats.provinces, f: rankInsights.data.stats.foreignCountries, title: rankInsights.data.topCountriesTitle }));
const beforeRankNav = navUrls.length;
rankInsights.openRank({ currentTarget: { dataset: { kind: 'province', code: '02' } } });
rankInsights.openRank({ currentTarget: { dataset: { kind: 'province', code: '' } } });
rankInsights.openRank({ currentTarget: { dataset: { kind: 'city', country: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州', lon: '120.204', lat: '30.248' } } });
rankInsights.openRank({ currentTarget: { dataset: { kind: 'city', country: '392', countryZh: '日本', place: '东京', provinceCode: '', prefecture: '', lon: '', lat: '' } } });
rankInsights.openRank({ currentTarget: { dataset: { kind: 'city', country: '156', countryZh: '中国', place: '北京', provinceCode: '22', prefecture: '北京', lon: 'abc', lat: 'NaN' } } });
rankInsights.openRank({ currentTarget: { dataset: { kind: 'country', code: '392', name: '日本' } } });
rankInsights.openRank({ currentTarget: { dataset: { kind: 'country', name: '未知国家' } } });
rankInsights.openRank({ currentTarget: { dataset: {} } });
const rankUrls = navUrls.slice(beforeRankNav);
check('insights rank click opens province page and city album with valid coords only',
  rankUrls.length === 6 &&
    rankUrls[0] === '/pages/province/index?code=02' &&
    rankUrls[1].indexOf('/packageCity/pages/city/index?countryId=156&place=%E6%9D%AD%E5%B7%9E&countryZh=%E4%B8%AD%E5%9B%BD&provinceCode=02&prefecture=%E6%9D%AD%E5%B7%9E&lon=120.204&lat=30.248') === 0 &&
    rankUrls[2].indexOf('/packageCity/pages/city/index?countryId=392&place=%E4%B8%9C%E4%BA%AC&countryZh=%E6%97%A5%E6%9C%AC&provinceCode=&prefecture=') === 0 &&
    rankUrls[2].indexOf('lon=') < 0 && rankUrls[2].indexOf('lat=') < 0 &&
    rankUrls[3].indexOf('/packageCity/pages/city/index?countryId=156') === 0 &&
    rankUrls[3].indexOf('lon=') < 0 && rankUrls[3].indexOf('lat=') < 0,
  JSON.stringify(rankUrls));
check('insights foreign country click searches journeys and unknown country opens unfiltered list',
  rankUrls[4] === '/pages/journeys/index?q=%E6%97%A5%E6%9C%AC' && rankUrls[5] === '/pages/journeys/index',
  JSON.stringify(rankUrls.slice(4)));
// 台湾城市榜单行带 158 / 中国台湾省（与省份页口径一致），点进城市页不再显示成「台北 · 中国」
const twRankPrevStorage = JSON.parse(JSON.stringify(storage[store.KEY]));
storage[store.KEY] = [
  { id: 'rk-tw', countryId: '158', countryZh: '中国台湾省', place: '台北', date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const twRankInsights = instantiate(insightsConfig);
twRankInsights.onLoad({});
twRankInsights.onShow();
const twCityRow = (twRankInsights.data.stats.topCities || []).find((c) => c.name === '台北');
const beforeTwRankNav = navUrls.length;
if (twCityRow) {
  twRankInsights.openRank({ currentTarget: { dataset: {
    kind: twCityRow.kind, country: twCityRow.countryId, countryZh: twCityRow.countryZh,
    place: twCityRow.place, provinceCode: twCityRow.provinceCode, prefecture: twCityRow.prefecture,
    lon: twCityRow.lon, lat: twCityRow.lat
  } } });
}
const twRankUrl = navUrls[beforeTwRankNav] || '';
check('Taiwan city ranking row opens city page with Taiwan country id/name',
  !!twCityRow && twCityRow.countryId === '158' && twCityRow.countryZh === '中国台湾省' &&
    twCityRow.provinceCode === 'TW' &&
    twRankUrl.indexOf('/packageCity/pages/city/index?countryId=158&place=%E5%8F%B0%E5%8C%97') === 0 &&
    twRankUrl.indexOf('&countryZh=%E4%B8%AD%E5%9B%BD%E5%8F%B0%E6%B9%BE%E7%9C%81') >= 0 &&
    twRankUrl.indexOf('&provinceCode=TW') >= 0,
  JSON.stringify({ row: twCityRow, url: twRankUrl }));
storage[store.KEY] = twRankPrevStorage;
const ownRankInsights = instantiate(insightsConfig);
ownRankInsights.onLoad({ from: 'share' });
ownRankInsights.onShow();
const beforeOwnRankNav = navUrls.length;
ownRankInsights.openRank({ currentTarget: { dataset: { kind: 'province', code: '02' } } });
ownRankInsights.openRank({ currentTarget: { dataset: { kind: 'city', country: '392', countryZh: '日本', place: '东京', provinceCode: '', prefecture: '' } } });
ownRankInsights.openRank({ currentTarget: { dataset: { kind: 'country', name: '日本' } } });
ownRankInsights.openRank({ currentTarget: { dataset: { kind: 'country', name: '未知国家' } } });
const ownRankUrls = navUrls.slice(beforeOwnRankNav);
check('guest insights rank clicks keep visitor mode',
  ownRankUrls.length === 4 &&
    ownRankUrls[0].indexOf('/pages/province/index?code=02&from=share') === 0 &&
    ownRankUrls[1].indexOf('/packageCity/pages/city/index') === 0 && ownRankUrls[1].indexOf('from=share') >= 0 &&
    ownRankUrls[2] === '/pages/journeys/index?q=%E6%97%A5%E6%9C%AC&from=share' &&
    ownRankUrls[3] === '/pages/journeys/index?from=share',
  JSON.stringify(ownRankUrls));

// —— 只去境外时统计页不再显示「点亮 N 个省份」：省份数为 0，国家单独计数，榜单标题带「国家」 ——
const rankStorage = storage[store.KEY];
storage[store.KEY] = [
  { id: 'fk-1', countryId: '392', countryZh: '日本', place: '京都', date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const foreignInsights = instantiate(insightsConfig);
foreignInsights.onLoad({});
foreignInsights.onShow();
check('foreign-only insights reports zero provinces and country ranking title',
  foreignInsights.data.stats.provinces === 0 && foreignInsights.data.stats.foreignCountries === 1 &&
    foreignInsights.data.stats.years[0].provinceCount === 0 && foreignInsights.data.stats.years[0].foreignCount === 1 &&
    foreignInsights.data.topCountriesTitle === '去得最多的省份 / 国家',
  JSON.stringify({ p: foreignInsights.data.stats.provinces, f: foreignInsights.data.stats.foreignCountries, title: foreignInsights.data.topCountriesTitle }));
storage[store.KEY] = rankStorage;

// —— 旅程列表 ?q= 关键词预填（统计榜单等入口跳转）：第一次加载过滤，清零后返回不再被填回，非法编码回退原始串 ——
const qJourneys = instantiate(journeysConfig);
qJourneys.onLoad({ q: encodeURIComponent('日本') });
qJourneys.onShow();
const qItems = qJourneys.data.groups.reduce((acc, g) => acc.concat(g.items), []);
check('journeys ?q= prefills query and filters list',
  qJourneys.data.query === '日本' && qJourneys.data.total === 2 && qItems.length === 2 &&
    qItems.map((item) => item.id).sort().join(',') === 'rk-2,rk-3',
  JSON.stringify({ query: qJourneys.data.query, total: qJourneys.data.total, ids: qItems.map((item) => item.id) }));
qJourneys.clearQuery();
qJourneys.onShow();
check('journeys ?q= prefill applied only once',
  qJourneys.data.query === '' && qJourneys.data.total === 3,
  JSON.stringify({ query: qJourneys.data.query, total: qJourneys.data.total }));
const blankQJourneys = instantiate(journeysConfig);
blankQJourneys.onLoad({ q: '%20%20' });
blankQJourneys.onShow();
check('journeys blank ?q= is ignored', blankQJourneys.data.query === '' && blankQJourneys.data.total === 3,
  JSON.stringify({ query: blankQJourneys.data.query, total: blankQJourneys.data.total }));
const badQJourneys = instantiate(journeysConfig);
badQJourneys.onLoad({ q: '%E0%A4%A' });
badQJourneys.onShow();
check('journeys invalid ?q= encoding falls back to raw text',
  badQJourneys.data.query === '%E0%A4%A' && badQJourneys.data.total === 0 && badQJourneys.data.loaded === true,
  JSON.stringify({ query: badQJourneys.data.query, total: badQJourneys.data.total }));

// —— 访客在分享进入的页面里记录了自己的旅程后，各分享页都退出访客视图（不只首页） ——
const guestOwnTrip = {
  id: 'visit-guest-joined-page', countryId: '156', countryZh: '中国', place: '南京',
  provinceCode: '32', prefecture: '南京', date: '2025-09-01', note: '',
  photos: ['local://photos/guest-nanjing.jpg'], videos: [], createdAt: 1
};
delete storage[store.KEY];
const joinedPassport = instantiate(passportConfig);
joinedPassport.onLoad({ from: 'share' });
joinedPassport.onShow();
joinedPassport.onShow();
check('guest passport stays in visitor mode before own journey',
  joinedPassport.fromShare === true && joinedPassport.data.guest === true && storage[store.KEY] === undefined,
  JSON.stringify({ fromShare: joinedPassport.fromShare, guest: joinedPassport.data.guest, stored: storage[store.KEY] }));
store.add(guestOwnTrip);
joinedPassport.onShow();
check('guest passport leaves visitor mode after recording own journey',
  joinedPassport.fromShare === false && joinedPassport.data.guest === false &&
    joinedPassport.data.stats.countries === 11,
  JSON.stringify({ fromShare: joinedPassport.fromShare, guest: joinedPassport.data.guest, stats: joinedPassport.data.stats }));

delete storage[store.KEY];
const joinedCalendar = instantiate(calendarConfig);
joinedCalendar.onLoad({ from: 'share' });
joinedCalendar.onShow();
joinedCalendar.onShow();
check('guest calendar stays in visitor mode before own journey',
  joinedCalendar.fromShare === true && joinedCalendar.data.guest === true && storage[store.KEY] === undefined,
  JSON.stringify({ fromShare: joinedCalendar.fromShare, guest: joinedCalendar.data.guest }));
store.add(guestOwnTrip);
joinedCalendar.onShow();
const modalsBeforeJoinedDay = modals.length;
const navBeforeJoinedDay = navUrls.length;
joinedCalendar.openDay({ currentTarget: { dataset: { date: '2025-01-02' } } });
check('guest calendar leaves visitor mode after recording own journey',
  joinedCalendar.fromShare === false && joinedCalendar.data.guest === false &&
    joinedCalendar.data.hasData === true && joinedCalendar.data.activeYear === 2025 &&
    joinedCalendar.data.calendar.journeys === 2 &&
    modals.length === modalsBeforeJoinedDay + 1 &&
    navUrls.length === navBeforeJoinedDay + 1 &&
    navUrls[navUrls.length - 1].indexOf('/pages/add/index?date=2025-01-02') === 0,
  JSON.stringify({
    fromShare: joinedCalendar.fromShare, guest: joinedCalendar.data.guest,
    hasData: joinedCalendar.data.hasData, journeys: joinedCalendar.data.calendar && joinedCalendar.data.calendar.journeys,
    nav: navUrls[navUrls.length - 1]
  }));

delete storage[store.KEY];
const joinedJourneys = instantiate(journeysConfig);
joinedJourneys.onLoad({ from: 'share' });
joinedJourneys.onShow();
joinedJourneys.onShow();
check('guest journeys stays read-only before own journey',
  joinedJourneys.fromShare === true && joinedJourneys.data.readOnly === true &&
    joinedJourneys.data.guest === true && storage[store.KEY] === undefined,
  JSON.stringify({ fromShare: joinedJourneys.fromShare, readOnly: joinedJourneys.data.readOnly, guest: joinedJourneys.data.guest }));
store.add(guestOwnTrip);
joinedJourneys.onShow();
const navBeforeJoinedEdit = navUrls.length;
const toastsBeforeJoinedEdit = toasts.length;
joinedJourneys.editTrip({ currentTarget: { dataset: { id: guestOwnTrip.id } } });
check('guest journeys leaves visitor mode after recording own journey',
  joinedJourneys.fromShare === false && joinedJourneys.data.readOnly === false &&
    joinedJourneys.data.guest === false && joinedJourneys.data.total === 11 &&
    navUrls.length === navBeforeJoinedEdit + 1 && toasts.length === toastsBeforeJoinedEdit &&
    navUrls[navUrls.length - 1].indexOf('/pages/edit/index?visitId=' + guestOwnTrip.id) === 0,
  JSON.stringify({
    fromShare: joinedJourneys.fromShare, readOnly: joinedJourneys.data.readOnly,
    total: joinedJourneys.data.total, nav: navUrls[navUrls.length - 1]
  }));

delete storage[store.KEY];
const joinedFlip = instantiate(flipbookConfig);
joinedFlip.onLoad({ mode: 'year', year: '2025', from: 'share' });
joinedFlip.onShow();
check('guest flipbook stays in visitor mode before own journey',
  joinedFlip.fromShare === true && joinedFlip.data.fromShare === true &&
    joinedFlip.data.pages.length === 0 && storage[store.KEY] === undefined,
  JSON.stringify({ fromShare: joinedFlip.fromShare, dataShare: joinedFlip.data.fromShare, pages: joinedFlip.data.pages.length }));
store.add(guestOwnTrip);
joinedFlip.onShow();
check('guest flipbook leaves visitor mode after recording own journey',
  joinedFlip.fromShare === false && joinedFlip.data.fromShare === false &&
    joinedFlip.data.pages.length === 6 && joinedFlip.data.totalPhotos === 4,
  JSON.stringify({
    fromShare: joinedFlip.fromShare, dataShare: joinedFlip.data.fromShare,
    pages: joinedFlip.data.pages.length, photos: joinedFlip.data.totalPhotos
  }));

delete storage[store.KEY];
const joinedProvince = instantiate(provinceConfig);
joinedProvince.onLoad({ code: '32', from: 'share' });
joinedProvince.onShow();
joinedProvince.onShow();
check('guest province stays in visitor mode before own journey',
  joinedProvince.fromShare === true && joinedProvince.data.visitedCityCount === 0 && storage[store.KEY] === undefined,
  JSON.stringify({ fromShare: joinedProvince.fromShare, visited: joinedProvince.data.visitedCityCount }));
store.add(guestOwnTrip);
joinedProvince.onShow();
check('guest province leaves visitor mode after recording own journey',
  joinedProvince.fromShare === false && joinedProvince.data.visitedCityCount === 1,
  JSON.stringify({ fromShare: joinedProvince.fromShare, visited: joinedProvince.data.visitedCityCount }));

delete storage[store.KEY];
const joinedCity = instantiate(cityConfig);
joinedCity.onLoad({ countryId: '156', place: '南京', countryZh: '中国', provinceCode: '32', from: 'share' });
joinedCity.onShow();
joinedCity.onShow();
check('guest city stays in visitor mode before own journey',
  joinedCity.fromShare === true && joinedCity.data.guest === true &&
    joinedCity.data.visits.length === 0 && storage[store.KEY] === undefined,
  JSON.stringify({ fromShare: joinedCity.fromShare, guest: joinedCity.data.guest, visits: joinedCity.data.visits.length }));
store.add(guestOwnTrip);
joinedCity.onShow();
check('guest city leaves visitor mode after recording own journey',
  joinedCity.fromShare === false && joinedCity.data.guest === false && joinedCity.data.visits.length === 1,
  JSON.stringify({ fromShare: joinedCity.fromShare, guest: joinedCity.data.guest, visits: joinedCity.data.visits.length }));

delete storage[store.KEY];
const joinedInsights = instantiate(insightsConfig);
joinedInsights.onLoad({ from: 'share' });
joinedInsights.onShow();
joinedInsights.onShow();
check('guest insights stays in visitor mode before own journey',
  joinedInsights.fromShare === true && joinedInsights.data.guest === true && storage[store.KEY] === undefined,
  JSON.stringify({ fromShare: joinedInsights.fromShare, guest: joinedInsights.data.guest }));
store.add(guestOwnTrip);
joinedInsights.onShow();
check('guest insights leaves visitor mode after recording own journey',
  joinedInsights.fromShare === false && joinedInsights.data.guest === false && joinedInsights.data.hasData === true,
  JSON.stringify({ fromShare: joinedInsights.fromShare, guest: joinedInsights.data.guest, hasData: joinedInsights.data.hasData }));

delete storage[store.KEY];
const joinedBooks = instantiate(booksConfig);
joinedBooks.onLoad({ from: 'share' });
joinedBooks.onShow();
joinedBooks.onShow();
check('guest books stays in visitor mode before own journey',
  joinedBooks.fromShare === true && joinedBooks.data.guest === true && storage[store.KEY] === undefined,
  JSON.stringify({ fromShare: joinedBooks.fromShare, guest: joinedBooks.data.guest }));
store.add(guestOwnTrip);
joinedBooks.onShow();
check('guest books leaves visitor mode after recording own journey',
  joinedBooks.fromShare === false && joinedBooks.data.guest === false && joinedBooks.data.books.length === 11,
  JSON.stringify({ fromShare: joinedBooks.fromShare, guest: joinedBooks.data.guest, books: joinedBooks.data.books.length }));
delete storage[store.KEY];

// 正常进入（非分享）仍会播种示例并展示示例数据
delete storage[store.KEY];
const normalJourneys = instantiate(journeysConfig);
normalJourneys.onLoad({});
normalJourneys.onShow();
check('normal journeys page still seeds demo visits',
  Array.isArray(storage[store.KEY]) && storage[store.KEY].length === 10 &&
    normalJourneys.data.readOnly === false && normalJourneys.data.guest === false,
  JSON.stringify({ stored: Array.isArray(storage[store.KEY]) ? storage[store.KEY].length : storage[store.KEY],
    readOnly: normalJourneys.data.readOnly }));

// —— 保存防重复提交：无媒体的添加页第一次点击后立即完成，连点不能再写一条旅程 ——
storage[store.KEY] = [];
const quickAdd = instantiate(addConfig);
quickAdd.onLoad({});
quickAdd.setData({ place: '测试城' });
quickAdd.save();
quickAdd.save();
check('add page ignores double submit',
  Array.isArray(storage[store.KEY]) && storage[store.KEY].length === 1 && storage[store.KEY][0].place === '测试城',
  JSON.stringify((storage[store.KEY] || []).map((v) => v.id)));

// —— 补充旅程：原日期异常时，用户没改日期就保存不能把原值静默改成今天 ——
storage[store.KEY] = [
  { id: 'bad-append', countryId: '156', countryZh: '中国', place: '西安', date: 'abcd', photos: [], videos: [], createdAt: 1 }
];
const badDateSave = instantiate(addConfig);
badDateSave.onLoad({ visitId: 'bad-append' });
badDateSave.save();
const badDateStored = (storage[store.KEY] || []).find((v) => v.id === 'bad-append');
check('append save keeps malformed stored date unless user edits it',
  badDateStored && badDateStored.date === 'abcd',
  badDateStored && badDateStored.date);
const fixedDateSave = instantiate(addConfig);
fixedDateSave.onLoad({ visitId: 'bad-append' });
fixedDateSave.onDate({ detail: { value: '2025-05-01' } });
fixedDateSave.save();
const fixedDateStored = (storage[store.KEY] || []).find((v) => v.id === 'bad-append');
check('append save writes date once user picks one',
  fixedDateStored && fixedDateStored.date === '2025-05-01',
  fixedDateStored && fixedDateStored.date);

// —— 编辑页连点保存只提交一次，避免多个返回定时器多退一层 ——
storage[store.KEY] = [
  { id: 'edit-double', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const doubleEdit = instantiate(editConfig);
doubleEdit.onLoad({ visitId: 'edit-double' });
doubleEdit.setData({ place: '苏州' });
const savedToastsBefore = toasts.filter((t) => t.title === '已保存').length;
doubleEdit.save();
doubleEdit.save();
const savedToastsAfter = toasts.filter((t) => t.title === '已保存').length;
check('edit page ignores double save',
  savedToastsAfter - savedToastsBefore === 1 && storage[store.KEY][0].place === '苏州',
  JSON.stringify({ delta: savedToastsAfter - savedToastsBefore, place: storage[store.KEY][0].place }));

// —— 编辑页：异常日期不被静默清空，保存后的返回定时器随页面卸载清理 ——
[quickAdd, badDateSave, fixedDateSave, doubleEdit].forEach((p) => p.onUnload && p.onUnload());
const backBefore = backNavs.length;
storage[store.KEY] = [
  { id: 'edit-bad-date', countryId: '156', countryZh: '中国', place: '西安', date: 'abcd', note: '', photos: [], videos: [], createdAt: 1 }
];
const badDateEdit = instantiate(editConfig);
badDateEdit.onLoad({ visitId: 'edit-bad-date' });
badDateEdit.setData({ note: '补充备注' });
badDateEdit.save();
const badDateEditStored = (storage[store.KEY] || []).find((v) => v.id === 'edit-bad-date');
check('edit save keeps malformed stored date unless user edits it',
  badDateEditStored && badDateEditStored.date === 'abcd' && badDateEditStored.note === '补充备注',
  JSON.stringify(badDateEditStored && { date: badDateEditStored.date, note: badDateEditStored.note }));
badDateEdit.onUnload();

const badDateFixed = instantiate(editConfig);
badDateFixed.onLoad({ visitId: 'edit-bad-date' });
badDateFixed.onDate({ detail: { value: '2025-05-01' } });
badDateFixed.save();
const badDateFixedStored = (storage[store.KEY] || []).find((v) => v.id === 'edit-bad-date');
check('edit save writes picked date after malformed stored date',
  badDateFixedStored && badDateFixedStored.date === '2025-05-01' && badDateFixedStored.note === '补充备注',
  JSON.stringify(badDateFixedStored && { date: badDateFixedStored.date, note: badDateFixedStored.note }));
badDateFixed.onUnload();

const missingEdit = instantiate(editConfig);
const toastsBeforeMissing = toasts.length;
missingEdit.onLoad({ visitId: 'no-such-visit' });
missingEdit.save();
check('edit page with missing visit does not prompt for place',
  toasts.length === toastsBeforeMissing + 1 && toasts[toasts.length - 1].title === '旅程不存在',
  JSON.stringify(toasts.slice(toastsBeforeMissing).map((t) => t.title)));
missingEdit.onUnload();

await new Promise((resolve) => setTimeout(resolve, 700));
check('unloaded edit page does not navigate back again',
  backNavs.length === backBefore,
  JSON.stringify(backNavs.length - backBefore));

const liveEdit = instantiate(editConfig);
liveEdit.onLoad({ visitId: 'edit-bad-date' });
liveEdit.save();
await new Promise((resolve) => setTimeout(resolve, 700));
check('edit save navigates back once while page stays open',
  backNavs.length === backBefore + 1,
  JSON.stringify(backNavs.length - backBefore));

// —— 编辑页：世界版遗留境外旅程改地点时保留原经纬度，不把坐标清成 null ——
storage[store.KEY] = [
  { id: 'edit-foreign', countryId: '392', countryZh: '日本', place: '京都', date: '2024-04-01', note: '', lon: 135.7681, lat: 35.0116, provinceCode: '', prefecture: '', photos: [], videos: [], createdAt: 1 }
];
const foreignEdit = instantiate(editConfig);
foreignEdit.onLoad({ visitId: 'edit-foreign' });
foreignEdit.setData({ place: '京都市' });
foreignEdit.save();
const foreignStored = (storage[store.KEY] || []).find((v) => v.id === 'edit-foreign');
check('edit foreign visit keeps coordinates when place changes',
  foreignStored && foreignStored.place === '京都市' && foreignStored.lon === 135.7681 && foreignStored.lat === 35.0116,
  JSON.stringify(foreignStored && { place: foreignStored.place, lon: foreignStored.lon, lat: foreignStored.lat }));
foreignEdit.onUnload();

// —— 编辑页取消防连点：快速双击只返回一次，不多退一层 ——
const cancelEdit = instantiate(editConfig);
cancelEdit.onLoad({ visitId: 'edit-foreign' });
const backsBeforeCancel = backNavs.length;
cancelEdit.cancel();
cancelEdit.cancel();
check('edit page cancel ignores double tap',
  backNavs.length === backsBeforeCancel + 1,
  JSON.stringify(backNavs.length - backsBeforeCancel));

// —— 编辑页：异常存储里数字 id 0 的旅程能打开也能保存（此前被 !visitId 静默拦截） ——
storage[store.KEY] = [
  { id: 0, countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', note: '', photos: [], videos: [], createdAt: 1 }
];
const zeroIdEdit = instantiate(editConfig);
zeroIdEdit.onLoad({ visitId: '0' });
zeroIdEdit.setData({ note: '零号旅程' });
zeroIdEdit.save();
const zeroStored = (storage[store.KEY] || []).find((v) => String(v.id) === '0');
check('edit page saves visit whose stored id is numeric 0',
  zeroStored && zeroStored.note === '零号旅程',
  JSON.stringify(zeroStored));
zeroIdEdit.onUnload();

// —— 编辑页：示例/旧旅程没有 provinceCode/prefecture 字段，改地点先按旧记录补齐上下文，不沿用旧城市坐标、不丢属地 ——
storage[store.KEY] = [
  { id: 'edit-seedlike', countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-12', note: '',
    lon: 116.4074, lat: 39.9042, photos: [], videos: [], createdAt: 1 },
  { id: 'edit-seedlike-district', countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-12', note: '',
    lon: 116.4074, lat: 39.9042, photos: [], videos: [], createdAt: 2 }
];
const seedLikeEdit = instantiate(editConfig);
seedLikeEdit.onLoad({ visitId: 'edit-seedlike' });
seedLikeEdit.setData({ place: '上海' });
seedLikeEdit.save();
const seedLikeStored = (storage[store.KEY] || []).find((v) => v.id === 'edit-seedlike');
check('edit visit without stored context drops stale coords when city changes',
  seedLikeStored && seedLikeStored.place === '上海' && seedLikeStored.provinceCode === '23' &&
    seedLikeStored.prefecture === '上海' && seedLikeStored.lon === null && seedLikeStored.lat === null,
  JSON.stringify(seedLikeStored && { code: seedLikeStored.provinceCode, pref: seedLikeStored.prefecture, lon: seedLikeStored.lon, lat: seedLikeStored.lat }));
seedLikeEdit.onUnload();
const seedLikeDistrict = instantiate(editConfig);
seedLikeDistrict.onLoad({ visitId: 'edit-seedlike-district' });
seedLikeDistrict.setData({ place: '朝阳区' });
seedLikeDistrict.save();
const seedLikeDistrictStored = (storage[store.KEY] || []).find((v) => v.id === 'edit-seedlike-district');
check('edit visit without stored context keeps Beijing for its district',
  seedLikeDistrictStored && seedLikeDistrictStored.place === '朝阳区' && seedLikeDistrictStored.provinceCode === '22' &&
    seedLikeDistrictStored.prefecture === '北京' && seedLikeDistrictStored.lon === 116.4074 && seedLikeDistrictStored.lat === 39.9042,
  JSON.stringify(seedLikeDistrictStored && { code: seedLikeDistrictStored.provinceCode, pref: seedLikeDistrictStored.prefecture, lon: seedLikeDistrictStored.lon }));
seedLikeDistrict.onUnload();

// —— 日期选择只接受 1900–2100 的合法日期（picker 默认范围更宽，超界日期会让全应用统计读不到年份） ——
const pickerEdit = instantiate(editConfig);
pickerEdit.onLoad({ visitId: 'edit-seedlike-district' });
pickerEdit.onDate({ detail: { value: '2101-01-01' } });
pickerEdit.onDate({ detail: { value: '1899-12-31' } });
pickerEdit.onDate({ detail: { value: '2025-02-30' } });
check('edit date picker ignores out-of-range or invalid dates',
  pickerEdit.data.date === '2025-08-12' && !pickerEdit.dateEdited,
  JSON.stringify({ date: pickerEdit.data.date, edited: pickerEdit.dateEdited }));
pickerEdit.onDate({ detail: { value: '2025-05-02' } });
check('edit date picker accepts valid dates',
  pickerEdit.data.date === '2025-05-02' && pickerEdit.dateEdited === true, pickerEdit.data.date);
pickerEdit.onUnload();
const pickerAdd = instantiate(addConfig);
pickerAdd.onLoad({});
const addDateBefore = pickerAdd.data.date;
pickerAdd.onDate({ detail: { value: '2101-01-01' } });
check('add date picker ignores out-of-range dates',
  pickerAdd.data.date === addDateBefore && !pickerAdd.dateEdited,
  JSON.stringify({ before: addDateBefore, after: pickerAdd.data.date }));
pickerAdd.onUnload();

// —— 补充旅程：地点锁定时沿用原归属与坐标，不把境外遗留旅程/未归类地点的经纬度清空 ——
storage[store.KEY] = [
  { id: 'append-foreign', countryId: '392', countryZh: '日本', place: '京都', date: '2024-04-01', note: '岚山', lon: 135.7681, lat: 35.0116, provinceCode: '', prefecture: '', photos: [], videos: [], createdAt: 1 },
  { id: 'append-unmapped', countryId: '156', countryZh: '中国', place: '老家', date: '2024-05-01', note: '', lon: 120.5, lat: 30.2, provinceCode: '', prefecture: '', photos: [], videos: [], createdAt: 2 }
];
const foreignAppend = instantiate(addConfig);
foreignAppend.onLoad({ visitId: 'append-foreign' });
foreignAppend.setData({ note: '补一句' });
foreignAppend.save();
const unmappedAppend = instantiate(addConfig);
unmappedAppend.onLoad({ visitId: 'append-unmapped' });
unmappedAppend.setData({ note: '补一句' });
unmappedAppend.save();
const foreignAppendStored = (storage[store.KEY] || []).find((v) => v.id === 'append-foreign');
const unmappedAppendStored = (storage[store.KEY] || []).find((v) => v.id === 'append-unmapped');
check('append mode keeps foreign legacy label, coordinates and empty province fields',
  foreignAppend.data.countryLabel === '日本' &&
    foreignAppendStored && foreignAppendStored.note === '补一句' &&
    foreignAppendStored.lon === 135.7681 && foreignAppendStored.lat === 35.0116 &&
    foreignAppendStored.provinceCode === '' && foreignAppendStored.prefecture === '',
  JSON.stringify({ label: foreignAppend.data.countryLabel, stored: foreignAppendStored }));
check('append mode keeps unclassified domestic visit coordinates',
  unmappedAppendStored && unmappedAppendStored.note === '补一句' &&
    unmappedAppendStored.lon === 120.5 && unmappedAppendStored.lat === 30.2,
  JSON.stringify(unmappedAppendStored));
foreignAppend.onUnload();
unmappedAppend.onUnload();

// —— 补充旅程地点未改：异常存储里的数值省码按 codeText 保留，不被清成空串导致省份归属丢失 ——
storage[store.KEY] = [
  { id: 'num-pc-append', countryId: '156', countryZh: '中国', place: '解放碑', date: '2024-07-01', note: '', lon: 106.583, lat: 29.563,
    provinceCode: 33, prefecture: '重庆', photos: [], videos: [], createdAt: 3 }
];
const numPcAppend = instantiate(addConfig);
numPcAppend.onLoad({ visitId: 'num-pc-append' });
numPcAppend.setData({ note: '补一句' });
numPcAppend.save();
const numPcStored = (storage[store.KEY] || []).find((v) => v.id === 'num-pc-append');
check('append mode keeps numeric provinceCode as string instead of dropping it',
  numPcAppend.data.placeLocked === true &&
    numPcStored && numPcStored.note === '补一句' &&
    numPcStored.provinceCode === '33' && numPcStored.prefecture === '重庆' &&
    numPcStored.lon === 106.583 && numPcStored.lat === 29.563,
  JSON.stringify(numPcStored));
numPcAppend.onUnload();

// —— 补充模式兜底异常存储：非数组 photos/videos 与数字/对象地点备注不再崩溃或把数组写成字符串 ——
storage[store.KEY] = [
  { id: 'odd-append', countryId: '156', countryZh: '中国', place: 123, date: '2024-06-01', note: { text: 'x' }, photos: 'local://photos/old.jpg', videos: {}, createdAt: 9 }
];
const oddAppend = instantiate(addConfig);
oddAppend.onLoad({ visitId: 'odd-append' });
check('append mode unlocks place input when stored place is unusable',
  oddAppend.data.appendMode === true && oddAppend.data.placeLocked === false &&
    oddAppend.data.place === '' && oddAppend.data.note === '' &&
    oddAppend.data.existingPhotoCount === 0 && oddAppend.data.existingVideoCount === 0,
  JSON.stringify({ placeLocked: oddAppend.data.placeLocked, place: oddAppend.data.place, note: oddAppend.data.note,
    photos: oddAppend.data.existingPhotoCount, videos: oddAppend.data.existingVideoCount }));
oddAppend.setData({ place: '杭州', note: '补写备注' });
oddAppend.save();
const oddStored = (storage[store.KEY] || []).find((v) => v.id === 'odd-append');
check('append mode saves cleaned place/note and arrays for abnormal media fields',
  oddStored && oddStored.place === '杭州' && oddStored.note === '补写备注' &&
    Array.isArray(oddStored.photos) && Array.isArray(oddStored.videos) &&
    oddStored.photos.length === 0 && oddStored.videos.length === 0,
  JSON.stringify(oddStored));
oddAppend.onUnload();
// 异常地点（数字）的旧旅程在补充模式下按「地点不可用」解锁输入框，保持空地点只补内容应能保存（与编辑页 originalBlank 同口径）
storage[store.KEY] = [
  { id: 'dirty-place-append', countryId: '156', countryZh: '中国', place: 123, date: '2024-06-01', note: '', photos: [], videos: [], createdAt: 9 }
];
const dirtyPlaceAppend = instantiate(addConfig);
dirtyPlaceAppend.onLoad({ visitId: 'dirty-place-append' });
dirtyPlaceAppend.setData({ note: '补写一句' });
const toastsBeforeDirtyPlace = toasts.length;
dirtyPlaceAppend.save();
const dirtyPlaceToasts = toasts.slice(toastsBeforeDirtyPlace);
const dirtyPlaceStored = (storage[store.KEY] || []).find((v) => v.id === 'dirty-place-append');
check('append mode allows keeping empty place for non-string stored place',
  dirtyPlaceToasts.every((t) => t.title !== '填一下城市或地点') &&
    dirtyPlaceToasts.some((t) => t.title === '补充成功') &&
    dirtyPlaceStored && dirtyPlaceStored.place === '' && dirtyPlaceStored.note === '补写一句',
  JSON.stringify({ toasts: dirtyPlaceToasts, stored: dirtyPlaceStored }));
dirtyPlaceAppend.onUnload();
// 补充境外旧旅程：国家名去掉首尾空白，缺中文名时按英文名 → 未知国家回退，不能显示成本页默认的「中国」
storage[store.KEY] = [
  { id: 'app-foreign-blank-zh', countryId: '392', countryZh: '   ', countryEn: 'Japan', place: '京都', date: '2024-04-01', note: '', photos: [], videos: [], createdAt: 1 },
  { id: 'app-foreign-pad-zh', countryId: '392', countryZh: ' 日本 ', place: '东京', date: '2024-04-02', note: '', photos: [], videos: [], createdAt: 2 },
  { id: 'app-foreign-unknown', countryId: '392', countryZh: {}, place: '某地', date: '2024-04-03', note: '', photos: [], videos: [], createdAt: 3 },
  { id: 'app-domestic-blank-zh', countryId: '156', countryZh: '   ', place: '杭州', date: '2024-04-04', note: '', photos: [], videos: [], createdAt: 4 }
];
const appForeignBlank = instantiate(addConfig);
appForeignBlank.onLoad({ visitId: 'app-foreign-blank-zh' });
const appForeignPad = instantiate(addConfig);
appForeignPad.onLoad({ visitId: 'app-foreign-pad-zh' });
const appForeignUnknown = instantiate(addConfig);
appForeignUnknown.onLoad({ visitId: 'app-foreign-unknown' });
const appDomesticBlank = instantiate(addConfig);
appDomesticBlank.onLoad({ visitId: 'app-domestic-blank-zh' });
check('append mode shows trimmed/fallback country label for legacy foreign visits',
  appForeignBlank.data.countryLabel === 'Japan' && appForeignPad.data.countryLabel === '日本' &&
    appForeignUnknown.data.countryLabel === '未知国家' && appDomesticBlank.data.countryLabel === '中国',
  JSON.stringify([appForeignBlank.data.countryLabel, appForeignPad.data.countryLabel,
    appForeignUnknown.data.countryLabel, appDomesticBlank.data.countryLabel]));
[appForeignBlank, appForeignPad, appForeignUnknown, appDomesticBlank].forEach((p) => p.onUnload());
// 补充境外遗留旅程时把解锁的地点框改成另一个地名：旧坐标不再可信，与编辑页同口径清空
storage[store.KEY] = [
  { id: 'foreign-blank-place', countryId: '392', countryZh: '日本', place: '', date: '2024-04-01', note: '', lon: 135.7681, lat: 35.0116, provinceCode: '', prefecture: '', photos: [], videos: [], createdAt: 1 }
];
const foreignPlaceAppend = instantiate(addConfig);
foreignPlaceAppend.onLoad({ visitId: 'foreign-blank-place' });
foreignPlaceAppend.setData({ place: '大阪' });
foreignPlaceAppend.save();
const foreignPlaceStored = (storage[store.KEY] || []).find((v) => v.id === 'foreign-blank-place');
check('append mode clears stale coordinates when a foreign visit changes to a different place',
  foreignPlaceAppend.data.placeLocked === false &&
    foreignPlaceStored && foreignPlaceStored.place === '大阪' &&
    foreignPlaceStored.lon === null && foreignPlaceStored.lat === null,
  JSON.stringify(foreignPlaceStored));
foreignPlaceAppend.onUnload();
storage[store.KEY] = [
  { id: 'locked-append', countryId: '156', countryZh: '中国', place: '杭州', date: '2024-06-01', note: '', photos: [], videos: [], createdAt: 9 }
];
const lockedAppend = instantiate(addConfig);
lockedAppend.onLoad({ visitId: 'locked-append' });
check('append mode keeps place locked for normal stored place',
  lockedAppend.data.placeLocked === true && lockedAppend.data.place === '杭州',
  JSON.stringify({ placeLocked: lockedAppend.data.placeLocked, place: lockedAppend.data.place }));
lockedAppend.onUnload();

// —— 补充模式遇空地点旅程：允许保持空地点只补内容，不再强迫用户编造地点；新建旅程仍然必填 ——
storage[store.KEY] = [
  { id: 'empty-append', countryId: '156', countryZh: '中国', place: '', date: '2024-06-01', note: '', photos: [], videos: [],
    provinceCode: '', prefecture: '', lon: null, lat: null, createdAt: 9 }
];
const emptyAppend = instantiate(addConfig);
emptyAppend.onLoad({ visitId: 'empty-append' });
const toastsBeforeEmptyAppend = toasts.length;
emptyAppend.save();
const emptyAppendToasts = toasts.slice(toastsBeforeEmptyAppend);
const emptyStored = (storage[store.KEY] || []).find((v) => v.id === 'empty-append');
check('append mode allows keeping empty place for empty-place visit',
  emptyAppend.data.appendMode === true && emptyAppend.data.place === '' &&
    emptyAppendToasts.every((t) => t.title !== '填一下城市或地点') &&
    emptyAppendToasts.some((t) => t.title === '补充成功') &&
    emptyStored && emptyStored.place === '',
  JSON.stringify({ toasts: emptyAppendToasts, stored: emptyStored }));
emptyAppend.onUnload();
const newTripNoPlace = instantiate(addConfig);
newTripNoPlace.onLoad({});
const toastsBeforeNoPlace = toasts.length;
newTripNoPlace.save();
check('new journey still requires a place',
  toasts.length === toastsBeforeNoPlace + 1 && toasts[toasts.length - 1].title === '填一下城市或地点',
  JSON.stringify(toasts[toasts.length - 1]));
newTripNoPlace.onUnload();

// —— 我的页导出全部媒体：连点只走一条导出流程 ——
storage[store.KEY] = [
  { id: 'm1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01', photos: ['local://photos/a.jpg'], videos: [], createdAt: 1 }
];
const exportPage = instantiate(meConfig);
const exportModalsBefore = modals.length;
exportPage.exportAllMedia();
exportPage.exportAllMedia();
await new Promise((resolve) => setTimeout(resolve, 20));
const exportModals = modals.slice(exportModalsBefore).filter((m) => m.title === '导出到手机相册');
check('exportAllMedia ignores double tap',
  exportModals.length === 1 && exportPage.exporting === false,
  JSON.stringify({ modals: exportModals.length, exporting: exportPage.exporting }));

// —— 切走「我的」再回来重新导出：旧链晚到的保存回调不能解开新导出的锁、提前收起新导出的加载框 ——
storage[store.KEY] = [
  { id: 'm-race', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01',
    photos: ['local://photos/a.jpg', 'local://photos/b.jpg'], videos: [], createdAt: 1 }
];
const pendingSaves = [];
wx.saveImageToPhotosAlbum = (opts) => { pendingSaves.push(opts); };
let hideLoadingCalls = 0;
const savedHideLoading = wx.hideLoading;
wx.hideLoading = () => { hideLoadingCalls++; };
const racePage = instantiate(meConfig);
racePage.exportAllMedia();
await new Promise((resolve) => setTimeout(resolve, 20));
const staleSave = pendingSaves[0];
racePage.onHide();
const hideAfterOnHide = hideLoadingCalls;
racePage.exportAllMedia();
await new Promise((resolve) => setTimeout(resolve, 20));
const hideAfterRestart = hideLoadingCalls;
if (staleSave && staleSave.success) staleSave.success();
await new Promise((resolve) => setTimeout(resolve, 20));
check('stale export callback does not unlock or hide loading of restarted export',
  !!staleSave && hideAfterOnHide === 1 && hideAfterRestart === 1 &&
    racePage.exporting === true && hideLoadingCalls === 1,
  JSON.stringify({ staleSave: !!staleSave, hideAfterOnHide, hideAfterRestart, hideLoadingCalls, exporting: racePage.exporting }));
racePage.onHide();
for (let i = 1; i < pendingSaves.length; i++) {
  if (pendingSaves[i] && pendingSaves[i].fail) pendingSaves[i].fail({ errMsg: 'saveImageToPhotosAlbum:fail cancel' });
}
wx.hideLoading = savedHideLoading;
delete wx.saveImageToPhotosAlbum;

// 异常存储里 photos/videos 不是数组：导出按空列表处理，不会把字符串逐字符生成无效任务
storage[store.KEY] = [
  { id: 'exp-odd', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01', photos: 'local://photos/a.jpg', videos: {}, createdAt: 1 }
];
const oddExport = instantiate(meConfig);
const toastsBeforeOddExport = toasts.length;
oddExport.exportAllMedia();
const oddExportToast = toasts[toastsBeforeOddExport];
check('exportAllMedia treats non-array media as empty',
  oddExport.exporting === false && oddExportToast && oddExportToast.title === '还没有可导出的媒体',
  JSON.stringify({ exporting: oddExport.exporting, toast: oddExportToast }));

// —— 在示例旅程上补充过的内容算用户数据：重置要如实提示、导出媒体不能漏、示例计数与徽标要准确 ——
storage.pj_welcomed_v1 = true;
store.reset();
store.update('seed-cn-beijing', {
  note: '我改过的备注',
  photos: ['/images/seed/bamboo.jpg', '/images/seed/leaf.jpg', 'local://photos/mine.jpg'],
  videos: [{ src: 'local://videos/mine.mp4', thumb: '', duration: 5 }]
});
const touchedMe = instantiate(meConfig);
touchedMe.onShow();
check('me demoCount excludes edited demo journeys',
  touchedMe.data.demoCount === 9 && touchedMe.data.tripCount === 10,
  JSON.stringify({ demoCount: touchedMe.data.demoCount, tripCount: touchedMe.data.tripCount }));
const modalsBeforeReset = modals.length;
touchedMe.resetDemo();
const resetModal = modals[modalsBeforeReset];
check('me resetDemo warns about edited demo journey as user data',
  resetModal && resetModal.title === '重置会删除你的旅程' &&
    resetModal.content.indexOf('1 段旅程') >= 0 && resetModal.content.indexOf('1 张照片') >= 0 &&
    resetModal.content.indexOf('1 段视频') >= 0,
  JSON.stringify(resetModal && { title: resetModal.title, content: resetModal.content }));
check('me resetDemo restores seed after confirm',
  Array.isArray(storage[store.KEY]) && storage[store.KEY].length === 10,
  JSON.stringify((storage[store.KEY] || []).map((v) => v.id)));

// 异常存储里 photos/videos 不是数组：重置确认框按 0 张/0 段提示，不出现 NaN 或按字符数虚计
storage[store.KEY] = [
  { id: 'm-odd', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01', photos: 'abc', videos: {}, createdAt: 1 }
];
const oddMe = instantiate(meConfig);
oddMe.onShow();
const modalsBeforeOddReset = modals.length;
oddMe.resetDemo();
const oddResetModal = modals[modalsBeforeOddReset];
check('me resetDemo counts non-array media as empty without NaN',
  oddResetModal && oddResetModal.content.indexOf('1 段旅程') >= 0 &&
    oddResetModal.content.indexOf('张照片') < 0 && oddResetModal.content.indexOf('段视频') < 0 &&
    oddResetModal.content.indexOf('NaN') < 0 && oddResetModal.content.indexOf('3 张') < 0,
  JSON.stringify(oddResetModal && oddResetModal.content));

store.update('seed-cn-beijing', {
  photos: ['/images/seed/bamboo.jpg', 'local://photos/mine.jpg'],
  videos: [{ src: 'local://videos/mine.mp4', thumb: '', duration: 5 }]
});
const exportedPaths = [];
wx.saveImageToPhotosAlbum = (opts) => {
  exportedPaths.push(opts.filePath);
  opts.success();
};
wx.saveVideoToPhotosAlbum = (opts) => {
  exportedPaths.push(opts.filePath);
  opts.success();
};
const exportTouched = instantiate(meConfig);
exportTouched.exportAllMedia();
await new Promise((resolve) => setTimeout(resolve, 30));
check('exportAllMedia exports media added to edited demo journeys, skipping placeholders',
  exportedPaths.length === 2 &&
    exportedPaths.some((p) => p.indexOf('/userdata/photos/mine.jpg') >= 0) &&
    exportedPaths.some((p) => p.indexOf('/userdata/videos/mine.mp4') >= 0) &&
    !exportedPaths.some((p) => p.indexOf('/images/seed/') >= 0),
  JSON.stringify(exportedPaths));
delete wx.saveImageToPhotosAlbum;
delete wx.saveVideoToPhotosAlbum;

// —— 导出部分失败时：混合结果提示用普通图标完整显示，不用会被截断的 success 图标 ——
wx.saveImageToPhotosAlbum = (opts) => {
  opts.success();
};
wx.saveVideoToPhotosAlbum = (opts) => {
  opts.fail({ errMsg: 'saveVideoToPhotosAlbum:fail some error' });
};
const toastsBeforeMixed = toasts.length;
const exportMixed = instantiate(meConfig);
exportMixed.exportAllMedia();
await new Promise((resolve) => setTimeout(resolve, 30));
const mixedToasts = toasts.slice(toastsBeforeMixed);
const mixedToast = mixedToasts[mixedToasts.length - 1];
check('exportAllMedia partial failure toast is not truncated',
  mixedToast && mixedToast.title === '已保存1项，1项失败' && mixedToast.icon === 'none',
  JSON.stringify(mixedToast));
delete wx.saveImageToPhotosAlbum;
delete wx.saveVideoToPhotosAlbum;

store.reset();
const cleanChina = instantiate(chinaConfig);
cleanChina.onShow();
check('china page marks all-demo state as demoOnly',
  cleanChina.data.demoCount === 10 && cleanChina.data.demoOnly === true,
  JSON.stringify({ demoCount: cleanChina.data.demoCount, demoOnly: cleanChina.data.demoOnly }));
store.update('seed-cn-beijing', { note: '我改过的备注' });
const touchedChina = instantiate(chinaConfig);
touchedChina.onShow();
check('china page demoCount excludes edited demo journeys',
  touchedChina.data.demoCount === 9 && touchedChina.data.demoOnly === false,
  JSON.stringify({ demoCount: touchedChina.data.demoCount, demoOnly: touchedChina.data.demoOnly }));
const modalsBeforeChinaClear = modals.length;
touchedChina.clearDemo();
const chinaClearModal = modals[modalsBeforeChinaClear];
const afterChinaClear = storage[store.KEY] || [];
check('china clearDemo clears only untouched seeds and keeps edited journey',
  chinaClearModal && chinaClearModal.content.indexOf('9 段示例旅程') >= 0 &&
    afterChinaClear.length === 1 && String(afterChinaClear[0].id).indexOf('visit-') === 0 &&
    afterChinaClear[0].note === '我改过的备注',
  JSON.stringify({ content: chinaClearModal && chinaClearModal.content, kept: afterChinaClear.map((v) => v.id) }));

store.reset();
store.update('seed-cn-beijing', { note: '我改过的备注' });
const touchedJourneys = instantiate(journeysConfig);
touchedJourneys.onShow();
const touchedItems = touchedJourneys.data.groups.reduce((acc, g) => acc.concat(g.items), []);
const editedItem = touchedItems.find((item) => item.id === 'seed-cn-beijing');
const pureItem = touchedItems.find((item) => item.id === 'seed-cn-shanghai');
check('journeys demo badge only marks unedited demo journeys',
  editedItem && editedItem.isDemo === false && pureItem && pureItem.isDemo === true,
  JSON.stringify({ edited: editedItem && editedItem.isDemo, pure: pureItem && pureItem.isDemo }));

const modalsBeforeWelcomeFresh = modals.length;
const touchedWelcome = instantiate(welcomeConfig);
touchedWelcome.startFresh();
const welcomeFreshModal = modals[modalsBeforeWelcomeFresh];
const afterWelcomeFresh = storage[store.KEY] || [];
check('welcome startFresh treats edited demo journey as own trip',
  welcomeFreshModal && welcomeFreshModal.title === '已有自己的旅程' &&
    welcomeFreshModal.content.indexOf('1 段') >= 0 &&
    afterWelcomeFresh.length === 1 && String(afterWelcomeFresh[0].id).indexOf('visit-') === 0,
  JSON.stringify({ title: welcomeFreshModal && welcomeFreshModal.title, left: afterWelcomeFresh.map((v) => v.id) }));
// 从空白开始清空成功后若 switchTab 失败，要复位 starting 并返回，不能一直卡在「正在清空…」
storage[store.KEY] = [];
const welcomeStuck = instantiate(welcomeConfig);
const origWelcomeSwitchTab = wx.switchTab;
const backBeforeWelcomeStuck = backNavs.length;
wx.switchTab = (opts) => { if (opts && opts.fail) opts.fail(); };
welcomeStuck.startFresh();
wx.switchTab = origWelcomeSwitchTab;
check('welcome startFresh resets starting when switchTab fails',
  welcomeStuck.data.starting === false && backNavs.length === backBeforeWelcomeStuck + 1,
  JSON.stringify({ starting: welcomeStuck.data.starting, backs: backNavs.length - backBeforeWelcomeStuck }));

// —— 新手引导「从空白开始」：本机已无示例时 removeSeeds 不写存储，
//      此前某次写入失败留下的 lastWriteOk=false 不应误报「操作未保存」 ——
storage[store.KEY] = [
  { id: 'own-only', countryId: '156', countryZh: '中国', place: '南京', date: '2024-06-01', photos: [], videos: [], createdAt: 1 }
];
const origSetForWelcomeNoSeed = wx.setStorageSync;
wx.setStorageSync = function (key, value) {
  if (key === store.KEY) throw new Error('storage full');
  return origSetForWelcomeNoSeed(key, value);
};
store.add({ id: 'failed-write', countryId: '156', countryZh: '中国', place: '合肥', date: '2024-07-01', photos: [], videos: [], createdAt: 2 });
wx.setStorageSync = origSetForWelcomeNoSeed;
const modalsBeforeWelcomeNoSeed = modals.length;
const toastsBeforeWelcomeNoSeed = toasts.length;
const welcomeNoSeed = instantiate(welcomeConfig);
welcomeNoSeed.startFresh();
const welcomeNoSeedModals = modals.slice(modalsBeforeWelcomeNoSeed);
const welcomeNoSeedStored = storage[store.KEY] || [];
check('welcome startFresh without seeds skips demo-clear modal and keeps own journeys',
  welcomeNoSeedModals.length === 0 &&
    toasts.slice(toastsBeforeWelcomeNoSeed).some((t) => t.title === '已保留你的旅程') &&
    welcomeNoSeedStored.length === 1 && welcomeNoSeedStored[0].id === 'own-only',
  JSON.stringify({ titles: welcomeNoSeedModals.map((m) => m.title), toasts: toasts.slice(toastsBeforeWelcomeNoSeed).map((t) => t.title), left: welcomeNoSeedStored.map((v) => v.id) }));
store.clear();

// —— 我的页「恢复示例旅程」：只补缺少的示例，自己的旅程原样保留；隐藏时点按不写存储 ——
storage[store.KEY] = [
  { id: 'me-own-restore', countryId: '156', countryZh: '中国', place: '南京', date: '2024-06-01', photos: [], videos: [], createdAt: 1 }
];
const meRestorePage = instantiate(meConfig);
meRestorePage.onShow();
check('me page shows restore-demo row with missing demo count',
  meRestorePage.data.missingDemoCount === 10 && meRestorePage.data.demoCount === 0,
  JSON.stringify({ missing: meRestorePage.data.missingDemoCount, demoCount: meRestorePage.data.demoCount }));
const meRestoreToastsBefore = toasts.length;
meRestorePage.restoreDemo();
const meRestoreAfter = storage[store.KEY] || [];
check('me restoreDemo adds missing demo journeys and keeps own ones',
  meRestoreAfter.length === 11 && meRestoreAfter.some((v) => v.id === 'me-own-restore') &&
    meRestoreAfter.filter((v) => store.isUntouchedSeed(v)).length === 10 &&
    meRestorePage.data.missingDemoCount === 0 &&
    toasts.slice(meRestoreToastsBefore).some((t) => t.title === '已恢复示例旅程'),
  JSON.stringify({ total: meRestoreAfter.length, missing: meRestorePage.data.missingDemoCount, toasts: toasts.slice(meRestoreToastsBefore) }));
const meRestoreBeforeFail = storage[store.KEY].length;
const modalsBeforeMeRestoreFail = modals.length;
const origSetForMeRestore = wx.setStorageSync;
// 先删掉一条示例让恢复需要写存储，再让写入失败
storage[store.KEY] = (storage[store.KEY] || []).filter((v) => v.id !== 'seed-cn-lhasa');
meRestorePage.onShow();
wx.setStorageSync = function (key, value) {
  if (key === store.KEY) throw new Error('storage full');
  return origSetForMeRestore(key, value);
};
meRestorePage.restoreDemo();
wx.setStorageSync = origSetForMeRestore;
const meRestoreFailModal = modals.slice(modalsBeforeMeRestoreFail).find((m) => m.title === '操作未保存');
check('me restoreDemo reports write failure without losing own journeys',
  !!meRestoreFailModal && meRestoreBeforeFail === 11 &&
    (storage[store.KEY] || []).some((v) => v.id === 'me-own-restore') &&
    (storage[store.KEY] || []).length === 10,
  JSON.stringify({ modal: meRestoreFailModal && meRestoreFailModal.title, ids: (storage[store.KEY] || []).map((v) => v.id) }));
store.clear();

// —— 海报分享链接年份/月份不合法：显示失效提示页，不渲染空白海报画布 ——
delete storage[store.KEY];
const badYearPoster = instantiate(posterConfig);
badYearPoster.onLoad({ year: 'abcd', from: 'share' });
check('invalid year poster shows invalid link view',
  badYearPoster.data.guest === true && badYearPoster.data.invalidLink === true &&
  badYearPoster.data.guestFromShare === true && badYearPoster.data.ready === true,
  JSON.stringify({ guest: badYearPoster.data.guest, invalid: badYearPoster.data.invalidLink }));
const badMonthPoster = instantiate(posterConfig);
badMonthPoster.onLoad({ month: '2025-13' });
check('invalid month poster shows invalid link view',
  badMonthPoster.data.guest === true && badMonthPoster.data.invalidLink === true,
  JSON.stringify({ guest: badMonthPoster.data.guest, invalid: badMonthPoster.data.invalidLink }));
const badPosterShare = badYearPoster.onShareAppMessage();
check('invalid link poster shares a link that also opens as invalid',
  !!badPosterShare && badPosterShare.path.indexOf('year=invalid') >= 0 &&
    badPosterShare.path.indexOf('countryId=') < 0,
  JSON.stringify(badPosterShare && badPosterShare.path));
const validYearPoster = instantiate(posterConfig);
validYearPoster.onLoad({ year: '2025', from: 'share' });
check('valid guest year poster is not marked invalid',
  validYearPoster.data.guest === true && validYearPoster.data.invalidLink === false,
  JSON.stringify({ guest: validYearPoster.data.guest, invalid: validYearPoster.data.invalidLink }));
// 年份/月份参数存在但为空（?month=&from=share 这类截断链接）：同样按失效链接展示，不落进城市分支渲染空海报
const emptyMonthPoster = instantiate(posterConfig);
emptyMonthPoster.onLoad({ month: '', from: 'share' });
const emptyYearPoster = instantiate(posterConfig);
emptyYearPoster.onLoad({ year: '' });
check('poster with empty year/month params shows invalid link view',
  emptyMonthPoster.data.guest === true && emptyMonthPoster.data.invalidLink === true &&
    emptyMonthPoster.data.guestFromShare === true && emptyMonthPoster.data.ready === true &&
    emptyYearPoster.data.guest === true && emptyYearPoster.data.invalidLink === true &&
    emptyYearPoster.data.ready === true,
  JSON.stringify({ month: { guest: emptyMonthPoster.data.guest, invalid: emptyMonthPoster.data.invalidLink },
    year: { guest: emptyYearPoster.data.guest, invalid: emptyYearPoster.data.invalidLink } }));
// 空地点旅程的海报：分享给没有这段旅程的朋友时访客页标题兜底「旅行手账」，不再是空白大标题
const emptyGuestPoster = instantiate(posterConfig);
emptyGuestPoster.onLoad({ countryId: '156', place: '', countryZh: '中国', provinceCode: '', from: 'share' });
check('guest empty-place city poster uses fallback title',
  emptyGuestPoster.data.guest === true && emptyGuestPoster.data.place === '旅行手账',
  JSON.stringify({ guest: emptyGuestPoster.data.guest, place: emptyGuestPoster.data.place }));
// 空地点自有海报（非访客）：分享标题与画布标题/访客页同一口径兜底「旅行手账」，不再拼出「我的 · 星球手账」
storage[store.KEY] = [
  { id: 'empty-own-poster', countryId: '156', countryZh: '中国', place: '', date: '2025-07-02', photos: ['local://photos/empty-own.jpg'], videos: [], createdAt: 1 }
];
const emptyOwnPoster = instantiate(posterConfig);
emptyOwnPoster.onLoad({ countryId: '156', place: '', countryZh: '中国', provinceCode: '' });
const emptyOwnShare = emptyOwnPoster.onShareAppMessage();
check('own empty-place city poster share title falls back to 旅行手账',
  emptyOwnPoster.data.guest === false && emptyOwnPoster.data.place === '' &&
    emptyOwnShare && emptyOwnShare.title === '旅行手账 · 星球手账' &&
    emptyOwnShare.path.indexOf('place=&') >= 0,
  JSON.stringify({ place: emptyOwnPoster.data.place, title: emptyOwnShare && emptyOwnShare.title, path: emptyOwnShare && emptyOwnShare.path }));
delete storage[store.KEY];

// —— 年度/月度手账链接缺少年份/月份或值不合法：按失效链接展示，不当作空手账，也不跳到无日期的添加页 ——
const invalidYearBook = instantiate(flipbookConfig);
invalidYearBook.onLoad({ mode: 'year', year: 'abc', from: 'share' });
check('invalid year flipbook link shows invalid view',
  invalidYearBook.data.invalidLink === true && invalidYearBook.data.pages.length === 0 &&
    invalidYearBook.data.ready === true && invalidYearBook.data.fromShare === true,
  JSON.stringify({ invalid: invalidYearBook.data.invalidLink, pages: invalidYearBook.data.pages.length }));
const toastsBeforeInvalidBookAdd = toasts.length;
invalidYearBook.goAdd();
const invalidBookShare = invalidYearBook.onShareAppMessage();
check('invalid flipbook link blocks add and shares invalid link',
  toasts.length === toastsBeforeInvalidBookAdd + 1 && toasts[toasts.length - 1].title === '手账链接已失效' &&
    invalidBookShare.path.indexOf('year=invalid') >= 0 && invalidBookShare.path.indexOf('mode=year') >= 0,
  JSON.stringify({ toast: toasts[toasts.length - 1], path: invalidBookShare.path }));
const invalidMonthBook = instantiate(flipbookConfig);
invalidMonthBook.onLoad({ mode: 'month', month: '2025-13' });
check('invalid month flipbook link shows invalid view',
  invalidMonthBook.data.invalidLink === true && invalidMonthBook.data.ready === true,
  JSON.stringify({ invalid: invalidMonthBook.data.invalidLink }));
const validYearBook = instantiate(flipbookConfig);
validYearBook.onLoad({ mode: 'year', year: '2025' });
check('valid year flipbook is not marked invalid',
  validYearBook.data.invalidLink === false && validYearBook.data.ready === true,
  JSON.stringify({ invalid: validYearBook.data.invalidLink }));

// —— 海报聚合与选图不再命中 Object 原型：原型键国家/城市/照片路径照常统计和出图 ——
storage[store.KEY] = [
  { id: 'pp1', countryId: '__proto__', countryZh: '原型国', place: 'constructor', date: '2025-03-01',
    photos: ['constructor', '__proto__'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const protoYearPoster = instantiate(posterConfig);
protoYearPoster.onLoad({ year: '2025' });
check('year poster aggregates prototype-key country and city',
  protoYearPoster.data.tripCount === 1 && protoYearPoster.data.photoCount === 2 &&
  protoYearPoster.data.dateText === '1 个国家 · 1 座城市' &&
  protoYearPoster.data.note === '最常出现：constructor',
  JSON.stringify({ dateText: protoYearPoster.data.dateText, note: protoYearPoster.data.note, photoCount: protoYearPoster.data.photoCount }));
check('poster pickPhotos keeps prototype-key photo paths',
  Array.isArray(protoYearPoster.photoUrls) && protoYearPoster.photoUrls.length === 2 &&
  protoYearPoster.photoUrls.indexOf('constructor') >= 0 && protoYearPoster.photoUrls.indexOf('__proto__') >= 0,
  JSON.stringify(protoYearPoster.photoUrls));
const protoMonthPoster = instantiate(posterConfig);
protoMonthPoster.onLoad({ month: '2025-03' });
check('month poster aggregates prototype-key country and city',
  protoMonthPoster.data.tripCount === 1 && protoMonthPoster.data.photoCount === 2 &&
  protoMonthPoster.data.note === '最常出现：constructor',
  JSON.stringify({ note: protoMonthPoster.data.note, photoCount: protoMonthPoster.data.photoCount }));

// —— 年度/月度海报「最常出现」按 国家/省份 + 城市 计数：异国同名城市不再合并 ——
storage[store.KEY] = [
  { id: 'sc1', countryId: '392', countryZh: '日本', place: '京都', date: '2025-05-01', photos: ['local://photos/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 3 },
  { id: 'sc2', countryId: '124', countryZh: '加拿大', place: '维多利亚', date: '2025-04-01', photos: ['local://photos/b.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'sc3', countryId: '690', countryZh: '塞舌尔', place: '维多利亚', date: '2025-03-01', photos: ['local://photos/c.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const sameNameYearPoster = instantiate(posterConfig);
sameNameYearPoster.onLoad({ year: '2025' });
check('year poster keeps same-named cities in different countries separate',
  sameNameYearPoster.data.note === '最常出现：京都' &&
    sameNameYearPoster.data.dateText === '3 个国家 · 3 座城市',
  JSON.stringify({ note: sameNameYearPoster.data.note, dateText: sameNameYearPoster.data.dateText }));
const sameNameMonthPoster = instantiate(posterConfig);
sameNameMonthPoster.onLoad({ month: '2025-04' });
check('month poster counts cities per country', sameNameMonthPoster.data.tripCount === 1 && sameNameMonthPoster.data.note === '最常出现：维多利亚',
  JSON.stringify({ note: sameNameMonthPoster.data.note }));

// —— 年度海报：境外国家编码与国内省份编码相同（异常备份里的两位国家编码）时不合并成同一个省份 ——
storage[store.KEY] = [
  { id: 'pc1', countryId: '156', countryZh: '中国', place: '南昌', date: '2025-05-02', photos: ['local://photos/p1.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'pc2', countryId: '03', countryZh: '澳大利亚', place: '悉尼', date: '2025-05-01', photos: ['local://photos/p2.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const codeCollideYearPoster = instantiate(posterConfig);
codeCollideYearPoster.onLoad({ year: '2025' });
check('year poster keeps foreign countryId equal to a province code separate',
  codeCollideYearPoster.data.dateText === '1 个省份 · 1 个国家 · 2 座城市' && codeCollideYearPoster.data.photoCount === 2,
  JSON.stringify({ dateText: codeCollideYearPoster.data.dateText, photoCount: codeCollideYearPoster.data.photoCount }));

// —— 年度/月度海报「N 座城市」与「最常出现」：只填省名的国内旅程与未填地点的境外旅程只计省份/国家，不算城市 ——
storage[store.KEY] = [
  { id: 'pv1', countryId: '156', countryZh: '中国', place: '浙江', date: '2025-06-03',
    photos: ['local://photos/p1.jpg', 'local://photos/p2.jpg', 'local://photos/p3.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 3 },
  { id: 'pv2', countryId: '156', countryZh: '中国', place: '台湾', date: '2025-06-02',
    photos: ['local://photos/p4.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'pv3', countryId: '392', countryZh: '日本', place: '', date: '2025-06-01',
    photos: ['local://photos/p5.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const provinceOnlyYearPoster = instantiate(posterConfig);
provinceOnlyYearPoster.onLoad({ year: '2025' });
check('year poster skips province-only and placeless trips from city count',
  provinceOnlyYearPoster.data.dateText === '2 个省份 · 1 个国家 · 0 座城市' &&
    provinceOnlyYearPoster.data.note === '这一年，去过的地方都会发光。',
  JSON.stringify({ dateText: provinceOnlyYearPoster.data.dateText, note: provinceOnlyYearPoster.data.note }));
const provinceOnlyMonthPoster = instantiate(posterConfig);
provinceOnlyMonthPoster.onLoad({ month: '2025-06' });
check('month poster skips province-only and placeless trips from city count',
  provinceOnlyMonthPoster.data.dateText === '2 个省份 · 1 个国家 · 0 座城市' &&
    provinceOnlyMonthPoster.data.note === '这个月，去过的地方都会发光。',
  JSON.stringify({ dateText: provinceOnlyMonthPoster.data.dateText, note: provinceOnlyMonthPoster.data.note }));

storage[store.KEY] = [
  { id: 'pv4', countryId: '156', countryZh: '中国', place: '浙江', date: '2025-06-03',
    photos: ['local://photos/p6.jpg', 'local://photos/p7.jpg', 'local://photos/p8.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'pv5', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-06-02',
    photos: ['local://photos/p9.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const provinceVsCityYearPoster = instantiate(posterConfig);
provinceVsCityYearPoster.onLoad({ year: '2025' });
check('year poster top city ignores province-only trip with more photos',
  provinceVsCityYearPoster.data.dateText === '1 个省份 · 1 座城市' &&
    provinceVsCityYearPoster.data.note === '最常出现：杭州',
  JSON.stringify({ dateText: provinceVsCityYearPoster.data.dateText, note: provinceVsCityYearPoster.data.note }));

// —— 缺失/异常国家编码的旧旅程按国内口径：归不到省份时不计省份/城市，不被当成境外国家凭空多出 1 个省份 ——
storage[store.KEY] = [
  { id: 'nc1', place: '无名小镇', date: '2025-07-03', photos: ['local://photos/n1.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'nc2', countryId: { bad: 1 }, countryZh: '中国', place: '自定义地点', date: '2025-07-02', photos: ['local://photos/n2.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 },
  { id: 'nc3', countryId: '392', countryZh: '日本', place: '京都', date: '2025-07-01', photos: ['local://photos/n3.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 0 }
];
const noCountryYearPoster = instantiate(posterConfig);
noCountryYearPoster.onLoad({ year: '2025' });
check('year poster treats missing or malformed countryId as domestic, not a phantom province',
  noCountryYearPoster.data.tripCount === 3 &&
    noCountryYearPoster.data.dateText === '1 个国家 · 1 座城市' &&
    noCountryYearPoster.data.note === '最常出现：京都',
  JSON.stringify({ dateText: noCountryYearPoster.data.dateText, note: noCountryYearPoster.data.note }));
const noCountryMonthPoster = instantiate(posterConfig);
noCountryMonthPoster.onLoad({ month: '2025-07' });
check('month poster treats missing or malformed countryId as domestic, not a phantom province',
  noCountryMonthPoster.data.dateText === '1 个国家 · 1 座城市' &&
    noCountryMonthPoster.data.note === '最常出现：京都',
  JSON.stringify({ dateText: noCountryMonthPoster.data.dateText, note: noCountryMonthPoster.data.note }));

// —— 海报切换主题后清掉旧主题的缓存图，避免分享仍带旧图 ——
const themePoster = instantiate(posterConfig);
themePoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
themePoster.setData({ posterPath: 'old-theme.jpg' });
themePoster.posterPath = 'old-theme.jpg';
themePoster.setTheme({ currentTarget: { dataset: { theme: 'paper' } } });
check('switching poster theme clears cached poster image',
  themePoster.data.posterPath === '' && themePoster.posterPath === '',
  JSON.stringify({ data: themePoster.data.posterPath, inst: themePoster.posterPath }));

// —— 缓存里的主题名是原型键（constructor）时不能当成主题配置 ——
storage['pj_poster_theme'] = 'constructor';
const protoThemePoster = instantiate(posterConfig);
protoThemePoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const protoThemeInitial = protoThemePoster.data.theme;
protoThemePoster.setTheme({ currentTarget: { dataset: { theme: 'constructor' } } });
check('poster rejects prototype-key theme names from storage and dataset',
  protoThemeInitial === 'night' && protoThemePoster.data.theme === 'night',
  JSON.stringify({ initial: protoThemeInitial, after: protoThemePoster.data.theme }));
delete storage['pj_poster_theme'];

// —— 海报切换主题时旧主题尚未返回的导出作废，不覆盖新主题缓存图 ——
const exportCalls = [];
wx.canvasToTempFilePath = (opts) => { exportCalls.push(opts); };
const fakeGradient = { addColorStop() {} };
const fakeCtx = new Proxy({}, {
  get(target, key) {
    if (key in target) return target[key];
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => fakeGradient;
    if (key === 'measureText') return () => ({ width: 10 });
    return () => {};
  },
  set() { return true; }
});
const racePoster = instantiate(posterConfig);
racePoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
racePoster.canvas = {};
racePoster.ctx = fakeCtx;
racePoster.width = 375;
racePoster.height = 600;
racePoster.dpr = 2;
racePoster.images = [];
racePoster.setData({ theme: 'night' });
const raceSaved = [];
racePoster.exportPoster((p) => raceSaved.push(p));
const staleExport = exportCalls.pop();
racePoster.setTheme({ currentTarget: { dataset: { theme: 'paper' } } });
staleExport.success({ tempFilePath: 'old-theme.jpg' });
check('stale poster export result does not overwrite new theme cache',
  racePoster.posterPath === '' && racePoster.data.posterPath === '' && exportCalls.length === 1 && raceSaved.length === 0,
  JSON.stringify({ inst: racePoster.posterPath, data: racePoster.data.posterPath, calls: exportCalls.length, saved: raceSaved }));
const freshExport = exportCalls.pop();
freshExport.success({ tempFilePath: 'new-theme.jpg' });
check('stale poster export callback receives fresh theme image',
  racePoster.posterPath === 'new-theme.jpg' && racePoster.data.posterPath === 'new-theme.jpg' &&
  raceSaved.length === 1 && raceSaved[0] === 'new-theme.jpg',
  JSON.stringify({ path: racePoster.posterPath, saved: raceSaved }));
// 旧导出失败晚到时不弹失败提示，带回调时按最新画面重试
const failPoster = instantiate(posterConfig);
failPoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
failPoster.canvas = {};
failPoster.ctx = fakeCtx;
failPoster.width = 375;
failPoster.height = 600;
failPoster.dpr = 2;
failPoster.images = [];
failPoster.setData({ theme: 'night' });
const failSaved = [];
failPoster.exportPoster((p) => failSaved.push(p));
const staleFail = exportCalls.pop();
failPoster.setTheme({ currentTarget: { dataset: { theme: 'paper' } } });
const toastsBefore = toasts.length;
staleFail.fail({ errMsg: 'canvasToTempFilePath:fail' });
check('stale poster export failure retries instead of toasting',
  toasts.length === toastsBefore && exportCalls.length === 1 && failSaved.length === 0,
  JSON.stringify({ toasts: toasts.length - toastsBefore, calls: exportCalls.length, saved: failSaved }));
exportCalls.pop().fail({ errMsg: 'canvasToTempFilePath:fail' });
check('fresh poster export failure still reports to callback',
  failSaved.length === 1 && failSaved[0] === '', JSON.stringify(failSaved));
racePoster.unloaded = true;
failPoster.unloaded = true;
delete wx.canvasToTempFilePath;

// —— 海报保存到相册：命中缓存同步回调时锁仍保持到相册写入结束 ——
const albumCalls = [];
wx.saveImageToPhotosAlbum = (opts) => { albumCalls.push(opts); };
const lockPoster = instantiate(posterConfig);
lockPoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
lockPoster.canvas = {};
lockPoster.posterPath = 'cached.jpg';
lockPoster.saveToAlbum();
lockPoster.saveToAlbum();
check('poster saveToAlbum keeps lock while album write is pending',
  albumCalls.length === 1 && lockPoster.data.saving === true,
  JSON.stringify({ calls: albumCalls.length, saving: lockPoster.data.saving }));
albumCalls[0].success();
check('poster saveToAlbum releases lock after save', lockPoster.data.saving === false);
delete wx.saveImageToPhotosAlbum;

// —— 海报页离开后：挂起的导出/预览/相册回调不再落回上一页，定时器随卸载清理 ——
const leaveExportCalls = [];
const leavePreviews = [];
const leaveAlbumCalls = [];
wx.canvasToTempFilePath = (opts) => { leaveExportCalls.push(opts); };
wx.previewImage = (opts) => { leavePreviews.push(opts); };
wx.saveImageToPhotosAlbum = (opts) => { leaveAlbumCalls.push(opts); };
const leaveToastsBefore = toasts.length;
const leavePoster = instantiate(posterConfig);
leavePoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
leavePoster.canvas = {};
leavePoster.ctx = fakeCtx;
leavePoster.width = 375;
leavePoster.height = 600;
leavePoster.dpr = 2;
leavePoster.images = [];
leavePoster.previewPoster();
const leaveExport = leaveExportCalls.pop();
leavePoster.onUnload();
leaveExport.success({ tempFilePath: 'late-preview.jpg' });
check('poster export resolving after unload does not cache or preview',
  !leavePoster.posterPath && leavePoster.data.posterPath === '' &&
  leavePreviews.length === 0 && toasts.length === leaveToastsBefore,
  JSON.stringify({ path: leavePoster.posterPath, previews: leavePreviews.length, toasts: toasts.length - leaveToastsBefore }));
const leaveFailPoster = instantiate(posterConfig);
leaveFailPoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
leaveFailPoster.canvas = {};
leaveFailPoster.ctx = fakeCtx;
leaveFailPoster.width = 375;
leaveFailPoster.height = 600;
leaveFailPoster.dpr = 2;
leaveFailPoster.images = [];
leaveFailPoster.previewPoster();
const leaveFail = leaveExportCalls.pop();
leaveFailPoster.onUnload();
leaveFail.fail({ errMsg: 'canvasToTempFilePath:fail' });
check('poster export failure after unload does not toast or preview',
  leavePreviews.length === 0 && toasts.length === leaveToastsBefore,
  JSON.stringify({ previews: leavePreviews.length, toasts: toasts.length - leaveToastsBefore }));
const leaveSavePoster = instantiate(posterConfig);
leaveSavePoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
leaveSavePoster.canvas = {};
leaveSavePoster.posterPath = 'cached.jpg';
leaveSavePoster.saveToAlbum();
const leaveAlbum = leaveAlbumCalls[leaveAlbumCalls.length - 1];
leaveSavePoster.onUnload();
leaveAlbum.success();
check('poster album save finishing after unload does not toast',
  leaveAlbumCalls.length === 1 && toasts.length === leaveToastsBefore,
  JSON.stringify({ albumCalls: leaveAlbumCalls.length, toasts: toasts.length - leaveToastsBefore }));
const timerPoster = instantiate(posterConfig);
timerPoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
timerPoster.canvas = {};
timerPoster.ctx = fakeCtx;
timerPoster.images = [];
timerPoster.width = 375;
timerPoster.height = 600;
timerPoster.dpr = 2;
timerPoster.setTheme({ currentTarget: { dataset: { theme: timerPoster.data.theme === 'paper' ? 'night' : 'paper' } } });
const hadExportTimer = !!timerPoster.exportTimer;
timerPoster.initTimer = setTimeout(() => {}, 10000);
timerPoster.retryTimer = setTimeout(() => {}, 10000);
timerPoster.onUnload();
check('poster unload clears scheduled export and retry timers',
  hadExportTimer && timerPoster.exportTimer === null && timerPoster.initTimer === null && timerPoster.retryTimer === null,
  JSON.stringify({ had: hadExportTimer, exp: !!timerPoster.exportTimer, init: !!timerPoster.initTimer, retry: !!timerPoster.retryTimer }));

// —— 海报副标题与页脚署名超长时按画布宽度截断：不越过右边界、不压住右下角 ✦ 角标 ——
const posterLayout = require('../miniprogram/utils/poster.js').layout;
const drawnTexts = [];
const captureCtx = new Proxy({}, {
  get(target, key) {
    if (key in target) return target[key];
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => fakeGradient;
    if (key === 'measureText') return (value) => ({ width: Array.from(String(value)).length * 10 });
    if (key === 'fillText') return (text, x, y) => { drawnTexts.push({ text: String(text), x: x, y: y }); };
    return () => {};
  },
  set() { return true; }
});
const longPoster = instantiate(posterConfig);
longPoster.onLoad({ countryId: '156', place: encodeURIComponent('湘西土家族苗族自治州'), provinceCode: '43' });
longPoster.setData({
  countryZh: '一个非常非常非常非常非常非常非常长的国家名称示例',
  dateText: '2024.01 — 2025.12',
  author: '一个非常非常非常长的昵称'
});
longPoster.canvas = {};
longPoster.ctx = captureCtx;
longPoster.width = 375;
longPoster.height = 600;
longPoster.dpr = 2;
longPoster.images = [];
longPoster.draw();
const layout600 = posterLayout(375, 600, { extras: 0, hasNote: false });
const textWidth = (item) => Array.from(item.text).length * 10;
const subLine = drawnTexts.find((t) => Math.abs(t.y - layout600.subY) < 0.01);
const footerLine = drawnTexts.find((t) => Math.abs(t.y - layout600.footerSubY) < 0.01);
check('poster subtitle truncates long country and date within canvas',
  !!subLine && subLine.text.endsWith('…') && textWidth(subLine) <= layout600.maxTextWidth,
  JSON.stringify(subLine));
check('poster footer signature truncates long place and nickname clear of corner mark',
  !!footerLine && footerLine.text.endsWith('…') && textWidth(footerLine) <= layout600.footerSubMaxWidth &&
    footerLine.x + textWidth(footerLine) <= 375 - layout600.pad - layout600.footerSubSize * 2 + 0.01,
  JSON.stringify(footerLine));
delete wx.canvasToTempFilePath;
delete wx.previewImage;
delete wx.saveImageToPhotosAlbum;

// —— 海报：链接地点去空白、作废缓存同步清 data、缺保存相册接口不锁死按钮、等待图片期间只保留一条重试链 ——
storage[store.KEY] = [
  { id: 'pad-city', countryId: '156', countryZh: '中国', place: '我家小镇', date: '2025-05-01',
    photos: ['local://photos/pad1.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const paddedPoster = instantiate(posterConfig);
paddedPoster.onLoad({ countryId: '156', place: encodeURIComponent(' 我家小镇 '), countryZh: encodeURIComponent('中国'), provinceCode: '' });
check('poster city mode trims padded place from share link',
  paddedPoster.data.place === '我家小镇' && paddedPoster.query.place === '我家小镇',
  JSON.stringify({ place: paddedPoster.data.place, query: paddedPoster.query && paddedPoster.query.place }));

const invalidPosterCache = instantiate(posterConfig);
invalidPosterCache.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
invalidPosterCache.setData({ posterPath: 'stale-placeholder.jpg' });
invalidPosterCache.posterPath = '';
invalidPosterCache.invalidatePoster();
check('poster invalidatePoster clears data.posterPath as well',
  invalidPosterCache.data.posterPath === '' && invalidPosterCache.posterPath === '',
  JSON.stringify({ data: invalidPosterCache.data.posterPath, inst: invalidPosterCache.posterPath }));

const noApiPoster = instantiate(posterConfig);
noApiPoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
noApiPoster.canvas = {};
noApiPoster.posterPath = 'cached.jpg';
const toastsBeforeNoApi = toasts.length;
noApiPoster.saveToAlbum();
check('poster saveToAlbum releases lock when album API is missing',
  noApiPoster.data.saving === false && toasts.length === toastsBeforeNoApi + 1,
  JSON.stringify({ saving: noApiPoster.data.saving, toasts: toasts.length - toastsBeforeNoApi }));

const pendingPosterCalls = [];
wx.canvasToTempFilePath = (opts) => { pendingPosterCalls.push(opts); };
const pendingPreviews = [];
wx.previewImage = (opts) => { pendingPreviews.push(opts); };
const pendingWaitPoster = instantiate(posterConfig);
pendingWaitPoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
pendingWaitPoster.canvas = {};
pendingWaitPoster.ctx = fakeCtx;
pendingWaitPoster.width = 375;
pendingWaitPoster.height = 600;
pendingWaitPoster.dpr = 2;
pendingWaitPoster.images = [];
pendingWaitPoster.imagesPending = 2;
pendingWaitPoster.previewPoster();
const firstRetryTimer = pendingWaitPoster.retryTimer;
pendingWaitPoster.previewPoster();
check('poster pending export keeps one retry chain for repeated previews',
  !!firstRetryTimer && pendingWaitPoster.retryTimer === firstRetryTimer &&
    (pendingWaitPoster.exportWaiters || []).length === 2 && pendingPosterCalls.length === 0,
  JSON.stringify({
    same: pendingWaitPoster.retryTimer === firstRetryTimer,
    waiters: (pendingWaitPoster.exportWaiters || []).length,
    calls: pendingPosterCalls.length
  }));
clearTimeout(firstRetryTimer);
pendingWaitPoster.retryTimer = null;
pendingWaitPoster.imagesPending = 0;
pendingWaitPoster.exportPoster();
check('poster pending waiters share a single export',
  pendingPosterCalls.length === 1 && pendingPreviews.length === 0,
  JSON.stringify({ calls: pendingPosterCalls.length, previews: pendingPreviews.length }));
pendingPosterCalls.pop().success({ tempFilePath: 'shared-poster.jpg' });
check('poster waiters all receive the shared export result',
  pendingPreviews.length === 2 && pendingPreviews.every((p) => p.urls[0] === 'shared-poster.jpg') &&
    pendingWaitPoster.data.posterPath === 'shared-poster.jpg',
  JSON.stringify({ previews: pendingPreviews.length, data: pendingWaitPoster.data.posterPath }));
// —— 导出进行中再次预览只排队等待，不再并发第二次画布导出 ——
const doubleExportCalls = [];
wx.canvasToTempFilePath = (opts) => { doubleExportCalls.push(opts); };
const doublePreviews = [];
wx.previewImage = (opts) => { doublePreviews.push(opts); };
const doubleExportPoster = instantiate(posterConfig);
doubleExportPoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
doubleExportPoster.canvas = {};
doubleExportPoster.ctx = fakeCtx;
doubleExportPoster.width = 375;
doubleExportPoster.height = 600;
doubleExportPoster.dpr = 2;
doubleExportPoster.images = [];
doubleExportPoster.previewPoster();
doubleExportPoster.previewPoster();
check('poster concurrent previews share one in-flight export',
  doubleExportCalls.length === 1 && doublePreviews.length === 0 && (doubleExportPoster.exportWaiters || []).length === 2,
  JSON.stringify({ calls: doubleExportCalls.length, previews: doublePreviews.length,
    waiters: (doubleExportPoster.exportWaiters || []).length }));
doubleExportCalls.pop().success({ tempFilePath: 'single-export.jpg' });
check('poster queued previews receive the single export result',
  doublePreviews.length === 2 && doublePreviews.every((p) => p.urls[0] === 'single-export.jpg'),
  JSON.stringify(doublePreviews.map((p) => p.urls[0])));
doubleExportPoster.onUnload();
delete wx.canvasToTempFilePath;
delete wx.previewImage;

// —— 画布初始化完成前点预览/保存：保留回调等待画布就绪，不立刻报「海报生成失败」 ——
const canvasWaitCalls = [];
wx.canvasToTempFilePath = (opts) => { canvasWaitCalls.push(opts); };
const canvasWaitPreviews = [];
wx.previewImage = (opts) => { canvasWaitPreviews.push(opts); };
const canvasWaitAlbumCalls = [];
wx.saveImageToPhotosAlbum = (opts) => { canvasWaitAlbumCalls.push(opts); };
const earlyPoster = instantiate(posterConfig);
earlyPoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const earlyToastBefore = toasts.length;
earlyPoster.previewPoster();
earlyPoster.saveToAlbum();
check('poster waits for canvas init instead of failing early',
  earlyPoster.canvas === undefined && !!earlyPoster.retryTimer && (earlyPoster.exportWaiters || []).length === 2 &&
    canvasWaitCalls.length === 0 && canvasWaitPreviews.length === 0 && toasts.length === earlyToastBefore &&
    earlyPoster.data.saving === true,
  JSON.stringify({
    retry: !!earlyPoster.retryTimer, waiters: (earlyPoster.exportWaiters || []).length,
    calls: canvasWaitCalls.length, previews: canvasWaitPreviews.length, toasts: toasts.length - earlyToastBefore, saving: earlyPoster.data.saving
  }));
clearTimeout(earlyPoster.retryTimer);
earlyPoster.retryTimer = null;
earlyPoster.canvas = {};
earlyPoster.ctx = fakeCtx;
earlyPoster.width = 375;
earlyPoster.height = 600;
earlyPoster.dpr = 2;
earlyPoster.images = [];
earlyPoster.imagesPending = 0;
earlyPoster.exportPoster();
check('poster exports once canvas is ready for queued waiters',
  canvasWaitCalls.length === 1 && canvasWaitPreviews.length === 0 && canvasWaitAlbumCalls.length === 0,
  JSON.stringify({ calls: canvasWaitCalls.length, previews: canvasWaitPreviews.length, album: canvasWaitAlbumCalls.length }));
canvasWaitCalls.pop().success({ tempFilePath: 'early-poster.jpg' });
check('poster canvas-wait waiters receive the export result',
  canvasWaitPreviews.length === 1 && canvasWaitPreviews[0].urls[0] === 'early-poster.jpg' &&
    canvasWaitAlbumCalls.length === 1 && canvasWaitAlbumCalls[0].filePath === 'early-poster.jpg' &&
    earlyPoster.data.posterPath === 'early-poster.jpg' && earlyPoster.data.saving === true,
  JSON.stringify({ previews: canvasWaitPreviews.length, album: canvasWaitAlbumCalls.length, path: earlyPoster.data.posterPath }));
canvasWaitAlbumCalls.pop().success();
check('poster canvas-wait save releases lock after album write',
  earlyPoster.data.saving === false, JSON.stringify({ saving: earlyPoster.data.saving }));
const giveUpPoster = instantiate(posterConfig);
giveUpPoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
giveUpPoster.canvasTries = 49;
const giveUpToastBefore = toasts.length;
giveUpPoster.previewPoster();
check('poster canvas wait gives up with failure toast after retry limit',
  toasts.length === giveUpToastBefore + 1 && toasts[toasts.length - 1].title === '海报生成失败，请稍后重试' &&
    !giveUpPoster.retryTimer && (giveUpPoster.exportWaiters || []).length === 0,
  JSON.stringify({ toast: toasts[toasts.length - 1] && toasts[toasts.length - 1].title, toasts: toasts.length - giveUpToastBefore }));
// —— 画布节点一直拿不到时初始化重试有上限，不再每 120ms 空转到页面卸载 ——
wx.createSelectorQuery = () => ({
  in() { return this; },
  select() { return this; },
  fields() { return this; },
  exec(cb) { cb([null]); }
});
const initCapPoster = instantiate(posterConfig);
initCapPoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
initCapPoster.initRetry = 49;
initCapPoster.initCanvas();
check('poster canvas init retry stops at limit instead of looping forever',
  initCapPoster.initRetry === 50 && !initCapPoster.initTimer,
  JSON.stringify({ retry: initCapPoster.initRetry, timer: !!initCapPoster.initTimer }));
if (initCapPoster.initTimer) clearTimeout(initCapPoster.initTimer);
delete wx.createSelectorQuery;
delete wx.canvasToTempFilePath;
delete wx.previewImage;
delete wx.saveImageToPhotosAlbum;

// —— 统计页年度行：这一年已有无媒体旅程时，弹窗说明真实原因并去全部旅程 ——
// 按钮文案按微信 showModal 4 字上限写作「去旅程」
storage[store.KEY] = [
  { id: 'ins1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-05-01', photos: [], videos: [], createdAt: 1 }
];
const insightsPage = instantiate(insightsConfig);
insightsPage.onShow();
const insModalsBefore = modals.length;
const insNavBefore = navUrls.length;
insightsPage.openYearBook({ currentTarget: { dataset: { year: 2025 } } });
const yearModal = modals[modals.length - 1];
check('year report without media explains existing journeys',
  modals.length === insModalsBefore + 1 && yearModal.title === '2025 年还没有照片' &&
  yearModal.content.indexOf('已有 1 段旅程') >= 0 && yearModal.confirmText === '去旅程' &&
  navUrls.length === insNavBefore + 1 && navUrls[navUrls.length - 1] === '/pages/journeys/index',
  JSON.stringify({ content: yearModal.content, confirm: yearModal.confirmText, nav: navUrls[navUrls.length - 1] }));

// —— 翻页手账：访客身份沿海报/返回传递，访客不能改本书封面 ——
storage[store.KEY] = [
  { id: 'g1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: ['local://photos/g1/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const guestFlipOpen = instantiate(flipbookConfig);
guestFlipOpen.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', from: 'share' });
const flipNavBefore = navUrls.length;
guestFlipOpen.openPoster();
check('guest flipbook opens poster in visitor mode',
  guestFlipOpen.fromShare === true && guestFlipOpen.bookKey === '02|杭州' &&
  navUrls.length === flipNavBefore + 1 && navUrls[navUrls.length - 1].indexOf('from=share') >= 0,
  JSON.stringify({ key: guestFlipOpen.bookKey, url: navUrls[navUrls.length - 1] }));
guestFlipOpen.setBookCover('local://photos/g1/a.jpg');
check('guest flipbook cannot write book cover to local storage',
  !!guestFlipOpen.bookKey && !storage['pj_book_covers_v1'],
  JSON.stringify(storage['pj_book_covers_v1']));

// —— 翻页手账：分享/深链里的「杭州市」等全称也能归位到地级市 ——
const fullNameFlip = instantiate(flipbookConfig);
fullNameFlip.onLoad({ countryId: '156', place: '杭州市', countryZh: '中国', provinceCode: '02' });
check('flipbook resolves full prefecture name in shared link',
  fullNameFlip.prefectureName === '杭州' && fullNameFlip.data.place === '杭州' &&
  fullNameFlip.data.totalPhotos === 1 && fullNameFlip.data.pages.length === 3,
  JSON.stringify({ pref: fullNameFlip.prefectureName, place: fullNameFlip.data.place, pages: fullNameFlip.data.pages.length }));

// —— 海报城市模式：分享/深链里的「杭州市」「恩施州」等全称与别名也要归位到地级市，不再显示 0 段旅程 ——
storage[store.KEY] = [
  { id: 'pf1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: ['local://photos/pf1/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 },
  { id: 'pf2', countryId: '156', countryZh: '中国', place: '利川', date: '2025-07-01',
    photos: ['local://photos/pf2/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 }
];
const fullNamePoster = instantiate(posterConfig);
fullNamePoster.onLoad({ countryId: '156', place: '杭州市', countryZh: '中国', provinceCode: '02' });
check('poster resolves full prefecture name in shared link',
  fullNamePoster.data.guest === false && fullNamePoster.data.place === '杭州' &&
  fullNamePoster.data.tripCount === 1 && fullNamePoster.data.photoCount === 1,
  JSON.stringify({ place: fullNamePoster.data.place, trips: fullNamePoster.data.tripCount, photos: fullNamePoster.data.photoCount }));
const aliasPoster = instantiate(posterConfig);
aliasPoster.onLoad({ countryId: '156', place: '恩施州', countryZh: '中国', provinceCode: '12' });
check('poster resolves prefecture alias and includes its districts',
  aliasPoster.data.guest === false && aliasPoster.data.place === '恩施' &&
  aliasPoster.data.tripCount === 1 && aliasPoster.data.photoCount === 1,
  JSON.stringify({ place: aliasPoster.data.place, trips: aliasPoster.data.tripCount, photos: aliasPoster.data.photoCount }));
const guestFullNamePoster = instantiate(posterConfig);
storage[store.KEY] = [];
guestFullNamePoster.onLoad({ countryId: '156', place: '湘西土家族苗族自治州', countryZh: '中国', provinceCode: '11', from: 'share' });
check('guest poster shows short prefecture name for full-name link',
  guestFullNamePoster.data.guest === true && guestFullNamePoster.data.place === '湘西',
  JSON.stringify({ guest: guestFullNamePoster.data.guest, place: guestFullNamePoster.data.place }));

// —— 翻页手账：没有时长的视频不再显示误导性的 0:00 ——
storage[store.KEY] = [
  { id: 'gv', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: [], videos: [{ src: 'local://videos/gv/a.mp4', thumb: '', duration: 0 }], createdAt: 1 }
];
const zeroDurationFlip = instantiate(flipbookConfig);
zeroDurationFlip.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const zeroVideoPage = zeroDurationFlip.data.pages.find((p) => p.type === 'video');
check('flipbook hides 0:00 duration for videos without duration',
  zeroVideoPage && zeroVideoPage.durationText === '', JSON.stringify(zeroVideoPage && zeroVideoPage.durationText));

// —— 翻页手账：自动翻阅时手动点下一页会停掉自动定时器；多指 touchend 不误翻页 ——
const autoFlip = instantiate(flipbookConfig);
autoFlip.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
autoFlip.setData({ autoPlay: true });
autoFlip.autoTimer = setInterval(() => {}, 100000);
autoFlip.nextTap();
check('manual next stops auto play timer',
  autoFlip.data.autoPlay === false && autoFlip.autoTimer === null,
  JSON.stringify({ autoPlay: autoFlip.data.autoPlay, timer: autoFlip.autoTimer }));
if (autoFlip.flipTimer) clearTimeout(autoFlip.flipTimer);
// 自动翻阅中直接返回：卸载时只停定时器，不再对已卸载页面 setData
const unloadAutoFlip = instantiate(flipbookConfig);
unloadAutoFlip.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
unloadAutoFlip.setData({ autoPlay: true });
unloadAutoFlip.autoTimer = setInterval(() => {}, 100000);
let unloadAutoSetData = 0;
const unloadAutoOrigSetData = unloadAutoFlip.setData;
unloadAutoFlip.setData = function (patch, cb) {
  unloadAutoSetData++;
  return unloadAutoOrigSetData.call(this, patch, cb);
};
unloadAutoFlip.onUnload();
check('flipbook unload stops autoplay without setData on unloaded page',
  unloadAutoSetData === 0 && unloadAutoFlip.autoTimer === null,
  JSON.stringify({ setData: unloadAutoSetData, timer: unloadAutoFlip.autoTimer }));
const multiFlip = instantiate(flipbookConfig);
multiFlip.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const multiIndexBefore = multiFlip.data.index;
multiFlip.touchStart = { x: 100, y: 100 };
multiFlip.touchId = 1;
multiFlip.touchMoved = false;
multiFlip.onTouchEnd({
  changedTouches: [{ identifier: 2, clientX: 100, clientY: 100 }],
  touches: [{ identifier: 1, clientX: 100, clientY: 100 }]
});
check('second finger touchend does not flip page while first finger stays down',
  multiFlip.data.index === multiIndexBefore && multiFlip.touchStart !== null,
  JSON.stringify({ index: multiFlip.data.index, touchStart: multiFlip.touchStart }));

// 主手指先抬起、另一根手指仍在屏上：仍是多指手势，不能当成单击翻页
const multiLift = instantiate(flipbookConfig);
multiLift.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const liftIndexBefore = multiLift.data.index;
multiLift.touchStart = { x: 100, y: 100 };
multiLift.touchId = 1;
multiLift.touchMoved = false;
multiLift.onTouchEnd({
  changedTouches: [{ identifier: 1, clientX: 100, clientY: 100 }],
  touches: [{ identifier: 2, clientX: 120, clientY: 100 }]
});
check('first finger touchend while another finger stays down does not flip page',
  multiLift.data.index === liftIndexBefore && multiLift.touchStart === null && multiLift.touchId === null,
  JSON.stringify({ index: multiLift.data.index, touchStart: multiLift.touchStart, touchId: multiLift.touchId }));

// 第二根手指按下时取消当前点按跟踪，主手指随后抬起也不翻页
const multiStart = instantiate(flipbookConfig);
multiStart.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const startIndexBefore = multiStart.data.index;
multiStart.onTouchStart({ touches: [{ identifier: 1, clientX: 100, clientY: 100 }] });
const trackedAfterFirst = multiStart.touchStart !== null;
multiStart.onTouchStart({
  touches: [{ identifier: 1, clientX: 100, clientY: 100 }, { identifier: 2, clientX: 140, clientY: 110 }]
});
multiStart.onTouchEnd({
  changedTouches: [{ identifier: 1, clientX: 100, clientY: 100 }],
  touches: [{ identifier: 2, clientX: 140, clientY: 110 }]
});
check('second finger touchstart cancels tap tracking and lifting first finger does not flip',
  trackedAfterFirst && multiStart.data.index === startIndexBefore && multiStart.touchStart === null &&
    multiStart.touchId === null,
  JSON.stringify({ trackedAfterFirst: trackedAfterFirst, index: multiStart.data.index,
    touchStart: multiStart.touchStart, touchId: multiStart.touchId }));

// 第二根手指按下时，进行中的拖动会弹回而不是被抬起的手指导致翻页
const multiDrag = instantiate(flipbookConfig);
multiDrag.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const dragIndexBefore = multiDrag.data.index;
multiDrag.onTouchStart({ touches: [{ identifier: 1, clientX: 200, clientY: 100 }] });
multiDrag.onTouchMove({ touches: [{ identifier: 1, clientX: 160, clientY: 100 }] });
const dragStarted = multiDrag.dragging === true;
multiDrag.onTouchStart({
  touches: [{ identifier: 1, clientX: 160, clientY: 100 }, { identifier: 2, clientX: 120, clientY: 100 }]
});
multiDrag.onTouchEnd({
  changedTouches: [{ identifier: 1, clientX: 160, clientY: 100 }],
  touches: [{ identifier: 2, clientX: 120, clientY: 100 }]
});
check('second finger touchstart cancels in-progress drag without flipping page',
  dragStarted && multiDrag.data.index === dragIndexBefore && multiDrag.dragging === false && multiDrag.touchStart === null,
  JSON.stringify({ dragStarted: dragStarted, index: multiDrag.data.index, dragging: multiDrag.dragging }));
if (multiDrag.dragTimer) clearTimeout(multiDrag.dragTimer);

// —— 翻页手账：访客结束时返回不跳进会播种示例数据的页面 ——
const origNavigateBack = wx.navigateBack;
const origSwitchTab = wx.switchTab;
const switchedTabs = [];
wx.navigateBack = (opts) => { if (opts && opts.fail) opts.fail(); };
wx.switchTab = (opts) => { if (opts && opts.url) switchedTabs.push(opts.url); };
wx.redirectTo = (opts) => { if (opts && opts.url) navUrls.push(opts.url); };
const guestYearBack = instantiate(flipbookConfig);
guestYearBack.onLoad({ mode: 'year', year: '2025', from: 'share' });
guestYearBack.backToCity();
check('guest year flipbook back falls back to home tab',
  switchedTabs[0] === '/pages/china/index', JSON.stringify(switchedTabs));
const guestPlaceBack = instantiate(flipbookConfig);
guestPlaceBack.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', from: 'share', filterYear: '2025', district: '西湖区' });
const backNavBefore = navUrls.length;
guestPlaceBack.backToCity();
const backUrl = navUrls[navUrls.length - 1];
check('guest place flipbook back fallback keeps visitor mode and filters',
  navUrls.length === backNavBefore + 1 && backUrl.indexOf('from=share') >= 0 &&
  backUrl.indexOf('filterYear=2025') >= 0 && backUrl.indexOf('district=') >= 0,
  backUrl);
wx.redirectTo = undefined;
wx.navigateBack = origNavigateBack;
wx.switchTab = origSwitchTab;

// —— 城市页：地点写成「杭州市西湖区」时自动选中区县，且这条旅程不会被区县筛选筛掉 ——
storage[store.KEY] = [
  { id: 'hz-dist', countryId: '156', countryZh: '中国', place: '杭州市西湖区', date: '2025-08-12',
    photos: [], videos: [], favorites: [], createdAt: 1 }
];
const cityCompound = instantiate(cityConfig);
cityCompound.onLoad({ countryId: '156', place: '杭州市西湖区', countryZh: '中国', provinceCode: '02' });
cityCompound.onShow();
check('city page keeps compound city+district visit under auto-selected district',
  cityCompound.data.activeDistrict === '西湖区' && cityCompound.data.visits.length === 1 &&
  cityCompound.data.place === '杭州',
  JSON.stringify({ district: cityCompound.data.activeDistrict, visits: cityCompound.data.visits.length, place: cityCompound.data.place }));

// —— 城市页：精选筛选下前移/后移按当前可见的相邻照片判断与交换 ——
const sheets = [];
const origActionSheet = wx.showActionSheet;
wx.showActionSheet = (opts) => { sheets.push(opts.itemList); };

storage[store.KEY] = [
  { id: 'fav-actions', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: ['local://photos/a.jpg', 'local://photos/c.jpg', 'local://photos/mid.jpg'],
    favorites: ['local://photos/a.jpg', 'local://photos/c.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const favActions = instantiate(cityConfig);
favActions.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', filter: 'favorites' });
favActions.onShow();
favActions.photoOrderActions({ currentTarget: { dataset: { vindex: 0, index: 1 } } });
const favSheet = sheets[sheets.length - 1] || [];
check('favorites filter hides move-down for last visible favorite',
  favActions.data.visits[0].photos.length === 2 &&
    favSheet.indexOf('前移一张') >= 0 && favSheet.indexOf('后移一张') < 0 && favSheet.indexOf('设为封面') >= 0,
  JSON.stringify(favSheet));

storage[store.KEY] = [
  { id: 'fav-move', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: ['local://photos/a.jpg', 'local://photos/mid.jpg', 'local://photos/c.jpg'],
    favorites: ['local://photos/a.jpg', 'local://photos/c.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const favMove = instantiate(cityConfig);
favMove.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', filter: 'favorites' });
favMove.onShow();
favMove.movePhoto({ currentTarget: { dataset: { vindex: 0, index: 0 } } }, '后移一张');
const favMoved = (storage[store.KEY] || [])[0];
check('favorites filter moves photo past hidden non-favorite',
  favMoved && JSON.stringify(favMoved.photos) ===
    JSON.stringify(['local://photos/c.jpg', 'local://photos/mid.jpg', 'local://photos/a.jpg']),
  favMoved && JSON.stringify(favMoved.photos));

// —— 城市页：raw.cover 不在首位时，第一张照片也能设为封面 ——
storage[store.KEY] = [
  { id: 'cover-way', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: ['local://photos/a.jpg', 'local://photos/b.jpg'], cover: 'local://photos/b.jpg',
    favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const coverPage = instantiate(cityConfig);
coverPage.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
coverPage.onShow();
coverPage.photoOrderActions({ currentTarget: { dataset: { vindex: 0, index: 0 } } });
const coverSheet = sheets[sheets.length - 1] || [];
check('first photo can be set as cover when stored cover is elsewhere',
  coverSheet.indexOf('设为封面') >= 0, JSON.stringify(coverSheet));
coverPage.setPhotoCover({ currentTarget: { dataset: { vindex: 0, index: 0 } } });
const coverStored = (storage[store.KEY] || [])[0];
check('setting first photo as cover writes cover field',
  coverStored && coverStored.cover === 'local://photos/a.jpg',
  coverStored && coverStored.cover);
coverPage.photoOrderActions({ currentTarget: { dataset: { vindex: 0, index: 0 } } });
const coverAgainSheet = sheets[sheets.length - 1] || [];
check('first photo that is already cover does not offer set-cover again',
  coverAgainSheet.indexOf('设为封面') < 0, JSON.stringify(coverAgainSheet));
wx.showActionSheet = origActionSheet;

// —— 城市页批量选择：退出/失败后不残留选中态，部分失败提示准确 ——
const selectVisits = () => [
  { id: 'sel-1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: ['local://photos/a.jpg', 'local://photos/b.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'sel-2', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-11',
    photos: ['local://photos/c.jpg', 'local://photos/d.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const allUnselected = (page) => (page.data.visits || []).every((visit) =>
  (visit.photos || []).every((photo) => !photo.selected));

storage[store.KEY] = selectVisits();
const residueCity = instantiate(cityConfig);
residueCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
residueCity.onShow();
residueCity.enterSelectMode();
residueCity.onPhotoTap({ currentTarget: { dataset: { vindex: 0, index: 0 } } });
residueCity.onShow();
check('reselecting after leaving select mode clears stale selected flags',
  residueCity.data.selectMode === false && residueCity.data.selectionCount === 0 && allUnselected(residueCity),
  JSON.stringify({ selectMode: residueCity.data.selectMode, count: residueCity.data.selectionCount,
    flags: residueCity.data.visits.map((v) => v.photos.map((p) => p.selected)) }));
residueCity.enterSelectMode();
check('entering select mode starts with no photo selected',
  residueCity.data.selectMode === true && residueCity.data.selectionCount === 0 && allUnselected(residueCity));

const origSetStorage = wx.setStorageSync;
let writesLeft = -1;
wx.setStorageSync = function (key, value) {
  if (writesLeft === 0) throw new Error('quota exceeded');
  if (writesLeft > 0) writesLeft--;
  return origSetStorage.call(wx, key, value);
};

storage[store.KEY] = selectVisits();
const partialCity = instantiate(cityConfig);
partialCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
partialCity.onShow();
partialCity.enterSelectMode();
partialCity.onPhotoTap({ currentTarget: { dataset: { vindex: 0, index: 0 } } });
partialCity.onPhotoTap({ currentTarget: { dataset: { vindex: 1, index: 0 } } });
writesLeft = 1;
const partialModalsBefore = modals.length;
partialCity.deleteSelected();
const partialModal = modals[modals.length - 1];
const afterPartial = storage[store.KEY] || [];
const partialFirst = afterPartial.find((v) => v.id === 'sel-1');
const partialSecond = afterPartial.find((v) => v.id === 'sel-2');
check('partial batch delete reports removed and failed counts accurately',
  modals.length === partialModalsBefore + 2 && partialModal.title === '部分照片未删除' &&
    partialModal.content.indexOf('已删除 1 张') >= 0 && partialModal.content.indexOf('其余 1 张') >= 0,
  JSON.stringify(partialModal && { title: partialModal.title, content: partialModal.content }));
check('partial batch delete keeps failed visit untouched',
  partialFirst && partialFirst.photos.length === 1 && partialFirst.photos[0] === 'local://photos/b.jpg' &&
    partialSecond && partialSecond.photos.length === 2,
  JSON.stringify({ first: partialFirst && partialFirst.photos, second: partialSecond && partialSecond.photos }));
check('partial batch delete clears selection state',
  partialCity.data.selectMode === false && partialCity.data.selectionCount === 0 && allUnselected(partialCity),
  JSON.stringify(partialCity.data.visits.map((v) => v.photos.map((p) => p.selected))));

storage[store.KEY] = selectVisits();
const allFailCity = instantiate(cityConfig);
allFailCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
allFailCity.onShow();
allFailCity.enterSelectMode();
allFailCity.onPhotoTap({ currentTarget: { dataset: { vindex: 0, index: 0 } } });
writesLeft = 0;
allFailCity.deleteSelected();
const allFailModal = modals[modals.length - 1];
check('failed batch delete keeps reject modal and clears selection state',
  allFailModal && allFailModal.title === '操作未保存' &&
    allFailCity.data.selectMode === false && allFailCity.data.selectionCount === 0 && allUnselected(allFailCity),
  JSON.stringify({ title: allFailModal && allFailModal.title, selectMode: allFailCity.data.selectMode,
    flags: allFailCity.data.visits.map((v) => v.photos.map((p) => p.selected)) }));
writesLeft = -1;
wx.setStorageSync = origSetStorage;

// —— 仅打开「补充」不改任何内容保存，不把未改动示例写成用户数据 ——
store.reset();
const seedBeforeNoop = JSON.stringify(store.get('seed-cn-beijing'));
const noopAppend = instantiate(addConfig);
noopAppend.onLoad({ visitId: 'seed-cn-beijing' });
noopAppend.save();
const seedAfterNoop = store.get('seed-cn-beijing');
check('no-op append leaves untouched demo untouched',
  store.isUntouchedSeed(seedAfterNoop) && JSON.stringify(seedAfterNoop) === seedBeforeNoop,
  JSON.stringify({ untouched: store.isUntouchedSeed(seedAfterNoop), note: seedAfterNoop && seedAfterNoop.note }));
const editedAppend = instantiate(addConfig);
editedAppend.onLoad({ visitId: 'seed-cn-beijing' });
editedAppend.setData({ note: '我补充的备注' });
editedAppend.save();
check('append with changed note updates demo',
  store.get('seed-cn-beijing').note === '我补充的备注' && !store.isUntouchedSeed(store.get('seed-cn-beijing')));

// —— 只写文字的新旅程不被已有媒体占用卡住 ——
const origStorageUsage = photoUtil.storageUsage;
photoUtil.storageUsage = () => ({ bytes: 195 * 1024 * 1024, photoBytes: 195 * 1024 * 1024, videoBytes: 0 });
storage[store.KEY] = [];
const fullAdd = instantiate(addConfig);
fullAdd.onLoad({});
fullAdd.setData({ place: '文字旅程', note: '只写文字' });
const modalsBeforeFull = modals.length;
fullAdd.save();
const spaceModal = modals.slice(modalsBeforeFull).find((m) => m.title === '本地空间不足');
const fullStored = (storage[store.KEY] || []).find((v) => v.place === '文字旅程');
check('text-only save is not blocked by existing media usage',
  !spaceModal && !!fullStored,
  JSON.stringify({ modal: !!spaceModal, stored: !!fullStored }));
photoUtil.storageUsage = origStorageUsage;

// —— 空间不足弹窗的「关闭原图」只关本次选了媒体的开关，并持久化 ——
const origEstimatePhoto = photoUtil.estimatePhotoBytes;
photoUtil.storageUsage = () => ({ bytes: 150 * 1024 * 1024, photoBytes: 150 * 1024 * 1024, videoBytes: 0 });
// 第二个参数为 true 表示关闭原图后按压缩估算，体积应明显变小
photoUtil.estimatePhotoBytes = (path, compress) => (compress ? 5 * 1024 * 1024 : 50 * 1024 * 1024);
storage.pj_photo_original = true;
storage.pj_video_original = true;
storage[store.KEY] = [];
const modalAdd = instantiate(addConfig);
modalAdd.onLoad({});
modalAdd.setData({ place: '原图测试', photos: ['/tmp/p1.jpg'] });
modalAdd.save();
check('space modal shortcut persists photo switch only',
  modalAdd.data.originalPhoto === false && modalAdd.data.originalVideo === true &&
    storage.pj_photo_original === false && storage.pj_video_original === true &&
    !(storage[store.KEY] || []).some((v) => v.place === '原图测试'),
  JSON.stringify({ photo: modalAdd.data.originalPhoto, video: modalAdd.data.originalVideo,
    storedPhoto: storage.pj_photo_original, storedVideo: storage.pj_video_original }));

// 关闭原图后估算仍超出上限（如 8~100MB 的视频压缩估算不变）时，不再提供必然回到同一弹窗的「关闭原图」
photoUtil.estimatePhotoBytes = (path, compress) => (compress ? 45 * 1024 * 1024 : 50 * 1024 * 1024);
storage.pj_photo_original = true;
storage.pj_video_original = true;
storage[store.KEY] = [];
const modalDeadEnd = instantiate(addConfig);
modalDeadEnd.onLoad({});
modalDeadEnd.setData({ place: '死胡同测试', photos: ['/tmp/p2.jpg'] });
const modalsBeforeDeadEnd = modals.length;
modalDeadEnd.save();
const deadEndModal = modals.slice(modalsBeforeDeadEnd).find((m) => m.title === '本地空间不足');
check('space modal hides compression shortcut when compressed estimate still exceeds limit',
  deadEndModal && deadEndModal.confirmText === '知道了' && deadEndModal.showCancel === false &&
    modalDeadEnd.data.originalPhoto === true && storage.pj_photo_original === true &&
    !(storage[store.KEY] || []).some((v) => v.place === '死胡同测试'),
  JSON.stringify(deadEndModal && { confirmText: deadEndModal.confirmText, showCancel: deadEndModal.showCancel,
    photo: modalDeadEnd.data.originalPhoto }));
photoUtil.estimatePhotoBytes = origEstimatePhoto;
photoUtil.storageUsage = origStorageUsage;
delete storage.pj_photo_original;
delete storage.pj_video_original;

// —— 保存后离开页面：卸载时清掉返回定时器 ——
storage[store.KEY] = [];
const unloadAdd = instantiate(addConfig);
unloadAdd.onLoad({});
unloadAdd.setData({ place: '离页测试' });
unloadAdd.save();
const hadBackTimer = !!unloadAdd.backTimer;
unloadAdd.onUnload();
check('add page unload clears pending back timer',
  hadBackTimer && unloadAdd.backTimer === null && unloadAdd.unloaded === true,
  JSON.stringify({ hadBackTimer, backTimer: unloadAdd.backTimer, unloaded: unloadAdd.unloaded }));

// 选照片/视频期间离开页面：晚到的选择器回调不再更新已卸载页面，也不再弹权限或失败提示
const latePickAdd = instantiate(addConfig);
latePickAdd.onLoad({});
latePickAdd.onUnload();
const lateAddModals = modals.length;
const lateAddToasts = toasts.length;
latePickAdd.handleMediaFail({ errMsg: 'chooseMedia:fail auth deny' });
let lateChoose = null;
wx.chooseMedia = (opts) => { lateChoose = opts; };
latePickAdd.pickPhotos(3);
if (lateChoose && lateChoose.success) lateChoose.success({ tempFiles: [{ tempFilePath: '/tmp/late-photo.jpg' }] });
if (lateChoose && lateChoose.fail) lateChoose.fail({ errMsg: 'chooseMedia:fail auth deny' });
delete wx.chooseMedia;
check('add page picker callbacks after unload do not update page or prompt',
  modals.length === lateAddModals && toasts.length === lateAddToasts && latePickAdd.data.photos.length === 0,
  JSON.stringify({ modals: modals.length - lateAddModals, toasts: toasts.length - lateAddToasts, photos: latePickAdd.data.photos }));

// —— 城市页：地级市名（长沙）不算去过同名区县（长沙县），已访问区县标签与区县筛选一致 ——
storage[store.KEY] = [
  { id: 'cs-city-only', countryId: '156', countryZh: '中国', place: '长沙', date: '2025-08-12',
    photos: ['local://photos/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 }
];
const csOnly = instantiate(cityConfig);
csOnly.onLoad({ countryId: '156', place: '长沙', countryZh: '中国', provinceCode: '43' });
csOnly.onShow();
check('city-level 长沙 visit does not light up 长沙县 chip',
  csOnly.data.visitedDistricts.length === 0 && csOnly.data.visits.length === 1,
  JSON.stringify({ visited: csOnly.data.visitedDistricts, visits: csOnly.data.visits.length }));
csOnly.setDistrict('长沙县');
check('长沙县 filter yields empty state for city-level visit only',
  csOnly.data.visits.length === 0, String(csOnly.data.visits.length));

storage[store.KEY] = [
  { id: 'cs-city', countryId: '156', countryZh: '中国', place: '长沙', date: '2025-08-12',
    photos: ['local://photos/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'cs-county', countryId: '156', countryZh: '中国', place: '长沙县', date: '2025-08-11',
    photos: ['local://photos/b.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const csPage = instantiate(cityConfig);
csPage.onLoad({ countryId: '156', place: '长沙', countryZh: '中国', provinceCode: '43' });
csPage.onShow();
csPage.setDistrict('长沙县');
check('filtering by 长沙县 drops city-level 长沙 visit',
  csPage.data.visits.length === 1 && csPage.data.visits[0].id === 'cs-county' &&
    csPage.data.activeDistrict === '长沙县',
  JSON.stringify(csPage.data.visits.map((v) => v.id)));

// —— 城市页访客空分支：本地旅程删空后不残留已访问区县 ——
storage[store.KEY] = [
  { id: 'guest-reset', countryId: '156', countryZh: '中国', place: '西湖区', provinceCode: '02', prefecture: '杭州', date: '2025-08-12',
    photos: ['local://photos/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 }
];
const guestResetCity = instantiate(cityConfig);
guestResetCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', from: 'share' });
guestResetCity.onShow();
const beforeGuestReset = guestResetCity.data.visitedDistricts.slice();
store.remove('guest-reset');
guestResetCity.onShow();
check('guest empty branch clears stale visited districts',
  beforeGuestReset.indexOf('西湖区') >= 0 && guestResetCity.data.guest === true &&
    guestResetCity.data.visitedDistricts.length === 0,
  JSON.stringify({ before: beforeGuestReset, after: guestResetCity.data.visitedDistricts, guest: guestResetCity.data.guest }));

// —— 城市页年份筛选：异常日期不产生年份选项，也不被年份筛选命中 ——
storage[store.KEY] = [
  { id: 'cy1', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025x-01-01', photos: [], videos: [], createdAt: 3 },
  { id: 'cy2', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2024-02-30', photos: [], videos: [], createdAt: 2 },
  { id: 'cy3', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2023-06-01', photos: [], videos: [], createdAt: 1 }
];
const cityBadYear = instantiate(cityConfig);
cityBadYear.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
cityBadYear.onShow();
check('city year tabs ignore malformed dates',
  JSON.stringify(cityBadYear.data.years) === JSON.stringify(['2023']) && cityBadYear.data.visits.length === 3,
  JSON.stringify({ years: cityBadYear.data.years, visits: cityBadYear.data.visits.length }));
cityBadYear.setData({ activeYear: '2025' });
cityBadYear.load(true);
check('city year filter ignores malformed dates',
  cityBadYear.data.activeYear === 'all',
  JSON.stringify(cityBadYear.data.activeYear));

// —— 恢复备份：新设备上的未改动示例被备份里改过的示例替换 ——
storage[store.KEY] = [];
store.reset();
const backupSeed = store.get('seed-cn-beijing');
const backupText = JSON.stringify(require('../miniprogram/utils/backup.js').buildBackup([
  Object.assign({}, backupSeed, { note: '备份里的备注' })
], Date.now()));
const origGetFs = wx.getFileSystemManager;
wx.getFileSystemManager = () => ({ readFileSync() { return backupText; } });
const backupPage = instantiate(backupConfig);
backupPage.readBackup('/tmp/backup.json');
const restoreModal = modals[modals.length - 1];
const restoredSeed = store.get('seed-cn-beijing');
check('backup restore replaces untouched demo with edited demo',
  restoredSeed && restoredSeed.note === '备份里的备注' && !store.isUntouchedSeed(restoredSeed) &&
    restoreModal && restoreModal.title === '备份已恢复' &&
    restoreModal.content.indexOf('恢复了 1 段改过的示例旅程') >= 0,
  JSON.stringify({ note: restoredSeed && restoredSeed.note,
    modal: restoreModal && { title: restoreModal.title, content: restoreModal.content } }));
wx.getFileSystemManager = origGetFs;

// —— 备份恢复：远程地址 / 临时路径不算本机媒体，恢复时剔除，视频封面也校验 ——
storage[store.KEY] = [];
const remoteBackupText = JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [{
    id: 'remote-media-visit',
    countryId: '156',
    countryZh: '中国',
    place: '杭州',
    date: '2025-05-01',
    photos: ['https://example.com/a.jpg', '/images/seed/coast.jpg'],
    favorites: ['https://example.com/a.jpg'],
    cover: 'https://example.com/a.jpg',
    photoThumbs: { 'https://example.com/a.jpg': 'https://example.com/t.jpg', '/images/seed/coast.jpg': 'http://tmp/thumb.jpg' },
    videos: [{ src: 'local://videos/remote-media-visit/a.mp4', thumb: 'https://example.com/p.jpg', duration: 3 }]
  }]
});
wx.getFileSystemManager = () => ({ readFileSync() { return remoteBackupText; } });
const remoteBackupPage = instantiate(backupConfig);
remoteBackupPage.readBackup('/tmp/backup-remote.json');
wx.getFileSystemManager = origGetFs;
const restoredRemote = store.get('remote-media-visit');
const remoteModal = modals[modals.length - 1];
check('restore drops remote photo paths and keeps bundled/local media',
  restoredRemote &&
    JSON.stringify(restoredRemote.photos) === JSON.stringify(['/images/seed/coast.jpg']) &&
    restoredRemote.cover === '' &&
    restoredRemote.favorites.length === 0 &&
    Object.keys(restoredRemote.photoThumbs).length === 0 &&
    restoredRemote.videos.length === 1 && restoredRemote.videos[0].thumb === '',
  JSON.stringify(restoredRemote && { photos: restoredRemote.photos, cover: restoredRemote.cover,
    thumbs: restoredRemote.photoThumbs, videos: restoredRemote.videos }));
check('restore modal counts dropped remote photo as missing',
  remoteModal && remoteModal.title === '备份已恢复' && remoteModal.content.indexOf('有 1 张照片的文件不在本机') >= 0 &&
    remoteModal.content.indexOf('段视频') < 0,
  JSON.stringify(remoteModal && { title: remoteModal.title, content: remoteModal.content }));

// —— 重复导入同一备份：旅程全被跳过时不再谎称缺失媒体「已从记录中移除」 ——
wx.getFileSystemManager = () => ({ readFileSync() { return remoteBackupText; } });
const remoteAgainPage = instantiate(backupConfig);
remoteAgainPage.readBackup('/tmp/backup-remote-again.json');
wx.getFileSystemManager = origGetFs;
const remoteAgainModal = modals[modals.length - 1];
check('re-importing same backup does not claim missing media was removed',
  remoteAgainModal && remoteAgainModal.title === '没有新的旅程' &&
    remoteAgainModal.content.indexOf('跳过 1 段本机已有的旅程') >= 0 &&
    remoteAgainModal.content.indexOf('已从记录中移除') < 0,
  JSON.stringify(remoteAgainModal && { title: remoteAgainModal.title, content: remoteAgainModal.content }));

// —— 恢复含改过的旧世界版示例的旧备份：转成用户旅程入库，不再触发旧版迁移把 10 段中国版示例补回来 ——
storage[store.KEY] = [];
const legacyTouchedText = JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [{
    id: 'seed-jp-kyoto', countryId: '392', countryZh: '日本', countryEn: 'Japan', place: '京都', date: '2025-08-12',
    note: '我改过的京都', lon: 135.7681, lat: 35.0116, photos: ['/images/seed/bamboo.jpg'], videos: [], createdAt: 1754966400000
  }]
});
wx.getFileSystemManager = () => ({ readFileSync() { return legacyTouchedText; } });
const legacyTouchedPage = instantiate(backupConfig);
legacyTouchedPage.readBackup('/tmp/legacy-touched.json');
wx.getFileSystemManager = origGetFs;
const legacyTouchedModal = modals[modals.length - 1];
const legacyTouchedStored = store.storedVisits();
const legacyTouchedAdopted = legacyTouchedStored[0] || {};
check('restoring edited legacy-world seed does not reseed china demo journeys',
  legacyTouchedModal && legacyTouchedModal.title === '备份已恢复' &&
    legacyTouchedModal.content.indexOf('新增 1 段旅程') >= 0 &&
    legacyTouchedStored.length === 1 &&
    legacyTouchedAdopted.id.indexOf('visit-') === 0 && legacyTouchedAdopted.convertedFromSeed === true &&
    legacyTouchedAdopted.convertedFromId === 'seed-jp-kyoto' && legacyTouchedAdopted.note === '我改过的京都' &&
    store.all().length === 1 && !store.all().some((v) => v.id.indexOf('seed-') === 0),
  JSON.stringify({ modal: legacyTouchedModal && legacyTouchedModal.content,
    stored: legacyTouchedStored.map((v) => [v.id, v.convertedFromId]) }));

// —— 恢复含未改动示例的备份：弹窗把忽略的示例旅程与跳过本机已有旅程分开说明 ——
store.clear();
const skippedSeedBackupText = JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [
    { id: 'seed-cn-beijing', countryId: '156', countryZh: '中国', countryEn: 'China', place: '北京', date: '2025-08-12',
      note: '故宫与胡同', lon: 116.4074, lat: 39.9042,
      photos: ['/images/seed/bamboo.jpg', '/images/seed/leaf.jpg', '/images/seed/fields.jpg'], videos: [], createdAt: 1754966400000 },
    { id: 'own-after-clear-restore', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-05-01', photos: [], videos: [], createdAt: 1 }
  ]
});
wx.getFileSystemManager = () => ({ readFileSync() { return skippedSeedBackupText; } });
const skippedSeedPage = instantiate(backupConfig);
skippedSeedPage.readBackup('/tmp/skipped-seed.json');
wx.getFileSystemManager = origGetFs;
const skippedSeedModal = modals[modals.length - 1];
check('restore notice lists ignored untouched samples instead of claiming they exist locally',
  skippedSeedModal && skippedSeedModal.title === '备份已恢复' &&
    skippedSeedModal.content.indexOf('新增 1 段旅程') >= 0 &&
    skippedSeedModal.content.indexOf('忽略 1 段未改动的示例旅程') >= 0 &&
    skippedSeedModal.content.indexOf('本机已有的旅程') < 0 &&
    store.storedVisits().length === 1 && store.storedVisits()[0].id === 'own-after-clear-restore',
  JSON.stringify(skippedSeedModal && { title: skippedSeedModal.title, content: skippedSeedModal.content }));

// —— 备份恢复：个人资料写入失败时如实提示，不谎报已恢复 ——
const profileFailBackupText = JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [],
  profile: { name: '备份昵称', avatar: '' }
});
wx.getFileSystemManager = () => ({ readFileSync() { return profileFailBackupText; } });
const origSetStorageSync = wx.setStorageSync;
wx.setStorageSync = function (key, value) {
  if (key === 'pj_profile') throw new Error('storage full');
  return origSetStorageSync(key, value);
};
const backupProfileFail = instantiate(backupConfig);
backupProfileFail.readBackup('/tmp/backup-profile-fail.json');
wx.setStorageSync = origSetStorageSync;
wx.getFileSystemManager = origGetFs;
const profileWriteFailModal = modals[modals.length - 1];
check('backup restore reports profile write failure honestly',
  profileWriteFailModal && profileWriteFailModal.content.indexOf('个人资料写入失败') >= 0 &&
    profileWriteFailModal.content.indexOf('个人资料已恢复') < 0 &&
    profileWriteFailModal.content.indexOf('昵称已恢复') < 0,
  JSON.stringify(profileWriteFailModal && profileWriteFailModal.content));

// —— 只恢复了个人资料、没有新增旅程：弹窗标题如实显示「备份已恢复」，不再写「没有新的旅程」 ——
storage[store.KEY] = [];
delete storage['pj_profile'];
const profileOnlyText = JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [],
  profile: { name: '只恢复昵称', avatar: '' }
});
wx.getFileSystemManager = () => ({ readFileSync() { return profileOnlyText; } });
const profileOnlyPage = instantiate(backupConfig);
profileOnlyPage.readBackup('/tmp/backup-profile-only.json');
wx.getFileSystemManager = origGetFs;
const profileOnlyModal = modals[modals.length - 1];
check('restoring only profile reports backup restored in modal title',
  profileOnlyModal && profileOnlyModal.title === '备份已恢复' &&
    profileOnlyModal.content.indexOf('个人资料已恢复') >= 0 &&
    storage['pj_profile'] && storage['pj_profile'].name === '只恢复昵称',
  JSON.stringify({ title: profileOnlyModal && profileOnlyModal.title, content: profileOnlyModal && profileOnlyModal.content }));

// —— 备份里只有默认「旅行者」且无头像：不是自定义资料，本机没保存过资料时不写入、不谎报「个人资料已恢复」 ——
storage[store.KEY] = [];
delete storage['pj_profile'];
const defaultOnlyText = JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [],
  profile: { name: '旅行者', avatar: '' }
});
wx.getFileSystemManager = () => ({ readFileSync() { return defaultOnlyText; } });
const defaultOnlyPage = instantiate(backupConfig);
defaultOnlyPage.readBackup('/tmp/backup-default-profile.json');
wx.getFileSystemManager = origGetFs;
const defaultOnlyModal = modals[modals.length - 1];
check('backup with only default profile does not pretend to restore profile',
  defaultOnlyModal && defaultOnlyModal.title === '没有新的旅程' &&
    defaultOnlyModal.content.indexOf('个人资料') < 0 &&
    storage['pj_profile'] === undefined,
  JSON.stringify({ title: defaultOnlyModal && defaultOnlyModal.title, content: defaultOnlyModal && defaultOnlyModal.content, profile: storage['pj_profile'] }));

// —— 备份恢复：脏昵称/非本机头像路径不覆盖现有资料、不删当前头像 ——
const profileUtilForBackup = require('../miniprogram/utils/profile.js');
const restoreFs = { unlinked: [], existing: ['/userdata/avatar/profile/new.jpg'] };
restoreFs.fs = () => ({
  readFileSync() { return restoreFs.backupText; },
  accessSync(p) {
    if (restoreFs.existing.indexOf(p) < 0) throw new Error('no such file');
  },
  unlink(opts) {
    if (opts && opts.filePath) restoreFs.unlinked.push(opts.filePath);
    if (opts && opts.success) opts.success();
  }
});
wx.getFileSystemManager = restoreFs.fs;
storage[store.KEY] = [];
storage[profileUtilForBackup.KEY] = { name: '阿旅', avatar: 'local://avatar/profile/old.jpg' };
restoreFs.backupText = JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [],
  profile: { name: { bad: true }, avatar: 'local://avatar/profile/new.jpg' }
});
const dirtyNameBackup = instantiate(backupConfig);
dirtyNameBackup.readBackup('/tmp/dirty-profile.json');
const dirtyNameModal = modals[modals.length - 1];
check('backup restore keeps current nickname when backup name is not a string',
  storage[profileUtilForBackup.KEY] &&
    storage[profileUtilForBackup.KEY].name === '阿旅' &&
    storage[profileUtilForBackup.KEY].avatar === 'local://avatar/profile/new.jpg' &&
    dirtyNameModal && dirtyNameModal.content.indexOf('已保留当前昵称') >= 0,
  JSON.stringify({ profile: storage[profileUtilForBackup.KEY], modal: dirtyNameModal && dirtyNameModal.content }));

restoreFs.unlinked.length = 0;
storage[store.KEY] = [];
storage[profileUtilForBackup.KEY] = { name: '阿旅', avatar: 'local://avatar/profile/old.jpg' };
restoreFs.backupText = JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [],
  profile: { name: '备份昵称', avatar: '__proto__' }
});
const junkAvatarBackup = instantiate(backupConfig);
junkAvatarBackup.readBackup('/tmp/junk-avatar.json');
const junkAvatarModal = modals[modals.length - 1];
check('backup restore ignores non-local avatar path and keeps current avatar file',
  storage[profileUtilForBackup.KEY] &&
    storage[profileUtilForBackup.KEY].name === '备份昵称' &&
    storage[profileUtilForBackup.KEY].avatar === 'local://avatar/profile/old.jpg' &&
    restoreFs.unlinked.length === 0 &&
    junkAvatarModal && junkAvatarModal.content.indexOf('备份头像不在本机') >= 0,
  JSON.stringify({ profile: storage[profileUtilForBackup.KEY], unlinked: restoreFs.unlinked, modal: junkAvatarModal && junkAvatarModal.content }));

// —— 备份昵称还是默认「旅行者」但备份方换了头像：本机已自定义昵称时保留本机昵称，只恢复头像 ——
restoreFs.unlinked.length = 0;
storage[store.KEY] = [];
storage[profileUtilForBackup.KEY] = { name: '阿旅', avatar: 'local://avatar/profile/old.jpg' };
restoreFs.backupText = JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [],
  profile: { name: '旅行者', avatar: 'local://avatar/profile/new.jpg' }
});
const defaultNameBackup = instantiate(backupConfig);
defaultNameBackup.readBackup('/tmp/default-name-avatar.json');
const defaultNameModal = modals[modals.length - 1];
check('backup restore keeps custom local nickname when backup only changed avatar',
  storage[profileUtilForBackup.KEY] &&
    storage[profileUtilForBackup.KEY].name === '阿旅' &&
    storage[profileUtilForBackup.KEY].avatar === 'local://avatar/profile/new.jpg' &&
    defaultNameModal && defaultNameModal.content.indexOf('已保留当前昵称') >= 0 &&
    defaultNameModal.content.indexOf('头像已恢复') >= 0,
  JSON.stringify({ profile: storage[profileUtilForBackup.KEY], modal: defaultNameModal && defaultNameModal.content }));

// —— 备份恢复：头像路径指向本机照片目录（文件存在）也不算有效头像，不能把旅程照片写成头像 ——
restoreFs.existing.push('/userdata/photos/visit-x/0.jpg');
restoreFs.unlinked.length = 0;
storage[store.KEY] = [{
  id: 'avatar-guard-visit', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/visit-x/0.jpg'], videos: [], createdAt: 1
}];
storage[profileUtilForBackup.KEY] = { name: '阿旅', avatar: 'local://avatar/profile/old.jpg' };
restoreFs.backupText = JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [],
  profile: { name: '备份昵称', avatar: 'local://photos/visit-x/0.jpg' }
});
const crossDirAvatar = instantiate(backupConfig);
crossDirAvatar.readBackup('/tmp/cross-avatar.json');
const crossAvatarModal = modals[modals.length - 1];
check('backup restore rejects avatar path in photo directory and keeps current avatar',
  storage[profileUtilForBackup.KEY].avatar === 'local://avatar/profile/old.jpg' &&
    storage[profileUtilForBackup.KEY].name === '备份昵称' &&
    restoreFs.unlinked.length === 0 &&
    crossAvatarModal && crossAvatarModal.content.indexOf('备份头像不在本机') >= 0,
  JSON.stringify({ profile: storage[profileUtilForBackup.KEY], unlinked: restoreFs.unlinked, modal: crossAvatarModal && crossAvatarModal.content }));

// —— 本机旧头像是旧版本恢复留下的照片路径时，恢复新头像不能把那段旅程的照片文件删掉 ——
restoreFs.existing.push('/userdata/avatar/profile/next.jpg');
restoreFs.unlinked.length = 0;
storage[store.KEY] = [];
storage[profileUtilForBackup.KEY] = { name: '阿旅', avatar: 'local://photos/visit-old/0.jpg' };
restoreFs.backupText = JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [],
  profile: { name: '阿旅', avatar: 'local://avatar/profile/next.jpg' }
});
const legacyPhotoAvatarBackup = instantiate(backupConfig);
legacyPhotoAvatarBackup.readBackup('/tmp/legacy-photo-avatar.json');
check('backup restore only deletes old avatar when it is an avatar directory file',
  storage[profileUtilForBackup.KEY] &&
    storage[profileUtilForBackup.KEY].avatar === 'local://avatar/profile/next.jpg' &&
    restoreFs.unlinked.length === 0,
  JSON.stringify({ profile: storage[profileUtilForBackup.KEY], unlinked: restoreFs.unlinked }));

// —— 备份导出：离开备份页后分享/复制回调才返回，不再弹提示或写回已卸载页面 ——
const exportFs = { written: '' };
const exportFsObj = () => ({
  mkdirSync() {},
  writeFileSync(p, data) { exportFs.written = data; },
  statSync() { return { size: exportFs.written.length || 1 }; },
  readdirSync() { return []; },
  unlinkSync() {}
});
wx.getFileSystemManager = exportFsObj;
storage[store.KEY] = [{
  id: 'export-1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', photos: [], videos: [], createdAt: 1
}];
let shareOpts = null;
wx.shareFileMessage = (opts) => { shareOpts = opts; };
const bkExportToasts = toasts.length;
const bkExportModals = modals.length;
const exportBackupPage = instantiate(backupConfig);
exportBackupPage.onShow();
exportBackupPage.exportBackup();
exportBackupPage.onUnload();
if (shareOpts && shareOpts.success) shareOpts.success({});
await new Promise((resolve) => setTimeout(resolve, 10));
check('backup export share success after unload does not toast or open modal',
  !!shareOpts && toasts.length === bkExportToasts && modals.length === bkExportModals,
  JSON.stringify({ share: !!shareOpts, toasts: toasts.length - bkExportToasts, modals: modals.length - bkExportModals }));
delete wx.shareFileMessage;
delete storage['pj_last_backup'];
let clipOpts = null;
wx.setClipboardData = (opts) => { clipOpts = opts; };
const bkFallbackModals = modals.length;
const bkFallbackToasts = toasts.length;
const fallbackBackupPage = instantiate(backupConfig);
fallbackBackupPage.onShow();
fallbackBackupPage.exportBackup();
fallbackBackupPage.onUnload();
if (clipOpts && clipOpts.success) clipOpts.success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('backup export clipboard fallback success after unload skips copied modal',
  !!clipOpts && modals.length === bkFallbackModals + 1 && toasts.length === bkFallbackToasts,
  JSON.stringify({ clip: !!clipOpts, modals: modals.length - bkFallbackModals, toasts: toasts.length - bkFallbackToasts }));
delete wx.setClipboardData;
delete storage['pj_last_backup'];
// 选择备份文件期间离开备份页：晚到的成功/失败回调不再读取恢复或弹提示
let chooseFileOpts = null;
wx.chooseMessageFile = (opts) => { chooseFileOpts = opts; };
const bkImportModals = modals.length;
const bkImportToasts = toasts.length;
storage[store.KEY] = [];
const importUnloadPage = instantiate(backupConfig);
importUnloadPage.onShow();
importUnloadPage.importBackup();
importUnloadPage.onUnload();
if (chooseFileOpts && chooseFileOpts.success) chooseFileOpts.success({ tempFiles: [{ path: '/tmp/late-backup.json' }] });
if (chooseFileOpts && chooseFileOpts.fail) chooseFileOpts.fail({ errMsg: 'chooseMessageFile:fail auth deny' });
delete wx.chooseMessageFile;
check('backup import callbacks after unload do not restore or prompt',
  !!chooseFileOpts && modals.length === bkImportModals && toasts.length === bkImportToasts,
  JSON.stringify({ modals: modals.length - bkImportModals, toasts: toasts.length - bkImportToasts }));
wx.getFileSystemManager = origGetFs;
// 异常的上次备份时间戳不能让备份页显示 NaN，也不能中断 onShow
storage['pj_last_backup'] = 'abc';
const bkDirtyTime = instantiate(backupConfig);
bkDirtyTime.onShow();
check('backup page ignores malformed last backup timestamp',
  bkDirtyTime.data.lastBackupText === '还没有备份过' && bkDirtyTime.data.visitCount >= 0,
  JSON.stringify({ text: bkDirtyTime.data.lastBackupText }));
storage['pj_last_backup'] = { bad: true };
const bkObjectTime = instantiate(backupConfig);
bkObjectTime.onShow();
check('backup page ignores object last backup timestamp',
  bkObjectTime.data.lastBackupText === '还没有备份过', JSON.stringify({ text: bkObjectTime.data.lastBackupText }));
storage['pj_last_backup'] = true;
const bkBoolTime = instantiate(backupConfig);
bkBoolTime.onShow();
storage['pj_last_backup'] = 1700000000;
const bkSecondsTime = instantiate(backupConfig);
bkSecondsTime.onShow();
check('backup page ignores boolean and seconds-scale backup timestamps',
  bkBoolTime.data.lastBackupText === '还没有备份过' && bkSecondsTime.data.lastBackupText === '还没有备份过',
  JSON.stringify({ bool: bkBoolTime.data.lastBackupText, seconds: bkSecondsTime.data.lastBackupText }));
delete storage['pj_last_backup'];

// 备份文件本身有效但没有任何旅程记录：恢复弹窗不能是空内容；来自更新版本的备份要提示可能无法完整恢复
storage[store.KEY] = [];
const emptyBackupText = JSON.stringify({ app: 'planet-journal', version: 1, visits: [] });
wx.getFileSystemManager = () => ({ readFileSync() { return emptyBackupText; } });
const emptyBackupPage = instantiate(backupConfig);
emptyBackupPage.readBackup('/tmp/empty-backup.json');
const emptyBackupModal = modals[modals.length - 1];
check('restoring an empty backup shows a non-empty explanation',
  emptyBackupModal && emptyBackupModal.title === '没有新的旅程' &&
    emptyBackupModal.content.indexOf('没有可恢复的旅程') >= 0 &&
    emptyBackupModal.content.indexOf('更新版本') < 0,
  JSON.stringify(emptyBackupModal && { title: emptyBackupModal.title, content: emptyBackupModal.content }));
const newerBackupText = JSON.stringify({
  app: 'planet-journal',
  version: 2,
  visits: [{ id: 'newer-1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-05-01', photos: [], videos: [] }]
});
wx.getFileSystemManager = () => ({ readFileSync() { return newerBackupText; } });
const newerBackupPage = instantiate(backupConfig);
newerBackupPage.readBackup('/tmp/newer-backup.json');
wx.getFileSystemManager = origGetFs;
const newerBackupModal = modals[modals.length - 1];
check('restoring a backup from a newer app version adds a notice',
  newerBackupModal && newerBackupModal.title === '备份已恢复' &&
    newerBackupModal.content.indexOf('新增 1 段旅程') >= 0 &&
    newerBackupModal.content.indexOf('更新版本') >= 0,
  JSON.stringify(newerBackupModal && { title: newerBackupModal.title, content: newerBackupModal.content }));

// —— 全部旅程搜索：地点只记区县时搜地级市/省份全称也能命中，自治州支持短名与「X州」 ——
storage[store.KEY] = [
  { id: 'sq1', countryId: '156', countryZh: '中国', place: '西湖区', provinceCode: '02', prefecture: '杭州', date: '2025-08-12', photos: [], videos: [], createdAt: 3 },
  { id: 'sq2', countryId: '156', countryZh: '中国', place: '恩施土家族苗族自治州', date: '2025-08-11', photos: [], videos: [], createdAt: 2 },
  { id: 'sq3', countryId: '156', countryZh: '中国', place: '苏州', date: '2025-08-10', note: '拙政园', photos: [], videos: [], createdAt: 1 }
];
function journeySearch(q) {
  const page = instantiate(journeysConfig);
  page.onShow();
  page.setData({ query: q });
  page.render();
  return page.data.groups.reduce((acc, g) => acc.concat(g.items.map((i) => i.id)), []);
}
check('journeys search matches prefecture name for district place',
  JSON.stringify(journeySearch('杭州')) === JSON.stringify(['sq1']) &&
    JSON.stringify(journeySearch('杭州市')) === JSON.stringify(['sq1']),
  JSON.stringify({ short: journeySearch('杭州'), full: journeySearch('杭州市') }));
check('journeys search matches province short and full names',
  JSON.stringify(journeySearch('浙江')) === JSON.stringify(['sq1']) &&
    JSON.stringify(journeySearch('浙江省')) === JSON.stringify(['sq1']),
  JSON.stringify({ short: journeySearch('浙江'), full: journeySearch('浙江省') }));
check('journeys search matches autonomous prefecture short name and X州 alias',
  JSON.stringify(journeySearch('恩施')) === JSON.stringify(['sq2']) &&
    JSON.stringify(journeySearch('恩施州')) === JSON.stringify(['sq2']),
  JSON.stringify({ short: journeySearch('恩施'), zhou: journeySearch('恩施州') }));
check('journeys search still matches place and note',
  JSON.stringify(journeySearch('苏州')) === JSON.stringify(['sq3']) &&
    JSON.stringify(journeySearch('拙政园')) === JSON.stringify(['sq3']),
  JSON.stringify({ place: journeySearch('苏州'), note: journeySearch('拙政园') }));
check('journeys search accepts date as displayed on the card (dot / Chinese style)',
  JSON.stringify(journeySearch('2025.08')) === JSON.stringify(['sq1', 'sq2', 'sq3']) &&
    JSON.stringify(journeySearch('2025.8.11')) === JSON.stringify(['sq2']) &&
    JSON.stringify(journeySearch('2025年8月12日')) === JSON.stringify(['sq1']) &&
    JSON.stringify(journeySearch('2025-08-10')) === JSON.stringify(['sq3']),
  JSON.stringify({ month: journeySearch('2025.08'), day: journeySearch('2025.8.11'), cn: journeySearch('2025年8月12日') }));
check('journeys search keeps non-date queries and impossible dates literal',
  JSON.stringify(journeySearch('2025.13')) === JSON.stringify([]) &&
    JSON.stringify(journeySearch('sq')) === JSON.stringify([]) &&
    JSON.stringify(journeySearch('拙政园 2024')) === JSON.stringify([]),
  JSON.stringify({ badMonth: journeySearch('2025.13'), raw: journeySearch('sq'), mixed: journeySearch('拙政园 2024') }));
check('journeys search accepts Chinese year-month without day',
  JSON.stringify(journeySearch('2025年8月')) === JSON.stringify(['sq1', 'sq2', 'sq3']) &&
    JSON.stringify(journeySearch('2025年08月')) === JSON.stringify(['sq1', 'sq2', 'sq3']) &&
    JSON.stringify(journeySearch('2025年12月')) === JSON.stringify([]),
  JSON.stringify({ cnMonth: journeySearch('2025年8月'), padded: journeySearch('2025年08月'), dec: journeySearch('2025年12月') }));
check('journeys search accepts colloquial day suffix 号',
  JSON.stringify(journeySearch('2025年8月12号')) === JSON.stringify(['sq1']) &&
    JSON.stringify(journeySearch('2025.8.11号')) === JSON.stringify(['sq2']),
  JSON.stringify({ cn: journeySearch('2025年8月12号'), dot: journeySearch('2025.8.11号') }));
check('journeys search combines space separated terms with AND',
  JSON.stringify(journeySearch('浙江 西湖')) === JSON.stringify(['sq1']) &&
    JSON.stringify(journeySearch('苏州 拙政园')) === JSON.stringify(['sq3']) &&
    JSON.stringify(journeySearch('苏州 2025.08')) === JSON.stringify(['sq3']) &&
    JSON.stringify(journeySearch('浙江 拙政园')) === JSON.stringify([]) &&
    JSON.stringify(journeySearch('  浙江   西湖  ')) === JSON.stringify(['sq1']),
  JSON.stringify({
    two: journeySearch('浙江 西湖'), noteTerm: journeySearch('苏州 拙政园'),
    dateTerm: journeySearch('苏州 2025.08'), miss: journeySearch('浙江 拙政园'), spaced: journeySearch('  浙江   西湖  ')
  }));
check('journeys search keeps spaced Chinese date terms intact next to keywords',
  JSON.stringify(journeySearch('浙江 2025年8 月')) === JSON.stringify(['sq1']) &&
    JSON.stringify(journeySearch('浙江 2025 年 8 月')) === JSON.stringify(['sq1']) &&
    JSON.stringify(journeySearch('西湖 2025年8 月 12号')) === JSON.stringify(['sq1']) &&
    JSON.stringify(journeySearch('苏州 2025年12 月')) === JSON.stringify([]),
  JSON.stringify({
    spacedMonth: journeySearch('浙江 2025年8 月'), fullSpaced: journeySearch('浙江 2025 年 8 月'),
    spacedDay: journeySearch('西湖 2025年8 月 12号'), miss: journeySearch('苏州 2025年12 月')
  }));
check('journeys search marks whitespace-only query as not filtering',
  (() => {
    const page = instantiate(journeysConfig);
    page.onShow();
    page.setData({ query: '   ' });
    page.render();
    return page.data.total === 3 && page.data.isFiltering === false;
  })());

// —— 全部旅程最近搜索：打开旅程 / 键盘确认 / 离开页面时记下搜索词，点标签可再次搜索，可一键清空 ——
{
  const searchHistory = require('../miniprogram/utils/searchhistory.js');
  delete storage[searchHistory.KEY];
  const page = instantiate(journeysConfig);
  page.onLoad({});
  page.onShow();
  check('journeys loads empty recent searches', Array.isArray(page.data.recentSearches) && page.data.recentSearches.length === 0);
  page.setData({ query: '杭州' });
  page.render();
  const shown = page.data.groups.reduce((acc, g) => acc.concat(g.items), []);
  page.openVisit({ currentTarget: { dataset: { country: '156', place: '杭州', lon: null, lat: null } } });
  check('opening a journey while searching records the query',
    page.data.recentSearches.indexOf('杭州') === 0 && JSON.stringify(searchHistory.all()) === JSON.stringify(['杭州']),
    JSON.stringify({ recent: page.data.recentSearches, stored: searchHistory.all() }));
  page.setData({ query: '苏州 拙政园' });
  page.onConfirm();
  check('confirming a search records the combined query',
    page.data.recentSearches[0] === '苏州 拙政园' && page.data.total === 1,
    JSON.stringify({ recent: page.data.recentSearches, total: page.data.total }));
  page.setData({ query: '   ' });
  page.onHide();
  check('blank query is not recorded on hide', page.data.recentSearches.length === 2, JSON.stringify(page.data.recentSearches));

  const resumed = instantiate(journeysConfig);
  resumed.onLoad({});
  resumed.onShow();
  check('recent searches reload from storage on next open',
    JSON.stringify(resumed.data.recentSearches) === JSON.stringify(['苏州 拙政园', '杭州']),
    JSON.stringify(resumed.data.recentSearches));
  resumed.useRecent({ currentTarget: { dataset: { q: '杭州' } } });
  const hits = resumed.data.groups.reduce((acc, g) => acc.concat(g.items), []);
  check('tapping a recent chip applies the query and filters',
    resumed.data.query === '杭州' && resumed.data.total === 1 && hits[0] && hits[0].id === 'sq1',
    JSON.stringify({ query: resumed.data.query, total: resumed.data.total }));
  resumed.clearQuery();
  check('clearing a non-empty query moves it to the front of history',
    resumed.data.query === '' && resumed.data.recentSearches[0] === '杭州' &&
      JSON.stringify(resumed.data.recentSearches) === JSON.stringify(['杭州', '苏州 拙政园']),
    JSON.stringify(resumed.data.recentSearches));
  resumed.setData({ query: '恩施' });
  resumed.onUnload();
  check('leaving the page records the active query without touching page data',
    searchHistory.all()[0] === '恩施' && resumed.data.recentSearches.indexOf('恩施') < 0,
    JSON.stringify({ stored: searchHistory.all(), recent: resumed.data.recentSearches }));
  const cleared = instantiate(journeysConfig);
  cleared.onLoad({});
  cleared.clearRecent();
  check('clearRecent empties both the chips and storage',
    cleared.data.recentSearches.length === 0 && searchHistory.all().length === 0 && storage[searchHistory.KEY] === undefined);
  delete storage[searchHistory.KEY];
}

// —— 精选城市数口径：区县与城市简称归到同一地级市，归属不到省份的国内地名不算城市 ——
storage[store.KEY] = [
  { id: 'hc1', countryId: '156', countryZh: '中国', place: '西湖区', provinceCode: '02', prefecture: '杭州市', date: '2025-08-12',
    photos: ['local://photos/a.jpg'], favorites: ['local://photos/a.jpg'], photoThumbs: {}, videos: [], createdAt: 4 },
  { id: 'hc2', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-08-11',
    photos: ['local://photos/b.jpg'], favorites: ['local://photos/b.jpg'], photoThumbs: {}, videos: [], createdAt: 3 },
  { id: 'hc3', countryId: '156', countryZh: '中国', place: '苏州', date: '2025-08-10',
    photos: ['local://photos/c.jpg'], favorites: ['local://photos/c.jpg'], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'hc4', countryId: '156', countryZh: '中国', place: '火星基地', date: '2025-08-09',
    photos: ['local://photos/d.jpg'], favorites: ['local://photos/d.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const cityHighlightPage = instantiate(highlightsConfig);
cityHighlightPage.onShow();
check('highlights cityCount merges district/short city names and skips unclassified places',
  cityHighlightPage.data.cityCount === 2 && cityHighlightPage.data.total === 4,
  JSON.stringify({ cityCount: cityHighlightPage.data.cityCount, total: cityHighlightPage.data.total }));

// —— 精选城市数：境外国家编码与国内省份编码相同时不并成一座城市 ——
storage[store.KEY] = [
  { id: 'hcc1', countryId: '156', countryZh: '中国', place: '南昌', date: '2025-08-12',
    photos: ['local://photos/g1.jpg'], favorites: ['local://photos/g1.jpg'], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'hcc2', countryId: '03', countryZh: '澳大利亚', place: '悉尼', date: '2025-08-11',
    photos: ['local://photos/g2.jpg'], favorites: ['local://photos/g2.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const codeCollideHighlights = instantiate(highlightsConfig);
codeCollideHighlights.onShow();
check('highlights cityCount keeps foreign countryId equal to a province code separate',
  codeCollideHighlights.data.cityCount === 2 && codeCollideHighlights.data.total === 2,
  JSON.stringify({ cityCount: codeCollideHighlights.data.cityCount, total: codeCollideHighlights.data.total }));

// —— 精选城市数：只填省名（浙江/台湾）与境外未填地点的旅程不算城市 ——
storage[store.KEY] = [
  { id: 'hp1', countryId: '156', countryZh: '中国', place: '浙江', date: '2025-08-12',
    photos: ['local://photos/e.jpg'], favorites: ['local://photos/e.jpg'], photoThumbs: {}, videos: [], createdAt: 3 },
  { id: 'hp2', countryId: '156', countryZh: '中国', place: '台湾', date: '2025-08-11',
    photos: ['local://photos/f.jpg'], favorites: ['local://photos/f.jpg'], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'hp3', countryId: '392', countryZh: '日本', place: '', date: '2025-08-10',
    photos: ['local://photos/g.jpg'], favorites: ['local://photos/g.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const provinceOnlyHighlightPage = instantiate(highlightsConfig);
provinceOnlyHighlightPage.onShow();
check('highlights cityCount skips province-only Chinese trips and foreign trips without place',
  provinceOnlyHighlightPage.data.cityCount === 0 && provinceOnlyHighlightPage.data.total === 3,
  JSON.stringify({ cityCount: provinceOnlyHighlightPage.data.cityCount, total: provinceOnlyHighlightPage.data.total }));

// —— 个人资料页：返回定时器随卸载清理、成功后拦截重复提交、保存失败只清理本次新复制进来的头像 ——
const profileUtil = require('../miniprogram/utils/profile.js');
require('../miniprogram/pages/profile/index.js');
const profileConfig = capturedPages.pop();
const profileFs = { copied: [], unlinked: [] };
const origProfileFs = wx.getFileSystemManager;
wx.getFileSystemManager = () => ({
  mkdirSync() {},
  accessSync() {},
  statSync() { return { size: 0, isDirectory: false }; },
  copyFile(opts) {
    profileFs.copied.push(opts.destPath);
    if (opts.success) opts.success({});
  },
  unlink(opts) {
    profileFs.unlinked.push(opts.filePath);
    if (opts.success) opts.success();
  },
  rmdirSync() {}
});
const origProfileSetStorage = wx.setStorageSync;

// 先等前面测试里排队的返回定时器全部触发，避免干扰下面的导航计数
await new Promise((resolve) => setTimeout(resolve, 800));
storage[profileUtil.KEY] = { name: '阿旅', avatar: '' };
const profileKeep = instantiate(profileConfig);
profileKeep.onLoad({});
profileKeep.setData({ name: '小星' });
profileKeep.save();
const profileDrop = instantiate(profileConfig);
profileDrop.onLoad({});
profileDrop.setData({ name: '离页' });
profileDrop.save();
await new Promise((resolve) => setTimeout(resolve, 40));
const keepHadTimer = !!profileKeep.backTimer;
const dropHadTimer = !!profileDrop.backTimer;
check('profile save writes storage and schedules back timer',
  keepHadTimer && dropHadTimer && storage[profileUtil.KEY].name === '离页' && profileDrop.submitted === true,
  JSON.stringify({ keepHadTimer, dropHadTimer, stored: storage[profileUtil.KEY] }));
profileKeep.setData({ name: '重复提交' });
profileKeep.doSave();
check('profile save blocks duplicate submit after success',
  profileKeep.submitted === true && storage[profileUtil.KEY].name === '离页',
  JSON.stringify({ submitted: profileKeep.submitted, stored: storage[profileUtil.KEY] }));
const navBeforeProfile = backNavs.length;
profileDrop.onUnload();
check('profile unload clears pending back timer',
  profileDrop.backTimer === null && profileDrop.unloaded === true,
  JSON.stringify({ backTimer: profileDrop.backTimer, unloaded: profileDrop.unloaded }));
await new Promise((resolve) => setTimeout(resolve, 700));
check('unloaded profile page does not navigate back again',
  backNavs.length === navBeforeProfile + 1,
  JSON.stringify({ added: backNavs.length - navBeforeProfile }));
// 头像选择失败原因若是隐私拒绝，按「选择头像」弹说明，而不是泛泛的头像失败提示
profileKeep.onChooseAvatarError({ detail: { errno: 104 } });
const avatarDeniedModal = modals[modals.length - 1];
check('profile avatar privacy denial explains with avatar copy',
  !!avatarDeniedModal && avatarDeniedModal.title === '需要同意隐私保护' &&
    avatarDeniedModal.content.indexOf('选择头像') >= 0,
  JSON.stringify(avatarDeniedModal && avatarDeniedModal.content));

// 保存失败：新头像清理掉、旧头像保留；原本没有头像时也不能留下孤儿文件
wx.setStorageSync = function (key, value) {
  if (key === profileUtil.KEY) throw new Error('quota exceeded');
  return origProfileSetStorage(key, value);
};
profileFs.unlinked.length = 0;
storage[profileUtil.KEY] = { name: '阿旅', avatar: 'local://avatar/profile/0_old.png' };
const profileFail = instantiate(profileConfig);
profileFail.onLoad({});
profileFail.onChooseAvatar({ detail: { avatarUrl: '/tmp/new-avatar.png' } });
profileFail.save();
await new Promise((resolve) => setTimeout(resolve, 60));
const profileFailModal = modals[modals.length - 1];
check('failed profile save removes new avatar and keeps old avatar',
  profileFs.unlinked.length === 1 &&
    profileFs.unlinked[0].indexOf('/userdata/avatar/profile/0_') === 0 &&
    profileFs.unlinked[0] !== '/userdata/avatar/profile/0_old.png' &&
    storage[profileUtil.KEY].avatar === 'local://avatar/profile/0_old.png' &&
    profileFail.data.avatarRaw === 'local://avatar/profile/0_old.png' &&
    profileFailModal && profileFailModal.title === '保存失败',
  JSON.stringify({ unlinked: profileFs.unlinked, stored: storage[profileUtil.KEY], modal: profileFailModal && profileFailModal.title }));

profileFs.unlinked.length = 0;
storage[profileUtil.KEY] = { name: '阿旅', avatar: '' };
const profileFailFresh = instantiate(profileConfig);
profileFailFresh.onLoad({});
profileFailFresh.onChooseAvatar({ detail: { avatarUrl: '/tmp/new-avatar-2.png' } });
profileFailFresh.save();
await new Promise((resolve) => setTimeout(resolve, 60));
check('failed profile save without old avatar still removes orphan new avatar',
  profileFs.unlinked.length === 1 && profileFs.unlinked[0].indexOf('/userdata/avatar/profile/0_') === 0 &&
    storage[profileUtil.KEY].avatar === '',
  JSON.stringify({ unlinked: profileFs.unlinked, stored: storage[profileUtil.KEY] }));
wx.setStorageSync = origProfileSetStorage;
// 旧头像路径不是 avatar/ 目录文件（旧版本/损坏数据留下的照片路径）时，更换头像不删除原文件
profileFs.unlinked.length = 0;
storage[profileUtil.KEY] = { name: '阿旅', avatar: 'local://photos/visit-old/0.jpg' };
const profileLegacyAvatar = instantiate(profileConfig);
profileLegacyAvatar.onLoad({});
profileLegacyAvatar.onChooseAvatar({ detail: { avatarUrl: '/tmp/new-avatar-3.png' } });
profileLegacyAvatar.save();
await new Promise((resolve) => setTimeout(resolve, 60));
check('profile save does not delete old non-avatar file when replacing avatar',
  profileFs.unlinked.length === 0 &&
    storage[profileUtil.KEY].avatar.indexOf('local://avatar/profile/') === 0 &&
    profileLegacyAvatar.data.avatarRaw === storage[profileUtil.KEY].avatar,
  JSON.stringify({ unlinked: profileFs.unlinked, stored: storage[profileUtil.KEY] }));
profileLegacyAvatar.onUnload();
// 保存进行中（头像复制尚未完成）：新的头像选择、移除头像与改昵称被忽略，不会在保存完成后被清掉或覆盖
let pendingBusyCopy = null;
wx.getFileSystemManager = () => ({
  mkdirSync() {},
  accessSync() {},
  statSync() { return { size: 0, isDirectory: false }; },
  copyFile(opts) { pendingBusyCopy = opts; },
  unlink(opts) { if (opts && opts.success) opts.success(); },
  rmdirSync() {}
});
storage[profileUtil.KEY] = { name: '阿旅', avatar: '' };
const profileBusy = instantiate(profileConfig);
profileBusy.onLoad({});
profileBusy.onChooseAvatar({ detail: { avatarUrl: '/tmp/new-avatar-busy.png' } });
profileBusy.save();
await new Promise((resolve) => setTimeout(resolve, 0));
const busyBefore = { saving: profileBusy.saving, name: profileBusy.data.name, temp: profileBusy.data.avatarTemp };
profileBusy.onChooseAvatar({ detail: { avatarUrl: '/tmp/new-avatar-busy-2.png' } });
profileBusy.removeAvatar();
profileBusy.onName({ detail: { value: '保存中乱改' } });
const busyAfter = {
  saving: profileBusy.saving,
  name: profileBusy.data.name,
  temp: profileBusy.data.avatarTemp,
  removed: !!profileBusy.data.avatarRemoved,
  avatar: profileBusy.data.avatar
};
if (pendingBusyCopy && pendingBusyCopy.success) pendingBusyCopy.success({});
await new Promise((resolve) => setTimeout(resolve, 40));
check('profile ignores avatar/name edits while saving',
  busyBefore.saving === true && busyBefore.name === '阿旅' && busyBefore.temp === '/tmp/new-avatar-busy.png' &&
    busyAfter.name === '阿旅' && busyAfter.temp === '/tmp/new-avatar-busy.png' && busyAfter.removed === false &&
    busyAfter.avatar === '/tmp/new-avatar-busy.png' &&
    storage[profileUtil.KEY].name === '阿旅' &&
    storage[profileUtil.KEY].avatar.indexOf('local://avatar/profile/') === 0 &&
    profileBusy.data.avatarTemp === '' && profileBusy.data.avatarRaw === storage[profileUtil.KEY].avatar,
  JSON.stringify({ before: busyBefore, after: busyAfter, stored: storage[profileUtil.KEY] }));
profileBusy.onUnload();
wx.getFileSystemManager = origProfileFs;

// —— 照片备注 / 缩略图映射：恢复备份带来的 __proto__ 照片路径在写备注、删除、批量删除与补充照片时不丢键 ——
const protoMediaVisit = () => ({
  id: 'proto-media',
  countryId: '156',
  countryZh: '中国',
  place: '杭州',
  date: '2025-08-12',
  photos: ['__proto__', 'local://photos/b.jpg'],
  photoNotes: JSON.parse('{"__proto__":"旧备注","local://photos/b.jpg":"另一张"}'),
  photoThumbs: JSON.parse('{"__proto__":"local://photos/t0.jpg","local://photos/b.jpg":"local://photos/tb.jpg"}'),
  favorites: [],
  videos: [],
  createdAt: 2
});
const hasOwn = (obj, key) => !!obj && Object.prototype.hasOwnProperty.call(obj, key);
const protoMapsPreserved = (visit) => visit &&
  JSON.stringify(visit.photos) === JSON.stringify(['__proto__']) &&
  hasOwn(visit.photoNotes, '__proto__') && visit.photoNotes['__proto__'] === '旧备注' &&
  !hasOwn(visit.photoNotes, 'local://photos/b.jpg') &&
  hasOwn(visit.photoThumbs, '__proto__') && visit.photoThumbs['__proto__'] === 'local://photos/t0.jpg' &&
  !hasOwn(visit.photoThumbs, 'local://photos/b.jpg');

const origEditableModal = wx.showModal;
wx.showModal = (opts) => {
  modals.push(opts);
  if (opts && opts.success) opts.success({ confirm: true, content: opts.editable ? ' 新备注 ' : '' });
};
storage[store.KEY] = [protoMediaVisit()];
const protoNotePage = instantiate(cityConfig);
protoNotePage.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
protoNotePage.onShow();
protoNotePage.editPhotoNote({ currentTarget: { dataset: { vindex: 0, index: 0 } } });
wx.showModal = origEditableModal;
const noteModal = modals[modals.length - 1];
const noteStored = (storage[store.KEY] || [])[0];
check('editPhotoNote reads existing note for prototype-key photo path',
  noteModal && noteModal.editable && noteModal.content === '旧备注',
  JSON.stringify(noteModal && { editable: noteModal.editable, content: noteModal.content }));
check('editPhotoNote saves note on prototype-key photo path and keeps other maps',
  noteStored && hasOwn(noteStored.photoNotes, '__proto__') && noteStored.photoNotes['__proto__'] === '新备注' &&
    noteStored.photoNotes['local://photos/b.jpg'] === '另一张' &&
    hasOwn(noteStored.photoThumbs, '__proto__') && noteStored.photoThumbs['__proto__'] === 'local://photos/t0.jpg' &&
    noteStored.photoThumbs['local://photos/b.jpg'] === 'local://photos/tb.jpg',
  JSON.stringify(noteStored && { notes: Object.keys(noteStored.photoNotes || {}), thumbs: Object.keys(noteStored.photoThumbs || {}) }));

storage[store.KEY] = [protoMediaVisit()];
const protoRemovePage = instantiate(cityConfig);
protoRemovePage.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
protoRemovePage.onShow();
protoRemovePage.removeMedia({ currentTarget: { dataset: { vindex: 0, index: 1 } } });
const removedStored = (storage[store.KEY] || [])[0];
check('removeMedia keeps prototype-key note/thumb entries when deleting another photo',
  protoMapsPreserved(removedStored),
  JSON.stringify(removedStored && { photos: removedStored.photos, notes: Object.keys(removedStored.photoNotes || {}), thumbs: Object.keys(removedStored.photoThumbs || {}) }));

storage[store.KEY] = [protoMediaVisit()];
const protoBatchPage = instantiate(cityConfig);
protoBatchPage.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
protoBatchPage.onShow();
protoBatchPage.enterSelectMode();
protoBatchPage.onPhotoTap({ currentTarget: { dataset: { vindex: 0, index: 1 } } });
protoBatchPage.deleteSelected();
const batchStored = (storage[store.KEY] || [])[0];
check('batch delete keeps prototype-key note/thumb entries when removing another photo',
  protoMapsPreserved(batchStored),
  JSON.stringify(batchStored && { photos: batchStored.photos, notes: Object.keys(batchStored.photoNotes || {}), thumbs: Object.keys(batchStored.photoThumbs || {}) }));

storage[store.KEY] = [{
  id: 'proto-append',
  countryId: '156',
  countryZh: '中国',
  place: '杭州',
  date: '2025-08-12',
  photos: ['__proto__'],
  photoNotes: JSON.parse('{"__proto__":"旧备注"}'),
  photoThumbs: JSON.parse('{"__proto__":"local://photos/t0.jpg"}'),
  favorites: [],
  videos: [],
  createdAt: 2
}];
const origSavePhotoSet = photoUtil.savePhotoSet;
photoUtil.savePhotoSet = () => Promise.resolve({ src: 'local://photos/new/0.jpg', thumb: 'local://photos/new/0_thumb.jpg' });
const protoAppend = instantiate(addConfig);
protoAppend.onLoad({ visitId: encodeURIComponent('proto-append') });
protoAppend.setData({ photos: ['/tmp/new-photo.jpg'] });
protoAppend.save();
await new Promise((resolve) => setTimeout(resolve, 20));
protoAppend.onUnload();
photoUtil.savePhotoSet = origSavePhotoSet;
const appended = (storage[store.KEY] || [])[0];
check('append mode keeps prototype-key thumb while merging new photo thumb',
  appended && JSON.stringify(appended.photos) === JSON.stringify(['__proto__', 'local://photos/new/0.jpg']) &&
    hasOwn(appended.photoThumbs, '__proto__') && appended.photoThumbs['__proto__'] === 'local://photos/t0.jpg' &&
    appended.photoThumbs['local://photos/new/0.jpg'] === 'local://photos/new/0_thumb.jpg' &&
    hasOwn(appended.photoNotes, '__proto__') && appended.photoNotes['__proto__'] === '旧备注',
  JSON.stringify(appended && { photos: appended.photos, thumbs: Object.keys(appended.photoThumbs || {}) }));

// 补充模式遇到异常媒体数组：上限与计数只算有效条目，保存时顺带清理脏条目
storage[store.KEY] = [{
  id: 'append-dirty-media', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: [null, '', 'local://photos/ad.jpg'], photoThumbs: {}, favorites: [],
  videos: [null, { src: 'local://videos/ad.mp4', thumb: '' }], createdAt: 1
}];
const appendDirtyMedia = instantiate(addConfig);
appendDirtyMedia.onLoad({ visitId: 'append-dirty-media' });
check('add append mode counts only valid existing media',
  appendDirtyMedia.data.existingPhotoCount === 1 && appendDirtyMedia.data.existingVideoCount === 1 &&
    appendDirtyMedia.data.photoLimit === 199 && appendDirtyMedia.data.videoLimit === 11,
  JSON.stringify({ photos: appendDirtyMedia.data.existingPhotoCount, videos: appendDirtyMedia.data.existingVideoCount,
    photoLimit: appendDirtyMedia.data.photoLimit, videoLimit: appendDirtyMedia.data.videoLimit }));
appendDirtyMedia.setData({ note: '补充备注' });
appendDirtyMedia.save();
await new Promise((resolve) => setTimeout(resolve, 20));
appendDirtyMedia.onUnload();
const appendDirtyStored = (storage[store.KEY] || [])[0];
check('add append save drops dirty media elements while keeping valid ones',
  appendDirtyStored && JSON.stringify(appendDirtyStored.photos) === JSON.stringify(['local://photos/ad.jpg']) &&
    JSON.stringify(appendDirtyStored.videos) === JSON.stringify([{ src: 'local://videos/ad.mp4', thumb: '' }]) &&
    appendDirtyStored.note === '补充备注',
  JSON.stringify(appendDirtyStored && { photos: appendDirtyStored.photos, videos: appendDirtyStored.videos, note: appendDirtyStored.note }));

// —— 省份页方位筛选计数：省直辖县级单位也计入筛选后的城市数，与筛选 chip 计数一致 ——
delete storage[store.KEY];
const hubeiProvince = instantiate(provinceConfig);
hubeiProvince.onLoad({ code: '12', from: 'share' });
hubeiProvince.onShow();
const hubeiWest = (hubeiProvince.data.directionOptions || []).find((d) => d.id === 'west');
hubeiProvince.selectDirection({ currentTarget: { dataset: { id: 'west' } } });
check('province direction filter count includes direct-administered units',
  hubeiProvince.data.activeDirection === 'west' && hubeiWest && hubeiProvince.data.filteredCount === hubeiWest.count &&
    hubeiProvince.data.filteredCount === hubeiProvince.data.visibleCities.length + hubeiProvince.data.visibleDirectCities.length &&
    hubeiProvince.data.visibleDirectCities.length === 4,
  JSON.stringify({ option: hubeiWest && hubeiWest.count, filteredCount: hubeiProvince.data.filteredCount,
    cities: hubeiProvince.data.visibleCities.length, direct: hubeiProvince.data.visibleDirectCities.length }));
const hainanProvince = instantiate(provinceConfig);
hainanProvince.onLoad({ code: '31', from: 'share' });
hainanProvince.onShow();
const hainanSouthwest = (hainanProvince.data.directionOptions || []).find((d) => d.id === 'southwest');
hainanProvince.selectDirection({ currentTarget: { dataset: { id: 'southwest' } } });
check('hainan southwest filter count matches chip count with county-level units',
  hainanProvince.data.filteredCount === hainanSouthwest.count &&
    hainanProvince.data.filteredCount === hainanProvince.data.visibleCities.length + hainanProvince.data.visibleDirectCities.length &&
    hainanProvince.data.visibleDirectCities.length === 8,
  JSON.stringify({ option: hainanSouthwest && hainanSouthwest.count, filteredCount: hainanProvince.data.filteredCount,
    cities: hainanProvince.data.visibleCities.length, direct: hainanProvince.data.visibleDirectCities.length }));
hubeiProvince.selectDirection({ currentTarget: { dataset: { id: 'all' } } });
check('province all-direction filtered count equals total city count',
  hubeiProvince.data.filteredCount === hubeiProvince.data.cityTotal,
  JSON.stringify({ filteredCount: hubeiProvince.data.filteredCount, cityTotal: hubeiProvince.data.cityTotal }));

// —— 省份页省直辖县级单位卡片光晕阴影依赖模板里的 region.glow，页面数据必须下发 ——
const regionUtil = require('../miniprogram/utils/china.js');
check('province page provides region glow used by direct-administered unit cards',
  hubeiProvince.data.region.glow === regionUtil.regionOf('12').glow && /^rgba\(/.test(hubeiProvince.data.region.glow) &&
    provinceConfig.data.region.glow === regionUtil.regionOf('22').glow,
  JSON.stringify({ loaded: hubeiProvince.data.region.glow, fallback: provinceConfig.data.region.glow }));

// —— 省份页：省份不存在时的自动返回定时器随卸载清理 ——
const badProvinceKeep = instantiate(provinceConfig);
badProvinceKeep.onLoad({ code: 'XX' });
badProvinceKeep.onShow();
const badProvinceDrop = instantiate(provinceConfig);
badProvinceDrop.onLoad({ code: 'XX' });
badProvinceDrop.onShow();
const badProvinceDropHadTimer = !!badProvinceDrop.backTimer;
const navBeforeProvince = backNavs.length;
badProvinceDrop.onUnload();
check('province unload clears pending back timer',
  badProvinceDropHadTimer && badProvinceDrop.backTimer === null && badProvinceDrop.unloaded === true,
  JSON.stringify({ hadTimer: badProvinceDropHadTimer, backTimer: badProvinceDrop.backTimer, unloaded: badProvinceDrop.unloaded }));
await new Promise((resolve) => setTimeout(resolve, 700));
check('only the still-open invalid province page navigates back',
  backNavs.length === navBeforeProvince + 1,
  JSON.stringify({ added: backNavs.length - navBeforeProvince }));

// —— 省份页：缺少 code 参数时不留空白页，提示省份不存在并安排返回 ——
const noCodeProvince = instantiate(provinceConfig);
noCodeProvince.onLoad({});
noCodeProvince.onShow();
const noCodeProvinceToast = toasts[toasts.length - 1];
const noCodeProvinceHadTimer = !!noCodeProvince.backTimer;
noCodeProvince.onUnload();
check('province page without code shows not-found toast and schedules back',
  noCodeProvinceToast && noCodeProvinceToast.title === '省份不存在' && noCodeProvinceHadTimer &&
    noCodeProvince.backTimer === null,
  JSON.stringify({ toast: noCodeProvinceToast && noCodeProvinceToast.title, hadTimer: noCodeProvinceHadTimer }));

// —— 城市分享页进入翻页手账/海报时保留访客身份，不混入未改动的示例旅程 ——
store.reset();
storage[store.KEY].push({
  id: 'share-own-hz', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/hz.jpg'], videos: [], photoThumbs: {}, createdAt: 9
});
delete storage['pj_last_book_v1'];
const shareCity = instantiate(cityConfig);
shareCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', from: 'share' });
shareCity.onShow();
const shareCityNavBefore = navUrls.length;
shareCity.goFlipbook();
shareCity.goPoster();
const shareCityFlipUrl = navUrls[shareCityNavBefore];
const shareCityPosterUrl = navUrls[shareCityNavBefore + 1];
check('shared city page passes visitor mode to flipbook and poster',
  shareCity.data.visits.length === 1 &&
    !!shareCityFlipUrl && shareCityFlipUrl.indexOf('from=share') >= 0 &&
    !!shareCityPosterUrl && shareCityPosterUrl.indexOf('from=share') >= 0,
  JSON.stringify({ visits: shareCity.data.visits.length, flip: shareCityFlipUrl, poster: shareCityPosterUrl }));
const shareCityQuery = {};
if (shareCityFlipUrl) {
  shareCityFlipUrl.slice(shareCityFlipUrl.indexOf('?') + 1).split('&').forEach((pair) => {
    const eq = pair.indexOf('=');
    if (eq > 0) shareCityQuery[pair.slice(0, eq)] = decodeURIComponent(pair.slice(eq + 1));
  });
}
const shareCityFlip = instantiate(flipbookConfig);
shareCityFlip.onLoad(shareCityQuery);
check('shared city flipbook stays in guest mode and hides demo seed',
  shareCityFlip.data.fromShare === true && shareCityFlip.data.pages.length === 3 &&
    storage['pj_last_book_v1'] === undefined,
  JSON.stringify({ fromShare: shareCityFlip.data.fromShare, pages: shareCityFlip.data.pages.length,
    lastBook: storage['pj_last_book_v1'] }));

// —— 访客只读口径：未改动的示例旅程照常隐藏，改过的示例旅程属于用户数据照常显示 ——
delete storage['pj_last_book_v1'];
const visitorUntouchedSeed = {
  id: 'seed-cn-beijing', countryId: '156', countryZh: '中国', countryEn: 'China', place: '北京',
  date: '2025-08-12', note: '故宫与胡同', lon: 116.4074, lat: 39.9042,
  photos: ['/images/seed/bamboo.jpg', '/images/seed/leaf.jpg', '/images/seed/fields.jpg'],
  createdAt: 1754966400000
};
const visitorEditedSeed = Object.assign({}, visitorUntouchedSeed, { favorites: ['/images/seed/bamboo.jpg'] });
storage[store.KEY] = [JSON.parse(JSON.stringify(visitorUntouchedSeed))];
const visitorGuestJourneys = instantiate(journeysConfig);
visitorGuestJourneys.onLoad({ from: 'share' });
visitorGuestJourneys.onShow();
check('shared journeys still hides untouched example journeys',
  visitorGuestJourneys.data.total === 0 && visitorGuestJourneys.data.guest === true,
  JSON.stringify({ total: visitorGuestJourneys.data.total, guest: visitorGuestJourneys.data.guest }));
storage[store.KEY] = [JSON.parse(JSON.stringify(visitorEditedSeed))];
const visitorStoredBefore = JSON.stringify(storage[store.KEY]);
const visitorEditedJourneys = instantiate(journeysConfig);
visitorEditedJourneys.onLoad({ from: 'share' });
visitorEditedJourneys.onShow();
check('shared journeys includes user-edited example journeys',
  visitorEditedJourneys.data.total === 1 && visitorEditedJourneys.data.guest === false &&
  visitorEditedJourneys.data.groups[0] && visitorEditedJourneys.data.groups[0].items[0].isDemo === false,
  JSON.stringify({ total: visitorEditedJourneys.data.total, guest: visitorEditedJourneys.data.guest }));
const visitorEditedChina = instantiate(chinaConfig);
visitorEditedChina.onLoad({ from: 'share' });
visitorEditedChina.onShow();
check('shared china map counts user-edited example journeys',
  visitorEditedChina.data.visitedProvinceCount === 1 && visitorEditedChina.data.visitedCityCount === 1,
  JSON.stringify({ provinces: visitorEditedChina.data.visitedProvinceCount, cities: visitorEditedChina.data.visitedCityCount }));
const visitorEditedCalendar = instantiate(calendarConfig);
visitorEditedCalendar.onLoad({ from: 'share' });
visitorEditedCalendar.onShow();
check('shared calendar shows user-edited example journeys',
  visitorEditedCalendar.data.hasData === true && visitorEditedCalendar.data.years.join(',') === '2025',
  JSON.stringify({ hasData: visitorEditedCalendar.data.hasData, years: visitorEditedCalendar.data.years }));
const visitorEditedBooks = instantiate(booksConfig);
visitorEditedBooks.onLoad({ from: 'share' });
visitorEditedBooks.onShow();
check('shared books shelf shows user-edited example journeys',
  visitorEditedBooks.data.allCount === 1 && visitorEditedBooks.data.books[0] && visitorEditedBooks.data.books[0].name === '北京',
  JSON.stringify({ allCount: visitorEditedBooks.data.allCount, names: visitorEditedBooks.data.books.map((b) => b.name) }));
const visitorEditedInsights = instantiate(insightsConfig);
visitorEditedInsights.onLoad({ from: 'share' });
visitorEditedInsights.onShow();
check('shared insights counts user-edited example journeys',
  visitorEditedInsights.data.stats.journeys === 1 && visitorEditedInsights.data.hasData === true,
  JSON.stringify({ journeys: visitorEditedInsights.data.stats.journeys, hasData: visitorEditedInsights.data.hasData }));
const visitorEditedCity = instantiate(cityConfig);
visitorEditedCity.onLoad({ countryId: '156', place: '北京', countryZh: '中国', provinceCode: '22', from: 'share' });
visitorEditedCity.onShow();
check('shared city page shows user-edited example journeys',
  visitorEditedCity.data.guest === false && visitorEditedCity.data.visits.length === 1,
  JSON.stringify({ guest: visitorEditedCity.data.guest, visits: visitorEditedCity.data.visits.length }));
const visitorEditedFlip = instantiate(flipbookConfig);
visitorEditedFlip.onLoad({ countryId: '156', place: '北京', countryZh: '中国', provinceCode: '22', from: 'share' });
check('shared flipbook shows user-edited example journeys without saving last book',
  visitorEditedFlip.data.pages.length === 5 && storage['pj_last_book_v1'] === undefined,
  JSON.stringify({ pages: visitorEditedFlip.data.pages.length, lastBook: storage['pj_last_book_v1'] }));
const visitorEditedPoster = instantiate(posterConfig);
visitorEditedPoster.onLoad({ countryId: '156', place: '北京', countryZh: '中国', provinceCode: '22', from: 'share' });
check('shared poster counts user-edited example journeys',
  visitorEditedPoster.data.guest === false && visitorEditedPoster.data.tripCount === 1,
  JSON.stringify({ guest: visitorEditedPoster.data.guest, tripCount: visitorEditedPoster.data.tripCount }));
const visitorEditedProvince = instantiate(provinceConfig);
visitorEditedProvince.onLoad({ code: '22', from: 'share' });
visitorEditedProvince.onShow();
check('shared province page shows user-edited example journeys',
  visitorEditedProvince.data.visitedCityCount === 1, JSON.stringify({ visitedCityCount: visitorEditedProvince.data.visitedCityCount }));
const visitorEditedPassport = instantiate(passportConfig);
visitorEditedPassport.onLoad({ from: 'share' });
visitorEditedPassport.onShow();
check('shared passport shows user-edited example journeys',
  visitorEditedPassport.data.guest === false && visitorEditedPassport.data.stats.countries === 1,
  JSON.stringify({ guest: visitorEditedPassport.data.guest, countries: visitorEditedPassport.data.stats.countries }));
check('shared visitor pages neither seeded nor rewrote local storage',
  JSON.stringify(storage[store.KEY]) === visitorStoredBefore && storage['pj_last_book_v1'] === undefined,
  JSON.stringify({ stored: storage[store.KEY], lastBook: storage['pj_last_book_v1'] }));

// —— 首页「那年今日」回忆卡片：匹配同月同日的往年旅程，封面取自有缩略图，点击进城市页 ——
function sameMonthDayAgo() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const md = pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  const yearsAgo = md === '02-29' ? 4 : 2;
  return { yearsAgo, md, date: (now.getFullYear() - yearsAgo) + '-' + md };
}
const memoryDay = sameMonthDayAgo();
const otherDate = '2001-' + (memoryDay.md === '01-01' ? '01-02' : '01-01');
storage['pj_welcomed_v1'] = true;
storage[store.KEY] = [
  {
    id: 'mem-1', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '33', prefecture: '杭州',
    date: memoryDay.date, note: '第一次看海', lon: 120.1551, lat: 30.2741,
    photos: ['local://photos/sea.jpg'], photoThumbs: { 'local://photos/sea.jpg': 'local://photos/sea_t.jpg' },
    videos: [{ src: 'local://videos/v1.mp4', thumb: '', duration: 12, size: 100 }], createdAt: 1
  },
  { id: 'mem-other', countryId: '156', countryZh: '中国', place: '苏州', provinceCode: '32', date: otherDate, photos: [], videos: [], createdAt: 2 }
];
const memoryHome = instantiate(chinaConfig);
memoryHome.onLoad({});
memoryHome.onShow();
check('home shows on-this-day memory card with cover and meta',
  !!memoryHome.data.memory && memoryHome.data.memory.yearsAgo === memoryDay.yearsAgo &&
    memoryHome.data.memory.place === '杭州' && memoryHome.data.memory.region === '浙江' &&
    memoryHome.data.memory.cover === '/userdata/photos/sea_t.jpg' &&
    memoryHome.data.memory.meta === '1 张照片 · 1 段视频' && memoryHome.data.memory.note === '第一次看海',
  JSON.stringify(memoryHome.data.memory));
const beforeMemoryNav = navUrls.length;
memoryHome.openMemory();
check('home memory card opens city page without visitor flag for owner',
  navUrls.length === beforeMemoryNav + 1 &&
    navUrls[navUrls.length - 1].indexOf('place=' + encodeURIComponent('杭州')) >= 0 &&
    navUrls[navUrls.length - 1].indexOf('from=share') < 0,
  navUrls[navUrls.length - 1]);
// 那年今日：境外旅程地点与国家同名（日本 · 日本）时回忆卡片不再重复国家名，普通境外城市仍显示国家名
storage[store.KEY] = [
  { id: 'mem-jp', countryId: '392', countryZh: '日本', place: '日本', date: memoryDay.date, photos: [], videos: [], createdAt: 1 }
];
const memoryJapanSelf = instantiate(chinaConfig);
memoryJapanSelf.onLoad({});
memoryJapanSelf.onShow();
storage[store.KEY] = [
  { id: 'mem-tyo', countryId: '392', countryZh: '日本', place: '东京', date: memoryDay.date, photos: [], videos: [], createdAt: 1 }
];
const memoryTokyoForeign = instantiate(chinaConfig);
memoryTokyoForeign.onLoad({});
memoryTokyoForeign.onShow();
check('home memory card omits repeated country name for foreign self-place',
  !!memoryJapanSelf.data.memory && memoryJapanSelf.data.memory.place === '日本' &&
    memoryJapanSelf.data.memory.region === '' &&
    !!memoryTokyoForeign.data.memory && memoryTokyoForeign.data.memory.region === '日本',
  JSON.stringify({ jp: memoryJapanSelf.data.memory, tokyo: memoryTokyoForeign.data.memory }));

storage[store.KEY] = [{
  id: 'mem-guest', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '33',
  date: memoryDay.date, photos: [], videos: [], createdAt: 1
}];
const memoryGuest = instantiate(chinaConfig);
memoryGuest.onLoad({ from: 'share' });
memoryGuest.onShow();
const beforeMemoryGuestNav = navUrls.length;
memoryGuest.openMemory();
check('shared home shows own memory card and keeps visitor flag on tap',
  !!memoryGuest.data.memory && memoryGuest.data.memory.meta === '这天记下了一段旅程' &&
    navUrls.length === beforeMemoryGuestNav + 1 &&
    navUrls[navUrls.length - 1].indexOf('from=share') >= 0,
  JSON.stringify({ memory: memoryGuest.data.memory, url: navUrls[navUrls.length - 1] }));

storage[store.KEY] = [{
  id: 'mem-none', countryId: '156', countryZh: '中国', place: '苏州', provinceCode: '32',
  date: otherDate, photos: [], videos: [], createdAt: 1
}];
const memoryNone = instantiate(chinaConfig);
memoryNone.onLoad({});
memoryNone.onShow();
check('home without a same-day journey has no memory card',
  memoryNone.data.memory === null && memoryNone.data.loaded === true,
  JSON.stringify(memoryNone.data.memory));

storage[store.KEY] = [{
  id: 'mem-bj', countryId: '156', countryZh: '中国', place: '北京市', provinceCode: '22',
  date: memoryDay.date, photos: [], videos: [], createdAt: 1
}];
const memoryProvinceFull = instantiate(chinaConfig);
memoryProvinceFull.onLoad({});
memoryProvinceFull.onShow();
check('home memory card does not repeat province name for full-name places',
  !!memoryProvinceFull.data.memory && memoryProvinceFull.data.memory.place === '北京市' &&
    memoryProvinceFull.data.memory.region === '',
  JSON.stringify(memoryProvinceFull.data.memory));

delete storage[store.KEY];
const memoryEmptyGuest = instantiate(chinaConfig);
memoryEmptyGuest.onLoad({ from: 'share' });
memoryEmptyGuest.onShow();
check('empty guest home has no memory card and does not seed',
  memoryEmptyGuest.data.memory === null && storage[store.KEY] === undefined,
  JSON.stringify({ memory: memoryEmptyGuest.data.memory, stored: storage[store.KEY] }));

// —— 批量保存到相册（精选瞬间 / 城市页 / 翻页手账）：离开页面后停止剩余保存，晚到的回调不再弹提示或弹窗 ——
const albumTestCalls = [];
const albumLoading = { show: 0, hide: 0 };
const origShowLoading = wx.showLoading;
const origHideLoading = wx.hideLoading;
wx.showLoading = () => { albumLoading.show++; };
wx.hideLoading = () => { albumLoading.hide++; };
wx.saveImageToPhotosAlbum = (opts) => { albumTestCalls.push(opts); };
wx.saveVideoToPhotosAlbum = (opts) => { albumTestCalls.push(opts); };

storage[store.KEY] = [{
  id: 'hl-leave', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/h1.jpg', 'local://photos/h2.jpg', 'local://photos/h3.jpg'],
  favorites: ['local://photos/h1.jpg', 'local://photos/h2.jpg', 'local://photos/h3.jpg'],
  photoThumbs: {}, videos: [], createdAt: 3
}];
const leaveHighlights = instantiate(highlightsConfig);
leaveHighlights.onShow();
const hlToasts = toasts.length;
const hlModals = modals.length;
const hlHideBefore = albumLoading.hide;
const hlCallsBefore = albumTestCalls.length;
leaveHighlights.exportAll();
await new Promise((resolve) => setTimeout(resolve, 10));
const hlStarted = albumTestCalls.length - hlCallsBefore;
leaveHighlights.onUnload();
albumTestCalls[albumTestCalls.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('highlights album export stops after page unload',
  hlStarted === 1 && albumTestCalls.length === hlCallsBefore + 1 &&
    toasts.length === hlToasts && modals.length === hlModals && albumLoading.hide === hlHideBefore + 1,
  JSON.stringify({ started: hlStarted, calls: albumTestCalls.length - hlCallsBefore,
    toasts: toasts.length - hlToasts, modals: modals.length - hlModals, hides: albumLoading.hide - hlHideBefore }));

const failHighlights = instantiate(highlightsConfig);
failHighlights.onShow();
failHighlights.exportAll();
await new Promise((resolve) => setTimeout(resolve, 10));
const hlFailToasts = toasts.length;
const hlFailModals = modals.length;
failHighlights.onUnload();
albumTestCalls[albumTestCalls.length - 1].fail({ errMsg: 'saveImageToPhotosAlbum:fail privacy permission is not authorized' });
await new Promise((resolve) => setTimeout(resolve, 10));
check('highlights album failure after unload does not explain or toast',
  toasts.length === hlFailToasts && modals.length === hlFailModals,
  JSON.stringify({ toasts: toasts.length - hlFailToasts, modals: modals.length - hlFailModals }));

let pendingPrivacy = null;
wx.requirePrivacyAuthorize = (opts) => { pendingPrivacy = opts; };
const privacyHighlights = instantiate(highlightsConfig);
privacyHighlights.onShow();
const hlPrivacyModals = modals.length;
const hlPrivacyCalls = albumTestCalls.length;
privacyHighlights.saveAll();
privacyHighlights.onUnload();
pendingPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('highlights privacy authorization resolving after unload does not open modal or export',
  modals.length === hlPrivacyModals && albumTestCalls.length === hlPrivacyCalls,
  JSON.stringify({ modals: modals.length - hlPrivacyModals, calls: albumTestCalls.length - hlPrivacyCalls }));

// —— 精选瞬间：准备相册临时文件期间离开页面，晚到的准备结果不再调用保存、清理临时文件并收起加载框 ——
storage[store.KEY] = [{
  id: 'hl-prep', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['wxfile://tmp_hl_prep.jpg'], favorites: ['wxfile://tmp_hl_prep.jpg'],
  photoThumbs: {}, videos: [], createdAt: 1
}];
const origFsForPrepare = wx.getFileSystemManager;
let pendingAlbumCopy = null;
const prepUnlinked = [];
wx.getFileSystemManager = () => ({
  mkdirSync() {},
  accessSync() {},
  statSync() { return { size: 0, isDirectory: false }; },
  readdirSync() { return []; },
  copyFile(opts) { pendingAlbumCopy = opts; },
  unlink(opts) { prepUnlinked.push(opts.filePath); if (opts.success) opts.success(); },
  rmdirSync() {}
});
const prepHighlights = instantiate(highlightsConfig);
prepHighlights.onShow();
const prepCallsBefore = albumTestCalls.length;
const prepHideBefore = albumLoading.hide;
prepHighlights.exportAll();
await new Promise((resolve) => setTimeout(resolve, 10));
const pendingPrepCopy = pendingAlbumCopy;
prepHighlights.onUnload();
pendingPrepCopy.success();
await new Promise((resolve) => setTimeout(resolve, 10));
wx.getFileSystemManager = origFsForPrepare;
check('highlights unload while preparing album file skips save, cleans temp and hides loading',
  !!pendingPrepCopy && albumTestCalls.length === prepCallsBefore && albumLoading.hide === prepHideBefore + 1 &&
    prepUnlinked.length === 1 && prepUnlinked[0].indexOf('/userdata/album-tmp/') === 0,
  JSON.stringify({ calls: albumTestCalls.length - prepCallsBefore, hides: albumLoading.hide - prepHideBefore, unlinked: prepUnlinked }));

storage[store.KEY] = [{
  id: 'city-leave', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/c1.jpg', 'local://photos/c2.jpg'], favorites: [],
  photoThumbs: {}, videos: [], createdAt: 1
}];
const leaveExportCity = instantiate(cityConfig);
leaveExportCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
leaveExportCity.onShow();
const cityExportToasts = toasts.length;
const cityExportHideBefore = albumLoading.hide;
const cityExportCallsBefore = albumTestCalls.length;
leaveExportCity.exportPhotos(['local://photos/c1.jpg', 'local://photos/c2.jpg']);
await new Promise((resolve) => setTimeout(resolve, 10));
const cityExportStarted = albumTestCalls.length - cityExportCallsBefore;
leaveExportCity.onUnload();
albumTestCalls[albumTestCalls.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('city album export stops after page unload',
  cityExportStarted === 1 && albumTestCalls.length === cityExportCallsBefore + 1 &&
    toasts.length === cityExportToasts && albumLoading.hide === cityExportHideBefore + 1,
  JSON.stringify({ started: cityExportStarted, calls: albumTestCalls.length - cityExportCallsBefore,
    toasts: toasts.length - cityExportToasts, hides: albumLoading.hide - cityExportHideBefore }));

pendingPrivacy = null;
const privacyCity = instantiate(cityConfig);
privacyCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
privacyCity.onShow();
const cityPrivacyModals = modals.length;
const cityPrivacyCalls = albumTestCalls.length;
privacyCity.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
privacyCity.onUnload();
pendingPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('city privacy authorization resolving after unload does not open save modal',
  modals.length === cityPrivacyModals && albumTestCalls.length === cityPrivacyCalls,
  JSON.stringify({ modals: modals.length - cityPrivacyModals, calls: albumTestCalls.length - cityPrivacyCalls }));

const leaveCityPhoto = instantiate(cityConfig);
leaveCityPhoto.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
leaveCityPhoto.onShow();
const cityPhotoModals = modals.length;
const cityPhotoToasts = toasts.length;
leaveCityPhoto.exportPhotos(['local://photos/c1.jpg']);
await new Promise((resolve) => setTimeout(resolve, 10));
leaveCityPhoto.onUnload();
albumTestCalls[albumTestCalls.length - 1].fail({ errMsg: 'saveImageToPhotosAlbum:fail auth deny' });
await new Promise((resolve) => setTimeout(resolve, 10));
check('city album failure after unload does not show permission modal or toast',
  modals.length === cityPhotoModals && toasts.length === cityPhotoToasts,
  JSON.stringify({ modals: modals.length - cityPhotoModals, toasts: toasts.length - cityPhotoToasts }));

// —— 城市页：准备相册临时文件期间离开页面，晚到的准备结果不再调用保存、清理临时文件并收起加载框 ——
let pendingCityAlbumCopy = null;
const cityPrepUnlinked = [];
wx.getFileSystemManager = () => ({
  mkdirSync() {},
  accessSync() {},
  statSync() { return { size: 0, isDirectory: false }; },
  readdirSync() { return []; },
  copyFile(opts) { pendingCityAlbumCopy = opts; },
  unlink(opts) { cityPrepUnlinked.push(opts.filePath); if (opts.success) opts.success(); },
  rmdirSync() {}
});
const prepCity = instantiate(cityConfig);
prepCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
prepCity.onShow();
prepCity.exportPhotos(['/images/seed/bamboo.jpg']);
await new Promise((resolve) => setTimeout(resolve, 10));
const pendingCityCopy = pendingCityAlbumCopy;
const cityPrepCallsBefore = albumTestCalls.length;
const cityPrepHideBefore = albumLoading.hide;
prepCity.onUnload();
pendingCityCopy.success();
await new Promise((resolve) => setTimeout(resolve, 10));
wx.getFileSystemManager = origFsForPrepare;
check('city unload while preparing album file skips save, cleans temp and hides loading',
  !!pendingCityCopy && albumTestCalls.length === cityPrepCallsBefore && albumLoading.hide === cityPrepHideBefore + 1 &&
    cityPrepUnlinked.length === 1 && cityPrepUnlinked[0].indexOf('/userdata/album-tmp/') === 0,
  JSON.stringify({ calls: albumTestCalls.length - cityPrepCallsBefore, hides: albumLoading.hide - cityPrepHideBefore, unlinked: cityPrepUnlinked }));

storage[store.KEY] = [{
  id: 'flip-leave', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02',
  date: '2025-08-12', photos: ['local://photos/f1.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1
}];
const leaveFlipSave = instantiate(flipbookConfig);
leaveFlipSave.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const flipSaveToasts = toasts.length;
const flipSaveHideBefore = albumLoading.hide;
const flipSaveCallsBefore = albumTestCalls.length;
leaveFlipSave.doSavePhoto({ src: 'local://photos/f1.jpg' });
await new Promise((resolve) => setTimeout(resolve, 10));
const flipSaveStarted = albumTestCalls.length - flipSaveCallsBefore;
leaveFlipSave.onUnload();
albumTestCalls[albumTestCalls.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('flipbook album save finishing after unload does not toast',
  flipSaveStarted === 1 && toasts.length === flipSaveToasts && albumLoading.hide === flipSaveHideBefore + 1,
  JSON.stringify({ started: flipSaveStarted, toasts: toasts.length - flipSaveToasts,
    hides: albumLoading.hide - flipSaveHideBefore }));

const leaveFlipFail = instantiate(flipbookConfig);
leaveFlipFail.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
leaveFlipFail.doSaveVideo({ src: 'local://videos/v1.mp4' });
await new Promise((resolve) => setTimeout(resolve, 10));
const flipFailModals = modals.length;
const flipFailToasts = toasts.length;
leaveFlipFail.onUnload();
albumTestCalls[albumTestCalls.length - 1].fail({ errMsg: 'saveVideoToPhotosAlbum:fail privacy permission is not authorized' });
await new Promise((resolve) => setTimeout(resolve, 10));
check('flipbook video save failure after unload does not explain or toast',
  modals.length === flipFailModals && toasts.length === flipFailToasts,
  JSON.stringify({ modals: modals.length - flipFailModals, toasts: toasts.length - flipFailToasts }));

pendingPrivacy = null;
const privacyFlip = instantiate(flipbookConfig);
privacyFlip.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const flipPrivacyCalls = albumTestCalls.length;
privacyFlip.saveCurrentPhoto({ src: 'local://photos/f1.jpg' });
privacyFlip.onUnload();
pendingPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('flipbook privacy authorization resolving after unload does not start album save',
  albumTestCalls.length === flipPrivacyCalls,
  JSON.stringify({ calls: albumTestCalls.length - flipPrivacyCalls }));

// —— 翻页手账旧实例晚到的保存回调不收起新保存弹出的加载框（照片成功、视频失败两条链） ——
const genFlipOld = instantiate(flipbookConfig);
genFlipOld.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const genFlipPhotoOldIndex = albumTestCalls.length;
genFlipOld.doSavePhoto({ src: 'local://photos/f1.jpg' });
await new Promise((resolve) => setTimeout(resolve, 10));
genFlipOld.onUnload();
const genFlipNew = instantiate(flipbookConfig);
genFlipNew.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
genFlipNew.doSavePhoto({ src: 'local://photos/f1.jpg' });
await new Promise((resolve) => setTimeout(resolve, 10));
const genFlipHideBefore = albumLoading.hide;
albumTestCalls[genFlipPhotoOldIndex].success();
await new Promise((resolve) => setTimeout(resolve, 10));
const genFlipHideAfterOld = albumLoading.hide;
albumTestCalls[albumTestCalls.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('flipbook stale photo save callback from previous page does not hide new export loading',
  genFlipHideAfterOld === genFlipHideBefore && albumLoading.hide === genFlipHideBefore + 1,
  JSON.stringify({ hideAfterOld: genFlipHideAfterOld - genFlipHideBefore,
    hideTotal: albumLoading.hide - genFlipHideBefore }));

const genFlipVidOld = instantiate(flipbookConfig);
genFlipVidOld.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const genFlipVidOldIndex = albumTestCalls.length;
genFlipVidOld.doSaveVideo({ src: 'local://videos/v1.mp4' });
await new Promise((resolve) => setTimeout(resolve, 10));
genFlipVidOld.onUnload();
const genFlipVidNew = instantiate(flipbookConfig);
genFlipVidNew.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
genFlipVidNew.doSaveVideo({ src: 'local://videos/v1.mp4' });
await new Promise((resolve) => setTimeout(resolve, 10));
const genFlipVidHideBefore = albumLoading.hide;
albumTestCalls[genFlipVidOldIndex].fail({ errMsg: 'saveVideoToPhotosAlbum:fail system error' });
await new Promise((resolve) => setTimeout(resolve, 10));
const genFlipVidHideAfterOld = albumLoading.hide;
albumTestCalls[albumTestCalls.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('flipbook stale video save failure from previous page does not hide new export loading',
  genFlipVidHideAfterOld === genFlipVidHideBefore && albumLoading.hide === genFlipVidHideBefore + 1,
  JSON.stringify({ hideAfterOld: genFlipVidHideAfterOld - genFlipVidHideBefore,
    hideTotal: albumLoading.hide - genFlipVidHideBefore }));

// —— 批量保存含视频时隐私授权提示按实际媒体类型选择，不再一律写「把图片保存到相册」 ——
const privacyUtil = require('../miniprogram/utils/privacy.js');
storage[store.KEY] = [{
  id: 'mix-save', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/m1.jpg'], favorites: [], photoThumbs: {},
  videos: [{ src: 'local://videos/v1.mp4', thumb: '' }], createdAt: 1
}];
pendingPrivacy = null;
const mixCity = instantiate(cityConfig);
mixCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
mixCity.onShow();
mixCity.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
const cityMixedHint = privacyUtil.consumePendingHint();
check('city mixed media save asks privacy with photo and video copy',
  cityMixedHint === 'saveMediaToPhotosAlbum', JSON.stringify(cityMixedHint));

storage[store.KEY] = [{
  id: 'video-save', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: [], favorites: [], photoThumbs: {},
  videos: [{ src: 'local://videos/v2.mp4', thumb: '' }], createdAt: 1
}];
pendingPrivacy = null;
const videoCity = instantiate(cityConfig);
videoCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
videoCity.onShow();
videoCity.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
check('city video-only save asks privacy with video copy',
  privacyUtil.consumePendingHint() === 'saveVideoToPhotosAlbum');

storage[store.KEY] = [{
  id: 'mix-me', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/m2.jpg'], videos: [{ src: 'local://videos/m3.mp4', thumb: '' }], createdAt: 1
}];
pendingPrivacy = null;
const mixMe = instantiate(meConfig);
mixMe.exportAllMedia();
check('me export all with videos asks privacy with photo and video copy',
  privacyUtil.consumePendingHint() === 'saveMediaToPhotosAlbum');

storage[store.KEY] = [{
  id: 'video-me', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: [], videos: [{ src: 'local://videos/m4.mp4', thumb: '' }], createdAt: 1
}];
pendingPrivacy = null;
const videoMe = instantiate(meConfig);
videoMe.exportAllMedia();
check('me export videos only asks privacy with video copy',
  privacyUtil.consumePendingHint() === 'saveVideoToPhotosAlbum');

// —— 我的页：隐私授权返回或批量导出途中离开页面，不再弹确认/提示，也不继续保存剩余媒体 ——
storage[store.KEY] = [{
  id: 'me-leave-privacy', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/m5.jpg'], videos: [], createdAt: 1
}];
pendingPrivacy = null;
const mePrivacyDrop = instantiate(meConfig);
const mePrivacyModals = modals.length;
const mePrivacyCalls = albumTestCalls.length;
mePrivacyDrop.exportAllMedia();
mePrivacyDrop.onUnload();
pendingPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('me privacy authorization resolving after unload does not open modal or export',
  modals.length === mePrivacyModals && albumTestCalls.length === mePrivacyCalls,
  JSON.stringify({ modals: modals.length - mePrivacyModals, calls: albumTestCalls.length - mePrivacyCalls }));

storage[store.KEY] = [{
  id: 'me-leave-export', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/m6.jpg', 'local://photos/m7.jpg'], videos: [], createdAt: 1
}];
pendingPrivacy = null;
const meExportDrop = instantiate(meConfig);
const meExportToasts = toasts.length;
const meExportHideBefore = albumLoading.hide;
const meExportCallsBefore = albumTestCalls.length;
meExportDrop.exportAllMedia();
pendingPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 10));
const meExportStarted = albumTestCalls.length - meExportCallsBefore;
meExportDrop.onUnload();
albumTestCalls[albumTestCalls.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('me export all stops after page unload',
  meExportStarted === 1 && albumTestCalls.length === meExportCallsBefore + 1 &&
    toasts.length === meExportToasts && albumLoading.hide === meExportHideBefore + 1,
  JSON.stringify({ started: meExportStarted, calls: albumTestCalls.length - meExportCallsBefore,
    toasts: toasts.length - meExportToasts, hides: albumLoading.hide - meExportHideBefore }));

// —— 「我的」是 tab 页：切到别的 tab 只触发 onHide 不卸载，批量导出同样要停下 ——
storage[store.KEY] = [{
  id: 'me-hide-export', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/m8.jpg', 'local://photos/m9.jpg'], videos: [], createdAt: 1
}];
pendingPrivacy = null;
const meHideDrop = instantiate(meConfig);
const meHideToasts = toasts.length;
const meHideBefore = albumLoading.hide;
const meHideCallsBefore = albumTestCalls.length;
meHideDrop.exportAllMedia();
pendingPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 10));
const meHideStarted = albumTestCalls.length - meHideCallsBefore;
meHideDrop.onHide();
albumTestCalls[albumTestCalls.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('me export all stops when tab page is hidden',
  meHideStarted === 1 && albumTestCalls.length === meHideCallsBefore + 1 &&
    toasts.length === meHideToasts && albumLoading.hide === meHideBefore + 1,
  JSON.stringify({ started: meHideStarted, calls: albumTestCalls.length - meHideCallsBefore,
    toasts: toasts.length - meHideToasts, hides: albumLoading.hide - meHideBefore }));

// —— 批量保存同步防重入：隐私授权返回前连点不会同时弹两次确认、跑两份导出 ——
const prevPrivacyForDouble = wx.requirePrivacyAuthorize;
let pendingPrivacyAll = [];
wx.requirePrivacyAuthorize = (opts) => { pendingPrivacyAll.push(opts); };

storage[store.KEY] = [{
  id: 'hl-double', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/d1.jpg', 'local://photos/d2.jpg'],
  favorites: ['local://photos/d1.jpg', 'local://photos/d2.jpg'],
  photoThumbs: {}, videos: [], createdAt: 1
}];
pendingPrivacyAll = [];
const doubleHighlights = instantiate(highlightsConfig);
doubleHighlights.onShow();
const hlDoubleModals = modals.length;
const hlDoubleCalls = albumTestCalls.length;
doubleHighlights.saveAll();
doubleHighlights.saveAll();
const hlPending = pendingPrivacyAll.length;
pendingPrivacyAll.forEach((opts) => opts.success());
await new Promise((resolve) => setTimeout(resolve, 30));
const hlDoubleStarted = albumTestCalls.length - hlDoubleCalls;
doubleHighlights.exportAll();
await new Promise((resolve) => setTimeout(resolve, 10));
check('highlights saveAll ignores double tap while privacy authorization pending',
  hlPending === 1 && modals.length === hlDoubleModals + 1 && hlDoubleStarted === 1 &&
    albumTestCalls.length === hlDoubleCalls + 1,
  JSON.stringify({ pending: hlPending, modals: modals.length - hlDoubleModals,
    started: hlDoubleStarted, calls: albumTestCalls.length - hlDoubleCalls }));

storage[store.KEY] = [{
  id: 'city-double', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/d3.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1
}];
pendingPrivacyAll = [];
const doubleCity = instantiate(cityConfig);
doubleCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
doubleCity.onShow();
doubleCity.enterSelectMode();
doubleCity.onPhotoTap({ currentTarget: { dataset: { vindex: 0, index: 0 } } });
const cityDoubleModals = modals.length;
const cityDoubleCalls = albumTestCalls.length;
doubleCity.saveSelected();
doubleCity.saveSelected();
const cityPending = pendingPrivacyAll.length;
pendingPrivacyAll.forEach((opts) => opts.success());
await new Promise((resolve) => setTimeout(resolve, 30));
check('city saveSelected ignores double tap while privacy authorization pending',
  cityPending === 1 && modals.length === cityDoubleModals + 1 &&
    albumTestCalls.length === cityDoubleCalls + 1,
  JSON.stringify({ pending: cityPending, modals: modals.length - cityDoubleModals,
    calls: albumTestCalls.length - cityDoubleCalls }));

pendingPrivacyAll = [];
const doubleVisitCity = instantiate(cityConfig);
doubleVisitCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
doubleVisitCity.onShow();
const dvModals = modals.length;
const dvCalls = albumTestCalls.length;
doubleVisitCity.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
doubleVisitCity.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
const dvPending = pendingPrivacyAll.length;
pendingPrivacyAll.forEach((opts) => opts.success());
await new Promise((resolve) => setTimeout(resolve, 30));
check('city saveVisitMedia ignores double tap while privacy authorization pending',
  dvPending === 1 && modals.length === dvModals + 1 && albumTestCalls.length === dvCalls + 1,
  JSON.stringify({ pending: dvPending, modals: modals.length - dvModals,
    calls: albumTestCalls.length - dvCalls }));

// —— 城市页退出后重新进入开始新的导出：旧页面链晚到的保存回调不能收起新导出的全局加载框 ——
storage[store.KEY] = [{
  id: 'city-race', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/cityrace.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1
}];
pendingPrivacyAll = [];
const cityRaceOld = instantiate(cityConfig);
cityRaceOld.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
cityRaceOld.onShow();
const cityRaceHideBase = albumLoading.hide;
const cityRaceCallBase = albumTestCalls.length;
cityRaceOld.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
pendingPrivacyAll.forEach((opts) => opts.success());
await new Promise((resolve) => setTimeout(resolve, 10));
const staleVisitSave = albumTestCalls[albumTestCalls.length - 1];
cityRaceOld.onUnload();
pendingPrivacyAll = [];
const cityRaceNew = instantiate(cityConfig);
cityRaceNew.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
cityRaceNew.onShow();
cityRaceNew.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
pendingPrivacyAll.forEach((opts) => opts.success());
await new Promise((resolve) => setTimeout(resolve, 10));
const cityHideBeforeStale = albumLoading.hide - cityRaceHideBase;
if (staleVisitSave && staleVisitSave.success) staleVisitSave.success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('stale city saveVisitMedia callback does not hide loading of restarted export',
  !!staleVisitSave && albumTestCalls.length === cityRaceCallBase + 2 && cityHideBeforeStale === 0 &&
    albumLoading.hide - cityRaceHideBase === 0 && cityRaceNew.batchVisitMedia === true,
  JSON.stringify({ stale: !!staleVisitSave, calls: albumTestCalls.length - cityRaceCallBase,
    hideBeforeStale: cityHideBeforeStale, hides: albumLoading.hide - cityRaceHideBase, locked: cityRaceNew.batchVisitMedia }));
cityRaceNew.onUnload();
const lastCitySave = albumTestCalls[albumTestCalls.length - 1];
if (lastCitySave && lastCitySave.fail) lastCitySave.fail({ errMsg: 'saveImageToPhotosAlbum:fail cancel' });
await new Promise((resolve) => setTimeout(resolve, 10));

pendingPrivacyAll = [];
const batchRaceOld = instantiate(cityConfig);
batchRaceOld.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
batchRaceOld.onShow();
batchRaceOld.enterSelectMode();
batchRaceOld.onPhotoTap({ currentTarget: { dataset: { vindex: 0, index: 0 } } });
const batchRaceHideBase = albumLoading.hide;
const batchRaceCallBase = albumTestCalls.length;
batchRaceOld.saveSelected();
pendingPrivacyAll.forEach((opts) => opts.success());
await new Promise((resolve) => setTimeout(resolve, 10));
const staleBatchSave = albumTestCalls[albumTestCalls.length - 1];
batchRaceOld.onUnload();
pendingPrivacyAll = [];
const batchRaceNew = instantiate(cityConfig);
batchRaceNew.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
batchRaceNew.onShow();
batchRaceNew.enterSelectMode();
batchRaceNew.onPhotoTap({ currentTarget: { dataset: { vindex: 0, index: 0 } } });
batchRaceNew.saveSelected();
pendingPrivacyAll.forEach((opts) => opts.success());
await new Promise((resolve) => setTimeout(resolve, 10));
const batchHideBeforeStale = albumLoading.hide - batchRaceHideBase;
if (staleBatchSave && staleBatchSave.success) staleBatchSave.success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('stale city saveSelected export callback does not hide loading of restarted export',
  !!staleBatchSave && albumTestCalls.length === batchRaceCallBase + 2 && batchHideBeforeStale === 0 &&
    albumLoading.hide - batchRaceHideBase === 0 && batchRaceNew.exportingPhotos === true,
  JSON.stringify({ stale: !!staleBatchSave, calls: albumTestCalls.length - batchRaceCallBase,
    hideBeforeStale: batchHideBeforeStale, hides: albumLoading.hide - batchRaceHideBase, exporting: batchRaceNew.exportingPhotos }));
batchRaceNew.onUnload();
const lastBatchSave = albumTestCalls[albumTestCalls.length - 1];
if (lastBatchSave && lastBatchSave.fail) lastBatchSave.fail({ errMsg: 'saveImageToPhotosAlbum:fail cancel' });
await new Promise((resolve) => setTimeout(resolve, 10));
wx.requirePrivacyAuthorize = prevPrivacyForDouble;

// —— 示例占位图（包内 /images/seed/）不写进手机相册：城市页整段保存/批量选择与精选页导出都跳过，与「我的」页同口径 ——
storage[store.KEY] = [{
  id: 'sample-only-city', countryId: '156', countryZh: '中国', place: '北京', provinceCode: '22',
  date: '2025-08-12', photos: ['/images/seed/bamboo.jpg', '/images/seed/leaf.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1
}];
pendingPrivacy = null;
const seedOnlyCity = instantiate(cityConfig);
seedOnlyCity.onLoad({ countryId: '156', place: '北京', countryZh: '中国', provinceCode: '22' });
seedOnlyCity.onShow();
const seedOnlyModals = modals.length;
const seedOnlyCalls = albumTestCalls.length;
const seedOnlyToasts = toasts.length;
seedOnlyCity.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
check('city saveVisitMedia skips bundled sample photos',
  pendingPrivacy === null && modals.length === seedOnlyModals && albumTestCalls.length === seedOnlyCalls &&
    toasts.length === seedOnlyToasts + 1 && toasts[toasts.length - 1].title === '这段旅程没有可保存的媒体',
  JSON.stringify({ privacy: !!pendingPrivacy, modals: modals.length - seedOnlyModals,
    calls: albumTestCalls.length - seedOnlyCalls, toasts: toasts.slice(seedOnlyToasts) }));
seedOnlyCity.enterSelectMode();
seedOnlyCity.toggleSelectAll();
const seedOnlySelToasts = toasts.length;
seedOnlyCity.saveSelected();
check('city saveSelected skips bundled sample photos',
  pendingPrivacy === null && toasts.length === seedOnlySelToasts + 1 &&
    toasts[toasts.length - 1].title === '选中的都是示例图片' && albumTestCalls.length === seedOnlyCalls,
  JSON.stringify(toasts.slice(seedOnlySelToasts)));

storage[store.KEY] = [{
  id: 'sample-mix-city', countryId: '156', countryZh: '中国', place: '北京', provinceCode: '22',
  date: '2025-08-12', photos: ['/images/seed/bamboo.jpg', 'local://photos/real-city.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1
}];
pendingPrivacy = null;
const seedMixCity = instantiate(cityConfig);
seedMixCity.onLoad({ countryId: '156', place: '北京', countryZh: '中国', provinceCode: '22' });
seedMixCity.onShow();
const mixCityModals = modals.length;
const mixCityCalls = albumTestCalls.length;
seedMixCity.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
const mixCityPending = pendingPrivacy;
if (mixCityPending) mixCityPending.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const mixCityModal = modals[mixCityModals];
const mixCitySaved = albumTestCalls.slice(mixCityCalls);
check('city saveVisitMedia omits sample placeholders from modal and export',
  !!mixCityPending && !!mixCityModal && mixCityModal.content === '将保存 1 张照片。' &&
    mixCitySaved.length === 1 && mixCitySaved[0].filePath === '/userdata/photos/real-city.jpg',
  JSON.stringify({ pending: !!mixCityPending, modal: mixCityModal && mixCityModal.content, saved: mixCitySaved.map((c) => c.filePath) }));
if (mixCitySaved.length) mixCitySaved[mixCitySaved.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));

pendingPrivacy = null;
const seedMixSelect = instantiate(cityConfig);
seedMixSelect.onLoad({ countryId: '156', place: '北京', countryZh: '中国', provinceCode: '22' });
seedMixSelect.onShow();
seedMixSelect.enterSelectMode();
seedMixSelect.toggleSelectAll();
const selModalsBefore = modals.length;
const selCallsBefore = albumTestCalls.length;
seedMixSelect.saveSelected();
const selPending = pendingPrivacy;
if (selPending) selPending.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const selModal = modals[selModalsBefore];
const selSaved = albumTestCalls.slice(selCallsBefore);
check('city saveSelected exports only user photos when selection mixes seed and user photos',
  !!selPending && !!selModal && selModal.content === '将保存选中的 1 张照片。' &&
    selSaved.length === 1 && selSaved[0].filePath === '/userdata/photos/real-city.jpg',
  JSON.stringify({ modal: selModal && selModal.content, saved: selSaved.map((c) => c.filePath) }));
if (selSaved.length) selSaved[selSaved.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));

storage[store.KEY] = [{
  id: 'sample-mix-hl', countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-12',
  photos: ['/images/seed/bamboo.jpg', 'local://photos/hl-real.jpg'],
  favorites: ['/images/seed/bamboo.jpg', 'local://photos/hl-real.jpg'],
  photoThumbs: {}, videos: [], createdAt: 1
}];
pendingPrivacy = null;
const seedMixHighlights = instantiate(highlightsConfig);
seedMixHighlights.onShow();
const hlMixModals = modals.length;
const hlMixCalls = albumTestCalls.length;
seedMixHighlights.saveAll();
const hlMixPending = pendingPrivacy;
if (hlMixPending) hlMixPending.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const hlMixModal = modals[hlMixModals];
const hlMixSaved = albumTestCalls.slice(hlMixCalls);
check('highlights saveAll skips sample placeholders in count and export',
  !!hlMixPending && !!hlMixModal && hlMixModal.content === '将保存 1 张照片到手机相册。' &&
    hlMixSaved.length === 1 && hlMixSaved[0].filePath === '/userdata/photos/hl-real.jpg',
  JSON.stringify({ modal: hlMixModal && hlMixModal.content, saved: hlMixSaved.map((c) => c.filePath) }));
if (hlMixSaved.length) hlMixSaved[hlMixSaved.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));

storage[store.KEY] = [{
  id: 'sample-only-hl', countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-12',
  photos: ['/images/seed/bamboo.jpg'], favorites: ['/images/seed/bamboo.jpg'],
  photoThumbs: {}, videos: [], createdAt: 1
}];
pendingPrivacy = null;
const seedOnlyHighlights = instantiate(highlightsConfig);
seedOnlyHighlights.onShow();
const hlSeedModals = modals.length;
const hlSeedCalls = albumTestCalls.length;
const hlSeedToasts = toasts.length;
seedOnlyHighlights.saveAll();
seedOnlyHighlights.exportAll();
check('highlights skips bundled sample photos with a clear toast',
  pendingPrivacy === null && modals.length === hlSeedModals && albumTestCalls.length === hlSeedCalls &&
    toasts.length === hlSeedToasts + 2 && toasts[hlSeedToasts].title === '精选里都是示例图片',
  JSON.stringify(toasts.slice(hlSeedToasts)));

// —— 城市页分享卡片图片不使用示例占位图（包内演示插画），与整段保存/批量选择/翻页手账/精选同口径 ——
storage[store.KEY] = [
  {
    id: 'share-seed-only', countryId: '156', countryZh: '中国', place: '北京', provinceCode: '22',
    date: '2025-08-12', photos: ['/images/seed/bamboo.jpg', '/images/seed/leaf.jpg'], photoThumbs: {}, videos: [], createdAt: 1
  },
  {
    id: 'share-mix', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02',
    date: '2025-08-10', photos: ['/images/seed/bamboo.jpg', 'local://photos/share-real.jpg'], photoThumbs: {}, videos: [], createdAt: 2
  }
];
const seedShareCity = instantiate(cityConfig);
seedShareCity.onLoad({ countryId: '156', place: encodeURIComponent('北京'), countryZh: encodeURIComponent('中国'), provinceCode: '22' });
seedShareCity.onShow();
const seedShareCard = seedShareCity.onShareAppMessage();
check('city share image skips bundled sample photos',
  seedShareCity.data.shareImage === '' && seedShareCard.imageUrl === undefined,
  JSON.stringify({ shareImage: seedShareCity.data.shareImage, imageUrl: seedShareCard.imageUrl }));
const mixShareCity = instantiate(cityConfig);
mixShareCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02' });
mixShareCity.onShow();
const mixShareCard = mixShareCity.onShareAppMessage();
check('city share image picks the first user photo after sample placeholders',
  mixShareCity.data.shareImage === '/userdata/photos/share-real.jpg' && mixShareCard.imageUrl === '/userdata/photos/share-real.jpg',
  JSON.stringify({ shareImage: mixShareCity.data.shareImage, imageUrl: mixShareCard.imageUrl }));

// —— 空白/带首尾空白的地点链接：按去空白后的地名匹配与展示，分享标题不再拼出空白地名「    · 中国」 ——
storage[store.KEY] = [
  { id: 'city-blank-place', countryId: '156', countryZh: '中国', place: '   ', provinceCode: '02', date: '2025-08-12', photos: ['local://photos/blank-city.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const blankPlaceCity = instantiate(cityConfig);
blankPlaceCity.onLoad({ countryId: '156', place: encodeURIComponent('   '), countryZh: encodeURIComponent('中国'), provinceCode: '02' });
blankPlaceCity.onShow();
const blankPlaceShare = blankPlaceCity.onShareAppMessage();
check('city page trims whitespace place for matching, display and share title',
  blankPlaceCity.data.place === '' && blankPlaceCity.data.visits.length === 1 &&
    blankPlaceShare && blankPlaceShare.title === '我的旅行手账',
  JSON.stringify({ place: blankPlaceCity.data.place, visits: blankPlaceCity.data.visits.length, title: blankPlaceShare && blankPlaceShare.title }));

// —— 城市页「精选」筛选下分享卡片图只取当前展示的精选照片，不拿未精选新旅程的普通照片或隐藏视频的封面 ——
storage[store.KEY] = [
  { id: 'fav-share-new', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-09-01',
    photos: ['local://photos/fav-share-plain.jpg'], photoThumbs: {}, favorites: [], videos: [], createdAt: 2 },
  { id: 'fav-share-old', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-08-01',
    photos: ['local://photos/fav-share-plain2.jpg', 'local://photos/fav-share-picked.jpg'], photoThumbs: {},
    favorites: ['local://photos/fav-share-picked.jpg'], videos: [{ src: 'local://videos/fav-share/a.mp4', thumb: 'local://photos/fav-share-vthumb.jpg' }], createdAt: 1 }
];
const favShareCity = instantiate(cityConfig);
favShareCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02', filter: 'favorites' });
favShareCity.onShow();
const favShareCard = favShareCity.onShareAppMessage();
check('city share image under favorites filter uses only displayed favorite photos',
  favShareCity.data.activeFilter === 'favorites' &&
    favShareCity.data.shareImage === '/userdata/photos/fav-share-picked.jpg' &&
    favShareCard.imageUrl === '/userdata/photos/fav-share-picked.jpg' &&
    favShareCard.path.indexOf('filter=favorites') >= 0,
  JSON.stringify({ filter: favShareCity.data.activeFilter, image: favShareCity.data.shareImage, url: favShareCard.imageUrl }));

// —— 城市页「精选」筛选下保存这段旅程只导出当前显示的精选照片，不再连带导出未精选的照片与隐藏的视频 ——
storage[store.KEY] = [{
  id: 'city-fav-save', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02',
  date: '2025-08-12',
  photos: ['local://photos/fav-save-a.jpg', 'local://photos/fav-save-b.jpg', 'local://photos/fav-save-c.jpg'],
  favorites: ['local://photos/fav-save-a.jpg', 'local://photos/fav-save-c.jpg'],
  photoThumbs: {}, videos: [{ src: 'local://videos/fav-save.mp4', thumb: '', duration: 3 }], createdAt: 1
}];
pendingPrivacy = null;
const cityFavSave = instantiate(cityConfig);
cityFavSave.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', filter: 'favorites' });
cityFavSave.onShow();
const cityFavSaveModals = modals.length;
const cityFavSaveCalls = albumTestCalls.length;
cityFavSave.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
const cityFavSaveHint = privacyUtil.consumePendingHint();
const cityFavSavePending = pendingPrivacy;
pendingPrivacy = null;
if (cityFavSavePending) cityFavSavePending.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const cityFavSaveModal = modals[cityFavSaveModals];
let favSaveIdx = cityFavSaveCalls;
for (let guard = 0; guard < 4 && favSaveIdx < albumTestCalls.length; guard++) {
  albumTestCalls[favSaveIdx++].success();
  await new Promise((resolve) => setTimeout(resolve, 10));
}
const favSavedPaths = albumTestCalls.slice(cityFavSaveCalls).map((c) => c.filePath);
check('city saveVisitMedia under favorites filter exports only favorite photos',
  cityFavSaveHint === 'saveImageToPhotosAlbum' && !!cityFavSaveModal && cityFavSaveModal.content === '将保存 2 张照片。' &&
    favSavedPaths.length === 2 && favSavedPaths[0] === '/userdata/photos/fav-save-a.jpg' &&
    favSavedPaths[1] === '/userdata/photos/fav-save-c.jpg' &&
    toasts[toasts.length - 1].title === '已保存2项',
  JSON.stringify({ hint: cityFavSaveHint, modal: cityFavSaveModal && cityFavSaveModal.content,
    saved: favSavedPaths, toast: toasts[toasts.length - 1] && toasts[toasts.length - 1].title }));

// —— 导出到相册跳过本机已丢失的媒体文件：确认数量只算实际能导出的文件，并提示跳过的数量 ——
const origPathExistsAlbum = photoUtil.pathExists;
const albumLost = (p) => p !== 'local://photos/album-lost.jpg' && p !== 'local://videos/album-lost.mp4';
photoUtil.pathExists = albumLost;

storage[store.KEY] = [{
  id: 'me-missing-album', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/album-keep.jpg', 'local://photos/album-lost.jpg'],
  videos: [{ src: 'local://videos/album-lost.mp4', thumb: '' }, { src: 'local://videos/album-keep.mp4', thumb: '' }], createdAt: 1
}];
pendingPrivacy = null;
const missingMePage = instantiate(meConfig);
const missingMeModals = modals.length;
const missingMeCalls = albumTestCalls.length;
missingMePage.exportAllMedia();
check('me export with missing files asks privacy for the remaining photo and video',
  privacyUtil.consumePendingHint() === 'saveMediaToPhotosAlbum');
pendingPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const missingMeModal = modals.slice(missingMeModals).find((m) => m.title === '导出到手机相册');
const missingMeSaved = albumTestCalls.slice(missingMeCalls);
check('me export confirm modal counts existing media and notes skipped files',
  !!missingMeModal && missingMeModal.content.indexOf('将保存全部 1 张照片、1 段视频') >= 0 &&
    missingMeModal.content.indexOf('另有 1 张照片、1 段视频的文件不在本机，将跳过。') >= 0,
  JSON.stringify(missingMeModal && missingMeModal.content));
check('me export skips missing files and saves only the existing photo',
  missingMeSaved.length === 1 && missingMeSaved[0].filePath === '/userdata/photos/album-keep.jpg',
  JSON.stringify(missingMeSaved.map((c) => c.filePath)));
if (missingMeSaved.length) missingMeSaved[0].success();
await new Promise((resolve) => setTimeout(resolve, 10));
const missingMeVideoCalls = albumTestCalls.slice(missingMeCalls + 1);
check('me export then saves the existing video and skips the missing one',
  missingMeVideoCalls.length === 1 && missingMeVideoCalls[0].filePath === '/userdata/videos/album-keep.mp4',
  JSON.stringify(missingMeVideoCalls.map((c) => c.filePath)));
if (missingMeVideoCalls.length) missingMeVideoCalls[0].success();
await new Promise((resolve) => setTimeout(resolve, 10));

storage[store.KEY] = [{
  id: 'me-missing-photo-only', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/album-lost.jpg'], videos: [{ src: 'local://videos/album-keep.mp4', thumb: '' }], createdAt: 1
}];
pendingPrivacy = null;
const missingPhotoOnlyMe = instantiate(meConfig);
missingPhotoOnlyMe.exportAllMedia();
check('me export with only missing photos asks privacy with video-only copy',
  privacyUtil.consumePendingHint() === 'saveVideoToPhotosAlbum');

storage[store.KEY] = [{
  id: 'me-all-missing-album', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: ['local://photos/album-lost.jpg'], videos: [{ src: 'local://videos/album-lost.mp4', thumb: '' }], createdAt: 1
}];
pendingPrivacy = null;
const allMissingMePage = instantiate(meConfig);
const allMissingMeModals = modals.length;
const allMissingMeCalls = albumTestCalls.length;
allMissingMePage.exportAllMedia();
const allMissingMeModal = modals.slice(allMissingMeModals).find((m) => m.title === '媒体文件不在本机');
check('me export with all files missing explains instead of asking privacy or exporting',
  !!allMissingMeModal && pendingPrivacy === null && allMissingMePage.exporting === false &&
    albumTestCalls.length === allMissingMeCalls && allMissingMeModal.content.indexOf('1 张照片、1 段视频') >= 0,
  JSON.stringify({ modal: allMissingMeModal && allMissingMeModal.content, pending: !!pendingPrivacy,
    exporting: allMissingMePage.exporting, calls: albumTestCalls.length - allMissingMeCalls }));

storage[store.KEY] = [{
  id: 'city-missing-album', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/album-keep-city.jpg', 'local://photos/album-lost.jpg'], favorites: [],
  photoThumbs: {}, videos: [{ src: 'local://videos/album-lost.mp4', thumb: '' }], createdAt: 1
}];
pendingPrivacy = null;
const missingCitySave = instantiate(cityConfig);
missingCitySave.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
missingCitySave.onShow();
const missingCityModals = modals.length;
const missingCityCalls = albumTestCalls.length;
missingCitySave.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
check('city saveVisitMedia with missing files asks privacy for the existing photo only',
  privacyUtil.consumePendingHint() === 'saveImageToPhotosAlbum');
pendingPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const missingCityModal = modals.slice(missingCityModals).find((m) => m.title === '保存到手机相册');
const missingCitySaved = albumTestCalls.slice(missingCityCalls);
check('city saveVisitMedia confirm modal counts existing media and notes skipped files',
  !!missingCityModal && missingCityModal.content.indexOf('将保存 1 张照片。') >= 0 &&
    missingCityModal.content.indexOf('段视频。') < 0 &&
    missingCityModal.content.indexOf('另有 1 张照片、1 段视频的文件不在本机，将跳过。') >= 0,
  JSON.stringify(missingCityModal && missingCityModal.content));
check('city saveVisitMedia skips missing files and saves only existing media',
  missingCitySaved.length === 1 && missingCitySaved[0].filePath === '/userdata/photos/album-keep-city.jpg',
  JSON.stringify(missingCitySaved.map((c) => c.filePath)));
if (missingCitySaved.length) missingCitySaved[0].success();
await new Promise((resolve) => setTimeout(resolve, 10));

storage[store.KEY] = [{
  id: 'city-all-missing-album', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/album-lost.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1
}];
pendingPrivacy = null;
const allMissingCitySave = instantiate(cityConfig);
allMissingCitySave.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
allMissingCitySave.onShow();
const allMissingCityModals = modals.length;
const allMissingCityCalls = albumTestCalls.length;
allMissingCitySave.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
const allMissingCityModal = modals.slice(allMissingCityModals).find((m) => m.title === '媒体文件不在本机');
check('city saveVisitMedia with all files missing explains and does not hold the export lock',
  !!allMissingCityModal && pendingPrivacy === null && !allMissingCitySave.batchVisitMedia &&
    albumTestCalls.length === allMissingCityCalls && allMissingCityModal.content.indexOf('1 张照片') >= 0,
  JSON.stringify({ modal: allMissingCityModal && allMissingCityModal.content, pending: !!pendingPrivacy,
    locked: allMissingCitySave.batchVisitMedia, calls: albumTestCalls.length - allMissingCityCalls }));

storage[store.KEY] = [{
  id: 'city-missing-select', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/album-keep-city.jpg', 'local://photos/album-lost.jpg'], favorites: [],
  photoThumbs: {}, videos: [], createdAt: 1
}];
pendingPrivacy = null;
const missingSelectCity = instantiate(cityConfig);
missingSelectCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
missingSelectCity.onShow();
missingSelectCity.enterSelectMode();
missingSelectCity.toggleSelectAll();
const missingSelectModals = modals.length;
const missingSelectCalls = albumTestCalls.length;
missingSelectCity.saveSelected();
pendingPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const missingSelectModal = modals.slice(missingSelectModals).find((m) => m.title === '保存到手机相册');
const missingSelectSaved = albumTestCalls.slice(missingSelectCalls);
check('city saveSelected skips missing files, counts only existing photos and notes skipped ones',
  !!missingSelectModal && missingSelectModal.content === '将保存选中的 1 张照片。另有 1 张照片的文件不在本机，将跳过。' &&
    missingSelectSaved.length === 1 && missingSelectSaved[0].filePath === '/userdata/photos/album-keep-city.jpg',
  JSON.stringify({ modal: missingSelectModal && missingSelectModal.content, saved: missingSelectSaved.map((c) => c.filePath) }));
if (missingSelectSaved.length) missingSelectSaved[0].success();
await new Promise((resolve) => setTimeout(resolve, 10));

storage[store.KEY] = [{
  id: 'city-all-missing-select', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/album-lost.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1
}];
pendingPrivacy = null;
const allMissingSelectCity = instantiate(cityConfig);
allMissingSelectCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
allMissingSelectCity.onShow();
allMissingSelectCity.enterSelectMode();
allMissingSelectCity.toggleSelectAll();
const allMissingSelectModals = modals.length;
const allMissingSelectCalls = albumTestCalls.length;
allMissingSelectCity.saveSelected();
const allMissingSelectModal = modals.slice(allMissingSelectModals).find((m) => m.title === '媒体文件不在本机');
check('city saveSelected with all selected files missing explains instead of exporting',
  !!allMissingSelectModal && pendingPrivacy === null && albumTestCalls.length === allMissingSelectCalls &&
    allMissingSelectModal.content.indexOf('1 张照片') >= 0,
  JSON.stringify({ modal: allMissingSelectModal && allMissingSelectModal.content, pending: !!pendingPrivacy,
    calls: albumTestCalls.length - allMissingSelectCalls }));
photoUtil.pathExists = origPathExistsAlbum;

// —— 添加页保存媒体期间离开页面：停止后续保存、清理已写入的本地文件、不写回旅程记录 ——
const origSavePhotoSetForLeave = photoUtil.savePhotoSet;
const origSaveVideoForLeave = photoUtil.saveVideo;
const origRemovePhotoForLeave = photoUtil.removePhoto;
const origRemoveVideoForLeave = photoUtil.removeVideo;
const leaveAddRemoved = [];
photoUtil.removePhoto = (path) => { leaveAddRemoved.push(path); };
photoUtil.removeVideo = (path) => { leaveAddRemoved.push(path); };
const pendingPhotoSetsForLeave = [];
let leaveSaveVideoCalls = 0;
photoUtil.savePhotoSet = (photo) => new Promise((resolve) => {
  pendingPhotoSetsForLeave.push({ photo: photo, resolve: resolve });
});
photoUtil.saveVideo = () => {
  leaveSaveVideoCalls++;
  return Promise.resolve({ src: 'local://videos/leave/0.mp4', thumb: 'local://videos/leave/0_t.jpg', size: 10 });
};

delete storage[store.KEY];
const leaveAddNew = instantiate(addConfig);
leaveAddNew.onLoad({ place: encodeURIComponent('杭州'), date: '2025-08-12' });
leaveAddNew.setData({ photos: ['/tmp/leave-1.jpg', '/tmp/leave-2.jpg'] });
leaveAddNew.save();
await new Promise((resolve) => setTimeout(resolve, 10));
const leaveAddFirstPending = pendingPhotoSetsForLeave.length;
leaveAddNew.onUnload();
pendingPhotoSetsForLeave[0].resolve({ src: 'local://photos/leave/0.jpg', thumb: 'local://photos/leave/0_thumb.jpg' });
await new Promise((resolve) => setTimeout(resolve, 30));
check('add page unload during media save stops remaining saves, rolls back files and skips store write',
  leaveAddFirstPending === 1 && pendingPhotoSetsForLeave.length === 1 &&
    leaveAddRemoved.indexOf('local://photos/leave/0.jpg') >= 0 &&
    leaveAddRemoved.indexOf('local://photos/leave/0_thumb.jpg') >= 0 &&
    !(storage[store.KEY] || []).some((v) => v && v.place === '杭州'),
  JSON.stringify({ pending: pendingPhotoSetsForLeave.length, removed: leaveAddRemoved, stored: (storage[store.KEY] || []).length }));

storage[store.KEY] = [{
  id: 'leave-append', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', note: '旧备注', photos: ['local://photos/old.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1
}];
pendingPhotoSetsForLeave.length = 0;
leaveAddRemoved.length = 0;
const leaveAddAppend = instantiate(addConfig);
leaveAddAppend.onLoad({ visitId: encodeURIComponent('leave-append') });
leaveAddAppend.setData({ photos: ['/tmp/leave-3.jpg'] });
leaveAddAppend.save();
await new Promise((resolve) => setTimeout(resolve, 10));
leaveAddAppend.onUnload();
pendingPhotoSetsForLeave[0].resolve({ src: 'local://photos/leave/1.jpg', thumb: 'local://photos/leave/1_thumb.jpg' });
await new Promise((resolve) => setTimeout(resolve, 30));
const appendAfterLeave = (storage[store.KEY] || []).find((v) => v.id === 'leave-append');
check('append page unload during media save keeps stored visit untouched and rolls back files',
  appendAfterLeave && JSON.stringify(appendAfterLeave.photos) === JSON.stringify(['local://photos/old.jpg']) &&
    leaveAddRemoved.indexOf('local://photos/leave/1.jpg') >= 0 &&
    leaveAddRemoved.indexOf('local://photos/leave/1_thumb.jpg') >= 0,
  JSON.stringify({ photos: appendAfterLeave && appendAfterLeave.photos, removed: leaveAddRemoved }));

delete storage[store.KEY];
pendingPhotoSetsForLeave.length = 0;
leaveAddRemoved.length = 0;
leaveSaveVideoCalls = 0;
const leaveAddMixed = instantiate(addConfig);
leaveAddMixed.onLoad({ place: encodeURIComponent('杭州'), date: '2025-08-12' });
leaveAddMixed.setData({
  photos: ['/tmp/leave-4.jpg'],
  videos: [{ tempFilePath: '/tmp/leave-v.mp4', thumbTempFilePath: '/tmp/leave-v.jpg', duration: 5, size: 1024 }]
});
leaveAddMixed.save();
await new Promise((resolve) => setTimeout(resolve, 10));
leaveAddMixed.onUnload();
pendingPhotoSetsForLeave[0].resolve({ src: 'local://photos/leave/2.jpg', thumb: 'local://photos/leave/2_thumb.jpg' });
await new Promise((resolve) => setTimeout(resolve, 30));
check('add page unload after photo save does not start video save or store visit',
  pendingPhotoSetsForLeave.length === 1 && leaveSaveVideoCalls === 0 &&
    !(storage[store.KEY] || []).some((v) => v && v.place === '杭州'),
  JSON.stringify({ videos: leaveSaveVideoCalls, stored: (storage[store.KEY] || []).length }));

// —— 添加页保存媒体期间离开页面：立即收起本页的加载遮罩，晚到回调不再重复 hideLoading ——
const prevShowLoadingForSave = wx.showLoading;
const prevHideLoadingForSave = wx.hideLoading;
let saveLoadingShows = 0;
let saveLoadingHides = 0;
wx.showLoading = () => { saveLoadingShows++; };
wx.hideLoading = () => { saveLoadingHides++; };
delete storage[store.KEY];
pendingPhotoSetsForLeave.length = 0;
const loadingLeaveAdd = instantiate(addConfig);
loadingLeaveAdd.onLoad({ place: encodeURIComponent('杭州'), date: '2025-08-12' });
loadingLeaveAdd.setData({ photos: ['/tmp/loading-leave.jpg'] });
loadingLeaveAdd.save();
loadingLeaveAdd.onUnload();
const hidesRightAfterUnload = saveLoadingHides;
pendingPhotoSetsForLeave[pendingPhotoSetsForLeave.length - 1].resolve({ src: 'local://photos/loading/0.jpg', thumb: 'local://photos/loading/0_thumb.jpg' });
await new Promise((resolve) => setTimeout(resolve, 30));
// 初始「保存 0/1」与 progress(1) 各显示一次加载框，卸载时收起一次且只收起一次
check('add page unload hides save loading immediately and late resolve does not hide again',
  saveLoadingShows === 2 && hidesRightAfterUnload === 1 && saveLoadingHides === 1,
  JSON.stringify({ shows: saveLoadingShows, hidesRightAfterUnload, hides: saveLoadingHides }));
wx.showLoading = prevShowLoadingForSave;
wx.hideLoading = prevHideLoadingForSave;

photoUtil.savePhotoSet = origSavePhotoSetForLeave;
photoUtil.saveVideo = origSaveVideoForLeave;
photoUtil.removePhoto = origRemovePhotoForLeave;
photoUtil.removeVideo = origRemoveVideoForLeave;

// —— 精选瞬间/全部旅程：同段旅程重复照片只列一次；空地点旅程跳转用原始空地点 ——
delete storage[store.KEY];
storage[store.KEY] = [{
  id: 'hl-edge', countryId: '156', countryZh: '中国', place: '', date: '2025-08-12',
  photos: ['local://photos/e1.jpg', 'local://photos/e1.jpg'], favorites: ['local://photos/e1.jpg'],
  photoThumbs: {}, videos: [], createdAt: 1
}];
const origPathExistsHl = photoUtil.pathExists;
photoUtil.pathExists = () => true;
const hlEdge = instantiate(highlightsConfig);
hlEdge.onShow();
photoUtil.pathExists = origPathExistsHl;
const hlEdgeItem = hlEdge.items[0];
const hlBefore = navUrls.length;
hlEdge.openVisit(hlEdgeItem);
const hlUrl = navUrls[navUrls.length - 1] || '';
check('highlights dedupes repeated photo path and links place-less visit with raw empty place',
  hlEdge.items.length === 1 && hlEdge.data.total === 1 && hlEdge.data.groups[0].count === 1 &&
    hlEdgeItem.place === '旅行足迹' && hlEdgeItem.rawPlace === '' &&
    navUrls.length === hlBefore + 1 && hlUrl.indexOf('place=&') >= 0,
  JSON.stringify({ items: hlEdge.items.length, url: hlUrl }));

const journeyEdge = instantiate(journeysConfig);
journeyEdge.onShow();
const journeyEdgeItem = journeyEdge.data.groups[0].items[0];
const jeBefore = navUrls.length;
journeyEdge.openVisit({ currentTarget: { dataset: {
  country: journeyEdgeItem.countryId, place: journeyEdgeItem.rawPlace, countryZh: journeyEdgeItem.countryZh,
  provinceCode: journeyEdgeItem.provinceCode, prefecture: journeyEdgeItem.prefecture } } });
const jeUrl = navUrls[navUrls.length - 1] || '';
check('journeys list keeps display fallback but exposes raw place for navigation',
  journeyEdgeItem.place === '旅行足迹' && journeyEdgeItem.rawPlace === '' &&
    navUrls.length === jeBefore + 1 && jeUrl.indexOf('place=&') >= 0,
  JSON.stringify({ place: journeyEdgeItem.place, raw: journeyEdgeItem.rawPlace, url: jeUrl }));

// —— 打开城市页的链接：异常存储里旧旅程没有 countryId 时不能拼出 countryId=undefined ——
const legacyNoCountry = {
  id: 'legacy-no-country', place: '杭州', provinceCode: '02', date: '2025-08-12',
  photos: ['local://photos/legacy1.jpg'], favorites: ['local://photos/legacy1.jpg'],
  photoThumbs: {}, videos: [], createdAt: 1
};
storage[store.KEY] = [legacyNoCountry];
const legacyCalendar = instantiate(calendarConfig);
legacyCalendar.onLoad({});
legacyCalendar.onShow();
const calendarNavBefore = navUrls.length;
legacyCalendar.openDay({ currentTarget: { dataset: { date: '2025-08-12' } } });
const legacyCalendarUrl = navUrls[navUrls.length - 1] || '';
check('calendar city link omits undefined countryId for legacy visit',
  navUrls.length === calendarNavBefore + 1 &&
    legacyCalendarUrl.indexOf('countryId=&') >= 0 && legacyCalendarUrl.indexOf('undefined') < 0,
  legacyCalendarUrl);

const origPathExistsLegacy = photoUtil.pathExists;
photoUtil.pathExists = () => true;
const legacyHighlights = instantiate(highlightsConfig);
legacyHighlights.onShow();
const legacyHighlightItem = legacyHighlights.items[0];
const highlightsNavBefore = navUrls.length;
legacyHighlights.openVisit(legacyHighlightItem);
photoUtil.pathExists = origPathExistsLegacy;
const legacyHighlightUrl = navUrls[navUrls.length - 1] || '';
check('highlights city link omits undefined countryId for legacy visit',
  legacyHighlights.items.length === 1 && navUrls.length === highlightsNavBefore + 1 &&
    legacyHighlightUrl.indexOf('countryId=&') >= 0 && legacyHighlightUrl.indexOf('undefined') < 0,
  legacyHighlightUrl);

const origVisitBytesLegacy = photoUtil.visitBytes;
photoUtil.visitBytes = () => 2048;
const legacyMe = instantiate(meConfig);
legacyMe.onShow();
photoUtil.visitBytes = origVisitBytesLegacy;
const meNavBefore = navUrls.length;
legacyMe.openStorageCity({ currentTarget: { dataset: { index: 0 } } });
const legacyMeUrl = navUrls[navUrls.length - 1] || '';
check('me storage city link omits undefined countryId for legacy visit',
  legacyMe.data.topStorage.length === 1 && navUrls.length === meNavBefore + 1 &&
    legacyMeUrl.indexOf('countryId=&') >= 0 && legacyMeUrl.indexOf('undefined') < 0,
  legacyMeUrl);

const legacyJourneysNavBefore = navUrls.length;
journeyEdge.openVisit({ currentTarget: { dataset: {
  place: '杭州', countryZh: '中国', provinceCode: '02', prefecture: '' } } });
const legacyJourneyUrl = navUrls[navUrls.length - 1] || '';
check('journeys city link treats missing dataset country as empty',
  navUrls.length === legacyJourneysNavBefore + 1 &&
    legacyJourneyUrl.indexOf('countryId=&') >= 0 && legacyJourneyUrl.indexOf('undefined') < 0,
  legacyJourneyUrl);

// 城市页收到空 countryId 链接仍能匹配没有 countryId 的旧旅程；非数字坐标按无坐标处理
const legacyCity = instantiate(cityConfig);
legacyCity.onLoad({ countryId: '', place: encodeURIComponent('杭州'), countryZh: '', provinceCode: '02', lon: 'abc', lat: 'def' });
legacyCity.onShow();
check('city page matches legacy visit with empty countryId and drops non-numeric coords',
  legacyCity.data.visits.length === 1 && legacyCity.data.lon === null && legacyCity.data.lat === null &&
    legacyCity.data.countryId === '',
  JSON.stringify({ visits: legacyCity.data.visits.length, lon: legacyCity.data.lon, lat: legacyCity.data.lat }));
const legacyFromProvince = instantiate(cityConfig);
legacyFromProvince.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: '中国', provinceCode: '02' });
legacyFromProvince.onShow();
check('city page opened with domestic countryId matches legacy visit missing countryId',
  legacyFromProvince.data.visits.length === 1 && legacyFromProvince.data.visits[0].id === 'legacy-no-country',
  JSON.stringify(legacyFromProvince.data.visits.map((v) => v.id)));
const numericCity = instantiate(cityConfig);
numericCity.onLoad({ countryId: '', place: encodeURIComponent('杭州'), provinceCode: '02', lon: '120.1551', lat: '30.2741' });
check('city page keeps numeric coordinates from share link',
  numericCity.data.lon === 120.1551 && numericCity.data.lat === 30.2741,
  JSON.stringify({ lon: numericCity.data.lon, lat: numericCity.data.lat }));
const shareNoCountryCity = instantiate(cityConfig);
shareNoCountryCity.onLoad({ countryId: '', place: encodeURIComponent('杭州'), provinceCode: '02' });
const shareNoCountryMsg = shareNoCountryCity.onShareAppMessage();
const shareNoCountryTl = shareNoCountryCity.onShareTimeline();
check('city share title omits empty countryZh instead of double spacing',
  shareNoCountryMsg.title === '杭州 的旅程手账' && shareNoCountryTl.title === '杭州 的旅程手账' &&
    shareNoCountryTl.query.indexOf('countryId=&') >= 0,
  JSON.stringify({ msg: shareNoCountryMsg.title, tl: shareNoCountryTl.title }));
const shareBlankCity = instantiate(cityConfig);
shareBlankCity.onLoad({ countryId: '156', place: '' });
check('city share title falls back when place is empty',
  shareBlankCity.onShareAppMessage().title === '我的旅行手账',
  shareBlankCity.onShareAppMessage().title);
// 境外地点与国家同名（日本 · 日本）时城市页导航标题与分享标题省略国家名；普通境外城市保留
const selfCountryCity = instantiate(cityConfig);
selfCountryCity.onLoad({ countryId: '392', place: encodeURIComponent('日本'), countryZh: encodeURIComponent('日本') });
selfCountryCity.onShow();
const foreignCity = instantiate(cityConfig);
foreignCity.onLoad({ countryId: '392', place: encodeURIComponent('东京'), countryZh: encodeURIComponent('日本') });
foreignCity.onShow();
check('city nav and share titles omit repeated country name for foreign self-place',
  navTitles[navTitles.length - 2] === '日本' && navTitles[navTitles.length - 1] === '东京 · 日本' &&
    selfCountryCity.onShareAppMessage().title === '日本 的旅程手账' &&
    foreignCity.onShareAppMessage().title === '东京 · 日本 的旅程手账',
  JSON.stringify({
    navTitles: navTitles.slice(-2),
    selfShare: selfCountryCity.onShareAppMessage().title,
    tokyoShare: foreignCity.onShareAppMessage().title
  }));

const shareMenuCalls = [];
wx.showShareImageMenu = (opts) => { shareMenuCalls.push(opts); };
const leaveFlipShare = instantiate(flipbookConfig);
leaveFlipShare.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
leaveFlipShare.shareCurrentPhoto({ src: 'local://photos/f1.jpg' });
leaveFlipShare.onUnload();
await new Promise((resolve) => setTimeout(resolve, 10));
check('flipbook share sheet does not open after unload',
  shareMenuCalls.length === 0, JSON.stringify(shareMenuCalls.length));

// —— 只填省名的旅程带残留地级市字段：按省份名打开城市页仍能看到旅程；按残留城市打开则不显示 ——
storage[store.KEY] = [{
  id: 'province-only-city', countryId: '156', countryZh: '中国', place: '浙江', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/pc1.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1
}];
const provinceOnlyCity = instantiate(cityConfig);
provinceOnlyCity.onLoad({ countryId: '156', place: encodeURIComponent('浙江'), countryZh: encodeURIComponent('中国'), provinceCode: '02', prefecture: encodeURIComponent('杭州') });
provinceOnlyCity.onShow();
check('city page opened by province-only visit ignores stale prefecture and lists the visit',
  provinceOnlyCity.data.place === '浙江' && !provinceOnlyCity.prefecture &&
    provinceOnlyCity.data.visits.length === 1 && provinceOnlyCity.data.visits[0].id === 'province-only-city',
  JSON.stringify({ place: provinceOnlyCity.data.place, pref: provinceOnlyCity.prefecture && provinceOnlyCity.prefecture.name, visits: provinceOnlyCity.data.visits.length }));
const stalePrefCity = instantiate(cityConfig);
stalePrefCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02', prefecture: encodeURIComponent('杭州') });
stalePrefCity.onShow();
check('stale prefecture visit does not show up in that city page',
  stalePrefCity.data.visits.length === 0,
  JSON.stringify(stalePrefCity.data.visits.length));

// —— 恢复默认封面写入本地存储失败时如实提示，不能假装已恢复 ——
storage['pj_book_covers_v1'] = { '02|杭州': 'local://photos/hc1.jpg' };
const coverRestoreFlip = instantiate(flipbookConfig);
coverRestoreFlip.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const origCoverSetStorage = wx.setStorageSync;
wx.setStorageSync = () => { throw new Error('quota exceeded'); };
const coverToastBefore = toasts.length;
coverRestoreFlip.restoreBookCover();
wx.setStorageSync = origCoverSetStorage;
check('flipbook restore cover reports failure and keeps override when storage write fails',
  toasts.length === coverToastBefore + 1 && toasts[toasts.length - 1].title === '封面保存失败' &&
    storage['pj_book_covers_v1']['02|杭州'] === 'local://photos/hc1.jpg',
  JSON.stringify({ toast: toasts[toasts.length - 1] && toasts[toasts.length - 1].title, covers: storage['pj_book_covers_v1'] }));
const coverSuccessBefore = toasts.length;
coverRestoreFlip.restoreBookCover();
check('flipbook restore cover clears override when storage write succeeds',
  !storage['pj_book_covers_v1']['02|杭州'] &&
    toasts[toasts.length - 1].title === '已恢复默认封面' && toasts.length === coverSuccessBefore + 1,
  JSON.stringify({ toast: toasts[toasts.length - 1] && toasts[toasts.length - 1].title, covers: storage['pj_book_covers_v1'] }));
delete storage['pj_book_covers_v1'];

// —— 海报深链省码：过期/错写的 provinceCode 以地名解析结果为准，不再把有照片的城市海报过滤成 0 段 ——
storage[store.KEY] = [
  { id: 'poster-stale', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: ['local://photos/ps1/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const staleCodePoster = instantiate(posterConfig);
staleCodePoster.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '99' });
check('poster resolves place over stale province code',
  staleCodePoster.data.tripCount === 1 && staleCodePoster.data.photoCount === 1 &&
    staleCodePoster.data.place === '杭州' && staleCodePoster.query.provinceCode === '02',
  JSON.stringify({ trips: staleCodePoster.data.tripCount, photos: staleCodePoster.data.photoCount, code: staleCodePoster.query.provinceCode }));
const posterShare = staleCodePoster.onShareAppMessage();
const posterTimeline = staleCodePoster.onShareTimeline();
check('poster timeline shares same query as app message',
  posterShare.path.indexOf('?') >= 0 && posterTimeline &&
    posterTimeline.query === posterShare.path.slice(posterShare.path.indexOf('?') + 1) &&
    posterTimeline.query.indexOf('from=share') >= 0 && posterTimeline.query.indexOf(encodeURIComponent('杭州')) >= 0 &&
    posterTimeline.title === posterShare.title,
  JSON.stringify({ title: posterTimeline && posterTimeline.title, query: posterTimeline && posterTimeline.query }));
const invalidPosterTl = instantiate(posterConfig);
invalidPosterTl.onLoad({ year: 'invalid' });
const invalidPosterShare = invalidPosterTl.onShareAppMessage();
const invalidPosterTimeline = invalidPosterTl.onShareTimeline();
check('poster timeline on invalid link forwards invalid marker',
  invalidPosterTimeline && invalidPosterTimeline.query === invalidPosterShare.path.slice(invalidPosterShare.path.indexOf('?') + 1) &&
    invalidPosterTimeline.query.indexOf('year=invalid') >= 0 && invalidPosterTimeline.query.indexOf('from=share') >= 0,
  JSON.stringify({ query: invalidPosterTimeline && invalidPosterTimeline.query }));

// —— 空地点小书：展示名回退「旅行」，但书架打开与最近翻看校验按原始空地点 ——
storage[store.KEY] = [
  { id: 'blank-book', countryId: '392', countryZh: '日本', place: '   ', date: '2025-05-01',
    photos: ['local://photos/bk/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
delete storage['pj_last_book_v1'];
const blankBooks = instantiate(booksConfig);
blankBooks.onLoad({});
blankBooks.onShow();
const blankBook = blankBooks.data.books[0];
check('blank place book keeps display fallback and raw place',
  blankBooks.data.books.length === 1 && blankBook && blankBook.name === '旅行' && blankBook.place === '',
  JSON.stringify(blankBooks.data.books.map((b) => ({ name: b.name, place: b.place }))));
const blankNavBefore = navUrls.length;
blankBooks.openBook({ currentTarget: { dataset: { index: 0 } } });
const blankUrl = navUrls[navUrls.length - 1];
check('books openBook uses raw place for blank place book',
  navUrls.length === blankNavBefore + 1 && blankUrl && blankUrl.indexOf('place=&') >= 0 && blankUrl.indexOf('lon=') < 0,
  blankUrl);
const blankFlip = instantiate(flipbookConfig);
blankFlip.onLoad({ countryId: '392', place: '', countryZh: '日本' });
check('flipbook opened with blank place shows blank place book photos',
  blankFlip.data.pages.length === 3 && blankFlip.data.totalPhotos === 1,
  JSON.stringify({ pages: blankFlip.data.pages.length, photos: blankFlip.data.totalPhotos }));
const blankResumeBooks = instantiate(booksConfig);
blankResumeBooks.onLoad({});
blankResumeBooks.onShow();
check('blank place book stays as valid resume book',
  !!blankResumeBooks.data.resume, JSON.stringify(blankResumeBooks.data.resume));
delete storage['pj_last_book_v1'];

// —— 空地点小书按省份区分：台湾与大陆空地点小书打开时不再互相混入旅程，且长按能设置本书封面 ——
storage[store.KEY] = [
  { id: 'blank-tw', countryId: '158', countryZh: '中国台湾省', provinceCode: 'TW', place: '', date: '2025-05-01',
    photos: ['local://photos/btw/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 },
  { id: 'blank-cn', countryId: '156', countryZh: '中国', place: '  ', date: '2025-05-02',
    photos: ['local://photos/bcn/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 }
];
delete storage['pj_last_book_v1'];
delete storage['pj_book_covers_v1'];
const blankSplitBooks = instantiate(booksConfig);
blankSplitBooks.onLoad({});
blankSplitBooks.onShow();
const blankTwBook = blankSplitBooks.data.books.find((b) => b.provinceCode === 'TW');
const blankCnBook = blankSplitBooks.data.books.find((b) => !b.provinceCode);
check('blank place books split by province with distinct keys',
  blankSplitBooks.data.books.length === 2 && !!blankTwBook && !!blankCnBook &&
    blankTwBook.key === 'TW|' && blankCnBook.key === '|' && blankTwBook.place === '' && blankCnBook.place === '',
  JSON.stringify(blankSplitBooks.data.books.map((b) => ({ key: b.key, code: b.provinceCode }))));
const blankTwFlip = instantiate(flipbookConfig);
blankTwFlip.onLoad({ countryId: '158', place: '', countryZh: encodeURIComponent('中国台湾省'), provinceCode: 'TW' });
check('Taiwan blank place book shows only its own visit',
  blankTwFlip.data.totalPhotos === 1 && blankTwFlip.data.pages[1] && blankTwFlip.data.pages[1].visitId === 'blank-tw',
  JSON.stringify(blankTwFlip.data.pages.map((p) => p.visitId)));
check('blank place book gets a cover key so long-press can set cover',
  blankTwFlip.bookKey === 'TW|', blankTwFlip.bookKey);
blankTwFlip.setBookCover('local://photos/btw/a.jpg');
check('blank place book cover override saved under its key',
  storage['pj_book_covers_v1'] && storage['pj_book_covers_v1']['TW|'] === 'local://photos/btw/a.jpg',
  JSON.stringify(storage['pj_book_covers_v1']));
const blankCnFlip = instantiate(flipbookConfig);
blankCnFlip.onLoad({ countryId: '156', place: '', countryZh: encodeURIComponent('中国'), provinceCode: '' });
check('mainland blank place book shows only its own visit',
  blankCnFlip.data.totalPhotos === 1 && blankCnFlip.data.pages[1] && blankCnFlip.data.pages[1].visitId === 'blank-cn' &&
    blankCnFlip.bookKey === '|',
  JSON.stringify({ visits: blankCnFlip.data.pages.map((p) => p.visitId), key: blankCnFlip.bookKey }));
delete storage['pj_book_covers_v1'];
delete storage['pj_last_book_v1'];

// —— 翻页手账长按：包内示例占位图不提供保存到相册/分享给朋友，也不写进手机相册 ——
storage[store.KEY] = [
  { id: 'seed-look', countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-12',
    photos: ['/images/seed/bamboo.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const lookSheets = [];
const origLookActionSheet = wx.showActionSheet;
const origShareImageMenu = wx.showShareImageMenu;
wx.showActionSheet = (opts) => { lookSheets.push(opts.itemList); };
wx.showShareImageMenu = () => {};
const seedLookFlip = instantiate(flipbookConfig);
seedLookFlip.onLoad({ countryId: '156', place: encodeURIComponent('北京'), countryZh: encodeURIComponent('中国'), provinceCode: '22' });
seedLookFlip.setData({ index: 1 });
seedLookFlip.onLongPress();
const seedLookSheet = lookSheets[lookSheets.length - 1] || [];
check('flipbook seed photo menu omits save and share',
  seedLookSheet.indexOf('查看大图') >= 0 && seedLookSheet.indexOf('保存到相册') < 0 &&
    seedLookSheet.indexOf('分享给朋友') < 0,
  JSON.stringify(seedLookSheet));
const seedLookToastBefore = toasts.length;
seedLookFlip.saveCurrentPhoto(seedLookFlip.data.pages[1]);
seedLookFlip.shareCurrentPhoto(seedLookFlip.data.pages[1]);
check('flipbook seed photo save/share guarded with toast',
  toasts.length === seedLookToastBefore + 2 && toasts[toasts.length - 2].title === '示例图片不能保存' &&
    toasts[toasts.length - 1].title === '示例图片不能分享',
  JSON.stringify(toasts.slice(seedLookToastBefore).map((t) => t.title)));
storage[store.KEY] = [
  { id: 'user-look', countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-12',
    photos: ['local://photos/look/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const userLookFlip = instantiate(flipbookConfig);
userLookFlip.onLoad({ countryId: '156', place: encodeURIComponent('北京'), countryZh: encodeURIComponent('中国'), provinceCode: '22' });
userLookFlip.setData({ index: 1 });
userLookFlip.onLongPress();
const userLookSheet = lookSheets[lookSheets.length - 1] || [];
check('flipbook user photo menu keeps save and share',
  userLookSheet.indexOf('保存到相册') >= 0 && userLookSheet.indexOf('分享给朋友') >= 0,
  JSON.stringify(userLookSheet));
wx.showActionSheet = origLookActionSheet;
if (origShareImageMenu === undefined) delete wx.showShareImageMenu;
else wx.showShareImageMenu = origShareImageMenu;

// —— 小书省份筛选栏隐藏（只剩一个省份有书）时旧筛选复位为「全部」，境外小书不被藏起来 ——
storage[store.KEY] = [
  { id: 'flt-hz', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-08-12',
    photos: ['local://photos/flt/a.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 },
  { id: 'flt-tyo', countryId: '392', countryZh: '日本', place: '东京', date: '2025-08-13',
    photos: ['local://photos/flt/b.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 }
];
delete storage['pj_last_book_v1'];
const filterBooksPage = instantiate(booksConfig);
filterBooksPage.onLoad({});
filterBooksPage.onShow();
check('books page lists domestic and foreign books with single province bar hidden',
  filterBooksPage.data.books.length === 2 && filterBooksPage.data.provinces.length === 1,
  JSON.stringify({ books: filterBooksPage.data.books.length, provinces: filterBooksPage.data.provinces.length }));
filterBooksPage.setData({ filterProvince: '02' });
filterBooksPage.load();
check('books page resets stale province filter when filter bar is hidden',
  filterBooksPage.data.filterProvince === 'all' && filterBooksPage.data.books.length === 2,
  JSON.stringify({ filterProvince: filterBooksPage.data.filterProvince, books: filterBooksPage.data.books.length }));
delete storage['pj_last_book_v1'];

// —— 最近翻看：本机媒体文件全丢失后继续翻看卡片不再显示，存储里的旧记录一并清理 ——
storage[store.KEY] = [
  { id: 'gone-book', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-08-12',
    photos: ['local://photos/gone-book/a.jpg'], videos: [], photoThumbs: {}, createdAt: 1 }
];
storage['pj_last_book_v1'] = { path: '/pages/flipbook/index?countryId=156&place=' + encodeURIComponent('杭州'), name: '杭州', cover: '', at: 1 };
const origFsForResume = wx.getFileSystemManager;
wx.getFileSystemManager = () => ({
  accessSync() { throw new Error('no such file'); },
  statSync() { throw new Error('no such file'); }
});
const goneResumeBooks = instantiate(booksConfig);
goneResumeBooks.onLoad({});
goneResumeBooks.onShow();
wx.getFileSystemManager = origFsForResume;
check('books page hides resume card when local media files are missing',
  goneResumeBooks.data.books.length === 1 && goneResumeBooks.data.resume === null && storage['pj_last_book_v1'] === undefined,
  JSON.stringify({ resume: goneResumeBooks.data.resume, stored: storage['pj_last_book_v1'] }));
delete storage['pj_last_book_v1'];

// —— 书架摘要只列实际存在的媒体类别：纯视频书架不写「0 张照片」，混合书架按实际类别拼接 ——
storage[store.KEY] = [
  { id: 'vid-book', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-08-12',
    photos: [], videos: [{ src: 'local://videos/vb/a.mp4', thumb: '', duration: 5 }], photoThumbs: {}, createdAt: 1 }
];
delete storage['pj_last_book_v1'];
const videoOnlyBooks = instantiate(booksConfig);
videoOnlyBooks.onLoad({});
videoOnlyBooks.onShow();
check('books summary omits zero photo kind for video-only shelf',
  videoOnlyBooks.data.books.length === 1 && videoOnlyBooks.data.totalPhotos === 0 &&
    videoOnlyBooks.data.totalVideos === 1 && videoOnlyBooks.data.mediaText === '1 段视频',
  JSON.stringify({ mediaText: videoOnlyBooks.data.mediaText, p: videoOnlyBooks.data.totalPhotos, v: videoOnlyBooks.data.totalVideos }));
storage[store.KEY] = [
  { id: 'mix-book-1', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-08-12',
    photos: ['local://photos/mb/a.jpg'], videos: [{ src: 'local://videos/mb/b.mp4', thumb: '', duration: 5 }], photoThumbs: {}, createdAt: 1 },
  { id: 'mix-book-2', countryId: '156', countryZh: '中国', place: '成都', provinceCode: '23', date: '2025-08-13',
    photos: ['local://photos/mb/c.jpg'], videos: [], photoThumbs: {}, createdAt: 2 }
];
delete storage['pj_last_book_v1'];
const mixedBooks = instantiate(booksConfig);
mixedBooks.onLoad({});
mixedBooks.onShow();
check('books summary lists both media kinds for mixed shelf',
  mixedBooks.data.books.length === 2 && mixedBooks.data.totalPhotos === 2 && mixedBooks.data.totalVideos === 1 &&
    mixedBooks.data.mediaText === '2 张照片、1 段视频',
  JSON.stringify({ mediaText: mixedBooks.data.mediaText, p: mixedBooks.data.totalPhotos, v: mixedBooks.data.totalVideos }));
delete storage['pj_last_book_v1'];

// —— 导出全部媒体的确认弹窗失败时要释放导出锁，不能永久卡住 ——
storage[store.KEY] = [
  { id: 'modal-fail', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01',
    photos: ['local://photos/mf/a.jpg'], videos: [], createdAt: 1 }
];
const modalFailExport = instantiate(meConfig);
const origModalForExport = wx.showModal;
const origPrivacyForModalFail = wx.requirePrivacyAuthorize;
wx.requirePrivacyAuthorize = (opts) => { if (opts && opts.success) opts.success({}); };
wx.showModal = (opts) => {
  if (opts && opts.title === '导出到手机相册') {
    if (opts.fail) opts.fail({ errMsg: 'showModal:fail' });
    return;
  }
  origModalForExport(opts);
};
modalFailExport.exportAllMedia();
await new Promise((resolve) => setTimeout(resolve, 20));
wx.showModal = origModalForExport;
wx.requirePrivacyAuthorize = origPrivacyForModalFail;
check('exportAllMedia releases lock when confirm modal fails',
  modalFailExport.exporting === false, JSON.stringify(modalFailExport.exporting));

// —— 没有时长的视频不在城市页与添加页显示 0:00 ——
storage[store.KEY] = [
  { id: 'city-zero-video', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-08-12',
    photos: [], videos: [{ src: 'local://videos/zv/a.mp4', thumb: '', duration: 0 }], createdAt: 1 }
];
const zeroVideoCity = instantiate(cityConfig);
zeroVideoCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02' });
zeroVideoCity.onShow();
check('city page hides 0:00 duration for videos without duration',
  zeroVideoCity.data.visits.length === 1 && zeroVideoCity.data.visits[0].videos.length === 1 &&
    zeroVideoCity.data.visits[0].videos[0].durationText === '',
  JSON.stringify(zeroVideoCity.data.visits[0] && zeroVideoCity.data.visits[0].videos));
const zeroVideoAdd = instantiate(addConfig);
const origChooseMediaForAdd = wx.chooseMedia;
wx.chooseMedia = (opts) => {
  if (opts && opts.success) {
    opts.success({ tempFiles: [{ tempFilePath: '/tmp/zero-duration.mp4', thumbTempFilePath: '', duration: 0, size: 1024 }] });
  }
};
zeroVideoAdd.pickVideos(1, 0);
wx.chooseMedia = origChooseMediaForAdd;
check('add page hides 0:00 duration for videos without duration',
  zeroVideoAdd.data.videos.length === 1 && zeroVideoAdd.data.videos[0].durationText === '',
  JSON.stringify(zeroVideoAdd.data.videos));

// —— 城市页与翻页手账跳转失败要如实提示，不能静默无反应 ——
const origNavForFail = wx.navigateTo;
let failNavCount = 0;
wx.navigateTo = (opts) => {
  failNavCount++;
  if (opts && typeof opts.fail === 'function') opts.fail({ errMsg: 'navigateTo:fail page limit' });
};
const failNavCity = instantiate(cityConfig);
failNavCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02' });
failNavCity.onShow();
const failNavToastsBefore = toasts.length;
failNavCity.editVisitInfo({ currentTarget: { dataset: { vindex: 0 } } });
failNavCity.editVisit({ currentTarget: { dataset: { vindex: 0 } } });
failNavCity.goAdd();
failNavCity.goPoster();
const yearNavFlip = instantiate(flipbookConfig);
yearNavFlip.onLoad({ mode: 'year', year: '2025' });
yearNavFlip.openPoster();
const monthNavFlip = instantiate(flipbookConfig);
monthNavFlip.onLoad({ mode: 'month', month: '2025-08' });
monthNavFlip.openPoster();
wx.navigateTo = origNavForFail;
const failNavTitles = toasts.slice(failNavToastsBefore).map((t) => t.title);
check('city and flipbook navigation failures show toasts',
  failNavCount === 6 &&
    failNavTitles.join('|') === '编辑页暂时不可用|添加页暂时不可用|添加页暂时不可用|海报暂时不可用|海报暂时不可用|海报暂时不可用',
  JSON.stringify({ count: failNavCount, titles: failNavTitles }));

// —— 备份导入：误选超大文件在读入前直接拒绝，不卡死 JS 线程 ——
const origGetFsForBig = wx.getFileSystemManager;
let bigReadCalled = false;
wx.getFileSystemManager = () => ({
  readFileSync() { bigReadCalled = true; return '{}'; },
  statSync() { return { size: 99 * 1024 * 1024 }; }
});
const bigBackup = instantiate(backupConfig);
bigBackup.setData({ importing: true });
const bigModalsBefore = modals.length;
bigBackup.readBackup('/tmp/huge.json', 11 * 1024 * 1024);
check('backup import rejects oversized file before reading',
  !bigReadCalled && bigBackup.data.importing === false &&
    modals.length === bigModalsBefore + 1 && modals[modals.length - 1].title === '文件过大',
  JSON.stringify({ read: bigReadCalled, importing: bigBackup.data.importing, modal: modals[modals.length - 1] && modals[modals.length - 1].title }));
const statBigBackup = instantiate(backupConfig);
statBigBackup.setData({ importing: true });
bigReadCalled = false;
const statModalsBefore = modals.length;
statBigBackup.readBackup('/tmp/huge-stat.json');
wx.getFileSystemManager = origGetFsForBig;
check('backup import falls back to stat size when file size is missing',
  !bigReadCalled && statBigBackup.data.importing === false &&
    modals.length === statModalsBefore + 1 && modals[modals.length - 1].title === '文件过大',
  JSON.stringify({ read: bigReadCalled, importing: statBigBackup.data.importing, modal: modals[modals.length - 1] && modals[modals.length - 1].title }));

// —— 异常存储里媒体数组混入脏条目：只认有效媒体元素（非空字符串照片、带 src 的视频对象） ——
storage[store.KEY] = [{
  id: 'dirty-videos',
  countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/dv.jpg', null, ''], photoThumbs: {}, favorites: [],
  videos: [null, 'abc', { thumb: 'local://videos/no-src_thumb.jpg' }, { src: 'local://videos/real.mp4', thumb: '', duration: 5 }],
  createdAt: 1
}];
const dirtyVideoCity = instantiate(cityConfig);
dirtyVideoCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
dirtyVideoCity.onShow();
const dirtyVideoVisit = dirtyVideoCity.data.visits && dirtyVideoCity.data.visits[0];
check('city page keeps only valid media elements with original rawIndex',
  dirtyVideoVisit && dirtyVideoVisit.videos.length === 1 && dirtyVideoVisit.videos[0].rawIndex === 3 &&
    dirtyVideoVisit.videoCount === 1 && dirtyVideoVisit.photos.length === 1 && dirtyVideoVisit.photoCount === 1,
  JSON.stringify(dirtyVideoVisit && { videos: dirtyVideoVisit.videos, photoCount: dirtyVideoVisit.photoCount, videoCount: dirtyVideoVisit.videoCount }));
check('city page totals count only valid media elements',
  dirtyVideoCity.data.totalPhotos === 1 && dirtyVideoCity.data.totalVideos === 1,
  JSON.stringify({ photos: dirtyVideoCity.data.totalPhotos, videos: dirtyVideoCity.data.totalVideos }));
dirtyVideoCity.removeMedia({ currentTarget: { dataset: { vindex: 0, index: 0, kind: 'video' } } });
const dirtyVideoStored = (storage[store.KEY] || [])[0];
check('city page removes the shown video by its rawIndex',
  dirtyVideoStored && Array.isArray(dirtyVideoStored.videos) && dirtyVideoStored.videos.length === 3 &&
    dirtyVideoStored.videos[0] === null && dirtyVideoStored.videos[1] === 'abc' &&
    dirtyVideoStored.videos[2] && dirtyVideoStored.videos[2].thumb === 'local://videos/no-src_thumb.jpg' &&
    !dirtyVideoStored.videos.some((v) => v && v.src === 'local://videos/real.mp4'),
  JSON.stringify(dirtyVideoStored && dirtyVideoStored.videos));
const dirtyDeleteModals = modals.length;
dirtyVideoCity.deleteVisit({ currentTarget: { dataset: { vindex: 0 } } });
check('city delete confirmation counts only valid media elements',
  modals.length === dirtyDeleteModals + 1 &&
    modals[modals.length - 1].content === '会同时删除 1 张照片，无法恢复。',
  JSON.stringify(modals[modals.length - 1] && modals[modals.length - 1].content));

storage[store.KEY] = [{
  id: 'dirty-save', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/ds.jpg', null, ''], photoThumbs: {}, favorites: [],
  videos: [null, { src: 'local://videos/ds.mp4', thumb: '' }, 'x'], createdAt: 1
}];
const dirtySaveCity = instantiate(cityConfig);
dirtySaveCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
dirtySaveCity.onShow();
pendingPrivacy = null;
const origModalForDirtySave = wx.showModal;
let dirtySaveModal = null;
wx.showModal = (opts) => { dirtySaveModal = opts; if (opts && opts.success) opts.success({ confirm: false }); };
dirtySaveCity.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
if (pendingPrivacy && pendingPrivacy.success) pendingPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 10));
wx.showModal = origModalForDirtySave;
check('city save confirmation counts only valid media elements',
  dirtySaveModal && dirtySaveModal.content === '将保存 1 张照片、1 段视频。',
  JSON.stringify(dirtySaveModal && dirtySaveModal.content));

storage[store.KEY] = [{
  id: 'dirty-elements', countryId: '156', countryZh: '中国', place: '杭州',
  date: '2025-08-13', photos: [null, '', 'local://photos/de.jpg'],
  videos: [null, { src: 'local://videos/de.mp4', thumb: 'local://videos/de_t.jpg' }, 'bad'], createdAt: 2
}];
const dirtyJourneys = instantiate(journeysConfig);
dirtyJourneys.onShow();
const dirtyJourneyTrip = (dirtyJourneys.data.groups || []).reduce((acc, g) => acc.concat(g.items), [])
  .find((item) => item.id === 'dirty-elements');
check('journeys counts only valid media elements',
  dirtyJourneyTrip && dirtyJourneyTrip.photoCount === 1 && dirtyJourneyTrip.videoCount === 1 &&
    dirtyJourneyTrip.cover === '/userdata/photos/de.jpg',
  JSON.stringify(dirtyJourneyTrip && { photos: dirtyJourneyTrip.photoCount, videos: dirtyJourneyTrip.videoCount, cover: dirtyJourneyTrip.cover }));

storage[store.KEY] = [{
  id: 'edit-dirty-el', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
  photos: [null, '', 'local://photos/ed.jpg'], videos: [{ thumb: 'x' }, { src: 'local://videos/ed.mp4' }, null], createdAt: 1
}];
const editDirtyElements = instantiate(editConfig);
editDirtyElements.onLoad({ visitId: 'edit-dirty-el' });
check('edit page counts only valid media elements',
  editDirtyElements.data.photoCount === 1 && editDirtyElements.data.videoCount === 1,
  JSON.stringify({ photos: editDirtyElements.data.photoCount, videos: editDirtyElements.data.videoCount }));

storage[store.KEY] = [{
  id: 'poster-dirty', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: [null, '', 'local://photos/pd.jpg', 3],
  videos: [{ thumb: 'no-src' }, null, { src: 'local://videos/pd.mp4', thumb: '' }], createdAt: 1
}];
const dirtyPoster = instantiate(posterConfig);
dirtyPoster.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
check('poster city counts only valid media elements',
  dirtyPoster.data.photoCount === 1 && dirtyPoster.data.videoCount === 1,
  JSON.stringify({ photos: dirtyPoster.data.photoCount, videos: dirtyPoster.data.videoCount }));

storage[store.KEY] = [{
  id: 'mem-dirty', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '33', prefecture: '杭州',
  date: memoryDay.date, photos: [null, '', 'local://photos/md.jpg', 5],
  videos: [{ thumb: 'no-src' }, null, { src: 'local://videos/md.mp4', thumb: '' }], createdAt: 1
}];
const memoryDirtyHome = instantiate(chinaConfig);
memoryDirtyHome.onLoad({});
memoryDirtyHome.onShow();
check('home memory meta counts only valid media elements',
  !!memoryDirtyHome.data.memory && memoryDirtyHome.data.memory.meta === '1 张照片 · 1 段视频',
  JSON.stringify(memoryDirtyHome.data.memory));

// 异常存储里地点/国家名称不是字符串、坐标是脏值：日历当天旅程列表与跳转参数不出现 [object Object] / NaN
storage[store.KEY] = [
  { id: 'cal-odd-1', countryId: { bad: 1 }, countryZh: { bad: 1 }, place: { bad: 1 }, prefecture: { bad: 1 }, date: '2025-08-12', photos: [], videos: [], lon: 'abc', lat: 'def', createdAt: 2 },
  { id: 'cal-odd-2', countryId: '392', countryZh: '日本', place: '东京', date: '2025-08-12', photos: [], videos: [], lon: 'abc', lat: 'def', createdAt: 1 }
];
const dirtyFieldCalendar = instantiate(calendarConfig);
dirtyFieldCalendar.onLoad({});
dirtyFieldCalendar.onShow();
const dirtyFieldSheets = [];
wx.showActionSheet = (opts) => { dirtyFieldSheets.push(opts.itemList); };
dirtyFieldCalendar.openDay({ currentTarget: { dataset: { date: '2025-08-12' } } });
const dirtyFieldSheet = dirtyFieldSheets[dirtyFieldSheets.length - 1] || [];
wx.showActionSheet = origActionSheet;
check('calendar day action sheet hides non-string place and countryZh without stray separator',
  dirtyFieldSheet.length === 2 && dirtyFieldSheet.indexOf('旅程') >= 0 && dirtyFieldSheet.indexOf('东京 · 日本') >= 0 &&
    dirtyFieldSheet.every((text) => String(text).indexOf('object') < 0),
  JSON.stringify(dirtyFieldSheet));
// 日历当天旅程列表的国内地区标签与全部旅程同口径：吉林省「吉林市」仍带省份「吉林市 · 吉林」，
// 省份全称本身（北京市、香港特别行政区）不重复拼接
storage[store.KEY] = [
  { id: 'cal-jl', countryId: '156', countryZh: '中国', place: '吉林市', date: '2025-08-13', photos: [], videos: [], createdAt: 3 },
  { id: 'cal-bj', countryId: '156', countryZh: '中国', place: '北京市', date: '2025-08-13', photos: [], videos: [], createdAt: 2 },
  { id: 'cal-hk', countryId: '156', countryZh: '中国', place: '香港特别行政区', date: '2025-08-13', photos: [], videos: [], createdAt: 1 }
];
const jilinCalendar = instantiate(calendarConfig);
jilinCalendar.onLoad({});
jilinCalendar.onShow();
const jilinSheets = [];
wx.showActionSheet = (opts) => { jilinSheets.push(opts.itemList); };
jilinCalendar.openDay({ currentTarget: { dataset: { date: '2025-08-13' } } });
const jilinSheet = jilinSheets[jilinSheets.length - 1] || [];
wx.showActionSheet = origActionSheet;
check('calendar day action sheet keeps province for same-short-name prefecture like 吉林市',
  jilinSheet.length === 3 && jilinSheet.indexOf('吉林市 · 吉林') >= 0 &&
    jilinSheet.indexOf('北京市') >= 0 && jilinSheet.indexOf('香港特别行政区') >= 0 &&
    jilinSheet.indexOf('北京市 · 北京') < 0 && jilinSheet.indexOf('吉林市') < 0,
  JSON.stringify(jilinSheet));
storage[store.KEY] = [
  { id: 'cal-odd-3', countryId: { bad: 1 }, countryZh: { bad: 1 }, place: { bad: 1 }, provinceCode: { bad: 1 }, prefecture: { bad: 1 }, date: '2025-08-12', photos: [], videos: [], lon: 'abc', lat: 'def', createdAt: 1 }
];
const dirtyFieldCalLink = instantiate(calendarConfig);
dirtyFieldCalLink.onLoad({});
dirtyFieldCalLink.onShow();
const dirtyFieldCalNavBefore = navUrls.length;
dirtyFieldCalLink.openDay({ currentTarget: { dataset: { date: '2025-08-12' } } });
const dirtyFieldCalUrl = navUrls[navUrls.length - 1] || '';
check('calendar city link drops dirty fields and non-finite coordinates',
  navUrls.length === dirtyFieldCalNavBefore + 1 && dirtyFieldCalUrl.indexOf('countryId=&') >= 0 && dirtyFieldCalUrl.indexOf('place=&') >= 0 &&
    dirtyFieldCalUrl.indexOf('countryZh=&') >= 0 && dirtyFieldCalUrl.indexOf('provinceCode=&') >= 0 &&
    dirtyFieldCalUrl.indexOf('&prefecture=') >= 0 && /prefecture=$/.test(dirtyFieldCalUrl) &&
    dirtyFieldCalUrl.indexOf('object') < 0 && dirtyFieldCalUrl.indexOf('lon=') < 0,
  dirtyFieldCalUrl);

// 异常存储里地点/国家名称不是字符串：我的页占用排行的显示与跳转同样只认字符串，坐标只认有限数值
const origVisitBytesDirtyFieldMe = photoUtil.visitBytes;
photoUtil.visitBytes = () => 2048;
storage[store.KEY] = [{
  id: 'me-odd', countryId: { bad: 1 }, countryZh: { bad: 1 }, place: { bad: 1 }, provinceCode: { bad: 1 },
  prefecture: { bad: 1 }, date: '2025-08-12', photos: [], videos: [], lon: 'abc', lat: 'def', createdAt: 1
}];
const dirtyFieldMe = instantiate(meConfig);
dirtyFieldMe.onShow();
photoUtil.visitBytes = origVisitBytesDirtyFieldMe;
const dirtyFieldMeItem = dirtyFieldMe.data.topStorage[0] || {};
const dirtyFieldMeNavBefore = navUrls.length;
dirtyFieldMe.openStorageCity({ currentTarget: { dataset: { index: 0 } } });
const dirtyFieldMeUrl = navUrls[navUrls.length - 1] || '';
check('me storage rank sanitizes non-string fields and non-finite coords',
  dirtyFieldMe.data.topStorage.length === 1 && dirtyFieldMeItem.place === '旅行足迹' && dirtyFieldMeItem.rawPlace === '' &&
    dirtyFieldMeItem.countryZh === '' && dirtyFieldMeItem.countryId === '' && dirtyFieldMeItem.provinceCode === '' &&
    dirtyFieldMeItem.prefecture === '' && dirtyFieldMeItem.lon === null && dirtyFieldMeItem.lat === null &&
    navUrls.length === dirtyFieldMeNavBefore + 1 && dirtyFieldMeUrl.indexOf('object') < 0 && dirtyFieldMeUrl.indexOf('lon=') < 0,
  JSON.stringify({ item: dirtyFieldMeItem, url: dirtyFieldMeUrl }));

// 我的页占用排行：境外地点与国家同名（日本 · 日本）时标题只显示一次国名，普通城市仍拼「地点 · 国家」
const origVisitBytesSelfCountryMe = photoUtil.visitBytes;
photoUtil.visitBytes = () => 2048;
storage[store.KEY] = [
  { id: 'me-jp-self', countryId: '392', countryZh: '日本', place: '日本', date: '2025-08-12', photos: [], videos: [], createdAt: 2 },
  { id: 'me-tyo', countryId: '392', countryZh: '日本', place: '东京', date: '2025-08-11', photos: [], videos: [], createdAt: 1 }
];
const selfCountryMe = instantiate(meConfig);
selfCountryMe.onShow();
photoUtil.visitBytes = origVisitBytesSelfCountryMe;
const selfCountryMeByPlace = {};
(selfCountryMe.data.topStorage || []).forEach((item) => { selfCountryMeByPlace[item.place] = item; });
check('me storage rank omits repeated country name for foreign self-place',
  selfCountryMeByPlace['日本'] && selfCountryMeByPlace['日本'].title === '日本' &&
    selfCountryMeByPlace['东京'] && selfCountryMeByPlace['东京'].title === '东京 · 日本',
  JSON.stringify(selfCountryMe.data.topStorage || []));

// 异常存储里境外旅程地点/国家名称不是字符串：精选瞬间不显示 [object Object]，也不把占位名当成一座城市计数
storage[store.KEY] = [{
  id: 'hl-odd', countryId: '124', countryZh: { bad: 1 }, place: { bad: 1 }, provinceCode: { bad: 1 }, prefecture: { bad: 1 },
  date: '2025-08-12', photos: ['local://photos/hlod.jpg'], favorites: ['local://photos/hlod.jpg'], photoThumbs: {}, videos: [],
  lon: 'abc', lat: 'def', createdAt: 1
}];
const origPathExistsDirtyFieldHl = photoUtil.pathExists;
photoUtil.pathExists = () => true;
const dirtyFieldHighlights = instantiate(highlightsConfig);
dirtyFieldHighlights.onShow();
const dirtyFieldHlItem = (dirtyFieldHighlights.items || [])[0] || {};
const dirtyFieldHlNavBefore = navUrls.length;
dirtyFieldHighlights.openVisit(dirtyFieldHlItem);
photoUtil.pathExists = origPathExistsDirtyFieldHl;
const dirtyFieldHlUrl = navUrls[navUrls.length - 1] || '';
check('highlights sanitizes non-string fields and counts no phantom city for dirty foreign place',
  (dirtyFieldHighlights.items || []).length === 1 && dirtyFieldHlItem.place === '旅行足迹' && dirtyFieldHlItem.rawPlace === '' &&
    dirtyFieldHlItem.countryZh === '' && dirtyFieldHlItem.countryId === '124' && dirtyFieldHlItem.lon === null && dirtyFieldHlItem.lat === null &&
    dirtyFieldHighlights.data.cityCount === 0 &&
    navUrls.length === dirtyFieldHlNavBefore + 1 && dirtyFieldHlUrl.indexOf('object') < 0 && dirtyFieldHlUrl.indexOf('lon=') < 0,
  JSON.stringify({ item: dirtyFieldHlItem, cityCount: dirtyFieldHighlights.data.cityCount, url: dirtyFieldHlUrl }));

// 首页「那年今日」卡片：异常存储里地点/国家/备注不是字符串、坐标是脏值时兜底且不把脏值带进城市页链接
storage['pj_welcomed_v1'] = true;
storage[store.KEY] = [{
  id: 'mem-odd', countryId: '124', countryZh: { bad: 1 }, place: { bad: 1 },
  date: memoryDay.date, note: { bad: 1 }, photos: [], videos: [], lon: 'abc', lat: 'def', createdAt: 1
}];
const dirtyFieldMemoryHome = instantiate(chinaConfig);
dirtyFieldMemoryHome.onLoad({});
dirtyFieldMemoryHome.onShow();
const dirtyFieldMemoryNavBefore = navUrls.length;
dirtyFieldMemoryHome.openMemory();
const dirtyFieldMemoryUrl = navUrls[navUrls.length - 1] || '';
check('home memory card tolerates non-string fields and dirty coords',
  !!dirtyFieldMemoryHome.data.memory && dirtyFieldMemoryHome.data.memory.place === '那天的旅程' &&
    dirtyFieldMemoryHome.data.memory.region === '' && dirtyFieldMemoryHome.data.memory.note === '' &&
    navUrls.length === dirtyFieldMemoryNavBefore + 1 && dirtyFieldMemoryUrl.indexOf('object') < 0 && dirtyFieldMemoryUrl.indexOf('lon=') < 0,
  JSON.stringify({ memory: dirtyFieldMemoryHome.data.memory, url: dirtyFieldMemoryUrl }));

// 编辑页：境外旅程 countryZh 不是字符串时归属区域留空，不显示 [object Object]
storage[store.KEY] = [{
  id: 'edit-odd-region', countryId: '392', countryZh: { bad: 1 }, place: { bad: 1 }, date: '2025-08-12',
  photos: [], videos: [], createdAt: 1
}];
const dirtyFieldRegionEdit = instantiate(editConfig);
dirtyFieldRegionEdit.onLoad({ visitId: 'edit-odd-region' });
check('edit page region ignores non-string countryZh',
  dirtyFieldRegionEdit.data.region === '' && dirtyFieldRegionEdit.data.place === '',
  JSON.stringify({ region: dirtyFieldRegionEdit.data.region, place: dirtyFieldRegionEdit.data.place }));
dirtyFieldRegionEdit.onUnload();

// 添加页补充模式：countryZh 不是字符串时标题兜底；保存时异常存储里的脏坐标/脏省码不再原样写回
storage[store.KEY] = [{
  id: 'add-odd-append', countryId: '156', countryZh: { bad: 1 }, place: '杭州', provinceCode: { bad: 1 }, prefecture: { bad: 1 },
  date: '2025-08-12', note: '', photos: [], videos: [], lon: 'abc', lat: 'def', createdAt: 1
}];
const dirtyFieldAppend = instantiate(addConfig);
dirtyFieldAppend.onLoad({ visitId: 'add-odd-append' });
check('add page append mode ignores non-string countryZh and dirty coords',
  dirtyFieldAppend.data.appendMode === true && dirtyFieldAppend.data.countryLabel === '中国' && dirtyFieldAppend.data.place === '杭州' &&
    dirtyFieldAppend.coords === null,
  JSON.stringify({ append: dirtyFieldAppend.data.appendMode, label: dirtyFieldAppend.data.countryLabel, coords: dirtyFieldAppend.coords }));
dirtyFieldAppend.setData({ note: '补一句' });
dirtyFieldAppend.save();
const dirtyFieldAppendSaved = (storage[store.KEY] || []).find((v) => v.id === 'add-odd-append') || {};
check('add page append save does not write dirty stored coords or province fields back',
  dirtyFieldAppendSaved.note === '补一句' && dirtyFieldAppendSaved.lon === null && dirtyFieldAppendSaved.lat === null &&
    dirtyFieldAppendSaved.provinceCode === '' && dirtyFieldAppendSaved.prefecture === '',
  JSON.stringify({ note: dirtyFieldAppendSaved.note, lon: dirtyFieldAppendSaved.lon, lat: dirtyFieldAppendSaved.lat, provinceCode: dirtyFieldAppendSaved.provinceCode, prefecture: dirtyFieldAppendSaved.prefecture }));
dirtyFieldAppend.onUnload();

// —— 国家编码 0/'0'/NaN 统一按国内 156：日历/我的页跳转不再拼出 countryId=0 ——
storage[store.KEY] = [{
  id: 'cal-zero-country', countryId: 0, countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: [], videos: [], createdAt: 1
}];
const zeroCountryCalendar = instantiate(calendarConfig);
zeroCountryCalendar.onLoad({});
zeroCountryCalendar.onShow();
const zeroCalBefore = navUrls.length;
zeroCountryCalendar.openDay({ currentTarget: { dataset: { date: '2025-08-12' } } });
const zeroCalUrl = navUrls[navUrls.length - 1] || '';
check('calendar city link treats numeric 0 countryId as domestic',
  navUrls.length === zeroCalBefore + 1 && zeroCalUrl.indexOf('countryId=&') >= 0 && zeroCalUrl.indexOf('countryId=0') < 0,
  zeroCalUrl);

const origVisitBytesZeroMe = photoUtil.visitBytes;
photoUtil.visitBytes = () => 1024;
storage[store.KEY] = [{
  id: 'me-zero-country', countryId: '0', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: ['local://photos/mz.jpg'], videos: [], createdAt: 1
}];
const zeroCountryMe = instantiate(meConfig);
zeroCountryMe.onShow();
photoUtil.visitBytes = origVisitBytesZeroMe;
const zeroMeItem = zeroCountryMe.data.topStorage[0] || {};
const zeroMeBefore = navUrls.length;
zeroCountryMe.openStorageCity({ currentTarget: { dataset: { index: 0 } } });
const zeroMeUrl = navUrls[navUrls.length - 1] || '';
check('me storage rank link treats string 0 countryId as domestic',
  zeroMeItem.countryId === '' && navUrls.length === zeroMeBefore + 1 &&
    zeroMeUrl.indexOf('countryId=&') >= 0 && zeroMeUrl.indexOf('countryId=0') < 0,
  JSON.stringify({ item: zeroMeItem, url: zeroMeUrl }));

// 精选瞬间：缺失 countryId 的未归类国内地点不计成境外城市
storage[store.KEY] = [{
  id: 'hl-missing-country', place: '未知小镇', date: '2025-08-12',
  photos: ['local://photos/hmc.jpg'], favorites: ['local://photos/hmc.jpg'], photoThumbs: {}, videos: [], createdAt: 1
}];
const origPathExistsHmc = photoUtil.pathExists;
photoUtil.pathExists = () => true;
const missingCountryHighlights = instantiate(highlightsConfig);
missingCountryHighlights.onShow();
photoUtil.pathExists = origPathExistsHmc;
check('highlights does not count unclassified visit without countryId as a foreign city',
  missingCountryHighlights.items.length === 1 && missingCountryHighlights.data.cityCount === 0,
  JSON.stringify({ cityCount: missingCountryHighlights.data.cityCount }));

// —— 空地点旅程跳转城市页不带坐标：避免城市页按坐标兜底把附近有名字的旅程并进来 ——
storage[store.KEY] = [{
  id: 'coordless-blank', countryId: '156', countryZh: '中国', place: '', provinceCode: '', prefecture: '',
  date: '2025-08-12', photos: ['local://photos/cb.jpg'], favorites: ['local://photos/cb.jpg'], photoThumbs: {}, videos: [],
  lon: 120.1551, lat: 30.2741, createdAt: 1
}];
const origPathExistsCb = photoUtil.pathExists;
photoUtil.pathExists = () => true;
const cbHighlights = instantiate(highlightsConfig);
cbHighlights.onShow();
photoUtil.pathExists = origPathExistsCb;
const cbBefore = navUrls.length;
cbHighlights.openVisit(cbHighlights.items[0]);
const cbHlUrl = navUrls[navUrls.length - 1] || '';
check('highlights omits coordinates for place-less visit links',
  cbHighlights.items.length === 1 && navUrls.length === cbBefore + 1 &&
    cbHlUrl.indexOf('place=&') >= 0 && cbHlUrl.indexOf('lon=') < 0 && cbHlUrl.indexOf('lat=') < 0,
  cbHlUrl);
const cbJourneys = instantiate(journeysConfig);
cbJourneys.onShow();
const cbJItem = cbJourneys.data.groups[0].items[0];
const cbJBefore = navUrls.length;
cbJourneys.openVisit({ currentTarget: { dataset: {
  country: cbJItem.countryId, place: cbJItem.rawPlace, countryZh: cbJItem.countryZh,
  provinceCode: cbJItem.provinceCode, prefecture: cbJItem.prefecture, lon: 120.1551, lat: 30.2741 } } });
const cbJUrl = navUrls[navUrls.length - 1] || '';
check('journeys omits coordinates for place-less visit links',
  navUrls.length === cbJBefore + 1 && cbJUrl.indexOf('place=&') >= 0 &&
    cbJUrl.indexOf('lon=') < 0 && cbJUrl.indexOf('lat=') < 0,
  cbJUrl);
const cbCalendar = instantiate(calendarConfig);
cbCalendar.onLoad({});
cbCalendar.onShow();
const cbCalBefore = navUrls.length;
cbCalendar.openDay({ currentTarget: { dataset: { date: '2025-08-12' } } });
const cbCalUrl = navUrls[navUrls.length - 1] || '';
check('calendar omits coordinates for place-less visit links',
  navUrls.length === cbCalBefore + 1 && cbCalUrl.indexOf('place=&') >= 0 &&
    cbCalUrl.indexOf('lon=') < 0 && cbCalUrl.indexOf('lat=') < 0,
  cbCalUrl);
const origVisitBytesCb = photoUtil.visitBytes;
photoUtil.visitBytes = () => 1024;
const cbMe = instantiate(meConfig);
cbMe.onShow();
photoUtil.visitBytes = origVisitBytesCb;
const cbMeBefore = navUrls.length;
cbMe.openStorageCity({ currentTarget: { dataset: { index: 0 } } });
const cbMeUrl = navUrls[navUrls.length - 1] || '';
check('me storage rank omits coordinates for place-less visit links',
  navUrls.length === cbMeBefore + 1 && cbMeUrl.indexOf('place=&') >= 0 &&
    cbMeUrl.indexOf('lon=') < 0 && cbMeUrl.indexOf('lat=') < 0,
  cbMeUrl);
storage[store.KEY] = [{
  id: 'coordless-blank-mem', countryId: '156', countryZh: '中国', place: '', date: memoryDay.date,
  photos: [], videos: [], lon: 120.1551, lat: 30.2741, createdAt: 1
}];
const cbHome = instantiate(chinaConfig);
cbHome.onLoad({});
cbHome.onShow();
const cbHomeBefore = navUrls.length;
cbHome.openMemory();
const cbHomeUrl = navUrls[navUrls.length - 1] || '';
check('home memory card omits coordinates for place-less visit links',
  cbHomeBefore + 1 === navUrls.length && cbHomeUrl.indexOf('place=&') >= 0 &&
    cbHomeUrl.indexOf('lon=') < 0 && cbHomeUrl.indexOf('lat=') < 0,
  cbHomeUrl);

// —— 编辑页：境外旅程改成另一个城市时清空旧坐标，仅补/去行政后缀时保留 ——
storage[store.KEY] = [{
  id: 'edit-foreign-move', countryId: '392', countryZh: '日本', place: '京都', date: '2024-04-01', note: '',
  lon: 135.7681, lat: 35.0116, provinceCode: '', prefecture: '', photos: [], videos: [], createdAt: 1
}];
const foreignMoveEdit = instantiate(editConfig);
foreignMoveEdit.onLoad({ visitId: 'edit-foreign-move' });
foreignMoveEdit.setData({ place: '大阪' });
foreignMoveEdit.save();
const foreignMoveStored = (storage[store.KEY] || []).find((v) => v.id === 'edit-foreign-move');
check('edit foreign visit clears stale coordinates when place changes to another city',
  !!foreignMoveStored && foreignMoveStored.place === '大阪' && foreignMoveStored.lon === null && foreignMoveStored.lat === null,
  JSON.stringify(foreignMoveStored));
foreignMoveEdit.onUnload();

// —— 城市海报按小书口径过滤旅程：台湾/大陆空地点小书不互相混入 ——
storage[store.KEY] = [
  { id: 'poster-tw-empty', countryId: '158', countryZh: '中国台湾省', place: '', provinceCode: 'TW', date: '2025-01-01', photos: ['local://photos/twe.jpg'], videos: [], createdAt: 2 },
  { id: 'poster-legacy-empty', place: '', date: '2024-01-01', photos: ['local://photos/le.jpg'], videos: [], createdAt: 1 }
];
const twEmptyPoster = instantiate(posterConfig);
twEmptyPoster.onLoad({ countryId: '158', place: '', provinceCode: 'TW', countryZh: '中国台湾省' });
const legacyEmptyPoster = instantiate(posterConfig);
legacyEmptyPoster.onLoad({ countryId: '156', place: '', provinceCode: '' });
check('city poster scopes empty-place books by province like flipbook',
  twEmptyPoster.data.tripCount === 1 && twEmptyPoster.data.photoCount === 1 &&
    twEmptyPoster.photoUrls.length === 1 && twEmptyPoster.photoUrls[0].indexOf('twe.jpg') >= 0 &&
    legacyEmptyPoster.data.tripCount === 1 && legacyEmptyPoster.data.photoCount === 1 &&
    legacyEmptyPoster.photoUrls[0].indexOf('le.jpg') >= 0,
  JSON.stringify({ tw: { trip: twEmptyPoster.data.tripCount, urls: twEmptyPoster.photoUrls },
    legacy: { trip: legacyEmptyPoster.data.tripCount, urls: legacyEmptyPoster.photoUrls } }));

// 年度海报：数值 0 与字符串 '0' 国家编码不能当成境外国家凭空多出省份
storage[store.KEY] = [
  { id: 'poster-zero-country', countryId: 0, place: '无名小镇', date: '2025-09-01', photos: ['local://photos/pz.jpg'], videos: [], createdAt: 1 },
  { id: 'poster-s0-country', countryId: '0', place: '另一个小镇', date: '2025-09-02', photos: [], videos: [], createdAt: 2 }
];
const zeroYearPoster = instantiate(posterConfig);
zeroYearPoster.onLoad({ year: '2025' });
check('year poster does not invent foreign provinces for numeric 0/string 0 countryId',
  zeroYearPoster.data.dateText === '0 个省份 · 0 座城市',
  JSON.stringify(zeroYearPoster.data.dateText));

// —— 个人资料页：复制新头像期间离开页面不再写入资料或删除旧头像，只清理刚复制的新头像 ——
let pendingAvatarCopyLeave = null;
wx.getFileSystemManager = () => ({
  mkdirSync() {},
  accessSync() {},
  statSync() { return { size: 0, isDirectory: false }; },
  copyFile(opts) { pendingAvatarCopyLeave = opts; },
  unlink(opts) { profileFs.unlinked.push(opts.filePath); if (opts.success) opts.success(); },
  rmdirSync() {}
});
profileFs.unlinked.length = 0;
storage[profileUtil.KEY] = { name: '阿旅', avatar: 'local://avatar/profile/0_oldleave.png' };
const profileLeave = instantiate(profileConfig);
profileLeave.onLoad({});
profileLeave.onChooseAvatar({ detail: { avatarUrl: '/tmp/new-avatar-leave.png' } });
profileLeave.save();
if (pendingPrivacy && pendingPrivacy.success) pendingPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 20));
const copyStarted = !!pendingAvatarCopyLeave;
profileLeave.onUnload();
if (pendingAvatarCopyLeave && pendingAvatarCopyLeave.success) pendingAvatarCopyLeave.success({});
await new Promise((resolve) => setTimeout(resolve, 40));
check('profile leaving page during avatar copy does not save or delete old avatar',
  copyStarted && storage[profileUtil.KEY].name === '阿旅' &&
    storage[profileUtil.KEY].avatar === 'local://avatar/profile/0_oldleave.png' &&
    profileFs.unlinked.length === 1 && profileFs.unlinked[0].indexOf('/userdata/avatar/profile/0_') === 0 &&
    profileFs.unlinked[0] !== '/userdata/avatar/profile/0_oldleave.png',
  JSON.stringify({ copyStarted, stored: storage[profileUtil.KEY], unlinked: profileFs.unlinked }));
wx.getFileSystemManager = origProfileFs;

// —— 城市页空地点相册按省份口径过滤、重复照片去重、示例图不提供分享、空地点导航标题不出现孤立分隔符 ——
storage[store.KEY] = [
  { id: 'r17-tw-empty', countryId: '158', countryZh: '中国台湾省', place: '', provinceCode: 'TW', date: '2025-01-01', photos: ['local://photos/r17twe.jpg'], videos: [], createdAt: 2 },
  { id: 'r17-legacy-empty', place: '', date: '2024-01-01', photos: ['local://photos/r17le.jpg'], videos: [], createdAt: 1 }
];
const r17TwEmptyCity = instantiate(cityConfig);
r17TwEmptyCity.onLoad({ countryId: '158', place: '', provinceCode: 'TW', countryZh: '中国台湾省' });
r17TwEmptyCity.onShow();
const r17LegacyEmptyCity = instantiate(cityConfig);
r17LegacyEmptyCity.onLoad({ countryId: '156', place: '', provinceCode: '' });
r17LegacyEmptyCity.onShow();
check('city page scopes empty-place albums by province like flipbook',
  r17TwEmptyCity.data.visits.length === 1 && r17TwEmptyCity.data.visits[0].id === 'r17-tw-empty' &&
    r17LegacyEmptyCity.data.visits.length === 1 && r17LegacyEmptyCity.data.visits[0].id === 'r17-legacy-empty',
  JSON.stringify({ tw: r17TwEmptyCity.data.visits.map((v) => v.id), legacy: r17LegacyEmptyCity.data.visits.map((v) => v.id) }));
const r17EmptyTitledCity = instantiate(cityConfig);
r17EmptyTitledCity.onLoad({ countryId: '156', place: '', countryZh: '中国' });
r17EmptyTitledCity.onShow();
check('city page nav title for empty-place album omits stray separator',
  navTitles[navTitles.length - 1] === '中国', JSON.stringify(navTitles.slice(-1)));

storage[store.KEY] = [
  { id: 'r17-dup', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州', date: '2025-08-12',
    photos: ['local://photos/r17dup.jpg', 'local://photos/r17dup.jpg', 'local://photos/r17other.jpg'], photoThumbs: {}, videos: [], createdAt: 3 },
  { id: 'r17-seed', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州', date: '2025-08-13',
    photos: ['/images/seed/bamboo.jpg'], photoThumbs: {}, videos: [], createdAt: 2 }
];
const r17DupCity = instantiate(cityConfig);
r17DupCity.onLoad({ countryId: '156', place: '杭州', provinceCode: '02', prefecture: '杭州' });
r17DupCity.onShow();
const r17DupVisit = r17DupCity.data.visits.find((v) => v.id === 'r17-dup');
const r17SeedIndex = r17DupCity.data.visits.findIndex((v) => v.id === 'r17-seed');
const r17DupIndex = r17DupCity.data.visits.findIndex((v) => v.id === 'r17-dup');
check('city page dedupes repeated photo paths per visit',
  !!r17DupVisit && r17DupVisit.photos.length === 2 && r17DupCity.data.totalPhotos === 3 && r17DupCity.data.shownPhotos === 3,
  JSON.stringify({ photos: r17DupVisit && r17DupVisit.photos.length, total: r17DupCity.data.totalPhotos, shown: r17DupCity.data.shownPhotos }));
const r17Sheets = [];
const r17OrigActionSheet = wx.showActionSheet;
const r17OrigShareImageMenu = wx.showShareImageMenu;
wx.showActionSheet = (opts) => { r17Sheets.push(opts.itemList); };
wx.showShareImageMenu = () => {};
r17DupCity.photoActions({ currentTarget: { dataset: { vindex: r17SeedIndex, index: 0 } } });
r17DupCity.photoActions({ currentTarget: { dataset: { vindex: r17DupIndex, index: 0 } } });
check('city page long-press menu omits share for seed photos and keeps it for user photos',
  r17Sheets.length === 2 && r17Sheets[0].indexOf('分享照片') < 0 && r17Sheets[0].indexOf('删除照片') >= 0 &&
    r17Sheets[1].indexOf('分享照片') >= 0,
  JSON.stringify(r17Sheets));
wx.showActionSheet = r17OrigActionSheet;
if (r17OrigShareImageMenu === undefined) delete wx.showShareImageMenu;
else wx.showShareImageMenu = r17OrigShareImageMenu;

// —— 境外链接残留合法省份编码时，城市页/翻页手账/海报不能把旅程过滤成空 ——
storage[store.KEY] = [
  { id: 'r17-tokyo', countryId: '392', countryZh: '日本', place: '东京', provinceCode: '11', date: '2025-03-01',
    photos: ['local://photos/r17tokyo.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const r17ForeignCity = instantiate(cityConfig);
r17ForeignCity.onLoad({ countryId: '392', countryZh: encodeURIComponent('日本'), place: encodeURIComponent('东京'), provinceCode: '11' });
r17ForeignCity.onShow();
const r17ForeignFlip = instantiate(flipbookConfig);
r17ForeignFlip.onLoad({ countryId: '392', countryZh: encodeURIComponent('日本'), place: encodeURIComponent('东京'), provinceCode: '11' });
const r17ForeignPoster = instantiate(posterConfig);
r17ForeignPoster.onLoad({ countryId: '392', countryZh: encodeURIComponent('日本'), place: encodeURIComponent('东京'), provinceCode: '11' });
check('foreign links with stale province code keep city/flipbook/poster photos',
  r17ForeignCity.data.visits.length === 1 && r17ForeignFlip.data.pages.length === 3 && r17ForeignPoster.data.tripCount === 1,
  JSON.stringify({ city: r17ForeignCity.data.visits.length, flip: r17ForeignFlip.data.pages.length, posterTrip: r17ForeignPoster.data.tripCount }));

// —— 翻页手账照片页标记示例图，读屏与提示文案据此区分可保存/分享 ——
storage[store.KEY] = [
  { id: 'r17-seed-flip', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-08-12',
    photos: ['/images/seed/bamboo.jpg', 'local://photos/r17real.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const r17SeedFlip = instantiate(flipbookConfig);
r17SeedFlip.onLoad({ countryId: '156', place: '杭州', provinceCode: '02' });
const r17FlipPhotos = r17SeedFlip.data.pages.filter((p) => p.type === 'photo');
check('flipbook marks seed photos on pages for aria/tip wording',
  r17FlipPhotos.length === 2 && r17FlipPhotos.some((p) => p.seed === true) && r17FlipPhotos.some((p) => p.seed === false),
  JSON.stringify(r17FlipPhotos.map((p) => ({ raw: p.raw, seed: p.seed }))));

// —— 海报标题与备注按码点截断，长文本含 emoji 时不拆开代理对 ——
const r17EmojiDrawn = [];
const r17EmojiCtx = new Proxy({}, {
  get(target, key) {
    if (key in target) return target[key];
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => fakeGradient;
    if (key === 'measureText') return (value) => ({ width: Array.from(String(value)).length * 10 });
    if (key === 'fillText') return (text, x, y) => { r17EmojiDrawn.push({ text: String(text), x: x, y: y }); };
    return () => {};
  },
  set() { return true; }
});
const r17EmojiPoster = instantiate(posterConfig);
r17EmojiPoster.onLoad({ countryId: '156', place: encodeURIComponent('😀'.repeat(40)), provinceCode: '02' });
r17EmojiPoster.setData({ countryZh: '中国', dateText: '2025.08.12', note: '😀'.repeat(40), author: '' });
r17EmojiPoster.canvas = {};
r17EmojiPoster.ctx = r17EmojiCtx;
r17EmojiPoster.width = 375;
r17EmojiPoster.height = 600;
r17EmojiPoster.dpr = 2;
r17EmojiPoster.images = [];
r17EmojiPoster.draw();
const r17EmojiLayout = posterLayout(375, 600, { extras: 0, hasNote: true });
const r17TitleLine = r17EmojiDrawn.find((t) => Math.abs(t.y - r17EmojiLayout.titleY) < 0.01);
const r17NoteLine = r17EmojiDrawn.find((t) => Math.abs(t.y - r17EmojiLayout.noteY) < 0.01);
const r17HasLoneSurrogate = (s) => {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF) {
      const n = s.charCodeAt(i + 1);
      if (!(n >= 0xDC00 && n <= 0xDFFF)) return true;
      i++;
    } else if (c >= 0xDC00 && c <= 0xDFFF) return true;
  }
  return false;
};
check('poster title and note truncation never split emoji surrogate pairs',
  !!r17TitleLine && r17TitleLine.text.endsWith('…') && !r17HasLoneSurrogate(r17TitleLine.text) &&
    Array.from(r17TitleLine.text).slice(0, -1).every((ch) => ch === '😀') &&
    !!r17NoteLine && r17NoteLine.text.startsWith('“') && r17NoteLine.text.endsWith('…”') && !r17HasLoneSurrogate(r17NoteLine.text) &&
    Array.from(r17NoteLine.text).slice(1, -2).every((ch) => ch === '😀'),
  JSON.stringify({ title: r17TitleLine && r17TitleLine.text, note: r17NoteLine && r17NoteLine.text }));

// —— 全部旅程：对象国家编码归一、空白地点兜底、中文纯年份与带空格的年月搜索 ——
storage[store.KEY] = [
  { id: 'r17-j1', countryId: '156', countryZh: '中国', place: '西湖区', provinceCode: '02', prefecture: '杭州', date: '2025-08-12', photos: [], videos: [], createdAt: 3 },
  { id: 'r17-j2', countryId: { bad: 1 }, countryZh: '中国', place: '   ', provinceCode: '02', date: '2025-08-11', photos: [], videos: [], createdAt: 2 }
];
const r17BlankJourneys = instantiate(journeysConfig);
r17BlankJourneys.onShow();
const r17BlankEntries = r17BlankJourneys.data.groups.reduce((acc, g) => acc.concat(g.items), []);
const r17ObjCountryEntry = r17BlankEntries.find((e) => e.id === 'r17-j2');
check('journeys normalizes object countryId and trims blank place for display',
  !!r17ObjCountryEntry && r17ObjCountryEntry.countryId === '' && r17ObjCountryEntry.place === '旅行足迹' &&
    r17ObjCountryEntry.rawPlace === '   ',
  JSON.stringify(r17ObjCountryEntry && { countryId: r17ObjCountryEntry.countryId, place: r17ObjCountryEntry.place, rawPlace: r17ObjCountryEntry.rawPlace }));
function r17JourneySearch(q) {
  const page = instantiate(journeysConfig);
  page.onShow();
  page.setData({ query: q });
  page.render();
  return page.data.groups.reduce((acc, g) => acc.concat(g.items.map((i) => i.id)), []);
}
check('journeys search treats Chinese year-only and spaced year-month as dates',
  JSON.stringify(r17JourneySearch('2025年')) === JSON.stringify(['r17-j1', 'r17-j2']) &&
    JSON.stringify(r17JourneySearch('2025年8 月')) === JSON.stringify(['r17-j1', 'r17-j2']),
  JSON.stringify({ year: r17JourneySearch('2025年'), spacedMonth: r17JourneySearch('2025年8 月') }));

// —— 精选瞬间列表键保留数字 id 0，空白地点兜底「旅行足迹」 ——
storage[store.KEY] = [
  { id: 0, countryId: '156', countryZh: '中国', place: '   ', date: '2025-08-12', photos: ['local://photos/r17same.jpg'],
    favorites: ['local://photos/r17same.jpg'], photoThumbs: {}, videos: [], createdAt: 2 },
  { countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-11', photos: ['local://photos/r17same.jpg'],
    favorites: ['local://photos/r17same.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const r17IdZeroHighlights = instantiate(highlightsConfig);
r17IdZeroHighlights.onShow();
const r17HighlightItems = r17IdZeroHighlights.data.groups.reduce((acc, g) => acc.concat(g.items), []);
check('highlights list key keeps numeric id 0 distinct from missing id and trims blank place',
  r17HighlightItems.length === 2 && r17HighlightItems[0].key === '0|local://photos/r17same.jpg' &&
    r17HighlightItems[1].key === '@1|local://photos/r17same.jpg' && r17HighlightItems[0].place === '旅行足迹',
  JSON.stringify(r17HighlightItems.map((i) => ({ key: i.key, place: i.place }))));

// —— 我的页占用排行 / 首页那年今日：纯空白地点按空地点兜底，不留空白地名 ——
const r17OrigVisitBytesMe = photoUtil.visitBytes;
photoUtil.visitBytes = () => 2048;
storage[store.KEY] = [
  { id: 'r17-me-blank', countryId: '156', countryZh: '中国', place: '   ', date: '2025-08-11',
    photos: ['local://photos/r17me.jpg'], photoThumbs: {}, videos: [], createdAt: 2 }
];
const r17BlankMe = instantiate(meConfig);
r17BlankMe.onShow();
photoUtil.visitBytes = r17OrigVisitBytesMe;
const r17BlankRank = (r17BlankMe.data.topStorage || [])[0] || {};
check('me storage rank trims blank place for display',
  r17BlankMe.data.topStorage.length === 1 && r17BlankRank.place === '旅行足迹' && r17BlankRank.rawPlace === '   ',
  JSON.stringify({ place: r17BlankRank.place, rawPlace: r17BlankRank.rawPlace }));
const r17Now = new Date();
const r17MemoryDate = (r17Now.getFullYear() - 1) + '-' +
  String(r17Now.getMonth() + 1).padStart(2, '0') + '-' + String(r17Now.getDate()).padStart(2, '0');
const r17MemoryPage = instantiate(chinaConfig);
const r17Memory = r17MemoryPage.buildMemory([{
  id: 'r17-mem', countryId: '156', countryZh: '中国', place: '   ', provinceCode: '02', date: r17MemoryDate,
  photos: ['local://photos/r17mem.jpg'], photoThumbs: {}, videos: [], createdAt: 1
}]);
check('home on-this-day memory trims blank place and falls back to province name',
  !!r17Memory && r17Memory.place === '浙江' && r17Memory.region === '',
  JSON.stringify(r17Memory && { place: r17Memory.place, region: r17Memory.region }));

// —— 旅行日历：只有非法日期旅程时与空库区分，记录旅程数供空态提示 ——
storage[store.KEY] = [
  { id: 'r17-cal-bad', countryId: '156', countryZh: '中国', place: '杭州', date: 'abcd', photos: [], videos: [], createdAt: 1 }
];
const r17BadCalendar = instantiate(calendarConfig);
r17BadCalendar.onShow();
check('calendar distinguishes undated journeys from empty state',
  r17BadCalendar.data.hasData === false && r17BadCalendar.data.tripCount === 1 && r17BadCalendar.data.guest === false,
  JSON.stringify({ hasData: r17BadCalendar.data.hasData, tripCount: r17BadCalendar.data.tripCount, guest: r17BadCalendar.data.guest }));

// —— 个人资料页：隐私授权返回前连点保存只发起一次授权请求 ——
const r17AuthCalls = [];
const r17OrigRequirePrivacy = wx.requirePrivacyAuthorize;
wx.requirePrivacyAuthorize = (opts) => { r17AuthCalls.push(opts); };
storage[profileUtil.KEY] = { name: '阿旅', avatar: '' };
const r17ReentryProfile = instantiate(profileConfig);
r17ReentryProfile.onLoad({});
r17ReentryProfile.setData({ name: '连点' });
r17ReentryProfile.save();
r17ReentryProfile.save();
const r17AuthPending = r17ReentryProfile.authPending;
if (r17AuthCalls[0] && r17AuthCalls[0].fail) r17AuthCalls[0].fail({ errMsg: 'requirePrivacyAuthorize:fail deny' });
await new Promise((resolve) => setTimeout(resolve, 20));
check('profile save sends only one privacy request while authorization pending',
  r17AuthCalls.length === 1 && r17AuthPending === true && r17ReentryProfile.authPending === false &&
    r17ReentryProfile.saving !== true && storage[profileUtil.KEY].name === '阿旅',
  JSON.stringify({ calls: r17AuthCalls.length, pending: r17AuthPending, after: r17ReentryProfile.authPending,
    stored: storage[profileUtil.KEY] }));
if (r17OrigRequirePrivacy === undefined) delete wx.requirePrivacyAuthorize;
else wx.requirePrivacyAuthorize = r17OrigRequirePrivacy;

// —— 护照完成态：34 个省级单位全部点亮后不再显示「点亮下一个省份 / 还有 0 枚印章」 ——
const r18ProvincePlaces = ['北京', '天津', '河北', '山西', '内蒙古', '辽宁', '吉林', '黑龙江', '上海', '江苏', '浙江',
  '安徽', '福建', '江西', '山东', '河南', '湖北', '湖南', '广东', '广西', '海南', '重庆', '四川', '贵州', '云南',
  '西藏', '陕西', '甘肃', '青海', '宁夏', '新疆', '香港', '澳门', '台湾'];
storage[store.KEY] = r18ProvincePlaces.map((name, i) => ({
  id: 'r18-prov-' + i, countryId: '156', countryZh: '中国', place: name, date: '2025-01-01',
  photos: [], videos: [], createdAt: i + 1
}));
const r18CompletePassport = instantiate(passportConfig);
r18CompletePassport.onLoad({});
r18CompletePassport.onShow();
check('passport marks completion when all provinces are lit',
  r18CompletePassport.data.complete === true && r18CompletePassport.data.remain === 0 &&
    r18CompletePassport.data.stamps.length === 34 && r18CompletePassport.data.ghosts.length === 0 &&
    r18CompletePassport.data.stats.countries === 34,
  JSON.stringify({ complete: r18CompletePassport.data.complete, remain: r18CompletePassport.data.remain,
    stamps: r18CompletePassport.data.stamps.length, ghosts: r18CompletePassport.data.ghosts.length }));
storage[store.KEY] = storage[store.KEY].slice(0, 33);
const r18PartialPassport = instantiate(passportConfig);
r18PartialPassport.onLoad({});
r18PartialPassport.onShow();
check('passport stays incomplete with one province remaining',
  r18PartialPassport.data.complete === false && r18PartialPassport.data.remain === 1 &&
    r18PartialPassport.data.stamps.length === 33 && r18PartialPassport.data.ghosts.length === 1,
  JSON.stringify({ complete: r18PartialPassport.data.complete, remain: r18PartialPassport.data.remain }));

// —— 护照统计与印章口径一致：跨省同名简称（平山）未归类，不再显示已点亮省份却没有对应印章 ——
storage[store.KEY] = [
  { id: 'r18-amb', countryId: '156', countryZh: '中国', place: '平山', date: '2025-06-01', photos: [], videos: [], createdAt: 1 }
];
const r18AmbPassport = instantiate(passportConfig);
r18AmbPassport.onLoad({});
r18AmbPassport.onShow();
check('passport stats agree with stamps for ambiguous short place names',
  r18AmbPassport.data.stats.countries === 0 && r18AmbPassport.data.stamps.length === 0 &&
    r18AmbPassport.data.complete === false && r18AmbPassport.data.remain === 34,
  JSON.stringify({ countries: r18AmbPassport.data.stats.countries,
    stamps: r18AmbPassport.data.stamps.length, remain: r18AmbPassport.data.remain }));

// —— 重置演示 / 从空白开始：同时清理小书自定义封面，恢复出的示例书不带着旧封面 ——
const bookCoverUtil = require('../miniprogram/utils/bookcover.js');
bookCoverUtil.set('22|北京', '/images/seed/leaf.jpg');
bookCoverUtil.set('year|2025', '/images/seed/coast.jpg');
storage[store.KEY] = [{ id: 'r18-reset', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01', photos: [], videos: [], createdAt: 1 }];
const r18ResetMe = instantiate(meConfig);
r18ResetMe.resetDemo();
check('me resetDemo clears custom book covers',
  bookCoverUtil.get('22|北京') === '' && bookCoverUtil.get('year|2025') === '' && Array.isArray(storage[store.KEY]) && storage[store.KEY].length === 10,
  JSON.stringify({ beijing: bookCoverUtil.get('22|北京'), year: bookCoverUtil.get('year|2025') }));
bookCoverUtil.set('22|北京', '/images/seed/leaf.jpg');
storage[store.KEY] = [];
const r18FreshWelcome = instantiate(welcomeConfig);
r18FreshWelcome.startFresh();
check('welcome startFresh clears custom book covers',
  bookCoverUtil.get('22|北京') === '' && Array.isArray(storage[store.KEY]) && storage[store.KEY].length === 0,
  JSON.stringify({ beijing: bookCoverUtil.get('22|北京'), stored: storage[store.KEY] }));

// —— 编辑页：原记录地点为空（备份恢复/旧数据）时可只改备注保存，原本有地点的仍不能清空 ——
storage[store.KEY] = [
  { id: 'r19-edit-blank', countryId: '156', countryZh: '中国', place: '', date: '2024-06-01', note: '旧备注',
    photos: [], videos: [], provinceCode: '', prefecture: '', lon: null, lat: null, createdAt: 1 }
];
const r19EditBlank = instantiate(editConfig);
r19EditBlank.onLoad({ visitId: 'r19-edit-blank' });
const r19EditToastsBefore = toasts.length;
r19EditBlank.setData({ note: '只改备注' });
r19EditBlank.save();
const r19EditToasts = toasts.slice(r19EditToastsBefore);
const r19EditSaved = (storage[store.KEY] || []).find((v) => v.id === 'r19-edit-blank');
check('edit page allows saving blank-place journey without inventing a place',
  r19EditBlank.data.place === '' && r19EditToasts.every((t) => t.title !== '填一下城市或地点') &&
    r19EditToasts.some((t) => t.title === '已保存') && r19EditSaved &&
    r19EditSaved.note === '只改备注' && r19EditSaved.place === '',
  JSON.stringify({ toasts: r19EditToasts, saved: r19EditSaved && { place: r19EditSaved.place, note: r19EditSaved.note } }));
r19EditBlank.onUnload();
storage[store.KEY] = [
  { id: 'r19-edit-named', countryId: '156', countryZh: '中国', place: '杭州', date: '2024-06-01', note: '',
    photos: [], videos: [], provinceCode: '02', prefecture: '杭州', createdAt: 1 }
];
const r19EditClear = instantiate(editConfig);
r19EditClear.onLoad({ visitId: 'r19-edit-named' });
r19EditClear.setData({ place: '   ' });
const r19ClearToastsBefore = toasts.length;
r19EditClear.save();
check('edit page still requires a place for journeys that had one',
  toasts.length === r19ClearToastsBefore + 1 && toasts[toasts.length - 1].title === '填一下城市或地点',
  JSON.stringify(toasts[toasts.length - 1]));
r19EditClear.onUnload();

// —— 无省份归属的同名地点小书：福州鼓楼区不混进未归类的「鼓楼区」翻页手账与城市相册 ——
storage[store.KEY] = [
  { id: 'r19-gl-u', countryId: '156', countryZh: '中国', place: '鼓楼区', date: '2025-03-01',
    photos: ['local://photos/r19u.jpg'], videos: [], createdAt: 2 },
  { id: 'r19-gl-f', countryId: '156', countryZh: '中国', place: '鼓楼区', provinceCode: '07', prefecture: '福州', date: '2025-04-01',
    photos: ['local://photos/r19f.jpg'], videos: [], createdAt: 1 }
];
const r19FlipGulou = instantiate(flipbookConfig);
r19FlipGulou.onLoad({ countryId: '156', place: encodeURIComponent('鼓楼区'), countryZh: encodeURIComponent('中国'), provinceCode: '' });
const r19FlipGulouPhotos = r19FlipGulou.data.pages.filter((p) => p.type === 'photo');
check('flipbook for unresolved place book excludes visits resolved to a province',
  r19FlipGulouPhotos.length === 1 && r19FlipGulou.data.totalPhotos === 1,
  JSON.stringify({ photos: r19FlipGulouPhotos.length, totalPhotos: r19FlipGulou.data.totalPhotos }));
const r19CityGulou = instantiate(cityConfig);
r19CityGulou.onLoad({ countryId: '156', place: encodeURIComponent('鼓楼区'), countryZh: encodeURIComponent('中国'), provinceCode: '' });
r19CityGulou.onShow();
check('city page for unresolved place keeps only unresolved visits',
  r19CityGulou.data.visits.length === 1 && r19CityGulou.data.visits[0].id === 'r19-gl-u',
  JSON.stringify(r19CityGulou.data.visits.map((v) => v.id)));

// —— 多段旅程共用同一媒体路径：导出全部媒体只保存一次 ——
storage[store.KEY] = [
  { id: 'r19-dup-1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01',
    photos: ['local://photos/r19shared.jpg'], videos: [{ src: 'local://videos/r19shared.mp4', thumb: '', duration: 3 }], createdAt: 2 },
  { id: 'r19-dup-2', countryId: '156', countryZh: '中国', place: '苏州', date: '2025-01-02',
    photos: ['local://photos/r19shared.jpg'], videos: [{ src: 'local://videos/r19shared.mp4', thumb: '', duration: 3 }], createdAt: 1 }
];
const r19MeCalls = [];
const r19MePrevImage = wx.saveImageToPhotosAlbum;
const r19MePrevVideo = wx.saveVideoToPhotosAlbum;
wx.saveImageToPhotosAlbum = (opts) => { r19MeCalls.push('i:' + opts.filePath); opts.success(); };
wx.saveVideoToPhotosAlbum = (opts) => { r19MeCalls.push('v:' + opts.filePath); opts.success(); };
pendingPrivacy = null;
const r19MeExport = instantiate(meConfig);
const r19MeModalsBefore = modals.length;
r19MeExport.exportAllMedia();
const r19MePrivacy = pendingPrivacy;
if (r19MePrivacy) r19MePrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const r19MeModal = modals.slice(r19MeModalsBefore).find((m) => m.title === '导出到手机相册');
check('me exportAllMedia dedupes media shared by multiple journeys',
  r19MeCalls.length === 2 &&
    r19MeCalls.filter((c) => c.indexOf('r19shared.jpg') >= 0).length === 1 &&
    r19MeCalls.filter((c) => c.indexOf('r19shared.mp4') >= 0).length === 1 &&
    !!r19MeModal && r19MeModal.content.indexOf('1 张照片') >= 0 && r19MeModal.content.indexOf('1 段视频') >= 0,
  JSON.stringify({ calls: r19MeCalls, modal: r19MeModal && r19MeModal.content }));
wx.saveImageToPhotosAlbum = r19MePrevImage;
wx.saveVideoToPhotosAlbum = r19MePrevVideo;

// —— 精选瞬间保存全部：同一照片路径被多段旅程共用时只保存一次 ——
storage[store.KEY] = [
  { id: 'r19-hl-1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: ['local://photos/r19hl.jpg'], favorites: ['local://photos/r19hl.jpg'], photoThumbs: {}, videos: [], createdAt: 2 },
  { id: 'r19-hl-2', countryId: '156', countryZh: '中国', place: '苏州', date: '2025-08-13',
    photos: ['local://photos/r19hl.jpg'], favorites: ['local://photos/r19hl.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
pendingPrivacy = null;
const r19Hl = instantiate(highlightsConfig);
r19Hl.onShow();
const r19HlModalsBefore = modals.length;
const r19HlCallsBefore = albumTestCalls.length;
r19Hl.saveAll();
const r19HlPrivacy = pendingPrivacy;
if (r19HlPrivacy) r19HlPrivacy.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const r19HlModal = modals.slice(r19HlModalsBefore).find((m) => m.title === '保存全部精选');
const r19HlSaved = albumTestCalls.slice(r19HlCallsBefore);
check('highlights saveAll saves shared photo path once',
  r19Hl.data.total === 2 && !!r19HlModal && r19HlModal.content === '将保存 1 张照片到手机相册。' &&
    r19HlSaved.length === 1,
  JSON.stringify({ total: r19Hl.data.total, modal: r19HlModal && r19HlModal.content, saved: r19HlSaved.length }));
if (r19HlSaved.length) r19HlSaved[r19HlSaved.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));

// —— 清除示例旅程：清掉被删除示例对应小书的自定义封面，用户自己小书的封面保留 ——
const booksUtil = require('../miniprogram/utils/books.js');
store.reset();
const r19SeedVisit = storage[store.KEY].find((v) => v.id === 'seed-cn-beijing');
const r19SeedKey = booksUtil.bookKeyOf(r19SeedVisit);
const r19OwnVisit = { id: 'r19-cover-own', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01',
  photos: ['local://photos/r19own.jpg'], videos: [], createdAt: 1 };
const r19OwnKey = booksUtil.bookKeyOf(r19OwnVisit);
storage[store.KEY].push(r19OwnVisit);
bookCoverUtil.set(r19SeedKey, '/images/seed/leaf.jpg');
bookCoverUtil.set(r19OwnKey, 'local://photos/r19own.jpg');
const r19ClearMe = instantiate(meConfig);
r19ClearMe.onShow();
r19ClearMe.clearDemo();
check('me clearDemo clears covers of removed demo books but keeps own covers',
  bookCoverUtil.get(r19SeedKey) === '' && bookCoverUtil.get(r19OwnKey) === 'local://photos/r19own.jpg' &&
    (storage[store.KEY] || []).length === 1 && (storage[store.KEY] || [])[0].id === 'r19-cover-own',
  JSON.stringify({ seedKey: r19SeedKey, seedCover: bookCoverUtil.get(r19SeedKey), ownCover: bookCoverUtil.get(r19OwnKey) }));
store.reset();
storage[store.KEY].push(r19OwnVisit);
bookCoverUtil.set(r19SeedKey, '/images/seed/leaf.jpg');
bookCoverUtil.set(r19OwnKey, 'local://photos/r19own.jpg');
const r19ClearWelcome = instantiate(welcomeConfig);
r19ClearWelcome.startFresh();
check('welcome startFresh clearing demo keeps own book covers and clears demo covers',
  bookCoverUtil.get(r19SeedKey) === '' && bookCoverUtil.get(r19OwnKey) === 'local://photos/r19own.jpg' &&
    (storage[store.KEY] || []).length === 1,
  JSON.stringify({ seedCover: bookCoverUtil.get(r19SeedKey), ownCover: bookCoverUtil.get(r19OwnKey), count: (storage[store.KEY] || []).length }));

// —— 首页「清除示例」同样清理被删除示例对应小书的自定义封面，用户自己的封面保留（与我的页/欢迎页一致） ——
store.reset();
const r20SeedVisit = storage[store.KEY].find((v) => v.id === 'seed-cn-beijing');
const r20SeedKey = booksUtil.bookKeyOf(r20SeedVisit);
const r20OwnVisit = { id: 'r20-cover-own', countryId: '156', countryZh: '中国', place: '苏州', date: '2025-01-01',
  photos: ['local://photos/r20own.jpg'], videos: [], createdAt: 1 };
const r20OwnKey = booksUtil.bookKeyOf(r20OwnVisit);
storage[store.KEY].push(r20OwnVisit);
bookCoverUtil.set(r20SeedKey, '/images/seed/leaf.jpg');
bookCoverUtil.set(r20OwnKey, 'local://photos/r20own.jpg');
const r20ClearHome = instantiate(chinaConfig);
r20ClearHome.onShow();
r20ClearHome.clearDemo();
check('china clearDemo clears covers of removed demo books but keeps own covers',
  r20SeedKey !== r20OwnKey && bookCoverUtil.get(r20SeedKey) === '' &&
    bookCoverUtil.get(r20OwnKey) === 'local://photos/r20own.jpg' &&
    (storage[store.KEY] || []).length === 1 && (storage[store.KEY] || [])[0].id === 'r20-cover-own',
  JSON.stringify({ seedKey: r20SeedKey, seedCover: bookCoverUtil.get(r20SeedKey), ownKey: r20OwnKey, ownCover: bookCoverUtil.get(r20OwnKey) }));
store.reset();

// —— 异常存储里的头像路径（远程地址等）不展示，保存时不再写回 ——
storage[profileUtil.KEY] = { name: '阿旅', avatar: 'https://example.com/a.png' };
const r19BadAvatarProfile = instantiate(profileConfig);
r19BadAvatarProfile.onLoad({});
check('profile page ignores non-local avatar path',
  r19BadAvatarProfile.data.avatar === '' && r19BadAvatarProfile.data.avatarRaw === '',
  JSON.stringify({ avatar: r19BadAvatarProfile.data.avatar, raw: r19BadAvatarProfile.data.avatarRaw }));
r19BadAvatarProfile.onUnload();
const r19BadAvatarMe = instantiate(meConfig);
r19BadAvatarMe.onShow();
check('me page ignores non-local avatar path',
  r19BadAvatarMe.data.profileAvatar === '', JSON.stringify({ profileAvatar: r19BadAvatarMe.data.profileAvatar }));
const r19BadAvatarPassport = instantiate(passportConfig);
r19BadAvatarPassport.onLoad({});
r19BadAvatarPassport.onShow();
check('passport page ignores non-local avatar path',
  r19BadAvatarPassport.data.profileAvatar === '', JSON.stringify({ profileAvatar: r19BadAvatarPassport.data.profileAvatar }));


// —— 书架非地级市小书打开翻页手账不传坐标：不再按坐标兜底把附近其他书名的旅程并进来 ——
storage[store.KEY] = [
  { id: 'r20-bund', countryId: '156', countryZh: '中国', place: '外滩', date: '2025-05-01',
    photos: ['local://photos/r20a.jpg'], videos: [], lon: 121.49, lat: 31.24, createdAt: 2 },
  { id: 'r20-nanjing', countryId: '156', countryZh: '中国', place: '南京路', date: '2025-05-02',
    photos: ['local://photos/r20b.jpg'], videos: [], lon: 121.4737, lat: 31.2304, createdAt: 1 }
];
const r20Books = instantiate(booksConfig);
r20Books.onLoad({});
r20Books.onShow();
const r20BundIndex = r20Books.data.books.findIndex((b) => b.name === '外滩');
const r20NavBefore = navUrls.length;
r20Books.openBook({ currentTarget: { dataset: { index: r20BundIndex } } });
const r20BundUrl = navUrls[navUrls.length - 1] || '';
check('books openBook omits coords for non-prefecture place book',
  r20BundIndex >= 0 && navUrls.length === r20NavBefore + 1 &&
    r20BundUrl.indexOf('place=') >= 0 && r20BundUrl.indexOf('lon=') < 0 && r20BundUrl.indexOf('lat=') < 0,
  r20BundUrl);
// 用书架生成的链接参数打开翻页手账：只收「外滩」自己的照片，不并入坐标相近的「南京路」
const r20BundQuery = new URLSearchParams(r20BundUrl.slice(r20BundUrl.indexOf('?') + 1));
const r20BundFlip = instantiate(flipbookConfig);
r20BundFlip.onLoad({
  countryId: r20BundQuery.get('countryId'),
  place: encodeURIComponent(r20BundQuery.get('place') || ''),
  countryZh: encodeURIComponent(r20BundQuery.get('countryZh') || ''),
  provinceCode: r20BundQuery.get('provinceCode') || '',
  lon: r20BundQuery.get('lon') || '',
  lat: r20BundQuery.get('lat') || ''
});
const r20BundFlipPhotos = r20BundFlip.data.pages.filter((p) => p.type === 'photo');
check('flipbook opened from non-prefecture book does not merge nearby place journeys',
  r20BundFlipPhotos.length === 1 && r20BundFlip.data.totalPhotos === 1,
  JSON.stringify({ photos: r20BundFlipPhotos.length, totalPhotos: r20BundFlip.data.totalPhotos }));

// —— 最近翻看记录的 name 为异常值时：恢复卡片用路径里的地点补回书名，不显示空书名 ——
storage['pj_last_book_v1'] = {
  path: '/pages/flipbook/index?countryId=156&place=' + encodeURIComponent('外滩') + '&countryZh=' + encodeURIComponent('中国') + '&provinceCode=',
  name: { bad: 1 },
  cover: { bad: 1 }
};
const r20ResumeBooks = instantiate(booksConfig);
r20ResumeBooks.onLoad({});
r20ResumeBooks.onShow();
check('books resume card falls back to readable name for dirty stored name',
  !!r20ResumeBooks.data.resume && r20ResumeBooks.data.resume.name === '外滩',
  JSON.stringify(r20ResumeBooks.data.resume));
delete storage['pj_last_book_v1'];

// —— 欢迎页「从空白开始」弹窗数量按本机实际示例计（可在城市页删除部分示例） ——
store.reset();
storage[store.KEY] = (storage[store.KEY] || []).filter((v) => v.id !== 'seed-cn-lhasa');
const r20WelcomeModalsBefore = modals.length;
const r20Welcome = instantiate(welcomeConfig);
r20Welcome.startFresh();
const r20WelcomeModal = modals.slice(r20WelcomeModalsBefore).find((m) => m.title === '从空白开始');
check('welcome startFresh modal counts actual remaining demo journeys',
  !!r20WelcomeModal && r20WelcomeModal.content.indexOf('9 段示例旅程') >= 0 && r20WelcomeModal.content.indexOf('补充') < 0,
  JSON.stringify(r20WelcomeModal && r20WelcomeModal.content));
storage[store.KEY] = [];
const r20WelcomeEmptyBefore = modals.length;
const r20WelcomeEmpty = instantiate(welcomeConfig);
r20WelcomeEmpty.startFresh();
const r20WelcomeEmptyModal = modals.slice(r20WelcomeEmptyBefore).find((m) => m.title === '从空白开始');
check('welcome startFresh with empty storage does not claim 10 demo journeys',
  !!r20WelcomeEmptyModal && r20WelcomeEmptyModal.content.indexOf('10 段') < 0 &&
    r20WelcomeEmptyModal.content.indexOf('还没有旅程记录') >= 0,
  JSON.stringify(r20WelcomeEmptyModal && r20WelcomeEmptyModal.content));
storage[store.KEY] = [
  { id: 'r20-done', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-01-01', photos: [], videos: [], createdAt: 1 }
];


// —— 精选取消：无 id 的旧旅程也能取消精选，列表键不重复 ——
storage[store.KEY] = [
  { countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-12', photos: ['local://photos/r20noa.jpg'], favorites: ['local://photos/r20noa.jpg'], photoThumbs: {}, videos: [], createdAt: 2 },
  { countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-13', photos: ['local://photos/r20noa.jpg'], favorites: ['local://photos/r20noa.jpg'], photoThumbs: {}, videos: [], createdAt: 1 }
];
const r20IdlessHighlights = instantiate(highlightsConfig);
r20IdlessHighlights.onShow();
const r20IdlessItems = r20IdlessHighlights.data.groups.reduce((acc, g) => acc.concat(g.items), []);
check('highlight id-less visits get unique list keys',
  r20IdlessItems.length === 2 && new Set(r20IdlessItems.map((i) => i.key)).size === 2,
  JSON.stringify(r20IdlessItems.map((i) => i.key)));
r20IdlessHighlights.removeFavorite(r20IdlessItems[0]);
const r20FavCounts = (storage[store.KEY] || []).map((v) => (v.favorites || []).length);
check('highlight removeFavorite works for id-less visit and keeps other visit',
  r20FavCounts.length === 2 && r20FavCounts.filter((n) => n === 0).length === 1 && r20FavCounts.filter((n) => n === 1).length === 1,
  JSON.stringify(r20FavCounts));

// —— 分享进入但本机有自己旅程的日历：空白日期可照常添加；多段同日旅程菜单不重复省名；脏坐标不拼进链接 ——
storage[store.KEY] = [
  { id: 'r20-cal-a', countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-12', photos: [], videos: [], createdAt: 2 },
  { id: 'r20-cal-b', countryId: '156', countryZh: '中国', place: '北京', date: '2025-08-12', photos: [], videos: [], createdAt: 1 },
  { id: 'r20-cal-dirty', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-20', photos: [], videos: [], lon: '  ', lat: true, createdAt: 3 }
];
const r20CalShare = instantiate(calendarConfig);
r20CalShare.onLoad({ from: 'share' });
r20CalShare.onShow();
const r20CalOrigSheet = wx.showActionSheet;
const r20CalSheetList = [];
wx.showActionSheet = (opts) => { r20CalSheetList.push(opts.itemList); };
const r20CalModalsBefore = modals.length;
r20CalShare.openDay({ currentTarget: { dataset: { date: '2025-08-13' } } });
const r20CalModal = modals.slice(r20CalModalsBefore).pop();
wx.showActionSheet = r20CalOrigSheet;
check('calendar from share with own trips offers add on empty day',
  !!r20CalModal && r20CalModal.title === '2025.08.13' && r20CalModal.confirmText === '添加',
  JSON.stringify(r20CalModal && { title: r20CalModal.title, content: r20CalModal.content }));
wx.showActionSheet = (opts) => { r20CalSheetList.push(opts.itemList); };
r20CalShare.openDay({ currentTarget: { dataset: { date: '2025-08-12' } } });
wx.showActionSheet = r20CalOrigSheet;
const r20CalItems = r20CalSheetList[0] || [];
check('calendar action sheet omits duplicated region for province-named place',
  r20CalItems.length === 2 && r20CalItems.every((t) => t === '北京'),
  JSON.stringify(r20CalItems));

const r20DirtyJourneys = instantiate(journeysConfig);
r20DirtyJourneys.onShow();
const r20DirtyTrip = r20DirtyJourneys.data.groups.reduce((acc, g) => acc.concat(g.items), []).find((t) => t.id === 'r20-cal-dirty');
const r20DirtyNavBefore = navUrls.length;
r20DirtyJourneys.openVisit({ currentTarget: { dataset: r20DirtyTrip } });
const r20DirtyUrl = navUrls[navUrls.length - 1] || '';
check('journeys openVisit drops whitespace/boolean coords',
  !!r20DirtyTrip && navUrls.length === r20DirtyNavBefore + 1 && r20DirtyUrl.indexOf('lon=') < 0 && r20DirtyUrl.indexOf('lat=') < 0,
  r20DirtyUrl);
const r20DirtyCity = instantiate(cityConfig);
r20DirtyCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), lon: '  ', lat: [30.2] });
check('city page ignores whitespace/array lon/lat options',
  r20DirtyCity.data.lon === null && r20DirtyCity.data.lat === null,
  JSON.stringify({ lon: r20DirtyCity.data.lon, lat: r20DirtyCity.data.lat }));

// —— 城市页地级市解析地名优先：残留 prefecture 不能把「苏州」旅程打开成南京相册；自定义地点仍回退旧地级市 ——
storage[store.KEY] = [
  { id: 'r21-sz', countryId: '156', countryZh: '中国', place: '苏州', provinceCode: '04', prefecture: '南京', date: '2025-08-12', photos: [], videos: [], createdAt: 2 },
  { id: 'r21-nj', countryId: '156', countryZh: '中国', place: '南京', provinceCode: '04', prefecture: '南京', date: '2025-08-11', photos: [], videos: [], createdAt: 1 }
];
const r21CityPref = instantiate(cityConfig);
r21CityPref.onLoad({ countryId: '156', place: encodeURIComponent('苏州'), countryZh: encodeURIComponent('中国'), provinceCode: '04', prefecture: encodeURIComponent('南京') });
r21CityPref.onShow();
check('city page prefers resolved place over stale stored prefecture',
  r21CityPref.data.place === '苏州' && !!r21CityPref.prefecture && r21CityPref.prefecture.name === '苏州' &&
    r21CityPref.data.visits.length === 1 && r21CityPref.data.visits[0].id === 'r21-sz',
  JSON.stringify({ place: r21CityPref.data.place, pref: r21CityPref.prefecture && r21CityPref.prefecture.name, visits: r21CityPref.data.visits.map((v) => v.id) }));
const r21CityPrefFallback = instantiate(cityConfig);
r21CityPrefFallback.onLoad({ countryId: '156', place: encodeURIComponent('灵隐寺'), countryZh: encodeURIComponent('中国'), provinceCode: '02', prefecture: encodeURIComponent('杭州') });
check('city page still falls back to stored prefecture for custom place',
  !!r21CityPrefFallback.prefecture && r21CityPrefFallback.prefecture.name === '杭州',
  JSON.stringify(r21CityPrefFallback.prefecture && r21CityPrefFallback.prefecture.name));

// —— 境外链接地点恰与中国地级市同名：不能回退成国内省份，否则页面空相册且无法添加 ——
storage[store.KEY] = [
  { id: 'r21-kr', countryId: '410', countryZh: '韩国', place: '丽水市', date: '2025-05-01', photos: ['local://photos/r21kr.jpg'], videos: [], createdAt: 1 }
];
const r21ForeignCity = instantiate(cityConfig);
r21ForeignCity.onLoad({ countryId: '410', countryZh: encodeURIComponent('韩国'), place: encodeURIComponent('丽水市') });
r21ForeignCity.onShow();
check('foreign city link does not fall back to a Chinese prefecture',
  r21ForeignCity.data.provinceCode === '' && !r21ForeignCity.prefecture &&
    r21ForeignCity.data.visits.length === 1 && r21ForeignCity.data.visits[0].id === 'r21-kr',
  JSON.stringify({ provinceCode: r21ForeignCity.data.provinceCode, pref: r21ForeignCity.prefecture && r21ForeignCity.prefecture.name, visits: r21ForeignCity.data.visits.map((v) => v.id) }));

// —— 重复照片路径删除：一次移除全部副本，备注/缩略图与文件引用一起清理 ——
storage[store.KEY] = [
  { id: 'r21-dup', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州', date: '2025-08-12',
    photos: ['local://photos/r21dup.jpg', 'local://photos/r21dup.jpg', 'local://photos/r21b.jpg'],
    photoNotes: { 'local://photos/r21dup.jpg': '重复照片备注' },
    photoThumbs: { 'local://photos/r21dup.jpg': 'local://photos/thumbs/r21dup_t.jpg' },
    videos: [], createdAt: 1 }
];
const r21DupCity = instantiate(cityConfig);
r21DupCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), provinceCode: '02', prefecture: encodeURIComponent('杭州') });
r21DupCity.onShow();
const r21DupIndex = r21DupCity.data.visits.findIndex((v) => v.id === 'r21-dup');
r21DupCity.removeMedia({ currentTarget: { dataset: { vindex: r21DupIndex, index: 0, kind: 'photo' } } });
const r21DupSaved = (storage[store.KEY] || []).find((v) => v.id === 'r21-dup');
check('city removeMedia drops all duplicate copies of a photo path and its note/thumb',
  !!r21DupSaved && r21DupSaved.photos.length === 1 && r21DupSaved.photos[0] === 'local://photos/r21b.jpg' &&
    Object.keys(r21DupSaved.photoNotes || {}).length === 0 && Object.keys(r21DupSaved.photoThumbs || {}).length === 0 &&
    r21DupCity.data.visits[r21DupIndex].photos.length === 1,
  JSON.stringify({ photos: r21DupSaved && r21DupSaved.photos, notes: r21DupSaved && r21DupSaved.photoNotes, thumbs: r21DupSaved && r21DupSaved.photoThumbs }));

// —— 重复视频 src 删除：一次移除同旅程里重复登记的全部条目，而不是只删一条 ——
storage[store.KEY] = [
  { id: 'r21-vdup', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州', date: '2025-08-12',
    photos: [],
    videos: [
      { src: 'local://videos/r21vdup.mp4', thumb: 'local://videos/r21vdup_t.jpg', duration: 3 },
      { src: 'local://videos/r21keep.mp4', thumb: '', duration: 4 },
      { src: 'local://videos/r21vdup.mp4', thumb: 'local://videos/r21vdup_t2.jpg', duration: 3 }
    ], createdAt: 1 }
];
const r21VDupCity = instantiate(cityConfig);
r21VDupCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), provinceCode: '02', prefecture: encodeURIComponent('杭州') });
r21VDupCity.onShow();
const r21VDupIndex = r21VDupCity.data.visits.findIndex((v) => v.id === 'r21-vdup');
r21VDupCity.removeMedia({ currentTarget: { dataset: { vindex: r21VDupIndex, index: 0, kind: 'video' } } });
const r21VDupSaved = (storage[store.KEY] || []).find((v) => v.id === 'r21-vdup');
check('city removeMedia drops all duplicate videos with the same src',
  !!r21VDupSaved && Array.isArray(r21VDupSaved.videos) && r21VDupSaved.videos.length === 1 &&
    r21VDupSaved.videos[0].src === 'local://videos/r21keep.mp4' &&
    r21VDupCity.data.visits[r21VDupIndex].videos.length === 1,
  JSON.stringify({ videos: r21VDupSaved && r21VDupSaved.videos, shown: r21VDupCity.data.visits[r21VDupIndex] && r21VDupCity.data.visits[r21VDupIndex].videos.length }));

// —— 城市页批量存相册：多段旅程共用同一照片路径只保存一次，确认数量不虚增 ——
storage[store.KEY] = [
  { id: 'r21-shared-1', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州', date: '2025-08-01', photos: ['local://photos/r21shared.jpg'], videos: [], createdAt: 2 },
  { id: 'r21-shared-2', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州', date: '2025-08-02', photos: ['local://photos/r21shared.jpg'], videos: [], createdAt: 1 }
];
pendingPrivacy = null;
const r21ShareCity = instantiate(cityConfig);
r21ShareCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), provinceCode: '02', prefecture: encodeURIComponent('杭州') });
r21ShareCity.onShow();
r21ShareCity.enterSelectMode();
r21ShareCity.toggleSelectAll();
const r21ShareModalsBefore = modals.length;
const r21ShareCallsBefore = albumTestCalls.length;
r21ShareCity.saveSelected();
const r21SharePending = pendingPrivacy;
if (r21SharePending) r21SharePending.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const r21ShareModal = modals[r21ShareModalsBefore];
const r21ShareSaved = albumTestCalls.slice(r21ShareCallsBefore);
check('city saveSelected dedupes shared photo paths across visits',
  !!r21SharePending && !!r21ShareModal && r21ShareModal.content === '将保存选中的 1 张照片。' &&
    r21ShareSaved.length === 1 && r21ShareSaved[0].filePath === '/userdata/photos/r21shared.jpg',
  JSON.stringify({ modal: r21ShareModal && r21ShareModal.content, saved: r21ShareSaved.map((c) => c.filePath) }));
if (r21ShareSaved.length) r21ShareSaved[r21ShareSaved.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));

// —— 缺少可用 id 的异常旅程：城市页操作如实提示，不再误报删除成功或打开新建表单 ——
storage[store.KEY] = [
  { countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州', date: '2025-08-12',
    photos: ['local://photos/r21noid.jpg'], videos: [], createdAt: 2 }
];
const r21NoIdCity = instantiate(cityConfig);
r21NoIdCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), provinceCode: '02', prefecture: encodeURIComponent('杭州') });
r21NoIdCity.onShow();
const r21NoIdToasts = toasts.length;
const r21NoIdNav = navUrls.length;
r21NoIdCity.deleteVisit({ currentTarget: { dataset: { vindex: 0 } } });
r21NoIdCity.editVisitInfo({ currentTarget: { dataset: { vindex: 0 } } });
r21NoIdCity.editVisit({ currentTarget: { dataset: { vindex: 0 } } });
r21NoIdCity.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
const r21NoIdModals = modals.length;
r21NoIdCity.enterSelectMode();
r21NoIdCity.toggleSelectAll();
r21NoIdCity.deleteSelected();
const r21NoIdNewToasts = toasts.slice(r21NoIdToasts);
check('city actions refuse id-less journeys with a clear toast instead of false success',
  r21NoIdCity.data.visits.length === 1 && r21NoIdCity.data.visits[0].idMissing === true &&
    (storage[store.KEY] || []).length === 1 && navUrls.length === r21NoIdNav && modals.length === r21NoIdModals &&
    r21NoIdNewToasts.length === 5 && r21NoIdNewToasts.every((t) => t.title === '这条旅程缺少编号，无法操作'),
  JSON.stringify({ toasts: r21NoIdNewToasts.map((t) => t.title), nav: navUrls.length - r21NoIdNav,
    modals: modals.length - r21NoIdModals, stored: (storage[store.KEY] || []).length }));

// —— 同日多段旅程操作表：省/市全称与境外国家同名地点不重复拼地区名 ——
storage[store.KEY] = [
  { id: 'r21-cal-bj', countryId: '156', countryZh: '中国', place: '北京市', date: '2025-08-12', photos: [], videos: [], createdAt: 2 },
  { id: 'r21-cal-jp', countryId: '392', countryZh: '日本', place: '日本', date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const r21CalSheet = [];
const r21CalOrigSheet = wx.showActionSheet;
wx.showActionSheet = (opts) => { r21CalSheet.push(opts.itemList); };
const r21Cal = instantiate(calendarConfig);
r21Cal.onLoad({});
r21Cal.onShow();
r21Cal.openDay({ currentTarget: { dataset: { date: '2025-08-12' } } });
wx.showActionSheet = r21CalOrigSheet;
check('calendar action sheet omits duplicated region for full province names and matching country',
  r21CalSheet.length === 1 && r21CalSheet[0].length === 2 &&
    r21CalSheet[0][0] === '北京市' && r21CalSheet[0][1] === '日本',
  JSON.stringify(r21CalSheet));

// —— 未归类同名地点海报：与城市页/翻页手账一致，福州鼓楼区的旅程不混进未归类的「鼓楼区」 ——
storage[store.KEY] = [
  { id: 'r21-gl-u', countryId: '156', countryZh: '中国', place: '鼓楼区', date: '2025-03-01', photos: ['local://photos/r21u.jpg'], videos: [], createdAt: 2 },
  { id: 'r21-gl-f', countryId: '156', countryZh: '中国', place: '鼓楼区', provinceCode: '07', prefecture: '福州', date: '2025-04-01', photos: ['local://photos/r21f.jpg'], videos: [], createdAt: 1 }
];
const r21PosterGulou = instantiate(posterConfig);
r21PosterGulou.onLoad({ countryId: '156', place: encodeURIComponent('鼓楼区'), countryZh: encodeURIComponent('中国'), provinceCode: '' });
check('poster for unresolved place excludes visits resolved to a province',
  r21PosterGulou.data.tripCount === 1 && r21PosterGulou.data.photoCount === 1,
  JSON.stringify({ trips: r21PosterGulou.data.tripCount, photos: r21PosterGulou.data.photoCount }));

// —— 空地点自有海报：副标题与页脚署名不画孤立分隔符 / 空地名 ——
storage[store.KEY] = [
  { id: 'r21-blank', countryId: '156', countryZh: '', place: '', date: '2025-08-12', photos: ['local://photos/r21blank.jpg'], videos: [], createdAt: 1 }
];
storage['pj_profile'] = { name: '旅行者', avatar: '' };
const r21BlankPoster = instantiate(posterConfig);
r21BlankPoster.onLoad({ countryId: '156', place: '', countryZh: '', provinceCode: '' });
const r21BlankDrawnStart = drawnTexts.length;
r21BlankPoster.canvas = {};
r21BlankPoster.ctx = captureCtx;
r21BlankPoster.width = 375;
r21BlankPoster.height = 600;
r21BlankPoster.dpr = 2;
r21BlankPoster.images = [];
r21BlankPoster.draw();
const r21BlankLines = drawnTexts.slice(r21BlankDrawnStart);
const r21BlankSubLine = r21BlankLines.find((t) => Math.abs(t.y - layout600.subY) < 0.01);
const r21BlankFooterLine = r21BlankLines.find((t) => Math.abs(t.y - layout600.footerSubY) < 0.01);
check('poster subtitle and footer omit empty segments for blank-place journey',
  r21BlankPoster.data.place === '' && r21BlankPoster.data.dateText === '2025.08' &&
    !!r21BlankSubLine && r21BlankSubLine.text === '2025.08' &&
    !!r21BlankFooterLine && r21BlankFooterLine.text === 'PLANET JOURNAL · by 旅行者',
  JSON.stringify({ place: r21BlankPoster.data.place, dateText: r21BlankPoster.data.dateText, sub: r21BlankSubLine && r21BlankSubLine.text, footer: r21BlankFooterLine && r21BlankFooterLine.text }));
delete storage['pj_profile'];

// —— 城市页同一旅程重复登记同一视频只展示一次（与 effectiveVideos/统计/翻页手账口径一致） ——
storage[store.KEY] = [{
  id: 'city-dup-video', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
  date: '2025-08-12', photos: [], photoThumbs: {}, favorites: [],
  videos: [
    { src: 'local://videos/dup/a.mp4', thumb: '', duration: 5 },
    { src: 'local://videos/other.mp4', thumb: '', duration: 3 },
    { src: 'local://videos/dup/a.mp4', thumb: 'local://videos/dup/a_thumb.jpg', duration: 5 }
  ],
  createdAt: 1
}];
const dupVideoCity = instantiate(cityConfig);
dupVideoCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国'), provinceCode: '02' });
dupVideoCity.onShow();
const dupVideoVisit = dupVideoCity.data.visits && dupVideoCity.data.visits[0];
check('city page dedups repeated video src within a journey',
  dupVideoVisit && dupVideoVisit.videos.length === 2 && dupVideoVisit.videoCount === 2 &&
    dupVideoVisit.videos[0].src === 'local://videos/dup/a.mp4' && dupVideoVisit.videos[0].rawIndex === 0 &&
    dupVideoVisit.videos[1].src === 'local://videos/other.mp4' && dupVideoVisit.videos[1].rawIndex === 1 &&
    dupVideoCity.data.totalVideos === 2,
  JSON.stringify(dupVideoVisit && { videos: dupVideoVisit.videos.map((v) => [v.src, v.rawIndex]), total: dupVideoCity.data.totalVideos }));

// —— 旅行统计榜单按英文国家名显示的国家行，点击搜索能命中只有 countryEn 的境外旅程 ——
storage[store.KEY] = [
  { id: 'j-en-country', countryId: '392', countryEn: 'Japan', place: '东京', date: '2025-08-12', photos: [], videos: [], createdAt: 1 },
  { id: 'j-cn-country', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-11', photos: [], videos: [], createdAt: 0 }
];
const enJourneys = instantiate(journeysConfig);
enJourneys.onLoad({ q: 'Japan' });
enJourneys.onShow();
const enHits = enJourneys.data.groups.reduce((acc, g) => acc.concat(g.items), []);
check('journeys search by countryEn matches foreign country ranking rows',
  enJourneys.data.total === 1 && enHits.length === 1 && enHits[0].id === 'j-en-country',
  JSON.stringify({ total: enJourneys.data.total, hits: enHits.map((i) => i.id) }));

// —— 旧数据台湾旅程 countryZh 为「中国」或空：从全部旅程/日历/那年今日/存储排行/精选进入城市页时
// 导航标题、分享标题与分享链接统一按「中国台湾省」展示，与省份页、统计榜单口径一致 ——
storage[store.KEY] = [
  { id: 'tw-legacy', countryId: '156', countryZh: '中国', place: '台北', date: '2025-08-09', photos: [], videos: [], createdAt: 1 },
  { id: 'cn-keep', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-08', photos: [], videos: [], createdAt: 0 }
];
const twLegacyCity = instantiate(cityConfig);
twLegacyCity.onLoad({ countryId: '156', place: encodeURIComponent('台北'), countryZh: encodeURIComponent('中国') });
twLegacyCity.onShow();
const twLegacyShare = twLegacyCity.onShareAppMessage();
check('legacy Taiwan city page normalizes countryZh to 中国台湾省 across entries',
  twLegacyCity.data.visits.length === 1 && twLegacyCity.data.visits[0].id === 'tw-legacy' &&
    twLegacyCity.data.countryZh === '中国台湾省' &&
    navTitles[navTitles.length - 1] === '台北 · 中国台湾省' &&
    twLegacyShare.title === '台北 · 中国台湾省 的旅程手账' &&
    twLegacyShare.path.indexOf('countryZh=%E4%B8%AD%E5%9B%BD%E5%8F%B0%E6%B9%BE%E7%9C%81') >= 0,
  JSON.stringify({ visits: twLegacyCity.data.visits.map((v) => v.id), countryZh: twLegacyCity.data.countryZh, title: navTitles[navTitles.length - 1], share: twLegacyShare.title }));
const twNoZhCity = instantiate(cityConfig);
twNoZhCity.onLoad({ countryId: '156', place: encodeURIComponent('台北') });
twNoZhCity.onShow();
check('Taiwan city page fills missing countryZh with 中国台湾省',
  twNoZhCity.data.countryZh === '中国台湾省' && twNoZhCity.data.visits.length === 1 &&
    twNoZhCity.onShareAppMessage().title === '台北 · 中国台湾省 的旅程手账',
  JSON.stringify({ countryZh: twNoZhCity.data.countryZh, share: twNoZhCity.onShareAppMessage().title }));
const cnKeepCity = instantiate(cityConfig);
cnKeepCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), countryZh: encodeURIComponent('中国') });
cnKeepCity.onShow();
check('mainland city page keeps countryZh 中国',
  cnKeepCity.data.countryZh === '中国' && cnKeepCity.data.visits.length === 1 &&
    navTitles[navTitles.length - 1] === '杭州 · 中国',
  JSON.stringify({ countryZh: cnKeepCity.data.countryZh, title: navTitles[navTitles.length - 1] }));

// —— 我的页占用排行：缺 id / 重复 id 的旅程列表键仍唯一（wx:key 不再键冲突） ——
const origVisitBytesRank = photoUtil.visitBytes;
photoUtil.visitBytes = () => 2048;
storage[store.KEY] = [
  { place: '杭州', date: '2025-08-12', photos: ['local://photos/rk1.jpg'], videos: [], createdAt: 3 },
  { id: 'dup-rank', place: '苏州', date: '2025-08-11', photos: ['local://photos/rk2.jpg'], videos: [], createdAt: 2 },
  { id: 'dup-rank', place: '南京', date: '2025-08-10', photos: ['local://photos/rk3.jpg'], videos: [], createdAt: 1 }
];
const rankKeyMe = instantiate(meConfig);
rankKeyMe.onShow();
photoUtil.visitBytes = origVisitBytesRank;
const rankKeyItems = rankKeyMe.data.topStorage || [];
const rankKeyList = rankKeyItems.map((item) => item.key);
check('me storage rank keys stay unique for missing and duplicate ids',
  rankKeyItems.length === 3 && rankKeyList.every((k) => typeof k === 'string' && k.indexOf('@') === 0) &&
    new Set(rankKeyList).size === 3,
  JSON.stringify(rankKeyList));

// —— 异常存储里省码/地级市是数值：我的页与精选页的城市链接照常带上（与 china.provinceForVisit 口径一致） ——
const origVisitBytesNumCode = photoUtil.visitBytes;
photoUtil.visitBytes = () => 2048;
storage[store.KEY] = [{
  id: 'me-num-code', countryId: '156', countryZh: '中国', place: '洪崖洞', provinceCode: 33, prefecture: '重庆',
  date: '2025-08-12', photos: ['local://photos/mnc.jpg'], videos: [], createdAt: 1
}];
const numCodeMe = instantiate(meConfig);
numCodeMe.onShow();
photoUtil.visitBytes = origVisitBytesNumCode;
const numCodeMeItem = (numCodeMe.data.topStorage || [])[0] || {};
const numCodeMeNavBefore = navUrls.length;
numCodeMe.openStorageCity({ currentTarget: { dataset: { index: 0 } } });
const numCodeMeUrl = navUrls[navUrls.length - 1] || '';
check('me storage rank passes numeric provinceCode to city page',
  numCodeMeItem.provinceCode === '33' && numCodeMeItem.prefecture === '重庆' &&
    navUrls.length === numCodeMeNavBefore + 1 && numCodeMeUrl.indexOf('provinceCode=33') >= 0 &&
    numCodeMeUrl.indexOf('prefecture=' + encodeURIComponent('重庆')) >= 0,
  JSON.stringify({ item: numCodeMeItem, url: numCodeMeUrl }));
storage[store.KEY] = [{
  id: 'hl-num-code', countryId: '156', countryZh: '中国', place: '洪崖洞', provinceCode: 33, prefecture: '重庆',
  date: '2025-08-12', photos: ['local://photos/hnc.jpg'], favorites: ['local://photos/hnc.jpg'], photoThumbs: {}, videos: [], createdAt: 1
}];
const numCodeHl = instantiate(highlightsConfig);
numCodeHl.onShow();
const numCodeHlItem = (numCodeHl.items || [])[0] || {};
const numCodeHlNavBefore = navUrls.length;
numCodeHl.openVisit(numCodeHlItem);
const numCodeHlUrl = navUrls[navUrls.length - 1] || '';
check('highlights city link passes numeric provinceCode',
  numCodeHlItem.provinceCode === '33' && numCodeHlItem.prefecture === '重庆' &&
    navUrls.length === numCodeHlNavBefore + 1 && numCodeHlUrl.indexOf('provinceCode=33') >= 0,
  JSON.stringify({ item: numCodeHlItem, url: numCodeHlUrl }));

// —— 全部旅程与城市页：缺 id / 重复 id 的旅程列表键仍唯一（wx:key 不再键冲突） ——
storage[store.KEY] = [
  { place: '杭州', date: '2025-08-12', photos: [], videos: [], createdAt: 3 },
  { id: 'dup-trip', place: '苏州', date: '2025-08-11', photos: [], videos: [], createdAt: 2 },
  { id: 'dup-trip', place: '南京', date: '2025-08-10', photos: [], videos: [], createdAt: 1 }
];
const keyJourneys = instantiate(journeysConfig);
keyJourneys.onShow();
const keyTripItems = keyJourneys.data.groups.reduce((acc, g) => acc.concat(g.items), []);
const keyTripList = keyTripItems.map((item) => item.key);
check('journeys trip keys stay unique for missing and duplicate ids',
  keyTripItems.length === 3 && keyTripList.every((k) => typeof k === 'string' && k.indexOf('@') === 0) &&
    new Set(keyTripList).size === 3,
  JSON.stringify(keyTripList));
storage[store.KEY] = [
  { countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州', date: '2025-08-12',
    photos: ['local://photos/ck1.jpg'], videos: [], createdAt: 3 },
  { id: 'dup-city', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州', date: '2025-08-11',
    photos: ['local://photos/ck2.jpg'], videos: [], createdAt: 2 },
  { id: 'dup-city', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州', date: '2025-08-10',
    photos: ['local://photos/ck3.jpg'], videos: [], createdAt: 1 }
];
const keyCity = instantiate(cityConfig);
keyCity.onLoad({ countryId: '156', place: encodeURIComponent('杭州'), provinceCode: '02', prefecture: encodeURIComponent('杭州') });
keyCity.onShow();
const keyCityItems = keyCity.data.visits || [];
const keyCityList = keyCityItems.map((visit) => visit.key);
check('city visit keys stay unique for missing and duplicate ids',
  keyCityItems.length === 3 && keyCityList.every((k) => typeof k === 'string' && k.indexOf('@') === 0) &&
    new Set(keyCityList).size === 3,
  JSON.stringify(keyCityList));

// —— 异常存储里省码是数值：全部旅程、首页那年今日、日历当天列表进入城市页的链接也带上省码（与我的页/精选页同口径） ——
const numCodeDay = sameMonthDayAgo();
storage[store.KEY] = [{
  id: 'num-code-home', countryId: '156', countryZh: '中国', place: '洪崖洞', provinceCode: 33, prefecture: '重庆',
  date: numCodeDay.date, photos: ['local://photos/nc-home.jpg'], videos: [], createdAt: 1
}];
const numCodeJourneys = instantiate(journeysConfig);
numCodeJourneys.onShow();
const numCodeJourneyEntry = numCodeJourneys.data.groups.reduce((acc, g) => acc.concat(g.items), [])[0] || {};
const numCodeJourneyNav = navUrls.length;
numCodeJourneys.openVisit({ currentTarget: { dataset: numCodeJourneyEntry } });
const numCodeJourneyUrl = navUrls[navUrls.length - 1] || '';
check('journeys city link passes numeric provinceCode',
  numCodeJourneyEntry.provinceCode === '33' && numCodeJourneyEntry.prefecture === '重庆' &&
    navUrls.length === numCodeJourneyNav + 1 && numCodeJourneyUrl.indexOf('provinceCode=33') >= 0 &&
    numCodeJourneyUrl.indexOf('prefecture=' + encodeURIComponent('重庆')) >= 0,
  JSON.stringify({ entry: { provinceCode: numCodeJourneyEntry.provinceCode, prefecture: numCodeJourneyEntry.prefecture }, url: numCodeJourneyUrl }));

storage[store.KEY] = [{
  id: 'num-code-cal', countryId: '156', countryZh: '中国', place: '洪崖洞', provinceCode: 33, prefecture: '重庆',
  date: '2025-08-12', photos: ['local://photos/nc-cal.jpg'], videos: [], createdAt: 1
}];
const numCodeCalendar = instantiate(calendarConfig);
numCodeCalendar.onLoad({});
numCodeCalendar.onShow();
const numCodeCalNav = navUrls.length;
numCodeCalendar.openDay({ currentTarget: { dataset: { date: '2025-08-12' } } });
const numCodeCalUrl = navUrls[navUrls.length - 1] || '';
check('calendar day sheet passes numeric provinceCode to city page',
  navUrls.length === numCodeCalNav + 1 && numCodeCalUrl.indexOf('provinceCode=33') >= 0 &&
    numCodeCalUrl.indexOf('prefecture=' + encodeURIComponent('重庆')) >= 0,
  JSON.stringify({ url: numCodeCalUrl }));

storage[store.KEY] = [{
  id: 'num-code-mem', countryId: '156', countryZh: '中国', place: '洪崖洞', provinceCode: 33, prefecture: '重庆',
  date: numCodeDay.date, photos: ['local://photos/nc-mem.jpg'], videos: [], createdAt: 1
}];
const numCodeHome = instantiate(chinaConfig);
numCodeHome.onLoad({});
numCodeHome.onShow();
const numCodeMemNav = navUrls.length;
numCodeHome.openMemory();
const numCodeMemUrl = navUrls[navUrls.length - 1] || '';
check('home on-this-day memory card passes numeric provinceCode to city page',
  navUrls.length === numCodeMemNav + 1 && numCodeMemUrl.indexOf('provinceCode=33') >= 0 &&
    numCodeMemUrl.indexOf('prefecture=' + encodeURIComponent('重庆')) >= 0,
  JSON.stringify({ url: numCodeMemUrl }));

// —— 本机文件已丢失（恢复备份、清理缓存后）：封面与翻页手账跳过丢失媒体、缩略图丢失时退回原图 ——
const origPathExistsMissing = photoUtil.pathExists;
const goneMedia = {
  'local://photos/gone.jpg': true,
  'local://photos/gone-thumb.jpg': true,
  'local://videos/gone.mp4': true
};
photoUtil.pathExists = (p) => !goneMedia[p];

// 小书书架：第一张照片丢失时由下一张可用照片补位；可用照片的缩略图丢失时退回原图；
// 自定义封面指向已丢失文件时回退默认封面
storage[store.KEY] = [{
  id: 'cover-missing-book', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '33', prefecture: '杭州',
  date: '2025-05-01', photos: ['local://photos/gone.jpg', 'local://photos/keep.jpg'],
  photoThumbs: { 'local://photos/keep.jpg': 'local://photos/gone-thumb.jpg' }, videos: [], createdAt: 1
}];
storage['pj_book_covers_v1'] = { '33|杭州': 'local://photos/gone.jpg' };
const missingCoverBooks = instantiate(booksConfig);
missingCoverBooks.onLoad({});
missingCoverBooks.onShow();
const missingBook = missingCoverBooks.data.books.find((b) => b.name === '杭州');
check('books cover skips missing media and falls back to original when thumb missing',
  !!missingBook && missingBook.cover === '/userdata/photos/keep.jpg',
  JSON.stringify(missingBook && { name: missingBook.name, cover: missingBook.cover }));
delete storage['pj_book_covers_v1'];

// 省份页城市卡封面：同样跳过丢失照片，由后面的可用照片补位
storage[store.KEY] = [{
  id: 'province-missing-cover', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '33', prefecture: '杭州',
  date: '2025-05-02', photos: ['local://photos/gone.jpg', 'local://photos/keep.jpg'],
  photoThumbs: { 'local://photos/gone.jpg': 'local://photos/gone-thumb.jpg' }, videos: [], createdAt: 1
}];
const missingProvince = instantiate(provinceConfig);
missingProvince.onLoad({ code: '02' });
missingProvince.onShow();
const missingProvinceCity = (missingProvince.data.visibleCities || []).find((c) => c.name === '杭州');
check('province city card cover skips missing photo',
  !!missingProvinceCity && missingProvinceCity.cover === '/userdata/photos/keep.jpg',
  JSON.stringify(missingProvinceCity && { name: missingProvinceCity.name, cover: missingProvinceCity.cover }));

// 全部旅程列表封面：跳过丢失照片与丢失的视频封面，缩略图丢失时退回原图
storage[store.KEY] = [{
  id: 'journey-missing-cover', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '33', prefecture: '杭州',
  date: '2025-05-03', photos: ['local://photos/gone.jpg', 'local://photos/keep.jpg'],
  photoThumbs: { 'local://photos/keep.jpg': 'local://photos/gone-thumb.jpg' },
  videos: [{ src: 'local://videos/gone.mp4', thumb: 'local://photos/gone-thumb.jpg', duration: 3 }], createdAt: 1
}];
const missingCoverJourneys = instantiate(journeysConfig);
missingCoverJourneys.onShow();
const missingJourneyTrip = missingCoverJourneys.data.groups.reduce((acc, g) => acc.concat(g.items), [])[0] || {};
check('journeys cover skips missing photos and uses available original',
  missingJourneyTrip.cover === '/userdata/photos/keep.jpg',
  JSON.stringify({ cover: missingJourneyTrip.cover }));

// 首页「那年今日」回忆卡片封面：跳过丢失照片，使用可用缩略图
const missingCoverDay = sameMonthDayAgo();
storage[store.KEY] = [{
  id: 'memory-missing-cover', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '33', prefecture: '杭州',
  date: missingCoverDay.date, photos: ['local://photos/gone.jpg', 'local://photos/keep.jpg'],
  photoThumbs: { 'local://photos/gone.jpg': 'local://photos/gone-thumb.jpg', 'local://photos/keep.jpg': 'local://photos/keep-thumb.jpg' },
  videos: [], createdAt: 1
}];
const missingMemoryHome = instantiate(chinaConfig);
missingMemoryHome.onLoad({});
missingMemoryHome.onShow();
check('home memory cover skips missing photo and uses available thumb',
  !!missingMemoryHome.data.memory && missingMemoryHome.data.memory.cover === '/userdata/photos/keep-thumb.jpg',
  JSON.stringify(missingMemoryHome.data.memory && { cover: missingMemoryHome.data.memory.cover }));

// 翻页手账：丢失原图的照片与丢失源文件的视频不进入书页，不占住书封；缩略图丢失时退回原图
storage[store.KEY] = [{
  id: 'flip-missing-media', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '33', prefecture: '杭州',
  date: '2025-05-04', note: '西湖',
  photos: ['local://photos/gone.jpg', 'local://photos/keep.jpg'],
  photoThumbs: { 'local://photos/keep.jpg': 'local://photos/gone-thumb.jpg' },
  videos: [
    { src: 'local://videos/gone.mp4', thumb: 'local://photos/keep.jpg', duration: 5 },
    { src: 'local://videos/keep.mp4', thumb: 'local://photos/gone-thumb.jpg', duration: 6 }
  ],
  createdAt: 1
}];
const missingFlipbook = instantiate(flipbookConfig);
missingFlipbook.onLoad({ countryId: '156', place: '杭州', provinceCode: '33' });
const flipTypes = missingFlipbook.data.pages.map((p) => p.type).join(',');
const flipPhotoPage = missingFlipbook.data.pages.find((p) => p.type === 'photo');
const flipVideoPage = missingFlipbook.data.pages.find((p) => p.type === 'video');
check('flipbook skips missing photos and videos and backfills book cover',
  flipTypes === 'cover,photo,video,end' &&
    missingFlipbook.data.totalPhotos === 1 && missingFlipbook.data.totalVideos === 1 &&
    missingFlipbook.data.pages[0].cover === '/userdata/photos/keep.jpg' &&
    flipPhotoPage.src === '/userdata/photos/keep.jpg' && flipPhotoPage.thumb === '/userdata/photos/keep.jpg' &&
    flipVideoPage.src === '/userdata/videos/keep.mp4' && flipVideoPage.thumb === '' &&
    missingFlipbook.data.thumbs.length === 3,
  JSON.stringify({
    types: flipTypes, cover: missingFlipbook.data.pages[0] && missingFlipbook.data.pages[0].cover,
    photo: flipPhotoPage && { src: flipPhotoPage.src, thumb: flipPhotoPage.thumb },
    video: flipVideoPage && { src: flipVideoPage.src, thumb: flipVideoPage.thumb }
  }));

// 城市页与精选页：缩略图文件丢失时退回原图，不显示裂图（原图丢失的条目仍照常展示，可删除）
storage[store.KEY] = [{
  id: 'city-missing-thumb', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '33', prefecture: '杭州',
  date: '2025-05-05', photos: ['local://photos/keep.jpg'], favorites: ['local://photos/keep.jpg'],
  photoThumbs: { 'local://photos/keep.jpg': 'local://photos/gone-thumb.jpg' },
  videos: [{ src: 'local://videos/keep.mp4', thumb: 'local://photos/gone-thumb.jpg', duration: 4 }], createdAt: 1
}];
const missingThumbCity = instantiate(cityConfig);
missingThumbCity.onLoad({ countryId: '156', place: '杭州', provinceCode: '33' });
missingThumbCity.onShow();
const cityVisit = missingThumbCity.data.visits[0];
check('city page falls back to original photo when thumbnail file is missing',
  !!cityVisit && cityVisit.photos[0].src === '/userdata/photos/keep.jpg' && cityVisit.photos[0].thumb === '' &&
    cityVisit.videos[0].src === 'local://videos/keep.mp4' && cityVisit.videos[0].thumb === '',
  JSON.stringify(cityVisit && {
    photo: cityVisit.photos[0] && { src: cityVisit.photos[0].src, thumb: cityVisit.photos[0].thumb },
    video: cityVisit.videos[0] && { src: cityVisit.videos[0].src, thumb: cityVisit.videos[0].thumb }
  }));
const missingThumbHighlights = instantiate(highlightsConfig);
missingThumbHighlights.onShow();
const highlightItem = missingThumbHighlights.data.groups[0] && missingThumbHighlights.data.groups[0].items[0];
check('highlights falls back to original photo when thumbnail file is missing',
  !!highlightItem && highlightItem.thumb === '/userdata/photos/keep.jpg',
  JSON.stringify(highlightItem && { thumb: highlightItem.thumb }));

// —— 编辑页：打开后旅程被删除/清空再保存，update 找不到记录时不能沿用旧的写入结果谎报「已保存」 ——
storage[store.KEY] = [
  { id: 'edit-gone', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', note: '西湖', photos: [], videos: [], createdAt: 1 }
];
const goneEdit = instantiate(editConfig);
goneEdit.onLoad({ visitId: 'edit-gone' });
goneEdit.setData({ note: '改过的备注' });
storage[store.KEY] = [];
const goneEditSavedBefore = toasts.filter((t) => t.title === '已保存').length;
const goneEditModalsBefore = modals.length;
const goneEditBacksBefore = backNavs.length;
goneEdit.save();
const goneEditModal = modals[modals.length - 1];
check('edit save reports missing visit instead of false success',
  toasts.filter((t) => t.title === '已保存').length === goneEditSavedBefore &&
    modals.length === goneEditModalsBefore + 1 && goneEditModal && goneEditModal.title === '旅程已不存在' &&
    (storage[store.KEY] || []).length === 0 && backNavs.length === goneEditBacksBefore + 1,
  JSON.stringify({ modal: goneEditModal && goneEditModal.title, backs: backNavs.length - goneEditBacksBefore,
    stored: (storage[store.KEY] || []).length }));
goneEdit.onUnload();

// —— 补充旅程：原旅程在保存前被删除，不谎报「补充成功」，不改写存储 ——
storage[store.KEY] = [
  { id: 'append-gone', countryId: '156', countryZh: '中国', place: '西安', date: '2025-05-01', note: '', photos: [], videos: [], createdAt: 1 }
];
const goneAppend = instantiate(addConfig);
goneAppend.onLoad({ visitId: 'append-gone' });
goneAppend.setData({ note: '补充一句' });
storage[store.KEY] = [];
const appendDoneBefore = toasts.filter((t) => t.title === '补充成功').length;
const appendModalsBefore = modals.length;
goneAppend.save();
const goneAppendModal = modals[modals.length - 1];
check('append save reports missing visit instead of false success',
  toasts.filter((t) => t.title === '补充成功').length === appendDoneBefore &&
    modals.length === appendModalsBefore + 1 && goneAppendModal && goneAppendModal.title === '旅程已不存在' &&
    goneAppendModal.content.indexOf('原旅程可能已被删除') >= 0 && (storage[store.KEY] || []).length === 0,
  JSON.stringify({ modal: goneAppendModal && goneAppendModal.title, content: goneAppendModal && goneAppendModal.content,
    stored: (storage[store.KEY] || []).length }));
goneAppend.onUnload();

// 没改任何内容就点「保存补充」且原旅程已被删除：同样提示原旅程不存在，而不是「补充成功」
storage[store.KEY] = [
  { id: 'append-gone-same', countryId: '156', countryZh: '中国', place: '西安', date: '2025-05-01', note: '', photos: [], videos: [], createdAt: 1 }
];
const goneAppendSame = instantiate(addConfig);
goneAppendSame.onLoad({ visitId: 'append-gone-same' });
storage[store.KEY] = [];
const appendSameDoneBefore = toasts.filter((t) => t.title === '补充成功').length;
const appendSameModalsBefore = modals.length;
goneAppendSame.save();
const goneAppendSameModal = modals[modals.length - 1];
check('unchanged append save also reports missing visit',
  toasts.filter((t) => t.title === '补充成功').length === appendSameDoneBefore &&
    modals.length === appendSameModalsBefore + 1 && goneAppendSameModal && goneAppendSameModal.title === '旅程已不存在' &&
    goneAppendSameModal.content.indexOf('没有保存任何内容') >= 0,
  JSON.stringify({ modal: goneAppendSameModal && goneAppendSameModal.title, content: goneAppendSameModal && goneAppendSameModal.content }));
goneAppendSame.onUnload();

// —— 城市页删除旅程：记录已不存在时不能被此前某次写入失败留下的 lastWriteOk=false 盖住 ——
storage[store.KEY] = [
  { id: 'del-gone', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
    date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const goneDeleteCity = instantiate(cityConfig);
goneDeleteCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
goneDeleteCity.onShow();
storage[store.KEY] = [];
const origSetForGoneDelete = wx.setStorageSync;
wx.setStorageSync = function (key, value) {
  if (key === store.KEY) throw new Error('storage full');
  return origSetForGoneDelete(key, value);
};
store.add({ id: 'failed-write-del', countryId: '156', countryZh: '中国', place: '合肥', date: '2024-07-01', photos: [], videos: [], createdAt: 2 });
wx.setStorageSync = origSetForGoneDelete;
const goneDeleteModalsBefore = modals.length;
const goneDeleteToastsBefore = toasts.length;
goneDeleteCity.deleteVisit({ currentTarget: { dataset: { vindex: 0 } } });
const goneDeleteModals = modals.slice(goneDeleteModalsBefore);
const goneDeleteToasts = toasts.slice(goneDeleteToastsBefore);
check('city deleteVisit reports missing visit even when a previous write failed',
  goneDeleteModals.length === 1 && goneDeleteModals[0].title === '删除这段旅程？' &&
    !goneDeleteModals.some((m) => m.title === '操作未保存') &&
    goneDeleteToasts.some((t) => t.title === '旅程已不存在') &&
    !goneDeleteToasts.some((t) => t.title === '旅程已删除'),
  JSON.stringify({ modals: goneDeleteModals.map((m) => m.title), toasts: goneDeleteToasts.map((t) => t.title) }));

// 记录仍在但写入失败：仍然如实提示「操作未保存」，存储里的旅程保留
storage[store.KEY] = [
  { id: 'del-fail', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
    date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const failDeleteCity = instantiate(cityConfig);
failDeleteCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
failDeleteCity.onShow();
const origSetForFailDelete = wx.setStorageSync;
wx.setStorageSync = function (key, value) {
  if (key === store.KEY) throw new Error('storage full');
  return origSetForFailDelete(key, value);
};
const failDeleteModalsBefore = modals.length;
const failDeleteToastsBefore = toasts.length;
failDeleteCity.deleteVisit({ currentTarget: { dataset: { vindex: 0 } } });
wx.setStorageSync = origSetForFailDelete;
const failDeleteModals = modals.slice(failDeleteModalsBefore);
const failDeleteStored = storage[store.KEY] || [];
check('city deleteVisit still reports write failure when record exists and write fails',
  failDeleteModals.some((m) => m.title === '操作未保存') &&
    !toasts.slice(failDeleteToastsBefore).some((t) => t.title === '旅程已删除') &&
    failDeleteStored.length === 1 && failDeleteStored[0].id === 'del-fail',
  JSON.stringify({ modals: failDeleteModals.map((m) => m.title), ids: failDeleteStored.map((v) => v.id) }));
store.clear();

// —— 全部旅程筛选无结果：一键清空搜索词与年份筛选，并取消尚未触发的搜索防抖 ——
storage[store.KEY] = [
  { id: 'rf-1', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const resetJourneys = instantiate(journeysConfig);
resetJourneys.onShow();
resetJourneys.setData({ query: '不存在的地方', activeYear: '2025' });
resetJourneys.render();
const resetBefore = { total: resetJourneys.data.total, isFiltering: resetJourneys.data.isFiltering };
resetJourneys.onInput({ detail: { value: '苏州' } });
resetJourneys.resetFilters();
const resetAfter = {
  total: resetJourneys.data.total,
  isFiltering: resetJourneys.data.isFiltering,
  query: resetJourneys.data.query,
  year: resetJourneys.data.activeYear,
  timer: !!resetJourneys.timer
};
check('journeys resetFilters clears query and year and restores full list',
  resetBefore.total === 0 && resetBefore.isFiltering === true &&
    resetAfter.total === 1 && resetAfter.isFiltering === false &&
    resetAfter.query === '' && resetAfter.year === 'all' && resetAfter.timer === false,
  JSON.stringify({ before: resetBefore, after: resetAfter }));
resetJourneys.onUnload();

// —— 旅行日历：有旅程但都没有有效日期时，空态给出进入全部旅程补日期的入口 ——
storage[store.KEY] = [
  { id: 'cal-bad-date', countryId: '156', countryZh: '中国', place: '杭州', date: 'abcd', photos: [], videos: [], createdAt: 1 }
];
const badDateCalendar = instantiate(calendarConfig);
badDateCalendar.onLoad({});
badDateCalendar.onShow();
check('calendar with only invalid dates keeps tripCount for the empty-state hint',
  badDateCalendar.data.loaded === true && badDateCalendar.data.hasData === false && badDateCalendar.data.tripCount === 1,
  JSON.stringify({ loaded: badDateCalendar.data.loaded, hasData: badDateCalendar.data.hasData, tripCount: badDateCalendar.data.tripCount }));
const badDateNavBefore = navUrls.length;
badDateCalendar.openJourneys();
check('calendar empty state opens the journeys list without visitor mode',
  navUrls.length === badDateNavBefore + 1 && navUrls[navUrls.length - 1] === '/pages/journeys/index',
  navUrls[navUrls.length - 1]);
const sharedBadCalendar = instantiate(calendarConfig);
sharedBadCalendar.onLoad({ from: 'share' });
sharedBadCalendar.onShow();
const sharedBadNavBefore = navUrls.length;
sharedBadCalendar.openJourneys();
check('shared calendar empty state keeps visitor mode when opening the journeys list',
  sharedBadCalendar.fromShare === true && navUrls.length === sharedBadNavBefore + 1 &&
    navUrls[navUrls.length - 1] === '/pages/journeys/index?from=share',
  JSON.stringify({ fromShare: sharedBadCalendar.fromShare, url: navUrls[navUrls.length - 1] }));
delete storage[store.KEY];

// —— 媒体计数文案：数量为 0 的类别省略（重置/导出/删除确认与备份缺失提示） ——
storage[store.KEY] = [
  { id: 'wording-video-reset', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: [], videos: [{ src: 'local://videos/wording.mp4', thumb: '', duration: 3 }], createdAt: 1 }
];
const videoResetMe = instantiate(meConfig);
videoResetMe.onShow();
const videoResetModalsBefore = modals.length;
videoResetMe.resetDemo();
const videoResetModal = modals[videoResetModalsBefore];
check('me resetDemo with video-only journey omits photo count',
  !!videoResetModal && videoResetModal.content.indexOf('1 段旅程（含备注）、1 段视频，并恢复示例数据') >= 0 &&
    videoResetModal.content.indexOf('张照片') < 0,
  JSON.stringify(videoResetModal && videoResetModal.content));

storage[store.KEY] = [
  { id: 'wording-video-export', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: [], videos: [{ src: 'local://videos/wording-export.mp4', thumb: '', duration: 3 }], createdAt: 1 }
];
pendingPrivacy = null;
const videoExportMe = instantiate(meConfig);
const videoExportModalsBefore = modals.length;
const videoExportCallsBefore = albumTestCalls.length;
videoExportMe.exportAllMedia();
const videoExportPending = pendingPrivacy;
if (videoExportPending) videoExportPending.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const videoExportModal = modals.slice(videoExportModalsBefore).find((m) => m.title === '导出到手机相册');
check('me export confirm modal omits zero-count photo kind',
  !!videoExportPending && !!videoExportModal &&
    videoExportModal.content.indexOf('将保存全部 1 段视频，数量较多时需要一些时间。') === 0 &&
    videoExportModal.content.indexOf('张照片') < 0,
  JSON.stringify({ pending: !!videoExportPending, modal: videoExportModal && videoExportModal.content }));
const videoExportSaved = albumTestCalls.slice(videoExportCallsBefore);
if (videoExportSaved.length) videoExportSaved[videoExportSaved.length - 1].success();
await new Promise((resolve) => setTimeout(resolve, 10));
check('me export releases lock after video-only export',
  videoExportSaved.length === 1 && videoExportMe.exporting === false,
  JSON.stringify({ calls: videoExportSaved.map((c) => c.filePath), exporting: videoExportMe.exporting }));

storage[store.KEY] = [
  { id: 'wording-del-video', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
    date: '2025-08-12', photos: [], videos: [{ src: 'local://videos/wording-del.mp4', thumb: '', duration: 3 }], createdAt: 1 }
];
const videoDeleteCity = instantiate(cityConfig);
videoDeleteCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
videoDeleteCity.onShow();
const videoDeleteModalsBefore = modals.length;
videoDeleteCity.deleteVisit({ currentTarget: { dataset: { vindex: 0 } } });
const videoDeleteModal = modals[videoDeleteModalsBefore];
check('city delete confirmation lists only video when there are no photos',
  !!videoDeleteModal && videoDeleteModal.content === '会同时删除 1 段视频，无法恢复。',
  JSON.stringify(videoDeleteModal && videoDeleteModal.content));

storage[store.KEY] = [
  { id: 'wording-del-none', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
    date: '2025-08-12', photos: [], videos: [], createdAt: 1 }
];
const noneDeleteCity = instantiate(cityConfig);
noneDeleteCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
noneDeleteCity.onShow();
const noneDeleteModalsBefore = modals.length;
noneDeleteCity.deleteVisit({ currentTarget: { dataset: { vindex: 0 } } });
const noneDeleteModal = modals[noneDeleteModalsBefore];
check('city delete confirmation with no media omits media counts',
  !!noneDeleteModal && noneDeleteModal.content === '会同时删除这段旅程，无法恢复。',
  JSON.stringify(noneDeleteModal && noneDeleteModal.content));

const videoOnlyBackupText = JSON.stringify({
  app: 'planet-journal', version: 1, exportedAt: '2025-01-01T00:00:00.000Z',
  visits: [{
    id: 'wording-backup-video', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-08-12',
    photos: ['/images/seed/coast.jpg'], videos: [{ src: 'https://example.com/v.mp4', thumb: '', duration: 3 }], createdAt: 1
  }]
});
storage[store.KEY] = [];
const origFsForWording = wx.getFileSystemManager;
wx.getFileSystemManager = () => ({ readFileSync() { return videoOnlyBackupText; } });
const videoBackupPage = instantiate(backupConfig);
videoBackupPage.readBackup('/tmp/backup-wording-video.json');
wx.getFileSystemManager = origFsForWording;
const videoBackupModal = modals[modals.length - 1];
check('backup restore missing-media notice lists only non-zero video kind',
  !!videoBackupModal && videoBackupModal.title === '备份已恢复' &&
    videoBackupModal.content.indexOf('有 1 段视频的文件不在本机，已从记录中移除。') >= 0 &&
    videoBackupModal.content.indexOf('张照片的文件不在本机') < 0,
  JSON.stringify(videoBackupModal && { title: videoBackupModal.title, content: videoBackupModal.content }));

// —— 城市页批量删除同段旅程重复登记的同一路径只算选中的一张，删除仍一次清空全部重复条目 ——
storage[store.KEY] = [
  { id: 'dup-sel-visit', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
    date: '2025-08-12', photos: ['local://photos/dup-sel.jpg', 'local://photos/dup-sel.jpg'],
    favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const dupSelCity = instantiate(cityConfig);
dupSelCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
dupSelCity.onShow();
dupSelCity.enterSelectMode();
dupSelCity.toggleSelectAll();
const dupSelModalsBefore = modals.length;
dupSelCity.deleteSelected();
const dupSelModal = modals[dupSelModalsBefore];
const dupSelToast = toasts[toasts.length - 1];
const dupSelStored = (storage[store.KEY] || [])[0];
check('city batch delete counts a duplicated raw photo once',
  !!dupSelModal && dupSelModal.content === '将删除 1 张照片和对应本地文件，无法恢复。' &&
    !!dupSelToast && dupSelToast.title === '已删除 1 张' &&
    dupSelStored && dupSelStored.photos.length === 0,
  JSON.stringify({ modal: dupSelModal && dupSelModal.content, toast: dupSelToast,
    photos: dupSelStored && dupSelStored.photos }));

// —— 城市页删除确认弹窗在页面卸载后才回调：不再改存储、删文件或弹提示 ——
storage[store.KEY] = [
  { id: 'unload-del-visit', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
    date: '2025-08-12', photos: ['local://photos/unload-del.jpg'],
    favorites: [], photoThumbs: {}, videos: [], createdAt: 1 }
];
const unloadDelCity = instantiate(cityConfig);
unloadDelCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
unloadDelCity.onShow();
unloadDelCity.onUnload();
const unloadDelToastsBefore = toasts.length;
unloadDelCity.deleteVisit({ currentTarget: { dataset: { vindex: 0 } } });
const unloadDelStored = (storage[store.KEY] || [])[0];
check('city deleteVisit confirm after unload does not delete or toast',
  unloadDelStored && unloadDelStored.id === 'unload-del-visit' && unloadDelStored.photos.length === 1 &&
    toasts.length === unloadDelToastsBefore,
  JSON.stringify({ id: unloadDelStored && unloadDelStored.id, photos: unloadDelStored && unloadDelStored.photos,
    toasts: toasts.slice(unloadDelToastsBefore) }));

// —— 媒体数量文案只列实际存在的类别：补充/编辑页与城市页摘要、翻页手账入口不出现「0 段视频」「0 张照片」 ——
storage[store.KEY] = [
  { id: 'video-only-kind', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
    date: '2025-08-12', photos: [], videos: [{ src: 'local://videos/kind.mp4', thumb: '', duration: 12 }], createdAt: 1 },
  { id: 'mixed-kind', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
    date: '2025-08-13', photos: ['local://photos/kind.jpg'],
    videos: [{ src: 'local://videos/kind-mix.mp4', thumb: '', duration: 5 }], createdAt: 2 },
  { id: 'photo-only-kind', countryId: '156', countryZh: '中国', place: '苏州', provinceCode: '32', prefecture: '苏州',
    date: '2025-08-11', photos: ['local://photos/kind-photo.jpg'], videos: [], createdAt: 3 },
  { id: 'text-only-kind', countryId: '156', countryZh: '中国', place: '南京', provinceCode: '32', prefecture: '南京',
    date: '2025-08-10', photos: [], videos: [], createdAt: 4 }
];
const kindVideoAppend = instantiate(addConfig);
kindVideoAppend.onLoad({ visitId: encodeURIComponent('video-only-kind') });
check('append banner media text lists only video kind',
  kindVideoAppend.data.existingMediaText === '1 段视频' && kindVideoAppend.data.existingVideoCount === 1 &&
    kindVideoAppend.data.existingPhotoCount === 0,
  kindVideoAppend.data.existingMediaText);
const kindTextAppend = instantiate(addConfig);
kindTextAppend.onLoad({ visitId: encodeURIComponent('text-only-kind') });
check('append banner media text stays empty for text-only journey',
  kindTextAppend.data.existingMediaText === '' && kindTextAppend.data.existingPhotoCount === 0 && kindTextAppend.data.existingVideoCount === 0,
  kindTextAppend.data.existingMediaText);
const kindEditPhoto = instantiate(editConfig);
kindEditPhoto.onLoad({ visitId: 'photo-only-kind' });
check('edit page media text omits zero video kind',
  kindEditPhoto.data.mediaText === '1 张照片' && kindEditPhoto.data.photoCount === 1 && kindEditPhoto.data.videoCount === 0,
  kindEditPhoto.data.mediaText);
const kindEditVideo = instantiate(editConfig);
kindEditVideo.onLoad({ visitId: 'video-only-kind' });
check('edit page media text lists only video kind',
  kindEditVideo.data.mediaText === '1 段视频' && kindEditVideo.data.videoCount === 1 && kindEditVideo.data.photoCount === 0,
  kindEditVideo.data.mediaText);
const kindEditText = instantiate(editConfig);
kindEditText.onLoad({ visitId: 'text-only-kind' });
check('edit page media text stays empty for text-only journey', kindEditText.data.mediaText === '', kindEditText.data.mediaText);
const kindCityVideo = instantiate(cityConfig);
kindCityVideo.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
kindCityVideo.onShow();
check('city header and flipbook media text omit zero photo kind',
  kindCityVideo.data.mediaText === '1 张照片、2 段视频' && kindCityVideo.data.shownMediaText === '1 张照片、2 段视频',
  JSON.stringify({ mediaText: kindCityVideo.data.mediaText, shownMediaText: kindCityVideo.data.shownMediaText }));
const kindCityPhoto = instantiate(cityConfig);
kindCityPhoto.onLoad({ countryId: '156', place: '苏州', countryZh: '中国', provinceCode: '32' });
kindCityPhoto.onShow();
check('city header media text lists only photo kind',
  kindCityPhoto.data.mediaText === '1 张照片' && kindCityPhoto.data.shownMediaText === '1 张照片',
  JSON.stringify({ mediaText: kindCityPhoto.data.mediaText, shownMediaText: kindCityPhoto.data.shownMediaText }));
const kindCityText = instantiate(cityConfig);
kindCityText.onLoad({ countryId: '156', place: '南京', countryZh: '中国', provinceCode: '32' });
kindCityText.onShow();
check('city header media text stays empty for text-only journey',
  kindCityText.data.mediaText === '' && kindCityText.data.shownMediaText === '' &&
    kindCityText.data.visits.length === 1 && kindCityText.data.totalPhotos === 0 && kindCityText.data.totalVideos === 0,
  JSON.stringify({ mediaText: kindCityText.data.mediaText, shownMediaText: kindCityText.data.shownMediaText }));
const kindCityVideoOnly = instantiate(cityConfig);
storage[store.KEY] = [
  { id: 'video-only-kind', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', prefecture: '杭州',
    date: '2025-08-12', photos: [], videos: [{ src: 'local://videos/kind.mp4', thumb: '', duration: 12 }], createdAt: 1 }
];
kindCityVideoOnly.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
kindCityVideoOnly.onShow();
check('city header and flipbook media text list only video kind',
  kindCityVideoOnly.data.mediaText === '1 段视频' && kindCityVideoOnly.data.shownMediaText === '1 段视频' &&
    kindCityVideoOnly.data.totalPhotos === 0 && kindCityVideoOnly.data.totalVideos === 1,
  JSON.stringify({ mediaText: kindCityVideoOnly.data.mediaText, shownMediaText: kindCityVideoOnly.data.shownMediaText }));
delete storage[store.KEY];

// —— 翻页手账两张照片页共用同一路径：大图预览列表去重，current 不会定位到前面重复的一项 ——
const origPreviewForDupFlip = wx.previewImage;
let dupFlipPreview = null;
wx.previewImage = (opts) => { dupFlipPreview = opts; };
storage[store.KEY] = [
  { id: 'flip-dup-b', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-08-11',
    photos: ['local://photos/flip-dup.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1 },
  { id: 'flip-dup-a', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-08-12',
    photos: ['local://photos/flip-dup.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 2 }
];
const dupFlipBook = instantiate(flipbookConfig);
dupFlipBook.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
const dupFlipPhotos = dupFlipBook.data.pages.filter((p) => p.type === 'photo');
dupFlipBook.previewPhotos(dupFlipPhotos[1]);
check('flipbook preview dedupes shared photo paths so current points to the right page',
  dupFlipPhotos.length === 2 && !!dupFlipPreview &&
    dupFlipPreview.urls.length === 1 && dupFlipPreview.urls[0] === dupFlipPhotos[1].src &&
    dupFlipPreview.current === dupFlipPhotos[1].src,
  JSON.stringify({ pages: dupFlipPhotos.length, urls: dupFlipPreview && dupFlipPreview.urls,
    current: dupFlipPreview && dupFlipPreview.current }));
if (origPreviewForDupFlip === undefined) delete wx.previewImage;
else wx.previewImage = origPreviewForDupFlip;
delete storage[store.KEY];

// —— 省份页城市卡片与省直辖县级单位、统计页年度行：媒体数量文案只列实际存在的类别 ——
storage[store.KEY] = [
  { id: 'pv-video', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02', date: '2025-05-01',
    photos: [], videos: [{ src: 'local://videos/pv.mp4', thumb: '', duration: 5 }], createdAt: 1 },
  { id: 'pv-text', countryId: '156', countryZh: '中国', place: '宁波', provinceCode: '02', date: '2025-05-02',
    photos: [], videos: [], createdAt: 2 },
  { id: 'pv-mixed', countryId: '156', countryZh: '中国', place: '温州', provinceCode: '02', date: '2025-05-03',
    photos: ['local://photos/pv.jpg'], videos: [{ src: 'local://videos/pv2.mp4', thumb: '', duration: 3 }], createdAt: 3 },
  { id: 'pv-direct-video', countryId: '156', countryZh: '中国', place: '仙桃', provinceCode: '12', date: '2025-06-01',
    photos: [], videos: [{ src: 'local://videos/pv3.mp4', thumb: '', duration: 4 }], createdAt: 4 },
  { id: 'pv-direct-text', countryId: '156', countryZh: '中国', place: '潜江', provinceCode: '12', date: '2025-06-02',
    photos: [], videos: [], createdAt: 5 }
];
const mediaProvince = instantiate(provinceConfig);
mediaProvince.onLoad({ code: '02' });
mediaProvince.onShow();
const pvCity = (name) => (mediaProvince.data.visibleCities || []).find((c) => c.name === name) || {};
check('province city card media text lists only existing kinds',
  pvCity('杭州').mediaText === '1 段视频' && pvCity('宁波').mediaText === '' &&
    pvCity('温州').mediaText === '1 张照片、1 段视频',
  JSON.stringify(['杭州', '宁波', '温州'].map((n) => pvCity(n).mediaText)));
const directProvince = instantiate(provinceConfig);
directProvince.onLoad({ code: '12' });
directProvince.onShow();
const directMediaMap = {};
(directProvince.data.visibleDirectCities || []).forEach((c) => { directMediaMap[c.name] = c.mediaText; });
check('province direct city chips use media text of existing kinds',
  directMediaMap['仙桃'] === '1 段视频' && directMediaMap['潜江'] === '',
  JSON.stringify(directMediaMap));
const mediaInsights = instantiate(insightsConfig);
mediaInsights.onLoad({});
mediaInsights.onShow();
const mediaYearRow = (mediaInsights.data.stats.years || []).find((y) => y.year === 2025) || {};
const mediaHzRow = (mediaInsights.data.stats.topCities || []).find((c) => c.name === '杭州') || {};
check('insights page exposes media text on year and rank rows',
  mediaYearRow.mediaText === '1 张照片、3 段视频' && mediaHzRow.mediaText === '1 段视频',
  JSON.stringify({ year: mediaYearRow.mediaText, hangzhou: mediaHzRow.mediaText }));
delete storage[store.KEY];

// —— 城市页精选筛选：筛选下隐藏的丢失精选不计入「另有 N 张将跳过」 ——
storage[store.KEY] = [{
  id: 'city-fav-hidden-loss', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02',
  date: '2025-08-12', photos: ['local://photos/fav-visible.jpg', 'local://photos/fav-hidden-gone.jpg'],
  favorites: ['local://photos/fav-visible.jpg', 'local://photos/fav-hidden-gone.jpg'],
  photoThumbs: {}, videos: [], createdAt: 1
}];
const origPathExistsFavHidden = photoUtil.pathExists;
photoUtil.pathExists = (p) => p !== 'local://photos/fav-hidden-gone.jpg';
pendingPrivacy = null;
const favHiddenCity = instantiate(cityConfig);
favHiddenCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', filter: 'favorites' });
favHiddenCity.onShow();
const favHiddenModals = modals.length;
const favHiddenCalls = albumTestCalls.length;
favHiddenCity.saveVisitMedia({ currentTarget: { dataset: { vindex: 0 } } });
const favHiddenPending = pendingPrivacy;
pendingPrivacy = null;
if (favHiddenPending) favHiddenPending.success();
await new Promise((resolve) => setTimeout(resolve, 30));
const favHiddenModal = modals.slice(favHiddenModals).find((m) => m.title === '保存到手机相册');
const favHiddenSavedPaths = albumTestCalls.slice(favHiddenCalls).map((c) => c.filePath);
check('city favorites-filter save ignores hidden missing favorites',
  !!favHiddenModal && favHiddenModal.content === '将保存 1 张照片。' &&
    favHiddenCity.data.visits.length === 1 && favHiddenCity.data.visits[0].photos.length === 1 &&
    favHiddenSavedPaths.length === 1 && favHiddenSavedPaths[0] === '/userdata/photos/fav-visible.jpg',
  JSON.stringify({ modal: favHiddenModal && favHiddenModal.content,
    shown: favHiddenCity.data.visits.map((v) => v.photos.length), saved: favHiddenSavedPaths }));
if (favHiddenSavedPaths.length) albumTestCalls[favHiddenCalls].success();
await new Promise((resolve) => setTimeout(resolve, 10));
photoUtil.pathExists = origPathExistsFavHidden;
delete storage[store.KEY];

// —— 不设区地级市（东莞等）：城市页标记 townLike，镇/街道不再被当成区县 ——
const townCity = instantiate(cityConfig);
townCity.onLoad({ countryId: '156', place: '东莞', countryZh: '中国', provinceCode: '30' });
const districtCity = instantiate(cityConfig);
districtCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
check('city page marks town-level divisions as townLike and keeps 区县 for district cities',
  townCity.data.townLike === true && townCity.data.districts.indexOf('东城街道') >= 0 &&
    districtCity.data.townLike === false && districtCity.data.districts.indexOf('西湖区') >= 0,
  JSON.stringify({ dongguan: townCity.data.townLike, hangzhou: districtCity.data.townLike }));

// —— 链接里的区县简称归一到全称：筛选胶囊高亮、地图高亮与再点取消口径一致 ——
storage[store.KEY] = [{
  id: 'city-short-district', countryId: '156', countryZh: '中国', place: '西湖', provinceCode: '02',
  date: '2025-08-12', photos: [], videos: [], createdAt: 1
}];
const shortDistrictCity = instantiate(cityConfig);
shortDistrictCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', district: '西湖' });
shortDistrictCity.onShow();
const shortDistrictLoaded = shortDistrictCity.data.activeDistrict;
shortDistrictCity.setDistrict('西湖区');
check('city page normalizes short district link param to full name and toggles it off',
  shortDistrictLoaded === '西湖区' && shortDistrictCity.data.activeDistrict === '',
  JSON.stringify({ loaded: shortDistrictLoaded, afterTap: shortDistrictCity.data.activeDistrict }));
delete storage[store.KEY];

// —— 翻页手账：长按菜单、视频菜单与相册权限弹窗的晚到回调在页面卸载后不再生效 ——
const origShowModalLeaveGuard = wx.showModal;
const origShowActionSheetLeaveGuard = wx.showActionSheet;
const origOpenSettingLeaveGuard = wx.openSetting;
let leaveSheetOpts = null;
let leaveAuthModal = null;
let leaveOpenSettings = 0;
wx.showActionSheet = (opts) => { leaveSheetOpts = opts; };
wx.showModal = (opts) => { modals.push(opts); leaveAuthModal = opts; };
wx.openSetting = () => { leaveOpenSettings++; };
storage[store.KEY] = [{
  id: 'flip-leave-guard', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02',
  date: '2025-08-12', photos: ['local://photos/g1.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1
}];
const leaveGuardFlip = instantiate(flipbookConfig);
leaveGuardFlip.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
leaveGuardFlip.data.index = 1;
leaveGuardFlip.onLongPress();
const leaveCoverAction = leaveSheetOpts ? leaveSheetOpts.itemList.indexOf('设为本书封面') : -1;
const leaveCoverBefore = JSON.stringify(storage['pj_book_covers_v1'] || null);
const leaveToastBefore = toasts.length;
leaveGuardFlip.onUnload();
if (leaveSheetOpts && leaveCoverAction >= 0) leaveSheetOpts.success({ tapIndex: leaveCoverAction });
check('flipbook long-press action after unload neither writes cover nor toasts',
  leaveCoverAction >= 0 && JSON.stringify(storage['pj_book_covers_v1'] || null) === leaveCoverBefore &&
    toasts.length === leaveToastBefore,
  JSON.stringify({ action: leaveCoverAction, toasts: toasts.length - leaveToastBefore }));
leaveSheetOpts = null;
const videoGuardFlip = instantiate(flipbookConfig);
videoGuardFlip.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
pendingPrivacy = null;
videoGuardFlip.videoActions({ src: 'local://videos/g.mp4' });
const videoGuardSheet = leaveSheetOpts;
const videoGuardPending = pendingPrivacy;
pendingPrivacy = null;
videoGuardFlip.onUnload();
if (videoGuardSheet) videoGuardSheet.success({ tapIndex: 1 });
check('flipbook video action after unload does not start saving',
  !!videoGuardSheet && videoGuardPending === null && pendingPrivacy === null,
  JSON.stringify({ sheet: !!videoGuardSheet, started: !!pendingPrivacy }));
const authGuardFlip = instantiate(flipbookConfig);
authGuardFlip.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
authGuardFlip.doSavePhoto({ src: 'local://photos/g1.jpg' });
await new Promise((resolve) => setTimeout(resolve, 10));
albumTestCalls[albumTestCalls.length - 1].fail({ errMsg: 'saveImageToPhotosAlbum:fail auth deny' });
const flipAuthModal = leaveAuthModal;
authGuardFlip.onUnload();
if (flipAuthModal && flipAuthModal.success) flipAuthModal.success({ confirm: true });
check('flipbook album permission modal after unload does not open settings',
  !!flipAuthModal && flipAuthModal.title === '需要相册权限' && leaveOpenSettings === 0,
  JSON.stringify({ modal: flipAuthModal && flipAuthModal.title, calls: leaveOpenSettings }));
// 城市页整段导出：权限弹窗确认晚到页面卸载后也不再跳设置
storage[store.KEY] = [{
  id: 'city-auth-guard', countryId: '156', countryZh: '中国', place: '杭州', provinceCode: '02',
  date: '2025-08-12', photos: ['local://photos/c-auth.jpg'], favorites: [], photoThumbs: {}, videos: [], createdAt: 1
}];
leaveAuthModal = null;
const authGuardCity = instantiate(cityConfig);
authGuardCity.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
authGuardCity.onShow();
authGuardCity.exportPhotos(['local://photos/c-auth.jpg']);
await new Promise((resolve) => setTimeout(resolve, 10));
albumTestCalls[albumTestCalls.length - 1].fail({ errMsg: 'saveImageToPhotosAlbum:fail auth deny' });
const cityAuthModal = leaveAuthModal;
authGuardCity.onUnload();
if (cityAuthModal && cityAuthModal.success) cityAuthModal.success({ confirm: true });
check('city album permission modal after unload does not open settings',
  !!cityAuthModal && cityAuthModal.title === '需要相册权限' && leaveOpenSettings === 0,
  JSON.stringify({ modal: cityAuthModal && cityAuthModal.title, calls: leaveOpenSettings }));
wx.showModal = origShowModalLeaveGuard;
wx.showActionSheet = origShowActionSheetLeaveGuard;
wx.openSetting = origOpenSettingLeaveGuard;
delete storage[store.KEY];

photoUtil.pathExists = origPathExistsMissing;

delete wx.showShareImageMenu;
delete wx.requirePrivacyAuthorize;
delete wx.saveImageToPhotosAlbum;
delete wx.saveVideoToPhotosAlbum;
wx.showLoading = origShowLoading;
wx.hideLoading = origHideLoading;

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
