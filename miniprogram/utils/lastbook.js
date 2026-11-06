// 最近翻看的书：只保存路径与封面，方便书架继续阅读。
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

function isValid(resume, books, visits) {
  if (!resume || !resume.path) return false;
  const query = parseQuery(resume.path);
  if (query.mode === 'year') {
    return (visits || []).some((visit) => String((visit && visit.date) || '').slice(0, 4) === query.year);
  }
  if (query.mode === 'month') {
    return (visits || []).some((visit) => String((visit && visit.date) || '').slice(0, 7) === query.month);
  }
  const place = query.place || '';
  return (books || []).some((book) => book.name === place);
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
