const store = require('../../../utils/store');
const WORLD = require('../../../data/world');
const CITIES = require('../../data/cities');
const landmarks = require('../../utils/landmarks');

const DEG = Math.PI / 180;
const HISTORY_KEY = 'pj_search_history';
const BY_ID = {};
for (let i = 0; i < WORLD.length; i++) BY_ID[WORLD[i].id] = WORLD[i];

const HOT = ['日本', '京都', '法国', '巴黎', '美国', '纽约', '冰岛', '澳大利亚'];

function placeOf(c) {
  return c.nz || c.n || '';
}

function monthText(date) {
  return date ? date.replace(/-/g, '.') : '';
}

function isNear(visit, lon, lat) {
  if (visit.lon == null || visit.lat == null || lon == null || lat == null) return false;
  const dLat = Math.abs(visit.lat - lat);
  const dLon = Math.abs(visit.lon - lon) * Math.cos(lat * DEG);
  return Math.max(dLat, dLon) < 0.02;
}

Page({
  data: {
    query: '',
    countries: [],
    cities: [],
    myVisits: [],
    hasQuery: false,
    hot: HOT,
    history: [],
    visitedCountries: 0
  },

  onLoad() {
    this.visits = store.byDateDesc(store.all());
    const visited = {};
    for (let i = 0; i < this.visits.length; i++) visited[this.visits[i].countryId] = true;
    this.visitedCountries = visited;
    let history = [];
    try {
      const saved = wx.getStorageSync(HISTORY_KEY);
      if (Array.isArray(saved)) history = saved.slice(0, 8);
    } catch (e) {}
    this.setData({ visitedCountries: Object.keys(visited).length, history: history });
  },

  remember(word) {
    const q = String(word || '').trim();
    if (!q) return;
    const history = [q].concat((this.data.history || []).filter((item) => item !== q)).slice(0, 8);
    try {
      wx.setStorageSync(HISTORY_KEY, history);
    } catch (e) {}
    this.setData({ history: history });
  },

  onConfirm() {
    this.remember(this.data.query);
  },

  useHistory(e) {
    const word = e.currentTarget.dataset.word || '';
    this.setData({ query: word });
    this.search(word);
    this.remember(word);
  },

  clearHistory() {
    try {
      wx.removeStorageSync(HISTORY_KEY);
    } catch (e) {}
    this.setData({ history: [] });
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
    this.remember(word);
  },

  search(value) {
    const q = String(value || '').trim().toLowerCase();
    if (!q) {
      this.setData({ countries: [], cities: [], myVisits: [], hasQuery: false });
      return;
    }
    if (!this.resultCache) this.resultCache = {};
    if (this.resultCache[q]) {
      this.setData(this.resultCache[q]);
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
        const nameLower = name.toLowerCase();
        const curatedLower = (rec[3] || '').toLowerCase();
        if (nameLower.indexOf(q) < 0 && curatedLower.indexOf(q) < 0) continue;
        const landmarkInfo = landmarks.landmarkFor(countryId, name, rec[3], rec[4]);
        const landmark = landmarkInfo ? landmarkInfo.z : '';
        if (nameLower.indexOf(q) < 0 && landmark.toLowerCase().indexOf(q) < 0) continue;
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
          landmark: landmark,
          lon: lon,
          lat: lat,
          visited: visited
        });
      }
    }

    this.setData({ countries: countries, cities: cities, hasQuery: true });

    const cityKeys = {};    for (let i = 0; i < cities.length; i++) cityKeys[cities[i].countryId + '|' + cities[i].place] = true;
    const myVisits = [];
    for (let i = 0; i < this.visits.length && myVisits.length < 10; i++) {
      const v = this.visits[i];
      const photoNotes = v.photoNotes ? Object.keys(v.photoNotes).map((key) => v.photoNotes[key]).join(' ') : '';
      const text = (v.place + ' ' + (v.countryZh || '') + ' ' + (v.note || '') + ' ' + photoNotes + ' ' + (v.date || '')).toLowerCase();
      if (text.indexOf(q) < 0) continue;
      if (cityKeys[v.countryId + '|' + v.place]) continue;
      myVisits.push({
        id: v.id,
        countryId: v.countryId,
        countryZh: v.countryZh || '',
        place: v.place || '旅行足迹',
        date: monthText(v.date),
        lon: v.lon,
        lat: v.lat
      });
    }
    this.resultCache[q] = { countries: countries, cities: cities, myVisits: myVisits, hasQuery: true };
    this.setData({ myVisits: myVisits });
  },

  openCountry(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    this.remember(this.data.query);
    wx.navigateTo({
      url: '/packageScene/pages/country3d/index?countryId=' + id,
      fail: () => wx.showToast({ title: '打开失败', icon: 'none' })
    });
  },

  openCity(e) {
    const d = e.currentTarget.dataset;
    this.remember(this.data.query);
    const url = '/packageScene/pages/country3d/index?countryId=' + encodeURIComponent(d.country) +
      '&place=' + encodeURIComponent(d.place) +
      '&lon=' + d.lon + '&lat=' + d.lat;
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '打开失败', icon: 'none' })
    });
  },

  openMyVisit(e) {
    const d = e.currentTarget.dataset;
    this.remember(this.data.query);
    let url = '/pages/city/index?countryId=' + encodeURIComponent(d.country) +
      '&place=' + encodeURIComponent(d.place) +
      '&countryZh=' + encodeURIComponent(d.countryZh || '');
    if (d.lon != null && d.lat != null) url += '&lon=' + d.lon + '&lat=' + d.lat;
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '打开失败', icon: 'none' })
    });
  },

  clearQuery() {
    this.setData({ query: '', countries: [], cities: [], hasQuery: false });
  },

  onUnload() {
    if (this.timer) clearTimeout(this.timer);
  },

  goBack() {
    wx.navigateBack({
      fail: () => wx.switchTab({ url: '/pages/planet/index' })
    });
  }
});
