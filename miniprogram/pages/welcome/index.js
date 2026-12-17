const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const onboarding = require('../../utils/onboarding');
const lastBook = require('../../utils/lastbook');
const bookCover = require('../../utils/bookcover');
const booksUtil = require('../../utils/books');

Page({
  data: {
    starting: false
  },

  seeDemo() {
    // 选过「从空白开始」后本机存的是空列表，ensureSeed 不会补种；这时「先看看示例」要放回示例旅程。
    // 已有自己的旅程（或只删了部分示例）时只补回缺少的示例，不改动用户自己的旅程
    let ok = true;
    if (!store.storedVisits().length) {
      ok = store.reset();
    } else {
      ok = store.restoreSeeds().ok;
    }
    if (!ok) {
      wx.showModal({
        title: '示例加载失败',
        content: '本地存储写入失败，示例数据未恢复。请清理微信存储空间后重试。',
        showCancel: false
      });
      return;
    }
    onboarding.markWelcomed();
    wx.switchTab({
      url: '/pages/china/index',
      fail: () => wx.navigateBack()
    });
  },

  skip() {
    onboarding.markWelcomed();
    wx.switchTab({
      url: '/pages/china/index',
      fail: () => wx.navigateBack()
    });
  },

  onUnload() {
    this.unloaded = true;
    onboarding.markWelcomed();
  },

  startFresh() {
    if (this.data.starting) return;
    const real = store.ownVisits(store.all());
    if (real.length) {
      // 只算未改动的示例：改过的示例属于用户数据，removeSeeds 会转成自己的旅程保留，不能说成「清除」
      const untouchedSeeds = store.storedVisits().filter((visit) => store.isUntouchedSeed(visit)).length;
      if (!untouchedSeeds) {
        // 本机没有可清除的示例：不再弹出「清除示例」确认框，直接进入首页，自己的旅程原样保留
        onboarding.markWelcomed();
        wx.switchTab({
          url: '/pages/china/index',
          fail: () => wx.navigateBack()
        });
        wx.showToast({ title: '已保留你的旅程', icon: 'success' });
        return;
      }
      wx.showModal({
        title: '已有自己的旅程',
        content: '你已有 ' + real.length + ' 段自己添加或编辑过的旅程。为保护数据，这里只会清除 ' + untouchedSeeds + ' 段示例旅程，保留你的全部旅程、备注和媒体。',
        confirmText: '清除示例',
        cancelText: '取消',
        success: (res) => {
          if (!res.confirm) return;
          // 本机已没有示例时 removeSeeds 不会写存储，此时 lastWriteOk 可能还是此前某次写入失败留下的 false，
          // 不能据此误报「示例数据未清除」
          const hadSeeds = store.storedVisits().some((visit) => store.isSeed(visit));
          const removed = store.removeSeeds();
          if (hadSeeds && !store.lastWriteOk()) {
            wx.showModal({
              title: '操作未保存',
              content: '本地存储写入失败，示例数据未清除。请清理微信存储空间后重试。',
              showCancel: false
            });
            return;
          }
          for (let i = 0; i < removed.length; i++) photoUtil.cleanupVisitMedia(removed[i]);
          // 被清除示例对应的小书自定义封面一并清掉，用户自己的小书封面保持不动
          booksUtil.pruneCoversForRemoved(removed, store.storedVisits());
          onboarding.markWelcomed();
          wx.switchTab({
            url: '/pages/china/index',
            fail: () => wx.navigateBack()
          });
          wx.showToast({ title: '已保留你的旅程', icon: 'success' });
        }
      });
      return;
    }
    // 数量按本机实际示例计（城市页可单删示例）：这一分支没有改过的示例，不再写死 10 段
    const seedCount = store.storedVisits().filter((visit) => store.isSeed(visit)).length;
    wx.showModal({
      title: '从空白开始',
      content: seedCount
        ? '会清空 ' + seedCount + ' 段示例旅程，之后可以在「我的」里恢复示例。'
        : '本机还没有旅程记录，之后可以在「我的」里恢复示例。',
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
        lastBook.clear();
        bookCover.clear();
        onboarding.markWelcomed();
        wx.switchTab({
          url: '/pages/china/index',
          fail: () => {
            // 跳转失败时复位，否则按钮一直停在「正在清空…」且被 starting 锁住无法重试
            if (!this.unloaded) this.setData({ starting: false });
            wx.navigateBack();
          }
        });
      }
    });
  },

  openPrivacy() {
    wx.navigateTo({
      url: '/pages/privacy/index',
      fail: () => wx.showToast({ title: '隐私说明暂时不可用', icon: 'none' })
    });
  },

  openHelp() {
    wx.navigateTo({
      url: '/pages/help/index',
      fail: () => wx.showToast({ title: '使用说明暂时不可用', icon: 'none' })
    });
  }
});
