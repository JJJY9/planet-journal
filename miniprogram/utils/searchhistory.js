// 全部旅程的最近搜索：只保存在本机，最多 8 条，最新的排在最前
const KEY = 'pj_search_history_v1';
const MAX_ITEMS = 8;
const MAX_LENGTH = 60;

function normalize(value) {
  if (typeof value !== 'string') return '';
  // 连续空白折叠成一个空格，与 journeys 页按空格拆分关键词的口径一致；按字符截断，不拆开 emoji
  const text = value.trim().replace(/\s+/g, ' ');
  return Array.from(text).slice(0, MAX_LENGTH).join('');
}

function sanitize(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (let i = 0; i < value.length && out.length < MAX_ITEMS; i++) {
    const item = normalize(value[i]);
    if (!item || out.indexOf(item) >= 0) continue;
    out.push(item);
  }
  return out;
}

function all() {
  try {
    return sanitize(wx.getStorageSync(KEY));
  } catch (e) {
    return [];
  }
}

// 记录一次搜索：去重后移到最前，超过上限丢弃最旧的；写入失败时仍返回本次应展示的顺序
function add(query) {
  const text = normalize(query);
  if (!text) return all();
  const next = [text].concat(all().filter((item) => item !== text)).slice(0, MAX_ITEMS);
  try {
    wx.setStorageSync(KEY, next);
  } catch (e) {}
  return next;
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
  KEY,
  MAX_ITEMS,
  MAX_LENGTH,
  all,
  add,
  clear
};
