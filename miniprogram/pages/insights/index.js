const store = require('../../utils/store');
const insightsUtil = require('../../utils/insights');

Page({
  data: {
    stats: null,
    hasData: false,
    peakText: '—',
    guest: false
  },

  onLoad(options) {
    options = options || {};
    this.fromShare = options.from === 'share';
  },

  onShow() {
    this.fromShare = store.guestShareActive(this);
    // 访客从分享打开时只读本机已存数据，不能用 store.all() 触发示例播种、改动对方本地存储；
    // 未改动的示例不算，改过的示例旅程属于用户数据照常显示
    const visits = this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
    const stats = insightsUtil.buildInsights(visits);
    this.setData({
      stats: stats,
      hasData: visits.length > 0,
      peakText: stats.peakMonth ? stats.peakMonth + ' 月' : '—',
      guest: !!this.fromShare && visits.length === 0
    });
  },

  openJourneys() {
    wx.navigateTo({
      url: '/pages/journeys/index' + (this.fromShare ? '?from=share' : ''),
      fail: () => wx.showToast({ title: '旅程列表暂时不可用', icon: 'none' })
    });
  },

  goChina() {
    wx.switchTab({
      url: '/pages/china/index',
      fail: () => wx.reLaunch({ url: '/pages/china/index' })
    });
  },

  openCalendar() {
    wx.navigateTo({
      url: '/pages/calendar/index' + (this.fromShare ? '?from=share' : ''),
      fail: () => wx.showToast({ title: '日历暂时不可用', icon: 'none' })
    });
  },

  openYearBook(e) {
    const year = Number(e.currentTarget.dataset.year);
    if (!isFinite(year) || year < 1900 || year > 2100) return;
    const stats = this.data.stats || {};
    const bucket = (stats.years || []).find((item) => item.year === year);
    if (!bucket || (!bucket.photos && !bucket.videos)) {
      // 这一年已有无媒体旅程时，「去添加」会误导成再添加一段，改为引导去补照片或翻看旅程
      const hasTrips = !!(bucket && bucket.journeys > 0);
      const content = hasTrips
        ? '这一年已有 ' + bucket.journeys + ' 段旅程，但还没有照片或视频。给旅程补充照片或视频后，就能翻看年度手账。'
        : '先添加一段发生在这一年的旅程，再回来翻开年度手账。';
      const open = (res) => {
        if (!res.confirm) return;
        if (hasTrips) {
          wx.navigateTo({
            url: '/pages/journeys/index' + (this.fromShare ? '?from=share' : ''),
            fail: () => wx.showToast({ title: '旅程列表暂时不可用', icon: 'none' })
          });
        } else if (this.fromShare) wx.switchTab({
          url: '/pages/china/index',
          fail: () => wx.reLaunch({ url: '/pages/china/index' })
        });
        else {
          wx.navigateTo({
            url: '/pages/add/index?date=' + year + '-01-01',
            fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
          });
        }
      };
      wx.showModal({
        title: year + ' 年还没有照片',
        content: content,
        // showModal 按钮文案最多 4 个字符，超过会被微信截断
        confirmText: hasTrips ? '去旅程' : (this.fromShare ? '去记录' : '去添加'),
        success: open
      });
      return;
    }
    wx.navigateTo({
      url: '/pages/flipbook/index?mode=year&year=' + year + (this.fromShare ? '&from=share' : ''),
      fail: () => wx.showToast({ title: '年度手账暂时不可用', icon: 'none' })
    });
  },

  onShareAppMessage() {
    return {
      title: '旅行统计 · 看看走过的地方',
      path: '/pages/insights/index?from=share'
    };
  },

  onShareTimeline() {
    return {
      title: '旅行统计 · 看看走过的地方',
      query: 'from=share'
    };
  }
});
