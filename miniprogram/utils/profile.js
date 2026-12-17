// 本地个人资料：昵称与头像只保存在本机
const KEY = 'pj_profile';
const DEFAULT_NAME = '旅行者';

function normalizeName(value) {
  // 与备份恢复一致：昵称只认字符串，对象/数字等脏值不能变成 "[object Object]" 写回资料
  if (typeof value !== 'string') return DEFAULT_NAME;
  const chars = Array.from(value.trim());
  const name = chars.slice(0, 12).join('');
  return name || DEFAULT_NAME;
}

function getProfile() {
  try {
    const saved = wx.getStorageSync(KEY);
    if (saved && typeof saved === 'object') {
      return {
        name: normalizeName(saved.name),
        avatar: typeof saved.avatar === 'string' ? saved.avatar : '',
        saved: true
      };
    }
  } catch (e) {}
  return { name: DEFAULT_NAME, avatar: '', saved: false };
}

function saveProfile(profile) {
  const next = {
    name: normalizeName(profile && profile.name),
    avatar: profile && typeof profile.avatar === 'string' ? profile.avatar : ''
  };
  let saved = false;
  try {
    wx.setStorageSync(KEY, next);
    const check = wx.getStorageSync(KEY);
    saved = !!check && check.name === next.name && check.avatar === next.avatar;
  } catch (e) {}
  return { name: next.name, avatar: next.avatar, saved: saved };
}

function initialOf(name) {
  const chars = Array.from(normalizeName(name));
  return (chars[0] || '旅').toUpperCase();
}

module.exports = {
  KEY,
  DEFAULT_NAME,
  getProfile,
  saveProfile,
  initialOf
};
