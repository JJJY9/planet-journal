// 小书封面覆盖：用户可以把书里的任意一张照片设为这本书的封面。
const chinaUtil = require('./china');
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

// 与「我的小书」书架的小书 key 保持一致：境外小书带国家编码前缀，中国及港澳台只带省份编码
function keyForBook(countryId, provinceCode, name) {
  const id = chinaUtil.countryCode(countryId);
  const country = id === '158' ? '156' : id;
  return (country && country !== '156' ? country + '|' : '') + String(provinceCode || '') + '|' + String(name || '');
}

function all() {
  try {
    const value = wx.getStorageSync(KEY);
    // 异常存储里是数组时不能当作封面表：往数组上写字符串键不会随存储序列化保留，set 会静默丢失
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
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

function clear() {
  try {
    wx.removeStorageSync(KEY);
    return true;
  } catch (e) {
    return false;
  }
}

module.exports = {
  keyForYear,
  keyForMonth,
  keyForPlace,
  keyForBook,
  get,
  set,
  clear
};
