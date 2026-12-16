const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const chinaUtil = require('../../utils/china');
const config = require('../../utils/config');
const onboarding = require('../../utils/onboarding');

Page({
  data: {
    provinces: [],
    visitedCities: [],
    route: [],
    visitedProvinceCount: 0,
    visitedCityCount: 0,
    provincePercent: 0,
    totalProvinces: chinaUtil.PROVINCE_TOTAL,
    regions: chinaUtil.REGIONS,
    unknownCount: 0,
    demoCount: 0,
    demoOnly: false,
    mapEnabled: config.MAP_ENABLED,
    mapReviewNumber: config.MAP_REVIEW_NUMBER,
    mapSource: config.MAP_SOURCE,
    guestMap: false,
    loaded: false
  },

  onLoad(options) {
    this.fromShare = !!(options && options.from === 'share');
    wx.setNavigationBarTitle({ title: '中国足迹' });
  },

  onShareAppMessage() {
    const map = this.selectComponent ? this.selectComponent('#china-map-card') : null;
    return {
      title: '我的中国足迹 · 已点亮 ' + this.data.visitedProvinceCount + ' / ' + this.data.totalProvinces,
      path: '/pages/china/index?from=share',
      imageUrl: map && map.mapImage ? map.mapImage : undefined
    };
  },

  onShareTimeline() {
    const map = this.selectComponent ? this.selectComponent('#china-map-card') : null;
    return {
      title: '我的中国足迹 · 已点亮 ' + this.data.visitedProvinceCount + ' / ' + this.data.totalProvinces,
      query: 'from=share',
      imageUrl: map && map.mapImage ? map.mapImage : undefined
    };
  },

  onShow() {
    if (!this.welcomeChecked) {
      this.welcomeChecked = true;
      if (!this.fromShare && !onboarding.hasWelcomed()) {
        setTimeout(() => {
          wx.navigateTo({ url: '/pages/welcome/index', fail: () => {} });
        }, 0);
      }
    }
    this.load();
  },

  load() {
    // 访客只读本机已存数据（不播种示例）；未改动的示例不算，改过的示例旅程属于用户数据
    const allVisits = this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
    const stats = chinaUtil.buildStats(allVisits);
    const prefStats = chinaUtil.prefectureStats(allVisits);
    const visitedCities = chinaUtil.visitedPrefectures(allVisits);
    const route = chinaUtil.visitedRoute(allVisits);
    this.provinceData = stats.provinces;
    const provinces = stats.provinces.map((item) => {
      const region = chinaUtil.regionOf(item.code);
      const pref = prefStats.byProvince[item.code] || { total: item.total, visited: item.visited };
      const visited = pref.visited;
      const total = pref.total;
      const isVisited = visited > 0 || item.touched;
      return {
        code: item.code,
        name: item.name,
        total: total,
        visited: visited,
        lit: isVisited,
        percent: total ? Math.round((visited / total) * 100) : 0,
        color: region.color,
        soft: region.soft,
        glow: region.glow,
        regionName: region.name,
        cardStyle: isVisited
          ? 'border-top: 6rpx solid ' + region.color + '; border-color: ' + region.color +
            '; background: linear-gradient(160deg, #FFFDF8 35%, ' + region.soft + '); box-shadow: 0 12rpx 30rpx ' + region.glow + ';'
          : '',
        stateStyle: isVisited ? 'color: ' + region.color + '; background: ' + region.soft + ';' : '',
        barFill: 'linear-gradient(90deg, ' + region.soft + ', ' + region.color + ')'
      };
    });
    let demoCount = 0;
    for (let i = 0; i < allVisits.length; i++) {
      if (store.isUntouchedSeed(allVisits[i])) demoCount++;
    }
    this.setData({
      provinces: provinces,
      visitedProvinceCount: stats.visitedProvinceCount,
      visitedCityCount: prefStats.visitedCityCount,
      provincePercent: Math.round((stats.visitedProvinceCount / chinaUtil.PROVINCE_TOTAL) * 100),
      unknownCount: stats.unknownCities.length,
      visitedCities: visitedCities,
      route: route,
      demoCount: demoCount,
      guestMap: !!this.fromShare && allVisits.length === 0,
      demoOnly: demoCount > 0 && demoCount === allVisits.length,
      loaded: true
    });
  },

  clearDemo() {
    if (this.clearingDemo) return;
    const demoCount = this.data.demoCount;
    if (!demoCount) return;
    const demoOnly = this.data.demoOnly;
    wx.showModal({
      title: demoOnly ? '开始我的星球' : '清除示例旅程',
      content: demoOnly
        ? '会清除 ' + demoCount + ' 段示例旅程；之后可以在「我的」里恢复示例。'
        : '只会清除 ' + demoCount + ' 段示例旅程；你自己添加的旅程、备注和媒体都会保留。',
      confirmText: demoOnly ? '开始' : '清除示例',
      success: (res) => {
        if (!res.confirm) return;
        this.clearingDemo = true;
        const removed = store.removeSeeds();
        if (!store.lastWriteOk()) {
          this.clearingDemo = false;
          wx.showModal({
            title: '操作未保存',
            content: '本地存储写入失败，示例未清除。请清理微信存储空间后重试。',
            showCancel: false
          });
          return;
        }
        for (let i = 0; i < removed.length; i++) photoUtil.cleanupVisitMedia(removed[i]);
        this.clearingDemo = false;
        this.load();
        wx.showToast({ title: demoOnly ? '开始记录吧' : '示例已清除', icon: 'success' });
      }
    });
  },

  openProvince(e) {
    const index = Number(e.currentTarget.dataset.index);
    const province = this.provinceData && this.provinceData[index];
    if (!province) return;
    wx.navigateTo({
      url: '/pages/province/index?code=' + encodeURIComponent(province.code) + (this.fromShare ? '&from=share' : ''),
      fail: () => wx.showToast({ title: '省份页暂时不可用', icon: 'none' })
    });
  },

  onMapSelect(e) {
    const code = e && e.detail && e.detail.code;
    const list = this.provinceData || [];
    for (let i = 0; i < list.length; i++) {
      if (list[i].code === code) {
        this.openProvince({ currentTarget: { dataset: { index: i } } });
        return;
      }
    }
  },

  onCityDotSelect(e) {
    const city = e && e.detail;
    if (!city || !city.name) return;
    let url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(city.countryId || '156') +
      '&place=' + encodeURIComponent(city.name) +
      '&countryZh=' + encodeURIComponent(city.countryZh || '中国') +
      '&provinceCode=' + encodeURIComponent(city.code || '');
    if (city.lon != null && city.lat != null) url += '&lon=' + city.lon + '&lat=' + city.lat;
    if (this.fromShare) url += '&from=share';
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '城市页暂时不可用', icon: 'none' })
    });
  },

  goAdd() {
    wx.navigateTo({
      url: '/pages/add/index?countryId=156&countryZh=' + encodeURIComponent('中国'),
      fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
    });
  }
});
