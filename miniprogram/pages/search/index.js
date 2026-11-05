const store = require('../../utils/store');
const WORLD = require('../../data/world');
const CITIES = require('../../data/cities');

const DEG = Math.PI / 180;
const BY_ID = {};
for (let i = 0; i < WORLD.length; i++) BY_ID[WORLD[i].id] = WORLD[i];

const HOT = ['日本', '京都', '法国', '巴黎', '美国', '纽约', '冰岛', '澳大利亚'];

function placeOf(c) {
  return c.nz || c.n || '';
}

function isNear(visit, lon, lat) {
  if (visit.lon == null || visit.lat == null || lon == null || lat == null) return false;
  const dLat = Math.abs(visit.lat - lat);
  const dLon = Math.abs(visit.lon - lon) * Math.cos(lat * DEG);
  return Math.max(dLat, dLon) < 0.25;
}

Page({
  data: {
    query: '',
    countries: [],
    cities: [],
    hasQuery: false,
    hot: HOT,
    visitedCountries: 0
  },

  onLoad() {
    this.visits = store.all();
    const visited = {};
    for (let i = 0; i < this.visits.length; i++) visited[this.visits[i].countryId] = true;
    this.visitedCountries = visited;
    this.setData({ visitedCountries: Object.keys(visited).length });
  },

  onInput(e) {
    const value = e.detail.value;
    this.setData({ query: value });
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.search(value), 120);
  },

  useHot(e) {
    const word = e.currentTarget.dataset.word || '';
    this.setData({ query: word });
    this.search(word);
  },

  search(value) {
    const q = String(value || '').trim().toLowerCase();
    if (!q) {
      this.setData({ countries: [], cities: [], hasQuery: false });
      return;
    }
    const countries = [];
    for (let i = 0; i < WORLD.length && countries.length < 12; i++) {
      const c = WORLD[i];
      const zh = placeOf(c);
      const en = c.n || '';
      if (zh.toLowerCase().indexOf(q) >= 0 || en.toLowerCase().indexOf(q) >= 0) {
        countries.push({
          id: c.id,
          zh: zh,
          en: en,
          visited: !!this.visitedCountries[c.id]
        });
      }
    }

    const cities = [];
    const keys = Object.keys(CITIES);
    for (let k = 0; k < keys.length && cities.length < 30; k++) {
      const countryId = keys[k];
      const country = BY_ID[countryId];
      if (!country) continue;
      const list = CITIES[countryId];
      for (let i = 0; i < list.length && cities.length < 30; i++) {
        const rec = list[i];
        const name = rec[2] || '';
        const landmark = rec[3] || '';
        if (name.toLowerCase().indexOf(q) < 0 && landmark.toLowerCase().indexOf(q) < 0) continue;
        const lon = rec[0];
        const lat = rec[1];
        let visited = false;
        for (let v = 0; v < this.visits.length; v++) {
          const visit = this.visits[v];
          if (visit.countryId !== countryId) continue;
          if (visit.place === name || isNear(visit, lon, lat)) {
            visited = true;
            break;
          }
        }
        cities.push({
          key: countryId + '-' + name,
          place: name,
          countryId: countryId,
          countryZh: placeOf(country),
          lon: lon,
          lat: lat,
          visited: visited
        });
      }
    }

    this.setData({ countries: countries, cities: cities, hasQuery: true });
  },

  openCountry(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({
      url: '/pages/country3d/index?countryId=' + id,
      fail: () => wx.showToast({ title: '打开失败', icon: 'none' })
    });
  },

  openCity(e) {
    const d = e.currentTarget.dataset;
    const url = '/pages/country3d/index?countryId=' + encodeURIComponent(d.country) +
      '&place=' + encodeURIComponent(d.place) +
      '&lon=' + d.lon + '&lat=' + d.lat;
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '打开失败', icon: 'none' })
    });
  },

  clearQuery() {
    this.setData({ query: '', countries: [], cities: [], hasQuery: false });
  },

  goBack() {
    wx.navigateBack({
      fail: () => wx.switchTab({ url: '/pages/planet/index' })
    });
  }
});
