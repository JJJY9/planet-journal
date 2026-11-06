const store = require('../../../utils/store');
const CITIES = require('../../data/cn-cities');
const PROVINCES = require('../../data/cn-provinces');
const provinceUtil = require('../../utils/provinces');

const TAIWAN_CITIES = (CITIES['158'] || []).map((rec) => ({
  name: rec[2],
  lon: rec[0],
  lat: rec[1]
}));

// 直辖市的 GeoNames 数据包含大量区县，省级页面只保留主城
const MUNICIPALITIES = {
  '22': '北京',
  '28': '天津',
  '23': '上海',
  '33': '重庆'
};

const SPECIALS = [
  {
    code: 'HK',
    name: '香港',
    countryId: '156',
    countryZh: '中国',
    aliases: ['香港', 'Hong Kong', '香港特别行政区'],
    cities: [{ name: '香港', lon: 114.17, lat: 22.32, aliases: ['香港', 'Hong Kong', '香港特别行政区'] }]
  },
  {
    code: 'MO',
    name: '澳门',
    countryId: '156',
    countryZh: '中国',
    aliases: ['澳门', 'Macao', 'Macau', '澳门特别行政区'],
    cities: [{ name: '澳门', lon: 113.54, lat: 22.2, aliases: ['澳门', 'Macao', 'Macau', '澳门特别行政区'] }]
  },
  {
    code: 'TW',
    name: '台湾',
    countryId: '158',
    countryZh: '中国台湾省',
    cities: TAIWAN_CITIES
  }
];

Page({
  data: {
    provinces: [],
    visitedProvinceCount: 0,
    visitedCityCount: 0,
    provincePercent: 0,
    totalProvinces: 31 + SPECIALS.length,
    unknownCount: 0,
    sheetOpen: false,
    activeProvince: { code: '', name: '', visited: 0, total: 0 },
    activeCities: [],
    loaded: false
  },

  onLoad() {
    this.cityByProvince = {};
    const cn = CITIES['156'] || [];
    for (let i = 0; i < cn.length; i++) {
      const rec = cn[i];
      const code = PROVINCES.cityProvince[rec[2]];
      if (!code) continue;
      if (MUNICIPALITIES[code] && rec[2] !== MUNICIPALITIES[code]) continue;
      if (!this.cityByProvince[code]) this.cityByProvince[code] = [];
      this.cityByProvince[code].push({ name: rec[2], lon: rec[0], lat: rec[1] });
    }
    wx.setNavigationBarTitle({ title: '中国足迹' });
  },

  onShow() {
    this.load();
  },

  load() {
    const stats = provinceUtil.buildStats(store.all(), {
      order: PROVINCES.order,
      names: PROVINCES.names,
      cityProvince: PROVINCES.cityProvince,
      citiesByProvince: this.cityByProvince,
      municipalities: MUNICIPALITIES,
      specials: SPECIALS
    });
    this.provinceData = stats.provinces;
    const provinces = stats.provinces.map((item) => ({
      code: item.code,
      name: item.name,
      total: item.total,
      visited: item.visited,
      percent: Math.round(item.progress * 100)
    }));
    this.setData({
      provinces: provinces,
      visitedProvinceCount: stats.visitedProvinceCount,
      visitedCityCount: stats.visitedCityCount,
      provincePercent: Math.round((stats.visitedProvinceCount / (31 + SPECIALS.length)) * 100),
      unknownCount: stats.unknownCities.length,
      loaded: true,
      sheetOpen: false
    });
  },

  openProvince(e) {
    const index = Number(e.currentTarget.dataset.index);
    const province = this.provinceData && this.provinceData[index];
    if (!province) return;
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
        total: province.total
      },
      activeCities: visited.concat(rest)
    });
  },

  closeSheet() {
    this.setData({ sheetOpen: false });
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

  goChina3d() {
    wx.navigateTo({
      url: '/packageScene/pages/country3d/index?countryId=156',
      fail: () => wx.showToast({ title: '中国 3D 暂时不可用', icon: 'none' })
    });
  },

  noop() {}
});
