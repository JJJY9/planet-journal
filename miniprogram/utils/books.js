// 把旅程按地级市聚合成“小书”，供我的小书书架使用。
const chinaUtil = require('./china');
const photoUtil = require('./photo');
const prefectures = require('../data/cn-prefectures');
const flipbookUtil = require('./flipbook');
const bookCover = require('./bookcover');

// 异常存储里地点/国家名称可能是对象或数字：只认字符串，书名与副标题不出现 [object Object]
function textOf(value) {
  return typeof value === 'string' ? value : '';
}

function idText(value) {
  // 数值 0/NaN 与 '0' 不是合法国家编码：留空串，调用方按国内 156 兜底，与 store.countryKey 一致
  return chinaUtil.countryCode(value);
}

// 异常存储里的坐标可能是非数字：只接受有限数值，NaN/脏值按没有坐标处理
function numOrNull(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return isFinite(n) ? n : null;
}

function prefectureOf(provinceCode, place) {
  const list = prefectures[provinceCode] || [];
  let aliasMatch = null;
  for (let i = 0; i < list.length; i++) {
    const pref = list[i];
    if (pref.name === place) return pref;
    const aliases = pref.aliases || [];
    if (aliases.indexOf(place) >= 0) aliasMatch = pref;
  }
  return aliasMatch;
}

function buildBooks(visits, resolveCover, resolveBookCover) {
  const map = {};
  const list = visits || [];
  for (let i = 0; i < list.length; i++) {
    const visit = list[i];
    if (!visit || typeof visit !== 'object') continue;
    // 异常存储里 photos/videos 可能不是数组（对象、字符串）或混入脏条目：只认有效媒体元素，口径与页面展示一致
    const photos = photoUtil.effectivePhotos(visit.photos);
    const videos = photoUtil.effectiveVideos(visit.videos);
    if (!photos.length && !videos.length) continue;
    const province = chinaUtil.provinceForVisit(visit);
    const provinceCode = province ? province.code : '';
    let pref = null;
    if (provinceCode) {
      // 与省份页、城市页、统计共用 prefectureForVisit：它会把只填省名（浙江、台湾省）的旅程
      // 判为不属于任何地级市，不能让旧记录残留的 prefecture 字段在小书里凭空造出一本空书
      const resolved = chinaUtil.prefectureForVisit(visit);
      if (resolved && resolved.code === provinceCode) pref = prefectureOf(provinceCode, resolved.name);
    }
    // 境外/未归类书名去掉首尾空白：封面键、翻页手账路径与最近翻看校验都按 trim 后的书名比对
    const trimmedPlace = textOf(visit.place).trim();
    const placeValue = pref ? pref.name : trimmedPlace;
    const name = placeValue || '旅行';
    const countryId = idText(visit.countryId) || '156';
    const countryZh = textOf(visit.countryZh);
    // 封面键按原始地点：空地点小书的展示名回退「旅行」，但不能和用户手填地点「旅行」的旅程合并成一本
    const key = bookCover.keyForBook(countryId, provinceCode, placeValue);
    if (!map[key]) {
      map[key] = {
        key: key,
        name: name,
        // 原始地点（空地点小书回退展示为「旅行」），书架打开翻页手账按它查询而不是展示名
        place: placeValue,
        provinceCode: provinceCode,
        provinceName: province ? province.name : countryZh,
        countryId: countryId,
        countryZh: countryZh || '中国',
        lon: pref ? pref.lon : numOrNull(visit.lon),
        lat: pref ? pref.lat : numOrNull(visit.lat),
        photoCount: 0,
        videoCount: 0,
        mediaCount: 0,
        cover: '',
        photoPaths: [],
        dates: [],
        latest: '',
        coverStamp: ''
      };
    }
    const book = map[key];
    book.photoCount += photos.length;
    book.videoCount += videos.length;
    book.mediaCount += photos.length + videos.length;
    for (let j = 0; j < photos.length; j++) book.photoPaths.push(photos[j]);
    const date = chinaUtil.validDate(visit.date);
    const cover = resolveCover ? (resolveCover(visit) || '') : '';
    // 合法日期的封面永远优先；日期异常时退回按 createdAt 取最新
    const coverStamp = (date ? '1' : '0') + date + '|' + String(Number(visit.createdAt) || 0).padStart(15, '0');
    if (cover && (!book.cover || coverStamp >= (book.coverStamp || ''))) {
      book.cover = cover;
      book.coverStamp = coverStamp;
    }
    if (date) {
      book.dates.push(date);
      if (date > book.latest) book.latest = date;
    }
  }
  const books = [];
  for (const key of Object.keys(map)) {
    const book = map[key];
    if (!book.mediaCount) continue;
    book.dateRange = flipbookUtil.dateRange(book.dates);
    if (resolveBookCover) {
      const cover = resolveBookCover(book);
      if (cover) book.cover = cover;
    }
    delete book.photoPaths;
    delete book.dates;
    delete book.coverStamp;
    books.push(book);
  }
  books.sort((a, b) => {
    if (a.latest !== b.latest) return String(b.latest).localeCompare(String(a.latest));
    return b.mediaCount - a.mediaCount;
  });
  return books;
}

function filterBooks(books, provinceCode) {
  const list = books || [];
  if (!provinceCode || provinceCode === 'all') return list.slice();
  return list.filter((book) => book.provinceCode === provinceCode);
}

function sortBooks(books, mode) {
  const list = (books || []).slice();
  if (mode === 'media') {
    list.sort((a, b) => b.mediaCount - a.mediaCount || String(b.latest).localeCompare(String(a.latest)));
  } else if (mode === 'province') {
    list.sort((a, b) => String(a.provinceName).localeCompare(String(b.provinceName), 'zh') || String(a.name).localeCompare(String(b.name), 'zh'));
  } else {
    list.sort((a, b) => String(b.latest).localeCompare(String(a.latest)) || b.mediaCount - a.mediaCount);
  }
  return list;
}

module.exports = {
  prefectureOf,
  buildBooks,
  filterBooks,
  sortBooks
};
