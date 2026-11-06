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
