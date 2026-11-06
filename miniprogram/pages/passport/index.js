const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const profileUtil = require('../../utils/profile');
const levelUtil = require('../../utils/level');
const achievementsUtil = require('../../utils/achievements');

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
    badges: [],
    unlockedBadges: 0,
    sinceYear: String(new Date().getFullYear()),
    level: '环球探索者 I',
    profileName: '旅行者',
    profileInitial: '旅',
    profileAvatar: '',
    mrzName: 'TRAVELER',
    stamps: [],
    ghosts: [],
    percent: '0.0',
    remain: 195,
    guest: false
  },

  onLoad(options) {
    options = options || {};
    this.fromShare = options.from === 'share';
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
      year: by[id].year || '—',
      color: COLORS[i % COLORS.length],
      rot: ((i * 37) % 19) - 9
    }));
    const ghosts = GHOSTS
      .filter((g) => !by[g.id])
      .map((g, i) => ({
        id: g.id,
        zh: g.zh,
        rot: ((i * 53) % 17) - 8
      }));
    const percent = ((stats.countries / 195) * 100).toFixed(1);
    let sinceYear = '';
    for (let i = 0; i < visits.length; i++) {
      const y = String(visits[i].date || '').slice(0, 4);
      if (y && (!sinceYear || y < sinceYear)) sinceYear = y;
    }
    const level = levelUtil.travelerLevel(stats.countries);
    const badges = achievementsUtil.buildBadges(stats, visits);
    const profile = profileUtil.getProfile();
    const latinName = profile.name.replace(/[^A-Za-z]/g, '').toUpperCase();
    const profileAvatar = profile.avatar && photoUtil.pathExists(profile.avatar)
      ? photoUtil.resolvePhotoPath(profile.avatar)
      : '';
    this.setData({
      stats: {
        countries: stats.countries,
        cities: stats.cities,
        photos: formatNum(stats.photos)
      },
      profileName: profile.name,
      profileInitial: profileUtil.initialOf(profile.name),
      profileAvatar: profileAvatar,
      mrzName: latinName || 'TRAVELER',
      badges: badges,
      unlockedBadges: badges.filter((b) => b.unlocked).length,
      sinceYear: sinceYear || String(new Date().getFullYear()),
      level: level,
      stamps,
      ghosts,
      percent,
      remain: Math.max(0, 195 - stats.countries),
      guest: !!this.fromShare && stats.countries === 0
    });
  },

  openHelp() {
    wx.navigateTo({
      url: '/pages/help/index',
      fail: () => wx.showToast({ title: '使用说明暂时不可用', icon: 'none' })
    });
  },

  goPlanet() {
    wx.switchTab({ url: '/pages/planet/index' });
  },

  openPoster() {
    wx.navigateTo({
      url: '/pages/passport-poster/index',
      fail: () => wx.showToast({ title: '海报暂时不可用', icon: 'none' })
    });
  },

  openCountry(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({
      url: '/packageScene/pages/country3d/index?countryId=' + id,
      fail: (err) => {
        wx.showModal({
          title: '进入失败',
          content: (err && err.errMsg) || '未知错误，请重新编译后再试',
          showCancel: false
        });
      }
    });
  },

  onShareAppMessage() {
    return {
      title: '我的旅行护照 · 已点亮 ' + this.data.stats.countries + ' 个国家',
      path: '/pages/passport/index?from=share'
    };
  },

  onShareTimeline() {
    return {
      title: '我的旅行护照 · 已点亮 ' + this.data.stats.countries + ' 个国家',
      query: 'from=share'
    };
  }
});
