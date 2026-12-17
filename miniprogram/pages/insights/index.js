const store = require('../../utils/store');
const insightsUtil = require('../../utils/insights');

function textOf(value) {
  return typeof value === 'string' ? value : '';
}

// 榜单数据里的坐标经 WXML 序列化后可能是数字或数字字符串：只认有限数值，脏值不带进城市页链接
function numOrNull(value) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return isFinite(n) ? n : null;
  }
  return null;
}

Page({
  data: {
    stats: null,
    hasData: false,
    peakText: '—',
    guest: false,
    topCountriesTitle: '去得最多的省份'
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
    // 榜单里混有境外国家（kind: 'country'）时标题不能只写「省份」
    const topHasForeign = (stats.topCountries || []).some((item) => item.kind === 'country');
    this.setData({
      stats: stats,
      hasData: visits.length > 0,
      peakText: stats.peakMonth ? stats.peakMonth + ' 月' : '—',
      guest: !!this.fromShare && visits.length === 0,
      topCountriesTitle: topHasForeign ? '去得最多的省份 / 国家' : '去得最多的省份'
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

  // 年度行里的「生成年度海报 ›」：与日历年份入口同一跳转口径；入口只在当年有照片或视频时显示
  openYearPoster(e) {
    const year = Number(e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.year : NaN);
    if (!isFinite(year) || year < 1900 || year > 2100) return;
    const stats = this.data.stats || {};
    const bucket = (stats.years || []).find((item) => item.year === year);
    if (!bucket || (!bucket.photos && !bucket.videos)) return;
    wx.navigateTo({
      url: '/pages/poster/index?year=' + year + (this.fromShare ? '&from=share' : ''),
      fail: () => wx.showToast({ title: '年度海报暂时不可用', icon: 'none' })
    });
  },

  // 榜单跳转：省份 → 省份页；城市（境内地级市/境外城市）→ 城市相册；境外国家 → 旅程列表按国家名搜索
  openRank(e) {
    const d = (e && e.currentTarget && e.currentTarget.dataset) || {};
    const kind = textOf(d.kind);
    const share = this.fromShare ? '&from=share' : '';
    if (kind === 'province') {
      const code = textOf(d.code);
      if (!code) return;
      wx.navigateTo({
        url: '/pages/province/index?code=' + encodeURIComponent(code) + share,
        fail: () => wx.showToast({ title: '省份页暂时不可用', icon: 'none' })
      });
      return;
    }
    if (kind === 'city') {
      const place = textOf(d.place);
      let url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(textOf(d.country)) +
        '&place=' + encodeURIComponent(place) +
        '&countryZh=' + encodeURIComponent(textOf(d.countryZh)) +
        '&provinceCode=' + encodeURIComponent(textOf(d.provinceCode)) +
        '&prefecture=' + encodeURIComponent(textOf(d.prefecture));
      const lon = numOrNull(d.lon);
      const lat = numOrNull(d.lat);
      if (place.trim() && lon !== null && lat !== null) url += '&lon=' + lon + '&lat=' + lat;
      wx.navigateTo({
        url: url + share,
        fail: () => wx.showToast({ title: '城市页暂时不可用', icon: 'none' })
      });
      return;
    }
    if (kind === 'country') {
      const name = textOf(d.name).trim();
      let url = '/pages/journeys/index';
      // 缺国家名的旅程在榜单里显示「未知国家」：搜索它匹配不到任何旅程，直接打开全部旅程
      if (name && name !== '未知国家') url += '?q=' + encodeURIComponent(name);
      if (this.fromShare) url += (url.indexOf('?') >= 0 ? '&' : '?') + 'from=share';
      wx.navigateTo({
        url: url,
        fail: () => wx.showToast({ title: '旅程列表暂时不可用', icon: 'none' })
      });
    }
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
