const store = require('../../utils/store');

const COLORS = ['#D92B14', '#1D4ED8', '#0B9E63', '#E8890C', '#C21E6B', '#7C3AED'];
const GHOSTS = ['新西兰', '巴西', '挪威', '埃及'];

function formatNum(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

Page({
  data: {
    stats: { countries: 0, cities: 0, photos: 0 },
    stamps: [],
    ghosts: [],
    percent: '0.0',
    remain: 195
  },

  onShow() {
    const visits = store.all();
    const stats = store.stats(visits);
    const by = {};
    for (let i = 0; i < visits.length; i++) {
      const v = visits[i];
      if (!by[v.countryId]) {
        by[v.countryId] = { zh: v.countryZh, en: v.countryEn, year: '' };
      }
      const year = (v.date || '').slice(0, 4);
      if (year > by[v.countryId].year) by[v.countryId].year = year;
    }
    const ids = Object.keys(by);
    const stamps = ids.map((id, i) => ({
      zh: by[id].zh,
      en: by[id].en,
      year: by[id].year || '2024',
      color: COLORS[i % COLORS.length],
      rot: ((i * 37) % 19) - 9
    }));
    const ghosts = GHOSTS.map((zh, i) => ({
      zh,
      rot: ((i * 53) % 17) - 8
    }));
    const percent = ((stats.countries / 195) * 100).toFixed(1);
    this.setData({
      stats: {
        countries: stats.countries,
        cities: stats.cities,
        photos: formatNum(stats.photos)
      },
      stamps,
      ghosts,
      percent,
      remain: Math.max(0, 195 - stats.countries)
    });
  },

  goPlanet() {
    wx.switchTab({ url: '/pages/planet/index' });
  }
});
