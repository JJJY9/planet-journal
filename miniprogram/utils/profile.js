// 本地个人资料：昵称与头像只保存在本机
const photoUtil = require('./photo');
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

// 可展示/可保留的头像：必须是用户目录 avatar/ 下的本机文件且存在，
// 异常存储里的远程地址、旅程照片、包内示例图或目录路径都按没有头像处理
function validAvatar(avatar) {
  if (!photoUtil.isAvatarPath(avatar)) return '';
  return photoUtil.pathExists(avatar) ? avatar : '';
}

module.exports = {
  KEY,
  DEFAULT_NAME,
  getProfile,
  saveProfile,
  initialOf,
  validAvatar
};
