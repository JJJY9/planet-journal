const store = require('../../utils/store');
const chinaUtil = require('../../utils/china');
const config = require('../../utils/config');
const onboarding = require('../../utils/onboarding');

Page({
  data: {
    provinces: [],
    visitedCities: [],
    visitedProvinceCount: 0,
    visitedCityCount: 0,
    provincePercent: 0,
    totalProvinces: chinaUtil.PROVINCE_TOTAL,
    regions: chinaUtil.REGIONS,
    unknownCount: 0,
    mapEnabled: config.MAP_ENABLED,
    mapReviewNumber: config.MAP_REVIEW_NUMBER,
    loaded: false
  },

  onLoad() {
    wx.setNavigationBarTitle({ title: '中国足迹' });
  },

  onShow() {
    if (!this.welcomeChecked) {
      this.welcomeChecked = true;
      if (!onboarding.hasWelcomed()) {
        setTimeout(() => {
          wx.navigateTo({ url: '/pages/welcome/index', fail: () => {} });
        }, 0);
      }
    }
    this.load();
  },

  load() {
    const allVisits = store.all();
    const stats = chinaUtil.buildStats(allVisits);
    const prefStats = chinaUtil.prefectureStats(allVisits);
    const visitedCities = chinaUtil.visitedPrefectures(allVisits);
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
    this.setData({
      provinces: provinces,
      visitedProvinceCount: stats.visitedProvinceCount,
      visitedCityCount: prefStats.visitedCityCount,
      provincePercent: Math.round((stats.visitedProvinceCount / chinaUtil.PROVINCE_TOTAL) * 100),
      unknownCount: stats.unknownCities.length,
      visitedCities: visitedCities,
      loaded: true
    });
  },

  openProvince(e) {
    const index = Number(e.currentTarget.dataset.index);
    const province = this.provinceData && this.provinceData[index];
    if (!province) return;
    wx.navigateTo({
      url: '/pages/province/index?code=' + encodeURIComponent(province.code),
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
