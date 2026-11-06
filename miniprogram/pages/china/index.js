const store = require('../../utils/store');
const chinaUtil = require('../../utils/china');

// 地图上线前必须完成审图；没有审图号时组件会标注“非标准地图”。
// 如果决定先不展示地图，把 MAP_ENABLED 改为 false 即可回到纯省份卡片版。
const MAP_ENABLED = true;
const MAP_REVIEW_NUMBER = '';

Page({
  data: {
    provinces: [],
    visitedProvinceCount: 0,
    visitedCityCount: 0,
    provincePercent: 0,
    totalProvinces: chinaUtil.PROVINCE_TOTAL,
    regions: chinaUtil.REGIONS,
    unknownCount: 0,
    sheetOpen: false,
    activeProvince: { code: '', name: '', visited: 0, total: 0, color: '#F0523D', soft: '#FFE5DF', regionName: '' },
    activeCities: [],
    mapEnabled: MAP_ENABLED,
    mapReviewNumber: MAP_REVIEW_NUMBER,
    loaded: false
  },

  onLoad() {
    wx.setNavigationBarTitle({ title: '中国足迹' });
  },

  onShow() {
    this.load();
  },

  load() {
    const stats = chinaUtil.buildStats(store.all());
    this.provinceData = stats.provinces;
    const provinces = stats.provinces.map((item) => {
      const region = chinaUtil.regionOf(item.code);
      const isVisited = item.visited > 0;
      return {
        code: item.code,
        name: item.name,
        total: item.total,
        visited: item.visited,
        percent: Math.round(item.progress * 100),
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
      visitedCityCount: stats.visitedCityCount,
      provincePercent: Math.round((stats.visitedProvinceCount / chinaUtil.PROVINCE_TOTAL) * 100),
      unknownCount: stats.unknownCities.length,
      loaded: true,
      sheetOpen: false
    });
  },

  openProvince(e) {
    const index = Number(e.currentTarget.dataset.index);
    const province = this.provinceData && this.provinceData[index];
    if (!province) return;
    const region = chinaUtil.regionOf(province.code);
    const visited = [];
    const rest = [];
    for (let i = 0; i < province.cities.length; i++) {
      if (province.cities[i].visited) visited.push(province.cities[i]);
      else rest.push(province.cities[i]);
    }
    this.setData({
      sheetOpen: true,
      activeProvince: {
        code: province.code,
        name: province.name,
        visited: province.visited,
        total: province.total,
        color: region.color,
        soft: region.soft,
        regionName: region.name
      },
      activeCities: visited.concat(rest)
    });
  },

  closeSheet() {
    this.setData({ sheetOpen: false });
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

  openCity(e) {
    const index = Number(e.currentTarget.dataset.index);
    const city = this.data.activeCities[index];
    if (!city) return;
    let url = city.visited ? '/pages/city/index' : '/pages/add/index';
    url += '?countryId=' + encodeURIComponent(city.countryId) +
      '&place=' + encodeURIComponent(city.name) +
      '&countryZh=' + encodeURIComponent(city.countryZh) +
      '&lon=' + city.lon + '&lat=' + city.lat;
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '页面暂时不可用', icon: 'none' })
    });
  },

  goAdd() {
    wx.navigateTo({
      url: '/pages/add/index?countryId=156&countryZh=' + encodeURIComponent('中国'),
      fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
    });
  },

  noop() {}
});
