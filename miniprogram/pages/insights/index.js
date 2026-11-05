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
    const stats = this.data.stats || {};
    return {
      title: '我的旅行统计 · ' + (stats.journeys || 0) + ' 段旅程 · ' + (stats.countries || 0) + ' 个国家',
      path: '/pages/insights/index'
    };
  },

  onShareTimeline() {
    const stats = this.data.stats || {};
    return {
      title: '我的旅行统计 · ' + (stats.journeys || 0) + ' 段旅程 · ' + (stats.countries || 0) + ' 个国家'
    };
  }
});
