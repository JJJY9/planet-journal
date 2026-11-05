const store = require('../../utils/store');

const COLORS = ['#D92B14', '#1D4ED8', '#0B9E63', '#E8890C', '#C21E6B', '#7C3AED'];
const GHOSTS = [
  { zh: '新西兰', id: '554' },
  { zh: '巴西', id: '076' },
  { zh: '挪威', id: '578' },
  { zh: '埃及', id: '818' }
];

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
      id: id,
      zh: by[id].zh,
      en: by[id].en,
      year: by[id].year || '2024',
      color: COLORS[i % COLORS.length],
      rot: ((i * 37) % 19) - 9
    }));
    const ghosts = GHOSTS.map((g, i) => ({
      id: g.id,
      zh: g.zh,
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
  },

  openCountry(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({
      url: '/pages/country3d/index?countryId=' + id,
      fail: (err) => {
        wx.showModal({
          title: '进入失败',
          content: (err && err.errMsg) || '未知错误，请重新编译后再试',
          showCancel: false
        });
      }
    });
  }
});
