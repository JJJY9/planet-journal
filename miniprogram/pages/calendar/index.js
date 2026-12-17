const store = require('../../utils/store');
const calendarUtil = require('../../utils/calendar');
const chinaUtil = require('../../utils/china');

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

// 异常存储里地点/国家名称可能是对象或数字：只认字符串，当天旅程列表与跳转参数不出现 [object Object]
function textOf(value) {
  return typeof value === 'string' ? value : '';
}

function idText(value) {
  // 数值 0/NaN 与 '0' 不是合法国家编码：留空串，跳转时与 store.countryKey 的国内 156 口径一致
  return chinaUtil.countryCode(value);
}

// 异常存储里的坐标可能是 NaN 或脏字符串：非有限值按没有坐标处理
function numOrNull(value) {
  // 只认有限数值或裁剪后非空的有限数值字符串：空白串、布尔、数组经 Number() 会悄悄变成 0/1/数值
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return isFinite(n) ? n : null;
  }
  return null;
}

// 地点本身就是省份/直辖市/特区名或全称（北京、北京市、浙江、浙江省、香港特别行政区），
// 或境外地点与国家名相同（日本 · 日本）时省略地区后缀，操作表条目不再出现重复地区名
function sameRegionName(regionName, placeText) {
  const strip = (value) => String(value == null ? '' : value).trim()
    .replace(/(壮族自治区|回族自治区|维吾尔自治区|特别行政区|自治区|省|市)$/, '');
  const region = String(regionName == null ? '' : regionName).trim();
  const place = String(placeText == null ? '' : placeText).trim();
  if (!region || !place) return false;
  return region === place || strip(region) === strip(place);
}

Page({
  data: {
    years: [],
    activeYear: 0,
    calendar: null,
    weekdays: WEEKDAYS,
    hasData: false,
    tripCount: 0,
    loaded: false,
    guest: false
  },

  onLoad(options) {
    options = options || {};
    this.fromShare = options.from === 'share';
  },

  onShow() {
    this.load();
  },

  // 访客从分享打开时只读本机已存数据，不能用 store.all() 触发示例播种、改动对方本地存储；
  // 未改动的示例不算，改过的示例旅程属于用户数据照常显示
  readVisits() {
    return this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
  },

  load() {
    this.fromShare = store.guestShareActive(this);
    const visits = this.readVisits();
    const years = calendarUtil.availableYears(visits);
    const current = Number(this.data.activeYear);
    const year = years.indexOf(current) >= 0 ? current : (years[0] || new Date().getFullYear());
    this.setData({
      years: years,
      activeYear: year,
      calendar: calendarUtil.buildYearCalendar(visits, year),
      hasData: years.length > 0,
      // 有旅程但日期全都无效时，空态要与「一点记录都没有」区分开，提示去补日期
      tripCount: visits.length,
      loaded: true,
      guest: !!this.fromShare && visits.length === 0
    });
  },

  selectYear(e) {
    const year = Number(e.currentTarget.dataset.year);
    if (!year || year === this.data.activeYear) return;
    this.setData({
      activeYear: year,
      calendar: calendarUtil.buildYearCalendar(this.readVisits(), year)
    });
  },

  openMonthPoster(e) {
    const month = Number(e.currentTarget.dataset.month);
    const year = this.data.activeYear;
    if (!month || !year) return;
    const value = year + '-' + (month < 10 ? '0' + month : String(month));
    const guest = this.fromShare ? '&from=share' : '';
    wx.navigateTo({
      url: '/pages/poster/index?month=' + encodeURIComponent(value) + guest,
      fail: () => wx.showToast({ title: '月报暂时不可用', icon: 'none' })
    });
  },

  openMonthBook(e) {
    const month = Number(e.currentTarget.dataset.month);
    const year = this.data.activeYear;
    if (!month || !year) return;
    const value = year + '-' + (month < 10 ? '0' + month : String(month));
    const guest = this.fromShare ? '&from=share' : '';
    wx.navigateTo({
      url: '/pages/flipbook/index?mode=month&month=' + encodeURIComponent(value) + guest,
      fail: () => wx.showToast({ title: '月度手账暂时不可用', icon: 'none' })
    });
  },

  openYearBook() {
    const year = Number(this.data.activeYear);
    if (!year) return;
    const guest = this.fromShare ? '&from=share' : '';
    wx.navigateTo({
      url: '/pages/flipbook/index?mode=year&year=' + encodeURIComponent(year) + guest,
      fail: () => wx.showToast({ title: '年度手账暂时不可用', icon: 'none' })
    });
  },

  openYearPoster() {
    const year = Number(this.data.activeYear);
    if (!year) return;
    const guest = this.fromShare ? '&from=share' : '';
    wx.navigateTo({
      url: '/pages/poster/index?year=' + encodeURIComponent(year) + guest,
      fail: () => wx.showToast({ title: '年度海报暂时不可用', icon: 'none' })
    });
  },

  openDay(e) {
    const date = e.currentTarget.dataset.date;
    if (!date) return;
    const visits = calendarUtil.visitsOnDate(this.readVisits(), date);
    if (!visits.length) {
      if (this.data.guest) {
        wx.showToast({ title: '这一天还没有旅程', icon: 'none' });
        return;
      }
      // 分享进入但本机已有自己旅程时 guest 为 false：与普通模式一致提供添加，不只是 toast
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
      const lon = numOrNull(visit.lon);
      const lat = numOrNull(visit.lat);
      let url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(idText(visit.countryId)) +
        '&place=' + encodeURIComponent(textOf(visit.place)) +
        '&countryZh=' + encodeURIComponent(textOf(visit.countryZh)) +
        '&provinceCode=' + encodeURIComponent(textOf(visit.provinceCode)) +
        '&prefecture=' + encodeURIComponent(textOf(visit.prefecture));
      // 空地点旅程不传坐标，避免城市页按坐标兜底把附近有名字的旅程并进来（与精选/小书口径一致）
      if (textOf(visit.place).trim() && lon !== null && lat !== null) url += '&lon=' + lon + '&lat=' + lat;
      if (this.fromShare) url += '&from=share';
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
      const placeText = textOf(v.place).trim() || '旅程';
      const province = chinaUtil.provinceForVisit(v);
      // 地点本身就是省份/直辖市/特区名或全称、或境外国家名与地点同名时省略地区后缀，不显示「北京 · 北京」「日本 · 日本」
      let region = '';
      if (province) region = sameRegionName(province.name, placeText) ? '' : province.name;
      else {
        const country = textOf(v.countryZh).trim();
        region = sameRegionName(country, placeText) ? '' : country;
      }
      return placeText + (region ? ' · ' + region : '');
    });
    if (visits.length > 6) items.push('查看全部旅程');
    wx.showActionSheet({
      itemList: items,
      success: (res) => {
        if (res.tapIndex >= shown.length) {
          wx.navigateTo({
            url: '/pages/journeys/index' + (this.fromShare ? '?from=share' : ''),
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
    wx.navigateTo({
      url: '/pages/add/index',
      fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
    });
  },

  onShareAppMessage() {
    return {
      title: '旅行日历 · 点亮出发的日子',
      path: '/pages/calendar/index?from=share'
    };
  },

  onShareTimeline() {
    return {
      title: '旅行日历 · 点亮出发的日子',
      query: 'from=share'
    };
  }
});
