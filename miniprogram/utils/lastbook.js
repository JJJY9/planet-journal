// 最近翻看的书：只保存路径与封面，方便书架继续阅读。
const KEY = 'pj_last_book_v1';

function get() {
  try {
    const value = wx.getStorageSync(KEY);
    if (value && typeof value === 'object' && typeof value.path === 'string' && value.path) return value;
  } catch (e) {}
  return null;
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

module.exports = { get, set, clear };
