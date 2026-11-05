const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');

const STORAGE_LIMIT = 200 * 1024 * 1024;

function formatNum(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

Page({
  data: {
    stats: { countries: 0, cities: 0, photos: 0, videos: 0 },
    storage: { usedText: '0B', photoText: '0B', videoText: '0B', percent: 0 },
    reportYear: String(new Date().getFullYear()),
    tripCount: 0
  },

  onShow() {
    const visits = store.all();
    let latestYear = '';
    for (let i = 0; i < visits.length; i++) {
      const year = String(visits[i].date || '').slice(0, 4);
      if (year && year > latestYear) latestYear = year;
    }
    const stats = store.stats(visits);
    const usage = photoUtil.storageUsage();
    this.setData({
      stats: {
        countries: stats.countries,
        cities: stats.cities,
        photos: formatNum(stats.photos),
        videos: formatNum(stats.videos || 0)
      },
      storage: {
        usedText: photoUtil.formatBytes(usage.bytes),
        photoText: photoUtil.formatBytes(usage.photoBytes),
        videoText: photoUtil.formatBytes(usage.videoBytes),
        percent: Math.min(100, Math.round((usage.bytes / STORAGE_LIMIT) * 1000) / 10)
      },
      reportYear: latestYear || String(new Date().getFullYear()),
      tripCount: visits.length
    });
  },

  openYearReport() {
    wx.navigateTo({
      url: '/pages/poster/index?year=' + encodeURIComponent(this.data.reportYear),
      fail: () => wx.showToast({ title: '报告暂时不可用', icon: 'none' })
    });
  },

  openJourneys() {
    wx.navigateTo({
      url: '/pages/journeys/index',
      fail: () => wx.showToast({ title: '旅程列表暂时不可用', icon: 'none' })
    });
  },

  comingSoon(e) {
    const name = (e.currentTarget.dataset && e.currentTarget.dataset.name) || '这个功能';
    wx.showToast({ title: name + ' 即将上线', icon: 'none' });
  },

  resetDemo() {
    wx.showModal({
      title: '重置演示数据',
      content: '会恢复 10 段示例旅程，并删除你保存在本机的照片和视频。',
      confirmText: '重置',
      confirmColor: '#D92B14',
      success: (res) => {
        if (!res.confirm) return;
        store.reset();
        photoUtil.clearAllMedia();
        this.onShow();
        wx.showToast({ title: '已恢复示例数据', icon: 'success' });
      }
    });
  },

  about() {
    wx.showModal({
      title: '星球手账 · v0.3',
      content: '把去过的地方收进一本会发光的手账。照片和视频保存在本机的小程序用户目录，不会上传云端。',
      showCancel: false,
      confirmText: '知道了'
    });
  }
});
