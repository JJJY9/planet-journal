const store = require('./utils/store');
const photoUtil = require('./utils/photo');
const privacyUtil = require('./utils/privacy');

const privacyState = {
  pending: [],
  activeGate: null
};

function currentGate() {
  let page = null;
  try {
    const pages = getCurrentPages();
    page = pages && pages[pages.length - 1];
  } catch (e) {}
  return page && typeof page.selectComponent === 'function'
    ? page.selectComponent('#privacy-gate')
    : null;
}

function reportExposure(entry) {
  if (!entry || entry.exposed || entry.settled) return;
  entry.exposed = true;
  try {
    entry.resolve({ event: 'exposureAuthorization' });
  } catch (e) {}
}

function settleEntry(entry, event, buttonId) {
  if (!entry || entry.settled) return;
  if (entry.gate) reportExposure(entry);
  entry.settled = true;
  try {
    if (event === 'agree') entry.resolve({ event: 'agree', buttonId: buttonId || 'agree-btn' });
    else entry.resolve({ event: 'disagree' });
  } catch (e) {}
}

// 只由 app.js 在 onLaunch 注册一次；所有页面共享这个回调
function handlePrivacyNeed(resolve, eventInfo) {
  if (typeof resolve !== 'function') return;
  // 有新的授权请求弹出说明离页取消留下的静默名额已过期，真实拒绝仍要弹提示
  privacyUtil.clearCancelled();
  const entry = {
    resolve: resolve,
    referrer: (eventInfo && eventInfo.referrer) || privacyUtil.consumePendingHint() || '',
    gate: null,
    exposed: false,
    settled: false
  };
  privacyState.pending.push(entry);
  routeEntry(entry, 0);
}

function routeEntry(entry, retry) {
  if (entry.settled) return;
  const gate = currentGate();
  if (!gate || typeof gate.showPrivacy !== 'function') {
    if (retry < 3) {
      setTimeout(() => routeEntry(entry, retry + 1), 50);
      return;
    }
    const index = privacyState.pending.indexOf(entry);
    if (index >= 0) privacyState.pending.splice(index, 1);
    let page = null;
    try {
      const pages = getCurrentPages();
      page = pages && pages[pages.length - 1];
    } catch (e) {}
    console.warn('[privacy] missing privacy-gate on page', page && page.route);
    settleEntry(entry, 'disagree');
    return;
  }
  entry.gate = gate;
  if (privacyState.activeGate && privacyState.activeGate !== gate && typeof privacyState.activeGate.hidePrivacy === 'function') {
    try {
      privacyState.activeGate.hidePrivacy();
    } catch (e) {}
  }
  privacyState.activeGate = gate;
  gate.showPrivacy(entry.referrer);
  reportExposure(entry);
}

function settlePrivacy(event, buttonId) {
  const list = privacyState.pending.slice();
  privacyState.pending = [];
  privacyUtil.clearPendingHints();
  const gates = [];
  const active = privacyState.activeGate;
  privacyState.activeGate = null;
  if (active && gates.indexOf(active) < 0) gates.push(active);
  for (let i = 0; i < list.length; i++) {
    const gate = list[i].gate;
    if (gate && gates.indexOf(gate) < 0) gates.push(gate);
  }
  for (let i = 0; i < gates.length; i++) {
    try {
      gates[i].hidePrivacy();
    } catch (e) {}
  }
  for (let i = 0; i < list.length; i++) settleEntry(list[i], event, buttonId);
  return list.length;
}

// 页面销毁时只拒绝属于该 gate 的请求，其他页面的请求保留
function cancelPrivacyForGate(gate) {
  if (!gate) return 0;
  const keep = [];
  const cancel = [];
  for (let i = 0; i < privacyState.pending.length; i++) {
    const entry = privacyState.pending[i];
    if (!entry.settled && entry.gate === gate) cancel.push(entry);
    else keep.push(entry);
  }
  privacyState.pending = keep;
  if (privacyState.activeGate === gate) privacyState.activeGate = null;
  // tab 页不会卸载，取消挂起请求时必须同时收起遮罩。
  if (typeof gate.hidePrivacy === 'function') {
    try {
      gate.hidePrivacy();
    } catch (e) {}
  }
  if (cancel.length) privacyUtil.noteGateCancelled(cancel.length);
  for (let i = 0; i < cancel.length; i++) settleEntry(cancel[i], 'disagree');
  return cancel.length;
}

App({
  handlePrivacyNeed,
  settlePrivacy,
  cancelPrivacyForGate,

  onLaunch() {
    if (privacyUtil.customGateSupported() && typeof wx.onNeedPrivacyAuthorization === 'function') {
      wx.onNeedPrivacyAuthorization(handlePrivacyNeed);
    }
    const droppedSeeds = store.ensureSeed();
    if (store.lastWriteOk() && Array.isArray(droppedSeeds)) {
      for (let i = 0; i < droppedSeeds.length; i++) photoUtil.cleanupVisitMedia(droppedSeeds[i]);
    }
  },

  onError(error) {
    console.error('[app] error', error);
  },

  onUnhandledRejection(res) {
    console.error('[app] unhandled rejection', res && res.reason);
  },

  onPageNotFound() {
    wx.switchTab({
      url: '/pages/china/index',
      fail: () => wx.reLaunch({ url: '/pages/china/index' })
    });
  }
});
