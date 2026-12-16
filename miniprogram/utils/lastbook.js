// 最近翻看的书：只保存路径与封面，方便书架继续阅读。
const chinaUtil = require('./china');
const districtUtil = require('./districts');

const KEY = 'pj_last_book_v1';

function get() {
  try {
    const value = wx.getStorageSync(KEY);
    if (value && typeof value === 'object' && typeof value.path === 'string' && value.path) return value;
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

function hasMedia(visit) {
  return !!visit && (((visit.photos || []).length > 0) || ((visit.videos || []).length > 0));
}

function countryKey(value) {
  const id = String(value || '');
  return id === '158' ? '156' : id;
}

function belongsToBook(visit, place, country) {
  if (!visit) return false;
  if (country && countryKey(visit.countryId) !== country) return false;
  const pref = chinaUtil.prefectureForVisit(visit);
  if (pref) return pref.name === place;
  return String(visit.place || '').trim() === place;
}

function isValid(resume, books, visits) {
  if (!resume || !resume.path) return false;
  const query = parseQuery(resume.path);
  const list = visits || [];
  const country = query.countryId ? countryKey(query.countryId) : '';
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
  const book = (books || []).find((item) => item.name === place &&
    (!country || countryKey(item.countryId || '') === country));
  if (!book) return false;
  if (!query.filterYear && !query.district) return book.mediaCount > 0;
  return list.some((visit) => {
    if (!hasMedia(visit) || !belongsToBook(visit, place, country)) return false;
    if (query.filterYear && chinaUtil.validDate(visit && visit.date).slice(0, 4) !== query.filterYear) return false;
    if (query.district && !districtUtil.matchesDistrict(visit.place, query.district, place)) return false;
    return true;
  });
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

module.exports = { get, set, clear, isValid, parseQuery };
