const store = require('../../utils/store');
const insightsUtil = require('../../utils/insights');

Page({
  data: {
    stats: null,
    hasData: false,
    peakText: '—'
  },

  onShow() {
    const visits = store.all();
    const stats = insightsUtil.buildInsights(visits);
    this.setData({
      stats: stats,
      hasData: visits.length > 0,
      peakText: stats.peakMonth ? stats.peakMonth + ' 月' : '—'
    });
  },

  openJourneys() {
    wx.navigateTo({ url: '/pages/journeys/index' });
  },

  goChina() {
    wx.switchTab({
      url: '/pages/china/index',
      fail: () => wx.reLaunch({ url: '/pages/china/index' })
    });
  },

  openCalendar() {
    wx.navigateTo({ url: '/pages/calendar/index' });
  },

  openYearBook(e) {
    const year = Number(e.currentTarget.dataset.year);
    if (!isFinite(year) || year < 1900 || year > 2100) return;
    const stats = this.data.stats || {};
    const bucket = (stats.years || []).find((item) => item.year === year);
    if (!bucket || (!bucket.photos && !bucket.videos)) {
      wx.showModal({
        title: year + ' 年还没有照片',
        content: '先添加一段发生在这一年的旅程，再回来翻开年度手账。',
        confirmText: '去添加',
        success: (res) => {
          if (res.confirm) {
            wx.navigateTo({ url: '/pages/add/index?date=' + year + '-01-01' });
          }
        }
      });
      return;
    }
    wx.navigateTo({ url: '/pages/flipbook/index?mode=year&year=' + year });
  },

  onShareAppMessage() {
    return {
      title: '旅行统计 · 看看走过的地方',
      path: '/pages/insights/index'
    };
  },

  onShareTimeline() {
    return {
      title: '旅行统计 · 看看走过的地方'
    };
  }
});
