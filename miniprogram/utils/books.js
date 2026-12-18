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
  // 只认有限数值或裁剪后非空的有限数值字符串：空白串、布尔、数组经 Number() 会悄悄变成 0/1/数值
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return isFinite(n) ? n : null;
  }
  return null;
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

// 小书展示用的国家名：countryZh 去掉首尾空白后优先；缺失时国内按省份口径回退「中国」「中国台湾省」，
// 境外优先英文国家名再退「未知国家」，不能把境外小书标成「中国」（与旅行统计榜单口径一致）。
// rank 表示名字可信度（中文/国内口径 > 英文 > 未知），同一本小书先遇到缺名旅程时可被后续旅程升级
function countryNameInfo(visit, province, countryId) {
  const zh = textOf(visit.countryZh).trim();
  if (zh) return { name: zh, rank: 2 };
  if (province) return { name: province.countryZh || '中国', rank: 2 };
  if (countryId === '156') return { name: '中国', rank: 2 };
  const en = textOf(visit.countryEn).trim();
  if (en) return { name: en, rank: 1 };
  return { name: '未知国家', rank: 0 };
}

// 单条旅程的小书归属（书名、封面键）：buildBooks 分组与 bookKeyOf 共用，保证口径一致
function identityOf(visit) {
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
  const nameInfo = countryNameInfo(visit, province, countryId);
  // 封面键按原始地点：空地点小书的展示名回退「旅行」，但不能和用户手填地点「旅行」的旅程合并成一本
  const key = bookCover.keyForBook(countryId, provinceCode, placeValue);
  return {
    province: province,
    provinceCode: provinceCode,
    pref: pref,
    placeValue: placeValue,
    name: name,
    countryId: countryId,
    countryZh: nameInfo.name,
    nameRank: nameInfo.rank,
    key: key
  };
}

// 单条旅程会归到哪本小书：清除示例旅程时据此清理对应小书的自定义封面
function bookKeyOf(visit) {
  if (!visit || typeof visit !== 'object') return '';
  return identityOf(visit).key;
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
    const identity = identityOf(visit);
    const province = identity.province;
    const pref = identity.pref;
    const key = identity.key;
    if (!map[key]) {
      map[key] = {
        key: key,
        name: identity.name,
        // 原始地点（空地点小书回退展示为「旅行」），书架打开翻页手账按它查询而不是展示名
        place: identity.placeValue,
        provinceCode: identity.provinceCode,
        provinceName: province ? province.name : identity.countryZh,
        countryId: identity.countryId,
        countryZh: identity.countryZh,
        nameRank: identity.nameRank,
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
    // 同一本境外小书的旅程先后缺国家名：后续带中文/英文国家名的旅程补全国家名，不再固定为「未知国家」；
    // 反过来已确定的中文名不会被后续缺名旅程降级
    if (identity.nameRank > book.nameRank) {
      book.nameRank = identity.nameRank;
      book.countryZh = identity.countryZh;
      if (!book.provinceCode) book.provinceName = identity.countryZh;
    }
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
    delete book.nameRank;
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

function hasMedia(visit) {
  return !!visit && typeof visit === 'object' &&
    (photoUtil.effectivePhotos(visit.photos).length > 0 || photoUtil.effectiveVideos(visit.videos).length > 0);
}

// 移除一组旅程（清除示例）后清理对应小书的自定义封面：只清移除后不再有任何旅程归入的小书，
// 用户自己的小书或同一座城里还有用户旅程的小书封面保持不动
function pruneCoversForRemoved(removed, remaining) {
  const alive = Object.create(null);
  const rest = remaining || [];
  for (let i = 0; i < rest.length; i++) {
    // 与 buildBooks 同口径：没有有效媒体的剩余旅程不会形成小书，不能让示例书的旧封面留在它名下
    if (!hasMedia(rest[i])) continue;
    const key = bookKeyOf(rest[i]);
    if (key) alive[key] = true;
  }
  const gone = removed || [];
  let cleared = 0;
  for (let i = 0; i < gone.length; i++) {
    const key = bookKeyOf(gone[i]);
    if (!key || alive[key]) continue;
    // 同一次移除里可能有多段旅程归到同一本小书：清一次后标记，不再重复读存储
    alive[key] = true;
    if (bookCover.get(key) && bookCover.set(key, '')) cleared++;
  }
  return cleared;
}

module.exports = {
  prefectureOf,
  bookKeyOf,
  pruneCoversForRemoved,
  buildBooks,
  filterBooks,
  sortBooks
};
