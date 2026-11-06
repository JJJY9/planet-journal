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

  openCalendar() {
    wx.navigateTo({ url: '/pages/calendar/index' });
  },

  openYearBook(e) {
    const year = Number(e.currentTarget.dataset.year);
    if (!isFinite(year) || year < 1900 || year > 2100) return;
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
