// 小书封面覆盖：用户可以把书里的任意一张照片设为这本书的封面。
const KEY = 'pj_book_covers_v1';

function keyForYear(year) {
  return 'year|' + String(year || '');
}

function keyForMonth(month) {
  return 'month|' + String(month || '');
}

function keyForPlace(provinceCode, name) {
  return String(provinceCode || '') + '|' + String(name || '');
}

function all() {
  try {
    const value = wx.getStorageSync(KEY);
    return value && typeof value === 'object' ? value : {};
  } catch (e) {
    return {};
  }
}

function get(key) {
  if (!key) return '';
  const map = all();
  return typeof map[key] === 'string' ? map[key] : '';
}

function set(key, path) {
  if (!key) return false;
  const map = all();
  if (path) map[key] = path;
  else delete map[key];
  try {
    wx.setStorageSync(KEY, map);
    return true;
  } catch (e) {
    return false;
  }
}

module.exports = {
  keyForYear,
  keyForMonth,
  keyForPlace,
  get,
  set
};
