const store = require('./utils/store');

App({
  onLaunch() {
    store.ensureSeed();
  },

  onError(error) {
    console.error('[app] error', error);
  },

  onUnhandledRejection(res) {
    console.error('[app] unhandled rejection', res && res.reason);
  },

  onPageNotFound() {
    wx.switchTab({
      url: '/pages/planet/index',
      fail: () => wx.reLaunch({ url: '/pages/planet/index' })
    });
  }
});
