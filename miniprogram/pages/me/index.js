const store = require('../../utils/store');

function formatNum(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

Page({
  data: {
    stats: { countries: 0, cities: 0, photos: 0 }
  },

  onShow() {
    const stats = store.stats(store.all());
    this.setData({
      stats: {
        countries: stats.countries,
        cities: stats.cities,
        photos: formatNum(stats.photos)
      }
    });
  },

  comingSoon(e) {
    const name = (e.currentTarget.dataset && e.currentTarget.dataset.name) || '这个功能';
    wx.showToast({ title: name + ' 即将上线', icon: 'none' });
  },

  resetDemo() {
    wx.showModal({
      title: '重置演示数据',
      content: '会恢复 10 段示例旅程，你添加的内容将被清除。',
      confirmText: '重置',
      confirmColor: '#D92B14',
      success: (res) => {
        if (!res.confirm) return;
        store.reset();
        this.onShow();
        wx.showToast({ title: '已恢复示例数据', icon: 'success' });
      }
    });
  },

  about() {
    wx.showModal({
      title: '星球手账 · v0.1',
      content: '把去过的地方收进一本会发光的手账。当前为本地演示版，数据只保存在本机。',
      showCancel: false,
      confirmText: '知道了'
    });
  }
});
