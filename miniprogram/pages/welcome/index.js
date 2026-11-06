const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const onboarding = require('../../utils/onboarding');

Page({
  data: {
    starting: false
  },

  seeDemo() {
    onboarding.markWelcomed();
    wx.navigateBack({
      fail: () => wx.switchTab({ url: '/pages/planet/index' })
    });
  },

  startFresh() {
    if (this.data.starting) return;
    wx.showModal({
      title: '从空白开始',
      content: '会清空 10 段示例旅程和本地示例媒体，之后可以在「我的 → 重置演示数据」恢复。',
      confirmText: '开始',
      confirmColor: '#D9482E',
      success: (res) => {
        if (!res.confirm) return;
        this.setData({ starting: true });
        if (!store.clear()) {
          this.setData({ starting: false });
          wx.showModal({
            title: '清空失败',
            content: '本地存储写入失败，示例数据未删除。请清理微信存储空间后重试。',
            showCancel: false
          });
          return;
        }
        photoUtil.clearAllMedia();
        onboarding.markWelcomed();
        wx.switchTab({ url: '/pages/planet/index' });
      }
    });
  },

  openPrivacy() {
    wx.navigateTo({ url: '/pages/privacy/index' });
  },

  openHelp() {
    wx.navigateTo({ url: '/pages/help/index' });
  }
});
