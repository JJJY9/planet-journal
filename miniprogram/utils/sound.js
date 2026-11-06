// 翻页音效：短促的纸页沙沙声，默认开启并遵循系统静音键。
const KEY = 'pj_sound_on';
let ctx = null;
let on = true;
try {
  const saved = wx.getStorageSync(KEY);
  if (typeof saved === 'boolean') on = saved;
} catch (e) {}

function preload() {
  if (!on || ctx) return;
  try {
    ctx = wx.createInnerAudioContext();
    ctx.src = '/audio/page-turn.wav';
    ctx.volume = 0.45;
    ctx.obeyMuteSwitch = true;
  } catch (e) {
    ctx = null;
  }
}

function play() {
  if (!on) return;
  preload();
  if (!ctx) return;
  try {
    ctx.stop();
    ctx.play();
  } catch (e) {}
}

function isOn() {
  return on;
}

function setOn(value) {
  on = !!value;
  try {
    wx.setStorageSync(KEY, on);
  } catch (e) {}
  if (on) play();
  else if (ctx) {
    try {
      ctx.stop();
    } catch (e) {}
  }
}

module.exports = { isOn, setOn, preload, play };
