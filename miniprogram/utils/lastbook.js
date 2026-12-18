// 最近翻看的书：只保存路径与封面，方便书架继续阅读。
const chinaUtil = require('./china');
const districtUtil = require('./districts');
const photoUtil = require('./photo');

const KEY = 'pj_last_book_v1';

function get() {
  try {
    const value = wx.getStorageSync(KEY);
    if (value && typeof value === 'object' && typeof value.path === 'string' && value.path) {
      // 异常存储里 name/cover 可能是对象/数字：只认字符串，恢复卡片不显示 [object Object] 或裂图
      return {
        path: value.path,
        name: typeof value.name === 'string' ? value.name : '',
        cover: typeof value.cover === 'string' ? value.cover : '',
        at: Number(value.at) || 0
      };
    }
  } catch (e) {}
  return null;
}

function parseQuery(path) {
  const out = {};
  const index = String(path || '').indexOf('?');
  if (index < 0) return out;
  const parts = String(path).slice(index + 1).split('&');
  for (let i = 0; i < parts.length; i++) {
    const eq = parts[i].indexOf('=');
    if (eq < 0) continue;
    const key = parts[i].slice(0, eq);
    let value = parts[i].slice(eq + 1);
    try {
      value = decodeURIComponent(value);
    } catch (e) {}
    out[key] = value;
  }
  return out;
}

// 本机文件已丢失（恢复备份或清理缓存）的媒体翻不出内容：与翻页手账/封面的 pathExists 口径一致，
// 只有元数据、文件已不在的旅程不算有媒体，避免「继续翻看」点开是空手账
function hasMedia(visit) {
  if (!visit) return false;
  const photos = photoUtil.effectivePhotos(visit.photos);
  for (let i = 0; i < photos.length; i++) {
    if (photoUtil.pathExists(photos[i])) return true;
  }
  const videos = photoUtil.effectiveVideos(visit.videos);
  for (let i = 0; i < videos.length; i++) {
    if (photoUtil.pathExists(videos[i].src)) return true;
  }
  return false;
}

function countryKey(value) {
  const id = chinaUtil.countryCode(value);
  // 与 store.countryKey / 小书 countryId 口径一致：缺失或异常国家编码（0、'0'、NaN）按国内（156）处理
  return id === '158' || id === '' ? '156' : id;
}

function belongsToBook(visit, place, country, province) {
  if (!visit) return false;
  if (country && countryKey(visit.countryId) !== country) return false;
  const pref = chinaUtil.prefectureForVisit(visit);
  if (pref) return pref.name === place && (!province || pref.code === province);
  if (String(visit.place || '').trim() !== place) return false;
  // 空地点小书按「归不到省份」匹配：台湾空地点旅程归到 TW，不能算进大陆空地点小书；
  // 无省份编码的地点小书同理只收归不到省的旅程，福州鼓楼区不算进未归类的「鼓楼区」小书
  if (!province) return !chinaUtil.provinceForVisit(visit);
  const visitProvince = chinaUtil.provinceForVisit(visit);
  return !!visitProvince && visitProvince.code === province;
}

function isValid(resume, books, visits) {
  if (!resume || !resume.path) return false;
  const query = parseQuery(resume.path);
  const list = visits || [];
  // 旧路径缺少 countryId 时按国内 156 校验（与翻页手账/城市页把缺失编码当国内的口径一致），
  // 否则会按书名匹配到境外同名小书，点开却因按国内过滤而变成空书
  const country = countryKey(query.countryId || '');
  if (query.mode === 'year') {
    const year = String(query.year || '');
    if (!/^\d{4}$/.test(year)) return false;
    return list.some((visit) => chinaUtil.validDate(visit && visit.date).slice(0, 4) === year && hasMedia(visit));
  }
  if (query.mode === 'month') {
    const month = String(query.month || '');
    if (!/^\d{4}-\d{2}$/.test(month)) return false;
    return list.some((visit) => chinaUtil.validDate(visit && visit.date).slice(0, 7) === month && hasMedia(visit));
  }
  const place = String(query.place || '').trim();
  // 同国同名不同省（青海海南州「海南」与海南省「海南」）按路径里的省码区分，缺失省码的旧路径保持原行为
  const province = chinaUtil.validProvinceCode(query.provinceCode || '');
  // 空地点小书展示名是「旅行」但路径里 place 为空，按小书的原始地点比对
  const book = (books || []).find((item) => (item.place !== undefined ? item.place : item.name) === place &&
    (!country || countryKey(item.countryId || '') === country) &&
    (!province || item.provinceCode === province));
  if (!book) return false;
  // 旧路径缺少 provinceCode 时以匹配到的小书自身省码为准，同省同名小书的旅程仍算数
  const bookProvince = province || book.provinceCode || '';
  if (!query.filterYear && !query.district) {
    // 小书的 mediaCount 只数元数据：本机文件全丢后书仍计着媒体数。有旅程数据时按实际存在的媒体文件校验，
    // 没有旅程数据（旧调用只传小书）时退回小书的媒体计数
    if (!list.length) return book.mediaCount > 0;
    return list.some((visit) => hasMedia(visit) && belongsToBook(visit, place, country, bookProvince));
  }
  return list.some((visit) => {
    if (!hasMedia(visit) || !belongsToBook(visit, place, country, bookProvince)) return false;
    if (query.filterYear && chinaUtil.validDate(visit && visit.date).slice(0, 4) !== query.filterYear) return false;
    if (query.district && !districtUtil.matchesDistrict(visit.place, query.district, place)) return false;
    return true;
  });
}

// 恢复卡片的展示名：异常存储里 name 缺失或不是字符串时按路径里的年份/月份/地点补一个可读名称，
// 书架卡片与读屏标签不显示空书名
function displayName(resume) {
  if (!resume) return '';
  if (typeof resume.name === 'string' && resume.name.trim()) return resume.name.trim();
  const query = parseQuery(resume.path);
  if (query.mode === 'year') {
    return /^\d{4}$/.test(String(query.year || '')) ? query.year + ' 年' : '年度手账';
  }
  if (query.mode === 'month') {
    const match = /^(\d{4})-(\d{2})$/.exec(String(query.month || ''));
    return match ? match[1] + ' 年 ' + Number(match[2]) + ' 月' : '月度手账';
  }
  const place = String(query.place || '').trim();
  return place || '上次翻看的手账';
}

function set(book) {
  if (!book || !book.path) return false;
  try {
    wx.setStorageSync(KEY, {
      path: book.path,
      name: book.name || '',
      cover: book.cover || '',
      at: Date.now()
    });
    return true;
  } catch (e) {
    return false;
  }
}

function clear() {
  try {
    wx.removeStorageSync(KEY);
    return true;
  } catch (e) {
    return false;
  }
}

module.exports = { get, set, clear, isValid, parseQuery, displayName };
