// 本地个人资料：昵称与头像只保存在本机
const KEY = 'pj_profile';
const DEFAULT_NAME = '旅行者';

function normalizeName(value) {
  const name = String(value == null ? '' : value).trim().slice(0, 12);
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
  try {
    wx.setStorageSync(KEY, next);
  } catch (e) {}
  return { name: next.name, avatar: next.avatar, saved: true };
}

function initialOf(name) {
  const text = normalizeName(name);
  return text.slice(0, 1).toUpperCase();
}

module.exports = {
  KEY,
  DEFAULT_NAME,
  getProfile,
  saveProfile,
  initialOf
};
