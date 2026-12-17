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
    return true;
  } catch (e) {
    return false;
  }
}

// 存储写入失败时本次启动内也记住已看过引导/预说明，避免每次回到首页又被送回欢迎页、每次选图又弹预说明
let welcomedInSession = false;
let mediaPrimedInSession = false;

function hasWelcomed() {
  return getFlag(WELCOME_KEY) || welcomedInSession;
}

function markWelcomed() {
  const ok = setFlag(WELCOME_KEY, true);
  if (!ok) welcomedInSession = true;
  return ok;
}

function hasMediaPrimer() {
  return getFlag(MEDIA_PRIMER_KEY) || mediaPrimedInSession;
}

function markMediaPrimer() {
  const ok = setFlag(MEDIA_PRIMER_KEY, true);
  if (!ok) mediaPrimedInSession = true;
  return ok;
}

module.exports = {
  WELCOME_KEY,
  MEDIA_PRIMER_KEY,
  hasWelcomed,
  markWelcomed,
  hasMediaPrimer,
  markMediaPrimer
};
