const store = require('../../utils/store');
const calendarUtil = require('../../utils/calendar');
const chinaUtil = require('../../utils/china');

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

Page({
  data: {
    years: [],
    activeYear: 0,
    calendar: null,
    weekdays: WEEKDAYS,
    hasData: false,
    loaded: false
  },

  onShow() {
    this.load();
  },

  load() {
    const visits = store.all();
    const years = calendarUtil.availableYears(visits);
    const current = Number(this.data.activeYear);
    const year = years.indexOf(current) >= 0 ? current : (years[0] || new Date().getFullYear());
    this.setData({
      years: years,
      activeYear: year,
      calendar: calendarUtil.buildYearCalendar(visits, year),
      hasData: years.length > 0,
      loaded: true
    });
  },

  selectYear(e) {
    const year = Number(e.currentTarget.dataset.year);
    if (!year || year === this.data.activeYear) return;
    this.setData({
      activeYear: year,
      calendar: calendarUtil.buildYearCalendar(store.all(), year)
    });
  },

  openMonthPoster(e) {
    const month = Number(e.currentTarget.dataset.month);
    const year = this.data.activeYear;
    if (!month || !year) return;
    const value = year + '-' + (month < 10 ? '0' + month : String(month));
    wx.navigateTo({
      url: '/pages/poster/index?month=' + encodeURIComponent(value),
      fail: () => wx.showToast({ title: '月报暂时不可用', icon: 'none' })
    });
  },

  openMonthBook(e) {
    const month = Number(e.currentTarget.dataset.month);
    const year = this.data.activeYear;
    if (!month || !year) return;
    const value = year + '-' + (month < 10 ? '0' + month : String(month));
    wx.navigateTo({
      url: '/pages/flipbook/index?mode=month&month=' + encodeURIComponent(value),
      fail: () => wx.showToast({ title: '月度手账暂时不可用', icon: 'none' })
    });
  },

  openDay(e) {
    const date = e.currentTarget.dataset.date;
    if (!date) return;
    const visits = calendarUtil.visitsOnDate(store.all(), date);
    if (!visits.length) {
      wx.showModal({
        title: date.replace(/-/g, '.'),
        content: '这一天还没有旅程，去添加一段？',
        confirmText: '添加',
        success: (res) => {
          if (!res.confirm) return;
          wx.navigateTo({
            url: '/pages/add/index?date=' + encodeURIComponent(date),
            fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
          });
        }
      });
      return;
    }
    const open = (visit) => {
      let url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(visit.countryId) +
        '&place=' + encodeURIComponent(visit.place || '') +
        '&countryZh=' + encodeURIComponent(visit.countryZh || '') +
        '&provinceCode=' + encodeURIComponent(visit.provinceCode || '') +
        '&prefecture=' + encodeURIComponent(visit.prefecture || '');
      if (visit.lon != null && visit.lat != null) url += '&lon=' + visit.lon + '&lat=' + visit.lat;
      wx.navigateTo({
        url: url,
        fail: () => wx.showToast({ title: '打开失败', icon: 'none' })
      });
    };
    if (visits.length === 1) {
      open(visits[0]);
      return;
    }
    const shown = visits.length > 6 ? visits.slice(0, 5) : visits;
    const items = shown.map((v) => {
      const province = chinaUtil.provinceForVisit(v);
      return (v.place || '旅程') + ' · ' + (province ? province.name : (v.countryZh || ''));
    });
    if (visits.length > 6) items.push('查看全部旅程');
    wx.showActionSheet({
      itemList: items,
      success: (res) => {
        if (res.tapIndex >= shown.length) {
          wx.navigateTo({
            url: '/pages/journeys/index',
            fail: () => wx.showToast({ title: '旅程列表暂时不可用', icon: 'none' })
          });
          return;
        }
        const visit = shown[res.tapIndex];
        if (visit) open(visit);
      }
    });
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/add/index' });
  },

  onShareAppMessage() {
    return {
      title: '旅行日历 · 点亮出发的日子',
      path: '/pages/calendar/index'
    };
  },

  onShareTimeline() {
    return {
      title: '旅行日历 · 点亮出发的日子'
    };
  }
});
