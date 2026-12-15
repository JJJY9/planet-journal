// 页面级回归：补充旅程入口解码 visitId、批量删图在原型键旅程 id 下的健壮性
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const storage = {};
const toasts = [];
const modals = [];
const navUrls = [];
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
  setNavigationBarTitle() {},
  navigateTo(opts) {
    if (opts && opts.url) navUrls.push(opts.url);
  },
  navigateBack() {},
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
require('../miniprogram/pages/add/index.js');
const addConfig = capturedPages.pop();
require('../miniprogram/packageCity/pages/city/index.js');
const cityConfig = capturedPages.pop();

function instantiate(config) {
  const page = {};
  Object.keys(config).forEach((key) => {
    if (key === 'data') page.data = JSON.parse(JSON.stringify(config.data));
    else page[key] = config[key];
  });
  page.setData = function (patch, cb) {
    Object.keys(patch).forEach((key) => {
      if (key.indexOf('.') >= 0 || key.indexOf('[') >= 0) throw new Error('unsupported setData path: ' + key);
      this.data[key] = patch[key];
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
unknownPage.onLoad({ visitId: encodeURIComponent('不存在') });
check('unknown visitId stays in new journey mode',
  unknownPage.data.appendMode === false && unknownPage.data.place === '',
  JSON.stringify({ appendMode: unknownPage.data.appendMode, place: unknownPage.data.place }));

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
  { id: 'y5', countryId: '156', countryZh: '中国', place: '南京', date: '1899-01-01', photos: [], videos: [], createdAt: 0 }
];
const mePage = instantiate(meConfig);
mePage.onShow();
check('me reportYears ignores invalid dates',
  JSON.stringify(mePage.data.reportYears) === JSON.stringify(['2024', '2023']),
  JSON.stringify(mePage.data.reportYears));
check('me reportYear defaults to latest valid year', mePage.data.reportYear === '2024', mePage.data.reportYear);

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
check('seeDemo keeps own journeys',
  Array.isArray(storage[store.KEY]) && storage[store.KEY].length === 1 && storage[store.KEY][0].id === 'mine',
  JSON.stringify(storage[store.KEY]));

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
  flipPhotos.length === 3 && flipPhotos[0].date === '2025-08-12' && flipPhotos[1].date === '' && flipPhotos[2].date === '',
  JSON.stringify(flipPhotos.map((p) => p.date)));
const flipFiltered = instantiate(flipbookConfig);
flipFiltered.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02', filterYear: '2025' });
const filteredPhotos = flipFiltered.data.pages.filter((p) => p.type !== 'cover' && p.type !== 'end');
check('flipbook filterYear ignores malformed dates',
  filteredPhotos.length === 1 && filteredPhotos[0].date === '2025-08-12',
  JSON.stringify(filteredPhotos.map((p) => p.date)));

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

require('../miniprogram/pages/poster/index.js');
const posterConfig = capturedPages.pop();
storage[store.KEY] = JSON.parse(JSON.stringify(datedVisits));
const posterPage = instantiate(posterConfig);
posterPage.onLoad({ countryId: '156', place: '杭州', countryZh: '中国', provinceCode: '02' });
check('poster date range ignores malformed dates',
  posterPage.data.dateText === '2025.08' && posterPage.data.tripCount === 3,
  JSON.stringify({ dateText: posterPage.data.dateText, tripCount: posterPage.data.tripCount }));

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

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
