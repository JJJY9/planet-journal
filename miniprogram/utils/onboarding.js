// 首次使用与权限预说明状态
const WELCOME_KEY = 'pj_welcomed_v1';
const MEDIA_PRIMER_KEY = 'pj_media_primed';

function getFlag(key) {
  try {
    return wx.getStorageSync(key) === true;
  } catch (e) {
    return false;
  }
}

function setFlag(key, value) {
  try {
    wx.setStorageSync(key, !!value);
  } catch (e) {}
}

function hasWelcomed() {
  return getFlag(WELCOME_KEY);
}

function markWelcomed() {
  setFlag(WELCOME_KEY, true);
}

function hasMediaPrimer() {
  return getFlag(MEDIA_PRIMER_KEY);
}

function markMediaPrimer() {
  setFlag(MEDIA_PRIMER_KEY, true);
}

module.exports = {
  WELCOME_KEY,
  MEDIA_PRIMER_KEY,
  hasWelcomed,
  markWelcomed,
  hasMediaPrimer,
  markMediaPrimer
};
